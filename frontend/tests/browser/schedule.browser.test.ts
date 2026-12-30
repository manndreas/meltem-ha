import { describe, expect, it, vi } from "vitest";
import { commands, userEvent } from "vitest/browser";

import { MeltemScheduleCard } from "../../src/cards/schedule/schedule-card.ts";
import { SCHEDULE_STYLES } from "../../src/cards/schedule/schedule-styles.ts";
import { defineElementOnce } from "../../src/registry.ts";
import {
  DEVICE_CONFIG_SELECT_UNIT_EVENT,
  type DeviceConfigSelectUnitDetail,
  WS_COMMANDS,
} from "../../src/shared/ws_commands.ts";
import type { UnitSchedulePayload } from "../../src/types.ts";
import {
  makeScheduleCopyTarget,
  makeScheduleSwitchPoint,
  makeUnitSchedulePayload,
} from "../helpers/fixtures.ts";
import { makeSubHass } from "../helpers/hass.ts";
import {
  assertNoOverflow,
  compositeOver,
  contrastRatio,
  makeBrowserHass,
  mountCard,
  parseRgba,
  setupBrowserSuite,
} from "./browser_helpers.ts";

const SCHEDULE_BROWSER_TAG = "mv-browser-schedule-card";
defineElementOnce(SCHEDULE_BROWSER_TAG, MeltemScheduleCard);

setupBrowserSuite();

function makeRichSchedulePayload(
  overrides: Partial<UnitSchedulePayload> = {},
): UnitSchedulePayload {
  return makeUnitSchedulePayload({
    language: "de",
    name: "Wohnzimmer",
    today_day_of_week: 2, // Wednesday
    points: [
      makeScheduleSwitchPoint({ slot: 0, day_of_week: 0, hour: 7, minute: 0, mode: "medium" }),
      makeScheduleSwitchPoint({ slot: 1, day_of_week: 0, hour: 22, minute: 0, mode: "low" }),
      makeScheduleSwitchPoint({
        slot: 2,
        day_of_week: 2,
        hour: 7,
        minute: 30,
        mode: "manual",
        supply_airflow: 40,
      }),
      makeScheduleSwitchPoint({ slot: 3, day_of_week: 2, hour: 18, minute: 0, mode: "high" }),
      makeScheduleSwitchPoint({
        slot: 4,
        day_of_week: 4,
        hour: 19,
        minute: 0,
        mode: "unbalanced",
        supply_airflow: 30,
        extract_airflow: 80,
      }),
      makeScheduleSwitchPoint({ slot: 5, day_of_week: 6, hour: 23, minute: 0, mode: "off" }),
    ],
    copy_targets: [
      makeScheduleCopyTarget({
        key: "slave_3",
        name: "Schlafzimmer",
        profile: "ii_f",
        profile_label: "M-WRG-II (-F)",
        incompatible_modes: ["automatic"],
      }),
      makeScheduleCopyTarget({
        key: "slave_4",
        name: "Büro",
        profile: "ii_plain",
        profile_label: "M-WRG-II",
        incompatible_modes: [],
      }),
    ],
    ...overrides,
  });
}

