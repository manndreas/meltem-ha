import { describe, expect, it, vi } from "vitest";

import type { MeltemClimateChartCard } from "../../src/cards/climate_chart/climate-chart-card.ts";
import type { MeltemClimateMatrixCard } from "../../src/cards/climate_matrix/climate-matrix-card.ts";
import type { MeltemHeatRecoveryCard } from "../../src/cards/hrv/hrv-card.ts";
import type { RoomOverviewPayload } from "../../src/generated/ws_types.ts";
import { makeClimateMatrixUnit } from "../helpers/fixtures.ts";
import {
  assertNoOverflow,
  makeBrowserChartMeta,
  makeBrowserHass,
  makeBrowserMatrixPayload,
  makeBrowserMultiRoomMeta,
  makeBrowserRoomPayload,
  mountCard,
  setupBrowserSuite,
  TEST_NOW_MS,
} from "./browser_helpers.ts";

setupBrowserSuite();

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

    const colorCanvas = document.createElement("canvas");
    colorCanvas.width = 1;
    colorCanvas.height = 1;
    const colorCtx = colorCanvas.getContext("2d", { willReadFrequently: true })!;
    const parseColor = (cssColor: string): [number, number, number, number] => {
      colorCtx.clearRect(0, 0, 1, 1);
      colorCtx.fillStyle = "rgba(0,0,0,0)";
      colorCtx.fillStyle = cssColor;
      colorCtx.fillRect(0, 0, 1, 1);
      const d = colorCtx.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2], d[3] / 255];
    };
    const overBg = (
      fg: [number, number, number, number],
      bg: [number, number, number],
      extraAlpha = 1,
    ): [number, number, number] => {
      const a = fg[3] * extraAlpha;
      return [
        Math.round(fg[0] * a + bg[0] * (1 - a)),
        Math.round(fg[1] * a + bg[1] * (1 - a)),
        Math.round(fg[2] * a + bg[2] * (1 - a)),
      ];
    };
    const ratio = (a: [number, number, number], b: [number, number, number]): number => {
      const lum = (rgb: [number, number, number]): number => {
        const lin = rgb.map((v) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
      };
      const l1 = lum(a);
      const l2 = lum(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };

    // Standalone resolution without HA root theme CSS variables (guards against IACVT in color-mix)
    {
      expect(document.documentElement.style.getPropertyValue("--primary-text-color")).toBe("");
      const wrap = document.createElement("div");
      wrap.style.width = "480px";
      const standalone = document.createElement("mv-browser-hrv-card") as MeltemHeatRecoveryCard;
      standalone.setConfig({ unit: "slave_2", show_header: true });
      standalone.hass = makeBrowserHass(sampleHrvRoom);
      wrap.appendChild(standalone);
      document.body.appendChild(wrap);
      await vi.waitFor(() => {
        expect(standalone.shadowRoot?.querySelector(".mv-hrv-arrow.is-extract")).not.toBeNull();
      });
      await standalone.updateComplete;
      const extArrow = standalone.shadowRoot!.querySelector<SVGElement>(
        ".mv-hrv-arrow.is-extract:not(.is-entry)",
      )!;
      expect(parseColor(getComputedStyle(extArrow).stroke)[3]).toBeGreaterThan(0);
      const node = standalone.shadowRoot!.querySelector<HTMLElement>(".mv-hrv-node-extract")!;
      expect(parseColor(getComputedStyle(node).borderInlineStartColor)[3]).toBeGreaterThan(0);
      wrap.remove();
    }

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

      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".mv-hrv-svg")?.classList.contains("is-narrow")).toBe(
          sc.expectNarrow,
        );
      });
      await card.updateComplete;

      const svg = card.shadowRoot!.querySelector<SVGElement>(".mv-hrv-svg")!;
      const rect = svg.getBoundingClientRect();
      expect(rect.width).toBeGreaterThan(80);
      expect(rect.height).toBeGreaterThan(40);
      expect(svg.getAttribute("viewBox")).toBe(sc.expectNarrow ? "0 0 260 96" : "0 0 180 132");

      const schematic = card.shadowRoot!.querySelector<HTMLElement>(".mv-hrv-schematic")!;
      expect(getComputedStyle(schematic).gridTemplateColumns.trim().split(/\s+/)).toHaveLength(
        sc.expectNarrow ? 2 : 3,
      );
      expect(getComputedStyle(svg).transform).toBe(sc.rtl ? "matrix(-1, 0, 0, 1, 0, 0)" : "none");
      for (const cls of [".mv-hrv-node-outdoor", ".mv-hrv-node-exhaust"]) {
        const icon = card.shadowRoot!.querySelector<HTMLElement>(
          `${cls} .mv-hrv-node-head-main ha-icon`,
        )!;
        expect(getComputedStyle(icon).transform).toBe(
          sc.rtl ? "matrix(-1, 0, 0, 1, 0, 0)" : "none",
        );
      }

      const dehumBtn = card.shadowRoot!.querySelector<HTMLElement>(
        ".mv-hrv-kpi-tile-wrap > button.mv-kpi-tile",
      )!;
      expect(dehumBtn.getBoundingClientRect().height).toBeGreaterThanOrEqual(40);
      expect(card.shadowRoot?.querySelectorAll(".mv-hrv-stream-flow").length).toBe(2);
      assertNoOverflow(haCard, `hrv@${sc.hostWidth}`);

      // Verify Light & Dark WCAG 2.1 AA contrast on stream borders, SVG stops/arrows, drill chevrons, and core badge
      if (sc.width === 360 && !sc.rtl) {
        const mode = sc.dark ? "Dark" : "Light";
        const boxBg = overBg(
          parseColor(getComputedStyle(svg.querySelector(".mv-hrv-box")!).fill),
          cardBg,
        );
        for (const stop of Array.from(svg.querySelectorAll<SVGStopElement>("stop"))) {
          const stopRgb = overBg(parseColor(getComputedStyle(stop).stopColor), boxBg);
          expect(ratio(stopRgb, boxBg), `${mode} HRV SVG gradient stop`).toBeGreaterThanOrEqual(
            3.0,
          );
        }
        for (const arrow of Array.from(svg.querySelectorAll<SVGElement>(".mv-hrv-arrow"))) {
          const st = getComputedStyle(arrow);
          const op = Number(st.opacity) || 1;
          const arrowRgb = overBg(parseColor(st.stroke), boxBg, op);
          expect(ratio(arrowRgb, boxBg), `${mode} HRV SVG arrow`).toBeGreaterThanOrEqual(3.0);
        }
        for (const node of Array.from(
          card.shadowRoot!.querySelectorAll<HTMLElement>(".mv-hrv-node"),
        )) {
          const st = getComputedStyle(node);
          const nodeBg = overBg(parseColor(st.backgroundColor), cardBg);
          const stripeRgb = overBg(parseColor(st.borderInlineStartColor), cardBg);
          expect(
            ratio(stripeRgb, cardBg),
            `${mode} node start stripe vs card`,
          ).toBeGreaterThanOrEqual(3.0);
          expect(
            ratio(stripeRgb, nodeBg),
            `${mode} node start stripe vs node`,
          ).toBeGreaterThanOrEqual(3.0);
          const headFg = overBg(
            parseColor(getComputedStyle(node.querySelector(".mv-hrv-node-head")!).color),
            nodeBg,
          );
          expect(ratio(headFg, nodeBg), `${mode} node head text`).toBeGreaterThanOrEqual(4.5);
          const drill = node.querySelector<HTMLElement>(".mv-drill-icon");
          if (drill) {
            const drillSt = getComputedStyle(drill);
            expect(Number(drillSt.opacity)).toBeGreaterThanOrEqual(0.75);
            const drillRgb = overBg(parseColor(drillSt.color), nodeBg, Number(drillSt.opacity));
            expect(ratio(drillRgb, nodeBg), `${mode} node drill chevron`).toBeGreaterThanOrEqual(
              3.0,
            );
          }
        }
        const coreBadge = card.shadowRoot!.querySelector<HTMLElement>(
          ".mv-hrv-core-badge.is-good",
        )!;
        const coreBorderRgb = overBg(
          parseColor(getComputedStyle(coreBadge).borderTopColor),
          cardBg,
        );
        expect(
          ratio(coreBorderRgb, cardBg),
          `${mode} core badge .is-good border`,
        ).toBeGreaterThanOrEqual(3.0);
        const coreLabelRgb = overBg(
          parseColor(getComputedStyle(card.shadowRoot!.querySelector(".mv-hrv-core-label")!).color),
          cardBg,
        );
        expect(ratio(coreLabelRgb, cardBg), `${mode} core label`).toBeGreaterThanOrEqual(4.5);
      }

      if (sc.width === 360 && !sc.dark && !sc.rtl) {
        const tooltips = Array.from(card.shadowRoot?.querySelectorAll("mv-tooltip") ?? []);
        expect(tooltips.length).toBeGreaterThanOrEqual(2);
        for (const tip of tooltips) {
          const btn = tip.shadowRoot?.querySelector<HTMLButtonElement>("button.mv-tip-btn");
          btn?.click();
          await card.updateComplete;
          assertNoOverflow(haCard, "hrv@360 open tooltip");
          if (tip.classList.contains("mv-hrv-kpi-tip")) {
            expect(getComputedStyle(tip).zIndex).toBe("50");
          }
          btn?.click();
          await card.updateComplete;
        }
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
      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".mv-hrv-svg")?.classList.contains("is-narrow")).toBe(
          true,
        );
      });
      assertNoOverflow(haCard, `hrv-3col@${hostWidth}`);
      expect(
        card
          .shadowRoot!.querySelector<HTMLElement>("button.mv-hrv-unit-pill")!
          .getBoundingClientRect().height,
      ).toBeGreaterThanOrEqual(24);
      expect(
        card
          .shadowRoot!.querySelector<HTMLElement>("button.mv-hrv-chart-btn")!
          .getBoundingClientRect().height,
      ).toBeGreaterThanOrEqual(24);
      cleanup();
    }
  });

  it("meltem-climate-chart-card renders room SVG trends, RTL select chevron, scrub bounds, 7d X-axis, WCAG contrast, and zero-CLS stale switch cleanly", async () => {
    const sampleChartMeta = makeBrowserChartMeta({ operation_mode: "co2_control" });

    const colorCanvas = document.createElement("canvas");
    colorCanvas.width = 1;
    colorCanvas.height = 1;
    const colorCtx = colorCanvas.getContext("2d", { willReadFrequently: true })!;
    const parseColor = (cssColor: string): [number, number, number, number] => {
      colorCtx.clearRect(0, 0, 1, 1);
      colorCtx.fillStyle = "rgba(0,0,0,0)";
      colorCtx.fillStyle = cssColor;
      colorCtx.fillRect(0, 0, 1, 1);
      const d = colorCtx.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2], d[3] / 255];
    };
    const overBg = (
      fg: [number, number, number, number],
      bg: [number, number, number],
    ): [number, number, number] => {
      const a = fg[3];
      return [
        Math.round(fg[0] * a + bg[0] * (1 - a)),
        Math.round(fg[1] * a + bg[1] * (1 - a)),
        Math.round(fg[2] * a + bg[2] * (1 - a)),
      ];
    };
    const ratio = (a: [number, number, number], b: [number, number, number]): number => {
      const lum = (rgb: [number, number, number]): number => {
        const lin = rgb.map((v) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
      };
      const l1 = lum(a);
      const l2 = lum(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };

    // Standalone resolution without HA root theme CSS variables (guards against IACVT in color-mix)
    {
      expect(document.documentElement.style.getPropertyValue("--primary-text-color")).toBe("");
      const wrap = document.createElement("div");
      wrap.style.width = "360px";
      const standalone = document.createElement(
        "mv-browser-climate-chart-card",
      ) as MeltemClimateChartCard;
      standalone.setConfig({
        unit: "slave_2",
        default_metric: "temp",
        show_unit_selector: true,
        show_header: true,
      });
      standalone.hass = makeBrowserHass(async (msg) => {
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
      });
      wrap.appendChild(standalone);
      document.body.appendChild(wrap);
      await vi.waitFor(() => {
        expect(standalone.shadowRoot?.querySelector(".mc-swatch-area")).not.toBeNull();
      });
      await standalone.updateComplete;
      const sel = standalone.shadowRoot!.querySelector<HTMLSelectElement>(
        "select.mv-select.mc-unit-select",
      )!;
      expect(parseColor(getComputedStyle(sel).borderTopColor)[3]).toBeGreaterThan(0);
      const activeTab = standalone.shadowRoot!.querySelector<HTMLElement>(".mc-tab.is-active")!;
      expect(parseColor(getComputedStyle(activeTab).borderTopColor)[3]).toBeGreaterThan(0);
      expect(parseColor(getComputedStyle(activeTab).backgroundColor)[3]).toBeGreaterThan(0);
      const swatch = standalone.shadowRoot!.querySelector<HTMLElement>(".mc-swatch-area")!;
      expect(parseColor(getComputedStyle(swatch).borderTopColor)[3]).toBeGreaterThan(0);
      wrap.remove();
    }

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
      const skelPlot = skel.card.shadowRoot!.querySelector<HTMLElement>(".mc-skel-plot")!;
      expect(skel.haCard.classList.contains("is-chrome-state")).toBe(true);
      expect(skel.card.shadowRoot!.querySelector(".mv-skeleton")?.getAttribute("role")).toBe(
        "status",
      );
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
            const ids = (msg.statistic_ids as string[]) ?? [];
            const out: Record<string, unknown[]> = {};
            for (const id of ids) {
              const v = id.includes("co2")
                ? 860
                : id.includes("outdoor")
                  ? 4.5
                  : id.includes("supply")
                    ? 19.6
                    : 21.8;
              out[id] = [
                { start: TEST_NOW_MS - 6 * 86_400_000, mean: v - 1.5, min: v - 2, max: v },
                { start: TEST_NOW_MS - 3 * 86_400_000, mean: v - 0.5, min: v - 1, max: v + 0.5 },
                { start: TEST_NOW_MS - 2 * 3_600_000, mean: v - 0.2, min: v - 1, max: v + 0.5 },
                { start: TEST_NOW_MS - 3_600_000, mean: v, min: v - 0.5, max: v + 0.5 },
              ];
            }
            return out;
          }
          const ids = (msg.entity_ids as string[]) ?? [];
          if (deferAirflow && ids.some((id) => id.includes("flow"))) {
            return await new Promise<Record<string, unknown>>((resolve) => {
              deferredAirflow.resolve = resolve;
            });
          }
          const out: Record<string, unknown[]> = {};
          for (const id of ids) {
            const v = id.includes("co2")
              ? 860
              : id.includes("outdoor")
                ? 4.5
                : id.includes("supply")
                  ? 19.6
                  : 21.8;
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
      const svg = card.shadowRoot!.querySelector<SVGElement>(".mc-plot-svg")!;
      const rect = svg.getBoundingClientRect();
      expect(rect.width).toBeGreaterThan(120);
      expect(rect.height).toBeGreaterThan(width >= 760 ? 200 : 100);
      assertNoOverflow(haCard, `chart@${width}`);

      // Unit selector: pills on wide, native select with RTL chevron & WCAG 1.4.11 border on narrow
      if (width >= 760) {
        expect(card.shadowRoot?.querySelector(".mc-unit-pills")).not.toBeNull();
      } else {
        const unitSelect = card.shadowRoot!.querySelector<HTMLSelectElement>(
          "select.mv-select.mc-unit-select",
        )!;
        if (rtl) {
          expect(getComputedStyle(unitSelect).backgroundPositionX).toBe("11px");
        } else {
          expect(getComputedStyle(unitSelect).backgroundPositionX).not.toBe("11px");
        }
        if (width === 360 && !rtl) {
          const selSt = getComputedStyle(unitSelect);
          const selBg = overBg(parseColor(selSt.backgroundColor), cardBg);
          const selBorder = overBg(parseColor(selSt.borderTopColor), cardBg);
          expect(
            ratio(selBorder, cardBg),
            `${mode} .mv-select border vs card`,
          ).toBeGreaterThanOrEqual(3.0);
          expect(ratio(selBorder, selBg), `${mode} .mv-select border vs bg`).toBeGreaterThanOrEqual(
            3.0,
          );
        }
      }

      // Light & Dark WCAG 2.1 AA contrast checks for tabs, axes, legend (active + hidden), and area swatches
      if ((width === 360 || width === 760) && !rtl) {
        const activeTab = card.shadowRoot!.querySelector<HTMLElement>(".mc-tab.is-active")!;
        const activeTabSt = getComputedStyle(activeTab);
        const activeTabBg = overBg(parseColor(activeTabSt.backgroundColor), cardBg);
        const activeTabBorder = overBg(parseColor(activeTabSt.borderTopColor), cardBg);
        expect(
          ratio(activeTabBorder, cardBg),
          `${mode} .mc-tab.is-active border vs card`,
        ).toBeGreaterThanOrEqual(3.0);
        expect(
          ratio(activeTabBorder, activeTabBg),
          `${mode} .mc-tab.is-active border vs tint`,
        ).toBeGreaterThanOrEqual(3.0);
        const activeIcon = activeTab.querySelector<HTMLElement>(".mc-tab-label ha-icon")!;
        expect(
          ratio(overBg(parseColor(getComputedStyle(activeIcon).color), activeTabBg), activeTabBg),
          `${mode} .mc-tab.is-active icon`,
        ).toBeGreaterThanOrEqual(3.0);
        const inactiveTab = card.shadowRoot!.querySelector<HTMLElement>(".mc-tab:not(.is-active)")!;
        const inactiveTabBg = overBg(
          parseColor(getComputedStyle(inactiveTab).backgroundColor),
          cardBg,
        );
        const inactiveLbl = inactiveTab.querySelector<HTMLElement>(".mc-tab-label")!;
        expect(
          ratio(
            overBg(parseColor(getComputedStyle(inactiveLbl).color), inactiveTabBg),
            inactiveTabBg,
          ),
          `${mode} inactive .mc-tab-label`,
        ).toBeGreaterThanOrEqual(4.5);

        for (const cls of [".mc-y-unit", ".mc-y-tick", ".mc-x-axis"] as const) {
          const el = card.shadowRoot!.querySelector<HTMLElement>(cls)!;
          expect(
            ratio(overBg(parseColor(getComputedStyle(el).color), cardBg), cardBg),
            `${mode} ${cls}`,
          ).toBeGreaterThanOrEqual(4.5);
        }

        const swatchArea = card.shadowRoot!.querySelector<HTMLElement>(".mc-swatch-area")!;
        expect(
          ratio(overBg(parseColor(getComputedStyle(swatchArea).borderTopColor), cardBg), cardBg),
          `${mode} .mc-swatch-area border`,
        ).toBeGreaterThanOrEqual(3.0);

        const legBtns = Array.from(
          card.shadowRoot!.querySelectorAll<HTMLButtonElement>("button.mc-leg-btn"),
        );
        const activeLegRatio = ratio(
          overBg(parseColor(getComputedStyle(legBtns[0]).color), cardBg),
          cardBg,
        );
        expect(activeLegRatio, `${mode} active legend label`).toBeGreaterThanOrEqual(4.5);
        legBtns[0].click();
        await card.updateComplete;
        const hiddenLeg = card.shadowRoot!.querySelector<HTMLButtonElement>(
          "button.mc-leg-btn.is-hidden",
        )!;
        const hiddenVal = hiddenLeg.querySelector<HTMLElement>(".mc-leg-val")!;
        const hiddenTargetColor = getComputedStyle(hiddenVal).color;
        await vi.waitFor(() => {
          expect(getComputedStyle(hiddenLeg).color).toBe(hiddenTargetColor);
        });
        const hiddenLegRatio = ratio(
          overBg(parseColor(getComputedStyle(hiddenLeg).color), cardBg),
          cardBg,
        );
        expect(hiddenLegRatio, `${mode} hidden legend label`).toBeGreaterThanOrEqual(4.5);
        expect(hiddenLegRatio, `${mode} hidden legend quieter than active`).toBeLessThan(
          activeLegRatio,
        );
        expect(
          ratio(overBg(parseColor(hiddenTargetColor), cardBg), cardBg),
          `${mode} hidden legend value`,
        ).toBeGreaterThanOrEqual(4.5);
        // Focus-visible outlines on tabs, plot, and legend are never clipped by ancestor overflow: hidden
        expect(getComputedStyle(haCard).overflow).toBe("visible");
        expect(
          getComputedStyle(card.shadowRoot!.querySelector<HTMLElement>(".mc-tabs")!).overflow,
        ).toBe("visible");
        expect(
          getComputedStyle(card.shadowRoot!.querySelector<HTMLElement>(".mc-plot-wrap")!).overflow,
        ).toBe("visible");
        expect(
          getComputedStyle(card.shadowRoot!.querySelector<HTMLElement>(".mc-legend")!).overflow,
        ).toBe("visible");
        // Restore hidden series before scrub & tab-switch CLS assertions
        hiddenLeg.click();
        await card.updateComplete;
      }

      // Narrow (< 480px ha-card content box) uses docked scrub bar (zero-CLS overlay above plot); wide uses floating tooltip inside .mc-plot-wrap
      const isNarrowPlot = haCard.clientWidth - 32 < 480;
      const plotWrap = card.shadowRoot!.querySelector<HTMLElement>(".mc-plot-wrap")!;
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
          const dock = card.shadowRoot!.querySelector<HTMLElement>(".mc-scrub-dock")!;
          expect(dock).not.toBeNull();
          expect(getComputedStyle(dock).pointerEvents).toBe("none");
          expect(card.shadowRoot?.querySelector(".mc-tooltip")).toBeNull();
        } else {
          const tip = card.shadowRoot!.querySelector<HTMLElement>(".mc-tooltip")!;
          const tipRect = tip.getBoundingClientRect();
          expect(tipRect.left).toBeGreaterThanOrEqual(plotRect.left - 0.5);
          expect(tipRect.right).toBeLessThanOrEqual(plotRect.right + 0.5);
          if (width === 760 && !rtl && frac === 0.56) {
            const tipSt = getComputedStyle(tip);
            expect(tipSt.pointerEvents).toBe("none");
            const tipBg = overBg(parseColor(tipSt.backgroundColor), cardBg);
            const tipBorder = overBg(parseColor(tipSt.borderTopColor), cardBg);
            expect(
              ratio(tipBorder, cardBg),
              `${mode} .mc-tooltip border vs card`,
            ).toBeGreaterThanOrEqual(3.0);
            const ttTime = tip.querySelector<HTMLElement>(".mc-tt-time")!;
            expect(
              ratio(overBg(parseColor(getComputedStyle(ttTime).color), tipBg), tipBg),
              `${mode} .mc-tt-time`,
            ).toBeGreaterThanOrEqual(4.5);
            const ttVal = tip.querySelector<HTMLElement>(".mc-tt-val")!;
            expect(
              ratio(overBg(parseColor(getComputedStyle(ttVal).color), tipBg), tipBg),
              `${mode} .mc-tt-val`,
            ).toBeGreaterThanOrEqual(4.5);
          }
        }
        assertNoOverflow(haCard, `chart@${width} scrub`);
      }

      // Touch tap pins readout across pointerleave and dismisses on outside tap (also clears dock before CLS check)
      const scrubSelector = isNarrowPlot ? ".mc-scrub-dock" : ".mc-tooltip";
      plotWrap.dispatchEvent(
        new PointerEvent("pointerdown", {
          clientX: plotRect.left + plotRect.width * 0.4,
          pointerType: "touch",
          bubbles: true,
        }),
      );
      plotWrap.dispatchEvent(
        new PointerEvent("pointerleave", { pointerType: "touch", bubbles: true }),
      );
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(scrubSelector)).not.toBeNull();
      if (width === 360 && !rtl) {
        const pinnedDock = card.shadowRoot!.querySelector<HTMLElement>(".mc-scrub-dock.is-pinned")!;
        expect(getComputedStyle(pinnedDock).pointerEvents).toBe("auto");
        expect(
          ratio(overBg(parseColor(getComputedStyle(pinnedDock).borderTopColor), cardBg), cardBg),
          `${mode} .mc-scrub-dock border`,
        ).toBeGreaterThanOrEqual(3.0);
        const dismissBtn = pinnedDock.querySelector<HTMLButtonElement>(".mc-scrub-dismiss")!;
        const dismissRect = dismissBtn.getBoundingClientRect();
        expect(dismissRect.width).toBeGreaterThanOrEqual(28);
        expect(dismissRect.height).toBeGreaterThanOrEqual(28);
        const dismissSt = getComputedStyle(dismissBtn);
        const dismissBg = overBg(parseColor(dismissSt.backgroundColor), cardBg);
        expect(
          ratio(overBg(parseColor(dismissSt.borderTopColor), dismissBg), dismissBg),
          `${mode} .mc-scrub-dismiss border`,
        ).toBeGreaterThanOrEqual(3.0);
        expect(
          ratio(overBg(parseColor(dismissSt.color), dismissBg), dismissBg),
          `${mode} .mc-scrub-dismiss icon`,
        ).toBeGreaterThanOrEqual(4.5);
      }
      document.body.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, composed: true }),
      );
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(scrubSelector)).toBeNull();

      // Legend tooltip overflow + zero-CLS stale & settled plot position across tab switches
      if (!dark && !rtl) {
        if (width === 360) {
          const tipBtn = card.shadowRoot
            ?.querySelector(".mc-legend mv-tooltip")
            ?.shadowRoot?.querySelector<HTMLButtonElement>("button");
          expect(tipBtn?.getAttribute("aria-label")).not.toBe("Info");
          tipBtn?.click();
          await card.updateComplete;
          assertNoOverflow(haCard, "chart@360 open tooltip");
          tipBtn?.click();
          await card.updateComplete;
        }

        const heightBefore = haCard.getBoundingClientRect().height;
        const plotTopBeforeTab = plotWrap.getBoundingClientRect().top;
        const plotLeftBeforeTab = plotWrap.getBoundingClientRect().left;
        deferAirflow = true;
        card.shadowRoot!.querySelector<HTMLButtonElement>("#mc-tab-airflow")!.click();
        await card.updateComplete;
        expect(card.shadowRoot?.querySelector(".mc-chart-stage.is-stale")).not.toBeNull();
        expect(Math.abs(haCard.getBoundingClientRect().height - heightBefore)).toBeLessThanOrEqual(
          1,
        );
        deferredAirflow.resolve?.({
          "sensor.living_supply_flow": [{ s: "40", lu: (TEST_NOW_MS - 1_800_000) / 1000 }],
          "sensor.living_extract_flow": [{ s: "40", lu: (TEST_NOW_MS - 1_800_000) / 1000 }],
        });
        await vi.waitFor(() => {
          expect(card.shadowRoot?.querySelector(".mc-chart-stage.is-stale")).toBeNull();
        });
        await card.updateComplete;
        const plotAfterAirflow = card
          .shadowRoot!.querySelector<HTMLElement>(".mc-plot-wrap")!
          .getBoundingClientRect();
        expect(Math.abs(plotAfterAirflow.top - plotTopBeforeTab)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(plotAfterAirflow.left - plotLeftBeforeTab)).toBeLessThanOrEqual(0.5);
        // Switch back to Temp -> zero plot shift
        card.shadowRoot!.querySelector<HTMLButtonElement>("#mc-tab-temp")!.click();
        await vi.waitFor(() => {
          expect(card.shadowRoot?.querySelector(".mc-chart-stage.is-stale")).toBeNull();
          expect(
            card.shadowRoot?.querySelector("#mc-tab-temp")?.getAttribute("aria-selected"),
          ).toBe("true");
        });
        await card.updateComplete;
        const plotAfterTemp = card
          .shadowRoot!.querySelector<HTMLElement>(".mc-plot-wrap")!
          .getBoundingClientRect();
        expect(Math.abs(plotAfterTemp.top - plotTopBeforeTab)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(plotAfterTemp.left - plotLeftBeforeTab)).toBeLessThanOrEqual(0.5);
      }

      // 7d German X-axis labels never overlap; CO2 tab verifies threshold badge + min-max swatch WCAG 1.4.11 contrast
      const rangeBtns = Array.from(
        card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mc-ranges .mv-seg-btn") ?? [],
      );
      rangeBtns[2].click();
      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".mc-chart-stage.is-stale")).toBeNull();
        expect(rangeBtns[2].getAttribute("aria-pressed")).toBe("true");
      });
      await card.updateComplete;
      assertNoOverflow(haCard, `chart@${width} 7d`);
      const visibleXLbls = Array.from(
        card.shadowRoot?.querySelectorAll<HTMLElement>(".mc-x-lbl") ?? [],
      ).filter((lbl) => getComputedStyle(lbl).display !== "none");
      expect(visibleXLbls.length).toBeGreaterThanOrEqual(2);
      for (let i = 0; i < visibleXLbls.length - 1; i += 1) {
        expect(visibleXLbls[i].getBoundingClientRect().right).toBeLessThanOrEqual(
          visibleXLbls[i + 1].getBoundingClientRect().left + 1,
        );
      }

      if (width === 360 && !rtl) {
        card.shadowRoot!.querySelector<HTMLButtonElement>("#mc-tab-co2")!.click();
        await vi.waitFor(() => {
          expect(card.shadowRoot?.querySelector(".mc-threshold-badge")).not.toBeNull();
          expect(card.shadowRoot?.querySelector(".mc-swatch-minmax")).not.toBeNull();
        });
        await card.updateComplete;
        const plotBg = overBg(
          parseColor(
            getComputedStyle(card.shadowRoot!.querySelector(".mc-plot-svg")!).backgroundColor,
          ),
          cardBg,
        );
        const badge = card.shadowRoot!.querySelector<HTMLElement>(".mc-threshold-badge")!;
        expect(
          ratio(overBg(parseColor(getComputedStyle(badge).borderTopColor), plotBg), plotBg),
          `${mode} active .mc-threshold-badge border`,
        ).toBeGreaterThanOrEqual(3.0);
        const minMaxSwatch = card.shadowRoot!.querySelector<HTMLElement>(".mc-swatch-minmax")!;
        expect(
          ratio(overBg(parseColor(getComputedStyle(minMaxSwatch).borderTopColor), cardBg), cardBg),
          `${mode} .mc-swatch-minmax border`,
        ).toBeGreaterThanOrEqual(3.0);
      }

      cleanup();
    }
  });

  it("meltem-climate-chart-card renders house offline alert, inactive threshold badge, balanced multi-room tabs, g/m³ toggle, and thermal curves cleanly", async () => {
    const colorCanvas = document.createElement("canvas");
    colorCanvas.width = 1;
    colorCanvas.height = 1;
    const colorCtx = colorCanvas.getContext("2d", { willReadFrequently: true })!;
    const parseColor = (cssColor: string): [number, number, number, number] => {
      colorCtx.clearRect(0, 0, 1, 1);
      colorCtx.fillStyle = "rgba(0,0,0,0)";
      colorCtx.fillStyle = cssColor;
      colorCtx.fillRect(0, 0, 1, 1);
      const d = colorCtx.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2], d[3] / 255];
    };
    const overBg = (
      fg: [number, number, number, number],
      bg: [number, number, number],
    ): [number, number, number] => {
      const a = fg[3];
      return [
        Math.round(fg[0] * a + bg[0] * (1 - a)),
        Math.round(fg[1] * a + bg[1] * (1 - a)),
        Math.round(fg[2] * a + bg[2] * (1 - a)),
      ];
    };
    const ratio = (a: [number, number, number], b: [number, number, number]): number => {
      const lum = (rgb: [number, number, number]): number => {
        const lin = rgb.map((v) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
      };
      const l1 = lum(a);
      const l2 = lum(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };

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
            ? makeBrowserChartMeta({
                scope: "house",
                unit_key: null,
                name: "Gesamtlüftung",
                available: false,
                entities: {
                  supply_air_flow: "sensor.gw_supply",
                  extract_air_flow: "sensor.gw_extract",
                },
                live: { supply_air_flow: null, extract_air_flow: null },
              })
            : {},
        ),
        waitForSelector: ".mc-empty-plot",
      });
      assertNoOverflow(houseOff.haCard, `chart house-offline@360 ${mode}`);
      const liveIcon =
        houseOff.card.shadowRoot!.querySelector<HTMLElement>(".mc-single-live ha-icon")!;
      expect(
        houseOff.card.shadowRoot!.querySelector(".mc-single-live")?.getAttribute("style"),
      ).toContain("--mc-accent:");
      const liveIconColor = getComputedStyle(liveIcon).color;
      expect(liveIconColor).not.toBe("rgb(3, 169, 244)");
      expect(
        ratio(overBg(parseColor(liveIconColor), houseOff.cardBg), houseOff.cardBg),
        `${mode} .mc-single-live ha-icon`,
      ).toBeGreaterThanOrEqual(3.0);
      const emptyPlot = houseOff.card.shadowRoot!.querySelector<HTMLElement>(".mc-empty-plot")!;
      const emptyBg = overBg(
        parseColor(getComputedStyle(emptyPlot).backgroundColor),
        houseOff.cardBg,
      );
      expect(
        ratio(overBg(parseColor(getComputedStyle(emptyPlot).color), emptyBg), emptyBg),
        `${mode} .mc-empty-plot text`,
      ).toBeGreaterThanOrEqual(4.5);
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
      const plotBg = overBg(
        parseColor(
          getComputedStyle(inactiveBadgeCard.card.shadowRoot!.querySelector(".mc-plot-svg")!)
            .backgroundColor,
        ),
        inactiveBadgeCard.cardBg,
      );
      const badge = inactiveBadgeCard.card.shadowRoot!.querySelector<HTMLElement>(
        ".mc-threshold-badge.is-inactive",
      )!;
      const badgeBg = overBg(parseColor(getComputedStyle(badge).backgroundColor), plotBg);
      expect(
        ratio(overBg(parseColor(getComputedStyle(badge).borderTopColor), plotBg), plotBg),
        `${mode} inactive .mc-threshold-badge border`,
      ).toBeGreaterThanOrEqual(3.0);
      expect(
        ratio(overBg(parseColor(getComputedStyle(badge).color), badgeBg), badgeBg),
        `${mode} inactive .mc-threshold-badge text`,
      ).toBeGreaterThanOrEqual(4.5);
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
            ((msg.entity_ids as string[]) ?? []).forEach((id, idx) => {
              const base = id.endsWith("_t")
                ? 18.5 + idx * 1.1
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

      assertNoOverflow(haCard, `multi-room-chart@${width}`);
      expect(card.shadowRoot?.querySelector(".mc-tabs")?.getAttribute("data-count")).toBe("7");

      // Balanced 7-tab grid across every width (zero orphan holes)
      if (!dark && !rtl) {
        const tabs = Array.from(card.shadowRoot!.querySelectorAll<HTMLElement>(".mc-tab"));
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
      card.shadowRoot?.getElementById("mc-tab-humidity")?.click();
      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".mc-hum-mode")).not.toBeNull();
      });
      card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mc-hum-mode .mv-seg-btn")[1]?.click();
      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".mc-y-unit")?.textContent?.trim()).toBe("g/m³");
      });
      assertNoOverflow(haCard, `multi-room-chart@${width} abs-humidity`);

      card.shadowRoot?.getElementById("mc-tab-thermal")?.click();
      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".mc-y-unit")?.textContent?.trim()).toBe("W");
      });
      assertNoOverflow(haCard, `multi-room-chart@${width} thermal`);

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
            for (const id of (msg.entity_ids as string[]) ?? []) {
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
      assertNoOverflow(haCard, `headerless-long-name@${width} ${lang}`);
      if (width === 360) {
        const plotWrap = card.shadowRoot!.querySelector<HTMLElement>(".mc-plot-wrap")!;
        const r = plotWrap.getBoundingClientRect();
        plotWrap.dispatchEvent(
          new PointerEvent("pointermove", {
            clientX: r.left + r.width * 0.5,
            pointerType: "mouse",
            bubbles: true,
          }),
        );
        await card.updateComplete;
        assertNoOverflow(haCard, `headerless-long-name@${width} ${lang} scrub-dock`);
      }
      cleanup();
    }
  });

  it("meltem-climate-matrix-card enforces zero overflow across 7-col/8-col breakpoint boundaries, RTL mirroring, and >= 24px targets", async () => {
    const matrixPayload = makeBrowserMatrixPayload();

    // Desktop, tablet, mobile, Dark, and RTL checks
    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, true, false],
      [360, false, true],
      [680, false, false],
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

      assertNoOverflow(haCard, `matrix@${width}`);
      const headStyle = getComputedStyle(card.shadowRoot!.querySelector(".cm-head")!);
      expect(headStyle.display).toBe(width >= 680 ? "grid" : "none");

      for (const btn of Array.from(
        card.shadowRoot?.querySelectorAll<HTMLElement>("a.cm-room-link, button.cm-val-btn") ?? [],
      )) {
        expect(btn.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
      }

      if (rtl && width >= 680) {
        const firstRow = card.shadowRoot!.querySelector(".cm-row")!;
        const roomRect = firstRow.querySelector(".cm-room-cell")!.getBoundingClientRect();
        const flowRect = firstRow.querySelector(".cm-cell-airflow")!.getBoundingClientRect();
        expect(roomRect.left).toBeGreaterThan(flowRect.right - 2);
        const drillIcon = firstRow.querySelector<HTMLElement>(
          '.cm-room-link .mv-drill-icon[icon="mdi:chevron-right"]',
        )!;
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
      for (const width of [360, 580, 600, 620, 680, 1280] as const) {
        const { card, haCard, cleanup } = await mountCard<MeltemClimateMatrixCard>({
          tag: "mv-browser-climate-matrix-card",
          width,
          height: 900,
          config: { show_header: true },
          hass: makeBrowserHass(payload),
          waitForSelector: ".cm-table",
        });
        assertNoOverflow(haCard, `matrix ${colsLabel}@${width} ha-card`);
        assertNoOverflow(
          card.shadowRoot!.querySelector<HTMLElement>(".cm-table")!,
          `matrix ${colsLabel}@${width} .cm-table`,
        );
        assertNoOverflow(
          card.shadowRoot!.querySelector<HTMLElement>(".cm-head")!,
          `matrix ${colsLabel}@${width} .cm-head`,
        );
        assertNoOverflow(
          card.shadowRoot!.querySelector<HTMLElement>(".cm-row")!,
          `matrix ${colsLabel}@${width} .cm-row`,
        );
        cleanup();
      }
    }

    // Exact @container boundary transitions (8-col: 619/620, 7-col: 579/580, 6-col: 559/560),
    // long unlinked static room wrapping, rounded offline row corners, and polymorphic height parity.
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
    const boundaryCases = [
      {
        label: "8col@619",
        hostWidth: 651,
        expectGrid: false,
        units: [unitWorst, unitLongStaticOffline],
      },
      {
        label: "8col@620",
        hostWidth: 652,
        expectGrid: true,
        units: [unitWorst, unitLongStaticOffline],
      },
      {
        label: "7col@579",
        hostWidth: 611,
        expectGrid: false,
        units: [
          {
            ...unitWorst,
            voc_supply_air: null,
            entities: { ...unitWorst.entities, voc_supply_air: "" },
          },
          unitLongStaticOffline,
        ],
      },
      {
        label: "7col@580",
        hostWidth: 612,
        expectGrid: true,
        units: [
          {
            ...unitWorst,
            voc_supply_air: null,
            entities: { ...unitWorst.entities, voc_supply_air: "" },
          },
          unitLongStaticOffline,
        ],
      },
      {
        label: "6col@559",
        hostWidth: 591,
        expectGrid: false,
        units: [
          {
            ...unitWorst,
            voc_supply_air: null,
            heat_recovery_efficiency: null,
            heat_recovery_power_w: null,
            entities: { ...unitWorst.entities, voc_supply_air: "", heat_recovery_efficiency: "" },
          },
          unitLongStaticOffline,
        ],
      },
      {
        label: "6col@560",
        hostWidth: 592,
        expectGrid: true,
        units: [
          {
            ...unitWorst,
            voc_supply_air: null,
            heat_recovery_efficiency: null,
            heat_recovery_power_w: null,
            entities: { ...unitWorst.entities, voc_supply_air: "", heat_recovery_efficiency: "" },
          },
          unitLongStaticOffline,
        ],
      },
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
      const table = card.shadowRoot!.querySelector<HTMLElement>(".cm-table")!;
      const head = card.shadowRoot!.querySelector<HTMLElement>(".cm-head")!;
      expect(getComputedStyle(head).display, bc.label).toBe(bc.expectGrid ? "grid" : "none");
      assertNoOverflow(haCard, `${bc.label} ha-card`);
      assertNoOverflow(table, `${bc.label} .cm-table`);
      if (bc.expectGrid) {
        assertNoOverflow(head, `${bc.label} .cm-head`);
        const headRect = head.getBoundingClientRect();
        for (const colHead of Array.from(head.querySelectorAll<HTMLElement>(".cm-col-head"))) {
          expect(
            colHead.getBoundingClientRect().right,
            `${bc.label} header "${colHead.textContent?.trim()}" stays within .cm-head`,
          ).toBeLessThanOrEqual(headRect.right + 0.5);
        }
      } else {
        const firstRowStyle = getComputedStyle(
          card.shadowRoot!.querySelector<HTMLElement>(".cm-row:first-child")!,
        );
        expect(Number.parseFloat(firstRowStyle.borderTopLeftRadius)).toBeGreaterThanOrEqual(8);
      }
      for (const row of Array.from(card.shadowRoot!.querySelectorAll<HTMLElement>(".cm-row"))) {
        assertNoOverflow(row, `${bc.label} .cm-row`);
      }
      const offlineRow = card.shadowRoot!.querySelector<HTMLElement>(".cm-row.is-offline")!;
      expect(offlineRow.querySelectorAll("mv-tooltip"), `${bc.label} offline tooltip`).toHaveLength(
        0,
      );
      expect(offlineRow.querySelectorAll(".is-pill"), `${bc.label} offline pill`).toHaveLength(0);
      const lastRowStyle = getComputedStyle(
        card.shadowRoot!.querySelector<HTMLElement>(".cm-row:last-child")!,
      );
      expect(Number.parseFloat(lastRowStyle.borderBottomLeftRadius)).toBeGreaterThanOrEqual(8);
      cleanup();
    }

    // Light & Dark WCAG 2.1 AA contrast across headers, warning/error pills, offline rows, and dehumidification icons
    const { compositeOver, contrastRatio, parseRgba } = await import("./browser_helpers.ts");
    for (const dark of [false, true] as const) {
      const mode = dark ? "Dark" : "Light";
      const { card, cardBg, cleanup } = await mountCard<MeltemClimateMatrixCard>({
        tag: "mv-browser-climate-matrix-card",
        width: 1280,
        hostWidth: 960,
        dark,
        config: { show_header: true, room_navigation_enabled: true },
        hass: makeBrowserHass(matrixPayload),
        waitForSelector: ".cm-row.is-offline",
      });

      const head = card.shadowRoot!.querySelector<HTMLElement>(".cm-head")!;
      const headBg = compositeOver(parseRgba(getComputedStyle(head).backgroundColor), cardBg);
      const colHeadFg = compositeOver(
        parseRgba(getComputedStyle(head.querySelector<HTMLElement>(".cm-col-head")!).color),
        headBg,
      );
      expect(contrastRatio(colHeadFg, headBg), `${mode} .cm-col-head`).toBeGreaterThanOrEqual(4.5);

      for (const pillSel of [".cm-val-main.is-pill.is-warn", ".cm-val-main.is-pill.is-error"]) {
        const pill = card.shadowRoot!.querySelector<HTMLElement>(pillSel)!;
        const pillStyle = getComputedStyle(pill);
        const pillBg = compositeOver(parseRgba(pillStyle.backgroundColor), cardBg);
        const pillFg = compositeOver(parseRgba(pillStyle.color), pillBg);
        const pillBorder = compositeOver(parseRgba(pillStyle.borderTopColor), cardBg);
        expect(contrastRatio(pillFg, pillBg), `${mode} ${pillSel} text`).toBeGreaterThanOrEqual(
          4.5,
        );
        expect(
          contrastRatio(pillBorder, cardBg),
          `${mode} ${pillSel} border`,
        ).toBeGreaterThanOrEqual(3.0);
      }

      const offlineRow = card.shadowRoot!.querySelector<HTMLElement>(".cm-row.is-offline")!;
      const offlineBg = compositeOver(
        parseRgba(getComputedStyle(offlineRow).backgroundColor),
        cardBg,
      );
      const offlineMutedFg = compositeOver(
        parseRgba(
          getComputedStyle(offlineRow.querySelector<HTMLElement>(".cm-val-main.is-muted")!).color,
        ),
        offlineBg,
      );
      expect(
        contrastRatio(offlineMutedFg, offlineBg),
        `${mode} offline muted text`,
      ).toBeGreaterThanOrEqual(4.5);

      const offlineDrill = offlineRow.querySelector<HTMLElement>(".cm-room-link .mv-drill-icon");
      if (offlineDrill) {
        const ds = getComputedStyle(offlineDrill);
        const raw = parseRgba(ds.color);
        const effAlpha = raw[3] * Number.parseFloat(ds.opacity || "1");
        const drillRgb = compositeOver([raw[0], raw[1], raw[2], effAlpha], offlineBg);
        expect(
          contrastRatio(drillRgb, offlineBg),
          `${mode} offline drill icon`,
        ).toBeGreaterThanOrEqual(3.0);
      }

      for (const iconSel of [".cm-dehum-icon.is-ok", ".cm-dehum-icon.is-muted"]) {
        const iconEl = card.shadowRoot!.querySelector<HTMLElement>(iconSel)!;
        const is = getComputedStyle(iconEl);
        const raw = parseRgba(is.color);
        const effAlpha = raw[3] * Number.parseFloat(is.opacity || "1");
        const iconRgb = compositeOver([raw[0], raw[1], raw[2], effAlpha], cardBg);
        expect(contrastRatio(iconRgb, cardBg), `${mode} ${iconSel}`).toBeGreaterThanOrEqual(3.0);
      }

      // Polymorphic height parity (a.cm-room-link == 28px, button.cm-val-btn == span.cm-val-static == 28px)
      const roomLink = card.shadowRoot!.querySelector<HTMLElement>("a.cm-room-link")!;
      const valBtn = card.shadowRoot!.querySelector<HTMLElement>("button.cm-val-btn")!;
      const valStatic = card.shadowRoot!.querySelector<HTMLElement>("span.cm-val-static")!;
      expect(Math.round(roomLink.getBoundingClientRect().height)).toBe(28);
      expect(Math.round(valBtn.getBoundingClientRect().height)).toBe(28);
      expect(Math.round(valStatic.getBoundingClientRect().height)).toBe(28);
      expect(valBtn.getBoundingClientRect().width).toBeGreaterThanOrEqual(24);

      // Hover preserves warning/error pill semantics (no blue hover wash) while plain cells use --mv-hover-bg
      const { commands, userEvent } = await import("vitest/browser");
      const warnPill = card.shadowRoot!.querySelector<HTMLElement>(".cm-val-main.is-pill.is-warn")!;
      const warnBtn = warnPill.closest<HTMLButtonElement>("button.cm-val-btn")!;
      const errPill = card.shadowRoot!.querySelector<HTMLElement>(".cm-val-main.is-pill.is-error")!;
      const errBtn = errPill.closest<HTMLButtonElement>("button.cm-val-btn")!;
      const hoverTargets = [valBtn, warnBtn, warnPill, errBtn, errPill];
      for (const el of hoverTargets) el.style.transition = "none";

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
      const warnHoverBg = compositeOver(
        parseRgba(getComputedStyle(warnPill).backgroundColor),
        cardBg,
      );
      const warnHoverFg = compositeOver(parseRgba(getComputedStyle(warnPill).color), warnHoverBg);
      expect(
        contrastRatio(warnHoverFg, warnHoverBg),
        `${mode} warn pill hovered text`,
      ).toBeGreaterThanOrEqual(4.5);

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

      await userEvent.hover(valBtn);
      expect(
        parseRgba(getComputedStyle(valBtn).backgroundColor)[3],
        `${mode} plain metric button shows hover tint`,
      ).toBeGreaterThan(0);

      for (const el of hoverTargets) el.style.transition = "";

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
            const el = card.shadowRoot!.querySelector<HTMLElement>(sel)!;
            expect(getComputedStyle(el).transitionDuration, `reduced-motion ${sel}`).toBe("0s");
          }
        } finally {
          await commands.setReducedMotion("no-preference");
        }
      }

      cleanup();
    }
  });
});
