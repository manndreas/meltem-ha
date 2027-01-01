/**
 * 2.5D isometric glass-slate hexagon heat exchanger SVG template ("Iso Glass Core")
 * for `custom:meltem-heat-recovery-card`.
 *
 * Shares the glass-slate facet lighting, recessed 3D side-wall vents, flush
 * illuminated edge slots, translucent counterflow interior, and 3-layer glowing
 * laminar streams of the whole-house Iso Glass Stage on a `260x156` stage.
 */

import { html, nothing, type SVGTemplateResult, svg, type TemplateResult } from "lit";

import {
  createDashFlowTrack,
  type FlowAnimationController,
  type FlowTrackOptions,
} from "../../controllers/flow_animation.ts";
import { HRV_FLOW_DASH_PERIOD } from "./hrv-logic.ts";

export interface HrvFlowSvgOptions {
  readonly uid: number;
  readonly dark: boolean;
  readonly paused: boolean;
  readonly ariaLabel: string;
  readonly supplyActive: boolean;
  readonly extractActive: boolean;
  readonly supplyRatio: number;
  readonly extractRatio: number;
}

export interface HrvFlowAnimationRates {
  readonly supplyRate: number;
  readonly extractRate: number;
}

/* Laminar 3-strand paths meet all 4 hexagon edges at exact 30° normal angles (C1-continuous with the interior streams). */
const _OUTDOOR_PATHS = [
  "M 4 19 C 38 22.5, 75 31.5, 91.5 41.0",
  "M 4 39 C 38 39.5, 72.5 38.0, 88.0 47.0",
  "M 4 59 C 40 53.0, 71.0 45.2, 84.5 53.0",
] as const;

const _SUPPLY_PATHS = [
  "M 175.5 89.0 C 189.0 96.8, 220 93.0, 256 87",
  "M 172.0 95.0 C 187.5 104.0, 222 106.5, 256 107",
  "M 168.5 101.0 C 185.0 110.5, 222 123.0, 256 127",
] as const;

const _EXTRACT_PATHS = [
  "M 256 19 C 222 22.5, 185 31.5, 168.5 41.0",
  "M 256 39 C 222 39.5, 187.5 38.0, 172.0 47.0",
  "M 256 59 C 220 53.0, 189.0 45.2, 175.5 53.0",
] as const;

const _EXHAUST_PATHS = [
  "M 84.5 89.0 C 71.0 96.8, 40 93.0, 4 87",
  "M 88.0 95.0 C 72.5 104.0, 38 106.5, 4 107",
  "M 91.5 101.0 C 75.0 110.5, 38 123.0, 4 127",
] as const;

/* Translucent counterflow streams crossing inside the frosted-glass exchanger core with C1 tangent continuity at every edge slot. */
const _INTERIOR_SUPPLY_PATHS = [
  "M 91.5 41.0 C 119 56.8, 148 73.2, 175.5 89.0",
  "M 88.0 47.0 C 116 63.0, 144 79.0, 172.0 95.0",
  "M 84.5 53.0 C 112 68.8, 141 85.2, 168.5 101.0",
] as const;

const _INTERIOR_EXTRACT_PATHS = [
  "M 168.5 41.0 C 141 56.8, 112 73.2, 84.5 89.0",
  "M 172.0 47.0 C 144 63.0, 116 79.0, 88.0 95.0",
  "M 175.5 53.0 C 148 68.8, 119 85.2, 91.5 101.0",
] as const;

/* Recessed side-wall vents nestled inside the 9px tall 3D lower side facets (matching the house side vents). */
const _SIDE_PORT_BL = "82.4,86.9 93.6,106.1 93.6,112.1 82.4,92.9";
const _SIDE_PORT_BR = "177.6,86.9 166.4,106.1 166.4,112.1 177.6,92.9";

/* Flush illuminated edge collars sitting directly in all 4 diagonal hexagon edges (zero sticker box on top glass). */
const _EDGE_SLOTS = {
  tl: { x1: 82.4, y1: 56.6, x2: 93.6, y2: 37.4 },
  tr: { x1: 177.6, y1: 56.6, x2: 166.4, y2: 37.4 },
  bl: { x1: 82.4, y1: 85.4, x2: 93.6, y2: 104.6 },
  br: { x1: 177.6, y1: 85.4, x2: 166.4, y2: 104.6 },
} as const;

