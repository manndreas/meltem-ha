/**
 * Shared Playwright/Vitest browser-mode helpers, unified HA Light/Dark theming,
 * typed browser fixtures, overflow/tooltip clearance assertions, and WCAG 2.1 AA
 * contrast utilities.
 */

import { afterEach, expect, vi } from "vitest";
import { page } from "vitest/browser";

import { MeltemClimateChartCard } from "../../src/cards/climate_chart/climate-chart-card.ts";
import { MeltemClimateMatrixCard } from "../../src/cards/climate_matrix/climate-matrix-card.ts";
import { MeltemCrossVentilationCard } from "../../src/cards/cross_vent/cross-vent-card.ts";
import { MeltemFilterMaintenanceCard } from "../../src/cards/filters/filter-maintenance-card.ts";
import { MeltemHouseControlCard } from "../../src/cards/house/house-card.ts";
import { MeltemHeatRecoveryCard } from "../../src/cards/hrv/hrv-card.ts";
import { MeltemRoomCard } from "../../src/cards/room/room-card.ts";
import { MeltemSystemHealthCard } from "../../src/cards/system_health/system-health-card.ts";
import { MeltemUnitSettingsCard } from "../../src/cards/unit_settings/unit-settings-card.ts";
import type {
  ClimateHistoryMetaPayload,
  ClimateMatrixPayload,
  CrossVentilationPayload,
  FilterMaintenancePayload,
  HouseOverviewPayload,
  RoomOverviewPayload,
  SystemHealthPayload,
  UnitSettingsPayload,
} from "../../src/generated/ws_types.ts";
import { defineElementOnce } from "../../src/registry.ts";
import type { HomeAssistant } from "../../src/types.ts";
import {
  makeClimateHistoryMeta,
  makeClimateMatrixPayload,
  makeClimateMatrixUnit,
  makeCrossVentPayload,
  makeCrossVentUnit,
  makeFilterMaintenanceItem,
  makeFilterMaintenancePayload,
  makeHousePayload,
  makeHouseUnit,
  makeRoomPayload,
  makeSettingField,
  makeSystemHealthCumulative,
  makeSystemHealthGateway,
  makeSystemHealthPayload,
  makeSystemHealthUnit,
  makeUnitSettingsPayload,
  TEST_NOW_MS,
} from "../helpers/fixtures.ts";
import { makeMockHass } from "../helpers/hass.ts";

export { TEST_NOW_MS };

export function registerBrowserCards(): void {
  defineElementOnce("mv-browser-room-card", MeltemRoomCard);
  defineElementOnce("mv-browser-house-card", MeltemHouseControlCard);
  defineElementOnce("mv-browser-cross-vent-card", MeltemCrossVentilationCard);
  defineElementOnce("mv-browser-hrv-card", MeltemHeatRecoveryCard);
  defineElementOnce("mv-browser-climate-chart-card", MeltemClimateChartCard);
  defineElementOnce("mv-browser-climate-matrix-card", MeltemClimateMatrixCard);
  defineElementOnce("mv-browser-unit-settings-card", MeltemUnitSettingsCard);
  defineElementOnce("mv-browser-filter-maintenance-card", MeltemFilterMaintenanceCard);
  defineElementOnce("mv-browser-system-health-card", MeltemSystemHealthCard);
}

const HA_THEME_VARS = [
  "--ha-card-background",
  "--card-background-color",
  "--primary-text-color",
  "--secondary-text-color",
  "--divider-color",
  "--secondary-background-color",
  "--primary-color",
  "--info-color",
  "--warning-color",
  "--error-color",
  "--success-color",
] as const;

/** Apply standard Home Assistant Light or Dark CSS theme variables and return card background RGB. */
export function applyHaTheme(dark: boolean): [number, number, number] {
  const root = document.documentElement;
  const vars: Record<(typeof HA_THEME_VARS)[number], string> = dark
    ? {
        "--ha-card-background": "#1c1c1c",
        "--card-background-color": "#1c1c1c",
        "--primary-text-color": "#e1e1e1",
        "--secondary-text-color": "#9b9b9b",
        "--divider-color": "rgba(225,225,225,0.14)",
        "--secondary-background-color": "#282828",
        "--primary-color": "#03a9f4",
        "--info-color": "#039be5",
        "--warning-color": "#ffa600",
        "--error-color": "#db4437",
        "--success-color": "#43a047",
      }
    : {
        "--ha-card-background": "#ffffff",
        "--card-background-color": "#ffffff",
        "--primary-text-color": "#212121",
        "--secondary-text-color": "#727272",
        "--divider-color": "rgba(0,0,0,0.12)",
        "--secondary-background-color": "#f0f0f0",
        "--primary-color": "#03a9f4",
        "--info-color": "#039be5",
        "--warning-color": "#ffa600",
        "--error-color": "#db4437",
        "--success-color": "#43a047",
      };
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
  afterEach(() => {
    document.body.innerHTML = "";
    resetHaTheme();
    window.localStorage.clear();
  });
}

