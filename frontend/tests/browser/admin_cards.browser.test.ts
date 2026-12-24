import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";

import type { MeltemFilterMaintenanceCard } from "../../src/cards/filters/filter-maintenance-card.ts";
import type { MeltemSystemHealthCard } from "../../src/cards/system_health/system-health-card.ts";
import type { MeltemUnitSettingsCard } from "../../src/cards/unit_settings/unit-settings-card.ts";
import {
  assertNoOverflow,
  makeBrowserFilterPayload,
  makeBrowserHass,
  makeBrowserHealthPayload,
  makeBrowserUnitSettingsPayload,
  mountCard,
  setupBrowserSuite,
} from "./browser_helpers.ts";

setupBrowserSuite();

describe("Meltem admin & maintenance cards in real Chromium", () => {
  it("meltem-unit-settings-card renders curves, steppers, 2-col 1+2 stacking, SVG floor, focus ring, and hidden badge cleanly", async () => {
    const settingsPayload = makeBrowserUnitSettingsPayload();

    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, true, false],
      [360, false, true],
      [760, false, false],
      [840, false, false],
      [840, false, true],
      [1280, false, false],
    ] as const) {
      const { card, haCard, cleanup } = await mountCard<MeltemUnitSettingsCard>({
        tag: "mv-browser-unit-settings-card",
        width,
        dark,
        rtl,
        config: { unit: "slave_2", show_header: true },
        hass: makeBrowserHass(settingsPayload),
        waitForSelector: ".us-disclosure-btn",
      });

      // Default collapsed state: curves compact, zero horizontal overflow
      expect(card.shadowRoot?.querySelectorAll(".us-curve-svg")).toHaveLength(0);
      assertNoOverflow(haCard, `unit-settings collapsed@${width}`);
      for (const btn of Array.from(
        card.shadowRoot?.querySelectorAll<HTMLElement>(".us-disclosure-btn") ?? [],
      )) {
        assertNoOverflow(btn, `unit-settings disclosure@${width}`);
      }
      const collapsedHeight = haCard.getBoundingClientRect().height;

      // Expand all disclosures and trigger dirty save bar
      for (const btn of Array.from(
        card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".us-disclosure-btn") ?? [],
      )) {
        btn.click();
      }
      await card.updateComplete;
      expect(card.shadowRoot?.querySelectorAll(".us-curve-svg")).toHaveLength(2);
      expect(haCard.getBoundingClientRect().height).toBeGreaterThan(collapsedHeight + 150);
      card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".us-step-btn")[1]?.click();
      await card.updateComplete;

      // Verify SVG text stays >= 12px effective rendered size even on 360px mobile
      const svg = card.shadowRoot!.querySelector<SVGSVGElement>(".us-curve-svg")!;
      const rect = svg.getBoundingClientRect();
      expect(rect.width).toBeGreaterThan(120);
      expect(rect.height).toBeGreaterThan(40);
      const svgLabel = card.shadowRoot!.querySelector<SVGTextElement>(".us-svg-level")!;
      const scale = Math.min(
        rect.width / (svg.viewBox.baseVal.width || 300),
        rect.height / (svg.viewBox.baseVal.height || 128),
      );
      expect(Number.parseFloat(getComputedStyle(svgLabel).fontSize) * scale).toBeGreaterThanOrEqual(
        12,
      );

      assertNoOverflow(haCard, `unit-settings expanded@${width}`);
      for (const el of Array.from(
        card.shadowRoot?.querySelectorAll<HTMLElement>(".us-field, .us-stepper") ?? [],
      )) {
        assertNoOverflow(el, `unit-settings field@${width}`);
      }

      // At 840px (2-col curves), each .us-section is < 480px so .us-fields-grid stacks 1+2
      if (width === 840) {
        const grid = card.shadowRoot!.querySelector<HTMLElement>(".us-fields-grid")!;
        expect(getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/)).toHaveLength(2);
      }

      expect(
        getComputedStyle(card.shadowRoot!.querySelector<HTMLElement>(".us-num-inner")!).alignItems,
      ).toBe("baseline");

      // Keyboard Tab focus onto number input shows a visible >= 2px focus ring on .us-num-wrap
      if (width === 760 && !dark) {
        const firstMinus = card.shadowRoot!.querySelector<HTMLButtonElement>(".us-step-btn")!;
        const firstWrap = card.shadowRoot!.querySelector<HTMLElement>(".us-num-wrap")!;
        firstMinus.focus();
        await userEvent.tab();
        const style = getComputedStyle(firstWrap);
        expect(style.outlineStyle).not.toBe("none");
        expect(Number.parseFloat(style.outlineWidth)).toBeGreaterThanOrEqual(2);
      }

      cleanup();
    }

    // Hidden unit/profile badges render cleanly without overflow at 360px & 1280px
    for (const width of [360, 1280] as const) {
      const { card, haCard, cleanup } = await mountCard<MeltemUnitSettingsCard>({
        tag: "mv-browser-unit-settings-card",
        width,
        height: 900,
        config: {
          unit: "slave_2",
          show_header: true,
          show_unit_badge: false,
          show_profile_badge: false,
        },
        hass: makeBrowserHass(
          makeBrowserUnitSettingsPayload({
            operation_mode: "manual",
            supports_co2_control: false,
            co2_extract_air: null,
            co2_settings: [],
          }),
        ),
        waitForSelector: ".mv-card-header",
      });
      expect(card.shadowRoot?.querySelector(".us-unit-name")).toBeNull();
      assertNoOverflow(haCard, `unit-settings hidden-badge@${width}`);
      cleanup();
    }
  });

  it("meltem-filter-maintenance-card renders without overflow, with vertical alignment, touch hitboxes, and RTL chevron flip", async () => {
    const sampleFilters = makeBrowserFilterPayload();

    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, true, false],
      [360, false, true],
      [760, false, true],
      [1280, false, false],
    ] as const) {
      const { card, haCard, cleanup } = await mountCard<MeltemFilterMaintenanceCard>({
        tag: "mv-browser-filter-maintenance-card",
        width,
        height: 900,
        dark,
        rtl,
        config: { show_header: true, room_navigation_enabled: true },
        hass: makeBrowserHass(sampleFilters),
        waitForSelector: ".mv-bordered-list",
      });

      assertNoOverflow(haCard, `filters@${width}`);
      expect(haCard.classList.contains("tone-red")).toBe(true);
      expect(getComputedStyle(haCard, "::before").display).toBe("block");

      if (width === 1280) {
        const filterTop = card.shadowRoot!.querySelector<HTMLElement>(".fm-filter-top")!;
        const nameBtn = filterTop.querySelector<HTMLElement>(".fm-filter-name-btn")!;
        const nameText = nameBtn.querySelector<HTMLElement>(".fm-filter-name-text")!;
        const drillIcon = nameBtn.querySelector<HTMLElement>(".mv-drill-icon")!;
        const statusChip = filterTop.querySelector<HTMLElement>(".fm-filter-status")!;
        expect(getComputedStyle(nameBtn).alignItems).toBe("center");
        expect(getComputedStyle(nameText).alignItems).toBe("baseline");
        const mid = (r: DOMRect) => r.top + r.height / 2;
        const textMid = mid(nameText.getBoundingClientRect());
        expect(Math.abs(textMid - mid(drillIcon.getBoundingClientRect()))).toBeLessThanOrEqual(2);
        expect(Math.abs(textMid - mid(statusChip.getBoundingClientRect()))).toBeLessThanOrEqual(2);
      }

      if (width === 360 && !dark && !rtl) {
        for (const ctrl of Array.from(
          card.shadowRoot?.querySelectorAll<HTMLElement>(
            "button.mv-chip, .fm-filter-name-btn, .fm-meta-link",
          ) ?? [],
        )) {
          expect(ctrl.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
        }
      }

      if (rtl) {
        const rtlDrillIcon = card.shadowRoot!.querySelector<HTMLElement>(
          '.fm-filter-name-btn .mv-drill-icon[icon="mdi:chevron-right"]',
        )!;
        expect(getComputedStyle(rtlDrillIcon).transform).toBe("matrix(-1, 0, 0, 1, 0, 0)");
      }

      cleanup();
    }
  });

  it("meltem-system-health-card renders responsive grid columns, aligned KPIs, touch targets, and RTL arrow flip without overflow", async () => {
    const sampleHealth = makeBrowserHealthPayload();

    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, true, false],
      [360, false, true],
      [760, false, false],
      [880, false, false],
      [880, false, true],
      [1280, false, false],
    ] as const) {
      const { card, haCard, cleanup } = await mountCard<MeltemSystemHealthCard>({
        tag: "mv-browser-system-health-card",
        width,
        height: 1100,
        dark,
        rtl,
        config: {
          show_header: true,
          default_expand_diagnostics: true,
          room_navigation_enabled: true,
        },
        hass: makeBrowserHass(sampleHealth),
        waitForSelector: ".sh-kpi-grid",
      });

      card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".sh-unit-summary")[1]?.click();
      card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-reset-trigger")?.click();
      await card.updateComplete;

      assertNoOverflow(haCard, `system-health@${width}`);
      expect(haCard.classList.contains("tone-amber")).toBe(true);
      expect(getComputedStyle(haCard, "::before").display).toBe("block");

      if (width === 880) {
        expect(getComputedStyle(card.shadowRoot!.querySelector(".sh-wrap")!).display).toBe("grid");
        expect(
          getComputedStyle(card.shadowRoot!.querySelector(".sh-kpi-grid")!)
            .gridTemplateColumns.trim()
            .split(/\s+/),
        ).toHaveLength(2);
        expect(
          getComputedStyle(card.shadowRoot!.querySelector(".sh-group-grid")!)
            .gridTemplateColumns.trim()
            .split(/\s+/),
        ).toHaveLength(1);
        expect(
          getComputedStyle(card.shadowRoot!.querySelector(".sh-cum-grid")!)
            .gridTemplateColumns.trim()
            .split(/\s+/),
        ).toHaveLength(2);
        for (const tile of Array.from(
          card.shadowRoot?.querySelectorAll<HTMLElement>(".mv-kpi-tile") ?? [],
        )) {
          assertNoOverflow(tile, `system-health tile@${width}`);
        }
      }

      if (width === 1280) {
        const kpiGrid = card.shadowRoot!.querySelector<HTMLElement>(".sh-kpi-grid")!;
        expect(getComputedStyle(kpiGrid).gridTemplateColumns.trim().split(/\s+/)).toHaveLength(4);
        expect(
          getComputedStyle(card.shadowRoot!.querySelector(".sh-group-grid")!)
            .gridTemplateColumns.trim()
            .split(/\s+/),
        ).toHaveLength(2);
        expect(
          getComputedStyle(card.shadowRoot!.querySelector(".sh-cum-grid")!)
            .gridTemplateColumns.trim()
            .split(/\s+/),
        ).toHaveLength(3);

        const gwKpiVals = Array.from(kpiGrid.querySelectorAll<HTMLElement>(".mv-kpi-val"));
        expect(gwKpiVals).toHaveLength(4);
        const firstValTop = gwKpiVals[0].getBoundingClientRect().top;
        for (const valEl of gwKpiVals.slice(1)) {
          expect(Math.abs(valEl.getBoundingClientRect().top - firstValTop)).toBeLessThanOrEqual(2);
        }

        const gwHeadChips = Array.from(
          card.shadowRoot?.querySelectorAll<HTMLElement>(".sh-gateway-head-badges .mv-chip") ?? [],
        );
        expect(gwHeadChips).toHaveLength(2);
        expect(
          Math.abs(
            gwHeadChips[0].getBoundingClientRect().height -
              gwHeadChips[1].getBoundingClientRect().height,
          ),
        ).toBeLessThanOrEqual(2);
      }

      if (width === 360 && !dark && !rtl) {
        for (const ctrl of Array.from(
          card.shadowRoot?.querySelectorAll<HTMLElement>("button.mv-chip, .sh-confirm-cancel") ??
            [],
        )) {
          expect(ctrl.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
        }
      }

      if (rtl && width === 880) {
        const arrowIcon = card.shadowRoot!.querySelector<HTMLElement>(
          '.sh-detail-actions ha-icon[icon="mdi:arrow-right"]',
        )!;
        expect(getComputedStyle(arrowIcon).transform).toContain("-1");
      }

      cleanup();
    }
  });
});
