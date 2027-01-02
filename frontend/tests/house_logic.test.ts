import { describe, expect, it } from "vitest";

import {
  areMissingTotalsInitializingOnly,
  buildDinTargetStages,
  classifyRoomAirChangeRate,
  collectIntensiveTargets,
  collectPresetModeTargets,
  collectProgramModeTargets,
  collectRoomAirChangeRates,
  collectSensorModeTargets,
  computeActiveHousePreset,
  computeBalanceGauge,
  computeDinCoverage,
  computeEffectiveHouseTotals,
  computeHouseAirflowCapacity,
  computeHouseCardTone,
  computeHouseFilterSoon,
  computeHouseIconBadgeTone,
  computeHouseIntensiveState,
  computeHouseProgramModeState,
  computeHouseSensorState,
  computeHouseStatusPill,
  computeHouseWriteStatus,
  deduplicateHouseFrostAlerts,
  defaultHouseCustomAirflow,
  dinLevelIcon,
  dinLevelLabel,
  dinLevelTone,
  dinStageSegmentFills,
  formatDinHouseAirChange,
  formatDinSourceLabel,
  formatDinTargetRatio,
  formatDinUnderVentBanner,
  HOUSE_PROGRAM_MODES,
  HOUSE_QUICK_PRESETS,
  hasAnyHouseIntensive,
  hasGenuinelyOfflineHouseUnit,
  hasHouseFrostProtectionActive,
  hasIntensiveCapableUnits,
  hasProgramModeCapableUnits,
  hasSensorCapableUnits,
  houseCrossVentFavoritesStorageKey,
  housePresetLabel,
  houseProgramModeLabel,
  isDinIntentionalVentilationOff,
  isHouseFrostSplitBlocked,
  isHouseInitializingCalmly,
  loadHouseCrossVentFavorites,
  planDinStageAirflow,
  resolveDinEntityId,
  resolveDinLevelDisplay,
  resolveHouseAirflowCap,
  resolveHouseAirflowTarget,
  resolveHouseCrossVentFavorite,
  resolveHouseCrossVentFavorites,
  roomAirChangeBandIcon,
  roomAirChangeBandLabel,
  sortHouseAlerts,
} from "../src/cards/house/house-logic.ts";
import {
  isAutomatedOperationMode,
  isSensorControlledOperationMode,
  planSensorReturn,
} from "../src/cards/shared.ts";
import { COMMON_UI_I18N } from "../src/generated/i18n/common.ts";
import { HOUSE_CARD_I18N } from "../src/generated/i18n/house.ts";
import type { AlertItemPayload } from "../src/types.ts";
import {
  makeActiveCrossVentilation,
  makeAlertItem,
  makeHousePayload,
  makeHouseUnit,
  makeVentilationConcept,
} from "./helpers/fixtures.ts";
import {
  makeHouseWithUnits,
  makeMixedSensorHousePayload,
  makePlainOnlyHousePayload,
} from "./helpers/house_card.ts";

