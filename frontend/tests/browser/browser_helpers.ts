/**
 * Shared Playwright/Vitest browser-mode helpers, unified HA Light/Dark theming,
 * typed browser fixtures, overflow/tooltip clearance assertions, and WCAG 2.1 AA
 * contrast utilities.
 */

import { afterEach, expect, vi } from "vitest";
import { commands, page } from "vitest/browser";

import { MeltemClimateChartCard } from "../../src/cards/climate_chart/climate-chart-card.ts";
import { MeltemClimateMatrixCard } from "../../src/cards/climate_matrix/climate-matrix-card.ts";
import { MeltemCrossVentilationCard } from "../../src/cards/cross_vent/cross-vent-card.ts";
import { MeltemDeviceConfigHubCard } from "../../src/cards/device_config_hub/device-config-hub-card.ts";
import { MeltemFilterMaintenanceCard } from "../../src/cards/filters/filter-maintenance-card.ts";
import { MeltemHouseControlCard } from "../../src/cards/house/house-card.ts";
import { MeltemHeatRecoveryCard } from "../../src/cards/hrv/hrv-card.ts";
import { MeltemIntegrationSettingsCard } from "../../src/cards/integration_settings/integration-settings-card.ts";
import { MeltemRoomCard } from "../../src/cards/room/room-card.ts";
import { MeltemScheduleCard } from "../../src/cards/schedule/schedule-card.ts";
import { MeltemSystemHealthCard } from "../../src/cards/system_health/system-health-card.ts";
import { MeltemUnitSettingsCard } from "../../src/cards/unit_settings/unit-settings-card.ts";
import type {
  ClimateHistoryMetaPayload,
  ClimateMatrixPayload,
  CrossVentilationPayload,
  DeviceConfigHubPayload,
  FilterMaintenancePayload,
  HouseOverviewPayload,
  IntegrationSettingsPayload,
  RoomOverviewPayload,
  SystemHealthPayload,
  UnitSchedulePayload,
  UnitSettingsPayload,
} from "../../src/generated/ws_types.ts";
import { defineElementOnce } from "../../src/registry.ts";
import type { HassWebSocketMessage, HomeAssistant } from "../../src/types.ts";
import {
  makeClimateHistoryMeta,
  makeClimateMatrixPayload,
  makeClimateMatrixUnit,
  makeCrossVentPayload,
  makeCrossVentUnit,
  makeDeviceConfigHubPayload,
  makeDeviceConfigHubUnit,
  makeFilterMaintenanceItem,
  makeFilterMaintenancePayload,
  makeHousePayload,
  makeHouseUnit,
  makeRoomPayload,
  makeScheduleCopyTarget,
  makeScheduleSwitchPoint,
  makeSettingField,
  makeSystemHealthCumulative,
  makeSystemHealthGateway,
  makeSystemHealthPayload,
  makeSystemHealthUnit,
  makeUnitSchedulePayload,
  makeUnitSettingsPayload,
  TEST_NOW_MS,
} from "../helpers/fixtures.ts";
import { makeMockHass } from "../helpers/hass.ts";

export { TEST_NOW_MS };

export type RgbColor = [number, number, number];
export type RgbaColor = [number, number, number, number];

const BROWSER_CARD_REGISTRY = {
  "mv-browser-room-card": MeltemRoomCard,
  "mv-browser-house-card": MeltemHouseControlCard,
  "mv-browser-cross-vent-card": MeltemCrossVentilationCard,
  "mv-browser-hrv-card": MeltemHeatRecoveryCard,
  "mv-browser-climate-chart-card": MeltemClimateChartCard,
  "mv-browser-climate-matrix-card": MeltemClimateMatrixCard,
  "mv-browser-unit-settings-card": MeltemUnitSettingsCard,
  "mv-browser-schedule-card": MeltemScheduleCard,
  "mv-browser-device-config-hub-card": MeltemDeviceConfigHubCard,
  "mv-browser-integration-settings-card": MeltemIntegrationSettingsCard,
  "mv-browser-filter-maintenance-card": MeltemFilterMaintenanceCard,
  "mv-browser-system-health-card": MeltemSystemHealthCard,
} as const;

export type BrowserCardTag = keyof typeof BROWSER_CARD_REGISTRY;

let _cardsRegistered = false;

function registerBrowserCards(): void {
  if (_cardsRegistered) return;
  for (const [tag, ctor] of Object.entries(BROWSER_CARD_REGISTRY)) {
    defineElementOnce(tag, ctor);
  }
  _cardsRegistered = true;
}

const HA_THEME_SHARED = {
  "--primary-color": "#03a9f4",
  "--state-fan-active-color": "#009688",
  "--info-color": "#039be5",
  "--warning-color": "#ffa600",
  "--error-color": "#db4437",
  "--success-color": "#43a047",
} as const;

const HA_LIGHT_THEME = {
  "--ha-card-background": "#ffffff",
  "--card-background-color": "#ffffff",
  "--primary-text-color": "#212121",
  "--secondary-text-color": "#727272",
  "--divider-color": "rgba(0,0,0,0.12)",
  "--secondary-background-color": "#f0f0f0",
  ...HA_THEME_SHARED,
} as const;

type HaThemeVar = keyof typeof HA_LIGHT_THEME;

const HA_DARK_THEME = {
  "--ha-card-background": "#1c1c1c",
  "--card-background-color": "#1c1c1c",
  "--primary-text-color": "#e1e1e1",
  "--secondary-text-color": "#9b9b9b",
  "--divider-color": "rgba(225,225,225,0.14)",
  "--secondary-background-color": "#282828",
  ...HA_THEME_SHARED,
} as const satisfies Record<HaThemeVar, string>;

const HA_THEME_VARS = Object.keys(HA_LIGHT_THEME) as readonly HaThemeVar[];

/** Apply standard Home Assistant Light or Dark CSS theme variables and return card background RGB. */
export function applyHaTheme(dark: boolean): RgbColor {
  const root = document.documentElement;
  const vars: Record<HaThemeVar, string> = dark ? HA_DARK_THEME : HA_LIGHT_THEME;
  for (const key of HA_THEME_VARS) {
    root.style.setProperty(key, vars[key]);
  }
  return dark ? [28, 28, 28] : [255, 255, 255];
}

