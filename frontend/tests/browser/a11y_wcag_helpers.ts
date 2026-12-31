/**
 * Shared DOM, Shadow DOM, ARIA, focus-ring, touch-target, and animation
 * inspection utilities for the WCAG 2.2 AA browser test suites.
 */

import { expect } from "vitest";

import type { HomeAssistant } from "../../src/types.ts";
import {
  type BrowserCardElement,
  type BrowserCardTag,
  type MountCardOptions,
  type MountedCard,
  mountCard,
  requireShadowRoot,
} from "./browser_helpers.ts";

export const WCAG_MIN_TARGET_PX = 24;
export const TARGET_TOLERANCE_PX = 0.25;
export const MIN_FOCUS_OUTLINE_PX = 2;
export const WCAG_FOCUS_CONTRAST_RATIO = 3.0;
export const MAX_TAB_STEPS_PER_CARD = 140;

export const INTERACTIVE_SELECTOR = [
  "button",
  "summary",
  "a[href]",
  'input:not([type="hidden"])',
  "select",
  "textarea",
  '[role="button"]',
  '[role="switch"]',
  '[role="slider"]',
  '[role="tab"]',
  '[role="menuitem"]',
  '[role="menuitemradio"]',
  '[role="menuitemcheckbox"]',
  '[role="application"]',
  '[tabindex="0"]',
].join(", ");

export const VALID_ARIA_BOOLEAN = new Set(["true", "false"]);
export const VALID_ARIA_TRISTATE = new Set(["true", "false", "mixed"]);
export const VALID_ARIA_INVALID = new Set(["true", "false", "grammar", "spelling"]);
export const VALID_ARIA_LIVE = new Set(["off", "polite", "assertive"]);

export interface CardAuditSpec {
  readonly id: string;
  readonly tag: BrowserCardTag;
  readonly config: Record<string, unknown>;
  readonly makeHass: () => HomeAssistant;
  readonly waitForSelector: string;
  readonly afterMount?: (card: BrowserCardElement) => Promise<void>;
}

// ---------------------------------------------------------------------------
// Generic DOM, Shadow DOM & Accessibility Inspection Helpers
// ---------------------------------------------------------------------------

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

export async function nextFrame(
  ...elements: ReadonlyArray<{ updateComplete?: Promise<boolean> } | null | undefined>
): Promise<void> {
  await Promise.all(elements.map((el) => el?.updateComplete));
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}

export async function settleNestedLitComponents(root: ParentNode): Promise<void> {
  const nested = walkComposedElements(root).filter(
    (el): el is HTMLElement & { updateComplete: Promise<boolean> } =>
      "updateComplete" in el &&
      typeof (el as { updateComplete?: unknown }).updateComplete === "object",
  );
  await Promise.all(nested.map((el) => el.updateComplete));
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}

export async function withMountedCard<T extends BrowserCardElement>(
  opts: MountCardOptions,
  fn: (mounted: MountedCard<T>) => Promise<void> | void,
): Promise<void> {
  const mounted = await mountCard<T>(opts);
  try {
    await settleNestedLitComponents(requireShadowRoot(mounted.card, opts.tag));
    await fn(mounted);
  } finally {
    mounted.cleanup();
  }
}

/** Collect every Element inside `root`, descending into nested open ShadowRoots. */
export function walkComposedElements(root: ParentNode): Element[] {
  const result: Element[] = [];
  const visit = (node: ParentNode): void => {
    for (const child of Array.from(node.children)) {
      result.push(child);
      if (child.shadowRoot) {
        visit(child.shadowRoot);
      }
      visit(child);
    }
  };
  visit(root);
  return result;
}

/** Collect `root` plus every nested open ShadowRoot underneath it. */
export function collectShadowRoots(root: ShadowRoot): ShadowRoot[] {
  const roots: ShadowRoot[] = [root];
  for (const el of walkComposedElements(root)) {
    if (el.shadowRoot) {
      roots.push(el.shadowRoot);
    }
  }
  return roots;
}

