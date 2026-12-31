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
  clickPresetMenuOption,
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
  it("renders loading skeleton, WS error with retry recovery, empty state, and Material 3 header landmark", async () => {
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
    expect(requireEl(card, "h2.mv-card-title").textContent?.trim()).toBe("Whole-house ventilation");
    expect(requireEl(card, ".mv-icon-badge")).not.toBeNull();

    // Healthy 3/3 online chip uses softened subtle muted tone (not bright green).
    const statusChip = requireEl(card, ".mv-house-header-end .mv-chip.is-subtle.is-muted");
    expect(statusChip.textContent).toContain("3/3 online");

    // Empty state when no units are configured.
    card.hass = makeSubHass(makeHousePayload({ found: false, configured_unit_count: 0 })).hass;
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-empty-state")).not.toBeNull();
    });
  });

  it("renders paired thermal chips, deduplicated cross-vent banner, expandable alerts, and maintenance/room drill-downs", async () => {
    window.history.replaceState(null, "", "/meltem-ventilation/overview");
    const { hass, subscribeMessage, push } = makeSubHass(makeRichHousePayload());
    const card = mountHouse({ show_header: true, room_navigation_enabled: true }, hass);
    expect(card.hass).toBe(hass);

    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-cross-banner")).not.toBeNull();
    });
    expect(subscribeMessage).toHaveBeenCalledWith(expect.any(Function), {
      type: WS_HOUSE_SUB_TYPE,
      language: "en",
    });
    expect(requireEl(card, ".mv-icon-badge").classList.contains("is-error")).toBe(true);

    // Deduplicated cross-vent banner omits Studio link and room breakdown, wrapped in persistent live region.
    expect(requireEl(card, ".mv-house-cv-live").getAttribute("role")).toBe("status");
    expect(queryEl(card, '.mv-cross-banner [data-action="open-studio"]')).toBeNull();
    expect(requireEl(card, ".mv-cross-banner-flow").textContent).toBe("↑ 60 · ↓ 60\u00a0m³/h");

    // 4 thermal readings condense into 2 paired W · kWh chips (matching HRV style).
    const thermalChips = queryAll<HTMLButtonElement>(card, ".mv-thermal-row button.mv-chip");
    expect(thermalChips).toHaveLength(2);
    expect(thermalChips[0].textContent).toContain("Heat recovery: 380\u00a0W · 14.2\u00a0kWh");
    expect(thermalChips[1].textContent).toContain("Heat loss: 55\u00a0W · 2.1\u00a0kWh");

    // Mini capacity progress bars are removed while balance track remains beneath the house SVG.
    expect(queryEl(card, ".mv-flow-track")).toBeNull();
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
    alertsToggle.click();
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

    // Single-alert compact summaries for warning and info severities.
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

    // Reset back to non-compact expanded mode for drill-down checks.
    card.setConfig({ show_header: true, room_navigation_enabled: true });
    await card.updateComplete;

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
      ".mv-house-kpis button, .mv-thermal-row button",
    )) {
      btn.click();
    }
    // Header outdoor chip opens more-info; X/Y online chip navigates to maintenance when room_navigation_enabled is true.
    const headerBtns = queryAll<HTMLButtonElement>(card, ".mv-card-header button");
    headerBtns[0].click(); // Outdoor temp
    headerBtns[1].click(); // 3/3 online -> maintenance
    expect(window.location.pathname).toBe("/meltem-ventilation/maintenance");

    window.history.replaceState(null, "", "/meltem-ventilation/overview");
    alertBtns[0].click();
    expect(window.location.pathname).toBe("/meltem-ventilation/room-slave-4");
    alertBtns[1].click();
    alertBtns[2].click();
    expect(window.location.pathname).toBe("/meltem-ventilation/room-slave-3");

    expect(nav.events).toHaveLength(3);
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(
      expect.arrayContaining([
        "sensor.meltem_hrv_w",
        "sensor.meltem_loss_w",
        "sensor.meltem_total_supply",
        "sensor.meltem_total_extract",
        "sensor.meltem_total_delta",
        "sensor.living_outdoor_temp",
        "binary_sensor.living",
      ]),
    );

    // Energy-only thermal reading falls back to energy entity for more-info.
    moreInfo.clear();
    push(
      makeHousePayload({
        heat_recovery_power_w: null,
        heat_recovery_energy_kwh: 9.5,
        heat_loss_power_w: 40,
        heat_loss_energy_kwh: null,
      }),
    );
    await card.updateComplete;
    const partialThermal = queryAll<HTMLButtonElement>(card, ".mv-thermal-row button.mv-chip");
    expect(partialThermal).toHaveLength(2);
    expect(partialThermal[0].textContent).toContain("Heat recovery: 9.5\u00a0kWh");
    expect(partialThermal[1].textContent).toContain("Heat loss: 40\u00a0W");
    partialThermal[0].click();
    partialThermal[1].click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "sensor.meltem_hrv_kwh",
      "sensor.meltem_loss_w",
    ]);
  });

  it("handles non-entity fallbacks, outdoor chip visibility, partial totals, fully unknown totals, and non-finite telemetry", async () => {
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

    // Entity-backed outdoor chip and standalone X/Y online chip dispatch more-info.
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    push(
      makeHousePayload({
        outdoor_air_temperature: 7.4,
        outdoor_temperature_entity_id: "sensor.living_outdoor_temp",
      }),
    );
    await card.updateComplete;
    const headerBtns = queryAll<HTMLButtonElement>(card, ".mv-house-header-end button.mv-chip");
    expect(headerBtns[0].textContent).toContain("Outdoor 7.4");
    headerBtns[0].click();
    headerBtns[1].click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "sensor.living_outdoor_temp",
      "binary_sensor.meltem_gw_conn",
    ]);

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

    // Partial outage (2 of 3 units reporting): displays partial sums + (2/3) indicator instead of blanking to —.
    card.setConfig({ show_header: true, language: "de" });
    push(
      makeHouseWithUnits(
        [
          makeHouseUnit({
            key: "slave_2",
            name: "Wohnzimmer",
            supply_air_flow: 40,
            extract_air_flow: 35,
          }),
          makeHouseUnit({
            key: "slave_3",
            name: "Schlafzimmer",
            supply_air_flow: 30,
            extract_air_flow: 30,
          }),
          makeHouseUnit({
            key: "slave_4",
            name: "Bad",
            available: false,
            supply_air_flow: null,
            extract_air_flow: null,
          }),
        ],
        {
          language: "de",
          outdoor_air_temperature: 7.4,
          totals_complete: false,
          total_supply_air_flow: null,
          total_extract_air_flow: null,
          total_airflow_balance: null,
          unknown_units: ["Bad"],
        },
      ),
    );
    await card.updateComplete;
    expect(requireEl(card, ".mv-flow-cell.is-supply").textContent).toContain("70");
    expect(requireEl(card, ".mv-flow-cell.is-supply .mv-flow-partial").textContent).toBe("(2/3)");
    expect(requireEl(card, ".mv-flow-cell.is-extract").textContent).toContain("65");
    expect(requireEl(card, ".mv-flow-cell.is-extract .mv-flow-partial").textContent).toBe("(2/3)");
    expect(requireEl(card, ".mv-hf-overlay").textContent).toContain("+5");
    expect(requireEl(card, ".mv-incomplete-wrap").textContent).toContain("Unvollständig (2/3)");
    expect(requireEl(card, ".mv-house-header-end").textContent).toContain("Außen 7,4");
    const incompleteTip = requireEl<MeltemTooltip>(card, ".mv-incomplete-wrap mv-tooltip");
    expect(incompleteTip.text).toContain("Bad");

    moreInfo.clear();
    requireButton(card, ".mv-incomplete-wrap button.mv-chip-main").click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["sensor.meltem_total_delta"]);

    // Fully unknown totals (zero reporting units) blank to — with sr-only Unavailable text.
    card.setConfig({ show_header: true, language: "en" });
    push(
      makeHouseWithUnits(
        [
          makeHouseUnit({
            key: "slave_2",
            name: "Living",
            supply_air_flow: null,
            extract_air_flow: null,
          }),
        ],
        {
          gateway_entities: {},
          totals_complete: false,
          total_supply_air_flow: null,
          total_extract_air_flow: null,
          total_airflow_balance: null,
          unknown_units: ["Living"],
        },
      ),
    );
    await card.updateComplete;
    expect(requireEl(card, ".mv-flow-cell .mv-sr-only").textContent).toBe("Unavailable");
    expect(requireEl(card, ".mv-hf-stage .mv-hf-val.is-muted").textContent).toBe("—");
  });

  it("routes Filter due-soon, X/Y online, and gateway_offline alert to Maintenance with standalone more-info fallback", async () => {
    window.history.replaceState(null, "", "/meltem-ventilation/overview");
    const payload = makeHousePayload({
      gateway_connected: false,
      alerts: [
        makeAlertItem({
          code: "gateway_offline",
          severity: "error",
          title: "Gateway offline",
          detail: "No Modbus response",
          unit_key: null,
          entity_id: null,
          navigation_path: null,
        }),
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
      units: [
        makeHouseUnit({ key: "slave_2", name: "Living", max_airflow: 100 }),
        makeHouseUnit({
          key: "slave_4",
          name: "Bath",
          max_airflow: 97,
          days_until_filter_change: 22,
        }),
      ],
    });
    const card = mountHouse({ show_header: true }, makeSubHass(payload).hass);
    // With show_header: true and gateway_connected: false, gateway_offline is deduplicated from alerts
    // because the header already displays the clickable Gateway offline pill.
    await vi.waitFor(() => {
      expect(queryAll(card, ".mv-house-alert-action")).toHaveLength(2);
    });
    expect(queryEl(card, ".mv-house-alerts-toggle")).toBeNull();
    expect(queryAll(card, ".mv-alert-row").map((row) => row.textContent)).not.toEqual(
      expect.arrayContaining([expect.stringContaining("Gateway offline")]),
    );

    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    const nav = captureEvents<{ replace: boolean }>(window, "location-changed");

    // Standalone card (room_navigation_enabled=false):
    // - Filter due-soon chip renders as non-interactive span (no dead click).
    const staticFilterChip = requireEl(card, ".mv-house-header-end span.mv-chip.is-warn");
    expect(staticFilterChip.textContent).toContain("Filter: 22 d");
    // - Status chip falls back to gateway_connectivity more-info.
    requireButton(card, ".mv-house-header-end button.mv-chip.is-error").click();
    // - Relative unit_filter alert falls back to entity more-info.
    const btns = queryAll<HTMLButtonElement>(card, ".mv-house-alert-action");
    btns[0].click();
    // - Absolute custom path navigates directly.
    btns[1].click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "binary_sensor.meltem_gw_conn",
      "binary_sensor.bath_filter",
    ]);
    expect(nav.events).toHaveLength(1);
    expect(window.location.pathname).toBe("/lovelace/ventilation");

    // With show_header: false, gateway_offline IS shown inside the alert list and falls back to more-info.
    card.setConfig({ show_header: false, room_navigation_enabled: false });
    await card.updateComplete;
    requireButton(card, ".mv-house-alerts-toggle").click();
    await card.updateComplete;
    moreInfo.clear();
    nav.clear();
    const headerlessBtns = queryAll<HTMLButtonElement>(card, ".mv-house-alert-action");
    expect(headerlessBtns).toHaveLength(3);
    headerlessBtns[0].click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["binary_sensor.meltem_gw_conn"]);

    // Enabling room_navigation_enabled routes gateway_offline alert (headerless) AND header pills to Maintenance.
    card.setConfig({ show_header: false, room_navigation_enabled: true });
    await card.updateComplete;
    nav.clear();
    moreInfo.clear();
    window.history.replaceState(null, "", "/meltem-ventilation/overview");
    queryAll<HTMLButtonElement>(card, ".mv-house-alert-action")[0].click();
    expect(window.location.pathname).toBe("/meltem-ventilation/maintenance");

    card.setConfig({ show_header: true, room_navigation_enabled: true });
    await card.updateComplete;

    window.history.replaceState(null, "", "/meltem-ventilation/overview");
    requireButton(card, ".mv-house-header-end button.mv-chip.is-warn").click();
    expect(window.location.pathname).toBe("/meltem-ventilation/maintenance");

    window.history.replaceState(null, "", "/meltem-ventilation/overview");
    requireButton(card, ".mv-house-header-end button.mv-chip.is-error").click();
    expect(window.location.pathname).toBe("/meltem-ventilation/maintenance");
    expect(nav.events).toHaveLength(3);
    expect(moreInfo.events).toHaveLength(0);
  });

  it("navigates to cross-ventilation studio from the consolidated pill and hides it for a single unit", async () => {
    window.history.replaceState(null, "", "/meltem-ventilation/overview");
    const { hass, push } = makeSubHass(makeRichHousePayload());
    const card = mountHouse(
      { show_header: true, cross_ventilation_path: "cross-ventilation" },
      hass,
    );
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-preset-cv")).not.toBeNull();
    });

    const nav = captureEvents<{ replace: boolean }>(window, "location-changed");
    requireButton(card, ".mv-preset-cv").click();
    expect(nav.events).toHaveLength(1);
    expect(window.location.pathname).toBe("/meltem-ventilation/cross-ventilation");

    // Single configured unit hides .mv-preset-cv even when cross_ventilation_path is configured.
    push(makeHouseWithUnits([makeHouseUnit({ key: "slave_2", name: "Living" })]));
    await card.updateComplete;
    expect(queryEl(card, ".mv-preset-cv")).toBeNull();
  });

  it("renders capacity utilization tooltips and sublabels cleanly without mini progress bars", async () => {
    const { hass } = makeSubHass(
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
    expect(supplyCell.querySelector(".mv-flow-meta")?.textContent).toBe("32%");
    expect(extractCell.querySelector(".mv-flow-meta")?.textContent).toBe("34%");
    expect(supplyCell.querySelector(".mv-sr-only")?.textContent).toBe(
      "32% of 297 m³/h total installed capacity",
    );
    expect(queryEl(card, ".mv-flow-track")).toBeNull();
  });

  it("keeps alert, cross-vent, and error live regions persistently mounted with .is-empty and restores focus on dismiss", async () => {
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

    expect(requireEl(card, '.mv-alert-stack[role="status"]').classList.contains("is-empty")).toBe(
      true,
    );
    expect(requireEl(card, '.mv-house-cv-live[role="status"]').classList.contains("is-empty")).toBe(
      true,
    );
    const errorLive = requireEl(card, '.mv-house-error-live[role="alert"]');
    expect(errorLive.classList.contains("is-empty")).toBe(true);
    expect(queryEl(card, ".mv-error-box")).toBeNull();

    // Triggering a preset action error activates the persistent error live region.
    await clickPresetMenuOption(card, "Low");
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-error-box")).not.toBeNull();
    });
    expect(errorLive.classList.contains("is-empty")).toBe(false);

    const closeBtn = requireButton(card, '.mv-error-box [data-action="dismiss-error"]');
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

  it("drives architectural house airflow graphic with WAAPI FlowAnimationController across normal, cross-vent, idle, offline, multi-card UID, and visibility-paused states", async () => {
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

    // Pure-geometry SVG with zero <text> nodes, unique gradient IDs, and WAAPI rates.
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

    // Active cross-ventilation shows arched interior streamline (no inner fanning streams), WAAPI data-mv-rate, and side breakdowns.
    const interiorLine = requireEl(cardA, ".mv-hf-flow-line.is-interior");
    expect(Number(interiorLine.getAttribute("data-mv-rate"))).toBeGreaterThan(0);
    expect(svgA.querySelectorAll(".mv-hf-inner-stream")).toHaveLength(0);
    expect(requireEl(cardA, ".mv-flow-cell.is-supply .mv-flow-meta").textContent).toBe(
      "Bedroom 30 · Living 30",
    );
    expect(requireEl(cardA, ".mv-flow-cell.is-extract .mv-flow-meta").textContent).toBe("Bath 60");
    expect(requireEl(cardA, ".mv-hf-overlay .mv-hf-dir.is-cross").textContent).toBe("Cross-vent");

    // Balance track sits cleanly beneath the house SVG stage (outside .mv-hf-stage).
    expect(queryEl(cardA, ".mv-hf-stage .mv-balance-track")).toBeNull();
    expect(queryEl(cardA, ".mv-balance-cell > .mv-balance-track")).not.toBeNull();

    // IntersectionObserver & document visibilitychange pause both the house SVG/WAAPI and pending status chip.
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

    // Stopped 0/0 renders static idle arrows, zero animated flow lines, hidden inner streams, and Off pill.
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
    expect(requireEl(cardA, ".mv-hf-overlay .mv-hf-dir.is-off").textContent).toBe("Off");

    // Fully unknown incomplete totals render static idle arrows, muted dash, and tooltip outside any <button>.
    push(
      makeHouseWithUnits(
        [
          makeHouseUnit({
            key: "slave_2",
            name: "Bath",
            supply_air_flow: null,
            extract_air_flow: null,
          }),
        ],
        {
          totals_complete: false,
          total_supply_air_flow: null,
          total_extract_air_flow: null,
          total_airflow_balance: null,
          unknown_units: ["Bath"],
        },
      ),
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

    // Normal balanced active overview renders outer + compact inward fanning streams (4 animated paths total).
    push(
      makeHousePayload({
        units: [],
        total_supply_air_flow: 60,
        total_extract_air_flow: 60,
        total_airflow_balance: 0,
      }),
    );
    await cardA.updateComplete;
    expect(queryAll(cardA, ".mv-hf-flow-line")).toHaveLength(4);
    expect(queryAll(cardA, ".mv-hf-inner-stream")).toHaveLength(2);
    expect(requireEl(cardA, ".mv-hf-overlay .mv-hf-dir.is-balanced").textContent).toBe("Balanced");

    cardB.remove();
  });

  it("renders calm empty-gateway onboarding card with header and System tab link when configured_unit_count is 0", async () => {
    window.history.replaceState(null, "", "/meltem-ventilation/overview");
    const nav = captureEvents<{ replace: boolean }>(window, "location-changed");
    const { hass, push } = makeSubHass(
      makeHousePayload({
        found: true,
        gateway_connected: true,
        configured_unit_count: 0,
        available_unit_count: 0,
        units: [],
      }),
    );
    const card = mountHouse({ show_header: true, room_navigation_enabled: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-house-empty-gateway")).not.toBeNull();
    });

    // Renders proper h2 header, zero KPI grid, calm onboarding hint, and System tab button.
    expect(requireEl(card, "h2.mv-card-title").textContent?.trim()).toBe("Whole-house ventilation");
    expect(queryEl(card, ".mv-house-kpis")).toBeNull();
    expect(requireEl(card, ".mv-house-empty-body").textContent).toContain("System");
    const navBtn = requireButton(card, ".mv-house-empty-gateway .mv-btn-primary");
    navBtn.click();
    expect(window.location.pathname).toBe("/meltem-ventilation/maintenance");
    expect(nav.events).toHaveLength(1);

    // Offline gateway reflects offline chip; room_navigation_enabled=false omits navigation button.
    push(
      makeHousePayload({
        found: true,
        gateway_connected: false,
        configured_unit_count: 0,
        available_unit_count: 0,
        units: [],
      }),
    );
    card.setConfig({ show_header: false, room_navigation_enabled: false });
    await card.updateComplete;
    expect(queryEl(card, ".mv-card-header")).toBeNull();
    expect(queryEl(card, ".mv-house-empty-gateway .mv-btn-primary")).toBeNull();
    expect(queryEl(card, ".mv-house-empty-gateway")).not.toBeNull();
  });

  it("renders calm startup ready chip and initializing balance pill, escalating cleanly for offline units or gateway disconnect", async () => {
    const readyUnit = makeHouseUnit({
      key: "slave_2",
      name: "Wohnzimmer",
      available: true,
      initializing: false,
      supply_air_flow: 30,
      extract_air_flow: 30,
    });
    const initUnitA = makeHouseUnit({
      key: "slave_3",
      name: "Bad",
      available: false,
      initializing: true,
      supply_air_flow: null,
      extract_air_flow: null,
    });
    const initUnitB = makeHouseUnit({
      key: "slave_4",
      name: "Büro",
      available: false,
      initializing: true,
      supply_air_flow: null,
      extract_air_flow: null,
    });
    const offlineUnit = makeHouseUnit({
      key: "slave_5",
      name: "Kinderzimmer",
      available: false,
      initializing: false,
      supply_air_flow: null,
      extract_air_flow: null,
    });

    const { hass, push } = makeSubHass(
      makeHousePayload({
        language: "de",
        gateway_connected: true,
        initializing: true,
        configured_unit_count: 3,
        available_unit_count: 1,
        totals_complete: false,
        total_supply_air_flow: null,
        total_extract_air_flow: null,
        total_airflow_balance: null,
        unknown_units: ["Bad", "Büro"],
        units: [readyUnit, initUnitA, initUnitB],
      }),
    );
    const card = mountHouse({ show_header: true, language: "de" }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-house-kpis")).not.toBeNull();
    });

    // Calm startup: tone-grey, muted progress-clock header chip ("1/3 bereit"), neutral balance pill.
    expect(requireEl(card, "ha-card").classList.contains("tone-grey")).toBe(true);
    expect(requireEl(card, ".mv-icon-badge").classList.contains("is-off")).toBe(true);
    const headerChips = queryAll(card, ".mv-house-header-end .mv-chip");
    const statusChip = headerChips[headerChips.length - 1];
    expect(statusChip.classList.contains("is-muted")).toBe(true);
    expect(statusChip.classList.contains("is-warn")).toBe(false);
    expect(statusChip.classList.contains("is-error")).toBe(false);
    expect(statusChip.textContent).toContain("1/3 bereit");
    expect(statusChip.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:progress-clock");

    const balancePill = requireEl(card, ".mv-incomplete-wrap");
    expect(balancePill.classList.contains("is-muted")).toBe(true);
    expect(balancePill.classList.contains("is-warn")).toBe(false);
    expect(balancePill.textContent).toContain("Initialisiert… (1/3)");
    const tip = balancePill.querySelector<MeltemTooltip>("mv-tooltip");
    expect(tip?.text).toBe("Warten auf erste Luftstromwerte für: Bad, Büro");

    // 0/2 ready (all initializing): stays calm grey and announces Initializing… in sr-only flow cells.
    push(
      makeHousePayload({
        language: "en",
        gateway_connected: true,
        initializing: true,
        configured_unit_count: 2,
        available_unit_count: 0,
        totals_complete: false,
        total_supply_air_flow: null,
        total_extract_air_flow: null,
        total_airflow_balance: null,
        unknown_units: ["Bad", "Büro"],
        units: [initUnitA, initUnitB],
      }),
    );
    card.setConfig({ show_header: true, language: "en" });
    await card.updateComplete;
    expect(requireEl(card, "ha-card").classList.contains("tone-grey")).toBe(true);
    expect(requireEl(card, ".mv-house-header-end .mv-chip.is-muted").textContent).toContain(
      "0/2 ready",
    );
    expect(requireEl(card, ".mv-flow-cell.is-supply .mv-sr-only").textContent?.trim()).toBe(
      "Initializing…",
    );
    expect(requireEl(card, ".mv-incomplete-wrap").textContent).toContain("Initializing…");

    // Mixed initializing + 1 genuinely offline unit escalates back to amber warn + units_online.
    push(
      makeHousePayload({
        language: "en",
        gateway_connected: true,
        initializing: true,
        configured_unit_count: 3,
        available_unit_count: 1,
        totals_complete: false,
        total_supply_air_flow: null,
        total_extract_air_flow: null,
        total_airflow_balance: null,
        unknown_units: ["Bad", "Kinderzimmer"],
        units: [readyUnit, initUnitA, offlineUnit],
      }),
    );
    await card.updateComplete;
    expect(requireEl(card, "ha-card").classList.contains("tone-amber")).toBe(true);
    const warnStatus = requireEl(card, ".mv-house-header-end .mv-chip.is-warn");
    expect(warnStatus.textContent).toContain("1/3 online");
    const warnPill = requireEl(card, ".mv-incomplete-wrap.is-warn");
    expect(warnPill.textContent).toContain("Incomplete (1/3)");
    expect(warnPill.querySelector<MeltemTooltip>("mv-tooltip")?.text).toBe(
      "Missing live airflow readings from: Bad, Kinderzimmer",
    );

    // Gateway disconnected overrides initializing completely.
    push(
      makeHousePayload({
        language: "en",
        gateway_connected: false,
        initializing: true,
        configured_unit_count: 2,
        available_unit_count: 0,
        totals_complete: false,
        total_supply_air_flow: null,
        total_extract_air_flow: null,
        total_airflow_balance: null,
        unknown_units: ["Bad", "Büro"],
        units: [initUnitA, initUnitB],
      }),
    );
    await card.updateComplete;
    expect(requireEl(card, "ha-card").classList.contains("tone-red")).toBe(true);
    expect(requireEl(card, ".mv-house-header-end .mv-chip.is-error").textContent).toContain(
      "Gateway offline",
    );
  });
});
