import { describe, expect, it, vi } from "vitest";

import {
  type FilterMaintenanceCardConfig,
  MeltemFilterMaintenanceCard,
} from "../src/cards/filters/filter-maintenance-card.ts";
import type { FilterMaintenancePayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import {
  makeFilterMaintenanceItem as makeFilter,
  makeFilterReferenceGuide as makeGuide,
  makeFilterHistoryEntry as makeHistory,
  makeFilterMaintenancePayload as makePayload,
  makeFilterReferenceItem as makeRefItem,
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
const WS_ACK_CHECK_TYPE = "meltem_ventilation/acknowledge_filter_check";

defineElementOnce(CARD_TAG, MeltemFilterMaintenanceCard);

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

  it("renders German single-line status readouts, mixed series labels in the meta row, opt-in hours, and room navigation", async () => {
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
            unit_key: "slave_3",
            name: "Bathroom",
            profile_label: "  M-WRG-S (-F)  ",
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
            unit_key: "slave_2",
            name: "Living Room",
            profile_label: "M-WRG-II (-FC)",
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

    // Zero Modbus, gateway, or manual-logging form chrome.
    expect(card.shadowRoot?.querySelector(".mv-kpi-grid")).toBeNull();
    expect(card.shadowRoot?.querySelector("form")).toBeNull();
    expect(card.shadowRoot?.textContent).not.toContain("Modbus");
    expect(card.shadowRoot?.textContent).not.toContain("Gateway");

    // Header badge reports 1 due with error icon badge & error chip.
    expect(card.shadowRoot?.querySelector(".mv-card-header h2.mv-card-title")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-icon-badge.is-error")).not.toBeNull();
    expect(
      card.shadowRoot?.querySelector(".mv-card-header .mv-chip.is-error")?.textContent,
    ).toContain("1 fällig");

    // Mixed series labels render as compact series names inside .fm-meta-row (NOT in .fm-filter-top).
    expect(card.shadowRoot?.querySelectorAll(".fm-filter-top .fm-profile-tag")).toHaveLength(0);
    const profileTags = Array.from(
      card.shadowRoot?.querySelectorAll(".fm-meta-row .fm-profile-tag") ?? [],
    ).map((el) => el.textContent?.trim());
    expect(profileTags).toEqual(["M-WRG-S", "M-WRG-II"]);

    // Due row renders error pill; opt-in hours open each row's entity IDs with German grouping.
    const duePill = card.shadowRoot?.querySelector<HTMLButtonElement>(
      '.fm-filter-status[data-urgency="due"]',
    );
    expect(duePill?.classList.contains("mv-chip")).toBe(true);
    expect(duePill?.classList.contains("is-error")).toBe(true);
    duePill?.click();

    const hourLinks = card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".fm-meta-link") ?? [];
    expect(hourLinks).toHaveLength(2);
    expect(hourLinks[0]?.textContent?.trim()).toBe("Gerät 1.240\u00a0Std.");
    expect(hourLinks[1]?.textContent?.trim()).toBe("Lüfter 1.180\u00a0Std.");
    hourLinks[0]?.click();
    hourLinks[1]?.click();

    // Healthy row renders single-line readout with dot separator and remaining-life progress bar (39%).
    const okReadout = card.shadowRoot?.querySelector<HTMLButtonElement>(
      '.fm-filter-status[data-urgency="ok"]',
    );
    expect(okReadout).not.toBeNull();
    expect(okReadout!.classList.contains("fm-status-readout")).toBe(true);
    expect(okReadout!.classList.contains("mv-chip")).toBe(false);
    expect(okReadout!.querySelector(".fm-status-primary")?.textContent?.trim()).toBe(
      "Noch 142\u00a0T.",
    );
    expect(okReadout!.querySelector(".fm-status-sep")?.textContent?.trim()).toBe("·");
    expect(okReadout!.querySelector(".fm-status-secondary")?.textContent).toContain("ca.");
    expect(okReadout!.querySelector(".fm-status-secondary")?.textContent).toContain("2027");
    okReadout!.click();

    const bars = Array.from(card.shadowRoot?.querySelectorAll(".fm-bar-track") ?? []);
    expect(bars[0]?.classList.contains("is-due")).toBe(true);
    expect(bars[0]?.getAttribute("aria-valuenow")).toBe("0");
    expect(bars[0]?.getAttribute("aria-label")).toBe("Bathroom: Noch 0\u00a0% Filterlaufzeit");
    expect(bars[1]?.classList.contains("is-due")).toBe(false);
    expect(bars[1]?.getAttribute("aria-valuenow")).toBe("39");
    expect(bars[1]?.getAttribute("aria-label")).toBe("Living Room: Noch 39\u00a0% Filterlaufzeit");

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
    const card = mountCard<MeltemFilterMaintenanceCard>(CARD_TAG);
    card.setConfig(undefined);
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");

    const { hass, push, unsubscribe, subscribeMessage, subscriberCount } = makeSubHass(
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

    card.hass = hass;

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".fm-filter-list")).not.toBeNull();
    });
    expect(subscribeMessage).toHaveBeenCalledWith(expect.any(Function), {
      type: WS_FILTER_SUB_TYPE,
      language: "en",
    });
    expect(subscriberCount()).toBe(1);

    // Uniform series across both rows omits repeated .fm-profile-tag elements.
    expect(card.shadowRoot?.querySelectorAll(".fm-profile-tag")).toHaveLength(0);

    // Mixed unavailable + unknown -> info icon badge + Waiting info chip, muted readouts, progressbars omit aria-valuenow.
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
    expect(bars[0]?.getAttribute("aria-label")).toBe("Living Room: Filter maintenance");
    expect(bars[1]?.hasAttribute("aria-valuenow")).toBe(false);

    expect(card.shadowRoot?.querySelector(".fm-filter-name-static")?.textContent).toContain(
      "Living Room",
    );
    expect(card.shadowRoot?.querySelector(".fm-meta-row")?.textContent).toContain("Unit 100 h");
    expect(card.shadowRoot?.querySelector(".fm-meta-row")?.textContent).toContain("Fan 90 h");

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
          makeFilter({ unit_key: "slave_2", days_until_filter_change: 120 }),
          makeFilter({ unit_key: "slave_3", name: "Bath", days_until_filter_change: null }),
        ],
      }),
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-icon-badge.is-info")).not.toBeNull();
      const chip = card.shadowRoot?.querySelector(".mv-card-header .mv-chip");
      expect(chip?.textContent).toContain("1/2 OK");
      expect(chip?.className).not.toMatch(/\bis-(?:ok|warn|error|info)\b/);
    });

    // Push due soon -> warn icon badge + warn header pill + warn row pill + 5% remaining bar.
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
      expect(card.shadowRoot?.querySelector(".fm-bar-track")?.getAttribute("aria-valuenow")).toBe(
        "5",
      );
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
      const fanSpan = card.shadowRoot?.querySelector<HTMLElement>(".fm-meta-static");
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
      expect(opBtn?.getAttribute("title")).toBe("Gerät 33.547\u00a0Std.");
      const fanSpan = deCard.shadowRoot?.querySelector<HTMLElement>(".fm-meta-static");
      expect(fanSpan?.textContent?.trim()).toBe("Lüfter 4,6\u00a0J.");
      expect(fanSpan?.getAttribute("title")).toBe("Lüfter 40.076\u00a0Std.");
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

    fallbackCard.hass = {
      ...fallbackCard.hass,
      states: {
        ...fallbackCard.hass.states,
        "sensor.unrelated_temp": { state: "21.5" },
      },
    };
    await fallbackCard.updateComplete;
    expect(callWS).toHaveBeenCalledTimes(1);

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
              unit_key: "slave_3",
              name: "Bath",
              navigation_path: "/custom/bath",
              days_until_filter_change: 30,
            }),
            makeFilter({
              unit_key: "slave_4",
              name: "Office",
              navigation_path: "room-slave-4",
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
            unit_key: "slave_1",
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
            unit_key: "slave_2",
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
            unit_key: "slave_3",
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
            navigation_path: "room-slave-3",
          }),
          makeFilter({
            unit_key: "slave_4",
            name: "Flagged Due",
            profile_label: "M-WRG-S (-F)",
            available: true,
            filter_change_due: true,
            days_until_filter_change: 45,
            days_entity_id: null,
            filter_entity_id: null,
            operating_hours: null,
            fan_motor_hours: null,
            navigation_path: "room-slave-4",
          }),
          makeFilter({
            unit_key: "slave_5",
            name: "Brand New",
            profile_label: "M-WRG-II (-FC)",
            available: true,
            filter_change_due: false,
            days_until_filter_change: 365,
            days_entity_id: null,
            filter_entity_id: null,
            operating_hours: null,
            fan_motor_hours: null,
            navigation_path: "room-slave-5",
          }),
          makeFilter({
            unit_key: "slave_6",
            name: "Almost Due",
            profile_label: "M-WRG-S (-F)",
            available: true,
            filter_change_due: false,
            days_until_filter_change: 1,
            operating_hours: null,
            fan_motor_hours: null,
            navigation_path: "room-slave-6",
          }),
          makeFilter({
            unit_key: "slave_7",
            name: "   ",
            available: true,
            filter_change_due: false,
            days_until_filter_change: 1_000_000_000_000,
            operating_hours: 500,
            fan_motor_hours: null,
            days_entity_id: "sensor.far_days",
            operating_hours_entity_id: "sensor.far_op",
            navigation_path: "room-slave-7",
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

    // Row 0: NaN days + available -> Unknown, blank profile omitted, unsafe link blocked -> falls back to trimmed op entity.
    expect(rows[0].querySelector(".fm-profile-tag")).toBeNull();
    expect(rows[0].querySelector("a")).toBeNull();
    expect(rows[0].querySelector(".fm-filter-status")?.tagName).toBe("SPAN");
    expect(rows[0].querySelector(".fm-filter-status")?.textContent?.trim()).toBe("Unknown");
    expect(rows[0].querySelector(".fm-bar-track")?.hasAttribute("aria-valuenow")).toBe(false);
    expect(rows[0].querySelector<HTMLElement>(".fm-bar-fill")?.style.width).toBe("0%");
    expect(rows[0].querySelector(".fm-meta-row")).toBeNull();
    rows[0].querySelector<HTMLButtonElement>("button.fm-filter-name-btn")?.click();

    // Row 1: +Infinity days + offline -> Unavailable, 0 operating hours shown as static span, unsafe link blocked -> falls back to fan entity.
    expect(rows[1].querySelector("a")).toBeNull();
    expect(rows[1].querySelector(".fm-filter-status")?.textContent?.trim()).toBe("Unavailable");
    expect(rows[1].querySelector(".fm-bar-track")?.hasAttribute("aria-valuenow")).toBe(false);
    const row1MetaSpan = rows[1].querySelector<HTMLElement>(".fm-meta-static");
    expect(row1MetaSpan?.textContent?.trim()).toBe("Unit 0 h");
    expect(row1MetaSpan?.hasAttribute("title")).toBe(false);
    rows[1].querySelector<HTMLButtonElement>("button.fm-filter-name-btn")?.click();

    // Row 2: negative days -> 0% remaining with .is-due track, Change due.
    const row2StatusBtn = rows[2].querySelector<HTMLButtonElement>("button.fm-filter-status")!;
    expect(row2StatusBtn.textContent?.trim()).toBe("Change due");
    expect(row2StatusBtn.getAttribute("aria-label")).toBe("Negative Due: Change due");
    expect(rows[2].querySelector(".fm-bar-track")?.classList.contains("is-due")).toBe(true);
    expect(rows[2].querySelector(".fm-bar-track")?.getAttribute("aria-valuenow")).toBe("0");
    expect(rows[2].querySelector(".fm-bar-track")?.getAttribute("aria-label")).toBe(
      "Negative Due: 0% filter life remaining",
    );
    expect(rows[2].querySelector<HTMLElement>(".fm-bar-fill")?.style.width).toBe("0%");
    const row2FanBtn = rows[2].querySelector<HTMLButtonElement>(".fm-meta-link")!;
    expect(row2FanBtn.textContent?.trim()).toBe("Fan 420 h");
    expect(row2FanBtn.getAttribute("aria-label")).toBe("Negative Due: Fan 420 h");
    row2FanBtn.click();

    // Row 3: filter_change_due=true overrides positive days, static span pill, 0% remaining.
    expect(rows[3].querySelector(".fm-filter-status")?.tagName).toBe("SPAN");
    expect(rows[3].querySelector(".fm-bar-track")?.classList.contains("is-due")).toBe(true);
    expect(rows[3].querySelector(".fm-bar-track")?.getAttribute("aria-valuenow")).toBe("0");

    // Row 4: 365 days -> 100% remaining life, static single-line readout.
    expect(rows[4].querySelector(".fm-filter-status")?.tagName).toBe("SPAN");
    expect(rows[4].querySelector(".fm-bar-track")?.getAttribute("aria-valuenow")).toBe("100");
    expect(rows[4].querySelector<HTMLElement>(".fm-bar-fill")?.style.width).toBe("100%");

    // Row 5: 1 day remaining -> 1% remaining life (smooth polarity down to 0% at 0 d).
    expect(rows[5].querySelector(".fm-bar-track")?.getAttribute("aria-valuenow")).toBe("1");
    expect(rows[5].querySelector<HTMLElement>(".fm-bar-fill")?.style.width).toBe("1%");

    // Row 6: overflowing finite days omits estimated date; blank name omits button aria-label and falls back to title.
    const row6StatusBtn = rows[6].querySelector<HTMLButtonElement>("button.fm-filter-status")!;
    expect(row6StatusBtn.querySelector(".fm-status-secondary")).toBeNull();
    expect(row6StatusBtn.hasAttribute("aria-label")).toBe(false);
    expect(rows[6].querySelector(".fm-bar-track")?.getAttribute("aria-label")).toBe(
      "Filter maintenance",
    );
    expect(
      rows[6].querySelector<HTMLButtonElement>(".fm-meta-link")?.hasAttribute("aria-label"),
    ).toBe(false);

    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "sensor.nan_op",
      "sensor.inf_fan",
      "sensor.neg_fan",
    ]);

    push(makePayload({ found: true, filters: [] }));
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });
  });

  it("renders one shared half-year check banner with tooltip, compact per-unit inline ack/pill controls, optimistic acknowledge, per-row error + toast, and heating-season hint", async () => {
    const ackDeferred = createDeferred<{ acknowledged: boolean }>();
    let failAck = false;
    const wsCalls: Array<Record<string, unknown>> = [];

    const { hass, push } = makeSubHass(
      makePayload({
        can_manage: true,
        entry_id: "entry_main",
        check_threshold_days: 182,
        filters: [
          makeFilter({
            unit_key: "slave_2",
            name: "Living Room",
            days_until_filter_change: 150,
            check_recommended: true,
            check_acknowledged: false,
            heating_season_hint: true,
            check_entity_id: "binary_sensor.living_check",
            last_change_entity_id: "sensor.living_last_change",
          }),
          makeFilter({
            unit_key: "slave_3",
            name: "Bath",
            days_until_filter_change: 240,
            check_recommended: false,
            check_acknowledged: true,
            heating_season_hint: false,
            last_changed_at: "2026-06-15T10:00:00+00:00",
            last_change_entity_id: "sensor.bath_last_change",
          }),
          makeFilter({
            unit_key: "slave_4",
            name: "Office",
            days_until_filter_change: 220,
            last_changed_at: "2026-05-01T10:00:00+00:00",
            last_change_entity_id: null,
          }),
        ],
      }),
    );

    const callWS = mockCallWS(async (msg) => {
      wsCalls.push({ ...msg });
      if (msg.type === WS_ACK_CHECK_TYPE) {
        if (failAck) throw new Error("Store unavailable");
        return ackDeferred.promise;
      }
      return {};
    });

    const card = mountCard<MeltemFilterMaintenanceCard>(CARD_TAG, { show_header: true });
    const toasts = captureEvents<{ message: string }>(card, "hass-notification");
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");

    card.hass = { ...hass, callWS };

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".fm-check-banner")).not.toBeNull();
    });

    // Header badge uses calm info tone + calendar-check icon when check_recommended > 0 and none due/soon.
    expect(card.shadowRoot?.querySelector(".mv-icon-badge.is-info")).not.toBeNull();
    const headerChip = card.shadowRoot?.querySelector(".mv-card-header .mv-chip.is-info");
    expect(headerChip?.textContent).toContain("1 check recommended");
    expect(headerChip?.querySelector("ha-icon")?.getAttribute("icon")).toBe(
      "mdi:calendar-check-outline",
    );

    // One shared check banner above .fm-filter-list shows default 182-day label and <mv-tooltip> with details.
    const banners = card.shadowRoot!.querySelectorAll(".fm-check-banner");
    expect(banners).toHaveLength(1);
    const banner = banners[0]!;
    expect(banner.nextElementSibling?.classList.contains("fm-filter-list")).toBe(true);
    expect(banner.querySelector(".fm-check-banner-label")?.textContent?.trim()).toBe(
      "Half-year check recommended",
    );
    const tip = banner.querySelector<HTMLElement & { text?: string; label?: string }>(
      "mv-tooltip",
    )!;
    expect(tip).not.toBeNull();
    expect(tip.text).toContain("DIN 1946-6");
    expect(tip.label).toBe("Filter check details");

    // Admin acknowledge button sits inline in affected unit's .fm-meta-actions with unit-scoped aria-label.
    const rows = Array.from(card.shadowRoot!.querySelectorAll<HTMLElement>(".fm-filter-row"));
    const inlineAckBtn = rows[0].querySelector<HTMLButtonElement>(".fm-meta-actions .fm-ack-btn")!;
    expect(inlineAckBtn).not.toBeNull();
    expect(inlineAckBtn.textContent?.trim()).toBe("Mark checked");
    expect(inlineAckBtn.getAttribute("aria-label")).toBe("Mark filter checked for Living Room");

    // Heating-season inline tip renders on non-due row.
    const seasonTip = card.shadowRoot!.querySelector(".fm-season-tip")!;
    expect(seasonTip.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:weather-sunset");
    expect(seasonTip.textContent).toContain("heating season");

    // Second row shows clickable last-changed date (no detected badge) and compact Checked is-ok pill in .fm-meta-actions.
    const lastChangeBtn = rows[1].querySelector<HTMLButtonElement>(".fm-meta-link")!;
    expect(lastChangeBtn.textContent?.trim()).toContain("Changed:");
    expect(lastChangeBtn.textContent).not.toContain("detected");
    lastChangeBtn.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["sensor.bath_last_change"]);
    const checkedPill = rows[1].querySelector(".fm-meta-actions .fm-checked-pill")!;
    expect(checkedPill.classList.contains("mv-chip")).toBe(true);
    expect(checkedPill.classList.contains("is-ok")).toBe(true);
    expect(checkedPill.textContent?.trim()).toBe("Checked");

    // Third row shows static last-changed date when last_change_entity_id is null.
    expect(rows[2].querySelector(".fm-meta-static")?.textContent).toContain("Changed:");

    // Custom check threshold updates both banner label and tooltip text; multiple affected units still share ONE banner.
    push(
      makePayload({
        can_manage: true,
        entry_id: "entry_main",
        check_threshold_days: 120,
        filters: [
          makeFilter({
            unit_key: "slave_2",
            name: "Living Room",
            days_until_filter_change: 110,
            check_recommended: true,
            check_acknowledged: false,
            heating_season_hint: true,
          }),
          makeFilter({
            unit_key: "slave_3",
            name: "   ",
            days_until_filter_change: 115,
            check_recommended: true,
            check_acknowledged: false,
          }),
        ],
      }),
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".fm-check-banner-label")?.textContent?.trim()).toBe(
        "Filter check recommended (≤ 120 d)",
      );
    });
    expect(card.shadowRoot?.querySelectorAll(".fm-check-banner")).toHaveLength(1);
    expect(card.shadowRoot?.querySelectorAll(".fm-ack-btn")).toHaveLength(2);
    // Blank unit name falls back to button text for aria-label.
    const blankNameAckBtn = card.shadowRoot!.querySelectorAll<HTMLButtonElement>(".fm-ack-btn")[1]!;
    expect(blankNameAckBtn.getAttribute("aria-label")).toBe("Mark checked");
    const customTip = card.shadowRoot!.querySelector<HTMLElement & { text?: string }>(
      ".fm-check-banner mv-tooltip",
    )!;
    expect(customTip.text).toContain("120 days");

    // Push single affected unit before testing ack flow so banner disappears once that unit is acked.
    push(
      makePayload({
        can_manage: true,
        entry_id: "entry_main",
        check_threshold_days: 120,
        filters: [
          makeFilter({
            unit_key: "slave_2",
            name: "Living Room",
            days_until_filter_change: 110,
            check_recommended: true,
            check_acknowledged: false,
            heating_season_hint: true,
          }),
        ],
      }),
    );
    await card.updateComplete;

    // Failure during acknowledge shows BOTH error toast AND per-row dismissible inline alert.
    failAck = true;
    card.shadowRoot!.querySelector<HTMLButtonElement>(".fm-ack-btn")!.click();
    const rowError = card.shadowRoot!.querySelector('.fm-row-error[role="alert"]')!;
    await vi.waitFor(() => {
      expect(rowError.classList.contains("is-empty")).toBe(false);
      expect(rowError.textContent).toContain("Could not mark filter as checked: Store unavailable");
      expect(
        toasts.events.some(
          (e) => e.message === "Could not mark filter as checked: Store unavailable",
        ),
      ).toBe(true);
    });
    rowError.querySelector<HTMLButtonElement>(".mv-retry-btn")?.click();
    await vi.waitFor(() => {
      expect(rowError.classList.contains("is-empty")).toBe(true);
    });

    // Successful acknowledge disables button, sends WS command, optimistically hides banner + shows Checked pill + updates header to All OK.
    failAck = false;
    const ackBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(".fm-ack-btn")!;
    ackBtn.click();
    await vi.waitFor(() => {
      expect(ackBtn.disabled).toBe(true);
      expect(ackBtn.getAttribute("aria-busy")).toBe("true");
      expect(ackBtn.textContent?.trim()).toBe("Saving…");
    });
    expect(wsCalls.filter((c) => c.type === WS_ACK_CHECK_TYPE).at(-1)).toEqual({
      type: WS_ACK_CHECK_TYPE,
      unit: "slave_2",
      entry_id: "entry_main",
      language: "en",
    });

    ackDeferred.resolve({ acknowledged: true });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".fm-check-banner")).toBeNull();
      expect(card.shadowRoot?.querySelector(".fm-ack-btn")).toBeNull();
      expect(card.shadowRoot?.querySelector(".fm-checked-pill")?.textContent?.trim()).toBe(
        "Checked",
      );
      expect(
        card.shadowRoot?.querySelector(".mv-card-header .mv-chip.is-ok")?.textContent,
      ).toContain("All OK");
      expect(toasts.events.some((e) => e.message === "Filter check marked for Living Room")).toBe(
        true,
      );
      expect(
        card.shadowRoot?.querySelector('.mv-sr-only[role="status"]')?.textContent?.trim(),
      ).toBe("Filter check marked for Living Room");
    });

    // Fresh WS payload confirming check_acknowledged=true reconciles optimistic state cleanly.
    push(
      makePayload({
        can_manage: true,
        entry_id: "entry_main",
        check_threshold_days: 120,
        filters: [
          makeFilter({
            unit_key: "slave_2",
            name: "Living Room",
            days_until_filter_change: 110,
            check_recommended: false,
            check_acknowledged: true,
          }),
        ],
      }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".fm-check-banner")).toBeNull();
    expect(card.shadowRoot?.querySelector(".fm-checked-pill")).not.toBeNull();

    card.remove();

    // Non-admin user sees one shared banner + compact inline Check due pill (without ack button),
    // and due units suppress both check pill and heating tip.
    const residentCard = mountCard<MeltemFilterMaintenanceCard>(
      CARD_TAG,
      { show_header: true },
      makeMockHass({
        callWS: mockCallWS(async () =>
          makePayload({
            can_manage: false,
            check_threshold_days: null,
            filters: [
              makeFilter({
                unit_key: "slave_2",
                name: "Living Room",
                days_until_filter_change: 150,
                check_recommended: true,
                heating_season_hint: true,
              }),
              makeFilter({
                unit_key: "slave_3",
                name: "Bath",
                filter_change_due: true,
                days_until_filter_change: 0,
                check_recommended: true,
                heating_season_hint: true,
              }),
            ],
          }),
        ),
      }),
    );
    await vi.waitFor(() => {
      expect(residentCard.shadowRoot?.querySelectorAll(".fm-filter-row")).toHaveLength(2);
    });
    expect(residentCard.shadowRoot?.querySelectorAll(".fm-check-banner")).toHaveLength(1);
    const checkPills = residentCard.shadowRoot!.querySelectorAll(".fm-check-pill");
    expect(checkPills).toHaveLength(1);
    expect(checkPills[0].classList.contains("mv-chip")).toBe(true);
    expect(checkPills[0].classList.contains("is-compact")).toBe(true);
    expect(checkPills[0].classList.contains("is-info")).toBe(true);
    expect(checkPills[0].textContent?.trim()).toBe("Check due");
    expect(residentCard.shadowRoot?.querySelectorAll(".fm-season-tip")).toHaveLength(1);
    expect(residentCard.shadowRoot?.querySelector(".fm-ack-btn")).toBeNull();
  });

  it("shows inline history toggle only for >= 2 entries, places panel directly under meta row, and preserves keyed open state across WS re-sorting", async () => {
    const unitA = makeFilter({
      unit_key: "slave_2",
      name: "Living Room",
      days_until_filter_change: 150,
      check_recommended: true,
      heating_season_hint: true,
      last_changed_at: "2026-06-15T10:00:00+00:00",
      history: [
        makeHistory({
          changed_at: "2026-06-15T10:00:00+00:00",
          previous_remaining_days: 15,
          new_remaining_days: 365,
        }),
        makeHistory({
          changed_at: "2025-06-10T09:00:00+00:00",
          previous_remaining_days: null,
          new_remaining_days: 365,
        }),
      ],
    });
    const unitB = makeFilter({
      unit_key: "slave_3",
      name: "Office",
      days_until_filter_change: 80,
      last_changed_at: "2026-09-01T10:00:00+00:00",
      history: [makeHistory()],
    });
    const unitC = makeFilter({
      unit_key: "slave_4",
      name: "Bedroom",
      days_until_filter_change: 260,
      history: [],
    });

    const { hass, push } = makeSubHass(
      makePayload({
        language: "en",
        filters: [unitA, unitB, unitC],
      }),
    );

    const card = mountCard<MeltemFilterMaintenanceCard>(CARD_TAG, { show_header: true }, hass);
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll(".fm-filter-row")).toHaveLength(3);
    });

    // Only unitA (2 entries) renders a history toggle; unitB (1 entry) and unitC (0 entries) render none.
    const rows = Array.from(card.shadowRoot!.querySelectorAll<HTMLElement>(".fm-filter-row"));
    const toggleA = rows[0].querySelector<HTMLButtonElement>(".fm-history-toggle")!;
    expect(toggleA).not.toBeNull();
    expect(toggleA.textContent?.trim()).toBe("History (2)");
    expect(toggleA.getAttribute("aria-expanded")).toBe("false");
    expect(rows[1].querySelector(".fm-history-toggle")).toBeNull();
    expect(rows[2].querySelector(".fm-history-toggle")).toBeNull();
    expect(rows[0].querySelector(".fm-history-panel")).toBeNull();

    // Open unitA's inline history panel.
    toggleA.click();
    await card.updateComplete;
    expect(toggleA.getAttribute("aria-expanded")).toBe("true");
    const panelId = toggleA.getAttribute("aria-controls")!;
    const panel = rows[0].querySelector<HTMLElement>(`#${panelId}`)!;
    expect(panel).not.toBeNull();
    expect(panel.querySelector(".fm-history-heading")?.textContent?.trim()).toBe(
      "Detected filter changes",
    );
    const items = Array.from(panel.querySelectorAll(".fm-history-item"));
    expect(items).toHaveLength(2);
    expect(items[0].querySelector(".fm-history-jump")?.textContent?.trim()).toBe("15 → 365 d left");
    // Missing previous_remaining_days omits jump cleanly.
    expect(items[1].querySelector(".fm-history-jump")).toBeNull();

    // Critical DOM order: .fm-history-panel sits immediately after .fm-meta-row and BEFORE .fm-season-tip.
    const rowChildren = Array.from(rows[0].children).map((el) => el.className);
    const metaIdx = rowChildren.findIndex((c) => c.includes("fm-meta-row"));
    const histIdx = rowChildren.findIndex((c) => c.includes("fm-history-panel"));
    const tipIdx = rowChildren.findIndex((c) => c.includes("fm-season-tip"));
    expect(histIdx).toBe(metaIdx + 1);
    expect(tipIdx).toBeGreaterThan(histIdx);

    // Live WS re-sorting moves unitA from index 0 to index 2: its open history panel stays attached to unitA!
    push(
      makePayload({
        language: "en",
        filters: [unitB, unitC, unitA],
      }),
    );
    await vi.waitFor(() => {
      const reorderedRows = Array.from(
        card.shadowRoot!.querySelectorAll<HTMLElement>(".fm-filter-row"),
      );
      expect(reorderedRows[0].textContent).toContain("Office");
      expect(reorderedRows[2].textContent).toContain("Living Room");
      expect(reorderedRows[0].querySelector(".fm-history-panel")).toBeNull();
      expect(reorderedRows[2].querySelector(".fm-history-panel")).not.toBeNull();
      expect(
        reorderedRows[2].querySelector(".fm-history-toggle")?.getAttribute("aria-expanded"),
      ).toBe("true");
    });

    // Clicking toggle closes unitA's history cleanly.
    card.shadowRoot!.querySelector<HTMLButtonElement>(".fm-history-toggle")!.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".fm-history-panel")).toBeNull();

    // Re-open, then push payload where unitA drops to 1 history entry -> stale open key is pruned.
    card.shadowRoot!.querySelector<HTMLButtonElement>(".fm-history-toggle")!.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".fm-history-panel")).not.toBeNull();
    push(
      makePayload({
        language: "en",
        filters: [{ ...unitA, history: [makeHistory()] }],
      }),
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".fm-history-toggle")).toBeNull();
      expect(card.shadowRoot?.querySelector(".fm-history-panel")).toBeNull();
    });
  });

  it("renders Meltem filters & shop reference guide with section divider, series tabs, strict URL validation, and clearly labeled end-disc badges", async () => {
    const guideII = makeGuide();
    const guideS = makeGuide({
      series: "m_wrg_s",
      series_label: "M-WRG-S / -K",
      recommended_kit_articles: "200095",
      shop_url: "https://shop.meltem.com/m-wrg-ersatzfilter",
      heat_exchanger_vacuum_allowed: false,
      flaps_block_when_powered: true,
      legacy_soiling_monitor_possible: true,
      filters: [
        makeRefItem({
          article_number: "200095",
          filter_type: "M-WRG-F",
          position: "both",
          filter_class: "ISO Coarse 60% (G4)",
          standard: true,
          end_disc_color: null,
          note_key: "s_standard_both",
          shop_url: "https://shop.meltem.com/search?q=200095",
        }),
        makeRefItem({
          article_number: "200097",
          filter_type: "M-WRG-F7",
          position: "outdoor",
          filter_class: "ISO ePM1 60% (F7)",
          standard: false,
          end_disc_color: null,
          note_key: "s_outdoor_allergy",
          shop_url: "https://evil.example/phish",
        }),
        makeRefItem({
          article_number: "200096",
          filter_type: "M-WRG-FK",
          position: "outdoor",
          filter_class: "ISO Coarse 60% (G4)",
          standard: false,
          end_disc_color: null,
          note_key: "s_outdoor_carbon",
          shop_url: "https://shop.meltem.com/search?q=200096",
        }),
      ],
    });

    const { hass, push } = makeSubHass(makePayload({ reference_guides: [guideII] }));
    const card = mountCard<MeltemFilterMaintenanceCard>(CARD_TAG, { show_header: true }, hass);

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".fm-guide-wrap .fm-guide-trigger")).not.toBeNull();
    });

    const trigger = card.shadowRoot!.querySelector<HTMLButtonElement>("button.fm-guide-trigger")!;
    const dialog = card.shadowRoot!.querySelector<HTMLDialogElement>("dialog.fm-guide-dialog")!;
    expect(dialog.open).toBe(false);
    expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.querySelector("h1, h2, h3, h4")).toBeNull();
    expect(trigger.querySelector(".fm-guide-icon")?.getAttribute("aria-hidden")).toBe("true");
    expect(card.shadowRoot?.querySelector(".fm-guide-body")).toBeNull();

    trigger.click();
    await card.updateComplete;
    expect(dialog.open).toBe(true);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");

    // Single series: no tablist, shows series heading, validated series shop link with opens_in_new_tab, Standard-Set bar, clickable article links, and labeled end-disc badges.
    const bodyII = dialog.querySelector(".fm-guide-body")!;
    expect(bodyII.querySelector('[role="tablist"]')).toBeNull();
    expect(bodyII.textContent).toContain("Permitted Meltem filters (M-WRG-II)");
    const shopLinkII = bodyII.querySelector<HTMLAnchorElement>(".fm-shop-link")!;
    expect(shopLinkII.getAttribute("href")).toBe("https://shop.meltem.com/m-wrg-ii-ersatzfilter");
    expect(shopLinkII.getAttribute("target")).toBe("_blank");
    expect(shopLinkII.getAttribute("rel")).toBe("noopener noreferrer");
    expect(shopLinkII.querySelector(".mv-sr-only")?.textContent).toContain("opens in a new tab");

    expect(bodyII.querySelector(".fm-guide-kit-text")?.textContent).toContain(
      "Standard kit: 200335 + 200267",
    );
    expect(bodyII.querySelector(".fm-guide-shop-hint")?.textContent).toContain(
      "Click article number to search shop",
    );
    const articleLinksII = Array.from(
      bodyII.querySelectorAll<HTMLAnchorElement>(".fm-article-link"),
    );
    expect(articleLinksII).toHaveLength(3);
    expect(articleLinksII[0].getAttribute("href")).toBe("https://shop.meltem.com/search?q=200335");
    expect(articleLinksII[0].getAttribute("aria-label")).toContain(
      "Search article 200335 in Meltem shop",
    );

    expect(bodyII.querySelector(".fm-disc-dot.is-turquoise")).not.toBeNull();
    expect(bodyII.querySelector(".fm-disc-dot.is-yellow")).not.toBeNull();
    const discBadges = Array.from(bodyII.querySelectorAll(".fm-disc-badge")).map((el) =>
      el.textContent?.trim(),
    );
    expect(discBadges).toEqual(["End disc: turquoise", "End disc: turquoise", "End disc: yellow"]);
    expect(bodyII.textContent).toContain("gently vacuum the heat exchanger");
    expect(bodyII.textContent).not.toContain("flaps block");
    expect(bodyII.textContent).not.toContain("05/2017");

    // Multi-series: shows segmented tablist, renders ONLY the active series, supports click and keyboard navigation.
    push(makePayload({ reference_guides: [guideII, guideS] }));
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll('[role="tab"]')).toHaveLength(2);
    });
    const tablist = card.shadowRoot!.querySelector<HTMLElement>('[role="tablist"]')!;
    expect(tablist.getAttribute("aria-label")).toBe("Installed Meltem unit series");
    const tabs = Array.from(tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
    expect(tabs[1].getAttribute("aria-selected")).toBe("false");
    expect(card.shadowRoot?.querySelector(".fm-guide-panel")?.textContent).toContain("200335");
    expect(card.shadowRoot?.querySelector(".fm-guide-panel")?.textContent).not.toContain("200095");

    // Switch via keyboard ArrowRight -> selects M-WRG-S / -K.
    tablist.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    await vi.waitFor(() => {
      expect(tabs[1].getAttribute("aria-selected")).toBe("true");
      expect(card.shadowRoot?.querySelector(".fm-guide-panel")?.textContent).toContain("200095");
      expect(card.shadowRoot?.querySelector(".fm-guide-panel")?.textContent).not.toContain(
        "200335",
      );
    });
    const panelS = card.shadowRoot!.querySelector(".fm-guide-panel")!;
    expect(panelS.textContent).toContain("open flaps block cartridge removal");
    expect(panelS.textContent).toContain("Do not vacuum the M-WRG-S heat exchanger");
    expect(panelS.textContent).toContain("05/2017");
    // Unsafe non-Meltem article URL ("https://evil.example/phish") falls back to plain <code> without <a>!
    expect(panelS.querySelectorAll("a.fm-article-link")).toHaveLength(2);
    expect(panelS.querySelector("code.fm-article-code")?.textContent?.trim()).toBe("200097");

    // Keyboard Home / End / ArrowLeft navigation works cleanly.
    tablist.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
    await card.updateComplete;
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
    tablist.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    await card.updateComplete;
    expect(tabs[1].getAttribute("aria-selected")).toBe("true");
    tablist.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowLeft", bubbles: true }));
    await card.updateComplete;
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");

    // Click tab 1 to select M-WRG-S, then push payload dropping M-WRG-S -> gracefully resets to remaining M-WRG-II.
    tabs[1].click();
    await card.updateComplete;
    expect(tabs[1].getAttribute("aria-selected")).toBe("true");

    push(
      makePayload({
        language: "de",
        reference_guides: [
          makeGuide({
            shop_url: "javascript:alert(1)",
            recommended_kit_articles: "   ",
            filters: [makeRefItem({ shop_url: "http://shop.meltem.com/insecure" })],
          }),
        ],
      }),
    );
    card.setConfig({ show_header: true, language: "de" });
    await vi.waitFor(() => {
      const body = card.shadowRoot?.querySelector(".fm-guide-body");
      expect(body?.querySelector(".fm-shop-link")).toBeNull();
      expect(body?.querySelector(".fm-guide-kit-bar")).toBeNull();
      expect(body?.querySelector("a.fm-article-link")).toBeNull();
      expect(body?.querySelector("code.fm-article-code")?.textContent?.trim()).toBe("200335");
      expect(body?.querySelector(".fm-disc-badge")?.textContent?.trim()).toBe("Endscheibe: türkis");
    });

    // Empty reference_guides omits the footer disclosure cleanly.
    push(makePayload({ reference_guides: [] }));
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".fm-guide-wrap")).toBeNull();
    });
  });

  it("handles fallback ack refresh, missing callWS, row-error pruning, and disconnect mid-flight", async () => {
    const wsCalls: Array<Record<string, unknown>> = [];
    let refreshCount = 0;
    const payload = makePayload({
      can_manage: true,
      entry_id: "entry_1",
      filters: [
        makeFilter({
          unit_key: "slave_2",
          name: "Living Room",
          days_until_filter_change: 150,
          check_recommended: true,
          check_entity_id: "binary_sensor.living_check",
        }),
      ],
    });
    const fallbackHass = makeMockHass({
      states: { "binary_sensor.living_check": { state: "on" } },
      callWS: async (msg) => {
        if (msg.type === WS_FILTER_TYPE) {
          refreshCount += 1;
          return payload;
        }
        wsCalls.push(msg);
        return { ok: true };
      },
    });

    const card = mountCard<MeltemFilterMaintenanceCard>(
      CARD_TAG,
      { show_header: true },
      fallbackHass,
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".fm-ack-btn")).not.toBeNull();
    });

    // Missing callWS reports localized error in per-row alert live region.
    card.hass = { states: {}, language: "en" } as unknown as typeof fallbackHass;
    await card.updateComplete;
    card.shadowRoot!.querySelector<HTMLButtonElement>(".fm-ack-btn")!.click();
    const rowError = card.shadowRoot!.querySelector('.fm-row-error[role="alert"]')!;
    await vi.waitFor(() => {
      expect(rowError.textContent).toContain("Could not mark filter as checked: Unavailable");
    });

    // Restoring fallback hass and clicking ack triggers WS call + fallback widget refresh.
    card.hass = fallbackHass;
    await card.updateComplete;
    const refreshesBefore = refreshCount;
    card.shadowRoot!.querySelector<HTMLButtonElement>(".fm-ack-btn")!.click();
    await vi.waitFor(() => {
      expect(wsCalls.some((m) => m.type === WS_ACK_CHECK_TYPE)).toBe(true);
      expect(refreshCount).toBeGreaterThan(refreshesBefore);
    });

    // Disconnecting mid-flight ignores late resolution/rejection cleanly.
    const pendingAck = createDeferred<unknown>();
    const card2 = mountCard<MeltemFilterMaintenanceCard>(
      CARD_TAG,
      { show_header: true },
      makeMockHass({
        callWS: (msg) => {
          if (msg.type === WS_ACK_CHECK_TYPE) return pendingAck.promise;
          return Promise.resolve(payload);
        },
      }),
    );
    await vi.waitFor(() => {
      expect(card2.shadowRoot?.querySelector(".fm-ack-btn")).not.toBeNull();
    });
    card2.shadowRoot!.querySelector<HTMLButtonElement>(".fm-ack-btn")!.click();
    card2.remove();
    pendingAck.reject(new Error("late failure"));
    await Promise.resolve();
    await Promise.resolve();
  });

  it("renders card header with h2 and calm empty state when gateway has zero configured units (found=true, filters=[])", async () => {
    const emptyUnitsHass = makeMockHass({
      callWS: async () => makePayload({ found: true, filters: [] }),
    });
    const card = mountCard<MeltemFilterMaintenanceCard>(
      CARD_TAG,
      { show_header: true },
      emptyUnitsHass,
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });
    expect(card.shadowRoot?.querySelector("ha-card")?.classList.contains("is-chrome-state")).toBe(
      false,
    );
    expect(
      card.shadowRoot?.querySelector(".mv-card-header h2.mv-card-title")?.textContent?.trim(),
    ).toBe("Filter maintenance");
    expect(card.shadowRoot?.querySelector(".mv-empty-state")?.getAttribute("role")).toBe("status");
    expect(card.shadowRoot?.querySelector(".mv-empty-state ha-icon")?.getAttribute("icon")).toBe(
      "mdi:air-filter",
    );

    // show_header: false suppresses the header while keeping the empty state.
    card.setConfig({ show_header: false });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
  });

  it("shows calm Gateway offline header chip and em-dash rows during gateway disconnect while keeping Unavailable for single offline unit", async () => {
    const { hass, push } = makeSubHass(
      makePayload({
        gateway_connected: false,
        filters: [
          makeFilter({
            unit_key: "slave_2",
            name: "Living Room",
            available: false,
            filter_change_due: null,
            days_until_filter_change: null,
            days_entity_id: null,
            filter_entity_id: null,
          }),
          makeFilter({
            unit_key: "slave_3",
            name: "Bath",
            available: false,
            filter_change_due: null,
            days_until_filter_change: null,
          }),
        ],
      }),
    );
    const card = mountCard<MeltemFilterMaintenanceCard>(CARD_TAG, { show_header: true }, hass);
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".fm-filter-row")).not.toBeNull();
    });

    const root = card.shadowRoot!;
    const headerChip = root.querySelector(".mv-card-header .mv-chip");
    expect(headerChip?.textContent).toContain("Gateway offline");
    expect(headerChip?.classList.contains("is-error")).toBe(false);
    expect(headerChip?.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:lan-disconnect");
    const statusCells = Array.from(root.querySelectorAll(".fm-filter-status"));
    expect(statusCells).toHaveLength(2);
    expect(statusCells[0].querySelector('[aria-hidden="true"]')?.textContent).toBe("—");
    expect(statusCells[0].querySelector(".mv-sr-only")?.textContent).toBe("Gateway offline");
    expect(statusCells[1].getAttribute("aria-label")).toContain("Gateway offline");

    // When gateway is connected, an unavailable unit keeps Unavailable text.
    push(
      makePayload({
        gateway_connected: true,
        filters: [
          makeFilter({
            unit_key: "slave_2",
            name: "Living Room",
            available: false,
            filter_change_due: null,
            days_until_filter_change: null,
          }),
        ],
      }),
    );
    await card.updateComplete;
    expect(root.querySelector(".mv-card-header .mv-chip")?.textContent).toContain("Unavailable");
    expect(root.querySelector(".fm-filter-status")?.textContent).toContain("Unavailable");
    expect(root.querySelector(".fm-offline-alert")?.classList.contains("is-empty")).toBe(true);

    // Headerless single-unit all-unavailable shows inline Unavailable alert.
    card.setConfig({ show_header: false });
    await card.updateComplete;
    const fmAlert = root.querySelector(".fm-offline-alert.mv-alert-stack");
    expect(fmAlert?.getAttribute("role")).toBe("status");
    expect(fmAlert?.getAttribute("aria-live")).toBe("polite");
    expect(fmAlert?.classList.contains("is-empty")).toBe(false);
    expect(fmAlert?.querySelector(".mv-alert-row")?.textContent).toContain("Unavailable");

    // Split-brain payload (gateway_connected=false while units still report available=true with ok/unknown days):
    // header immediately shows Gateway offline with calm off badge, unknown row renders "—", and headerless shows Gateway offline.
    push(
      makePayload({
        gateway_connected: false,
        filters: [
          makeFilter({
            unit_key: "slave_2",
            name: "Living Room",
            available: true,
            filter_change_due: false,
            days_until_filter_change: 180,
          }),
          makeFilter({
            unit_key: "slave_3",
            name: "Bath",
            available: true,
            filter_change_due: null,
            days_until_filter_change: null,
            days_entity_id: null,
            filter_entity_id: null,
          }),
        ],
      }),
    );
    await card.updateComplete;
    expect(fmAlert?.querySelector(".mv-alert-row")?.textContent).toContain("Gateway offline");
    const splitStatuses = Array.from(root.querySelectorAll(".fm-filter-status"));
    expect(splitStatuses[1]?.querySelector('[aria-hidden="true"]')?.textContent).toBe("—");
    expect(splitStatuses[1]?.querySelector(".mv-sr-only")?.textContent).toBe("Gateway offline");

    card.setConfig({ show_header: true });
    await card.updateComplete;
    expect(root.querySelector(".mv-icon-badge.is-off")).not.toBeNull();
    expect(root.querySelector(".mv-card-header .mv-chip")?.textContent).toContain(
      "Gateway offline",
    );
    expect(root.querySelector(".fm-offline-alert")?.classList.contains("is-empty")).toBe(true);
  });

  it("renders calm Initializing header, muted row status, and info headerless alert during startup while prioritizing gateway disconnect", async () => {
    const { hass, push } = makeSubHass(
      makePayload({
        gateway_connected: true,
        initializing: true,
        filters: [
          makeFilter({
            unit_key: "slave_2",
            name: "Living Room",
            available: false,
            initializing: true,
            filter_change_due: null,
            days_until_filter_change: null,
          }),
          makeFilter({
            unit_key: "slave_3",
            name: "Bath",
            available: false,
            initializing: true,
            filter_change_due: null,
            days_until_filter_change: null,
            days_entity_id: null,
            filter_entity_id: null,
          }),
        ],
      }),
    );
    const card = mountCard<MeltemFilterMaintenanceCard>(CARD_TAG, { show_header: true }, hass);
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".fm-filter-row")).not.toBeNull();
    });

    const root = card.shadowRoot!;
    expect(root.querySelector(".mv-icon-badge.is-off")).not.toBeNull();
    const headerChip = root.querySelector(".mv-card-header .mv-chip");
    expect(headerChip?.textContent).toContain("Initializing…");
    expect(headerChip?.classList.contains("is-error")).toBe(false);
    expect(headerChip?.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:progress-clock");

    const statuses = Array.from(root.querySelectorAll(".fm-filter-status"));
    expect(statuses).toHaveLength(2);
    for (const status of statuses) {
      expect(status.getAttribute("data-urgency")).toBe("initializing");
      expect(status.textContent).toContain("Initializing…");
    }

    // Headerless fallback renders calm info alert instead of warning Unavailable.
    card.setConfig({ show_header: false });
    await card.updateComplete;
    const fmAlert = root.querySelector(".fm-offline-alert .mv-alert-row.sev-info");
    expect(fmAlert).not.toBeNull();
    expect(fmAlert?.textContent).toContain("Initializing…");
    expect(fmAlert?.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:progress-clock");

    // Gateway disconnect takes priority over initializing.
    card.setConfig({ show_header: true });
    push(
      makePayload({
        gateway_connected: false,
        initializing: true,
        filters: [
          makeFilter({
            unit_key: "slave_2",
            name: "Living Room",
            available: false,
            initializing: true,
            filter_change_due: null,
            days_until_filter_change: null,
          }),
        ],
      }),
    );
    await card.updateComplete;
    expect(root.querySelector(".mv-card-header .mv-chip")?.textContent).toContain(
      "Gateway offline",
    );

    // Available unit whose filter group is still warming stays calmly "Initializing…".
    push(
      makePayload({
        gateway_connected: true,
        initializing: true,
        filters: [
          makeFilter({
            unit_key: "slave_2",
            name: "Living Room",
            available: true,
            initializing: true,
            filter_change_due: null,
            days_until_filter_change: null,
          }),
        ],
      }),
    );
    await card.updateComplete;
    expect(root.querySelector(".mv-icon-badge.is-off")).not.toBeNull();
    expect(root.querySelector(".mv-card-header .mv-chip")?.textContent).toContain("Initializing…");
    const warmingStatus = root.querySelector(".fm-filter-status");
    expect(warmingStatus?.getAttribute("data-urgency")).toBe("initializing");
    expect(warmingStatus?.textContent).toContain("Initializing…");
  });

  it("persists guide disclosure state in localStorage across remounts and resets selected guide series when removed", async () => {
    window.localStorage.clear();
    const { hass, push } = makeSubHass(
      makePayload({
        filters: [
          makeFilter({ unit_key: "slave_2", name: "Living Room" }),
          makeFilter({ unit_key: "slave_3", name: "Bath" }),
        ],
        reference_guides: [
          makeGuide(),
          makeGuide({
            series: "m_wrg_s",
            series_label: "M-WRG-S / -K",
            shop_url: "https://shop.meltem.com/m-wrg-ersatzfilter",
            recommended_kit_articles: "200095",
          }),
        ],
      }),
    );

    const card1 = mountCard<MeltemFilterMaintenanceCard>(CARD_TAG, { show_header: true }, hass);
    await vi.waitFor(() => {
      expect(card1.shadowRoot?.querySelector("button.fm-guide-trigger")).not.toBeNull();
    });

    const trigger1 = card1.shadowRoot!.querySelector<HTMLButtonElement>("button.fm-guide-trigger")!;
    const dialog1 = card1.shadowRoot!.querySelector<HTMLDialogElement>("dialog.fm-guide-dialog")!;
    expect(dialog1.open).toBe(false);

    // Open dialog via trigger click.
    trigger1.click();
    await card1.updateComplete;
    expect(dialog1.open).toBe(true);

    // Select the second series tab, then push a payload without that series -> resets selection cleanly.
    const tabs = Array.from(
      card1.shadowRoot!.querySelectorAll<HTMLButtonElement>(".fm-guide-tabs [role='tab']"),
    );
    expect(tabs).toHaveLength(2);
    tabs[1].click();
    await card1.updateComplete;
    expect(tabs[1].getAttribute("aria-selected")).toBe("true");

    push(
      makePayload({
        filters: [makeFilter({ unit_key: "slave_2", name: "Living Room" })],
        reference_guides: [makeGuide()],
      }),
    );
    await card1.updateComplete;
    expect(card1.shadowRoot!.querySelector(".fm-guide-tabs")).toBeNull();

    // Clicking inside dialog surface keeps it open; close button & backdrop click close it cleanly.
    card1.shadowRoot!.querySelector<HTMLElement>(".fm-guide-dialog-surface")!.click();
    await card1.updateComplete;
    expect(dialog1.open).toBe(true);

    card1.shadowRoot!.querySelector<HTMLButtonElement>("button.fm-guide-dialog-close")!.click();
    await card1.updateComplete;
    expect(dialog1.open).toBe(false);

    trigger1.click();
    await card1.updateComplete;
    expect(dialog1.open).toBe(true);
    dialog1.click();
    await card1.updateComplete;
    expect(dialog1.open).toBe(false);

    // Reopen and remove card -> disconnectedCallback closes cleanly without throwing.
    trigger1.click();
    await card1.updateComplete;
    expect(dialog1.open).toBe(true);
    card1.remove();
    expect(dialog1.open).toBe(false);
  });

  it("supports bulk-acknowledging multiple check-recommended units with partial-failure recovery and displays 2× 200095 in the lazy guide", async () => {
    const wsCalls: Array<Record<string, unknown>> = [];
    let failUnitKey: string | null = null;

    const { hass, push } = makeSubHass(
      makePayload({
        can_manage: true,
        entry_id: "entry_bulk",
        filters: [
          makeFilter({
            unit_key: "slave_2",
            name: "Living Room",
            days_until_filter_change: 150,
            check_recommended: true,
          }),
          makeFilter({
            unit_key: "slave_3",
            name: "Bedroom",
            days_until_filter_change: 145,
            check_recommended: true,
          }),
          makeFilter({
            unit_key: "slave_4",
            name: "Bath",
            filter_change_due: true,
            days_until_filter_change: 0,
            check_recommended: true,
          }),
        ],
        reference_guides: [
          makeGuide({
            series: "m_wrg_s",
            series_label: "M-WRG-S / -K",
            recommended_kit_articles: "200095",
            shop_url: "https://shop.meltem.com/m-wrg-ersatzfilter",
          }),
        ],
      }),
    );

    const callWS = mockCallWS(async (msg) => {
      wsCalls.push({ ...msg });
      if (msg.type === WS_ACK_CHECK_TYPE && msg.unit === failUnitKey) {
        throw new Error("Modbus busy");
      }
      return { acknowledged: true };
    });

    const card = mountCard<MeltemFilterMaintenanceCard>(CARD_TAG, { show_header: true });
    const toasts = captureEvents<{ message: string }>(card, "hass-notification");
    card.hass = { ...hass, callWS };

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".fm-ack-all-btn")).not.toBeNull();
    });

    // Lazy guide modal body is absent while closed; opening renders accurate 2× 200095 pair for M-WRG-S.
    expect(card.shadowRoot?.querySelector(".fm-guide-body")).toBeNull();
    card.shadowRoot!.querySelector<HTMLButtonElement>(".fm-guide-trigger")!.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".fm-guide-kit-text")?.textContent).toContain(
      "Standard kit: 2× 200095",
    );
    card.shadowRoot!.querySelector<HTMLButtonElement>(".fm-guide-dialog-close")!.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".fm-guide-body")).toBeNull();

    // Bulk button counts only non-due check-recommended units (2, excluding due Bath).
    const bulkBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(".fm-ack-all-btn")!;
    expect(bulkBtn.textContent?.trim()).toBe("Mark all checked (2)");

    // Partial failure: slave_2 fails, slave_3 still completes cleanly.
    failUnitKey = "slave_2";
    bulkBtn.click();
    await vi.waitFor(() => {
      expect(wsCalls.filter((m) => m.type === WS_ACK_CHECK_TYPE)).toHaveLength(2);
    });
    await vi.waitFor(() => {
      expect(
        toasts.events.some((e) => e.message === "Marked 1 of 2 filter checks (1 failed)"),
      ).toBe(true);
    });
    // Only 1 remaining unacknowledged check unit -> bulk button hides cleanly.
    expect(card.shadowRoot?.querySelector(".fm-ack-all-btn")).toBeNull();
    expect(card.shadowRoot?.querySelectorAll(".fm-ack-btn")).toHaveLength(1);
    expect(card.shadowRoot?.querySelectorAll(".fm-checked-pill")).toHaveLength(1);

    // Non-admin never sees bulk-acknowledge button even with multiple check-recommended units.
    push(
      makePayload({
        can_manage: false,
        filters: [
          makeFilter({ unit_key: "slave_2", check_recommended: true }),
          makeFilter({ unit_key: "slave_3", check_recommended: true }),
        ],
      }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".fm-ack-all-btn")).toBeNull();

    // German bulk-acknowledge all-success path.
    wsCalls.length = 0;
    toasts.clear();
    failUnitKey = null;
    push(
      makePayload({
        language: "de",
        can_manage: true,
        entry_id: "entry_bulk",
        filters: [
          makeFilter({ unit_key: "slave_5", name: "Flur", check_recommended: true }),
          makeFilter({ unit_key: "slave_6", name: "Büro", check_recommended: true }),
        ],
      }),
    );
    card.setConfig({ show_header: true, language: "de" });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".fm-ack-all-btn")?.textContent?.trim()).toBe(
        "Alle bestätigen (2)",
      );
    });
    card.shadowRoot!.querySelector<HTMLButtonElement>(".fm-ack-all-btn")!.click();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".fm-check-banner")).toBeNull();
      expect(toasts.events.some((e) => e.message === "2 Filterprüfungen bestätigt")).toBe(true);
    });
    expect(wsCalls.filter((m) => m.type === WS_ACK_CHECK_TYPE).map((m) => m.unit)).toEqual([
      "slave_5",
      "slave_6",
    ]);
  });
});