/** Build a human-readable selector trace across Shadow DOM boundaries. */
export function describeElement(el: Element): string {
  const parts: string[] = [];
  let cur: Element | null = el;
  while (cur) {
    const tag = cur.tagName.toLowerCase();
    const idPart = cur.id ? `#${cur.id}` : "";
    const clsList = Array.from(cur.classList).slice(0, 3);
    const clsPart = clsList.length > 0 ? `.${clsList.join(".")}` : "";
    const role = cur.getAttribute("role");
    const rolePart = role ? `[role="${role}"]` : "";
    parts.unshift(`${tag}${idPart}${clsPart}${rolePart}`);
    const root = cur.getRootNode();
    if (root instanceof ShadowRoot) {
      cur = root.host;
    } else {
      break;
    }
  }
  return parts.join(" >> ");
}

function parentAcrossShadow(el: Element): Element | null {
  if (el.parentElement) return el.parentElement;
  const root = el.getRootNode();
  return root instanceof ShadowRoot ? root.host : null;
}

export function isAriaHiddenInTree(el: Element): boolean {
  let cur: Element | null = el;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    if (cur.getAttribute("aria-hidden") === "true") return true;
    cur = parentAcrossShadow(cur);
  }
  return false;
}

function isSrOnlyClipped(style: CSSStyleDeclaration, rect: DOMRect): boolean {
  return rect.width <= 1.5 && rect.height <= 1.5 && style.overflow === "hidden";
}

export function isRenderedNotHidden(el: Element): boolean {
  let cur: Element | null = el;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    if (cur.hasAttribute("hidden")) return false;
    const style = getComputedStyle(cur);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      style.visibility === "collapse"
    ) {
      return false;
    }
    cur = parentAcrossShadow(cur);
  }
  return true;
}

export function isElementVisible(el: Element): boolean {
  if (!isRenderedNotHidden(el)) return false;
  const style = getComputedStyle(el);
  if (Number.parseFloat(style.opacity) === 0) return false;
  const rect = el.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  if (isSrOnlyClipped(style, rect)) return false;

  let cur = parentAcrossShadow(el);
  while (cur && cur !== document.body && cur !== document.documentElement) {
    if (Number.parseFloat(getComputedStyle(cur).opacity) === 0) {
      return false;
    }
    cur = parentAcrossShadow(cur);
  }
  return true;
}

export function isControlDisabled(el: Element): boolean {
  if (el.matches(":disabled")) return true;
  if (el.getAttribute("aria-disabled") === "true") return true;
  return false;
}

function extractAccessibleText(node: Node, skipNode?: Node): string {
  if (node === skipNode) return "";
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent ?? "";
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const el = node as Element;
  if (el.getAttribute("aria-hidden") === "true") return "";
  const style = getComputedStyle(el);
  if (style.display === "none" || style.visibility === "hidden") return "";

  const ariaLabel = el.getAttribute("aria-label")?.trim();
  if (ariaLabel && (el.getAttribute("role") === "img" || el.tagName === "IMG")) {
    return ariaLabel;
  }

  if (el instanceof HTMLSlotElement) {
    const assigned = el.assignedNodes({ flatten: true });
    if (assigned.length > 0) {
      return assigned.map((child) => extractAccessibleText(child, skipNode)).join(" ");
    }
  }

  let out = "";
  for (const child of Array.from(el.childNodes)) {
    out += ` ${extractAccessibleText(child, skipNode)}`;
  }
  return out;
}

/**
 * Extract only visually rendered label text from a control (excluding hidden,
 * `aria-hidden`, zero-opacity, and visually-clipped `.mv-sr-only` nodes) for
 * WCAG 2.1/2.2 SC 2.5.3 Label in Name verification.
 */
export function extractVisibleLabelText(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent ?? "";
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return "";
  const el = node as Element;
  if (el.hasAttribute("hidden") || el.getAttribute("aria-hidden") === "true") return "";
  const style = getComputedStyle(el);
  if (
    style.display === "none" ||
    style.visibility === "hidden" ||
    style.visibility === "collapse" ||
    Number.parseFloat(style.opacity) === 0
  ) {
    return "";
  }
  const rect = el.getBoundingClientRect();
  if (isSrOnlyClipped(style, rect)) return "";

  if (el instanceof HTMLSlotElement) {
    const assigned = el.assignedNodes({ flatten: true });
    if (assigned.length > 0) {
      return assigned.map((child) => extractVisibleLabelText(child)).join(" ");
    }
  }

  let out = "";
  for (const child of Array.from(el.childNodes)) {
    out += ` ${extractVisibleLabelText(child)}`;
  }
  return out.replace(/\s+/g, " ").trim();
}

