/**
 * Rich interactive and secondary-state card fixture builders shared across the
 * WCAG 2.2 AA Chromium audit suites.
 */

import { expect } from "vitest";

import { houseCrossVentFavoritesStorageKey } from "../../src/cards/house/house-logic.ts";
import { CARD_METAS, type CardTagName } from "../../src/cards/meta.ts";
import type { MeltemAirflowSlider } from "../../src/components/airflow_slider.ts";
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
import { type CardAuditSpec, computeAccessibleName, queryRequired } from "./a11y_wcag_helpers.ts";
import {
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
  makeBrowserMultiRoomMeta,
  makeBrowserRoomPayload,
  makeBrowserUnitSchedulePayload,
  makeBrowserUnitSettingsPayload,
  requireShadowRoot,
  TEST_NOW_MS,
} from "./browser_helpers.ts";

// All Registered Card Fixture Builders (rich interactive & secondary states)
// ---------------------------------------------------------------------------

export const BROWSER_TAG_TO_CARD_TAG: Readonly<Record<BrowserCardTag, CardTagName>> = {
  "mv-browser-room-card": "meltem-room-card",
  "mv-browser-house-card": "meltem-house-control-card",
  "mv-browser-cross-vent-card": "meltem-cross-ventilation-card",
  "mv-browser-hrv-card": "meltem-heat-recovery-card",
  "mv-browser-climate-chart-card": "meltem-climate-chart-card",
  "mv-browser-climate-matrix-card": "meltem-climate-matrix-card",
  "mv-browser-unit-settings-card": "meltem-unit-settings-card",
  "mv-browser-schedule-card": "meltem-schedule-card",
  "mv-browser-device-config-hub-card": "meltem-device-config-hub-card",
  "mv-browser-integration-settings-card": "meltem-integration-settings-card",
  "mv-browser-filter-maintenance-card": "meltem-filter-maintenance-card",
  "mv-browser-system-health-card": "meltem-system-health-card",
};

/** Assert that ``specs`` cover every card registered in ``CARD_METAS`` (100% completeness). */
export function assertCoversAllRegisteredCards(
  specs: ReadonlyArray<{ readonly tag: BrowserCardTag }>,
): void {
  const covered = [...new Set(specs.map((spec) => BROWSER_TAG_TO_CARD_TAG[spec.tag]))].sort();
  const registered = CARD_METAS.map((meta) => meta.tagName).sort();
  expect(covered).toEqual(registered);
}

export function makeSampleChartHistory(): Record<string, Array<{ s: string; lu: number }>> {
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

export function makeExpandedFilterMaintenancePayload() {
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

export function buildAllCardSpecs(): readonly CardAuditSpec[] {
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
    {
      id: "integration_settings",
      tag: "mv-browser-integration-settings-card",
      config: {
        show_header: true,
      },
      makeHass: () => makeBrowserHass(makeBrowserIntegrationSettingsPayload()),
      waitForSelector: ".ig-disclosure-btn",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "integration_settings");
        const expandAll = root.querySelector<HTMLButtonElement>(
          ".ig-header-actions .ig-toolbar-btn",
        );
        if (expandAll && expandAll.getAttribute("aria-expanded") !== "true") {
          expandAll.click();
          await card.updateComplete;
        }
        expect(root.querySelectorAll(".ig-disclosure-body").length).toBe(4);
      },
    },
  ];
}

