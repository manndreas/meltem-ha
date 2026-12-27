/**
 * Real-Chromium Vitest Browser Mode tests for Meltem Modbus shared Lit components.
 *
 * Verifies real browser CSS layout, viewport clamping & edge-flipping, `360px`
 * zero-overflow mobile baseline, RTL mirroring, keyboard `:focus-visible` rings,
 * Light/Dark WCAG 2.1 AA contrast, and `prefers-reduced-motion` handling.
 */

import { html, LitElement } from "lit";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { commands, page, userEvent } from "vitest/browser";

import { MV_SELECT_STYLES } from "../../src/cards/climate_chart/climate-chart-styles.ts";
import {
  type AirflowSliderTone,
  MeltemAirflowSlider,
} from "../../src/components/airflow_slider.ts";
import { MeltemTooltip } from "../../src/components/tooltip.ts";
import { defineElementOnce } from "../../src/registry.ts";
import { MV_TOKENS } from "../../src/styles/tokens.ts";
import {
  applyHaTheme,
  assertNoOverflow,
  compositeOver,
  contrastRatio,
  parseRgba,
  type RgbColor,
  setupBrowserSuite,
} from "./browser_helpers.ts";

class MvBrowserSelectFixture extends LitElement {
  static override styles = [MV_TOKENS, MV_SELECT_STYLES];

  protected override render() {
    return html`
      <select class="mv-select" aria-label="Unit">
        <option value="slave_2">Living room</option>
        <option value="slave_3">Bedroom</option>
      </select>
    `;
  }
}

defineElementOnce("mv-browser-select-fixture", MvBrowserSelectFixture);

setupBrowserSuite();

function createElementOf<T extends HTMLElement>(tag: string, ctor: new () => T): T {
  const el = document.createElement(tag);
  if (!(el instanceof ctor)) {
    throw new Error(`Expected <${tag}> to instantiate ${ctor.name}`);
  }
  return el;
}

function queryRequired<T extends Element>(
  root: ParentNode | null | undefined,
  selector: string,
): T {
  const el = root?.querySelector<T>(selector) ?? null;
  expect(el, `Expected element matching "${selector}"`).not.toBeNull();
  if (!el) {
    throw new Error(`Expected element matching "${selector}"`);
  }
  return el;
}

function isAirflowEventDetail(value: unknown): value is { value: number } {
  return (
    typeof value === "object" &&
    value !== null &&
    "value" in value &&
    typeof value.value === "number"
  );
}

async function nextFrame(
  ...elements: ReadonlyArray<{ updateComplete?: Promise<boolean> } | null>
): Promise<void> {
  await Promise.all(elements.map((el) => el?.updateComplete));
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}

function finishAnimations(el: Element): void {
  for (const anim of el.getAnimations()) {
    anim.finish();
  }
}

function assertVisibleFocusRing(el: HTMLElement, label: string, bgRgb?: RgbColor): void {
  const style = getComputedStyle(el);
  expect(style.outlineStyle, `${label} outline-style`).not.toBe("none");
  expect(Number.parseFloat(style.outlineWidth), `${label} outline-width`).toBeGreaterThanOrEqual(2);
  if (bgRgb) {
    const outlineRgb = compositeOver(parseRgba(style.outlineColor), bgRgb);
    expect(contrastRatio(outlineRgb, bgRgb), `${label} focus ring contrast`).toBeGreaterThanOrEqual(
      3.0,
    );
  }
}