const _HRV_STRAND_TRACKS: readonly FlowTrackOptions[] = [
  createDashFlowTrack(HRV_FLOW_DASH_PERIOD, 1350, 0),
  createDashFlowTrack(HRV_FLOW_DASH_PERIOD, 1350, -240),
  createDashFlowTrack(HRV_FLOW_DASH_PERIOD, 1350, -480),
];

let _hrvFlowSvgSeq = 0;

/** Allocate a monotonic SVG gradient/clip/mask UID once per card instance. */
export function nextHrvFlowSvgUid(): number {
  _hrvFlowSvgSeq += 1;
  return _hrvFlowSvgSeq;
}

/**
 * Synchronize all active HRV laminar stream paths inside `root` with a
 * `FlowAnimationController` and prune any detached/stopped elements.
 */
export function syncHrvFlowAnimations(
  root: ParentNode | null | undefined,
  flowAnim: Pick<FlowAnimationController, "sync" | "prune">,
  rates: HrvFlowAnimationRates,
): void {
  const active = new Set<Element>();
  if (root) {
    for (const el of root.querySelectorAll<SVGElement>(
      ".mv-hrv-stream-flow[data-mv-flow-stream]",
    )) {
      const stream = el.dataset.mvFlowStream;
      const rawStrand = Number(el.dataset.mvFlowStrand ?? "0");
      const strandIdx =
        Number.isInteger(rawStrand) && rawStrand >= 0 && rawStrand < 3 ? rawStrand : 0;
      const rate =
        stream === "supply" ? rates.supplyRate : stream === "extract" ? rates.extractRate : 0;
      active.add(el);
      flowAnim.sync(el, rate, _HRV_STRAND_TRACKS[strandIdx]);
      if (typeof el.getAnimations === "function") {
        for (const anim of el.getAnimations()) {
          anim.finished?.catch?.(() => {});
        }
      }
    }
  }
  flowAnim.prune(active);
}

function _clampNorm(ratio: number): number {
  return Number.isFinite(ratio) && ratio > 0 ? Math.min(1, ratio) : 0;
}

function _renderStreamBundle(opts: {
  readonly colorClass: "is-outdoor" | "is-supply" | "is-extract" | "is-exhaust";
  readonly stream: "supply" | "extract";
  readonly paths: readonly string[];
  readonly blurUrl: string;
  readonly active: boolean;
  readonly ratio: number;
}): SVGTemplateResult {
  const streamCls = opts.stream === "supply" ? "is-supply" : "is-extract";
  const norm = opts.active ? _clampNorm(opts.ratio) : 0;
  const ribbonOpacity = (0.45 + norm * 0.55).toFixed(2);
  const waveOpacity = (0.48 + norm * 0.52).toFixed(2);

  return svg`
    <g class="mv-hrv-stream-group ${opts.colorClass}${opts.active ? "" : " is-idle"}">
      ${
        opts.active
          ? svg`
              <g class="mv-hrv-ribbon" filter=${opts.blurUrl} opacity=${ribbonOpacity}>
                ${opts.paths.map(
                  (d, i) => svg`
                    <path
                      d=${d}
                      stroke-width=${i === 1 ? 5.6 : 4.6}
                      opacity=${i === 1 ? "0.28" : "0.20"}
                    />
                  `,
                )}
              </g>
            `
          : nothing
      }
      ${opts.paths.map(
        (d, i) => svg`
          <path
            class="mv-hrv-track"
            d=${d}
            stroke-width=${i === 1 ? 1.3 : 1.1}
            opacity=${i === 1 ? "0.30" : "0.24"}
          />
        `,
      )}
      ${
        opts.active
          ? opts.paths.map((d, i) => {
              const sw = (i === 1 ? 2.1 + norm * 0.65 : 1.65 + norm * 0.5).toFixed(2);
              return svg`
                <path
                  class="mv-hrv-stream-flow ${streamCls}"
                  data-mv-flow-stream=${opts.stream}
                  data-mv-flow-strand=${String(i)}
                  d=${d}
                  opacity=${waveOpacity}
                  stroke-width=${sw}
                  stroke-dasharray=${i === 1 ? "34 34" : "28 40"}
                />
              `;
            })
          : nothing
      }
    </g>
  `;
}

