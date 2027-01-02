import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { commands, page } from "vitest/browser";

import type { MeltemClimateChartCard } from "../../src/cards/climate_chart/climate-chart-card.ts";
import type { MeltemClimateMatrixCard } from "../../src/cards/climate_matrix/climate-matrix-card.ts";
import type { MeltemCrossVentilationCard } from "../../src/cards/cross_vent/cross-vent-card.ts";
import type { MeltemDeviceConfigHubCard } from "../../src/cards/device_config_hub/device-config-hub-card.ts";
import type { MeltemFilterMaintenanceCard } from "../../src/cards/filters/filter-maintenance-card.ts";
import type { MeltemHouseControlCard } from "../../src/cards/house/house-card.ts";
import type { MeltemHeatRecoveryCard } from "../../src/cards/hrv/hrv-card.ts";
import type { MeltemIntegrationSettingsCard } from "../../src/cards/integration_settings/integration-settings-card.ts";
import { CARD_METAS } from "../../src/cards/meta.ts";
import type { MeltemRoomCard } from "../../src/cards/room/room-card.ts";
import type { MeltemScheduleCard } from "../../src/cards/schedule/schedule-card.ts";
import type { MeltemSystemHealthCard } from "../../src/cards/system_health/system-health-card.ts";
import type { MeltemUnitSettingsCard } from "../../src/cards/unit_settings/unit-settings-card.ts";
import type { HomeAssistant } from "../../src/types.ts";
import { makeActiveCrossVentilation } from "../helpers/fixtures.ts";
import { assertCoversAllRegisteredCards } from "./a11y_wcag_specs.ts";
import {
  type BrowserCardElement,
  type BrowserCardTag,
  makeBrowserChartMeta,
  makeBrowserCrossVentPayload,
  makeBrowserDeviceConfigHubPayload,
  makeBrowserFilterPayload,
  makeBrowserHass,
  makeBrowserHealthPayload,
  makeBrowserHousePayload,
  makeBrowserIntegrationSettingsPayload,
  makeBrowserMatrixPayload,
  makeBrowserRoomPayload,
  makeBrowserUnitSchedulePayload,
  makeBrowserUnitSettingsPayload,
  mountCard,
  setupBrowserSuite,
  TEST_NOW_MS,
} from "./browser_helpers.ts";

setupBrowserSuite();

type ThemeMode = "light" | "dark";
type ViewportWidth = 412 | 880 | 1280;

const DETERMINISTIC_FONT_STACK =
  '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const PAGE_BG_BY_THEME: Record<ThemeMode, string> = {
  light: "#fafafa",
  dark: "#111111",
};
const HOST_STYLE_ID = "mv-visual-regression-host-style";
const VIEWPORT_HEIGHT = 2200;

const SCREENSHOT_OPTIONS = {
  comparatorName: "pixelmatch" as const,
  comparatorOptions: {
    allowedMismatchedPixelRatio: 0.015,
    threshold: 0.2,
  },
  screenshotOptions: {
    animations: "disabled" as const,
    caret: "hide" as const,
    scale: "css" as const,
  },
};

let _shadowFreezeSheet: CSSStyleSheet | null = null;

function getShadowFreezeSheet(): CSSStyleSheet {
  if (!_shadowFreezeSheet) {
    _shadowFreezeSheet = new CSSStyleSheet();
    _shadowFreezeSheet.replaceSync(`
      *, *::before, *::after {
        animation: none !important;
        transition: none !important;
        caret-color: transparent !important;
      }
    `);
  }
  return _shadowFreezeSheet;
}

