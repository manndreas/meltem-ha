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
  computeRoomHeaderIcon,
  computeTileAlert,
  computeWriteBadge,
  coupledSliderValue,
  effectiveTargetPair,
  filterChipTone,
  formatDehumidifyTooltip,
  hrvStatusTooltip,
  isRoomStopped,
  isTransientWriteStatus,
  loadRememberedAirflow,
  presetOptionIcon,
  presetOptionLabel,
  resolveRoomKpiMode,
  resolveRoomLayout,
  resolveSplitMode,
  saveRememberedAirflow,
  sensorOptionIcon,
  sensorOptionLabel,
} from "../src/cards/room/room-logic.ts";
import {
  co2ChipTone,
  isSensorControlledOperationMode as isSensorControlledMode,
} from "../src/cards/shared.ts";
import { COMMON_UI_I18N } from "../src/generated/i18n/common.ts";
import { ROOM_CARD_I18N } from "../src/generated/i18n/room.ts";
import { defineElementOnce } from "../src/registry.ts";
import { makeRoomPayload } from "./helpers/fixtures.ts";
import { captureEvents, makeMockHass, makeSubHass, mountCard, settle } from "./helpers/hass.ts";

defineElementOnce("mv-test-room-card", MeltemRoomCard);

describe("room-logic pure helpers", () => {
  const enRoom = ROOM_CARD_I18N.en;
  const enCommon = COMMON_UI_I18N.en;

  it("clamps airflow, resolves split mode, rounds percentages, and derives card tones and icons", () => {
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
    ).toEqual({ supply: 40, extract: 40, known: true });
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
    expect(coupledSliderValue({ supply: 0, extract: 50, known: true })).toBe(25);
    expect(coupledSliderValue({ supply: null, extract: 35, known: false })).toBe(35);
    expect(coupledSliderValue({ supply: null, extract: null, known: false })).toBe(0);

    // Every value 0..97 (M-WRG-S) and 0..100 (M-WRG-II) round-trips HA percentage_to_ranged_value cleanly.
    for (const max of [97, 100]) {
      for (let v = 0; v <= max; v++) {
        const pct = airflowToFanPercentage(v, max);
        const decoded = pct > 0 ? Math.ceil((pct * max) / 100) : 0;
        expect(decoded).toBe(v);
      }
    }

    // Sensor-controlled at 0 m³/h and unknown (null) airflow are NOT stopped.
    expect(isSensorControlledMode("co2_control")).toBe(true);
    expect(isSensorControlledMode("manual")).toBe(false);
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
    expect(
      computeRoomCardTone(
        makeRoomPayload({ operation_mode: "co2_control", supply_level: 0, extract_level: 0 }),
      ),
    ).toBe("green");
    expect(sensorOptionIcon("humidity_control")).toBe("mdi:water-percent");
    expect(sensorOptionIcon("co2_control")).toBe("mdi:molecule-co2");
    expect(sensorOptionIcon("automatic")).toBe("mdi:fan-auto");
    expect(sensorOptionIcon("custom")).toBe("mdi:tune-variant");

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
  });

  it("computes mode badges, KPI mode resolution, remembered airflow, and measured divergence text", () => {
    expect(
      computeModeBadge(
        makeRoomPayload({
          operation_mode: "manual",
          supply_level: null,
          extract_level: null,
          supply_measured: null,
          extract_measured: null,
        }),
        enRoom,
        enCommon,
      ).label,
    ).toBe("Unknown");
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
      "Manual",
    );
    expect(
      computeModeBadge(makeRoomPayload({ preset_mode: "medium" }), enRoom, enCommon).label,
    ).toBe("Manual");
    expect(computeModeBadge(makeRoomPayload({ preset_mode: "high" }), enRoom, enCommon).label).toBe(
      "Manual",
    );
    expect(computeModeBadge(makeRoomPayload({ preset_mode: null }), enRoom, enCommon).label).toBe(
      "Manual",
    );

    // KPI mode resolution & localStorage persistence helpers
    expect(resolveRoomKpiMode({})).toBe("all");
    expect(resolveRoomKpiMode({ show_kpis: false })).toBe("none");
    expect(resolveRoomKpiMode({ kpi_mode: "overview", show_kpis: false })).toBe("overview");
    expect(resolveRoomKpiMode({ kpi_mode: "air_quality", show_kpis: false })).toBe("air_quality");
    expect(resolveRoomKpiMode({ kpi_mode: "none" })).toBe("none");
    expect(resolveRoomKpiMode({ kpi_mode: "all" })).toBe("all");

    localStorage.clear();
    expect(loadRememberedAirflow("slave_99", 97)).toBe(40);
    saveRememberedAirflow("slave_99", 25, 97);
    expect(loadRememberedAirflow("slave_99", 97)).toBe(25);
    saveRememberedAirflow("slave_99", 0, 97);
    expect(loadRememberedAirflow("slave_99", 97)).toBe(25);
    localStorage.setItem("meltem_room_last_airflow:slave_bad", "not-a-number");
    expect(loadRememberedAirflow("slave_bad", 97)).toBe(40);
    expect(loadRememberedAirflow(null, 97)).toBe(40);
    localStorage.clear();

    // Transient write status, preset icons, and measured-vs-target divergence helper
    expect(isTransientWriteStatus("pending")).toBe(true);
    expect(isTransientWriteStatus("confirmed")).toBe(true);
    expect(isTransientWriteStatus("mismatch")).toBe(false);
    expect(isTransientWriteStatus(null)).toBe(false);

    expect(presetOptionIcon("low")).toBe("mdi:fan-speed-1");
    expect(presetOptionIcon("medium")).toBe("mdi:fan-speed-2");
    expect(presetOptionIcon("high")).toBe("mdi:fan-speed-3");
    expect(presetOptionIcon("other")).toBe("mdi:fan");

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

    expect(hrvStatusTooltip("fans_stopped", enRoom, enCommon)).toContain("stopped");
    expect(hrvStatusTooltip("temperature_spread_too_small", enRoom, enCommon)).toContain("2 °C");
    expect(hrvStatusTooltip("missing_readings", enRoom, enCommon)).toContain("Waiting");
    expect(hrvStatusTooltip("ok", enRoom, enCommon)).toBeNull();

    expect(sensorOptionLabel("humidity_control", enCommon)).toBe("Humidity");
    expect(sensorOptionLabel("co2_control", enCommon)).toBe("CO₂");
    expect(sensorOptionLabel("automatic", enCommon)).toBe("Auto");
    expect(sensorOptionLabel("other", enCommon)).toBe("other");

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

  it("resolves tile layout, tile alerts, and max-3 tile KPIs", () => {
    const enRoom = ROOM_CARD_I18N.en;
    const enCommon = COMMON_UI_I18N.en;

    expect(resolveRoomLayout({})).toBe("full");
    expect(resolveRoomLayout({ layout: "compact" })).toBe("compact");
    expect(resolveRoomLayout({ layout: "tile" })).toBe("tile");

    // No alerts / healthy filter -> null tile alert.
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

    // Backend unit_filter alert is NOT duplicated by filter_change_due check; error beats warn/info.
    const multiAlert = computeTileAlert(
      makeRoomPayload({
        filter_change_due: true,
        days_until_filter_change: 0,
        write_status: "failed",
        write_status_detail: "timeout",
        alerts: [
          {
            code: "unit_info",
            severity: "info",
            title: "Notice",
            detail: "Info",
            unit_key: "slave_2",
            entity_id: null,
            navigation_path: null,
          },
          {
            code: "unit_frost",
            severity: "warning",
            title: "Frost active",
            detail: "Paused",
            unit_key: "slave_2",
            entity_id: "binary_sensor.living_frost",
            navigation_path: null,
          },
          {
            code: "unit_filter",
            severity: "warning",
            title: "Filter due",
            detail: "Replace",
            unit_key: "slave_2",
            entity_id: "binary_sensor.living_filter",
            navigation_path: null,
          },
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
    expect(multiAlert?.label).toContain("Command failed: timeout");

    // Direct error alert + mismatch write status + fallback entityId.
    const errAlert = computeTileAlert(
      makeRoomPayload({
        write_status: "mismatch",
        write_status_detail: null,
        entities: { extract_level: "fan.living_extract" },
        alerts: [
          {
            code: "unit_error",
            severity: "error",
            title: "Device error",
            detail: "Fault",
            unit_key: "slave_2",
            entity_id: null,
            navigation_path: null,
          },
          {
            code: "other_warn",
            severity: "warning",
            title: "Warn",
            detail: "W",
            unit_key: "slave_2",
            entity_id: "sensor.warn",
            navigation_path: null,
          },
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

    // Standalone filter_change_due without unit_filter alert surfaces error filter icon.
    const dueNoAlert = computeTileAlert(
      makeRoomPayload({
        filter_change_due: true,
        days_until_filter_change: 0,
        entities: { filter_change_due: "binary_sensor.living_filter" },
      }),
      enRoom,
      enCommon,
      null,
    );
    expect(dueNoAlert).toMatchObject({
      severity: "error",
      icon: "mdi:air-filter",
      entityId: "binary_sensor.living_filter",
    });

    // Tile KPI selection: max 3 core KPIs, honors kpiMode, CO₂ preferred over VOC, German formatting.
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

describe("<meltem-room-card> component interactions", () => {
  it("renders skeleton, error retry, and empty state cleanly", async () => {
    const card = mountCard<MeltemRoomCard>("mv-test-room-card", {
      unit: "slave_2",
      layout: "compact",
    });
    expect(card.getCardSize()).toBe(3);
    expect(card.getGridOptions()).toMatchObject({ columns: "full" });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector("ha-card")?.classList.contains("is-chrome-state")).toBe(
      true,
    );
    expect(card.shadowRoot?.querySelector("ha-card")?.hasAttribute("aria-busy")).toBe(false);
    expect(card.shadowRoot?.querySelector(".mv-skeleton")?.getAttribute("aria-busy")).toBe("true");

    // WS error renders retry box
    card.hass = makeMockHass({
      callWS: async () => {
        throw new Error("gateway down");
      },
    });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "gateway down",
      );
    });

    // Empty found=false state
    card.hass = makeSubHass(makeRoomPayload({ found: false })).hass;
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
    });
  });

  it("commits atomic set_airflow once on release and supports coupled/split mode switching", async () => {
    const callService = vi.fn(async () => {});
    const { hass } = makeSubHass(
      makeRoomPayload({
        write_status: "mismatch",
        write_status_detail: "Expected 40, got 30",
      }),
      { callService },
    );
    const card = mountCard<MeltemRoomCard>(
      "mv-test-room-card",
      { unit: "slave_2", layout: "full", navigation_path: "room-slave-2" },
      hass,
    );
    expect(card.hass).toBe(hass);
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-room-name")?.textContent).toBe("Living Room");
    });

    // Preview does NOT call any service; commit calls atomic set_airflow once!
    const slider = card.shadowRoot?.querySelector("mv-airflow-slider") as HTMLElement;
    slider.dispatchEvent(new CustomEvent("airflow-preview", { detail: { value: 65 } }));
    await card.updateComplete;
    expect(callService).not.toHaveBeenCalled();
    expect(card.shadowRoot?.querySelector(".mv-hero-value")?.textContent?.trim()).toBe("65");

    slider.dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 65 } }));
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 65, extract_airflow: 65 },
        { device_id: "dev_living" },
      );
    });
    await settle(card);

    // Toggle Coupled -> Split via single icon toggle syncs link_airflow switch and shows 2 sliders
    const linkBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-link-toggle");
    expect(linkBtn).not.toBeNull();
    expect(linkBtn?.getAttribute("aria-pressed")).toBe("true");
    expect(linkBtn?.classList.contains("is-linked")).toBe(true);
    linkBtn?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("switch", "turn_off", {
        entity_id: "switch.living_link",
      });
    });
    await settle(card);
    expect(linkBtn?.getAttribute("aria-pressed")).toBe("false");
    expect(linkBtn?.classList.contains("is-linked")).toBe(false);
    const splitSliders = card.shadowRoot?.querySelectorAll("mv-airflow-slider");
    expect(splitSliders?.length).toBe(2);
    splitSliders?.[0].dispatchEvent(new CustomEvent("airflow-preview", { detail: { value: 55 } }));
    splitSliders?.[0].dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 55 } }));
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 55, extract_airflow: 65 },
        { device_id: "dev_living" },
      );
    });
    await settle(card);
    splitSliders?.[1].dispatchEvent(new CustomEvent("airflow-preview", { detail: { value: 25 } }));
    splitSliders?.[1].dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 25 } }));
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 55, extract_airflow: 25 },
        { device_id: "dev_living" },
      );
    });
    await settle(card);
  });

  it("supports quick modes, intensive, sensor control, power restore, and drill-down navigation", async () => {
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
    });
    const { hass, push } = makeSubHass(payload, { callService });
    const card = mountCard<MeltemRoomCard>(
      "mv-test-room-card",
      { unit: "slave_2", layout: "full", navigation_path: "room-slave-2" },
      hass,
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-room-name")?.textContent).toBe("Living Room");
    });

    // Quick mode High + Intensive + Sensor control CO₂ (no redundant Off button in quick modes)
    const presetButtons = Array.from(
      card.shadowRoot?.querySelectorAll(".mv-preset-segmented .mv-seg-btn") ?? [],
    ) as HTMLButtonElement[];
    expect(presetButtons.map((b) => b.textContent?.trim())).toEqual(["Low", "Medium", "High"]);
    presetButtons.find((b) => b.textContent?.trim() === "High")?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("select", "select_option", {
        entity_id: "select.living_preset",
        option: "high",
      });
    });
    await settle(card);
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("Quick mode sent");

    (card.shadowRoot?.querySelector(".mv-intensive-btn") as HTMLButtonElement | null)?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("switch", "turn_on", {
        entity_id: "switch.living_intensive",
      });
    });
    await settle(card);
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe(
      "Intensive ventilation sent",
    );

    const sensorButtons = Array.from(
      card.shadowRoot?.querySelectorAll(".mv-sensor-segmented .mv-seg-btn") ?? [],
    ) as HTMLButtonElement[];
    sensorButtons.find((b) => b.textContent?.trim() === "CO₂")?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("select", "select_option", {
        entity_id: "select.living_mode",
        option: "co2_control",
      });
    });
    await settle(card);
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("Sensor control sent");

    // Power off & power on restores remembered airflow (aria-label advertises restore value)
    const powerBtn = card.shadowRoot?.querySelector(".mv-power-btn") as HTMLButtonElement;
    expect(powerBtn.getAttribute("aria-pressed")).toBeNull();
    powerBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 0, extract_airflow: 0 },
        { device_id: "dev_living" },
      );
    });
    await settle(card);

    push(makeRoomPayload({ supply_level: 0, extract_level: 0, airflow_linked: false }));
    await card.updateComplete;
    const restorePowerBtn = card.shadowRoot?.querySelector(".mv-power-btn") as HTMLButtonElement;
    expect(restorePowerBtn.getAttribute("aria-label")).toContain("40 m³/h");
    restorePowerBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 40, extract_airflow: 40 },
        { device_id: "dev_living" },
      );
    });
    await settle(card);

    // Clickable KPI chip & alert dispatch hass-more-info; nav button navigates
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    (card.shadowRoot?.querySelector(".mv-kpi-chip") as HTMLButtonElement | null)?.click();
    push(
      makeRoomPayload({
        intensive_active: true,
        preset_mode: "medium",
        operation_mode: "co2_control",
        write_status: "confirmed",
        filter_change_due: true,
        days_until_filter_change: 0,
        alerts: payload.alerts,
      }),
    );
    await card.updateComplete;
    // Active intensive suppresses preset active highlight (no contradictory dual highlight).
    const presetsDuringIntensive = Array.from(
      card.shadowRoot?.querySelectorAll(".mv-preset-segmented .mv-seg-btn.is-active") ?? [],
    );
    expect(presetsDuringIntensive).toHaveLength(0);
    (card.shadowRoot?.querySelector(".mv-alert-row") as HTMLElement | null)?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toContain("binary_sensor.living_frost");
    moreInfo.stop();
    (card.shadowRoot?.querySelector(".mv-room-title-btn") as HTMLButtonElement | null)?.click();
    (card.shadowRoot?.querySelector(".mv-nav-btn") as HTMLButtonElement | null)?.click();

    // Active intensive turns off; active sensor mode toggles to inactive
    (card.shadowRoot?.querySelector(".mv-intensive-btn") as HTMLButtonElement | null)?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("switch", "turn_off", {
        entity_id: "switch.living_intensive",
      });
    });
    await settle(card);
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe("Intensive stop sent");
    const sensorBtnsAfter = Array.from(
      card.shadowRoot?.querySelectorAll(".mv-sensor-segmented .mv-seg-btn") ?? [],
    ) as HTMLButtonElement[];
    sensorBtnsAfter.find((b) => b.textContent?.trim() === "CO₂")?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("select", "select_option", {
        entity_id: "select.living_mode",
        option: "inactive",
      });
    });
    await settle(card);
  });

  it("supports headerless fan fallback, unavailable plain profile, and service error toast", async () => {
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
      {
        callService: plainFanService,
        states: {
          "fan.living_supply": { state: "on", last_updated: "2026-12-22T20:00:00Z" },
        },
      },
    );
    const card = mountCard<MeltemRoomCard>(
      "mv-test-room-card",
      {
        unit: "slave_3",
        entity: "fan.living_supply",
        layout: "full",
        show_header: false,
        language: "de",
      },
      plainSub.hass,
    );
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
    await settle(card);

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
  });

  it("renders clickable alerts as buttons and rolls back split override on link toggle failure", async () => {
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
    const card = mountCard<MeltemRoomCard>(
      "mv-test-room-card",
      { unit: "slave_2", layout: "full" },
      sub.hass,
    );

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector("button.mv-alert-row")).not.toBeNull();
    });

    // Link toggle failure rolls back split UI to coupled mode.
    const linkToggleBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-link-toggle");
    expect(card.shadowRoot?.querySelectorAll("mv-airflow-slider").length).toBe(1);
    linkToggleBtn?.click();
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

  it("renders single-option sensor control, places compact split balance in hero, offers one-tap balance when switching to coupled, and supports kpi_mode", async () => {
    const callService = vi.fn(async () => {});
    const sub = makeSubHass(
      makeRoomPayload({
        sensor_control_options: ["humidity_control"],
        operation_mode: "humidity_control",
        level_source: "measured",
        airflow_linked: false,
        supply_level: 30,
        extract_level: 35,
        days_until_filter_change: 22,
        entities: {
          ...makeRoomPayload().entities,
          airflow_balance: "sensor.living_balance",
        },
      }),
      { callService },
    );
    const card = mountCard<MeltemRoomCard>(
      "mv-test-room-card",
      { unit: "slave_3", layout: "compact", show_profile_badge: false },
      sub.hass,
    );

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-sensor-toggle")).not.toBeNull();
    });
    // Compact split puts Balance delta chip in Hero and keeps filter warning & drying tooltip in KPIs.
    expect(card.shadowRoot?.querySelector(".mv-status-strip")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-card-footer")).toBeNull();
    const balanceChip = card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-balance-chip");
    expect(balanceChip?.textContent).toContain("−5");
    const moreInfos: string[] = [];
    card.addEventListener("hass-more-info", (ev) => {
      moreInfos.push((ev as CustomEvent<{ entityId: string }>).detail.entityId);
    });
    balanceChip?.click();
    expect(moreInfos).toContain("sensor.living_balance");

    const kpiText = card.shadowRoot?.querySelector(".mv-metrics-grid")?.textContent ?? "";
    expect(kpiText).not.toContain("Balance");
    expect(kpiText).toContain("Filter: 22 d");
    expect(card.shadowRoot?.querySelector(".mv-metrics-grid mv-tooltip")).not.toBeNull();
    expect(
      card.shadowRoot?.querySelector(".mv-metrics-grid .mv-metric-item.is-warn"),
    ).not.toBeNull();
    expect(card.shadowRoot?.querySelectorAll(".mv-split-slider").length).toBe(2);
    expect(card.shadowRoot?.querySelector(".mv-room-profile")).toBeNull();

    // Switching unbalanced split room to Coupled shows one-tap Balance (33) chip without unexpected write.
    const coupledToggleBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-link-toggle");
    coupledToggleBtn?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("switch", "turn_on", {
        entity_id: "switch.living_link",
      });
    });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-balance-apply-btn")).not.toBeNull();
    });
    const balanceApplyBtn =
      card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-balance-apply-btn");
    expect(balanceApplyBtn?.textContent).toContain("Balance (33)");
    balanceApplyBtn?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 33, extract_airflow: 33 },
        { device_id: "dev_living" },
      );
    });
    await vi.waitFor(() => {
      expect(
        (card.shadowRoot?.querySelector(".mv-sensor-toggle") as HTMLButtonElement | null)?.disabled,
      ).toBe(false);
    });

    // Clicking active Humidity toggle returns unit to inactive (manual)
    (card.shadowRoot?.querySelector(".mv-sensor-toggle") as HTMLButtonElement | null)?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("select", "select_option", {
        entity_id: "select.living_mode",
        option: "inactive",
      });
    });

    // kpi_mode="overview" in compact mode keeps Room temp, Humidity, CO₂/VOC, and Filter warnings,
    // while omitting HRV-detail KPIs (Supply temp, HRV %, Drying possible).
    card.setConfig({ unit: "slave_3", layout: "compact", kpi_mode: "overview" });
    sub.push(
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
    const overviewKpiText = card.shadowRoot?.querySelector(".mv-metrics-grid")?.textContent ?? "";
    expect(overviewKpiText).toContain("21.5");
    expect(overviewKpiText).toContain("52%");
    expect(overviewKpiText).toContain("685\u00a0ppm");
    expect(overviewKpiText).toContain("Filter: 22 d");
    expect(overviewKpiText).not.toContain("19.4");
    expect(overviewKpiText).not.toContain("86%");
    expect(overviewKpiText).not.toContain("Drying possible");

    // kpi_mode="air_quality" in full mode keeps CO₂/VOC and combines Filter inline (no duplicate footer divider).
    card.setConfig({ unit: "slave_3", layout: "full", kpi_mode: "air_quality" });
    sub.push(
      makeRoomPayload({
        operation_mode: "humidity_control",
        level_source: "measured",
        supports_co2: true,
        co2_extract_air: 685,
        supports_voc: true,
        voc_supply_air: 310,
      }),
    );
    await card.updateComplete;
    const kpiRow = card.shadowRoot?.querySelector(".mv-kpi-row");
    expect(kpiRow?.classList.contains("is-inline-footer")).toBe(true);
    expect(kpiRow?.textContent).toContain("685\u00a0ppm");
    expect(kpiRow?.textContent).toContain("310\u00a0ppm");
    expect(kpiRow?.textContent).toContain("Filter: 95 d");
    expect(kpiRow?.textContent).not.toContain("21.5");
    expect(card.shadowRoot?.querySelector(".mv-card-footer")).toBeNull();

    // Legacy show_kpis=false maps to kpi_mode="none" and omits VOC as well (only standalone Filter footer remains).
    card.setConfig({ unit: "slave_3", layout: "full", show_kpis: false });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-kpi-row")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-card-footer")?.textContent).toContain(
      "Filter: 95 d",
    );

    // Dragging slider in sensor-controlled mode shows manual override preview pill without shifting slider.
    const autoSlider = card.shadowRoot?.querySelector("mv-airflow-slider") as HTMLElement;
    autoSlider.dispatchEvent(new CustomEvent("airflow-preview", { detail: { value: 50 } }));
    await card.updateComplete;
    expect(card.shadowRoot?.textContent).toContain("Manual");
    card.remove();
  });

  it("handles null airflow safety, _busy slider cancellation, sensor 0 m³/h idle, VOC extract drill-down, and no-op preset guards", async () => {
    let resolvePending!: () => void;
    let hangNext = false;
    const callService = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          if (hangNext) {
            hangNext = false;
            resolvePending = resolve;
            return;
          }
          resolve();
        }),
    );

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
    const card = mountCard<MeltemRoomCard>(
      "mv-test-room-card",
      {
        unit: 2 as unknown as string,
        layout: "full",
        navigation_path: "room-slave-2",
      },
      sub.hass,
    );

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-room-name")?.textContent).toBe("Living Room");
    });

    // Nav button aria-label includes room name.
    expect(card.shadowRoot?.querySelector(".mv-nav-btn")?.getAttribute("aria-label")).toBe(
      "Open room view: Living Room",
    );

    // In split mode with extract=null, supply slider is disabled & commit is prevented (never writes extract=0).
    card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-link-toggle")?.click();
    await card.updateComplete;
    const splitSliders = Array.from(
      card.shadowRoot?.querySelectorAll("mv-airflow-slider") ?? [],
    ) as (HTMLElement & { disabled?: boolean })[];
    expect(splitSliders).toHaveLength(2);
    expect(splitSliders[0].disabled).toBe(true);
    const blockedEv = new CustomEvent("airflow-commit", {
      detail: { value: 70 },
      cancelable: true,
    });
    splitSliders[0].dispatchEvent(blockedEv);
    expect(blockedEv.defaultPrevented).toBe(true);
    expect(callService).not.toHaveBeenCalled();

    // Coupled slider shows average (25) when unit runs extract-only 0/50.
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
    const coupledSlider = card.shadowRoot?.querySelector("mv-airflow-slider") as HTMLElement & {
      value?: number;
      disabled?: boolean;
    };
    expect(coupledSlider.value).toBe(25);

    // While _busy is true, slider is disabled and any commit is prevented + preview cleared.
    hangNext = true;
    const highBtn = Array.from(card.shadowRoot?.querySelectorAll(".mv-seg-btn") ?? []).find(
      (b) => b.textContent?.trim() === "High",
    ) as HTMLButtonElement;
    highBtn.click();
    await card.updateComplete;
    expect(coupledSlider.disabled).toBe(true);
    coupledSlider.dispatchEvent(new CustomEvent("airflow-preview", { detail: { value: 80 } }));
    const busyCommit = new CustomEvent("airflow-commit", {
      detail: { value: 80 },
      cancelable: true,
    });
    coupledSlider.dispatchEvent(busyCommit);
    expect(busyCommit.defaultPrevented).toBe(true);
    resolvePending();
    await vi.waitFor(() => {
      expect(coupledSlider.disabled).toBe(false);
    });
    // airflow-cancel resets preview cleanly.
    coupledSlider.dispatchEvent(new CustomEvent("airflow-preview", { detail: { value: 75 } }));
    await card.updateComplete;
    coupledSlider.dispatchEvent(new CustomEvent("airflow-cancel"));
    await card.updateComplete;

    // Sensor-controlled idling at 0 m³/h keeps Power on and turns unit off (0,0) when clicked.
    sub.push(
      makeRoomPayload({
        operation_mode: "co2_control",
        supply_level: 0,
        extract_level: 0,
        supply_measured: 0,
        extract_measured: 0,
        preset_mode: "medium",
      }),
    );
    await card.updateComplete;
    const powerBtn = card.shadowRoot?.querySelector(".mv-power-btn") as HTMLButtonElement;
    expect(powerBtn.classList.contains("is-on")).toBe(true);
    powerBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 0, extract_airflow: 0 },
        { device_id: "dev_living" },
      );
    });
    await Promise.resolve();
    await card.updateComplete;

    // Clicking already-active manual preset is a no-op (zero extra Modbus writes).
    const beforeCalls = callService.mock.calls.length;
    sub.push(
      makeRoomPayload({
        operation_mode: "manual",
        preset_mode: "medium",
        intensive_active: false,
      }),
    );
    await card.updateComplete;
    const medBtn = Array.from(
      card.shadowRoot?.querySelectorAll(".mv-preset-segmented .mv-seg-btn") ?? [],
    ).find((b) => b.textContent?.trim() === "Medium") as HTMLButtonElement;
    medBtn.click();
    await Promise.resolve();
    expect(callService.mock.calls.length).toBe(beforeCalls);

    // Persisted _lastNonZero remembers room airflow across card remounts.
    sub.push(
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
    const remountService = vi.fn(async () => {});
    const remountSub = makeSubHass(
      makeRoomPayload({
        unit_key: "slave_persist",
        supply_level: 0,
        extract_level: 0,
        supply_measured: 0,
        extract_measured: 0,
        operation_mode: "off",
      }),
      { callService: remountService },
    );
    const remountCard = mountCard<MeltemRoomCard>(
      "mv-test-room-card",
      { unit: "slave_persist" },
      remountSub.hass,
    );
    await vi.waitFor(() => {
      expect(remountCard.shadowRoot?.querySelector(".mv-power-btn")).not.toBeNull();
    });
    (remountCard.shadowRoot?.querySelector(".mv-power-btn") as HTMLButtonElement | null)?.click();
    await vi.waitFor(() => {
      expect(remountService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 25, extract_airflow: 25 },
        { device_id: "dev_living" },
      );
    });
    remountCard.remove();

    // Measured-vs-target divergence renders inline in hero readout.
    sub.push(
      makeRoomPayload({
        supply_level: 50,
        extract_level: 50,
        supply_measured: 28,
        extract_measured: 28,
        level_source: "target",
      }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-hero-actual")?.textContent).toContain("Actual 28");

    // VOC KPI drill-down opens voc_extract_air when voc_supply_air is null.
    const moreInfos: string[] = [];
    card.addEventListener("hass-more-info", (ev) => {
      moreInfos.push((ev as CustomEvent<{ entityId: string }>).detail.entityId);
    });
    sub.push(
      makeRoomPayload({
        supports_voc: true,
        voc_supply_air: null,
        voc_extract_air: 340,
        entities: {
          ...makeRoomPayload().entities,
          voc_supply_air: "sensor.living_voc_supply",
          voc_extract_air: "sensor.living_voc_extract",
        },
      }),
    );
    await card.updateComplete;
    const vocBtn = Array.from(
      card.shadowRoot?.querySelectorAll<HTMLButtonElement>("button.mv-metric-item") ?? [],
    ).find((b) => b.textContent?.includes("340\u00a0ppm"));
    expect(vocBtn).toBeDefined();
    vocBtn?.click();
    expect(moreInfos).toContain("sensor.living_voc_extract");
    expect(moreInfos).not.toContain("sensor.living_voc_supply");

    // Fan fallback without any target entity disables airflow controls cleanly.
    card.setConfig({ unit: "slave_2", language: "de" });
    sub.push(
      makeRoomPayload({
        device_id: null,
        language: "de",
        entities: {},
      }),
    );
    await card.updateComplete;
    expect(
      (card.shadowRoot?.querySelector("mv-airflow-slider") as HTMLElement & { disabled?: boolean })
        ?.disabled,
    ).toBe(true);
    card.remove();
  });

  it("handles confirmed timer cleanly, ignores stale link_airflow confirmation, surfaces mismatch toast & post-load WS errors", async () => {
    vi.useFakeTimers();
    try {
      let pushSub!: (p: ReturnType<typeof makeRoomPayload>) => void;
      let mode: "normal" | "mismatch" = "normal";
      const callService = vi.fn(async () => {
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
      const card = mountCard<MeltemRoomCard>(
        "mv-test-room-card",
        { unit: "slave_2", language: "en" },
        hass,
      );
      await vi.advanceTimersByTimeAsync(10);
      await card.updateComplete;

      // Toggling in-memory link_airflow must NOT flash stale "Confirmed" badge!
      card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-link-toggle")?.click();
      await vi.advanceTimersByTimeAsync(10);
      push(
        makeRoomPayload({
          airflow_linked: false,
          write_status: "confirmed",
          write_status_at: "2026-12-22T19:59:00Z",
        }),
      );
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(".mv-hero-write-chip")).toBeNull();
      expect(card.shadowRoot?.querySelector(".mv-status-strip")).toBeNull();

      // Fresh write confirmation flashes "Confirmed" inline in hero (0 px CLS) and auto-clears after 4s; live region announces it.
      const slider = card.shadowRoot?.querySelector("mv-airflow-slider") as HTMLElement;
      slider.dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 60 } }));
      await vi.advanceTimersByTimeAsync(10);
      push(
        makeRoomPayload({
          supply_level: 60,
          extract_level: 60,
          write_status: "confirmed",
          write_status_at: "2026-12-22T20:01:00Z",
        }),
      );
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(".mv-sr-only")?.textContent).toContain("Confirmed");
      expect(card.shadowRoot?.querySelector(".mv-hero-write-chip")?.textContent).toContain(
        "Confirmed",
      );
      expect(card.shadowRoot?.querySelector(".mv-status-strip")).toBeNull();
      await vi.advanceTimersByTimeAsync(4_100);
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(".mv-hero-write-chip")).toBeNull();

      // Immediate readback mismatch shows honest warning toast instead of success toast.
      mode = "mismatch";
      slider.dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 70 } }));
      await vi.advanceTimersByTimeAsync(10);
      await card.updateComplete;
      expect(document.getElementById("mv-fallback-toast")?.classList.contains("is-warning")).toBe(
        true,
      );
      expect(document.getElementById("mv-fallback-toast")?.textContent).toContain(
        "Expected 60, unit reported 40.",
      );
      card.remove();
    } finally {
      vi.useRealTimers();
    }

    // Fallback mode watches telemetry entities and renders post-load error banner.
    let failPoll = false;
    const fbCard = mountCard<MeltemRoomCard>(
      "mv-test-room-card",
      { unit: "slave_2", language: "en" },
      makeMockHass({
        states: { "sensor.living_co2": { state: "720", last_updated: "t1" } },
        callWS: async () => {
          if (failPoll) throw new Error("Telemetry poll failed");
          return makeRoomPayload();
        },
      }),
    );
    await vi.waitFor(() => {
      expect(fbCard.shadowRoot?.querySelector(".mv-room-name")?.textContent).toBe("Living Room");
    });
    failPoll = true;
    fbCard.hass = {
      ...fbCard.hass,
      states: { "sensor.living_co2": { state: "950", last_updated: "t2" } },
    };
    await vi.waitFor(() => {
      expect(fbCard.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Telemetry poll failed",
      );
    });
    expect(fbCard.shadowRoot?.querySelector(".mv-room-name")?.textContent).toBe("Living Room");
  });

  it("renders native-HA tile layout with cardSize 2, compact slider, max-3 KPIs, and alert/power/slider actions", async () => {
    const callService = vi.fn(async () => {});
    const sub = makeSubHass(
      makeRoomPayload({
        extract_air_temperature: 21.8,
        humidity_extract_air: 54,
        co2_extract_air: 840,
        supports_voc: true,
        voc_supply_air: 260,
        days_until_filter_change: 20,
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
      }),
      { callService },
    );

    const card = mountCard<MeltemRoomCard>("mv-test-room-card", {
      unit: "slave_2",
      layout: "tile",
      navigation_path: "room-slave-2",
    });
    expect(card.getCardSize()).toBe(2);
    expect(card.getGridOptions()).toEqual({ columns: 6, min_columns: 6, rows: "auto" });

    // Skeleton uses compact 2-bar placeholder before data loads.
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".mv-skel-box")).toHaveLength(2);

    card.hass = sub.hass;
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-room-card.is-tile")).not.toBeNull();
    });

    // No bulky toolbar, presets, intensive, sensor row, link toggle, alert stack, or footer.
    expect(card.shadowRoot?.querySelector(".mv-room-toolbar")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-preset-segmented")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-intensive-btn")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-sensor-row")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-link-toggle")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-alert-stack")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-card-footer")).toBeNull();

    // Row 1: Room name, airflow readout, mode pill, alert button with count 2 (frost + filter soon), power button.
    expect(card.shadowRoot?.querySelector(".mv-tile-name")?.textContent).toBe("Living Room");
    expect(card.shadowRoot?.querySelector(".mv-tile-flow")?.textContent).toContain("40");
    expect(card.shadowRoot?.querySelector(".mv-tile-mode-chip")?.textContent).toContain("Manual");
    const alertBtn = card.shadowRoot?.querySelector<HTMLButtonElement>("button.mv-tile-alert");
    expect(alertBtn?.querySelector(".mv-tile-alert-count")?.textContent).toBe("2");
    expect(alertBtn?.getAttribute("aria-label")).toContain("2 alerts:");

    // Row 2: Compact slider with showTicks=false.
    const slider = card.shadowRoot?.querySelector("mv-airflow-slider.mv-tile-slider") as
      | (HTMLElement & { showTicks?: boolean; value?: number })
      | null;
    expect(slider).not.toBeNull();
    expect(slider?.showTicks).toBe(false);
    expect(slider?.value).toBe(40);

    // Row 3: Capped at max 3 KPIs (Room temp, Humidity, CO₂; VOC omitted by cap).
    const kpiItems = Array.from(
      card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mv-tile-kpis .mv-tile-kpi-item") ?? [],
    );
    expect(kpiItems).toHaveLength(3);
    expect(kpiItems[0].textContent?.trim()).toBe("21.8\u00a0°C");
    expect(kpiItems[0].getAttribute("aria-label")).toBe("Room: 21.8\u00a0°C");

    // Clicking KPI and alert dispatches hass-more-info; clicking tile main navigates to navigation_path.
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    const nav = captureEvents(window, "location-changed");
    kpiItems[0].click();
    expect(moreInfo.events.map((e) => e.entityId)).toContain("sensor.living_room_temp");
    alertBtn?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toContain("binary_sensor.living_frost");
    card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-tile-main-btn")?.click();
    expect(nav.events).toHaveLength(1);
    moreInfo.stop();
    nav.stop();

    // Slider preview updates readout without Modbus call; cancel clears; commit sends atomic set_airflow once.
    slider?.dispatchEvent(new CustomEvent("airflow-preview", { detail: { value: 65 } }));
    await card.updateComplete;
    expect(callService).not.toHaveBeenCalled();
    expect(card.shadowRoot?.querySelector(".mv-tile-flow")?.textContent).toContain("65");
    slider?.dispatchEvent(new CustomEvent("airflow-cancel"));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-tile-flow")?.textContent).toContain("40");

    slider?.dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 60 } }));
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 60, extract_airflow: 60 },
        { device_id: "dev_living" },
      );
    });
    await settle(card);

    // Power button turns room off cleanly and restores remembered airflow when turned back on.
    card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-tile-power")?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 0, extract_airflow: 0 },
        { device_id: "dev_living" },
      );
    });
    await settle(card);

    sub.push(makeRoomPayload({ supply_level: 0, extract_level: 0, operation_mode: "off" }));
    await card.updateComplete;
    card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-tile-power")?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 40, extract_airflow: 40 },
        { device_id: "dev_living" },
      );
    });
    await settle(card);
  });

  it("handles split flow, write/offline badges, static fallbacks, headerless mode, and YAML sanitization in tile layout", async () => {
    const sub = makeSubHass(
      makeRoomPayload({
        airflow_linked: false,
        supply_level: 55,
        extract_level: 30,
        supply_measured: 45,
        extract_measured: 30,
        level_source: "target",
        alerts: [],
      }),
    );
    const card = mountCard<MeltemRoomCard>(
      "mv-test-room-card",
      { unit: "slave_2", layout: "tile", navigation_path: "room-slave-2" },
      sub.hass,
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-tile-flow.is-split")).not.toBeNull();
    });

    // Unbalanced split flow shows ↑/↓ readout & Unbalanced pill + measured actual divergence.
    expect(card.shadowRoot?.querySelector(".mv-tile-flow.is-split")?.textContent).toContain("55");
    expect(card.shadowRoot?.querySelector(".mv-tile-flow.is-split")?.textContent).toContain("30");
    expect(card.shadowRoot?.querySelector(".mv-tile-actual")?.textContent).toContain(
      "Actual 45/30",
    );
    expect(card.shadowRoot?.querySelector(".mv-tile-alert")).toBeNull();

    // Transient write status replaces mode chip cleanly; offline hides duplicate mode chip; kpi_mode="none" hides Row 3.
    sub.push(makeRoomPayload({ write_status: "pending", alerts: [] }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-tile-mode-chip.is-write")?.textContent).toContain(
      "Sending",
    );

    card.setConfig({ unit: "slave_2", layout: "tile", kpi_mode: "none" });
    sub.push(makeRoomPayload({ available: false, alerts: [] }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-tile-kpis")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-tile-mode-chip")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-tile-flow.is-muted")?.textContent).toContain(
      "Unavailable",
    );

    // Without navigation_path, clicking tile header opens more-info on supply entity; static alert & KPI spans work without entities.
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    sub.push(
      makeRoomPayload({
        available: true,
        alerts: [
          {
            code: "unit_notice",
            severity: "info",
            title: "Info only",
            detail: "No entity",
            unit_key: "slave_2",
            entity_id: null,
            navigation_path: null,
          },
        ],
        entities: {
          supply_level: "fan.living_supply",
        },
      }),
    );
    card.setConfig({ unit: "slave_2", layout: "tile", kpi_mode: "overview" });
    await card.updateComplete;
    card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-tile-main-btn")?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toContain("fan.living_supply");
    moreInfo.stop();
    expect(card.shadowRoot?.querySelector("span.mv-tile-alert")).not.toBeNull();
    expect(card.shadowRoot?.querySelector("span.mv-tile-kpi-item")).not.toBeNull();

    // show_header: false keeps airflow readout and power button without room name/icon.
    card.setConfig({ unit: "slave_2", layout: "tile", show_header: false });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-tile-name")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-tile-icon")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-tile-power")).not.toBeNull();

    // Alert with null entityId falls back to navigation_path when present.
    card.setConfig({
      unit: "slave_2",
      layout: "tile",
      show_header: true,
      navigation_path: "room-slave-2",
    });
    await card.updateComplete;
    const nav = captureEvents(window, "location-changed");
    card.shadowRoot?.querySelector<HTMLButtonElement>("button.mv-tile-alert")?.click();
    expect(nav.events).toHaveLength(1);
    nav.stop();

    // Non-string navigation_path and language values in YAML config are sanitized safely.
    card.setConfig({
      unit: "slave_2",
      layout: "tile",
      show_header: true,
      navigation_path: 123 as unknown as string,
      language: 456 as unknown as string,
    });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-tile-main-btn")).not.toBeNull();

    card.setConfig({
      unit: "slave_2",
      layout: "tile",
      show_header: true,
      navigation_path: "  room-slave-2  ",
      language: "  de  ",
    });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-tile-main-btn")).not.toBeNull();
  });

  it("mounts persistent .mv-alert-stack.is-empty on full/compact layouts and uses .mv-sr-only instead of role=text or aria-label on generic spans", async () => {
    const { hass, push } = makeSubHass(
      makeRoomPayload({
        alerts: [],
        airflow_linked: false,
        supply_level: 55,
        extract_level: 30,
        supply_measured: 55,
        extract_measured: 30,
        write_status: null,
        entities: { supply_level: "fan.living_supply", extract_level: "fan.living_extract" },
      }),
    );
    const card = mountCard<MeltemRoomCard>(
      "mv-test-room-card",
      { unit: "slave_2", layout: "compact", show_header: true },
      hass,
    );

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-split-readout")).not.toBeNull();
    });
    await card.updateComplete;

    // Persistent live-region alert stack mounted with .is-empty when alerts=[].
    const alertStack = card.shadowRoot?.querySelector('.mv-alert-stack[role="status"]');
    expect(alertStack).not.toBeNull();
    expect(alertStack?.classList.contains("is-empty")).toBe(true);

    // No non-standard role="text" on .mv-split-readout; uses .mv-sr-only instead.
    const splitEl = card.shadowRoot!.querySelector(".mv-split-readout")!;
    expect(splitEl.hasAttribute("role")).toBe(false);
    expect(splitEl.hasAttribute("aria-label")).toBe(false);
    expect(splitEl.querySelector(".mv-sr-only")?.textContent).toContain("55");

    // Non-button balance chip span omits invalid aria-label and exposes .mv-sr-only full text.
    const staticBalance = card.shadowRoot?.querySelector("span.mv-balance-chip");
    expect(staticBalance).not.toBeNull();
    expect(staticBalance?.hasAttribute("aria-label")).toBe(false);
    expect(staticBalance?.querySelector(".mv-sr-only")?.textContent).toContain("+25");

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
    const heroVal = card.shadowRoot?.querySelector(".mv-hero-value");
    expect(heroVal?.hasAttribute("aria-label")).toBe(false);
    expect(heroVal?.querySelector(".mv-sr-only")?.textContent).toBe("Unknown");
    const writeChip = card.shadowRoot?.querySelector(".mv-hero-write-chip");
    expect(writeChip?.hasAttribute("aria-label")).toBe(false);

    // Static tile KPI span omits invalid aria-label and exposes metric label via .mv-sr-only.
    card.setConfig({ unit: "slave_2", layout: "tile", kpi_mode: "overview" });
    await card.updateComplete;
    const staticKpi = card.shadowRoot?.querySelector("span.mv-tile-kpi-item");
    expect(staticKpi).not.toBeNull();
    expect(staticKpi?.hasAttribute("aria-label")).toBe(false);
    expect(staticKpi?.querySelector(".mv-sr-only")?.textContent).toContain("Room:");
    expect(staticKpi?.querySelector(".mv-kpi-chip-val")?.textContent).toContain("21.5");

    card.remove();
  });

  it("toggles coupled/split without disabled/pending slider flicker or snap-back on balanced echo", async () => {
    let resolveToggle!: () => void;
    let shouldFail = false;
    const callService = vi.fn(
      () =>
        new Promise<void>((resolve, reject) => {
          resolveToggle = () => {
            if (shouldFail) reject(new Error("link switch failed"));
            else resolve();
          };
        }),
    );
    const { hass, push } = makeSubHass(
      makeRoomPayload({
        airflow_linked: true,
        supply_level: 50,
        extract_level: 50,
        supply_measured: 50,
        extract_measured: 50,
      }),
      { callService },
    );
    const card = mountCard<MeltemRoomCard>("mv-test-room-card", { unit: "slave_2" }, hass);
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll("mv-airflow-slider").length).toBe(1);
    });

    // Click Split while balanced: switches immediately to 2 sliders and NEVER flashes disabled/pending.
    const linkToggle = card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-link-toggle");
    linkToggle?.click();
    await card.updateComplete;
    const splitSliders = Array.from(
      card.shadowRoot?.querySelectorAll<HTMLElement & { disabled: boolean; pending: boolean }>(
        "mv-airflow-slider",
      ) ?? [],
    );
    expect(splitSliders).toHaveLength(2);
    expect(splitSliders.every((s) => !s.disabled && !s.pending)).toBe(true);

    // Resolve switch.turn_off and echo airflow_linked=false with balanced 50/50: must stay in Split!
    resolveToggle();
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
    expect(card.shadowRoot?.querySelectorAll("mv-airflow-slider").length).toBe(2);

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
    expect(card.shadowRoot?.querySelectorAll("mv-airflow-slider").length).toBe(1);

    // Failed link toggle reverts back to previous mode cleanly.
    shouldFail = true;
    card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-link-toggle")?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll("mv-airflow-slider").length).toBe(2);
    resolveToggle();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll("mv-airflow-slider").length).toBe(1);
    });

    card.remove();
  });

  it("keeps the balance chip steady while dragging split sliders and avoids snap-back on commit", async () => {
    const callService = vi.fn(async () => {});
    const { hass, push } = makeSubHass(
      makeRoomPayload({
        airflow_linked: false,
        supply_level: 45,
        extract_level: 50,
        supply_measured: 50,
        extract_measured: 50,
        alerts: [],
      }),
      { callService },
    );
    const card = mountCard<MeltemRoomCard>(
      "mv-test-room-card",
      { unit: "slave_2", layout: "compact", show_header: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll("mv-airflow-slider").length).toBe(2);
    });
    const balanceBefore = card.shadowRoot!.querySelector<HTMLElement>(".mv-balance-chip")!;
    expect(balanceBefore.textContent).toContain("−5");
    expect(balanceBefore.classList.contains("is-dragging")).toBe(false);

    // Dragging supply slider updates hero numbers live, but freezes balance chip and dims it.
    const supplySlider = card.shadowRoot!.querySelectorAll("mv-airflow-slider")[0];
    supplySlider.dispatchEvent(
      new CustomEvent("airflow-preview", { detail: { value: 40 }, bubbles: true, composed: true }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-supply-val")?.textContent).toContain("40");
    const balanceDuringDrag = card.shadowRoot!.querySelector<HTMLElement>(".mv-balance-chip")!;
    expect(balanceDuringDrag.textContent).toContain("−5");
    expect(balanceDuringDrag.classList.contains("is-dragging")).toBe(true);

    // Committing updates target & balance cleanly once without snapping back before WS push.
    supplySlider.dispatchEvent(
      new CustomEvent("airflow-commit", { detail: { value: 40 }, bubbles: true, composed: true }),
    );
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 40, extract_airflow: 50 },
        { device_id: "dev_living" },
      );
    });
    await settle(card);
    expect(card.shadowRoot?.querySelector(".mv-supply-val")?.textContent).toContain("40");
    const balanceCommitted = card.shadowRoot!.querySelector<HTMLElement>(".mv-balance-chip")!;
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
    expect(card.shadowRoot?.querySelector(".mv-balance-chip")?.textContent).toContain("−10");
    card.remove();
  });

  it("avoids Balance Balanced duplication, uses Airflow coupled label, and strips redundant room alert prefix", async () => {
    const callService = vi.fn(async () => {});
    const { hass } = makeSubHass(
      makeRoomPayload({
        language: "de",
        name: "Wohnzimmer",
        airflow_linked: true,
        supply_level: 40,
        extract_level: 40,
        supply_measured: 40,
        extract_measured: 40,
        alerts: [
          {
            code: "unit_data_health",
            severity: "warning",
            title: "Wohnzimmer: Veraltete Messwerte",
            detail: "Mindestens eine Lesegruppe konnte zuletzt nicht aktualisiert werden.",
            unit_key: "slave_2",
            entity_id: "binary_sensor.living_health",
            navigation_path: "room-slave_2",
          },
        ],
      }),
      { callService },
    );
    const card = mountCard<MeltemRoomCard>(
      "mv-test-room-card",
      { unit: "slave_2", layout: "full", language: "de" },
      hass,
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-alert-row-title")).not.toBeNull();
    });
    expect(card.shadowRoot?.querySelector(".mv-alert-row-title")?.textContent?.trim()).toBe(
      "Veraltete Messwerte",
    );

    // Coupled slider aria-label uses Airflow ("Luftstrom"), not Balanced ("Ausgeglichen").
    const coupledSlider = card.shadowRoot?.querySelector("mv-airflow-slider") as
      | (HTMLElement & { label?: string })
      | null;
    expect(coupledSlider?.label).toBe("Wohnzimmer Luftstrom");

    // Switching to split mode while supply == extract renders "Ausgeglichen" (never "Bilanz Ausgeglichen").
    card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-link-toggle")?.click();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-balance-chip")).not.toBeNull();
    });
    const balanceChip = card.shadowRoot?.querySelector<HTMLElement>(".mv-balance-chip");
    expect(balanceChip?.textContent?.trim()).toBe("Ausgeglichen");
    expect(balanceChip?.textContent).not.toContain("Bilanz Ausgeglichen");
    card.remove();
  });
});