function _renderInteriorBundle(opts: {
  readonly stream: "supply" | "extract";
  readonly paths: readonly string[];
  readonly gradUrl: string;
  readonly blurUrl: string;
  readonly ratio: number;
}): SVGTemplateResult {
  const norm = _clampNorm(opts.ratio);
  const waveOpacity = (0.28 + norm * 0.24).toFixed(2);
  const glowOpacity = (0.14 + norm * 0.14).toFixed(2);
  const streamCls = opts.stream === "supply" ? "is-supply" : "is-extract";

  return svg`
    <g class="mv-hrv-interior-group" fill="none" stroke-linecap="round">
      <g class="mv-hrv-interior-glow" filter=${opts.blurUrl} opacity=${glowOpacity}>
        ${opts.paths.map(
          (d, i) => svg`
            <path
              d=${d}
              stroke=${opts.gradUrl}
              stroke-width=${i === 1 ? 4.8 : 3.8}
            />
          `,
        )}
      </g>
      ${opts.paths.map(
        (d, i) => svg`
          <path
            class="mv-hrv-interior-guide"
            d=${d}
            stroke=${opts.gradUrl}
            stroke-width=${i === 1 ? 1.15 : 0.95}
          />
        `,
      )}
      ${opts.paths.map(
        (d, i) => svg`
          <path
            class="mv-hrv-stream-flow ${streamCls}"
            data-mv-flow-stream=${opts.stream}
            data-mv-flow-strand=${String(i)}
            d=${d}
            stroke=${opts.gradUrl}
            opacity=${waveOpacity}
            stroke-width=${i === 1 ? 1.85 : 1.45}
            stroke-dasharray=${i === 1 ? "34 34" : "28 40"}
          />
        `,
      )}
    </g>
  `;
}

function _renderEdgeSlot(opts: {
  readonly slot: {
    readonly x1: number;
    readonly y1: number;
    readonly x2: number;
    readonly y2: number;
  };
  readonly colorClass: "is-outdoor" | "is-supply" | "is-extract" | "is-exhaust";
  readonly active: boolean;
}): SVGTemplateResult {
  const { slot, colorClass, active } = opts;
  return svg`
    <line
      class="mv-hrv-slot-recess"
      x1=${slot.x1}
      y1=${slot.y1}
      x2=${slot.x2}
      y2=${slot.y2}
    />
    <line
      class="mv-hrv-slot-accent ${colorClass}${active ? "" : " is-idle"}"
      x1=${slot.x1}
      y1=${slot.y1}
      x2=${slot.x2}
      y2=${slot.y2}
    />
  `;
}

