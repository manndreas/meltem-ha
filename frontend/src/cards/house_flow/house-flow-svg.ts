/**
 * Isometric 2.5D glass-slate house SVG template ("Iso Glass Stage") and
 * companion pressure-balance bar shared by `meltem-house-control-card` and
 * `meltem-cross-ventilation-card`.
 *
 * Intentionally contains zero `<text>` elements and zero 1px ground lines:
 * all telemetry values and status pills render as crisp HTML above the stage,
 * gradient stop colors resolve via CSS custom properties for WebKit parity,
 * and laminar wave motion is driven via WAAPI (`FlowAnimationController`).
 */

import { html, nothing, type SVGTemplateResult, svg, type TemplateResult } from "lit";

import {
  createDashFlowTrack,
  type FlowAnimationController,
  type FlowTrackOptions,
} from "../../controllers/flow_animation.ts";
import {
  computeTreeSway,
  HOUSE_FLOW_DASH_PERIOD,
  HOUSE_FLOW_INTERIOR_DASH_PERIOD,
  type HouseFlowAnimationRates,
  type PressureBalanceBarGeometry,
} from "./house-flow-logic.ts";

export type HouseFlowVariant = "overview" | "cross_vent";

export interface HouseFlowSvgOptions {
  readonly uid: number;
  readonly variant: HouseFlowVariant;
  readonly dark: boolean;
  readonly crossVent: boolean;
  readonly unbalanced: boolean;
  readonly supplyActive: boolean;
  readonly extractActive: boolean;
  readonly interiorActive: boolean;
  readonly supplyRatio: number;
  readonly extractRatio: number;
  readonly supplyWidth: number;
  readonly extractWidth: number;
  readonly paused: boolean;
}

const _SUPPLY_PATHS = [
  "M 10 52 C 52 48, 88 61, 128 66 C 150 69, 164 71, 181 72",
  "M 10 71 C 54 76, 92 67, 130 73 C 151 76, 165 75.5, 181 76.5",
  "M 10 90 C 52 94, 90 80, 128 80.5 C 150 81, 164 81, 181 81",
] as const;

const _EXTRACT_PATHS = [
  "M239 71 C 258 69, 272 67, 294 64 C 334 59, 370 48, 410 52",
  "M239 75.5 C 258 75, 272 76, 294 73 C 334 67, 370 76, 410 71",
  "M239 80 C 258 80.5, 272 82, 294 82 C 334 82, 370 94, 410 89",
] as const;

const _INTERIOR_PATHS = [
  "M178 70 C 198 66, 218 65, 240 69",
  "M178 76 C 198 73, 218 73, 240 75",
  "M178 82 C 198 81, 218 81, 240 81",
] as const;

const _WAVE_TRACKS: readonly FlowTrackOptions[] = [
  createDashFlowTrack(HOUSE_FLOW_DASH_PERIOD, 1400, 0),
  createDashFlowTrack(HOUSE_FLOW_DASH_PERIOD, 1400, -260),
  createDashFlowTrack(HOUSE_FLOW_DASH_PERIOD, 1400, -520),
];

const _INTERIOR_TRACKS: readonly FlowTrackOptions[] = [
  createDashFlowTrack(HOUSE_FLOW_INTERIOR_DASH_PERIOD, 1050, 0),
  createDashFlowTrack(HOUSE_FLOW_INTERIOR_DASH_PERIOD, 1050, -180),
  createDashFlowTrack(HOUSE_FLOW_INTERIOR_DASH_PERIOD, 1050, -360),
];

let _houseFlowSvgSeq = 0;

/** Allocate a monotonic SVG gradient/mask UID once per card instance. */
export function nextHouseFlowSvgUid(): number {
  _houseFlowSvgSeq += 1;
  return _houseFlowSvgSeq;
}

