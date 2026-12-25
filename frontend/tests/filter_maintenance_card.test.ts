import { describe, expect, it, vi } from "vitest";

import { MeltemFilterMaintenanceCard } from "../src/cards/filters/filter-maintenance-card.ts";
import {
  filterBarPercent,
  filterCardTone,
  filterUrgency,
  formatEstimatedDueDate,
  formatOperatingHoursYears,
  HOURS_PER_YEAR,
  summarizeFilters,
} from "../src/cards/filters/filter-maintenance-logic.ts";
import type { FilterMaintenancePayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import {
  makeFilterMaintenanceItem as makeFilter,
  makeFilterMaintenancePayload as makePayload,
  TEST_NOW_MS as NOW_MS,
} from "./helpers/fixtures.ts";
import { captureEvents, makeMockHass, makeSubHass, mockCallWS, mountCard } from "./helpers/hass.ts";

defineElementOnce("mv-test-filter-maintenance-card", MeltemFilterMaintenanceCard);

describe("filter-maintenance-logic pure helpers", () => {
  it("classifies urgency, bar percentage, summary counts, card tones, and due dates", () => {
    expect(filterUrgency(makeFilter({ filter_change_due: true }))).toBe("due");
    expect(
      filterUrgency(makeFilter({ filter_change_due: true, days_until_filter_change: 45 })),
    ).toBe("due");
    expect(filterUrgency(makeFilter({ days_until_filter_change: -5 }))).toBe("due");
    expect(filterUrgency(makeFilter({ days_until_filter_change: 0 }))).toBe("due");
    expect(filterUrgency(makeFilter({ days_until_filter_change: 15 }))).toBe("soon");
    expect(filterUrgency(makeFilter({ days_until_filter_change: 30 }))).toBe("soon");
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

    // Monotonic usage scale: 0% new (365d Meltem runtime cycle) -> 100% due (0d/due); null for unknown/unavailable.
    expect(filterBarPercent(makeFilter({ filter_change_due: true }))).toBe(100);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 0 }))).toBe(100);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 1 }))).toBe(100);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 15 }))).toBe(96);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 30 }))).toBe(92);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 90 }))).toBe(75);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 180 }))).toBe(51);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 185 }))).toBe(49);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 365 }))).toBe(0);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 400 }))).toBe(0);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: null }))).toBeNull();
    expect(
      filterBarPercent(makeFilter({ available: false, days_until_filter_change: null })),
    ).toBeNull();

    const mixedSummary = summarizeFilters([
      makeFilter({ filter_change_due: true }),
      makeFilter({ days_until_filter_change: 20 }),
      makeFilter({ days_until_filter_change: 90 }),
      makeFilter({ available: false, days_until_filter_change: null }),
      makeFilter({ available: true, days_until_filter_change: null }),
    ]);
    expect(mixedSummary).toEqual({ due: 1, soon: 1, ok: 1, unavailable: 1, unknown: 1, total: 5 });

    expect(filterCardTone(mixedSummary)).toBe("red");
    expect(filterCardTone(summarizeFilters([makeFilter({ days_until_filter_change: 22 })]))).toBe(
      "amber",
    );
    expect(filterCardTone(summarizeFilters([makeFilter({ days_until_filter_change: 120 })]))).toBe(
      "green",
    );
    expect(
      filterCardTone(
        summarizeFilters([makeFilter({ available: false, days_until_filter_change: null })]),
      ),
    ).toBe("grey");
    expect(
      filterCardTone(
        summarizeFilters([
          makeFilter({ days_until_filter_change: 120 }),
          makeFilter({ available: true, days_until_filter_change: null }),
        ]),
      ),
    ).toBe("blue");
    expect(filterCardTone(summarizeFilters([]))).toBe("grey");

    expect(formatEstimatedDueDate(null, NOW_MS, "en")).toBeNull();
    expect(formatEstimatedDueDate(0, NOW_MS, "en")).toBeNull();
    expect(formatEstimatedDueDate(-3, NOW_MS, "en")).toBeNull();
    expect(formatEstimatedDueDate(Number.NaN, NOW_MS, "en")).toBeNull();
    expect(formatEstimatedDueDate(10, Number.NaN, "en")).toBeNull();
    const sameYearEn = formatEstimatedDueDate(3, NOW_MS, "en-US");
    expect(sameYearEn).not.toBeNull();
    expect(sameYearEn).not.toContain("2026");
    expect(formatEstimatedDueDate(20, NOW_MS, "en-US")).toContain("2027");
    expect(formatEstimatedDueDate(20, NOW_MS, "de-DE")).toContain("2027");

    // Operating hours switch to decimal years once >= 1 year (8,760 h).
    expect(formatOperatingHoursYears(Number.NaN, "de")).toBeNull();
    expect(formatOperatingHoursYears(0, "de")).toBeNull();
    expect(formatOperatingHoursYears(HOURS_PER_YEAR - 1, "de")).toBeNull();
    expect(formatOperatingHoursYears(HOURS_PER_YEAR, "de")).toBe("1,0");
    expect(formatOperatingHoursYears(33_547, "de")).toBe("3,8");
    expect(formatOperatingHoursYears(33_547, "en")).toBe("3.8");
  });
});

