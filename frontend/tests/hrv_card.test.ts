import { afterEach, describe, expect, it, vi } from "vitest";

import { CLIMATE_CHART_SELECT_UNIT_EVENT } from "../src/cards/climate_chart/climate-chart-card.ts";
import { MeltemHeatRecoveryCard } from "../src/cards/hrv/hrv-card.ts";
import {
  buildSchematicAriaLabel,
  computeDehumidifyDelta,
  computeHrvCardTone,
  computeHrvFlowMode,
  computeSupplyRoomDelta,
  computeTempGain,
  flowAnimationDurationSeconds,
  formatDehumidifyDeltaLabel,
  formatSignedMoisture,
  formatSignedTemp,
  hrvCoreSubLabel,
  hrvExplanationText,
  hrvFlowModeBadge,
  schematicAirflows,
} from "../src/cards/hrv/hrv-logic.ts";
import { COMMON_UI_I18N } from "../src/generated/i18n/common.ts";
import { HRV_CARD_I18N } from "../src/generated/i18n/hrv.ts";
import type { RoomOverviewPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import type { HomeAssistant } from "../src/types.ts";

defineElementOnce("mv-test-hrv-card", MeltemHeatRecoveryCard);

function makeHrvRoomPayload(overrides: Partial<RoomOverviewPayload> = {}): RoomOverviewPayload {
  return {
    found: true,
    language: "en",
    server_now_utc: "2026-12-22T20:00:00Z",
    entry_id: "entry_1",
    unit_key: "slave_2",
    device_id: "dev_living",
    name: "Living Room",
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
    operation_mode: "manual",
    preset_mode: "medium",
    intensive_active: false,
    frost_protection_active: false,
    write_status: null,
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
    co2_extract_air: 810,
    voc_supply_air: null,
    voc_extract_air: null,
    heat_recovery_efficiency: 87.3,
    heat_recovery_status: "ok",
    heat_recovery_power_w: null,
    heat_recovery_energy_kwh: null,
    heat_loss_power_w: null,
    heat_loss_energy_kwh: null,
    days_until_filter_change: 90,
    filter_change_due: false,
    entities: {
      connectivity: "binary_sensor.living_conn",
      outdoor_air_temperature: "sensor.living_outdoor",
      supply_air_temperature: "sensor.living_supply_temp",
      extract_air_temperature: "sensor.living_extract_temp",
      exhaust_temperature: "sensor.living_exhaust_temp",
      supply_air_flow: "sensor.living_supply_flow",
      extract_air_flow: "sensor.living_extract_flow",
      supply_level: "fan.living_supply",
      extract_level: "fan.living_extract",
      heat_recovery_efficiency: "sensor.living_hrv",
      dehumidification_possible: "binary_sensor.living_dehum",
    },
    alerts: [],
    ...overrides,
  };
}

function makeSubHass(payload: RoomOverviewPayload): {
  hass: HomeAssistant;
  push: (next: RoomOverviewPayload) => void;
} {
  let latest = payload;
  let pushCb: ((p: unknown) => void) | null = null;
  const hass: HomeAssistant = {
    language: payload.language,
    states: {},
    connection: {
      subscribeMessage: vi.fn(async (cb) => {
        pushCb = cb as (p: unknown) => void;
        pushCb(latest);
        return () => {};
      }),
    },
    callWS: vi.fn(async () => latest) as unknown as HomeAssistant["callWS"],
  };
  return {
    hass,
    push: (next) => {
      latest = next;
      pushCb?.(next);
    },
  };
}

describe("hrv-logic pure helpers", () => {
  it("classifies flow modes, target-pending fallback, quantized animation durations, and style-guide card tones", () => {
    const en = HRV_CARD_I18N.en;
    const common = COMMON_UI_I18N.en;

    expect(computeHrvFlowMode(makeHrvRoomPayload())).toBe("balanced");
    expect(
      computeHrvFlowMode(makeHrvRoomPayload({ supply_measured: 50, extract_measured: 30 })),
    ).toBe("unbalanced");
    expect(
      computeHrvFlowMode(makeHrvRoomPayload({ supply_measured: 40, extract_measured: 0 })),
    ).toBe("supply_only");
    expect(
      computeHrvFlowMode(makeHrvRoomPayload({ supply_measured: 0, extract_measured: 40 })),
    ).toBe("extract_only");
    expect(
      computeHrvFlowMode(makeHrvRoomPayload({ supply_measured: 0, extract_measured: 0 })),
    ).toBe("stopped");
    expect(computeHrvFlowMode(makeHrvRoomPayload({ available: false }))).toBe("unavailable");

    // HRV-5: Stale/missing measured flow must NOT fabricate airflow from targets unless level_source === "pending".
    expect(
      schematicAirflows(
        makeHrvRoomPayload({
          supply_measured: null,
          extract_measured: null,
          supply_level: 50,
          extract_level: 50,
          level_source: "target",
        }),
      ),
    ).toEqual({ supply: null, extract: null });
    expect(
      computeHrvFlowMode(
        makeHrvRoomPayload({
          supply_measured: null,
          extract_measured: null,
          supply_level: 50,
          extract_level: 50,
          level_source: "target",
        }),
      ),
    ).toBe("unavailable");

    // Pending writes DO show target levels honestly while awaiting readback.
    expect(
      schematicAirflows(
        makeHrvRoomPayload({
          supply_measured: null,
          extract_measured: null,
          supply_level: 60,
          extract_level: 60,
          level_source: "pending",
        }),
      ),
    ).toEqual({ supply: 60, extract: 60 });
    expect(
      schematicAirflows(
        makeHrvRoomPayload({
          supply_measured: 35,
          extract_measured: 35,
          supply_level: null,
          extract_level: null,
          level_source: "pending",
        }),
      ),
    ).toEqual({ supply: 35, extract: 35 });

    for (const mode of [
      "balanced",
      "unbalanced",
      "supply_only",
      "extract_only",
      "stopped",
      "unavailable",
    ] as const) {
      expect(hrvFlowModeBadge(mode, en, common).label.length).toBeGreaterThan(0);
    }

    expect(schematicAirflows(makeHrvRoomPayload({ available: false }))).toEqual({
      supply: null,
      extract: null,
    });

    // HRV-11: Quantized duration buckets prevent phase jumps on small flow jitter.
    expect(flowAnimationDurationSeconds(0, 100)).toBeNull();
    expect(flowAnimationDurationSeconds(null, 100)).toBeNull();
    expect(flowAnimationDurationSeconds(Number.NaN, 100)).toBeNull();
    const slow = flowAnimationDurationSeconds(20, 100) as number;
    const midA = flowAnimationDurationSeconds(38, 100) as number;
    const midB = flowAnimationDurationSeconds(42, 100) as number;
    const fast = flowAnimationDurationSeconds(80, 100) as number;
    const maxSpd = flowAnimationDurationSeconds(100, 0) as number;
    expect(midA).toBe(midB);
    expect(slow).toBeGreaterThan(fast);
    expect(fast).toBeGreaterThan(maxSpd);

    // HRV-6: Card tone follows UI_STYLE_GUIDE §3 and aligns with room-card.
    expect(computeHrvCardTone(makeHrvRoomPayload())).toBe("green");
    expect(computeHrvCardTone(makeHrvRoomPayload({ heat_recovery_efficiency: 60 }))).toBe("green");
    expect(computeHrvCardTone(makeHrvRoomPayload({ heat_recovery_efficiency: null }))).toBe(
      "green",
    );
    expect(
      computeHrvCardTone(makeHrvRoomPayload({ supply_measured: 50, extract_measured: 30 })),
    ).toBe("green");
    expect(
      computeHrvCardTone(makeHrvRoomPayload({ supply_measured: 50, extract_measured: 0 })),
    ).toBe("blue");
    expect(
      computeHrvCardTone(makeHrvRoomPayload({ supply_measured: 0, extract_measured: 50 })),
    ).toBe("blue");
    expect(computeHrvCardTone(makeHrvRoomPayload({ frost_protection_active: true }))).toBe("blue");
    expect(
      computeHrvCardTone(makeHrvRoomPayload({ supply_measured: 0, extract_measured: 0 })),
    ).toBe("grey");
    expect(
      computeHrvCardTone(
        makeHrvRoomPayload({
          supply_measured: null,
          extract_measured: null,
          level_source: "target",
        }),
      ),
    ).toBe("grey");
    expect(computeHrvCardTone(makeHrvRoomPayload({ available: false }))).toBe("red");
  });

  it("computes ΔT gain/cooling, dehumidification margin, status tooltips, finite formatting, and aria labels", () => {
    const en = HRV_CARD_I18N.en;
    expect(computeTempGain(makeHrvRoomPayload())).toBe(15.1);
    expect(
      computeTempGain(
        makeHrvRoomPayload({ outdoor_air_temperature: 32.0, supply_air_temperature: 24.5 }),
      ),
    ).toBe(-7.5);
    expect(computeTempGain(makeHrvRoomPayload({ supply_measured: 0 }))).toBeNull();
    expect(computeTempGain(makeHrvRoomPayload({ supply_measured: null }))).toBeNull();
    expect(computeTempGain(makeHrvRoomPayload({ available: false }))).toBeNull();
    expect(computeTempGain(makeHrvRoomPayload({ outdoor_air_temperature: null }))).toBeNull();

    expect(computeDehumidifyDelta(makeHrvRoomPayload())).toBe(-3.5);
    expect(computeDehumidifyDelta(makeHrvRoomPayload({ available: false }))).toBeNull();
    expect(
      computeDehumidifyDelta(makeHrvRoomPayload({ absolute_humidity_supply_air: Number.NaN })),
    ).toBeNull();

    // HRV-14: Finite guards & no "−0.0 °C" formatting, plus °F delta scaling (no +32 offset).
    expect(formatSignedTemp(15.1, "de")).toBe("+15,1\u00a0°C");
    expect(formatSignedTemp(-2.4, "en")).toBe("−2.4\u00a0°C");
    expect(formatSignedTemp(-0.04, "en")).toBe("0.0\u00a0°C");
    expect(formatSignedTemp(0, "en")).toBe("0.0\u00a0°C");
    expect(formatSignedTemp(10, "en", "°F")).toBe("+18.0\u00a0°F");
    expect(formatSignedTemp(Number.NaN, "en")).toBe("—");
    expect(formatSignedMoisture(-3.5, "de")).toBe("−3,5");
    expect(formatSignedMoisture(-0.02, "en")).toBe("0.0");
    expect(formatSignedMoisture(1.2, "en")).toBe("+1.2");
    expect(formatSignedMoisture(Number.POSITIVE_INFINITY, "en")).toBe("—");

    // HRV-8: Offline explanation text + core sub-labels + comfort delta + dehumidify copy.
    const commonEn = COMMON_UI_I18N.en;
    expect(hrvExplanationText("ok", en, commonEn)).toBe(en.status_ok);
    expect(hrvExplanationText("fans_stopped", en, commonEn)).toBe(en.status_fans_stopped);
    expect(hrvExplanationText("temperature_spread_too_small", en, commonEn)).toBe(
      commonEn.hrv_spread_small,
    );
    expect(hrvExplanationText("missing_readings", en, commonEn)).toBe(en.status_missing);
    expect(hrvExplanationText(null, en, commonEn, false)).toBe(en.status_unavailable);
    expect(hrvCoreSubLabel("temperature_spread_too_small", en)).toBe("ΔT < 2 °C");
    expect(hrvCoreSubLabel("fans_stopped", en)).toBe("Standby");
    expect(hrvCoreSubLabel("fans_stopped", HRV_CARD_I18N.de)).toBe("Aus");
    expect(hrvCoreSubLabel("ok", en)).toBe("");
    expect(hrvCoreSubLabel("fans_stopped", en, false)).toBe("");
    expect(computeSupplyRoomDelta(makeHrvRoomPayload())).toBe(-2.2);
    expect(computeSupplyRoomDelta(makeHrvRoomPayload({ supply_measured: 0 }))).toBeNull();
    expect(formatDehumidifyDeltaLabel(-2.1, en, "en")).toBe("2.1 g/m³ drier");
    expect(formatDehumidifyDeltaLabel(0.8, HRV_CARD_I18N.de, "de")).toBe("0,8\u00a0g/m³ feuchter");
    expect(formatDehumidifyDeltaLabel(0, en, "en")).toBe("Same moisture");
    expect(hrvFlowModeBadge("balanced", en, COMMON_UI_I18N.en, 40, "m³/h").label).toBe(
      "Balanced · 40\u00a0m³/h",
    );

    // HRV-14: buildSchematicAriaLabel uses formatPercent ("87%" EN, "87 %" DE) and finite guards.
    const ariaEn = buildSchematicAriaLabel(makeHrvRoomPayload(), en, "en");
    expect(ariaEn).toContain("4.5\u00a0°C");
    expect(ariaEn).toContain("87%");
    const ariaDe = buildSchematicAriaLabel(makeHrvRoomPayload(), HRV_CARD_I18N.de, "de");
    expect(ariaDe).toContain("4,5\u00a0°C");
    expect(ariaDe).toContain("87\u00a0%");
    const ariaMissing = buildSchematicAriaLabel(
      makeHrvRoomPayload({
        outdoor_air_temperature: null,
        heat_recovery_efficiency: Number.NaN,
      }),
      en,
      "en",
    );
    expect(ariaMissing).toContain("outdoor —");
    expect(ariaMissing).toContain("heat recovery —");
  });
});

describe("MeltemHeatRecoveryCard DOM rendering & interactions", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("handles error/retry, unit not found, plain-profile unsupported, and setConfig normalization", async () => {
    const card = document.createElement("mv-test-hrv-card") as MeltemHeatRecoveryCard;
    expect(MeltemHeatRecoveryCard.getStubConfig().type).toBe("custom:meltem-heat-recovery-card");
    expect(MeltemHeatRecoveryCard.getConfigForm()).toBeDefined();
    expect(card.getCardSize()).toBe(4);
    expect(card.getGridOptions()).toEqual({ columns: "full", rows: "auto" });

    // HRV-13: Guard nullish config and normalize numeric unit refs to strings.
    card.setConfig(undefined);
    card.setConfig({ unit: 2 as unknown as string, language: "  " });
    document.body.appendChild(card);

    let step = 0;
    const callWS = vi.fn(async (msg: Record<string, unknown>) => {
      step += 1;
      if (step === 1) {
        expect(msg.unit).toBe("2");
        throw new Error("timeout");
      }
      if (step === 2) return makeHrvRoomPayload({ found: false });
      return makeHrvRoomPayload({ supports_hrv: false });
    });
    card.hass = {
      language: "en",
      callWS: callWS as unknown as HomeAssistant["callWS"],
    };

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")).not.toBeNull();
    });

    (card.shadowRoot?.querySelector(".mv-retry-btn") as HTMLButtonElement | null)?.click();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-empty-state")?.textContent).toContain("not found");
    });

    card.setConfig({ entity: "sensor.plain_exhaust" });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-empty-state")?.textContent).toContain("-F, -FC");
    });
  });

  it("renders 4-airstream SVG schematic, full-tile dehumidification button, summer cooling, thermal drill-downs, and rounded .is-good", async () => {
    const card = document.createElement("mv-test-hrv-card") as MeltemHeatRecoveryCard;
    card.setConfig({ unit: "slave_2", show_header: true });
    const { hass, push } = makeSubHass(
      makeHrvRoomPayload({
        // HRV-6: 69.6 rounds to 70% and must earn .is-good consistently.
        heat_recovery_efficiency: 69.6,
      }),
    );
    card.hass = hass;
    expect(card.hass).toBe(hass);
    document.body.appendChild(card);

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-hrv-schematic")).not.toBeNull();
    });
    await card.updateComplete;

    expect(card.shadowRoot?.querySelector(".mv-hrv-schematic")?.getAttribute("role")).toBe("group");
    expect(card.shadowRoot?.querySelector(".mv-hrv-svg")?.getAttribute("role")).toBe("img");
    expect(card.shadowRoot?.querySelector(".mv-hrv-stream-flow.is-supply")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-stream-flow.is-extract")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-core-val")?.textContent).toBe("70%");
    expect(card.shadowRoot?.querySelector(".mv-hrv-core-badge.is-good")).not.toBeNull();
    // Tooltip is always mounted directly on the core HRV badge, never floating beside the room pill.
    expect(card.shadowRoot?.querySelector(".mv-card-header mv-tooltip")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-core-badge.has-tip mv-tooltip")).not.toBeNull();
    // Balanced flow rate moves into the header badge instead of repeating 4x inside every node.
    expect(card.shadowRoot?.querySelector(".mv-card-header")?.textContent).toContain(
      "40\u00a0m³/h",
    );
    expect(card.shadowRoot?.querySelector(".mv-hrv-node-outdoor")?.textContent).not.toContain(
      "m³/h",
    );
    // Exhaust icon points outward (left) instead of right-pointing mdi:export.
    expect(
      card.shadowRoot?.querySelector(
        ".mv-hrv-node-exhaust ha-icon[icon='mdi:arrow-left-circle-outline']",
      ),
    ).not.toBeNull();
    // Comfort delta & human-readable dehumidification copy.
    expect(card.shadowRoot?.querySelector(".mv-hrv-kpis")?.textContent).toContain(
      "vs. room −2.2\u00a0°C",
    );
    expect(card.shadowRoot?.querySelector(".mv-hrv-kpis")?.textContent).toContain("3.5 g/m³ drier");
    // HRV-10: No duplicate native title attribute on core badge.
    expect(card.shadowRoot?.querySelector(".mv-hrv-core-badge")?.hasAttribute("title")).toBe(false);
    // Persistent alert live region exists even when healthy (collapsed with is-empty).
    const alertStack = card.shadowRoot?.querySelector(".mv-alert-stack");
    expect(alertStack?.getAttribute("role")).toBe("status");
    expect(alertStack?.classList.contains("is-empty")).toBe(true);

    // Only 2 default KPI tiles when opt-in thermal sensors are null.
    expect(card.shadowRoot?.querySelectorAll(".mv-hrv-kpis .mv-kpi-tile").length).toBe(2);

    // HRV-3: Dehumidification tile is a full-tile <button> with sibling <mv-tooltip>.
    const dehumBtn = card.shadowRoot?.querySelector(
      ".mv-hrv-kpi-tile-wrap > button.mv-kpi-tile",
    ) as HTMLButtonElement | null;
    expect(dehumBtn).not.toBeNull();
    expect(dehumBtn?.textContent).toContain("Dehumidification");
    expect(dehumBtn?.textContent).toContain("Possible");
    expect(
      card.shadowRoot?.querySelector(".mv-hrv-kpi-tile-wrap > mv-tooltip.mv-hrv-kpi-tip"),
    ).not.toBeNull();

    // Click Outdoor node, Core HRV badge, ΔT tile, and full Dehumidification tile -> hass-more-info
    const seen: string[] = [];
    card.addEventListener("hass-more-info", (ev) => {
      seen.push((ev as CustomEvent<{ entityId: string }>).detail.entityId);
    });
    (card.shadowRoot?.querySelector(".mv-hrv-node-outdoor") as HTMLButtonElement | null)?.click();
    (card.shadowRoot?.querySelector(".mv-hrv-core-btn") as HTMLButtonElement | null)?.click();
    (
      card.shadowRoot?.querySelector(
        ".mv-hrv-kpis > button.mv-kpi-tile",
      ) as HTMLButtonElement | null
    )?.click();
    dehumBtn?.click();
    expect(seen).toEqual([
      "sensor.living_outdoor",
      "sensor.living_hrv",
      "sensor.living_supply_temp",
      "binary_sensor.living_dehum",
    ]);

    // HRV-7 & HRV-10: Summer cooling (negative ΔT), extract_only, frost protection, and thermal drill-down matching displayed value.
    push(
      makeHrvRoomPayload({
        language: "de",
        outdoor_air_temperature: 32.0,
        supply_air_temperature: 24.5,
        supply_measured: 50,
        extract_measured: 0,
        frost_protection_active: true,
        heat_recovery_efficiency: null,
        heat_recovery_status: "fans_stopped",
        dehumidification_possible: false,
        heat_recovery_power_w: 215.4,
        heat_recovery_energy_kwh: 14.2,
        heat_loss_power_w: null,
        heat_loss_energy_kwh: 2.8,
        entities: {
          heat_recovery_power: "sensor.living_hrv_w",
          heat_recovery_energy: "sensor.living_hrv_kwh",
          // Both power & energy exist, but power is null -> clicking must open energy!
          heat_loss_power: "sensor.living_loss_w",
          heat_loss_energy: "sensor.living_loss_kwh",
        },
      }),
    );
    // HRV-14: Live hass.language change overrides payload.language immediately (even before WS re-pushes).
    card.hass = { ...hass, language: "de" };
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-card-title")?.textContent).toContain(
      "Wärmerückgewinnung",
    );

    expect(card.shadowRoot?.querySelector(".mv-hrv-stream-flow.is-supply")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-stream-flow.is-extract")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-alert-stack")?.classList.contains("is-empty")).toBe(
      false,
    );
    expect(card.shadowRoot?.querySelector(".mv-alert-row.sev-warning")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-core-val")?.textContent).toBe("—");
    // Summer cooling label & thermometer-minus icon
    expect(card.shadowRoot?.textContent).toContain("Kühlung (ΔT)");
    expect(card.shadowRoot?.textContent).toContain("−7,5\u00a0°C");
    expect(
      card.shadowRoot?.querySelector(".mv-hrv-kpis ha-icon[icon='mdi:thermometer-minus']"),
    ).not.toBeNull();

    // Opt-in thermal tiles rendered (power+energy for recovery, energy-only for loss)
    expect(card.shadowRoot?.querySelectorAll(".mv-hrv-kpis .mv-kpi-tile").length).toBe(4);
    expect(card.shadowRoot?.textContent).toContain("215 W");
    expect(card.shadowRoot?.textContent).toContain("14,2 kWh");
    expect(card.shadowRoot?.textContent).toContain("2,8 kWh");
    expect(card.shadowRoot?.textContent).toContain("Nicht möglich");

    // Clicking loss KPI opens sensor.living_loss_kwh (NOT unknown sensor.living_loss_w).
    seen.length = 0;
    const kpiButtons = Array.from(
      card.shadowRoot?.querySelectorAll(".mv-hrv-kpis button.mv-kpi-tile") ?? [],
    ) as HTMLButtonElement[];
    for (const btn of kpiButtons) {
      btn.click();
    }
    expect(seen).toEqual(["sensor.living_hrv_w", "sensor.living_loss_kwh"]);

    // Power-only recovery + power+energy loss + unknown dehumidification + unbalanced mode
    push(
      makeHrvRoomPayload({
        supply_measured: 60,
        extract_measured: 30,
        dehumidification_possible: null,
        heat_recovery_efficiency: null,
        heat_recovery_status: "temperature_spread_too_small",
        heat_recovery_power_w: 120,
        heat_recovery_energy_kwh: null,
        heat_loss_power_w: 45,
        heat_loss_energy_kwh: 1.5,
        entities: {
          heat_recovery_power: "sensor.living_hrv_w",
          heat_loss_power: "sensor.living_loss_w",
          heat_loss_energy: "sensor.living_loss_kwh",
        },
      }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.textContent).toContain("120 W");
    expect(card.shadowRoot?.textContent).toContain("45 W");
    expect(card.shadowRoot?.textContent).toContain("1,5 kWh");
    // Unbacked Dehumidification tile degrades cleanly to non-interactive <div>
    expect(
      card.shadowRoot?.querySelector(".mv-hrv-kpi-tile-wrap > div.mv-kpi-tile"),
    ).not.toBeNull();

    // show_unit_badge=false hides redundant unit pill while keeping header
    card.setConfig({ unit: "slave_2", show_header: true, show_unit_badge: false });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-card-header")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-unit-pill")).toBeNull();

    // HRV-8: show_header=false + offline renders explicit Tier-1 error alert + core badge tooltip.
    card.setConfig({ unit: "slave_2", show_header: false });
    push(makeHrvRoomPayload({ available: false }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
    expect(card.shadowRoot?.querySelector("ha-card")?.classList.contains("tone-red")).toBe(true);
    expect(card.shadowRoot?.querySelector(".mv-alert-row.sev-error")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-core-badge.has-tip mv-tooltip")).not.toBeNull();

    // Explicit config.language overrides hass.language.
    card.setConfig({ unit: "slave_2", show_header: false, language: "en" });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-alert-row-title")?.textContent).toContain(
      "Unavailable",
    );
  });

  it("refreshes in callWS fallback via _watchKey() and shows post-load refresh error banner (SH-5 / HRV-8 / HRV-12)", async () => {
    const card = document.createElement("mv-test-hrv-card") as MeltemHeatRecoveryCard;
    card.setConfig({ unit: "slave_2", show_header: true });

    let callCount = 0;
    const callWS = vi.fn(async () => {
      callCount += 1;
      if (callCount === 1) return makeHrvRoomPayload({ heat_recovery_efficiency: 82 });
      if (callCount === 2) throw new Error("temporary ws failure");
      return makeHrvRoomPayload({ heat_recovery_efficiency: 91 });
    });

    card.hass = {
      language: "en",
      states: {
        "sensor.living_hrv": { state: "82", last_updated: "2026-12-22T20:00:00Z" },
      },
      callWS: callWS as unknown as HomeAssistant["callWS"],
    };
    document.body.appendChild(card);

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-hrv-core-val")?.textContent).toBe("82%");
    });

    // Trigger _watchKey change -> fallback refresh fails -> inline post-load error banner appears while keeping telemetry.
    card.hass = {
      language: "en",
      states: {
        "sensor.living_hrv": { state: "88", last_updated: "2026-12-22T20:01:00Z" },
      },
      callWS: callWS as unknown as HomeAssistant["callWS"],
    };

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")).not.toBeNull();
    });
    expect(card.shadowRoot?.querySelector(".mv-hrv-schematic")).not.toBeNull();

    // Clicking Retry recovers and updates value.
    (card.shadowRoot?.querySelector(".mv-retry-btn") as HTMLButtonElement | null)?.click();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")).toBeNull();
      expect(card.shadowRoot?.querySelector(".mv-hrv-core-val")?.textContent).toBe("91%");
    });
  });

  it("observes <ha-card> via ResizeObserver and pauses animations off-screen via IntersectionObserver", async () => {
    const resizeCallbacks: ResizeObserverCallback[] = [];
    const observedResizeTargets: Element[] = [];
    const resizeDisconnect = vi.fn();
    const resizeUnobserve = vi.fn();
    class FakeResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        resizeCallbacks.push(cb);
      }
      observe(target: Element): void {
        observedResizeTargets.push(target);
      }
      unobserve(target: Element): void {
        resizeUnobserve(target);
      }
      disconnect = resizeDisconnect;
    }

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

    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);
    try {
      const card = document.createElement("mv-test-hrv-card") as MeltemHeatRecoveryCard;
      card.setConfig({ unit: "slave_2" });
      const { hass, push } = makeSubHass(makeHrvRoomPayload());
      card.hass = hass;
      document.body.appendChild(card);

      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".mv-hrv-svg")).not.toBeNull();
      });
      // HRV-1: ResizeObserver targets <ha-card> (matching @container content box), not :host.
      expect(observedResizeTargets.some((el) => el.tagName.toLowerCase() === "ha-card")).toBe(true);
      expect(card.shadowRoot?.querySelector(".mv-hrv-svg")?.getAttribute("viewBox")).toBe(
        "0 0 180 132",
      );

      // Simulate narrow ha-card content-box width (408px, e.g. 440px host width minus 32px padding).
      const notifyResize = resizeCallbacks[0];
      notifyResize([{ contentRect: { width: 408 } } as ResizeObserverEntry], {} as ResizeObserver);
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(".mv-hrv-svg.is-narrow")?.getAttribute("viewBox")).toBe(
        "0 0 260 96",
      );
      expect(card.shadowRoot?.querySelectorAll(".mv-hrv-stream-flow").length).toBe(2);

      // HRV-11: IntersectionObserver pauses flow animation when scrolled off-screen.
      const notifyIo = ioCallbacks[0];
      notifyIo(
        [{ isIntersecting: false } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(".mv-hrv-svg.is-paused")).not.toBeNull();
      notifyIo([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(".mv-hrv-svg.is-paused")).toBeNull();

      // Narrow stopped state (zero animated stream paths)
      push(makeHrvRoomPayload({ supply_measured: 0, extract_measured: 0 }));
      await card.updateComplete;
      expect(card.shadowRoot?.querySelectorAll(".mv-hrv-stream-flow").length).toBe(0);

      // Zero-width entry is ignored
      notifyResize([{ contentRect: { width: 0 } } as ResizeObserverEntry], {} as ResizeObserver);
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(".mv-hrv-svg.is-narrow")).not.toBeNull();

      card.remove();
      expect(resizeDisconnect).toHaveBeenCalledOnce();
      expect(ioDisconnect).toHaveBeenCalledOnce();

      // Pre-render host width hint sets initial narrow orientation without ResizeObserver
      vi.stubGlobal("ResizeObserver", undefined);
      const narrowCard = document.createElement("mv-test-hrv-card") as MeltemHeatRecoveryCard;
      Object.defineProperty(narrowCard, "clientWidth", { value: 360, configurable: true });
      narrowCard.setConfig({ unit: "slave_2" });
      narrowCard.hass = makeSubHass(makeHrvRoomPayload()).hass;
      document.body.appendChild(narrowCard);
      await vi.waitFor(() => {
        expect(narrowCard.shadowRoot?.querySelector(".mv-hrv-svg.is-narrow")).not.toBeNull();
      });
      narrowCard.remove();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("supports opt-in room navigation pill, chart-sync event dispatch, and inline ΔT<2°C sub-label", async () => {
    const card = document.createElement("mv-test-hrv-card") as MeltemHeatRecoveryCard;
    card.setConfig({
      unit: "slave_2",
      show_header: true,
      show_unit_badge: true,
      room_navigation_enabled: true,
      chart_sync_enabled: true,
    });
    const { hass } = makeSubHass(
      makeHrvRoomPayload({
        supply_measured: 50,
        extract_measured: 30,
        heat_recovery_efficiency: null,
        heat_recovery_status: "temperature_spread_too_small",
      }),
    );
    card.hass = hass;
    document.body.appendChild(card);

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-hrv-core-sub")).not.toBeNull();
    });
    expect(card.shadowRoot?.querySelector(".mv-hrv-core-sub")?.textContent).toBe("ΔT < 2 °C");
    // Unbalanced mode surfaces distinct per-stream flows inside nodes with separator dot.
    expect(card.shadowRoot?.querySelector(".mv-hrv-node-outdoor")?.textContent).toContain("50");
    expect(card.shadowRoot?.querySelector(".mv-hrv-node-extract")?.textContent).toContain("30");
    expect(card.shadowRoot?.querySelector(".mv-hrv-sub-sep")).not.toBeNull();

    // Room pill navigates via location-changed when room_navigation_enabled=true.
    let navigated = false;
    const onLoc = () => {
      navigated = true;
    };
    window.addEventListener("location-changed", onLoc);
    const navBtn = card.shadowRoot?.querySelector<HTMLButtonElement>("button.mv-hrv-unit-pill");
    expect(navBtn).not.toBeNull();
    navBtn?.click();
    window.removeEventListener("location-changed", onLoc);
    expect(navigated).toBe(true);

    // Chart-sync icon button dispatches CLIMATE_CHART_SELECT_UNIT_EVENT with unitKey.
    let syncedUnit = "";
    const onSync = (ev: Event) => {
      syncedUnit = (ev as CustomEvent<{ unitKey: string }>).detail.unitKey;
    };
    window.addEventListener(CLIMATE_CHART_SELECT_UNIT_EVENT, onSync);
    const chartBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-hrv-chart-btn");
    expect(chartBtn).not.toBeNull();
    chartBtn?.click();
    window.removeEventListener(CLIMATE_CHART_SELECT_UNIT_EVENT, onSync);
    expect(syncedUnit).toBe("slave_2");
  });
});
