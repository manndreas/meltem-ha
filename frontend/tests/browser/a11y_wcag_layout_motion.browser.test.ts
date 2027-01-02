/**
 * WCAG 2.2 AA browser accessibility suite: raw DOM touch target sizes (>= 24×24px,
 * SC 2.5.8), reduced motion across CSS & WAAPI animations (2.3.3), and RTL &
 * 320px/360px reflow with zero horizontal overflow (1.4.10) in real Chromium.
 */

import { describe, expect, it, vi } from "vitest";
import { commands, page } from "vitest/browser";

import type { MeltemCrossVentilationCard } from "../../src/cards/cross_vent/cross-vent-card.ts";
import type { MeltemDeviceConfigHubCard } from "../../src/cards/device_config_hub/device-config-hub-card.ts";
import type { MeltemHouseControlCard } from "../../src/cards/house/house-card.ts";
import { CARD_METAS } from "../../src/cards/meta.ts";
import type { MeltemRoomCard } from "../../src/cards/room/room-card.ts";
import type { MeltemScheduleCard } from "../../src/cards/schedule/schedule-card.ts";
import type { MeltemUnitSettingsCard } from "../../src/cards/unit_settings/unit-settings-card.ts";
import type { MeltemAirflowSlider } from "../../src/components/airflow_slider.ts";
import type { MeltemTooltip } from "../../src/components/tooltip.ts";
import type { RoomOverviewPayload } from "../../src/generated/ws_types.ts";
import { makeSubHass } from "../helpers/hass.ts";
import {
  describeAnimation,
  describeElement,
  getRunningSubtreeAnimations,
  INTERACTIVE_SELECTOR,
  isControlDisabled,
  isElementVisible,
  isRunningAnimation,
  measureRawTargetBox,
  nextFrame,
  queryRequired,
  settleNestedLitComponents,
  TARGET_TOLERANCE_PX,
  WCAG_MIN_TARGET_PX,
  walkComposedElements,
  withMountedCard,
} from "./a11y_wcag_helpers.ts";
import {
  assertCoversAllRegisteredCards,
  buildAllCardSpecs,
  buildSecondaryVariantSpecs,
} from "./a11y_wcag_specs.ts";
import {
  assertNoOverflow,
  makeBrowserCrossVentPayload,
  makeBrowserDeviceConfigHubPayload,
  makeBrowserHass,
  makeBrowserHousePayload,
  makeBrowserRoomPayload,
  makeBrowserUnitSchedulePayload,
  makeBrowserUnitSettingsPayload,
  requireShadowRoot,
  setupBrowserSuite,
} from "./browser_helpers.ts";

setupBrowserSuite();

// 3. Touch Target Size (WCAG 2.2 SC 2.5.8)
// ---------------------------------------------------------------------------