function installDeterministicHostStyle(): void {
  if (document.getElementById(HOST_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = HOST_STYLE_ID;
  style.textContent = `
    html, body {
      margin: 0;
      padding: 0;
      font-family: ${DETERMINISTIC_FONT_STACK};
      font-synthesis: none;
      -webkit-font-smoothing: antialiased;
      text-rendering: geometricPrecision;
      overflow-x: hidden;
    }
    *, *::before, *::after {
      animation: none !important;
      transition: none !important;
      caret-color: transparent !important;
    }
  `;
  document.head.appendChild(style);
}

function removeDeterministicHostStyle(): void {
  document.getElementById(HOST_STYLE_ID)?.remove();
  document.documentElement.style.removeProperty("background");
  document.body.style.removeProperty("background");
}

async function settleShadowTree(root: ShadowRoot | null): Promise<void> {
  if (!root) return;
  const freezeSheet = getShadowFreezeSheet();
  if (!root.adoptedStyleSheets.includes(freezeSheet)) {
    root.adoptedStyleSheets = [...root.adoptedStyleSheets, freezeSheet];
  }
  for (const anim of root.getAnimations()) {
    anim.finish();
  }
  const nestedElements = Array.from(root.querySelectorAll<HTMLElement>("*"));
  for (const el of nestedElements) {
    const maybeLit = el as HTMLElement & { updateComplete?: Promise<boolean> };
    if (maybeLit.updateComplete) {
      await maybeLit.updateComplete;
    }
    if (el.shadowRoot) {
      await settleShadowTree(el.shadowRoot);
    }
  }
}

function nextAnimationFrame(): Promise<void> {
  return new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });
}

function readStringList(value: unknown): string[] {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : [];
}

function chartSeriesSample(entityId: string, idx: number): number {
  const wave = Math.sin((idx / 11) * Math.PI * 2);
  if (entityId.includes("outdoor")) return 4.5 + wave * 1.8;
  if (entityId.includes("exhaust")) return 6.8 + wave * 1.1;
  if (entityId.includes("supply")) return 19.6 + wave * 0.7;
  if (entityId.includes("co2")) return 840 + wave * 140;
  return 21.8 + wave * 0.9;
}

function makeDeterministicChartHass(): HomeAssistant {
  const meta = makeBrowserChartMeta({ operation_mode: "co2_control" });
  return makeBrowserHass(async (msg) => {
    if (msg.type === "meltem_ventilation/climate_history_meta") {
      return meta;
    }
    const ids = readStringList(msg.entity_ids);
    const out: Record<string, Array<{ s: string; lu: number }>> = {};
    for (const id of ids) {
      out[id] = Array.from({ length: 12 }, (_, idx) => ({
        s: chartSeriesSample(id, idx).toFixed(1),
        lu: (TEST_NOW_MS - (22 - idx * 2) * 3_600_000) / 1000,
      }));
    }
    return out;
  });
}

function makeIntegrationSettingsWorkspaceHass(): HomeAssistant {
  const settingsPayload = makeBrowserIntegrationSettingsPayload();
  const hubPayload = makeBrowserDeviceConfigHubPayload();
  return makeBrowserHass(async (msg) => {
    if (msg.type === "meltem_ventilation/device_config_hub") {
      return hubPayload;
    }
    return settingsPayload;
  });
}

interface SnapshotCase<T extends BrowserCardElement = BrowserCardElement> {
  readonly name: string;
  readonly tag: BrowserCardTag;
  readonly theme: ThemeMode;
  readonly width: ViewportWidth;
  readonly config: Record<string, unknown>;
  readonly hass: () => HomeAssistant;
  readonly waitForSelector: string;
  readonly beforeCapture?: (card: T) => Promise<void>;
}

async function captureCardSnapshot<T extends BrowserCardElement>(
  spec: SnapshotCase<T>,
): Promise<void> {
  const dark = spec.theme === "dark";
  const pageBg = PAGE_BG_BY_THEME[spec.theme];
  document.documentElement.style.background = pageBg;
  document.body.style.background = pageBg;

  const mounted = await mountCard<T>({
    tag: spec.tag,
    config: spec.config,
    hass: spec.hass(),
    width: spec.width,
    height: VIEWPORT_HEIGHT,
    dark,
    waitForSelector: spec.waitForSelector,
  });

  try {
    const { card, wrap } = mounted;
    wrap.style.margin = "0";
    wrap.style.padding = "8px";
    wrap.style.boxSizing = "content-box";
    wrap.style.background = pageBg;
    wrap.style.fontFamily = DETERMINISTIC_FONT_STACK;
    wrap.style.animation = "none";
    wrap.style.transition = "none";

    if (spec.beforeCapture) {
      await spec.beforeCapture(card);
    }

    await card.updateComplete;
    await settleShadowTree(card.shadowRoot);
    await document.fonts.ready;
    await nextAnimationFrame();
    await nextAnimationFrame();

    await expect(page.elementLocator(wrap)).toMatchScreenshot(spec.name, SCREENSHOT_OPTIONS);
  } finally {
    mounted.cleanup();
  }
}

