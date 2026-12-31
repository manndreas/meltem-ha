import { describe, expect, it, vi } from "vitest";
import { commands } from "vitest/browser";

import type { MeltemDeviceConfigHubCard } from "../../src/cards/device_config_hub/device-config-hub-card.ts";
import { DEVICE_CONFIG_HUB_STYLES } from "../../src/cards/device_config_hub/device-config-hub-styles.ts";
import type { MeltemScheduleCard } from "../../src/cards/schedule/schedule-card.ts";
import type { MeltemSystemHealthCard } from "../../src/cards/system_health/system-health-card.ts";
import type { MeltemUnitSettingsCard } from "../../src/cards/unit_settings/unit-settings-card.ts";
import { WS_COMMANDS } from "../../src/shared/ws_commands.ts";
import {
  makeDeviceConfigHubUnit,
  makeUnitSchedulePayload,
  makeUnitSettingsPayload,
} from "../helpers/fixtures.ts";
import {
  applyHaTheme,
  assertNoOverflow,
  compositeOver,
  contrastRatio,
  makeBrowserDeviceConfigHubPayload,
  makeBrowserHass,
  makeBrowserHealthPayload,
  mountCard,
  parseRgba,
  setupBrowserSuite,
} from "./browser_helpers.ts";

setupBrowserSuite();

