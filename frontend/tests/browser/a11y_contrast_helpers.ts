/**
 * Shared WCAG 2.1 AA contrast, color compositing, WAAPI motion, and tooltip
 * clearance utilities for the Chromium accessibility contrast suites.
 */

import { expect } from "vitest";

import type { MeltemTooltip } from "../../src/components/tooltip.ts";
import {
  applyHaTheme,
  assertTooltipClearance,
  type BrowserCardElement,
  compositeOver,
  contrastRatio,
  type MountCardOptions,
  type MountedCard,
  mountCard,
  parseRgba,
  type RgbaColor,
  type RgbColor,
  requireShadowRoot,
} from "./browser_helpers.ts";

export const WCAG_NORMAL_TEXT_RATIO = 4.5;
const WCAG_LARGE_TEXT_RATIO = 3.0;
export const WCAG_NON_TEXT_RATIO = 3.0;
// WCAG 2.1 SC 1.4.3 large text: >= 18pt (24px) regular, or >= 14pt (18.667px) bold (>= 700).
const WCAG_LARGE_TEXT_PX = 24;
const WCAG_LARGE_BOLD_TEXT_PX = (14 * 96) / 72;
const WCAG_BOLD_WEIGHT = 700;
const MIN_READABLE_FONT_PX = 12;
export const WHITE_RGB: RgbColor = [255, 255, 255];
const IACVT_SENTINEL_CSS = "rgb(255, 0, 255)";
const IACVT_SENTINEL_RGB: RgbColor = [255, 0, 255];

export function queryRequired<T extends Element = HTMLElement>(
  root: ParentNode,
  selector: string,
  context: string,
): T {
  const el = root.querySelector<T>(selector);
  expect(el, `${context}: expected element matching "${selector}"`).not.toBeNull();
  if (!el) {
    throw new Error(`${context}: missing "${selector}"`);
  }
  return el;
}

export async function withMountedCard<T extends BrowserCardElement>(
  opts: MountCardOptions,
  fn: (mounted: MountedCard<T>) => Promise<void> | void,
): Promise<void> {
  const mounted = await mountCard<T>(opts);
  try {
    await fn(mounted);
  } finally {
    mounted.cleanup();
  }
}

export async function assertCardTooltipClearance(
  cardName: string,
  card: Element,
  minTooltips = 1,
): Promise<void> {
  const root = requireShadowRoot(card, cardName);
  const tips = Array.from(root.querySelectorAll<MeltemTooltip>("mv-tooltip"));
  await Promise.all(tips.map((tip) => tip.updateComplete));
  assertTooltipClearance(cardName, root, minTooltips);
}

export function flushCssTransitions(root: Element | ShadowRoot): void {
  if (root instanceof ShadowRoot) {
    void root.host.getBoundingClientRect();
  } else {
    void root.getBoundingClientRect();
  }
  const anims =
    root instanceof ShadowRoot ? root.getAnimations() : root.getAnimations({ subtree: true });
  for (const anim of anims) {
    if (typeof CSSTransition !== "undefined" && anim instanceof CSSTransition) {
      anim.finish();
    }
  }
}

export function parseOpacity(raw: string): number {
  const value = Number.parseFloat(raw);
  if (!Number.isFinite(value)) return 1;
  return Math.min(1, Math.max(0, value));
}

function parseFontWeight(raw: string): number {
  if (raw === "bold" || raw === "bolder") return WCAG_BOLD_WEIGHT;
  const weight = Number.parseFloat(raw);
  return Number.isFinite(weight) ? weight : 400;
}

function wcagTextMinContrast(style: CSSStyleDeclaration): number {
  const fontSizePx = Number.parseFloat(style.fontSize);
  if (!Number.isFinite(fontSizePx) || fontSizePx <= 0) {
    return WCAG_NORMAL_TEXT_RATIO;
  }
  const weight = parseFontWeight(style.fontWeight);
  const isLarge =
    fontSizePx >= WCAG_LARGE_TEXT_PX ||
    (fontSizePx >= WCAG_LARGE_BOLD_TEXT_PX && weight >= WCAG_BOLD_WEIGHT);
  return isLarge ? WCAG_LARGE_TEXT_RATIO : WCAG_NORMAL_TEXT_RATIO;
}

