import { afterEach, describe, expect, it, vi } from "vitest";

import { MeltemScheduleCard } from "../src/cards/schedule/schedule-card.ts";
import { defineElementOnce } from "../src/registry.ts";
import {
  DEVICE_CONFIG_SELECT_UNIT_EVENT,
  type DeviceConfigSelectUnitDetail,
  WS_COMMANDS,
} from "../src/shared/ws_commands.ts";
import { dismissFallbackToast } from "../src/toast.ts";
import type { HomeAssistant } from "../src/types.ts";
import {
  makeScheduleCopyTarget,
  makeScheduleSwitchPoint,
  makeUnitSchedulePayload,
} from "./helpers/fixtures.ts";
import { createDeferred, makeMockHass, makeSubHass } from "./helpers/hass.ts";

const TEST_TAG = "mv-test-schedule-card";
defineElementOnce(TEST_TAG, MeltemScheduleCard);

function mountScheduleCard(
  config: Record<string, unknown>,
  hass?: HomeAssistant,
): MeltemScheduleCard {
  const el = document.createElement(TEST_TAG) as MeltemScheduleCard;
  el.setConfig(config);
  if (hass) {
    el.hass = hass;
  }
  document.body.appendChild(el);
  return el;
}

afterEach(() => {
  document.body.innerHTML = "";
  dismissFallbackToast();
});

