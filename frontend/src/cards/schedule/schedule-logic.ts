/**
 * Pure domain logic, timeline segment calculation, draft validation,
 * WebSocket payload builders, and static card metadata for `meltem-schedule-card`.
 *
 * Kept free of Lit and DOM dependencies so every calculation can be unit-tested
 * directly and checked for prototype-pollution safety.
 */

import { COMMON_UI_I18N, type CommonUiI18nKey } from "../../generated/i18n/common.ts";
import { SCHEDULE_CARD_I18N, type ScheduleCardI18nKey } from "../../generated/i18n/schedule.ts";
import type {
  GatewayClockStateKind,
  PresetAirflowsPayload,
  ScheduleCopyTargetPayload,
  ScheduleModeKind,
  ScheduleSwitchPointPayload,
  UnitSchedulePayload,
} from "../../generated/ws_types.ts";
import { formatAirflow, ownGet } from "../../shared/format.ts";
import { WS_COMMANDS } from "../../shared/ws_commands.ts";
import type { HassWebSocketMessage, HomeAssistant } from "../../types.ts";
import type { WidgetCardBaseConfig } from "../base_card.ts";
import { resolveCardLabels, tCard } from "../shared.ts";

export type WeekdayIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export const WEEKDAY_INDICES: readonly WeekdayIndex[] = [0, 1, 2, 3, 4, 5, 6] as const;

export const DAY_SHORT_KEYS: readonly CommonUiI18nKey[] = [
  "day_mon",
  "day_tue",
  "day_wed",
  "day_thu",
  "day_fri",
  "day_sat",
  "day_sun",
] as const;

export const DAY_FULL_KEYS: readonly CommonUiI18nKey[] = [
  "day_mon_full",
  "day_tue_full",
  "day_wed_full",
  "day_thu_full",
  "day_fri_full",
  "day_sat_full",
  "day_sun_full",
] as const;

export const SCHEDULE_DEFAULT_MAX_SLOTS = 42;
export const SCHEDULE_DEFAULT_MAX_PER_DAY = 6;
export const SCHEDULE_AIRFLOW_MAX = 100;
export const SCHEDULE_AIRFLOW_STEP = 10;
export const SCHEDULE_MANUAL_AIRFLOW_MIN = 10;
export const MINUTES_PER_DAY = 1440;

export type ScheduleSegmentTone =
  "off" | "low" | "medium" | "high" | "manual" | "unbalanced" | "sensor";

export interface ScheduleCardConfig extends WidgetCardBaseConfig {
  readonly unit?: string;
  readonly entity?: string;
  readonly entry_id?: string;
  readonly show_header?: boolean;
  readonly show_unit_badge?: boolean;
  readonly show_profile_badge?: boolean;
  readonly sync_selected_unit?: boolean;
  readonly gateway_clock_status?: GatewayClockStateKind | null;
}

export type ScheduleClockWarningKind = "no_ntp" | "tz_mismatch" | "clock_drift";

export interface WeekdayPointGroup {
  readonly day: WeekdayIndex;
  readonly points: readonly ScheduleSwitchPointPayload[];
}

export interface TimelineSegment {
  readonly startMinute: number;
  readonly endMinute: number;
  readonly startPct: number;
  readonly widthPct: number;
  readonly mode: ScheduleModeKind;
  readonly tone: ScheduleSegmentTone;
  readonly supplyAirflow: number | null;
  readonly extractAirflow: number | null;
  readonly isCarryOver: boolean;
  readonly sourceDay: WeekdayIndex;
  readonly sourceHour: number;
  readonly sourceMinute: number;
}

export interface ScheduleDraft {
  readonly editSlot: number | null;
  readonly expectedDay: WeekdayIndex | null;
  readonly expectedHour: number | null;
  readonly expectedMinute: number | null;
  readonly days: readonly WeekdayIndex[];
  readonly timeText: string;
  readonly mode: ScheduleModeKind;
  readonly manualAirflow: number;
  readonly supplyAirflow: number;
  readonly extractAirflow: number;
}

export type ScheduleValidationCode =
  | "select_day"
  | "invalid_time"
  | "mode_not_allowed"
  | "unbalanced_zero"
  | "manual_airflow_range"
  | "total_limit"
  | "duplicate_time"
  | "day_limit";

