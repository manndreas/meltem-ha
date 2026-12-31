import { describe, expect, it, vi } from "vitest";
import { userEvent } from "vitest/browser";

import type { MeltemHouseControlCard } from "../../src/cards/house/house-card.ts";
import type { MeltemRoomCard } from "../../src/cards/room/room-card.ts";
import type { MeltemSystemHealthCard } from "../../src/cards/system_health/system-health-card.ts";
import { makeVentilationConcept } from "../helpers/fixtures.ts";
import { makeSubHass } from "../helpers/hass.ts";
import {
  assertNoOverflow,
  contrastRatio,
  makeBrowserHass,
  makeBrowserHealthPayload,
  makeBrowserHousePayload,
  makeBrowserRoomPayload,
  mountCard,
  parseRgba,
  setupBrowserSuite,
} from "./browser_helpers.ts";
import {
  assertHoverPreservesStyles,
  expectTouchTarget,
  rectOf,
  requireEl,
  resolvedBg,
  resolvedFg,
  toggleTooltip,
  withHover,
  withRemovedCssVar,
} from "./control_card_helpers.ts";

setupBrowserSuite();

describe("Meltem house control card in real Chromium", () => {
  it("meltem-house-control-card renders desktop 2-zone split, architectural house strip, mobile stacked layout, constrained custom drawer, filter-soon chip, tooltip, RTL, and 0px CLS cleanly", async () => {
    const housePayload = makeBrowserHousePayload();
    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, true, false],
      [360, false, true],
      [480, false, false],
      [910, false, false],
      [1280, true, false],
      [1280, false, true],
    ] as const) {
      const scLabel = `house@${width}${rtl ? ":rtl" : ""}${dark ? ":dark" : ""}`;
      const { card, haCard, cleanup } = await mountCard<MeltemHouseControlCard>({
        tag: "mv-browser-house-card",
        width,
        height: 900,
        dark,
        rtl,
        config: {
          show_header: true,
          cross_ventilation_path: "cross-ventilation",
          room_navigation_enabled: true,
        },
        hass: makeBrowserHass(housePayload),
        waitForSelector: ".mv-cross-banner",
      });

      assertNoOverflow(haCard, scLabel);

      const flowCells = Array.from(
        card.shadowRoot?.querySelectorAll<HTMLElement>(".mv-flow-cell") ?? [],
      );
      expect(flowCells).toHaveLength(3);
      for (const cell of flowCells) {
        expectTouchTarget(cell, 24, `${scLabel} flow cell`);
      }

      const houseSvg = requireEl<SVGSVGElement>(card.shadowRoot, ".mv-hf-svg");
      expect(houseSvg.getAttribute("viewBox"), `${scLabel} overview viewBox`).toBe("0 0 240 110");
      expect(houseSvg.querySelectorAll("text")).toHaveLength(0);
      const wallsRect = requireEl<SVGElement>(houseSvg, ".mv-hf-walls").getBoundingClientRect();
      const houseValEl = requireEl(card.shadowRoot, ".mv-hf-val");
      const houseDirEl = requireEl(card.shadowRoot, ".mv-hf-dir");
      const houseValRowRect = rectOf(card.shadowRoot, ".mv-hf-val-row");
      const houseDirRect = houseDirEl.getBoundingClientRect();
      expect(Number.parseFloat(getComputedStyle(houseValEl).fontSize)).toBeGreaterThanOrEqual(12);
      expect(Number.parseFloat(getComputedStyle(houseDirEl).fontSize)).toBeGreaterThanOrEqual(12);
      // Overlaid HTML readout stays strictly inside the house walls (never crossing ports or arrows).
      expect(houseValRowRect.left, `${scLabel} val left >= wall`).toBeGreaterThanOrEqual(
        wallsRect.left - 0.5,
      );
      expect(houseValRowRect.right, `${scLabel} val right <= wall`).toBeLessThanOrEqual(
        wallsRect.right + 0.5,
      );
      expect(houseDirRect.left, `${scLabel} dir left >= wall`).toBeGreaterThanOrEqual(
        wallsRect.left - 0.5,
      );
      expect(houseDirRect.right, `${scLabel} dir right <= wall`).toBeLessThanOrEqual(
        wallsRect.right + 0.5,
      );
      const houseChevron = houseSvg.querySelector<SVGElement>(".mv-hf-chevron");
      if (houseChevron) {
        expect(
          houseValRowRect.top,
          `${scLabel} house balance text stays below cross-flow chevron`,
        ).toBeGreaterThanOrEqual(houseChevron.getBoundingClientRect().bottom + 1);
      }

      // Mini capacity progress bars were removed from supply/extract cells in favor of clean flow metadata.
      expect(card.shadowRoot?.querySelector(".mv-flow-track")).toBeNull();
      expect(card.shadowRoot?.querySelector(".mv-flow-fill")).toBeNull();
      requireEl(card.shadowRoot, ".mv-flow-cell.is-supply .mv-flow-meta");
      requireEl(card.shadowRoot, ".mv-flow-cell.is-extract .mv-flow-meta");

      const kpisRect = rectOf(card.shadowRoot, ".mv-house-kpis");
      const actionsRect = rectOf(card.shadowRoot, ".mv-actions-block");
      const supplyRect = rectOf(card.shadowRoot, ".mv-flow-cell.is-supply");
      const balanceRect = rectOf(card.shadowRoot, ".mv-balance-cell.mv-hf-center");
      const extractRect = rectOf(card.shadowRoot, ".mv-flow-cell.is-extract");

      if (width >= 900) {
        if (rtl) {
          expect(actionsRect.right).toBeLessThanOrEqual(kpisRect.left + 1);
          expect(extractRect.right).toBeLessThanOrEqual(balanceRect.left + 1);
          expect(balanceRect.right).toBeLessThanOrEqual(supplyRect.left + 1);
        } else {
          expect(kpisRect.right).toBeLessThanOrEqual(actionsRect.left + 1);
          expect(supplyRect.right).toBeLessThanOrEqual(balanceRect.left + 1);
          expect(balanceRect.right).toBeLessThanOrEqual(extractRect.left + 1);
        }
        expect(Math.abs(supplyRect.top - balanceRect.top)).toBeLessThanOrEqual(2);
        expect(Math.abs(extractRect.top - balanceRect.top)).toBeLessThanOrEqual(2);
      } else if (width >= 480) {
        expect(supplyRect.right).toBeLessThanOrEqual(balanceRect.left + 1);
        expect(balanceRect.right).toBeLessThanOrEqual(extractRect.left + 1);
        expect(Math.abs(supplyRect.top - balanceRect.top)).toBeLessThanOrEqual(2);
        expect(actionsRect.top).toBeGreaterThanOrEqual(kpisRect.bottom - 1);
      } else {
        // 360px mobile stacks house hero above side-by-side Supply and Extract cells.
        expect(supplyRect.top).toBeGreaterThanOrEqual(balanceRect.bottom - 1);
        expect(Math.abs(supplyRect.top - extractRect.top)).toBeLessThanOrEqual(2);
        expect(actionsRect.top).toBeGreaterThanOrEqual(kpisRect.bottom - 1);
      }

      // Consolidated 5-pill "All units" row: Preset menu, Intensive, Cross-ventilation, Custom value, All off.
      const presetMenuTrigger = requireEl<HTMLButtonElement>(
        card.shadowRoot,
        ".mv-presets-row .mv-preset-menu-trigger",
      );
      const intensivePill = requireEl<HTMLButtonElement>(
        card.shadowRoot,
        ".mv-presets-row .mv-preset-intensive",
      );
      const cvPill = requireEl<HTMLButtonElement>(card.shadowRoot, ".mv-presets-row .mv-preset-cv");
      const customPill = requireEl<HTMLButtonElement>(
        card.shadowRoot,
        ".mv-presets-row .mv-preset-custom",
      );
      const offPill = requireEl<HTMLButtonElement>(
        card.shadowRoot,
        ".mv-presets-row .mv-preset-off",
      );
      for (const [pill, name] of [
        [presetMenuTrigger, "preset menu"],
        [intensivePill, "intensive"],
        [cvPill, "cross-vent"],
        [customPill, "custom"],
        [offPill, "all-off"],
      ] as const) {
        expectTouchTarget(pill, 24, `${scLabel} ${name} pill`);
      }

      if (width === 360 || width === 1280) {
        presetMenuTrigger.click();
        await card.updateComplete;
        const presetMenu = requireEl(
          card.shadowRoot,
          '.mv-menu-anchor[data-menu="preset"] .mv-menu-panel[role="menu"]',
        );
        expect(presetMenu.querySelectorAll(".mv-house-menu-heading")).toHaveLength(2);
        expect(presetMenu.querySelectorAll(".mv-menu-item")).toHaveLength(7);
        assertNoOverflow(haCard, `${scLabel} preset dropdown`);
        presetMenuTrigger.click();
        await card.updateComplete;
      }

      if (rtl) {
        expect(getComputedStyle(houseSvg).transform).toBe("matrix(-1, 0, 0, 1, 0, 0)");
        expect(getComputedStyle(requireEl(card.shadowRoot, ".mv-hf-overlay")).transform).toBe(
          "none",
        );
      }

      // Balance track center tick & center-anchored dual fills stay on their semantic halves in LTR and RTL
      const trackRect = rectOf(card.shadowRoot, ".mv-balance-track");
      const centerRect = rectOf(card.shadowRoot, ".mv-balance-center");
      const centerX = centerRect.left + centerRect.width / 2;
      expect(Math.abs(centerX - (trackRect.left + trackRect.width / 2))).toBeLessThanOrEqual(1.5);
      const posFill = requireEl(card.shadowRoot, ".mv-balance-fill.dir-positive");
      const negFill = requireEl(card.shadowRoot, ".mv-balance-fill.dir-negative");
      const posRect = posFill.getBoundingClientRect();
      const negRect = negFill.getBoundingClientRect();
      expect(posRect.width, `${scLabel} positive balance fill active`).toBeGreaterThan(0);
      expect(negRect.width, `${scLabel} negative balance fill collapsed`).toBe(0);
      expect(posRect.left).toBeGreaterThanOrEqual(trackRect.left - 1);
      expect(posRect.right).toBeLessThanOrEqual(trackRect.right + 1);
      // Positive (supply excess) grows toward Supply (inline-start: left in LTR, right in RTL).
      if (rtl) {
        expect(posRect.left).toBeGreaterThanOrEqual(centerX - 1.5);
      } else {
        expect(posRect.right).toBeLessThanOrEqual(centerX + 1.5);
      }
      expect(getComputedStyle(posFill).transitionDuration).toBe("0.22s");

      // Open All Off confirm bar & constrained Custom slider panel (max-width: 480px) with 2 sliders + Linked switch + split warning.
      const customChevron = requireEl(card.shadowRoot, ".mv-preset-custom .mv-house-chevron");
      expect(getComputedStyle(customChevron).transform).toBe("none");

      const heightBeforeConfirm = haCard.getBoundingClientRect().height;
      offPill.click();
      await card.updateComplete;
      const confirmBar = requireEl(card.shadowRoot, ".mv-confirm-bar");
      expect(getComputedStyle(confirmBar).animationName).toBe("mv-panel-in");
      for (const anim of confirmBar.getAnimations()) {
        anim.finish();
      }
      expect(getComputedStyle(confirmBar).transform).toBe("none");
      assertNoOverflow(haCard, `${scLabel} confirm bar`);
      if (width >= 900) {
        expect(getComputedStyle(confirmBar).position).toBe("absolute");
        expect(
          Math.abs(haCard.getBoundingClientRect().height - heightBeforeConfirm),
          `${scLabel} confirm popout causes 0px card height jump`,
        ).toBeLessThanOrEqual(1);
        expect(confirmBar.getBoundingClientRect().width).toBeLessThanOrEqual(360.5);
      } else {
        expect(getComputedStyle(confirmBar).position).toBe("static");
      }

      customPill.click();
      await card.updateComplete;
      const customPanel = requireEl(card.shadowRoot, ".mv-custom-panel");
      expect(getComputedStyle(customPanel).animationName).toBe("mv-panel-in");
      for (const anim of customPanel.getAnimations()) {
        anim.finish();
      }
      expect(getComputedStyle(customPanel).transform).toBe("none");
      for (const anim of customChevron.getAnimations()) {
        anim.finish();
      }
      expect(getComputedStyle(customChevron).transform).toBe("matrix(-1, 0, 0, -1, 0, 0)");
      assertNoOverflow(haCard, `${scLabel} custom panel`);
      expect(
        customPanel.getBoundingClientRect().width,
        `${scLabel} custom panel max-width <= 480px`,
      ).toBeLessThanOrEqual(480.5);
      if (width >= 900) {
        expect(
          customPanel.getBoundingClientRect().width,
          `${scLabel} custom panel constrained below full card width`,
        ).toBeLessThan(haCard.clientWidth - 40);
      }

      const supplyCustomSlider = requireEl(customPanel, 'mv-airflow-slider[data-stream="supply"]');
      requireEl(customPanel, 'mv-airflow-slider[data-stream="extract"]');
      const customLinkBracket = requireEl<HTMLButtonElement>(
        customPanel,
        '.mv-custom-bracket[role="switch"]',
      );
      expect(customLinkBracket.getAttribute("aria-checked")).toBe("true");
      expect(customPanel.querySelector(".mv-custom-warn-live .mv-alert-row")).toBeNull();
      customLinkBracket.click();
      await card.updateComplete;
      expect(customLinkBracket.getAttribute("aria-checked")).toBe("false");
      supplyCustomSlider.dispatchEvent(
        new CustomEvent("airflow-commit", { detail: { value: 75 } }),
      );
      await card.updateComplete;
      requireEl(customPanel, ".mv-custom-warn-live .mv-alert-row.sev-warning");
      assertNoOverflow(haCard, `${scLabel} custom panel split imbalance warning`);

      cleanup();
    }

    // Incomplete totals tooltip + filter-soon chip + write issue badge at 360px & 900px split-edge
    for (const incWidth of [360, 900] as const) {
      const incLabel = `house@${incWidth} incomplete`;
      const inc = await mountCard<MeltemHouseControlCard>({
        tag: "mv-browser-house-card",
        width: incWidth,
        height: 900,
        config: {
          show_header: true,
          cross_ventilation_path: "cross-ventilation",
          room_navigation_enabled: true,
        },
        hass: makeBrowserHass(
          makeBrowserHousePayload({
            alerts: [],
            totals_complete: false,
            total_supply_air_flow: null,
            total_extract_air_flow: null,
            total_airflow_balance: null,
            unknown_units: ["Bad"],
            write_issue_unit_count: 1,
            units: housePayload.units.map((u) =>
              u.key === "slave_4"
                ? {
                    ...u,
                    filter_change_due: false,
                    days_until_filter_change: 22,
                    write_status: "mismatch" as const,
                    write_status_detail: "Readback differed.",
                  }
                : u,
            ),
          }),
        ),
        waitForSelector: ".mv-incomplete-wrap mv-tooltip",
      });
      expectTouchTarget(
        rectOf(inc.card.shadowRoot, ".mv-house-header-end button.mv-chip.is-warn"),
        24,
        `${incLabel} filter-soon`,
      );
      requireEl(inc.card.shadowRoot, ".mv-house-status-live .mv-chip.is-warn");
      const balanceCellRect = rectOf(inc.card.shadowRoot, ".mv-balance-cell");
      const incompleteStageRect = rectOf(inc.card.shadowRoot, ".mv-balance-cell .mv-hf-stage");
      const incompleteWrapRect = rectOf(inc.card.shadowRoot, ".mv-incomplete-wrap");
      expect(incompleteWrapRect.left).toBeGreaterThanOrEqual(balanceCellRect.left - 1);
      expect(incompleteWrapRect.right).toBeLessThanOrEqual(balanceCellRect.right + 1);
      expect(
        incompleteWrapRect.top,
        `${incLabel} incomplete chip+tooltip sits cleanly below house SVG`,
      ).toBeGreaterThanOrEqual(incompleteStageRect.bottom - 1);
      await toggleTooltip(
        inc.card.shadowRoot,
        ".mv-incomplete-wrap mv-tooltip",
        true,
        `${incLabel} tooltip`,
      );
      assertNoOverflow(inc.haCard, `${incLabel} tooltip`);
      inc.cleanup();
    }

    // Normal (non-cross-vent) mode across mobile, desktop split-edge, and wide desktop keeps
    // large signed balance values ("−120 m³/h" / "Ausgeglichen") strictly inside the house walls.
    for (const width of [360, 910, 1280] as const) {
      const normalLabel = `house-normal@${width}`;
      const normal = await mountCard<MeltemHouseControlCard>({
        tag: "mv-browser-house-card",
        width,
        height: 600,
        config: { show_header: true },
        hass: makeBrowserHass(
          makeBrowserHousePayload({
            language: "de",
            total_supply_air_flow: 80,
            total_extract_air_flow: 200,
            total_airflow_balance: -120,
            active_cross_ventilation: {
              active: false,
              supply_units: [],
              extract_units: [],
              supply_flow: 0,
              extract_flow: 0,
            },
          }),
        ),
        waitForSelector: ".mv-hf-walls",
      });
      const wallsRect = requireEl<SVGElement>(
        normal.card.shadowRoot,
        ".mv-hf-walls",
      ).getBoundingClientRect();
      const valRowRect = rectOf(normal.card.shadowRoot, ".mv-hf-val-row");
      const dirRect = rectOf(normal.card.shadowRoot, ".mv-hf-dir");
      expect(valRowRect.left, `${normalLabel} val left >= wall`).toBeGreaterThanOrEqual(
        wallsRect.left - 0.5,
      );
      expect(valRowRect.right, `${normalLabel} val right <= wall`).toBeLessThanOrEqual(
        wallsRect.right + 0.5,
      );
      expect(dirRect.left, `${normalLabel} dir left >= wall`).toBeGreaterThanOrEqual(
        wallsRect.left - 0.5,
      );
      expect(dirRect.right, `${normalLabel} dir right <= wall`).toBeLessThanOrEqual(
        wallsRect.right + 0.5,
      );
      assertNoOverflow(normal.haCard, normalLabel);
      normal.cleanup();
    }

    // Zero-CLS across mobile & desktop when a single room enters pending/unbalanced state.
    for (const width of [360, 480, 640, 920, 1200] as const) {
      const baseHouse = makeBrowserHousePayload({
        language: "de",
        total_supply_air_flow: 240,
        total_extract_air_flow: 240,
        total_airflow_balance: 0,
        pending_unit_count: 0,
      });
      const { hass: subHass, push: pushHouse } = makeSubHass(baseHouse);
      const mountedHouse = await mountCard<MeltemHouseControlCard>({
        tag: "mv-browser-house-card",
        width,
        height: 400,
        dark: true,
        config: { cross_ventilation_path: "cross-ventilation" },
        hass: subHass,
        waitForSelector: ".mv-actions-head",
      });
      const restHeight = mountedHouse.haCard.getBoundingClientRect().height;

      pushHouse({
        ...baseHouse,
        total_supply_air_flow: 270,
        total_extract_air_flow: 240,
        total_airflow_balance: 30,
        pending_unit_count: 1,
      });
      await mountedHouse.card.updateComplete;
      expect(
        mountedHouse.card.shadowRoot?.querySelector(".mv-house-status-live .mv-chip"),
      ).not.toBeNull();
      expect(
        Math.abs(mountedHouse.haCard.getBoundingClientRect().height - restHeight),
      ).toBeLessThanOrEqual(0.5);
      assertNoOverflow(mountedHouse.haCard, `house-cls@${width}`);
      mountedHouse.cleanup();
    }

    // Dual balance half-bars handle 0%/balanced -> extract-dominant in LTR & RTL (mini flow tracks removed).
    for (const rtl of [false, true] as const) {
      const dirLabel = rtl ? "rtl" : "ltr";
      const { hass: balHass, push: pushBal } = makeSubHass(
        makeBrowserHousePayload({
          total_supply_air_flow: 0,
          total_extract_air_flow: 0,
          total_airflow_balance: 0,
        }),
      );
      const bal = await mountCard<MeltemHouseControlCard>({
        tag: "mv-browser-house-card",
        width: 480,
        height: 500,
        rtl,
        config: { show_header: true },
        hass: balHass,
        waitForSelector: ".mv-balance-track",
      });
      expect(bal.card.shadowRoot?.querySelector(".mv-flow-fill")).toBeNull();
      const negFill = requireEl(bal.card.shadowRoot, ".mv-balance-fill.dir-negative");
      const posFill = requireEl(bal.card.shadowRoot, ".mv-balance-fill.dir-positive");
      expect(negFill.getBoundingClientRect().width, `${dirLabel} balanced neg`).toBe(0);
      expect(posFill.getBoundingClientRect().width, `${dirLabel} balanced pos`).toBe(0);
      expect(getComputedStyle(negFill).transitionDuration).toBe("0.22s");

      pushBal(
        makeBrowserHousePayload({
          total_supply_air_flow: 80,
          total_extract_air_flow: 180,
          total_airflow_balance: -100,
        }),
      );
      await bal.card.updateComplete;
      for (const el of [negFill, posFill]) {
        for (const anim of el.getAnimations()) anim.finish();
      }
      const trackRect = rectOf(bal.card.shadowRoot, ".mv-balance-track");
      const centerRect = rectOf(bal.card.shadowRoot, ".mv-balance-center");
      const centerX = centerRect.left + centerRect.width / 2;
      const negRect = negFill.getBoundingClientRect();
      expect(negRect.width, `${dirLabel} negative active`).toBeGreaterThan(0);
      expect(posFill.getBoundingClientRect().width, `${dirLabel} positive stays 0`).toBe(0);
      expect(negRect.left).toBeGreaterThanOrEqual(trackRect.left - 1);
      expect(negRect.right).toBeLessThanOrEqual(trackRect.right + 1);
      // Negative (extract excess) grows toward Extract (inline-end: right in LTR, left in RTL).
      if (rtl) {
        expect(negRect.right).toBeLessThanOrEqual(centerX + 1.5);
      } else {
        expect(negRect.left).toBeGreaterThanOrEqual(centerX - 1.5);
      }
      bal.cleanup();
    }
  });

  it("meltem-house-control-card preserves semantic active preset colors, WCAG AA contrast, and danger hover tint", async () => {
    const baseUnits = makeBrowserHousePayload().units;
    const { hass, push } = makeSubHass(
      makeBrowserHousePayload({
        units: baseUnits.map((u) => ({ ...u, intensive_active: true })),
      }),
    );
    const { card, cardBg, cleanup } = await mountCard<MeltemHouseControlCard>({
      tag: "mv-browser-house-card",
      width: 960,
      height: 900,
      dark: false,
      config: { show_header: true },
      hass,
      waitForSelector: ".mv-preset-intensive.is-active",
    });

    // Flow strip supply/extract icons, balance track center tick, and balance fill meet WCAG 1.4.11 (>= 3.0:1) on Light cards.
    const subtleBg = resolvedBg(requireEl(card.shadowRoot, ".mv-house-kpis"), cardBg);
    const supplyIcon = requireEl(card.shadowRoot, ".mv-flow-head.is-supply ha-icon");
    const extractIcon = requireEl(card.shadowRoot, ".mv-flow-head.is-extract ha-icon");
    expect(
      contrastRatio(resolvedFg(supplyIcon, subtleBg), subtleBg),
      "Light supply head icon contrast",
    ).toBeGreaterThanOrEqual(3.0);
    expect(
      contrastRatio(resolvedFg(extractIcon, subtleBg), subtleBg),
      "Light extract head icon contrast",
    ).toBeGreaterThanOrEqual(3.0);

    expect(card.shadowRoot?.querySelector(".mv-flow-track")).toBeNull();
    const trackBg = resolvedBg(requireEl(card.shadowRoot, ".mv-balance-track"), subtleBg);
    expect(
      contrastRatio(resolvedBg(requireEl(card.shadowRoot, ".mv-balance-center"), trackBg), trackBg),
      "Light balance center tick contrast",
    ).toBeGreaterThanOrEqual(3.0);
    expect(
      contrastRatio(
        resolvedBg(requireEl(card.shadowRoot, ".mv-balance-fill.dir-positive"), trackBg),
        trackBg,
      ),
      "Light positive balance fill contrast",
    ).toBeGreaterThanOrEqual(3.0);

    // Active Intensive stays deep orange (#e64a19 accent) with >= 3.0:1 contrast and deepens its warm tonal tint on hover.
    const intensiveBtn = requireEl<HTMLButtonElement>(
      card.shadowRoot,
      ".mv-preset-intensive.is-active",
    );
    const intensiveBg = resolvedBg(intensiveBtn, cardBg);
    const intensiveRgb = resolvedFg(requireEl(intensiveBtn, "ha-icon"), intensiveBg);
    expect(intensiveRgb[0], "intensive icon red").toBeGreaterThan(170);
    expect(intensiveRgb[1], "intensive icon green").toBeGreaterThan(50);
    expect(intensiveRgb[1], "intensive icon green ceiling").toBeLessThan(110);
    expect(intensiveRgb[2], "intensive icon blue").toBeLessThan(40);
    expect(
      contrastRatio(intensiveRgb, intensiveBg),
      "Light intensive icon contrast",
    ).toBeGreaterThanOrEqual(3.0);
    await withHover(
      intensiveBtn,
      () => {
        const hoverBg = resolvedBg(intensiveBtn, cardBg);
        expect(hoverBg).not.toEqual(intensiveBg);
        expect(hoverBg[0]).toBeGreaterThan(hoverBg[2] + 20);
        expect(
          contrastRatio(resolvedFg(requireEl(intensiveBtn, "ha-icon"), hoverBg), hoverBg),
          "Light intensive hover icon contrast",
        ).toBeGreaterThanOrEqual(3.0);
      },
      "house intensive preset",
    );

    // Active Automatic/Sensor mode surfaces on the Preset menu trigger with WCAG-safe primary accent and keeps blue tonal tint on hover.
    push(
      makeBrowserHousePayload({
        units: baseUnits.map((u) => ({
          ...u,
          intensive_active: false,
          operation_mode: u.default_sensor_mode ?? "automatic",
        })),
      }),
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-preset-menu-trigger.is-active")).not.toBeNull();
    });
    const autoTrigger = requireEl<HTMLButtonElement>(
      card.shadowRoot,
      ".mv-preset-menu-trigger.is-active",
    );
    const autoBg = resolvedBg(autoTrigger, cardBg);
    const autoRgb = resolvedFg(requireEl(autoTrigger, "ha-icon"), autoBg);
    expect(autoRgb[2]).toBeGreaterThan(150);
    expect(autoRgb[2]).toBeGreaterThan(autoRgb[0] * 4);
    expect(
      contrastRatio(autoRgb, autoBg),
      "Light auto preset icon contrast",
    ).toBeGreaterThanOrEqual(3.0);
    await withHover(
      autoTrigger,
      () => {
        const hoverBg = resolvedBg(autoTrigger, cardBg);
        expect(hoverBg).not.toEqual(autoBg);
        expect(hoverBg[2]).toBeGreaterThan(hoverBg[0] + 15);
      },
      "house auto preset trigger",
    );

    // Partial sensor state uses info supply accent on the Preset trigger.
    push(
      makeBrowserHousePayload({
        units: baseUnits.map((u, idx) => ({
          ...u,
          intensive_active: false,
          operation_mode: idx === 0 ? "manual" : (u.default_sensor_mode ?? "automatic"),
        })),
      }),
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-preset-menu-trigger.is-partial")).not.toBeNull();
    });
    const partialTrigger = requireEl<HTMLButtonElement>(
      card.shadowRoot,
      ".mv-preset-menu-trigger.is-partial",
    );
    const partialBg = resolvedBg(partialTrigger, cardBg);
    expect(
      contrastRatio(resolvedFg(requireEl(partialTrigger, "ha-icon"), partialBg), partialBg),
      "Light partial auto preset icon contrast",
    ).toBeGreaterThanOrEqual(3.0);

    // Active All-Off uses neutral grey (--mv-subtle-muted) and avoids IACVT without HA vars.
    push(
      makeBrowserHousePayload({
        units: baseUnits.map((u) => ({
          ...u,
          intensive_active: false,
          operation_mode: "off",
          preset_mode: "off",
        })),
      }),
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-preset-off.is-active")).not.toBeNull();
    });
    const offBtn = requireEl<HTMLButtonElement>(card.shadowRoot, ".mv-preset-off.is-active");
    const offBg = resolvedBg(offBtn, cardBg);
    const offRgb = resolvedFg(requireEl(offBtn, "ha-icon"), offBg);
    expect(offRgb[0]).toBe(offRgb[1]);
    expect(offRgb[1]).toBe(offRgb[2]);
    expect(contrastRatio(offRgb, offBg), "Light all-off icon contrast").toBeGreaterThanOrEqual(3.0);
    await withRemovedCssVar("--secondary-text-color", () => {
      expect(getComputedStyle(offBtn).boxShadow).not.toBe("none");
      expect(parseRgba(getComputedStyle(offBtn).backgroundColor)[3]).toBeGreaterThan(0);
    });

    // Hovering a destructive .mv-btn-secondary.is-danger button deepens its red tonal tint (not neutral/blue).
    push(makeBrowserHousePayload());
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-preset-off.is-active")).toBeNull();
    });
    requireEl<HTMLButtonElement>(card.shadowRoot, ".mv-preset-off").click();
    await card.updateComplete;
    const dangerBtn = requireEl<HTMLButtonElement>(
      card.shadowRoot,
      ".mv-confirm-bar .mv-btn-secondary.is-danger",
    );
    const dangerBgRest = resolvedBg(dangerBtn, cardBg);
    await withHover(
      dangerBtn,
      () => {
        const dangerBgHover = resolvedBg(dangerBtn, cardBg);
        expect(dangerBgHover).not.toEqual(dangerBgRest);
        expect(dangerBgHover[0]).toBeGreaterThan(dangerBgHover[1] + 20);
        expect(dangerBgHover[0]).toBeGreaterThan(dangerBgHover[2] + 20);
        expect(
          contrastRatio(resolvedFg(dangerBtn, dangerBgHover), dangerBgHover),
          "house danger confirm button hover text",
        ).toBeGreaterThanOrEqual(4.5);
      },
      "house danger confirm button",
    );

    cleanup();
  });

  it("meltem-house-control-card renders DIN 1946-6 ventilation concept disclosure, target levels, under-ventilation warning, room ACH chips, and entity more-info cleanly", async () => {
    // 1. Unconfigured (ventilation_concept: null) renders no .hc-din-disclosure.
    const unconfigured = await mountCard<MeltemHouseControlCard>({
      tag: "mv-browser-house-card",
      width: 960,
      height: 900,
      config: { show_header: true },
      hass: makeBrowserHass(makeBrowserHousePayload({ ventilation_concept: null })),
      waitForSelector: ".mv-house-kpis",
    });
    expect(unconfigured.card.shadowRoot?.querySelector(".hc-din-disclosure")).toBeNull();
    unconfigured.cleanup();

    // 2. Configured DIN 1946-6 disclosure across mobile (LTR & RTL) and desktop (Dark).
    const baseUnits = makeBrowserHousePayload().units;
    const configuredUnits = baseUnits.map((unit) => {
      if (unit.key === "slave_2") {
        return {
          ...unit,
          air_change_rate: 0.62,
          air_change_rate_entity_id: "sensor.living_ach",
        };
      }
      if (unit.key === "slave_3") {
        return {
          ...unit,
          air_change_rate: 0.48,
          navigation_path: "",
          air_change_rate_entity_id: null,
        };
      }
      return { ...unit, air_change_rate: null };
    });
    const configuredPayload = makeBrowserHousePayload({
      ventilation_concept: makeVentilationConcept({
        level_reached: "reduced",
        current_airflow_m3h: 96,
        nominal_coverage_pct: 79.9,
        moisture_protection_coverage_pct: 265.9,
        below_moisture_protection_hours: 14.5,
        under_ventilation_hint: true,
        area_outside_standard_range: true,
        total_room_volume_m3: 180,
        house_air_change_rate: 0.53,
        entity_id: "sensor.meltem_gateway_din_ventilation_coverage",
      }),
      units: configuredUnits,
    });

    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, false, true],
      [960, true, false],
    ] as const) {
      const scLabel = `house-din@${width}${rtl ? ":rtl" : ""}${dark ? ":dark" : ""}`;
      const { card, haCard, cleanup } = await mountCard<MeltemHouseControlCard>({
        tag: "mv-browser-house-card",
        width,
        height: 1100,
        dark,
        rtl,
        config: { show_header: true, room_navigation_enabled: true },
        hass: makeBrowserHass(configuredPayload),
        waitForSelector: ".hc-din-disclosure",
      });

      const details = requireEl<HTMLDetailsElement>(card.shadowRoot, "details.hc-din-disclosure");
      const summary = requireEl<HTMLElement>(details, "summary.hc-din-summary");
      expect(details.open, `${scLabel} starts collapsed`).toBe(false);
      expectTouchTarget(summary, 24, `${scLabel} DIN summary`);
      requireEl(summary, ".hc-din-level-badge.is-info");
      requireEl(summary, ".hc-din-summary-cov");
      assertNoOverflow(haCard, `${scLabel} collapsed`);

      // Expand via click on <summary>.
      summary.click();
      await card.updateComplete;
      expect(details.open, `${scLabel} opens on click`).toBe(true);
      assertNoOverflow(haCard, `${scLabel} expanded`);

      // Collapse and re-expand via Enter on focused <summary>.
      summary.focus();
      await userEvent.keyboard("{Enter}");
      await card.updateComplete;
      expect(details.open, `${scLabel} collapses on Enter`).toBe(false);
      await userEvent.keyboard("{Enter}");
      await card.updateComplete;
      expect(details.open, `${scLabel} expands on Enter`).toBe(true);

      // 4-segment DIN stage progress track aligned to FL | RL | NL | IL with info tone for reduced.
      const segTrack = requireEl<HTMLElement>(details, '.hc-din-seg-track[role="progressbar"]');
      expect(segTrack.getAttribute("aria-valuemin")).toBe("0");
      expect(segTrack.getAttribute("aria-valuemax")).toBe("100");
      expect(segTrack.getAttribute("aria-label")?.trim()).not.toBe("");
      const segs = Array.from(segTrack.querySelectorAll<HTMLElement>(".hc-din-seg"));
      expect(segs.map((el) => el.dataset.stage)).toEqual(["fl", "rl", "nl", "il"]);
      expect(requireEl(segs[0], ".hc-din-seg-fill.tone-info").getAttribute("style")).toContain(
        "inline-size: 100%",
      );
      expect(requireEl(segs[1], ".hc-din-seg-fill.tone-info").getAttribute("style")).toContain(
        "inline-size: 100%",
      );
      expect(requireEl(segs[3], ".hc-din-seg-fill.tone-info").getAttribute("style")).toContain(
        "inline-size: 0%",
      );

      // Body header shows target ratio (current / nominal target) and Details button.
      const ratioEl = requireEl(details, ".hc-din-current-flow");
      expect(ratioEl.textContent).toContain("96");
      expect(ratioEl.textContent).toContain("120");

      // 4 target airflow levels render with aria-current="step" strictly on the active level ("rl").
      const levelCards = Array.from(details.querySelectorAll<HTMLElement>(".hc-din-stage"));
      expect(levelCards, `${scLabel} 4 DIN target levels`).toHaveLength(4);
      expect(levelCards.map((el) => el.dataset.stage)).toEqual(["fl", "rl", "nl", "il"]);
      const currentLevels = levelCards.filter((el) => el.getAttribute("aria-current") === "step");
      expect(currentLevels, `${scLabel} single aria-current="step"`).toHaveLength(1);
      expect(currentLevels[0].dataset.stage).toBe("rl");
      expect(currentLevels[0].classList.contains("is-current")).toBe(true);
      expect(currentLevels[0].classList.contains("tone-info")).toBe(true);

      // Whole-house ACH header readout + tooltip, and interactive vs static room ACH chips.
      const houseAch = requireEl(details, ".hc-din-house-ach");
      expect(requireEl(houseAch, ".hc-din-house-ach-text").textContent).toContain("0,53");
      expect(requireEl(houseAch, ".hc-din-house-ach-text").textContent).toContain("180");
      const houseAchBubble = await toggleTooltip(
        houseAch,
        "mv-tooltip",
        true,
        `${scLabel} house ACH tooltip open`,
      );
      expect(houseAchBubble.textContent).toContain("96");
      expect(houseAchBubble.textContent).toContain("180");
      assertNoOverflow(haCard, `${scLabel} house ACH tooltip`);
      await toggleTooltip(houseAch, "mv-tooltip", false, `${scLabel} house ACH tooltip close`);

      const achChips = Array.from(details.querySelectorAll<HTMLElement>(".hc-din-ach-chip"));
      expect(achChips, `${scLabel} room ACH chips`).toHaveLength(2);
      expect(achChips[0].tagName).toBe("BUTTON");
      expect(achChips[0].classList.contains("is-static")).toBe(false);
      expect(achChips[0].textContent).toContain("Wohnzimmer");
      expect(achChips[0].textContent).toContain("h⁻¹");
      expectTouchTarget(achChips[0], 24, `${scLabel} interactive ACH chip`);
      expect(achChips[1].tagName).toBe("SPAN");
      expect(achChips[1].classList.contains("is-static")).toBe(true);
      expect(achChips[1].textContent).toContain("Schlafzimmer");

      // Under-ventilation warning banner, source metadata, area note, and disclaimer render.
      const warningBanner = requireEl(details, ".hc-din-body .mv-alert-row.sev-warning");
      expect(warningBanner.textContent).toContain("14,5");
      expect(requireEl(details, ".hc-din-source").textContent?.trim()).not.toBe("");
      expect(requireEl(details, ".hc-din-area-note").textContent?.trim()).not.toBe("");
      expect(requireEl(details, ".hc-din-disclaimer").textContent?.trim()).not.toBe("");

      // Clicking the DIN details button dispatches hass-more-info with the DIN coverage entity ID.
      const detailsBtn = requireEl<HTMLButtonElement>(details, "button.hc-din-details-btn");
      expectTouchTarget(detailsBtn, 24, `${scLabel} DIN details btn`);
      const moreInfoSpy = vi.fn();
      card.addEventListener("hass-more-info", moreInfoSpy);
      detailsBtn.click();
      expect(moreInfoSpy).toHaveBeenCalledTimes(1);
      expect((moreInfoSpy.mock.calls[0][0] as CustomEvent).detail).toEqual({
        entityId: "sensor.meltem_gateway_din_ventilation_coverage",
      });

      cleanup();
    }

    // 3. When under_ventilation_hint is false, no warning banner renders inside .hc-din-body,
    //    and neutral level badge (moisture_protection) uses recessed background fill.
    const noHint = await mountCard<MeltemHouseControlCard>({
      tag: "mv-browser-house-card",
      width: 960,
      height: 900,
      config: { show_header: true },
      hass: makeBrowserHass(
        makeBrowserHousePayload({
          ventilation_concept: makeVentilationConcept({
            level_reached: "moisture_protection",
            under_ventilation_hint: false,
            below_moisture_protection_hours: null,
          }),
        }),
      ),
      waitForSelector: ".hc-din-disclosure",
    });
    const neutralBadge = requireEl(noHint.card.shadowRoot, ".hc-din-level-badge.tone-neutral");
    expect(parseRgba(getComputedStyle(neutralBadge).backgroundColor)[3]).toBeGreaterThan(0);
    requireEl<HTMLElement>(noHint.card.shadowRoot, "summary.hc-din-summary").click();
    await noHint.card.updateComplete;
    expect(
      noHint.card.shadowRoot?.querySelector(".hc-din-body .mv-alert-row.sev-warning"),
    ).toBeNull();
    noHint.cleanup();
  });

  it("preserves active and semantic status colors on hover while keeping hover feedback on neutral controls", async () => {
    // 1. Room card: tonal active power, coupling switch, and preset controls keep their semantic hues
    // on hover while neutral title link and idle presets provide tonal hover feedback.
    const room = await mountCard<MeltemRoomCard>({
      tag: "mv-browser-room-card",
      width: 560,
      height: 900,
      dark: false,
      config: { unit: "slave_2", layout: "full", navigation_path: "room-slave-2" },
      hass: makeBrowserHass(
        makeBrowserRoomPayload({
          airflow_linked: true,
          operation_mode: "manual",
          intensive_active: false,
          supply_level: 50,
          extract_level: 50,
          preset_mode: "medium",
        }),
      ),
      waitForSelector: ".mv-power-btn.is-on",
    });

    expect(room.card.shadowRoot?.querySelector(".mv-nav-btn")).toBeNull();
    const powerOnBtn = requireEl<HTMLButtonElement>(room.card.shadowRoot, ".mv-power-btn.is-on");
    const linkOnBtn = requireEl<HTMLButtonElement>(
      room.card.shadowRoot,
      ".mv-coupling-bracket.is-linked",
    );
    const linkNode = requireEl<HTMLElement>(linkOnBtn, ".mv-coupling-bracket-node");
    const titleLink = requireEl<HTMLAnchorElement>(room.card.shadowRoot, "h2 .mv-room-title-link");
    const activePreset = requireEl<HTMLButtonElement>(
      room.card.shadowRoot,
      ".mv-controls-row .mv-mode-trigger.is-active",
    );
    const idlePreset = requireEl<HTMLButtonElement>(
      room.card.shadowRoot,
      ".mv-controls-row .mv-intensive-btn:not(.is-active)",
    );

    const powerBgRest = resolvedBg(powerOnBtn, room.cardBg);
    await withHover(
      powerOnBtn,
      () => {
        const hoverBg = resolvedBg(powerOnBtn, room.cardBg);
        expect(hoverBg).not.toEqual(powerBgRest);
        expect(hoverBg[1]).toBeGreaterThan(hoverBg[0] + 10);
        expect(
          contrastRatio(resolvedFg(powerOnBtn, hoverBg), hoverBg),
          "room active power hover icon",
        ).toBeGreaterThanOrEqual(3.0);
      },
      "room active power button",
    );

    const linkBgRest = resolvedBg(linkNode, room.cardBg);
    linkNode.style.transition = "none";
    await withHover(
      linkOnBtn,
      () => {
        const hoverBg = resolvedBg(linkNode, room.cardBg);
        expect(hoverBg).not.toEqual(linkBgRest);
        expect(hoverBg[2]).toBeGreaterThan(hoverBg[0] + 15);
        expect(
          contrastRatio(resolvedFg(requireEl(linkNode, "ha-icon"), hoverBg), hoverBg),
          "room active coupling bracket hover icon",
        ).toBeGreaterThanOrEqual(3.0);
      },
      "room active coupling bracket",
    );

    titleLink.style.transition = "none";
    const titleLinkBgBefore = getComputedStyle(titleLink).backgroundColor;
    await withHover(
      titleLink,
      () => {
        expect(getComputedStyle(titleLink).backgroundColor).not.toBe(titleLinkBgBefore);
      },
      "room title link",
    );

    const activePresetBgRest = resolvedBg(activePreset, room.cardBg);
    expect(activePresetBgRest[2]).toBeGreaterThan(activePresetBgRest[0] + 10);
    await withHover(
      activePreset,
      () => {
        const hoverBg = resolvedBg(activePreset, room.cardBg);
        expect(hoverBg).not.toEqual(activePresetBgRest);
        expect(hoverBg[2]).toBeGreaterThan(hoverBg[0] + 15);
        expect(
          contrastRatio(resolvedFg(activePreset, hoverBg), hoverBg),
          "room active preset hover text",
        ).toBeGreaterThanOrEqual(4.5);
      },
      "room active preset button",
    );

    idlePreset.style.transition = "none";
    const idlePresetBgBefore = getComputedStyle(idlePreset).backgroundColor;
    await withHover(
      idlePreset,
      () => {
        expect(getComputedStyle(idlePreset).backgroundColor).not.toBe(idlePresetBgBefore);
      },
      "room idle preset button",
    );
    room.cleanup();

    // 2. House card: borderless tonal status chips (button.mv-chip.is-warn & .is-error) preserve status tints vs neutral button.mv-chip hover.
    const baseHouseUnits = makeBrowserHousePayload().units;
    const house = await mountCard<MeltemHouseControlCard>({
      tag: "mv-browser-house-card",
      width: 960,
      height: 900,
      dark: false,
      config: { show_header: true, room_navigation_enabled: true },
      hass: makeBrowserHass(
        makeBrowserHousePayload({
          gateway_connected: false,
          outdoor_air_temperature: 6.2,
          outdoor_temperature_entity_id: "sensor.outdoor_temp",
          units: baseHouseUnits.map((u) =>
            u.key === "slave_4"
              ? { ...u, filter_change_due: false, days_until_filter_change: 22 }
              : u,
          ),
        }),
      ),
      waitForSelector: "button.mv-chip.is-warn",
    });

    const warnChip = requireEl<HTMLButtonElement>(house.card.shadowRoot, "button.mv-chip.is-warn");
    const errorChip = requireEl<HTMLButtonElement>(
      house.card.shadowRoot,
      "button.mv-chip.is-error",
    );
    const neutralChip = requireEl<HTMLButtonElement>(
      house.card.shadowRoot,
      ".mv-house-header-end button.mv-chip:not(.is-warn):not(.is-error):not(.is-ok):not(.is-info)",
    );

    const warnChipBg = resolvedBg(warnChip, house.cardBg);
    expect(warnChipBg[0]).toBeGreaterThan(warnChipBg[2] + 15);
    expect(warnChipBg[1]).toBeGreaterThan(warnChipBg[2] + 10);
    await assertHoverPreservesStyles(warnChip, "house warn chip", { checkBorder: false });

    const errorChipBg = resolvedBg(errorChip, house.cardBg);
    expect(errorChipBg[0]).toBeGreaterThan(errorChipBg[1] + 15);
    expect(errorChipBg[0]).toBeGreaterThan(errorChipBg[2] + 15);
    await assertHoverPreservesStyles(errorChip, "house error chip", { checkBorder: false });

    neutralChip.style.transition = "none";
    const neutralChipBgBefore = getComputedStyle(neutralChip).backgroundColor;
    await withHover(
      neutralChip,
      () => {
        expect(getComputedStyle(neutralChip).backgroundColor).not.toBe(neutralChipBgBefore);
      },
      "house neutral chip",
    );
    house.cleanup();

    // 3. System Health card: borderless tonal button.mv-kpi-tile.is-warn vs neutral button.mv-kpi-tile
    const healthBase = makeBrowserHealthPayload();
    const healthGateway = healthBase.gateway;
    if (!healthGateway) {
      throw new Error("Expected browser health payload fixture to include gateway data");
    }
    const health = await mountCard<MeltemSystemHealthCard>({
      tag: "mv-browser-system-health-card",
      width: 960,
      height: 900,
      dark: false,
      config: { show_header: true },
      hass: makeBrowserHass(
        makeBrowserHealthPayload({
          gateway: {
            ...healthGateway,
            entities: {
              ...healthGateway.entities,
              gateway_connected_devices: "sensor.gw_devices",
              gateway_response_time: "sensor.gw_response_time",
            },
          },
        }),
      ),
      waitForSelector: "button.mv-kpi-tile.is-warn",
    });

    const warnTile = requireEl<HTMLButtonElement>(
      health.card.shadowRoot,
      "button.mv-kpi-tile.is-warn",
    );
    const neutralTile = requireEl<HTMLButtonElement>(
      health.card.shadowRoot,
      "button.mv-kpi-tile:not(.is-warn):not(.is-error)",
    );

    const warnTileBg = resolvedBg(warnTile, health.cardBg);
    expect(warnTileBg[0]).toBeGreaterThan(warnTileBg[2] + 15);
    expect(warnTileBg[1]).toBeGreaterThan(warnTileBg[2] + 10);
    await assertHoverPreservesStyles(warnTile, "system health warn tile", { checkBorder: false });

    neutralTile.style.transition = "none";
    const neutralTileBgBefore = getComputedStyle(neutralTile).backgroundColor;
    await withHover(
      neutralTile,
      () => {
        expect(getComputedStyle(neutralTile).backgroundColor).not.toBe(neutralTileBgBefore);
      },
      "system health neutral tile",
    );
    health.cleanup();

    // 4. House Custom Value panel opens as an anchored floating popout below "Custom" on desktop
    // (0px vertical card shift, 0px horizontal overflow) and as an inline drawer on mobile.
    for (const [width, expectPopout] of [
      [1280, true],
      [360, false],
    ] as const) {
      const pop = await mountCard<MeltemHouseControlCard>({
        tag: "mv-browser-house-card",
        width,
        height: 900,
        dark: true,
        config: { show_header: true, cross_ventilation_path: "cross-ventilation" },
        hass: makeBrowserHass(makeBrowserHousePayload()),
        waitForSelector: ".mv-preset-custom",
      });
      const baseHeight = pop.haCard.getBoundingClientRect().height;
      const customBtn = requireEl<HTMLButtonElement>(pop.card.shadowRoot, ".mv-preset-custom");
      customBtn.click();
      await pop.card.updateComplete;
      const panel = requireEl(pop.card.shadowRoot, ".mv-custom-panel");
      const panelStyle = getComputedStyle(panel);
      const btnRect = customBtn.getBoundingClientRect();
      const panelRect = panel.getBoundingClientRect();
      assertNoOverflow(pop.haCard, `house-custom-panel@${width}`);

      if (expectPopout) {
        expect(panelStyle.position).toBe("absolute");
        expect(
          Math.abs(pop.haCard.getBoundingClientRect().height - baseHeight),
        ).toBeLessThanOrEqual(1);
        expect(panelRect.top).toBeGreaterThanOrEqual(btnRect.bottom - 1);
        expect(Math.abs(panelRect.right - btnRect.right)).toBeLessThanOrEqual(2);
        expect(panelRect.left).toBeGreaterThanOrEqual(pop.haCard.getBoundingClientRect().left - 1);
      } else {
        expect(panelStyle.position).toBe("static");
        expect(pop.haCard.getBoundingClientRect().height).toBeGreaterThan(baseHeight + 80);
      }
      pop.cleanup();
    }

    // 5. House Custom Value popout at 720px stays strictly inside card & viewport bounds
    // across 1-unit, DE wrapped toolbar, and RTL configurations with zero clipping.
    const singleUnitPayload = makeBrowserHousePayload({
      configured_unit_count: 1,
      available_unit_count: 1,
      units: [makeBrowserHousePayload().units[0]],
    });
    for (const scenario of [
      { label: "720px:1-unit:en", payload: singleUnitPayload, lang: "en", rtl: false },
      { label: "720px:de-wrapped", payload: makeBrowserHousePayload(), lang: "de", rtl: false },
      { label: "720px:1-unit:rtl", payload: singleUnitPayload, lang: "en", rtl: true },
    ] as const) {
      const mounted = await mountCard<MeltemHouseControlCard>({
        tag: "mv-browser-house-card",
        width: 720,
        height: 900,
        rtl: scenario.rtl,
        config: {
          show_header: true,
          cross_ventilation_path: "cross-ventilation",
          language: scenario.lang,
        },
        hass: makeBrowserHass(scenario.payload, scenario.lang),
        waitForSelector: ".mv-preset-custom",
      });
      try {
        const customBtn = requireEl<HTMLButtonElement>(
          mounted.card.shadowRoot,
          ".mv-preset-custom",
        );
        customBtn.click();
        await mounted.card.updateComplete;
        const panel = requireEl<HTMLElement>(mounted.card.shadowRoot, ".mv-custom-panel");
        expect(getComputedStyle(panel).position, `${scenario.label} position`).toBe("absolute");
        const cardRect = mounted.haCard.getBoundingClientRect();
        const panelRect = panel.getBoundingClientRect();
        expect(panelRect.left, `${scenario.label} left >= card`).toBeGreaterThanOrEqual(
          cardRect.left - 0.5,
        );
        expect(panelRect.right, `${scenario.label} right <= card`).toBeLessThanOrEqual(
          cardRect.right + 0.5,
        );
        expect(
          panelRect.left,
          `${scenario.label} left >= 8px viewport margin`,
        ).toBeGreaterThanOrEqual(7.5);
        expect(panelRect.right, `${scenario.label} right <= viewport - 8px`).toBeLessThanOrEqual(
          window.innerWidth - 7.5,
        );
        assertNoOverflow(mounted.haCard, scenario.label);
      } finally {
        mounted.cleanup();
      }
    }
  });
});