describe("WCAG 2.2 AA — Raw DOM Touch Target Size >= 24×24 CSS px (SC 2.5.8)", () => {
  for (const width of [360, 1280] as const) {
    it(`enforces raw DOM >= 24×24px interactive targets (including mv-tooltip and us-num-input) across all ${CARD_METAS.length} cards and secondary states at ${width}px`, async () => {
      const primarySpecs = buildAllCardSpecs();
      assertCoversAllRegisteredCards(primarySpecs);
      const specs = [...primarySpecs, ...buildSecondaryVariantSpecs()];
      const violations: string[] = [];
      let measuredTooltipButtons = 0;
      let measuredUnitSettingsInputs = 0;

      for (const spec of specs) {
        await withMountedCard(
          {
            tag: spec.tag,
            width,
            height: 1600,
            hostWidth: width === 360 ? 344 : 1080,
            config: spec.config,
            hass: spec.makeHass(),
            waitForSelector: spec.waitForSelector,
          },
          async ({ card }) => {
            if (spec.afterMount) {
              await spec.afterMount(card);
            }
            const root = requireShadowRoot(card, `${spec.id}@${width}`);
            await settleNestedLitComponents(root);

            // On narrow climate chart, pin a touch scrub tap so `.mc-scrub-dismiss` is also measured.
            if (spec.id === "climate_chart" && width === 360) {
              const plotWrap = queryRequired<HTMLElement>(root, ".mc-plot-wrap", "chart@360");
              const rect = plotWrap.getBoundingClientRect();
              const tapX = rect.left + rect.width * 0.5;
              const tapY = rect.top + rect.height * 0.5;
              plotWrap.dispatchEvent(
                new PointerEvent("pointerdown", {
                  bubbles: true,
                  button: 0,
                  pointerType: "touch",
                  pointerId: 1,
                  clientX: tapX,
                  clientY: tapY,
                }),
              );
              plotWrap.dispatchEvent(
                new PointerEvent("pointerup", {
                  bubbles: true,
                  button: 0,
                  pointerType: "touch",
                  pointerId: 1,
                  clientX: tapX,
                  clientY: tapY,
                }),
              );
              await vi.waitFor(
                () => {
                  expect(root.querySelector(".mc-scrub-dismiss")).not.toBeNull();
                },
                { interval: 10 },
              );
            }

            const controls = walkComposedElements(root).filter(
              (el) =>
                el.matches(INTERACTIVE_SELECTOR) && isElementVisible(el) && !isControlDisabled(el),
            );
            expect(
              controls.length,
              `${spec.id}@${width}: expected visible enabled controls`,
            ).toBeGreaterThan(0);

            for (const el of controls) {
              if (el.matches("button.mv-tip-btn")) {
                measuredTooltipButtons += 1;
              }
              if (el.matches("input.us-num-input")) {
                measuredUnitSettingsInputs += 1;
              }
              const box = measureRawTargetBox(el);
              if (
                box.width < WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX ||
                box.height < WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX
              ) {
                violations.push(
                  `${spec.id}@${width} -> ${describeElement(el)}: raw ${box.width.toFixed(1)}×${box.height.toFixed(1)}px < ${WCAG_MIN_TARGET_PX}×${WCAG_MIN_TARGET_PX}px`,
                );
              }
            }
          },
        );
      }

      expect(
        measuredTooltipButtons,
        `expected visible <mv-tooltip> .mv-tip-btn targets audited at ${width}px`,
      ).toBeGreaterThan(0);
      expect(
        measuredUnitSettingsInputs,
        `expected visible input.us-num-input targets audited at ${width}px`,
      ).toBeGreaterThan(0);
      expect(
        violations,
        `WCAG 2.5.8 raw DOM touch target violations at ${width}px:\n${violations.join("\n")}`,
      ).toEqual([]);
    });
  }
});

// ---------------------------------------------------------------------------
// 4. Reduced Motion (WCAG 2.3.3)
// ---------------------------------------------------------------------------

