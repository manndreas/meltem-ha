import { describe, expect, it } from "vitest";

import { MeltemRoomCard } from "../src/cards/room/room-card.ts";
import { ROOM_CARD_I18N } from "../src/generated/i18n/room.ts";
import { defineElementOnce } from "../src/registry.ts";
import { makeRoomPayload } from "./helpers/fixtures.ts";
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
    expect(shadowOf(card).querySelector(".mv-mold-risk-wrap")).toBeNull();
    expect(shadowOf(card).querySelector(".mv-ach-wrap")).toBeNull();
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

    // Full layout: humidity button carries dew point title while dehumidification tooltip stays intact.
    const humidityBtn = findMetricByText(card, "52%");
    expect(humidityBtn?.getAttribute("title")).toBe("Dew point 11.2\u00a0°C");
    const dehumTip = shadowOf(card).querySelector<HTMLElement & { text: string }>(
      ".mv-callouts-row mv-tooltip",
    );
    expect(dehumTip?.text).toContain("6.4 g/m³");

    // Live switch to imperial °F updates dew point tooltip immediately in subscribed mode.
    card.hass = {
      ...hass,
      config: { unit_system: { temperature: "°F" } },
    };
    await card.updateComplete;
    expect(findMetricByText(card, "52%")?.getAttribute("title")).toBe("Dew point 52.2\u00a0°F");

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

    // Compact layout preserves both dew point humidity title and dehumidification tooltip.
    card.setConfig({ unit: "slave_2", layout: "compact" });
    await card.updateComplete;
    expect(findMetricByText(card, "52%")?.getAttribute("title")).toBe("Dew point 52.2\u00a0°F");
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

  it("renders calm mold risk chips for elevated/high states, surface vs extract bases, stopped fan note, and more-info fallbacks", async () => {
    const { card, push } = await mountSubscribedRoomCard({
      humidity_extract_air: 69,
      dew_point_extract_air: 15.6,
      mold_risk: "elevated",
      mold_risk_basis: "extract_air",
      mold_risk_extract_air_moving: true,
      entities: {
        ...makeRoomPayload().entities,
        mold_risk: "sensor.living_mold_risk",
        dew_point_extract_air: "sensor.living_dew_point",
      },
    });

    const elevatedWrap = shadowOf(card).querySelector(".mv-callouts-row .mv-mold-risk-wrap");
    expect(elevatedWrap).not.toBeNull();
    const elevatedBtn = elevatedWrap?.querySelector<HTMLButtonElement>("button.mv-chip.is-warn");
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
    expect(elevatedTip?.text).toContain(ROOM_CARD_I18N.en.mold_risk_disclaimer);
    expect(elevatedTip?.text).not.toContain(ROOM_CARD_I18N.en.mold_risk_tooltip_stopped);

    // Click dispatches more-info for mold_risk entity first.
    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    elevatedBtn?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["sensor.living_mold_risk"]);

    // High risk on surface_temperature basis renders error tone, surface RH, margin K, and falls back to dew_point entity.
    moreInfo.clear();
    push(
      makeRoomPayload({
        dew_point_extract_air: 13.8,
        mold_risk: "high",
        mold_risk_basis: "surface_temperature",
        mold_risk_surface_rh: 85,
        mold_risk_dew_point_margin_k: 1.9,
        mold_risk_extract_air_moving: true,
        entities: {
          ...makeRoomPayload().entities,
          dew_point_extract_air: "sensor.living_dew_point",
        },
      }),
    );
    await card.updateComplete;
    const highWrap = shadowOf(card).querySelector(".mv-callouts-row .mv-mold-risk-wrap");
    const highBtn = highWrap?.querySelector<HTMLButtonElement>("button.mv-chip.is-error");
    expect(highBtn?.textContent?.trim()).toBe("Mold risk (est.)");
    const highTip = highWrap?.querySelector<HTMLElement & { text: string }>("mv-tooltip");
    expect(highTip?.text).toContain("85% surface RH");
    expect(highTip?.text).toContain("margin 1.9 K");
    expect(highTip?.text).toContain("13.8\u00a0°C");
    expect(highTip?.text).toContain(ROOM_CARD_I18N.en.mold_risk_disclaimer);
    highBtn?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["sensor.living_dew_point"]);

    // Stopped extract fan softens tone to neutral muted, appends stopped note, and falls back to humidity entity in compact layout.
    moreInfo.clear();
    card.setConfig({ unit: "slave_2", layout: "compact" });
    push(
      makeRoomPayload({
        humidity_extract_air: 72,
        dew_point_extract_air: 16.0,
        mold_risk: "high",
        mold_risk_basis: "extract_air",
        mold_risk_extract_air_moving: false,
      }),
    );
    await card.updateComplete;
    const stoppedWrap = shadowOf(card).querySelector(".mv-metrics-grid .mv-mold-risk-wrap");
    const stoppedBtn = stoppedWrap?.querySelector<HTMLButtonElement>(
      "button.mv-metric-item.is-muted",
    );
    expect(stoppedBtn).not.toBeNull();
    expect(stoppedBtn?.classList.contains("is-error")).toBe(false);
    expect(stoppedBtn?.classList.contains("is-warn")).toBe(false);
    const stoppedTip = stoppedWrap?.querySelector<HTMLElement & { text: string }>("mv-tooltip");
    expect(stoppedTip?.text).toContain(ROOM_CARD_I18N.en.mold_risk_tooltip_stopped);
    stoppedBtn?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["sensor.living_rh"]);

    // Hidden when room is offline or kpi_mode is "none".
    push(makeRoomPayload({ available: false, mold_risk: "high" }));
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-mold-risk-wrap")).toBeNull();

    push(makeRoomPayload({ available: true, mold_risk: "elevated" }));
    card.setConfig({ unit: "slave_2", layout: "full", kpi_mode: "none" });
    await card.updateComplete;
    expect(shadowOf(card).querySelector(".mv-mold-risk-wrap")).toBeNull();
  });

  it("renders air change rate KPI chip with volume tooltip, KPI-mode gating, and more-info fallback", async () => {
    const { card, push } = await mountSubscribedRoomCard({
      air_change_rate: 0.75,
      room_volume_m3: 53.5,
      entities: {
        ...makeRoomPayload().entities,
        air_change_rate: "sensor.living_ach",
        supply_air_flow: "sensor.living_supply_flow",
      },
    });

    const achWrap = shadowOf(card).querySelector(".mv-metrics-grid .mv-ach-wrap");
    expect(achWrap).not.toBeNull();
    const achBtn = achWrap?.querySelector<HTMLButtonElement>("button.mv-metric-item");
    expect(achBtn?.textContent?.trim()).toBe("0.75 h⁻¹");
    expect(achBtn?.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:weather-windy");
    const achTip = achWrap?.querySelector<HTMLElement & { text: string; label: string }>(
      "mv-tooltip",
    );
    expect(achTip?.closest("button")).toBeNull();
    expect(achTip?.text).toBe("Estimated air change rate (0.75 h⁻¹ for 53.5 m³ room volume).");

    const moreInfo = captureEvents<{ entityId: string }>(card, "hass-more-info");
    achBtn?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["sensor.living_ach"]);

    // Without air_change_rate entity or room_volume_m3, falls back to supply_air_flow and omits tooltip.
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
    expect(shadowOf(card).querySelector(".mv-ach-wrap")).toBeNull();
    const fallbackAchBtn = findMetricByText(card, "0.50 h⁻¹") as HTMLButtonElement | undefined;
    expect(fallbackAchBtn).toBeDefined();
    fallbackAchBtn?.click();
    expect(moreInfo.events.map((e) => e.entityId)).toEqual(["sensor.living_supply_flow"]);

    // Visible in overview mode, hidden in air_quality and none modes, and hidden when offline.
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

    expect(findMetricByText(card, "71\u00a0%")?.getAttribute("title")).toBe(
      "Taupunkt 15,8\u00a0°C",
    );

    const moldWrap = shadowOf(card).querySelector(".mv-callouts-row .mv-mold-risk-wrap");
    expect(moldWrap?.querySelector(".mv-chip.is-muted")?.textContent?.trim()).toBe(
      "Schimmelrisiko (Schätzung)",
    );
    const moldTip = moldWrap?.querySelector<HTMLElement & { text: string }>("mv-tooltip");
    expect(moldTip?.text).toContain("86\u00a0% Oberflächen-rF");
    expect(moldTip?.text).toContain("Abstand 1,7\u00a0K");
    expect(moldTip?.text).toContain("Taupunkt 15,8\u00a0°C");
    expect(moldTip?.text).toContain(ROOM_CARD_I18N.de.mold_risk_disclaimer);
    expect(moldTip?.text).toContain(ROOM_CARD_I18N.de.mold_risk_tooltip_stopped);

    const achWrap = shadowOf(card).querySelector(".mv-metrics-grid .mv-ach-wrap");
    expect(achWrap?.textContent).toContain("0,85\u00a0h⁻¹");
    const achTip = achWrap?.querySelector<HTMLElement & { text: string }>("mv-tooltip");
    expect(achTip?.text).toBe(
      "Geschätzte Luftwechselrate (0,85\u00a0h⁻¹ bei 48\u00a0m³ Raumvolumen).",
    );
  });
});
