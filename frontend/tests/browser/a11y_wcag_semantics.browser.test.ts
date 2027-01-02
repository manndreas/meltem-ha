/**
 * WCAG 2.2 AA browser accessibility suite: accessible names, heading landmarks,
 * Label in Name (2.5.3), ARIA state/relationship & error/empty chrome semantics
 * (4.1.2, 1.3.1, 2.5.3) in real Chromium.
 */

import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";

import type { MeltemFilterMaintenanceCard } from "../../src/cards/filters/filter-maintenance-card.ts";
import type { MeltemHouseControlCard } from "../../src/cards/house/house-card.ts";
import { CARD_METAS } from "../../src/cards/meta.ts";
import type { MeltemRoomCard } from "../../src/cards/room/room-card.ts";
import { MeltemAirflowSlider } from "../../src/components/airflow_slider.ts";
import { MeltemTooltip } from "../../src/components/tooltip.ts";
import { makeVentilationConcept } from "../helpers/fixtures.ts";
import {
  collectShadowRoots,
  computeAccessibleName,
  describeElement,
  extractVisibleLabelText,
  hasAlphanumericLabel,
  INTERACTIVE_SELECTOR,
  isAriaHiddenInTree,
  isControlDisabled,
  isElementVisible,
  isRenderedNotHidden,
  measureRawTargetBox,
  nextFrame,
  normalizeLabelText,
  queryRequired,
  settleNestedLitComponents,
  TARGET_TOLERANCE_PX,
  VALID_ARIA_BOOLEAN,
  VALID_ARIA_INVALID,
  VALID_ARIA_LIVE,
  VALID_ARIA_TRISTATE,
  WCAG_MIN_TARGET_PX,
  walkComposedElements,
  withMountedCard,
} from "./a11y_wcag_helpers.ts";
import {
  assertCoversAllRegisteredCards,
  buildAllCardSpecs,
  buildSecondaryVariantSpecs,
  makeExpandedFilterMaintenancePayload,
} from "./a11y_wcag_specs.ts";
import {
  assertNoOverflow,
  makeBrowserHass,
  makeBrowserHousePayload,
  makeBrowserRoomPayload,
  requireShadowRoot,
  setupBrowserSuite,
} from "./browser_helpers.ts";

setupBrowserSuite();

// 1. Accessible Names & ARIA Semantics (WCAG 4.1.2 / 1.3.1 / 2.5.3)
// ---------------------------------------------------------------------------

