import { describe, expect, it, vi } from "vitest";
import { commands, userEvent } from "vitest/browser";

import type { MeltemClimateChartCard } from "../../src/cards/climate_chart/climate-chart-card.ts";
import type { MeltemClimateMatrixCard } from "../../src/cards/climate_matrix/climate-matrix-card.ts";
import type { MeltemFilterMaintenanceCard } from "../../src/cards/filters/filter-maintenance-card.ts";
import type { MeltemHeatRecoveryCard } from "../../src/cards/hrv/hrv-card.ts";
import type { MeltemTooltip } from "../../src/components/tooltip.ts";
import type { RoomOverviewPayload } from "../../src/generated/ws_types.ts";
import type { HassWebSocketMessage, HomeAssistant } from "../../src/types.ts";
import {
  makeClimateCompareUnit,
  makeClimateMatrixUnit,
  makeFilterHistoryEntry,
  makeFilterMaintenanceItem,
  makeFilterReferenceGuide,
  makeFilterReferenceItem,
  makeHouseClimateHistoryMeta,
} from "../helpers/fixtures.ts";
import {
  assertNoOverflow,
  type BrowserCardElement,
  type BrowserCardTag,
  compositeOver,
  contrastRatio,
  makeBrowserChartMeta,
  makeBrowserFilterPayload,
  makeBrowserHass,
  makeBrowserMatrixPayload,
  makeBrowserMultiRoomMeta,
  makeBrowserRoomPayload,
  mountCard,
  parseRgba,
  type RgbColor,
  requireShadowRoot,
  setupBrowserSuite,
  TEST_NOW_MS,
} from "./browser_helpers.ts";

setupBrowserSuite();

function requireEl<T extends Element = HTMLElement>(
  root: ParentNode,
  selector: string,
  label?: string,
): T {
  const el = root.querySelector<T>(selector);
  if (!el) {
    throw new Error(
      label ? `Expected "${selector}" (${label}) to exist` : `Expected "${selector}" to exist`,
    );
  }
  return el;
}

/** Parse a computed CSS opacity string without treating `"0"` as `1`. */
function parseComputedOpacity(raw: string): number {
  const trimmed = raw.trim();
  if (!trimmed) return 1;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : 1;
}

function compositeCssOver(cssColor: string, bg: RgbColor, extraOpacity = 1): RgbColor {
  return compositeOver(parseRgba(cssColor), bg, extraOpacity);
}

function expectContrastAtLeast(
  fgCss: string,
  bg: RgbColor,
  minRatio: number,
  label: string,
  extraOpacity = 1,
): void {
  const fgRgb = compositeCssOver(fgCss, bg, extraOpacity);
  expect(contrastRatio(fgRgb, bg), label).toBeGreaterThanOrEqual(minRatio);
}

function extractCssColor(raw: string, label: string): string {
  const match = /(?:rgba?|color|oklab|oklch|lab|lch)\([^)]+\)/.exec(raw);
  if (!match) {
    throw new Error(`Expected CSS color inside "${raw}" (${label})`);
  }
  return match[0];
}

function collectRowInteractiveTargets(row: HTMLElement): HTMLElement[] {
  const targets: HTMLElement[] = [];
  for (const el of row.querySelectorAll<HTMLElement>(
    "a.cm-room-link, button.cm-room-link, button.cm-val-btn",
  )) {
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) targets.push(el);
  }
  for (const tip of row.querySelectorAll<HTMLElement>("mv-tooltip")) {
    const btn = tip.shadowRoot?.querySelector<HTMLElement>("button.mv-tip-btn");
    if (!btn) continue;
    const r = btn.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) targets.push(btn);
  }
  return targets;
}

function assertNonOverlappingTargets(targets: readonly HTMLElement[], label: string): void {
  const boxes = targets.map((el) => ({ el, rect: el.getBoundingClientRect() }));
  for (const { el, rect } of boxes) {
    const desc = `<${el.tagName.toLowerCase()} class="${el.className}">`;
    expect(rect.width, `${label} ${desc} width >= 24px`).toBeGreaterThanOrEqual(24);
    expect(rect.height, `${label} ${desc} height >= 24px`).toBeGreaterThanOrEqual(24);
  }
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i].rect;
      const b = boxes[j].rect;
      const overlaps =
        a.left < b.right - 0.5 &&
        a.right > b.left + 0.5 &&
        a.top < b.bottom - 0.5 &&
        a.bottom > b.top + 0.5;
      expect(
        overlaps,
        `${label}: targets <${boxes[i].el.className}> and <${boxes[j].el.className}> must not overlap`,
      ).toBe(false);
    }
  }
}

function readStringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function chartSampleBaseValue(entityId: string): number {
  if (entityId.includes("co2")) return 860;
  if (entityId.includes("outdoor")) return 4.5;
  if (entityId.includes("supply")) return 19.6;
  return 21.8;
}

/**
 * Mount a card without HA root theme CSS variables to verify `color-mix(...)`
 * styles never collapse to IACVT (`transparent`) in standalone contexts.
 */
async function withUnstyledCard<T extends BrowserCardElement>(
  opts: {
    tag: BrowserCardTag;
    width: number;
    config: Record<string, unknown>;
    hass: HomeAssistant;
    waitForSelector: string;
  },
  run: (card: T, root: ShadowRoot) => Promise<void> | void,
): Promise<void> {
  expect(document.documentElement.style.getPropertyValue("--primary-text-color")).toBe("");
  const wrap = document.createElement("div");
  wrap.style.width = `${opts.width}px`;
  const card = document.createElement(opts.tag) as T;
  if (typeof card.setConfig !== "function") {
    throw new Error(`Custom element <${opts.tag}> is not registered as a Meltem card`);
  }
  try {
    card.setConfig(opts.config);
    card.hass = opts.hass;
    wrap.appendChild(card);
    document.body.appendChild(wrap);
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(opts.waitForSelector)).not.toBeNull();
    });
    await card.updateComplete;
    await run(card, requireShadowRoot(card, opts.tag));
  } finally {
    wrap.remove();
  }
}

