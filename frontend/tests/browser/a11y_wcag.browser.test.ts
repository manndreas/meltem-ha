/**
 * Automated WCAG 2.2 AA browser accessibility suite in real Chromium.
 *
 * Complements `a11y_contrast.browser.test.ts` (color contrast and tooltip
 * halo clearance) and `components.browser.test.ts` (shared component unit
 * geometry) by auditing all 9 Meltem cards (including secondary layouts,
 * disclosures, drawers, and error/validation states) plus `<mv-airflow-slider>`
 * and `<mv-tooltip>` across:
 *   1. Accessible names, ARIA state/relationship, duplicate-ID & landmark semantics (4.1.2, 1.3.1)
 *   2. Keyboard operability, `:focus-visible` outline & contrast (Light/Dark),
 *      roving tabindex (LTR/RTL), focus-not-obscured & Escape dismissal (2.1.1, 2.4.7, 2.4.11)
 *   3. Touch target sizes at mobile (360px) and desktop (1280px) (WCAG 2.2 SC 2.5.8)
 *   4. Reduced motion across all animated cards, SVGs, drawers & pending chips (2.3.3)
 *   5. RTL & 360px reflow with zero horizontal overflow (1.4.10)
 */

import { describe, expect, it, vi } from "vitest";
import { commands, page, userEvent } from "vitest/browser";

import type { MeltemClimateChartCard } from "../../src/cards/climate_chart/climate-chart-card.ts";
import type { MeltemCrossVentilationCard } from "../../src/cards/cross_vent/cross-vent-card.ts";
import type { MeltemHouseControlCard } from "../../src/cards/house/house-card.ts";
import type { MeltemRoomCard } from "../../src/cards/room/room-card.ts";
import type { MeltemSystemHealthCard } from "../../src/cards/system_health/system-health-card.ts";
import type { MeltemUnitSettingsCard } from "../../src/cards/unit_settings/unit-settings-card.ts";
import { MeltemAirflowSlider } from "../../src/components/airflow_slider.ts";
import { MeltemTooltip } from "../../src/components/tooltip.ts";
import type { RoomOverviewPayload } from "../../src/generated/ws_types.ts";
import type { HomeAssistant } from "../../src/types.ts";
import { makeSettingField, makeSystemHealthUnit } from "../helpers/fixtures.ts";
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
  makeBrowserFilterPayload,
  makeBrowserHass,
  makeBrowserHealthPayload,
  makeBrowserHousePayload,
  makeBrowserMatrixPayload,
  makeBrowserMultiRoomMeta,
  makeBrowserRoomPayload,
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
  "a[href]",
  'input:not([type="hidden"])',
  "select",
  "textarea",
  '[role="button"]',
  '[role="switch"]',
  '[role="slider"]',
  '[role="tab"]',
  '[role="application"]',
  '[tabindex="0"]',
].join(", ");

const VALID_ARIA_BOOLEAN = new Set(["true", "false"]);
const VALID_ARIA_TRISTATE = new Set(["true", "false", "mixed"]);
const VALID_ARIA_INVALID = new Set(["true", "false", "grammar", "spelling"]);
const VALID_ARIA_LIVE = new Set(["off", "polite", "assertive"]);

/**
 * Current baseline exceptions for cards whose visible header title renders as
 * a non-heading element (`<div>`/`<span>`/`<button>`) instead of `<h2>`.
 * Kept explicit so the 5 cards already rendering `<h2>` cannot regress and
 * these remaining cards can be tightened as their headers are upgraded.
 */
const KNOWN_NON_HEADING_TITLE_CARDS: ReadonlySet<string> = new Set([
  "room",
  "house",
  "cross_vent",
  "hrv",
]);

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
 */
function isFocusedTargetHitTestable(focused: Element, ringTarget: Element): boolean {
  const rect = ringTarget.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  const cx = Math.min(window.innerWidth - 1, Math.max(1, rect.left + rect.width / 2));
  const cy = Math.min(window.innerHeight - 1, Math.max(1, rect.top + rect.height / 2));

  let hit: Element | null = document.elementFromPoint(cx, cy);
  while (hit) {
    if (
      hit === focused ||
      hit === ringTarget ||
      focused.contains(hit) ||
      ringTarget.contains(hit)
    ) {
      return true;
    }
    const nextShadowHit: Element | null = hit.shadowRoot?.elementFromPoint(cx, cy) ?? null;
    if (!nextShadowHit || nextShadowHit === hit) break;
    hit = nextShadowHit;
  }
  return false;
}

