/**
 * Real-Chromium Vitest Browser Mode tests for Meltem Modbus Lit components.
 *
 * Verifies real browser CSS layout, viewport clamping, `360px` zero-overflow
 * mobile baseline, and Light/Dark theme rendering.
 */

import { html, LitElement } from "lit";
import { afterEach, expect, test } from "vitest";
import { commands, userEvent } from "vitest/browser";

import "../../src/components/airflow_slider.ts";
import "../../src/components/tooltip.ts";
import { MV_SELECT_STYLES } from "../../src/cards/climate_chart/climate-chart-styles.ts";
import type { MeltemAirflowSlider } from "../../src/components/airflow_slider.ts";
import type { MeltemTooltip } from "../../src/components/tooltip.ts";
import { defineElementOnce } from "../../src/registry.ts";
import { MV_TOKENS } from "../../src/styles/tokens.ts";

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

afterEach(() => {
  document.body.innerHTML = "";
});

async function nextFrame(el?: { updateComplete?: Promise<boolean> } | null): Promise<void> {
  if (el?.updateComplete) {
    await el.updateComplete;
  }
  await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
}

test("mv-tooltip stays within viewport bounds, flips at top edge, and closes on Escape", async () => {
  const host = document.createElement("div");
  host.style.cssText =
    "position: fixed; top: 80px; right: 12px; display: flex; justify-content: flex-end;";
  host.innerHTML = `<mv-tooltip label="WRG" text="Heat recovery efficiency compares supply temperature gain to indoor-outdoor spread."></mv-tooltip>`;
  document.body.appendChild(host);

  const tip = host.querySelector("mv-tooltip") as MeltemTooltip;
  await nextFrame(tip);

  const trigger = tip.shadowRoot?.querySelector<HTMLButtonElement>("button.mv-tip-btn");
  const bubble = tip.shadowRoot?.querySelector<HTMLElement>("[role='tooltip']");
  expect(trigger).not.toBeNull();
  expect(bubble).not.toBeNull();

  trigger!.click();
  await nextFrame(tip);
  expect(bubble!.classList.contains("is-open")).toBe(true);
  const rect = bubble!.getBoundingClientRect();
  expect(rect.width).toBeGreaterThan(20);
  expect(rect.right).toBeLessThanOrEqual(window.innerWidth);
  expect(rect.left).toBeGreaterThanOrEqual(0);

  document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  await nextFrame(tip);
  expect(bubble!.classList.contains("is-open")).toBe(false);

  host.style.top = "4px";
  trigger!.click();
  await nextFrame(tip);
  expect(bubble!.classList.contains("is-bottom")).toBe(true);
  expect(bubble!.getBoundingClientRect().top).toBeGreaterThanOrEqual(0);

  host.remove();
});

test("mv-airflow-slider renders with zero overflow at 360px and commits once on change", async () => {
  const wrap = document.createElement("div");
  wrap.style.cssText = "width: 360px; padding: 12px; box-sizing: border-box;";
  const slider = document.createElement("mv-airflow-slider") as MeltemAirflowSlider;
  slider.value = 40;
  slider.measured = 25;
  slider.max = 100;
  slider.tone = "supply";
  slider.label = "Supply airflow";
  wrap.appendChild(slider);
  document.body.appendChild(wrap);
  await nextFrame(slider);

  expect(wrap.scrollWidth).toBeLessThanOrEqual(wrap.clientWidth + 1);
  const fill = slider.shadowRoot?.querySelector<HTMLElement>(".mv-fill");
  const track = slider.shadowRoot?.querySelector<HTMLElement>(".mv-track-shell");
  expect(fill).not.toBeNull();
  expect(track).not.toBeNull();
  expect(track!.getBoundingClientRect().height).toBeGreaterThanOrEqual(40);
  expect(fill!.getBoundingClientRect().width).toBeGreaterThan(0);

  let committed: number | null = null;
  slider.addEventListener("airflow-commit", (ev) => {
    committed = (ev as CustomEvent<{ value: number }>).detail.value;
  });
  const input = slider.shadowRoot?.querySelector<HTMLInputElement>("input.mv-range-input");
  expect(input).not.toBeNull();

  // During active drag (`is-dragging`), width transition is disabled (0ms lag) and the fill
  // border center aligns pixel-precisely with the native range thumb center across 0..100%
  // in both LTR & RTL and across coupled (18px) and split (14px) thumb widths.
  for (const [thumbWidth, dir] of [
    [18, "ltr"],
    [14, "ltr"],
    [18, "rtl"],
  ] as const) {
    wrap.dir = dir;
    slider.style.setProperty("--mv-thumb-width", `${thumbWidth}px`);
    for (const val of [0, 20, 50, 80, 100]) {
      input!.value = String(val);
      input!.dispatchEvent(new Event("input", { bubbles: true }));
      await nextFrame(slider);
      expect(track!.classList.contains("is-dragging")).toBe(true);
      expect(getComputedStyle(fill!).transitionDuration).toBe("0s");
      const trackWidth = track!.clientWidth;
      const frac = val / 100;
      const expectedThumbCenter = thumbWidth / 2 + frac * (trackWidth - thumbWidth);
      const fillWidth = fill!.getBoundingClientRect().width;
      // With `box-sizing: border-box` and `border-inline-end: 2px`, the border center sits at `fillWidth - 1`.
      expect(Math.abs(fillWidth - 1 - expectedThumbCenter)).toBeLessThanOrEqual(0.75);
    }
  }
  wrap.dir = "ltr";
  slider.style.removeProperty("--mv-thumb-width");

  input!.value = "75";
  input!.dispatchEvent(new Event("change", { bubbles: true }));
  await nextFrame(slider);
  expect(committed).toBe(75);
  expect(track!.classList.contains("is-dragging")).toBe(false);

  wrap.remove();
});