export function normalizeLabelText(text: string): string {
  return text.normalize("NFKC").replace(/\s+/g, " ").trim().toLocaleLowerCase();
}

export function hasAlphanumericLabel(text: string): boolean {
  return /[\p{L}\p{N}]/u.test(text);
}

function resolveIdsText(root: Document | ShadowRoot, idList: string): string {
  const parts: string[] = [];
  for (const id of idList.trim().split(/\s+/)) {
    if (!id) continue;
    const target = root.getElementById(id);
    if (!target) continue;
    const labelAttr = target.getAttribute("aria-label")?.trim();
    const text = labelAttr || extractAccessibleText(target).replace(/\s+/g, " ").trim();
    if (text) parts.push(text);
  }
  return parts.join(" ").trim();
}

/**
 * Compute an interactive element's accessible name per WAI-ARIA AccName core rules:
 * `aria-labelledby` -> `aria-label` -> associated `<label>` -> non-hidden textContent.
 */
export function computeAccessibleName(el: Element): string {
  const root = el.getRootNode();
  const labelledBy = el.getAttribute("aria-labelledby")?.trim();
  if (labelledBy && (root instanceof Document || root instanceof ShadowRoot)) {
    const fromIds = resolveIdsText(root, labelledBy);
    if (fromIds) return fromIds;
  }

  const ariaLabel = el.getAttribute("aria-label")?.trim();
  if (ariaLabel) return ariaLabel;

  if (
    el instanceof HTMLInputElement ||
    el instanceof HTMLSelectElement ||
    el instanceof HTMLTextAreaElement
  ) {
    if (el.id && (root instanceof Document || root instanceof ShadowRoot)) {
      const explicitLabel = root.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (explicitLabel) {
        const text = extractAccessibleText(explicitLabel, el).replace(/\s+/g, " ").trim();
        if (text) return text;
      }
    }
    const wrappingLabel = el.closest("label");
    if (wrappingLabel) {
      const text = extractAccessibleText(wrappingLabel, el).replace(/\s+/g, " ").trim();
      if (text) return text;
    }
  }

  return extractAccessibleText(el).replace(/\s+/g, " ").trim();
}

export function getDeepActiveElement(root: Document | ShadowRoot = document): Element | null {
  let active = root.activeElement;
  while (active?.shadowRoot?.activeElement) {
    active = active.shadowRoot.activeElement;
  }
  return active;
}

/**
 * Resolve the visual element that carries `:focus-visible` outline for a focused control.
 * Supports intentional `:has(:focus-visible)` container focus delegation
 * (`.mv-track-shell` in `mv-airflow-slider`, `.us-num-wrap` in `meltem-unit-settings-card`).
 */
export function resolveFocusRingElement(focused: Element): Element {
  const selfStyle = getComputedStyle(focused);
  if (
    selfStyle.outlineStyle !== "none" &&
    Number.parseFloat(selfStyle.outlineWidth) >= MIN_FOCUS_OUTLINE_PX
  ) {
    return focused;
  }
  if (focused.matches("input.mv-range-input")) {
    const shell = focused.closest(".mv-track-shell");
    if (shell) return shell;
  }
  if (focused.matches("input.us-num-input")) {
    const wrap = focused.closest(".us-num-wrap");
    if (wrap) return wrap;
  }
  return focused;
}

/**
 * Check whether an element's visual `:focus-visible` outline box gets clipped
 * by an ancestor with `overflow: hidden` or `overflow: clip`.
 */
export function findOutlineClipAncestor(ringTarget: Element): string | null {
  const style = getComputedStyle(ringTarget);
  const width = Number.parseFloat(style.outlineWidth);
  const offset = Number.parseFloat(style.outlineOffset);
  const outward = (Number.isFinite(width) ? width : 0) + (Number.isFinite(offset) ? offset : 0);
  if (outward <= 0) return null;

  const rect = ringTarget.getBoundingClientRect();
  const outLeft = rect.left - outward;
  const outRight = rect.right + outward;
  const outTop = rect.top - outward;
  const outBottom = rect.bottom + outward;

  let cur = parentAcrossShadow(ringTarget);
  while (cur && cur !== document.body && cur !== document.documentElement) {
    const pStyle = getComputedStyle(cur);
    const clipsX = pStyle.overflowX === "hidden" || pStyle.overflowX === "clip";
    const clipsY = pStyle.overflowY === "hidden" || pStyle.overflowY === "clip";
    if (clipsX || clipsY) {
      const pRect = cur.getBoundingClientRect();
      const clippedX = clipsX && (outLeft < pRect.left - 0.5 || outRight > pRect.right + 0.5);
      const clippedY = clipsY && (outTop < pRect.top - 0.5 || outBottom > pRect.bottom + 0.5);
      if (clippedX || clippedY) {
        return describeElement(cur);
      }
    }
    cur = parentAcrossShadow(cur);
  }
  return null;
}