/** Porter-Duff `source-over` of straight (non-premultiplied) RGBA `src` over `dst`. */
function sourceOver(src: Readonly<RgbaColor>, dst: Readonly<RgbaColor>): RgbaColor {
  const sa = Math.min(1, Math.max(0, src[3]));
  const da = Math.min(1, Math.max(0, dst[3]));
  if (sa <= 0) return [dst[0], dst[1], dst[2], da];
  if (sa >= 1 || da <= 0) return [src[0], src[1], src[2], sa];
  const outA = sa + da * (1 - sa);
  return [
    (src[0] * sa + dst[0] * da * (1 - sa)) / outA,
    (src[1] * sa + dst[1] * da * (1 - sa)) / outA,
    (src[2] * sa + dst[2] * da * (1 - sa)) / outA,
    outA,
  ];
}

function parentAcrossShadow(el: Element): Element | null {
  if (el.parentElement) return el.parentElement;
  const root = el.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

/**
 * Composite an element-local RGBA sample bottom-up through `startEl` and all
 * ancestors up to `stopAt`, faithfully applying each element's background fill
 * and isolated CSS `opacity` group before flattening over `baseBg`.
 */
function compositeThroughAncestors(
  leaf: Readonly<RgbaColor>,
  startEl: Element | null,
  baseBg: Readonly<RgbColor>,
  stopAt?: Element,
): RgbColor {
  let pixel: RgbaColor = [leaf[0], leaf[1], leaf[2], leaf[3]];
  let cur = startEl;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    const style = getComputedStyle(cur);
    pixel = sourceOver(pixel, parseRgba(style.backgroundColor));
    const opacity = parseOpacity(style.opacity);
    pixel = [pixel[0], pixel[1], pixel[2], pixel[3] * opacity];
    if (cur === stopAt) break;
    cur = parentAcrossShadow(cur);
  }
  return compositeOver(pixel, baseBg);
}

export function renderedBackground(
  el: Element,
  baseBg: Readonly<RgbColor>,
  stopAt?: Element,
): RgbColor {
  return compositeThroughAncestors([0, 0, 0, 0], el, baseBg, stopAt);
}

export function renderedBackdrop(
  el: Element,
  baseBg: Readonly<RgbColor>,
  stopAt?: Element,
): RgbColor {
  if (el === stopAt) {
    return [baseBg[0], baseBg[1], baseBg[2]];
  }
  return compositeThroughAncestors([0, 0, 0, 0], parentAcrossShadow(el), baseBg, stopAt);
}

export function renderedForeground(
  el: Element,
  baseBg: Readonly<RgbColor>,
  stopAt?: Element,
): RgbColor {
  return compositeThroughAncestors(parseRgba(getComputedStyle(el).color), el, baseBg, stopAt);
}

export function renderedBorderColor(
  el: Element,
  cssColor: string,
  baseBg: Readonly<RgbColor>,
  stopAt?: Element,
): RgbColor {
  return compositeThroughAncestors(parseRgba(cssColor), el, baseBg, stopAt);
}

function getWaapiAnimations(el: Element): Animation[] {
  return el.getAnimations().filter((anim) => {
    if (typeof CSSAnimation !== "undefined" && anim instanceof CSSAnimation) return false;
    if (typeof CSSTransition !== "undefined" && anim instanceof CSSTransition) return false;
    return true;
  });
}

export function assertWaapiState(
  el: Element,
  expectedState: "running" | "paused",
  label: string,
  expectedRate?: { readonly exact?: number; readonly max?: number },
): void {
  const anims = getWaapiAnimations(el);
  expect(anims.length, `${label}: expected active WAAPI animation`).toBeGreaterThan(0);
  for (const anim of anims) {
    expect(anim.playState, `${label}: WAAPI playState`).toBe(expectedState);
    expect(anim.playbackRate, `${label}: WAAPI playbackRate > 0`).toBeGreaterThan(0);
    if (expectedRate?.exact !== undefined) {
      expect(anim.playbackRate, `${label}: WAAPI playbackRate`).toBeCloseTo(expectedRate.exact, 2);
    }
    if (expectedRate?.max !== undefined) {
      expect(
        anim.playbackRate,
        `${label}: WAAPI playbackRate <= ${expectedRate.max}`,
      ).toBeLessThanOrEqual(expectedRate.max);
    }
  }
  const rateAttr = Number.parseFloat(el.getAttribute("data-mv-rate") ?? "0");
  expect(rateAttr, `${label}: data-mv-rate > 0`).toBeGreaterThan(0);
}