describe("Meltem shared Lit components in real Chromium", () => {
  beforeEach(async () => {
    await page.viewport(360, 720);
  });

  it("mv-tooltip stays within 360px viewport bounds, flips at top/bottom edges, and dismisses on Escape and outside pointerdown", async () => {
    const host = document.createElement("div");
    host.style.cssText =
      "position: fixed; top: 120px; right: 12px; display: flex; justify-content: flex-end;";
    const tip = createElementOf("mv-tooltip", MeltemTooltip);
    tip.label = "WRG";
    tip.text =
      "Heat recovery efficiency compares supply temperature gain to indoor-outdoor spread.";
    host.appendChild(tip);
    const outside = document.createElement("button");
    outside.textContent = "Outside";
    document.body.append(host, outside);
    await nextFrame(tip);

    const trigger = queryRequired<HTMLButtonElement>(tip.shadowRoot, "button.mv-tip-btn");
    const bubble = queryRequired<HTMLElement>(tip.shadowRoot, "[role='tooltip']");

    // Trigger hitbox with -7px ::after halo meets WCAG 2.5.8 >= 24×24px.
    const triggerRect = trigger.getBoundingClientRect();
    expect(triggerRect.width + 14).toBeGreaterThanOrEqual(24);
    expect(triggerRect.height + 14).toBeGreaterThanOrEqual(24);

    trigger.click();
    await nextFrame(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);
    expect(bubble.classList.contains("is-top")).toBe(true);
    expect(bubble.classList.contains("is-bottom")).toBe(false);
    expect(tip.hasAttribute("data-open")).toBe(true);
    expect(getComputedStyle(tip).zIndex).toBe("50");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(trigger.getAttribute("aria-describedby")).toBe("mv-tip-bubble");

    const rect = bubble.getBoundingClientRect();
    expect(rect.width).toBeGreaterThan(20);
    expect(rect.width).toBeLessThanOrEqual(260.5);
    expect(rect.right).toBeLessThanOrEqual(window.innerWidth - 7.5);
    expect(rect.left).toBeGreaterThanOrEqual(7.5);

    // Modified Escape does not dismiss; unmodified Escape closes cleanly.
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", ctrlKey: true, bubbles: true }),
    );
    await nextFrame(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await nextFrame(tip);
    expect(bubble.classList.contains("is-open")).toBe(false);
    expect(tip.hasAttribute("data-open")).toBe(false);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.getAttribute("aria-describedby")).toBeNull();

    // Near top viewport edge: flips downward cleanly below trigger.
    host.style.top = "4px";
    trigger.click();
    await nextFrame(tip);
    expect(bubble.classList.contains("is-bottom")).toBe(true);
    expect(bubble.classList.contains("is-top")).toBe(false);
    expect(bubble.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      trigger.getBoundingClientRect().bottom,
    );

    // Near bottom viewport edge with position="bottom": flips upward cleanly above trigger.
    tip.position = "bottom";
    host.style.top = "auto";
    host.style.bottom = "4px";
    window.dispatchEvent(new Event("resize"));
    await nextFrame(tip);
    finishAnimations(bubble);
    expect(bubble.classList.contains("is-top")).toBe(true);
    expect(bubble.classList.contains("is-bottom")).toBe(false);
    const flippedUpRect = bubble.getBoundingClientRect();
    expect(flippedUpRect.bottom).toBeLessThanOrEqual(trigger.getBoundingClientRect().top);
    expect(flippedUpRect.bottom).toBeLessThanOrEqual(window.innerHeight);

    // RTL near physical left edge clamps horizontally within viewport margins and restores top placement.
    tip.position = "top";
    host.dir = "rtl";
    host.style.right = "auto";
    host.style.left = "12px";
    host.style.bottom = "auto";
    host.style.top = "120px";
    window.dispatchEvent(new Event("resize"));
    await nextFrame(tip);
    expect(bubble.classList.contains("is-top")).toBe(true);
    const rtlRect = bubble.getBoundingClientRect();
    expect(rtlRect.left).toBeGreaterThanOrEqual(7.5);
    expect(rtlRect.right).toBeLessThanOrEqual(window.innerWidth - 7.5);
    expect(Number.parseFloat(bubble.style.getPropertyValue("--mv-tip-shift"))).toBeGreaterThan(0);

    // Clicking inside the bubble keeps it open via Shadow DOM composedPath; outside pointerdown closes it.
    bubble.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await nextFrame(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);

    outside.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await nextFrame(tip);
    expect(bubble.classList.contains("is-open")).toBe(false);
  });

  it("mv-tooltip shows keyboard :focus-visible ring, pins on click, and dismisses when tabbing away", async () => {
    const cardBg = applyHaTheme(false);
    const host = document.createElement("div");
    host.style.cssText = "padding: 40px;";
    const beforeBtn = document.createElement("button");
    beforeBtn.textContent = "Before";
    const tip = createElementOf("mv-tooltip", MeltemTooltip);
    tip.label = "Info";
    tip.text = "Tooltip text";
    const nextBtn = document.createElement("button");
    nextBtn.textContent = "Next";
    host.append(beforeBtn, tip, nextBtn);
    document.body.appendChild(host);
    await nextFrame(tip);

    const trigger = queryRequired<HTMLButtonElement>(tip.shadowRoot, "button.mv-tip-btn");
    const bubble = queryRequired<HTMLElement>(tip.shadowRoot, "[role='tooltip']");

    // Real keyboard Tab focuses the trigger with a visible focus ring and opens the tooltip.
    beforeBtn.focus();
    await userEvent.tab();
    await nextFrame(tip);
    expect(document.activeElement).toBe(tip);
    expect(tip.shadowRoot?.activeElement).toBe(trigger);
    expect(bubble.classList.contains("is-open")).toBe(true);
    assertVisibleFocusRing(trigger, "mv-tooltip trigger", cardBg);

    // Pinned expanded trigger border settles to WCAG-safe --mv-primary-accent rather than raw #03a9f4.
    trigger.click();
    await nextFrame(tip);
    finishAnimations(trigger);
    expect(bubble.classList.contains("is-open")).toBe(true);
    const expandedBorder = getComputedStyle(trigger).borderTopColor;
    expect(expandedBorder).not.toBe("rgb(3, 169, 244)");
    expect(
      contrastRatio(compositeOver(parseRgba(expandedBorder), cardBg), cardBg),
      "expanded tooltip trigger border contrast",
    ).toBeGreaterThanOrEqual(3.0);

    // Tabbing away dismisses the pinned popover and moves focus to the next control.
    await userEvent.tab();
    await nextFrame(tip);
    expect(document.activeElement).toBe(nextBtn);
    expect(bubble.classList.contains("is-open")).toBe(false);
  });

  it("mv-airflow-slider renders with zero overflow at 360px, aligns fill with thumb in LTR/RTL, and commits once on change", async () => {
    const wrap = document.createElement("div");
    wrap.style.cssText = "width: 360px; padding: 12px; box-sizing: border-box;";
    const slider = createElementOf("mv-airflow-slider", MeltemAirflowSlider);
    slider.value = 40;
    slider.measured = 25;
    slider.max = 100;
    slider.tone = "supply";
    slider.label = "Supply airflow";
    wrap.appendChild(slider);
    document.body.appendChild(wrap);
    await nextFrame(slider);

    assertNoOverflow(wrap, "mv-airflow-slider@360");
    const fill = queryRequired<HTMLElement>(slider.shadowRoot, ".mv-fill");
    const track = queryRequired<HTMLElement>(slider.shadowRoot, ".mv-track-shell");
    const input = queryRequired<HTMLInputElement>(slider.shadowRoot, "input.mv-range-input");
    expect(track.getBoundingClientRect().height).toBeGreaterThanOrEqual(40);
    expect(fill.getBoundingClientRect().width).toBeGreaterThan(0);

    const previews: number[] = [];
    const commits: number[] = [];
    slider.addEventListener("airflow-preview", (ev) => {
      if (ev instanceof CustomEvent && isAirflowEventDetail(ev.detail)) {
        previews.push(ev.detail.value);
      }
    });
    slider.addEventListener("airflow-commit", (ev) => {
      if (ev instanceof CustomEvent && isAirflowEventDetail(ev.detail)) {
        commits.push(ev.detail.value);
      }
    });

    // During active drag (`is-dragging`), width transition is disabled (0ms lag); interior values
    // align the fill border center pixel-precisely with the native range thumb center across
    // LTR & RTL and across coupled (18px) and split (14px) thumb widths, while endpoint values
    // (0 and 100) collapse cleanly to 0px / 100% with zero stray sliver or unfilled tail.
    const thumbStyle = getComputedStyle(input, "::-webkit-slider-thumb");
    expect(Number.parseFloat(thumbStyle.borderLeftWidth)).toBe(0);
    expect(Number.parseFloat(thumbStyle.borderRightWidth)).toBe(0);

    for (const [thumbWidth, dir] of [
      [18, "ltr"],
      [14, "ltr"],
      [18, "rtl"],
      [14, "rtl"],
    ] as const) {
      wrap.dir = dir;
      slider.style.setProperty("--mv-thumb-width", `${thumbWidth}px`);
      for (const val of [0, 20, 50, 80, 100]) {
        input.value = String(val);
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await nextFrame(slider);
        expect(track.classList.contains("is-dragging")).toBe(true);
        expect(getComputedStyle(fill).transitionDuration).toBe("0s");

        const trackRect = track.getBoundingClientRect();
        const inputRect = input.getBoundingClientRect();
        const fillRect = fill.getBoundingClientRect();
        const trackWidth = track.clientWidth;

        // Native range input fills the entire inner box of the track so the borderless thumb
        // rests flush against the 1px track border at both 0 and 100.
        expect(Math.abs(inputRect.left - (trackRect.left + 1))).toBeLessThanOrEqual(0.5);
        expect(Math.abs(inputRect.right - (trackRect.right - 1))).toBeLessThanOrEqual(0.5);

        if (val === 0) {
          expect(fill.classList.contains("is-at-min")).toBe(true);
          expect(fill.classList.contains("is-at-max")).toBe(false);
          expect(fillRect.width).toBe(0);
        } else if (val === 100) {
          expect(fill.classList.contains("is-at-max")).toBe(true);
          expect(fill.classList.contains("is-at-min")).toBe(false);
          expect(Math.abs(fillRect.width - trackWidth)).toBeLessThanOrEqual(0.5);
        } else {
          expect(fill.classList.contains("is-at-min")).toBe(false);
          expect(fill.classList.contains("is-at-max")).toBe(false);
          const frac = val / 100;
          const expectedThumbCenter = thumbWidth / 2 + frac * (trackWidth - thumbWidth);
          // With `box-sizing: border-box` and `border-inline-end: 2px`, the border center sits at `fillWidth - 1`.
          expect(
            Math.abs(fillRect.width - 1 - expectedThumbCenter),
            `thumb=${thumbWidth} dir=${dir} val=${val}`,
          ).toBeLessThanOrEqual(0.75);
        }

        // Fill anchors to the physical inline-start edge (left in LTR, right in RTL).
        if (dir === "ltr") {
          expect(Math.abs(fillRect.left - (trackRect.left + 1))).toBeLessThanOrEqual(0.5);
        } else {
          expect(Math.abs(fillRect.right - (trackRect.right - 1))).toBeLessThanOrEqual(0.5);
        }
      }
    }
    expect(previews.length).toBeGreaterThan(0);
    expect(commits).toEqual([]);

    wrap.dir = "ltr";
    slider.style.removeProperty("--mv-thumb-width");

    input.value = "75";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await nextFrame(slider);
    expect(commits).toEqual([75]);
    expect(track.classList.contains("is-dragging")).toBe(false);
  });

  it("mv-airflow-slider shows keyboard focus ring and mirrors RTL ticks, marker, soft-limit, and drag bubble", async () => {
    const cardBg = applyHaTheme(false);
    const wrap = document.createElement("div");
    wrap.style.cssText = "width: 360px; padding: 12px; box-sizing: border-box;";
    const beforeBtn = document.createElement("button");
    beforeBtn.textContent = "Before";
    const slider = createElementOf("mv-airflow-slider", MeltemAirflowSlider);
    slider.value = 40;
    slider.measured = 70;
    slider.max = 100;
    slider.softMax = 0;
    slider.label = "Airflow";
    wrap.append(beforeBtn, slider);
    document.body.appendChild(wrap);
    await nextFrame(slider);

    // Move focus into slider via real keyboard Tab so :focus-visible matches in Chromium.
    beforeBtn.focus();
    await userEvent.tab();
    await nextFrame(slider);
    const track = queryRequired<HTMLElement>(slider.shadowRoot, ".mv-track-shell");
    const input = queryRequired<HTMLInputElement>(slider.shadowRoot, "input.mv-range-input");
    expect(document.activeElement).toBe(slider);
    expect(slider.shadowRoot?.activeElement).toBe(input);
    assertVisibleFocusRing(track, "mv-airflow-slider track", cardBg);

    // Verify LTR baseline before mirroring into RTL.
    const ltrTrackRect = track.getBoundingClientRect();
    const ltrMarker = queryRequired<HTMLElement>(slider.shadowRoot, ".mv-measured-marker");
    const ltrMarkerRect = ltrMarker.getBoundingClientRect();
    expect(getComputedStyle(track).getPropertyValue("--mv-hatch-angle").trim()).toBe("-45deg");
    expect((ltrMarkerRect.left + ltrMarkerRect.right) / 2).toBeGreaterThan(
      (ltrTrackRect.left + ltrTrackRect.right) / 2,
    );

    // Verify RTL alignment of ticks, mirrored hatch angle, soft-limit zone, and measured marker with zero overflow.
    wrap.dir = "rtl";
    await nextFrame(slider);
    assertNoOverflow(wrap, "mv-airflow-slider RTL@360");
    expect(getComputedStyle(track).getPropertyValue("--mv-hatch-angle").trim()).toBe("45deg");

    const trackRect = track.getBoundingClientRect();
    const softZone = queryRequired<HTMLElement>(slider.shadowRoot, ".mv-soft-limit-zone");
    const softZoneRect = softZone.getBoundingClientRect();
    expect(softZoneRect.left).toBeGreaterThanOrEqual(trackRect.left);
    expect(softZoneRect.right).toBeLessThanOrEqual(trackRect.right);

    const ticks = Array.from(slider.shadowRoot?.querySelectorAll<HTMLElement>(".mv-tick") ?? []);
    expect(ticks.length).toBeGreaterThanOrEqual(2);
    const tickRects = ticks.map((tick) => {
      const r = tick.getBoundingClientRect();
      expect(r.left).toBeGreaterThanOrEqual(trackRect.left - 1);
      expect(r.right).toBeLessThanOrEqual(trackRect.right + 1);
      expect(r.width, `tick "${tick.textContent?.trim()}" width`).toBeGreaterThanOrEqual(24);
      expect(r.height, `tick "${tick.textContent?.trim()}" height`).toBeGreaterThanOrEqual(24);
      return r;
    });
    const sortedTickRects = [...tickRects].sort((a, b) => a.left - b.left);
    for (let i = 1; i < sortedTickRects.length; i += 1) {
      expect(sortedTickRects[i].left).toBeGreaterThanOrEqual(sortedTickRects[i - 1].right - 0.5);
    }
    const tick0 = ticks.find((t) => t.textContent?.trim() === "0");
    const tick100 = ticks.find((t) => t.textContent?.trim() === "100");
    expect(tick0).toBeDefined();
    expect(tick100).toBeDefined();
    if (tick0 && tick100) {
      expect(tick0.getBoundingClientRect().left).toBeGreaterThan(
        tick100.getBoundingClientRect().right,
      );
    }

    const marker = queryRequired<HTMLElement>(slider.shadowRoot, ".mv-measured-marker");
    const markerRect = marker.getBoundingClientRect();
    expect(markerRect.left).toBeGreaterThanOrEqual(trackRect.left - 1);
    expect(markerRect.right).toBeLessThanOrEqual(trackRect.right + 1);
    // In RTL, measured=70 (>50%) sits to the left of the track midpoint.
    expect((markerRect.left + markerRect.right) / 2).toBeLessThan(
      (trackRect.left + trackRect.right) / 2,
    );

    // Floating drag value bubble stays strictly inside track bounds and above track at 0%, 50%, 100% in LTR & RTL.
    slider.autoModulated = true;
    slider.overrideHint = "→ Manuell";
    for (const dir of ["ltr", "rtl"] as const) {
      wrap.dir = dir;
      await nextFrame(slider);
      const bounds = track.getBoundingClientRect();
      for (const val of ["0", "50", "100"]) {
        input.value = val;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await nextFrame(slider);
        const dragBubble = queryRequired<HTMLElement>(slider.shadowRoot, ".mv-drag-bubble");
        const hint = queryRequired<HTMLElement>(dragBubble, ".mv-drag-bubble-hint");
        expect(hint.textContent?.trim()).toBe("→ Manuell");
        const bRect = dragBubble.getBoundingClientRect();
        expect(bRect.left, `dragBubble left dir=${dir} val=${val}`).toBeGreaterThanOrEqual(
          bounds.left - 1,
        );
        expect(bRect.right, `dragBubble right dir=${dir} val=${val}`).toBeLessThanOrEqual(
          bounds.right + 1,
        );
        expect(bRect.bottom, `dragBubble above track dir=${dir} val=${val}`).toBeLessThanOrEqual(
          bounds.top,
        );
      }
      input.dispatchEvent(new Event("pointercancel", { bubbles: true }));
      await nextFrame(slider);
    }
  });

  it("mv-airflow-slider cancels keyboard/no-op pointer drafts and commits on scale tick click", async () => {
    const wrap = document.createElement("div");
    wrap.style.cssText = "width: 360px; padding: 12px; box-sizing: border-box;";
    const slider = createElementOf("mv-airflow-slider", MeltemAirflowSlider);
    slider.value = 40;
    slider.max = 100;
    slider.label = "Airflow";
    wrap.appendChild(slider);
    document.body.appendChild(wrap);
    await nextFrame(slider);

    const input = queryRequired<HTMLInputElement>(slider.shadowRoot, "input.mv-range-input");

    // Real keyboard stepping followed by Escape cancels the draft and hides the bubble without committing.
    const commits: number[] = [];
    let cancelCount = 0;
    slider.addEventListener("airflow-commit", (ev) => {
      if (ev instanceof CustomEvent && isAirflowEventDetail(ev.detail)) {
        commits.push(ev.detail.value);
      }
    });
    slider.addEventListener("airflow-cancel", () => {
      cancelCount += 1;
    });

    input.focus();
    await userEvent.keyboard("{ArrowRight}");
    await nextFrame(slider);
    expect(slider.shadowRoot?.querySelector(".mv-drag-bubble")).not.toBeNull();
    await userEvent.keyboard("{Escape}");
    await nextFrame(slider);
    expect(slider.shadowRoot?.querySelector(".mv-drag-bubble")).toBeNull();
    expect(cancelCount).toBe(1);
    expect(commits).toEqual([]);
    expect(input.value).toBe("40");

    // Dragging away and returning to the starting value (pointerup with no change) clears draft & bubble.
    input.dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, pointerId: 1, button: 0 }),
    );
    input.value = "75";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.value = "40";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await nextFrame(slider);
    expect(slider.shadowRoot?.querySelector(".mv-drag-bubble")).not.toBeNull();
    window.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 1 }));
    await vi.waitFor(
      () => {
        expect(slider.shadowRoot?.querySelector(".mv-drag-bubble")).toBeNull();
      },
      { interval: 10 },
    );
    expect(cancelCount).toBe(2);
    expect(commits).toEqual([]);

    // Clickable scale tick emits a single airflow-commit cleanly.
    const ticks = Array.from(slider.shadowRoot?.querySelectorAll<HTMLElement>(".mv-tick") ?? []);
    const tick60 = ticks.find((t) => t.textContent?.trim() === "60");
    expect(tick60).toBeDefined();
    tick60?.click();
    await nextFrame(slider);
    expect(commits).toEqual([60]);
  });

  it("mv-select meets 40px touch height, mirrors chevron and padding in RTL, and shows keyboard :focus-visible ring", async () => {
    const cardBg = applyHaTheme(false);
    const wrap = document.createElement("div");
    wrap.style.cssText = "width: 320px; padding: 12px; box-sizing: border-box;";
    const beforeBtn = document.createElement("button");
    beforeBtn.textContent = "Before";
    const fixture = createElementOf("mv-browser-select-fixture", MvBrowserSelectFixture);
    wrap.append(beforeBtn, fixture);
    document.body.appendChild(wrap);
    await nextFrame(fixture);

    const select = queryRequired<HTMLSelectElement>(fixture.shadowRoot, "select.mv-select");
    expect(select.getBoundingClientRect().height).toBeGreaterThanOrEqual(40);

    // LTR places the dropdown chevron at `right 11px center` and reserves 36px inline-end padding.
    const ltrStyle = getComputedStyle(select);
    expect(ltrStyle.backgroundPositionX).toBe("calc(100% - 11px)");
    expect(ltrStyle.paddingLeft).toBe("12px");
    expect(ltrStyle.paddingRight).toBe("36px");

    // RTL flips the dropdown chevron to `left 11px center` and mirrors horizontal padding.
    wrap.dir = "rtl";
    await nextFrame(fixture);
    const rtlStyle = getComputedStyle(select);
    expect(rtlStyle.backgroundPositionX).toBe("11px");
    expect(rtlStyle.paddingLeft).toBe("36px");
    expect(rtlStyle.paddingRight).toBe("12px");
    assertNoOverflow(wrap, "mv-select RTL@320");

    // Keyboard Tab focus shows a visible WCAG-contrast focus ring via MV_TOKENS `:focus-visible`.
    beforeBtn.focus();
    await userEvent.tab();
    await nextFrame(fixture);
    expect(document.activeElement).toBe(fixture);
    expect(fixture.shadowRoot?.activeElement).toBe(select);
    assertVisibleFocusRing(select, "mv-select", cardBg);
  });

  it("shared components enforce WCAG 2.1 AA contrast in Light and Dark Home Assistant themes", async () => {
    const tones: readonly AirflowSliderTone[] = ["balanced", "supply", "extract", "intensive"];

    for (const dark of [false, true] as const) {
      const mode = dark ? "Dark" : "Light";
      const cardBg = applyHaTheme(dark);

      const wrap = document.createElement("div");
      wrap.style.cssText = `width: 344px; padding: 12px; box-sizing: border-box; background: rgb(${cardBg.join(", ")});`;

      const slider = createElementOf("mv-airflow-slider", MeltemAirflowSlider);
      slider.value = 40;
      slider.measured = 70;
      slider.max = 100;
      slider.autoModulated = true;
      slider.overrideHint = "→ Manuell";

      const tip = createElementOf("mv-tooltip", MeltemTooltip);
      tip.label = "Info";
      tip.text = "Contrast check tooltip";

      const selectFixture = createElementOf("mv-browser-select-fixture", MvBrowserSelectFixture);
      wrap.append(slider, tip, selectFixture);
      document.body.appendChild(wrap);
      await nextFrame(slider, tip, selectFixture);

      // 1. Slider: fill accent border across all 4 tones, drag bubble text/hint, ticks, and measured marker.
      const track = queryRequired<HTMLElement>(slider.shadowRoot, ".mv-track-shell");
      const fill = queryRequired<HTMLElement>(slider.shadowRoot, ".mv-fill");
      const input = queryRequired<HTMLInputElement>(slider.shadowRoot, "input.mv-range-input");
      const trackBg = compositeOver(parseRgba(getComputedStyle(track).backgroundColor), cardBg);

      for (const tone of tones) {
        slider.tone = tone;
        await nextFrame(slider);
        const accentRgb = compositeOver(
          parseRgba(getComputedStyle(fill).borderInlineEndColor),
          trackBg,
        );
        expect(
          contrastRatio(accentRgb, trackBg),
          `${mode} slider tone=${tone} accent vs track`,
        ).toBeGreaterThanOrEqual(3.0);
      }

      input.value = "55";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await nextFrame(slider);
      const dragBubble = queryRequired<HTMLElement>(slider.shadowRoot, ".mv-drag-bubble");
      const bubbleBg = compositeOver(
        parseRgba(getComputedStyle(dragBubble).backgroundColor),
        cardBg,
      );
      const bubbleText = compositeOver(parseRgba(getComputedStyle(dragBubble).color), bubbleBg);
      const hintEl = queryRequired<HTMLElement>(dragBubble, ".mv-drag-bubble-hint");
      const hintColor = compositeOver(parseRgba(getComputedStyle(hintEl).color), bubbleBg);
      expect(
        contrastRatio(bubbleText, bubbleBg),
        `${mode} drag bubble text`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(hintColor, bubbleBg), `${mode} drag bubble hint`).toBeGreaterThanOrEqual(
        4.5,
      );

      const tick = queryRequired<HTMLElement>(slider.shadowRoot, ".mv-tick");
      const tickColor = compositeOver(parseRgba(getComputedStyle(tick).color), cardBg);
      expect(contrastRatio(tickColor, cardBg), `${mode} slider tick text`).toBeGreaterThanOrEqual(
        4.5,
      );

      const marker = queryRequired<HTMLElement>(slider.shadowRoot, ".mv-measured-marker");
      const markerStyle = getComputedStyle(marker);
      const markerHalo = compositeOver(parseRgba(markerStyle.borderTopColor), cardBg);
      const markerFill = compositeOver(parseRgba(markerStyle.backgroundColor), markerHalo);
      expect(
        contrastRatio(markerFill, markerHalo),
        `${mode} slider measured marker vs halo`,
      ).toBeGreaterThanOrEqual(4.5);

      // 2. Tooltip: resting trigger, expanded border/text, and open bubble copy.
      const trigger = queryRequired<HTMLButtonElement>(tip.shadowRoot, "button.mv-tip-btn");
      const tipBubble = queryRequired<HTMLElement>(tip.shadowRoot, "[role='tooltip']");
      const triggerRestStyle = getComputedStyle(trigger);
      const triggerRestBg = compositeOver(parseRgba(triggerRestStyle.backgroundColor), cardBg);
      const triggerRestFg = compositeOver(parseRgba(triggerRestStyle.color), triggerRestBg);
      expect(
        contrastRatio(triggerRestFg, triggerRestBg),
        `${mode} tooltip resting trigger text`,
      ).toBeGreaterThanOrEqual(4.5);

      trigger.click();
      await nextFrame(tip);
      finishAnimations(trigger);
      const triggerOpenStyle = getComputedStyle(trigger);
      const triggerOpenBg = compositeOver(parseRgba(triggerOpenStyle.backgroundColor), cardBg);
      const triggerOpenFg = compositeOver(parseRgba(triggerOpenStyle.color), triggerOpenBg);
      const triggerOpenBorder = compositeOver(parseRgba(triggerOpenStyle.borderTopColor), cardBg);
      expect(
        contrastRatio(triggerOpenFg, triggerOpenBg),
        `${mode} tooltip expanded trigger text`,
      ).toBeGreaterThanOrEqual(4.5);
      expect(
        contrastRatio(triggerOpenBorder, cardBg),
        `${mode} tooltip expanded trigger border`,
      ).toBeGreaterThanOrEqual(3.0);

      const tipBubbleStyle = getComputedStyle(tipBubble);
      const tipBubbleBg = compositeOver(parseRgba(tipBubbleStyle.backgroundColor), cardBg);
      const tipBubbleFg = compositeOver(parseRgba(tipBubbleStyle.color), tipBubbleBg);
      expect(
        contrastRatio(tipBubbleFg, tipBubbleBg),
        `${mode} tooltip bubble text`,
      ).toBeGreaterThanOrEqual(4.5);

      // 3. Select: text contrast and WCAG 2.1 SC 1.4.11 control boundary.
      const select = queryRequired<HTMLSelectElement>(selectFixture.shadowRoot, "select.mv-select");
      const selectStyle = getComputedStyle(select);
      const selectBg = compositeOver(parseRgba(selectStyle.backgroundColor), cardBg);
      const selectFg = compositeOver(parseRgba(selectStyle.color), selectBg);
      const selectBorder = compositeOver(parseRgba(selectStyle.borderTopColor), cardBg);
      expect(contrastRatio(selectFg, selectBg), `${mode} mv-select text`).toBeGreaterThanOrEqual(
        4.5,
      );
      expect(
        contrastRatio(selectBorder, cardBg),
        `${mode} mv-select border vs card`,
      ).toBeGreaterThanOrEqual(3.0);
      expect(
        contrastRatio(selectBorder, selectBg),
        `${mode} mv-select border vs subtle surface`,
      ).toBeGreaterThanOrEqual(3.0);

      wrap.remove();
    }
  });

  it("prefers-reduced-motion: reduce disables animations and transitions on shared components", async () => {
    const wrap = document.createElement("div");
    wrap.style.cssText = "width: 360px; padding: 12px; box-sizing: border-box;";
    const slider = createElementOf("mv-airflow-slider", MeltemAirflowSlider);
    slider.value = 50;
    slider.measured = 75;
    slider.pending = true;
    const tip = createElementOf("mv-tooltip", MeltemTooltip);
    tip.label = "Info";
    tip.text = "Reduced motion test";
    const selectFixture = createElementOf("mv-browser-select-fixture", MvBrowserSelectFixture);
    wrap.append(slider, tip, selectFixture);
    document.body.appendChild(wrap);
    await nextFrame(slider, tip, selectFixture);

    const fill = queryRequired<HTMLElement>(slider.shadowRoot, ".mv-fill");
    const measuredMarker = queryRequired<HTMLElement>(slider.shadowRoot, ".mv-measured-marker");
    const tick = queryRequired<HTMLElement>(slider.shadowRoot, ".mv-tick");
    const tipBtn = queryRequired<HTMLButtonElement>(tip.shadowRoot, "button.mv-tip-btn");
    const bubble = queryRequired<HTMLElement>(tip.shadowRoot, "[role='tooltip']");
    const select = queryRequired<HTMLSelectElement>(selectFixture.shadowRoot, "select.mv-select");

    // Verify animations & transitions are active under default motion preference first.
    expect(window.matchMedia("(prefers-reduced-motion: reduce)").matches).toBe(false);
    expect(getComputedStyle(fill).animationName).toBe("mv-slider-pending");
    expect(getComputedStyle(fill).transitionDuration).not.toBe("0s");
    expect(getComputedStyle(measuredMarker).transitionDuration).toBe("0.22s");
    expect(getComputedStyle(tick).transitionDuration).not.toBe("0s");
    expect(getComputedStyle(tipBtn).transitionDuration).not.toBe("0s");
    expect(getComputedStyle(bubble).transitionDuration).not.toBe("0s");
    expect(getComputedStyle(select).transitionDuration).not.toBe("0s");

    await commands.setReducedMotion("reduce");
    try {
      expect(window.matchMedia("(prefers-reduced-motion: reduce)").matches).toBe(true);
      await nextFrame(slider, tip, selectFixture);

      expect(getComputedStyle(fill).animationName).toBe("none");
      expect(getComputedStyle(fill).transitionDuration).toBe("0s");
      expect(getComputedStyle(measuredMarker).transitionDuration).toBe("0s");
      expect(getComputedStyle(tick).transitionDuration).toBe("0s");
      expect(getComputedStyle(tipBtn).transitionDuration).toBe("0s");
      expect(getComputedStyle(bubble).transitionDuration).toBe("0s");
      expect(getComputedStyle(select).transitionDuration).toBe("0s");
    } finally {
      await commands.setReducedMotion("no-preference");
    }
  });
});