/**
 * Verify the focused control (or its focus-delegating wrapper) is not covered by another
 * element at its visual center (WCAG 2.2 SC 2.4.11 Focus Not Obscured).
 * Returns `null` when unobstructed, or a description of the covering element.
 */
export function findObscuringElement(focused: Element, ringTarget: Element): string | null {
  const rect = ringTarget.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return "zero-area target";
  const cx = Math.min(window.innerWidth - 1, Math.max(1, rect.left + rect.width / 2));
  const cy = Math.min(window.innerHeight - 1, Math.max(1, rect.top + rect.height / 2));

  let hit: Element | null = document.elementFromPoint(cx, cy);
  let lastHit: Element | null = hit;
  while (hit) {
    lastHit = hit;
    if (
      hit === focused ||
      hit === ringTarget ||
      focused.contains(hit) ||
      ringTarget.contains(hit)
    ) {
      return null;
    }
    const slot = hit.assignedSlot;
    if (slot && (focused.contains(slot) || ringTarget.contains(slot))) {
      return null;
    }
    const nextShadowHit: Element | null = hit.shadowRoot?.elementFromPoint(cx, cy) ?? null;
    if (!nextShadowHit || nextShadowHit === hit) break;
    hit = nextShadowHit;
  }
  return lastHit ? describeElement(lastHit) : "none";
}

/**
 * Measure raw DOM target box dimensions for WCAG 2.2 SC 2.5.8 (`>= 24×24 CSS px`).
 */
export function measureRawTargetBox(el: Element): {
  readonly width: number;
  readonly height: number;
} {
  const rect = el.getBoundingClientRect();
  return {
    width: rect.width,
    height: rect.height,
  };
}

export function isRunningAnimation(style: CSSStyleDeclaration): boolean {
  const names = style.animationName.split(",").map((s) => s.trim());
  const durations = style.animationDuration.split(",").map((s) => Number.parseFloat(s.trim()));
  const states = style.animationPlayState.split(",").map((s) => s.trim());

  for (let i = 0; i < names.length; i += 1) {
    const name = names[i];
    if (!name || name === "none") continue;
    const dur = durations[i % durations.length] ?? 0;
    const state = states[i % states.length] ?? "running";
    if (dur > 0 && state !== "paused") {
      return true;
    }
  }
  return false;
}

/**
 * Collect every running Web Animation (CSS animation, CSS transition, or WAAPI
 * animation) across `root` and all nested open ShadowRoots using
 * `getAnimations({ subtree: true })`.
 */
export function getRunningSubtreeAnimations(root: ShadowRoot): Animation[] {
  const seen = new Set<Animation>();
  for (const sr of collectShadowRoots(root)) {
    for (const child of Array.from(sr.children)) {
      if (typeof child.getAnimations === "function") {
        for (const anim of child.getAnimations({ subtree: true })) {
          seen.add(anim);
        }
      }
    }
    if (typeof sr.getAnimations === "function") {
      for (const anim of sr.getAnimations()) {
        seen.add(anim);
      }
    }
  }
  return Array.from(seen).filter((anim) => anim.playState === "running" && anim.playbackRate !== 0);
}

export function describeAnimation(label: string, anim: Animation): string {
  const effect = anim.effect;
  const target =
    effect instanceof KeyframeEffect && effect.target instanceof Element
      ? describeElement(effect.target)
      : "unknown-target";
  const cssName = "animationName" in anim ? String((anim as CSSAnimation).animationName) : "";
  const kind = cssName ? `CSSAnimation(${cssName})` : anim.constructor.name;
  return `${label} -> ${target}: ${kind} playState=${anim.playState} playbackRate=${anim.playbackRate}`;
}

// ---------------------------------------------------------------------------
