import { afterEach, describe, expect, it, vi } from "vitest";

import { MeltemFilterMaintenanceCard } from "../src/cards/filters/filter-maintenance-card.ts";
import {
  filterBarPercent,
  filterCardTone,
  filterUrgency,
  formatEstimatedDueDate,
  summarizeFilters,
} from "../src/cards/filters/filter-maintenance-logic.ts";
import type {
  FilterMaintenanceItemPayload,
  FilterMaintenancePayload,
} from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import type { HomeAssistant } from "../src/types.ts";

defineElementOnce("mv-test-filter-maintenance-card", MeltemFilterMaintenanceCard);

const NOW_ISO = "2026-12-22T20:00:00Z";
const NOW_MS = Date.parse(NOW_ISO);

function makeFilter(
  overrides: Partial<FilterMaintenanceItemPayload> = {},
): FilterMaintenanceItemPayload {
  return {
    unit_key: "slave_2",
    name: "Living Room",
    profile_label: "M-WRG-II (-FC)",
    available: true,
    filter_change_due: false,
    days_until_filter_change: 142,
    operating_hours: null,
    fan_motor_hours: null,
    filter_entity_id: "binary_sensor.living_filter_due",
    days_entity_id: "sensor.living_filter_days",
    operating_hours_entity_id: null,
    fan_motor_hours_entity_id: null,
    navigation_path: "room-slave-2",
    ...overrides,
  };
}

function makePayload(overrides: Partial<FilterMaintenancePayload> = {}): FilterMaintenancePayload {
  return {
    found: true,
    language: "en",
    server_now_utc: NOW_ISO,
    entry_id: "e1",
    filters: [
      makeFilter({
        unit_key: "slave_3",
        name: "Bathroom",
        filter_change_due: true,
        days_until_filter_change: 0,
        operating_hours: 1240,
        fan_motor_hours: 1180,
        operating_hours_entity_id: "sensor.bath_op",
        fan_motor_hours_entity_id: "sensor.bath_fan",
        navigation_path: "room-slave-3",
      }),
      makeFilter({
        unit_key: "slave_2",
        name: "Living Room",
        filter_change_due: false,
        days_until_filter_change: 142,
      }),
    ],
    ...overrides,
  };
}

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

    // Monotonic usage scale: 0% new (180d) -> 100% due (0d/due); null for unknown/unavailable.
    expect(filterBarPercent(makeFilter({ filter_change_due: true }))).toBe(100);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 0 }))).toBe(100);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 1 }))).toBe(99);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 15 }))).toBe(92);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 90 }))).toBe(50);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 142 }))).toBe(21);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 180 }))).toBe(0);
    expect(filterBarPercent(makeFilter({ days_until_filter_change: 240 }))).toBe(0);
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
  });
});

