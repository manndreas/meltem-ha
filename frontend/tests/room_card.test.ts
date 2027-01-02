import { describe, expect, it, vi } from "vitest";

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

    // Unsafe navigation_path is stripped: header wraps title in <h2> and falls back to more-info button with no chevron.
    expect(queryRequired(card, "h2.mv-room-heading")).not.toBeNull();
    expect(shadowOf(card).querySelector(".mv-room-title-link")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-room-title-chevron")).toBeNull();
    const headerMoreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    queryButton(card, ".mv-room-title-btn").click();
    expect(headerMoreInfo.events.map((e) => e.entityId)).toEqual(["fan.living_supply"]);

    // show_profile_badge defaults to false and renders compact subtitle under room name when opted in.
    expect(shadowOf(card).querySelector(".mv-room-profile")).toBeNull();
    card.setConfig({ unit: "slave_2", layout: "full", show_profile_badge: true });
    await card.updateComplete;
    expect(queryRequired(card, ".mv-room-title-block .mv-room-profile").textContent?.trim()).toBe(
      "M-WRG-II (-FC)",
    );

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
  it("supports equal-width quick modes, intensive override, header mode dropdown with keyboard/outside-click, and plain neutral mode chip", async () => {
    const { card, push, callService } = await mountSubscribedRoomCard();

    // Unified toolbar renders the combined Mode/Preset dropdown + single-line Intensive button.
    expect(shadowOf(card).querySelector(".mv-sensor-row")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-room-header-end .mv-mode-trigger")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-room-header-end .mv-schedule-chip")).toBeNull();

    const modeTrigger = queryButton(card, ".mv-room-toolbar .mv-mode-trigger");
    expect(modeTrigger.getAttribute("aria-haspopup")).toBe("menu");
    expect(modeTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(modeTrigger.hasAttribute("aria-label")).toBe(false);
    expect(modeTrigger.classList.contains("is-active")).toBe(true);
    expect(modeTrigger.textContent).toContain("Medium");
    expect(modeTrigger.querySelector(".mv-mode-trigger-meta")?.textContent?.trim()).toBe(
      "· 30\u00a0m³/h",
    );

    const intensiveBtn = queryButton(card, ".mv-room-toolbar .mv-intensive-btn");
    expect(intensiveBtn.textContent?.trim()).toBe("Intensive");
    expect(intensiveBtn.getAttribute("title")).toContain("100 · 15m");

    // Open unified dropdown: Quick modes section + divider + Operating mode section + divider + Weekly schedule.
    modeTrigger.click();
    await card.updateComplete;
    expect(modeTrigger.getAttribute("aria-expanded")).toBe("true");
    expect(shadowOf(card).querySelectorAll(".mv-mode-menu .mv-room-menu-heading")).toHaveLength(2);
    expect(shadowOf(card).querySelectorAll(".mv-mode-menu hr.mv-menu-divider")).toHaveLength(2);
    const openItems = Array.from(
      shadowOf(card).querySelectorAll<HTMLButtonElement>(".mv-mode-menu .mv-menu-item"),
    );
    expect(openItems.map((el) => el.textContent?.replace(/\s+/g, " ").trim())).toEqual([
      "Low 10 m³/h",
      "Medium 30 m³/h",
      "High 60 m³/h",
      "Manual",
      "Humidity",
      "CO₂",
      "Auto",
      "Interval",
      "Temp. program",
      "Night ventilation",
      "Weekly schedule Off",
    ]);
    expect(openItems[1].getAttribute("aria-checked")).toBe("true");
    expect(openItems[3].getAttribute("aria-checked")).toBe("false");

    // Clicking already-active manual preset is a no-op (zero extra Modbus writes) and closes menu.
    const beforeNoOpCalls = callService.mock.calls.length;
    openItems[1].click();
    await settle(card);
    expect(callService.mock.calls.length).toBe(beforeNoOpCalls);
    expect(shadowOf(card).querySelector(".mv-mode-menu")).toBeNull();

    // Selecting High quick mode triggers select.select_option and closes menu.
    modeTrigger.click();
    await card.updateComplete;
    queryButtonByText(card, ".mv-mode-menu .mv-menu-item", "High").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("select", "select_option", {
      entity_id: "select.living_preset",
      option: "high",
    });
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("Quick mode sent");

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
    expect(queryRequired(card, ".mv-room-icon-badge").classList.contains("is-intensive")).toBe(
      true,
    );
    expect(queryRequired(card, ".mv-hero-label").textContent?.trim()).toBe("Airflow · Intensive");
    modeTrigger.click();
    await card.updateComplete;
    const queuedMedium = queryButtonByText(card, ".mv-mode-menu .mv-menu-item", "Medium");
    expect(queuedMedium.getAttribute("aria-checked")).toBe("false");
    expect(queuedMedium.getAttribute("title")).toBe("Applies after override");
    modeTrigger.click();
    await card.updateComplete;

    queryButton(card, ".mv-intensive-btn").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("switch", "turn_off", {
      entity_id: "switch.living_intensive",
    });
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("Intensive stop sent");

    // Non-intensive external override disables intensive button, shows warn trigger, and annotates queued preset.
    push(
      makeRoomPayload({
        operation_mode: "manual",
        preset_mode: "low",
        intensive_active: false,
        external_override_active: true,
      }),
    );
    await card.updateComplete;
    const extIntensiveBtn = queryButton(card, ".mv-intensive-btn");
    expect(extIntensiveBtn.disabled).toBe(true);
    expect(extIntensiveBtn.getAttribute("title")).toContain("external override");
    expect(queryButton(card, ".mv-mode-trigger").textContent).toContain("External override");
    expect(queryButton(card, ".mv-mode-trigger").classList.contains("is-warn")).toBe(true);
    queryButton(card, ".mv-mode-trigger").click();
    await card.updateComplete;
    expect(
      queryButtonByText(card, ".mv-mode-menu .mv-menu-item", "Low").getAttribute("title"),
    ).toBe("Applies after override");
    queryButton(card, ".mv-mode-trigger").click();
    await card.updateComplete;

    // Selecting Manual (when custom airflow), CO₂, ignoring already-active CO₂, and returning to Manual.
    push(makeRoomPayload({ operation_mode: "manual", preset_mode: null, intensive_active: false }));
    await card.updateComplete;
    expect(modeTrigger.textContent).toContain("Manual");
    modeTrigger.click();
    await card.updateComplete;
    const manualItem = queryButtonByText(card, ".mv-mode-menu .mv-menu-item", "Manual");
    expect(manualItem.getAttribute("aria-checked")).toBe("true");
    const callsBeforeManualNoOp = callService.mock.calls.length;
    manualItem.click();
    await settle(card);
    expect(callService.mock.calls.length).toBe(callsBeforeManualNoOp);
    expect(shadowOf(card).querySelector(".mv-mode-menu")).toBeNull();

    // Selecting CO₂ triggers select.select_option and closes the menu.
    modeTrigger.click();
    await card.updateComplete;
    queryButtonByText(card, ".mv-mode-menu .mv-menu-item", "CO₂").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("select", "select_option", {
      entity_id: "select.living_mode",
      option: "co2_control",
    });
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("Sensor control sent");

    // Picking Manual while in CO₂ control sends option: "inactive".
    push(makeRoomPayload({ operation_mode: "co2_control", level_source: "measured" }));
    await card.updateComplete;
    expect(shadowOf(card).textContent).not.toContain("Measured (unit-controlled)");
    modeTrigger.click();
    await card.updateComplete;
    const activeCo2Item = queryButtonByText(card, ".mv-mode-menu .mv-menu-item", "CO₂");
    expect(activeCo2Item.getAttribute("aria-checked")).toBe("true");
    const callsBeforeCo2NoOp = callService.mock.calls.length;
    activeCo2Item.click();
    await settle(card);
    expect(callService.mock.calls.length).toBe(callsBeforeCo2NoOp);

    modeTrigger.click();
    await card.updateComplete;
    queryButtonByText(card, ".mv-mode-menu .mv-menu-item", "Manual").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("select", "select_option", {
      entity_id: "select.living_mode",
      option: "inactive",
    });
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("Manual mode sent");

    // Keyboard navigation (ArrowDown opens, ArrowUp opens last, Escape closes + restores focus) & outside click closes.
    modeTrigger.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    await card.updateComplete;
    expect(modeTrigger.getAttribute("aria-expanded")).toBe("true");
    const menuPanel = queryRequired(card, ".mv-mode-menu");
    menuPanel.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    await card.updateComplete;
    expect(modeTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(shadowOf(card).activeElement).toBe(modeTrigger);

    modeTrigger.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
    await card.updateComplete;
    expect(modeTrigger.getAttribute("aria-expanded")).toBe("true");
    document.body.click();
    await card.updateComplete;
    expect(modeTrigger.getAttribute("aria-expanded")).toBe("false");

    // Escape directly on trigger while open also closes menu; clicking open trigger toggles closed;
    // ArrowDown while open focuses first item.
    modeTrigger.click();
    await card.updateComplete;
    modeTrigger.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    await card.updateComplete;
    expect(modeTrigger.getAttribute("aria-expanded")).toBe("true");
    modeTrigger.click();
    await card.updateComplete;
    expect(modeTrigger.getAttribute("aria-expanded")).toBe("false");

    modeTrigger.click();
    await card.updateComplete;
    modeTrigger.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    await card.updateComplete;
    expect(modeTrigger.getAttribute("aria-expanded")).toBe("false");

    // Unit with presets only (no mode options or schedule) keeps quick-mode dropdown cleanly without empty sections.
    push(
      makeRoomPayload({
        operation_mode_options: [],
        sensor_control_options: [],
        operation_mode: "manual",
        preset_mode: null,
        time_program_entity_id: null,
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-room-header-end .mv-chip")).toBeNull();
    const presetsOnlyTrigger = queryButton(card, ".mv-mode-trigger");
    expect(presetsOnlyTrigger.textContent).toContain("Manual");
    presetsOnlyTrigger.click();
    await card.updateComplete;
    expect(shadowOf(card).querySelectorAll(".mv-mode-menu hr.mv-menu-divider")).toHaveLength(0);
    expect(shadowOf(card).querySelectorAll(".mv-mode-menu .mv-menu-item")).toHaveLength(3);
  });

  it("supports app-program mode menu on plain units, exits active programs cleanly, renders unsynced presets, and toggles weekly schedule inside the unified dropdown", async () => {
    const { card, push, callService } = await mountSubscribedRoomCard({
      profile_label: "M-WRG-II",
      operation_mode: "manual",
      operation_mode_options: ["inactive", "interval", "night_ventilation"],
      sensor_control_options: [],
      preset_mode: "medium",
      preset_low_airflow: null,
      preset_medium_airflow: null,
      preset_high_airflow: null,
      preset_intensive_airflow: null,
      preset_intensive_duration: null,
      time_program_active: false,
      time_program_entity_id: "switch.living_time_program",
      time_program_write_status: null,
    });

    // Unsynced preset airflows omit inline airflow meta cleanly, and inactive schedule shows no header/trigger indicator.
    const modeTrigger = queryButton(card, ".mv-mode-trigger");
    expect(modeTrigger.querySelector(".mv-mode-trigger-meta")).toBeNull();
    expect(modeTrigger.querySelector(".mv-mode-schedule-badge")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-schedule-chip")).toBeNull();

    // Open unified menu: Quick modes + Operating modes + Weekly schedule checkbox separated by 2 dividers.
    modeTrigger.click();
    await card.updateComplete;
    expect(shadowOf(card).querySelectorAll(".mv-mode-menu hr.mv-menu-divider")).toHaveLength(2);
    const plainItems = Array.from(
      shadowOf(card).querySelectorAll<HTMLButtonElement>(".mv-mode-menu .mv-menu-item"),
    );
    expect(plainItems.map((el) => el.textContent?.replace(/\s+/g, " ").trim())).toEqual([
      "Low",
      "Medium",
      "High",
      "Manual",
      "Interval",
      "Night ventilation",
      "Weekly schedule Off",
    ]);
    expect(plainItems[1].getAttribute("aria-checked")).toBe("true");
    expect(plainItems[4].getAttribute("aria-checked")).toBe("false");
    expect(plainItems[6].getAttribute("role")).toBe("menuitemcheckbox");
    expect(plainItems[6].getAttribute("aria-checked")).toBe("false");

    // Starting Interval sends select.select_option and displays the operating-mode toast.
    plainItems[4].click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("select", "select_option", {
      entity_id: "select.living_mode",
      option: "interval",
    });
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("Operating mode sent");

    // Active Interval during a 0/0 pause phase:
    // - Only Interval has aria-checked="true" (Manual & presets are "false", zero duplicates)
    // - Selecting Manual sends option: "inactive" instead of returning early
    // - Selecting Medium sends select_option to exit the app program
    // - Power button stays active and turns unit off (0, 0) even at 0/0 or null targets
    callService.mockClear();
    push(
      makeRoomPayload({
        operation_mode: "interval",
        operation_mode_options: ["inactive", "interval", "night_ventilation"],
        sensor_control_options: [],
        preset_mode: "medium",
        supply_level: 0,
        extract_level: 0,
        supply_measured: 0,
        extract_measured: 0,
        time_program_active: false,
        time_program_entity_id: "switch.living_time_program",
      }),
    );
    await card.updateComplete;
    expect(queryButton(card, ".mv-mode-trigger").textContent).toContain("Interval");
    expect(queryButton(card, ".mv-power-btn").classList.contains("is-on")).toBe(true);

    queryButton(card, ".mv-mode-trigger").click();
    await card.updateComplete;
    const checkedItems = Array.from(
      shadowOf(card).querySelectorAll<HTMLButtonElement>(
        '.mv-mode-menu .mv-menu-item[aria-checked="true"]',
      ),
    );
    expect(checkedItems).toHaveLength(1);
    expect(checkedItems[0].textContent?.trim()).toBe("Interval");

    queryButtonByText(card, ".mv-mode-menu .mv-menu-item", "Manual").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("select", "select_option", {
      entity_id: "select.living_mode",
      option: "inactive",
    });
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("Manual mode sent");

    // Selecting Medium while Interval is active sends select_option on preset_mode.
    callService.mockClear();
    queryButton(card, ".mv-mode-trigger").click();
    await card.updateComplete;
    queryButtonByText(card, ".mv-mode-menu .mv-menu-item", "Medium").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("select", "select_option", {
      entity_id: "select.living_preset",
      option: "medium",
    });

    // Clicking Power while Interval is in 0/0 pause sends set_airflow (0, 0).
    callService.mockClear();
    queryButton(card, ".mv-power-btn").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 0, extract_airflow: 0 },
      { device_id: "dev_living" },
    );

    // Weekly-Schedule menu checkbox: toggles switch.turn_on / switch.turn_off, shows passive trigger badge & pending pulse, and retries failures.
    callService.mockClear();
    queryButton(card, ".mv-mode-trigger").click();
    await card.updateComplete;
    const schedItem = queryButton(card, ".mv-schedule-menu-item");
    expect(schedItem.getAttribute("role")).toBe("menuitemcheckbox");
    expect(schedItem.getAttribute("aria-checked")).toBe("false");
    expect(schedItem.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:calendar-clock");
    expect(schedItem.querySelector(".mv-menu-item-meta")?.textContent?.trim()).toBe("Off");

    schedItem.click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("switch", "turn_on", {
      entity_id: "switch.living_time_program",
    });
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe(
      "Weekly schedule enabled",
    );

    // Pending schedule write shows pulsing progress-clock badge on closed trigger and menu item.
    push(
      makeRoomPayload({
        time_program_active: false,
        time_program_entity_id: "switch.living_time_program",
        time_program_write_status: "pending",
      }),
    );
    await card.updateComplete;
    const pendingBadge = queryRequired(card, ".mv-mode-schedule-badge");
    expect(pendingBadge.classList.contains("mv-pending-pulse")).toBe(true);
    expect(pendingBadge.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:progress-clock");

    // Failed write can be retried cleanly via the inline Retry button.
    callService.mockClear();
    push(
      makeRoomPayload({
        time_program_active: false,
        time_program_entity_id: "switch.living_time_program",
        write_status: "failed",
        write_status_detail: "Schedule write timeout",
      }),
    );
    await card.updateComplete;
    queryButton(card, ".mv-write-retry-btn").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("switch", "turn_on", {
      entity_id: "switch.living_time_program",
    });

    // Active schedule displays passive calendar badge inside closed trigger and calls switch.turn_off when toggled off.
    callService.mockClear();
    push(
      makeRoomPayload({
        time_program_active: true,
        time_program_entity_id: "switch.living_time_program",
        time_program_write_status: null,
        write_status: null,
      }),
    );
    await card.updateComplete;
    const activeBadge = queryRequired(card, ".mv-mode-schedule-badge");
    expect(activeBadge.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:calendar-clock");
    expect(queryButton(card, ".mv-mode-trigger").textContent).toContain("Schedule on");

    queryButton(card, ".mv-mode-trigger").click();
    await card.updateComplete;
    const activeSchedItem = queryButton(card, ".mv-schedule-menu-item");
    expect(activeSchedItem.getAttribute("aria-checked")).toBe("true");
    expect(activeSchedItem.querySelector(".mv-menu-item-meta")?.textContent?.trim()).toBe("On");

    activeSchedItem.click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("switch", "turn_off", {
      entity_id: "switch.living_time_program",
    });
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe(
      "Weekly schedule disabled",
    );

    // Dropdown footer shows "Configure schedule" link when navigation_path points to room view,
    // closes menu + navigates on click, and hides automatically once already on the room view.
    card.setConfig({ unit: "slave_2", layout: "full", navigation_path: "room-slave-2" });
    await card.updateComplete;
    queryButton(card, ".mv-mode-trigger").click();
    await card.updateComplete;
    const footerLink = queryRequired<HTMLAnchorElement>(
      card,
      ".mv-mode-menu .mv-room-menu-footer-link",
    );
    expect(footerLink.textContent).toContain("Configure schedule");
    const navEvents = captureEvents(window, "location-changed");
    footerLink.click();
    await card.updateComplete;
    expect(navEvents.events).toHaveLength(1);
    expect(shadowOf(card).querySelector(".mv-mode-menu")).toBeNull();

    const prevPath = window.location.pathname;
    try {
      window.history.replaceState(null, "", "/room-slave-2");
      card.setConfig({ unit: "slave_2", layout: "full", navigation_path: "room-slave-2" });
      await card.updateComplete;
      queryButton(card, ".mv-mode-trigger").click();
      await card.updateComplete;
      expect(shadowOf(card).querySelector(".mv-room-menu-footer-link")).toBeNull();
    } finally {
      window.history.replaceState(null, "", prevPath || "/");
    }
  });

  it("handles power off/restore, sensor-0 and intensive-null power off, and localStorage airflow persistence", async () => {
    const { card, push, callService } = await mountSubscribedRoomCard();

    const powerBtn = queryButton(card, ".mv-room-header-end .mv-power-btn");
    expect(powerBtn.getAttribute("aria-pressed")).toBeNull();
    expect(powerBtn.getAttribute("title")).toBe("Turn ventilation off");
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
    const restoreBtn = queryButton(card, ".mv-room-header-end .mv-power-btn");
    expect(restoreBtn.getAttribute("aria-label")).toContain("40 m³/h");
    expect(restoreBtn.getAttribute("title")).toBe("Turn on (40 m³/h)");
    expect(queryRequired(card, ".mv-room-icon-badge").classList.contains("is-off")).toBe(true);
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

  it("supports KPI modes, hides healthy filter chips in full layout, shows urgent filters, and hardens non-finite KPIs", async () => {
    const { card, push } = await mountSubscribedRoomCard(
      {
        days_until_filter_change: 12,
        dehumidification_possible: true,
      },
      { unit: "slave_3", layout: "compact" },
    );

    // Compact layout keeps filter warning (<= 14 d) & drying tooltip inside metrics grid.
    const compactKpiText = queryRequired(card, ".mv-metrics-grid").textContent ?? "";
    expect(compactKpiText).toContain("Filter: 12 d");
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
        days_until_filter_change: 12,
      }),
    );
    await card.updateComplete;
    const overviewText = queryRequired(card, ".mv-metrics-grid").textContent ?? "";
    expect(overviewText).toContain("21.5");
    expect(overviewText).toContain("52%");
    expect(overviewText).toContain("685\u00a0ppm");
    expect(overviewText).toContain("Filter: 12 d");
    expect(overviewText).not.toContain("19.4");
    expect(overviewText).not.toContain("86%");
    expect(overviewText).not.toContain("Drying possible");

    // In full layout, healthy filter (> 14 d) is omitted (zero healthy filter footer bar);
    // kpi_mode="air_quality" renders only CO₂/VOC.
    card.setConfig({ unit: "slave_3", layout: "full", kpi_mode: "air_quality" });
    push(
      makeRoomPayload({
        supports_co2: true,
        co2_extract_air: 685,
        supports_voc: true,
        voc_supply_air: 310,
        days_until_filter_change: 22,
      }),
    );
    await card.updateComplete;
    const kpiRow = queryRequired(card, ".mv-kpi-row");
    expect(kpiRow.textContent).toContain("685\u00a0ppm");
    expect(kpiRow.textContent).toContain("310\u00a0ppm");
    expect(kpiRow.textContent).not.toContain("Filter: 22 d");
    expect(kpiRow.textContent).not.toContain("21.5");

    // Legacy show_kpis=false maps to kpi_mode="none" and omits KPI row completely when filter is healthy.
    card.setConfig({ unit: "slave_3", layout: "full", show_kpis: false });
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-kpi-row")).toBeNull();

    // When filter is <= 14 d with show_kpis=false, urgent filter warning still surfaces cleanly.
    push(makeRoomPayload({ days_until_filter_change: 10, filter_change_due: false }));
    await card.updateComplete;
    expect(queryRequired(card, ".mv-callouts-row .is-warn").textContent).toContain("Filter: 10 d");

    // filter_change_due=true with a unit_filter alert omits duplicate bottom filter chip.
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
    expect(shadowOf(card).querySelector(".mv-kpi-row")).toBeNull();

    // Full layout with kpi_mode="all" shows Outdoor temp inside metrics grid and keeps HRV < 75% neutral.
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
    const fullMetrics = queryRequired(card, ".mv-metrics-grid");
    expect(fullMetrics.textContent).toContain("6.2");
    expect(fullMetrics.textContent).not.toContain("Filter");
    const hrvMetric = Array.from(shadowOf(card).querySelectorAll(".mv-metric-item")).find((el) =>
      el.textContent?.includes("70%"),
    );
    expect(hrvMetric?.classList.contains("is-ok")).toBe(false);

    // filter_change_due=true with days=null and no unit_filter alert displays "Filter change due".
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
    // Header title link merges chevron inside <h2> and removes duplicate .mv-nav-btn box.
    expect(queryRequired(card, ".mv-alert-row-title").textContent?.trim()).toBe(
      "Frost protection active",
    );
    expect(shadowOf(card).querySelector("button.mv-alert-row")).not.toBeNull();
    expect(shadowOf(card).querySelector(".mv-nav-btn")).toBeNull();
    const titleLink = queryRequired<HTMLAnchorElement>(
      card,
      "h2.mv-room-heading a.mv-room-title-link",
    );
    expect(titleLink.getAttribute("title")).toBe("Open room view: Living Room");
    expect(titleLink.querySelector(".mv-room-title-chevron")).not.toBeNull();

    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    const nav = captureEvents(window, "location-changed");

    queryButton(card, ".mv-kpi-chip").click();
    queryButton(card, "button.mv-alert-row").click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "sensor.living_room_temp",
      "binary_sensor.living_frost",
    ]);

    titleLink.click();
    expect(nav.events).toHaveLength(1);
    expect(window.location.pathname).toContain("room-slave-2");

    // Once already on the room detail pathname, chevron hides and title falls back to more-info.
    card.requestUpdate();
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-room-title-link")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-room-title-chevron")).toBeNull();
    expect(
      shadowOf(card).querySelector("h2.mv-room-heading button.mv-room-title-btn"),
    ).not.toBeNull();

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

    // Offline unit suppresses running/active visual states, blank profile chip, blank alerts, and disables sliders cleanly.
    expect(shadowOf(card).querySelector(".mv-room-profile")).toBeNull();
    expect(queryRequired(card, ".mv-alert-stack").classList.contains("is-empty")).toBe(true);
    expect(queryRequired(card, ".mv-room-icon-badge").classList.contains("is-error")).toBe(true);
    const powerBtn = queryButton(card, ".mv-power-btn");
    expect(powerBtn.classList.contains("is-on")).toBe(false);
    expect(powerBtn.disabled).toBe(true);
    expect(shadowOf(card).querySelector(".mv-controls-row .is-active")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-split-slider-val")).toBeNull();
    const offlineSliders = querySliders(card);
    expect(offlineSliders.every((s) => s.measured === null && s.disabled && !s.showTicks)).toBe(
      true,
    );
    expect(offlineSliders[0].label).toBe("Supply");

    // Unavailable plain unit omits empty KPI/toolbar and renders muted hero + non-clickable alerts + static title when entities empty.
    push(
      makeRoomPayload({
        available: false,
        preset_options: [],
        sensor_control_options: [],
        operation_mode_options: [],
        time_program_entity_id: null,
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
        entities: {},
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
    expect(shadowOf(card).querySelector(".mv-room-title-btn")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-hero-value.is-muted")).not.toBeNull();

    // Partial toolbar combinations: presets-only (menu-only) and intensive-only.
    push(
      makeRoomPayload({
        preset_options: ["low", "medium", "high"],
        supports_intensive: false,
        sensor_control_options: [],
        operation_mode_options: [],
        time_program_entity_id: null,
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-controls-row").classList.contains("is-menu-only")).toBe(true);
    expect(shadowOf(card).querySelector(".mv-mode-trigger")).not.toBeNull();
    expect(shadowOf(card).querySelector(".mv-intensive-btn")).toBeNull();

    push(
      makeRoomPayload({
        preset_options: [],
        supports_intensive: true,
        sensor_control_options: [],
        operation_mode_options: [],
        time_program_entity_id: null,
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-controls-row").classList.contains("is-single-control")).toBe(
      true,
    );
    expect(shadowOf(card).querySelector(".mv-mode-trigger")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-intensive-btn")).not.toBeNull();

    // pending_balanced renders pulsing arrow transition inside <bdi dir="ltr">;
    // unverifiable write status renders inline without Retry button; measured divergence renders
    // both slider .measuredText and visible .mv-measured-note across full and compact layouts.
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
    expect(pendingHero.querySelector('bdi[dir="ltr"]')?.textContent).toBe("40 → 60");
    expect(pendingHero.classList.contains("mv-pending-pulse")).toBe(true);
    expect(queryRequired(card, ".mv-status-strip").textContent).toContain("Not verifiable");
    expect(shadowOf(card).querySelector(".mv-write-retry-btn")).toBeNull();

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
    const sliders = querySliders(card);
    expect(sliders[0].measuredText).toBe("Measured 28 m³/h");
    expect(sliders[1].measuredText).toBe("");
    expect(queryRequired(card, ".mv-measured-note").textContent).toContain(
      "Measured: 28/50\u00a0m³/h",
    );
    expect(queryRequired(card, ".mv-measured-note mv-tooltip")).not.toBeNull();

    // Compact layout also renders the visible measured note alongside slider measuredText.
    card.setConfig({ unit: "slave_2", layout: "compact" });
    await card.updateComplete;
    expect(queryRequired(card, ".mv-measured-note").textContent).toContain(
      "Measured: 28/50\u00a0m³/h",
    );
    expect(querySliders(card)[0].measuredText).toBe("Measured 28 m³/h");

    // Automated modes enable autoModulated hatching on sliders even when level_source is "target".
    push(
      makeRoomPayload({
        operation_mode: "co2_control",
        level_source: "target",
        supply_level: 50,
        extract_level: 50,
        supply_measured: 50,
        extract_measured: 50,
      }),
    );
    await card.updateComplete;
    expect(querySliders(card).every((slider) => slider.autoModulated)).toBe(true);
  });

  it("renders single-signal offline states for gateway outage, single-unit offline, and headerless fallback", async () => {
    const { card, push } = await mountSubscribedRoomCard(
      {
        available: false,
        gateway_connected: false,
        alerts: [],
      },
      { unit: "slave_2", layout: "compact", show_header: true },
    );

    // Compact layout during gateway outage stays calm (grey tone, off badge, neutral header status chip, disabled toolbar trigger, calm "— m³/h" hero).
    expect(shadowOf(card).querySelector("ha-card.tone-grey")).not.toBeNull();
    expect(shadowOf(card).querySelector(".mv-room-icon-badge.is-off")).not.toBeNull();
    expect(queryRequired(card, ".mv-room-icon-badge ha-icon").getAttribute("icon")).toBe(
      "mdi:lan-disconnect",
    );
    const compactStatusChip = queryRequired(card, ".mv-room-status-chip");
    expect(compactStatusChip.tagName).toBe("SPAN");
    expect(compactStatusChip.classList.contains("is-error")).toBe(false);
    expect(compactStatusChip.textContent).toContain("Gateway offline");
    expect(queryButton(card, ".mv-mode-trigger").disabled).toBe(true);
    expect(queryButton(card, ".mv-mode-trigger").textContent).not.toContain("Gateway offline");
    expect(queryRequired(card, ".mv-hero-value [aria-hidden='true']").textContent).toBe("—");
    expect(queryRequired(card, ".mv-hero-value .mv-sr-only").textContent?.trim()).toBe(
      "Gateway offline",
    );
    const heroUnit = queryRequired(card, ".mv-hero-unit");
    expect(heroUnit.textContent).toBe("m³/h");
    expect(heroUnit.getAttribute("aria-hidden")).toBe("true");
    expect(shadowOf(card).querySelectorAll(".mv-alert-row")).toHaveLength(0);

    // Full layout during gateway outage keeps prominent red tone + full-contrast static error chip.
    card.setConfig({ unit: "slave_2", layout: "full", show_header: true });
    await card.updateComplete;
    expect(shadowOf(card).querySelector("ha-card.tone-red")).not.toBeNull();
    expect(shadowOf(card).querySelector(".mv-room-icon-badge.is-error")).not.toBeNull();
    const fullOfflineChip = queryRequired(card, ".mv-room-status-chip.is-error");
    expect(fullOfflineChip.tagName).toBe("SPAN");
    expect(fullOfflineChip.textContent).toContain("Gateway offline");
    expect(shadowOf(card).querySelectorAll(".mv-alert-row")).toHaveLength(0);

    // Single-unit offline with header hides duplicate unit_offline alert row (shown in static header chip).
    push(
      makeRoomPayload({
        available: false,
        gateway_connected: true,
        alerts: [
          makeAlertItem({
            code: "unit_offline",
            severity: "error",
            title: "Living Room unavailable",
          }),
        ],
      }),
    );
    await card.updateComplete;
    const singleOfflineChip = queryRequired(card, ".mv-room-status-chip.is-error");
    expect(singleOfflineChip.tagName).toBe("SPAN");
    expect(singleOfflineChip.textContent).toContain("Unavailable");
    expect(shadowOf(card).querySelectorAll(".mv-alert-row")).toHaveLength(0);

    // Headerless single-unit offline keeps unit_offline alert row.
    card.setConfig({ unit: "slave_2", layout: "full", show_header: false });
    await card.updateComplete;
    expect(shadowOf(card).querySelectorAll(".mv-alert-row")).toHaveLength(1);
    expect(queryRequired(card, ".mv-alert-row").textContent).toContain("unavailable");

    // Headerless gateway outage prepends synthetic gateway_offline alert row.
    push(makeRoomPayload({ available: false, gateway_connected: false, alerts: [] }));
    await card.updateComplete;
    expect(shadowOf(card).querySelectorAll(".mv-alert-row")).toHaveLength(1);
    expect(queryRequired(card, ".mv-alert-row").textContent).toContain("Gateway offline");

    // Split-brain payload (gateway_connected=false while room still reports available=true):
    // closes open mode menu, renders static header status chip, disables all controls, hides unit from SR, and shows headerless fallback.
    card.setConfig({ unit: "slave_2", layout: "full", show_header: true });
    push(
      makeRoomPayload({
        available: true,
        gateway_connected: true,
        supply_level: 50,
        extract_level: 50,
        supply_measured: 50,
        extract_measured: 50,
        operation_mode_options: ["inactive", "humidity_control", "co2_control"],
      }),
    );
    await card.updateComplete;
    const liveTrigger = queryRequired<HTMLButtonElement>(card, "button.mv-mode-trigger");
    liveTrigger.click();
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-mode-menu")).not.toBeNull();

    push(
      makeRoomPayload({
        available: true,
        gateway_connected: false,
        supply_level: 50,
        extract_level: 50,
        supply_measured: 50,
        extract_measured: 50,
        operation_mode_options: ["inactive", "humidity_control", "co2_control"],
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-mode-menu")).toBeNull();
    expect(queryButton(card, "button.mv-mode-trigger").disabled).toBe(true);
    expect(queryRequired(card, "span.mv-room-status-chip.is-error").textContent).toContain(
      "Gateway offline",
    );
    expect(queryRequired<HTMLButtonElement>(card, ".mv-power-btn").disabled).toBe(true);
    for (const slider of querySliders(card)) {
      expect(slider.disabled).toBe(true);
    }
    expect(queryRequired(card, ".mv-hero-unit").getAttribute("aria-hidden")).toBe("true");
    card.setConfig({ unit: "slave_2", layout: "full", show_header: false });
    await card.updateComplete;
    expect(queryRequired(card, ".mv-alert-row").textContent).toContain("Gateway offline");
  });

  it("pairs airflow hero label with right-aligned readout inside the airflow block", async () => {
    const { card, push } = await mountSubscribedRoomCard(
      {
        supply_level: 30,
        extract_level: 30,
        supply_measured: 30,
        extract_measured: 30,
      },
      { unit: "slave_2", layout: "full", show_header: true },
    );
    const block = queryRequired(card, ".mv-airflow-block");
    expect(block.querySelector(".mv-hero-row")).not.toBeNull();
    expect(block.querySelector(".mv-slider-section")).not.toBeNull();
    expect(queryRequired(card, ".mv-hero-label").textContent?.trim()).toBe("Airflow · Balanced");
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("30");

    // Stopped unit shows plain "Airflow" label without "Balanced".
    push(
      makeRoomPayload({
        supply_level: 0,
        extract_level: 0,
        supply_measured: 0,
        extract_measured: 0,
        operation_mode: "off",
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-hero-label").textContent?.trim()).toBe("Airflow");

    // Linked-but-unbalanced unit renders one-tap Balance (55) inline in the hero row (zero extra status-strip row).
    push(
      makeRoomPayload({
        airflow_linked: true,
        supply_level: 70,
        extract_level: 40,
        supply_measured: 70,
        extract_measured: 40,
        operation_mode: "unbalanced",
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-hero-label")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-status-strip")).toBeNull();
    expect(queryRequired(card, ".mv-hero-status-slot .mv-balance-apply-btn").textContent).toContain(
      "Balance (55)",
    );

    // True split unbalanced mode replaces the quiet label with the balance chip.
    push(
      makeRoomPayload({
        airflow_linked: false,
        supply_level: 70,
        extract_level: 40,
        supply_measured: 70,
        extract_measured: 40,
        operation_mode: "unbalanced",
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-hero-label")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-balance-chip")).not.toBeNull();
  });

  it("suppresses transient measured-flow divergence during committed hold and post-write ramp grace", async () => {
    vi.useFakeTimers();
    try {
      const startMs = Date.parse("2026-12-31T01:00:00.000Z");
      vi.setSystemTime(startMs);

      const { card, push } = await mountSubscribedRoomCard(
        {
          server_now_utc: new Date(startMs).toISOString(),
          supply_level: 30,
          extract_level: 30,
          supply_measured: 30,
          extract_measured: 30,
          write_status: null,
          write_status_at: null,
        },
        { unit: "slave_2", layout: "full", show_header: true },
      );

      // 1. Commit a slider change from 30 -> 50 before server pushes write_status="pending":
      // _committedTarget holds 50 while measured is still 30 — measured divergence must NOT flicker in.
      const sliders = querySliders(card);
      sliders[0].dispatchEvent(
        new CustomEvent("airflow-commit", {
          detail: { value: 50 },
          bubbles: true,
          composed: true,
        }),
      );
      await settle(card);
      expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("50");
      expect(querySliders(card)[0].measuredText).toBe("");

      // 2. Server confirms target 50 while measured airflow is still ramping at 30.
      push(
        makeRoomPayload({
          server_now_utc: new Date(startMs).toISOString(),
          supply_level: 50,
          extract_level: 50,
          supply_measured: 30,
          extract_measured: 30,
          write_status: "confirmed",
          write_status_at: new Date(startMs).toISOString(),
        }),
      );
      await card.updateComplete;
      expect(querySliders(card)[0].measuredText).toBe("");

      // Even after the 4s confirmed chip clears (t = 10s), ramp grace keeps measured divergence hidden.
      vi.advanceTimersByTime(10_000);
      await card.updateComplete;
      expect(shadowOf(card).querySelector(".mv-hero-write-chip")).toBeNull();
      expect(querySliders(card)[0].measuredText).toBe("");

      // 3. Once the 30s ramp grace expires and measured STILL diverges (e.g. frost/minimum clamp),
      // slider measuredText calmly surfaces (and tile layout shows .mv-measured-note).
      vi.advanceTimersByTime(21_000);
      await card.updateComplete;
      expect(querySliders(card)[0].measuredText).toContain("30");
      card.setConfig({ unit: "slave_2", layout: "tile" });
      await card.updateComplete;
      const note = queryRequired(card, ".mv-measured-note");
      expect(note.textContent).toContain("30");
    } finally {
      vi.useRealTimers();
    }
  });

  it("renders calm startup initializing state across full, headerless, and tile layouts while keeping controls disabled and gateway-offline priority", async () => {
    const initPayload = makeRoomPayload({
      available: false,
      initializing: true,
      gateway_connected: true,
      supply_level: null,
      extract_level: null,
      supply_measured: null,
      extract_measured: null,
      time_program_entity_id: "switch.living_time_program",
      time_program_active: false,
      alerts: [],
    });

    const { card, push } = await mountSubscribedRoomCard(initPayload, {
      unit: "slave_2",
      layout: "full",
      show_header: true,
    });

    // 1. Full layout: calm grey tone, off icon badge, progress-clock rotor & muted neutral mode chip.
    expect(queryRequired(card, "ha-card").classList.contains("tone-grey")).toBe(true);
    expect(queryRequired(card, ".mv-room-icon-badge").classList.contains("is-off")).toBe(true);
    expect(queryRequired(card, ".mv-fan-rotor").getAttribute("icon")).toBe("mdi:progress-clock");
    const modeChip = queryRequired(card, ".mv-room-header-end .mv-chip");
    expect(modeChip.classList.contains("is-error")).toBe(false);
    expect(modeChip.classList.contains("is-muted")).toBe(true);
    expect(modeChip.textContent).toContain("Initializing…");
    expect(modeChip.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:progress-clock");

    // Hero readout shows muted em-dash + aria-hidden unit + sr-only "Initializing…".
    expect(queryRequired(card, ".mv-hero-value").classList.contains("is-muted")).toBe(true);
    expect(queryRequired(card, ".mv-hero-value .mv-sr-only").textContent?.trim()).toBe(
      "Initializing…",
    );
    expect(queryRequired(card, ".mv-hero-unit").getAttribute("aria-hidden")).toBe("true");

    // All interactive controls remain cleanly disabled.
    expect(queryButton(card, ".mv-power-btn").disabled).toBe(true);
    expect(queryButton(card, ".mv-mode-trigger").disabled).toBe(true);
    expect(queryButton(card, ".mv-intensive-btn").disabled).toBe(true);
    for (const slider of querySliders(card)) {
      expect(slider.disabled).toBe(true);
    }

    // 2. Headerless fallback (`show_header: false`): calm info alert row with progress-clock icon.
    card.setConfig({ unit: "slave_2", layout: "full", show_header: false });
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-card-header")).toBeNull();
    const infoAlert = queryRequired(card, ".mv-alert-row.sev-info");
    expect(infoAlert.textContent).toContain("Initializing…");
    expect(infoAlert.querySelector(".mv-alert-row-icon")?.getAttribute("icon")).toBe(
      "mdi:progress-clock",
    );
    expect(shadowOf(card).querySelector(".mv-alert-row.sev-error")).toBeNull();

    // 3. Tile layout: calm grey tone, muted Initializing… label, no alert badge.
    card.setConfig({ unit: "slave_2", layout: "tile", show_header: true });
    await card.updateComplete;
    expect(queryRequired(card, "ha-card").classList.contains("tone-grey")).toBe(true);
    expect(queryRequired(card, ".mv-tile-icon").classList.contains("is-off")).toBe(true);
    expect(queryRequired(card, ".mv-fan-rotor").getAttribute("icon")).toBe("mdi:progress-clock");
    const tileMode = queryRequired(card, ".mv-tile-mode-chip");
    expect(tileMode.classList.contains("is-muted")).toBe(true);
    expect(tileMode.classList.contains("is-error")).toBe(false);
    expect(tileMode.textContent).toContain("Initializing…");
    expect(shadowOf(card).querySelector(".mv-tile-alert")).toBeNull();

    // 4. Gateway disconnect overrides initializing in both full and headerless layouts.
    card.setConfig({ unit: "slave_2", layout: "full", show_header: false });
    push(makeRoomPayload({ ...initPayload, gateway_connected: false }));
    await card.updateComplete;
    expect(queryRequired(card, "ha-card").classList.contains("tone-red")).toBe(true);
    expect(queryRequired(card, ".mv-alert-row.sev-error").textContent).toContain("Gateway offline");
    expect(queryRequired(card, ".mv-hero-value .mv-sr-only").textContent?.trim()).toBe(
      "Gateway offline",
    );

    // Existing gateway_offline / unit_initializing alerts are not duplicated when show_header is false.
    push(
      makeRoomPayload({
        ...initPayload,
        gateway_connected: false,
        alerts: [
          makeAlertItem({
            code: "gateway_offline",
            severity: "error",
            title: "Gateway offline",
          }),
        ],
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelectorAll(".mv-alert-row.sev-error")).toHaveLength(1);

    push(
      makeRoomPayload({
        ...initPayload,
        gateway_connected: true,
        alerts: [
          makeAlertItem({
            code: "unit_initializing",
            severity: "info",
            title: "Initializing…",
          }),
        ],
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelectorAll(".mv-alert-row.sev-info")).toHaveLength(1);

    // Headerless power button invokes toggle power cleanly when unit comes back online.
    push(makeRoomPayload({ supply_level: 40, extract_level: 40, operation_mode: "manual" }));
    await card.updateComplete;
    queryButton(card, ".mv-hero-end .mv-power-btn").click();
    await settle(card);
    expect(shadowOf(card).querySelector(".mv-hero-end .mv-power-btn")).not.toBeNull();

    // When already on the configured navigation_path, title renders as more-info button instead of a link.
    const prevPath = window.location.pathname;
    try {
      window.history.replaceState(null, "", "/room-slave-2");
      card.setConfig({
        unit: "slave_2",
        layout: "full",
        show_header: true,
        navigation_path: "room-slave-2",
      });
      await card.updateComplete;
      expect(shadowOf(card).querySelector(".mv-room-title-link")).toBeNull();
      expect(shadowOf(card).querySelector(".mv-room-title-btn")).not.toBeNull();
    } finally {
      window.history.replaceState(null, "", prevPath || "/");
    }

    // Disconnecting hass clears previews and safely no-ops any direct airflow send.
    card.hass = null;
    await card.updateComplete;
    await (
      card as unknown as { _sendAirflow: (d: unknown, s: number, e: number) => Promise<void> }
    )._sendAirflow(makeRoomPayload(), 50, 50);
  });

  it("exposes Configure schedule as keyboard-reachable menuitem, re-selects presets under unbalanced/external-override, and unchecks Manual during external override or unknown targets", async () => {
    const { card, push, callService } = await mountSubscribedRoomCard(
      {
        preset_mode: "medium",
        supply_level: 30,
        extract_level: 30,
        operation_mode: "manual",
        time_program_entity_id: "switch.living_time_program",
        time_program_active: true,
      },
      { unit: "slave_2", layout: "full", navigation_path: "room-slave-2" },
    );

    // 1) "Configure schedule" is a proper role="menuitem" reachable via End/ArrowDown and activatable with Enter.
    const trigger = queryButton(card, ".mv-mode-trigger");
    trigger.click();
    await card.updateComplete;

    const menu = queryRequired(card, '.mv-mode-menu[role="menu"]');
    const configLink = queryRequired<HTMLAnchorElement>(
      card,
      ".mv-mode-menu .mv-room-menu-footer-link",
    );
    expect(configLink.getAttribute("role")).toBe("menuitem");
    expect(configLink.classList.contains("mv-menu-item")).toBe(true);
    expect(menu.querySelector(".mv-menu-footer")).toBeNull();

    menu.dispatchEvent(
      new KeyboardEvent("keydown", { key: "End", bubbles: true, cancelable: true }),
    );
    expect(shadowOf(card).activeElement).toBe(configLink);

    const navEvents = captureEvents(window, "location-changed");
    menu.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
    await card.updateComplete;
    expect(navEvents.events).toHaveLength(1);
    expect(shadowOf(card).querySelector(".mv-mode-menu")).toBeNull();

    // 2) While unbalanced (supply != extract), clicking the unchecked preset_mode still calls select.select_option.
    callService.mockReset();
    push(
      makeRoomPayload({
        preset_mode: "medium",
        operation_mode: "unbalanced",
        airflow_linked: false,
        supply_level: 60,
        extract_level: 30,
        supply_measured: 60,
        extract_measured: 30,
      }),
    );
    await card.updateComplete;
    trigger.click();
    await card.updateComplete;
    const unbalancedMed = queryButtonByText(card, ".mv-mode-menu .mv-menu-item", "Medium");
    expect(unbalancedMed.getAttribute("aria-checked")).toBe("false");
    unbalancedMed.click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("select", "select_option", {
      entity_id: "select.living_preset",
      option: "medium",
    });

    // 3) Under external_override_active, Manual is unchecked AND clicking the unchecked preset re-sends select.select_option.
    callService.mockReset();
    push(
      makeRoomPayload({
        preset_mode: "medium",
        operation_mode: "manual",
        external_override_active: true,
        supply_level: 80,
        extract_level: 80,
      }),
    );
    await card.updateComplete;
    trigger.click();
    await card.updateComplete;
    expect(
      queryButtonByText(card, ".mv-mode-menu .mv-menu-item", "Manual").getAttribute("aria-checked"),
    ).toBe("false");
    const overrideMed = queryButtonByText(card, ".mv-mode-menu .mv-menu-item", "Medium");
    expect(overrideMed.getAttribute("aria-checked")).toBe("false");
    overrideMed.click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("select", "select_option", {
      entity_id: "select.living_preset",
      option: "medium",
    });

    // 4) With unknown supply/extract targets (both null), Manual is unchecked.
    push(
      makeRoomPayload({
        preset_mode: null,
        operation_mode: "manual",
        external_override_active: false,
        supply_level: null,
        extract_level: null,
        supply_measured: null,
        extract_measured: null,
      }),
    );
    await card.updateComplete;
    trigger.click();
    await card.updateComplete;
    expect(
      queryButtonByText(card, ".mv-mode-menu .mv-menu-item", "Manual").getAttribute("aria-checked"),
    ).toBe("false");
  });
});
