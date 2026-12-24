import { afterEach, describe, expect, it, vi } from "vitest";
import { commands, page, userEvent } from "vitest/browser";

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

defineElementOnce("mv-browser-room-card", MeltemRoomCard);
defineElementOnce("mv-browser-house-card", MeltemHouseControlCard);
defineElementOnce("mv-browser-cross-vent-card", MeltemCrossVentilationCard);
defineElementOnce("mv-browser-hrv-card", MeltemHeatRecoveryCard);
defineElementOnce("mv-browser-climate-chart-card", MeltemClimateChartCard);
defineElementOnce("mv-browser-climate-matrix-card", MeltemClimateMatrixCard);
defineElementOnce("mv-browser-unit-settings-card", MeltemUnitSettingsCard);
defineElementOnce("mv-browser-filter-maintenance-card", MeltemFilterMaintenanceCard);
defineElementOnce("mv-browser-system-health-card", MeltemSystemHealthCard);

function applyTheme(dark: boolean): void {
  const root = document.documentElement;
  if (dark) {
    root.style.setProperty("--ha-card-background", "#1c1f26");
    root.style.setProperty("--card-background-color", "#1c1f26");
    root.style.setProperty("--primary-text-color", "#eef2f6");
    root.style.setProperty("--secondary-text-color", "#a0aab8");
    root.style.setProperty("--divider-color", "rgba(255,255,255,0.14)");
    root.style.setProperty("--secondary-background-color", "rgba(255,255,255,0.06)");
  } else {
    root.style.setProperty("--ha-card-background", "#ffffff");
    root.style.setProperty("--card-background-color", "#ffffff");
    root.style.setProperty("--primary-text-color", "#1f2933");
    root.style.setProperty("--secondary-text-color", "#52606d");
    root.style.setProperty("--divider-color", "rgba(0,0,0,0.12)");
    root.style.setProperty("--secondary-background-color", "rgba(0,0,0,0.05)");
  }
}

const SAMPLE_ROOM: RoomOverviewPayload = {
  found: true,
  language: "de",
  server_now_utc: "2026-12-22T20:00:00Z",
  entry_id: "e1",
  unit_key: "slave_2",
  device_id: "dev_living",
  slave: 2,
  name: "Wohnzimmer",
  profile: "ii_fc",
  profile_label: "M-WRG-II (-FC)",
  max_airflow: 100,
  navigation_path: "room-slave-2",
  available: true,
  supply_level: 40,
  extract_level: 40,
  supply_measured: 40,
  extract_measured: 40,
  level_source: "target",
  airflow_linked: true,
  operation_mode: "co2_control",
  preset_mode: "medium",
  intensive_active: false,
  frost_protection_active: false,
  data_health_stale: false,
  write_status: "pending",
  write_status_detail: null,
  write_status_at: null,
  sensor_control_options: ["humidity_control", "co2_control", "automatic"],
  preset_options: ["low", "medium", "high"],
  supports_intensive: true,
  supports_humidity: true,
  supports_co2: true,
  supports_voc: false,
  supports_hrv: true,
  extract_air_temperature: 21.8,
  supply_air_temperature: 19.6,
  outdoor_air_temperature: 4.5,
  exhaust_temperature: 6.8,
  humidity_extract_air: 54,
  humidity_supply_air: 39,
  absolute_humidity_extract_air: 10.3,
  absolute_humidity_supply_air: 6.8,
  dehumidification_possible: true,
  co2_extract_air: 840,
  voc_supply_air: null,
  voc_extract_air: null,
  heat_recovery_efficiency: 87.3,
  heat_recovery_status: "ok",
  heat_recovery_power_w: 225,
  heat_recovery_energy_kwh: 12.6,
  heat_loss_power_w: 32,
  heat_loss_energy_kwh: 1.9,
  days_until_filter_change: 42,
  filter_change_due: false,
  entities: {
    supply_level: "fan.living_supply",
    extract_level: "fan.living_extract",
    link_airflow: "switch.living_link",
    intensive: "switch.living_intensive",
    preset_mode: "select.living_preset",
    operation_mode: "select.living_mode",
    extract_air_temperature: "sensor.living_temp",
    co2_extract_air: "sensor.living_co2",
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
};

const SAMPLE_HOUSE: HouseOverviewPayload = {
  found: true,
  language: "de",
  server_now_utc: "2026-12-22T20:00:00Z",
  entry_id: "e1",
  gateway_device_id: "dev_gw",
  gateway_connected: true,
  configured_unit_count: 3,
  available_unit_count: 3,
  pending_unit_count: 0,
  write_issue_unit_count: 0,
  max_common_airflow: 97,
  total_supply_air_flow: 120,
  total_extract_air_flow: 95,
  total_airflow_balance: 25,
  totals_complete: true,
  unknown_units: [],
  outdoor_air_temperature: 7.4,
  outdoor_temperature_entity_id: "sensor.living_outdoor_temp",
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
    {
      key: "slave_2",
      name: "Wohnzimmer",
      profile: "ii_fc",
      profile_label: "M-WRG-II (-FC)",
      slave: 2,
      device_id: "dev_2",
      max_airflow: 100,
      available: true,
      supply_air_flow: 40,
      extract_air_flow: 40,
      airflow_balance: 0,
      level_source: "measured",
      operation_mode: "manual",
      operation_mode_entity_id: "select.living_operation_mode",
      default_sensor_mode: "automatic",
      preset_mode: "medium",
      preset_mode_entity_id: "select.living_preset",
      intensive_active: false,
      intensive_entity_id: "switch.living_intensive",
      frost_protection_active: false,
      error_status: false,
      filter_change_due: false,
      days_until_filter_change: 95,
      write_status: null,
      write_status_detail: null,
      navigation_path: "room-slave-2",
    },
    {
      key: "slave_3",
      name: "Schlafzimmer",
      profile: "ii_f",
      profile_label: "M-WRG-II (-F)",
      slave: 3,
      device_id: "dev_3",
      max_airflow: 100,
      available: true,
      supply_air_flow: 50,
      extract_air_flow: 20,
      airflow_balance: 30,
      level_source: "measured",
      operation_mode: "manual",
      operation_mode_entity_id: "select.bedroom_operation_mode",
      default_sensor_mode: "humidity_control",
      preset_mode: "medium",
      preset_mode_entity_id: "select.bedroom_preset",
      intensive_active: false,
      intensive_entity_id: "switch.bedroom_intensive",
      frost_protection_active: false,
      error_status: false,
      filter_change_due: false,
      days_until_filter_change: 112,
      write_status: null,
      write_status_detail: null,
      navigation_path: "room-slave-3",
    },
    {
      key: "slave_4",
      name: "Bad",
      profile: "s_f",
      profile_label: "M-WRG-S (-F)",
      slave: 4,
      device_id: "dev_4",
      max_airflow: 97,
      available: true,
      supply_air_flow: 30,
      extract_air_flow: 35,
      airflow_balance: -5,
      level_source: "measured",
      operation_mode: "humidity_control",
      operation_mode_entity_id: "select.bath_operation_mode",
      default_sensor_mode: "humidity_control",
      preset_mode: "medium",
      preset_mode_entity_id: "select.bath_preset",
      intensive_active: false,
      intensive_entity_id: "switch.bath_intensive",
      frost_protection_active: false,
      error_status: false,
      filter_change_due: true,
      days_until_filter_change: 0,
      write_status: null,
      write_status_detail: null,
      navigation_path: "room-slave-4",
    },
  ],
};

const SAMPLE_CROSS_VENT: CrossVentilationPayload = {
  found: true,
  language: "de",
  server_now_utc: "2026-12-22T20:00:00Z",
  entry_id: "e1",
  gateway_device_id: "dev_gw",
  gateway_connected: true,
  max_common_airflow: 97,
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
    {
      key: "slave_2",
      name: "Wohnzimmer",
      profile: "ii_fc",
      profile_label: "M-WRG-II (-FC)",
      slave: 2,
      device_id: "dev_2",
      max_airflow: 100,
      available: true,
      frost_protection_active: false,
      supply_air_flow: 30,
      extract_air_flow: 0,
      level_source: "measured",
      operation_mode: "unbalanced",
      operation_mode_entity_id: "select.living_operation_mode",
      default_sensor_mode: "automatic",
      write_status: null,
      write_status_detail: null,
      extract_air_temperature: 21.8,
      humidity_extract_air: 54,
      co2_extract_air: 840,
      entities: {},
      navigation_path: "room-slave-2",
    },
    {
      key: "slave_3",
      name: "Schlafzimmer",
      profile: "ii_f",
      profile_label: "M-WRG-II (-F)",
      slave: 3,
      device_id: "dev_3",
      max_airflow: 100,
      available: true,
      frost_protection_active: true,
      supply_air_flow: 30,
      extract_air_flow: 0,
      level_source: "measured",
      operation_mode: "unbalanced",
      operation_mode_entity_id: "select.bedroom_operation_mode",
      default_sensor_mode: "humidity_control",
      write_status: null,
      write_status_detail: null,
      extract_air_temperature: 19.4,
      humidity_extract_air: 49,
      co2_extract_air: null,
      entities: {},
      navigation_path: "room-slave-3",
    },
    {
      key: "slave_4",
      name: "Bad",
      profile: "s_plain",
      profile_label: "M-WRG-S",
      slave: 4,
      device_id: "dev_4",
      max_airflow: 97,
      available: true,
      frost_protection_active: false,
      supply_air_flow: 0,
      extract_air_flow: 60,
      level_source: "measured",
      operation_mode: "unbalanced",
      operation_mode_entity_id: null,
      default_sensor_mode: null,
      write_status: null,
      write_status_detail: null,
      extract_air_temperature: null,
      humidity_extract_air: null,
      co2_extract_air: null,
      entities: {},
      navigation_path: "room-slave-4",
    },
  ],
};

