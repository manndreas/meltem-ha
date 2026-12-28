/**
 * Pure-geometry architectural house cross-section SVG template shared by
 * `meltem-house-control-card` and `meltem-cross-ventilation-card`.
 *
 * Intentionally contains zero `<text>` elements and zero hardcoded colors:
 * all numbers, status pills, and balance gauges are overlaid as crisp HTML
 * for guaranteed `>= 12px` legibility, WCAG 2.2 AA contrast, and pixel-exact
 * upright RTL mirroring. Dash motion is driven via WAAPI (`FlowAnimationController`).
 */

import { html, nothing, type SVGTemplateResult, svg, type TemplateResult } from "lit";

import {
  createDashFlowTrack,
  type FlowAnimationController,
} from "../../controllers/flow_animation.ts";
import { HOUSE_FLOW_DASH_PERIOD, type HouseFlowAnimationRates } from "./house-flow-logic.ts";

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
  /** Optional explicit stream activity flags (default from non-null durations). */
  readonly supplyActive?: boolean;
  readonly extractActive?: boolean;
  readonly interiorActive?: boolean;
}

interface SvgLine {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

interface SvgRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rx: number;
}

interface HouseFlowGeometry {
  readonly viewBox: string;
  readonly ground: SvgLine;
  readonly bodyFillPath: string;
  readonly wallsPath: string;
  readonly roofBackPath: string;
  readonly roofFrontPath: string;
  readonly supplyDuct: SvgRect;
  readonly supplyLouver: SvgLine;
  readonly extractDuct: SvgRect;
  readonly extractLouver: SvgLine;
  readonly supplyOuterPath: string;
  readonly supplyArrowHeads: string;
  readonly supplyInnerPath: string | null;
  readonly extractOuterPath: string;
  readonly extractArrowHeads: string;
  readonly extractInnerPath: string | null;
  readonly interiorPath: string | null;
  readonly chevronPath: string | null;
}

/* Every coordinate is strictly mirrored around the viewBox centerline (120 for
 * overview, 132 for cross_vent) so RTL `scaleX(-1)` mirrors pixel-identically.
 * Overview interior walls sit at x = 54..186 with compact inner fanning streams
 * at x = 60..69 and x = 171..180 so the centered HTML status pill stays clear. */
const _OVERVIEW_SHARED = {
  viewBox: "0 0 240 110",
  ground: { x1: 40, y1: 104, x2: 200, y2: 104 },
  bodyFillPath: "M 54 46 L 120 18 L 186 46 L 186 101 Q 186 104 183 104 L 57 104 Q 54 104 54 101 Z",
  wallsPath: "M 54 46 L 54 101 Q 54 104 57 104 L 183 104 Q 186 104 186 101 L 186 46",
  roofBackPath: "M 44 50 L 120 18 L 196 50",
  roofFrontPath: "M 44 47.5 L 120 15.5 L 196 47.5",
  supplyDuct: { x: 51, y: 63, width: 6, height: 22, rx: 2 },
  supplyLouver: { x1: 49, y1: 66, x2: 49, y2: 82 },
  extractDuct: { x: 183, y: 63, width: 6, height: 22, rx: 2 },
  extractLouver: { x1: 191, y1: 66, x2: 191, y2: 82 },
  supplyOuterPath: "M 10 70 C 24 70, 36 70, 47 70 M 10 78 C 24 78, 36 78, 47 78",
  supplyArrowHeads: "M 42 66.5 L 47 70 L 42 73.5 M 42 74.5 L 47 78 L 42 81.5",
  extractOuterPath: "M 193 70 C 204 70, 216 70, 230 70 M 193 78 C 204 78, 216 78, 230 78",
  extractArrowHeads: "M 225 66.5 L 230 70 L 225 73.5 M 225 74.5 L 230 78 L 225 81.5",
} as const;

const _GEOMETRY: Readonly<
  Record<"overview_normal" | "overview_cross" | "cross_vent", HouseFlowGeometry>
