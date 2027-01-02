import { describe, expect, it } from "vitest";

import { cardMeta } from "../src/cards/meta.ts";
import {
  buildDayAccessibleSummary,
  buildDayTimelineSegments,
  buildDeleteSchedulePayload,
  buildSaveSchedulePayload,
  computeNowIndicatorPercent,
  copyTargetIncompatibleLabels,
  createAddDraft,
  createEditDraft,
  defaultScheduleMode,
  findCarryOverPoint,
  formatScheduleModeShort,
  formatScheduleModeSummary,
  formatScheduleTime,
  formatSegmentBoundary,
  normalizeWeekday,
  parseScheduleTime,
  pointsForDay,
  scheduleModeLabelKey,
  scheduleModeTone,
  snapScheduleAirflow,
  sortSchedulePoints,
  validateScheduleDraft,
  weekdayFullLabel,
  weekdayShortLabel,
} from "../src/cards/schedule/schedule-logic.ts";
import type { ScheduleModeKind } from "../src/generated/ws_types.ts";
import { WS_COMMANDS } from "../src/shared/ws_commands.ts";
import {
  makeScheduleCopyTarget,
  makeScheduleSwitchPoint,
  makeUnitSchedulePayload,
} from "./helpers/fixtures.ts";

const PROTO_KEYS = ["constructor", "toString", "__proto__", "valueOf", "hasOwnProperty"] as const;