/** Render the 260x156 2.5D glass-slate hexagon exchanger SVG. */
export function renderHrvFlowSvg(opts: HrvFlowSvgOptions): TemplateResult {
  const { uid } = opts;
  const sNorm = opts.supplyActive ? _clampNorm(opts.supplyRatio) : 0;
  const eNorm = opts.extractActive ? _clampNorm(opts.extractRatio) : 0;
  const sRecessOpacity = (0.18 + sNorm * 0.34).toFixed(2);
  const eRecessOpacity = (0.18 + eNorm * 0.34).toFixed(2);
  const sAmbOpacity = (0.22 + sNorm * 0.45).toFixed(2);
  const eAmbOpacity = (0.22 + eNorm * 0.45).toFixed(2);

  const shadowId = `mv-hrv-shadow-${uid}`;
  const fillId = `mv-hrv-fill-${uid}`;
  const wallLeftId = `mv-hrv-wl-${uid}`;
  const wallFrontId = `mv-hrv-wf-${uid}`;
  const wallRightId = `mv-hrv-wr-${uid}`;
  const sheenId = `mv-hrv-sheen-${uid}`;
  const clipId = `mv-hrv-clip-${uid}`;
  const glowTlId = `mv-hrv-gl-tl-${uid}`;
  const glowTrId = `mv-hrv-gl-tr-${uid}`;
  const glowBlId = `mv-hrv-gl-bl-${uid}`;
  const glowBrId = `mv-hrv-gl-br-${uid}`;
  const fadeGradId = `mv-hrv-fade-g-${uid}`;
  const fadeMaskId = `mv-hrv-fade-${uid}`;
  const inSupGradId = `mv-hrv-in-sup-${uid}`;
  const inExtGradId = `mv-hrv-in-ext-${uid}`;
  const blurId = `mv-hrv-blur-${uid}`;
  const blurUrl = `url(#${blurId})`;

  const svgClasses = ["mv-hrv-svg", opts.dark ? "is-dark" : "", opts.paused ? "is-paused" : ""]
    .filter(Boolean)
    .join(" ");

  return html`
    <svg
      class=${svgClasses}
      width="260"
      height="156"
      viewBox="0 0 260 156"
      direction="ltr"
      role="img"
      aria-label=${opts.ariaLabel}
    >
      <defs>
        <radialGradient id=${shadowId} cx="50%" cy="50%" r="50%">
          <stop class="mv-hrv-stop-shadow" offset="0%" />
          <stop class="mv-hrv-stop-shadow" offset="100%" stop-opacity="0" />
        </radialGradient>

        <linearGradient id=${fillId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop class="mv-hrv-stop-roof-a" offset="0%" />
          <stop class="mv-hrv-stop-roof-b" offset="100%" />
        </linearGradient>
        <linearGradient id=${wallLeftId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop class="mv-hrv-stop-wl-a" offset="0%" />
          <stop class="mv-hrv-stop-wl-b" offset="100%" />
        </linearGradient>
        <linearGradient id=${wallFrontId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop class="mv-hrv-stop-wf-a" offset="0%" />
          <stop class="mv-hrv-stop-wf-b" offset="100%" />
        </linearGradient>
        <linearGradient id=${wallRightId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop class="mv-hrv-stop-wr-a" offset="0%" />
          <stop class="mv-hrv-stop-wr-b" offset="100%" />
        </linearGradient>
        <linearGradient id=${sheenId} x1="15%" y1="0%" x2="85%" y2="100%">
          <stop class="mv-hrv-stop-sheen" offset="0%" stop-opacity="0.14" />
          <stop class="mv-hrv-stop-sheen" offset="42%" stop-opacity="0.03" />
          <stop class="mv-hrv-stop-sheen" offset="100%" stop-opacity="0" />
        </linearGradient>

        <clipPath id=${clipId}>
          <polygon points="102,23 158,23 186,71 158,119 102,119 74,71" />
        </clipPath>

        <radialGradient id=${glowTlId} cx="50%" cy="50%" r="50%">
          <stop class="mv-hrv-stop-outdoor" offset="0%" stop-opacity="0.34" />
          <stop class="mv-hrv-stop-outdoor" offset="55%" stop-opacity="0.10" />
          <stop class="mv-hrv-stop-outdoor" offset="100%" stop-opacity="0" />
        </radialGradient>
        <radialGradient id=${glowTrId} cx="50%" cy="50%" r="50%">
          <stop class="mv-hrv-stop-extract" offset="0%" stop-opacity="0.34" />
          <stop class="mv-hrv-stop-extract" offset="55%" stop-opacity="0.10" />
          <stop class="mv-hrv-stop-extract" offset="100%" stop-opacity="0" />
        </radialGradient>
        <radialGradient id=${glowBlId} cx="50%" cy="50%" r="50%">
          <stop class="mv-hrv-stop-exhaust" offset="0%" stop-opacity="0.28" />
          <stop class="mv-hrv-stop-exhaust" offset="55%" stop-opacity="0.08" />
          <stop class="mv-hrv-stop-exhaust" offset="100%" stop-opacity="0" />
        </radialGradient>
        <radialGradient id=${glowBrId} cx="50%" cy="50%" r="50%">
          <stop class="mv-hrv-stop-supply" offset="0%" stop-opacity="0.34" />
          <stop class="mv-hrv-stop-supply" offset="55%" stop-opacity="0.10" />
          <stop class="mv-hrv-stop-supply" offset="100%" stop-opacity="0" />
        </radialGradient>

        <linearGradient
          id=${inSupGradId}
          gradientUnits="userSpaceOnUse"
          x1="88"
          y1="47"
          x2="172"
          y2="95"
        >
          <stop class="mv-hrv-stop-outdoor" offset="0%" />
          <stop class="mv-hrv-stop-supply" offset="100%" />
        </linearGradient>
        <linearGradient
          id=${inExtGradId}
          gradientUnits="userSpaceOnUse"
          x1="172"
          y1="47"
          x2="88"
          y2="95"
        >
          <stop class="mv-hrv-stop-extract" offset="0%" />
          <stop class="mv-hrv-stop-exhaust" offset="100%" />
        </linearGradient>

        <linearGradient id=${fadeGradId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0" />
          <stop offset="8%" stop-color="#ffffff" stop-opacity="0" />
          <stop offset="16%" stop-color="#ffffff" stop-opacity="0.14" />
          <stop offset="24%" stop-color="#ffffff" stop-opacity="0.56" />
          <stop offset="32%" stop-color="#ffffff" stop-opacity="1" />
          <stop offset="68%" stop-color="#ffffff" stop-opacity="1" />
          <stop offset="76%" stop-color="#ffffff" stop-opacity="0.56" />
          <stop offset="84%" stop-color="#ffffff" stop-opacity="0.14" />
          <stop offset="92%" stop-color="#ffffff" stop-opacity="0" />
          <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
        </linearGradient>
        <mask id=${fadeMaskId} maskUnits="userSpaceOnUse" x="0" y="0" width="260" height="156">
          <rect x="0" y="0" width="260" height="156" fill=${`url(#${fadeGradId})`} />
        </mask>
        <filter id=${blurId} x="-12%" y="-30%" width="124%" height="160%">
          <feGaussianBlur stdDeviation="2.5" />
        </filter>
      </defs>

      <g aria-hidden="true">
        <!-- Elliptical Ground Shadow & Ambient Port Glows -->
        <ellipse cx="130" cy="134" rx="58" ry="11" fill=${`url(#${shadowId})`} />
        <ellipse
          class="mv-hrv-amb-glow"
          cx="86"
          cy="48"
          rx="22"
          ry="18"
          fill=${`url(#${glowTlId})`}
          opacity=${opts.supplyActive ? sAmbOpacity : "0"}
        />
        <ellipse
          class="mv-hrv-amb-glow"
          cx="174"
          cy="95"
          rx="22"
          ry="18"
          fill=${`url(#${glowBrId})`}
          opacity=${opts.supplyActive ? sAmbOpacity : "0"}
        />
        <ellipse
          class="mv-hrv-amb-glow"
          cx="174"
          cy="48"
          rx="22"
          ry="18"
          fill=${`url(#${glowTrId})`}
          opacity=${opts.extractActive ? eAmbOpacity : "0"}
        />
        <ellipse
          class="mv-hrv-amb-glow"
          cx="86"
          cy="95"
          rx="22"
          ry="18"
          fill=${`url(#${glowBlId})`}
          opacity=${opts.extractActive ? eAmbOpacity : "0"}
        />

        <!-- 2.5D Extruded Side Facets (Left / Front Base / Right) -->
        <polygon
          class="mv-hrv-hex-side"
          points="74,71 102,119 102,128 74,80"
          fill=${`url(#${wallLeftId})`}
        />
        <polygon
          class="mv-hrv-hex-side"
          points="102,119 158,119 158,128 102,128"
          fill=${`url(#${wallFrontId})`}
        />
        <polygon
          class="mv-hrv-hex-side"
          points="158,119 186,71 186,80 158,128"
          fill=${`url(#${wallRightId})`}
        />

        <!-- Recessed 3D Side-Wall Vents Inside Lower Facets -->
        <polygon class="mv-hrv-port-recess" points=${_SIDE_PORT_BL} />
        <polygon
          class="mv-hrv-port-glow is-exhaust"
          points=${_SIDE_PORT_BL}
          opacity=${opts.extractActive ? eRecessOpacity : "0"}
        />
        <polygon
          class="mv-hrv-port-frame is-exhaust${opts.extractActive ? "" : " is-idle"}"
          points=${_SIDE_PORT_BL}
        />

        <polygon class="mv-hrv-port-recess" points=${_SIDE_PORT_BR} />
        <polygon
          class="mv-hrv-port-glow is-supply"
          points=${_SIDE_PORT_BR}
          opacity=${opts.supplyActive ? sRecessOpacity : "0"}
        />
        <polygon
          class="mv-hrv-port-frame is-supply${opts.supplyActive ? "" : " is-idle"}"
          points=${_SIDE_PORT_BR}
        />

        <!-- Top Frosted Glass-Slate Hexagon Face + Translucent Counterflow Streams -->
        <polygon
          class="mv-hrv-box"
          points="102,23 158,23 186,71 158,119 102,119 74,71"
          fill=${`url(#${fillId})`}
        />
        <g clip-path=${`url(#${clipId})`}>
          ${
            opts.supplyActive
              ? svg`
                  <circle cx="92" cy="46" r="36" fill=${`url(#${glowTlId})`} />
                  <circle cx="168" cy="96" r="36" fill=${`url(#${glowBrId})`} />
                  ${_renderInteriorBundle({
                    stream: "supply",
                    paths: _INTERIOR_SUPPLY_PATHS,
                    gradUrl: `url(#${inSupGradId})`,
                    blurUrl,
                    ratio: opts.supplyRatio,
                  })}
                `
              : nothing
          }
          ${
            opts.extractActive
              ? svg`
                  <circle cx="168" cy="46" r="36" fill=${`url(#${glowTrId})`} />
                  <circle cx="92" cy="96" r="36" fill=${`url(#${glowBlId})`} />
                  ${_renderInteriorBundle({
                    stream: "extract",
                    paths: _INTERIOR_EXTRACT_PATHS,
                    gradUrl: `url(#${inExtGradId})`,
                    blurUrl,
                    ratio: opts.extractRatio,
                  })}
                `
              : nothing
          }
          <polygon
            points="102,23 158,23 186,71 158,119 102,119 74,71"
            fill=${`url(#${sheenId})`}
          />
        </g>

        <!-- Glass-Slate Edges, Inner Bevel, and Crisp Upper Light Rim -->
        <polygon
          class="mv-hrv-hex-edge"
          points="102,23 158,23 186,71 158,119 102,119 74,71"
        />
        <polygon
          class="mv-hrv-hex-inner"
          points="105.5,28 154.5,28 179.5,71 154.5,114 105.5,114 80.5,71"
        />
        <polyline class="mv-hrv-hex-hi" points="74,71 102,23 158,23 186,71" />

        <!-- Four 3-Strand Glowing Laminar Airflow Streams -->
        <g mask=${`url(#${fadeMaskId})`} fill="none" stroke-linecap="round">
          ${_renderStreamBundle({
            colorClass: "is-outdoor",
            stream: "supply",
            paths: _OUTDOOR_PATHS,
            blurUrl,
            active: opts.supplyActive,
            ratio: opts.supplyRatio,
          })}
          ${_renderStreamBundle({
            colorClass: "is-supply",
            stream: "supply",
            paths: _SUPPLY_PATHS,
            blurUrl,
            active: opts.supplyActive,
            ratio: opts.supplyRatio,
          })}
          ${_renderStreamBundle({
            colorClass: "is-extract",
            stream: "extract",
            paths: _EXTRACT_PATHS,
            blurUrl,
            active: opts.extractActive,
            ratio: opts.extractRatio,
          })}
          ${_renderStreamBundle({
            colorClass: "is-exhaust",
            stream: "extract",
            paths: _EXHAUST_PATHS,
            blurUrl,
            active: opts.extractActive,
            ratio: opts.extractRatio,
          })}
        </g>

        <!-- Flush Illuminated Edge Slots Integrated Into the 4 Diagonal Hexagon Edges -->
        ${_renderEdgeSlot({ slot: _EDGE_SLOTS.tl, colorClass: "is-outdoor", active: opts.supplyActive })}
        ${_renderEdgeSlot({ slot: _EDGE_SLOTS.tr, colorClass: "is-extract", active: opts.extractActive })}
        ${_renderEdgeSlot({ slot: _EDGE_SLOTS.bl, colorClass: "is-exhaust", active: opts.extractActive })}
        ${_renderEdgeSlot({ slot: _EDGE_SLOTS.br, colorClass: "is-supply", active: opts.supplyActive })}
      </g>
    </svg>
  `;
}
