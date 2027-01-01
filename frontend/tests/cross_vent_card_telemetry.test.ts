import { describe, expect, it, vi } from "vitest";

import { MeltemCrossVentilationCard } from "../src/cards/cross_vent/cross-vent-card.ts";
import { defineElementOnce } from "../src/registry.ts";
import {
  clickButton,
  mountSubCrossVentCard,
  queryRequired,
  setUnitRole,
} from "./helpers/cross_vent.ts";
import {
  makeActiveCrossVentilation,
  makeCrossVentPayload as makePayload,
  makeCrossVentUnit as makeUnit,
} from "./helpers/fixtures.ts";
import { captureEvents } from "./helpers/hass.ts";

defineElementOnce("mv-test-cross-vent-card", MeltemCrossVentilationCard);

describe("MeltemCrossVentilationCard telemetry & airflow preview", () => {
  it("formats °F/K temperatures, falls back to outdoor entity units, and wires header more-info chips", async () => {
    const moreInfo = captureEvents<{ entityId: string }>(window, "hass-more-info");

    const { card, hass, push } = await mountSubCrossVentCard(
      makePayload({
        entry_id: "units_house",
        outdoor_air_temperature: 15.0,
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living Room",
            extract_air_temperature: 25.0,
            humidity_extract_air: 45,
            co2_extract_air: 550,
            entities: {
              extract_air_temperature: "sensor.living_extract_temp",
              outdoor_air_temperature: "sensor.living_outdoor_temp",
            },
          }),
          makeUnit({
            key: "slave_3",
            name: "Bedroom",
            extract_air_temperature: 22.0,
            humidity_extract_air: 48,
            co2_extract_air: 550,
            entities: {
              extract_air_temperature: "sensor.bed_extract_temp",
            },
          }),
        ],
      }),
      { show_header: true },
      {
        states: {
          "sensor.living_extract_temp": {
            state: "77.0",
            last_updated: "2026-12-22T20:00:00Z",
            attributes: { unit_of_measurement: "°F" },
          },
          "sensor.living_outdoor_temp": {
            state: "59.0",
            last_updated: "2026-12-22T20:00:00Z",
            attributes: { unit_of_measurement: "°F" },
          },
        },
      },
      ".mv-cv-header-right",
    );

    // °F unit formatting in header chip, unit context, and summer cooling suggestion.
    const headerButtons = card.shadowRoot?.querySelectorAll<HTMLButtonElement>(
      ".mv-cv-header-right button.mv-chip",
    );
    expect(headerButtons).toHaveLength(1);
    expect(headerButtons?.[0]?.textContent).toContain("59.0\u00a0°F");
    expect(
      queryRequired(card, '[data-unit-key="slave_2"] .mv-cv-unit-context').textContent,
    ).toContain("77.0\u00a0°F");
    expect(queryRequired(card, '[data-suggestion-kind="summer_cooling"]').textContent).toContain(
      "77.0\u00a0°F (outdoor 59.0\u00a0°F)",
    );

    // Clicking outdoor temperature chip opens native hass-more-info.
    headerButtons?.[0]?.click();
    expect(moreInfo.events).toEqual([{ entityId: "sensor.living_outdoor_temp" }]);

    // Summer cooling suggestion falls back to outdoor_air_temperature entity unit when extract_air_temperature entity is absent.
    push(
      makePayload({
        entry_id: "units_house",
        outdoor_air_temperature: 15.0,
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living Room",
            extract_air_temperature: 25.0,
            co2_extract_air: 550,
            humidity_extract_air: 45,
            entities: { outdoor_air_temperature: "sensor.living_outdoor_temp" },
          }),
          makeUnit({
            key: "slave_3",
            name: "Bedroom",
            extract_air_temperature: 22.0,
            co2_extract_air: 550,
            humidity_extract_air: 45,
            entities: {},
          }),
        ],
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, '[data-suggestion-kind="summer_cooling"]').textContent).toContain(
      "77.0\u00a0°F (outdoor 59.0\u00a0°F)",
    );

    // Kelvin unit system fallback when entity states lack unit_of_measurement.
    card.hass = {
      ...hass,
      states: {},
      config: { unit_system: { temperature: "K" } },
    };
    push(makePayload({ entry_id: "units_house", outdoor_air_temperature: 5.0 }));
    await card.updateComplete;
    expect(queryRequired(card, ".mv-cv-header-right").textContent).toContain("278.1\u00a0K");

    // Offline gateway status pill opens gateway_connectivity more-info.
    moreInfo.clear();
    push(makePayload({ entry_id: "units_house", gateway_connected: false }));
    await card.updateComplete;
    clickButton(card, ".mv-cv-header-right button.mv-chip.is-error");
    expect(moreInfo.events).toEqual([{ entityId: "binary_sensor.meltem_gateway_conn" }]);
  });

  it("guards non-finite telemetry, null unit flows with sensor context, and NaN max_airflow preview pills", async () => {
    const { card, push } = await mountSubCrossVentCard(
      makePayload({
        entry_id: "nonfinite_house",
        gateway_connected: false,
        max_common_airflow: Number.NaN,
        outdoor_air_temperature: Number.NaN,
        active_cross_ventilation: makeActiveCrossVentilation({
          active: true,
          supply_units: ["Living"],
          extract_units: ["Bath"],
          supply_flow: Number.NaN,
          extract_flow: Number.POSITIVE_INFINITY,
        }),
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living",
            max_airflow: Number.NaN,
            extract_air_temperature: Number.NaN,
            humidity_extract_air: Number.POSITIVE_INFINITY,
            co2_extract_air: Number.NaN,
            supply_air_flow: Number.NaN,
            extract_air_flow: Number.NaN,
          }),
          makeUnit({
            key: "slave_3",
            name: "Bath",
            profile: "s_plain",
            supply_air_flow: null,
            extract_air_flow: null,
          }),
        ],
      }),
    );

    expect(card.shadowRoot?.textContent).not.toContain("NaN");
    expect(card.shadowRoot?.textContent).not.toContain("Infinity");
    expect(card.shadowRoot?.querySelector(".mv-cv-unit-context")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-cv-neutral-note")).toBeNull();
    const bannerFlow = queryRequired(card, ".mv-cross-banner-flow").textContent ?? "";
    expect(bannerFlow).toContain("Living (— m³/h)");
    expect(bannerFlow).toContain("Bath (— m³/h)");

    // Assigning roles with NaN max_airflow renders overloaded SR text with safe 0 m³/h cap (never "NaN").
    await setUnitRole(card, "slave_2", "supply");
    await setUnitRole(card, "slave_3", "extract");
    expect(queryRequired(card, ".mv-cv-flow-pill.is-overloaded .mv-sr-only").textContent).toContain(
      "exceeds max 0 m³/h",
    );

    // Unit with valid sensor context but null flows renders sensor context without the fan-flow chip.
    push(
      makePayload({
        entry_id: "nonfinite_house",
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living",
            extract_air_temperature: 22.4,
            humidity_extract_air: 51,
            co2_extract_air: 740,
            supply_air_flow: null,
            extract_air_flow: null,
          }),
          makeUnit({ key: "slave_3", name: "Bath", profile: "s_plain" }),
        ],
      }),
    );
    await card.updateComplete;
    const livingCtx = queryRequired(card, '[data-unit-key="slave_2"] .mv-cv-unit-context');
    expect(livingCtx.textContent).toContain("22.4\u00a0°C");
    expect(livingCtx.querySelector('ha-icon[icon="mdi:fan"]')).toBeNull();
  });

  it("renders architectural preview across balanced, overpressure, underpressure, 4+4 multi-room, offline, unique UID, and visibility-paused states", async () => {
    const ioCallbacks: IntersectionObserverCallback[] = [];
    class FakeIntersectionObserver {
      constructor(cb: IntersectionObserverCallback) {
        ioCallbacks.push(cb);
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);

    const activePayload = makePayload({
      entry_id: "stage_house",
      active_cross_ventilation: makeActiveCrossVentilation({
        active: true,
        supply_units: ["Living Room", "Bedroom"],
        extract_units: ["Bath"],
        supply_flow: 60,
        extract_flow: 60,
      }),
      units: [
        makeUnit({
          key: "slave_2",
          name: "Living Room",
          supply_air_flow: 30,
          extract_air_flow: 0,
          write_status: "pending",
        }),
        makeUnit({ key: "slave_3", name: "Bedroom", supply_air_flow: 30, extract_air_flow: 0 }),
        makeUnit({ key: "slave_4", name: "Bath", supply_air_flow: 0, extract_air_flow: 60 }),
      ],
    });

    const { card: cardA, push } = await mountSubCrossVentCard(activePayload, { show_header: true });
    const { card: cardB } = await mountSubCrossVentCard(activePayload, { show_header: true });

    // Balanced preview omits duplicate header pill while Iso Glass Stage shows exact delta & Balanced,
    // has zero <text> nodes, unique gradient IDs across 2 cards, and active WAAPI flow rates.
    const svgA = queryRequired<SVGSVGElement>(cardA, ".mv-cv-stage .mv-hf-svg");
    const svgB = queryRequired<SVGSVGElement>(cardB, ".mv-cv-stage .mv-hf-svg");
    expect(svgA.querySelectorAll("text")).toHaveLength(0);
    expect(svgA.getAttribute("viewBox")).toBe("0 0 420 132");
    expect(svgA.classList.contains("is-unbalanced")).toBe(false);
    expect(svgA.classList.contains("is-xray")).toBe(true);
    expect(cardA.shadowRoot?.querySelector(".mv-cv-preview-head .mv-chip")).toBeNull();
    expect(queryRequired(cardA, ".mv-cv-stage .mv-hf-balance-pill").textContent).toContain(
      "Balanced",
    );
    expect(cardA.shadowRoot?.querySelector(".mv-cv-imbalance-note")).toBeNull();
    const flowLines = Array.from(svgA.querySelectorAll(".mv-hf-flow-line"));
    expect(flowLines).toHaveLength(9);
    for (const line of flowLines) {
      expect(Number(line.getAttribute("data-mv-rate"))).toBeGreaterThan(0);
    }

    const gradsA = Array.from(svgA.querySelectorAll("linearGradient")).map((el) => el.id);
    const gradsB = Array.from(svgB.querySelectorAll("linearGradient")).map((el) => el.id);
    expect(gradsA).toHaveLength(7);
    expect(gradsB).toHaveLength(7);
    expect(gradsA[0]).not.toBe(gradsB[0]);
    expect(gradsA[1]).not.toBe(gradsB[1]);

    // Toggling auto-balance OFF with 2 supply vs 1 extract switches to overpressure warn state + imbalance note + fireplace warning.
    clickButton(cardA, ".mv-cv-balance-btn");
    await cardA.updateComplete;
    expect(queryRequired(cardA, ".mv-cv-preview").classList.contains("is-unbalanced")).toBe(true);
    expect(queryRequired(cardA, ".mv-hf-svg").classList.contains("is-unbalanced")).toBe(true);
    expect(cardA.shadowRoot?.querySelector(".mv-cv-preview-head .mv-chip")).toBeNull();
    expect(queryRequired(cardA, ".mv-cv-stage .mv-hf-balance-pill").textContent).toContain("+30");
    expect(queryRequired(cardA, ".mv-cv-stage .mv-hf-balance-pill").textContent).toContain(
      "Overpressure",
    );
    expect(queryRequired(cardA, ".mv-cv-imbalance-note").textContent).toContain("Auto-balance off");
    expect(queryRequired(cardA, ".mv-cv-unbalanced-warning").textContent).toContain("+30 m³/h");

    // Swapping direction switches to underpressure (−30 m³/h · Underpressure).
    clickButton(cardA, ".mv-cv-swap-btn");
    await cardA.updateComplete;
    expect(queryRequired(cardA, ".mv-cv-stage .mv-hf-balance-pill").textContent).toContain(
      "\u221230",
    );
    expect(queryRequired(cardA, ".mv-cv-stage .mv-hf-balance-pill").textContent).toContain(
      "Underpressure",
    );
    expect(queryRequired(cardA, ".mv-cv-stage .mv-hf-balance-pill").getAttribute("title")).toBe(
      "Underpressure",
    );
    expect(queryRequired(cardA, ".mv-cv-unbalanced-warning").textContent).toContain(
      "\u221230 m³/h",
    );
    expect(queryRequired(cardA, ".mv-cv-flow-pill.is-supply").getAttribute("title")).toBe("Bath");

    // Auto-balance OFF with equal supply/extract groups (delta === 0) stays balanced with no warning note or safety alert.
    await setUnitRole(cardA, "slave_2", "neutral");
    expect(queryRequired(cardA, ".mv-cv-preview").classList.contains("is-unbalanced")).toBe(false);
    expect(cardA.shadowRoot?.querySelector(".mv-cv-imbalance-note")).toBeNull();
    expect(cardA.shadowRoot?.querySelector(".mv-cv-unbalanced-warning")).toBeNull();

    // Unbalanced draft alongside an already-unbalanced unchanged unit renders BOTH footer notes together.
    push(
      makePayload({
        entry_id: "stage_house",
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living Room",
            supply_air_flow: 45,
            extract_air_flow: 20,
          }),
          makeUnit({ key: "slave_3", name: "Bedroom", supply_air_flow: 30, extract_air_flow: 30 }),
          makeUnit({ key: "slave_4", name: "Bath", supply_air_flow: 30, extract_air_flow: 30 }),
          makeUnit({ key: "slave_5", name: "Kitchen", supply_air_flow: 30, extract_air_flow: 30 }),
        ],
      }),
    );
    await cardA.updateComplete;
    await setUnitRole(cardA, "slave_5", "extract");
    expect(queryRequired(cardA, ".mv-cv-preview").classList.contains("is-unbalanced")).toBe(true);
    expect(queryRequired(cardA, ".mv-cv-imbalance-note").textContent).toContain("Auto-balance off");
    expect(queryRequired(cardA, ".mv-cv-neutral-note").textContent).toContain("Living Room");

    // Restore original active payload (with pending banner) before visibility pause checks.
    push(activePayload);
    await cardA.updateComplete;
    await setUnitRole(cardA, "slave_2", "supply");
    await setUnitRole(cardA, "slave_3", "supply");
    await setUnitRole(cardA, "slave_4", "extract");

    // IntersectionObserver & document visibilitychange pause stage SVG, WAAPI animations, slider, and pending banner chip.
    const sliderA = queryRequired<{ paused: boolean } & Element>(cardA, "mv-airflow-slider");
    expect(sliderA.paused).toBe(false);
    expect(queryRequired(cardA, ".mv-hf-svg").classList.contains("is-paused")).toBe(false);
    expect(queryRequired(cardA, ".mv-cv-banner-pending").classList.contains("is-paused")).toBe(
      false,
    );
    ioCallbacks[0]?.(
      [{ isIntersecting: false } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    await cardA.updateComplete;
    expect(sliderA.paused).toBe(true);
    expect(queryRequired(cardA, ".mv-hf-svg").classList.contains("is-paused")).toBe(true);
    expect(queryRequired(cardA, ".mv-cv-banner-pending").classList.contains("is-paused")).toBe(
      true,
    );
    ioCallbacks[0]?.(
      [{ isIntersecting: true } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    await cardA.updateComplete;
    expect(sliderA.paused).toBe(false);
    expect(queryRequired(cardA, ".mv-hf-svg").classList.contains("is-paused")).toBe(false);

    const origHidden = Object.getOwnPropertyDescriptor(document, "hidden");
    try {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
      await cardA.updateComplete;
      expect(sliderA.paused).toBe(true);
      expect(queryRequired(cardA, ".mv-hf-svg").classList.contains("is-paused")).toBe(true);
      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
      document.dispatchEvent(new Event("visibilitychange"));
      await cardA.updateComplete;
      expect(sliderA.paused).toBe(false);
      expect(queryRequired(cardA, ".mv-hf-svg").classList.contains("is-paused")).toBe(false);
    } finally {
      if (origHidden) {
        Object.defineProperty(document, "hidden", origHidden);
      } else {
        Reflect.deleteProperty(document, "hidden");
      }
    }

    // Gateway offline switches preview SVG waves to static idle guides.
    push({ ...activePayload, gateway_connected: false });
    await cardA.updateComplete;
    expect(cardA.shadowRoot?.querySelectorAll(".mv-hf-flow-line")).toHaveLength(0);
    expect(cardA.shadowRoot?.querySelectorAll(".mv-hf-guide.is-idle")).toHaveLength(2);

    // prefers-reduced-motion: reduce cancels WAAPI flow animations (data-mv-rate="0") cleanly.
    const origMatchMedia = window.matchMedia;
    try {
      let reduced = true;
      const listeners = new Set<(ev: MediaQueryListEvent) => void>();
      window.matchMedia = vi.fn().mockImplementation((query: string) => ({
        matches: query.includes("prefers-reduced-motion") ? reduced : false,
        media: query,
        onchange: null,
        addEventListener: (_type: string, cb: (ev: MediaQueryListEvent) => void) => {
          listeners.add(cb);
        },
        removeEventListener: (_type: string, cb: (ev: MediaQueryListEvent) => void) => {
          listeners.delete(cb);
        },
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => true,
      })) as unknown as typeof window.matchMedia;

      const { card: rmCard } = await mountSubCrossVentCard(activePayload, { show_header: true });
      for (const line of rmCard.shadowRoot?.querySelectorAll(".mv-hf-flow-line") ?? []) {
        expect(line.getAttribute("data-mv-rate")).toBe("0");
      }
      reduced = false;
      for (const cb of listeners) {
        cb({ matches: false } as MediaQueryListEvent);
      }
      await rmCard.updateComplete;
      for (const line of rmCard.shadowRoot?.querySelectorAll(".mv-hf-flow-line") ?? []) {
        expect(Number(line.getAttribute("data-mv-rate"))).toBeGreaterThan(0);
      }
      rmCard.remove();
    } finally {
      window.matchMedia = origMatchMedia;
    }

    // Multi-room 4+4 assignment renders all 4 supply and 4 extract room chips in aligned groups.
    const eightUnits = Array.from({ length: 8 }, (_, idx) =>
      makeUnit({
        key: `slave_${idx + 2}`,
        name: `Room ${idx + 1}`,
        supply_air_flow: idx < 4 ? 25 : 0,
        extract_air_flow: idx < 4 ? 0 : 25,
      }),
    );
    const { card: bigCard } = await mountSubCrossVentCard(
      makePayload({
        entry_id: "big_house",
        active_cross_ventilation: makeActiveCrossVentilation({
          active: true,
          supply_units: ["Room 1", "Room 2", "Room 3", "Room 4"],
          extract_units: ["Room 5", "Room 6", "Room 7", "Room 8"],
          supply_flow: 100,
          extract_flow: 100,
        }),
        units: eightUnits,
      }),
      { show_header: true },
    );
    expect(bigCard.shadowRoot?.querySelectorAll(".mv-cv-flow-pill.is-supply")).toHaveLength(4);
    expect(bigCard.shadowRoot?.querySelectorAll(".mv-cv-flow-pill.is-extract")).toHaveLength(4);
    expect(queryRequired(bigCard, ".mv-cv-stage-side.is-supply .mv-cv-stage-val").textContent).toBe(
      "100",
    );
    expect(
      queryRequired(bigCard, ".mv-cv-stage-side.is-extract .mv-cv-stage-val").textContent,
    ).toBe("100");

    cardB.remove();
    bigCard.remove();
  });
});