describe("MeltemFilterMaintenanceCard DOM & interactions", () => {
  it("renders skeleton, error + retry, and calm empty states", async () => {
    let resolvePending!: (p: FilterMaintenancePayload) => void;
    const pendingCall = mockCallWS(
      () =>
        new Promise<FilterMaintenancePayload>((res) => {
          resolvePending = res;
        }),
    );

    const card = mountCard<MeltemFilterMaintenanceCard>("mv-test-filter-maintenance-card", {
      show_header: true,
      room_navigation_enabled: true,
    });

    card.hass = makeMockHass({ callWS: pendingCall });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector("ha-card")?.classList.contains("is-chrome-state")).toBe(
      true,
    );
    const skeleton = card.shadowRoot?.querySelector(".mv-skeleton");
    expect(skeleton?.getAttribute("aria-busy")).toBe("true");
    expect(skeleton?.getAttribute("aria-label")).toBe("Loading…");

    resolvePending(makePayload({ found: false, filters: [] }));
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector("ha-card")?.classList.contains("is-chrome-state")).toBe(
        true,
      );
      expect(card.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });
    card.remove();

    // Error state -> Retry recovers cleanly.
    let fail = true;
    const retryCard = mountCard<MeltemFilterMaintenanceCard>(
      "mv-test-filter-maintenance-card",
      { show_header: false },
      makeMockHass({
        callWS: async () => {
          if (fail) throw new Error("Filter WS down");
          return makePayload();
        },
      }),
    );
    await vi.waitFor(() => {
      expect(retryCard.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Filter WS down",
      );
    });
    fail = false;
    retryCard.shadowRoot?.querySelector<HTMLButtonElement>(".mv-error-box .mv-retry-btn")?.click();
    await vi.waitFor(() => {
      expect(retryCard.shadowRoot?.querySelector(".mv-bordered-list")).not.toBeNull();
      expect(retryCard.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
      expect(retryCard.shadowRoot?.querySelector("ha-card")?.classList.contains("tone-red")).toBe(
        true,
      );
    });
    expect(retryCard.hass).toBeDefined();
  });

  it("renders filter countdowns, due dates, opt-in hours, room navigation, and zero system/admin elements", async () => {
    const card = mountCard<MeltemFilterMaintenanceCard>("mv-test-filter-maintenance-card", {
      show_header: true,
      room_navigation_enabled: true,
    });

    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    const nav = captureEvents(window, "location-changed");

    card.hass = makeMockHass({
      language: "de",
      states: {
        "binary_sensor.living_filter_due": { state: "off" },
        "sensor.living_filter_days": { state: "142" },
      },
      callWS: async () => makePayload({ language: "de" }),
    });

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-card-title")?.textContent?.trim()).toBe(
        "Filterwartung",
      );
    });

    // Zero Modbus, gateway, or admin chrome inside the standalone filter card.
    expect(card.shadowRoot?.querySelector(".mv-kpi-grid")).toBeNull();
    expect(card.shadowRoot?.textContent).not.toContain("Modbus");
    expect(card.shadowRoot?.textContent).not.toContain("Gateway");

    // Header badge reports 1 due.
    expect(
      card.shadowRoot?.querySelector(".mv-card-header .mv-chip.is-error")?.textContent,
    ).toContain("1 fällig");

    // Due badge opens more-info; opt-in hours use DE grouping & open more-info.
    card.shadowRoot
      ?.querySelector<HTMLButtonElement>('.fm-filter-status[data-urgency="due"]')
      ?.click();
    const hourLinks = card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".fm-meta-link") ?? [];
    expect(hourLinks.length).toBe(2);
    expect(hourLinks[0]?.textContent).toContain("1.240");
    expect(hourLinks[1]?.textContent).toContain("1.180");
    hourLinks[0]?.click();
    hourLinks[1]?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "sensor.living_filter_days",
      "sensor.bath_op",
      "sensor.bath_fan",
    ]);

    // Room name navigates when room_navigation_enabled=true; Cmd-click preserves native link behavior.
    const nameLink = card.shadowRoot?.querySelector<HTMLAnchorElement>(".fm-filter-name-btn");
    const metaClick = new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true });
    nameLink?.dispatchEvent(metaClick);
    expect(metaClick.defaultPrevented).toBe(false);
    nameLink?.click();
    expect(nav.events).toHaveLength(1);

    // Non-due item includes estimated due date (~).
    const okChip = card.shadowRoot?.querySelector<HTMLElement>(
      '.fm-filter-status[data-urgency="ok"]',
    );
    expect(okChip?.textContent).toContain("ca.");

    moreInfo.stop();
    nav.stop();
  });

  it("handles standalone fallbacks, all header pill variants, _watchKey refresh, and subscribeMessage updates", async () => {
    // Tolerates undefined config cleanly.
    const card = mountCard<MeltemFilterMaintenanceCard>("mv-test-filter-maintenance-card");
    card.setConfig(undefined as unknown as Record<string, unknown>);
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");

    const { hass, push, unsubscribe } = makeSubHass(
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
      expect(card.shadowRoot?.querySelector(".mv-bordered-list")).not.toBeNull();
    });

    // Mixed unavailable + unknown -> Waiting header badge (not green All OK), progressbars omit aria-valuenow.
    expect(card.shadowRoot?.querySelector(".mv-card-header .mv-chip")?.textContent).toContain(
      "Waiting",
    );
    const statuses = Array.from(card.shadowRoot?.querySelectorAll(".fm-filter-status") ?? []).map(
      (el) => el.textContent?.trim(),
    );
    expect(statuses).toEqual(["Unavailable", "Unknown"]);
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
    expect(moreInfo.events.map((e) => e.entityId)).toContain("sensor.bed_days");
    moreInfo.stop();

    // Push all-unavailable -> Unavailable header pill + grey card tone.
    push(
      makePayload({
        filters: [
          makeFilter({ available: false, filter_change_due: null, days_until_filter_change: null }),
        ],
      }),
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector("ha-card")?.classList.contains("tone-grey")).toBe(true);
      expect(card.shadowRoot?.querySelector(".mv-card-header .mv-chip")?.textContent).toContain(
        "Unavailable",
      );
    });

    // Push partial OK (1/2 OK).
    push(
      makePayload({
        filters: [
          makeFilter({ days_until_filter_change: 120 }),
          makeFilter({ name: "Bath", days_until_filter_change: null }),
        ],
      }),
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-card-header .mv-chip")?.textContent).toContain(
        "1/2 OK",
      );
    });

    // Push due soon -> amber tone.
    push(
      makePayload({
        filters: [makeFilter({ days_until_filter_change: 18 })],
      }),
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector("ha-card")?.classList.contains("tone-amber")).toBe(
        true,
      );
      expect(card.shadowRoot?.querySelector(".mv-card-header .mv-chip")?.textContent).toContain(
        "1 due soon",
      );
    });

    // Push all OK with > 1 year operating hours -> displays years with exact hours in title tooltip.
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
      expect(card.shadowRoot?.querySelector("ha-card")?.classList.contains("tone-green")).toBe(
        true,
      );
      const opBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(".fm-meta-link");
      expect(opBtn?.textContent?.trim()).toBe("Unit 3.8 yr");
      expect(opBtn?.getAttribute("title")).toBe("Unit 33,547 h");
      const fanSpan = card.shadowRoot?.querySelector<HTMLElement>(".fm-filter-meta > span");
      expect(fanSpan?.textContent?.trim()).toBe("Fan 4.6 yr");
      expect(fanSpan?.getAttribute("title")).toBe("Fan 40,076 h");
    });

    // Push all OK -> green tone.
    push(
      makePayload({
        filters: [makeFilter({ days_until_filter_change: 120 })],
      }),
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector("ha-card")?.classList.contains("tone-green")).toBe(
        true,
      );
      expect(card.shadowRoot?.querySelector(".mv-card-header .mv-chip")?.textContent).toContain(
        "All OK",
      );
    });

    card.remove();
    expect(unsubscribe).toHaveBeenCalledTimes(1);

    // German card renders >= 1 yr operating hours with decimal comma + J. suffix and exact hours in title.
    const deCard = mountCard<MeltemFilterMaintenanceCard>(
      "mv-test-filter-maintenance-card",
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
    deCard.remove();

    // Fallback callWS mode: watched filter entity change triggers refresh & post-load error banner recovers.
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
      "mv-test-filter-maintenance-card",
      { show_header: true },
      makeMockHass({
        states: { "sensor.living_filter_days": { state: "142" } },
        callWS,
      }),
    );
    await vi.waitFor(() => {
      expect(fallbackCard.shadowRoot?.querySelector(".mv-bordered-list")).not.toBeNull();
    });
    shouldFailWs = true;
    fallbackCard.hass = {
      ...fallbackCard.hass,
      states: { "sensor.living_filter_days": { state: "141" } },
    };
    await vi.waitFor(() => {
      expect(
        fallbackCard.shadowRoot?.querySelector(".fm-post-error .mv-error-box")?.textContent,
      ).toContain("Filter refresh timeout");
    });
    shouldFailWs = false;
    fallbackCard.shadowRoot
      ?.querySelector<HTMLButtonElement>(".fm-post-error .mv-retry-btn")
      ?.click();
    await vi.waitFor(() => {
      expect(fallbackCard.shadowRoot?.querySelector(".fm-post-error")).toBeNull();
    });
    fallbackCard.remove();

    // Absolute navigation_path navigates even when room_navigation_enabled is false,
    // and rows without days_entity_id fall back to filter_entity_id for more-info.
    const absNavCard = mountCard<MeltemFilterMaintenanceCard>("mv-test-filter-maintenance-card", {
      show_header: true,
      room_navigation_enabled: false,
    });
    const absMoreInfo = captureEvents<{ entityId: string }>(absNavCard, "hass-more-info");
    const absNavEvents: string[] = [];
    const onAbsLoc = () => absNavEvents.push(window.location.pathname);
    window.addEventListener("location-changed", onAbsLoc);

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
    absNavCard.shadowRoot?.querySelector<HTMLAnchorElement>("a.fm-filter-name-btn")?.click();
    expect(absNavEvents).toEqual(["/custom/bath"]);
    absNavCard.shadowRoot?.querySelector<HTMLButtonElement>("button.fm-filter-name-btn")?.click();
    expect(absMoreInfo.events.map((e) => e.entityId)).toContain("binary_sensor.office_filter_due");

    absMoreInfo.stop();
    window.removeEventListener("location-changed", onAbsLoc);
  });
});
