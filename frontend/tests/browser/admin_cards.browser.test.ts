import { describe, expect, it } from "vitest";
import { userEvent } from "vitest/browser";

import type { MeltemFilterMaintenanceCard } from "../../src/cards/filters/filter-maintenance-card.ts";
import type { MeltemSystemHealthCard } from "../../src/cards/system_health/system-health-card.ts";
import type { MeltemUnitSettingsCard } from "../../src/cards/unit_settings/unit-settings-card.ts";
import type { MeltemTooltip } from "../../src/components/tooltip.ts";
import {
  makeSystemHealthCumulative,
  makeSystemHealthReadGroup,
  makeSystemHealthSelfTest,
  makeSystemHealthSelfTestStep,
  makeSystemHealthSelfTestUnit,
  makeSystemHealthWriteItem,
} from "../helpers/fixtures.ts";
import { makeSubHass } from "../helpers/hass.ts";
import {
  assertNoOverflow,
  type BrowserCardElement,
  compositeOver,
  contrastRatio,
  type MountCardOptions,
  type MountedCard,
  makeBrowserFilterPayload,
  makeBrowserHass,
  makeBrowserHealthPayload,
  makeBrowserUnitSettingsPayload,
  mountCard,
  parseRgba,
  type RgbColor,
  setupBrowserSuite,
} from "./browser_helpers.ts";

setupBrowserSuite();

function requireShadow(host: Element, label: string): ShadowRoot {
  const root = host.shadowRoot;
  expect(root, `${label}: shadowRoot must exist`).not.toBeNull();
  if (!root) {
    throw new Error(`${label}: missing shadowRoot`);
  }
  return root;
}

function requireEl<T extends Element = HTMLElement>(
  root: ParentNode,
  selector: string,
  label: string,
): T {
  const el = root.querySelector<T>(selector);
  expect(el, `${label}: expected "${selector}"`).not.toBeNull();
  if (!el) {
    throw new Error(`${label}: missing "${selector}"`);
  }
  return el;
}

function requireClosest<T extends Element = HTMLElement>(
  el: Element,
  selector: string,
  label: string,
): T {
  const match = el.closest<T>(selector);
  expect(match, `${label}: expected ancestor "${selector}"`).not.toBeNull();
  if (!match) {
    throw new Error(`${label}: missing ancestor "${selector}"`);
  }
  return match;
}

function requireAll<T extends Element = HTMLElement>(
  root: ParentNode,
  selector: string,
  label: string,
  count: number | { min: number } = { min: 1 },
): T[] {
  const els = Array.from(root.querySelectorAll<T>(selector));
  if (typeof count === "number") {
    expect(els, `${label}: expected ${count} "${selector}"`).toHaveLength(count);
  } else {
    expect(
      els.length,
      `${label}: expected at least ${count.min} "${selector}"`,
    ).toBeGreaterThanOrEqual(count.min);
  }
  return els;
}

async function withMountedCard<T extends BrowserCardElement, R = void>(
  opts: MountCardOptions,
  fn: (mounted: MountedCard<T> & { root: ShadowRoot }) => Promise<R> | R,
): Promise<R> {
  const mounted = await mountCard<T>(opts);
  try {
    const root = requireShadow(mounted.card, `${opts.tag}@${opts.width}`);
    return await fn({ ...mounted, root });
  } finally {
    mounted.cleanup();
  }
}

function verticalMid(rect: DOMRect): number {
  return rect.top + rect.height / 2;
}

function resolveColorOver(cssColor: string, bg: RgbColor): RgbColor {
  return compositeOver(parseRgba(cssColor), bg);
}

function expectGridColumns(el: Element, expected: number, label: string): void {
  const style = getComputedStyle(el);
  expect(style.display, `${label}: display`).toBe("grid");
  const cols = style.gridTemplateColumns.trim();
  const count = cols === "" || cols === "none" ? 0 : cols.split(/\s+/).length;
  expect(count, `${label}: grid columns (${cols})`).toBe(expected);
}

function assertVisibleFocusRing(el: Element, label: string, expectedOffset?: string): void {
  const style = getComputedStyle(el);
  expect(style.outlineStyle, `${label}: focus outlineStyle`).not.toBe("none");
  expect(
    Number.parseFloat(style.outlineWidth),
    `${label}: focus outlineWidth >= 2px`,
  ).toBeGreaterThanOrEqual(2);
  if (expectedOffset !== undefined) {
    expect(style.outlineOffset, `${label}: focus outlineOffset`).toBe(expectedOffset);
  }
}

function assertTouchTargets(
  root: ShadowRoot,
  selector: string,
  label: string,
  minCount: number,
): void {
  for (const ctrl of requireAll(root, selector, label, { min: minCount })) {
    const rect = ctrl.getBoundingClientRect();
    const desc = `<${ctrl.tagName.toLowerCase()} class="${ctrl.className}">`;
    expect(rect.width, `${label}: ${desc} width >= 24px`).toBeGreaterThanOrEqual(24);
    expect(rect.height, `${label}: ${desc} height >= 24px`).toBeGreaterThanOrEqual(24);
  }
}

function assertCurveSvgLayout(
  svg: SVGSVGElement,
  label: string,
  opts: {
    expectedLevelCount: number;
    minXLabels: number;
    expectLiveDot: boolean;
  },
): void {
  const rect = svg.getBoundingClientRect();
  expect(rect.width, `${label}: SVG width`).toBeGreaterThan(120);
  expect(rect.height, `${label}: SVG height`).toBeGreaterThan(40);
  expect(getComputedStyle(svg).direction, `${label}: SVG direction`).toBe("ltr");

  const vbWidth = svg.viewBox.baseVal.width;
  const vbHeight = svg.viewBox.baseVal.height;
  expect(vbWidth, `${label}: SVG viewBox width`).toBeGreaterThan(0);
  expect(vbHeight, `${label}: SVG viewBox height`).toBeGreaterThan(0);

  const scale = Math.min(rect.width / vbWidth, rect.height / vbHeight);
  const texts = requireAll<SVGTextElement>(svg, "text", label, { min: 5 });
  for (const textEl of texts) {
    const textContent = textEl.textContent?.trim() ?? "";
    expect(
      Number.parseFloat(getComputedStyle(textEl).fontSize) * scale,
      `${label}: SVG text "${textContent}" effective font size >= 12px`,
    ).toBeGreaterThanOrEqual(12);

    const r = textEl.getBoundingClientRect();
    expect(r.left, `${label}: SVG label "${textContent}" left`).toBeGreaterThanOrEqual(
      rect.left - 1,
    );
    expect(r.right, `${label}: SVG label "${textContent}" right`).toBeLessThanOrEqual(
      rect.right + 1,
    );
    expect(r.top, `${label}: SVG label "${textContent}" top`).toBeGreaterThanOrEqual(rect.top - 1);
    expect(r.bottom, `${label}: SVG label "${textContent}" bottom`).toBeLessThanOrEqual(
      rect.bottom + 1,
    );
  }

  const xAxisY = vbHeight - 4;
  const xLabels = texts
    .filter((t) => Math.abs(Number.parseFloat(t.getAttribute("y") ?? "0") - xAxisY) < 2)
    .map((t) => t.getBoundingClientRect())
    .sort((a, b) => a.left - b.left);
  expect(xLabels.length, `${label}: X-axis label count`).toBeGreaterThanOrEqual(opts.minXLabels);
  for (let i = 1; i < xLabels.length; i += 1) {
    expect(xLabels[i].left, `${label}: X-axis labels overlap`).toBeGreaterThanOrEqual(
      xLabels[i - 1].right - 0.5,
    );
  }

  const levelRects = requireAll<SVGTextElement>(
    svg,
    ".us-svg-level",
    label,
    opts.expectedLevelCount,
  )
    .map((t) => t.getBoundingClientRect())
    .sort((a, b) => a.top - b.top);
  for (let i = 1; i < levelRects.length; i += 1) {
    expect(levelRects[i].top, `${label}: level labels overlap`).toBeGreaterThanOrEqual(
      levelRects[i - 1].bottom - 0.5,
    );
  }

  if (opts.expectLiveDot) {
    const liveDot = requireEl<SVGCircleElement>(svg, "circle", label);
    const fill = getComputedStyle(liveDot).fill;
    expect(fill, `${label}: live marker fill`).not.toBe("none");
    expect(parseRgba(fill)[3], `${label}: live marker alpha`).toBeGreaterThan(0);
  }
}