export interface BrowserCardElement extends HTMLElement {
  hass?: HomeAssistant | null;
  setConfig(config: Record<string, unknown>): void;
  updateComplete: Promise<boolean>;
}

export interface MountCardOptions {
  tag: string;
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
  cardBg: [number, number, number];
  cleanup: () => void;
}

/** Mount a Meltem custom card inside a sized container in real Chromium and await initial render. */
export async function mountCard<T extends BrowserCardElement>(
  opts: MountCardOptions,
): Promise<MountedCard<T>> {
  await page.viewport(opts.width, opts.height ?? 960);
  const cardBg = applyHaTheme(opts.dark ?? false);
  const wrap = document.createElement("div");
  wrap.style.width = `${opts.hostWidth ?? opts.width - 16}px`;
  wrap.style.margin = "8px";
  if (opts.rtl) wrap.dir = "rtl";

  const card = document.createElement(opts.tag) as T;
  card.setConfig(opts.config);
  card.hass = opts.hass;
  wrap.appendChild(card);
  document.body.appendChild(wrap);

  await vi.waitFor(() => {
    expect(card.shadowRoot?.querySelector(opts.waitForSelector)).not.toBeNull();
  });
  await card.updateComplete;

  const haCard = card.shadowRoot!.querySelector<HTMLElement>("ha-card")!;
  return {
    card,
    haCard,
    wrap,
    cardBg,
    cleanup: () => wrap.remove(),
  };
}

/** Assert zero horizontal overflow on an element (1px subpixel tolerance). */
export function assertNoOverflow(el: HTMLElement, label?: string): void {
  expect(el.scrollWidth, label ? `${label} horizontal overflow` : undefined).toBeLessThanOrEqual(
    el.clientWidth + 1,
  );
}

/** Build a German-localized mock `HomeAssistant` returning a static WS payload or handler. */
export function makeBrowserHass(
  payloadOrFn: (msg: Record<string, unknown>) => unknown,
  language?: string,
): HomeAssistant;
export function makeBrowserHass(payload: unknown, language?: string): HomeAssistant;
export function makeBrowserHass(payloadOrFn: unknown, language = "de"): HomeAssistant {
  return makeMockHass({
    language,
    callWS:
      typeof payloadOrFn === "function"
        ? (payloadOrFn as (msg: Record<string, unknown>) => unknown)
        : async () => payloadOrFn,
    callService: async () => ({}),
  });
}

// ---------------------------------------------------------------------------
// Tooltip clearance & touch target assertions
// ---------------------------------------------------------------------------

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
    a.left < b.right - 0.5 &&
    a.right > b.left + 0.5 &&
    a.top < b.bottom - 0.5 &&
    a.bottom > b.top + 0.5
  );
}

/**
 * Verify every visible interactive control meets WCAG 2.5.8 (`>= 24px` height)
 * and every visible `<mv-tooltip>` (`-7px` touch halo) has 0px overlap with
 * sibling tooltips and interactive controls.
 */