export interface ScheduleValidationIssue {
  readonly code: ScheduleValidationCode;
  readonly message: string;
}

const _MODE_LABEL_KEYS: Readonly<Record<ScheduleModeKind, ScheduleCardI18nKey>> = {
  off: "mode_off",
  low: "mode_low",
  medium: "mode_medium",
  high: "mode_high",
  manual: "mode_manual",
  unbalanced: "mode_unbalanced",
  humidity_control: "mode_humidity_control",
  co2_control: "mode_co2_control",
  automatic: "mode_automatic",
};

const _MODE_TONES: Readonly<Record<ScheduleModeKind, ScheduleSegmentTone>> = {
  off: "off",
  low: "low",
  medium: "medium",
  high: "high",
  manual: "manual",
  unbalanced: "unbalanced",
  humidity_control: "sensor",
  co2_control: "sensor",
  automatic: "sensor",
};

const _TIME_RE = /^(\d{1,2}):(\d{2})$/;

/** Normalize any weekday index into `0..6` (Monday = 0), falling back to `0`. */
export function normalizeWeekday(raw: number | null | undefined): WeekdayIndex {
  if (typeof raw !== "number" || !Number.isInteger(raw) || raw < 0 || raw > 6) {
    return 0;
  }
  return raw as WeekdayIndex;
}

/** Return the localized short weekday label (`Mon` / `Mo`) for a `0..6` index. */
export function weekdayShortLabel(day: number, lang: string | null | undefined): string {
  const key = DAY_SHORT_KEYS[normalizeWeekday(day)];
  return tCard(COMMON_UI_I18N, lang, key);
}

/** Return the localized full weekday label (`Monday` / `Montag`) for a `0..6` index. */
export function weekdayFullLabel(day: number, lang: string | null | undefined): string {
  const key = DAY_FULL_KEYS[normalizeWeekday(day)];
  return tCard(COMMON_UI_I18N, lang, key);
}

/** Prototype-safe lookup mapping a schedule mode to its `SCHEDULE_CARD_I18N` key. */
export function scheduleModeLabelKey(mode: string | null | undefined): ScheduleCardI18nKey | null {
  return ownGet(_MODE_LABEL_KEYS, mode) ?? null;
}

/** Prototype-safe lookup mapping a schedule mode to its visual timeline tone. */
export function scheduleModeTone(mode: string | null | undefined): ScheduleSegmentTone {
  return ownGet(_MODE_TONES, mode) ?? "off";
}

