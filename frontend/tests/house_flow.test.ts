import { render } from "lit";
import { describe, expect, it } from "vitest";

import {
  computeCrossVentPressureSummary,
  computeHouseFlowAnimationDurations,
  computeImbalanceStrokeWidths,
  formatCrossVentSideBreakdown,
} from "../src/cards/house_flow/house-flow-logic.ts";
import {
  type HouseFlowSvgOptions,
  nextHouseFlowSvgUid,
  renderHouseFlowSvg,
} from "../src/cards/house_flow/house-flow-svg.ts";
import { flowAnimationDurationSeconds } from "../src/shared/flow_motion.ts";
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
  it("quantizes flowAnimationDurationSeconds across buckets and guards non-positive/non-finite inputs", () => {
    expect(flowAnimationDurationSeconds(0, 100)).toBeNull();
    expect(flowAnimationDurationSeconds(-10, 100)).toBeNull();
    expect(flowAnimationDurationSeconds(null, 100)).toBeNull();
    expect(flowAnimationDurationSeconds(undefined, 100)).toBeNull();
    expect(flowAnimationDurationSeconds(Number.NaN, 100)).toBeNull();
    expect(flowAnimationDurationSeconds(Number.POSITIVE_INFINITY, 100)).toBeNull();

    expect(flowAnimationDurationSeconds(5, 100)).toBe(2.8);
    expect(flowAnimationDurationSeconds(25, 100)).toBe(2.3);
    expect(flowAnimationDurationSeconds(50, 100)).toBe(1.8);
    expect(flowAnimationDurationSeconds(75, 100)).toBe(1.3);
    expect(flowAnimationDurationSeconds(100, 100)).toBe(0.8);
    expect(flowAnimationDurationSeconds(140, 97)).toBe(0.8);

    // Invalid maxAirflow falls back to 100 m³/h cap.
    expect(flowAnimationDurationSeconds(50, 0)).toBe(1.8);
    expect(flowAnimationDurationSeconds(50, -20)).toBe(1.8);
    expect(flowAnimationDurationSeconds(50, Number.NaN)).toBe(1.8);
    expect(flowAnimationDurationSeconds(100, Number.POSITIVE_INFINITY)).toBe(0.8);
  });

  it("computes supply, extract, and interior durations across active, inactive, one-sided, and stopped states", () => {
    expect(
      computeHouseFlowAnimationDurations({
        supplyFlow: 100,
        extractFlow: 100,
        supplyMax: 200,
        extractMax: 200,
        active: false,
      }),
    ).toEqual({ supplyDur: null, extractDur: null, interiorDur: null });

    expect(
      computeHouseFlowAnimationDurations({
        supplyFlow: 95,
        extractFlow: 100,
        supplyMax: 300,
        extractMax: 300,
        active: true,
      }),
    ).toEqual({ supplyDur: 2.3, extractDur: 2.3, interiorDur: 2.3 });

    // Asymmetric supply vs extract uses min flow and min max for the interior streamline.
    expect(
      computeHouseFlowAnimationDurations({
        supplyFlow: 200,
        extractFlow: 50,
        supplyMax: 200,
        extractMax: 100,
        active: true,
      }),
    ).toEqual({ supplyDur: 0.8, extractDur: 1.8, interiorDur: 1.8 });

    // One-sided or zero/null flows suppress interior animation cleanly.
    expect(
      computeHouseFlowAnimationDurations({
        supplyFlow: 60,
        extractFlow: 0,
        supplyMax: 100,
        extractMax: 100,
        active: true,
      }),
    ).toEqual({ supplyDur: 1.8, extractDur: null, interiorDur: null });
    expect(
      computeHouseFlowAnimationDurations({
        supplyFlow: null,
        extractFlow: 60,
        supplyMax: 100,
        extractMax: 100,
        active: true,
      }),
    ).toEqual({ supplyDur: null, extractDur: 1.8, interiorDur: null });
    expect(
      computeHouseFlowAnimationDurations({
        supplyFlow: 0,
        extractFlow: 0,
        supplyMax: 300,
        extractMax: 300,
        active: true,
      }),
    ).toEqual({ supplyDur: null, extractDur: null, interiorDur: null });

    // One invalid max capacity falls back to the other valid side (or 100 when both invalid).
    expect(
      computeHouseFlowAnimationDurations({
        supplyFlow: 100,
        extractFlow: 100,
        supplyMax: 0,
        extractMax: 300,
        active: true,
      }),
    ).toEqual({ supplyDur: 0.8, extractDur: 2.3, interiorDur: 2.3 });
    expect(
      computeHouseFlowAnimationDurations({
        supplyFlow: 100,
        extractFlow: 100,
        supplyMax: 300,
        extractMax: Number.NaN,
        active: true,
      }),
    ).toEqual({ supplyDur: 2.3, extractDur: 0.8, interiorDur: 2.3 });
    expect(
      computeHouseFlowAnimationDurations({
        supplyFlow: 50,
        extractFlow: 50,
        supplyMax: 0,
        extractMax: Number.NaN,
        active: true,
      }),
    ).toEqual({ supplyDur: 1.8, extractDur: 1.8, interiorDur: 1.8 });
  });

  it("computes asymmetric stroke widths only when unbalanced with distinct finite flows", () => {
    expect(computeImbalanceStrokeWidths(80, 60, false)).toEqual({
      supplyWidth: 2.4,
      extractWidth: 2.4,
    });
    expect(computeImbalanceStrokeWidths(80, 60, true)).toEqual({
      supplyWidth: 3.1,
      extractWidth: 2.0,
    });
    expect(computeImbalanceStrokeWidths(40, 80, true)).toEqual({
      supplyWidth: 2.0,
      extractWidth: 3.1,
    });
    expect(computeImbalanceStrokeWidths(60, 60, true)).toEqual({
      supplyWidth: 2.4,
      extractWidth: 2.4,
    });
    expect(computeImbalanceStrokeWidths(null, 60, true)).toEqual({
      supplyWidth: 2.4,
      extractWidth: 2.4,
    });
    expect(computeImbalanceStrokeWidths(80, Number.NaN, true)).toEqual({
      supplyWidth: 2.4,
      extractWidth: 2.4,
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

describe("architectural house airflow SVG renderer", () => {
  it("allocates strictly monotonic SVG UIDs", () => {
    const a = nextHouseFlowSvgUid();
    const b = nextHouseFlowSvgUid();
    expect(b).toBeGreaterThan(a);
  });

  it("renders normal overview house with unobstructed body cavity, animated arrows, and zero <text> nodes", () => {
    const uid = nextHouseFlowSvgUid();
    const svgEl = renderSvgToDom({
      uid,
      variant: "overview",
      crossVent: false,
      unbalanced: false,
      supplyDur: 1.8,
      extractDur: 1.3,
      interiorDur: 1.8,
      supplyWidth: 2.4,
      extractWidth: 2.4,
      paused: false,
    });

    expect(svgEl.getAttribute("viewBox")).toBe("0 0 232 96");
    expect(svgEl.getAttribute("direction")).toBe("ltr");
    expect(svgEl.getAttribute("aria-hidden")).toBe("true");
    expect(svgEl.querySelectorAll("text")).toHaveLength(0);
    expect(svgEl.querySelector("defs")).toBeNull();
    expect(svgEl.querySelector(".mv-hf-interior-halo")).toBeNull();

    const supplyFlow = svgEl.querySelector(".mv-hf-flow-line.is-supply");
    const extractFlow = svgEl.querySelector(".mv-hf-flow-line.is-extract");
    expect(supplyFlow?.getAttribute("style")).toBe("--mv-hf-dur: 1.8s;");
    expect(extractFlow?.getAttribute("style")).toBe("--mv-hf-dur: 1.3s;");
    expect(svgEl.classList.contains("is-paused")).toBe(false);
  });

  it("renders overview cross-vent house with unique gradient IDs, CSS stop classes, wash, interior streamline, and paused class", () => {
    const uidA = nextHouseFlowSvgUid();
    const uidB = nextHouseFlowSvgUid();
    const svgA = renderSvgToDom({
      uid: uidA,
      variant: "overview",
      crossVent: true,
      unbalanced: false,
      supplyDur: 2.3,
      extractDur: 2.3,
      interiorDur: 2.3,
      supplyWidth: 2.4,
      extractWidth: 2.4,
      paused: true,
    });
    const svgB = renderSvgToDom({
      uid: uidB,
      variant: "overview",
      crossVent: true,
      unbalanced: false,
      supplyDur: 1.8,
      extractDur: 1.8,
      interiorDur: 1.8,
      supplyWidth: 2.4,
      extractWidth: 2.4,
      paused: false,
    });

    expect(svgA.querySelectorAll("text")).toHaveLength(0);
    expect(svgA.classList.contains("is-paused")).toBe(true);
    expect(svgA.querySelector(`#mv-hf-grad-${uidA}`)).not.toBeNull();
    expect(svgA.querySelector(`#mv-hf-wash-${uidA}`)).not.toBeNull();
    expect(svgA.querySelector(".mv-hf-stop-supply")).not.toBeNull();
    expect(svgA.querySelector(".mv-hf-stop-mid")).not.toBeNull();
    expect(svgA.querySelector(".mv-hf-stop-extract")).not.toBeNull();
    expect(svgA.querySelector(".mv-hf-wash-supply")).not.toBeNull();
    expect(svgA.querySelector(".mv-hf-wash-mid")).not.toBeNull();
    expect(svgA.querySelector(".mv-hf-wash-extract")).not.toBeNull();
    expect(svgB.querySelector(`#mv-hf-grad-${uidB}`)).not.toBeNull();
    expect(uidA).not.toBe(uidB);
    expect(svgA.querySelector(".mv-hf-flow-line.is-interior")?.getAttribute("stroke")).toBe(
      `url(#mv-hf-grad-${uidA})`,
    );
    expect(svgA.querySelector(".mv-hf-wash")?.getAttribute("fill")).toBe(
      `url(#mv-hf-wash-${uidA})`,
    );
    expect(svgA.querySelector(".mv-hf-chevron")).not.toBeNull();

    // One-sided active cross-vent keeps supply animated while extract & interior render idle.
    const oneSidedSvg = renderSvgToDom({
      uid: nextHouseFlowSvgUid(),
      variant: "overview",
      crossVent: true,
      unbalanced: true,
      supplyDur: 1.8,
      extractDur: null,
      interiorDur: null,
      supplyWidth: 3.1,
      extractWidth: 2.0,
      paused: false,
    });
    expect(oneSidedSvg.querySelectorAll(".mv-hf-flow-line.is-supply")).toHaveLength(1);
    expect(oneSidedSvg.querySelectorAll(".mv-hf-flow-line.is-extract")).toHaveLength(0);
    expect(oneSidedSvg.querySelectorAll(".mv-hf-flow-line.is-interior")).toHaveLength(0);
    expect(oneSidedSvg.querySelector(".mv-hf-chevron.is-idle")).not.toBeNull();
  });

  it("renders wide cross-vent studio variant in balanced, unbalanced, and idle states", () => {
    const uid = nextHouseFlowSvgUid();
    const unbalancedSvg = renderSvgToDom({
      uid,
      variant: "cross_vent",
      crossVent: true,
      unbalanced: true,
      supplyDur: 0.8,
      extractDur: 1.8,
      interiorDur: 1.8,
      supplyWidth: 3.1,
      extractWidth: 2.0,
      paused: false,
    });

    expect(unbalancedSvg.getAttribute("viewBox")).toBe("0 0 264 106");
    expect(unbalancedSvg.querySelectorAll("text")).toHaveLength(0);
    expect(unbalancedSvg.classList.contains("is-cross-vent-variant")).toBe(true);
    expect(unbalancedSvg.classList.contains("is-unbalanced")).toBe(true);
    expect(
      unbalancedSvg.querySelector(".mv-hf-flow-line.is-supply")?.getAttribute("stroke-width"),
    ).toBe("3.1");
    expect(
      unbalancedSvg.querySelector(".mv-hf-flow-line.is-extract")?.getAttribute("stroke-width"),
    ).toBe("2");
    expect(unbalancedSvg.querySelector(".mv-hf-chevron.is-unbalanced")).not.toBeNull();

    // Idle cross-vent state renders static muted lines and zero animated flow lines.
    const idleSvg = renderSvgToDom({
      uid: nextHouseFlowSvgUid(),
      variant: "cross_vent",
      crossVent: true,
      unbalanced: false,
      supplyDur: null,
      extractDur: null,
      interiorDur: null,
      supplyWidth: 2.4,
      extractWidth: 2.4,
      paused: false,
    });
    expect(idleSvg.querySelectorAll(".mv-hf-flow-line")).toHaveLength(0);
    expect(idleSvg.querySelectorAll(".mv-hf-idle")).toHaveLength(3);
    expect(idleSvg.querySelectorAll(".mv-hf-arrow.is-idle")).toHaveLength(2);
    expect(idleSvg.querySelectorAll(".mv-hf-port.is-idle")).toHaveLength(2);
    expect(idleSvg.querySelector(".mv-hf-chevron.is-idle")).not.toBeNull();
  });
});