describe("house-logic pure helpers", () => {
  const enHouse = HOUSE_CARD_I18N.en;
  const enCommon = COMMON_UI_I18N.en;
  const deHouse = HOUSE_CARD_I18N.de;
  const deCommon = COMMON_UI_I18N.de;

  it("resolves airflow caps and default custom airflow across valid, partial, incomplete, negative, and non-finite inputs", () => {
    expect(resolveHouseAirflowCap(makeHousePayload({ max_common_airflow: 97 }))).toBe(97);
    expect(resolveHouseAirflowCap(makeHousePayload({ max_common_airflow: 96.6 }))).toBe(97);
    expect(resolveHouseAirflowCap(makeHousePayload({ max_common_airflow: 0 }))).toBe(100);
    expect(resolveHouseAirflowCap(makeHousePayload({ max_common_airflow: -5 }))).toBe(100);
    expect(resolveHouseAirflowCap(makeHousePayload({ max_common_airflow: 0.4 }))).toBe(100);
    expect(resolveHouseAirflowCap(makeHousePayload({ max_common_airflow: Number.NaN }))).toBe(100);
    expect(
      resolveHouseAirflowCap(makeHousePayload({ max_common_airflow: Number.POSITIVE_INFINITY })),
    ).toBe(100);

    expect(defaultHouseCustomAirflow(makeHousePayload())).toBe(35);
    expect(
      defaultHouseCustomAirflow(
        makeHousePayload({ total_supply_air_flow: 0, total_extract_air_flow: 0 }),
      ),
    ).toBe(35);
    expect(
      defaultHouseCustomAirflow(
        makeHousePayload({
          totals_complete: false,
          units: [
            makeHouseUnit({
              key: "slave_2",
              name: "Living",
              supply_air_flow: null,
              extract_air_flow: null,
            }),
          ],
        }),
      ),
    ).toBe(35);
    expect(
      defaultHouseCustomAirflow(
        makeHousePayload({
          totals_complete: false,
          max_common_airflow: 20,
          units: [
            makeHouseUnit({
              key: "slave_2",
              name: "Living",
              supply_air_flow: null,
              extract_air_flow: null,
            }),
          ],
        }),
      ),
    ).toBe(20);
    expect(
      defaultHouseCustomAirflow(
        makeHousePayload({
          totals_complete: false,
          units: [
            makeHouseUnit({
              key: "slave_2",
              name: "Living",
              supply_air_flow: 50,
              extract_air_flow: 50,
            }),
            makeHouseUnit({
              key: "slave_3",
              name: "Bath",
              available: false,
              supply_air_flow: null,
              extract_air_flow: null,
            }),
          ],
        }),
      ),
    ).toBe(50);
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
        makeHousePayload({ totals_complete: false, max_common_airflow: 0.4, units: [] }),
      ),
    ).toBe(35);
  });

  it("computes quick preset metadata, localized labels, and unanimous active presets", () => {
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

    expect(computeActiveHousePreset(makeHousePayload())).toBe("medium");
    expect(computeActiveHousePreset(makeHousePayload({ configured_unit_count: 0 }))).toBeNull();
    expect(computeActiveHousePreset(makeHousePayload({ gateway_connected: false }))).toBeNull();
    expect(
      computeActiveHousePreset(
        makeHouseWithUnits([
          makeHouseUnit({ key: "slave_2", name: "Living", preset_mode: "high" }),
          makeHouseUnit({ key: "slave_3", name: "Bath", preset_mode: "high" }),
        ]),
      ),
    ).toBe("high");

    // Mixed presets and partial outages never claim a unanimous preset or All Off.
    expect(
      computeActiveHousePreset(
        makeHouseWithUnits([
          makeHouseUnit({ key: "slave_2", name: "Living", preset_mode: "low" }),
          makeHouseUnit({ key: "slave_3", name: "Bath", preset_mode: "high" }),
        ]),
      ),
    ).toBeNull();
    expect(
      computeActiveHousePreset(
        makeHouseWithUnits([
          makeHouseUnit({ key: "slave_2", name: "Living", preset_mode: "low" }),
          makeHouseUnit({ key: "slave_3", name: "Bedroom", available: false }),
          makeHouseUnit({ key: "slave_4", name: "Bath", preset_mode: "low" }),
        ]),
      ),
    ).toBeNull();

    // Genuine All Off (unit-level and zero-flow summary fallback).
    expect(
      computeActiveHousePreset(
        makeHouseWithUnits([
          makeHouseUnit({
            key: "slave_2",
            name: "Living",
            operation_mode: "off",
            supply_air_flow: 0,
            extract_air_flow: 0,
          }),
        ]),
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

  it("excludes intensive, sensor, cross-vent, one-sided, and stale-preset units from active house presets", () => {
    expect(
      computeActiveHousePreset(
        makeHouseWithUnits([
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
        ]),
      ),
    ).toBeNull();
    expect(
      computeActiveHousePreset(
        makeHouseWithUnits(
          [
            makeHouseUnit({
              key: "slave_2",
              name: "Living",
              operation_mode: "humidity_control",
              preset_mode: null,
              supply_air_flow: 0,
              extract_air_flow: 0,
            }),
          ],
          { total_supply_air_flow: 0, total_extract_air_flow: 0 },
        ),
      ),
    ).toBeNull();
    expect(
      computeActiveHousePreset(
        makeHouseWithUnits([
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
        ]),
      ),
    ).toBeNull();
    expect(
      computeActiveHousePreset(
        makeHousePayload({
          units: [],
          total_supply_air_flow: 0,
          total_extract_air_flow: 0,
          active_cross_ventilation: makeActiveCrossVentilation({
            active: true,
            supply_units: ["Living"],
            extract_units: ["Bath"],
            supply_flow: 40,
            extract_flow: 40,
          }),
        }),
      ),
    ).toBeNull();
    expect(
      computeActiveHousePreset(
        makeHouseWithUnits([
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
        ]),
      ),
    ).toBeNull();
    expect(
      computeActiveHousePreset(
        makeHouseWithUnits([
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
        ]),
      ),
    ).toBeNull();
    expect(
      computeActiveHousePreset(
        makeHouseWithUnits([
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
        ]),
      ),
    ).toBeNull();
    expect(
      computeActiveHousePreset(
        makeHouseWithUnits([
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
        ]),
      ),
    ).toBeNull();
  });

  it("collects preset and intensive targets while skipping already-matching units and preserving stale-preset overrides", () => {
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
    // Bus-safety: targeting the already-active preset skips every genuinely matching unit.
    expect(collectPresetModeTargets(base, "medium")).toEqual([]);
    expect(collectPresetModeTargets(base, "low").map((t) => t.entityId)).toEqual([
      "select.slave_2_preset_mode",
      "select.slave_3_preset_mode",
      "select.slave_4_preset_mode",
    ]);

    // Units with stale preset_mode in off, sensor-auto, unbalanced, or intensive modes remain targeted.
    const mixedPresets = makeHouseWithUnits([
      makeHouseUnit({ key: "slave_2", name: "Living", preset_mode: "medium" }),
      makeHouseUnit({
        key: "slave_3",
        name: "Bedroom",
        preset_mode: "medium",
        operation_mode: "off",
        supply_air_flow: 0,
        extract_air_flow: 0,
      }),
      makeHouseUnit({
        key: "slave_4",
        name: "Bath",
        preset_mode: "medium",
        intensive_active: true,
      }),
      makeHouseUnit({
        key: "slave_5",
        name: "Office",
        preset_mode: "medium",
        operation_mode: "automatic",
      }),
      makeHouseUnit({
        key: "slave_6",
        name: "Hall",
        preset_mode: "low",
      }),
    ]);
    expect(collectPresetModeTargets(mixedPresets, "medium").map((t) => t.unitName)).toEqual([
      "Bedroom",
      "Bath",
      "Office",
      "Hall",
    ]);

    expect(collectIntensiveTargets(base, true).map((t) => t.entityId)).toEqual([
      "switch.slave_2_intensive",
      "switch.slave_3_intensive",
      "switch.slave_4_intensive",
    ]);

    const offlineGw = makeHousePayload({ gateway_connected: false });
    expect(collectPresetModeTargets(offlineGw)).toEqual([]);
    expect(collectIntensiveTargets(offlineGw, true)).toEqual([]);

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

    // Whitespace-only IDs are ignored and surrounding whitespace is trimmed.
    const whitespaceIds = makeHouseWithUnits([
      makeHouseUnit({
        key: "slave_2",
        name: "Living",
        preset_mode_entity_id: " select.living_preset ",
        intensive_entity_id: "   ",
      }),
      makeHouseUnit({
        key: "slave_3",
        name: "Bath",
        preset_mode_entity_id: "   ",
        intensive_entity_id: null,
      }),
    ]);
    expect(hasIntensiveCapableUnits(whitespaceIds)).toBe(false);
    expect(collectIntensiveTargets(whitespaceIds, true)).toEqual([]);
    expect(collectPresetModeTargets(whitespaceIds)).toEqual([
      { entityId: "select.living_preset", unitName: "Living" },
    ]);

    // Intensive state classification and smart deduplication (keeping unknown `null` units targeted).
    expect(hasAnyHouseIntensive(base)).toBe(false);
    expect(computeHouseIntensiveState(base)).toMatchObject({
      state: "none",
      activeCount: 0,
      configuredCapableCount: 3,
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
      configuredCapableCount: 3,
      allOnlineActive: false,
    });
    expect(collectIntensiveTargets(partialIntensive, true).map((t) => t.entityId)).toEqual([
      "switch.slave_3_intensive",
      "switch.slave_4_intensive",
    ]);

    const mixedUnknownIntensive = makeHousePayload({
      units: [
        makeHouseUnit({ key: "slave_2", name: "Living", intensive_active: true }),
        makeHouseUnit({ key: "slave_3", name: "Bedroom", intensive_active: false }),
        makeHouseUnit({ key: "slave_4", name: "Bath", intensive_active: null }),
      ],
    });
    expect(collectIntensiveTargets(mixedUnknownIntensive, false).map((t) => t.entityId)).toEqual([
      "switch.slave_2_intensive",
      "switch.slave_4_intensive",
    ]);
    expect(collectIntensiveTargets(mixedUnknownIntensive, true).map((t) => t.entityId)).toEqual([
      "switch.slave_3_intensive",
      "switch.slave_4_intensive",
    ]);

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
      configuredCapableCount: 3,
      allOnlineActive: true,
    });
    expect(
      collectIntensiveTargets(onlineIntensiveOneOffline, false).map((t) => t.entityId),
    ).toEqual(["switch.slave_2_intensive", "switch.slave_4_intensive"]);

    const allIntensive = makeHouseWithUnits([
      makeHouseUnit({ key: "slave_2", name: "Living", intensive_active: true }),
      makeHouseUnit({ key: "slave_3", name: "Bath", intensive_active: true }),
    ]);
    expect(computeHouseIntensiveState(allIntensive).state).toBe("all");
  });

  it("resolves airflow service targets safely across gateway, partial outage, and missing device IDs", () => {
    const base = makeHousePayload();
    expect(resolveHouseAirflowTarget(base)).toEqual({
      target: { device_id: "dev_gateway" },
      targetCount: 3,
    });
    expect(resolveHouseAirflowTarget(makeHousePayload({ gateway_device_id: null }))).toEqual({
      target: { device_id: ["dev_slave_2", "dev_slave_3", "dev_slave_4"] },
      targetCount: 3,
    });
    expect(
      resolveHouseAirflowTarget(
        makeHouseWithUnits(
          [
            makeHouseUnit({ key: "slave_2", name: "Living", device_id: " dev_living " }),
            makeHouseUnit({ key: "slave_3", name: "Bath", device_id: "   " }),
          ],
          { gateway_device_id: "   " },
        ),
      ),
    ).toEqual({
      target: { device_id: ["dev_living"] },
      targetCount: 1,
    });

    // Partial outage targets only online units and never falls back to gateway_device_id.
    expect(
      resolveHouseAirflowTarget(
        makeHousePayload({
          available_unit_count: 2,
          units: [
            makeHouseUnit({ key: "slave_2", name: "Living", available: true }),
            makeHouseUnit({ key: "slave_3", name: "Bedroom", available: false }),
            makeHouseUnit({ key: "slave_4", name: "Bath", available: true }),
          ],
        }),
      ),
    ).toEqual({
      target: { device_id: ["dev_slave_2", "dev_slave_4"] },
      targetCount: 2,
    });
    expect(
      resolveHouseAirflowTarget(
        makeHouseWithUnits(
          [
            makeHouseUnit({ key: "slave_2", name: "Living", available: true, device_id: null }),
            makeHouseUnit({ key: "slave_3", name: "Bath", available: false }),
          ],
          { gateway_device_id: "dev_gateway" },
        ),
      ),
    ).toBeNull();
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

    expect(resolveHouseAirflowTarget(makeHousePayload({ gateway_connected: false }))).toBeNull();
    expect(resolveHouseAirflowTarget(makeHousePayload({ available_unit_count: 0 }))).toBeNull();
    expect(
      resolveHouseAirflowTarget(
        makeHousePayload({ available_unit_count: Number.NaN, configured_unit_count: 3 }),
      ),
    ).toBeNull();
    expect(
      resolveHouseAirflowTarget(
        makeHousePayload({
          gateway_device_id: null,
          units: [makeHouseUnit({ key: "slave_2", name: "Living", device_id: null })],
        }),
      ),
    ).toBeNull();
  });

  it("plans whole-house sensor control, cross-vent sensor return, and explicit sensor mode preservation", () => {
    const plainOnly = makePlainOnlyHousePayload();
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
    expect(collectSensorModeTargets(makeHousePayload({ gateway_connected: false }))).toEqual([]);

    const mixedHouse = makeMixedSensorHousePayload();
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
      computeHouseSensorState(
        makeHouseWithUnits([
          makeHouseUnit({
            key: "slave_2",
            name: "Living",
            available: true,
            operation_mode: "automatic",
          }),
          makeHouseUnit({
            key: "slave_3",
            name: "Bedroom",
            available: false,
            operation_mode: "manual",
          }),
        ]),
      ),
    ).toEqual({
      state: "partial",
      activeCount: 1,
      onlineCapableCount: 1,
      configuredCapableCount: 2,
      allOnlineActive: true,
      allUnitsCapable: true,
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

    const explicitModesHouse = makeHouseWithUnits([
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
    ]);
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

  it("computes card tones, header icon-badge tones, softened status pills, and aggregate write status badges", () => {
    expect(computeHouseCardTone(makeHousePayload())).toBe("green");
    expect(computeHouseIconBadgeTone(makeHousePayload())).toBe("primary");
    expect(computeHouseCardTone(makeHousePayload({ gateway_connected: false }))).toBe("red");
    expect(computeHouseIconBadgeTone(makeHousePayload({ gateway_connected: false }))).toBe("error");
    expect(
      computeHouseCardTone(
        makeHousePayload({ alerts: [makeAlertItem({ code: "err", severity: "error" })] }),
      ),
    ).toBe("red");
    expect(
      computeHouseIconBadgeTone(
        makeHousePayload({ alerts: [makeAlertItem({ code: "err", severity: "error" })] }),
      ),
    ).toBe("error");
    expect(
      computeHouseCardTone(
        makeHousePayload({ alerts: [makeAlertItem({ code: "warn", severity: "warning" })] }),
      ),
    ).toBe("amber");
    expect(
      computeHouseIconBadgeTone(
        makeHousePayload({ alerts: [makeAlertItem({ code: "warn", severity: "warning" })] }),
      ),
    ).toBe("warn");
    expect(computeHouseCardTone(makeHousePayload({ available_unit_count: 2 }))).toBe("amber");
    expect(computeHouseIconBadgeTone(makeHousePayload({ available_unit_count: 2 }))).toBe("warn");
    expect(computeHouseCardTone(makeHousePayload({ write_issue_unit_count: 1 }))).toBe("amber");
    expect(computeHouseIconBadgeTone(makeHousePayload({ write_issue_unit_count: 1 }))).toBe("warn");
    expect(
      computeHouseCardTone(
        makeHousePayload({
          units: [makeHouseUnit({ key: "slave_2", name: "Living", intensive_active: true })],
        }),
      ),
    ).toBe("amber");
    expect(
      computeHouseIconBadgeTone(
        makeHousePayload({
          units: [makeHouseUnit({ key: "slave_2", name: "Living", intensive_active: true })],
        }),
      ),
    ).toBe("intensive");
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
    const cvPayload = makeHousePayload({
      active_cross_ventilation: makeActiveCrossVentilation({
        active: true,
        supply_units: ["Living"],
        extract_units: ["Bath"],
        supply_flow: 40,
        extract_flow: 40,
      }),
    });
    expect(computeHouseCardTone(cvPayload)).toBe("blue");
    expect(computeHouseIconBadgeTone(cvPayload)).toBe("info");
    expect(
      computeHouseCardTone(
        makeHousePayload({ total_supply_air_flow: 0, total_extract_air_flow: 0 }),
      ),
    ).toBe("grey");
    expect(
      computeHouseIconBadgeTone(
        makeHousePayload({ total_supply_air_flow: 0, total_extract_air_flow: 0 }),
      ),
    ).toBe("off");
    // Sensor-controlled unit idling at 0/0 m³/h keeps healthy tone instead of off.
    const idleSensorPayload = makeHouseWithUnits(
      [
        makeHouseUnit({
          key: "slave_2",
          name: "Living",
          operation_mode: "humidity_control",
          supply_air_flow: 0,
          extract_air_flow: 0,
        }),
      ],
      { total_supply_air_flow: 0, total_extract_air_flow: 0 },
    );
    expect(computeHouseCardTone(idleSensorPayload)).toBe("green");
    expect(computeHouseIconBadgeTone(idleSensorPayload)).toBe("primary");

    // Healthy status pill softens to subtle; partial escalates to warn; total outage/offline escalates to error.
    const totalUnitOutage = makeHousePayload({
      gateway_connected: true,
      configured_unit_count: 3,
      available_unit_count: 0,
      alerts: [],
    });
    expect(computeHouseCardTone(totalUnitOutage)).toBe("red");
    expect(computeHouseIconBadgeTone(totalUnitOutage)).toBe("error");
    expect(computeHouseStatusPill(totalUnitOutage, enHouse, enCommon)).toEqual({
      label: "0/3 online",
      tone: "error",
      icon: "mdi:alert-circle-outline",
    });
    expect(computeHouseStatusPill(makeHousePayload(), enHouse, enCommon)).toMatchObject({
      label: "3/3 online",
      tone: "subtle",
    });
    expect(
      computeHouseStatusPill(makeHousePayload({ available_unit_count: 2 }), enHouse, enCommon).tone,
    ).toBe("warn");
    expect(
      computeHouseStatusPill(makeHousePayload({ gateway_connected: false }), enHouse, enCommon)
        .tone,
    ).toBe("error");

    // Write status badges: pending, mismatch, unconfirmed, failed escalation, and non-finite counts.
    expect(computeHouseWriteStatus(makeHousePayload(), enHouse)).toBeNull();
    expect(
      computeHouseWriteStatus(
        makeHousePayload({
          write_issue_unit_count: Number.NaN,
          pending_unit_count: Number.POSITIVE_INFINITY,
        }),
        enHouse,
      ),
    ).toBeNull();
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
      computeHouseWriteStatus(
        makeHousePayload({
          write_issue_unit_count: 2,
          units: [
            makeHouseUnit({
              key: "slave_2",
              name: "Living",
              write_status: "unconfirmed",
              write_status_detail: "Timed out",
            }),
            makeHouseUnit({
              key: "slave_3",
              name: "Bath",
              write_status: "failed",
              write_status_detail: "   ",
            }),
          ],
        }),
        enHouse,
      ),
    ).toEqual({
      kind: "issue",
      tone: "error",
      icon: "mdi:alert-circle-outline",
      label: "2 write issues",
      tooltip: "Living: Timed out · Bath",
    });
    expect(
      computeHouseWriteStatus(makeHousePayload({ write_issue_unit_count: 1, units: [] }), enHouse)
        ?.tooltip,
    ).toBe(enHouse.write_issue_tooltip);
  });

  it("sorts house alerts by severity without mutating input and places unknown severities last", () => {
    const basic = [
      makeAlertItem({ code: "i", severity: "info", title: "I" }),
      makeAlertItem({ code: "w", severity: "warning", title: "W" }),
      makeAlertItem({ code: "e", severity: "error", title: "E" }),
    ];
    expect(sortHouseAlerts(basic).map((a) => a.severity)).toEqual(["error", "warning", "info"]);

    const mixedAlerts: AlertItemPayload[] = [
      makeAlertItem({
        code: "x",
        severity: "unexpected" as AlertItemPayload["severity"],
        title: "X",
      }),
      makeAlertItem({ code: "i", severity: "info", title: "I" }),
      makeAlertItem({ code: "e", severity: "error", title: "E" }),
      makeAlertItem({
        code: "y",
        severity: "other" as AlertItemPayload["severity"],
        title: "Y",
      }),
    ];
    expect(sortHouseAlerts(mixedAlerts).map((a) => a.code)).toEqual(["e", "i", "x", "y"]);
    expect(mixedAlerts.map((a) => a.code)).toEqual(["x", "i", "e", "y"]);
  });

  it("computes effective complete/partial house totals, bidirectional balance gauge geometry, and airflow capacity utilization", () => {
    // Complete totals.
    expect(computeEffectiveHouseTotals(makeHousePayload())).toEqual({
      complete: true,
      partial: false,
      supply: 105,
      extract: 105,
      balance: 0,
      reportingCount: 3,
      totalCount: 3,
    });

    // Partial totals sum reporting online units and exclude offline units.
    const partialPayload = makeHouseWithUnits(
      [
        makeHouseUnit({
          key: "slave_2",
          name: "Living",
          supply_air_flow: 40,
          extract_air_flow: 35,
        }),
        makeHouseUnit({
          key: "slave_3",
          name: "Bedroom",
          available: false,
          supply_air_flow: 50,
          extract_air_flow: 50,
        }),
        makeHouseUnit({ key: "slave_4", name: "Bath", supply_air_flow: 30, extract_air_flow: 30 }),
      ],
      {
        totals_complete: false,
        total_supply_air_flow: null,
        total_extract_air_flow: null,
        total_airflow_balance: null,
        unknown_units: ["Bedroom"],
      },
    );
    expect(computeEffectiveHouseTotals(partialPayload)).toEqual({
      complete: false,
      partial: true,
      supply: 70,
      extract: 65,
      balance: 5,
      reportingCount: 2,
      totalCount: 3,
    });
    expect(computeBalanceGauge(partialPayload, enHouse, enCommon)).toMatchObject({
      known: true,
      direction: "positive",
      deltaValue: "+5",
      directionLabel: "Positive",
    });

    // One-sided partial reading keeps missing side null and balance null.
    const oneSidedPartial = makeHouseWithUnits(
      [
        makeHouseUnit({
          key: "slave_2",
          name: "Living",
          supply_air_flow: 40,
          extract_air_flow: null,
        }),
        makeHouseUnit({
          key: "slave_3",
          name: "Bath",
          available: false,
          supply_air_flow: null,
          extract_air_flow: null,
        }),
      ],
      {
        totals_complete: false,
        total_supply_air_flow: null,
        total_extract_air_flow: null,
        total_airflow_balance: null,
      },
    );
    expect(computeEffectiveHouseTotals(oneSidedPartial)).toEqual({
      complete: false,
      partial: true,
      supply: 40,
      extract: null,
      balance: null,
      reportingCount: 1,
      totalCount: 2,
    });
    expect(computeBalanceGauge(oneSidedPartial, enHouse, enCommon)).toMatchObject({
      known: false,
      deltaValue: "Incomplete",
    });

    // Zero reporting units yield non-partial unknown totals.
    const allUnknown = makeHouseWithUnits(
      [
        makeHouseUnit({
          key: "slave_2",
          name: "Living",
          supply_air_flow: null,
          extract_air_flow: null,
        }),
      ],
      {
        totals_complete: false,
        total_supply_air_flow: null,
        total_extract_air_flow: null,
        total_airflow_balance: null,
      },
    );
    expect(computeEffectiveHouseTotals(allUnknown)).toEqual({
      complete: false,
      partial: false,
      supply: null,
      extract: null,
      balance: null,
      reportingCount: 0,
      totalCount: 1,
    });

    // Balance gauge geometry across balanced, positive, negative, and non-finite inputs.
    expect(computeBalanceGauge(makeHousePayload(), enHouse, enCommon)).toMatchObject({
      known: true,
      direction: "balanced",
      fillWidthPct: 0,
      deltaValue: "0",
    });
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
          total_supply_air_flow: 120,
          total_extract_air_flow: 90,
          total_airflow_balance: 30,
        }),
        enHouse,
        enCommon,
      ),
    ).toMatchObject({
      direction: "positive",
      fillStartPct: 36,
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
    ).toMatchObject({
      direction: "negative",
      fillStartPct: 50,
      deltaValue: "−30",
      directionLabel: "Negative",
    });
    expect(computeBalanceGauge(allUnknown, enHouse, enCommon)).toMatchObject({
      known: false,
      deltaValue: "Incomplete",
      directionLabel: "Incomplete",
    });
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
      fillStartPct: 12,
      fillWidthPct: 38,
      deltaValue: "+30",
    });

    // Capacity utilization across mixed max_airflows, tiny non-zero flows, incomplete, and invalid values.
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
  });

  it("summarizes house filters due soon in EN and DE and always targets Maintenance view", () => {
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
      navigationPath: "maintenance",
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

    // Clamps negative days to 0, ignores NaN, and locale-sorts ties.
    expect(
      computeHouseFilterSoon(
        makeHousePayload({
          units: [
            makeHouseUnit({
              key: "slave_2",
              name: "Bad",
              filter_change_due: false,
              days_until_filter_change: -2,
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
  });

  it("loads, sanitizes, and resolves browser-local cross-ventilation favorites safely", () => {
    expect(houseCrossVentFavoritesStorageKey("entry_1")).toBe(
      "meltem_cross_vent_favorites_v1:entry_1",
    );
    expect(houseCrossVentFavoritesStorageKey("   ")).toBe("meltem_cross_vent_favorites_v1:default");
    expect(houseCrossVentFavoritesStorageKey(null)).toBe("meltem_cross_vent_favorites_v1:default");

    expect(loadHouseCrossVentFavorites("entry_1", null)).toEqual([]);
    // Omitted storage argument reads global localStorage directly.
    window.localStorage.setItem(
      houseCrossVentFavoritesStorageKey("entry_1"),
      JSON.stringify([
        {
          id: "fav_ls",
          name: "Night Flush",
          supply_units: ["slave_2"],
          extract_units: ["slave_4"],
          airflow: 35,
          balance_airflow: true,
        },
      ]),
    );
    expect(loadHouseCrossVentFavorites("entry_1")).toHaveLength(1);
    window.localStorage.clear();
    expect(
      loadHouseCrossVentFavorites("entry_1", {
        getItem: () => {
          throw new Error("denied");
        },
      }),
    ).toEqual([]);
    expect(loadHouseCrossVentFavorites("entry_1", { getItem: () => "{bad json" })).toEqual([]);
    expect(loadHouseCrossVentFavorites("entry_1", { getItem: () => "{}" })).toEqual([]);

    const rawEntries = [
      null,
      { id: "", name: "No ID", supply_units: ["slave_2"], extract_units: ["slave_4"] },
      {
        id: "fav_1",
        name: "  Summer Cooling  ",
        supply_units: ["slave_2", "slave_2", 123, " "],
        extract_units: ["slave_2", "slave_4"],
        airflow: 45,
        balance_airflow: true,
      },
      {
        id: "fav_1",
        name: "Duplicate ID",
        supply_units: ["slave_2"],
        extract_units: ["slave_4"],
      },
      {
        id: "fav_2",
        name: "A".repeat(60),
        supply_units: "slave_3",
        extract_units: "slave_4",
        airflow: 200,
        balance_airflow: false,
      },
      {
        id: "fav_3",
        name: "Default Flow",
        supply_units: ["slave_2"],
        extract_units: ["slave_3"],
        airflow: Number.NaN,
      },
      { id: "fav_4", name: "Four", supply_units: ["slave_2"], extract_units: ["slave_4"] },
      { id: "fav_5", name: "Five", supply_units: ["slave_2"], extract_units: ["slave_4"] },
      {
        id: "fav_6",
        name: "Six (over cap)",
        supply_units: ["slave_2"],
        extract_units: ["slave_4"],
      },
    ];
    const parsed = loadHouseCrossVentFavorites("entry_1", {
      getItem: () => JSON.stringify(rawEntries),
    });
    expect(parsed).toHaveLength(5);
    expect(parsed[0]).toEqual({
      id: "fav_1",
      name: "Summer Cooling",
      supply_units: ["slave_2"],
      extract_units: ["slave_4"],
      airflow: 45,
      balance_airflow: true,
    });
    expect(parsed[1]).toEqual({
      id: "fav_2",
      name: "A".repeat(40),
      supply_units: ["slave_3"],
      extract_units: ["slave_4"],
      airflow: 100,
      balance_airflow: false,
    });
    expect(parsed[2].airflow).toBe(30);
    expect(parsed[2].balance_airflow).toBe(true);

    // Resolution checks: matching by key/name/device_id, offline, frost, overlap, missing unit, and capacity.
    const house = makeHousePayload();
    expect(
      resolveHouseCrossVentFavorite(
        {
          id: "ok_bal",
          name: "Balanced",
          supply_units: ["Living", "dev_slave_3"],
          extract_units: ["slave_4"],
          airflow: 40,
          balance_airflow: true,
        },
        house,
      ),
    ).toEqual({
      canInvoke: true,
      supplyDevices: ["dev_slave_2", "dev_slave_3"],
      extractDevices: ["dev_slave_4"],
      participantCount: 3,
    });

    // Balanced capacity exceeded (2 supply * 60 = 120 > Bath max 100).
    expect(
      resolveHouseCrossVentFavorite(
        {
          id: "over_cap_bal",
          name: "Too high",
          supply_units: ["slave_2", "slave_3"],
          extract_units: ["slave_4"],
          airflow: 60,
          balance_airflow: true,
        },
        house,
      ).canInvoke,
    ).toBe(false);

    // Unbalanced fits when per-unit airflow <= each unit max_airflow, fails when above.
    expect(
      resolveHouseCrossVentFavorite(
        {
          id: "ok_unbal",
          name: "Unbalanced ok",
          supply_units: ["slave_2", "slave_3"],
          extract_units: ["slave_4"],
          airflow: 60,
          balance_airflow: false,
        },
        house,
      ).canInvoke,
    ).toBe(true);
    expect(
      resolveHouseCrossVentFavorite(
        {
          id: "over_unbal",
          name: "Unbalanced over",
          supply_units: ["slave_2"],
          extract_units: ["slave_4"],
          airflow: 98,
          balance_airflow: false,
        },
        makeHouseWithUnits([
          makeHouseUnit({ key: "slave_2", name: "Living", max_airflow: 100 }),
          makeHouseUnit({ key: "slave_4", name: "Bath", max_airflow: 97 }),
        ]),
      ).canInvoke,
    ).toBe(false);

    // Gateway offline, missing unit, overlapping resolved unit, offline unit, missing device_id, frosted unit.
    expect(
      resolveHouseCrossVentFavorite(parsed[0], makeHousePayload({ gateway_connected: false }))
        .canInvoke,
    ).toBe(false);
    expect(
      resolveHouseCrossVentFavorite({ ...parsed[0], extract_units: ["slave_99"] }, house).canInvoke,
    ).toBe(false);
    expect(
      resolveHouseCrossVentFavorite(
        { ...parsed[0], supply_units: ["Living"], extract_units: ["slave_2"] },
        house,
      ).canInvoke,
    ).toBe(false);
    expect(
      resolveHouseCrossVentFavorite(
        parsed[0],
        makeHouseWithUnits([
          makeHouseUnit({ key: "slave_2", name: "Living", available: true }),
          makeHouseUnit({ key: "slave_4", name: "Bath", available: false }),
        ]),
      ).canInvoke,
    ).toBe(false);
    expect(
      resolveHouseCrossVentFavorite(
        parsed[0],
        makeHouseWithUnits([
          makeHouseUnit({ key: "slave_2", name: "Living", device_id: null }),
          makeHouseUnit({ key: "slave_4", name: "Bath" }),
        ]),
      ).canInvoke,
    ).toBe(false);
    expect(
      resolveHouseCrossVentFavorite(
        parsed[0],
        makeHousePayload({
          alerts: [
            makeAlertItem({
              code: "unit_frost",
              severity: "warning",
              unit_key: "slave_4",
              title: "Bath frost",
            }),
          ],
        }),
      ).canInvoke,
    ).toBe(false);
  });

  it("detects house-wide frost protection on online units and blocks only split custom writes", () => {
    const normal = makeHousePayload();
    expect(hasHouseFrostProtectionActive(normal)).toBe(false);
    expect(isHouseFrostSplitBlocked(normal, 60, 20)).toBe(false);
    expect(isHouseFrostSplitBlocked(normal, 40, 40)).toBe(false);

    // Online unit carrying a unit_frost alert blocks split writes while allowing balanced writes.
    const onlineFrost = makeHousePayload({
      alerts: [
        makeAlertItem({
          code: "unit_frost",
          severity: "warning",
          unit_key: "slave_4",
          title: "Bath frost",
        }),
      ],
    });
    expect(hasHouseFrostProtectionActive(onlineFrost)).toBe(true);
    expect(isHouseFrostSplitBlocked(onlineFrost, 60, 20)).toBe(true);
    expect(isHouseFrostSplitBlocked(onlineFrost, 40, 40)).toBe(false);
    expect(isHouseFrostSplitBlocked(onlineFrost, 0, 0)).toBe(false);

    // Offline unit with a stale unit_frost alert does not block writes to healthy online units.
    const offlineOnlyFrost = makeHouseWithUnits(
      [
        makeHouseUnit({ key: "slave_2", name: "Living", available: true }),
        makeHouseUnit({ key: "slave_4", name: "Bath", available: false }),
      ],
      {
        alerts: [
          makeAlertItem({
            code: "unit_frost",
            severity: "warning",
            unit_key: "slave_4",
            title: "Bath frost",
          }),
        ],
      },
    );
    expect(hasHouseFrostProtectionActive(offlineOnlyFrost)).toBe(false);
    expect(isHouseFrostSplitBlocked(offlineOnlyFrost, 60, 20)).toBe(false);

    // Explicit frost_protection_active property on an online unit also activates the guard.
    const explicitFrostUnit = {
      ...makeHouseUnit({ key: "slave_2", name: "Living", available: true }),
      frost_protection_active: true,
    };
    const explicitFrost = makeHouseWithUnits([explicitFrostUnit]);
    expect(hasHouseFrostProtectionActive(explicitFrost)).toBe(true);
    expect(isHouseFrostSplitBlocked(explicitFrost, 70, 30)).toBe(true);

    // Unit-less gateway frost alert blocks split writes whenever at least one unit is online.
    const unitlessFrost = makeHousePayload({
      alerts: [
        makeAlertItem({
          code: "unit_frost",
          severity: "warning",
          unit_key: null,
          title: "Frost active",
        }),
      ],
    });
    expect(hasHouseFrostProtectionActive(unitlessFrost)).toBe(true);

    // Disconnected gateway returns false (controls are already disabled by gateway state).
    expect(
      hasHouseFrostProtectionActive(
        makeHousePayload({
          gateway_connected: false,
          alerts: onlineFrost.alerts,
        }),
      ),
    ).toBe(false);
  });

  it("maps DIN 1946-6 ventilation levels to semantic tones, icons, and localized labels", () => {
    expect(dinLevelTone("below_moisture_protection")).toBe("warn");
    expect(dinLevelTone("moisture_protection")).toBe("neutral");
    expect(dinLevelTone("reduced")).toBe("info");
    expect(dinLevelTone("nominal")).toBe("ok");
    expect(dinLevelTone("intensive")).toBe("ok");
    expect(dinLevelTone(null)).toBe("neutral");

    expect(dinLevelIcon("below_moisture_protection")).toBe("mdi:water-alert-outline");
    expect(dinLevelIcon("moisture_protection")).toBe("mdi:water-check-outline");
    expect(dinLevelIcon("reduced")).toBe("mdi:fan-chevron-down");
    expect(dinLevelIcon("nominal")).toBe("mdi:fan");
    expect(dinLevelIcon("intensive")).toBe("mdi:fan-chevron-up");
    expect(dinLevelIcon(null)).toBe("mdi:clock-outline");

    expect(dinLevelLabel("below_moisture_protection", enHouse, enCommon)).toBe(
      "Below moisture protection",
    );
    expect(dinLevelLabel("moisture_protection", enHouse, enCommon)).toBe("Moisture protection");
    expect(dinLevelLabel("reduced", enHouse, enCommon)).toBe("Reduced");
    expect(dinLevelLabel("nominal", enHouse, enCommon)).toBe("Nominal");
    expect(dinLevelLabel("intensive", enHouse, enCommon)).toBe("Intensive");
    expect(dinLevelLabel(null, enHouse, enCommon)).toBe("Waiting");

    expect(dinLevelLabel("nominal", deHouse, deCommon)).toBe("Nennlüftung");
    expect(dinLevelLabel(null, deHouse, deCommon)).toBe("Wartet");
  });

  it("computes DIN 1946-6 coverage readouts, clamping, FL fallback, and unknown states", () => {
    const nominalEn = computeDinCoverage(makeVentilationConcept(), enHouse, "en");
    expect(nominalEn).toEqual({
      basis: "nominal",
      rawPct: 87.4,
      label: "87% of nominal",
      progressValue: 87,
      progressMax: 100,
    });

    const nominalOverDe = computeDinCoverage(
      makeVentilationConcept({ nominal_coverage_pct: 132.6 }),
      deHouse,
      "de",
    );
    expect(nominalOverDe).toEqual({
      basis: "nominal",
      rawPct: 132.6,
      label: "133\u00a0% Nennlüftung",
      progressValue: 100,
      progressMax: 100,
    });

    const nominalNeg = computeDinCoverage(
      makeVentilationConcept({ nominal_coverage_pct: -4 }),
      enHouse,
      "en",
    );
    expect(nominalNeg.rawPct).toBe(0);
    expect(nominalNeg.progressValue).toBe(0);

    const flFallbackEn = computeDinCoverage(
      makeVentilationConcept({
        nominal_coverage_pct: null,
        moisture_protection_coverage_pct: 92.6,
      }),
      enHouse,
      "en",
    );
    expect(flFallbackEn).toEqual({
      basis: "fl",
      rawPct: 92.6,
      label: "93% of moisture protection",
      progressValue: 93,
      progressMax: 100,
    });

    const flOverDe = computeDinCoverage(
      makeVentilationConcept({
        nominal_coverage_pct: Number.NaN,
        moisture_protection_coverage_pct: 185,
      }),
      deHouse,
      "de",
    );
    expect(flOverDe).toEqual({
      basis: "fl",
      rawPct: 185,
      label: "185\u00a0% Feuchteschutz",
      progressValue: 100,
      progressMax: 100,
    });

    const flNeg = computeDinCoverage(
      makeVentilationConcept({
        nominal_coverage_pct: null,
        moisture_protection_coverage_pct: -10,
      }),
      enHouse,
      "en",
    );
    expect(flNeg.rawPct).toBe(0);
    expect(flNeg.progressValue).toBe(0);

    const missing = computeDinCoverage(
      makeVentilationConcept({
        nominal_coverage_pct: null,
        moisture_protection_coverage_pct: null,
      }),
      enHouse,
      "en",
    );
    expect(missing).toEqual({
      basis: null,
      rawPct: null,
      label: null,
      progressValue: null,
      progressMax: 100,
    });
  });

  it("builds DIN 1946-6 target stages, source labels, under-ventilation banners, room ACH items, and entity IDs", () => {
    const stagesEn = buildDinTargetStages(makeVentilationConcept(), enHouse, enCommon, "en");
    expect(
      stagesEn.map((s) => [s.code, s.formattedAirflow, s.airflowM3h, s.isReached, s.isCurrent]),
    ).toEqual([
      ["FL", "36\u00a0m³/h", 36.1, true, false],
      ["RL", "84\u00a0m³/h", 84.1, true, true],
      ["NL", "120\u00a0m³/h", 120.2, false, false],
      ["IL", "156\u00a0m³/h", 156.3, false, false],
    ]);
    expect(stagesEn.every((s) => s.description.length > 10)).toBe(true);

    // Whole-number display rounding preserves exact unrounded threshold comparisons (120 < 120.2 -> not reached).
    const stagesBoundary = buildDinTargetStages(
      makeVentilationConcept({
        moisture_protection_m3h: 39.8,
        reduced_m3h: 93,
        nominal_m3h: 132.8,
        intensive_m3h: 172.6,
        current_airflow_m3h: 132,
        level_reached: "reduced",
      }),
      enHouse,
      enCommon,
      "en",
    );
    expect(
      stagesBoundary.map((s) => [s.code, s.formattedAirflow, s.airflowM3h, s.isReached]),
    ).toEqual([
      ["FL", "40\u00a0m³/h", 39.8, true],
      ["RL", "93\u00a0m³/h", 93, true],
      ["NL", "133\u00a0m³/h", 132.8, false],
      ["IL", "173\u00a0m³/h", 172.6, false],
    ]);

    const stagesPartialDe = buildDinTargetStages(
      makeVentilationConcept({
        moisture_protection_m3h: 40,
        reduced_m3h: null,
        nominal_m3h: 120.4,
        intensive_m3h: -5,
        current_airflow_m3h: 20,
        level_reached: "below_moisture_protection",
      }),
      deHouse,
      deCommon,
      "de",
    );
    expect(
      stagesPartialDe.map((s) => [s.code, s.formattedAirflow, s.isReached, s.isCurrent]),
    ).toEqual([
      ["FL", "40\u00a0m³/h", false, false],
      ["NL", "120\u00a0m³/h", false, false],
    ]);

    expect(formatDinSourceLabel(makeVentilationConcept(), enHouse, "en")).toBe(
      "DIN 1946-6 area formula (120 m²)",
    );
    expect(
      formatDinSourceLabel(
        makeVentilationConcept({ source: "din_formula", living_area_m2: 124.5 }),
        deHouse,
        "de",
      ),
    ).toBe("DIN-1946-6-Flächenformel (124,5\u00a0m²)");
    expect(
      formatDinSourceLabel(
        makeVentilationConcept({ source: "planner", living_area_m2: null }),
        enHouse,
        "en",
      ),
    ).toBe("Custom planner values");
    expect(
      formatDinSourceLabel(
        makeVentilationConcept({ source: "mixed", living_area_m2: 95 }),
        enHouse,
        "en",
      ),
    ).toBe("DIN 1946-6 (95 m²) + planner overrides");
    expect(
      formatDinSourceLabel(
        makeVentilationConcept({ source: "mixed", living_area_m2: null }),
        enHouse,
        "en",
      ),
    ).toBe("DIN 1946-6 (— m²) + planner overrides");

    expect(formatDinUnderVentBanner(makeVentilationConcept(), enHouse, "en")).toBeNull();
    expect(
      formatDinUnderVentBanner(
        makeVentilationConcept({
          under_ventilation_hint: true,
          below_moisture_protection_hours: null,
        }),
        enHouse,
        "en",
      ),
    ).toBeNull();
    expect(
      formatDinUnderVentBanner(
        makeVentilationConcept({
          under_ventilation_hint: true,
          below_moisture_protection_hours: -1,
        }),
        enHouse,
        "en",
      ),
    ).toBeNull();
    expect(
      formatDinUnderVentBanner(
        makeVentilationConcept({
          under_ventilation_hint: true,
          below_moisture_protection_hours: 6,
        }),
        enHouse,
        "en",
      ),
    ).toBe(
      "Below moisture protection for 6 h — consider raising ventilation to prevent moisture buildup.",
    );
    expect(
      formatDinUnderVentBanner(
        makeVentilationConcept({
          under_ventilation_hint: true,
          below_moisture_protection_hours: 4.5,
        }),
        deHouse,
        "de",
      ),
    ).toBe(
      "Seit 4,5\u00a0Std. unter Feuchteschutz – Lüftung ggf. erhöhen, um Feuchteschäden vorzubeugen.",
    );

    const achUnits = [
      makeHouseUnit({
        key: "slave_2",
        name: "Living",
        air_change_rate: 0.45,
        air_change_rate_entity_id: " sensor.living_ach ",
      }),
      makeHouseUnit({ key: "slave_3", name: "Bedroom", air_change_rate: null }),
      makeHouseUnit({
        key: "slave_4",
        name: "Bath",
        air_change_rate: 0,
        air_change_rate_entity_id: "   ",
      }),
      makeHouseUnit({ key: "slave_5", name: "Bad", air_change_rate: -0.2 }),
      makeHouseUnit({ key: "slave_6", name: "NaN", air_change_rate: Number.NaN }),
    ];
    expect(collectRoomAirChangeRates(achUnits, "en")).toEqual([
      {
        key: "slave_2",
        name: "Living",
        rate: 0.45,
        band: "nominal",
        formattedRate: "0.45\u00a0h⁻¹",
        label: "Living: 0.45\u00a0h⁻¹",
        navigationPath: "room-slave_2",
        entityId: "sensor.living_ach",
      },
      {
        key: "slave_4",
        name: "Bath",
        rate: 0,
        band: "off",
        formattedRate: "0.00\u00a0h⁻¹",
        label: "Bath: 0.00\u00a0h⁻¹",
        navigationPath: "room-slave_4",
        entityId: null,
      },
    ]);
    expect(collectRoomAirChangeRates([achUnits[0]], "de")[0].label).toBe("Living: 0,45\u00a0h⁻¹");

    expect(classifyRoomAirChangeRate(0)).toBe("off");
    expect(classifyRoomAirChangeRate(0.18)).toBe("low");
    expect(classifyRoomAirChangeRate(0.33)).toBe("reduced");
    expect(classifyRoomAirChangeRate(0.5)).toBe("nominal");
    expect(classifyRoomAirChangeRate(0.8)).toBe("nominal");
    expect(classifyRoomAirChangeRate(1.0)).toBe("high");
    expect(roomAirChangeBandIcon("off")).toBe("mdi:minus-circle-outline");
    expect(roomAirChangeBandIcon("low")).toBe("mdi:arrow-down-circle-outline");
    expect(roomAirChangeBandIcon("reduced")).toBe("mdi:chevron-down-circle-outline");
    expect(roomAirChangeBandIcon("nominal")).toBe("mdi:check-circle-outline");
    expect(roomAirChangeBandIcon("high")).toBe("mdi:arrow-up-circle-outline");
    expect(roomAirChangeBandLabel("nominal", deHouse)).toContain("Zielbereich");
    expect(roomAirChangeBandLabel("high", enHouse)).toContain("Elevated");

    const sixUnitHouse = makeHousePayload({
      configured_unit_count: 6,
      available_unit_count: 6,
      max_common_airflow: 100,
      units: Array.from({ length: 6 }, (_, i) =>
        makeHouseUnit({
          key: `slave_${i + 2}`,
          name: `Room ${i + 1}`,
          device_id: `dev_${i + 2}`,
          available: true,
        }),
      ),
    });
    expect(planDinStageAirflow(sixUnitHouse, 39.8)).toEqual({
      perUnitM3h: 10,
      totalM3h: 60,
      targetCount: 6,
      configuredCount: 6,
      partial: false,
      reachesTarget: true,
      capped: false,
    });
    expect(planDinStageAirflow(sixUnitHouse, 132.8)).toEqual({
      perUnitM3h: 24,
      totalM3h: 144,
      targetCount: 6,
      configuredCount: 6,
      partial: false,
      reachesTarget: true,
      capped: false,
    });
    expect(planDinStageAirflow(sixUnitHouse, 700)).toEqual({
      perUnitM3h: 100,
      totalM3h: 600,
      targetCount: 6,
      configuredCount: 6,
      partial: false,
      reachesTarget: false,
      capped: true,
    });
    // M-WRG-S units (max_airflow 97) enforce a 15 m³/h minimum operating floor.
    const mWrgSHouse = makeHousePayload({
      configured_unit_count: 6,
      available_unit_count: 6,
      max_common_airflow: 97,
      units: Array.from({ length: 6 }, (_, i) =>
        makeHouseUnit({
          key: `slave_${i + 2}`,
          name: `Room ${i + 1}`,
          device_id: `dev_${i + 2}`,
          max_airflow: 97,
          available: true,
        }),
      ),
    });
    expect(planDinStageAirflow(mWrgSHouse, 40)).toEqual({
      perUnitM3h: 15,
      totalM3h: 90,
      targetCount: 6,
      configuredCount: 6,
      partial: false,
      reachesTarget: true,
      capped: false,
    });
    expect(planDinStageAirflow(makeHousePayload({ gateway_connected: false }), 100)).toBeNull();

    // Backend saved_favorites takes precedence over localStorage fallback.
    const backendFavs = resolveHouseCrossVentFavorites(
      makeHousePayload({
        saved_favorites: [
          {
            id: "ha_1",
            name: "Evening Flush",
            supply_rooms: ["slave_2"],
            extract_rooms: ["slave_4"],
            flow: 45,
            created_at: "2026-12-22T20:00:00Z",
          },
        ],
      }),
      null,
    );
    expect(backendFavs.fromBackend).toBe(true);
    expect(backendFavs.favorites).toEqual([
      {
        id: "ha_1",
        name: "Evening Flush",
        supply_units: ["slave_2"],
        extract_units: ["slave_4"],
        airflow: 45,
        balance_airflow: true,
      },
    ]);

    // Sub-target coverage (current < target) never rounds up to a misleading 100%.
    const subTarget = computeDinCoverage(
      makeVentilationConcept({
        current_airflow_m3h: 119,
        nominal_m3h: 120,
        nominal_coverage_pct: 99.6,
      }),
      enHouse,
      "en",
    );
    expect(subTarget.label).toBe("99% of nominal");
    expect(subTarget.progressValue).toBe(99);

    // Multiple unit_frost alerts collapse into one consolidated frost warning banner.
    const groupedAlerts = deduplicateHouseFrostAlerts(
      [
        makeAlertItem({
          code: "unit_frost",
          severity: "warning",
          unit_key: "slave_2",
          title: "Living: Frost protection active",
          detail: "One-sided paused.",
        }),
        makeAlertItem({
          code: "unit_frost",
          severity: "warning",
          unit_key: "slave_3",
          title: "Bedroom: Frost protection active",
          detail: "One-sided paused.",
        }),
      ],
      [
        makeHouseUnit({ key: "slave_2", name: "Living" }),
        makeHouseUnit({ key: "slave_3", name: "Bedroom" }),
      ],
      "en",
    );
    expect(groupedAlerts).toHaveLength(1);
    expect(groupedAlerts[0].title).toBe("Frost protection active (2 rooms)");
    expect(groupedAlerts[0].detail).toContain("Living, Bedroom");

    expect(resolveDinEntityId(makeVentilationConcept())).toBe(
      "sensor.meltem_gateway_din_ventilation_coverage",
    );
    expect(resolveDinEntityId(makeVentilationConcept({ entity_id: "  sensor.din_custom  " }))).toBe(
      "sensor.din_custom",
    );
    expect(resolveDinEntityId(makeVentilationConcept({ entity_id: "   " }))).toBeNull();
    expect(resolveDinEntityId(makeVentilationConcept({ entity_id: null }))).toBeNull();
  });

  it("computes 4-segment DIN stage fills, target ratio labels, and whole-house air change summaries", () => {
    // Standard 4-stage ramp: 135 m³/h across FL=52.5, RL=122.6, NL=175.2, IL=227.7 -> [100, 100, 24, 0].
    expect(
      dinStageSegmentFills(
        makeVentilationConcept({
          moisture_protection_m3h: 52.5,
          reduced_m3h: 122.6,
          nominal_m3h: 175.2,
          intensive_m3h: 227.7,
          current_airflow_m3h: 135,
        }),
      ),
    ).toEqual([100, 100, 24, 0]);

    // Below FL, exact boundaries, and above IL.
    expect(
      dinStageSegmentFills(
        makeVentilationConcept({
          moisture_protection_m3h: 50,
          reduced_m3h: 100,
          nominal_m3h: 150,
          intensive_m3h: 200,
          current_airflow_m3h: 25,
        }),
      ),
    ).toEqual([50, 0, 0, 0]);
    expect(
      dinStageSegmentFills(
        makeVentilationConcept({
          moisture_protection_m3h: 50,
          reduced_m3h: 100,
          nominal_m3h: 150,
          intensive_m3h: 200,
          current_airflow_m3h: 240,
        }),
      ),
    ).toEqual([100, 100, 100, 100]);

    // Null, zero, negative, or non-finite current flow returns all zeros.
    expect(dinStageSegmentFills(makeVentilationConcept({ current_airflow_m3h: null }))).toEqual([
      0, 0, 0, 0,
    ]);
    expect(dinStageSegmentFills(makeVentilationConcept({ current_airflow_m3h: 0 }))).toEqual([
      0, 0, 0, 0,
    ]);
    expect(dinStageSegmentFills(makeVentilationConcept({ current_airflow_m3h: -10 }))).toEqual([
      0, 0, 0, 0,
    ]);
    expect(
      dinStageSegmentFills(makeVentilationConcept({ current_airflow_m3h: Number.NaN })),
    ).toEqual([0, 0, 0, 0]);

    // Missing/null intermediate planner thresholds and non-increasing thresholds degrade gracefully.
    expect(
      dinStageSegmentFills(
        makeVentilationConcept({
          moisture_protection_m3h: 45,
          reduced_m3h: null,
          nominal_m3h: 120,
          intensive_m3h: null,
          current_airflow_m3h: 82.5,
        }),
      ),
    ).toEqual([100, 0, 50, 0]);
    expect(
      dinStageSegmentFills(
        makeVentilationConcept({
          moisture_protection_m3h: 60,
          reduced_m3h: 60,
          nominal_m3h: 50,
          intensive_m3h: -5,
          current_airflow_m3h: 55,
        }),
      ),
    ).toEqual([92, 0, 100, 0]);

    // Target ratio formatting in EN/DE, fallback without nominal target, and null current flow.
    expect(
      formatDinTargetRatio(
        makeVentilationConcept({ current_airflow_m3h: 105, nominal_m3h: 120.2 }),
        enHouse,
        enCommon,
        "en",
      ),
    ).toBe("105\u00a0m³/h / nominal target 120\u00a0m³/h");
    expect(
      formatDinTargetRatio(
        makeVentilationConcept({ current_airflow_m3h: 135, nominal_m3h: 175.2 }),
        deHouse,
        deCommon,
        "de",
      ),
    ).toBe("135\u00a0m³/h / Ziel Nennlüftung 175\u00a0m³/h");
    expect(
      formatDinTargetRatio(
        makeVentilationConcept({ current_airflow_m3h: 50, nominal_m3h: null }),
        enHouse,
        enCommon,
        "en",
      ),
    ).toBe("50\u00a0m³/h");
    expect(
      formatDinTargetRatio(
        makeVentilationConcept({ current_airflow_m3h: null }),
        enHouse,
        enCommon,
        "en",
      ),
    ).toBeNull();

    // Whole-house air change summary and tooltip across EN/DE, missing flow, and invalid numbers.
    expect(formatDinHouseAirChange(makeVentilationConcept(), enHouse, "en")).toBeNull();
    expect(
      formatDinHouseAirChange(
        makeVentilationConcept({
          house_air_change_rate: 0.48,
          total_room_volume_m3: 280,
          current_airflow_m3h: 135,
        }),
        enHouse,
        "en",
      ),
    ).toEqual({
      label: "Total: 0.48 h⁻¹ (280 m³ room vol.)",
      tooltip: "135 m³/h across 280 m³ configured room volume.",
    });
    expect(
      formatDinHouseAirChange(
        makeVentilationConcept({
          house_air_change_rate: 0.48,
          total_room_volume_m3: 280.5,
          current_airflow_m3h: 135,
        }),
        deHouse,
        "de",
      ),
    ).toEqual({
      label: "Gesamt: 0,48\u00a0h⁻¹ (280,5\u00a0m³ Raumvol.)",
      tooltip: "135\u00a0m³/h bezogen auf 280,5\u00a0m³ konfigurierte Raumvolumina.",
    });
    expect(
      formatDinHouseAirChange(
        makeVentilationConcept({
          house_air_change_rate: 0.48,
          total_room_volume_m3: 280,
          current_airflow_m3h: null,
        }),
        enHouse,
        "en",
      ),
    ).toEqual({
      label: "Total: 0.48 h⁻¹ (280 m³ room vol.)",
      tooltip: null,
    });
    expect(
      formatDinHouseAirChange(
        makeVentilationConcept({ house_air_change_rate: -0.1, total_room_volume_m3: 280 }),
        enHouse,
        "en",
      ),
    ).toBeNull();
    expect(
      formatDinHouseAirChange(
        makeVentilationConcept({ house_air_change_rate: 0.5, total_room_volume_m3: 0 }),
        enHouse,
        "en",
      ),
    ).toBeNull();
  });

  it("treats active app programs in 0/0 pauses as automated rather than All off while keeping sensor control sensor-only", () => {
    for (const mode of [
      "humidity_control",
      "co2_control",
      "automatic",
      "interval",
      "temperature_program",
      "night_ventilation",
      " interval ",
    ]) {
      expect(isAutomatedOperationMode(mode)).toBe(true);
    }
    for (const mode of [
      "manual",
      "off",
      "unbalanced",
      "inactive",
      "__proto__",
      "constructor",
      "toString",
      "",
      null,
      undefined,
    ]) {
      expect(isAutomatedOperationMode(mode)).toBe(false);
    }
    for (const appMode of ["interval", "temperature_program", "night_ventilation"] as const) {
      expect(isSensorControlledOperationMode(appMode)).toBe(false);

      const pausedHouse = makeHouseWithUnits(
        [
          makeHouseUnit({
            key: "slave_2",
            name: "Living",
            operation_mode: appMode,
            preset_mode: "medium",
            supply_air_flow: 0,
            extract_air_flow: 0,
          }),
        ],
        { total_supply_air_flow: 0, total_extract_air_flow: 0, total_airflow_balance: 0 },
      );

      // Pause phase at 0/0 must NOT report "off" (All off), grey tone, or off badge.
      expect(computeActiveHousePreset(pausedHouse)).toBeNull();
      expect(computeHouseCardTone(pausedHouse)).toBe("green");
      expect(computeHouseIconBadgeTone(pausedHouse)).toBe("primary");

      // Active app program running with a stale preset_mode must neither claim that preset nor skip targeting.
      const runningHouse = makeHouseWithUnits([
        makeHouseUnit({
          key: "slave_2",
          name: "Living",
          operation_mode: appMode,
          preset_mode: "medium",
          supply_air_flow: 30,
          extract_air_flow: 30,
        }),
      ]);
      expect(computeActiveHousePreset(runningHouse)).toBeNull();
      expect(collectPresetModeTargets(runningHouse, "medium")).toEqual([
        { entityId: "select.slave_2_preset_mode", unitName: "Living" },
      ]);

      // Whole-house sensor state stays strictly sensor-controlled (excludes local app programs).
      expect(computeHouseSensorState(runningHouse)).toMatchObject({
        state: "none",
        activeCount: 0,
        onlineCapableCount: 1,
      });
    }
  });

  it("handles startup initializing states calmly while preserving real offline and gateway-disconnect escalation", () => {
    const readyUnit = makeHouseUnit({
      key: "slave_2",
      name: "Living",
      available: true,
      initializing: false,
      supply_air_flow: 30,
      extract_air_flow: 30,
    });
    const initUnitA = makeHouseUnit({
      key: "slave_3",
      name: "Bath",
      available: false,
      initializing: true,
      supply_air_flow: null,
      extract_air_flow: null,
    });
    const initUnitB = makeHouseUnit({
      key: "slave_4",
      name: "Office",
      available: false,
      initializing: true,
      supply_air_flow: null,
      extract_air_flow: null,
    });
    const offlineUnit = makeHouseUnit({
      key: "slave_5",
      name: "Kids",
      available: false,
      initializing: false,
      supply_air_flow: null,
      extract_air_flow: null,
    });

    // 1. Calm startup with 1/3 ready and 2 initializing.
    const partialInit = makeHousePayload({
      gateway_connected: true,
      initializing: true,
      configured_unit_count: 3,
      available_unit_count: 1,
      totals_complete: false,
      total_supply_air_flow: null,
      total_extract_air_flow: null,
      total_airflow_balance: null,
      unknown_units: ["Bath", "Office"],
      units: [readyUnit, initUnitA, initUnitB],
    });
    expect(hasGenuinelyOfflineHouseUnit(partialInit)).toBe(false);
    expect(isHouseInitializingCalmly(partialInit)).toBe(true);
    expect(areMissingTotalsInitializingOnly(partialInit)).toBe(true);
    expect(computeHouseCardTone(partialInit)).toBe("grey");
    expect(computeHouseIconBadgeTone(partialInit)).toBe("off");
    expect(computeHouseStatusPill(partialInit, enHouse, enCommon)).toEqual({
      label: "1/3 ready",
      tone: "muted",
      icon: "mdi:progress-clock",
    });
    expect(computeHouseStatusPill(partialInit, deHouse, deCommon)).toEqual({
      label: "1/3 bereit",
      tone: "muted",
      icon: "mdi:progress-clock",
    });

    // 2. Calm startup with 0/2 ready (all units still initializing): never red/error.
    const zeroReadyInit = makeHousePayload({
      gateway_connected: true,
      initializing: true,
      configured_unit_count: 2,
      available_unit_count: 0,
      totals_complete: false,
      total_supply_air_flow: null,
      total_extract_air_flow: null,
      total_airflow_balance: null,
      unknown_units: ["Bath", "Office"],
      units: [initUnitA, initUnitB],
    });
    expect(computeHouseCardTone(zeroReadyInit)).toBe("grey");
    expect(computeHouseIconBadgeTone(zeroReadyInit)).toBe("off");
    expect(computeHouseStatusPill(zeroReadyInit, enHouse, enCommon)).toEqual({
      label: "0/2 ready",
      tone: "muted",
      icon: "mdi:progress-clock",
    });
    expect(computeBalanceGauge(zeroReadyInit, enHouse, enCommon)).toMatchObject({
      known: false,
      deltaValue: "Initializing…",
      directionLabel: "Initializing…",
    });

    // 3. Mixed startup (1 initializing + 1 genuinely offline) escalates to warn/units_online.
    const mixedOffline = makeHousePayload({
      gateway_connected: true,
      initializing: true,
      configured_unit_count: 3,
      available_unit_count: 1,
      totals_complete: false,
      total_supply_air_flow: null,
      total_extract_air_flow: null,
      total_airflow_balance: null,
      unknown_units: ["Bath", "Kids"],
      units: [readyUnit, initUnitA, offlineUnit],
    });
    expect(hasGenuinelyOfflineHouseUnit(mixedOffline)).toBe(true);
    expect(isHouseInitializingCalmly(mixedOffline)).toBe(false);
    expect(areMissingTotalsInitializingOnly(mixedOffline)).toBe(false);
    expect(computeHouseCardTone(mixedOffline)).toBe("amber");
    expect(computeHouseIconBadgeTone(mixedOffline)).toBe("warn");
    expect(computeHouseStatusPill(mixedOffline, enHouse, enCommon)).toEqual({
      label: "1/3 online",
      tone: "warn",
      icon: "mdi:alert-outline",
    });

    // 4. Non-initializing unit missing flow prevents initializing-only classification.
    const missingFlowOnReady = makeHousePayload({
      gateway_connected: true,
      initializing: true,
      configured_unit_count: 2,
      available_unit_count: 1,
      totals_complete: false,
      total_supply_air_flow: null,
      total_extract_air_flow: null,
      total_airflow_balance: null,
      unknown_units: ["Living", "Bath"],
      units: [
        makeHouseUnit({
          ...readyUnit,
          supply_air_flow: null,
          extract_air_flow: null,
        }),
        initUnitA,
      ],
    });
    expect(areMissingTotalsInitializingOnly(missingFlowOnReady)).toBe(false);
    expect(computeHouseCardTone(missingFlowOnReady)).toBe("amber");
    expect(computeHouseIconBadgeTone(missingFlowOnReady)).toBe("warn");

    // 5. Unknown unit name outside initializing set prevents initializing-only classification.
    const foreignUnknownName = makeHousePayload({
      ...partialInit,
      unknown_units: ["Bath", "UnknownRoom"],
    });
    expect(areMissingTotalsInitializingOnly(foreignUnknownName)).toBe(false);

    // 6. Gateway disconnect ALWAYS overrides initializing.
    const gwOfflineInit = makeHousePayload({
      ...zeroReadyInit,
      gateway_connected: false,
    });
    expect(isHouseInitializingCalmly(gwOfflineInit)).toBe(false);
    expect(areMissingTotalsInitializingOnly(gwOfflineInit)).toBe(false);
    expect(computeHouseCardTone(gwOfflineInit)).toBe("red");
    expect(computeHouseIconBadgeTone(gwOfflineInit)).toBe("error");
    expect(computeHouseStatusPill(gwOfflineInit, enHouse, enCommon)).toEqual({
      label: "Gateway offline",
      tone: "error",
      icon: "mdi:lan-disconnect",
    });

    // 7. When all units are already available even with initializing=true, header stays subtle online.
    const allReadyStillFlagged = makeHousePayload({
      gateway_connected: true,
      initializing: true,
      configured_unit_count: 1,
      available_unit_count: 1,
      units: [readyUnit],
    });
    expect(computeHouseStatusPill(allReadyStillFlagged, enHouse, enCommon)).toEqual({
      label: "1/1 online",
      tone: "subtle",
      icon: "mdi:check-circle-outline",
    });
    expect(areMissingTotalsInitializingOnly(allReadyStillFlagged)).toBe(false);

    // 8. Available unit still warming its flow group (supply/extract null, initializing=true) stays calm.
    const availableFlowWarming = makeHousePayload({
      gateway_connected: true,
      initializing: true,
      configured_unit_count: 2,
      available_unit_count: 2,
      totals_complete: false,
      total_supply_air_flow: null,
      total_extract_air_flow: null,
      total_airflow_balance: null,
      unknown_units: ["Bath"],
      units: [
        readyUnit,
        makeHouseUnit({
          key: "slave_3",
          name: "Bath",
          available: true,
          initializing: true,
          supply_air_flow: null,
          extract_air_flow: null,
        }),
      ],
    });
    expect(areMissingTotalsInitializingOnly(availableFlowWarming)).toBe(true);
    expect(computeHouseCardTone(availableFlowWarming)).toBe("grey");
    expect(computeHouseIconBadgeTone(availableFlowWarming)).toBe("off");
  });

  it("computes whole-house local program mode capability, state, labels, and deduplicated targets", () => {
    expect(HOUSE_PROGRAM_MODES.map((m) => m.id)).toEqual([
      "interval",
      "temperature_program",
      "night_ventilation",
    ]);
    expect(houseProgramModeLabel("interval", enCommon)).toBe("Interval");
    expect(houseProgramModeLabel("temperature_program", enCommon)).toBe("Temp. program");
    expect(houseProgramModeLabel("night_ventilation", enCommon)).toBe("Night ventilation");

    const mixedHouse = makeHousePayload({
      configured_unit_count: 3,
      available_unit_count: 2,
      units: [
        makeHouseUnit({
          key: "slave_2",
          name: "Living",
          operation_mode: "temperature_program",
        }),
        makeHouseUnit({
          key: "slave_3",
          name: "Bath",
          operation_mode: "manual",
          default_sensor_mode: null,
          operation_mode_options: ["inactive", "interval", "night_ventilation"],
        }),
        makeHouseUnit({
          key: "slave_4",
          name: "Office",
          available: false,
          operation_mode: "manual",
        }),
      ],
    });
    expect(hasProgramModeCapableUnits(mixedHouse, "temperature_program")).toBe(true);
    expect(computeHouseProgramModeState(mixedHouse, "temperature_program")).toEqual({
      state: "partial",
      activeCount: 1,
      onlineCapableCount: 1,
      configuredCapableCount: 2,
      allOnlineActive: true,
      allUnitsCapable: false,
    });
    expect(collectProgramModeTargets(mixedHouse, "temperature_program")).toEqual([]);
    expect(collectProgramModeTargets(mixedHouse, "night_ventilation")).toEqual([
      { entityId: "select.slave_2_operation_mode", unitName: "Living" },
      { entityId: "select.slave_3_operation_mode", unitName: "Bath" },
    ]);
    expect(
      collectProgramModeTargets({ ...mixedHouse, gateway_connected: false }, "night_ventilation"),
    ).toEqual([]);
  });

  it("calms intentional All Off DIN status below 6h while preserving amber warnings for sustained off and running low flow", () => {
    const offUnits = [
      makeHouseUnit({
        key: "slave_2",
        name: "Living",
        operation_mode: "off",
        supply_air_flow: 0,
        extract_air_flow: 0,
      }),
      makeHouseUnit({
        key: "slave_3",
        name: "Bath",
        operation_mode: "off",
        supply_air_flow: 0,
        extract_air_flow: 0,
      }),
    ];
    const runningLowUnits = [
      makeHouseUnit({
        key: "slave_2",
        name: "Living",
        operation_mode: "manual",
        supply_air_flow: 10,
        extract_air_flow: 10,
      }),
      makeHouseUnit({
        key: "slave_3",
        name: "Bath",
        operation_mode: "manual",
        supply_air_flow: 10,
        extract_air_flow: 10,
      }),
    ];

    // 1. Intentional All Off (< 6h, no under_ventilation_hint) -> calm neutral "Ventilation off" / "Lüftung aus".
    const intentionalOff = makeHouseWithUnits(offUnits, {
      total_supply_air_flow: 0,
      total_extract_air_flow: 0,
      total_airflow_balance: 0,
      ventilation_concept: makeVentilationConcept({
        level_reached: "below_moisture_protection",
        current_airflow_m3h: 0,
        under_ventilation_hint: false,
        below_moisture_protection_hours: 1.5,
      }),
    });
    expect(isDinIntentionalVentilationOff(intentionalOff)).toBe(true);
    expect(resolveDinLevelDisplay(intentionalOff, enHouse, enCommon)).toEqual({
      tone: "neutral",
      label: "Ventilation off",
      icon: "mdi:fan-off",
      muted: true,
    });
    expect(resolveDinLevelDisplay(intentionalOff, deHouse, deCommon)).toEqual({
      tone: "neutral",
      label: "Lüftung aus",
      icon: "mdi:fan-off",
      muted: true,
    });

    // 2. All Off >= 6h (under_ventilation_hint === true) -> escalates to amber warning.
    const sustainedOff = makeHouseWithUnits(offUnits, {
      total_supply_air_flow: 0,
      total_extract_air_flow: 0,
      total_airflow_balance: 0,
      ventilation_concept: makeVentilationConcept({
        level_reached: "below_moisture_protection",
        current_airflow_m3h: 0,
        under_ventilation_hint: true,
        below_moisture_protection_hours: 6.5,
      }),
    });
    expect(isDinIntentionalVentilationOff(sustainedOff)).toBe(false);
    expect(resolveDinLevelDisplay(sustainedOff, enHouse, enCommon)).toEqual({
      tone: "warn",
      label: "Below moisture protection",
      icon: "mdi:water-alert-outline",
      muted: false,
    });

    // 3. Running below moisture protection (0 < flow < FL) -> stays amber warning even without hint.
    const runningLow = makeHouseWithUnits(runningLowUnits, {
      total_supply_air_flow: 20,
      total_extract_air_flow: 20,
      total_airflow_balance: 0,
      ventilation_concept: makeVentilationConcept({
        level_reached: "below_moisture_protection",
        current_airflow_m3h: 20,
        under_ventilation_hint: false,
        below_moisture_protection_hours: 0.5,
      }),
    });
    expect(isDinIntentionalVentilationOff(runningLow)).toBe(false);
    expect(resolveDinLevelDisplay(runningLow, enHouse, enCommon)).toEqual({
      tone: "warn",
      label: "Below moisture protection",
      icon: "mdi:water-alert-outline",
      muted: false,
    });

    // Unconfigured concept returns null.
    expect(
      resolveDinLevelDisplay(makeHousePayload({ ventilation_concept: null }), enHouse, enCommon),
    ).toBeNull();
  });
});