describe("WCAG 2.2 AA — Reduced Motion (2.3.3)", () => {
  it("cancels and blocks all CSS and WAAPI animations across animated cards, SVGs, drawers, pending chips, and sliders under prefers-reduced-motion: reduce", async () => {
    const runningAnimations: string[] = [];
    const assertNoRunningAnimationsInRoot = (label: string, root: ShadowRoot): void => {
      for (const anim of getRunningSubtreeAnimations(root)) {
        runningAnimations.push(describeAnimation(label, anim));
      }
      for (const el of walkComposedElements(root)) {
        const style = getComputedStyle(el);
        if (isRunningAnimation(style)) {
          runningAnimations.push(
            `${label} -> ${describeElement(el)}: CSS animationName=${style.animationName}, duration=${style.animationDuration}, playState=${style.animationPlayState}`,
          );
        }
      }
    };

    try {
      // 4.0 Live matchMedia toggle: verify WAAPI animations run under no-preference and cancel immediately under reduce.
      await commands.setReducedMotion("no-preference");
      expect(window.matchMedia("(prefers-reduced-motion: reduce)").matches).toBe(false);

      await withMountedCard<MeltemRoomCard>(
        {
          tag: "mv-browser-room-card",
          width: 480,
          height: 1200,
          config: { unit: "slave_2", layout: "full", show_header: true },
          hass: makeBrowserHass(
            makeBrowserRoomPayload({
              supply_level: 60,
              extract_level: 60,
              supply_measured: 60,
              extract_measured: 60,
              max_airflow: 100,
              write_status: null,
              alerts: [],
            }),
          ),
          waitForSelector: ".mv-fan-rotor",
        },
        async ({ card }) => {
          const root = requireShadowRoot(card, "room live reduced-motion toggle");
          await nextFrame(card);
          const rotor = queryRequired<HTMLElement>(root, ".mv-fan-rotor", "room fan rotor");
          expect(Number(rotor.getAttribute("data-mv-rate"))).toBeGreaterThan(0);
          expect(
            getRunningSubtreeAnimations(root).length,
            "room: expected active WAAPI fan animation under no-preference",
          ).toBeGreaterThan(0);

          await commands.setReducedMotion("reduce");
          await nextFrame(card);
          expect(rotor.getAttribute("data-mv-rate")).toBe("0");
          assertNoRunningAnimationsInRoot("room(live-toggle->reduce)", root);
        },
      );

      await commands.setReducedMotion("no-preference");
      await withMountedCard<MeltemHouseControlCard>(
        {
          tag: "mv-browser-house-card",
          width: 960,
          height: 1200,
          config: { show_header: true },
          hass: makeBrowserHass(makeBrowserHousePayload()),
          waitForSelector: ".mv-hf-flow-line",
        },
        async ({ card }) => {
          const root = requireShadowRoot(card, "house live reduced-motion toggle");
          await nextFrame(card);
          expect(
            getRunningSubtreeAnimations(root).length,
            "house: expected active WAAPI flow animations under no-preference",
          ).toBeGreaterThan(0);

          await commands.setReducedMotion("reduce");
          await nextFrame(card);
          assertNoRunningAnimationsInRoot("house(live-toggle->reduce)", root);
        },
      );

      await commands.setReducedMotion("reduce");
      expect(window.matchMedia("(prefers-reduced-motion: reduce)").matches).toBe(true);

      // 4a. Room card: fan rotor, pending write chip, pending slider fill, and confirmed chip.
      const { hass: roomSubHass, push: pushRoom } = makeSubHass(
        makeBrowserRoomPayload({
          supply_measured: 40,
          extract_measured: 40,
          max_airflow: 100,
          level_source: "pending",
          write_status: "pending",
          write_status_at: "2026-12-22T20:00:01Z",
          alerts: [],
        }),
        { callService: async () => ({}) },
      );
      await withMountedCard<MeltemRoomCard>(
        {
          tag: "mv-browser-room-card",
          width: 480,
          height: 1200,
          config: { unit: "slave_2", layout: "full", show_header: true },
          hass: roomSubHass,
          waitForSelector: ".mv-fan-rotor",
        },
        async ({ card }) => {
          const root = requireShadowRoot(card, "room reduced motion");
          const rotor = queryRequired<HTMLElement>(root, ".mv-fan-rotor", "room fan rotor");
          expect(rotor.getAttribute("data-mv-rate")).toBe("0");
          assertNoRunningAnimationsInRoot("room(pending+fan)", root);

          const intensiveBtn = queryRequired<HTMLButtonElement>(
            root,
            ".mv-controls-row .mv-intensive-btn",
            "room intensive",
          );
          intensiveBtn.click();
          await vi.waitFor(() => {
            expect(intensiveBtn.disabled).toBe(false);
          });
          pushRoom(
            makeBrowserRoomPayload({
              supply_measured: 40,
              extract_measured: 40,
              max_airflow: 100,
              write_status: "confirmed",
              write_status_at: "2026-12-22T20:00:02Z",
              alerts: [],
            }),
          );
          await nextFrame(card);
          assertNoRunningAnimationsInRoot("room(confirmed)", root);
        },
      );

      // 4b. House card: architectural flow SVG, Preset menu, inline confirm bar, custom panel, pending write chip.
      await withMountedCard<MeltemHouseControlCard>(
        {
          tag: "mv-browser-house-card",
          width: 960,
          height: 1200,
          config: { show_header: true },
          hass: makeBrowserHass(
            makeBrowserHousePayload({
              units: makeBrowserHousePayload().units.map((u, idx) =>
                idx === 0 ? { ...u, write_status: "pending" as const } : u,
              ),
            }),
          ),
          waitForSelector: ".mv-hf-flow-line",
        },
        async ({ card }) => {
          const root = requireShadowRoot(card, "house reduced motion");
          assertNoRunningAnimationsInRoot("house(flow+pending)", root);

          queryRequired<HTMLButtonElement>(
            root,
            '.mv-preset-menu-trigger[aria-haspopup="menu"]',
            "house",
          ).click();
          await nextFrame(card);
          assertNoRunningAnimationsInRoot("house(preset-menu)", root);

          queryRequired<HTMLButtonElement>(root, ".mv-preset-off", "house").click();
          await nextFrame(card);
          assertNoRunningAnimationsInRoot("house(confirm-bar)", root);

          queryRequired<HTMLButtonElement>(root, ".mv-preset-custom", "house").click();
          await nextFrame(card);
          assertNoRunningAnimationsInRoot("house(custom-panel)", root);
        },
      );

      // 4c. Cross-vent card: architectural flow SVG + pending banner pulse.
      await withMountedCard<MeltemCrossVentilationCard>(
        {
          tag: "mv-browser-cross-vent-card",
          width: 960,
          height: 1200,
          config: { show_header: true },
          hass: makeBrowserHass(
            makeBrowserCrossVentPayload({
              units: makeBrowserCrossVentPayload().units.map((u, idx) =>
                idx === 0 ? { ...u, write_status: "pending" as const } : u,
              ),
            }),
          ),
          waitForSelector: ".mv-hf-flow-line",
        },
        ({ card }) => {
          assertNoRunningAnimationsInRoot(
            "cross_vent(flow+pending)",
            requireShadowRoot(card, "cross_vent reduced motion"),
          );
        },
      );

      // 4d. HRV card: 4-airstream flow SVG.
      await withMountedCard(
        {
          tag: "mv-browser-hrv-card",
          width: 760,
          height: 1200,
          config: { unit: "slave_2", show_header: true },
          hass: makeBrowserHass(makeBrowserRoomPayload()),
          waitForSelector: ".mv-hrv-stream-flow",
        },
        ({ card }) => {
          assertNoRunningAnimationsInRoot(
            "hrv(stream-flow)",
            requireShadowRoot(card, "hrv reduced motion"),
          );
        },
      );

      // 4e. Unit settings: disclosure body reveal animation.
      await withMountedCard<MeltemUnitSettingsCard>(
        {
          tag: "mv-browser-unit-settings-card",
          width: 760,
          height: 1200,
          config: { unit: "slave_2", show_header: true, default_expand_curves: false },
          hass: makeBrowserHass(makeBrowserUnitSettingsPayload()),
          waitForSelector: ".us-disclosure-btn",
        },
        async ({ card }) => {
          const root = requireShadowRoot(card, "unit_settings reduced motion");
          queryRequired<HTMLButtonElement>(root, ".us-disclosure-btn", "unit_settings").click();
          await nextFrame(card);
          assertNoRunningAnimationsInRoot("unit_settings(disclosure-open)", root);
        },
      );

      // 4f. Loading skeleton shimmer.
      await withMountedCard<MeltemRoomCard>(
        {
          tag: "mv-browser-room-card",
          width: 360,
          height: 800,
          config: { unit: "slave_2", show_header: true },
          hass: makeBrowserHass(() => new Promise<RoomOverviewPayload>(() => {})),
          waitForSelector: ".mv-skel-box",
        },
        ({ card }) => {
          assertNoRunningAnimationsInRoot(
            "skeleton(loading)",
            requireShadowRoot(card, "skeleton reduced motion"),
          );
        },
      );

      // 4g. Schedule & Device Config Hub cards under reduced motion.
      await withMountedCard<MeltemScheduleCard>(
        {
          tag: "mv-browser-schedule-card",
          width: 640,
          height: 1200,
          config: { unit: "slave_2", show_header: true },
          hass: makeBrowserHass(makeBrowserUnitSchedulePayload()),
          waitForSelector: ".sc-add-btn",
        },
        async ({ card }) => {
          const root = requireShadowRoot(card, "schedule reduced motion");
          queryRequired<HTMLButtonElement>(root, ".sc-add-btn", "schedule").click();
          await nextFrame(card);
          assertNoRunningAnimationsInRoot("schedule(form-open)", root);
        },
      );

      await withMountedCard<MeltemDeviceConfigHubCard>(
        {
          tag: "mv-browser-device-config-hub-card",
          width: 720,
          height: 1200,
          config: { show_header: true },
          hass: makeBrowserHass(makeBrowserDeviceConfigHubPayload()),
          waitForSelector: ".dc-align-toggle",
        },
        async ({ card }) => {
          const root = requireShadowRoot(card, "device_config_hub reduced motion");
          queryRequired<HTMLButtonElement>(root, ".dc-align-toggle", "device_config_hub").click();
          await nextFrame(card);
          assertNoRunningAnimationsInRoot("device_config_hub(align-open)", root);
        },
      );

      // 4h. Standalone pending <mv-airflow-slider>.
      const slider = document.createElement("mv-airflow-slider") as MeltemAirflowSlider;
      slider.value = 50;
      slider.measured = 70;
      slider.pending = true;
      document.body.appendChild(slider);
      await nextFrame(slider);
      assertNoRunningAnimationsInRoot(
        "mv-airflow-slider(pending)",
        requireShadowRoot(slider, "slider reduced motion"),
      );
      slider.remove();

      expect(
        runningAnimations,
        `Active CSS/WAAPI animations found under prefers-reduced-motion: reduce:\n${runningAnimations.join("\n")}`,
      ).toEqual([]);
    } finally {
      await commands.setReducedMotion("no-preference");
    }
  });
});