describe("MeltemScheduleCard rendering, permissions & interactions", () => {
  it("renders skeleton before initial push, unit-not-found empty state, and retryable error box", async () => {
    const preHass = mountScheduleCard({ unit: "slave_2" });
    await preHass.updateComplete;
    expect(preHass.shadowRoot?.querySelector(".mv-skeleton")).not.toBeNull();
    preHass.remove();

    let fail = true;
    const el = mountScheduleCard(
      { unit: "slave_2", language: "en" },
      makeMockHass({
        callWS: async () => {
          if (fail) throw new Error("Gateway timeout");
          return makeUnitSchedulePayload({ found: false });
        },
      }),
    );

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")).not.toBeNull();
    });
    fail = false;
    el.shadowRoot?.querySelector<HTMLButtonElement>(".mv-retry-btn")?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });
  });

  it("pre-selects server today_day_of_week, preserves user day selection across pushes, and exposes card metadata", async () => {
    const { hass, push, subscribeMessage, unsubscribe, subscriberCount } = makeSubHass(
      makeUnitSchedulePayload({ today_day_of_week: 4 }),
      { emitInitial: true },
    );
    const el = mountScheduleCard({ unit: "slave_2", language: "en" }, hass);

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll('[role="tab"]')).toHaveLength(7);
    });
    expect(subscribeMessage).toHaveBeenCalledTimes(1);
    expect(subscribeMessage.mock.calls[0]?.[1]).toMatchObject({
      type: WS_COMMANDS.subscribeUnitSchedule,
      unit: "slave_2",
    });

    // Friday (index 4) pre-selected from server payload.today_day_of_week.
    const tabs = Array.from(
      el.shadowRoot?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [],
    );
    expect(tabs[4].getAttribute("aria-selected")).toBe("true");
    expect(tabs[4].tabIndex).toBe(0);
    expect(tabs[4].querySelector(".sc-today-dot")).not.toBeNull();

    // User clicks Monday (index 0); subsequent payload update must preserve Monday!
    tabs[0].click();
    await el.updateComplete;
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");

    push(
      makeUnitSchedulePayload({
        today_day_of_week: 4,
        points: [
          makeScheduleSwitchPoint({ slot: 0, day_of_week: 0, hour: 6, minute: 30, mode: "high" }),
        ],
      }),
    );
    await el.updateComplete;
    expect(tabs[0].getAttribute("aria-selected")).toBe("true");
    expect(el.shadowRoot?.querySelector(".sc-detail-pane")?.textContent).toContain("06:30");

    // Static metadata methods work cleanly.
    expect(MeltemScheduleCard.getStubConfig()).toMatchObject({
      type: "custom:meltem-schedule-card",
    });
    expect(MeltemScheduleCard.getConfigForm().schema.length).toBeGreaterThan(0);
    expect(el.getCardSize()).toBe(5);
    expect(el.getGridOptions()).toEqual({ columns: "full", rows: "auto" });

    el.remove();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
    expect(subscriberCount()).toBe(0);
  });

  it("allows household users (can_manage=false) to toggle switch.time_program while hiding admin CRUD controls", async () => {
    const callService = vi.fn(async () => ({}));
    const el = mountScheduleCard(
      { unit: "slave_2", language: "en" },
      makeMockHass({
        callWS: async () =>
          makeUnitSchedulePayload({
            can_manage: false,
            time_program_active: true,
            time_program_entity_id: "switch.living_time_program",
          }),
        callService,
      }),
    );

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector('[role="switch"]')).not.toBeNull();
    });

    // Admin action buttons and point edit/delete buttons are hidden.
    expect(el.shadowRoot?.querySelector(".sc-actions")).toBeNull();
    expect(el.shadowRoot?.querySelector(".sc-point-actions")).toBeNull();
    expect(el.shadowRoot?.querySelector(".sc-readonly-note")).not.toBeNull();

    // Master switch calls switch.turn_off even for household users.
    const masterSwitch = el.shadowRoot?.querySelector<HTMLButtonElement>('[role="switch"]');
    expect(masterSwitch?.disabled).toBe(false);
    expect(masterSwitch?.getAttribute("aria-checked")).toBe("true");
    masterSwitch?.click();

    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("switch", "turn_off", {
        entity_id: "switch.living_time_program",
      });
    });
  });

  it("supports admin Add, Edit (with expected timestamp), Delete, Refresh, and 2-step Clear All", async () => {
    const wsCalls: Array<Record<string, unknown>> = [];
    const payload = makeUnitSchedulePayload({ today_day_of_week: 0 });
    const el = mountScheduleCard(
      { unit: "slave_2", language: "en" },
      makeMockHass({
        callWS: async (msg) => {
          wsCalls.push({ ...msg });
          if (msg.type === WS_COMMANDS.unitSchedule) return payload;
          return { unit_key: "slave_2", points: payload.points };
        },
      }),
    );

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".sc-add-btn")).not.toBeNull();
    });

    // 1. Add multi-day manual switchpoint via slider.
    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-add-btn")?.click();
    await el.updateComplete;
    const form = el.shadowRoot?.querySelector("form.sc-form-panel");
    expect(form).not.toBeNull();

    // Add Wednesday (day 2) in addition to Monday (day 0).
    el.shadowRoot?.querySelector<HTMLButtonElement>('[data-form-day="2"]')?.click();
    await el.updateComplete;

    const timeInput = el.shadowRoot?.querySelector<HTMLInputElement>(".sc-time-input");
    if (timeInput) {
      timeInput.value = "12:15";
      timeInput.dispatchEvent(new Event("input", { bubbles: true }));
    }
    const modeSelect = el.shadowRoot?.querySelector<HTMLSelectElement>(".sc-mode-select");
    if (modeSelect) {
      modeSelect.value = "manual";
      modeSelect.dispatchEvent(new Event("change", { bubbles: true }));
    }
    await el.updateComplete;

    const slider = el.shadowRoot?.querySelector("mv-airflow-slider");
    expect(slider).not.toBeNull();
    slider?.dispatchEvent(
      new CustomEvent("airflow-preview", { detail: { value: 50 }, bubbles: true, composed: true }),
    );
    slider?.dispatchEvent(
      new CustomEvent("airflow-commit", { detail: { value: 60 }, bubbles: true, composed: true }),
    );
    await el.updateComplete;

    form?.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector("form.sc-form-panel")).toBeNull();
    });
    expect(wsCalls.find((c) => c.type === WS_COMMANDS.saveSchedulePoint)).toMatchObject({
      type: WS_COMMANDS.saveSchedulePoint,
      unit: "slave_2",
      days: [0, 2],
      hour: 12,
      minute: 15,
      mode: "manual",
      supply_airflow: 60,
    });

    // 2. Edit first switchpoint -> sends slot + expected_day/hour/minute.
    wsCalls.length = 0;
    const editBtn = el.shadowRoot?.querySelector<HTMLButtonElement>(
      '.sc-point-actions button[aria-label*="Edit"]',
    );
    expect(editBtn).not.toBeNull();
    editBtn?.click();
    await el.updateComplete;
    const editTime = el.shadowRoot?.querySelector<HTMLInputElement>(".sc-time-input");
    expect(editTime).not.toBeNull();
    if (editTime) {
      editTime.value = "07:15";
      editTime.dispatchEvent(new Event("input", { bubbles: true }));
    }
    await el.updateComplete;
    el.shadowRoot
      ?.querySelector("form.sc-form-panel")
      ?.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector("form.sc-form-panel")).toBeNull();
    });
    expect(wsCalls.find((c) => c.type === WS_COMMANDS.saveSchedulePoint)).toMatchObject({
      slot: 0,
      expected_day: 0,
      expected_hour: 7,
      expected_minute: 0,
      days: [0],
      hour: 7,
      minute: 15,
    });

    // 3. Delete switchpoint uses 2-step confirmation -> sends slot + expected_day/hour/minute.
    wsCalls.length = 0;
    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-point-del")?.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".sc-point-delete-confirm")).not.toBeNull();
    expect(wsCalls.some((c) => c.type === WS_COMMANDS.deleteSchedulePoint)).toBe(false);
    el.shadowRoot?.querySelector<HTMLButtonElement>("[data-delete-confirm]")?.click();
    await vi.waitFor(() => {
      expect(wsCalls.some((c) => c.type === WS_COMMANDS.deleteSchedulePoint)).toBe(true);
    });
    await el.updateComplete;
    expect(wsCalls.find((c) => c.type === WS_COMMANDS.deleteSchedulePoint)).toMatchObject({
      type: WS_COMMANDS.deleteSchedulePoint,
      unit: "slave_2",
      slot: 0,
      expected_day: 0,
      expected_hour: 7,
      expected_minute: 0,
    });

    // 4. Refresh schedule -> sends refresh_schedule.
    wsCalls.length = 0;
    const refreshBtn = Array.from(
      el.shadowRoot?.querySelectorAll<HTMLButtonElement>(".sc-actions button") ?? [],
    ).find((btn) => btn.textContent?.includes("Refresh"));
    await vi.waitFor(() => {
      expect(refreshBtn?.disabled).toBe(false);
    });
    refreshBtn?.click();
    await vi.waitFor(() => {
      expect(wsCalls.some((c) => c.type === WS_COMMANDS.refreshSchedule)).toBe(true);
    });
    const clearBtn = el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-clear-btn");
    await vi.waitFor(() => {
      expect(clearBtn?.disabled).toBe(false);
    });

    // 5. Clear all -> Escape dismisses confirm bar; second open confirms.
    wsCalls.length = 0;
    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-clear-btn")?.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar.is-danger")).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();

    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-clear-btn")?.click();
    await el.updateComplete;
    const confirmBar = el.shadowRoot?.querySelector(".mv-confirm-bar.is-danger");
    expect(confirmBar).not.toBeNull();
    confirmBar?.querySelector<HTMLButtonElement>(".mv-btn-primary")?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    });
    expect(wsCalls.some((c) => c.type === WS_COMMANDS.clearSchedule)).toBe(true);
  });

  it("copies schedule sequentially per target with profile warning and working Cancel button", async () => {
    const firstCopyGate: { release: (() => void) | null } = { release: null };
    const copyTargetsSent: string[][] = [];
    const payload = makeUnitSchedulePayload({
      copy_targets: [
        makeScheduleCopyTarget({
          key: "slave_3",
          name: "Bedroom",
          incompatible_modes: ["automatic"],
        }),
        makeScheduleCopyTarget({
          key: "slave_4",
          name: "Office",
          incompatible_modes: [],
        }),
      ],
    });

    const el = mountScheduleCard(
      { unit: "slave_2", language: "en" },
      makeMockHass({
        callWS: async (msg) => {
          if (msg.type === WS_COMMANDS.unitSchedule) return payload;
          if (msg.type === WS_COMMANDS.copySchedule) {
            copyTargetsSent.push([...(msg.target_units as string[])]);
            if (copyTargetsSent.length === 1) {
              await new Promise<void>((resolve) => {
                firstCopyGate.release = resolve;
              });
            }
            return { source_unit: "slave_2", results: [] };
          }
          return {};
        },
      }),
    );

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".sc-copy-btn")).not.toBeNull();
    });

    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-copy-btn")?.click();
    await el.updateComplete;

    // Profile compatibility warning rendered for Bedroom.
    const warnings = el.shadowRoot?.querySelector(".sc-copy-warnings");
    expect(warnings?.textContent).toContain("Bedroom");
    expect(warnings?.textContent).toContain("Auto");

    // Start sequential copy of 2 targets.
    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-copy-panel .mv-btn-primary")?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".sc-copy-progress")).not.toBeNull();
    });
    expect(el.shadowRoot?.querySelector(".sc-copy-progress")?.textContent).toContain("1 of 2");

    // Click Cancel while target #1 is in flight -> second target must NEVER be dispatched.
    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-copy-progress button")?.click();
    firstCopyGate.release?.();

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".sc-copy-progress")).toBeNull();
    });
    expect(copyTargetsSent).toEqual([["slave_3"]]);
    expect(document.getElementById("mv-fallback-toast")?.textContent).toContain("1 of 2");
  });

  it("coordinates sync_selected_unit events with dirty-draft preventDefault and force override", async () => {
    const subscribedUnits: string[] = [];
    const { hass, push } = makeSubHass(
      makeUnitSchedulePayload({ unit_key: "slave_2", name: "Living room", today_day_of_week: 1 }),
      { emitInitial: false },
    );
    const origSub = hass.connection?.subscribeMessage;
    const subSpy = vi.fn(
      async (cb: (event: unknown) => void, msg: Readonly<Record<string, unknown>>) => {
        subscribedUnits.push(String(msg.unit ?? ""));
        return origSub!.call(hass.connection, cb, msg as never);
      },
    );
    (hass.connection as { subscribeMessage: typeof subSpy }).subscribeMessage = subSpy;

    const el = mountScheduleCard(
      { unit: "slave_2", sync_selected_unit: true, language: "en" },
      hass,
    );
    await vi.waitFor(() => {
      expect(subscribedUnits).toEqual(["slave_2"]);
    });
    push(
      makeUnitSchedulePayload({
        unit_key: "slave_2",
        name: "Living room",
        today_day_of_week: 1,
      }),
    );
    await el.updateComplete;

    // Open Add form -> creates unsaved draft.
    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-add-btn")?.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector("form.sc-form-panel")).not.toBeNull();

    // Dispatch non-forced unit switch -> card MUST call preventDefault() and stay on slave_2.
    const blockedEv = new CustomEvent<DeviceConfigSelectUnitDetail>(
      DEVICE_CONFIG_SELECT_UNIT_EVENT,
      {
        cancelable: true,
        detail: { unitKey: "slave_3", entryId: "e1", force: false },
      },
    );
    const allowed = window.dispatchEvent(blockedEv);
    expect(allowed).toBe(false);
    expect(blockedEv.defaultPrevented).toBe(true);
    expect(subscribedUnits).toEqual(["slave_2"]);

    // Dispatch forced unit switch -> discards form, re-subscribes to slave_3, resets today.
    const forcedEv = new CustomEvent<DeviceConfigSelectUnitDetail>(
      DEVICE_CONFIG_SELECT_UNIT_EVENT,
      {
        cancelable: true,
        detail: { unitKey: "slave_3", entryId: "e1", force: true },
      },
    );
    expect(window.dispatchEvent(forcedEv)).toBe(true);
    await vi.waitFor(() => {
      expect(subscribedUnits).toEqual(["slave_2", "slave_3"]);
    });
    expect(el.shadowRoot?.querySelector("form.sc-form-panel")).toBeNull();

    push(
      makeUnitSchedulePayload({
        unit_key: "slave_3",
        name: "Bedroom",
        today_day_of_week: 5,
      }),
    );
    await el.updateComplete;
    const tabs = Array.from(
      el.shadowRoot?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [],
    );
    expect(tabs[5].getAttribute("aria-selected")).toBe("true");
  });

  it("renders German UI copy with zero raw Modbus register numbers", async () => {
    const el = mountScheduleCard(
      { unit: "slave_2", language: "de" },
      makeMockHass({
        callWS: async () => makeUnitSchedulePayload({ language: "de" }),
      }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector("h2.mv-card-title")).not.toBeNull();
    });
    const text = el.shadowRoot?.textContent ?? "";
    expect(text).toContain("Wochenzeitprogramm");
    expect(text).toContain("Schaltpunkten");
    expect(text).not.toMatch(/\b490\d\d\b|\b41126\b|\b409\d\d\b/);

    // German Add form preset chips + submitting invalid form (duplicate 07:00) is blocked cleanly.
    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-add-btn")?.click();
    await el.updateComplete;
    const form = el.shadowRoot?.querySelector("form.sc-form-panel");
    expect(form?.textContent).toContain("Mo–Fr");
    expect(form?.textContent).toContain("Täglich");
    const tInp = el.shadowRoot?.querySelector<HTMLInputElement>(".sc-time-input");
    expect(tInp).not.toBeNull();
    if (tInp) {
      tInp.value = "bad";
      tInp.dispatchEvent(new Event("input", { bubbles: true }));
    }
    await el.updateComplete;
    expect(tInp?.getAttribute("aria-invalid")).toBe("true");
    form?.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector("form.sc-form-panel")).not.toBeNull();
  });

  it("handles roving tabindex keyboard navigation, Show all toggle, Quick +For Day, day presets, unbalanced sliders, and Escape", async () => {
    const el = mountScheduleCard(
      {
        unit: "slave_2",
        show_unit_badge: true,
        show_profile_badge: true,
        language: "en",
      },
      makeMockHass({
        callWS: async () =>
          makeUnitSchedulePayload({
            today_day_of_week: 0,
            time_program_write_status: "pending",
          }),
      }),
    );

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll('[role="tab"]')).toHaveLength(7);
    });
    expect(el.shadowRoot?.querySelector(".mv-card-header")?.textContent).toContain("Living room");
    expect(el.shadowRoot?.querySelector(".mv-card-header")?.textContent).toContain(
      "M-WRG-II (-FC)",
    );
    expect(el.shadowRoot?.querySelector(".mv-card-header")?.textContent).toContain("Sending…");

    // Keyboard roving tabindex (ArrowDown -> Tuesday index 1).
    const tabs = Array.from(
      el.shadowRoot?.querySelectorAll<HTMLButtonElement>('[role="tab"]') ?? [],
    );
    tabs[0].dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    await el.updateComplete;
    expect(tabs[1].getAttribute("aria-selected")).toBe("true");

    // Show all toggle chip switches detail pane between all 3 points and selected day.
    const showAllBtn = Array.from(
      el.shadowRoot?.querySelectorAll<HTMLButtonElement>(".sc-detail-actions button") ?? [],
    ).find((btn) => btn.textContent?.includes("Show all"));
    showAllBtn?.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelectorAll(".sc-point-row")).toHaveLength(3);
    showAllBtn?.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelectorAll(".sc-point-row")).toHaveLength(1);

    // Quick "+ Add for Tue" opens Add form; test preset chips (Mon-Fri, Sat-Sun, Every day) + toggling a day off.
    const addForDayBtn = Array.from(
      el.shadowRoot?.querySelectorAll<HTMLButtonElement>(".sc-detail-actions button") ?? [],
    ).find((btn) => btn.textContent?.includes("Add for Tue"));
    addForDayBtn?.click();
    await el.updateComplete;
    const presetBtns = Array.from(
      el.shadowRoot?.querySelectorAll<HTMLButtonElement>(".sc-legend-row button") ?? [],
    );
    expect(presetBtns).toHaveLength(3);
    presetBtns[0].click(); // Mon-Fri
    await el.updateComplete;
    presetBtns[1].click(); // Sat-Sun
    await el.updateComplete;
    presetBtns[2].click(); // Every day
    await el.updateComplete;
    el.shadowRoot?.querySelector<HTMLButtonElement>('[data-form-day="0"]')?.click(); // toggle Mon off
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('[data-form-day="0"]')?.getAttribute("aria-pressed")).toBe(
      "false",
    );

    // Switch to unbalanced mode and exercise both supply & extract sliders (preview + commit).
    const modeSelect = el.shadowRoot?.querySelector<HTMLSelectElement>(".sc-mode-select");
    expect(modeSelect).not.toBeNull();
    if (modeSelect) {
      modeSelect.value = "unbalanced";
      modeSelect.dispatchEvent(new Event("change", { bubbles: true }));
    }
    await el.updateComplete;
    const sliders = Array.from(el.shadowRoot?.querySelectorAll("mv-airflow-slider") ?? []);
    expect(sliders).toHaveLength(2);
    sliders[0].dispatchEvent(
      new CustomEvent("airflow-preview", { detail: { value: 20 }, bubbles: true, composed: true }),
    );
    sliders[0].dispatchEvent(
      new CustomEvent("airflow-commit", { detail: { value: 30 }, bubbles: true, composed: true }),
    );
    sliders[1].dispatchEvent(
      new CustomEvent("airflow-preview", { detail: { value: 70 }, bubbles: true, composed: true }),
    );
    sliders[1].dispatchEvent(
      new CustomEvent("airflow-commit", { detail: { value: 80 }, bubbles: true, composed: true }),
    );
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".sc-form-panel")?.textContent).toContain("30\u00a0m³/h");
    expect(el.shadowRoot?.querySelector(".sc-form-panel")?.textContent).toContain("80\u00a0m³/h");

    // Escape closes the open form.
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector("form.sc-form-panel")).toBeNull();

    // Open Edit form, change day chip (replaces single day), then cancel via Cancel button.
    el.shadowRoot
      ?.querySelector<HTMLButtonElement>('.sc-point-actions button[aria-label*="Edit"]')
      ?.click();
    await el.updateComplete;
    el.shadowRoot?.querySelector<HTMLButtonElement>('[data-form-day="4"]')?.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector('[data-form-day="4"]')?.getAttribute("aria-pressed")).toBe(
      "true",
    );
    el.shadowRoot
      ?.querySelector<HTMLButtonElement>(".sc-form-panel .sc-panel-head button")
      ?.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector("form.sc-form-panel")).toBeNull();
  });

  it("handles copy completion (1 & 2 targets), target toggle, Escape close, and partial/full mutation errors with dismiss", async () => {
    let failMode: "none" | "second_copy" | "first_copy" | "save" | "delete" | "refresh" | "clear" =
      "none";
    let copyIdx = 0;
    const callService = vi.fn(async () => {
      throw new Error("Switch unavailable");
    });

    const payload = makeUnitSchedulePayload({
      today_day_of_week: 0,
      copy_targets: [
        makeScheduleCopyTarget({ key: "slave_3", name: "Bedroom", available: true }),
        makeScheduleCopyTarget({ key: "slave_4", name: "Office", available: true }),
        makeScheduleCopyTarget({ key: "slave_5", name: "Attic", available: false }),
      ],
    });

    const el = mountScheduleCard(
      { unit: "slave_2", language: "en" },
      makeMockHass({
        callService,
        callWS: async (msg) => {
          if (msg.type === WS_COMMANDS.unitSchedule) return payload;
          if (msg.type === WS_COMMANDS.copySchedule) {
            copyIdx += 1;
            if (failMode === "first_copy") throw new Error("Copy refused");
            if (failMode === "second_copy" && copyIdx === 2) throw new Error("Second timeout");
            return { source_unit: "slave_2", results: [] };
          }
          if (msg.type === WS_COMMANDS.saveSchedulePoint && failMode === "save") {
            throw new Error("Save error");
          }
          if (msg.type === WS_COMMANDS.deleteSchedulePoint && failMode === "delete") {
            throw new Error("Delete error");
          }
          if (msg.type === WS_COMMANDS.refreshSchedule && failMode === "refresh") {
            throw new Error("Refresh error");
          }
          if (msg.type === WS_COMMANDS.clearSchedule && failMode === "clear") {
            throw new Error("Clear error");
          }
          return { unit_key: "slave_2", points: payload.points };
        },
      }),
    );

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".sc-copy-btn")).not.toBeNull();
    });

    // 1. Master switch error surfaces dismissible error box, which closes on Close click.
    el.shadowRoot?.querySelector<HTMLButtonElement>('[role="switch"]')?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")).not.toBeNull();
    });
    el.shadowRoot?.querySelector<HTMLButtonElement>(".mv-error-box .mv-retry-btn")?.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-error-box")).toBeNull();

    // 2. Copy panel: open, close via Escape, reopen, toggle 2nd target off -> 1-room copy succeeds.
    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-copy-btn")?.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".sc-copy-panel")).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".sc-copy-panel")).toBeNull();

    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-copy-btn")?.click();
    await el.updateComplete;
    const targetChips = Array.from(
      el.shadowRoot?.querySelectorAll<HTMLButtonElement>(".sc-copy-panel .sc-chip-row button") ??
        [],
    );
    expect(targetChips[2].disabled).toBe(true); // Attic offline
    targetChips[1].click(); // unselect Office -> 1 target
    await el.updateComplete;
    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-copy-panel .mv-btn-primary")?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".sc-copy-panel")).toBeNull();
    });
    expect(document.getElementById("mv-fallback-toast")?.textContent).toContain("1 room");

    // 3. Copy 2 rooms succeeds (toast_copied).
    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-copy-btn")?.click();
    await el.updateComplete;
    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-copy-panel .mv-btn-primary")?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".sc-copy-panel")).toBeNull();
    });
    expect(document.getElementById("mv-fallback-toast")?.textContent).toContain("2 rooms");

    // 4. Copy partial failure on 2nd room reports error_partial_write, then close via Close button.
    failMode = "second_copy";
    copyIdx = 0;
    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-copy-btn")?.click();
    await el.updateComplete;
    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-copy-panel .mv-btn-primary")?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain("Bedroom");
    });
    // Also test failure on 1st room.
    failMode = "first_copy";
    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-copy-panel .mv-btn-primary")?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain("Copy refused");
    });
    // Toggle Copy button closes panel, and Close button closes panel.
    el.shadowRoot
      ?.querySelector<HTMLButtonElement>(".sc-copy-panel .sc-panel-head button")
      ?.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".sc-copy-panel")).toBeNull();

    // Re-toggle Copy button closes open copy panel.
    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-copy-btn")?.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".sc-copy-panel")).not.toBeNull();
    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-copy-btn")?.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".sc-copy-panel")).toBeNull();

    // Open Edit form for slot 0 and delete slot 0 -> closes open edit draft cleanly.
    el.shadowRoot
      ?.querySelector<HTMLButtonElement>('.sc-point-actions button[aria-label*="Edit"]')
      ?.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector("form.sc-form-panel")).not.toBeNull();
    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-point-del")?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector("form.sc-form-panel")).toBeNull();
    });

    // 5. Save, Delete, Refresh, Clear error paths all surface localized alert boxes.
    failMode = "save";
    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-add-btn")?.click();
    await el.updateComplete;
    const tInp = el.shadowRoot?.querySelector<HTMLInputElement>(".sc-time-input");
    expect(tInp).not.toBeNull();
    if (tInp) {
      tInp.value = "14:00";
      tInp.dispatchEvent(new Event("input", { bubbles: true }));
    }
    await el.updateComplete;
    el.shadowRoot
      ?.querySelector("form.sc-form-panel")
      ?.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain("Save error");
    });
    el.shadowRoot
      ?.querySelector<HTMLButtonElement>(".sc-form-panel .sc-panel-head button")
      ?.click();
    await el.updateComplete;

    failMode = "delete";
    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-point-del")?.click();
    await el.updateComplete;
    el.shadowRoot?.querySelector<HTMLButtonElement>("[data-delete-confirm]")?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain("Delete error");
    });

    failMode = "refresh";
    const refreshBtn = Array.from(
      el.shadowRoot?.querySelectorAll<HTMLButtonElement>(".sc-actions button") ?? [],
    ).find((btn) => btn.textContent?.includes("Refresh"));
    refreshBtn?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain("Refresh error");
    });

    failMode = "clear";
    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-clear-btn")?.click();
    await el.updateComplete;
    el.shadowRoot?.querySelector<HTMLButtonElement>(".mv-confirm-bar .mv-btn-primary")?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain("Clear error");
    });
  });

  it("handles offline, unsynced, empty schedule, show_header=false, config changes, and payload transitions cleanly", async () => {
    const { hass, push } = makeSubHass(
      makeUnitSchedulePayload({
        unit_key: "slave_2",
        available: false,
        synced_at: null,
        points: [],
      }),
      { emitInitial: true },
    );
    const el = mountScheduleCard(
      {
        entity: "switch.living_time_program",
        show_header: false,
        sync_selected_unit: true,
        language: "en",
      },
      hass,
    );

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".sc-subtitle")).not.toBeNull();
    });
    expect(el.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
    expect(el.shadowRoot?.querySelector(".sc-subtitle")?.textContent).toContain(
      "Waiting for schedule sync",
    );
    expect(el.shadowRoot?.querySelector(".mv-alert-row.sev-warning")).not.toBeNull();
    expect(el.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();

    // Push available schedule with copy targets, open copy panel, then push pruned copy targets + revoked admin.
    push(
      makeUnitSchedulePayload({
        unit_key: "slave_2",
        available: true,
        today_day_of_week: 3, // Thursday (empty day!)
        copy_targets: [
          makeScheduleCopyTarget({ key: "slave_3", name: "Bedroom", available: true }),
          makeScheduleCopyTarget({ key: "slave_4", name: "Office", available: true }),
        ],
      }),
    );
    await el.updateComplete;
    el.shadowRoot?.querySelectorAll<HTMLButtonElement>('[role="tab"]')[3]?.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-empty-state")?.textContent).toContain(
      "No switchpoints scheduled",
    );

    // Open Clear confirm bar, then push 0 points -> reconciles clear confirm bar closed.
    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-clear-btn")?.click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();
    push(makeUnitSchedulePayload({ unit_key: "slave_2", available: true, points: [] }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();

    // Push back points and open copy panel, then push 0 points -> closes copy panel.
    push(
      makeUnitSchedulePayload({
        unit_key: "slave_2",
        available: true,
        copy_targets: [
          makeScheduleCopyTarget({ key: "slave_3", name: "Bedroom", available: true }),
          makeScheduleCopyTarget({ key: "slave_4", name: "Office", available: true }),
        ],
      }),
    );
    await el.updateComplete;
    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-copy-btn")?.click();
    await el.updateComplete;
    // Prune slave_4 as offline while copy panel is open.
    push(
      makeUnitSchedulePayload({
        unit_key: "slave_2",
        available: true,
        copy_targets: [
          makeScheduleCopyTarget({ key: "slave_3", name: "Bedroom", available: true }),
          makeScheduleCopyTarget({ key: "slave_4", name: "Office", available: false }),
        ],
      }),
    );
    await el.updateComplete;
    push(makeUnitSchedulePayload({ unit_key: "slave_2", available: true, points: [] }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".sc-copy-panel")).toBeNull();

    // Revoking can_manage closes open form cleanly.
    push(makeUnitSchedulePayload({ unit_key: "slave_2", available: true }));
    await el.updateComplete;
    el.shadowRoot?.querySelector<HTMLButtonElement>(".sc-add-btn")?.click();
    await el.updateComplete;
    push(makeUnitSchedulePayload({ unit_key: "slave_2", can_manage: false }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector("form.sc-form-panel")).toBeNull();

    // Switching unit via setConfig resets state; turning off sync_selected_unit clears synced override.
    window.dispatchEvent(
      new CustomEvent<DeviceConfigSelectUnitDetail>(DEVICE_CONFIG_SELECT_UNIT_EVENT, {
        cancelable: true,
        detail: { unitKey: "slave_3", entryId: "e1" },
      }),
    );
    // Same-unit re-dispatch is a no-op; empty/non-string detail is ignored.
    window.dispatchEvent(
      new CustomEvent<DeviceConfigSelectUnitDetail>(DEVICE_CONFIG_SELECT_UNIT_EVENT, {
        cancelable: true,
        detail: { unitKey: "slave_3", entryId: "e1" },
      }),
    );
    window.dispatchEvent(
      new CustomEvent(DEVICE_CONFIG_SELECT_UNIT_EVENT, {
        cancelable: true,
        detail: { unitKey: "   ", entryId: null },
      }),
    );
    // Display-only setConfig change preserves current subscription.
    el.setConfig({ unit: "slave_2", show_header: true, sync_selected_unit: true, language: "en" });
    await el.updateComplete;
    el.setConfig({
      unit: "slave_2",
      show_header: false,
      sync_selected_unit: false,
      language: "de",
    });
    await el.updateComplete;
    push(makeUnitSchedulePayload({ unit_key: "slave_5", name: "Guest" }));
    await el.updateComplete;
    push(makeUnitSchedulePayload({ found: false }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
  });

  it("renders post-load error banner with working Retry button when fallback refresh fails", async () => {
    let calls = 0;
    const el = mountScheduleCard(
      { unit: "slave_2", language: "en" },
      makeMockHass({
        states: {
          "switch.living_time_program": { state: "on", last_updated: "2026-12-30T10:00:00Z" },
        },
        callWS: async () => {
          calls += 1;
          if (calls === 2) throw new Error("Transient bus error");
          return makeUnitSchedulePayload({ entry_id: null });
        },
      }),
    );

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector("h2.mv-card-title")).not.toBeNull();
    });

    // Trigger watch-key refresh that fails -> post-load error banner appears with Retry button.
    el.hass = makeMockHass({
      states: {
        "switch.living_time_program": { state: "off", last_updated: "2026-12-30T10:01:00Z" },
      },
      callWS: async () => {
        calls += 1;
        if (calls === 2) throw new Error("Transient bus error");
        return makeUnitSchedulePayload({ entry_id: null });
      },
    });
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")).not.toBeNull();
    });
    el.shadowRoot?.querySelector<HTMLButtonElement>(".mv-retry-btn")?.click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")).toBeNull();
    });
  });

  it("wires aria-controls on day tabs, localizes day presets, scopes entry_id, blocks switch while busy, and avoids false cancel toast on last copy target", async () => {
    const copyGate = createDeferred<unknown>();
    const el = mountScheduleCard(
      { unit: "slave_2", entry_id: "entry_a", sync_selected_unit: true, language: "de" },
      makeMockHass({
        callWS: async (msg) => {
          if (msg.type === WS_COMMANDS.copySchedule) {
            await copyGate.promise;
            return { results: [] };
          }
          return makeUnitSchedulePayload({
            language: "de",
            entry_id: "entry_a",
            name: "Wohnzimmer",
            copy_targets: [
              makeScheduleCopyTarget({ key: "slave_3", name: "Schlafzimmer", available: true }),
            ],
          });
        },
      }),
    );

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll('[role="tab"]')).toHaveLength(7);
    });
    const root = el.shadowRoot!;

    // Every weekday tab declares aria-controls pointing to the rendered tabpanel ID.
    const panelId = root.querySelector('[role="tabpanel"]')?.id;
    expect(panelId).toBeTruthy();
    for (const tab of root.querySelectorAll('[role="tab"]')) {
      expect(tab.getAttribute("aria-controls")).toBe(panelId);
    }

    // Add form uses localized German day preset labels from locale catalog.
    root.querySelector<HTMLButtonElement>(".sc-add-btn")!.click();
    await el.updateComplete;
    const formText = root.querySelector("form.sc-form-panel")?.textContent ?? "";
    expect(formText).toContain("Mo–Fr");
    expect(formText).toContain("Sa–So");
    expect(formText).toContain("Täglich");

    // Different entry_id events are ignored before handled=true or preventDefault() even while form is open!
    const otherEntryEv = new CustomEvent<DeviceConfigSelectUnitDetail>(
      DEVICE_CONFIG_SELECT_UNIT_EVENT,
      {
        detail: { unitKey: "slave_3", entryId: "entry_b", checkOnly: true, handled: false },
        cancelable: true,
      },
    );
    window.dispatchEvent(otherEntryEv);
    expect(otherEntryEv.defaultPrevented).toBe(false);
    expect(otherEntryEv.detail.handled).toBe(false);

    // Close form, start Copy to the single target, verify busy state blocks same-entry switching,
    // and verify cancelling during the last target's in-flight write resolves with success (no false Cancelled toast).
    root.querySelector<HTMLButtonElement>(".sc-panel-head button.sc-panel-close")!.click();
    await el.updateComplete;
    root.querySelector<HTMLButtonElement>(".sc-copy-btn")!.click();
    await el.updateComplete;
    root.querySelector<HTMLButtonElement>(".sc-copy-panel .mv-btn-primary")!.click();
    await el.updateComplete;

    const busyEv = new CustomEvent<DeviceConfigSelectUnitDetail>(DEVICE_CONFIG_SELECT_UNIT_EVENT, {
      detail: { unitKey: "slave_3", entryId: "entry_a", checkOnly: true, handled: false },
      cancelable: true,
    });
    window.dispatchEvent(busyEv);
    expect(busyEv.detail.handled).toBe(true);
    expect(busyEv.defaultPrevented).toBe(true);
    expect(busyEv.detail.blockedByUnitName).toBe("Wohnzimmer");

    // Click Cancel while the single (last) target WS write is in flight, then let it finish.
    root.querySelector<HTMLButtonElement>(".sc-copy-progress button")!.click();
    copyGate.resolve({});
    await vi.waitFor(() => {
      expect(root.querySelector(".sc-copy-panel")).toBeNull();
    });
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe(
      "Zeitprogramm auf 1 Raum kopiert",
    );

    // Changing entry_id via setConfig resets target scope cleanly and re-announces sibling readiness.
    el.setConfig({
      unit: "slave_2",
      entry_id: "entry_b",
      sync_selected_unit: true,
      language: "de",
    });
    await el.updateComplete;
  });

  it("renders compact header status chip when offline and falls back to inline alert when headerless", async () => {
    const { hass, push } = makeSubHass(
      makeUnitSchedulePayload({ available: false, gateway_connected: false }),
    );
    const el = mountScheduleCard({ unit: "slave_2", show_header: true, language: "en" }, hass);
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-icon-badge.is-off")).not.toBeNull();
    });
    const root = el.shadowRoot!;
    expect(root.querySelector(".sc-header-trailing .mv-chip.is-muted")?.textContent).toContain(
      "Gateway offline",
    );
    expect(root.querySelector(".mv-alert-row")).toBeNull();

    // Headerless fallback renders gateway-offline alert.
    el.setConfig({ unit: "slave_2", show_header: false, language: "en" });
    await el.updateComplete;
    expect(root.querySelector(".mv-alert-row")?.textContent).toContain(
      "Meltem gateway is disconnected",
    );

    // Single-unit offline with header renders warn badge + Unavailable chip and no body alert.
    el.setConfig({ unit: "slave_2", show_header: true, language: "en" });
    push(makeUnitSchedulePayload({ available: false, gateway_connected: true }));
    await el.updateComplete;
    expect(root.querySelector(".mv-icon-badge.is-warn")).not.toBeNull();
    expect(root.querySelector(".sc-header-trailing .mv-chip.is-warn")?.textContent).toContain(
      "Unavailable",
    );
    expect(root.querySelector(".mv-alert-row")).toBeNull();

    // Headerless single-unit offline renders unit_offline alert.
    el.setConfig({ unit: "slave_2", show_header: false, language: "en" });
    await el.updateComplete;
    expect(root.querySelector(".mv-alert-row")?.textContent).toContain(
      "Unit is currently unreachable",
    );

    // Split-brain payload (gateway_connected=false while available=true) shows Gateway offline and disables all write controls.
    el.setConfig({ unit: "slave_2", show_header: true, language: "en" });
    push(makeUnitSchedulePayload({ available: true, gateway_connected: false }));
    await el.updateComplete;
    expect(root.querySelector(".mv-icon-badge.is-off")).not.toBeNull();
    expect(root.querySelector(".sc-header-trailing .mv-chip.is-muted")?.textContent).toContain(
      "Gateway offline",
    );
    expect(root.querySelector<HTMLButtonElement>(".mv-switch")?.disabled).toBe(true);
    expect(root.querySelector<HTMLButtonElement>(".sc-add-btn")?.disabled).toBe(true);
    expect(root.querySelector<HTMLButtonElement>(".sc-copy-btn")?.disabled).toBe(true);
    expect(root.querySelector<HTMLButtonElement>(".sc-clear-btn")?.disabled).toBe(true);
    el.setConfig({ unit: "slave_2", show_header: false, language: "en" });
    await el.updateComplete;
    expect(root.querySelector(".mv-alert-row")?.textContent).toContain(
      "Meltem gateway is disconnected",
    );
  });

  it("renders calm Initializing chip and headerless info notice during startup while disabling writes and prioritizing gateway disconnect", async () => {
    const { hass, push } = makeSubHass(
      makeUnitSchedulePayload({ available: false, initializing: true, gateway_connected: true }),
    );
    const el = mountScheduleCard({ unit: "slave_2", show_header: true, language: "en" }, hass);
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-icon-badge.is-off")).not.toBeNull();
    });
    const root = el.shadowRoot!;
    const chip = root.querySelector(".sc-header-trailing .mv-chip.is-muted");
    expect(chip?.textContent).toContain("Initializing…");
    expect(chip?.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:progress-clock");
    expect(root.querySelector<HTMLButtonElement>(".mv-switch")?.disabled).toBe(true);
    expect(root.querySelector<HTMLButtonElement>(".sc-add-btn")?.disabled).toBe(true);
    expect(root.querySelector<HTMLButtonElement>(".sc-copy-btn")?.disabled).toBe(true);
    expect(root.querySelector<HTMLButtonElement>(".sc-clear-btn")?.disabled).toBe(true);
    expect(root.querySelector(".mv-alert-row")).toBeNull();

    // Headerless mode shows calm info alert.
    el.setConfig({ unit: "slave_2", show_header: false, language: "en" });
    await el.updateComplete;
    const infoAlert = root.querySelector(".mv-alert-row.sev-info");
    expect(infoAlert).not.toBeNull();
    expect(infoAlert?.textContent).toContain("Initializing…");
    expect(infoAlert?.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:progress-clock");

    // Gateway disconnect takes priority over initializing.
    el.setConfig({ unit: "slave_2", show_header: true, language: "en" });
    push(
      makeUnitSchedulePayload({ available: false, initializing: true, gateway_connected: false }),
    );
    await el.updateComplete;
    expect(root.querySelector(".sc-header-trailing .mv-chip.is-muted")?.textContent).toContain(
      "Gateway offline",
    );
  });

  it("toggles master schedule switch ON from off, handles entryless mutations and copy target re-select, and ignores mid-flight completions after disconnect", async () => {
    const callService = vi.fn(async () => undefined);
    const saveGate = createDeferred<unknown>();
    const copyGate = createDeferred<unknown>();
    const wsCalls: Array<Record<string, unknown>> = [];

    const el = mountScheduleCard(
      { unit: "slave_2", language: "en" },
      makeMockHass({
        callService,
        callWS: async (msg) => {
          wsCalls.push(msg);
          if (msg.type === WS_COMMANDS.saveSchedulePoint) {
            await saveGate.promise;
            return { ok: true };
          }
          if (msg.type === WS_COMMANDS.copySchedule) {
            await copyGate.promise;
            return { results: [] };
          }
          return makeUnitSchedulePayload({
            entry_id: null,
            time_program_active: false,
            copy_targets: [
              makeScheduleCopyTarget({ key: "slave_3", name: "Bedroom", available: true }),
            ],
          });
        },
      }),
    );

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-switch")).not.toBeNull();
    });
    const root = el.shadowRoot!;

    // 1. Master switch OFF -> ON invokes switch.turn_on.
    root.querySelector<HTMLButtonElement>(".mv-switch")!.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("switch", "turn_on", {
        entity_id: "switch.living_time_program",
      });
    });

    // 2. Open copy panel, toggle target off then back on, then trigger copy and disconnect mid-flight.
    root.querySelector<HTMLButtonElement>(".sc-copy-btn")!.click();
    await el.updateComplete;
    const targetChip = root.querySelector<HTMLButtonElement>(".sc-copy-panel .sc-chip-row button")!;
    targetChip.click();
    await el.updateComplete;
    expect(targetChip.getAttribute("aria-pressed")).toBe("false");
    targetChip.click();
    await el.updateComplete;
    expect(targetChip.getAttribute("aria-pressed")).toBe("true");
    root.querySelector<HTMLButtonElement>(".sc-copy-panel .mv-btn-primary")!.click();
    await el.updateComplete;
    el.remove();
    copyGate.resolve({});
    await Promise.resolve();
    await Promise.resolve();

    // 3. Entryless save rejected/resolved after disconnect exits cleanly without crashing.
    const el2 = mountScheduleCard(
      { unit: "slave_2", language: "en" },
      makeMockHass({
        callWS: async (msg) => {
          if (msg.type === WS_COMMANDS.saveSchedulePoint) {
            await saveGate.promise;
            return { ok: true };
          }
          return makeUnitSchedulePayload({ entry_id: null });
        },
      }),
    );
    await vi.waitFor(() => {
      expect(el2.shadowRoot?.querySelector(".sc-add-btn")).not.toBeNull();
    });
    el2.shadowRoot!.querySelector<HTMLButtonElement>(".sc-add-btn")!.click();
    await el2.updateComplete;
    const timeInput = el2.shadowRoot!.querySelector<HTMLInputElement>("input.sc-time-input")!;
    timeInput.value = "12:30";
    timeInput.dispatchEvent(new Event("input", { bubbles: true }));
    await el2.updateComplete;
    el2
      .shadowRoot!.querySelector<HTMLFormElement>("form.sc-form-panel")!
      .dispatchEvent(new Event("submit", { cancelable: true }));
    el2.remove();
    saveGate.reject(new Error("late save error"));
    await Promise.resolve();
    await Promise.resolve();
    expect(wsCalls.some((m) => m.type === WS_COMMANDS.copySchedule && !("entry_id" in m))).toBe(
      true,
    );
  });

  it("wires deterministic aria-controls/panel IDs on all 5 popout triggers and clears open popout state on disconnect without leaking pointerdown listeners", async () => {
    const { hass } = makeSubHass(makeUnitSchedulePayload());
    const el = mountScheduleCard({ unit: "slave_2", language: "en" }, hass);
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".sc-add-btn")).not.toBeNull();
    });
    const root = el.shadowRoot!;

    // 1) Toolbar Add -> form panel ID
    const addBtn = root.querySelector<HTMLButtonElement>(".sc-add-btn")!;
    addBtn.click();
    await el.updateComplete;
    const formPanel = root.querySelector<HTMLElement>("form.sc-form-panel")!;
    expect(formPanel.id).toMatch(/^sc\d+-form-panel$/);
    expect(addBtn.getAttribute("aria-controls")).toBe(formPanel.id);

    // 2) Toolbar Copy -> copy panel ID
    const copyBtn = root.querySelector<HTMLButtonElement>(".sc-copy-btn")!;
    copyBtn.click();
    await el.updateComplete;
    const copyPanel = root.querySelector<HTMLElement>(".sc-copy-panel")!;
    expect(copyPanel.id).toMatch(/^sc\d+-copy-panel$/);
    expect(copyBtn.getAttribute("aria-controls")).toBe(copyPanel.id);

    // 3) Toolbar Clear all -> clear confirm ID
    const clearBtn = root.querySelector<HTMLButtonElement>(".sc-clear-btn")!;
    clearBtn.click();
    await el.updateComplete;
    const clearBar = root.querySelector<HTMLElement>(".mv-confirm-bar")!;
    expect(clearBar.id).toMatch(/^sc\d+-clear-confirm$/);
    expect(clearBtn.getAttribute("aria-controls")).toBe(clearBar.id);

    // 4) Day Add -> form panel ID
    const dayAddBtn = root.querySelector<HTMLButtonElement>(".sc-day-add-btn")!;
    dayAddBtn.click();
    await el.updateComplete;
    expect(dayAddBtn.getAttribute("aria-controls")).toBe(
      root.querySelector<HTMLElement>("form.sc-form-panel")!.id,
    );

    // 5) Row Edit -> form panel ID
    const rowEditBtn = root.querySelector<HTMLButtonElement>(".sc-point-edit")!;
    rowEditBtn.click();
    await el.updateComplete;
    expect(rowEditBtn.getAttribute("aria-controls")).toBe(
      root.querySelector<HTMLElement>("form.sc-form-panel")!.id,
    );

    // Disconnecting clears open popout state and leaves no leaked pointerdown listener.
    const removeSpy = vi.spyOn(document, "removeEventListener");
    el.remove();
    expect(removeSpy).toHaveBeenCalledWith("pointerdown", expect.any(Function), { capture: true });
    document.body.appendChild(el);
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector("form.sc-form-panel")).toBeNull();
    removeSpy.mockRestore();
  });

  it("handles inside/outside pointerdown across all popouts, toggles Add/Edit triggers closed, and ignores Escape while busy", async () => {
    const saveGate = createDeferred<unknown>();
    const { hass } = makeSubHass(makeUnitSchedulePayload(), {
      callWS: async (msg) => {
        if (msg.type === WS_COMMANDS.saveSchedulePoint) {
          await saveGate.promise;
          return { ok: true };
        }
        return { ok: true };
      },
    });
    const el = mountScheduleCard({ unit: "slave_2", language: "en" }, hass);
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".sc-add-btn")).not.toBeNull();
    });
    const root = el.shadowRoot!;

    // 1) Copy popout: inside pointerdown keeps open; outside closes.
    root.querySelector<HTMLButtonElement>(".sc-copy-btn")!.click();
    await el.updateComplete;
    root
      .querySelector<HTMLElement>(".sc-copy-panel")!
      .dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(root.querySelector(".sc-copy-panel")).not.toBeNull();
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(root.querySelector(".sc-copy-panel")).toBeNull();

    // 2) Clear-all confirm popout: inside pointerdown keeps open; outside closes.
    root.querySelector<HTMLButtonElement>(".sc-clear-btn")!.click();
    await el.updateComplete;
    root
      .querySelector<HTMLElement>(".mv-confirm-bar")!
      .dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(root.querySelector(".mv-confirm-bar")).not.toBeNull();
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(root.querySelector(".mv-confirm-bar")).toBeNull();

    // 3) Toolbar Add form: second click toggles closed; inside pointerdown keeps open; outside closes.
    const addBtn = root.querySelector<HTMLButtonElement>(".sc-add-btn")!;
    addBtn.click();
    await el.updateComplete;
    expect(root.querySelector("form.sc-form-panel")).not.toBeNull();
    addBtn.click();
    await el.updateComplete;
    expect(root.querySelector("form.sc-form-panel")).toBeNull();

    addBtn.click();
    await el.updateComplete;
    root
      .querySelector<HTMLElement>("form.sc-form-panel")!
      .dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(root.querySelector("form.sc-form-panel")).not.toBeNull();
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(root.querySelector("form.sc-form-panel")).toBeNull();

    // 4) Day Add form: inside pointerdown keeps open; outside closes.
    root.querySelector<HTMLButtonElement>(".sc-day-add-btn")!.click();
    await el.updateComplete;
    root
      .querySelector<HTMLElement>("form.sc-form-panel")!
      .dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(root.querySelector("form.sc-form-panel")).not.toBeNull();
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(root.querySelector("form.sc-form-panel")).toBeNull();

    // 5) Row Edit form: second click toggles closed; inside pointerdown keeps open; outside closes.
    const rowEditBtn = root.querySelector<HTMLButtonElement>(".sc-point-edit")!;
    rowEditBtn.click();
    await el.updateComplete;
    expect(root.querySelector("form.sc-form-panel")).not.toBeNull();
    rowEditBtn.click();
    await el.updateComplete;
    expect(root.querySelector("form.sc-form-panel")).toBeNull();

    rowEditBtn.click();
    await el.updateComplete;
    root
      .querySelector<HTMLElement>("form.sc-form-panel")!
      .dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(root.querySelector("form.sc-form-panel")).not.toBeNull();
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await el.updateComplete;
    expect(root.querySelector("form.sc-form-panel")).toBeNull();

    // 6) While saving (busy), Escape does not close the open form.
    addBtn.click();
    await el.updateComplete;
    const timeInput = root.querySelector<HTMLInputElement>("input.sc-time-input")!;
    timeInput.value = "14:15";
    timeInput.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;
    root
      .querySelector<HTMLFormElement>("form.sc-form-panel")!
      .dispatchEvent(new Event("submit", { cancelable: true }));
    await el.updateComplete;

    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await el.updateComplete;
    expect(root.querySelector("form.sc-form-panel")).not.toBeNull();

    saveGate.resolve({ ok: true });
    await vi.waitFor(() => {
      expect(root.querySelector("form.sc-form-panel")).toBeNull();
    });
  });

  it("renders inactive schedule state, carry-over legend, toolbar toggle modifier, and deterministic ticking now indicator", async () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date("2026-12-22T20:00:00Z"));
      const { hass, push } = makeSubHass(
        makeUnitSchedulePayload({
          today_day_of_week: 2,
          today_minute_of_day: 720,
          time_program_active: false,
        }),
        { emitInitial: true },
      );

      const el = mountScheduleCard({ unit: "slave_2", language: "en" }, hass);
      await vi.waitFor(() => {
        expect(el.shadowRoot?.querySelector(".sc-timeline-section")).not.toBeNull();
      });
      const root = el.shadowRoot!;

      // Inactive timeline adds .is-inactive and calm non-color hint with pause icon.
      const timeline = root.querySelector(".sc-timeline-section")!;
      expect(timeline.classList.contains("is-inactive")).toBe(true);
      const hint = timeline.querySelector(".sc-inactive-hint");
      expect(hint).not.toBeNull();
      expect(hint?.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:pause-circle-outline");
      expect(hint?.textContent).toContain("Weekly schedule is turned off");

      // Carry-over swatch appears in legend when points exist.
      const carryLegendSwatch = root.querySelector(
        ".sc-legend .sc-legend-swatch.sc-seg-medium.is-carryover",
      );
      expect(carryLegendSwatch).not.toBeNull();
      expect(root.querySelector(".sc-legend")?.textContent).toContain("Carried over");

      // Standalone mode omits .has-trailing-toggle; embedded mode adds it.
      expect(root.querySelector(".sc-actions")?.classList.contains("has-trailing-toggle")).toBe(
        false,
      );

      // Now indicator renders strictly on today's track (day 2) at deterministic 50.00%.
      const tracks = Array.from(root.querySelectorAll<HTMLElement>(".sc-track"));
      expect(tracks).toHaveLength(7);
      tracks.forEach((track, idx) => {
        const line = track.querySelector<HTMLElement>(".sc-now-line");
        if (idx === 2) {
          expect(line).not.toBeNull();
          expect(line?.getAttribute("aria-hidden")).toBe("true");
          expect(line?.style.left).toBe("50.00%");
        } else {
          expect(line).toBeNull();
        }
      });

      // Advancing 15 minutes moves the vertical indicator deterministically without a new push.
      vi.advanceTimersByTime(15 * 60_000);
      await el.updateComplete;
      const expectedAfter15Min = `${((735 / 1440) * 100).toFixed(2)}%`;
      expect(tracks[2].querySelector<HTMLElement>(".sc-now-line")?.style.left).toBe(
        expectedAfter15Min,
      );

      // Reconnecting resumes ticking cleanly after re-subscription.
      el.remove();
      document.body.appendChild(el);
      await el.updateComplete;
      vi.advanceTimersByTime(60_000);
      await el.updateComplete;
      const expectedAfterReconnectTick = `${((721 / 1440) * 100).toFixed(2)}%`;
      expect(
        el.shadowRoot
          ?.querySelectorAll<HTMLElement>(".sc-track")[2]
          ?.querySelector<HTMLElement>(".sc-now-line")?.style.left,
      ).toBe(expectedAfterReconnectTick);

      // Turning schedule active removes .is-inactive and hint; empty points hides carry-over legend.
      push(
        makeUnitSchedulePayload({
          today_day_of_week: 2,
          today_minute_of_day: -1,
          time_program_active: true,
          points: [],
        }),
      );
      await el.updateComplete;
      expect(
        el.shadowRoot?.querySelector(".sc-timeline-section")?.classList.contains("is-inactive"),
      ).toBe(false);
      expect(el.shadowRoot?.querySelector(".sc-inactive-hint")).toBeNull();
      expect(el.shadowRoot?.querySelector(".sc-legend-swatch.is-carryover")).toBeNull();
      expect(el.shadowRoot?.querySelector(".sc-now-line")).toBeNull();

      // Embedded mode (show_header=false) adds .has-trailing-toggle on .sc-actions.
      el.setConfig({ unit: "slave_2", show_header: false, language: "en" });
      await el.updateComplete;
      expect(
        el.shadowRoot?.querySelector(".sc-actions")?.classList.contains("has-trailing-toggle"),
      ).toBe(true);

      // Not-found payload stops the clock cleanly.
      push(makeUnitSchedulePayload({ found: false }));
      await el.updateComplete;
      expect(el.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("surfaces manual-override notice, gateway clock warning, conflict recovery resync, weekday-grouped Show all, and DirtyGuard hooks", async () => {
    const wsCalls: Record<string, unknown>[] = [];
    let failSaveConflict = true;
    const basePayload = makeUnitSchedulePayload({
      time_program_active: true,
      points: [
        {
          slot: 0,
          day_of_week: 0,
          hour: 7,
          minute: 0,
          supply_airflow: 40,
          extract_airflow: 40,
          mode: "manual",
        },
        {
          slot: 1,
          day_of_week: 2,
          hour: 19,
          minute: 30,
          supply_airflow: 20,
          extract_airflow: 20,
          mode: "manual",
        },
      ],
    });
    const { hass } = makeSubHass(basePayload, {
      states: {
        "switch.living_time_program": {
          state: "on",
          attributes: { manual_override: true },
        },
      },
      callWS: async (msg) => {
        wsCalls.push(msg);
        if (msg.type === WS_COMMANDS.saveSchedulePoint && failSaveConflict) {
          throw { code: "conflict", message: "slot modified externally" };
        }
        return { ok: true };
      },
    });

    const el = mountScheduleCard(
      { unit: "slave_2", language: "en", gateway_clock_status: "no_ntp" },
      hass,
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".sc-status-notices")).not.toBeNull();
    });
    const notices = el.shadowRoot!.querySelector(".sc-status-notices")!.textContent ?? "";
    expect(notices).toContain("Manual override");
    expect(notices).toContain("NTP");

    // Show all groups switchpoints under weekday headers.
    el.shadowRoot!.querySelector<HTMLButtonElement>("button.mv-chip[aria-pressed]")!.click();
    await el.updateComplete;
    const dayGroups = el.shadowRoot!.querySelectorAll(".sc-day-group");
    expect(dayGroups.length).toBe(2);

    // Opening form & modifying time marks schedule dirty for DirtyGuard; conflict surfaces resync bar.
    expect(el.hasUnsavedChanges()).toBe(false);
    el.shadowRoot!.querySelector<HTMLButtonElement>(".sc-point-edit")!.click();
    await el.updateComplete;
    const timeInp = el.shadowRoot!.querySelector<HTMLInputElement>(".sc-time-input")!;
    timeInp.value = "08:15";
    timeInp.dispatchEvent(new Event("input", { bubbles: true }));
    await el.updateComplete;
    expect(el.hasUnsavedChanges()).toBe(true);

    el.shadowRoot!.querySelector("form.sc-form-panel")!.dispatchEvent(
      new Event("submit", { cancelable: true, bubbles: true }),
    );
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".sc-conflict-bar")).not.toBeNull();
    });

    failSaveConflict = false;
    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-action="resync"]')!.click();
    await vi.waitFor(() => {
      expect(wsCalls.some((c) => c.type === WS_COMMANDS.refreshSchedule)).toBe(true);
    });
    el.discardUnsavedChanges();
    await vi.waitFor(() => {
      expect(el.hasUnsavedChanges()).toBe(false);
    });
  });
});