> = {
  overview_normal: {
    ..._OVERVIEW_SHARED,
    supplyInnerPath: "M 60 71 Q 65 70 69 66 M 60 77 Q 65 78 69 82",
    extractInnerPath: "M 171 66 Q 175 70 180 71 M 171 82 Q 175 78 180 77",
    interiorPath: null,
    chevronPath: null,
  },
  overview_cross: {
    ..._OVERVIEW_SHARED,
    supplyInnerPath: null,
    extractInnerPath: null,
    interiorPath: "M 61 58 Q 120 22 179 58",
    chevronPath: "M 117 36.5 L 123 40 L 117 43.5",
  },
  cross_vent: {
    viewBox: "0 0 264 106",
    ground: { x1: 44, y1: 98, x2: 220, y2: 98 },
    bodyFillPath: "M 60 42 L 132 14 L 204 42 L 204 95 Q 204 98 201 98 L 63 98 Q 60 98 60 95 Z",
    wallsPath: "M 60 42 L 60 95 Q 60 98 63 98 L 201 98 Q 204 98 204 95 L 204 42",
    roofBackPath: "M 50 46 L 132 14 L 214 46",
    roofFrontPath: "M 50 43.5 L 132 11.5 L 214 43.5",
    supplyDuct: { x: 57, y: 58, width: 6, height: 22, rx: 2 },
    supplyLouver: { x1: 55, y1: 61, x2: 55, y2: 77 },
    extractDuct: { x: 201, y: 58, width: 6, height: 22, rx: 2 },
    extractLouver: { x1: 209, y1: 61, x2: 209, y2: 77 },
    supplyOuterPath: "M 10 65 C 24 65, 39 65, 53 65 M 10 73 C 24 73, 39 73, 53 73",
    supplyArrowHeads: "M 48 61.5 L 53 65 L 48 68.5 M 48 69.5 L 53 73 L 48 76.5",
    supplyInnerPath: null,
    extractOuterPath: "M 211 65 C 225 65, 240 65, 254 65 M 211 73 C 225 73, 240 73, 254 73",
    extractArrowHeads: "M 249 61.5 L 254 65 L 249 68.5 M 249 69.5 L 254 73 L 249 76.5",
    extractInnerPath: null,
    interiorPath: "M 67 54 Q 132 20 197 54",
    chevronPath: "M 129 33.5 L 135 37 L 129 40.5",
  },
};

const _DASH_FLOW_TRACK = createDashFlowTrack(HOUSE_FLOW_DASH_PERIOD);

let _houseFlowSvgSeq = 0;

/** Allocate a monotonic SVG gradient/defs UID once per card instance. */
export function nextHouseFlowSvgUid(): number {
  _houseFlowSvgSeq += 1;
  return _houseFlowSvgSeq;
}

/**
 * Synchronize all active SVG house-flow dash streamlines inside `root` with a
 * `FlowAnimationController` and prune any detached/stopped elements.
 */
export function syncHouseFlowAnimations(
  root: ParentNode | null | undefined,
  flowAnim: Pick<FlowAnimationController, "sync" | "prune">,
  rates: HouseFlowAnimationRates,
): void {
  const active = new Set<Element>();
  if (root) {
    for (const el of root.querySelectorAll<SVGElement>(".mv-hf-flow-line[data-mv-flow-stream]")) {
      const stream = el.dataset.mvFlowStream;
      const rate =
        stream === "supply"
          ? rates.supplyRate
          : stream === "extract"
            ? rates.extractRate
            : stream === "interior"
              ? rates.interiorRate
              : 0;
      active.add(el);
      flowAnim.sync(el, rate, _DASH_FLOW_TRACK);
      // Attach a no-op rejection handler on WAAPI `finished` promises so
      // `anim.cancel()` never surfaces unhandled AbortErrors in strict runtimes.
      if (typeof el.getAnimations === "function") {
        for (const anim of el.getAnimations()) {
          anim.finished?.catch?.(() => {});
        }
      }
    }
  }
  flowAnim.prune(active);
}

