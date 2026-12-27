import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import type { MeltemCrossVentilationCard } from "../../src/cards/cross_vent/cross-vent-card.ts";
import type { MeltemHouseControlCard } from "../../src/cards/house/house-card.ts";
import type { MeltemRoomCard } from "../../src/cards/room/room-card.ts";
import type { MeltemSystemHealthCard } from "../../src/cards/system_health/system-health-card.ts";
import type { MeltemTooltip } from "../../src/components/tooltip.ts";
import type { RoomOverviewPayload } from "../../src/generated/ws_types.ts";
import { makeActiveCrossVentilation, makeAlertItem } from "../helpers/fixtures.ts";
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

function expectPrimaryBlueHoverBorder(el: Element, borderBefore: string, label: string): void {
  const borderAfter = getComputedStyle(el).borderColor;
  expect(borderAfter, `${label} hover border changed`).not.toBe(borderBefore);
  const [r, g, b, a] = parseRgba(borderAfter);
  expect(a, `${label} hover border alpha`).toBeGreaterThan(0);
  expect(r, `${label} hover border red`).toBeLessThan(30);
  expect(g, `${label} hover border green`).toBeGreaterThan(140);
  expect(b, `${label} hover border blue`).toBeGreaterThan(220);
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
      // and no redundant tooltip or title attribute on the link toggle.
      const linkBtn = card.shadowRoot?.querySelector(".mv-link-toggle");
      expect(card.shadowRoot?.querySelector(".mv-hero-actions mv-tooltip")).toBeNull();
      expect(linkBtn?.getAttribute("title")).toBeNull();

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
          const dehumBtn = requireEl(dehumWrap, "button.mv-metric-item");
          const dehumTip = requireEl(
            requireEl<MeltemTooltip>(dehumWrap, "mv-tooltip").shadowRoot,
            "button.mv-tip-btn",
          );
          expect(
            dehumTip.getBoundingClientRect().left - dehumBtn.getBoundingClientRect().right,
          ).toBeGreaterThanOrEqual(7);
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
        // Title button meets >= 24px touch target floor and polymorphic button.mv-alert-row spans card width.
        expectTouchTarget(rectOf(card.shadowRoot, ".mv-room-title-btn"), 24, "room title button");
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

    // Wrapped .mv-hero-actions stays right-aligned at 360px split layout.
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
      waitForSelector: ".mv-hero-actions",
    });
    const heroRowRect = rectOf(mobSplit.card.shadowRoot, ".mv-hero-row");
    const heroActRect = rectOf(mobSplit.card.shadowRoot, ".mv-hero-actions");
    expect(Math.abs(heroActRect.right - heroRowRect.right)).toBeLessThanOrEqual(2);
    mobSplit.cleanup();

    // Transient write status (including .mv-confirm-enter) + coupled/split + mode badge transitions produce 0px vertical CLS at 360px.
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
        ".mv-preset-segmented .mv-seg-btn",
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
    expect(Math.abs(toolbarEl.getBoundingClientRect().top - baselineTop)).toBeLessThanOrEqual(1);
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
    expect(Math.abs(toolbarEl.getBoundingClientRect().top - baselineTop)).toBeLessThanOrEqual(1);
    assertNoOverflow(cls.haCard, "room-cls-confirm@360");
    pushRoom(
      makeBrowserRoomPayload({
        name: "Wohn-/Esszimmer",
        write_status: null,
        operation_mode: "humidity_control",
        airflow_linked: false,
        supply_level: 60,
        extract_level: 40,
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
        alerts: [],
      }),
    );
    await cls.card.updateComplete;
    expect(cls.card.shadowRoot?.querySelector(".mv-slider-group.is-split")).toBeNull();
    expect(Math.abs(toolbarEl.getBoundingClientRect().top - baselineTop)).toBeLessThanOrEqual(1);
    cls.cleanup();

    // Verify split hero baseline alignment (45 ↑ / 50 ↓ m³/h [−5 m³/h]) and per-row measured readout (Gem. 50)
    const baseline = await mountCard<MeltemRoomCard>({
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
      waitForSelector: ".mv-slider-measured-val",
    });
    const textBottom = (el: Element): number => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node: Node | null = walker.nextNode();
      while (node && !(node.textContent ?? "").trim()) {
        node = walker.nextNode();
      }
      if (!node) {
        throw new Error(`Expected non-empty text node inside <${el.tagName.toLowerCase()}>`);
      }
      const range = document.createRange();
      range.selectNodeContents(node);
      return range.getBoundingClientRect().bottom;
    };
    const unitBottom = textBottom(requireEl(baseline.card.shadowRoot, ".mv-hero-unit"));
    const balanceChipEl = requireEl(baseline.card.shadowRoot, ".mv-balance-chip");
    const chipBottom = textBottom(requireEl(balanceChipEl, "span:not(.mv-sr-only)"));
    expect(Math.abs(chipBottom - unitBottom)).toBeLessThanOrEqual(2);
    expect(baseline.card.shadowRoot?.querySelector(".mv-hero-actual")).toBeNull();
    const measuredVals = Array.from(
      baseline.card.shadowRoot?.querySelectorAll<HTMLElement>(".mv-slider-measured-val") ?? [],
    );
    expect(measuredVals).toHaveLength(1);
    expect(measuredVals[0].textContent?.trim()).toBe("Gem. 50");
    expect(Number.parseFloat(getComputedStyle(measuredVals[0]).fontSize)).toBeGreaterThanOrEqual(
      12,
    );
    // Compact layout omits the extra note row to preserve 0px CLS on Overview cards.
    expect(baseline.card.shadowRoot?.querySelector(".mv-measured-note")).toBeNull();
    assertNoOverflow(baseline.haCard, "room-card measured divergence@520");
    baseline.cleanup();

    // WCAG 2.1 AA contrast & semantic hover preservation on active controls and toned metric pills.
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

      const segBg = resolvedBg(
        requireEl(styled.card.shadowRoot, ".mv-sensor-segmented"),
        styled.cardBg,
      );
      const activeSensorBtn = requireEl(
        styled.card.shadowRoot,
        ".mv-sensor-segmented .mv-seg-btn.is-active",
      );
      const sensorBtnBg = resolvedBg(activeSensorBtn, segBg);
      expect(
        contrastRatio(resolvedFg(requireEl(activeSensorBtn, "ha-icon"), sensorBtnBg), sensorBtnBg),
        `${mode} active sensor icon`,
      ).toBeGreaterThanOrEqual(3.0);

      const intensiveBtn = requireEl(styled.card.shadowRoot, ".mv-intensive-btn.is-active");
      const intensiveBg = resolvedBg(intensiveBtn, styled.cardBg);
      expect(
        contrastRatio(resolvedFg(requireEl(intensiveBtn, "ha-icon"), intensiveBg), intensiveBg),
        `${mode} active intensive icon`,
      ).toBeGreaterThanOrEqual(3.0);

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
        await assertHoverPreservesStyles(warnMetric, "Light warn metric");
      }

      styled.cleanup();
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

      // Narrow tile breakpoint (<= 290px) scales .mv-tile-icon ha-icon layout to 17x17px and keeps rotated bounds inside .mv-tile-icon.
      if (sc.hostWidth === 248) {
        const tileIconBox = rectOf(card.shadowRoot, ".mv-tile-icon");
        const iconEl = requireEl<HTMLElement>(card.shadowRoot, ".mv-tile-icon ha-icon");
        expect(iconEl.offsetWidth).toBe(17);
        expect(iconEl.offsetHeight).toBe(17);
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
    expect(Math.abs(tileSliderEl.getBoundingClientRect().top - sliderBaseTop)).toBeLessThanOrEqual(
      1,
    );
    pushTile(makeBrowserRoomPayload({ write_status: null, operation_mode: "manual", alerts: [] }));
    await clsTile.card.updateComplete;
    expect(clsTile.card.shadowRoot?.querySelector(".mv-tile-mode-chip.is-write")).toBeNull();
    expect(Math.abs(tileSliderEl.getBoundingClientRect().top - sliderBaseTop)).toBeLessThanOrEqual(
      1,
    );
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
    await withHover(
      errAlertBtn,
      () => {
        const [er, eg, eb, ea] = parseRgba(getComputedStyle(errAlertBtn).borderColor);
        expect(ea).toBeGreaterThan(0);
        expect(er).toBeGreaterThan(180);
        expect(er).toBeGreaterThan(eb * 2);
        expect(eg).toBeLessThan(120);
      },
      "tile error alert",
    );
    errTile.cleanup();
  });

  it("meltem-house-control-card renders desktop 2-zone split, architectural house strip, mobile stacked layout, full-width drawers, filter-soon chip, tooltip, RTL, and 0px CLS cleanly", async () => {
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

      // Extract capacity bar anchors to outer edge in horizontal 3-col strip and inner start edge on stacked 360px mobile.
      const extractTrackRect = rectOf(card.shadowRoot, ".mv-flow-cell.is-extract .mv-flow-track");
      const extractFillRect = rectOf(
        card.shadowRoot,
        ".mv-flow-cell.is-extract .mv-flow-fill.is-extract",
      );
      if (extractFillRect.width > 0) {
        if (width >= 480) {
          if (rtl) {
            expect(Math.abs(extractFillRect.left - extractTrackRect.left)).toBeLessThanOrEqual(1.5);
          } else {
            expect(Math.abs(extractFillRect.right - extractTrackRect.right)).toBeLessThanOrEqual(
              1.5,
            );
          }
        } else if (rtl) {
          expect(Math.abs(extractFillRect.right - extractTrackRect.right)).toBeLessThanOrEqual(1.5);
        } else {
          expect(Math.abs(extractFillRect.left - extractTrackRect.left)).toBeLessThanOrEqual(1.5);
        }
      }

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

      if (width <= 480) {
        // Secondary presets form a balanced 2-column grid (Auto/Intensive on row 2, Custom/All off on row 3).
        const sensorBtn = requireEl(card.shadowRoot, ".mv-preset-sensor").getBoundingClientRect();
        const intensiveBtn = requireEl(
          card.shadowRoot,
          ".mv-preset-intensive",
        ).getBoundingClientRect();
        const customBtn = requireEl(card.shadowRoot, ".mv-preset-custom").getBoundingClientRect();
        const offBtn = requireEl(card.shadowRoot, ".mv-preset-off").getBoundingClientRect();
        expect(Math.abs(sensorBtn.top - intensiveBtn.top)).toBeLessThanOrEqual(1);
        expect(Math.abs(customBtn.top - offBtn.top)).toBeLessThanOrEqual(1);
        expect(Math.abs(customBtn.width - offBtn.width)).toBeLessThanOrEqual(1.5);
      }

      if (rtl) {
        expect(getComputedStyle(houseSvg).transform).toBe("matrix(-1, 0, 0, 1, 0, 0)");
        expect(getComputedStyle(requireEl(card.shadowRoot, ".mv-hf-overlay")).transform).toBe(
          "none",
        );
      }

      // Cross-vent link meets >= 24x24px WCAG 2.5.8 touch target floor
      expectTouchTarget(rectOf(card.shadowRoot, ".mv-house-cv-link"), 24, `${scLabel} cv-link`);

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

      // Open All Off confirm bar & Custom slider panel -> panel reveal settles to transform: none,
      // custom chevron preserves -1px vertical optical alignment, zero overflow, full-width below desktop split
      const customChevron = requireEl(card.shadowRoot, ".mv-preset-custom .mv-disclosure-chevron");
      expect(getComputedStyle(customChevron).transform).toBe("matrix(1, 0, 0, 1, 0, -1)");

      requireEl<HTMLButtonElement>(card.shadowRoot, ".mv-preset-off").click();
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

      requireEl<HTMLButtonElement>(card.shadowRoot, ".mv-preset-custom").click();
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
      expect(getComputedStyle(customChevron).transform).toBe("matrix(-1, 0, 0, -1, 0, -1)");
      assertNoOverflow(haCard, `${scLabel} custom panel`);
      if (width >= 900) {
        expect(customPanel.getBoundingClientRect().width).toBeGreaterThan(actionsRect.width);
      }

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

    // Dual balance half-bars & flow bars handle 0%/balanced -> extract-dominant -> supply-dominant in LTR & RTL.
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
      const supFill = requireEl(bal.card.shadowRoot, ".mv-flow-fill.is-supply");
      const extFill = requireEl(bal.card.shadowRoot, ".mv-flow-fill.is-extract");
      const negFill = requireEl(bal.card.shadowRoot, ".mv-balance-fill.dir-negative");
      const posFill = requireEl(bal.card.shadowRoot, ".mv-balance-fill.dir-positive");
      expect(supFill.getBoundingClientRect().width, `${dirLabel} stopped supply`).toBe(0);
      expect(extFill.getBoundingClientRect().width, `${dirLabel} stopped extract`).toBe(0);
      expect(negFill.getBoundingClientRect().width, `${dirLabel} balanced neg`).toBe(0);
      expect(posFill.getBoundingClientRect().width, `${dirLabel} balanced pos`).toBe(0);
      expect(getComputedStyle(supFill).transitionDuration).toBe("0.22s");
      expect(getComputedStyle(negFill).transitionDuration).toBe("0.22s");

      pushBal(
        makeBrowserHousePayload({
          total_supply_air_flow: 80,
          total_extract_air_flow: 180,
          total_airflow_balance: -100,
        }),
      );
      await bal.card.updateComplete;
      for (const el of [supFill, extFill, negFill, posFill]) {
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

    // Flow strip supply icon, fill bars, and balance center tick meet WCAG 1.4.11 (>= 3.0:1) on Light cards.
    const subtleBg = resolvedBg(requireEl(card.shadowRoot, ".mv-house-kpis"), cardBg);
    const supplyIcon = requireEl(card.shadowRoot, ".mv-flow-head.is-supply ha-icon");
    expect(
      contrastRatio(resolvedFg(supplyIcon, subtleBg), subtleBg),
      "Light supply head icon contrast",
    ).toBeGreaterThanOrEqual(3.0);

    const trackBg = resolvedBg(requireEl(card.shadowRoot, ".mv-flow-track"), subtleBg);
    expect(
      contrastRatio(
        resolvedBg(requireEl(card.shadowRoot, ".mv-flow-fill.is-supply"), trackBg),
        trackBg,
      ),
      "Light supply fill contrast",
    ).toBeGreaterThanOrEqual(3.0);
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

    // Active Intensive stays warm orange with >= 3.0:1 contrast and keeps its tint on hover.
    const intensiveBtn = requireEl<HTMLButtonElement>(
      card.shadowRoot,
      ".mv-preset-intensive.is-active",
    );
    const intensiveBg = resolvedBg(intensiveBtn, cardBg);
    const intensiveRgb = resolvedFg(requireEl(intensiveBtn, "ha-icon"), intensiveBg);
    expect(intensiveRgb[0]).toBeGreaterThan(170);
    expect(intensiveRgb[1]).toBeGreaterThan(70);
    expect(intensiveRgb[2]).toBeLessThan(30);
    expect(
      contrastRatio(intensiveRgb, intensiveBg),
      "Light intensive icon contrast",
    ).toBeGreaterThanOrEqual(3.0);
    await withHover(
      intensiveBtn,
      () => {
        const [ihr, , ihb] = compositeOver(
          parseRgba(getComputedStyle(intensiveBtn).borderColor),
          cardBg,
        );
        expect(ihr).toBeGreaterThan(ihb * 2);
      },
      "house intensive preset",
    );

    // Active Sensor uses WCAG-safe supply accent (--mv-supply-accent) and keeps blue tint on hover.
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
      expect(card.shadowRoot?.querySelector(".mv-preset-sensor.is-active")).not.toBeNull();
    });
    const sensorBtn = requireEl<HTMLButtonElement>(card.shadowRoot, ".mv-preset-sensor.is-active");
    const sensorBg = resolvedBg(sensorBtn, cardBg);
    const sensorRgb = resolvedFg(requireEl(sensorBtn, "ha-icon"), sensorBg);
    expect(sensorRgb[2]).toBeGreaterThan(150);
    expect(sensorRgb[2]).toBeGreaterThan(sensorRgb[0] * 4);
    expect(contrastRatio(sensorRgb, sensorBg), "Light sensor icon contrast").toBeGreaterThanOrEqual(
      3.0,
    );
    await withHover(
      sensorBtn,
      () => {
        const [shr, , shb] = compositeOver(
          parseRgba(getComputedStyle(sensorBtn).borderColor),
          cardBg,
        );
        expect(shb).toBeGreaterThan(shr);
      },
      "house sensor preset",
    );

    // Active All-Off uses neutral grey (--secondary-text-color = #727272) and avoids IACVT without HA vars.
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
    expect(offRgb).toEqual([114, 114, 114]);
    expect(contrastRatio(offRgb, offBg), "Light all-off icon contrast").toBeGreaterThanOrEqual(3.0);
    await withRemovedCssVar("--secondary-text-color", () => {
      expect(parseRgba(getComputedStyle(offBtn).borderColor)[3]).toBeGreaterThan(0);
      expect(parseRgba(getComputedStyle(offBtn).backgroundColor)[3]).toBeGreaterThan(0);
    });

    // Hovering a destructive .mv-btn-secondary.is-danger button stays red (#db4437), not primary blue.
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
    await withHover(
      dangerBtn,
      () => {
        const [dr, dg, db] = compositeOver(
          parseRgba(getComputedStyle(dangerBtn).borderColor),
          cardBg,
        );
        expect(dr).toBeGreaterThan(180);
        expect(dr).toBeGreaterThan(db * 2);
        expect(dg).toBeLessThan(120);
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

      // 360px mobile stacks house above side-by-side Supply/Extract totals
      if (width === 360 && !dark && !rtl) {
        const houseRect = rectOf(card.shadowRoot, ".mv-cv-stage-house");
        const stageSupRect = rectOf(card.shadowRoot, ".mv-cv-stage-side.is-supply");
        const stageExtRect = rectOf(card.shadowRoot, ".mv-cv-stage-side.is-extract");
        expect(stageSupRect.top).toBeGreaterThanOrEqual(houseRect.bottom - 1);
        expect(Math.abs(stageSupRect.top - stageExtRect.top)).toBeLessThanOrEqual(2);
      }

      // Split-edge 880px: both nested columns <= 440px -> role group spans column width and footer returns stack cleanly
      if (width === 880) {
        const unitsCol = rectOf(card.shadowRoot, ".mv-cv-units-col");
        const roleGroup = rectOf(card.shadowRoot, ".mv-cv-role-group");
        expect(roleGroup.width).toBeGreaterThanOrEqual(unitsCol.width - 2);
        const returnsStyle = getComputedStyle(requireEl(card.shadowRoot, ".mv-cv-footer-returns"));
        expect(returnsStyle.display).toBe("flex");
        expect(returnsStyle.flexDirection).toBe("column");
      }

      // Desktop 2-col footer stacks cleanly with start-edge alignment & 3-column horizontal stage
      if (width === 1280) {
        const startRect = rectOf(card.shadowRoot, ".mv-cv-start-btn");
        const returnsRect = rectOf(card.shadowRoot, ".mv-cv-footer-returns");
        expect(Math.abs(startRect.left - returnsRect.left)).toBeLessThanOrEqual(2);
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
        ).toBe("matrix(-1, 0, 0, 1, 0, -1)");
        expect(
          getComputedStyle(requireEl(card.shadowRoot, ".mv-cv-role-btn.role-extract ha-icon"))
            .transform,
        ).toBe("matrix(-1, 0, 0, 1, 0, -1)");
      }

      expect(card.shadowRoot?.querySelector(".mv-cv-sensor-btn")).not.toBeNull();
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

      // Save favorite -> WCAG >= 24x24px touch targets + RTL mirroring + 0px overflow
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
      cleanup();
    }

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

      // Hovering active balance switch & active supply role button preserves semantic background tints
      if (!dark) {
        const balanceBtn = requireEl<HTMLButtonElement>(
          card.shadowRoot,
          ".mv-cv-balance-btn.is-active",
        );
        await assertHoverPreservesStyles(balanceBtn, "Light active balance switch", {
          checkBorder: false,
        });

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
    // 1. Room card: active power & link icon buttons (.mv-power-btn.is-on, .mv-link-toggle.is-linked)
    // and active segmented preset button (.mv-seg-btn.is-active)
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

    const powerOnBtn = requireEl<HTMLButtonElement>(room.card.shadowRoot, ".mv-power-btn.is-on");
    const linkOnBtn = requireEl<HTMLButtonElement>(
      room.card.shadowRoot,
      ".mv-link-toggle.is-linked",
    );
    const navBtn = requireEl<HTMLButtonElement>(room.card.shadowRoot, ".mv-nav-btn");
    const activeSeg = requireEl<HTMLButtonElement>(
      room.card.shadowRoot,
      ".mv-preset-segmented .mv-seg-btn.is-active",
    );
    const idleSeg = requireEl<HTMLButtonElement>(
      room.card.shadowRoot,
      ".mv-preset-segmented .mv-seg-btn:not(.is-active)",
    );

    await assertHoverPreservesStyles(powerOnBtn, "room active power button");
    await assertHoverPreservesStyles(linkOnBtn, "room active link button");

    navBtn.style.transition = "none";
    const navBorderBefore = getComputedStyle(navBtn).borderColor;
    await withHover(
      navBtn,
      () => {
        expectPrimaryBlueHoverBorder(navBtn, navBorderBefore, "room nav button");
      },
      "room nav button",
    );

    expect(parseRgba(getComputedStyle(activeSeg).backgroundColor).slice(0, 3)).toEqual([
      255, 255, 255,
    ]);
    await assertHoverPreservesStyles(activeSeg, "room active preset segment", {
      checkBorder: false,
    });

    idleSeg.style.transition = "none";
    const idleSegBgBefore = getComputedStyle(idleSeg).backgroundColor;
    await withHover(
      idleSeg,
      () => {
        expect(getComputedStyle(idleSeg).backgroundColor).not.toBe(idleSegBgBefore);
      },
      "room idle preset segment",
    );
    room.cleanup();

    // 2. House card: status chips (button.mv-chip.is-warn & .is-error) vs neutral button.mv-chip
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

    const [wr, wg, wb, wa] = parseRgba(getComputedStyle(warnChip).borderColor);
    expect(wa).toBeGreaterThan(0);
    expect(wr).toBeGreaterThan(200);
    expect(wg).toBeGreaterThan(120);
    expect(wb).toBeLessThan(40);
    await assertHoverPreservesStyles(warnChip, "house warn chip");

    const [er, eg, eb, ea] = parseRgba(getComputedStyle(errorChip).borderColor);
    expect(ea).toBeGreaterThan(0);
    expect(er).toBeGreaterThan(180);
    expect(eg).toBeLessThan(100);
    expect(eb).toBeLessThan(80);
    await assertHoverPreservesStyles(errorChip, "house error chip");

    neutralChip.style.transition = "none";
    const neutralChipBorderBefore = getComputedStyle(neutralChip).borderColor;
    await withHover(
      neutralChip,
      () => {
        expectPrimaryBlueHoverBorder(neutralChip, neutralChipBorderBefore, "house neutral chip");
      },
      "house neutral chip",
    );
    house.cleanup();

    // 3. System Health card: button.mv-kpi-tile.is-warn vs neutral button.mv-kpi-tile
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

    const [tr, tg, tb, ta] = parseRgba(getComputedStyle(warnTile).borderColor);
    expect(ta).toBeGreaterThan(0);
    expect(tr).toBeGreaterThan(200);
    expect(tg).toBeGreaterThan(120);
    expect(tb).toBeLessThan(40);
    await assertHoverPreservesStyles(warnTile, "system health warn tile");

    neutralTile.style.transition = "none";
    const neutralTileBgBefore = getComputedStyle(neutralTile).backgroundColor;
    const neutralTileBorderBefore = getComputedStyle(neutralTile).borderColor;
    await withHover(
      neutralTile,
      () => {
        expect(getComputedStyle(neutralTile).backgroundColor).not.toBe(neutralTileBgBefore);
        expectPrimaryBlueHoverBorder(
          neutralTile,
          neutralTileBorderBefore,
          "system health neutral tile",
        );
      },
      "system health neutral tile",
    );
    health.cleanup();
  });
});