describe("Meltem admin & maintenance cards in real Chromium", () => {
  it("meltem-unit-settings-card renders curves, steppers, 2-col 1+2 stacking, SVG floor, live typing, focus ring, and WCAG AA contrast cleanly", async () => {
    const settingsPayload = makeBrowserUnitSettingsPayload();

    for (const [width, dark, rtl] of [
      [320, false, false],
      [360, false, false],
      [360, true, false],
      [360, false, true],
      [760, false, false],
      [840, false, false],
      [840, false, true],
      [1280, false, false],
    ] as const) {
      const ctxLabel = `unit-settings@${width}${dark ? " dark" : ""}${rtl ? " rtl" : ""}`;
      await withMountedCard<MeltemUnitSettingsCard>(
        {
          tag: "mv-browser-unit-settings-card",
          width,
          dark,
          rtl,
          config: { unit: "slave_2", show_header: true },
          hass: makeBrowserHass(settingsPayload),
          waitForSelector: ".us-disclosure-btn",
        },
        async ({ card, haCard, root, cardBg }) => {
          // Shortened title when external input is disabled; compact 1-line admin footnote instead of a 3rd disclosure
          expect(requireEl(root, ".mv-card-title", ctxLabel).textContent?.trim()).toBe(
            "Sensorregelung",
          );
          const extFootnote = requireEl(root, ".us-ext-footnote", ctxLabel);
          const extFootnoteLink = requireEl<HTMLAnchorElement>(
            extFootnote,
            "a.us-ext-footnote-link",
            ctxLabel,
          );
          assertNoOverflow(extFootnote, `${ctxLabel} external-input footnote`);
          expect(extFootnoteLink.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);

          // Default collapsed state: curves compact, zero horizontal overflow
          expect(root.querySelectorAll(".us-curve-svg")).toHaveLength(0);
          assertNoOverflow(haCard, `${ctxLabel} collapsed`);
          const disclosures = requireAll<HTMLButtonElement>(
            root,
            ".us-disclosure-btn",
            ctxLabel,
            2,
          );
          for (const btn of disclosures) {
            expect(btn.getAttribute("aria-expanded")).toBe("false");
            assertNoOverflow(btn, `${ctxLabel} disclosure`);
          }
          const collapsedHeight = haCard.getBoundingClientRect().height;

          // Expand both curve disclosures and trigger dirty save bar
          for (const btn of disclosures) {
            btn.click();
          }
          await card.updateComplete;
          expect(root.querySelector(".us-field-label-btn")).toBeNull();
          requireAll(root, ".us-field-label", ctxLabel, 6);

          const openUsChevron = requireEl<HTMLElement>(root, ".us-chevron.is-open", ctxLabel);
          expect(openUsChevron.getAttribute("icon")).toBe("mdi:chevron-down");
          for (const anim of openUsChevron.getAnimations()) {
            anim.finish();
          }
          expect(getComputedStyle(openUsChevron).transform).toBe("matrix(-1, 0, 0, -1, 0, 0)");
          const disclosureBody = requireEl<HTMLElement>(root, ".us-disclosure-body", ctxLabel);
          expect(getComputedStyle(disclosureBody).animationName).toBe("mv-panel-in");
          for (const anim of disclosureBody.getAnimations()) {
            anim.finish();
          }
          expect(getComputedStyle(disclosureBody).transform).toBe("none");
          const svgs = requireAll<SVGSVGElement>(root, ".us-curve-svg", ctxLabel, 2);
          expect(haCard.getBoundingClientRect().height).toBeGreaterThan(collapsedHeight + 150);

          // Live typing updates drafts immediately so the Save bar appears before blur/change
          if (width === 760 && !dark) {
            const liveInput = requireEl<HTMLInputElement>(root, "input.us-num-input", ctxLabel);
            expect(root.querySelector(".mv-confirm-bar")).toBeNull();
            liveInput.value = "65";
            liveInput.dispatchEvent(new Event("input", { bubbles: true }));
            await card.updateComplete;
            const liveSaveBar = requireEl(root, ".mv-confirm-bar", `${ctxLabel} live typing`);
            assertNoOverflow(liveSaveBar, `${ctxLabel} live save bar`);
            requireEl<HTMLButtonElement>(liveSaveBar, ".mv-btn-secondary", ctxLabel).click();
            await card.updateComplete;
            expect(root.querySelector(".mv-confirm-bar")).toBeNull();
          }

          const stepBtns = requireAll<HTMLButtonElement>(root, ".us-step-btn", ctxLabel, 12);
          stepBtns[1].click();
          await card.updateComplete;
          const saveBar = requireEl(root, ".mv-confirm-bar", ctxLabel);
          assertNoOverflow(saveBar, `${ctxLabel} save bar`);
          requireEl(root, ".us-field.is-dirty", ctxLabel);

          // Verify SVG text stays >= 12px effective rendered size (even at 320px), keeps LTR axes in RTL,
          // and renders every SVG label inside viewBox bounds with zero overlap.
          // At 14.5px, humidity keeps all 3 X-axis ticks while CO₂ (800 ppm) hides the nearby 400 tick.
          for (const [idx, svg] of svgs.entries()) {
            assertCurveSvgLayout(svg, `${ctxLabel} svg#${idx}`, {
              expectedLevelCount: 2,
              minXLabels: idx === 0 ? 3 : 2,
              expectLiveDot: true,
            });
          }

          assertNoOverflow(haCard, `${ctxLabel} expanded`);
          for (const el of requireAll(root, ".us-field, .us-stepper", ctxLabel, { min: 12 })) {
            assertNoOverflow(el, `${ctxLabel} field`);
          }

          // Verify nested @container breakpoints across 760px (1-col curves, 3-col fields),
          // 840px (2-col curves, each < 480px so 1+2 field stacking), and 1280px (2-col curves, 3-col fields)
          const curvesGrid = requireEl(root, ".us-curves-grid", ctxLabel);
          const fieldsGrid = requireEl(root, ".us-fields-grid", ctxLabel);
          if (width === 760) {
            expect(getComputedStyle(curvesGrid).display).toBe("flex");
            expectGridColumns(fieldsGrid, 3, `${ctxLabel} fields`);
          } else if (width === 840) {
            expectGridColumns(curvesGrid, 2, `${ctxLabel} curves`);
            expectGridColumns(fieldsGrid, 2, `${ctxLabel} fields`);
            const fields = requireAll(fieldsGrid, ".us-field", ctxLabel, 3);
            const [firstRect, secondRect, thirdRect] = fields.map((f) => f.getBoundingClientRect());
            expect(firstRect.width, `${ctxLabel}: 1+2 full-span first field`).toBeGreaterThan(
              secondRect.width * 1.5,
            );
            expect(
              Math.abs(secondRect.top - thirdRect.top),
              `${ctxLabel}: 1+2 paired second row`,
            ).toBeLessThanOrEqual(2);
            expect(secondRect.top, `${ctxLabel}: second row below first`).toBeGreaterThanOrEqual(
              firstRect.bottom - 1,
            );
          } else if (width === 1280) {
            expectGridColumns(curvesGrid, 2, `${ctxLabel} curves`);
            expectGridColumns(fieldsGrid, 3, `${ctxLabel} fields`);
          }

          expect(getComputedStyle(requireEl(root, ".us-num-inner", ctxLabel)).alignItems).toBe(
            "center",
          );
          const sampleNumInput = requireEl<HTMLInputElement>(root, "input.us-num-input", ctxLabel);
          const numInputRect = sampleNumInput.getBoundingClientRect();
          expect(numInputRect.width, `${ctxLabel} input width >= 24px`).toBeGreaterThanOrEqual(24);
          expect(numInputRect.height, `${ctxLabel} input height >= 24px`).toBeGreaterThanOrEqual(
            24,
          );

          if (rtl) {
            const rtlExternalIcon = requireEl(
              extFootnoteLink,
              'ha-icon[icon="mdi:open-in-new"]',
              ctxLabel,
            );
            expect(getComputedStyle(rtlExternalIcon).transform).toBe("matrix(-1, 0, 0, 1, 0, 0)");
          }

          // Keyboard Tab focus onto number input shows a visible >= 2px focus ring on .us-num-wrap
          if (width === 760 && !dark) {
            const firstMinus = stepBtns[0];
            expect(firstMinus.disabled).toBe(false);
            const firstWrap = requireEl(root, ".us-num-wrap", ctxLabel);
            const firstInput = requireEl<HTMLInputElement>(
              firstWrap,
              "input.us-num-input",
              ctxLabel,
            );
            firstMinus.focus();
            await userEvent.tab();
            expect(root.activeElement).toBe(firstInput);
            assertVisibleFocusRing(firstWrap, `${ctxLabel} .us-num-wrap`);
          }

          // Verify SVG axis labels and tonal-surface field/dirty/write colors meet WCAG 2.1 AA
          if (width === 360 && !rtl) {
            const mode = dark ? "Dark" : "Light";

            const curveWrap = requireEl(root, ".us-curve-wrap", ctxLabel);
            const curveBg = resolveColorOver(getComputedStyle(curveWrap).backgroundColor, cardBg);
            const svgLabelFill = resolveColorOver(
              getComputedStyle(requireEl<SVGTextElement>(curveWrap, ".us-svg-label", ctxLabel))
                .fill,
              curveBg,
            );
            expect(
              contrastRatio(svgLabelFill, curveBg),
              `${mode} .us-svg-label`,
            ).toBeGreaterThanOrEqual(4.5);

            const dirtyField = requireEl(root, ".us-field.is-dirty", ctxLabel);
            const dirtyFieldBg = resolveColorOver(
              getComputedStyle(dirtyField).backgroundColor,
              cardBg,
            );
            const fieldLabelFg = resolveColorOver(
              getComputedStyle(requireEl(dirtyField, ".us-field-label", ctxLabel)).color,
              dirtyFieldBg,
            );
            expect(
              contrastRatio(fieldLabelFg, dirtyFieldBg),
              `${mode} .us-field-label`,
            ).toBeGreaterThanOrEqual(4.5);

            const fieldFootFg = resolveColorOver(
              getComputedStyle(requireEl(dirtyField, ".us-field-foot", ctxLabel)).color,
              dirtyFieldBg,
            );
            expect(
              contrastRatio(fieldFootFg, dirtyFieldBg),
              `${mode} .us-field-foot`,
            ).toBeGreaterThanOrEqual(4.5);

            const dirtyDotRgb = resolveColorOver(
              getComputedStyle(requireEl(dirtyField, ".us-dirty-dot", ctxLabel)).backgroundColor,
              dirtyFieldBg,
            );
            expect(
              contrastRatio(dirtyDotRgb, dirtyFieldBg),
              `${mode} .us-dirty-dot`,
            ).toBeGreaterThanOrEqual(3.0);

            const confirmedRgb = resolveColorOver(
              getComputedStyle(requireEl(dirtyField, ".us-write-tag.is-confirmed", ctxLabel)).color,
              dirtyFieldBg,
            );
            expect(
              contrastRatio(confirmedRgb, dirtyFieldBg),
              `${mode} .us-write-tag.is-confirmed`,
            ).toBeGreaterThanOrEqual(3.0);

            const humDisclosure = requireEl(
              root,
              '.us-disclosure-btn[data-curve="humidity"]',
              ctxLabel,
            );
            const humDiscBg = resolveColorOver(
              getComputedStyle(humDisclosure).backgroundColor,
              cardBg,
            );
            const curveIconRgb = resolveColorOver(
              getComputedStyle(requireEl(humDisclosure, ".us-curve-icon", ctxLabel)).color,
              humDiscBg,
            );
            expect(
              contrastRatio(curveIconRgb, humDiscBg),
              `${mode} humidity .us-curve-icon`,
            ).toBeGreaterThanOrEqual(3.0);

            const unitChip = requireEl(root, ".us-unit-name", ctxLabel);
            const unitChipBg = resolveColorOver(getComputedStyle(unitChip).backgroundColor, cardBg);
            const unitChipFg = resolveColorOver(getComputedStyle(unitChip).color, unitChipBg);
            expect(
              contrastRatio(unitChipFg, unitChipBg),
              `${mode} .us-unit-name`,
            ).toBeGreaterThanOrEqual(4.5);
          }
        },
      );
    }
  });

  it("meltem-unit-settings-card handles hidden badges, boundary curves, write-status tooltip, German 230V inputs, and invalid hover cleanly", async () => {
    // Hidden unit/profile badges and non-admin disabled external input render cleanly without overflow at 360px & 1280px
    for (const width of [360, 1280] as const) {
      const ctxLabel = `unit-settings hidden-badge@${width}`;
      await withMountedCard<MeltemUnitSettingsCard>(
        {
          tag: "mv-browser-unit-settings-card",
          width,
          height: 900,
          config: {
            unit: "slave_2",
            show_header: true,
            show_unit_badge: false,
            show_profile_badge: false,
          },
          hass: makeBrowserHass(
            makeBrowserUnitSettingsPayload({
              device_url: null,
              operation_mode: "manual",
              supports_co2_control: false,
              co2_extract_air: null,
              co2_settings: [],
            }),
          ),
          waitForSelector: ".mv-card-header",
        },
        ({ haCard, root }) => {
          expect(requireEl(root, ".mv-card-title", ctxLabel).textContent?.trim()).toBe(
            "Sensorregelung",
          );
          expect(root.querySelector(".us-unit-name")).toBeNull();
          expect(root.querySelector(".us-header-meta")).toBeNull();
          expect(root.querySelector(".us-ext-footnote")).toBeNull();
          expect(root.querySelector('[data-section="external_input"]')).toBeNull();
          assertNoOverflow(haCard, ctxLabel);
        },
      );
    }

    // Boundary curve values (start === rampEnd, loPct === hiPct, live at edges, wide CO2 trigger)
    // keep every SVG label inside the plot viewBox with zero overlap at 360px mobile.
    const baseSettings = makeBrowserUnitSettingsPayload();
    const boundaryPayload = makeBrowserUnitSettingsPayload({
      humidity_extract_air: 35,
      co2_extract_air: 1600,
      humidity_settings: [
        {
          ...baseSettings.humidity_settings[0],
          value: 95,
          write_status: "mismatch",
          write_status_detail: "Readback differed from target.",
        },
        { ...baseSettings.humidity_settings[1], value: 100 },
        { ...baseSettings.humidity_settings[2], value: 100 },
      ],
      co2_settings: [
        { ...baseSettings.co2_settings[0], value: 1080 },
        ...baseSettings.co2_settings.slice(1),
      ],
      external_input_enabled: true,
      external_input_settings: baseSettings.external_input_settings.map((field, idx) => ({
        ...field,
        entity_id: `number.living_ext_${idx}`,
        enabled: true,
        value: idx === 0 ? 100 : 240,
      })),
    });

    await withMountedCard<MeltemUnitSettingsCard>(
      {
        tag: "mv-browser-unit-settings-card",
        width: 360,
        height: 900,
        config: { unit: "slave_2", default_expand_curves: true },
        hass: makeBrowserHass(boundaryPayload, "de"),
        waitForSelector: ".us-curve-svg",
      },
      async ({ card, haCard, root, cardBg }) => {
        const ctxLabel = "unit-settings boundary@360";
        expect(requireEl(root, ".mv-card-title", ctxLabel).textContent?.trim()).toBe(
          "Sensorregelung & Steuereingang",
        );
        assertNoOverflow(haCard, ctxLabel);

        const svgs = requireAll<SVGSVGElement>(root, ".us-curve-svg", ctxLabel, 2);
        // Humidity collapses identical min/max=100% into a single level label; CO2 keeps both.
        assertCurveSvgLayout(svgs[0], `${ctxLabel} humidity`, {
          expectedLevelCount: 1,
          minXLabels: 2,
          expectLiveDot: true,
        });
        assertCurveSvgLayout(svgs[1], `${ctxLabel} co2`, {
          expectedLevelCount: 2,
          minXLabels: 2,
          expectLiveDot: true,
        });

        // Write-status tooltip keeps >= 24px hitbox clearing stepper buttons and opens in the Top Layer without section z-index hacks
        const writeTip = requireEl<MeltemTooltip>(root, "mv-tooltip.us-write-tip", ctxLabel);
        const writeTipRoot = requireShadow(writeTip, `${ctxLabel} write-tip`);
        const writeTipBtn = requireEl<HTMLButtonElement>(
          writeTipRoot,
          "button",
          `${ctxLabel} write-tip`,
        );
        const tipField = requireClosest(writeTip, ".us-field", ctxLabel);
        const stepBtnsInField = requireAll<HTMLButtonElement>(
          tipField,
          ".us-step-btn",
          ctxLabel,
          2,
        );
        const tipBtnRect = writeTipBtn.getBoundingClientRect();
        expect(tipBtnRect.width, "write-tip hitbox width >= 24px").toBeGreaterThanOrEqual(24);
        expect(tipBtnRect.height, "write-tip hitbox height >= 24px").toBeGreaterThanOrEqual(24);
        for (const btn of stepBtnsInField) {
          expect(tipBtnRect.top, "write-tip hitbox clears stepper button").toBeGreaterThanOrEqual(
            btn.getBoundingClientRect().bottom + 0.5,
          );
        }

        const tipSection = requireClosest(writeTip, ".us-section", ctxLabel);
        const writeTipBubble = requireEl<HTMLElement>(
          writeTipRoot,
          "#mv-tip-bubble",
          `${ctxLabel} write-tip bubble`,
        );
        writeTipBtn.click();
        await writeTip.updateComplete;
        expect(writeTipBubble.matches(":popover-open")).toBe(true);
        expect(getComputedStyle(tipSection).zIndex).toBe("auto");
        writeTipBtn.click();
        await writeTip.updateComplete;
        expect(writeTipBubble.matches(":popover-open")).toBe(false);

        // German 230V external input fields (240 Min.) fit 360px 1+2 grid even while focused
        requireAll<HTMLButtonElement>(root, ".us-disclosure-btn", ctxLabel, 3);
        requireEl<HTMLButtonElement>(
          root,
          '.us-disclosure-btn[data-section="external_input"]',
          ctxLabel,
        ).click();
        await card.updateComplete;
        const extInputs = requireAll<HTMLInputElement>(
          root,
          '[id$="-ext-body"] input.us-num-input',
          ctxLabel,
          3,
        );
        const extUnits = requireAll(root, '[id$="-ext-body"] .us-num-unit', ctxLabel, 3).map((u) =>
          u.textContent?.trim(),
        );
        expect(extUnits).toContain("Min.");
        extInputs[1].focus();
        await card.updateComplete;
        assertNoOverflow(haCard, `${ctxLabel} external-input focused`);
        for (const el of requireAll(
          root,
          '[id$="-ext-body"] .us-field, [id$="-ext-body"] .us-stepper, [id$="-ext-body"] .us-num-wrap',
          ctxLabel,
          9,
        )) {
          assertNoOverflow(el, `${ctxLabel} external-input field`);
        }

        // Invalid curve disclosure preserves its red error tint and inset ring on hover (never turns blue)
        const humStartInput = requireEl<HTMLInputElement>(root, "input.us-num-input", ctxLabel);
        humStartInput.value = "96";
        humStartInput.dispatchEvent(new Event("change", { bubbles: true }));
        await card.updateComplete;
        const invalidDisc = requireEl<HTMLButtonElement>(
          root,
          '.us-disclosure-btn[data-curve="humidity"]',
          ctxLabel,
        );
        expect(invalidDisc.classList.contains("is-invalid")).toBe(true);
        for (const anim of invalidDisc.getAnimations()) {
          anim.finish();
        }
        const restDiscBg = resolveColorOver(getComputedStyle(invalidDisc).backgroundColor, cardBg);
        try {
          await userEvent.hover(invalidDisc);
          await expect
            .poll(() => {
              for (const anim of invalidDisc.getAnimations()) {
                anim.finish();
              }
              return resolveColorOver(getComputedStyle(invalidDisc).backgroundColor, cardBg);
            })
            .not.toEqual(restDiscBg);
          const hoveredStyle = getComputedStyle(invalidDisc);
          const hoveredBg = resolveColorOver(hoveredStyle.backgroundColor, cardBg);
          expect(hoveredBg[0], `${ctxLabel}: hovered invalid bg stays red-tinted`).toBeGreaterThan(
            hoveredBg[1] + 20,
          );
          expect(hoveredBg[0], `${ctxLabel}: hovered invalid bg stays red-tinted`).toBeGreaterThan(
            hoveredBg[2] + 20,
          );
          expect(hoveredStyle.boxShadow, `${ctxLabel}: invalid inset ring kept on hover`).toContain(
            "inset",
          );
          const ringColorMatch = hoveredStyle.boxShadow.match(
            /(?:rgba?\([^)]+\)|color\([^)]+\)|#[0-9a-f]{3,8})/i,
          );
          expect(ringColorMatch, `${ctxLabel}: invalid inset ring color`).not.toBeNull();
          if (ringColorMatch) {
            const ringRgb = resolveColorOver(ringColorMatch[0], cardBg);
            expect(ringRgb[0], `${ctxLabel}: invalid ring stays red-tinted`).toBeGreaterThan(
              ringRgb[1] + 60,
            );
            expect(ringRgb[0], `${ctxLabel}: invalid ring stays red-tinted`).toBeGreaterThan(
              ringRgb[2] + 60,
            );
          }
        } finally {
          await userEvent.unhover(invalidDisc);
        }

        const invalidNumWrap = requireEl(root, ".us-field.is-invalid .us-num-wrap", ctxLabel);
        const validNumWrap = requireEl(root, ".us-field:not(.is-invalid) .us-num-wrap", ctxLabel);
        const invalidBorderRgb = resolveColorOver(
          getComputedStyle(invalidNumWrap).borderTopColor,
          cardBg,
        );
        const validBorderRgb = resolveColorOver(
          getComputedStyle(validNumWrap).borderTopColor,
          cardBg,
        );
        expect(invalidBorderRgb).not.toEqual(validBorderRgb);
        expect(invalidBorderRgb[0], `${ctxLabel}: invalid border stays red-tinted`).toBeGreaterThan(
          invalidBorderRgb[1] + 60,
        );
        expect(invalidBorderRgb[0], `${ctxLabel}: invalid border stays red-tinted`).toBeGreaterThan(
          invalidBorderRgb[2] + 60,
        );
      },
    );
  });

  it("meltem-filter-maintenance-card renders without overflow, with vertical alignment, touch hitboxes, and RTL chevron flip", async () => {
    const sampleFilters = makeBrowserFilterPayload();

    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, true, false],
      [360, false, true],
      [760, false, true],
      [1280, false, false],
    ] as const) {
      const ctxLabel = `filters@${width}${dark ? " dark" : ""}${rtl ? " rtl" : ""}`;
      await withMountedCard<MeltemFilterMaintenanceCard>(
        {
          tag: "mv-browser-filter-maintenance-card",
          width,
          height: 900,
          dark,
          rtl,
          config: { show_header: true, room_navigation_enabled: true },
          hass: makeBrowserHass(sampleFilters),
          waitForSelector: ".fm-filter-list",
        },
        ({ haCard, root, cardBg }) => {
          assertNoOverflow(haCard, ctxLabel);
          const headerBadge = requireEl(root, ".mv-icon-badge.is-error", ctxLabel);
          expect(
            resolveColorOver(getComputedStyle(headerBadge).backgroundColor, cardBg),
          ).not.toEqual(cardBg);

          // Mixed profiles keep row profile tags visible at every viewport width
          const profileTags = requireAll(root, ".fm-profile-tag", ctxLabel, 2);
          for (const tag of profileTags) {
            expect(getComputedStyle(tag).display).not.toBe("none");
          }

          // Due row uses semantic error pill with 100% alert bar; healthy row uses single-line readout and elapsed-runtime bar ((365-142)/365 -> 61%)
          const dueStatus = requireEl(root, '.fm-filter-status[data-urgency="due"]', ctxLabel);
          expect(dueStatus.classList.contains("mv-chip")).toBe(true);
          expect(dueStatus.classList.contains("is-error")).toBe(true);
          const okStatus = requireEl(root, '.fm-filter-status[data-urgency="ok"]', ctxLabel);
          expect(okStatus.classList.contains("fm-status-readout")).toBe(true);
          expect(okStatus.classList.contains("mv-chip")).toBe(false);
          requireEl(okStatus, ".fm-status-primary", ctxLabel);
          requireEl(okStatus, ".fm-status-secondary", ctxLabel);

          const bars = requireAll(root, '.fm-bar-track[role="progressbar"]', ctxLabel, 2);
          expect(bars[0].getAttribute("aria-valuenow")).toBe("100");
          expect(bars[1].getAttribute("aria-valuenow")).toBe("61");

          if (width === 1280) {
            const filterTop = requireEl(root, ".fm-filter-top", ctxLabel);
            const nameBtn = requireEl(filterTop, ".fm-filter-name-btn", ctxLabel);
            const nameText = requireEl(nameBtn, ".fm-filter-name-text", ctxLabel);
            const drillIcon = requireEl(nameBtn, ".mv-drill-icon", ctxLabel);
            const statusChip = requireEl(filterTop, ".fm-filter-status", ctxLabel);
            expect(getComputedStyle(nameBtn).alignItems).toBe("center");
            const textMid = verticalMid(nameText.getBoundingClientRect());
            expect(
              Math.abs(textMid - verticalMid(drillIcon.getBoundingClientRect())),
            ).toBeLessThanOrEqual(2);
            expect(
              Math.abs(textMid - verticalMid(statusChip.getBoundingClientRect())),
            ).toBeLessThanOrEqual(2);
          }

          if (width === 360 && !dark && !rtl) {
            assertTouchTargets(
              root,
              "button.mv-chip, button.fm-status-readout, .fm-filter-name-btn, .fm-meta-link",
              ctxLabel,
              6,
            );
          }

          if (rtl) {
            const rtlDrillIcon = requireEl(
              root,
              '.fm-filter-name-btn .mv-drill-icon[icon="mdi:chevron-right"]',
              ctxLabel,
            );
            expect(getComputedStyle(rtlDrillIcon).transform).toBe("matrix(-1, 0, 0, 1, 0, 0)");
          }

          // Progress track stays visibly delineated from the card surface in both Light & Dark themes
          const trackStyle = getComputedStyle(requireEl(root, ".fm-bar-track", ctxLabel));
          expect(resolveColorOver(trackStyle.backgroundColor, cardBg)).not.toEqual(cardBg);
        },
      );
    }

    // Uniform single-profile installations hide redundant per-row profile tags
    const uniformFilters = makeBrowserFilterPayload({
      filters: sampleFilters.filters.map((item) => ({ ...item, profile_label: "M-WRG-II (-FC)" })),
    });
    await withMountedCard<MeltemFilterMaintenanceCard>(
      {
        tag: "mv-browser-filter-maintenance-card",
        width: 360,
        height: 900,
        config: { show_header: true, room_navigation_enabled: true },
        hass: makeBrowserHass(uniformFilters),
        waitForSelector: ".fm-filter-list",
      },
      ({ haCard, root }) => {
        expect(root.querySelectorAll(".fm-profile-tag")).toHaveLength(0);
        assertNoOverflow(haCard, "filters uniform-profile@360");
      },
    );
  });

  it("meltem-filter-maintenance-card matches polymorphic link/button heights, wraps long names, and shows keyboard focus rings", async () => {
    const sampleFilters = makeBrowserFilterPayload();
    const edgePayload = makeBrowserFilterPayload({
      filters: [
        {
          ...sampleFilters.filters[0],
          name: "Hauswirtschaftsraum_Obergeschoss_Nordseite",
          profile_label: "M-WRG-II (-F/-CO2)",
          fan_motor_hours_entity_id: null,
        },
        sampleFilters.filters[1],
      ],
    });

    for (const width of [360, 440] as const) {
      const ctxLabel = `filters edge@${width}`;
      const linkHeight = await withMountedCard<MeltemFilterMaintenanceCard, number>(
        {
          tag: "mv-browser-filter-maintenance-card",
          width,
          height: 900,
          config: { show_header: true, room_navigation_enabled: true },
          hass: makeBrowserHass(edgePayload),
          waitForSelector: "a.fm-filter-name-btn",
        },
        async ({ haCard, root }) => {
          assertNoOverflow(haCard, `${ctxLabel} link`);
          const cardRect = haCard.getBoundingClientRect();
          for (const row of requireAll(root, ".fm-filter-row", ctxLabel, 2)) {
            const nameEl = requireEl(row, ".fm-filter-name-btn", `${ctxLabel} row name`);
            const statusEl = requireEl(row, ".fm-filter-status", `${ctxLabel} row status`);
            assertNoOverflow(nameEl, `${ctxLabel} name`);
            assertNoOverflow(statusEl, `${ctxLabel} status`);
            for (const item of [nameEl, statusEl]) {
              const itemRect = item.getBoundingClientRect();
              expect(itemRect.left, `${ctxLabel} stays inside card left`).toBeGreaterThanOrEqual(
                cardRect.left - 0.5,
              );
              expect(itemRect.right, `${ctxLabel} stays inside card right`).toBeLessThanOrEqual(
                cardRect.right + 0.5,
              );
            }
          }

          const linkBtns = requireAll(root, "a.fm-filter-name-btn", ctxLabel, 2);
          const secondLink = linkBtns[1];
          const height = secondLink.getBoundingClientRect().height;
          expect(getComputedStyle(secondLink).boxSizing).toBe("border-box");
          expect(height).toBeGreaterThanOrEqual(28);

          // Mixed interactive hour link + static hour span share the same vertical center on 440px
          if (width === 440) {
            const metaLink = requireEl(root, ".fm-meta-link", ctxLabel);
            const metaSpan = requireEl(root, ".fm-meta-row .fm-meta-static", ctxLabel);
            expect(
              Math.abs(
                verticalMid(metaLink.getBoundingClientRect()) -
                  verticalMid(metaSpan.getBoundingClientRect()),
              ),
            ).toBeLessThanOrEqual(1);

            // Keyboard Tab produces a visible >= 2px focus ring on hour link, name link, and healthy status readout
            linkBtns[0].focus();
            await userEvent.tab();
            await userEvent.tab();
            const focusedMeta = root.activeElement;
            expect(focusedMeta).toBeInstanceOf(HTMLElement);
            if (!(focusedMeta instanceof HTMLElement)) {
              throw new Error(`${ctxLabel}: expected focused .fm-meta-link`);
            }
            expect(focusedMeta.classList.contains("fm-meta-link")).toBe(true);
            assertVisibleFocusRing(focusedMeta, `${ctxLabel} .fm-meta-link`);

            await userEvent.tab();
            expect(root.activeElement).toBe(secondLink);
            assertVisibleFocusRing(secondLink, `${ctxLabel} a.fm-filter-name-btn`);

            await userEvent.tab();
            const focusedReadout = requireEl(
              root,
              'button.fm-status-readout[data-urgency="ok"]',
              ctxLabel,
            );
            expect(root.activeElement).toBe(focusedReadout);
            assertVisibleFocusRing(focusedReadout, `${ctxLabel} button.fm-status-readout`);
          }

          return height;
        },
      );

      await withMountedCard<MeltemFilterMaintenanceCard>(
        {
          tag: "mv-browser-filter-maintenance-card",
          width,
          height: 900,
          config: { show_header: true, room_navigation_enabled: false },
          hass: makeBrowserHass(edgePayload),
          waitForSelector: "button.fm-filter-name-btn",
        },
        ({ haCard, root }) => {
          assertNoOverflow(haCard, `${ctxLabel} standalone`);
          const standaloneBtns = requireAll(root, "button.fm-filter-name-btn", ctxLabel, 2);
          const standaloneBtn = standaloneBtns[1];
          expect(getComputedStyle(standaloneBtn).boxSizing).toBe("border-box");
          expect(
            Math.abs(standaloneBtn.getBoundingClientRect().height - linkHeight),
          ).toBeLessThanOrEqual(0.5);
        },
      );
    }
  });

  it("meltem-system-health-card renders responsive grid columns, aligned KPIs, touch targets, and RTL arrow flip without overflow", async () => {
    const sampleHealth = makeBrowserHealthPayload();

    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, true, false],
      [360, false, true],
      [412, false, false],
      [760, false, false],
      [880, false, false],
      [880, false, true],
      [1280, false, false],
    ] as const) {
      const ctxLabel = `system-health@${width}${dark ? " dark" : ""}${rtl ? " rtl" : ""}`;
      await withMountedCard<MeltemSystemHealthCard>(
        {
          tag: "mv-browser-system-health-card",
          width,
          height: 1100,
          dark,
          rtl,
          config: {
            show_header: true,
            default_expand_diagnostics: true,
            room_navigation_enabled: true,
          },
          hass: makeBrowserHass(sampleHealth),
          waitForSelector: ".sh-kpi-grid",
        },
        async ({ card, haCard, root, cardBg }) => {
          const unitSummaries = requireAll<HTMLButtonElement>(
            root,
            ".sh-unit-summary",
            ctxLabel,
            2,
          );
          // Unhealthy unit is urgency-sorted first, auto-expanded on initial load, and shows its write-issue badge
          expect(requireEl(unitSummaries[0], ".sh-unit-name", ctxLabel).textContent?.trim()).toBe(
            "Badezimmer",
          );
          expect(unitSummaries[0].getAttribute("aria-expanded")).toBe("true");
          const unit0Badges = requireAll(unitSummaries[0], ".sh-unit-right .mv-chip", ctxLabel, {
            min: 2,
          }).map((chip) => chip.textContent?.trim());
          expect(unit0Badges).toContain("Schreibfehler");
          expect(requireEl(unitSummaries[1], ".sh-unit-name", ctxLabel).textContent?.trim()).toBe(
            "Wohnzimmer",
          );
          expect(unitSummaries[1].getAttribute("aria-expanded")).toBe("false");

          // Duplicate RF chips are omitted from unit details (RSSI/age live on .sh-unit-sub)
          expect(
            root.querySelector('#sh-unit-panel-slave_4 ha-icon[icon="mdi:signal-variant"]'),
          ).toBeNull();

          // Expand the healthy unit and open the reset confirm bar
          unitSummaries[1].click();
          requireEl<HTMLButtonElement>(root, ".sh-reset-trigger", ctxLabel).click();
          await card.updateComplete;
          expect(unitSummaries[1].getAttribute("aria-expanded")).toBe("true");
          const unitDetails = requireEl(root, "#sh-unit-panel-slave_2", ctxLabel);
          expect(getComputedStyle(unitDetails).animationName).toBe("mv-panel-in");
          for (const anim of unitDetails.getAnimations()) {
            anim.finish();
          }
          expect(getComputedStyle(unitDetails).transform).toBe("none");
          const resetConfirmBar = requireEl(root, "#sh-reset-confirm-bar", ctxLabel);
          expect(getComputedStyle(resetConfirmBar).animationName).toBe("mv-panel-in");
          for (const anim of resetConfirmBar.getAnimations()) {
            anim.finish();
          }
          expect(getComputedStyle(resetConfirmBar).transform).toBe("none");

          assertNoOverflow(haCard, ctxLabel);
          for (const el of requireAll(
            root,
            ".sh-unit-summary, .sh-group-row, .sh-write-row",
            ctxLabel,
            { min: 4 },
          )) {
            assertNoOverflow(el, `${ctxLabel} row`);
          }
          const headerBadge = requireEl(root, ".mv-icon-badge.is-warn", ctxLabel);
          expect(
            resolveColorOver(getComputedStyle(headerBadge).backgroundColor, cardBg),
          ).not.toEqual(cardBg);

          const openChevron = requireEl(root, ".mv-disclosure-btn .sh-chevron.open", ctxLabel);
          expect(openChevron.getBoundingClientRect().width).toBe(18);
          expect(openChevron.getBoundingClientRect().height).toBe(18);
          expect(getComputedStyle(openChevron).transform).toBe("matrix(-1, 0, 0, -1, 0, 0)");

          const shWrap = requireEl(root, ".sh-wrap", ctxLabel);
          const kpiGrid = requireEl(root, ".sh-kpi-grid", ctxLabel);
          // Uptime is combined into the Last Answer KPI tile rather than rendered as a separate chip
          const gwTiles = requireAll(kpiGrid, ".mv-kpi-tile", ctxLabel, 4);
          expect(requireEl(gwTiles[3], ".sh-kpi-sub", ctxLabel).textContent?.trim()).toContain(
            "14,2",
          );
          expect(
            root.querySelector('.sh-col-gateway ha-icon[icon="mdi:timer-outline"]'),
          ).toBeNull();

          const groupGrid = requireEl(root, ".sh-group-grid", ctxLabel);
          const cumGrid = requireEl(root, ".sh-cum-grid", ctxLabel);
          const shFooter = requireEl(root, ".sh-footer", ctxLabel);
          const linksFooter = requireEl(shFooter, ".sh-links-footer", ctxLabel);
          const supportFooter = requireEl(shFooter, ".sh-support-footer", ctxLabel);

          const reportIssueLink = requireEl<HTMLAnchorElement>(
            linksFooter,
            "a.sh-report-issue-link",
            `${ctxLabel} report issue link`,
          );
          expect(reportIssueLink.getAttribute("target")).toBe("_blank");
          expect(reportIssueLink.getAttribute("rel")).toBe("noopener noreferrer");
          expect(reportIssueLink.getAttribute("href")).toMatch(/^https:\/\/github\.com\//);
          const reportRect = reportIssueLink.getBoundingClientRect();
          expect(reportRect.width, `${ctxLabel} report link width >= 24px`).toBeGreaterThanOrEqual(
            24,
          );
          expect(
            reportRect.height,
            `${ctxLabel} report link height >= 24px`,
          ).toBeGreaterThanOrEqual(24);
          assertNoOverflow(reportIssueLink, `${ctxLabel} report issue link`);

          assertNoOverflow(shFooter, `${ctxLabel} footer`);
          assertNoOverflow(supportFooter, `${ctxLabel} support footer`);
          expect(getComputedStyle(shFooter).borderTopWidth, `${ctxLabel} footer divider`).toBe(
            "1px",
          );
          expect(
            getComputedStyle(linksFooter).borderTopWidth,
            `${ctxLabel} quick links must not duplicate top divider`,
          ).toBe("0px");
          expect(
            getComputedStyle(supportFooter).borderTopWidth,
            `${ctxLabel} support footer separated from admin quick links`,
          ).toBe("1px");

          const extLinks = requireAll<HTMLAnchorElement>(
            supportFooter,
            "a.mv-ext-link",
            `${ctxLabel} support links`,
            2,
          );
          const supportPrefix = requireEl(supportFooter, ".sh-support-prefix", ctxLabel);
          const cardRect = haCard.getBoundingClientRect();
          const prefixRect = supportPrefix.getBoundingClientRect();
          const focusRingExtent = 3; // 2px focus outline + 1px outline-offset
          const extRects: DOMRect[] = [];
          for (const [idx, link] of extLinks.entries()) {
            const linkLabel = `${ctxLabel} ext-link#${idx}`;
            const linkRect = link.getBoundingClientRect();
            extRects.push(linkRect);
            expect(linkRect.width, `${linkLabel} width >= 24px`).toBeGreaterThanOrEqual(24);
            expect(linkRect.height, `${linkLabel} height >= 24px`).toBeGreaterThanOrEqual(24);
            expect(
              linkRect.left - focusRingExtent,
              `${linkLabel} left focus ring inside card`,
            ).toBeGreaterThanOrEqual(cardRect.left - 0.5);
            expect(
              linkRect.right + focusRingExtent,
              `${linkLabel} right focus ring inside card`,
            ).toBeLessThanOrEqual(cardRect.right + 0.5);
            expect(
              linkRect.bottom + focusRingExtent,
              `${linkLabel} bottom focus ring inside card`,
            ).toBeLessThanOrEqual(cardRect.bottom + 0.5);

            const textSpan = requireEl<HTMLSpanElement>(link, "span", linkLabel);
            const extIcon = requireEl<HTMLElement>(link, "ha-icon.mv-ext-link-icon", linkLabel);
            const spanRect = textSpan.getBoundingClientRect();
            const iconRect = extIcon.getBoundingClientRect();
            expect(iconRect.width, `${linkLabel} icon width`).toBe(12);
            expect(iconRect.height, `${linkLabel} icon height`).toBe(12);
            expect(
              Math.abs(verticalMid(spanRect) - verticalMid(iconRect)),
              `${linkLabel} text/icon vertical mid alignment <= 1.5px`,
            ).toBeLessThanOrEqual(1.5);
            // Text and icon must stay on the same single line in reading order.
            expect(
              Math.abs(spanRect.top - iconRect.top),
              `${linkLabel} text and icon share one line`,
            ).toBeLessThan(Math.max(spanRect.height, iconRect.height));
            expect(spanRect.height, `${linkLabel} label stays single-line`).toBeLessThanOrEqual(24);
            if (rtl) {
              expect(iconRect.right, `${linkLabel} icon precedes text in RTL`).toBeLessThanOrEqual(
                spanRect.left + 0.5,
              );
              expect(getComputedStyle(extIcon).transform, `${linkLabel} RTL icon mirror`).toBe(
                "matrix(-1, 0, 0, 1, 0, 0)",
              );
            } else {
              expect(iconRect.left, `${linkLabel} icon follows text in LTR`).toBeGreaterThanOrEqual(
                spanRect.right - 0.5,
              );
            }
          }
          // Support link hitboxes must never overlap each other (horizontal or wrapped vertical).
          const [firstLinkRect, secondLinkRect] = extRects;
          const linksSeparatedHorizontally = rtl
            ? secondLinkRect.right <= firstLinkRect.left - 0.5
            : secondLinkRect.left >= firstLinkRect.right - 0.5;
          const linksSeparatedVertically = secondLinkRect.top >= firstLinkRect.bottom - 0.5;
          expect(
            linksSeparatedHorizontally || linksSeparatedVertically,
            `${ctxLabel} support link hitboxes must not overlap`,
          ).toBe(true);
          // Focus ring around the first support link must clear the prefix without overlapping text.
          if (firstLinkRect.top >= prefixRect.bottom - 0.5) {
            expect(
              firstLinkRect.top - prefixRect.bottom,
              `${ctxLabel} wrapped support link clears prefix focus ring`,
            ).toBeGreaterThanOrEqual(focusRingExtent - 0.5);
          } else {
            const inlineGap = rtl
              ? prefixRect.left - firstLinkRect.right
              : firstLinkRect.left - prefixRect.right;
            expect(
              inlineGap,
              `${ctxLabel} inline support link clears prefix focus ring`,
            ).toBeGreaterThanOrEqual(focusRingExtent - 0.5);
          }

          if (width === 760) {
            expect(getComputedStyle(shWrap).display).toBe("flex");
            expectGridColumns(kpiGrid, 4, `${ctxLabel} kpi`);
          }

          if (width === 880) {
            expectGridColumns(shWrap, 2, `${ctxLabel} wrap`);
            expectGridColumns(kpiGrid, 2, `${ctxLabel} kpi`);
            expectGridColumns(groupGrid, 1, `${ctxLabel} groups`);
            expectGridColumns(cumGrid, 2, `${ctxLabel} cumulative`);
            expect(
              Math.abs(
                shFooter.getBoundingClientRect().width - shWrap.getBoundingClientRect().width,
              ),
              `${ctxLabel} .sh-footer spans full 2-column grid`,
            ).toBeLessThanOrEqual(1);
            for (const tile of requireAll(root, ".mv-kpi-tile", ctxLabel, { min: 9 })) {
              assertNoOverflow(tile, `${ctxLabel} tile`);
            }
          }

          if (width === 1280) {
            expectGridColumns(shWrap, 2, `${ctxLabel} wrap`);
            expectGridColumns(kpiGrid, 4, `${ctxLabel} kpi`);
            expectGridColumns(groupGrid, 2, `${ctxLabel} groups`);
            expectGridColumns(cumGrid, 3, `${ctxLabel} cumulative`);
            expect(
              Math.abs(
                shFooter.getBoundingClientRect().width - shWrap.getBoundingClientRect().width,
              ),
              `${ctxLabel} .sh-footer spans full 2-column grid`,
            ).toBeLessThanOrEqual(1);

            const gwKpiVals = requireAll(kpiGrid, ".mv-kpi-val", ctxLabel, 4);
            const firstValTop = gwKpiVals[0].getBoundingClientRect().top;
            for (const valEl of gwKpiVals.slice(1)) {
              expect(Math.abs(valEl.getBoundingClientRect().top - firstValTop)).toBeLessThanOrEqual(
                2,
              );
            }

            const gwHeadChips = requireAll(root, ".sh-gateway-head-badges .mv-chip", ctxLabel, 2);
            expect(
              Math.abs(
                gwHeadChips[0].getBoundingClientRect().height -
                  gwHeadChips[1].getBoundingClientRect().height,
              ),
            ).toBeLessThanOrEqual(2);
          }

          if (width === 360 && !dark && !rtl) {
            assertTouchTargets(root, "button, a[href]", ctxLabel, 7);

            const cancelBtn = requireEl(root, ".sh-confirm-cancel", ctxLabel);
            const submitBtn = requireEl(root, ".sh-confirm-submit", ctxLabel);
            expect(resolveColorOver(getComputedStyle(cancelBtn).backgroundColor, cardBg)).toEqual(
              cardBg,
            );
            expect(
              resolveColorOver(getComputedStyle(submitBtn).backgroundColor, cardBg),
            ).not.toEqual(cardBg);

            const writesList = requireEl(root, ".sh-writes-list", ctxLabel);
            const writesHead = writesList.previousElementSibling;
            expect(writesHead).toBeInstanceOf(HTMLElement);
            if (!(writesHead instanceof HTMLElement)) {
              throw new Error(`${ctxLabel}: expected .sh-subhead before .sh-writes-list`);
            }
            expect(writesHead.classList.contains("sh-subhead")).toBe(true);
            expect(
              writesList.getBoundingClientRect().top - writesHead.getBoundingClientRect().bottom,
            ).toBeGreaterThanOrEqual(5);

            // Collapse the auto-expanded first unit so Tab moves directly to the second unit summary
            unitSummaries[0].click();
            await card.updateComplete;
            expect(unitSummaries[0].getAttribute("aria-expanded")).toBe("false");
            unitSummaries[0].focus();
            await userEvent.tab();
            expect(root.activeElement).toBe(unitSummaries[1]);
            assertVisibleFocusRing(unitSummaries[1], `${ctxLabel} .sh-unit-summary`, "-2px");

            // Tabbing from the last admin quick link lands on the first support link with a visible focus ring.
            const adminQuickLinks = requireAll<HTMLAnchorElement>(
              linksFooter,
              "a[href]",
              ctxLabel,
              { min: 1 },
            );
            adminQuickLinks.at(-1)?.focus();
            await userEvent.tab();
            expect(root.activeElement).toBe(extLinks[0]);
            assertVisibleFocusRing(extLinks[0], `${ctxLabel} .mv-ext-link`, "1px");
          }

          if (rtl && width === 880) {
            const arrowIcon = requireEl(
              root,
              '.sh-detail-actions ha-icon[icon="mdi:arrow-right"]',
              ctxLabel,
            );
            expect(getComputedStyle(arrowIcon).transform).toBe("matrix(-1, 0, 0, 1, 0, 0)");
          }
        },
      );
    }

    // Disabling show_support_links hides the support row while preserving admin links (and removes .sh-footer for non-admins).
    await withMountedCard<MeltemSystemHealthCard>(
      {
        tag: "mv-browser-system-health-card",
        width: 360,
        height: 1100,
        config: { show_header: true, show_support_links: false },
        hass: makeBrowserHass(sampleHealth),
        waitForSelector: ".sh-footer",
      },
      ({ haCard, root }) => {
        expect(root.querySelector(".sh-links-footer")).not.toBeNull();
        expect(root.querySelector(".sh-support-footer")).toBeNull();
        assertNoOverflow(haCard, "system-health show_support_links=false admin@360");
      },
    );

    // Non-admin with disabled cumulative diagnostics & show_support_links=false omits self-test, report-issue, and footer completely.
    await withMountedCard<MeltemSystemHealthCard>(
      {
        tag: "mv-browser-system-health-card",
        width: 360,
        height: 1100,
        config: { show_header: true, show_support_links: false },
        hass: makeBrowserHass(
          makeBrowserHealthPayload({
            integration_url: null,
            repairs_url: null,
            issue_report_url: null,
            self_test: null,
            gateway: { ...sampleHealth.gateway!, device_url: null },
            cumulative: makeSystemHealthCumulative({ any_enabled: false }),
          }),
        ),
        waitForSelector: ".sh-kpi-grid",
      },
      ({ haCard, root }) => {
        expect(root.querySelector(".sh-disclosure")).toBeNull();
        expect(root.querySelector(".sh-selftest-toggle")).toBeNull();
        expect(root.querySelector(".sh-report-issue-link")).toBeNull();
        expect(root.querySelector(".sh-footer")).toBeNull();
        expect(root.querySelector(".sh-support-footer")).toBeNull();
        assertNoOverflow(haCard, "system-health show_support_links=false non-admin@360");
      },
    );

    // Non-admin with default show_support_links still renders the full-width footer divider + support row without admin quick links or self-test.
    await withMountedCard<MeltemSystemHealthCard>(
      {
        tag: "mv-browser-system-health-card",
        width: 880,
        height: 1100,
        config: { show_header: true },
        hass: makeBrowserHass(
          makeBrowserHealthPayload({
            integration_url: null,
            repairs_url: null,
            issue_report_url: null,
            self_test: null,
            gateway: { ...sampleHealth.gateway!, device_url: null },
          }),
        ),
        waitForSelector: ".sh-footer",
      },
      ({ haCard, root }) => {
        const shWrap = requireEl(root, ".sh-wrap", "non-admin@880");
        const shFooter = requireEl(root, ".sh-footer", "non-admin@880");
        const supportFooter = requireEl(shFooter, ".sh-support-footer", "non-admin@880");
        expect(root.querySelector(".sh-links-footer")).toBeNull();
        expect(root.querySelector(".sh-report-issue-link")).toBeNull();
        expect(root.querySelector(".sh-selftest-toggle")).toBeNull();
        expect(getComputedStyle(shFooter).borderTopWidth).toBe("1px");
        expect(
          getComputedStyle(supportFooter).borderTopWidth,
          "non-admin@880 support footer must not duplicate .sh-footer divider",
        ).toBe("0px");
        expect(
          Math.abs(shFooter.getBoundingClientRect().width - shWrap.getBoundingClientRect().width),
          "non-admin@880 .sh-footer spans full 2-column grid",
        ).toBeLessThanOrEqual(1);
        assertNoOverflow(haCard, "system-health show_support_links=default non-admin@880");
      },
    );
  });

  it("meltem-system-health-card handles long names, unsupported read groups, custom write keys, and 480px grid boundary cleanly", async () => {
    const sampleHealth = makeBrowserHealthPayload();
    const edgeHealth = makeBrowserHealthPayload({
      units: [
        {
          ...sampleHealth.units[1],
          name: "Hauswirtschaftsraum_Obergeschoss_Nordseite",
          read_groups: [
            makeSystemHealthReadGroup({
              group: "rf_last_seen",
              stale: null,
              consecutive_failures: 1,
              last_successful_read: null,
              last_attempt: "2026-12-22T19:59:30Z",
              last_error: "IllegalDataAddressException_RegisterBlock43000",
            }),
            sampleHealth.units[1].read_groups[0],
          ],
          recent_writes: [
            makeSystemHealthWriteItem({
              write_key: "control_setting:very_long_custom_register_identifier_without_spaces",
              status: "failed",
              last_error: "ModbusGatewayBusyError_RetryExhaustedAfter3Attempts",
            }),
          ],
          entities: {
            connectivity: "binary_sensor.bath_conn",
            last_successful_update: "sensor.bath_updated",
          },
        },
      ],
    });

    for (const width of [360, 528] as const) {
      const ctxLabel = `system-health edge@${width}`;
      await withMountedCard<MeltemSystemHealthCard>(
        {
          tag: "mv-browser-system-health-card",
          width,
          height: 1100,
          config: { show_header: true, room_navigation_enabled: true },
          hass: makeBrowserHass(edgeHealth),
          waitForSelector: ".sh-unit-summary",
        },
        async ({ haCard, root, cardBg }) => {
          // Faulted/offline unit is auto-expanded on initial load without requiring a click
          const summaryBtn = requireEl<HTMLButtonElement>(root, ".sh-unit-summary", ctxLabel);
          expect(summaryBtn.getAttribute("aria-expanded")).toBe("true");

          assertNoOverflow(haCard, ctxLabel);
          for (const el of requireAll(
            root,
            ".sh-unit-summary, .sh-group-row, .sh-write-row",
            ctxLabel,
            { min: 4 },
          )) {
            assertNoOverflow(el, `${ctxLabel} row`);
          }

          const groupGrid = requireEl(root, ".sh-group-grid", ctxLabel);
          expectGridColumns(groupGrid, width === 528 ? 2 : 1, `${ctxLabel} groups`);

          // Duplicate RF chips are omitted from details while neutral & error telemetry chips stay visually separated
          expect(
            root.querySelector('.sh-unit-details ha-icon[icon="mdi:signal-variant"]'),
          ).toBeNull();
          const neutralChip = requireEl(
            root,
            ".sh-unit-details > .sh-chip-row > .mv-chip:not(.is-error):not(.is-warn)",
            ctxLabel,
          );
          const errorChip = requireEl(
            root,
            ".sh-unit-details > .sh-chip-row > .mv-chip.is-error",
            ctxLabel,
          );
          expect(resolveColorOver(getComputedStyle(neutralChip).backgroundColor, cardBg)).toEqual(
            cardBg,
          );
          expect(resolveColorOver(getComputedStyle(errorChip).backgroundColor, cardBg)).not.toEqual(
            cardBg,
          );
        },
      );
    }

    // Verify empty recent_writes is omitted and .sh-groups-toggle chevron rotates cleanly on expand.
    const groupsHealth = makeBrowserHealthPayload({
      units: [
        {
          ...sampleHealth.units[0],
          recent_writes: [],
          read_groups: [
            makeSystemHealthReadGroup({ group: "flow", stale: false, consecutive_failures: 0 }),
            makeSystemHealthReadGroup({
              group: "temperature",
              stale: false,
              consecutive_failures: 0,
            }),
            makeSystemHealthReadGroup({
              group: "humidity",
              stale: false,
              consecutive_failures: 0,
            }),
            makeSystemHealthReadGroup({ group: "co2", stale: false, consecutive_failures: 0 }),
            makeSystemHealthReadGroup({ group: "filter", stale: false, consecutive_failures: 0 }),
          ],
        },
      ],
    });
    await withMountedCard<MeltemSystemHealthCard>(
      {
        tag: "mv-browser-system-health-card",
        width: 528,
        height: 900,
        config: { show_header: true },
        hass: makeBrowserHass(groupsHealth),
        waitForSelector: ".sh-unit-summary",
      },
      async ({ card, root }) => {
        const summaryBtn = requireEl<HTMLButtonElement>(
          root,
          ".sh-unit-summary",
          "sh-groups-toggle",
        );
        expect(summaryBtn.getAttribute("aria-expanded")).toBe("false");
        summaryBtn.click();
        await card.updateComplete;
        expect(root.querySelector(".sh-writes-list")).toBeNull();
        expect(root.querySelector(".sh-unit-details .sh-hint")).toBeNull();

        const toggleBtn = requireEl<HTMLButtonElement>(
          root,
          ".sh-groups-toggle",
          "sh-groups-toggle",
        );
        const chevron = requireEl(toggleBtn, ".mv-disclosure-chevron", "sh-groups-toggle");
        expect(chevron.getAttribute("icon")).toBe("mdi:chevron-down");
        expect(getComputedStyle(chevron).transform).toBe("none");

        toggleBtn.click();
        await card.updateComplete;
        for (const anim of chevron.getAnimations()) {
          anim.finish();
        }
        expect(getComputedStyle(chevron).transform).toBe("matrix(-1, 0, 0, -1, 0, 0)");
      },
    );
  });

  it("meltem-system-health-card renders unit self-test disclosure, WS trigger, running progress, and semantic results table without overflow at 360px and 412px", async () => {
    for (const width of [360, 412] as const) {
      const ctxLabel = `system-health selftest@${width}`;
      const wsCalls: Array<Record<string, unknown>> = [];
      const idlePayload = makeBrowserHealthPayload({
        self_test: makeSystemHealthSelfTest({
          status: "idle",
          can_run: true,
          units: [],
        }),
      });
      const { hass, push } = makeSubHass(idlePayload, {
        language: "de",
        callWS: async (msg) => {
          wsCalls.push({ ...msg });
          return { started: true };
        },
      });

      await withMountedCard<MeltemSystemHealthCard>(
        {
          tag: "mv-browser-system-health-card",
          width,
          height: 1400,
          config: { show_header: true, room_navigation_enabled: true },
          hass,
          waitForSelector: ".sh-selftest-toggle",
        },
        async ({ card, haCard, root }) => {
          // Starts collapsed when idle with no previous results
          const toggle = requireEl<HTMLButtonElement>(root, ".sh-selftest-toggle", ctxLabel);
          expect(toggle.getAttribute("aria-expanded")).toBe("false");
          expect(root.querySelector("#sh-selftest-panel")).toBeNull();
          assertNoOverflow(haCard, `${ctxLabel} collapsed`);

          // Expands on click and renders explicit <label for="sh-selftest-target"> + <select id="sh-selftest-target">
          toggle.click();
          await card.updateComplete;
          expect(toggle.getAttribute("aria-expanded")).toBe("true");
          const panel = requireEl(root, "#sh-selftest-panel", ctxLabel);
          const label = requireEl<HTMLLabelElement>(
            panel,
            'label.sh-selftest-label[for="sh-selftest-target"]',
            ctxLabel,
          );
          expect(label.textContent?.trim()).not.toBe("");
          const select = requireEl<HTMLSelectElement>(panel, "select#sh-selftest-target", ctxLabel);
          expect(select.options.length).toBeGreaterThanOrEqual(3);
          assertNoOverflow(haCard, `${ctxLabel} expanded idle`);

          // Select a single unit and trigger start_self_test WS call
          select.value = "slave_2";
          select.dispatchEvent(new Event("change", { bubbles: true }));
          await card.updateComplete;
          const startBtn = requireEl<HTMLButtonElement>(panel, ".sh-selftest-start", ctxLabel);
          expect(startBtn.disabled).toBe(false);
          startBtn.click();
          await card.updateComplete;
          expect(wsCalls).toContainEqual({
            type: "meltem_ventilation/start_self_test",
            entry_id: "e1",
            unit: "slave_2",
            language: "de",
          });

          // Running state renders <progress>, live status text, disabled target select, and cancel button
          push(
            makeBrowserHealthPayload({
              self_test: makeSystemHealthSelfTest({
                status: "running",
                can_run: false,
                started_at: "2026-12-22T19:59:40Z",
                current_room_key: "slave_2",
                current_step: "medium",
                completed_units: 0,
                total_units: 2,
                units: [],
              }),
            }),
          );
          await card.updateComplete;
          const progressEl = requireEl<HTMLProgressElement>(
            root,
            "progress.sh-selftest-progress",
            `${ctxLabel} running`,
          );
          expect(progressEl.max).toBe(6);
          expect(progressEl.value).toBe(1);
          const progressText = requireEl(
            root,
            '.sh-selftest-progress-text[role="status"]',
            `${ctxLabel} running`,
          );
          expect(progressText.textContent?.trim()).toContain("Wohnzimmer");
          expect(
            requireEl<HTMLSelectElement>(root, "select#sh-selftest-target", `${ctxLabel} running`)
              .disabled,
          ).toBe(true);
          const cancelBtn = requireEl<HTMLButtonElement>(
            root,
            ".sh-selftest-cancel",
            `${ctxLabel} running`,
          );
          expect(cancelBtn.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
          assertNoOverflow(haCard, `${ctxLabel} running`);

          cancelBtn.click();
          await card.updateComplete;
          expect(wsCalls).toContainEqual({
            type: "meltem_ventilation/cancel_self_test",
            entry_id: "e1",
            language: "de",
          });

          // Completed results cover pass, warn, fail, skipped, and restore_failed states with zero horizontal overflow
          push(
            makeBrowserHealthPayload({
              self_test: makeSystemHealthSelfTest({
                status: "completed",
                can_run: true,
                started_at: "2026-12-22T19:58:00Z",
                finished_at: "2026-12-22T19:59:30Z",
                completed_units: 3,
                total_units: 3,
                units: [
                  makeSystemHealthSelfTestUnit({
                    room_key: "slave_2",
                    name: "Wohnzimmer",
                    slave: 2,
                    verdict: "pass",
                    restored: true,
                    steps: [
                      makeSystemHealthSelfTestStep({
                        step: "low",
                        target_airflow: 20,
                        supply_measured: 20,
                        extract_measured: 21,
                        verdict: "pass",
                      }),
                      makeSystemHealthSelfTestStep({
                        step: "medium",
                        target_airflow: 50,
                        supply_measured: 50,
                        extract_measured: 49,
                        verdict: "pass",
                      }),
                      makeSystemHealthSelfTestStep({
                        step: "high",
                        target_airflow: 80,
                        supply_measured: 80,
                        extract_measured: 80,
                        verdict: "pass",
                      }),
                    ],
                  }),
                  makeSystemHealthSelfTestUnit({
                    room_key: "slave_4",
                    name: "Badezimmer",
                    slave: 4,
                    verdict: "fail",
                    restored: false,
                    restore_error: "ModbusTimeoutError",
                    steps: [
                      makeSystemHealthSelfTestStep({
                        step: "low",
                        target_airflow: 20,
                        supply_measured: 21,
                        extract_measured: 20,
                        verdict: "pass",
                      }),
                      makeSystemHealthSelfTestStep({
                        step: "medium",
                        target_airflow: 50,
                        supply_measured: 41,
                        extract_measured: 49,
                        verdict: "warn",
                        detail: "tolerance_warning",
                      }),
                      makeSystemHealthSelfTestStep({
                        step: "high",
                        target_airflow: 80,
                        supply_measured: 32,
                        extract_measured: 78,
                        verdict: "fail",
                        detail: "tolerance_exceeded",
                      }),
                    ],
                  }),
                  makeSystemHealthSelfTestUnit({
                    room_key: "slave_3",
                    name: "Schlafzimmer",
                    slave: 3,
                    verdict: "skipped",
                    restored: true,
                    skip_reason: "frost_protection_active",
                    steps: [],
                  }),
                ],
              }),
            }),
          );
          await card.updateComplete;

          const tables = requireAll<HTMLTableElement>(
            root,
            "table.sh-selftest-table",
            `${ctxLabel} results`,
            2,
          );
          for (const [idx, table] of tables.entries()) {
            expect(
              requireEl(
                table,
                "caption.mv-sr-only",
                `${ctxLabel} table#${idx}`,
              ).textContent?.trim(),
            ).not.toBe("");
            requireAll(table, 'thead th[scope="col"]', `${ctxLabel} table#${idx} headers`, 5);
            requireAll(table, "tbody tr", `${ctxLabel} table#${idx} rows`, 3);
            assertNoOverflow(table, `${ctxLabel} table#${idx}`);
          }
          expect(root.querySelector(".sh-selftest-reason")?.textContent?.trim()).not.toBe("");
          expect(root.querySelector(".sh-selftest-restore-err")?.textContent?.trim()).toContain(
            "ModbusTimeoutError",
          );
          expect(root.querySelector(".sh-selftest-issue-hint")).not.toBeNull();
          expect(root.querySelector(".sh-selftest-unit-badges .mv-chip.is-error")).not.toBeNull();
          expect(root.querySelector(".sh-selftest-unit-badges .mv-chip.is-muted")).not.toBeNull();
          expect(root.querySelector("table.sh-selftest-table .mv-chip.is-ok")).not.toBeNull();
          expect(root.querySelector("table.sh-selftest-table .mv-chip.is-warn")).not.toBeNull();
          expect(root.querySelector("table.sh-selftest-table .mv-chip.is-error")).not.toBeNull();

          assertNoOverflow(haCard, `${ctxLabel} completed`);
          assertNoOverflow(requireEl(root, "#sh-selftest-panel", ctxLabel), `${ctxLabel} panel`);
          for (const unitEl of requireAll(root, ".sh-selftest-unit", ctxLabel, 3)) {
            assertNoOverflow(unitEl, `${ctxLabel} unit card`);
          }
        },
      );
    }
  });
});