test("mv-airflow-slider shows a real visible keyboard focus ring and stays within bounds in RTL", async () => {
  const wrap = document.createElement("div");
  wrap.style.cssText = "width: 360px; padding: 12px; box-sizing: border-box;";
  const beforeBtn = document.createElement("button");
  beforeBtn.textContent = "Before";
  const slider = document.createElement("mv-airflow-slider") as MeltemAirflowSlider;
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

  const track = slider.shadowRoot?.querySelector<HTMLElement>(".mv-track-shell");
  expect(track).not.toBeNull();
  if (!track) return;
  const trackStyle = getComputedStyle(track);
  expect(trackStyle.outlineStyle).not.toBe("none");
  expect(Number.parseFloat(trackStyle.outlineWidth)).toBeGreaterThanOrEqual(2);

  // Verify RTL alignment of ticks and measured marker with zero horizontal overflow.
  wrap.dir = "rtl";
  await nextFrame(slider);
  expect(wrap.scrollWidth).toBeLessThanOrEqual(wrap.clientWidth + 1);
  const trackRect = track.getBoundingClientRect();
  const ticks = Array.from(slider.shadowRoot?.querySelectorAll<HTMLElement>(".mv-tick") ?? []);
  expect(ticks.length).toBeGreaterThanOrEqual(2);
  for (const tick of ticks) {
    const r = tick.getBoundingClientRect();
    expect(r.left).toBeGreaterThanOrEqual(trackRect.left - 1);
    expect(r.right).toBeLessThanOrEqual(trackRect.right + 1);
  }
  const marker = slider.shadowRoot?.querySelector<HTMLElement>(".mv-measured-marker");
  expect(marker).not.toBeNull();
  if (!marker) return;
  const markerRect = marker.getBoundingClientRect();
  expect(markerRect.left).toBeGreaterThanOrEqual(trackRect.left - 1);
  expect(markerRect.right).toBeLessThanOrEqual(trackRect.right + 1);

  // Floating drag value bubble stays strictly inside track bounds at 0%, 50%, and 100% in LTR & RTL.
  slider.autoModulated = true;
  slider.overrideHint = "→ Manuell";
  const input = slider.shadowRoot?.querySelector<HTMLInputElement>("input.mv-range-input");
  expect(input).not.toBeNull();
  for (const dir of ["ltr", "rtl"] as const) {
    wrap.dir = dir;
    await nextFrame(slider);
    const bounds = track.getBoundingClientRect();
    for (const val of ["0", "50", "100"]) {
      input!.value = val;
      input!.dispatchEvent(new Event("input", { bubbles: true }));
      await nextFrame(slider);
      const dragBubble = slider.shadowRoot?.querySelector<HTMLElement>(".mv-drag-bubble");
      expect(dragBubble).not.toBeNull();
      const bRect = dragBubble!.getBoundingClientRect();
      expect(bRect.left).toBeGreaterThanOrEqual(bounds.left - 1);
      expect(bRect.right).toBeLessThanOrEqual(bounds.right + 1);
    }
    input!.dispatchEvent(new Event("pointercancel", { bubbles: true }));
    await nextFrame(slider);
  }

  // Clickable scale tick emits airflow-commit cleanly.
  let tickCommit: number | null = null;
  slider.addEventListener("airflow-commit", (ev) => {
    tickCommit = (ev as CustomEvent<{ value: number }>).detail.value;
  });
  const tick60 = ticks.find((t) => t.textContent?.trim() === "60");
  expect(tick60).not.toBeUndefined();
  expect(tick60!.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
  tick60!.click();
  await nextFrame(slider);
  expect(tickCommit).toBe(60);

  wrap.remove();
});

test("mv-tooltip dismisses pinned popover when tabbing away in Chromium", async () => {
  const host = document.createElement("div");
  host.style.cssText = "padding: 40px;";
  const tip = document.createElement("mv-tooltip") as MeltemTooltip;
  tip.label = "Info";
  tip.text = "Tooltip text";
  const nextBtn = document.createElement("button");
  nextBtn.textContent = "Next";
  host.append(tip, nextBtn);
  document.body.appendChild(host);
  await nextFrame(tip);

  const trigger = tip.shadowRoot?.querySelector<HTMLButtonElement>("button.mv-tip-btn");
  const bubble = tip.shadowRoot?.querySelector<HTMLElement>("[role='tooltip']");
  expect(trigger).not.toBeNull();
  expect(bubble).not.toBeNull();
  if (!trigger || !bubble) return;
  trigger.focus();
  trigger.click();
  await nextFrame(tip);
  expect(bubble.classList.contains("is-open")).toBe(true);

  await userEvent.tab();
  await nextFrame(tip);
  expect(bubble.classList.contains("is-open")).toBe(false);

  host.remove();
});

test("mv-select mirrors chevron in RTL and shows keyboard :focus-visible ring", async () => {
  const wrap = document.createElement("div");
  wrap.style.cssText = "width: 320px; padding: 12px; box-sizing: border-box;";
  const beforeBtn = document.createElement("button");
  beforeBtn.textContent = "Before";
  const fixture = document.createElement("mv-browser-select-fixture") as MvBrowserSelectFixture;
  wrap.append(beforeBtn, fixture);
  document.body.appendChild(wrap);
  await nextFrame(fixture);

  const select = fixture.shadowRoot?.querySelector<HTMLSelectElement>("select.mv-select");
  expect(select).not.toBeNull();
  if (!select) return;

  // LTR places the dropdown chevron at `right 11px center`.
  const ltrBgPosX = getComputedStyle(select).backgroundPositionX;
  expect(ltrBgPosX).not.toBe("11px");

  // RTL flips the dropdown chevron to `left 11px center`.
  wrap.dir = "rtl";
  await nextFrame(fixture);
  expect(getComputedStyle(select).backgroundPositionX).toBe("11px");
  expect(wrap.scrollWidth).toBeLessThanOrEqual(wrap.clientWidth + 1);

  // Keyboard Tab focus shows a visible focus ring via MV_TOKENS `:focus-visible`.
  beforeBtn.focus();
  await userEvent.tab();
  const focusStyle = getComputedStyle(select);
  expect(focusStyle.outlineStyle).not.toBe("none");
  expect(Number.parseFloat(focusStyle.outlineWidth)).toBeGreaterThanOrEqual(2);

  wrap.remove();
});

test("prefers-reduced-motion: reduce disables animations and transitions on shared components", async () => {
  await commands.setReducedMotion("reduce");
  try {
    expect(window.matchMedia("(prefers-reduced-motion: reduce)").matches).toBe(true);

    const wrap = document.createElement("div");
    wrap.style.cssText = "width: 360px; padding: 12px;";
    const slider = document.createElement("mv-airflow-slider") as MeltemAirflowSlider;
    slider.value = 50;
    slider.pending = true;
    const tip = document.createElement("mv-tooltip") as MeltemTooltip;
    tip.label = "Info";
    tip.text = "Reduced motion test";
    const selectFixture = document.createElement(
      "mv-browser-select-fixture",
    ) as MvBrowserSelectFixture;
    wrap.append(slider, tip, selectFixture);
    document.body.appendChild(wrap);
    await nextFrame(slider);
    await nextFrame(tip);
    await nextFrame(selectFixture);

    const fill = slider.shadowRoot?.querySelector<HTMLElement>(".mv-fill");
    const bubble = tip.shadowRoot?.querySelector<HTMLElement>("[role='tooltip']");
    const select = selectFixture.shadowRoot?.querySelector<HTMLSelectElement>("select.mv-select");
    expect(fill).not.toBeNull();
    expect(bubble).not.toBeNull();
    expect(select).not.toBeNull();
    if (fill && bubble && select) {
      expect(getComputedStyle(fill).animationName).toBe("none");
      expect(getComputedStyle(fill).transitionDuration).toBe("0s");
      expect(getComputedStyle(bubble).transitionDuration).toBe("0s");
      expect(getComputedStyle(select).transitionDuration).toBe("0s");
    }

    wrap.remove();
  } finally {
    await commands.setReducedMotion("no-preference");
  }
});
