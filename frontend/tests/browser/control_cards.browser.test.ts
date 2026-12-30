import { describe, expect, it, vi } from "vitest";
import { commands, page, userEvent } from "vitest/browser";

import type { MeltemCrossVentilationCard } from "../../src/cards/cross_vent/cross-vent-card.ts";
import type { MeltemHouseControlCard } from "../../src/cards/house/house-card.ts";
import type { MeltemRoomCard } from "../../src/cards/room/room-card.ts";
import type { MeltemSystemHealthCard } from "../../src/cards/system_health/system-health-card.ts";
import type { MeltemTooltip } from "../../src/components/tooltip.ts";
import type { RoomOverviewPayload } from "../../src/generated/ws_types.ts";
import {
  makeActiveCrossVentilation,
  makeAlertItem,
  makeVentilationConcept,
} from "../helpers/fixtures.ts";
import { makeSubHass } from "../helpers/hass.ts";
import {
  applyHaTheme,
  assertNoOverflow,
  compositeOver,
  contrastRatio,
  makeBrowserCrossVentPayload,
  makeBrowserHass,
  makeBrowserHealthPayload,
  makeBrowserHousePayload,
  makeBrowserRoomPayload,
  mountCard,
  parseRgba,
  type RgbColor,
  setupBrowserSuite,
} from "./browser_helpers.ts";

setupBrowserSuite();

function requireEl<T extends Element = HTMLElement>(
  root: ParentNode | null | undefined,
  selector: string,
): T {
  if (!root) {
    throw new Error(`Expected query root to exist for "${selector}"`);
  }
  const el = root.querySelector<T>(selector);
  if (!el) {
    throw new Error(`Expected element matching "${selector}"`);
  }
  return el;
}

function rectOf(root: ParentNode | null | undefined, selector: string): DOMRect {
  return requireEl(root, selector).getBoundingClientRect();
}

function expectTouchTarget(target: Element | DOMRect, minPx = 24, label?: string): void {
  const rect = target instanceof Element ? target.getBoundingClientRect() : target;
  expect(rect.height, label ? `${label} height` : undefined).toBeGreaterThanOrEqual(minPx);
  expect(rect.width, label ? `${label} width` : undefined).toBeGreaterThanOrEqual(minPx);
}

function resolvedBg(el: Element, parentBg: RgbColor): RgbColor {
  return compositeOver(parseRgba(getComputedStyle(el).backgroundColor), parentBg);
}

function resolvedFg(el: Element, bg: RgbColor): RgbColor {
  return compositeOver(parseRgba(getComputedStyle(el).color), bg);
}

async function withHover<T>(el: HTMLElement, fn: () => T | Promise<T>, label?: string): Promise<T> {
  el.style.transition = "none";
  expect(el.matches(":hover"), label ? `${label} should not start hovered` : undefined).toBe(false);
  await userEvent.hover(el);
  try {
    expect(el.matches(":hover"), label ? `${label} should match :hover` : undefined).toBe(true);
    return await fn();
  } finally {
    await userEvent.unhover(el);
  }
}

async function assertHoverPreservesStyles(
  el: HTMLElement,
  label: string,
  opts: { checkBorder?: boolean } = {},
): Promise<void> {
  const checkBorder = opts.checkBorder ?? true;
  el.style.transition = "none";
  const bgBefore = getComputedStyle(el).backgroundColor;
  const borderBefore = checkBorder ? getComputedStyle(el).borderColor : null;
  await withHover(
    el,
    () => {
      expect(getComputedStyle(el).backgroundColor, `${label} hover background`).toBe(bgBefore);
      if (borderBefore !== null) {
        expect(getComputedStyle(el).borderColor, `${label} hover border`).toBe(borderBefore);
      }
    },
    label,
  );
}

async function withRemovedCssVar<T>(name: string, fn: () => T | Promise<T>): Promise<T> {
  const rootStyle = document.documentElement.style;
  const prevValue = rootStyle.getPropertyValue(name);
  const prevPriority = rootStyle.getPropertyPriority(name);
  rootStyle.removeProperty(name);
  try {
    return await fn();
  } finally {
    if (prevValue) {
      rootStyle.setProperty(name, prevValue, prevPriority);
    } else {
      rootStyle.removeProperty(name);
    }
  }
}

async function toggleTooltip(
  root: ParentNode | null | undefined,
  selector: string,
  expectedOpen: boolean,
  label: string,
): Promise<HTMLElement> {
  const tip = requireEl<MeltemTooltip>(root, selector);
  requireEl<HTMLButtonElement>(tip.shadowRoot, "button.mv-tip-btn").click();
  await tip.updateComplete;
  const bubble = requireEl<HTMLElement>(tip.shadowRoot, '[role="tooltip"]');
  expect(bubble.classList.contains("is-open"), `${label} open state`).toBe(expectedOpen);
  return bubble;
}

