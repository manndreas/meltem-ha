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
        // Title button meets >= 24px touch target floor and polymorphic button.mv-alert-row spans card width.
        const titleBtn = card.shadowRoot?.querySelector<HTMLElement>(".mv-room-title-btn");
        if (titleBtn) expect(titleBtn.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
        const alertRowBtn =
          card.shadowRoot?.querySelector<HTMLButtonElement>("button.mv-alert-row");
        if (alertRowBtn && slider) {
          expect(getComputedStyle(alertRowBtn).textAlign).toBe("start");
          expect(alertRowBtn.getBoundingClientRect().width).toBeGreaterThanOrEqual(
            slider.getBoundingClientRect().width - 1,
          );
        }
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

    // WCAG 2.1 AA contrast & semantic hover preservation on active controls and toned metric pills.
    const mixRgb = (
      fg: [number, number, number, number],
      bg: [number, number, number],
    ): [number, number, number] => [
      Math.round(fg[0] * fg[3] + bg[0] * (1 - fg[3])),
      Math.round(fg[1] * fg[3] + bg[1] * (1 - fg[3])),
      Math.round(fg[2] * fg[3] + bg[2] * (1 - fg[3])),
    ];
    const ratioOf = (a: [number, number, number], b: [number, number, number]): number => {
      const lum = (rgb: [number, number, number]): number => {
        const [r, g, bl] = rgb.map((v) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
      };
      const l1 = lum(a);
      const l2 = lum(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };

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

      const segWrap = styled.card.shadowRoot!.querySelector<HTMLElement>(".mv-sensor-segmented")!;
      const segBg = mixRgb(parseRgba(getComputedStyle(segWrap).backgroundColor), styled.cardBg);
      const activeSensorBtn = styled.card.shadowRoot!.querySelector<HTMLElement>(
        ".mv-sensor-segmented .mv-seg-btn.is-active",
      )!;
      const sensorBtnBg = mixRgb(
        parseRgba(getComputedStyle(activeSensorBtn).backgroundColor),
        segBg,
      );
      const sensorIconFg = mixRgb(
        parseRgba(getComputedStyle(activeSensorBtn.querySelector("ha-icon")!).color),
        sensorBtnBg,
      );
      expect(
        ratioOf(sensorIconFg, sensorBtnBg),
        `${mode} active sensor icon`,
      ).toBeGreaterThanOrEqual(3.0);

      const intensiveBtn = styled.card.shadowRoot!.querySelector<HTMLElement>(
        ".mv-intensive-btn.is-active",
      )!;
      const intensiveBg = mixRgb(
        parseRgba(getComputedStyle(intensiveBtn).backgroundColor),
        styled.cardBg,
      );
      const intensiveIconFg = mixRgb(
        parseRgba(getComputedStyle(intensiveBtn.querySelector("ha-icon")!).color),
        intensiveBg,
      );
      expect(
        ratioOf(intensiveIconFg, intensiveBg),
        `${mode} active intensive icon`,
      ).toBeGreaterThanOrEqual(3.0);

      const warnMetric = styled.card.shadowRoot!.querySelector<HTMLButtonElement>(
        "button.mv-metric-item.is-warn",
      )!;
      const warnMetricBg = mixRgb(
        parseRgba(getComputedStyle(warnMetric).backgroundColor),
        styled.cardBg,
      );
      const warnLabelFg = mixRgb(
        parseRgba(getComputedStyle(warnMetric.querySelector(".mv-kpi-chip-label")!).color),
        warnMetricBg,
      );
      expect(
        ratioOf(warnLabelFg, warnMetricBg),
        `${mode} warn metric label`,
      ).toBeGreaterThanOrEqual(4.5);

      if (!dark) {
        warnMetric.style.transition = "none";
        const warnBgBefore = getComputedStyle(warnMetric).backgroundColor;
        const warnBorderBefore = getComputedStyle(warnMetric).borderColor;
        await userEvent.hover(warnMetric);
        expect(getComputedStyle(warnMetric).backgroundColor).toBe(warnBgBefore);
        expect(getComputedStyle(warnMetric).borderColor).toBe(warnBorderBefore);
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

      // Narrow tile breakpoint (<= 290px) scales .mv-tile-icon ha-icon cleanly to 17x17px.
      if (sc.hostWidth === 248) {
        const tileIconGlyph = card.shadowRoot!.querySelector<HTMLElement>(".mv-tile-icon ha-icon")!;
        expect(Math.round(tileIconGlyph.getBoundingClientRect().width)).toBe(17);
        expect(Math.round(tileIconGlyph.getBoundingClientRect().height)).toBe(17);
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

    // Tile tone-blue / is-info WCAG 2.1 AA contrast & semantic hover border on error badge.
    const mixRgb = (
      fg: [number, number, number, number],
      bg: [number, number, number],
    ): [number, number, number] => [
      Math.round(fg[0] * fg[3] + bg[0] * (1 - fg[3])),
      Math.round(fg[1] * fg[3] + bg[1] * (1 - fg[3])),
      Math.round(fg[2] * fg[3] + bg[2] * (1 - fg[3])),
    ];
    const ratioOf = (a: [number, number, number], b: [number, number, number]): number => {
      const lum = (rgb: [number, number, number]): number => {
        const [r, g, bl] = rgb.map((v) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
      };
      const l1 = lum(a);
      const l2 = lum(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };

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
              {
                code: "unit_info",
                severity: "info",
                title: "Hinweis",
                detail: "Info",
                unit_key: "slave_2",
                entity_id: "binary_sensor.living_frost",
                navigation_path: null,
              },
            ],
          }),
        ),
        waitForSelector: ".mv-room-card.is-tile.tone-blue",
      });

      const tileIcon = blueTile.card.shadowRoot!.querySelector<HTMLElement>(".mv-tile-icon")!;
      const iconBg = mixRgb(parseRgba(getComputedStyle(tileIcon).backgroundColor), blueTile.cardBg);
      const iconFg = mixRgb(parseRgba(getComputedStyle(tileIcon).color), iconBg);
      expect(ratioOf(iconFg, iconBg), `${mode} tile tone-blue icon`).toBeGreaterThanOrEqual(3.0);

      const infoAlert =
        blueTile.card.shadowRoot!.querySelector<HTMLElement>(".mv-tile-alert.is-info")!;
      const infoBg = mixRgb(
        parseRgba(getComputedStyle(infoAlert).backgroundColor),
        blueTile.cardBg,
      );
      const infoFg = mixRgb(
        parseRgba(getComputedStyle(infoAlert.querySelector("ha-icon")!).color),
        infoBg,
      );
      expect(ratioOf(infoFg, infoBg), `${mode} tile is-info alert icon`).toBeGreaterThanOrEqual(
        3.0,
      );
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
            {
              code: "unit_error",
              severity: "error",
              title: "Gerätefehler",
              detail: "Fehler",
              unit_key: "slave_2",
              entity_id: "binary_sensor.living_error",
              navigation_path: null,
            },
          ],
        }),
      ),
      waitForSelector: "button.mv-tile-alert.is-error",
    });
    const errAlertBtn = errTile.card.shadowRoot!.querySelector<HTMLButtonElement>(
      "button.mv-tile-alert.is-error",
    )!;
    errAlertBtn.style.transition = "none";
    await userEvent.hover(errAlertBtn);
    const [er, eg, eb] = parseRgba(getComputedStyle(errAlertBtn).borderColor);
    expect(er).toBeGreaterThan(180);
    expect(er).toBeGreaterThan(eb * 2);
    expect(eg).toBeLessThan(120);
    errTile.cleanup();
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

    // Incomplete totals tooltip + filter-soon chip + write issue badge at 360px & 900px split-edge
    for (const incWidth of [360, 900] as const) {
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
            units: makeBrowserHousePayload().units.map((u) =>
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
      const filterSoonBtn = inc.card.shadowRoot?.querySelector<HTMLButtonElement>(
        ".mv-house-header-end button.mv-chip.is-warn",
      );
      expect(filterSoonBtn?.getBoundingClientRect().height ?? 0).toBeGreaterThanOrEqual(24);
      const balanceCellRect = inc.card
        .shadowRoot!.querySelector<HTMLElement>(".mv-balance-cell")!
        .getBoundingClientRect();
      const incompleteWrapRect = inc.card
        .shadowRoot!.querySelector<HTMLElement>(".mv-incomplete-wrap")!
        .getBoundingClientRect();
      expect(incompleteWrapRect.right).toBeLessThanOrEqual(balanceCellRect.right + 1);
      inc.card.shadowRoot
        ?.querySelector(".mv-incomplete-wrap mv-tooltip")
        ?.shadowRoot?.querySelector<HTMLButtonElement>("button")
        ?.click();
      await inc.card.updateComplete;
      assertNoOverflow(inc.haCard, `house@${incWidth} incomplete tooltip`);
      inc.cleanup();
    }
  });

  it("meltem-house-control-card preserves semantic active preset colors, WCAG AA contrast, and danger hover tint", async () => {
    const composite = (
      fg: [number, number, number, number],
      bg: [number, number, number],
    ): [number, number, number] => [
      Math.round(fg[0] * fg[3] + bg[0] * (1 - fg[3])),
      Math.round(fg[1] * fg[3] + bg[1] * (1 - fg[3])),
      Math.round(fg[2] * fg[3] + bg[2] * (1 - fg[3])),
    ];
    const luminance = ([r, g, b]: [number, number, number]): number => {
      const lin = [r, g, b].map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
    };
    const ratio = (a: [number, number, number], b: [number, number, number]): number => {
      const l1 = luminance(a);
      const l2 = luminance(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };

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
    const kpisEl = card.shadowRoot!.querySelector<HTMLElement>(".mv-house-kpis")!;
    const subtleBg = composite(parseRgba(getComputedStyle(kpisEl).backgroundColor), cardBg);
    const supplyIcon = card.shadowRoot!.querySelector<HTMLElement>(
      ".mv-flow-head.is-supply ha-icon",
    )!;
    expect(
      ratio(composite(parseRgba(getComputedStyle(supplyIcon).color), subtleBg), subtleBg),
      "Light supply head icon contrast",
    ).toBeGreaterThanOrEqual(3.0);

    const supplyTrack = card.shadowRoot!.querySelector<HTMLElement>(".mv-flow-track")!;
    const trackBg = composite(parseRgba(getComputedStyle(supplyTrack).backgroundColor), subtleBg);
    const supplyFill = card.shadowRoot!.querySelector<HTMLElement>(".mv-flow-fill.is-supply")!;
    expect(
      ratio(composite(parseRgba(getComputedStyle(supplyFill).backgroundColor), trackBg), trackBg),
      "Light supply fill contrast",
    ).toBeGreaterThanOrEqual(3.0);

    const balanceCenter = card.shadowRoot!.querySelector<HTMLElement>(".mv-balance-center")!;
    expect(
      ratio(
        composite(parseRgba(getComputedStyle(balanceCenter).backgroundColor), trackBg),
        trackBg,
      ),
      "Light balance center tick contrast",
    ).toBeGreaterThanOrEqual(3.0);

    const balanceFill = card.shadowRoot!.querySelector<HTMLElement>(
      ".mv-balance-fill.dir-positive",
    )!;
    expect(
      ratio(composite(parseRgba(getComputedStyle(balanceFill).backgroundColor), trackBg), trackBg),
      "Light positive balance fill contrast",
    ).toBeGreaterThanOrEqual(3.0);

    // Active Intensive stays warm orange with >= 3.0:1 contrast and keeps its tint on hover.
    const intensiveBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(
      ".mv-preset-intensive.is-active",
    )!;
    const intensiveBg = composite(
      parseRgba(getComputedStyle(intensiveBtn).backgroundColor),
      cardBg,
    );
    const intensiveIcon = intensiveBtn.querySelector<HTMLElement>("ha-icon")!;
    const intensiveRgb = composite(parseRgba(getComputedStyle(intensiveIcon).color), intensiveBg);
    expect(intensiveRgb[0]).toBeGreaterThan(170);
    expect(intensiveRgb[1]).toBeGreaterThan(70);
    expect(intensiveRgb[2]).toBeLessThan(30);
    expect(
      ratio(intensiveRgb, intensiveBg),
      "Light intensive icon contrast",
    ).toBeGreaterThanOrEqual(3.0);
    intensiveBtn.style.transition = "none";
    await userEvent.hover(intensiveBtn);
    await card.updateComplete;
    const [ihr, , ihb] = composite(parseRgba(getComputedStyle(intensiveBtn).borderColor), cardBg);
    expect(ihr).toBeGreaterThan(ihb * 2);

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
    const sensorBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(
      ".mv-preset-sensor.is-active",
    )!;
    const sensorBg = composite(parseRgba(getComputedStyle(sensorBtn).backgroundColor), cardBg);
    const sensorIcon = sensorBtn.querySelector<HTMLElement>("ha-icon")!;
    const sensorRgb = composite(parseRgba(getComputedStyle(sensorIcon).color), sensorBg);
    expect(sensorRgb[2]).toBeGreaterThan(150);
    expect(sensorRgb[2]).toBeGreaterThan(sensorRgb[0] * 4);
    expect(ratio(sensorRgb, sensorBg), "Light sensor icon contrast").toBeGreaterThanOrEqual(3.0);
    sensorBtn.style.transition = "none";
    await userEvent.hover(sensorBtn);
    await card.updateComplete;
    const [shr, , shb] = composite(parseRgba(getComputedStyle(sensorBtn).borderColor), cardBg);
    expect(shb).toBeGreaterThan(shr);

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
    const offBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(".mv-preset-off.is-active")!;
    const offIcon = offBtn.querySelector<HTMLElement>("ha-icon")!;
    const [or, og, ob] = composite(parseRgba(getComputedStyle(offIcon).color), cardBg);
    expect([or, og, ob]).toEqual([114, 114, 114]);
    const prevSec = document.documentElement.style.getPropertyValue("--secondary-text-color");
    document.documentElement.style.removeProperty("--secondary-text-color");
    expect(parseRgba(getComputedStyle(offBtn).borderColor)[3]).toBeGreaterThan(0);
    expect(parseRgba(getComputedStyle(offBtn).backgroundColor)[3]).toBeGreaterThan(0);
    document.documentElement.style.setProperty("--secondary-text-color", prevSec);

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
    const [dr, dg, db] = composite(parseRgba(getComputedStyle(dangerBtn).borderColor), cardBg);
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
      [880, false, false],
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

      // Split-edge 880px: both nested columns <= 440px -> role group spans column width and footer returns stack cleanly
      if (width === 880) {
        const unitsCol = card.shadowRoot!.querySelector<HTMLElement>(".mv-cv-units-col")!;
        const roleGroup = card.shadowRoot!.querySelector<HTMLElement>(".mv-cv-role-group")!;
        expect(roleGroup.getBoundingClientRect().width).toBeGreaterThanOrEqual(
          unitsCol.getBoundingClientRect().width - 2,
        );
        const returnsEl = card.shadowRoot!.querySelector<HTMLElement>(".mv-cv-footer-returns")!;
        const returnsStyle = getComputedStyle(returnsEl);
        expect(returnsStyle.display).toBe("flex");
        expect(returnsStyle.flexDirection).toBe("column");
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
        const supplyRoleIcon = card.shadowRoot!.querySelector<HTMLElement>(
          ".mv-cv-role-btn.role-supply ha-icon",
        )!;
        const extractRoleIcon = card.shadowRoot!.querySelector<HTMLElement>(
          ".mv-cv-role-btn.role-extract ha-icon",
        )!;
        expect(getComputedStyle(supplyRoleIcon).transform).toBe("matrix(-1, 0, 0, 1, 0, -1)");
        expect(getComputedStyle(extractRoleIcon).transform).toBe("matrix(-1, 0, 0, 1, 0, -1)");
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

    // WCAG 2.1 AA contrast (Light & Dark), standalone IACVT switch resilience, and semantic hover preservation
    const mixRgb = (
      fg: [number, number, number, number],
      bg: [number, number, number],
    ): [number, number, number] => [
      Math.round(fg[0] * fg[3] + bg[0] * (1 - fg[3])),
      Math.round(fg[1] * fg[3] + bg[1] * (1 - fg[3])),
      Math.round(fg[2] * fg[3] + bg[2] * (1 - fg[3])),
    ];
    const ratioOf = (a: [number, number, number], b: [number, number, number]): number => {
      const lum = (rgb: [number, number, number]): number => {
        const [r, g, bl] = rgb.map((v) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * bl;
      };
      const l1 = lum(a);
      const l2 = lum(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };

    const errorContextPayload = makeBrowserCrossVentPayload({
      entry_id: "browser_cross_vent_contrast",
      units: makeBrowserCrossVentPayload().units.map((u, idx) =>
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
      const errRow = card.shadowRoot!.querySelector<HTMLElement>(".mv-divider-item.is-error")!;
      const errRowBg = mixRgb(parseRgba(getComputedStyle(errRow).backgroundColor), cardBg);
      const errCtx = errRow.querySelector<HTMLElement>(".mv-cv-unit-context")!;
      const errCtxFg = mixRgb(parseRgba(getComputedStyle(errCtx).color), errRowBg);
      expect(ratioOf(errCtxFg, errRowBg), `${mode} is-error unit context`).toBeGreaterThanOrEqual(
        4.5,
      );

      // Preview section heading over --mv-surface-subtle meets >= 4.5:1 AA contrast
      const previewEl = card.shadowRoot!.querySelector<HTMLElement>(".mv-cv-preview")!;
      const previewBg = mixRgb(parseRgba(getComputedStyle(previewEl).backgroundColor), cardBg);
      const previewHeading = previewEl.querySelector<HTMLElement>(".mv-cv-section-label")!;
      const previewHeadingFg = mixRgb(parseRgba(getComputedStyle(previewHeading).color), previewBg);
      expect(
        ratioOf(previewHeadingFg, previewBg),
        `${mode} preview section label`,
      ).toBeGreaterThanOrEqual(4.5);

      // Selected favorite delete button maintains >= 3.0:1 icon contrast on hover in both themes
      card.shadowRoot!.querySelector<HTMLButtonElement>(".mv-cv-save-trigger")!.click();
      await card.updateComplete;
      card.shadowRoot!.querySelector<HTMLButtonElement>(".mv-cv-save-confirm")!.click();
      await card.updateComplete;
      const selectedFavDel = card.shadowRoot!.querySelector<HTMLButtonElement>(
        ".mv-cv-fav-pill.is-selected .mv-cv-fav-delete",
      )!;
      selectedFavDel.style.transition = "none";
      await userEvent.hover(selectedFavDel);
      const delHoverBg = mixRgb(
        parseRgba(getComputedStyle(selectedFavDel).backgroundColor),
        cardBg,
      );
      const delHoverFg = mixRgb(parseRgba(getComputedStyle(selectedFavDel).color), delHoverBg);
      expect(
        ratioOf(delHoverFg, delHoverBg),
        `${mode} selected favorite delete hover icon`,
      ).toBeGreaterThanOrEqual(3.0);

      // Hovering active balance switch & active supply role button preserves semantic background tints
      if (!dark) {
        const balanceBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(
          ".mv-cv-balance-btn.is-active",
        )!;
        balanceBtn.style.transition = "none";
        const balBgBefore = getComputedStyle(balanceBtn).backgroundColor;
        await userEvent.hover(balanceBtn);
        expect(getComputedStyle(balanceBtn).backgroundColor).toBe(balBgBefore);

        const supplyBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(
          ".mv-cv-role-btn.role-supply.is-active",
        )!;
        supplyBtn.style.transition = "none";
        const supBgBefore = getComputedStyle(supplyBtn).backgroundColor;
        const supBorderBefore = getComputedStyle(supplyBtn).borderColor;
        await userEvent.hover(supplyBtn);
        expect(getComputedStyle(supplyBtn).backgroundColor).toBe(supBgBefore);
        expect(getComputedStyle(supplyBtn).borderColor).toBe(supBorderBefore);

        // Standalone IACVT resilience: removing --primary-text-color keeps OFF & ON switch track visible
        const swTrack = card.shadowRoot!.querySelector<HTMLElement>(".mv-cv-switch-track")!;
        swTrack.style.transition = "none";
        const prevTextVar = document.documentElement.style.getPropertyValue("--primary-text-color");
        document.documentElement.style.removeProperty("--primary-text-color");
        expect(parseRgba(getComputedStyle(swTrack).borderColor)[3]).toBeGreaterThan(0);
        balanceBtn.click();
        await card.updateComplete;
        expect(parseRgba(getComputedStyle(swTrack).backgroundColor)[3]).toBeGreaterThan(0);
        expect(parseRgba(getComputedStyle(swTrack).borderColor)[3]).toBeGreaterThan(0);
        document.documentElement.style.setProperty("--primary-text-color", prevTextVar);
      }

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
