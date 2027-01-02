/**
 * Pure SVG renderer for Meltem humidity and CO₂ sensor control curves.
 */

import { html, nothing, svg, type TemplateResult } from "lit";

import { formatInteger, formatPercent } from "../../shared/format.ts";
import type { CurveKind, CurveSvgGeometry } from "./unit-settings-logic.ts";

export interface ControlCurveSvgOptions {
  readonly kind: CurveKind;
  readonly geom: CurveSvgGeometry;
  readonly startVal: number | null;
  readonly accent: string;
  readonly gradId: string;
  readonly liveStroke: string;
  readonly ariaLabel: string;
  readonly lang: string;
}

interface TriggerLabelLayout {
  readonly x: number;
  readonly anchor: "start" | "middle" | "end";
  readonly left: number;
  readonly right: number;
}

const _Y_GRID_TICKS: readonly number[] = [0, 50, 100];
const _MIN_LEVEL_LABEL_GAP_PX = 16;
const _MIN_AXIS_LABEL_GAP_PX = 8;
const _Y_LABEL_OFFSET_PX = 8;
const _TEXT_BASELINE_OFFSET_PX = 4.2;
const _KNOT_RADIUS_PX = 3.4;
const _LIVE_MARKER_RADIUS_PX = 4.8;
const _LIVE_GLOW_RADIUS_PX = 9.5;
const _LIVE_CARET_HALF_W_PX = 3.5;
const _HALO_STROKE = "var(--mv-surface-card, var(--ha-card-background, #fff))";

let _fallbackGradSeq = 0;

function _resolveGradId(rawId: string, kind: CurveKind): string {
  const cleaned = rawId
    .trim()
    .replace(/[^A-Za-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!cleaned) {
    return `us-curve-${kind}-${++_fallbackGradSeq}`;
  }
  return /^[A-Za-z_]/.test(cleaned) ? cleaned : `us-${cleaned}`;
}

function _clampedFinite(value: number | null, min: number, max: number): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return Math.max(min, Math.min(max, value));
}

function _formatAxisValue(
  kind: CurveKind,
  value: number | null,
  lang: string,
  includeCo2Unit: boolean,
): string {
  if (kind === "co2") {
    const formatted = formatInteger(value, lang);
    if (formatted === "—") return "—";
    return includeCo2Unit ? `${formatted}\u00a0ppm` : formatted;
  }
  return formatPercent(value, 0, lang);
}

/** Conservative width estimate in SVG viewBox units for 12.5px/13px tabular axis labels. */
function _estimateLabelWidth(text: string, bold = false): number {
  const weightScale = bold ? 1.08 : 1;
  let width = 0;
  for (const ch of text) {
    if (ch === " " || ch === "\u00a0" || ch === "\u202f") width += 3.5;
    else if (ch === "," || ch === ".") width += 3.8;
    else if (ch === "%" || ch === "m" || ch === "—") width += 10.6;
    else width += 7.5;
  }
  return width * weightScale;
}

function _placeTriggerLabel(
  xStart: number,
  text: string,
  plotLeft: number,
  plotRight: number,
): TriggerLabelLayout {
  const width = _estimateLabelWidth(text, true);
  const half = width / 2;
  if (width >= plotRight - plotLeft) {
    const mid = (plotLeft + plotRight) / 2;
    return { x: mid, anchor: "middle", left: mid - half, right: mid + half };
  }
  if (xStart - half < plotLeft) {
    return { x: plotLeft, anchor: "start", left: plotLeft, right: plotLeft + width };
  }
  if (xStart + half > plotRight) {
    return { x: plotRight, anchor: "end", left: plotRight - width, right: plotRight };
  }
  return { x: xStart, anchor: "middle", left: xStart - half, right: xStart + half };
}

