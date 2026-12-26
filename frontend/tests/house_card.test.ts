import { describe, expect, it, vi } from "vitest";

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
  resolveHouseAirflowCap,
  resolveHouseAirflowTarget,
  sortHouseAlerts,
} from "../src/cards/house/house-logic.ts";
import { isSensorControlledOperationMode, planSensorReturn } from "../src/cards/shared.ts";
import { COMMON_UI_I18N } from "../src/generated/i18n/common.ts";
import { HOUSE_CARD_I18N } from "../src/generated/i18n/house.ts";
import { defineElementOnce } from "../src/registry.ts";
import type { AlertItemPayload, HomeAssistant } from "../src/types.ts";
import { makeHousePayload, makeHouseUnit } from "./helpers/fixtures.ts";
import {
  captureEvents,
  makeMockHass,
  makeSubHass,
  mockCallWS,
  mountCard,
  settle,
} from "./helpers/hass.ts";

defineElementOnce("mv-test-house-card", MeltemHouseControlCard);

describe("house-logic pure helpers", () => {
  const enHouse = HOUSE_CARD_I18N.en;
  const enCommon = COMMON_UI_I18N.en;

  it("handles presets, offline filtering, intensive states, and airflow targets cleanly", () => {
    expect(HOUSE_QUICK_PRESETS.map((p) => p.option)).toEqual(["low", "medium", "high"]);
    expect(housePresetLabel("off", enHouse, enCommon)).toBe("All off");
    expect(housePresetLabel("low", enHouse, enCommon)).toBe("Low");
    expect(housePresetLabel("medium", enHouse, enCommon)).toBe("Medium");
    expect(housePresetLabel("high", enHouse, enCommon)).toBe("High");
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

    expect(computeHouseStatusPill(makeHousePayload(), enHouse, enCommon)).toMatchObject({
      label: "3/3 online",
      tone: "ok",
    });
    expect(
      computeHouseStatusPill(makeHousePayload({ available_unit_count: 2 }), enHouse, enCommon).tone,
    ).toBe("warn");
    expect(
      computeHouseStatusPill(makeHousePayload({ gateway_connected: false }), enHouse, enCommon)
        .tone,
    ).toBe("error");

    expect(computeHouseWriteStatus(makeHousePayload(), enHouse)).toBeNull();
    expect(
      computeHouseWriteStatus(makeHousePayload({ pending_unit_count: 1 }), enHouse),
    ).toMatchObject({ kind: "pending", tone: "info", label: "Confirming 1 unit…" });
    expect(
      computeHouseWriteStatus(makeHousePayload({ pending_unit_count: 2 }), enHouse),
    ).toMatchObject({ kind: "pending", tone: "info", label: "Confirming 2 units…" });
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
      label: "1 write issue",
      tooltip: "Living: Read back 20 m³/h",
    });
    expect(
      computeHouseWriteStatus(makeHousePayload({ write_issue_unit_count: 2, units: [] }), enHouse),
    ).toMatchObject({
      kind: "issue",
      tone: "warn",
      label: "2 write issues",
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
      directionLabel: "Positive",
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
    ).toMatchObject({ direction: "negative", deltaValue: "−30", directionLabel: "Negative" });
    expect(
      computeBalanceGauge(
        makeHousePayload({ totals_complete: false, total_airflow_balance: null }),
        enHouse,
        enCommon,
      ),
    ).toMatchObject({ known: false, deltaValue: "Incomplete", directionLabel: "Incomplete" });

    // Capacity utilization across mixed unit max_airflows, stopped fans, tiny non-zero flows, and incomplete states
    expect(
      computeHouseAirflowCapacity(
        makeHousePayload({
          total_supply_air_flow: 95,
          total_extract_air_flow: 100,
          units: [
            makeHouseUnit({ key: "slave_2", name: "Living", max_airflow: 100 }),
            makeHouseUnit({ key: "slave_3", name: "Bedroom", max_airflow: 100 }),
            makeHouseUnit({ key: "slave_4", name: "Bath", max_airflow: 97 }),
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

  it("plans whole-house sensor control, cross-vent sensor return, and explicit mode preservation", () => {
    const plainOnly = makeHousePayload({
      configured_unit_count: 2,
      available_unit_count: 2,
      units: [
        makeHouseUnit({
          key: "slave_2",
          name: "Hall",
          operation_mode_entity_id: null,
          default_sensor_mode: null,
        }),
        makeHouseUnit({
          key: "slave_3",
          name: "Bath",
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
          operation_mode: "manual",
          default_sensor_mode: "automatic",
        }),
        makeHouseUnit({
          key: "slave_3",
          name: "Bedroom",
          operation_mode: "humidity_control",
          default_sensor_mode: "humidity_control",
        }),
        makeHouseUnit({
          key: "slave_4",
          name: "Bath",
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
    expect(collectSensorModeTargets(mixedHouse)).toEqual([
      { entityId: "select.slave_2_operation_mode", unitName: "Living", option: "automatic" },
    ]);
    expect(planSensorReturn(mixedHouse.units, 35)).toEqual({
      sensorTargets: [
        { entityId: "select.slave_2_operation_mode", unitName: "Living", option: "automatic" },
      ],
      plainBalancedTargets: [{ deviceId: "dev_slave_4", unitName: "Bath", airflow: 35 }],
    });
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

    // Units already in co2_control or humidity_control are skipped by both helpers.
    const explicitModesHouse = makeHousePayload({
      configured_unit_count: 4,
      available_unit_count: 4,
      units: [
        makeHouseUnit({
          key: "slave_2",
          name: "Living",
          operation_mode: "co2_control",
          default_sensor_mode: "automatic",
        }),
        makeHouseUnit({
          key: "slave_3",
          name: "Bedroom",
          operation_mode: "humidity_control",
          default_sensor_mode: "automatic",
        }),
        makeHouseUnit({
          key: "slave_4",
          name: "Office",
          operation_mode: "manual",
          default_sensor_mode: "humidity_control",
        }),
        makeHouseUnit({
          key: "slave_5",
          name: "Kitchen",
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
  });

  it("summarizes house filters due soon in EN and DE", () => {
    const deHouse = HOUSE_CARD_I18N.de;
    const deCommon = COMMON_UI_I18N.de;

    expect(computeHouseFilterSoon(makeHousePayload(), enHouse, enCommon, "en")).toBeNull();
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
        enCommon,
        "en",
      ),
    ).toBeNull();

    const singleSoon = computeHouseFilterSoon(
      makeHousePayload({
        units: [
          makeHouseUnit({ key: "slave_2", name: "Living", days_until_filter_change: 95 }),
          makeHouseUnit({ key: "slave_4", name: "Bath", days_until_filter_change: 22 }),
        ],
      }),
      enHouse,
      enCommon,
      "en",
    );
    expect(singleSoon).toMatchObject({
      count: 1,
      minDays: 22,
      label: "Filter: 22 d",
      navigationPath: "room-slave_4",
    });
    expect(singleSoon?.tooltip).toContain("Bath (22\u00a0d)");

    const multiSoonDe = computeHouseFilterSoon(
      makeHousePayload({
        units: [
          makeHouseUnit({ key: "slave_2", name: "Wohnzimmer", days_until_filter_change: 28 }),
          makeHouseUnit({ key: "slave_4", name: "Bad", days_until_filter_change: 14 }),
        ],
      }),
      deHouse,
      deCommon,
      "de",
    );
    expect(multiSoonDe).toMatchObject({
      count: 2,
      minDays: 14,
      label: "2 Filter bald fällig",
      navigationPath: "maintenance",
    });
    expect(multiSoonDe?.tooltip).toContain("Bad (14\u00a0T.), Wohnzimmer (28\u00a0T.)");
  });

  it("hardens partial outages, offline gateways, stale presets, write failures, and non-finite inputs", () => {
    const deHouse = HOUSE_CARD_I18N.de;
    const deCommon = COMMON_UI_I18N.de;

    // Sub-unit positive caps and non-finite caps fall back to 100 (never return 0)
    expect(resolveHouseAirflowCap(makeHousePayload({ max_common_airflow: 0.4 }))).toBe(100);
    expect(resolveHouseAirflowCap(makeHousePayload({ max_common_airflow: Number.NaN }))).toBe(100);
    expect(
      resolveHouseAirflowCap(makeHousePayload({ max_common_airflow: Number.POSITIVE_INFINITY })),
    ).toBe(100);
    expect(resolveHouseAirflowCap(makeHousePayload({ max_common_airflow: 96.6 }))).toBe(97);

    // Offline gateway yields empty target collections across all bulk selectors
    const offlineGw = makeHousePayload({ gateway_connected: false });
    expect(collectSensorModeTargets(offlineGw)).toEqual([]);
    expect(collectPresetModeTargets(offlineGw)).toEqual([]);
    expect(collectIntensiveTargets(offlineGw, true)).toEqual([]);
    expect(computeActiveHousePreset(offlineGw)).toBeNull();

    // Whitespace-only IDs are ignored and non-empty IDs are trimmed
    const whitespaceIds = makeHousePayload({
      gateway_device_id: "   ",
      units: [
        makeHouseUnit({
          key: "slave_2",
          name: "Living",
          device_id: " dev_living ",
          preset_mode_entity_id: " select.living_preset ",
          intensive_entity_id: "   ",
        }),
        makeHouseUnit({
          key: "slave_3",
          name: "Bath",
          device_id: "   ",
          preset_mode_entity_id: "   ",
          intensive_entity_id: null,
        }),
      ],
      configured_unit_count: 2,
      available_unit_count: 2,
    });
    expect(hasIntensiveCapableUnits(whitespaceIds)).toBe(false);
    expect(collectIntensiveTargets(whitespaceIds, true)).toEqual([]);
    expect(collectPresetModeTargets(whitespaceIds)).toEqual([
      { entityId: "select.living_preset", unitName: "Living" },
    ]);
    expect(resolveHouseAirflowTarget(whitespaceIds)).toEqual({
      target: { device_id: ["dev_living"] },
      targetCount: 1,
    });

    // Deactivating intensive skips already-inactive units while keeping active and unknown (null) units
    const mixedIntensive = makeHousePayload({
      units: [
        makeHouseUnit({ key: "slave_2", name: "Living", intensive_active: true }),
        makeHouseUnit({ key: "slave_3", name: "Bedroom", intensive_active: false }),
        makeHouseUnit({ key: "slave_4", name: "Bath", intensive_active: null }),
      ],
    });
    expect(collectIntensiveTargets(mixedIntensive, false).map((t) => t.entityId)).toEqual([
      "switch.slave_2_intensive",
      "switch.slave_4_intensive",
    ]);
    expect(collectIntensiveTargets(mixedIntensive, true).map((t) => t.entityId)).toEqual([
      "switch.slave_3_intensive",
      "switch.slave_4_intensive",
    ]);

    // Partial outage NEVER falls back to gateway_device_id when online units lack device_id
    expect(
      resolveHouseAirflowTarget(
        makeHousePayload({
          gateway_device_id: "dev_gateway",
          configured_unit_count: 2,
          available_unit_count: 1,
          units: [
            makeHouseUnit({ key: "slave_2", name: "Living", available: true, device_id: null }),
            makeHouseUnit({ key: "slave_3", name: "Bath", available: false }),
          ],
        }),
      ),
    ).toBeNull();
    // Offline unit inside units[] forces per-unit targeting even if aggregate counts disagree
    expect(
      resolveHouseAirflowTarget(
        makeHousePayload({
          gateway_device_id: "dev_gateway",
          configured_unit_count: 2,
          available_unit_count: 2,
          units: [
            makeHouseUnit({ key: "slave_2", name: "Living", available: true }),
            makeHouseUnit({ key: "slave_3", name: "Bath", available: false }),
          ],
        }),
      ),
    ).toEqual({ target: { device_id: ["dev_slave_2"] }, targetCount: 1 });
    expect(
      resolveHouseAirflowTarget(
        makeHousePayload({ available_unit_count: Number.NaN, configured_unit_count: 3 }),
      ),
    ).toBeNull();

    // Unanimous "high" preset matches cleanly
    expect(
      computeActiveHousePreset(
        makeHousePayload({
          configured_unit_count: 2,
          available_unit_count: 2,
          units: [
            makeHouseUnit({ key: "slave_2", name: "Living", preset_mode: "high" }),
            makeHouseUnit({ key: "slave_3", name: "Bath", preset_mode: "high" }),
          ],
        }),
      ),
    ).toBe("high");

    // Active preset excludes one-sided cross-vent units, stopped units with stale preset, and unbalanced units
    expect(
      computeActiveHousePreset(
        makeHousePayload({
          units: [],
          total_supply_air_flow: 0,
          total_extract_air_flow: 0,
          active_cross_ventilation: {
            active: true,
            supply_units: ["Living"],
            extract_units: ["Bath"],
            supply_flow: 40,
            extract_flow: 40,
          },
        }),
      ),
    ).toBeNull();
    expect(
      computeActiveHousePreset(
        makeHousePayload({
          configured_unit_count: 2,
          available_unit_count: 2,
          units: [
            makeHouseUnit({
              key: "slave_2",
              name: "Living",
              operation_mode: "manual",
              preset_mode: "medium",
              supply_air_flow: 40,
              extract_air_flow: 0,
            }),
            makeHouseUnit({
              key: "slave_3",
              name: "Bath",
              operation_mode: "manual",
              preset_mode: "medium",
              supply_air_flow: 0,
              extract_air_flow: 40,
            }),
          ],
        }),
      ),
    ).toBeNull();
    expect(
      computeActiveHousePreset(
        makeHousePayload({
          configured_unit_count: 2,
          available_unit_count: 2,
          units: [
            makeHouseUnit({
              key: "slave_2",
              name: "Living",
              operation_mode: "manual",
              preset_mode: "medium",
              supply_air_flow: 35,
              extract_air_flow: 35,
            }),
            makeHouseUnit({
              key: "slave_3",
              name: "Bath",
              operation_mode: "manual",
              preset_mode: "medium",
              supply_air_flow: 0,
              extract_air_flow: 40,
            }),
          ],
        }),
      ),
    ).toBeNull();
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
              preset_mode: "low",
              supply_air_flow: 0,
              extract_air_flow: 0,
            }),
            makeHouseUnit({
              key: "slave_3",
              name: "Bath",
              operation_mode: "manual",
              preset_mode: "low",
              supply_air_flow: 20,
              extract_air_flow: 20,
            }),
          ],
        }),
      ),
    ).toBeNull();
    expect(
      computeActiveHousePreset(
        makeHousePayload({
          configured_unit_count: 2,
          available_unit_count: 2,
          units: [
            makeHouseUnit({
              key: "slave_2",
              name: "Living",
              operation_mode: "unbalanced",
              preset_mode: "medium",
              supply_air_flow: 0,
              extract_air_flow: 40,
            }),
            makeHouseUnit({
              key: "slave_3",
              name: "Bath",
              operation_mode: "manual",
              preset_mode: "medium",
            }),
          ],
        }),
      ),
    ).toBeNull();

    // Total unit outage (0/3 online) escalates both card tone and header pill to error
    const totalUnitOutage = makeHousePayload({
      gateway_connected: true,
      configured_unit_count: 3,
      available_unit_count: 0,
      alerts: [],
    });
    expect(computeHouseCardTone(totalUnitOutage)).toBe("red");
    expect(computeHouseStatusPill(totalUnitOutage, enHouse, enCommon)).toEqual({
      label: "0/3 online",
      tone: "error",
      icon: "mdi:alert-circle-outline",
    });

    // Null or NaN total flows are treated as incomplete (amber), never fabricated as 0 (grey)
    expect(
      computeHouseCardTone(
        makeHousePayload({
          totals_complete: true,
          total_supply_air_flow: null,
          total_extract_air_flow: null,
        }),
      ),
    ).toBe("amber");
    expect(
      computeHouseCardTone(
        makeHousePayload({
          totals_complete: true,
          total_supply_air_flow: Number.NaN,
          total_extract_air_flow: 0,
        }),
      ),
    ).toBe("amber");

    // Failed writes escalate badge tone to error and trim whitespace-only details
    expect(
      computeHouseWriteStatus(
        makeHousePayload({
          write_issue_unit_count: 1,
          units: [
            makeHouseUnit({
              key: "slave_2",
              name: "Living",
              write_status: "failed",
              write_status_detail: "   ",
            }),
          ],
        }),
        enHouse,
      ),
    ).toMatchObject({
      kind: "issue",
      tone: "error",
      icon: "mdi:alert-circle-outline",
      label: "1 write issue",
      tooltip: "Living",
    });
    expect(
      computeHouseWriteStatus(
        makeHousePayload({
          write_issue_unit_count: Number.NaN,
          pending_unit_count: Number.POSITIVE_INFINITY,
        }),
        enHouse,
      ),
    ).toBeNull();

    // Alert sorting preserves input immutability and places unknown runtime severities last
    const mixedAlerts: AlertItemPayload[] = [
      {
        code: "x",
        severity: "unexpected" as AlertItemPayload["severity"],
        title: "X",
        detail: "",
        unit_key: null,
        entity_id: null,
        navigation_path: null,
      },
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
        code: "e",
        severity: "error",
        title: "E",
        detail: "",
        unit_key: null,
        entity_id: null,
        navigation_path: null,
      },
      {
        code: "y",
        severity: "other" as AlertItemPayload["severity"],
        title: "Y",
        detail: "",
        unit_key: null,
        entity_id: null,
        navigation_path: null,
      },
    ];
    const sortedAlerts = sortHouseAlerts(mixedAlerts);
    expect(sortedAlerts.map((a) => a.code)).toEqual(["e", "i", "x", "y"]);
    expect(mixedAlerts.map((a) => a.code)).toEqual(["x", "i", "e", "y"]);

    // Capacity handles null/NaN/negative/overflow flows and invalid unit caps cleanly
    expect(
      computeHouseAirflowCapacity(
        makeHousePayload({
          totals_complete: true,
          total_supply_air_flow: null,
          total_extract_air_flow: -15,
          units: [
            makeHouseUnit({ key: "slave_2", name: "Living", max_airflow: 100 }),
            makeHouseUnit({ key: "slave_3", name: "Broken", max_airflow: Number.NaN }),
            makeHouseUnit({ key: "slave_4", name: "Tiny", max_airflow: 0.4 }),
          ],
        }),
      ),
    ).toEqual({
      maxTotalAirflow: 100,
      supplyPct: null,
      extractPct: 0,
      supplyFillPct: 0,
      extractFillPct: 0,
    });
    expect(
      computeHouseAirflowCapacity(
        makeHousePayload({
          totals_complete: true,
          total_supply_air_flow: 450,
          total_extract_air_flow: Number.NaN,
        }),
      ),
    ).toEqual({
      maxTotalAirflow: 300,
      supplyPct: 100,
      extractPct: null,
      supplyFillPct: 100,
      extractFillPct: 0,
    });

    // Balance gauge rejects NaN/Infinity, avoids -0, and tolerates non-finite supply/extract totals
    expect(
      computeBalanceGauge(
        makeHousePayload({ totals_complete: true, total_airflow_balance: Number.NaN }),
        enHouse,
        enCommon,
      ),
    ).toMatchObject({ known: false, deltaValue: "Incomplete" });
    expect(
      computeBalanceGauge(
        makeHousePayload({
          totals_complete: true,
          total_airflow_balance: Number.POSITIVE_INFINITY,
        }),
        enHouse,
        enCommon,
      ),
    ).toMatchObject({ known: false, deltaValue: "Incomplete" });
    expect(
      computeBalanceGauge(
        makeHousePayload({ totals_complete: true, total_airflow_balance: -0.2 }),
        enHouse,
        enCommon,
      ),
    ).toMatchObject({ known: true, direction: "balanced", deltaValue: "0", fillWidthPct: 0 });
    expect(
      computeBalanceGauge(
        makeHousePayload({
          totals_complete: true,
          total_supply_air_flow: Number.NaN,
          total_extract_air_flow: Number.POSITIVE_INFINITY,
          total_airflow_balance: 30,
        }),
        enHouse,
        enCommon,
      ),
    ).toMatchObject({
      known: true,
      direction: "positive",
      fillStartPct: 50,
      fillWidthPct: 38,
      deltaValue: "+30",
    });

    // Filter-soon clamps negative days, falls back blank navigation_path, and locale-sorts ties
    expect(
      computeHouseFilterSoon(
        makeHousePayload({
          units: [
            makeHouseUnit({
              key: "slave_2",
              name: "Bad",
              filter_change_due: false,
              days_until_filter_change: -2,
              navigation_path: "   ",
            }),
            makeHouseUnit({
              key: "slave_3",
              name: "Flur",
              filter_change_due: false,
              days_until_filter_change: Number.NaN,
            }),
          ],
        }),
        deHouse,
        deCommon,
        "de",
      ),
    ).toMatchObject({
      count: 1,
      minDays: 0,
      label: "Filter: 0\u00a0T.",
      navigationPath: "maintenance",
    });
    const tiedSoonDe = computeHouseFilterSoon(
      makeHousePayload({
        units: [
          makeHouseUnit({ key: "slave_2", name: "Zimmer", days_until_filter_change: 15 }),
          makeHouseUnit({ key: "slave_3", name: "Ärztezimmer", days_until_filter_change: 15 }),
        ],
      }),
      deHouse,
      deCommon,
      "de",
    );
    expect(tiedSoonDe?.tooltip).toContain("Ärztezimmer (15\u00a0T.), Zimmer (15\u00a0T.)");

    // Default custom airflow handles non-finite and negative totals safely within 1..cap
    expect(
      defaultHouseCustomAirflow(
        makeHousePayload({
          totals_complete: true,
          total_supply_air_flow: Number.POSITIVE_INFINITY,
          total_extract_air_flow: 60,
        }),
      ),
    ).toBe(35);
    expect(
      defaultHouseCustomAirflow(
        makeHousePayload({
          totals_complete: true,
          configured_unit_count: 2,
          total_supply_air_flow: -10,
          total_extract_air_flow: 120,
        }),
      ),
    ).toBe(30);
    expect(
      defaultHouseCustomAirflow(
        makeHousePayload({
          totals_complete: false,
          max_common_airflow: 0.4,
        }),
      ),
    ).toBe(35);
  });
});

describe("<meltem-house-control-card> component interactions", () => {
  const makeRichHousePayload = () =>
    makeHousePayload({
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

  it("renders chrome states, KPIs, thermal chips, expandable alerts, and drill-downs", async () => {
    const card = mountCard<MeltemHouseControlCard>("mv-test-house-card", {
      show_header: true,
      room_navigation_enabled: true,
    });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-skeleton")?.getAttribute("aria-busy")).toBe("true");

    // WS error state
    card.hass = makeMockHass({
      callWS: async () => {
        throw new Error("ws fail");
      },
    });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain("ws fail");
    });

    // Empty state
    card.hass = makeSubHass(makeHousePayload({ found: false, configured_unit_count: 0 })).hass;
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });

    // Rich live payload with thermal chips, active cross-vent, and 3 alerts
    const { hass } = makeSubHass(makeRichHousePayload());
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
    expect(alertBtns[0].getAttribute("aria-label")).toBe("Open details — Bath offline");
    expect(alertBtns[1].getAttribute("aria-label")).toBe("Open details — Living frost");

    // Click thermal, status pill, alert action, and all 3 KPI tiles
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    for (const btn of Array.from(
      card.shadowRoot?.querySelectorAll<HTMLButtonElement>(
        ".mv-house-kpis button, .mv-card-header button, .mv-thermal-row button",
      ) ?? [],
    )) {
      btn.click();
    }
    for (const btn of alertBtns) btn.click();
    const ids = moreInfo.events.map((e) => e.entityId);
    expect(ids).toContain("sensor.meltem_hrv_w");
    expect(ids).toContain("sensor.meltem_total_supply");
    expect(ids).toContain("sensor.meltem_total_extract");
    expect(ids).toContain("sensor.meltem_total_delta");
    expect(ids).toContain("sensor.living_outdoor_temp");
    expect(ids).toContain("binary_sensor.meltem_gw_conn");
    expect(ids).toContain("binary_sensor.living");
    moreInfo.stop();
  });

  it("executes cross-vent return, All Off confirmation, sequential presets, intensive, and Custom airflow slider", async () => {
    const callService = vi.fn(async () => {});
    const richPayload = makeRichHousePayload();
    const { hass, push } = makeSubHass(richPayload, { callService });
    const card = mountCard<MeltemHouseControlCard>(
      "mv-test-house-card",
      { show_header: true, room_navigation_enabled: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-cross-banner")).not.toBeNull();
    });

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
    await settle(card);
    expect(card.shadowRoot?.querySelector(".mv-custom-panel")).toBeNull();

    // All Off requires inline confirmation; Escape & Cancel close without executing; Confirm calls set_airflow(0, 0)
    const allOffBtn = card.shadowRoot?.querySelector(".mv-preset-off") as HTMLButtonElement;
    allOffBtn.click();
    await card.updateComplete;
    expect(allOffBtn.getAttribute("aria-expanded")).toBe("true");
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")?.getAttribute("role")).toBe("region");
    allOffBtn.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();

    allOffBtn.click();
    await card.updateComplete;
    (card.shadowRoot?.querySelector(".mv-confirm-cancel") as HTMLButtonElement | null)?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    expect(callService).toHaveBeenCalledTimes(1);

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
    await settle(card);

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
    await settle(card);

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
    await settle(card);

    push(
      makeHousePayload({
        units: [
          makeHouseUnit({ key: "slave_2", name: "Living", intensive_active: true }),
          makeHouseUnit({ key: "slave_3", name: "Bedroom", intensive_active: true }),
          makeHouseUnit({ key: "slave_4", name: "Bath", intensive_active: true }),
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
    await settle(card);
    push(richPayload);
    await card.updateComplete;

    // Expand Custom slider (min=1), Escape & Cancel close it, Apply keeps panel open on error & closes on success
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
    callService.mockRejectedValueOnce(new Error("Modbus busy"));
    (
      card.shadowRoot?.querySelector(".mv-custom-actions .mv-btn-tonal") as HTMLButtonElement | null
    )?.click();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain("Modbus busy");
    });
    expect(card.shadowRoot?.querySelector(".mv-custom-panel")).not.toBeNull();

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
    await settle(card);
    expect(card.shadowRoot?.querySelector(".mv-custom-panel")).toBeNull();
  });

  it("handles non-entity fallbacks, outdoor chip visibility, cross-vent links, incomplete totals, and partial sequential failures", async () => {
    const callService = vi.fn(async () => {});
    const { hass, push } = makeSubHass(
      makeHousePayload({
        gateway_entities: {},
        outdoor_air_temperature: 7.4,
        outdoor_temperature_entity_id: null,
        heat_recovery_power_w: 220,
      }),
      { callService },
    );
    const card = mountCard<MeltemHouseControlCard>(
      "mv-test-house-card",
      { show_header: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll(".mv-house-kpis div.mv-flow-cell").length).toBe(3);
    });

    // Non-entity gateway renders static <div> flow cells, non-clickable outdoor chip & thermal chips
    expect(card.shadowRoot?.querySelectorAll(".mv-house-kpis button").length).toBe(0);
    expect(
      card.shadowRoot?.querySelector(".mv-house-header-end span.mv-chip")?.textContent,
    ).toContain("Outdoor 7.4");
    expect(card.shadowRoot?.querySelector(".mv-thermal-row span.mv-chip")).not.toBeNull();

    // Outdoor temperature chip opens more-info when backed by an entity and hides when null
    const outdoorInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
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
    expect(outdoorInfo.events.map((e) => e.entityId)).toEqual(["sensor.living_outdoor_temp"]);
    outdoorInfo.stop();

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
    push(makeRichHousePayload());
    await card.updateComplete;
    const nav = captureEvents(window, "location-changed");
    (card.shadowRoot?.querySelector(".mv-house-cv-link") as HTMLButtonElement | null)?.click();
    (
      card.shadowRoot?.querySelector(
        '.mv-cross-banner [data-action="open-studio"]',
      ) as HTMLButtonElement | null
    )?.click();
    nav.stop();
    expect(nav.events.length).toBeGreaterThanOrEqual(1);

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
    // Standalone card: room_navigation_enabled not set
    const card = mountCard<MeltemHouseControlCard>(
      "mv-test-house-card",
      { show_header: true },
      makeSubHass(payload).hass,
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll(".mv-house-alert-action").length).toBe(2);
    });

    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    const nav = captureEvents(window, "location-changed");

    const btns = Array.from(
      card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mv-house-alert-action") ?? [],
    );
    // Relative room-slave-4 falls back to hass-more-info
    btns[0].click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["binary_sensor.bath_filter"]);
    expect(nav.events).toHaveLength(0);
    // Absolute path still navigates
    btns[1].click();
    expect(nav.events).toHaveLength(1);
    moreInfo.stop();
    nav.stop();
  });

  it("handles partial outages, total outages, partial intensive, write badges, clamping, busy locking, and malformed config", async () => {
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
    const { hass, push } = makeSubHass(partialPayload, { callService });
    // Non-string config fields must not crash render
    const card = mountCard<MeltemHouseControlCard>(
      "mv-test-house-card",
      {
        show_header: true,
        cross_ventilation_path: 123 as unknown as string,
        language: true as unknown as string,
      },
      hass,
    );

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-preset-intensive")).not.toBeNull();
    });

    // Pending badge shown in live status region
    expect(card.shadowRoot?.querySelector(".mv-house-status-live")?.textContent).toContain(
      "Confirming 1 unit…",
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
      "Applying to 1 unit…",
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
      "1 write issue",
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
    const callWS = mockCallWS(async () => {
      wsCalls += 1;
      if (shouldFail) throw new Error("refresh lost");
      return payload;
    });
    const callService = vi.fn(async () => {});
    const makeFallbackHass = (presetState: string, updated: string): HomeAssistant =>
      makeMockHass({
        states: {
          "select.slave_2_preset_mode": { state: presetState, last_updated: updated },
          "switch.slave_2_intensive": { state: "off", last_updated: "t1" },
          "binary_sensor.living_filter": { state: "on", last_updated: "t1" },
        },
        callWS,
        callService,
      });

    const card = mountCard<MeltemHouseControlCard>(
      "mv-test-house-card",
      { show_header: true },
      makeFallbackHass("medium", "t1"),
    );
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
    const { hass } = makeSubHass(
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
    const card = mountCard<MeltemHouseControlCard>("mv-test-house-card", {}, hass);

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
  });

  const makeMixedSensorHouse = () =>
    makeHousePayload({
      configured_unit_count: 3,
      available_unit_count: 3,
      units: [
        makeHouseUnit({
          key: "slave_2",
          name: "Living",
          operation_mode: "manual",
          default_sensor_mode: "automatic",
        }),
        makeHouseUnit({
          key: "slave_3",
          name: "Bedroom",
          operation_mode: "humidity_control",
          default_sensor_mode: "humidity_control",
        }),
        makeHouseUnit({
          key: "slave_4",
          name: "Bath",
          max_airflow: 97,
          operation_mode: "unbalanced",
          supply_air_flow: 0,
          extract_air_flow: 60,
          operation_mode_entity_id: null,
          default_sensor_mode: null,
        }),
      ],
    });

  it("hides sensor actions on plain-only setups and handles mixed-house Auto & cross-vent Sensor auto return", async () => {
    const plainOnly = makeHousePayload({
      configured_unit_count: 2,
      available_unit_count: 2,
      units: [
        makeHouseUnit({
          key: "slave_2",
          name: "Hall",
          operation_mode_entity_id: null,
          default_sensor_mode: null,
        }),
        makeHouseUnit({
          key: "slave_3",
          name: "Bath",
          operation_mode_entity_id: null,
          default_sensor_mode: null,
        }),
      ],
    });
    const mixedHouse = makeMixedSensorHouse();

    // DOM: plain-only house hides Auto button and banner Sensor auto button.
    const callService = vi.fn(async () => {});
    const { hass, push } = makeSubHass(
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
      { callService },
    );
    const card = mountCard<MeltemHouseControlCard>(
      "mv-test-house-card",
      { show_header: true, cross_ventilation_path: "cross-ventilation" },
      hass,
    );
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
          operation_mode: "humidity_control",
          default_sensor_mode: "humidity_control",
        }),
        makeHouseUnit({
          key: "slave_4",
          name: "Bath",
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
  });

  it("promotes Sensor auto on pure sensor setups and reports mid-batch sequential failures", async () => {
    const mixedHouse = makeMixedSensorHouse();
    const callService = vi.fn(async () => {});
    const { hass, push } = makeSubHass(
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
            operation_mode: "unbalanced",
            default_sensor_mode: "automatic",
          }),
          makeHouseUnit({
            key: "slave_3",
            name: "Bedroom",
            operation_mode: "unbalanced",
            default_sensor_mode: "humidity_control",
          }),
        ],
      }),
      { callService },
    );
    const card = mountCard<MeltemHouseControlCard>(
      "mv-test-house-card",
      { show_header: true, cross_ventilation_path: "cross-ventilation" },
      hass,
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-cross-banner")).not.toBeNull();
    });

    // Pure sensor house promotes Sensor auto (mv-btn-tonal) in cross-vent banner and switches -FC + -F sequentially.
    const promotedSensorBtn = card.shadowRoot?.querySelector(
      '.mv-cross-banner [data-action="return-sensor"]',
    ) as HTMLButtonElement;
    expect(promotedSensorBtn.classList.contains("mv-btn-tonal")).toBe(true);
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
    const autoBtn = card.shadowRoot?.querySelector(".mv-preset-sensor") as HTMLButtonElement;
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
  });

  it("renders filter-soon chip navigation and capacity utilization tooltips cleanly", async () => {
    // Standalone dashboard renders filter-soon chip as static span (no dead relative navigation)
    // and exposes capacity tooltip + sr-only description on supply/extract cells.
    const { hass, push } = makeSubHass(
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
    const card = mountCard<MeltemHouseControlCard>(
      "mv-test-house-card",
      { show_header: true },
      hass,
    );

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
    expect(staticFilterChip?.getAttribute("title")).toContain("Bath (22\u00a0d)");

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
    expect(multiBtn?.textContent).toContain("2 filters due soon");
    multiBtn?.click();
    expect(navEvents[1]).toContain("maintenance");
    window.removeEventListener("location-changed", onLoc);
  });

  it("toasts when all sensor units are already active and localizes empty errors in DE", async () => {
    const allSensorActive = makeHousePayload({
      language: "de",
      configured_unit_count: 2,
      available_unit_count: 2,
      units: [
        makeHouseUnit({
          key: "slave_2",
          name: "Wohnzimmer",
          operation_mode: "co2_control",
          default_sensor_mode: "automatic",
        }),
        makeHouseUnit({
          key: "slave_3",
          name: "Büro",
          operation_mode: "humidity_control",
          default_sensor_mode: "humidity_control",
        }),
      ],
    });
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const callService = vi.fn(async () => {
      throw {};
    });
    const card = mountCard<MeltemHouseControlCard>(
      "mv-test-house-card",
      { show_header: true, language: "de" },
      makeSubHass(allSensorActive, { callService }).hass,
    );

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
      expect(toasts.events.map((e) => e.message)).toContain("Sensorregelung ist bereits aktiv");
    } finally {
      toasts.stop();
    }
  });

  it("keeps alert and error live regions persistently mounted with .is-empty and restores focus when dismissing _actionError", async () => {
    const payload = makeHousePayload({ alerts: [] });
    const card = mountCard<MeltemHouseControlCard>(
      "mv-test-house-card",
      { show_header: true },
      makeMockHass({
        callWS: async () => payload,
        callService: async () => {
          throw new Error("Bus write rejected");
        },
      }),
    );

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
    card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-house-presets-seg .mv-seg-btn")?.click();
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
  });

  it("dismisses confirm bar and custom drawer on document-level Escape even when focus moved outside, ignoring while busy", async () => {
    let resolveAirflow!: () => void;
    const callService = vi.fn(
      () =>
        new Promise<void>((res) => {
          resolveAirflow = res;
        }),
    );
    const { hass } = makeSubHass(makeRichHousePayload(), { callService });
    const card = mountCard<MeltemHouseControlCard>(
      "mv-test-house-card",
      { show_header: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-preset-off")).not.toBeNull();
    });

    // Open All Off confirm bar, move focus outside the card, and press Escape on document.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-preset-off")?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();
    const externalBtn = document.createElement("button");
    document.body.appendChild(externalBtn);
    externalBtn.focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();

    // Open Custom drawer and start an in-flight apply -> document Escape must be ignored while busy.
    const presetBtns = Array.from(
      card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mv-preset-btn") ?? [],
    );
    presetBtns.find((b) => b.textContent?.includes("Custom"))?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-custom-panel")).not.toBeNull();
    card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-custom-actions .mv-btn-tonal")?.click();
    await card.updateComplete;
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-custom-panel")).not.toBeNull();

    resolveAirflow();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-custom-panel")).toBeNull();
    });

    // Opening confirm bar and disconnecting cleans up the document Escape listener,
    // and reconnecting does not spuriously re-open the confirm bar or re-arm Escape.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-preset-off")?.click();
    await card.updateComplete;
    card.remove();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    document.body.appendChild(card);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    externalBtn.remove();
  });

  it("reverts custom slider preview on airflow-cancel, disables drawer cancel while busy, and restores focus after drawer actions", async () => {
    let resolveAirflow!: () => void;
    const callService = vi.fn(
      () =>
        new Promise<void>((res) => {
          resolveAirflow = res;
        }),
    );
    const { hass } = makeSubHass(makeRichHousePayload(), { callService });
    const card = mountCard<MeltemHouseControlCard>(
      "mv-test-house-card",
      { show_header: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-preset-custom")).not.toBeNull();
    });

    // Open Custom panel -> preview updates Apply button without mutating committed slider value;
    // airflow-cancel restores original button label while keeping panel open.
    const customBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(".mv-preset-custom")!;
    customBtn.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-custom-panel")).not.toBeNull();
    // Clicking Custom again toggles the panel closed cleanly.
    customBtn.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-custom-panel")).toBeNull();
    customBtn.click();
    await card.updateComplete;

    const slider = card.shadowRoot!.querySelector<HTMLElement & { value: number }>(
      ".mv-custom-panel mv-airflow-slider",
    )!;
    const applyBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(
      ".mv-custom-actions .mv-btn-tonal",
    )!;
    const cancelBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(
      ".mv-custom-actions .mv-btn-secondary",
    )!;
    expect(slider.value).toBe(35);
    expect(applyBtn.textContent).toContain("35 m³/h");

    // Non-finite detail payloads are ignored safely.
    slider.dispatchEvent(new CustomEvent("airflow-preview", { detail: { value: Number.NaN } }));
    slider.dispatchEvent(
      new CustomEvent("airflow-commit", { detail: { value: Number.POSITIVE_INFINITY } }),
    );
    await card.updateComplete;
    expect(applyBtn.textContent).toContain("35 m³/h");

    slider.dispatchEvent(new CustomEvent("airflow-preview", { detail: { value: 72 } }));
    await card.updateComplete;
    expect(slider.value).toBe(35);
    expect(applyBtn.textContent).toContain("72 m³/h");

    // Modified Escape or already-prevented Escape inside .mv-house-body does not dismiss drawer.
    slider.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", ctrlKey: true, bubbles: true }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-custom-panel")).not.toBeNull();

    slider.dispatchEvent(new CustomEvent("airflow-cancel", { bubbles: true, composed: true }));
    await card.updateComplete;
    expect(slider.value).toBe(35);
    expect(applyBtn.textContent).toContain("35 m³/h");
    expect(card.shadowRoot?.querySelector(".mv-custom-panel")).not.toBeNull();

    // Commit 55 and apply: while in flight, cancel is disabled and presets row / apply expose aria-busy="true".
    slider.dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 55 } }));
    await card.updateComplete;
    applyBtn.focus();
    applyBtn.click();
    await card.updateComplete;
    expect(cancelBtn.disabled).toBe(true);
    expect(applyBtn.getAttribute("aria-busy")).toBe("true");
    expect(card.shadowRoot?.querySelector(".mv-presets-row")?.getAttribute("aria-busy")).toBe(
      "true",
    );

    resolveAirflow();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-custom-panel")).toBeNull();
    });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.activeElement).toBe(customBtn);
    });

    // Confirming All Off closes confirm bar and restores focus to .mv-preset-off once finished.
    const offBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(".mv-preset-off")!;
    offBtn.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();
    // Clicking All Off again toggles the confirm bar closed cleanly.
    offBtn.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    offBtn.click();
    await card.updateComplete;
    const confirmBtn = card.shadowRoot!.querySelector<HTMLButtonElement>(
      ".mv-confirm-actions .is-danger",
    )!;
    confirmBtn.focus();
    confirmBtn.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    resolveAirflow();
    await vi.waitFor(() => {
      expect(offBtn.disabled).toBe(false);
    });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.activeElement).toBe(offBtn);
    });
  });

  it("clears stale confirm/custom drawers and expanded alerts on offline transitions, empty payloads, and hass detach", async () => {
    const richPayload = makeRichHousePayload();
    const { hass, push } = makeSubHass(richPayload);
    const card = mountCard<MeltemHouseControlCard>(
      "mv-test-house-card",
      { show_header: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-house-alerts-toggle")).not.toBeNull();
    });

    // Expand alerts and open All Off confirm bar.
    card.shadowRoot!.querySelector<HTMLButtonElement>(".mv-house-alerts-toggle")!.click();
    card.shadowRoot!.querySelector<HTMLButtonElement>(".mv-preset-off")!.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".mv-alert-row").length).toBe(3);
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();

    // Gateway offline clears the open confirm bar and collapsing alerts resets expansion state.
    push({ ...richPayload, gateway_connected: false, alerts: [] });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();

    // Gateway comes back online with 3 alerts -> confirm bar stays closed and alerts start collapsed.
    push(richPayload);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    expect(card.shadowRoot?.querySelectorAll(".mv-alert-row").length).toBe(2);

    // Open Custom drawer, then detach hass -> closes drawer, disables controls, and getter returns undefined.
    card.shadowRoot!.querySelector<HTMLButtonElement>(".mv-preset-custom")!.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-custom-panel")).not.toBeNull();
    const detachable: MeltemHouseControlCard = card;
    detachable.hass = undefined;
    await card.updateComplete;
    expect(detachable.hass).toBeUndefined();
    expect(card.shadowRoot?.querySelector(".mv-custom-panel")).toBeNull();
    expect(card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-preset-custom")?.disabled).toBe(
      true,
    );
  });

  it("aborts in-flight sequential batch and airflow writes cleanly on disconnect without stale writes or toasts", async () => {
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    try {
      // 1) Sequential batch aborts before unit #2 when card disconnects mid-write.
      let resolveUnit1!: () => void;
      const batchService = vi.fn(
        () =>
          new Promise<void>((res) => {
            resolveUnit1 = res;
          }),
      );
      const card1 = mountCard<MeltemHouseControlCard>(
        "mv-test-house-card",
        { show_header: true },
        makeSubHass(makeHousePayload(), { callService: batchService }).hass,
      );
      await vi.waitFor(() => {
        expect(card1.shadowRoot?.querySelector(".mv-house-presets-seg")).not.toBeNull();
      });
      card1.shadowRoot
        ?.querySelector<HTMLButtonElement>(".mv-house-presets-seg .mv-preset-btn")
        ?.click();
      await card1.updateComplete;
      expect(batchService).toHaveBeenCalledTimes(1);
      card1.remove();
      resolveUnit1();
      await settle();
      expect(batchService).toHaveBeenCalledTimes(1);
      expect(toasts.events).toHaveLength(0);

      // 2) Airflow write resolving after disconnect emits no stale toast.
      let resolveAirflow!: () => void;
      const okService = vi.fn(
        () =>
          new Promise<void>((res) => {
            resolveAirflow = res;
          }),
      );
      const card2 = mountCard<MeltemHouseControlCard>(
        "mv-test-house-card",
        { show_header: true },
        makeSubHass(makeRichHousePayload(), { callService: okService }).hass,
      );
      await vi.waitFor(() => {
        expect(card2.shadowRoot?.querySelector('[data-action="return-balanced"]')).not.toBeNull();
      });
      card2.shadowRoot
        ?.querySelector<HTMLButtonElement>('[data-action="return-balanced"]')
        ?.click();
      await card2.updateComplete;
      card2.remove();
      resolveAirflow();
      await settle();
      expect(toasts.events).toHaveLength(0);

      // 3) Airflow write rejecting after disconnect emits no stale error toast.
      let rejectAirflow!: (err: unknown) => void;
      const errService = vi.fn(
        () =>
          new Promise<void>((_res, rej) => {
            rejectAirflow = rej;
          }),
      );
      const card3 = mountCard<MeltemHouseControlCard>(
        "mv-test-house-card",
        { show_header: true },
        makeSubHass(makeRichHousePayload(), { callService: errService }).hass,
      );
      await vi.waitFor(() => {
        expect(card3.shadowRoot?.querySelector('[data-action="return-balanced"]')).not.toBeNull();
      });
      card3.shadowRoot
        ?.querySelector<HTMLButtonElement>('[data-action="return-balanced"]')
        ?.click();
      await card3.updateComplete;
      card3.remove();
      rejectAirflow(new Error("late failure"));
      await settle();
      expect(toasts.events).toHaveLength(0);
    } finally {
      toasts.stop();
    }
  });

  it("avoids redundant fallback WS refetches on display-only setConfig, rejects unsafe cross_ventilation_path, and refreshes on fallback partial/airflow writes", async () => {
    let wsCalls = 0;
    const payload = makeRichHousePayload();
    const callWS = mockCallWS(async () => {
      wsCalls += 1;
      return payload;
    });
    const callService = vi.fn(async () => {});
    const card = mountCard<MeltemHouseControlCard>(
      "mv-test-house-card",
      {
        type: "custom:meltem-house-control-card",
        show_header: true,
        cross_ventilation_path: "javascript:alert(1)",
      },
      makeMockHass({ callWS, callService }),
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-cross-banner")).not.toBeNull();
    });
    // Unsafe cross_ventilation_path is rejected so no broken Studio / Cross-vent button renders.
    expect(card.shadowRoot?.querySelector(".mv-house-cv-link")).toBeNull();
    expect(card.shadowRoot?.querySelector('[data-action="open-studio"]')).toBeNull();

    // Display-only setConfig (including null/array/blank inputs) must not spam callWS or drop open confirm bar.
    const callsAfterInit = wsCalls;
    card.shadowRoot!.querySelector<HTMLButtonElement>(".mv-preset-off")!.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();

    card.setConfig({ show_header: false, cross_ventilation_path: "   ", language: "   " });
    await card.updateComplete;
    expect(wsCalls).toBe(callsAfterInit);
    expect(card.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();

    card.setConfig(null as unknown as Record<string, unknown>);
    card.setConfig(["bad"] as unknown as Record<string, unknown>);
    await card.updateComplete;
    expect(wsCalls).toBe(callsAfterInit);

    // Fallback airflow write triggers post-action WS refresh.
    const callsBeforeAirflow = wsCalls;
    card.shadowRoot?.querySelector<HTMLButtonElement>('[data-action="return-balanced"]')?.click();
    await vi.waitFor(() => {
      expect(wsCalls).toBeGreaterThan(callsBeforeAirflow);
    });
    await settle(card);

    // Fallback partial sequential batch failure also refreshes so unit #1's updated state is reflected.
    const callsBeforePartial = wsCalls;
    callService.mockReset();
    callService.mockResolvedValueOnce(undefined);
    callService.mockRejectedValueOnce(new Error("unit 2 offline"));
    card.shadowRoot
      ?.querySelector<HTMLButtonElement>(".mv-house-presets-seg .mv-preset-btn")
      ?.click();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Already updated: Living",
      );
      expect(wsCalls).toBeGreaterThan(callsBeforePartial);
    });
  });

  it("handles banner already-active sensor return, non-intensive/all-off states, non-finite telemetry, actionless alerts, and card metadata", async () => {
    expect(MeltemHouseControlCard.getStubConfig()).toMatchObject({
      type: "custom:meltem-house-control-card",
      show_header: true,
    });
    expect(MeltemHouseControlCard.getConfigForm()).toHaveProperty("schema");

    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const callService = vi.fn(async () => {});
    const { hass, push } = makeSubHass(
      makeHousePayload({
        configured_unit_count: 2,
        available_unit_count: 2,
        outdoor_air_temperature: Number.NaN,
        heat_recovery_power_w: Number.NaN,
        totals_complete: true,
        total_airflow_balance: null,
        unknown_units: [],
        active_cross_ventilation: {
          active: true,
          supply_units: ["Living"],
          extract_units: ["Bath"],
          supply_flow: 35,
          extract_flow: 35,
        },
        alerts: [
          {
            code: "info_only",
            severity: "info",
            title: "Informational notice",
            detail: "No drill target",
            unit_key: null,
            entity_id: "   ",
            navigation_path: null,
          },
        ],
        units: [
          makeHouseUnit({
            key: "slave_2",
            name: "Living",
            operation_mode: "automatic",
            default_sensor_mode: "automatic",
            intensive_entity_id: null,
          }),
          makeHouseUnit({
            key: "slave_3",
            name: "Bath",
            operation_mode_entity_id: null,
            default_sensor_mode: null,
            intensive_entity_id: null,
            supply_air_flow: 35,
            extract_air_flow: 35,
          }),
        ],
      }),
      { callService },
    );
    const card = mountCard<MeltemHouseControlCard>(
      "mv-test-house-card",
      { show_header: true },
      hass,
    );
    expect(card.getCardSize()).toBe(3);
    expect(card.getGridOptions()).toMatchObject({ columns: "full", rows: "auto" });

    try {
      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".mv-cross-banner")).not.toBeNull();
      });

      // Non-finite outdoor temp & thermal power are omitted; null balance renders Incomplete chip without tooltip.
      expect(card.shadowRoot?.querySelector(".mv-house-header-end")?.textContent).not.toContain(
        "Outdoor",
      );
      expect(card.shadowRoot?.querySelector(".mv-thermal-row")).toBeNull();
      expect(card.shadowRoot?.querySelector(".mv-incomplete-wrap")?.textContent).toContain(
        "Incomplete",
      );
      expect(card.shadowRoot?.querySelector(".mv-incomplete-wrap mv-tooltip")).toBeNull();

      // Alert with whitespace entity_id & no navigation_path renders without an action button.
      expect(card.shadowRoot?.querySelectorAll(".mv-alert-row").length).toBe(1);
      expect(card.shadowRoot?.querySelector(".mv-house-alert-action")).toBeNull();

      // No intensive-capable units hides the Intensive button.
      expect(card.shadowRoot?.querySelector(".mv-preset-intensive")).toBeNull();

      // Banner Sensor control when all sensor units are active and plain units are already balanced toasts without writes.
      card.shadowRoot
        ?.querySelector<HTMLButtonElement>('.mv-cross-banner [data-action="return-sensor"]')
        ?.click();
      await card.updateComplete;
      expect(callService).not.toHaveBeenCalled();
      expect(toasts.events.map((e) => e.message)).toContain("Sensor control is already active");

      // All-Off active state highlights .mv-preset-off with aria-pressed="true"; incomplete non-entity flow cells show sr-only unavailable.
      push(
        makeHousePayload({
          gateway_entities: {},
          totals_complete: false,
          total_supply_air_flow: null,
          total_extract_air_flow: null,
          total_airflow_balance: null,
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
      );
      await card.updateComplete;
      const offBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-preset-off");
      expect(offBtn?.classList.contains("is-active")).toBe(true);
      expect(offBtn?.getAttribute("aria-pressed")).toBe("true");
      expect(card.shadowRoot?.querySelector(".mv-flow-cell .mv-sr-only")?.textContent).toBe(
        "Unavailable",
      );
    } finally {
      toasts.stop();
    }
  });
});
