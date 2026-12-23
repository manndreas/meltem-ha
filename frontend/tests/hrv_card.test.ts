import { afterEach, describe, expect, it, vi } from "vitest";

import { MeltemHeatRecoveryCard } from "../src/cards/hrv/hrv-card.ts";
import {
  buildSchematicAriaLabel,
  computeDehumidifyDelta,
  computeHrvCardTone,
  computeHrvFlowMode,
  computeTempGain,
  flowAnimationDurationSeconds,
  formatSignedMoisture,
  formatSignedTemp,
  hrvExplanationText,
  hrvFlowModeBadge,
  schematicAirflows,
} from "../src/cards/hrv/hrv-logic.ts";
import { COMMON_UI_I18N, HRV_CARD_I18N } from "../src/generated/card_i18n.ts";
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
    slave: 2,
    name: "Living Room",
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
    operation_mode: "manual",
    preset_mode: "medium",
    intensive_active: false,
    frost_protection_active: false,
    data_health_stale: false,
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
      outdoor_air_temperature: "sensor.living_outdoor",
      supply_air_temperature: "sensor.living_supply_temp",
      extract_air_temperature: "sensor.living_extract_temp",
      exhaust_temperature: "sensor.living_exhaust_temp",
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
  let pushCb: ((p: unknown) => void) | null = null;
  const hass: HomeAssistant = {
    language: payload.language,
    states: {},
    connection: {
      subscribeMessage: vi.fn(async (cb) => {
        pushCb = cb as (p: unknown) => void;
        pushCb(payload);
        return () => {};
      }),
    },
    callWS: vi.fn(async () => payload) as unknown as HomeAssistant["callWS"],
  };
  return { hass, push: (next) => pushCb?.(next) };
}

describe("hrv-logic pure helpers", () => {
  it("classifies flow modes, badge styles, animation durations, and card tones", () => {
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
    expect(
      computeHrvFlowMode(
        makeHrvRoomPayload({
          supply_measured: null,
          extract_measured: null,
          supply_level: null,
          extract_level: null,
        }),
      ),
    ).toBe("unavailable");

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
    expect(flowAnimationDurationSeconds(0, 100)).toBeNull();
    expect(flowAnimationDurationSeconds(null, 100)).toBeNull();
    const slow = flowAnimationDurationSeconds(20, 100) as number;
    const fast = flowAnimationDurationSeconds(80, 100) as number;
    expect(slow).toBeGreaterThan(fast);

    expect(computeHrvCardTone(makeHrvRoomPayload())).toBe("green");
    expect(computeHrvCardTone(makeHrvRoomPayload({ heat_recovery_efficiency: 60 }))).toBe("blue");
    expect(computeHrvCardTone(makeHrvRoomPayload({ heat_recovery_efficiency: null }))).toBe("blue");
    expect(computeHrvCardTone(makeHrvRoomPayload({ frost_protection_active: true }))).toBe("amber");
    expect(
      computeHrvCardTone(makeHrvRoomPayload({ supply_measured: 0, extract_measured: 0 })),
    ).toBe("grey");
    expect(computeHrvCardTone(makeHrvRoomPayload({ available: false }))).toBe("grey");
  });

  it("computes ΔT gain, dehumidification margin, status tooltips, and aria labels", () => {
    const en = HRV_CARD_I18N.en;
    expect(computeTempGain(makeHrvRoomPayload())).toBe(15.1);
    expect(computeTempGain(makeHrvRoomPayload({ supply_measured: 0 }))).toBeNull();
    expect(computeTempGain(makeHrvRoomPayload({ available: false }))).toBeNull();
    expect(computeTempGain(makeHrvRoomPayload({ outdoor_air_temperature: null }))).toBeNull();

    expect(computeDehumidifyDelta(makeHrvRoomPayload())).toBe(-3.5);
    expect(computeDehumidifyDelta(makeHrvRoomPayload({ available: false }))).toBeNull();

    expect(formatSignedTemp(15.1, "de")).toBe("+15,1 °C");
    expect(formatSignedTemp(-2.4, "en")).toBe("−2.4 °C");
    expect(formatSignedTemp(0, "en")).toBe("0.0 °C");
    expect(formatSignedMoisture(-3.5, "de")).toBe("−3,5");
    expect(formatSignedMoisture(1.2, "en")).toBe("+1.2");

    expect(hrvExplanationText("ok", en)).toBe(en.status_ok);
    expect(hrvExplanationText("fans_stopped", en)).toBe(en.status_fans_stopped);
    expect(hrvExplanationText("temperature_spread_too_small", en)).toBe(en.status_spread_small);
    expect(hrvExplanationText("missing_readings", en)).toBe(en.status_missing);

    const aria = buildSchematicAriaLabel(makeHrvRoomPayload(), en, "en");
    expect(aria).toContain("4.5 °C");
    expect(aria).toContain("87 %");
  });
});

