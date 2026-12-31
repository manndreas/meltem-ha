import { describe, expect, it } from "vitest";

import {
  mergeAnchorTimeline,
  resolveLiveEntityValue,
  seriesEntityId,
} from "../src/cards/climate_chart/climate-chart-logic.ts";
import {
  buildDefaultFavoriteName,
  computeCrossVentPlan,
  draftFromActiveCrossVent,
  rolesMatchSuggestion,
  swapRoles,
} from "../src/cards/cross_vent/cross-vent-logic.ts";
import {
  formatSyncAllSummary,
  hasScheduleProfileCompatibilityWarning,
  isDifferingColumn,
  profileScheduleRank,
  resolveAlignTargets,
  resolveSelectedUnitKey,
} from "../src/cards/device_config_hub/device-config-hub-logic.ts";
import { sortHouseAlerts } from "../src/cards/house/house-logic.ts";
import {
  copyTargetIncompatibleLabels,
  formatScheduleModeShort,
  formatScheduleModeSummary,
  scheduleModeLabelKey,
  scheduleModeTone,
} from "../src/cards/schedule/schedule-logic.ts";
import {
  buildEntityWatchKey,
  computeWriteStatusBadge,
  formatDehumTooltip,
  tCard,
} from "../src/cards/shared.ts";
import {
  formatWriteKeyLabel,
  readGroupLabel,
  selfTestProgress,
  selfTestReasonLabelKey,
  selfTestStepLabelKey,
  selfTestStepTargetAirflow,
  selfTestVerdictLabelKey,
  selfTestVerdictTone,
} from "../src/cards/system_health/system-health-logic.ts";
import {
  buildControlCurveGeometry,
  buildOrderedSettingWrites,
  buildSettingsBatchPayload,
  type CurveKind,
  computeDirtyKeys,
  effectiveSettingValue,
  effectiveSwitchValue,
  findField,
  findSwitchField,
  hasAnyDeviceKey,
  validateSettingDrafts,
} from "../src/cards/unit_settings/unit-settings-logic.ts";
import { extractHaErrorMessage, localizeHaErrorCode } from "../src/errors.ts";
import { COMMON_UI_I18N, type CommonUiI18nKey } from "../src/generated/i18n/common.ts";
import type {
  AlertItemPayload,
  AlertSeverity,
  ClimateHistoryMetaPayload,
  CrossVentilationUnitPayload,
  ScheduleModeKind,
  SelfTestStepKey,
  SelfTestUnitVerdict,
  SystemHealthSelfTestPayload,
  WriteStatusKind,
} from "../src/generated/ws_types.ts";
import { ownGet, ownSet, resolveTemperatureUnit } from "../src/shared/format.ts";
import { sanitizeMarkdownErrorText } from "../src/strategy.ts";
import {
  makeDeviceConfigHubUnit,
  makeScheduleCopyTarget,
  makeUnitSettingsPayload,
} from "./helpers/fixtures.ts";
import { makeMockHass } from "./helpers/hass.ts";

const PROTO_KEYS = ["constructor", "toString", "__proto__", "valueOf", "hasOwnProperty"] as const;