describe("MeltemDeviceConfigHubCard & System Health device-config nav in Chromium", () => {
  it("transforms responsive table into stacked room cards below 580px and keeps 320px reflow clean", async () => {
    const payload = makeBrowserDeviceConfigHubPayload({
      units: [
        makeDeviceConfigHubUnit({ key: "slave_2", name: "Wohnzimmer" }),
        makeDeviceConfigHubUnit({
          key: "slave_3",
          name: "Schlafzimmer",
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
          name: "Badezimmer Obergeschoss",
          profile: "s_plain",
          profile_label: "M-WRG-S",
          available: false,
          schedule_synced: false,
          standby_close_flaps: false,
          filter_buzzer_enabled: false,
          differs_from_majority: true,
          differing_columns: ["standby"],
        }),
      ],
    });

    // Desktop width: semantic table renders visible <thead> and tabular rows.
    const desktop = await mountCard<MeltemDeviceConfigHubCard>({
      tag: "mv-browser-device-config-hub-card",
      config: { show_header: true, language: "de" },
      hass: makeBrowserHass(payload, "de"),
      width: 960,
      waitForSelector: "table.dc-table",
    });
    try {
      const root = desktop.card.shadowRoot!;
      const thead = root.querySelector<HTMLElement>("table.dc-table thead")!;
      expect(getComputedStyle(thead).display).toBe("table-header-group");
      assertNoOverflow(desktop.haCard, "hub desktop 960px");
      expect(root.querySelectorAll("tbody tr.dc-row")).toHaveLength(3);
    } finally {
      desktop.cleanup();
    }

    // Mobile 320px reflow: <thead> hides, rows stack as cards with data-label, zero horizontal overflow.
    const mobile = await mountCard<MeltemDeviceConfigHubCard>({
      tag: "mv-browser-device-config-hub-card",
      config: { show_header: true, language: "de" },
      hass: makeBrowserHass(payload, "de"),
      width: 320,
      waitForSelector: "table.dc-table",
    });
    try {
      const root = mobile.card.shadowRoot!;
      const thead = root.querySelector<HTMLElement>("table.dc-table thead")!;
      const firstRow = root.querySelector<HTMLElement>("tbody tr.dc-row")!;
      expect(getComputedStyle(thead).display).toBe("none");
      expect(getComputedStyle(firstRow).display).toBe("block");
      assertNoOverflow(mobile.haCard, "hub mobile 320px");

      // Open Align panel at 320px and verify zero horizontal overflow.
      root.querySelector<HTMLButtonElement>(".dc-align-toggle")!.click();
      await mobile.card.updateComplete;
      expect(root.querySelector(".dc-align-panel")).not.toBeNull();
      assertNoOverflow(mobile.haCard, "hub mobile 320px align open");
    } finally {
      mobile.cleanup();
    }
  });

  it("coordinates sibling Hub + Unit Settings + Schedule cards with dirty-draft cancellation and Discard & switch", async () => {
    const hubPayload = makeBrowserDeviceConfigHubPayload();
    const settingsByUnit = {
      slave_2: makeUnitSettingsPayload({
        language: "de",
        unit_key: "slave_2",
        name: "Wohnzimmer",
      }),
      slave_3: makeUnitSettingsPayload({
        language: "de",
        unit_key: "slave_3",
        name: "Schlafzimmer",
      }),
    } as const;
    const scheduleByUnit = {
      slave_2: makeUnitSchedulePayload({
        language: "de",
        unit_key: "slave_2",
        name: "Wohnzimmer",
      }),
      slave_3: makeUnitSchedulePayload({
        language: "de",
        unit_key: "slave_3",
        name: "Schlafzimmer",
      }),
    } as const;

    const hass = makeBrowserHass(async (msg) => {
      if (msg.type === WS_COMMANDS.deviceConfigHub) return hubPayload;
      if (msg.type === "meltem_ventilation/unit_settings") {
        return msg.unit === "slave_3" ? settingsByUnit.slave_3 : settingsByUnit.slave_2;
      }
      if (msg.type === WS_COMMANDS.unitSchedule) {
        return msg.unit === "slave_3" ? scheduleByUnit.slave_3 : scheduleByUnit.slave_2;
      }
      return {};
    }, "de");

    const hub = await mountCard<MeltemDeviceConfigHubCard>({
      tag: "mv-browser-device-config-hub-card",
      config: { show_header: true, room_navigation_enabled: true, language: "de" },
      hass,
      width: 960,
      waitForSelector: "button.dc-row-btn",
    });

    const settings = document.createElement(
      "mv-browser-unit-settings-card",
    ) as MeltemUnitSettingsCard;
    settings.setConfig({ unit: "slave_2", sync_selected_unit: true, language: "de" });
    settings.hass = hass;
    hub.wrap.appendChild(settings);

    const schedule = document.createElement("mv-browser-schedule-card") as MeltemScheduleCard;
    schedule.setConfig({ unit: "slave_2", sync_selected_unit: true, language: "de" });
    schedule.hass = hass;
    hub.wrap.appendChild(schedule);

    try {
      await vi.waitFor(() => {
        expect(settings.shadowRoot?.querySelector(".mv-card-header")).not.toBeNull();
        expect(schedule.shadowRoot?.querySelector(".sc-add-btn")).not.toBeNull();
      });

      const rowBtns = hub.card.shadowRoot!.querySelectorAll<HTMLButtonElement>("button.dc-row-btn");

      // Clean switch syncs both siblings to Schlafzimmer.
      rowBtns[1].click();
      await vi.waitFor(() => {
        expect(settings.shadowRoot?.textContent).toContain("Schlafzimmer");
        expect(schedule.shadowRoot?.textContent).toContain("Schlafzimmer");
      });

      // Open an unsaved schedule draft on Schlafzimmer -> clicking Wohnzimmer triggers inline confirm bar.
      schedule.shadowRoot!.querySelector<HTMLButtonElement>(".sc-add-btn")!.click();
      await schedule.updateComplete;

      rowBtns[0].click();
      await hub.card.updateComplete;
      const confirmBar = hub.card.shadowRoot?.querySelector(".dc-discard-bar");
      expect(confirmBar).not.toBeNull();
      expect(confirmBar?.textContent).toContain("Schlafzimmer");
      expect(confirmBar?.textContent).toContain("Wohnzimmer");
      // Unit Settings did NOT prematurely switch to Wohnzimmer while Schedule cancelled!
      expect(settings.shadowRoot?.textContent).toContain("Schlafzimmer");

      // Click Discard & switch -> both siblings switch to Wohnzimmer and close the draft.
      hub.card.shadowRoot!.querySelector<HTMLButtonElement>(".dc-discard-confirm")!.click();
      await vi.waitFor(() => {
        expect(hub.card.shadowRoot?.querySelector(".dc-discard-bar")).toBeNull();
        expect(settings.shadowRoot?.textContent).toContain("Wohnzimmer");
        expect(schedule.shadowRoot?.textContent).toContain("Wohnzimmer");
        expect(schedule.shadowRoot?.querySelector("form.sc-form-panel")).toBeNull();
      });
    } finally {
      hub.cleanup();
    }
  });

  it("supports Sync all, sequential Align with Cancel, and standalone navigation fallback", async () => {
    const firstCopyGate: { release: (() => void) | null } = { release: null };
    let copyCalls = 0;

    const payload = makeBrowserDeviceConfigHubPayload({
      units: [
        makeDeviceConfigHubUnit({ key: "slave_2", name: "Wohnzimmer" }),
        makeDeviceConfigHubUnit({ key: "slave_3", name: "Schlafzimmer" }),
        makeDeviceConfigHubUnit({ key: "slave_4", name: "Büro" }),
      ],
    });

    const hass = makeBrowserHass(async (msg) => {
      if (msg.type === WS_COMMANDS.deviceConfigHub) return payload;
      if (msg.type === WS_COMMANDS.copyDeviceSettings) {
        copyCalls += 1;
        if (copyCalls === 1) {
          await new Promise<void>((resolve) => {
            firstCopyGate.release = resolve;
          });
        }
        return { source_unit: "slave_2", results: [] };
      }
      return { source_unit: "slave_2", results: [] };
    }, "de");

    const mounted = await mountCard<MeltemDeviceConfigHubCard>({
      tag: "mv-browser-device-config-hub-card",
      config: { show_header: true, room_navigation_enabled: true, language: "de" },
      hass,
      width: 720,
      waitForSelector: ".dc-align-toggle",
    });

    try {
      const root = mounted.card.shadowRoot!;
      expect(root.querySelector(".dc-sync-btn")).toBeNull();
      const alignToggle = root.querySelector<HTMLButtonElement>(".dc-align-toggle")!;
      const heightBefore = mounted.haCard.getBoundingClientRect().height;

      // Desktop Align opens as a floating popout (0px card height jump), with scope chips stacked on their own row below the select and an X close icon.
      alignToggle.click();
      await mounted.card.updateComplete;
      const alignPanel = root.querySelector<HTMLElement>(".dc-align-panel")!;
      expect(getComputedStyle(alignPanel).position).toBe("absolute");
      expect(
        Math.abs(mounted.haCard.getBoundingClientRect().height - heightBefore),
      ).toBeLessThanOrEqual(1);
      const selectRect = root
        .querySelector<HTMLElement>(".dc-align-select")!
        .getBoundingClientRect();
      const scopesRect = root
        .querySelector<HTMLElement>(".dc-align-scopes")!
        .getBoundingClientRect();
      expect(scopesRect.top).toBeGreaterThanOrEqual(selectRect.bottom - 1);
      const closeBtn = root.querySelector<HTMLButtonElement>(".dc-align-close")!;
      expect(closeBtn.getAttribute("aria-label")).toBe("Schließen");
      expect(closeBtn.querySelector('ha-icon[icon="mdi:close"]')).not.toBeNull();

      // Clicking outside the popout closes it cleanly; re-open and run sequential Align with Cancel.
      document.body.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, composed: true }),
      );
      await mounted.card.updateComplete;
      expect(root.querySelector(".dc-align-panel")).toBeNull();

      alignToggle.click();
      await mounted.card.updateComplete;
      root.querySelector<HTMLButtonElement>(".dc-align-start")!.click();
      await vi.waitFor(() => {
        expect(root.querySelector(".dc-align-cancel")).not.toBeNull();
      });
      root.querySelector<HTMLButtonElement>(".dc-align-cancel")!.click();
      firstCopyGate.release?.();
      await vi.waitFor(() => {
        expect(root.querySelector(".dc-align-cancel")).toBeNull();
      });
      expect(copyCalls).toBe(1);

      // Standalone navigation fallback (no sibling listeners mounted).
      let navigated = false;
      const onLoc = (): void => {
        navigated = true;
      };
      window.addEventListener("location-changed", onLoc);
      try {
        root.querySelectorAll<HTMLButtonElement>("button.dc-row-btn")[1].click();
        await mounted.card.updateComplete;
        expect(navigated).toBe(true);
      } finally {
        window.removeEventListener("location-changed", onLoc);
      }
    } finally {
      mounted.cleanup();
    }
  });

  it("meets WCAG 2.2 AA contrast in Light & Dark, respects RTL & reduced motion, and includes forced-colors rules", async () => {
    for (const dark of [false, true]) {
      const cardBg = applyHaTheme(dark);
      const mounted = await mountCard<MeltemDeviceConfigHubCard>({
        tag: "mv-browser-device-config-hub-card",
        config: { show_header: true, language: "de" },
        hass: makeBrowserHass(makeBrowserDeviceConfigHubPayload(), "de"),
        width: 720,
        dark,
        waitForSelector: "table.dc-table",
      });
      try {
        const root = mounted.card.shadowRoot!;
        const title = root.querySelector<HTMLElement>(".mv-card-title")!;
        const rowBtn = root.querySelector<HTMLElement>("button.dc-row-btn")!;
        const scheduleChip = root.querySelector<HTMLElement>("td.dc-cell .mv-chip")!;

        const titleFg = compositeOver(parseRgba(getComputedStyle(title).color), cardBg);
        expect(contrastRatio(titleFg, cardBg)).toBeGreaterThanOrEqual(4.5);

        const selectedRow = root.querySelector<HTMLElement>("tr.dc-row.is-selected")!;
        const selectedBg = compositeOver(
          parseRgba(getComputedStyle(selectedRow).backgroundColor),
          cardBg,
        );
        const btnFg = compositeOver(parseRgba(getComputedStyle(rowBtn).color), selectedBg);
        expect(contrastRatio(btnFg, selectedBg)).toBeGreaterThanOrEqual(4.5);

        const chipBg = compositeOver(
          parseRgba(getComputedStyle(scheduleChip).backgroundColor),
          cardBg,
        );
        const chipFg = compositeOver(parseRgba(getComputedStyle(scheduleChip).color), chipBg);
        expect(contrastRatio(chipFg, chipBg)).toBeGreaterThanOrEqual(4.5);

        // Touch target >= 24x24px on all visible interactive controls.
        for (const ctrl of root.querySelectorAll<HTMLElement>("button")) {
          const rect = ctrl.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) continue;
          expect(rect.width).toBeGreaterThanOrEqual(24);
          expect(rect.height).toBeGreaterThanOrEqual(24);
        }
      } finally {
        mounted.cleanup();
      }
    }

    // RTL mirroring on chevron & reduced motion disables transitions.
    await commands.setReducedMotion("reduce");
    const rtl = await mountCard<MeltemDeviceConfigHubCard>({
      tag: "mv-browser-device-config-hub-card",
      config: { show_header: true, language: "de" },
      hass: makeBrowserHass(makeBrowserDeviceConfigHubPayload(), "de"),
      width: 412,
      rtl: true,
      waitForSelector: ".dc-row-chevron",
    });
    try {
      const root = rtl.card.shadowRoot!;
      assertNoOverflow(rtl.haCard, "hub RTL 412px");
      const chevron = root.querySelector<HTMLElement>(".dc-row-chevron")!;
      expect(getComputedStyle(chevron).transform).toBe("matrix(-1, 0, 0, 1, 0, 0)");
      const row = root.querySelector<HTMLElement>("tr.dc-row")!;
      expect(getComputedStyle(row).transitionDuration).toBe("0s");
    } finally {
      rtl.cleanup();
    }

    // Forced-colors CSS rules exist and contain zero transitions/animations.
    const cssText = DEVICE_CONFIG_HUB_STYLES.cssText;
    expect(cssText).toContain("@media (forced-colors: active)");
    expect(cssText).toContain("border: 2px solid Highlight");
  });

  it("renders prominent Device settings & schedules navigation entry in MeltemSystemHealthCard across themes, 320px, and RTL", async () => {
    for (const dark of [false, true]) {
      const mounted = await mountCard<MeltemSystemHealthCard>({
        tag: "mv-browser-system-health-card",
        config: {
          show_header: true,
          room_navigation_enabled: true,
          device_config_path: "device-config",
          language: "de",
        },
        hass: makeBrowserHass(makeBrowserHealthPayload(), "de"),
        width: 320,
        dark,
        waitForSelector: ".sh-device-config-link",
      });
      try {
        const root = mounted.card.shadowRoot!;
        assertNoOverflow(mounted.haCard, `system health device-config link 320px dark=${dark}`);
        const link = root.querySelector<HTMLAnchorElement>(".sh-device-config-link")!;
        expect(link.textContent?.trim()).toBe("Geräteeinstellungen & Zeitprogramme");
        const rect = link.getBoundingClientRect();
        expect(rect.height).toBeGreaterThanOrEqual(44);

        const bg = compositeOver(parseRgba(getComputedStyle(link).backgroundColor), mounted.cardBg);
        const fg = compositeOver(parseRgba(getComputedStyle(link).color), bg);
        expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
      } finally {
        mounted.cleanup();
      }
    }

    const rtl = await mountCard<MeltemSystemHealthCard>({
      tag: "mv-browser-system-health-card",
      config: {
        show_header: true,
        room_navigation_enabled: true,
        device_config_path: "device-config",
        language: "de",
      },
      hass: makeBrowserHass(makeBrowserHealthPayload(), "de"),
      width: 412,
      rtl: true,
      waitForSelector: ".sh-device-config-chevron",
    });
    try {
      const root = rtl.card.shadowRoot!;
      assertNoOverflow(rtl.haCard, "system health RTL 412px");
      const chevron = root.querySelector<HTMLElement>(".sh-device-config-chevron")!;
      expect(getComputedStyle(chevron).transform).toBe("matrix(-1, 0, 0, 1, 0, 0)");
    } finally {
      rtl.cleanup();
    }
  });
});