beforeEach(async () => {
  await commands.setReducedMotion("reduce");
  installDeterministicHostStyle();
});

afterEach(() => {
  removeDeterministicHostStyle();
});

const HOUSE_CONFIG = {
  show_header: true,
  cross_ventilation_path: "cross-ventilation",
  room_navigation_enabled: true,
};

const HOUSE_NORMAL_PAYLOAD = () =>
  makeBrowserHousePayload({
    active_cross_ventilation: makeActiveCrossVentilation(),
    total_supply_air_flow: 120,
    total_extract_air_flow: 120,
    total_airflow_balance: 0,
    alerts: [],
  });

const ROOM_FULL_CONFIG = {
  unit: "slave_2",
  layout: "full",
  show_header: true,
  navigation_path: "room-slave-2",
};

const ROOM_SPLIT_PAYLOAD = () =>
  makeBrowserRoomPayload({
    write_status: null,
    airflow_linked: false,
    supply_level: 70,
    extract_level: 40,
    supply_measured: 70,
    extract_measured: 40,
    alerts: [],
  });

const CROSS_VENT_CONFIG = {
  show_header: true,
  default_airflow: 60,
  presets: [
    {
      name: "Sommernacht",
      supply_units: ["slave_2", "slave_3"],
      extract_units: ["slave_4"],
      airflow: 60,
      balance_airflow: true,
    },
  ],
};