/** Remove all HA theme variables set on `document.documentElement`. */
export function resetHaTheme(): void {
  for (const key of HA_THEME_VARS) {
    document.documentElement.style.removeProperty(key);
  }
}

/** Register consistent per-test cleanup for browser suites. */
export function setupBrowserSuite(): void {
  registerBrowserCards();
  afterEach(async () => {
    document.body.innerHTML = "";
    document.documentElement.removeAttribute("dir");
    resetHaTheme();
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.scrollTo(0, 0);
    await commands.setReducedMotion("no-preference");
    await commands.setForcedColors("none");
  });
}

export interface BrowserCardElement extends HTMLElement {
  hass?: HomeAssistant | null;
  setConfig(config: Record<string, unknown>): void;
  updateComplete: Promise<boolean>;
}

export interface MountCardOptions {
  tag: BrowserCardTag | (string & {});
  config: Record<string, unknown>;
  hass: HomeAssistant;
  width: number;
  height?: number;
  hostWidth?: number;
  dark?: boolean;
  rtl?: boolean;
  waitForSelector: string;
}

export interface MountedCard<T extends BrowserCardElement> {
  card: T;
  haCard: HTMLElement;
  wrap: HTMLDivElement;
  cardBg: RgbColor;
  cleanup: () => void;
}

/** Mount a Meltem custom card inside a sized container in real Chromium and await initial render. */
export async function mountCard<T extends BrowserCardElement>(
  opts: MountCardOptions,
): Promise<MountedCard<T>> {
  registerBrowserCards();
  await page.viewport(opts.width, opts.height ?? 960);
  const cardBg = applyHaTheme(opts.dark ?? false);
  const wrap = document.createElement("div");
  wrap.style.width = `${opts.hostWidth ?? opts.width - 16}px`;
  wrap.style.margin = "8px";
  if (opts.rtl) wrap.dir = "rtl";

  const card = document.createElement(opts.tag) as T;
  if (typeof card.setConfig !== "function") {
    throw new Error(`Custom element <${opts.tag}> is not registered as a Meltem card`);
  }
  try {
    card.setConfig(opts.config);
    card.hass = opts.hass;
    wrap.appendChild(card);
    document.body.appendChild(wrap);

    await card.updateComplete;
    await vi.waitFor(
      () => {
        expect(card.shadowRoot?.querySelector(opts.waitForSelector)).not.toBeNull();
      },
      { interval: 10 },
    );
    await card.updateComplete;

    const haCard = card.shadowRoot?.querySelector<HTMLElement>("ha-card");
    if (!haCard) {
      throw new Error(`<${opts.tag}> rendered without an <ha-card> root element`);
    }
    return {
      card,
      haCard,
      wrap,
      cardBg,
      cleanup: () => {
        wrap.remove();
        for (let i = window.localStorage.length - 1; i >= 0; i -= 1) {
          const key = window.localStorage.key(i);
          if (
            key?.startsWith("meltem_disclosure_v1:") ||
            key?.startsWith("meltem.climate_chart.prefs.v1:")
          ) {
            window.localStorage.removeItem(key);
          }
        }
      },
    };
  } catch (err) {
    wrap.remove();
    throw err;
  }
}

/** Return an element's ShadowRoot or fail the test with a contextual assertion error. */
export function requireShadowRoot(el: Element, context: string): ShadowRoot {
  const root = el.shadowRoot;
  expect(root, `${context}: shadowRoot must exist`).not.toBeNull();
  if (!root) {
    throw new Error(`${context}: missing shadowRoot`);
  }
  return root;
}

/** Assert zero horizontal overflow on an element (1px subpixel tolerance). */
export function assertNoOverflow(el: HTMLElement, label?: string): void {
  expect(el.scrollWidth, label ? `${label} horizontal overflow` : undefined).toBeLessThanOrEqual(
    el.clientWidth + 1,
  );
}

type BrowserWsHandler = (msg: Readonly<HassWebSocketMessage>) => unknown;

/** Build a German-localized mock `HomeAssistant` returning a static WS payload or handler. */
export function makeBrowserHass(payloadOrFn: BrowserWsHandler, language?: string): HomeAssistant;
export function makeBrowserHass(payload: unknown, language?: string): HomeAssistant;
export function makeBrowserHass(payloadOrFn: unknown, language = "de"): HomeAssistant {
  return makeMockHass({
    language,
    callWS:
      typeof payloadOrFn === "function"
        ? (payloadOrFn as BrowserWsHandler)
        : async () => payloadOrFn,
    callService: async () => ({}),
  });
}

// ---------------------------------------------------------------------------
// Tooltip clearance & touch target assertions
// ---------------------------------------------------------------------------

const MIN_TOUCH_TARGET_PX = 24;
const TOOLTIP_TOUCH_HALO_PX = 0;
const RECT_OVERLAP_TOLERANCE_PX = 0.5;

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

function expandRect(rect: DOMRect, pad: number): Box {
  return {
    left: rect.left - pad,
    right: rect.right + pad,
    top: rect.top - pad,
    bottom: rect.bottom + pad,
  };
}

function rectsOverlap(a: Box, b: Box): boolean {
  return (
    a.left < b.right - RECT_OVERLAP_TOLERANCE_PX &&
    a.right > b.left + RECT_OVERLAP_TOLERANCE_PX &&
    a.top < b.bottom - RECT_OVERLAP_TOLERANCE_PX &&
    a.bottom > b.top + RECT_OVERLAP_TOLERANCE_PX
  );
}

function isVisibleBox(el: HTMLElement, rect: DOMRect): boolean {
  return rect.width > 0 && rect.height > 0 && getComputedStyle(el).visibility === "visible";
}

/**
 * Verify every visible interactive control meets WCAG 2.5.8 (`>= 24×24px`)
 * and every visible `<mv-tooltip>` (`-7px` touch halo) meets `>= 24×24px` with
 * 0px overlap against sibling tooltips and interactive controls.
 */
