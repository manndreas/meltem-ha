import { html, LitElement } from "lit";
import { describe, expect, it, vi } from "vitest";
import { commands, userEvent } from "vitest/browser";

import type { MeltemClimateChartCard } from "../../src/cards/climate_chart/climate-chart-card.ts";
import type { MeltemCrossVentilationCard } from "../../src/cards/cross_vent/cross-vent-card.ts";
import type { MeltemDeviceConfigHubCard } from "../../src/cards/device_config_hub/device-config-hub-card.ts";
import type { MeltemFilterMaintenanceCard } from "../../src/cards/filters/filter-maintenance-card.ts";
import type { MeltemHouseControlCard } from "../../src/cards/house/house-card.ts";
import type { MeltemHeatRecoveryCard } from "../../src/cards/hrv/hrv-card.ts";
import type { MeltemRoomCard } from "../../src/cards/room/room-card.ts";
import type { MeltemScheduleCard } from "../../src/cards/schedule/schedule-card.ts";
import type { MeltemSystemHealthCard } from "../../src/cards/system_health/system-health-card.ts";
import type { MeltemUnitSettingsCard } from "../../src/cards/unit_settings/unit-settings-card.ts";
import type { MeltemAirflowSlider } from "../../src/components/airflow_slider.ts";
import type { MeltemTooltip } from "../../src/components/tooltip.ts";
import type { RoomOverviewPayload } from "../../src/generated/ws_types.ts";
import { defineElementOnce } from "../../src/registry.ts";
import {
  fanPlaybackRate,
  flowPlaybackRate,
  MAX_SAFE_FAN_RATE,
} from "../../src/shared/flow_motion.ts";
import {
  MV_ALERT_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_STATUS_TONE_STYLES,
  MV_TOKENS,
} from "../../src/styles/tokens.ts";
import type { HomeAssistant } from "../../src/types.ts";
import {
  makeFilterHistoryEntry,
  makeFilterMaintenanceItem,
  makeFilterMaintenancePayload,
  makeFilterReferenceGuide,
  makeFilterReferenceItem,
  makeSettingField,
  makeSystemHealthCumulative,
  makeSystemHealthGateway,
  makeSystemHealthPayload,
  makeSystemHealthSelfTest,
  makeSystemHealthSelfTestStep,
  makeSystemHealthSelfTestUnit,
  makeSystemHealthUnit,
  makeVentilationConcept,
} from "../helpers/fixtures.ts";
import { makeSubHass } from "../helpers/hass.ts";
import {
  applyHaTheme,
  assertTooltipClearance,
  type BrowserCardElement,
  type BrowserCardTag,
  compositeOver,
  contrastRatio,
  type MountCardOptions,
  type MountedCard,
  makeBrowserChartMeta,
  makeBrowserCrossVentPayload,
  makeBrowserDeviceConfigHubPayload,
  makeBrowserHass,
  makeBrowserHousePayload,
  makeBrowserMatrixPayload,
  makeBrowserRoomPayload,
  makeBrowserUnitSchedulePayload,
  makeBrowserUnitSettingsPayload,
  mountCard,
  parseRgba,
  type RgbaColor,
  type RgbColor,
  setupBrowserSuite,
  TEST_NOW_MS,
} from "./browser_helpers.ts";

setupBrowserSuite();

const WCAG_NORMAL_TEXT_RATIO = 4.5;
const WCAG_LARGE_TEXT_RATIO = 3.0;
const WCAG_NON_TEXT_RATIO = 3.0;
// WCAG 2.1 SC 1.4.3 large text: >= 18pt (24px) regular, or >= 14pt (18.667px) bold (>= 700).
const WCAG_LARGE_TEXT_PX = 24;
const WCAG_LARGE_BOLD_TEXT_PX = (14 * 96) / 72;
const WCAG_BOLD_WEIGHT = 700;
const MIN_READABLE_FONT_PX = 12;
const WHITE_RGB: RgbColor = [255, 255, 255];
const IACVT_SENTINEL_CSS = "rgb(255, 0, 255)";
const IACVT_SENTINEL_RGB: RgbColor = [255, 0, 255];

const MV_TEXT_TOKENS = ["--mv-primary-ink", "--mv-subtle-muted"] as const;
const MV_ACCENT_TOKENS = [
  "--mv-warn-accent",
  "--mv-error-accent",
  "--mv-primary-accent",
  "--mv-fan-accent",
  "--mv-supply-accent",
  "--mv-extract-accent",
  "--mv-intensive-accent",
  "--mv-outdoor-accent",
  "--mv-exhaust-accent",
  "--mv-recovery-accent",
  "--mv-co2-accent",
  "--mv-voc-accent",
] as const;
const MV_SLIDER_FILL_TOKENS = [
  "--mv-slider-fill-balanced",
  "--mv-slider-fill-supply",
  "--mv-slider-fill-extract",
  "--mv-slider-fill-intensive",
] as const;
const MV_FALLBACK_TOKENS = [
  "--mv-divider",
  "--mv-border-strong",
  "--mv-control-border",
  "--mv-surface-card",
  "--mv-surface-subtle",
  "--mv-surface-tonal",
  "--mv-surface-tonal-hover",
  "--mv-surface-recessed",
  "--mv-active-fill",
  "--mv-fan-badge-bg",
  "--mv-primary-fill",
  ...MV_TEXT_TOKENS,
  ...MV_ACCENT_TOKENS,
  ...MV_SLIDER_FILL_TOKENS,
] as const;

const ICON_BADGE_PROBE_TONES = [
  ["primary", "", "mdi:fan"],
  ["fan", "is-fan", "mdi:fan"],
  ["ok", "is-ok", "mdi:check-circle-outline"],
  ["info", "is-info", "mdi:snowflake-alert"],
  ["warn", "is-warn", "mdi:alert-outline"],
  ["error", "is-error", "mdi:alert-circle-outline"],
  ["intensive", "is-intensive", "mdi:fan-plus"],
  ["off", "is-off", "mdi:fan-off"],
] as const;

const HEADER_CHIP_PROBE_TONES = [
  ["neutral", "", "mdi:fan", "Manual"],
  ["active", "is-active", "mdi:fan", "Active"],
  ["ok", "is-ok", "mdi:check-circle-outline", "Balanced"],
  ["info", "is-info", "mdi:molecule-co2", "CO2"],
  ["warn", "is-warn", "mdi:alert-outline", "Warning"],
  ["error", "is-error", "mdi:lan-disconnect", "Offline"],
  ["intensive", "is-intensive", "mdi:fan-plus", "Intensive"],
] as const;

const ALERT_PROBE_ROWS = [
  ["sev-error", "mdi:alert-circle-outline", "Error", "Gateway did not respond."],
  ["sev-warning", "mdi:alert-outline", "Warning", "Readback differed from target."],
  ["sev-info", "mdi:information-outline", "Info", "Cross-ventilation active."],
] as const;

class MvTokenProbe extends LitElement {
  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_ALERT_STYLES,
    MV_CHIP_STYLES,
    MV_STATUS_TONE_STYLES,
  ];

  protected override render() {
    return html`
      <ha-card class="tone-blue"></ha-card>
      <ha-card class="tone-amber"></ha-card>
      <ha-card class="tone-red"></ha-card>
      <ha-card class="tone-grey"></ha-card>
      <ha-card class="tone-green">
        <div class="mv-badge-probe-row">
          ${ICON_BADGE_PROBE_TONES.map(
            ([tone, cls, icon]) => html`
              <span class="mv-icon-badge ${cls}" data-badge-tone=${tone} aria-hidden="true">
                <ha-icon icon=${icon} aria-hidden="true"></ha-icon>
              </span>
            `,
          )}
        </div>
        <div class="mv-chip-probe-row">
          ${HEADER_CHIP_PROBE_TONES.map(
            ([tone, cls, icon, label]) => html`
              <span class="mv-chip ${cls}" data-chip-tone=${tone}>
                <ha-icon icon=${icon} aria-hidden="true"></ha-icon>
                <span class="mv-chip-probe-label">${label}</span>
              </span>
            `,
          )}
        </div>
        <div class="mv-alert-stack">
          ${ALERT_PROBE_ROWS.map(
            ([sev, icon, title, detail]) => html`
              <button type="button" class="mv-alert-row ${sev}">
                <ha-icon class="mv-alert-row-icon" icon=${icon} aria-hidden="true"></ha-icon>
                <span class="mv-alert-row-text">
                  <span class="mv-alert-row-title">${title}</span>
                  <span class="mv-alert-row-detail">${detail}</span>
                </span>
              </button>
            `,
          )}
        </div>
        <button type="button" class="mv-retry-btn">
          <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
          <span>Retry</span>
        </button>
        <button type="button" class="mv-chip mv-rtl-probe-chip">
          <span>Unit</span>
          <ha-icon class="mv-drill-icon" icon="mdi:chevron-right" aria-hidden="true"></ha-icon>
        </button>
      </ha-card>
    `;
  }
}

defineElementOnce("mv-browser-token-probe", MvTokenProbe);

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

