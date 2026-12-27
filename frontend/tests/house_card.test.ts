import { describe, expect, it, vi } from "vitest";

import { MeltemHouseControlCard } from "../src/cards/house/house-card.ts";
import type { MeltemTooltip } from "../src/components/tooltip.ts";
import { defineElementOnce } from "../src/registry.ts";
import {
  makeActiveCrossVentilation,
  makeAlertItem,
  makeHousePayload,
  makeHouseUnit,
} from "./helpers/fixtures.ts";
import {
  captureEvents,
  makeMockHass,
  makeSubHass,
  mockCallWS,
  mountCard,
  settle,
} from "./helpers/hass.ts";
import {
  CARD_TAG,
  makeHouseWithUnits,
  makeRichHousePayload,
  mountHouse,
  queryAll,
  queryEl,
  requireButton,
  requireEl,
  WS_HOUSE_TYPE,
} from "./helpers/house_card.ts";

const WS_HOUSE_SUB_TYPE = "meltem_ventilation/subscribe_house_overview";

defineElementOnce(CARD_TAG, MeltemHouseControlCard);

describe("<meltem-house-control-card> rendering & navigation", () => {
  it("renders loading skeleton, WS error with retry recovery, empty state, and card metadata", async () => {
    expect(MeltemHouseControlCard.getStubConfig()).toMatchObject({
      type: "custom:meltem-house-control-card",
      show_header: true,
    });
    expect(MeltemHouseControlCard.getConfigForm()).toHaveProperty("schema");

    const card = mountHouse({ show_header: true, room_navigation_enabled: true });
    expect(card.getCardSize()).toBe(3);
    expect(card.getGridOptions()).toMatchObject({ columns: "full", rows: "auto" });
    await card.updateComplete;
    expect(requireEl(card, ".mv-skeleton").getAttribute("aria-busy")).toBe("true");

    // Pre-load WS error -> clicking Retry recovers to live view.
    let shouldFail = true;
    const callWS = mockCallWS(async () => {
      if (shouldFail) throw new Error("ws fail");
      return makeHousePayload();
    });
    card.hass = makeMockHass({ callWS });
    await vi.waitFor(() => {
      expect(requireEl(card, ".mv-error-box").textContent).toContain("ws fail");
    });
    expect(callWS).toHaveBeenCalledWith({ type: WS_HOUSE_TYPE, language: "en" });

    shouldFail = false;
    requireButton(card, ".mv-error-box .mv-retry-btn").click();
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-house-kpis")).not.toBeNull();
    });
    expect(callWS).toHaveBeenCalledTimes(2);
    expect(requireEl(card, "ha-card").classList.contains("tone-green")).toBe(true);

    // Empty state when no units are configured.
    card.hass = makeSubHass(makeHousePayload({ found: false, configured_unit_count: 0 })).hass;
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-empty-state")).not.toBeNull();
    });
  });

  it("renders rich KPIs, balance fill, thermal chips, expandable alerts, and drill-downs", async () => {
    window.history.replaceState(null, "", "/meltem-ventilation/overview");
    const { hass, subscribeMessage } = makeSubHass(makeRichHousePayload());
    const card = mountHouse({ show_header: true, room_navigation_enabled: true }, hass);
    expect(card.hass).toBe(hass);

    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-cross-banner")).not.toBeNull();
    });
    expect(subscribeMessage).toHaveBeenCalledWith(expect.any(Function), {
      type: WS_HOUSE_SUB_TYPE,
      language: "en",
    });
    expect(requireEl(card, "ha-card").classList.contains("tone-red")).toBe(true);

    // Balance track is aria-hidden inside interactive button; center-anchored positive half is active.
    expect(requireEl(card, ".mv-balance-track").getAttribute("aria-hidden")).toBe("true");
    const posFill = requireEl(card, ".mv-balance-fill.dir-positive");
    const negFill = requireEl(card, ".mv-balance-fill.dir-negative");
    expect(posFill.getAttribute("style")).not.toBe("width: 0%;");
    expect(negFill.getAttribute("style")).toBe("width: 0%;");

    // Only 2 alerts visible initially; expand toggle flips aria-expanded and reveals all 3.
    expect(queryAll(card, ".mv-alert-row")).toHaveLength(2);
    const alertsToggle = requireButton(card, ".mv-house-alerts-toggle");
    expect(alertsToggle.getAttribute("aria-expanded")).toBe("false");
    alertsToggle.click();
    await card.updateComplete;
    expect(alertsToggle.getAttribute("aria-expanded")).toBe("true");
    expect(queryAll(card, ".mv-alert-row")).toHaveLength(3);

    // compact_alerts collapses active alerts into a single expandable summary bar and supports Show less.
    card.setConfig({
      show_header: true,
      room_navigation_enabled: true,
      compact_alerts: true,
    });
    alertsToggle.click(); // collapse back first
    await card.updateComplete;
    const summaryBtn = requireButton(card, ".mv-house-alerts-summary");
    expect(summaryBtn.getAttribute("aria-expanded")).toBe("false");
    expect(summaryBtn.classList.contains("sev-error")).toBe(true);
    expect(summaryBtn.textContent).toContain("3 active alerts · Bath offline");
    expect(queryAll(card, ".mv-alert-row")).toHaveLength(1);
    summaryBtn.click();
    await card.updateComplete;
    expect(queryAll(card, ".mv-alert-row")).toHaveLength(3);
    expect(requireButton(card, ".mv-house-alerts-toggle").textContent?.trim()).toBe("Show less");

    // Also test single-alert compact summary with warning and info severities + Show less collapse.
    const warnCard = mountCard<MeltemHouseControlCard>(
      CARD_TAG,
      { show_header: true, compact_alerts: true },
      makeSubHass(
        makeHousePayload({
          alerts: [
            {
              code: "unit_frost",
              severity: "warning",
              unit_key: "slave_2",
              title: "Living frost",
              detail: "Frost protection active.",
              entity_id: "binary_sensor.living_frost",
              navigation_path: null,
            },
          ],
        }),
      ).hass,
    );
    await settle(warnCard);
    const warnSummary = requireButton(warnCard, ".mv-house-alerts-summary");
    expect(warnSummary.classList.contains("sev-warning")).toBe(true);
    expect(warnSummary.textContent).toContain("1 active alert · Living frost");
    warnSummary.click();
    await warnCard.updateComplete;
    requireButton(warnCard, ".mv-house-alerts-toggle").click();
    await warnCard.updateComplete;
    expect(requireButton(warnCard, ".mv-house-alerts-summary")).not.toBeNull();

    const infoCard = mountCard<MeltemHouseControlCard>(
      CARD_TAG,
      { show_header: true, compact_alerts: true },
      makeSubHass(
        makeHousePayload({
          alerts: [
            {
              code: "info_note",
              severity: "info",
              unit_key: null,
              title: "Calibration active",
              detail: "Info detail.",
              entity_id: null,
              navigation_path: null,
            },
          ],
        }),
      ).hass,
    );
    await settle(infoCard);
    expect(requireButton(infoCard, ".mv-house-alerts-summary").classList.contains("sev-info")).toBe(
      true,
    );

    // Reset back to non-compact expanded mode for downstream assertions.
    card.setConfig({ show_header: true, room_navigation_enabled: true });
    await card.updateComplete;

    // Alert action buttons have unique accessible labels and appropriate icons (nav vs more-info).
    const alertBtns = queryAll<HTMLButtonElement>(card, ".mv-house-alert-action");
    expect(alertBtns).toHaveLength(3);
    expect(alertBtns[0].getAttribute("aria-label")).toBe("Open details — Bath offline");
    expect(alertBtns[0].querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:chevron-right");
    expect(alertBtns[1].getAttribute("aria-label")).toBe("Open details — Living frost");
    expect(alertBtns[1].querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:open-in-new");

    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    const nav = captureEvents<{ replace: boolean }>(window, "location-changed");

    for (const btn of queryAll<HTMLButtonElement>(
      card,
      ".mv-house-kpis button, .mv-card-header button, .mv-thermal-row button",
    )) {
      btn.click();
    }
    alertBtns[0].click();
    expect(window.location.pathname).toBe("/meltem-ventilation/room-slave-4");
    alertBtns[1].click();
    alertBtns[2].click();
    expect(window.location.pathname).toBe("/meltem-ventilation/room-slave-3");

    expect(nav.events).toHaveLength(2);
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(
      expect.arrayContaining([
        "sensor.meltem_hrv_w",
        "sensor.meltem_hrv_kwh",
        "sensor.meltem_loss_w",
        "sensor.meltem_loss_kwh",
        "sensor.meltem_total_supply",
        "sensor.meltem_total_extract",
        "sensor.meltem_total_delta",
        "sensor.living_outdoor_temp",
        "binary_sensor.meltem_gw_conn",
        "binary_sensor.living",
      ]),
    );
  });

  it("handles non-entity fallbacks, outdoor chip visibility, incomplete totals, and non-finite telemetry", async () => {
    const { hass, push } = makeSubHass(
      makeHousePayload({
        gateway_entities: {},
        outdoor_air_temperature: 7.4,
        outdoor_temperature_entity_id: null,
        heat_recovery_power_w: 220,
      }),
    );
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryAll(card, ".mv-house-kpis div.mv-flow-cell")).toHaveLength(3);
    });

    // Non-entity gateway renders static <div> flow cells, static outdoor chip, and static thermal chip.
    expect(queryAll(card, ".mv-house-kpis button")).toHaveLength(0);
    expect(requireEl(card, ".mv-house-header-end span.mv-chip").textContent).toContain(
      "Outdoor 7.4",
    );
    expect(queryEl(card, ".mv-thermal-row span.mv-chip")).not.toBeNull();

    // Entity-backed outdoor chip dispatches more-info; null or NaN outdoor temp omits it.
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    push(
      makeHousePayload({
        outdoor_air_temperature: 7.4,
        outdoor_temperature_entity_id: "sensor.living_outdoor_temp",
      }),
    );
    await card.updateComplete;
    const outdoorBtn = requireButton(card, ".mv-house-header-end button.mv-chip");
    expect(outdoorBtn.textContent).toContain("Outdoor 7.4");
    outdoorBtn.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["sensor.living_outdoor_temp"]);

    push(
      makeHousePayload({
        outdoor_air_temperature: Number.NaN,
        outdoor_temperature_entity_id: null,
        heat_recovery_power_w: Number.NaN,
        totals_complete: true,
        total_airflow_balance: null,
        unknown_units: [],
        alerts: [
          makeAlertItem({
            code: "info_only",
            severity: "info",
            title: "Informational notice",
            detail: "No drill target",
            entity_id: "   ",
            navigation_path: null,
          }),
        ],
      }),
    );
    await card.updateComplete;
    expect(requireEl(card, ".mv-house-header-end").textContent).not.toContain("Outdoor");
    expect(queryEl(card, ".mv-thermal-row")).toBeNull();
    expect(requireEl(card, ".mv-incomplete-wrap").textContent).toContain("Incomplete");
    expect(queryEl(card, ".mv-incomplete-wrap mv-tooltip")).toBeNull();
    expect(queryAll(card, ".mv-alert-row")).toHaveLength(1);
    expect(queryEl(card, ".mv-house-alert-action")).toBeNull();

    // show_header=false omits the header completely.
    card.setConfig({ show_header: false });
    await card.updateComplete;
    expect(queryEl(card, ".mv-card-header")).toBeNull();

    // Incomplete totals in DE show localized outdoor chip, missing-units tooltip, and balance more-info click.
    card.setConfig({ show_header: true, language: "de" });
    push(
      makeHousePayload({
        language: "de",
        outdoor_air_temperature: 7.4,
        totals_complete: false,
        total_supply_air_flow: null,
        total_extract_air_flow: null,
        total_airflow_balance: null,
        unknown_units: ["Bad"],
      }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.textContent).toContain("Unvollständig");
    expect(requireEl(card, ".mv-house-header-end").textContent).toContain("Außen 7,4");
    const incompleteTip = requireEl<MeltemTooltip>(card, ".mv-incomplete-wrap mv-tooltip");
    expect(incompleteTip.text).toContain("Bad");

    moreInfo.clear();
    requireButton(card, ".mv-incomplete-wrap button.mv-chip").click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["sensor.meltem_total_delta"]);

    // Non-entity incomplete supply/extract cells render sr-only Unavailable text.
    card.setConfig({ show_header: true, language: "en" });
    push(
      makeHousePayload({
        gateway_entities: {},
        totals_complete: false,
        total_supply_air_flow: null,
        total_extract_air_flow: null,
        total_airflow_balance: null,
      }),
    );
    await card.updateComplete;
    expect(requireEl(card, ".mv-flow-cell .mv-sr-only").textContent).toBe("Unavailable");
  });

  it("gates relative room alert navigation behind room_navigation_enabled and allows absolute paths", async () => {
    window.history.replaceState(null, "", "/meltem-ventilation/overview");
    const payload = makeHousePayload({
      alerts: [
        makeAlertItem({
          code: "unit_filter",
          severity: "warning",
          title: "Bath filter",
          detail: "Replace soon",
          unit_key: "slave_4",
          entity_id: "binary_sensor.bath_filter",
          navigation_path: "room-slave-4",
        }),
        makeAlertItem({
          code: "custom_abs",
          severity: "info",
          title: "Custom view",
          detail: "Check panel",
          navigation_path: "/lovelace/ventilation",
        }),
      ],
    });
    const card = mountHouse({ show_header: true }, makeSubHass(payload).hass);
    await vi.waitFor(() => {
      expect(queryAll(card, ".mv-house-alert-action")).toHaveLength(2);
    });

    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    const nav = captureEvents<{ replace: boolean }>(window, "location-changed");
    const btns = queryAll<HTMLButtonElement>(card, ".mv-house-alert-action");

    // Standalone card falls back from relative room-slave-4 to hass-more-info.
    btns[0].click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["binary_sensor.bath_filter"]);
    expect(nav.events).toHaveLength(0);

    // Absolute path still navigates cleanly.
    btns[1].click();
    expect(nav.events).toHaveLength(1);
    expect(window.location.pathname).toBe("/lovelace/ventilation");
  });

  it("navigates to cross-ventilation studio from action and banner links and hides link for a single unit", async () => {
    window.history.replaceState(null, "", "/meltem-ventilation/overview");
    const { hass, push } = makeSubHass(makeRichHousePayload());
    const card = mountHouse(
      { show_header: true, cross_ventilation_path: "cross-ventilation" },
      hass,
    );
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-house-cv-link")).not.toBeNull();
    });

    const nav = captureEvents<{ replace: boolean }>(window, "location-changed");
    requireButton(card, ".mv-house-cv-link").click();
    expect(nav.events).toHaveLength(1);
    expect(window.location.pathname).toBe("/meltem-ventilation/cross-ventilation");

    window.history.replaceState(null, "", "/meltem-ventilation/overview");
    requireButton(card, '.mv-cross-banner [data-action="open-studio"]').click();
    expect(nav.events).toHaveLength(2);
    expect(window.location.pathname).toBe("/meltem-ventilation/cross-ventilation");

    // Single configured unit hides .mv-house-cv-link even when cross_ventilation_path is configured.
    push(makeHouseWithUnits([makeHouseUnit({ key: "slave_2", name: "Living" })]));
    await card.updateComplete;
    expect(queryEl(card, ".mv-house-cv-link")).toBeNull();
  });

  it("renders filter-soon chip navigation and capacity utilization tooltips cleanly", async () => {
    window.history.replaceState(null, "", "/meltem-ventilation/overview");
    const { hass, push } = makeSubHass(
      makeHousePayload({
        total_supply_air_flow: 95,
        total_extract_air_flow: 100,
        total_airflow_balance: -5,
        units: [
          makeHouseUnit({ key: "slave_2", name: "Living", max_airflow: 100 }),
          makeHouseUnit({ key: "slave_3", name: "Bedroom", max_airflow: 100 }),
          makeHouseUnit({
            key: "slave_4",
            name: "Bath",
            max_airflow: 97,
            days_until_filter_change: 22,
          }),
        ],
      }),
    );
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-house-kpis")).not.toBeNull();
    });

    const supplyCell = requireEl(card, ".mv-flow-cell.is-supply");
    const extractCell = requireEl(card, ".mv-flow-cell.is-extract");
    expect(supplyCell.getAttribute("title")).toBe("32% of 297 m³/h total installed capacity");
    expect(extractCell.getAttribute("title")).toBe("34% of 297 m³/h total installed capacity");
    expect(supplyCell.querySelector(".mv-sr-only")?.textContent).toBe(
      "32% of 297 m³/h total installed capacity",
    );

    // Standalone card renders filter-soon chip as static span (no dead relative link).
    const staticFilterChip = requireEl(card, ".mv-house-header-end span.mv-chip.is-warn");
    expect(staticFilterChip.textContent).toContain("Filter: 22 d");
    expect(staticFilterChip.getAttribute("title")).toContain("Bath (22\u00a0d)");

    // Enabling room_navigation_enabled upgrades chip to a button navigating to unit/maintenance view.
    card.setConfig({ show_header: true, room_navigation_enabled: true });
    await card.updateComplete;
    const nav = captureEvents<{ replace: boolean }>(window, "location-changed");
    const navFilterBtn = requireButton(card, ".mv-house-header-end button.mv-chip.is-warn");
    expect(navFilterBtn.textContent).toContain("Filter: 22 d");
    navFilterBtn.click();
    expect(nav.events).toHaveLength(1);
    expect(window.location.pathname).toBe("/meltem-ventilation/room-slave_4");

    push(
      makeHousePayload({
        units: [
          makeHouseUnit({ key: "slave_2", name: "Living", days_until_filter_change: 18 }),
          makeHouseUnit({ key: "slave_4", name: "Bath", days_until_filter_change: 22 }),
        ],
      }),
    );
    await card.updateComplete;
    const multiBtn = requireButton(card, ".mv-house-header-end button.mv-chip.is-warn");
    expect(multiBtn.textContent).toContain("2 filters due soon");
    multiBtn.click();
    expect(nav.events).toHaveLength(2);
    expect(window.location.pathname).toBe("/meltem-ventilation/maintenance");
  });

  it("keeps alert and error live regions persistently mounted with .is-empty and restores focus when dismissing _actionError", async () => {
    const payload = makeHousePayload({ alerts: [] });
    const card = mountHouse(
      { show_header: true },
      makeMockHass({
        callWS: async () => payload,
        callService: async () => {
          throw new Error("Bus write rejected");
        },
      }),
    );

    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-house-kpis")).not.toBeNull();
    });
    await card.updateComplete;

    const alertStack = requireEl(card, '.mv-alert-stack[role="status"]');
    expect(alertStack.classList.contains("is-empty")).toBe(true);

    const errorLive = requireEl(card, '.mv-house-error-live[role="alert"]');
    expect(errorLive.classList.contains("is-empty")).toBe(true);
    expect(queryEl(card, ".mv-error-box")).toBeNull();

    // Triggering action error activates error live region; dismissing restores focus to an enabled button.
    requireButton(card, ".mv-house-presets-seg .mv-seg-btn").click();
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-error-box")).not.toBeNull();
    });
    expect(errorLive.classList.contains("is-empty")).toBe(false);

    const closeBtn = requireButton(card, ".mv-error-box .mv-retry-btn");
    closeBtn.focus();
    closeBtn.click();
    await card.updateComplete;

    expect(queryEl(card, ".mv-error-box")).toBeNull();
    expect(errorLive.classList.contains("is-empty")).toBe(true);
    await vi.waitFor(() => {
      const activeEl = card.shadowRoot?.activeElement;
      expect(activeEl).toBeInstanceOf(HTMLButtonElement);
      if (activeEl instanceof HTMLButtonElement) {
        expect(activeEl.disabled).toBe(false);
      }
    });
  });

  it("renders architectural house airflow graphic across normal, cross-vent, idle, offline, multi-card UID, and visibility-paused states", async () => {
    const ioCallbacks: IntersectionObserverCallback[] = [];
    class FakeIntersectionObserver {
      constructor(cb: IntersectionObserverCallback) {
        ioCallbacks.push(cb);
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);

    const crossVentPayload = makeHouseWithUnits(
      [
        makeHouseUnit({
          key: "slave_2",
          name: "Living",
          supply_air_flow: 30,
          extract_air_flow: 0,
          operation_mode: "unbalanced",
        }),
        makeHouseUnit({
          key: "slave_3",
          name: "Bedroom",
          supply_air_flow: 30,
          extract_air_flow: 0,
          operation_mode: "unbalanced",
        }),
        makeHouseUnit({
          key: "slave_4",
          name: "Bath",
          max_airflow: 97,
          supply_air_flow: 0,
          extract_air_flow: 60,
          operation_mode: "unbalanced",
        }),
      ],
      {
        total_supply_air_flow: 60,
        total_extract_air_flow: 60,
        total_airflow_balance: 0,
        pending_unit_count: 1,
        active_cross_ventilation: makeActiveCrossVentilation({
          active: true,
          supply_units: ["Living", "Bedroom"],
          extract_units: ["Bath"],
          supply_flow: 60,
          extract_flow: 60,
        }),
      },
    );

    const { hass: hassA, push } = makeSubHass(crossVentPayload);
    const cardA = mountHouse({ show_header: true }, hassA);
    const cardB = mountHouse({ show_header: true }, makeSubHass(crossVentPayload).hass);

    await vi.waitFor(() => {
      expect(queryEl(cardA, ".mv-house-kpis.is-crossvent")).not.toBeNull();
      expect(queryEl(cardB, ".mv-house-kpis.is-crossvent")).not.toBeNull();
    });

    // Pure-geometry SVG with zero <text> nodes and unique per-instance gradient IDs across 2 cards.
    const svgA = requireEl<SVGSVGElement>(cardA, ".mv-hf-svg");
    const svgB = requireEl<SVGSVGElement>(cardB, ".mv-hf-svg");
    expect(svgA.querySelectorAll("text")).toHaveLength(0);
    expect(svgA.getAttribute("aria-hidden")).toBe("true");
    const gradsA = Array.from(svgA.querySelectorAll("linearGradient")).map((el) => el.id);
    const gradsB = Array.from(svgB.querySelectorAll("linearGradient")).map((el) => el.id);
    expect(gradsA).toHaveLength(2);
    expect(gradsB).toHaveLength(2);
    expect(gradsA[0]).not.toBe(gradsB[0]);
    expect(gradsA[1]).not.toBe(gradsB[1]);

    // Active cross-ventilation shows interior streamline + compact per-side room breakdowns.
    expect(svgA.querySelector(".mv-hf-flow-line.is-interior")).not.toBeNull();
    expect(requireEl(cardA, ".mv-flow-cell.is-supply .mv-flow-meta").textContent).toBe(
      "Bedroom 30 · Living 30",
    );
    expect(requireEl(cardA, ".mv-flow-cell.is-extract .mv-flow-meta").textContent).toBe("Bath 60");
    expect(requireEl(cardA, ".mv-hf-overlay").textContent).toContain("Balanced");

    // IntersectionObserver & document visibilitychange pause both the house SVG and pending status chip.
    const pendingChip = requireEl(cardA, ".mv-pending-pulse");
    expect(svgA.classList.contains("is-paused")).toBe(false);
    expect(pendingChip.classList.contains("is-paused")).toBe(false);

    ioCallbacks[0]?.(
      [{ isIntersecting: false } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    await cardA.updateComplete;
    expect(requireEl(cardA, ".mv-hf-svg").classList.contains("is-paused")).toBe(true);
    expect(requireEl(cardA, ".mv-pending-pulse").classList.contains("is-paused")).toBe(true);

    ioCallbacks[0]?.(
      [{ isIntersecting: true } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    await cardA.updateComplete;
    expect(requireEl(cardA, ".mv-hf-svg").classList.contains("is-paused")).toBe(false);

    const origHidden = Object.getOwnPropertyDescriptor(document, "hidden");
    try {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
      await cardA.updateComplete;
      expect(requireEl(cardA, ".mv-hf-svg").classList.contains("is-paused")).toBe(true);

      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
      document.dispatchEvent(new Event("visibilitychange"));
      await cardA.updateComplete;
      expect(requireEl(cardA, ".mv-hf-svg").classList.contains("is-paused")).toBe(false);
    } finally {
      if (origHidden) {
        Object.defineProperty(document, "hidden", origHidden);
      } else {
        Reflect.deleteProperty(document, "hidden");
      }
    }

    // Stopped 0/0 renders static idle arrows with zero animated flow lines.
    push(
      makeHousePayload({
        total_supply_air_flow: 0,
        total_extract_air_flow: 0,
        total_airflow_balance: 0,
      }),
    );
    await cardA.updateComplete;
    expect(queryAll(cardA, ".mv-hf-flow-line")).toHaveLength(0);
    expect(queryAll(cardA, ".mv-hf-idle")).toHaveLength(2);

    // Incomplete totals render static idle arrows, muted dash inside the house, and tooltip outside any <button>.
    push(
      makeHousePayload({
        totals_complete: false,
        total_supply_air_flow: null,
        total_extract_air_flow: null,
        total_airflow_balance: null,
        unknown_units: ["Bath"],
      }),
    );
    await cardA.updateComplete;
    expect(queryAll(cardA, ".mv-hf-flow-line")).toHaveLength(0);
    expect(queryEl(cardA, "div.mv-balance-cell.mv-hf-center")).not.toBeNull();
    expect(queryEl(cardA, "button.mv-balance-cell")).toBeNull();
    expect(queryEl(cardA, ".mv-hf-stage .mv-hf-val.is-muted")?.textContent).toBe("—");
    expect(queryEl(cardA, ".mv-hf-stage .mv-incomplete-wrap")).toBeNull();
    expect(queryEl(cardA, ".mv-incomplete-wrap mv-tooltip")).not.toBeNull();

    // Gateway offline or zero available units freeze animated streams into static idle arrows even with non-zero totals.
    push(
      makeHousePayload({
        gateway_connected: false,
        total_supply_air_flow: 90,
        total_extract_air_flow: 90,
        total_airflow_balance: 0,
      }),
    );
    await cardA.updateComplete;
    expect(queryAll(cardA, ".mv-hf-flow-line")).toHaveLength(0);
    expect(queryAll(cardA, ".mv-hf-idle")).toHaveLength(2);

    push(
      makeHousePayload({
        gateway_connected: true,
        available_unit_count: 0,
        total_supply_air_flow: 90,
        total_extract_air_flow: 90,
        total_airflow_balance: 0,
      }),
    );
    await cardA.updateComplete;
    expect(queryAll(cardA, ".mv-hf-flow-line")).toHaveLength(0);
    expect(queryAll(cardA, ".mv-hf-idle")).toHaveLength(2);

    // Unbalanced active cross-ventilation marks house SVG .is-unbalanced with asymmetric arrow widths.
    push(
      makeHousePayload({
        available_unit_count: 2,
        total_supply_air_flow: 80,
        total_extract_air_flow: 50,
        total_airflow_balance: 30,
        active_cross_ventilation: {
          active: true,
          supply_units: ["Living"],
          extract_units: ["Bath"],
          supply_flow: 80,
          extract_flow: 50,
        },
      }),
    );
    await cardA.updateComplete;
    expect(requireEl(cardA, ".mv-hf-svg").classList.contains("is-unbalanced")).toBe(true);
    expect(requireEl(cardA, ".mv-hf-flow-line.is-supply").getAttribute("stroke-width")).toBe("3.1");
    expect(requireEl(cardA, ".mv-hf-flow-line.is-extract").getAttribute("stroke-width")).toBe("2");

    // Fallback houseMax when units array is empty still animates active totals cleanly.
    push(
      makeHousePayload({
        units: [],
        total_supply_air_flow: 60,
        total_extract_air_flow: 60,
        total_airflow_balance: 0,
      }),
    );
    await cardA.updateComplete;
    expect(queryAll(cardA, ".mv-hf-flow-line")).toHaveLength(2);

    cardB.remove();
  });
});
