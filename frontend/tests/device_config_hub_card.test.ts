import { afterEach, describe, expect, it, vi } from "vitest";

import { MeltemDeviceConfigHubCard } from "../src/cards/device_config_hub/device-config-hub-card.ts";
import { MeltemScheduleCard } from "../src/cards/schedule/schedule-card.ts";
import { MeltemUnitSettingsCard } from "../src/cards/unit_settings/unit-settings-card.ts";
import type { DeviceConfigHubPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import {
  DEVICE_CONFIG_SELECT_UNIT_EVENT,
  type DeviceConfigSelectUnitDetail,
  WS_COMMANDS,
} from "../src/shared/ws_commands.ts";
import {
  makeDeviceConfigHubPayload,
  makeDeviceConfigHubUnit,
  makeUnitSchedulePayload,
  makeUnitSettingsPayload,
} from "./helpers/fixtures.ts";
import {
  captureEvents,
  createDeferred,
  makeMockHass,
  makeSubHass,
  mockCallWS,
} from "./helpers/hass.ts";

const HUB_TAG = "mv-unit-device-config-hub-card";
const SETTINGS_TAG = "mv-unit-hub-sibling-settings-card";
const SCHEDULE_TAG = "mv-unit-hub-sibling-schedule-card";

defineElementOnce(HUB_TAG, MeltemDeviceConfigHubCard);
defineElementOnce(SETTINGS_TAG, MeltemUnitSettingsCard);
defineElementOnce(SCHEDULE_TAG, MeltemScheduleCard);

function mountHubCard(
  config: Record<string, unknown> = { show_header: true },
  hass = makeMockHass({ callWS: async () => makeDeviceConfigHubPayload() }),
): MeltemDeviceConfigHubCard {
  const el = document.createElement(HUB_TAG) as MeltemDeviceConfigHubCard;
  el.setConfig(config);
  el.hass = hass;
  document.body.appendChild(el);
  return el;
}

afterEach(() => {
  document.body.innerHTML = "";
});

describe("MeltemDeviceConfigHubCard rendering, sibling handshake & admin workflows", () => {
  it("renders loading skeleton, error retry, empty states, and clean comparison matrix", async () => {
    const pending = createDeferred<DeviceConfigHubPayload>();
    const callWS = mockCallWS(() => pending.promise);
    const card = mountHubCard({ show_header: true, entry_id: "gw_1" }, makeMockHass({ callWS }));
    await card.updateComplete;

    expect(callWS).toHaveBeenCalledWith({
      type: WS_COMMANDS.deviceConfigHub,
      entry_id: "gw_1",
      language: "en",
    });
    expect(card.shadowRoot?.querySelector(".mv-skeleton")).not.toBeNull();

    pending.reject(new Error("Hub WS down"));
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain("Hub WS down");
    });

    // Retry recovers and renders empty state when units array is empty.
    const recoverPayload = makeDeviceConfigHubPayload({ units: [] });
    const recoverCall = mockCallWS(async () => recoverPayload);
    card.hass = makeMockHass({ callWS: recoverCall });
    card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-retry-btn")?.click();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });
    card.remove();

    // Full multi-unit matrix with cross-room difference highlight and zero raw register numbers.
    const payload = makeDeviceConfigHubPayload({
      units: [
        makeDeviceConfigHubUnit({ key: "slave_2", name: "Living room" }),
        makeDeviceConfigHubUnit({
          key: "slave_3",
          name: "Bedroom",
          profile: "ii_f",
          profile_label: "M-WRG-II (-F)",
          medium_airflow: 20,
          intensive_airflow: 80,
          intensive_duration: 20,
          differs_from_majority: true,
          differing_columns: ["presets", "intensive"],
        }),
        makeDeviceConfigHubUnit({
          key: "slave_4",
          name: "Bath",
          profile: "s_plain",
          profile_label: "M-WRG-S",
          available: false,
          low_airflow: null,
          medium_airflow: null,
          high_airflow: null,
          schedule_synced: false,
          standby_close_flaps: false,
          filter_buzzer_enabled: false,
        }),
      ],
    });
    const fullCard = mountHubCard(
      { show_header: true },
      makeMockHass({ callWS: async () => payload }),
    );
    await vi.waitFor(() => {
      expect(fullCard.shadowRoot?.querySelectorAll("tbody tr.dc-row")).toHaveLength(3);
    });

    const root = fullCard.shadowRoot!;
    expect(root.querySelector(".mv-card-header h2.mv-card-title")?.textContent?.trim()).toBe(
      "Device settings & schedules",
    );
    expect(root.querySelector(".mv-card-header .mv-chip.is-warn")?.textContent).toContain(
      "1 room differs",
    );

    const rows = Array.from(root.querySelectorAll("tbody tr.dc-row"));
    expect(rows[0].classList.contains("is-selected")).toBe(true);
    expect(rows[0].querySelector("button.dc-row-btn")?.getAttribute("aria-pressed")).toBe("true");
    expect(rows[1].querySelectorAll(".dc-diff-chip")).toHaveLength(2);
    expect(rows[2].classList.contains("is-offline")).toBe(true);
    expect(rows[2].textContent).toContain("Unavailable");

    // Zero raw Modbus register addresses or tag numbers anywhere in rendered UI copy.
    const text = root.textContent ?? "";
    expect(text).not.toMatch(/\b4(?:09|11|20|90)\d{2}\b/);
    expect(text).not.toMatch(/\bTag\s+\d+\b/i);
  });

  it("hides admin Sync all and Align actions for non-admin users while keeping matrix inspection", async () => {
    const payload = makeDeviceConfigHubPayload({ can_manage: false });
    const card = mountHubCard({ show_header: true }, makeMockHass({ callWS: async () => payload }));
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector("table.dc-table")).not.toBeNull();
    });

    expect(card.shadowRoot?.querySelector(".dc-sync-btn")).toBeNull();
    expect(card.shadowRoot?.querySelector(".dc-align-toggle")).toBeNull();
    expect(card.shadowRoot?.querySelectorAll("tbody tr.dc-row")).toHaveLength(2);
  });

  it("coordinates unit selection with sibling Unit Settings and Schedule cards and protects unsaved drafts", async () => {
    const hubPayload = makeDeviceConfigHubPayload();
    const settingsByUnit: Record<string, ReturnType<typeof makeUnitSettingsPayload>> = {
      slave_2: makeUnitSettingsPayload({ unit_key: "slave_2", name: "Living room" }),
      slave_3: makeUnitSettingsPayload({ unit_key: "slave_3", name: "Bedroom" }),
    };
    const scheduleByUnit: Record<string, ReturnType<typeof makeUnitSchedulePayload>> = {
      slave_2: makeUnitSchedulePayload({ unit_key: "slave_2", name: "Living room" }),
      slave_3: makeUnitSchedulePayload({ unit_key: "slave_3", name: "Bedroom" }),
    };

    const hass = makeMockHass({
      callWS: async (msg) => {
        if (msg.type === WS_COMMANDS.deviceConfigHub) return hubPayload;
        if (msg.type === "meltem_ventilation/unit_settings") {
          const key = typeof msg.unit === "string" ? msg.unit : "slave_2";
          return settingsByUnit[key] ?? settingsByUnit.slave_2;
        }
        if (msg.type === WS_COMMANDS.unitSchedule) {
          const key = typeof msg.unit === "string" ? msg.unit : "slave_2";
          return scheduleByUnit[key] ?? scheduleByUnit.slave_2;
        }
        return {};
      },
    });

    const hub = mountHubCard({ show_header: true, room_navigation_enabled: true }, hass);
    const settings = document.createElement(SETTINGS_TAG) as MeltemUnitSettingsCard;
    settings.setConfig({ unit: "slave_2", sync_selected_unit: true });
    settings.hass = hass;
    document.body.appendChild(settings);

    const schedule = document.createElement(SCHEDULE_TAG) as MeltemScheduleCard;
    schedule.setConfig({ unit: "slave_2", sync_selected_unit: true });
    schedule.hass = hass;
    document.body.appendChild(schedule);

    await vi.waitFor(() => {
      expect(hub.shadowRoot?.querySelectorAll("button.dc-row-btn")).toHaveLength(2);
      expect(settings.shadowRoot?.querySelector(".mv-card-header")).not.toBeNull();
      expect(schedule.shadowRoot?.querySelector(".sc-add-btn")).not.toBeNull();
    });

    const nav = captureEvents(window, "location-changed");

    // 1. Clean switch updates both sibling cards and never triggers standalone room navigation.
    const rowBtns = hub.shadowRoot!.querySelectorAll<HTMLButtonElement>("button.dc-row-btn");
    rowBtns[1].click();
    await vi.waitFor(() => {
      expect(settings.shadowRoot?.textContent).toContain("Bedroom");
      expect(schedule.shadowRoot?.textContent).toContain("Bedroom");
    });
    expect(nav.events).toHaveLength(0);
    expect(rowBtns[1].getAttribute("aria-pressed")).toBe("true");

    // 2. Open an unsaved Schedule draft on Bedroom while Unit Settings is clean:
    // clicking Living room must cancel BEFORE Unit Settings switches away.
    schedule.shadowRoot!.querySelector<HTMLButtonElement>(".sc-add-btn")!.click();
    await schedule.updateComplete;
    expect(schedule.shadowRoot?.querySelector("form.sc-form-panel")).not.toBeNull();

    rowBtns[0].click();
    await hub.updateComplete;

    const confirmBar = hub.shadowRoot?.querySelector(".dc-discard-bar");
    expect(confirmBar).not.toBeNull();
    expect(confirmBar?.getAttribute("role")).toBe("region");
    const labelledBy = confirmBar?.getAttribute("aria-labelledby");
    expect(labelledBy).toBeTruthy();
    expect(hub.shadowRoot?.getElementById(labelledBy!)?.classList.contains("dc-confirm-text")).toBe(
      true,
    );
    expect(confirmBar?.textContent).toContain("Discard unsaved changes on Bedroom");
    expect(confirmBar?.textContent).toContain("Living room");
    // Both siblings stayed on Bedroom!
    expect(settings.shadowRoot?.textContent).toContain("Bedroom");
    expect(schedule.shadowRoot?.textContent).toContain("Bedroom");
    expect(rowBtns[1].getAttribute("aria-pressed")).toBe("true");

    // Pressing non-Escape key inside the confirmation bar leaves it open; Escape cancels without discarding the Schedule draft.
    confirmBar!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
    await hub.updateComplete;
    expect(hub.shadowRoot?.querySelector(".dc-discard-bar")).not.toBeNull();
    confirmBar!.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    await hub.updateComplete;
    expect(hub.shadowRoot?.querySelector(".dc-discard-bar")).toBeNull();
    expect(rowBtns[1].getAttribute("aria-pressed")).toBe("true");
    expect(schedule.shadowRoot?.querySelector("form.sc-form-panel")).not.toBeNull();

    // Re-trigger and click Cancel button -> stays on Bedroom with draft intact.
    rowBtns[0].click();
    await hub.updateComplete;
    hub.shadowRoot!.querySelector<HTMLButtonElement>(".dc-discard-cancel")!.click();
    await hub.updateComplete;
    expect(hub.shadowRoot?.querySelector(".dc-discard-bar")).toBeNull();
    expect(rowBtns[1].getAttribute("aria-pressed")).toBe("true");
    expect(schedule.shadowRoot?.querySelector("form.sc-form-panel")).not.toBeNull();

    // Re-trigger and click Discard & switch -> forces both siblings to Living room.
    rowBtns[0].click();
    await hub.updateComplete;
    hub.shadowRoot!.querySelector<HTMLButtonElement>(".dc-discard-confirm")!.click();
    await vi.waitFor(() => {
      expect(hub.shadowRoot?.querySelector(".dc-discard-bar")).toBeNull();
      expect(settings.shadowRoot?.textContent).toContain("Living room");
      expect(schedule.shadowRoot?.textContent).toContain("Living room");
      expect(schedule.shadowRoot?.querySelector("form.sc-form-panel")).toBeNull();
    });
    expect(rowBtns[0].getAttribute("aria-pressed")).toBe("true");
  });

  it("falls back to room navigation or more-info when standalone and hides footer sibling hint", async () => {
    const nav = captureEvents(window, "location-changed");
    const events = captureEvents<DeviceConfigSelectUnitDetail>(
      window,
      DEVICE_CONFIG_SELECT_UNIT_EVENT,
    );

    const card = mountHubCard(
      { show_header: true, room_navigation_enabled: true },
      makeMockHass({ callWS: async () => makeDeviceConfigHubPayload() }),
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll("button.dc-row-btn")).toHaveLength(2);
    });
    // Standalone hub (no sibling listener attached) hides the "Showing settings and schedule below" hint.
    expect(card.shadowRoot?.querySelector(".dc-selected-hint")).toBeNull();

    events.clear();
    card.shadowRoot!.querySelectorAll<HTMLButtonElement>("button.dc-row-btn")[1].click();
    await card.updateComplete;

    expect(events.events).toHaveLength(1);
    expect(events.events[0].handled).toBe(false);
    expect(window.location.pathname).toBe("/room-slave-3");
    expect(nav.events).toHaveLength(1);

    // With room_navigation_enabled: false, standalone row click falls back to hass-more-info for unit.entity_id.
    nav.clear();
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    card.setConfig({ show_header: true, room_navigation_enabled: false });
    await card.updateComplete;
    card.shadowRoot!.querySelectorAll<HTMLButtonElement>("button.dc-row-btn")[0].click();
    await card.updateComplete;
    expect(nav.events).toHaveLength(0);
    expect(moreInfo.events).toEqual([{ entityId: "fan.slave_2_supply_air" }]);
    expect(
      card
        .shadowRoot!.querySelectorAll<HTMLButtonElement>("button.dc-row-btn")[0]
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("executes Sync all, handles WS errors, and runs sequential Align to reference with Cancel", async () => {
    const wsCalls: Array<Record<string, unknown>> = [];
    const firstAlignGate = createDeferred<unknown>();
    let failSync = false;
    let alignSettingsCallCount = 0;

    const payload = makeDeviceConfigHubPayload({
      units: [
        makeDeviceConfigHubUnit({
          key: "slave_2",
          name: "Living room",
          profile: "ii_fc",
          profile_label: "M-WRG-II (-FC)",
        }),
        makeDeviceConfigHubUnit({
          key: "slave_3",
          name: "Bedroom",
          profile: "ii_f",
          profile_label: "M-WRG-II (-F)",
        }),
        makeDeviceConfigHubUnit({
          key: "slave_4",
          name: "Office",
          profile: "ii_plain",
          profile_label: "M-WRG-II",
        }),
      ],
    });

    const hass = makeMockHass({
      callWS: async (msg) => {
        wsCalls.push({ ...msg });
        if (msg.type === WS_COMMANDS.deviceConfigHub) return payload;
        if (msg.type === WS_COMMANDS.syncDeviceSettings) {
          if (failSync) throw new Error("Gateway busy");
          return { synced_tags: 78, synced_rooms: ["slave_2", "slave_3", "slave_4"] };
        }
        if (msg.type === WS_COMMANDS.copyDeviceSettings) {
          alignSettingsCallCount += 1;
          if (alignSettingsCallCount === 1) {
            await firstAlignGate.promise;
          }
          return { source_unit: msg.source_unit, results: [] };
        }
        if (msg.type === WS_COMMANDS.copySchedule) {
          return { source_unit: msg.source_unit, results: [] };
        }
        return {};
      },
    });

    const card = mountHubCard({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".dc-sync-btn")).not.toBeNull();
    });
    const root = card.shadowRoot!;

    // 1. Sync all success.
    root.querySelector<HTMLButtonElement>(".dc-sync-btn")!.click();
    await vi.waitFor(() => {
      expect(wsCalls.some((c) => c.type === WS_COMMANDS.syncDeviceSettings)).toBe(true);
      expect(root.querySelector(".dc-status-live")?.textContent).toContain("78");
    });

    // 2. Sync all error shows dismissible alert banner.
    failSync = true;
    root.querySelector<HTMLButtonElement>(".dc-sync-btn")!.click();
    await vi.waitFor(() => {
      expect(root.querySelector(".dc-action-error")?.textContent).toContain("Gateway busy");
    });
    root.querySelector<HTMLButtonElement>(".dc-action-error .mv-retry-btn")!.click();
    await card.updateComplete;
    expect(root.querySelector(".dc-action-error")?.classList.contains("is-empty")).toBe(true);
    failSync = false;

    // 3. Open Align panel -> profile incompatibility warning shown for -F and plain targets.
    root.querySelector<HTMLButtonElement>(".dc-align-toggle")!.click();
    await card.updateComplete;
    expect(root.querySelector(".dc-align-panel")).not.toBeNull();
    expect(root.querySelectorAll(".dc-align-panel .dc-compat-icon")).toHaveLength(2);

    // 4. Start sequential align (settings + schedule) and click Cancel mid-run.
    wsCalls.length = 0;
    root.querySelector<HTMLButtonElement>(".dc-align-start")!.click();
    await vi.waitFor(() => {
      expect(root.querySelector(".dc-align-cancel")).not.toBeNull();
    });
    root.querySelector<HTMLButtonElement>(".dc-align-cancel")!.click();
    firstAlignGate.resolve({});
    await vi.waitFor(() => {
      expect(root.querySelector(".dc-align-cancel")).toBeNull();
    });
    // Cancelled before copying schedule or second target!
    expect(wsCalls.filter((c) => c.type === WS_COMMANDS.copyDeviceSettings)).toHaveLength(1);
    expect(wsCalls.filter((c) => c.type === WS_COMMANDS.copySchedule)).toHaveLength(0);
    expect(root.querySelector(".dc-status-live")?.textContent).toContain("cancelled");

    // 5. Run a clean align to completion for 1 target (toggle Office off).
    wsCalls.length = 0;
    root.querySelector<HTMLButtonElement>('[data-align-target="slave_4"]')!.click();
    await card.updateComplete;
    expect(root.querySelector(".dc-align-start")?.textContent).toContain("Align 1 room");

    root.querySelector<HTMLButtonElement>(".dc-align-start")!.click();
    await vi.waitFor(() => {
      expect(root.querySelector(".dc-align-panel")).toBeNull();
    });
    expect(wsCalls.filter((c) => c.type === WS_COMMANDS.copyDeviceSettings)).toEqual([
      expect.objectContaining({ source_unit: "slave_2", target_units: ["slave_3"] }),
    ]);
    expect(wsCalls.filter((c) => c.type === WS_COMMANDS.copySchedule)).toEqual([
      expect.objectContaining({ source_unit: "slave_2", target_units: ["slave_3"] }),
    ]);
  });

  it("handles header variants, row cell clicks, Align ref/scope/close/Escape/error, and payload pruning", async () => {
    const wsCalls: Array<Record<string, unknown>> = [];
    let failAlign = false;
    let currentPayload: DeviceConfigHubPayload = makeDeviceConfigHubPayload({
      units: [
        makeDeviceConfigHubUnit({
          key: "slave_2",
          name: "Living room",
          synced_tag_count: 18,
          total_tag_count: 29,
        }),
        makeDeviceConfigHubUnit({
          key: "slave_3",
          name: "Bedroom",
          differs_from_majority: true,
          differing_columns: ["schedule"],
        }),
        makeDeviceConfigHubUnit({
          key: "slave_4",
          name: "Office",
          differs_from_majority: true,
          differing_columns: ["standby"],
        }),
      ],
    });

    const hass = makeMockHass({
      callWS: async (msg) => {
        wsCalls.push({ ...msg });
        if (msg.type === WS_COMMANDS.deviceConfigHub) return currentPayload;
        if (msg.type === WS_COMMANDS.copyDeviceSettings || msg.type === WS_COMMANDS.copySchedule) {
          if (failAlign) throw new Error("Copy failed");
          return { source_unit: msg.source_unit, results: [] };
        }
        return {};
      },
    });

    const card = mountHubCard({ show_header: true, entry_id: "e1" }, hass);
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll("tbody tr.dc-row")).toHaveLength(3);
    });
    const root = card.shadowRoot!;

    // Plural diffs chip, schedule diff chip, and partial sync icon.
    expect(root.querySelector(".mv-card-header .mv-chip.is-warn")?.textContent).toContain(
      "2 rooms differ",
    );
    expect(root.querySelector(".dc-sync-icon.is-pending")).not.toBeNull();

    // Clicking a <td> cell directly (not the button) selects the row.
    const rowCells = root.querySelectorAll<HTMLTableCellElement>("tbody tr.dc-row td.dc-cell");
    rowCells[5].click(); // second row's first <td>
    await card.updateComplete;
    expect(
      root.querySelectorAll<HTMLButtonElement>("button.dc-row-btn")[1].getAttribute("aria-pressed"),
    ).toBe("true");

    // Open Align panel -> change reference unit via <select>, toggle scope chips, toggle target, close via Escape, re-open and close via button & toggle.
    root.querySelector<HTMLButtonElement>(".dc-align-toggle")!.click();
    await card.updateComplete;
    const refSelect = root.querySelector<HTMLSelectElement>(".dc-align-select")!;
    refSelect.value = "slave_4";
    refSelect.dispatchEvent(new Event("change", { bubbles: true }));
    await card.updateComplete;
    expect(root.querySelector(".dc-align-title")?.textContent).toContain("Office");

    // Toggle settings off, then schedule off (Start disabled), then both back on.
    const scopeBtns = root.querySelectorAll<HTMLButtonElement>(".dc-scope-chip");
    scopeBtns[0].click();
    scopeBtns[1].click();
    await card.updateComplete;
    expect(root.querySelector<HTMLButtonElement>(".dc-align-start")?.disabled).toBe(true);
    scopeBtns[0].click();
    scopeBtns[1].click();
    await card.updateComplete;
    expect(root.querySelector<HTMLButtonElement>(".dc-align-start")?.disabled).toBe(false);

    // Toggle target chip off and back on.
    const targetBtn = root.querySelector<HTMLButtonElement>('[data-align-target="slave_2"]')!;
    targetBtn.click();
    await card.updateComplete;
    expect(targetBtn.getAttribute("aria-pressed")).toBe("false");
    targetBtn.click();
    await card.updateComplete;
    expect(targetBtn.getAttribute("aria-pressed")).toBe("true");

    // Close Align panel via Escape key.
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    await card.updateComplete;
    expect(root.querySelector(".dc-align-panel")).toBeNull();

    // Open Align -> close via header Close chip -> open -> close via Align toggle button.
    root.querySelector<HTMLButtonElement>(".dc-align-toggle")!.click();
    await card.updateComplete;
    root.querySelector<HTMLButtonElement>(".dc-align-head .mv-chip")!.click();
    await card.updateComplete;
    expect(root.querySelector(".dc-align-panel")).toBeNull();

    root.querySelector<HTMLButtonElement>(".dc-align-toggle")!.click();
    await card.updateComplete;
    root.querySelector<HTMLButtonElement>(".dc-align-toggle")!.click();
    await card.updateComplete;
    expect(root.querySelector(".dc-align-panel")).toBeNull();

    // Open Align -> align 2 rooms -> error path first, then success plural toast.
    root.querySelector<HTMLButtonElement>(".dc-align-toggle")!.click();
    await card.updateComplete;
    failAlign = true;
    root.querySelector<HTMLButtonElement>(".dc-align-start")!.click();
    await vi.waitFor(() => {
      expect(root.querySelector(".dc-action-error")?.textContent).toContain("Copy failed");
    });
    const dismissBtn = root.querySelector<HTMLButtonElement>(".dc-action-error .mv-retry-btn")!;
    dismissBtn.focus();
    dismissBtn.click();
    await card.updateComplete;
    expect(root.querySelector(".dc-action-error")?.classList.contains("is-empty")).toBe(true);

    failAlign = false;
    root.querySelector<HTMLButtonElement>(".dc-align-start")!.click();
    await vi.waitFor(() => {
      expect(root.querySelector(".dc-align-panel")).toBeNull();
      expect(root.querySelector(".dc-status-live")?.textContent).toContain("Aligned 2 rooms");
    });

    // Payload update with all aligned units shows All rooms aligned; single unit hides Align toggle; show_header: false hides header.
    currentPayload = makeDeviceConfigHubPayload({
      units: [
        makeDeviceConfigHubUnit({ key: "slave_2", name: "Living room" }),
        makeDeviceConfigHubUnit({ key: "slave_3", name: "Bedroom" }),
      ],
    });
    card.setConfig({ show_header: true, entry_id: "e2" });
    await vi.waitFor(() => {
      expect(root.querySelector(".mv-card-header .mv-chip.is-ok")?.textContent).toContain(
        "All rooms aligned",
      );
    });

    // Payload update dropping unit & revoking can_manage prunes state cleanly.
    root.querySelector<HTMLButtonElement>(".dc-align-toggle")!.click();
    await card.updateComplete;
    currentPayload = makeDeviceConfigHubPayload({
      can_manage: false,
      units: [makeDeviceConfigHubUnit({ key: "slave_2", name: "Living room" })],
    });
    card.setConfig({ show_header: true, entry_id: "e3" });
    await vi.waitFor(() => {
      expect(root.querySelector(".dc-align-panel")).toBeNull();
      expect(root.querySelector(".mv-card-header")?.textContent).toContain("1 configured unit");
    });

    card.setConfig({ show_header: false, entry_id: "e3" });
    await card.updateComplete;
    expect(root.querySelector(".mv-card-header")).toBeNull();

    // Disconnect mid-sync on both resolve and reject paths aborts cleanly.
    const slowSyncResolve = createDeferred<unknown>();
    const syncResolveCard = mountHubCard(
      { show_header: true },
      makeMockHass({
        callWS: async (msg) => {
          if (msg.type === WS_COMMANDS.deviceConfigHub) {
            return makeDeviceConfigHubPayload();
          }
          return slowSyncResolve.promise;
        },
      }),
    );
    await vi.waitFor(() => {
      expect(syncResolveCard.shadowRoot?.querySelector(".dc-sync-btn")).not.toBeNull();
    });
    syncResolveCard.shadowRoot!.querySelector<HTMLButtonElement>(".dc-sync-btn")!.click();
    syncResolveCard.remove();
    slowSyncResolve.resolve({ synced_tags: 1, synced_rooms: ["slave_2"] });
    await Promise.resolve();

    const slowSync = createDeferred<unknown>();
    const syncCard = mountHubCard(
      { show_header: true },
      makeMockHass({
        callWS: async (msg) => {
          if (msg.type === WS_COMMANDS.deviceConfigHub) {
            return makeDeviceConfigHubPayload();
          }
          return slowSync.promise;
        },
      }),
    );
    await vi.waitFor(() => {
      expect(syncCard.shadowRoot?.querySelector(".dc-sync-btn")).not.toBeNull();
    });
    syncCard.shadowRoot!.querySelector<HTMLButtonElement>(".dc-sync-btn")!.click();
    await syncCard.updateComplete;
    expect(syncCard.shadowRoot?.querySelector(".dc-sync-btn")?.getAttribute("aria-busy")).toBe(
      "true",
    );
    syncCard.remove();
    slowSync.reject(new Error("late sync failure"));
    await Promise.resolve();
  });

  it("handles live subscription pushes, document Escape on discard bar, settings-only align, and disconnect mid-align", async () => {
    const initial = makeDeviceConfigHubPayload({
      units: [
        makeDeviceConfigHubUnit({ key: "slave_2", name: "Living room" }),
        makeDeviceConfigHubUnit({ key: "slave_3", name: "Bedroom" }),
        makeDeviceConfigHubUnit({ key: "slave_4", name: "Bath", available: false }),
      ],
    });
    const slowAlign = createDeferred<unknown>();
    let delayAlign = false;
    const sub = makeSubHass<DeviceConfigHubPayload>(initial, {
      callWS: async (msg) => {
        if (msg.type === WS_COMMANDS.copyDeviceSettings && delayAlign) {
          await slowAlign.promise;
        }
        return { source_unit: msg.source_unit, results: [] };
      },
    });

    const card = mountHubCard({ show_header: true }, sub.hass);
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll("tbody tr.dc-row")).toHaveLength(3);
    });
    const root = card.shadowRoot!;

    // Trigger pending switch via a canceling listener, then test document-level Escape and subscription pruning.
    const cancelNext = (ev: Event): void => {
      const detail = (ev as CustomEvent<DeviceConfigSelectUnitDetail>).detail;
      detail.handled = true;
      ev.preventDefault();
    };
    window.addEventListener(DEVICE_CONFIG_SELECT_UNIT_EVENT, cancelNext);
    try {
      root.querySelectorAll<HTMLButtonElement>("button.dc-row-btn")[1].click();
      await card.updateComplete;
      expect(root.querySelector(".dc-discard-bar")).not.toBeNull();

      // Document Escape closes discard bar cleanly.
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
      await card.updateComplete;
      expect(root.querySelector(".dc-discard-bar")).toBeNull();

      // Re-open discard bar and push payload removing slave_3 -> pendingSwitch pruned automatically.
      root.querySelectorAll<HTMLButtonElement>("button.dc-row-btn")[1].click();
      await card.updateComplete;
      expect(root.querySelector(".dc-discard-bar")).not.toBeNull();
    } finally {
      window.removeEventListener(DEVICE_CONFIG_SELECT_UNIT_EVENT, cancelNext);
    }

    // Open Align while Bath is unavailable (exercises unavailable target chip), then push Bath online.
    root.querySelector<HTMLButtonElement>(".dc-align-toggle")!.click();
    await card.updateComplete;
    expect(root.querySelector<HTMLButtonElement>('[data-align-target="slave_4"]')?.disabled).toBe(
      true,
    );

    sub.push(
      makeDeviceConfigHubPayload({
        units: [
          makeDeviceConfigHubUnit({ key: "slave_2", name: "Living room" }),
          makeDeviceConfigHubUnit({ key: "slave_4", name: "Bath", available: true }),
        ],
      }),
    );
    await card.updateComplete;
    expect(root.querySelector(".dc-discard-bar")).toBeNull();

    // Schedule-only align (toggle Device settings off, select Bath, run).
    root.querySelector<HTMLButtonElement>('[data-align-target="slave_4"]')!.click();
    root.querySelectorAll<HTMLButtonElement>(".dc-scope-chip")[0].click();
    await card.updateComplete;
    root.querySelector<HTMLButtonElement>(".dc-align-start")!.click();
    await vi.waitFor(() => {
      expect(root.querySelector(".dc-align-panel")).toBeNull();
    });

    // Settings-only align (toggle Weekly schedule off).
    root.querySelector<HTMLButtonElement>(".dc-align-toggle")!.click();
    await card.updateComplete;
    root.querySelectorAll<HTMLButtonElement>(".dc-scope-chip")[1].click();
    await card.updateComplete;
    root.querySelector<HTMLButtonElement>(".dc-align-start")!.click();
    await vi.waitFor(() => {
      expect(root.querySelector(".dc-align-panel")).toBeNull();
    });

    // Sync all while subscribed (skips manual refresh when subscription is active).
    root.querySelector<HTMLButtonElement>(".dc-sync-btn")!.click();
    await vi.waitFor(() => {
      expect(root.querySelector(".dc-status-live")?.textContent).toContain("Synced");
    });

    // Disconnect mid-align aborts cleanly without throwing (both resolve & reject paths).
    delayAlign = true;
    root.querySelector<HTMLButtonElement>(".dc-align-toggle")!.click();
    await card.updateComplete;
    root.querySelector<HTMLButtonElement>(".dc-align-start")!.click();
    card.remove();
    slowAlign.reject(new Error("late align failure"));
    await Promise.resolve();
  });

  it("isolates multi-entry sibling handshakes, uses blockedByUnitName, disables rows while busy, and avoids false cancel toasts on last target", async () => {
    // 1. Multi-entry isolation: Entry A has dirty synced siblings; Entry B Hub click must NOT be hijacked or blocked.
    const hubA = makeDeviceConfigHubPayload({
      entry_id: "entry_a",
      units: [
        makeDeviceConfigHubUnit({ key: "slave_2", name: "Entry A Living" }),
        makeDeviceConfigHubUnit({ key: "slave_3", name: "Entry A Bath" }),
      ],
    });
    const hubB = makeDeviceConfigHubPayload({
      entry_id: "entry_b",
      units: [
        makeDeviceConfigHubUnit({ key: "slave_2", name: "Entry B Living" }),
        makeDeviceConfigHubUnit({ key: "slave_3", name: "Entry B Bath" }),
      ],
    });

    const multiHass = makeMockHass({
      callWS: async (msg) => {
        if (msg.type === WS_COMMANDS.deviceConfigHub) {
          return msg.entry_id === "entry_b" ? hubB : hubA;
        }
        if (msg.type === "meltem_ventilation/unit_settings") {
          const isB = msg.entry_id === "entry_b";
          const unit = typeof msg.unit === "string" ? msg.unit : "slave_2";
          return makeUnitSettingsPayload({
            entry_id: isB ? "entry_b" : "entry_a",
            unit_key: unit,
            name: `${isB ? "Entry B" : "Entry A"} ${unit === "slave_3" ? "Bath" : "Living"}`,
          });
        }
        if (msg.type === WS_COMMANDS.unitSchedule) {
          const isB = msg.entry_id === "entry_b";
          const unit = typeof msg.unit === "string" ? msg.unit : "slave_2";
          return makeUnitSchedulePayload({
            entry_id: isB ? "entry_b" : "entry_a",
            unit_key: unit,
            name: `${isB ? "Entry B" : "Entry A"} ${unit === "slave_3" ? "Bath" : "Living"}`,
          });
        }
        return {};
      },
    });

    const settingsA = document.createElement(SETTINGS_TAG) as MeltemUnitSettingsCard;
    settingsA.setConfig({ unit: "slave_2", entry_id: "entry_a", sync_selected_unit: true });
    settingsA.hass = multiHass;
    document.body.appendChild(settingsA);

    const scheduleA = document.createElement(SCHEDULE_TAG) as MeltemScheduleCard;
    scheduleA.setConfig({ unit: "slave_2", entry_id: "entry_a", sync_selected_unit: true });
    scheduleA.hass = multiHass;
    document.body.appendChild(scheduleA);

    const settingsB = document.createElement(SETTINGS_TAG) as MeltemUnitSettingsCard;
    settingsB.setConfig({ unit: "slave_2", entry_id: "entry_b", sync_selected_unit: true });
    settingsB.hass = multiHass;
    document.body.appendChild(settingsB);

    const hubCardB = mountHubCard({ show_header: true, entry_id: "entry_b" }, multiHass);

    await vi.waitFor(() => {
      expect(hubCardB.shadowRoot?.querySelectorAll("button.dc-row-btn")).toHaveLength(2);
      expect(settingsA.shadowRoot?.querySelector(".mv-card-header")).not.toBeNull();
      expect(scheduleA.shadowRoot?.querySelector(".sc-add-btn")).not.toBeNull();
      expect(settingsB.shadowRoot?.querySelector(".mv-card-header")).not.toBeNull();
    });

    // Footer hint is shown when matching sibling listener is attached.
    expect(hubCardB.shadowRoot?.querySelector(".dc-selected-hint")).not.toBeNull();

    // Make Entry A Schedule dirty, then click Entry B Bath in Hub B.
    scheduleA.shadowRoot!.querySelector<HTMLButtonElement>(".sc-add-btn")!.click();
    await scheduleA.updateComplete;
    hubCardB.shadowRoot!.querySelectorAll<HTMLButtonElement>("button.dc-row-btn")[1].click();
    await vi.waitFor(() => {
      expect(settingsB.shadowRoot?.textContent).toContain("Entry B Bath");
    });
    // Entry B Hub was NOT blocked by Entry A's dirty schedule, and Entry A stayed untouched!
    expect(hubCardB.shadowRoot?.querySelector(".dc-discard-bar")).toBeNull();
    expect(settingsA.shadowRoot?.textContent).toContain("Entry A Living");
    expect(scheduleA.shadowRoot?.querySelector("form.sc-form-panel")).not.toBeNull();

    // 2. Self-to-self discard prompt fix: sibling on slave_3 is dirty while Hub selects slave_2 ->
    // clicking slave_2 shows "Discard unsaved changes on Entry B Bath and switch to Entry B Living?".
    settingsB.shadowRoot!.querySelector<HTMLButtonElement>('[data-section="keypad"]')!.click();
    await settingsB.updateComplete;
    const stepBtn = settingsB.shadowRoot!.querySelector<HTMLButtonElement>(".us-step-btn")!;
    stepBtn.click();
    await settingsB.updateComplete;
    // Simulate Hub's local selection already pointing to slave_2 (e.g. after reconnect) while settingsB is dirty on slave_3.
    (hubCardB as unknown as { _selectedUnitKey: string })._selectedUnitKey = "slave_2";
    await hubCardB.updateComplete;
    hubCardB.shadowRoot!.querySelectorAll<HTMLButtonElement>("button.dc-row-btn")[0].click();
    await hubCardB.updateComplete;
    const discardText = hubCardB.shadowRoot?.querySelector(".dc-confirm-text")?.textContent ?? "";
    expect(discardText).toContain("Entry B Bath");
    expect(discardText).toContain("Entry B Living");

    settingsA.remove();
    scheduleA.remove();
    settingsB.remove();
    hubCardB.remove();

    // 3. Cancel race on Align: Settings-only last target & Settings+Schedule last target must not show false Cancelled toast,
    // and row selection buttons stay disabled while Align or Sync all runs.
    let settingsGate = createDeferred<unknown>();
    let scheduleGate = createDeferred<unknown>();
    const syncGate = createDeferred<unknown>();
    let gateSettings = false;
    let gateSchedule = false;

    const alignPayload = makeDeviceConfigHubPayload({
      units: [
        makeDeviceConfigHubUnit({ key: "slave_2", name: "Living room" }),
        makeDeviceConfigHubUnit({ key: "slave_3", name: "Bedroom" }),
      ],
    });
    const alignHass = makeMockHass({
      callWS: async (msg) => {
        if (msg.type === WS_COMMANDS.deviceConfigHub) return alignPayload;
        if (msg.type === WS_COMMANDS.syncDeviceSettings) {
          await syncGate.promise;
          return { synced_tags: 20, synced_rooms: ["slave_2", "slave_3"] };
        }
        if (msg.type === WS_COMMANDS.copyDeviceSettings) {
          if (gateSettings) await settingsGate.promise;
          return { source_unit: "slave_2", results: [] };
        }
        if (msg.type === WS_COMMANDS.copySchedule) {
          if (gateSchedule) await scheduleGate.promise;
          return { source_unit: "slave_2", results: [] };
        }
        return {};
      },
    });
    const alignCard = mountHubCard({ show_header: true }, alignHass);
    await vi.waitFor(() => {
      expect(alignCard.shadowRoot?.querySelectorAll("button.dc-row-btn")).toHaveLength(2);
    });
    const alignRoot = alignCard.shadowRoot!;

    // Row buttons disabled and row cell clicks ignored during Sync all.
    alignRoot.querySelector<HTMLButtonElement>(".dc-sync-btn")!.click();
    await alignCard.updateComplete;
    expect(alignRoot.querySelector<HTMLButtonElement>("button.dc-row-btn")?.disabled).toBe(true);
    alignRoot.querySelector<HTMLElement>('tr.dc-row[data-unit-key="slave_3"] td.dc-cell')!.click();
    await alignCard.updateComplete;
    expect(
      alignRoot
        .querySelectorAll<HTMLButtonElement>("button.dc-row-btn")[0]
        .getAttribute("aria-pressed"),
    ).toBe("true");
    syncGate.resolve({});
    await vi.waitFor(() => {
      expect(alignRoot.querySelector<HTMLButtonElement>("button.dc-row-btn")?.disabled).toBe(false);
    });

    // Settings-only cancel during last target's in-flight write completes cleanly as success!
    gateSettings = true;
    settingsGate = createDeferred<unknown>();
    alignRoot.querySelector<HTMLButtonElement>(".dc-align-toggle")!.click();
    await alignCard.updateComplete;
    // Turn off Weekly schedule -> Settings-only.
    alignRoot.querySelectorAll<HTMLButtonElement>(".dc-scope-chip")[1].click();
    await alignCard.updateComplete;
    alignRoot.querySelector<HTMLButtonElement>(".dc-align-start")!.click();
    await vi.waitFor(() => {
      expect(alignRoot.querySelector(".dc-align-cancel")).not.toBeNull();
    });
    expect(alignRoot.querySelector<HTMLButtonElement>("button.dc-row-btn")?.disabled).toBe(true);
    alignRoot.querySelector<HTMLButtonElement>(".dc-align-cancel")!.click();
    settingsGate.resolve({});
    await vi.waitFor(() => {
      expect(alignRoot.querySelector(".dc-align-panel")).toBeNull();
    });
    expect(alignRoot.querySelector(".dc-status-live")?.textContent).toContain("Aligned 1 room");

    // Settings+Schedule cancel during last target's in-flight schedule write also completes cleanly!
    gateSettings = false;
    gateSchedule = true;
    scheduleGate = createDeferred<unknown>();
    alignRoot.querySelector<HTMLButtonElement>(".dc-align-toggle")!.click();
    await alignCard.updateComplete;
    alignRoot.querySelector<HTMLButtonElement>(".dc-align-start")!.click();
    await vi.waitFor(() => {
      expect(alignRoot.querySelector(".dc-align-cancel")).not.toBeNull();
    });
    alignRoot.querySelector<HTMLButtonElement>(".dc-align-cancel")!.click();
    scheduleGate.resolve({});
    await vi.waitFor(() => {
      expect(alignRoot.querySelector(".dc-align-panel")).toBeNull();
    });
    expect(alignRoot.querySelector(".dc-status-live")?.textContent).toContain("Aligned 1 room");
    alignCard.remove();
  });

  it("shows single Gateway offline header chip, disables sync/align actions, and keeps muted sync counts during gateway outage", async () => {
    const { hass, push } = makeSubHass(
      makeDeviceConfigHubPayload({
        gateway_connected: false,
        units: [
          makeDeviceConfigHubUnit({
            key: "slave_2",
            name: "Living room",
            available: false,
            synced_tag_count: 20,
            total_tag_count: 29,
          }),
          makeDeviceConfigHubUnit({
            key: "slave_3",
            name: "Bedroom",
            available: false,
            synced_tag_count: 0,
            total_tag_count: 0,
          }),
        ],
      }),
    );
    const el = mountHubCard({ show_header: true, language: "en" }, hass);
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-icon-badge.is-error")).not.toBeNull();
    });
    const root = el.shadowRoot!;
    expect(root.querySelector(".mv-card-header .mv-chip.is-error")?.textContent).toContain(
      "Gateway offline",
    );
    const syncBtn = root.querySelector<HTMLButtonElement>(".dc-sync-btn")!;
    const alignBtn = root.querySelector<HTMLButtonElement>(".dc-align-toggle")!;
    expect(syncBtn.disabled).toBe(true);
    expect(alignBtn.disabled).toBe(true);
    expect(syncBtn.getAttribute("title")).toContain("Meltem gateway is disconnected");
    expect(alignBtn.getAttribute("title")).toContain("Meltem gateway is disconnected");
    // No repeated red Unavailable chips per row; muted cached count or em-dash instead.
    expect(root.querySelectorAll("tbody .mv-chip.is-error")).toHaveLength(0);
    const syncCells = Array.from(root.querySelectorAll('td[data-label="Sync status"]'));
    expect(syncCells[0]?.querySelector(".dc-cell-value.is-muted")?.textContent).toBe("20/29");
    expect(syncCells[1]?.querySelector(".dc-cell-value.is-muted")?.textContent).toBe("—");

    // When gateway is connected, an individual offline unit keeps its red Unavailable sync badge.
    push(
      makeDeviceConfigHubPayload({
        gateway_connected: true,
        units: [
          makeDeviceConfigHubUnit({ key: "slave_2", name: "Living room", available: true }),
          makeDeviceConfigHubUnit({ key: "slave_3", name: "Bedroom", available: false }),
        ],
      }),
    );
    await el.updateComplete;
    expect(root.querySelector<HTMLButtonElement>(".dc-sync-btn")?.disabled).toBe(false);
    expect(root.querySelectorAll("tbody .mv-chip.is-error")).toHaveLength(1);
    expect(root.querySelector("tbody .mv-chip.is-error")?.textContent).toBe("Unavailable");
    expect(root.querySelector(".dc-offline-alert")?.classList.contains("is-empty")).toBe(true);

    // Open Align panel while gateway is online, then simulate gateway disconnect while units still report available=true:
    // panel closes automatically and headerless mode renders inline gateway-offline alert with hint.
    push(
      makeDeviceConfigHubPayload({
        gateway_connected: true,
        units: [
          makeDeviceConfigHubUnit({ key: "slave_2", name: "Living room", available: true }),
          makeDeviceConfigHubUnit({ key: "slave_3", name: "Bedroom", available: true }),
        ],
      }),
    );
    await el.updateComplete;
    root.querySelector<HTMLButtonElement>(".dc-align-toggle")!.click();
    await el.updateComplete;
    expect(root.querySelector(".dc-align-panel")).not.toBeNull();

    el.setConfig({ show_header: false, language: "en" });
    push(
      makeDeviceConfigHubPayload({
        gateway_connected: false,
        units: [
          makeDeviceConfigHubUnit({ key: "slave_2", name: "Living room", available: true }),
          makeDeviceConfigHubUnit({ key: "slave_3", name: "Bedroom", available: true }),
        ],
      }),
    );
    await el.updateComplete;
    expect(root.querySelector(".dc-align-panel")).toBeNull();
    const offlineAlert = root.querySelector(".dc-offline-alert.mv-alert-stack");
    expect(offlineAlert?.getAttribute("role")).toBe("status");
    expect(offlineAlert?.getAttribute("aria-live")).toBe("polite");
    expect(offlineAlert?.classList.contains("is-empty")).toBe(false);
    expect(offlineAlert?.querySelector(".mv-alert-row.sev-error")?.textContent).toContain(
      "Gateway offline",
    );
    expect(offlineAlert?.querySelector(".mv-alert-row-detail")?.textContent).toContain(
      "Meltem gateway is disconnected",
    );
  });

  it("renders calm Initializing header, muted row badges, and disabled bulk action hints while keeping mixed-online actions enabled and prioritizing gateway disconnect", async () => {
    const { hass, push } = makeSubHass(
      makeDeviceConfigHubPayload({
        gateway_connected: true,
        initializing: true,
        can_manage: true,
        units: [
          makeDeviceConfigHubUnit({
            key: "slave_2",
            name: "Living room",
            available: false,
            initializing: true,
          }),
          makeDeviceConfigHubUnit({
            key: "slave_3",
            name: "Bedroom",
            available: false,
            initializing: true,
          }),
        ],
      }),
    );
    const el = mountHubCard({ show_header: true, language: "en" }, hass);
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-icon-badge.is-off")).not.toBeNull();
    });
    const root = el.shadowRoot!;
    const headerChips = Array.from(root.querySelectorAll(".mv-card-header .mv-chip.is-muted"));
    const initHeaderChip = headerChips.find((c) => c.textContent?.includes("Initializing…"));
    expect(initHeaderChip).toBeDefined();
    expect(initHeaderChip?.querySelector("ha-icon")?.getAttribute("icon")).toBe(
      "mdi:progress-clock",
    );

    // Bulk actions are disabled with initializing_hint tooltip while all units initialize.
    const syncBtn = root.querySelector<HTMLButtonElement>(".dc-sync-btn");
    const alignBtn = root.querySelector<HTMLButtonElement>(".dc-align-toggle");
    expect(syncBtn?.disabled).toBe(true);
    expect(alignBtn?.disabled).toBe(true);
    expect(syncBtn?.getAttribute("title")).toContain("Initial startup warmup is still running");
    expect(alignBtn?.getAttribute("title")).toContain("Initial startup warmup is still running");

    // Rows omit red .is-offline tint and render calm muted Initializing chips instead of Unavailable.
    expect(root.querySelectorAll("tbody tr.is-offline")).toHaveLength(0);
    expect(root.querySelectorAll("tbody .mv-chip.is-error")).toHaveLength(0);
    const rowInitChips = Array.from(root.querySelectorAll("tbody .mv-chip.is-muted"));
    expect(rowInitChips).toHaveLength(2);
    for (const chip of rowInitChips) {
      expect(chip.textContent).toContain("Initializing…");
    }

    // Headerless fallback shows calm info alert.
    el.setConfig({ show_header: false, language: "en" });
    await el.updateComplete;
    const initAlert = root.querySelector(".dc-offline-alert .mv-alert-row.sev-info");
    expect(initAlert).not.toBeNull();
    expect(initAlert?.textContent).toContain("Initializing…");

    // Once at least one unit is online, bulk actions re-enable even while another unit still initializes.
    el.setConfig({ show_header: true, language: "en" });
    push(
      makeDeviceConfigHubPayload({
        gateway_connected: true,
        initializing: true,
        can_manage: true,
        units: [
          makeDeviceConfigHubUnit({
            key: "slave_2",
            name: "Living room",
            available: true,
            initializing: false,
          }),
          makeDeviceConfigHubUnit({
            key: "slave_3",
            name: "Bedroom",
            available: false,
            initializing: true,
          }),
        ],
      }),
    );
    await el.updateComplete;
    expect(root.querySelector<HTMLButtonElement>(".dc-sync-btn")?.disabled).toBe(false);
    expect(root.querySelector<HTMLButtonElement>(".dc-align-toggle")?.disabled).toBe(false);
    expect(root.querySelectorAll("tbody .mv-chip.is-muted")).toHaveLength(1);

    // Gateway disconnect still takes priority over initializing.
    push(
      makeDeviceConfigHubPayload({
        gateway_connected: false,
        initializing: true,
        can_manage: true,
        units: [
          makeDeviceConfigHubUnit({
            key: "slave_2",
            name: "Living room",
            available: false,
            initializing: true,
          }),
          makeDeviceConfigHubUnit({
            key: "slave_3",
            name: "Bedroom",
            available: false,
            initializing: true,
          }),
        ],
      }),
    );
    await el.updateComplete;
    expect(root.querySelector(".mv-card-header .mv-chip.is-error")?.textContent).toContain(
      "Gateway offline",
    );
  });
});