async function withMountedCard<T extends BrowserCardElement>(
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

async function assertCardTooltipClearance(
  cardName: string,
  card: Element,
  minTooltips = 1,
): Promise<void> {
  const root = requireShadowRoot(card, cardName);
  const tips = Array.from(root.querySelectorAll<MeltemTooltip>("mv-tooltip"));
  await Promise.all(tips.map((tip) => tip.updateComplete));
  assertTooltipClearance(cardName, root, minTooltips);
}

function flushCssTransitions(root: Element | ShadowRoot): void {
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

function parseOpacity(raw: string): number {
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

function renderedBackground(el: Element, baseBg: Readonly<RgbColor>, stopAt?: Element): RgbColor {
  return compositeThroughAncestors([0, 0, 0, 0], el, baseBg, stopAt);
}

function renderedBackdrop(el: Element, baseBg: Readonly<RgbColor>, stopAt?: Element): RgbColor {
  if (el === stopAt) {
    return [baseBg[0], baseBg[1], baseBg[2]];
  }
  return compositeThroughAncestors([0, 0, 0, 0], parentAcrossShadow(el), baseBg, stopAt);
}

function renderedForeground(el: Element, baseBg: Readonly<RgbColor>, stopAt?: Element): RgbColor {
  return compositeThroughAncestors(parseRgba(getComputedStyle(el).color), el, baseBg, stopAt);
}

function renderedBorderColor(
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

function assertWaapiState(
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

function assertWaapiReducedMotionStopped(el: Element, label: string): void {
  const anims = el.getAnimations();
  const running = anims.filter((anim) => anim.playState === "running");
  expect(running.length, `${label}: zero running animations under reduced motion`).toBe(0);
  expect(getWaapiAnimations(el).length, `${label}: WAAPI animations cancelled`).toBe(0);
  expect(el.getAttribute("data-mv-rate"), `${label}: data-mv-rate reset to 0`).toBe("0");
}

function resolveCssTokenRgba(container: ParentNode, token: string, label: string): RgbaColor {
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

function assertVisibleBox(el: Element, style: CSSStyleDeclaration, label: string): void {
  expect(style.visibility, `${label} visibility`).toBe("visible");
  expect(parseOpacity(style.opacity), `${label} opacity`).toBeGreaterThan(0);
  const rect = el.getBoundingClientRect();
  expect(rect.width, `${label} rendered width`).toBeGreaterThan(0);
  expect(rect.height, `${label} rendered height`).toBeGreaterThan(0);
}

function assertTextContrast(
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

function assertPlaceholderContrast(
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
function applyHaCoreTheme(dark: boolean): RgbColor {
  const cardBg = applyHaTheme(dark);
  if (dark) {
    document.documentElement.style.setProperty("--primary-text-color", "#e5e5e5");
  } else {
    document.documentElement.style.setProperty("--secondary-background-color", "#e5e5e5");
  }
  return cardBg;
}

function assertBoxContrastAgainstBackdrop(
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

describe("Meltem accessibility, motion, touch clearance & WCAG 2.1 AA contrast in real Chromium", () => {
  it("cards respect prefers-reduced-motion: reduce in real Chromium", async () => {
    await commands.setReducedMotion("no-preference");
    expect(window.matchMedia("(prefers-reduced-motion: reduce)").matches).toBe(false);

    await withMountedCard<MeltemHeatRecoveryCard>(
      {
        tag: "mv-browser-hrv-card",
        width: 760,
        height: 2200,
        config: { unit: "slave_2", show_header: true },
        hass: makeBrowserHass(makeBrowserRoomPayload()),
        waitForSelector: ".mv-hrv-stream-flow",
      },
      async (hrv) => {
        await withMountedCard<MeltemRoomCard>(
          {
            tag: "mv-browser-room-card",
            width: 360,
            height: 2200,
            config: { unit: "slave_2", show_header: true },
            hass: makeBrowserHass(
              () =>
                new Promise<RoomOverviewPayload>(() => {
                  // Keep card in loading skeleton state.
                }),
            ),
            waitForSelector: ".mv-skel-box",
          },
          async (skel) => {
            const hrvRoot = requireShadowRoot(hrv.card, "hrv");
            const streamFlows = Array.from(
              hrvRoot.querySelectorAll<SVGElement>(".mv-hrv-stream-flow"),
            );
            expect(streamFlows.length, "hrv must render airstream flow paths").toBeGreaterThan(0);
            const skelBox = queryRequired(
              requireShadowRoot(skel.card, "room skeleton"),
              ".mv-skel-box",
              "room skeleton",
            );

            const { hass: roomSubHass, push: pushActiveRoom } = makeSubHass(
              makeBrowserRoomPayload({
                supply_measured: 40,
                extract_measured: 40,
                max_airflow: 100,
                write_status: "pending",
                write_status_at: "2026-12-22T20:00:01Z",
                alerts: [],
              }),
              { callService: async () => ({}) },
            );
            await withMountedCard<MeltemRoomCard>(
              {
                tag: "mv-browser-room-card",
                width: 360,
                height: 2200,
                config: { unit: "slave_2", layout: "full", show_header: true },
                hass: roomSubHass,
                waitForSelector: ".mv-fan-rotor",
              },
              async (activeRoom) => {
                await withMountedCard<MeltemHouseControlCard>(
                  {
                    tag: "mv-browser-house-card",
                    width: 480,
                    height: 2200,
                    config: { show_header: true },
                    hass: makeBrowserHass(makeBrowserHousePayload()),
                    waitForSelector: ".mv-balance-track",
                  },
                  async (house) => {
                    const roomRoot = requireShadowRoot(activeRoom.card, "active room");
                    const houseRoot = requireShadowRoot(house.card, "house");
                    const rotor = queryRequired(roomRoot, ".mv-fan-rotor", "active room");
                    const pendingChip = queryRequired(
                      roomRoot,
                      ".mv-hero-write-chip.mv-pending-pulse",
                      "active room",
                    );
                    const houseFlowCell = queryRequired(
                      houseRoot,
                      ".mv-flow-cell.is-supply",
                      "house",
                    );
                    const houseBalFill = queryRequired(
                      houseRoot,
                      ".mv-balance-fill.dir-positive",
                      "house",
                    );
                    const houseFlowLines = Array.from(
                      houseRoot.querySelectorAll<SVGElement>(".mv-hf-flow-line"),
                    );
                    expect(
                      houseFlowLines.length,
                      "house must render animated airflow lines",
                    ).toBeGreaterThan(0);
                    queryRequired<HTMLButtonElement>(houseRoot, ".mv-preset-off", "house").click();
                    await house.card.updateComplete;
                    const confirmBar = queryRequired(houseRoot, ".mv-confirm-bar", "house");

                    const expectedHrvRate = flowPlaybackRate(40, 100);
                    const expectedFanRate = fanPlaybackRate(40, 100);

                    // Baseline under `no-preference`: WAAPI motion and CSS animations/transitions are active.
                    await vi.waitFor(() => {
                      for (const pathEl of streamFlows) {
                        assertWaapiState(pathEl, "running", "hrv stream flow", {
                          exact: expectedHrvRate,
                        });
                      }
                      for (const lineEl of houseFlowLines) {
                        assertWaapiState(lineEl, "running", "house flow line");
                      }
                      expect(getComputedStyle(skelBox).animationName).not.toBe("none");
                      assertWaapiState(rotor, "running", "active room fan rotor", {
                        exact: expectedFanRate,
                        max: MAX_SAFE_FAN_RATE,
                      });
                      const pendingStyle = getComputedStyle(pendingChip);
                      expect(pendingStyle.animationName).toBe("mv-pulse");
                      expect(pendingStyle.animationPlayState).toBe("running");
                    });
                    expect(getComputedStyle(confirmBar).animationName).toBe("mv-panel-in");
                    expect(getComputedStyle(houseFlowCell).transitionDuration).toBe("0.16s");
                    expect(getComputedStyle(houseBalFill).transitionDuration).toBe("0.22s");

                    // Under `prefers-reduced-motion: reduce`, all WAAPI, reveal, confirm, and bar motions stop.
                    await commands.setReducedMotion("reduce");
                    try {
                      expect(window.matchMedia("(prefers-reduced-motion: reduce)").matches).toBe(
                        true,
                      );
                      await vi.waitFor(() => {
                        for (const pathEl of streamFlows) {
                          assertWaapiReducedMotionStopped(pathEl, "hrv stream flow");
                        }
                        for (const lineEl of houseFlowLines) {
                          assertWaapiReducedMotionStopped(lineEl, "house flow line");
                        }
                        assertWaapiReducedMotionStopped(rotor, "active room fan rotor");
                      });
                      expect(getComputedStyle(skelBox).animationName).toBe("none");
                      expect(getComputedStyle(pendingChip).animationName).toBe("none");
                      expect(getComputedStyle(confirmBar).animationName).toBe("none");
                      expect(getComputedStyle(houseFlowCell).transitionDuration).toBe("0s");
                      expect(getComputedStyle(houseBalFill).transitionDuration).toBe("0s");

                      // Opening Custom panel & confirming a room write also keep animationName === "none".
                      queryRequired<HTMLButtonElement>(
                        houseRoot,
                        ".mv-preset-custom",
                        "house",
                      ).click();
                      await house.card.updateComplete;
                      const customPanel = queryRequired(houseRoot, ".mv-custom-panel", "house");
                      expect(getComputedStyle(customPanel).animationName).toBe("none");

                      const presetBtn = queryRequired<HTMLButtonElement>(
                        roomRoot,
                        ".mv-controls-row .mv-preset-btn",
                        "active room",
                      );
                      presetBtn.click();
                      await vi.waitFor(() => {
                        expect(presetBtn.disabled).toBe(false);
                      });
                      pushActiveRoom(
                        makeBrowserRoomPayload({
                          supply_measured: 40,
                          extract_measured: 40,
                          max_airflow: 100,
                          write_status: "confirmed",
                          write_status_at: "2026-12-22T20:00:02Z",
                          alerts: [],
                        }),
                      );
                      await activeRoom.card.updateComplete;
                      const confirmedChip = queryRequired(
                        roomRoot,
                        ".mv-hero-write-chip.mv-confirm-enter",
                        "active room",
                      );
                      expect(getComputedStyle(confirmedChip).animationName).toBe("none");
                    } finally {
                      await commands.setReducedMotion("no-preference");
                    }
                  },
                );
              },
            );
          },
        );
      },
    );

    // Verify cross-ventilation studio architectural house flow independently at top of viewport.
    await withMountedCard<MeltemCrossVentilationCard>(
      {
        tag: "mv-browser-cross-vent-card",
        width: 760,
        height: 1200,
        config: { show_header: true },
        hass: makeBrowserHass(makeBrowserCrossVentPayload()),
        waitForSelector: ".mv-cv-stage .mv-hf-flow-line",
      },
      async (cv) => {
        const cvRoot = requireShadowRoot(cv.card, "cross_vent");
        const cvFlowLines = Array.from(cvRoot.querySelectorAll<SVGElement>(".mv-hf-flow-line"));
        expect(cvFlowLines.length, "cross_vent must render animated airflow lines").toBeGreaterThan(
          0,
        );
        await vi.waitFor(() => {
          for (const lineEl of cvFlowLines) {
            assertWaapiState(lineEl, "running", "cross_vent flow line");
          }
        });
        await commands.setReducedMotion("reduce");
        try {
          await vi.waitFor(() => {
            for (const lineEl of cvFlowLines) {
              assertWaapiReducedMotionStopped(lineEl, "cross_vent flow line");
            }
          });
        } finally {
          await commands.setReducedMotion("no-preference");
        }
        await vi.waitFor(() => {
          for (const lineEl of cvFlowLines) {
            assertWaapiState(lineEl, "running", "cross_vent flow line resumed");
          }
        });
      },
    );
  });

  it("pauses WAAPI fan rotor and airflow streamlines off-screen via IntersectionObserver and resumes on scroll in real Chromium", async () => {
    await commands.setReducedMotion("no-preference");
    const spacer = document.createElement("div");
    spacer.style.height = "1500px";
    document.body.appendChild(spacer);
    try {
      const expectedFanRate = fanPlaybackRate(40, 100);
      await withMountedCard<MeltemRoomCard>(
        {
          tag: "mv-browser-room-card",
          width: 360,
          height: 500,
          config: { unit: "slave_2", layout: "full", show_header: true },
          hass: makeBrowserHass(
            makeBrowserRoomPayload({
              supply_measured: 40,
              extract_measured: 40,
              max_airflow: 100,
              write_status: null,
              alerts: [],
            }),
          ),
          waitForSelector: ".mv-fan-rotor",
        },
        async ({ card }) => {
          const roomRoot = requireShadowRoot(card, "offscreen room");
          const rotor = queryRequired(roomRoot, ".mv-fan-rotor", "offscreen room");

          await vi.waitFor(() => {
            assertWaapiState(rotor, "paused", "offscreen room rotor", {
              exact: expectedFanRate,
              max: MAX_SAFE_FAN_RATE,
            });
          });

          card.scrollIntoView({ behavior: "instant" });
          await vi.waitFor(() => {
            assertWaapiState(rotor, "running", "visible room rotor", {
              exact: expectedFanRate,
              max: MAX_SAFE_FAN_RATE,
            });
          });
        },
      );

      window.scrollTo(0, 0);
      await withMountedCard<MeltemHouseControlCard>(
        {
          tag: "mv-browser-house-card",
          width: 480,
          height: 500,
          config: { show_header: true },
          hass: makeBrowserHass(makeBrowserHousePayload()),
          waitForSelector: ".mv-hf-flow-line",
        },
        async ({ card }) => {
          const houseRoot = requireShadowRoot(card, "offscreen house");
          const svgEl = queryRequired(houseRoot, ".mv-hf-svg", "offscreen house");
          const flowLines = Array.from(houseRoot.querySelectorAll<SVGElement>(".mv-hf-flow-line"));
          expect(flowLines.length, "offscreen house flow lines").toBeGreaterThan(0);

          await vi.waitFor(() => {
            expect(svgEl.classList.contains("is-paused")).toBe(true);
            for (const lineEl of flowLines) {
              assertWaapiState(lineEl, "paused", "offscreen house flow line");
            }
          });

          card.scrollIntoView({ behavior: "instant" });
          await vi.waitFor(() => {
            expect(svgEl.classList.contains("is-paused")).toBe(false);
            for (const lineEl of flowLines) {
              assertWaapiState(lineEl, "running", "visible house flow line");
            }
          });
        },
      );

      window.scrollTo(0, 0);
      await withMountedCard<MeltemCrossVentilationCard>(
        {
          tag: "mv-browser-cross-vent-card",
          width: 480,
          height: 700,
          config: {
            show_header: true,
            presets: [
              {
                name: "Test",
                supply_units: ["slave_2", "slave_3"],
                extract_units: ["slave_4"],
                airflow: 40,
                balance_airflow: true,
              },
            ],
          },
          hass: makeBrowserHass(makeBrowserCrossVentPayload()),
          waitForSelector: ".mv-cv-preset-btn",
        },
        async ({ card }) => {
          const cvRoot = requireShadowRoot(card, "offscreen cross-vent");
          queryRequired<HTMLButtonElement>(
            cvRoot,
            ".mv-cv-preset-btn",
            "offscreen cross-vent",
          ).click();
          await card.updateComplete;
          const svgEl = queryRequired(cvRoot, ".mv-hf-svg", "offscreen cross-vent");
          const flowLines = Array.from(cvRoot.querySelectorAll<SVGElement>(".mv-hf-flow-line"));
          expect(flowLines.length, "offscreen cross-vent flow lines").toBeGreaterThan(0);

          await vi.waitFor(() => {
            expect(svgEl.classList.contains("is-paused")).toBe(true);
            for (const lineEl of flowLines) {
              assertWaapiState(lineEl, "paused", "offscreen cross-vent flow line");
            }
          });

          card.scrollIntoView({ behavior: "instant" });
          await vi.waitFor(() => {
            expect(svgEl.classList.contains("is-paused")).toBe(false);
            for (const lineEl of flowLines) {
              assertWaapiState(lineEl, "running", "visible cross-vent flow line");
            }
          });
        },
      );

      window.scrollTo(0, 0);
      await withMountedCard<MeltemHeatRecoveryCard>(
        {
          tag: "mv-browser-hrv-card",
          width: 760,
          height: 500,
          config: { unit: "slave_2", show_header: true },
          hass: makeBrowserHass(makeBrowserRoomPayload()),
          waitForSelector: ".mv-hrv-stream-flow",
        },
        async ({ card }) => {
          const hrvRoot = requireShadowRoot(card, "offscreen hrv");
          const svgEl = queryRequired(hrvRoot, ".mv-hrv-svg", "offscreen hrv");
          const streamFlows = Array.from(
            hrvRoot.querySelectorAll<SVGElement>(".mv-hrv-stream-flow"),
          );
          expect(streamFlows.length, "offscreen hrv stream flows").toBeGreaterThan(0);

          await vi.waitFor(() => {
            expect(svgEl.classList.contains("is-paused")).toBe(true);
            for (const pathEl of streamFlows) {
              assertWaapiState(pathEl, "paused", "offscreen hrv stream flow", {
                exact: flowPlaybackRate(40, 100),
              });
            }
          });

          card.scrollIntoView({ behavior: "instant" });
          await vi.waitFor(() => {
            expect(svgEl.classList.contains("is-paused")).toBe(false);
            for (const pathEl of streamFlows) {
              assertWaapiState(pathEl, "running", "visible hrv stream flow", {
                exact: flowPlaybackRate(40, 100),
              });
            }
          });
        },
      );
    } finally {
      spacer.remove();
    }
  });

  it("enforces >= 24px touch hitboxes and 0px <mv-tooltip> (-7px halo) overlap across all 7 tooltip-bearing cards at 360px and 412px", async () => {
    const baseCrossVent = makeBrowserCrossVentPayload();
    const sampleChartMeta = makeBrowserChartMeta({
      humidity_starting_point: 55,
      co2_starting_point: 900,
    });
    const sampleChartHistory = {
      "sensor.living_extract_temp": [
        { s: "21.5", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
        { s: "21.8", lu: TEST_NOW_MS / 1000 },
      ],
      "sensor.living_supply_temp": [
        { s: "19.2", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
        { s: "19.6", lu: TEST_NOW_MS / 1000 },
      ],
      "sensor.living_outdoor_temp": [
        { s: "4.0", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
        { s: "4.5", lu: TEST_NOW_MS / 1000 },
      ],
      "sensor.living_exhaust_temp": [
        { s: "6.5", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
        { s: "6.8", lu: TEST_NOW_MS / 1000 },
      ],
    };
    const baseMatrix = makeBrowserMatrixPayload();

    interface TooltipCardSpec {
      readonly name: string;
      readonly tag: BrowserCardTag;
      readonly config: Record<string, unknown>;
      readonly makeHass: () => HomeAssistant;
      readonly waitForSelector: string;
      readonly minTooltips?: number;
    }

    const tooltipSpecs: readonly TooltipCardSpec[] = [
      {
        name: "room",
        tag: "mv-browser-room-card",
        config: { unit: "slave_2", layout: "full", show_header: true, show_kpis: true },
        makeHass: () =>
          makeBrowserHass(
            makeBrowserRoomPayload({
              write_status: "mismatch",
              write_status_detail: "Readback differed from target.",
              heat_recovery_efficiency: null,
              heat_recovery_status: "temperature_spread_too_small",
            }),
          ),
        waitForSelector: ".mv-room-name",
        minTooltips: 2,
      },
      {
        name: "house",
        tag: "mv-browser-house-card",
        config: { show_header: true, cross_ventilation_path: "cross-ventilation" },
        makeHass: () =>
          makeBrowserHass(
            makeBrowserHousePayload({ totals_complete: false, unknown_units: ["Bad"] }),
          ),
        waitForSelector: ".mv-cross-banner",
      },
      {
        name: "cross_vent",
        tag: "mv-browser-cross-vent-card",
        config: { show_header: true },
        makeHass: () =>
          makeBrowserHass({
            ...baseCrossVent,
            units: baseCrossVent.units.map((u, idx) =>
              idx === 0
                ? {
                    ...u,
                    write_status: "mismatch" as const,
                    write_status_detail: "Readback differed.",
                  }
                : u,
            ),
          }),
        waitForSelector: ".mv-cv-preview",
        minTooltips: 2,
      },
      {
        name: "hrv",
        tag: "mv-browser-hrv-card",
        config: { unit: "slave_2", show_header: true },
        makeHass: () =>
          makeBrowserHass(
            makeBrowserRoomPayload({
              heat_recovery_efficiency: null,
              heat_recovery_status: "temperature_spread_too_small",
            }),
          ),
        waitForSelector: ".mv-hrv-svg",
        minTooltips: 2,
      },
      {
        name: "climate_chart",
        tag: "mv-browser-climate-chart-card",
        config: { unit: "slave_2", default_metric: "temp", default_range: "24h" },
        makeHass: () =>
          makeBrowserHass(async (msg) =>
            msg.type === "meltem_ventilation/climate_history_meta"
              ? sampleChartMeta
              : sampleChartHistory,
          ),
        waitForSelector: ".mc-plot-wrap",
      },
      {
        name: "unit_settings",
        tag: "mv-browser-unit-settings-card",
        config: { unit: "slave_2", show_header: true, default_expand_curves: true },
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
              external_input_settings: [],
            }),
          ),
        waitForSelector: ".us-curve-svg",
      },
      {
        name: "climate_matrix",
        tag: "mv-browser-climate-matrix-card",
        config: { show_header: true, room_navigation_enabled: true },
        makeHass: () => makeBrowserHass({ ...baseMatrix, units: baseMatrix.units.slice(0, 2) }),
        waitForSelector: ".cm-row",
        minTooltips: 2,
      },
      {
        name: "filter_maintenance",
        tag: "mv-browser-filter-maintenance-card",
        config: { show_header: true, room_navigation_enabled: true },
        makeHass: () =>
          makeBrowserHass(
            makeFilterMaintenancePayload({
              language: "de",
              can_manage: true,
              filters: [
                makeFilterMaintenanceItem({
                  unit_key: "slave_2",
                  name: "Wohnzimmer",
                  days_until_filter_change: 140,
                  check_recommended: true,
                  check_acknowledged: false,
                  navigation_path: "room-slave-2",
                }),
              ],
            }),
          ),
        waitForSelector: ".fm-check-strip",
        minTooltips: 1,
      },
    ];

    for (const width of [360, 412] as const) {
      for (const spec of tooltipSpecs) {
        await withMountedCard(
          {
            tag: spec.tag,
            width,
            height: 1000,
            config: spec.config,
            hass: spec.makeHass(),
            waitForSelector: spec.waitForSelector,
          },
          async ({ card }) => {
            await assertCardTooltipClearance(`${spec.name}@${width}`, card, spec.minTooltips);
          },
        );
      }
    }

    // Also verify house-card incomplete-totals tooltip clearance at the 900px desktop 3-column split-edge.
    const houseSpec = tooltipSpecs.find((s) => s.name === "house");
    expect(houseSpec).toBeDefined();
    if (houseSpec) {
      await withMountedCard(
        {
          tag: houseSpec.tag,
          width: 900,
          height: 1000,
          config: houseSpec.config,
          hass: houseSpec.makeHass(),
          waitForSelector: houseSpec.waitForSelector,
        },
        async ({ card }) => {
          await assertCardTooltipClearance("house@900", card, houseSpec.minTooltips);
        },
      );
    }
  });

  it("enforces WCAG 2.1 AA contrast ratios in Light and Dark Home Assistant themes", async () => {
    const baseCrossVent = makeBrowserCrossVentPayload();
    const contrastCrossVentPayload = makeBrowserCrossVentPayload({
      language: "en",
      outdoor_air_temperature: 17.0,
      active_cross_ventilation: {
        active: true,
        supply_units: ["Wohnzimmer"],
        extract_units: ["Bad"],
        supply_flow: 40,
        extract_flow: 40,
      },
      units: baseCrossVent.units.map((u, idx) => ({
        ...u,
        extract_air_temperature: idx === 0 ? 25.5 : 21.5,
      })),
    });
    const contrastFilterPayload = makeFilterMaintenancePayload({
      can_manage: true,
      reference_guides: [
        makeFilterReferenceGuide(),
        makeFilterReferenceGuide({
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
          ],
        }),
      ],
      filters: [
        makeFilterMaintenanceItem({
          unit_key: "slave_4",
          name: "Bathroom",
          profile_label: "M-WRG-S (-F)",
          series: "m_wrg_s",
          filter_change_due: true,
          days_until_filter_change: 0,
          navigation_path: "room-slave-4",
        }),
        makeFilterMaintenanceItem({
          unit_key: "slave_2",
          name: "Living",
          days_until_filter_change: 18,
          operating_hours: 1200,
          fan_motor_hours: 1100,
          operating_hours_entity_id: "sensor.h1",
          check_acknowledged: true,
          check_recommended: false,
          last_changed_at: "2026-06-15T10:00:00+00:00",
          last_change_entity_id: "sensor.living_last_change",
        }),
        makeFilterMaintenanceItem({
          unit_key: "slave_3",
          name: "Bedroom",
          profile_label: "M-WRG-II (-F)",
          series: "m_wrg_ii",
          days_until_filter_change: 140,
          check_recommended: true,
          check_acknowledged: false,
          heating_season_hint: true,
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
          navigation_path: "room-slave-3",
        }),
      ],
    });
    const contrastHealthPayload = makeSystemHealthPayload({
      gateway: makeSystemHealthGateway({
        available_unit_count: 1,
        reported_device_count: 3,
        request_success_rate: 92,
        uptime_days: 5,
        last_job_error: "Timeout on slave 3",
        entities: {},
      }),
      units: [
        makeSystemHealthUnit({
          key: "slave_2",
          name: "Living",
          data_health_stale: true,
          read_groups: [],
          recent_writes: [],
          entities: {},
        }),
        makeSystemHealthUnit({
          key: "slave_3",
          name: "Bedroom",
          slave: 3,
          data_health_stale: false,
          read_groups: [],
          recent_writes: [],
          entities: {},
        }),
        makeSystemHealthUnit({
          key: "slave_4",
          name: "Bathroom",
          slave: 4,
          available: false,
          connectivity: false,
          read_groups: [],
          recent_writes: [],
          entities: {},
        }),
      ],
      cumulative: makeSystemHealthCumulative(),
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
            name: "Living",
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
            ],
          }),
          makeSystemHealthSelfTestUnit({
            room_key: "slave_4",
            name: "Bathroom",
            slave: 4,
            verdict: "fail",
            restored: false,
            restore_error: "ModbusTimeoutError",
            steps: [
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
                supply_measured: 30,
                extract_measured: 78,
                verdict: "fail",
                detail: "tolerance_exceeded",
              }),
            ],
          }),
          makeSystemHealthSelfTestUnit({
            room_key: "slave_3",
            name: "Bedroom",
            slave: 3,
            verdict: "skipped",
            restored: true,
            skip_reason: "frost_protection_active",
            steps: [],
          }),
        ],
      }),
    });
    const contrastRunningHealthPayload = makeSystemHealthPayload({
      gateway: contrastHealthPayload.gateway,
      units: contrastHealthPayload.units,
      cumulative: makeSystemHealthCumulative(),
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
    const contrastChartMeta = makeBrowserChartMeta({
      language: "en",
      name: "Living",
      humidity_starting_point: 55,
      co2_starting_point: 900,
      entities: { extract_air_temperature: "sensor.living_t" },
      live: { extract_air_temperature: 21.8 },
      available_units: [],
    });
    const contrastChartHistory = {
      "sensor.living_t": [
        { s: "21.4", lu: (TEST_NOW_MS - 3_600_000) / 1000 },
        { s: "21.8", lu: TEST_NOW_MS / 1000 },
      ],
    };

    for (const dark of [false, true] as const) {
      const mode = dark ? "Dark" : "Light";

      // 1. Cross-vent card: primary CTA, switch ON & OFF track/thumb/label, tinted suggestion detail text
      await withMountedCard<MeltemCrossVentilationCard>(
        {
          tag: "mv-browser-cross-vent-card",
          width: 1280,
          hostWidth: 1080,
          dark,
          config: { show_header: true },
          hass: makeBrowserHass(contrastCrossVentPayload, "en"),
          waitForSelector: ".mv-cross-banner",
        },
        async (cv) => {
          const root = requireShadowRoot(cv.card, `${mode} cross_vent`);
          const primaryBtn = queryRequired<HTMLButtonElement>(
            root,
            ".mv-btn-primary",
            `${mode} cross_vent`,
          );
          expect(primaryBtn.disabled, `${mode} .mv-btn-primary must be enabled`).toBe(false);
          assertTextContrast(primaryBtn, cv.cardBg, `${mode} .mv-btn-primary text`, cv.haCard);
          assertBoxContrastAgainstBackdrop(
            primaryBtn,
            cv.cardBg,
            `${mode} .mv-btn-primary vs card`,
            cv.haCard,
          );

          const swWrap = queryRequired<HTMLElement>(
            root,
            ".mv-cv-balance-wrap.is-active",
            `${mode} cross_vent switch ON`,
          );
          const swBtn = queryRequired<HTMLButtonElement>(
            swWrap,
            ".mv-cv-balance-btn.is-active",
            `${mode} cross_vent switch ON btn`,
          );
          const swTrack = queryRequired(swBtn, ".mv-cv-switch-track", `${mode} switch track`);
          const swThumb = queryRequired(swBtn, ".mv-cv-switch-thumb", `${mode} switch thumb`);
          const assertSwitchContrast = (stateLabel: string): void => {
            assertTextContrast(swBtn, cv.cardBg, `${mode} switch ${stateLabel} label`, cv.haCard);
            assertBoxContrastAgainstBackdrop(
              swTrack,
              cv.cardBg,
              `${mode} switch ${stateLabel} track vs btn`,
              cv.haCard,
            );
            assertBoxContrastAgainstBackdrop(
              swThumb,
              cv.cardBg,
              `${mode} switch ${stateLabel} thumb vs track`,
              cv.haCard,
            );
          };

          const onTrackRgb = renderedBackground(swTrack, cv.cardBg, cv.haCard);
          assertSwitchContrast("ON");

          // WCAG 1.4.11 applies to both active and inactive switch states
          swBtn.click();
          await cv.card.updateComplete;
          flushCssTransitions(swBtn);
          expect(swBtn.classList.contains("is-active"), `${mode} switch toggled OFF`).toBe(false);
          expect(swBtn.getAttribute("aria-checked"), `${mode} switch aria-checked OFF`).toBe(
            "false",
          );
          expect(
            renderedBackground(swTrack, cv.cardBg, cv.haCard),
            `${mode} switch track color must settle to OFF state`,
          ).not.toEqual(onTrackRgb);
          assertSwitchContrast("OFF");

          // Tinted suggestion button & detail text must always render and meet AA contrast
          const sugBtn = queryRequired(
            root,
            ".mv-cv-suggestion-btn",
            `${mode} cross_vent suggestion`,
          );
          const sugDetail = queryRequired(
            sugBtn,
            ".mv-cv-suggestion-detail",
            `${mode} cross_vent suggestion detail`,
          );
          assertTextContrast(sugDetail, cv.cardBg, `${mode} .mv-cv-suggestion-detail`, cv.haCard);

          // Cross-vent architectural preview stage & aligned room chips meet WCAG AA contrast and >= 12px floor
          for (const sel of [
            ".mv-cv-stage-label.is-supply",
            ".mv-cv-stage-label.is-extract",
            ".mv-cv-stage-side.is-supply .mv-cv-stage-val",
            ".mv-cv-stage-side.is-extract .mv-cv-stage-val",
            ".mv-cv-stage-house .mv-hf-val",
            ".mv-cv-stage-house .mv-hf-dir",
            ".mv-cv-flow-pill.is-supply",
            ".mv-cv-flow-pill.is-extract",
          ]) {
            assertTextContrast(
              queryRequired(root, sel, `${mode} cross_vent preview`),
              cv.cardBg,
              `${mode} cross_vent ${sel}`,
              cv.haCard,
            );
          }

          // Favorite save-bar text input & ::placeholder contrast in Light & Dark themes
          queryRequired<HTMLButtonElement>(
            root,
            ".mv-cv-save-trigger",
            `${mode} cross_vent save trigger`,
          ).click();
          await cv.card.updateComplete;
          const saveInput = queryRequired<HTMLInputElement>(
            root,
            ".mv-cv-save-input",
            `${mode} cross_vent save input`,
          );
          saveInput.value = "";
          saveInput.dispatchEvent(new Event("input"));
          await cv.card.updateComplete;
          assertTextContrast(saveInput, cv.cardBg, `${mode} .mv-cv-save-input text`, cv.haCard);
          assertPlaceholderContrast(
            saveInput,
            cv.cardBg,
            `${mode} .mv-cv-save-input::placeholder`,
            cv.haCard,
          );
        },
      );

      // 1a-ii. Unit settings number input text & ::placeholder contrast in Light & Dark themes
      await withMountedCard<MeltemUnitSettingsCard>(
        {
          tag: "mv-browser-unit-settings-card",
          width: 1280,
          hostWidth: 520,
          dark,
          config: { unit: "slave_2", show_header: true, default_expand_curves: true },
          hass: makeBrowserHass(
            makeBrowserUnitSettingsPayload({
              language: "en",
              humidity_settings: [
                makeSettingField({
                  key: "humidity_starting_point",
                  entity_id: "number.living_h_start",
                  value: null,
                  min_value: 40,
                  max_value: 80,
                  step: 1,
                }),
                makeSettingField({
                  key: "humidity_min_level",
                  entity_id: "number.living_h_min",
                  value: 20,
                }),
              ],
            }),
            "en",
          ),
          waitForSelector: "input.us-num-input",
        },
        (us) => {
          const root = requireShadowRoot(us.card, `${mode} unit_settings`);
          for (const anim of root.getAnimations()) {
            anim.finish();
          }
          const numInput = queryRequired<HTMLInputElement>(
            root,
            "input.us-num-input",
            `${mode} unit_settings input`,
          );
          expect(numInput.disabled, `${mode} .us-num-input must be enabled`).toBe(false);
          assertTextContrast(numInput, us.cardBg, `${mode} .us-num-input text`, us.haCard);
          assertPlaceholderContrast(
            numInput,
            us.cardBg,
            `${mode} .us-num-input::placeholder`,
            us.haCard,
          );
        },
      );

      // 1b. Overview whole-house architectural house strip readouts meet WCAG AA contrast & >= 12px floor
      await withMountedCard<MeltemHouseControlCard>(
        {
          tag: "mv-browser-house-card",
          width: 1280,
          hostWidth: 960,
          dark,
          config: { show_header: true },
          hass: makeBrowserHass(makeBrowserHousePayload({ language: "en" }), "en"),
          waitForSelector: ".mv-hf-overlay",
        },
        (house) => {
          const root = requireShadowRoot(house.card, `${mode} house`);
          for (const sel of [
            ".mv-flow-head.is-supply",
            ".mv-flow-head.is-extract",
            ".mv-flow-cell.is-supply .mv-flow-num",
            ".mv-flow-cell.is-extract .mv-flow-num",
            ".mv-flow-cell.is-supply .mv-flow-meta",
            ".mv-flow-cell.is-extract .mv-flow-meta",
            ".mv-hf-overlay .mv-hf-val",
            ".mv-hf-overlay .mv-hf-dir",
          ]) {
            assertTextContrast(
              queryRequired(root, sel, `${mode} house strip`),
              house.cardBg,
              `${mode} house ${sel}`,
              house.haCard,
            );
          }
        },
      );

      // 1b-ii. House card expanded DIN 1946-6 ventilation concept section contrast in Light & Dark
      const baseHouseUnits = makeBrowserHousePayload().units;
      await withMountedCard<MeltemHouseControlCard>(
        {
          tag: "mv-browser-house-card",
          width: 1280,
          hostWidth: 960,
          dark,
          config: { show_header: true, room_navigation_enabled: true },
          hass: makeBrowserHass(
            makeBrowserHousePayload({
              language: "en",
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
                navigation_path: idx === 2 ? "" : u.navigation_path,
                air_change_rate_entity_id: idx === 2 ? null : `sensor.${u.key}_ach`,
              })),
            }),
            "en",
          ),
          waitForSelector: "details.hc-din-disclosure",
        },
        async (houseDin) => {
          const root = requireShadowRoot(houseDin.card, `${mode} house DIN`);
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
          summary.click();
          await houseDin.card.updateComplete;
          flushCssTransitions(details);
          for (const anim of details.getAnimations({ subtree: true })) {
            anim.finish();
          }

          for (const sel of [
            ".hc-din-title",
            ".hc-din-level-badge.is-info",
            ".hc-din-summary-cov",
            ".hc-din-body .mv-alert-row.sev-warning .mv-alert-row-title",
            ".hc-din-current-flow",
            ".hc-din-details-btn",
            '.hc-din-stage[data-stage="fl"] .hc-din-stage-code',
            '.hc-din-stage[data-stage="fl"] .hc-din-stage-val',
            '.hc-din-stage[data-stage="fl"] .hc-din-stage-name',
            ".hc-din-stage.is-current.tone-info .hc-din-stage-code",
            ".hc-din-stage.is-current.tone-info .hc-din-stage-val",
            ".hc-din-stage.is-current.tone-info .hc-din-stage-name",
            ".hc-din-ach-heading",
            ".hc-din-house-ach-text",
            "button.hc-din-ach-chip",
            ".hc-din-ach-chip.is-static",
            ".hc-din-source",
            ".hc-din-area-note",
            ".hc-din-disclaimer",
          ]) {
            assertTextContrast(
              queryRequired(details, sel, `${mode} house DIN`),
              houseDin.cardBg,
              `${mode} house DIN ${sel}`,
              houseDin.haCard,
            );
          }

          // Segmented DIN progress bar fill meets non-text contrast >= 3.0:1 against its recessed segment track
          const segFill = queryRequired(
            details,
            '.hc-din-seg[data-stage="fl"] .hc-din-seg-fill.tone-info',
            `${mode} house DIN seg fill`,
          );
          assertBoxContrastAgainstBackdrop(
            segFill,
            houseDin.cardBg,
            `${mode} house DIN .hc-din-seg-fill.tone-info`,
            houseDin.haCard,
          );

          // Non-text icons inside summary, under-ventilation warning, details button, active level check, and area note meet >= 3.0:1
          for (const [iconSel, containerSel] of [
            [".hc-din-title-icon", ".hc-din-summary"],
            [".hc-din-level-badge ha-icon", ".hc-din-level-badge"],
            [
              ".hc-din-body .mv-alert-row.sev-warning .mv-alert-row-icon",
              ".hc-din-body .mv-alert-row.sev-warning",
            ],
            [".hc-din-details-btn ha-icon", ".hc-din-details-btn"],
            [".hc-din-stage.is-current .hc-din-stage-check", ".hc-din-stage.is-current"],
            ["button.hc-din-ach-chip ha-icon", "button.hc-din-ach-chip"],
            [".hc-din-ach-chip.is-static ha-icon", ".hc-din-ach-chip.is-static"],
            [".hc-din-area-note ha-icon", ".hc-din-body"],
          ] as const) {
            const iconEl = queryRequired(details, iconSel, `${mode} house DIN icon`);
            const bgEl = queryRequired(details, containerSel, `${mode} house DIN bg`);
            expect(
              contrastRatio(
                renderedForeground(iconEl, houseDin.cardBg, houseDin.haCard),
                renderedBackground(bgEl, houseDin.cardBg, houseDin.haCard),
              ),
              `${mode} house DIN ${iconSel}`,
            ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
          }
        },
      );

      // Verify semantic level tones (ok for nominal, warn for below_moisture_protection, neutral for moisture_protection) in Light & Dark
      for (const levelReached of [
        "nominal",
        "below_moisture_protection",
        "moisture_protection",
      ] as const) {
        await withMountedCard<MeltemHouseControlCard>(
          {
            tag: "mv-browser-house-card",
            width: 1280,
            hostWidth: 960,
            dark,
            config: { show_header: true },
            hass: makeBrowserHass(
              makeBrowserHousePayload({
                language: "en",
                ventilation_concept: makeVentilationConcept({
                  level_reached: levelReached,
                  current_airflow_m3h:
                    levelReached === "nominal"
                      ? 125
                      : levelReached === "moisture_protection"
                        ? 45
                        : 24,
                  nominal_coverage_pct:
                    levelReached === "nominal"
                      ? 104
                      : levelReached === "moisture_protection"
                        ? 37.4
                        : 20,
                  moisture_protection_coverage_pct:
                    levelReached === "nominal"
                      ? 346
                      : levelReached === "moisture_protection"
                        ? 125
                        : 66.5,
                  covers_moisture_protection: levelReached !== "below_moisture_protection",
                  covers_nominal: levelReached === "nominal",
                  below_moisture_protection_hours:
                    levelReached === "below_moisture_protection" ? 18 : null,
                  under_ventilation_hint: levelReached === "below_moisture_protection",
                }),
              }),
              "en",
            ),
            waitForSelector: "details.hc-din-disclosure",
          },
          async (houseTone) => {
            const root = requireShadowRoot(houseTone.card, `${mode} house DIN (${levelReached})`);
            const details = queryRequired<HTMLDetailsElement>(
              root,
              "details.hc-din-disclosure",
              `${mode} house DIN (${levelReached})`,
            );
            queryRequired<HTMLElement>(
              details,
              "summary.hc-din-summary",
              `${mode} house DIN (${levelReached})`,
            ).click();
            await houseTone.card.updateComplete;
            flushCssTransitions(details);
            for (const anim of details.getAnimations({ subtree: true })) {
              anim.finish();
            }
            const badge = queryRequired(
              details,
              ".hc-din-level-badge",
              `${mode} house DIN (${levelReached}) badge`,
            );
            assertTextContrast(
              badge,
              houseTone.cardBg,
              `${mode} house DIN (${levelReached}) .hc-din-level-badge`,
              houseTone.haCard,
            );
            const badgeIcon = queryRequired(
              badge,
              "ha-icon",
              `${mode} house DIN (${levelReached}) badge icon`,
            );
            expect(
              contrastRatio(
                renderedForeground(badgeIcon, houseTone.cardBg, houseTone.haCard),
                renderedBackground(badge, houseTone.cardBg, houseTone.haCard),
              ),
              `${mode} house DIN (${levelReached}) .hc-din-level-badge icon`,
            ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);

            if (levelReached === "nominal") {
              for (const sel of [
                ".hc-din-stage.is-current.tone-ok .hc-din-stage-code",
                ".hc-din-stage.is-current.tone-ok .hc-din-stage-val",
                ".hc-din-stage.is-current.tone-ok .hc-din-stage-name",
              ]) {
                assertTextContrast(
                  queryRequired(details, sel, `${mode} house DIN nominal`),
                  houseTone.cardBg,
                  `${mode} house DIN ${sel}`,
                  houseTone.haCard,
                );
              }
              assertBoxContrastAgainstBackdrop(
                queryRequired(
                  details,
                  '.hc-din-seg[data-stage="fl"] .hc-din-seg-fill.tone-ok',
                  `${mode} house DIN nominal seg fill`,
                ),
                houseTone.cardBg,
                `${mode} house DIN .hc-din-seg-fill.tone-ok`,
                houseTone.haCard,
              );
            } else if (levelReached === "below_moisture_protection") {
              assertBoxContrastAgainstBackdrop(
                queryRequired(
                  details,
                  '.hc-din-seg[data-stage="fl"] .hc-din-seg-fill.tone-warn',
                  `${mode} house DIN warn seg fill`,
                ),
                houseTone.cardBg,
                `${mode} house DIN .hc-din-seg-fill.tone-warn`,
                houseTone.haCard,
              );
            }
          },
        );
      }

      // 1c. Room card circular icon badge, header mode trigger, active toggles, and recessed airflow sliders
      await withMountedCard<MeltemRoomCard>(
        {
          tag: "mv-browser-room-card",
          width: 1280,
          hostWidth: 420,
          dark,
          config: { unit: "slave_2", layout: "full", show_header: true },
          hass: makeBrowserHass(
            makeBrowserRoomPayload({
              language: "en",
              write_status: null,
              alerts: [],
            }),
            "en",
          ),
          waitForSelector: ".mv-room-icon-badge",
        },
        async (room) => {
          const root = requireShadowRoot(room.card, `${mode} room`);
          const iconBadge = queryRequired(root, ".mv-room-icon-badge.is-fan", `${mode} room`);
          const rotorIcon = queryRequired(iconBadge, ".mv-fan-rotor", `${mode} room`);
          const badgeBg = renderedBackground(iconBadge, room.cardBg, room.haCard);
          const rotorFg = renderedForeground(rotorIcon, room.cardBg, room.haCard);
          expect(
            contrastRatio(rotorFg, badgeBg),
            `${mode} room .mv-room-icon-badge.is-fan icon vs badge`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);

          const modeTrigger = queryRequired(root, ".mv-mode-trigger", `${mode} room`);
          assertTextContrast(
            modeTrigger,
            room.cardBg,
            `${mode} room .mv-mode-trigger`,
            room.haCard,
          );
          const modeIcon = queryRequired(modeTrigger, "ha-icon", `${mode} room`);
          expect(
            contrastRatio(
              renderedForeground(modeIcon, room.cardBg, room.haCard),
              renderedBackground(modeTrigger, room.cardBg, room.haCard),
            ),
            `${mode} room .mv-mode-trigger icon`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);

          const powerBtn = queryRequired(root, ".mv-power-btn.is-on", `${mode} room`);
          const powerIcon = queryRequired(powerBtn, "ha-icon", `${mode} room`);
          expect(
            contrastRatio(
              renderedForeground(powerIcon, room.cardBg, room.haCard),
              renderedBackground(powerBtn, room.cardBg, room.haCard),
            ),
            `${mode} room .mv-power-btn.is-on icon`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);

          const bracketNode = queryRequired(
            root,
            ".mv-coupling-bracket.is-linked .mv-coupling-bracket-node",
            `${mode} room coupling bracket`,
          );
          const bracketIcon = queryRequired(
            bracketNode,
            "ha-icon",
            `${mode} room coupling bracket icon`,
          );
          expect(
            contrastRatio(
              renderedForeground(bracketIcon, room.cardBg, room.haCard),
              renderedBackground(bracketNode, room.cardBg, room.haCard),
            ),
            `${mode} room .mv-coupling-bracket.is-linked icon`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);

          const sliders = Array.from(
            root.querySelectorAll<MeltemAirflowSlider>("mv-airflow-slider"),
          );
          expect(sliders.length, `${mode} room sliders`).toBe(2);
          for (const [idx, slider] of sliders.entries()) {
            await slider.updateComplete;
            const sliderRoot = requireShadowRoot(slider, `${mode} room slider #${idx}`);
            const fill = queryRequired(sliderRoot, ".mv-fill", `${mode} room slider #${idx}`);
            const handle = queryRequired(sliderRoot, ".mv-handle", `${mode} room slider #${idx}`);
            assertBoxContrastAgainstBackdrop(
              fill,
              room.cardBg,
              `${mode} room slider #${idx} fill vs recessed track`,
              room.haCard,
            );
            const fillRgb = renderedBackground(fill, room.cardBg, room.haCard);
            const handleRgb = renderedBackground(handle, room.cardBg, room.haCard);
            expect(
              contrastRatio(handleRgb, fillRgb),
              `${mode} room slider #${idx} handle pill vs fill`,
            ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
          }
        },
      );

      // 1c-ii. Room card inline dew point, humidity tinting, mold-risk (elevated, high, stopped-fan dashed warning) & labeled ACH chips in Light & Dark
      const baseRoomEntities = makeBrowserRoomPayload().entities;
      const roomAqEntities = {
        ...baseRoomEntities,
        humidity_extract_air: "sensor.living_rh",
        dew_point_extract_air: "sensor.living_dew_point",
        mold_risk: "sensor.living_mold_risk",
        air_change_rate: "sensor.living_ach",
      };
      for (const variant of [
        {
          label: "elevated",
          layout: "full" as const,
          chipSel: ".mv-mold-risk-wrap.mv-chip.is-warn.mv-mold-risk-chip",
          humidityToneSel: "button.mv-metric-item.is-warn",
          expectAch: true,
          expectDewPointSub: true,
          expectStoppedDashed: false,
          overrides: {
            humidity_extract_air: 66,
            dew_point_extract_air: 14.8,
            mold_risk: "elevated" as const,
            mold_risk_basis: "extract_air" as const,
            mold_risk_extract_air_moving: true,
            room_volume_m3: 48,
            air_change_rate: 0.62,
          },
        },
        {
          label: "high",
          layout: "full" as const,
          chipSel: ".mv-mold-risk-wrap.mv-chip.is-error.mv-mold-risk-chip",
          humidityToneSel: "button.mv-metric-item.is-error",
          expectAch: true,
          expectDewPointSub: true,
          expectStoppedDashed: false,
          overrides: {
            humidity_extract_air: 72,
            dew_point_extract_air: 16.2,
            mold_risk: "high" as const,
            mold_risk_basis: "surface_temperature" as const,
            mold_risk_surface_rh: 84,
            mold_risk_dew_point_margin_k: 1.4,
            mold_risk_extract_air_moving: true,
            room_volume_m3: 48,
            air_change_rate: 0.45,
          },
        },
        {
          label: "stopped-full",
          layout: "full" as const,
          chipSel: ".mv-mold-risk-wrap.mv-chip.is-warn.mv-mold-risk-chip.is-stopped",
          humidityToneSel: "button.mv-metric-item.is-warn",
          expectAch: false,
          expectDewPointSub: true,
          expectStoppedDashed: true,
          overrides: {
            operation_mode: "off",
            supply_level: 0,
            extract_level: 0,
            supply_measured: 0,
            extract_measured: 0,
            humidity_extract_air: 74,
            dew_point_extract_air: 16.5,
            mold_risk: "high" as const,
            mold_risk_basis: "extract_air" as const,
            mold_risk_extract_air_moving: false,
            room_volume_m3: 48,
            air_change_rate: 0,
          },
        },
        {
          label: "stopped-compact",
          layout: "compact" as const,
          chipSel: ".mv-mold-risk-wrap.mv-chip.is-warn.mv-mold-risk-chip.is-stopped",
          humidityToneSel: "button.mv-metric-item.is-warn",
          expectAch: false,
          expectDewPointSub: false,
          expectStoppedDashed: true,
          overrides: {
            operation_mode: "off",
            supply_level: 0,
            extract_level: 0,
            supply_measured: 0,
            extract_measured: 0,
            humidity_extract_air: 74,
            dew_point_extract_air: 16.5,
            mold_risk: "elevated" as const,
            mold_risk_basis: "extract_air" as const,
            mold_risk_extract_air_moving: false,
            room_volume_m3: 48,
            air_change_rate: 0,
          },
        },
      ] as const) {
        await withMountedCard<MeltemRoomCard>(
          {
            tag: "mv-browser-room-card",
            width: 1280,
            hostWidth: 420,
            dark,
            config: {
              unit: "slave_2",
              layout: variant.layout,
              show_header: true,
              show_kpis: true,
            },
            hass: makeBrowserHass(
              makeBrowserRoomPayload({
                language: "en",
                write_status: null,
                alerts: [],
                entities: roomAqEntities,
                ...variant.overrides,
              }),
              "en",
            ),
            waitForSelector: variant.chipSel,
          },
          async (roomAq) => {
            const root = requireShadowRoot(roomAq.card, `${mode} room ${variant.label}`);
            const moldChip = queryRequired(
              root,
              variant.chipSel,
              `${mode} room ${variant.label} mold chip`,
            );
            const moldVal = queryRequired(
              moldChip,
              ".mv-kpi-chip-val",
              `${mode} room ${variant.label} mold text`,
            );
            assertTextContrast(
              moldVal,
              roomAq.cardBg,
              `${mode} room ${variant.label} mold chip text`,
              roomAq.haCard,
            );
            const moldIcon = queryRequired(
              moldChip,
              "ha-icon",
              `${mode} room ${variant.label} mold icon`,
            );
            expect(
              contrastRatio(
                renderedForeground(moldIcon, roomAq.cardBg, roomAq.haCard),
                renderedBackground(moldChip, roomAq.cardBg, roomAq.haCard),
              ),
              `${mode} room ${variant.label} mold chip icon`,
            ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);

            if (variant.expectStoppedDashed) {
              const moldStyle = getComputedStyle(moldChip);
              expect(moldStyle.borderTopStyle, `${mode} stopped mold dashed border`).toBe("dashed");
              const moldBorderRgb = renderedBorderColor(
                moldChip,
                moldStyle.borderTopColor,
                roomAq.cardBg,
                roomAq.haCard,
              );
              expect(
                contrastRatio(
                  moldBorderRgb,
                  renderedBackdrop(moldChip, roomAq.cardBg, roomAq.haCard),
                ),
                `${mode} room ${variant.label} stopped mold dashed border`,
              ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
            }

            // Tinted humidity KPI + inline touch-visible dew point (.mv-kpi-chip-sub in full layout)
            const humBtn = queryRequired(
              root,
              variant.humidityToneSel,
              `${mode} room ${variant.label} tinted humidity KPI`,
            );
            assertTextContrast(
              queryRequired(humBtn, ".mv-kpi-chip-val", `${mode} room ${variant.label} hum val`),
              roomAq.cardBg,
              `${mode} room ${variant.label} humidity value`,
              roomAq.haCard,
            );
            if (variant.expectDewPointSub) {
              const dewSub = queryRequired(
                humBtn,
                ".mv-kpi-chip-sub",
                `${mode} room ${variant.label} inline dew point`,
              );
              assertTextContrast(
                dewSub,
                roomAq.cardBg,
                `${mode} room ${variant.label} inline dew point`,
                roomAq.haCard,
              );
            }

            // Positive ACH renders inline in .mv-metrics-grid without a separate (?) tooltip, and is suppressed when stopped
            const achBtns = Array.from(
              root.querySelectorAll<HTMLButtonElement>(".mv-metrics-grid button.mv-metric-item"),
            ).filter((btn) => btn.textContent?.includes("h⁻¹"));
            if (variant.expectAch) {
              expect(achBtns, `${mode} room ${variant.label} ACH metric`).toHaveLength(1);
              const achChip = achBtns[0];
              assertTextContrast(
                queryRequired(achChip, ".mv-kpi-chip-label", `${mode} room ACH label`),
                roomAq.cardBg,
                `${mode} room ${variant.label} ACH label`,
                roomAq.haCard,
              );
              assertTextContrast(
                queryRequired(achChip, ".mv-kpi-chip-val", `${mode} room ACH val`),
                roomAq.cardBg,
                `${mode} room ${variant.label} ACH value`,
                roomAq.haCard,
              );
              const achIcon = queryRequired(achChip, "ha-icon", `${mode} room ACH icon`);
              expect(
                contrastRatio(
                  renderedForeground(achIcon, roomAq.cardBg, roomAq.haCard),
                  renderedBackground(achChip, roomAq.cardBg, roomAq.haCard),
                ),
                `${mode} room ${variant.label} ACH icon`,
              ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
            } else {
              expect(
                achBtns,
                `${mode} room ${variant.label} ACH suppressed when stopped`,
              ).toHaveLength(0);
            }

            if (!dark && variant.label === "elevated") {
              await assertCardTooltipClearance("room-mold-ach", roomAq.card, 2);
            }
          },
        );
      }

      // Tile layout humidity tinting contrast for elevated & high mold risk in Light & Dark
      for (const tileRisk of ["elevated", "high"] as const) {
        await withMountedCard<MeltemRoomCard>(
          {
            tag: "mv-browser-room-card",
            width: 412,
            hostWidth: 396,
            dark,
            config: {
              unit: "slave_2",
              layout: "tile",
              kpi_mode: "overview",
              show_header: true,
            },
            hass: makeBrowserHass(
              makeBrowserRoomPayload({
                language: "en",
                write_status: null,
                alerts: [],
                humidity_extract_air: tileRisk === "high" ? 73 : 66,
                mold_risk: tileRisk,
                mold_risk_extract_air_moving: true,
                entities: roomAqEntities,
              }),
              "en",
            ),
            waitForSelector: `.mv-tile-kpi-item.${tileRisk === "high" ? "is-error" : "is-warn"}`,
          },
          (roomTile) => {
            const root = requireShadowRoot(roomTile.card, `${mode} room tile ${tileRisk}`);
            const humTile = queryRequired(
              root,
              `.mv-tile-kpi-item.${tileRisk === "high" ? "is-error" : "is-warn"}`,
              `${mode} room tile ${tileRisk} humidity`,
            );
            assertTextContrast(
              queryRequired(humTile, ".mv-kpi-chip-val", `${mode} room tile hum val`),
              roomTile.cardBg,
              `${mode} room tile ${tileRisk} humidity value`,
              roomTile.haCard,
            );
            const humIcon = queryRequired(humTile, "ha-icon", `${mode} room tile hum icon`);
            expect(
              contrastRatio(
                renderedForeground(humIcon, roomTile.cardBg, roomTile.haCard),
                renderedBackground(humTile, roomTile.cardBg, roomTile.haCard),
              ),
              `${mode} room tile ${tileRisk} humidity icon`,
            ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
          },
        );
      }

      // 2. Filter maintenance bars, single-line header, meta row, inline history, half-year check strip, heating-season tip, and tabbed Meltem reference guide
      await withMountedCard<MeltemFilterMaintenanceCard>(
        {
          tag: "mv-browser-filter-maintenance-card",
          width: 1280,
          height: 1800,
          hostWidth: 520,
          dark,
          config: { show_header: true },
          hass: makeBrowserHass(contrastFilterPayload, "en"),
          waitForSelector: ".fm-check-strip",
        },
        async (fm) => {
          const root = requireShadowRoot(fm.card, `${mode} filter_maintenance`);
          for (const urgency of ["due", "soon", "ok"] as const) {
            const fill = queryRequired(
              root,
              `.fm-bar-fill.${urgency}`,
              `${mode} filter_maintenance`,
            );
            assertBoxContrastAgainstBackdrop(
              fill,
              fm.cardBg,
              `${mode} .fm-bar-fill.${urgency}`,
              fm.haCard,
            );
          }
          for (const selector of [
            ".fm-filter-name-btn",
            ".fm-status-primary",
            ".fm-status-secondary",
            ".fm-profile-tag",
            ".fm-meta-link",
            ".fm-checked-pill",
            ".fm-history-toggle",
            ".fm-check-strip-label",
            ".fm-ack-btn",
            ".fm-season-tip",
            ".fm-guide-summary",
          ] as const) {
            const el = queryRequired(root, selector, `${mode} filter_maintenance`);
            assertTextContrast(el, fm.cardBg, `${mode} ${selector}`, fm.haCard);
          }

          // Icons inside check strip, ack button, checked pill, season tip, and guide summary >= 3.0:1
          for (const [containerSel, iconSel] of [
            [".fm-check-strip", ".fm-check-strip-icon"],
            [".fm-ack-btn", "ha-icon"],
            [".fm-checked-pill", "ha-icon"],
            [".fm-season-tip", "ha-icon"],
            [".fm-guide-summary", ".fm-guide-icon"],
          ] as const) {
            const container = queryRequired(root, containerSel, `${mode} filter_maintenance`);
            const icon = queryRequired(container, iconSel, `${mode} filter_maintenance`);
            expect(
              contrastRatio(
                renderedForeground(icon, fm.cardBg, fm.haCard),
                renderedBackground(container, fm.cardBg, fm.haCard),
              ),
              `${mode} ${containerSel} ${iconSel}`,
            ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
          }

          // Expand inline history panel (shown only when history.length >= 2) and verify contrast
          const historyToggle = queryRequired<HTMLButtonElement>(
            root,
            "button.fm-history-toggle",
            `${mode} filter_maintenance history toggle`,
          );
          historyToggle.click();
          await fm.card.updateComplete;
          const historyPanel = queryRequired(
            root,
            ".fm-history-panel",
            `${mode} filter_maintenance history panel`,
          );
          assertTextContrast(
            historyToggle,
            fm.cardBg,
            `${mode} .fm-history-toggle[aria-expanded="true"]`,
            fm.haCard,
          );
          for (const selector of [
            ".fm-history-heading",
            ".fm-history-date",
            ".fm-history-jump",
          ] as const) {
            const el = queryRequired(historyPanel, selector, `${mode} filter_maintenance history`);
            assertTextContrast(el, fm.cardBg, `${mode} ${selector}`, fm.haCard);
          }

          // Expand Meltem reference guide footer and verify series tabs, shop links, filter items, and end-disc badges/swatches
          const guideDetails = queryRequired<HTMLDetailsElement>(
            root,
            "details.fm-guide-disclosure",
            `${mode} filter_maintenance`,
          );
          queryRequired<HTMLElement>(
            guideDetails,
            "summary.fm-guide-summary",
            `${mode} filter_maintenance`,
          ).click();
          await fm.card.updateComplete;

          for (const selector of [
            '.fm-guide-tab[aria-selected="true"]',
            '.fm-guide-tab[aria-selected="false"]',
            "a.fm-shop-link",
            ".fm-guide-kit-text",
            ".fm-guide-shop-hint",
            "a.fm-article-link",
            ".fm-ref-filter-type",
            ".fm-ref-pos",
            ".fm-ref-filter-detail",
            ".fm-ref-badge.is-standard",
            ".fm-ref-badge:not(.is-standard)",
            ".fm-disc-badge",
            ".fm-guide-subheading",
            ".fm-guide-bullets li",
          ] as const) {
            const el = queryRequired(guideDetails, selector, `${mode} filter_maintenance guide`);
            assertTextContrast(el, fm.cardBg, `${mode} guide ${selector}`, fm.haCard);
          }

          // Shop & article external-link icons >= 3.0:1
          for (const [linkSel, iconSel] of [
            ["a.fm-shop-link", ".fm-shop-link-icon"],
            ["a.fm-article-link", ".fm-article-link-icon"],
          ] as const) {
            const link = queryRequired(guideDetails, linkSel, `${mode} guide link`);
            const icon = queryRequired(link, iconSel, `${mode} guide link icon`);
            expect(
              contrastRatio(
                renderedForeground(icon, fm.cardBg, fm.haCard),
                renderedBackground(link, fm.cardBg, fm.haCard),
              ),
              `${mode} guide ${linkSel} ${iconSel}`,
            ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
          }

          // Turquoise & yellow end-disc swatches have visible >= 3.0:1 border definition alongside text label
          for (const discSel of [".fm-disc-dot.is-turquoise", ".fm-disc-dot.is-yellow"] as const) {
            const dot = queryRequired(guideDetails, discSel, `${mode} filter_maintenance guide`);
            const dotBorder = renderedBorderColor(
              dot,
              getComputedStyle(dot).borderTopColor,
              fm.cardBg,
              fm.haCard,
            );
            expect(
              contrastRatio(dotBorder, renderedBackdrop(dot, fm.cardBg, fm.haCard)),
              `${mode} guide ${discSel} border`,
            ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
          }

          // Switch to second series tab (M-WRG-S) and verify tab & link contrast remain AA-compliant
          const inactiveTab = queryRequired<HTMLButtonElement>(
            guideDetails,
            '.fm-guide-tab[aria-selected="false"]',
            `${mode} guide M-WRG-S tab`,
          );
          inactiveTab.click();
          await fm.card.updateComplete;
          assertTextContrast(
            inactiveTab,
            fm.cardBg,
            `${mode} guide selected M-WRG-S tab`,
            fm.haCard,
          );
          assertTextContrast(
            queryRequired(guideDetails, "a.fm-shop-link", `${mode} guide M-WRG-S shop link`),
            fm.cardBg,
            `${mode} guide M-WRG-S shop link`,
            fm.haCard,
          );
        },
      );

      // 3. System health: warn KPI tile text/dot, unit status dots, and support footer prefix/links/icons
      await withMountedCard<MeltemSystemHealthCard>(
        {
          tag: "mv-browser-system-health-card",
          width: 1280,
          hostWidth: 900,
          dark,
          config: { show_header: true, room_navigation_enabled: true },
          hass: makeBrowserHass(contrastHealthPayload, "en"),
          waitForSelector: ".mv-kpi-tile.is-warn",
        },
        async (sh) => {
          const root = requireShadowRoot(sh.card, `${mode} system_health`);
          const warnTile = queryRequired(root, ".mv-kpi-tile.is-warn", `${mode} system_health`);
          for (const selector of [".sh-kpi-label", ".mv-kpi-val", ".sh-kpi-sub"] as const) {
            const el = queryRequired(warnTile, selector, `${mode} system_health`);
            assertTextContrast(
              el,
              sh.cardBg,
              `${mode} .mv-kpi-tile.is-warn ${selector}`,
              sh.haCard,
            );
          }
          const warnDot = queryRequired(warnTile, ".sh-kpi-dot.warn", `${mode} system_health`);
          assertBoxContrastAgainstBackdrop(
            warnDot,
            sh.cardBg,
            `${mode} .sh-kpi-dot.warn`,
            sh.haCard,
          );

          for (const dotClass of ["ok", "stale", "offline"] as const) {
            const dot = queryRequired(root, `.sh-dot.${dotClass}`, `${mode} system_health`);
            assertBoxContrastAgainstBackdrop(
              dot,
              sh.cardBg,
              `${mode} .sh-dot.${dotClass}`,
              sh.haCard,
            );
          }

          const supportPrefix = queryRequired(root, ".sh-support-prefix", `${mode} system_health`);
          assertTextContrast(supportPrefix, sh.cardBg, `${mode} .sh-support-prefix`, sh.haCard);

          // Report a problem button link text & icons meet WCAG AA contrast
          const reportLink = queryRequired<HTMLAnchorElement>(
            root,
            ".sh-links-footer a.sh-report-issue-link",
            `${mode} system_health`,
          );
          assertTextContrast(reportLink, sh.cardBg, `${mode} .sh-report-issue-link`, sh.haCard);
          const reportLinkBg = renderedBackground(reportLink, sh.cardBg, sh.haCard);
          for (const [idx, icon] of Array.from(reportLink.querySelectorAll("ha-icon")).entries()) {
            expect(
              contrastRatio(renderedForeground(icon, sh.cardBg, sh.haCard), reportLinkBg),
              `${mode} .sh-report-issue-link icon#${idx}`,
            ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
          }

          // Expanded self-test controls, select border, results table, deviation labels, verdict chips, and hints
          const selfTestToggle = queryRequired<HTMLButtonElement>(
            root,
            ".sh-selftest-toggle",
            `${mode} system_health`,
          );
          assertTextContrast(selfTestToggle, sh.cardBg, `${mode} .sh-selftest-toggle`, sh.haCard);
          selfTestToggle.click();
          await sh.card.updateComplete;
          const selfTestPanel = queryRequired(root, "#sh-selftest-panel", `${mode} system_health`);
          for (const anim of selfTestPanel.getAnimations()) {
            anim.finish();
          }

          const stSelect = queryRequired<HTMLSelectElement>(
            root,
            "select#sh-selftest-target",
            `${mode} system_health`,
          );
          assertTextContrast(stSelect, sh.cardBg, `${mode} .sh-selftest-select`, sh.haCard);
          const stSelectBorder = renderedBorderColor(
            stSelect,
            getComputedStyle(stSelect).borderTopColor,
            sh.cardBg,
            sh.haCard,
          );
          expect(
            contrastRatio(stSelectBorder, renderedBackdrop(stSelect, sh.cardBg, sh.haCard)),
            `${mode} .sh-selftest-select border`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);

          for (const selector of [
            ".sh-selftest-label",
            ".sh-selftest-start",
            ".sh-selftest-table th",
            ".sh-selftest-table td",
            ".sh-selftest-dev",
            ".sh-selftest-reason",
            ".sh-selftest-restore-err",
            ".sh-selftest-issue-hint",
            ".sh-selftest-unit-badges .mv-chip.is-ok",
            ".sh-selftest-unit-badges .mv-chip.is-error",
            ".sh-selftest-unit-badges .mv-chip.is-muted",
            ".sh-selftest-table .mv-chip.is-ok",
            ".sh-selftest-table .mv-chip.is-warn",
            ".sh-selftest-table .mv-chip.is-error",
          ] as const) {
            const el = queryRequired(root, selector, `${mode} system_health selftest`);
            assertTextContrast(el, sh.cardBg, `${mode} system_health ${selector}`, sh.haCard);
          }

          const extLink = queryRequired<HTMLAnchorElement>(
            root,
            ".sh-support-footer a.mv-ext-link",
            `${mode} system_health`,
          );
          const extIcon = queryRequired<HTMLElement>(
            extLink,
            ".mv-ext-link-icon",
            `${mode} system_health`,
          );
          assertTextContrast(extLink, sh.cardBg, `${mode} .mv-ext-link rest`, sh.haCard);
          assertVisibleBox(extIcon, getComputedStyle(extIcon), `${mode} .mv-ext-link-icon rest`);
          const restIconFg = renderedForeground(extIcon, sh.cardBg, sh.haCard);
          const restIconBg = renderedBackground(extIcon, sh.cardBg, sh.haCard);
          expect(
            contrastRatio(restIconFg, restIconBg),
            `${mode} .mv-ext-link-icon rest`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);

          const restLinkFg = renderedForeground(extLink, sh.cardBg, sh.haCard);
          await userEvent.hover(extLink);
          try {
            await expect
              .poll(() => {
                flushCssTransitions(extLink);
                return renderedForeground(extLink, sh.cardBg, sh.haCard);
              })
              .not.toEqual(restLinkFg);
            flushCssTransitions(extLink);
            flushCssTransitions(extIcon);
            assertTextContrast(extLink, sh.cardBg, `${mode} .mv-ext-link hover`, sh.haCard);
            const hoverIconFg = renderedForeground(extIcon, sh.cardBg, sh.haCard);
            const hoverIconBg = renderedBackground(extIcon, sh.cardBg, sh.haCard);
            expect(hoverIconFg, `${mode} .mv-ext-link-icon hover changes appearance`).not.toEqual(
              restIconFg,
            );
            expect(
              getComputedStyle(extIcon).opacity,
              `${mode} .mv-ext-link-icon hover opacity`,
            ).toBe("1");
            expect(
              contrastRatio(hoverIconFg, hoverIconBg),
              `${mode} .mv-ext-link-icon hover`,
            ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
          } finally {
            await userEvent.unhover(extLink);
          }
        },
      );

      // 3b. System health running self-test: live progress text and cancel button contrast
      await withMountedCard<MeltemSystemHealthCard>(
        {
          tag: "mv-browser-system-health-card",
          width: 1280,
          hostWidth: 900,
          dark,
          config: { show_header: true },
          hass: makeBrowserHass(contrastRunningHealthPayload, "en"),
          waitForSelector: ".sh-selftest-cancel",
        },
        (shRunning) => {
          const root = requireShadowRoot(shRunning.card, `${mode} system_health running`);
          const runningPanel = queryRequired(
            root,
            "#sh-selftest-panel",
            `${mode} system_health running`,
          );
          for (const anim of runningPanel.getAnimations()) {
            anim.finish();
          }
          const progressText = queryRequired(
            root,
            ".sh-selftest-progress-text",
            `${mode} system_health running`,
          );
          assertTextContrast(
            progressText,
            shRunning.cardBg,
            `${mode} .sh-selftest-progress-text`,
            shRunning.haCard,
          );
          const cancelBtn = queryRequired<HTMLButtonElement>(
            root,
            ".sh-selftest-cancel",
            `${mode} system_health running`,
          );
          assertTextContrast(
            cancelBtn,
            shRunning.cardBg,
            `${mode} .sh-selftest-cancel`,
            shRunning.haCard,
          );
          const cancelIcon = queryRequired(cancelBtn, "ha-icon", `${mode} system_health running`);
          expect(
            contrastRatio(
              renderedForeground(cancelIcon, shRunning.cardBg, shRunning.haCard),
              renderedBackground(cancelBtn, shRunning.cardBg, shRunning.haCard),
            ),
            `${mode} .sh-selftest-cancel icon`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
        },
      );

      // 4. Climate chart multi-room palette: all 8 room colors + threshold >= 3.0:1 vs real plot & subtle bg, all 8 RGBs distinct
      await withMountedCard<MeltemClimateChartCard>(
        {
          tag: "mv-browser-climate-chart-card",
          width: 1280,
          hostWidth: 760,
          dark,
          config: { scope: "room", unit: "slave_2", default_metric: "temp" },
          hass: makeBrowserHass(
            async (msg) =>
              msg.type === "meltem_ventilation/climate_history_meta"
                ? contrastChartMeta
                : contrastChartHistory,
            "en",
          ),
          waitForSelector: ".mc-plot-svg",
        },
        (cc) => {
          const root = requireShadowRoot(cc.card, `${mode} climate_chart`);
          const plotSvg = queryRequired<SVGSVGElement>(
            root,
            ".mc-plot-svg",
            `${mode} climate_chart`,
          );
          const plotBg = renderedBackground(plotSvg, cc.cardBg, cc.haCard);
          const subtleBg = compositeOver(
            resolveCssTokenRgba(root, "--mv-surface-subtle", `${mode} climate_chart`),
            cc.cardBg,
          );
          const assertChartColorContrast = (token: string): RgbColor => {
            const rgba = resolveCssTokenRgba(root, token, `${mode} climate_chart`);
            const onPlot = compositeOver(rgba, plotBg);
            expect(
              contrastRatio(onPlot, plotBg),
              `${mode} ${token} vs .mc-plot-svg`,
            ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
            expect(
              contrastRatio(compositeOver(rgba, subtleBg), subtleBg),
              `${mode} ${token} vs --mv-surface-subtle`,
            ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
            return onPlot;
          };

          const resolvedRoomKeys: string[] = [];
          for (let i = 0; i < 8; i += 1) {
            resolvedRoomKeys.push(assertChartColorContrast(`--mc-room-${i}`).join(","));
          }
          expect(
            new Set(resolvedRoomKeys).size,
            `${mode} all 8 --mc-room-* colors must resolve to distinct RGB values`,
          ).toBe(8);
          assertChartColorContrast("--mc-color-threshold");
        },
      );

      // 5. Weekly schedule card: header, master switch, weekday tabs, detail rows, and inline form contrast in Light & Dark
      await withMountedCard<MeltemScheduleCard>(
        {
          tag: "mv-browser-schedule-card",
          width: 1280,
          hostWidth: 640,
          dark,
          config: { unit: "slave_2", show_header: true, language: "en" },
          hass: makeBrowserHass(makeBrowserUnitSchedulePayload({ language: "en" }), "en"),
          waitForSelector: '[role="tablist"]',
        },
        async (sc) => {
          const root = requireShadowRoot(sc.card, `${mode} schedule`);
          for (const sel of [
            "h2.mv-card-title",
            ".sc-subtitle",
            '.sc-day-row[aria-selected="true"] .sc-day-name-cell',
            '.sc-day-row[aria-selected="false"] .sc-day-name-cell',
            ".sc-detail-heading",
            ".sc-add-btn",
            ".sc-copy-btn",
            ".sc-clear-btn",
          ] as const) {
            assertTextContrast(
              queryRequired(root, sel, `${mode} schedule`),
              sc.cardBg,
              `${mode} schedule ${sel}`,
              sc.haCard,
            );
          }

          const masterSwitch = queryRequired<HTMLButtonElement>(
            root,
            '[role="switch"]',
            `${mode} schedule switch`,
          );
          assertBoxContrastAgainstBackdrop(
            masterSwitch,
            sc.cardBg,
            `${mode} schedule master switch`,
            sc.haCard,
          );

          // Open Add form and verify form controls meet WCAG AA contrast.
          queryRequired<HTMLButtonElement>(root, ".sc-add-btn", `${mode} schedule add`).click();
          await sc.card.updateComplete;
          const formPanel = queryRequired(root, "form.sc-form-panel", `${mode} schedule form`);
          for (const anim of formPanel.getAnimations({ subtree: true })) {
            anim.finish();
          }
          const modeSelect = queryRequired<HTMLSelectElement>(
            formPanel,
            ".sc-mode-select",
            `${mode} schedule mode select`,
          );
          assertTextContrast(modeSelect, sc.cardBg, `${mode} schedule .sc-mode-select`, sc.haCard);
          const submitBtn = queryRequired<HTMLButtonElement>(
            formPanel,
            'button[type="submit"]',
            `${mode} schedule submit`,
          );
          assertTextContrast(submitBtn, sc.cardBg, `${mode} schedule submit text`, sc.haCard);
        },
      );

      // 6. Device config hub card: header, table headers, selected/unselected rows, diff chips, and Align panel contrast in Light & Dark
      await withMountedCard<MeltemDeviceConfigHubCard>(
        {
          tag: "mv-browser-device-config-hub-card",
          width: 1280,
          hostWidth: 960,
          dark,
          config: { show_header: true, room_navigation_enabled: true, language: "en" },
          hass: makeBrowserHass(makeBrowserDeviceConfigHubPayload({ language: "en" }), "en"),
          waitForSelector: "table.dc-table",
        },
        async (hub) => {
          const root = requireShadowRoot(hub.card, `${mode} device_config_hub`);
          for (const sel of [
            "h2.mv-card-title",
            "table.dc-table th",
            "tr.dc-row.is-selected button.dc-row-btn",
            "tr.dc-row:not(.is-selected) button.dc-row-btn",
            ".dc-diff-chip",
            ".dc-sync-btn",
            ".dc-align-toggle",
          ] as const) {
            assertTextContrast(
              queryRequired(root, sel, `${mode} device_config_hub`),
              hub.cardBg,
              `${mode} device_config_hub ${sel}`,
              hub.haCard,
            );
          }

          // Open Align panel and verify reference select + start CTA contrast.
          queryRequired<HTMLButtonElement>(
            root,
            ".dc-align-toggle",
            `${mode} device_config_hub align`,
          ).click();
          await hub.card.updateComplete;
          const alignPanel = queryRequired(
            root,
            ".dc-align-panel",
            `${mode} device_config_hub align panel`,
          );
          for (const anim of alignPanel.getAnimations({ subtree: true })) {
            anim.finish();
          }
          const alignStart = queryRequired<HTMLButtonElement>(
            alignPanel,
            ".dc-align-start",
            `${mode} device_config_hub align start`,
          );
          assertTextContrast(
            alignStart,
            hub.cardBg,
            `${mode} device_config_hub .dc-align-start`,
            hub.haCard,
          );
        },
      );
    }
  });

  it("resolves MV_TOKENS without HA root vars and enforces WCAG AA contrast on tokens, focus rings, icon badges, semantic chips, alert bars, and control borders", async () => {
    const wrap = document.createElement("div");
    wrap.style.cssText = "width: 360px;";
    const probe = document.createElement("mv-browser-token-probe");
    expect(probe).toBeInstanceOf(MvTokenProbe);
    if (!(probe instanceof MvTokenProbe)) return;

    wrap.appendChild(probe);
    document.body.appendChild(wrap);
    try {
      await probe.updateComplete;
      const probeRoot = requireShadowRoot(probe, "MvTokenProbe");

      // 1. Standalone fallback resolution (no HA theme variables set on :root)
      const fallbackStyle = getComputedStyle(probe);
      for (const token of MV_FALLBACK_TOKENS) {
        expect(fallbackStyle.getPropertyValue(token).trim(), `fallback ${token}`).not.toBe("");
        resolveCssTokenRgba(probeRoot, token, "fallback");
      }

      // 2. Retry button icon sizing & polymorphic button.mv-alert-row width + alignment
      const retryIcon = queryRequired(probeRoot, ".mv-retry-btn ha-icon", "MvTokenProbe");
      expect(retryIcon.getBoundingClientRect().width).toBe(15);
      expect(retryIcon.getBoundingClientRect().height).toBe(15);
      const alertBtn = queryRequired<HTMLButtonElement>(
        probeRoot,
        "button.mv-alert-row",
        "MvTokenProbe",
      );
      const alertBtnStyle = getComputedStyle(alertBtn);
      expect(alertBtnStyle.textAlign).toBe("start");
      expect(alertBtnStyle.cursor).toBe("pointer");
      expect(alertBtn.getBoundingClientRect().width).toBeGreaterThan(300);

      // 3. RTL drill chevron inside .mv-chip mirrors horizontally without vertical shift
      wrap.dir = "rtl";
      try {
        await probe.updateComplete;
        const chipChevron = queryRequired(
          probeRoot,
          '.mv-rtl-probe-chip .mv-drill-icon[icon="mdi:chevron-right"]',
          "MvTokenProbe RTL",
        );
        expect(getComputedStyle(chipChevron).transform).toBe("matrix(-1, 0, 0, 1, 0, 0)");
      } finally {
        wrap.dir = "ltr";
      }

      // 4. Light, Dark, and HA Core (#e5e5e5) WCAG 2.1 AA / SC 1.4.11 contrast for tokens, focus rings, icon badges, semantic chips, alert bars, and control borders
      const greenCard = queryRequired(probeRoot, "ha-card.tone-green", "MvTokenProbe");
      const tokenThemes = [
        { mode: "Light", apply: () => applyHaTheme(false) },
        { mode: "Dark", apply: () => applyHaTheme(true) },
        { mode: "HA Core Light (#e5e5e5)", apply: () => applyHaCoreTheme(false) },
        { mode: "HA Core Dark (#e5e5e5)", apply: () => applyHaCoreTheme(true) },
      ] as const;
      for (const { mode, apply } of tokenThemes) {
        const cardBg = apply();
        await probe.updateComplete;
        flushCssTransitions(probeRoot);
        const subtleBg = compositeOver(
          resolveCssTokenRgba(probeRoot, "--mv-surface-subtle", `${mode} MV_TOKENS`),
          cardBg,
        );
        const tonalBg = compositeOver(
          resolveCssTokenRgba(probeRoot, "--mv-surface-tonal", `${mode} MV_TOKENS`),
          cardBg,
        );
        const recessedBg = compositeOver(
          resolveCssTokenRgba(probeRoot, "--mv-surface-recessed", `${mode} MV_TOKENS`),
          cardBg,
        );
        expect(subtleBg, `${mode} --mv-surface-subtle aliases --mv-surface-tonal`).toEqual(tonalBg);

        const assertTokenOnSurfaces = (token: string, minRatio: number): void => {
          const rgba = resolveCssTokenRgba(probeRoot, token, `${mode} MV_TOKENS`);
          expect(
            contrastRatio(compositeOver(rgba, cardBg), cardBg),
            `${mode} ${token} vs card`,
          ).toBeGreaterThanOrEqual(minRatio);
          expect(
            contrastRatio(compositeOver(rgba, tonalBg), tonalBg),
            `${mode} ${token} vs tonal`,
          ).toBeGreaterThanOrEqual(minRatio);
        };

        for (const textToken of MV_TEXT_TOKENS) {
          assertTokenOnSurfaces(textToken, WCAG_NORMAL_TEXT_RATIO);
        }
        for (const accentToken of MV_ACCENT_TOKENS) {
          assertTokenOnSurfaces(accentToken, WCAG_NON_TEXT_RATIO);
        }
        for (const sliderToken of MV_SLIDER_FILL_TOKENS) {
          const sliderRgb = compositeOver(
            resolveCssTokenRgba(probeRoot, sliderToken, `${mode} MV_TOKENS`),
            recessedBg,
          );
          expect(
            contrastRatio(sliderRgb, recessedBg),
            `${mode} ${sliderToken} vs --mv-surface-recessed`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
          expect(
            contrastRatio(WHITE_RGB, sliderRgb),
            `${mode} white handle pill vs ${sliderToken}`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
        }

        // Primary CTA fill >= 4.5:1 with white text AND >= 3.0:1 against card background
        const primaryFillRgb = compositeOver(
          resolveCssTokenRgba(probeRoot, "--mv-primary-fill", `${mode} MV_TOKENS`),
          cardBg,
        );
        expect(
          contrastRatio(WHITE_RGB, primaryFillRgb),
          `${mode} white text on --mv-primary-fill`,
        ).toBeGreaterThanOrEqual(WCAG_NORMAL_TEXT_RATIO);
        expect(
          contrastRatio(primaryFillRgb, cardBg),
          `${mode} --mv-primary-fill vs card`,
        ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);

        // Focus ring: must resolve to solid >= 2px outline AND >= 3.0:1 against card & tonal surfaces
        const focusProbe = document.createElement("button");
        focusProbe.style.outline = "var(--mv-focus-ring)";
        probeRoot.appendChild(focusProbe);
        try {
          const focusStyle = getComputedStyle(focusProbe);
          expect(focusStyle.outlineStyle, `${mode} --mv-focus-ring style`).toBe("solid");
          expect(
            Number.parseFloat(focusStyle.outlineWidth),
            `${mode} --mv-focus-ring width`,
          ).toBeGreaterThanOrEqual(2);
          const focusRgba = parseRgba(focusStyle.outlineColor);
          const focusOpacity = parseOpacity(focusStyle.opacity);
          expect(
            contrastRatio(compositeOver(focusRgba, cardBg, focusOpacity), cardBg),
            `${mode} --mv-focus-ring vs card`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
          expect(
            contrastRatio(compositeOver(focusRgba, tonalBg, focusOpacity), tonalBg),
            `${mode} --mv-focus-ring vs tonal`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
        } finally {
          focusProbe.remove();
        }

        // --mv-border-strong > --mv-divider, and --mv-control-border meets WCAG 1.4.11 >= 3.0:1 in Light & Dark
        const dividerProbe = document.createElement("div");
        dividerProbe.style.borderTop = "1px solid var(--mv-divider)";
        const strongProbe = document.createElement("div");
        strongProbe.style.borderTop = "1px solid var(--mv-border-strong)";
        const controlProbe = document.createElement("div");
        controlProbe.style.borderTop = "1px solid var(--mv-control-border)";
        probeRoot.append(dividerProbe, strongProbe, controlProbe);
        try {
          const dividerStyle = getComputedStyle(dividerProbe);
          const strongStyle = getComputedStyle(strongProbe);
          const controlStyle = getComputedStyle(controlProbe);
          expect(dividerStyle.borderTopStyle, `${mode} --mv-divider style`).toBe("solid");
          expect(strongStyle.borderTopStyle, `${mode} --mv-border-strong style`).toBe("solid");
          expect(controlStyle.borderTopStyle, `${mode} --mv-control-border style`).toBe("solid");
          const dividerRgba = parseRgba(dividerStyle.borderTopColor);
          const strongRgba = parseRgba(strongStyle.borderTopColor);
          const controlRgba = parseRgba(controlStyle.borderTopColor);
          expect(dividerRgba[3], `${mode} --mv-divider alpha`).toBeGreaterThan(0);
          expect(strongRgba[3], `${mode} --mv-border-strong alpha`).toBeGreaterThan(0);
          expect(controlRgba[3], `${mode} --mv-control-border alpha`).toBeGreaterThan(0);
          expect(
            contrastRatio(compositeOver(strongRgba, cardBg), cardBg),
            `${mode} --mv-border-strong > --mv-divider`,
          ).toBeGreaterThan(contrastRatio(compositeOver(dividerRgba, cardBg), cardBg));
          expect(
            contrastRatio(compositeOver(controlRgba, cardBg), cardBg),
            `${mode} --mv-control-border vs card`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
          expect(
            contrastRatio(compositeOver(controlRgba, tonalBg), tonalBg),
            `${mode} --mv-control-border vs tonal`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
        } finally {
          dividerProbe.remove();
          strongProbe.remove();
          controlProbe.remove();
        }

        // Outer 3px card edge stripes are suppressed across all card tones in favor of circular icon badges + semantic chips.
        for (const tone of [
          "tone-blue",
          "tone-amber",
          "tone-red",
          "tone-grey",
          "tone-green",
        ] as const) {
          const card = queryRequired(probeRoot, `ha-card.${tone}`, `${mode} card tone`);
          expect(
            getComputedStyle(card, "::before").content,
            `${mode} ha-card.${tone}::before suppressed`,
          ).toBe("none");
        }

        // All 8 circular tinted .mv-icon-badge tones render visibly and meet >= 3.0:1 icon contrast against badge fill.
        for (const [tone] of ICON_BADGE_PROBE_TONES) {
          const badge = queryRequired(
            probeRoot,
            `.mv-icon-badge[data-badge-tone="${tone}"]`,
            `${mode} icon badge`,
          );
          const badgeStyle = getComputedStyle(badge);
          assertVisibleBox(badge, badgeStyle, `${mode} .mv-icon-badge (${tone})`);
          expect(badgeStyle.borderRadius, `${mode} .mv-icon-badge (${tone}) circular`).toBe("50%");
          const badgeIcon = queryRequired(badge, "ha-icon", `${mode} .mv-icon-badge (${tone})`);
          const badgeBg = renderedBackground(badge, cardBg, greenCard);
          const iconRgb = renderedForeground(badgeIcon, cardBg, greenCard);
          expect(
            contrastRatio(iconRgb, badgeBg),
            `${mode} .mv-icon-badge (${tone}) icon vs badge fill`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
        }

        // All 7 semantic header .mv-chip tones meet >= 4.5:1 text contrast and >= 3.0:1 icon contrast against chip fill.
        for (const [tone] of HEADER_CHIP_PROBE_TONES) {
          const chip = queryRequired(
            probeRoot,
            `.mv-chip[data-chip-tone="${tone}"]`,
            `${mode} header chip`,
          );
          const chipBg = renderedBackground(chip, cardBg, greenCard);
          const chipLabel = queryRequired(
            chip,
            ".mv-chip-probe-label",
            `${mode} .mv-chip (${tone})`,
          );
          assertTextContrast(chipLabel, cardBg, `${mode} .mv-chip (${tone}) label`, greenCard);
          const chipIcon = queryRequired(chip, "ha-icon", `${mode} .mv-chip (${tone})`);
          const chipIconRgb = renderedForeground(chipIcon, cardBg, greenCard);
          expect(
            contrastRatio(chipIconRgb, chipBg),
            `${mode} .mv-chip (${tone}) icon vs chip fill`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
        }

        // All 3 .mv-alert-row severity rows: solid >= 3px start stripe >= 3.0:1 vs card & tinted row fill,
        // icon >= 3.0:1 vs row fill, title & detail text >= 4.5:1 vs row fill.
        for (const [sev] of ALERT_PROBE_ROWS) {
          const row = queryRequired(probeRoot, `.mv-alert-row.${sev}`, `${mode} alert row`);
          const rowStyle = getComputedStyle(row);
          expect(rowStyle.borderInlineStartStyle, `${mode} .mv-alert-row.${sev} border style`).toBe(
            "solid",
          );
          expect(
            Number.parseFloat(rowStyle.borderInlineStartWidth),
            `${mode} .mv-alert-row.${sev} border width`,
          ).toBeGreaterThanOrEqual(3);

          const rowBg = renderedBackground(row, cardBg, greenCard);
          const stripeRgb = renderedBorderColor(
            row,
            rowStyle.borderInlineStartColor,
            cardBg,
            greenCard,
          );
          expect(
            contrastRatio(stripeRgb, cardBg),
            `${mode} .mv-alert-row.${sev} stripe vs card`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);
          expect(
            contrastRatio(stripeRgb, rowBg),
            `${mode} .mv-alert-row.${sev} stripe vs row fill`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);

          const icon = queryRequired(row, ".mv-alert-row-icon", `${mode} .mv-alert-row.${sev}`);
          const iconRgb = renderedForeground(icon, cardBg, greenCard);
          expect(
            contrastRatio(iconRgb, rowBg),
            `${mode} .mv-alert-row.${sev} icon`,
          ).toBeGreaterThanOrEqual(WCAG_NON_TEXT_RATIO);

          for (const part of ["title", "detail"] as const) {
            const textEl = queryRequired(
              row,
              `.mv-alert-row-${part}`,
              `${mode} .mv-alert-row.${sev}`,
            );
            assertTextContrast(textEl, cardBg, `${mode} .mv-alert-row.${sev} ${part}`, greenCard);
          }
        }
      }
    } finally {
      wrap.remove();
    }
  });
});