describe("Meltem cards visual regression baselines", () => {
  const houseCases: ReadonlyArray<SnapshotCase<MeltemHouseControlCard>> = [
    {
      name: "house-normal-light-412",
      tag: "mv-browser-house-card",
      theme: "light",
      width: 412,
      config: HOUSE_CONFIG,
      hass: () => makeBrowserHass(HOUSE_NORMAL_PAYLOAD()),
      waitForSelector: ".mv-hf-face-left",
    },
    {
      name: "house-normal-dark-880",
      tag: "mv-browser-house-card",
      theme: "dark",
      width: 880,
      config: HOUSE_CONFIG,
      hass: () => makeBrowserHass(HOUSE_NORMAL_PAYLOAD()),
      waitForSelector: ".mv-hf-face-left",
    },
    {
      name: "house-normal-light-1280",
      tag: "mv-browser-house-card",
      theme: "light",
      width: 1280,
      config: HOUSE_CONFIG,
      hass: () => makeBrowserHass(HOUSE_NORMAL_PAYLOAD()),
      waitForSelector: ".mv-hf-face-left",
    },
    {
      name: "house-cross-vent-light-412",
      tag: "mv-browser-house-card",
      theme: "light",
      width: 412,
      config: HOUSE_CONFIG,
      hass: () => makeBrowserHass(makeBrowserHousePayload()),
      waitForSelector: ".mv-cross-banner",
    },
    {
      name: "house-cross-vent-dark-1280",
      tag: "mv-browser-house-card",
      theme: "dark",
      width: 1280,
      config: HOUSE_CONFIG,
      hass: () => makeBrowserHass(makeBrowserHousePayload()),
      waitForSelector: ".mv-cross-banner",
    },
  ];

  for (const spec of houseCases) {
    it(`matches baseline: ${spec.name}`, async () => {
      await captureCardSnapshot(spec);
    });
  }

  const roomCases: ReadonlyArray<SnapshotCase<MeltemRoomCard>> = [
    {
      name: "room-full-light-412",
      tag: "mv-browser-room-card",
      theme: "light",
      width: 412,
      config: ROOM_FULL_CONFIG,
      hass: () => makeBrowserHass(makeBrowserRoomPayload({ write_status: null })),
      waitForSelector: ".mv-room-name",
    },
    {
      name: "room-full-dark-880",
      tag: "mv-browser-room-card",
      theme: "dark",
      width: 880,
      config: ROOM_FULL_CONFIG,
      hass: () => makeBrowserHass(makeBrowserRoomPayload({ write_status: null })),
      waitForSelector: ".mv-room-name",
    },
    {
      name: "room-split-light-880",
      tag: "mv-browser-room-card",
      theme: "light",
      width: 880,
      config: ROOM_FULL_CONFIG,
      hass: () => makeBrowserHass(ROOM_SPLIT_PAYLOAD()),
      waitForSelector: ".mv-slider-group.is-split",
    },
    {
      name: "room-split-dark-1280",
      tag: "mv-browser-room-card",
      theme: "dark",
      width: 1280,
      config: ROOM_FULL_CONFIG,
      hass: () => makeBrowserHass(ROOM_SPLIT_PAYLOAD()),
      waitForSelector: ".mv-slider-group.is-split",
    },
    {
      name: "room-tile-light-412",
      tag: "mv-browser-room-card",
      theme: "light",
      width: 412,
      config: {
        unit: "slave_2",
        layout: "tile",
        kpi_mode: "overview",
        navigation_path: "room-slave-2",
      },
      hass: () => makeBrowserHass(makeBrowserRoomPayload({ write_status: null })),
      waitForSelector: ".mv-room-card.is-tile",
    },
    {
      name: "room-tile-dark-412",
      tag: "mv-browser-room-card",
      theme: "dark",
      width: 412,
      config: {
        unit: "slave_2",
        layout: "tile",
        kpi_mode: "overview",
        navigation_path: "room-slave-2",
      },
      hass: () => makeBrowserHass(makeBrowserRoomPayload({ write_status: null })),
      waitForSelector: ".mv-room-card.is-tile",
    },
  ];

  for (const spec of roomCases) {
    it(`matches baseline: ${spec.name}`, async () => {
      await captureCardSnapshot(spec);
    });
  }

  const crossVentCases: ReadonlyArray<SnapshotCase<MeltemCrossVentilationCard>> = [
    {
      name: "cross-vent-light-412",
      tag: "mv-browser-cross-vent-card",
      theme: "light",
      width: 412,
      config: CROSS_VENT_CONFIG,
      hass: () => makeBrowserHass(makeBrowserCrossVentPayload()),
      waitForSelector: ".mv-cv-preview",
    },
    {
      name: "cross-vent-dark-880",
      tag: "mv-browser-cross-vent-card",
      theme: "dark",
      width: 880,
      config: CROSS_VENT_CONFIG,
      hass: () => makeBrowserHass(makeBrowserCrossVentPayload()),
      waitForSelector: ".mv-cv-preview",
    },
    {
      name: "cross-vent-light-1280",
      tag: "mv-browser-cross-vent-card",
      theme: "light",
      width: 1280,
      config: CROSS_VENT_CONFIG,
      hass: () => makeBrowserHass(makeBrowserCrossVentPayload()),
      waitForSelector: ".mv-cv-preview",
    },
  ];

  for (const spec of crossVentCases) {
    it(`matches baseline: ${spec.name}`, async () => {
      await captureCardSnapshot(spec);
    });
  }

  const hrvCases: ReadonlyArray<SnapshotCase<MeltemHeatRecoveryCard>> = [
    {
      name: "hrv-light-412",
      tag: "mv-browser-hrv-card",
      theme: "light",
      width: 412,
      config: {
        unit: "slave_2",
        show_header: true,
        room_navigation_enabled: true,
        chart_sync_enabled: true,
      },
      hass: () => makeBrowserHass(makeBrowserRoomPayload({ write_status: null })),
      waitForSelector: ".mv-hrv-svg",
    },
    {
      name: "hrv-dark-880",
      tag: "mv-browser-hrv-card",
      theme: "dark",
      width: 880,
      config: {
        unit: "slave_2",
        show_header: true,
        room_navigation_enabled: true,
        chart_sync_enabled: true,
      },
      hass: () => makeBrowserHass(makeBrowserRoomPayload({ write_status: null })),
      waitForSelector: ".mv-hrv-svg",
    },
  ];

  for (const spec of hrvCases) {
    it(`matches baseline: ${spec.name}`, async () => {
      await captureCardSnapshot(spec);
    });
  }

  const climateChartCases: ReadonlyArray<SnapshotCase<MeltemClimateChartCard>> = (
    [
      { name: "climate-chart-light-412", theme: "light", width: 412 },
      { name: "climate-chart-dark-880", theme: "dark", width: 880 },
      { name: "climate-chart-light-1280", theme: "light", width: 1280 },
    ] as const
  ).map((variant) => ({
    ...variant,
    tag: "mv-browser-climate-chart-card",
    config: {
      unit: "slave_2",
      default_metric: "temp",
      show_unit_selector: true,
      show_header: true,
    },
    hass: makeDeterministicChartHass,
    waitForSelector: ".mc-plot-svg",
    beforeCapture: async (card) => {
      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".mc-chart-stage.is-stale")).toBeNull();
        expect(card.shadowRoot?.querySelector(".mc-plot-svg path")).not.toBeNull();
      });
    },
  }));

  for (const spec of climateChartCases) {
    it(`matches baseline: ${spec.name}`, async () => {
      await captureCardSnapshot(spec);
    });
  }

  const climateMatrixCases: ReadonlyArray<SnapshotCase<MeltemClimateMatrixCard>> = [
    {
      name: "climate-matrix-light-412",
      tag: "mv-browser-climate-matrix-card",
      theme: "light",
      width: 412,
      config: { show_header: true, room_navigation_enabled: true },
      hass: () => makeBrowserHass(makeBrowserMatrixPayload()),
      waitForSelector: ".cm-row",
    },
    {
      name: "climate-matrix-dark-1280",
      tag: "mv-browser-climate-matrix-card",
      theme: "dark",
      width: 1280,
      config: { show_header: true, room_navigation_enabled: true },
      hass: () => makeBrowserHass(makeBrowserMatrixPayload()),
      waitForSelector: ".cm-row",
    },
  ];

  for (const spec of climateMatrixCases) {
    it(`matches baseline: ${spec.name}`, async () => {
      await captureCardSnapshot(spec);
    });
  }

  const unitSettingsCases: ReadonlyArray<SnapshotCase<MeltemUnitSettingsCard>> = (
    [
      { name: "unit-settings-light-412", theme: "light", width: 412 },
      { name: "unit-settings-dark-880", theme: "dark", width: 880 },
      { name: "unit-settings-light-1280", theme: "light", width: 1280 },
    ] as const
  ).map((variant) => ({
    ...variant,
    tag: "mv-browser-unit-settings-card",
    config: { unit: "slave_2", show_header: true, default_expand_curves: true },
    hass: () => makeBrowserHass(makeBrowserUnitSettingsPayload()),
    waitForSelector: ".us-curve-svg",
  }));

  for (const spec of unitSettingsCases) {
    it(`matches baseline: ${spec.name}`, async () => {
      await captureCardSnapshot(spec);
    });
  }

  const filterMaintenanceCases: ReadonlyArray<SnapshotCase<MeltemFilterMaintenanceCard>> = [
    {
      name: "filter-maintenance-light-412",
      tag: "mv-browser-filter-maintenance-card",
      theme: "light",
      width: 412,
      config: { show_header: true, room_navigation_enabled: true },
      hass: () => makeBrowserHass(makeBrowserFilterPayload()),
      waitForSelector: ".fm-filter-list",
    },
    {
      name: "filter-maintenance-dark-1280",
      tag: "mv-browser-filter-maintenance-card",
      theme: "dark",
      width: 1280,
      config: { show_header: true, room_navigation_enabled: true },
      hass: () => makeBrowserHass(makeBrowserFilterPayload()),
      waitForSelector: ".fm-filter-list",
    },
  ];

  for (const spec of filterMaintenanceCases) {
    it(`matches baseline: ${spec.name}`, async () => {
      await captureCardSnapshot(spec);
    });
  }

  const systemHealthCases: ReadonlyArray<SnapshotCase<MeltemSystemHealthCard>> = (
    [
      { name: "system-health-light-412", theme: "light", width: 412 },
      { name: "system-health-dark-880", theme: "dark", width: 880 },
      { name: "system-health-light-1280", theme: "light", width: 1280 },
    ] as const
  ).map((variant) => ({
    ...variant,
    tag: "mv-browser-system-health-card",
    config: {
      show_header: true,
      default_expand_diagnostics: true,
      room_navigation_enabled: true,
      device_config_path: "device-config",
    },
    hass: () => makeBrowserHass(makeBrowserHealthPayload()),
    waitForSelector: ".sh-kpi-grid",
  }));

  for (const spec of systemHealthCases) {
    it(`matches baseline: ${spec.name}`, async () => {
      await captureCardSnapshot(spec);
    });
  }

  const scheduleCases: ReadonlyArray<SnapshotCase<MeltemScheduleCard>> = (
    [
      { name: "schedule-light-412", theme: "light", width: 412 },
      { name: "schedule-dark-880", theme: "dark", width: 880 },
      { name: "schedule-light-1280", theme: "light", width: 1280 },
    ] as const
  ).map((variant) => ({
    ...variant,
    tag: "mv-browser-schedule-card",
    config: {
      unit: "slave_2",
      show_header: true,
      show_unit_badge: true,
    },
    hass: () => makeBrowserHass(makeBrowserUnitSchedulePayload()),
    waitForSelector: '[role="tablist"]',
  }));

  for (const spec of scheduleCases) {
    it(`matches baseline: ${spec.name}`, async () => {
      await captureCardSnapshot(spec);
    });
  }

  const deviceConfigHubCases: ReadonlyArray<SnapshotCase<MeltemDeviceConfigHubCard>> = (
    [
      { name: "device-config-hub-light-412", theme: "light", width: 412 },
      { name: "device-config-hub-dark-880", theme: "dark", width: 880 },
      { name: "device-config-hub-light-1280", theme: "light", width: 1280 },
    ] as const
  ).map((variant) => ({
    ...variant,
    tag: "mv-browser-device-config-hub-card",
    config: {
      show_header: true,
      room_navigation_enabled: true,
    },
    hass: () => makeBrowserHass(makeBrowserDeviceConfigHubPayload()),
    waitForSelector: "table.dc-table",
  }));

  for (const spec of deviceConfigHubCases) {
    it(`matches baseline: ${spec.name}`, async () => {
      await captureCardSnapshot(spec);
    });
  }

  const integrationSettingsCases: ReadonlyArray<SnapshotCase<MeltemIntegrationSettingsCard>> = [
    {
      name: "integration-settings-compact-light-412",
      tag: "mv-browser-integration-settings-card",
      theme: "light",
      width: 412,
      config: { show_header: true, layout: "compact" },
      hass: () => makeBrowserHass(makeBrowserIntegrationSettingsPayload()),
      waitForSelector: ".ig-disclosure-btn",
    },
    {
      name: "integration-settings-compact-dark-880",
      tag: "mv-browser-integration-settings-card",
      theme: "dark",
      width: 880,
      config: { show_header: true, layout: "compact" },
      hass: () => makeBrowserHass(makeBrowserIntegrationSettingsPayload()),
      waitForSelector: ".ig-disclosure-btn",
    },
    {
      name: "integration-settings-workspace-light-1280",
      tag: "mv-browser-integration-settings-card",
      theme: "light",
      width: 1280,
      config: { show_header: true, layout: "workspace" },
      hass: makeIntegrationSettingsWorkspaceHass,
      waitForSelector: ".ig-ws-card",
    },
    {
      name: "integration-settings-workspace-dark-412",
      tag: "mv-browser-integration-settings-card",
      theme: "dark",
      width: 412,
      config: { show_header: true, layout: "workspace" },
      hass: makeIntegrationSettingsWorkspaceHass,
      waitForSelector: ".ig-ws-card",
    },
  ];

  for (const spec of integrationSettingsCases) {
    it(`matches baseline: ${spec.name}`, async () => {
      await captureCardSnapshot(spec);
    });
  }

  const allCases: ReadonlyArray<{ readonly tag: BrowserCardTag }> = [
    ...houseCases,
    ...roomCases,
    ...crossVentCases,
    ...hrvCases,
    ...climateChartCases,
    ...climateMatrixCases,
    ...unitSettingsCases,
    ...filterMaintenanceCases,
    ...systemHealthCases,
    ...scheduleCases,
    ...deviceConfigHubCases,
    ...integrationSettingsCases,
  ];

  it(`covers all ${CARD_METAS.length} registered Meltem cards in CARD_METAS`, () => {
    assertCoversAllRegisteredCards(allCases);
  });
});
