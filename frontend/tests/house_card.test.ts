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
  type HouseCardConfig,
  hasAnyHouseIntensive,
  hasIntensiveCapableUnits,
  hasSensorCapableUnits,
  housePresetLabel,
  resolveHouseAirflowCap,
  resolveHouseAirflowTarget,
  sortHouseAlerts,
} from "../src/cards/house/house-logic.ts";
import { isSensorControlledOperationMode, planSensorReturn } from "../src/cards/shared.ts";
import type { MeltemAirflowSlider } from "../src/components/airflow_slider.ts";
import type { MeltemTooltip } from "../src/components/tooltip.ts";
import { COMMON_UI_I18N } from "../src/generated/i18n/common.ts";
import { HOUSE_CARD_I18N } from "../src/generated/i18n/house.ts";
import { defineElementOnce } from "../src/registry.ts";
import type {
  AlertItemPayload,
  HomeAssistant,
  HouseOverviewPayload,
  HouseUnitSummaryPayload,
} from "../src/types.ts";
import {
  makeActiveCrossVentilation,
  makeAlertItem,
  makeHousePayload,
  makeHouseUnit,
} from "./helpers/fixtures.ts";
import {
  captureEvents,
  createDeferred,
  type MockHomeAssistant,
  type MountedCardWithHass,
  makeMockHass,
  makeSubHass,
  mockCallService,
  mockCallWS,
  mountCard,
  settle,
} from "./helpers/hass.ts";

const CARD_TAG = "mv-test-house-card";
const WS_HOUSE_TYPE = "meltem_ventilation/house_overview";
const WS_HOUSE_SUB_TYPE = "meltem_ventilation/subscribe_house_overview";

defineElementOnce(CARD_TAG, MeltemHouseControlCard);

function mountHouse(
  config: HouseCardConfig | undefined,
  hass: HomeAssistant,
): MountedCardWithHass<MeltemHouseControlCard>;
function mountHouse(config?: HouseCardConfig, hass?: HomeAssistant | null): MeltemHouseControlCard;
function mountHouse(config?: HouseCardConfig, hass?: HomeAssistant | null): MeltemHouseControlCard {
  return mountCard<MeltemHouseControlCard>(CARD_TAG, config, hass);
}

function queryEl<T extends Element = HTMLElement>(
  card: MeltemHouseControlCard,
  selector: string,
): T | null {
  return card.shadowRoot?.querySelector<T>(selector) ?? null;
}

function requireEl<T extends Element = HTMLElement>(
  card: MeltemHouseControlCard,
  selector: string,
): T {
  const el = queryEl<T>(card, selector);
  if (!el) {
    throw new Error(`Expected element matching "${selector}" in house card shadowRoot`);
  }
  return el;
}

function queryAll<T extends Element = HTMLElement>(
  card: MeltemHouseControlCard,
  selector: string,
): T[] {
  return Array.from(card.shadowRoot?.querySelectorAll<T>(selector) ?? []);
}

function requireButton(card: MeltemHouseControlCard, selector: string): HTMLButtonElement {
  return requireEl<HTMLButtonElement>(card, selector);
}

function requireButtonByText(
  card: MeltemHouseControlCard,
  selector: string,
  text: string,
): HTMLButtonElement {
  const match = queryAll<HTMLButtonElement>(card, selector).find((btn) =>
    btn.textContent?.includes(text),
  );
  if (!match) {
    throw new Error(`Expected button matching "${selector}" containing "${text}"`);
  }
  return match;
}

function makeHouseWithUnits(
  units: readonly HouseUnitSummaryPayload[],
  overrides: Partial<HouseOverviewPayload> = {},
): HouseOverviewPayload {
  return makeHousePayload({
    configured_unit_count: units.length,
    available_unit_count: units.filter((u) => u.available).length,
    units: [...units],
    ...overrides,
  });
}

function makeRichHousePayload(overrides: Partial<HouseOverviewPayload> = {}): HouseOverviewPayload {
  return makeHousePayload({
    total_supply_air_flow: 120,
    total_extract_air_flow: 90,
    total_airflow_balance: 30,
    heat_recovery_power_w: 380,
    heat_recovery_energy_kwh: 14.2,
    heat_loss_power_w: 55,
    heat_loss_energy_kwh: 2.1,
    active_cross_ventilation: makeActiveCrossVentilation({
      active: true,
      supply_units: ["Living", "Bedroom"],
      extract_units: ["Bath"],
      supply_flow: 60,
      extract_flow: 60,
    }),
    alerts: [
      makeAlertItem({
        code: "e1",
        severity: "error",
        title: "Bath offline",
        detail: "Lost link",
        unit_key: "slave_4",
        entity_id: "binary_sensor.bath",
        navigation_path: "room-slave-4",
      }),
      makeAlertItem({
        code: "w1",
        severity: "warning",
        title: "Living frost",
        detail: "Paused",
        unit_key: "slave_2",
        entity_id: "binary_sensor.living",
        navigation_path: null,
      }),
      makeAlertItem({
        code: "w2",
        severity: "warning",
        title: "Bedroom filter",
        detail: "Replace",
        unit_key: "slave_3",
        entity_id: null,
        navigation_path: "room-slave-3",
      }),
    ],
    ...overrides,
  });
}

