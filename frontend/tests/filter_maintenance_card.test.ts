import { describe, expect, it, vi } from "vitest";

import {
  type FilterMaintenanceCardConfig,
  MeltemFilterMaintenanceCard,
} from "../src/cards/filters/filter-maintenance-card.ts";
import {
  filterBadgeTone,
  filterBarPercent,
  filterUrgency,
  formatEstimatedDueDate,
  formatOperatingHoursYears,
  HOURS_PER_YEAR,
  hasMixedFilterProfiles,
  summarizeFilters,
} from "../src/cards/filters/filter-maintenance-logic.ts";
import type { FilterMaintenancePayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import {
  makeFilterMaintenanceItem as makeFilter,
  makeFilterMaintenancePayload as makePayload,
  TEST_NOW_MS as NOW_MS,
} from "./helpers/fixtures.ts";
import {
  captureEvents,
  createDeferred,
  makeMockHass,
  makeSubHass,
  mockCallWS,
  mountCard,
} from "./helpers/hass.ts";

const CARD_TAG = "mv-test-filter-maintenance-card";
const WS_FILTER_TYPE = "meltem_ventilation/filter_maintenance";
const WS_FILTER_SUB_TYPE = "meltem_ventilation/subscribe_filter_maintenance";

defineElementOnce(CARD_TAG, MeltemFilterMaintenanceCard);

describe("filter-maintenance-logic pure helpers", () => {
  it("classifies filter urgency across thresholds, rounding boundaries, and non-finite inputs", () => {
    expect(filterUrgency(makeFilter({ filter_change_due: true }))).toBe("due");
    expect(
      filterUrgency(makeFilter({ filter_change_due: true, days_until_filter_change: 45 })),
    ).toBe("due");
    expect(
      filterUrgency(makeFilter({ filter_change_due: true, days_until_filter_change: Number.NaN })),
    ).toBe("due");
    expect(filterUrgency(makeFilter({ days_until_filter_change: -5 }))).toBe("due");
    expect(filterUrgency(makeFilter({ days_until_filter_change: -0.5 }))).toBe("due");
    expect(filterUrgency(makeFilter({ days_until_filter_change: -0.4 }))).toBe("due");
    expect(filterUrgency(makeFilter({ days_until_filter_change: -0 }))).toBe("due");
    expect(filterUrgency(makeFilter({ days_until_filter_change: 0 }))).toBe("due");
    expect(filterUrgency(makeFilter({ days_until_filter_change: 0.4 }))).toBe("due");
    expect(filterUrgency(makeFilter({ days_until_filter_change: 0.5 }))).toBe("soon");
    expect(filterUrgency(makeFilter({ days_until_filter_change: 15 }))).toBe("soon");
    expect(filterUrgency(makeFilter({ days_until_filter_change: 30 }))).toBe("soon");
    expect(filterUrgency(makeFilter({ days_until_filter_change: 30.4 }))).toBe("soon");
    expect(filterUrgency(makeFilter({ days_until_filter_change: 30.5 }))).toBe("ok");
    expect(filterUrgency(makeFilter({ days_until_filter_change: 31 }))).toBe("ok");
    expect(filterUrgency(makeFilter({ days_until_filter_change: 90 }))).toBe("ok");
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
    // Remaining-life scale: 100% fresh (365d cycle) -> shrinks toward 0% as due approaches;
    // full-width 100% alert bar when due; null when unknown/unavailable.
    expect(filterBarPercent(makeFilter({ filter_change_due: true }))).toBe(100);
    expect(
      filterBarPercent(
        makeFilter({ filter_change_due: true, days_until_filter_change: Number.NaN }),
      ),
    ).toBe(100);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: -5 }))).toBe(100);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: -0.4 }))).toBe(100);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: -0 }))).toBe(100);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 0 }))).toBe(100);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 0.4 }))).toBe(100);
    expect(Object.is(filterBarPercent(makeFilter({ days_until_filter_change: 0.5 })), 0)).toBe(
      true,
    );
    expect(Object.is(filterBarPercent(makeFilter({ days_until_filter_change: 1 })), 0)).toBe(true);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 2 }))).toBe(1);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 15 }))).toBe(4);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 30 }))).toBe(8);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 30.4 }))).toBe(8);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 90 }))).toBe(25);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 175 }))).toBe(48);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 180 }))).toBe(49);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 185 }))).toBe(51);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 363 }))).toBe(99);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 364 }))).toBe(100);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 365 }))).toBe(100);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 400 }))).toBe(100);
    expect(
      filterBarPercent(makeFilter({ days_until_filter_change: Number.MAX_SAFE_INTEGER })),
    ).toBe(100);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: null }))).toBeNull();
    expect(
      filterBarPercent(makeFilter({ available: false, days_until_filter_change: null })),
    ).toBeNull();
    for (const nonFinite of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
      expect(filterBarPercent(makeFilter({ days_until_filter_change: nonFinite }))).toBeNull();
    }
  });

  it("summarizes filter urgency counts, maps header badge tones, and detects mixed profiles", () => {
    const mixedSummary = summarizeFilters([
      makeFilter({ filter_change_due: true }),
      makeFilter({ days_until_filter_change: 20 }),
      makeFilter({ days_until_filter_change: 90 }),
      makeFilter({ available: false, days_until_filter_change: null }),
      makeFilter({ available: true, days_until_filter_change: null }),
    ]);
    expect(mixedSummary).toEqual({ due: 1, soon: 1, ok: 1, unavailable: 1, unknown: 1, total: 5 });

    expect(filterBadgeTone(mixedSummary)).toBe("error");
    expect(filterBadgeTone(summarizeFilters([makeFilter({ days_until_filter_change: 22 })]))).toBe(
      "warn",
    );
    expect(
      filterBadgeTone(
        summarizeFilters([
          makeFilter({ days_until_filter_change: 22 }),
          makeFilter({ available: false, days_until_filter_change: null }),
        ]),
      ),
    ).toBe("warn");
    expect(filterBadgeTone(summarizeFilters([makeFilter({ days_until_filter_change: 120 })]))).toBe(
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
          makeFilter({ days_until_filter_change: 120 }),
          makeFilter({ available: false, days_until_filter_change: null }),
        ]),
      ),
    ).toBe("info");
    expect(
      filterBadgeTone(
        summarizeFilters([
          makeFilter({ days_until_filter_change: 120 }),
          makeFilter({ available: true, days_until_filter_change: null }),
        ]),
      ),
    ).toBe("info");
    expect(
      filterBadgeTone(
        summarizeFilters([makeFilter({ available: true, days_until_filter_change: null })]),
      ),
    ).toBe("info");
    expect(filterBadgeTone(summarizeFilters([]))).toBe("off");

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

  it("formats estimated due dates with same-year vs cross-year precision and boundary guards", () => {
    expect(formatEstimatedDueDate(null, NOW_MS, "en")).toBeNull();
    expect(formatEstimatedDueDate(undefined, NOW_MS, "en")).toBeNull();
    expect(formatEstimatedDueDate(0, NOW_MS, "en")).toBeNull();
    expect(formatEstimatedDueDate(-0, NOW_MS, "en")).toBeNull();
    expect(formatEstimatedDueDate(-0.4, NOW_MS, "en")).toBeNull();
    expect(formatEstimatedDueDate(-3, NOW_MS, "en")).toBeNull();
    expect(formatEstimatedDueDate(0.4, NOW_MS, "en")).toBeNull();
    expect(formatEstimatedDueDate(Number.NaN, NOW_MS, "en")).toBeNull();
    expect(formatEstimatedDueDate(Number.POSITIVE_INFINITY, NOW_MS, "en")).toBeNull();
    expect(formatEstimatedDueDate(Number.NEGATIVE_INFINITY, NOW_MS, "en")).toBeNull();
    expect(formatEstimatedDueDate(10, null, "en")).toBeNull();
    expect(formatEstimatedDueDate(10, undefined, "en")).toBeNull();
    expect(formatEstimatedDueDate(10, Number.NaN, "en")).toBeNull();
    expect(formatEstimatedDueDate(10, Number.POSITIVE_INFINITY, "en")).toBeNull();
    expect(formatEstimatedDueDate(10, 9_000_000_000_000_000, "en")).toBeNull();
    expect(formatEstimatedDueDate(1_000_000_000_000, NOW_MS, "en")).toBeNull();
    expect(formatEstimatedDueDate(1, 8_640_000_000_000_000, "en")).toBeNull();

    const sameYearEn = formatEstimatedDueDate(3, NOW_MS, "en-US");
    expect(sameYearEn).not.toBeNull();
    expect(sameYearEn).toContain("Dec");
    expect(sameYearEn).not.toContain("2026");
    expect(formatEstimatedDueDate(3.4, NOW_MS, "en-US")).toBe(sameYearEn);
    expect(formatEstimatedDueDate(0.5, NOW_MS, "en-US")).toBe(
      formatEstimatedDueDate(1, NOW_MS, "en-US"),
    );
    const sameYearDe = formatEstimatedDueDate(3, NOW_MS, "de-DE");
    expect(sameYearDe).not.toBeNull();
    expect(sameYearDe).toContain("Dez");
    expect(sameYearDe).not.toContain("2026");
    expect(formatEstimatedDueDate(20, NOW_MS, "en-US")).toContain("2027");
    expect(formatEstimatedDueDate(20, NOW_MS, "de-DE")).toContain("2027");
    expect(formatEstimatedDueDate(20, NOW_MS, "de")).toContain("2027");
    expect(formatEstimatedDueDate(20, NOW_MS, undefined)).toContain("2027");
  });

  it("formats operating hours as decimal years once >= 1 year (8,760 h)", () => {
    expect(formatOperatingHoursYears(null, "de")).toBeNull();
    expect(formatOperatingHoursYears(undefined, "de")).toBeNull();
    expect(formatOperatingHoursYears(Number.NaN, "de")).toBeNull();
    expect(formatOperatingHoursYears(Number.POSITIVE_INFINITY, "de")).toBeNull();
    expect(formatOperatingHoursYears(Number.NEGATIVE_INFINITY, "de")).toBeNull();
    expect(formatOperatingHoursYears(-10, "de")).toBeNull();
    expect(formatOperatingHoursYears(-0, "de")).toBeNull();
    expect(formatOperatingHoursYears(0, "de")).toBeNull();
    expect(formatOperatingHoursYears(HOURS_PER_YEAR - 1, "de")).toBeNull();
    expect(formatOperatingHoursYears(HOURS_PER_YEAR - 0.1, "de")).toBeNull();
    expect(formatOperatingHoursYears(HOURS_PER_YEAR, "de")).toBe("1,0");
    expect(formatOperatingHoursYears(HOURS_PER_YEAR, "en")).toBe("1.0");
    expect(formatOperatingHoursYears(33_547, "de")).toBe("3,8");
    expect(formatOperatingHoursYears(33_547, "de-AT")).toBe("3,8");
    expect(formatOperatingHoursYears(33_547, "en")).toBe("3.8");
    expect(formatOperatingHoursYears(33_547, undefined)).toBe("3.8");
  });
});

