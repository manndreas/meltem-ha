import { describe, expect, it, vi } from "vitest";

import {
  airflowToFanPercentage,
  averageMeasuredAirflow,
  buildTileKpis,
  clampAirflow,
  computeActualMismatchText,
  computeAirChangeRateChip,
  computeAirflowHeadline,
  computeMeasuredSummaryValue,
  computeModeBadge,
  computeMoldRiskChip,
  computeRoomBadgeTone,
  computeRoomCardTone,
  computeRoomFanVisual,
  computeSideMeasuredDivergence,
  computeTileAlert,
  computeUnifiedTriggerInfo,
  computeWriteBadge,
  coupledSliderValue,
  effectiveFanAirflow,
  effectiveTargetPair,
  filterChipTone,
  formatDehumidifyTooltip,
  formatDewPointShort,
  formatHumidityKpiTooltip,
  hasUnifiedModeMenu,
  hrvStatusTooltip,
  humidityMoldTone,
  intensivePresetMeta,
  isFrostSplitBlocked,
  isRoomInitializing,
  isRoomStopped,
  isTransientWriteStatus,
  loadRememberedAirflow,
  operationModeOptionIcon,
  operationModeOptionLabel,
  POST_WRITE_RAMP_GRACE_MS,
  postWriteRampGraceRemainingMs,
  presetAirflowMeta,
  presetOptionIcon,
  presetOptionLabel,
  resolveActivePreset,
  resolveModeMenuOptions,
  resolveRoomKpiMode,
  resolveRoomLayout,
  resolveSplitMode,
  saveRememberedAirflow,
  stripUnitAlertPrefix,
} from "../src/cards/room/room-logic.ts";
import {
  co2ChipTone,
  isAutomatedOperationMode,
  isSensorControlledOperationMode as isSensorControlledMode,
} from "../src/cards/shared.ts";
import { COMMON_UI_I18N } from "../src/generated/i18n/common.ts";
import { ROOM_CARD_I18N } from "../src/generated/i18n/room.ts";
import { makeAlertItem, makeRoomPayload } from "./helpers/fixtures.ts";