describe("Meltem custom cards in real Chromium", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("meltem-room-card renders full, compact, split, unavailable, RTL, tooltip, and drag preview cleanly across viewports", async () => {
    const scenarios: Array<{
      width: number;
      dark: boolean;
      rtl?: boolean;
      layout: "full" | "compact";
      payload: RoomOverviewPayload;
    }> = [
      { width: 360, dark: false, layout: "full", payload: SAMPLE_ROOM },
      { width: 360, dark: true, layout: "full", payload: SAMPLE_ROOM },
      { width: 360, dark: false, rtl: true, layout: "full", payload: SAMPLE_ROOM },
      {
        width: 360,
        dark: false,
        layout: "compact",
        payload: {
          ...SAMPLE_ROOM,
          name: "Schlafzimmer Obergeschoss",
          profile_label: "M-WRG-II (O/VOC-AUL)",
          airflow_linked: false,
          supply_level: 97,
          extract_level: 45,
          max_airflow: 97,
          days_until_filter_change: 22,
        },
      },
      {
        width: 360,
        dark: false,
        layout: "full",
        payload: {
          ...SAMPLE_ROOM,
          available: false,
          operation_mode: "manual",
          level_source: "measured",
        },
      },
      { width: 480, dark: false, layout: "full", payload: SAMPLE_ROOM },
      {
        width: 560,
        dark: false,
        layout: "full",
        payload: {
          ...SAMPLE_ROOM,
          airflow_linked: false,
          supply_level: 65,
          extract_level: 35,
          level_source: "measured",
        },
      },
      {
        width: 560,
        dark: false,
        rtl: true,
        layout: "full",
        payload: {
          ...SAMPLE_ROOM,
          airflow_linked: false,
          supply_level: 65,
          extract_level: 35,
          level_source: "measured",
        },
      },
      { width: 1280, dark: false, layout: "full", payload: SAMPLE_ROOM },
    ];

    for (const sc of scenarios) {
      await page.viewport(sc.width, 900);
      applyTheme(sc.dark);
      const wrap = document.createElement("div");
      wrap.style.width = `${sc.width - 16}px`;
      wrap.style.margin = "8px";
      if (sc.rtl) wrap.dir = "rtl";
      const card = document.createElement("mv-browser-room-card") as MeltemRoomCard;
      card.setConfig({ unit: "slave_2", layout: sc.layout, navigation_path: "room-slave-2" });
      card.hass = {
        language: "de",
        callWS: vi.fn(async () => sc.payload) as unknown as HomeAssistant["callWS"],
        callService: vi.fn(async () => {}) as unknown as HomeAssistant["callService"],
      };
      wrap.appendChild(card);
      document.body.appendChild(wrap);

      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".mv-room-name")?.textContent).toBe(sc.payload.name);
      });
      await card.updateComplete;

      const haCard = card.shadowRoot?.querySelector("ha-card") as HTMLElement;
      expect(haCard.scrollWidth).toBeLessThanOrEqual(haCard.clientWidth + 1);

      // Unified split sliders: both tracks align on identical X bounds in LTR & RTL,
      // stay >= 28px comfortable touch height on desktop, and match coupled slider + clickable ticks height exactly (86px === 86px).
      const splitSliders = Array.from(
        card.shadowRoot?.querySelectorAll<HTMLElement>(".mv-split-slider") ?? [],
      );
      if (splitSliders.length === 2) {
        const supplyRect = splitSliders[0].getBoundingClientRect();
        const extractRect = splitSliders[1].getBoundingClientRect();
        expect(Math.abs(supplyRect.left - extractRect.left)).toBeLessThanOrEqual(1);
        expect(Math.abs(supplyRect.right - extractRect.right)).toBeLessThanOrEqual(1);
        expect(supplyRect.height).toBeGreaterThanOrEqual(28);
        expect(supplyRect.height).toBeLessThanOrEqual(30);
        const groupRect = card.shadowRoot
          ?.querySelector<HTMLElement>(".mv-slider-group.is-split")
          ?.getBoundingClientRect();
        expect(groupRect?.height ?? 0).toBeGreaterThanOrEqual(84);
        expect(groupRect?.height ?? 0).toBeLessThanOrEqual(88);
        if (sc.layout === "compact") {
          expect(card.shadowRoot?.querySelector(".mv-card-footer")).toBeNull();
          // Compact drying tooltip halo stays strictly separated (0 px overlap) from neighboring controls.
          const dehumWrap = card.shadowRoot?.querySelector<HTMLElement>(".mv-dehum-wrap");
          if (dehumWrap) {
            const dehumBtn = dehumWrap.querySelector<HTMLElement>("button.mv-metric-item");
            const dehumTip = dehumWrap
              .querySelector("mv-tooltip")
              ?.shadowRoot?.querySelector<HTMLElement>("button.mv-tip-btn");
            if (dehumBtn && dehumTip) {
              const btnR = dehumBtn.getBoundingClientRect();
              const tipR = dehumTip.getBoundingClientRect();
              expect(tipR.left - btnR.right).toBeGreaterThanOrEqual(7);
            }
          }
        }
      } else {
        const coupledGroup = card.shadowRoot
          ?.querySelector<HTMLElement>(".mv-slider-group")
          ?.getBoundingClientRect();
        if (coupledGroup) {
          expect(coupledGroup.height).toBeGreaterThanOrEqual(84);
          expect(coupledGroup.height).toBeLessThanOrEqual(88);
        }
      }

      // RM-14: Previewing a slider drag in sensor-controlled mode (full & compact) must NOT shift slider or toolbar vertically (0 px CLS).
      if (sc.width === 360 && !sc.dark && !sc.rtl && sc.payload.available) {
        const slider = card.shadowRoot?.querySelector("mv-airflow-slider") as HTMLElement | null;
        const toolbar = card.shadowRoot?.querySelector<HTMLElement>(".mv-room-toolbar");
        expect(slider).not.toBeNull();
        if (slider && toolbar) {
          const sliderTopBefore = slider.getBoundingClientRect().top;
          const toolbarTopBefore = toolbar.getBoundingClientRect().top;
          slider.dispatchEvent(new CustomEvent("airflow-preview", { detail: { value: 65 } }));
          await card.updateComplete;
          expect(
            Math.abs(slider.getBoundingClientRect().top - sliderTopBefore),
          ).toBeLessThanOrEqual(1);
          expect(
            Math.abs(toolbar.getBoundingClientRect().top - toolbarTopBefore),
          ).toBeLessThanOrEqual(1);
          slider.dispatchEvent(new CustomEvent("airflow-cancel"));
          await card.updateComplete;
        }
      }

      if (sc.width === 360 && !sc.dark && !sc.rtl && sc.layout === "full" && sc.payload.available) {
        const slider = card.shadowRoot?.querySelector("mv-airflow-slider") as HTMLElement | null;
        // Hero tooltip halo stays strictly separated from the coupled/split toggle.
        const heroTip = card.shadowRoot
          ?.querySelector(".mv-hero-actions mv-tooltip")
          ?.shadowRoot?.querySelector<HTMLElement>("button.mv-tip-btn");
        const linkToggle = card.shadowRoot?.querySelector<HTMLElement>(".mv-link-toggle");
        if (heroTip && linkToggle) {
          expect(
            linkToggle.getBoundingClientRect().left - heroTip.getBoundingClientRect().right,
          ).toBeGreaterThanOrEqual(7);
        }
        // Open inline <mv-tooltip> at 360px and verify zero horizontal overflow.
        const tipBtn = card.shadowRoot
          ?.querySelector("mv-tooltip")
          ?.shadowRoot?.querySelector<HTMLButtonElement>("button.mv-tip-btn");
        if (tipBtn) {
          tipBtn.click();
          await card.updateComplete;
          expect(haCard.scrollWidth).toBeLessThanOrEqual(haCard.clientWidth + 1);
          tipBtn.click();
          await card.updateComplete;
        }
        // RM-13: Clickable metric items meet >= 28px comfortable touch target height and align flush-left with slider.
        const firstMetricIcon = card.shadowRoot?.querySelector<HTMLElement>(
          ".mv-metrics-grid .mv-metric-item ha-icon",
        );
        if (slider && firstMetricIcon) {
          expect(
            Math.abs(
              firstMetricIcon.getBoundingClientRect().left - slider.getBoundingClientRect().left,
            ),
          ).toBeLessThanOrEqual(2);
        }
        for (const btn of Array.from(
          card.shadowRoot?.querySelectorAll<HTMLElement>("button.mv-metric-item") ?? [],
        )) {
          expect(btn.getBoundingClientRect().height).toBeGreaterThanOrEqual(28);
        }
      }

      wrap.remove();
    }

    // Transient write status transitions (idle -> pending -> idle) must produce 0 px vertical CLS at 360px.
    await page.viewport(360, 900);
    applyTheme(false);
    let pushRoom!: (p: RoomOverviewPayload) => void;
    const clsWrap = document.createElement("div");
    clsWrap.style.width = "344px";
    clsWrap.style.margin = "8px";
    const clsCard = document.createElement("mv-browser-room-card") as MeltemRoomCard;
    clsCard.setConfig({ unit: "slave_2", layout: "compact", navigation_path: "room-slave-2" });
    clsCard.hass = {
      language: "de",
      connection: {
        subscribeMessage: vi.fn(async (cb) => {
          pushRoom = cb as (p: RoomOverviewPayload) => void;
          pushRoom({ ...SAMPLE_ROOM, write_status: null, operation_mode: "manual", alerts: [] });
          return () => {};
        }) as unknown as NonNullable<HomeAssistant["connection"]>["subscribeMessage"],
      },
      callWS: vi.fn(async () => SAMPLE_ROOM) as unknown as HomeAssistant["callWS"],
      callService: vi.fn(async () => {}) as unknown as HomeAssistant["callService"],
    };
    clsWrap.appendChild(clsCard);
    document.body.appendChild(clsWrap);
    await vi.waitFor(() => {
      expect(clsCard.shadowRoot?.querySelector(".mv-room-toolbar")).not.toBeNull();
    });
    await clsCard.updateComplete;
    const toolbarEl = clsCard.shadowRoot!.querySelector<HTMLElement>(".mv-room-toolbar")!;
    const baselineTop = toolbarEl.getBoundingClientRect().top;
    pushRoom({ ...SAMPLE_ROOM, write_status: "pending", operation_mode: "manual", alerts: [] });
    await clsCard.updateComplete;
    expect(Math.abs(toolbarEl.getBoundingClientRect().top - baselineTop)).toBeLessThanOrEqual(1);
    pushRoom({ ...SAMPLE_ROOM, write_status: null, operation_mode: "manual", alerts: [] });
    await clsCard.updateComplete;
    expect(Math.abs(toolbarEl.getBoundingClientRect().top - baselineTop)).toBeLessThanOrEqual(1);
    clsWrap.remove();
  });

  it("meltem-room-card tile layout renders compactly across 360px, 2-up section widths, Light/Dark, and RTL with 0 px overflow and 0 px write CLS", async () => {
    const scenarios: Array<{
      viewportWidth: number;
      containerWidth: number;
      dark: boolean;
      rtl?: boolean;
      kpiMode?: "overview" | "none";
      payload: RoomOverviewPayload;
    }> = [
      { viewportWidth: 360, containerWidth: 344, dark: false, payload: SAMPLE_ROOM },
      { viewportWidth: 360, containerWidth: 344, dark: true, payload: SAMPLE_ROOM },
      { viewportWidth: 360, containerWidth: 344, dark: false, rtl: true, payload: SAMPLE_ROOM },
      {
        viewportWidth: 360,
        containerWidth: 344,
        dark: false,
        kpiMode: "none",
        payload: SAMPLE_ROOM,
      },
      // 2-up narrow mobile tile width (~168px)
      {
        viewportWidth: 360,
        containerWidth: 168,
        dark: false,
        payload: {
          ...SAMPLE_ROOM,
          name: "Schlafzimmer Obergeschoss",
          write_status: null,
        },
      },
      // 2-up desktop tile width (~248px) with unbalanced split readout & filter warning
      {
        viewportWidth: 1280,
        containerWidth: 248,
        dark: false,
        payload: {
          ...SAMPLE_ROOM,
          name: "Schlafzimmer Obergeschoss",
          airflow_linked: false,
          supply_level: 65,
          extract_level: 35,
          write_status: null,
          days_until_filter_change: 18,
        },
      },
      // Offline tile
      {
        viewportWidth: 1280,
        containerWidth: 280,
        dark: true,
        payload: {
          ...SAMPLE_ROOM,
          available: false,
          write_status: null,
        },
      },
    ];

    // Measure baseline compact height at 360px to verify tile is substantially shorter.
    await page.viewport(360, 900);
    applyTheme(false);
    const cmpWrap = document.createElement("div");
    cmpWrap.style.width = "344px";
    cmpWrap.style.margin = "8px";
    const cmpCard = document.createElement("mv-browser-room-card") as MeltemRoomCard;
    cmpCard.setConfig({
      unit: "slave_2",
      layout: "compact",
      kpi_mode: "overview",
      navigation_path: "room-slave-2",
    });
    cmpCard.hass = {
      language: "de",
      callWS: vi.fn(async () => ({
        ...SAMPLE_ROOM,
        write_status: null,
        alerts: [],
      })) as unknown as HomeAssistant["callWS"],
      callService: vi.fn(async () => {}) as unknown as HomeAssistant["callService"],
    };
    cmpWrap.appendChild(cmpCard);
    document.body.appendChild(cmpWrap);
    await vi.waitFor(() => {
      expect(cmpCard.shadowRoot?.querySelector(".mv-room-toolbar")).not.toBeNull();
    });
    await cmpCard.updateComplete;
    const compactHeight = cmpCard
      .shadowRoot!.querySelector("ha-card")!
      .getBoundingClientRect().height;
    cmpWrap.remove();

    for (const sc of scenarios) {
      await page.viewport(sc.viewportWidth, 900);
      applyTheme(sc.dark);
      const wrap = document.createElement("div");
      wrap.style.width = `${sc.containerWidth}px`;
      wrap.style.margin = "8px";
      if (sc.rtl) wrap.dir = "rtl";
      const card = document.createElement("mv-browser-room-card") as MeltemRoomCard;
      card.setConfig({
        unit: "slave_2",
        layout: "tile",
        kpi_mode: sc.kpiMode ?? "overview",
        navigation_path: "room-slave-2",
      });
      card.hass = {
        language: "de",
        callWS: vi.fn(async () => sc.payload) as unknown as HomeAssistant["callWS"],
        callService: vi.fn(async () => {}) as unknown as HomeAssistant["callService"],
      };
      wrap.appendChild(card);
      document.body.appendChild(wrap);

      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".mv-room-card.is-tile")).not.toBeNull();
      });
      await card.updateComplete;

      const haCard = card.shadowRoot!.querySelector("ha-card") as HTMLElement;
      expect(haCard.scrollWidth).toBeLessThanOrEqual(haCard.clientWidth + 1);

      const tileHeight = haCard.getBoundingClientRect().height;
      if (sc.containerWidth >= 248) {
        expect(tileHeight).toBeLessThan(compactHeight - 130);
        if (sc.kpiMode === "none") {
          expect(tileHeight).toBeLessThanOrEqual(118);
        } else {
          expect(tileHeight).toBeLessThanOrEqual(162);
        }
      }

      // WCAG 2.5.8 >= 24px target floor on interactive tile controls
      const powerBtn = card.shadowRoot!.querySelector<HTMLElement>(".mv-tile-power")!;
      expect(powerBtn.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
      const alertBtn = card.shadowRoot?.querySelector<HTMLElement>(".mv-tile-alert");
      if (alertBtn) {
        expect(alertBtn.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
      }
      for (const kpiBtn of Array.from(
        card.shadowRoot?.querySelectorAll<HTMLElement>("button.mv-tile-kpi-item") ?? [],
      )) {
        expect(kpiBtn.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
      }

      // RTL mirroring: actions sit on the left side of the main header block
      if (sc.rtl) {
        const mainRect = card
          .shadowRoot!.querySelector<HTMLElement>(".mv-tile-main")!
          .getBoundingClientRect();
        const actionsRect = card
          .shadowRoot!.querySelector<HTMLElement>(".mv-tile-actions")!
          .getBoundingClientRect();
        expect(actionsRect.right).toBeLessThanOrEqual(mainRect.left + 1);
      }

      wrap.remove();
    }

    // 2-up side-by-side grid check (simulating 2x columns: 6 tiles inside a 520px desktop section)
    await page.viewport(1280, 900);
    applyTheme(false);
    const grid = document.createElement("div");
    grid.style.display = "grid";
    grid.style.gridTemplateColumns = "repeat(2, minmax(0, 1fr))";
    grid.style.gap = "8px";
    grid.style.width = "520px";
    grid.style.margin = "8px";
    const cards: MeltemRoomCard[] = [];
    for (const name of ["Wohnzimmer", "Schlafzimmer"]) {
      const c = document.createElement("mv-browser-room-card") as MeltemRoomCard;
      c.setConfig({ unit: "slave_2", layout: "tile", kpi_mode: "overview" });
      c.hass = {
        language: "de",
        callWS: vi.fn(async () => ({
          ...SAMPLE_ROOM,
          name,
          write_status: null,
          alerts: [],
        })) as unknown as HomeAssistant["callWS"],
        callService: vi.fn(async () => {}) as unknown as HomeAssistant["callService"],
      };
      grid.appendChild(c);
      cards.push(c);
    }
    document.body.appendChild(grid);
    for (const c of cards) {
      await vi.waitFor(() => {
        expect(c.shadowRoot?.querySelector(".mv-room-card.is-tile")).not.toBeNull();
      });
      await c.updateComplete;
      const hc = c.shadowRoot!.querySelector("ha-card") as HTMLElement;
      expect(hc.scrollWidth).toBeLessThanOrEqual(hc.clientWidth + 1);
    }
    const r0 = cards[0].shadowRoot!.querySelector("ha-card")!.getBoundingClientRect();
    const r1 = cards[1].shadowRoot!.querySelector("ha-card")!.getBoundingClientRect();
    expect(Math.abs(r0.top - r1.top)).toBeLessThanOrEqual(1);
    expect(Math.abs(r0.height - r1.height)).toBeLessThanOrEqual(1);
    grid.remove();

    // Transient write status (idle -> pending -> idle) causes 0 px vertical CLS on tile slider.
    await page.viewport(360, 900);
    let pushTile!: (p: RoomOverviewPayload) => void;
    const clsTileWrap = document.createElement("div");
    clsTileWrap.style.width = "344px";
    clsTileWrap.style.margin = "8px";
    const clsTile = document.createElement("mv-browser-room-card") as MeltemRoomCard;
    clsTile.setConfig({ unit: "slave_2", layout: "tile", kpi_mode: "overview" });
    clsTile.hass = {
      language: "de",
      connection: {
        subscribeMessage: vi.fn(async (cb) => {
          pushTile = cb as (p: RoomOverviewPayload) => void;
          pushTile({ ...SAMPLE_ROOM, write_status: null, operation_mode: "manual", alerts: [] });
          return () => {};
        }) as unknown as NonNullable<HomeAssistant["connection"]>["subscribeMessage"],
      },
      callWS: vi.fn(async () => SAMPLE_ROOM) as unknown as HomeAssistant["callWS"],
      callService: vi.fn(async () => {}) as unknown as HomeAssistant["callService"],
    };
    clsTileWrap.appendChild(clsTile);
    document.body.appendChild(clsTileWrap);
    await vi.waitFor(() => {
      expect(clsTile.shadowRoot?.querySelector(".mv-tile-slider")).not.toBeNull();
    });
    await clsTile.updateComplete;
    const tileSliderEl = clsTile.shadowRoot!.querySelector<HTMLElement>(".mv-tile-slider")!;
    const sliderBaseTop = tileSliderEl.getBoundingClientRect().top;
    pushTile({ ...SAMPLE_ROOM, write_status: "pending", operation_mode: "manual", alerts: [] });
    await clsTile.updateComplete;
    expect(Math.abs(tileSliderEl.getBoundingClientRect().top - sliderBaseTop)).toBeLessThanOrEqual(
      1,
    );
    pushTile({ ...SAMPLE_ROOM, write_status: null, operation_mode: "manual", alerts: [] });
    await clsTile.updateComplete;
    expect(Math.abs(tileSliderEl.getBoundingClientRect().top - sliderBaseTop)).toBeLessThanOrEqual(
      1,
    );
    clsTileWrap.remove();
  });

  it("meltem-house-control-card renders without overflow at 360px, 412px, 680px, 860px & 1280px (incl. desktop 2-zone split, outdoor chip, full-width drawers, incomplete tooltip, Escape, and RTL)", async () => {
    const callService = vi.fn(async () => {});
    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, true, false],
      [360, false, true],
      [412, false, false],
      [680, false, false],
      [860, false, false],
      [910, false, false],
      [1280, false, false],
      [1280, true, false],
      [1280, false, true],
    ] as const) {
      await page.viewport(width, 900);
      applyTheme(dark);
      const wrap = document.createElement("div");
      wrap.style.width = `${width - 16}px`;
      wrap.style.margin = "8px";
      if (rtl) wrap.dir = "rtl";
      const card = document.createElement("mv-browser-house-card") as MeltemHouseControlCard;
      card.setConfig({
        show_header: true,
        cross_ventilation_path: "cross-ventilation",
        room_navigation_enabled: true,
      });
      card.hass = {
        language: "de",
        callWS: vi.fn(async () => SAMPLE_HOUSE) as unknown as HomeAssistant["callWS"],
        callService: callService as unknown as HomeAssistant["callService"],
      };
      wrap.appendChild(card);
      document.body.appendChild(wrap);

      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".mv-cross-banner")).not.toBeNull();
      });
      await card.updateComplete;

      const haCard = card.shadowRoot?.querySelector("ha-card") as HTMLElement;
      expect(haCard.scrollWidth).toBeLessThanOrEqual(haCard.clientWidth + 1);

      // AP 3: Auto / Sensor quick-action button (partial state on 1/3 sensor units) & banner Sensor auto button
      const autoBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-preset-sensor");
      expect(autoBtn).not.toBeNull();
      expect(autoBtn?.getAttribute("aria-pressed")).toBe("mixed");
      expect(
        card.shadowRoot?.querySelector('.mv-cross-banner [data-action="return-sensor"]'),
      ).not.toBeNull();

      // Outdoor temperature chip renders in header beside online status pill
      expect(card.shadowRoot?.querySelector(".mv-house-header-end")?.textContent).toContain(
        "Außen 7,4",
      );

      // Responsive layout assertions: 2-zone desktop split at >= 860px, 2+1 flow strip at <= 480px
      const kpisEl = card.shadowRoot?.querySelector(".mv-house-kpis") as HTMLElement;
      const actionsEl = card.shadowRoot?.querySelector(".mv-actions-block") as HTMLElement;
      const flowCells = Array.from(
        card.shadowRoot?.querySelectorAll<HTMLElement>(".mv-flow-cell") ?? [],
      );
      expect(flowCells.length).toBe(3);
      const kpisRect = kpisEl.getBoundingClientRect();
      const actionsRect = actionsEl.getBoundingClientRect();
      const supplyRect = flowCells[0].getBoundingClientRect();
      const balanceRect = flowCells[2].getBoundingClientRect();

      if (width >= 900) {
        // Wide desktop (>= 860px card content box): telemetry and controls sit side by side,
        // and all 3 flow cells stay on one horizontal row (named @container prevents split-edge collapse).
        if (rtl) {
          expect(actionsRect.right).toBeLessThanOrEqual(kpisRect.left + 1);
        } else {
          expect(kpisRect.right).toBeLessThanOrEqual(actionsRect.left + 1);
        }
        expect(Math.abs(supplyRect.top - balanceRect.top)).toBeLessThanOrEqual(2);
      } else if (width <= 480) {
        // Mobile / 1-column: balance cell wraps cleanly to row 2 below supply & extract.
        expect(balanceRect.top).toBeGreaterThanOrEqual(supplyRect.bottom - 1);
        expect(actionsRect.top).toBeGreaterThanOrEqual(kpisRect.bottom - 1);
      }

      // HS-8: Cross-vent link meets >= 24px (28px) WCAG 2.5.8 touch target floor
      const cvLink = card.shadowRoot?.querySelector(".mv-house-cv-link") as HTMLElement | null;
      expect(cvLink).not.toBeNull();
      if (cvLink) {
        expect(cvLink.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
      }

      // HS-11: Balance track center tick & active fill stay cleanly bounded in both LTR and RTL
      const track = card.shadowRoot?.querySelector(".mv-balance-track") as HTMLElement | null;
      const center = card.shadowRoot?.querySelector(".mv-balance-center") as HTMLElement | null;
      const fill = card.shadowRoot?.querySelector(".mv-balance-fill") as HTMLElement | null;
      if (track && center) {
        const trackRect = track.getBoundingClientRect();
        const centerRect = center.getBoundingClientRect();
        const trackMid = trackRect.left + trackRect.width / 2;
        const centerMid = centerRect.left + centerRect.width / 2;
        expect(Math.abs(centerMid - trackMid)).toBeLessThanOrEqual(1.5);
        if (fill) {
          const fillRect = fill.getBoundingClientRect();
          expect(fillRect.left).toBeGreaterThanOrEqual(trackRect.left - 1);
          expect(fillRect.right).toBeLessThanOrEqual(trackRect.right + 1);
        }
      }

      // Expand All Off inline confirm bar (full width below main band), verify zero overflow, and dismiss via Escape
      const allOffBtn = card.shadowRoot?.querySelector(".mv-preset-off") as HTMLButtonElement;
      allOffBtn.click();
      await card.updateComplete;
      expect(haCard.scrollWidth).toBeLessThanOrEqual(haCard.clientWidth + 1);
      const confirmBar = card.shadowRoot?.querySelector<HTMLElement>(".mv-confirm-bar");
      expect(confirmBar).not.toBeNull();
      if (width >= 900 && confirmBar) {
        expect(confirmBar.getBoundingClientRect().width).toBeGreaterThan(actionsRect.width);
      }
      confirmBar?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();

      // Expand Custom slider panel (full width below main band), verify zero overflow, and dismiss via Escape
      const customBtn = card.shadowRoot?.querySelector(".mv-preset-custom") as HTMLButtonElement;
      customBtn.click();
      await card.updateComplete;
      expect(haCard.scrollWidth).toBeLessThanOrEqual(haCard.clientWidth + 1);
      const customPanel = card.shadowRoot?.querySelector<HTMLElement>(".mv-custom-panel");
      expect(customPanel).not.toBeNull();
      if (width >= 900 && customPanel) {
        expect(customPanel.getBoundingClientRect().width).toBeGreaterThan(actionsRect.width);
      }
      customPanel?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(".mv-custom-panel")).toBeNull();

      wrap.remove();
    }

    // Incomplete totals + open tooltip at 360px must not overflow
    await page.viewport(360, 900);
    applyTheme(false);
    const wrap = document.createElement("div");
    wrap.style.width = "344px";
    wrap.style.margin = "8px";
    const card = document.createElement("mv-browser-house-card") as MeltemHouseControlCard;
    card.setConfig({ show_header: true, cross_ventilation_path: "cross-ventilation" });
    card.hass = {
      language: "de",
      callWS: vi.fn(async () => ({
        ...SAMPLE_HOUSE,
        totals_complete: false,
        total_supply_air_flow: null,
        total_extract_air_flow: null,
        total_airflow_balance: null,
        unknown_units: ["Bad"],
      })) as unknown as HomeAssistant["callWS"],
      callService: callService as unknown as HomeAssistant["callService"],
    };
    wrap.appendChild(card);
    document.body.appendChild(wrap);
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-incomplete-wrap mv-tooltip")).not.toBeNull();
    });
    const tipTrigger = card.shadowRoot
      ?.querySelector(".mv-incomplete-wrap mv-tooltip")
      ?.shadowRoot?.querySelector("button") as HTMLButtonElement | null;
    tipTrigger?.click();
    await card.updateComplete;
    const haCard = card.shadowRoot?.querySelector("ha-card") as HTMLElement;
    expect(haCard.scrollWidth).toBeLessThanOrEqual(haCard.clientWidth + 1);
    wrap.remove();
  });

  it("meltem-cross-ventilation-card renders without overflow at 360px, 480px, 760px & 1280px in Light, Dark, and RTL with valid switch bounds & focus ring", async () => {
    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, true, false],
      [360, false, true],
      [480, false, false],
      [760, false, false],
      [1280, false, false],
    ] as const) {
      await page.viewport(width, 960);
      applyTheme(dark);
      const wrap = document.createElement("div");
      wrap.style.width = `${width - 16}px`;
      wrap.style.margin = "8px";
      if (rtl) wrap.dir = "rtl";
      const card = document.createElement(
        "mv-browser-cross-vent-card",
      ) as MeltemCrossVentilationCard;
      card.setConfig({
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
      });
      card.hass = {
        language: "de",
        callWS: vi.fn(async () => SAMPLE_CROSS_VENT) as unknown as HomeAssistant["callWS"],
        callService: vi.fn(async () => {}) as unknown as HomeAssistant["callService"],
      };
      wrap.appendChild(card);
      document.body.appendChild(wrap);

      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".mv-cv-preview")).not.toBeNull();
      });
      await card.updateComplete;

      // Apply preset to exercise capacity warning + quick-fix wrapping + preview pills & arrow at 360px & RTL
      (card.shadowRoot?.querySelector(".mv-cv-preset-btn") as HTMLButtonElement | null)?.click();
      await card.updateComplete;

      // Verify persistent empty live region collapses to 0px height
      const emptyBanner = card.shadowRoot?.querySelector<HTMLElement>(
        ".mv-cv-live-region.is-empty",
      );
      if (emptyBanner) {
        expect(emptyBanner.getBoundingClientRect().height).toBeLessThanOrEqual(0.5);
      }

      // Open balance tooltip and verify zero horizontal overflow at 360px
      const tipTrigger = card.shadowRoot
        ?.querySelector(".mv-cv-balance-wrap mv-tooltip")
        ?.shadowRoot?.querySelector<HTMLButtonElement>("button.mv-tip-btn");
      tipTrigger?.click();
      await card.updateComplete;

      // Verify switch thumb stays strictly inside its track in both ON and OFF states in LTR and RTL (CV-6)
      const balanceBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-balance-btn");
      const track = card.shadowRoot?.querySelector<HTMLElement>(".mv-cv-switch-track");
      const thumb = card.shadowRoot?.querySelector<HTMLElement>(".mv-cv-switch-thumb");
      expect(balanceBtn).not.toBeNull();
      expect(track).not.toBeNull();
      expect(thumb).not.toBeNull();
      const assertThumbInsideTrack = (): void => {
        if (!track || !thumb) return;
        const trackRect = track.getBoundingClientRect();
        const thumbRect = thumb.getBoundingClientRect();
        expect(thumbRect.left).toBeGreaterThanOrEqual(trackRect.left - 0.5);
        expect(thumbRect.right).toBeLessThanOrEqual(trackRect.right + 0.5);
      };
      assertThumbInsideTrack();
      balanceBtn?.click();
      await card.updateComplete;
      await new Promise((r) => setTimeout(r, 200));
      assertThumbInsideTrack();
      balanceBtn?.click();
      await card.updateComplete;

      // Verify keyboard :focus-visible outline renders visibly on <mv-airflow-slider>
      if (width === 760 && !rtl) {
        const lastRoleBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(
          '[data-unit-key="slave_4"] .role-extract',
        );
        lastRoleBtn?.focus();
        await userEvent.tab();
        const trackShell = card.shadowRoot
          ?.querySelector("mv-airflow-slider")
          ?.shadowRoot?.querySelector<HTMLElement>(".mv-track-shell");
        expect(trackShell).not.toBeNull();
        if (trackShell) {
          expect(getComputedStyle(trackShell).outlineStyle).not.toBe("none");
        }
      }

      if (rtl) {
        const arrow = card.shadowRoot?.querySelector<HTMLElement>(".mv-cv-preview-arrow");
        expect(arrow).not.toBeNull();
        if (arrow) {
          expect(getComputedStyle(arrow).transform).toBe("matrix(-1, 0, 0, 1, 0, 0)");
        }
      }

      const haCard = card.shadowRoot?.querySelector("ha-card") as HTMLElement;
      expect(card.shadowRoot?.querySelector(".mv-cv-sensor-btn")).not.toBeNull();
      expect(haCard.scrollWidth).toBeLessThanOrEqual(haCard.clientWidth + 1);
      wrap.remove();
    }
  });

  it("meltem-cross-ventilation-card suggestions and saved favorites fit cleanly across 360px & 1280px in Light, Dark, and RTL", async () => {
    const summerAqPayload: CrossVentilationPayload = {
      ...SAMPLE_CROSS_VENT,
      entry_id: "browser_ap7",
      outdoor_air_temperature: 17.4,
      active_cross_ventilation: {
        active: false,
        supply_units: [],
        extract_units: [],
        supply_flow: 0,
        extract_flow: 0,
      },
      units: [
        {
          ...SAMPLE_CROSS_VENT.units[0],
          key: "slave_2",
          name: "Wohnzimmer",
          extract_air_temperature: 25.6,
          humidity_extract_air: 49,
          co2_extract_air: 680,
          supply_air_flow: 35,
          extract_air_flow: 35,
        },
        {
          ...SAMPLE_CROSS_VENT.units[1],
          key: "slave_3",
          name: "Schlafzimmer",
          extract_air_temperature: 22.4,
          humidity_extract_air: 51,
          co2_extract_air: 1180,
          supply_air_flow: 35,
          extract_air_flow: 35,
        },
        {
          ...SAMPLE_CROSS_VENT.units[2],
          key: "slave_4",
          name: "Bad",
          extract_air_temperature: 22.9,
          humidity_extract_air: 72,
          co2_extract_air: null,
          supply_air_flow: 35,
          extract_air_flow: 35,
        },
      ],
    };

    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, true, false],
      [360, false, true],
      [1280, false, false],
    ] as const) {
      window.localStorage.clear();
      await page.viewport(width, 960);
      applyTheme(dark);
      const wrap = document.createElement("div");
      wrap.style.width = `${width - 16}px`;
      wrap.style.margin = "8px";
      if (rtl) wrap.dir = "rtl";
      const callService = vi.fn(async () => {});
      const card = document.createElement(
        "mv-browser-cross-vent-card",
      ) as MeltemCrossVentilationCard;
      card.setConfig({
        show_header: true,
        presets: [
          {
            name: "Standard-Preset",
            supply_units: ["slave_3"],
            extract_units: ["slave_2"],
            airflow: 35,
            balance_airflow: true,
          },
        ],
      });
      card.hass = {
        language: "de",
        callWS: vi.fn(async () => summerAqPayload) as unknown as HomeAssistant["callWS"],
        callService: callService as unknown as HomeAssistant["callService"],
      };
      wrap.appendChild(card);
      document.body.appendChild(wrap);

      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelectorAll(".mv-cv-suggestion-btn")).toHaveLength(2);
      });
      await card.updateComplete;

      // Apply smart suggestion -> populates draft only without calling any HA service
      card.shadowRoot
        ?.querySelector<HTMLButtonElement>('[data-suggestion-kind="summer_cooling"]')
        ?.click();
      await card.updateComplete;
      expect(callService).not.toHaveBeenCalled();

      // Open inline save bar and verify 0px overflow while open
      card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-save-trigger")?.click();
      await card.updateComplete;
      const haCard = card.shadowRoot?.querySelector("ha-card") as HTMLElement;
      expect(card.shadowRoot?.querySelector(".mv-cv-save-bar")).not.toBeNull();
      expect(haCard.scrollWidth).toBeLessThanOrEqual(haCard.clientWidth + 1);

      // Save favorite and verify WCAG >= 24px touch targets + RTL mirroring + 0px overflow
      card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-save-confirm")?.click();
      await card.updateComplete;

      const favApply = card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-fav-apply");
      const favDelete = card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-fav-delete");
      expect(favApply).not.toBeNull();
      expect(favDelete).not.toBeNull();
      if (favApply && favDelete) {
        const applyR = favApply.getBoundingClientRect();
        const delR = favDelete.getBoundingClientRect();
        expect(applyR.height).toBeGreaterThanOrEqual(24);
        expect(delR.height).toBeGreaterThanOrEqual(24);
        expect(delR.width).toBeGreaterThanOrEqual(24);
        if (rtl) {
          expect(delR.right).toBeLessThanOrEqual(applyR.left + 1);
        } else {
          expect(applyR.right).toBeLessThanOrEqual(delR.left + 1);
        }
      }

      expect(haCard.scrollWidth).toBeLessThanOrEqual(haCard.clientWidth + 1);

      // Delete favorite and verify cleanup
      favDelete?.click();
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(".mv-cv-fav-pill")).toBeNull();

      wrap.remove();
    }
    window.localStorage.clear();
  });

  it("meltem-heat-recovery-card SVG schematic fits cleanly at 360px, 440px, 460px, 760px & 1280px in Light, Dark, and RTL", async () => {
    const sampleHrvRoom: RoomOverviewPayload = {
      ...SAMPLE_ROOM,
      entities: {
        ...SAMPLE_ROOM.entities,
        outdoor_air_temperature: "sensor.living_outdoor",
        supply_air_temperature: "sensor.living_supply_temp",
        exhaust_temperature: "sensor.living_exhaust_temp",
        heat_recovery_efficiency: "sensor.living_hrv",
        dehumidification_possible: "binary_sensor.living_dehum",
      },
    };
    const scenarios = [
      {
        width: 360,
        hostWidth: 344,
        dark: false,
        rtl: false,
        expectNarrow: true,
        payload: sampleHrvRoom,
      },
      {
        width: 360,
        hostWidth: 344,
        dark: true,
        rtl: false,
        expectNarrow: true,
        payload: sampleHrvRoom,
      },
      // HRV-1 dead-zone test: 440px host width -> ha-card content box ~408px <= 420px -> narrow SVG + 2-col grid.
      {
        width: 460,
        hostWidth: 440,
        dark: false,
        rtl: false,
        expectNarrow: true,
        payload: sampleHrvRoom,
      },
      // Just above 420px content box: 460px host -> ~428px content box -> wide SVG + 3-col grid.
      {
        width: 480,
        hostWidth: 460,
        dark: false,
        rtl: false,
        expectNarrow: false,
        payload: sampleHrvRoom,
      },
      // HRV-4 RTL mirroring test (wide + narrow)
      {
        width: 760,
        hostWidth: 744,
        dark: false,
        rtl: true,
        expectNarrow: false,
        payload: sampleHrvRoom,
      },
      {
        width: 360,
        hostWidth: 344,
        dark: false,
        rtl: true,
        expectNarrow: true,
        payload: sampleHrvRoom,
      },
      // HRV-9 narrow 2-column KPI & wide 4-KPI layout with German "Nicht möglich" + "+10,5 g/m³"
      {
        width: 400,
        hostWidth: 384,
        dark: false,
        rtl: false,
        expectNarrow: true,
        payload: {
          ...sampleHrvRoom,
          dehumidification_possible: false,
          absolute_humidity_supply_air: 18.2,
          absolute_humidity_extract_air: 7.7,
        },
      },
      {
        width: 1280,
        hostWidth: 1264,
        dark: false,
        rtl: false,
        expectNarrow: false,
        payload: {
          ...sampleHrvRoom,
          dehumidification_possible: false,
          absolute_humidity_supply_air: 18.2,
          absolute_humidity_extract_air: 7.7,
          heat_recovery_power_w: 240,
          heat_recovery_energy_kwh: 18.4,
          heat_loss_power_w: 65,
          heat_loss_energy_kwh: 4.2,
        },
      },
    ];

    for (const sc of scenarios) {
      await page.viewport(sc.width, 960);
      applyTheme(sc.dark);
      const wrap = document.createElement("div");
      wrap.style.width = `${sc.hostWidth}px`;
      wrap.style.margin = "8px";
      if (sc.rtl) wrap.dir = "rtl";
      const card = document.createElement("mv-browser-hrv-card") as MeltemHeatRecoveryCard;
      card.setConfig({ unit: "slave_2", show_header: true });
      card.hass = {
        language: "de",
        callWS: vi.fn(async () => sc.payload) as unknown as HomeAssistant["callWS"],
      };
      wrap.appendChild(card);
      document.body.appendChild(wrap);

      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".mv-hrv-svg")).not.toBeNull();
      });
      // Wait for ResizeObserver / layout sync
      await vi.waitFor(() => {
        const svgEl = card.shadowRoot?.querySelector(".mv-hrv-svg");
        expect(svgEl?.classList.contains("is-narrow")).toBe(sc.expectNarrow);
      });
      await card.updateComplete;

      const svg = card.shadowRoot?.querySelector(".mv-hrv-svg") as SVGElement;
      const rect = svg.getBoundingClientRect();
      expect(rect.width).toBeGreaterThan(80);
      expect(rect.height).toBeGreaterThan(40);
      expect(svg.getAttribute("viewBox")).toBe(sc.expectNarrow ? "0 0 260 96" : "0 0 180 132");

      // HRV-1: Verify SVG orientation matches active CSS Grid column count (2 cols narrow vs 3 cols wide).
      const schematic = card.shadowRoot?.querySelector(".mv-hrv-schematic") as HTMLElement;
      const gridCols = getComputedStyle(schematic).gridTemplateColumns.trim().split(/\s+/);
      expect(gridCols).toHaveLength(sc.expectNarrow ? 2 : 3);

      // HRV-4: Verify horizontal mirroring in RTL so paths connect to flipped grid columns.
      if (sc.rtl) {
        expect(getComputedStyle(svg).transform).toBe("matrix(-1, 0, 0, 1, 0, 0)");
      } else {
        expect(getComputedStyle(svg).transform).toBe("none");
      }

      // HRV-3: Dehumidification KPI tile is a full-tile button meeting >= 24px WCAG 2.5.8 target height.
      const dehumBtn = card.shadowRoot?.querySelector(
        ".mv-hrv-kpi-tile-wrap > button.mv-kpi-tile",
      ) as HTMLElement | null;
      expect(dehumBtn).not.toBeNull();
      if (dehumBtn) {
        expect(dehumBtn.getBoundingClientRect().height).toBeGreaterThanOrEqual(40);
      }

      const flowPaths = Array.from(card.shadowRoot?.querySelectorAll(".mv-hrv-stream-flow") ?? []);
      expect(flowPaths.length).toBe(2);
      for (const pathEl of flowPaths) {
        expect(pathEl).toBeInstanceOf(SVGPathElement);
      }
      const haCard = card.shadowRoot?.querySelector("ha-card") as HTMLElement;
      expect(haCard.scrollWidth).toBeLessThanOrEqual(haCard.clientWidth + 1);

      // Open HRV efficiency & dehumidification <mv-tooltip> popovers at 360px and verify zero overflow.
      if (sc.width === 360 && !sc.dark && !sc.rtl) {
        const tooltips = Array.from(card.shadowRoot?.querySelectorAll("mv-tooltip") ?? []);
        expect(tooltips.length).toBeGreaterThanOrEqual(2);
        for (const tip of tooltips) {
          const btn = tip.shadowRoot?.querySelector<HTMLButtonElement>("button.mv-tip-btn");
          btn?.click();
          await card.updateComplete;
          expect(haCard.scrollWidth).toBeLessThanOrEqual(haCard.clientWidth + 1);
          btn?.click();
          await card.updateComplete;
        }
      }

      wrap.remove();
    }

    // 3-column Climate & HRV desktop card widths (340–420px) with room nav + chart sync buttons & long room name
    for (const [hostWidth, dark] of [
      [340, false],
      [380, false],
      [400, true],
      [420, false],
    ] as const) {
      await page.viewport(1280, 960);
      applyTheme(dark);
      const wrap = document.createElement("div");
      wrap.style.width = `${hostWidth}px`;
      wrap.style.margin = "8px";
      const card = document.createElement("mv-browser-hrv-card") as MeltemHeatRecoveryCard;
      card.setConfig({
        unit: "slave_2",
        show_header: true,
        room_navigation_enabled: true,
        chart_sync_enabled: true,
      });
      card.hass = {
        language: "de",
        callWS: vi.fn(async () => ({
          ...sampleHrvRoom,
          name: "Schlafzimmer Obergeschoss",
        })) as unknown as HomeAssistant["callWS"],
      };
      wrap.appendChild(card);
      document.body.appendChild(wrap);

      await vi.waitFor(() => {
        const svgEl = card.shadowRoot?.querySelector(".mv-hrv-svg");
        expect(svgEl?.classList.contains("is-narrow")).toBe(true);
      });
      await card.updateComplete;

      const haCard = card.shadowRoot?.querySelector("ha-card") as HTMLElement;
      expect(haCard.scrollWidth).toBeLessThanOrEqual(haCard.clientWidth + 1);
      const navPill = card.shadowRoot?.querySelector<HTMLElement>("button.mv-hrv-unit-pill");
      const chartBtn = card.shadowRoot?.querySelector<HTMLElement>("button.mv-hrv-chart-btn");
      expect(navPill).not.toBeNull();
      expect(chartBtn).not.toBeNull();
      expect(navPill!.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
      expect(chartBtn!.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);

      wrap.remove();
    }
  });

  it("meltem-climate-chart-card renders SVG trends without overflow at 360px, 760px & 1280px (incl. RTL select chevron, scrubbing tooltip bounds, touch pin, 7d German X-axis, zero-CLS tab switch, legend tooltip, and house scope)", async () => {
    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    const sampleChartMeta: ClimateHistoryMetaPayload = {
      found: true,
      language: "de",
      server_now_utc: "2026-12-22T20:00:00Z",
      entry_id: "e1",
      scope: "room",
      unit_key: "slave_2",
      name: "Wohnzimmer",
      profile: "ii_fc",
      profile_label: "M-WRG-II (-FC)",
      available: true,
      operation_mode: "automatic",
      supports_humidity: true,
      supports_co2: true,
      supports_voc: false,
      supports_hrv: true,
      humidity_starting_point: 60,
      co2_starting_point: 800,
      entities: {
        supply_air_flow: "sensor.living_supply_flow",
        extract_air_flow: "sensor.living_extract_flow",
        extract_air_temperature: "sensor.living_extract_temp",
        supply_air_temperature: "sensor.living_supply_temp",
        outdoor_air_temperature: "sensor.living_outdoor_temp",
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
        co2_extract_air: 840,
        humidity_extract_air: 54,
        heat_recovery_efficiency: 87.3,
      },
      available_units: [
        {
          key: "slave_2",
          name: "Wohnzimmer",
          profile: "ii_fc",
          profile_label: "M-WRG-II (-FC)",
          supports_humidity: true,
          supports_co2: true,
          supports_voc: false,
          supports_hrv: true,
          available: true,
        },
        {
          key: "slave_3",
          name: "Bad",
          profile: "s_plain",
          profile_label: "M-WRG-S",
          supports_humidity: false,
          supports_co2: false,
          supports_voc: false,
          supports_hrv: false,
          available: true,
        },
      ],
      compare_units: [],
    };

    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, true, false],
      [360, false, true],
      [760, false, false],
      [1280, false, false],
    ] as const) {
      await page.viewport(width, 960);
      applyTheme(dark);
      let deferAirflow = false;
      const deferredAirflow: { resolve: ((val: Record<string, unknown>) => void) | null } = {
        resolve: null,
      };
      const wrap = document.createElement("div");
      wrap.style.width = `${width - 16}px`;
      wrap.style.margin = "8px";
      if (rtl) wrap.dir = "rtl";
      const card = document.createElement(
        "mv-browser-climate-chart-card",
      ) as MeltemClimateChartCard;
      card.setConfig({
        unit: "slave_2",
        default_metric: "temp",
        show_unit_selector: true,
        show_header: true,
      });
      card.hass = {
        language: "de",
        callWS: vi.fn(async (msg: Record<string, unknown>) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") {
            return sampleChartMeta;
          }
          if (msg.type === "recorder/statistics_during_period") {
            const ids = (msg.statistic_ids as string[]) ?? [];
            const out: Record<string, unknown[]> = {};
            for (const id of ids) {
              const v = id.includes("outdoor") ? 4.5 : id.includes("supply") ? 19.6 : 21.8;
              out[id] = [
                { start: nowMs - 6 * 86_400_000, mean: v - 1.5, min: v - 2, max: v },
                { start: nowMs - 3 * 86_400_000, mean: v - 0.5, min: v - 1, max: v + 0.5 },
                { start: nowMs - 3_600_000, mean: v, min: v - 0.5, max: v + 0.5 },
              ];
            }
            return out;
          }
          const ids = (msg.entity_ids as string[]) ?? [];
          if (deferAirflow && ids.some((id) => id.includes("flow"))) {
            return await new Promise<Record<string, unknown>>((resolve) => {
              deferredAirflow.resolve = resolve;
            });
          }
          const out: Record<string, unknown[]> = {};
          for (const id of ids) {
            const v = id.includes("outdoor") ? 4.5 : id.includes("supply") ? 19.6 : 21.8;
            out[id] = Array.from({ length: 12 }, (_, idx) => ({
              s: String((v - 1 + idx * 0.1).toFixed(1)),
              lu: (nowMs - (22 - idx * 2) * 3_600_000) / 1000,
            }));
          }
          return out;
        }) as unknown as HomeAssistant["callWS"],
      };
      wrap.appendChild(card);
      document.body.appendChild(wrap);

      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".mc-plot-svg")).not.toBeNull();
      });
      await card.updateComplete;

      const svg = card.shadowRoot?.querySelector(".mc-plot-svg") as SVGElement;
      const rect = svg.getBoundingClientRect();
      expect(rect.width).toBeGreaterThan(120);
      expect(rect.height).toBeGreaterThan(width >= 760 ? 200 : 100);
      const haCard = card.shadowRoot?.querySelector("ha-card") as HTMLElement;
      expect(haCard.scrollWidth).toBeLessThanOrEqual(haCard.clientWidth + 1);

      // Verify unit selector: 1-click pills on wide cards (<= 4 units), select with RTL chevron on narrow cards.
      if (width >= 760) {
        expect(card.shadowRoot?.querySelector(".mc-unit-pills")).not.toBeNull();
      } else {
        const unitSelect = card.shadowRoot?.querySelector<HTMLSelectElement>(
          "select.mv-select.mc-unit-select",
        );
        expect(unitSelect).not.toBeNull();
        if (unitSelect) {
          if (rtl) {
            expect(getComputedStyle(unitSelect).backgroundPositionX).toBe("11px");
          } else {
            expect(getComputedStyle(unitSelect).backgroundPositionX).not.toBe("11px");
          }
        }
      }

      // Narrow (< 480px) uses docked scrub bar above plot; wide uses floating tooltip strictly inside .mc-plot-wrap.
      const plotWrap = card.shadowRoot?.querySelector(".mc-plot-wrap") as HTMLElement;
      const plotRect = plotWrap.getBoundingClientRect();
      for (const frac of [0.1, 0.4, 0.56, 0.9]) {
        plotWrap.dispatchEvent(
          new PointerEvent("pointermove", {
            clientX: plotRect.left + plotRect.width * frac,
            pointerType: "mouse",
            bubbles: true,
          }),
        );
        await card.updateComplete;
        if (width < 480) {
          expect(card.shadowRoot?.querySelector(".mc-scrub-dock")).not.toBeNull();
          expect(card.shadowRoot?.querySelector(".mc-tooltip")).toBeNull();
        } else {
          const tip = card.shadowRoot?.querySelector(".mc-tooltip") as HTMLElement | null;
          expect(tip).not.toBeNull();
          if (tip) {
            const tipRect = tip.getBoundingClientRect();
            expect(tipRect.left).toBeGreaterThanOrEqual(plotRect.left - 0.5);
            expect(tipRect.right).toBeLessThanOrEqual(plotRect.right + 0.5);
          }
        }
        expect(haCard.scrollWidth).toBeLessThanOrEqual(haCard.clientWidth + 1);
      }

      // CC-4: Touch tap pins readout across pointerleave and dismisses on outside tap.
      const scrubSelector = width < 480 ? ".mc-scrub-dock" : ".mc-tooltip";
      plotWrap.dispatchEvent(
        new PointerEvent("pointerdown", {
          clientX: plotRect.left + plotRect.width * 0.4,
          pointerType: "touch",
          bubbles: true,
        }),
      );
      plotWrap.dispatchEvent(
        new PointerEvent("pointerleave", { pointerType: "touch", bubbles: true }),
      );
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(scrubSelector)).not.toBeNull();
      document.body.dispatchEvent(
        new PointerEvent("pointerdown", { bubbles: true, composed: true }),
      );
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(scrubSelector)).toBeNull();

      // CC-14 & CC-15: Open legend tooltip at 360px -> contextual aria-label and zero horizontal overflow.
      if (width === 360 && !dark && !rtl) {
        const tipEl = card.shadowRoot?.querySelector(".mc-legend mv-tooltip");
        const tipBtn = tipEl?.shadowRoot?.querySelector("button") as HTMLButtonElement | null;
        expect(tipBtn?.getAttribute("aria-label")).not.toBe("Info");
        tipBtn?.click();
        await card.updateComplete;
        expect(haCard.scrollWidth).toBeLessThanOrEqual(haCard.clientWidth + 1);
        tipBtn?.click();
        await card.updateComplete;

        // CC-13: Zero-CLS stale stage while switching metric tab.
        const heightBefore = haCard.getBoundingClientRect().height;
        deferAirflow = true;
        const airflowTab = card.shadowRoot?.querySelector("#mc-tab-airflow") as HTMLButtonElement;
        airflowTab.click();
        await card.updateComplete;
        expect(card.shadowRoot?.querySelector(".mc-chart-stage.is-stale")).not.toBeNull();
        expect(Math.abs(haCard.getBoundingClientRect().height - heightBefore)).toBeLessThanOrEqual(
          1,
        );
        deferredAirflow.resolve?.({
          "sensor.living_supply_flow": [{ s: "40", lu: (nowMs - 1_800_000) / 1000 }],
          "sensor.living_extract_flow": [{ s: "40", lu: (nowMs - 1_800_000) / 1000 }],
        });
        await vi.waitFor(() => {
          expect(card.shadowRoot?.querySelector(".mc-chart-stage.is-stale")).toBeNull();
        });
      }

      // CC-17: 7d German mode has zero overflow and non-overlapping visible X-axis labels at both 360px and 760px.
      const rangeBtns = Array.from(
        card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mc-ranges .mv-seg-btn") ?? [],
      );
      rangeBtns[2].click();
      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".mc-chart-stage.is-stale")).toBeNull();
        expect(rangeBtns[2].getAttribute("aria-pressed")).toBe("true");
      });
      await card.updateComplete;
      expect(haCard.scrollWidth).toBeLessThanOrEqual(haCard.clientWidth + 1);
      const visibleXLbls = Array.from(
        card.shadowRoot?.querySelectorAll<HTMLElement>(".mc-x-lbl") ?? [],
      ).filter((lbl) => getComputedStyle(lbl).display !== "none");
      expect(visibleXLbls.length).toBeGreaterThanOrEqual(2);
      for (let i = 0; i < visibleXLbls.length - 1; i += 1) {
        const curr = visibleXLbls[i].getBoundingClientRect();
        const next = visibleXLbls[i + 1].getBoundingClientRect();
        expect(curr.right).toBeLessThanOrEqual(next.left + 1);
      }

      wrap.remove();
    }

    // CC-15 & CC-16: House scope unavailable alert renders cleanly at 360px without overflow.
    await page.viewport(360, 960);
    applyTheme(false);
    const houseWrap = document.createElement("div");
    houseWrap.style.width = "344px";
    houseWrap.style.margin = "8px";
    const houseCard = document.createElement(
      "mv-browser-climate-chart-card",
    ) as MeltemClimateChartCard;
    houseCard.setConfig({ scope: "house", show_header: true });
    houseCard.hass = {
      language: "de",
      callWS: vi.fn(async (msg: Record<string, unknown>) => {
        if (msg.type === "meltem_ventilation/climate_history_meta") {
          return {
            ...sampleChartMeta,
            scope: "house" as const,
            unit_key: null,
            name: "Gesamtlüftung",
            available: false,
            supports_humidity: false,
            supports_co2: false,
            supports_hrv: false,
            entities: {
              supply_air_flow: "sensor.gw_supply",
              extract_air_flow: "sensor.gw_extract",
            },
            live: { supply_air_flow: null, extract_air_flow: null },
          };
        }
        return {};
      }) as unknown as HomeAssistant["callWS"],
    };
    houseWrap.appendChild(houseCard);
    document.body.appendChild(houseWrap);
    await vi.waitFor(() => {
      expect(houseCard.shadowRoot?.querySelector(".mv-alert-row-title")?.textContent).toContain(
        "Alle Geräte sind derzeit nicht verfügbar",
      );
    });
    const houseHaCard = houseCard.shadowRoot?.querySelector("ha-card") as HTMLElement;
    expect(houseHaCard.scrollWidth).toBeLessThanOrEqual(houseHaCard.clientWidth + 1);
    houseWrap.remove();
  });

  it("meltem-unit-settings-card renders curves, steppers, SVG floor, and focus ring cleanly across viewports", async () => {
    const sampleUnitSettings: UnitSettingsPayload = {
      found: true,
      language: "de",
      server_now_utc: "2026-12-22T20:00:00Z",
      entry_id: "e1",
      unit_key: "slave_2",
      device_id: "dev_2",
      device_url: "/config/devices/device/dev_2",
      name: "Wohnzimmer",
      profile: "ii_fc",
      profile_label: "M-WRG-II (-FC)",
      max_airflow: 100,
      available: true,
      operation_mode: "automatic",
      control_settings_available: true,
      supports_humidity_control: true,
      supports_co2_control: true,
      humidity_extract_air: 64,
      co2_extract_air: 890,
      humidity_settings: [
        {
          key: "humidity_starting_point",
          entity_id: "number.living_h_start",
          enabled: true,
          value: 60,
          min_value: 40,
          max_value: 80,
          step: 1,
          unit: "%",
          write_status: "confirmed",
          write_status_detail: null,
        },
        {
          key: "humidity_min_level",
          entity_id: "number.living_h_min",
          enabled: true,
          value: 20,
          min_value: 0,
          max_value: 100,
          step: 10,
          unit: "%",
          write_status: null,
          write_status_detail: null,
        },
        {
          key: "humidity_max_level",
          entity_id: "number.living_h_max",
          enabled: true,
          value: 70,
          min_value: 10,
          max_value: 100,
          step: 10,
          unit: "%",
          write_status: null,
          write_status_detail: null,
        },
      ],
      co2_settings: [
        {
          key: "co2_starting_point",
          entity_id: "number.living_c_start",
          enabled: true,
          value: 800,
          min_value: 500,
          max_value: 1200,
          step: 1,
          unit: "ppm",
          write_status: null,
          write_status_detail: null,
        },
        {
          key: "co2_min_level",
          entity_id: "number.living_c_min",
          enabled: true,
          value: 20,
          min_value: 0,
          max_value: 100,
          step: 10,
          unit: "%",
          write_status: null,
          write_status_detail: null,
        },
        {
          key: "co2_max_level",
          entity_id: "number.living_c_max",
          enabled: true,
          value: 80,
          min_value: 10,
          max_value: 100,
          step: 10,
          unit: "%",
          write_status: null,
          write_status_detail: null,
        },
      ],
      external_input_enabled: false,
      external_input_settings: [
        {
          key: "external_input_level",
          entity_id: null,
          enabled: false,
          value: null,
          min_value: 10,
          max_value: 100,
          step: 10,
          unit: "%",
          write_status: null,
          write_status_detail: null,
        },
        {
          key: "external_input_on_delay",
          entity_id: null,
          enabled: false,
          value: null,
          min_value: 0,
          max_value: 240,
          step: 1,
          unit: "min",
          write_status: null,
          write_status_detail: null,
        },
        {
          key: "external_input_run_on",
          entity_id: null,
          enabled: false,
          value: null,
          min_value: 0,
          max_value: 240,
          step: 1,
          unit: "min",
          write_status: null,
          write_status_detail: null,
        },
      ],
      entities: {},
    };

    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, true, false],
      [360, false, true],
      [480, false, false],
      [760, false, false],
      [840, false, false],
      [840, false, true],
      [1000, false, false],
      [1280, false, false],
    ] as const) {
      await page.viewport(width, 960);
      applyTheme(dark);
      const wrap = document.createElement("div");
      wrap.style.width = `${width - 16}px`;
      wrap.style.margin = "8px";
      if (rtl) wrap.dir = "rtl";
      const card = document.createElement(
        "mv-browser-unit-settings-card",
      ) as MeltemUnitSettingsCard;
      card.setConfig({ unit: "slave_2", show_header: true });
      card.hass = {
        language: "de",
        callWS: vi.fn(async () => sampleUnitSettings) as unknown as HomeAssistant["callWS"],
      };
      wrap.appendChild(card);
      document.body.appendChild(wrap);

      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelectorAll(".us-disclosure-btn")).toHaveLength(3);
      });
      await card.updateComplete;

      // Default collapsed state: curves stay compact with zero horizontal overflow across all buttons & card.
      const haCard = card.shadowRoot?.querySelector("ha-card") as HTMLElement;
      expect(card.shadowRoot?.querySelectorAll(".us-curve-svg")).toHaveLength(0);
      expect(haCard.scrollWidth).toBeLessThanOrEqual(haCard.clientWidth + 1);
      for (const btn of Array.from(
        card.shadowRoot?.querySelectorAll<HTMLElement>(".us-disclosure-btn") ?? [],
      )) {
        expect(btn.scrollWidth).toBeLessThanOrEqual(btn.clientWidth + 1);
      }
      const collapsedHeight = haCard.getBoundingClientRect().height;

      // Expand both curves and external input, then trigger dirty save bar to verify zero overflow in worst-case state.
      for (const btn of Array.from(
        card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".us-disclosure-btn") ?? [],
      )) {
        btn.click();
      }
      await card.updateComplete;
      expect(card.shadowRoot?.querySelectorAll(".us-curve-svg")).toHaveLength(2);
      expect(haCard.getBoundingClientRect().height).toBeGreaterThan(collapsedHeight + 150);
      card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".us-step-btn")[1]?.click();
      await card.updateComplete;

      const svg = card.shadowRoot?.querySelector(".us-curve-svg") as SVGSVGElement;
      const rect = svg.getBoundingClientRect();
      expect(rect.width).toBeGreaterThan(120);
      expect(rect.height).toBeGreaterThan(40);

      // Verify SVG text stays >= 12px effective rendered size even on 360px mobile.
      const svgLabel = card.shadowRoot?.querySelector(".us-svg-level") as SVGTextElement | null;
      expect(svgLabel).not.toBeNull();
      if (svgLabel) {
        const vbWidth = svg.viewBox.baseVal.width || 300;
        const vbHeight = svg.viewBox.baseVal.height || 128;
        const scale = Math.min(rect.width / vbWidth, rect.height / vbHeight);
        const cssFontSize = Number.parseFloat(getComputedStyle(svgLabel).fontSize);
        expect(cssFontSize * scale).toBeGreaterThanOrEqual(12);
      }

      // Verify zero horizontal overflow on ha-card AND every individual field & stepper (US-5).
      expect(haCard.scrollWidth).toBeLessThanOrEqual(haCard.clientWidth + 1);
      for (const el of Array.from(
        card.shadowRoot?.querySelectorAll<HTMLElement>(".us-field, .us-stepper") ?? [],
      )) {
        expect(el.scrollWidth).toBeLessThanOrEqual(el.clientWidth + 1);
      }

      // At 840px (2-col curves), each .us-section is < 480px so .us-fields-grid must stack 1+2 (not crush 3 cols).
      if (width === 840) {
        const grid = card.shadowRoot?.querySelector(".us-fields-grid") as HTMLElement | null;
        expect(grid).not.toBeNull();
        if (grid) {
          const cols = getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/);
          expect(cols).toHaveLength(2);
        }
      }

      // Keyboard Tab focus onto number input must show a visible focus ring on .us-num-wrap (US-7),
      // and .us-num-inner aligns value + unit on the same typographic baseline.
      const numInner = card.shadowRoot?.querySelector<HTMLElement>(".us-num-inner");
      expect(numInner).not.toBeNull();
      if (numInner) {
        expect(getComputedStyle(numInner).alignItems).toBe("baseline");
      }
      if (width === 760 && !dark) {
        const firstMinus = card.shadowRoot?.querySelector<HTMLButtonElement>(".us-step-btn");
        const firstWrap = card.shadowRoot?.querySelector<HTMLElement>(".us-num-wrap");
        expect(firstMinus).not.toBeNull();
        expect(firstWrap).not.toBeNull();
        if (firstMinus && firstWrap) {
          firstMinus.focus();
          await userEvent.tab();
          const style = getComputedStyle(firstWrap);
          expect(style.outlineStyle).not.toBe("none");
          expect(Number.parseFloat(style.outlineWidth)).toBeGreaterThanOrEqual(2);
        }
      }

      wrap.remove();
    }
  });

  it("meltem-filter-maintenance-card renders without overflow at 360px, 760px & 1280px in Light, Dark, and RTL", async () => {
    const sampleFilters: FilterMaintenancePayload = {
      found: true,
      language: "de",
      server_now_utc: "2026-12-22T20:00:00Z",
      entry_id: "e1",
      filters: [
        {
          unit_key: "slave_4",
          name: "Badezimmer",
          profile_label: "M-WRG-S (-F)",
          available: true,
          filter_change_due: true,
          days_until_filter_change: 0,
          operating_hours: 1940,
          fan_motor_hours: 1850,
          filter_entity_id: "binary_sensor.bath_filter",
          days_entity_id: "sensor.bath_days",
          operating_hours_entity_id: "sensor.bath_op",
          fan_motor_hours_entity_id: "sensor.bath_fan",
          navigation_path: "room-slave-4",
        },
        {
          unit_key: "slave_2",
          name: "Wohnzimmer",
          profile_label: "M-WRG-II (-FC)",
          available: true,
          filter_change_due: false,
          days_until_filter_change: 142,
          operating_hours: null,
          fan_motor_hours: null,
          filter_entity_id: "binary_sensor.living_filter",
          days_entity_id: "sensor.living_days",
          operating_hours_entity_id: null,
          fan_motor_hours_entity_id: null,
          navigation_path: "room-slave-2",
        },
      ],
    };

    for (const [width, dark] of [
      [360, false],
      [360, true],
      [760, false],
      [1280, false],
    ] as const) {
      await page.viewport(width, 900);
      applyTheme(dark);
      const wrap = document.createElement("div");
      wrap.style.width = `${width - 16}px`;
      wrap.style.margin = "8px";
      const card = document.createElement(
        "mv-browser-filter-maintenance-card",
      ) as MeltemFilterMaintenanceCard;
      card.setConfig({ show_header: true, room_navigation_enabled: true });
      card.hass = {
        language: "de",
        callWS: vi.fn(async () => sampleFilters) as unknown as HomeAssistant["callWS"],
      };
      wrap.appendChild(card);
      document.body.appendChild(wrap);

      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".fm-list")).not.toBeNull();
      });

      const haCard = card.shadowRoot?.querySelector("ha-card") as HTMLElement;
      expect(haCard.scrollWidth).toBeLessThanOrEqual(haCard.clientWidth + 1);
      expect(haCard.classList.contains("tone-red")).toBe(true);
      expect(getComputedStyle(haCard, "::before").display).toBe("block");

      if (width === 1280) {
        // Optical vertical padding on pills (+1px top / -1px bottom => 2px delta counters Roboto's bias).
        const firstFilterChip = card.shadowRoot?.querySelector<HTMLElement>(".fm-filter-status");
        expect(firstFilterChip).not.toBeNull();
        if (firstFilterChip) {
          const chipStyle = getComputedStyle(firstFilterChip);
          expect(
            Number.parseFloat(chipStyle.paddingTop) - Number.parseFloat(chipStyle.paddingBottom),
          ).toBeCloseTo(2, 1);
        }

        // Filter row: room name + profile sit on one baseline inside a vertically centered button aligned with chevron & right chip.
        const filterTop = card.shadowRoot?.querySelector<HTMLElement>(".fm-filter-top");
        const nameBtn = filterTop?.querySelector<HTMLElement>(".fm-filter-name-btn");
        const nameText = nameBtn?.querySelector<HTMLElement>(".fm-filter-name-text");
        const drillIcon = nameBtn?.querySelector<HTMLElement>(".mv-drill-icon");
        const statusChip = filterTop?.querySelector<HTMLElement>(".fm-filter-status");
        expect(nameBtn).not.toBeNull();
        expect(nameText).not.toBeNull();
        expect(drillIcon).not.toBeNull();
        expect(statusChip).not.toBeNull();
        if (nameBtn && nameText && drillIcon && statusChip) {
          expect(getComputedStyle(nameBtn).alignItems).toBe("center");
          expect(getComputedStyle(nameText).alignItems).toBe("baseline");
          const textRect = nameText.getBoundingClientRect();
          const iconRect = drillIcon.getBoundingClientRect();
          const chipRect = statusChip.getBoundingClientRect();
          const textMid = textRect.top + textRect.height / 2;
          const iconMid = iconRect.top + iconRect.height / 2;
          const chipMid = chipRect.top + chipRect.height / 2;
          expect(Math.abs(textMid - iconMid)).toBeLessThanOrEqual(1.5);
          expect(Math.abs(textMid - chipMid)).toBeLessThanOrEqual(1.5);
        }
      }

      if (width === 360 && !dark) {
        for (const ctrl of Array.from(
          card.shadowRoot?.querySelectorAll<HTMLElement>(
            "button.mv-chip, .fm-filter-name-btn, .fm-meta-link",
          ) ?? [],
        )) {
          expect(ctrl.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
        }
      }

      wrap.remove();
    }

    // Verify RTL layout at 360px and 760px mirrors chevron and has zero horizontal overflow.
    for (const rtlWidth of [360, 760] as const) {
      await page.viewport(rtlWidth, 900);
      applyTheme(false);
      const wrap = document.createElement("div");
      wrap.dir = "rtl";
      wrap.style.width = `${rtlWidth - 16}px`;
      wrap.style.margin = "8px";
      const card = document.createElement(
        "mv-browser-filter-maintenance-card",
      ) as MeltemFilterMaintenanceCard;
      card.setConfig({ show_header: true, room_navigation_enabled: true });
      card.hass = {
        language: "de",
        callWS: vi.fn(async () => sampleFilters) as unknown as HomeAssistant["callWS"],
      };
      wrap.appendChild(card);
      document.body.appendChild(wrap);
      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".fm-list")).not.toBeNull();
      });
      const haCard = card.shadowRoot?.querySelector("ha-card") as HTMLElement;
      expect(haCard.scrollWidth).toBeLessThanOrEqual(haCard.clientWidth + 1);
      const rtlDrillIcon = card.shadowRoot?.querySelector<HTMLElement>(
        '.fm-filter-name-btn .mv-drill-icon[icon="mdi:chevron-right"]',
      );
      expect(rtlDrillIcon).not.toBeNull();
      if (rtlDrillIcon) {
        expect(getComputedStyle(rtlDrillIcon).transform).toBe("matrix(-1, 0, 0, 1, 0, 0)");
      }
      wrap.remove();
    }
  });

  it("meltem-system-health-card renders without overflow at 360px, 760px, 880px & 1280px in Light, Dark, and RTL", async () => {
    const sampleHealth: SystemHealthPayload = {
      found: true,
      language: "de",
      server_now_utc: "2026-12-22T20:00:00Z",
      entry_id: "e1",
      gateway: {
        connected: true,
        connection_type: "rtu_over_tcp",
        configured_unit_count: 3,
        available_unit_count: 2,
        reported_device_count: 3,
        mean_response_time_ms: 48.0,
        request_success_rate: 96.5,
        request_sample_count: 85,
        last_answer_iso: "2026-12-22T19:59:45Z",
        consecutive_timeouts: 1,
        link_recycles: 0,
        backoff_seconds: null,
        last_job_error: "Timeout reading slave 4",
        uptime_days: 14.2,
        rf_load_current_hour: 0.42,
        rf_messages_current_hour: 38,
        device_url: "/config/devices/device/dev_gw",
        entities: {
          gateway_connectivity: "binary_sensor.gw_conn",
          gateway_connected_devices: "sensor.gw_devices",
        },
      },
      units: [
        {
          key: "slave_2",
          name: "Wohnzimmer",
          profile: "ii_fc",
          profile_label: "M-WRG-II (-FC)",
          slave: 2,
          device_id: "dev_2",
          device_url: "/config/devices/device/dev_2",
          navigation_path: "room-slave-2",
          available: true,
          connectivity: true,
          data_health_stale: false,
          last_successful_update: "2026-12-22T19:59:50Z",
          last_room_error: null,
          last_room_error_at: null,
          rf_signal_strength: -43,
          rf_last_seen_age_seconds: 18,
          rf_comm_status: false,
          error_status: false,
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
          recent_writes: [
            {
              write_key: "airflow_levels",
              status: "confirmed",
              last_error: null,
              completed_at: "2026-12-22T19:50:00Z",
            },
          ],
          entities: {},
        },
        {
          key: "slave_4",
          name: "Badezimmer",
          profile: "s_f",
          profile_label: "M-WRG-S (-F)",
          slave: 4,
          device_id: "dev_4",
          device_url: "/config/devices/device/dev_4",
          navigation_path: "room-slave-4",
          available: false,
          connectivity: false,
          data_health_stale: true,
          last_successful_update: "2026-12-22T19:50:00Z",
          last_room_error: "No answer from unit 4",
          last_room_error_at: "2026-12-22T19:59:30Z",
          rf_signal_strength: -78,
          rf_last_seen_age_seconds: 620,
          rf_comm_status: true,
          error_status: false,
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
              completed_at: "2026-12-22T19:58:00Z",
            },
          ],
          entities: {},
        },
      ],
      cumulative: {
        any_enabled: true,
        period_started_at: "2026-12-18T08:00:00Z",
        modbus_attempts_total: 12480,
        modbus_failures_total: 14,
        link_recycles_total: 1,
        failed_read_groups_total: 4,
        write_issues_total: 1,
        reset_button_entity_id: "button.gw_reset",
        entities: {},
      },
      integration_url: "/config/integrations/integration/meltem_ventilation",
      repairs_url: "/config/repairs",
    };

    for (const [width, dark] of [
      [360, false],
      [360, true],
      [760, false],
      [872, false],
      [880, false],
      [1280, false],
    ] as const) {
      await page.viewport(width, 1100);
      applyTheme(dark);
      const wrap = document.createElement("div");
      wrap.style.width = `${width - 16}px`;
      wrap.style.margin = "8px";
      const card = document.createElement(
        "mv-browser-system-health-card",
      ) as MeltemSystemHealthCard;
      card.setConfig({
        show_header: true,
        default_expand_diagnostics: true,
        room_navigation_enabled: true,
      });
      card.hass = {
        language: "de",
        callWS: vi.fn(async () => sampleHealth) as unknown as HomeAssistant["callWS"],
        callService: vi.fn(async () => {}) as unknown as HomeAssistant["callService"],
      };
      wrap.appendChild(card);
      document.body.appendChild(wrap);

      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".sh-kpi-grid")).not.toBeNull();
      });
      card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".sh-unit-summary")[1]?.click();
      card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-reset-trigger")?.click();
      await card.updateComplete;

      const haCard = card.shadowRoot?.querySelector("ha-card") as HTMLElement;
      expect(haCard.scrollWidth).toBeLessThanOrEqual(haCard.clientWidth + 1);
      expect(haCard.classList.contains("tone-amber")).toBe(true);
      expect(getComputedStyle(haCard, "::before").display).toBe("block");

      if (width === 872 || width === 880) {
        const shWrap = card.shadowRoot?.querySelector(".sh-wrap") as HTMLElement;
        expect(getComputedStyle(shWrap).display).toBe("grid");
        const kpiGrid = card.shadowRoot?.querySelector(".sh-kpi-grid") as HTMLElement;
        const groupGrid = card.shadowRoot?.querySelector(".sh-group-grid") as HTMLElement;
        const cumGrid = card.shadowRoot?.querySelector(".sh-cum-grid") as HTMLElement;
        expect(getComputedStyle(kpiGrid).gridTemplateColumns.trim().split(/\s+/)).toHaveLength(2);
        expect(getComputedStyle(groupGrid).gridTemplateColumns.trim().split(/\s+/)).toHaveLength(1);
        expect(getComputedStyle(cumGrid).gridTemplateColumns.trim().split(/\s+/)).toHaveLength(2);
        for (const tile of Array.from(
          card.shadowRoot?.querySelectorAll<HTMLElement>(".mv-kpi-tile") ?? [],
        )) {
          expect(tile.scrollWidth).toBeLessThanOrEqual(tile.clientWidth + 1);
        }
      }

      if (width === 1280) {
        const kpiGrid = card.shadowRoot?.querySelector(".sh-kpi-grid") as HTMLElement;
        const groupGrid = card.shadowRoot?.querySelector(".sh-group-grid") as HTMLElement;
        const cumGrid = card.shadowRoot?.querySelector(".sh-cum-grid") as HTMLElement;
        expect(getComputedStyle(kpiGrid).gridTemplateColumns.trim().split(/\s+/)).toHaveLength(4);
        expect(getComputedStyle(groupGrid).gridTemplateColumns.trim().split(/\s+/)).toHaveLength(2);
        expect(getComputedStyle(cumGrid).gridTemplateColumns.trim().split(/\s+/)).toHaveLength(3);

        const gwKpiVals = Array.from(kpiGrid.querySelectorAll<HTMLElement>(".mv-kpi-val"));
        expect(gwKpiVals).toHaveLength(4);
        const firstValTop = gwKpiVals[0].getBoundingClientRect().top;
        for (const valEl of gwKpiVals.slice(1)) {
          expect(Math.abs(valEl.getBoundingClientRect().top - firstValTop)).toBeLessThanOrEqual(
            0.75,
          );
        }

        const gwHeadChips = Array.from(
          card.shadowRoot?.querySelectorAll<HTMLElement>(".sh-gateway-head-badges .mv-chip") ?? [],
        );
        expect(gwHeadChips).toHaveLength(2);
        expect(
          Math.abs(
            gwHeadChips[0].getBoundingClientRect().height -
              gwHeadChips[1].getBoundingClientRect().height,
          ),
        ).toBeLessThanOrEqual(0.75);
      }

      if (width === 360 && !dark) {
        const gwOptionalChips = Array.from(
          card.shadowRoot?.querySelectorAll(".sh-col-gateway .sh-chip-row .mv-chip") ?? [],
        );
        expect(gwOptionalChips.length).toBeGreaterThanOrEqual(3);
        expect(gwOptionalChips.every((el) => el.tagName === "SPAN")).toBe(true);
        expect(card.shadowRoot?.querySelector(".sh-cum-grid")?.textContent).toContain("12.480");

        for (const ctrl of Array.from(
          card.shadowRoot?.querySelectorAll<HTMLElement>("button.mv-chip, .sh-confirm-cancel") ??
            [],
        )) {
          expect(ctrl.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
        }

        // Escape dismisses confirm bar cleanly at mobile width.
        const confirmBar = card.shadowRoot?.querySelector<HTMLElement>(".mv-confirm-bar");
        expect(confirmBar).not.toBeNull();
        confirmBar?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
        await card.updateComplete;
        expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
      }

      wrap.remove();
    }

    // Verify RTL layout at 360px and 880px has zero horizontal overflow.
    for (const rtlWidth of [360, 880] as const) {
      await page.viewport(rtlWidth, 1100);
      applyTheme(false);
      const wrap = document.createElement("div");
      wrap.dir = "rtl";
      wrap.style.width = `${rtlWidth - 16}px`;
      wrap.style.margin = "8px";
      const card = document.createElement(
        "mv-browser-system-health-card",
      ) as MeltemSystemHealthCard;
      card.setConfig({
        show_header: true,
        default_expand_diagnostics: true,
        room_navigation_enabled: true,
      });
      card.hass = {
        language: "de",
        callWS: vi.fn(async () => sampleHealth) as unknown as HomeAssistant["callWS"],
        callService: vi.fn(async () => {}) as unknown as HomeAssistant["callService"],
      };
      wrap.appendChild(card);
      document.body.appendChild(wrap);
      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".sh-kpi-grid")).not.toBeNull();
      });
      card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".sh-unit-summary")[1]?.click();
      card.shadowRoot?.querySelector<HTMLButtonElement>(".sh-reset-trigger")?.click();
      await card.updateComplete;
      const haCard = card.shadowRoot?.querySelector("ha-card") as HTMLElement;
      expect(haCard.scrollWidth).toBeLessThanOrEqual(haCard.clientWidth + 1);
      wrap.remove();
    }
  });

  it("cards respect prefers-reduced-motion: reduce in real Chromium", async () => {
    await commands.setReducedMotion("reduce");
    try {
      expect(window.matchMedia("(prefers-reduced-motion: reduce)").matches).toBe(true);
      await page.viewport(760, 900);
      applyTheme(false);

      // 1. Heat recovery schematic stops continuous SVG airstream flow animations.
      const hrvWrap = document.createElement("div");
      hrvWrap.style.width = "744px";
      const hrvCard = document.createElement("mv-browser-hrv-card") as MeltemHeatRecoveryCard;
      hrvCard.setConfig({ unit: "slave_2", show_header: true });
      hrvCard.hass = {
        language: "de",
        callWS: vi.fn(async () => SAMPLE_ROOM) as unknown as HomeAssistant["callWS"],
      };
      hrvWrap.appendChild(hrvCard);
      document.body.appendChild(hrvWrap);

      await vi.waitFor(() => {
        expect(hrvCard.shadowRoot?.querySelector(".mv-hrv-stream-flow")).not.toBeNull();
      });
      await hrvCard.updateComplete;
      for (const pathEl of Array.from(
        hrvCard.shadowRoot?.querySelectorAll<SVGElement>(".mv-hrv-stream-flow") ?? [],
      )) {
        expect(getComputedStyle(pathEl).animationName).toBe("none");
      }
      hrvWrap.remove();

      // 2. Loading skeleton & card transitions disable animations/transitions under reduced motion.
      const roomWrap = document.createElement("div");
      roomWrap.style.width = "344px";
      const roomCard = document.createElement("mv-browser-room-card") as MeltemRoomCard;
      roomCard.setConfig({ unit: "slave_2", show_header: true });
      roomCard.hass = {
        language: "de",
        callWS: vi.fn(
          () =>
            new Promise<RoomOverviewPayload>(() => {
              // Keep card in loading skeleton state to verify skeleton animation stops.
            }),
        ) as unknown as HomeAssistant["callWS"],
      };
      roomWrap.appendChild(roomCard);
      document.body.appendChild(roomWrap);

      await vi.waitFor(() => {
        expect(roomCard.shadowRoot?.querySelector(".mv-skel-box")).not.toBeNull();
      });
      const skelBox = roomCard.shadowRoot?.querySelector<HTMLElement>(".mv-skel-box");
      expect(skelBox).not.toBeNull();
      if (skelBox) {
        expect(getComputedStyle(skelBox).animationName).toBe("none");
      }
      roomWrap.remove();
    } finally {
      await commands.setReducedMotion("no-preference");
    }
  });

  it("enforces >= 24px touch hitboxes and 0px <mv-tooltip> (-7px halo) overlap at 360px and 412px", async () => {
    const _expandRect = (rect: DOMRect, pad: number) => ({
      left: rect.left - pad,
      right: rect.right + pad,
      top: rect.top - pad,
      bottom: rect.bottom + pad,
    });
    const _rectsOverlap = (
      a: { left: number; right: number; top: number; bottom: number },
      b: { left: number; right: number; top: number; bottom: number },
    ) =>
      a.left < b.right - 0.5 &&
      a.right > b.left + 0.5 &&
      a.top < b.bottom - 0.5 &&
      a.bottom > b.top + 0.5;

    const assertTooltipClearance = (cardName: string, root: ShadowRoot | null): void => {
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
        `${cardName}: expected at least 1 visible <mv-tooltip>`,
      ).toBeGreaterThan(0);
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
        return { tip, halo: _expandRect(btn.getBoundingClientRect(), 7) };
      });

      for (let i = 0; i < tipHalos.length; i += 1) {
        for (let j = i + 1; j < tipHalos.length; j += 1) {
          expect(
            _rectsOverlap(tipHalos[i].halo, tipHalos[j].halo),
            `${cardName}: tooltip #${i} and tooltip #${j} halos must not overlap`,
          ).toBe(false);
        }
        for (const ctrl of controls) {
          const ctrlRect = ctrl.getBoundingClientRect();
          expect(
            _rectsOverlap(tipHalos[i].halo, ctrlRect),
            `${cardName}: tooltip halo overlaps <${ctrl.tagName.toLowerCase()} class="${ctrl.className}">`,
          ).toBe(false);
        }
      }
    };

    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    const sampleChartMeta: ClimateHistoryMetaPayload = {
      found: true,
      language: "de",
      server_now_utc: "2026-12-22T20:00:00Z",
      entry_id: "e1",
      scope: "room",
      unit_key: "slave_2",
      name: "Wohnzimmer",
      profile: "ii_fc",
      profile_label: "M-WRG-II (-FC)",
      available: true,
      operation_mode: "automatic",
      supports_humidity: true,
      supports_co2: true,
      supports_voc: false,
      supports_hrv: true,
      humidity_starting_point: 55,
      co2_starting_point: 900,
      live: {
        supply_air_flow: 45,
        extract_air_flow: 40,
        extract_air_temperature: 21.8,
        supply_air_temperature: 19.6,
        outdoor_air_temperature: 4.5,
        exhaust_temperature: 6.8,
        humidity_extract_air: 54,
        co2_extract_air: 840,
        heat_recovery_efficiency: 87.3,
      },
      available_units: [
        {
          key: "slave_2",
          name: "Wohnzimmer",
          profile: "ii_fc",
          profile_label: "M-WRG-II (-FC)",
          available: true,
          supports_humidity: true,
          supports_co2: true,
          supports_voc: false,
          supports_hrv: true,
        },
      ],
      entities: {
        supply_air_flow: "sensor.living_supply",
        extract_air_flow: "sensor.living_extract",
        extract_air_temperature: "sensor.living_t_ext",
        supply_air_temperature: "sensor.living_t_sup",
        outdoor_air_temperature: "sensor.living_t_out",
        exhaust_temperature: "sensor.living_t_exh",
        humidity_extract_air: "sensor.living_rh",
        co2_extract_air: "sensor.living_co2",
        heat_recovery_efficiency: "sensor.living_hrv",
      },
      compare_units: [],
    };
    const sampleUnitSettings: UnitSettingsPayload = {
      found: true,
      language: "de",
      server_now_utc: "2026-12-22T20:00:00Z",
      entry_id: "e1",
      unit_key: "slave_2",
      device_id: "dev_2",
      device_url: "/config/devices/device/dev_2",
      name: "Wohnzimmer",
      profile: "ii_fc",
      profile_label: "M-WRG-II (-FC)",
      max_airflow: 100,
      available: true,
      operation_mode: "automatic",
      control_settings_available: true,
      supports_humidity_control: true,
      supports_co2_control: true,
      humidity_extract_air: 64,
      co2_extract_air: 890,
      humidity_settings: [
        {
          key: "humidity_starting_point",
          entity_id: "number.living_h_start",
          enabled: true,
          value: 60,
          min_value: 40,
          max_value: 80,
          step: 1,
          unit: "%",
          write_status: "mismatch",
          write_status_detail: "Readback differed from target.",
        },
        {
          key: "humidity_min_level",
          entity_id: "number.living_h_min",
          enabled: true,
          value: 20,
          min_value: 0,
          max_value: 100,
          step: 10,
          unit: "%",
          write_status: null,
          write_status_detail: null,
        },
        {
          key: "humidity_max_level",
          entity_id: "number.living_h_max",
          enabled: true,
          value: 70,
          min_value: 10,
          max_value: 100,
          step: 10,
          unit: "%",
          write_status: null,
          write_status_detail: null,
        },
      ],
      co2_settings: [
        {
          key: "co2_starting_point",
          entity_id: "number.living_c_start",
          enabled: true,
          value: 800,
          min_value: 500,
          max_value: 1200,
          step: 1,
          unit: "ppm",
          write_status: null,
          write_status_detail: null,
        },
        {
          key: "co2_min_level",
          entity_id: "number.living_c_min",
          enabled: true,
          value: 20,
          min_value: 0,
          max_value: 100,
          step: 10,
          unit: "%",
          write_status: null,
          write_status_detail: null,
        },
        {
          key: "co2_max_level",
          entity_id: "number.living_c_max",
          enabled: true,
          value: 80,
          min_value: 10,
          max_value: 100,
          step: 10,
          unit: "%",
          write_status: null,
          write_status_detail: null,
        },
      ],
      external_input_enabled: false,
      external_input_settings: [],
      entities: {},
    };

    for (const width of [360, 412] as const) {
      await page.viewport(width, 1000);
      applyTheme(false);

      // 1. Room card (full with write badge + sensor control + HRV/dehumidify tooltips)
      const roomWrap = document.createElement("div");
      roomWrap.style.width = `${width - 16}px`;
      const roomCard = document.createElement("mv-browser-room-card") as MeltemRoomCard;
      roomCard.setConfig({ unit: "slave_2", layout: "full", show_header: true, show_kpis: true });
      roomCard.hass = {
        language: "de",
        callWS: vi.fn(async () => ({
          ...SAMPLE_ROOM,
          write_status: "mismatch",
          write_status_detail: "Readback differed from target.",
          heat_recovery_status: "low_delta_t",
        })) as unknown as HomeAssistant["callWS"],
      };
      roomWrap.appendChild(roomCard);
      document.body.appendChild(roomWrap);
      await vi.waitFor(() =>
        expect(roomCard.shadowRoot?.querySelector(".mv-room-name")).not.toBeNull(),
      );
      await roomCard.updateComplete;
      assertTooltipClearance(`room@${width}`, roomCard.shadowRoot);
      roomWrap.remove();

      // 2. House card (incomplete totals + quick actions tooltips)
      const houseWrap = document.createElement("div");
      houseWrap.style.width = `${width - 16}px`;
      const houseCard = document.createElement("mv-browser-house-card") as MeltemHouseControlCard;
      houseCard.setConfig({ show_header: true, cross_ventilation_path: "cross-ventilation" });
      houseCard.hass = {
        language: "de",
        callWS: vi.fn(async () => ({
          ...SAMPLE_HOUSE,
          totals_complete: false,
          unknown_units: ["Bad"],
        })) as unknown as HomeAssistant["callWS"],
      };
      houseWrap.appendChild(houseCard);
      document.body.appendChild(houseWrap);
      await vi.waitFor(() =>
        expect(houseCard.shadowRoot?.querySelector(".mv-cross-banner")).not.toBeNull(),
      );
      await houseCard.updateComplete;
      assertTooltipClearance(`house@${width}`, houseCard.shadowRoot);
      houseWrap.remove();

      // 3. Cross-ventilation card (balance switch tooltip + unit write-badge tooltip)
      const cvWrap = document.createElement("div");
      cvWrap.style.width = `${width - 16}px`;
      const cvCard = document.createElement(
        "mv-browser-cross-vent-card",
      ) as MeltemCrossVentilationCard;
      cvCard.setConfig({ show_header: true });
      cvCard.hass = {
        language: "de",
        callWS: vi.fn(async () => ({
          ...SAMPLE_CROSS_VENT,
          units: SAMPLE_CROSS_VENT.units.map((u, idx) =>
            idx === 0
              ? {
                  ...u,
                  write_status: "mismatch" as const,
                  write_status_detail: "Readback differed.",
                }
              : u,
          ),
        })) as unknown as HomeAssistant["callWS"],
      };
      cvWrap.appendChild(cvCard);
      document.body.appendChild(cvWrap);
      await vi.waitFor(() =>
        expect(cvCard.shadowRoot?.querySelector(".mv-cv-preview")).not.toBeNull(),
      );
      await cvCard.updateComplete;
      assertTooltipClearance(`cross_vent@${width}`, cvCard.shadowRoot);
      cvWrap.remove();

      // 4. HRV card (schematic + efficiency tooltip)
      const hrvWrap = document.createElement("div");
      hrvWrap.style.width = `${width - 16}px`;
      const hrvCard = document.createElement("mv-browser-hrv-card") as MeltemHeatRecoveryCard;
      hrvCard.setConfig({ unit: "slave_2", show_header: true });
      hrvCard.hass = {
        language: "de",
        callWS: vi.fn(async () => SAMPLE_ROOM) as unknown as HomeAssistant["callWS"],
      };
      hrvWrap.appendChild(hrvCard);
      document.body.appendChild(hrvWrap);
      await vi.waitFor(() =>
        expect(hrvCard.shadowRoot?.querySelector(".mv-hrv-svg")).not.toBeNull(),
      );
      await hrvCard.updateComplete;
      assertTooltipClearance(`hrv@${width}`, hrvCard.shadowRoot);
      hrvWrap.remove();

      // 5. Climate chart card (with legend tooltips on temperature ΔT tab)
      const chartWrap = document.createElement("div");
      chartWrap.style.width = `${width - 16}px`;
      const chartCard = document.createElement(
        "mv-browser-climate-chart-card",
      ) as MeltemClimateChartCard;
      chartCard.setConfig({ unit: "slave_2", default_metric: "temp", default_range: "24h" });
      chartCard.hass = {
        language: "de",
        callWS: vi.fn(async (msg: Record<string, unknown>) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") return sampleChartMeta;
          return {
            "sensor.living_t_ext": [
              { s: "21.5", lu: (nowMs - 3_600_000) / 1000 },
              { s: "21.8", lu: nowMs / 1000 },
            ],
            "sensor.living_t_sup": [
              { s: "19.2", lu: (nowMs - 3_600_000) / 1000 },
              { s: "19.6", lu: nowMs / 1000 },
            ],
            "sensor.living_t_out": [
              { s: "4.0", lu: (nowMs - 3_600_000) / 1000 },
              { s: "4.5", lu: nowMs / 1000 },
            ],
            "sensor.living_t_exh": [
              { s: "6.5", lu: (nowMs - 3_600_000) / 1000 },
              { s: "6.8", lu: nowMs / 1000 },
            ],
          };
        }) as unknown as HomeAssistant["callWS"],
      };
      chartWrap.appendChild(chartCard);
      document.body.appendChild(chartWrap);
      await vi.waitFor(() =>
        expect(chartCard.shadowRoot?.querySelector(".mc-plot-wrap")).not.toBeNull(),
      );
      await chartCard.updateComplete;
      assertTooltipClearance(`climate_chart@${width}`, chartCard.shadowRoot);
      chartWrap.remove();

      // 6. Unit settings card (with curve tooltips when expanded)
      const usWrap = document.createElement("div");
      usWrap.style.width = `${width - 16}px`;
      const usCard = document.createElement(
        "mv-browser-unit-settings-card",
      ) as MeltemUnitSettingsCard;
      usCard.setConfig({ unit: "slave_2", show_header: true, default_expand_curves: true });
      usCard.hass = {
        language: "de",
        callWS: vi.fn(async () => sampleUnitSettings) as unknown as HomeAssistant["callWS"],
      };
      usWrap.appendChild(usCard);
      document.body.appendChild(usWrap);
      await vi.waitFor(() =>
        expect(usCard.shadowRoot?.querySelector(".us-curve-svg")).not.toBeNull(),
      );
      await usCard.updateComplete;
      assertTooltipClearance(`unit_settings@${width}`, usCard.shadowRoot);
      usWrap.remove();

      // 7. Climate matrix card (dehumidification tooltips next to compact mobile metric cells)
      const matWrap = document.createElement("div");
      matWrap.style.width = `${width - 16}px`;
      const matCard = document.createElement(
        "mv-browser-climate-matrix-card",
      ) as MeltemClimateMatrixCard;
      matCard.setConfig({ show_header: true, room_navigation_enabled: true });
      matCard.hass = {
        language: "de",
        callWS: vi.fn(async () => ({
          found: true,
          language: "de",
          server_now_utc: "2026-12-22T20:00:00Z",
          entry_id: "e1",
          outdoor_air_temperature: 4.5,
          outdoor_temperature_entity_id: "sensor.outdoor_t",
          units: [
            {
              key: "slave_2",
              name: "Wohnzimmer",
              profile: "ii_fc",
              profile_label: "M-WRG-II (-FC)",
              available: true,
              operation_mode: "automatic",
              intensive_active: false,
              frost_protection_active: false,
              supply_air_flow: 40,
              extract_air_flow: 40,
              extract_air_temperature: 21.8,
              humidity_extract_air: 54,
              absolute_humidity_extract_air: 10.3,
              absolute_humidity_supply_air: 7.5,
              dehumidification_possible: true,
              co2_extract_air: 840,
              voc_supply_air: 420,
              voc_extract_air: null,
              heat_recovery_efficiency: 87.3,
              heat_recovery_power_w: 204,
              navigation_path: "room-slave-2",
              entities: {
                supply_air_flow: "sensor.living_flow",
                extract_air_temperature: "sensor.living_t",
                humidity_extract_air: "sensor.living_rh",
                co2_extract_air: "sensor.living_co2",
                voc_supply_air: "sensor.living_voc",
                heat_recovery_efficiency: "sensor.living_hrv",
              },
            },
            {
              key: "slave_3",
              name: "Schlafzimmer",
              profile: "ii_f",
              profile_label: "M-WRG-II (-F)",
              available: true,
              operation_mode: "humidity_control",
              intensive_active: false,
              frost_protection_active: false,
              supply_air_flow: 30,
              extract_air_flow: 30,
              extract_air_temperature: 19.4,
              humidity_extract_air: 66,
              absolute_humidity_extract_air: 11.2,
              absolute_humidity_supply_air: 11.6,
              dehumidification_possible: false,
              co2_extract_air: null,
              voc_supply_air: null,
              voc_extract_air: null,
              heat_recovery_efficiency: 85.0,
              heat_recovery_power_w: null,
              navigation_path: "room-slave-3",
              entities: {
                supply_air_flow: "sensor.bed_flow",
                extract_air_temperature: "sensor.bed_t",
                humidity_extract_air: "sensor.bed_rh",
                heat_recovery_efficiency: "sensor.bed_hrv",
              },
            },
          ],
        })) as unknown as HomeAssistant["callWS"],
      };
      matWrap.appendChild(matCard);
      document.body.appendChild(matWrap);
      await vi.waitFor(() =>
        expect(matCard.shadowRoot?.querySelectorAll(".cm-row").length).toBe(2),
      );
      await matCard.updateComplete;
      assertTooltipClearance(`climate_matrix@${width}`, matCard.shadowRoot);
      matWrap.remove();
    }
  });

  it("renders AP 1 compact overview KPIs, house filter-soon chip, and hidden unit-settings badge cleanly across 360px and 1280px", async () => {
    applyTheme(false);
    for (const width of [360, 1280]) {
      await page.viewport(width, 900);

      // 1. Room card with layout="compact" + kpi_mode="overview"
      const roomWrap = document.createElement("div");
      roomWrap.style.width = `${width - 16}px`;
      const roomCard = document.createElement("mv-browser-room-card") as MeltemRoomCard;
      roomCard.setConfig({ unit: "slave_2", layout: "compact", kpi_mode: "overview" });
      roomCard.hass = {
        language: "de",
        callWS: vi.fn(async () => ({
          ...SAMPLE_ROOM,
          days_until_filter_change: 22,
        })) as unknown as HomeAssistant["callWS"],
      };
      roomWrap.appendChild(roomCard);
      document.body.appendChild(roomWrap);
      await vi.waitFor(() =>
        expect(roomCard.shadowRoot?.querySelector(".mv-metrics-grid")).not.toBeNull(),
      );
      await roomCard.updateComplete;
      const roomHaCard = roomCard.shadowRoot?.querySelector<HTMLElement>("ha-card");
      expect(roomHaCard).not.toBeNull();
      expect((roomHaCard?.scrollWidth ?? 0) <= (roomHaCard?.clientWidth ?? 0) + 1).toBe(true);
      const roomKpiText = roomCard.shadowRoot?.querySelector(".mv-metrics-grid")?.textContent ?? "";
      expect(roomKpiText).toContain("21,8");
      expect(roomKpiText).toContain("840");
      expect(roomKpiText).toContain("Filter: 22");
      expect(roomKpiText).not.toContain("19,6");
      expect(roomKpiText).not.toContain("Entfeuchtung");
      roomWrap.remove();

      // 2. House card with subtle filter-soon chip in header
      const houseWrap = document.createElement("div");
      houseWrap.style.width = `${width - 16}px`;
      const houseCard = document.createElement("mv-browser-house-card") as MeltemHouseControlCard;
      houseCard.setConfig({ show_header: true, room_navigation_enabled: true });
      houseCard.hass = {
        language: "de",
        callWS: vi.fn(async () => ({
          ...SAMPLE_HOUSE,
          alerts: [],
          units: SAMPLE_HOUSE.units.map((u) =>
            u.key === "slave_4"
              ? { ...u, filter_change_due: false, days_until_filter_change: 22 }
              : u,
          ),
        })) as unknown as HomeAssistant["callWS"],
      };
      houseWrap.appendChild(houseCard);
      document.body.appendChild(houseWrap);
      await vi.waitFor(() =>
        expect(
          houseCard.shadowRoot?.querySelector(".mv-house-header-end button.mv-chip.is-warn"),
        ).not.toBeNull(),
      );
      await houseCard.updateComplete;
      const houseHaCard = houseCard.shadowRoot?.querySelector<HTMLElement>("ha-card");
      expect((houseHaCard?.scrollWidth ?? 0) <= (houseHaCard?.clientWidth ?? 0) + 1).toBe(true);
      const filterSoonBtn = houseCard.shadowRoot?.querySelector<HTMLButtonElement>(
        ".mv-house-header-end button.mv-chip.is-warn",
      );
      expect(filterSoonBtn?.getBoundingClientRect().height ?? 0).toBeGreaterThanOrEqual(24);
      houseWrap.remove();

      // 3. Unit settings card with show_unit_badge=false and show_profile_badge=false
      const usWrap = document.createElement("div");
      usWrap.style.width = `${width - 16}px`;
      const usCard = document.createElement(
        "mv-browser-unit-settings-card",
      ) as MeltemUnitSettingsCard;
      usCard.setConfig({
        unit: "slave_2",
        show_header: true,
        show_unit_badge: false,
        show_profile_badge: false,
      });
      usCard.hass = {
        language: "de",
        callWS: vi.fn(async () => ({
          found: true,
          language: "de",
          server_now_utc: "2026-12-22T20:00:00Z",
          entry_id: "e1",
          unit_key: "slave_2",
          device_id: "dev_2",
          device_url: "/config/devices/device/dev_2",
          name: "Wohnzimmer",
          profile: "ii_fc",
          profile_label: "M-WRG-II (-FC)",
          max_airflow: 100,
          available: true,
          operation_mode: "manual",
          control_settings_available: true,
          supports_humidity_control: true,
          supports_co2_control: false,
          humidity_extract_air: 52,
          co2_extract_air: null,
          humidity_settings: [
            {
              key: "humidity_starting_point",
              entity_id: "number.living_h_start",
              enabled: true,
              value: 60,
              min_value: 40,
              max_value: 80,
              step: 1,
              unit: "%",
              write_status: null,
              write_status_detail: null,
            },
          ],
          co2_settings: [],
          external_input_enabled: false,
          external_input_settings: [],
          entities: {},
        })) as unknown as HomeAssistant["callWS"],
      };
      usWrap.appendChild(usCard);
      document.body.appendChild(usWrap);
      await vi.waitFor(() =>
        expect(usCard.shadowRoot?.querySelector(".mv-card-header")).not.toBeNull(),
      );
      await usCard.updateComplete;
      expect(usCard.shadowRoot?.querySelector(".us-unit-name")).toBeNull();
      const usHaCard = usCard.shadowRoot?.querySelector<HTMLElement>("ha-card");
      expect((usHaCard?.scrollWidth ?? 0) <= (usHaCard?.clientWidth ?? 0) + 1).toBe(true);
      usWrap.remove();
    }
  });

  it("AP 6: multi-room meltem-climate-chart-card (compare, abs humidity toggle, thermal) & meltem-climate-matrix-card render cleanly across 360px, 680px & 1280px (Light/Dark/RTL)", async () => {
    const nowMs = Date.parse("2026-12-22T20:00:00Z");
    const t0 = nowMs - 4 * 3_600_000;
    const t1 = nowMs - 2 * 3_600_000;
    const t2 = nowMs - 1_800_000;

    const multiRoomMeta: ClimateHistoryMetaPayload = {
      found: true,
      language: "de",
      server_now_utc: "2026-12-22T20:00:00Z",
      entry_id: "e1",
      scope: "house",
      unit_key: null,
      name: "Gesamte Lüftung",
      profile: "",
      profile_label: "",
      available: true,
      operation_mode: null,
      supports_humidity: true,
      supports_co2: true,
      supports_voc: true,
      supports_hrv: true,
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
        {
          key: "slave_2",
          name: "Wohnzimmer",
          profile: "ii_fc",
          profile_label: "M-WRG-II (-FC)",
          supports_humidity: true,
          supports_co2: true,
          supports_voc: false,
          supports_hrv: true,
          available: true,
        },
        {
          key: "slave_3",
          name: "Schlafzimmer",
          profile: "ii_f",
          profile_label: "M-WRG-II (-F)",
          supports_humidity: true,
          supports_co2: false,
          supports_voc: false,
          supports_hrv: true,
          available: true,
        },
        {
          key: "slave_4",
          name: "Arbeitszimmer",
          profile: "ii_fc_voc",
          profile_label: "M-WRG-II (O/VOC-AUL)",
          supports_humidity: true,
          supports_co2: true,
          supports_voc: true,
          supports_hrv: true,
          available: true,
        },
        {
          key: "slave_5",
          name: "Kinderzimmer",
          profile: "ii_f",
          profile_label: "M-WRG-II (-F)",
          supports_humidity: true,
          supports_co2: false,
          supports_voc: false,
          supports_hrv: true,
          available: true,
        },
        {
          key: "slave_6",
          name: "Gästezimmer",
          profile: "ii_f",
          profile_label: "M-WRG-II (-F)",
          supports_humidity: true,
          supports_co2: false,
          supports_voc: false,
          supports_hrv: true,
          available: true,
        },
      ],
      compare_units: [
        {
          key: "slave_2",
          name: "Wohnzimmer",
          profile: "ii_fc",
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
          profile: "ii_f",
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
          profile: "ii_fc_voc",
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
          profile: "ii_f",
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
          profile: "ii_f",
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
    };

    const sampleMatrixPayload: ClimateMatrixPayload = {
      found: true,
      language: "de",
      server_now_utc: "2026-12-22T20:00:00Z",
      entry_id: "e1",
      outdoor_air_temperature: 4.5,
      outdoor_temperature_entity_id: "sensor.outdoor_t",
      units: [
        {
          key: "slave_2",
          name: "Wohnzimmer",
          profile: "ii_fc",
          profile_label: "M-WRG-II (-FC)",
          available: true,
          operation_mode: "automatic",
          intensive_active: false,
          frost_protection_active: false,
          supply_air_flow: 40,
          extract_air_flow: 40,
          extract_air_temperature: 21.8,
          humidity_extract_air: 54,
          absolute_humidity_extract_air: 10.3,
          absolute_humidity_supply_air: 7.5,
          dehumidification_possible: true,
          co2_extract_air: 840,
          voc_supply_air: null,
          voc_extract_air: null,
          heat_recovery_efficiency: 87.3,
          heat_recovery_power_w: 204,
          navigation_path: "room-slave-2",
          entities: {
            supply_air_flow: "sensor.living_flow",
            extract_air_temperature: "sensor.living_t",
            humidity_extract_air: "sensor.living_rh",
            co2_extract_air: "sensor.living_co2",
            heat_recovery_efficiency: "sensor.living_hrv",
          },
        },
        {
          key: "slave_4",
          name: "Arbeitszimmer",
          profile: "ii_fc_voc",
          profile_label: "M-WRG-II (O/VOC-AUL)",
          available: true,
          operation_mode: "co2_control",
          intensive_active: true,
          frost_protection_active: false,
          supply_air_flow: 60,
          extract_air_flow: 40,
          extract_air_temperature: 22.9,
          humidity_extract_air: 67,
          absolute_humidity_extract_air: 13.4,
          absolute_humidity_supply_air: 13.8,
          dehumidification_possible: false,
          co2_extract_air: 1290,
          voc_supply_air: 560,
          voc_extract_air: null,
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
        },
        {
          key: "slave_3",
          name: "Schlafzimmer",
          profile: "ii_f",
          profile_label: "M-WRG-II (-F)",
          available: true,
          operation_mode: "humidity_control",
          intensive_active: false,
          frost_protection_active: true,
          supply_air_flow: 25,
          extract_air_flow: 35,
          extract_air_temperature: 19.2,
          humidity_extract_air: 50,
          absolute_humidity_extract_air: 8.3,
          absolute_humidity_supply_air: 6.9,
          dehumidification_possible: true,
          co2_extract_air: null,
          voc_supply_air: null,
          voc_extract_air: null,
          heat_recovery_efficiency: 85.1,
          heat_recovery_power_w: null,
          navigation_path: "room-slave-3",
          entities: {
            supply_air_flow: "sensor.bed_flow",
            extract_air_temperature: "sensor.bed_t",
            humidity_extract_air: "sensor.bed_rh",
            heat_recovery_efficiency: "sensor.bed_hrv",
          },
        },
        {
          key: "slave_6",
          name: "Badezimmer",
          profile: "s_plain",
          profile_label: "M-WRG-S",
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
          voc_supply_air: null,
          voc_extract_air: null,
          heat_recovery_efficiency: null,
          heat_recovery_power_w: null,
          navigation_path: "room-slave-6",
          entities: { connectivity: "binary_sensor.bath_conn" },
        },
      ],
    };

    for (const [width, dark, rtl] of [
      [360, false, false],
      [360, true, false],
      [360, false, true],
      [680, false, false],
      [1280, false, false],
      [1280, true, false],
      [1280, false, true],
    ] as const) {
      await page.viewport(width, 960);
      applyTheme(dark);

      // 1. Multi-room Climate Chart Card (7 tabs: airflow + temp + co2 + voc + humidity + hrv + thermal)
      const chartWrap = document.createElement("div");
      chartWrap.style.width = `${width - 16}px`;
      chartWrap.style.margin = "8px";
      if (rtl) chartWrap.dir = "rtl";
      const chartCard = document.createElement(
        "mv-browser-climate-chart-card",
      ) as MeltemClimateChartCard;
      chartCard.setConfig({
        scope: "house",
        default_metric: "temp",
        show_unit_selector: true,
        show_header: true,
      });
      chartCard.hass = {
        language: "de",
        callWS: vi.fn(async (msg: Record<string, unknown>) => {
          if (msg.type === "meltem_ventilation/climate_history_meta") return multiRoomMeta;
          if (msg.type === "history/history_during_period") {
            const res: Record<string, unknown[]> = {};
            const ids = (msg.entity_ids as string[]) ?? [];
            ids.forEach((id, idx) => {
              const base = id.endsWith("_t")
                ? 18.5 + idx * 1.1
                : id.endsWith("_ah")
                  ? 7.5 + idx * 0.7
                  : id.includes("power")
                    ? 400 - idx * 250
                    : 50 + idx * 3;
              res[id] = [
                { s: String(base - 0.5), lu: t0 / 1000 },
                { s: String(base), lu: t1 / 1000 },
                { s: String(base + 0.3), lu: t2 / 1000 },
              ];
            });
            return res;
          }
          return {};
        }) as unknown as HomeAssistant["callWS"],
      };
      chartWrap.appendChild(chartCard);
      document.body.appendChild(chartWrap);
      await vi.waitFor(() => {
        expect(chartCard.shadowRoot?.querySelectorAll("button.mc-leg-btn").length).toBe(5);
      });
      await chartCard.updateComplete;
      const chartHa = chartCard.shadowRoot!.querySelector<HTMLElement>("ha-card")!;
      expect(chartHa.scrollWidth).toBeLessThanOrEqual(chartHa.clientWidth + 1);
      expect(chartCard.shadowRoot?.querySelector(".mc-tabs")?.getAttribute("data-count")).toBe("7");

      // Switch to Humidity and toggle g/m³
      chartCard.shadowRoot?.getElementById("mc-tab-humidity")?.click();
      await vi.waitFor(() => {
        expect(chartCard.shadowRoot?.querySelector(".mc-hum-mode")).not.toBeNull();
      });
      const humBtns = Array.from(
        chartCard.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mc-hum-mode .mv-seg-btn") ?? [],
      );
      humBtns[1].click();
      await vi.waitFor(() => {
        expect(chartCard.shadowRoot?.querySelector(".mc-y-unit")?.textContent?.trim()).toBe("g/m³");
      });
      expect(chartHa.scrollWidth).toBeLessThanOrEqual(chartHa.clientWidth + 1);

      // Switch to opt-in Thermal tab (W)
      chartCard.shadowRoot?.getElementById("mc-tab-thermal")?.click();
      await vi.waitFor(() => {
        expect(chartCard.shadowRoot?.querySelector(".mc-y-unit")?.textContent?.trim()).toBe("W");
      });
      expect(chartHa.scrollWidth).toBeLessThanOrEqual(chartHa.clientWidth + 1);
      chartWrap.remove();

      // 2. Climate Matrix Card (360px 2-line mobile, 680px & 1280px aligned table)
      const matWrap = document.createElement("div");
      matWrap.style.width = `${width - 16}px`;
      matWrap.style.margin = "8px";
      if (rtl) matWrap.dir = "rtl";
      const matCard = document.createElement(
        "mv-browser-climate-matrix-card",
      ) as MeltemClimateMatrixCard;
      matCard.setConfig({ show_header: true, room_navigation_enabled: true });
      matCard.hass = {
        language: "de",
        callWS: vi.fn(async () => sampleMatrixPayload) as unknown as HomeAssistant["callWS"],
      };
      matWrap.appendChild(matCard);
      document.body.appendChild(matWrap);
      await vi.waitFor(() => {
        expect(matCard.shadowRoot?.querySelectorAll(".cm-row").length).toBe(4);
      });
      await matCard.updateComplete;

      const matHa = matCard.shadowRoot!.querySelector<HTMLElement>("ha-card")!;
      expect(matHa.scrollWidth).toBeLessThanOrEqual(matHa.clientWidth + 1);

      // Desktop/tablet (>= 680px) shows aligned header; mobile (360px) hides desktop header
      const headStyle = getComputedStyle(matCard.shadowRoot!.querySelector(".cm-head")!);
      if (width >= 680) {
        expect(headStyle.display).toBe("grid");
      } else {
        expect(headStyle.display).toBe("none");
      }

      // WCAG 2.5.8 >= 24px target floor on all interactive buttons & links
      for (const btn of Array.from(
        matCard.shadowRoot?.querySelectorAll<HTMLElement>("a.cm-room-link, button.cm-val-btn") ??
          [],
      )) {
        expect(btn.getBoundingClientRect().height).toBeGreaterThanOrEqual(24);
      }

      // RTL mirroring: on desktop RTL, room column sits on the right of airflow column
      if (rtl && width >= 680) {
        const firstRow = matCard.shadowRoot!.querySelector(".cm-row")!;
        const roomRect = firstRow.querySelector(".cm-room-cell")!.getBoundingClientRect();
        const flowRect = firstRow.querySelector(".cm-cell-airflow")!.getBoundingClientRect();
        expect(roomRect.left).toBeGreaterThan(flowRect.right - 2);
      }

      matWrap.remove();
    }
  });

  it("Fix-Paket C: enforces M11 matrix zero-overflow across 360–1280px, M14 WCAG 2.1 AA contrasts (Light & Dark), M15 single 3px stripe & RTL arrow flip, and M16 layout geometry", async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx2d = canvas.getContext("2d", { willReadFrequently: true })!;
    const parseRgba = (cssColor: string): [number, number, number, number] => {
      ctx2d.clearRect(0, 0, 1, 1);
      ctx2d.fillStyle = "rgba(0,0,0,0)";
      ctx2d.fillStyle = cssColor;
      ctx2d.fillRect(0, 0, 1, 1);
      const d = ctx2d.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2], d[3] / 255];
    };
    const compositeOver = (
      fg: [number, number, number, number],
      bg: [number, number, number],
    ): [number, number, number] => {
      const a = fg[3];
      return [
        Math.round(fg[0] * a + bg[0] * (1 - a)),
        Math.round(fg[1] * a + bg[1] * (1 - a)),
        Math.round(fg[2] * a + bg[2] * (1 - a)),
      ];
    };
    const relLum = ([r, g, b]: [number, number, number]): number => {
      const lin = [r, g, b].map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
    };
    const contrastRatio = (a: [number, number, number], b: [number, number, number]): number => {
      const l1 = relLum(a);
      const l2 = relLum(b);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    };
    const applyHaTheme = (dark: boolean): [number, number, number] => {
      const root = document.documentElement;
      if (dark) {
        root.style.setProperty("--ha-card-background", "#1c1c1c");
        root.style.setProperty("--card-background-color", "#1c1c1c");
        root.style.setProperty("--primary-text-color", "#e1e1e1");
        root.style.setProperty("--secondary-text-color", "#9b9b9b");
        root.style.setProperty("--divider-color", "rgba(225,225,225,0.14)");
        root.style.setProperty("--secondary-background-color", "#282828");
        root.style.setProperty("--primary-color", "#03a9f4");
        root.style.setProperty("--info-color", "#039be5");
        root.style.setProperty("--warning-color", "#ffa600");
        root.style.setProperty("--error-color", "#db4437");
        root.style.setProperty("--success-color", "#43a047");
        return [28, 28, 28];
      }
      root.style.setProperty("--ha-card-background", "#ffffff");
      root.style.setProperty("--card-background-color", "#ffffff");
      root.style.setProperty("--primary-text-color", "#212121");
      root.style.setProperty("--secondary-text-color", "#727272");
      root.style.setProperty("--divider-color", "rgba(0,0,0,0.12)");
      root.style.setProperty("--secondary-background-color", "#f0f0f0");
      root.style.setProperty("--primary-color", "#03a9f4");
      root.style.setProperty("--info-color", "#039be5");
      root.style.setProperty("--warning-color", "#ffa600");
      root.style.setProperty("--error-color", "#db4437");
      root.style.setProperty("--success-color", "#43a047");
      return [255, 255, 255];
    };

    try {
      // 1. M11: Climate matrix zero overflow across 360..1280px (incl. 560–655px edge widths) for 8-col and 7-col payloads.
      applyHaTheme(false);
      const matrix8Col: ClimateMatrixPayload = {
        found: true,
        language: "de",
        server_now_utc: "2026-12-22T20:00:00Z",
        entry_id: "e1",
        outdoor_air_temperature: 4.5,
        outdoor_temperature_entity_id: "sensor.outdoor_t",
        units: [
          {
            key: "slave_2",
            name: "Wohnzimmer",
            profile: "ii_fc_voc",
            profile_label: "M-WRG-II (O/VOC-AUL)",
            available: true,
            operation_mode: "co2_control",
            intensive_active: true,
            frost_protection_active: false,
            supply_air_flow: 60,
            extract_air_flow: 40,
            extract_air_temperature: 22.9,
            humidity_extract_air: 67,
            absolute_humidity_extract_air: 13.4,
            absolute_humidity_supply_air: 10.2,
            dehumidification_possible: true,
            co2_extract_air: 1290,
            voc_supply_air: 560,
            voc_extract_air: null,
            heat_recovery_efficiency: 88.1,
            heat_recovery_power_w: 204,
            navigation_path: "room-slave-2",
            entities: {
              supply_air_flow: "sensor.living_flow",
              extract_air_temperature: "sensor.living_t",
              humidity_extract_air: "sensor.living_rh",
              co2_extract_air: "sensor.living_co2",
              voc_supply_air: "sensor.living_voc",
              heat_recovery_efficiency: "sensor.living_hrv",
            },
          },
        ],
      };
      const matrix7Col: ClimateMatrixPayload = {
        ...matrix8Col,
        units: [
          {
            ...matrix8Col.units[0],
            voc_supply_air: null,
            entities: {
              supply_air_flow: "sensor.living_flow",
              extract_air_temperature: "sensor.living_t",
              humidity_extract_air: "sensor.living_rh",
              co2_extract_air: "sensor.living_co2",
              heat_recovery_efficiency: "sensor.living_hrv",
            },
          },
        ],
      };

      for (const [colsLabel, payload] of [
        ["8col", matrix8Col],
        ["7col", matrix7Col],
      ] as const) {
        for (const width of [360, 560, 580, 600, 615, 620, 650, 680, 768, 1280] as const) {
          await page.viewport(width, 900);
          const wrap = document.createElement("div");
          wrap.style.width = `${width - 16}px`;
          const card = document.createElement(
            "mv-browser-climate-matrix-card",
          ) as MeltemClimateMatrixCard;
          card.setConfig({ show_header: true });
          card.hass = {
            language: "de",
            callWS: vi.fn(async () => payload) as unknown as HomeAssistant["callWS"],
          };
          wrap.appendChild(card);
          document.body.appendChild(wrap);
          await vi.waitFor(() =>
            expect(card.shadowRoot?.querySelector(".cm-table")).not.toBeNull(),
          );
          await card.updateComplete;

          const haCard = card.shadowRoot!.querySelector<HTMLElement>("ha-card")!;
          const cmTable = card.shadowRoot!.querySelector<HTMLElement>(".cm-table")!;
          const cmRow = card.shadowRoot!.querySelector<HTMLElement>(".cm-row")!;
          expect(
            haCard.scrollWidth,
            `matrix ${colsLabel}@${width} ha-card overflow`,
          ).toBeLessThanOrEqual(haCard.clientWidth + 1);
          expect(
            cmTable.scrollWidth,
            `matrix ${colsLabel}@${width} .cm-table overflow`,
          ).toBeLessThanOrEqual(cmTable.clientWidth + 1);
          expect(
            cmRow.scrollWidth,
            `matrix ${colsLabel}@${width} .cm-row overflow`,
          ).toBeLessThanOrEqual(cmRow.clientWidth + 1);
          wrap.remove();
        }
      }

      // 2. M14 (WCAG 2.1 AA contrasts in Light & Dark) + M15 (single 3px stripe & RTL arrow flip).
      await page.viewport(1280, 960);
      for (const dark of [false, true] as const) {
        const cardBg = applyHaTheme(dark);
        const mode = dark ? "Dark" : "Light";

        // 2a. Cross-vent card: primary CTA, switch ON track, tinted secondary text, single 3px stripe.
        const cvWrap = document.createElement("div");
        cvWrap.style.width = "1080px";
        const cvCard = document.createElement(
          "mv-browser-cross-vent-card",
        ) as MeltemCrossVentilationCard;
        cvCard.setConfig({ show_header: true });
        cvCard.hass = {
          language: "en",
          callWS: vi.fn(async () => ({
            ...SAMPLE_CROSS_VENT,
            outdoor_air_temperature: 17.0,
            active_cross_ventilation: {
              active: true,
              supply_units: ["Wohnzimmer"],
              extract_units: ["Bad"],
              supply_flow: 40,
              extract_flow: 40,
            },
            units: SAMPLE_CROSS_VENT.units.map((u, idx) => ({
              ...u,
              extract_air_temperature: idx === 0 ? 25.5 : 21.5,
            })),
          })) as unknown as HomeAssistant["callWS"],
        };
        cvWrap.appendChild(cvCard);
        document.body.appendChild(cvWrap);
        await vi.waitFor(() =>
          expect(cvCard.shadowRoot?.querySelector(".mv-cv-banner")).not.toBeNull(),
        );
        await cvCard.updateComplete;

        // Single 3px accent stripe on active banner inside tone-blue card.
        const cvBanner = cvCard.shadowRoot!.querySelector<HTMLElement>(".mv-cv-banner")!;
        expect(getComputedStyle(cvBanner).borderInlineStartWidth).toBe("1px");

        // Primary CTA button contrast (>= 4.5:1 text/bg, >= 3.0:1 bg/card).
        const primaryBtn = cvCard.shadowRoot!.querySelector<HTMLElement>(".mv-btn-primary")!;
        const pBg = compositeOver(parseRgba(getComputedStyle(primaryBtn).backgroundColor), cardBg);
        const pFg = compositeOver(parseRgba(getComputedStyle(primaryBtn).color), pBg);
        expect(contrastRatio(pFg, pBg), `${mode} .mv-btn-primary text`).toBeGreaterThanOrEqual(4.5);
        expect(
          contrastRatio(pBg, cardBg),
          `${mode} .mv-btn-primary vs card`,
        ).toBeGreaterThanOrEqual(3.0);

        // Switch ON track contrast (>= 3.0:1 vs button bg & vs white thumb).
        const swBtn = cvCard.shadowRoot!.querySelector<HTMLElement>(
          ".mv-cv-balance-btn.is-active",
        )!;
        const swTrack = swBtn.querySelector<HTMLElement>(".mv-cv-switch-track")!;
        const swThumb = swBtn.querySelector<HTMLElement>(".mv-cv-switch-thumb")!;
        const swBtnBg = compositeOver(parseRgba(getComputedStyle(swBtn).backgroundColor), cardBg);
        const swTrackBg = compositeOver(
          parseRgba(getComputedStyle(swTrack).backgroundColor),
          swBtnBg,
        );
        const swThumbBg = compositeOver(
          parseRgba(getComputedStyle(swThumb).backgroundColor),
          swTrackBg,
        );
        expect(
          contrastRatio(swTrackBg, swBtnBg),
          `${mode} switch ON track vs btn`,
        ).toBeGreaterThanOrEqual(3.0);
        expect(
          contrastRatio(swThumbBg, swTrackBg),
          `${mode} switch ON thumb vs track`,
        ).toBeGreaterThanOrEqual(3.0);

        // Tinted suggestion detail text >= 4.5:1.
        const sugBtn = cvCard.shadowRoot?.querySelector<HTMLElement>(".mv-cv-suggestion-btn");
        const sugDetail = sugBtn?.querySelector<HTMLElement>(".mv-cv-suggestion-detail");
        if (sugBtn && sugDetail) {
          const sugBg = compositeOver(parseRgba(getComputedStyle(sugBtn).backgroundColor), cardBg);
          const sugFg = compositeOver(parseRgba(getComputedStyle(sugDetail).color), sugBg);
          expect(
            contrastRatio(sugFg, sugBg),
            `${mode} .mv-cv-suggestion-detail`,
          ).toBeGreaterThanOrEqual(4.5);
        }

        // M16: Desktop 2-col footer stacks cleanly with start-edge alignment (no diagonal Z-break).
        const startRect = cvCard
          .shadowRoot!.querySelector<HTMLElement>(".mv-cv-start-btn")!
          .getBoundingClientRect();
        const returnsRect = cvCard
          .shadowRoot!.querySelector<HTMLElement>(".mv-cv-footer-returns")!
          .getBoundingClientRect();
        expect(Math.abs(startRect.left - returnsRect.left)).toBeLessThanOrEqual(2);
        cvWrap.remove();

        // 2b. Filter maintenance bars: .soon and .ok >= 3.0:1 against .fm-bar-track.
        const fmWrap = document.createElement("div");
        fmWrap.style.width = "480px";
        const fmCard = document.createElement(
          "mv-browser-filter-maintenance-card",
        ) as MeltemFilterMaintenanceCard;
        fmCard.setConfig({ show_header: true });
        fmCard.hass = {
          language: "en",
          callWS: vi.fn(async () => ({
            found: true,
            language: "en",
            server_now_utc: "2026-12-22T20:00:00Z",
            entry_id: "e1",
            filters: [
              {
                key: "slave_2",
                name: "Living",
                profile: "ii_fc",
                profile_label: "M-WRG-II (-FC)",
                available: true,
                days_until_filter_change: 18,
                filter_change_due: false,
                operating_hours: 1200,
                fan_motor_hours: 1100,
                navigation_path: "room-slave-2",
                filter_entity_id: "binary_sensor.f1",
                days_entity_id: "sensor.d1",
                operating_hours_entity_id: "sensor.h1",
                fan_motor_hours_entity_id: null,
              },
              {
                key: "slave_3",
                name: "Bedroom",
                profile: "ii_f",
                profile_label: "M-WRG-II (-F)",
                available: true,
                days_until_filter_change: 140,
                filter_change_due: false,
                operating_hours: null,
                fan_motor_hours: null,
                navigation_path: "room-slave-3",
                filter_entity_id: "binary_sensor.f2",
                days_entity_id: "sensor.d2",
                operating_hours_entity_id: null,
                fan_motor_hours_entity_id: null,
              },
            ],
          })) as unknown as HomeAssistant["callWS"],
        };
        fmWrap.appendChild(fmCard);
        document.body.appendChild(fmWrap);
        await vi.waitFor(() =>
          expect(fmCard.shadowRoot?.querySelector(".fm-bar-fill.soon")).not.toBeNull(),
        );
        await fmCard.updateComplete;
        const track = fmCard.shadowRoot!.querySelector<HTMLElement>(".fm-bar-track")!;
        const trackBg = compositeOver(parseRgba(getComputedStyle(track).backgroundColor), cardBg);
        const soonFill = fmCard.shadowRoot!.querySelector<HTMLElement>(".fm-bar-fill.soon")!;
        const okFill = fmCard.shadowRoot!.querySelector<HTMLElement>(".fm-bar-fill.ok")!;
        const soonRgb = compositeOver(
          parseRgba(getComputedStyle(soonFill).backgroundColor),
          trackBg,
        );
        const okRgb = compositeOver(parseRgba(getComputedStyle(okFill).backgroundColor), trackBg);
        expect(contrastRatio(soonRgb, trackBg), `${mode} .fm-bar-fill.soon`).toBeGreaterThanOrEqual(
          3.0,
        );
        expect(contrastRatio(okRgb, trackBg), `${mode} .fm-bar-fill.ok`).toBeGreaterThanOrEqual(
          3.0,
        );
        fmWrap.remove();

        // 2c. System health: warn KPI tile text/dot, stale dot, single 3px stripe, RTL arrow flip.
        const shWrap = document.createElement("div");
        shWrap.style.width = "900px";
        if (dark) shWrap.dir = "rtl";
        const shCard = document.createElement(
          "mv-browser-system-health-card",
        ) as MeltemSystemHealthCard;
        shCard.setConfig({ show_header: true, room_navigation_enabled: true });
        shCard.hass = {
          language: "en",
          callWS: vi.fn(async () => ({
            found: true,
            language: "en",
            server_now_utc: "2026-12-22T20:00:00Z",
            entry_id: "e1",
            integration_url: "/config/integrations/integration/meltem_ventilation",
            repairs_url: "/config/repairs",
            gateway: {
              connected: true,
              connection_type: "serial",
              device_id: "gw1",
              device_url: "/config/devices/device/gw1",
              configured_unit_count: 2,
              available_unit_count: 1,
              reported_device_count: 3,
              mean_response_time_ms: 42,
              request_success_rate: 92,
              last_answer_iso: "2026-12-22T19:59:50Z",
              uptime_days: 5,
              rf_load_current_hour: null,
              rf_messages_current_hour: null,
              backoff_seconds: null,
              consecutive_timeouts: 0,
              last_job_error: "Timeout on slave 3",
              entities: {},
            },
            units: [
              {
                key: "slave_2",
                slave: 2,
                name: "Living",
                profile: "ii_fc",
                profile_label: "M-WRG-II (-FC)",
                available: true,
                connectivity: true,
                data_health_stale: true,
                error_status: false,
                device_fault: false,
                value_error_status: false,
                rf_comm_status: false,
                rf_signal_strength: null,
                rf_last_seen_age_seconds: null,
                last_successful_update: "2026-12-22T19:59:00Z",
                last_room_error: null,
                read_groups: [],
                recent_writes: [],
                navigation_path: "room-slave-2",
                device_url: "/config/devices/device/dev2",
                entities: {},
              },
            ],
            cumulative: {
              any_enabled: false,
              period_started_at: null,
              modbus_attempts_total: null,
              modbus_failures_total: null,
              link_recycles_total: null,
              failed_read_groups_total: null,
              write_issues_total: null,
              reset_button_entity_id: null,
              entities: {},
            },
          })) as unknown as HomeAssistant["callWS"],
        };
        shWrap.appendChild(shCard);
        document.body.appendChild(shWrap);
        await vi.waitFor(() =>
          expect(shCard.shadowRoot?.querySelector(".mv-kpi-tile.is-warn")).not.toBeNull(),
        );
        shCard.shadowRoot?.querySelector<HTMLButtonElement>(".sh-unit-summary")?.click();
        await shCard.updateComplete;

        const warnTile = shCard.shadowRoot!.querySelector<HTMLElement>(".mv-kpi-tile.is-warn")!;
        expect(getComputedStyle(warnTile).borderInlineStartWidth).toBe("1px");
        const calloutRow = shCard.shadowRoot!.querySelector<HTMLElement>(
          ".mv-alert-row.sh-callout",
        )!;
        expect(getComputedStyle(calloutRow).borderInlineStartWidth).toBe("1px");

        const warnTileBg = compositeOver(
          parseRgba(getComputedStyle(warnTile).backgroundColor),
          cardBg,
        );
        const warnSub = warnTile.querySelector<HTMLElement>(".sh-kpi-sub")!;
        const warnSubFg = compositeOver(parseRgba(getComputedStyle(warnSub).color), warnTileBg);
        expect(
          contrastRatio(warnSubFg, warnTileBg),
          `${mode} .mv-kpi-tile.is-warn .sh-kpi-sub`,
        ).toBeGreaterThanOrEqual(4.5);

        const warnDot = warnTile.querySelector<HTMLElement>(".sh-kpi-dot.warn")!;
        const warnDotRgb = compositeOver(
          parseRgba(getComputedStyle(warnDot).backgroundColor),
          warnTileBg,
        );
        expect(
          contrastRatio(warnDotRgb, warnTileBg),
          `${mode} .sh-kpi-dot.warn`,
        ).toBeGreaterThanOrEqual(3.0);

        const staleDot = shCard.shadowRoot!.querySelector<HTMLElement>(".sh-dot.stale")!;
        const staleDotRgb = compositeOver(
          parseRgba(getComputedStyle(staleDot).backgroundColor),
          cardBg,
        );
        expect(contrastRatio(staleDotRgb, cardBg), `${mode} .sh-dot.stale`).toBeGreaterThanOrEqual(
          3.0,
        );

        // M15 RTL arrow mirroring check (dark pass uses dir="rtl").
        if (dark) {
          const arrowIcon = shCard.shadowRoot!.querySelector<HTMLElement>(
            '.sh-detail-actions ha-icon[icon="mdi:arrow-right"]',
          )!;
          expect(getComputedStyle(arrowIcon).transform).toContain("-1");
        }
        shWrap.remove();

        // 2d. Climate chart multi-room palette: all 8 room colors + threshold >= 3.0:1 vs plot bg, room-6 != room-1.
        const ccWrap = document.createElement("div");
        ccWrap.style.width = "760px";
        const ccCard = document.createElement(
          "mv-browser-climate-chart-card",
        ) as MeltemClimateChartCard;
        ccCard.setConfig({ scope: "room", unit: "slave_2", default_metric: "temp" });
        ccCard.hass = {
          language: "en",
          callWS: vi.fn(async (msg: Record<string, unknown>) =>
            msg.type === "meltem_ventilation/climate_history_meta"
              ? {
                  found: true,
                  language: "en",
                  server_now_utc: "2026-12-22T20:00:00Z",
                  entry_id: "e1",
                  scope: "room",
                  unit_key: "slave_2",
                  name: "Living",
                  profile: "ii_fc",
                  profile_label: "M-WRG-II (-FC)",
                  available: true,
                  operation_mode: "automatic",
                  supports_humidity: true,
                  supports_co2: true,
                  supports_voc: false,
                  supports_hrv: true,
                  humidity_starting_point: 55,
                  co2_starting_point: 900,
                  live: { extract_air_temperature: 21.8 },
                  available_units: [],
                  entities: { extract_air_temperature: "sensor.living_t" },
                  compare_units: [],
                }
              : {},
          ) as unknown as HomeAssistant["callWS"],
        };
        ccWrap.appendChild(ccCard);
        document.body.appendChild(ccWrap);
        await vi.waitFor(() => expect(ccCard.shadowRoot?.querySelector("ha-card")).not.toBeNull());
        await ccCard.updateComplete;
        const ccStyle = getComputedStyle(ccCard);
        const probeBg = compositeOver(
          parseRgba(ccStyle.getPropertyValue("--mv-surface-subtle").trim()),
          cardBg,
        );
        const roomColors: string[] = [];
        for (let i = 0; i < 8; i += 1) {
          const val = ccStyle.getPropertyValue(`--mc-room-${i}`).trim();
          roomColors.push(val);
          const rgb = compositeOver(parseRgba(val), probeBg);
          expect(contrastRatio(rgb, probeBg), `${mode} --mc-room-${i}`).toBeGreaterThanOrEqual(3.0);
        }
        expect(roomColors[6]).not.toBe(roomColors[1]);
        const threshRgb = compositeOver(
          parseRgba(ccStyle.getPropertyValue("--mc-color-threshold").trim()),
          probeBg,
        );
        expect(
          contrastRatio(threshRgb, probeBg),
          `${mode} --mc-color-threshold`,
        ).toBeGreaterThanOrEqual(3.0);
        ccWrap.remove();
      }

      // 3. M16 & Minor #14 mobile/tablet geometry checks (360px & 768px).
      applyHaTheme(false);
      await page.viewport(360, 960);

      // 3a. Odd chart tabs (7 tabs) at 360px: last tab spans full grid width (no orphan hole).
      const oddChartWrap = document.createElement("div");
      oddChartWrap.style.width = "344px";
      const oddChartCard = document.createElement(
        "mv-browser-climate-chart-card",
      ) as MeltemClimateChartCard;
      oddChartCard.setConfig({ scope: "house", default_metric: "temp" });
      oddChartCard.hass = {
        language: "de",
        callWS: vi.fn(async (msg: Record<string, unknown>) =>
          msg.type === "meltem_ventilation/climate_history_meta"
            ? {
                found: true,
                language: "de",
                server_now_utc: "2026-12-22T20:00:00Z",
                entry_id: "e1",
                scope: "house",
                unit_key: null,
                name: "Haus",
                profile: "",
                profile_label: "",
                available: true,
                operation_mode: null,
                supports_humidity: true,
                supports_co2: true,
                supports_voc: true,
                supports_hrv: true,
                humidity_starting_point: null,
                co2_starting_point: null,
                entities: {
                  supply_air_flow: "sensor.gw_s",
                  extract_air_flow: "sensor.gw_e",
                  heat_recovery_power: "sensor.gw_p",
                },
                live: { supply_air_flow: 120, extract_air_flow: 120, heat_recovery_power: 420 },
                available_units: [],
                compare_units: [
                  {
                    key: "slave_2",
                    name: "Wohnzimmer",
                    profile: "ii_fc_voc",
                    available: true,
                    entities: {
                      extract_air_temperature: "sensor.t",
                      humidity_extract_air: "sensor.h",
                      co2_extract_air: "sensor.c",
                      voc_supply_air: "sensor.v",
                      heat_recovery_efficiency: "sensor.r",
                    },
                    live: {
                      extract_air_temperature: 21.5,
                      humidity_extract_air: 50,
                      co2_extract_air: 700,
                      voc_supply_air: 300,
                      heat_recovery_efficiency: 86,
                    },
                  },
                ],
              }
            : {},
        ) as unknown as HomeAssistant["callWS"],
      };
      oddChartWrap.appendChild(oddChartCard);
      document.body.appendChild(oddChartWrap);
      await vi.waitFor(() =>
        expect(oddChartCard.shadowRoot?.querySelectorAll(".mc-tab").length).toBe(7),
      );
      await oddChartCard.updateComplete;
      const tabs = Array.from(oddChartCard.shadowRoot!.querySelectorAll<HTMLElement>(".mc-tab"));
      expect(tabs[6].getBoundingClientRect().width).toBeGreaterThan(
        tabs[0].getBoundingClientRect().width * 1.8,
      );
      oddChartWrap.remove();

      // 3b. Cross-vent preview arrow stays coupled on the same line as the first extract pill at 360px.
      const cvMobWrap = document.createElement("div");
      cvMobWrap.style.width = "344px";
      const cvMobCard = document.createElement(
        "mv-browser-cross-vent-card",
      ) as MeltemCrossVentilationCard;
      cvMobCard.setConfig({ show_header: true });
      cvMobCard.hass = {
        language: "en",
        callWS: vi.fn(async () => SAMPLE_CROSS_VENT) as unknown as HomeAssistant["callWS"],
      };
      cvMobWrap.appendChild(cvMobCard);
      document.body.appendChild(cvMobWrap);
      await vi.waitFor(() =>
        expect(cvMobCard.shadowRoot?.querySelector(".mv-cv-preview-arrow")).not.toBeNull(),
      );
      await cvMobCard.updateComplete;
      const arrowRect = cvMobCard
        .shadowRoot!.querySelector<HTMLElement>(".mv-cv-preview-arrow")!
        .getBoundingClientRect();
      const firstExtractRect = cvMobCard
        .shadowRoot!.querySelector<HTMLElement>(".mv-cv-flow-pill.is-extract")!
        .getBoundingClientRect();
      expect(Math.abs(arrowRect.top - firstExtractRect.top)).toBeLessThan(16);
      cvMobWrap.remove();

      // 3c. Room card wrapped .mv-hero-actions stays right-aligned at 360px + single 3px stripe on alert row.
      const roomMobWrap = document.createElement("div");
      roomMobWrap.style.width = "344px";
      const roomMobCard = document.createElement("mv-browser-room-card") as MeltemRoomCard;
      roomMobCard.setConfig({ unit: "slave_2", layout: "full", show_header: true });
      roomMobCard.hass = {
        language: "de",
        callWS: vi.fn(async () => ({
          ...SAMPLE_ROOM,
          airflow_linked: false,
          supply_level: 70,
          extract_level: 30,
          supply_measured: 70,
          extract_measured: 30,
        })) as unknown as HomeAssistant["callWS"],
      };
      roomMobWrap.appendChild(roomMobCard);
      document.body.appendChild(roomMobWrap);
      await vi.waitFor(() =>
        expect(roomMobCard.shadowRoot?.querySelector(".mv-hero-actions")).not.toBeNull(),
      );
      await roomMobCard.updateComplete;
      const heroRowRect = roomMobCard
        .shadowRoot!.querySelector<HTMLElement>(".mv-hero-row")!
        .getBoundingClientRect();
      const heroActRect = roomMobCard
        .shadowRoot!.querySelector<HTMLElement>(".mv-hero-actions")!
        .getBoundingClientRect();
      expect(Math.abs(heroActRect.right - heroRowRect.right)).toBeLessThanOrEqual(2);
      const roomAlertRow = roomMobCard.shadowRoot!.querySelector<HTMLElement>(".mv-alert-row")!;
      expect(getComputedStyle(roomAlertRow).borderInlineStartWidth).toBe("1px");
      roomMobWrap.remove();
    } finally {
      applyTheme(false);
    }
  });
});