export function assertTooltipClearance(
  cardName: string,
  root: ShadowRoot | null,
  minTooltips = 1,
): void {
  expect(root, `${cardName}: shadowRoot must exist`).not.toBeNull();
  if (!root) return;

  const tipHalos: Array<{ tip: HTMLElement; label: string; halo: Box }> = [];
  for (const tip of root.querySelectorAll<HTMLElement>("mv-tooltip")) {
    const btn = tip.shadowRoot?.querySelector<HTMLElement>("button");
    if (!btn) continue;
    const rect = btn.getBoundingClientRect();
    if (!isVisibleBox(btn, rect)) continue;
    tipHalos.push({
      tip,
      label: btn.getAttribute("aria-label") || tip.getAttribute("label") || "tooltip",
      halo: expandRect(rect, TOOLTIP_TOUCH_HALO_PX),
    });
  }
  expect(
    tipHalos.length,
    `${cardName}: expected at least ${minTooltips} visible <mv-tooltip>`,
  ).toBeGreaterThanOrEqual(minTooltips);

  for (const [idx, entry] of tipHalos.entries()) {
    expect(
      entry.halo.right - entry.halo.left,
      `${cardName}: tooltip #${idx} ("${entry.label}") halo width >= ${MIN_TOUCH_TARGET_PX}px`,
    ).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET_PX);
    expect(
      entry.halo.bottom - entry.halo.top,
      `${cardName}: tooltip #${idx} ("${entry.label}") halo height >= ${MIN_TOUCH_TARGET_PX}px`,
    ).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET_PX);
  }

  const controls: Array<{ el: HTMLElement; rect: DOMRect }> = [];
  for (const el of root.querySelectorAll<HTMLElement>("button, a[href], select")) {
    if (el.matches(":disabled")) continue;
    const rect = el.getBoundingClientRect();
    if (!isVisibleBox(el, rect)) continue;
    controls.push({ el, rect });
  }

  for (const { el, rect } of controls) {
    const desc = `<${el.tagName.toLowerCase()} class="${el.className}">`;
    expect(
      rect.width,
      `${cardName}: control ${desc} width >= ${MIN_TOUCH_TARGET_PX}px`,
    ).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET_PX);
    expect(
      rect.height,
      `${cardName}: control ${desc} height >= ${MIN_TOUCH_TARGET_PX}px`,
    ).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET_PX);
  }

  for (let i = 0; i < tipHalos.length; i += 1) {
    const current = tipHalos[i];
    for (let j = i + 1; j < tipHalos.length; j += 1) {
      const other = tipHalos[j];
      expect(
        rectsOverlap(current.halo, other.halo),
        `${cardName}: tooltip #${i} ("${current.label}") and tooltip #${j} ("${other.label}") halos must not overlap`,
      ).toBe(false);
    }
    for (const { el, rect } of controls) {
      // The HRV card intentionally overlays `.mv-hrv-kpi-tip` in the padded corner of its sibling `button.mv-kpi-tile.has-tip`.
      if (
        current.tip.classList.contains("mv-hrv-kpi-tip") &&
        el.classList.contains("has-tip") &&
        el.parentElement === current.tip.parentElement
      ) {
        continue;
      }
      expect(
        rectsOverlap(current.halo, rect),
        `${cardName}: tooltip #${i} ("${current.label}") halo overlaps <${el.tagName.toLowerCase()} class="${el.className}">`,
      ).toBe(false);
    }
  }
}

// ---------------------------------------------------------------------------
// WCAG 2.1 AA contrast helpers
// ---------------------------------------------------------------------------

const CSS_NUMBER_RE = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
const HEX_COLOR_RE = /^#(?:[\da-f]{3}|[\da-f]{4}|[\da-f]{6}|[\da-f]{8})$/i;
const RGB_COMMA_RE =
  /^rgba?\(\s*([^\s,/%]+%?)\s*,\s*([^\s,/%]+%?)\s*,\s*([^\s,/%]+%?)(?:\s*,\s*([^\s,/%]+%?))?\s*\)$/i;
const RGB_SPACE_RE =
  /^rgba?\(\s*([^\s,/%]+%?)\s+([^\s,/%]+%?)\s+([^\s,/%]+%?)(?:\s*\/\s*([^\s,/%]+%?))?\s*\)$/i;
const SRGB_COLOR_RE =
  /^color\(\s*srgb\s+([^\s/%]+%?)\s+([^\s/%]+%?)\s+([^\s/%]+%?)(?:\s*\/\s*([^\s/%]+%?))?\s*\)$/i;

let _probeCtx: CanvasRenderingContext2D | null = null;

function getProbeCtx(): CanvasRenderingContext2D {
  if (!_probeCtx) {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) {
      throw new Error("Unable to acquire 2D canvas context for CSS color probing");
    }
    _probeCtx = ctx;
  }
  return _probeCtx;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function parseCssNumber(raw: string): number {
  if (!CSS_NUMBER_RE.test(raw)) return Number.NaN;
  const num = Number(raw);
  return Number.isFinite(num) ? num : Number.NaN;
}

function parseUnitToken(raw: string): number {
  const isPct = raw.endsWith("%");
  const num = parseCssNumber(isPct ? raw.slice(0, -1) : raw);
  return Number.isNaN(num) ? Number.NaN : clamp(isPct ? num / 100 : num, 0, 1);
}

function parseRgbChannelToken(raw: string): number {
  if (raw.endsWith("%")) {
    const unit = parseUnitToken(raw);
    return Number.isNaN(unit) ? Number.NaN : Math.round(unit * 255);
  }
  const num = parseCssNumber(raw);
  return Number.isNaN(num) ? Number.NaN : Math.round(clamp(num, 0, 255));
}

function parseSrgbChannelToken(raw: string): number {
  const unit = parseUnitToken(raw);
  return Number.isNaN(unit) ? Number.NaN : Math.round(unit * 255);
}

