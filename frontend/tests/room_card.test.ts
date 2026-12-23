import { afterEach, describe, expect, it, vi } from "vitest";

import { MeltemRoomCard } from "../src/cards/room/room-card.ts";
import {
  clampAirflow,
  co2ChipTone,
  computeAirflowHeadline,
  computeModeBadge,
  computeRoomCardTone,
  computeRoomHeaderIcon,
  computeWriteBadge,
  effectiveTargetPair,
  filterChipTone,
  formatDehumidifyTooltip,
  hrvStatusTooltip,
  presetOptionLabel,
  resolveSplitMode,
  sensorOptionLabel,
} from "../src/cards/room/room-logic.ts";
import { COMMON_UI_I18N, ROOM_CARD_I18N } from "../src/generated/card_i18n.ts";
import type { RoomOverviewPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import { dismissFallbackToast } from "../src/toast.ts";
import type { HomeAssistant } from "../src/types.ts";

defineElementOnce("mv-test-room-card", MeltemRoomCard);

function makeRoomPayload(overrides: Partial<RoomOverviewPayload> = {}): RoomOverviewPayload {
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
    extract_air_temperature: 21.5,
    supply_air_temperature: 19.8,
    outdoor_air_temperature: 6.2,
    exhaust_temperature: 8.4,
    humidity_extract_air: 52,
    humidity_supply_air: 38,
    absolute_humidity_extract_air: 9.8,
    absolute_humidity_supply_air: 6.4,
    dehumidification_possible: true,
    co2_extract_air: 720,
    voc_supply_air: null,
    voc_extract_air: null,
    heat_recovery_efficiency: 86.2,
    heat_recovery_status: "ok",
    heat_recovery_power_w: null,
    heat_recovery_energy_kwh: null,
    heat_loss_power_w: null,
    heat_loss_energy_kwh: null,
    days_until_filter_change: 95,
    filter_change_due: false,
    entities: {
      supply_level: "fan.living_supply",
      extract_level: "fan.living_extract",
      link_airflow: "switch.living_link",
      intensive: "switch.living_intensive",
      preset_mode: "select.living_preset",
      operation_mode: "select.living_mode",
      extract_air_temperature: "sensor.living_room_temp",
      supply_air_temperature: "sensor.living_supply_temp",
      outdoor_air_temperature: "sensor.living_outdoor_temp",
      humidity_extract_air: "sensor.living_rh",
      dehumidification_possible: "binary_sensor.living_dehum",
      co2_extract_air: "sensor.living_co2",
      heat_recovery_efficiency: "sensor.living_hrv",
      days_until_filter_change: "sensor.living_filter_days",
    },
    alerts: [],
    ...overrides,
  };
}

function makeSubHass(
  payload: RoomOverviewPayload,
  callService = vi.fn(async () => {}),
): {
  hass: HomeAssistant;
  push: (next: RoomOverviewPayload) => void;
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
  return {
    hass,
    push: (next) => pushCb?.(next),
    callService,
  };
}

