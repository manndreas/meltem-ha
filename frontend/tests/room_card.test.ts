import { describe, expect, it, vi } from "vitest";

import { MeltemRoomCard } from "../src/cards/room/room-card.ts";
import {
  airflowToFanPercentage,
  averageMeasuredAirflow,
  buildTileKpis,
  clampAirflow,
  computeActualMismatchText,
  computeAirflowHeadline,
  computeModeBadge,
  computeRoomCardTone,
  computeRoomFanVisual,
  computeRoomHeaderIcon,
  computeTileAlert,
  computeWriteBadge,
  coupledSliderValue,
  effectiveFanAirflow,
  effectiveTargetPair,
  fanSpinDurationSeconds,
  filterChipTone,
  formatDehumidifyTooltip,
  hrvStatusTooltip,
  isRoomStopped,
  isTransientWriteStatus,
  loadRememberedAirflow,
  presetOptionIcon,
  presetOptionLabel,
  type RoomCardConfig,
  resolveRoomKpiMode,
  resolveRoomLayout,
  resolveSplitMode,
  saveRememberedAirflow,
  sensorOptionIcon,
  sensorOptionLabel,
  stripUnitAlertPrefix,
} from "../src/cards/room/room-logic.ts";
import {
  co2ChipTone,
  isSensorControlledOperationMode as isSensorControlledMode,
} from "../src/cards/shared.ts";
import type { MeltemAirflowSlider } from "../src/components/airflow_slider.ts";
import { COMMON_UI_I18N } from "../src/generated/i18n/common.ts";
import { ROOM_CARD_I18N } from "../src/generated/i18n/room.ts";
import type { RoomOverviewPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import { dismissFallbackToast } from "../src/toast.ts";
import { makeAlertItem, makeRoomPayload } from "./helpers/fixtures.ts";
import {
  captureEvents,
  createDeferred,
  makeMockHass,
  makeSubHass,
  mockCallService,
  mockCallWS,
  mountCard,
  type SubHassOptions,
  settle,
} from "./helpers/hass.ts";

const CARD_TAG = "mv-test-room-card";

defineElementOnce(CARD_TAG, MeltemRoomCard);

function shadowOf(card: MeltemRoomCard): ShadowRoot {
  const root = card.shadowRoot;
  if (!root) {
    throw new Error("Expected MeltemRoomCard to have an open shadowRoot");
  }
  return root;
}

function queryRequired<T extends Element = HTMLElement>(card: MeltemRoomCard, selector: string): T {
  const el = shadowOf(card).querySelector<T>(selector);
  if (!el) {
    throw new Error(`Expected element matching "${selector}" in MeltemRoomCard shadowRoot`);
  }
  return el;
}

function queryButton(card: MeltemRoomCard, selector: string): HTMLButtonElement {
  return queryRequired<HTMLButtonElement>(card, selector);
}

function queryButtonByText(
  card: MeltemRoomCard,
  selector: string,
  text: string,
): HTMLButtonElement {
  const match = Array.from(shadowOf(card).querySelectorAll<HTMLButtonElement>(selector)).find(
    (btn) => btn.textContent?.trim() === text,
  );
  if (!match) {
    throw new Error(`Expected button "${selector}" with text "${text}"`);
  }
  return match;
}

function querySlider(card: MeltemRoomCard, selector = "mv-airflow-slider"): MeltemAirflowSlider {
  return queryRequired<MeltemAirflowSlider>(card, selector);
}

function querySliders(card: MeltemRoomCard, selector = "mv-airflow-slider"): MeltemAirflowSlider[] {
  return Array.from(shadowOf(card).querySelectorAll<MeltemAirflowSlider>(selector));
}

function dispatchSlider(
  slider: Element,
  type: "airflow-preview" | "airflow-commit",
  value: number,
): CustomEvent<{ value: number }> {
  const event = new CustomEvent<{ value: number }>(type, {
    detail: { value },
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  slider.dispatchEvent(event);
  return event;
}

function dispatchSliderCancel(slider: Element): void {
  slider.dispatchEvent(new CustomEvent("airflow-cancel", { bubbles: true, composed: true }));
}

function setRawConfig(card: MeltemRoomCard, raw: unknown): void {
  card.setConfig(raw as RoomCardConfig);
}

async function mountSubscribedRoomCard(
  payloadOverrides: Partial<RoomOverviewPayload> = {},
  config: RoomCardConfig = { unit: "slave_2", layout: "full" },
  subOptions: SubHassOptions = {},
) {
  const sub = makeSubHass(makeRoomPayload(payloadOverrides), subOptions);
  const card = mountCard<MeltemRoomCard>(CARD_TAG, config, sub.hass);
  await settle(card);
  expect(shadowOf(card).querySelector(".mv-room-card")).not.toBeNull();
  return { card, ...sub };
}

async function flushFakeTimers(card: MeltemRoomCard, ms = 10): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
  await card.updateComplete;
}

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
    expect(
      computeRoomCardTone(
        makeRoomPayload({ alerts: [makeAlertItem({ severity: "warning", title: "Warn" })] }),
      ),
    ).toBe("amber");
    expect(computeRoomCardTone(makeRoomPayload({ supply_level: 0, extract_level: 0 }))).toBe(
      "grey",
    );

    expect(computeRoomHeaderIcon(balanced)).toBe("mdi:fan");
    expect(computeRoomHeaderIcon(makeRoomPayload({ available: false }))).toBe("mdi:fan-alert");
    expect(computeRoomHeaderIcon(makeRoomPayload({ write_status: "failed" }))).toBe(
      "mdi:fan-alert",
    );
    expect(computeRoomHeaderIcon(makeRoomPayload({ frost_protection_active: true }))).toBe(
      "mdi:snowflake-alert",
    );
    // Active flow uses the symmetric spinning rotor; idling/unknown flow falls back to static mode glyphs.
    expect(computeRoomHeaderIcon(makeRoomPayload({ intensive_active: true }))).toBe("mdi:fan");
    expect(
      computeRoomHeaderIcon(
        makeRoomPayload({ intensive_active: true, supply_measured: 0, extract_measured: 0 }),
      ),
    ).toBe("mdi:fan-plus");
    expect(computeRoomHeaderIcon(makeRoomPayload({ operation_mode: "automatic" }))).toBe("mdi:fan");
    expect(
      computeRoomHeaderIcon(
        makeRoomPayload({ operation_mode: "automatic", supply_measured: 0, extract_measured: 0 }),
      ),
    ).toBe("mdi:fan-auto");
    expect(computeRoomHeaderIcon(makeRoomPayload({ supply_level: 0, extract_level: 0 }))).toBe(
      "mdi:fan-off",
    );
  });

  it("quantizes fan spin duration across 5 buckets and derives honest room fan visuals", () => {
    // Stopped, non-positive, non-finite, or missing flow produces null (no spin).
    for (const flow of [null, undefined, 0, -5, Number.NaN, Number.POSITIVE_INFINITY] as const) {
      expect(fanSpinDurationSeconds(flow, 100)).toBeNull();
    }

    // All 5 buckets for max_airflow = 100 (including over-cap clamping).
    expect(fanSpinDurationSeconds(1, 100)).toBe(6.0);
    expect(fanSpinDurationSeconds(20, 100)).toBe(6.0);
    expect(fanSpinDurationSeconds(21, 100)).toBe(4.4);
    expect(fanSpinDurationSeconds(40, 100)).toBe(4.4);
    expect(fanSpinDurationSeconds(41, 100)).toBe(3.2);
    expect(fanSpinDurationSeconds(65, 100)).toBe(3.2);
    expect(fanSpinDurationSeconds(66, 100)).toBe(2.3);
    expect(fanSpinDurationSeconds(85, 100)).toBe(2.3);
    expect(fanSpinDurationSeconds(86, 100)).toBe(1.6);
    expect(fanSpinDurationSeconds(100, 100)).toBe(1.6);
    expect(fanSpinDurationSeconds(140, 100)).toBe(1.6);

    // All 5 buckets for M-WRG-S (max_airflow = 97) and invalid max_airflow fallback (100).
    expect(fanSpinDurationSeconds(19, 97)).toBe(6.0);
    expect(fanSpinDurationSeconds(38, 97)).toBe(4.4);
    expect(fanSpinDurationSeconds(63, 97)).toBe(3.2);
    expect(fanSpinDurationSeconds(82, 97)).toBe(2.3);
    expect(fanSpinDurationSeconds(83, 97)).toBe(1.6);
    expect(fanSpinDurationSeconds(97, 97)).toBe(1.6);
    expect(fanSpinDurationSeconds(40, 0)).toBe(4.4);
    expect(fanSpinDurationSeconds(40, -10)).toBe(4.4);
    expect(fanSpinDurationSeconds(40, Number.NaN)).toBe(4.4);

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
      spinDurationS: null,
    });
    expect(computeRoomFanVisual(makeRoomPayload({ write_status: "failed" }))).toEqual({
      icon: "mdi:fan-alert",
      spinDurationS: null,
    });
    expect(
      computeRoomFanVisual(
        makeRoomPayload({ alerts: [makeAlertItem({ severity: "error", title: "Fault" })] }),
      ),
    ).toEqual({ icon: "mdi:fan-alert", spinDurationS: null });
    expect(computeRoomFanVisual(makeRoomPayload({ frost_protection_active: true }))).toEqual({
      icon: "mdi:snowflake-alert",
      spinDurationS: null,
    });
    expect(computeRoomFanVisual(makeRoomPayload({ supply_level: 0, extract_level: 0 }))).toEqual({
      icon: "mdi:fan-off",
      spinDurationS: null,
    });
    expect(
      computeRoomFanVisual(makeRoomPayload({ supply_measured: 40, extract_measured: 40 })),
    ).toEqual({ icon: "mdi:fan", spinDurationS: 4.4 });
    expect(
      computeRoomFanVisual(
        makeRoomPayload({
          operation_mode: "co2_control",
          supply_measured: 70,
          extract_measured: 70,
        }),
      ),
    ).toEqual({ icon: "mdi:fan", spinDurationS: 2.3 });
    expect(
      computeRoomFanVisual(
        makeRoomPayload({ intensive_active: true, supply_measured: 100, extract_measured: 100 }),
      ),
    ).toEqual({ icon: "mdi:fan", spinDurationS: 1.6 });
    expect(
      computeRoomFanVisual(
        makeRoomPayload({
          intensive_active: true,
          supply_measured: null,
          extract_measured: null,
        }),
      ),
    ).toEqual({ icon: "mdi:fan-plus", spinDurationS: null });
    expect(
      computeRoomFanVisual(
        makeRoomPayload({
          operation_mode: "humidity_control",
          supply_measured: 0,
          extract_measured: 0,
        }),
      ),
    ).toEqual({ icon: "mdi:fan-auto", spinDurationS: null });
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
    ).toEqual({ icon: "mdi:fan", spinDurationS: null });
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
    expect(computeModeBadge(makeRoomPayload({ intensive_active: true }), enCommon).label).toBe(
      "Intensive",
    );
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
    expect(filterChipTone(null, false)).toBe("neutral");
    expect(filterChipTone(Number.NEGATIVE_INFINITY, false)).toBe("neutral");
    expect(filterChipTone(Number.NaN, false)).toBe("neutral");
    expect(filterChipTone(20, false)).toBe("warn");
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

    expect(sensorOptionIcon("humidity_control")).toBe("mdi:water-percent");
    expect(sensorOptionIcon("co2_control")).toBe("mdi:molecule-co2");
    expect(sensorOptionIcon("automatic")).toBe("mdi:fan-auto");
    expect(sensorOptionIcon("custom")).toBe("mdi:tune-variant");

    expect(sensorOptionLabel("humidity_control", enCommon)).toBe("Humidity");
    expect(sensorOptionLabel("co2_control", enCommon)).toBe("CO₂");
    expect(sensorOptionLabel("automatic", enCommon)).toBe("Auto");
    expect(sensorOptionLabel("other", enCommon)).toBe("other");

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

    // Soon-due filter without backend unit_filter alert surfaces warn filter badge.
    const soonFilter = computeTileAlert(
      makeRoomPayload({ days_until_filter_change: 18, filter_change_due: false }),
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
    expect(soonFilter?.label).toContain("Filter: 18 d");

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
  });
});

