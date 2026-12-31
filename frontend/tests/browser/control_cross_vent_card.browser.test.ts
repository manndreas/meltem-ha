import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";

import type { MeltemCrossVentilationCard } from "../../src/cards/cross_vent/cross-vent-card.ts";
import type { MeltemTooltip } from "../../src/components/tooltip.ts";
import { makeActiveCrossVentilation } from "../helpers/fixtures.ts";
import {
  assertNoOverflow,
  contrastRatio,
  makeBrowserCrossVentPayload,
  makeBrowserHass,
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

describe("Meltem cross-ventilation control card in real Chromium", () => {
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
      const track = requireEl(card.shadowRoot, ".mv-switch.is-compact");
      const thumb = requireEl(card.shadowRoot, ".mv-switch-thumb");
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
        const swTrack = requireEl(card.shadowRoot, ".mv-switch.is-compact");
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
});