describe("MeltemScheduleCard browser behavior, a11y, layout & RTL", () => {
  it("pre-selects server today_day_of_week, navigates 7-day roving tabindex with keyboard, and renders hatched carry-over", async () => {
    const mounted = await mountCard<MeltemScheduleCard>({
      tag: SCHEDULE_BROWSER_TAG,
      config: { unit: "slave_2", language: "de" },
      hass: makeBrowserHass(makeRichSchedulePayload(), "de"),
      width: 640,
      waitForSelector: '[role="tablist"]',
    });

    try {
      const root = mounted.card.shadowRoot!;
      const tablist = root.querySelector<HTMLElement>('[role="tablist"]');
      expect(tablist?.getAttribute("aria-orientation")).toBe("vertical");

      const tabs = Array.from(root.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
      expect(tabs).toHaveLength(7);

      // Wednesday (index 2) is pre-selected from server today_day_of_week.
      expect(tabs[2].getAttribute("aria-selected")).toBe("true");
      expect(tabs[2].tabIndex).toBe(0);
      expect(tabs[2].querySelector(".sc-today-dot")).not.toBeNull();
      expect(root.querySelector('[role="tabpanel"]')?.getAttribute("aria-labelledby")).toBe(
        tabs[2].id,
      );

      // Overnight carry-over segment renders diagonal stripe hatching with full opacity (never low opacity).
      const carrySeg = tabs[2].querySelector<HTMLElement>(".sc-seg.is-carryover");
      expect(carrySeg).not.toBeNull();
      const carryStyle = getComputedStyle(carrySeg!);
      expect(carryStyle.backgroundImage).toContain("repeating-linear-gradient");
      expect(carryStyle.opacity).toBe("1");

      // Roving tabindex: ArrowDown -> Thu (3), End -> Sun (6), ArrowDown wraps -> Mon (0), Home -> Mon (0), ArrowUp wraps -> Sun (6).
      tabs[2].focus();
      await userEvent.keyboard("{ArrowDown}");
      await mounted.card.updateComplete;
      expect(tabs[3].getAttribute("aria-selected")).toBe("true");
      expect(root.activeElement).toBe(tabs[3]);

      await userEvent.keyboard("{End}");
      await mounted.card.updateComplete;
      expect(tabs[6].getAttribute("aria-selected")).toBe("true");
      expect(root.activeElement).toBe(tabs[6]);

      await userEvent.keyboard("{ArrowDown}");
      await mounted.card.updateComplete;
      expect(tabs[0].getAttribute("aria-selected")).toBe("true");
      expect(root.activeElement).toBe(tabs[0]);

      await userEvent.keyboard("{ArrowUp}");
      await mounted.card.updateComplete;
      expect(tabs[6].getAttribute("aria-selected")).toBe("true");
      expect(root.activeElement).toBe(tabs[6]);

      await userEvent.keyboard("{Home}");
      await mounted.card.updateComplete;
      expect(tabs[0].getAttribute("aria-selected")).toBe("true");
      expect(root.activeElement).toBe(tabs[0]);
    } finally {
      mounted.cleanup();
    }
  });

  it("supports admin Add, Edit, Delete, Clear All, and sequential Copy + Cancel in Chromium", async () => {
    const wsCalls: Array<Record<string, unknown>> = [];
    const firstCopyGate: { release: (() => void) | null } = { release: null };
    let copyCount = 0;

    const payload = makeRichSchedulePayload();
    const hass = makeBrowserHass(async (msg) => {
      wsCalls.push({ ...msg });
      if (msg.type === WS_COMMANDS.unitSchedule) return payload;
      if (msg.type === WS_COMMANDS.copySchedule) {
        copyCount += 1;
        if (copyCount === 1) {
          await new Promise<void>((resolve) => {
            firstCopyGate.release = resolve;
          });
        }
        return { source_unit: "slave_2", results: [] };
      }
      return { unit_key: "slave_2", points: payload.points };
    }, "de");

    const mounted = await mountCard<MeltemScheduleCard>({
      tag: SCHEDULE_BROWSER_TAG,
      config: { unit: "slave_2", language: "de" },
      hass,
      width: 640,
      waitForSelector: ".sc-add-btn",
    });

    try {
      const root = mounted.card.shadowRoot!;

      // Open Add form, switch to unbalanced mode, verify both <mv-airflow-slider> controls have max=100 step=10.
      root.querySelector<HTMLButtonElement>(".sc-add-btn")!.click();
      await mounted.card.updateComplete;
      const select = root.querySelector<HTMLSelectElement>(".sc-mode-select")!;
      select.value = "unbalanced";
      select.dispatchEvent(new Event("change", { bubbles: true }));
      await mounted.card.updateComplete;

      const sliders = Array.from(
        root.querySelectorAll<HTMLElement & { max: number; step: number }>("mv-airflow-slider"),
      );
      expect(sliders).toHaveLength(2);
      expect(sliders[0].max).toBe(100);
      expect(sliders[0].step).toBe(10);
      expect(sliders[1].max).toBe(100);
      expect(sliders[1].step).toBe(10);

      // Submit Add form and wait for form to close & controls to re-enable.
      root.querySelector<HTMLButtonElement>('form.sc-form-panel button[type="submit"]')!.click();
      await vi.waitFor(() => {
        expect(root.querySelector("form.sc-form-panel")).toBeNull();
      });
      expect(wsCalls.some((c) => c.type === WS_COMMANDS.saveSchedulePoint)).toBe(true);

      // Edit first switchpoint on Wednesday and save.
      wsCalls.length = 0;
      const editBtn = root.querySelector<HTMLButtonElement>(
        '.sc-point-actions button[aria-label*="bearbeiten"]',
      )!;
      editBtn.click();
      await mounted.card.updateComplete;
      expect(root.querySelector("form.sc-form-panel")).not.toBeNull();
      root.querySelector<HTMLButtonElement>('form.sc-form-panel button[type="submit"]')!.click();
      await vi.waitFor(() => {
        expect(root.querySelector("form.sc-form-panel")).toBeNull();
      });
      expect(wsCalls.find((c) => c.type === WS_COMMANDS.saveSchedulePoint)).toMatchObject({
        slot: 2,
        expected_day: 2,
        expected_hour: 7,
        expected_minute: 30,
      });

      // Delete switchpoint.
      wsCalls.length = 0;
      root.querySelector<HTMLButtonElement>(".sc-point-del")!.click();
      await vi.waitFor(() => {
        expect(wsCalls.some((c) => c.type === WS_COMMANDS.deleteSchedulePoint)).toBe(true);
      });
      const copyBtn = root.querySelector<HTMLButtonElement>(".sc-copy-btn")!;
      await vi.waitFor(() => {
        expect(copyBtn.disabled).toBe(false);
      });

      // Open Copy panel and cancel mid-copy.
      copyBtn.click();
      await mounted.card.updateComplete;
      root.querySelector<HTMLButtonElement>(".sc-copy-panel .mv-btn-primary")!.click();
      await vi.waitFor(() => {
        expect(root.querySelector(".sc-copy-progress")).not.toBeNull();
      });
      root.querySelector<HTMLButtonElement>(".sc-copy-progress button")!.click();
      firstCopyGate.release?.();
      await vi.waitFor(() => {
        expect(root.querySelector(".sc-copy-progress")).toBeNull();
      });
      expect(copyCount).toBe(1);

      // Clear all inline confirm bar -> Escape cancels, second open confirms.
      const clearBtn = root.querySelector<HTMLButtonElement>(".sc-clear-btn")!;
      await vi.waitFor(() => {
        expect(clearBtn.disabled).toBe(false);
      });
      clearBtn.click();
      await mounted.card.updateComplete;
      expect(root.querySelector(".mv-confirm-bar.is-danger")).not.toBeNull();
      await userEvent.keyboard("{Escape}");
      await mounted.card.updateComplete;
      expect(root.querySelector(".mv-confirm-bar.is-danger")).toBeNull();

      clearBtn.click();
      await mounted.card.updateComplete;
      root.querySelector<HTMLButtonElement>(".mv-confirm-bar .mv-btn-primary")!.click();
      await vi.waitFor(() => {
        expect(root.querySelector(".mv-confirm-bar")).toBeNull();
      });
      expect(wsCalls.some((c) => c.type === WS_COMMANDS.clearSchedule)).toBe(true);
    } finally {
      mounted.cleanup();
    }
  });

  it("enforces household vs admin gating and sync_selected_unit dirty-draft preventDefault + force", async () => {
    const callService = vi.fn(async () => ({}));
    const hhHass = makeBrowserHass(
      makeRichSchedulePayload({ can_manage: false, time_program_active: false }),
      "en",
    );
    hhHass.callService = callService;

    const hhMounted = await mountCard<MeltemScheduleCard>({
      tag: SCHEDULE_BROWSER_TAG,
      config: { unit: "slave_2", language: "en" },
      hass: hhHass,
      width: 480,
      waitForSelector: '[role="switch"]',
    });
    try {
      const root = hhMounted.card.shadowRoot!;
      expect(root.querySelector(".sc-add-btn")).toBeNull();
      expect(root.querySelector(".sc-point-actions")).toBeNull();
      root.querySelector<HTMLButtonElement>('[role="switch"]')!.click();
      await vi.waitFor(() => {
        expect(callService).toHaveBeenCalledWith("switch", "turn_on", {
          entity_id: "switch.living_time_program",
        });
      });
    } finally {
      hhMounted.cleanup();
    }

    // Event-coordinated sync_selected_unit with dirty-draft preventDefault() and force: true.
    const { hass, push } = makeSubHass(
      makeRichSchedulePayload({ unit_key: "slave_2", today_day_of_week: 2 }),
      { emitInitial: true },
    );
    const syncedMounted = await mountCard<MeltemScheduleCard>({
      tag: SCHEDULE_BROWSER_TAG,
      config: { unit: "slave_2", sync_selected_unit: true, language: "de" },
      hass,
      width: 520,
      waitForSelector: ".sc-add-btn",
    });
    try {
      const root = syncedMounted.card.shadowRoot!;
      root.querySelector<HTMLButtonElement>(".sc-add-btn")!.click();
      await syncedMounted.card.updateComplete;

      const blocked = new CustomEvent<DeviceConfigSelectUnitDetail>(
        DEVICE_CONFIG_SELECT_UNIT_EVENT,
        {
          cancelable: true,
          detail: { unitKey: "slave_3", entryId: "e1", force: false },
        },
      );
      expect(window.dispatchEvent(blocked)).toBe(false);
      expect(blocked.defaultPrevented).toBe(true);
      expect(root.querySelector("form.sc-form-panel")).not.toBeNull();

      const forced = new CustomEvent<DeviceConfigSelectUnitDetail>(
        DEVICE_CONFIG_SELECT_UNIT_EVENT,
        {
          cancelable: true,
          detail: { unitKey: "slave_3", entryId: "e1", force: true },
        },
      );
      expect(window.dispatchEvent(forced)).toBe(true);
      await syncedMounted.card.updateComplete;
      expect(root.querySelector("form.sc-form-panel")).toBeNull();
      push(
        makeRichSchedulePayload({
          unit_key: "slave_3",
          name: "Schlafzimmer",
          today_day_of_week: 5,
        }),
      );
      await syncedMounted.card.updateComplete;
      expect(
        root.querySelectorAll<HTMLButtonElement>('[role="tab"]')[5].getAttribute("aria-selected"),
      ).toBe("true");
    } finally {
      syncedMounted.cleanup();
    }
  });

  it("reflows cleanly at 320px, passes WCAG 2.2 AA contrast in Light & Dark, pins dir='ltr' on tracks in RTL, and includes Forced Colors rules", async () => {
    // 1. 320px reflow + touch targets >= 24px + Light theme contrast.
    const narrow = await mountCard<MeltemScheduleCard>({
      tag: SCHEDULE_BROWSER_TAG,
      config: { unit: "slave_2", language: "de" },
      hass: makeBrowserHass(makeRichSchedulePayload(), "de"),
      width: 320,
      hostWidth: 320,
      dark: false,
      waitForSelector: '[role="tablist"]',
    });
    try {
      assertNoOverflow(narrow.haCard, "schedule@320px");
      const root = narrow.card.shadowRoot!;
      for (const btn of root.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")) {
        const rect = btn.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        expect(rect.width).toBeGreaterThanOrEqual(24);
        expect(rect.height).toBeGreaterThanOrEqual(24);
      }

      // Check contrast of heading & subtitle in Light mode.
      const titleEl = root.querySelector<HTMLElement>("h2.mv-card-title")!;
      const titleColor = compositeOver(parseRgba(getComputedStyle(titleEl).color), narrow.cardBg);
      expect(contrastRatio(titleColor, narrow.cardBg)).toBeGreaterThanOrEqual(4.5);

      const subEl = root.querySelector<HTMLElement>(".sc-subtitle")!;
      const subColor = compositeOver(parseRgba(getComputedStyle(subEl).color), narrow.cardBg);
      expect(contrastRatio(subColor, narrow.cardBg)).toBeGreaterThanOrEqual(4.5);
    } finally {
      narrow.cleanup();
    }

    // 2. Dark mode contrast + RTL dir="ltr" tracks.
    const darkRtl = await mountCard<MeltemScheduleCard>({
      tag: SCHEDULE_BROWSER_TAG,
      config: { unit: "slave_2", language: "de" },
      hass: makeBrowserHass(makeRichSchedulePayload(), "de"),
      width: 420,
      dark: true,
      rtl: true,
      waitForSelector: '[role="tablist"]',
    });
    try {
      assertNoOverflow(darkRtl.haCard, "schedule@420px-rtl-dark");
      const root = darkRtl.card.shadowRoot!;
      expect(getComputedStyle(darkRtl.haCard).direction).toBe("rtl");

      const tracks = Array.from(root.querySelectorAll<HTMLElement>(".sc-track"));
      expect(tracks).toHaveLength(7);
      for (const track of tracks) {
        expect(track.getAttribute("dir")).toBe("ltr");
        expect(getComputedStyle(track).direction).toBe("ltr");
      }

      const titleEl = root.querySelector<HTMLElement>("h2.mv-card-title")!;
      const titleColor = compositeOver(parseRgba(getComputedStyle(titleEl).color), darkRtl.cardBg);
      expect(contrastRatio(titleColor, darkRtl.cardBg)).toBeGreaterThanOrEqual(4.5);
    } finally {
      darkRtl.cleanup();
    }

    // 3. Reduced motion + Forced Colors CSS contract check.
    await commands.setReducedMotion("reduce");
    const reduced = await mountCard<MeltemScheduleCard>({
      tag: SCHEDULE_BROWSER_TAG,
      config: { unit: "slave_2", language: "en" },
      hass: makeBrowserHass(makeRichSchedulePayload({ language: "en" }), "en"),
      width: 480,
      waitForSelector: '[role="tablist"]',
    });
    try {
      const firstRow = reduced.card.shadowRoot!.querySelector<HTMLElement>(".sc-day-row")!;
      expect(getComputedStyle(firstRow).transitionDuration).toBe("0s");
    } finally {
      reduced.cleanup();
    }

    expect(SCHEDULE_STYLES.cssText).toContain("@media (forced-colors: active)");
    expect(SCHEDULE_STYLES.cssText).toContain("border-style: dashed");
  });
});