/** Render the compact piecewise SVG control-curve plot with optional live sensor marker. */
export function renderControlCurveSvg(opts: ControlCurveSvgOptions): TemplateResult {
  const { kind, geom, startVal, accent, gradId, liveStroke, ariaLabel, lang } = opts;
  const plotLeft = geom.padLeft;
  const plotRight = geom.width - geom.padRight;
  const plotTop = geom.padTop;
  const plotBottom = geom.height - geom.padBottom;
  const plotHeight = plotBottom - plotTop;
  const xAxisY = (geom.height - 4).toFixed(1);

  const safeGradId = _resolveGradId(gradId, kind);
  const accessibleLabel = ariaLabel.trim();

  // WCAG 2.1 AA graphical contrast (>= 3.0:1) on both Light and Dark subtle surfaces.
  const curveColor = `color-mix(in srgb, ${accent} 78%, var(--primary-text-color, #212121))`;
  const liveColor = `color-mix(in srgb, ${liveStroke} 64%, var(--primary-text-color, #212121))`;

  const xStart = Math.max(plotLeft, Math.min(plotRight, geom.xStart));
  const xRampEnd = Math.max(plotLeft, Math.min(plotRight, geom.xRampEnd));
  const yMax = Math.max(plotTop, Math.min(plotBottom, geom.yMax));
  const yMin = Math.max(plotTop, Math.min(plotBottom, geom.yMin));
  const showRampEndKnot = Math.hypot(xRampEnd - xStart, yMax - yMin) >= 10;

  const startText = _formatAxisValue(kind, startVal, lang, true);
  const minAxisText = _formatAxisValue(kind, geom.xDomainMin, lang, false);
  const fullMaxAxisText = _formatAxisValue(kind, geom.xDomainMax, lang, true);
  const compactMaxAxisText = _formatAxisValue(kind, geom.xDomainMax, lang, false);

  const trigger = _placeTriggerLabel(xStart, startText, plotLeft, plotRight);
  const minAxisRight = plotLeft + _estimateLabelWidth(minAxisText);
  const showMinAxis = minAxisRight + _MIN_AXIS_LABEL_GAP_PX <= trigger.left;
  const fullMaxAxisLeft = plotRight - _estimateLabelWidth(fullMaxAxisText);
  const fitsFullMaxAxis = trigger.right + _MIN_AXIS_LABEL_GAP_PX <= fullMaxAxisLeft;
  const compactMaxAxisLeft = plotRight - _estimateLabelWidth(compactMaxAxisText);
  const useCompactMaxAxis =
    kind === "co2" &&
    !showMinAxis &&
    !fitsFullMaxAxis &&
    trigger.right + _MIN_AXIS_LABEL_GAP_PX <= compactMaxAxisLeft;
  const maxAxisText = useCompactMaxAxis ? compactMaxAxisText : fullMaxAxisText;
  const showMaxAxis = fitsFullMaxAxis || useCompactMaxAxis;
  const showBothLevels = Math.abs(yMin - yMax) >= _MIN_LEVEL_LABEL_GAP_PX;

  const liveX = _clampedFinite(geom.liveX, plotLeft, plotRight);
  const liveY = _clampedFinite(geom.liveY, plotTop, plotBottom);

  return html`
    <svg
      class="us-curve-svg"
      viewBox="0 0 ${geom.width} ${geom.height}"
      direction="ltr"
      role=${accessibleLabel ? "img" : nothing}
      aria-label=${accessibleLabel || nothing}
      aria-hidden=${accessibleLabel ? nothing : "true"}
    >
      <defs>
        <linearGradient id=${safeGradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color=${accent} stop-opacity="0.28" />
          <stop offset="100%" stop-color=${accent} stop-opacity="0.02" />
        </linearGradient>
      </defs>

      <g aria-hidden="true">
        ${_Y_GRID_TICKS.map((pct) => {
          const y = plotTop + (1 - pct / 100) * plotHeight;
          const isBase = pct === 0;
          return svg`
            <line
              x1=${plotLeft}
              x2=${plotRight}
              y1=${y.toFixed(1)}
              y2=${y.toFixed(1)}
              stroke="var(--mv-divider, var(--divider-color, rgba(127, 127, 127, 0.24)))"
              stroke-width="1"
              stroke-dasharray=${isBase ? nothing : "3 4"}
              opacity=${isBase ? "0.8" : "0.6"}
            />
            <text
              class="us-svg-label"
              x=${(plotLeft - _Y_LABEL_OFFSET_PX).toFixed(1)}
              y=${(y + _TEXT_BASELINE_OFFSET_PX).toFixed(1)}
              text-anchor="end"
            >
              ${formatPercent(pct, 0, lang)}
            </text>
          `;
        })}

        <path d=${geom.areaPath} fill=${`url(#${safeGradId})`} />

        <line
          x1=${plotLeft}
          x2=${plotRight}
          y1=${yMax.toFixed(1)}
          y2=${yMax.toFixed(1)}
          stroke=${curveColor}
          stroke-width="1"
          stroke-dasharray="2 3"
          opacity="0.5"
        />
        <text
          class="us-svg-level"
          x=${(plotRight + _Y_LABEL_OFFSET_PX).toFixed(1)}
          y=${(yMax + _TEXT_BASELINE_OFFSET_PX).toFixed(1)}
          text-anchor="start"
        >
          ${formatPercent(Math.round(geom.hiPct), 0, lang)}
        </text>
        ${
          showBothLevels
            ? svg`
                <line
                  x1=${plotLeft}
                  x2=${plotRight}
                  y1=${yMin.toFixed(1)}
                  y2=${yMin.toFixed(1)}
                  stroke=${curveColor}
                  stroke-width="1"
                  stroke-dasharray="2 3"
                  opacity="0.4"
                />
                <text
                  class="us-svg-level"
                  x=${(plotRight + _Y_LABEL_OFFSET_PX).toFixed(1)}
                  y=${(yMin + _TEXT_BASELINE_OFFSET_PX).toFixed(1)}
                  text-anchor="start"
                >
                  ${formatPercent(Math.round(geom.loPct), 0, lang)}
                </text>
              `
            : nothing
        }

        <line
          x1=${xStart.toFixed(1)}
          x2=${xStart.toFixed(1)}
          y1=${plotTop}
          y2=${plotBottom}
          stroke=${curveColor}
          stroke-width="1.2"
          stroke-dasharray="3 3"
          opacity="0.75"
        />

        <path
          d=${geom.linePath}
          fill="none"
          stroke=${curveColor}
          stroke-width="2.5"
          stroke-linejoin="round"
          stroke-linecap="round"
        />

        <circle
          cx=${xStart.toFixed(1)}
          cy=${yMin.toFixed(1)}
          r=${_KNOT_RADIUS_PX}
          fill=${curveColor}
          stroke=${_HALO_STROKE}
          stroke-width="1.6"
        />
        ${
          showRampEndKnot
            ? svg`
                <circle
                  cx=${xRampEnd.toFixed(1)}
                  cy=${yMax.toFixed(1)}
                  r=${_KNOT_RADIUS_PX}
                  fill=${curveColor}
                  stroke=${_HALO_STROKE}
                  stroke-width="1.6"
                />
              `
            : nothing
        }

        ${
          showMinAxis
            ? svg`
                <text
                  class="us-svg-label"
                  x=${plotLeft}
                  y=${xAxisY}
                  text-anchor="start"
                >
                  ${minAxisText}
                </text>
              `
            : nothing
        }

        <text
          class="us-svg-trigger"
          x=${trigger.x.toFixed(1)}
          y=${xAxisY}
          text-anchor=${trigger.anchor}
        >
          ${startText}
        </text>

        ${
          showMaxAxis
            ? svg`
                <text
                  class="us-svg-label"
                  x=${plotRight}
                  y=${xAxisY}
                  text-anchor="end"
                >
                  ${maxAxisText}
                </text>
              `
            : nothing
        }

        ${
          liveX !== null && liveY !== null
            ? svg`
                <line
                  x1=${liveX.toFixed(1)}
                  x2=${liveX.toFixed(1)}
                  y1=${plotTop}
                  y2=${plotBottom}
                  stroke=${liveColor}
                  stroke-width="1.5"
                  opacity="0.85"
                />
                <polygon
                  points=${`${(liveX - _LIVE_CARET_HALF_W_PX).toFixed(1)},${(plotTop - 4).toFixed(1)} ${(liveX + _LIVE_CARET_HALF_W_PX).toFixed(1)},${(plotTop - 4).toFixed(1)} ${liveX.toFixed(1)},${(plotTop + 1).toFixed(1)}`}
                  fill=${liveColor}
                  stroke=${_HALO_STROKE}
                  stroke-width="0.9"
                  stroke-linejoin="round"
                />
                <circle
                  cx=${liveX.toFixed(1)}
                  cy=${liveY.toFixed(1)}
                  r=${_LIVE_GLOW_RADIUS_PX}
                  fill=${liveColor}
                  opacity="0.2"
                />
                <circle
                  data-live-marker
                  cx=${liveX.toFixed(1)}
                  cy=${liveY.toFixed(1)}
                  r=${_LIVE_MARKER_RADIUS_PX}
                  fill=${liveColor}
                  stroke=${_HALO_STROKE}
                  stroke-width="2"
                />
              `
            : nothing
        }
      </g>
    </svg>
  `;
}
