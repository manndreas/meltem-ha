/**
 * Shared DOM query, touch-target, color-compositing, hover, and tooltip helpers
 * for the Chromium control-card browser test suites.
 */

import { expect } from "vitest";
import { userEvent } from "vitest/browser";

import type { MeltemTooltip } from "../../src/components/tooltip.ts";
import { compositeOver, parseRgba, type RgbColor } from "./browser_helpers.ts";

export function requireEl<T extends Element = HTMLElement>(
  root: ParentNode | null | undefined,
  selector: string,
): T {
  if (!root) {
    throw new Error(`Expected query root to exist for "${selector}"`);
  }
  const el = root.querySelector<T>(selector);
  if (!el) {
    throw new Error(`Expected element matching "${selector}"`);
  }
  return el;
}

export function rectOf(root: ParentNode | null | undefined, selector: string): DOMRect {
  return requireEl(root, selector).getBoundingClientRect();
}

export function expectTouchTarget(target: Element | DOMRect, minPx = 24, label?: string): void {
  const rect = target instanceof Element ? target.getBoundingClientRect() : target;
  expect(rect.height, label ? `${label} height` : undefined).toBeGreaterThanOrEqual(minPx);
  expect(rect.width, label ? `${label} width` : undefined).toBeGreaterThanOrEqual(minPx);
}

export function resolvedBg(el: Element, parentBg: RgbColor): RgbColor {
  return compositeOver(parseRgba(getComputedStyle(el).backgroundColor), parentBg);
}

export function resolvedFg(el: Element, bg: RgbColor): RgbColor {
  return compositeOver(parseRgba(getComputedStyle(el).color), bg);
}

export async function withHover<T>(
  el: HTMLElement,
  fn: () => T | Promise<T>,
  label?: string,
): Promise<T> {
  el.style.transition = "none";
  expect(el.matches(":hover"), label ? `${label} should not start hovered` : undefined).toBe(false);
  await userEvent.hover(el);
  try {
    expect(el.matches(":hover"), label ? `${label} should match :hover` : undefined).toBe(true);
    return await fn();
  } finally {
    await userEvent.unhover(el);
  }
}

export async function assertHoverPreservesStyles(
  el: HTMLElement,
  label: string,
  opts: { checkBorder?: boolean } = {},
): Promise<void> {
  const checkBorder = opts.checkBorder ?? true;
  el.style.transition = "none";
  const bgBefore = getComputedStyle(el).backgroundColor;
  const borderBefore = checkBorder ? getComputedStyle(el).borderColor : null;
  await withHover(
    el,
    () => {
      expect(getComputedStyle(el).backgroundColor, `${label} hover background`).toBe(bgBefore);
      if (borderBefore !== null) {
        expect(getComputedStyle(el).borderColor, `${label} hover border`).toBe(borderBefore);
      }
    },
    label,
  );
}

export async function withRemovedCssVar<T>(name: string, fn: () => T | Promise<T>): Promise<T> {
  const rootStyle = document.documentElement.style;
  const prevValue = rootStyle.getPropertyValue(name);
  const prevPriority = rootStyle.getPropertyPriority(name);
  rootStyle.removeProperty(name);
  try {
    return await fn();
  } finally {
    if (prevValue) {
      rootStyle.setProperty(name, prevValue, prevPriority);
    } else {
      rootStyle.removeProperty(name);
    }
  }
}

export async function toggleTooltip(
  root: ParentNode | null | undefined,
  selector: string,
  expectedOpen: boolean,
  label: string,
): Promise<HTMLElement> {
  const tip = requireEl<MeltemTooltip>(root, selector);
  requireEl<HTMLButtonElement>(tip.shadowRoot, "button.mv-tip-btn").click();
  await tip.updateComplete;
  const bubble = requireEl<HTMLElement>(tip.shadowRoot, '[role="tooltip"]');
  expect(bubble.classList.contains("is-open"), `${label} open state`).toBe(expectedOpen);
  return bubble;
}
