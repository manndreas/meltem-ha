/**
 * Pure-geometry architectural house cross-section SVG template shared by
 * `meltem-house-control-card` and `meltem-cross-ventilation-card`.
 *
 * Intentionally contains zero `<text>` elements: all numbers, labels, and
 * balance gauges are overlaid as crisp HTML for guaranteed `>= 12px` legibility,
 * WCAG 2.1 AA contrast, and upright RTL mirroring.
 */

import { html, nothing, type SVGTemplateResult, svg, type TemplateResult } from "lit";

export type HouseFlowVariant = "overview" | "cross_vent";

export interface HouseFlowSvgOptions {
  readonly uid: number;
  readonly variant: HouseFlowVariant;
  readonly crossVent: boolean;
  readonly unbalanced: boolean;
  readonly supplyDur: number | null;
  readonly extractDur: number | null;
  readonly interiorDur: number | null;
  readonly supplyWidth: number;
  readonly extractWidth: number;
  readonly paused: boolean;
}

interface SvgLine {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

interface HouseFlowGeometry {
  readonly viewBox: string;
  readonly ground: SvgLine;
  readonly bodyFillPath: string;
  readonly wallsPath: string;
  readonly roofPath: string;
  readonly supplyPort: SvgLine;
  readonly extractPort: SvgLine;
  readonly supplyArrowLine: SvgLine;
  readonly supplyArrowHead: string;
  readonly extractArrowLine: SvgLine;
  readonly extractArrowHead: string;
  readonly interiorPath: string | null;
  readonly chevronPath: string | null;
}

/* Coordinates are strictly mirrored around each viewBox centerline (116 / 132)
 * so RTL `scaleX(-1)` produces pixel-identical margins and wall gaps. */
const _GEOMETRY: Readonly<
  Record<"overview_normal" | "overview_cross" | "cross_vent", HouseFlowGeometry>
> = {
  overview_normal: {
    viewBox: "0 0 232 96",
    ground: { x1: 44, y1: 90, x2: 188, y2: 90 },
    bodyFillPath: "M 58 31 L 116 7 L 174 31 L 174 90 L 58 90 Z",
    wallsPath: "M 58 31 L 58 90 L 174 90 L 174 31",
    roofPath: "M 50 34 L 116 6 L 182 34",
    supplyPort: { x1: 58, y1: 46, x2: 58, y2: 60 },
    extractPort: { x1: 174, y1: 46, x2: 174, y2: 60 },
    supplyArrowLine: { x1: 8, y1: 53, x2: 50, y2: 53 },
    supplyArrowHead: "M 44 48.5 L 51.5 53 L 44 57.5",
    extractArrowLine: { x1: 180.5, y1: 53, x2: 222.5, y2: 53 },
    extractArrowHead: "M 216.5 48.5 L 224 53 L 216.5 57.5",
    interiorPath: null,
    chevronPath: null,
  },
  overview_cross: {
    viewBox: "0 0 232 96",
    ground: { x1: 44, y1: 90, x2: 188, y2: 90 },
    bodyFillPath: "M 58 31 L 116 7 L 174 31 L 174 90 L 58 90 Z",
    wallsPath: "M 58 31 L 58 90 L 174 90 L 174 31",
    roofPath: "M 50 34 L 116 6 L 182 34",
    supplyPort: { x1: 58, y1: 37, x2: 58, y2: 48 },
    extractPort: { x1: 174, y1: 37, x2: 174, y2: 48 },
    supplyArrowLine: { x1: 8, y1: 42.5, x2: 50, y2: 42.5 },
    supplyArrowHead: "M 44 38 L 51.5 42.5 L 44 47",
    extractArrowLine: { x1: 180.5, y1: 42.5, x2: 222.5, y2: 42.5 },
    extractArrowHead: "M 216.5 38 L 224 42.5 L 216.5 47",
    interiorPath: "M 62 42.5 Q 116 25 170 42.5",
    chevronPath: "M 113 30.5 L 119 33.75 L 113 37",
  },
  cross_vent: {
    viewBox: "0 0 264 106",
    ground: { x1: 46, y1: 98, x2: 218, y2: 98 },
    bodyFillPath: "M 64 32 L 132 7 L 200 32 L 200 98 L 64 98 Z",
    wallsPath: "M 64 32 L 64 98 L 200 98 L 200 32",
    roofPath: "M 54 35 L 132 6 L 210 35",
    supplyPort: { x1: 64, y1: 45, x2: 64, y2: 57 },
    extractPort: { x1: 200, y1: 45, x2: 200, y2: 57 },
    supplyArrowLine: { x1: 6, y1: 51, x2: 56, y2: 51 },
    supplyArrowHead: "M 50 46.5 L 57.5 51 L 50 55.5",
    extractArrowLine: { x1: 206.5, y1: 51, x2: 256.5, y2: 51 },
    extractArrowHead: "M 250.5 46.5 L 258 51 L 250.5 55.5",
    interiorPath: "M 69 51 Q 132 37 195 51",
    chevronPath: "M 129 40.5 L 135.5 44 L 129 47.5",
  },
};

let _houseFlowSvgSeq = 0;

/** Allocate a monotonic SVG gradient/defs UID once per card instance. */
export function nextHouseFlowSvgUid(): number {
  _houseFlowSvgSeq += 1;
  return _houseFlowSvgSeq;
}

function _renderExternalStream(opts: {
  readonly stream: "supply" | "extract";
  readonly line: SvgLine;
  readonly arrowHead: string;
  readonly dur: number | null;
  readonly strokeWidth: number;
}): SVGTemplateResult {
  const streamCls = opts.stream === "supply" ? "is-supply" : "is-extract";
  if (opts.dur === null) {
    return svg`
      <line
        class="mv-hf-idle"
        x1=${opts.line.x1}
        y1=${opts.line.y1}
        x2=${opts.line.x2}
        y2=${opts.line.y2}
      />
      <path class="mv-hf-arrow is-idle" d=${opts.arrowHead} />
    `;
  }
  return svg`
    <line
      class="mv-hf-guide ${streamCls}"
      x1=${opts.line.x1}
      y1=${opts.line.y1}
      x2=${opts.line.x2}
      y2=${opts.line.y2}
      stroke-width=${opts.strokeWidth}
    />
    <line
      class="mv-hf-flow-line ${streamCls}"
      x1=${opts.line.x1}
      y1=${opts.line.y1}
      x2=${opts.line.x2}
      y2=${opts.line.y2}
      stroke-width=${opts.strokeWidth}
      style=${`--mv-hf-dur: ${opts.dur}s;`}
    />
    <path class="mv-hf-arrow ${streamCls}" d=${opts.arrowHead} />
  `;
}

/** Render the decorative architectural house cross-section SVG (zero `<text>` nodes). */
export function renderHouseFlowSvg(opts: HouseFlowSvgOptions): TemplateResult {
  const geom =
    opts.variant === "cross_vent"
      ? _GEOMETRY.cross_vent
      : opts.crossVent
        ? _GEOMETRY.overview_cross
        : _GEOMETRY.overview_normal;
  const showCrossStream = geom.interiorPath !== null && geom.chevronPath !== null;
  const gradId = `mv-hf-grad-${opts.uid}`;
  const washId = `mv-hf-wash-${opts.uid}`;
  const gradUrl = `url(#${gradId})`;
  const washUrl = `url(#${washId})`;

  const svgClasses = [
    "mv-hf-svg",
    opts.variant === "cross_vent" ? "is-cross-vent-variant" : "is-overview-variant",
    opts.unbalanced ? "is-unbalanced" : "",
    opts.paused ? "is-paused" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return html`
    <svg
      class=${svgClasses}
      viewBox=${geom.viewBox}
      direction="ltr"
      aria-hidden="true"
    >
      ${
        showCrossStream
          ? svg`
              <defs>
                <linearGradient id=${gradId} x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop class="mv-hf-stop-supply" offset="0%" stop-color="#0288d1" />
                  <stop class="mv-hf-stop-mid" offset="50%" stop-color=${opts.unbalanced ? "#ffa600" : "#10b981"} />
                  <stop class="mv-hf-stop-extract" offset="100%" stop-color="#f57c00" />
                </linearGradient>
                <linearGradient id=${washId} x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop class="mv-hf-wash-supply" offset="0%" stop-color="#0288d1" stop-opacity="0.09" />
                  <stop class="mv-hf-wash-mid" offset="50%" stop-color=${opts.unbalanced ? "#ffa600" : "#10b981"} stop-opacity=${opts.unbalanced ? "0.08" : "0.03"} />
                  <stop class="mv-hf-wash-extract" offset="100%" stop-color="#f57c00" stop-opacity="0.09" />
                </linearGradient>
              </defs>
            `
          : nothing
      }

      <line
        class="mv-hf-ground"
        x1=${geom.ground.x1}
        y1=${geom.ground.y1}
        x2=${geom.ground.x2}
        y2=${geom.ground.y2}
      />

      <path class="mv-hf-body-fill" d=${geom.bodyFillPath} />
      ${showCrossStream ? svg`<path class="mv-hf-wash" d=${geom.bodyFillPath} fill=${washUrl} />` : nothing}
      <path class="mv-hf-walls" d=${geom.wallsPath} />
      <path class="mv-hf-roof" d=${geom.roofPath} />

      <line
        class="mv-hf-port is-supply${opts.supplyDur === null ? " is-idle" : ""}"
        x1=${geom.supplyPort.x1}
        y1=${geom.supplyPort.y1}
        x2=${geom.supplyPort.x2}
        y2=${geom.supplyPort.y2}
      />
      <line
        class="mv-hf-port is-extract${opts.extractDur === null ? " is-idle" : ""}"
        x1=${geom.extractPort.x1}
        y1=${geom.extractPort.y1}
        x2=${geom.extractPort.x2}
        y2=${geom.extractPort.y2}
      />

      ${_renderExternalStream({
        stream: "supply",
        line: geom.supplyArrowLine,
        arrowHead: geom.supplyArrowHead,
        dur: opts.supplyDur,
        strokeWidth: opts.supplyWidth,
      })}

      ${
        showCrossStream
          ? opts.interiorDur !== null
            ? svg`
                <path class="mv-hf-interior-halo" d=${geom.interiorPath} stroke=${gradUrl} />
                <path
                  class="mv-hf-flow-line is-interior"
                  d=${geom.interiorPath}
                  stroke=${gradUrl}
                  style=${`--mv-hf-dur: ${opts.interiorDur}s;`}
                />
                <path
                  class="mv-hf-chevron${opts.unbalanced ? " is-unbalanced" : ""}"
                  d=${geom.chevronPath}
                />
              `
            : svg`
                <path class="mv-hf-idle is-interior" d=${geom.interiorPath} />
                <path class="mv-hf-chevron is-idle" d=${geom.chevronPath} />
              `
          : nothing
      }

      ${_renderExternalStream({
        stream: "extract",
        line: geom.extractArrowLine,
        arrowHead: geom.extractArrowHead,
        dur: opts.extractDur,
        strokeWidth: opts.extractWidth,
      })}
    </svg>
  `;
}