function parseTupleTokens(
  rRaw: string,
  gRaw: string,
  bRaw: string,
  aRaw: string | undefined,
  parseChannel: (token: string) => number,
): RgbaColor | null {
  const r = parseChannel(rRaw);
  const g = parseChannel(gRaw);
  const b = parseChannel(bRaw);
  const a = aRaw === undefined ? 1 : parseUnitToken(aRaw);
  return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) || Number.isNaN(a)
    ? null
    : [r, g, b, a];
}

function tryParseHexColor(trimmed: string): RgbaColor | null {
  if (!HEX_COLOR_RE.test(trimmed)) return null;
  const hex = trimmed.slice(1);
  if (hex.length === 3 || hex.length === 4) {
    const r = Number.parseInt(hex[0], 16) * 17;
    const g = Number.parseInt(hex[1], 16) * 17;
    const b = Number.parseInt(hex[2], 16) * 17;
    const a = hex.length === 4 ? (Number.parseInt(hex[3], 16) * 17) / 255 : 1;
    return [r, g, b, a];
  }
  const r = Number.parseInt(hex.slice(0, 2), 16);
  const g = Number.parseInt(hex.slice(2, 4), 16);
  const b = Number.parseInt(hex.slice(4, 6), 16);
  const a = hex.length === 8 ? Number.parseInt(hex.slice(6, 8), 16) / 255 : 1;
  return [r, g, b, a];
}

/**
 * Parse standard CSS hex, `rgb()`/`rgba()`, and `color(srgb ...)` strings directly
 * without going through 8-bit premultiplied canvas pixels (preserving exact low-alpha RGB).
 */
function tryParseCssRgba(cssColor: string): RgbaColor | null {
  const trimmed = cssColor.trim();
  if (!trimmed || trimmed.toLowerCase() === "transparent") {
    return [0, 0, 0, 0];
  }
  const hex = tryParseHexColor(trimmed);
  if (hex) return hex;

  const commaMatch = RGB_COMMA_RE.exec(trimmed);
  if (commaMatch) {
    const [, rRaw, gRaw, bRaw, aRaw] = commaMatch;
    const isPct = rRaw.endsWith("%");
    if (gRaw.endsWith("%") !== isPct || bRaw.endsWith("%") !== isPct) {
      return null;
    }
    return parseTupleTokens(rRaw, gRaw, bRaw, aRaw, parseRgbChannelToken);
  }

  const spaceMatch = RGB_SPACE_RE.exec(trimmed);
  if (spaceMatch) {
    const [, rRaw, gRaw, bRaw, aRaw] = spaceMatch;
    return parseTupleTokens(rRaw, gRaw, bRaw, aRaw, parseRgbChannelToken);
  }

  const srgbMatch = SRGB_COLOR_RE.exec(trimmed);
  if (srgbMatch) {
    const [, rRaw, gRaw, bRaw, aRaw] = srgbMatch;
    return parseTupleTokens(rRaw, gRaw, bRaw, aRaw, parseSrgbChannelToken);
  }

  return null;
}

/** Parse any browser-supported CSS color string into `[r, g, b, alpha]` (`0..255`, `0..1`). */
export function parseRgba(cssColor: string): RgbaColor {
  const direct = tryParseCssRgba(cssColor);
  if (direct) return direct;

  const ctx = getProbeCtx();
  ctx.fillStyle = "rgba(0, 0, 0, 0)";
  ctx.fillStyle = cssColor.trim();
  const serialized = ctx.fillStyle;
  if (typeof serialized === "string") {
    const parsed = tryParseCssRgba(serialized);
    if (parsed) return parsed;
  }

  ctx.clearRect(0, 0, 1, 1);
  ctx.fillRect(0, 0, 1, 1);
  const d = ctx.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2], d[3] / 255];
}

/** Alpha-composite an RGBA foreground color over an opaque RGB background. */
export function compositeOver(
  fg: readonly [number, number, number, number],
  bg: readonly [number, number, number],
  extraAlpha = 1,
): RgbColor {
  const opacity = Number.isFinite(extraAlpha) ? extraAlpha : 1;
  const a = clamp(fg[3] * opacity, 0, 1);
  return [
    Math.round(fg[0] * a + bg[0] * (1 - a)),
    Math.round(fg[1] * a + bg[1] * (1 - a)),
    Math.round(fg[2] * a + bg[2] * (1 - a)),
  ];
}