export function assertWaapiReducedMotionStopped(el: Element, label: string): void {
  const anims = el.getAnimations();
  const running = anims.filter((anim) => anim.playState === "running");
  expect(running.length, `${label}: zero running animations under reduced motion`).toBe(0);
  expect(getWaapiAnimations(el).length, `${label}: WAAPI animations cancelled`).toBe(0);
  expect(el.getAttribute("data-mv-rate"), `${label}: data-mv-rate reset to 0`).toBe("0");
}

export function resolveCssTokenRgba(
  container: ParentNode,
  token: string,
  label: string,
): RgbaColor {
  const sentinel = document.createElement("span");
  sentinel.style.color = IACVT_SENTINEL_CSS;
  const probeEl = document.createElement("span");
  probeEl.style.color = `var(${token})`;
  sentinel.appendChild(probeEl);
  container.appendChild(sentinel);
  try {
    const rgba = parseRgba(getComputedStyle(probeEl).color);
    expect(rgba[3], `${label} (${token}) alpha`).toBeGreaterThan(0);
    expect(rgba.slice(0, 3), `${label} (${token}) must not IACVT-inherit sentinel`).not.toEqual(
      IACVT_SENTINEL_RGB,
    );
    return rgba;
  } finally {
    sentinel.remove();
  }
}

export function assertVisibleBox(el: Element, style: CSSStyleDeclaration, label: string): void {
  expect(style.visibility, `${label} visibility`).toBe("visible");
  expect(parseOpacity(style.opacity), `${label} opacity`).toBeGreaterThan(0);
  const rect = el.getBoundingClientRect();
  expect(rect.width, `${label} rendered width`).toBeGreaterThan(0);
  expect(rect.height, `${label} rendered height`).toBeGreaterThan(0);
}

export function assertTextContrast(
  el: Element,
  baseBg: Readonly<RgbColor>,
  label: string,
  stopAt?: Element,
): void {
  const style = getComputedStyle(el);
  assertVisibleBox(el, style, label);
  expect(
    Number.parseFloat(style.fontSize),
    `${label} >= ${MIN_READABLE_FONT_PX}px readability floor`,
  ).toBeGreaterThanOrEqual(MIN_READABLE_FONT_PX);
  const fg = renderedForeground(el, baseBg, stopAt);
  const bg = renderedBackground(el, baseBg, stopAt);
  expect(contrastRatio(fg, bg), label).toBeGreaterThanOrEqual(wcagTextMinContrast(style));
}

export function assertPlaceholderContrast(
  el: HTMLInputElement | HTMLTextAreaElement,
  baseBg: Readonly<RgbColor>,
  label: string,
  stopAt?: Element,
): void {
  const style = getComputedStyle(el);
  assertVisibleBox(el, style, label);
  expect(
    Number.parseFloat(style.fontSize),
    `${label} >= ${MIN_READABLE_FONT_PX}px readability floor`,
  ).toBeGreaterThanOrEqual(MIN_READABLE_FONT_PX);
  const phStyle = getComputedStyle(el, "::placeholder");
  const rawPh = parseRgba(phStyle.color);
  const phOpacity = parseOpacity(phStyle.opacity);
  const fg = compositeThroughAncestors(
    [rawPh[0], rawPh[1], rawPh[2], rawPh[3] * phOpacity],
    el,
    baseBg,
    stopAt,
  );
  const bg = renderedBackground(el, baseBg, stopAt);
  expect(contrastRatio(fg, bg), label).toBeGreaterThanOrEqual(wcagTextMinContrast(style));
}

/**
 * Apply Home Assistant Core theme overrides on top of `applyHaTheme(dark)`:
 * `#e5e5e5` primary text in Dark mode and `#e5e5e5` secondary background in Light mode.
 */
export function applyHaCoreTheme(dark: boolean): RgbColor {
  const cardBg = applyHaTheme(dark);
  if (dark) {
    document.documentElement.style.setProperty("--primary-text-color", "#e5e5e5");
  } else {
    document.documentElement.style.setProperty("--secondary-background-color", "#e5e5e5");
  }
  return cardBg;
}

export function assertBoxContrastAgainstBackdrop(
  el: Element,
  baseBg: Readonly<RgbColor>,
  label: string,
  stopAt?: Element,
): void {
  const style = getComputedStyle(el);
  assertVisibleBox(el, style, label);
  const boxRgb = renderedBackground(el, baseBg, stopAt);
  const backdropRgb = renderedBackdrop(el, baseBg, stopAt);
  expect(contrastRatio(boxRgb, backdropRgb), label).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
}
