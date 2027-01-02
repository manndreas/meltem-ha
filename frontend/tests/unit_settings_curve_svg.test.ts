import { render } from "lit";
import { describe, expect, it } from "vitest";

import {
  type ControlCurveSvgOptions,
  renderControlCurveSvg,
} from "../src/cards/unit_settings/unit-settings-curve-svg.ts";
import { buildControlCurveGeometry } from "../src/cards/unit_settings/unit-settings-logic.ts";

describe("renderControlCurveSvg", () => {
  function renderSvg(opts: ControlCurveSvgOptions): SVGSVGElement {
    const host = document.createElement("div");
    render(renderControlCurveSvg(opts), host);
    const svgEl = host.querySelector("svg");
    if (!svgEl) throw new Error("Expected SVG element to render");
    return svgEl;
  }

  it("formats DIN 5008 percentages and locale-grouped ppm labels, preserves direction LTR, and guards accessibility", () => {
    const humSvg = renderSvg({
      kind: "humidity",
      geom: buildControlCurveGeometry("humidity", 60, 20, 80, 68),
      startVal: 60,
      accent: "var(--mv-supply-color, #0288d1)",
      gradId: "us10-humidity-grad",
      liveStroke: "var(--warning-color, #f59e0b)",
      ariaLabel: "Humidity control curve",
      lang: "de",
    });
    expect(humSvg.getAttribute("viewBox")).toBe("0 0 300 132");
    expect(humSvg.getAttribute("direction")).toBe("ltr");
    expect(humSvg.getAttribute("role")).toBe("img");
    expect(humSvg.getAttribute("aria-label")).toBe("Humidity control curve");
    expect(humSvg.getAttribute("aria-hidden")).toBeNull();
    expect(humSvg.querySelector("g")?.getAttribute("aria-hidden")).toBe("true");
    expect(humSvg.querySelector(".us-svg-trigger")?.textContent?.trim()).toBe("60\u00a0%");
    const humLabels = Array.from(humSvg.querySelectorAll(".us-svg-label")).map((el) =>
      el.textContent?.trim(),
    );
    expect(humLabels).toEqual(["0\u00a0%", "50\u00a0%", "100\u00a0%", "35\u00a0%", "95\u00a0%"]);
    const humLevels = Array.from(humSvg.querySelectorAll(".us-svg-level")).map((el) =>
      el.textContent?.trim(),
    );
    expect(humLevels).toEqual(["80\u00a0%", "20\u00a0%"]);
    const curvePath = humSvg.querySelector('path[fill="none"]');
    expect(curvePath?.getAttribute("stroke")).toContain("color-mix");
    expect(humSvg.querySelector("circle")?.getAttribute("stroke")).toContain("--mv-surface-card");
    expect(humSvg.querySelector("polygon")?.getAttribute("stroke")).toContain("--mv-surface-card");

    const co2En = renderSvg({
      kind: "co2",
      geom: buildControlCurveGeometry("co2", 1000, 20, 80, 750),
      startVal: 1000,
      accent: "var(--mv-co2-color, #8b5cf6)",
      gradId: "us10-co2-grad",
      liveStroke: "var(--mv-outdoor-color, #26a69a)",
      ariaLabel: "CO2 curve",
      lang: "en",
    });
    expect(co2En.querySelector(".us-svg-trigger")?.textContent?.trim()).toBe("1,000\u00a0ppm");
    const co2EnLabels = Array.from(co2En.querySelectorAll(".us-svg-label")).map((el) =>
      el.textContent?.trim(),
    );
    // At 14.5px readable SVG font size, 1,000 ppm hides the nearby 1,600 ppm max tick to avoid overlap.
    expect(co2EnLabels).toEqual(["0%", "50%", "100%", "400"]);

    const co2De = renderSvg({
      kind: "co2",
      geom: buildControlCurveGeometry("co2", 800, 30, 80, null),
      startVal: 800,
      accent: "var(--mv-co2-color, #8b5cf6)",
      gradId: "us10-co2-de",
      liveStroke: "var(--mv-outdoor-color, #26a69a)",
      ariaLabel: "   ",
      lang: "de",
    });
    expect(co2De.getAttribute("role")).toBeNull();
    expect(co2De.getAttribute("aria-label")).toBeNull();
    expect(co2De.getAttribute("aria-hidden")).toBe("true");
    const co2DeLabels = Array.from(co2De.querySelectorAll(".us-svg-label")).map((el) =>
      el.textContent?.trim(),
    );
    // At 12.5px/13px 1:1 SVG font size, 400, 800 ppm, and 1.600 ppm all fit cleanly without overlap.
    expect(co2DeLabels).toEqual(["0\u00a0%", "50\u00a0%", "100\u00a0%", "400", "1.600\u00a0ppm"]);
    expect(co2De.querySelector("[data-live-marker]")).toBeNull();
  });

  it("clamps axis labels at boundaries, avoids overlap at start === rampEnd and loPct === hiPct, and sanitizes IDs", () => {
    // Left boundary (400 ppm): trigger anchors "start" at padLeft, min axis label hidden, max stays visible.
    const co2Left = renderSvg({
      kind: "co2",
      geom: buildControlCurveGeometry("co2", 400, 50, 50, 350),
      startVal: 400,
      accent: "var(--mv-co2-color, #8b5cf6)",
      gradId: "123 invalid#id)",
      liveStroke: "var(--mv-outdoor-color, #26a69a)",
      ariaLabel: "CO2 at min boundary",
      lang: "en",
    });
    const leftGradId = co2Left.querySelector("linearGradient")?.getAttribute("id") ?? "";
    expect(leftGradId).toBe("us-123-invalid-id");
    expect(co2Left.querySelector('path[fill^="url(#"]')?.getAttribute("fill")).toBe(
      `url(#${leftGradId})`,
    );
    const leftTrigger = co2Left.querySelector(".us-svg-trigger");
    expect(leftTrigger?.getAttribute("x")).toBe("52.0");
    expect(leftTrigger?.getAttribute("text-anchor")).toBe("start");
    const leftAxisTexts = Array.from(co2Left.querySelectorAll(".us-svg-label")).map((el) =>
      el.textContent?.trim(),
    );
    expect(leftAxisTexts).not.toContain("400");
    expect(leftAxisTexts).toContain("1,600\u00a0ppm");
    // loPct === hiPct collapses to a single right-side level label.
    expect(co2Left.querySelectorAll(".us-svg-level")).toHaveLength(1);
    expect(co2Left.querySelector(".us-svg-level")?.textContent?.trim()).toBe("50%");

    // Right boundary (start === rampEnd at 1600 ppm): trigger anchors "end" at plotRight, max axis hidden.
    const co2Right = renderSvg({
      kind: "co2",
      geom: buildControlCurveGeometry("co2", 1600, 20, 80, 1700),
      startVal: 1600,
      accent: "var(--mv-co2-color, #8b5cf6)",
      gradId: "   ",
      liveStroke: "var(--warning-color, #f59e0b)",
      ariaLabel: "CO2 at max boundary",
      lang: "en",
    });
    const rightGradId = co2Right.querySelector("linearGradient")?.getAttribute("id") ?? "";
    expect(rightGradId).toMatch(/^us-curve-co2-\d+$/);
    const rightTrigger = co2Right.querySelector(".us-svg-trigger");
    expect(rightTrigger?.getAttribute("x")).toBe("248.0");
    expect(rightTrigger?.getAttribute("text-anchor")).toBe("end");
    const rightAxisTexts = Array.from(co2Right.querySelectorAll(".us-svg-label")).map((el) =>
      el.textContent?.trim(),
    );
    expect(rightAxisTexts).toContain("400");
    expect(rightAxisTexts).not.toContain("1,600\u00a0ppm");

    // Near-right CO2 1,080 ppm hides 1,600 ppm so wide trigger & max labels never collide.
    const co2NearRight = renderSvg({
      kind: "co2",
      geom: buildControlCurveGeometry("co2", 1080, 20, 80, 1080),
      startVal: 1080,
      accent: "var(--mv-co2-color, #8b5cf6)",
      gradId: "###",
      liveStroke: "var(--warning-color, #f59e0b)",
      ariaLabel: "CO2 near max",
      lang: "en",
    });
    const nearRightGradId = co2NearRight.querySelector("linearGradient")?.getAttribute("id") ?? "";
    expect(nearRightGradId).not.toBe(rightGradId);
    expect(
      Array.from(co2NearRight.querySelectorAll(".us-svg-label")).map((el) =>
        el.textContent?.trim(),
      ),
    ).not.toContain("1,600\u00a0ppm");

    // Extremely wide invalid draft label centers in plot and hides both min and max axis ticks.
    const oversized = renderSvg({
      kind: "co2",
      geom: buildControlCurveGeometry("co2", 1e21, 20, 80, null),
      startVal: 1e21,
      accent: "var(--mv-co2-color, #8b5cf6)",
      gradId: "us-oversized",
      liveStroke: "var(--warning-color, #f59e0b)",
      ariaLabel: "Oversized draft",
      lang: "fr",
    });
    expect(oversized.querySelector(".us-svg-trigger")?.getAttribute("x")).toBe("150.0");
    expect(oversized.querySelector(".us-svg-trigger")?.getAttribute("text-anchor")).toBe("middle");
    expect(oversized.querySelectorAll(".us-svg-label")).toHaveLength(3);

    // Responsive 1:1 viewBox sizing spans wide containers symmetrically and clamps narrow containers.
    const wideGeom = buildControlCurveGeometry("humidity", 55, 20, 60, 66, 680, 156);
    expect(wideGeom.width).toBe(680);
    expect(wideGeom.height).toBe(156);
    expect(wideGeom.padLeft).toBe(wideGeom.padRight);
    const narrowGeom = buildControlCurveGeometry("co2", 800, 20, 80, null, 240, 136);
    expect(narrowGeom.width).toBe(240);
    expect(narrowGeom.padLeft).toBe(44);
    expect(narrowGeom.padRight).toBe(50);
    const narrowCo2Svg = renderSvg({
      kind: "co2",
      geom: narrowGeom,
      startVal: 800,
      accent: "var(--mv-co2-color, #8b5cf6)",
      gradId: "us-narrow-co2",
      liveStroke: "var(--mv-outdoor-color, #26a69a)",
      ariaLabel: "CO2 narrow curve",
      lang: "de",
    });
    expect(narrowCo2Svg.querySelector(".us-svg-trigger")?.textContent?.trim()).toBe("800\u00a0ppm");
    expect(
      Array.from(narrowCo2Svg.querySelectorAll(".us-svg-label")).map((el) =>
        el.textContent?.trim(),
      ),
    ).toEqual(["0\u00a0%", "50\u00a0%", "100\u00a0%", "1.600"]);
    const nonFiniteGeom = buildControlCurveGeometry(
      "humidity",
      55,
      20,
      60,
      null,
      Number.NaN,
      Number.NaN,
    );
    expect(nonFiniteGeom.width).toBe(300);
    expect(nonFiniteGeom.height).toBe(132);
  });

  it("guards null, non-finite, and out-of-bounds live readings and start values cleanly", () => {
    const baseGeom = buildControlCurveGeometry("co2", null, 20, 80, null);
    const nanLiveSvg = renderSvg({
      kind: "co2",
      geom: { ...baseGeom, liveX: Number.NaN, liveY: 50 },
      startVal: Number.NaN,
      accent: "var(--mv-co2-color, #8b5cf6)",
      gradId: "us-nan-live",
      liveStroke: "var(--warning-color, #f59e0b)",
      ariaLabel: "Non-finite live",
      lang: "en",
    });
    expect(nanLiveSvg.querySelector(".us-svg-trigger")?.textContent?.trim()).toBe("—");
    expect(nanLiveSvg.querySelector("[data-live-marker]")).toBeNull();
    expect(nanLiveSvg.innerHTML).not.toContain("NaN");

    const infLiveYSvg = renderSvg({
      kind: "humidity",
      geom: { ...baseGeom, liveX: 120, liveY: Number.POSITIVE_INFINITY },
      startVal: null,
      accent: "var(--mv-supply-color, #0288d1)",
      gradId: "us-inf-live-y",
      liveStroke: "var(--warning-color, #f59e0b)",
      ariaLabel: "Non-finite live Y",
      lang: "en",
    });
    expect(infLiveYSvg.querySelector(".us-svg-trigger")?.textContent?.trim()).toBe("—");
    expect(infLiveYSvg.querySelector("[data-live-marker]")).toBeNull();

    // Synthetic out-of-bounds live coordinates clamp cleanly inside the plot rectangle.
    const clampedLiveSvg = renderSvg({
      kind: "humidity",
      geom: { ...baseGeom, liveX: -20, liveY: 500 },
      startVal: 60,
      accent: "var(--mv-supply-color, #0288d1)",
      gradId: "us-clamped-live",
      liveStroke: "var(--mv-outdoor-color, #26a69a)",
      ariaLabel: "Clamped live",
      lang: "en",
    });
    const dot = clampedLiveSvg.querySelector("[data-live-marker]");
    expect(dot?.getAttribute("cx")).toBe("52.0");
    expect(dot?.getAttribute("cy")).toBe("104.0");
  });
});