function srgbChannelToLinear(channel: number): number {
  const s = clamp(channel / 255, 0, 1);
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance([r, g, b]: readonly [number, number, number]): number {
  return (
    0.2126 * srgbChannelToLinear(r) +
    0.7152 * srgbChannelToLinear(g) +
    0.0722 * srgbChannelToLinear(b)
  );
}

/** Compute the WCAG 2.1 contrast ratio (`1`..`21`) between two opaque sRGB colors. */
export function contrastRatio(
  a: readonly [number, number, number],
  b: readonly [number, number, number],
): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

// ---------------------------------------------------------------------------
// Schema-typed German browser fixtures (built on shared `helpers/fixtures.ts`)
// ---------------------------------------------------------------------------

export function makeBrowserRoomPayload(
  overrides: Partial<RoomOverviewPayload> = {},
): RoomOverviewPayload {
  return makeRoomPayload({
    language: "de",
    entry_id: "e1",
    name: "Wohnzimmer",
    operation_mode: "co2_control",
    write_status: "pending",
    extract_air_temperature: 21.8,
    supply_air_temperature: 19.6,
    outdoor_air_temperature: 4.5,
    exhaust_temperature: 6.8,
    humidity_extract_air: 54,
    humidity_supply_air: 39,
    absolute_humidity_extract_air: 10.3,
    absolute_humidity_supply_air: 6.8,
    co2_extract_air: 840,
    heat_recovery_efficiency: 87.3,
    heat_recovery_power_w: 225,
    heat_recovery_energy_kwh: 12.6,
    heat_loss_power_w: 32,
    heat_loss_energy_kwh: 1.9,
    days_until_filter_change: 42,
    entities: {
      supply_level: "fan.living_supply",
      extract_level: "fan.living_extract",
      link_airflow: "switch.living_link",
      intensive: "switch.living_intensive",
      preset_mode: "select.living_preset",
      operation_mode: "select.living_mode",
      extract_air_temperature: "sensor.living_temp",
      outdoor_air_temperature: "sensor.living_outdoor",
      supply_air_temperature: "sensor.living_supply_temp",
      exhaust_temperature: "sensor.living_exhaust_temp",
      co2_extract_air: "sensor.living_co2",
      heat_recovery_efficiency: "sensor.living_hrv",
      dehumidification_possible: "binary_sensor.living_dehum",
      days_until_filter_change: "sensor.living_filter",
    },
    alerts: [
      {
        code: "unit_frost",
        severity: "warning",
        title: "Wohnzimmer: Frostschutz aktiv",
        detail: "Einseitige Lüftung pausiert.",
        unit_key: "slave_2",
        entity_id: "binary_sensor.living_frost",
        navigation_path: "room-slave-2",
      },
    ],
    ...overrides,
  });
}

export function makeBrowserHousePayload(
  overrides: Partial<HouseOverviewPayload> = {},
): HouseOverviewPayload {
  return makeHousePayload({
    language: "de",
    entry_id: "e1",
    gateway_device_id: "dev_gw",
    total_supply_air_flow: 120,
    total_extract_air_flow: 95,
    total_airflow_balance: 25,
    heat_recovery_power_w: 420,
    heat_recovery_energy_kwh: 18.5,
    heat_loss_power_w: 65,
    heat_loss_energy_kwh: 3.1,
    active_cross_ventilation: {
      active: true,
      supply_units: ["Wohnzimmer", "Schlafzimmer"],
      extract_units: ["Bad"],
      supply_flow: 60,
      extract_flow: 60,
    },
    gateway_entities: {
      gateway_connectivity: "binary_sensor.gw_conn",
      gateway_supply_air_flow: "sensor.gw_supply",
      gateway_extract_air_flow: "sensor.gw_extract",
      gateway_airflow_delta: "sensor.gw_delta",
      gateway_heat_recovery_power: "sensor.gw_hrv_w",
    },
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
    ],
    units: [
      makeHouseUnit({
        key: "slave_2",
        name: "Wohnzimmer",
        device_id: "dev_2",
        supply_air_flow: 40,
        extract_air_flow: 40,
        days_until_filter_change: 95,
        navigation_path: "room-slave-2",
      }),
      makeHouseUnit({
        key: "slave_3",
        name: "Schlafzimmer",
        device_id: "dev_3",
        supply_air_flow: 50,
        extract_air_flow: 20,
        default_sensor_mode: "humidity_control",
        days_until_filter_change: 112,
        navigation_path: "room-slave-3",
      }),
      makeHouseUnit({
        key: "slave_4",
        name: "Bad",
        device_id: "dev_4",
        max_airflow: 97,
        supply_air_flow: 30,
        extract_air_flow: 35,
        operation_mode: "humidity_control",
        default_sensor_mode: "humidity_control",
        filter_change_due: true,
        days_until_filter_change: 0,
        navigation_path: "room-slave-4",
      }),
    ],
    ...overrides,
  });
}

export function makeBrowserCrossVentPayload(
  overrides: Partial<CrossVentilationPayload> = {},
): CrossVentilationPayload {
  return makeCrossVentPayload({
    language: "de",
    entry_id: "e1",
    gateway_device_id: "dev_gw",
    outdoor_air_temperature: 5.5,
    active_cross_ventilation: {
      active: true,
      supply_units: ["Wohnzimmer", "Schlafzimmer"],
      extract_units: ["Bad"],
      supply_flow: 60,
      extract_flow: 60,
    },
    gateway_entities: {},
    units: [
      makeCrossVentUnit({
        key: "slave_2",
        name: "Wohnzimmer",
        device_id: "dev_2",
        supply_air_flow: 30,
        extract_air_flow: 0,
        operation_mode: "unbalanced",
        extract_air_temperature: 21.8,
        humidity_extract_air: 54,
        co2_extract_air: 840,
        entities: {},
      }),
      makeCrossVentUnit({
        key: "slave_3",
        name: "Schlafzimmer",
        device_id: "dev_3",
        profile: "ii_f",
        frost_protection_active: true,
        supply_air_flow: 30,
        extract_air_flow: 0,
        operation_mode: "unbalanced",
        extract_air_temperature: 19.4,
        humidity_extract_air: 49,
        co2_extract_air: null,
        entities: {},
      }),
      makeCrossVentUnit({
        key: "slave_4",
        name: "Bad",
        device_id: "dev_4",
        max_airflow: 97,
        profile: "s_plain",
        supply_air_flow: 0,
        extract_air_flow: 60,
        operation_mode: "unbalanced",
        extract_air_temperature: null,
        humidity_extract_air: null,
        co2_extract_air: null,
        entities: {},
      }),
    ],
    ...overrides,
  });
}

export function makeBrowserChartMeta(
  overrides: Partial<ClimateHistoryMetaPayload> = {},
): ClimateHistoryMetaPayload {
  return makeClimateHistoryMeta({
    language: "de",
    name: "Wohnzimmer",
    entities: {
      supply_air_flow: "sensor.living_supply_flow",
      extract_air_flow: "sensor.living_extract_flow",
      extract_air_temperature: "sensor.living_extract_temp",
      supply_air_temperature: "sensor.living_supply_temp",
      outdoor_air_temperature: "sensor.living_outdoor_temp",
      exhaust_temperature: "sensor.living_exhaust_temp",
      co2_extract_air: "sensor.living_co2",
      humidity_extract_air: "sensor.living_rh",
      heat_recovery_efficiency: "sensor.living_hrv",
    },
    live: {
      supply_air_flow: 40,
      extract_air_flow: 40,
      extract_air_temperature: 21.8,
      supply_air_temperature: 19.6,
      outdoor_air_temperature: 4.5,
      exhaust_temperature: 6.8,
      co2_extract_air: 840,
      humidity_extract_air: 54,
      heat_recovery_efficiency: 87.3,
    },
    available_units: [
      { key: "slave_2", name: "Wohnzimmer", available: true },
      { key: "slave_3", name: "Bad", available: true },
    ],
    ...overrides,
  });
}