// ---------------------------------------------------------------------------
// 5. RTL & 320px / 360px Reflow (WCAG 1.4.10)
// ---------------------------------------------------------------------------

describe("WCAG 2.2 AA — RTL & 320px / 360px Reflow (1.4.10)", () => {
  for (const width of [320, 360] as const) {
    it(`renders all ${CARD_METAS.length} cards, secondary states, and shared components under dir=rtl at ${width}px with zero horizontal overflow`, async () => {
      const primarySpecs = buildAllCardSpecs();
      assertCoversAllRegisteredCards(primarySpecs);
      const specs = [...primarySpecs, ...buildSecondaryVariantSpecs()];
      const hostWidth = width - 16;
      document.documentElement.dir = "rtl";

      for (const spec of specs) {
        await withMountedCard(
          {
            tag: spec.tag,
            width,
            height: 1600,
            hostWidth,
            rtl: true,
            config: spec.config,
            hass: spec.makeHass(),
            waitForSelector: spec.waitForSelector,
          },
          async ({ card, haCard, wrap }) => {
            if (spec.afterMount) {
              await spec.afterMount(card);
            }
            await settleNestedLitComponents(requireShadowRoot(card, `${spec.id} RTL@${width}`));

            expect(getComputedStyle(haCard).direction, `${spec.id} RTL direction`).toBe("rtl");
            assertNoOverflow(haCard, `${spec.id} ha-card RTL@${width}`);
            assertNoOverflow(wrap, `${spec.id} wrap RTL@${width}`);
            assertNoOverflow(document.documentElement, `${spec.id} documentElement RTL@${width}`);
          },
        );
      }

      // Shared components standalone under dir="rtl" at 320px/360px.
      await page.viewport(width, 720);
      const wrap = document.createElement("div");
      wrap.dir = "rtl";
      wrap.style.cssText = `width: ${hostWidth}px; margin: 8px; box-sizing: border-box;`;
      const slider = document.createElement("mv-airflow-slider") as MeltemAirflowSlider;
      slider.value = 50;
      slider.measured = 75;
      slider.softMax = 80;
      slider.showTicks = true;
      slider.label = "Airflow";
      const tip = document.createElement("mv-tooltip") as MeltemTooltip;
      tip.label = "Info";
      tip.text = `Tooltip reflow check under RTL at ${width}px width.`;
      wrap.append(slider, tip);
      document.body.appendChild(wrap);
      await nextFrame(slider, tip);
      assertNoOverflow(wrap, `shared components RTL@${width}`);
      assertNoOverflow(document.documentElement, `shared components documentElement RTL@${width}`);
      wrap.remove();
    });
  }
});
