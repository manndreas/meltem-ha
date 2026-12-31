import { afterEach, describe, expect, it, vi } from "vitest";

import { MeltemIntegrationSettingsCard } from "../src/cards/integration_settings/integration-settings-card.ts";
import { defineElementOnce } from "../src/registry.ts";
import {
  DEVICE_CONFIG_SELECT_UNIT_EVENT,
  type DeviceConfigSelectUnitDetail,
  WS_COMMANDS,
} from "../src/shared/ws_commands.ts";
import type {
  DeviceConfigHubPayload,
  HomeAssistant,
  IntegrationSettingsPayload,
  SetIntegrationSettingsResponsePayload,
} from "../src/types.ts";
import { makeDeviceConfigHubPayload, makeDeviceConfigHubUnit } from "./helpers/fixtures.ts";
import { makeMockHass } from "./helpers/hass.ts";

const TAG = "meltem-integration-settings-card-test";
defineElementOnce(TAG, class extends MeltemIntegrationSettingsCard {});

function makePayload(
  overrides: Partial<IntegrationSettingsPayload> = {},
): IntegrationSettingsPayload {
  return {
    found: true,
    language: "de",
    server_now_utc: "2026-12-31T18:00:00Z",
    entry_id: "entry_1",
    can_manage: true,
    integration_url: "/config/integrations/integration/meltem_ventilation",
    show_sidebar_dashboard: true,
    room_sort_mode: "floor_and_name",
    room_order: [],
    living_area_m2: 140,
    din_insulation_level: "high",
    planner_moisture_protection_m3h: null,
    planner_reduced_m3h: null,
    planner_nominal_m3h: null,
    planner_intensive_m3h: null,
    resolved_nominal_m3h: 132.8,
    outdoor_temperature_entity: "sensor.outdoor_temp",
    filter_check_mode: "half_year",
    filter_check_days: 182,
    filter_heating_season_hint: true,
    max_requests_per_second: 4.0,
    min_requests_per_second: 0.5,
    max_requests_per_second_limit: 10.0,
    rooms: [
      {
        key: "living",
        name: "Wohnzimmer",
        slave: 2,
        floor_name: "Erdgeschoss",
        has_humidity_sensor: true,
        volume_m3: 80,
        surface_temperature_entity: null,
      },
      {
        key: "bath",
        name: "Badezimmer",
        slave: 5,
        floor_name: "Obergeschoss",
        has_humidity_sensor: true,
        volume_m3: 25,
        surface_temperature_entity: null,
      },
    ],
    ...overrides,
  };
}

function mountCard(hass: HomeAssistant, config: Record<string, unknown> = {}) {
  const el = document.createElement(TAG) as MeltemIntegrationSettingsCard;
  el.setConfig({ show_header: true, language: "de", ...config });
  el.hass = hass;
  document.body.append(el);
  return el;
}

afterEach(() => {
  document.body.innerHTML = "";
  localStorage.clear();
});

