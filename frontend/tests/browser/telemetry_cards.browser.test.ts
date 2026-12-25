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

    for (const sc of scenarios) {
      const { card, haCard, cleanup } = await mountCard<MeltemHeatRecoveryCard>({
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

      const dehumBtn = card.shadowRoot!.querySelector<HTMLElement>(
        ".mv-hrv-kpi-tile-wrap > button.mv-kpi-tile",
      )!;
      expect(dehumBtn.getBoundingClientRect().height).toBeGreaterThanOrEqual(40);
      expect(card.shadowRoot?.querySelectorAll(".mv-hrv-stream-flow").length).toBe(2);
      assertNoOverflow(haCard, `hrv@${sc.hostWidth}`);

      if (sc.width === 360 && !sc.dark && !sc.rtl) {
        const tooltips = Array.from(card.shadowRoot?.querySelectorAll("mv-tooltip") ?? []);
        expect(tooltips.length).toBeGreaterThanOrEqual(2);
        for (const tip of tooltips) {
          const btn = tip.shadowRoot?.querySelector<HTMLButtonElement>("button.mv-tip-btn");
          btn?.click();
          await card.updateComplete;
          assertNoOverflow(haCard, "hrv@360 open tooltip");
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

  it("meltem-climate-chart-card renders room SVG trends, RTL select chevron, scrub bounds, 7d X-axis, and zero-CLS stale switch cleanly", async () => {
    const sampleChartMeta = makeBrowserChartMeta();

    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, true, false],
      [360, false, true],
      [760, false, false],
      [1280, false, false],
    ] as const) {
      let deferAirflow = false;
      const deferredAirflow: { resolve: ((val: Record<string, unknown>) => void) | null } = {
        resolve: null,
      };
      const { card, haCard, cleanup } = await mountCard<MeltemClimateChartCard>({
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
              const v = id.includes("outdoor") ? 4.5 : id.includes("supply") ? 19.6 : 21.8;
              out[id] = [
                { start: TEST_NOW_MS - 6 * 86_400_000, mean: v - 1.5, min: v - 2, max: v },
                { start: TEST_NOW_MS - 3 * 86_400_000, mean: v - 0.5, min: v - 1, max: v + 0.5 },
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
            const v = id.includes("outdoor") ? 4.5 : id.includes("supply") ? 19.6 : 21.8;
            out[id] = Array.from({ length: 12 }, (_, idx) => ({
              s: String((v - 1 + idx * 0.1).toFixed(1)),
              lu: (TEST_NOW_MS - (22 - idx * 2) * 3_600_000) / 1000,
            }));
          }
          return out;
        }),
        waitForSelector: ".mc-plot-svg",
      });

      const svg = card.shadowRoot!.querySelector<SVGElement>(".mc-plot-svg")!;
      const rect = svg.getBoundingClientRect();
      expect(rect.width).toBeGreaterThan(120);
      expect(rect.height).toBeGreaterThan(width >= 760 ? 200 : 100);
      assertNoOverflow(haCard, `chart@${width}`);

      // Unit selector: pills on wide, native select with RTL chevron on narrow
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
      }

      // Narrow (< 480px) uses docked scrub bar (zero-CLS overlay above plot); wide uses floating tooltip inside .mc-plot-wrap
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
        if (width < 480) {
          expect(card.shadowRoot?.querySelector(".mc-scrub-dock")).not.toBeNull();
          expect(card.shadowRoot?.querySelector(".mc-tooltip")).toBeNull();
        } else {
          const tip = card.shadowRoot!.querySelector<HTMLElement>(".mc-tooltip")!;
          const tipRect = tip.getBoundingClientRect();
          expect(tipRect.left).toBeGreaterThanOrEqual(plotRect.left - 0.5);
          expect(tipRect.right).toBeLessThanOrEqual(plotRect.right + 0.5);
        }
        assertNoOverflow(haCard, `chart@${width} scrub`);
      }

      // Touch tap pins readout across pointerleave and dismisses on outside tap (also clears dock before CLS check)
      const scrubSelector = width < 480 ? ".mc-scrub-dock" : ".mc-tooltip";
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

      // 7d German X-axis labels never overlap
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

      cleanup();
    }
  });

  it("meltem-climate-chart-card renders house offline alert, multi-room odd mobile tabs, g/m³ toggle, and thermal curves cleanly", async () => {
    // House unavailable alert at 360px
    const houseOff = await mountCard<MeltemClimateChartCard>({
      tag: "mv-browser-climate-chart-card",
      width: 360,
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
      waitForSelector: ".mv-alert-row-title",
    });
    assertNoOverflow(houseOff.haCard, "chart house-offline@360");
    houseOff.cleanup();

    // Multi-room house compare (7 tabs, odd-tab 360px full-span last tab, humidity g/m³ & thermal tabs)
    const multiRoomMeta = makeBrowserMultiRoomMeta();
    const t0 = TEST_NOW_MS - 4 * 3_600_000;
    const t1 = TEST_NOW_MS - 2 * 3_600_000;
    const t2 = TEST_NOW_MS - 1_800_000;

    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, true, true],
      [680, false, false],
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

      // Odd chart tabs (7) at 360px span full grid width on the last tab (no orphan hole)
      if (width === 360 && !dark && !rtl) {
        const tabs = Array.from(card.shadowRoot!.querySelectorAll<HTMLElement>(".mc-tab"));
        expect(tabs[6].getBoundingClientRect().width).toBeGreaterThan(
          tabs[0].getBoundingClientRect().width * 1.8,
        );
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
          card.shadowRoot!.querySelector<HTMLElement>(".cm-row")!,
          `matrix ${colsLabel}@${width} .cm-row`,
        );
        cleanup();
      }
    }
  });
});