function makePlainOnlyHousePayload(
  overrides: Partial<HouseOverviewPayload> = {},
): HouseOverviewPayload {
  return makeHouseWithUnits(
    [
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
    overrides,
  );
}

function makeMixedSensorHousePayload(
  overrides: Partial<HouseOverviewPayload> = {},
): HouseOverviewPayload {
  return makeHouseWithUnits(
    [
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
    overrides,
  );
}

describe("house-logic pure helpers", () => {
  const enHouse = HOUSE_CARD_I18N.en;
  const enCommon = COMMON_UI_I18N.en;
  const deHouse = HOUSE_CARD_I18N.de;
  const deCommon = COMMON_UI_I18N.de;

  it("resolves airflow caps and default custom airflow across valid, incomplete, negative, and non-finite inputs", () => {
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
    expect(defaultHouseCustomAirflow(makeHousePayload({ totals_complete: false }))).toBe(35);
    expect(
      defaultHouseCustomAirflow(
        makeHousePayload({ totals_complete: false, max_common_airflow: 20 }),
      ),
    ).toBe(20);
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
        makeHousePayload({ totals_complete: false, max_common_airflow: 0.4 }),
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

  it("collects preset and intensive targets while filtering offline, blank, and already-matching units", () => {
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
    // Offline unit inside units[] forces per-unit targeting even if aggregate counts disagree.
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

    // Offline gateway, zero/NaN available units, or all units missing device_id yield null.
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

    // Offline sensor unit keeps state partial even when all online sensor units are active.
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

    // Offline units, already balanced plain units, missing device_ids, and 0 airflow/max_airflow clamping.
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

    // Units already running co2_control or humidity_control are preserved without redundant writes.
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

  it("computes card tones, header status pills, and aggregate write status badges", () => {
    expect(computeHouseCardTone(makeHousePayload())).toBe("green");
    expect(computeHouseCardTone(makeHousePayload({ gateway_connected: false }))).toBe("red");
    expect(
      computeHouseCardTone(
        makeHousePayload({ alerts: [makeAlertItem({ code: "err", severity: "error" })] }),
      ),
    ).toBe("red");
    expect(
      computeHouseCardTone(
        makeHousePayload({ alerts: [makeAlertItem({ code: "warn", severity: "warning" })] }),
      ),
    ).toBe("amber");
    expect(computeHouseCardTone(makeHousePayload({ available_unit_count: 2 }))).toBe("amber");
    expect(computeHouseCardTone(makeHousePayload({ write_issue_unit_count: 1 }))).toBe("amber");
    expect(
      computeHouseCardTone(
        makeHousePayload({
          units: [makeHouseUnit({ key: "slave_2", name: "Living", intensive_active: true })],
        }),
      ),
    ).toBe("amber");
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
    expect(
      computeHouseCardTone(
        makeHousePayload({
          active_cross_ventilation: makeActiveCrossVentilation({
            active: true,
            supply_units: ["Living"],
            extract_units: ["Bath"],
            supply_flow: 40,
            extract_flow: 40,
          }),
        }),
      ),
    ).toBe("blue");
    expect(
      computeHouseCardTone(
        makeHousePayload({ total_supply_air_flow: 0, total_extract_air_flow: 0 }),
      ),
    ).toBe("grey");
    // Sensor-controlled unit idling at 0/0 m³/h keeps green tone instead of grey.
    expect(
      computeHouseCardTone(
        makeHouseWithUnits(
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
        ),
      ),
    ).toBe("green");

    // Total unit outage escalates both card tone and header status pill to error.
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

  it("computes bidirectional balance gauge geometry and airflow capacity utilization", () => {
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
      fillStartPct: 50,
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

  it("summarizes house filters due soon in EN and DE with navigation fallback and locale sorting", () => {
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

    // Preserves unit navigation_path (including fixture default "room-slave_4") and trims surrounding spaces.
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

    const trimmedPathSoon = computeHouseFilterSoon(
      makeHousePayload({
        units: [
          makeHouseUnit({
            key: "slave_4",
            name: "Bath",
            days_until_filter_change: 12,
            navigation_path: "  room-slave-4  ",
          }),
        ],
      }),
      enHouse,
      enCommon,
      "en",
    );
    expect(trimmedPathSoon?.navigationPath).toBe("room-slave-4");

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

    // Clamps negative days to 0, falls back blank navigation_path to maintenance, ignores NaN, and locale-sorts ties.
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
  });
});

describe("<meltem-house-control-card> component interactions", () => {
  it("renders loading skeleton, WS error with retry recovery, empty state, and card metadata", async () => {
    expect(MeltemHouseControlCard.getStubConfig()).toMatchObject({
      type: "custom:meltem-house-control-card",
      show_header: true,
    });
    expect(MeltemHouseControlCard.getConfigForm()).toHaveProperty("schema");

    const card = mountHouse({ show_header: true, room_navigation_enabled: true });
    expect(card.getCardSize()).toBe(3);
    expect(card.getGridOptions()).toMatchObject({ columns: "full", rows: "auto" });
    await card.updateComplete;
    expect(requireEl(card, ".mv-skeleton").getAttribute("aria-busy")).toBe("true");

    // Pre-load WS error -> clicking Retry recovers to live view.
    let shouldFail = true;
    const callWS = mockCallWS(async () => {
      if (shouldFail) throw new Error("ws fail");
      return makeHousePayload();
    });
    card.hass = makeMockHass({ callWS });
    await vi.waitFor(() => {
      expect(requireEl(card, ".mv-error-box").textContent).toContain("ws fail");
    });
    expect(callWS).toHaveBeenCalledWith({ type: WS_HOUSE_TYPE, language: "en" });

    shouldFail = false;
    requireButton(card, ".mv-error-box .mv-retry-btn").click();
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-house-kpis")).not.toBeNull();
    });
    expect(callWS).toHaveBeenCalledTimes(2);
    expect(requireEl(card, "ha-card").classList.contains("tone-green")).toBe(true);

    // Empty state when no units are configured.
    card.hass = makeSubHass(makeHousePayload({ found: false, configured_unit_count: 0 })).hass;
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-empty-state")).not.toBeNull();
    });
  });

  it("renders rich KPIs, balance fill, thermal chips, expandable alerts, and drill-downs", async () => {
    window.history.replaceState(null, "", "/meltem-ventilation/overview");
    const { hass, subscribeMessage } = makeSubHass(makeRichHousePayload());
    const card = mountHouse({ show_header: true, room_navigation_enabled: true }, hass);
    expect(card.hass).toBe(hass);

    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-cross-banner")).not.toBeNull();
    });
    expect(subscribeMessage).toHaveBeenCalledWith(expect.any(Function), {
      type: WS_HOUSE_SUB_TYPE,
      language: "en",
    });
    expect(requireEl(card, "ha-card").classList.contains("tone-red")).toBe(true);

    // Balance track is aria-hidden inside interactive button; center-anchored positive half is active.
    expect(requireEl(card, ".mv-balance-track").getAttribute("aria-hidden")).toBe("true");
    const posFill = requireEl(card, ".mv-balance-fill.dir-positive");
    const negFill = requireEl(card, ".mv-balance-fill.dir-negative");
    expect(posFill.getAttribute("style")).not.toBe("width: 0%;");
    expect(negFill.getAttribute("style")).toBe("width: 0%;");

    // Only 2 alerts visible initially; expand toggle flips aria-expanded and reveals all 3.
    expect(queryAll(card, ".mv-alert-row")).toHaveLength(2);
    const alertsToggle = requireButton(card, ".mv-house-alerts-toggle");
    expect(alertsToggle.getAttribute("aria-expanded")).toBe("false");
    alertsToggle.click();
    await card.updateComplete;
    expect(alertsToggle.getAttribute("aria-expanded")).toBe("true");
    expect(queryAll(card, ".mv-alert-row")).toHaveLength(3);

    // compact_alerts collapses active alerts into a single expandable summary bar and supports Show less.
    card.setConfig({
      show_header: true,
      room_navigation_enabled: true,
      compact_alerts: true,
    });
    alertsToggle.click(); // collapse back first
    await card.updateComplete;
    const summaryBtn = requireButton(card, ".mv-house-alerts-summary");
    expect(summaryBtn.getAttribute("aria-expanded")).toBe("false");
    expect(summaryBtn.classList.contains("sev-error")).toBe(true);
    expect(summaryBtn.textContent).toContain("3 active alerts · Bath offline");
    expect(queryAll(card, ".mv-alert-row")).toHaveLength(1);
    summaryBtn.click();
    await card.updateComplete;
    expect(queryAll(card, ".mv-alert-row")).toHaveLength(3);
    expect(requireButton(card, ".mv-house-alerts-toggle").textContent?.trim()).toBe("Show less");

    // Also test single-alert compact summary with warning and info severities + Show less collapse.
    const warnCard = mountCard<MeltemHouseControlCard>(
      CARD_TAG,
      { show_header: true, compact_alerts: true },
      makeSubHass(
        makeHousePayload({
          alerts: [
            {
              code: "unit_frost",
              severity: "warning",
              unit_key: "slave_2",
              title: "Living frost",
              detail: "Frost protection active.",
              entity_id: "binary_sensor.living_frost",
              navigation_path: null,
            },
          ],
        }),
      ).hass,
    );
    await settle(warnCard);
    const warnSummary = requireButton(warnCard, ".mv-house-alerts-summary");
    expect(warnSummary.classList.contains("sev-warning")).toBe(true);
    expect(warnSummary.textContent).toContain("1 active alert · Living frost");
    warnSummary.click();
    await warnCard.updateComplete;
    requireButton(warnCard, ".mv-house-alerts-toggle").click();
    await warnCard.updateComplete;
    expect(requireButton(warnCard, ".mv-house-alerts-summary")).not.toBeNull();

    const infoCard = mountCard<MeltemHouseControlCard>(
      CARD_TAG,
      { show_header: true, compact_alerts: true },
      makeSubHass(
        makeHousePayload({
          alerts: [
            {
              code: "info_note",
              severity: "info",
              unit_key: null,
              title: "Calibration active",
              detail: "Info detail.",
              entity_id: null,
              navigation_path: null,
            },
          ],
        }),
      ).hass,
    );
    await settle(infoCard);
    expect(requireButton(infoCard, ".mv-house-alerts-summary").classList.contains("sev-info")).toBe(
      true,
    );

    // Reset back to non-compact expanded mode for downstream assertions.
    card.setConfig({ show_header: true, room_navigation_enabled: true });
    await card.updateComplete;

    // Alert action buttons have unique accessible labels and appropriate icons (nav vs more-info).
    const alertBtns = queryAll<HTMLButtonElement>(card, ".mv-house-alert-action");
    expect(alertBtns).toHaveLength(3);
    expect(alertBtns[0].getAttribute("aria-label")).toBe("Open details — Bath offline");
    expect(alertBtns[0].querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:chevron-right");
    expect(alertBtns[1].getAttribute("aria-label")).toBe("Open details — Living frost");
    expect(alertBtns[1].querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:open-in-new");

    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    const nav = captureEvents<{ replace: boolean }>(window, "location-changed");

    for (const btn of queryAll<HTMLButtonElement>(
      card,
      ".mv-house-kpis button, .mv-card-header button, .mv-thermal-row button",
    )) {
      btn.click();
    }
    alertBtns[0].click();
    expect(window.location.pathname).toBe("/meltem-ventilation/room-slave-4");
    alertBtns[1].click();
    alertBtns[2].click();
    expect(window.location.pathname).toBe("/meltem-ventilation/room-slave-3");

    expect(nav.events).toHaveLength(2);
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(
      expect.arrayContaining([
        "sensor.meltem_hrv_w",
        "sensor.meltem_hrv_kwh",
        "sensor.meltem_loss_w",
        "sensor.meltem_loss_kwh",
        "sensor.meltem_total_supply",
        "sensor.meltem_total_extract",
        "sensor.meltem_total_delta",
        "sensor.living_outdoor_temp",
        "binary_sensor.meltem_gw_conn",
        "binary_sensor.living",
      ]),
    );
  });

  it("handles non-entity fallbacks, outdoor chip visibility, incomplete totals, and non-finite telemetry", async () => {
    const { hass, push } = makeSubHass(
      makeHousePayload({
        gateway_entities: {},
        outdoor_air_temperature: 7.4,
        outdoor_temperature_entity_id: null,
        heat_recovery_power_w: 220,
      }),
    );
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryAll(card, ".mv-house-kpis div.mv-flow-cell")).toHaveLength(3);
    });

    // Non-entity gateway renders static <div> flow cells, static outdoor chip, and static thermal chip.
    expect(queryAll(card, ".mv-house-kpis button")).toHaveLength(0);
    expect(requireEl(card, ".mv-house-header-end span.mv-chip").textContent).toContain(
      "Outdoor 7.4",
    );
    expect(queryEl(card, ".mv-thermal-row span.mv-chip")).not.toBeNull();

    // Entity-backed outdoor chip dispatches more-info; null or NaN outdoor temp omits it.
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    push(
      makeHousePayload({
        outdoor_air_temperature: 7.4,
        outdoor_temperature_entity_id: "sensor.living_outdoor_temp",
      }),
    );
    await card.updateComplete;
    const outdoorBtn = requireButton(card, ".mv-house-header-end button.mv-chip");
    expect(outdoorBtn.textContent).toContain("Outdoor 7.4");
    outdoorBtn.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["sensor.living_outdoor_temp"]);

    push(
      makeHousePayload({
        outdoor_air_temperature: Number.NaN,
        outdoor_temperature_entity_id: null,
        heat_recovery_power_w: Number.NaN,
        totals_complete: true,
        total_airflow_balance: null,
        unknown_units: [],
        alerts: [
          makeAlertItem({
            code: "info_only",
            severity: "info",
            title: "Informational notice",
            detail: "No drill target",
            entity_id: "   ",
            navigation_path: null,
          }),
        ],
      }),
    );
    await card.updateComplete;
    expect(requireEl(card, ".mv-house-header-end").textContent).not.toContain("Outdoor");
    expect(queryEl(card, ".mv-thermal-row")).toBeNull();
    expect(requireEl(card, ".mv-incomplete-wrap").textContent).toContain("Incomplete");
    expect(queryEl(card, ".mv-incomplete-wrap mv-tooltip")).toBeNull();
    expect(queryAll(card, ".mv-alert-row")).toHaveLength(1);
    expect(queryEl(card, ".mv-house-alert-action")).toBeNull();

    // show_header=false omits the header completely.
    card.setConfig({ show_header: false });
    await card.updateComplete;
    expect(queryEl(card, ".mv-card-header")).toBeNull();

    // Incomplete totals in DE show localized outdoor chip, missing-units tooltip, and balance more-info click.
    card.setConfig({ show_header: true, language: "de" });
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
    expect(requireEl(card, ".mv-house-header-end").textContent).toContain("Außen 7,4");
    const incompleteTip = requireEl<MeltemTooltip>(card, ".mv-incomplete-wrap mv-tooltip");
    expect(incompleteTip.text).toContain("Bad");

    moreInfo.clear();
    requireButton(card, ".mv-incomplete-wrap button.mv-chip").click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["sensor.meltem_total_delta"]);

    // Non-entity incomplete supply/extract cells render sr-only Unavailable text.
    card.setConfig({ show_header: true, language: "en" });
    push(
      makeHousePayload({
        gateway_entities: {},
        totals_complete: false,
        total_supply_air_flow: null,
        total_extract_air_flow: null,
        total_airflow_balance: null,
      }),
    );
    await card.updateComplete;
    expect(requireEl(card, ".mv-flow-cell .mv-sr-only").textContent).toBe("Unavailable");
  });

  it("gates relative room alert navigation behind room_navigation_enabled and allows absolute paths", async () => {
    window.history.replaceState(null, "", "/meltem-ventilation/overview");
    const payload = makeHousePayload({
      alerts: [
        makeAlertItem({
          code: "unit_filter",
          severity: "warning",
          title: "Bath filter",
          detail: "Replace soon",
          unit_key: "slave_4",
          entity_id: "binary_sensor.bath_filter",
          navigation_path: "room-slave-4",
        }),
        makeAlertItem({
          code: "custom_abs",
          severity: "info",
          title: "Custom view",
          detail: "Check panel",
          navigation_path: "/lovelace/ventilation",
        }),
      ],
    });
    const card = mountHouse({ show_header: true }, makeSubHass(payload).hass);
    await vi.waitFor(() => {
      expect(queryAll(card, ".mv-house-alert-action")).toHaveLength(2);
    });

    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    const nav = captureEvents<{ replace: boolean }>(window, "location-changed");
    const btns = queryAll<HTMLButtonElement>(card, ".mv-house-alert-action");

    // Standalone card falls back from relative room-slave-4 to hass-more-info.
    btns[0].click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["binary_sensor.bath_filter"]);
    expect(nav.events).toHaveLength(0);

    // Absolute path still navigates cleanly.
    btns[1].click();
    expect(nav.events).toHaveLength(1);
    expect(window.location.pathname).toBe("/lovelace/ventilation");
  });

  it("navigates to cross-ventilation studio from action and banner links and hides link for a single unit", async () => {
    window.history.replaceState(null, "", "/meltem-ventilation/overview");
    const { hass, push } = makeSubHass(makeRichHousePayload());
    const card = mountHouse(
      { show_header: true, cross_ventilation_path: "cross-ventilation" },
      hass,
    );
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-house-cv-link")).not.toBeNull();
    });

    const nav = captureEvents<{ replace: boolean }>(window, "location-changed");
    requireButton(card, ".mv-house-cv-link").click();
    expect(nav.events).toHaveLength(1);
    expect(window.location.pathname).toBe("/meltem-ventilation/cross-ventilation");

    window.history.replaceState(null, "", "/meltem-ventilation/overview");
    requireButton(card, '.mv-cross-banner [data-action="open-studio"]').click();
    expect(nav.events).toHaveLength(2);
    expect(window.location.pathname).toBe("/meltem-ventilation/cross-ventilation");

    // Single configured unit hides .mv-house-cv-link even when cross_ventilation_path is configured.
    push(makeHouseWithUnits([makeHouseUnit({ key: "slave_2", name: "Living" })]));
    await card.updateComplete;
    expect(queryEl(card, ".mv-house-cv-link")).toBeNull();
  });

  it("returns active cross-ventilation to balanced flow, clamps to cap, closes Custom drawer, and disables when offline", async () => {
    const callService = mockCallService();
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const { hass, push } = makeSubHass(makeRichHousePayload(), { callService });
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-cross-banner")).not.toBeNull();
    });

    // Opening Custom panel then clicking Return to balanced closes Custom and sends 35/35.
    requireButton(card, ".mv-preset-custom").click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).not.toBeNull();

    const returnBtn = requireButton(card, '.mv-cross-banner [data-action="return-balanced"]');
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
    expect(queryEl(card, ".mv-custom-panel")).toBeNull();
    expect(toasts.events.map((e) => e.message)).toContain(
      "Balanced ventilation (35 m³/h) sent to all units",
    );

    // Lower max_common_airflow clamps cross-ventilation return flow accordingly.
    callService.mockClear();
    push(makeRichHousePayload({ max_common_airflow: 25 }));
    await card.updateComplete;
    const clampedBtn = requireButton(card, '.mv-cross-banner [data-action="return-balanced"]');
    expect(clampedBtn.textContent).toContain("25 m³/h");
    clampedBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 25, extract_airflow: 25 },
        { device_id: "dev_gateway" },
      );
    });
    await settle(card);

    // Offline gateway switches header icon, sets tone-red, and disables both cross-vent return buttons.
    push(makeRichHousePayload({ gateway_connected: false }));
    await card.updateComplete;
    expect(requireEl(card, "ha-card").classList.contains("tone-red")).toBe(true);
    expect(requireEl(card, ".mv-card-header ha-icon").getAttribute("icon")).toBe(
      "mdi:lan-disconnect",
    );
    expect(requireButton(card, '.mv-cross-banner [data-action="return-balanced"]').disabled).toBe(
      true,
    );
    expect(requireButton(card, '.mv-cross-banner [data-action="return-sensor"]').disabled).toBe(
      true,
    );
  });

  it("requires inline confirmation for All Off, handles toggle/Escape/Cancel, restores focus, and reflects active All Off", async () => {
    const offWrite = createDeferred<void>();
    const callService = mockCallService(() => offWrite.promise);
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const { hass, push } = makeSubHass(makeRichHousePayload(), { callService });
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-preset-off")).not.toBeNull();
    });

    const allOffBtn = requireButton(card, ".mv-preset-off");
    expect(allOffBtn.getAttribute("aria-controls")).toBeNull();

    // Opening All Off closes an open Custom drawer, sets ARIA disclosure attrs, and focuses Cancel.
    requireButton(card, ".mv-preset-custom").click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).not.toBeNull();

    allOffBtn.click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).toBeNull();
    expect(allOffBtn.getAttribute("aria-expanded")).toBe("true");
    expect(allOffBtn.getAttribute("aria-controls")).toBe("mv-house-confirm-bar");
    expect(requireEl(card, ".mv-confirm-bar").getAttribute("role")).toBe("region");
    await vi.waitFor(() => {
      expect(card.shadowRoot?.activeElement).toBe(requireButton(card, ".mv-confirm-cancel"));
    });

    // Clicking All Off again toggles the confirm bar closed cleanly.
    allOffBtn.click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-confirm-bar")).toBeNull();
    expect(allOffBtn.getAttribute("aria-controls")).toBeNull();

    // Escape and Cancel both dismiss without calling any service.
    allOffBtn.click();
    await card.updateComplete;
    allOffBtn.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await card.updateComplete;
    expect(queryEl(card, ".mv-confirm-bar")).toBeNull();

    allOffBtn.click();
    await card.updateComplete;
    requireButton(card, ".mv-confirm-cancel").click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-confirm-bar")).toBeNull();
    expect(callService).not.toHaveBeenCalled();

    // Confirming closes bar immediately, calls set_airflow(0, 0), emits toast, and restores focus.
    allOffBtn.click();
    await card.updateComplete;
    const confirmBtn = requireButton(card, ".mv-confirm-actions .is-danger");
    confirmBtn.focus();
    confirmBtn.click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-confirm-bar")).toBeNull();
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 0, extract_airflow: 0 },
      { device_id: "dev_gateway" },
    );

    offWrite.resolve();
    await vi.waitFor(() => {
      expect(allOffBtn.disabled).toBe(false);
    });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.activeElement).toBe(allOffBtn);
    });
    expect(toasts.events.map((e) => e.message)).toContain("Turn-off command sent to all units");

    // Active All-Off state highlights .mv-preset-off with aria-pressed="true" and keeps 0% fills mounted for smooth transitions.
    push(
      makeHouseWithUnits(
        [
          makeHouseUnit({
            key: "slave_2",
            name: "Living",
            operation_mode: "off",
            supply_air_flow: 0,
            extract_air_flow: 0,
          }),
        ],
        { total_supply_air_flow: 0, total_extract_air_flow: 0, total_airflow_balance: 0 },
      ),
    );
    await card.updateComplete;
    expect(allOffBtn.classList.contains("is-active")).toBe(true);
    expect(allOffBtn.getAttribute("aria-pressed")).toBe("true");
    expect(requireEl(card, ".mv-flow-fill.is-supply").getAttribute("style")).toBe("width: 0%;");
    expect(requireEl(card, ".mv-flow-fill.is-extract").getAttribute("style")).toBe("width: 0%;");
    expect(requireEl(card, ".mv-balance-fill.dir-negative").getAttribute("style")).toBe(
      "width: 0%;",
    );
    expect(requireEl(card, ".mv-balance-fill.dir-positive").getAttribute("style")).toBe(
      "width: 0%;",
    );

    // Negative extract-dominant balance activates the negative half while keeping positive at 0%.
    push(
      makeHousePayload({
        total_supply_air_flow: 40,
        total_extract_air_flow: 100,
        total_airflow_balance: -60,
      }),
    );
    await card.updateComplete;
    expect(requireEl(card, ".mv-balance-fill.dir-negative").getAttribute("style")).not.toBe(
      "width: 0%;",
    );
    expect(requireEl(card, ".mv-balance-fill.dir-positive").getAttribute("style")).toBe(
      "width: 0%;",
    );
  });

  it("applies sequential house presets and reports partial mid-batch failures in DE", async () => {
    const callService = mockCallService();
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const { hass, push } = makeSubHass(makeRichHousePayload(), { callService });
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-house-presets-seg")).not.toBeNull();
    });

    // Direct Low preset calls select.select_option sequentially for all 3 available units.
    requireButtonByText(card, ".mv-preset-btn", "Low").click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(3);
    });
    expect(callService.mock.calls).toEqual([
      ["select", "select_option", { entity_id: "select.slave_2_preset_mode", option: "low" }],
      ["select", "select_option", { entity_id: "select.slave_3_preset_mode", option: "low" }],
      ["select", "select_option", { entity_id: "select.slave_4_preset_mode", option: "low" }],
    ]);
    await settle(card);
    expect(toasts.events.map((e) => e.message)).toContain("Sent “Low” to all units");

    // Mid-batch failure in DE stops on unit #2, reports unit #1 as updated, and dismisses cleanly.
    card.setConfig({ show_header: true, language: "de" });
    push(makeHousePayload({ language: "de" }));
    await card.updateComplete;

    callService.mockReset();
    callService.mockResolvedValueOnce(undefined);
    callService.mockRejectedValueOnce(new Error("timeout"));
    requireButtonByText(card, ".mv-preset-btn", "Mittel").click();
    await vi.waitFor(() => {
      const errText = requireEl(card, ".mv-error-box").textContent ?? "";
      expect(errText).toContain("Bedroom fehlgeschlagen");
      expect(errText).toContain("Bereits aktualisiert: Living");
    });
    expect(callService).toHaveBeenCalledTimes(2);

    requireButton(card, ".mv-error-box .mv-retry-btn").click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-error-box")).toBeNull();
  });

  it("toggles whole-house Intensive, handles partial intensive with busy lock and errors, and hides when unsupported", async () => {
    const callService = mockCallService();
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const { hass, push } = makeSubHass(makeHousePayload(), { callService });
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-preset-intensive")).not.toBeNull();
    });

    // Turn on all 3 intensive switches sequentially.
    const intensiveBtn = requireButton(card, ".mv-preset-intensive");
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
    expect(toasts.events.map((e) => e.message)).toContain(
      "Intensive ventilation sent to all units",
    );

    // When all units are active, clicking turns off all 3 sequentially.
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
    toasts.clear();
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
    expect(toasts.events.map((e) => e.message)).toContain("Intensive stop sent to all units");

    // Partial intensive (1 of 2 online active, 1 offline): aria-pressed="mixed", hint tooltip, busy lock, partial toast.
    const pendingIntensive = createDeferred<void>();
    callService.mockReset();
    callService.mockImplementationOnce(() => pendingIntensive.promise);
    toasts.clear();
    push(
      makeHouseWithUnits([
        makeHouseUnit({ key: "slave_2", name: "Living", available: true, intensive_active: true }),
        makeHouseUnit({ key: "slave_3", name: "Bedroom", available: false }),
        makeHouseUnit({ key: "slave_4", name: "Bath", available: true, intensive_active: false }),
      ]),
    );
    await card.updateComplete;
    expect(intensiveBtn.getAttribute("aria-pressed")).toBe("mixed");
    expect(intensiveBtn.classList.contains("is-partial")).toBe(true);
    expect(requireEl<MeltemTooltip>(card, ".mv-actions-head-left mv-tooltip").text).toContain(
      "Intensive active on 1 of 2 online units",
    );

    intensiveBtn.click();
    await card.updateComplete;
    expect(requireEl(card, ".mv-house-status-live").textContent).toContain("Applying to 1 unit…");
    expect(intensiveBtn.disabled).toBe(true);
    intensiveBtn.click();
    expect(callService).toHaveBeenCalledTimes(1);
    expect(callService).toHaveBeenCalledWith("switch", "turn_on", {
      entity_id: "switch.slave_4_intensive",
    });

    pendingIntensive.resolve();
    await vi.waitFor(() => {
      expect(intensiveBtn.disabled).toBe(false);
    });
    expect(toasts.events.map((e) => e.message)).toContain(
      "Intensive ventilation sent to 1/3 units",
    );

    // Mid-batch sequential failure stops on unit #2 and reports unit #1.
    push(makeHousePayload());
    await card.updateComplete;
    callService.mockReset();
    callService.mockResolvedValueOnce(undefined);
    callService.mockRejectedValueOnce(new Error("bus err"));
    intensiveBtn.click();
    await vi.waitFor(() => {
      expect(requireEl(card, ".mv-error-box").textContent).toContain(
        "Bedroom failed (bus err). Already updated: Living.",
      );
    });
    expect(callService).toHaveBeenCalledTimes(2);

    // Units without intensive_entity_id hide the Intensive button completely.
    push(
      makeHouseWithUnits([
        makeHouseUnit({ key: "slave_2", name: "Living", intensive_entity_id: null }),
        makeHouseUnit({ key: "slave_3", name: "Bath", intensive_entity_id: null }),
      ]),
    );
    await card.updateComplete;
    expect(queryEl(card, ".mv-preset-intensive")).toBeNull();
  });

  it("manages Custom slider drawer, preview/cancel, cap clamping, error retention, busy state, and focus restoration", async () => {
    const callService = mockCallService();
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const richPayload = makeRichHousePayload();
    const { hass, push } = makeSubHass(richPayload, { callService });
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-preset-custom")).not.toBeNull();
    });

    const customBtn = requireButton(card, ".mv-preset-custom");
    expect(customBtn.getAttribute("aria-controls")).toBeNull();

    // Open, toggle closed, Escape dismiss, Cancel dismiss.
    customBtn.click();
    await card.updateComplete;
    expect(customBtn.getAttribute("aria-expanded")).toBe("true");
    expect(customBtn.getAttribute("aria-controls")).toBe("mv-house-custom-panel");
    const initialSlider = requireEl<MeltemAirflowSlider>(
      card,
      ".mv-custom-panel mv-airflow-slider",
    );
    expect(initialSlider.min).toBe(1);
    expect(initialSlider.max).toBe(97);
    expect(initialSlider.value).toBe(35);
    const customChevron = requireEl(card, ".mv-preset-custom .mv-disclosure-chevron");
    expect(customChevron.getAttribute("icon")).toBe("mdi:chevron-down");
    expect(customChevron.classList.contains("is-open")).toBe(true);

    customBtn.click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).toBeNull();
    expect(customChevron.getAttribute("icon")).toBe("mdi:chevron-down");
    expect(customChevron.classList.contains("is-open")).toBe(false);

    customBtn.click();
    await card.updateComplete;
    customBtn.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).toBeNull();

    customBtn.click();
    await card.updateComplete;
    requireButton(card, ".mv-custom-actions .mv-btn-secondary").click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).toBeNull();

    // Preview, non-finite payloads, modified/prevented Escape, and airflow-cancel.
    customBtn.click();
    await card.updateComplete;
    const slider = requireEl<MeltemAirflowSlider>(card, ".mv-custom-panel mv-airflow-slider");
    const applyBtn = requireButton(card, ".mv-custom-actions .mv-btn-tonal");
    const cancelBtn = requireButton(card, ".mv-custom-actions .mv-btn-secondary");
    expect(applyBtn.textContent).toContain("35 m³/h");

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

    slider.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", ctrlKey: true, bubbles: true }),
    );
    const preventedEsc = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    preventedEsc.preventDefault();
    slider.dispatchEvent(preventedEsc);
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).not.toBeNull();

    slider.dispatchEvent(new CustomEvent("airflow-cancel", { bubbles: true, composed: true }));
    await card.updateComplete;
    expect(slider.value).toBe(35);
    expect(applyBtn.textContent).toContain("35 m³/h");
    expect(queryEl(card, ".mv-custom-panel")).not.toBeNull();

    // Shrinking max_common_airflow while open clamps Apply label & service payload.
    slider.dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 95 } }));
    await card.updateComplete;
    push(makeRichHousePayload({ max_common_airflow: 80 }));
    await card.updateComplete;
    expect(applyBtn.textContent).toContain("80 m³/h");

    // Failed Apply keeps Custom panel open and shows error box.
    callService.mockRejectedValueOnce(new Error("Modbus busy"));
    applyBtn.click();
    await vi.waitFor(() => {
      expect(requireEl(card, ".mv-error-box").textContent).toContain("Modbus busy");
    });
    expect(queryEl(card, ".mv-custom-panel")).not.toBeNull();

    // In-flight Apply disables Cancel, marks aria-busy, shows plural Applying chip, then closes & restores focus.
    const pendingApply = createDeferred<void>();
    callService.mockReset();
    callService.mockImplementationOnce(() => pendingApply.promise);
    slider.dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 55 } }));
    await card.updateComplete;
    applyBtn.focus();
    applyBtn.click();
    await card.updateComplete;
    expect(cancelBtn.disabled).toBe(true);
    expect(applyBtn.getAttribute("aria-busy")).toBe("true");
    expect(requireEl(card, ".mv-presets-row").getAttribute("aria-busy")).toBe("true");
    expect(requireEl(card, ".mv-house-status-live").textContent).toContain("Applying to 3 units…");
    expect(
      requireEl(card, ".mv-house-status-live .mv-chip").classList.contains("mv-pending-pulse"),
    ).toBe(true);

    pendingApply.resolve();
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-custom-panel")).toBeNull();
    });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.activeElement).toBe(customBtn);
    });
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 55, extract_airflow: 55 },
      { device_id: "dev_gateway" },
    );
    expect(toasts.events.map((e) => e.message)).toContain("Sent 55 m³/h to all units");
  });

  it("handles partial and total outages, write status badges, and malformed config safely", async () => {
    const callService = mockCallService();
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const partialPayload = makeHouseWithUnits(
      [
        makeHouseUnit({ key: "slave_2", name: "Living", available: true }),
        makeHouseUnit({ key: "slave_3", name: "Bedroom", available: false }),
        makeHouseUnit({ key: "slave_4", name: "Bath", available: true }),
      ],
      { pending_unit_count: 1, max_common_airflow: 100 },
    );
    const { hass, push } = makeSubHass(partialPayload, { callService });
    // Non-string config fields must not crash render.
    const card = mountHouse(
      {
        show_header: true,
        cross_ventilation_path: 123 as unknown as string,
        language: true as unknown as string,
      },
      hass,
    );

    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-house-status-live")).not.toBeNull();
    });

    // Pending badge shown in live status region alongside its tooltip with pulsing feedback.
    expect(requireEl(card, ".mv-house-status-live").textContent).toContain("Confirming 1 unit…");
    expect(
      requireEl(card, ".mv-house-status-live .mv-chip").classList.contains("mv-pending-pulse"),
    ).toBe(true);
    expect(requireEl<MeltemTooltip>(card, ".mv-house-status-live mv-tooltip").text).toContain(
      "Modbus readback confirmation",
    );

    // Partial All-Off confirm bar mentions 2 of 3 online units, targets online device_ids, and emits partial toast.
    requireButton(card, ".mv-preset-off").click();
    await card.updateComplete;
    expect(requireEl(card, ".mv-confirm-bar").textContent).toContain("2 of 3");
    requireButton(card, ".mv-confirm-actions .is-danger").click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 0, extract_airflow: 0 },
        { device_id: ["dev_slave_2", "dev_slave_4"] },
      );
    });
    await settle(card);
    expect(toasts.events.map((e) => e.message)).toContain("Turn-off command sent to 2/3 units");

    // Write issue badge updates live status region and tooltip detail (non-pulsing).
    push({
      ...partialPayload,
      pending_unit_count: 0,
      write_issue_unit_count: 1,
      units: [
        makeHouseUnit({
          key: "slave_2",
          name: "Living",
          available: true,
          write_status: "failed",
          write_status_detail: "CRC error",
        }),
        makeHouseUnit({ key: "slave_3", name: "Bedroom", available: false }),
        makeHouseUnit({ key: "slave_4", name: "Bath", available: true }),
      ],
    });
    await card.updateComplete;
    expect(requireEl(card, ".mv-house-status-live").textContent).toContain("1 write issue");
    expect(
      requireEl(card, ".mv-house-status-live .mv-chip").classList.contains("mv-pending-pulse"),
    ).toBe(false);
    expect(requireEl<MeltemTooltip>(card, ".mv-house-status-live mv-tooltip").text).toBe(
      "Living: CRC error",
    );

    // Total unit outage (available_unit_count === 0 while gateway is connected) escalates tone and disables controls.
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
    expect(requireEl(card, "ha-card").classList.contains("tone-red")).toBe(true);
    const presetBtns = queryAll<HTMLButtonElement>(card, ".mv-preset-btn");
    expect(presetBtns.length).toBeGreaterThan(0);
    for (const btn of presetBtns) {
      expect(btn.disabled).toBe(true);
    }
  });

  it("hides sensor actions on plain-only setups and handles mixed-house Auto and cross-vent Sensor return", async () => {
    const callService = mockCallService();
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const { hass, push } = makeSubHass(
      makePlainOnlyHousePayload({
        active_cross_ventilation: makeActiveCrossVentilation({
          active: true,
          supply_units: ["Hall"],
          extract_units: ["Bath"],
          supply_flow: 40,
          extract_flow: 40,
        }),
      }),
      { callService },
    );
    const card = mountHouse(
      { show_header: true, cross_ventilation_path: "cross-ventilation" },
      hass,
    );
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-cross-banner")).not.toBeNull();
    });

    // Plain-only house hides Auto button and banner Sensor control button.
    expect(queryEl(card, ".mv-preset-sensor")).toBeNull();
    expect(queryEl(card, '[data-action="return-sensor"]')).toBeNull();
    expect(
      requireButton(card, '[data-action="return-balanced"]').classList.contains("mv-btn-tonal"),
    ).toBe(true);

    // Mixed house: Auto button shows partial state + hint tooltip, targets only non-sensor Living.
    push(
      makeMixedSensorHousePayload({
        active_cross_ventilation: makeActiveCrossVentilation({
          active: true,
          supply_units: ["Living"],
          extract_units: ["Bath"],
          supply_flow: 60,
          extract_flow: 60,
        }),
      }),
    );
    await card.updateComplete;
    const autoBtn = requireButton(card, ".mv-preset-sensor");
    expect(autoBtn.getAttribute("aria-pressed")).toBe("mixed");
    expect(autoBtn.classList.contains("is-partial")).toBe(true);
    expect(requireEl<MeltemTooltip>(card, ".mv-actions-head-left mv-tooltip").text).toContain(
      "Sensor control active on 1 of 2 online sensor-equipped units",
    );

    autoBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(1);
    });
    expect(callService).toHaveBeenCalledWith("select", "select_option", {
      entity_id: "select.slave_2_operation_mode",
      option: "automatic",
    });
    await vi.waitFor(() => {
      expect(autoBtn.disabled).toBe(false);
    });
    expect(toasts.events.map((e) => e.message)).toContain("Sensor control sent to 1/3 units");

    // Banner Sensor control on mixed house is secondary (before tonal Balanced), switches Living -> automatic AND Bath -> 35/35.
    const bannerActions = queryAll<HTMLButtonElement>(
      card,
      '.mv-cross-banner [data-action^="return-"]',
    ).map((b) => b.dataset.action);
    expect(bannerActions).toEqual(["return-sensor", "return-balanced"]);
    const bannerSensorBtn = requireButton(card, '.mv-cross-banner [data-action="return-sensor"]');
    expect(bannerSensorBtn.classList.contains("mv-btn-secondary")).toBe(true);

    callService.mockClear();
    toasts.clear();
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
    await vi.waitFor(() => {
      expect(bannerSensorBtn.disabled).toBe(false);
    });
    expect(toasts.events.map((e) => e.message)).toContain(
      "Sent sensor control (1) and balanced 35 m³/h (1 without sensors)",
    );

    // When all sensor units are already active while plain Bath is unbalanced: Auto sends 0 writes; banner restores Bath.
    push(
      makeMixedSensorHousePayload({
        active_cross_ventilation: makeActiveCrossVentilation({
          active: true,
          supply_units: ["Living"],
          extract_units: ["Bath"],
          supply_flow: 60,
          extract_flow: 60,
        }),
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
      }),
    );
    await card.updateComplete;
    expect(autoBtn.getAttribute("aria-pressed")).toBe("true");
    expect(autoBtn.classList.contains("is-active")).toBe(true);
    callService.mockClear();
    toasts.clear();
    autoBtn.click();
    await card.updateComplete;
    expect(callService).not.toHaveBeenCalled();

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
    await settle(card);
    expect(toasts.events.map((e) => e.message)).toContain(
      "Balanced ventilation (35 m³/h) sent to 1/3 units",
    );
  });

  it("promotes Sensor control on pure sensor setups and reports mid-batch sequential failures", async () => {
    const callService = mockCallService();
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const { hass, push } = makeSubHass(
      makeHouseWithUnits(
        [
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
        {
          active_cross_ventilation: makeActiveCrossVentilation({
            active: true,
            supply_units: ["Living"],
            extract_units: ["Bedroom"],
            supply_flow: 40,
            extract_flow: 40,
          }),
        },
      ),
      { callService },
    );
    const card = mountHouse(
      { show_header: true, cross_ventilation_path: "cross-ventilation" },
      hass,
    );
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-cross-banner")).not.toBeNull();
    });

    // Pure sensor house promotes Sensor control (tonal, rightmost) and switches -FC + -F sequentially.
    const bannerActions = queryAll<HTMLButtonElement>(
      card,
      '.mv-cross-banner [data-action^="return-"]',
    ).map((b) => b.dataset.action);
    expect(bannerActions).toEqual(["return-balanced", "return-sensor"]);
    const promotedSensorBtn = requireButton(card, '.mv-cross-banner [data-action="return-sensor"]');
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
    await settle(card);
    expect(toasts.events.map((e) => e.message)).toContain("Sensor control sent to all units");

    // Mid-batch failure on Auto button reports already-updated unit.
    const autoBtn = requireButton(card, ".mv-preset-sensor");
    await vi.waitFor(() => {
      expect(autoBtn.disabled).toBe(false);
    });
    callService.mockReset();
    callService.mockResolvedValueOnce(undefined);
    callService.mockRejectedValueOnce(new Error("bus timeout"));
    autoBtn.click();
    await vi.waitFor(() => {
      expect(requireEl(card, ".mv-error-box").textContent).toContain(
        "Bedroom failed (bus timeout). Already updated: Living.",
      );
    });

    // Mid-batch failure on plain unit during banner Sensor control also reports already-updated sensor unit.
    push(
      makeMixedSensorHousePayload({
        active_cross_ventilation: makeActiveCrossVentilation({
          active: true,
          supply_units: ["Living"],
          extract_units: ["Bath"],
          supply_flow: 60,
          extract_flow: 60,
        }),
      }),
    );
    await card.updateComplete;
    callService.mockReset();
    callService.mockResolvedValueOnce(undefined);
    callService.mockRejectedValueOnce(new Error("bath timeout"));
    requireButton(card, '.mv-cross-banner [data-action="return-sensor"]').click();
    await vi.waitFor(() => {
      expect(requireEl(card, ".mv-error-box").textContent).toContain(
        "Bath failed (bath timeout). Already updated: Living.",
      );
    });
  });

  it("toasts when sensor control is already active and localizes empty errors in DE", async () => {
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const callService = mockCallService(async () => {
      throw {};
    });
    const { hass, push } = makeSubHass(
      makeHouseWithUnits(
        [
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
        { language: "de" },
      ),
      { callService },
    );
    const card = mountHouse({ show_header: true, language: "de" }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-preset-sensor")).not.toBeNull();
    });

    // Empty error object falls back to localized German "Unbekannter Fehler".
    requireButton(card, ".mv-house-presets-seg .mv-preset-btn").click();
    await vi.waitFor(() => {
      expect(requireEl(card, ".mv-error-box").textContent).toContain("Unbekannter Fehler");
    });

    // Clicking Auto when already active sends 0 writes, clears _actionError, and shows DE info toast.
    callService.mockClear();
    requireButton(card, ".mv-preset-sensor").click();
    await card.updateComplete;
    expect(callService).not.toHaveBeenCalled();
    expect(queryEl(card, ".mv-error-box")).toBeNull();
    expect(toasts.events.map((e) => e.message)).toContain("Sensorregelung ist bereits aktiv");

    // Banner Sensor control when sensor units are active & plain units already balanced also toasts with 0 writes.
    card.setConfig({ show_header: true, language: "en" });
    push(
      makeHouseWithUnits(
        [
          makeHouseUnit({
            key: "slave_2",
            name: "Living",
            operation_mode: "automatic",
            default_sensor_mode: "automatic",
          }),
          makeHouseUnit({
            key: "slave_3",
            name: "Bath",
            operation_mode_entity_id: null,
            default_sensor_mode: null,
            supply_air_flow: 35,
            extract_air_flow: 35,
          }),
        ],
        {
          language: "en",
          active_cross_ventilation: makeActiveCrossVentilation({
            active: true,
            supply_units: ["Living"],
            extract_units: ["Bath"],
            supply_flow: 35,
            extract_flow: 35,
          }),
        },
      ),
    );
    await card.updateComplete;
    toasts.clear();
    requireButton(card, '.mv-cross-banner [data-action="return-sensor"]').click();
    await card.updateComplete;
    expect(callService).not.toHaveBeenCalled();
    expect(toasts.events.map((e) => e.message)).toContain("Sensor control is already active");
  });

  it("renders filter-soon chip navigation and capacity utilization tooltips cleanly", async () => {
    window.history.replaceState(null, "", "/meltem-ventilation/overview");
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
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-house-kpis")).not.toBeNull();
    });

    const supplyCell = requireEl(card, ".mv-flow-cell.is-supply");
    const extractCell = requireEl(card, ".mv-flow-cell.is-extract");
    expect(supplyCell.getAttribute("title")).toBe("32% of 297 m³/h total installed capacity");
    expect(extractCell.getAttribute("title")).toBe("34% of 297 m³/h total installed capacity");
    expect(supplyCell.querySelector(".mv-sr-only")?.textContent).toBe(
      "32% of 297 m³/h total installed capacity",
    );

    // Standalone card renders filter-soon chip as static span (no dead relative link).
    const staticFilterChip = requireEl(card, ".mv-house-header-end span.mv-chip.is-warn");
    expect(staticFilterChip.textContent).toContain("Filter: 22 d");
    expect(staticFilterChip.getAttribute("title")).toContain("Bath (22\u00a0d)");

    // Enabling room_navigation_enabled upgrades chip to a button navigating to unit/maintenance view.
    card.setConfig({ show_header: true, room_navigation_enabled: true });
    await card.updateComplete;
    const nav = captureEvents<{ replace: boolean }>(window, "location-changed");
    const navFilterBtn = requireButton(card, ".mv-house-header-end button.mv-chip.is-warn");
    expect(navFilterBtn.textContent).toContain("Filter: 22 d");
    navFilterBtn.click();
    expect(nav.events).toHaveLength(1);
    expect(window.location.pathname).toBe("/meltem-ventilation/room-slave_4");

    push(
      makeHousePayload({
        units: [
          makeHouseUnit({ key: "slave_2", name: "Living", days_until_filter_change: 18 }),
          makeHouseUnit({ key: "slave_4", name: "Bath", days_until_filter_change: 22 }),
        ],
      }),
    );
    await card.updateComplete;
    const multiBtn = requireButton(card, ".mv-house-header-end button.mv-chip.is-warn");
    expect(multiBtn.textContent).toContain("2 filters due soon");
    multiBtn.click();
    expect(nav.events).toHaveLength(2);
    expect(window.location.pathname).toBe("/meltem-ventilation/maintenance");
  });

  it("keeps alert and error live regions persistently mounted with .is-empty and restores focus when dismissing _actionError", async () => {
    const payload = makeHousePayload({ alerts: [] });
    const card = mountHouse(
      { show_header: true },
      makeMockHass({
        callWS: async () => payload,
        callService: async () => {
          throw new Error("Bus write rejected");
        },
      }),
    );

    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-house-kpis")).not.toBeNull();
    });
    await card.updateComplete;

    const alertStack = requireEl(card, '.mv-alert-stack[role="status"]');
    expect(alertStack.classList.contains("is-empty")).toBe(true);

    const errorLive = requireEl(card, '.mv-house-error-live[role="alert"]');
    expect(errorLive.classList.contains("is-empty")).toBe(true);
    expect(queryEl(card, ".mv-error-box")).toBeNull();

    // Triggering action error activates error live region; dismissing restores focus to an enabled button.
    requireButton(card, ".mv-house-presets-seg .mv-seg-btn").click();
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-error-box")).not.toBeNull();
    });
    expect(errorLive.classList.contains("is-empty")).toBe(false);

    const closeBtn = requireButton(card, ".mv-error-box .mv-retry-btn");
    closeBtn.focus();
    closeBtn.click();
    await card.updateComplete;

    expect(queryEl(card, ".mv-error-box")).toBeNull();
    expect(errorLive.classList.contains("is-empty")).toBe(true);
    await vi.waitFor(() => {
      const activeEl = card.shadowRoot?.activeElement;
      expect(activeEl).toBeInstanceOf(HTMLButtonElement);
      if (activeEl instanceof HTMLButtonElement) {
        expect(activeEl.disabled).toBe(false);
      }
    });
  });

  it("dismisses confirm bar and custom drawer on document-level Escape even when focus moved outside, ignoring while busy", async () => {
    const pendingApply = createDeferred<void>();
    const callService = mockCallService(() => pendingApply.promise);
    const { hass } = makeSubHass(makeRichHousePayload(), { callService });
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-preset-off")).not.toBeNull();
    });

    // Open All Off confirm bar, focus an external button, and press Escape on document.
    requireButton(card, ".mv-preset-off").click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-confirm-bar")).not.toBeNull();
    const externalBtn = document.createElement("button");
    document.body.appendChild(externalBtn);
    externalBtn.focus();
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    await card.updateComplete;
    expect(queryEl(card, ".mv-confirm-bar")).toBeNull();

    // Document Escape is ignored while Custom Apply is in flight.
    requireButton(card, ".mv-preset-custom").click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).not.toBeNull();
    requireButton(card, ".mv-custom-actions .mv-btn-tonal").click();
    await card.updateComplete;
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).not.toBeNull();

    pendingApply.resolve();
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-custom-panel")).toBeNull();
    });

    // Disconnecting removes the document Escape listener and reconnecting keeps confirm bar closed.
    requireButton(card, ".mv-preset-off").click();
    await card.updateComplete;
    card.remove();
    const detachedEsc = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(detachedEsc);
    expect(detachedEsc.defaultPrevented).toBe(false);
    document.body.appendChild(card);
    await card.updateComplete;
    expect(queryEl(card, ".mv-confirm-bar")).toBeNull();
  });

  it("clears stale drawers and expanded alerts on offline transitions, empty payloads, and hass detach", async () => {
    const richPayload = makeRichHousePayload();
    const { hass, push } = makeSubHass(richPayload);
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-house-alerts-toggle")).not.toBeNull();
    });

    // Expand alerts and open All Off confirm bar.
    requireButton(card, ".mv-house-alerts-toggle").click();
    requireButton(card, ".mv-preset-off").click();
    await card.updateComplete;
    expect(queryAll(card, ".mv-alert-row")).toHaveLength(3);
    expect(queryEl(card, ".mv-confirm-bar")).not.toBeNull();

    // Gateway offline clears the open confirm bar and collapsing alerts resets expansion state.
    push({ ...richPayload, gateway_connected: false, alerts: [] });
    await card.updateComplete;
    expect(queryEl(card, ".mv-confirm-bar")).toBeNull();

    // Gateway back online -> confirm bar stays closed and alerts start collapsed again.
    push(richPayload);
    await card.updateComplete;
    expect(queryEl(card, ".mv-confirm-bar")).toBeNull();
    expect(queryAll(card, ".mv-alert-row")).toHaveLength(2);

    // Empty payload also closes an open Custom drawer.
    requireButton(card, ".mv-preset-custom").click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).not.toBeNull();
    push(makeHousePayload({ found: false, configured_unit_count: 0 }));
    await card.updateComplete;
    expect(queryEl(card, ".mv-empty-state")).not.toBeNull();
    push(richPayload);
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).toBeNull();

    // Detaching hass closes open drawer, disables controls, and clears hass getter.
    requireButton(card, ".mv-preset-custom").click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).not.toBeNull();
    card.hass = undefined;
    await card.updateComplete;
    expect(card.hass).toBeUndefined();
    expect(queryEl(card, ".mv-custom-panel")).toBeNull();
    expect(requireButton(card, ".mv-preset-custom").disabled).toBe(true);
  });

  it("aborts in-flight sequential batch and airflow writes cleanly on disconnect without stale writes or toasts", async () => {
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");

    // 1) Sequential batch aborts before unit #2 when card disconnects mid-write, and reconnecting clears busy lock.
    const unit1Write = createDeferred<void>();
    const batchService = mockCallService(() => unit1Write.promise);
    const card1 = mountHouse(
      { show_header: true },
      makeSubHass(makeHousePayload(), { callService: batchService }).hass,
    );
    await vi.waitFor(() => {
      expect(queryEl(card1, ".mv-house-presets-seg")).not.toBeNull();
    });
    requireButton(card1, ".mv-house-presets-seg .mv-preset-btn").click();
    await card1.updateComplete;
    expect(batchService).toHaveBeenCalledTimes(1);
    card1.remove();
    unit1Write.resolve();
    await settle();
    expect(batchService).toHaveBeenCalledTimes(1);
    expect(toasts.events).toHaveLength(0);

    document.body.appendChild(card1);
    await card1.updateComplete;
    expect(requireButton(card1, ".mv-house-presets-seg .mv-preset-btn").disabled).toBe(false);
    card1.remove();

    // 2) Airflow write resolving after disconnect emits no stale toast.
    const okWrite = createDeferred<void>();
    const card2 = mountHouse(
      { show_header: true },
      makeSubHass(makeRichHousePayload(), { callService: mockCallService(() => okWrite.promise) })
        .hass,
    );
    await vi.waitFor(() => {
      expect(queryEl(card2, '[data-action="return-balanced"]')).not.toBeNull();
    });
    requireButton(card2, '[data-action="return-balanced"]').click();
    await card2.updateComplete;
    card2.remove();
    okWrite.resolve();
    await settle();
    expect(toasts.events).toHaveLength(0);

    // 3) Airflow write rejecting after disconnect emits no stale error toast.
    const errWrite = createDeferred<void>();
    const card3 = mountHouse(
      { show_header: true },
      makeSubHass(makeRichHousePayload(), { callService: mockCallService(() => errWrite.promise) })
        .hass,
    );
    await vi.waitFor(() => {
      expect(queryEl(card3, '[data-action="return-balanced"]')).not.toBeNull();
    });
    requireButton(card3, '[data-action="return-balanced"]').click();
    await card3.updateComplete;
    card3.remove();
    errWrite.reject(new Error("late failure"));
    await settle();
    expect(toasts.events).toHaveLength(0);
  });

  it("supports callWS-only fallback watching, post-load WS error banner recovery, and clean disconnect", async () => {
    let shouldFail = false;
    const payload = makeHousePayload({
      alerts: [
        makeAlertItem({
          code: "w1",
          severity: "warning",
          title: "Filter due",
          detail: "Replace",
          unit_key: "slave_2",
          entity_id: "binary_sensor.living_filter",
        }),
      ],
    });
    const callWS = mockCallWS(async () => {
      if (shouldFail) throw new Error("refresh lost");
      return payload;
    });
    const callService = mockCallService();
    const makeFallbackHass = (presetState: string, updated: string): MockHomeAssistant =>
      makeMockHass({
        states: {
          "select.slave_2_preset_mode": { state: presetState, last_updated: updated },
          "switch.slave_2_intensive": { state: "off", last_updated: "t1" },
          "binary_sensor.living_filter": { state: "on", last_updated: "t1" },
        },
        callWS,
        callService,
      });

    const card = mountHouse({ show_header: true }, makeFallbackHass("medium", "t1"));
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-house-kpis")).not.toBeNull();
    });
    expect(callWS).toHaveBeenCalledWith({ type: WS_HOUSE_TYPE, language: "en" });
    const initialCalls = callWS.mock.calls.length;

    // Updating a watched unit preset_mode entity triggers fallback refresh.
    card.hass = makeFallbackHass("low", "t2");
    await vi.waitFor(() => {
      expect(callWS.mock.calls.length).toBeGreaterThan(initialCalls);
    });

    // Post-action fallback refresh failure shows error banner while keeping live KPIs visible, and Retry recovers.
    shouldFail = true;
    requireButtonByText(card, ".mv-preset-btn", "Low").click();
    await vi.waitFor(() => {
      expect(requireEl(card, ".mv-error-box").textContent).toContain("refresh lost");
    });
    expect(queryEl(card, ".mv-house-kpis")).not.toBeNull();

    shouldFail = false;
    requireButton(card, ".mv-error-box .mv-retry-btn").click();
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-error-box")).toBeNull();
    });

    card.remove();
    expect(card.isConnected).toBe(false);
  });

  it("avoids redundant fallback refetches on display-only setConfig, refetches on language change, rejects unsafe paths, and refreshes after writes", async () => {
    const payload = makeRichHousePayload();
    const callWS = mockCallWS(async () => payload);
    const callService = mockCallService();
    const card = mountHouse(
      {
        type: "custom:meltem-house-control-card",
        show_header: true,
        cross_ventilation_path: "javascript:alert(1)",
      },
      makeMockHass({ callWS, callService }),
    );
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-cross-banner")).not.toBeNull();
    });

    // Unsafe cross_ventilation_path schemes/protocol-relative URLs are rejected.
    expect(queryEl(card, ".mv-house-cv-link")).toBeNull();
    expect(queryEl(card, '[data-action="open-studio"]')).toBeNull();
    card.setConfig({ show_header: true, cross_ventilation_path: "https://evil.example/cv" });
    await card.updateComplete;
    expect(queryEl(card, ".mv-house-cv-link")).toBeNull();
    card.setConfig({ show_header: true, cross_ventilation_path: "//evil.example/cv" });
    await card.updateComplete;
    expect(queryEl(card, ".mv-house-cv-link")).toBeNull();

    // Display-only setConfig (including null/array/blank inputs) must not refetch or close an open confirm bar.
    const callsAfterInit = callWS.mock.calls.length;
    requireButton(card, ".mv-preset-off").click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-confirm-bar")).not.toBeNull();

    card.setConfig({ show_header: false, cross_ventilation_path: "   ", language: "   " });
    await card.updateComplete;
    expect(callWS).toHaveBeenCalledTimes(callsAfterInit);
    expect(queryEl(card, ".mv-card-header")).toBeNull();
    expect(queryEl(card, ".mv-confirm-bar")).not.toBeNull();

    card.setConfig(null);
    card.setConfig(["bad"] as unknown as HouseCardConfig);
    await card.updateComplete;
    expect(callWS).toHaveBeenCalledTimes(callsAfterInit);

    // Changing language in setConfig triggers a fresh WS fetch with the new language.
    card.setConfig({ show_header: true, language: "de" });
    await vi.waitFor(() => {
      expect(callWS).toHaveBeenCalledWith({ type: WS_HOUSE_TYPE, language: "de" });
    });

    // Fallback airflow write triggers post-action WS refresh.
    const callsBeforeAirflow = callWS.mock.calls.length;
    requireButton(card, '[data-action="return-balanced"]').click();
    await vi.waitFor(() => {
      expect(callWS.mock.calls.length).toBeGreaterThan(callsBeforeAirflow);
    });
    await settle(card);

    // Fallback partial sequential batch failure also refreshes so unit #1's updated state is reflected.
    const callsBeforePartial = callWS.mock.calls.length;
    callService.mockReset();
    callService.mockResolvedValueOnce(undefined);
    callService.mockRejectedValueOnce(new Error("unit 2 offline"));
    requireButton(card, ".mv-house-presets-seg .mv-preset-btn").click();
    await vi.waitFor(() => {
      expect(requireEl(card, ".mv-error-box").textContent).toContain(
        "Bereits aktualisiert: Living",
      );
      expect(callWS.mock.calls.length).toBeGreaterThan(callsBeforePartial);
    });
  });

  it("renders architectural house airflow graphic across normal, cross-vent, idle, offline, multi-card UID, and visibility-paused states", async () => {
    const ioCallbacks: IntersectionObserverCallback[] = [];
    class FakeIntersectionObserver {
      constructor(cb: IntersectionObserverCallback) {
        ioCallbacks.push(cb);
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);

    const crossVentPayload = makeHouseWithUnits(
      [
        makeHouseUnit({
          key: "slave_2",
          name: "Living",
          supply_air_flow: 30,
          extract_air_flow: 0,
          operation_mode: "unbalanced",
        }),
        makeHouseUnit({
          key: "slave_3",
          name: "Bedroom",
          supply_air_flow: 30,
          extract_air_flow: 0,
          operation_mode: "unbalanced",
        }),
        makeHouseUnit({
          key: "slave_4",
          name: "Bath",
          max_airflow: 97,
          supply_air_flow: 0,
          extract_air_flow: 60,
          operation_mode: "unbalanced",
        }),
      ],
      {
        total_supply_air_flow: 60,
        total_extract_air_flow: 60,
        total_airflow_balance: 0,
        pending_unit_count: 1,
        active_cross_ventilation: makeActiveCrossVentilation({
          active: true,
          supply_units: ["Living", "Bedroom"],
          extract_units: ["Bath"],
          supply_flow: 60,
          extract_flow: 60,
        }),
      },
    );

    const { hass: hassA, push } = makeSubHass(crossVentPayload);
    const cardA = mountHouse({ show_header: true }, hassA);
    const cardB = mountHouse({ show_header: true }, makeSubHass(crossVentPayload).hass);

    await vi.waitFor(() => {
      expect(queryEl(cardA, ".mv-house-kpis.is-crossvent")).not.toBeNull();
      expect(queryEl(cardB, ".mv-house-kpis.is-crossvent")).not.toBeNull();
    });

    // Pure-geometry SVG with zero <text> nodes and unique per-instance gradient IDs across 2 cards.
    const svgA = requireEl<SVGSVGElement>(cardA, ".mv-hf-svg");
    const svgB = requireEl<SVGSVGElement>(cardB, ".mv-hf-svg");
    expect(svgA.querySelectorAll("text")).toHaveLength(0);
    expect(svgA.getAttribute("aria-hidden")).toBe("true");
    const gradsA = Array.from(svgA.querySelectorAll("linearGradient")).map((el) => el.id);
    const gradsB = Array.from(svgB.querySelectorAll("linearGradient")).map((el) => el.id);
    expect(gradsA).toHaveLength(2);
    expect(gradsB).toHaveLength(2);
    expect(gradsA[0]).not.toBe(gradsB[0]);
    expect(gradsA[1]).not.toBe(gradsB[1]);

    // Active cross-ventilation shows interior streamline + compact per-side room breakdowns.
    expect(svgA.querySelector(".mv-hf-flow-line.is-interior")).not.toBeNull();
    expect(requireEl(cardA, ".mv-flow-cell.is-supply .mv-flow-meta").textContent).toBe(
      "Bedroom 30 · Living 30",
    );
    expect(requireEl(cardA, ".mv-flow-cell.is-extract .mv-flow-meta").textContent).toBe("Bath 60");
    expect(requireEl(cardA, ".mv-hf-overlay").textContent).toContain("Balanced");

    // IntersectionObserver & document visibilitychange pause both the house SVG and pending status chip.
    const pendingChip = requireEl(cardA, ".mv-pending-pulse");
    expect(svgA.classList.contains("is-paused")).toBe(false);
    expect(pendingChip.classList.contains("is-paused")).toBe(false);

    ioCallbacks[0]?.(
      [{ isIntersecting: false } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    await cardA.updateComplete;
    expect(requireEl(cardA, ".mv-hf-svg").classList.contains("is-paused")).toBe(true);
    expect(requireEl(cardA, ".mv-pending-pulse").classList.contains("is-paused")).toBe(true);

    ioCallbacks[0]?.(
      [{ isIntersecting: true } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    await cardA.updateComplete;
    expect(requireEl(cardA, ".mv-hf-svg").classList.contains("is-paused")).toBe(false);

    const origHidden = Object.getOwnPropertyDescriptor(document, "hidden");
    try {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
      await cardA.updateComplete;
      expect(requireEl(cardA, ".mv-hf-svg").classList.contains("is-paused")).toBe(true);

      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
      document.dispatchEvent(new Event("visibilitychange"));
      await cardA.updateComplete;
      expect(requireEl(cardA, ".mv-hf-svg").classList.contains("is-paused")).toBe(false);
    } finally {
      if (origHidden) {
        Object.defineProperty(document, "hidden", origHidden);
      } else {
        Reflect.deleteProperty(document, "hidden");
      }
    }

    // Stopped 0/0 renders static idle arrows with zero animated flow lines.
    push(
      makeHousePayload({
        total_supply_air_flow: 0,
        total_extract_air_flow: 0,
        total_airflow_balance: 0,
      }),
    );
    await cardA.updateComplete;
    expect(queryAll(cardA, ".mv-hf-flow-line")).toHaveLength(0);
    expect(queryAll(cardA, ".mv-hf-idle")).toHaveLength(2);

    // Incomplete totals render static idle arrows, muted dash inside the house, and tooltip outside any <button>.
    push(
      makeHousePayload({
        totals_complete: false,
        total_supply_air_flow: null,
        total_extract_air_flow: null,
        total_airflow_balance: null,
        unknown_units: ["Bath"],
      }),
    );
    await cardA.updateComplete;
    expect(queryAll(cardA, ".mv-hf-flow-line")).toHaveLength(0);
    expect(queryEl(cardA, "div.mv-balance-cell.mv-hf-center")).not.toBeNull();
    expect(queryEl(cardA, "button.mv-balance-cell")).toBeNull();
    expect(queryEl(cardA, ".mv-hf-stage .mv-hf-val.is-muted")?.textContent).toBe("—");
    expect(queryEl(cardA, ".mv-hf-stage .mv-incomplete-wrap")).toBeNull();
    expect(queryEl(cardA, ".mv-incomplete-wrap mv-tooltip")).not.toBeNull();

    // Gateway offline or zero available units freeze animated streams into static idle arrows even with non-zero totals.
    push(
      makeHousePayload({
        gateway_connected: false,
        total_supply_air_flow: 90,
        total_extract_air_flow: 90,
        total_airflow_balance: 0,
      }),
    );
    await cardA.updateComplete;
    expect(queryAll(cardA, ".mv-hf-flow-line")).toHaveLength(0);
    expect(queryAll(cardA, ".mv-hf-idle")).toHaveLength(2);

    push(
      makeHousePayload({
        gateway_connected: true,
        available_unit_count: 0,
        total_supply_air_flow: 90,
        total_extract_air_flow: 90,
        total_airflow_balance: 0,
      }),
    );
    await cardA.updateComplete;
    expect(queryAll(cardA, ".mv-hf-flow-line")).toHaveLength(0);
    expect(queryAll(cardA, ".mv-hf-idle")).toHaveLength(2);

    // Unbalanced active cross-ventilation marks house SVG .is-unbalanced with asymmetric arrow widths.
    push(
      makeHousePayload({
        available_unit_count: 2,
        total_supply_air_flow: 80,
        total_extract_air_flow: 50,
        total_airflow_balance: 30,
        active_cross_ventilation: {
          active: true,
          supply_units: ["Living"],
          extract_units: ["Bath"],
          supply_flow: 80,
          extract_flow: 50,
        },
      }),
    );
    await cardA.updateComplete;
    expect(requireEl(cardA, ".mv-hf-svg").classList.contains("is-unbalanced")).toBe(true);
    expect(requireEl(cardA, ".mv-hf-flow-line.is-supply").getAttribute("stroke-width")).toBe("3.1");
    expect(requireEl(cardA, ".mv-hf-flow-line.is-extract").getAttribute("stroke-width")).toBe("2");

    // Fallback houseMax when units array is empty still animates active totals cleanly.
    push(
      makeHousePayload({
        units: [],
        total_supply_air_flow: 60,
        total_extract_air_flow: 60,
        total_airflow_balance: 0,
      }),
    );
    await cardA.updateComplete;
    expect(queryAll(cardA, ".mv-hf-flow-line")).toHaveLength(2);

    cardB.remove();
  });
});