describe("room-logic pure helpers", () => {
  const enRoom = ROOM_CARD_I18N.en;
  const enCommon = COMMON_UI_I18N.en;

  it("clamps airflow, resolves split mode, tones, icons, badges, and headlines", () => {
    expect(clampAirflow(120, 97)).toBe(97);
    expect(clampAirflow(-5, 97)).toBe(0);
    expect(clampAirflow(Number.NaN, 0)).toBe(0);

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

    expect(
      effectiveTargetPair(makeRoomPayload({ supply_level: null, extract_level: null })),
    ).toEqual({ supply: 40, extract: 40 });

    expect(computeRoomCardTone(balanced)).toBe("green");
    expect(computeRoomCardTone(makeRoomPayload({ available: false }))).toBe("red");
    expect(computeRoomCardTone(makeRoomPayload({ frost_protection_active: true }))).toBe("blue");
    expect(computeRoomCardTone(makeRoomPayload({ intensive_active: true }))).toBe("amber");
    expect(computeRoomCardTone(makeRoomPayload({ operation_mode: "co2_control" }))).toBe("green");
    expect(computeRoomCardTone(makeRoomPayload({ supply_level: 0, extract_level: 0 }))).toBe(
      "grey",
    );

    expect(computeRoomHeaderIcon(balanced)).toBe("mdi:fan");
    expect(computeRoomHeaderIcon(makeRoomPayload({ available: false }))).toBe("mdi:fan-alert");
    expect(computeRoomHeaderIcon(makeRoomPayload({ frost_protection_active: true }))).toBe(
      "mdi:snowflake-alert",
    );
    expect(computeRoomHeaderIcon(makeRoomPayload({ intensive_active: true }))).toBe("mdi:fan-plus");
    expect(computeRoomHeaderIcon(makeRoomPayload({ operation_mode: "automatic" }))).toBe(
      "mdi:fan-auto",
    );
    expect(computeRoomHeaderIcon(makeRoomPayload({ supply_level: 0, extract_level: 0 }))).toBe(
      "mdi:fan-off",
    );

    expect(computeModeBadge(makeRoomPayload({ available: false }), enRoom, enCommon).tone).toBe(
      "error",
    );
    expect(
      computeModeBadge(makeRoomPayload({ intensive_active: true }), enRoom, enCommon).label,
    ).toBe("Intensive");
    expect(
      computeModeBadge(makeRoomPayload({ operation_mode: "humidity_control" }), enRoom, enCommon)
        .label,
    ).toBe("Humidity");
    expect(
      computeModeBadge(makeRoomPayload({ operation_mode: "co2_control" }), enRoom, enCommon).label,
    ).toBe("CO₂");
    expect(
      computeModeBadge(makeRoomPayload({ operation_mode: "automatic" }), enRoom, enCommon).label,
    ).toBe("Auto");
    expect(
      computeModeBadge(makeRoomPayload({ operation_mode: "unbalanced" }), enRoom, enCommon).label,
    ).toBe("Unbalanced");
    expect(
      computeModeBadge(makeRoomPayload({ operation_mode: "off" }), enRoom, enCommon).label,
    ).toBe("Off");
    expect(
      computeModeBadge(
        makeRoomPayload({ operation_mode: "manual", supply_level: 0, extract_level: 0 }),
        enRoom,
        enCommon,
      ).label,
    ).toBe("Off");
    expect(
      computeModeBadge(
        makeRoomPayload({ operation_mode: "manual", supply_level: 50, extract_level: 20 }),
        enRoom,
        enCommon,
      ).label,
    ).toBe("Unbalanced");
    expect(computeModeBadge(makeRoomPayload({ preset_mode: "low" }), enRoom, enCommon).label).toBe(
      "Low",
    );
    expect(
      computeModeBadge(makeRoomPayload({ preset_mode: "medium" }), enRoom, enCommon).label,
    ).toBe("Medium");
    expect(computeModeBadge(makeRoomPayload({ preset_mode: "high" }), enRoom, enCommon).label).toBe(
      "High",
    );
    expect(computeModeBadge(makeRoomPayload({ preset_mode: null }), enRoom, enCommon).label).toBe(
      "Balanced",
    );
  });

  it("formats headlines, write badges, thresholds, tooltips, and labels", () => {
    const enRoom = ROOM_CARD_I18N.en;
    const enCommon = COMMON_UI_I18N.en;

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
    expect(
      computeAirflowHeadline(
        makeRoomPayload({ supply_level: 50, extract_level: 35 }),
        { supply: null, extract: null },
        true,
        enCommon,
      ),
    ).toMatchObject({ mode: "split", supplyText: "50 ↑", extractText: "35 ↓" });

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
    expect(filterChipTone(20, false)).toBe("warn");
    expect(filterChipTone(0, true)).toBe("error");

    expect(hrvStatusTooltip("fans_stopped", enRoom)).toContain("stopped");
    expect(hrvStatusTooltip("temperature_spread_too_small", enRoom)).toContain("2 °C");
    expect(hrvStatusTooltip("missing_readings", enRoom)).toContain("Waiting");
    expect(hrvStatusTooltip("ok", enRoom)).toBeNull();

    expect(sensorOptionLabel("humidity_control", enRoom)).toBe("Humidity");
    expect(sensorOptionLabel("co2_control", enRoom)).toBe("CO₂");
    expect(sensorOptionLabel("automatic", enRoom)).toBe("Auto");
    expect(sensorOptionLabel("other", enRoom)).toBe("other");

    expect(presetOptionLabel("low", enRoom)).toBe("Low");
    expect(presetOptionLabel("medium", enRoom)).toBe("Medium");
    expect(presetOptionLabel("high", enRoom)).toBe("High");
    expect(presetOptionLabel("other", enRoom)).toBe("other");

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
});

describe("<meltem-room-card> component interactions", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    dismissFallbackToast();
  });

  it("renders skeleton, error retry, and empty state cleanly", async () => {
    const card = document.createElement("mv-test-room-card") as MeltemRoomCard;
    expect(MeltemRoomCard.getStubConfig().type).toBe("custom:meltem-room-card");
    expect(MeltemRoomCard.getConfigForm()).toHaveProperty("schema");
    card.setConfig({ unit: "slave_2", layout: "compact" });
    expect(card.getCardSize()).toBe(3);
    expect(card.getGridOptions()).toMatchObject({ columns: "full" });
    document.body.appendChild(card);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector("ha-card")?.getAttribute("aria-busy")).toBe("true");

    // WS error renders retry box
    const failHass: HomeAssistant = {
      callWS: vi.fn(async () => {
        throw new Error("gateway down");
      }) as unknown as HomeAssistant["callWS"],
    };
    card.hass = failHass;
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "gateway down",
      );
    });

    // Empty found=false state
    const emptyHass = makeSubHass(makeRoomPayload({ found: false })).hass;
    card.hass = emptyHass;
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });
  });

  it("commits atomic set_airflow once on release, supports split mode, quick modes, intensive, sensor control, and drill-downs", async () => {
    const callService = vi.fn(async () => {});
    const payload = makeRoomPayload({
      alerts: [
        {
          code: "unit_frost",
          severity: "warning",
          title: "Living Room: Frost protection active",
          detail: "One-sided paused",
          unit_key: "slave_2",
          entity_id: "binary_sensor.living_frost",
          navigation_path: "room-slave-2",
        },
      ],
      write_status: "mismatch",
      write_status_detail: "Expected 40, got 30",
    });
    const { hass, push } = makeSubHass(payload, callService);
    const card = document.createElement("mv-test-room-card") as MeltemRoomCard;
    card.setConfig({ unit: "slave_2", layout: "full", navigation_path: "room-slave-2" });
    card.hass = hass;
    expect(card.hass).toBe(hass);
    document.body.appendChild(card);
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-room-name")?.textContent).toBe("Living Room");
    });

    // Preview does NOT call any service; commit calls atomic set_airflow once!
    const slider = card.shadowRoot?.querySelector("mv-airflow-slider") as HTMLElement;
    slider.dispatchEvent(new CustomEvent("airflow-preview", { detail: { value: 65 } }));
    await card.updateComplete;
    expect(callService).not.toHaveBeenCalled();
    expect(card.shadowRoot?.querySelector(".mv-hero-value")?.textContent?.trim()).toBe("65");

    const settle = async (): Promise<void> => {
      await Promise.resolve();
      await Promise.resolve();
      await card.updateComplete;
    };

    slider.dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 65 } }));
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 65, extract_airflow: 65 },
        { device_id: "dev_living" },
      );
    });
    await settle();

    // Toggle Link -> Split syncs link_airflow switch and shows 2 sliders
    const linkBtn = card.shadowRoot?.querySelector(".mv-link-wrap button") as HTMLButtonElement;
    linkBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("switch", "turn_off", {
        entity_id: "switch.living_link",
      });
    });
    await settle();
    const splitSliders = card.shadowRoot?.querySelectorAll("mv-airflow-slider");
    expect(splitSliders?.length).toBe(2);
    splitSliders?.[0].dispatchEvent(new CustomEvent("airflow-preview", { detail: { value: 55 } }));
    splitSliders?.[0].dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 55 } }));
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 55, extract_airflow: 40 },
        { device_id: "dev_living" },
      );
    });
    await settle();
    splitSliders?.[1].dispatchEvent(new CustomEvent("airflow-preview", { detail: { value: 25 } }));
    splitSliders?.[1].dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 25 } }));
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 40, extract_airflow: 25 },
        { device_id: "dev_living" },
      );
    });
    await settle();

    // Quick mode High + Intensive + Sensor control CO₂
    const segButtons = Array.from(
      card.shadowRoot?.querySelectorAll(".mv-seg-btn") ?? [],
    ) as HTMLButtonElement[];
    segButtons.find((b) => b.textContent?.trim() === "High")?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("select", "select_option", {
        entity_id: "select.living_preset",
        option: "high",
      });
    });
    await settle();

    (card.shadowRoot?.querySelector(".mv-intensive-btn") as HTMLButtonElement | null)?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("switch", "turn_on", {
        entity_id: "switch.living_intensive",
      });
    });
    await settle();

    segButtons.find((b) => b.textContent?.trim() === "CO₂")?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("select", "select_option", {
        entity_id: "select.living_mode",
        option: "co2_control",
      });
    });
    await settle();

    // Power off & power on restores remembered airflow
    const powerBtn = card.shadowRoot?.querySelector(".mv-power-btn") as HTMLButtonElement;
    powerBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 0, extract_airflow: 0 },
        { device_id: "dev_living" },
      );
    });
    await settle();

    push(makeRoomPayload({ supply_level: 0, extract_level: 0, airflow_linked: false }));
    await card.updateComplete;
    (card.shadowRoot?.querySelector(".mv-power-btn") as HTMLButtonElement | null)?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 40, extract_airflow: 40 },
        { device_id: "dev_living" },
      );
    });
    await settle();

    // Clickable KPI chip & alert dispatch hass-more-info; nav button navigates
    const moreInfos: string[] = [];
    card.addEventListener("hass-more-info", (ev) => {
      moreInfos.push((ev as CustomEvent<{ entityId: string }>).detail.entityId);
    });
    (card.shadowRoot?.querySelector(".mv-kpi-chip") as HTMLButtonElement | null)?.click();
    push(
      makeRoomPayload({
        intensive_active: true,
        operation_mode: "co2_control",
        write_status: "confirmed",
        filter_change_due: true,
        days_until_filter_change: 0,
        alerts: payload.alerts,
      }),
    );
    await card.updateComplete;
    (card.shadowRoot?.querySelector(".mv-alert-row") as HTMLElement | null)?.click();
    expect(moreInfos).toContain("binary_sensor.living_frost");
    (card.shadowRoot?.querySelector(".mv-room-title-btn") as HTMLButtonElement | null)?.click();
    (card.shadowRoot?.querySelector(".mv-nav-btn") as HTMLButtonElement | null)?.click();

    // Quick mode Off calls set_airflow(0, 0); active intensive turns off; active sensor mode toggles to inactive
    const allSegs = Array.from(
      card.shadowRoot?.querySelectorAll(".mv-seg-btn") ?? [],
    ) as HTMLButtonElement[];
    allSegs.find((b) => b.textContent?.trim() === "Off")?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 0, extract_airflow: 0 },
        { device_id: "dev_living" },
      );
    });
    await settle();
    (card.shadowRoot?.querySelector(".mv-intensive-btn") as HTMLButtonElement | null)?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("switch", "turn_off", {
        entity_id: "switch.living_intensive",
      });
    });
    await settle();
    allSegs.find((b) => b.textContent?.trim() === "CO₂")?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("select", "select_option", {
        entity_id: "select.living_mode",
        option: "inactive",
      });
    });
    await settle();

    // Non-entity chips, headerless compact layout, plain profile without sensor/preset controls
    const plainFanService = vi.fn(async () => {});
    const plainSub = makeSubHass(
      makeRoomPayload({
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
      }),
      plainFanService,
    );
    card.setConfig({
      unit: "slave_3",
      entity: "fan.living_supply",
      layout: "full",
      show_header: false,
      language: "de",
    });
    plainSub.hass.states = {
      "fan.living_supply": { state: "on", last_updated: "2026-12-22T20:00:00Z" },
    };
    card.hass = plainSub.hass;
    await vi.waitFor(() => {
      expect(card.shadowRoot?.textContent).toContain("Geräteautomatik");
    });
    expect(card.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
    const deSlider = card.shadowRoot?.querySelector("mv-airflow-slider") as HTMLElement;
    deSlider.dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 50 } }));
    await vi.waitFor(() => {
      expect(plainFanService).toHaveBeenCalledWith("fan", "set_percentage", {
        entity_id: "fan.living_supply",
        percentage: 50,
      });
      expect(plainFanService).toHaveBeenCalledWith("fan", "set_percentage", {
        entity_id: "fan.living_extract",
        percentage: 50,
      });
    });
    await settle();

    // Unavailable plain unit with zero optional controls/KPIs/footer and failing service toast
    plainFanService.mockRejectedValueOnce(new Error("Modbus busy"));
    card.setConfig({
      unit: "slave_3",
      entity: "fan.living_supply",
      layout: "compact",
      show_header: true,
    });
    await card.updateComplete;
    plainSub.push(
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
          {
            code: "err",
            severity: "error",
            title: "Offline",
            detail: "No response",
            unit_key: "slave_3",
            entity_id: null,
            navigation_path: null,
          },
          {
            code: "info",
            severity: "info",
            title: "Notice",
            detail: "Details",
            unit_key: "slave_3",
            entity_id: null,
            navigation_path: null,
          },
        ],
      }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-kpi-row")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-card-footer")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-hero-value.is-muted")).not.toBeNull();

    // Service error displays toast cleanly
    plainSub.push(
      makeRoomPayload({ device_id: null, entities: { supply_level: "fan.living_supply" } }),
    );
    await card.updateComplete;
    const errSlider = card.shadowRoot?.querySelector("mv-airflow-slider") as HTMLElement | null;
    errSlider?.dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 30 } }));
    await vi.waitFor(() => {
      expect(document.getElementById("mv-fallback-toast")?.textContent).toContain("Modbus busy");
    });
    card.remove();
  });

  it("renders clickable alerts as buttons and rolls back split override on link toggle failure", async () => {
    const card = document.createElement("mv-test-room-card") as MeltemRoomCard;
    card.setConfig({ unit: "slave_2", layout: "full" });
    const sub = makeSubHass(
      makeRoomPayload({
        airflow_linked: true,
        alerts: [
          {
            code: "unit_filter",
            severity: "warning",
            title: "Filter due",
            detail: "Replace filter",
            unit_key: "slave_2",
            entity_id: "binary_sensor.living_filter",
            navigation_path: null,
          },
        ],
      }),
    );
    sub.callService.mockRejectedValueOnce(new Error("link switch failed"));
    card.hass = sub.hass;
    document.body.appendChild(card);

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector("button.mv-alert-row")).not.toBeNull();
    });

    // Link toggle failure rolls back split UI to coupled mode.
    const linkBtn = card.shadowRoot?.querySelector(".mv-link-wrap button") as HTMLButtonElement;
    expect(card.shadowRoot?.querySelectorAll("mv-airflow-slider").length).toBe(1);
    linkBtn.click();
    await vi.waitFor(() => {
      expect(sub.callService).toHaveBeenCalledWith("switch", "turn_off", {
        entity_id: "switch.living_link",
      });
    });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll("mv-airflow-slider").length).toBe(1);
    });
    card.remove();
  });

  it("renders single-option sensor control as a toggle and puts compact split balance in status strip", async () => {
    const callService = vi.fn(async () => {});
    const sub = makeSubHass(
      makeRoomPayload({
        profile: "s_f",
        sensor_control_options: ["humidity_control"],
        operation_mode: "humidity_control",
        level_source: "measured",
        airflow_linked: false,
        supply_level: 30,
        extract_level: 35,
      }),
      callService,
    );
    const card = document.createElement("mv-test-room-card") as MeltemRoomCard;
    card.setConfig({ unit: "slave_3", layout: "compact", show_profile_badge: false });
    card.hass = sub.hass;
    document.body.appendChild(card);

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-sensor-toggle")).not.toBeNull();
    });
    expect(card.shadowRoot?.querySelector(".mv-status-strip")?.textContent).toContain("Balance");
    expect(card.shadowRoot?.querySelector(".mv-room-profile")).toBeNull();
    // Clicking active Humidity toggle returns unit to inactive (manual)
    (card.shadowRoot?.querySelector(".mv-sensor-toggle") as HTMLButtonElement | null)?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("select", "select_option", {
        entity_id: "select.living_mode",
        option: "inactive",
      });
    });

    // show_kpis=false omits duplicated thermal/humidity KPIs while preserving VOC if present
    card.setConfig({ unit: "slave_3", layout: "full", show_kpis: false });
    sub.push(
      makeRoomPayload({
        operation_mode: "humidity_control",
        level_source: "measured",
        supports_voc: true,
        voc_supply_air: 310,
      }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-kpi-row")?.textContent).toContain("310 ppm");
    expect(card.shadowRoot?.querySelector(".mv-kpi-row")?.textContent).not.toContain("21.5");
    // Dragging slider in sensor-controlled mode shows manual override preview pill
    const autoSlider = card.shadowRoot?.querySelector("mv-airflow-slider") as HTMLElement;
    autoSlider.dispatchEvent(new CustomEvent("airflow-preview", { detail: { value: 50 } }));
    await card.updateComplete;
    expect(card.shadowRoot?.textContent).toContain("Manual");
    card.remove();
  });
});