describe("MeltemFilterMaintenanceCard DOM & interactions", () => {
  it("renders skeleton, calm empty state on found=false, and error + retry recovery", async () => {
    const pending = createDeferred<FilterMaintenancePayload>();
    const pendingCall = mockCallWS(() => pending.promise);

    const card = mountCard<MeltemFilterMaintenanceCard>(CARD_TAG, {
      show_header: true,
      room_navigation_enabled: true,
    });

    card.hass = makeMockHass({ callWS: pendingCall });
    await card.updateComplete;
    expect(pendingCall).toHaveBeenCalledWith({ type: WS_FILTER_TYPE, language: "en" });
    expect(card.shadowRoot?.querySelector("ha-card")?.classList.contains("is-chrome-state")).toBe(
      true,
    );
    const skeleton = card.shadowRoot?.querySelector(".mv-skeleton");
    expect(skeleton?.getAttribute("aria-busy")).toBe("true");
    expect(skeleton?.getAttribute("aria-label")).toBe("Loading…");

    pending.resolve(makePayload({ found: false, filters: [] }));
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector("ha-card")?.classList.contains("is-chrome-state")).toBe(
        true,
      );
      const empty = card.shadowRoot?.querySelector(".mv-empty-state");
      expect(empty?.getAttribute("role")).toBe("status");
      expect(empty?.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:air-filter");
    });
    card.remove();

    // Error state -> Retry recovers cleanly.
    let fail = true;
    const retryCall = mockCallWS(async () => {
      if (fail) throw new Error("Filter WS down");
      return makePayload();
    });
    const retryHass = makeMockHass({ callWS: retryCall });
    const retryCard = mountCard<MeltemFilterMaintenanceCard>(
      CARD_TAG,
      { show_header: false },
      retryHass,
    );
    await vi.waitFor(() => {
      const errorBox = retryCard.shadowRoot?.querySelector(".mv-error-box");
      expect(errorBox?.getAttribute("role")).toBe("alert");
      expect(errorBox?.textContent).toContain("Filter WS down");
    });
    fail = false;
    retryCard.shadowRoot?.querySelector<HTMLButtonElement>(".mv-error-box .mv-retry-btn")?.click();
    await vi.waitFor(() => {
      expect(retryCard.shadowRoot?.querySelector(".fm-filter-list")).not.toBeNull();
      expect(retryCard.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
      const postError = retryCard.shadowRoot?.querySelector('.fm-post-error[role="alert"]');
      expect(postError).not.toBeNull();
      expect(postError?.classList.contains("is-empty")).toBe(true);
    });
    expect(retryCard.hass).toBe(retryHass);
    expect(retryCall).toHaveBeenCalledTimes(2);
  });

  it("renders German filter countdowns, due dates, opt-in hours, room navigation, and zero admin chrome", async () => {
    window.history.replaceState(null, "", "/meltem-ventilation/overview");
    const card = mountCard<MeltemFilterMaintenanceCard>(CARD_TAG, {
      show_header: true,
      room_navigation_enabled: true,
    });

    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    const nav = captureEvents<{ replace: boolean }>(window, "location-changed");
    const callWS = mockCallWS(async () =>
      makePayload({
        language: "de",
        filters: [
          makeFilter({
            name: "Bathroom",
            profile_label: "  M-WRG-II (-F)  ",
            filter_change_due: true,
            days_until_filter_change: 0,
            operating_hours: 1240,
            fan_motor_hours: 1180,
            filter_entity_id: "binary_sensor.bath_filter_due",
            days_entity_id: "sensor.bath_filter_days",
            operating_hours_entity_id: "sensor.bath_op",
            fan_motor_hours_entity_id: "sensor.bath_fan",
            navigation_path: "room-slave-3",
          }),
          makeFilter({
            name: "Living Room",
            filter_change_due: false,
            days_until_filter_change: 142,
            filter_entity_id: "binary_sensor.living_filter_due",
            days_entity_id: "sensor.living_filter_days",
            navigation_path: "room-slave-2",
          }),
        ],
      }),
    );

    card.hass = makeMockHass({
      language: "de",
      states: {
        "binary_sensor.living_filter_due": { state: "off" },
        "sensor.living_filter_days": { state: "142" },
      },
      callWS,
    });

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-card-title")?.textContent?.trim()).toBe(
        "Filterwartung",
      );
    });
    expect(callWS).toHaveBeenCalledWith({ type: WS_FILTER_TYPE, language: "de" });

    // Zero Modbus, gateway, or admin chrome inside the standalone filter card.
    expect(card.shadowRoot?.querySelector(".mv-kpi-grid")).toBeNull();
    expect(card.shadowRoot?.textContent).not.toContain("Modbus");
    expect(card.shadowRoot?.textContent).not.toContain("Gateway");

    // Header badge reports 1 due with error icon badge & error chip; mixed profile labels stay visible and trimmed.
    expect(card.shadowRoot?.querySelector(".mv-card-header h2.mv-card-title")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-icon-badge.is-error")).not.toBeNull();
    expect(
      card.shadowRoot?.querySelector(".mv-card-header .mv-chip.is-error")?.textContent,
    ).toContain("1 fällig");
    const profileTags = Array.from(card.shadowRoot?.querySelectorAll(".fm-profile-tag") ?? []).map(
      (el) => el.textContent?.trim(),
    );
    expect(profileTags).toEqual(["M-WRG-II (-F)", "M-WRG-II (-FC)"]);

    // Due row renders a semantic error pill; opt-in hours open each row's own entity IDs; DE grouping uses "." separator.
    const duePill = card.shadowRoot?.querySelector<HTMLButtonElement>(
      '.fm-filter-status[data-urgency="due"]',
    );
    expect(duePill?.classList.contains("mv-chip")).toBe(true);
    expect(duePill?.classList.contains("is-error")).toBe(true);
    duePill?.click();
    const hourLinks = card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".fm-meta-link") ?? [];
    expect(hourLinks).toHaveLength(2);
    expect(hourLinks[0]?.textContent?.trim()).toBe("Gerät 1.240\u00a0h");
    expect(hourLinks[1]?.textContent?.trim()).toBe("Lüfter 1.180\u00a0h");
    hourLinks[0]?.click();
    hourLinks[1]?.click();

    // Healthy (ok) row renders clean 2-line right-aligned readout (no .mv-chip pill), still clickable for more-info.
    const okReadout = card.shadowRoot?.querySelector<HTMLButtonElement>(
      '.fm-filter-status[data-urgency="ok"]',
    );
    expect(okReadout).not.toBeNull();
    expect(okReadout!.classList.contains("fm-status-readout")).toBe(true);
    expect(okReadout!.classList.contains("mv-chip")).toBe(false);
    expect(okReadout!.querySelector(".fm-status-primary")?.textContent?.trim()).toBe(
      "Noch 142\u00a0T.",
    );
    expect(okReadout!.querySelector(".fm-status-secondary")?.textContent).toContain("ca.");
    expect(okReadout!.querySelector(".fm-status-secondary")?.textContent).toContain("2027");
    okReadout!.click();

    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "sensor.bath_filter_days",
      "sensor.bath_op",
      "sensor.bath_fan",
      "sensor.living_filter_days",
    ]);

    // Room name navigates when room_navigation_enabled=true; Cmd-click preserves native link behavior.
    const nameLink = card.shadowRoot?.querySelector<HTMLAnchorElement>("a.fm-filter-name-btn");
    expect(nameLink).not.toBeNull();
    expect(nameLink!.getAttribute("href")).toBe("/meltem-ventilation/room-slave-3");
    nameLink!.click();
    expect(nav.events).toEqual([{ replace: false }]);
    expect(window.location.pathname).toBe("/meltem-ventilation/room-slave-3");
    const metaClick = new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true });
    nameLink!.dispatchEvent(metaClick);
    expect(metaClick.defaultPrevented).toBe(false);
    expect(nav.events).toHaveLength(1);
  });

  it("updates tones, header badges, hours-to-years tooltips, and standalone interactions via subscribeMessage", async () => {
    // Tolerates undefined config directly without casts.
    const card = mountCard<MeltemFilterMaintenanceCard>(CARD_TAG);
    card.setConfig(undefined);
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");

    const { hass, push, unsubscribe, subscribeMessage, subscriberCount } = makeSubHass(
      makePayload({
        filters: [
          makeFilter({
            name: "Living Room",
            available: false,
            filter_change_due: null,
            days_until_filter_change: null,
            operating_hours: 100,
            fan_motor_hours: 90,
            filter_entity_id: null,
            days_entity_id: null,
            operating_hours_entity_id: null,
            fan_motor_hours_entity_id: null,
          }),
          makeFilter({
            name: "Bedroom",
            available: true,
            filter_change_due: null,
            days_until_filter_change: null,
            filter_entity_id: "binary_sensor.bed_filter",
            days_entity_id: "sensor.bed_days",
          }),
        ],
      }),
    );

    card.hass = hass;

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".fm-filter-list")).not.toBeNull();
    });
    expect(subscribeMessage).toHaveBeenCalledWith(expect.any(Function), {
      type: WS_FILTER_SUB_TYPE,
      language: "en",
    });
    expect(subscriberCount()).toBe(1);

    // Uniform profile across both rows omits repeated .fm-profile-tag elements.
    expect(card.shadowRoot?.querySelectorAll(".fm-profile-tag")).toHaveLength(0);

    // Mixed unavailable + unknown -> info icon badge + Waiting info chip, muted readouts (no colored pills), progressbars omit aria-valuenow.
    expect(card.shadowRoot?.querySelector(".mv-icon-badge.is-info")).not.toBeNull();
    expect(
      card.shadowRoot?.querySelector(".mv-card-header .mv-chip.is-info")?.textContent,
    ).toContain("Waiting");
    const statusEls = Array.from(card.shadowRoot?.querySelectorAll(".fm-filter-status") ?? []);
    expect(statusEls.map((el) => el.textContent?.trim())).toEqual(["Unavailable", "Unknown"]);
    expect(statusEls.every((el) => el.classList.contains("fm-status-readout"))).toBe(true);
    expect(statusEls.every((el) => !el.classList.contains("mv-chip"))).toBe(true);
    const bars = Array.from(card.shadowRoot?.querySelectorAll(".fm-bar-track") ?? []);
    expect(bars[0]?.hasAttribute("aria-valuenow")).toBe(false);
    expect(bars[1]?.hasAttribute("aria-valuenow")).toBe(false);
    // Non-clickable static hours spans + static unit name when no entity IDs exist.
    expect(card.shadowRoot?.querySelector(".fm-filter-name-static")?.textContent).toContain(
      "Living Room",
    );
    expect(card.shadowRoot?.querySelector(".fm-filter-meta")?.textContent).toContain("Unit 100 h");
    expect(card.shadowRoot?.querySelector(".fm-filter-meta")?.textContent).toContain("Fan 90 h");
    // Standalone Bedroom row opens more-info on click.
    card.shadowRoot?.querySelector<HTMLButtonElement>("button.fm-filter-name-btn")?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["sensor.bed_days"]);
    moreInfo.clear();

    // Push all-unavailable -> neutral Unavailable header pill + off icon badge.
    push(
      makePayload({
        filters: [
          makeFilter({ available: false, filter_change_due: null, days_until_filter_change: null }),
        ],
      }),
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-icon-badge.is-off")).not.toBeNull();
      const chip = card.shadowRoot?.querySelector(".mv-card-header .mv-chip");
      expect(chip?.textContent).toContain("Unavailable");
      expect(chip?.className).not.toMatch(/\bis-(?:ok|warn|error|info)\b/);
    });

    // Push partial OK (1/2 OK) -> info icon badge + neutral header pill.
    push(
      makePayload({
        filters: [
          makeFilter({ days_until_filter_change: 120 }),
          makeFilter({ name: "Bath", days_until_filter_change: null }),
        ],
      }),
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-icon-badge.is-info")).not.toBeNull();
      const chip = card.shadowRoot?.querySelector(".mv-card-header .mv-chip");
      expect(chip?.textContent).toContain("1/2 OK");
      expect(chip?.className).not.toMatch(/\bis-(?:ok|warn|error|info)\b/);
    });

    // Push due soon -> warn icon badge + warn header pill + warn row pill.
    push(
      makePayload({
        filters: [makeFilter({ days_until_filter_change: 18 })],
      }),
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-icon-badge.is-warn")).not.toBeNull();
      expect(
        card.shadowRoot?.querySelector(".mv-card-header .mv-chip.is-warn")?.textContent,
      ).toContain("1 due soon");
      const soonPill = card.shadowRoot?.querySelector('.fm-filter-status[data-urgency="soon"]');
      expect(soonPill?.classList.contains("mv-chip")).toBe(true);
      expect(soonPill?.classList.contains("is-warn")).toBe(true);
    });

    // Push all OK with > 1 year operating hours -> primary icon badge + displays years with exact hours in title tooltip.
    push(
      makePayload({
        filters: [
          makeFilter({
            days_until_filter_change: 180,
            operating_hours: 33_547,
            fan_motor_hours: 40_076,
            operating_hours_entity_id: "sensor.living_op",
            fan_motor_hours_entity_id: null,
          }),
        ],
      }),
    );
    await vi.waitFor(() => {
      const iconBadge = card.shadowRoot?.querySelector(".mv-icon-badge");
      expect(iconBadge).not.toBeNull();
      expect(iconBadge?.className).not.toMatch(/\bis-(?:warn|error|info|off)\b/);
      const opBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(".fm-meta-link");
      expect(opBtn?.textContent?.trim()).toBe("Unit 3.8 yr");
      expect(opBtn?.getAttribute("title")).toBe("Unit 33,547 h");
      const fanSpan = card.shadowRoot?.querySelector<HTMLElement>(".fm-filter-meta > span");
      expect(fanSpan?.textContent?.trim()).toBe("Fan 4.6 yr");
      expect(fanSpan?.getAttribute("title")).toBe("Fan 40,076 h");
    });
    card.shadowRoot?.querySelector<HTMLButtonElement>(".fm-meta-link")?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["sensor.living_op"]);

    // Push all OK -> primary icon badge + ok header pill.
    push(
      makePayload({
        filters: [makeFilter({ days_until_filter_change: 120 })],
      }),
    );
    await vi.waitFor(() => {
      expect(
        card.shadowRoot?.querySelector(".mv-card-header .mv-chip.is-ok")?.textContent,
      ).toContain("All OK");
    });

    card.remove();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(subscriberCount()).toBe(0);
  });

  it("formats >= 1 year operating hours with German decimal commas and exact-hour tooltips", async () => {
    const deCard = mountCard<MeltemFilterMaintenanceCard>(
      CARD_TAG,
      {},
      makeMockHass({
        language: "de",
        callWS: mockCallWS(async () =>
          makePayload({
            language: "de",
            filters: [
              makeFilter({
                days_until_filter_change: 180,
                operating_hours: 33_547,
                fan_motor_hours: 40_076,
                operating_hours_entity_id: "sensor.living_op",
                fan_motor_hours_entity_id: null,
              }),
            ],
          }),
        ),
      }),
    );
    await vi.waitFor(() => {
      const opBtn = deCard.shadowRoot?.querySelector<HTMLButtonElement>(".fm-meta-link");
      expect(opBtn?.textContent?.trim()).toBe("Gerät 3,8\u00a0J.");
      expect(opBtn?.getAttribute("title")).toBe("Gerät 33.547\u00a0h");
      const fanSpan = deCard.shadowRoot?.querySelector<HTMLElement>(".fm-filter-meta > span");
      expect(fanSpan?.textContent?.trim()).toBe("Lüfter 4,6\u00a0J.");
      expect(fanSpan?.getAttribute("title")).toBe("Lüfter 40.076\u00a0h");
    });
  });

  it("refreshes on watched entity changes in fallback callWS mode, ignores unrelated entities, and recovers from post-load errors", async () => {
    let shouldFailWs = false;
    const callWS = mockCallWS(async () => {
      if (shouldFailWs) throw new Error("Filter refresh timeout");
      return makePayload({
        filters: [
          makeFilter({
            operating_hours: 200,
            fan_motor_hours: 150,
            operating_hours_entity_id: "sensor.living_op",
            fan_motor_hours_entity_id: "sensor.living_fan",
          }),
        ],
      });
    });
    const fallbackCard = mountCard<MeltemFilterMaintenanceCard>(
      CARD_TAG,
      { show_header: true },
      makeMockHass({
        states: {
          "sensor.living_filter_days": { state: "142" },
          "sensor.living_op": { state: "200" },
          "sensor.unrelated_temp": { state: "21.0" },
        },
        callWS,
      }),
    );
    await vi.waitFor(() => {
      expect(fallbackCard.shadowRoot?.querySelector(".fm-filter-list")).not.toBeNull();
    });
    const postErrorLive = fallbackCard.shadowRoot?.querySelector('.fm-post-error[role="alert"]');
    expect(postErrorLive).not.toBeNull();
    expect(postErrorLive?.classList.contains("is-empty")).toBe(true);
    expect(callWS).toHaveBeenCalledTimes(1);

    // Unrelated entity state change must not trigger a spurious WS refresh.
    fallbackCard.hass = {
      ...fallbackCard.hass,
      states: {
        ...fallbackCard.hass.states,
        "sensor.unrelated_temp": { state: "21.5" },
      },
    };
    await fallbackCard.updateComplete;
    expect(callWS).toHaveBeenCalledTimes(1);

    // Watched operating_hours_entity_id change triggers a fallback refresh.
    fallbackCard.hass = {
      ...fallbackCard.hass,
      states: {
        ...fallbackCard.hass.states,
        "sensor.living_op": { state: "201" },
      },
    };
    await vi.waitFor(() => {
      expect(callWS).toHaveBeenCalledTimes(2);
    });

    // Watched days_entity_id change triggers a refresh whose failure populates the persistent alert region.
    shouldFailWs = true;
    fallbackCard.hass = {
      ...fallbackCard.hass,
      states: {
        ...fallbackCard.hass.states,
        "sensor.living_filter_days": { state: "141" },
      },
    };
    await vi.waitFor(() => {
      expect(postErrorLive?.classList.contains("is-empty")).toBe(false);
      expect(postErrorLive?.querySelector(".mv-error-box")?.textContent).toContain(
        "Filter refresh timeout",
      );
    });
    expect(callWS).toHaveBeenCalledTimes(3);

    shouldFailWs = false;
    fallbackCard.shadowRoot
      ?.querySelector<HTMLButtonElement>(".fm-post-error .mv-retry-btn")
      ?.click();
    await vi.waitFor(() => {
      expect(postErrorLive?.classList.contains("is-empty")).toBe(true);
      expect(postErrorLive?.querySelector(".mv-error-box")).toBeNull();
    });
    expect(callWS).toHaveBeenCalledTimes(4);
  });

  it("allows absolute navigation_path when room_navigation_enabled is false and falls back to filter_entity_id", async () => {
    const absNavCard = mountCard<MeltemFilterMaintenanceCard>(CARD_TAG, {
      show_header: true,
      room_navigation_enabled: false,
    });
    const absMoreInfo = captureEvents<{ entityId: string }>(absNavCard, "hass-more-info");
    const absNav = captureEvents<{ replace: boolean }>(window, "location-changed");

    absNavCard.hass = makeMockHass({
      callWS: async () =>
        makePayload({
          filters: [
            makeFilter({
              name: "Bath",
              navigation_path: "/custom/bath",
              days_until_filter_change: 30,
            }),
            makeFilter({
              name: "Office",
              navigation_path: "room-slave-3",
              days_entity_id: null,
              filter_entity_id: "binary_sensor.office_filter_due",
              days_until_filter_change: 31,
            }),
          ],
        }),
    });
    await vi.waitFor(() => {
      expect(absNavCard.shadowRoot?.querySelectorAll(".fm-filter-row")).toHaveLength(2);
    });

    const absLink = absNavCard.shadowRoot?.querySelector<HTMLAnchorElement>("a.fm-filter-name-btn");
    expect(absLink).not.toBeNull();
    expect(absLink!.getAttribute("href")).toBe("/custom/bath");
    absLink!.click();
    expect(absNav.events).toEqual([{ replace: false }]);
    expect(window.location.pathname).toBe("/custom/bath");

    absNavCard.shadowRoot?.querySelector<HTMLButtonElement>("button.fm-filter-name-btn")?.click();
    expect(absMoreInfo.events.map((e) => e.entityId)).toEqual(["binary_sensor.office_filter_due"]);
  });

  it("exposes static metadata, normalizes malformed config, and guards display-only vs language setConfig updates", async () => {
    document.documentElement.lang = "en";
    expect(MeltemFilterMaintenanceCard.getStubConfig()).toEqual({
      type: "custom:meltem-filter-maintenance-card",
      show_header: true,
    });
    const form = MeltemFilterMaintenanceCard.getConfigForm();
    expect(form.schema.map((field) => field.name)).toEqual([
      "show_header",
      "room_navigation_enabled",
    ]);
    expect(form.computeLabel?.({ name: "show_header" })).toBe("Show card header");
    expect(form.computeHelper?.({ name: "room_navigation_enabled" })).toBeTruthy();

    const card = mountCard<MeltemFilterMaintenanceCard>(CARD_TAG);
    expect(card.getCardSize()).toBe(3);
    expect(card.getGridOptions()).toEqual({ columns: "full", rows: "auto" });
    expect(card.hass).toBeUndefined();

    // Malformed configs (null, array, wrong field types, whitespace language) normalize safely.
    card.setConfig(null);
    card.setConfig([] as unknown as FilterMaintenanceCardConfig);
    card.setConfig({
      type: 42,
      show_header: "false",
      room_navigation_enabled: "true",
      language: "   ",
    } as unknown as FilterMaintenanceCardConfig);

    const requestedLangs: string[] = [];
    let failRefresh = false;
    const callWS = mockCallWS(async (msg) => {
      requestedLangs.push(String(msg.language ?? ""));
      if (failRefresh) throw new Error("Temporary WS hiccup");
      return makePayload({
        language: String(msg.language ?? "en"),
        filters: [makeFilter({ days_until_filter_change: 90 })],
      });
    });

    const initialHass = makeMockHass({
      language: "en",
      states: { "sensor.living_filter_days": { state: "90" } },
      callWS,
    });
    card.hass = initialHass;
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-card-title")?.textContent?.trim()).toBe(
        "Filter maintenance",
      );
    });
    expect(card.shadowRoot?.querySelector("a.fm-filter-name-btn")).toBeNull();
    expect(callWS).toHaveBeenCalledTimes(1);

    // Trigger a post-load refresh error, then apply display-only and same-effective-language
    // config updates: header & navigation re-render locally with zero extra WS calls and preserve the error banner.
    failRefresh = true;
    card.hass = {
      ...initialHass,
      states: { "sensor.living_filter_days": { state: "89" } },
    };
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".fm-post-error .mv-error-box")?.textContent).toContain(
        "Temporary WS hiccup",
      );
    });
    expect(callWS).toHaveBeenCalledTimes(2);

    card.setConfig({
      type: "custom:meltem-filter-maintenance-card",
      show_header: false,
      room_navigation_enabled: true,
      language: "en",
    });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
    expect(card.shadowRoot?.querySelector("a.fm-filter-name-btn")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".fm-post-error .mv-error-box")).not.toBeNull();
    expect(callWS).toHaveBeenCalledTimes(2);

    // Changing effective language in setConfig triggers a fresh WS fetch with normalized tag,
    // and clearing the override falls back to hass.language with a fresh fetch.
    failRefresh = false;
    card.setConfig({ show_header: true, language: "  de  " });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-card-title")?.textContent?.trim()).toBe(
        "Filterwartung",
      );
    });
    card.setConfig({ show_header: true });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-card-title")?.textContent?.trim()).toBe(
        "Filter maintenance",
      );
    });
    expect(requestedLangs).toEqual(["en", "en", "de", "en"]);

    card.hass = null;
    expect(card.hass).toBeUndefined();
    card.remove();

    // Changing effective language in subscribeMessage mode tears down and resubscribes cleanly.
    const {
      hass: subHass,
      subscribeMessage,
      unsubscribe,
      subscriberCount,
    } = makeSubHass(makePayload({ language: "en" }));
    const subCard = mountCard<MeltemFilterMaintenanceCard>(
      CARD_TAG,
      { show_header: true },
      subHass,
    );
    await vi.waitFor(() => {
      expect(subscribeMessage).toHaveBeenCalledTimes(1);
    });
    subCard.setConfig({ show_header: true, language: "de" });
    await vi.waitFor(() => {
      expect(subscribeMessage).toHaveBeenCalledTimes(2);
    });
    expect(subscribeMessage).toHaveBeenLastCalledWith(expect.any(Function), {
      type: WS_FILTER_SUB_TYPE,
      language: "de",
    });
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(subscriberCount()).toBe(1);
  });

  it("hardens non-finite/negative values, trims entity IDs, blocks unsafe links, and preserves ARIA semantics", async () => {
    const card = mountCard<MeltemFilterMaintenanceCard>(CARD_TAG, {
      show_header: true,
      room_navigation_enabled: true,
    });
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");

    const { hass, push } = makeSubHass(
      makePayload({
        filters: [
          makeFilter({
            name: "NaN Room",
            profile_label: "   ",
            available: true,
            filter_change_due: false,
            days_until_filter_change: Number.NaN,
            operating_hours: Number.NaN,
            fan_motor_hours: -12,
            days_entity_id: "   ",
            filter_entity_id: "  ",
            operating_hours_entity_id: "  sensor.nan_op  ",
            fan_motor_hours_entity_id: null,
            navigation_path: "javascript:alert(1)",
          }),
          makeFilter({
            name: "Inf Offline",
            available: false,
            filter_change_due: null,
            days_until_filter_change: Number.POSITIVE_INFINITY,
            operating_hours: 0,
            fan_motor_hours: null,
            days_entity_id: "   ",
            filter_entity_id: null,
            operating_hours_entity_id: "   ",
            fan_motor_hours_entity_id: "sensor.inf_fan",
            navigation_path: "https://evil.example/room",
          }),
          makeFilter({
            name: "Negative Due",
            available: true,
            filter_change_due: false,
            days_until_filter_change: -5,
            operating_hours: null,
            fan_motor_hours: 420,
            days_entity_id: "sensor.neg_days",
            filter_entity_id: "binary_sensor.neg_due",
            operating_hours_entity_id: null,
            fan_motor_hours_entity_id: "sensor.neg_fan",
            navigation_path: "room-slave-4",
          }),
          makeFilter({
            name: "Flagged Due",
            profile_label: "M-WRG-S (-F)",
            available: true,
            filter_change_due: true,
            days_until_filter_change: 45,
            days_entity_id: null,
            filter_entity_id: null,
            operating_hours: null,
            fan_motor_hours: null,
            navigation_path: "room-slave-5",
          }),
          makeFilter({
            name: "Brand New",
            profile_label: "M-WRG-II (-FC)",
            available: true,
            filter_change_due: false,
            days_until_filter_change: 365,
            days_entity_id: null,
            filter_entity_id: null,
            operating_hours: null,
            fan_motor_hours: null,
            navigation_path: "room-slave-6",
          }),
          makeFilter({
            name: "Almost Due",
            profile_label: "M-WRG-S (-F)",
            available: true,
            filter_change_due: false,
            days_until_filter_change: 1,
            operating_hours: null,
            fan_motor_hours: null,
            navigation_path: "room-slave-7",
          }),
          makeFilter({
            name: "   ",
            available: true,
            filter_change_due: false,
            days_until_filter_change: 1_000_000_000_000,
            operating_hours: 500,
            fan_motor_hours: null,
            days_entity_id: "sensor.far_days",
            operating_hours_entity_id: "sensor.far_op",
            navigation_path: "room-slave-8",
          }),
        ],
      }),
    );

    card.hass = hass;
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll(".fm-filter-row")).toHaveLength(7);
    });

    const list = card.shadowRoot!.querySelector<HTMLElement>(".fm-filter-list")!;
    expect(list.getAttribute("role")).toBe("list");
    const rows = Array.from(card.shadowRoot!.querySelectorAll<HTMLElement>(".fm-filter-row"));
    for (const row of rows) {
      expect(row.getAttribute("role")).toBe("listitem");
      const bar = row.querySelector(".fm-bar-track");
      expect(bar?.getAttribute("role")).toBe("progressbar");
      expect(bar?.getAttribute("aria-valuemin")).toBe("0");
      expect(bar?.getAttribute("aria-valuemax")).toBe("100");
      expect(bar?.getAttribute("aria-valuetext")).toBe(
        row.querySelector(".fm-filter-status")?.textContent?.trim(),
      );
    }
    for (const icon of Array.from(card.shadowRoot!.querySelectorAll("ha-icon"))) {
      expect(icon.getAttribute("aria-hidden")).toBe("true");
    }

    // Row 0: NaN days + available -> Unknown (no "— d left", no estDate), non-finite/negative hours omitted,
    // blank profile omitted even in a mixed-profile install, unsafe javascript: link blocked -> falls back to trimmed operating_hours_entity_id.
    expect(rows[0].querySelector(".fm-profile-tag")).toBeNull();
    expect(rows[0].querySelector("a")).toBeNull();
    expect(rows[0].querySelector(".fm-filter-status")?.tagName).toBe("SPAN");
    expect(rows[0].querySelector(".fm-filter-status")?.textContent?.trim()).toBe("Unknown");
    expect(rows[0].querySelector(".fm-bar-track")?.hasAttribute("aria-valuenow")).toBe(false);
    const row0Fill = rows[0].querySelector<HTMLElement>(".fm-bar-fill")!;
    expect(row0Fill.classList.contains("unknown")).toBe(true);
    expect(row0Fill.style.width).toBe("0%");
    expect(rows[0].querySelector(".fm-filter-meta")).toBeNull();
    rows[0].querySelector<HTMLButtonElement>("button.fm-filter-name-btn")?.click();

    // Row 1: +Infinity days + offline -> Unavailable, 0 operating hours shown as static span (trimmed blank entity),
    // unsafe https: link blocked -> falls back to fan_motor_hours_entity_id.
    expect(rows[1].querySelector("a")).toBeNull();
    expect(rows[1].querySelector(".fm-filter-status")?.textContent?.trim()).toBe("Unavailable");
    expect(rows[1].querySelector(".fm-bar-track")?.hasAttribute("aria-valuenow")).toBe(false);
    expect(rows[1].querySelector(".fm-bar-fill")?.classList.contains("unavailable")).toBe(true);
    const row1MetaSpan = rows[1].querySelector<HTMLElement>(".fm-filter-meta > span");
    expect(row1MetaSpan?.textContent?.trim()).toBe("Unit 0 h");
    expect(row1MetaSpan?.hasAttribute("title")).toBe(false);
    rows[1].querySelector<HTMLButtonElement>("button.fm-filter-name-btn")?.click();

    // Row 2: negative days -> Change due (no estimated date), fan-only hours button with unit-scoped aria-label.
    const row2StatusBtn = rows[2].querySelector<HTMLButtonElement>("button.fm-filter-status")!;
    expect(row2StatusBtn.textContent?.trim()).toBe("Change due");
    expect(row2StatusBtn.getAttribute("aria-label")).toBe("Negative Due: Change due");
    expect(rows[2].querySelector(".fm-bar-track")?.getAttribute("aria-valuenow")).toBe("100");
    expect(rows[2].querySelector(".fm-bar-track")?.getAttribute("aria-label")).toBe(
      "Negative Due: Filter usage",
    );
    const row2Fill = rows[2].querySelector<HTMLElement>(".fm-bar-fill")!;
    expect(row2Fill.classList.contains("due")).toBe(true);
    expect(row2Fill.style.width).toBe("100%");
    const row2FanBtn = rows[2].querySelector<HTMLButtonElement>(".fm-meta-link")!;
    expect(row2FanBtn.textContent?.trim()).toBe("Fan 420 h");
    expect(row2FanBtn.getAttribute("aria-label")).toBe("Negative Due: Fan 420 h");
    expect(row2FanBtn.hasAttribute("title")).toBe(false);
    row2FanBtn.click();

    // Row 3: filter_change_due=true overrides positive days, renders static span pill when no entity IDs exist.
    expect(rows[3].querySelector(".fm-filter-status")?.tagName).toBe("SPAN");
    expect(rows[3].querySelector(".fm-filter-status")?.textContent?.trim()).toBe("Change due");
    expect(rows[3].querySelector(".fm-bar-track")?.getAttribute("aria-valuenow")).toBe("100");

    // Row 4: 365 days -> 100% remaining filter life, static 2-line readout when no entity IDs exist.
    expect(rows[4].querySelector(".fm-filter-status")?.tagName).toBe("SPAN");
    expect(rows[4].querySelector(".fm-bar-track")?.getAttribute("aria-valuenow")).toBe("100");
    const row4Fill = rows[4].querySelector<HTMLElement>(".fm-bar-fill")!;
    expect(row4Fill.classList.contains("ok")).toBe(true);
    expect(row4Fill.style.width).toBe("100%");

    // Row 5: 1 day remaining -> 0% preserves aria-valuenow="0" instead of omitting it.
    expect(rows[5].querySelector(".fm-bar-track")?.getAttribute("aria-valuenow")).toBe("0");
    const row5Fill = rows[5].querySelector<HTMLElement>(".fm-bar-fill")!;
    expect(row5Fill.classList.contains("soon")).toBe(true);
    expect(row5Fill.style.width).toBe("0%");

    // Row 6: overflowing finite days omits estimated date cleanly; blank name omits button aria-label
    // and falls back to the card title on the progressbar.
    const row6StatusBtn = rows[6].querySelector<HTMLButtonElement>("button.fm-filter-status")!;
    expect(row6StatusBtn.querySelector(".fm-status-secondary")).toBeNull();
    expect(row6StatusBtn.hasAttribute("aria-label")).toBe(false);
    expect(rows[6].querySelector(".fm-bar-track")?.getAttribute("aria-label")).toBe(
      "Filter maintenance",
    );
    const row6HourBtn = rows[6].querySelector<HTMLButtonElement>(".fm-meta-link")!;
    expect(row6HourBtn.hasAttribute("aria-label")).toBe(false);

    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "sensor.nan_op",
      "sensor.inf_fan",
      "sensor.neg_fan",
    ]);

    // Empty filters array on found=true renders calm empty state.
    push(makePayload({ found: true, filters: [] }));
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });
  });
});