describe("<meltem-room-card> lifecycle, config & chrome", () => {
  it("exposes static metadata, card sizing, skeleton chrome, WS error retry, and empty state", async () => {
    expect(MeltemRoomCard.getStubConfig()).toMatchObject({
      type: "custom:meltem-room-card",
      layout: "full",
    });
    expect(MeltemRoomCard.getConfigForm()).toHaveProperty("schema");

    const card = mountCard<MeltemRoomCard>(CARD_TAG, {
      unit: "slave_2",
      layout: "compact",
    });
    expect(card.getCardSize()).toBe(3);
    expect(card.getGridOptions()).toMatchObject({ columns: "full" });
    await card.updateComplete;
    const skelCard = queryRequired(card, "ha-card");
    expect(skelCard.classList.contains("is-chrome-state")).toBe(true);
    expect(skelCard.hasAttribute("aria-busy")).toBe(false);
    expect(queryRequired(card, ".mv-skeleton").getAttribute("aria-busy")).toBe("true");

    // WS error renders retry box.
    card.hass = makeMockHass({
      callWS: async () => {
        throw new Error("gateway down");
      },
    });
    await settle(card);
    expect(queryRequired(card, ".mv-error-box").textContent).toContain("gateway down");

    // Empty found=false state.
    card.hass = makeSubHass(makeRoomPayload({ found: false })).hass;
    await settle(card);
    expect(shadowOf(card).querySelector(".mv-empty-state")).not.toBeNull();
  });

  it("sanitizes unsafe navigation paths, avoids refetching on display-only setConfig edits, and handles malformed configs", async () => {
    const callWS = mockCallWS(() => makeRoomPayload());
    const card = mountCard<MeltemRoomCard>(
      CARD_TAG,
      { unit: "slave_2", layout: "full", navigation_path: "javascript:alert(1)" },
      makeMockHass({ callWS }),
    );
    await settle(card);
    expect(queryRequired(card, ".mv-room-name").textContent).toBe("Living Room");

    // Unsafe navigation_path is stripped: header renders static span, no nav chevron button.
    expect(shadowOf(card).querySelector(".mv-room-title-btn")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-nav-btn")).toBeNull();

    // Display-only setConfig edits (layout, kpi_mode, external URL rejection) do NOT refetch.
    const callsBefore = callWS.mock.calls.length;
    dispatchSlider(querySlider(card), "airflow-preview", 75);
    await card.updateComplete;
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("75");

    card.setConfig({
      unit: "slave_2",
      layout: "tile",
      kpi_mode: "overview",
      navigation_path: "https://evil.example/room",
    });
    await card.updateComplete;
    expect(callWS.mock.calls.length).toBe(callsBefore);
    // Changing layout clears stale drag preview and unsafe nav falls back to more-info in tile header.
    expect(queryRequired(card, ".mv-tile-flow").textContent).toContain("40");
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    queryButton(card, ".mv-tile-main-btn").click();
    expect(moreInfo.events.map((e) => e.entityId)).toContain("fan.living_supply");

    // Changing language triggers a WS refetch; malformed non-object configs reset cleanly.
    card.setConfig({ unit: "slave_2", layout: "tile", language: "de" });
    await settle(card);
    expect(callWS.mock.calls.length).toBeGreaterThan(callsBefore);

    setRawConfig(card, []);
    expect(card.getCardSize()).toBe(4);
    setRawConfig(card, null);
    expect(card.getCardSize()).toBe(4);
  });

  it("reacts to live hass temperature-unit updates and detaching/re-attaching hass cleanly", async () => {
    const { card, hass } = await mountSubscribedRoomCard({
      extract_air_temperature: 20,
      supply_air_temperature: 18,
      outdoor_air_temperature: 5,
    });
    expect(card.hass).toBe(hass);
    expect(shadowOf(card).textContent).toContain("20.0\u00a0°C");

    // Updating hass unit_system and per-entity unit_of_measurement re-renders temperatures in subscribed mode.
    card.hass = {
      ...hass,
      config: { unit_system: { temperature: "°F" } },
      states: {
        ...hass.states,
        "sensor.living_supply_temp": {
          state: "291.15",
          attributes: { unit_of_measurement: "K" },
        },
      },
    };
    await card.updateComplete;
    expect(shadowOf(card).textContent).toContain("68.0\u00a0°F");
    expect(shadowOf(card).textContent).toContain("291.1\u00a0K");
    expect(shadowOf(card).textContent).toContain("41.0\u00a0°F");

    // Detaching hass clears active preview and disables interactive controls; re-attaching re-enables them.
    const slider = querySlider(card);
    dispatchSlider(slider, "airflow-preview", 70);
    await card.updateComplete;
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("70");

    card.hass = undefined;
    await card.updateComplete;
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("40");
    expect(slider.disabled).toBe(true);
    expect(queryButton(card, ".mv-power-btn").disabled).toBe(true);

    card.hass = hass;
    await card.updateComplete;
    expect(queryButton(card, ".mv-power-btn").disabled).toBe(false);
  });

  it("watches telemetry entities and renders a post-load error banner in fallback callWS mode", async () => {
    let failPoll = false;
    const card = mountCard<MeltemRoomCard>(
      CARD_TAG,
      { unit: "slave_2", language: "en" },
      makeMockHass({
        states: { "sensor.living_co2": { state: "720", last_updated: "t1" } },
        callWS: async () => {
          if (failPoll) throw new Error("Telemetry poll failed");
          return makeRoomPayload();
        },
      }),
    );
    await settle(card);
    expect(queryRequired(card, ".mv-room-name").textContent).toBe("Living Room");

    failPoll = true;
    card.hass = {
      ...card.hass,
      states: { "sensor.living_co2": { state: "950", last_updated: "t2" } },
    };
    await settle(card);
    expect(queryRequired(card, ".mv-error-box").textContent).toContain("Telemetry poll failed");
    expect(queryRequired(card, ".mv-room-name").textContent).toBe("Living Room");
  });

  it("suppresses stale toasts when disconnected mid-flight", async () => {
    const svcGate = createDeferred<void>();
    const { card } = await mountSubscribedRoomCard(
      {},
      { unit: "slave_2", layout: "full" },
      { callService: mockCallService(() => svcGate.promise) },
    );

    // Rejecting after disconnect must not display a stale error toast.
    dispatchSlider(querySlider(card), "airflow-commit", 60);
    await card.updateComplete;
    card.remove();
    svcGate.reject(new Error("late failure"));
    await settle(card);
    expect(document.getElementById("mv-fallback-toast")).toBeNull();

    // Disconnecting during fallback callWS refresh suppresses stale success toast as well.
    const refreshGate = createDeferred<RoomOverviewPayload>();
    let firstLoad = true;
    const fbCard = mountCard<MeltemRoomCard>(
      CARD_TAG,
      { unit: "slave_2", layout: "full" },
      makeMockHass({
        callWS: mockCallWS(() => {
          if (firstLoad) {
            firstLoad = false;
            return makeRoomPayload();
          }
          return refreshGate.promise;
        }),
        callService: mockCallService(async () => {}),
      }),
    );
    await settle(fbCard);
    queryButton(fbCard, ".mv-intensive-btn").click();
    await settle(fbCard);
    fbCard.remove();
    refreshGate.resolve(makeRoomPayload({ intensive_active: true }));
    await settle(fbCard);
    expect(document.getElementById("mv-fallback-toast")).toBeNull();
  });
});

describe("<meltem-room-card> airflow controls & split mode", () => {
  it("commits atomic set_airflow once on release, cancels preview cleanly, and switches coupled/split modes", async () => {
    const { card, callService } = await mountSubscribedRoomCard(
      { write_status: "mismatch", write_status_detail: "Expected 40, got 30" },
      { unit: "slave_2", layout: "full", navigation_path: "room-slave-2" },
    );
    expect(queryRequired(card, ".mv-room-name").textContent).toBe("Living Room");

    // Preview updates hero without calling any service; cancel restores settled value.
    const slider = querySlider(card);
    dispatchSlider(slider, "airflow-preview", 65);
    await card.updateComplete;
    expect(callService).not.toHaveBeenCalled();
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("65");

    dispatchSliderCancel(slider);
    await card.updateComplete;
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("40");

    // Commit calls atomic set_airflow once.
    dispatchSlider(slider, "airflow-commit", 65);
    await settle(card);
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 65, extract_airflow: 65 },
      { device_id: "dev_living" },
    );

    // Toggle Coupled -> Split via single icon toggle syncs link_airflow switch and shows 2 sliders.
    const linkBtn = queryButton(card, ".mv-link-toggle");
    expect(linkBtn.getAttribute("aria-pressed")).toBe("true");
    expect(linkBtn.classList.contains("is-linked")).toBe(true);
    linkBtn.click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("switch", "turn_off", {
      entity_id: "switch.living_link",
    });
    expect(linkBtn.getAttribute("aria-pressed")).toBe("false");
    expect(linkBtn.classList.contains("is-linked")).toBe(false);

    const splitSliders = querySliders(card);
    expect(splitSliders).toHaveLength(2);
    dispatchSlider(splitSliders[0], "airflow-preview", 55);
    dispatchSlider(splitSliders[0], "airflow-commit", 55);
    await settle(card);
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 55, extract_airflow: 65 },
      { device_id: "dev_living" },
    );

    dispatchSlider(splitSliders[1], "airflow-preview", 25);
    dispatchSlider(splitSliders[1], "airflow-commit", 25);
    await settle(card);
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 55, extract_airflow: 25 },
      { device_id: "dev_living" },
    );
  });

  it("toggles coupled/split without slider flicker, survives balanced echo and rapid double-toggles, and rolls back on failure", async () => {
    const queue: Array<ReturnType<typeof createDeferred<void>>> = [];
    const callService = mockCallService(() => {
      const next = createDeferred<void>();
      queue.push(next);
      return next.promise;
    });
    const { card, push } = await mountSubscribedRoomCard(
      {
        airflow_linked: true,
        supply_level: 50,
        extract_level: 50,
        supply_measured: 50,
        extract_measured: 50,
      },
      { unit: "slave_2", layout: "full" },
      { callService },
    );
    expect(querySliders(card)).toHaveLength(2);
    expect(shadowOf(card).querySelector(".mv-slider-group.is-linked")).not.toBeNull();
    expect(shadowOf(card).querySelector(".mv-slider-group.is-split")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-hero-actions mv-tooltip")).toBeNull();
    expect(queryButton(card, ".mv-link-toggle").getAttribute("title")).toBeNull();

    // Dragging or committing the extract slider while linked previews both sliders synchronously and sends balanced airflow.
    const linkedSliders = querySliders(card);
    dispatchSlider(linkedSliders[1], "airflow-preview", 65);
    await card.updateComplete;
    expect(linkedSliders[0].value).toBe(65);
    expect(linkedSliders[1].value).toBe(65);
    dispatchSliderCancel(linkedSliders[1]);
    await card.updateComplete;
    expect(linkedSliders[0].value).toBe(50);
    expect(linkedSliders[1].value).toBe(50);
    dispatchSlider(linkedSliders[1], "airflow-commit", 60);
    await settle(card);
    expect(callService).toHaveBeenLastCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 60, extract_airflow: 60 },
      { device_id: "dev_living" },
    );
    queue.shift()?.resolve();
    await settle(card);
    document.getElementById("mv-fallback-toast")?.remove();
    callService.mockClear();

    // Click Split while balanced: switches immediately to independent mode without layout jump or flicker.
    queryButton(card, ".mv-link-toggle").click();
    await card.updateComplete;
    const splitSliders = querySliders(card);
    expect(splitSliders).toHaveLength(2);
    expect(shadowOf(card).querySelector(".mv-slider-group.is-split")).not.toBeNull();
    expect(shadowOf(card).querySelector(".mv-slider-group.is-linked")).toBeNull();
    expect(splitSliders.every((s) => !s.disabled && !s.pending)).toBe(true);

    // Resolve switch.turn_off and echo airflow_linked=false with balanced 50/50: must stay in Split.
    queue.shift()?.resolve();
    await settle(card);
    push(
      makeRoomPayload({
        airflow_linked: false,
        supply_level: 50,
        extract_level: 50,
        supply_measured: 50,
        extract_measured: 50,
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-slider-group.is-split")).not.toBeNull();

    // External toggle turning link_airflow ON still switches back to Coupled cleanly.
    push(
      makeRoomPayload({
        airflow_linked: true,
        supply_level: 50,
        extract_level: 50,
        supply_measured: 50,
        extract_measured: 50,
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-slider-group.is-linked")).not.toBeNull();

    // Rapid double-toggle while turn_off is still in flight sends turn_on and ignores stale turn_off rejection.
    callService.mockClear();
    queryButton(card, ".mv-link-toggle").click();
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-slider-group.is-split")).not.toBeNull();
    queryButton(card, ".mv-link-toggle").click();
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-slider-group.is-linked")).not.toBeNull();
    expect(callService).toHaveBeenNthCalledWith(1, "switch", "turn_off", {
      entity_id: "switch.living_link",
    });
    expect(callService).toHaveBeenNthCalledWith(2, "switch", "turn_on", {
      entity_id: "switch.living_link",
    });
    queue.shift()?.reject(new Error("stale turn_off failed"));
    queue.shift()?.resolve();
    await settle(card);
    expect(shadowOf(card).querySelector(".mv-slider-group.is-linked")).not.toBeNull();
    expect(document.getElementById("mv-fallback-toast")).toBeNull();

    // Standalone failed link toggle reverts back to previous mode cleanly and shows error toast.
    queryButton(card, ".mv-link-toggle").click();
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-slider-group.is-split")).not.toBeNull();
    queue.shift()?.reject(new Error("link switch failed"));
    await settle(card);
    expect(shadowOf(card).querySelector(".mv-slider-group.is-linked")).not.toBeNull();
    expect(document.getElementById("mv-fallback-toast")?.textContent).toContain(
      "link switch failed",
    );

    // Without a link_airflow entity, split toggle switches UI locally with zero service calls.
    callService.mockClear();
    push(
      makeRoomPayload({
        airflow_linked: true,
        entities: {
          supply_level: "fan.living_supply",
          extract_level: "fan.living_extract",
        },
      }),
    );
    await card.updateComplete;
    queryButton(card, ".mv-link-toggle").click();
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-slider-group.is-split")).not.toBeNull();
    expect(callService).not.toHaveBeenCalled();
  });

  it("keeps the balance chip steady while dragging split sliders and holds committed targets until WS catches up", async () => {
    const { card, push, callService } = await mountSubscribedRoomCard(
      {
        airflow_linked: false,
        supply_level: 45,
        extract_level: 50,
        supply_measured: 50,
        extract_measured: 50,
        alerts: [],
      },
      { unit: "slave_2", layout: "compact", show_header: true },
    );
    expect(querySliders(card)).toHaveLength(2);

    const balanceBefore = queryRequired(card, ".mv-balance-chip");
    expect(balanceBefore.textContent).toContain("−5");
    expect(balanceBefore.classList.contains("is-dragging")).toBe(false);

    // Dragging supply slider updates hero numbers live, but freezes balance chip and dims it.
    const supplySlider = querySliders(card)[0];
    dispatchSlider(supplySlider, "airflow-preview", 40);
    await card.updateComplete;
    expect(queryRequired(card, ".mv-supply-val").textContent).toContain("40");
    const balanceDuringDrag = queryRequired(card, ".mv-balance-chip");
    expect(balanceDuringDrag.textContent).toContain("−5");
    expect(balanceDuringDrag.classList.contains("is-dragging")).toBe(true);

    // Committing updates target & balance cleanly once without snapping back before WS push.
    dispatchSlider(supplySlider, "airflow-commit", 40);
    await settle(card);
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 40, extract_airflow: 50 },
      { device_id: "dev_living" },
    );
    expect(queryRequired(card, ".mv-supply-val").textContent).toContain("40");
    const balanceCommitted = queryRequired(card, ".mv-balance-chip");
    expect(balanceCommitted.textContent).toContain("−10");
    expect(balanceCommitted.classList.contains("is-dragging")).toBe(false);

    // Once WS push catches up, committed hold clears and server state drives the readout.
    push(
      makeRoomPayload({
        airflow_linked: false,
        supply_level: 40,
        extract_level: 50,
        supply_measured: 40,
        extract_measured: 50,
        alerts: [],
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-balance-chip").textContent).toContain("−10");
  });

  it("offers one-tap Balance when switching an unbalanced room to coupled and avoids German label duplication", async () => {
    const { card, callService } = await mountSubscribedRoomCard(
      {
        airflow_linked: false,
        supply_level: 30,
        extract_level: 35,
      },
      { unit: "slave_3", layout: "compact", show_profile_badge: false },
    );
    expect(shadowOf(card).querySelector(".mv-room-profile")).toBeNull();
    expect(querySliders(card, ".mv-split-slider")).toHaveLength(2);

    // Switching unbalanced split room to Coupled shows one-tap Balance (33) chip without unexpected write.
    queryButton(card, ".mv-link-toggle").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("switch", "turn_on", {
      entity_id: "switch.living_link",
    });

    const balanceApplyBtn = queryButton(card, ".mv-balance-apply-btn");
    expect(balanceApplyBtn.textContent).toContain("Balance (33)");
    balanceApplyBtn.click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 33, extract_airflow: 33 },
      { device_id: "dev_living" },
    );

    // German unified sliders use directional labels ("Zuluft" / "Abluft") and balanced split chip avoids "Bilanz Ausgeglichen".
    const deMount = await mountSubscribedRoomCard(
      {
        language: "de",
        name: "Wohnzimmer",
        airflow_linked: true,
        supply_level: 40,
        extract_level: 40,
        supply_measured: 40,
        extract_measured: 40,
      },
      { unit: "slave_2", layout: "full", language: "de" },
    );
    const deSliders = querySliders(deMount.card);
    expect(deSliders.map((s) => s.label)).toEqual(["Wohnzimmer Zuluft", "Wohnzimmer Abluft"]);

    queryButton(deMount.card, ".mv-link-toggle").click();
    await settle(deMount.card);
    const balanceChip = queryRequired(deMount.card, ".mv-balance-chip");
    expect(balanceChip.textContent?.trim()).toBe("Ausgeglichen");
    expect(balanceChip.textContent).not.toContain("Bilanz Ausgeglichen");
  });

  it("blocks commits safely on null opposite targets, busy state, and non-finite slider events", async () => {
    let pendingGate: ReturnType<typeof createDeferred<void>> | null = null;
    const callService = mockCallService(() => pendingGate?.promise ?? Promise.resolve());
    const sub = makeSubHass(
      makeRoomPayload({
        supply_level: 50,
        extract_level: null,
        supply_measured: 50,
        extract_measured: null,
        airflow_linked: false,
      }),
      { callService },
    );
    const card = mountCard<MeltemRoomCard>(CARD_TAG, undefined, sub.hass);
    setRawConfig(card, { unit: 2, layout: "full", navigation_path: "room-slave-2" });
    await settle(card);

    // In split mode with extract=null, supply slider is disabled & commit is prevented (never writes extract=0).
    queryButton(card, ".mv-link-toggle").click();
    await card.updateComplete;
    const splitSliders = querySliders(card);
    expect(splitSliders).toHaveLength(2);
    expect(splitSliders[0].disabled).toBe(true);
    const blockedSupply = dispatchSlider(splitSliders[0], "airflow-commit", 70);
    expect(blockedSupply.defaultPrevented).toBe(true);
    expect(callService).not.toHaveBeenCalled();

    // Non-finite preview on enabled split extract slider is ignored cleanly.
    dispatchSlider(splitSliders[1], "airflow-preview", Number.NaN);
    await card.updateComplete;
    expect(shadowOf(card).querySelectorAll(".mv-split-slider-val")[1]?.textContent?.trim()).toBe(
      "—",
    );

    // Split mode with supply=null disables extract slider, blocks commit, and cancels supply preview cleanly.
    sub.push(
      makeRoomPayload({
        airflow_linked: false,
        supply_level: null,
        extract_level: 45,
        supply_measured: null,
        extract_measured: 45,
        entities: { supply_level: "fan.living_supply", extract_level: "fan.living_extract" },
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-split-readout .mv-sr-only").textContent).toContain(
      "Supply Unknown",
    );
    const partialSliders = querySliders(card);
    expect(partialSliders).toHaveLength(2);
    expect(partialSliders[1].disabled).toBe(true);
    const blockedExtract = dispatchSlider(partialSliders[1], "airflow-commit", 50);
    expect(blockedExtract.defaultPrevented).toBe(true);
    dispatchSlider(partialSliders[0], "airflow-preview", 60);
    await card.updateComplete;
    expect(shadowOf(card).querySelectorAll(".mv-split-slider-val")[0]?.textContent?.trim()).toBe(
      "60",
    );
    dispatchSliderCancel(partialSliders[0]);
    dispatchSliderCancel(partialSliders[1]);
    await card.updateComplete;
    expect(shadowOf(card).querySelectorAll(".mv-split-slider-val")[0]?.textContent?.trim()).toBe(
      "—",
    );

    // Coupled two-slider layout keeps real per-direction values (0 / 50) visible when extract-only,
    // while committing from either slider balances both directions.
    sub.push(
      makeRoomPayload({
        airflow_linked: true,
        supply_level: 0,
        extract_level: 50,
        supply_measured: 0,
        extract_measured: 50,
      }),
    );
    await card.updateComplete;
    const coupledSliders = querySliders(card);
    expect(coupledSliders).toHaveLength(2);
    expect(coupledSliders[0].value).toBe(0);
    expect(coupledSliders[1].value).toBe(50);
    const coupledSlider = coupledSliders[0];

    // Non-finite coupled preview/commit events are ignored/prevented without calling service.
    dispatchSlider(coupledSlider, "airflow-preview", Number.NaN);
    const nanCommit = dispatchSlider(coupledSlider, "airflow-commit", Number.NaN);
    expect(nanCommit.defaultPrevented).toBe(true);
    expect(callService).not.toHaveBeenCalled();

    // While _busy is true, slider is disabled and any commit is prevented.
    pendingGate = createDeferred<void>();
    queryButtonByText(card, ".mv-seg-btn", "High").click();
    await card.updateComplete;
    expect(coupledSlider.disabled).toBe(true);
    dispatchSlider(coupledSlider, "airflow-preview", 80);
    const busyCommit = dispatchSlider(coupledSlider, "airflow-commit", 80);
    expect(busyCommit.defaultPrevented).toBe(true);
    pendingGate.resolve();
    pendingGate = null;
    await settle(card);
    expect(coupledSlider.disabled).toBe(false);
  });

  it("falls back to fan.set_percentage when device_id is absent across coupled, extract-only, and split modes", async () => {
    const { card, push, callService } = await mountSubscribedRoomCard(
      {
        device_id: null,
        airflow_linked: false,
        language: "de",
        heat_recovery_efficiency: null,
        heat_recovery_status: "fans_stopped",
        supports_voc: true,
        voc_supply_air: 280,
        operation_mode: "co2_control",
        level_source: "measured",
        entities: {
          supply_level: "fan.living_supply",
          extract_level: "fan.living_extract",
        },
      },
      {
        unit: "slave_3",
        entity: "fan.living_supply",
        layout: "full",
        show_header: false,
        language: "de",
      },
      {
        states: {
          "fan.living_supply": { state: "on", last_updated: "2026-12-22T20:00:00Z" },
        },
      },
    );
    expect(shadowOf(card).textContent).toContain("Geräteautomatik");
    expect(shadowOf(card).querySelector(".mv-card-header")).toBeNull();

    dispatchSlider(querySlider(card), "airflow-commit", 50);
    await settle(card);
    expect(callService).toHaveBeenCalledWith("fan", "set_percentage", {
      entity_id: "fan.living_supply",
      percentage: 50,
    });
    expect(callService).toHaveBeenCalledWith("fan", "set_percentage", {
      entity_id: "fan.living_extract",
      percentage: 50,
    });

    // Extract-only linked fallback still sends fan.set_percentage to extract_level instead of silently skipping.
    callService.mockClear();
    push(
      makeRoomPayload({
        device_id: null,
        airflow_linked: true,
        supply_level: 40,
        extract_level: 40,
        entities: { extract_level: "fan.living_extract" },
      }),
    );
    await card.updateComplete;
    dispatchSlider(querySlider(card), "airflow-commit", 55);
    await settle(card);
    expect(callService).toHaveBeenCalledWith("fan", "set_percentage", {
      entity_id: "fan.living_extract",
      percentage: 55,
    });

    // Split fallback with airflow_linked=true turns off link_airflow and updates both fans.
    push(
      makeRoomPayload({
        device_id: null,
        airflow_linked: true,
        supply_level: 55,
        extract_level: 55,
        entities: {
          supply_level: "fan.living_supply",
          extract_level: "fan.living_extract",
          link_airflow: "switch.living_link",
        },
      }),
    );
    await card.updateComplete;
    push(
      makeRoomPayload({
        device_id: null,
        airflow_linked: true,
        supply_level: 40,
        extract_level: 40,
        entities: {
          supply_level: "fan.living_supply",
          extract_level: "fan.living_extract",
          link_airflow: "switch.living_link",
        },
      }),
    );
    await card.updateComplete;
    queryButton(card, ".mv-link-toggle").click();
    await settle(card);
    callService.mockClear();
    dispatchSlider(querySliders(card)[0], "airflow-commit", 65);
    await settle(card);
    expect(callService).toHaveBeenCalledWith("switch", "turn_off", {
      entity_id: "switch.living_link",
    });
    expect(callService).toHaveBeenCalledWith("fan", "set_percentage", {
      entity_id: "fan.living_supply",
      percentage: 65,
    });
    expect(callService).toHaveBeenCalledWith("fan", "set_percentage", {
      entity_id: "fan.living_extract",
      percentage: 40,
    });

    // Service error displays toast cleanly.
    callService.mockRejectedValueOnce(new Error("Modbus busy"));
    push(
      makeRoomPayload({
        device_id: null,
        airflow_linked: true,
        entities: { supply_level: "fan.living_supply" },
      }),
    );
    await card.updateComplete;
    dispatchSlider(querySlider(card), "airflow-commit", 30);
    await settle(card);
    expect(document.getElementById("mv-fallback-toast")?.textContent).toContain("Modbus busy");

    // Fan fallback without any target entity disables airflow controls cleanly.
    push(makeRoomPayload({ device_id: null, entities: {} }));
    await card.updateComplete;
    expect(querySlider(card).disabled).toBe(true);
  });
});

describe("<meltem-room-card> modes, power, KPIs & drill-down", () => {
  it("supports quick modes, intensive override, multi/single sensor toggles, and no-op preset guards", async () => {
    const { card, push, callService } = await mountSubscribedRoomCard();

    // Quick mode buttons exclude redundant Off; selecting High calls select.select_option.
    const presetButtons = Array.from(
      shadowOf(card).querySelectorAll<HTMLButtonElement>(".mv-preset-segmented .mv-seg-btn"),
    );
    expect(presetButtons.map((b) => b.textContent?.trim())).toEqual(["Low", "Medium", "High"]);
    queryButtonByText(card, ".mv-preset-segmented .mv-seg-btn", "High").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("select", "select_option", {
      entity_id: "select.living_preset",
      option: "high",
    });
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("Quick mode sent");

    // Clicking already-active manual preset is a no-op (zero extra Modbus writes).
    const beforeNoOpCalls = callService.mock.calls.length;
    queryButtonByText(card, ".mv-preset-segmented .mv-seg-btn", "Medium").click();
    await settle(card);
    expect(callService.mock.calls.length).toBe(beforeNoOpCalls);

    // Intensive ON, active suppression of preset highlight, and Intensive OFF.
    queryButton(card, ".mv-intensive-btn").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("switch", "turn_on", {
      entity_id: "switch.living_intensive",
    });
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe(
      "Intensive ventilation sent",
    );

    push(
      makeRoomPayload({
        intensive_active: true,
        preset_mode: "medium",
        operation_mode: "co2_control",
      }),
    );
    await card.updateComplete;
    expect(
      shadowOf(card).querySelectorAll(".mv-preset-segmented .mv-seg-btn.is-active"),
    ).toHaveLength(0);

    queryButton(card, ".mv-intensive-btn").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("switch", "turn_off", {
      entity_id: "switch.living_intensive",
    });
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("Intensive stop sent");

    // Multi-option sensor control ON & OFF (toggles back to inactive).
    push(makeRoomPayload({ operation_mode: "manual", intensive_active: false }));
    await card.updateComplete;
    queryButtonByText(card, ".mv-sensor-segmented .mv-seg-btn", "CO₂").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("select", "select_option", {
      entity_id: "select.living_mode",
      option: "co2_control",
    });
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("Sensor control sent");

    push(makeRoomPayload({ operation_mode: "co2_control", level_source: "measured" }));
    await card.updateComplete;
    queryButtonByText(card, ".mv-sensor-segmented .mv-seg-btn", "CO₂").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("select", "select_option", {
      entity_id: "select.living_mode",
      option: "inactive",
    });
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("Manual mode sent");

    // Single-option sensor toggle & manual override preview pill in status strip.
    push(
      makeRoomPayload({
        sensor_control_options: ["humidity_control"],
        operation_mode: "humidity_control",
        level_source: "measured",
      }),
    );
    await card.updateComplete;
    dispatchSlider(querySlider(card), "airflow-preview", 50);
    await card.updateComplete;
    expect(queryRequired(card, ".mv-status-strip").textContent).toContain("→ Manual");

    queryButton(card, ".mv-sensor-toggle").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith("select", "select_option", {
      entity_id: "select.living_mode",
      option: "inactive",
    });
  });

  it("handles power off/restore, sensor-0 and intensive-null power off, and localStorage airflow persistence", async () => {
    const { card, push, callService } = await mountSubscribedRoomCard();

    const powerBtn = queryButton(card, ".mv-power-btn");
    expect(powerBtn.getAttribute("aria-pressed")).toBeNull();
    powerBtn.click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 0, extract_airflow: 0 },
      { device_id: "dev_living" },
    );

    push(makeRoomPayload({ supply_level: 0, extract_level: 0, airflow_linked: false }));
    await card.updateComplete;
    const restoreBtn = queryButton(card, ".mv-power-btn");
    expect(restoreBtn.getAttribute("aria-label")).toContain("40 m³/h");
    restoreBtn.click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 40, extract_airflow: 40 },
      { device_id: "dev_living" },
    );

    // Sensor-controlled idling at 0 m³/h keeps Power on and turns unit off (0,0) when clicked.
    callService.mockClear();
    push(
      makeRoomPayload({
        operation_mode: "co2_control",
        supply_level: 0,
        extract_level: 0,
        supply_measured: 0,
        extract_measured: 0,
      }),
    );
    await card.updateComplete;
    expect(queryButton(card, ".mv-power-btn").classList.contains("is-on")).toBe(true);
    queryButton(card, ".mv-power-btn").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 0, extract_airflow: 0 },
      { device_id: "dev_living" },
    );

    // Intensive airflow must NOT overwrite remembered airflow, and powering off during intensive
    // even with null targets still turns the room off (0,0).
    callService.mockClear();
    push(
      makeRoomPayload({
        unit_key: "slave_persist",
        supply_level: 25,
        extract_level: 25,
        supply_measured: 25,
        extract_measured: 25,
        operation_mode: "manual",
      }),
    );
    await card.updateComplete;
    push(
      makeRoomPayload({
        unit_key: "slave_persist",
        intensive_active: true,
        supply_level: 100,
        extract_level: 100,
        supply_measured: 100,
        extract_measured: 100,
      }),
    );
    await card.updateComplete;
    push(
      makeRoomPayload({
        unit_key: "slave_persist",
        intensive_active: true,
        supply_level: null,
        extract_level: null,
        supply_measured: null,
        extract_measured: null,
      }),
    );
    await card.updateComplete;
    queryButton(card, ".mv-power-btn").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 0, extract_airflow: 0 },
      { device_id: "dev_living" },
    );

    // Persisted _lastNonZero (25, not 100 from intensive) survives remounting a fresh card.
    const remount = await mountSubscribedRoomCard(
      {
        unit_key: "slave_persist",
        supply_level: 0,
        extract_level: 0,
        supply_measured: 0,
        extract_measured: 0,
        operation_mode: "off",
      },
      { unit: "slave_persist", layout: "full" },
    );
    queryButton(remount.card, ".mv-power-btn").click();
    await settle(remount.card);
    expect(remount.callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 25, extract_airflow: 25 },
      { device_id: "dev_living" },
    );
  });

  it("supports KPI modes, inline vs standalone footer, metric tones, and non-finite KPI hardening", async () => {
    const { card, push } = await mountSubscribedRoomCard(
      {
        days_until_filter_change: 22,
        dehumidification_possible: true,
      },
      { unit: "slave_3", layout: "compact" },
    );

    // Compact layout omits footer and keeps filter warning & drying tooltip inside metrics grid.
    expect(shadowOf(card).querySelector(".mv-card-footer")).toBeNull();
    const compactKpiText = queryRequired(card, ".mv-metrics-grid").textContent ?? "";
    expect(compactKpiText).toContain("Filter: 22 d");
    expect(shadowOf(card).querySelector(".mv-metrics-grid mv-tooltip")).not.toBeNull();
    expect(shadowOf(card).querySelector(".mv-metrics-grid .mv-metric-item.is-warn")).not.toBeNull();

    // kpi_mode="overview" in compact mode keeps Room temp, Humidity, CO₂/VOC, and Filter warnings,
    // while omitting HRV-detail KPIs (Supply temp, HRV %, Drying possible).
    card.setConfig({ unit: "slave_3", layout: "compact", kpi_mode: "overview" });
    push(
      makeRoomPayload({
        extract_air_temperature: 21.5,
        supply_air_temperature: 19.4,
        humidity_extract_air: 52,
        supports_co2: true,
        co2_extract_air: 685,
        heat_recovery_efficiency: 86,
        dehumidification_possible: true,
        days_until_filter_change: 22,
      }),
    );
    await card.updateComplete;
    const overviewText = queryRequired(card, ".mv-metrics-grid").textContent ?? "";
    expect(overviewText).toContain("21.5");
    expect(overviewText).toContain("52%");
    expect(overviewText).toContain("685\u00a0ppm");
    expect(overviewText).toContain("Filter: 22 d");
    expect(overviewText).not.toContain("19.4");
    expect(overviewText).not.toContain("86%");
    expect(overviewText).not.toContain("Drying possible");

    // kpi_mode="air_quality" in full mode keeps CO₂/VOC and combines Filter inline (no duplicate footer divider).
    card.setConfig({ unit: "slave_3", layout: "full", kpi_mode: "air_quality" });
    push(
      makeRoomPayload({
        supports_co2: true,
        co2_extract_air: 685,
        supports_voc: true,
        voc_supply_air: 310,
      }),
    );
    await card.updateComplete;
    const kpiRow = queryRequired(card, ".mv-kpi-row");
    expect(kpiRow.classList.contains("is-inline-footer")).toBe(true);
    expect(kpiRow.textContent).toContain("685\u00a0ppm");
    expect(kpiRow.textContent).toContain("310\u00a0ppm");
    expect(kpiRow.textContent).toContain("Filter: 95 d");
    expect(kpiRow.textContent).not.toContain("21.5");
    expect(shadowOf(card).querySelector(".mv-card-footer")).toBeNull();

    // Legacy show_kpis=false maps to kpi_mode="none" (only standalone Filter footer remains).
    card.setConfig({ unit: "slave_3", layout: "full", show_kpis: false });
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-kpi-row")).toBeNull();
    expect(queryRequired(card, ".mv-card-footer").textContent).toContain("Filter: 95 d");

    // Outdoor-only standalone footer renders cleanly when filter metadata is null, and
    // filter_change_due=true with a unit_filter alert omits the duplicate compact bottom chip.
    push(
      makeRoomPayload({
        filter_change_due: true,
        days_until_filter_change: 0,
        alerts: [
          {
            code: "unit_filter",
            severity: "warning",
            unit_key: "slave_2",
            title: "Filter change due",
            detail: "Replace the ventilation unit filters.",
            entity_id: "binary_sensor.living_filter",
            navigation_path: null,
          },
        ],
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-alert-row")?.textContent).toContain(
      "Filter change due",
    );
    expect(shadowOf(card).querySelector(".mv-metrics-grid")?.textContent ?? "").not.toContain(
      "Filter change due",
    );

    // filter_change_due=true with days=null and no unit_filter alert still displays "Filter change due".
    card.setConfig({ unit: "slave_3", layout: "full", kpi_mode: "all" });
    push(
      makeRoomPayload({
        days_until_filter_change: null,
        filter_change_due: null,
        outdoor_air_temperature: 6.2,
        heat_recovery_efficiency: 70,
      }),
    );
    await card.updateComplete;
    const outdoorOnlyFooter = queryRequired(card, ".mv-card-footer");
    expect(outdoorOnlyFooter.textContent).toContain("6.2");
    expect(outdoorOnlyFooter.textContent).not.toContain("Filter");
    // HRV < 75% stays neutral (not .is-ok).
    const hrvMetric = Array.from(shadowOf(card).querySelectorAll(".mv-metric-item")).find((el) =>
      el.textContent?.includes("70%"),
    );
    expect(hrvMetric?.classList.contains("is-ok")).toBe(false);

    push(
      makeRoomPayload({
        days_until_filter_change: null,
        filter_change_due: true,
        outdoor_air_temperature: null,
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-callouts-row .is-error").textContent).toContain(
      "Filter change due",
    );

    // Non-finite KPI values never emit NaN/Infinity; HRV missing tooltip renders cleanly.
    push(
      makeRoomPayload({
        extract_air_temperature: Number.NaN,
        supply_air_temperature: Number.POSITIVE_INFINITY,
        outdoor_air_temperature: Number.POSITIVE_INFINITY,
        humidity_extract_air: Number.NaN,
        supports_co2: true,
        co2_extract_air: Number.NaN,
        supports_voc: true,
        voc_supply_air: Number.NaN,
        voc_extract_air: 310.4,
        heat_recovery_efficiency: Number.NaN,
        heat_recovery_status: "missing_readings",
        days_until_filter_change: Number.NaN,
        filter_change_due: false,
        entities: {
          ...makeRoomPayload().entities,
          voc_extract_air: "sensor.living_voc_ex",
          days_until_filter_change: "   ",
        },
      }),
    );
    await card.updateComplete;
    const text = shadowOf(card).textContent ?? "";
    expect(text).not.toContain("NaN");
    expect(text).not.toContain("Infinity");
    expect(text).toContain("310\u00a0ppm");
    expect(shadowOf(card).querySelector(".mv-callouts-row mv-tooltip")).not.toBeNull();

    // Rounded metric-tone alignment (799.6 -> 800 ppm warn, 74.6 -> 75% ok, 0.4 d -> Filter change due error).
    push(
      makeRoomPayload({
        supports_co2: true,
        co2_extract_air: 799.6,
        heat_recovery_efficiency: 74.6,
        days_until_filter_change: 0.4,
        filter_change_due: false,
        outdoor_air_temperature: null,
        entities: {
          ...makeRoomPayload().entities,
          days_until_filter_change: "   ",
          filter_change_due: "binary_sensor.living_filter",
        },
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-metric-item.is-warn").textContent).toContain("800\u00a0ppm");
    const okHrv = Array.from(shadowOf(card).querySelectorAll(".mv-metric-item.is-ok")).find((el) =>
      el.textContent?.includes("75%"),
    );
    expect(okHrv).toBeDefined();
    expect(queryRequired(card, ".mv-callouts-row .is-error").textContent).toContain(
      "Filter change due",
    );
  });

  it("dispatches hass-more-info for KPIs, VOC extract fallback, balance chip, and alerts, and navigates on header clicks", async () => {
    const { card, push } = await mountSubscribedRoomCard(
      {
        alerts: [
          makeAlertItem({
            code: "unit_frost",
            severity: "warning",
            title: "Living Room: Frost protection active",
            detail: "One-sided paused",
            unit_key: "slave_2",
            entity_id: "binary_sensor.living_frost",
            navigation_path: "room-slave-2",
          }),
        ],
      },
      { unit: "slave_2", layout: "full", navigation_path: "room-slave-2" },
    );

    // Single-room alert strips redundant "Living Room: " prefix and renders as a clickable button.
    expect(queryRequired(card, ".mv-alert-row-title").textContent?.trim()).toBe(
      "Frost protection active",
    );
    expect(shadowOf(card).querySelector("button.mv-alert-row")).not.toBeNull();
    expect(queryButton(card, ".mv-nav-btn").getAttribute("aria-label")).toBe(
      "Open room view: Living Room",
    );

    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    const nav = captureEvents(window, "location-changed");

    queryButton(card, ".mv-kpi-chip").click();
    queryButton(card, "button.mv-alert-row").click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "sensor.living_room_temp",
      "binary_sensor.living_frost",
    ]);

    queryButton(card, ".mv-room-title-btn").click();
    queryButton(card, ".mv-nav-btn").click();
    expect(nav.events).toHaveLength(2);
    expect(window.location.pathname).toContain("room-slave-2");

    // VOC KPI drill-down opens voc_extract_air when voc_supply_air is null; compact balance chip opens airflow_balance.
    moreInfo.clear();
    card.setConfig({ unit: "slave_2", layout: "compact", navigation_path: "room-slave-2" });
    push(
      makeRoomPayload({
        airflow_linked: false,
        supply_level: 30,
        extract_level: 35,
        supports_voc: true,
        voc_supply_air: null,
        voc_extract_air: 340,
        entities: {
          ...makeRoomPayload().entities,
          airflow_balance: "sensor.living_balance",
          voc_supply_air: "sensor.living_voc_supply",
          voc_extract_air: "sensor.living_voc_extract",
        },
      }),
    );
    await card.updateComplete;

    queryButton(card, ".mv-balance-chip").click();
    const vocBtn = Array.from(
      shadowOf(card).querySelectorAll<HTMLButtonElement>("button.mv-metric-item"),
    ).find((b) => b.textContent?.includes("340\u00a0ppm"));
    expect(vocBtn).toBeDefined();
    vocBtn?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "sensor.living_balance",
      "sensor.living_voc_extract",
    ]);
  });

  it("gates offline active styles, omits empty toolbars/profiles, and renders partial toolbars and pending/actual hero states", async () => {
    const { card, push } = await mountSubscribedRoomCard({
      available: false,
      name: "   ",
      profile_label: "   ",
      operation_mode: "co2_control",
      preset_mode: "medium",
      intensive_active: true,
      level_source: "pending",
      airflow_linked: false,
      supply_level: 60,
      extract_level: 30,
      supply_measured: 60,
      extract_measured: 30,
      alerts: [
        makeAlertItem({
          code: "blank",
          severity: "info",
          title: "   ",
          detail: "   ",
          unit_key: "slave_2",
          entity_id: "   ",
        }),
      ],
    });

    // Offline unit suppresses running/active visual states, blank profile chip, blank alerts, and stale slider readouts.
    expect(shadowOf(card).querySelector(".mv-room-profile")).toBeNull();
    expect(queryRequired(card, ".mv-alert-stack").classList.contains("is-empty")).toBe(true);
    const powerBtn = queryButton(card, ".mv-power-btn");
    expect(powerBtn.classList.contains("is-on")).toBe(false);
    expect(powerBtn.disabled).toBe(true);
    expect(shadowOf(card).querySelector(".mv-preset-segmented .is-active")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-intensive-btn.is-active")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-sensor-segmented .is-active")).toBeNull();
    expect(
      Array.from(shadowOf(card).querySelectorAll(".mv-split-slider-val")).map((el) =>
        el.textContent?.trim(),
      ),
    ).toEqual(["—", "—"]);
    const offlineSliders = querySliders(card);
    expect(offlineSliders.every((s) => s.measured === null && s.disabled)).toBe(true);
    expect(offlineSliders[0].label).toBe("Supply");

    // Unavailable plain unit omits empty KPI/footer/toolbar and renders muted hero + non-clickable alerts.
    push(
      makeRoomPayload({
        available: false,
        preset_options: [],
        sensor_control_options: [],
        supports_intensive: false,
        supports_humidity: false,
        supports_co2: false,
        supports_voc: false,
        extract_air_temperature: null,
        supply_air_temperature: null,
        outdoor_air_temperature: null,
        heat_recovery_efficiency: null,
        heat_recovery_status: null,
        days_until_filter_change: null,
        filter_change_due: null,
        write_status: "pending",
        alerts: [
          makeAlertItem({
            code: "err",
            severity: "error",
            title: "Offline",
            detail: "No response",
          }),
          makeAlertItem({ code: "info", severity: "info", title: "Notice", detail: "Details" }),
        ],
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-room-toolbar")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-kpi-row")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-card-footer")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-hero-value.is-muted")).not.toBeNull();

    // Partial toolbar combinations: presets-only, intensive-only, and sensor-only.
    push(
      makeRoomPayload({
        preset_options: ["low", "medium", "high"],
        supports_intensive: false,
        sensor_control_options: [],
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-preset-segmented")).not.toBeNull();
    expect(shadowOf(card).querySelector(".mv-intensive-btn")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-sensor-row")).toBeNull();

    push(
      makeRoomPayload({
        preset_options: [],
        supports_intensive: true,
        sensor_control_options: [],
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-preset-segmented")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-intensive-btn")).not.toBeNull();
    expect(shadowOf(card).querySelector(".mv-sensor-row")).toBeNull();

    push(
      makeRoomPayload({
        preset_options: [],
        supports_intensive: false,
        sensor_control_options: ["humidity_control"],
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-controls-row")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-sensor-toggle")).not.toBeNull();

    // pending_balanced renders pulsing arrow transition; measured divergence renders inline Actual text;
    // persistent write badge without detail omits tooltip.
    push(
      makeRoomPayload({
        level_source: "pending",
        supply_level: 60,
        extract_level: 60,
        supply_measured: 40,
        extract_measured: 40,
        write_status: "unverifiable",
        write_status_detail: null,
      }),
    );
    await card.updateComplete;
    const pendingHero = queryRequired(card, ".mv-hero-value");
    expect(pendingHero.textContent?.trim()).toBe("40 → 60");
    expect(pendingHero.classList.contains("mv-pending-pulse")).toBe(true);
    expect(queryRequired(card, ".mv-status-strip").textContent).toContain("Not verifiable");
    expect(shadowOf(card).querySelector(".mv-status-strip mv-tooltip")).toBeNull();

    push(
      makeRoomPayload({
        level_source: "target",
        supply_level: 50,
        extract_level: 50,
        supply_measured: 28,
        extract_measured: 50,
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-hero-actual")).toBeNull();
    const measuredEls = Array.from(shadowOf(card).querySelectorAll(".mv-slider-measured-val"));
    expect(measuredEls).toHaveLength(1);
    expect(measuredEls[0]?.textContent?.trim()).toBe("Measured 28");
    const note = queryRequired(card, ".mv-measured-note");
    expect(note.textContent).toContain("Measured airflow differs from target");
    expect(note.querySelector("mv-tooltip")).not.toBeNull();
  });
});

describe("<meltem-room-card> write lifecycle, timers & races", () => {
  it("flashes inline Confirmed status for 4s, ignores stale link_airflow confirmation, and clears on pending or async failure", async () => {
    vi.useFakeTimers();
    let mode: "normal" | "mismatch" = "normal";
    let pushSub!: (p: RoomOverviewPayload) => void;
    const callService = mockCallService(async () => {
      if (mode === "mismatch") {
        pushSub(
          makeRoomPayload({
            write_status: "mismatch",
            write_status_detail: "Expected 60, unit reported 40.",
            write_status_at: "2026-12-22T20:02:00Z",
          }),
        );
      }
    });

    const { hass, push } = makeSubHass(
      makeRoomPayload({
        write_status: "confirmed",
        write_status_at: "2026-12-22T19:59:00Z",
      }),
      { callService },
    );
    pushSub = push;
    const card = mountCard<MeltemRoomCard>(CARD_TAG, { unit: "slave_2", language: "en" }, hass);
    await flushFakeTimers(card);

    // Toggling in-memory link_airflow must NOT flash stale "Confirmed" badge.
    queryButton(card, ".mv-link-toggle").click();
    await flushFakeTimers(card);
    push(
      makeRoomPayload({
        airflow_linked: false,
        write_status: "confirmed",
        write_status_at: "2026-12-22T19:59:00Z",
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-hero-write-chip")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-status-strip")).toBeNull();

    // Fresh write confirmation flashes "Confirmed" inline in hero (0 px CLS) and auto-clears after 4s.
    const slider = querySlider(card);
    dispatchSlider(slider, "airflow-commit", 60);
    await flushFakeTimers(card);
    push(
      makeRoomPayload({
        supply_level: 60,
        extract_level: 60,
        write_status: "confirmed",
        write_status_at: "2026-12-22T20:01:00Z",
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-sr-only").textContent).toContain("Confirmed");
    expect(queryRequired(card, ".mv-hero-write-chip").textContent).toContain("Confirmed");
    expect(shadowOf(card).querySelector(".mv-status-strip")).toBeNull();
    await flushFakeTimers(card, 4_100);
    expect(shadowOf(card).querySelector(".mv-hero-write-chip")).toBeNull();

    // Previous Confirmed flash clears immediately when write_status moves to pending.
    dispatchSlider(slider, "airflow-commit", 55);
    await flushFakeTimers(card);
    push(
      makeRoomPayload({
        supply_level: 55,
        extract_level: 55,
        write_status: "confirmed",
        write_status_at: "2026-12-22T20:01:30Z",
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-hero-write-chip").textContent).toContain("Confirmed");
    push(
      makeRoomPayload({
        supply_level: 55,
        extract_level: 55,
        write_status: "pending",
        write_status_at: "2026-12-22T20:01:40Z",
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-hero-write-chip").textContent).toContain("Sending");

    // Immediate readback mismatch shows honest warning toast instead of success toast.
    mode = "mismatch";
    dispatchSlider(slider, "airflow-commit", 70);
    await flushFakeTimers(card);
    expect(document.getElementById("mv-fallback-toast")?.classList.contains("is-warning")).toBe(
      true,
    );
    expect(document.getElementById("mv-fallback-toast")?.textContent).toContain(
      "Expected 60, unit reported 40.",
    );

    // Async terminal write failure clears _awaitingConfirm so a later unrelated confirmed push does not flash.
    mode = "normal";
    dispatchSlider(slider, "airflow-commit", 50);
    await flushFakeTimers(card);
    push(
      makeRoomPayload({
        supply_level: 55,
        extract_level: 55,
        write_status: "failed",
        write_status_at: "2026-12-22T20:03:00Z",
      }),
    );
    await card.updateComplete;
    push(
      makeRoomPayload({
        supply_level: 55,
        extract_level: 55,
        write_status: "confirmed",
        write_status_at: "2026-12-22T20:04:00Z",
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-hero-write-chip")).toBeNull();
  });

  it("sets aria-busy, guards stale write timestamps, and hands off committed targets cleanly", async () => {
    vi.useFakeTimers();
    let svcGate: ReturnType<typeof createDeferred<void>> | null = null;
    let pushDuringCall: (() => void) | null = null;
    const callService = mockCallService(() => {
      if (pushDuringCall) {
        const fn = pushDuringCall;
        pushDuringCall = null;
        fn();
      }
      return svcGate?.promise ?? Promise.resolve();
    });

    const { hass, push } = makeSubHass(
      makeRoomPayload({
        supply_level: 0,
        extract_level: 0,
        supply_measured: 0,
        extract_measured: 0,
        operation_mode: "off",
        write_status: "mismatch",
        write_status_detail: "Old mismatch",
        write_status_at: "2026-12-22T19:50:00Z",
      }),
      { callService },
    );
    const card = mountCard<MeltemRoomCard>(CARD_TAG, { unit: "slave_2" }, hass);
    await flushFakeTimers(card);

    // In-flight action sets aria-busy="true" on toolbar & power button; stale T1 mismatch push does not falsely warn.
    svcGate = createDeferred<void>();
    pushDuringCall = () => {
      push(
        makeRoomPayload({
          supply_level: 0,
          extract_level: 0,
          supply_measured: 0,
          extract_measured: 0,
          operation_mode: "off",
          extract_air_temperature: 21.8,
          write_status: "mismatch",
          write_status_detail: "Old mismatch",
          write_status_at: "2026-12-22T19:50:00Z",
        }),
      );
    };
    const powerBtn = queryButton(card, ".mv-power-btn");
    powerBtn.click();
    await card.updateComplete;
    expect(powerBtn.getAttribute("aria-busy")).toBe("true");
    expect(queryRequired(card, ".mv-room-toolbar").getAttribute("aria-busy")).toBe("true");

    svcGate.resolve();
    svcGate = null;
    await flushFakeTimers(card);
    expect(powerBtn.hasAttribute("aria-busy")).toBe(false);
    expect(document.getElementById("mv-fallback-toast")?.classList.contains("is-info")).toBe(true);
    expect(powerBtn.classList.contains("is-on")).toBe(true);

    // Unrelated telemetry push with pre-commit 0/0 preserves committed hold (40).
    push(
      makeRoomPayload({
        supply_level: 0,
        extract_level: 0,
        supply_measured: 0,
        extract_measured: 0,
        operation_mode: "off",
        extract_air_temperature: 21.9,
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("40");

    // Another client moving target to 70/70 immediately clears committed hold instead of masking server state.
    push(
      makeRoomPayload({
        supply_level: 70,
        extract_level: 70,
        supply_measured: 70,
        extract_measured: 70,
        operation_mode: "manual",
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("70");

    // Fresh failed write with blank detail shows error toast with localized fallback label.
    pushDuringCall = () => {
      push(
        makeRoomPayload({
          supply_level: 70,
          extract_level: 70,
          write_status: "failed",
          write_status_detail: "   ",
          write_status_at: "2026-12-22T20:05:00Z",
        }),
      );
    };
    const slider = querySlider(card);
    dispatchSlider(slider, "airflow-commit", 55);
    await flushFakeTimers(card);
    expect(document.getElementById("mv-fallback-toast")?.classList.contains("is-error")).toBe(true);
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("Command failed");

    // Fresh superseded write clears committed hold immediately instead of masking server target.
    dispatchSlider(slider, "airflow-commit", 45);
    await flushFakeTimers(card);
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("45");
    push(
      makeRoomPayload({
        supply_level: 70,
        extract_level: 70,
        write_status: "superseded",
        write_status_at: "2026-12-22T20:06:00Z",
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("70");

    // Committed hold auto-clears after 3s timeout when no WS update arrives.
    dispatchSlider(slider, "airflow-commit", 50);
    await flushFakeTimers(card);
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("50");
    await flushFakeTimers(card, 3_100);
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("70");
  });

  it("resets transient state on silent unit switches, found=false, and mid-flight config changes", async () => {
    vi.useFakeTimers();
    let svcGate: ReturnType<typeof createDeferred<void>> | null = null;
    const callService = mockCallService(() => svcGate?.promise ?? Promise.resolve());
    const { hass, push } = makeSubHass(makeRoomPayload({ airflow_linked: true }), { callService });
    const card = mountCard<MeltemRoomCard>(CARD_TAG, { unit: "slave_2" }, hass);
    await flushFakeTimers(card);

    // Silent unit switch in payload resets split override; found: false clears cleanly.
    queryButton(card, ".mv-link-toggle").click();
    await flushFakeTimers(card);
    expect(shadowOf(card).querySelector(".mv-slider-group.is-split")).not.toBeNull();
    push(makeRoomPayload({ unit_key: "slave_3", name: "Bedroom", airflow_linked: true }));
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-slider-group.is-linked")).not.toBeNull();
    expect(shadowOf(card).querySelector(".mv-slider-group.is-split")).toBeNull();
    push(makeRoomPayload({ found: false }));
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-empty-state")).not.toBeNull();

    // Switching config mid-flight prevents stale _sendAirflow completion from clobbering new unit preview.
    push(
      makeRoomPayload({
        unit_key: "slave_3",
        name: "Bedroom",
        supply_level: 40,
        extract_level: 40,
      }),
    );
    await card.updateComplete;
    svcGate = createDeferred<void>();
    dispatchSlider(querySlider(card), "airflow-commit", 80);
    await card.updateComplete;
    card.setConfig({ unit: "slave_4" });
    await flushFakeTimers(card);
    push(
      makeRoomPayload({
        unit_key: "slave_4",
        name: "Office",
        supply_level: 30,
        extract_level: 30,
      }),
    );
    await card.updateComplete;
    dispatchSlider(querySlider(card), "airflow-preview", 65);
    await card.updateComplete;
    svcGate.resolve();
    svcGate = null;
    await flushFakeTimers(card);
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("65");
  });

  it("cancels active confirmed-flash and committed-hold timers on disconnect", async () => {
    vi.useFakeTimers();
    const { hass, push } = makeSubHass(
      makeRoomPayload({ supply_level: 40, extract_level: 40, write_status: null }),
    );
    const card = mountCard<MeltemRoomCard>(CARD_TAG, { unit: "slave_2", layout: "full" }, hass);
    await flushFakeTimers(card);

    // Arm committed-hold timer (3s) and verify disconnect cancels it cleanly.
    dispatchSlider(querySlider(card), "airflow-commit", 60);
    await flushFakeTimers(card);
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("60");
    dismissFallbackToast();
    expect(vi.getTimerCount()).toBe(1);
    card.remove();
    expect(vi.getTimerCount()).toBe(0);

    // Re-attaching reflects server state (40) without stale committed hold; arm confirmed-flash
    // timer (4s) and verify disconnect cancels it and clears the inline badge too.
    document.body.appendChild(card);
    await flushFakeTimers(card);
    expect(queryRequired(card, ".mv-hero-value").textContent?.trim()).toBe("40");

    dispatchSlider(querySlider(card), "airflow-commit", 60);
    await flushFakeTimers(card);
    push(
      makeRoomPayload({
        supply_level: 60,
        extract_level: 60,
        write_status: "confirmed",
        write_status_at: "2026-12-22T20:01:00Z",
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-hero-write-chip").textContent).toContain("Confirmed");
    dismissFallbackToast();
    expect(vi.getTimerCount()).toBe(1);
    card.remove();
    expect(vi.getTimerCount()).toBe(0);

    document.body.appendChild(card);
    await flushFakeTimers(card);
    expect(shadowOf(card).querySelector(".mv-hero-write-chip")).toBeNull();
  });

  it("refreshes after link toggles and actions in fallback callWS mode", async () => {
    const callWS = mockCallWS(() => makeRoomPayload());
    const callService = mockCallService(async () => {});
    const card = mountCard<MeltemRoomCard>(
      CARD_TAG,
      { unit: "slave_2", language: "en" },
      makeMockHass({ callWS, callService }),
    );
    await settle(card);

    const wsBefore = callWS.mock.calls.length;
    queryButton(card, ".mv-link-toggle").click();
    await settle(card);
    expect(callWS.mock.calls.length).toBeGreaterThan(wsBefore);

    const wsAfterLink = callWS.mock.calls.length;
    queryButton(card, ".mv-intensive-btn").click();
    await settle(card);
    expect(callWS.mock.calls.length).toBeGreaterThan(wsAfterLink);
  });
});

describe("<meltem-room-card> tile layout & accessibility", () => {
  it("renders native-HA tile layout with cardSize 2, compact slider, max-3 KPIs, and alert/power/slider actions", async () => {
    const sub = makeSubHass(
      makeRoomPayload({
        extract_air_temperature: 21.8,
        humidity_extract_air: 54,
        co2_extract_air: 840,
        supports_voc: true,
        voc_supply_air: 260,
        days_until_filter_change: 20,
        alerts: [
          makeAlertItem({
            code: "unit_frost",
            severity: "warning",
            title: "Living Room: Frost protection active",
            detail: "One-sided paused",
            unit_key: "slave_2",
            entity_id: "binary_sensor.living_frost",
            navigation_path: "room-slave-2",
          }),
        ],
      }),
    );

    const card = mountCard<MeltemRoomCard>(CARD_TAG, {
      unit: "slave_2",
      layout: "tile",
      navigation_path: "room-slave-2",
    });
    expect(card.getCardSize()).toBe(2);
    expect(card.getGridOptions()).toEqual({ columns: 6, min_columns: 6, rows: "auto" });

    // Skeleton uses compact 2-bar placeholder before data loads.
    await card.updateComplete;
    expect(shadowOf(card).querySelectorAll(".mv-skel-box")).toHaveLength(2);

    card.hass = sub.hass;
    await settle(card);
    expect(shadowOf(card).querySelector(".mv-room-card.is-tile")).not.toBeNull();

    // No bulky toolbar, presets, intensive, sensor row, link toggle, alert stack, or footer.
    for (const selector of [
      ".mv-room-toolbar",
      ".mv-preset-segmented",
      ".mv-intensive-btn",
      ".mv-sensor-row",
      ".mv-link-toggle",
      ".mv-alert-stack",
      ".mv-card-footer",
    ]) {
      expect(shadowOf(card).querySelector(selector)).toBeNull();
    }

    // Row 1: Room name, airflow readout, mode pill, alert button with count 2, power button.
    expect(queryRequired(card, ".mv-tile-name").textContent).toBe("Living Room");
    expect(queryRequired(card, ".mv-tile-flow").textContent).toContain("40");
    expect(queryRequired(card, ".mv-tile-mode-chip").textContent).toContain("Manual");
    const alertBtn = queryButton(card, "button.mv-tile-alert");
    expect(queryRequired(card, ".mv-tile-alert-count").textContent).toBe("2");
    expect(alertBtn.getAttribute("aria-label")).toContain("2 alerts:");

    // Row 2: Compact slider with showTicks=false.
    const slider = querySlider(card, "mv-airflow-slider.mv-tile-slider");
    expect(slider.showTicks).toBe(false);
    expect(slider.value).toBe(40);

    // Row 3: Capped at max 3 KPIs (Room temp, Humidity, CO₂; VOC omitted by cap).
    const kpiItems = Array.from(
      shadowOf(card).querySelectorAll<HTMLButtonElement>(".mv-tile-kpis .mv-tile-kpi-item"),
    );
    expect(kpiItems).toHaveLength(3);
    expect(kpiItems[0].textContent?.trim()).toBe("21.8\u00a0°C");
    expect(kpiItems[0].getAttribute("aria-label")).toBe("Room: 21.8\u00a0°C");

    // Clicking KPI and alert dispatches hass-more-info; clicking tile main navigates to navigation_path.
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    const nav = captureEvents(window, "location-changed");
    kpiItems[0].click();
    alertBtn.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual([
      "sensor.living_room_temp",
      "binary_sensor.living_frost",
    ]);
    queryButton(card, ".mv-tile-main-btn").click();
    expect(nav.events).toHaveLength(1);

    // Slider preview updates readout without Modbus call; cancel clears; commit sends atomic set_airflow once.
    dispatchSlider(slider, "airflow-preview", 65);
    await card.updateComplete;
    expect(sub.callService).not.toHaveBeenCalled();
    expect(queryRequired(card, ".mv-tile-flow").textContent).toContain("65");
    dispatchSliderCancel(slider);
    await card.updateComplete;
    expect(queryRequired(card, ".mv-tile-flow").textContent).toContain("40");

    dispatchSlider(slider, "airflow-commit", 60);
    await settle(card);
    expect(sub.callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 60, extract_airflow: 60 },
      { device_id: "dev_living" },
    );

    // Power button turns room off cleanly and restores remembered airflow when turned back on.
    queryButton(card, ".mv-tile-power").click();
    await settle(card);
    expect(sub.callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 0, extract_airflow: 0 },
      { device_id: "dev_living" },
    );

    sub.push(makeRoomPayload({ supply_level: 0, extract_level: 0, operation_mode: "off" }));
    await card.updateComplete;
    queryButton(card, ".mv-tile-power").click();
    await settle(card);
    expect(sub.callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 40, extract_airflow: 40 },
      { device_id: "dev_living" },
    );
  });

  it("handles split flow, pending_balanced, write/offline badges, entity fallbacks, and YAML sanitization in tile layout", async () => {
    const { card, push, subscribeMessage } = await mountSubscribedRoomCard(
      {
        airflow_linked: false,
        supply_level: 55,
        extract_level: 30,
        supply_measured: 45,
        extract_measured: 30,
        level_source: "target",
        alerts: [],
      },
      { unit: "slave_2", layout: "tile", navigation_path: "room-slave-2" },
    );

    // Unbalanced split flow shows ↑/↓ readout & measured actual divergence.
    const splitFlow = queryRequired(card, ".mv-tile-flow.is-split");
    expect(splitFlow.textContent).toContain("55");
    expect(splitFlow.textContent).toContain("30");
    expect(queryRequired(card, ".mv-tile-actual").textContent).toContain("Measured 45/30");
    expect(shadowOf(card).querySelector(".mv-tile-alert")).toBeNull();

    // Tile coupled slider previews, cancels, and ignores non-finite commits cleanly.
    const tileSlider = querySlider(card, ".mv-tile-slider");
    dispatchSlider(tileSlider, "airflow-preview", 60);
    await card.updateComplete;
    expect(tileSlider.value).toBe(60);
    dispatchSliderCancel(tileSlider);
    await card.updateComplete;
    dispatchSlider(tileSlider, "airflow-preview", Number.NaN);
    const badTileCommit = dispatchSlider(tileSlider, "airflow-commit", Number.NaN);
    expect(badTileCommit.defaultPrevented).toBe(true);
    dispatchSlider(tileSlider, "airflow-commit", 50);
    await settle(card);

    // pending_balanced pulses transition readout; transient write status replaces mode chip cleanly.
    push(
      makeRoomPayload({
        level_source: "pending",
        supply_level: 60,
        extract_level: 60,
        supply_measured: 40,
        extract_measured: 40,
        write_status: "pending",
        alerts: [],
      }),
    );
    await card.updateComplete;
    const tilePending = queryRequired(card, ".mv-tile-flow");
    expect(tilePending.textContent).toContain("40 → 60");
    expect(tilePending.classList.contains("mv-pending-pulse")).toBe(true);
    expect(queryRequired(card, ".mv-tile-mode-chip.is-write").textContent).toContain("Sending");

    // Offline hides duplicate mode chip; kpi_mode="none" hides Row 3.
    card.setConfig({ unit: "slave_2", layout: "tile", kpi_mode: "none" });
    push(makeRoomPayload({ available: false, alerts: [] }));
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-tile-kpis")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-tile-mode-chip")).toBeNull();
    expect(queryRequired(card, ".mv-tile-flow.is-muted").textContent).toContain("Unavailable");

    // Without navigation_path, tile header falls back through supply -> extract -> operation_mode -> connectivity -> static div.
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    card.setConfig({ unit: "slave_2", layout: "tile", kpi_mode: "overview" });
    const noticeAlert = makeAlertItem({
      code: "unit_notice",
      severity: "info",
      title: "Info only",
      detail: "No entity",
      unit_key: "slave_2",
    });
    for (const [entities, expectedEntity] of [
      [{ supply_level: "fan.living_supply" }, "fan.living_supply"],
      [{ extract_level: "fan.living_extract" }, "fan.living_extract"],
      [{ operation_mode: "select.living_mode" }, "select.living_mode"],
      [{ connectivity: "binary_sensor.living_conn" }, "binary_sensor.living_conn"],
    ] as const) {
      moreInfo.clear();
      push(makeRoomPayload({ available: true, alerts: [noticeAlert], entities }));
      await card.updateComplete;
      queryButton(card, ".mv-tile-main-btn").click();
      expect(moreInfo.events.map((e) => e.entityId)).toEqual([expectedEntity]);
    }
    expect(shadowOf(card).querySelector("span.mv-tile-alert")).not.toBeNull();
    expect(shadowOf(card).querySelector("span.mv-tile-kpi-item")).not.toBeNull();

    // When neither navigation_path nor fallback entities exist, header renders static <div class="mv-tile-main">.
    push(makeRoomPayload({ available: true, entities: {} }));
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-tile-main-btn")).toBeNull();
    expect(shadowOf(card).querySelector("div.mv-tile-main")).not.toBeNull();

    // show_header: false keeps airflow readout and power button without room name/icon.
    push(
      makeRoomPayload({
        available: true,
        alerts: [noticeAlert],
        entities: { supply_level: "fan.living_supply" },
      }),
    );
    card.setConfig({ unit: "slave_2", layout: "tile", show_header: false });
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-tile-name")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-tile-icon")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-tile-power")).not.toBeNull();

    // Alert with null entityId falls back to navigation_path when present.
    card.setConfig({
      unit: "slave_2",
      layout: "tile",
      show_header: true,
      navigation_path: "room-slave-2",
    });
    await card.updateComplete;
    const nav = captureEvents(window, "location-changed");
    queryButton(card, "button.mv-tile-alert").click();
    expect(nav.events).toHaveLength(1);

    // Non-string navigation_path and language values in YAML config are sanitized safely (falls back to more-info).
    nav.clear();
    moreInfo.clear();
    setRawConfig(card, {
      unit: "slave_2",
      layout: "tile",
      show_header: true,
      navigation_path: 123,
      language: 456,
    });
    await card.updateComplete;
    const sanitizedMainBtn = queryButton(card, ".mv-tile-main-btn");
    expect(sanitizedMainBtn.hasAttribute("title")).toBe(false);
    sanitizedMainBtn.click();
    expect(nav.events).toHaveLength(0);
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["fan.living_supply"]);

    // Leading/trailing whitespace in navigation_path and language is trimmed cleanly.
    setRawConfig(card, {
      unit: "slave_2",
      layout: "tile",
      show_header: true,
      navigation_path: "  room-slave-2  ",
      language: "  de  ",
    });
    await settle(card);
    const trimmedMainBtn = queryButton(card, ".mv-tile-main-btn");
    expect(trimmedMainBtn.getAttribute("title")).toBe("Details öffnen");
    trimmedMainBtn.click();
    expect(nav.events).toHaveLength(1);
    expect(subscribeMessage).toHaveBeenLastCalledWith(
      expect.any(Function),
      expect.objectContaining({ language: "de", unit: "slave_2" }),
    );
  });

  it("mounts persistent .mv-alert-stack.is-empty and uses .mv-sr-only instead of role=text or aria-label on generic spans", async () => {
    const { card, push } = await mountSubscribedRoomCard(
      {
        alerts: [],
        airflow_linked: false,
        supply_level: 55,
        extract_level: 30,
        supply_measured: 55,
        extract_measured: 30,
        write_status: null,
        entities: { supply_level: "fan.living_supply", extract_level: "fan.living_extract" },
      },
      { unit: "slave_2", layout: "compact", show_header: true },
    );

    // Persistent live-region alert stack mounted with .is-empty when alerts=[].
    const alertStack = queryRequired(card, '.mv-alert-stack[role="status"]');
    expect(alertStack.classList.contains("is-empty")).toBe(true);

    // No non-standard role="text" on .mv-split-readout; uses .mv-sr-only instead.
    const splitEl = queryRequired(card, ".mv-split-readout");
    expect(splitEl.hasAttribute("role")).toBe(false);
    expect(splitEl.hasAttribute("aria-label")).toBe(false);
    expect(splitEl.querySelector(".mv-sr-only")?.textContent).toContain("55");

    // Non-button balance chip span omits invalid aria-label and exposes .mv-sr-only full text.
    const staticBalance = queryRequired(card, "span.mv-balance-chip");
    expect(staticBalance.hasAttribute("aria-label")).toBe(false);
    expect(staticBalance.querySelector(".mv-sr-only")?.textContent).toContain("+25");

    // Unknown hero value & write badge span omit invalid aria-label and expose .mv-sr-only text.
    push(
      makeRoomPayload({
        alerts: [],
        airflow_linked: true,
        supply_level: null,
        extract_level: null,
        supply_measured: null,
        extract_measured: null,
        level_source: null,
        write_status: "pending",
        entities: { supply_level: "fan.living_supply" },
      }),
    );
    await card.updateComplete;
    const heroVal = queryRequired(card, ".mv-hero-value");
    expect(heroVal.hasAttribute("aria-label")).toBe(false);
    expect(heroVal.querySelector(".mv-sr-only")?.textContent).toBe("Unknown");
    const writeChip = queryRequired(card, ".mv-hero-write-chip");
    expect(writeChip.hasAttribute("aria-label")).toBe(false);

    // Tile unknown readout and static tile KPI span expose .mv-sr-only without invalid aria-label.
    card.setConfig({ unit: "slave_2", layout: "tile", kpi_mode: "overview" });
    await card.updateComplete;
    expect(queryRequired(card, ".mv-tile-flow .mv-sr-only").textContent).toBe("Unknown");
    const staticKpi = queryRequired(card, "span.mv-tile-kpi-item");
    expect(staticKpi.hasAttribute("aria-label")).toBe(false);
    expect(staticKpi.querySelector(".mv-sr-only")?.textContent).toContain("Room:");
    expect(staticKpi.querySelector(".mv-kpi-chip-val")?.textContent).toContain("21.5");
  });

  it("spins fan icon proportionally, ignores drag preview, pauses off-screen/hidden, and animates write confirmation", async () => {
    vi.useFakeTimers();

    const ioCallbacks: IntersectionObserverCallback[] = [];
    const ioDisconnect = vi.fn();
    class FakeIntersectionObserver {
      constructor(cb: IntersectionObserverCallback) {
        ioCallbacks.push(cb);
      }
      observe(): void {}
      unobserve(): void {}
      disconnect = ioDisconnect;
    }
    vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);

    const callService = mockCallService();
    const { card, push } = await mountSubscribedRoomCard(
      {
        supply_level: 40,
        extract_level: 40,
        supply_measured: 40,
        extract_measured: 40,
        level_source: "target",
        write_status: null,
        write_status_at: "2026-12-22T20:00:00Z",
        alerts: [],
      },
      { unit: "slave_2", layout: "full", show_header: true },
      { callService },
    );

    const rotor = queryRequired(card, ".mv-fan-rotor");
    expect(rotor.getAttribute("icon")).toBe("mdi:fan");
    expect(rotor.classList.contains("is-spinning")).toBe(true);
    expect(rotor.classList.contains("is-paused")).toBe(false);
    expect(rotor.getAttribute("style")).toBe("--mv-fan-dur: 4.4s;");

    // Drag preview must NOT alter fan spin speed before commit.
    const supplySlider = queryRequired<MeltemAirflowSlider>(card, ".mv-split-slider");
    dispatchSlider(supplySlider, "airflow-preview", 95);
    await card.updateComplete;
    expect(queryRequired(card, ".mv-hero-value").textContent).toContain("95");
    expect(rotor.getAttribute("style")).toBe("--mv-fan-dur: 4.4s;");

    // Committing updates spin immediately via committed target hold.
    dispatchSlider(supplySlider, "airflow-commit", 95);
    await vi.advanceTimersByTimeAsync(10);
    await card.updateComplete;
    expect(callService).toHaveBeenCalledTimes(1);
    expect(rotor.getAttribute("style")).toBe("--mv-fan-dur: 1.6s;");

    // Pending state pulses readout & write chip; IntersectionObserver pauses both rotor and pending pulse.
    push(
      makeRoomPayload({
        level_source: "pending",
        supply_level: 95,
        extract_level: 95,
        supply_measured: 40,
        extract_measured: 40,
        write_status: "pending",
        write_status_at: "2026-12-22T20:00:02Z",
        alerts: [],
      }),
    );
    await card.updateComplete;
    const pendingHero = queryRequired(card, ".mv-hero-value");
    const pendingChip = queryRequired(card, ".mv-hero-write-chip");
    expect(pendingHero.classList.contains("mv-pending-pulse")).toBe(true);
    expect(pendingChip.classList.contains("mv-pending-pulse")).toBe(true);
    expect(pendingHero.classList.contains("is-paused")).toBe(false);
    expect(pendingChip.classList.contains("is-paused")).toBe(false);

    ioCallbacks[0](
      [{ isIntersecting: false } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    await card.updateComplete;
    expect(rotor.classList.contains("is-paused")).toBe(true);
    expect(pendingHero.classList.contains("is-paused")).toBe(true);
    expect(pendingChip.classList.contains("is-paused")).toBe(true);

    // Tile layout also propagates .is-paused to both tile fan icon and tile pending readout/chip.
    card.setConfig({ unit: "slave_2", layout: "tile", show_header: true });
    await card.updateComplete;
    expect(queryRequired(card, ".mv-tile-icon .mv-fan-rotor").classList.contains("is-paused")).toBe(
      true,
    );
    expect(queryRequired(card, ".mv-tile-flow").classList.contains("is-paused")).toBe(true);
    expect(queryRequired(card, ".mv-tile-mode-chip.is-write").classList.contains("is-paused")).toBe(
      true,
    );

    // Scrolling back on-screen resumes animations; hiding document tab pauses them again.
    card.setConfig({ unit: "slave_2", layout: "full", show_header: true });
    await card.updateComplete;
    ioCallbacks[0](
      [{ isIntersecting: true } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-fan-rotor").classList.contains("is-paused")).toBe(false);

    Object.defineProperty(document, "hidden", { value: true, configurable: true });
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await card.updateComplete;
    expect(queryRequired(card, ".mv-fan-rotor").classList.contains("is-paused")).toBe(true);

    Object.defineProperty(document, "hidden", { value: false, configurable: true });
    Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    document.dispatchEvent(new Event("visibilitychange"));
    await card.updateComplete;
    expect(queryRequired(card, ".mv-fan-rotor").classList.contains("is-paused")).toBe(false);

    // Confirmed readback enters with .mv-confirm-enter (no pulse) and clears after flash timer.
    push(
      makeRoomPayload({
        level_source: "target",
        supply_level: 95,
        extract_level: 95,
        supply_measured: 95,
        extract_measured: 95,
        write_status: "confirmed",
        write_status_at: "2026-12-22T20:00:05Z",
        alerts: [],
      }),
    );
    await card.updateComplete;
    const confirmedChip = queryRequired(card, ".mv-hero-write-chip");
    expect(confirmedChip.classList.contains("mv-confirm-enter")).toBe(true);
    expect(confirmedChip.classList.contains("mv-pending-pulse")).toBe(false);

    await vi.advanceTimersByTimeAsync(4_100);
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-hero-write-chip")).toBeNull();

    // Stopped unit renders static mdi:fan-off without .is-spinning.
    push(
      makeRoomPayload({
        operation_mode: "off",
        supply_level: 0,
        extract_level: 0,
        supply_measured: 0,
        extract_measured: 0,
        write_status: null,
        alerts: [],
      }),
    );
    await card.updateComplete;
    const stoppedRotor = queryRequired(card, ".mv-fan-rotor");
    expect(stoppedRotor.getAttribute("icon")).toBe("mdi:fan-off");
    expect(stoppedRotor.classList.contains("is-spinning")).toBe(false);

    // Clicking Power On from off switches immediately to spinning mdi:fan during committed target hold.
    const powerBtn = queryRequired<HTMLButtonElement>(card, ".mv-power-btn");
    powerBtn.click();
    await vi.advanceTimersByTimeAsync(10);
    await card.updateComplete;
    const poweredOnRotor = queryRequired(card, ".mv-fan-rotor");
    expect(poweredOnRotor.getAttribute("icon")).toBe("mdi:fan");
    expect(poweredOnRotor.classList.contains("is-spinning")).toBe(true);

    // Settled running state, then clicking Power Off switches immediately to static mdi:fan-off
    // even while residual measured flow (40 m³/h) is still reported during the committed hold.
    push(
      makeRoomPayload({
        operation_mode: "manual",
        supply_level: 40,
        extract_level: 40,
        supply_measured: 40,
        extract_measured: 40,
        level_source: "target",
        write_status: null,
        alerts: [],
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-fan-rotor").classList.contains("is-spinning")).toBe(true);
    queryRequired<HTMLButtonElement>(card, ".mv-power-btn").click();
    await vi.advanceTimersByTimeAsync(10);
    await card.updateComplete;
    const poweredOffRotor = queryRequired(card, ".mv-fan-rotor");
    expect(poweredOffRotor.getAttribute("icon")).toBe("mdi:fan-off");
    expect(poweredOffRotor.classList.contains("is-spinning")).toBe(false);

    card.remove();
    expect(ioDisconnect).toHaveBeenCalledOnce();
  });
});