export function makeBrowserMultiRoomMeta(
  overrides: Partial<ClimateHistoryMetaPayload> = {},
): ClimateHistoryMetaPayload {
  return makeClimateHistoryMeta({
    language: "de",
    scope: "house",
    unit_key: null,
    name: "Gesamte Lüftung",
    profile_label: "",
    operation_mode: null,
    humidity_starting_point: null,
    co2_starting_point: null,
    entities: {
      supply_air_flow: "sensor.gw_supply",
      extract_air_flow: "sensor.gw_extract",
      heat_recovery_power: "sensor.gw_hrv_power",
      heat_loss_power: "sensor.gw_loss_power",
    },
    live: {
      supply_air_flow: 155,
      extract_air_flow: 155,
      heat_recovery_power: 610,
      heat_loss_power: 82,
    },
    available_units: [
      { key: "slave_2", name: "Wohnzimmer", available: true },
      { key: "slave_3", name: "Schlafzimmer", available: true },
      { key: "slave_4", name: "Arbeitszimmer", available: true },
      { key: "slave_5", name: "Kinderzimmer", available: true },
      { key: "slave_6", name: "Gästezimmer", available: true },
      { key: "slave_7", name: "Flur", available: true },
    ],
    compare_units: [
      {
        key: "slave_2",
        name: "Wohnzimmer",
        available: true,
        entities: {
          extract_air_temperature: "sensor.living_t",
          supply_air_temperature: "sensor.living_sup_t",
          outdoor_air_temperature: "sensor.living_out_t",
          humidity_extract_air: "sensor.living_rh",
          absolute_humidity_extract_air: "sensor.living_ah",
          co2_extract_air: "sensor.living_co2",
          heat_recovery_efficiency: "sensor.living_hrv",
        },
        live: {
          extract_air_temperature: 21.8,
          supply_air_temperature: 19.6,
          outdoor_air_temperature: 7.4,
          humidity_extract_air: 54,
          absolute_humidity_extract_air: 10.3,
          co2_extract_air: 840,
          heat_recovery_efficiency: 87.3,
        },
      },
      {
        key: "slave_3",
        name: "Schlafzimmer",
        available: true,
        entities: {
          extract_air_temperature: "sensor.bed_t",
          supply_air_temperature: "sensor.bed_sup_t",
          outdoor_air_temperature: "sensor.bed_out_t",
          humidity_extract_air: "sensor.bed_rh",
          absolute_humidity_extract_air: "sensor.bed_ah",
          heat_recovery_efficiency: "sensor.bed_hrv",
        },
        live: {
          extract_air_temperature: 19.2,
          supply_air_temperature: 17.5,
          outdoor_air_temperature: 7.3,
          humidity_extract_air: 50,
          absolute_humidity_extract_air: 8.3,
          heat_recovery_efficiency: 85.1,
        },
      },
      {
        key: "slave_4",
        name: "Arbeitszimmer",
        available: true,
        entities: {
          extract_air_temperature: "sensor.office_t",
          supply_air_temperature: "sensor.office_sup_t",
          outdoor_air_temperature: "sensor.office_out_t",
          humidity_extract_air: "sensor.office_rh",
          absolute_humidity_extract_air: "sensor.office_ah",
          co2_extract_air: "sensor.office_co2",
          voc_supply_air: "sensor.office_voc",
          heat_recovery_efficiency: "sensor.office_hrv",
        },
        live: {
          extract_air_temperature: 22.9,
          supply_air_temperature: 20.1,
          outdoor_air_temperature: 7.5,
          humidity_extract_air: 47,
          absolute_humidity_extract_air: 9.6,
          co2_extract_air: 1240,
          voc_supply_air: 490,
          heat_recovery_efficiency: 88.2,
        },
      },
      {
        key: "slave_5",
        name: "Kinderzimmer",
        available: true,
        entities: {
          extract_air_temperature: "sensor.kids_t",
          supply_air_temperature: "sensor.kids_sup_t",
          outdoor_air_temperature: "sensor.kids_out_t",
          humidity_extract_air: "sensor.kids_rh",
          absolute_humidity_extract_air: "sensor.kids_ah",
          heat_recovery_efficiency: "sensor.kids_hrv",
        },
        live: {
          extract_air_temperature: 20.6,
          supply_air_temperature: 18.8,
          outdoor_air_temperature: 7.4,
          humidity_extract_air: 52,
          absolute_humidity_extract_air: 9.2,
          heat_recovery_efficiency: 86.0,
        },
      },
      {
        key: "slave_6",
        name: "Gästezimmer",
        available: true,
        entities: {
          extract_air_temperature: "sensor.guest_t",
          supply_air_temperature: "sensor.guest_sup_t",
          outdoor_air_temperature: "sensor.guest_out_t",
          humidity_extract_air: "sensor.guest_rh",
          absolute_humidity_extract_air: "sensor.guest_ah",
          heat_recovery_efficiency: "sensor.guest_hrv",
        },
        live: {
          extract_air_temperature: 18.7,
          supply_air_temperature: 17.1,
          outdoor_air_temperature: 7.2,
          humidity_extract_air: 48,
          absolute_humidity_extract_air: 7.7,
          heat_recovery_efficiency: 84.5,
        },
      },
    ],
    ...overrides,
  });
}