/** Format an integer hour & minute pair as 24-hour `HH:MM`. */
export function formatScheduleTime(hour: number, minute: number): string {
  const h = Math.min(23, Math.max(0, Math.trunc(hour) || 0));
  const m = Math.min(59, Math.max(0, Math.trunc(minute) || 0));
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/** Parse a strict 24-hour `HH:MM` string, returning `null` if malformed or out of range. */
export function parseScheduleTime(raw: string | null | undefined): {
  readonly hour: number;
  readonly minute: number;
} | null {
  if (typeof raw !== "string") return null;
  const match = _TIME_RE.exec(raw.trim());
  if (!match) return null;
  const hour = Number.parseInt(match[1], 10);
  const minute = Number.parseInt(match[2], 10);
  if (hour > 23 || minute > 59) return null;
  return { hour, minute };
}

/** Snap an airflow value onto the schedule's nominal `10 m³/h` step scale. */
export function snapScheduleAirflow(value: number, min = 0, max = SCHEDULE_AIRFLOW_MAX): number {
  if (!Number.isFinite(value)) return min;
  const stepped = Math.round(value / SCHEDULE_AIRFLOW_STEP) * SCHEDULE_AIRFLOW_STEP;
  return Math.min(max, Math.max(min, stepped));
}

/** Format a localized mode label (optionally enriched with preset or manual airflow). */
export function formatScheduleModeSummary(
  mode: ScheduleModeKind | string,
  supplyAirflow: number | null | undefined,
  extractAirflow: number | null | undefined,
  presets: PresetAirflowsPayload | null | undefined,
  lang: string | null | undefined,
): string {
  const labelKey = scheduleModeLabelKey(mode);
  const baseLabel = labelKey ? tCard(SCHEDULE_CARD_I18N, lang, labelKey) : String(mode ?? "");

  if (mode === "low" && typeof presets?.low === "number" && Number.isFinite(presets.low)) {
    return `${baseLabel} (${formatAirflow(presets.low)})`;
  }
  if (mode === "medium" && typeof presets?.medium === "number" && Number.isFinite(presets.medium)) {
    return `${baseLabel} (${formatAirflow(presets.medium)})`;
  }
  if (mode === "high" && typeof presets?.high === "number" && Number.isFinite(presets.high)) {
    return `${baseLabel} (${formatAirflow(presets.high)})`;
  }
  if (mode === "manual" && typeof supplyAirflow === "number" && Number.isFinite(supplyAirflow)) {
    return `${baseLabel} (${formatAirflow(supplyAirflow)})`;
  }
  if (mode === "unbalanced") {
    const sup =
      typeof supplyAirflow === "number" && Number.isFinite(supplyAirflow)
        ? Math.round(supplyAirflow)
        : 0;
    const ext =
      typeof extractAirflow === "number" && Number.isFinite(extractAirflow)
        ? Math.round(extractAirflow)
        : 0;
    const common = resolveCardLabels(COMMON_UI_I18N, lang);
    return `${baseLabel} (${common.supply} ${sup} / ${common.extract} ${ext}\u00a0${common.m3h_unit})`;
  }
  return baseLabel;
}

/** Concise label rendered inside wide timeline track segments. */
export function formatScheduleModeShort(
  mode: ScheduleModeKind | string,
  supplyAirflow: number | null | undefined,
  extractAirflow: number | null | undefined,
  presets: PresetAirflowsPayload | null | undefined,
  lang: string | null | undefined,
): string {
  switch (mode) {
    case "off":
      return tCard(SCHEDULE_CARD_I18N, lang, "mode_off");
    case "low":
      return typeof presets?.low === "number" && Number.isFinite(presets.low)
        ? `${Math.round(presets.low)}`
        : tCard(SCHEDULE_CARD_I18N, lang, "mode_low");
    case "medium":
      return typeof presets?.medium === "number" && Number.isFinite(presets.medium)
        ? `${Math.round(presets.medium)}`
        : tCard(SCHEDULE_CARD_I18N, lang, "mode_medium");
    case "high":
      return typeof presets?.high === "number" && Number.isFinite(presets.high)
        ? `${Math.round(presets.high)}`
        : tCard(SCHEDULE_CARD_I18N, lang, "mode_high");
    case "manual":
      return typeof supplyAirflow === "number" && Number.isFinite(supplyAirflow)
        ? `${Math.round(supplyAirflow)}`
        : tCard(SCHEDULE_CARD_I18N, lang, "mode_manual");
    case "unbalanced": {
      const sup =
        typeof supplyAirflow === "number" && Number.isFinite(supplyAirflow)
          ? Math.round(supplyAirflow)
          : 0;
      const ext =
        typeof extractAirflow === "number" && Number.isFinite(extractAirflow)
          ? Math.round(extractAirflow)
          : 0;
      return `${sup}/${ext}`;
    }
    case "humidity_control":
      return "rH";
    case "co2_control":
      return "CO₂";
    case "automatic":
      return tCard(SCHEDULE_CARD_I18N, lang, "mode_automatic");
    default:
      return "";
  }
}

/** Sort switchpoints chronologically by `(day_of_week, hour, minute, slot)`. */
export function sortSchedulePoints(
  points: readonly ScheduleSwitchPointPayload[],
): ScheduleSwitchPointPayload[] {
  return [...points].sort(
    (a, b) =>
      a.day_of_week - b.day_of_week || a.hour - b.hour || a.minute - b.minute || a.slot - b.slot,
  );
}

/** Filter sorted switchpoints belonging to a specific weekday. */
export function pointsForDay(
  sortedPoints: readonly ScheduleSwitchPointPayload[],
  day: WeekdayIndex,
): ScheduleSwitchPointPayload[] {
  return sortedPoints.filter((point) => point.day_of_week === day);
}

/**
 * Find the switchpoint active across `00:00` carried over into `day` from an
 * earlier day of the week (wrapping cleanly from Sunday/last active day to Monday).
 * Returns `null` when the weekly schedule has no switchpoints at all.
 */
export function findCarryOverPoint(
  sortedPoints: readonly ScheduleSwitchPointPayload[],
  day: WeekdayIndex,
): ScheduleSwitchPointPayload | null {
  if (sortedPoints.length === 0) return null;
  let candidate: ScheduleSwitchPointPayload | null = null;
  for (const point of sortedPoints) {
    if (point.day_of_week < day) {
      candidate = point;
    } else {
      break;
    }
  }
  return candidate ?? sortedPoints[sortedPoints.length - 1];
}

/**
 * Compute contiguous 24-hour (`0..1440` min) timeline segments for `day`,
 * including overnight carry-over from the preceding switchpoint across days
 * and week wrap-around.
 */
export function buildDayTimelineSegments(
  sortedPoints: readonly ScheduleSwitchPointPayload[],
  day: WeekdayIndex,
): TimelineSegment[] {
  if (sortedPoints.length === 0) return [];

  const dayPts = pointsForDay(sortedPoints, day);
  const carry = findCarryOverPoint(sortedPoints, day) ?? sortedPoints[sortedPoints.length - 1];
  const segments: TimelineSegment[] = [];

  const pushSegment = (
    startMinute: number,
    endMinute: number,
    source: ScheduleSwitchPointPayload,
    isCarryOver: boolean,
  ): void => {
    if (endMinute <= startMinute) return;
    segments.push({
      startMinute,
      endMinute,
      startPct: (startMinute / MINUTES_PER_DAY) * 100,
      widthPct: ((endMinute - startMinute) / MINUTES_PER_DAY) * 100,
      mode: source.mode,
      tone: scheduleModeTone(source.mode),
      supplyAirflow: source.supply_airflow,
      extractAirflow: source.extract_airflow,
      isCarryOver,
      sourceDay: normalizeWeekday(source.day_of_week),
      sourceHour: source.hour,
      sourceMinute: source.minute,
    });
  };

  if (dayPts.length === 0) {
    pushSegment(0, MINUTES_PER_DAY, carry, true);
    return segments;
  }

  let cursor = 0;
  const firstStart = Math.min(MINUTES_PER_DAY, Math.max(0, dayPts[0].hour * 60 + dayPts[0].minute));
  if (firstStart > 0) {
    pushSegment(0, firstStart, carry, true);
    cursor = firstStart;
  }

  for (let i = 0; i < dayPts.length; i += 1) {
    const point = dayPts[i];
    const start = Math.min(MINUTES_PER_DAY, Math.max(cursor, point.hour * 60 + point.minute));
    const nextStart =
      i + 1 < dayPts.length
        ? Math.min(MINUTES_PER_DAY, Math.max(start, dayPts[i + 1].hour * 60 + dayPts[i + 1].minute))
        : MINUTES_PER_DAY;
    pushSegment(start, nextStart, point, false);
    cursor = nextStart;
  }

  return segments;
}

/** Format a minute offset `0..1440` as `HH:MM` (allowing `24:00` for day end). */
export function formatSegmentBoundary(minuteOfDay: number): string {
  if (minuteOfDay >= MINUTES_PER_DAY) return "24:00";
  const clamped = Math.max(0, Math.floor(minuteOfDay));
  return formatScheduleTime(Math.floor(clamped / 60), clamped % 60);
}

/**
 * Compute the horizontal percentage (`0..100`) for the vertical "Now" marker on
 * today's 24-hour timeline track from the server's local minute-of-day plus
 * elapsed minutes since the payload arrived. Returns `null` when the base
 * minute-of-day is missing or outside `[0, 1440)`.
 */
export function computeNowIndicatorPercent(
  todayMinuteOfDay: number | null | undefined,
  elapsedMinutes = 0,
): number | null {
  if (
    typeof todayMinuteOfDay !== "number" ||
    !Number.isFinite(todayMinuteOfDay) ||
    todayMinuteOfDay < 0 ||
    todayMinuteOfDay >= MINUTES_PER_DAY
  ) {
    return null;
  }
  const safeElapsed =
    typeof elapsedMinutes === "number" && Number.isFinite(elapsedMinutes) && elapsedMinutes > 0
      ? Math.floor(elapsedMinutes)
      : 0;
  const minute = (todayMinuteOfDay + safeElapsed) % MINUTES_PER_DAY;
  return (minute / MINUTES_PER_DAY) * 100;
}

/**
 * Build a screen-reader window summary for a day tab (appended as `.mv-sr-only`
 * after visible weekday + count text to satisfy WCAG 2.5.3 Label in Name).
 */
export function buildDayAccessibleSummary(
  day: WeekdayIndex,
  sortedPoints: readonly ScheduleSwitchPointPayload[],
  presets: PresetAirflowsPayload | null | undefined,
  lang: string | null | undefined,
): string {
  const fullDay = weekdayFullLabel(day, lang);
  const dayPts = pointsForDay(sortedPoints, day);
  const countText =
    dayPts.length === 0
      ? tCard(SCHEDULE_CARD_I18N, lang, "day_tab_summary_empty", { day: fullDay })
      : dayPts.length === 1
        ? tCard(SCHEDULE_CARD_I18N, lang, "day_tab_summary_one", { day: fullDay })
        : tCard(SCHEDULE_CARD_I18N, lang, "day_tab_summary", {
            day: fullDay,
            count: dayPts.length,
          });

  const segments = buildDayTimelineSegments(sortedPoints, day);
  if (segments.length === 0) return countText;

  const windows = segments.map((seg) => {
    const start = formatSegmentBoundary(seg.startMinute);
    const end = formatSegmentBoundary(seg.endMinute);
    const modeText = formatScheduleModeSummary(
      seg.mode,
      seg.supplyAirflow,
      seg.extractAirflow,
      presets,
      lang,
    );
    return `${start}–${end} ${modeText}`;
  });
  return `${countText}. ${windows.join(", ")}`;
}

/** Pick the safest default schedule mode supported by the unit's `allowed_modes`. */
export function defaultScheduleMode(allowedModes: readonly ScheduleModeKind[]): ScheduleModeKind {
  if (allowedModes.includes("medium")) return "medium";
  if (allowedModes.includes("low")) return "low";
  if (allowedModes.length > 0) return allowedModes[0];
  return "medium";
}

/** Create a new Add-mode draft pre-selecting `days`. */
export function createAddDraft(
  days: readonly WeekdayIndex[],
  allowedModes: readonly ScheduleModeKind[],
): ScheduleDraft {
  const uniqueDays = Array.from(new Set(days.map(normalizeWeekday))).sort((a, b) => a - b);
  return {
    editSlot: null,
    expectedDay: null,
    expectedHour: null,
    expectedMinute: null,
    days: uniqueDays.length > 0 ? uniqueDays : [0],
    timeText: "07:00",
    mode: defaultScheduleMode(allowedModes),
    manualAirflow: 40,
    supplyAirflow: 30,
    extractAirflow: 60,
  };
}

/** Create an Edit-mode draft pre-populated from an existing switchpoint. */
export function createEditDraft(point: ScheduleSwitchPointPayload): ScheduleDraft {
  const day = normalizeWeekday(point.day_of_week);
  const manualFlow =
    point.mode === "manual" && typeof point.supply_airflow === "number"
      ? snapScheduleAirflow(point.supply_airflow, SCHEDULE_MANUAL_AIRFLOW_MIN)
      : 40;
  const supplyFlow =
    point.mode === "unbalanced" && typeof point.supply_airflow === "number"
      ? snapScheduleAirflow(point.supply_airflow, 0)
      : 30;
  const extractFlow =
    point.mode === "unbalanced" && typeof point.extract_airflow === "number"
      ? snapScheduleAirflow(point.extract_airflow, 0)
      : 60;

  return {
    editSlot: point.slot,
    expectedDay: day,
    expectedHour: point.hour,
    expectedMinute: point.minute,
    days: [day],
    timeText: formatScheduleTime(point.hour, point.minute),
    mode: point.mode,
    manualAirflow: manualFlow,
    supplyAirflow: supplyFlow,
    extractAirflow: extractFlow,
  };
}

/** Validate an Add/Edit draft in real time against firmware & profile limits. */
export function validateScheduleDraft(
  draft: ScheduleDraft,
  payload: Pick<UnitSchedulePayload, "points" | "allowed_modes" | "max_slots" | "max_per_day">,
  lang: string | null | undefined,
): ScheduleValidationIssue | null {
  const uniqueDays = Array.from(new Set(draft.days.map(normalizeWeekday))).sort((a, b) => a - b);
  if (uniqueDays.length === 0) {
    return {
      code: "select_day",
      message: tCard(SCHEDULE_CARD_I18N, lang, "validation_select_day"),
    };
  }

  const parsedTime = parseScheduleTime(draft.timeText);
  if (!parsedTime) {
    return {
      code: "invalid_time",
      message: tCard(SCHEDULE_CARD_I18N, lang, "validation_invalid_time"),
    };
  }

  if (payload.allowed_modes.length > 0 && !payload.allowed_modes.includes(draft.mode)) {
    return {
      code: "mode_not_allowed",
      message: tCard(SCHEDULE_CARD_I18N, lang, "form_mode_label"),
    };
  }

  if (draft.mode === "manual") {
    if (
      !Number.isFinite(draft.manualAirflow) ||
      draft.manualAirflow < SCHEDULE_MANUAL_AIRFLOW_MIN ||
      draft.manualAirflow > SCHEDULE_AIRFLOW_MAX
    ) {
      return {
        code: "manual_airflow_range",
        message: tCard(SCHEDULE_CARD_I18N, lang, "form_airflow_label"),
      };
    }
  }

  if (draft.mode === "unbalanced") {
    const sup = Number.isFinite(draft.supplyAirflow) ? draft.supplyAirflow : 0;
    const ext = Number.isFinite(draft.extractAirflow) ? draft.extractAirflow : 0;
    if (sup <= 0 && ext <= 0) {
      return {
        code: "unbalanced_zero",
        message: tCard(SCHEDULE_CARD_I18N, lang, "validation_unbalanced_zero"),
      };
    }
  }

  const maxSlots =
    Number.isInteger(payload.max_slots) && payload.max_slots > 0
      ? payload.max_slots
      : SCHEDULE_DEFAULT_MAX_SLOTS;
  const maxPerDay =
    Number.isInteger(payload.max_per_day) && payload.max_per_day > 0
      ? payload.max_per_day
      : SCHEDULE_DEFAULT_MAX_PER_DAY;

  const others =
    draft.editSlot !== null
      ? payload.points.filter((point) => point.slot !== draft.editSlot)
      : payload.points;

  if (others.length + uniqueDays.length > maxSlots) {
    return {
      code: "total_limit",
      message: tCard(SCHEDULE_CARD_I18N, lang, "validation_total_limit", { max: maxSlots }),
    };
  }

  const timeFormatted = formatScheduleTime(parsedTime.hour, parsedTime.minute);
  for (const day of uniqueDays) {
    const sameDay = others.filter((point) => point.day_of_week === day);
    if (
      sameDay.some((point) => point.hour === parsedTime.hour && point.minute === parsedTime.minute)
    ) {
      return {
        code: "duplicate_time",
        message: tCard(SCHEDULE_CARD_I18N, lang, "validation_duplicate_time", {
          day: weekdayFullLabel(day, lang),
          time: timeFormatted,
        }),
      };
    }
    if (sameDay.length >= maxPerDay) {
      return {
        code: "day_limit",
        message: tCard(SCHEDULE_CARD_I18N, lang, "validation_day_limit", {
          day: weekdayFullLabel(day, lang),
          max: maxPerDay,
        }),
      };
    }
  }

  return null;
}

/** Build the WebSocket request message for `meltem_ventilation/save_schedule_point`. */
export function buildSaveSchedulePayload(
  draft: ScheduleDraft,
  unitKey: string,
  entryId: string | null | undefined,
  lang: string,
): HassWebSocketMessage | null {
  const parsedTime = parseScheduleTime(draft.timeText);
  if (!parsedTime) return null;
  const uniqueDays = Array.from(new Set(draft.days.map(normalizeWeekday))).sort((a, b) => a - b);
  if (uniqueDays.length === 0) return null;

  const msg: HassWebSocketMessage = {
    type: WS_COMMANDS.saveSchedulePoint,
    unit: unitKey,
    days: draft.editSlot !== null ? [uniqueDays[0]] : uniqueDays,
    hour: parsedTime.hour,
    minute: parsedTime.minute,
    mode: draft.mode,
    language: lang,
  };

  if (entryId) {
    msg.entry_id = entryId;
  }

  if (draft.mode === "manual") {
    msg.supply_airflow = snapScheduleAirflow(draft.manualAirflow, SCHEDULE_MANUAL_AIRFLOW_MIN);
  } else if (draft.mode === "unbalanced") {
    msg.supply_airflow = snapScheduleAirflow(draft.supplyAirflow, 0);
    msg.extract_airflow = snapScheduleAirflow(draft.extractAirflow, 0);
  }

  if (draft.editSlot !== null) {
    msg.slot = draft.editSlot;
    if (
      draft.expectedDay !== null &&
      draft.expectedHour !== null &&
      draft.expectedMinute !== null
    ) {
      msg.expected_day = draft.expectedDay;
      msg.expected_hour = draft.expectedHour;
      msg.expected_minute = draft.expectedMinute;
    }
  }

  return msg;
}

/** Build the WebSocket request message for `meltem_ventilation/delete_schedule_point`. */
export function buildDeleteSchedulePayload(
  point: ScheduleSwitchPointPayload,
  unitKey: string,
  entryId: string | null | undefined,
  lang: string,
): HassWebSocketMessage {
  const msg: HassWebSocketMessage = {
    type: WS_COMMANDS.deleteSchedulePoint,
    unit: unitKey,
    slot: point.slot,
    expected_day: point.day_of_week,
    expected_hour: point.hour,
    expected_minute: point.minute,
    language: lang,
  };
  if (entryId) {
    msg.entry_id = entryId;
  }
  return msg;
}

/** Localize incompatible schedule mode names for a copy target. */
export function copyTargetIncompatibleLabels(
  target: Pick<ScheduleCopyTargetPayload, "incompatible_modes">,
  lang: string | null | undefined,
): string[] {
  const labels: string[] = [];
  for (const mode of target.incompatible_modes) {
    const key = scheduleModeLabelKey(mode);
    labels.push(key ? tCard(SCHEDULE_CARD_I18N, lang, key) : String(mode));
  }
  return labels;
}

/** Group sorted switchpoints by weekday (`0..6`), omitting empty days. */
export function groupPointsByWeekday(
  sortedPoints: readonly ScheduleSwitchPointPayload[],
): readonly WeekdayPointGroup[] {
  const buckets = new Map<WeekdayIndex, ScheduleSwitchPointPayload[]>();
  for (const point of sortedPoints) {
    const day = normalizeWeekday(point.day_of_week);
    let list = buckets.get(day);
    if (!list) {
      list = [];
      buckets.set(day, list);
    }
    list.push(point);
  }
  const groups: WeekdayPointGroup[] = [];
  for (const day of WEEKDAY_INDICES) {
    const list = buckets.get(day);
    if (list && list.length > 0) {
      groups.push({ day, points: list });
    }
  }
  return groups;
}

/**
 * Determine whether `label` fits inside a timeline track segment given the
 * measured track width in CSS pixels (preventing narrow mobile clipping).
 */
export function shouldShowTimelineSegmentLabel(
  widthPct: number,
  label: string,
  trackWidthPx: number,
): boolean {
  if (!label || !Number.isFinite(widthPct) || widthPct <= 0) return false;
  const effectiveTrackPx = Number.isFinite(trackWidthPx) && trackWidthPx > 0 ? trackWidthPx : 320;
  const segPx = (widthPct / 100) * effectiveTrackPx;
  const neededPx = label.length * 6.8 + 10;
  return segPx >= neededPx;
}

const _CLOCK_WARNINGS = new Set<string>(["no_ntp", "tz_mismatch", "clock_drift"]);

/** Parse a known gateway clock status value into a typed `GatewayClockStateKind`. */
export function parseGatewayClockStatus(raw: unknown): GatewayClockStateKind | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim();
  if (
    cleaned === "synced" ||
    cleaned === "no_ntp" ||
    cleaned === "tz_mismatch" ||
    cleaned === "clock_drift" ||
    cleaned === "unknown"
  ) {
    return cleaned;
  }
  return null;
}