describe("MeltemFilterMaintenanceCard DOM & interactions", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("renders skeleton, error + retry, and calm empty states", async () => {
    expect(MeltemFilterMaintenanceCard.getStubConfig().type).toBe(
      "custom:meltem-filter-maintenance-card",
    );
    expect(MeltemFilterMaintenanceCard.getConfigForm()).toBeDefined();

    let resolvePending!: (p: FilterMaintenancePayload) => void;
    const pendingCall = vi.fn(
      () =>
        new Promise<FilterMaintenancePayload>((res) => {
          resolvePending = res;
        }),
    );

    const card = document.createElement(
      "mv-test-filter-maintenance-card",
    ) as MeltemFilterMaintenanceCard;
    card.setConfig({ show_header: true, room_navigation_enabled: true });
    document.body.appendChild(card);
    expect(card.getCardSize()).toBe(3);
    expect(card.getGridOptions()).toEqual({ columns: "full", rows: "auto" });

    card.hass = {
      language: "en",
      callWS: pendingCall as unknown as HomeAssistant["callWS"],
    };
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
    const retryCard = document.createElement(
      "mv-test-filter-maintenance-card",
    ) as MeltemFilterMaintenanceCard;
    retryCard.setConfig({ show_header: false });
    document.body.appendChild(retryCard);
    retryCard.hass = {
      language: "en",
      callWS: vi.fn(async () => {
        if (fail) throw new Error("Filter WS down");
        return makePayload();
      }) as unknown as HomeAssistant["callWS"],
    };
    await vi.waitFor(() => {
      expect(retryCard.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Filter WS down",
      );
    });
    fail = false;
    retryCard.shadowRoot?.querySelector<HTMLButtonElement>(".mv-error-box .mv-retry-btn")?.click();
    await vi.waitFor(() => {
      expect(retryCard.shadowRoot?.querySelector(".fm-list")).not.toBeNull();
      expect(retryCard.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
      expect(retryCard.shadowRoot?.querySelector("ha-card")?.classList.contains("tone-red")).toBe(
        true,
      );
    });
    expect(retryCard.hass).toBeDefined();
    retryCard.remove();
  });

  it("renders filter countdowns, due dates, opt-in hours, room navigation, and zero system/admin elements", async () => {
    const card = document.createElement(
      "mv-test-filter-maintenance-card",
    ) as MeltemFilterMaintenanceCard;
    card.setConfig({ show_header: true, room_navigation_enabled: true });
    document.body.appendChild(card);

    const moreInfos: string[] = [];
    card.addEventListener("hass-more-info", (ev) => {
      moreInfos.push((ev as CustomEvent<{ entityId: string }>).detail.entityId);
    });
    const navEvents: number[] = [];
    const onLoc = () => navEvents.push(1);
    window.addEventListener("location-changed", onLoc);

    card.hass = {
      language: "de",
      states: {
        "binary_sensor.living_filter_due": { state: "off" },
        "sensor.living_filter_days": { state: "142" },
      },
      callWS: vi.fn(async () =>
        makePayload({ language: "de" }),
      ) as unknown as HomeAssistant["callWS"],
    };

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".fm-title")?.textContent?.trim()).toBe(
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
    expect(moreInfos).toEqual(["sensor.living_filter_days", "sensor.bath_op", "sensor.bath_fan"]);

    // Room name navigates when room_navigation_enabled=true; Cmd-click preserves native link behavior.
    const nameLink = card.shadowRoot?.querySelector<HTMLAnchorElement>(".fm-filter-name-btn");
    const metaClick = new MouseEvent("click", { bubbles: true, cancelable: true, metaKey: true });
    nameLink?.dispatchEvent(metaClick);
    expect(metaClick.defaultPrevented).toBe(false);
    nameLink?.click();
    expect(navEvents.length).toBe(1);

    // Non-due item includes estimated due date (~).
    const okChip = card.shadowRoot?.querySelector<HTMLElement>(
      '.fm-filter-status[data-urgency="ok"]',
    );
    expect(okChip?.textContent).toContain("ca.");

    window.removeEventListener("location-changed", onLoc);
    card.remove();
  });

  it("handles standalone fallbacks, all header pill variants, _watchKey refresh, and subscribeMessage updates", async () => {
    const moreInfos: string[] = [];
    const card = document.createElement(
      "mv-test-filter-maintenance-card",
    ) as MeltemFilterMaintenanceCard;
    // Tolerates undefined config cleanly.
    card.setConfig(undefined as unknown as Record<string, unknown>);
    document.body.appendChild(card);
    card.addEventListener("hass-more-info", (ev) => {
      moreInfos.push((ev as CustomEvent<{ entityId: string }>).detail.entityId);
    });

    const pushCallbacks: Array<(msg: FilterMaintenancePayload) => void> = [];
    const unsub = vi.fn();
    const subscribeMessage = vi.fn(async (cb: (msg: FilterMaintenancePayload) => void) => {
      pushCallbacks.push(cb);
      cb(
        makePayload({
          filters: [
            makeFilter({
              unit_key: "slave_2",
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
              unit_key: "slave_3",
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
      return unsub;
    });

    card.hass = {
      language: "en",
      callWS: vi.fn(async () => makePayload()) as unknown as HomeAssistant["callWS"],
      connection: {
        subscribeMessage: subscribeMessage as unknown as NonNullable<
          HomeAssistant["connection"]
        >["subscribeMessage"],
      },
    };

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".fm-list")).not.toBeNull();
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
    expect(moreInfos).toContain("sensor.bed_days");

    // Push all-unavailable -> Unavailable header pill + grey card tone.
    pushCallbacks[0]?.(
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
    pushCallbacks[0]?.(
      makePayload({
        filters: [
          makeFilter({ days_until_filter_change: 120 }),
          makeFilter({ unit_key: "slave_3", name: "Bath", days_until_filter_change: null }),
        ],
      }),
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-card-header .mv-chip")?.textContent).toContain(
        "1/2 OK",
      );
    });

    // Push due soon -> amber tone.
    pushCallbacks[0]?.(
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

    // Push all OK -> green tone.
    pushCallbacks[0]?.(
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
    expect(unsub).toHaveBeenCalledTimes(1);

    // Fallback callWS mode: watched filter entity change triggers refresh & post-load error banner recovers.
    let shouldFailWs = false;
    const callWS = vi.fn(async () => {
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
    const fallbackCard = document.createElement(
      "mv-test-filter-maintenance-card",
    ) as MeltemFilterMaintenanceCard;
    fallbackCard.setConfig({ show_header: true });
    document.body.appendChild(fallbackCard);
    fallbackCard.hass = {
      language: "en",
      states: { "sensor.living_filter_days": { state: "142" } },
      callWS: callWS as unknown as HomeAssistant["callWS"],
    };
    await vi.waitFor(() => {
      expect(fallbackCard.shadowRoot?.querySelector(".fm-list")).not.toBeNull();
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
    const absNavCard = document.createElement(
      "mv-test-filter-maintenance-card",
    ) as MeltemFilterMaintenanceCard;
    absNavCard.setConfig({ show_header: true, room_navigation_enabled: false });
    document.body.appendChild(absNavCard);
    const absMoreInfos: string[] = [];
    absNavCard.addEventListener("hass-more-info", (ev) => {
      absMoreInfos.push((ev as CustomEvent<{ entityId: string }>).detail.entityId);
    });
    const absNavEvents: string[] = [];
    const onAbsLoc = () => absNavEvents.push(window.location.pathname);
    window.addEventListener("location-changed", onAbsLoc);

    absNavCard.hass = {
      language: "en",
      callWS: vi.fn(async () =>
        makePayload({
          filters: [
            makeFilter({
              unit_key: "slave_2",
              name: "Bath",
              navigation_path: "/custom/bath",
              days_until_filter_change: 30,
            }),
            makeFilter({
              unit_key: "slave_3",
              name: "Office",
              navigation_path: "room-slave-3",
              days_entity_id: null,
              filter_entity_id: "binary_sensor.office_filter_due",
              days_until_filter_change: 31,
            }),
          ],
        }),
      ) as unknown as HomeAssistant["callWS"],
    };
    await vi.waitFor(() => {
      expect(absNavCard.shadowRoot?.querySelectorAll(".fm-filter-row")).toHaveLength(2);
    });
    absNavCard.shadowRoot?.querySelector<HTMLAnchorElement>("a.fm-filter-name-btn")?.click();
    expect(absNavEvents).toEqual(["/custom/bath"]);
    absNavCard.shadowRoot?.querySelector<HTMLButtonElement>("button.fm-filter-name-btn")?.click();
    expect(absMoreInfos).toContain("binary_sensor.office_filter_due");

    window.removeEventListener("location-changed", onAbsLoc);
    absNavCard.remove();
  });
});
