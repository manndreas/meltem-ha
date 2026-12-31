/**
 * Automated WCAG 2.2 AA browser accessibility suite in real Chromium.
 *
 * Complements `a11y_contrast.browser.test.ts` (color contrast and tooltip
 * halo clearance) and `components.browser.test.ts` (shared component unit
 * geometry) by auditing all 11 Meltem cards (including secondary layouts,
 * menus, disclosures, drawers, and error/validation states) plus
 * `<mv-airflow-slider>` and `<mv-tooltip>` across:
 *   1. Accessible names, `<h2>` heading landmarks, Label in Name (2.5.3),
 *      ARIA state/relationship, prohibited generic `aria-label`, duplicate-ID &
 *      landmark semantics (4.1.2, 1.3.1, 2.5.3)
 *   2. Keyboard operability, `:focus-visible` outline & contrast (Light/Dark),
 *      roving tabindex (LTR/RTL), focus-not-obscured & Escape dismissal (2.1.1, 2.4.7, 2.4.11)
 *   3. Raw DOM touch target sizes (`>= 24×24px`) at mobile (360px) and desktop (1280px) (WCAG 2.2 SC 2.5.8)
 *   4. Reduced motion across CSS and Web Animations API (WAAPI) animations (2.3.3)
 *   5. RTL & 320px/360px reflow with zero horizontal overflow (1.4.10)
 */

import { describe, expect, it, vi } from "vitest";
import { commands, page, userEvent } from "vitest/browser";

import type { MeltemClimateChartCard } from "../../src/cards/climate_chart/climate-chart-card.ts";
import type { MeltemCrossVentilationCard } from "../../src/cards/cross_vent/cross-vent-card.ts";
import type { MeltemDeviceConfigHubCard } from "../../src/cards/device_config_hub/device-config-hub-card.ts";
import type { MeltemFilterMaintenanceCard } from "../../src/cards/filters/filter-maintenance-card.ts";
import type { MeltemHouseControlCard } from "../../src/cards/house/house-card.ts";
import { houseCrossVentFavoritesStorageKey } from "../../src/cards/house/house-logic.ts";
import type { MeltemRoomCard } from "../../src/cards/room/room-card.ts";
import type { MeltemScheduleCard } from "../../src/cards/schedule/schedule-card.ts";
import type { MeltemSystemHealthCard } from "../../src/cards/system_health/system-health-card.ts";
import type { MeltemUnitSettingsCard } from "../../src/cards/unit_settings/unit-settings-card.ts";
import { MeltemAirflowSlider } from "../../src/components/airflow_slider.ts";
import { MeltemTooltip } from "../../src/components/tooltip.ts";
import type { RoomOverviewPayload } from "../../src/generated/ws_types.ts";
import type { HomeAssistant } from "../../src/types.ts";
import {
  makeFilterHistoryEntry,
  makeFilterMaintenanceItem,
  makeFilterReferenceGuide,
  makeFilterReferenceItem,
  makeSettingField,
  makeSystemHealthGateway,
  makeSystemHealthReadGroup,
  makeSystemHealthSelfTest,
  makeSystemHealthSelfTestStep,
  makeSystemHealthSelfTestUnit,
  makeSystemHealthUnit,
  makeVentilationConcept,
} from "../helpers/fixtures.ts";
import { makeSubHass } from "../helpers/hass.ts";
import {
  applyHaTheme,
  assertNoOverflow,
  type BrowserCardElement,
  type BrowserCardTag,
  compositeOver,
  contrastRatio,
  type MountCardOptions,
  type MountedCard,
  makeBrowserChartMeta,
  makeBrowserCrossVentPayload,
  makeBrowserDeviceConfigHubPayload,
  makeBrowserFilterPayload,
  makeBrowserHass,
  makeBrowserHealthPayload,
  makeBrowserHousePayload,
  makeBrowserMatrixPayload,
  makeBrowserMultiRoomMeta,
  makeBrowserRoomPayload,
  makeBrowserUnitSchedulePayload,
  makeBrowserUnitSettingsPayload,
  mountCard,
  parseRgba,
  type RgbColor,
  setupBrowserSuite,
  TEST_NOW_MS,
} from "./browser_helpers.ts";

setupBrowserSuite();

const WCAG_MIN_TARGET_PX = 24;
const TARGET_TOLERANCE_PX = 0.25;
const MIN_FOCUS_OUTLINE_PX = 2;
const WCAG_FOCUS_CONTRAST_RATIO = 3.0;
const MAX_TAB_STEPS_PER_CARD = 140;