describe("room-logic pure helpers", () => {
  const enRoom = ROOM_CARD_I18N.en;

  const enCommon = COMMON_UI_I18N.en;

  it("clamps airflow, resolves split mode, derives target/measured pairs, and round-trips HA fan percentages", () => {
    expect(clampAirflow(120, 97)).toBe(97);
    expect(clampAirflow(-5, 97)).toBe(0);
    expect(clampAirflow(Number.NaN, 0)).toBe(0);
    expect(clampAirflow(50, 0.4)).toBe(50);
    expect(clampAirflow(50, Number.POSITIVE_INFINITY)).toBe(50);
    expect(Object.is(clampAirflow(-0.2, 100), 0)).toBe(true);

    const balanced = makeRoomPayload();
    expect(resolveSplitMode(balanced, null)).toBe(false);
    expect(resolveSplitMode(balanced, true)).toBe(true);
    expect(
      resolveSplitMode(
        makeRoomPayload({ airflow_linked: false, supply_level: 50, extract_level: 30 }),
        null,
      ),
    ).toBe(true);
    expect(
      resolveSplitMode(
        makeRoomPayload({ airflow_linked: false, supply_level: 40, extract_level: 40 }),
        null,
      ),
    ).toBe(false);
    // Unbalanced extract-only shortcut with unknown extract target falls back to measured airflow.
    expect(
      resolveSplitMode(
        makeRoomPayload({
          airflow_linked: false,
          operation_mode: "unbalanced",
          supply_level: 0,
          extract_level: null,
          supply_measured: 0,
          extract_measured: 60,
        }),
        null,
      ),
    ).toBe(true);
    // Equal values once clamped to max_airflow stay coupled.
    expect(
      resolveSplitMode(
        makeRoomPayload({
          airflow_linked: false,
          max_airflow: 97,
          supply_level: 99,
          extract_level: 98,
        }),
        null,
      ),
    ).toBe(false);

    expect(
      effectiveTargetPair(makeRoomPayload({ supply_level: null, extract_level: null })),
    ).toEqual({ supply: 40, extract: 40, known: true });
    expect(
      effectiveTargetPair(
        makeRoomPayload({
          supply_level: Number.NaN,
          extract_level: Number.POSITIVE_INFINITY,
          supply_measured: 30,
          extract_measured: Number.NaN,
        }),
      ),
    ).toEqual({ supply: 30, extract: null, known: false });
    expect(
      effectiveTargetPair(
        makeRoomPayload({
          supply_level: null,
          extract_level: null,
          supply_measured: null,
          extract_measured: null,
        }),
      ),
    ).toEqual({ supply: null, extract: null, known: false });

    expect(
      averageMeasuredAirflow(makeRoomPayload({ supply_measured: 30, extract_measured: 50 })),
    ).toBe(40);
    expect(
      averageMeasuredAirflow(
        makeRoomPayload({ supply_measured: Number.NaN, extract_measured: 35.4 }),
      ),
    ).toBe(35);
    expect(
      averageMeasuredAirflow(makeRoomPayload({ supply_measured: null, extract_measured: null })),
    ).toBeNull();
    expect(
      Object.is(
        averageMeasuredAirflow(makeRoomPayload({ supply_measured: -0.2, extract_measured: -0 })),
        0,
      ),
    ).toBe(true);

    expect(coupledSliderValue({ supply: 0, extract: 50, known: true })).toBe(25);
    expect(coupledSliderValue({ supply: 35, extract: null, known: false })).toBe(35);
    expect(coupledSliderValue({ supply: null, extract: 35, known: false })).toBe(35);
    expect(coupledSliderValue({ supply: null, extract: null, known: false })).toBe(0);
    expect(coupledSliderValue({ supply: Number.NaN, extract: -0, known: false })).toBe(0);

    // Every value 0..97 (M-WRG-S) and 0..100 (M-WRG-II) round-trips HA percentage_to_ranged_value cleanly.
    for (const max of [97, 100]) {
      for (let v = 0; v <= max; v++) {
        const pct = airflowToFanPercentage(v, max);
        const decoded = pct > 0 ? Math.ceil((pct * max) / 100) : 0;
        expect(decoded).toBe(v);
      }
    }
  });

  it("detects stopped state and derives card tones and header icons", () => {
    const balanced = makeRoomPayload();

    // Intensive overrides (even when base mode is "off"), sensor-controlled modes at 0 m³/h,
    // and unknown (null) airflow are NOT stopped.
    expect(isSensorControlledMode("co2_control")).toBe(true);
    expect(isSensorControlledMode("manual")).toBe(false);
    expect(
      isRoomStopped(
        makeRoomPayload({
          operation_mode: "off",
          intensive_active: true,
          supply_level: 0,
          extract_level: 0,
          supply_measured: 80,
          extract_measured: 80,
        }),
      ),
    ).toBe(false);
    expect(
      isRoomStopped(
        makeRoomPayload({ operation_mode: "co2_control", supply_level: 0, extract_level: 0 }),
      ),
    ).toBe(false);
    expect(
      isRoomStopped(
        makeRoomPayload({
          operation_mode: "manual",
          supply_level: null,
          extract_level: null,
          supply_measured: null,
          extract_measured: null,
        }),
      ),
    ).toBe(false);
    expect(
      isRoomStopped(
        makeRoomPayload({
          operation_mode: "off",
          external_override_active: true,
          supply_level: 0,
          extract_level: 0,
          supply_measured: 60,
          extract_measured: 60,
        }),
      ),
    ).toBe(false);
    for (const appMode of ["interval", "temperature_program", "night_ventilation"] as const) {
      expect(
        isRoomStopped(
          makeRoomPayload({ operation_mode: appMode, supply_level: 0, extract_level: 0 }),
        ),
      ).toBe(false);
    }
    expect(isRoomStopped(makeRoomPayload({ operation_mode: "off" }))).toBe(true);
    expect(isRoomStopped(makeRoomPayload({ operation_mode: " off " }))).toBe(true);

    expect(computeRoomCardTone(balanced)).toBe("green");
    expect(
      computeRoomCardTone(
        makeRoomPayload({ operation_mode: "co2_control", supply_level: 0, extract_level: 0 }),
      ),
    ).toBe("green");
    expect(computeRoomCardTone(makeRoomPayload({ operation_mode: "co2_control" }))).toBe("green");
    expect(computeRoomCardTone(makeRoomPayload({ available: false }))).toBe("red");
    expect(computeRoomCardTone(makeRoomPayload({ write_status: "failed" }))).toBe("red");
    expect(
      computeRoomCardTone(
        makeRoomPayload({ alerts: [makeAlertItem({ severity: "error", title: "Fault" })] }),
      ),
    ).toBe("red");
    expect(computeRoomCardTone(makeRoomPayload({ frost_protection_active: true }))).toBe("blue");
    expect(computeRoomCardTone(makeRoomPayload({ write_status: "mismatch" }))).toBe("amber");
    expect(computeRoomCardTone(makeRoomPayload({ write_status: "unconfirmed" }))).toBe("amber");
    expect(computeRoomCardTone(makeRoomPayload({ filter_change_due: true }))).toBe("amber");
    expect(computeRoomCardTone(makeRoomPayload({ intensive_active: true }))).toBe("amber");
    expect(computeRoomCardTone(makeRoomPayload({ external_override_active: true }))).toBe("amber");
    expect(
      computeRoomCardTone(
        makeRoomPayload({ alerts: [makeAlertItem({ severity: "warning", title: "Warn" })] }),
      ),
    ).toBe("amber");
    expect(computeRoomCardTone(makeRoomPayload({ supply_level: 0, extract_level: 0 }))).toBe(
      "grey",
    );

    // Circular header icon badge tones map running to "fan" and semantic states cleanly.
    expect(computeRoomBadgeTone(balanced)).toBe("fan");
    expect(computeRoomBadgeTone(makeRoomPayload({ available: false }))).toBe("error");
    expect(computeRoomBadgeTone(makeRoomPayload({ write_status: "failed" }))).toBe("error");
    expect(computeRoomBadgeTone(makeRoomPayload({ frost_protection_active: true }))).toBe("info");
    expect(computeRoomBadgeTone(makeRoomPayload({ intensive_active: true }))).toBe("intensive");
    expect(computeRoomBadgeTone(makeRoomPayload({ external_override_active: true }))).toBe("warn");
    expect(computeRoomBadgeTone(makeRoomPayload({ write_status: "mismatch" }))).toBe("warn");
    expect(computeRoomBadgeTone(makeRoomPayload({ filter_change_due: true }))).toBe("warn");
    expect(
      computeRoomBadgeTone(
        makeRoomPayload({ alerts: [makeAlertItem({ severity: "warning", title: "Warn" })] }),
      ),
    ).toBe("warn");
    expect(computeRoomBadgeTone(makeRoomPayload({ supply_level: 0, extract_level: 0 }))).toBe(
      "off",
    );

    // Frost protection blocks unbalanced writes while allowing balanced/off writes.
    expect(isFrostSplitBlocked(makeRoomPayload({ frost_protection_active: true }), 0, 40)).toBe(
      true,
    );
    expect(isFrostSplitBlocked(makeRoomPayload({ frost_protection_active: true }), 40, 40)).toBe(
      false,
    );
    expect(isFrostSplitBlocked(makeRoomPayload({ frost_protection_active: true }), 0, 0)).toBe(
      false,
    );
    expect(isFrostSplitBlocked(makeRoomPayload({ frost_protection_active: false }), 0, 40)).toBe(
      false,
    );
    expect(
      isFrostSplitBlocked(
        makeRoomPayload({ available: false, frost_protection_active: true }),
        0,
        40,
      ),
    ).toBe(false);

    expect(computeRoomFanVisual(balanced).icon).toBe("mdi:fan");
    expect(computeRoomFanVisual(makeRoomPayload({ available: false })).icon).toBe("mdi:fan-alert");
    expect(computeRoomFanVisual(makeRoomPayload({ write_status: "failed" })).icon).toBe(
      "mdi:fan-alert",
    );
    expect(computeRoomFanVisual(makeRoomPayload({ frost_protection_active: true })).icon).toBe(
      "mdi:snowflake-alert",
    );
    // Active flow uses the symmetric spinning rotor; idling/unknown flow falls back to static mode glyphs.
    expect(computeRoomFanVisual(makeRoomPayload({ intensive_active: true })).icon).toBe("mdi:fan");
    expect(
      computeRoomFanVisual(
        makeRoomPayload({ intensive_active: true, supply_measured: 0, extract_measured: 0 }),
      ).icon,
    ).toBe("mdi:fan-plus");
    expect(computeRoomFanVisual(makeRoomPayload({ operation_mode: "automatic" })).icon).toBe(
      "mdi:fan",
    );
    expect(
      computeRoomFanVisual(
        makeRoomPayload({ operation_mode: "automatic", supply_measured: 0, extract_measured: 0 }),
      ).icon,
    ).toBe("mdi:fan-auto");
    expect(computeRoomFanVisual(makeRoomPayload({ supply_level: 0, extract_level: 0 })).icon).toBe(
      "mdi:fan-off",
    );
  });

  it("derives honest room fan visuals and continuous WAAPI playback rates", () => {
    // effectiveFanAirflow: blocks motion on error, frost, unavailable, or stopped rooms.
    expect(effectiveFanAirflow(makeRoomPayload({ available: false }))).toBeNull();
    expect(effectiveFanAirflow(makeRoomPayload({ write_status: "failed" }))).toBeNull();
    expect(
      effectiveFanAirflow(
        makeRoomPayload({ alerts: [makeAlertItem({ severity: "error", title: "Fault" })] }),
      ),
    ).toBeNull();
    expect(effectiveFanAirflow(makeRoomPayload({ frost_protection_active: true }))).toBeNull();
    expect(
      effectiveFanAirflow(
        makeRoomPayload({ operation_mode: "off", supply_level: 0, extract_level: 0 }),
      ),
    ).toBeNull();

    // At rest, strictly uses fresh measured readings (never fabricates motion for stale/missing flow).
    expect(
      effectiveFanAirflow(
        makeRoomPayload({
          level_source: "target",
          supply_level: 50,
          extract_level: 50,
          supply_measured: null,
          extract_measured: null,
        }),
      ),
    ).toBeNull();
    expect(
      effectiveFanAirflow(
        makeRoomPayload({
          level_source: "target",
          supply_measured: -5,
          extract_measured: Number.NaN,
        }),
      ),
    ).toBeNull();

    // Asymmetric & cross-vent flows aggregate with max across available sides.
    expect(effectiveFanAirflow(makeRoomPayload({ supply_measured: 60, extract_measured: 0 }))).toBe(
      60,
    );
    expect(effectiveFanAirflow(makeRoomPayload({ supply_measured: 0, extract_measured: 60 }))).toBe(
      60,
    );
    expect(
      effectiveFanAirflow(makeRoomPayload({ supply_measured: 70, extract_measured: 30 })),
    ).toBe(70);
    expect(
      effectiveFanAirflow(makeRoomPayload({ supply_measured: 50, extract_measured: null })),
    ).toBe(50);
    expect(
      effectiveFanAirflow(makeRoomPayload({ supply_measured: null, extract_measured: 50 })),
    ).toBe(50);
    expect(
      effectiveFanAirflow(
        makeRoomPayload({
          operation_mode: "automatic",
          supply_measured: 0,
          extract_measured: 0,
        }),
      ),
    ).toBe(0);

    // Pending or committed target uses supply_level/extract_level with measured fallback.
    expect(
      effectiveFanAirflow(
        makeRoomPayload({
          level_source: "pending",
          supply_level: 80,
          extract_level: 40,
          supply_measured: 20,
          extract_measured: 20,
        }),
      ),
    ).toBe(80);
    expect(
      effectiveFanAirflow(
        makeRoomPayload({
          level_source: "pending",
          supply_level: null,
          extract_level: -1,
          supply_measured: 35,
          extract_measured: 45,
        }),
      ),
    ).toBe(45);
    expect(
      effectiveFanAirflow(
        makeRoomPayload({
          level_source: "target",
          supply_level: 90,
          extract_level: 90,
          supply_measured: 20,
          extract_measured: 20,
        }),
        true,
      ),
    ).toBe(90);

    // computeRoomFanVisual covers fault, frost, stopped, active flow, and static fallbacks.
    expect(computeRoomFanVisual(makeRoomPayload({ available: false }))).toEqual({
      icon: "mdi:fan-alert",
      playbackRate: 0,
    });
    expect(computeRoomFanVisual(makeRoomPayload({ write_status: "failed" }))).toEqual({
      icon: "mdi:fan-alert",
      playbackRate: 0,
    });
    expect(
      computeRoomFanVisual(
        makeRoomPayload({ alerts: [makeAlertItem({ severity: "error", title: "Fault" })] }),
      ),
    ).toEqual({ icon: "mdi:fan-alert", playbackRate: 0 });
    expect(computeRoomFanVisual(makeRoomPayload({ frost_protection_active: true }))).toEqual({
      icon: "mdi:snowflake-alert",
      playbackRate: 0,
    });
    expect(computeRoomFanVisual(makeRoomPayload({ supply_level: 0, extract_level: 0 }))).toEqual({
      icon: "mdi:fan-off",
      playbackRate: 0,
    });
    const fan40 = computeRoomFanVisual(
      makeRoomPayload({ supply_measured: 40, extract_measured: 40 }),
    );
    expect(fan40.icon).toBe("mdi:fan");
    expect(fan40.playbackRate).toBeCloseTo(1.21, 2);
    const fanCo2 = computeRoomFanVisual(
      makeRoomPayload({
        operation_mode: "co2_control",
        supply_measured: 70,
        extract_measured: 70,
      }),
    );
    expect(fanCo2.icon).toBe("mdi:fan");
    expect(fanCo2.playbackRate).toBeGreaterThan(fan40.playbackRate);
    expect(
      computeRoomFanVisual(
        makeRoomPayload({ intensive_active: true, supply_measured: 100, extract_measured: 100 }),
      ),
    ).toEqual({ icon: "mdi:fan", playbackRate: 2.5 });
    expect(
      computeRoomFanVisual(
        makeRoomPayload({
          intensive_active: true,
          supply_measured: null,
          extract_measured: null,
        }),
      ),
    ).toEqual({ icon: "mdi:fan-plus", playbackRate: 0 });
    expect(
      computeRoomFanVisual(
        makeRoomPayload({
          operation_mode: "humidity_control",
          supply_measured: 0,
          extract_measured: 0,
        }),
      ),
    ).toEqual({ icon: "mdi:fan-auto", playbackRate: 0 });
    expect(
      computeRoomFanVisual(
        makeRoomPayload({
          operation_mode: "manual",
          supply_level: 40,
          extract_level: 40,
          supply_measured: null,
          extract_measured: null,
        }),
      ),
    ).toEqual({ icon: "mdi:fan", playbackRate: 0 });
  });

  it("computes mode badges and resolves layout and KPI modes", () => {
    expect(
      computeModeBadge(
        makeRoomPayload({
          operation_mode: "manual",
          supply_level: null,
          extract_level: null,
          supply_measured: null,
          extract_measured: null,
        }),
        enCommon,
      ).label,
    ).toBe("Unknown");
    expect(computeModeBadge(makeRoomPayload({ available: false }), enCommon).tone).toBe("error");
    expect(computeModeBadge(makeRoomPayload({ intensive_active: true }), enCommon)).toMatchObject({
      label: "Intensive",
      tone: "intensive",
    });
    expect(
      computeModeBadge(makeRoomPayload({ external_override_active: true }), enCommon),
    ).toMatchObject({
      label: "External override",
      tone: "warn",
      icon: "mdi:electric-switch-closed",
    });
    expect(
      computeModeBadge(makeRoomPayload({ operation_mode: "interval" }), enCommon),
    ).toMatchObject({
      label: "Interval",
      tone: "info",
      icon: "mdi:timer-sync-outline",
    });
    expect(
      computeModeBadge(makeRoomPayload({ operation_mode: "temperature_program" }), enCommon),
    ).toMatchObject({
      label: "Temp. program",
      tone: "info",
      icon: "mdi:thermometer-auto",
    });
    expect(
      computeModeBadge(makeRoomPayload({ operation_mode: "night_ventilation" }), enCommon),
    ).toMatchObject({
      label: "Night ventilation",
      tone: "info",
      icon: "mdi:weather-night",
    });
    expect(computeModeBadge(makeRoomPayload(), enCommon)).toMatchObject({
      label: "Manual",
      tone: "neutral",
    });
    expect(
      computeModeBadge(makeRoomPayload({ operation_mode: "humidity_control" }), enCommon).label,
    ).toBe("Humidity");
    expect(
      computeModeBadge(makeRoomPayload({ operation_mode: "co2_control" }), enCommon).label,
    ).toBe("CO₂");
    expect(computeModeBadge(makeRoomPayload({ operation_mode: "automatic" }), enCommon).label).toBe(
      "Auto",
    );
    expect(
      computeModeBadge(makeRoomPayload({ operation_mode: "unbalanced" }), enCommon).label,
    ).toBe("Unbalanced");
    expect(computeModeBadge(makeRoomPayload({ operation_mode: "off" }), enCommon).label).toBe(
      "Off",
    );
    expect(
      computeModeBadge(
        makeRoomPayload({ operation_mode: "manual", supply_level: 0, extract_level: 0 }),
        enCommon,
      ).label,
    ).toBe("Off");
    expect(
      computeModeBadge(
        makeRoomPayload({ operation_mode: "manual", supply_level: 50, extract_level: 20 }),
        enCommon,
      ).label,
    ).toBe("Unbalanced");
    for (const preset of ["low", "medium", "high", null] as const) {
      expect(computeModeBadge(makeRoomPayload({ preset_mode: preset }), enCommon).label).toBe(
        "Manual",
      );
    }

    expect(resolveRoomLayout({})).toBe("full");
    expect(resolveRoomLayout({ layout: "compact" })).toBe("compact");
    expect(resolveRoomLayout({ layout: "tile" })).toBe("tile");

    expect(resolveRoomKpiMode({})).toBe("all");
    expect(resolveRoomKpiMode({ show_kpis: false })).toBe("none");
    expect(resolveRoomKpiMode({ kpi_mode: "overview", show_kpis: false })).toBe("overview");
    expect(resolveRoomKpiMode({ kpi_mode: "air_quality", show_kpis: false })).toBe("air_quality");
    expect(resolveRoomKpiMode({ kpi_mode: "none" })).toBe("none");
    expect(resolveRoomKpiMode({ kpi_mode: "all" })).toBe("all");
  });

  it("persists remembered airflow in localStorage and survives storage access errors", () => {
    expect(loadRememberedAirflow("slave_99", 97)).toBe(40);
    saveRememberedAirflow("slave_99", 25, 97);
    expect(loadRememberedAirflow("slave_99", 97)).toBe(25);
    saveRememberedAirflow("slave_99", 0, 97);
    expect(loadRememberedAirflow("slave_99", 97)).toBe(25);
    saveRememberedAirflow(null, 50, 97);
    saveRememberedAirflow("   ", 50, 97);
    localStorage.setItem("meltem_room_last_airflow:slave_bad", "not-a-number");
    expect(loadRememberedAirflow("slave_bad", 97)).toBe(40);
    // Stored sub-1 value that rounds to 0 must NOT restore 0 m³/h.
    localStorage.setItem("meltem_room_last_airflow:slave_tiny", "0.4");
    expect(loadRememberedAirflow("slave_tiny", 97)).toBe(40);
    expect(loadRememberedAirflow(null, 97)).toBe(40);
    expect(loadRememberedAirflow("   ", 97)).toBe(40);

    // Storage access errors (private browsing / quota exceeded) fall back safely without throwing.
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    });
    expect(loadRememberedAirflow("slave_99", 97)).toBe(40);
    expect(() => saveRememberedAirflow("slave_99", 60, 97)).not.toThrow();
  });

  it("computes measured-vs-target divergence text honestly across balanced and split flows", () => {
    expect(
      computeActualMismatchText(
        makeRoomPayload({
          supply_level: 50,
          extract_level: 50,
          supply_measured: 30,
          extract_measured: 30,
        }),
        { supply: 50, extract: 50, known: true },
        false,
        "balanced",
        false,
      ),
    ).toBe("30");
    // Asymmetric measured flows on a balanced target (e.g. frost protection or opposing drift)
    // must surface both directions honestly instead of cancelling out via averaging.
    expect(
      computeActualMismatchText(
        makeRoomPayload({
          supply_level: 40,
          extract_level: 40,
          supply_measured: 20,
          extract_measured: 60,
        }),
        { supply: 40, extract: 40, known: true },
        false,
        "balanced",
        false,
      ),
    ).toBe("20/60");
    expect(
      computeActualMismatchText(
        makeRoomPayload({
          supply_level: 40,
          extract_level: 40,
          supply_measured: 0,
          extract_measured: 40,
        }),
        { supply: 40, extract: 40, known: true },
        false,
        "balanced",
        false,
      ),
    ).toBe("0/40");
    // ±1 m³/h opposite-direction jitter stays suppressed (neither fan diverges by >= 2 m³/h).
    expect(
      computeActualMismatchText(
        makeRoomPayload({
          supply_level: 40,
          extract_level: 40,
          supply_measured: 39,
          extract_measured: 41,
        }),
        { supply: 40, extract: 40, known: true },
        false,
        "balanced",
        false,
      ),
    ).toBeNull();
    // Single-side measured reading on balanced target.
    expect(
      computeActualMismatchText(
        makeRoomPayload({
          supply_level: 50,
          extract_level: 50,
          supply_measured: 30,
          extract_measured: null,
        }),
        { supply: 50, extract: 50, known: true },
        false,
        "balanced",
        false,
      ),
    ).toBe("30");
    expect(
      computeActualMismatchText(
        makeRoomPayload({
          supply_level: 50,
          extract_level: 50,
          supply_measured: null,
          extract_measured: null,
        }),
        { supply: 50, extract: 50, known: true },
        false,
        "balanced",
        false,
      ),
    ).toBeNull();
    expect(
      computeActualMismatchText(
        makeRoomPayload({
          supply_level: 50,
          extract_level: 30,
          supply_measured: 40,
          extract_measured: 30,
        }),
        { supply: 50, extract: 30, known: true },
        true,
        "split",
        false,
      ),
    ).toBe("40/30");
    // Non-finite measured value renders "—" instead of "NaN".
    expect(
      computeActualMismatchText(
        makeRoomPayload({
          supply_level: 50,
          extract_level: 30,
          supply_measured: Number.NaN,
          extract_measured: 20,
        }),
        { supply: 50, extract: 30, known: true },
        true,
        "split",
        false,
      ),
    ).toBe("—/20");
    expect(
      computeActualMismatchText(
        makeRoomPayload({
          supply_level: 50,
          extract_level: 30,
          supply_measured: 40,
          extract_measured: null,
        }),
        { supply: 50, extract: 30, known: true },
        true,
        "split",
        false,
      ),
    ).toBe("40/—");
    expect(
      computeActualMismatchText(
        makeRoomPayload({
          supply_level: 50,
          extract_level: 50,
          supply_measured: 49,
          extract_measured: 50,
        }),
        { supply: 50, extract: 50, known: true },
        false,
        "balanced",
        false,
      ),
    ).toBeNull();
    expect(
      computeActualMismatchText(
        makeRoomPayload({
          level_source: "measured",
          supply_level: 50,
          extract_level: 50,
          supply_measured: 30,
          extract_measured: 30,
        }),
        { supply: 50, extract: 50, known: true },
        false,
        "balanced",
        false,
      ),
    ).toBeNull();
    expect(
      computeActualMismatchText(
        makeRoomPayload({ available: false }),
        { supply: 50, extract: 50, known: true },
        false,
        "unavailable",
        false,
      ),
    ).toBeNull();
    expect(
      computeActualMismatchText(
        makeRoomPayload({ supply_measured: 20, extract_measured: 20 }),
        { supply: 50, extract: 50, known: true },
        false,
        "balanced",
        true,
      ),
    ).toBeNull();

    // computeSideMeasuredDivergence & computeMeasuredSummaryValue handle balanced, single-side, and fallback summaries.
    expect(
      computeSideMeasuredDivergence(
        makeRoomPayload({ supply_measured: 48, extract_measured: 49 }),
        50,
        48,
        "balanced",
        false,
        false,
      ),
    ).toBe(48);
    expect(
      computeMeasuredSummaryValue(
        makeRoomPayload({ supply_measured: 48, extract_measured: 49 }),
        null,
        48,
        null,
      ),
    ).toBe("48/49");
    expect(
      computeMeasuredSummaryValue(
        makeRoomPayload({ supply_measured: 48, extract_measured: 48 }),
        null,
        48,
        48,
      ),
    ).toBe("48");
    expect(
      computeMeasuredSummaryValue(
        makeRoomPayload({ supply_measured: null, extract_measured: 42 }),
        null,
        null,
        42,
      ),
    ).toBe("—/42");
    expect(
      computeMeasuredSummaryValue(
        makeRoomPayload({ supply_measured: 42, extract_measured: null }),
        null,
        42,
        null,
      ),
    ).toBe("42/—");
    expect(computeMeasuredSummaryValue(makeRoomPayload(), "28", 28, 28)).toBe("28");
    expect(computeMeasuredSummaryValue(makeRoomPayload(), null, null, null)).toBeNull();
  });

  it("computes post-write ramp-up grace window for confirmed writes", () => {
    const baseMs = Date.parse("2026-12-31T01:00:00.000Z");
    const confirmedAt = new Date(baseMs).toISOString();

    // Non-confirmed or missing/invalid timestamps return 0.
    expect(
      postWriteRampGraceRemainingMs(
        makeRoomPayload({ write_status: null, write_status_at: confirmedAt }),
        baseMs,
      ),
    ).toBe(0);
    expect(
      postWriteRampGraceRemainingMs(
        makeRoomPayload({ write_status: "confirmed", write_status_at: null }),
        baseMs,
      ),
    ).toBe(0);
    expect(
      postWriteRampGraceRemainingMs(
        makeRoomPayload({ write_status: "confirmed", write_status_at: "not-a-date" }),
        baseMs,
      ),
    ).toBe(0);
    expect(
      postWriteRampGraceRemainingMs(
        makeRoomPayload({ write_status: "confirmed", write_status_at: confirmedAt }),
        Number.NaN,
      ),
    ).toBe(0);

    // Within grace window: returns exact remaining milliseconds.
    expect(
      postWriteRampGraceRemainingMs(
        makeRoomPayload({ write_status: "confirmed", write_status_at: confirmedAt }),
        baseMs + 10_000,
      ),
    ).toBe(POST_WRITE_RAMP_GRACE_MS - 10_000);

    // Small negative clock skew (<= 60s ahead) clamps elapsed to 0 and keeps full grace.
    expect(
      postWriteRampGraceRemainingMs(
        makeRoomPayload({ write_status: "confirmed", write_status_at: confirmedAt }),
        baseMs - 500,
      ),
    ).toBe(POST_WRITE_RAMP_GRACE_MS);

    // Wildly future write_status_at (> 60s ahead) is ignored.
    expect(
      postWriteRampGraceRemainingMs(
        makeRoomPayload({ write_status: "confirmed", write_status_at: confirmedAt }),
        baseMs - 120_000,
      ),
    ).toBe(0);

    // At or past expiry: returns 0.
    expect(
      postWriteRampGraceRemainingMs(
        makeRoomPayload({ write_status: "confirmed", write_status_at: confirmedAt }),
        baseMs + POST_WRITE_RAMP_GRACE_MS,
      ),
    ).toBe(0);
  });

  it("formats airflow headlines across unavailable, unknown, split, pending, and preview states", () => {
    expect(
      computeAirflowHeadline(
        makeRoomPayload({ available: false }),
        { supply: null, extract: null },
        false,
        enCommon,
      ).mode,
    ).toBe("unavailable");
    expect(
      computeAirflowHeadline(
        makeRoomPayload({
          supply_level: null,
          extract_level: null,
          supply_measured: null,
          extract_measured: null,
        }),
        { supply: null, extract: null },
        false,
        enCommon,
      ),
    ).toMatchObject({ mode: "unknown", primary: "—", secondary: "m³/h" });
    expect(
      computeAirflowHeadline(
        makeRoomPayload({
          supply_level: 50,
          extract_level: null,
          supply_measured: 50,
          extract_measured: null,
        }),
        { supply: null, extract: null },
        true,
        enCommon,
      ),
    ).toMatchObject({ mode: "split", supplyText: "50 ↑", extractText: "— ↓", balanceDelta: null });
    expect(
      computeAirflowHeadline(
        makeRoomPayload({
          supply_level: null,
          extract_level: 50,
          supply_measured: null,
          extract_measured: 50,
        }),
        { supply: null, extract: null },
        false,
        enCommon,
      ),
    ).toMatchObject({ mode: "split", supplyText: "— ↑", extractText: "50 ↓", balanceDelta: null });
    expect(
      computeAirflowHeadline(
        makeRoomPayload({
          level_source: "pending",
          supply_level: 60,
          extract_level: 60,
          supply_measured: 40,
          extract_measured: 40,
        }),
        { supply: null, extract: null },
        false,
        enCommon,
      ),
    ).toMatchObject({ mode: "pending_balanced", primary: "40 → 60" });
    // Non-finite preview values fall back safely to settled target; finite preview clamps cleanly.
    expect(
      computeAirflowHeadline(
        makeRoomPayload({ max_airflow: 97, supply_level: 40, extract_level: 40 }),
        { supply: Number.NaN, extract: Number.POSITIVE_INFINITY },
        false,
        enCommon,
      ),
    ).toMatchObject({ mode: "balanced", primary: "40" });
    expect(
      computeAirflowHeadline(
        makeRoomPayload({ max_airflow: 97, supply_level: 40, extract_level: 40 }),
        { supply: 120, extract: 120 },
        false,
        enCommon,
      ),
    ).toMatchObject({ mode: "balanced", primary: "97" });
    expect(
      computeAirflowHeadline(
        makeRoomPayload({ supply_level: 50, extract_level: 35 }),
        { supply: null, extract: null },
        true,
        enCommon,
      ),
    ).toMatchObject({ mode: "split", supplyText: "50 ↑", extractText: "35 ↓" });
    expect(
      computeAirflowHeadline(
        makeRoomPayload({ supply_level: 40, extract_level: 40 }),
        { supply: null, extract: null },
        true,
        enCommon,
      ),
    ).toMatchObject({ mode: "split", balanceDelta: "Balanced" });
  });

  it("formats write badges, chip tones, labels, icons, alert prefixes, and tooltips", () => {
    expect(isTransientWriteStatus("pending")).toBe(true);
    expect(isTransientWriteStatus("confirmed")).toBe(true);
    expect(isTransientWriteStatus("mismatch")).toBe(false);
    expect(isTransientWriteStatus(null)).toBe(false);
    expect(isTransientWriteStatus(undefined)).toBe(false);

    expect(computeWriteBadge(null, null, true, enCommon)).toBeNull();
    expect(computeWriteBadge("superseded", null, true, enCommon)).toBeNull();
    expect(computeWriteBadge("confirmed", null, false, enCommon)).toBeNull();
    expect(computeWriteBadge("confirmed", null, true, enCommon)?.tone).toBe("ok");
    expect(computeWriteBadge("pending", null, false, enCommon)?.tone).toBe("info");
    expect(computeWriteBadge("mismatch", "got 30", false, enCommon)?.tone).toBe("warn");
    expect(computeWriteBadge("unconfirmed", null, false, enCommon)?.tone).toBe("warn");
    expect(computeWriteBadge("unverifiable", null, false, enCommon)?.tone).toBe("info");
    expect(computeWriteBadge("failed", "timeout", false, enCommon)?.detail).toBe("timeout");

    expect(co2ChipTone(null)).toBe("neutral");
    expect(co2ChipTone(650)).toBe("ok");
    expect(co2ChipTone(950)).toBe("warn");
    expect(co2ChipTone(1450)).toBe("error");

    expect(filterChipTone(100, false)).toBe("neutral");
    expect(filterChipTone(15, false)).toBe("neutral");
    expect(filterChipTone(null, false)).toBe("neutral");
    expect(filterChipTone(Number.NEGATIVE_INFINITY, false)).toBe("neutral");
    expect(filterChipTone(Number.NaN, false)).toBe("neutral");
    expect(filterChipTone(14, false)).toBe("warn");
    expect(filterChipTone(10, false)).toBe("warn");
    expect(filterChipTone(0.4, false)).toBe("error");
    expect(filterChipTone(0, false)).toBe("error");
    expect(filterChipTone(0, true)).toBe("error");

    expect(stripUnitAlertPrefix("Living Room: Frost protection", "Living Room")).toBe(
      "Frost protection",
    );
    expect(stripUnitAlertPrefix("Frost protection", "Living Room")).toBe("Frost protection");
    expect(stripUnitAlertPrefix(": Leading colon", "")).toBe(": Leading colon");
    expect(stripUnitAlertPrefix(": Leading colon", "   ")).toBe(": Leading colon");

    expect(hrvStatusTooltip("fans_stopped", enRoom, enCommon)).toContain("stopped");
    expect(hrvStatusTooltip("temperature_spread_too_small", enRoom, enCommon)).toContain("2 °C");
    expect(hrvStatusTooltip("missing_readings", enRoom, enCommon)).toContain("Waiting");
    expect(hrvStatusTooltip("ok", enRoom, enCommon)).toBeNull();
    expect(hrvStatusTooltip(null, enRoom, enCommon)).toBeNull();

    expect(operationModeOptionIcon("humidity_control")).toBe("mdi:water-percent");
    expect(operationModeOptionIcon("co2_control")).toBe("mdi:molecule-co2");
    expect(operationModeOptionIcon("automatic")).toBe("mdi:fan-auto");
    expect(operationModeOptionIcon("custom")).toBe("mdi:tune-variant");

    expect(operationModeOptionLabel("humidity_control", enCommon)).toBe("Humidity");
    expect(operationModeOptionLabel("co2_control", enCommon)).toBe("CO₂");
    expect(operationModeOptionLabel("automatic", enCommon)).toBe("Auto");
    expect(operationModeOptionLabel("other", enCommon)).toBe("other");

    expect(presetOptionIcon("low")).toBe("mdi:fan-speed-1");
    expect(presetOptionIcon("medium")).toBe("mdi:fan-speed-2");
    expect(presetOptionIcon("high")).toBe("mdi:fan-speed-3");
    expect(presetOptionIcon("other")).toBe("mdi:fan");

    expect(presetOptionLabel("low", enCommon)).toBe("Low");
    expect(presetOptionLabel("medium", enCommon)).toBe("Medium");
    expect(presetOptionLabel("high", enCommon)).toBe("High");
    expect(presetOptionLabel("other", enCommon)).toBe("other");

    expect(
      formatDehumidifyTooltip(makeRoomPayload(), "de", ROOM_CARD_I18N.de.dehumidify_tooltip),
    ).toContain("6,4");
    expect(
      formatDehumidifyTooltip(
        makeRoomPayload({
          absolute_humidity_supply_air: null,
          absolute_humidity_extract_air: null,
        }),
        "en",
        enRoom.dehumidify_tooltip,
      ),
    ).toContain("—");
  });

  it("summarizes alerts, write failures, and filter urgency into a single tile alert", () => {
    expect(computeTileAlert(makeRoomPayload(), enRoom, enCommon, null)).toBeNull();

    // Soon-due filter (<= 14 d) without backend unit_filter alert surfaces warn filter badge.
    expect(
      computeTileAlert(
        makeRoomPayload({ days_until_filter_change: 18, filter_change_due: false }),
        enRoom,
        enCommon,
        null,
      ),
    ).toBeNull();
    const soonFilter = computeTileAlert(
      makeRoomPayload({ days_until_filter_change: 12, filter_change_due: false }),
      enRoom,
      enCommon,
      null,
    );
    expect(soonFilter).toMatchObject({
      severity: "warn",
      icon: "mdi:air-filter",
      count: 1,
      entityId: "sensor.living_filter_days",
    });
    expect(soonFilter?.label).toContain("Filter: 12 d");

    // 0 days remaining even with filter_change_due=false classifies as due ("error").
    const zeroDaysFilter = computeTileAlert(
      makeRoomPayload({
        days_until_filter_change: 0,
        filter_change_due: false,
        entities: {},
      }),
      enRoom,
      enCommon,
      null,
    );
    expect(zeroDaysFilter).toEqual({
      severity: "error",
      icon: "mdi:air-filter",
      label: enRoom.filter_due,
      count: 1,
      entityId: null,
    });

    // Backend unit_filter alert is NOT duplicated by filter_change_due check; error sorts first.
    const multiAlert = computeTileAlert(
      makeRoomPayload({
        filter_change_due: true,
        days_until_filter_change: 0,
        write_status: "failed",
        write_status_detail: "timeout",
        alerts: [
          makeAlertItem({
            code: "unit_info",
            severity: "info",
            title: "Notice",
            detail: "Info",
            unit_key: "slave_2",
          }),
          makeAlertItem({
            code: "unit_frost",
            severity: "warning",
            title: "Frost active",
            detail: "Paused",
            unit_key: "slave_2",
            entity_id: "binary_sensor.living_frost",
          }),
          makeAlertItem({
            code: "unit_filter",
            severity: "warning",
            title: "Filter due",
            detail: "Replace",
            unit_key: "slave_2",
            entity_id: "binary_sensor.living_filter",
          }),
        ],
      }),
      enRoom,
      enCommon,
      computeWriteBadge("failed", "timeout", false, enCommon),
    );
    expect(multiAlert).toMatchObject({
      severity: "error",
      count: 4,
      entityId: "fan.living_supply",
    });
    expect(multiAlert?.label.startsWith("Command failed: timeout")).toBe(true);

    // Direct error alert + mismatch write status prioritizes highest-severity entity.
    const errAlert = computeTileAlert(
      makeRoomPayload({
        write_status: "mismatch",
        write_status_detail: null,
        entities: { extract_level: "fan.living_extract" },
        alerts: [
          makeAlertItem({
            code: "other_warn",
            severity: "warning",
            title: "Warn",
            detail: "W",
            unit_key: "slave_2",
            entity_id: "sensor.warn",
          }),
          makeAlertItem({
            code: "unit_error",
            severity: "error",
            title: "Device error",
            detail: "Fault",
            unit_key: "slave_2",
          }),
        ],
      }),
      enRoom,
      enCommon,
      computeWriteBadge("mismatch", null, false, enCommon),
    );
    expect(errAlert).toMatchObject({
      severity: "error",
      icon: "mdi:alert-circle-outline",
      count: 3,
      entityId: "sensor.warn",
    });

    // Write issue with no control entities yields null entityId cleanly.
    expect(
      computeTileAlert(
        makeRoomPayload({ write_status: "unconfirmed", entities: {} }),
        enRoom,
        enCommon,
        computeWriteBadge("unconfirmed", null, false, enCommon),
      ),
    ).toMatchObject({
      severity: "warn",
      count: 1,
      entityId: null,
    });

    // Standalone filter_change_due without unit_filter alert surfaces error filter icon.
    expect(
      computeTileAlert(
        makeRoomPayload({
          filter_change_due: true,
          days_until_filter_change: 0,
          entities: { filter_change_due: "binary_sensor.living_filter" },
        }),
        enRoom,
        enCommon,
        null,
      ),
    ).toMatchObject({
      severity: "error",
      icon: "mdi:air-filter",
      entityId: "binary_sensor.living_filter",
    });
  });

  it("selects at most 3 core tile KPIs with unit conversion and non-finite filtering", () => {
    expect(buildTileKpis(makeRoomPayload(), enCommon, "none", "en")).toEqual([]);
    const fourSensorPayload = makeRoomPayload({
      supports_voc: true,
      voc_supply_air: 260,
      co2_extract_air: 920,
    });
    const capped = buildTileKpis(fourSensorPayload, enCommon, "all", "de");
    expect(capped.map((k) => k.key)).toEqual(["room_temp", "humidity", "co2"]);
    expect(capped[0].value).toBe("21,5\u00a0°C");
    expect(capped[1].value).toBe("52\u00a0%");
    expect(capped[2]).toMatchObject({ value: "920\u00a0ppm", tone: "warn" });

    // Temperature unit conversion (°F and K) and rounded CO₂ tone alignment.
    const imperialKpis = buildTileKpis(
      makeRoomPayload({
        extract_air_temperature: 20,
        co2_extract_air: 799.6,
      }),
      enCommon,
      "all",
      "en",
      "°F",
    );
    expect(imperialKpis[0].value).toBe("68.0\u00a0°F");
    expect(imperialKpis[2]).toMatchObject({ value: "800\u00a0ppm", tone: "warn" });
    const kelvinKpis = buildTileKpis(
      makeRoomPayload({ extract_air_temperature: 20 }),
      enCommon,
      "overview",
      "de",
      "K",
    );
    expect(kelvinKpis[0].value).toBe("293,1\u00a0K");

    // Non-finite sensor values are omitted cleanly instead of emitting "NaN ppm" or wasting slots.
    const nonFiniteKpis = buildTileKpis(
      makeRoomPayload({
        extract_air_temperature: Number.NaN,
        humidity_extract_air: Number.POSITIVE_INFINITY,
        supports_co2: true,
        co2_extract_air: Number.NaN,
        supports_voc: true,
        voc_supply_air: Number.NaN,
        voc_extract_air: 310.4,
        entities: { ...makeRoomPayload().entities, voc_extract_air: "sensor.living_voc_ex" },
      }),
      enCommon,
      "all",
      "en",
    );
    expect(nonFiniteKpis).toEqual([
      {
        key: "voc",
        icon: "mdi:air-purifier",
        label: "VOC",
        value: "310\u00a0ppm",
        entityId: "sensor.living_voc_ex",
        tone: "neutral",
      },
    ]);

    // Without CO₂, VOC fills the 3rd slot (extract fallback when supply VOC is null).
    const vocFallback = buildTileKpis(
      makeRoomPayload({
        supports_co2: false,
        co2_extract_air: null,
        supports_voc: true,
        voc_supply_air: null,
        voc_extract_air: 310,
        entities: { ...makeRoomPayload().entities, voc_extract_air: "sensor.living_voc_ex" },
      }),
      enCommon,
      "overview",
      "en",
    );
    expect(vocFallback.map((k) => k.key)).toEqual(["room_temp", "humidity", "voc"]);
    expect(vocFallback[2]).toMatchObject({
      value: "310\u00a0ppm",
      entityId: "sensor.living_voc_ex",
    });

    // air_quality mode omits temperature and humidity.
    const aqOnly = buildTileKpis(fourSensorPayload, enCommon, "air_quality", "en");
    expect(aqOnly.map((k) => k.key)).toEqual(["co2", "voc"]);

    // Tile humidity pill tints consistently for elevated/high mold risk and softens high when fan stopped.
    const tileElevated = buildTileKpis(
      makeRoomPayload({ mold_risk: "elevated", mold_risk_extract_air_moving: true }),
      enCommon,
      "all",
      "en",
      "°C",
      enRoom,
    );
    expect(tileElevated[1]).toMatchObject({
      key: "humidity",
      icon: "mdi:water-alert-outline",
      tone: "warn",
      srStatus: "Elevated moisture",
    });
    const tileHigh = buildTileKpis(
      makeRoomPayload({ mold_risk: "high", mold_risk_extract_air_moving: true }),
      enCommon,
      "all",
      "en",
      "°C",
      enRoom,
    );
    expect(tileHigh[1]).toMatchObject({
      key: "humidity",
      icon: "mdi:water-alert-outline",
      tone: "error",
      srStatus: "Mold risk",
    });
    const tileHighStopped = buildTileKpis(
      makeRoomPayload({ mold_risk: "high", mold_risk_extract_air_moving: false }),
      enCommon,
      "all",
      "en",
      "°C",
      enRoom,
    );
    expect(tileHighStopped[1]).toMatchObject({
      key: "humidity",
      icon: "mdi:water-alert-outline",
      tone: "warn",
      srStatus: "Mold risk",
    });
    const tileOffline = buildTileKpis(
      makeRoomPayload({ available: false, mold_risk: "high" }),
      enCommon,
      "all",
      "en",
      "°C",
      enRoom,
    );
    expect(tileOffline[1]).toMatchObject({
      key: "humidity",
      icon: "mdi:water-percent",
      tone: "neutral",
    });
    expect(tileOffline[1].srStatus).toBeUndefined();
  });

  it("formats humidity dew-point tooltips, calm mold risk chips, and air change rate chips", () => {
    const deRoom = ROOM_CARD_I18N.de;

    // Humidity mold tone mapping and compact inline dew-point formatter.
    expect(humidityMoldTone(null)).toBe("neutral");
    expect(humidityMoldTone("low")).toBe("neutral");
    expect(humidityMoldTone("elevated")).toBe("warn");
    expect(humidityMoldTone("elevated", false)).toBe("warn");
    expect(humidityMoldTone("high", true)).toBe("error");
    expect(humidityMoldTone("high", null)).toBe("error");
    expect(humidityMoldTone("high", false)).toBe("warn");

    expect(formatDewPointShort(null, enRoom, "en")).toBeNull();
    expect(formatDewPointShort(Number.NaN, enRoom, "en")).toBeNull();
    expect(formatDewPointShort(15.6, enRoom, "en", "°C")).toBe("DP 15.6\u00a0°C");
    expect(formatDewPointShort(15.6, deRoom, "de", "°C")).toBe("TP 15,6\u00a0°C");
    expect(formatDewPointShort(15.6, enRoom, "en", "°F")).toBe("DP 60.1\u00a0°F");

    // Humidity dew-point tooltip enrichment across units, locales, non-finite guards, and existing tooltips.
    expect(formatHumidityKpiTooltip(null, enRoom, "en")).toBeNull();
    expect(formatHumidityKpiTooltip(Number.NaN, enRoom, "en")).toBeNull();
    expect(formatHumidityKpiTooltip(Number.POSITIVE_INFINITY, enRoom, "en")).toBeNull();
    expect(formatHumidityKpiTooltip(11.2, enRoom, "en", "°C")).toBe("Dew point 11.2\u00a0°C");
    expect(formatHumidityKpiTooltip(11.2, enRoom, "en", "°F")).toBe("Dew point 52.2\u00a0°F");
    expect(formatHumidityKpiTooltip(11.2, deRoom, "de", "°C")).toBe("Taupunkt 11,2\u00a0°C");
    expect(formatHumidityKpiTooltip(11.2, enRoom, "en", "°C", "Drying possible")).toBe(
      "Drying possible — Dew point 11.2\u00a0°C",
    );
    expect(formatHumidityKpiTooltip(11.2, deRoom, "de", "°C", "Entfeuchtung möglich")).toBe(
      "Entfeuchtung möglich – Taupunkt 11,2\u00a0°C",
    );
    expect(formatHumidityKpiTooltip(null, enRoom, "en", "°C", "Existing tip")).toBe("Existing tip");
    expect(formatHumidityKpiTooltip(null, enRoom, "en", "°C", "   ")).toBeNull();

    // Mold risk chip stays hidden when offline, null, or low.
    expect(computeMoldRiskChip(makeRoomPayload({ mold_risk: null }), enRoom, "en")).toBeNull();
    expect(computeMoldRiskChip(makeRoomPayload({ mold_risk: "low" }), enRoom, "en")).toBeNull();
    expect(
      computeMoldRiskChip(makeRoomPayload({ available: false, mold_risk: "high" }), enRoom, "en"),
    ).toBeNull();

    // Elevated risk from extract air produces warn tone + concise extract-air tooltip (< 160 chars).
    const elevated = computeMoldRiskChip(
      makeRoomPayload({
        humidity_extract_air: 68,
        dew_point_extract_air: 15.4,
        mold_risk: "elevated",
        mold_risk_basis: "extract_air",
        mold_risk_extract_air_moving: true,
      }),
      enRoom,
      "en",
      "°C",
    );
    expect(elevated).toMatchObject({
      level: "elevated",
      label: "Elevated moisture",
      tone: "warn",
      stopped: false,
      icon: "mdi:water-alert-outline",
    });
    expect(elevated?.tooltip).toContain("68%");
    expect(elevated?.tooltip).toContain("15.4\u00a0°C");
    expect(elevated?.tooltip).toContain("orientation only");
    expect(elevated?.tooltip).not.toContain("actual risk depends");
    expect(elevated?.tooltip).not.toContain(enRoom.mold_risk_tooltip_stopped);
    expect((elevated?.tooltip ?? "").length).toBeLessThan(160);

    // High risk from cold surface temperature produces error tone + concise surface tooltip.
    const highSurface = computeMoldRiskChip(
      makeRoomPayload({
        dew_point_extract_air: 13.4,
        mold_risk: "high",
        mold_risk_basis: "surface_temperature",
        mold_risk_surface_rh: 84.2,
        mold_risk_dew_point_margin_k: 2.1,
        mold_risk_extract_air_moving: true,
      }),
      enRoom,
      "en",
      "°F",
    );
    expect(highSurface).toMatchObject({
      level: "high",
      label: "Mold risk",
      tone: "error",
      stopped: false,
    });
    expect(highSurface?.tooltip).toContain("~84% RH");
    expect(highSurface?.tooltip).toContain("2.1 °C above dew point");
    expect(highSurface?.tooltip).toContain("56.1\u00a0°F");
    expect(highSurface?.tooltip).not.toContain("actual risk depends");
    expect((highSurface?.tooltip ?? "").length).toBeLessThan(160);

    // Surface basis with missing surface RH/margin falls back cleanly to extract-air template.
    const surfaceFallback = computeMoldRiskChip(
      makeRoomPayload({
        humidity_extract_air: null,
        dew_point_extract_air: null,
        mold_risk: "elevated",
        mold_risk_basis: "surface_temperature",
        mold_risk_surface_rh: null,
        mold_risk_dew_point_margin_k: Number.NaN,
      }),
      enRoom,
      "en",
    );
    expect(surfaceFallback?.tooltip).toContain("Extract air — (dew point —)");
    expect(surfaceFallback?.tooltip).not.toContain("NaN");

    // Stagnant extract air (fan stopped) keeps calm warning tone, appends stopped suffix & note in German.
    const stoppedDe = computeMoldRiskChip(
      makeRoomPayload({
        humidity_extract_air: 74,
        dew_point_extract_air: 16.2,
        mold_risk: "high",
        mold_risk_basis: "extract_air",
        mold_risk_extract_air_moving: false,
      }),
      deRoom,
      "de",
      "°C",
    );
    expect(stoppedDe).toMatchObject({
      level: "high",
      label: "Schimmelrisiko · Lüfter aus",
      tone: "warn",
      stopped: true,
    });
    expect(stoppedDe?.tooltip).toContain("74\u00a0%");
    expect(stoppedDe?.tooltip).toContain("16,2\u00a0°C");
    expect(stoppedDe?.tooltip).not.toContain("reale Risiko hängt");
    expect(stoppedDe?.tooltip).toContain(deRoom.mold_risk_tooltip_stopped);
    expect((stoppedDe?.tooltip ?? "").length).toBeLessThan(160);

    // Air change rate metric suppresses offline, null, negative, non-finite, zero, and stopped rooms.
    expect(
      computeAirChangeRateChip(makeRoomPayload({ air_change_rate: null }), enRoom, "en"),
    ).toBeNull();
    expect(
      computeAirChangeRateChip(
        makeRoomPayload({ available: false, air_change_rate: 0.75 }),
        enRoom,
        "en",
      ),
    ).toBeNull();
    expect(
      computeAirChangeRateChip(makeRoomPayload({ air_change_rate: -0.1 }), enRoom, "en"),
    ).toBeNull();
    expect(
      computeAirChangeRateChip(makeRoomPayload({ air_change_rate: Number.NaN }), enRoom, "en"),
    ).toBeNull();
    expect(
      computeAirChangeRateChip(
        makeRoomPayload({ air_change_rate: 0, room_volume_m3: 45 }),
        enRoom,
        "en",
      ),
    ).toBeNull();
    expect(
      computeAirChangeRateChip(
        makeRoomPayload({
          operation_mode: "off",
          supply_level: 0,
          extract_level: 0,
          air_change_rate: 0.3,
          room_volume_m3: 45,
        }),
        enRoom,
        "en",
      ),
    ).toBeNull();
    expect(
      computeAirChangeRateChip(
        makeRoomPayload({ air_change_rate: 0.75, room_volume_m3: 53.5 }),
        deRoom,
        "de",
      ),
    ).toEqual({
      heading: "Luftwechsel",
      label: "0,75\u00a0h⁻¹",
      icon: "mdi:weather-windy",
      tooltip: "Luftwechselrate (0,75\u00a0h⁻¹ bei 53,5\u00a0m³ Raumvolumen).",
    });
    expect(
      computeAirChangeRateChip(
        makeRoomPayload({ air_change_rate: 0.6, room_volume_m3: 45 }),
        enRoom,
        "en",
      ),
    ).toEqual({
      heading: "ACH",
      label: "0.60 h⁻¹",
      icon: "mdi:weather-windy",
      tooltip: "Air change rate (0.60 h⁻¹ for 45 m³ room volume).",
    });
    expect(
      computeAirChangeRateChip(
        makeRoomPayload({ air_change_rate: 0.6, room_volume_m3: null }),
        enRoom,
        "en",
      ),
    ).toEqual({
      heading: "ACH",
      label: "0.60 h⁻¹",
      icon: "mdi:weather-windy",
      tooltip: null,
    });
    expect(
      computeAirChangeRateChip(
        makeRoomPayload({ air_change_rate: 0.6, room_volume_m3: 0 }),
        enRoom,
        "en",
      )?.tooltip,
    ).toBeNull();
  });

  it("resolves mode menu options, localized app-program metadata, and two-line preset airflow sub-labels", () => {
    const deRoom = ROOM_CARD_I18N.de;
    const deCommon = COMMON_UI_I18N.de;

    expect(isAutomatedOperationMode("interval")).toBe(true);
    expect(isAutomatedOperationMode("temperature_program")).toBe(true);
    expect(isAutomatedOperationMode("night_ventilation")).toBe(true);
    expect(isAutomatedOperationMode("co2_control")).toBe(true);
    expect(isAutomatedOperationMode("manual")).toBe(false);
    expect(isAutomatedOperationMode("constructor")).toBe(false);

    // Idling app programs at 0/0 flow are not stopped and display the auto-fan icon.
    for (const appMode of ["interval", "temperature_program", "night_ventilation"] as const) {
      const paused = makeRoomPayload({
        operation_mode: ` ${appMode} `,
        supply_level: 0,
        extract_level: 0,
        supply_measured: 0,
        extract_measured: 0,
      });
      expect(isRoomStopped(paused)).toBe(false);
      expect(computeRoomFanVisual(paused)).toEqual({
        icon: "mdi:fan-auto",
        playbackRate: 0,
      });
    }

    // resolveModeMenuOptions drives menus from operation_mode_options across all profiles with safe fallback.
    expect(
      resolveModeMenuOptions({
        operation_mode_options: [
          "inactive",
          "humidity_control",
          "co2_control",
          "automatic",
          "interval",
          "temperature_program",
          "night_ventilation",
        ],
        sensor_control_options: ["humidity_control", "co2_control", "automatic"],
      }),
    ).toEqual([
      "humidity_control",
      "co2_control",
      "automatic",
      "interval",
      "temperature_program",
      "night_ventilation",
    ]);
    expect(
      resolveModeMenuOptions({
        operation_mode_options: ["inactive", "interval", "night_ventilation", "interval", "  "],
        sensor_control_options: [],
      }),
    ).toEqual(["interval", "night_ventilation"]);
    expect(
      resolveModeMenuOptions({
        operation_mode_options: [],
        sensor_control_options: ["humidity_control"],
      }),
    ).toEqual(["humidity_control"]);
    expect(
      resolveModeMenuOptions({
        operation_mode_options: ["inactive"],
        sensor_control_options: [],
      }),
    ).toEqual([]);
    expect(
      resolveModeMenuOptions({
        operation_mode_options: [],
        sensor_control_options: [],
      }),
    ).toEqual([]);

    // Labels and icons cover both sensor modes and app programs cleanly.
    expect(operationModeOptionLabel("interval", enCommon)).toBe("Interval");
    expect(operationModeOptionLabel("temperature_program", enCommon)).toBe("Temp. program");
    expect(operationModeOptionLabel("night_ventilation", enCommon)).toBe("Night ventilation");
    expect(operationModeOptionLabel("interval", deCommon)).toBe("Intervall");
    expect(operationModeOptionLabel("temperature_program", deCommon)).toBe("Temp.-Programm");
    expect(operationModeOptionLabel("night_ventilation", deCommon)).toBe("Nachtlüftung");
    expect(operationModeOptionLabel("custom_mode", enCommon)).toBe("custom_mode");
    expect(operationModeOptionIcon("interval")).toBe("mdi:timer-sync-outline");
    expect(operationModeOptionIcon("temperature_program")).toBe("mdi:thermometer-auto");
    expect(operationModeOptionIcon("night_ventilation")).toBe("mdi:weather-night");
    expect(operationModeOptionIcon("custom_mode")).toBe("mdi:tune-variant");

    // Two-line preset sub-labels format synced m³/h values and fall back to null when unsynced.
    const synced = makeRoomPayload({
      preset_low_airflow: 10,
      preset_medium_airflow: 29.6,
      preset_high_airflow: 60,
      preset_intensive_airflow: 80,
      preset_intensive_duration: 15,
    });
    expect(presetAirflowMeta("low", synced, enCommon)).toBe("10\u00a0m³/h");
    expect(presetAirflowMeta("medium", synced, enCommon)).toBe("30\u00a0m³/h");
    expect(presetAirflowMeta("high", synced, enCommon)).toBe("60\u00a0m³/h");
    expect(presetAirflowMeta("unknown", synced, enCommon)).toBeNull();
    expect(
      presetAirflowMeta(
        "low",
        makeRoomPayload({ preset_low_airflow: null, preset_medium_airflow: Number.NaN }),
        enCommon,
      ),
    ).toBeNull();
    expect(
      presetAirflowMeta("medium", makeRoomPayload({ preset_medium_airflow: Number.NaN }), enCommon),
    ).toBeNull();

    expect(intensivePresetMeta(synced, enRoom, enCommon)).toBe("80 · 15m");
    expect(intensivePresetMeta(synced, deRoom, deCommon)).toBe("80 · 15\u00a0Min.");
    expect(
      intensivePresetMeta(
        makeRoomPayload({ preset_intensive_airflow: 80, preset_intensive_duration: null }),
        enRoom,
        enCommon,
      ),
    ).toBe("80\u00a0m³/h");
    expect(
      intensivePresetMeta(
        makeRoomPayload({ preset_intensive_airflow: 80, preset_intensive_duration: 0 }),
        enRoom,
        enCommon,
      ),
    ).toBe("80\u00a0m³/h");
    expect(
      intensivePresetMeta(
        makeRoomPayload({ preset_intensive_airflow: null, preset_intensive_duration: 15 }),
        enRoom,
        enCommon,
      ),
    ).toBeNull();
  });

  it("classifies startup initializing rooms calmly across all layouts while preserving gateway-offline and unit-offline precedence", () => {
    const initRoom = makeRoomPayload({
      available: false,
      initializing: true,
      gateway_connected: true,
      supply_level: null,
      extract_level: null,
      supply_measured: null,
      extract_measured: null,
    });
    expect(isRoomInitializing(initRoom)).toBe(true);
    for (const layout of ["full", "compact", "tile"] as const) {
      expect(computeRoomCardTone(initRoom, layout)).toBe("grey");
      expect(computeRoomBadgeTone(initRoom, layout)).toBe("off");
      expect(computeRoomFanVisual(initRoom, false, layout)).toEqual({
        icon: "mdi:progress-clock",
        playbackRate: 0,
      });
      expect(computeModeBadge(initRoom, enCommon, layout)).toEqual({
        label: "Initializing…",
        tone: "neutral",
        icon: "mdi:progress-clock",
      });
    }

    // Gateway disconnect overrides initializing.
    const gwOffline = makeRoomPayload({
      ...initRoom,
      gateway_connected: false,
    });
    expect(isRoomInitializing(gwOffline)).toBe(false);
    expect(computeRoomCardTone(gwOffline, "full")).toBe("red");
    expect(computeRoomBadgeTone(gwOffline, "full")).toBe("error");
    expect(computeModeBadge(gwOffline, enCommon, "full")).toEqual({
      label: "Gateway offline",
      tone: "error",
      icon: "mdi:lan-disconnect",
    });

    // Genuine offline unit (initializing=false) keeps full red/error/unavailable behavior.
    const offlineRoom = makeRoomPayload({
      ...initRoom,
      initializing: false,
    });
    expect(isRoomInitializing(offlineRoom)).toBe(false);
    expect(computeRoomCardTone(offlineRoom, "full")).toBe("red");
    expect(computeRoomBadgeTone(offlineRoom, "full")).toBe("error");
    expect(computeRoomFanVisual(offlineRoom, false, "full")).toEqual({
      icon: "mdi:fan-alert",
      playbackRate: 0,
    });
    expect(computeModeBadge(offlineRoom, enCommon, "full")).toEqual({
      label: "Unavailable",
      tone: "error",
      icon: "mdi:lan-disconnect",
    });

    // Available unit is never initializing even if flag lags briefly.
    expect(isRoomInitializing(makeRoomPayload({ available: true, initializing: true }))).toBe(
      false,
    );
  });

  it("derives unified mode/preset dropdown visibility, active preset, and closed trigger metadata across all room states", () => {
    expect(hasUnifiedModeMenu({ preset_options: ["low"] }, [], undefined)).toBe(true);
    expect(hasUnifiedModeMenu({ preset_options: [] }, ["interval"], undefined)).toBe(true);
    expect(hasUnifiedModeMenu({ preset_options: [] }, [], "switch.sched")).toBe(true);
    expect(hasUnifiedModeMenu({ preset_options: [] }, [], undefined)).toBe(false);

    const balanced30 = effectiveTargetPair(
      makeRoomPayload({ supply_level: 30, extract_level: 30 }),
    );
    const split3050 = effectiveTargetPair(makeRoomPayload({ supply_level: 30, extract_level: 50 }));
    const unknownTarget = { supply: null, extract: null, known: false } as const;

    // resolveActivePreset gates offline, stopped, automated, intensive, external override, unbalanced, and unknown preset.
    expect(
      resolveActivePreset(
        makeRoomPayload({ preset_mode: "medium", preset_options: ["low", "medium", "high"] }),
        balanced30,
        true,
        false,
        false,
      ),
    ).toBe("medium");
    expect(
      resolveActivePreset(
        makeRoomPayload({ preset_mode: "medium" }),
        balanced30,
        false,
        false,
        false,
      ),
    ).toBeNull();
    expect(
      resolveActivePreset(
        makeRoomPayload({ preset_mode: "medium" }),
        balanced30,
        true,
        true,
        false,
      ),
    ).toBeNull();
    expect(
      resolveActivePreset(
        makeRoomPayload({ preset_mode: "medium" }),
        balanced30,
        true,
        false,
        true,
      ),
    ).toBeNull();
    expect(
      resolveActivePreset(
        makeRoomPayload({ preset_mode: "medium", intensive_active: true }),
        balanced30,
        true,
        false,
        false,
      ),
    ).toBeNull();
    expect(
      resolveActivePreset(
        makeRoomPayload({ preset_mode: "medium", external_override_active: true }),
        balanced30,
        true,
        false,
        false,
      ),
    ).toBeNull();
    expect(
      resolveActivePreset(
        makeRoomPayload({ preset_mode: "medium" }),
        split3050,
        true,
        false,
        false,
      ),
    ).toBeNull();
    expect(
      resolveActivePreset(
        makeRoomPayload({ preset_mode: "custom" }),
        balanced30,
        true,
        false,
        false,
      ),
    ).toBeNull();
    expect(
      resolveActivePreset(makeRoomPayload({ preset_mode: null }), balanced30, true, false, false),
    ).toBeNull();

    const manualBadge = computeModeBadge(makeRoomPayload(), enCommon);
    // Offline: neutral generic label (never duplicates header status chip).
    expect(
      computeUnifiedTriggerInfo(
        makeRoomPayload({ available: false }),
        unknownTarget,
        false,
        false,
        false,
        computeModeBadge(makeRoomPayload({ available: false }), enCommon),
        enCommon,
      ),
    ).toEqual({
      icon: "mdi:tune-variant",
      label: "Operating mode",
      meta: null,
      tone: "neutral",
      isPresetActive: false,
    });

    // External override: warn tone.
    expect(
      computeUnifiedTriggerInfo(
        makeRoomPayload({ external_override_active: true }),
        balanced30,
        true,
        false,
        false,
        manualBadge,
        enCommon,
      ),
    ).toMatchObject({ label: "External override", tone: "warn", isPresetActive: false });

    // Automated mode: info tone with modeBadge icon/label.
    const co2Payload = makeRoomPayload({ operation_mode: "co2_control" });
    expect(
      computeUnifiedTriggerInfo(
        co2Payload,
        balanced30,
        true,
        false,
        true,
        computeModeBadge(co2Payload, enCommon),
        enCommon,
      ),
    ).toMatchObject({
      icon: "mdi:molecule-co2",
      label: "CO₂",
      tone: "info",
      isPresetActive: false,
    });

    // Active preset: highlighted with airflow meta.
    expect(
      computeUnifiedTriggerInfo(
        makeRoomPayload({ preset_mode: "high", preset_high_airflow: 60 }),
        balanced30,
        true,
        false,
        false,
        manualBadge,
        enCommon,
      ),
    ).toEqual({
      icon: "mdi:fan-speed-3",
      label: "High",
      meta: "60\u00a0m³/h",
      tone: "neutral",
      isPresetActive: true,
    });

    // Stopped: Off.
    expect(
      computeUnifiedTriggerInfo(
        makeRoomPayload({ operation_mode: "off", supply_level: 0, extract_level: 0 }),
        { supply: 0, extract: 0, known: true },
        true,
        true,
        false,
        manualBadge,
        enCommon,
      ),
    ).toMatchObject({
      icon: "mdi:power",
      label: "Off",
      tone: "neutral",
      isPresetActive: false,
    });

    // Unbalanced split (or operation_mode="unbalanced"): info tone.
    expect(
      computeUnifiedTriggerInfo(
        makeRoomPayload({ preset_mode: null, supply_level: 30, extract_level: 50 }),
        split3050,
        true,
        false,
        false,
        manualBadge,
        enCommon,
      ),
    ).toMatchObject({ icon: "mdi:swap-horizontal", label: "Unbalanced", tone: "info" });
    expect(
      computeUnifiedTriggerInfo(
        makeRoomPayload({
          preset_mode: null,
          operation_mode: "unbalanced",
          intensive_active: true,
        }),
        balanced30,
        true,
        false,
        false,
        manualBadge,
        enCommon,
      ),
    ).toMatchObject({ label: "Unbalanced", tone: "info" });

    // Unknown targets when not intensive -> Unknown; intensive over unknown -> Manual.
    expect(
      computeUnifiedTriggerInfo(
        makeRoomPayload({ preset_mode: null, supply_level: null, extract_level: null }),
        unknownTarget,
        true,
        false,
        false,
        manualBadge,
        enCommon,
      ),
    ).toMatchObject({ icon: "mdi:help-circle-outline", label: "Unknown" });
    expect(
      computeUnifiedTriggerInfo(
        makeRoomPayload({
          preset_mode: null,
          supply_level: null,
          extract_level: null,
          intensive_active: true,
        }),
        unknownTarget,
        true,
        false,
        false,
        manualBadge,
        enCommon,
      ),
    ).toMatchObject({ icon: "mdi:fan", label: "Manual" });
  });
});