describe("MeltemIntegrationSettingsCard", () => {
  it("renders 4 collapsed flat hairline disclosures with live summaries", async () => {
    const payload = makePayload();
    const hass = makeMockHass({
      callWS: async () => payload,
      states: {
        "sensor.outdoor_temp": {
          state: "8.2",
          attributes: { device_class: "temperature", friendly_name: "Außen" },
        },
      },
    });
    const card = mountCard(hass);
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll(".ig-disclosure-btn").length).toBe(4);
    });
    const buttons = Array.from(
      card.shadowRoot!.querySelectorAll<HTMLButtonElement>(".ig-disclosure-btn"),
    );
    expect(buttons.every((b) => b.getAttribute("aria-expanded") === "false")).toBe(true);
    expect(buttons[0].textContent).toContain("Etage & Name");
    expect(buttons[1].textContent).toContain("140");
    expect(buttons[1].textContent).toContain("132,8");
    expect(buttons[2].textContent).toContain("182");
    expect(buttons[3].textContent).toContain("4,0");
  });

  it("reorders rooms, switches to custom mode, saves via WS, and shows reload hint", async () => {
    const initial = makePayload();
    const savedPayload = makePayload({
      room_sort_mode: "custom",
      room_order: ["bath", "living"],
      rooms: [initial.rooms[1], initial.rooms[0]],
    });
    const calls: Record<string, unknown>[] = [];
    const hass = makeMockHass({
      callWS: async (msg) => {
        calls.push(msg);
        if (msg.type === WS_COMMANDS.setIntegrationSettings) {
          const resp: SetIntegrationSettingsResponsePayload = {
            settings: savedPayload,
            changed: true,
            dashboard_reload_recommended: true,
          };
          return resp;
        }
        return initial;
      },
    });
    const card = mountCard(hass);
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".ig-disclosure-btn")).not.toBeNull();
    });

    // Open Dashboard & Room Order section
    card.shadowRoot!.querySelectorAll<HTMLButtonElement>(".ig-disclosure-btn")[0].click();
    await card.updateComplete;

    // Move second room ("Badezimmer") up
    const moveUpButtons = card.shadowRoot!.querySelectorAll<HTMLButtonElement>(".ig-move-btn");
    // Index 0 = Wohnzimmer up (disabled), 1 = Wohnzimmer down, 2 = Badezimmer up
    moveUpButtons[2].click();
    await card.updateComplete;

    // Save bar appears
    const saveBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(".mv-btn-primary");
    expect(saveBtn).not.toBeNull();
    saveBtn!.click();

    await vi.waitFor(() => {
      expect(calls.some((c) => c.type === WS_COMMANDS.setIntegrationSettings)).toBe(true);
    });
    const setCall = calls.find((c) => c.type === WS_COMMANDS.setIntegrationSettings);
    expect(setCall?.settings).toEqual({
      room_sort_mode: "custom",
      room_order: ["bath", "living"],
    });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.textContent).toContain("Neu laden");
    });
  });

  it("renders read-only banner and disables inputs for non-admin users", async () => {
    const payload = makePayload({ can_manage: false, integration_url: null });
    const hass = makeMockHass({ callWS: async () => payload });
    const card = mountCard(hass);
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-alert-row")).not.toBeNull();
    });
    expect(card.shadowRoot!.textContent).toContain("Administratorrechte");

    // Expand all sections and check inputs/switches are disabled
    card.shadowRoot!.querySelector<HTMLButtonElement>(".ig-toolbar-btn")!.click();
    await card.updateComplete;
    const inputs = Array.from(
      card.shadowRoot!.querySelectorAll<HTMLInputElement>("input, select, button[role='switch']"),
    );
    expect(inputs.length).toBeGreaterThan(0);
    expect(inputs.every((el) => el.disabled)).toBe(true);
  });

  it("persists disclosure open state in localStorage across remounts", async () => {
    const payload = makePayload();
    const hass = makeMockHass({ callWS: async () => payload });
    const card1 = mountCard(hass);
    await vi.waitFor(() => {
      expect(card1.shadowRoot?.querySelectorAll(".ig-disclosure-btn").length).toBe(4);
    });
    card1.shadowRoot!.querySelectorAll<HTMLButtonElement>(".ig-disclosure-btn")[2].click();
    await card1.updateComplete;
    card1.remove();

    const card2 = mountCard(hass);
    await vi.waitFor(() => {
      const btns = card2.shadowRoot?.querySelectorAll<HTMLButtonElement>(".ig-disclosure-btn");
      expect(btns?.[2]?.getAttribute("aria-expanded")).toBe("true");
      expect(btns?.[0]?.getAttribute("aria-expanded")).toBe("false");
    });
  });

  it("renders workspace tree navigation, preserves dirty state across sections, and switches room tabs", async () => {
    const payload = makePayload();
    const hubPayload: DeviceConfigHubPayload = makeDeviceConfigHubPayload({
      language: "de",
      units: [
        makeDeviceConfigHubUnit({
          key: "living",
          name: "Wohnzimmer",
          schedule_count: 4,
          differs_from_majority: false,
        }),
        makeDeviceConfigHubUnit({
          key: "bath",
          name: "Badezimmer",
          schedule_count: 2,
          differs_from_majority: true,
        }),
      ],
    });
    const hass = makeMockHass({
      callWS: async (msg) => {
        if (msg.type === WS_COMMANDS.deviceConfigHub) return hubPayload;
        return payload;
      },
    });
    const card = mountCard(hass, { layout: "workspace", room_navigation_enabled: true });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".ig-ws-sidebar")).not.toBeNull();
    });

    const root = card.shadowRoot!;
    // 4 integration buttons + 1 hub button + 2 room buttons = 7 nav buttons
    expect(root.querySelectorAll(".ig-ws-nav-btn").length).toBe(7);

    // Toggle sidebar switch on Dashboard -> dirty dot + sticky save bar
    root.querySelector<HTMLButtonElement>('button[role="switch"]')!.click();
    await card.updateComplete;
    expect(root.querySelector(".ig-ws-save-bar")).not.toBeNull();
    expect(root.querySelector(".ig-dirty-dot")).not.toBeNull();

    // Switch to Filters in tree -> draft & save bar stay intact
    const navButtons = Array.from(root.querySelectorAll<HTMLButtonElement>(".ig-ws-nav-btn"));
    navButtons[2].click();
    await card.updateComplete;
    expect(root.querySelector(".ig-ws-detail-title")?.textContent).toContain("Filterwartung");
    expect(root.querySelector(".ig-ws-save-bar")).not.toBeNull();

    // Switch to Hub via tree, then simulate hub row selection event -> opens room with tabs
    navButtons[4].click();
    await card.updateComplete;
    expect(root.querySelector("mv-embedded-card-host")).not.toBeNull();

    const detail: DeviceConfigSelectUnitDetail = {
      unitKey: "bath",
      entryId: "entry_1",
      force: false,
      checkOnly: false,
      handled: false,
    };
    window.dispatchEvent(new CustomEvent(DEVICE_CONFIG_SELECT_UNIT_EVENT, { detail }));
    expect(detail.handled).toBe(true);
    await card.updateComplete;

    // Auto-Collapse tree expands ONLY Badezimmer with its 7 subpages (no tabs, no accordions)
    expect(root.querySelector(".ig-ws-crumb-room")?.textContent).toBe("Badezimmer");
    expect(root.querySelector(".ig-ws-detail-title")?.textContent).toBe("Tastenfeld & Intensiv");
    const subpages = Array.from(root.querySelectorAll<HTMLButtonElement>(".ig-ws-subpage-btn"));
    expect(subpages.length).toBe(7);
    expect(subpages[0].classList.contains("is-active")).toBe(true);
    expect(subpages[5].textContent).toContain("Externer 230-V-Eingang");
    expect(subpages[6].textContent).toContain("Wochenzeitprogramm");
    expect(subpages[6].textContent).toContain("2");

    // Click Weekly schedule subpage
    subpages[6].click();
    await card.updateComplete;
    expect(subpages[6].classList.contains("is-active")).toBe(true);
    expect(root.querySelector(".ig-ws-detail-title")?.textContent).toBe("Wochenzeitprogramm");

    // Clicking Wohnzimmer auto-collapses Badezimmer and preserves the selected subpage
    const roomButtons = Array.from(root.querySelectorAll<HTMLButtonElement>(".ig-ws-room-btn"));
    roomButtons[0].click();
    await card.updateComplete;
    expect(roomButtons[0].getAttribute("aria-expanded")).toBe("true");
    expect(roomButtons[1].getAttribute("aria-expanded")).toBe("false");
    expect(root.querySelector(".ig-ws-crumb-room")?.textContent).toBe("Wohnzimmer");
    expect(root.querySelector(".ig-ws-detail-title")?.textContent).toBe("Wochenzeitprogramm");
  });
});
