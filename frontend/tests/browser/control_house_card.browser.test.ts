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
      [1000, false, false],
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
      expect(houseSvg.getAttribute("viewBox"), `${scLabel} overview viewBox`).toBe("0 0 420 132");
      expect(houseSvg.querySelectorAll("text")).toHaveLength(0);
      expect(houseSvg.querySelector(".mv-hf-face-left")).not.toBeNull();
      expect(houseSvg.querySelector(".mv-hf-face-right")).not.toBeNull();
      expect(houseSvg.querySelector(".mv-hf-face-roof")).not.toBeNull();
      const balancePillEl = requireEl(card.shadowRoot, ".mv-hf-balance-pill");
      expect(Number.parseFloat(getComputedStyle(balancePillEl).fontSize)).toBeGreaterThanOrEqual(
        12,
      );

      // Mini capacity progress bars were removed from supply/extract cells in favor of clean flow metadata.
      expect(card.shadowRoot?.querySelector(".mv-flow-track")).toBeNull();
      expect(card.shadowRoot?.querySelector(".mv-flow-fill")).toBeNull();
      requireEl(card.shadowRoot, ".mv-flow-cell.is-supply .mv-flow-meta");
      requireEl(card.shadowRoot, ".mv-flow-cell.is-extract .mv-flow-meta");

      const kpisRect = rectOf(card.shadowRoot, ".mv-house-kpis");
      const canvasRect = rectOf(card.shadowRoot, ".mv-hf-canvas");
      const actionsRect = rectOf(card.shadowRoot, ".mv-actions-block");
      const supplyRect = rectOf(card.shadowRoot, ".mv-flow-cell.is-supply");
      const balanceRect = rectOf(card.shadowRoot, ".mv-hf-balance-pill");
      const extractRect = rectOf(card.shadowRoot, ".mv-flow-cell.is-extract");
      const stageRect = rectOf(card.shadowRoot, ".mv-hf-stage");
      const bottomBarRect = rectOf(card.shadowRoot, ".mv-hf-bottom-bar");

      expect(bottomBarRect.top).toBeGreaterThanOrEqual(stageRect.bottom - 2);
      expect(balanceRect.top).toBeGreaterThanOrEqual(bottomBarRect.bottom - 2);
      if (canvasRect.width >= 440) {
        // Wide Iso Glass Stage: supply/extract sit dead-center on the laminar streams and balance pill sits below the pressure bar.
        const supplyMidY = (supplyRect.top + supplyRect.bottom) / 2;
        const extractMidY = (extractRect.top + extractRect.bottom) / 2;
        expect(Math.abs(supplyMidY - extractMidY)).toBeLessThanOrEqual(2);
        expect(supplyMidY).toBeGreaterThan(stageRect.top + 30);
        expect(supplyMidY).toBeLessThan(stageRect.bottom - 30);
        if (rtl) {
          expect(extractRect.right).toBeLessThan(supplyRect.left);
        } else {
          expect(supplyRect.right).toBeLessThan(extractRect.left);
        }
      } else {
        // Narrow/mobile layout: supply/extract stay horizontal above the isometric SVG stage.
        expect(stageRect.top).toBeGreaterThanOrEqual(
          Math.max(supplyRect.bottom, extractRect.bottom) - 4,
        );
        if (rtl) {
          expect(extractRect.right).toBeLessThanOrEqual(supplyRect.left + 1);
        } else {
          expect(supplyRect.right).toBeLessThanOrEqual(extractRect.left + 1);
        }
      }

      if (width >= 1000) {
        if (rtl) {
          expect(actionsRect.right).toBeLessThanOrEqual(kpisRect.left + 1);
        } else {
          expect(kpisRect.right).toBeLessThanOrEqual(actionsRect.left + 1);
        }
      } else {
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
        expect(getComputedStyle(houseSvg).transform).toMatch(
          /^matrix\(-[0-9.]+, 0, 0, [0-9.]+, 0, 0\)$/,
        );
        expect(getComputedStyle(balancePillEl).transform).toBe("none");
      }

      // Balance track center tick & center-anchored dual fills stay on their semantic halves (− inline-start, + inline-end).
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
      // Positive (supply excess) grows toward '+' (inline-end: right in LTR, left in RTL).
      if (rtl) {
        expect(posRect.right).toBeLessThanOrEqual(centerX + 1.5);
      } else {
        expect(posRect.left).toBeGreaterThanOrEqual(centerX - 1.5);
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
      const kpisBoxRect = rectOf(inc.card.shadowRoot, ".mv-house-kpis");
      const incompleteStageRect = rectOf(inc.card.shadowRoot, ".mv-house-kpis .mv-hf-stage");
      const incompleteWrapRect = rectOf(inc.card.shadowRoot, ".mv-incomplete-wrap");
      expect(incompleteWrapRect.left).toBeGreaterThanOrEqual(kpisBoxRect.left - 1);
      expect(incompleteWrapRect.right).toBeLessThanOrEqual(kpisBoxRect.right + 1);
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

    // Normal (non-cross-vent) mode across mobile, stacked-edge, desktop split-edge, and wide desktop keeps
    // large signed balance pills ("−120 m³/h") non-overlapping inside the top telemetry row.
    for (const width of [360, 910, 1000, 1280] as const) {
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
        waitForSelector: ".mv-hf-face-left",
      });
      const supplyRect = rectOf(normal.card.shadowRoot, ".mv-flow-cell.is-supply");
      const pillRect = rectOf(normal.card.shadowRoot, ".mv-hf-balance-pill");
      const extractRect = rectOf(normal.card.shadowRoot, ".mv-flow-cell.is-extract");
      const bottomBarRect = rectOf(normal.card.shadowRoot, ".mv-hf-bottom-bar");
      expect(supplyRect.right, `${normalLabel} supply clears extract`).toBeLessThanOrEqual(
        extractRect.left + 0.5,
      );
      expect(pillRect.top, `${normalLabel} pill sits below balance bar`).toBeGreaterThanOrEqual(
        bottomBarRect.bottom - 2,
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
      // Negative (extract excess) grows toward '−' (inline-start: left in LTR, right in RTL).
      if (rtl) {
        expect(negRect.left).toBeGreaterThanOrEqual(centerX - 1.5);
      } else {
        expect(negRect.right).toBeLessThanOrEqual(centerX + 1.5);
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
    const supplyIcon = requireEl(card.shadowRoot, ".mv-flow-icon.is-supply ha-icon");
    const extractIcon = requireEl(card.shadowRoot, ".mv-flow-icon.is-extract ha-icon");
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

  it("meltem-house-control-card renders DIN 1946-6 ventilation concept trigger, modal dialog, target levels, under-ventilation warning, room ACH chips, and entity more-info cleanly", async () => {
    // 1. Unconfigured (ventilation_concept: null) renders no .hc-din-trigger or dialog.
    const unconfigured = await mountCard<MeltemHouseControlCard>({
      tag: "mv-browser-house-card",
      width: 960,
      height: 900,
      config: { show_header: true },
      hass: makeBrowserHass(makeBrowserHousePayload({ ventilation_concept: null })),
      waitForSelector: ".mv-house-kpis",
    });
    expect(unconfigured.card.shadowRoot?.querySelector("button.hc-din-trigger")).toBeNull();
    expect(unconfigured.card.shadowRoot?.querySelector("dialog.hc-din-dialog")).toBeNull();
    unconfigured.cleanup();

    // 2. Configured DIN 1946-6 trigger & modal across mobile (LTR & RTL) and desktop (Dark).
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
        waitForSelector: "button.hc-din-trigger",
      });

      const trigger = requireEl<HTMLButtonElement>(card.shadowRoot, "button.hc-din-trigger");
      const dialog = requireEl<HTMLDialogElement>(card.shadowRoot, "dialog.hc-din-dialog");
      expect(dialog.open, `${scLabel} starts closed`).toBe(false);
      expectTouchTarget(trigger, 24, `${scLabel} DIN trigger`);
      requireEl(trigger, ".hc-din-level-badge.is-info");
      requireEl(trigger, ".hc-din-summary-cov");
      assertNoOverflow(haCard, `${scLabel} closed`);

      // Open modal via click on trigger.
      trigger.click();
      await card.updateComplete;
      expect(dialog.open, `${scLabel} opens on click`).toBe(true);
      const surface = requireEl<HTMLElement>(dialog, ".hc-din-dialog-surface");
      assertNoOverflow(surface, `${scLabel} dialog open`);

      // Close via Escape and reopen via Enter on focused trigger.
      await userEvent.keyboard("{Escape}");
      await card.updateComplete;
      expect(dialog.open, `${scLabel} closes on Escape`).toBe(false);
      trigger.focus();
      await userEvent.keyboard("{Enter}");
      await card.updateComplete;
      expect(dialog.open, `${scLabel} opens on Enter`).toBe(true);

      // 4-segment DIN stage progress track aligned to FL | RL | NL | IL with info tone for reduced.
      const segTrack = requireEl<HTMLElement>(dialog, '.hc-din-seg-track[role="progressbar"]');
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
      const ratioEl = requireEl(dialog, ".hc-din-current-flow");
      expect(ratioEl.textContent).toContain("96");
      expect(ratioEl.textContent).toContain("120");

      // 4 target airflow levels render with aria-current="step" strictly on the active level ("rl").
      const levelCards = Array.from(dialog.querySelectorAll<HTMLElement>(".hc-din-stage"));
      expect(levelCards, `${scLabel} 4 DIN target levels`).toHaveLength(4);
      expect(levelCards.map((el) => el.dataset.stage)).toEqual(["fl", "rl", "nl", "il"]);
      const currentLevels = levelCards.filter((el) => el.getAttribute("aria-current") === "step");
      expect(currentLevels, `${scLabel} single aria-current="step"`).toHaveLength(1);
      expect(currentLevels[0].dataset.stage).toBe("rl");
      expect(currentLevels[0].classList.contains("is-current")).toBe(true);
      expect(currentLevels[0].classList.contains("tone-info")).toBe(true);

      // Whole-house ACH header readout + tooltip, and interactive vs static room ACH chips.
      const houseAch = requireEl(dialog, ".hc-din-house-ach");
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
      await toggleTooltip(houseAch, "mv-tooltip", false, `${scLabel} house ACH tooltip close`);

      const achChips = Array.from(dialog.querySelectorAll<HTMLElement>(".hc-din-ach-chip"));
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
      const warningBanner = requireEl(dialog, ".hc-din-body .mv-alert-row.sev-warning");
      expect(warningBanner.textContent).toContain("14,5");
      expect(requireEl(dialog, ".hc-din-source").textContent?.trim()).not.toBe("");
      expect(requireEl(dialog, ".hc-din-area-note").textContent?.trim()).not.toBe("");
      expect(requireEl(dialog, ".hc-din-disclaimer").textContent?.trim()).not.toBe("");

      // Clicking the DIN details button closes the dialog and dispatches hass-more-info.
      const detailsBtn = requireEl<HTMLButtonElement>(dialog, "button.hc-din-details-btn");
      expectTouchTarget(detailsBtn, 24, `${scLabel} DIN details btn`);
      const moreInfoSpy = vi.fn();
      card.addEventListener("hass-more-info", moreInfoSpy);
      detailsBtn.click();
      await card.updateComplete;
      expect(dialog.open, `${scLabel} details closes dialog`).toBe(false);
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
      waitForSelector: "button.hc-din-trigger",
    });
    const neutralBadge = requireEl(noHint.card.shadowRoot, ".hc-din-level-badge.tone-neutral");
    expect(parseRgba(getComputedStyle(neutralBadge).backgroundColor)[3]).toBeGreaterThan(0);
    requireEl<HTMLButtonElement>(noHint.card.shadowRoot, "button.hc-din-trigger").click();
    await noHint.card.updateComplete;
    expect(
      noHint.card.shadowRoot?.querySelector(".hc-din-body .mv-alert-row.sev-warning"),
    ).toBeNull();
    noHint.cleanup();

    // 4. Intentional All Off (< 6h) stays calm neutral ("Lüftung aus"), whereas >= 6h
    //    (under_ventilation_hint=true) and active low flow (< FL) escalate to amber warning.
    const allOffUnits = baseUnits.map((u) => ({
      ...u,
      operation_mode: "off" as const,
      preset_mode: "off" as const,
      intensive_active: false,
      supply_air_flow: 0,
      extract_air_flow: 0,
    }));
    const runningLowUnits = baseUnits.map((u) => ({
      ...u,
      operation_mode: "manual" as const,
      preset_mode: "low" as const,
      intensive_active: false,
      supply_air_flow: 10,
      extract_air_flow: 10,
    }));
    const { hass: offDinHass, push: pushOffDin } = makeSubHass(
      makeBrowserHousePayload({
        total_supply_air_flow: 0,
        total_extract_air_flow: 0,
        total_airflow_balance: 0,
        units: allOffUnits,
        ventilation_concept: makeVentilationConcept({
          level_reached: "below_moisture_protection",
          current_airflow_m3h: 0,
          nominal_coverage_pct: 0,
          moisture_protection_coverage_pct: 0,
          under_ventilation_hint: false,
          below_moisture_protection_hours: 1.5,
        }),
      }),
    );
    const dinOff = await mountCard<MeltemHouseControlCard>({
      tag: "mv-browser-house-card",
      width: 960,
      height: 900,
      dark: false,
      config: { show_header: true },
      hass: offDinHass,
      waitForSelector: "button.hc-din-trigger",
    });
    requireEl<HTMLButtonElement>(dinOff.card.shadowRoot, "button.hc-din-trigger").click();
    await dinOff.card.updateComplete;

    for (const sel of [
      ".hc-din-trigger .hc-din-level-badge",
      "dialog.hc-din-dialog .hc-din-level-badge",
    ]) {
      const badge = requireEl(dinOff.card.shadowRoot, sel);
      expect(badge.classList.contains("is-muted"), `${sel} muted`).toBe(true);
      expect(badge.classList.contains("tone-neutral"), `${sel} neutral`).toBe(true);
      expect(badge.classList.contains("is-warn"), `${sel} not warn`).toBe(false);
      expect(badge.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:fan-off");
      expect(badge.textContent).toContain("Lüftung aus");
      const badgeBg = resolvedBg(badge, dinOff.cardBg);
      expect(
        contrastRatio(resolvedFg(badge, badgeBg), badgeBg),
        `${sel} calm off text contrast`,
      ).toBeGreaterThanOrEqual(4.5);
    }

    // All Off >= 6h with under_ventilation_hint -> amber warning on trigger and dialog.
    pushOffDin(
      makeBrowserHousePayload({
        total_supply_air_flow: 0,
        total_extract_air_flow: 0,
        total_airflow_balance: 0,
        units: allOffUnits,
        ventilation_concept: makeVentilationConcept({
          level_reached: "below_moisture_protection",
          current_airflow_m3h: 0,
          nominal_coverage_pct: 0,
          moisture_protection_coverage_pct: 0,
          under_ventilation_hint: true,
          below_moisture_protection_hours: 6.5,
        }),
      }),
    );
    await dinOff.card.updateComplete;
    for (const sel of [
      ".hc-din-trigger .hc-din-level-badge",
      "dialog.hc-din-dialog .hc-din-level-badge",
    ]) {
      const badge = requireEl(dinOff.card.shadowRoot, sel);
      expect(badge.classList.contains("is-warn"), `${sel} >=6h warn`).toBe(true);
      expect(badge.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:water-alert-outline");
      expect(badge.textContent).toContain("Unter Feuchteschutz");
    }

    // Running low flow (< FL) -> amber warning even when under_ventilation_hint is false.
    pushOffDin(
      makeBrowserHousePayload({
        total_supply_air_flow: 30,
        total_extract_air_flow: 30,
        total_airflow_balance: 0,
        units: runningLowUnits,
        ventilation_concept: makeVentilationConcept({
          level_reached: "below_moisture_protection",
          current_airflow_m3h: 30,
          nominal_coverage_pct: 25,
          moisture_protection_coverage_pct: 83,
          under_ventilation_hint: false,
          below_moisture_protection_hours: 0.5,
        }),
      }),
    );
    await dinOff.card.updateComplete;
    for (const sel of [
      ".hc-din-trigger .hc-din-level-badge",
      "dialog.hc-din-dialog .hc-din-level-badge",
    ]) {
      const badge = requireEl(dinOff.card.shadowRoot, sel);
      expect(badge.classList.contains("is-warn"), `${sel} low flow warn`).toBe(true);
      expect(badge.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:water-alert-outline");
      expect(badge.textContent).toContain("Unter Feuchteschutz");
    }
    dinOff.cleanup();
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