/**
 * Compute effective clickable target dimensions for WCAG 2.2 SC 2.5.8.
 * Accounts for intentional CSS hit-target expansion (`.mv-tip-btn::after` negative inset)
 * and wrapping `<label>` containers for native inputs (`.us-num-wrap`).
 */
function measureEffectiveTargetBox(el: Element): {
  readonly rawWidth: number;
  readonly rawHeight: number;
  readonly effectiveWidth: number;
  readonly effectiveHeight: number;
} {
  const rect = el.getBoundingClientRect();
  let effectiveWidth = rect.width;
  let effectiveHeight = rect.height;

  // Check pseudo-element hit halo expansion (e.g. `mv-tooltip` `.mv-tip-btn::after { inset: -7px }`).
  const afterStyle = getComputedStyle(el, "::after");
  if (afterStyle.content && afterStyle.content !== "none" && afterStyle.position === "absolute") {
    const top = Number.parseFloat(afterStyle.top);
    const bottom = Number.parseFloat(afterStyle.bottom);
    const left = Number.parseFloat(afterStyle.left);
    const right = Number.parseFloat(afterStyle.right);
    if (Number.isFinite(left) && Number.isFinite(right) && left < 0 && right < 0) {
      effectiveWidth = Math.max(effectiveWidth, rect.width - left - right);
    }
    if (Number.isFinite(top) && Number.isFinite(bottom) && top < 0 && bottom < 0) {
      effectiveHeight = Math.max(effectiveHeight, rect.height - top - bottom);
    }
  }

  // Native form controls wrapped inside a `<label>` inherit the label's clickable target area.
  if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement) {
    const label = el.closest("label");
    if (label) {
      const labelRect = label.getBoundingClientRect();
      effectiveWidth = Math.max(effectiveWidth, labelRect.width);
      effectiveHeight = Math.max(effectiveHeight, labelRect.height);
    }
  }

  return {
    rawWidth: rect.width,
    rawHeight: rect.height,
    effectiveWidth,
    effectiveHeight,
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

// ---------------------------------------------------------------------------
// All 9 Card Fixture Builders (rich interactive & secondary states)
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

function buildAllNineCardSpecs(): readonly CardAuditSpec[] {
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
      makeHass: () => makeBrowserHass(makeBrowserMatrixPayload()),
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
        queryRequired<HTMLButtonElement>(root, ".sh-unit-summary", "system_health").click();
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
    },
    {
      id: "house_drawers",
      tag: "mv-browser-house-card",
      config: {
        show_header: true,
        compact_alerts: true,
        room_navigation_enabled: true,
      },
      makeHass: () =>
        makeBrowserHass(
          makeBrowserHousePayload({
            totals_complete: false,
            unknown_units: ["Bad"],
          }),
        ),
      waitForSelector: ".mv-house-alerts-summary",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "house_drawers");
        queryRequired<HTMLButtonElement>(root, ".mv-preset-custom", "house_drawers").click();
        await card.updateComplete;
        expect(root.querySelector(".mv-custom-panel")).not.toBeNull();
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
        // Also expand the disabled 230V external input opt-in disclosure to audit its device settings link.
        const extBtn = queryRequired<HTMLButtonElement>(
          root,
          '[data-section="external_input"]',
          "unit_settings_dirty_validation",
        );
        if (extBtn.getAttribute("aria-expanded") !== "true") {
          extBtn.click();
          await card.updateComplete;
        }
        expect(root.querySelector('[role="alert"]')).not.toBeNull();
        expect(root.querySelector('input[aria-invalid="true"]')).not.toBeNull();
        expect(root.querySelector(".mv-confirm-bar")).not.toBeNull();
        expect(root.querySelector("a.mv-btn-secondary")).not.toBeNull();
      },
    },
  ];
}

// ---------------------------------------------------------------------------
// 1. Accessible Names & ARIA Semantics (WCAG 4.1.2 / 1.3.1)
// ---------------------------------------------------------------------------