describe("prototype-pollution lookup hygiene", () => {
  it("ownGet and ownSet ignore inherited Object.prototype keys and store __proto__ safely", () => {
    const plain: Record<string, string> = { known: "ok" };
    expect(ownGet(plain, "known")).toBe("ok");
    expect(ownGet(null, "known")).toBeUndefined();
    expect(ownGet(undefined, "known")).toBeUndefined();
    expect(ownGet(plain, null)).toBeUndefined();

    for (const key of PROTO_KEYS) {
      expect(ownGet(plain, key)).toBeUndefined();
    }

    const mutable: Record<string, string> = {};
    ownSet(mutable, "__proto__", "supply");
    expect(Object.getPrototypeOf(mutable)).toBe(Object.prototype);
    expect(Object.hasOwn(mutable, "__proto__")).toBe(true);
    expect(ownGet(mutable, "__proto__")).toBe("supply");
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("rejects prototype keys in error localization, strategy escaping, and temperature units", () => {
    const hass = makeMockHass({
      config: { unit_system: { temperature: "°F" } },
      states: {},
    });

    for (const key of PROTO_KEYS) {
      expect(localizeHaErrorCode(key, "en")).toBeNull();
      expect(localizeHaErrorCode(key, "de")).toBeNull();
      expect(extractHaErrorMessage({ code: key }, "Fallback", "en")).toBe(key);
      expect(resolveTemperatureUnit(hass, key)).toBe("°F");
      expect(sanitizeMarkdownErrorText(key, "fallback")).toBe(key.replaceAll("_", "&#95;"));
    }
  });

  it("rejects prototype keys in shared card i18n, templates, watch keys, and write badges", () => {
    const common = COMMON_UI_I18N.en;
    for (const key of PROTO_KEYS) {
      expect(tCard(COMMON_UI_I18N, "en", key as CommonUiI18nKey)).toBe("");
      expect(formatDehumTooltip(true, 5, 10, "en", `{${key}}`)).toBe(`{${key}}`);
      expect(computeWriteStatusBadge(key as WriteStatusKind, "detail", common)).toBeNull();
      expect(buildEntityWatchKey({}, [key])).toBe(`${key}::`);
    }
  });

  it("ignores prototype keys in alert sorting and system-health self-test/read-group lookups", () => {
    const alerts: AlertItemPayload[] = [
      ...PROTO_KEYS.map((key, idx) => ({
        code: `proto_${idx}`,
        severity: key as AlertSeverity,
        title: key,
        detail: key,
        unit_key: null,
        entity_id: null,
        navigation_path: null,
      })),
      {
        code: "real_err",
        severity: "error",
        title: "Err",
        detail: "Err",
        unit_key: null,
        entity_id: null,
        navigation_path: null,
      },
    ];
    const sorted = sortHouseAlerts(alerts);
    expect(sorted[0].code).toBe("real_err");

    for (const key of PROTO_KEYS) {
      expect(readGroupLabel(key, "en")).toBe(key);
      expect(formatWriteKeyLabel(key, "en")).toBe(key);
      expect(formatWriteKeyLabel(`control_setting:${key}`, "en")).toContain(key);
      expect(formatWriteKeyLabel(`external_input:${key}`, "en")).toContain(key);
      expect(formatWriteKeyLabel(`device_setting:${key}`, "en")).toContain(key);
      expect(formatWriteKeyLabel(`device_setting:${key}`, "de")).toContain(key);
      expect(selfTestReasonLabelKey(key)).toBeNull();
      expect(selfTestVerdictTone(key as SelfTestUnitVerdict)).toBe("muted");
      expect(selfTestVerdictLabelKey(key as SelfTestUnitVerdict)).toBe("selftest_verdict_skipped");
      expect(selfTestStepLabelKey(key as SelfTestStepKey)).toBe("preset_low");
      expect(selfTestStepTargetAirflow(key as SelfTestStepKey)).toBe(0);

      const st: SystemHealthSelfTestPayload = {
        status: "running",
        can_run: false,
        started_at: null,
        finished_at: null,
        current_room_key: "slave_2",
        current_step: key as SelfTestStepKey,
        completed_units: 0,
        total_units: 2,
        units: [],
      };
      expect(selfTestProgress(st)).toEqual({
        completedSteps: 0,
        totalSteps: 6,
        currentUnitIndex: 1,
      });
    }
  });

  it("handles prototype unit keys safely across cross-ventilation, climate-chart, and unit-settings logic", () => {
    const units: CrossVentilationUnitPayload[] = PROTO_KEYS.map((key, idx) => ({
      key,
      name: `Room ${idx}`,
      device_id: `dev_${idx}`,
      max_airflow: 100,
      available: true,
      initializing: false,
      frost_protection_active: false,
      supply_air_flow: 40,
      extract_air_flow: 40,
      level_source: "measured",
      operation_mode: "manual",
      operation_mode_entity_id: null,
      default_sensor_mode: null,
      write_status: null,
      write_status_detail: null,
      extract_air_temperature: 21,
      humidity_extract_air: 45,
      co2_extract_air: 600,
      entities: {},
    }));

    const emptyRoles: Record<string, "supply" | "neutral" | "extract"> = {};
    expect(buildDefaultFavoriteName(units, emptyRoles)).toBe("");
    const plan = computeCrossVentPlan(units, emptyRoles, 60, true);
    expect(plan.supplyAssignments).toEqual([]);
    expect(plan.extractAssignments).toEqual([]);

    const derived = draftFromActiveCrossVent(units, {
      active: false,
      supply_units: [],
      extract_units: [],
      supply_flow: 0,
      extract_flow: 0,
    }).roles;
    expect(Object.getPrototypeOf(derived)).toBe(Object.prototype);
    expect(ownGet(derived, "__proto__")).toBe("neutral");
    const swapped = swapRoles(derived);
    expect(ownGet(swapped, "__proto__")).toBe("neutral");
    expect(
      rolesMatchSuggestion(units, emptyRoles, {
        kind: "summer_cooling",
        supplyKeys: [],
        extractKeys: [],
        outdoorTemp: 15,
        warmestTemp: 23,
      }),
    ).toBe(true);

    const meta: ClimateHistoryMetaPayload = {
      found: true,
      language: "en",
      server_now_utc: "2026-12-30T00:00:00+00:00",
      entry_id: "e1",
      scope: "room",
      unit_key: "slave_2",
      name: "Living",
      profile_label: "M-WRG-II",
      available: true,
      initializing: false,
      gateway_connected: true,
      operation_mode: "manual",
      humidity_starting_point: null,
      co2_starting_point: null,
      entities: {},
      live: {},
      available_units: [],
      compare_units: [],
    };
    for (const key of PROTO_KEYS) {
      expect(
        seriesEntityId({ key, labelText: key, color: "#000", strokeWidth: 2 }, meta),
      ).toBeUndefined();
      expect(resolveLiveEntityValue(key, {}, meta)).toEqual({
        value: null,
        unavailable: false,
      });
      expect(mergeAnchorTimeline({}, [key])).toEqual([]);
      const curve = buildControlCurveGeometry(key as CurveKind, 55, 20, 80, 60);
      expect(Number.isFinite(curve.xStart)).toBe(true);
    }

    const settingsPayload = makeUnitSettingsPayload();
    for (const key of PROTO_KEYS) {
      expect(findField(settingsPayload, key)).toBeUndefined();
      expect(findSwitchField(settingsPayload, key)).toBeUndefined();
      expect(hasAnyDeviceKey(settingsPayload, [key])).toBe(false);
    }
    const protoDrafts: Record<string, number | boolean> = {};
    for (const key of PROTO_KEYS) {
      ownSet(protoDrafts, key, 42);
    }
    expect(computeDirtyKeys(settingsPayload, protoDrafts)).toEqual([]);
    expect(validateSettingDrafts(settingsPayload, protoDrafts)).toEqual([]);
    expect(buildOrderedSettingWrites(settingsPayload, protoDrafts)).toEqual([]);
    const swField = settingsPayload.device_switches.standby_close_flaps;
    expect(effectiveSwitchValue(swField, protoDrafts)).toBe(true);
    expect(effectiveSettingValue(settingsPayload.humidity_settings[0], protoDrafts)).toBe(60);

    const protoBatch = buildSettingsBatchPayload([
      { key: "__proto__", entity_id: "number.proto", value: 12 },
      { key: "constructor", entity_id: "switch.proto", value: false },
    ]);
    expect(Object.getPrototypeOf(protoBatch)).toBe(Object.prototype);
    expect(ownGet(protoBatch, "__proto__")).toBe(12);
    expect(ownGet(protoBatch, "constructor")).toBe(false);
  });

  it("handles prototype keys safely across schedule-logic and device-config-hub-logic", () => {
    const presets = { low: 10, medium: 30, high: 60 };
    const hubUnits = [
      makeDeviceConfigHubUnit({
        key: "slave_2",
        name: "Living room",
        differing_columns: ["presets"],
      }),
      makeDeviceConfigHubUnit({
        key: "slave_3",
        name: "Bedroom",
        profile: "ii_f",
        profile_label: "M-WRG-II (-F)",
      }),
    ];

    for (const key of PROTO_KEYS) {
      expect(scheduleModeLabelKey(key)).toBeNull();
      expect(scheduleModeTone(key)).toBe("off");
      expect(formatScheduleModeSummary(key, null, null, presets, "en")).toBe(key);
      expect(formatScheduleModeShort(key, null, null, presets, "en")).toBe("");
      const copyTarget = makeScheduleCopyTarget({
        key: "slave_3",
        name: "Bedroom",
        incompatible_modes: [key as ScheduleModeKind],
      });
      expect(copyTargetIncompatibleLabels(copyTarget, "en")).toEqual([key]);

      expect(isDifferingColumn(hubUnits[0], key)).toBe(false);
      expect(profileScheduleRank(key)).toBe(0);
      expect(hasScheduleProfileCompatibilityWarning(key, "ii_plain")).toBe(false);
      expect(hasScheduleProfileCompatibilityWarning("ii_fc", key)).toBe(true);
      expect(resolveSelectedUnitKey(hubUnits, key)).toBe("slave_2");
      expect(resolveAlignTargets(hubUnits, key)).toEqual([]);
    }

    expect(formatSyncAllSummary({}, 2, "en")).toContain("0");
    expect(formatSyncAllSummary(null, 2, "en")).toContain("2");
  });
});