export function assertTooltipClearance(
  cardName: string,
  root: ShadowRoot | null,
  minTooltips = 1,
): void {
  expect(root).not.toBeNull();
  const tooltips = Array.from(root?.querySelectorAll<HTMLElement>("mv-tooltip") ?? []).filter(
    (tip) => {
      const btn = tip.shadowRoot?.querySelector<HTMLElement>("button");
      if (!btn) return false;
      const r = btn.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    },
  );
  expect(
    tooltips.length,
    `${cardName}: expected at least ${minTooltips} visible <mv-tooltip>`,
  ).toBeGreaterThanOrEqual(minTooltips);

  const controls = Array.from(
    root?.querySelectorAll<HTMLElement>("button, a[href], select") ?? [],
  ).filter((el) => {
    if (el.hasAttribute("disabled")) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  });

  for (const ctrl of controls) {
    const r = ctrl.getBoundingClientRect();
    expect(
      r.height,
      `${cardName}: control <${ctrl.tagName.toLowerCase()} class="${ctrl.className}"> height >= 24px`,
    ).toBeGreaterThanOrEqual(24);
  }

  const tipHalos = tooltips.map((tip) => {
    const btn = tip.shadowRoot!.querySelector<HTMLElement>("button")!;
    return { tip, halo: expandRect(btn.getBoundingClientRect(), 7) };
  });

  for (let i = 0; i < tipHalos.length; i += 1) {
    for (let j = i + 1; j < tipHalos.length; j += 1) {
      expect(
        rectsOverlap(tipHalos[i].halo, tipHalos[j].halo),
        `${cardName}: tooltip #${i} and tooltip #${j} halos must not overlap`,
      ).toBe(false);
    }
    for (const ctrl of controls) {
      // HRV-3 intentionally overlays `.mv-hrv-kpi-tip` in the padded corner of its sibling `button.mv-kpi-tile.has-tip`.
      if (
        tipHalos[i].tip.classList.contains("mv-hrv-kpi-tip") &&
        ctrl.classList.contains("has-tip") &&
        ctrl.parentElement === tipHalos[i].tip.parentElement
      ) {
        continue;
      }
      const ctrlRect = ctrl.getBoundingClientRect();
      expect(
        rectsOverlap(tipHalos[i].halo, ctrlRect),
        `${cardName}: tooltip halo overlaps <${ctrl.tagName.toLowerCase()} class="${ctrl.className}">`,
      ).toBe(false);
    }
  }
}

// ---------------------------------------------------------------------------
// WCAG 2.1 AA contrast helpers
// ---------------------------------------------------------------------------

let _probeCtx: CanvasRenderingContext2D | null = null;

function getProbeCtx(): CanvasRenderingContext2D {
  if (!_probeCtx) {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    _probeCtx = canvas.getContext("2d", { willReadFrequently: true })!;
  }
  return _probeCtx;
}

export function parseRgba(cssColor: string): [number, number, number, number] {
  const ctx = getProbeCtx();
  ctx.clearRect(0, 0, 1, 1);
  ctx.fillStyle = "rgba(0,0,0,0)";
  ctx.fillStyle = cssColor;
  ctx.fillRect(0, 0, 1, 1);
  const d = ctx.getImageData(0, 0, 1, 1).data;
  return [d[0], d[1], d[2], d[3] / 255];
}

export function compositeOver(
  fg: [number, number, number, number],
  bg: [number, number, number],
): [number, number, number] {
  const a = fg[3];
  return [
    Math.round(fg[0] * a + bg[0] * (1 - a)),
    Math.round(fg[1] * a + bg[1] * (1 - a)),
    Math.round(fg[2] * a + bg[2] * (1 - a)),
  ];
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const lin = [r, g, b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

export function contrastRatio(a: [number, number, number], b: [number, number, number]): number {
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
    ],
    compare_units: [
      {
        key: "slave_2",
        name: "Wohnzimmer",
        available: true,
        entities: {
          extract_air_temperature: "sensor.living_t",
          humidity_extract_air: "sensor.living_rh",
          absolute_humidity_extract_air: "sensor.living_ah",
          co2_extract_air: "sensor.living_co2",
          heat_recovery_efficiency: "sensor.living_hrv",
        },
        live: {
          extract_air_temperature: 21.8,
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
          humidity_extract_air: "sensor.bed_rh",
          absolute_humidity_extract_air: "sensor.bed_ah",
          heat_recovery_efficiency: "sensor.bed_hrv",
        },
        live: {
          extract_air_temperature: 19.2,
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
          humidity_extract_air: "sensor.office_rh",
          absolute_humidity_extract_air: "sensor.office_ah",
          co2_extract_air: "sensor.office_co2",
          voc_supply_air: "sensor.office_voc",
          heat_recovery_efficiency: "sensor.office_hrv",
        },
        live: {
          extract_air_temperature: 22.9,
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
          humidity_extract_air: "sensor.kids_rh",
          absolute_humidity_extract_air: "sensor.kids_ah",
          heat_recovery_efficiency: "sensor.kids_hrv",
        },
        live: {
          extract_air_temperature: 20.6,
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
          humidity_extract_air: "sensor.guest_rh",
          absolute_humidity_extract_air: "sensor.guest_ah",
          heat_recovery_efficiency: "sensor.guest_hrv",
        },
        live: {
          extract_air_temperature: 18.7,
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