/**
 * Synchronize all active SVG house-flow laminar streamlines inside `root` with
 * a `FlowAnimationController` and prune any detached/stopped elements.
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
      const rawStrand = Number(el.dataset.mvFlowStrand ?? "0");
      const strandIdx =
        Number.isInteger(rawStrand) && rawStrand >= 0 && rawStrand < 3 ? rawStrand : 0;
      const rate =
        stream === "supply"
          ? rates.supplyRate
          : stream === "extract"
            ? rates.extractRate
            : stream === "interior"
              ? rates.interiorRate
              : 0;
      const track = stream === "interior" ? _INTERIOR_TRACKS[strandIdx] : _WAVE_TRACKS[strandIdx];
      active.add(el);
      flowAnim.sync(el, rate, track);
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

function _clampNorm(ratio: number): number {
  return Number.isFinite(ratio) && ratio > 0 ? Math.min(1, ratio) : 0;
}

function _renderLaminarGroup(opts: {
  readonly stream: "supply" | "extract";
  readonly paths: readonly string[];
  readonly maskUrl: string;
  readonly blurUrl: string;
  readonly active: boolean;
  readonly ratio: number;
  readonly baseStrokeWidth: number;
}): SVGTemplateResult {
  const cls = opts.stream === "supply" ? "is-supply" : "is-extract";
  const norm = opts.active ? _clampNorm(opts.ratio) : 0;
  const ribbonOpacity = (0.45 + norm * 0.55).toFixed(2);
  const waveOpacity = (0.42 + norm * 0.58).toFixed(2);
  const scaleFactor = opts.baseStrokeWidth / 2.0;

  return svg`
    <g mask=${opts.maskUrl}>
      ${
        opts.active
          ? svg`
              <g class="mv-hf-ribbon ${cls}" filter=${opts.blurUrl} opacity=${ribbonOpacity}>
                ${opts.paths.map(
                  (d, i) => svg`
                    <path
                      d=${d}
                      stroke-width=${i === 1 ? 6.5 : 5.5}
                      opacity=${i === 1 ? "0.28" : "0.22"}
                    />
                  `,
                )}
              </g>
            `
          : nothing
      }
      <g class="mv-hf-guide ${cls}${opts.active ? "" : " is-idle"}">
        ${opts.paths.map(
          (d, i) => svg`
            <path
              d=${d}
              stroke-width=${i === 1 ? 1.35 : 1.15}
              opacity=${i === 1 ? "0.30" : "0.24"}
            />
          `,
        )}
      </g>
      ${
        opts.active
          ? svg`
              <g>
                ${opts.paths.map((d, i) => {
                  const rawWidth = i === 1 ? 2.2 + norm * 0.8 : 1.7 + norm * 0.6;
                  const sw = (rawWidth * scaleFactor).toFixed(2);
                  return svg`
                    <path
                      class="mv-hf-flow-line ${cls}"
                      data-mv-flow-stream=${opts.stream}
                      data-mv-flow-strand=${String(i)}
                      d=${d}
                      opacity=${waveOpacity}
                      stroke-width=${sw}
                      stroke-dasharray=${i === 1 ? "40 40" : "34 46"}
                    />
                  `;
                })}
              </g>
            `
          : nothing
      }
    </g>
  `;
}

/** Render the isometric 2.5D glass-slate house SVG (zero `<text>` nodes). */
export function renderHouseFlowSvg(opts: HouseFlowSvgOptions): TemplateResult {
  const uid = opts.uid;
  const xrayActive = (opts.variant === "cross_vent" || opts.crossVent) && opts.interiorActive;
  const sNorm = opts.supplyActive ? _clampNorm(opts.supplyRatio) : 0;
  const eNorm = opts.extractActive ? _clampNorm(opts.extractRatio) : 0;
  const treeSway = computeTreeSway(eNorm);

  const roofGradId = `mv-hf-roof-${uid}`;
  const leftGradId = `mv-hf-left-${uid}`;
  const rightGradId = `mv-hf-right-${uid}`;
  const glowSId = `mv-hf-glows-${uid}`;
  const glowEId = `mv-hf-glowe-${uid}`;
  const cvGradId = `mv-hf-cv-${uid}`;
  const treeGradId = `mv-hf-tree-${uid}`;
  const maskSGradId = `mv-hf-masks-g-${uid}`;
  const maskSId = `mv-hf-masks-${uid}`;
  const maskEGradId = `mv-hf-maske-g-${uid}`;
  const maskEId = `mv-hf-maske-${uid}`;
  const blurId = `mv-hf-blur-${uid}`;

  const svgClasses = [
    "mv-hf-svg",
    opts.dark ? "is-dark" : "",
    opts.variant === "cross_vent" ? "is-cross-vent-variant" : "is-overview-variant",
    xrayActive ? "is-xray" : "",
    opts.unbalanced ? "is-unbalanced" : "",
    opts.paused ? "is-paused" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const ambGlowSOpacity = (0.16 + sNorm * 0.65).toFixed(2);
  const ambGlowEOpacity = (0.16 + eNorm * 0.65).toFixed(2);
  const recessSOpacity = (0.12 + sNorm * 0.42).toFixed(2);
  const recessEOpacity = (0.12 + eNorm * 0.42).toFixed(2);

  return html`
    <svg class=${svgClasses} viewBox="0 0 420 132" direction="ltr" aria-hidden="true">
      <defs>
        <linearGradient id=${roofGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop class="mv-hf-stop-roof-a" offset="0%" />
          <stop class="mv-hf-stop-roof-b" offset="100%" />
        </linearGradient>
        <linearGradient id=${leftGradId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop class="mv-hf-stop-left-a" offset="0%" />
          <stop class="mv-hf-stop-left-b" offset="100%" />
        </linearGradient>
        <linearGradient id=${rightGradId} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop class="mv-hf-stop-right-a" offset="0%" />
          <stop class="mv-hf-stop-right-b" offset="100%" />
        </linearGradient>

        <radialGradient id=${glowSId} cx="50%" cy="50%" r="50%">
          <stop class="mv-hf-stop-supply" offset="0%" stop-opacity="0.52" />
          <stop class="mv-hf-stop-supply" offset="55%" stop-opacity="0.15" />
          <stop class="mv-hf-stop-supply" offset="100%" stop-opacity="0" />
        </radialGradient>
        <radialGradient id=${glowEId} cx="50%" cy="50%" r="50%">
          <stop class="mv-hf-stop-extract" offset="0%" stop-opacity="0.52" />
          <stop class="mv-hf-stop-extract" offset="55%" stop-opacity="0.15" />
          <stop class="mv-hf-stop-extract" offset="100%" stop-opacity="0" />
        </radialGradient>

        <linearGradient id=${cvGradId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop class="mv-hf-stop-supply" offset="0%" />
          <stop class="mv-hf-stop-mid" offset="50%" />
          <stop class="mv-hf-stop-extract" offset="100%" />
        </linearGradient>

        <linearGradient id=${treeGradId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop class="mv-hf-stop-tree-a" offset="0%" />
          <stop class="mv-hf-stop-tree-b" offset="100%" />
        </linearGradient>

        <linearGradient id=${maskSGradId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0" />
          <stop offset="16%" stop-color="#ffffff" stop-opacity="0.08" />
          <stop offset="34%" stop-color="#ffffff" stop-opacity="0.42" />
          <stop offset="56%" stop-color="#ffffff" stop-opacity="0.95" />
          <stop offset="86%" stop-color="#ffffff" stop-opacity="1" />
          <stop offset="95%" stop-color="#ffffff" stop-opacity="0.55" />
          <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
        </linearGradient>
        <mask id=${maskSId}>
          <rect x="6" y="0" width="177" height="132" fill=${`url(#${maskSGradId})`} />
        </mask>

        <linearGradient id=${maskEGradId} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0" />
          <stop offset="5%" stop-color="#ffffff" stop-opacity="0.55" />
          <stop offset="14%" stop-color="#ffffff" stop-opacity="1" />
          <stop offset="44%" stop-color="#ffffff" stop-opacity="0.95" />
          <stop offset="66%" stop-color="#ffffff" stop-opacity="0.42" />
          <stop offset="84%" stop-color="#ffffff" stop-opacity="0.08" />
          <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
        </linearGradient>
        <mask id=${maskEId}>
          <rect x="237" y="0" width="177" height="132" fill=${`url(#${maskEGradId})`} />
        </mask>

        <filter id=${blurId} x="-12%" y="-30%" width="124%" height="160%">
          <feGaussianBlur stdDeviation="2.5" />
        </filter>
      </defs>

      <g class="mv-hf-sky-dark">
        <path d="M294 16 A8.5 8.5 0 1 0 304 26 A6.8 6.8 0 1 1 294 16 Z" opacity="0.65" />
        <circle cx="314" cy="17" r="1.15" opacity="0.55" />
        <circle cx="282" cy="13" r="0.9" opacity="0.42" />
        <circle cx="308" cy="29" r="0.8" opacity="0.38" />
      </g>
      <g class="mv-hf-sky-light">
        <circle cx="298" cy="21" r="6.5" opacity="0.5" />
        <circle cx="298" cy="21" r="11.5" opacity="0.16" />
      </g>

      <g>
        <ellipse class="mv-hf-shadow" cx="290" cy="88" rx="13" ry="4.5" opacity="0.7" />
        <path class="mv-hf-tree-trunk" d="M290 88 L290 67" stroke-width="2.2" />
        <path class="mv-hf-tree-trunk" d="M290 76 L294 72" stroke-width="1.2" opacity="0.8" />
        <g
          class="mv-hf-tree-sway"
          style=${`--mv-hf-sway-deg: ${treeSway.deg}; --mv-hf-sway-dur: ${treeSway.dur};`}
        >
          <ellipse
            class="mv-hf-tree-foliage"
            cx="290"
            cy="59"
            rx="11.5"
            ry="15"
            fill=${`url(#${treeGradId})`}
            stroke-width="1"
            opacity="0.82"
          />
          <ellipse
            class="mv-hf-tree-foliage"
            cx="295"
            cy="64"
            rx="7.5"
            ry="9.5"
            fill=${`url(#${treeGradId})`}
            stroke-width="0.9"
            opacity="0.75"
          />
        </g>
        <ellipse
          class="mv-hf-tree-foliage"
          cx="277"
          cy="86.5"
          rx="5.5"
          ry="3.8"
          fill=${`url(#${treeGradId})`}
          stroke-width="0.8"
          opacity="0.72"
        />
      </g>

      <ellipse class="mv-hf-shadow" cx="208" cy="98" rx="64" ry="16" />
      <ellipse
        class="mv-hf-amb-glow"
        cx="176"
        cy="76"
        rx="28"
        ry="20"
        fill=${`url(#${glowSId})`}
        opacity=${opts.supplyActive ? ambGlowSOpacity : "0"}
      />
      <ellipse
        class="mv-hf-amb-glow"
        cx="242"
        cy="75"
        rx="28"
        ry="20"
        fill=${`url(#${glowEId})`}
        opacity=${opts.extractActive ? ambGlowEOpacity : "0"}
      />

      ${
        xrayActive
          ? svg`
              <g class="mv-hf-wire-back">
                <line x1="154" y1="93" x2="213" y2="73" />
                <line x1="213" y1="73" x2="266" y2="89" />
                <line x1="213" y1="73" x2="213" y2="39" />
              </g>
              <g>
                ${_INTERIOR_PATHS.map(
                  (d, i) => svg`
                    <path
                      class="mv-hf-interior-glow"
                      d=${d}
                      stroke=${`url(#${cvGradId})`}
                      stroke-width=${i === 1 ? 5.5 : 4.5}
                      opacity=${i === 1 ? "0.22" : "0.18"}
                      filter=${`url(#${blurId})`}
                    />
                    <path
                      class="mv-hf-flow-line is-interior"
                      data-mv-flow-stream="interior"
                      data-mv-flow-strand=${String(i)}
                      d=${d}
                      stroke=${`url(#${cvGradId})`}
                      stroke-width=${i === 1 ? 2.2 : 1.8}
                      stroke-dasharray=${i === 1 ? "22 18" : "18 22"}
                    />
                  `,
                )}
              </g>
            `
          : nothing
      }

      <polygon
        class="mv-hf-face-left"
        points="154,57 180,34 206,68 206,108 154,92"
        fill=${`url(#${leftGradId})`}
      />
      <polygon
        class="mv-hf-face-right"
        points="206,68 266,49 266,88 206,108"
        fill=${`url(#${rightGradId})`}
      />
      <polygon
        class="mv-hf-face-roof"
        points="180,32 239,20 270,48 207,68"
        fill=${`url(#${roofGradId})`}
      />
      <polyline class="mv-hf-roof-hi" points="149,58 180,32 207,68" />

      <polygon class="mv-hf-vent-recess" points="169,65 184,69.8 184,88.2 169,83.4" />
      <polygon
        class="mv-hf-recess-glow is-supply"
        points="169,65 184,69.8 184,88.2 169,83.4"
        opacity=${opts.supplyActive ? recessSOpacity : "0"}
      />
      <polygon class="mv-hf-vent-recess" points="234,68.8 250,63.5 250,81.8 234,87.1" />
      <polygon
        class="mv-hf-recess-glow is-extract"
        points="234,68.8 250,63.5 250,81.8 234,87.1"
        opacity=${opts.extractActive ? recessEOpacity : "0"}
      />

      ${_renderLaminarGroup({
        stream: "supply",
        paths: _SUPPLY_PATHS,
        maskUrl: `url(#${maskSId})`,
        blurUrl: `url(#${blurId})`,
        active: opts.supplyActive,
        ratio: sNorm,
        baseStrokeWidth: opts.supplyWidth,
      })}
      ${_renderLaminarGroup({
        stream: "extract",
        paths: _EXTRACT_PATHS,
        maskUrl: `url(#${maskEId})`,
        blurUrl: `url(#${blurId})`,
        active: opts.extractActive,
        ratio: eNorm,
        baseStrokeWidth: opts.extractWidth,
      })}

      <g class="mv-hf-vent is-supply${opts.supplyActive ? "" : " is-idle"}">
        <polygon points="169,65 184,69.8 184,88.2 169,83.4" />
        <line x1="171.3" y1="69.8" x2="181.7" y2="73.1" />
        <line x1="171.3" y1="74.5" x2="181.7" y2="77.8" />
        <line x1="171.3" y1="79.2" x2="181.7" y2="82.5" />
      </g>
      <g class="mv-hf-vent is-extract${opts.extractActive ? "" : " is-idle"}">
        <polygon points="234,68.8 250,63.5 250,81.8 234,87.1" />
        <line x1="236.4" y1="72.6" x2="247.6" y2="68.9" />
        <line x1="236.4" y1="77.3" x2="247.6" y2="73.6" />
        <line x1="236.4" y1="82.0" x2="247.6" y2="78.3" />
      </g>
    </svg>
  `;
}

/** Render the bottom pressure balance bar (`−` | center-zero track + dot | `+`). */
export function renderPressureBalanceBar(
  bar: PressureBalanceBarGeometry,
  anyActive: boolean,
): TemplateResult {
  const activeDelta = anyActive && bar.direction !== "balanced";
  const toneClass = !activeDelta
    ? "dir-balanced"
    : bar.direction === "negative"
      ? "dir-negative"
      : "dir-positive";
  const markerStyle = `inset-inline-start: ${bar.markerPct}%;`;

  return html`
    <div class="mv-hf-bottom-bar" aria-hidden="true">
      <span class="mv-hf-sign">
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
          <line x1="2" y1="5" x2="8" y2="5" />
        </svg>
      </span>
      <span class="mv-balance-track">
        <span class="mv-balance-center"></span>
        <span
          class="mv-balance-fill dir-negative"
          style=${`width: ${bar.direction === "negative" ? bar.fillWidthPct : 0}%;`}
        ></span>
        <span
          class="mv-balance-fill dir-positive"
          style=${`width: ${bar.direction === "positive" ? bar.fillWidthPct : 0}%;`}
        ></span>
        <span
          class="mv-balance-marker ${toneClass}${activeDelta ? " is-glow" : ""}"
          style=${markerStyle}
        ></span>
      </span>
      <span class="mv-hf-sign">
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
          <line x1="2" y1="5" x2="8" y2="5" />
          <line x1="5" y1="2" x2="5" y2="8" />
        </svg>
      </span>
    </div>
  `;
}