describe("schedule-logic pure helpers", () => {
  it("normalizes weekdays, formats and parses 24h times, and snaps nominal airflows", () => {
    expect(normalizeWeekday(0)).toBe(0);
    expect(normalizeWeekday(6)).toBe(6);
    expect(normalizeWeekday(-1)).toBe(0);
    expect(normalizeWeekday(7)).toBe(0);
    expect(normalizeWeekday(2.5)).toBe(0);
    expect(normalizeWeekday(null)).toBe(0);

    expect(weekdayShortLabel(0, "en")).toBe("Mon");
    expect(weekdayShortLabel(6, "de")).toBe("So");
    expect(weekdayFullLabel(2, "en")).toBe("Wednesday");
    expect(weekdayFullLabel(2, "de")).toBe("Mittwoch");

    expect(formatScheduleTime(7, 5)).toBe("07:05");
    expect(formatScheduleTime(23, 59)).toBe("23:59");
    expect(formatSegmentBoundary(0)).toBe("00:00");
    expect(formatSegmentBoundary(1440)).toBe("24:00");

    expect(computeNowIndicatorPercent(0, 0)).toBe(0);
    expect(computeNowIndicatorPercent(720, 0)).toBe(50);
    expect(computeNowIndicatorPercent(1200, 0)).toBeCloseTo((1200 / 1440) * 100, 6);
    expect(computeNowIndicatorPercent(1439, 0)).toBeCloseTo((1439 / 1440) * 100, 6);
    expect(computeNowIndicatorPercent(720, 60)).toBeCloseTo((780 / 1440) * 100, 6);
    expect(computeNowIndicatorPercent(1435, 10)).toBeCloseTo((5 / 1440) * 100, 6);
    expect(computeNowIndicatorPercent(720, -15)).toBe(50);
    expect(computeNowIndicatorPercent(720, Number.NaN)).toBe(50);
    expect(computeNowIndicatorPercent(-1, 0)).toBeNull();
    expect(computeNowIndicatorPercent(1440, 0)).toBeNull();
    expect(computeNowIndicatorPercent(Number.NaN, 0)).toBeNull();
    expect(computeNowIndicatorPercent(Number.POSITIVE_INFINITY, 0)).toBeNull();
    expect(computeNowIndicatorPercent(null, 0)).toBeNull();
    expect(computeNowIndicatorPercent(undefined, 0)).toBeNull();

    expect(parseScheduleTime("07:30")).toEqual({ hour: 7, minute: 30 });
    expect(parseScheduleTime("9:05")).toEqual({ hour: 9, minute: 5 });
    expect(parseScheduleTime("24:00")).toBeNull();
    expect(parseScheduleTime("12:60")).toBeNull();
    expect(parseScheduleTime("invalid")).toBeNull();
    expect(parseScheduleTime("")).toBeNull();
    expect(parseScheduleTime(null)).toBeNull();
    expect(formatScheduleTime(Number.NaN, Number.NaN)).toBe("00:00");

    expect(snapScheduleAirflow(44, 10, 100)).toBe(40);
    expect(snapScheduleAirflow(46, 10, 100)).toBe(50);
    expect(snapScheduleAirflow(0, 10, 100)).toBe(10);
    expect(snapScheduleAirflow(130, 0, 100)).toBe(100);
    expect(snapScheduleAirflow(Number.NaN, 10, 100)).toBe(10);
  });

  it("formats mode summaries and short timeline labels across EN and DE", () => {
    const presets = { low: 10, medium: 30, high: 60 };
    expect(formatScheduleModeSummary("low", null, null, presets, "en")).toBe("Low (10\u00a0m³/h)");
    expect(formatScheduleModeSummary("medium", null, null, presets, "de")).toBe(
      "Mittel (30\u00a0m³/h)",
    );
    expect(
      formatScheduleModeSummary("high", null, null, { low: null, medium: null, high: null }, "en"),
    ).toBe("High");
    expect(formatScheduleModeSummary("high", null, null, presets, "en")).toBe(
      "High (60\u00a0m³/h)",
    );
    expect(formatScheduleModeSummary("unbalanced", null, null, presets, "en")).toBe(
      "Unbalanced (Supply 0 / Extract 0\u00a0m³/h)",
    );
    expect(formatScheduleModeSummary("manual", 50, null, presets, "en")).toBe(
      "Manual (50\u00a0m³/h)",
    );
    expect(formatScheduleModeSummary("unbalanced", 30, 80, presets, "en")).toBe(
      "Unbalanced (Supply 30 / Extract 80\u00a0m³/h)",
    );
    expect(formatScheduleModeSummary("unbalanced", 30, 80, presets, "de")).toBe(
      "Unbalanciert (Zuluft 30 / Abluft 80\u00a0m³/h)",
    );

    expect(formatScheduleModeShort("low", null, null, presets, "en")).toBe("10");
    expect(formatScheduleModeShort("medium", null, null, presets, "en")).toBe("30");
    expect(formatScheduleModeShort("high", null, null, presets, "en")).toBe("60");
    expect(formatScheduleModeShort("manual", 70, null, presets, "en")).toBe("70");
    expect(formatScheduleModeShort("unbalanced", 30, 80, presets, "en")).toBe("30/80");
    expect(formatScheduleModeShort("humidity_control", null, null, presets, "en")).toBe("rH");
    expect(formatScheduleModeShort("co2_control", null, null, presets, "en")).toBe("CO₂");
    expect(formatScheduleModeShort("automatic", null, null, presets, "en")).toBe("Auto");
    expect(formatScheduleModeShort("off", null, null, presets, "de")).toBe("Aus");
    const noPresets = { low: null, medium: null, high: null };
    expect(formatScheduleModeShort("low", null, null, noPresets, "en")).toBe("Low");
    expect(formatScheduleModeShort("medium", null, null, noPresets, "en")).toBe("Medium");
    expect(formatScheduleModeShort("high", null, null, noPresets, "en")).toBe("High");
    expect(formatScheduleModeShort("manual", null, null, noPresets, "en")).toBe("Manual");
    expect(formatScheduleModeShort("unbalanced", null, null, noPresets, "en")).toBe("0/0");
  });

  it("computes 24h timeline segments with Sunday-to-Monday wrap, multi-day carry-over, and midnight takeover", () => {
    const unsorted = [
      makeScheduleSwitchPoint({ slot: 2, day_of_week: 6, hour: 23, minute: 0, mode: "off" }),
      makeScheduleSwitchPoint({ slot: 0, day_of_week: 0, hour: 7, minute: 0, mode: "medium" }),
      makeScheduleSwitchPoint({ slot: 1, day_of_week: 0, hour: 22, minute: 0, mode: "low" }),
      makeScheduleSwitchPoint({
        slot: 3,
        day_of_week: 3,
        hour: 0,
        minute: 0,
        mode: "high",
      }),
    ];
    const sorted = sortSchedulePoints(unsorted);
    expect(sorted.map((p) => `${p.day_of_week}:${p.hour}`)).toEqual(["0:7", "0:22", "3:0", "6:23"]);

    // Monday wraps carry-over from Sunday 23:00 (off).
    const monCarry = findCarryOverPoint(sorted, 0);
    expect(monCarry?.day_of_week).toBe(6);
    expect(monCarry?.mode).toBe("off");

    const monSegs = buildDayTimelineSegments(sorted, 0);
    expect(monSegs).toHaveLength(3);
    expect(monSegs[0]).toMatchObject({
      startMinute: 0,
      endMinute: 420,
      mode: "off",
      tone: "off",
      isCarryOver: true,
      sourceDay: 6,
    });
    expect(monSegs[1]).toMatchObject({
      startMinute: 420,
      endMinute: 1320,
      mode: "medium",
      tone: "medium",
      isCarryOver: false,
      sourceDay: 0,
    });
    expect(monSegs[2]).toMatchObject({
      startMinute: 1320,
      endMinute: 1440,
      mode: "low",
      tone: "low",
      isCarryOver: false,
      sourceDay: 0,
    });

    // Tuesday has no own points -> carries Monday 22:00 (low) across the full 24h day.
    const tueSegs = buildDayTimelineSegments(sorted, 1);
    expect(tueSegs).toHaveLength(1);
    expect(tueSegs[0]).toMatchObject({
      startMinute: 0,
      endMinute: 1440,
      widthPct: 100,
      mode: "low",
      isCarryOver: true,
      sourceDay: 0,
    });

    // Wednesday also carries Monday 22:00 across empty Tuesday.
    const wedSegs = buildDayTimelineSegments(sorted, 2);
    expect(wedSegs).toHaveLength(1);
    expect(wedSegs[0].sourceDay).toBe(0);
    expect(wedSegs[0].isCarryOver).toBe(true);

    // Thursday has a 00:00 switchpoint -> starts immediately with non-carry-over segment.
    const thuSegs = buildDayTimelineSegments(sorted, 3);
    expect(thuSegs).toHaveLength(1);
    expect(thuSegs[0]).toMatchObject({
      startMinute: 0,
      endMinute: 1440,
      mode: "high",
      isCarryOver: false,
      sourceDay: 3,
    });

    // Empty schedule produces no segments and no carry-over.
    expect(findCarryOverPoint([], 2)).toBeNull();
    expect(buildDayTimelineSegments([], 2)).toEqual([]);
    expect(pointsForDay(sorted, 0)).toHaveLength(2);

    const summary = buildDayAccessibleSummary(0, sorted, { low: 10, medium: 30, high: 60 }, "en");
    expect(summary).toContain("Monday: 2 switchpoints");
    expect(summary).toContain("00:00–07:00 Off");
    expect(summary).toContain("07:00–22:00 Medium (30\u00a0m³/h)");
    expect(buildDayAccessibleSummary(0, [], null, "en")).toBe("Monday: no switchpoints");
    expect(
      buildDayAccessibleSummary(
        3,
        [makeScheduleSwitchPoint({ slot: 0, day_of_week: 3, hour: 9, minute: 0, mode: "high" })],
        { low: 10, medium: 30, high: 60 },
        "en",
      ),
    ).toContain("Thursday: 1 switchpoint");
    // Overlapping duplicate timestamp on the same day skips zero-width segments safely.
    expect(
      buildDayTimelineSegments(
        [
          makeScheduleSwitchPoint({ slot: 0, day_of_week: 0, hour: 8, minute: 0, mode: "low" }),
          makeScheduleSwitchPoint({ slot: 1, day_of_week: 0, hour: 8, minute: 0, mode: "high" }),
        ],
        0,
      ).length,
    ).toBe(2);
  });

  it("validates Add/Edit drafts against duplicate times, day limit, total limit, and unbalanced 0/0", () => {
    const payload = makeUnitSchedulePayload();
    const baseDraft = createAddDraft([0], payload.allowed_modes);

    // Duplicate on Monday 07:00 (already in fixture).
    expect(validateScheduleDraft(baseDraft, payload, "en")?.code).toBe("duplicate_time");

    // Empty days selection.
    expect(validateScheduleDraft({ ...baseDraft, days: [] }, payload, "en")?.code).toBe(
      "select_day",
    );

    // Malformed time.
    expect(validateScheduleDraft({ ...baseDraft, timeText: "99:99" }, payload, "en")?.code).toBe(
      "invalid_time",
    );

    // Unbalanced 0/0 rejected.
    expect(
      validateScheduleDraft(
        {
          ...baseDraft,
          timeText: "09:00",
          mode: "unbalanced",
          supplyAirflow: 0,
          extractAirflow: 0,
        },
        payload,
        "en",
      )?.code,
    ).toBe("unbalanced_zero");

    // Valid unbalanced point passes.
    expect(
      validateScheduleDraft(
        {
          ...baseDraft,
          timeText: "09:00",
          mode: "unbalanced",
          supplyAirflow: 30,
          extractAirflow: 0,
        },
        payload,
        "en",
      ),
    ).toBeNull();

    // Per-day limit (6 points on day 2).
    const fullDayPoints = Array.from({ length: 6 }, (_, idx) =>
      makeScheduleSwitchPoint({ slot: idx, day_of_week: 2, hour: idx + 6, minute: 0 }),
    );
    const fullDayPayload = makeUnitSchedulePayload({ points: fullDayPoints });
    expect(
      validateScheduleDraft({ ...baseDraft, days: [2], timeText: "20:00" }, fullDayPayload, "en")
        ?.code,
    ).toBe("day_limit");

    // Total limit (42 points).
    const fullWeekPoints = Array.from({ length: 42 }, (_, idx) =>
      makeScheduleSwitchPoint({
        slot: idx,
        day_of_week: Math.floor(idx / 6),
        hour: (idx % 6) * 3 + 1,
        minute: 0,
      }),
    );
    const fullWeekPayload = makeUnitSchedulePayload({ points: fullWeekPoints });
    expect(
      validateScheduleDraft({ ...baseDraft, days: [0], timeText: "23:00" }, fullWeekPayload, "en")
        ?.code,
    ).toBe("total_limit");

    // Editing an existing point at its own timestamp is valid (excludes editSlot from duplicate/limit checks).
    const editDraft = createEditDraft(payload.points[0]);
    expect(validateScheduleDraft(editDraft, payload, "en")).toBeNull();

    // Disallowed mode & out-of-range manual airflow & fallback limits.
    expect(
      validateScheduleDraft(
        { ...baseDraft, timeText: "11:00", mode: "automatic" },
        makeUnitSchedulePayload({ allowed_modes: ["low", "medium"] }),
        "en",
      )?.code,
    ).toBe("mode_not_allowed");
    expect(
      validateScheduleDraft(
        { ...baseDraft, timeText: "11:00", mode: "manual", manualAirflow: 5 },
        payload,
        "en",
      )?.code,
    ).toBe("manual_airflow_range");
    expect(
      validateScheduleDraft(
        {
          ...baseDraft,
          timeText: "11:00",
          mode: "unbalanced",
          supplyAirflow: Number.NaN,
          extractAirflow: Number.NaN,
        },
        payload,
        "en",
      )?.code,
    ).toBe("unbalanced_zero");
    expect(
      validateScheduleDraft(
        { ...baseDraft, timeText: "11:00" },
        makeUnitSchedulePayload({ max_slots: 0, max_per_day: 0 }),
        "en",
      ),
    ).toBeNull();

    expect(defaultScheduleMode(["low", "high"])).toBe("low");
    expect(defaultScheduleMode(["automatic"])).toBe("automatic");
    expect(defaultScheduleMode([])).toBe("medium");
    expect(createAddDraft([], ["medium"]).days).toEqual([0]);
    expect(
      createEditDraft(
        makeScheduleSwitchPoint({ mode: "manual", supply_airflow: 70, extract_airflow: null }),
      ).manualAirflow,
    ).toBe(70);
    expect(
      buildSaveSchedulePayload({ ...baseDraft, timeText: "bad" }, "slave_2", null, "en"),
    ).toBeNull();
    expect(buildSaveSchedulePayload({ ...baseDraft, days: [] }, "slave_2", null, "en")).toBeNull();
    expect(buildDeleteSchedulePayload(payload.points[0], "slave_2", null, "en")).not.toHaveProperty(
      "entry_id",
    );
    expect(
      buildSaveSchedulePayload(
        { ...editDraft, expectedDay: null, expectedHour: null, expectedMinute: null },
        "slave_2",
        null,
        "en",
      ),
    ).not.toHaveProperty("expected_day");
  });

  it("builds save/delete WS payloads with optimistic-concurrency timestamps and exposes card metadata", () => {
    const addDraft = {
      ...createAddDraft([4, 0, 2], ["low", "medium", "manual", "unbalanced"]),
      timeText: "08:15",
      mode: "manual" as ScheduleModeKind,
      manualAirflow: 54,
    };
    expect(buildSaveSchedulePayload(addDraft, "slave_2", "e1", "en")).toEqual({
      type: WS_COMMANDS.saveSchedulePoint,
      unit: "slave_2",
      entry_id: "e1",
      days: [0, 2, 4],
      hour: 8,
      minute: 15,
      mode: "manual",
      supply_airflow: 50,
      language: "en",
    });

    const existing = makeScheduleSwitchPoint({
      slot: 3,
      day_of_week: 2,
      hour: 18,
      minute: 30,
      mode: "unbalanced",
      supply_airflow: 30,
      extract_airflow: 80,
    });
    const editDraft = {
      ...createEditDraft(existing),
      timeText: "19:00",
      supplyAirflow: 40,
      extractAirflow: 70,
    };
    expect(buildSaveSchedulePayload(editDraft, "slave_2", "e1", "de")).toEqual({
      type: WS_COMMANDS.saveSchedulePoint,
      unit: "slave_2",
      entry_id: "e1",
      days: [2],
      hour: 19,
      minute: 0,
      mode: "unbalanced",
      supply_airflow: 40,
      extract_airflow: 70,
      slot: 3,
      expected_day: 2,
      expected_hour: 18,
      expected_minute: 30,
      language: "de",
    });

    expect(buildDeleteSchedulePayload(existing, "slave_2", "e1", "en")).toEqual({
      type: WS_COMMANDS.deleteSchedulePoint,
      unit: "slave_2",
      entry_id: "e1",
      slot: 3,
      expected_day: 2,
      expected_hour: 18,
      expected_minute: 30,
      language: "en",
    });

    const scheduleMeta = cardMeta("meltem-schedule-card");
    expect(scheduleMeta.stubConfig()).toMatchObject({
      type: "custom:meltem-schedule-card",
      show_header: true,
    });
    expect(scheduleMeta.configForm().schema.length).toBeGreaterThan(0);
    expect(scheduleMeta.cardName?.("de")).toContain("Wochenzeitprogramm");
    expect(scheduleMeta.cardName?.("en")).toContain("Weekly Schedule");
    expect(scheduleMeta.cardName?.()).toBeTruthy();
    expect(scheduleMeta.card.name).toBeTruthy();
    expect(scheduleMeta.card.description).toBeTruthy();
    expect(scheduleMeta.configForm().computeLabel?.({ name: "unit" })).toBeTruthy();
    const prevLang = document.documentElement.lang;
    document.documentElement.lang = "de";
    try {
      expect(scheduleMeta.card.name).toContain("Wochenzeitprogramm");
      expect(scheduleMeta.card.description).toContain("24-Stunden");
      expect(scheduleMeta.configForm().computeLabel?.({ name: "unit" })).toContain("Lüftungsgerät");
    } finally {
      document.documentElement.lang = prevLang;
    }
  });

  it("handles prototype-pollution keys safely across all schedule-logic lookups", () => {
    const presets = { low: 10, medium: 30, high: 60 };
    const scheduleMeta = cardMeta("meltem-schedule-card");
    for (const key of PROTO_KEYS) {
      expect(scheduleModeLabelKey(key)).toBeNull();
      expect(scheduleModeTone(key)).toBe("off");
      expect(formatScheduleModeSummary(key, null, null, presets, "en")).toBe(key);
      expect(formatScheduleModeShort(key, null, null, presets, "en")).toBe("");
      const target = makeScheduleCopyTarget({
        key: "slave_3",
        name: "Bedroom",
        incompatible_modes: [key as ScheduleModeKind],
      });
      expect(copyTargetIncompatibleLabels(target, "en")).toEqual([key]);
      expect(scheduleMeta.configForm().computeLabel?.({ name: key })).toBe(key);
    }
  });
});
