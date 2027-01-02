/**
 * WCAG 2.2 AA browser accessibility suite: keyboard operability, `:focus-visible`
 * outline & contrast (Light/Dark), roving tabindex (LTR/RTL), focus-not-obscured,
 * and Escape dismissal (2.1.1, 2.4.7, 2.4.11) in real Chromium.
 */

import { describe, expect, it } from "vitest";
import { page, userEvent } from "vitest/browser";

import type { MeltemClimateChartCard } from "../../src/cards/climate_chart/climate-chart-card.ts";
import type { MeltemCrossVentilationCard } from "../../src/cards/cross_vent/cross-vent-card.ts";
import type { MeltemHouseControlCard } from "../../src/cards/house/house-card.ts";
import { houseCrossVentFavoritesStorageKey } from "../../src/cards/house/house-logic.ts";
import { CARD_METAS } from "../../src/cards/meta.ts";
import type { MeltemRoomCard } from "../../src/cards/room/room-card.ts";
import type { MeltemSystemHealthCard } from "../../src/cards/system_health/system-health-card.ts";
import type { MeltemUnitSettingsCard } from "../../src/cards/unit_settings/unit-settings-card.ts";
import type { MeltemAirflowSlider } from "../../src/components/airflow_slider.ts";
import type { MeltemTooltip } from "../../src/components/tooltip.ts";
import {
  computeAccessibleName,
  describeElement,
  findObscuringElement,
  findOutlineClipAncestor,
  getDeepActiveElement,
  MAX_TAB_STEPS_PER_CARD,
  MIN_FOCUS_OUTLINE_PX,
  nextFrame,
  queryRequired,
  resolveFocusRingElement,
  settleNestedLitComponents,
  WCAG_FOCUS_CONTRAST_RATIO,
  withMountedCard,
} from "./a11y_wcag_helpers.ts";
import {
  assertCoversAllRegisteredCards,
  buildAllCardSpecs,
  buildSecondaryVariantSpecs,
  makeSampleChartHistory,
} from "./a11y_wcag_specs.ts";
import {
  applyHaTheme,
  compositeOver,
  contrastRatio,
  makeBrowserChartMeta,
  makeBrowserCrossVentPayload,
  makeBrowserHass,
  makeBrowserHealthPayload,
  makeBrowserHousePayload,
  makeBrowserRoomPayload,
  makeBrowserUnitSettingsPayload,
  mountCard,
  parseRgba,
  type RgbColor,
  requireShadowRoot,
  setupBrowserSuite,
} from "./browser_helpers.ts";

setupBrowserSuite();

// 2. Keyboard Operability, Focus Visibility & Escape Dismissal (2.1.1, 2.4.7, 2.4.11)
// ---------------------------------------------------------------------------