describe("MeltemHeatRecoveryCard DOM rendering & interactions", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("handles error/retry, unit not found, and plain-profile unsupported states", async () => {
    const card = document.createElement("mv-test-hrv-card") as MeltemHeatRecoveryCard;
    expect(MeltemHeatRecoveryCard.getStubConfig().type).toBe("custom:meltem-heat-recovery-card");
    expect(MeltemHeatRecoveryCard.getConfigForm()).toBeDefined();
    expect(card.getCardSize()).toBe(4);
    expect(card.getGridOptions()).toEqual({ columns: "full", rows: "auto" });

    card.setConfig({ unit: "slave_4" });
    document.body.appendChild(card);

    let step = 0;
    card.hass = {
      language: "en",
      callWS: vi.fn(async () => {
        step += 1;
        if (step === 1) throw new Error("timeout");
        if (step === 2) return makeHrvRoomPayload({ found: false });
        return makeHrvRoomPayload({ supports_hrv: false });
      }) as unknown as HomeAssistant["callWS"],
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

  it("renders 4-airstream SVG schematic, animates active ducts, dispatches more-info, and shows opt-in thermal KPIs", async () => {
    const card = document.createElement("mv-test-hrv-card") as MeltemHeatRecoveryCard;
    card.setConfig({ unit: "slave_2", show_header: true });
    const { hass, push } = makeSubHass(makeHrvRoomPayload());
    card.hass = hass;
    expect(card.hass).toBe(hass);
    document.body.appendChild(card);

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-hrv-schematic")).not.toBeNull();
    });
    await card.updateComplete;

    // Both streams animate while balanced; schematic uses role="group" so buttons stay accessible.
    expect(card.shadowRoot?.querySelector(".mv-hrv-schematic")?.getAttribute("role")).toBe("group");
    expect(card.shadowRoot?.querySelector(".mv-hrv-svg")?.getAttribute("role")).toBe("img");
    expect(card.shadowRoot?.querySelector(".mv-hrv-stream-flow.is-supply")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-stream-flow.is-extract")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-core-val")?.textContent).toBe("87%");
    // Only 2 default KPI tiles when opt-in thermal sensors are null
    expect(card.shadowRoot?.querySelectorAll(".mv-hrv-kpis .mv-kpi-tile").length).toBe(2);

    // Click Outdoor node, Core HRV badge, ΔT tile, and Dehumidification button -> hass-more-info
    const seen: string[] = [];
    card.addEventListener("hass-more-info", (ev) => {
      seen.push((ev as CustomEvent<{ entityId: string }>).detail.entityId);
    });
    (card.shadowRoot?.querySelector(".mv-hrv-node-outdoor") as HTMLButtonElement | null)?.click();
    (card.shadowRoot?.querySelector(".mv-hrv-core-btn") as HTMLButtonElement | null)?.click();
    (
      card.shadowRoot?.querySelector(".mv-hrv-kpis button.mv-kpi-tile") as HTMLButtonElement | null
    )?.click();
    (card.shadowRoot?.querySelector(".mv-hrv-kpi-row button") as HTMLButtonElement | null)?.click();
    expect(seen).toEqual([
      "sensor.living_outdoor",
      "sensor.living_hrv",
      "sensor.living_supply_temp",
      "binary_sensor.living_dehum",
    ]);
    // Side orientation labels & positive dehumidification accent are rendered
    expect(card.shadowRoot?.querySelector(".mv-hrv-side-outside")?.textContent).toContain(
      "Outside",
    );
    expect(card.shadowRoot?.querySelector(".mv-hrv-side-room")?.textContent).toContain("Room");
    expect(card.shadowRoot?.querySelector(".mv-kpi-tile.is-dehum-yes")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-unit-pill")).not.toBeNull();

    // One-sided cross-ventilation (supply only) + frost protection + opt-in thermal power/energy
    push(
      makeHrvRoomPayload({
        language: "de",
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
          heat_loss_energy: "sensor.living_loss_kwh",
        },
      }),
    );
    await card.updateComplete;

    expect(card.shadowRoot?.querySelector(".mv-hrv-stream-flow.is-supply")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-stream-flow.is-extract")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-alert-row.sev-warning")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-core-val")?.textContent).toBe("—");
    // Opt-in thermal tiles rendered (power+energy for recovery, energy-only for loss)
    expect(card.shadowRoot?.querySelectorAll(".mv-hrv-kpis .mv-kpi-tile").length).toBe(4);
    expect(card.shadowRoot?.textContent).toContain("215 W");
    expect(card.shadowRoot?.textContent).toContain("14,2 kWh");
    expect(card.shadowRoot?.textContent).toContain("2,8 kWh");
    expect(card.shadowRoot?.textContent).toContain("Nicht möglich");

    // Click opt-in recovery & loss KPI tiles
    const kpiButtons = Array.from(
      card.shadowRoot?.querySelectorAll(".mv-hrv-kpis button.mv-kpi-tile") ?? [],
    ) as HTMLButtonElement[];
    for (const btn of kpiButtons) {
      if (!btn.disabled) btn.click();
    }
    expect(seen).toContain("sensor.living_hrv_w");
    expect(seen).toContain("sensor.living_loss_kwh");

    // show_unit_badge=false hides redundant unit pill while keeping header
    card.setConfig({ unit: "slave_2", show_header: true, show_unit_badge: false });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-card-header")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hrv-unit-pill")).toBeNull();

    // show_header=false path
    card.setConfig({ unit: "slave_2", show_header: false });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
    expect(
      computeTempGain(
        makeHrvRoomPayload({
          supply_measured: null,
          supply_level: null,
        }),
      ),
    ).toBeNull();
  });

  it("switches to the vertical-entry narrow hexagonal SVG when ResizeObserver reports <= 420px", async () => {
    const callbacks: ResizeObserverCallback[] = [];
    const disconnect = vi.fn();
    class FakeResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        callbacks.push(cb);
      }
      observe(): void {}
      unobserve(): void {}
      disconnect = disconnect;
    }
    vi.stubGlobal("ResizeObserver", FakeResizeObserver);
    try {
      const card = document.createElement("mv-test-hrv-card") as MeltemHeatRecoveryCard;
      card.setConfig({ unit: "slave_2" });
      const { hass, push } = makeSubHass(makeHrvRoomPayload());
      card.hass = hass;
      document.body.appendChild(card);

      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".mv-hrv-svg")).not.toBeNull();
      });
      expect(card.shadowRoot?.querySelector(".mv-hrv-svg")?.getAttribute("viewBox")).toBe(
        "0 0 180 132",
      );

      // Simulate narrow mobile width (344px)
      expect(callbacks.length).toBe(1);
      const notify = callbacks[0];
      notify([{ contentRect: { width: 344 } } as ResizeObserverEntry], {} as ResizeObserver);
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(".mv-hrv-svg.is-narrow")?.getAttribute("viewBox")).toBe(
        "0 0 260 96",
      );
      expect(card.shadowRoot?.querySelectorAll(".mv-hrv-stream-flow").length).toBe(2);

      // Narrow stopped state (zero animated stream paths)
      push(makeHrvRoomPayload({ supply_measured: 0, extract_measured: 0 }));
      await card.updateComplete;
      expect(card.shadowRoot?.querySelectorAll(".mv-hrv-stream-flow").length).toBe(0);

      // Zero-width entry is ignored
      notify([{ contentRect: { width: 0 } } as ResizeObserverEntry], {} as ResizeObserver);
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(".mv-hrv-svg.is-narrow")).not.toBeNull();

      card.remove();
      expect(disconnect).toHaveBeenCalledOnce();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
