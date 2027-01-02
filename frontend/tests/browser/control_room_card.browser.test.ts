import { describe, expect, it, vi } from "vitest";
import { commands, page } from "vitest/browser";

import type { MeltemRoomCard } from "../../src/cards/room/room-card.ts";
import type { MeltemTooltip } from "../../src/components/tooltip.ts";
import type { RoomOverviewPayload } from "../../src/generated/ws_types.ts";
import { makeAlertItem } from "../helpers/fixtures.ts";
import { makeSubHass } from "../helpers/hass.ts";
import {
  applyHaTheme,
  assertNoOverflow,
  contrastRatio,
  makeBrowserHass,
  makeBrowserRoomPayload,
  mountCard,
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
} from "./control_card_helpers.ts";

setupBrowserSuite();

describe("Meltem room control card in real Chromium", () => {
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
    const intensiveBtn = requireEl<HTMLButtonElement>(
      cls.card.shadowRoot,
      ".mv-controls-row .mv-intensive-btn",
    );
    intensiveBtn.click();
    await vi.waitFor(() => {
      expect(intensiveBtn.disabled).toBe(false);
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
    expect(cls.card.shadowRoot?.querySelector(".mv-measured-note")).toBeNull();
    expect(Math.abs(toolbarEl.getBoundingClientRect().top - baselineTop)).toBeLessThanOrEqual(1);
    cls.cleanup();

    // Verify split hero alignment, visible measured divergence note on diverged airflow, and slider title/aria-valuetext + marker.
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
      waitForSelector: ".mv-split-slider",
    });
    const divHeroRect = rectOf(divergence.card.shadowRoot, ".mv-hero-row");
    const divReadoutRect = rectOf(divergence.card.shadowRoot, ".mv-hero-readout");
    const balanceChipEl = requireEl(divergence.card.shadowRoot, ".mv-balance-chip");
    const balanceChipRect = balanceChipEl.getBoundingClientRect();
    expect(balanceChipRect.top).toBeGreaterThanOrEqual(divHeroRect.top - 1);
    expect(balanceChipRect.bottom).toBeLessThanOrEqual(divHeroRect.bottom + 1);
    expect(divReadoutRect.left).toBeGreaterThanOrEqual(balanceChipRect.right - 0.5);
    expect(divergence.card.shadowRoot?.querySelector(".mv-hero-actual")).toBeNull();
    expect(divergence.card.shadowRoot?.querySelector(".mv-split-slider-val")).toBeNull();
    expect(divergence.card.shadowRoot?.querySelector(".mv-slider-measured-val")).toBeNull();
    const measuredNote = requireEl(divergence.card.shadowRoot, ".mv-measured-note");
    expect(measuredNote.getBoundingClientRect().height).toBeGreaterThan(0);
    expect(measuredNote.textContent).toContain("50/50");
    expect(measuredNote.textContent).toContain("m³/h");
    expect(measuredNote.querySelector("mv-tooltip")).not.toBeNull();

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
    expect(supplyRange.getAttribute("title")).toContain("Gemessen 50");
    expect(divSliders[0].shadowRoot?.querySelector(".mv-measured-marker")).not.toBeNull();
    expect(extractRange.getAttribute("aria-valuetext")).not.toContain("Gemessen");
    expect(extractRange.getAttribute("title")).toBeNull();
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

      // Bottom unified mode/preset dropdown replaces both the header mode pill and 2x2 preset grid.
      expect(styled.card.shadowRoot?.querySelector(".mv-sensor-segmented")).toBeNull();
      expect(
        styled.card.shadowRoot?.querySelector(".mv-room-header-end .mv-mode-trigger"),
      ).toBeNull();
      const modeTrigger = requireEl<HTMLButtonElement>(
        styled.card.shadowRoot,
        ".mv-room-toolbar .mv-mode-trigger",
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
            Math.abs(cur.left - anchorRect.left),
            `${scLabel} ${step} inline-end (left)`,
          ).toBeLessThanOrEqual(0.5);
        } else {
          expect(
            Math.abs(cur.right - anchorRect.right),
            `${scLabel} ${step} inline-end (right)`,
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

      // 1. Trigger a quick-mode write so pending & confirmed chips enter and clear cleanly with <= 0.5px jump.
      const triggerBtn = requireEl<HTMLButtonElement>(
        card.shadowRoot,
        ".mv-room-toolbar .mv-mode-trigger",
      );
      triggerBtn.click();
      await card.updateComplete;
      const presetMenuItems = Array.from(
        card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mv-mode-menu .mv-menu-item") ?? [],
      );
      expect(presetMenuItems.length).toBeGreaterThanOrEqual(3);
      presetMenuItems[2].click();
      await vi.waitFor(() => {
        expect(triggerBtn.disabled).toBe(false);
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
      assertReadoutSteady(baseRect, "coupled->split inline-end anchor", false);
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

      // 3. Unified toolbar mode/preset/schedule dropdown opens cleanly without overflow and dispatches select.select_option.
      expect(card.shadowRoot?.querySelector(".mv-sensor-segmented")).toBeNull();
      const modeTrigger = requireEl<HTMLButtonElement>(
        card.shadowRoot,
        ".mv-room-toolbar .mv-mode-trigger",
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

      const modeItems = Array.from(modeMenu.querySelectorAll<HTMLElement>(".mv-menu-item"));
      expect(modeItems).toHaveLength(12);
      expect(modeMenu.querySelectorAll("hr.mv-menu-divider")).toHaveLength(3);
      expect(modeItems[11].tagName).toBe("A");
      expect(modeItems[11].getAttribute("role")).toBe("menuitem");
      expect(modeItems[11].classList.contains("mv-room-menu-footer-link")).toBe(true);
      expect(modeItems[1].getAttribute("aria-checked")).toBe("true");
      const co2Item = modeItems.find((el) => el.textContent?.includes("CO₂"));
      expect(co2Item, `${scLabel} CO₂ menu item`).toBeDefined();
      co2Item!.click();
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
        expect(tileHeight).toBeLessThan(compactHeight * 0.78);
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

    // Single-row unified toolbar (mode/preset dropdown + Intensive pill) sits on ONE row at 420px width.
    const unifiedTrigger = requireEl<HTMLButtonElement>(
      elevated.card.shadowRoot,
      ".mv-controls-row .mv-mode-trigger",
    );
    const unifiedIntensive = requireEl<HTMLButtonElement>(
      elevated.card.shadowRoot,
      ".mv-controls-row .mv-intensive-btn",
    );
    expect(
      Math.abs(
        unifiedTrigger.getBoundingClientRect().top - unifiedIntensive.getBoundingClientRect().top,
      ),
      "Unified dropdown and Intensive sit on one row at 420px width",
    ).toBeLessThanOrEqual(1);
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
    // On narrow 360px phones, unified dropdown + Intensive still stay on ONE row with 0px overflow.
    const narrowTrigger = requireEl<HTMLButtonElement>(
      high.card.shadowRoot,
      ".mv-controls-row .mv-mode-trigger",
    );
    const narrowIntensive = requireEl<HTMLButtonElement>(
      high.card.shadowRoot,
      ".mv-controls-row .mv-intensive-btn",
    );
    expect(
      Math.abs(
        narrowTrigger.getBoundingClientRect().top - narrowIntensive.getBoundingClientRect().top,
      ),
      "Unified dropdown and Intensive share one row at 360px width",
    ).toBeLessThanOrEqual(1);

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
        config: {
          unit: "slave_2",
          layout: "full",
          show_header: true,
          navigation_path: "room-slave-2",
        },
        hass,
        waitForSelector: ".mv-mode-schedule-badge",
      });

      assertNoOverflow(wide.haCard, `room-parity@${modeLabel}:560`);

      // Unified trigger + Intensive sit on ONE sleek row with >= 12px meta, >= 4.5:1 contrast, and passive schedule indicator.
      const wideTrigger = requireEl<HTMLButtonElement>(wide.card.shadowRoot, ".mv-mode-trigger");
      const wideIntensive = requireEl<HTMLButtonElement>(wide.card.shadowRoot, ".mv-intensive-btn");
      expect(
        Math.abs(
          wideTrigger.getBoundingClientRect().top - wideIntensive.getBoundingClientRect().top,
        ),
      ).toBeLessThanOrEqual(1);
      expect(wideTrigger.classList.contains("is-active")).toBe(true);
      const triggerMeta = requireEl(wideTrigger, ".mv-mode-trigger-meta");
      expect(Number.parseFloat(getComputedStyle(triggerMeta).fontSize)).toBeGreaterThanOrEqual(12);
      const triggerBg = resolvedBg(wideTrigger, wide.cardBg);
      expect(
        contrastRatio(resolvedFg(triggerMeta, triggerBg), triggerBg),
        `${modeLabel} unified trigger meta contrast`,
      ).toBeGreaterThanOrEqual(4.5);
      const schedBadge = requireEl(wideTrigger, ".mv-mode-schedule-badge");
      expect(
        contrastRatio(resolvedFg(requireEl(schedBadge, "ha-icon"), triggerBg), triggerBg),
        `${modeLabel} active schedule badge icon contrast`,
      ).toBeGreaterThanOrEqual(3.0);
      expect(wideIntensive.getAttribute("title")).toContain("80 · 15\u00a0Min.");

      // Opening unified menu exposes Weekly schedule checkbox with On state pill & >= 4.5:1 contrast, toggling switch.turn_off.
      wideTrigger.click();
      await wide.card.updateComplete;
      const schedMenuItem = requireEl<HTMLButtonElement>(
        wide.card.shadowRoot,
        ".mv-mode-menu .mv-schedule-menu-item",
      );
      expect(schedMenuItem.getAttribute("role")).toBe("menuitemcheckbox");
      expect(schedMenuItem.getAttribute("aria-checked")).toBe("true");
      expectTouchTarget(schedMenuItem, 24, `${modeLabel} schedule menu item`);
      const schedItemBg = resolvedBg(schedMenuItem, wide.cardBg);
      expect(
        contrastRatio(resolvedFg(schedMenuItem, schedItemBg), schedItemBg),
        `${modeLabel} active schedule menu item text`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(resolvedFg(requireEl(schedMenuItem, "ha-icon"), schedItemBg), schedItemBg),
        `${modeLabel} active schedule menu item icon`,
      ).toBeGreaterThanOrEqual(3.0);
      const schedStatePill = requireEl(schedMenuItem, ".mv-menu-item-meta");
      expect(
        schedStatePill.getBoundingClientRect().height,
        `${modeLabel} schedule state pill vertical padding`,
      ).toBeGreaterThanOrEqual(21.5);
      const footerConfigureLink = requireEl<HTMLAnchorElement>(
        wide.card.shadowRoot,
        ".mv-mode-menu .mv-room-menu-footer-link",
      );
      expectTouchTarget(footerConfigureLink, 24, `${modeLabel} schedule configure footer link`);
      const footerBg = resolvedBg(footerConfigureLink, wide.cardBg);
      expect(
        contrastRatio(resolvedFg(footerConfigureLink, footerBg), footerBg),
        `${modeLabel} schedule configure footer link contrast`,
      ).toBeGreaterThanOrEqual(4.5);

      schedMenuItem.click();
      await vi.waitFor(() => {
        expect(callService).toHaveBeenCalledWith("switch", "turn_off", {
          entity_id: "switch.living_time_program",
        });
      });

      // Intensive-active button preserves >= 4.5:1 text contrast and inactive schedule hides passive trigger badge.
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
      expect(wide.card.shadowRoot?.querySelector(".mv-mode-schedule-badge")).toBeNull();
      const activeIntensive = requireEl(wide.card.shadowRoot, ".mv-intensive-btn.is-active");
      const intBg = resolvedBg(activeIntensive, wide.cardBg);
      expect(
        contrastRatio(resolvedFg(activeIntensive, intBg), intBg),
        `${modeLabel} active intensive text contrast`,
      ).toBeGreaterThanOrEqual(4.5);

      // Unsynced preset airflows omit inline airflow meta cleanly.
      push(
        makeBrowserRoomPayload({
          intensive_active: false,
          preset_mode: "medium",
          preset_low_airflow: null,
          preset_medium_airflow: null,
          preset_high_airflow: null,
          preset_intensive_airflow: null,
          preset_intensive_duration: null,
          alerts: [],
        }),
      );
      await wide.card.updateComplete;
      expect(wide.card.shadowRoot?.querySelector(".mv-mode-trigger-meta")).toBeNull();

      wide.cleanup();
    }

    // 2. Plain unit (ii_plain) unified menu, active app-program exit during 0/0 pause, and zero duplicate aria-checked.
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
    expect(plainItems).toHaveLength(7);
    expect(
      plain.card.shadowRoot?.querySelectorAll(".mv-mode-menu hr.mv-menu-divider"),
    ).toHaveLength(2);
    const intervalItem = plainItems.find((el) => el.textContent?.trim() === "Intervall");
    expect(intervalItem).toBeDefined();
    intervalItem!.click();
    await vi.waitFor(() => {
      expect(plainCallService).toHaveBeenCalledWith("select", "select_option", {
        entity_id: "select.living_mode",
        option: "interval",
      });
    });
    await vi.waitFor(() => {
      expect(plainTrigger.disabled).toBe(false);
    });

    // Interval running in 0/0 pause phase: only Interval radio is checked (+ active schedule checkbox),
    // clicking Manual sends "inactive", and Power stays enabled to turn off.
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
    const checkedRadios = Array.from(
      plain.card.shadowRoot?.querySelectorAll<HTMLButtonElement>(
        '.mv-mode-menu .mv-menu-item[role="menuitemradio"][aria-checked="true"]',
      ) ?? [],
    );
    expect(checkedRadios).toHaveLength(1);
    expect(checkedRadios[0].textContent?.trim()).toBe("Intervall");

    const manualItem = Array.from(
      plain.card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mv-mode-menu .mv-menu-item") ??
        [],
    ).find((el) => el.textContent?.trim() === "Manuell");
    expect(manualItem).toBeDefined();
    manualItem!.click();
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

    // 3. 320px reflow (LTR & RTL, full & compact): clean header without schedule chip, inline Balance (21)
    // in hero row with 0px extra status strip, unified single-row toolbar with zero overflow.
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
            airflow_linked: true,
            supply_level: 32,
            extract_level: 10,
            supply_measured: 32,
            extract_measured: 10,
            operation_mode: "temperature_program",
            preset_low_airflow: 10,
            preset_medium_airflow: 30,
            preset_high_airflow: 60,
            preset_intensive_airflow: 80,
            preset_intensive_duration: 15,
            time_program_active: true,
            time_program_entity_id: "switch.living_time_program",
            write_status: null,
            alerts: [],
          }),
        ),
        waitForSelector: ".mv-mode-schedule-badge",
      });

      assertNoOverflow(reflow.haCard, `room-reflow-320:${layout}${rtl ? ":rtl" : ""}`);
      expect(reflow.card.shadowRoot?.querySelector(".mv-schedule-chip")).toBeNull();
      expect(reflow.card.shadowRoot?.querySelector(".mv-status-strip")).toBeNull();
      const inlineBalance = requireEl<HTMLButtonElement>(
        reflow.card.shadowRoot,
        ".mv-hero-status-slot .mv-balance-apply-btn",
      );
      expect(inlineBalance.textContent).toContain("Ausgleichen (21)");
      expectTouchTarget(inlineBalance, 24, `320px inline balance (${layout})`);

      const reflowTrigger = requireEl<HTMLButtonElement>(
        reflow.card.shadowRoot,
        ".mv-mode-trigger",
      );
      const reflowIntensive = requireEl<HTMLButtonElement>(
        reflow.card.shadowRoot,
        ".mv-intensive-btn",
      );
      expectTouchTarget(reflowTrigger, 24, `320px unified trigger (${layout})`);
      expectTouchTarget(reflowIntensive, 24, `320px intensive btn (${layout})`);
      expect(
        Math.abs(
          reflowTrigger.getBoundingClientRect().top - reflowIntensive.getBoundingClientRect().top,
        ),
        `320px toolbar stays single-row (${layout})`,
      ).toBeLessThanOrEqual(1);
      reflow.cleanup();
    }

    // Tile layout omits the unified toolbar & schedule badge even when time_program_entity_id is populated.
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
    expect(tileNoSched.card.shadowRoot?.querySelector(".mv-mode-schedule-badge")).toBeNull();
    assertNoOverflow(tileNoSched.haCard, "room-tile-no-schedule@220");
    tileNoSched.cleanup();

    // 4. Reduced motion stops pending pulse animation on the passive schedule badge.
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
        waitForSelector: ".mv-mode-schedule-badge.mv-pending-pulse",
      });
      const schedPending = requireEl(
        reduced.card.shadowRoot,
        ".mv-mode-schedule-badge.mv-pending-pulse",
      );
      expect(getComputedStyle(schedPending).animationName).toBe("none");
      reduced.cleanup();
    } finally {
      await commands.setReducedMotion("no-preference");
    }
  });
});
