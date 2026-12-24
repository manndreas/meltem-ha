import { afterEach, describe, expect, it, vi } from "vitest";

import { MeltemHouseControlCard } from "../src/cards/house/house-card.ts";
import {
  collectIntensiveTargets,
  collectPresetModeTargets,
  collectSensorModeTargets,
  computeActiveHousePreset,
  computeBalanceGauge,
  computeHouseAirflowCapacity,
  computeHouseCardTone,
  computeHouseFilterSoon,
  computeHouseIntensiveState,
  computeHouseSensorState,
  computeHouseStatusPill,
  computeHouseWriteStatus,
  defaultHouseCustomAirflow,
  HOUSE_QUICK_PRESETS,
  hasAnyHouseIntensive,
  hasIntensiveCapableUnits,
  hasSensorCapableUnits,
  housePresetLabel,
  isSensorControlledOperationMode,
  planSensorReturn,
  resolveHouseAirflowCap,
  resolveHouseAirflowTarget,
  sortHouseAlerts,
} from "../src/cards/house/house-logic.ts";
import { COMMON_UI_I18N, HOUSE_CARD_I18N } from "../src/generated/card_i18n.ts";
import type { HouseOverviewPayload, HouseUnitSummaryPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import { dismissFallbackToast } from "../src/toast.ts";
import type { HomeAssistant } from "../src/types.ts";

defineElementOnce("mv-test-house-card", MeltemHouseControlCard);

function makeHouseUnit(
  overrides: Partial<HouseUnitSummaryPayload> & { key: string; name: string },
): HouseUnitSummaryPayload {
  return {
    profile: "ii_fc",
    profile_label: "M-WRG-II (-FC)",
    slave: 2,
    device_id: `dev_${overrides.key}`,
    max_airflow: 100,
    available: true,
    supply_air_flow: 35,
    extract_air_flow: 35,
    airflow_balance: 0,
    level_source: "measured",
    operation_mode: "manual",
    operation_mode_entity_id: `select.${overrides.key}_operation_mode`,
    default_sensor_mode: "automatic",
    preset_mode: "medium",
    preset_mode_entity_id: `select.${overrides.key}_preset_mode`,
    intensive_active: false,
    intensive_entity_id: `switch.${overrides.key}_intensive`,
    frost_protection_active: false,
    error_status: false,
    filter_change_due: false,
    days_until_filter_change: 90,
    write_status: null,
    write_status_detail: null,
    navigation_path: `room-${overrides.key}`,
    ...overrides,
  };
}

function makeHousePayload(overrides: Partial<HouseOverviewPayload> = {}): HouseOverviewPayload {
  return {
    found: true,
    language: "en",
    server_now_utc: "2026-12-22T20:00:00Z",
    entry_id: "entry_1",
    gateway_device_id: "dev_gateway",
    gateway_connected: true,
    configured_unit_count: 3,
    available_unit_count: 3,
    pending_unit_count: 0,
    write_issue_unit_count: 0,
    max_common_airflow: 97,
    total_supply_air_flow: 105,
    total_extract_air_flow: 105,
    total_airflow_balance: 0,
    totals_complete: true,
    unknown_units: [],
    outdoor_air_temperature: 7.4,
    outdoor_temperature_entity_id: "sensor.living_outdoor_temp",
    heat_recovery_power_w: null,
    heat_recovery_energy_kwh: null,
    heat_loss_power_w: null,
    heat_loss_energy_kwh: null,
    active_cross_ventilation: {
      active: false,
      supply_units: [],
      extract_units: [],
      supply_flow: 0,
      extract_flow: 0,
    },
    gateway_entities: {
      gateway_connectivity: "binary_sensor.meltem_gw_conn",
      gateway_supply_air_flow: "sensor.meltem_total_supply",
      gateway_extract_air_flow: "sensor.meltem_total_extract",
      gateway_airflow_delta: "sensor.meltem_total_delta",
      gateway_heat_recovery_power: "sensor.meltem_hrv_w",
      gateway_heat_recovery_energy: "sensor.meltem_hrv_kwh",
      gateway_heat_loss_power: "sensor.meltem_loss_w",
      gateway_heat_loss_energy: "sensor.meltem_loss_kwh",
    },
    alerts: [],
    units: [
      makeHouseUnit({ key: "slave_2", name: "Living", slave: 2 }),
      makeHouseUnit({ key: "slave_3", name: "Bedroom", slave: 3 }),
      makeHouseUnit({ key: "slave_4", name: "Bath", slave: 4 }),
    ],
    ...overrides,
  };
}

function makeHouseHass(
  payload: HouseOverviewPayload,
  callService = vi.fn(async () => {}),
): {
  hass: HomeAssistant;
  push: (next: HouseOverviewPayload) => void;
  callService: typeof callService;
} {
  const sub: { push?: (p: unknown) => void } = {};
  const hass: HomeAssistant = {
    language: payload.language,
    states: {},
    connection: {
      subscribeMessage: vi.fn(async (cb) => {
        sub.push = cb as (p: unknown) => void;
        sub.push(payload);
        return () => {};
      }),
    },
    callWS: vi.fn(async () => payload) as unknown as HomeAssistant["callWS"],
    callService: callService as unknown as HomeAssistant["callService"],
  };
  return { hass, push: (next) => sub.push?.(next), callService };
}

describe("house-logic pure helpers", () => {
  const enHouse = HOUSE_CARD_I18N.en;
  const enCommon = COMMON_UI_I18N.en;

  it("handles presets, offline filtering, intensive states, and airflow targets cleanly", () => {
    expect(HOUSE_QUICK_PRESETS.map((p) => p.option)).toEqual(["low", "medium", "high"]);
    expect(housePresetLabel("off", enHouse)).toBe("All Off");
    expect(housePresetLabel("low", enHouse)).toBe("Low");
    expect(housePresetLabel("medium", enHouse)).toBe("Medium");
    expect(housePresetLabel("high", enHouse)).toBe("High");
    expect(isSensorControlledOperationMode("humidity_control")).toBe(true);
    expect(isSensorControlledOperationMode("co2_control")).toBe(true);
    expect(isSensorControlledOperationMode("automatic")).toBe(true);
    expect(isSensorControlledOperationMode("manual")).toBe(false);
    expect(isSensorControlledOperationMode(null)).toBe(false);
    expect(resolveHouseAirflowCap(makeHousePayload({ max_common_airflow: 97 }))).toBe(97);
    expect(resolveHouseAirflowCap(makeHousePayload({ max_common_airflow: 0 }))).toBe(100);
    expect(resolveHouseAirflowCap(makeHousePayload({ max_common_airflow: -5 }))).toBe(100);

    const base = makeHousePayload();
    expect(hasIntensiveCapableUnits(base)).toBe(true);
    expect(
      hasIntensiveCapableUnits(
        makeHousePayload({
          units: [makeHouseUnit({ key: "slave_2", name: "Living", intensive_entity_id: null })],
        }),
      ),
    ).toBe(false);
    expect(collectPresetModeTargets(base).map((t) => t.entityId)).toEqual([
      "select.slave_2_preset_mode",
      "select.slave_3_preset_mode",
      "select.slave_4_preset_mode",
    ]);
    expect(collectIntensiveTargets(base, true).map((t) => t.entityId)).toEqual([
      "switch.slave_2_intensive",
      "switch.slave_3_intensive",
      "switch.slave_4_intensive",
    ]);

    // Partial outage skips offline unit for presets, intensive, and airflow target.
    const partialOutage = makeHousePayload({
      available_unit_count: 2,
      units: [
        makeHouseUnit({ key: "slave_2", name: "Living", available: true }),
        makeHouseUnit({ key: "slave_3", name: "Bedroom", available: false }),
        makeHouseUnit({ key: "slave_4", name: "Bath", available: true }),
      ],
    });
    expect(collectPresetModeTargets(partialOutage)).toEqual([
      { entityId: "select.slave_2_preset_mode", unitName: "Living" },
      { entityId: "select.slave_4_preset_mode", unitName: "Bath" },
    ]);
    expect(collectIntensiveTargets(partialOutage, true).map((t) => t.entityId)).toEqual([
      "switch.slave_2_intensive",
      "switch.slave_4_intensive",
    ]);
    expect(resolveHouseAirflowTarget(partialOutage)).toEqual({
      target: { device_id: ["dev_slave_2", "dev_slave_4"] },
      targetCount: 2,
    });
    // All online uses gateway_device_id; falls back to unit device_ids when gateway_device_id is null.
    expect(resolveHouseAirflowTarget(base)).toEqual({
      target: { device_id: "dev_gateway" },
      targetCount: 3,
    });
    expect(resolveHouseAirflowTarget(makeHousePayload({ gateway_device_id: null }))).toEqual({
      target: { device_id: ["dev_slave_2", "dev_slave_3", "dev_slave_4"] },
      targetCount: 3,
    });
    // Offline gateway or 0 available units yields null.
    expect(resolveHouseAirflowTarget(makeHousePayload({ gateway_connected: false }))).toBeNull();
    expect(resolveHouseAirflowTarget(makeHousePayload({ available_unit_count: 0 }))).toBeNull();
    expect(
      resolveHouseAirflowTarget(
        makeHousePayload({
          gateway_device_id: null,
          units: [makeHouseUnit({ key: "slave_2", name: "Living", device_id: null })],
        }),
      ),
    ).toBeNull();

    // Intensive states: none, partial (1 of 3), partial (2 online active + 1 offline), all.
    expect(hasAnyHouseIntensive(base)).toBe(false);
    expect(computeHouseIntensiveState(base)).toMatchObject({
      state: "none",
      activeCount: 0,
      allOnlineActive: false,
    });

    const partialIntensive = makeHousePayload({
      units: [
        makeHouseUnit({ key: "slave_2", name: "Living", intensive_active: true }),
        makeHouseUnit({ key: "slave_3", name: "Bedroom", intensive_active: false }),
        makeHouseUnit({ key: "slave_4", name: "Bath", intensive_active: false }),
      ],
    });
    expect(hasAnyHouseIntensive(partialIntensive)).toBe(true);
    expect(computeHouseIntensiveState(partialIntensive)).toMatchObject({
      state: "partial",
      activeCount: 1,
      onlineCapableCount: 3,
      allOnlineActive: false,
    });
    // Activating from partial state skips already-active Living.
    expect(collectIntensiveTargets(partialIntensive, true).map((t) => t.entityId)).toEqual([
      "switch.slave_3_intensive",
      "switch.slave_4_intensive",
    ]);
    expect(computeHouseCardTone(partialIntensive)).toBe("amber");

    const onlineIntensiveOneOffline = makeHousePayload({
      available_unit_count: 2,
      units: [
        makeHouseUnit({ key: "slave_2", name: "Living", intensive_active: true }),
        makeHouseUnit({ key: "slave_3", name: "Bedroom", available: false }),
        makeHouseUnit({ key: "slave_4", name: "Bath", intensive_active: true }),
      ],
    });
    expect(computeHouseIntensiveState(onlineIntensiveOneOffline)).toMatchObject({
      state: "partial",
      activeCount: 2,
      onlineCapableCount: 2,
      allOnlineActive: true,
    });
    expect(
      collectIntensiveTargets(onlineIntensiveOneOffline, false).map((t) => t.entityId),
    ).toEqual(["switch.slave_2_intensive", "switch.slave_4_intensive"]);

    const allIntensive = makeHousePayload({
      configured_unit_count: 2,
      available_unit_count: 2,
      units: [
        makeHouseUnit({ key: "slave_2", name: "Living", intensive_active: true }),
        makeHouseUnit({ key: "slave_3", name: "Bath", intensive_active: true }),
      ],
    });
    expect(computeHouseIntensiveState(allIntensive).state).toBe("all");
    expect(computeHouseCardTone(allIntensive)).toBe("amber");
  });

  it("keeps All Off mutually exclusive with Intensive, sensor-idle, and partial outages", () => {
    expect(computeActiveHousePreset(makeHousePayload())).toBe("medium");
    expect(computeActiveHousePreset(makeHousePayload({ configured_unit_count: 0 }))).toBeNull();
    // Mixed presets -> null
    expect(
      computeActiveHousePreset(
        makeHousePayload({
          configured_unit_count: 2,
          available_unit_count: 2,
          units: [
            makeHouseUnit({ key: "slave_2", name: "Living", preset_mode: "low" }),
            makeHouseUnit({ key: "slave_3", name: "Bath", preset_mode: "high" }),
          ],
        }),
      ),
    ).toBeNull();
    // Partial outage -> never falsely claims unanimous preset or All Off
    expect(
      computeActiveHousePreset(
        makeHousePayload({
          configured_unit_count: 3,
          available_unit_count: 2,
          units: [
            makeHouseUnit({ key: "slave_2", name: "Living", preset_mode: "low" }),
            makeHouseUnit({ key: "slave_3", name: "Bedroom", available: false }),
            makeHouseUnit({ key: "slave_4", name: "Bath", preset_mode: "low" }),
          ],
        }),
      ),
    ).toBeNull();
    // Intensive started from operation_mode "off" must NOT highlight All Off
    expect(
      computeActiveHousePreset(
        makeHousePayload({
          configured_unit_count: 2,
          available_unit_count: 2,
          units: [
            makeHouseUnit({
              key: "slave_2",
              name: "Living",
              operation_mode: "off",
              intensive_active: true,
              supply_air_flow: 97,
              extract_air_flow: 97,
            }),
            makeHouseUnit({
              key: "slave_3",
              name: "Bath",
              operation_mode: "off",
              intensive_active: true,
              supply_air_flow: 97,
              extract_air_flow: 97,
            }),
          ],
        }),
      ),
    ).toBeNull();
    // Sensor-controlled unit idling at 0/0 m³/h must NOT mark All Off or grey card tone
    const sensorIdle = makeHousePayload({
      configured_unit_count: 1,
      available_unit_count: 1,
      total_supply_air_flow: 0,
      total_extract_air_flow: 0,
      units: [
        makeHouseUnit({
          key: "slave_2",
          name: "Living",
          operation_mode: "humidity_control",
          preset_mode: null,
          supply_air_flow: 0,
          extract_air_flow: 0,
        }),
      ],
    });
    expect(computeActiveHousePreset(sensorIdle)).toBeNull();
    expect(computeHouseCardTone(sensorIdle)).toBe("green");

    // Genuine All Off
    expect(
      computeActiveHousePreset(
        makeHousePayload({
          configured_unit_count: 1,
          available_unit_count: 1,
          units: [
            makeHouseUnit({
              key: "slave_2",
              name: "Living",
              operation_mode: "off",
              supply_air_flow: 0,
              extract_air_flow: 0,
            }),
          ],
        }),
      ),
    ).toBe("off");
    expect(
      computeActiveHousePreset(
        makeHousePayload({
          units: [],
          total_supply_air_flow: 0,
          total_extract_air_flow: 0,
        }),
      ),
    ).toBe("off");
    expect(computeActiveHousePreset(makeHousePayload({ units: [] }))).toBeNull();
  });

  it("computes card tones, status pills, write statuses, alerts, balance gauges, and default custom airflow", () => {
    expect(computeHouseCardTone(makeHousePayload())).toBe("green");
    expect(computeHouseCardTone(makeHousePayload({ gateway_connected: false }))).toBe("red");
    expect(computeHouseCardTone(makeHousePayload({ available_unit_count: 2 }))).toBe("amber");
    expect(computeHouseCardTone(makeHousePayload({ write_issue_unit_count: 1 }))).toBe("amber");
    expect(
      computeHouseCardTone(
        makeHousePayload({
          active_cross_ventilation: {
            active: true,
            supply_units: ["Living"],
            extract_units: ["Bath"],
            supply_flow: 40,
            extract_flow: 40,
          },
        }),
      ),
    ).toBe("blue");
    expect(
      computeHouseCardTone(
        makeHousePayload({ total_supply_air_flow: 0, total_extract_air_flow: 0 }),
      ),
    ).toBe("grey");

    expect(computeHouseStatusPill(makeHousePayload(), enHouse)).toMatchObject({
      label: "3/3 online",
      tone: "ok",
    });
    expect(
      computeHouseStatusPill(makeHousePayload({ available_unit_count: 2 }), enHouse).tone,
    ).toBe("warn");
    expect(
      computeHouseStatusPill(makeHousePayload({ gateway_connected: false }), enHouse).tone,
    ).toBe("error");

    expect(computeHouseWriteStatus(makeHousePayload(), enHouse)).toBeNull();
    expect(
      computeHouseWriteStatus(makeHousePayload({ pending_unit_count: 2 }), enHouse),
    ).toMatchObject({ kind: "pending", tone: "info", label: "Confirming 2 unit(s)…" });
    expect(
      computeHouseWriteStatus(
        makeHousePayload({
          write_issue_unit_count: 1,
          units: [
            makeHouseUnit({
              key: "slave_2",
              name: "Living",
              write_status: "mismatch",
              write_status_detail: "Read back 20 m³/h",
            }),
          ],
        }),
        enHouse,
      ),
    ).toMatchObject({
      kind: "issue",
      tone: "warn",
      label: "1 write issue(s)",
      tooltip: "Living: Read back 20 m³/h",
    });
    expect(
      computeHouseWriteStatus(
        makeHousePayload({
          write_issue_unit_count: 1,
          units: [makeHouseUnit({ key: "slave_2", name: "Living", write_status: "failed" })],
        }),
        enHouse,
      )?.tooltip,
    ).toBe("Living");
    expect(
      computeHouseWriteStatus(makeHousePayload({ write_issue_unit_count: 1, units: [] }), enHouse)
        ?.tooltip,
    ).toBe(enHouse.write_issue_tooltip);

    const sorted = sortHouseAlerts([
      {
        code: "i",
        severity: "info",
        title: "I",
        detail: "",
        unit_key: null,
        entity_id: null,
        navigation_path: null,
      },
      {
        code: "w",
        severity: "warning",
        title: "W",
        detail: "",
        unit_key: null,
        entity_id: null,
        navigation_path: null,
      },
      {
        code: "e",
        severity: "error",
        title: "E",
        detail: "",
        unit_key: null,
        entity_id: null,
        navigation_path: null,
      },
    ]);
    expect(sorted.map((a) => a.severity)).toEqual(["error", "warning", "info"]);

    expect(computeBalanceGauge(makeHousePayload(), enHouse, enCommon)).toMatchObject({
      known: true,
      direction: "balanced",
      fillWidthPct: 0,
      deltaValue: "0",
    });
    expect(
      computeBalanceGauge(
        makeHousePayload({
          total_supply_air_flow: 120,
          total_extract_air_flow: 90,
          total_airflow_balance: 30,
        }),
        enHouse,
        enCommon,
      ),
    ).toMatchObject({
      direction: "positive",
      fillStartPct: 50,
      deltaValue: "+30",
      deltaText: "+30 m³/h",
    });
    expect(
      computeBalanceGauge(
        makeHousePayload({
          total_supply_air_flow: 80,
          total_extract_air_flow: 110,
          total_airflow_balance: -30,
        }),
        enHouse,
        enCommon,
      ),
    ).toMatchObject({ direction: "negative", deltaValue: "−30", deltaText: "−30 m³/h" });
    expect(
      computeBalanceGauge(
        makeHousePayload({ totals_complete: false, total_airflow_balance: null }),
        enHouse,
        enCommon,
      ),
    ).toMatchObject({ known: false, deltaValue: "Incomplete", deltaText: "Incomplete" });

    // Capacity utilization across mixed unit max_airflows, stopped fans, tiny non-zero flows, and incomplete states
    expect(
      computeHouseAirflowCapacity(
        makeHousePayload({
          total_supply_air_flow: 95,
          total_extract_air_flow: 100,
          units: [
            makeHouseUnit({ key: "slave_2", name: "Living", slave: 2, max_airflow: 100 }),
            makeHouseUnit({ key: "slave_3", name: "Bedroom", slave: 3, max_airflow: 100 }),
            makeHouseUnit({ key: "slave_4", name: "Bath", slave: 4, max_airflow: 97 }),
          ],
        }),
      ),
    ).toEqual({
      maxTotalAirflow: 297,
      supplyPct: 32,
      extractPct: 34,
      supplyFillPct: 32,
      extractFillPct: 34,
    });
    expect(
      computeHouseAirflowCapacity(
        makeHousePayload({ total_supply_air_flow: 0, total_extract_air_flow: 2 }),
      ),
    ).toEqual({
      maxTotalAirflow: 300,
      supplyPct: 0,
      extractPct: 1,
      supplyFillPct: 0,
      extractFillPct: 3,
    });
    expect(
      computeHouseAirflowCapacity(
        makeHousePayload({
          totals_complete: false,
          total_supply_air_flow: null,
          total_extract_air_flow: null,
        }),
      ),
    ).toEqual({
      maxTotalAirflow: 300,
      supplyPct: null,
      extractPct: null,
      supplyFillPct: 0,
      extractFillPct: 0,
    });
    expect(
      computeHouseAirflowCapacity(makeHousePayload({ units: [], total_supply_air_flow: 0 })),
    ).toEqual({
      maxTotalAirflow: 0,
      supplyPct: null,
      extractPct: null,
      supplyFillPct: 0,
      extractFillPct: 0,
    });

    expect(defaultHouseCustomAirflow(makeHousePayload())).toBe(35);
    expect(
      defaultHouseCustomAirflow(
        makeHousePayload({ total_supply_air_flow: 0, total_extract_air_flow: 0 }),
      ),
    ).toBe(35);
    expect(defaultHouseCustomAirflow(makeHousePayload({ totals_complete: false }))).toBe(35);
    expect(
      defaultHouseCustomAirflow(
        makeHousePayload({ totals_complete: false, max_common_airflow: 20 }),
      ),
    ).toBe(20);
  });
});

describe("<meltem-house-control-card> component interactions", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    dismissFallbackToast();
  });

  it("renders chrome states, KPIs, thermal chips, alerts, cross-vent banner, and sequential bulk actions", async () => {
    const card = document.createElement("mv-test-house-card") as MeltemHouseControlCard;
    expect(MeltemHouseControlCard.getStubConfig().type).toBe("custom:meltem-house-control-card");
    expect(MeltemHouseControlCard.getConfigForm()).toHaveProperty("schema");
    card.setConfig({ show_header: true, room_navigation_enabled: true });
    expect(card.getCardSize()).toBe(3);
    expect(card.getGridOptions()).toMatchObject({ columns: "full" });
    document.body.appendChild(card);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-skeleton")?.getAttribute("aria-busy")).toBe("true");

    // WS error state
    card.hass = {
      callWS: vi.fn(async () => {
        throw new Error("ws fail");
      }) as unknown as HomeAssistant["callWS"],
    };
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain("ws fail");
    });

    // Empty state
    card.hass = makeHouseHass(makeHousePayload({ found: false, configured_unit_count: 0 })).hass;
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });

    // Rich live payload with thermal chips, active cross-vent, and 3 alerts
    const callService = vi.fn(async () => {});
    const richPayload = makeHousePayload({
      total_supply_air_flow: 120,
      total_extract_air_flow: 90,
      total_airflow_balance: 30,
      heat_recovery_power_w: 380,
      heat_recovery_energy_kwh: 14.2,
      heat_loss_power_w: 55,
      heat_loss_energy_kwh: 2.1,
      active_cross_ventilation: {
        active: true,
        supply_units: ["Living", "Bedroom"],
        extract_units: ["Bath"],
        supply_flow: 60,
        extract_flow: 60,
      },
      alerts: [
        {
          code: "e1",
          severity: "error",
          title: "Bath offline",
          detail: "Lost link",
          unit_key: "slave_4",
          entity_id: "binary_sensor.bath",
          navigation_path: "room-slave-4",
        },
        {
          code: "w1",
          severity: "warning",
          title: "Living frost",
          detail: "Paused",
          unit_key: "slave_2",
          entity_id: "binary_sensor.living",
          navigation_path: null,
        },
        {
          code: "w2",
          severity: "warning",
          title: "Bedroom filter",
          detail: "Replace",
          unit_key: "slave_3",
          entity_id: null,
          navigation_path: "room-slave-3",
        },
      ],
    });
    const { hass, push } = makeHouseHass(richPayload, callService);
    card.hass = hass;
    expect(card.hass).toBe(hass);
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-cross-banner")).not.toBeNull();
    });

    // Balance track is aria-hidden inside interactive button (no duplicate SR announcement)
    expect(card.shadowRoot?.querySelector(".mv-balance-track")?.getAttribute("aria-hidden")).toBe(
      "true",
    );

    // Only 2 alerts visible initially; expand toggle sets aria-expanded and shows all 3
    expect(card.shadowRoot?.querySelectorAll(".mv-alert-row").length).toBe(2);
    const alertsToggle = card.shadowRoot?.querySelector(
      ".mv-house-alerts-toggle",
    ) as HTMLButtonElement;
    expect(alertsToggle.getAttribute("aria-expanded")).toBe("false");
    alertsToggle.click();
    await card.updateComplete;
    expect(alertsToggle.getAttribute("aria-expanded")).toBe("true");
    expect(card.shadowRoot?.querySelectorAll(".mv-alert-row").length).toBe(3);

    // Alert buttons have unique aria-labels including alert title
    const alertBtns = Array.from(
      card.shadowRoot?.querySelectorAll(".mv-house-alert-action") ?? [],
    ) as HTMLButtonElement[];
    expect(alertBtns[0].getAttribute("aria-label")).toBe("Open details: Bath offline");
    expect(alertBtns[1].getAttribute("aria-label")).toBe("Open details: Living frost");

    // Click thermal, status pill, alert action, and all 3 KPI tiles
    const moreInfos: string[] = [];
    card.addEventListener("hass-more-info", (ev) => {
      moreInfos.push((ev as CustomEvent<{ entityId: string }>).detail.entityId);
    });
    const kpiBtns = Array.from(
      card.shadowRoot?.querySelectorAll(".mv-house-kpis button") ?? [],
    ) as HTMLButtonElement[];
    for (const btn of kpiBtns) btn.click();
    const headerBtns = Array.from(
      card.shadowRoot?.querySelectorAll(".mv-card-header button") ?? [],
    ) as HTMLButtonElement[];
    for (const btn of headerBtns) btn.click();
    const thermalBtns = Array.from(
      card.shadowRoot?.querySelectorAll(".mv-thermal-row button") ?? [],
    ) as HTMLButtonElement[];
    for (const btn of thermalBtns) btn.click();
    for (const btn of alertBtns) btn.click();
    expect(moreInfos).toContain("sensor.meltem_hrv_w");
    expect(moreInfos).toContain("sensor.meltem_total_supply");
    expect(moreInfos).toContain("sensor.meltem_total_extract");
    expect(moreInfos).toContain("sensor.meltem_total_delta");
    expect(moreInfos).toContain("sensor.living_outdoor_temp");
    expect(moreInfos).toContain("binary_sensor.meltem_gw_conn");
    expect(moreInfos).toContain("binary_sensor.living");

    const settle = async (): Promise<void> => {
      await Promise.resolve();
      await Promise.resolve();
      await card.updateComplete;
    };

    // Cross-ventilation Return to balanced button displays target m³/h and closes Custom panel if open
    const presetBtns = Array.from(
      card.shadowRoot?.querySelectorAll(".mv-preset-btn") ?? [],
    ) as HTMLButtonElement[];
    presetBtns.find((b) => b.textContent?.includes("Custom"))?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-custom-panel")).not.toBeNull();
    const returnBtn = card.shadowRoot?.querySelector(
      '.mv-cross-banner [data-action="return-balanced"]',
    ) as HTMLButtonElement;
    expect(returnBtn.textContent).toContain("35 m³/h");
    returnBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 35, extract_airflow: 35 },
        { device_id: "dev_gateway" },
      );
    });
    await settle();
    expect(card.shadowRoot?.querySelector(".mv-custom-panel")).toBeNull();

    // All Off requires inline confirmation; clicking All Off again toggles closed; Escape closes too
    const allOffBtn = card.shadowRoot?.querySelector(".mv-preset-off") as HTMLButtonElement;
    allOffBtn.click();
    await card.updateComplete;
    expect(allOffBtn.getAttribute("aria-expanded")).toBe("true");
    const confirmBar = card.shadowRoot?.querySelector(".mv-confirm-bar") as HTMLElement;
    expect(confirmBar.getAttribute("role")).toBe("region");
    // Pressing Escape on trigger closes confirm bar
    allOffBtn.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();

    // Re-open, Cancel closes without calling service
    allOffBtn.click();
    await card.updateComplete;
    (card.shadowRoot?.querySelector(".mv-confirm-cancel") as HTMLButtonElement | null)?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    expect(callService).toHaveBeenCalledTimes(1);

    // Re-open All Off and confirm executes set_airflow(0, 0)
    allOffBtn.click();
    await card.updateComplete;
    (
      card.shadowRoot?.querySelector(".mv-confirm-actions .is-danger") as HTMLButtonElement | null
    )?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 0, extract_airflow: 0 },
        { device_id: "dev_gateway" },
      );
    });
    await settle();

    // Direct Low preset calls select.select_option sequentially per available unit
    callService.mockClear();
    presetBtns.find((b) => b.textContent?.includes("Low"))?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(3);
    });
    expect(callService.mock.calls).toEqual([
      ["select", "select_option", { entity_id: "select.slave_2_preset_mode", option: "low" }],
      ["select", "select_option", { entity_id: "select.slave_3_preset_mode", option: "low" }],
      ["select", "select_option", { entity_id: "select.slave_4_preset_mode", option: "low" }],
    ]);
    await settle();

    // Intensive button turns on each unit switch sequentially, then turns off when all active
    callService.mockClear();
    const intensiveBtn = card.shadowRoot?.querySelector(
      ".mv-preset-intensive",
    ) as HTMLButtonElement;
    intensiveBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(3);
    });
    expect(callService.mock.calls).toEqual([
      ["switch", "turn_on", { entity_id: "switch.slave_2_intensive" }],
      ["switch", "turn_on", { entity_id: "switch.slave_3_intensive" }],
      ["switch", "turn_on", { entity_id: "switch.slave_4_intensive" }],
    ]);
    await settle();

    push(
      makeHousePayload({
        units: [
          makeHouseUnit({ key: "slave_2", name: "Living", slave: 2, intensive_active: true }),
          makeHouseUnit({ key: "slave_3", name: "Bedroom", slave: 3, intensive_active: true }),
          makeHouseUnit({ key: "slave_4", name: "Bath", slave: 4, intensive_active: true }),
        ],
      }),
    );
    await card.updateComplete;
    expect(intensiveBtn.getAttribute("aria-pressed")).toBe("true");
    callService.mockClear();
    intensiveBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(3);
    });
    expect(callService.mock.calls).toEqual([
      ["switch", "turn_off", { entity_id: "switch.slave_2_intensive" }],
      ["switch", "turn_off", { entity_id: "switch.slave_3_intensive" }],
      ["switch", "turn_off", { entity_id: "switch.slave_4_intensive" }],
    ]);
    await settle();
    push(richPayload);
    await card.updateComplete;

    // Expand Custom slider (min=1), Escape closes it, Cancel closes it, Apply sends value & closes on success
    const customBtn = card.shadowRoot?.querySelector(".mv-preset-custom") as HTMLButtonElement;
    customBtn.click();
    await card.updateComplete;
    const customSlider = card.shadowRoot?.querySelector(
      ".mv-custom-panel mv-airflow-slider",
    ) as HTMLElement & { min: number; max: number; value: number };
    expect(customSlider.min).toBe(1);
    expect(customSlider.max).toBe(97);
    customBtn.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-custom-panel")).toBeNull();

    customBtn.click();
    await card.updateComplete;
    (
      card.shadowRoot?.querySelector(
        ".mv-custom-actions .mv-btn-secondary",
      ) as HTMLButtonElement | null
    )?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-custom-panel")).toBeNull();

    customBtn.click();
    await card.updateComplete;
    const sliderOpen = card.shadowRoot?.querySelector(
      ".mv-custom-panel mv-airflow-slider",
    ) as HTMLElement;
    sliderOpen.dispatchEvent(new CustomEvent("airflow-preview", { detail: { value: 48 } }));
    sliderOpen.dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 48 } }));
    await card.updateComplete;
    // Keep panel open if service fails
    callService.mockRejectedValueOnce(new Error("Modbus busy"));
    (
      card.shadowRoot?.querySelector(".mv-custom-actions .mv-btn-tonal") as HTMLButtonElement | null
    )?.click();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain("Modbus busy");
    });
    expect(card.shadowRoot?.querySelector(".mv-custom-panel")).not.toBeNull();
    // Retry succeeds and closes panel
    callService.mockClear();
    (
      card.shadowRoot?.querySelector(".mv-custom-actions .mv-btn-tonal") as HTMLButtonElement | null
    )?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 48, extract_airflow: 48 },
        { device_id: "dev_gateway" },
      );
    });
    await settle();
    expect(card.shadowRoot?.querySelector(".mv-custom-panel")).toBeNull();

    // Non-entity gateway renders static <div> flow cells (no disabled <button>), non-clickable outdoor chip & thermal chips
    push(
      makeHousePayload({
        gateway_entities: {},
        outdoor_air_temperature: 7.4,
        outdoor_temperature_entity_id: null,
        heat_recovery_power_w: 220,
      }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".mv-house-kpis button").length).toBe(0);
    expect(card.shadowRoot?.querySelectorAll(".mv-house-kpis div.mv-flow-cell").length).toBe(3);
    expect(
      card.shadowRoot?.querySelector(".mv-house-header-end span.mv-chip")?.textContent,
    ).toContain("Outdoor 7.4");
    expect(card.shadowRoot?.querySelector(".mv-thermal-row span.mv-chip")).not.toBeNull();

    // Outdoor temperature chip opens more-info when backed by an entity and hides when null
    const outdoorMoreInfo: string[] = [];
    const onOutdoorInfo = (ev: Event) => {
      outdoorMoreInfo.push((ev as CustomEvent<{ entityId: string }>).detail.entityId);
    };
    card.addEventListener("hass-more-info", onOutdoorInfo);
    push(
      makeHousePayload({
        outdoor_air_temperature: 7.4,
        outdoor_temperature_entity_id: "sensor.living_outdoor_temp",
      }),
    );
    await card.updateComplete;
    const outdoorBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(
      ".mv-house-header-end button.mv-chip",
    );
    expect(outdoorBtn?.textContent).toContain("Outdoor 7.4");
    outdoorBtn?.click();
    expect(outdoorMoreInfo).toEqual(["sensor.living_outdoor_temp"]);
    card.removeEventListener("hass-more-info", onOutdoorInfo);

    push(
      makeHousePayload({
        outdoor_air_temperature: null,
        outdoor_temperature_entity_id: null,
      }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-house-header-end")?.textContent).not.toContain(
      "Outdoor",
    );

    // show_header=false and cross_ventilation_path navigation
    card.setConfig({ show_header: false });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
    card.setConfig({ show_header: true, cross_ventilation_path: "cross-ventilation" });
    await card.updateComplete;
    const navEvents: Event[] = [];
    const onLoc = (ev: Event) => navEvents.push(ev);
    window.addEventListener("location-changed", onLoc);
    (card.shadowRoot?.querySelector(".mv-house-cv-link") as HTMLButtonElement | null)?.click();
    (
      card.shadowRoot?.querySelector(
        '.mv-cross-banner [data-action="open-studio"]',
      ) as HTMLButtonElement | null
    )?.click();
    window.removeEventListener("location-changed", onLoc);
    expect(navEvents.length).toBeGreaterThanOrEqual(1);

    // Incomplete totals & dismissible action error + German labels
    card.setConfig({
      show_header: true,
      cross_ventilation_path: "cross-ventilation",
      language: "de",
    });
    push(
      makeHousePayload({
        language: "de",
        outdoor_air_temperature: 7.4,
        totals_complete: false,
        total_supply_air_flow: null,
        total_extract_air_flow: null,
        total_airflow_balance: null,
        unknown_units: ["Bad"],
      }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.textContent).toContain("Unvollständig");
    expect(card.shadowRoot?.querySelector(".mv-house-header-end")?.textContent).toContain(
      "Außen 7,4",
    );
    (
      card.shadowRoot?.querySelector(
        ".mv-incomplete-wrap button.mv-chip",
      ) as HTMLButtonElement | null
    )?.click();

    // Sequential preset partial failure stops immediately on unit #2 and reports updated unit #1
    callService.mockReset();
    callService.mockResolvedValueOnce(undefined);
    callService.mockRejectedValueOnce(new Error("timeout"));
    const dePresets = Array.from(
      card.shadowRoot?.querySelectorAll(".mv-preset-btn") ?? [],
    ) as HTMLButtonElement[];
    dePresets.find((b) => b.textContent?.includes("Mittel"))?.click();
    await vi.waitFor(() => {
      const errText = card.shadowRoot?.querySelector(".mv-error-box")?.textContent ?? "";
      expect(errText).toContain("Bedroom fehlgeschlagen");
      expect(errText).toContain("Bereits aktualisiert: Living");
    });
    expect(callService).toHaveBeenCalledTimes(2);
    (
      card.shadowRoot?.querySelector(".mv-error-box .mv-retry-btn") as HTMLButtonElement | null
    )?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-error-box")).toBeNull();
  });

  it("gates relative room alert navigation behind room_navigation_enabled and falls back to more-info on standalone cards", async () => {
    const card = document.createElement("mv-test-house-card") as MeltemHouseControlCard;
    // Standalone card: room_navigation_enabled not set
    card.setConfig({ show_header: true });
    const payload = makeHousePayload({
      alerts: [
        {
          code: "unit_filter",
          severity: "warning",
          title: "Bath filter",
          detail: "Replace soon",
          unit_key: "slave_4",
          entity_id: "binary_sensor.bath_filter",
          navigation_path: "room-slave-4",
        },
        {
          code: "custom_abs",
          severity: "info",
          title: "Custom view",
          detail: "Check panel",
          unit_key: null,
          entity_id: null,
          navigation_path: "/lovelace/ventilation",
        },
      ],
    });
    card.hass = makeHouseHass(payload).hass;
    document.body.appendChild(card);
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll(".mv-house-alert-action").length).toBe(2);
    });

    const moreInfos: string[] = [];
    const navEvents: Event[] = [];
    card.addEventListener("hass-more-info", (ev) => {
      moreInfos.push((ev as CustomEvent<{ entityId: string }>).detail.entityId);
    });
    const onLoc = (ev: Event) => navEvents.push(ev);
    window.addEventListener("location-changed", onLoc);

    const btns = Array.from(
      card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mv-house-alert-action") ?? [],
    );
    // Relative room-slave-4 falls back to hass-more-info
    btns[0].click();
    expect(moreInfos).toEqual(["binary_sensor.bath_filter"]);
    expect(navEvents.length).toBe(0);
    // Absolute path still navigates
    btns[1].click();
    expect(navEvents.length).toBe(1);
    window.removeEventListener("location-changed", onLoc);
  });

  it("handles partial outages, total outages, partial intensive, write badges, clamping, busy locking, and malformed config", async () => {
    const card = document.createElement("mv-test-house-card") as MeltemHouseControlCard;
    // Non-string config fields must not crash render
    card.setConfig({
      show_header: true,
      cross_ventilation_path: 123 as unknown as string,
      language: true as unknown as string,
    });

    const deferred: { resolve?: () => void } = {};
    const callService = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          deferred.resolve = resolve;
        }),
    );

    // Partial outage (2/3 online) + partial intensive (1 of 2 online) + pending write badge
    const partialPayload = makeHousePayload({
      configured_unit_count: 3,
      available_unit_count: 2,
      pending_unit_count: 1,
      max_common_airflow: 100,
      units: [
        makeHouseUnit({ key: "slave_2", name: "Living", available: true, intensive_active: true }),
        makeHouseUnit({ key: "slave_3", name: "Bedroom", available: false }),
        makeHouseUnit({ key: "slave_4", name: "Bath", available: true, intensive_active: false }),
      ],
    });
    const { hass, push } = makeHouseHass(partialPayload, callService);
    card.hass = hass;
    document.body.appendChild(card);

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-preset-intensive")).not.toBeNull();
    });

    // Pending badge shown in live status region
    expect(card.shadowRoot?.querySelector(".mv-house-status-live")?.textContent).toContain(
      "Confirming 1 unit(s)…",
    );

    // Partial intensive shows aria-pressed="mixed" & .is-partial, only targets inactive Bath
    const intensiveBtn = card.shadowRoot?.querySelector(
      ".mv-preset-intensive",
    ) as HTMLButtonElement;
    expect(intensiveBtn.getAttribute("aria-pressed")).toBe("mixed");
    expect(intensiveBtn.classList.contains("is-partial")).toBe(true);
    intensiveBtn.click();
    await card.updateComplete;
    // In-flight busy state shows exact targeted count (1) and blocks double-clicks
    expect(card.shadowRoot?.querySelector(".mv-house-status-live")?.textContent).toContain(
      "Applying to 1 unit(s)…",
    );
    expect(intensiveBtn.disabled).toBe(true);
    intensiveBtn.click();
    expect(callService).toHaveBeenCalledTimes(1);
    expect(callService).toHaveBeenCalledWith("switch", "turn_on", {
      entity_id: "switch.slave_4_intensive",
    });
    deferred.resolve?.();
    await vi.waitFor(() => {
      expect(intensiveBtn.disabled).toBe(false);
    });

    // Partial All-Off confirm bar mentions 2 of 3 online units and targets online device_ids
    callService.mockReset();
    callService.mockResolvedValue(undefined);
    (card.shadowRoot?.querySelector(".mv-preset-off") as HTMLButtonElement | null)?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")?.textContent).toContain("2 of 3");
    (
      card.shadowRoot?.querySelector(".mv-confirm-actions .is-danger") as HTMLButtonElement | null
    )?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 0, extract_airflow: 0 },
        { device_id: ["dev_slave_2", "dev_slave_4"] },
      );
    });

    // Custom slider clamps value if max_common_airflow shrinks while panel is open
    await vi.waitFor(() => {
      expect(
        (card.shadowRoot?.querySelector(".mv-preset-custom") as HTMLButtonElement | null)?.disabled,
      ).toBe(false);
    });
    callService.mockClear();
    (card.shadowRoot?.querySelector(".mv-preset-custom") as HTMLButtonElement | null)?.click();
    await card.updateComplete;
    const slider = card.shadowRoot?.querySelector(
      ".mv-custom-panel mv-airflow-slider",
    ) as HTMLElement;
    slider.dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 100 } }));
    await card.updateComplete;
    push({ ...partialPayload, max_common_airflow: 80, write_issue_unit_count: 1 });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-house-status-live")?.textContent).toContain(
      "1 write issue(s)",
    );
    const applyBtn = card.shadowRoot?.querySelector(
      ".mv-custom-actions .mv-btn-tonal",
    ) as HTMLButtonElement;
    expect(applyBtn.textContent).toContain("80 m³/h");
    applyBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 80, extract_airflow: 80 },
        { device_id: ["dev_slave_2", "dev_slave_4"] },
      );
    });

    // Intensive sequential partial failure stops on 2nd unit and reports 1st unit
    push(makeHousePayload());
    await card.updateComplete;
    callService.mockReset();
    callService.mockResolvedValueOnce(undefined);
    callService.mockRejectedValueOnce(new Error("bus err"));
    (card.shadowRoot?.querySelector(".mv-preset-intensive") as HTMLButtonElement | null)?.click();
    await vi.waitFor(() => {
      const errText = card.shadowRoot?.querySelector(".mv-error-box")?.textContent ?? "";
      expect(errText).toContain("Bedroom failed (bus err). Already updated: Living.");
    });
    expect(callService).toHaveBeenCalledTimes(2);

    // Total unit outage (available_unit_count === 0 while gateway_connected is true) disables all controls
    push(
      makeHousePayload({
        gateway_connected: true,
        available_unit_count: 0,
        units: [
          makeHouseUnit({ key: "slave_2", name: "Living", available: false }),
          makeHouseUnit({ key: "slave_3", name: "Bedroom", available: false }),
        ],
      }),
    );
    await card.updateComplete;
    for (const btn of Array.from(
      card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mv-preset-btn") ?? [],
    )) {
      expect(btn.disabled).toBe(true);
    }

    // Single configured unit hides .mv-house-cv-link even when cross_ventilation_path is set
    card.setConfig({ show_header: true, cross_ventilation_path: "cross-ventilation" });
    push(
      makeHousePayload({
        configured_unit_count: 1,
        available_unit_count: 1,
        units: [makeHouseUnit({ key: "slave_2", name: "Living" })],
      }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-house-cv-link")).toBeNull();
  });

  it("supports callWS-only fallback watching, post-load WS error banner, and clean disconnect", async () => {
    const card = document.createElement("mv-test-house-card") as MeltemHouseControlCard;
    card.setConfig({ show_header: true });
    let wsCalls = 0;
    let shouldFail = false;
    const payload = makeHousePayload({
      alerts: [
        {
          code: "w1",
          severity: "warning",
          title: "Filter due",
          detail: "Replace",
          unit_key: "slave_2",
          entity_id: "binary_sensor.living_filter",
          navigation_path: null,
        },
      ],
    });
    const callWS = vi.fn(async () => {
      wsCalls += 1;
      if (shouldFail) throw new Error("refresh lost");
      return payload;
    });
    const callService = vi.fn(async () => {});
    const makeFallbackHass = (presetState: string, updated: string): HomeAssistant => ({
      language: "en",
      states: {
        "select.slave_2_preset_mode": { state: presetState, last_updated: updated },
        "switch.slave_2_intensive": { state: "off", last_updated: "t1" },
        "binary_sensor.living_filter": { state: "on", last_updated: "t1" },
      },
      callWS: callWS as unknown as HomeAssistant["callWS"],
      callService: callService as unknown as HomeAssistant["callService"],
    });

    card.hass = makeFallbackHass("medium", "t1");
    document.body.appendChild(card);
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-house-kpis")).not.toBeNull();
    });
    const initialCalls = wsCalls;

    // Updating a watched unit preset_mode entity triggers fallback refresh
    card.hass = makeFallbackHass("low", "t2");
    await vi.waitFor(() => {
      expect(wsCalls).toBeGreaterThan(initialCalls);
    });

    // Post-action fallback refresh + post-load WS error banner (data remains visible!)
    shouldFail = true;
    const presetBtns = Array.from(
      card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mv-preset-btn") ?? [],
    );
    presetBtns.find((b) => b.textContent?.includes("Low"))?.click();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "refresh lost",
      );
    });
    expect(card.shadowRoot?.querySelector(".mv-house-kpis")).not.toBeNull();

    // Disconnecting resets state cleanly
    card.remove();
    expect(card.isConnected).toBe(false);
  });

  it("disables cross-vent return when gateway is offline", async () => {
    const card = document.createElement("mv-test-house-card") as MeltemHouseControlCard;
    card.setConfig({});
    const { hass } = makeHouseHass(
      makeHousePayload({
        gateway_connected: false,
        active_cross_ventilation: {
          active: true,
          supply_units: ["Living"],
          extract_units: ["Bath"],
          supply_flow: 40,
          extract_flow: 40,
        },
      }),
    );
    card.hass = hass;
    document.body.appendChild(card);

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-cross-banner")).not.toBeNull();
    });
    const returnBtn = card.shadowRoot?.querySelector(
      '.mv-cross-banner [data-action="return-balanced"]',
    ) as HTMLButtonElement;
    expect(returnBtn.disabled).toBe(true);
    const sensorReturnBtn = card.shadowRoot?.querySelector(
      '.mv-cross-banner [data-action="return-sensor"]',
    ) as HTMLButtonElement;
    expect(sensorReturnBtn.disabled).toBe(true);
    card.remove();
  });

  it("supports whole-house Auto / Sensor control and smart cross-ventilation sensor return across pure and mixed setups", async () => {
    // Pure logic helpers: plain-only, mixed, partial, already-active, offline, and sensor return planning.
    const plainOnly = makeHousePayload({
      configured_unit_count: 2,
      available_unit_count: 2,
      units: [
        makeHouseUnit({
          key: "slave_2",
          name: "Hall",
          profile: "ii_plain",
          operation_mode_entity_id: null,
          default_sensor_mode: null,
        }),
        makeHouseUnit({
          key: "slave_3",
          name: "Bath",
          profile: "s_plain",
          operation_mode_entity_id: null,
          default_sensor_mode: null,
        }),
      ],
    });
    expect(hasSensorCapableUnits(plainOnly)).toBe(false);
    expect(computeHouseSensorState(plainOnly)).toEqual({
      state: "none",
      activeCount: 0,
      onlineCapableCount: 0,
      configuredCapableCount: 0,
      allOnlineActive: false,
      allUnitsCapable: false,
    });
    expect(collectSensorModeTargets(plainOnly)).toEqual([]);

    const mixedHouse = makeHousePayload({
      configured_unit_count: 3,
      available_unit_count: 3,
      units: [
        makeHouseUnit({
          key: "slave_2",
          name: "Living",
          profile: "ii_fc",
          operation_mode: "manual",
          default_sensor_mode: "automatic",
        }),
        makeHouseUnit({
          key: "slave_3",
          name: "Bedroom",
          profile: "ii_f",
          operation_mode: "humidity_control",
          default_sensor_mode: "humidity_control",
        }),
        makeHouseUnit({
          key: "slave_4",
          name: "Bath",
          profile: "s_plain",
          max_airflow: 97,
          operation_mode: "unbalanced",
          supply_air_flow: 0,
          extract_air_flow: 60,
          operation_mode_entity_id: null,
          default_sensor_mode: null,
        }),
      ],
    });
    expect(hasSensorCapableUnits(mixedHouse)).toBe(true);
    expect(computeHouseSensorState(mixedHouse)).toEqual({
      state: "partial",
      activeCount: 1,
      onlineCapableCount: 2,
      configuredCapableCount: 2,
      allOnlineActive: false,
      allUnitsCapable: false,
    });
    // Skips Bedroom (already in humidity_control) and Bath (plain).
    expect(collectSensorModeTargets(mixedHouse)).toEqual([
      { entityId: "select.slave_2_operation_mode", unitName: "Living", option: "automatic" },
    ]);
    // Plan sensor return also restores unbalanced plain Bath to balanced 35 m³/h.
    expect(planSensorReturn(mixedHouse.units, 35)).toEqual({
      sensorTargets: [
        { entityId: "select.slave_2_operation_mode", unitName: "Living", option: "automatic" },
      ],
      plainBalancedTargets: [{ deviceId: "dev_slave_4", unitName: "Bath", airflow: 35 }],
    });
    // Already-balanced plain unit, offline units, and missing device_id are skipped safely.
    expect(
      planSensorReturn(
        [
          makeHouseUnit({
            key: "slave_2",
            name: "Living",
            available: false,
            operation_mode: "manual",
          }),
          makeHouseUnit({
            key: "slave_3",
            name: "Hall",
            operation_mode_entity_id: null,
            default_sensor_mode: null,
            supply_air_flow: 30,
            extract_air_flow: 30,
          }),
          makeHouseUnit({
            key: "slave_4",
            name: "Storage",
            device_id: null,
            operation_mode_entity_id: null,
            default_sensor_mode: null,
            supply_air_flow: null,
            extract_air_flow: null,
          }),
          makeHouseUnit({
            key: "slave_5",
            name: "WC",
            max_airflow: 0,
            operation_mode_entity_id: null,
            default_sensor_mode: null,
            supply_air_flow: null,
            extract_air_flow: null,
          }),
        ],
        0,
      ),
    ).toEqual({
      sensorTargets: [],
      plainBalancedTargets: [{ deviceId: "dev_slave_5", unitName: "WC", airflow: 1 }],
    });

    // Quick preset is never highlighted when units are in sensor control mode.
    expect(
      computeActiveHousePreset(
        makeHousePayload({
          configured_unit_count: 2,
          available_unit_count: 2,
          units: [
            makeHouseUnit({
              key: "slave_2",
              name: "Living",
              operation_mode: "automatic",
              preset_mode: "medium",
            }),
            makeHouseUnit({
              key: "slave_3",
              name: "Bedroom",
              operation_mode: "humidity_control",
              preset_mode: "medium",
            }),
          ],
        }),
      ),
    ).toBeNull();

    // DOM: plain-only house hides Auto button and banner Sensor auto button.
    const callService = vi.fn(async () => {});
    const card = document.createElement("mv-test-house-card") as MeltemHouseControlCard;
    card.setConfig({ show_header: true, cross_ventilation_path: "cross-ventilation" });
    const { hass, push } = makeHouseHass(
      {
        ...plainOnly,
        active_cross_ventilation: {
          active: true,
          supply_units: ["Hall"],
          extract_units: ["Bath"],
          supply_flow: 40,
          extract_flow: 40,
        },
      },
      callService,
    );
    card.hass = hass;
    document.body.appendChild(card);
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-cross-banner")).not.toBeNull();
    });
    expect(card.shadowRoot?.querySelector(".mv-preset-sensor")).toBeNull();
    expect(card.shadowRoot?.querySelector('[data-action="return-sensor"]')).toBeNull();
    expect(
      card.shadowRoot
        ?.querySelector('[data-action="return-balanced"]')
        ?.classList.contains("mv-btn-tonal"),
    ).toBe(true);

    // Mixed house: Auto button shows partial state, clicking sends only to non-target Living,
    // and cross-vent banner promotes Balanced (tonal) + offers Sensor auto (secondary).
    push({
      ...mixedHouse,
      active_cross_ventilation: {
        active: true,
        supply_units: ["Living"],
        extract_units: ["Bath"],
        supply_flow: 60,
        extract_flow: 60,
      },
    });
    await card.updateComplete;
    const autoBtn = card.shadowRoot?.querySelector(".mv-preset-sensor") as HTMLButtonElement;
    expect(autoBtn).not.toBeNull();
    expect(autoBtn.getAttribute("aria-pressed")).toBe("mixed");
    expect(autoBtn.classList.contains("is-partial")).toBe(true);
    autoBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(1);
    });
    expect(callService).toHaveBeenCalledWith("select", "select_option", {
      entity_id: "select.slave_2_operation_mode",
      option: "automatic",
    });

    // Clicking banner Sensor auto on mixed house switches Living -> automatic AND restores Bath -> 35/35!
    await vi.waitFor(() => {
      expect(autoBtn.disabled).toBe(false);
    });
    callService.mockClear();
    const bannerSensorBtn = card.shadowRoot?.querySelector(
      '.mv-cross-banner [data-action="return-sensor"]',
    ) as HTMLButtonElement;
    expect(bannerSensorBtn.classList.contains("mv-btn-secondary")).toBe(true);
    bannerSensorBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(2);
    });
    expect(callService.mock.calls).toEqual([
      [
        "select",
        "select_option",
        { entity_id: "select.slave_2_operation_mode", option: "automatic" },
      ],
      [
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 35, extract_airflow: 35 },
        { device_id: "dev_slave_4" },
      ],
    ]);

    // When all sensor units are already in Auto while plain Bath is unbalanced, banner Sensor auto restores Bath.
    await vi.waitFor(() => {
      expect(bannerSensorBtn.disabled).toBe(false);
    });
    push({
      ...mixedHouse,
      active_cross_ventilation: {
        active: true,
        supply_units: ["Living"],
        extract_units: ["Bath"],
        supply_flow: 60,
        extract_flow: 60,
      },
      units: [
        makeHouseUnit({
          key: "slave_2",
          name: "Living",
          operation_mode: "automatic",
          default_sensor_mode: "automatic",
        }),
        makeHouseUnit({
          key: "slave_3",
          name: "Bedroom",
          profile: "ii_f",
          operation_mode: "humidity_control",
          default_sensor_mode: "humidity_control",
        }),
        makeHouseUnit({
          key: "slave_4",
          name: "Bath",
          profile: "s_plain",
          supply_air_flow: 0,
          extract_air_flow: 60,
          operation_mode_entity_id: null,
          default_sensor_mode: null,
        }),
      ],
    });
    await card.updateComplete;
    // Both sensor-capable units are in sensor mode -> Auto button shows active & clicking it sends 0 writes!
    expect(autoBtn.getAttribute("aria-pressed")).toBe("true");
    expect(autoBtn.classList.contains("is-active")).toBe(true);
    callService.mockClear();
    autoBtn.click();
    await card.updateComplete;
    expect(callService).not.toHaveBeenCalled();

    // Banner Sensor auto still restores unbalanced plain Bath cleanly.
    bannerSensorBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(1);
    });
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 35, extract_airflow: 35 },
      { device_id: "dev_slave_4" },
    );

    // Pure sensor house promotes Sensor auto (mv-btn-tonal) in cross-vent banner and switches -FC + -F sequentially.
    await vi.waitFor(() => {
      expect(bannerSensorBtn.disabled).toBe(false);
    });
    push(
      makeHousePayload({
        configured_unit_count: 2,
        available_unit_count: 2,
        active_cross_ventilation: {
          active: true,
          supply_units: ["Living"],
          extract_units: ["Bedroom"],
          supply_flow: 40,
          extract_flow: 40,
        },
        units: [
          makeHouseUnit({
            key: "slave_2",
            name: "Living",
            profile: "ii_fc",
            operation_mode: "unbalanced",
            default_sensor_mode: "automatic",
          }),
          makeHouseUnit({
            key: "slave_3",
            name: "Bedroom",
            profile: "ii_f",
            operation_mode: "unbalanced",
            default_sensor_mode: "humidity_control",
          }),
        ],
      }),
    );
    await card.updateComplete;
    const promotedSensorBtn = card.shadowRoot?.querySelector(
      '.mv-cross-banner [data-action="return-sensor"]',
    ) as HTMLButtonElement;
    expect(promotedSensorBtn.classList.contains("mv-btn-tonal")).toBe(true);
    callService.mockClear();
    promotedSensorBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(2);
    });
    expect(callService.mock.calls).toEqual([
      [
        "select",
        "select_option",
        { entity_id: "select.slave_2_operation_mode", option: "automatic" },
      ],
      [
        "select",
        "select_option",
        { entity_id: "select.slave_3_operation_mode", option: "humidity_control" },
      ],
    ]);

    // Sequential failure mid-batch on Auto button reports already-updated unit.
    await vi.waitFor(() => {
      expect(autoBtn.disabled).toBe(false);
    });
    callService.mockReset();
    callService.mockResolvedValueOnce(undefined);
    callService.mockRejectedValueOnce(new Error("bus timeout"));
    autoBtn.click();
    await vi.waitFor(() => {
      const errText = card.shadowRoot?.querySelector(".mv-error-box")?.textContent ?? "";
      expect(errText).toContain("Bedroom failed (bus timeout). Already updated: Living.");
    });

    // Sequential failure on plain unit during banner Sensor auto also reports already-updated sensor unit.
    push({
      ...mixedHouse,
      active_cross_ventilation: {
        active: true,
        supply_units: ["Living"],
        extract_units: ["Bath"],
        supply_flow: 60,
        extract_flow: 60,
      },
    });
    await card.updateComplete;
    callService.mockReset();
    callService.mockResolvedValueOnce(undefined);
    callService.mockRejectedValueOnce(new Error("bath timeout"));
    (
      card.shadowRoot?.querySelector(
        '.mv-cross-banner [data-action="return-sensor"]',
      ) as HTMLButtonElement | null
    )?.click();
    await vi.waitFor(() => {
      const errText = card.shadowRoot?.querySelector(".mv-error-box")?.textContent ?? "";
      expect(errText).toContain("Bath failed (bath timeout). Already updated: Living.");
    });
    card.remove();
  });

  it("summarizes filters due soon and exposes capacity utilization tooltips cleanly", async () => {
    const enHouse = HOUSE_CARD_I18N.en;
    const deHouse = HOUSE_CARD_I18N.de;

    // Pure helper: none when all filters > 30 d or already overdue (covered by alert).
    expect(computeHouseFilterSoon(makeHousePayload(), enHouse, "en")).toBeNull();
    expect(
      computeHouseFilterSoon(
        makeHousePayload({
          units: [
            makeHouseUnit({
              key: "slave_2",
              name: "Bath",
              filter_change_due: true,
              days_until_filter_change: 0,
            }),
          ],
        }),
        enHouse,
        "en",
      ),
    ).toBeNull();

    // Single unit due soon links to its room view; multi-unit links to maintenance (sorted by urgency).
    const singleSoon = computeHouseFilterSoon(
      makeHousePayload({
        units: [
          makeHouseUnit({ key: "slave_2", name: "Living", days_until_filter_change: 95 }),
          makeHouseUnit({ key: "slave_4", name: "Bath", days_until_filter_change: 22 }),
        ],
      }),
      enHouse,
      "en",
    );
    expect(singleSoon).toMatchObject({
      count: 1,
      minDays: 22,
      label: "Filter: 22 d",
      navigationPath: "room-slave_4",
    });
    expect(singleSoon?.tooltip).toContain("Bath (22 d)");

    const multiSoonDe = computeHouseFilterSoon(
      makeHousePayload({
        units: [
          makeHouseUnit({ key: "slave_2", name: "Wohnzimmer", days_until_filter_change: 28 }),
          makeHouseUnit({ key: "slave_4", name: "Bad", days_until_filter_change: 14 }),
        ],
      }),
      deHouse,
      "de",
    );
    expect(multiSoonDe).toMatchObject({
      count: 2,
      minDays: 14,
      label: "2 Filter bald fällig",
      navigationPath: "maintenance",
    });
    expect(multiSoonDe?.tooltip).toContain("Bad (14\u00a0T.), Wohnzimmer (28\u00a0T.)");

    // Standalone dashboard renders filter-soon chip as static span (no dead relative navigation)
    // and exposes capacity tooltip + sr-only description on supply/extract cells.
    const card = document.createElement("mv-test-house-card") as MeltemHouseControlCard;
    card.setConfig({ show_header: true });
    const { hass, push } = makeHouseHass(
      makeHousePayload({
        total_supply_air_flow: 95,
        total_extract_air_flow: 100,
        total_airflow_balance: -5,
        units: [
          makeHouseUnit({ key: "slave_2", name: "Living", max_airflow: 100 }),
          makeHouseUnit({ key: "slave_3", name: "Bedroom", max_airflow: 100 }),
          makeHouseUnit({
            key: "slave_4",
            name: "Bath",
            max_airflow: 97,
            days_until_filter_change: 22,
          }),
        ],
      }),
    );
    card.hass = hass;
    document.body.appendChild(card);

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-house-kpis")).not.toBeNull();
    });
    const flowCells = Array.from(
      card.shadowRoot?.querySelectorAll<HTMLElement>(".mv-flow-cell") ?? [],
    );
    expect(flowCells[0].getAttribute("title")).toBe("32% of 297 m³/h total installed capacity");
    expect(flowCells[1].getAttribute("title")).toBe("34% of 297 m³/h total installed capacity");
    expect(flowCells[0].querySelector(".mv-sr-only")?.textContent).toBe(
      "32% of 297 m³/h total installed capacity",
    );

    const staticFilterChip = card.shadowRoot?.querySelector(
      ".mv-house-header-end span.mv-chip.is-warn",
    );
    expect(staticFilterChip?.textContent).toContain("Filter: 22 d");
    expect(staticFilterChip?.getAttribute("title")).toContain("Bath (22 d)");

    // Enabling room_navigation_enabled turns the filter-soon chip into a working navigation button.
    card.setConfig({ show_header: true, room_navigation_enabled: true });
    await card.updateComplete;
    const navEvents: string[] = [];
    const onLoc = () => {
      navEvents.push(window.location.pathname);
    };
    window.addEventListener("location-changed", onLoc);
    const navFilterBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(
      ".mv-house-header-end button.mv-chip.is-warn",
    );
    expect(navFilterBtn?.textContent).toContain("Filter: 22 d");
    navFilterBtn?.click();
    expect(navEvents.length).toBe(1);
    expect(navEvents[0]).toContain("room-slave_4");

    // Multi-unit due soon navigates to maintenance.
    push(
      makeHousePayload({
        units: [
          makeHouseUnit({ key: "slave_2", name: "Living", days_until_filter_change: 18 }),
          makeHouseUnit({ key: "slave_4", name: "Bath", days_until_filter_change: 22 }),
        ],
      }),
    );
    await card.updateComplete;
    const multiBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(
      ".mv-house-header-end button.mv-chip.is-warn",
    );
    expect(multiBtn?.textContent).toContain("2 filters soon");
    multiBtn?.click();
    expect(navEvents[1]).toContain("maintenance");
    window.removeEventListener("location-changed", onLoc);
    card.remove();
  });

  it("preserves explicit co2_control/humidity_control on -FC units, supports ii_fc_voc, toasts when already active, and localizes errors", async () => {
    // M5: Units already in co2_control or humidity_control are skipped by both collectSensorModeTargets & planSensorReturn.
    const explicitModesHouse = makeHousePayload({
      configured_unit_count: 4,
      available_unit_count: 4,
      units: [
        makeHouseUnit({
          key: "slave_2",
          name: "Living",
          profile: "ii_fc",
          operation_mode: "co2_control",
          default_sensor_mode: "automatic",
        }),
        makeHouseUnit({
          key: "slave_3",
          name: "Bedroom",
          profile: "ii_fc",
          operation_mode: "humidity_control",
          default_sensor_mode: "automatic",
        }),
        makeHouseUnit({
          key: "slave_4",
          name: "Office",
          profile: "ii_fc_voc",
          profile_label: "M-WRG-II (O/VOC-AUL)",
          operation_mode: "manual",
          default_sensor_mode: "humidity_control",
        }),
        makeHouseUnit({
          key: "slave_5",
          name: "Kitchen",
          profile: "ii_fc_voc",
          profile_label: "M-WRG-II (O/VOC-AUL)",
          operation_mode: "humidity_control",
          default_sensor_mode: "humidity_control",
        }),
      ],
    });
    expect(collectSensorModeTargets(explicitModesHouse)).toEqual([
      {
        entityId: "select.slave_4_operation_mode",
        unitName: "Office",
        option: "humidity_control",
      },
    ]);
    expect(planSensorReturn(explicitModesHouse.units, 35)).toEqual({
      sensorTargets: [
        {
          entityId: "select.slave_4_operation_mode",
          unitName: "Office",
          option: "humidity_control",
        },
      ],
      plainBalancedTargets: [],
    });

    // When all sensor-capable units are already in any sensor mode, clicking Auto shows info toast & sends 0 commands.
    const allSensorActive = makeHousePayload({
      language: "de",
      configured_unit_count: 2,
      available_unit_count: 2,
      units: [
        makeHouseUnit({
          key: "slave_2",
          name: "Wohnzimmer",
          profile: "ii_fc",
          operation_mode: "co2_control",
          default_sensor_mode: "automatic",
        }),
        makeHouseUnit({
          key: "slave_3",
          name: "Büro",
          profile: "ii_fc_voc",
          operation_mode: "humidity_control",
          default_sensor_mode: "humidity_control",
        }),
      ],
    });
    const toasts: string[] = [];
    const onToast = (ev: Event) => {
      toasts.push((ev as CustomEvent<{ message: string }>).detail.message);
    };
    window.addEventListener("hass-notification", onToast);

    const callService = vi.fn(async () => {
      throw {};
    });
    const card = document.createElement("mv-test-house-card") as MeltemHouseControlCard;
    card.setConfig({ show_header: true, language: "de" });
    const { hass } = makeHouseHass(allSensorActive, callService);
    card.hass = hass;
    document.body.appendChild(card);

    try {
      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".mv-preset-sensor")).not.toBeNull();
      });
      // First trigger a German fallback error via Low preset to populate _actionError.
      card.shadowRoot
        ?.querySelector<HTMLButtonElement>(".mv-house-presets-seg .mv-preset-btn")
        ?.click();
      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".mv-error-box")).not.toBeNull();
      });
      expect(card.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Unbekannter Fehler",
      );

      // Clicking Auto when already active sends 0 additional service calls, clears _actionError, and shows DE info toast.
      callService.mockClear();
      card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-preset-sensor")?.click();
      await card.updateComplete;
      expect(callService).not.toHaveBeenCalled();
      expect(card.shadowRoot?.querySelector(".mv-error-box")).toBeNull();
      expect(toasts).toContain("Sensorregelung ist bereits aktiv");
    } finally {
      window.removeEventListener("hass-notification", onToast);
      card.remove();
    }
  });

  it("M15: keeps alert and error live regions persistently mounted with .is-empty and restores focus when dismissing _actionError", async () => {
    const payload = makeHousePayload({ alerts: [] });
    const callService = vi.fn(async () => {
      throw new Error("Bus write rejected");
    });

    const card = document.createElement("mv-test-house-card") as MeltemHouseControlCard;
    card.setConfig({ show_header: true });
    card.hass = {
      language: "en",
      callWS: vi.fn(async () => payload) as unknown as HomeAssistant["callWS"],
      callService: callService as unknown as HomeAssistant["callService"],
    };
    document.body.appendChild(card);

    try {
      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".mv-house-kpis")).not.toBeNull();
      });
      await card.updateComplete;

      // Persistent empty live regions mounted before any alert/error appears.
      const alertStack = card.shadowRoot?.querySelector('.mv-alert-stack[role="status"]');
      expect(alertStack).not.toBeNull();
      expect(alertStack?.classList.contains("is-empty")).toBe(true);

      const errorLive = card.shadowRoot?.querySelector('.mv-house-error-live[role="alert"]');
      expect(errorLive).not.toBeNull();
      expect(errorLive?.classList.contains("is-empty")).toBe(true);
      expect(card.shadowRoot?.querySelector(".mv-error-box")).toBeNull();

      // Trigger action error -> error live region activates; closing restores focus to an enabled card button.
      card.shadowRoot
        ?.querySelector<HTMLButtonElement>(".mv-house-presets-seg .mv-seg-btn")
        ?.click();
      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".mv-error-box")).not.toBeNull();
      });
      expect(errorLive?.classList.contains("is-empty")).toBe(false);

      const closeBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(
        ".mv-error-box .mv-retry-btn",
      );
      closeBtn?.focus();
      closeBtn?.click();
      await card.updateComplete;

      expect(card.shadowRoot?.querySelector(".mv-error-box")).toBeNull();
      expect(errorLive?.classList.contains("is-empty")).toBe(true);
      await vi.waitFor(() => {
        const activeEl = card.shadowRoot?.activeElement as HTMLButtonElement | null;
        expect(activeEl).not.toBeNull();
        expect(activeEl?.disabled).toBe(false);
      });
    } finally {
      card.remove();
    }
  });
});