export function makeBrowserMatrixPayload(
  overrides: Partial<ClimateMatrixPayload> = {},
): ClimateMatrixPayload {
  return makeClimateMatrixPayload({
    language: "de",
    outdoor_temperature_entity_id: "sensor.outdoor_t",
    units: [
      makeClimateMatrixUnit({
        key: "slave_2",
        name: "Wohnzimmer",
        extract_air_temperature: 21.8,
        absolute_humidity_extract_air: 10.3,
        absolute_humidity_supply_air: 7.5,
      }),
      makeClimateMatrixUnit({
        key: "slave_4",
        name: "Arbeitszimmer",
        operation_mode: "co2_control",
        intensive_active: true,
        supply_air_flow: 60,
        extract_air_flow: 40,
        extract_air_temperature: 22.9,
        humidity_extract_air: 67,
        absolute_humidity_extract_air: 13.4,
        absolute_humidity_supply_air: 13.8,
        dehumidification_possible: false,
        co2_extract_air: 1290,
        voc_supply_air: 560,
        heat_recovery_efficiency: 88.1,
        heat_recovery_power_w: null,
        navigation_path: "room-slave-4",
        entities: {
          supply_air_flow: "sensor.office_flow",
          extract_air_temperature: "sensor.office_t",
          humidity_extract_air: "sensor.office_rh",
          co2_extract_air: "sensor.office_co2",
          voc_supply_air: "sensor.office_voc",
          heat_recovery_efficiency: "sensor.office_hrv",
        },
      }),
      makeClimateMatrixUnit({
        key: "slave_3",
        name: "Schlafzimmer",
        operation_mode: "humidity_control",
        frost_protection_active: true,
        supply_air_flow: 25,
        extract_air_flow: 35,
        extract_air_temperature: 19.2,
        humidity_extract_air: 50,
        absolute_humidity_extract_air: 8.3,
        absolute_humidity_supply_air: 6.9,
        dehumidification_possible: true,
        co2_extract_air: null,
        heat_recovery_efficiency: 85.1,
        heat_recovery_power_w: null,
        navigation_path: "room-slave-3",
        entities: {
          supply_air_flow: "sensor.bed_flow",
          extract_air_temperature: "sensor.bed_t",
          humidity_extract_air: "sensor.bed_rh",
          heat_recovery_efficiency: "sensor.bed_hrv",
        },
      }),
      makeClimateMatrixUnit({
        key: "slave_6",
        name: "Badezimmer",
        available: false,
        operation_mode: null,
        intensive_active: null,
        frost_protection_active: null,
        supply_air_flow: null,
        extract_air_flow: null,
        extract_air_temperature: null,
        humidity_extract_air: null,
        absolute_humidity_extract_air: null,
        absolute_humidity_supply_air: null,
        dehumidification_possible: null,
        co2_extract_air: null,
        heat_recovery_efficiency: null,
        heat_recovery_power_w: null,
        navigation_path: "room-slave-6",
        entities: { connectivity: "binary_sensor.bath_conn" },
      }),
    ],
    ...overrides,
  });
}