describe("WCAG 2.2 AA — Accessible Names & ARIA Semantics (4.1.2 / 1.3.1)", () => {
  it("gives every visible interactive control a non-empty accessible name and valid ARIA attributes across all 9 cards and secondary states", async () => {
    const specs = [...buildAllNineCardSpecs(), ...buildSecondaryVariantSpecs()];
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

          // 1b. Semantic card heading check for primary cards (guarding against regressions).
          if (
            !spec.id.includes("_") ||
            spec.id === "cross_vent" ||
            spec.id === "climate_chart" ||
            spec.id === "climate_matrix" ||
            spec.id === "filter_maintenance" ||
            spec.id === "system_health" ||
            spec.id === "unit_settings"
          ) {
            const hasHeading = root.querySelector("h1, h2, h3, h4, h5, h6, [role='heading']");
            if (!hasHeading && !KNOWN_NON_HEADING_TITLE_CARDS.has(spec.id)) {
              violations.push(`${spec.id}: card header missing semantic heading element`);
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

            // 1e. Named ARIA landmarks/widgets (region, table, progressbar, tablist) expose labels & required attrs.
            const role = el.getAttribute("role");
            if (
              (role === "region" ||
                role === "table" ||
                role === "progressbar" ||
                role === "tablist") &&
              isElementVisible(el)
            ) {
              if (!computeAccessibleName(el)) {
                violations.push(`${desc}: [role="${role}"] missing accessible name`);
              }
              if (role === "progressbar") {
                if (!el.getAttribute("aria-valuemin") || !el.getAttribute("aria-valuemax")) {
                  violations.push(`${desc}: [role="progressbar"] missing valuemin/valuemax`);
                }
                if (!el.getAttribute("aria-valuetext")?.trim()) {
                  violations.push(`${desc}: [role="progressbar"] missing aria-valuetext`);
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

            // 1g. Every <button> must declare explicit type="button" (avoid accidental form submit).
            if (tag === "button" && el.getAttribute("type") !== "button") {
              violations.push(`${desc}: <button> missing explicit type="button"`);
            }

            // 1h. Every visible interactive control must have a non-empty accessible name and must not be aria-hidden.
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
            }

            // 1i. Embedded <mv-airflow-slider> inputs must always expose meaningful aria-valuetext.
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

  it("verifies shared <mv-airflow-slider> and <mv-tooltip> ARIA semantics across states", async () => {
    const wrap = document.createElement("div");
    wrap.style.cssText = "width: 360px; padding: 16px; box-sizing: border-box;";

    const slider = document.createElement("mv-airflow-slider") as MeltemAirflowSlider;
    expect(slider).toBeInstanceOf(MeltemAirflowSlider);
    slider.value = 45;
    slider.measured = 30;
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

    // Slider ARIA attributes and live aria-valuetext updates.
    const sliderRoot = requireShadowRoot(slider, "mv-airflow-slider");
    const input = queryRequired<HTMLInputElement>(sliderRoot, "input.mv-range-input", "slider");
    expect(computeAccessibleName(input)).toBe("Living room airflow");
    expect(input.getAttribute("aria-valuetext")).toBe("45 m³/h");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(input.getAttribute("aria-describedby")).toBe("mv-slider-desc");
    expect(sliderRoot.getElementById("mv-slider-desc")?.textContent?.trim()).toBe(
      "Maximum balanced airflow is 80 m³/h.",
    );

    // Drag preview updates aria-valuetext immediately.
    input.value = "72";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await nextFrame(slider);
    expect(input.getAttribute("aria-valuetext")).toBe("72 m³/h");

    // Scale tick buttons carry full accessible names.
    const ticks = Array.from(sliderRoot.querySelectorAll<HTMLButtonElement>(".mv-tick"));
    expect(ticks.length).toBeGreaterThanOrEqual(2);
    for (const tick of ticks) {
      expect(computeAccessibleName(tick)).toContain("Living room airflow");
    }

    // Empty unitLabel still exposes numeric aria-valuetext.
    slider.unitLabel = "";
    slider.value = 60;
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await nextFrame(slider);
    expect(input.getAttribute("aria-valuetext")).toBe("60");

    // Tooltip closed -> open -> closed ARIA state transitions.
    const tipRoot = requireShadowRoot(tip, "mv-tooltip");
    const trigger = queryRequired<HTMLButtonElement>(tipRoot, "button.mv-tip-btn", "tooltip");
    const bubble = queryRequired<HTMLElement>(tipRoot, "#mv-tip-bubble", "tooltip");
    expect(computeAccessibleName(trigger)).toBe("Heat recovery details");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.getAttribute("aria-describedby")).toBeNull();
    expect(bubble.getAttribute("role")).toBe("tooltip");
    expect(bubble.getAttribute("aria-hidden")).toBe("true");

    trigger.click();
    await nextFrame(tip);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(trigger.getAttribute("aria-describedby")).toBe("mv-tip-bubble");
    expect(bubble.getAttribute("aria-hidden")).toBe("false");

    await userEvent.keyboard("{Escape}");
    await nextFrame(tip);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.getAttribute("aria-describedby")).toBeNull();
    expect(bubble.getAttribute("aria-hidden")).toBe("true");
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
});

// ---------------------------------------------------------------------------
// 2. Keyboard Operability, Focus Visibility & Escape Dismissal (2.1.1, 2.4.7, 2.4.11)
// ---------------------------------------------------------------------------

describe("WCAG 2.2 AA — Keyboard Operability & Focus Visibility (2.1.1 / 2.4.7 / 2.4.11)", () => {
  for (const scenario of [
    { label: "desktop Light (1280px)", width: 1280, hostWidth: 960, dark: false },
    { label: "mobile Dark (360px)", width: 360, hostWidth: 344, dark: true },
  ] as const) {
    it(`tabs cleanly through all 9 cards at ${scenario.label} with >= 2px high-contrast :focus-visible outline, unobscured focus, and zero keyboard trap`, async () => {
      const specs = buildAllNineCardSpecs();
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
            } else if (!isFocusedTargetHitTestable(active, ringTarget)) {
              focusViolations.push(
                `${spec.id} -> ${describeElement(active)}: focused element is obscured at center`,
              );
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

  it("supports roving tabindex on climate chart tabs (LTR and RTL) and Space/Enter toggle on cross-vent switch", async () => {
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
  });

  it("dismisses tooltips, inline confirm bars, custom panels, save drawers, and chart scrubs with Escape", async () => {
    // 1. House card: All-Off inline confirm bar and Custom airflow panel dismiss on Escape and restore focus.
    await withMountedCard<MeltemHouseControlCard>(
      {
        tag: "mv-browser-house-card",
        width: 960,
        config: { show_header: true },
        hass: makeBrowserHass(makeBrowserHousePayload()),
        waitForSelector: ".mv-preset-off",
      },
      async ({ card }) => {
        const root = requireShadowRoot(card, "house escape");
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
        expect(root.querySelector(".mv-custom-panel")).not.toBeNull();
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

    // 4. Room card: embedded <mv-tooltip> and embedded <mv-airflow-slider> keyboard draft dismiss on Escape.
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

describe("WCAG 2.2 AA — Touch Target Size >= 24×24 CSS px (SC 2.5.8)", () => {
  for (const width of [360, 1280] as const) {
    it(`enforces >= 24×24px interactive targets across all 9 cards and secondary states at ${width}px`, async () => {
      const specs = [...buildAllNineCardSpecs(), ...buildSecondaryVariantSpecs()];
      const violations: string[] = [];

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
              const box = measureEffectiveTargetBox(el);
              if (
                box.effectiveWidth < WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX ||
                box.effectiveHeight < WCAG_MIN_TARGET_PX - TARGET_TOLERANCE_PX
              ) {
                violations.push(
                  `${spec.id}@${width} -> ${describeElement(el)}: effective ${box.effectiveWidth.toFixed(1)}×${box.effectiveHeight.toFixed(1)}px (raw ${box.rawWidth.toFixed(1)}×${box.rawHeight.toFixed(1)}px) < ${WCAG_MIN_TARGET_PX}×${WCAG_MIN_TARGET_PX}px`,
                );
              }
            }
          },
        );
      }

      expect(
        violations,
        `WCAG 2.5.8 touch target violations at ${width}px:\n${violations.join("\n")}`,
      ).toEqual([]);
    });
  }
});

// ---------------------------------------------------------------------------
// 4. Reduced Motion (WCAG 2.3.3)
// ---------------------------------------------------------------------------

describe("WCAG 2.2 AA — Reduced Motion (2.3.3)", () => {
  it("stops all CSS animations across animated cards, SVGs, drawers, pending chips, and sliders under prefers-reduced-motion: reduce", async () => {
    await commands.setReducedMotion("reduce");
    try {
      expect(window.matchMedia("(prefers-reduced-motion: reduce)").matches).toBe(true);

      const runningAnimations: string[] = [];
      const assertNoRunningAnimationsInRoot = (label: string, root: ShadowRoot): void => {
        for (const el of walkComposedElements(root)) {
          const style = getComputedStyle(el);
          if (isRunningAnimation(style)) {
            runningAnimations.push(
              `${label} -> ${describeElement(el)}: animationName=${style.animationName}, duration=${style.animationDuration}, playState=${style.animationPlayState}`,
            );
          }
        }
      };

      // 4a. Room card: spinning fan rotor, pending write chip, pending slider fill, and confirmed chip.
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
          waitForSelector: ".mv-fan-rotor.is-spinning",
        },
        async ({ card }) => {
          const root = requireShadowRoot(card, "room reduced motion");
          assertNoRunningAnimationsInRoot("room(pending+spinning)", root);

          const presetBtn = queryRequired<HTMLButtonElement>(
            root,
            ".mv-preset-segmented .mv-seg-btn",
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

      // 4b. House card: architectural flow SVG, inline confirm bar, custom panel, pending write chip.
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

      // 4g. Standalone pending <mv-airflow-slider>.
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
        `Active CSS animations found under prefers-reduced-motion: reduce:\n${runningAnimations.join("\n")}`,
      ).toEqual([]);
    } finally {
      await commands.setReducedMotion("no-preference");
    }
  });
});

// ---------------------------------------------------------------------------
// 5. RTL & 360px Reflow (WCAG 1.4.10)
// ---------------------------------------------------------------------------

describe("WCAG 2.2 AA — RTL & 360px Reflow (1.4.10)", () => {
  it("renders all 9 cards, secondary states, and shared components under dir=rtl at 360px with zero horizontal overflow", async () => {
    const specs = [...buildAllNineCardSpecs(), ...buildSecondaryVariantSpecs()];
    document.documentElement.dir = "rtl";

    for (const spec of specs) {
      await withMountedCard(
        {
          tag: spec.tag,
          width: 360,
          height: 1600,
          hostWidth: 344,
          rtl: true,
          config: spec.config,
          hass: spec.makeHass(),
          waitForSelector: spec.waitForSelector,
        },
        async ({ card, haCard, wrap }) => {
          if (spec.afterMount) {
            await spec.afterMount(card);
          }
          await settleNestedLitComponents(requireShadowRoot(card, `${spec.id} RTL@360`));

          expect(getComputedStyle(haCard).direction, `${spec.id} RTL direction`).toBe("rtl");
          assertNoOverflow(haCard, `${spec.id} ha-card RTL@360`);
          assertNoOverflow(wrap, `${spec.id} wrap RTL@360`);
          assertNoOverflow(document.documentElement, `${spec.id} documentElement RTL@360`);
        },
      );
    }

    // Shared components standalone under dir="rtl" at 360px.
    await page.viewport(360, 720);
    const wrap = document.createElement("div");
    wrap.dir = "rtl";
    wrap.style.cssText = "width: 344px; margin: 8px; box-sizing: border-box;";
    const slider = document.createElement("mv-airflow-slider") as MeltemAirflowSlider;
    slider.value = 50;
    slider.measured = 75;
    slider.softMax = 80;
    slider.label = "Airflow";
    const tip = document.createElement("mv-tooltip") as MeltemTooltip;
    tip.label = "Info";
    tip.text = "Tooltip reflow check under RTL at 360px width.";
    wrap.append(slider, tip);
    document.body.appendChild(wrap);
    await nextFrame(slider, tip);
    assertNoOverflow(wrap, "shared components RTL@360");
    assertNoOverflow(document.documentElement, "shared components documentElement RTL@360");
    wrap.remove();
  });
});