describe("WCAG 2.2 AA — Keyboard Operability & Focus Visibility (2.1.1 / 2.4.7 / 2.4.11)", () => {
  for (const scenario of [
    { label: "desktop Light (1280px)", width: 1280, hostWidth: 960, dark: false },
    { label: "mobile Dark (360px)", width: 360, hostWidth: 344, dark: true },
  ] as const) {
    it(`tabs cleanly through all ${CARD_METAS.length} cards and expanded self-test states at ${scenario.label} with >= 2px high-contrast :focus-visible outline, unobscured focus, and zero keyboard trap`, async () => {
      const primarySpecs = buildAllCardSpecs();
      assertCoversAllRegisteredCards(primarySpecs);
      const extraInteractiveSpecs = buildSecondaryVariantSpecs().filter(
        (s) =>
          s.id === "system_health_selftest_running" ||
          s.id === "system_health_selftest_results" ||
          s.id === "house_din_expanded" ||
          s.id === "room_mold_risk_and_ach" ||
          s.id === "filter_maintenance_expanded",
      );
      const specs = [...primarySpecs, ...extraInteractiveSpecs];
      const focusViolations: string[] = [];

      for (const spec of specs) {
        await page.viewport(scenario.width, 960);
        const cardBg: RgbColor = applyHaTheme(scenario.dark);

        const beforeBtn = document.createElement("button");
        beforeBtn.type = "button";
        beforeBtn.textContent = "Before card";
        const afterBtn = document.createElement("button");
        afterBtn.type = "button";
        afterBtn.textContent = "After card";

        const mounted = await mountCard({
          tag: spec.tag,
          width: scenario.width,
          height: 960,
          hostWidth: scenario.hostWidth,
          dark: scenario.dark,
          config: spec.config,
          hass: spec.makeHass(),
          waitForSelector: spec.waitForSelector,
        });

        try {
          if (spec.afterMount) {
            await spec.afterMount(mounted.card);
          }
          const cardRoot = requireShadowRoot(mounted.card, spec.id);
          await settleNestedLitComponents(cardRoot);
          document.body.insertBefore(beforeBtn, mounted.wrap);
          document.body.appendChild(afterBtn);

          const openModal = cardRoot.querySelector<HTMLDialogElement>("dialog[open]:modal");
          const visited = new Set<Element>();
          let reachedAfter = false;

          if (!openModal) {
            beforeBtn.focus();
            expect(document.activeElement).toBe(beforeBtn);
          }

          for (let step = 0; step < MAX_TAB_STEPS_PER_CARD; step += 1) {
            await userEvent.tab();
            const active = getDeepActiveElement();
            if (!openModal && active === afterBtn) {
              reachedAfter = true;
              break;
            }
            if (!active || active === document.body || active === beforeBtn) {
              if (openModal && visited.size >= 3 && active !== beforeBtn) {
                reachedAfter = true;
                break;
              }
              focusViolations.push(`${spec.id}: unexpected focus drop at tab step ${step + 1}`);
              break;
            }
            if (visited.has(active)) {
              if (openModal) {
                reachedAfter = true;
                break;
              }
              focusViolations.push(
                `${spec.id}: keyboard trap detected on ${describeElement(active)}`,
              );
              break;
            }
            visited.add(active);

            // Check visible :focus-visible outline (>= 2px) and WCAG 1.4.11 >= 3.0:1 contrast.
            const ringTarget = resolveFocusRingElement(active);
            const style = getComputedStyle(ringTarget);
            const outlineWidth = Number.parseFloat(style.outlineWidth);
            if (
              style.outlineStyle === "none" ||
              !Number.isFinite(outlineWidth) ||
              outlineWidth < MIN_FOCUS_OUTLINE_PX
            ) {
              focusViolations.push(
                `${spec.id} -> ${describeElement(active)}: missing visible outline (style=${style.outlineStyle}, width=${style.outlineWidth})`,
              );
            } else {
              const outlineRgb = compositeOver(parseRgba(style.outlineColor), cardBg);
              const ratio = contrastRatio(outlineRgb, cardBg);
              if (ratio < WCAG_FOCUS_CONTRAST_RATIO) {
                focusViolations.push(
                  `${spec.id} -> ${describeElement(active)}: focus ring contrast ${ratio.toFixed(2)}:1 < ${WCAG_FOCUS_CONTRAST_RATIO}:1`,
                );
              }
            }

            const clippedBy = findOutlineClipAncestor(ringTarget);
            if (clippedBy) {
              focusViolations.push(
                `${spec.id}@${scenario.width} -> ${describeElement(active)}: focus outline clipped by ${clippedBy}`,
              );
            }

            // Check WCAG 2.4.11 Focus Not Obscured: focused control is visible and hit-testable at center.
            const rect = ringTarget.getBoundingClientRect();
            if (rect.width <= 0 || rect.height <= 0) {
              focusViolations.push(
                `${spec.id} -> ${describeElement(active)}: focused element has zero rendered area`,
              );
            } else if (
              rect.bottom <= 0 ||
              rect.top >= window.innerHeight ||
              rect.right <= 0 ||
              rect.left >= window.innerWidth
            ) {
              focusViolations.push(
                `${spec.id} -> ${describeElement(active)}: focused element is outside viewport`,
              );
            } else {
              const obscuredBy = findObscuringElement(active, ringTarget);
              if (obscuredBy !== null) {
                focusViolations.push(
                  `${spec.id} -> ${describeElement(active)}: focused element is obscured at center by ${obscuredBy}`,
                );
              }
            }
          }

          expect(
            reachedAfter,
            `${spec.id}: Tab must exit card cleanly to trailing sentinel within ${MAX_TAB_STEPS_PER_CARD} steps`,
          ).toBe(true);
          expect(
            visited.size,
            `${spec.id}: expected multiple keyboard-reachable controls`,
          ).toBeGreaterThanOrEqual(3);

          if (openModal) {
            // Native <dialog>:modal closes cleanly on Escape without trapping keyboard users.
            await userEvent.keyboard("{Escape}");
            await mounted.card.updateComplete;
            expect(openModal.open, `${spec.id}: Escape must close modal dialog`).toBe(false);
          } else {
            // Shift+Tab from trailing sentinel must step cleanly back into the card.
            await userEvent.tab({ shift: true });
            const shiftedActive = getDeepActiveElement();
            expect(shiftedActive, `${spec.id}: Shift+Tab should re-enter card`).not.toBe(afterBtn);
            expect(shiftedActive, `${spec.id}: Shift+Tab should land inside card`).not.toBe(
              beforeBtn,
            );
          }
        } finally {
          beforeBtn.remove();
          afterBtn.remove();
          mounted.cleanup();
        }
      }

      expect(
        focusViolations,
        `Focus / keyboard violations (${scenario.label}):\n${focusViolations.join("\n")}`,
      ).toEqual([]);
    });
  }

  it("supports roving tabindex on climate chart tabs (LTR and RTL) and Space/Enter toggle on room and cross-vent switches", async () => {
    const chartMeta = makeBrowserChartMeta();
    const chartHistory = makeSampleChartHistory();

    // 1. Climate Chart tablist in LTR and RTL: ArrowRight/ArrowLeft reverse in RTL, Home/End work.
    for (const rtl of [false, true] as const) {
      document.documentElement.dir = rtl ? "rtl" : "ltr";
      await withMountedCard<MeltemClimateChartCard>(
        {
          tag: "mv-browser-climate-chart-card",
          width: 960,
          rtl,
          config: { unit: "slave_2", default_metric: "temp", default_range: "24h" },
          hass: makeBrowserHass(async (msg) =>
            msg.type === "meltem_ventilation/climate_history_meta" ? chartMeta : chartHistory,
          ),
          waitForSelector: '[role="tab"]',
        },
        async ({ card }) => {
          const root = requireShadowRoot(card, `climate_chart tabs rtl=${rtl}`);
          const tabs = Array.from(root.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
          expect(tabs.length).toBeGreaterThanOrEqual(3);

          const activeTab = tabs.find((t) => t.getAttribute("aria-selected") === "true");
          expect(activeTab).toBeDefined();
          if (!activeTab) return;
          expect(activeTab.tabIndex).toBe(0);
          for (const tab of tabs) {
            if (tab !== activeTab) expect(tab.tabIndex).toBe(-1);
          }

          const startIdx = tabs.indexOf(activeTab);
          activeTab.focus();
          // ArrowRight advances in LTR and steps backward in RTL.
          await userEvent.keyboard("{ArrowRight}");
          await nextFrame(card);
          const expectedIdx = rtl
            ? (startIdx - 1 + tabs.length) % tabs.length
            : (startIdx + 1) % tabs.length;
          const expectedTab = tabs[expectedIdx];
          expect(root.activeElement).toBe(expectedTab);
          expect(expectedTab.getAttribute("aria-selected")).toBe("true");
          expect(expectedTab.tabIndex).toBe(0);
          expect(root.querySelector('[role="tabpanel"]')?.getAttribute("aria-labelledby")).toBe(
            expectedTab.id,
          );

          await userEvent.keyboard("{End}");
          await nextFrame(card);
          const lastTab = tabs[tabs.length - 1];
          expect(root.activeElement).toBe(lastTab);
          expect(lastTab.getAttribute("aria-selected")).toBe("true");

          await userEvent.keyboard("{Home}");
          await nextFrame(card);
          expect(root.activeElement).toBe(tabs[0]);
          expect(tabs[0].getAttribute("aria-selected")).toBe("true");
        },
      );
    }
    document.documentElement.removeAttribute("dir");

    // 2. Cross-Vent balance role="switch": toggles cleanly via keyboard Space & Enter.
    await withMountedCard<MeltemCrossVentilationCard>(
      {
        tag: "mv-browser-cross-vent-card",
        width: 960,
        config: { show_header: true },
        hass: makeBrowserHass(makeBrowserCrossVentPayload()),
        waitForSelector: '[role="switch"]',
      },
      async ({ card }) => {
        const root = requireShadowRoot(card, "cross_vent switch");
        const sw = queryRequired<HTMLButtonElement>(root, '[role="switch"]', "cross_vent");
        expect(sw.getAttribute("aria-checked")).toBe("true");
        sw.focus();
        await userEvent.keyboard(" ");
        await nextFrame(card);
        expect(sw.getAttribute("aria-checked")).toBe("false");
        await userEvent.keyboard("{Enter}");
        await nextFrame(card);
        expect(sw.getAttribute("aria-checked")).toBe("true");
      },
    );

    // 3. Room card labeled coupling chip role="switch": toggles cleanly via keyboard Space & Enter.
    await withMountedCard<MeltemRoomCard>(
      {
        tag: "mv-browser-room-card",
        width: 480,
        config: { unit: "slave_2", layout: "full", show_header: true },
        hass: makeBrowserHass(
          makeBrowserRoomPayload({
            airflow_linked: true,
            frost_protection_active: false,
            write_status: null,
          }),
        ),
        waitForSelector: 'button.mv-coupling-bracket[role="switch"]',
      },
      async ({ card }) => {
        const root = requireShadowRoot(card, "room link switch");
        const sw = queryRequired<HTMLButtonElement>(
          root,
          'button.mv-coupling-bracket[role="switch"]',
          "room",
        );
        expect(sw.getAttribute("aria-checked")).toBe("true");
        expect(computeAccessibleName(sw)).not.toBe("");
        sw.focus();
        await userEvent.keyboard(" ");
        await nextFrame(card);
        expect(sw.getAttribute("aria-checked")).toBe("false");
        await userEvent.keyboard("{Enter}");
        await nextFrame(card);
        expect(sw.getAttribute("aria-checked")).toBe("true");
      },
    );
  });

  it("dismisses dropdown menus, tooltips, inline confirm bars, custom panels, save drawers, and chart scrubs with Escape", async () => {
    // 1. House card: Preset dropdown menu, Cross-Vent favorites menu, All-Off confirm bar, and 2-slider Custom panel dismiss on Escape and restore focus.
    window.localStorage.setItem(
      houseCrossVentFavoritesStorageKey("e1_escape"),
      JSON.stringify([
        {
          id: "fav-escape",
          name: "Nachtkühlung",
          supply_units: ["slave_2", "slave_3"],
          extract_units: ["slave_4"],
          airflow: 50,
          balance_airflow: true,
        },
      ]),
    );
    await withMountedCard<MeltemHouseControlCard>(
      {
        tag: "mv-browser-house-card",
        width: 960,
        config: { show_header: true, cross_ventilation_path: "cross-ventilation" },
        hass: makeBrowserHass(makeBrowserHousePayload({ entry_id: "e1_escape" })),
        waitForSelector: ".mv-preset-off",
      },
      async ({ card }) => {
        const root = requireShadowRoot(card, "house escape");

        const presetBtn = queryRequired<HTMLButtonElement>(
          root,
          '.mv-preset-menu-trigger[aria-haspopup="menu"]',
          "house preset menu",
        );
        presetBtn.click();
        await nextFrame(card);
        expect(root.querySelector('.mv-menu-panel[role="menu"]')).not.toBeNull();
        expect(presetBtn.getAttribute("aria-expanded")).toBe("true");
        await userEvent.keyboard("{Escape}");
        await nextFrame(card);
        expect(root.querySelector('.mv-menu-panel[role="menu"]')).toBeNull();
        expect(presetBtn.getAttribute("aria-expanded")).toBe("false");
        expect(root.activeElement).toBe(presetBtn);

        const cvBtn = queryRequired<HTMLButtonElement>(
          root,
          '.mv-preset-cv[aria-haspopup="menu"]',
          "house cv menu",
        );
        cvBtn.click();
        await nextFrame(card);
        expect(root.querySelector('.mv-house-fav-menu[role="menu"]')).not.toBeNull();
        expect(cvBtn.getAttribute("aria-expanded")).toBe("true");
        await userEvent.keyboard("{Escape}");
        await nextFrame(card);
        expect(root.querySelector('.mv-house-fav-menu[role="menu"]')).toBeNull();
        expect(cvBtn.getAttribute("aria-expanded")).toBe("false");
        expect(root.activeElement).toBe(cvBtn);

        const offBtn = queryRequired<HTMLButtonElement>(root, ".mv-preset-off", "house");
        offBtn.click();
        await nextFrame(card);
        expect(root.querySelector(".mv-confirm-bar")).not.toBeNull();
        expect(offBtn.getAttribute("aria-expanded")).toBe("true");

        await userEvent.keyboard("{Escape}");
        await nextFrame(card);
        expect(root.querySelector(".mv-confirm-bar")).toBeNull();
        expect(offBtn.getAttribute("aria-expanded")).toBe("false");
        expect(root.activeElement).toBe(offBtn);

        const customBtn = queryRequired<HTMLButtonElement>(root, ".mv-preset-custom", "house");
        customBtn.click();
        await nextFrame(card);
        const customPanel = queryRequired<HTMLElement>(root, ".mv-custom-panel", "house");
        expect(customPanel.querySelectorAll("mv-airflow-slider").length).toBe(2);
        expect(customBtn.getAttribute("aria-expanded")).toBe("true");

        await userEvent.keyboard("{Escape}");
        await nextFrame(card);
        expect(root.querySelector(".mv-custom-panel")).toBeNull();
        expect(customBtn.getAttribute("aria-expanded")).toBe("false");
        expect(root.activeElement).toBe(customBtn);
      },
    );

    // 2. Cross-Vent card: Save-favorite bar dismisses on Escape.
    await withMountedCard<MeltemCrossVentilationCard>(
      {
        tag: "mv-browser-cross-vent-card",
        width: 960,
        config: { show_header: true },
        hass: makeBrowserHass(makeBrowserCrossVentPayload()),
        waitForSelector: ".mv-cv-save-trigger",
      },
      async ({ card }) => {
        const root = requireShadowRoot(card, "cross_vent escape");
        const saveTrigger = queryRequired<HTMLButtonElement>(
          root,
          ".mv-cv-save-trigger",
          "cross_vent",
        );
        saveTrigger.click();
        await nextFrame(card);
        expect(root.querySelector("#mv-cv-save-bar")).not.toBeNull();
        expect(saveTrigger.getAttribute("aria-expanded")).toBe("true");

        await userEvent.keyboard("{Escape}");
        await nextFrame(card);
        expect(root.querySelector("#mv-cv-save-bar")).toBeNull();
        expect(saveTrigger.getAttribute("aria-expanded")).toBe("false");
      },
    );

    // 3. System Health card: Counter reset inline confirm bar dismisses on Escape and restores focus.
    await withMountedCard<MeltemSystemHealthCard>(
      {
        tag: "mv-browser-system-health-card",
        width: 960,
        config: { show_header: true, default_expand_diagnostics: true },
        hass: makeBrowserHass(makeBrowserHealthPayload()),
        waitForSelector: ".sh-reset-trigger",
      },
      async ({ card }) => {
        const root = requireShadowRoot(card, "system_health escape");
        const resetBtn = queryRequired<HTMLButtonElement>(
          root,
          ".sh-reset-trigger",
          "system_health",
        );
        resetBtn.click();
        await nextFrame(card);
        expect(root.querySelector("#sh-reset-confirm-bar")).not.toBeNull();

        await userEvent.keyboard("{Escape}");
        await nextFrame(card);
        expect(root.querySelector("#sh-reset-confirm-bar")).toBeNull();
        expect(root.activeElement?.matches(".sh-reset-trigger")).toBe(true);
      },
    );

    // 4. Room card: header mode dropdown, embedded <mv-tooltip>, and embedded <mv-airflow-slider> keyboard draft dismiss on Escape.
    await withMountedCard<MeltemRoomCard>(
      {
        tag: "mv-browser-room-card",
        width: 480,
        config: { unit: "slave_2", layout: "full", show_header: true },
        hass: makeBrowserHass(
          makeBrowserRoomPayload({
            write_status: "mismatch",
            write_status_detail: "Readback differed from target.",
          }),
        ),
        waitForSelector: "mv-tooltip",
      },
      async ({ card }) => {
        const root = requireShadowRoot(card, "room tooltip escape");

        // Header mode dropdown opens on ArrowDown/click and dismisses on Escape restoring focus.
        const modeTrigger = queryRequired<HTMLButtonElement>(
          root,
          '.mv-mode-trigger[aria-haspopup="menu"]',
          "room mode trigger",
        );
        modeTrigger.focus();
        await userEvent.keyboard("{ArrowDown}");
        await nextFrame(card);
        expect(modeTrigger.getAttribute("aria-expanded")).toBe("true");
        expect(root.querySelector('.mv-mode-menu[role="menu"]')).not.toBeNull();
        await userEvent.keyboard("{Escape}");
        await nextFrame(card);
        expect(modeTrigger.getAttribute("aria-expanded")).toBe("false");
        expect(root.querySelector('.mv-mode-menu[role="menu"]')).toBeNull();
        expect(root.activeElement).toBe(modeTrigger);

        const tip = queryRequired<MeltemTooltip>(root, "mv-tooltip", "room tooltip");
        await tip.updateComplete;
        const tipBtn = queryRequired<HTMLButtonElement>(
          requireShadowRoot(tip, "room mv-tooltip"),
          "button.mv-tip-btn",
          "room tooltip trigger",
        );
        tipBtn.click();
        await nextFrame(tip);
        expect(tipBtn.getAttribute("aria-expanded")).toBe("true");

        await userEvent.keyboard("{Escape}");
        await nextFrame(tip);
        expect(tipBtn.getAttribute("aria-expanded")).toBe("false");

        // Embedded airflow slider updates aria-valuetext on ArrowRight and cancels on Escape.
        const slider = queryRequired<MeltemAirflowSlider>(root, "mv-airflow-slider", "room slider");
        const sliderRoot = requireShadowRoot(slider, "room mv-airflow-slider");
        const rangeInput = queryRequired<HTMLInputElement>(
          sliderRoot,
          "input.mv-range-input",
          "room slider input",
        );
        const beforeValueText = rangeInput.getAttribute("aria-valuetext");
        rangeInput.focus();
        await userEvent.keyboard("{ArrowRight}");
        await nextFrame(slider);
        expect(rangeInput.getAttribute("aria-valuetext")).not.toBe(beforeValueText);
        expect(sliderRoot.querySelector(".mv-drag-bubble")).not.toBeNull();

        await userEvent.keyboard("{Escape}");
        await nextFrame(slider);
        expect(sliderRoot.querySelector(".mv-drag-bubble")).toBeNull();
        expect(rangeInput.getAttribute("aria-valuetext")).toBe(beforeValueText);
      },
    );

    // 5. Climate Chart: keyboard scrub crosshair tooltip dismisses on Escape.
    const chartMeta = makeBrowserChartMeta();
    const chartHistory = makeSampleChartHistory();
    await withMountedCard<MeltemClimateChartCard>(
      {
        tag: "mv-browser-climate-chart-card",
        width: 960,
        config: { unit: "slave_2", default_metric: "temp", default_range: "24h" },
        hass: makeBrowserHass(async (msg) =>
          msg.type === "meltem_ventilation/climate_history_meta" ? chartMeta : chartHistory,
        ),
        waitForSelector: ".mc-plot-wrap",
      },
      async ({ card }) => {
        const root = requireShadowRoot(card, "climate_chart escape");
        const plotWrap = queryRequired<HTMLElement>(root, ".mc-plot-wrap", "climate_chart");
        plotWrap.focus();
        await userEvent.keyboard("{ArrowRight}");
        await nextFrame(card);
        expect(root.querySelector(".mc-tooltip")).not.toBeNull();

        await userEvent.keyboard("{Escape}");
        await nextFrame(card);
        expect(root.querySelector(".mc-tooltip")).toBeNull();
      },
    );

    // 6. Unit Settings: typing in a number input and pressing Escape reverts draft text cleanly.
    await withMountedCard<MeltemUnitSettingsCard>(
      {
        tag: "mv-browser-unit-settings-card",
        width: 960,
        config: { unit: "slave_2", show_header: true, default_expand_curves: true },
        hass: makeBrowserHass(makeBrowserUnitSettingsPayload()),
        waitForSelector: "input.us-num-input",
      },
      async ({ card }) => {
        const root = requireShadowRoot(card, "unit_settings escape");
        const numInput = queryRequired<HTMLInputElement>(
          root,
          "input.us-num-input",
          "unit_settings",
        );
        const initialValue = numInput.value;
        numInput.focus();
        numInput.value = "999";
        numInput.dispatchEvent(new Event("input", { bubbles: true }));
        await nextFrame(card);
        await userEvent.keyboard("{Escape}");
        await nextFrame(card);
        expect(numInput.value).toBe(initialValue);
      },
    );
  });
});

// ---------------------------------------------------------------------------