export function makeBrowserUnitSettingsPayload(
  overrides: Partial<UnitSettingsPayload> = {},
): UnitSettingsPayload {
  return makeUnitSettingsPayload({
    language: "de",
    device_url: "/config/devices/device/dev_2",
    name: "Wohnzimmer",
    humidity_extract_air: 64,
    co2_extract_air: 890,
    humidity_settings: [
      makeSettingField({
        key: "humidity_starting_point",
        entity_id: "number.living_h_start",
        value: 60,
        min_value: 40,
        max_value: 80,
        step: 1,
        write_status: "confirmed",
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
    co2_settings: [
      makeSettingField({
        key: "co2_starting_point",
        entity_id: "number.living_c_start",
        value: 800,
        min_value: 500,
        max_value: 1200,
        step: 1,
        unit: "ppm",
      }),
      makeSettingField({
        key: "co2_min_level",
        entity_id: "number.living_c_min",
        value: 20,
      }),
      makeSettingField({
        key: "co2_max_level",
        entity_id: "number.living_c_max",
        value: 80,
        min_value: 10,
      }),
    ],
    ...overrides,
  });
}

export function makeBrowserFilterPayload(
  overrides: Partial<FilterMaintenancePayload> = {},
): FilterMaintenancePayload {
  return makeFilterMaintenancePayload({
    language: "de",
    filters: [
      makeFilterMaintenanceItem({
        name: "Badezimmer",
        profile_label: "M-WRG-S (-F)",
        filter_change_due: true,
        days_until_filter_change: 0,
        operating_hours: 1940,
        fan_motor_hours: 1850,
        filter_entity_id: "binary_sensor.bath_filter",
        days_entity_id: "sensor.bath_days",
        operating_hours_entity_id: "sensor.bath_op",
        fan_motor_hours_entity_id: "sensor.bath_fan",
        navigation_path: "room-slave-4",
      }),
      makeFilterMaintenanceItem({
        name: "Wohnzimmer",
        filter_entity_id: "binary_sensor.living_filter",
        days_entity_id: "sensor.living_days",
      }),
    ],
    ...overrides,
  });
}

export function makeBrowserHealthPayload(
  overrides: Partial<SystemHealthPayload> = {},
): SystemHealthPayload {
  return makeSystemHealthPayload({
    language: "de",
    gateway: makeSystemHealthGateway({
      connection_type: "rtu_over_tcp",
      configured_unit_count: 3,
      available_unit_count: 2,
      reported_device_count: 3,
      mean_response_time_ms: 48.0,
      request_success_rate: 96.5,
      last_answer_iso: "2026-12-22T19:59:45Z",
      consecutive_timeouts: 1,
      last_job_error: "Timeout reading slave 4",
      last_job_error_kind: "unit_timeout",
      uptime_days: 14.2,
      rf_load_current_hour: 0.42,
      rf_messages_current_hour: 38,
      entities: {
        gateway_connectivity: "binary_sensor.gw_conn",
        gateway_connected_devices: "sensor.gw_devices",
      },
    }),
    units: [
      makeSystemHealthUnit({
        key: "slave_2",
        name: "Wohnzimmer",
        rf_signal_strength: -43,
        rf_last_seen_age_seconds: 18,
        rf_comm_status: false,
        device_fault: false,
        value_error_status: false,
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
            last_successful_read: "2026-12-22T19:59:10Z",
            last_attempt: "2026-12-22T19:59:10Z",
            last_error: null,
          },
        ],
        recent_writes: [{ write_key: "airflow_levels", status: "confirmed", last_error: null }],
        entities: {},
      }),
      makeSystemHealthUnit({
        key: "slave_4",
        name: "Badezimmer",
        profile_label: "M-WRG-S (-F)",
        slave: 4,
        device_url: "/config/devices/device/dev_4",
        navigation_path: "room-slave-4",
        available: false,
        connectivity: false,
        data_health_stale: true,
        last_successful_update: "2026-12-22T19:50:00Z",
        last_room_error: "No answer from unit 4",
        last_room_error_kind: "unit_timeout",
        rf_signal_strength: -78,
        rf_last_seen_age_seconds: 620,
        rf_comm_status: true,
        device_fault: false,
        value_error_status: false,
        read_groups: [
          {
            group: "flow",
            stale: true,
            consecutive_failures: 4,
            last_successful_read: "2026-12-22T19:50:00Z",
            last_attempt: "2026-12-22T19:59:30Z",
            last_error: "ModbusTimeoutError",
          },
        ],
        recent_writes: [
          {
            write_key: "control_setting:humidity_starting_point",
            status: "failed",
            last_error: "Write failed",
          },
        ],
        entities: {},
      }),
    ],
    cumulative: makeSystemHealthCumulative({
      any_enabled: true,
      period_started_at: "2026-12-18T08:00:00Z",
      modbus_attempts_total: 12480,
      modbus_failures_total: 14,
      link_recycles_total: 1,
      failed_read_groups_total: 4,
      write_issues_total: 1,
      reset_button_entity_id: "button.gw_reset",
    }),
    ...overrides,
  });
}

export function makeBrowserUnitSchedulePayload(
  overrides: Partial<UnitSchedulePayload> = {},
): UnitSchedulePayload {
  return makeUnitSchedulePayload({
    language: "de",
    name: "Wohnzimmer",
    today_minute_of_day: 1200,
    points: [
      makeScheduleSwitchPoint({ slot: 0, day_of_week: 0, hour: 6, minute: 30, mode: "medium" }),
      makeScheduleSwitchPoint({ slot: 1, day_of_week: 0, hour: 22, minute: 0, mode: "low" }),
      makeScheduleSwitchPoint({ slot: 2, day_of_week: 1, hour: 8, minute: 0, mode: "automatic" }),
    ],
    copy_targets: [
      makeScheduleCopyTarget({
        key: "slave_3",
        name: "Schlafzimmer",
        profile_label: "M-WRG-II (-F)",
        incompatible_modes: ["automatic"],
      }),
    ],
    ...overrides,
  });
}

export function makeBrowserDeviceConfigHubPayload(
  overrides: Partial<DeviceConfigHubPayload> = {},
): DeviceConfigHubPayload {
  return makeDeviceConfigHubPayload({
    language: "de",
    units: [
      makeDeviceConfigHubUnit({ key: "slave_2", name: "Wohnzimmer" }),
      makeDeviceConfigHubUnit({
        key: "slave_3",
        name: "Schlafzimmer",
        profile: "ii_f",
        profile_label: "M-WRG-II (-F)",
        medium_airflow: 20,
        differs_from_majority: true,
        differing_columns: ["presets"],
      }),
      makeDeviceConfigHubUnit({
        key: "slave_4",
        name: "Badezimmer",
        profile: "s_plain",
        profile_label: "M-WRG-S",
        schedule_count: 0,
        time_program_active: false,
        synced_tag_count: 21,
        total_tag_count: 21,
        differs_from_majority: true,
        differing_columns: ["schedule"],
      }),
    ],
    ...overrides,
  });
}

export function makeBrowserIntegrationSettingsPayload(
  overrides: Partial<IntegrationSettingsPayload> = {},
): IntegrationSettingsPayload {
  return {
    found: true,
    language: "de",
    server_now_utc: new Date(TEST_NOW_MS).toISOString(),
    entry_id: "entry_1",
    can_manage: true,
    integration_url: "/config/integrations/integration/meltem_ventilation",
    gateway_device_url: "/config/devices/device/dev_gateway",
    show_sidebar_dashboard: true,
    room_sort_mode: "floor_and_name",
    room_order: ["slave_2", "slave_3", "slave_4"],
    living_area_m2: 140,
    din_insulation_level: "high",
    planner_moisture_protection_m3h: null,
    planner_reduced_m3h: null,
    planner_nominal_m3h: null,
    planner_intensive_m3h: null,
    resolved_nominal_m3h: 132.8,
    outdoor_temperature_entity: "sensor.outdoor_temp",
    filter_check_mode: "half_year",
    filter_check_days: 180,
    filter_heating_season_hint: true,
    max_requests_per_second: 4.0,
    min_requests_per_second: 0.5,
    max_requests_per_second_limit: 10.0,
    rooms: [
      {
        key: "slave_2",
        name: "Wohnzimmer",
        profile_label: "M-WRG-II (-FC)",
        slave: 2,
        floor_name: "EG",
        has_humidity_sensor: true,
        volume_m3: 55,
        surface_temperature_entity: "sensor.wall_living",
        device_url: "/config/devices/device/dev_2",
      },
      {
        key: "slave_3",
        name: "Schlafzimmer",
        profile_label: "M-WRG-II (-F)",
        slave: 3,
        floor_name: "OG",
        has_humidity_sensor: true,
        volume_m3: 42,
        surface_temperature_entity: null,
        device_url: "/config/devices/device/dev_3",
      },
      {
        key: "slave_4",
        name: "Badezimmer",
        profile_label: "M-WRG-S",
        slave: 4,
        floor_name: "OG",
        has_humidity_sensor: false,
        volume_m3: 18,
        surface_temperature_entity: null,
        device_url: "/config/devices/device/dev_4",
      },
    ],
    gateway: {
      connected: true,
      model_id: "BRDG-02EM23",
      sw_version: "65332",
      sw_build_date: "2023-10-18",
      clock_status: "synced",
      free_slot_count: 12,
      free_slaves: [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
      max_units: 15,
      self_test_running: false,
    },
    pairing: null,
    ...overrides,
  };
}