function _renderExternalStream(opts: {
  readonly stream: "supply" | "extract";
  readonly outerPath: string;
  readonly arrowHeads: string;
  readonly innerPath: string | null;
  readonly active: boolean;
  readonly strokeWidth: number;
}): SVGTemplateResult {
  const streamCls = opts.stream === "supply" ? "is-supply" : "is-extract";
  if (!opts.active) {
    return svg`
      <path class="mv-hf-idle" d=${opts.outerPath} />
      <path class="mv-hf-arrow is-idle" d=${opts.arrowHeads} />
    `;
  }
  return svg`
    <path
      class="mv-hf-guide ${streamCls}"
      d=${opts.outerPath}
      stroke-width=${opts.strokeWidth}
    />
    <path
      class="mv-hf-flow-line ${streamCls}"
      data-mv-flow-stream=${opts.stream}
      d=${opts.outerPath}
      stroke-width=${opts.strokeWidth}
    />
    <path class="mv-hf-arrow ${streamCls}" d=${opts.arrowHeads} />
    ${
      opts.innerPath !== null
        ? svg`
            <path
              class="mv-hf-flow-line mv-hf-inner-stream ${streamCls}"
              data-mv-flow-stream=${opts.stream}
              d=${opts.innerPath}
            />
          `
        : nothing
    }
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
  const supplyActive = opts.supplyActive ?? opts.supplyDur !== null;
  const extractActive = opts.extractActive ?? opts.extractDur !== null;
  const interiorActive = opts.interiorActive ?? opts.interiorDur !== null;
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
                  <stop class="mv-hf-stop-supply" offset="0%" />
                  <stop class="mv-hf-stop-mid" offset="50%" />
                  <stop class="mv-hf-stop-extract" offset="100%" />
                </linearGradient>
                <linearGradient id=${washId} x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop class="mv-hf-wash-supply" offset="0%" />
                  <stop class="mv-hf-wash-mid" offset="50%" />
                  <stop class="mv-hf-wash-extract" offset="100%" />
                </linearGradient>
              </defs>
            `
          : nothing
      }

      <path class="mv-hf-body-fill" d=${geom.bodyFillPath} />
      ${showCrossStream ? svg`<path class="mv-hf-wash" d=${geom.bodyFillPath} fill=${washUrl} />` : nothing}
      <path class="mv-hf-walls" d=${geom.wallsPath} />
      <path class="mv-hf-roof-back" d=${geom.roofBackPath} />
      <path class="mv-hf-roof-front" d=${geom.roofFrontPath} />
      <line
        class="mv-hf-ground"
        x1=${geom.ground.x1}
        y1=${geom.ground.y1}
        x2=${geom.ground.x2}
        y2=${geom.ground.y2}
      />

      <rect
        class="mv-hf-port is-supply${supplyActive ? "" : " is-idle"}"
        x=${geom.supplyDuct.x}
        y=${geom.supplyDuct.y}
        width=${geom.supplyDuct.width}
        height=${geom.supplyDuct.height}
        rx=${geom.supplyDuct.rx}
      />
      <line
        class="mv-hf-louver is-supply${supplyActive ? "" : " is-idle"}"
        x1=${geom.supplyLouver.x1}
        y1=${geom.supplyLouver.y1}
        x2=${geom.supplyLouver.x2}
        y2=${geom.supplyLouver.y2}
      />
      <rect
        class="mv-hf-port is-extract${extractActive ? "" : " is-idle"}"
        x=${geom.extractDuct.x}
        y=${geom.extractDuct.y}
        width=${geom.extractDuct.width}
        height=${geom.extractDuct.height}
        rx=${geom.extractDuct.rx}
      />
      <line
        class="mv-hf-louver is-extract${extractActive ? "" : " is-idle"}"
        x1=${geom.extractLouver.x1}
        y1=${geom.extractLouver.y1}
        x2=${geom.extractLouver.x2}
        y2=${geom.extractLouver.y2}
      />

      ${_renderExternalStream({
        stream: "supply",
        outerPath: geom.supplyOuterPath,
        arrowHeads: geom.supplyArrowHeads,
        innerPath: geom.supplyInnerPath,
        active: supplyActive,
        strokeWidth: opts.supplyWidth,
      })}

      ${
        showCrossStream
          ? interiorActive
            ? svg`
                <path class="mv-hf-interior-halo" d=${geom.interiorPath} stroke=${gradUrl} />
                <path
                  class="mv-hf-flow-line is-interior"
                  data-mv-flow-stream="interior"
                  d=${geom.interiorPath}
                  stroke=${gradUrl}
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
        outerPath: geom.extractOuterPath,
        arrowHeads: geom.extractArrowHeads,
        innerPath: geom.extractInnerPath,
        active: extractActive,
        strokeWidth: opts.extractWidth,
      })}
    </svg>
  `;
}