describe("WCAG 2.2 AA — Accessible Names, Headings, Label in Name & ARIA Semantics (4.1.2 / 1.3.1 / 2.5.3)", () => {
  it(`enforces h2 landmarks, non-empty accessible names, Label in Name, and valid ARIA across all ${CARD_METAS.length} cards and secondary states`, async () => {
    const primarySpecs = buildAllCardSpecs();
    assertCoversAllRegisteredCards(primarySpecs);
    const primaryIds = new Set(primarySpecs.map((s) => s.id));
    const specs = [...primarySpecs, ...buildSecondaryVariantSpecs()];
    const violations: string[] = [];

    for (const spec of specs) {
      await withMountedCard(
        {
          tag: spec.tag,
          width: 1280,
          hostWidth: 960,
          config: spec.config,
          hass: spec.makeHass(),
          waitForSelector: spec.waitForSelector,
        },
        async ({ card }) => {
          if (spec.afterMount) {
            await spec.afterMount(card);
          }
          const root = requireShadowRoot(card, spec.id);
          await settleNestedLitComponents(root);

          // 1a. No duplicate IDs within any individual ShadowRoot (guarantees unambiguous IDREFs).
          for (const sr of collectShadowRoots(root)) {
            const seenIds = new Set<string>();
            for (const node of Array.from(sr.querySelectorAll("[id]"))) {
              const id = node.id.trim();
              if (!id) continue;
              if (seenIds.has(id)) {
                violations.push(
                  `${spec.id} -> duplicate id="#${id}" in ${describeElement(sr.host)}`,
                );
              }
              seenIds.add(id);
            }
          }

          // 1b. Strict semantic <h2> heading landmark check for all registered primary cards.
          if (primaryIds.has(spec.id)) {
            const heading = root.querySelector("h2");
            if (!heading || !isElementVisible(heading) || !computeAccessibleName(heading)) {
              violations.push(
                `${spec.id}: card header must render a visible non-empty semantic <h2> heading landmark`,
              );
            }
          }

          const allElements = walkComposedElements(root);
          let interactiveCount = 0;

          for (const el of allElements) {
            const localRoot = el.getRootNode();
            const desc = `${spec.id} -> ${describeElement(el)}`;

            // 1c. Validate ARIA state attributes on all elements.
            const ariaExpanded = el.getAttribute("aria-expanded");
            if (ariaExpanded !== null && !VALID_ARIA_BOOLEAN.has(ariaExpanded)) {
              violations.push(`${desc}: invalid aria-expanded="${ariaExpanded}"`);
            }
            const ariaPressed = el.getAttribute("aria-pressed");
            if (ariaPressed !== null && !VALID_ARIA_TRISTATE.has(ariaPressed)) {
              violations.push(`${desc}: invalid aria-pressed="${ariaPressed}"`);
            }
            const ariaChecked = el.getAttribute("aria-checked");
            if (ariaChecked !== null && !VALID_ARIA_TRISTATE.has(ariaChecked)) {
              violations.push(`${desc}: invalid aria-checked="${ariaChecked}"`);
            }
            const ariaSelected = el.getAttribute("aria-selected");
            if (ariaSelected !== null && !VALID_ARIA_BOOLEAN.has(ariaSelected)) {
              violations.push(`${desc}: invalid aria-selected="${ariaSelected}"`);
            }
            const ariaInvalid = el.getAttribute("aria-invalid");
            if (ariaInvalid !== null && !VALID_ARIA_INVALID.has(ariaInvalid)) {
              violations.push(`${desc}: invalid aria-invalid="${ariaInvalid}"`);
            }
            const ariaBusy = el.getAttribute("aria-busy");
            if (ariaBusy !== null && !VALID_ARIA_BOOLEAN.has(ariaBusy)) {
              violations.push(`${desc}: invalid aria-busy="${ariaBusy}"`);
            }
            const ariaLive = el.getAttribute("aria-live");
            if (ariaLive !== null && !VALID_ARIA_LIVE.has(ariaLive)) {
              violations.push(`${desc}: invalid aria-live="${ariaLive}"`);
            }

            // 1d. Verify ARIA IDREF relationships resolve within the local ShadowRoot/Document.
            if (localRoot instanceof ShadowRoot || localRoot instanceof Document) {
              for (const refAttr of [
                "aria-controls",
                "aria-labelledby",
                "aria-describedby",
              ] as const) {
                const raw = el.getAttribute(refAttr)?.trim();
                if (!raw) continue;
                for (const id of raw.split(/\s+/)) {
                  if (!localRoot.getElementById(id)) {
                    violations.push(`${desc}: dangling ${refAttr}="#${id}"`);
                  }
                }
              }
            }

            // 1e. Named ARIA landmarks/widgets (region, table, progressbar, tablist, menu) expose labels & required attrs.
            const role = el.getAttribute("role");
            if (
              (role === "region" ||
                role === "table" ||
                role === "progressbar" ||
                role === "tablist" ||
                role === "menu") &&
              isElementVisible(el)
            ) {
              if (!computeAccessibleName(el)) {
                violations.push(`${desc}: [role="${role}"] missing accessible name`);
              }
              if (role === "progressbar") {
                if (!el.getAttribute("aria-valuemin") || !el.getAttribute("aria-valuemax")) {
                  violations.push(`${desc}: [role="progressbar"] missing valuemin/valuemax`);
                }
                if (
                  !el.getAttribute("aria-valuetext")?.trim() &&
                  !el.getAttribute("aria-valuenow")?.trim()
                ) {
                  violations.push(
                    `${desc}: [role="progressbar"] missing aria-valuenow/aria-valuetext`,
                  );
                }
              }
            }

            // 1f. Decorative <ha-icon> and <svg> must directly carry aria-hidden="true" or role="img" + accessible name.
            const tag = el.tagName.toLowerCase();
            if ((tag === "ha-icon" || tag === "svg") && isRenderedNotHidden(el)) {
              const directHidden = el.getAttribute("aria-hidden") === "true";
              const isImgRole = role === "img";
              if (!directHidden) {
                if (!isImgRole) {
                  violations.push(
                    `${desc}: visible <${tag}> missing direct aria-hidden="true" or role="img"`,
                  );
                } else if (!computeAccessibleName(el)) {
                  violations.push(`${desc}: <${tag} role="img"> missing accessible name`);
                }
              }
            }

            // 1g. Every <button> must declare explicit type="button" (or explicit type="submit" inside a <form>).
            if (
              tag === "button" &&
              el.getAttribute("type") !== "button" &&
              !(el.getAttribute("type") === "submit" && el.closest("form") !== null)
            ) {
              violations.push(`${desc}: <button> missing explicit type="button"`);
            }

            // 1h. Prohibited naming on generic role: <span>/<div> must not carry aria-label without an explicit ARIA role.
            if (
              (tag === "span" || tag === "div") &&
              el.hasAttribute("aria-label") &&
              !role?.trim()
            ) {
              violations.push(
                `${desc}: generic <${tag}> must not have aria-label without an explicit ARIA role`,
              );
            }

            // 1i. Every visible interactive control must have a non-empty accessible name and must not be aria-hidden.
            if (el.matches(INTERACTIVE_SELECTOR) && isElementVisible(el)) {
              interactiveCount += 1;
              const name = computeAccessibleName(el);
              if (!name) {
                violations.push(`${desc}: visible interactive control has empty accessible name`);
              }
              if (!isControlDisabled(el) && isAriaHiddenInTree(el)) {
                violations.push(
                  `${desc}: enabled interactive control is inside aria-hidden="true"`,
                );
              }

              // 1j. WCAG 2.5.3 Label in Name: visible <button>/<a> controls with aria-label must include their visible text label.
              if ((tag === "button" || tag === "a") && el.getAttribute("aria-label")?.trim()) {
                const visibleLabel = extractVisibleLabelText(el);
                if (
                  hasAlphanumericLabel(visibleLabel) &&
                  !normalizeLabelText(name).includes(normalizeLabelText(visibleLabel))
                ) {
                  violations.push(
                    `${desc}: WCAG 2.5.3 Label in Name violation — visible text "${visibleLabel}" not contained in accessible name "${name}"`,
                  );
                }
              }
            }

            // 1k. Embedded <mv-airflow-slider> inputs must always expose meaningful aria-valuetext.
            if (el.matches("input.mv-range-input") && isElementVisible(el)) {
              const valueText = el.getAttribute("aria-valuetext")?.trim() ?? "";
              if (!valueText || !/\d/.test(valueText)) {
                violations.push(
                  `${desc}: slider input missing meaningful aria-valuetext ("${valueText}")`,
                );
              }
            }
          }

          expect(
            interactiveCount,
            `${spec.id}: expected at least 1 visible interactive control`,
          ).toBeGreaterThan(0);
        },
      );
    }

    expect(violations, `ARIA / accessible-name violations:\n${violations.join("\n")}`).toEqual([]);
  });

  it("verifies shared <mv-airflow-slider> and <mv-tooltip> ARIA semantics and raw DOM target sizes across states", async () => {
    const wrap = document.createElement("div");
    wrap.style.cssText = "width: 360px; padding: 16px; box-sizing: border-box;";

    const slider = document.createElement("mv-airflow-slider") as MeltemAirflowSlider;
    expect(slider).toBeInstanceOf(MeltemAirflowSlider);
    slider.value = 45;
    slider.measured = 30;
    slider.measuredText = "Measured 30 m³/h";
    slider.min = 0;
    slider.max = 100;
    slider.label = "Living room airflow";
    slider.description = "Maximum balanced airflow is 80 m³/h.";
    slider.invalid = true;
    slider.unitLabel = "m³/h";

    const tip = document.createElement("mv-tooltip") as MeltemTooltip;
    expect(tip).toBeInstanceOf(MeltemTooltip);
    tip.label = "Heat recovery details";
    tip.text = "Efficiency compares supply gain to indoor-outdoor temperature spread.";

    wrap.append(slider, tip);
    document.body.appendChild(wrap);
    await nextFrame(slider, tip);

    // Slider ARIA attributes, showTicks default=false, and measuredText in aria-valuetext.
    const sliderRoot = requireShadowRoot(slider, "mv-airflow-slider");
    const input = queryRequired<HTMLInputElement>(sliderRoot, "input.mv-range-input", "slider");
    expect(computeAccessibleName(input)).toBe("Living room airflow");
    expect(input.getAttribute("aria-valuetext")).toBe("45 m³/h (Measured 30 m³/h)");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toBe("mv-slider-desc");
    expect(sliderRoot.getElementById("mv-slider-desc")?.textContent?.trim()).toBe(
      "Maximum balanced airflow is 80 m³/h.",
    );
    expect(slider.showTicks).toBe(false);
    expect(sliderRoot.querySelectorAll(".mv-tick").length).toBe(0);

    // Drag preview updates aria-valuetext immediately while preserving measuredText when divergent.
    input.value = "72";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await nextFrame(slider);
    expect(input.getAttribute("aria-valuetext")).toBe("72 m³/h (Measured 30 m³/h)");

    // When active value matches measured airflow (< 2 m³/h delta), measuredText is omitted.
    input.value = "30";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await nextFrame(slider);
    expect(input.getAttribute("aria-valuetext")).toBe("30 m³/h");

    // Opt-in scale tick buttons carry full accessible names containing the visible numeric label.
    slider.showTicks = true;
    await nextFrame(slider);
    const ticks = Array.from(sliderRoot.querySelectorAll<HTMLButtonElement>(".mv-tick"));
    expect(ticks.length).toBeGreaterThanOrEqual(2);
    for (const tick of ticks) {
      const tickName = computeAccessibleName(tick);
      const visibleTick = extractVisibleLabelText(tick);
      expect(tickName).toContain("Living room airflow");
      expect(normalizeLabelText(tickName)).toContain(normalizeLabelText(visibleTick));
    }

    // Empty unitLabel still exposes numeric aria-valuetext cleanly.
    slider.unitLabel = "";
    slider.measured = null;
    slider.measuredText = "";
    slider.value = 60;
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await nextFrame(slider);
    expect(input.getAttribute("aria-valuetext")).toBe("60");

    // Tooltip static aria-describedby, raw >= 24×24px DOM hitbox, and closed -> open -> closed state transitions.
    const tipRoot = requireShadowRoot(tip, "mv-tooltip");
    const trigger = queryRequired<HTMLButtonElement>(tipRoot, "button.mv-tip-btn", "tooltip");
    const bubble = queryRequired<HTMLElement>(tipRoot, "#mv-tip-bubble", "tooltip");
    const tipBox = measureRawTargetBox(trigger);
    expect(tipBox.width).toBeGreaterThanOrEqual(WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX);
    expect(tipBox.height).toBeGreaterThanOrEqual(WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX);
    expect(computeAccessibleName(trigger)).toBe("Heat recovery details");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.getAttribute("aria-describedby")).toBe("mv-tip-bubble");
    expect(bubble.getAttribute("role")).toBe("tooltip");
    expect(bubble.classList.contains("is-open")).toBe(false);

    trigger.click();
    await nextFrame(tip);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(trigger.getAttribute("aria-describedby")).toBe("mv-tip-bubble");
    expect(bubble.classList.contains("is-open")).toBe(true);

    await userEvent.keyboard("{Escape}");
    await nextFrame(tip);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.getAttribute("aria-describedby")).toBe("mv-tip-bubble");
    expect(bubble.classList.contains("is-open")).toBe(false);
  });

  it("exposes accessible alert, retry button, and status semantics in error and empty chrome states", async () => {
    // Error state: role="alert" container, decorative icon, and accessible >= 24px retry button.
    await withMountedCard(
      {
        tag: "mv-browser-room-card",
        width: 360,
        hostWidth: 344,
        config: { unit: "slave_2", show_header: true },
        hass: makeBrowserHass(async () => {
          throw new Error("Gateway timeout");
        }),
        waitForSelector: ".mv-error-box",
      },
      ({ card, haCard }) => {
        const root = requireShadowRoot(card, "error chrome");
        const alertBox = queryRequired<HTMLElement>(root, '.mv-error-box[role="alert"]', "error");
        expect(alertBox.textContent).toContain("Gateway timeout");
        const retryBtn = queryRequired<HTMLButtonElement>(root, "button.mv-retry-btn", "error");
        expect(retryBtn.getAttribute("type")).toBe("button");
        expect(computeAccessibleName(retryBtn)).not.toBe("");
        const retryRect = retryBtn.getBoundingClientRect();
        expect(retryRect.width).toBeGreaterThanOrEqual(WCAG_MIN_TARGET_PX);
        expect(retryRect.height).toBeGreaterThanOrEqual(WCAG_MIN_TARGET_PX);
        for (const icon of Array.from(root.querySelectorAll("ha-icon"))) {
          expect(icon.getAttribute("aria-hidden")).toBe("true");
        }
        assertNoOverflow(haCard, "error chrome@360");
      },
    );

    // Empty state: role="status" container with decorative icon and zero overflow.
    await withMountedCard(
      {
        tag: "mv-browser-room-card",
        width: 360,
        hostWidth: 344,
        config: { unit: "slave_99", show_header: true },
        hass: makeBrowserHass(makeBrowserRoomPayload({ found: false })),
        waitForSelector: ".mv-empty-state",
      },
      ({ card, haCard }) => {
        const root = requireShadowRoot(card, "empty chrome");
        const statusBox = queryRequired<HTMLElement>(
          root,
          '.mv-empty-state[role="status"]',
          "empty",
        );
        expect(statusBox.textContent?.trim()).not.toBe("");
        for (const icon of Array.from(root.querySelectorAll("ha-icon"))) {
          expect(icon.getAttribute("aria-hidden")).toBe("true");
        }
        assertNoOverflow(haCard, "empty chrome@360");
      },
    );
  });

  it("verifies WCAG 2.2 AA semantics and keyboard operability for expanded DIN 1946-6 house disclosure and room mold-risk / air-change-rate chips in Light and Dark modes", async () => {
    const baseHouseUnits = makeBrowserHousePayload().units;
    const dinPayload = makeBrowserHousePayload({
      ventilation_concept: makeVentilationConcept({
        level_reached: "reduced",
        current_airflow_m3h: 96,
        nominal_coverage_pct: 79.9,
        moisture_protection_coverage_pct: 265.9,
        below_moisture_protection_hours: 14.5,
        under_ventilation_hint: true,
        area_outside_standard_range: true,
        total_room_volume_m3: 180,
        house_air_change_rate: 0.53,
        entity_id: "sensor.meltem_gateway_din_ventilation_coverage",
      }),
      units: baseHouseUnits.map((u, idx) => ({
        ...u,
        air_change_rate: idx === 0 ? 0.62 : idx === 1 ? 0.48 : 0.71,
      })),
    });

    const baseRoomEntities = makeBrowserRoomPayload().entities;
    const roomEntities = {
      ...baseRoomEntities,
      humidity_extract_air: "sensor.living_rh",
      dew_point_extract_air: "sensor.living_dew_point",
      mold_risk: "sensor.living_mold_risk",
      air_change_rate: "sensor.living_ach",
    };

    for (const dark of [false, true] as const) {
      const mode = dark ? "Dark" : "Light";

      // 1. House card expanded DIN 1946-6 disclosure semantics & keyboard toggle.
      await withMountedCard<MeltemHouseControlCard>(
        {
          tag: "mv-browser-house-card",
          width: 960,
          hostWidth: 920,
          dark,
          config: { show_header: true, room_navigation_enabled: true },
          hass: makeBrowserHass(dinPayload),
          waitForSelector: "button.hc-din-trigger",
        },
        async ({ card, haCard }) => {
          const root = requireShadowRoot(card, `${mode} house DIN`);
          const trigger = queryRequired<HTMLButtonElement>(
            root,
            "button.hc-din-trigger",
            `${mode} house DIN`,
          );
          const dialog = queryRequired<HTMLDialogElement>(
            root,
            "dialog.hc-din-dialog",
            `${mode} house DIN`,
          );

          // No heading element or heading role may be nested inside the trigger button.
          expect(
            trigger.querySelector('h1, h2, h3, h4, h5, h6, [role="heading"]'),
            `${mode} DIN trigger must not contain headings`,
          ).toBeNull();
          expect(trigger.getAttribute("aria-haspopup")).toBe("dialog");
          expect(computeAccessibleName(trigger), `${mode} DIN trigger accessible name`).not.toBe(
            "",
          );

          // Keyboard Enter opens native <dialog> modal and Escape closes it cleanly.
          expect(dialog.open).toBe(false);
          trigger.focus();
          await userEvent.keyboard("{Enter}");
          await nextFrame(card);
          expect(dialog.open, `${mode} DIN opens with Enter`).toBe(true);
          expect(dialog.getAttribute("aria-labelledby")).toBe("mv-house-din-dialog-title");
          await userEvent.keyboard("{Escape}");
          await nextFrame(card);
          expect(dialog.open, `${mode} DIN closes with Escape`).toBe(false);
          trigger.focus();
          await userEvent.keyboard(" ");
          await nextFrame(card);
          expect(dialog.open, `${mode} DIN reopens with Space`).toBe(true);

          // 4-segment DIN stage progress bar exposes valid progressbar ARIA attributes & bounds.
          const progress = queryRequired<HTMLElement>(
            dialog,
            '.hc-din-seg-track[role="progressbar"]',
            `${mode} house DIN`,
          );
          expect(computeAccessibleName(progress), `${mode} progressbar accessible name`).not.toBe(
            "",
          );
          expect(progress.getAttribute("aria-valuemin")).toBe("0");
          expect(progress.getAttribute("aria-valuemax")).toBe("100");
          const valueNow = Number(progress.getAttribute("aria-valuenow"));
          expect(valueNow).toBeGreaterThanOrEqual(0);
          expect(valueNow).toBeLessThanOrEqual(100);
          expect(progress.querySelectorAll(".hc-din-seg")).toHaveLength(4);

          const detailsBtn = queryRequired<HTMLButtonElement>(
            dialog,
            "button.hc-din-details-btn",
            `${mode} house DIN details btn`,
          );
          expect(detailsBtn.getAttribute("type")).toBe("button");
          expect(computeAccessibleName(detailsBtn)).not.toBe("");
          const detailsBtnBox = measureRawTargetBox(detailsBtn);
          expect(detailsBtnBox.width).toBeGreaterThanOrEqual(
            WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX,
          );
          expect(detailsBtnBox.height).toBeGreaterThanOrEqual(
            WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX,
          );

          // Whole-house ACH summary + tooltip
          const houseAch = queryRequired(dialog, ".hc-din-house-ach", `${mode} house ACH`);
          const houseAchTip = queryRequired<MeltemTooltip>(
            houseAch,
            "mv-tooltip",
            `${mode} house ACH tooltip`,
          );
          await houseAchTip.updateComplete;
          const houseAchTipBtn = queryRequired<HTMLButtonElement>(
            requireShadowRoot(houseAchTip, `${mode} house ACH tip`),
            "button.mv-tip-btn",
            `${mode} house ACH tip btn`,
          );
          expect(computeAccessibleName(houseAchTipBtn)).not.toBe("");
          const houseAchTipBox = measureRawTargetBox(houseAchTipBtn);
          expect(houseAchTipBox.width).toBeGreaterThanOrEqual(
            WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX,
          );
          expect(houseAchTipBox.height).toBeGreaterThanOrEqual(
            WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX,
          );

          // Target airflow levels use role="group" with interactive stage buttons and exactly one aria-current="step".
          const stageGroup = queryRequired(
            dialog,
            '.hc-din-stages[role="group"]',
            `${mode} house DIN`,
          );
          expect(stageGroup.getAttribute("aria-label")?.trim()).not.toBe("");
          const stageButtons = Array.from(
            stageGroup.querySelectorAll<HTMLButtonElement>("button.hc-din-stage"),
          );
          expect(stageButtons).toHaveLength(4);
          expect(
            stageButtons.filter((el) => el.getAttribute("aria-current") === "step"),
          ).toHaveLength(1);
          for (const btn of stageButtons) {
            expect(btn.getAttribute("type")).toBe("button");
            expect(computeAccessibleName(btn)).not.toBe("");
            const box = measureRawTargetBox(btn);
            expect(box.width).toBeGreaterThanOrEqual(WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX);
            expect(box.height).toBeGreaterThanOrEqual(WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX);
          }

          // Under-ventilation warning banner & room ACH chips expose valid decorative icons and accessible names.
          const warning = queryRequired(
            dialog,
            ".hc-din-body .mv-alert-row.sev-warning",
            `${mode} house DIN warning`,
          );
          expect(warning.textContent?.trim()).not.toBe("");
          for (const icon of Array.from(dialog.querySelectorAll("ha-icon"))) {
            expect(icon.getAttribute("aria-hidden"), `${mode} DIN icon aria-hidden`).toBe("true");
          }
          const achChips = Array.from(
            dialog.querySelectorAll<HTMLButtonElement>(".hc-din-ach-chip"),
          );
          expect(achChips).toHaveLength(3);
          for (const chip of achChips) {
            expect(chip.getAttribute("type")).toBe("button");
            expect(computeAccessibleName(chip)).not.toBe("");
            const box = measureRawTargetBox(chip);
            expect(box.width).toBeGreaterThanOrEqual(WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX);
            expect(box.height).toBeGreaterThanOrEqual(WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX);
          }
          assertNoOverflow(haCard, `${mode} house DIN dialog`);
        },
      );

      // 2. Room card with elevated and high mold risk + air change rate chips.
      for (const risk of ["elevated", "high"] as const) {
        await withMountedCard<MeltemRoomCard>(
          {
            tag: "mv-browser-room-card",
            width: 420,
            hostWidth: 404,
            dark,
            config: { unit: "slave_2", layout: "full", show_header: true, show_kpis: true },
            hass: makeBrowserHass(
              makeBrowserRoomPayload({
                humidity_extract_air: risk === "high" ? 73 : 65,
                dew_point_extract_air: risk === "high" ? 16.4 : 14.9,
                mold_risk: risk,
                mold_risk_basis: risk === "high" ? "surface_temperature" : "extract_air",
                mold_risk_surface_rh: risk === "high" ? 84 : null,
                mold_risk_dew_point_margin_k: risk === "high" ? 1.3 : null,
                mold_risk_extract_air_moving: true,
                room_volume_m3: 48,
                air_change_rate: 0.62,
                entities: roomEntities,
                alerts: [],
              }),
            ),
            waitForSelector: ".mv-mold-risk-wrap",
          },
          async ({ card, haCard }) => {
            const root = requireShadowRoot(card, `${mode} room ${risk}`);
            await settleNestedLitComponents(root);
            const moldWrap = queryRequired(root, ".mv-mold-risk-wrap", `${mode} room ${risk}`);
            expect(moldWrap.classList.contains(risk === "high" ? "is-error" : "is-warn")).toBe(
              true,
            );
            const moldBtn = queryRequired<HTMLButtonElement>(
              moldWrap,
              "button.mv-chip-main",
              `${mode} room ${risk} mold chip`,
            );
            expect(moldBtn.textContent).not.toContain("Schätzung");
            const achBtns = Array.from(
              root.querySelectorAll<HTMLButtonElement>(".mv-metrics-grid button.mv-metric-item"),
            ).filter((btn) => btn.textContent?.includes("h⁻¹"));
            expect(achBtns, `${mode} room ${risk} inline ACH metric`).toHaveLength(1);
            const achBtn = achBtns[0];
            expect(root.querySelector(".mv-ach-wrap")).toBeNull();

            // Humidity chip carries tinted state + inline touch-visible dew point.
            const humBtn = queryRequired<HTMLButtonElement>(
              root,
              `.mv-metrics-grid button.mv-metric-item.${risk === "high" ? "is-error" : "is-warn"}`,
              `${mode} room ${risk} humidity KPI`,
            );
            expect(
              queryRequired(humBtn, ".mv-kpi-chip-sub", `${mode} room ${risk} dew point`)
                .textContent,
            ).toContain("TP");

            for (const [el, label] of [
              [moldBtn, `${mode} room ${risk} mold chip`],
              [achBtn, `${mode} room ${risk} ACH metric`],
              [humBtn, `${mode} room ${risk} humidity metric`],
            ] as const) {
              expect(el.getAttribute("type"), `${label} type`).toBe("button");
              expect(computeAccessibleName(el), `${label} accessible name`).not.toBe("");
              const box = measureRawTargetBox(el);
              expect(box.width, `${label} width`).toBeGreaterThanOrEqual(
                WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX,
              );
              expect(box.height, `${label} height`).toBeGreaterThanOrEqual(
                WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX,
              );
            }

            for (const icon of Array.from(moldWrap.querySelectorAll("ha-icon"))) {
              expect(icon.getAttribute("aria-hidden")).toBe("true");
            }
            const tip = queryRequired<MeltemTooltip>(moldWrap, "mv-tooltip", `${mode} room tip`);
            const tipBtn = queryRequired<HTMLButtonElement>(
              requireShadowRoot(tip, `${mode} room tip`),
              "button.mv-tip-btn",
              `${mode} room tip btn`,
            );
            expect(computeAccessibleName(tipBtn)).not.toBe("");
            expect(tipBtn.getAttribute("aria-describedby")).toBe("mv-tip-bubble");
            const tipBox = measureRawTargetBox(tipBtn);
            expect(tipBox.width).toBeGreaterThanOrEqual(WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX);
            expect(tipBox.height).toBeGreaterThanOrEqual(WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX);
            assertNoOverflow(haCard, `${mode} room ${risk}`);
          },
        );
      }
    }
  });

  it("verifies WCAG 2.2 AA semantics, inline history disclosure, shared check-banner tooltip, and WAI-ARIA guide series tabs for expanded filter maintenance card in Light and Dark modes", async () => {
    const expandedPayload = makeExpandedFilterMaintenancePayload();

    for (const dark of [false, true] as const) {
      const mode = dark ? "Dark" : "Light";

      await withMountedCard<MeltemFilterMaintenanceCard>(
        {
          tag: "mv-browser-filter-maintenance-card",
          width: 960,
          hostWidth: 880,
          dark,
          config: { show_header: true, room_navigation_enabled: true },
          hass: makeBrowserHass(expandedPayload),
          waitForSelector: ".fm-check-banner",
        },
        async ({ card, haCard }) => {
          const root = requireShadowRoot(card, `${mode} filter_maintenance_expanded`);
          await settleNestedLitComponents(root);

          // 1. Inline history button toggles aria-expanded & controls .fm-history-panel (only for history.length >= 2)
          const historyToggles = Array.from(
            root.querySelectorAll<HTMLButtonElement>("button.fm-history-toggle"),
          );
          expect(historyToggles, `${mode} single history toggle for >= 2 entries`).toHaveLength(1);
          const historyToggle = historyToggles[0];
          expect(historyToggle.getAttribute("type")).toBe("button");
          expect(historyToggle.getAttribute("aria-expanded")).toBe("false");
          const panelId = historyToggle.getAttribute("aria-controls")?.trim() ?? "";
          expect(panelId, `${mode} history aria-controls`).not.toBe("");
          expect(root.getElementById(panelId)).toBeNull();

          historyToggle.focus();
          await userEvent.keyboard("{Enter}");
          await nextFrame(card);
          expect(historyToggle.getAttribute("aria-expanded")).toBe("true");
          const historyPanel = root.getElementById(panelId);
          expect(historyPanel, `${mode} history panel rendered`).not.toBeNull();
          await userEvent.keyboard(" ");
          await nextFrame(card);
          expect(historyToggle.getAttribute("aria-expanded")).toBe("false");
          await userEvent.keyboard(" ");
          await nextFrame(card);
          expect(historyToggle.getAttribute("aria-expanded")).toBe("true");

          // History panel sits immediately beneath .fm-meta-row
          const firstRow = queryRequired(root, ".fm-filter-row", `${mode} first filter row`);
          const metaRow = queryRequired(firstRow, ".fm-meta-row", `${mode} meta row`);
          expect(metaRow.nextElementSibling).toBe(root.getElementById(panelId));

          // Manual log form is removed
          expect(root.querySelector("form.fm-log-form")).toBeNull();

          // 2. Shared check banner tooltip & compact per-unit admin ack button
          const checkBanner = queryRequired(
            root,
            ".fm-check-banner",
            `${mode} shared check banner`,
          );
          const bannerTip = queryRequired<MeltemTooltip>(
            checkBanner,
            "mv-tooltip",
            `${mode} check banner tooltip`,
          );
          const bannerTipBtn = queryRequired<HTMLButtonElement>(
            requireShadowRoot(bannerTip, `${mode} check banner tooltip`),
            "button.mv-tip-btn",
            `${mode} check banner tooltip btn`,
          );
          expect(computeAccessibleName(bannerTipBtn)).not.toBe("");
          const bannerTipBox = measureRawTargetBox(bannerTipBtn);
          expect(bannerTipBox.width).toBeGreaterThanOrEqual(
            WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX,
          );
          expect(bannerTipBox.height).toBeGreaterThanOrEqual(
            WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX,
          );
          const ackBtn = queryRequired<HTMLButtonElement>(
            firstRow,
            ".fm-meta-actions button.fm-ack-btn",
            `${mode} inline ack btn`,
          );
          expect(ackBtn.getAttribute("type")).toBe("button");
          expect(computeAccessibleName(ackBtn)).not.toBe("");

          // 3. Reference guide trigger + native <dialog>: no headings inside trigger, Enter/Space open & Escape closes cleanly
          const guideTrigger = queryRequired<HTMLButtonElement>(
            root,
            "button.fm-guide-trigger",
            `${mode} filter reference guide`,
          );
          const guideDialog = queryRequired<HTMLDialogElement>(
            root,
            "dialog.fm-guide-dialog",
            `${mode} filter reference guide`,
          );
          expect(
            guideTrigger.querySelector('h1, h2, h3, h4, h5, h6, [role="heading"]'),
            `${mode} guide trigger must not contain headings`,
          ).toBeNull();
          expect(guideTrigger.getAttribute("aria-haspopup")).toBe("dialog");
          expect(
            computeAccessibleName(guideTrigger),
            `${mode} guide trigger accessible name`,
          ).not.toBe("");

          expect(guideDialog.open, `${mode} guide starts closed`).toBe(false);
          guideTrigger.focus();
          await userEvent.keyboard("{Enter}");
          await nextFrame(card);
          expect(guideDialog.open, `${mode} guide opens with Enter`).toBe(true);
          expect(guideDialog.getAttribute("aria-labelledby")?.trim()).not.toBe("");
          await userEvent.keyboard("{Escape}");
          await nextFrame(card);
          expect(guideDialog.open, `${mode} guide closes with Escape`).toBe(false);
          guideTrigger.focus();
          await userEvent.keyboard(" ");
          await nextFrame(card);
          expect(guideDialog.open, `${mode} guide reopens with Space`).toBe(true);

          // 4. WAI-ARIA series tablist roving tabindex & ArrowRight/ArrowLeft/Home/End keyboard switching
          const tablist = queryRequired(
            guideDialog,
            '.fm-guide-tabs[role="tablist"]',
            `${mode} guide tablist`,
          );
          expect(computeAccessibleName(tablist)).not.toBe("");
          const tabs = Array.from(tablist.querySelectorAll<HTMLButtonElement>('[role="tab"]'));
          expect(tabs, `${mode} 2 series tabs`).toHaveLength(2);
          expect(tabs[0].getAttribute("aria-selected")).toBe("true");
          expect(tabs[0].tabIndex).toBe(0);
          expect(tabs[1].getAttribute("aria-selected")).toBe("false");
          expect(tabs[1].tabIndex).toBe(-1);
          const tabPanel = queryRequired(
            guideDialog,
            '.fm-guide-panel[role="tabpanel"]',
            `${mode} guide tabpanel`,
          );
          expect(tabPanel.getAttribute("aria-labelledby")).toBe(tabs[0].id);

          tabs[0].focus();
          await userEvent.keyboard("{ArrowRight}");
          await nextFrame(card);
          expect(root.activeElement).toBe(tabs[1]);
          expect(tabs[1].getAttribute("aria-selected")).toBe("true");
          expect(tabs[1].tabIndex).toBe(0);
          expect(tabs[0].tabIndex).toBe(-1);
          expect(tabPanel.getAttribute("aria-labelledby")).toBe(tabs[1].id);

          await userEvent.keyboard("{Home}");
          await nextFrame(card);
          expect(root.activeElement).toBe(tabs[0]);
          expect(tabs[0].getAttribute("aria-selected")).toBe("true");

          // 5. Official shop links expose safe https://shop.meltem.com/ hrefs, new-tab attributes, and accessible names
          const shopLinks = Array.from(
            guideDialog.querySelectorAll<HTMLAnchorElement>("a.fm-shop-link, a.fm-article-link"),
          );
          expect(shopLinks.length, `${mode} guide shop links`).toBeGreaterThanOrEqual(2);
          for (const link of shopLinks) {
            expect(link.href).toMatch(/^https:\/\/shop\.meltem\.com\//);
            expect(link.target).toBe("_blank");
            expect(link.rel).toContain("noopener");
            expect(computeAccessibleName(link)).not.toBe("");
            const box = measureRawTargetBox(link);
            expect(box.width).toBeGreaterThanOrEqual(WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX);
            expect(box.height).toBeGreaterThanOrEqual(WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX);
          }

          // 6. Decorative icons carry aria-hidden="true" and zero horizontal overflow.
          for (const icon of Array.from(root.querySelectorAll("ha-icon"))) {
            expect(icon.getAttribute("aria-hidden"), `${mode} icon aria-hidden`).toBe("true");
          }
          assertNoOverflow(haCard, `${mode} filter_maintenance_expanded`);
        },
      );
    }
  });
});

// ---------------------------------------------------------------------------
