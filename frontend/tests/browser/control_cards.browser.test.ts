import { describe, expect, it, vi } from "vitest";
import { page, userEvent } from "vitest/browser";

import type { MeltemCrossVentilationCard } from "../../src/cards/cross_vent/cross-vent-card.ts";
import type { MeltemHouseControlCard } from "../../src/cards/house/house-card.ts";
import type { MeltemRoomCard } from "../../src/cards/room/room-card.ts";
import type { MeltemSystemHealthCard } from "../../src/cards/system_health/system-health-card.ts";
import type { RoomOverviewPayload } from "../../src/generated/ws_types.ts";
import { makeSubHass } from "../helpers/hass.ts";
import {
  applyHaTheme,
  assertNoOverflow,
  makeBrowserCrossVentPayload,
  makeBrowserHass,
  makeBrowserHealthPayload,
  makeBrowserHousePayload,
  makeBrowserRoomPayload,
  mountCard,
  parseRgba,
  setupBrowserSuite,
} from "./browser_helpers.ts";

setupBrowserSuite();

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

      assertNoOverflow(haCard, `room@${sc.width}`);

      // Unified split sliders: identical X bounds in LTR & RTL, >= 24px touch height,
      // and relative height parity with coupled slider group.
      const splitSliders = Array.from(
        card.shadowRoot?.querySelectorAll<HTMLElement>(".mv-split-slider") ?? [],
      );
      if (splitSliders.length === 2) {
        const supplyRect = splitSliders[0].getBoundingClientRect();
        const extractRect = splitSliders[1].getBoundingClientRect();
        expect(Math.abs(supplyRect.left - extractRect.left)).toBeLessThanOrEqual(1);
        expect(Math.abs(supplyRect.right - extractRect.right)).toBeLessThanOrEqual(1);
        expect(supplyRect.height).toBeGreaterThanOrEqual(24);
        const splitGroup = card.shadowRoot
          ?.querySelector<HTMLElement>(".mv-slider-group.is-split")
          ?.getBoundingClientRect();
        if (splitGroup && coupledGroupHeight !== null) {
          expect(Math.abs(splitGroup.height - coupledGroupHeight)).toBeLessThanOrEqual(4);
        }
        if (sc.layout === "compact") {
          expect(card.shadowRoot?.querySelector(".mv-card-footer")).toBeNull();
          const dehumWrap = card.shadowRoot?.querySelector<HTMLElement>(".mv-dehum-wrap");
          const dehumBtn = dehumWrap?.querySelector<HTMLElement>("button.mv-metric-item");
          const dehumTip = dehumWrap
            ?.querySelector("mv-tooltip")
            ?.shadowRoot?.querySelector<HTMLElement>("button.mv-tip-btn");
          if (dehumBtn && dehumTip) {
            expect(
              dehumTip.getBoundingClientRect().left - dehumBtn.getBoundingClientRect().right,
            ).toBeGreaterThanOrEqual(7);
          }
        }
      } else if (sc.layout === "full" && !sc.rtl && sc.payload.available) {
        const coupledGroup = card.shadowRoot
          ?.querySelector<HTMLElement>(".mv-slider-group")
          ?.getBoundingClientRect();
        if (coupledGroup && coupledGroupHeight === null) {
          coupledGroupHeight = coupledGroup.height;
        }
      }

      // Slider preview in sensor-controlled mode causes 0px vertical CLS.
      if (sc.width === 360 && !sc.dark && !sc.rtl && sc.payload.available && !sc.kpiMode) {
        const slider = card.shadowRoot?.querySelector("mv-airflow-slider") as HTMLElement | null;
        const toolbar = card.shadowRoot?.querySelector<HTMLElement>(".mv-room-toolbar");
        if (slider && toolbar) {
          const sliderTopBefore = slider.getBoundingClientRect().top;
          const toolbarTopBefore = toolbar.getBoundingClientRect().top;
          slider.dispatchEvent(new CustomEvent("airflow-preview", { detail: { value: 65 } }));
          await card.updateComplete;
          expect(
            Math.abs(slider.getBoundingClientRect().top - sliderTopBefore),
          ).toBeLessThanOrEqual(1);
          expect(
            Math.abs(toolbar.getBoundingClientRect().top - toolbarTopBefore),
          ).toBeLessThanOrEqual(1);
          slider.dispatchEvent(new CustomEvent("airflow-cancel"));
          await card.updateComplete;
        }
      }

      if (sc.width === 360 && !sc.dark && !sc.rtl && sc.layout === "full" && sc.payload.available) {
        const slider = card.shadowRoot?.querySelector("mv-airflow-slider") as HTMLElement | null;
        // Hero tooltip halo stays separated from the coupled/split toggle.
        const heroTip = card.shadowRoot
          ?.querySelector(".mv-hero-actions mv-tooltip")
          ?.shadowRoot?.querySelector<HTMLElement>("button.mv-tip-btn");
        const linkToggle = card.shadowRoot?.querySelector<HTMLElement>(".mv-link-toggle");
        if (heroTip && linkToggle) {
          expect(
            linkToggle.getBoundingClientRect().left - heroTip.getBoundingClientRect().right,
          ).toBeGreaterThanOrEqual(7);
        }
        // Open inline <mv-tooltip> at 360px -> zero horizontal overflow.
        const tipBtn = card.shadowRoot
          ?.querySelector("mv-tooltip")
          ?.shadowRoot?.querySelector<HTMLButtonElement>("button.mv-tip-btn");
        if (tipBtn) {
          tipBtn.click();
          await card.updateComplete;
          assertNoOverflow(haCard, "room@360 open tooltip");
          tipBtn.click();
          await card.updateComplete;
        }
        // Clickable metric items meet >= 28px touch target height and align flush-left with slider.
        const firstMetricIcon = card.shadowRoot?.querySelector<HTMLElement>(
          ".mv-metrics-grid .mv-metric-item ha-icon",
        );
        if (slider && firstMetricIcon) {
          expect(
            Math.abs(
              firstMetricIcon.getBoundingClientRect().left - slider.getBoundingClientRect().left,
            ),
          ).toBeLessThanOrEqual(2);
        }
        for (const btn of Array.from(
          card.shadowRoot?.querySelectorAll<HTMLElement>("button.mv-metric-item") ?? [],
        )) {
          expect(btn.getBoundingClientRect().height).toBeGreaterThanOrEqual(28);
        }
      }

      cleanup();
    }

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
    const heroRowRect = mobSplit.card
      .shadowRoot!.querySelector<HTMLElement>(".mv-hero-row")!
      .getBoundingClientRect();
    const heroActRect = mobSplit.card
      .shadowRoot!.querySelector<HTMLElement>(".mv-hero-actions")!
      .getBoundingClientRect();
    expect(Math.abs(heroActRect.right - heroRowRect.right)).toBeLessThanOrEqual(2);
    mobSplit.cleanup();

    // Transient write status + coupled/split + mode badge transitions produce 0px vertical CLS at 360px.
    const { hass: clsHass, push: pushRoom } = makeSubHass(
      makeBrowserRoomPayload({
        name: "Wohn-/Esszimmer",
        write_status: null,
        operation_mode: "manual",
        airflow_linked: true,
        alerts: [],
      }),
    );
    const cls = await mountCard<MeltemRoomCard>({
      tag: "mv-browser-room-card",
      width: 360,
      height: 900,
      config: { unit: "slave_2", layout: "compact", navigation_path: "room-slave-2" },
      hass: clsHass,
      waitForSelector: ".mv-room-toolbar",
    });
    const toolbarEl = cls.card.shadowRoot!.querySelector<HTMLElement>(".mv-room-toolbar")!;
    const baselineTop = toolbarEl.getBoundingClientRect().top;
    pushRoom(
      makeBrowserRoomPayload({
        name: "Wohn-/Esszimmer",
        write_status: "pending",
        operation_mode: "manual",
        airflow_linked: true,
        alerts: [],
      }),
    );
    await cls.card.updateComplete;
    expect(Math.abs(toolbarEl.getBoundingClientRect().top - baselineTop)).toBeLessThanOrEqual(1);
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
    expect(Math.abs(toolbarEl.getBoundingClientRect().top - baselineTop)).toBeLessThanOrEqual(1);
    assertNoOverflow(cls.haCard, "room-cls@360");

    // Verify split hero baseline alignment at normal card width (45 ↑ / 50 ↓ m³/h [−5 m³/h] · Ist 50/50)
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
      waitForSelector: ".mv-hero-actual",
    });
    const textBottom = (el: Element): number => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node: Node | null = walker.nextNode();
      while (node && !(node.textContent ?? "").trim()) {
        node = walker.nextNode();
      }
      expect(node).not.toBeNull();
      const range = document.createRange();
      range.selectNodeContents(node!);
      return range.getBoundingClientRect().bottom;
    };
    const unitEl = baseline.card.shadowRoot!.querySelector(".mv-hero-unit")!;
    const balanceChipEl = baseline.card.shadowRoot!.querySelector(".mv-balance-chip")!;
    const actualEl = baseline.card.shadowRoot!.querySelector(".mv-hero-actual")!;
    const unitBottom = textBottom(unitEl);
    const chipTextSpan = balanceChipEl.querySelector("span:not(.mv-sr-only)")!;
    const chipBottom = textBottom(chipTextSpan);
    const actualBottom = textBottom(actualEl);
    expect(Math.abs(actualBottom - unitBottom)).toBeLessThanOrEqual(1.5);
    expect(Math.abs(chipBottom - unitBottom)).toBeLessThanOrEqual(2);
    baseline.cleanup();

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
    expect(Math.abs(toolbarEl.getBoundingClientRect().top - baselineTop)).toBeLessThanOrEqual(1);
    cls.cleanup();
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

      assertNoOverflow(haCard, `tile@${sc.hostWidth}`);

      const tileHeight = haCard.getBoundingClientRect().height;
      if (sc.hostWidth >= 248) {
        expect(tileHeight).toBeLessThan(compactHeight * 0.65);
        if (sc.hostWidth === 344 && !sc.dark && !sc.rtl && sc.kpiMode !== "none") {
          overviewTileHeight = tileHeight;
        }
        if (sc.kpiMode === "none" && overviewTileHeight > 0) {
          expect(tileHeight).toBeLessThan(overviewTileHeight);
        }
      }

      // WCAG 2.5.8 >= 24px touch target floor on interactive tile controls
      expect(
        card.shadowRoot!.querySelector<HTMLElement>(".mv-tile-power")!.getBoundingClientRect()
          .height,
      ).toBeGreaterThanOrEqual(24);
      const alertBtn = card.shadowRoot?.querySelector<HTMLElement>(".mv-tile-alert");
      if (alertBtn) expect(alertBtn.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
      for (const kpiBtn of Array.from(
        card.shadowRoot?.querySelectorAll<HTMLElement>("button.mv-tile-kpi-item") ?? [],
      )) {
        expect(kpiBtn.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
      }

      // RTL mirroring: actions sit on the left side of the main header block
      if (sc.rtl) {
        const mainRect = card
          .shadowRoot!.querySelector<HTMLElement>(".mv-tile-main")!
          .getBoundingClientRect();
        const actionsRect = card
          .shadowRoot!.querySelector<HTMLElement>(".mv-tile-actions")!
          .getBoundingClientRect();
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
    for (const c of cards) {
      await vi.waitFor(() => {
        expect(c.shadowRoot?.querySelector(".mv-room-card.is-tile")).not.toBeNull();
      });
      await c.updateComplete;
      assertNoOverflow(c.shadowRoot!.querySelector<HTMLElement>("ha-card")!, "2-up tile");
    }
    const r0 = cards[0].shadowRoot!.querySelector("ha-card")!.getBoundingClientRect();
    const r1 = cards[1].shadowRoot!.querySelector("ha-card")!.getBoundingClientRect();
    expect(Math.abs(r0.top - r1.top)).toBeLessThanOrEqual(1);
    expect(Math.abs(r0.height - r1.height)).toBeLessThanOrEqual(1);
    grid.remove();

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
    const tileSliderEl = clsTile.card.shadowRoot!.querySelector<HTMLElement>(".mv-tile-slider")!;
    const sliderBaseTop = tileSliderEl.getBoundingClientRect().top;
    pushTile(
      makeBrowserRoomPayload({ write_status: "pending", operation_mode: "manual", alerts: [] }),
    );
    await clsTile.card.updateComplete;
    expect(Math.abs(tileSliderEl.getBoundingClientRect().top - sliderBaseTop)).toBeLessThanOrEqual(
      1,
    );
    pushTile(makeBrowserRoomPayload({ write_status: null, operation_mode: "manual", alerts: [] }));
    await clsTile.card.updateComplete;
    expect(Math.abs(tileSliderEl.getBoundingClientRect().top - sliderBaseTop)).toBeLessThanOrEqual(
      1,
    );
    clsTile.cleanup();
  });

  it("meltem-house-control-card renders desktop 2-zone split, mobile 2+1 flow strip, full-width drawers, filter-soon chip, tooltip, and RTL cleanly", async () => {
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

      assertNoOverflow(haCard, `house@${width}`);

      const kpisEl = card.shadowRoot!.querySelector<HTMLElement>(".mv-house-kpis")!;
      const actionsEl = card.shadowRoot!.querySelector<HTMLElement>(".mv-actions-block")!;
      const flowCells = Array.from(
        card.shadowRoot?.querySelectorAll<HTMLElement>(".mv-flow-cell") ?? [],
      );
      expect(flowCells).toHaveLength(3);
      const kpisRect = kpisEl.getBoundingClientRect();
      const actionsRect = actionsEl.getBoundingClientRect();
      const supplyRect = flowCells[0].getBoundingClientRect();
      const balanceRect = flowCells[2].getBoundingClientRect();

      if (width >= 900) {
        if (rtl) {
          expect(actionsRect.right).toBeLessThanOrEqual(kpisRect.left + 1);
        } else {
          expect(kpisRect.right).toBeLessThanOrEqual(actionsRect.left + 1);
        }
        expect(Math.abs(supplyRect.top - balanceRect.top)).toBeLessThanOrEqual(2);
      } else if (width <= 480) {
        expect(balanceRect.top).toBeGreaterThanOrEqual(supplyRect.bottom - 1);
        expect(actionsRect.top).toBeGreaterThanOrEqual(kpisRect.bottom - 1);
      }

      // Cross-vent link meets >= 24px WCAG 2.5.8 touch target floor
      const cvLink = card.shadowRoot!.querySelector<HTMLElement>(".mv-house-cv-link")!;
      expect(cvLink.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);

      // Balance track center tick & active fill stay bounded in LTR and RTL
      const track = card.shadowRoot?.querySelector<HTMLElement>(".mv-balance-track");
      const center = card.shadowRoot?.querySelector<HTMLElement>(".mv-balance-center");
      const fill = card.shadowRoot?.querySelector<HTMLElement>(".mv-balance-fill");
      if (track && center) {
        const trackRect = track.getBoundingClientRect();
        const centerRect = center.getBoundingClientRect();
        expect(
          Math.abs(centerRect.left + centerRect.width / 2 - (trackRect.left + trackRect.width / 2)),
        ).toBeLessThanOrEqual(1.5);
        if (fill) {
          const fillRect = fill.getBoundingClientRect();
          expect(fillRect.left).toBeGreaterThanOrEqual(trackRect.left - 1);
          expect(fillRect.right).toBeLessThanOrEqual(trackRect.right + 1);
        }
      }

      // Open All Off confirm bar & Custom slider panel -> zero overflow + full-width below desktop split
      card.shadowRoot!.querySelector<HTMLButtonElement>(".mv-preset-off")!.click();
      await card.updateComplete;
      assertNoOverflow(haCard, `house@${width} confirm bar`);
      const confirmBar = card.shadowRoot?.querySelector<HTMLElement>(".mv-confirm-bar");
      if (width >= 900 && confirmBar) {
        expect(confirmBar.getBoundingClientRect().width).toBeGreaterThan(actionsRect.width);
      }

      card.shadowRoot!.querySelector<HTMLButtonElement>(".mv-preset-custom")!.click();
      await card.updateComplete;
      assertNoOverflow(haCard, `house@${width} custom panel`);
      const customPanel = card.shadowRoot?.querySelector<HTMLElement>(".mv-custom-panel");
      if (width >= 900 && customPanel) {
        expect(customPanel.getBoundingClientRect().width).toBeGreaterThan(actionsRect.width);
      }

      cleanup();
    }

    // Incomplete totals tooltip + filter-soon chip at 360px
    const inc = await mountCard<MeltemHouseControlCard>({
      tag: "mv-browser-house-card",
      width: 360,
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
          units: makeBrowserHousePayload().units.map((u) =>
            u.key === "slave_4"
              ? { ...u, filter_change_due: false, days_until_filter_change: 22 }
              : u,
          ),
        }),
      ),
      waitForSelector: ".mv-incomplete-wrap mv-tooltip",
    });
    const filterSoonBtn = inc.card.shadowRoot?.querySelector<HTMLButtonElement>(
      ".mv-house-header-end button.mv-chip.is-warn",
    );
    expect(filterSoonBtn?.getBoundingClientRect().height ?? 0).toBeGreaterThanOrEqual(24);
    inc.card.shadowRoot
      ?.querySelector(".mv-incomplete-wrap mv-tooltip")
      ?.shadowRoot?.querySelector<HTMLButtonElement>("button")
      ?.click();
    await inc.card.updateComplete;
    assertNoOverflow(inc.haCard, "house@360 incomplete tooltip");
    inc.cleanup();
  });

  it("meltem-house-control-card preserves semantic active preset colors and danger hover tint", async () => {
    const parseRgb = (cssColor: string): [number, number, number] => {
      const m = cssColor.match(/rgba?\(\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)/);
      expect(m, `expected rgb() color, got ${cssColor}`).not.toBeNull();
      return [Number(m![1]), Number(m![2]), Number(m![3])];
    };

    const baseUnits = makeBrowserHousePayload().units;
    const { hass, push } = makeSubHass(
      makeBrowserHousePayload({
        units: baseUnits.map((u) => ({ ...u, intensive_active: true })),
      }),
    );
    const { card, cleanup } = await mountCard<MeltemHouseControlCard>({
      tag: "mv-browser-house-card",
      width: 960,
      height: 900,
      dark: false,
      config: { show_header: true },
      hass,
      waitForSelector: ".mv-preset-intensive.is-active",
    });

    // Active Intensive stays orange (#ef6c00), not primary blue.
    const intensiveBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(
      ".mv-preset-intensive.is-active",
    )!;
    const intensiveIcon = intensiveBtn.querySelector<HTMLElement>("ha-icon")!;
    const [ir, ig, ib] = parseRgb(getComputedStyle(intensiveIcon).color);
    expect(ir).toBeGreaterThan(200);
    expect(ig).toBeGreaterThan(80);
    expect(ib).toBeLessThan(30);

    // Active Sensor uses --mv-supply-color / --info-color (#039be5).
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
    const sensorIcon = card.shadowRoot!.querySelector<HTMLElement>(
      ".mv-preset-sensor.is-active ha-icon",
    )!;
    expect(parseRgb(getComputedStyle(sensorIcon).color)).toEqual([3, 155, 229]);

    // Active All-Off uses neutral grey (--secondary-text-color = #727272).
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
    const offBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(".mv-preset-off.is-active")!;
    const offIcon = offBtn.querySelector<HTMLElement>("ha-icon")!;
    expect(parseRgb(getComputedStyle(offIcon).color)).toEqual([114, 114, 114]);

    // Hovering a destructive .mv-btn-secondary.is-danger button stays red (#db4437), not primary blue.
    push(makeBrowserHousePayload());
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-preset-off.is-active")).toBeNull();
    });
    card.shadowRoot!.querySelector<HTMLButtonElement>(".mv-preset-off")!.click();
    await card.updateComplete;
    const dangerBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(
      ".mv-confirm-bar .mv-btn-secondary.is-danger",
    )!;
    dangerBtn.style.transition = "none";
    await userEvent.hover(dangerBtn);
    await card.updateComplete;
    const [dr, dg, db] = parseRgb(getComputedStyle(dangerBtn).borderColor);
    expect(dr).toBeGreaterThan(180);
    expect(dr).toBeGreaterThan(db * 2);
    expect(dg).toBeLessThan(120);

    cleanup();
  });

  it("meltem-cross-ventilation-card renders switch bounds, focus ring, suggestions, favorites, and balanced action-row geometry cleanly across viewports", async () => {
    const cvPayload = makeBrowserCrossVentPayload();
    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, true, false],
      [360, false, true],
      [760, false, false],
      [1280, false, false],
    ] as const) {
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
      card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-preset-btn")?.click();
      await card.updateComplete;

      // Persistent empty live region collapses to 0px height
      const emptyBanner = card.shadowRoot?.querySelector<HTMLElement>(
        ".mv-cv-live-region.is-empty",
      );
      if (emptyBanner) expect(emptyBanner.getBoundingClientRect().height).toBeLessThanOrEqual(0.5);

      // Open balance tooltip -> zero overflow
      card.shadowRoot
        ?.querySelector(".mv-cv-balance-wrap mv-tooltip")
        ?.shadowRoot?.querySelector<HTMLButtonElement>("button.mv-tip-btn")
        ?.click();
      await card.updateComplete;

      // Switch thumb stays strictly inside its track in both ON and OFF states (no sleep needed)
      const balanceBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(".mv-cv-balance-btn")!;
      const track = card.shadowRoot!.querySelector<HTMLElement>(".mv-cv-switch-track")!;
      const thumb = card.shadowRoot!.querySelector<HTMLElement>(".mv-cv-switch-thumb")!;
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
        card.shadowRoot
          ?.querySelector<HTMLButtonElement>('[data-unit-key="slave_4"] .role-extract')
          ?.focus();
        await userEvent.tab();
        const trackShell = card.shadowRoot
          ?.querySelector("mv-airflow-slider")
          ?.shadowRoot?.querySelector<HTMLElement>(".mv-track-shell");
        expect(trackShell).not.toBeNull();
        expect(getComputedStyle(trackShell!).outlineStyle).not.toBe("none");
      }

      // Preview arrow stays coupled on the same line as first extract pill at 360px
      if (width === 360 && !dark && !rtl) {
        const arrowRect = card
          .shadowRoot!.querySelector<HTMLElement>(".mv-cv-preview-arrow")!
          .getBoundingClientRect();
        const firstExtractRect = card
          .shadowRoot!.querySelector<HTMLElement>(".mv-cv-flow-pill.is-extract")!
          .getBoundingClientRect();
        expect(Math.abs(arrowRect.top - firstExtractRect.top)).toBeLessThan(16);
      }

      // Desktop 2-col footer stacks cleanly with start-edge alignment
      if (width === 1280) {
        const startRect = card
          .shadowRoot!.querySelector<HTMLElement>(".mv-cv-start-btn")!
          .getBoundingClientRect();
        const returnsRect = card
          .shadowRoot!.querySelector<HTMLElement>(".mv-cv-footer-returns")!
          .getBoundingClientRect();
        expect(Math.abs(startRect.left - returnsRect.left)).toBeLessThanOrEqual(2);
      }

      if (rtl) {
        const arrow = card.shadowRoot!.querySelector<HTMLElement>(".mv-cv-preview-arrow")!;
        expect(getComputedStyle(arrow).transform).toBe("matrix(-1, 0, 0, 1, 0, 0)");
      }

      expect(card.shadowRoot?.querySelector(".mv-cv-sensor-btn")).not.toBeNull();
      expect(card.shadowRoot?.querySelector(".mv-cv-unit-cap")).toBeNull();
      assertNoOverflow(haCard, `cross-vent@${width}`);
      cleanup();
    }

    // Suggestions & saved favorites bar geometry + RTL + touch hitboxes
    const summerAqPayload = makeBrowserCrossVentPayload({
      entry_id: "browser_cross_vent_favorites",
      outdoor_air_temperature: 17.4,
      active_cross_ventilation: {
        active: false,
        supply_units: [],
        extract_units: [],
        supply_flow: 0,
        extract_flow: 0,
      },
      units: makeBrowserCrossVentPayload().units.map((u, idx) =>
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

      card.shadowRoot
        ?.querySelector<HTMLButtonElement>('[data-suggestion-kind="summer_cooling"]')
        ?.click();
      await card.updateComplete;

      // Open save bar -> 0px overflow while open
      card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-save-trigger")?.click();
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(".mv-cv-save-bar")).not.toBeNull();
      assertNoOverflow(haCard, `cross-vent save-bar@${width}`);

      // Save favorite -> WCAG >= 24px touch targets + RTL mirroring + 0px overflow
      card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-save-confirm")?.click();
      await card.updateComplete;
      const favApply = card.shadowRoot!.querySelector<HTMLButtonElement>(".mv-cv-fav-apply")!;
      const favDelete = card.shadowRoot!.querySelector<HTMLButtonElement>(".mv-cv-fav-delete")!;
      const applyR = favApply.getBoundingClientRect();
      const delR = favDelete.getBoundingClientRect();
      expect(applyR.height).toBeGreaterThanOrEqual(24);
      expect(delR.height).toBeGreaterThanOrEqual(24);
      expect(delR.width).toBeGreaterThanOrEqual(24);
      if (rtl) {
        expect(delR.right).toBeLessThanOrEqual(applyR.left + 1);
      } else {
        expect(applyR.right).toBeLessThanOrEqual(delR.left + 1);
      }
      assertNoOverflow(haCard, `cross-vent favorites@${width}`);
      cleanup();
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

    const powerOnBtn =
      room.card.shadowRoot!.querySelector<HTMLButtonElement>(".mv-power-btn.is-on")!;
    const linkOnBtn = room.card.shadowRoot!.querySelector<HTMLButtonElement>(
      ".mv-link-toggle.is-linked",
    )!;
    const navBtn = room.card.shadowRoot!.querySelector<HTMLButtonElement>(".mv-nav-btn")!;
    const activeSeg = room.card.shadowRoot!.querySelector<HTMLButtonElement>(
      ".mv-preset-segmented .mv-seg-btn.is-active",
    )!;
    const idleSeg = room.card.shadowRoot!.querySelector<HTMLButtonElement>(
      ".mv-preset-segmented .mv-seg-btn:not(.is-active)",
    )!;

    for (const el of [powerOnBtn, linkOnBtn, navBtn, activeSeg, idleSeg]) {
      el.style.transition = "none";
    }

    const powerBgBefore = getComputedStyle(powerOnBtn).backgroundColor;
    const powerBorderBefore = getComputedStyle(powerOnBtn).borderColor;
    await userEvent.hover(powerOnBtn);
    expect(getComputedStyle(powerOnBtn).backgroundColor).toBe(powerBgBefore);
    expect(getComputedStyle(powerOnBtn).borderColor).toBe(powerBorderBefore);

    const linkBgBefore = getComputedStyle(linkOnBtn).backgroundColor;
    const linkBorderBefore = getComputedStyle(linkOnBtn).borderColor;
    await userEvent.hover(linkOnBtn);
    expect(getComputedStyle(linkOnBtn).backgroundColor).toBe(linkBgBefore);
    expect(getComputedStyle(linkOnBtn).borderColor).toBe(linkBorderBefore);

    await userEvent.hover(navBtn);
    const [nr, ng, nb] = parseRgba(getComputedStyle(navBtn).borderColor);
    expect(nr).toBeLessThan(30);
    expect(ng).toBeGreaterThan(140);
    expect(nb).toBeGreaterThan(220);

    const activeSegBgBefore = getComputedStyle(activeSeg).backgroundColor;
    expect(parseRgba(activeSegBgBefore).slice(0, 3)).toEqual([255, 255, 255]);
    await userEvent.hover(activeSeg);
    expect(getComputedStyle(activeSeg).backgroundColor).toBe(activeSegBgBefore);

    const idleSegBgBefore = getComputedStyle(idleSeg).backgroundColor;
    await userEvent.hover(idleSeg);
    expect(getComputedStyle(idleSeg).backgroundColor).not.toBe(idleSegBgBefore);
    room.cleanup();

    // 2. Zero-CLS on meltem-house-control-card across mobile & desktop when a single room enters pending/unbalanced state.
    for (const width of [360, 480, 640, 920, 1200]) {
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
      const houseHaCard = mountedHouse.card.shadowRoot!.querySelector<HTMLElement>("ha-card")!;
      const restHeight = houseHaCard.getBoundingClientRect().height;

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
      expect(Math.abs(houseHaCard.getBoundingClientRect().height - restHeight)).toBeLessThanOrEqual(
        0.5,
      );
      assertNoOverflow(houseHaCard, `house-cls@${width}`);
      mountedHouse.cleanup();
    }

    // 3. House card: status chips (button.mv-chip.is-warn & .is-error) vs neutral button.mv-chip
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
          units: makeBrowserHousePayload().units.map((u) =>
            u.key === "slave_4"
              ? { ...u, filter_change_due: false, days_until_filter_change: 22 }
              : u,
          ),
        }),
      ),
      waitForSelector: "button.mv-chip.is-warn",
    });

    const warnChip =
      house.card.shadowRoot!.querySelector<HTMLButtonElement>("button.mv-chip.is-warn")!;
    const errorChip =
      house.card.shadowRoot!.querySelector<HTMLButtonElement>("button.mv-chip.is-error")!;
    const neutralChip = house.card.shadowRoot!.querySelector<HTMLButtonElement>(
      ".mv-house-header-end button.mv-chip:not(.is-warn):not(.is-error):not(.is-ok):not(.is-info)",
    )!;

    for (const el of [warnChip, errorChip, neutralChip]) {
      el.style.transition = "none";
    }

    const warnChipBg = getComputedStyle(warnChip).backgroundColor;
    const warnChipBorder = getComputedStyle(warnChip).borderColor;
    const [wr, wg, wb] = parseRgba(warnChipBorder);
    expect(wr).toBeGreaterThan(200);
    expect(wg).toBeGreaterThan(120);
    expect(wb).toBeLessThan(40);
    await userEvent.hover(warnChip);
    expect(getComputedStyle(warnChip).backgroundColor).toBe(warnChipBg);
    expect(getComputedStyle(warnChip).borderColor).toBe(warnChipBorder);

    const errChipBg = getComputedStyle(errorChip).backgroundColor;
    const errChipBorder = getComputedStyle(errorChip).borderColor;
    const [er, eg, eb] = parseRgba(errChipBorder);
    expect(er).toBeGreaterThan(180);
    expect(eg).toBeLessThan(100);
    expect(eb).toBeLessThan(80);
    await userEvent.hover(errorChip);
    expect(getComputedStyle(errorChip).backgroundColor).toBe(errChipBg);
    expect(getComputedStyle(errorChip).borderColor).toBe(errChipBorder);

    await userEvent.hover(neutralChip);
    const [cr, cg, cb] = parseRgba(getComputedStyle(neutralChip).borderColor);
    expect(cr).toBeLessThan(30);
    expect(cg).toBeGreaterThan(140);
    expect(cb).toBeGreaterThan(220);
    house.cleanup();

    // 3. System Health card: button.mv-kpi-tile.is-warn vs neutral button.mv-kpi-tile
    const healthBase = makeBrowserHealthPayload();
    const healthGateway = healthBase.gateway!;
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

    const warnTile = health.card.shadowRoot!.querySelector<HTMLButtonElement>(
      "button.mv-kpi-tile.is-warn",
    )!;
    const neutralTile = health.card.shadowRoot!.querySelector<HTMLButtonElement>(
      "button.mv-kpi-tile:not(.is-warn):not(.is-error)",
    )!;

    warnTile.style.transition = "none";
    neutralTile.style.transition = "none";

    const warnTileBg = getComputedStyle(warnTile).backgroundColor;
    const warnTileBorder = getComputedStyle(warnTile).borderColor;
    const [tr, tg, tb] = parseRgba(warnTileBorder);
    expect(tr).toBeGreaterThan(200);
    expect(tg).toBeGreaterThan(120);
    expect(tb).toBeLessThan(40);
    await userEvent.hover(warnTile);
    expect(getComputedStyle(warnTile).backgroundColor).toBe(warnTileBg);
    expect(getComputedStyle(warnTile).borderColor).toBe(warnTileBorder);

    const neutralTileBg = getComputedStyle(neutralTile).backgroundColor;
    const neutralTileBorder = getComputedStyle(neutralTile).borderColor;
    await userEvent.hover(neutralTile);
    expect(getComputedStyle(neutralTile).backgroundColor).not.toBe(neutralTileBg);
    expect(getComputedStyle(neutralTile).borderColor).not.toBe(neutralTileBorder);
    const [ntr, ntg, ntb] = parseRgba(getComputedStyle(neutralTile).borderColor);
    expect(ntr).toBeLessThan(30);
    expect(ntg).toBeGreaterThan(140);
    expect(ntb).toBeGreaterThan(220);
    health.cleanup();
  });
});
