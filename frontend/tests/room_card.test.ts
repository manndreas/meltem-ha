import { describe, expect, it } from "vitest";

import { MeltemRoomCard } from "../src/cards/room/room-card.ts";
import type { RoomOverviewPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import { makeAlertItem, makeRoomPayload } from "./helpers/fixtures.ts";
import {
  captureEvents,
  createDeferred,
  makeMockHass,
  makeSubHass,
  mockCallService,
  mockCallWS,
  mountCard,
  settle,
} from "./helpers/hass.ts";
import {
  CARD_TAG,
  dispatchSlider,
  mountSubscribedRoomCard,
  queryButton,
  queryButtonByText,
  queryRequired,
  querySlider,
  querySliders,
  setRawConfig,
  shadowOf,
} from "./helpers/room_card.ts";

defineElementOnce(CARD_TAG, MeltemRoomCard);

describe("<meltem-room-card> lifecycle, config & chrome", () => {
  it("exposes static metadata, card sizing, skeleton chrome, WS error retry, and empty state", async () => {
    expect(MeltemRoomCard.getStubConfig()).toMatchObject({
      type: "custom:meltem-room-card",
      layout: "full",
    });
    expect(MeltemRoomCard.getConfigForm()).toHaveProperty("schema");

    const card = mountCard<MeltemRoomCard>(CARD_TAG, {
      unit: "slave_2",
      layout: "compact",
    });
    expect(card.getCardSize()).toBe(3);
    expect(card.getGridOptions()).toMatchObject({ columns: "full" });
    await card.updateComplete;
    const skelCard = queryRequired(card, "ha-card");
    expect(skelCard.classList.contains("is-chrome-state")).toBe(true);
    expect(skelCard.hasAttribute("aria-busy")).toBe(false);
    expect(queryRequired(card, ".mv-skeleton").getAttribute("aria-busy")).toBe("true");

    // WS error renders retry box.
    card.hass = makeMockHass({
      callWS: async () => {
        throw new Error("gateway down");
      },
    });
    await settle(card);
    expect(queryRequired(card, ".mv-error-box").textContent).toContain("gateway down");

    // Empty found=false state.
    card.hass = makeSubHass(makeRoomPayload({ found: false })).hass;
    await settle(card);
    expect(shadowOf(card).querySelector(".mv-empty-state")).not.toBeNull();
  });

  it("sanitizes unsafe navigation paths, avoids refetching on display-only setConfig edits, and handles malformed configs", async () => {
    const callWS = mockCallWS(() => makeRoomPayload());
    const card = mountCard<MeltemRoomCard>(
      CARD_TAG,
      { unit: "slave_2", layout: "full", navigation_path: "javascript:alert(1)" },
      makeMockHass({ callWS }),
    );
    await settle(card);
    expect(queryRequired(card, ".mv-room-name").textContent).toBe("Living Room");

    // Unsafe navigation_path is stripped: header renders static span, no nav chevron button.
    expect(shadowOf(card).querySelector(".mv-room-title-btn")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-nav-btn")).toBeNull();

    // Display-only setConfig edits (layout, kpi_mode, external URL rejection) do NOT refetch.
    const callsBefore = callWS.mock.calls.length;
    dispatchSlider(querySlider(card), "airflow-preview", 75);
    await card.updateComplete;
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("75");

    card.setConfig({
      unit: "slave_2",
      layout: "tile",
      kpi_mode: "overview",
      navigation_path: "https://evil.example/room",
    });
    await card.updateComplete;
    expect(callWS.mock.calls.length).toBe(callsBefore);
    // Changing layout clears stale drag preview and unsafe nav falls back to more-info in tile header.
    expect(queryRequired(card, ".mv-tile-flow").textContent).toContain("40");
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    queryButton(card, ".mv-tile-main-btn").click();
    expect(moreInfo.events.map((e) => e.entityId)).toContain("fan.living_supply");

    // Changing language triggers a WS refetch; malformed non-object configs reset cleanly.
    card.setConfig({ unit: "slave_2", layout: "tile", language: "de" });
    await settle(card);
    expect(callWS.mock.calls.length).toBeGreaterThan(callsBefore);

    setRawConfig(card, []);
    expect(card.getCardSize()).toBe(4);
    setRawConfig(card, null);
    expect(card.getCardSize()).toBe(4);
  });

  it("reacts to live hass temperature-unit updates and detaching/re-attaching hass cleanly", async () => {
    const { card, hass } = await mountSubscribedRoomCard({
      extract_air_temperature: 20,
      supply_air_temperature: 18,
      outdoor_air_temperature: 5,
    });
    expect(card.hass).toBe(hass);
    expect(shadowOf(card).textContent).toContain("20.0\u00a0°C");

    // Updating hass unit_system and per-entity unit_of_measurement re-renders temperatures in subscribed mode.
    card.hass = {
      ...hass,
      config: { unit_system: { temperature: "°F" } },
      states: {
        ...hass.states,
        "sensor.living_supply_temp": {
          state: "291.15",
          attributes: { unit_of_measurement: "K" },
        },
      },
    };
    await card.updateComplete;
    expect(shadowOf(card).textContent).toContain("68.0\u00a0°F");
    expect(shadowOf(card).textContent).toContain("291.1\u00a0K");
    expect(shadowOf(card).textContent).toContain("41.0\u00a0°F");

    // Detaching hass clears active preview and disables interactive controls; re-attaching re-enables them.
    const slider = querySlider(card);
    dispatchSlider(slider, "airflow-preview", 70);
    await card.updateComplete;
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("70");

    card.hass = undefined;
    await card.updateComplete;
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("40");
    expect(slider.disabled).toBe(true);
    expect(queryButton(card, ".mv-power-btn").disabled).toBe(true);

    card.hass = hass;
    await card.updateComplete;
    expect(queryButton(card, ".mv-power-btn").disabled).toBe(false);
  });

  it("watches telemetry entities and renders a post-load error banner in fallback callWS mode", async () => {
    let failPoll = false;
    const card = mountCard<MeltemRoomCard>(
      CARD_TAG,
      { unit: "slave_2", language: "en" },
      makeMockHass({
        states: { "sensor.living_co2": { state: "720", last_updated: "t1" } },
        callWS: async () => {
          if (failPoll) throw new Error("Telemetry poll failed");
          return makeRoomPayload();
        },
      }),
    );
    await settle(card);
    expect(queryRequired(card, ".mv-room-name").textContent).toBe("Living Room");

    failPoll = true;
    card.hass = {
      ...card.hass,
      states: { "sensor.living_co2": { state: "950", last_updated: "t2" } },
    };
    await settle(card);
    expect(queryRequired(card, ".mv-error-box").textContent).toContain("Telemetry poll failed");
    expect(queryRequired(card, ".mv-room-name").textContent).toBe("Living Room");
  });

  it("suppresses stale toasts when disconnected mid-flight", async () => {
    const svcGate = createDeferred<void>();
    const { card } = await mountSubscribedRoomCard(
      {},
      { unit: "slave_2", layout: "full" },
      { callService: mockCallService(() => svcGate.promise) },
    );

    // Rejecting after disconnect must not display a stale error toast.
    dispatchSlider(querySlider(card), "airflow-commit", 60);
    await card.updateComplete;
    card.remove();
    svcGate.reject(new Error("late failure"));
    await settle(card);
    expect(document.getElementById("mv-fallback-toast")).toBeNull();

    // Disconnecting during fallback callWS refresh suppresses stale success toast as well.
    const refreshGate = createDeferred<RoomOverviewPayload>();
    let firstLoad = true;
    const fbCard = mountCard<MeltemRoomCard>(
      CARD_TAG,
      { unit: "slave_2", layout: "full" },
      makeMockHass({
        callWS: mockCallWS(() => {
          if (firstLoad) {
            firstLoad = false;
            return makeRoomPayload();
          }
          return refreshGate.promise;
        }),
        callService: mockCallService(async () => {}),
      }),
    );
    await settle(fbCard);
    queryButton(fbCard, ".mv-intensive-btn").click();
    await settle(fbCard);
    fbCard.remove();
    refreshGate.resolve(makeRoomPayload({ intensive_active: true }));
    await settle(fbCard);
    expect(document.getElementById("mv-fallback-toast")).toBeNull();
  });
});

describe("<meltem-room-card> modes, power, KPIs & drill-down", () => {
  it("supports quick modes, intensive override, multi/single sensor toggles, and no-op preset guards", async () => {
    const { card, push, callService } = await mountSubscribedRoomCard();

    // Quick mode buttons exclude redundant Off; selecting High calls select.select_option.
    const presetButtons = Array.from(
      shadowOf(card).querySelectorAll<HTMLButtonElement>(".mv-preset-segmented .mv-seg-btn"),
    );
    expect(presetButtons.map((b) => b.textContent?.trim())).toEqual(["Low", "Medium", "High"]);
    queryButtonByText(card, ".mv-preset-segmented .mv-seg-btn", "High").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("select", "select_option", {
      entity_id: "select.living_preset",
      option: "high",
    });
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("Quick mode sent");

    // Clicking already-active manual preset is a no-op (zero extra Modbus writes).
    const beforeNoOpCalls = callService.mock.calls.length;
    queryButtonByText(card, ".mv-preset-segmented .mv-seg-btn", "Medium").click();
    await settle(card);
    expect(callService.mock.calls.length).toBe(beforeNoOpCalls);

    // Intensive ON, active suppression of preset highlight, and Intensive OFF.
    queryButton(card, ".mv-intensive-btn").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("switch", "turn_on", {
      entity_id: "switch.living_intensive",
    });
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe(
      "Intensive ventilation sent",
    );

    push(
      makeRoomPayload({
        intensive_active: true,
        preset_mode: "medium",
        operation_mode: "co2_control",
      }),
    );
    await card.updateComplete;
    expect(
      shadowOf(card).querySelectorAll(".mv-preset-segmented .mv-seg-btn.is-active"),
    ).toHaveLength(0);

    queryButton(card, ".mv-intensive-btn").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("switch", "turn_off", {
      entity_id: "switch.living_intensive",
    });
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("Intensive stop sent");

    // Multi-option sensor control ON & OFF (toggles back to inactive).
    push(makeRoomPayload({ operation_mode: "manual", intensive_active: false }));
    await card.updateComplete;
    queryButtonByText(card, ".mv-sensor-segmented .mv-seg-btn", "CO₂").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("select", "select_option", {
      entity_id: "select.living_mode",
      option: "co2_control",
    });
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("Sensor control sent");

    push(makeRoomPayload({ operation_mode: "co2_control", level_source: "measured" }));
    await card.updateComplete;
    queryButtonByText(card, ".mv-sensor-segmented .mv-seg-btn", "CO₂").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("select", "select_option", {
      entity_id: "select.living_mode",
      option: "inactive",
    });
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("Manual mode sent");

    // Single-option sensor toggle & manual override preview pill in status strip.
    push(
      makeRoomPayload({
        sensor_control_options: ["humidity_control"],
        operation_mode: "humidity_control",
        level_source: "measured",
      }),
    );
    await card.updateComplete;
    dispatchSlider(querySlider(card), "airflow-preview", 50);
    await card.updateComplete;
    expect(queryRequired(card, ".mv-status-strip").textContent).toContain("→ Manual");

    queryButton(card, ".mv-sensor-toggle").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("select", "select_option", {
      entity_id: "select.living_mode",
      option: "inactive",
    });
  });

  it("handles power off/restore, sensor-0 and intensive-null power off, and localStorage airflow persistence", async () => {
    const { card, push, callService } = await mountSubscribedRoomCard();

    const powerBtn = queryButton(card, ".mv-power-btn");
    expect(powerBtn.getAttribute("aria-pressed")).toBeNull();
    powerBtn.click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 0, extract_airflow: 0 },
      { device_id: "dev_living" },
    );

    push(makeRoomPayload({ supply_level: 0, extract_level: 0, airflow_linked: false }));
    await card.updateComplete;
    const restoreBtn = queryButton(card, ".mv-power-btn");
    expect(restoreBtn.getAttribute("aria-label")).toContain("40 m³/h");
    restoreBtn.click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 40, extract_airflow: 40 },
      { device_id: "dev_living" },
    );

    // Sensor-controlled idling at 0 m³/h keeps Power on and turns unit off (0,0) when clicked.
    callService.mockClear();
    push(
      makeRoomPayload({
        operation_mode: "co2_control",
        supply_level: 0,
        extract_level: 0,
        supply_measured: 0,
        extract_measured: 0,
      }),
    );
    await card.updateComplete;
    expect(queryButton(card, ".mv-power-btn").classList.contains("is-on")).toBe(true);
    queryButton(card, ".mv-power-btn").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 0, extract_airflow: 0 },
      { device_id: "dev_living" },
    );

    // Intensive airflow must NOT overwrite remembered airflow, and powering off during intensive
    // even with null targets still turns the room off (0,0).
    callService.mockClear();
    push(
      makeRoomPayload({
        unit_key: "slave_persist",
        supply_level: 25,
        extract_level: 25,
        supply_measured: 25,
        extract_measured: 25,
        operation_mode: "manual",
      }),
    );
    await card.updateComplete;
    push(
      makeRoomPayload({
        unit_key: "slave_persist",
        intensive_active: true,
        supply_level: 100,
        extract_level: 100,
        supply_measured: 100,
        extract_measured: 100,
      }),
    );
    await card.updateComplete;
    push(
      makeRoomPayload({
        unit_key: "slave_persist",
        intensive_active: true,
        supply_level: null,
        extract_level: null,
        supply_measured: null,
        extract_measured: null,
      }),
    );
    await card.updateComplete;
    queryButton(card, ".mv-power-btn").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 0, extract_airflow: 0 },
      { device_id: "dev_living" },
    );

    // Persisted _lastNonZero (25, not 100 from intensive) survives remounting a fresh card.
    const remount = await mountSubscribedRoomCard(
      {
        unit_key: "slave_persist",
        supply_level: 0,
        extract_level: 0,
        supply_measured: 0,
        extract_measured: 0,
        operation_mode: "off",
      },
      { unit: "slave_persist", layout: "full" },
    );
    queryButton(remount.card, ".mv-power-btn").click();
    await settle(remount.card);
    expect(remount.callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 25, extract_airflow: 25 },
      { device_id: "dev_living" },
    );
  });

  it("supports KPI modes, inline vs standalone footer, metric tones, and non-finite KPI hardening", async () => {
    const { card, push } = await mountSubscribedRoomCard(
      {
        days_until_filter_change: 22,
        dehumidification_possible: true,
      },
      { unit: "slave_3", layout: "compact" },
    );

    // Compact layout omits footer and keeps filter warning & drying tooltip inside metrics grid.
    expect(shadowOf(card).querySelector(".mv-card-footer")).toBeNull();
    const compactKpiText = queryRequired(card, ".mv-metrics-grid").textContent ?? "";
    expect(compactKpiText).toContain("Filter: 22 d");
    expect(shadowOf(card).querySelector(".mv-metrics-grid mv-tooltip")).not.toBeNull();
    expect(shadowOf(card).querySelector(".mv-metrics-grid .mv-metric-item.is-warn")).not.toBeNull();

    // kpi_mode="overview" in compact mode keeps Room temp, Humidity, CO₂/VOC, and Filter warnings,
    // while omitting HRV-detail KPIs (Supply temp, HRV %, Drying possible).
    card.setConfig({ unit: "slave_3", layout: "compact", kpi_mode: "overview" });
    push(
      makeRoomPayload({
        extract_air_temperature: 21.5,
        supply_air_temperature: 19.4,
        humidity_extract_air: 52,
        supports_co2: true,
        co2_extract_air: 685,
        heat_recovery_efficiency: 86,
        dehumidification_possible: true,
        days_until_filter_change: 22,
      }),
    );
    await card.updateComplete;
    const overviewText = queryRequired(card, ".mv-metrics-grid").textContent ?? "";
    expect(overviewText).toContain("21.5");
    expect(overviewText).toContain("52%");
    expect(overviewText).toContain("685\u00a0ppm");
    expect(overviewText).toContain("Filter: 22 d");
    expect(overviewText).not.toContain("19.4");
    expect(overviewText).not.toContain("86%");
    expect(overviewText).not.toContain("Drying possible");

    // kpi_mode="air_quality" in full mode keeps CO₂/VOC and combines Filter inline (no duplicate footer divider).
    card.setConfig({ unit: "slave_3", layout: "full", kpi_mode: "air_quality" });
    push(
      makeRoomPayload({
        supports_co2: true,
        co2_extract_air: 685,
        supports_voc: true,
        voc_supply_air: 310,
      }),
    );
    await card.updateComplete;
    const kpiRow = queryRequired(card, ".mv-kpi-row");
    expect(kpiRow.classList.contains("is-inline-footer")).toBe(true);
    expect(kpiRow.textContent).toContain("685\u00a0ppm");
    expect(kpiRow.textContent).toContain("310\u00a0ppm");
    expect(kpiRow.textContent).toContain("Filter: 95 d");
    expect(kpiRow.textContent).not.toContain("21.5");
    expect(shadowOf(card).querySelector(".mv-card-footer")).toBeNull();

    // Legacy show_kpis=false maps to kpi_mode="none" (only standalone Filter footer remains).
    card.setConfig({ unit: "slave_3", layout: "full", show_kpis: false });
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-kpi-row")).toBeNull();
    expect(queryRequired(card, ".mv-card-footer").textContent).toContain("Filter: 95 d");

    // Outdoor-only standalone footer renders cleanly when filter metadata is null, and
    // filter_change_due=true with a unit_filter alert omits the duplicate compact bottom chip.
    push(
      makeRoomPayload({
        filter_change_due: true,
        days_until_filter_change: 0,
        alerts: [
          {
            code: "unit_filter",
            severity: "warning",
            unit_key: "slave_2",
            title: "Filter change due",
            detail: "Replace the ventilation unit filters.",
            entity_id: "binary_sensor.living_filter",
            navigation_path: null,
          },
        ],
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-alert-row")?.textContent).toContain(
      "Filter change due",
    );
    expect(shadowOf(card).querySelector(".mv-metrics-grid")?.textContent ?? "").not.toContain(
      "Filter change due",
    );

    // filter_change_due=true with days=null and no unit_filter alert still displays "Filter change due".
    card.setConfig({ unit: "slave_3", layout: "full", kpi_mode: "all" });
    push(
      makeRoomPayload({
        days_until_filter_change: null,
        filter_change_due: null,
        outdoor_air_temperature: 6.2,
        heat_recovery_efficiency: 70,
      }),
    );
    await card.updateComplete;
    const outdoorOnlyFooter = queryRequired(card, ".mv-card-footer");
    expect(outdoorOnlyFooter.textContent).toContain("6.2");
    expect(outdoorOnlyFooter.textContent).not.toContain("Filter");
    // HRV < 75% stays neutral (not .is-ok).
    const hrvMetric = Array.from(shadowOf(card).querySelectorAll(".mv-metric-item")).find((el) =>
      el.textContent?.includes("70%"),
    );
    expect(hrvMetric?.classList.contains("is-ok")).toBe(false);

    push(
      makeRoomPayload({
        days_until_filter_change: null,
        filter_change_due: true,
        outdoor_air_temperature: null,
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-callouts-row .is-error").textContent).toContain(
      "Filter change due",
    );

    // Non-finite KPI values never emit NaN/Infinity; HRV missing tooltip renders cleanly.
    push(
      makeRoomPayload({
        extract_air_temperature: Number.NaN,
        supply_air_temperature: Number.POSITIVE_INFINITY,
        outdoor_air_temperature: Number.POSITIVE_INFINITY,
        humidity_extract_air: Number.NaN,
        supports_co2: true,
        co2_extract_air: Number.NaN,
        supports_voc: true,
        voc_supply_air: Number.NaN,
        voc_extract_air: 310.4,
        heat_recovery_efficiency: Number.NaN,
        heat_recovery_status: "missing_readings",
        days_until_filter_change: Number.NaN,
        filter_change_due: false,
        entities: {
          ...makeRoomPayload().entities,
          voc_extract_air: "sensor.living_voc_ex",
          days_until_filter_change: "   ",
        },
      }),
    );
    await card.updateComplete;
    const text = shadowOf(card).textContent ?? "";
    expect(text).not.toContain("NaN");
    expect(text).not.toContain("Infinity");
    expect(text).toContain("310\u00a0ppm");
    expect(shadowOf(card).querySelector(".mv-callouts-row mv-tooltip")).not.toBeNull();

    // Rounded metric-tone alignment (799.6 -> 800 ppm warn, 74.6 -> 75% ok, 0.4 d -> Filter change due error).
    push(
      makeRoomPayload({
        supports_co2: true,
        co2_extract_air: 799.6,
        heat_recovery_efficiency: 74.6,
        days_until_filter_change: 0.4,
        filter_change_due: false,
        outdoor_air_temperature: null,
        entities: {
          ...makeRoomPayload().entities,
          days_until_filter_change: "   ",
          filter_change_due: "binary_sensor.living_filter",
        },
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-metric-item.is-warn").textContent).toContain("800\u00a0ppm");
    const okHrv = Array.from(shadowOf(card).querySelectorAll(".mv-metric-item.is-ok")).find((el) =>
      el.textContent?.includes("75%"),
    );
    expect(okHrv).toBeDefined();
    expect(queryRequired(card, ".mv-callouts-row .is-error").textContent).toContain(
      "Filter change due",
    );
  });

  it("dispatches hass-more-info for KPIs, VOC extract fallback, balance chip, and alerts, and navigates on header clicks", async () => {
    const { card, push } = await mountSubscribedRoomCard(
      {
        alerts: [
          makeAlertItem({
            code: "unit_frost",
            severity: "warning",
            title: "Living Room: Frost protection active",
            detail: "One-sided paused",
            unit_key: "slave_2",
            entity_id: "binary_sensor.living_frost",
            navigation_path: "room-slave-2",
          }),
        ],
      },
      { unit: "slave_2", layout: "full", navigation_path: "room-slave-2" },
    );

    // Single-room alert strips redundant "Living Room: " prefix and renders as a clickable button.
    expect(queryRequired(card, ".mv-alert-row-title").textContent?.trim()).toBe(
      "Frost protection active",
    );
    expect(shadowOf(card).querySelector("button.mv-alert-row")).not.toBeNull();
    expect(queryButton(card, ".mv-nav-btn").getAttribute("aria-label")).toBe(
      "Open room view: Living Room",
    );

    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    const nav = captureEvents(window, "location-changed");

    queryButton(card, ".mv-kpi-chip").click();
    queryButton(card, "button.mv-alert-row").click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "sensor.living_room_temp",
      "binary_sensor.living_frost",
    ]);

    queryButton(card, ".mv-room-title-btn").click();
    queryButton(card, ".mv-nav-btn").click();
    expect(nav.events).toHaveLength(2);
    expect(window.location.pathname).toContain("room-slave-2");

    // VOC KPI drill-down opens voc_extract_air when voc_supply_air is null; compact balance chip opens airflow_balance.
    moreInfo.clear();
    card.setConfig({ unit: "slave_2", layout: "compact", navigation_path: "room-slave-2" });
    push(
      makeRoomPayload({
        airflow_linked: false,
        supply_level: 30,
        extract_level: 35,
        supports_voc: true,
        voc_supply_air: null,
        voc_extract_air: 340,
        entities: {
          ...makeRoomPayload().entities,
          airflow_balance: "sensor.living_balance",
          voc_supply_air: "sensor.living_voc_supply",
          voc_extract_air: "sensor.living_voc_extract",
        },
      }),
    );
    await card.updateComplete;

    queryButton(card, ".mv-balance-chip").click();
    const vocBtn = Array.from(
      shadowOf(card).querySelectorAll<HTMLButtonElement>("button.mv-metric-item"),
    ).find((b) => b.textContent?.includes("340\u00a0ppm"));
    expect(vocBtn).toBeDefined();
    vocBtn?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "sensor.living_balance",
      "sensor.living_voc_extract",
    ]);
  });

  it("gates offline active styles, omits empty toolbars/profiles, and renders partial toolbars and pending/actual hero states", async () => {
    const { card, push } = await mountSubscribedRoomCard({
      available: false,
      name: "   ",
      profile_label: "   ",
      operation_mode: "co2_control",
      preset_mode: "medium",
      intensive_active: true,
      level_source: "pending",
      airflow_linked: false,
      supply_level: 60,
      extract_level: 30,
      supply_measured: 60,
      extract_measured: 30,
      alerts: [
        makeAlertItem({
          code: "blank",
          severity: "info",
          title: "   ",
          detail: "   ",
          unit_key: "slave_2",
          entity_id: "   ",
        }),
      ],
    });

    // Offline unit suppresses running/active visual states, blank profile chip, blank alerts, and stale slider readouts.
    expect(shadowOf(card).querySelector(".mv-room-profile")).toBeNull();
    expect(queryRequired(card, ".mv-alert-stack").classList.contains("is-empty")).toBe(true);
    const powerBtn = queryButton(card, ".mv-power-btn");
    expect(powerBtn.classList.contains("is-on")).toBe(false);
    expect(powerBtn.disabled).toBe(true);
    expect(shadowOf(card).querySelector(".mv-preset-segmented .is-active")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-intensive-btn.is-active")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-sensor-segmented .is-active")).toBeNull();
    expect(
      Array.from(shadowOf(card).querySelectorAll(".mv-split-slider-val")).map((el) =>
        el.textContent?.trim(),
      ),
    ).toEqual(["—", "—"]);
    const offlineSliders = querySliders(card);
    expect(offlineSliders.every((s) => s.measured === null && s.disabled)).toBe(true);
    expect(offlineSliders[0].label).toBe("Supply");

    // Unavailable plain unit omits empty KPI/footer/toolbar and renders muted hero + non-clickable alerts.
    push(
      makeRoomPayload({
        available: false,
        preset_options: [],
        sensor_control_options: [],
        supports_intensive: false,
        supports_humidity: false,
        supports_co2: false,
        supports_voc: false,
        extract_air_temperature: null,
        supply_air_temperature: null,
        outdoor_air_temperature: null,
        heat_recovery_efficiency: null,
        heat_recovery_status: null,
        days_until_filter_change: null,
        filter_change_due: null,
        write_status: "pending",
        alerts: [
          makeAlertItem({
            code: "err",
            severity: "error",
            title: "Offline",
            detail: "No response",
          }),
          makeAlertItem({ code: "info", severity: "info", title: "Notice", detail: "Details" }),
        ],
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-room-toolbar")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-kpi-row")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-card-footer")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-hero-value.is-muted")).not.toBeNull();

    // Partial toolbar combinations: presets-only, intensive-only, and sensor-only.
    push(
      makeRoomPayload({
        preset_options: ["low", "medium", "high"],
        supports_intensive: false,
        sensor_control_options: [],
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-preset-segmented")).not.toBeNull();
    expect(shadowOf(card).querySelector(".mv-intensive-btn")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-sensor-row")).toBeNull();

    push(
      makeRoomPayload({
        preset_options: [],
        supports_intensive: true,
        sensor_control_options: [],
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-preset-segmented")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-intensive-btn")).not.toBeNull();
    expect(shadowOf(card).querySelector(".mv-sensor-row")).toBeNull();

    push(
      makeRoomPayload({
        preset_options: [],
        supports_intensive: false,
        sensor_control_options: ["humidity_control"],
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-controls-row")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-sensor-toggle")).not.toBeNull();

    // pending_balanced renders pulsing arrow transition; measured divergence renders inline Actual text;
    // persistent write badge without detail omits tooltip.
    push(
      makeRoomPayload({
        level_source: "pending",
        supply_level: 60,
        extract_level: 60,
        supply_measured: 40,
        extract_measured: 40,
        write_status: "unverifiable",
        write_status_detail: null,
      }),
    );
    await card.updateComplete;
    const pendingHero = queryRequired(card, ".mv-hero-value");
    expect(pendingHero.textContent?.trim()).toBe("40 → 60");
    expect(pendingHero.classList.contains("mv-pending-pulse")).toBe(true);
    expect(queryRequired(card, ".mv-status-strip").textContent).toContain("Not verifiable");
    expect(shadowOf(card).querySelector(".mv-status-strip mv-tooltip")).toBeNull();

    push(
      makeRoomPayload({
        level_source: "target",
        supply_level: 50,
        extract_level: 50,
        supply_measured: 28,
        extract_measured: 50,
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-hero-actual")).toBeNull();
    const measuredEls = Array.from(shadowOf(card).querySelectorAll(".mv-slider-measured-val"));
    expect(measuredEls).toHaveLength(1);
    expect(measuredEls[0]?.textContent?.trim()).toBe("Measured 28");
    const note = queryRequired(card, ".mv-measured-note");
    expect(note.textContent).toContain("Measured airflow differs from target");
    expect(note.querySelector("mv-tooltip")).not.toBeNull();
  });
});
