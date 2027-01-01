import { render } from "lit";
import { describe, expect, it, vi } from "vitest";

import {
  computeCrossVentPressureSummary,
  computeFlowRatio,
  computeHouseFlowAnimationRates,
  computeImbalanceStrokeWidths,
  computePressureBalanceBar,
  computeTreeSway,
  formatCrossVentSideBreakdown,
  HOUSE_FLOW_DASH_PERIOD,
  HOUSE_FLOW_INTERIOR_DASH_PERIOD,
} from "../src/cards/house_flow/house-flow-logic.ts";
import {
  type HouseFlowSvgOptions,
  nextHouseFlowSvgUid,
  renderHouseFlowSvg,
  renderPressureBalanceBar,
  syncHouseFlowAnimations,
} from "../src/cards/house_flow/house-flow-svg.ts";
import { makeHouseUnit } from "./helpers/fixtures.ts";

function renderSvgToDom(opts: HouseFlowSvgOptions): SVGSVGElement {
  const host = document.createElement("div");
  render(renderHouseFlowSvg(opts), host);
  const svgEl = host.querySelector<SVGSVGElement>("svg.mv-hf-svg");
  if (!svgEl) {
    throw new Error("Expected rendered svg.mv-hf-svg");
  }
  return svgEl;
}

describe("shared flow motion & house-flow pure helpers", () => {
  it("computes continuous WAAPI playback rates, flow ratios, tree sway, and pressure bar geometry", () => {
    expect(HOUSE_FLOW_DASH_PERIOD).toBe(80);
    expect(HOUSE_FLOW_INTERIOR_DASH_PERIOD).toBe(40);
    expect(
      computeHouseFlowAnimationRates({
        supplyFlow: 100,
        extractFlow: 100,
        supplyMax: 200,
        extractMax: 200,
        active: false,
      }),
    ).toEqual({ supplyRate: 0, extractRate: 0, interiorRate: 0 });

    const balanced = computeHouseFlowAnimationRates({
      supplyFlow: 100,
      extractFlow: 100,
      supplyMax: 200,
      extractMax: 200,
      active: true,
    });
    expect(balanced.supplyRate).toBeCloseTo(1.425, 3);
    expect(balanced.extractRate).toBeCloseTo(1.425, 3);
    expect(balanced.interiorRate).toBeCloseTo(1.425, 3);

    const oneSided = computeHouseFlowAnimationRates({
      supplyFlow: 80,
      extractFlow: 0,
      supplyMax: 100,
      extractMax: 100,
      active: true,
    });
    expect(oneSided.supplyRate).toBeGreaterThan(1.5);
    expect(oneSided.extractRate).toBe(0);
    expect(oneSided.interiorRate).toBe(0);

    const asym = computeHouseFlowAnimationRates({
      supplyFlow: 200,
      extractFlow: 50,
      supplyMax: 200,
      extractMax: 100,
      active: true,
    });
    expect(asym.supplyRate).toBeCloseTo(2.5, 3);
    expect(asym.extractRate).toBeCloseTo(1.425, 3);
    expect(asym.interiorRate).toBeCloseTo(1.425, 3);

    // One invalid max capacity falls back to the other valid side (or 100 when both invalid).
    const invalidSupplyCap = computeHouseFlowAnimationRates({
      supplyFlow: 100,
      extractFlow: 100,
      supplyMax: 0,
      extractMax: 300,
      active: true,
    });
    expect(invalidSupplyCap.supplyRate).toBeCloseTo(2.5, 3);
    expect(invalidSupplyCap.extractRate).toBeCloseTo(invalidSupplyCap.interiorRate, 3);

    const invalidExtractCap = computeHouseFlowAnimationRates({
      supplyFlow: 100,
      extractFlow: 100,
      supplyMax: 300,
      extractMax: Number.NaN,
      active: true,
    });
    expect(invalidExtractCap.extractRate).toBeCloseTo(2.5, 3);
    expect(invalidExtractCap.supplyRate).toBeCloseTo(invalidExtractCap.interiorRate, 3);

    const bothInvalidCap = computeHouseFlowAnimationRates({
      supplyFlow: 50,
      extractFlow: 50,
      supplyMax: 0,
      extractMax: Number.NaN,
      active: true,
    });
    expect(bothInvalidCap.supplyRate).toBeCloseTo(1.425, 3);
    expect(bothInvalidCap.extractRate).toBeCloseTo(1.425, 3);
    expect(bothInvalidCap.interiorRate).toBeCloseTo(1.425, 3);

    // Flow ratios clamp cleanly to [0, 1].
    expect(computeFlowRatio(null, 300)).toBe(0);
    expect(computeFlowRatio(0, 300)).toBe(0);
    expect(computeFlowRatio(-5, 300)).toBe(0);
    expect(computeFlowRatio(150, 300)).toBe(0.5);
    expect(computeFlowRatio(400, 300)).toBe(1);
    expect(computeFlowRatio(50, 0)).toBe(0.5);

    // Tree sway scales with extract ratio and freezes at 0.
    expect(computeTreeSway(0)).toEqual({ deg: "0deg", dur: "6s" });
    expect(computeTreeSway(Number.NaN)).toEqual({ deg: "0deg", dur: "6s" });
    expect(computeTreeSway(1)).toEqual({ deg: "3.80deg", dur: "2.40s" });
    expect(computeTreeSway(0.5)).toEqual({ deg: "2.30deg", dur: "3.80s" });

    // Pressure balance bar computes center-anchored negative, positive, balanced, and unknown geometry.
    expect(computePressureBalanceBar(null)).toEqual({
      known: false,
      direction: "balanced",
      fillStartPct: 50,
      fillWidthPct: 0,
      markerPct: 50,
    });
    expect(computePressureBalanceBar(0)).toEqual({
      known: true,
      direction: "balanced",
      fillStartPct: 50,
      fillWidthPct: 0,
      markerPct: 50,
    });
    expect(computePressureBalanceBar(-5, 140)).toEqual({
      known: true,
      direction: "negative",
      fillStartPct: 46,
      fillWidthPct: 4,
      markerPct: 46,
    });
    expect(computePressureBalanceBar(70, 140)).toEqual({
      known: true,
      direction: "positive",
      fillStartPct: 50,
      fillWidthPct: 25,
      markerPct: 75,
    });
    expect(computePressureBalanceBar(200, 0)).toEqual({
      known: true,
      direction: "positive",
      fillStartPct: 50,
      fillWidthPct: 50,
      markerPct: 100,
    });
  });

  it("computes asymmetric stroke widths only when unbalanced with distinct finite flows", () => {
    expect(computeImbalanceStrokeWidths(80, 60, false)).toEqual({
      supplyWidth: 2.0,
      extractWidth: 2.0,
    });
    expect(computeImbalanceStrokeWidths(80, 60, true)).toEqual({
      supplyWidth: 2.5,
      extractWidth: 1.7,
    });
    expect(computeImbalanceStrokeWidths(40, 80, true)).toEqual({
      supplyWidth: 1.7,
      extractWidth: 2.5,
    });
    expect(computeImbalanceStrokeWidths(60, 60, true)).toEqual({
      supplyWidth: 2.0,
      extractWidth: 2.0,
    });
    expect(computeImbalanceStrokeWidths(null, 60, true)).toEqual({
      supplyWidth: 2.0,
      extractWidth: 2.0,
    });
    expect(computeImbalanceStrokeWidths(80, Number.NaN, true)).toEqual({
      supplyWidth: 2.0,
      extractWidth: 2.0,
    });
  });

  it("formats compact cross-ventilation side breakdowns with descending flow sorting, overflow counts, and fallbacks", () => {
    const units = [
      makeHouseUnit({ key: "u1", name: "Office", supply_air_flow: 30, extract_air_flow: 0 }),
      makeHouseUnit({ key: "u2", name: "Living", supply_air_flow: 45, extract_air_flow: 0 }),
      makeHouseUnit({ key: "u3", name: "Bedroom", supply_air_flow: 30, extract_air_flow: 0 }),
      makeHouseUnit({ key: "u4", name: "   ", supply_air_flow: 50, extract_air_flow: 0 }),
      makeHouseUnit({ key: "u5", name: "Bath", supply_air_flow: 0, extract_air_flow: 60 }),
      makeHouseUnit({ key: "u6", name: "Hall", supply_air_flow: 20, extract_air_flow: 20 }),
    ];

    expect(formatCrossVentSideBreakdown(units, "supply", [])).toBe("Living 45 · Bedroom 30 +1");
    expect(formatCrossVentSideBreakdown(units, "extract", [])).toBe("Bath 60");

    // Two matching rooms without overflow suffix.
    expect(formatCrossVentSideBreakdown(units.slice(0, 2), "supply", [])).toBe(
      "Living 45 · Office 30",
    );

    // Asymmetric non-zero flows, null flows, and sub-0.5 fractional flows are excluded cleanly.
    const edgeUnits = [
      makeHouseUnit({ key: "e1", name: "Asym", supply_air_flow: 40, extract_air_flow: 10 }),
      makeHouseUnit({ key: "e2", name: "NullExt", supply_air_flow: 40, extract_air_flow: null }),
      makeHouseUnit({ key: "e3", name: "Tiny", supply_air_flow: 0.4, extract_air_flow: 0 }),
      makeHouseUnit({ key: "e4", name: "Ärker", supply_air_flow: 30, extract_air_flow: 0 }),
      makeHouseUnit({ key: "e5", name: "Bad", supply_air_flow: 30, extract_air_flow: 0 }),
    ];
    expect(formatCrossVentSideBreakdown(edgeUnits, "supply", [], "de")).toBe("Ärker 30 · Bad 30");

    // Fallback names when unit-level one-sided flows are unavailable.
    const balancedUnits = [
      makeHouseUnit({ key: "b1", name: "Living", supply_air_flow: 35, extract_air_flow: 35 }),
    ];
    expect(
      formatCrossVentSideBreakdown(balancedUnits, "supply", [" Living ", "", "Bedroom", "Office"]),
    ).toBe("Living · Bedroom +1");
    expect(formatCrossVentSideBreakdown(balancedUnits, "extract", ["Bath"])).toBe("Bath");
    expect(formatCrossVentSideBreakdown(balancedUnits, "extract", ["   ", ""])).toBeNull();
    expect(formatCrossVentSideBreakdown([], "supply", [])).toBeNull();
  });

  it("computes cross-ventilation pressure summaries with typographic minus and non-finite guards", () => {
    expect(computeCrossVentPressureSummary(60, 60)).toEqual({
      delta: 0,
      deltaText: "0",
      kind: "balanced",
    });
    expect(computeCrossVentPressureSummary(60.1, 60.4)).toEqual({
      delta: 0,
      deltaText: "0",
      kind: "balanced",
    });
    expect(computeCrossVentPressureSummary(80, 60)).toEqual({
      delta: 20,
      deltaText: "+20",
      kind: "overpressure",
    });
    expect(computeCrossVentPressureSummary(40, 75)).toEqual({
      delta: -35,
      deltaText: "\u221235",
      kind: "underpressure",
    });
    expect(computeCrossVentPressureSummary(Number.NaN, 30)).toEqual({
      delta: -30,
      deltaText: "\u221230",
      kind: "underpressure",
    });
    expect(computeCrossVentPressureSummary(50, Number.POSITIVE_INFINITY)).toEqual({
      delta: 50,
      deltaText: "+50",
      kind: "overpressure",
    });
  });
});

