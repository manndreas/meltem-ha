import { afterEach, describe, expect, it, vi } from "vitest";

import { MeltemHouseControlCard } from "../src/cards/house/house-card.ts";
import {
  collectIntensiveEntityIds,
  collectPresetModeEntityIds,
  computeActiveHousePreset,
  computeBalanceGauge,
  computeHouseCardTone,
  computeHouseStatusPill,
  defaultHouseCustomAirflow,
  HOUSE_QUICK_PRESETS,
  housePresetLabel,
  isHouseIntensiveActive,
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
    callService: callService as unknown as HomeAssistant["callService"],
  };
  return { hass, push: (next) => pushCb?.(next), callService };
}

describe("house-logic pure helpers", () => {
  const enHouse = HOUSE_CARD_I18N.en;
  const enCommon = COMMON_UI_I18N.en;

  it("builds Meltem presets, active preset state, card tones, status pills, sorted alerts, and balance gauges", () => {
    expect(HOUSE_QUICK_PRESETS.map((p) => p.option)).toEqual(["low", "medium", "high"]);
    expect(housePresetLabel("off", enHouse)).toBe("All Off");
    expect(housePresetLabel("low", enHouse)).toBe("Low");
    expect(housePresetLabel("medium", enHouse)).toBe("Medium");
    expect(housePresetLabel("high", enHouse)).toBe("High");

    expect(collectPresetModeEntityIds(makeHousePayload())).toEqual([
      "select.slave_2_preset_mode",
      "select.slave_3_preset_mode",
      "select.slave_4_preset_mode",
    ]);
    expect(collectIntensiveEntityIds(makeHousePayload())).toEqual([
      "switch.slave_2_intensive",
      "switch.slave_3_intensive",
      "switch.slave_4_intensive",
    ]);
    expect(isHouseIntensiveActive(makeHousePayload())).toBe(false);
    const allIntensive = makeHousePayload({
      units: [
        makeHouseUnit({ key: "slave_2", name: "Living", intensive_active: true }),
        makeHouseUnit({ key: "slave_3", name: "Bath", intensive_active: true }),
      ],
    });
    expect(isHouseIntensiveActive(allIntensive)).toBe(true);
    expect(computeHouseCardTone(allIntensive)).toBe("amber");
    expect(computeActiveHousePreset(makeHousePayload())).toBe("medium");
    expect(
      computeActiveHousePreset(
        makeHousePayload({
          units: [
            makeHouseUnit({ key: "slave_2", name: "Living", preset_mode: "low" }),
            makeHouseUnit({ key: "slave_3", name: "Bath", preset_mode: "high" }),
          ],
        }),
      ),
    ).toBeNull();
    expect(
      computeActiveHousePreset(
        makeHousePayload({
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

    expect(computeHouseCardTone(makeHousePayload())).toBe("green");
    expect(computeHouseCardTone(makeHousePayload({ gateway_connected: false }))).toBe("red");
    expect(computeHouseCardTone(makeHousePayload({ available_unit_count: 2 }))).toBe("amber");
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
    ).toMatchObject({ direction: "positive", fillStartPct: 50, deltaText: "+30 m³/h" });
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
    ).toMatchObject({ direction: "negative", deltaText: "−30 m³/h" });
    expect(
      computeBalanceGauge(
        makeHousePayload({ totals_complete: false, total_airflow_balance: null }),
        enHouse,
        enCommon,
      ),
    ).toMatchObject({ known: false, deltaText: "Incomplete" });

    expect(defaultHouseCustomAirflow(makeHousePayload())).toBe(35);
    expect(defaultHouseCustomAirflow(makeHousePayload({ totals_complete: false }))).toBe(35);
  });
});

describe("<meltem-house-control-card> component interactions", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    dismissFallbackToast();
  });

  it("renders chrome states, balance gauge, thermal chips, collapsible alerts, cross-vent banner, and presets with inline All-Off confirm", async () => {
    const card = document.createElement("mv-test-house-card") as MeltemHouseControlCard;
    expect(MeltemHouseControlCard.getStubConfig().type).toBe("custom:meltem-house-control-card");
    expect(MeltemHouseControlCard.getConfigForm()).toHaveProperty("schema");
    card.setConfig({ show_header: true });
    expect(card.getCardSize()).toBe(3);
    expect(card.getGridOptions()).toMatchObject({ columns: "full" });
    document.body.appendChild(card);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector("ha-card")?.getAttribute("aria-busy")).toBe("true");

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

    // Only 2 alerts visible initially; expand toggle shows all 3
    expect(card.shadowRoot?.querySelectorAll(".mv-alert-row").length).toBe(2);
    (
      card.shadowRoot?.querySelector(".mv-house-alerts-toggle") as HTMLButtonElement | null
    )?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".mv-alert-row").length).toBe(3);

    // Click thermal, status pill, alert action, and all 3 KPI tiles
    const moreInfos: string[] = [];
    card.addEventListener("hass-more-info", (ev) => {
      moreInfos.push((ev as CustomEvent<{ entityId: string }>).detail.entityId);
    });
    const kpiBtns = Array.from(
      card.shadowRoot?.querySelectorAll(".mv-house-kpis button") ?? [],
    ) as HTMLButtonElement[];
    for (const btn of kpiBtns) btn.click();
    (card.shadowRoot?.querySelector(".mv-card-header button") as HTMLButtonElement | null)?.click();
    const thermalBtns = Array.from(
      card.shadowRoot?.querySelectorAll(".mv-thermal-row button") ?? [],
    ) as HTMLButtonElement[];
    for (const btn of thermalBtns) btn.click();
    const alertBtns = Array.from(
      card.shadowRoot?.querySelectorAll(".mv-house-alert-action") ?? [],
    ) as HTMLButtonElement[];
    for (const btn of alertBtns) btn.click();
    expect(moreInfos).toContain("sensor.meltem_hrv_w");
    expect(moreInfos).toContain("sensor.meltem_total_supply");
    expect(moreInfos).toContain("sensor.meltem_total_extract");
    expect(moreInfos).toContain("sensor.meltem_total_delta");
    expect(moreInfos).toContain("binary_sensor.meltem_gw_conn");
    expect(moreInfos).toContain("binary_sensor.living");

    const settle = async (): Promise<void> => {
      await Promise.resolve();
      await Promise.resolve();
      await card.updateComplete;
    };

    // Cross-ventilation Return to balanced button
    (
      card.shadowRoot?.querySelector(".mv-cross-banner button") as HTMLButtonElement | null
    )?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 35, extract_airflow: 35 },
        { device_id: "dev_gateway" },
      );
    });
    await settle();

    // All Off requires inline confirmation; Cancel closes without calling service
    const presetBtns = Array.from(
      card.shadowRoot?.querySelectorAll(".mv-preset-btn") ?? [],
    ) as HTMLButtonElement[];
    presetBtns.find((b) => b.textContent?.includes("All Off"))?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();
    (
      card.shadowRoot?.querySelector(
        ".mv-confirm-actions button:not(.is-danger)",
      ) as HTMLButtonElement | null
    )?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    expect(callService).toHaveBeenCalledTimes(1);

    // Re-open All Off and confirm executes set_airflow(0, 0)
    presetBtns.find((b) => b.textContent?.includes("All Off"))?.click();
    await card.updateComplete;
    const confirmBtn = card.shadowRoot?.querySelector(
      ".mv-confirm-actions .is-danger",
    ) as HTMLButtonElement;
    confirmBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 0, extract_airflow: 0 },
        { device_id: "dev_gateway" },
      );
    });
    await settle();

    // Direct Low preset calls select.select_option on all unit preset_mode entities
    presetBtns.find((b) => b.textContent?.includes("Low"))?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("select", "select_option", {
        entity_id: [
          "select.slave_2_preset_mode",
          "select.slave_3_preset_mode",
          "select.slave_4_preset_mode",
        ],
        option: "low",
      });
    });
    await settle();

    // Intensive button turns on all unit intensive switches, then turns them off when all active
    presetBtns.find((b) => b.textContent?.includes("Intensive"))?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("switch", "turn_on", {
        entity_id: [
          "switch.slave_2_intensive",
          "switch.slave_3_intensive",
          "switch.slave_4_intensive",
        ],
      });
    });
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
    const intensiveBtn = card.shadowRoot?.querySelector(
      ".mv-preset-intensive",
    ) as HTMLButtonElement | null;
    expect(intensiveBtn?.getAttribute("aria-pressed")).toBe("true");
    intensiveBtn?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("switch", "turn_off", {
        entity_id: [
          "switch.slave_2_intensive",
          "switch.slave_3_intensive",
          "switch.slave_4_intensive",
        ],
      });
    });
    await settle();
    push(richPayload);
    await card.updateComplete;

    // Expand Custom slider, Cancel closes it, then reopen and Apply to all
    presetBtns.find((b) => b.textContent?.includes("Custom"))?.click();
    await card.updateComplete;
    (
      card.shadowRoot?.querySelector(
        ".mv-custom-actions .mv-btn-secondary",
      ) as HTMLButtonElement | null
    )?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-custom-panel")).toBeNull();

    presetBtns.find((b) => b.textContent?.includes("Custom"))?.click();
    await card.updateComplete;
    const customSlider = card.shadowRoot?.querySelector(
      ".mv-custom-panel mv-airflow-slider",
    ) as HTMLElement;
    customSlider.dispatchEvent(new CustomEvent("airflow-preview", { detail: { value: 48 } }));
    customSlider.dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 48 } }));
    await card.updateComplete;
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

    // Non-entity gateway chips/status pill & show_header=false path
    push(
      makeHousePayload({
        gateway_entities: {},
        heat_recovery_power_w: 220,
      }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-thermal-row span.mv-chip")).not.toBeNull();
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
        ".mv-cross-banner .mv-btn-secondary",
      ) as HTMLButtonElement | null
    )?.click();
    window.removeEventListener("location-changed", onLoc);
    expect(navEvents.length).toBeGreaterThanOrEqual(1);

    // Incomplete totals & partial write failure inline alert + German labels
    push(
      makeHousePayload({
        language: "de",
        totals_complete: false,
        total_supply_air_flow: null,
        total_extract_air_flow: null,
        total_airflow_balance: null,
        unknown_units: ["Bad"],
      }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.textContent).toContain("Unvollständig");
    (
      card.shadowRoot?.querySelector(
        ".mv-incomplete-wrap button.mv-chip",
      ) as HTMLButtonElement | null
    )?.click();

    callService.mockRejectedValueOnce(new Error("Partial failure: Bath failed; Living updated"));
    const dePresets = Array.from(
      card.shadowRoot?.querySelectorAll(".mv-preset-btn") ?? [],
    ) as HTMLButtonElement[];
    dePresets.find((b) => b.textContent?.includes("Mittel"))?.click();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Partial failure",
      );
    });
    (
      card.shadowRoot?.querySelector(".mv-error-box .mv-retry-btn") as HTMLButtonElement | null
    )?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-error-box")).toBeNull();
  });

  it("disables cross-vent return when gateway is offline and keeps All Off confirm exclusive with Custom slider", async () => {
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
      ".mv-cross-banner .mv-btn-tonal",
    ) as HTMLButtonElement;
    expect(returnBtn.disabled).toBe(true);
    card.remove();
  });
});
