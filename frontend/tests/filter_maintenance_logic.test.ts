import { describe, expect, it } from "vitest";

import {
  buildQuickArticleOptions,
  filterBadgeTone,
  filterBarPercent,
  filterUrgency,
  findSeriesGuide,
  formatEstimatedDueDate,
  formatFilterChangeDate,
  formatOperatingHoursYears,
  HOURS_PER_YEAR,
  hasMixedFilterProfiles,
  MAX_ARTICLE_NUMBER_LENGTH,
  MAX_NOTE_LENGTH,
  summarizeFilters,
  validateFilterFormInput,
} from "../src/cards/filters/filter-maintenance-logic.ts";
import {
  makeFilterMaintenanceItem as makeFilter,
  makeFilterReferenceGuide as makeGuide,
  makeFilterReferenceItem as makeRefItem,
  TEST_NOW_MS as NOW_MS,
} from "./helpers/fixtures.ts";

describe("filter-maintenance-logic", () => {
  it("classifies filter urgency across thresholds, rounding boundaries, and non-finite inputs", () => {
    expect(filterUrgency(makeFilter({ filter_change_due: true }))).toBe("due");
    expect(
      filterUrgency(makeFilter({ filter_change_due: true, days_until_filter_change: 45 })),
    ).toBe("due");
    expect(
      filterUrgency(makeFilter({ filter_change_due: true, days_until_filter_change: Number.NaN })),
    ).toBe("due");
    expect(filterUrgency(makeFilter({ days_until_filter_change: -5 }))).toBe("due");
    expect(filterUrgency(makeFilter({ days_until_filter_change: -0.4 }))).toBe("due");
    expect(filterUrgency(makeFilter({ days_until_filter_change: -0 }))).toBe("due");
    expect(filterUrgency(makeFilter({ days_until_filter_change: 0 }))).toBe("due");
    expect(filterUrgency(makeFilter({ days_until_filter_change: 0.4 }))).toBe("due");
    expect(filterUrgency(makeFilter({ days_until_filter_change: 0.5 }))).toBe("soon");
    expect(filterUrgency(makeFilter({ days_until_filter_change: 30 }))).toBe("soon");
    expect(filterUrgency(makeFilter({ days_until_filter_change: 30.4 }))).toBe("soon");
    expect(filterUrgency(makeFilter({ days_until_filter_change: 30.5 }))).toBe("ok");
    expect(filterUrgency(makeFilter({ days_until_filter_change: 180 }))).toBe("ok");
    expect(
      filterUrgency(
        makeFilter({ available: false, filter_change_due: null, days_until_filter_change: null }),
      ),
    ).toBe("unavailable");
    expect(
      filterUrgency(
        makeFilter({ available: true, filter_change_due: null, days_until_filter_change: null }),
      ),
    ).toBe("unknown");
    for (const nonFinite of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(
        filterUrgency(makeFilter({ available: true, days_until_filter_change: nonFinite })),
      ).toBe("unknown");
      expect(
        filterUrgency(makeFilter({ available: false, days_until_filter_change: nonFinite })),
      ).toBe("unavailable");
    }
  });

  it("computes remaining filter-life bar percentages for ok/soon and full alert bar for due", () => {
    expect(filterBarPercent(makeFilter({ filter_change_due: true }))).toBe(100);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: -1 }))).toBe(100);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 0 }))).toBe(100);
    expect(Object.is(filterBarPercent(makeFilter({ days_until_filter_change: 1 })), 0)).toBe(true);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 30 }))).toBe(8);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 182 }))).toBe(50);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 365 }))).toBe(100);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 500 }))).toBe(100);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: null }))).toBeNull();
    expect(filterBarPercent(makeFilter({ days_until_filter_change: Number.NaN }))).toBeNull();
  });

  it("summarizes filter urgency and half-year check counts and maps header badge tones", () => {
    const mixed = summarizeFilters([
      makeFilter({ filter_change_due: true, check_recommended: true }),
      makeFilter({ days_until_filter_change: 20, check_recommended: true }),
      makeFilter({ days_until_filter_change: 150, check_recommended: true }),
      makeFilter({ days_until_filter_change: 250, check_recommended: false }),
      makeFilter({ available: false, days_until_filter_change: null }),
      makeFilter({ available: true, days_until_filter_change: null }),
    ]);
    // Due unit with check_recommended=true is excluded from `check` count.
    expect(mixed).toEqual({
      due: 1,
      soon: 1,
      check: 2,
      ok: 2,
      unavailable: 1,
      unknown: 1,
      total: 6,
    });

    expect(filterBadgeTone(mixed)).toBe("error");
    expect(
      filterBadgeTone(
        summarizeFilters([makeFilter({ days_until_filter_change: 20, check_recommended: true })]),
      ),
    ).toBe("warn");
    expect(
      filterBadgeTone(
        summarizeFilters([makeFilter({ days_until_filter_change: 150, check_recommended: true })]),
      ),
    ).toBe("info");
    expect(filterBadgeTone(summarizeFilters([makeFilter({ days_until_filter_change: 250 })]))).toBe(
      "primary",
    );
    expect(
      filterBadgeTone(
        summarizeFilters([makeFilter({ available: false, days_until_filter_change: null })]),
      ),
    ).toBe("off");
    expect(
      filterBadgeTone(
        summarizeFilters([
          makeFilter({ days_until_filter_change: 250 }),
          makeFilter({ available: false, days_until_filter_change: null }),
        ]),
      ),
    ).toBe("info");
    expect(
      filterBadgeTone(
        summarizeFilters([makeFilter({ available: true, days_until_filter_change: null })]),
      ),
    ).toBe("info");
    expect(filterBadgeTone(summarizeFilters([]))).toBe("off");
  });

  it("detects mixed filter profiles while ignoring blank and padded labels", () => {
    expect(hasMixedFilterProfiles([])).toBe(false);
    expect(hasMixedFilterProfiles([makeFilter({ profile_label: "M-WRG-II" })])).toBe(false);
    expect(
      hasMixedFilterProfiles([
        makeFilter({ profile_label: "  M-WRG-II  " }),
        makeFilter({ profile_label: "M-WRG-II" }),
      ]),
    ).toBe(false);
    expect(
      hasMixedFilterProfiles([
        makeFilter({ profile_label: "M-WRG-II" }),
        makeFilter({ profile_label: "   " }),
      ]),
    ).toBe(false);
    expect(
      hasMixedFilterProfiles([
        makeFilter({ profile_label: "M-WRG-II (-FC)" }),
        makeFilter({ profile_label: "M-WRG-S (-F)" }),
      ]),
    ).toBe(true);
  });

  it("formats operating hours as decimal years once >= 1 year", () => {
    expect(formatOperatingHoursYears(null, "en")).toBeNull();
    expect(formatOperatingHoursYears(undefined, "en")).toBeNull();
    expect(formatOperatingHoursYears(Number.NaN, "en")).toBeNull();
    expect(formatOperatingHoursYears(HOURS_PER_YEAR - 1, "en")).toBeNull();
    expect(formatOperatingHoursYears(HOURS_PER_YEAR, "en")).toBe("1.0");
    expect(formatOperatingHoursYears(HOURS_PER_YEAR, "de")).toBe("1,0");
    expect(formatOperatingHoursYears(33_547, "en")).toBe("3.8");
    expect(formatOperatingHoursYears(33_547, "de")).toBe("3,8");
  });

  it("formats estimated due dates with same-year vs cross-year precision", () => {
    expect(formatEstimatedDueDate(null, NOW_MS, "en")).toBeNull();
    expect(formatEstimatedDueDate(0, NOW_MS, "en")).toBeNull();
    expect(formatEstimatedDueDate(10, null, "en")).toBeNull();
    expect(formatEstimatedDueDate(10, Number.NaN, "en")).toBeNull();
    expect(formatEstimatedDueDate(1, 8_640_000_000_000_000, "en")).toBeNull();
    expect(formatEstimatedDueDate(3, NOW_MS, "en-US")).toContain("Dec");
    expect(formatEstimatedDueDate(3, NOW_MS, "en-US")).not.toContain("2026");
    expect(formatEstimatedDueDate(20, NOW_MS, "en-US")).toContain("2027");
    expect(formatEstimatedDueDate(20, NOW_MS, "de-DE")).toContain("2027");
  });

  it("formats recorded filter-change ISO dates cleanly and rejects invalid timestamps", () => {
    expect(formatFilterChangeDate(null, "en")).toBeNull();
    expect(formatFilterChangeDate(undefined, "en")).toBeNull();
    expect(formatFilterChangeDate("", "en")).toBeNull();
    expect(formatFilterChangeDate("   ", "en")).toBeNull();
    expect(formatFilterChangeDate("not-a-date", "en")).toBeNull();
    expect(formatFilterChangeDate("+999999-01-01T00:00:00Z", "en")).toBeNull();

    const enFormatted = formatFilterChangeDate("2026-06-15T10:00:00+00:00", "en-US");
    expect(enFormatted).not.toBeNull();
    expect(enFormatted).toContain("Jun");
    expect(enFormatted).toContain("2026");

    const deFormatted = formatFilterChangeDate("2026-06-15", "de-DE");
    expect(deFormatted).not.toBeNull();
    expect(deFormatted).toContain("2026");
  });

  it("finds matching series reference guides safely", () => {
    const guideII = makeGuide({ series: "m_wrg_ii", series_label: "M-WRG-II" });
    const guideS = makeGuide({
      series: "m_wrg_s",
      series_label: "M-WRG-S",
      recommended_kit_articles: "200095",
      heat_exchanger_vacuum_allowed: false,
      flaps_block_when_powered: true,
      legacy_soiling_monitor_possible: true,
    });

    expect(findSeriesGuide(null, "m_wrg_ii")).toBeNull();
    expect(findSeriesGuide(undefined, "m_wrg_ii")).toBeNull();
    expect(findSeriesGuide([], "m_wrg_ii")).toBeNull();
    expect(findSeriesGuide([guideII], null)).toBeNull();
    expect(findSeriesGuide([guideII], "   ")).toBeNull();
    expect(findSeriesGuide([guideII], "m_wrg_s")).toBeNull();
    expect(findSeriesGuide([guideII, guideS], "m_wrg_ii")).toBe(guideII);
    expect(findSeriesGuide([guideII, guideS], "m_wrg_s")).toBe(guideS);
  });

  it("builds deduplicated quick-pick article options from a series guide", () => {
    expect(buildQuickArticleOptions(null)).toEqual([]);
    expect(buildQuickArticleOptions(undefined)).toEqual([]);

    const iiOptions = buildQuickArticleOptions(makeGuide());
    expect(iiOptions).toEqual([
      { value: "200335 + 200267", label: "200335 + 200267", isKit: true },
      { value: "200335", label: "200335 (M-WRG-II FA)", isKit: false },
      { value: "200191", label: "200191 (M-WRG-II FK)", isKit: false },
      { value: "200267", label: "200267 (M-WRG-II FS)", isKit: false },
    ]);

    // Series S: kit article "200095" matches first filter -> deduplicated; blank article skipped; blank type falls back to article only.
    const sGuide = makeGuide({
      series: "m_wrg_s",
      series_label: "M-WRG-S",
      recommended_kit_articles: "200095",
      filters: [
        makeRefItem({ article_number: "200095", filter_type: "M-WRG-F" }),
        makeRefItem({ article_number: "   ", filter_type: "Ignored" }),
        makeRefItem({ article_number: "200097", filter_type: "M-WRG-F7" }),
        makeRefItem({ article_number: "200096", filter_type: "   " }),
      ],
    });
    expect(buildQuickArticleOptions(sGuide)).toEqual([
      { value: "200095", label: "200095", isKit: true },
      { value: "200097", label: "200097 (M-WRG-F7)", isKit: false },
      { value: "200096", label: "200096", isKit: false },
    ]);

    // Guide without recommended_kit_articles still yields individual filter articles.
    const noKit = makeGuide({
      recommended_kit_articles: "   ",
      filters: [makeRefItem({ article_number: "200335", filter_type: "M-WRG-II FA" })],
    });
    expect(buildQuickArticleOptions(noKit)).toEqual([
      { value: "200335", label: "200335 (M-WRG-II FA)", isKit: false },
    ]);
  });

  it("validates and trims optional article number and note inputs against length and control-char limits", () => {
    expect(validateFilterFormInput(null, undefined)).toEqual({
      valid: true,
      articleNumber: null,
      note: null,
      error: null,
    });
    expect(validateFilterFormInput("   ", "   ")).toEqual({
      valid: true,
      articleNumber: null,
      note: null,
      error: null,
    });
    expect(validateFilterFormInput("  200335 + 200267  ", "  Pollen season  ")).toEqual({
      valid: true,
      articleNumber: "200335 + 200267",
      note: "Pollen season",
      error: null,
    });
    expect(
      validateFilterFormInput("A".repeat(MAX_ARTICLE_NUMBER_LENGTH), "N".repeat(MAX_NOTE_LENGTH)),
    ).toEqual({
      valid: true,
      articleNumber: "A".repeat(MAX_ARTICLE_NUMBER_LENGTH),
      note: "N".repeat(MAX_NOTE_LENGTH),
      error: null,
    });

    expect(validateFilterFormInput("200335\nBAD", "ok")).toEqual({
      valid: false,
      articleNumber: null,
      note: null,
      error: "article_invalid_chars",
    });
    expect(validateFilterFormInput("A".repeat(MAX_ARTICLE_NUMBER_LENGTH + 1), "ok")).toEqual({
      valid: false,
      articleNumber: null,
      note: null,
      error: "article_too_long",
    });
    expect(validateFilterFormInput("200335", "Line1\tLine2")).toEqual({
      valid: false,
      articleNumber: "200335",
      note: null,
      error: "note_invalid_chars",
    });
    expect(validateFilterFormInput("", "Line1\x00Line2")).toEqual({
      valid: false,
      articleNumber: null,
      note: null,
      error: "note_invalid_chars",
    });
    expect(validateFilterFormInput("200335", "X".repeat(MAX_NOTE_LENGTH + 1))).toEqual({
      valid: false,
      articleNumber: "200335",
      note: null,
      error: "note_too_long",
    });
    expect(validateFilterFormInput("", "X".repeat(MAX_NOTE_LENGTH + 1))).toEqual({
      valid: false,
      articleNumber: null,
      note: null,
      error: "note_too_long",
    });
  });
});