describe("Meltem control cards in real Chromium", () => {
  it("meltem-room-card renders full, compact, split, unavailable, RTL, tooltip, and 0px CLS cleanly across viewports", async () => {
    const baseRoom = makeBrowserRoomPayload();
    const scenarios: Array<{
      width: number;
      dark: boolean;
      rtl?: boolean;
      layout: "full" | "compact";
      kpiMode?: "all" | "overview";
      payload: RoomOverviewPayload;
    }> = [
      { width: 360, dark: false, layout: "full", payload: baseRoom },
      { width: 360, dark: true, layout: "full", payload: baseRoom },
      { width: 360, dark: false, rtl: true, layout: "full", payload: baseRoom },
      {
        width: 360,
        dark: false,
        layout: "compact",
        payload: makeBrowserRoomPayload({
          name: "Schlafzimmer Obergeschoss",
          profile_label: "M-WRG-II (O/VOC-AUL)",
          airflow_linked: false,
          supply_level: 97,
          extract_level: 45,
          max_airflow: 97,
          days_until_filter_change: 22,
        }),
      },
      {
        width: 360,
        dark: false,
        layout: "compact",
        kpiMode: "overview",
        payload: makeBrowserRoomPayload({ days_until_filter_change: 22 }),
      },
      {
        width: 360,
        dark: false,
        layout: "full",
        payload: makeBrowserRoomPayload({
          available: false,
          operation_mode: "manual",
          level_source: "measured",
        }),
      },
      {
        width: 560,
        dark: false,
        layout: "full",
        payload: makeBrowserRoomPayload({
          airflow_linked: false,
          supply_level: 65,
          extract_level: 35,
          level_source: "measured",
        }),
      },
      {
        width: 560,
        dark: false,
        rtl: true,
        layout: "full",
        payload: makeBrowserRoomPayload({
          airflow_linked: false,
          supply_level: 65,
          extract_level: 35,
          level_source: "measured",
        }),
      },
      { width: 1280, dark: false, layout: "full", payload: baseRoom },
    ];

    let coupledGroupHeight: number | null = null;

    for (const sc of scenarios) {
      const scLabel = `room@${sc.width}:${sc.layout}${sc.rtl ? ":rtl" : ""}${sc.dark ? ":dark" : ""}`;
      const { card, haCard, cleanup } = await mountCard<MeltemRoomCard>({
        tag: "mv-browser-room-card",
        width: sc.width,
        height: 900,
        dark: sc.dark,
        rtl: sc.rtl,
        config: {
          unit: "slave_2",
          layout: sc.layout,
          ...(sc.kpiMode ? { kpi_mode: sc.kpiMode } : {}),
          navigation_path: "room-slave-2",
        },
        hass: makeBrowserHass(sc.payload),
        waitForSelector: ".mv-room-name",
      });

      assertNoOverflow(haCard, scLabel);

      // Unified dual sliders in BOTH coupled and split modes: identical X bounds in LTR & RTL,
      // >= 24px touch height, exact height parity between coupled (.is-linked) and split (.is-split),
      // and a clickable role="switch" coupling bracket directly left of the sliders (no hero pill).
      expect(card.shadowRoot?.querySelector(".mv-link-toggle")).toBeNull();
      expect(card.shadowRoot?.querySelector(".mv-hero-end mv-tooltip")).toBeNull();
      const linkBtn = requireEl<HTMLButtonElement>(
        card.shadowRoot,
        '.mv-slider-group .mv-coupling-bracket[role="switch"]',
      );
      const expectedSplit =
        !sc.payload.airflow_linked && sc.payload.supply_level !== sc.payload.extract_level;
      expect(linkBtn.getAttribute("aria-checked"), `${scLabel} link switch state`).toBe(
        expectedSplit ? "false" : "true",
      );
      expect(linkBtn.getAttribute("title"), `${scLabel} link switch title`).toContain(
        expectedSplit ? "Getrennt" : "Gekoppelt",
      );
      expectTouchTarget(linkBtn, 24, `${scLabel} link switch`);

      if (sc.rtl) {
        expect(
          getComputedStyle(requireEl(card.shadowRoot, ".mv-room-title-chevron")).transform,
          `${scLabel} RTL title chevron`,
        ).toBe("matrix(-1, 0, 0, 1, 0, 0)");
        expect(
          getComputedStyle(requireEl(card.shadowRoot, ".mv-coupling-bracket-svg")).transform,
          `${scLabel} RTL coupling bracket SVG`,
        ).toBe("matrix(-1, 0, 0, 1, 0, 0)");
        expect(
          getComputedStyle(requireEl(card.shadowRoot, ".mv-split-slider-label.is-supply ha-icon"))
            .transform,
          `${scLabel} RTL supply slider icon`,
        ).toBe("matrix(-1, 0, 0, 1, 0, 0)");
        expect(
          getComputedStyle(requireEl(card.shadowRoot, ".mv-split-slider-label.is-extract ha-icon"))
            .transform,
          `${scLabel} RTL extract slider icon`,
        ).toBe("matrix(-1, 0, 0, 1, 0, 0)");
      }

      const dualSliders = Array.from(
        card.shadowRoot?.querySelectorAll<HTMLElement>(".mv-split-slider") ?? [],
      );
      expect(dualSliders, `${scLabel} dual sliders`).toHaveLength(2);
      const supplyRect = dualSliders[0].getBoundingClientRect();
      const extractRect = dualSliders[1].getBoundingClientRect();
      expect(Math.abs(supplyRect.left - extractRect.left)).toBeLessThanOrEqual(1);
      expect(Math.abs(supplyRect.right - extractRect.right)).toBeLessThanOrEqual(1);
      expect(supplyRect.height).toBeGreaterThanOrEqual(24);
      expect(extractRect.height).toBeGreaterThanOrEqual(24);

      if (!sc.payload.airflow_linked && sc.payload.available) {
        const splitGroup = rectOf(card.shadowRoot, ".mv-slider-group.is-split");
        expect(coupledGroupHeight, `${scLabel} coupled baseline height`).not.toBeNull();
        expect(Math.abs(splitGroup.height - (coupledGroupHeight ?? 0))).toBeLessThanOrEqual(1);
        if (sc.layout === "compact") {
          expect(card.shadowRoot?.querySelector(".mv-card-footer")).toBeNull();
          const dehumWrap = requireEl(card.shadowRoot, ".mv-dehum-wrap");
          const dehumBtn = requireEl(dehumWrap, "button.mv-chip-main");
          const dehumTip = requireEl(
            requireEl<MeltemTooltip>(dehumWrap, "mv-tooltip").shadowRoot,
            "button.mv-tip-btn",
          );
          const wrapRect = dehumWrap.getBoundingClientRect();
          const btnRect = dehumBtn.getBoundingClientRect();
          const tipRect = dehumTip.getBoundingClientRect();
          // Non-overlapping sibling controls cleanly enclosed inside the same pill.
          expect(tipRect.left).toBeGreaterThanOrEqual(btnRect.right - 0.5);
          expect(tipRect.right).toBeLessThanOrEqual(wrapRect.right + 0.5);
        }
      } else {
        expect(card.shadowRoot?.querySelector(".mv-slider-group.is-linked")).not.toBeNull();
        if (
          sc.layout === "full" &&
          !sc.rtl &&
          sc.payload.available &&
          coupledGroupHeight === null
        ) {
          coupledGroupHeight = rectOf(card.shadowRoot, ".mv-slider-group").height;
        }
      }

      // Slider preview in sensor-controlled mode causes 0px vertical CLS.
      if (sc.width === 360 && !sc.dark && !sc.rtl && sc.payload.available && !sc.kpiMode) {
        const slider = requireEl(card.shadowRoot, "mv-airflow-slider");
        const toolbar = requireEl(card.shadowRoot, ".mv-room-toolbar");
        const readout = requireEl(card.shadowRoot, ".mv-hero-readout");
        const sliderTopBefore = slider.getBoundingClientRect().top;
        const toolbarTopBefore = toolbar.getBoundingClientRect().top;
        slider.dispatchEvent(new CustomEvent("airflow-preview", { detail: { value: 65 } }));
        await card.updateComplete;
        expect(readout.textContent).toContain("65");
        expect(Math.abs(slider.getBoundingClientRect().top - sliderTopBefore)).toBeLessThanOrEqual(
          1,
        );
        expect(
          Math.abs(toolbar.getBoundingClientRect().top - toolbarTopBefore),
        ).toBeLessThanOrEqual(1);
        slider.dispatchEvent(new CustomEvent("airflow-cancel"));
        await card.updateComplete;
        expect(readout.textContent).not.toContain("65");
        expect(Math.abs(slider.getBoundingClientRect().top - sliderTopBefore)).toBeLessThanOrEqual(
          1,
        );
        expect(
          Math.abs(toolbar.getBoundingClientRect().top - toolbarTopBefore),
        ).toBeLessThanOrEqual(1);
      }

      if (sc.width === 360 && !sc.dark && !sc.rtl && sc.layout === "full" && sc.payload.available) {
        const sliderGroup = requireEl(card.shadowRoot, ".mv-slider-group");
        // Navigation merged into clickable <h2> room title link + chevron (no separate .mv-nav-btn).
        expect(card.shadowRoot?.querySelector(".mv-nav-btn")).toBeNull();
        expectTouchTarget(rectOf(card.shadowRoot, "h2 .mv-room-title-link"), 24, "room title link");
        requireEl(card.shadowRoot, "h2 .mv-room-title-link .mv-room-title-chevron");
        const alertRowBtn = requireEl<HTMLButtonElement>(card.shadowRoot, "button.mv-alert-row");
        expect(getComputedStyle(alertRowBtn).textAlign).toBe("start");
        expect(alertRowBtn.getBoundingClientRect().width).toBeGreaterThanOrEqual(
          sliderGroup.getBoundingClientRect().width - 1,
        );

        // Open inline <mv-tooltip> at 360px -> bubble opens cleanly with zero horizontal overflow.
        await toggleTooltip(card.shadowRoot, "mv-tooltip", true, "room@360 open tooltip");
        assertNoOverflow(haCard, "room@360 open tooltip");
        await toggleTooltip(card.shadowRoot, "mv-tooltip", false, "room@360 close tooltip");

        // Clickable metric items meet >= 28px touch target height and align flush-left with the slider group.
        const firstMetricIcon = requireEl(
          card.shadowRoot,
          ".mv-metrics-grid .mv-metric-item ha-icon",
        );
        expect(
          Math.abs(
            firstMetricIcon.getBoundingClientRect().left - sliderGroup.getBoundingClientRect().left,
          ),
        ).toBeLessThanOrEqual(2);
        const metricBtns = Array.from(
          card.shadowRoot?.querySelectorAll<HTMLElement>("button.mv-metric-item") ?? [],
        );
        expect(metricBtns.length, `${scLabel} clickable metrics`).toBeGreaterThan(0);
        for (const btn of metricBtns) {
          expect(btn.getBoundingClientRect().height).toBeGreaterThanOrEqual(28);
        }
      }

      cleanup();
    }
    expect(coupledGroupHeight).not.toBeNull();

    // Split layout without navigation_path omits .mv-hero-end when show_header=true, aligns the clickable
    // coupling bracket flush-left with .mv-slider-group, and falls back to button title; show_header=false
    // keeps the power button right-aligned in .mv-hero-end.
    const mobSplit = await mountCard<MeltemRoomCard>({
      tag: "mv-browser-room-card",
      width: 360,
      config: { unit: "slave_2", layout: "full", show_header: true },
      hass: makeBrowserHass(
        makeBrowserRoomPayload({
          airflow_linked: false,
          supply_level: 70,
          extract_level: 30,
          supply_measured: 70,
          extract_measured: 30,
        }),
      ),
      waitForSelector: ".mv-coupling-bracket.is-split",
    });
    expect(mobSplit.card.shadowRoot?.querySelector(".mv-hero-end")).toBeNull();
    expectTouchTarget(
      rectOf(mobSplit.card.shadowRoot, "h2 .mv-room-title-btn"),
      24,
      "room title button fallback",
    );
    const mobSliderGroupRect = rectOf(mobSplit.card.shadowRoot, ".mv-slider-group");
    const mobBracketRect = rectOf(mobSplit.card.shadowRoot, ".mv-coupling-bracket.is-split");
    expect(Math.abs(mobBracketRect.left - mobSliderGroupRect.left)).toBeLessThanOrEqual(1);
    mobSplit.cleanup();

    const noHeaderSplit = await mountCard<MeltemRoomCard>({
      tag: "mv-browser-room-card",
      width: 360,
      config: { unit: "slave_2", layout: "full", show_header: false },
      hass: makeBrowserHass(
        makeBrowserRoomPayload({
          airflow_linked: false,
          supply_level: 70,
          extract_level: 30,
          supply_measured: 70,
          extract_measured: 30,
        }),
      ),
      waitForSelector: ".mv-hero-end .mv-power-btn",
    });
    const heroRowRect = rectOf(noHeaderSplit.card.shadowRoot, ".mv-hero-row");
    const heroEndRect = rectOf(noHeaderSplit.card.shadowRoot, ".mv-hero-end");
    expect(Math.abs(heroEndRect.right - heroRowRect.right)).toBeLessThanOrEqual(2);
    noHeaderSplit.cleanup();

    // Transient write status (including .mv-confirm-enter) + coupled/split + mode transitions produce 0px vertical CLS at 360px.
    const { hass: clsHass, push: pushRoom } = makeSubHass(
      makeBrowserRoomPayload({
        name: "Wohn-/Esszimmer",
        write_status: null,
        write_status_at: "2026-12-22T20:00:00Z",
        operation_mode: "manual",
        preset_mode: "medium",
        airflow_linked: true,
        alerts: [],
      }),
      { callService: async () => ({}) },
    );
    const cls = await mountCard<MeltemRoomCard>({
      tag: "mv-browser-room-card",
      width: 360,
      height: 900,
      config: { unit: "slave_2", layout: "compact", navigation_path: "room-slave-2" },
      hass: clsHass,
      waitForSelector: ".mv-room-toolbar",
    });
    const toolbarEl = requireEl(cls.card.shadowRoot, ".mv-room-toolbar");
    const baselineTop = toolbarEl.getBoundingClientRect().top;
    // Trigger an action so subsequent confirmed readback enters with .mv-confirm-enter at 0px vertical CLS.
    const presetBtns = Array.from(
      cls.card.shadowRoot?.querySelectorAll<HTMLButtonElement>(
        ".mv-controls-row .mv-preset-btn:not(.mv-intensive-btn)",
      ) ?? [],
    );
    expect(presetBtns.length).toBeGreaterThanOrEqual(3);
    presetBtns[2].click();
    await vi.waitFor(() => {
      expect(presetBtns[2].disabled).toBe(false);
    });
    pushRoom(
      makeBrowserRoomPayload({
        name: "Wohn-/Esszimmer",
        write_status: "pending",
        write_status_at: "2026-12-22T20:00:01Z",
        operation_mode: "manual",
        airflow_linked: true,
        alerts: [],
      }),
    );
    await cls.card.updateComplete;
    expect(
      cls.card.shadowRoot?.querySelector(".mv-hero-write-chip.mv-pending-pulse"),
    ).not.toBeNull();
    expect(
      Math.abs(toolbarEl.getBoundingClientRect().top - baselineTop),
      "compact pending write CLS",
    ).toBeLessThanOrEqual(1);
    pushRoom(
      makeBrowserRoomPayload({
        name: "Wohn-/Esszimmer",
        write_status: "confirmed",
        write_status_at: "2026-12-22T20:00:02Z",
        operation_mode: "manual",
        airflow_linked: true,
        alerts: [],
      }),
    );
    await cls.card.updateComplete;
    const confirmedChip = requireEl(cls.card.shadowRoot, ".mv-hero-write-chip.mv-confirm-enter");
    expect(getComputedStyle(confirmedChip).animationName).toBe("mv-confirm-in");
    expect(confirmedChip.getAnimations().length).toBeGreaterThan(0);
    for (const anim of confirmedChip.getAnimations()) {
      anim.finish();
    }
    expect(getComputedStyle(confirmedChip).transform).toBe("none");
    expect(
      Math.abs(toolbarEl.getBoundingClientRect().top - baselineTop),
      "compact confirmed write CLS",
    ).toBeLessThanOrEqual(1);
    assertNoOverflow(cls.haCard, "room-cls-confirm@360");
    pushRoom(
      makeBrowserRoomPayload({
        name: "Wohn-/Esszimmer",
        write_status: null,
        operation_mode: "humidity_control",
        airflow_linked: false,
        supply_level: 60,
        extract_level: 40,
        supply_measured: 60,
        extract_measured: 40,
        alerts: [],
      }),
    );
    await cls.card.updateComplete;
    expect(cls.card.shadowRoot?.querySelector(".mv-slider-group.is-split")).not.toBeNull();
    expect(Math.abs(toolbarEl.getBoundingClientRect().top - baselineTop)).toBeLessThanOrEqual(1);
    assertNoOverflow(cls.haCard, "room-cls@360");
    pushRoom(
      makeBrowserRoomPayload({
        name: "Wohn-/Esszimmer",
        write_status: null,
        operation_mode: "manual",
        airflow_linked: true,
        supply_level: 40,
        extract_level: 40,
        supply_measured: 40,
        extract_measured: 40,
        alerts: [],
      }),
    );
    await cls.card.updateComplete;
    expect(cls.card.shadowRoot?.querySelector(".mv-slider-group.is-split")).toBeNull();
    expect(Math.abs(toolbarEl.getBoundingClientRect().top - baselineTop)).toBeLessThanOrEqual(1);
    cls.cleanup();

    // Verify split hero alignment, removed per-slider value columns, .mv-measured-note, and slider aria-valuetext.
    const divergence = await mountCard<MeltemRoomCard>({
      tag: "mv-browser-room-card",
      width: 520,
      height: 500,
      dark: true,
      config: { unit: "slave_2", layout: "compact", navigation_path: "room-slave-2" },
      hass: makeBrowserHass(
        makeBrowserRoomPayload({
          name: "Wohnzimmer",
          airflow_linked: false,
          supply_level: 45,
          extract_level: 50,
          supply_measured: 50,
          extract_measured: 50,
          write_status: null,
          alerts: [],
        }),
      ),
      waitForSelector: ".mv-measured-note",
    });
    const divHeroRect = rectOf(divergence.card.shadowRoot, ".mv-hero-row");
    const divReadoutRect = rectOf(divergence.card.shadowRoot, ".mv-hero-readout");
    const balanceChipEl = requireEl(divergence.card.shadowRoot, ".mv-balance-chip");
    const balanceChipRect = balanceChipEl.getBoundingClientRect();
    expect(balanceChipRect.top).toBeGreaterThanOrEqual(divHeroRect.top - 1);
    expect(balanceChipRect.bottom).toBeLessThanOrEqual(divHeroRect.bottom + 1);
    expect(balanceChipRect.left).toBeGreaterThanOrEqual(divReadoutRect.right - 0.5);
    expect(divergence.card.shadowRoot?.querySelector(".mv-hero-actual")).toBeNull();
    expect(divergence.card.shadowRoot?.querySelector(".mv-split-slider-val")).toBeNull();
    expect(divergence.card.shadowRoot?.querySelector(".mv-slider-measured-val")).toBeNull();

    const measuredNote = requireEl(divergence.card.shadowRoot, ".mv-measured-note");
    expect(measuredNote.textContent).toContain("50/50");
    expect(Number.parseFloat(getComputedStyle(measuredNote).fontSize)).toBeGreaterThanOrEqual(12);
    requireEl(measuredNote, "mv-tooltip");

    const divSliders = Array.from(
      divergence.card.shadowRoot?.querySelectorAll<HTMLElement>(".mv-split-slider") ?? [],
    );
    expect(divSliders).toHaveLength(2);
    const supplyRange = requireEl<HTMLInputElement>(
      divSliders[0].shadowRoot,
      "input.mv-range-input",
    );
    const extractRange = requireEl<HTMLInputElement>(
      divSliders[1].shadowRoot,
      "input.mv-range-input",
    );
    expect(supplyRange.getAttribute("aria-valuetext")).toContain("45");
    expect(supplyRange.getAttribute("aria-valuetext")).toContain("Gemessen 50");
    expect(divSliders[0].shadowRoot?.querySelector(".mv-measured-marker")).not.toBeNull();
    expect(extractRange.getAttribute("aria-valuetext")).not.toContain("Gemessen");
    expect(divSliders[1].shadowRoot?.querySelector(".mv-measured-marker")).toBeNull();
    assertNoOverflow(divergence.haCard, "room-card measured divergence@520");
    divergence.cleanup();

    // WCAG 2.1 AA contrast & semantic hover preservation on tonal active controls and metric pills.
    for (const dark of [false, true] as const) {
      const mode = dark ? "Dark" : "Light";
      const styled = await mountCard<MeltemRoomCard>({
        tag: "mv-browser-room-card",
        width: 560,
        height: 900,
        dark,
        config: { unit: "slave_2", layout: "full", show_header: true },
        hass: makeBrowserHass(
          makeBrowserRoomPayload({
            operation_mode: "co2_control",
            intensive_active: true,
            co2_extract_air: 1050,
            alerts: [],
          }),
        ),
        waitForSelector: ".mv-intensive-btn.is-active",
      });

      // Bottom sensor row was replaced by the header mode dropdown.
      expect(styled.card.shadowRoot?.querySelector(".mv-sensor-segmented")).toBeNull();
      const modeTrigger = requireEl<HTMLButtonElement>(
        styled.card.shadowRoot,
        ".mv-room-header-end .mv-mode-trigger",
      );
      const modeTriggerBg = resolvedBg(modeTrigger, styled.cardBg);
      expect(
        contrastRatio(resolvedFg(requireEl(modeTrigger, "ha-icon"), modeTriggerBg), modeTriggerBg),
        `${mode} active mode trigger icon`,
      ).toBeGreaterThanOrEqual(3.0);
      expect(
        contrastRatio(
          resolvedFg(requireEl(modeTrigger, ".mv-chip-truncate"), modeTriggerBg),
          modeTriggerBg,
        ),
        `${mode} active mode trigger label`,
      ).toBeGreaterThanOrEqual(4.5);

      modeTrigger.click();
      await styled.card.updateComplete;
      const checkedModeItem = requireEl(
        styled.card.shadowRoot,
        '.mv-mode-menu .mv-menu-item[aria-checked="true"]',
      );
      const checkedItemBg = resolvedBg(checkedModeItem, styled.cardBg);
      expect(
        contrastRatio(
          resolvedFg(requireEl(checkedModeItem, "ha-icon"), checkedItemBg),
          checkedItemBg,
        ),
        `${mode} checked mode menu icon`,
      ).toBeGreaterThanOrEqual(3.0);
      expect(
        contrastRatio(resolvedFg(checkedModeItem, checkedItemBg), checkedItemBg),
        `${mode} checked mode menu text`,
      ).toBeGreaterThanOrEqual(4.5);
      modeTrigger.click();
      await styled.card.updateComplete;

      const linkNode = requireEl(
        styled.card.shadowRoot,
        ".mv-coupling-bracket.is-linked .mv-coupling-bracket-node",
      );
      const linkActiveBg = resolvedBg(linkNode, styled.cardBg);
      expect(
        contrastRatio(resolvedFg(requireEl(linkNode, "ha-icon"), linkActiveBg), linkActiveBg),
        `${mode} active coupling bracket icon`,
      ).toBeGreaterThanOrEqual(3.0);

      const intensiveBtn = requireEl(styled.card.shadowRoot, ".mv-intensive-btn.is-active");
      const intensiveBg = resolvedBg(intensiveBtn, styled.cardBg);
      expect(
        contrastRatio(resolvedFg(requireEl(intensiveBtn, "ha-icon"), intensiveBg), intensiveBg),
        `${mode} active intensive icon`,
      ).toBeGreaterThanOrEqual(3.0);
      expect(
        contrastRatio(resolvedFg(intensiveBtn, intensiveBg), intensiveBg),
        `${mode} active intensive text`,
      ).toBeGreaterThanOrEqual(4.5);

      const warnMetric = requireEl<HTMLButtonElement>(
        styled.card.shadowRoot,
        "button.mv-metric-item.is-warn",
      );
      const warnMetricBg = resolvedBg(warnMetric, styled.cardBg);
      expect(
        contrastRatio(
          resolvedFg(requireEl(warnMetric, ".mv-kpi-chip-label"), warnMetricBg),
          warnMetricBg,
        ),
        `${mode} warn metric label`,
      ).toBeGreaterThanOrEqual(4.5);

      if (!dark) {
        await assertHoverPreservesStyles(warnMetric, "Light warn metric", { checkBorder: false });
      }

      styled.cleanup();
    }
  });

  it("meltem-room-card keeps hero readout steady within 0.5px across transient chips and supports header mode dropdown and labeled coupling switch", async () => {
    const baseEntities = makeBrowserRoomPayload().entities;
    const entitiesWithBalance = {
      ...baseEntities,
      airflow_balance: "sensor.living_balance",
    };

    for (const [width, rtl] of [
      [360, false],
      [360, true],
      [560, false],
    ] as const) {
      const scLabel = `room-hero-steady@${width}${rtl ? ":rtl" : ""}`;
      const callService = vi.fn(async () => ({}));
      const basePayload = makeBrowserRoomPayload({
        name: "Wohn-/Esszimmer",
        write_status: null,
        write_status_at: "2026-12-22T20:00:00Z",
        operation_mode: "manual",
        preset_mode: "medium",
        airflow_linked: true,
        supply_level: 50,
        extract_level: 50,
        supply_measured: 50,
        extract_measured: 50,
        entities: entitiesWithBalance,
        alerts: [],
      });
      const { hass, push } = makeSubHass(basePayload, { callService });
      const { card, haCard, cleanup } = await mountCard<MeltemRoomCard>({
        tag: "mv-browser-room-card",
        width,
        height: 900,
        rtl,
        config: { unit: "slave_2", layout: "full", navigation_path: "room-slave-2" },
        hass,
        waitForSelector: ".mv-hero-readout",
      });

      const readoutEl = requireEl(card.shadowRoot, ".mv-hero-readout");
      const toolbarEl = requireEl(card.shadowRoot, ".mv-room-toolbar");
      const baseRect = readoutEl.getBoundingClientRect();
      const baseToolbarTop = toolbarEl.getBoundingClientRect().top;

      const assertReadoutSteady = (
        anchorRect: DOMRect,
        step: string,
        checkFullBox = true,
      ): void => {
        const cur = readoutEl.getBoundingClientRect();
        expect(Math.abs(cur.top - anchorRect.top), `${scLabel} ${step} top`).toBeLessThanOrEqual(
          0.5,
        );
        expect(
          Math.abs(cur.bottom - anchorRect.bottom),
          `${scLabel} ${step} bottom`,
        ).toBeLessThanOrEqual(0.5);
        expect(
          Math.abs(cur.height - anchorRect.height),
          `${scLabel} ${step} height`,
        ).toBeLessThanOrEqual(0.5);
        if (rtl) {
          expect(
            Math.abs(cur.right - anchorRect.right),
            `${scLabel} ${step} inline-start (right)`,
          ).toBeLessThanOrEqual(0.5);
        } else {
          expect(
            Math.abs(cur.left - anchorRect.left),
            `${scLabel} ${step} inline-start (left)`,
          ).toBeLessThanOrEqual(0.5);
        }
        if (checkFullBox) {
          expect(
            Math.abs(cur.left - anchorRect.left),
            `${scLabel} ${step} left`,
          ).toBeLessThanOrEqual(0.5);
          expect(
            Math.abs(cur.right - anchorRect.right),
            `${scLabel} ${step} right`,
          ).toBeLessThanOrEqual(0.5);
          expect(
            Math.abs(cur.width - anchorRect.width),
            `${scLabel} ${step} width`,
          ).toBeLessThanOrEqual(0.5);
        }
        expect(
          Math.abs(toolbarEl.getBoundingClientRect().top - baseToolbarTop),
          `${scLabel} ${step} toolbar top`,
        ).toBeLessThanOrEqual(0.5);
        assertNoOverflow(haCard, `${scLabel} ${step}`);
      };

      // 1. Trigger a preset write so pending & confirmed chips enter and clear cleanly with <= 0.5px jump.
      const presetBtns = Array.from(
        card.shadowRoot?.querySelectorAll<HTMLButtonElement>(
          ".mv-controls-row .mv-preset-btn:not(.mv-intensive-btn)",
        ) ?? [],
      );
      expect(presetBtns).toHaveLength(3);
      presetBtns[2].click();
      await vi.waitFor(() => {
        expect(presetBtns[2].disabled).toBe(false);
      });

      push({
        ...basePayload,
        write_status: "pending",
        write_status_at: "2026-12-22T20:00:01Z",
      });
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(".mv-hero-write-chip.mv-pending-pulse")).not.toBeNull();
      assertReadoutSteady(baseRect, "coupled pending chip");

      push({
        ...basePayload,
        write_status: "confirmed",
        write_status_at: "2026-12-22T20:00:02Z",
      });
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(".mv-hero-write-chip.mv-confirm-enter")).not.toBeNull();
      assertReadoutSteady(baseRect, "coupled confirmed chip");

      push({
        ...basePayload,
        write_status: null,
        write_status_at: "2026-12-22T20:00:03Z",
      });
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(".mv-hero-write-chip")).toBeNull();
      assertReadoutSteady(baseRect, "coupled chip cleared");

      // 2. Toggle clickable coupling bracket (role="switch") and check split balance/write chip swaps.
      const linkSwitch = requireEl<HTMLButtonElement>(
        card.shadowRoot,
        '.mv-coupling-bracket[role="switch"]',
      );
      expect(linkSwitch.getAttribute("aria-checked")).toBe("true");
      expect(linkSwitch.getAttribute("title")).toContain("Gekoppelt");
      linkSwitch.click();
      await card.updateComplete;
      expect(linkSwitch.getAttribute("aria-checked")).toBe("false");
      expect(linkSwitch.getAttribute("title")).toContain("Getrennt");
      expect(callService).toHaveBeenCalledWith("switch", "turn_off", {
        entity_id: "switch.living_link",
      });

      push({
        ...basePayload,
        airflow_linked: false,
        supply_level: 65,
        extract_level: 35,
        supply_measured: 65,
        extract_measured: 35,
        write_status: null,
        write_status_at: "2026-12-22T20:00:04Z",
      });
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(".mv-balance-chip")).not.toBeNull();
      assertReadoutSteady(baseRect, "coupled->split inline-start anchor", false);
      const splitBaseRect = readoutEl.getBoundingClientRect();

      push({
        ...basePayload,
        airflow_linked: false,
        supply_level: 65,
        extract_level: 35,
        supply_measured: 65,
        extract_measured: 35,
        write_status: "pending",
        write_status_at: "2026-12-22T20:00:05Z",
      });
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(".mv-hero-write-chip")).not.toBeNull();
      expect(card.shadowRoot?.querySelector(".mv-balance-chip")).toBeNull();
      assertReadoutSteady(splitBaseRect, "split balance->pending swap");

      push({
        ...basePayload,
        airflow_linked: false,
        supply_level: 65,
        extract_level: 35,
        supply_measured: 65,
        extract_measured: 35,
        write_status: null,
        write_status_at: "2026-12-22T20:00:06Z",
      });
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(".mv-balance-chip")).not.toBeNull();
      assertReadoutSteady(splitBaseRect, "split pending->balance restore");

      // Re-couple via the switch and verify balance chip removal keeps the readout anchored.
      linkSwitch.click();
      await card.updateComplete;
      expect(linkSwitch.getAttribute("aria-checked")).toBe("true");
      expect(callService).toHaveBeenCalledWith("switch", "turn_on", {
        entity_id: "switch.living_link",
      });
      push({
        ...basePayload,
        airflow_linked: true,
        supply_level: 50,
        extract_level: 50,
        supply_measured: 50,
        extract_measured: 50,
        write_status: null,
        write_status_at: "2026-12-22T20:00:07Z",
      });
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(".mv-balance-chip")).toBeNull();
      assertReadoutSteady(baseRect, "split->coupled restore");

      // 3. Header mode dropdown opens cleanly without overflow and dispatches select.select_option.
      expect(card.shadowRoot?.querySelector(".mv-sensor-segmented")).toBeNull();
      const modeTrigger = requireEl<HTMLButtonElement>(
        card.shadowRoot,
        ".mv-room-header-end .mv-mode-trigger",
      );
      expect(modeTrigger.getAttribute("aria-haspopup")).toBe("menu");
      expect(modeTrigger.getAttribute("aria-expanded")).toBe("false");
      expectTouchTarget(modeTrigger, 24, `${scLabel} mode trigger`);

      modeTrigger.click();
      await card.updateComplete;
      expect(modeTrigger.getAttribute("aria-expanded")).toBe("true");
      const modeMenu = requireEl(card.shadowRoot, '.mv-mode-menu[role="menu"]');
      const modeMenuRect = modeMenu.getBoundingClientRect();
      expect(modeMenuRect.left, `${scLabel} mode menu left in viewport`).toBeGreaterThanOrEqual(0);
      expect(modeMenuRect.right, `${scLabel} mode menu right in viewport`).toBeLessThanOrEqual(
        width + 1,
      );
      assertNoOverflow(haCard, `${scLabel} mode menu open`);

      const modeItems = Array.from(modeMenu.querySelectorAll<HTMLButtonElement>(".mv-menu-item"));
      expect(modeItems).toHaveLength(7);
      expect(modeMenu.querySelectorAll("hr.mv-menu-divider")).toHaveLength(1);
      expect(modeItems[0].getAttribute("aria-checked")).toBe("true");
      modeItems[2].click();
      await vi.waitFor(() => {
        expect(callService).toHaveBeenCalledWith("select", "select_option", {
          entity_id: "select.living_mode",
          option: "co2_control",
        });
      });
      await card.updateComplete;
      expect(modeTrigger.getAttribute("aria-expanded")).toBe("false");

      push({
        ...basePayload,
        operation_mode: "co2_control",
        write_status: null,
        write_status_at: "2026-12-22T20:00:08Z",
      });
      await card.updateComplete;
      expect(modeTrigger.classList.contains("is-info")).toBe(true);
      assertReadoutSteady(baseRect, "after mode switch");

      cleanup();
    }
  });

  it("meltem-room-card tile layout renders compactly across 360px, 2-up widths, Light/Dark, and RTL with 0px overflow and 0px write CLS", async () => {
    const baseRoom = makeBrowserRoomPayload();

    // Measure baseline compact height at 360px to verify relative tile compactness.
    const cmp = await mountCard<MeltemRoomCard>({
      tag: "mv-browser-room-card",
      width: 360,
      height: 900,
      config: {
        unit: "slave_2",
        layout: "compact",
        kpi_mode: "overview",
        navigation_path: "room-slave-2",
      },
      hass: makeBrowserHass(makeBrowserRoomPayload({ write_status: null, alerts: [] })),
      waitForSelector: ".mv-room-toolbar",
    });
    const compactHeight = cmp.haCard.getBoundingClientRect().height;
    cmp.cleanup();

    const scenarios: Array<{
      viewportWidth: number;
      hostWidth: number;
      dark: boolean;
      rtl?: boolean;
      kpiMode?: "overview" | "none";
      payload: RoomOverviewPayload;
    }> = [
      { viewportWidth: 360, hostWidth: 344, dark: false, payload: baseRoom },
      { viewportWidth: 360, hostWidth: 344, dark: true, payload: baseRoom },
      { viewportWidth: 360, hostWidth: 344, dark: false, rtl: true, payload: baseRoom },
      { viewportWidth: 360, hostWidth: 344, dark: false, kpiMode: "none", payload: baseRoom },
      {
        viewportWidth: 360,
        hostWidth: 168,
        dark: false,
        payload: makeBrowserRoomPayload({
          name: "Schlafzimmer Obergeschoss",
          write_status: null,
        }),
      },
      {
        viewportWidth: 1280,
        hostWidth: 248,
        dark: false,
        payload: makeBrowserRoomPayload({
          name: "Schlafzimmer Obergeschoss",
          airflow_linked: false,
          supply_level: 65,
          extract_level: 35,
          write_status: null,
          days_until_filter_change: 18,
        }),
      },
      {
        viewportWidth: 1280,
        hostWidth: 280,
        dark: true,
        payload: makeBrowserRoomPayload({ available: false, write_status: null }),
      },
    ];

    let overviewTileHeight = 0;

    for (const sc of scenarios) {
      const scLabel = `tile@${sc.hostWidth}${sc.rtl ? ":rtl" : ""}${sc.dark ? ":dark" : ""}`;
      const { card, haCard, cleanup } = await mountCard<MeltemRoomCard>({
        tag: "mv-browser-room-card",
        width: sc.viewportWidth,
        hostWidth: sc.hostWidth,
        height: 900,
        dark: sc.dark,
        rtl: sc.rtl,
        config: {
          unit: "slave_2",
          layout: "tile",
          kpi_mode: sc.kpiMode ?? "overview",
          navigation_path: "room-slave-2",
        },
        hass: makeBrowserHass(sc.payload),
        waitForSelector: ".mv-room-card.is-tile",
      });

      assertNoOverflow(haCard, scLabel);

      const tileHeight = haCard.getBoundingClientRect().height;
      if (sc.hostWidth >= 248) {
        expect(tileHeight).toBeLessThan(compactHeight * 0.65);
        if (sc.hostWidth === 344 && !sc.dark && !sc.rtl && sc.kpiMode !== "none") {
          overviewTileHeight = tileHeight;
        }
        if (sc.kpiMode === "none") {
          expect(overviewTileHeight, `${scLabel} overview baseline height`).toBeGreaterThan(0);
          expect(tileHeight).toBeLessThan(overviewTileHeight);
        }
      }

      // WCAG 2.5.8 >= 24x24px touch target floor on interactive tile controls
      expectTouchTarget(rectOf(card.shadowRoot, ".mv-tile-power"), 24, `${scLabel} power`);
      if (sc.payload.available && sc.payload.alerts.length > 0) {
        expectTouchTarget(rectOf(card.shadowRoot, ".mv-tile-alert"), 24, `${scLabel} alert`);
      }
      const kpiBtns = Array.from(
        card.shadowRoot?.querySelectorAll<HTMLElement>("button.mv-tile-kpi-item") ?? [],
      );
      if (sc.payload.available && sc.kpiMode !== "none") {
        expect(kpiBtns.length, `${scLabel} tile KPI buttons`).toBeGreaterThan(0);
      }
      for (const kpiBtn of kpiBtns) {
        expectTouchTarget(kpiBtn, 24, `${scLabel} KPI`);
      }

      // Narrow tile breakpoint (<= 290px) scales .mv-tile-icon ha-icon layout to 18x18px and keeps rotated bounds inside .mv-tile-icon.
      if (sc.hostWidth === 248) {
        const tileIconBox = rectOf(card.shadowRoot, ".mv-tile-icon");
        const iconEl = requireEl<HTMLElement>(card.shadowRoot, ".mv-tile-icon ha-icon");
        expect(iconEl.offsetWidth).toBe(18);
        expect(iconEl.offsetHeight).toBe(18);
        const iconRect = iconEl.getBoundingClientRect();
        expect(iconRect.left).toBeGreaterThanOrEqual(tileIconBox.left - 0.5);
        expect(iconRect.right).toBeLessThanOrEqual(tileIconBox.right + 0.5);
        expect(iconRect.top).toBeGreaterThanOrEqual(tileIconBox.top - 0.5);
        expect(iconRect.bottom).toBeLessThanOrEqual(tileIconBox.bottom + 0.5);
      }

      // RTL mirroring: actions sit on the left side of the main header block
      if (sc.rtl) {
        const mainRect = rectOf(card.shadowRoot, ".mv-tile-main");
        const actionsRect = rectOf(card.shadowRoot, ".mv-tile-actions");
        expect(actionsRect.right).toBeLessThanOrEqual(mainRect.left + 1);
      }

      cleanup();
    }

    // 2-up side-by-side desktop grid parity
    await page.viewport(1280, 900);
    applyHaTheme(false);
    const grid = document.createElement("div");
    grid.style.cssText =
      "display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;width:520px;margin:8px";
    const cards: MeltemRoomCard[] = [];
    for (const name of ["Wohnzimmer", "Schlafzimmer"]) {
      const c = document.createElement("mv-browser-room-card") as MeltemRoomCard;
      c.setConfig({ unit: "slave_2", layout: "tile", kpi_mode: "overview" });
      c.hass = makeBrowserHass(makeBrowserRoomPayload({ name, write_status: null, alerts: [] }));
      grid.appendChild(c);
      cards.push(c);
    }
    document.body.appendChild(grid);
    try {
      for (const c of cards) {
        await vi.waitFor(() => {
          expect(c.shadowRoot?.querySelector(".mv-room-card.is-tile")).not.toBeNull();
        });
        await c.updateComplete;
        assertNoOverflow(requireEl(c.shadowRoot, "ha-card"), "2-up tile");
      }
      const r0 = rectOf(cards[0].shadowRoot, "ha-card");
      const r1 = rectOf(cards[1].shadowRoot, "ha-card");
      expect(Math.abs(r0.top - r1.top)).toBeLessThanOrEqual(1);
      expect(Math.abs(r0.height - r1.height)).toBeLessThanOrEqual(1);
      expect(r0.right).toBeLessThanOrEqual(r1.left);
    } finally {
      grid.remove();
    }

    // Transient write status causes 0px vertical CLS on tile slider.
    const { hass: tileHass, push: pushTile } = makeSubHass(
      makeBrowserRoomPayload({ write_status: null, operation_mode: "manual", alerts: [] }),
    );
    const clsTile = await mountCard<MeltemRoomCard>({
      tag: "mv-browser-room-card",
      width: 360,
      height: 900,
      config: { unit: "slave_2", layout: "tile", kpi_mode: "overview" },
      hass: tileHass,
      waitForSelector: ".mv-tile-slider",
    });
    const tileSliderEl = requireEl(clsTile.card.shadowRoot, ".mv-tile-slider");
    const sliderBaseTop = tileSliderEl.getBoundingClientRect().top;
    pushTile(
      makeBrowserRoomPayload({ write_status: "pending", operation_mode: "manual", alerts: [] }),
    );
    await clsTile.card.updateComplete;
    expect(clsTile.card.shadowRoot?.querySelector(".mv-tile-mode-chip.is-write")).not.toBeNull();
    expect(
      Math.abs(tileSliderEl.getBoundingClientRect().top - sliderBaseTop),
      "tile pending write CLS",
    ).toBeLessThanOrEqual(1);
    pushTile(makeBrowserRoomPayload({ write_status: null, operation_mode: "manual", alerts: [] }));
    await clsTile.card.updateComplete;
    expect(clsTile.card.shadowRoot?.querySelector(".mv-tile-mode-chip.is-write")).toBeNull();
    expect(
      Math.abs(tileSliderEl.getBoundingClientRect().top - sliderBaseTop),
      "tile pending write CLS",
    ).toBeLessThanOrEqual(1);
    clsTile.cleanup();

    // Tile tone-blue / is-info WCAG 2.1 AA contrast & semantic hover border on error badge.
    for (const dark of [false, true] as const) {
      const mode = dark ? "Dark" : "Light";
      const blueTile = await mountCard<MeltemRoomCard>({
        tag: "mv-browser-room-card",
        width: 360,
        height: 400,
        dark,
        config: { unit: "slave_2", layout: "tile", kpi_mode: "none" },
        hass: makeBrowserHass(
          makeBrowserRoomPayload({
            frost_protection_active: true,
            write_status: null,
            alerts: [
              makeAlertItem({
                code: "unit_info",
                severity: "info",
                title: "Hinweis",
                detail: "Info",
                unit_key: "slave_2",
                entity_id: "binary_sensor.living_frost",
              }),
            ],
          }),
        ),
        waitForSelector: ".mv-room-card.is-tile.tone-blue",
      });

      const tileIcon = requireEl(blueTile.card.shadowRoot, ".mv-tile-icon");
      const iconBg = resolvedBg(tileIcon, blueTile.cardBg);
      expect(
        contrastRatio(resolvedFg(tileIcon, iconBg), iconBg),
        `${mode} tile tone-blue icon`,
      ).toBeGreaterThanOrEqual(3.0);

      const infoAlert = requireEl(blueTile.card.shadowRoot, ".mv-tile-alert.is-info");
      const infoBg = resolvedBg(infoAlert, blueTile.cardBg);
      expect(
        contrastRatio(resolvedFg(requireEl(infoAlert, "ha-icon"), infoBg), infoBg),
        `${mode} tile is-info alert icon`,
      ).toBeGreaterThanOrEqual(3.0);
      blueTile.cleanup();
    }

    const errTile = await mountCard<MeltemRoomCard>({
      tag: "mv-browser-room-card",
      width: 360,
      height: 400,
      dark: false,
      config: { unit: "slave_2", layout: "tile", kpi_mode: "none" },
      hass: makeBrowserHass(
        makeBrowserRoomPayload({
          write_status: null,
          alerts: [
            makeAlertItem({
              code: "unit_error",
              severity: "error",
              title: "Gerätefehler",
              detail: "Fehler",
              unit_key: "slave_2",
              entity_id: "binary_sensor.living_error",
            }),
          ],
        }),
      ),
      waitForSelector: "button.mv-tile-alert.is-error",
    });
    const errAlertBtn = requireEl<HTMLButtonElement>(
      errTile.card.shadowRoot,
      "button.mv-tile-alert.is-error",
    );
    const errBgRest = resolvedBg(errAlertBtn, errTile.cardBg);
    await withHover(
      errAlertBtn,
      () => {
        const errBgHover = resolvedBg(errAlertBtn, errTile.cardBg);
        expect(errBgHover).not.toEqual(errBgRest);
        expect(errBgHover[0]).toBeGreaterThan(errBgHover[1] + 20);
        expect(errBgHover[0]).toBeGreaterThan(errBgHover[2] + 20);
        expect(
          contrastRatio(resolvedFg(requireEl(errAlertBtn, "ha-icon"), errBgHover), errBgHover),
          "tile error alert hover icon",
        ).toBeGreaterThanOrEqual(3.0);
      },
      "tile error alert",
    );
    errTile.cleanup();
  });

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
        expect(presetMenu.querySelectorAll(".mv-menu-item")).toHaveLength(4);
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
      if (rtl) {
        expect(posRect.right).toBeLessThanOrEqual(centerX + 1.5);
      } else {
        expect(posRect.left).toBeGreaterThanOrEqual(centerX - 1.5);
      }
      expect(getComputedStyle(posFill).transitionDuration).toBe("0.22s");

      // Open All Off confirm bar & constrained Custom slider panel (max-width: 480px) with 2 sliders + Linked switch + split warning.
      const customChevron = requireEl(card.shadowRoot, ".mv-preset-custom .mv-house-chevron");
      expect(getComputedStyle(customChevron).transform).toBe("none");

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
        expect(confirmBar.getBoundingClientRect().width).toBeGreaterThan(actionsRect.width);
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

    // Active Intensive stays warm orange with >= 3.0:1 contrast and deepens its warm tonal tint on hover.
    const intensiveBtn = requireEl<HTMLButtonElement>(
      card.shadowRoot,
      ".mv-preset-intensive.is-active",
    );
    const intensiveBg = resolvedBg(intensiveBtn, cardBg);
    const intensiveRgb = resolvedFg(requireEl(intensiveBtn, "ha-icon"), intensiveBg);
    expect(intensiveRgb[0], "intensive icon red").toBeGreaterThan(170);
    expect(intensiveRgb[1], "intensive icon green").toBeGreaterThan(70);
    expect(intensiveRgb[2], "intensive icon blue").toBeLessThan(30);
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

  it("meltem-cross-ventilation-card renders switch bounds, focus ring, suggestions, favorites, and balanced action-row geometry cleanly across viewports", async () => {
    const cvPayload = makeBrowserCrossVentPayload();
    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, true, false],
      [360, false, true],
      [450, false, false],
      [760, false, false],
      [880, false, false],
      [900, false, false],
      [1280, false, false],
    ] as const) {
      const scLabel = `cross-vent@${width}${rtl ? ":rtl" : ""}${dark ? ":dark" : ""}`;
      const { card, haCard, cleanup } = await mountCard<MeltemCrossVentilationCard>({
        tag: "mv-browser-cross-vent-card",
        width,
        dark,
        rtl,
        config: {
          show_header: true,
          default_airflow: 60,
          presets: [
            {
              name: "Sommernacht",
              supply_units: ["slave_2", "slave_3"],
              extract_units: ["slave_4"],
              airflow: 60,
              balance_airflow: true,
            },
          ],
        },
        hass: makeBrowserHass(cvPayload),
        waitForSelector: ".mv-cv-preview",
      });

      // Apply preset to exercise capacity warning + quick-fix wrapping + preview pills & arrow
      requireEl<HTMLButtonElement>(card.shadowRoot, ".mv-cv-preset-btn").click();
      await card.updateComplete;

      // Persistent empty live region collapses to 0px height
      expect(rectOf(card.shadowRoot, ".mv-cv-live-region.is-empty").height).toBeLessThanOrEqual(
        0.5,
      );

      // Open balance tooltip -> zero overflow, then close cleanly before subsequent interactions
      await toggleTooltip(
        card.shadowRoot,
        ".mv-cv-balance-wrap mv-tooltip",
        true,
        `${scLabel} open balance tooltip`,
      );
      assertNoOverflow(haCard, `${scLabel} balance tooltip`);
      await toggleTooltip(
        card.shadowRoot,
        ".mv-cv-balance-wrap mv-tooltip",
        false,
        `${scLabel} close balance tooltip`,
      );

      // Switch thumb stays strictly inside its track in both ON and OFF states (no sleep needed)
      const balanceBtn = requireEl<HTMLButtonElement>(card.shadowRoot, ".mv-cv-balance-btn");
      const track = requireEl(card.shadowRoot, ".mv-cv-switch-track");
      const thumb = requireEl(card.shadowRoot, ".mv-cv-switch-thumb");
      thumb.style.transition = "none";
      const assertThumbInsideTrack = (): void => {
        const trackRect = track.getBoundingClientRect();
        const thumbRect = thumb.getBoundingClientRect();
        expect(thumbRect.left).toBeGreaterThanOrEqual(trackRect.left - 0.5);
        expect(thumbRect.right).toBeLessThanOrEqual(trackRect.right + 0.5);
      };
      assertThumbInsideTrack();
      balanceBtn.click();
      await card.updateComplete;
      assertThumbInsideTrack();
      balanceBtn.click();
      await card.updateComplete;

      // Keyboard :focus-visible outline renders visibly on <mv-airflow-slider>
      if (width === 760 && !rtl) {
        requireEl<HTMLButtonElement>(
          card.shadowRoot,
          '[data-unit-key="slave_4"] .role-extract',
        ).focus();
        await userEvent.tab();
        const trackShell = requireEl(
          requireEl(card.shadowRoot, "mv-airflow-slider").shadowRoot,
          ".mv-track-shell",
        );
        const outlineStyle = getComputedStyle(trackShell);
        expect(outlineStyle.outlineStyle).not.toBe("none");
        expect(Number.parseFloat(outlineStyle.outlineWidth)).toBeGreaterThanOrEqual(2);
      }

      // Architectural cross-section stage & aligned room chips across viewports
      const stageSvg = requireEl<SVGSVGElement>(card.shadowRoot, ".mv-cv-stage .mv-hf-svg");
      expect(stageSvg.querySelectorAll("text")).toHaveLength(0);
      const stageWallsRect = requireEl<SVGElement>(
        stageSvg,
        ".mv-hf-walls",
      ).getBoundingClientRect();
      const stageValRowRect = rectOf(card.shadowRoot, ".mv-cv-stage-house .mv-hf-val-row");
      const stageDirRect = rectOf(card.shadowRoot, ".mv-cv-stage-house .mv-hf-dir");
      const stageChevron = requireEl<SVGElement>(stageSvg, ".mv-hf-chevron");
      expect(
        stageValRowRect.top,
        `${scLabel} studio balance text stays below cross-flow chevron`,
      ).toBeGreaterThanOrEqual(stageChevron.getBoundingClientRect().bottom + 1);
      expect(stageValRowRect.left, `${scLabel} studio val left >= wall`).toBeGreaterThanOrEqual(
        stageWallsRect.left - 0.5,
      );
      expect(stageValRowRect.right, `${scLabel} studio val right <= wall`).toBeLessThanOrEqual(
        stageWallsRect.right + 0.5,
      );
      expect(stageDirRect.left, `${scLabel} studio dir left >= wall`).toBeGreaterThanOrEqual(
        stageWallsRect.left - 0.5,
      );
      expect(stageDirRect.right, `${scLabel} studio dir right <= wall`).toBeLessThanOrEqual(
        stageWallsRect.right + 0.5,
      );
      for (const sel of [
        ".mv-cv-stage-label",
        ".mv-cv-stage-val",
        ".mv-cv-stage-house .mv-hf-val",
        ".mv-cv-stage-house .mv-hf-dir",
      ]) {
        expect(
          Number.parseFloat(getComputedStyle(requireEl(card.shadowRoot, sel)).fontSize),
          `${scLabel} ${sel} >= 12px`,
        ).toBeGreaterThanOrEqual(12);
      }
      const supplyGroupRect = rectOf(
        card.shadowRoot,
        ".mv-cv-preview-chips .mv-cv-flow-group.is-supply",
      );
      const extractGroupRect = rectOf(
        card.shadowRoot,
        ".mv-cv-preview-chips .mv-cv-flow-group.is-extract",
      );
      if (width >= 760 && width !== 880 && width !== 900) {
        expect(Math.abs(supplyGroupRect.top - extractGroupRect.top)).toBeLessThanOrEqual(2);
      } else {
        const sameRow = Math.abs(supplyGroupRect.top - extractGroupRect.top) <= 2;
        const wrappedBelow = extractGroupRect.top >= supplyGroupRect.bottom - 1;
        expect(sameRow || wrappedBelow, `${scLabel} chip groups stay non-overlapping`).toBe(true);
      }

      // 360px mobile stacks house above side-by-side Supply/Extract totals and stacks active banner return buttons.
      if (width === 360 && !dark && !rtl) {
        const houseRect = rectOf(card.shadowRoot, ".mv-cv-stage-house");
        const stageSupRect = rectOf(card.shadowRoot, ".mv-cv-stage-side.is-supply");
        const stageExtRect = rectOf(card.shadowRoot, ".mv-cv-stage-side.is-extract");
        expect(stageSupRect.top).toBeGreaterThanOrEqual(houseRect.bottom - 1);
        expect(Math.abs(stageSupRect.top - stageExtRect.top)).toBeLessThanOrEqual(2);

        const bannerActionsStyle = getComputedStyle(
          requireEl(card.shadowRoot, ".mv-cross-banner .mv-cv-banner-actions"),
        );
        expect(bannerActionsStyle.flexDirection).toBe("column");
      }

      // Split-edge 880px: both nested columns <= 440px -> role group spans column width and footer actions stack cleanly.
      if (width === 880) {
        const unitsCol = rectOf(card.shadowRoot, ".mv-cv-units-col");
        const roleGroup = rectOf(card.shadowRoot, ".mv-cv-role-group");
        expect(roleGroup.width).toBeGreaterThanOrEqual(unitsCol.width - 2);
        const footerStyle = getComputedStyle(requireEl(card.shadowRoot, ".mv-cv-footer-actions"));
        expect(footerStyle.display).toBe("flex");
        expect(footerStyle.flexDirection).toBe("column");
      }

      // Desktop 2-col footer aligns start/reset cleanly while active banner return buttons sit in the top banner & 3-column horizontal stage.
      if (width === 1280) {
        const startRect = rectOf(card.shadowRoot, ".mv-cv-footer-actions .mv-cv-start-btn");
        const resetRect = rectOf(card.shadowRoot, ".mv-cv-footer-actions .mv-cv-reset-btn");
        expect(Math.abs(startRect.top - resetRect.top)).toBeLessThanOrEqual(2);
        const stageSupRect = rectOf(card.shadowRoot, ".mv-cv-stage-side.is-supply");
        const houseRect = rectOf(card.shadowRoot, ".mv-cv-stage-house");
        const stageExtRect = rectOf(card.shadowRoot, ".mv-cv-stage-side.is-extract");
        expect(stageSupRect.right).toBeLessThanOrEqual(houseRect.left + 1);
        expect(houseRect.right).toBeLessThanOrEqual(stageExtRect.left + 1);
      }

      if (rtl) {
        expect(getComputedStyle(stageSvg).transform).toBe("matrix(-1, 0, 0, 1, 0, 0)");
        expect(
          getComputedStyle(requireEl(card.shadowRoot, ".mv-cv-stage-house .mv-hf-overlay"))
            .transform,
        ).toBe("none");
        expect(
          getComputedStyle(requireEl(card.shadowRoot, ".mv-cv-role-btn.role-supply ha-icon"))
            .transform,
        ).toBe("matrix(-1, 0, 0, 1, 0, 0)");
        expect(
          getComputedStyle(requireEl(card.shadowRoot, ".mv-cv-role-btn.role-extract ha-icon"))
            .transform,
        ).toBe("matrix(-1, 0, 0, 1, 0, 0)");
      }

      // Return buttons live in the active banner (not in the footer).
      expectTouchTarget(
        rectOf(card.shadowRoot, ".mv-cross-banner .mv-cv-resume-btn"),
        24,
        `${scLabel} banner resume btn`,
      );
      expectTouchTarget(
        rectOf(card.shadowRoot, ".mv-cross-banner .mv-cv-sensor-btn"),
        24,
        `${scLabel} banner sensor btn`,
      );
      expect(card.shadowRoot?.querySelector(".mv-cv-footer-actions .mv-cv-resume-btn")).toBeNull();
      expect(card.shadowRoot?.querySelector(".mv-cv-footer-actions .mv-cv-sensor-btn")).toBeNull();
      expect(card.shadowRoot?.querySelector(".mv-cv-unit-cap")).toBeNull();
      assertNoOverflow(haCard, scLabel);
      cleanup();
    }

    // Suggestions & saved favorites bar geometry + RTL + touch hitboxes
    const summerAqPayload = makeBrowserCrossVentPayload({
      entry_id: "browser_cross_vent_favorites",
      outdoor_air_temperature: 17.4,
      active_cross_ventilation: makeActiveCrossVentilation(),
      units: cvPayload.units.map((u, idx) =>
        idx === 0
          ? {
              ...u,
              extract_air_temperature: 25.6,
              humidity_extract_air: 49,
              co2_extract_air: 680,
              supply_air_flow: 35,
              extract_air_flow: 35,
            }
          : idx === 1
            ? {
                ...u,
                frost_protection_active: false,
                extract_air_temperature: 22.4,
                humidity_extract_air: 51,
                co2_extract_air: 1180,
                supply_air_flow: 35,
                extract_air_flow: 35,
              }
            : {
                ...u,
                extract_air_temperature: 22.9,
                humidity_extract_air: 72,
                co2_extract_air: null,
                supply_air_flow: 35,
                extract_air_flow: 35,
              },
      ),
    });

    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, true, false],
      [360, false, true],
      [1280, false, false],
    ] as const) {
      const scLabel = `cross-vent-favs@${width}${rtl ? ":rtl" : ""}${dark ? ":dark" : ""}`;
      window.localStorage.clear();
      const { card, haCard, cleanup } = await mountCard<MeltemCrossVentilationCard>({
        tag: "mv-browser-cross-vent-card",
        width,
        dark,
        rtl,
        config: {
          show_header: true,
          presets: [
            {
              name: "Standard-Preset",
              supply_units: ["slave_3"],
              extract_units: ["slave_2"],
              airflow: 35,
              balance_airflow: true,
            },
          ],
        },
        hass: makeBrowserHass(summerAqPayload),
        waitForSelector: ".mv-cv-suggestion-btn",
      });

      requireEl<HTMLButtonElement>(
        card.shadowRoot,
        '[data-suggestion-kind="summer_cooling"]',
      ).click();
      await card.updateComplete;

      // Open save bar -> 0px overflow while open
      requireEl<HTMLButtonElement>(card.shadowRoot, ".mv-cv-save-trigger").click();
      await card.updateComplete;
      requireEl(card.shadowRoot, ".mv-cv-save-bar");
      assertNoOverflow(haCard, `${scLabel} save-bar`);

      // Save favorite -> WCAG >= 24x24px touch targets + RTL mirroring + 2-step delete confirm + 0px overflow
      requireEl<HTMLButtonElement>(card.shadowRoot, ".mv-cv-save-confirm").click();
      await card.updateComplete;
      const applyR = rectOf(card.shadowRoot, ".mv-cv-fav-apply");
      const delR = rectOf(card.shadowRoot, ".mv-cv-fav-delete");
      expectTouchTarget(applyR, 24, `${scLabel} fav-apply`);
      expectTouchTarget(delR, 24, `${scLabel} fav-delete`);
      if (rtl) {
        expect(delR.right).toBeLessThanOrEqual(applyR.left + 1);
      } else {
        expect(applyR.right).toBeLessThanOrEqual(delR.left + 1);
      }
      assertNoOverflow(haCard, `${scLabel} favorites`);

      // 2-step favorite delete confirm: first click opens confirm bar without deleting; cancel keeps it; confirm removes it.
      requireEl<HTMLButtonElement>(card.shadowRoot, ".mv-cv-fav-delete").click();
      await card.updateComplete;
      const deleteConfirmBar = requireEl(
        card.shadowRoot,
        "#mv-cv-fav-delete-bar.mv-confirm-bar.is-danger",
      );
      expectTouchTarget(
        rectOf(deleteConfirmBar, ".mv-cv-fav-delete-cancel"),
        24,
        `${scLabel} fav-delete-cancel`,
      );
      expectTouchTarget(
        rectOf(deleteConfirmBar, ".mv-cv-fav-delete-confirm"),
        24,
        `${scLabel} fav-delete-confirm`,
      );
      assertNoOverflow(haCard, `${scLabel} fav-delete-confirm-bar`);

      requireEl<HTMLButtonElement>(deleteConfirmBar, ".mv-cv-fav-delete-cancel").click();
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector("#mv-cv-fav-delete-bar")).toBeNull();
      expect(card.shadowRoot?.querySelector(".mv-cv-fav-pill")).not.toBeNull();

      requireEl<HTMLButtonElement>(card.shadowRoot, ".mv-cv-fav-delete").click();
      await card.updateComplete;
      requireEl<HTMLButtonElement>(card.shadowRoot, ".mv-cv-fav-delete-confirm").click();
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(".mv-cv-fav-pill")).toBeNull();
      cleanup();
    }

    // Offline unit blocks supply/extract role selection and blocks starting when assigned via preset.
    const offlinePayload = makeBrowserCrossVentPayload({
      entry_id: "browser_cross_vent_offline",
      active_cross_ventilation: {
        active: false,
        supply_units: [],
        extract_units: [],
        supply_flow: 0,
        extract_flow: 0,
      },
      units: cvPayload.units.map((u, idx) =>
        idx === 0 ? { ...u, available: false } : { ...u, frost_protection_active: false },
      ),
    });
    const offlineMounted = await mountCard<MeltemCrossVentilationCard>({
      tag: "mv-browser-cross-vent-card",
      width: 560,
      config: {
        show_header: true,
        presets: [
          {
            name: "Mit Offline-Gerät",
            supply_units: ["slave_2"],
            extract_units: ["slave_4"],
            airflow: 40,
            balance_airflow: true,
          },
        ],
      },
      hass: makeBrowserHass(offlinePayload),
      waitForSelector: '.mv-divider-item.is-error[data-unit-key="slave_2"]',
    });
    const offlineRow = requireEl(
      offlineMounted.card.shadowRoot,
      '.mv-divider-item.is-error[data-unit-key="slave_2"]',
    );
    requireEl(offlineRow, ".mv-chip.is-error");
    expect(requireEl<HTMLButtonElement>(offlineRow, ".role-supply").disabled).toBe(true);
    expect(requireEl<HTMLButtonElement>(offlineRow, ".role-extract").disabled).toBe(true);
    requireEl<HTMLButtonElement>(offlineMounted.card.shadowRoot, ".mv-cv-preset-btn").click();
    await offlineMounted.card.updateComplete;
    requireEl(offlineMounted.card.shadowRoot, ".mv-alert-row.sev-warning");
    expect(
      requireEl<HTMLButtonElement>(offlineMounted.card.shadowRoot, ".mv-cv-start-btn").disabled,
    ).toBe(true);
    assertNoOverflow(offlineMounted.haCard, "cross-vent-offline@560");
    offlineMounted.cleanup();

    // WCAG 2.1 AA contrast (Light & Dark), standalone IACVT switch resilience, and semantic hover preservation
    const errorContextPayload = makeBrowserCrossVentPayload({
      entry_id: "browser_cross_vent_contrast",
      units: cvPayload.units.map((u, idx) =>
        idx === 0
          ? {
              ...u,
              write_status: "failed" as const,
              write_status_detail: "Modbus timeout",
            }
          : u,
      ),
    });

    for (const dark of [false, true] as const) {
      window.localStorage.clear();
      const mode = dark ? "Dark" : "Light";
      const { card, cardBg, cleanup } = await mountCard<MeltemCrossVentilationCard>({
        tag: "mv-browser-cross-vent-card",
        width: 1280,
        dark,
        config: { show_header: true },
        hass: makeBrowserHass(errorContextPayload),
        waitForSelector: ".mv-divider-item.is-error .mv-cv-unit-context",
      });

      // Unit context metadata on .is-error tinted row meets >= 4.5:1 AA contrast
      const errRow = requireEl(card.shadowRoot, ".mv-divider-item.is-error");
      const errRowBg = resolvedBg(errRow, cardBg);
      expect(
        contrastRatio(resolvedFg(requireEl(errRow, ".mv-cv-unit-context"), errRowBg), errRowBg),
        `${mode} is-error unit context`,
      ).toBeGreaterThanOrEqual(4.5);

      // Preview section heading over --mv-surface-subtle meets >= 4.5:1 AA contrast
      const previewEl = requireEl(card.shadowRoot, ".mv-cv-preview");
      const previewBg = resolvedBg(previewEl, cardBg);
      expect(
        contrastRatio(
          resolvedFg(requireEl(previewEl, ".mv-cv-section-label"), previewBg),
          previewBg,
        ),
        `${mode} preview section label`,
      ).toBeGreaterThanOrEqual(4.5);

      // Unbalanced overpressure preview (auto-balance OFF on 2:1 draft) maintains >= 4.5:1 text contrast
      requireEl<HTMLButtonElement>(card.shadowRoot, ".mv-cv-balance-btn").click();
      await card.updateComplete;
      const unbalPreview = requireEl(card.shadowRoot, ".mv-cv-preview.is-unbalanced");
      const unbalBg = resolvedBg(unbalPreview, cardBg);
      expect(
        contrastRatio(resolvedFg(requireEl(unbalPreview, ".mv-hf-val"), unbalBg), unbalBg),
        `${mode} unbalanced preview delta text`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(resolvedFg(requireEl(unbalPreview, ".mv-hf-dir"), unbalBg), unbalBg),
        `${mode} unbalanced preview pressure label`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(
          resolvedFg(requireEl(unbalPreview, ".mv-cv-imbalance-note"), unbalBg),
          unbalBg,
        ),
        `${mode} unbalanced auto-balance-off note`,
      ).toBeGreaterThanOrEqual(4.5);
      // Restore auto-balance ON for downstream hover check
      requireEl<HTMLButtonElement>(card.shadowRoot, ".mv-cv-balance-btn").click();
      await card.updateComplete;

      // Selected favorite delete button maintains >= 3.0:1 icon contrast on hover in both themes
      requireEl<HTMLButtonElement>(card.shadowRoot, ".mv-cv-save-trigger").click();
      await card.updateComplete;
      requireEl<HTMLButtonElement>(card.shadowRoot, ".mv-cv-save-confirm").click();
      await card.updateComplete;
      const selectedFavPill = requireEl(card.shadowRoot, ".mv-cv-fav-pill.is-selected");
      const favPillBg = resolvedBg(selectedFavPill, cardBg);
      const selectedFavDel = requireEl<HTMLButtonElement>(selectedFavPill, ".mv-cv-fav-delete");
      await withHover(
        selectedFavDel,
        () => {
          const delHoverBg = resolvedBg(selectedFavDel, favPillBg);
          expect(
            contrastRatio(resolvedFg(selectedFavDel, delHoverBg), delHoverBg),
            `${mode} selected favorite delete hover icon`,
          ).toBeGreaterThanOrEqual(3.0);
        },
        `${mode} selected favorite delete`,
      );

      // Hovering active balance switch pill (including around embedded ?) deepens its blue tint smoothly
      // while preserving WCAG contrast, and hovering active supply role preserves its semantic fill.
      if (!dark) {
        const balanceWrap = requireEl<HTMLElement>(
          card.shadowRoot,
          ".mv-cv-balance-wrap.is-active",
        );
        const balanceBtn = requireEl<HTMLButtonElement>(balanceWrap, ".mv-cv-balance-btn");
        const balanceTip = requireEl<MeltemTooltip>(balanceWrap, "mv-tooltip");
        const balanceTipGlyph = requireEl(balanceTip.shadowRoot, ".mv-tip-glyph");
        expect(
          balanceWrap.getBoundingClientRect().right - balanceTipGlyph.getBoundingClientRect().right,
          "Cross-vent switch pill balanced right padding around ?",
        ).toBeGreaterThanOrEqual(8);
        const balanceBgRest = resolvedBg(balanceWrap, cardBg);
        balanceWrap.style.transition = "none";
        await withHover(
          balanceBtn,
          () => {
            const hoverBg = resolvedBg(balanceWrap, cardBg);
            expect(hoverBg).not.toEqual(balanceBgRest);
            expect(hoverBg[2]).toBeGreaterThan(hoverBg[0] + 15);
            expect(
              contrastRatio(resolvedFg(balanceBtn, hoverBg), hoverBg),
              "Light active balance switch pill hover text",
            ).toBeGreaterThanOrEqual(4.5);
          },
          "Light active balance switch pill",
        );

        const supplyBtn = requireEl<HTMLButtonElement>(
          card.shadowRoot,
          ".mv-cv-role-btn.role-supply.is-active",
        );
        await assertHoverPreservesStyles(supplyBtn, "Light active supply role");

        // Standalone IACVT resilience: removing --primary-text-color keeps OFF & ON switch track visible
        const swTrack = requireEl(card.shadowRoot, ".mv-cv-switch-track");
        swTrack.style.transition = "none";
        await withRemovedCssVar("--primary-text-color", async () => {
          expect(parseRgba(getComputedStyle(swTrack).borderColor)[3]).toBeGreaterThan(0);
          balanceBtn.click();
          await card.updateComplete;
          expect(parseRgba(getComputedStyle(swTrack).backgroundColor)[3]).toBeGreaterThan(0);
          expect(parseRgba(getComputedStyle(swTrack).borderColor)[3]).toBeGreaterThan(0);
        });
      }

      cleanup();
    }

    // Multi-room (4+4) cross-ventilation preview renders with 0px overflow at 360px & 1280px.
    const multiRoomPayload = makeBrowserCrossVentPayload({
      entry_id: "browser_cross_vent_multiroom",
      active_cross_ventilation: makeActiveCrossVentilation({
        active: true,
        supply_units: [
          "Wohnzimmer Süd",
          "Schlafzimmer Obergeschoss",
          "Arbeitszimmer",
          "Kinderzimmer",
        ],
        extract_units: ["Badezimmer Haupt", "Gäste-WC", "Hauswirtschaftsraum", "Küche"],
        supply_flow: 120,
        extract_flow: 120,
      }),
      units: [
        "Wohnzimmer Süd",
        "Schlafzimmer Obergeschoss",
        "Arbeitszimmer",
        "Kinderzimmer",
        "Badezimmer Haupt",
        "Gäste-WC",
        "Hauswirtschaftsraum",
        "Küche",
      ].map((name, idx) => ({
        ...cvPayload.units[0],
        key: `slave_${idx + 2}`,
        device_id: `dev_${idx + 2}`,
        name,
        frost_protection_active: false,
        supply_air_flow: idx < 4 ? 30 : 0,
        extract_air_flow: idx < 4 ? 0 : 30,
      })),
    });
    for (const width of [360, 1280] as const) {
      const multi = await mountCard<MeltemCrossVentilationCard>({
        tag: "mv-browser-cross-vent-card",
        width,
        config: { show_header: true },
        hass: makeBrowserHass(multiRoomPayload),
        waitForSelector: ".mv-cv-preview-chips",
      });
      expect(multi.card.shadowRoot?.querySelectorAll(".mv-cv-flow-pill.is-supply")).toHaveLength(4);
      expect(multi.card.shadowRoot?.querySelectorAll(".mv-cv-flow-pill.is-extract")).toHaveLength(
        4,
      );
      assertNoOverflow(multi.haCard, `cross-vent-4x4@${width}`);
      multi.cleanup();
    }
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
      ".mv-controls-row .mv-preset-btn.is-active",
    );
    const idlePreset = requireEl<HTMLButtonElement>(
      room.card.shadowRoot,
      ".mv-controls-row .mv-preset-btn:not(.is-active):not(.mv-intensive-btn)",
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
        covers_moisture_protection: true,
        covers_nominal: false,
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

  it("meltem-room-card renders inline dew point, tinted humidity across layouts, labeled positive ACH (suppressed when stopped), and elevated, high, and stopped-fan mold risk chips cleanly", async () => {
    const baseEntities = makeBrowserRoomPayload().entities;
    const enrichedEntities = {
      ...baseEntities,
      humidity_extract_air: "sensor.living_rh",
      dew_point_extract_air: "sensor.living_dew_point",
      mold_risk: "sensor.living_mold_risk",
      air_change_rate: "sensor.living_ach",
    };

    // 1. Elevated mold risk (extract_air basis) + labeled positive ACH (no separate (?)) + inline dew point & tinted humidity.
    const elevated = await mountCard<MeltemRoomCard>({
      tag: "mv-browser-room-card",
      width: 420,
      height: 900,
      config: { unit: "slave_2", layout: "full", show_header: true, show_kpis: true },
      hass: makeBrowserHass(
        makeBrowserRoomPayload({
          humidity_extract_air: 66,
          dew_point_extract_air: 14.8,
          mold_risk: "elevated",
          mold_risk_basis: "extract_air",
          mold_risk_extract_air_moving: true,
          room_volume_m3: 48,
          air_change_rate: 0.62,
          entities: enrichedEntities,
          alerts: [],
        }),
      ),
      waitForSelector: ".mv-mold-risk-wrap",
    });

    assertNoOverflow(elevated.haCard, "room-mold-elevated@420");
    const metricButtons = Array.from(
      elevated.card.shadowRoot?.querySelectorAll<HTMLButtonElement>("button.mv-metric-item") ?? [],
    );
    const humidityBtn = metricButtons.find((btn) => btn.textContent?.includes("66"));
    expect(humidityBtn, "humidity KPI button").toBeDefined();
    expect(humidityBtn?.classList.contains("is-warn")).toBe(true);
    expect(humidityBtn?.getAttribute("title")).toContain("14,8");
    const dewSub = requireEl(humidityBtn, ".mv-kpi-chip-sub");
    expect(dewSub.textContent).toContain("TP");
    expect(dewSub.textContent).toContain("14,8");

    expect(elevated.card.shadowRoot?.querySelector(".mv-ach-wrap")).toBeNull();
    const achBtn = metricButtons.find((btn) => btn.textContent?.includes("h⁻¹"));
    expect(achBtn, "inline ACH metric button").toBeDefined();
    expect(achBtn?.textContent).toContain("Luftwechsel");
    expect(achBtn?.textContent).toContain("0,62");
    expect(achBtn?.getAttribute("title")).toContain("48");
    expectTouchTarget(achBtn as HTMLElement, 24, "room ACH metric");

    const elevatedMoldWrap = requireEl(elevated.card.shadowRoot, ".mv-mold-risk-wrap");
    expect(elevatedMoldWrap.classList.contains("mv-chip")).toBe(true);
    expect(elevatedMoldWrap.classList.contains("has-tip")).toBe(true);
    expect(elevatedMoldWrap.classList.contains("is-warn")).toBe(true);
    const elevatedMoldBtn = requireEl<HTMLButtonElement>(elevatedMoldWrap, "button.mv-chip-main");
    expectTouchTarget(elevatedMoldBtn, 24, "room elevated mold chip");
    // Embedded ? sits strictly inside the pill with balanced right margin, and hovering the pill updates the whole pill bg.
    const elevatedTipEl = requireEl<MeltemTooltip>(elevatedMoldWrap, "mv-tooltip");
    const elevatedTipBtn = requireEl(elevatedTipEl.shadowRoot, "button.mv-tip-btn");
    const elevatedWrapRect = elevatedMoldWrap.getBoundingClientRect();
    expect(elevatedTipBtn.getBoundingClientRect().right).toBeLessThanOrEqual(
      elevatedWrapRect.right + 0.5,
    );
    // All footer pills (Humidity metric pill, Elevated moisture tooltip pill, Filter chip) share identical height.
    expect(
      Math.abs(
        elevatedWrapRect.height - (humidityBtn as HTMLElement).getBoundingClientRect().height,
      ),
      "Elevated moisture pill matches Humidity metric pill height",
    ).toBeLessThanOrEqual(0.5);
    const elevatedMoldBgRest = resolvedBg(elevatedMoldWrap, elevated.cardBg);
    elevatedMoldWrap.style.transition = "none";
    await withHover(
      elevatedMoldBtn,
      () => {
        expect(resolvedBg(elevatedMoldWrap, elevated.cardBg)).not.toEqual(elevatedMoldBgRest);
      },
      "room elevated mold composite pill whole-pill hover",
    );

    // Two-line preset pills wrap into a clean symmetric 2×2 grid at <= 390px container width (420px viewport = 370px inner)
    // so localized two-line labels like "100 · 15 Min." never truncate.
    const presetRowBtns = Array.from(
      elevated.card.shadowRoot?.querySelectorAll<HTMLButtonElement>(
        ".mv-controls-row .mv-preset-btn",
      ) ?? [],
    );
    expect(presetRowBtns).toHaveLength(4);
    expect(
      Math.abs(
        presetRowBtns[0].getBoundingClientRect().top - presetRowBtns[1].getBoundingClientRect().top,
      ),
      "Low and Medium stay on row 1 at 420px card width",
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(
        presetRowBtns[2].getBoundingClientRect().top - presetRowBtns[3].getBoundingClientRect().top,
      ),
      "High and Intensive share row 2 in 2x2 wrap at 420px card width",
    ).toBeLessThanOrEqual(1);
    expect(
      presetRowBtns[2].getBoundingClientRect().top,
      "Row 2 sits cleanly below row 1 at 420px card width",
    ).toBeGreaterThan(presetRowBtns[0].getBoundingClientRect().bottom - 1);
    const elevatedTipBubble = await toggleTooltip(
      elevatedMoldWrap,
      "mv-tooltip",
      true,
      "room elevated mold tooltip open",
    );
    expect(elevatedTipBubble.textContent).toContain("66");
    expect(elevatedTipBubble.textContent).toContain("14,8");
    assertNoOverflow(elevated.haCard, "room-mold-elevated-tooltip@420");
    await toggleTooltip(elevatedMoldWrap, "mv-tooltip", false, "room elevated mold tooltip close");

    // Clicking ACH and mold-risk controls dispatches hass-more-info with their respective entity IDs.
    const moreInfoEvents: string[] = [];
    elevated.card.addEventListener("hass-more-info", (ev) => {
      moreInfoEvents.push((ev as CustomEvent<{ entityId: string }>).detail.entityId);
    });
    achBtn?.click();
    elevatedMoldBtn.click();
    expect(moreInfoEvents).toEqual(["sensor.living_ach", "sensor.living_mold_risk"]);
    elevated.cleanup();

    // 2. High mold risk (surface_temperature basis) renders error chip ("Schimmelrisiko" without "(Schätzung)") + tinted error humidity + tooltip.
    const high = await mountCard<MeltemRoomCard>({
      tag: "mv-browser-room-card",
      width: 360,
      height: 900,
      dark: true,
      config: { unit: "slave_2", layout: "full", show_header: true, show_kpis: true },
      hass: makeBrowserHass(
        makeBrowserRoomPayload({
          humidity_extract_air: 72,
          dew_point_extract_air: 16.2,
          mold_risk: "high",
          mold_risk_basis: "surface_temperature",
          mold_risk_surface_rh: 84,
          mold_risk_dew_point_margin_k: 1.4,
          mold_risk_extract_air_moving: true,
          room_volume_m3: 48,
          air_change_rate: 0.45,
          entities: enrichedEntities,
          alerts: [],
        }),
      ),
      waitForSelector: ".mv-mold-risk-wrap.is-error.mv-mold-risk-chip",
    });

    assertNoOverflow(high.haCard, "room-mold-high@360:dark");
    // On narrow 360px phones (<= 390px container width), two-line quick presets form a clean 2x2 grid.
    const narrowPresets = Array.from(
      high.card.shadowRoot?.querySelectorAll<HTMLButtonElement>(
        ".mv-controls-row .mv-preset-btn",
      ) ?? [],
    );
    expect(narrowPresets).toHaveLength(4);
    expect(
      Math.abs(
        narrowPresets[0].getBoundingClientRect().top - narrowPresets[1].getBoundingClientRect().top,
      ),
      "Low and Medium stay on row 1 at 360px width",
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(
        narrowPresets[2].getBoundingClientRect().top - narrowPresets[3].getBoundingClientRect().top,
      ),
      "High and Intensive share row 2 at 360px width",
    ).toBeLessThanOrEqual(1);
    expect(
      narrowPresets[2].getBoundingClientRect().top,
      "Row 2 sits cleanly below row 1 at 360px width",
    ).toBeGreaterThan(narrowPresets[0].getBoundingClientRect().bottom - 1);

    const highHumBtn = requireEl<HTMLButtonElement>(
      high.card.shadowRoot,
      ".mv-metrics-grid button.mv-metric-item.is-error",
    );
    expect(requireEl(highHumBtn, ".mv-kpi-chip-sub").textContent).toContain("16,2");
    const highMoldWrap = requireEl(high.card.shadowRoot, ".mv-mold-risk-wrap");
    const highMoldBtn = requireEl<HTMLButtonElement>(highMoldWrap, "button.mv-chip-main");
    expect(highMoldBtn.textContent?.trim()).toBe("Schimmelrisiko");
    expectTouchTarget(highMoldBtn, 24, "room high mold chip");
    const highTipBubble = await toggleTooltip(
      highMoldWrap,
      "mv-tooltip",
      true,
      "room high mold tooltip open",
    );
    expect(highTipBubble.textContent).toContain("84");
    expect(highTipBubble.textContent).toContain("1,4");
    expect(highTipBubble.textContent).toContain("16,2");
    assertNoOverflow(high.haCard, "room-mold-high-tooltip@360:dark");
    await toggleTooltip(highMoldWrap, "mv-tooltip", false, "room high mold tooltip close");

    const highMoreInfoSpy = vi.fn();
    high.card.addEventListener("hass-more-info", highMoreInfoSpy);
    highMoldBtn.click();
    expect(highMoreInfoSpy).toHaveBeenCalledTimes(1);
    expect((highMoreInfoSpy.mock.calls[0][0] as CustomEvent).detail).toEqual({
      entityId: "sensor.living_mold_risk",
    });
    high.cleanup();

    // 3. Stopped-fan mold risk renders dashed warning .mv-mold-risk-chip.is-stopped (not .is-error) and suppresses ACH in both full and compact layouts.
    for (const layout of ["full", "compact"] as const) {
      const stopped = await mountCard<MeltemRoomCard>({
        tag: "mv-browser-room-card",
        width: 360,
        height: 900,
        config: { unit: "slave_2", layout, show_header: true, show_kpis: true },
        hass: makeBrowserHass(
          makeBrowserRoomPayload({
            operation_mode: "off",
            supply_level: 0,
            extract_level: 0,
            supply_measured: 0,
            extract_measured: 0,
            humidity_extract_air: 74,
            dew_point_extract_air: 16.5,
            mold_risk: "high",
            mold_risk_basis: "extract_air",
            mold_risk_extract_air_moving: false,
            room_volume_m3: 48,
            air_change_rate: 0,
            entities: enrichedEntities,
            alerts: [],
          }),
        ),
        waitForSelector: ".mv-mold-risk-wrap.mv-mold-risk-chip.is-stopped",
      });

      assertNoOverflow(stopped.haCard, `room-mold-stopped-${layout}@360`);
      const stoppedWrap = requireEl(stopped.card.shadowRoot, ".mv-mold-risk-wrap");
      const stoppedChip = requireEl<HTMLButtonElement>(stoppedWrap, "button.mv-chip-main");
      const stoppedHumBtn = requireEl<HTMLButtonElement>(
        stopped.card.shadowRoot,
        ".mv-metrics-grid button.mv-metric-item.is-warn",
      );
      expect(
        Math.abs(
          stoppedWrap.getBoundingClientRect().height - stoppedHumBtn.getBoundingClientRect().height,
        ),
        `stopped mold pill matches humidity pill height (${layout})`,
      ).toBeLessThanOrEqual(0.5);
      expect(stoppedWrap.classList.contains("is-error")).toBe(false);
      expect(getComputedStyle(stoppedWrap).borderTopStyle).toBe("dashed");
      expect(stoppedChip.textContent).toContain("Schimmelrisiko");
      expect(stoppedChip.textContent).toContain("Lüfter aus");
      expect(stoppedChip.textContent).not.toContain("Schätzung");
      expectTouchTarget(stoppedChip, 24, `room stopped mold chip (${layout})`);
      // ACH is suppressed when fan is stopped
      const stoppedAchBtns = Array.from(
        stopped.card.shadowRoot?.querySelectorAll<HTMLElement>(".mv-metric-item") ?? [],
      ).filter((el) => el.textContent?.includes("h⁻¹"));
      expect(stoppedAchBtns, `ACH suppressed when stopped (${layout})`).toHaveLength(0);
      const stoppedTip = await toggleTooltip(
        stoppedWrap,
        "mv-tooltip",
        true,
        `room stopped mold tooltip (${layout})`,
      );
      expect(stoppedTip.textContent?.trim()).not.toBe("");
      await toggleTooltip(
        stoppedWrap,
        "mv-tooltip",
        false,
        `room stopped mold tooltip close (${layout})`,
      );
      stopped.cleanup();
    }

    // 4. Tile layout applies consistent humidity tinting (is-warn for elevated / stopped high, is-error for running high).
    for (const tileCase of [
      { label: "elevated", mold_risk: "elevated" as const, moving: true, cls: "is-warn" },
      { label: "high", mold_risk: "high" as const, moving: true, cls: "is-error" },
      { label: "stopped-high", mold_risk: "high" as const, moving: false, cls: "is-warn" },
    ] as const) {
      const tile = await mountCard<MeltemRoomCard>({
        tag: "mv-browser-room-card",
        width: 360,
        height: 400,
        config: { unit: "slave_2", layout: "tile", kpi_mode: "overview" },
        hass: makeBrowserHass(
          makeBrowserRoomPayload({
            operation_mode: tileCase.moving ? "manual" : "off",
            supply_level: tileCase.moving ? 40 : 0,
            extract_level: tileCase.moving ? 40 : 0,
            humidity_extract_air: 72,
            mold_risk: tileCase.mold_risk,
            mold_risk_extract_air_moving: tileCase.moving,
            entities: enrichedEntities,
            alerts: [],
          }),
        ),
        waitForSelector: `.mv-tile-kpi-item.${tileCase.cls}`,
      });
      const humTile = requireEl(tile.card.shadowRoot, `.mv-tile-kpi-item.${tileCase.cls}`);
      expect(humTile.textContent).toContain("72");
      assertNoOverflow(tile.haCard, `room-tile-mold-${tileCase.label}@360`);
      tile.cleanup();
    }
  });

  it("meltem-room-card supports 320px reflow, plain-unit app-program menu, two-line preset pills, weekly schedule chip toggle, and reduced motion", async () => {
    // 1. Wide desktop (Light & Dark): single-row 4-column two-line presets with >= 12px sub-labels,
    // >= 4.5:1 WCAG AA contrast, and full-text weekly schedule chip toggle.
    for (const dark of [false, true] as const) {
      const modeLabel = dark ? "Dark" : "Light";
      const callService = vi.fn(async () => ({}));
      const { hass, push } = makeSubHass(
        makeBrowserRoomPayload({
          name: "Wohnzimmer",
          operation_mode: "manual",
          preset_mode: "medium",
          intensive_active: false,
          preset_low_airflow: 10,
          preset_medium_airflow: 30,
          preset_high_airflow: 60,
          preset_intensive_airflow: 80,
          preset_intensive_duration: 15,
          time_program_active: true,
          time_program_entity_id: "switch.living_time_program",
          alerts: [],
        }),
        { callService },
      );

      const wide = await mountCard<MeltemRoomCard>({
        tag: "mv-browser-room-card",
        width: 560,
        height: 900,
        dark,
        config: { unit: "slave_2", layout: "full", show_header: true },
        hass,
        waitForSelector: ".mv-schedule-chip",
      });

      assertNoOverflow(wide.haCard, `room-parity@${modeLabel}:560`);

      // All 4 two-line preset pills sit on ONE row above 390px container width with >= 12px sub-labels and >= 4.5:1 contrast.
      const presetBtns = Array.from(
        wide.card.shadowRoot?.querySelectorAll<HTMLButtonElement>(
          ".mv-controls-row .mv-preset-btn",
        ) ?? [],
      );
      expect(presetBtns).toHaveLength(4);
      const rowTop = presetBtns[0].getBoundingClientRect().top;
      for (const btn of presetBtns) {
        expect(Math.abs(btn.getBoundingClientRect().top - rowTop)).toBeLessThanOrEqual(1);
        expect(btn.classList.contains("is-two-line")).toBe(true);
        const subEl = requireEl(btn, ".mv-preset-sub");
        expect(Number.parseFloat(getComputedStyle(subEl).fontSize)).toBeGreaterThanOrEqual(12);
        const btnBg = resolvedBg(btn, wide.cardBg);
        expect(
          contrastRatio(resolvedFg(subEl, btnBg), btnBg),
          `${modeLabel} preset sub-label contrast`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(btn.textContent?.replace(/\s+/g, " ").trim()).toMatch(/\S+ \S+/);
      }
      expect(presetBtns[3].textContent?.replace(/\s+/g, " ").trim()).toBe("Intensiv 80 · 15 Min.");

      // Schedule chip shows full label above 440px, meets WCAG AA contrast, and toggles switch.turn_off.
      const schedBtn = requireEl<HTMLButtonElement>(wide.card.shadowRoot, ".mv-schedule-chip");
      expect(schedBtn.getAttribute("aria-pressed")).toBe("true");
      expect(schedBtn.classList.contains("is-active")).toBe(true);
      expect(getComputedStyle(requireEl(schedBtn, ".mv-schedule-label")).display).not.toBe("none");
      expectTouchTarget(schedBtn, 24, `${modeLabel} wide schedule chip`);
      const schedBg = resolvedBg(schedBtn, wide.cardBg);
      expect(
        contrastRatio(resolvedFg(requireEl(schedBtn, ".mv-schedule-label"), schedBg), schedBg),
        `${modeLabel} active schedule chip text`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(resolvedFg(requireEl(schedBtn, "ha-icon"), schedBg), schedBg),
        `${modeLabel} active schedule chip icon`,
      ).toBeGreaterThanOrEqual(3.0);

      schedBtn.click();
      await vi.waitFor(() => {
        expect(callService).toHaveBeenCalledWith("switch", "turn_off", {
          entity_id: "switch.living_time_program",
        });
      });

      // Intensive-active sub-label also preserves >= 4.5:1 contrast.
      push(
        makeBrowserRoomPayload({
          intensive_active: true,
          preset_intensive_airflow: 80,
          preset_intensive_duration: 15,
          time_program_active: false,
          time_program_entity_id: "switch.living_time_program",
          alerts: [],
        }),
      );
      await wide.card.updateComplete;
      const activeIntensive = requireEl(wide.card.shadowRoot, ".mv-intensive-btn.is-active");
      const intBg = resolvedBg(activeIntensive, wide.cardBg);
      expect(
        contrastRatio(resolvedFg(requireEl(activeIntensive, ".mv-preset-sub"), intBg), intBg),
        `${modeLabel} active intensive sub-label contrast`,
      ).toBeGreaterThanOrEqual(4.5);

      // Unsynced preset airflows cleanly collapse back to single-line pills.
      push(
        makeBrowserRoomPayload({
          preset_low_airflow: null,
          preset_medium_airflow: null,
          preset_high_airflow: null,
          preset_intensive_airflow: null,
          preset_intensive_duration: null,
          alerts: [],
        }),
      );
      await wide.card.updateComplete;
      expect(wide.card.shadowRoot?.querySelector(".mv-preset-btn.is-two-line")).toBeNull();
      expect(wide.card.shadowRoot?.querySelector(".mv-preset-sub")).toBeNull();

      wide.cleanup();
    }

    // 2. Plain unit (ii_plain) mode menu, active app-program exit during 0/0 pause, and zero duplicate aria-checked.
    const plainCallService = vi.fn(async () => ({}));
    const { hass: plainHass, push: pushPlain } = makeSubHass(
      makeBrowserRoomPayload({
        name: "Büro",
        profile_label: "M-WRG-II",
        operation_mode: "manual",
        operation_mode_options: ["inactive", "interval", "night_ventilation"],
        sensor_control_options: [],
        preset_mode: "medium",
        supports_humidity: false,
        supports_co2: false,
        supports_voc: false,
        supports_hrv: false,
        time_program_active: true,
        time_program_entity_id: "switch.office_time_program",
        alerts: [],
      }),
      { callService: plainCallService },
    );

    const plain = await mountCard<MeltemRoomCard>({
      tag: "mv-browser-room-card",
      width: 480,
      height: 800,
      config: { unit: "slave_4", layout: "full", show_header: true },
      hass: plainHass,
      waitForSelector: ".mv-mode-trigger",
    });

    const plainTrigger = requireEl<HTMLButtonElement>(plain.card.shadowRoot, ".mv-mode-trigger");
    plainTrigger.click();
    await plain.card.updateComplete;
    const plainItems = Array.from(
      plain.card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mv-mode-menu .mv-menu-item") ??
        [],
    );
    expect(plainItems).toHaveLength(3);
    expect(plain.card.shadowRoot?.querySelector(".mv-mode-menu hr.mv-menu-divider")).toBeNull();
    plainItems[1].click();
    await vi.waitFor(() => {
      expect(plainCallService).toHaveBeenCalledWith("select", "select_option", {
        entity_id: "select.living_mode",
        option: "interval",
      });
    });
    await vi.waitFor(() => {
      expect(plainTrigger.disabled).toBe(false);
    });

    // Interval running in 0/0 pause phase: only Interval is checked, clicking Manual sends "inactive",
    // and Power stays enabled to turn off.
    plainCallService.mockClear();
    pushPlain(
      makeBrowserRoomPayload({
        name: "Büro",
        profile_label: "M-WRG-II",
        operation_mode: "interval",
        operation_mode_options: ["inactive", "interval", "night_ventilation"],
        sensor_control_options: [],
        preset_mode: "medium",
        supply_level: 0,
        extract_level: 0,
        supply_measured: 0,
        extract_measured: 0,
        time_program_active: true,
        time_program_entity_id: "switch.office_time_program",
        alerts: [],
      }),
    );
    await plain.card.updateComplete;
    plainTrigger.click();
    await plain.card.updateComplete;
    const checkedNow = Array.from(
      plain.card.shadowRoot?.querySelectorAll<HTMLButtonElement>(
        '.mv-mode-menu .mv-menu-item[aria-checked="true"]',
      ) ?? [],
    );
    expect(checkedNow).toHaveLength(1);
    expect(checkedNow[0].textContent?.trim()).toBe("Intervall");

    requireEl<HTMLButtonElement>(plain.card.shadowRoot, ".mv-mode-menu .mv-menu-item").click();
    await vi.waitFor(() => {
      expect(plainCallService).toHaveBeenCalledWith("select", "select_option", {
        entity_id: "select.living_mode",
        option: "inactive",
      });
    });
    await vi.waitFor(() => {
      expect(plainTrigger.disabled).toBe(false);
    });

    plainCallService.mockClear();
    requireEl<HTMLButtonElement>(plain.card.shadowRoot, ".mv-power-btn").click();
    await vi.waitFor(() => {
      expect(plainCallService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 0, extract_airflow: 0 },
        { device_id: "dev_living" },
      );
    });
    plain.cleanup();

    // 3. 320px reflow (LTR & RTL, full & compact): schedule chip collapses to icon + active dot,
    // 2x2 two-line presets never truncate or overflow, and tile layout omits schedule chip entirely.
    for (const [layout, rtl] of [
      ["full", false],
      ["full", true],
      ["compact", false],
    ] as const) {
      const reflow = await mountCard<MeltemRoomCard>({
        tag: "mv-browser-room-card",
        width: 320,
        height: 900,
        rtl,
        config: { unit: "slave_2", layout, show_header: true, navigation_path: "room-slave-2" },
        hass: makeBrowserHass(
          makeBrowserRoomPayload({
            name: "Wohn-/Esszimmer Obergeschoss",
            operation_mode: "temperature_program",
            preset_low_airflow: 10,
            preset_medium_airflow: 30,
            preset_high_airflow: 60,
            preset_intensive_airflow: 80,
            preset_intensive_duration: 15,
            time_program_active: true,
            time_program_entity_id: "switch.living_time_program",
            alerts: [],
          }),
        ),
        waitForSelector: ".mv-schedule-chip",
      });

      assertNoOverflow(reflow.haCard, `room-reflow-320:${layout}${rtl ? ":rtl" : ""}`);
      const compactSched = requireEl<HTMLButtonElement>(
        reflow.card.shadowRoot,
        ".mv-schedule-chip",
      );
      expectTouchTarget(compactSched, 24, `320px schedule chip (${layout})`);
      expect(getComputedStyle(requireEl(compactSched, ".mv-schedule-label")).display).toBe("none");
      const dotEl = requireEl(compactSched, ".mv-schedule-dot");
      expect(getComputedStyle(dotEl).display).not.toBe("none");
      expect(dotEl.getBoundingClientRect().width).toBeGreaterThanOrEqual(5);
      expect(compactSched.getAttribute("aria-label")).toContain("Wochenzeitprogramm");

      const reflowPresets = Array.from(
        reflow.card.shadowRoot?.querySelectorAll<HTMLButtonElement>(
          ".mv-controls-row .mv-preset-btn",
        ) ?? [],
      );
      expect(reflowPresets).toHaveLength(4);
      for (const btn of reflowPresets) {
        const sub = requireEl(btn, ".mv-preset-sub");
        expect(sub.scrollWidth).toBeLessThanOrEqual(sub.clientWidth + 1);
      }
      reflow.cleanup();
    }

    // Tile layout omits the schedule chip even when time_program_entity_id is populated.
    const tileNoSched = await mountCard<MeltemRoomCard>({
      tag: "mv-browser-room-card",
      width: 360,
      hostWidth: 220,
      height: 400,
      config: { unit: "slave_2", layout: "tile" },
      hass: makeBrowserHass(
        makeBrowserRoomPayload({
          time_program_active: true,
          time_program_entity_id: "switch.living_time_program",
        }),
      ),
      waitForSelector: ".mv-room-card.is-tile",
    });
    expect(tileNoSched.card.shadowRoot?.querySelector(".mv-schedule-chip")).toBeNull();
    assertNoOverflow(tileNoSched.haCard, "room-tile-no-schedule@220");
    tileNoSched.cleanup();

    // 4. Reduced motion stops transitions and pending pulse animation on the schedule chip.
    await commands.setReducedMotion("reduce");
    try {
      const reduced = await mountCard<MeltemRoomCard>({
        tag: "mv-browser-room-card",
        width: 520,
        height: 600,
        config: { unit: "slave_2", layout: "full", show_header: true },
        hass: makeBrowserHass(
          makeBrowserRoomPayload({
            time_program_active: true,
            time_program_entity_id: "switch.living_time_program",
            time_program_write_status: "pending",
            alerts: [],
          }),
        ),
        waitForSelector: ".mv-schedule-chip.mv-pending-pulse",
      });
      const schedPending = requireEl(reduced.card.shadowRoot, ".mv-schedule-chip.mv-pending-pulse");
      expect(getComputedStyle(schedPending).transitionDuration).toBe("0s");
      expect(getComputedStyle(schedPending).animationName).toBe("none");
      reduced.cleanup();
    } finally {
      await commands.setReducedMotion("no-preference");
    }
  });
});