function _asClockWarning(raw: unknown): ScheduleClockWarningKind | null {
  if (typeof raw !== "string") return null;
  const cleaned = raw.trim();
  return _CLOCK_WARNINGS.has(cleaned) ? (cleaned as ScheduleClockWarningKind) : null;
}

/**
 * Detect whether the Meltem gateway clock currently reports a schedule-affecting
 * warning (`no_ntp`, `tz_mismatch`, or `clock_drift`) from config, payload, or
 * live Home Assistant `sensor.*_gateway_clock_status` state.
 */
export function resolveScheduleClockWarning(
  payload: Readonly<UnitSchedulePayload>,
  config: Readonly<ScheduleCardConfig>,
  hass?: HomeAssistant | null,
): ScheduleClockWarningKind | null {
  const fromConfig = _asClockWarning(config.gateway_clock_status);
  if (fromConfig) return fromConfig;

  const extra = payload as unknown as Readonly<Record<string, unknown>>;
  const fromPayload = _asClockWarning(ownGet(extra, "gateway_clock_status"));
  if (fromPayload) return fromPayload;

  const states = hass?.states;
  if (!states) return null;
  for (const entityId of Object.keys(states)) {
    if (entityId.startsWith("sensor.") && entityId.endsWith("_gateway_clock_status")) {
      const entity = ownGet(states, entityId);
      const warning = _asClockWarning(entity?.state);
      if (warning) return warning;
    }
  }
  return null;
}