describe("isometric 2.5D glass house SVG & pressure bar renderer", () => {
  it("allocates strictly monotonic SVG UIDs", () => {
    const a = nextHouseFlowSvgUid();
    const b = nextHouseFlowSvgUid();
    expect(b).toBeGreaterThan(a);
  });

  it("renders isometric 2.5D house in normal active, idle, and dark states with 3-strand laminar waves and zero <text>", () => {
    const uid = nextHouseFlowSvgUid();
    const svgEl = renderSvgToDom({
      uid,
      variant: "overview",
      dark: true,
      crossVent: false,
      unbalanced: false,
      supplyActive: true,
      extractActive: true,
      interiorActive: true,
      supplyRatio: 0.4,
      extractRatio: 0.5,
      supplyWidth: 2.0,
      extractWidth: 2.0,
      paused: false,
    });

    expect(svgEl.getAttribute("viewBox")).toBe("0 0 420 132");
    expect(svgEl.getAttribute("direction")).toBe("ltr");
    expect(svgEl.getAttribute("aria-hidden")).toBe("true");
    expect(svgEl.querySelectorAll("text")).toHaveLength(0);
    expect(svgEl.classList.contains("is-dark")).toBe(true);
    expect(svgEl.classList.contains("is-xray")).toBe(false);
    expect(svgEl.classList.contains("is-paused")).toBe(false);
    expect(svgEl.querySelector(".mv-hf-face-left")).not.toBeNull();
    expect(svgEl.querySelector(".mv-hf-face-right")).not.toBeNull();
    expect(svgEl.querySelector(".mv-hf-face-roof")).not.toBeNull();
    expect(svgEl.querySelector(".mv-hf-wire-back")).toBeNull();
    expect(svgEl.querySelectorAll(".mv-hf-vent")).toHaveLength(2);

    const supplyFlows = svgEl.querySelectorAll(".mv-hf-flow-line.is-supply");
    const extractFlows = svgEl.querySelectorAll(".mv-hf-flow-line.is-extract");
    expect(supplyFlows).toHaveLength(3);
    expect(extractFlows).toHaveLength(3);
    expect(svgEl.querySelectorAll(".mv-hf-flow-line.is-interior")).toHaveLength(0);
    for (const el of [...supplyFlows, ...extractFlows]) {
      expect(el.getAttribute("style")).toBeNull();
      expect(el.getAttribute("data-mv-flow-stream")).toBeTruthy();
      expect(el.getAttribute("data-mv-flow-strand")).toBeTruthy();
    }

    // Idle state omits ribbons, glows, and animated waves cleanly.
    const idleSvg = renderSvgToDom({
      uid: nextHouseFlowSvgUid(),
      variant: "overview",
      dark: false,
      crossVent: false,
      unbalanced: false,
      supplyActive: false,
      extractActive: false,
      interiorActive: false,
      supplyRatio: Number.NaN,
      extractRatio: 0,
      supplyWidth: 2.0,
      extractWidth: 2.0,
      paused: false,
    });
    expect(idleSvg.classList.contains("is-dark")).toBe(false);
    expect(idleSvg.querySelectorAll(".mv-hf-flow-line")).toHaveLength(0);
    expect(idleSvg.querySelectorAll(".mv-hf-ribbon")).toHaveLength(0);
    expect(idleSvg.querySelectorAll(".mv-hf-guide.is-idle")).toHaveLength(2);
    expect(idleSvg.querySelectorAll(".mv-hf-vent.is-idle")).toHaveLength(2);
  });

  it("renders X-ray cross-vent house with unique gradient IDs, back wireframe, interior streamlines, and studio variant", () => {
    const uidA = nextHouseFlowSvgUid();
    const uidB = nextHouseFlowSvgUid();
    const svgA = renderSvgToDom({
      uid: uidA,
      variant: "overview",
      dark: false,
      crossVent: true,
      unbalanced: false,
      supplyActive: true,
      extractActive: true,
      interiorActive: true,
      supplyRatio: 0.5,
      extractRatio: 0.5,
      supplyWidth: 2.0,
      extractWidth: 2.0,
      paused: true,
    });
    const svgB = renderSvgToDom({
      uid: uidB,
      variant: "cross_vent",
      dark: true,
      crossVent: true,
      unbalanced: true,
      supplyActive: true,
      extractActive: true,
      interiorActive: true,
      supplyRatio: 0.8,
      extractRatio: 0.4,
      supplyWidth: 2.5,
      extractWidth: 1.7,
      paused: false,
    });

    expect(svgA.classList.contains("is-xray")).toBe(true);
    expect(svgA.classList.contains("is-paused")).toBe(true);
    expect(svgA.querySelector(".mv-hf-wire-back")).not.toBeNull();
    expect(svgA.querySelectorAll(".mv-hf-flow-line.is-interior")).toHaveLength(3);
    expect(svgA.querySelector(`#mv-hf-cv-${uidA}`)).not.toBeNull();
    expect(svgB.querySelector(`#mv-hf-cv-${uidB}`)).not.toBeNull();
    expect(svgB.classList.contains("is-cross-vent-variant")).toBe(true);
    expect(svgB.classList.contains("is-unbalanced")).toBe(true);
    expect(svgA.querySelector(".mv-hf-flow-line.is-interior")?.getAttribute("stroke")).toBe(
      `url(#mv-hf-cv-${uidA})`,
    );

    // One-sided cross-vent without interior flow hides X-ray interior lines cleanly.
    const oneSidedSvg = renderSvgToDom({
      uid: nextHouseFlowSvgUid(),
      variant: "overview",
      dark: false,
      crossVent: true,
      unbalanced: true,
      supplyActive: true,
      extractActive: false,
      interiorActive: false,
      supplyRatio: 0.5,
      extractRatio: 0,
      supplyWidth: 2.5,
      extractWidth: 1.7,
      paused: false,
    });
    expect(oneSidedSvg.classList.contains("is-xray")).toBe(false);
    expect(oneSidedSvg.querySelectorAll(".mv-hf-flow-line.is-supply")).toHaveLength(3);
    expect(oneSidedSvg.querySelectorAll(".mv-hf-flow-line.is-extract")).toHaveLength(0);
    expect(oneSidedSvg.querySelectorAll(".mv-hf-flow-line.is-interior")).toHaveLength(0);
  });

  it("renders pressure balance bar in balanced, negative, and positive states", () => {
    const host = document.createElement("div");

    render(renderPressureBalanceBar(computePressureBalanceBar(-25, 140), true), host);
    expect(host.querySelector(".mv-balance-marker.dir-negative.is-glow")).not.toBeNull();
    expect(host.querySelector(".mv-balance-fill.dir-negative")?.getAttribute("style")).not.toBe(
      "width: 0%;",
    );
    expect(host.querySelector(".mv-balance-fill.dir-positive")?.getAttribute("style")).toBe(
      "width: 0%;",
    );

    render(renderPressureBalanceBar(computePressureBalanceBar(40, 140), true), host);
    expect(host.querySelector(".mv-balance-marker.dir-positive.is-glow")).not.toBeNull();
    expect(host.querySelector(".mv-balance-fill.dir-positive")?.getAttribute("style")).not.toBe(
      "width: 0%;",
    );

    render(renderPressureBalanceBar(computePressureBalanceBar(0, 140), false), host);
    expect(host.querySelector(".mv-balance-marker.dir-balanced")).not.toBeNull();
    expect(host.querySelector(".mv-balance-marker.is-glow")).toBeNull();
  });

  it("syncs staggered WAAPI dash streams by stream & strand attributes, tolerates unknown streams/strands and null roots, and prunes inactive elements", () => {
    const svgEl = renderSvgToDom({
      uid: nextHouseFlowSvgUid(),
      variant: "overview",
      dark: false,
      crossVent: true,
      unbalanced: false,
      supplyActive: true,
      extractActive: true,
      interiorActive: true,
      supplyRatio: 0.5,
      extractRatio: 0.5,
      supplyWidth: 2.0,
      extractWidth: 2.0,
      paused: false,
    });
    const extraUnknown = document.createElementNS("http://www.w3.org/2000/svg", "path");
    extraUnknown.setAttribute("class", "mv-hf-flow-line");
    extraUnknown.setAttribute("data-mv-flow-stream", "other");
    extraUnknown.setAttribute("data-mv-flow-strand", "99");
    svgEl.appendChild(extraUnknown);

    const sync = vi.fn();
    const prune = vi.fn();
    syncHouseFlowAnimations(
      svgEl,
      { sync, prune },
      { supplyRate: 1.2, extractRate: 1.8, interiorRate: 1.1 },
    );
    // 3 interior + 3 supply + 3 extract + 1 unknown = 10
    expect(sync).toHaveBeenCalledTimes(10);
    expect(sync.mock.calls.map((c) => c[1])).toEqual([
      1.1, 1.1, 1.1, 1.2, 1.2, 1.2, 1.8, 1.8, 1.8, 0,
    ]);
    expect(prune).toHaveBeenCalledTimes(1);

    // Null root still prunes safely with an empty active set.
    sync.mockClear();
    prune.mockClear();
    syncHouseFlowAnimations(
      null,
      { sync, prune },
      { supplyRate: 1, extractRate: 1, interiorRate: 1 },
    );
    expect(sync).not.toHaveBeenCalled();
    expect(prune).toHaveBeenCalledWith(new Set());
  });
});
