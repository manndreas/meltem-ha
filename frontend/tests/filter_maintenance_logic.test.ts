import { describe, expect, it } from "vitest";

import {
  filterBadgeTone,
  filterBarPercent,
  filterUrgency,
  findSeriesGuide,
  formatEstimatedDueDate,
  formatFilterChangeDate,
  formatOperatingHoursYears,
  formatReferenceKitArticles,
  HOURS_PER_YEAR,
  hasMixedFilterProfiles,
  isSafeMeltemShopUrl,
  listAcknowledgeableCheckUnits,
  shortSeriesLabel,
  summarizeFilters,
} from "../src/cards/filters/filter-maintenance-logic.ts";
import {
  makeFilterMaintenanceItem as makeFilter,
  makeFilterReferenceGuide as makeGuide,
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

  it("computes remaining-life bar percentages from 100% fresh down to 1% nearly due and 0% due", () => {
    expect(filterBarPercent(makeFilter({ filter_change_due: true }))).toBe(0);
    expect(
      filterBarPercent(
        makeFilter({ filter_change_due: true, days_until_filter_change: Number.NaN }),
      ),
    ).toBe(0);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: -5 }))).toBe(0);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: -0.4 }))).toBe(0);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 0 }))).toBe(0);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 0.4 }))).toBe(0);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 0.5 }))).toBe(1);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 1 }))).toBe(1);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 15 }))).toBe(4);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 30 }))).toBe(8);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 142 }))).toBe(39);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 182 }))).toBe(50);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 363 }))).toBe(99);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 365 }))).toBe(100);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 500 }))).toBe(100);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: null }))).toBeNull();
    expect(filterBarPercent(makeFilter({ days_until_filter_change: Number.NaN }))).toBeNull();
    expect(
      filterBarPercent(makeFilter({ days_until_filter_change: Number.POSITIVE_INFINITY })),
    ).toBeNull();
  });

  it("summarizes filter urgency, half-year check counts, and optimistic acknowledgements", () => {
    const filters = [
      makeFilter({ unit_key: "slave_1", filter_change_due: true, check_recommended: true }),
      makeFilter({ unit_key: "slave_2", days_until_filter_change: 20, check_recommended: true }),
      makeFilter({ unit_key: "slave_3", days_until_filter_change: 150, check_recommended: true }),
      makeFilter({ unit_key: "slave_4", days_until_filter_change: 250, check_recommended: false }),
      makeFilter({ unit_key: "slave_5", available: false, days_until_filter_change: null }),
      makeFilter({ unit_key: "slave_6", available: true, days_until_filter_change: null }),
    ];
    // Due unit with check_recommended=true is excluded from `check` count.
    const mixed = summarizeFilters(filters);
    expect(mixed).toEqual({
      due: 1,
      soon: 1,
      check: 2,
      ok: 2,
      initializing: 0,
      unavailable: 1,
      unknown: 1,
      total: 6,
    });

    // Initializing units are classified separately from unavailable unless gateway is offline.
    const initItem = makeFilter({
      unit_key: "slave_7",
      available: false,
      initializing: true,
      days_until_filter_change: null,
    });
    expect(filterUrgency(initItem, false)).toBe("initializing");
    expect(filterUrgency(initItem, true)).toBe("unavailable");
    expect(summarizeFilters([initItem], undefined, false)).toEqual({
      due: 0,
      soon: 0,
      check: 0,
      ok: 0,
      initializing: 1,
      unavailable: 0,
      unknown: 0,
      total: 1,
    });
    expect(filterBadgeTone(summarizeFilters([initItem], undefined, false))).toBe("off");

    // Optimistically acknowledged unit is excluded from `check` count immediately.
    const withOptimistic = summarizeFilters(filters, new Set(["slave_3"]));
    expect(withOptimistic.check).toBe(1);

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

  it("derives short series labels and detects mixed filter series while ignoring blank labels", () => {
    expect(shortSeriesLabel(makeFilter({ profile_label: "M-WRG-II (-FC)" }))).toBe("M-WRG-II");
    expect(shortSeriesLabel(makeFilter({ profile_label: "  M-WRG-S (-F)  " }))).toBe("M-WRG-S");
    expect(shortSeriesLabel(makeFilter({ profile_label: "M-WRG-II" }))).toBe("M-WRG-II");
    expect(shortSeriesLabel(makeFilter({ profile_label: "   " }))).toBe("");
    expect(shortSeriesLabel(makeFilter({ profile_label: "(-FC)" }))).toBe("(-FC)");

    expect(hasMixedFilterProfiles([])).toBe(false);
    expect(hasMixedFilterProfiles([makeFilter({ profile_label: "M-WRG-II" })])).toBe(false);
    expect(
      hasMixedFilterProfiles([
        makeFilter({ profile_label: "  M-WRG-II (-F)  " }),
        makeFilter({ profile_label: "M-WRG-II (-FC)" }),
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

  it("strictly validates Meltem shop URLs to HTTPS on shop.meltem.com without credentials or control characters", () => {
    expect(isSafeMeltemShopUrl("https://shop.meltem.com/m-wrg-ii-ersatzfilter")).toBe(true);
    expect(isSafeMeltemShopUrl("  https://shop.meltem.com/search?q=200335  ")).toBe(true);
    expect(isSafeMeltemShopUrl("HTTPS://SHOP.MELTEM.COM/m-wrg-ersatzfilter")).toBe(true);

    expect(isSafeMeltemShopUrl(null)).toBe(false);
    expect(isSafeMeltemShopUrl(undefined)).toBe(false);
    expect(isSafeMeltemShopUrl("")).toBe(false);
    expect(isSafeMeltemShopUrl("   ")).toBe(false);
    expect(isSafeMeltemShopUrl("http://shop.meltem.com/m-wrg-ii-ersatzfilter")).toBe(false);
    expect(isSafeMeltemShopUrl("javascript:alert(1)")).toBe(false);
    expect(isSafeMeltemShopUrl("https://evil.example/shop.meltem.com")).toBe(false);
    expect(isSafeMeltemShopUrl("https://sub.shop.meltem.com/search?q=200335")).toBe(false);
    expect(isSafeMeltemShopUrl("https://shop.meltem.com.evil.example/search")).toBe(false);
    expect(isSafeMeltemShopUrl("https://user:pass@shop.meltem.com/search")).toBe(false);
    expect(isSafeMeltemShopUrl("https://user@shop.meltem.com/search")).toBe(false);
    expect(isSafeMeltemShopUrl("https://shop.meltem.com:8443/search")).toBe(false);
    expect(isSafeMeltemShopUrl("https://shop.meltem.com/search\nfoo")).toBe(false);
    expect(isSafeMeltemShopUrl("https://shop.meltem.com/search\\foo")).toBe(false);
    expect(isSafeMeltemShopUrl("https://[invalid")).toBe(false);
  });

  it("classifies available units waiting for initial filter group reads as initializing unless gateway offline or due", () => {
    const warmingItem = makeFilter({
      available: true,
      initializing: true,
      filter_change_due: null,
      days_until_filter_change: null,
    });

    expect(filterUrgency(warmingItem, false)).toBe("initializing");
    expect(filterUrgency(warmingItem, true)).toBe("unknown");
    expect(filterUrgency({ ...warmingItem, filter_change_due: true }, false)).toBe("due");
    expect(filterUrgency({ ...warmingItem, days_until_filter_change: 180 }, false)).toBe("ok");
    const summary = summarizeFilters([warmingItem], undefined, false);
    expect(summary.initializing).toBe(1);
    expect(summary.unknown).toBe(0);
    expect(filterBadgeTone(summary, false)).toBe("off");
  });

  it("lists acknowledgeable check units excluding due or optimistically acked rows and formats M-WRG-S pair kits", () => {
    const items = [
      makeFilter({ unit_key: "u1", check_recommended: true, days_until_filter_change: 150 }),
      makeFilter({ unit_key: "u2", check_recommended: true, days_until_filter_change: 140 }),
      makeFilter({
        unit_key: "u3",
        check_recommended: true,
        filter_change_due: true,
        days_until_filter_change: 0,
      }),
      makeFilter({ unit_key: "u4", check_recommended: false, days_until_filter_change: 240 }),
    ];
    expect(listAcknowledgeableCheckUnits(items).map((i) => i.unit_key)).toEqual(["u1", "u2"]);
    expect(listAcknowledgeableCheckUnits(items, new Set(["u1"])).map((i) => i.unit_key)).toEqual([
      "u2",
    ]);

    expect(
      formatReferenceKitArticles(
        makeGuide({ series: "m_wrg_s", recommended_kit_articles: "200095" }),
      ),
    ).toBe("2× 200095");
    expect(
      formatReferenceKitArticles(
        makeGuide({ series: "m_wrg_s", recommended_kit_articles: "2× 200095" }),
      ),
    ).toBe("2× 200095");
    expect(
      formatReferenceKitArticles(
        makeGuide({ series: "m_wrg_ii", recommended_kit_articles: "200335 + 200267" }),
      ),
    ).toBe("200335 + 200267");
    expect(
      formatReferenceKitArticles(makeGuide({ series: "m_wrg_s", recommended_kit_articles: "   " })),
    ).toBe("");
  });
});
