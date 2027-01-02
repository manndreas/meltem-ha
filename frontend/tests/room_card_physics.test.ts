import { describe, expect, it } from "vitest";

import { MeltemRoomCard } from "../src/cards/room/room-card.ts";
import { ROOM_CARD_I18N } from "../src/generated/i18n/room.ts";
import { defineElementOnce } from "../src/registry.ts";
import { makeAlertItem, makeRoomPayload } from "./helpers/fixtures.ts";
import { captureEvents } from "./helpers/hass.ts";
import { CARD_TAG, mountSubscribedRoomCard, shadowOf } from "./helpers/room_card.ts";

defineElementOnce(CARD_TAG, MeltemRoomCard);

function findMetricByText(card: MeltemRoomCard, needle: string): HTMLElement | undefined {
  return Array.from(shadowOf(card).querySelectorAll<HTMLElement>(".mv-kpi-chip")).find((el) =>
    el.textContent?.includes(needle),
  );
}

describe("<meltem-room-card> building physics indicators", () => {
  it("preserves resting baselines with zero extra chips or tooltips when physics fields are null or low", async () => {
    const { card, push } = await mountSubscribedRoomCard({
      dew_point_extract_air: null,
      mold_risk: null,
      air_change_rate: null,
      room_volume_m3: null,
    });

    const humidityEl = findMetricByText(card, "52%");
    expect(humidityEl).toBeDefined();
    expect(humidityEl?.hasAttribute("title")).toBe(false);
    expect(humidityEl?.querySelector(".mv-kpi-chip-sub")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-mold-risk-wrap")).toBeNull();
    expect(shadowOf(card).textContent).not.toContain("h⁻¹");

    // Low mold risk stays completely hidden to avoid unnecessary clutter.
    push(
      makeRoomPayload({
        dew_point_extract_air: null,
        mold_risk: "low",
        mold_risk_basis: "extract_air",
        air_change_rate: null,
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-mold-risk-wrap")).toBeNull();
  });

  it("enriches the humidity KPI tooltip with extract-air dew point in °C and °F across full and compact layouts", async () => {
    const { card, hass, push } = await mountSubscribedRoomCard({
      humidity_extract_air: 52,
      dew_point_extract_air: 11.2,
      dehumidification_possible: true,
      entities: {
        ...makeRoomPayload().entities,
        dew_point_extract_air: "sensor.living_dew_point",
      },
    });

    // Full layout: humidity button shows inline touch-accessible dew point AND full dew point title.
    const humidityBtn = findMetricByText(card, "52%");
    expect(humidityBtn?.getAttribute("title")).toBe("Dew point 11.2\u00a0°C");
    expect(humidityBtn?.querySelector(".mv-kpi-chip-sub")?.textContent).toBe("· DP 11.2\u00a0°C");
    const dehumTip = shadowOf(card).querySelector<HTMLElement & { text: string }>(
      ".mv-callouts-row mv-tooltip",
    );
    expect(dehumTip?.text).toContain("6.4 g/m³");

    // Live switch to imperial °F updates both inline dew point and tooltip immediately in subscribed mode.
    card.hass = {
      ...hass,
      config: { unit_system: { temperature: "°F" } },
    };
    await card.updateComplete;
    expect(findMetricByText(card, "52%")?.getAttribute("title")).toBe("Dew point 52.2\u00a0°F");
    expect(findMetricByText(card, "52%")?.querySelector(".mv-kpi-chip-sub")?.textContent).toBe(
      "· DP 52.2\u00a0°F",
    );

    // Per-entity unit_of_measurement on dew_point_extract_air overrides system unit cleanly.
    card.hass = {
      ...hass,
      config: { unit_system: { temperature: "°C" } },
      states: {
        ...hass.states,
        "sensor.living_dew_point": {
          state: "52.2",
          attributes: { unit_of_measurement: "°F" },
        },
      },
    };
    await card.updateComplete;
    expect(findMetricByText(card, "52%")?.getAttribute("title")).toBe("Dew point 52.2\u00a0°F");

    // Compact layout omits inline sub-span for density while keeping dew point title and dehum tooltip.
    card.setConfig({ unit: "slave_2", layout: "compact" });
    await card.updateComplete;
    expect(findMetricByText(card, "52%")?.getAttribute("title")).toBe("Dew point 52.2\u00a0°F");
    expect(findMetricByText(card, "52%")?.querySelector(".mv-kpi-chip-sub")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-metrics-grid mv-tooltip")).not.toBeNull();

    // Static humidity span (when humidity entity is omitted) still exposes the dew point title.
    push(
      makeRoomPayload({
        humidity_extract_air: 55,
        dew_point_extract_air: 12.0,
        entities: {
          ...makeRoomPayload().entities,
          humidity_extract_air: "",
        },
      }),
    );
    await card.updateComplete;
    const staticHumidity = findMetricByText(card, "55%");
    expect(staticHumidity?.tagName).toBe("SPAN");
    expect(staticHumidity?.getAttribute("title")).toBe("Dew point 12.0\u00a0°C");
  });

  it("renders calm mold risk chips, consistent humidity tinting across full/compact/tile, alert deduplication, and stopped-fan styling", async () => {
    const moldAlert = makeAlertItem({
      code: "unit_mold_risk",
      severity: "warning",
      title: "Living Room: Mold risk",
      detail: "Raise ventilation",
      unit_key: "slave_2",
      entity_id: "sensor.living_mold_risk",
    });
    const { card, push } = await mountSubscribedRoomCard({
      humidity_extract_air: 69,
      dew_point_extract_air: 15.6,
      mold_risk: "elevated",
      mold_risk_basis: "extract_air",
      mold_risk_extract_air_moving: true,
      alerts: [moldAlert],
      entities: {
        ...makeRoomPayload().entities,
        mold_risk: "sensor.living_mold_risk",
        dew_point_extract_air: "sensor.living_dew_point",
      },
    });

    // Full layout tints humidity pill AND deduplicates top unit_mold_risk alert when chip is rendered.
    expect(findMetricByText(card, "69%")?.classList.contains("is-warn")).toBe(true);
    expect(shadowOf(card).querySelector(".mv-alert-stack .mv-alert-row")).toBeNull();

    const elevatedWrap = shadowOf(card).querySelector(".mv-callouts-row .mv-mold-risk-wrap");
    expect(elevatedWrap).not.toBeNull();
    expect(elevatedWrap?.classList.contains("mv-chip")).toBe(true);
    expect(elevatedWrap?.classList.contains("has-tip")).toBe(true);
    expect(elevatedWrap?.classList.contains("is-warn")).toBe(true);
    expect(elevatedWrap?.classList.contains("is-stopped")).toBe(false);
    const elevatedBtn = elevatedWrap?.querySelector<HTMLButtonElement>("button.mv-chip-main");
    expect(elevatedBtn?.textContent?.trim()).toBe("Elevated moisture");
    expect(elevatedBtn?.querySelector("ha-icon")?.getAttribute("icon")).toBe(
      "mdi:water-alert-outline",
    );
    const elevatedTip = elevatedWrap?.querySelector<HTMLElement & { text: string; label: string }>(
      "mv-tooltip",
    );
    expect(elevatedTip?.closest("button")).toBeNull();
    expect(elevatedTip?.label).toBe("Elevated moisture");
    expect(elevatedTip?.text).toContain("69%");
    expect(elevatedTip?.text).toContain("15.6\u00a0°C");
    expect(elevatedTip?.text).toContain("orientation only");
    expect(elevatedTip?.text).not.toContain("actual risk depends");
    expect(elevatedTip?.text).not.toContain(ROOM_CARD_I18N.en.mold_risk_tooltip_stopped);
    expect((elevatedTip?.text ?? "").length).toBeLessThan(160);

    // Click dispatches more-info for mold_risk entity first.
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    elevatedBtn?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["sensor.living_mold_risk"]);

    // High risk on surface_temperature basis renders error tone on both humidity & chip and falls back to dew_point entity.
    moreInfo.clear();
    push(
      makeRoomPayload({
        humidity_extract_air: 74,
        dew_point_extract_air: 13.8,
        mold_risk: "high",
        mold_risk_basis: "surface_temperature",
        mold_risk_surface_rh: 85,
        mold_risk_dew_point_margin_k: 1.9,
        mold_risk_extract_air_moving: true,
        alerts: [moldAlert],
        entities: {
          ...makeRoomPayload().entities,
          dew_point_extract_air: "sensor.living_dew_point",
        },
      }),
    );
    await card.updateComplete;
    expect(findMetricByText(card, "74%")?.classList.contains("is-error")).toBe(true);
    const highWrap = shadowOf(card).querySelector(".mv-callouts-row .mv-mold-risk-wrap");
    expect(highWrap?.classList.contains("is-error")).toBe(true);
    const highBtn = highWrap?.querySelector<HTMLButtonElement>("button.mv-chip-main");
    expect(highBtn?.textContent?.trim()).toBe("Mold risk");
    const highTip = highWrap?.querySelector<HTMLElement & { text: string }>("mv-tooltip");
    expect(highTip?.text).toContain("~85% RH");
    expect(highTip?.text).toContain("1.9 °C above dew point");
    expect(highTip?.text).toContain("13.8\u00a0°C");
    expect(highTip?.text).not.toContain("actual risk depends");
    highBtn?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["sensor.living_dew_point"]);

    // Tile layout keeps unit_mold_risk in tile alert indicator AND tints humidity KPI pill cleanly.
    card.setConfig({ unit: "slave_2", layout: "tile" });
    await card.updateComplete;
    const tileAlertBtn = shadowOf(card).querySelector(".mv-tile-alert");
    expect(tileAlertBtn).not.toBeNull();
    expect(tileAlertBtn?.getAttribute("title")).toContain("Mold risk");
    const tileHum = findMetricByText(card, "74%");
    expect(tileHum?.classList.contains("is-error")).toBe(true);
    expect(tileHum?.getAttribute("aria-label")).toBe("Humidity: 74% (Mold risk)");
    expect(tileHum?.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:water-alert-outline");

    // Static tile humidity span (no entity) preserves sr-only mold status text.
    push(
      makeRoomPayload({
        humidity_extract_air: 74,
        mold_risk: "high",
        mold_risk_extract_air_moving: true,
        entities: { ...makeRoomPayload().entities, humidity_extract_air: "" },
      }),
    );
    await card.updateComplete;
    const staticTileHum = findMetricByText(card, "74%");
    expect(staticTileHum?.tagName).toBe("SPAN");
    expect(staticTileHum?.textContent).toContain("(Mold risk)");

    // Compact layout omits the redundant elevated-moisture chip and surfaces the alert icon + tooltip on the yellow humidity pill.
    card.setConfig({ unit: "slave_2", layout: "compact" });
    push(
      makeRoomPayload({
        humidity_extract_air: 66,
        dew_point_extract_air: 15.2,
        mold_risk: "elevated",
        mold_risk_basis: "extract_air",
        mold_risk_extract_air_moving: true,
        alerts: [],
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-mold-risk-wrap")).toBeNull();
    const compactElevHum = findMetricByText(card, "66%");
    expect(compactElevHum?.classList.contains("is-warn")).toBe(true);
    expect(compactElevHum?.querySelector("ha-icon")?.getAttribute("icon")).toBe(
      "mdi:water-alert-outline",
    );
    expect(compactElevHum?.getAttribute("title")).toContain("Elevated moisture");
    expect(compactElevHum?.getAttribute("title")).toContain("15.2");

    // Compact elevated humidity without dew point still includes elevated-moisture tooltip cleanly.
    push(
      makeRoomPayload({
        humidity_extract_air: 66,
        dew_point_extract_air: null,
        mold_risk: "elevated",
        mold_risk_basis: "extract_air",
        mold_risk_extract_air_moving: true,
        alerts: [],
      }),
    );
    await card.updateComplete;
    expect(findMetricByText(card, "66%")?.getAttribute("title")).toContain("Elevated moisture");

    // Stopped extract fan keeps warn tone + dashed .is-stopped styling, appends fan-off suffix & stopped note.
    moreInfo.clear();
    card.setConfig({ unit: "slave_2", layout: "compact" });
    push(
      makeRoomPayload({
        humidity_extract_air: 72,
        dew_point_extract_air: 16.0,
        mold_risk: "high",
        mold_risk_basis: "extract_air",
        mold_risk_extract_air_moving: false,
        alerts: [moldAlert],
      }),
    );
    await card.updateComplete;
    expect(findMetricByText(card, "72%")?.classList.contains("is-warn")).toBe(true);
    const stoppedWrap = shadowOf(card).querySelector(".mv-metrics-grid .mv-mold-risk-wrap");
    expect(stoppedWrap?.classList.contains("mv-chip")).toBe(true);
    expect(stoppedWrap?.classList.contains("is-warn")).toBe(true);
    expect(stoppedWrap?.classList.contains("is-stopped")).toBe(true);
    const stoppedBtn = stoppedWrap?.querySelector<HTMLButtonElement>("button.mv-chip-main");
    expect(stoppedBtn).not.toBeNull();
    expect(stoppedBtn?.textContent?.trim()).toBe("Mold risk · fan off");
    const stoppedTip = stoppedWrap?.querySelector<HTMLElement & { text: string }>("mv-tooltip");
    expect(stoppedTip?.text).toContain(ROOM_CARD_I18N.en.mold_risk_tooltip_stopped);
    stoppedBtn?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["sensor.living_rh"]);

    // Hidden when room is offline; top alert surfaces when kpi_mode is "none".
    push(makeRoomPayload({ available: false, mold_risk: "high", alerts: [moldAlert] }));
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-mold-risk-wrap")).toBeNull();

    push(makeRoomPayload({ available: true, mold_risk: "elevated", alerts: [moldAlert] }));
    card.setConfig({ unit: "slave_2", layout: "full", kpi_mode: "none" });
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-mold-risk-wrap")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-alert-stack .mv-alert-row")).not.toBeNull();
  });

  it("renders labeled ACH metric without extra tooltip button, suppresses when stopped/zero, and keeps more-info fallback", async () => {
    const { card, push } = await mountSubscribedRoomCard({
      air_change_rate: 0.75,
      room_volume_m3: 53.5,
      entities: {
        ...makeRoomPayload().entities,
        air_change_rate: "sensor.living_ach",
        supply_air_flow: "sensor.living_supply_flow",
      },
    });

    const achBtn = findMetricByText(card, "0.75 h⁻¹") as HTMLButtonElement | undefined;
    expect(achBtn).toBeDefined();
    expect(achBtn?.querySelector(".mv-kpi-chip-label")?.textContent).toBe("ACH");
    expect(achBtn?.querySelector(".mv-kpi-chip-val")?.textContent).toBe("0.75 h⁻¹");
    expect(achBtn?.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:weather-windy");
    expect(achBtn?.getAttribute("title")).toBe(
      "Air change rate (0.75 h⁻¹ for 53.5 m³ room volume).",
    );
    expect(achBtn?.getAttribute("aria-label")).toBe(
      "ACH 0.75 h⁻¹ — Air change rate (0.75 h⁻¹ for 53.5 m³ room volume).",
    );
    // No separate (?) tooltip button next to ACH.
    expect(shadowOf(card).querySelector(".mv-metrics-grid mv-tooltip")).toBeNull();

    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    achBtn?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["sensor.living_ach"]);

    // Without air_change_rate entity or room_volume_m3, falls back to supply_air_flow and omits title/aria-label.
    moreInfo.clear();
    push(
      makeRoomPayload({
        air_change_rate: 0.5,
        room_volume_m3: null,
        entities: {
          ...makeRoomPayload().entities,
          supply_air_flow: "sensor.living_supply_flow",
        },
      }),
    );
    await card.updateComplete;
    const fallbackAchBtn = findMetricByText(card, "0.50 h⁻¹") as HTMLButtonElement | undefined;
    expect(fallbackAchBtn).toBeDefined();
    expect(fallbackAchBtn?.hasAttribute("title")).toBe(false);
    expect(fallbackAchBtn?.hasAttribute("aria-label")).toBe(false);
    fallbackAchBtn?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["sensor.living_supply_flow"]);

    // Suppressed cleanly when air_change_rate is 0 or room is stopped.
    push(makeRoomPayload({ air_change_rate: 0, room_volume_m3: 48 }));
    await card.updateComplete;
    expect(shadowOf(card).textContent).not.toContain("h⁻¹");

    push(
      makeRoomPayload({
        operation_mode: "off",
        supply_level: 0,
        extract_level: 0,
        air_change_rate: 0.4,
        room_volume_m3: 48,
      }),
    );
    await card.updateComplete;
    expect(shadowOf(card).textContent).not.toContain("h⁻¹");

    // Visible in overview mode, hidden in air_quality and none modes, and hidden when offline.
    push(makeRoomPayload({ air_change_rate: 0.5, room_volume_m3: null }));
    card.setConfig({ unit: "slave_2", layout: "full", kpi_mode: "overview" });
    await card.updateComplete;
    expect(findMetricByText(card, "0.50 h⁻¹")).toBeDefined();

    card.setConfig({ unit: "slave_2", layout: "full", kpi_mode: "air_quality" });
    await card.updateComplete;
    expect(findMetricByText(card, "0.50 h⁻¹")).toBeUndefined();

    card.setConfig({ unit: "slave_2", layout: "full", kpi_mode: "all" });
    push(makeRoomPayload({ available: false, air_change_rate: 0.75, room_volume_m3: 40 }));
    await card.updateComplete;
    expect(findMetricByText(card, "0.75 h⁻¹")).toBeUndefined();
  });

  it("formats dew point, mold risk, and air change rate cleanly in German locale", async () => {
    const { card } = await mountSubscribedRoomCard(
      {
        language: "de",
        humidity_extract_air: 71,
        dew_point_extract_air: 15.8,
        mold_risk: "high",
        mold_risk_basis: "surface_temperature",
        mold_risk_surface_rh: 86,
        mold_risk_dew_point_margin_k: 1.7,
        mold_risk_extract_air_moving: false,
        air_change_rate: 0.85,
        room_volume_m3: 48,
      },
      { unit: "slave_2", layout: "full", language: "de" },
      { language: "de" },
    );

    const humDe = findMetricByText(card, "71\u00a0%");
    expect(humDe?.getAttribute("title")).toBe("Taupunkt 15,8\u00a0°C");
    expect(humDe?.querySelector(".mv-kpi-chip-sub")?.textContent).toBe("· TP 15,8\u00a0°C");
    expect(humDe?.classList.contains("is-warn")).toBe(true);

    const moldWrap = shadowOf(card).querySelector(".mv-callouts-row .mv-mold-risk-wrap");
    expect(moldWrap?.classList.contains("mv-chip")).toBe(true);
    expect(moldWrap?.classList.contains("is-warn")).toBe(true);
    expect(moldWrap?.classList.contains("is-stopped")).toBe(true);
    expect(moldWrap?.querySelector("button.mv-chip-main")?.textContent?.trim()).toBe(
      "Schimmelrisiko · Lüfter aus",
    );
    const moldTip = moldWrap?.querySelector<HTMLElement & { text: string }>("mv-tooltip");
    expect(moldTip?.text).toContain("~86\u00a0% rF");
    expect(moldTip?.text).toContain("1,7\u00a0°C über Taupunkt");
    expect(moldTip?.text).toContain("15,8\u00a0°C");
    expect(moldTip?.text).not.toContain("reale Risiko hängt");
    expect(moldTip?.text).toContain(ROOM_CARD_I18N.de.mold_risk_tooltip_stopped);

    const achDe = findMetricByText(card, "0,85\u00a0h⁻¹");
    expect(achDe?.querySelector(".mv-kpi-chip-label")?.textContent).toBe("Luftwechsel");
    expect(achDe?.getAttribute("title")).toBe(
      "Luftwechselrate (0,85\u00a0h⁻¹ bei 48\u00a0m³ Raumvolumen).",
    );
  });
});