const INTERACTIVE_SELECTOR = [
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

const VALID_ARIA_BOOLEAN = new Set(["true", "false"]);
const VALID_ARIA_TRISTATE = new Set(["true", "false", "mixed"]);
const VALID_ARIA_INVALID = new Set(["true", "false", "grammar", "spelling"]);
const VALID_ARIA_LIVE = new Set(["off", "polite", "assertive"]);

interface CardAuditSpec {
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

function requireShadowRoot(el: Element, context: string): ShadowRoot {
  const root = el.shadowRoot;
  expect(root, `${context}: shadowRoot must exist`).not.toBeNull();
  if (!root) {
    throw new Error(`${context}: missing shadowRoot`);
  }
  return root;
}

function queryRequired<T extends Element = HTMLElement>(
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

async function nextFrame(
  ...elements: ReadonlyArray<{ updateComplete?: Promise<boolean> } | null | undefined>
): Promise<void> {
  await Promise.all(elements.map((el) => el?.updateComplete));
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}

async function settleNestedLitComponents(root: ParentNode): Promise<void> {
  const nested = walkComposedElements(root).filter(
    (el): el is HTMLElement & { updateComplete: Promise<boolean> } =>
      "updateComplete" in el &&
      typeof (el as { updateComplete?: unknown }).updateComplete === "object",
  );
  await Promise.all(nested.map((el) => el.updateComplete));
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
}

async function withMountedCard<T extends BrowserCardElement>(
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
function walkComposedElements(root: ParentNode): Element[] {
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
function collectShadowRoots(root: ShadowRoot): ShadowRoot[] {
  const roots: ShadowRoot[] = [root];
  for (const el of walkComposedElements(root)) {
    if (el.shadowRoot) {
      roots.push(el.shadowRoot);
    }
  }
  return roots;
}

/** Build a human-readable selector trace across Shadow DOM boundaries. */
function describeElement(el: Element): string {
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

function isAriaHiddenInTree(el: Element): boolean {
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

function isRenderedNotHidden(el: Element): boolean {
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

function isElementVisible(el: Element): boolean {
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

function isControlDisabled(el: Element): boolean {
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
function extractVisibleLabelText(node: Node): string {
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

function normalizeLabelText(text: string): string {
  return text.normalize("NFKC").replace(/\s+/g, " ").trim().toLocaleLowerCase();
}

function hasAlphanumericLabel(text: string): boolean {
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
function computeAccessibleName(el: Element): string {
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

function getDeepActiveElement(root: Document | ShadowRoot = document): Element | null {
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
function resolveFocusRingElement(focused: Element): Element {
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
function findOutlineClipAncestor(ringTarget: Element): string | null {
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
function findObscuringElement(focused: Element, ringTarget: Element): string | null {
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
function measureRawTargetBox(el: Element): {
  readonly width: number;
  readonly height: number;
} {
  const rect = el.getBoundingClientRect();
  return {
    width: rect.width,
    height: rect.height,
  };
}

function isRunningAnimation(style: CSSStyleDeclaration): boolean {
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
function getRunningSubtreeAnimations(root: ShadowRoot): Animation[] {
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

function describeAnimation(label: string, anim: Animation): string {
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
// All 11 Card Fixture Builders (rich interactive & secondary states)
// ---------------------------------------------------------------------------

function makeSampleChartHistory(): Record<string, Array<{ s: string; lu: number }>> {
  const t0 = (TEST_NOW_MS - 3_600_000) / 1000;
  const t1 = (TEST_NOW_MS - 1_800_000) / 1000;
  const t2 = TEST_NOW_MS / 1000;
  return {
    "sensor.living_extract_temp": [
      { s: "21.2", lu: t0 },
      { s: "21.5", lu: t1 },
      { s: "21.8", lu: t2 },
    ],
    "sensor.living_supply_temp": [
      { s: "19.0", lu: t0 },
      { s: "19.3", lu: t1 },
      { s: "19.6", lu: t2 },
    ],
    "sensor.living_outdoor_temp": [
      { s: "4.0", lu: t0 },
      { s: "4.2", lu: t1 },
      { s: "4.5", lu: t2 },
    ],
    "sensor.living_exhaust_temp": [
      { s: "6.4", lu: t0 },
      { s: "6.6", lu: t1 },
      { s: "6.8", lu: t2 },
    ],
  };
}

function makeRichHealthPayload() {
  const base = makeBrowserHealthPayload();
  return makeBrowserHealthPayload({
    units: [
      makeSystemHealthUnit({
        ...base.units[0],
        read_groups: [
          {
            group: "flow",
            stale: false,
            consecutive_failures: 0,
            last_successful_read: "2026-12-22T19:59:50Z",
            last_attempt: "2026-12-22T19:59:50Z",
            last_error: null,
          },
          {
            group: "temperature",
            stale: false,
            consecutive_failures: 0,
            last_successful_read: "2026-12-22T19:59:40Z",
            last_attempt: "2026-12-22T19:59:40Z",
            last_error: null,
          },
          {
            group: "humidity",
            stale: false,
            consecutive_failures: 0,
            last_successful_read: "2026-12-22T19:59:30Z",
            last_attempt: "2026-12-22T19:59:30Z",
            last_error: null,
          },
          {
            group: "co2",
            stale: false,
            consecutive_failures: 0,
            last_successful_read: "2026-12-22T19:59:20Z",
            last_attempt: "2026-12-22T19:59:20Z",
            last_error: null,
          },
          {
            group: "filter",
            stale: true,
            consecutive_failures: 2,
            last_successful_read: "2026-12-22T19:50:00Z",
            last_attempt: "2026-12-22T19:59:10Z",
            last_error: "ModbusTimeoutError",
          },
        ],
      }),
      base.units[1],
    ],
  });
}

function makeSelfTestRunningHealthPayload() {
  return makeBrowserHealthPayload({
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
  });
}

function makeSelfTestCompletedHealthPayload() {
  return makeBrowserHealthPayload({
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
              supply_measured: 20,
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
  });
}

function makeExpandedFilterMaintenancePayload() {
  const guideII = makeFilterReferenceGuide();
  const guideS = makeFilterReferenceGuide({
    series: "m_wrg_s",
    series_label: "M-WRG-S",
    recommended_kit_articles: "200095",
    heat_exchanger_vacuum_allowed: false,
    flaps_block_when_powered: true,
    legacy_soiling_monitor_possible: true,
    filters: [
      makeFilterReferenceItem({
        article_number: "200095",
        filter_type: "M-WRG-F",
        position: "both",
        filter_class: "ISO Coarse 60% (G4)",
        standard: true,
        end_disc_color: null,
        note_key: "s_standard_both",
      }),
      makeFilterReferenceItem({
        article_number: "200097",
        filter_type: "M-WRG-F7",
        position: "outdoor",
        filter_class: "ISO ePM1 60% (F7)",
        standard: false,
        end_disc_color: null,
        note_key: "s_outdoor_allergy",
      }),
    ],
  });

  return makeBrowserFilterPayload({
    entry_id: "e1",
    can_manage: true,
    reference_guides: [guideII, guideS],
    filters: [
      makeFilterMaintenanceItem({
        unit_key: "slave_2",
        name: "Wohnzimmer",
        profile_label: "M-WRG-II (-FC)",
        series: "m_wrg_ii",
        filter_change_due: false,
        days_until_filter_change: 148,
        check_recommended: true,
        check_acknowledged: false,
        heating_season_hint: true,
        last_changed_at: "2026-06-15T10:00:00+00:00",
        last_change_entity_id: "sensor.living_last_change",
        operating_hours: 1940,
        fan_motor_hours: 1850,
        operating_hours_entity_id: "sensor.living_op",
        fan_motor_hours_entity_id: "sensor.living_fan",
        history: [
          makeFilterHistoryEntry({
            changed_at: "2026-06-15T10:00:00+00:00",
            previous_remaining_days: 12,
            new_remaining_days: 365,
          }),
          makeFilterHistoryEntry({
            changed_at: "2025-06-10T09:00:00+00:00",
            previous_remaining_days: 5,
            new_remaining_days: 365,
          }),
        ],
        navigation_path: "room-slave-2",
      }),
      makeFilterMaintenanceItem({
        unit_key: "slave_4",
        name: "Badezimmer",
        profile_label: "M-WRG-S (-F)",
        series: "m_wrg_s",
        filter_change_due: false,
        days_until_filter_change: 215,
        check_recommended: false,
        check_acknowledged: true,
        heating_season_hint: false,
        history: [],
        navigation_path: "room-slave-4",
      }),
    ],
  });
}

function buildAllElevenCardSpecs(): readonly CardAuditSpec[] {
  const chartMeta = makeBrowserChartMeta({
    humidity_starting_point: 55,
    co2_starting_point: 900,
  });
  const chartHistory = makeSampleChartHistory();

  return [
    {
      id: "room",
      tag: "mv-browser-room-card",
      config: {
        unit: "slave_2",
        layout: "full",
        show_header: true,
        show_kpis: true,
        navigation_path: "room-slave-2",
      },
      makeHass: () =>
        makeBrowserHass(
          makeBrowserRoomPayload({
            supply_measured: 48,
            extract_measured: 32,
            write_status: "mismatch",
            write_status_detail: "Readback differed from target.",
            heat_recovery_efficiency: null,
            heat_recovery_status: "temperature_spread_too_small",
            dehumidification_possible: true,
          }),
        ),
      waitForSelector: ".mv-room-name",
    },
    {
      id: "house",
      tag: "mv-browser-house-card",
      config: {
        show_header: true,
        room_navigation_enabled: true,
        cross_ventilation_path: "cross-ventilation",
      },
      makeHass: () =>
        makeBrowserHass(
          makeBrowserHousePayload({
            alerts: [
              {
                code: "unit_filter",
                severity: "warning",
                title: "Bad: Filterwechsel fällig",
                detail: "Filter tauschen.",
                unit_key: "slave_4",
                entity_id: "binary_sensor.bath_filter",
                navigation_path: "room-slave-4",
              },
              {
                code: "unit_frost",
                severity: "warning",
                title: "Wohnzimmer: Frostschutz aktiv",
                detail: "Einseitige Lüftung pausiert.",
                unit_key: "slave_2",
                entity_id: "binary_sensor.living_frost",
                navigation_path: "room-slave-2",
              },
              {
                code: "unit_stale",
                severity: "info",
                title: "Schlafzimmer: Daten verzögert",
                detail: "Letztes Update älter als 5 Min.",
                unit_key: "slave_3",
                entity_id: "binary_sensor.bed_health",
                navigation_path: "room-slave-3",
              },
            ],
          }),
        ),
      waitForSelector: ".mv-cross-banner",
    },
    {
      id: "cross_vent",
      tag: "mv-browser-cross-vent-card",
      config: {
        show_header: true,
        presets: [
          {
            name: "Abendkühlung",
            supply_units: ["slave_2", "slave_3"],
            extract_units: ["slave_4"],
            airflow: 50,
            balance_airflow: true,
          },
        ],
      },
      makeHass: () => {
        const base = makeBrowserCrossVentPayload({
          outdoor_air_temperature: 16.5,
        });
        return makeBrowserHass({
          ...base,
          units: base.units.map((u, idx) =>
            idx === 0
              ? {
                  ...u,
                  extract_air_temperature: 25.4,
                  write_status: "mismatch" as const,
                  write_status_detail: "Readback differed from target.",
                }
              : u,
          ),
        });
      },
      waitForSelector: ".mv-cv-stage",
    },
    {
      id: "hrv",
      tag: "mv-browser-hrv-card",
      config: {
        unit: "slave_2",
        show_header: true,
        room_navigation_enabled: true,
        chart_sync_enabled: true,
      },
      makeHass: () =>
        makeBrowserHass(
          makeBrowserRoomPayload({
            navigation_path: "room-slave-2",
            dehumidification_possible: true,
          }),
        ),
      waitForSelector: ".mv-hrv-svg",
    },
    {
      id: "climate_chart",
      tag: "mv-browser-climate-chart-card",
      config: {
        unit: "slave_2",
        default_metric: "temp",
        default_range: "24h",
        show_header: true,
        show_unit_selector: true,
      },
      makeHass: () =>
        makeBrowserHass(async (msg) =>
          msg.type === "meltem_ventilation/climate_history_meta" ? chartMeta : chartHistory,
        ),
      waitForSelector: ".mc-plot-svg",
    },
    {
      id: "climate_matrix",
      tag: "mv-browser-climate-matrix-card",
      config: {
        show_header: true,
        room_navigation_enabled: true,
      },
      makeHass: () => {
        const base = makeBrowserMatrixPayload();
        return makeBrowserHass({
          ...base,
          units: base.units.map((u) =>
            u.key === "slave_2"
              ? { ...u, dew_point_extract_air: 12.1 }
              : u.key === "slave_4"
                ? { ...u, dew_point_extract_air: 15.8, mold_risk: "elevated" as const }
                : u,
          ),
        });
      },
      waitForSelector: ".cm-row",
    },
    {
      id: "filter_maintenance",
      tag: "mv-browser-filter-maintenance-card",
      config: {
        show_header: true,
        room_navigation_enabled: true,
      },
      makeHass: () => makeBrowserHass(makeBrowserFilterPayload()),
      waitForSelector: ".fm-filter-row",
    },
    {
      id: "system_health",
      tag: "mv-browser-system-health-card",
      config: {
        show_header: true,
        room_navigation_enabled: true,
        default_expand_diagnostics: true,
        show_support_links: true,
      },
      makeHass: () => makeBrowserHass(makeRichHealthPayload()),
      waitForSelector: ".sh-unit-summary",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "system_health");
        const summaries = Array.from(root.querySelectorAll<HTMLButtonElement>(".sh-unit-summary"));
        expect(summaries.length).toBeGreaterThanOrEqual(2);
        // Offline/unhealthy units are sorted first and auto-expanded on initial load.
        expect(summaries[0].getAttribute("aria-expanded")).toBe("true");
        for (const summary of summaries) {
          if (summary.getAttribute("aria-expanded") !== "true") {
            summary.click();
          }
        }
        await card.updateComplete;
        expect(
          root.querySelector(".sh-groups-toggle"),
          "system_health: expected read-group toggle button when > 4 groups",
        ).not.toBeNull();
      },
    },
    {
      id: "unit_settings",
      tag: "mv-browser-unit-settings-card",
      config: {
        unit: "slave_2",
        show_header: true,
        default_expand_curves: true,
      },
      makeHass: () =>
        makeBrowserHass(
          makeBrowserUnitSettingsPayload({
            humidity_settings: [
              makeSettingField({
                key: "humidity_starting_point",
                entity_id: "number.living_h_start",
                value: 60,
                min_value: 40,
                max_value: 80,
                step: 1,
                write_status: "mismatch",
                write_status_detail: "Readback differed from target.",
              }),
              makeSettingField({
                key: "humidity_min_level",
                entity_id: "number.living_h_min",
                value: 20,
              }),
              makeSettingField({
                key: "humidity_max_level",
                entity_id: "number.living_h_max",
                value: 70,
                min_value: 10,
              }),
            ],
            external_input_enabled: true,
            external_input_settings: [
              makeSettingField({
                key: "external_input_level",
                entity_id: "number.living_ext_lvl",
                value: 50,
                min_value: 0,
                max_value: 100,
                step: 5,
                unit: "%",
              }),
              makeSettingField({
                key: "external_input_on_delay",
                entity_id: "number.living_ext_on",
                value: 5,
                min_value: 0,
                max_value: 30,
                step: 1,
                unit: "min",
              }),
            ],
          }),
        ),
      waitForSelector: ".us-curve-svg",
      afterMount: async (card) => {
        const extBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(
          '[data-section="external_input"]',
        );
        if (extBtn && extBtn.getAttribute("aria-expanded") !== "true") {
          extBtn.click();
          await card.updateComplete;
        }
      },
    },
    {
      id: "schedule",
      tag: "mv-browser-schedule-card",
      config: {
        unit: "slave_2",
        show_header: true,
      },
      makeHass: () => makeBrowserHass(makeBrowserUnitSchedulePayload()),
      waitForSelector: '[role="tablist"]',
    },
    {
      id: "device_config_hub",
      tag: "mv-browser-device-config-hub-card",
      config: {
        show_header: true,
        room_navigation_enabled: true,
      },
      makeHass: () => makeBrowserHass(makeBrowserDeviceConfigHubPayload()),
      waitForSelector: "table.dc-table",
    },
  ];
}

function buildSecondaryVariantSpecs(): readonly CardAuditSpec[] {
  const multiRoomMeta = makeBrowserMultiRoomMeta();
  const multiRoomHistory: Record<string, Array<{ s: string; lu: number }>> = {
    "sensor.living_t": [
      { s: "21.4", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
      { s: "21.8", lu: TEST_NOW_MS / 1000 },
    ],
    "sensor.bed_t": [
      { s: "19.0", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
      { s: "19.2", lu: TEST_NOW_MS / 1000 },
    ],
    "sensor.living_out_t": [
      { s: "7.2", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
      { s: "7.4", lu: TEST_NOW_MS / 1000 },
    ],
  };

  return [
    {
      id: "room_tile",
      tag: "mv-browser-room-card",
      config: {
        unit: "slave_2",
        layout: "tile",
        show_header: true,
        show_kpis: true,
        navigation_path: "room-slave-2",
      },
      makeHass: () => makeBrowserHass(makeBrowserRoomPayload()),
      waitForSelector: ".mv-tile-alert",
    },
    {
      id: "room_split_and_balance_apply",
      tag: "mv-browser-room-card",
      config: {
        unit: "slave_2",
        layout: "compact",
        show_header: true,
        show_kpis: true,
      },
      makeHass: () =>
        makeBrowserHass(
          makeBrowserRoomPayload({
            airflow_linked: true,
            supply_level: 50,
            extract_level: 30,
            write_status: null,
          }),
        ),
      waitForSelector: ".mv-balance-apply-btn",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "room_split_and_balance_apply");
        const modeTrigger = queryRequired<HTMLButtonElement>(
          root,
          '.mv-mode-trigger[aria-haspopup="menu"]',
          "room_split_and_balance_apply",
        );
        expect(modeTrigger.getAttribute("aria-expanded")).toBe("false");
        const linkSwitch = queryRequired<HTMLButtonElement>(
          root,
          'button.mv-coupling-bracket[role="switch"]',
          "room_split_and_balance_apply",
        );
        expect(linkSwitch.getAttribute("aria-checked")).toBe("true");
        expect(computeAccessibleName(linkSwitch)).not.toBe("");
      },
    },
    {
      id: "room_mode_menu",
      tag: "mv-browser-room-card",
      config: {
        unit: "slave_2",
        layout: "full",
        show_header: true,
        show_kpis: true,
      },
      makeHass: () => makeBrowserHass(makeBrowserRoomPayload({ write_status: null })),
      waitForSelector: '.mv-mode-trigger[aria-haspopup="menu"]',
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "room_mode_menu");
        const modeTrigger = queryRequired<HTMLButtonElement>(
          root,
          '.mv-mode-trigger[aria-haspopup="menu"]',
          "room_mode_menu",
        );
        modeTrigger.click();
        await card.updateComplete;
        expect(modeTrigger.getAttribute("aria-expanded")).toBe("true");
        expect(root.querySelector('.mv-mode-menu[role="menu"]')).not.toBeNull();
      },
    },
    {
      id: "house_drawers",
      tag: "mv-browser-house-card",
      config: {
        show_header: true,
        compact_alerts: true,
        room_navigation_enabled: true,
        cross_ventilation_path: "cross-ventilation",
      },
      makeHass: () => {
        window.localStorage.setItem(
          houseCrossVentFavoritesStorageKey("e1_house_drawers"),
          JSON.stringify([
            {
              id: "fav-night",
              name: "Nachtkühlung",
              supply_units: ["slave_2", "slave_3"],
              extract_units: ["slave_4"],
              airflow: 50,
              balance_airflow: true,
            },
          ]),
        );
        return makeBrowserHass(
          makeBrowserHousePayload({
            entry_id: "e1_house_drawers",
            totals_complete: false,
            unknown_units: ["Bad"],
          }),
        );
      },
      waitForSelector: ".mv-house-alerts-summary",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "house_drawers");
        // Verify consolidated 5-pill row controls are present.
        expect(root.querySelector('.mv-preset-menu-trigger[aria-haspopup="menu"]')).not.toBeNull();
        expect(root.querySelector(".mv-preset-intensive")).not.toBeNull();
        expect(root.querySelector('.mv-preset-cv[aria-haspopup="menu"]')).not.toBeNull();
        expect(root.querySelector(".mv-preset-custom")).not.toBeNull();
        expect(root.querySelector(".mv-preset-off")).not.toBeNull();

        queryRequired<HTMLButtonElement>(root, ".mv-preset-custom", "house_drawers").click();
        await card.updateComplete;
        const customPanel = queryRequired<HTMLElement>(root, ".mv-custom-panel", "house_drawers");
        expect(customPanel.querySelectorAll("mv-airflow-slider").length).toBe(2);
        expect(customPanel.querySelector('button.mv-custom-bracket[role="switch"]')).not.toBeNull();
      },
    },
    {
      id: "house_preset_menu",
      tag: "mv-browser-house-card",
      config: {
        show_header: true,
        room_navigation_enabled: true,
        cross_ventilation_path: "cross-ventilation",
      },
      makeHass: () => makeBrowserHass(makeBrowserHousePayload()),
      waitForSelector: '.mv-preset-menu-trigger[aria-haspopup="menu"]',
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "house_preset_menu");
        const trigger = queryRequired<HTMLButtonElement>(
          root,
          '.mv-preset-menu-trigger[aria-haspopup="menu"]',
          "house_preset_menu",
        );
        trigger.click();
        await card.updateComplete;
        expect(trigger.getAttribute("aria-expanded")).toBe("true");
        expect(root.querySelector('.mv-menu-panel[role="menu"]')).not.toBeNull();
      },
    },
    {
      id: "house_cv_menu",
      tag: "mv-browser-house-card",
      config: {
        show_header: true,
        room_navigation_enabled: true,
        cross_ventilation_path: "cross-ventilation",
      },
      makeHass: () => {
        window.localStorage.setItem(
          houseCrossVentFavoritesStorageKey("e1_house_cv_menu"),
          JSON.stringify([
            {
              id: "fav-evening",
              name: "Abendkühlung",
              supply_units: ["slave_2", "slave_3"],
              extract_units: ["slave_4"],
              airflow: 50,
              balance_airflow: true,
            },
          ]),
        );
        return makeBrowserHass(makeBrowserHousePayload({ entry_id: "e1_house_cv_menu" }));
      },
      waitForSelector: '.mv-preset-cv[aria-haspopup="menu"]',
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "house_cv_menu");
        const trigger = queryRequired<HTMLButtonElement>(
          root,
          '.mv-preset-cv[aria-haspopup="menu"]',
          "house_cv_menu",
        );
        trigger.click();
        await card.updateComplete;
        expect(trigger.getAttribute("aria-expanded")).toBe("true");
        expect(root.querySelector('.mv-house-fav-menu[role="menu"]')).not.toBeNull();
      },
    },
    {
      id: "cross_vent_favorites_and_capacity",
      tag: "mv-browser-cross-vent-card",
      config: { show_header: true, default_airflow: 80 },
      makeHass: () => makeBrowserHass(makeBrowserCrossVentPayload()),
      waitForSelector: ".mv-cv-save-trigger",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "cross_vent_favorites_and_capacity");
        // Save a favorite so both `.mv-cv-fav-apply` and `.mv-cv-fav-delete` render.
        queryRequired<HTMLButtonElement>(root, ".mv-cv-save-trigger", "cv").click();
        await card.updateComplete;
        const input = queryRequired<HTMLInputElement>(root, ".mv-cv-save-input", "cv");
        input.value = "Nacht";
        input.dispatchEvent(new Event("input", { bubbles: true }));
        await card.updateComplete;
        queryRequired<HTMLButtonElement>(root, ".mv-cv-save-confirm", "cv").click();
        await card.updateComplete;
        expect(root.querySelector(".mv-cv-fav-delete")).not.toBeNull();

        // Trigger a capacity warning with `.mv-cv-issue-action` by pushing airflow to 90 m3/h across 2 supply vs 1 extract (max 97).
        const slider = queryRequired<MeltemAirflowSlider>(root, "mv-airflow-slider", "cv");
        const rangeInput = queryRequired<HTMLInputElement>(
          requireShadowRoot(slider, "cv slider"),
          "input.mv-range-input",
          "cv slider input",
        );
        rangeInput.value = "90";
        rangeInput.dispatchEvent(new Event("change", { bubbles: true }));
        await card.updateComplete;
        expect(root.querySelector(".mv-cv-issue-action")).not.toBeNull();

        // Reopen save bar so `#mv-cv-save-bar` controls are audited too.
        queryRequired<HTMLButtonElement>(root, ".mv-cv-save-trigger", "cv").click();
        await card.updateComplete;
        expect(root.querySelector("#mv-cv-save-bar")).not.toBeNull();
      },
    },
    {
      id: "climate_chart_house_compare",
      tag: "mv-browser-climate-chart-card",
      config: {
        scope: "house",
        default_metric: "temp",
        default_range: "24h",
        show_header: true,
        show_unit_selector: true,
      },
      makeHass: () =>
        makeBrowserHass(async (msg) =>
          msg.type === "meltem_ventilation/climate_history_meta" ? multiRoomMeta : multiRoomHistory,
        ),
      waitForSelector: ".mc-plot-svg",
    },
    {
      id: "climate_matrix_no_nav",
      tag: "mv-browser-climate-matrix-card",
      config: {
        show_header: true,
        room_navigation_enabled: false,
      },
      makeHass: () => makeBrowserHass(makeBrowserMatrixPayload()),
      waitForSelector: "button.cm-room-link",
    },
    {
      id: "filter_maintenance_no_nav",
      tag: "mv-browser-filter-maintenance-card",
      config: {
        show_header: true,
        room_navigation_enabled: false,
      },
      makeHass: () => makeBrowserHass(makeBrowserFilterPayload()),
      waitForSelector: "button.fm-filter-name-btn",
    },
    {
      id: "filter_maintenance_expanded",
      tag: "mv-browser-filter-maintenance-card",
      config: {
        show_header: true,
        room_navigation_enabled: true,
      },
      makeHass: () => makeBrowserHass(makeExpandedFilterMaintenancePayload()),
      waitForSelector: ".fm-check-strip",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "filter_maintenance_expanded");
        const historyToggle = queryRequired<HTMLButtonElement>(
          root,
          "button.fm-history-toggle",
          "filter_maintenance_expanded",
        );
        if (historyToggle.getAttribute("aria-expanded") !== "true") {
          historyToggle.click();
          await card.updateComplete;
        }
        const guideDetails = queryRequired<HTMLDetailsElement>(
          root,
          "details.fm-guide-disclosure",
          "filter_maintenance_expanded",
        );
        if (!guideDetails.open) {
          queryRequired<HTMLElement>(
            guideDetails,
            "summary.fm-guide-summary",
            "filter_maintenance_expanded",
          ).click();
          await card.updateComplete;
        }
        expect(historyToggle.getAttribute("aria-expanded")).toBe("true");
        expect(root.querySelector(".fm-history-panel")).not.toBeNull();
        expect(guideDetails.open).toBe(true);
        expect(root.querySelector(".fm-season-tip")).not.toBeNull();
        expect(root.querySelector(".fm-ack-btn")).not.toBeNull();
        expect(root.querySelector("form.fm-log-form")).toBeNull();
        expect(root.querySelector('.fm-guide-tabs[role="tablist"]')).not.toBeNull();
        expect(root.querySelector("a.fm-shop-link")).not.toBeNull();
        expect(root.querySelector("a.fm-article-link")).not.toBeNull();
        expect(root.querySelector(".fm-ref-filter-item")).not.toBeNull();
      },
    },
    {
      id: "unit_settings_dirty_validation",
      tag: "mv-browser-unit-settings-card",
      config: {
        unit: "slave_2",
        show_header: true,
        default_expand_curves: true,
      },
      makeHass: () => makeBrowserHass(makeBrowserUnitSettingsPayload()),
      waitForSelector: ".us-step-btn",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "unit_settings_dirty_validation");
        const inputs = Array.from(root.querySelectorAll<HTMLInputElement>("input.us-num-input"));
        const minInput = inputs[1];
        expect(minInput).toBeDefined();
        if (minInput) {
          minInput.value = "75";
          minInput.dispatchEvent(new Event("change", { bubbles: true }));
          await card.updateComplete;
        }
        // Verify the compact disabled 230V external input footnote link is rendered and audited.
        expect(root.querySelector('[data-section="external_input"]')).not.toBeNull();
        expect(root.querySelector('[role="alert"]')).not.toBeNull();
        expect(root.querySelector('input[aria-invalid="true"]')).not.toBeNull();
        expect(root.querySelector(".mv-confirm-bar")).not.toBeNull();
        expect(root.querySelector("a.us-ext-footnote-link")).not.toBeNull();
      },
    },
    {
      id: "system_health_selftest_running",
      tag: "mv-browser-system-health-card",
      config: {
        show_header: true,
        room_navigation_enabled: true,
        show_support_links: true,
      },
      makeHass: () => makeBrowserHass(makeSelfTestRunningHealthPayload()),
      waitForSelector: "progress.sh-selftest-progress",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "system_health_selftest_running");
        expect(root.querySelector(".sh-selftest-cancel")).not.toBeNull();
        expect(root.querySelector("a.sh-report-issue-link")).not.toBeNull();
      },
    },
    {
      id: "system_health_selftest_results",
      tag: "mv-browser-system-health-card",
      config: {
        show_header: true,
        room_navigation_enabled: true,
        show_support_links: true,
      },
      makeHass: () => makeBrowserHass(makeSelfTestCompletedHealthPayload()),
      waitForSelector: ".sh-selftest-toggle",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "system_health_selftest_results");
        const toggle = queryRequired<HTMLButtonElement>(
          root,
          ".sh-selftest-toggle",
          "system_health_selftest_results",
        );
        if (toggle.getAttribute("aria-expanded") !== "true") {
          toggle.click();
          await card.updateComplete;
        }
        expect(root.querySelector("table.sh-selftest-table")).not.toBeNull();
        expect(root.querySelector("a.sh-report-issue-link")).not.toBeNull();
      },
    },
    {
      id: "system_health_gateway_offline",
      tag: "mv-browser-system-health-card",
      config: {
        show_header: true,
        room_navigation_enabled: true,
        show_support_links: true,
      },
      makeHass: () => {
        const base = makeBrowserHealthPayload();
        const staleGroups = ["flow", "flow_control", "status", "temperature"].map((group) =>
          makeSystemHealthReadGroup({
            group,
            stale: true,
            consecutive_failures: 3,
            last_successful_read: "2026-12-22T19:40:00Z",
            last_error: "Could not open /dev/ttyUSB0",
          }),
        );
        return makeBrowserHass({
          ...base,
          gateway: makeSystemHealthGateway({
            ...base.gateway,
            connected: false,
            connection_type: "serial",
            configured_unit_count: 2,
            available_unit_count: 0,
            request_success_rate: 0,
            last_job_error: "Could not open /dev/ttyUSB0: No such file or directory",
            last_job_error_kind: "serial_open",
          }),
          units: [
            makeSystemHealthUnit({
              key: "slave_2",
              name: "Wohnzimmer",
              available: false,
              connectivity: false,
              data_health_stale: true,
              last_room_error: "Could not open /dev/ttyUSB0: No such file or directory",
              last_room_error_kind: "serial_open",
              read_groups: staleGroups,
              entities: {
                connectivity: "binary_sensor.living_conn",
                data_health: "binary_sensor.living_health",
                last_successful_update: "sensor.living_last_ok",
              },
            }),
          ],
        });
      },
      waitForSelector: ".sh-tech-toggle",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "system_health_gateway_offline");
        expect(root.querySelector(".sh-tech-detail")).toBeNull();
        expect(root.querySelectorAll(".sh-group-row")).toHaveLength(0);
        const techToggle = queryRequired<HTMLButtonElement>(
          root,
          ".sh-tech-toggle",
          "system_health_gateway_offline",
        );
        techToggle.click();
        const groupToggle = queryRequired<HTMLButtonElement>(
          root,
          ".sh-groups-toggle",
          "system_health_gateway_offline",
        );
        groupToggle.click();
        await card.updateComplete;
        expect(root.querySelector(".sh-tech-detail")).not.toBeNull();
        expect(root.querySelectorAll(".sh-group-row")).toHaveLength(4);
      },
    },
    {
      id: "room_compact_gateway_offline",
      tag: "mv-browser-room-card",
      config: { unit: "slave_2", layout: "compact", show_header: true },
      makeHass: () =>
        makeBrowserHass(
          makeBrowserRoomPayload({
            available: false,
            gateway_connected: false,
            supply_level: null,
            extract_level: null,
            supply_measured: null,
            extract_measured: null,
            alerts: [],
          }),
        ),
      waitForSelector: ".mv-hero-value",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "room_compact_gateway_offline");
        expect(root.querySelector("ha-card.tone-grey")).not.toBeNull();
        expect(root.querySelector(".mv-room-icon-badge.is-off")).not.toBeNull();
        expect(root.querySelectorAll(".mv-alert-row")).toHaveLength(0);
        expect(root.querySelector(".mv-mode-trigger")?.textContent).toContain("Gateway getrennt");
      },
    },
    {
      id: "room_full_gateway_offline",
      tag: "mv-browser-room-card",
      config: { unit: "slave_2", layout: "full", show_header: true },
      makeHass: () =>
        makeBrowserHass(
          makeBrowserRoomPayload({
            available: false,
            gateway_connected: false,
            supply_level: null,
            extract_level: null,
            supply_measured: null,
            extract_measured: null,
            alerts: [],
          }),
        ),
      waitForSelector: ".mv-hero-value",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "room_full_gateway_offline");
        expect(root.querySelector("ha-card.tone-red")).not.toBeNull();
        expect(root.querySelector(".mv-mode-trigger.is-error")?.textContent).toContain(
          "Gateway getrennt",
        );
        expect(root.querySelectorAll(".mv-alert-row")).toHaveLength(0);
      },
    },
    {
      id: "unit_settings_gateway_offline",
      tag: "mv-browser-unit-settings-card",
      config: { unit: "slave_2", show_header: true },
      makeHass: () =>
        makeBrowserHass(
          makeBrowserUnitSettingsPayload({
            available: false,
            gateway_connected: false,
          }),
        ),
      waitForSelector: ".us-header-meta .mv-chip.is-muted",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "unit_settings_gateway_offline");
        expect(root.querySelector(".mv-icon-badge.is-off")).not.toBeNull();
        expect(root.querySelector(".us-header-meta .mv-chip.is-muted")?.textContent).toContain(
          "Gateway getrennt",
        );
        expect(root.querySelector(".mv-alert-row")).toBeNull();
      },
    },
    {
      id: "schedule_gateway_offline",
      tag: "mv-browser-schedule-card",
      config: { unit: "slave_2", show_header: true },
      makeHass: () =>
        makeBrowserHass(
          makeBrowserUnitSchedulePayload({
            available: false,
            gateway_connected: false,
          }),
        ),
      waitForSelector: ".sc-header-trailing .mv-chip.is-muted",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "schedule_gateway_offline");
        expect(root.querySelector(".mv-icon-badge.is-off")).not.toBeNull();
        expect(root.querySelector(".sc-header-trailing .mv-chip.is-muted")?.textContent).toContain(
          "Gateway getrennt",
        );
        expect(root.querySelector(".mv-alert-row")).toBeNull();
      },
    },
    {
      id: "cross_vent_gateway_offline",
      tag: "mv-browser-cross-vent-card",
      config: { show_header: true },
      makeHass: () => {
        const base = makeBrowserCrossVentPayload();
        return makeBrowserHass({
          ...base,
          gateway_connected: false,
          active_cross_ventilation: {
            active: false,
            supply_units: [],
            extract_units: [],
            supply_flow: 0,
            extract_flow: 0,
          },
          units: base.units.map((u) => ({ ...u, available: false })),
        });
      },
      waitForSelector: ".mv-cv-header-right .mv-chip.is-error",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "cross_vent_gateway_offline");
        expect(root.querySelector(".mv-cv-gateway-offline")).toBeNull();
        expect(root.querySelectorAll(".mv-cv-unit-row.is-error")).toHaveLength(0);
      },
    },
    {
      id: "climate_matrix_gateway_offline",
      tag: "mv-browser-climate-matrix-card",
      config: { show_header: true, room_navigation_enabled: true },
      makeHass: () => {
        const base = makeBrowserMatrixPayload();
        return makeBrowserHass({
          ...base,
          gateway_connected: false,
          units: base.units.map((u) => ({ ...u, available: false })),
        });
      },
      waitForSelector: ".cm-header-meta .mv-chip.is-error",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "climate_matrix_gateway_offline");
        expect(root.querySelector(".cm-header-meta .mv-chip.is-error")?.textContent).toContain(
          "Gateway getrennt",
        );
        expect(root.querySelectorAll(".cm-mode-chip")).toHaveLength(0);
      },
    },
    {
      id: "device_config_hub_gateway_offline",
      tag: "mv-browser-device-config-hub-card",
      config: { show_header: true, room_navigation_enabled: true },
      makeHass: () => {
        const base = makeBrowserDeviceConfigHubPayload();
        return makeBrowserHass({
          ...base,
          gateway_connected: false,
          units: base.units.map((u) => ({ ...u, available: false })),
        });
      },
      waitForSelector: ".mv-card-header .mv-chip.is-error",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "device_config_hub_gateway_offline");
        expect(root.querySelector(".mv-card-header .mv-chip.is-error")?.textContent).toContain(
          "Gateway getrennt",
        );
        expect(root.querySelectorAll("tbody .mv-chip.is-error")).toHaveLength(0);
      },
    },
    {
      id: "house_initializing",
      tag: "mv-browser-house-card",
      config: {
        show_header: true,
        room_navigation_enabled: true,
        cross_ventilation_path: "cross-ventilation",
      },
      makeHass: () => {
        const base = makeBrowserHousePayload();
        return makeBrowserHass({
          ...base,
          gateway_connected: true,
          initializing: true,
          configured_unit_count: 3,
          available_unit_count: 1,
          totals_complete: false,
          unknown_units: ["Schlafzimmer", "Bad"],
          alerts: [],
          units: base.units.map((u, idx) =>
            idx === 0
              ? { ...u, available: true, initializing: false }
              : {
                  ...u,
                  available: false,
                  initializing: true,
                  supply_air_flow: null,
                  extract_air_flow: null,
                },
          ),
        });
      },
      waitForSelector: ".mv-incomplete-wrap.is-muted",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "house_initializing");
        expect(root.querySelector(".mv-house-header-end .mv-chip.is-muted")?.textContent).toContain(
          "1/3 bereit",
        );
        expect(root.querySelector(".mv-incomplete-wrap.is-warn")).toBeNull();
        expect(root.querySelector(".mv-incomplete-wrap.is-muted")?.textContent).toContain(
          "Initialisiert",
        );
      },
    },
    {
      id: "room_full_initializing",
      tag: "mv-browser-room-card",
      config: { unit: "slave_2", layout: "full", show_header: true },
      makeHass: () =>
        makeBrowserHass(
          makeBrowserRoomPayload({
            available: false,
            initializing: true,
            gateway_connected: true,
            supply_level: null,
            extract_level: null,
            supply_measured: null,
            extract_measured: null,
            alerts: [],
          }),
        ),
      waitForSelector: "ha-card.tone-grey",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "room_full_initializing");
        expect(root.querySelector(".mv-mode-trigger.is-error")).toBeNull();
        expect(root.querySelector(".mv-mode-trigger")?.textContent).toContain("Initialisiert");
        expect(root.querySelector<HTMLButtonElement>(".mv-power-btn")?.disabled).toBe(true);
      },
    },
    {
      id: "system_health_initializing",
      tag: "mv-browser-system-health-card",
      config: {
        show_header: true,
        room_navigation_enabled: true,
        show_support_links: true,
      },
      makeHass: () => {
        const base = makeBrowserHealthPayload();
        const waitingGroups = ["flow", "flow_control", "status", "temperature"].map((group) =>
          makeSystemHealthReadGroup({
            group,
            stale: null,
            consecutive_failures: 0,
            last_successful_read: null,
            last_attempt: null,
            last_error: null,
          }),
        );
        return makeBrowserHass({
          ...base,
          gateway: makeSystemHealthGateway({
            ...base.gateway,
            connected: true,
            initializing: true,
            configured_unit_count: 2,
            available_unit_count: 1,
            reported_device_count: 2,
            request_success_rate: 100,
            consecutive_timeouts: 0,
            backoff_seconds: null,
            last_job_error: null,
            last_job_error_kind: null,
          }),
          units: [
            makeSystemHealthUnit({
              key: "slave_2",
              name: "Wohnzimmer",
              available: true,
              initializing: false,
              connectivity: true,
              data_health_stale: false,
            }),
            makeSystemHealthUnit({
              key: "slave_3",
              name: "Schlafzimmer",
              slave: 3,
              available: false,
              initializing: true,
              connectivity: null,
              data_health_stale: null,
              last_successful_update: null,
              last_room_error: null,
              last_room_error_kind: null,
              read_groups: waitingGroups,
            }),
          ],
          self_test: {
            status: "idle",
            can_run: false,
            started_at: null,
            finished_at: null,
            current_room_key: null,
            current_step: null,
            completed_units: 0,
            total_units: 0,
            units: [],
          },
        });
      },
      waitForSelector: ".sh-dot.initializing",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "system_health_initializing");
        expect(root.querySelector(".mv-card-header .mv-chip")?.textContent).toContain(
          "Initialisiert",
        );
        expect(root.querySelector(".sh-dot.offline")).toBeNull();
        const selfTestToggle = root.querySelector<HTMLButtonElement>(".sh-selftest-toggle");
        expect(selfTestToggle).not.toBeNull();
        selfTestToggle?.click();
        await card.updateComplete;
        const startBtn = root.querySelector<HTMLButtonElement>(".sh-selftest-start");
        expect(startBtn?.disabled).toBe(true);
        expect(root.querySelector("#sh-selftest-panel .mv-alert-row")?.textContent).toContain(
          "Erst-Initialisierung",
        );
      },
    },
    {
      id: "climate_matrix_initializing",
      tag: "mv-browser-climate-matrix-card",
      config: { show_header: true, room_navigation_enabled: true },
      makeHass: () => {
        const base = makeBrowserMatrixPayload();
        return makeBrowserHass({
          ...base,
          gateway_connected: true,
          initializing: true,
          units: base.units.map((u) => ({ ...u, available: false, initializing: true })),
        });
      },
      waitForSelector: ".cm-header-meta .mv-chip.is-muted",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "climate_matrix_initializing");
        expect(root.querySelector(".cm-header-meta .mv-chip.is-error")).toBeNull();
        expect(root.querySelector(".cm-header-meta")?.textContent).toContain("Initialisiert");
        expect(root.querySelectorAll(".cm-row.is-offline")).toHaveLength(0);
      },
    },
    {
      id: "house_din_expanded",
      tag: "mv-browser-house-card",
      config: {
        show_header: true,
        room_navigation_enabled: true,
        cross_ventilation_path: "cross-ventilation",
      },
      makeHass: () => {
        const baseHouse = makeBrowserHousePayload();
        return makeBrowserHass(
          makeBrowserHousePayload({
            ventilation_concept: makeVentilationConcept({
              level_reached: "reduced",
              current_airflow_m3h: 96,
              nominal_coverage_pct: 79.9,
              moisture_protection_coverage_pct: 265.9,
              covers_moisture_protection: true,
              covers_nominal: false,
              below_moisture_protection_hours: 14.5,
              under_ventilation_hint: true,
              area_outside_standard_range: true,
              total_room_volume_m3: 180,
              house_air_change_rate: 0.53,
              entity_id: "sensor.meltem_gateway_din_ventilation_coverage",
            }),
            units: baseHouse.units.map((u, idx) => ({
              ...u,
              air_change_rate: idx === 0 ? 0.62 : idx === 1 ? 0.48 : 0.71,
            })),
          }),
        );
      },
      waitForSelector: "details.hc-din-disclosure",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "house_din_expanded");
        const details = queryRequired<HTMLDetailsElement>(
          root,
          "details.hc-din-disclosure",
          "house_din_expanded",
        );
        const summary = queryRequired<HTMLElement>(
          details,
          "summary.hc-din-summary",
          "house_din_expanded",
        );
        if (!details.open) {
          summary.click();
          await card.updateComplete;
        }
        expect(details.open).toBe(true);
        expect(details.querySelector('.hc-din-seg-track[role="progressbar"]')).not.toBeNull();
        expect(details.querySelector("button.hc-din-details-btn")).not.toBeNull();
        expect(details.querySelector(".hc-din-house-ach")).not.toBeNull();
        expect(details.querySelector(".hc-din-body .mv-alert-row.sev-warning")).not.toBeNull();
        expect(details.querySelectorAll(".hc-din-ach-chip").length).toBe(3);
      },
    },
    {
      id: "room_mold_risk_and_ach",
      tag: "mv-browser-room-card",
      config: {
        unit: "slave_2",
        layout: "full",
        show_header: true,
        show_kpis: true,
      },
      makeHass: () => {
        const baseEntities = makeBrowserRoomPayload().entities;
        return makeBrowserHass(
          makeBrowserRoomPayload({
            humidity_extract_air: 72,
            dew_point_extract_air: 16.2,
            mold_risk: "high",
            mold_risk_basis: "surface_temperature",
            mold_risk_surface_rh: 84,
            mold_risk_dew_point_margin_k: 1.4,
            mold_risk_extract_air_moving: true,
            room_volume_m3: 48,
            air_change_rate: 0.62,
            entities: {
              ...baseEntities,
              humidity_extract_air: "sensor.living_rh",
              dew_point_extract_air: "sensor.living_dew_point",
              mold_risk: "sensor.living_mold_risk",
              air_change_rate: "sensor.living_ach",
            },
            alerts: [],
          }),
        );
      },
      waitForSelector: ".mv-mold-risk-wrap",
    },
    {
      id: "schedule_form_open",
      tag: "mv-browser-schedule-card",
      config: {
        unit: "slave_2",
        show_header: true,
      },
      makeHass: () => makeBrowserHass(makeBrowserUnitSchedulePayload()),
      waitForSelector: ".sc-add-btn",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "schedule_form_open");
        queryRequired<HTMLButtonElement>(root, ".sc-add-btn", "schedule_form_open").click();
        await card.updateComplete;
        expect(root.querySelector("form.sc-form-panel")).not.toBeNull();
      },
    },
    {
      id: "device_config_hub_align_open",
      tag: "mv-browser-device-config-hub-card",
      config: {
        show_header: true,
        room_navigation_enabled: true,
      },
      makeHass: () => makeBrowserHass(makeBrowserDeviceConfigHubPayload()),
      waitForSelector: ".dc-align-toggle",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "device_config_hub_align_open");
        queryRequired<HTMLButtonElement>(
          root,
          ".dc-align-toggle",
          "device_config_hub_align_open",
        ).click();
        await card.updateComplete;
        expect(root.querySelector(".dc-align-panel")).not.toBeNull();
      },
    },
  ];
}