describe("Meltem telemetry & analytics cards in real Chromium", () => {
  it("meltem-heat-recovery-card SVG schematic matches @container grid at 440/460px boundary, 360px, 760px, 1280px, and 3-col subview widths", async () => {
    const sampleHrvRoom = makeBrowserRoomPayload();
    const scenarios: Array<{
      width: number;
      hostWidth: number;
      dark: boolean;
      rtl: boolean;
      expectNarrow: boolean;
      payload: RoomOverviewPayload;
    }> = [
      {
        width: 360,
        hostWidth: 344,
        dark: false,
        rtl: false,
        expectNarrow: true,
        payload: sampleHrvRoom,
      },
      {
        width: 360,
        hostWidth: 344,
        dark: true,
        rtl: false,
        expectNarrow: true,
        payload: sampleHrvRoom,
      },
      // Container breakpoint boundary pair: 440px host (~408px content box <= 420px) vs 460px host (~428px > 420px)
      {
        width: 460,
        hostWidth: 440,
        dark: false,
        rtl: false,
        expectNarrow: true,
        payload: sampleHrvRoom,
      },
      {
        width: 480,
        hostWidth: 460,
        dark: false,
        rtl: false,
        expectNarrow: false,
        payload: sampleHrvRoom,
      },
      // RTL mirroring (wide + narrow)
      {
        width: 760,
        hostWidth: 744,
        dark: false,
        rtl: true,
        expectNarrow: false,
        payload: sampleHrvRoom,
      },
      {
        width: 360,
        hostWidth: 344,
        dark: false,
        rtl: true,
        expectNarrow: true,
        payload: sampleHrvRoom,
      },
      // Narrow 2-col & wide 4-KPI layout with German "Nicht möglich" + "+10,5 g/m³"
      {
        width: 400,
        hostWidth: 384,
        dark: false,
        rtl: false,
        expectNarrow: true,
        payload: makeBrowserRoomPayload({
          dehumidification_possible: false,
          absolute_humidity_supply_air: 18.2,
          absolute_humidity_extract_air: 7.7,
        }),
      },
      {
        width: 1280,
        hostWidth: 1264,
        dark: false,
        rtl: false,
        expectNarrow: false,
        payload: makeBrowserRoomPayload({
          dehumidification_possible: false,
          absolute_humidity_supply_air: 18.2,
          absolute_humidity_extract_air: 7.7,
          heat_recovery_power_w: 240,
          heat_recovery_energy_kwh: 18.4,
          heat_loss_power_w: 65,
          heat_loss_energy_kwh: 4.2,
        }),
      },
    ];

    // Standalone resolution without HA root theme CSS variables (guards against IACVT in color-mix)
    await withUnstyledCard<MeltemHeatRecoveryCard>(
      {
        tag: "mv-browser-hrv-card",
        width: 480,
        config: { unit: "slave_2", show_header: true },
        hass: makeBrowserHass(sampleHrvRoom),
        waitForSelector: ".mv-hrv-stream-group.is-extract",
      },
      (_card, root) => {
        const extGroup = requireEl<SVGElement>(root, ".mv-hrv-stream-group.is-extract");
        expect(parseRgba(getComputedStyle(extGroup).stroke)[3]).toBeGreaterThan(0);
        const nodeIcon = requireEl(root, ".mv-hrv-node-extract .mv-hrv-node-icon ha-icon");
        expect(parseRgba(getComputedStyle(nodeIcon).color)[3]).toBeGreaterThan(0);
      },
    );

    for (const sc of scenarios) {
      const { card, haCard, cardBg, cleanup } = await mountCard<MeltemHeatRecoveryCard>({
        tag: "mv-browser-hrv-card",
        width: sc.width,
        hostWidth: sc.hostWidth,
        dark: sc.dark,
        rtl: sc.rtl,
        config: { unit: "slave_2", show_header: true },
        hass: makeBrowserHass(sc.payload),
        waitForSelector: ".mv-hrv-svg",
      });

      const root = requireShadowRoot(card, `hrv@${sc.hostWidth}`);
      await card.updateComplete;

      const svg = requireEl<SVGElement>(root, ".mv-hrv-svg", `hrv@${sc.hostWidth}`);
      const rect = svg.getBoundingClientRect();
      expect(rect.width).toBeGreaterThan(150);
      expect(rect.height).toBeGreaterThan(100);
      expect(svg.getAttribute("viewBox")).toBe("0 0 260 156");

      // Dead-center alignment of the 4 outer metrics at y = 42px (top pair) and y = 106px (bottom pair).
      const stageRect = requireEl(root, ".mv-hrv-stage").getBoundingClientRect();
      for (const [sel, expectedY] of [
        [".mv-hrv-node-outdoor", 42],
        [".mv-hrv-node-extract", 42],
        [".mv-hrv-node-exhaust", 106],
        [".mv-hrv-node-supply", 106],
      ] as const) {
        const nr = requireEl(root, sel).getBoundingClientRect();
        const midY = nr.top + nr.height / 2 - stageRect.top;
        expect(
          Math.abs(midY - expectedY),
          `hrv@${sc.hostWidth} ${sel} centered at y=${expectedY}px`,
        ).toBeLessThanOrEqual(2);
      }

      if (sc.rtl) {
        // RTL horizontally flips the SVG while keeping optional scale factor intact.
        expect(getComputedStyle(svg).transform).toMatch(/^matrix\(-/);
      }
      for (const cls of [".mv-hrv-node-outdoor", ".mv-hrv-node-exhaust"]) {
        const icon = requireEl(root, `${cls} .mv-hrv-node-icon ha-icon`);
        expect(getComputedStyle(icon).transform).toBe(
          sc.rtl ? "matrix(-1, 0, 0, 1, 0, 0)" : "none",
        );
      }

      const dehumBtn = requireEl(root, ".mv-hrv-kpi-tile-wrap > button.mv-kpi-tile");
      expect(dehumBtn.getBoundingClientRect().height).toBeGreaterThanOrEqual(40);
      expect(root.querySelectorAll(".mv-hrv-stream-flow")).toHaveLength(12);
      assertNoOverflow(haCard, `hrv@${sc.hostWidth}`);

      // Verify Light & Dark WCAG 2.1 AA contrast on borderless stream metrics, laminar streams, and core badge
      if (sc.width === 360 && !sc.rtl) {
        const mode = sc.dark ? "Dark" : "Light";
        for (const streamCls of [".is-outdoor", ".is-supply", ".is-extract", ".is-exhaust"]) {
          const group = requireEl<SVGElement>(svg, `.mv-hrv-stream-group${streamCls}`);
          expectContrastAtLeast(
            getComputedStyle(group).stroke,
            cardBg,
            3.0,
            `${mode} HRV SVG stream ${streamCls}`,
          );
        }

        const nodes = Array.from(root.querySelectorAll<HTMLElement>(".mv-hrv-node"));
        expect(nodes, `${mode} HRV schematic nodes`).toHaveLength(4);
        for (const node of nodes) {
          const st = getComputedStyle(node);
          expect(st.borderTopStyle, `${mode} HRV node is borderless`).toBe("none");
          const iconSt = getComputedStyle(requireEl(node, ".mv-hrv-node-icon ha-icon"));
          expectContrastAtLeast(
            iconSt.color,
            cardBg,
            3.0,
            `${mode} node stream icon`,
            parseComputedOpacity(iconSt.opacity),
          );
          const subSt = getComputedStyle(requireEl(node, ".mv-hrv-node-sub"));
          expectContrastAtLeast(
            subSt.color,
            cardBg,
            4.5,
            `${mode} node sub text`,
            parseComputedOpacity(subSt.opacity),
          );
          const tempSt = getComputedStyle(requireEl(node, ".mv-hrv-node-temp"));
          expectContrastAtLeast(
            tempSt.color,
            cardBg,
            4.5,
            `${mode} node temp text`,
            parseComputedOpacity(tempSt.opacity),
          );
          expect(
            node.querySelector(".mv-drill-icon"),
            `${mode} HRV node omits drill chevron`,
          ).toBeNull();
        }

        const coreBadge = requireEl(root, ".mv-hrv-core-badge.is-good");
        const coreBadgeSt = getComputedStyle(coreBadge);
        const coreBadgeBg = compositeCssOver(coreBadgeSt.backgroundColor, cardBg);
        const ringArcSt = getComputedStyle(requireEl<SVGElement>(root, ".mv-hrv-ring-arc.is-good"));
        expectContrastAtLeast(ringArcSt.stroke, coreBadgeBg, 3.0, `${mode} core ring .is-good arc`);
        const coreLabelSt = getComputedStyle(requireEl(root, ".mv-hrv-core-label"));
        expectContrastAtLeast(
          coreLabelSt.color,
          coreBadgeBg,
          4.5,
          `${mode} core label`,
          parseComputedOpacity(coreLabelSt.opacity),
        );
      }

      if (sc.width === 360 && !sc.dark && !sc.rtl) {
        expect(root.querySelector(".mv-hrv-zone-status mv-tooltip")).toBeNull();
        const tooltips = Array.from(root.querySelectorAll<MeltemTooltip>("mv-tooltip"));
        expect(tooltips.length).toBeGreaterThanOrEqual(1);
        let kpiTooltipCount = 0;
        for (const tip of tooltips) {
          const btn = requireEl<HTMLButtonElement>(
            requireShadowRoot(tip, "hrv mv-tooltip"),
            "button.mv-tip-btn",
          );
          btn.click();
          await tip.updateComplete;
          expect(tip.hasAttribute("data-open")).toBe(true);
          assertNoOverflow(haCard, "hrv@360 open tooltip");
          if (tip.classList.contains("mv-hrv-kpi-tip")) {
            kpiTooltipCount += 1;
            expect(getComputedStyle(tip).zIndex).toBe("50");
          }
          btn.click();
          await tip.updateComplete;
          expect(tip.hasAttribute("data-open")).toBe(false);
        }
        expect(kpiTooltipCount).toBe(1);
      }

      cleanup();
    }

    // 3-column desktop Climate & HRV subview bounds (340px min & 420px max) with room nav + chart sync buttons
    for (const [hostWidth, dark] of [
      [340, false],
      [420, true],
    ] as const) {
      const { card, haCard, cleanup } = await mountCard<MeltemHeatRecoveryCard>({
        tag: "mv-browser-hrv-card",
        width: 1280,
        hostWidth,
        dark,
        config: {
          unit: "slave_2",
          show_header: true,
          room_navigation_enabled: true,
          chart_sync_enabled: true,
        },
        hass: makeBrowserHass(makeBrowserRoomPayload({ name: "Schlafzimmer Obergeschoss" })),
        waitForSelector: ".mv-hrv-svg",
      });
      const root = requireShadowRoot(card, `hrv-3col@${hostWidth}`);
      await card.updateComplete;
      assertNoOverflow(haCard, `hrv-3col@${hostWidth}`);
      expect(requireEl(root, ".mv-card-title").textContent).toContain("Schlafzimmer Obergeschoss");
      const navRect = requireEl(root, "button.mv-hrv-nav-btn").getBoundingClientRect();
      expect(navRect.width).toBeGreaterThanOrEqual(24);
      expect(navRect.height).toBeGreaterThanOrEqual(24);
      const chartBtnRect = requireEl(root, "button.mv-hrv-chart-btn").getBoundingClientRect();
      expect(chartBtnRect.width).toBeGreaterThanOrEqual(24);
      expect(chartBtnRect.height).toBeGreaterThanOrEqual(24);
      cleanup();
    }
  });

  it("meltem-climate-chart-card renders room SVG trends, RTL select chevron, scrub bounds, 7d X-axis, WCAG contrast, and zero-CLS stale switch cleanly", async () => {
    const sampleChartMeta = makeBrowserChartMeta({ operation_mode: "co2_control" });

    // Standalone resolution without HA root theme CSS variables (guards against IACVT in color-mix)
    await withUnstyledCard<MeltemClimateChartCard>(
      {
        tag: "mv-browser-climate-chart-card",
        width: 360,
        config: {
          unit: "slave_2",
          default_metric: "temp",
          show_unit_selector: true,
          show_header: true,
        },
        hass: makeBrowserHass(async (msg) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") return sampleChartMeta;
          return {
            "sensor.living_extract_temp": [
              { s: "21.0", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
              { s: "21.8", lu: TEST_NOW_MS / 1000 },
            ],
            "sensor.living_supply_temp": [
              { s: "19.0", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
              { s: "19.6", lu: TEST_NOW_MS / 1000 },
            ],
            "sensor.living_outdoor_temp": [
              { s: "4.0", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
              { s: "4.5", lu: TEST_NOW_MS / 1000 },
            ],
          };
        }),
        waitForSelector: ".mc-swatch-area",
      },
      (_card, root) => {
        const sel = requireEl<HTMLSelectElement>(root, "select.mv-select.mc-unit-select");
        expect(parseRgba(getComputedStyle(sel).borderTopColor)[3]).toBeGreaterThan(0);
        const activeTab = requireEl(root, ".mc-tab.is-active");
        const activeTabSt = getComputedStyle(activeTab);
        expect(parseRgba(activeTabSt.backgroundColor)[3]).toBeGreaterThan(0);
        expect(
          parseRgba(extractCssColor(activeTabSt.boxShadow, "unstyled active tab ring"))[3],
        ).toBeGreaterThan(0);
        const swatch = requireEl(root, ".mc-swatch-area");
        expect(parseRgba(getComputedStyle(swatch).borderTopColor)[3]).toBeGreaterThan(0);
      },
    );

    // Wide initial loading skeleton matches 216px plot height (>= 680px container -> 262px total)
    {
      const skel = await mountCard<MeltemClimateChartCard>({
        tag: "mv-browser-climate-chart-card",
        width: 760,
        config: { unit: "slave_2", show_header: true },
        hass: makeBrowserHass(
          () =>
            new Promise(() => {
              // Keep card in initial skeleton loading state.
            }),
        ),
        waitForSelector: ".mc-skel-plot",
      });
      const skelRoot = requireShadowRoot(skel.card, "chart skeleton");
      const skelPlot = requireEl(skelRoot, ".mc-skel-plot");
      expect(skel.haCard.classList.contains("is-chrome-state")).toBe(true);
      expect(requireEl(skelRoot, ".mv-skeleton").getAttribute("role")).toBe("status");
      expect(skelPlot.getBoundingClientRect().height).toBeGreaterThanOrEqual(260);
      skel.cleanup();
    }

    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, true, false],
      [360, false, true],
      [440, false, false],
      [520, false, false],
      [760, false, false],
      [760, true, false],
      [1280, false, false],
    ] as const) {
      let deferAirflow = false;
      const deferredAirflow: { resolve: ((val: Record<string, unknown>) => void) | null } = {
        resolve: null,
      };
      const { card, haCard, cardBg, cleanup } = await mountCard<MeltemClimateChartCard>({
        tag: "mv-browser-climate-chart-card",
        width,
        dark,
        rtl,
        config: {
          unit: "slave_2",
          default_metric: "temp",
          show_unit_selector: true,
          show_header: true,
        },
        hass: makeBrowserHass(async (msg) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") return sampleChartMeta;
          if (msg.type === "recorder/statistics_during_period") {
            const ids = readStringList(msg.statistic_ids);
            const out: Record<string, unknown[]> = {};
            for (const id of ids) {
              const v = chartSampleBaseValue(id);
              out[id] = [
                { start: TEST_NOW_MS - 6 * 86_400_000, mean: v - 1.5, min: v - 2, max: v },
                { start: TEST_NOW_MS - 3 * 86_400_000, mean: v - 0.5, min: v - 1, max: v + 0.5 },
                { start: TEST_NOW_MS - 2 * 3_600_000, mean: v - 0.2, min: v - 1, max: v + 0.5 },
                { start: TEST_NOW_MS - 3_600_000, mean: v, min: v - 0.5, max: v + 0.5 },
              ];
            }
            return out;
          }
          const ids = readStringList(msg.entity_ids);
          if (deferAirflow && ids.some((id) => id.includes("flow"))) {
            return await new Promise<Record<string, unknown>>((resolve) => {
              deferredAirflow.resolve = resolve;
            });
          }
          const out: Record<string, unknown[]> = {};
          for (const id of ids) {
            const v = chartSampleBaseValue(id);
            out[id] = Array.from({ length: 12 }, (_, idx) => ({
              s: String((v - 1 + idx * 0.1).toFixed(1)),
              lu: (TEST_NOW_MS - (22 - idx * 2) * 3_600_000) / 1000,
            }));
          }
          return out;
        }),
        waitForSelector: ".mc-plot-svg",
      });

      const mode = dark ? "Dark" : "Light";
      const root = requireShadowRoot(card, `chart@${width}`);
      const svg = requireEl<SVGElement>(root, ".mc-plot-svg", `chart@${width}`);
      const rect = svg.getBoundingClientRect();
      expect(rect.width).toBeGreaterThan(120);
      expect(rect.height).toBeGreaterThan(width >= 760 ? 200 : 100);
      assertNoOverflow(haCard, `chart@${width}`);

      // Unit selector: pills on wide, native select with RTL chevron & WCAG 1.4.11 border on narrow
      if (width >= 760) {
        expect(root.querySelector(".mc-unit-pills")).not.toBeNull();
      } else {
        const unitSelect = requireEl<HTMLSelectElement>(root, "select.mv-select.mc-unit-select");
        if (rtl) {
          expect(getComputedStyle(unitSelect).backgroundPositionX).toBe("11px");
        } else {
          expect(getComputedStyle(unitSelect).backgroundPositionX).not.toBe("11px");
        }
        if (width === 360 && !rtl) {
          const selSt = getComputedStyle(unitSelect);
          const selBg = compositeCssOver(selSt.backgroundColor, cardBg);
          expectContrastAtLeast(
            selSt.borderTopColor,
            cardBg,
            3.0,
            `${mode} .mv-select border vs card`,
          );
          expectContrastAtLeast(
            selSt.borderTopColor,
            selBg,
            3.0,
            `${mode} .mv-select border vs bg`,
          );
        }
      }

      // Light & Dark WCAG 2.1 AA contrast checks for tabs, floating plot, axes, tonal legend chips, and area swatches
      if ((width === 360 || width === 760) && !rtl) {
        const activeTab = requireEl(root, ".mc-tab.is-active");
        const activeTabSt = getComputedStyle(activeTab);
        expect(activeTabSt.borderTopStyle, `${mode} .mc-tab.is-active uses inset ring`).toBe(
          "none",
        );
        const activeTabBg = compositeCssOver(activeTabSt.backgroundColor, cardBg);
        const activeTabRingColor = extractCssColor(
          activeTabSt.boxShadow,
          `${mode} .mc-tab.is-active inset ring`,
        );
        expectContrastAtLeast(
          activeTabRingColor,
          cardBg,
          3.0,
          `${mode} .mc-tab.is-active ring vs card`,
        );
        expectContrastAtLeast(
          activeTabRingColor,
          activeTabBg,
          3.0,
          `${mode} .mc-tab.is-active ring vs tint`,
        );
        const activeIconSt = getComputedStyle(requireEl(activeTab, ".mc-tab-label ha-icon"));
        expectContrastAtLeast(
          activeIconSt.color,
          activeTabBg,
          3.0,
          `${mode} .mc-tab.is-active icon`,
          parseComputedOpacity(activeIconSt.opacity),
        );

        const inactiveTab = requireEl(root, ".mc-tab:not(.is-active)");
        const inactiveTabBg = compositeCssOver(
          getComputedStyle(inactiveTab).backgroundColor,
          cardBg,
        );
        const inactiveLblSt = getComputedStyle(requireEl(inactiveTab, ".mc-tab-label"));
        expectContrastAtLeast(
          inactiveLblSt.color,
          inactiveTabBg,
          4.5,
          `${mode} inactive .mc-tab-label`,
          parseComputedOpacity(inactiveLblSt.opacity),
        );

        // Borderless floating plot sits directly on card surface without box border or tinted fill
        const plotSvgSt = getComputedStyle(svg);
        expect(plotSvgSt.borderTopStyle, `${mode} .mc-plot-svg is borderless`).toBe("none");
        expect(parseRgba(plotSvgSt.backgroundColor)[3], `${mode} .mc-plot-svg is transparent`).toBe(
          0,
        );

        for (const cls of [".mc-y-unit", ".mc-y-tick", ".mc-x-axis"] as const) {
          const elSt = getComputedStyle(requireEl(root, cls));
          expectContrastAtLeast(
            elSt.color,
            cardBg,
            4.5,
            `${mode} ${cls}`,
            parseComputedOpacity(elSt.opacity),
          );
        }

        const swatchAreaSt = getComputedStyle(requireEl(root, ".mc-swatch-area"));
        expectContrastAtLeast(
          swatchAreaSt.borderTopColor,
          cardBg,
          3.0,
          `${mode} .mc-swatch-area border`,
        );

        // Tonal legend chips sit cleanly below the X-axis with no top divider rule
        const legendEl = requireEl(root, ".mc-legend");
        const legendSt = getComputedStyle(legendEl);
        expect(legendSt.borderTopStyle, `${mode} .mc-legend has no top divider`).toBe("none");
        expect(legendSt.borderTopWidth, `${mode} .mc-legend top border width`).toBe("0px");

        const legBtns = Array.from(root.querySelectorAll<HTMLButtonElement>("button.mc-leg-btn"));
        expect(legBtns.length, `${mode} legend toggle buttons`).toBeGreaterThanOrEqual(2);
        const activeLegSt = getComputedStyle(legBtns[0]);
        expect(activeLegSt.borderTopStyle, `${mode} active legend chip borderless`).toBe("none");
        expect(
          Number.parseFloat(activeLegSt.borderTopLeftRadius),
          `${mode} active legend chip pill radius`,
        ).toBeGreaterThanOrEqual(999);
        expect(
          parseRgba(activeLegSt.backgroundColor)[3],
          `${mode} active legend chip tonal fill`,
        ).toBeGreaterThan(0);
        const activeLegBg = compositeCssOver(activeLegSt.backgroundColor, cardBg);
        const activeLegRatio = contrastRatio(
          compositeCssOver(
            activeLegSt.color,
            activeLegBg,
            parseComputedOpacity(activeLegSt.opacity),
          ),
          activeLegBg,
        );
        expect(activeLegRatio, `${mode} active legend label`).toBeGreaterThanOrEqual(4.5);

        legBtns[0].click();
        await card.updateComplete;
        const hiddenLeg = requireEl<HTMLButtonElement>(root, "button.mc-leg-btn.is-hidden");
        const hiddenVal = requireEl(hiddenLeg, ".mc-leg-val");
        const hiddenTargetColor = getComputedStyle(hiddenVal).color;
        await vi.waitFor(() => {
          expect(getComputedStyle(hiddenLeg).color).toBe(hiddenTargetColor);
        });
        const hiddenLegSt = getComputedStyle(hiddenLeg);
        expect(
          parseRgba(hiddenLegSt.backgroundColor)[3],
          `${mode} hidden legend chip transparent`,
        ).toBe(0);
        const hiddenLegRatio = contrastRatio(
          compositeCssOver(hiddenLegSt.color, cardBg, parseComputedOpacity(hiddenLegSt.opacity)),
          cardBg,
        );
        expect(hiddenLegRatio, `${mode} hidden legend label`).toBeGreaterThanOrEqual(4.5);
        expect(hiddenLegRatio, `${mode} hidden legend quieter than active`).toBeLessThan(
          activeLegRatio,
        );
        expectContrastAtLeast(
          hiddenTargetColor,
          cardBg,
          4.5,
          `${mode} hidden legend value`,
          parseComputedOpacity(getComputedStyle(hiddenVal).opacity),
        );

        // Focus-visible outlines on tabs, plot, and legend are never clipped by ancestor overflow: hidden
        expect(getComputedStyle(haCard).overflow).toBe("visible");
        expect(getComputedStyle(requireEl(root, ".mc-tabs")).overflow).toBe("visible");
        expect(getComputedStyle(requireEl(root, ".mc-plot-wrap")).overflow).toBe("visible");
        expect(getComputedStyle(legendEl).overflow).toBe("visible");
        // Restore hidden series before scrub & tab-switch CLS assertions
        hiddenLeg.click();
        await card.updateComplete;
      }

      // Narrow (< 480px ha-card content box) uses docked scrub bar (zero-CLS overlay above plot); wide uses floating tooltip inside .mc-plot-wrap
      const isNarrowPlot = haCard.clientWidth - 32 < 480;
      const plotWrap = requireEl(root, ".mc-plot-wrap");
      const plotRect = plotWrap.getBoundingClientRect();
      const plotTopBeforeScrub = plotRect.top;
      for (const frac of [0.1, 0.56, 0.9]) {
        plotWrap.dispatchEvent(
          new PointerEvent("pointermove", {
            clientX: plotRect.left + plotRect.width * frac,
            pointerType: "mouse",
            bubbles: true,
          }),
        );
        await card.updateComplete;
        expect(
          Math.abs(plotWrap.getBoundingClientRect().top - plotTopBeforeScrub),
        ).toBeLessThanOrEqual(0.5);
        if (isNarrowPlot) {
          const dock = requireEl(root, ".mc-scrub-dock", `chart@${width} scrub`);
          expect(getComputedStyle(dock).pointerEvents).toBe("none");
          expect(root.querySelector(".mc-tooltip")).toBeNull();
        } else {
          const tip = requireEl(root, ".mc-tooltip", `chart@${width} scrub`);
          const tipRect = tip.getBoundingClientRect();
          expect(tipRect.left).toBeGreaterThanOrEqual(plotRect.left - 0.5);
          expect(tipRect.right).toBeLessThanOrEqual(plotRect.right + 0.5);
          if (width === 760 && !rtl && frac === 0.56) {
            const tipSt = getComputedStyle(tip);
            expect(tipSt.pointerEvents).toBe("none");
            const tipBg = compositeCssOver(tipSt.backgroundColor, cardBg);
            expectContrastAtLeast(
              tipSt.borderTopColor,
              cardBg,
              3.0,
              `${mode} .mc-tooltip border vs card`,
            );
            const ttTimeSt = getComputedStyle(requireEl(tip, ".mc-tt-time"));
            expectContrastAtLeast(
              ttTimeSt.color,
              tipBg,
              4.5,
              `${mode} .mc-tt-time`,
              parseComputedOpacity(ttTimeSt.opacity),
            );
            const ttValSt = getComputedStyle(requireEl(tip, ".mc-tt-val"));
            expectContrastAtLeast(
              ttValSt.color,
              tipBg,
              4.5,
              `${mode} .mc-tt-val`,
              parseComputedOpacity(ttValSt.opacity),
            );
          }
        }
        assertNoOverflow(haCard, `chart@${width} scrub`);
      }

      // Touch tap pins readout across pointerleave and dismisses on Escape, outside focusin, and outside tap
      const scrubSelector = isNarrowPlot ? ".mc-scrub-dock" : ".mc-tooltip";
      const pinTouchReadout = async (): Promise<void> => {
        const tapX = plotRect.left + plotRect.width * 0.4;
        const tapY = plotRect.top + plotRect.height * 0.5;
        plotWrap.dispatchEvent(
          new PointerEvent("pointerdown", {
            clientX: tapX,
            clientY: tapY,
            pointerType: "touch",
            pointerId: 1,
            button: 0,
            bubbles: true,
          }),
        );
        plotWrap.dispatchEvent(
          new PointerEvent("pointerup", {
            clientX: tapX,
            clientY: tapY,
            pointerType: "touch",
            pointerId: 1,
            button: 0,
            bubbles: true,
          }),
        );
        plotWrap.dispatchEvent(
          new PointerEvent("pointerleave", {
            pointerType: "touch",
            pointerId: 1,
            bubbles: true,
          }),
        );
        await card.updateComplete;
      };
      await pinTouchReadout();
      expect(root.querySelector(scrubSelector)).not.toBeNull();
      if (width === 360 && !rtl) {
        const pinnedDock = requireEl(root, ".mc-scrub-dock.is-pinned");
        const pinnedDockSt = getComputedStyle(pinnedDock);
        expect(pinnedDockSt.pointerEvents).toBe("auto");
        expectContrastAtLeast(
          pinnedDockSt.borderTopColor,
          cardBg,
          3.0,
          `${mode} .mc-scrub-dock border`,
        );
        const dockBg = compositeCssOver(pinnedDockSt.backgroundColor, cardBg);
        const dismissBtn = requireEl<HTMLButtonElement>(pinnedDock, ".mc-scrub-dismiss");
        const dismissRect = dismissBtn.getBoundingClientRect();
        expect(dismissRect.width).toBeGreaterThanOrEqual(28);
        expect(dismissRect.height).toBeGreaterThanOrEqual(28);
        const dismissSt = getComputedStyle(dismissBtn);
        expect(dismissSt.borderTopStyle, `${mode} .mc-scrub-dismiss borderless tonal button`).toBe(
          "none",
        );
        expect(
          parseRgba(dismissSt.backgroundColor)[3],
          `${mode} .mc-scrub-dismiss tonal fill`,
        ).toBeGreaterThan(0);
        const dismissBg = compositeCssOver(dismissSt.backgroundColor, dockBg);
        expectContrastAtLeast(
          dismissSt.color,
          dismissBg,
          4.5,
          `${mode} .mc-scrub-dismiss icon`,
          parseComputedOpacity(dismissSt.opacity),
        );

        // Pressing Escape from inside the pinned narrow dock dismisses it and returns focus to .mc-plot-wrap
        dismissBtn.focus();
        await userEvent.keyboard("{Escape}");
        await card.updateComplete;
        expect(root.querySelector(".mc-scrub-dock")).toBeNull();
        expect(root.activeElement).toBe(plotWrap);

        // Moving focus outside the card dismisses the pinned narrow dock via outside focusin
        await pinTouchReadout();
        expect(root.querySelector(".mc-scrub-dock.is-pinned")).not.toBeNull();
        const outsideBtn = document.createElement("button");
        outsideBtn.type = "button";
        outsideBtn.textContent = "Outside";
        document.body.appendChild(outsideBtn);
        try {
          outsideBtn.focus();
          await card.updateComplete;
          expect(root.querySelector(".mc-scrub-dock")).toBeNull();
        } finally {
          outsideBtn.remove();
        }

        // Re-pin so the shared outside-pointerdown check below also verifies pointer dismissal at 360px
        await pinTouchReadout();
        expect(root.querySelector(".mc-scrub-dock.is-pinned")).not.toBeNull();
      }
      document.body.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, composed: true }),
      );
      await card.updateComplete;
      expect(root.querySelector(scrubSelector)).toBeNull();

      // Legend tooltip overflow + zero-CLS stale & settled plot position across tab switches
      if (!dark && !rtl) {
        if (width === 360) {
          const legendTip = requireEl<MeltemTooltip>(
            root,
            ".mc-legend mv-tooltip",
            "chart@360 legend tooltip",
          );
          const tipBtn = requireEl<HTMLButtonElement>(
            requireShadowRoot(legendTip, "chart legend mv-tooltip"),
            "button.mv-tip-btn",
          );
          const tipLabel = tipBtn.getAttribute("aria-label");
          expect(tipLabel).toBeTruthy();
          expect(tipLabel).not.toBe("Info");
          tipBtn.click();
          await legendTip.updateComplete;
          expect(legendTip.hasAttribute("data-open")).toBe(true);
          assertNoOverflow(haCard, "chart@360 open tooltip");
          tipBtn.click();
          await legendTip.updateComplete;
          expect(legendTip.hasAttribute("data-open")).toBe(false);
        }

        const heightBefore = haCard.getBoundingClientRect().height;
        const plotTopBeforeTab = plotWrap.getBoundingClientRect().top;
        const plotLeftBeforeTab = plotWrap.getBoundingClientRect().left;
        deferAirflow = true;
        requireEl<HTMLButtonElement>(root, "#mc-tab-airflow").click();
        await card.updateComplete;
        expect(root.querySelector(".mc-chart-stage.is-stale")).not.toBeNull();
        expect(Math.abs(haCard.getBoundingClientRect().height - heightBefore)).toBeLessThanOrEqual(
          1,
        );
        const resolveAirflow = deferredAirflow.resolve;
        if (!resolveAirflow) {
          throw new Error(`chart@${width}: expected deferred airflow fetch to start`);
        }
        resolveAirflow({
          "sensor.living_supply_flow": [{ s: "40", lu: (TEST_NOW_MS - 1_800_000) / 1000 }],
          "sensor.living_extract_flow": [{ s: "40", lu: (TEST_NOW_MS - 1_800_000) / 1000 }],
        });
        await vi.waitFor(() => {
          expect(root.querySelector(".mc-chart-stage.is-stale")).toBeNull();
        });
        await card.updateComplete;
        const plotAfterAirflow = requireEl(root, ".mc-plot-wrap").getBoundingClientRect();
        expect(Math.abs(plotAfterAirflow.top - plotTopBeforeTab)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(plotAfterAirflow.left - plotLeftBeforeTab)).toBeLessThanOrEqual(0.5);
        // Switch back to Temp -> zero plot shift
        requireEl<HTMLButtonElement>(root, "#mc-tab-temp").click();
        await vi.waitFor(() => {
          expect(root.querySelector(".mc-chart-stage.is-stale")).toBeNull();
          expect(root.querySelector("#mc-tab-temp")?.getAttribute("aria-selected")).toBe("true");
        });
        await card.updateComplete;
        const plotAfterTemp = requireEl(root, ".mc-plot-wrap").getBoundingClientRect();
        expect(Math.abs(plotAfterTemp.top - plotTopBeforeTab)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(plotAfterTemp.left - plotLeftBeforeTab)).toBeLessThanOrEqual(0.5);
      }

      // 7d German X-axis labels never overlap; CO2 tab verifies threshold badge + min-max swatch WCAG 1.4.11 contrast
      const rangeBtns = Array.from(
        root.querySelectorAll<HTMLButtonElement>(".mc-ranges .mv-seg-btn"),
      );
      expect(rangeBtns, `chart@${width} range buttons`).toHaveLength(5);
      rangeBtns[2].click();
      await vi.waitFor(() => {
        expect(root.querySelector(".mc-chart-stage.is-stale")).toBeNull();
        expect(rangeBtns[2].getAttribute("aria-pressed")).toBe("true");
      });
      await card.updateComplete;
      assertNoOverflow(haCard, `chart@${width} 7d`);
      const visibleXLbls = Array.from(root.querySelectorAll<HTMLElement>(".mc-x-lbl")).filter(
        (lbl) => getComputedStyle(lbl).display !== "none",
      );
      expect(visibleXLbls.length).toBeGreaterThanOrEqual(2);
      for (let i = 0; i < visibleXLbls.length - 1; i += 1) {
        expect(visibleXLbls[i].getBoundingClientRect().right).toBeLessThanOrEqual(
          visibleXLbls[i + 1].getBoundingClientRect().left + 1,
        );
      }

      if (width === 360 && !rtl) {
        requireEl<HTMLButtonElement>(root, "#mc-tab-co2").click();
        await vi.waitFor(() => {
          expect(root.querySelector(".mc-threshold-badge")).not.toBeNull();
          expect(root.querySelector(".mc-swatch-minmax")).not.toBeNull();
        });
        await card.updateComplete;
        const plotBg = compositeCssOver(
          getComputedStyle(requireEl<SVGElement>(root, ".mc-plot-svg")).backgroundColor,
          cardBg,
        );
        const badge = requireEl(root, ".mc-threshold-badge");
        expectContrastAtLeast(
          getComputedStyle(badge).borderTopColor,
          plotBg,
          3.0,
          `${mode} active .mc-threshold-badge border`,
        );
        const minMaxSwatch = requireEl(root, ".mc-swatch-minmax");
        expectContrastAtLeast(
          getComputedStyle(minMaxSwatch).borderTopColor,
          cardBg,
          3.0,
          `${mode} .mc-swatch-minmax border`,
        );
      }

      cleanup();
    }
  });

  it("meltem-climate-chart-card renders house offline alert, inactive threshold badge, balanced multi-room tabs, g/m³ toggle, and thermal curves cleanly", async () => {
    // House unavailable alert + single-metric live icon + empty plot WCAG contrast in Light & Dark
    for (const dark of [false, true] as const) {
      const mode = dark ? "Dark" : "Light";
      const houseOff = await mountCard<MeltemClimateChartCard>({
        tag: "mv-browser-climate-chart-card",
        width: 360,
        dark,
        config: { scope: "house", show_header: true },
        hass: makeBrowserHass(async (msg) =>
          msg.type === "meltem_ventilation/climate_history_meta"
            ? makeHouseClimateHistoryMeta({
                language: "de",
                name: "Gesamtlüftung",
                available: false,
                entities: {
                  supply_air_flow: "sensor.gw_supply",
                  extract_air_flow: "sensor.gw_extract",
                },
                live: { supply_air_flow: null, extract_air_flow: null },
                available_units: [],
                compare_units: [],
              })
            : {},
        ),
        waitForSelector: ".mc-empty-plot",
      });
      const root = requireShadowRoot(houseOff.card, `chart house-offline@360 ${mode}`);
      assertNoOverflow(houseOff.haCard, `chart house-offline@360 ${mode}`);
      const offlineChip = requireEl(
        root,
        ".mc-header-right .mv-chip.is-warn",
        `${mode} house offline header chip`,
      );
      expect(offlineChip.textContent?.trim()).toBeTruthy();
      expect(root.querySelector(".mv-alert-row")).toBeNull();

      const singleLive = requireEl(root, ".mc-single-live");
      expect(singleLive.getAttribute("style")).toContain("--mc-accent:");
      const liveIconSt = getComputedStyle(requireEl(singleLive, "ha-icon"));
      expect(liveIconSt.color).not.toBe("rgb(3, 169, 244)");
      expectContrastAtLeast(
        liveIconSt.color,
        houseOff.cardBg,
        3.0,
        `${mode} .mc-single-live ha-icon`,
        parseComputedOpacity(liveIconSt.opacity),
      );

      const emptyPlotSt = getComputedStyle(requireEl(root, ".mc-empty-plot"));
      const emptyBg = compositeCssOver(emptyPlotSt.backgroundColor, houseOff.cardBg);
      expectContrastAtLeast(
        emptyPlotSt.color,
        emptyBg,
        4.5,
        `${mode} .mc-empty-plot text`,
        parseComputedOpacity(emptyPlotSt.opacity),
      );
      houseOff.cleanup();
    }

    // Inactive CO2 threshold badge contrast in Light & Dark (manual mode -> dashed border >= 3.0:1)
    for (const dark of [false, true] as const) {
      const mode = dark ? "Dark" : "Light";
      const inactiveBadgeCard = await mountCard<MeltemClimateChartCard>({
        tag: "mv-browser-climate-chart-card",
        width: 360,
        dark,
        config: { unit: "slave_2", default_metric: "co2", show_header: true },
        hass: makeBrowserHass(async (msg) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") {
            return makeBrowserChartMeta({
              operation_mode: "manual",
              co2_starting_point: 800,
              entities: { co2_extract_air: "sensor.living_co2" },
              live: { co2_extract_air: 840 },
            });
          }
          return {
            "sensor.living_co2": [
              { s: "720", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
              { s: "860", lu: TEST_NOW_MS / 1000 },
            ],
          };
        }),
        waitForSelector: ".mc-threshold-badge.is-inactive",
      });
      const root = requireShadowRoot(inactiveBadgeCard.card, `inactive badge ${mode}`);
      const plotBg = compositeCssOver(
        getComputedStyle(requireEl<SVGElement>(root, ".mc-plot-svg")).backgroundColor,
        inactiveBadgeCard.cardBg,
      );
      const badgeSt = getComputedStyle(requireEl(root, ".mc-threshold-badge.is-inactive"));
      const badgeBg = compositeCssOver(badgeSt.backgroundColor, plotBg);
      expectContrastAtLeast(
        badgeSt.borderTopColor,
        plotBg,
        3.0,
        `${mode} inactive .mc-threshold-badge border`,
      );
      expectContrastAtLeast(
        badgeSt.color,
        badgeBg,
        4.5,
        `${mode} inactive .mc-threshold-badge text`,
        parseComputedOpacity(badgeSt.opacity),
      );
      inactiveBadgeCard.cleanup();
    }

    // Multi-room house compare (7 balanced tabs across 360/440/520/680/760/1280px, humidity g/m³, thermal, English + long names)
    const multiRoomMeta = makeBrowserMultiRoomMeta();
    const t0 = TEST_NOW_MS - 4 * 3_600_000;
    const t1 = TEST_NOW_MS - 2 * 3_600_000;
    const t2 = TEST_NOW_MS - 1_800_000;

    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, true, true],
      [440, false, false],
      [520, false, false],
      [680, false, false],
      [760, false, false],
      [1280, false, false],
    ] as const) {
      const { card, haCard, cleanup } = await mountCard<MeltemClimateChartCard>({
        tag: "mv-browser-climate-chart-card",
        width,
        dark,
        rtl,
        config: {
          scope: "house",
          default_metric: "temp",
          show_unit_selector: true,
          show_header: true,
        },
        hass: makeBrowserHass(async (msg) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") return multiRoomMeta;
          if (msg.type === "history/history_during_period") {
            const res: Record<string, unknown[]> = {};
            readStringList(msg.entity_ids).forEach((id, idx) => {
              const base = id.endsWith("_out_t")
                ? 7.2 + (idx % 3) * 0.1
                : id.endsWith("_sup_t")
                  ? 17.5 + (idx % 5) * 0.6
                  : id.endsWith("_t")
                    ? 18.5 + (idx % 5) * 1.1
                    : id.endsWith("_ah")
                      ? 7.5 + idx * 0.7
                      : id.includes("power")
                        ? 400 - idx * 250
                        : 50 + idx * 3;
              res[id] = [
                { s: String(base - 0.5), lu: t0 / 1000 },
                { s: String(base), lu: t1 / 1000 },
                { s: String(base + 0.3), lu: t2 / 1000 },
              ];
            });
            return res;
          }
          return {};
        }),
        waitForSelector: "button.mc-leg-btn",
      });

      const root = requireShadowRoot(card, `multi-room-chart@${width}`);
      assertNoOverflow(haCard, `multi-room-chart@${width}`);
      expect(requireEl(root, ".mc-tabs").getAttribute("data-count")).toBe("7");

      // Whole-house temperature view starts in Summary mode with room-spread band, excluded-sensor tooltip
      // next to the room count summary (no footer banner), and toggles cleanly to Rooms mode without overflow.
      const tempModeBtns = Array.from(
        root.querySelectorAll<HTMLButtonElement>(".mc-temp-mode .mv-seg-btn"),
      );
      expect(tempModeBtns, `multi-room-chart@${width} temp mode buttons`).toHaveLength(2);
      expect(tempModeBtns[0].getAttribute("aria-pressed")).toBe("true");
      expect(root.querySelector(".mc-sensor-hint")).toBeNull();
      const roomCountWrap = requireEl(root, ".mc-summary-row .mc-room-count-wrap");
      const excludedTip = requireEl<MeltemTooltip>(roomCountWrap, "mv-tooltip");
      expect(excludedTip.text).toContain("Flur");
      const countRect = requireEl(roomCountWrap, ".mc-span-strong").getBoundingClientRect();
      const excludedBtn = requireEl<HTMLButtonElement>(
        requireShadowRoot(excludedTip, `multi-room-chart@${width} excluded-sensor tooltip`),
        "button.mv-tip-btn",
      );
      const excludedBtnRect = excludedBtn.getBoundingClientRect();
      expect(excludedBtnRect.width).toBeGreaterThanOrEqual(24);
      expect(excludedBtnRect.height).toBeGreaterThanOrEqual(24);
      expect(
        Math.abs(
          countRect.top + countRect.height / 2 - (excludedBtnRect.top + excludedBtnRect.height / 2),
        ),
        `multi-room-chart@${width} excluded-sensor tooltip stays inline with room count`,
      ).toBeLessThanOrEqual(6);
      if (width === 360 && !dark && !rtl) {
        excludedBtn.click();
        await excludedTip.updateComplete;
        const openTip = requireEl(
          requireShadowRoot(excludedTip, "multi-room-chart@360 open excluded tooltip"),
          ".mv-tip-bubble.is-open",
        );
        expect(openTip.textContent).toContain("Flur");
        const openRect = openTip.getBoundingClientRect();
        expect(openRect.left).toBeGreaterThanOrEqual(0);
        expect(openRect.right).toBeLessThanOrEqual(window.innerWidth + 1);
        assertNoOverflow(haCard, "multi-room-chart@360 open excluded tooltip");
        excludedBtn.click();
        await excludedTip.updateComplete;
      }
      tempModeBtns[1].click();
      await card.updateComplete;
      expect(tempModeBtns[1].getAttribute("aria-pressed")).toBe("true");
      assertNoOverflow(haCard, `multi-room-chart@${width} temp-rooms`);
      tempModeBtns[0].click();
      await card.updateComplete;

      // Balanced 7-tab grid across every width (zero orphan holes)
      if (!dark && !rtl) {
        const tabs = Array.from(root.querySelectorAll<HTMLElement>(".mc-tab"));
        expect(tabs, `multi-room-chart@${width} tabs`).toHaveLength(7);
        const rects = tabs.map((t) => t.getBoundingClientRect());
        if (width === 360) {
          // <= 340px container: 2+2+2+1 full-span last tab
          expect(rects[6].width).toBeGreaterThan(rects[0].width * 1.8);
        } else if (width === 440 || width === 520) {
          // 341..520px container: 3+2+2 rows fill full width
          expect(Math.abs(rects[2].right - rects[4].right)).toBeLessThanOrEqual(1.5);
          expect(Math.abs(rects[2].right - rects[6].right)).toBeLessThanOrEqual(1.5);
        } else if (width === 680) {
          // 521..679px container: 4+3 two-row grid with aligned trailing edges
          expect(Math.abs(rects[3].top - rects[0].top)).toBeLessThanOrEqual(1);
          expect(rects[4].top).toBeGreaterThan(rects[0].bottom);
          expect(Math.abs(rects[6].top - rects[4].top)).toBeLessThanOrEqual(1);
          expect(Math.abs(rects[6].right - rects[3].right)).toBeLessThanOrEqual(1.5);
        } else if (width === 760) {
          // >= 680px container: single row of all 7 tabs
          expect(Math.abs(rects[6].top - rects[0].top)).toBeLessThanOrEqual(1);
        }
      }

      // Humidity g/m³ toggle + Thermal tab zero-overflow check
      requireEl<HTMLButtonElement>(root, "#mc-tab-humidity").click();
      await vi.waitFor(() => {
        expect(root.querySelector(".mc-hum-mode")).not.toBeNull();
      });
      const humModeBtns = Array.from(
        root.querySelectorAll<HTMLButtonElement>(".mc-hum-mode .mv-seg-btn"),
      );
      expect(humModeBtns, `multi-room-chart@${width} humidity mode buttons`).toHaveLength(2);
      humModeBtns[1].click();
      await vi.waitFor(() => {
        expect(root.querySelector(".mc-y-unit")?.textContent?.trim()).toBe("g/m³");
      });
      assertNoOverflow(haCard, `multi-room-chart@${width} abs-humidity`);

      requireEl<HTMLButtonElement>(root, "#mc-tab-thermal").click();
      await vi.waitFor(() => {
        expect(root.querySelector(".mc-y-unit")?.textContent?.trim()).toBe("W");
      });
      assertNoOverflow(haCard, `multi-room-chart@${width} thermal`);

      cleanup();
    }

    // 3+ excluded units without temperature sensors render count + inline tooltip cleanly at 360px without clipping.
    {
      const manyPlainMeta = makeBrowserMultiRoomMeta({
        available_units: [
          ...multiRoomMeta.available_units,
          { key: "slave_8", name: "Hauswirtschaftsraum", available: true },
          { key: "slave_9", name: "Keller", available: true },
        ],
      });
      const { card, haCard, cleanup } = await mountCard<MeltemClimateChartCard>({
        tag: "mv-browser-climate-chart-card",
        width: 360,
        config: { scope: "house", default_metric: "temp", show_header: true },
        hass: makeBrowserHass(async (msg) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") return manyPlainMeta;
          if (msg.type === "history/history_during_period") {
            const res: Record<string, unknown[]> = {};
            for (const id of readStringList(msg.entity_ids)) {
              res[id] = [
                { s: id.endsWith("_out_t") ? "6.5" : "20.5", lu: t0 / 1000 },
                { s: id.endsWith("_out_t") ? "7.4" : "21.4", lu: t2 / 1000 },
              ];
            }
            return res;
          }
          return {};
        }),
        waitForSelector: ".mc-summary-row mv-tooltip",
      });
      const root = requireShadowRoot(card, "many-plain-hint@360");
      expect(root.querySelector(".mc-sensor-hint")).toBeNull();
      const tipHost = requireEl<MeltemTooltip>(
        root,
        ".mc-summary-row .mc-room-count-wrap mv-tooltip",
      );
      const tipBtn = requireEl<HTMLButtonElement>(
        requireShadowRoot(tipHost, "sensor-hint tooltip"),
        "button.mv-tip-btn",
      );
      tipBtn.click();
      await tipHost.updateComplete;
      await card.updateComplete;
      const tipBox = requireEl(
        requireShadowRoot(tipHost, "sensor-hint tooltip open"),
        ".mv-tip-bubble.is-open",
      );
      expect(tipBox.textContent).toContain("Flur");
      expect(tipBox.textContent).toContain("Hauswirtschaftsraum");
      expect(tipBox.textContent).toContain("Keller");
      const tipRect = tipBox.getBoundingClientRect();
      expect(tipRect.left, "sensor-hint tooltip left inside viewport").toBeGreaterThanOrEqual(0);
      expect(tipRect.right, "sensor-hint tooltip right inside viewport").toBeLessThanOrEqual(
        window.innerWidth + 1,
      );
      assertNoOverflow(haCard, "many-plain-hint@360");
      cleanup();
    }

    // Headerless toolbar unit switcher + long German room name + English locale at 360px (zero overflow)
    for (const [lang, width] of [
      ["de", 360],
      ["en", 360],
      ["de", 600],
    ] as const) {
      const longMeta = makeBrowserMultiRoomMeta({
        language: lang,
        available_units: [
          { key: "slave_2", name: "Schlafzimmer_Obergeschoss_Nordwest", available: false },
          { key: "slave_3", name: "Wohnzimmer", available: true },
        ],
        compare_units: multiRoomMeta.compare_units.map((u, idx) =>
          idx === 0 ? { ...u, name: "Schlafzimmer_Obergeschoss_Nordwest" } : u,
        ),
      });
      const { card, haCard, cleanup } = await mountCard<MeltemClimateChartCard>({
        tag: "mv-browser-climate-chart-card",
        width,
        config: {
          scope: "house",
          default_metric: "humidity",
          show_unit_selector: true,
          show_header: false,
          language: lang,
        },
        hass: makeBrowserHass(async (msg) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") return longMeta;
          if (msg.type === "history/history_during_period") {
            const res: Record<string, unknown[]> = {};
            for (const id of readStringList(msg.entity_ids)) {
              res[id] = [
                { s: "50", lu: t0 / 1000 },
                { s: "54", lu: t2 / 1000 },
              ];
            }
            return res;
          }
          return {};
        }, lang),
        waitForSelector: "button.mc-leg-btn",
      });
      const root = requireShadowRoot(card, `headerless-long-name@${width} ${lang}`);
      expect(root.querySelector(".mv-card-header")).toBeNull();
      expect(
        root.querySelector(".mc-controls .mc-unit-select, .mc-controls .mc-unit-pills"),
      ).not.toBeNull();
      assertNoOverflow(haCard, `headerless-long-name@${width} ${lang}`);
      if (width === 360) {
        const plotWrap = requireEl(root, ".mc-plot-wrap");
        const r = plotWrap.getBoundingClientRect();
        plotWrap.dispatchEvent(
          new PointerEvent("pointermove", {
            clientX: r.left + r.width * 0.5,
            pointerType: "mouse",
            bubbles: true,
          }),
        );
        await card.updateComplete;
        requireEl(root, ".mc-scrub-dock", `headerless-long-name@${width} ${lang} scrub-dock`);
        assertNoOverflow(haCard, `headerless-long-name@${width} ${lang} scrub-dock`);
      }
      cleanup();
    }
  });

  it("meltem-climate-chart-card renders whole-house airflow with close DIN FL/NL badges, stacked status bands, Total|Rooms toggle, and 1y range at 360px across Light, Dark, and RTL", async () => {
    const t0 = TEST_NOW_MS - 12 * 3_600_000;
    const t1 = TEST_NOW_MS - 6 * 3_600_000;
    const t2 = TEST_NOW_MS - 2 * 3_600_000;
    const houseAirflowMeta = makeHouseClimateHistoryMeta({
      language: "de",
      din_moisture_protection_m3h: 48,
      din_nominal_m3h: 52,
      entities: {
        supply_air_flow: "sensor.gw_supply",
        extract_air_flow: "sensor.gw_extract",
      },
      live: { supply_air_flow: 80, extract_air_flow: 80 },
      status_entities: {
        intensive: ["binary_sensor.living_intensive"],
        frost_protection_active: ["binary_sensor.living_frost"],
      },
      available_units: [
        { key: "slave_2", name: "Wohnzimmer", available: true },
        { key: "slave_3", name: "Bad", available: true },
      ],
      compare_units: [
        makeClimateCompareUnit({
          key: "slave_2",
          name: "Wohnzimmer",
          entities: {
            supply_air_flow: "sensor.living_sup",
            extract_air_flow: "sensor.living_ext",
          },
          live: { supply_air_flow: 80, extract_air_flow: 0 },
        }),
        makeClimateCompareUnit({
          key: "slave_3",
          name: "Bad",
          entities: {
            supply_air_flow: "sensor.bath_sup",
            extract_air_flow: "sensor.bath_ext",
          },
          live: { supply_air_flow: 0, extract_air_flow: 80 },
        }),
      ],
    });

    for (const [dark, rtl] of [
      [false, false],
      [true, false],
      [false, true],
    ] as const) {
      const mode = rtl ? "RTL" : dark ? "Dark" : "Light";
      let historyCalls = 0;
      const { card, haCard, cardBg, cleanup } = await mountCard<MeltemClimateChartCard>({
        tag: "mv-browser-climate-chart-card",
        width: 360,
        dark,
        rtl,
        config: {
          scope: "house",
          default_metric: "airflow",
          default_range: "24h",
          show_header: true,
        },
        hass: makeBrowserHass(async (msg) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") return houseAirflowMeta;
          if (msg.type === "history/history_during_period") {
            historyCalls += 1;
            return {
              "sensor.gw_supply": [
                { s: "60", lu: t0 / 1000 },
                { s: "140", lu: t1 / 1000 },
                { s: "80", lu: t2 / 1000 },
              ],
              "sensor.gw_extract": [
                { s: "60", lu: t0 / 1000 },
                { s: "140", lu: t1 / 1000 },
                { s: "80", lu: t2 / 1000 },
              ],
              "sensor.living_sup": [
                { s: "30", lu: t0 / 1000 },
                { s: "80", lu: t1 / 1000 },
              ],
              "sensor.living_ext": [
                { s: "30", lu: t0 / 1000 },
                { s: "0", lu: t1 / 1000 },
              ],
              "sensor.bath_sup": [
                { s: "30", lu: t0 / 1000 },
                { s: "0", lu: t1 / 1000 },
              ],
              "sensor.bath_ext": [
                { s: "30", lu: t0 / 1000 },
                { s: "80", lu: t1 / 1000 },
              ],
              "binary_sensor.living_intensive": [
                { s: "off", lu: t0 / 1000 },
                { s: "on", lu: t1 / 1000 },
                { s: "off", lu: t2 / 1000 },
              ],
              "binary_sensor.living_frost": [
                { s: "off", lu: t0 / 1000 },
                { s: "on", lu: t2 / 1000 },
              ],
            };
          }
          if (msg.type === "recorder/statistics_during_period") {
            const out: Record<string, unknown[]> = {};
            for (const id of readStringList(msg.statistic_ids)) {
              out[id] = Array.from({ length: 12 }, (_, idx) => ({
                start: TEST_NOW_MS - (12 - idx) * 30 * 86_400_000,
                mean: 65 + (idx % 4) * 8,
                min: 40,
                max: 110,
              }));
            }
            return out;
          }
          return {};
        }, "de"),
        waitForSelector: ".mc-din-badge",
      });

      const root = requireShadowRoot(card, `house-airflow@360 ${mode}`);
      assertNoOverflow(haCard, `house-airflow@360 ${mode}`);

      // Close DIN FL & NL badges: >= 12px font, WCAG AA text & border contrast, RTL-aware inset, zero vertical overlap!
      const dinBadges = Array.from(root.querySelectorAll<HTMLElement>(".mc-din-badge"));
      expect(dinBadges, `${mode} DIN badges`).toHaveLength(2);
      const badgeRects = dinBadges.map((b) => b.getBoundingClientRect());
      for (const badge of dinBadges) {
        const st = getComputedStyle(badge);
        expect(Number.parseFloat(st.fontSize), `${mode} DIN badge >= 12px`).toBeGreaterThanOrEqual(
          12,
        );
        const badgeBg = compositeCssOver(st.backgroundColor, cardBg);
        expectContrastAtLeast(st.color, badgeBg, 4.5, `${mode} .mc-din-badge text`);
        expectContrastAtLeast(st.borderTopColor, cardBg, 3.0, `${mode} .mc-din-badge border`);
      }
      const sortedBadgeRects = [...badgeRects].sort((a, b) => a.top - b.top);
      expect(
        sortedBadgeRects[0].bottom,
        `${mode} close FL & NL badges must not overlap vertically`,
      ).toBeLessThanOrEqual(sortedBadgeRects[1].top + 0.5);

      const plotRect = requireEl(root, ".mc-plot-wrap").getBoundingClientRect();
      if (rtl) {
        expect(badgeRects[0].left, "RTL DIN badge sits near inline-end (left)").toBeLessThan(
          plotRect.left + plotRect.width * 0.4,
        );
      } else {
        expect(badgeRects[0].right, "LTR DIN badge sits near inline-end (right)").toBeGreaterThan(
          plotRect.left + plotRect.width * 0.6,
        );
      }

      // Stacked status bands: 3 distinct non-overlapping horizontal lanes with WCAG 1.4.11 >= 3.0:1 contrast!
      const bandEls = Array.from(root.querySelectorAll<SVGRectElement>(".mc-status-band"));
      expect(bandEls, `${mode} stacked status bands`).toHaveLength(3);
      const bandRects = bandEls
        .map((el) => el.getBoundingClientRect())
        .sort((a, b) => a.top - b.top);
      for (let i = 0; i < bandRects.length - 1; i += 1) {
        expect(
          bandRects[i].bottom,
          `${mode} status band lanes ${i} and ${i + 1} must not overlap`,
        ).toBeLessThanOrEqual(bandRects[i + 1].top + 0.5);
      }
      for (const band of bandEls) {
        const st = getComputedStyle(band);
        expectContrastAtLeast(
          st.fill,
          cardBg,
          3.0,
          `${mode} ${band.className.baseVal} fill`,
          parseComputedOpacity(st.fillOpacity),
        );
      }
      const statusSwatches = Array.from(root.querySelectorAll<HTMLElement>(".mc-swatch-status"));
      expect(statusSwatches, `${mode} status swatches`).toHaveLength(3);
      for (const sw of statusSwatches) {
        expectContrastAtLeast(
          getComputedStyle(sw).backgroundColor,
          cardBg,
          3.0,
          `${mode} .mc-swatch-status`,
        );
      }

      // Instant Total -> Rooms toggle with 0 extra WS calls and zero overflow
      const callsBeforeRooms = historyCalls;
      const airflowModeBtns = Array.from(
        root.querySelectorAll<HTMLButtonElement>(".mc-airflow-mode .mv-seg-btn"),
      );
      expect(airflowModeBtns, `${mode} Total|Rooms buttons`).toHaveLength(2);
      airflowModeBtns[1].click();
      await card.updateComplete;
      expect(historyCalls, `${mode} Total->Rooms must not refetch`).toBe(callsBeforeRooms);
      expect(root.querySelectorAll(".mc-din-badge")).toHaveLength(0);
      assertNoOverflow(haCard, `house-airflow@360 ${mode} rooms`);

      // Switch to 1y ("1J") range at 360px -> single-row range toolbar with zero overflow and non-overlapping X labels
      const rangeBtns = Array.from(
        root.querySelectorAll<HTMLButtonElement>(".mc-ranges .mv-seg-btn"),
      );
      expect(rangeBtns, `${mode} 5 range buttons`).toHaveLength(5);
      const firstRangeTop = rangeBtns[0].getBoundingClientRect().top;
      for (const btn of rangeBtns) {
        expect(
          Math.abs(btn.getBoundingClientRect().top - firstRangeTop),
          `${mode} 5 range buttons stay on 1 row at 360px`,
        ).toBeLessThanOrEqual(1);
      }
      rangeBtns[4].click();
      await vi.waitFor(() => {
        expect(root.querySelector(".mc-chart-stage.is-stale")).toBeNull();
        expect(rangeBtns[4].getAttribute("aria-pressed")).toBe("true");
      });
      await card.updateComplete;
      assertNoOverflow(haCard, `house-airflow@360 ${mode} 1y`);

      const visibleXLbls = Array.from(root.querySelectorAll<HTMLElement>(".mc-x-lbl")).filter(
        (lbl) => getComputedStyle(lbl).display !== "none",
      );
      expect(visibleXLbls.length).toBeGreaterThanOrEqual(2);
      for (let i = 0; i < visibleXLbls.length - 1; i += 1) {
        expect(
          visibleXLbls[i].getBoundingClientRect().right,
          `${mode} 1y X-axis labels must not overlap`,
        ).toBeLessThanOrEqual(visibleXLbls[i + 1].getBoundingClientRect().left + 1);
      }

      cleanup();
    }
  });

  it("meltem-climate-chart-card caps metric tab widths on desktop and keeps header/toolbar controls uniformly 36px high", async () => {
    const t0 = TEST_NOW_MS - 12 * 3_600_000;
    const t1 = TEST_NOW_MS - 1_800_000;
    const makeHistoryHass = (meta: ReturnType<typeof makeBrowserChartMeta>) =>
      makeBrowserHass(async (msg) => {
        if (msg.type === "meltem_ventilation/climate_history_meta") return meta;
        if (msg.type === "history/history_during_period") {
          const res: Record<string, unknown[]> = {};
          for (const id of readStringList(msg.entity_ids)) {
            res[id] = [
              { s: "40", lu: t0 / 1000 },
              { s: "45", lu: t1 / 1000 },
            ];
          }
          return res;
        }
        return {};
      });

    // 1. Desktop (1280px) with only 2 metrics (e.g. sensorless unit): tabs stay capped <= 180px instead of stretching.
    const twoMetricMeta = makeBrowserChartMeta({
      entities: {
        supply_air_flow: "sensor.living_supply_flow",
        extract_air_flow: "sensor.living_extract_flow",
        exhaust_temperature: "sensor.living_exhaust",
      },
      available_units: [
        { key: "slave_2", name: "WC", available: true },
        { key: "slave_3", name: "Living Room", available: true },
        { key: "slave_4", name: "Bedroom", available: true },
      ],
    });
    const wideTwo = await mountCard<MeltemClimateChartCard>({
      tag: "mv-browser-climate-chart-card",
      width: 1280,
      config: {
        scope: "room",
        unit: "slave_2",
        default_metric: "airflow",
        show_unit_selector: true,
      },
      hass: makeHistoryHass(twoMetricMeta),
      waitForSelector: ".mc-plot-svg",
    });
    const wideRoot = requireShadowRoot(wideTwo.card, "desktop-2-tabs");
    assertNoOverflow(wideTwo.haCard, "desktop-2-tabs");
    const wideTabs = Array.from(wideRoot.querySelectorAll<HTMLElement>(".mc-tab"));
    expect(wideTabs).toHaveLength(2);
    for (const tab of wideTabs) {
      const w = tab.getBoundingClientRect().width;
      expect(w).toBeGreaterThanOrEqual(160);
      expect(w).toBeLessThanOrEqual(180.5);
    }
    expect(
      Math.abs(
        wideTabs[0].getBoundingClientRect().width - wideTabs[1].getBoundingClientRect().width,
      ),
    ).toBeLessThanOrEqual(1);

    // Header pills, range segmented bar, and more-info icon button all measure 36px outer height.
    const pillsGroup = requireEl(wideRoot, ".mc-unit-pills");
    const rangesGroup = requireEl(wideRoot, ".mc-ranges");
    const moreInfoBtn = requireEl(wideRoot, ".mc-controls .mv-icon-btn");
    expect(Math.abs(pillsGroup.getBoundingClientRect().height - 36)).toBeLessThanOrEqual(1);
    expect(Math.abs(rangesGroup.getBoundingClientRect().height - 36)).toBeLessThanOrEqual(1);
    expect(Math.abs(moreInfoBtn.getBoundingClientRect().height - 36)).toBeLessThanOrEqual(1);

    // Even a short room name ("WC") stays >= 64px wide, while long pills stay <= 132px.
    for (const pill of wideRoot.querySelectorAll<HTMLElement>(".mc-unit-pills .mv-seg-btn")) {
      const r = pill.getBoundingClientRect();
      expect(r.width).toBeGreaterThanOrEqual(63.5);
      expect(r.width).toBeLessThanOrEqual(132.5);
    }
    for (const btn of wideRoot.querySelectorAll<HTMLElement>(".mc-ranges .mv-seg-btn")) {
      expect(btn.getBoundingClientRect().width).toBeGreaterThanOrEqual(39.5);
    }
    wideTwo.cleanup();

    // 2. Desktop (1280px) with 5 units (<select> fallback) + humidity mode toggle: exact 36px height parity across all controls.
    const baseMeta = makeBrowserChartMeta();
    const fiveUnitMeta = makeBrowserChartMeta({
      entities: {
        ...baseMeta.entities,
        absolute_humidity_extract_air: "sensor.living_ah",
      },
      available_units: [
        { key: "slave_2", name: "Living Room", available: true },
        { key: "slave_3", name: "Bedroom", available: true },
        { key: "slave_4", name: "Office", available: true },
        { key: "slave_5", name: "Bathroom", available: true },
        { key: "slave_6", name: "Hallway", available: true },
      ],
    });
    const wideFive = await mountCard<MeltemClimateChartCard>({
      tag: "mv-browser-climate-chart-card",
      width: 1280,
      config: {
        scope: "room",
        unit: "slave_2",
        default_metric: "humidity",
        show_unit_selector: true,
      },
      hass: makeHistoryHass(fiveUnitMeta),
      waitForSelector: ".mc-hum-mode",
    });
    const fiveRoot = requireShadowRoot(wideFive.card, "desktop-5-units");
    assertNoOverflow(wideFive.haCard, "desktop-5-units");
    const selectHeight = requireEl(fiveRoot, ".mc-unit-select").getBoundingClientRect().height;
    const humModeHeight = requireEl(fiveRoot, ".mc-hum-mode").getBoundingClientRect().height;
    const fiveRangesHeight = requireEl(fiveRoot, ".mc-ranges").getBoundingClientRect().height;
    const fiveIconHeight = requireEl(fiveRoot, ".mc-controls .mv-icon-btn").getBoundingClientRect()
      .height;
    expect(Math.abs(selectHeight - 36)).toBeLessThanOrEqual(1);
    expect(Math.abs(humModeHeight - 36)).toBeLessThanOrEqual(1);
    expect(Math.abs(fiveRangesHeight - 36)).toBeLessThanOrEqual(1);
    expect(Math.abs(fiveIconHeight - 36)).toBeLessThanOrEqual(1);
    for (const btn of fiveRoot.querySelectorAll<HTMLElement>(".mc-hum-mode .mv-seg-btn")) {
      expect(btn.getBoundingClientRect().width).toBeGreaterThanOrEqual(39.5);
    }
    wideFive.cleanup();

    // 3. Loading skeleton tabs on desktop stay capped <= 180px to match loaded tabs with zero horizontal snap.
    const pendingHass = makeBrowserHass(
      () => new Promise<Record<string, unknown>>(() => undefined),
    );
    const skelMount = await mountCard<MeltemClimateChartCard>({
      tag: "mv-browser-climate-chart-card",
      width: 1280,
      config: { scope: "room", unit: "slave_2" },
      hass: pendingHass,
      waitForSelector: ".mc-skel-tab",
    });
    const skelRoot = requireShadowRoot(skelMount.card, "desktop-skeleton-tabs");
    for (const skelTab of skelRoot.querySelectorAll<HTMLElement>(".mc-skel-tab")) {
      expect(skelTab.getBoundingClientRect().width).toBeLessThanOrEqual(180.5);
    }
    skelMount.cleanup();
  });

  it("meltem-climate-matrix-card enforces zero overflow across 7-col/8-col breakpoint boundaries, RTL mirroring, and >= 24px non-overlapping targets", async () => {
    const matrixPayload = makeBrowserMatrixPayload();

    // Desktop, tablet, mobile, Dark, and RTL checks (8-col compact <= 46.25rem/740px container, grid > 740px)
    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, true, false],
      [360, false, true],
      [760, false, false],
      [800, false, false],
      [1280, true, false],
      [1280, false, true],
    ] as const) {
      const { card, haCard, cleanup } = await mountCard<MeltemClimateMatrixCard>({
        tag: "mv-browser-climate-matrix-card",
        width,
        dark,
        rtl,
        config: { show_header: true, room_navigation_enabled: true },
        hass: makeBrowserHass(matrixPayload),
        waitForSelector: ".cm-row",
      });

      const root = requireShadowRoot(card, `matrix@${width}`);
      assertNoOverflow(haCard, `matrix@${width}`);
      const headStyle = getComputedStyle(requireEl(root, ".cm-head"));
      // 8-column table switches to desktop grid once ha-card content box > 46.25rem (740px at 16px root).
      expect(headStyle.display).toBe(haCard.clientWidth - 32 > 740 ? "grid" : "none");

      const rows = Array.from(root.querySelectorAll<HTMLElement>(".cm-row"));
      expect(rows.length, `matrix@${width} rows`).toBeGreaterThan(0);
      for (const [idx, row] of rows.entries()) {
        const targets = collectRowInteractiveTargets(row);
        expect(targets.length, `matrix@${width} row ${idx} interactive targets`).toBeGreaterThan(0);
        assertNonOverlappingTargets(targets, `matrix@${width} row ${idx}`);
      }

      if (rtl && width >= 800) {
        const firstRow = requireEl(root, ".cm-row");
        const roomRect = requireEl(firstRow, ".cm-room-cell").getBoundingClientRect();
        const flowRect = requireEl(firstRow, ".cm-cell-airflow").getBoundingClientRect();
        expect(roomRect.left).toBeGreaterThan(flowRect.right - 2);
        const drillIcon = requireEl(
          firstRow,
          '.cm-room-link .mv-drill-icon[icon="mdi:chevron-right"]',
        );
        expect(getComputedStyle(drillIcon).transform).toBe("matrix(-1, 0, 0, 1, 0, 0)");
      }

      cleanup();
    }

    // Breakpoint boundary sweep across 8-col and 7-col matrices (incl. 600px/680px @container edges)
    const unit8 = makeClimateMatrixUnit({
      key: "slave_2",
      name: "Wohnzimmer",
      operation_mode: "co2_control",
      intensive_active: true,
      supply_air_flow: 60,
      extract_air_flow: 40,
      extract_air_temperature: 22.9,
      humidity_extract_air: 67,
      absolute_humidity_extract_air: 13.4,
      absolute_humidity_supply_air: 10.2,
      co2_extract_air: 1290,
      voc_supply_air: 560,
      heat_recovery_efficiency: 88.1,
    });
    const matrix8Col = makeBrowserMatrixPayload({ units: [unit8] });
    const matrix7Col = makeBrowserMatrixPayload({
      units: [
        {
          ...unit8,
          voc_supply_air: null,
          entities: {
            supply_air_flow: "sensor.living_flow",
            extract_air_temperature: "sensor.living_t",
            humidity_extract_air: "sensor.living_rh",
            co2_extract_air: "sensor.living_co2",
            heat_recovery_efficiency: "sensor.living_hrv",
          },
        },
      ],
    });

    for (const [colsLabel, payload] of [
      ["8col", matrix8Col],
      ["7col", matrix7Col],
    ] as const) {
      for (const width of [360, 580, 600, 620, 640, 680, 700, 1280] as const) {
        const { card, haCard, cleanup } = await mountCard<MeltemClimateMatrixCard>({
          tag: "mv-browser-climate-matrix-card",
          width,
          height: 900,
          config: { show_header: true },
          hass: makeBrowserHass(payload),
          waitForSelector: ".cm-table",
        });
        const root = requireShadowRoot(card, `matrix ${colsLabel}@${width}`);
        assertNoOverflow(haCard, `matrix ${colsLabel}@${width} ha-card`);
        assertNoOverflow(requireEl(root, ".cm-table"), `matrix ${colsLabel}@${width} .cm-table`);
        assertNoOverflow(requireEl(root, ".cm-head"), `matrix ${colsLabel}@${width} .cm-head`);
        assertNoOverflow(requireEl(root, ".cm-row"), `matrix ${colsLabel}@${width} .cm-row`);
        cleanup();
      }
    }

    // Exact @container rem boundary transitions (8-col: 46.25rem=740px, 7-col: 41.75rem=668px, 6-col: 37.25rem=596px),
    // long unlinked static room wrapping, rounded offline row corners, and non-overlapping cell targets.
    const unitWorst = makeClimateMatrixUnit({
      key: "slave_2",
      name: "Wohnzimmer",
      operation_mode: "co2_control",
      intensive_active: true,
      supply_air_flow: 100,
      extract_air_flow: 80,
      extract_air_temperature: 22.9,
      humidity_extract_air: 67,
      absolute_humidity_extract_air: 13.4,
      absolute_humidity_supply_air: 10.2,
      dehumidification_possible: true,
      co2_extract_air: 1290,
      voc_supply_air: 1150,
      heat_recovery_efficiency: 88.1,
      heat_recovery_power_w: 204,
      entities: {
        supply_air_flow: "sensor.living_flow",
        extract_air_temperature: "sensor.living_t",
        humidity_extract_air: "sensor.living_rh",
        co2_extract_air: "sensor.living_co2",
        voc_supply_air: "sensor.living_voc",
        heat_recovery_efficiency: "sensor.living_hrv",
        dehumidification_possible: "binary_sensor.living_dehum",
      },
    });
    const unitLongStaticOffline = makeClimateMatrixUnit({
      key: "slave_9",
      name: "Schlafzimmer_Obergeschoss_Nord",
      available: false,
      operation_mode: null,
      supply_air_flow: null,
      extract_air_flow: null,
      extract_air_temperature: null,
      humidity_extract_air: null,
      co2_extract_air: null,
      voc_supply_air: null,
      heat_recovery_efficiency: null,
      heat_recovery_power_w: null,
      dehumidification_possible: false,
      entities: {},
    });
    const units8 = [unitWorst, unitLongStaticOffline];
    const units7 = [
      {
        ...unitWorst,
        voc_supply_air: null,
        entities: { ...unitWorst.entities, voc_supply_air: "" },
      },
      unitLongStaticOffline,
    ];
    const units6 = [
      {
        ...unitWorst,
        voc_supply_air: null,
        heat_recovery_efficiency: null,
        heat_recovery_power_w: null,
        entities: { ...unitWorst.entities, voc_supply_air: "", heat_recovery_efficiency: "" },
      },
      unitLongStaticOffline,
    ];
    const boundaryCases = [
      { label: "8col@740", hostWidth: 772, expectCols: 8, expectGrid: false, units: units8 },
      { label: "8col@741", hostWidth: 773, expectCols: 8, expectGrid: true, units: units8 },
      { label: "7col@668", hostWidth: 700, expectCols: 7, expectGrid: false, units: units7 },
      { label: "7col@669", hostWidth: 701, expectCols: 7, expectGrid: true, units: units7 },
      { label: "6col@596", hostWidth: 628, expectCols: 6, expectGrid: false, units: units6 },
      { label: "6col@597", hostWidth: 629, expectCols: 6, expectGrid: true, units: units6 },
    ];
    for (const bc of boundaryCases) {
      const { card, haCard, cleanup } = await mountCard<MeltemClimateMatrixCard>({
        tag: "mv-browser-climate-matrix-card",
        width: bc.hostWidth + 40,
        hostWidth: bc.hostWidth,
        height: 900,
        config: { show_header: true, room_navigation_enabled: true },
        hass: makeBrowserHass(makeBrowserMatrixPayload({ units: bc.units })),
        waitForSelector: ".cm-table",
      });
      const root = requireShadowRoot(card, bc.label);
      const table = requireEl(root, ".cm-table", bc.label);
      const head = requireEl(root, ".cm-head", bc.label);
      expect(table.getAttribute("data-cols"), `${bc.label} data-cols`).toBe(String(bc.expectCols));
      expect(getComputedStyle(head).display, bc.label).toBe(bc.expectGrid ? "grid" : "none");
      assertNoOverflow(haCard, `${bc.label} ha-card`);
      assertNoOverflow(table, `${bc.label} .cm-table`);
      if (bc.expectGrid) {
        assertNoOverflow(head, `${bc.label} .cm-head`);
        const headRect = head.getBoundingClientRect();
        const colHeads = Array.from(head.querySelectorAll<HTMLElement>(".cm-col-head"));
        expect(colHeads, `${bc.label} column headers`).toHaveLength(bc.expectCols);
        for (const colHead of colHeads) {
          expect(
            colHead.getBoundingClientRect().right,
            `${bc.label} header "${colHead.textContent?.trim()}" stays within .cm-head`,
          ).toBeLessThanOrEqual(headRect.right + 0.5);
        }
      } else {
        const firstRowStyle = getComputedStyle(requireEl(root, ".cm-row:first-child"));
        expect(Number.parseFloat(firstRowStyle.borderTopLeftRadius)).toBeGreaterThanOrEqual(8);
      }
      const rows = Array.from(root.querySelectorAll<HTMLElement>(".cm-row"));
      expect(rows, `${bc.label} rows`).toHaveLength(bc.units.length);
      for (const [idx, row] of rows.entries()) {
        assertNoOverflow(row, `${bc.label} .cm-row`);
        assertNonOverlappingTargets(
          collectRowInteractiveTargets(row),
          `${bc.label} row ${idx} targets`,
        );
      }
      const offlineRow = requireEl(root, ".cm-row.is-offline", bc.label);
      expect(offlineRow.querySelectorAll("mv-tooltip"), `${bc.label} offline tooltip`).toHaveLength(
        0,
      );
      expect(offlineRow.querySelectorAll(".is-pill"), `${bc.label} offline pill`).toHaveLength(0);
      const lastRowStyle = getComputedStyle(requireEl(root, ".cm-row:last-child"));
      expect(Number.parseFloat(lastRowStyle.borderBottomLeftRadius)).toBeGreaterThanOrEqual(8);
      cleanup();
    }

    // Light & Dark WCAG 2.1 AA contrast across headers, warning/error pills, dew-point sub-values, WCAG 1.4.1 risk icons, offline rows, and dehumidification icons.
    // Give the offline unit a registered climate sensor entity so selectMatrixUnits keeps it alongside climate rooms.
    const matrixContrastPayload = makeBrowserMatrixPayload({
      units: matrixPayload.units.map((u) => {
        if (!u.available) {
          return {
            ...u,
            entities: { ...u.entities, extract_air_temperature: "sensor.bath_t" },
          };
        }
        if (u.key === "slave_2") {
          return { ...u, dew_point_extract_air: 12.1 };
        }
        if (u.key === "slave_4") {
          return {
            ...u,
            dew_point_extract_air: 15.8,
            mold_risk: "elevated" as const,
          };
        }
        if (u.key === "slave_3") {
          return {
            ...u,
            humidity_extract_air: 74,
            dew_point_extract_air: 16.4,
            mold_risk: "high" as const,
          };
        }
        return u;
      }),
    });
    for (const dark of [false, true] as const) {
      const mode = dark ? "Dark" : "Light";
      const { card, cardBg, cleanup } = await mountCard<MeltemClimateMatrixCard>({
        tag: "mv-browser-climate-matrix-card",
        width: 1280,
        hostWidth: 960,
        dark,
        config: { show_header: true, room_navigation_enabled: true },
        hass: makeBrowserHass(matrixContrastPayload),
        waitForSelector: ".cm-row.is-offline",
      });

      const root = requireShadowRoot(card, `matrix contrast ${mode}`);
      const head = requireEl(root, ".cm-head");
      const headBg = compositeCssOver(getComputedStyle(head).backgroundColor, cardBg);
      const colHeadSt = getComputedStyle(requireEl(head, ".cm-col-head"));
      expectContrastAtLeast(
        colHeadSt.color,
        headBg,
        4.5,
        `${mode} .cm-col-head`,
        parseComputedOpacity(colHeadSt.opacity),
      );

      // Visible dew-point sub-values under rF + WCAG 1.4.1 risk icons + SR labels inside colored rF pills
      const dewSubs = Array.from(root.querySelectorAll<HTMLElement>(".cm-val-sub")).filter((el) =>
        el.textContent?.includes("TP"),
      );
      expect(dewSubs.length, `${mode} visible dew-point sub-values`).toBeGreaterThanOrEqual(3);
      const firstRowBg = compositeCssOver(
        getComputedStyle(requireEl(root, ".cm-row")).backgroundColor,
        cardBg,
      );
      for (const sub of dewSubs) {
        const subSt = getComputedStyle(sub);
        expectContrastAtLeast(
          subSt.color,
          firstRowBg,
          4.5,
          `${mode} .cm-val-sub dew point`,
          parseComputedOpacity(subSt.opacity),
        );
      }

      const warnRiskIcon = requireEl(root, ".cm-val-main.is-pill.is-warn .cm-risk-icon");
      expect(warnRiskIcon.getAttribute("icon")).toBe("mdi:alert-outline");
      const warnRiskPill = warnRiskIcon.closest<HTMLElement>(".cm-val-main.is-pill.is-warn");
      expect(warnRiskPill?.parentElement?.querySelector(".mv-sr-only")?.textContent).toContain(
        "Erhöhte Feuchte",
      );
      const warnRiskBg = compositeCssOver(
        getComputedStyle(warnRiskPill as HTMLElement).backgroundColor,
        cardBg,
      );
      expectContrastAtLeast(
        getComputedStyle(warnRiskIcon).color,
        warnRiskBg,
        3.0,
        `${mode} warn .cm-risk-icon`,
      );

      const errRiskIcon = requireEl(root, ".cm-val-main.is-pill.is-error .cm-risk-icon");
      expect(errRiskIcon.getAttribute("icon")).toBe("mdi:alert");
      const errRiskPill = errRiskIcon.closest<HTMLElement>(".cm-val-main.is-pill.is-error");
      expect(errRiskPill?.parentElement?.querySelector(".mv-sr-only")?.textContent).toContain(
        "Schimmelrisiko",
      );
      const errRiskBg = compositeCssOver(
        getComputedStyle(errRiskPill as HTMLElement).backgroundColor,
        cardBg,
      );
      expectContrastAtLeast(
        getComputedStyle(errRiskIcon).color,
        errRiskBg,
        3.0,
        `${mode} error .cm-risk-icon`,
      );

      for (const pillSel of [".cm-val-main.is-pill.is-warn", ".cm-val-main.is-pill.is-error"]) {
        const pillStyle = getComputedStyle(requireEl(root, pillSel));
        const pillBg = compositeCssOver(pillStyle.backgroundColor, cardBg);
        expectContrastAtLeast(
          pillStyle.color,
          pillBg,
          4.5,
          `${mode} ${pillSel} text`,
          parseComputedOpacity(pillStyle.opacity),
        );
        expectContrastAtLeast(pillStyle.borderTopColor, cardBg, 3.0, `${mode} ${pillSel} border`);
      }

      const offlineRow = requireEl(root, ".cm-row.is-offline");
      const offlineBg = compositeCssOver(getComputedStyle(offlineRow).backgroundColor, cardBg);
      const offlineMutedSt = getComputedStyle(requireEl(offlineRow, ".cm-val-main.is-muted"));
      expectContrastAtLeast(
        offlineMutedSt.color,
        offlineBg,
        4.5,
        `${mode} offline muted text`,
        parseComputedOpacity(offlineMutedSt.opacity),
      );

      const offlineDrill = requireEl(
        offlineRow,
        ".cm-room-link .mv-drill-icon",
        `${mode} offline drill icon`,
      );
      const ds = getComputedStyle(offlineDrill);
      expectContrastAtLeast(
        ds.color,
        offlineBg,
        3.0,
        `${mode} offline drill icon`,
        parseComputedOpacity(ds.opacity),
      );

      for (const iconSel of [".cm-dehum-icon.is-ok", ".cm-dehum-icon.is-muted"]) {
        const is = getComputedStyle(requireEl(root, iconSel));
        expectContrastAtLeast(
          is.color,
          cardBg,
          3.0,
          `${mode} ${iconSel}`,
          parseComputedOpacity(is.opacity),
        );
      }

      // Polymorphic height parity (a.cm-room-link == 28px, button.cm-val-btn == span.cm-val-static == 28px)
      const roomLink = requireEl(root, "a.cm-room-link");
      const valBtn = requireEl<HTMLButtonElement>(root, "button.cm-val-btn");
      const valStatic = requireEl(root, "span.cm-val-static");
      expect(Math.round(roomLink.getBoundingClientRect().height)).toBe(28);
      expect(Math.round(valBtn.getBoundingClientRect().height)).toBe(28);
      expect(Math.round(valStatic.getBoundingClientRect().height)).toBe(28);
      expect(valBtn.getBoundingClientRect().width).toBeGreaterThanOrEqual(24);

      // Hover preserves warning/error pill semantics (no blue hover wash) while plain cells use --mv-hover-bg
      const warnPill = requireEl(root, ".cm-val-main.is-pill.is-warn");
      const warnBtn = warnPill.closest<HTMLButtonElement>("button.cm-val-btn");
      if (!warnBtn) {
        throw new Error(`${mode}: expected warn pill inside button.cm-val-btn`);
      }
      const errPill = requireEl(root, ".cm-val-main.is-pill.is-error");
      const errBtn = errPill.closest<HTMLButtonElement>("button.cm-val-btn");
      if (!errBtn) {
        throw new Error(`${mode}: expected error pill inside button.cm-val-btn`);
      }
      const hoverTargets = [valBtn, warnBtn, warnPill, errBtn, errPill];
      for (const el of hoverTargets) el.style.transition = "none";

      try {
        const warnBgRest = getComputedStyle(warnPill).backgroundColor;
        await userEvent.hover(warnBtn);
        expect(
          parseRgba(getComputedStyle(warnBtn).backgroundColor)[3],
          `${mode} warn pill button stays free of blue hover wash`,
        ).toBe(0);
        expect(
          getComputedStyle(warnPill).backgroundColor,
          `${mode} warn pill deepens on hover`,
        ).not.toBe(warnBgRest);
        const warnHoverSt = getComputedStyle(warnPill);
        const warnHoverBg = compositeCssOver(warnHoverSt.backgroundColor, cardBg);
        expectContrastAtLeast(
          warnHoverSt.color,
          warnHoverBg,
          4.5,
          `${mode} warn pill hovered text`,
          parseComputedOpacity(warnHoverSt.opacity),
        );

        const errBgRest = getComputedStyle(errPill).backgroundColor;
        await userEvent.hover(errBtn);
        expect(
          parseRgba(getComputedStyle(errBtn).backgroundColor)[3],
          `${mode} error pill button stays free of blue hover wash`,
        ).toBe(0);
        expect(
          getComputedStyle(errPill).backgroundColor,
          `${mode} error pill deepens on hover`,
        ).not.toBe(errBgRest);
        const errHoverSt = getComputedStyle(errPill);
        const errHoverBg = compositeCssOver(errHoverSt.backgroundColor, cardBg);
        expectContrastAtLeast(
          errHoverSt.color,
          errHoverBg,
          4.5,
          `${mode} error pill hovered text`,
          parseComputedOpacity(errHoverSt.opacity),
        );

        await userEvent.hover(valBtn);
        expect(
          parseRgba(getComputedStyle(valBtn).backgroundColor)[3],
          `${mode} plain metric button shows hover tint`,
        ).toBeGreaterThan(0);
      } finally {
        await userEvent.unhover(valBtn);
        for (const el of hoverTargets) el.style.transition = "";
      }

      if (!dark) {
        await commands.setReducedMotion("reduce");
        try {
          for (const sel of [
            ".cm-row",
            ".cm-room-link",
            ".cm-val-btn",
            ".cm-val-main",
            ".cm-val-main.is-pill.is-warn",
          ]) {
            const el = requireEl(root, sel);
            expect(getComputedStyle(el).transitionDuration, `reduced-motion ${sel}`).toBe("0s");
          }
        } finally {
          await commands.setReducedMotion("no-preference");
        }
      }

      cleanup();
    }

    // 412px mobile 2-band layout: room + airflow header band separated by divider from 2-col metric band with Temp./rF/Trocknen labels
    {
      const { card, haCard, cleanup } = await mountCard<MeltemClimateMatrixCard>({
        tag: "mv-browser-climate-matrix-card",
        width: 412,
        hostWidth: 396,
        config: { show_header: true, room_navigation_enabled: true },
        hass: makeBrowserHass(matrixContrastPayload),
        waitForSelector: ".cm-row",
      });
      const root = requireShadowRoot(card, "matrix mobile 2-band@412");
      assertNoOverflow(haCard, "matrix mobile 2-band@412");
      const firstRow = requireEl(root, ".cm-row");
      const roomCell = requireEl(firstRow, ".cm-room-cell");
      const flowCell = requireEl(firstRow, ".cm-cell-airflow");
      expect(getComputedStyle(roomCell).borderBottomStyle).toBe("solid");
      expect(getComputedStyle(flowCell).borderBottomStyle).toBe("solid");
      expect(
        Math.abs(roomCell.getBoundingClientRect().top - flowCell.getBoundingClientRect().top),
      ).toBeLessThanOrEqual(2);
      const visibleLabels = Array.from(firstRow.querySelectorAll<HTMLElement>(".cm-cell-lbl"))
        .filter(
          (el) => !el.classList.contains("mv-sr-only") && getComputedStyle(el).display !== "none",
        )
        .map((el) => el.textContent?.trim());
      expect(visibleLabels).toEqual(expect.arrayContaining(["Temp.", "rF", "Trocknen"]));
      expect(firstRow.textContent).toContain("TP");
      assertNonOverlappingTargets(collectRowInteractiveTargets(firstRow), "matrix@412 first row");
      cleanup();
    }
  });

  it("meltem-filter-maintenance-card renders remaining-life bar, uniform meta row, inline history, shared check banner with compact per-unit ack/pill, tabbed Meltem guide with shop links, and responsive LTR/RTL/Dark layout", async () => {
    const guideII = makeFilterReferenceGuide();
    const guideS = makeFilterReferenceGuide({
      series: "m_wrg_s",
      series_label: "M-WRG-S",
      recommended_kit_articles: "200095",
      heat_exchanger_vacuum_allowed: false,
      flaps_block_when_powered: true,
      legacy_soiling_monitor_possible: true,
      filters: [
        makeFilterReferenceItem({
          article_number: "200095",
          filter_type: "M-WRG-F",
          position: "both",
          filter_class: "ISO Coarse 60% (G4)",
          standard: true,
          end_disc_color: null,
          note_key: "s_standard_both",
        }),
        makeFilterReferenceItem({
          article_number: "200097",
          filter_type: "M-WRG-F7",
          position: "outdoor",
          filter_class: "ISO ePM1 60% (F7)",
          standard: false,
          end_disc_color: null,
          note_key: "s_outdoor_allergy",
        }),
        makeFilterReferenceItem({
          article_number: "200096",
          filter_type: "M-WRG-FK",
          position: "outdoor",
          filter_class: "ISO Coarse 60% (G4)",
          standard: false,
          end_disc_color: null,
          note_key: "s_outdoor_carbon",
        }),
      ],
    });

    const buildPayload = (canManage: boolean) =>
      makeBrowserFilterPayload({
        entry_id: "e1",
        can_manage: canManage,
        reference_guides: [guideII, guideS],
        filters: [
          makeFilterMaintenanceItem({
            unit_key: "slave_3",
            name: "Gäste-WC",
            profile_label: "M-WRG-S (-F)",
            filter_change_due: true,
            days_until_filter_change: 0,
            history: [],
            navigation_path: "room-slave-3",
          }),
          makeFilterMaintenanceItem({
            unit_key: "slave_2",
            name: "Wohnzimmer",
            profile_label: "M-WRG-II (-FC)",
            filter_change_due: false,
            days_until_filter_change: 150,
            check_recommended: true,
            check_acknowledged: false,
            heating_season_hint: true,
            last_changed_at: "2026-06-15T10:00:00+00:00",
            last_change_entity_id: "sensor.living_last_change",
            operating_hours: 9420,
            fan_motor_hours: 9100,
            operating_hours_entity_id: "sensor.living_op",
            fan_motor_hours_entity_id: "sensor.living_fan",
            history: [
              makeFilterHistoryEntry({
                changed_at: "2026-06-15T10:00:00+00:00",
                previous_remaining_days: 12,
                new_remaining_days: 365,
              }),
              makeFilterHistoryEntry({
                changed_at: "2025-06-10T09:00:00+00:00",
                previous_remaining_days: 5,
                new_remaining_days: 365,
              }),
            ],
            navigation_path: "room-slave-2",
          }),
          makeFilterMaintenanceItem({
            unit_key: "slave_4",
            name: "Badezimmer",
            profile_label: "M-WRG-S (-F)",
            filter_change_due: false,
            days_until_filter_change: 210,
            check_recommended: false,
            check_acknowledged: true,
            heating_season_hint: false,
            history: [
              makeFilterHistoryEntry({
                changed_at: "2026-07-01T08:00:00+00:00",
                previous_remaining_days: 18,
                new_remaining_days: 365,
              }),
            ],
            navigation_path: "room-slave-4",
          }),
        ],
      });

    // 1. Admin interactive flow: compact header, elapsed bar polarity, uniform meta row with mixed series,
    //    inline history toggle (only >= 2 entries), check-strip tooltip + optimistic ack, and tabbed Meltem shop guide.
    const adminPayload = buildPayload(true);
    const sentMessages: Array<Readonly<HassWebSocketMessage>> = [];
    {
      const { card, cleanup } = await mountCard<MeltemFilterMaintenanceCard>({
        tag: "mv-browser-filter-maintenance-card",
        width: 960,
        hostWidth: 720,
        config: { show_header: true, room_navigation_enabled: true },
        hass: makeBrowserHass(async (msg) => {
          if (msg.type === "meltem_ventilation/filter_maintenance") return adminPayload;
          sentMessages.push(msg);
          return { ok: true };
        }),
        waitForSelector: ".fm-check-banner",
      });

      const root = requireShadowRoot(card, "filter maintenance admin");
      const rows = Array.from(root.querySelectorAll<HTMLElement>(".fm-filter-row"));
      expect(rows).toHaveLength(3);

      // Remaining-life bar polarity: due -> 0% with .is-due track & >= 6px red stub, 150 d left -> 41%, 210 d left -> 58%
      const dueTrack = requireEl(rows[0], ".fm-bar-track");
      expect(dueTrack.classList.contains("is-due")).toBe(true);
      expect(dueTrack.getAttribute("aria-valuenow")).toBe("0");
      const dueFill = requireEl(rows[0], ".fm-bar-fill.due");
      expect(dueFill.getAttribute("style")).toContain("width: 0%");
      expect(dueFill.getBoundingClientRect().width).toBeGreaterThanOrEqual(6);
      expect(requireEl(rows[1], ".fm-bar-track").getAttribute("aria-valuenow")).toBe("41");
      expect(requireEl(rows[2], ".fm-bar-track").getAttribute("aria-valuenow")).toBe("58");

      // Single-line compact row header & mixed-series label in uniform-height .fm-meta-row below the bar
      const livingStatus = requireEl(rows[1], ".fm-status-readout");
      expect(livingStatus.textContent).toContain("Noch 150");
      expect(livingStatus.textContent).toContain("ca.");
      const livingMetaRow = requireEl(rows[1], ".fm-meta-row");
      expect(livingMetaRow.getBoundingClientRect().height).toBeGreaterThanOrEqual(28);
      expect(requireEl(livingMetaRow, ".fm-profile-tag").textContent?.trim()).toBe("M-WRG-II");
      expect(requireEl(rows[2], ".fm-meta-row .fm-profile-tag").textContent?.trim()).toBe(
        "M-WRG-S",
      );

      // Ghost .fm-history-toggle shown ONLY for history.length >= 2 (living has 2; bath has 1 -> hidden)
      expect(rows[2].querySelector(".fm-history-toggle")).toBeNull();
      const historyToggle = requireEl<HTMLButtonElement>(
        rows[1],
        "button.fm-history-toggle",
        "living history toggle",
      );
      expect(historyToggle.getAttribute("aria-expanded")).toBe("false");
      expect(historyToggle.textContent).toContain("Verlauf (2)");
      historyToggle.click();
      await card.updateComplete;
      expect(historyToggle.getAttribute("aria-expanded")).toBe("true");

      // .fm-history-panel sits immediately beneath .fm-meta-row and BEFORE .fm-season-tip
      const historyPanel = requireEl(rows[1], ".fm-history-panel", "living history panel");
      expect(livingMetaRow.nextElementSibling).toBe(historyPanel);
      const historyItems = Array.from(historyPanel.querySelectorAll(".fm-history-item"));
      expect(historyItems).toHaveLength(2);
      expect(historyItems[0].textContent).toContain("12 → 365");
      expect(root.querySelector("form.fm-log-form")).toBeNull();

      // Heating-season hint + last-changed metadata & hass-more-info click
      const seasonTip = requireEl(rows[1], ".fm-season-tip", "heating-season hint");
      expect(seasonTip.textContent).toContain("Heizperiode");

      const lastChangeBtn = Array.from(
        rows[1].querySelectorAll<HTMLButtonElement>("button.fm-meta-link"),
      ).find((b) => b.textContent?.includes("Wechsel:"));
      expect(lastChangeBtn, "last-change button").toBeDefined();
      const moreInfoIds: string[] = [];
      const onMoreInfo = (ev: Event): void => {
        const detail = (ev as CustomEvent<{ entityId?: string }>).detail;
        if (detail?.entityId) moreInfoIds.push(detail.entityId);
      };
      card.addEventListener("hass-more-info", onMoreInfo);
      lastChangeBtn?.click();
      card.removeEventListener("hass-more-info", onMoreInfo);
      expect(moreInfoIds).toEqual(["sensor.living_last_change"]);

      // Single shared .fm-check-banner above .fm-filter-list with <mv-tooltip> + compact per-unit .fm-ack-btn
      const checkBanner = requireEl(root, ".fm-check-banner", "shared half-year check banner");
      expect(checkBanner.nextElementSibling?.classList.contains("fm-filter-list")).toBe(true);
      expect(checkBanner.textContent).toContain("Halbzeitprüfung");
      const checkTip = requireEl<MeltemTooltip>(checkBanner, "mv-tooltip", "check banner tooltip");
      await checkTip.updateComplete;
      const checkTipBtn = requireEl<HTMLButtonElement>(
        requireShadowRoot(checkTip, "check banner tooltip"),
        "button.mv-tip-btn",
      );
      checkTipBtn.click();
      await checkTip.updateComplete;
      const checkTipBubble = requireEl(
        requireShadowRoot(checkTip, "check banner tooltip open"),
        ".mv-tip-bubble.is-open",
      );
      expect(checkTipBubble.textContent).toContain("DIN 1946-6");
      checkTipBtn.click();
      await checkTip.updateComplete;

      const ackBtn = requireEl<HTMLButtonElement>(
        rows[1],
        ".fm-meta-actions button.fm-ack-btn",
        "ack button",
      );
      ackBtn.click();
      await vi.waitFor(() => {
        expect(
          sentMessages.some((m) => m.type === "meltem_ventilation/acknowledge_filter_check"),
        ).toBe(true);
      });
      await card.updateComplete;
      expect(
        sentMessages.find((m) => m.type === "meltem_ventilation/acknowledge_filter_check"),
      ).toEqual({
        type: "meltem_ventilation/acknowledge_filter_check",
        unit: "slave_2",
        entry_id: "e1",
        language: "de",
      });
      // Optimistic ack immediately hides .fm-check-banner and replaces .fm-ack-btn with .fm-checked-pill
      expect(root.querySelector(".fm-check-banner")).toBeNull();
      expect(rows[1].querySelector(".fm-ack-btn")).toBeNull();
      expect(requireEl(rows[1], ".fm-checked-pill").textContent).toContain("Geprüft");

      // Reference guide top divider + modal trigger + segmented WAI-ARIA series tabs + official shop links + swatches
      const guideWrap = requireEl(root, ".fm-guide-wrap", "guide section wrapper");
      expect(getComputedStyle(guideWrap).borderTopStyle).toBe("solid");
      const guideTrigger = requireEl<HTMLButtonElement>(
        guideWrap,
        "button.fm-guide-trigger",
        "Meltem guide trigger",
      );
      const guideDialog = requireEl<HTMLDialogElement>(
        root,
        "dialog.fm-guide-dialog",
        "Meltem guide dialog",
      );
      expect(guideDialog.open).toBe(false);
      guideTrigger.click();
      await card.updateComplete;
      expect(guideDialog.open).toBe(true);

      const tabs = Array.from(
        guideDialog.querySelectorAll<HTMLButtonElement>('.fm-guide-tabs [role="tab"]'),
      );
      expect(tabs).toHaveLength(2);
      expect(tabs[0].textContent?.trim()).toBe("M-WRG-II");
      expect(tabs[0].getAttribute("aria-selected")).toBe("true");
      expect(tabs[1].textContent?.trim()).toBe("M-WRG-S");
      expect(tabs[1].getAttribute("aria-selected")).toBe("false");

      // M-WRG-II active panel: series shop link, article links, turquoise/yellow swatches, maintenance bullets
      const seriesShopLink = requireEl<HTMLAnchorElement>(
        guideDialog,
        "a.fm-shop-link",
        "M-WRG-II shop link",
      );
      expect(seriesShopLink.href).toBe("https://shop.meltem.com/m-wrg-ii-ersatzfilter");
      const iiArticleLinks = Array.from(
        guideDialog.querySelectorAll<HTMLAnchorElement>("a.fm-article-link"),
      );
      expect(iiArticleLinks.map((a) => a.href)).toEqual([
        "https://shop.meltem.com/search?q=200335",
        "https://shop.meltem.com/search?q=200191",
        "https://shop.meltem.com/search?q=200267",
      ]);
      const guideBody = requireEl(guideDialog, ".fm-guide-body", "guide body");
      expect(guideBody.textContent).toContain("DIN 1946-6");
      expect(guideBody.textContent).toContain("Einweg-Filterpatronen");
      expect(guideBody.textContent).toContain("Netzschalter");
      expect(guideBody.querySelector(".fm-disc-dot.is-turquoise")).not.toBeNull();
      expect(guideBody.querySelector(".fm-disc-dot.is-yellow")).not.toBeNull();
      expect(guideBody.textContent).toContain("Endscheibe: türkis");
      expect(guideBody.textContent).toContain("Endscheibe: gelb");

      // Switch to M-WRG-S tab: updates shop link, articles, flap warning, no-vacuum warning, legacy note
      tabs[1].click();
      await card.updateComplete;
      expect(tabs[1].getAttribute("aria-selected")).toBe("true");
      expect(requireEl<HTMLAnchorElement>(guideDialog, "a.fm-shop-link").href).toBe(
        "https://shop.meltem.com/m-wrg-ersatzfilter",
      );
      const sArticleLinks = Array.from(
        guideDialog.querySelectorAll<HTMLAnchorElement>("a.fm-article-link"),
      );
      expect(sArticleLinks.map((a) => a.href)).toEqual([
        "https://shop.meltem.com/search?q=200095",
        "https://shop.meltem.com/search?q=200097",
        "https://shop.meltem.com/search?q=200096",
      ]);
      expect(guideBody.textContent).toContain("Luftklappen");
      expect(guideBody.textContent).toContain("nicht absaugen");
      expect(guideBody.textContent).toContain("05/2017");

      cleanup();
    }

    // 2. Non-admin (can_manage: false) shows shared banner + compact inline check pill without .fm-ack-btn
    {
      const nonAdminPayload = buildPayload(false);
      const { card, cleanup } = await mountCard<MeltemFilterMaintenanceCard>({
        tag: "mv-browser-filter-maintenance-card",
        width: 760,
        hostWidth: 640,
        config: { show_header: true, room_navigation_enabled: true },
        hass: makeBrowserHass(nonAdminPayload),
        waitForSelector: ".fm-check-banner",
      });
      const root = requireShadowRoot(card, "filter maintenance non-admin");
      expect(root.querySelectorAll(".fm-check-banner")).toHaveLength(1);
      expect(root.querySelector(".fm-ack-btn")).toBeNull();
      const checkPill = requireEl(root, ".fm-check-pill", "non-admin inline check pill");
      expect(checkPill.textContent).toContain("Prüfung empfohlen");
      const toggles = Array.from(root.querySelectorAll<HTMLButtonElement>(".fm-history-toggle"));
      expect(toggles).toHaveLength(1);
      toggles[0].click();
      await card.updateComplete;
      expect(root.querySelectorAll(".fm-history-item")).toHaveLength(2);
      expect(root.querySelector(".fm-log-form")).toBeNull();
      expect(root.querySelector("button.fm-guide-trigger")).not.toBeNull();
      cleanup();
    }

    // 3. Responsive layout, >= 24px touch targets, and zero horizontal overflow at 320px/360px LTR, 360px RTL, and 960px Dark
    for (const sc of [
      { label: "320px LTR", width: 320, hostWidth: 304, dark: false, rtl: false },
      { label: "360px LTR", width: 360, hostWidth: 344, dark: false, rtl: false },
      { label: "360px RTL", width: 360, hostWidth: 344, dark: false, rtl: true },
      { label: "960px Dark", width: 960, hostWidth: 920, dark: true, rtl: false },
    ] as const) {
      const { card, haCard, wrap, cleanup } = await mountCard<MeltemFilterMaintenanceCard>({
        tag: "mv-browser-filter-maintenance-card",
        width: sc.width,
        height: 1600,
        hostWidth: sc.hostWidth,
        dark: sc.dark,
        rtl: sc.rtl,
        config: { show_header: true, room_navigation_enabled: true },
        hass: makeBrowserHass(adminPayload),
        waitForSelector: "button.fm-guide-trigger",
      });
      const root = requireShadowRoot(card, `filter maintenance ${sc.label}`);
      requireEl<HTMLButtonElement>(root, "button.fm-history-toggle").click();
      requireEl<HTMLButtonElement>(root, "button.fm-guide-trigger").click();
      await card.updateComplete;

      assertNoOverflow(haCard, `filter maintenance ${sc.label} ha-card`);
      assertNoOverflow(
        requireEl(root, ".fm-guide-dialog-surface"),
        `filter maintenance ${sc.label} guide dialog`,
      );
      assertNoOverflow(wrap, `filter maintenance ${sc.label} wrap`);
      assertNoOverflow(document.documentElement, `filter maintenance ${sc.label} document`);

      const controls = Array.from(
        root.querySelectorAll<HTMLElement>("button, a[href], summary"),
      ).filter((el) => {
        const r = el.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      });
      expect(controls.length, `filter maintenance ${sc.label} visible controls`).toBeGreaterThan(5);
      for (const el of controls) {
        const r = el.getBoundingClientRect();
        const desc = `<${el.tagName.toLowerCase()} class="${el.className}">`;
        expect(
          r.width,
          `filter maintenance ${sc.label} ${desc} width >= 24px`,
        ).toBeGreaterThanOrEqual(24);
        expect(
          r.height,
          `filter maintenance ${sc.label} ${desc} height >= 24px`,
        ).toBeGreaterThanOrEqual(24);
      }

      cleanup();
    }
  });
});