export function buildSecondaryVariantSpecs(): readonly CardAuditSpec[] {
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
      waitForSelector: ".fm-check-banner",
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
        const guideTrigger = queryRequired<HTMLButtonElement>(
          root,
          "button.fm-guide-trigger",
          "filter_maintenance_expanded",
        );
        const guideDialog = queryRequired<HTMLDialogElement>(
          root,
          "dialog.fm-guide-dialog",
          "filter_maintenance_expanded",
        );
        if (!guideDialog.open) {
          guideTrigger.click();
          await card.updateComplete;
        }
        expect(historyToggle.getAttribute("aria-expanded")).toBe("true");
        expect(root.querySelector(".fm-history-panel")).not.toBeNull();
        expect(guideDialog.open).toBe(true);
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
      },
      makeHass: () => makeBrowserHass(makeSelfTestRunningHealthPayload()),
      waitForSelector: "progress.sh-selftest-progress",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "system_health_selftest_running");
        expect(root.querySelector(".sh-selftest-cancel")).not.toBeNull();
        const reportTrigger = queryRequired<HTMLButtonElement>(
          root,
          ".sh-report-issue-trigger",
          "system_health_selftest_running",
        );
        reportTrigger.click();
        await card.updateComplete;
        expect(root.querySelector("#sh-issue-report-panel")).not.toBeNull();
        expect(root.querySelector("a.sh-report-issue-link")).not.toBeNull();
      },
    },
    {
      id: "system_health_selftest_results",
      tag: "mv-browser-system-health-card",
      config: {
        show_header: true,
        room_navigation_enabled: true,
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
        const reportTrigger = queryRequired<HTMLButtonElement>(
          root,
          ".sh-report-issue-trigger",
          "system_health_selftest_results",
        );
        reportTrigger.click();
        await card.updateComplete;
        expect(root.querySelector("#sh-issue-report-panel")).not.toBeNull();
        expect(root.querySelector("a.sh-report-issue-link")).not.toBeNull();
      },
    },
    {
      id: "system_health_gateway_offline",
      tag: "mv-browser-system-health-card",
      config: {
        show_header: true,
        room_navigation_enabled: true,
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
        // Gateway outage keeps offline room drawers collapsed by default; expand the unit to audit its read groups.
        const unitSummary = queryRequired<HTMLButtonElement>(
          root,
          ".sh-unit-summary",
          "system_health_gateway_offline",
        );
        expect(unitSummary.getAttribute("aria-expanded")).toBe("false");
        unitSummary.click();
        await card.updateComplete;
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
        expect(root.querySelector(".mv-room-status-chip")?.textContent).toContain(
          "Gateway getrennt",
        );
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
        expect(root.querySelector(".mv-room-status-chip.is-error")?.textContent).toContain(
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
        expect(root.querySelector(".mv-room-status-chip.is-error")).toBeNull();
        expect(root.querySelector(".mv-room-status-chip")?.textContent).toContain("Initialisiert");
        expect(root.querySelector<HTMLButtonElement>(".mv-power-btn")?.disabled).toBe(true);
      },
    },
    {
      id: "system_health_initializing",
      tag: "mv-browser-system-health-card",
      config: {
        show_header: true,
        room_navigation_enabled: true,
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
      waitForSelector: "button.hc-din-trigger",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "house_din_expanded");
        const trigger = queryRequired<HTMLButtonElement>(
          root,
          "button.hc-din-trigger",
          "house_din_expanded",
        );
        const dialog = queryRequired<HTMLDialogElement>(
          root,
          "dialog.hc-din-dialog",
          "house_din_expanded",
        );
        if (!dialog.open) {
          trigger.click();
          await card.updateComplete;
        }
        expect(dialog.open).toBe(true);
        expect(dialog.querySelector('.hc-din-seg-track[role="progressbar"]')).not.toBeNull();
        expect(dialog.querySelector("button.hc-din-details-btn")).not.toBeNull();
        expect(dialog.querySelector(".hc-din-house-ach")).not.toBeNull();
        expect(dialog.querySelector(".hc-din-body .mv-alert-row.sev-warning")).not.toBeNull();
        expect(dialog.querySelectorAll(".hc-din-ach-chip").length).toBe(3);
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
    {
      id: "integration_settings_workspace",
      tag: "mv-browser-integration-settings-card",
      config: {
        show_header: true,
        layout: "workspace",
        room_navigation_enabled: true,
      },
      makeHass: () =>
        makeBrowserHass((msg) => {
          if (msg.type === "meltem_ventilation/device_config_hub") {
            return makeBrowserDeviceConfigHubPayload();
          }
          return makeBrowserIntegrationSettingsPayload();
        }),
      waitForSelector: ".ig-ws-sidebar",
      afterMount: async (card) => {
        const root = requireShadowRoot(card, "integration_settings_workspace");
        expect(root.querySelectorAll(".ig-ws-nav-btn").length).toBeGreaterThanOrEqual(5);
      },
    },
  ];
}

// ---------------------------------------------------------------------------