// ---------------------------------------------------------------------------
// 1. Accessible Names & ARIA Semantics (WCAG 4.1.2 / 1.3.1 / 2.5.3)
// ---------------------------------------------------------------------------

describe("WCAG 2.2 AA — Accessible Names, Headings, Label in Name & ARIA Semantics (4.1.2 / 1.3.1 / 2.5.3)", () => {
  it("enforces h2 landmarks, non-empty accessible names, Label in Name, and valid ARIA across all 11 cards and secondary states", async () => {
    const primarySpecs = buildAllElevenCardSpecs();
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

          // 1b. Strict semantic <h2> heading landmark check for all 11 primary cards.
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
        covers_moisture_protection: true,
        covers_nominal: false,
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
          waitForSelector: "details.hc-din-disclosure",
        },
        async ({ card, haCard }) => {
          const root = requireShadowRoot(card, `${mode} house DIN`);
          const details = queryRequired<HTMLDetailsElement>(
            root,
            "details.hc-din-disclosure",
            `${mode} house DIN`,
          );
          const summary = queryRequired<HTMLElement>(
            details,
            "summary.hc-din-summary",
            `${mode} house DIN`,
          );

          // No heading element or heading role may be nested inside <summary>.
          expect(
            summary.querySelector('h1, h2, h3, h4, h5, h6, [role="heading"]'),
            `${mode} <summary> must not contain headings`,
          ).toBeNull();
          expect(computeAccessibleName(summary), `${mode} <summary> accessible name`).not.toBe("");

          // Keyboard Enter & Space toggle native <details> disclosure cleanly.
          expect(details.open).toBe(false);
          summary.focus();
          await userEvent.keyboard("{Enter}");
          await nextFrame(card);
          expect(details.open, `${mode} DIN opens with Enter`).toBe(true);
          await userEvent.keyboard(" ");
          await nextFrame(card);
          expect(details.open, `${mode} DIN closes with Space`).toBe(false);
          await userEvent.keyboard(" ");
          await nextFrame(card);
          expect(details.open, `${mode} DIN reopens with Space`).toBe(true);

          // 4-segment DIN stage progress bar exposes valid progressbar ARIA attributes & bounds.
          const progress = queryRequired<HTMLElement>(
            details,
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
            details,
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
          const houseAch = queryRequired(details, ".hc-din-house-ach", `${mode} house ACH`);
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

          // Target airflow levels use role="list" / role="listitem" with exactly one aria-current="step".
          const list = queryRequired(details, '.hc-din-stages[role="list"]', `${mode} house DIN`);
          const items = Array.from(list.querySelectorAll<HTMLElement>('[role="listitem"]'));
          expect(items).toHaveLength(4);
          expect(items.filter((el) => el.getAttribute("aria-current") === "step")).toHaveLength(1);

          // Under-ventilation warning banner & room ACH chips expose valid decorative icons and accessible names.
          const warning = queryRequired(
            details,
            ".hc-din-body .mv-alert-row.sev-warning",
            `${mode} house DIN warning`,
          );
          expect(warning.textContent?.trim()).not.toBe("");
          for (const icon of Array.from(details.querySelectorAll("ha-icon"))) {
            expect(icon.getAttribute("aria-hidden"), `${mode} DIN icon aria-hidden`).toBe("true");
          }
          const achChips = Array.from(
            details.querySelectorAll<HTMLButtonElement>(".hc-din-ach-chip"),
          );
          expect(achChips).toHaveLength(3);
          for (const chip of achChips) {
            expect(chip.getAttribute("type")).toBe("button");
            expect(computeAccessibleName(chip)).not.toBe("");
            const box = measureRawTargetBox(chip);
            expect(box.width).toBeGreaterThanOrEqual(WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX);
            expect(box.height).toBeGreaterThanOrEqual(WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX);
          }
          assertNoOverflow(haCard, `${mode} house DIN expanded`);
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

  it("verifies WCAG 2.2 AA semantics, inline history disclosure, check-strip tooltip, and WAI-ARIA guide series tabs for expanded filter maintenance card in Light and Dark modes", async () => {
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
          waitForSelector: ".fm-check-strip",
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

          // History panel sits immediately beneath .fm-meta-row and BEFORE .fm-check-strip
          const firstRow = queryRequired(root, ".fm-filter-row", `${mode} first filter row`);
          const metaRow = queryRequired(firstRow, ".fm-meta-row", `${mode} meta row`);
          const checkStrip = queryRequired(firstRow, ".fm-check-strip", `${mode} check strip`);
          expect(metaRow.nextElementSibling).toBe(root.getElementById(panelId));
          expect(root.getElementById(panelId)?.nextElementSibling).toBe(checkStrip);

          // Manual log form is removed
          expect(root.querySelector("form.fm-log-form")).toBeNull();

          // 2. Subtle check strip tooltip & admin ack button
          const stripTip = queryRequired<MeltemTooltip>(
            checkStrip,
            "mv-tooltip",
            `${mode} check strip tooltip`,
          );
          const stripTipBtn = queryRequired<HTMLButtonElement>(
            requireShadowRoot(stripTip, `${mode} check strip tooltip`),
            "button.mv-tip-btn",
            `${mode} check strip tooltip btn`,
          );
          expect(computeAccessibleName(stripTipBtn)).not.toBe("");
          const stripTipBox = measureRawTargetBox(stripTipBtn);
          expect(stripTipBox.width).toBeGreaterThanOrEqual(
            WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX,
          );
          expect(stripTipBox.height).toBeGreaterThanOrEqual(
            WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX,
          );
          const ackBtn = queryRequired<HTMLButtonElement>(
            checkStrip,
            "button.fm-ack-btn",
            `${mode} check strip ack btn`,
          );
          expect(ackBtn.getAttribute("type")).toBe("button");
          expect(computeAccessibleName(ackBtn)).not.toBe("");

          // 3. Reference guide <details>: no headings inside <summary>, Enter & Space toggle cleanly
          const guideDetails = queryRequired<HTMLDetailsElement>(
            root,
            "details.fm-guide-disclosure",
            `${mode} filter reference guide`,
          );
          const guideSummary = queryRequired<HTMLElement>(
            guideDetails,
            "summary.fm-guide-summary",
            `${mode} filter reference guide`,
          );
          expect(
            guideSummary.querySelector('h1, h2, h3, h4, h5, h6, [role="heading"]'),
            `${mode} guide <summary> must not contain headings`,
          ).toBeNull();
          expect(
            computeAccessibleName(guideSummary),
            `${mode} guide <summary> accessible name`,
          ).not.toBe("");

          expect(guideDetails.open, `${mode} guide starts collapsed`).toBe(false);
          guideSummary.focus();
          await userEvent.keyboard("{Enter}");
          await nextFrame(card);
          expect(guideDetails.open, `${mode} guide opens with Enter`).toBe(true);
          await userEvent.keyboard(" ");
          await nextFrame(card);
          expect(guideDetails.open, `${mode} guide closes with Space`).toBe(false);
          await userEvent.keyboard(" ");
          await nextFrame(card);
          expect(guideDetails.open, `${mode} guide reopens with Space`).toBe(true);

          // 4. WAI-ARIA series tablist roving tabindex & ArrowRight/ArrowLeft/Home/End keyboard switching
          const tablist = queryRequired(
            guideDetails,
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
            guideDetails,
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
            guideDetails.querySelectorAll<HTMLAnchorElement>("a.fm-shop-link, a.fm-article-link"),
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
// 2. Keyboard Operability, Focus Visibility & Escape Dismissal (2.1.1, 2.4.7, 2.4.11)
// ---------------------------------------------------------------------------

describe("WCAG 2.2 AA — Keyboard Operability & Focus Visibility (2.1.1 / 2.4.7 / 2.4.11)", () => {
  for (const scenario of [
    { label: "desktop Light (1280px)", width: 1280, hostWidth: 960, dark: false },
    { label: "mobile Dark (360px)", width: 360, hostWidth: 344, dark: true },
  ] as const) {
    it(`tabs cleanly through all 11 cards and expanded self-test states at ${scenario.label} with >= 2px high-contrast :focus-visible outline, unobscured focus, and zero keyboard trap`, async () => {
      const extraInteractiveSpecs = buildSecondaryVariantSpecs().filter(
        (s) =>
          s.id === "system_health_selftest_running" ||
          s.id === "system_health_selftest_results" ||
          s.id === "house_din_expanded" ||
          s.id === "room_mold_risk_and_ach" ||
          s.id === "filter_maintenance_expanded",
      );
      const specs = [...buildAllElevenCardSpecs(), ...extraInteractiveSpecs];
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
          await settleNestedLitComponents(requireShadowRoot(mounted.card, spec.id));
          document.body.insertBefore(beforeBtn, mounted.wrap);
          document.body.appendChild(afterBtn);

          beforeBtn.focus();
          expect(document.activeElement).toBe(beforeBtn);

          const visited = new Set<Element>();
          let reachedAfter = false;

          for (let step = 0; step < MAX_TAB_STEPS_PER_CARD; step += 1) {
            await userEvent.tab();
            const active = getDeepActiveElement();
            if (active === afterBtn) {
              reachedAfter = true;
              break;
            }
            if (!active || active === document.body || active === beforeBtn) {
              focusViolations.push(`${spec.id}: unexpected focus drop at tab step ${step + 1}`);
              break;
            }
            if (visited.has(active)) {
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

          // Shift+Tab from trailing sentinel must step cleanly back into the card.
          await userEvent.tab({ shift: true });
          const shiftedActive = getDeepActiveElement();
          expect(shiftedActive, `${spec.id}: Shift+Tab should re-enter card`).not.toBe(afterBtn);
          expect(shiftedActive, `${spec.id}: Shift+Tab should land inside card`).not.toBe(
            beforeBtn,
          );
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
// 3. Touch Target Size (WCAG 2.2 SC 2.5.8)
// ---------------------------------------------------------------------------

describe("WCAG 2.2 AA — Raw DOM Touch Target Size >= 24×24 CSS px (SC 2.5.8)", () => {
  for (const width of [360, 1280] as const) {
    it(`enforces raw DOM >= 24×24px interactive targets (including mv-tooltip and us-num-input) across all 11 cards and secondary states at ${width}px`, async () => {
      const specs = [...buildAllElevenCardSpecs(), ...buildSecondaryVariantSpecs()];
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

            // On narrow climate chart, pin a touch scrub so `.mc-scrub-dismiss` is also measured.
            if (spec.id === "climate_chart" && width === 360) {
              const plotWrap = queryRequired<HTMLElement>(root, ".mc-plot-wrap", "chart@360");
              const rect = plotWrap.getBoundingClientRect();
              plotWrap.dispatchEvent(
                new PointerEvent("pointerdown", {
                  bubbles: true,
                  button: 0,
                  pointerType: "touch",
                  pointerId: 1,
                  clientX: rect.left + rect.width * 0.5,
                  clientY: rect.top + rect.height * 0.5,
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

          const presetBtn = queryRequired<HTMLButtonElement>(
            root,
            ".mv-controls-row .mv-preset-btn",
            "room preset",
          );
          presetBtn.click();
          await vi.waitFor(() => {
            expect(presetBtn.disabled).toBe(false);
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
    it(`renders all 11 cards, secondary states, and shared components under dir=rtl at ${width}px with zero horizontal overflow`, async () => {
      const specs = [...buildAllElevenCardSpecs(), ...buildSecondaryVariantSpecs()];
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