/** Find gateway clock-status entity IDs in `hass.states` for reactive watch keys. */
export function findGatewayClockEntityIds(hass?: HomeAssistant | null): readonly string[] {
  const states = hass?.states;
  if (!states) return [];
  const ids: string[] = [];
  for (const entityId of Object.keys(states)) {
    if (entityId.startsWith("sensor.") && entityId.endsWith("_gateway_clock_status")) {
      ids.push(entityId);
    }
  }
  return ids;
}

/**
 * Detect whether register `41106` reports an active manual override pausing
 * an enabled weekly schedule until the next switchpoint.
 */
export function resolveScheduleManualOverride(
  payload: Readonly<UnitSchedulePayload>,
  hass?: HomeAssistant | null,
): boolean {
  if (payload.time_program_active !== true) return false;
  const extra = payload as unknown as Readonly<Record<string, unknown>>;
  if (
    ownGet(extra, "time_program_manual_override") === true ||
    ownGet(extra, "time_program_state") === "manual_override" ||
    ownGet(extra, "scheduler_state") === 2
  ) {
    return true;
  }
  const tpEntityId = payload.time_program_entity_id;
  if (!tpEntityId || !hass?.states) return false;
  const attrs = ownGet(hass.states, tpEntityId)?.attributes;
  if (!attrs) return false;
  return (
    ownGet(attrs, "manual_override") === true ||
    ownGet(attrs, "time_program_state") === "manual_override" ||
    ownGet(attrs, "scheduler_state") === 2
  );
}

const _CONFLICT_ERR_RE =
  /changed on the unit|expected_(?:day|hour|minute)|mismatch|conflict|stale|out of date|modified concurrently|zwischenzeitlich|abweich/i;

/** Detect optimistic-concurrency timestamp conflicts returned by schedule mutations. */
export function isScheduleConflictError(err: unknown, extractedMessage: string): boolean {
  if (err && typeof err === "object") {
    const code = ownGet(err as Record<string, unknown>, "code");
    if (
      typeof code === "string" &&
      /^(?:conflict|schedule_conflict|stale_schedule|concurrency_conflict)$/i.test(code.trim())
    ) {
      return true;
    }
  }
  return _CONFLICT_ERR_RE.test(extractedMessage);
}
