/**
 * Pure SVG renderer for Meltem humidity and CO₂ sensor control curves.
 */

import { html, nothing, svg, type TemplateResult } from "lit";

import { formatPercent } from "../../shared/format.ts";
import type { CurveKind, CurveSvgGeometry } from "./unit-settings-logic.ts";

interface ControlCurveSvgOptions {
  kind: CurveKind;
  geom: CurveSvgGeometry;
  startVal: number | null;
  accent: string;
  gradId: string;
  liveStroke: string;
  ariaLabel: string;
  lang: string;
}

/** Render the compact piecewise SVG control-curve plot with optional live sensor marker. */
export function renderControlCurveSvg(opts: ControlCurveSvgOptions): TemplateResult {
  const { kind, geom, startVal, accent, gradId, liveStroke, ariaLabel, lang } = opts;
  const isCo2 = kind === "co2";
  const startText =
    startVal !== null ? (isCo2 ? `${startVal}\u00a0ppm` : formatPercent(startVal, 0, lang)) : "—";
  const minAxisText = isCo2 ? `${geom.xDomainMin}` : formatPercent(geom.xDomainMin, 0, lang);
  const maxAxisText = isCo2
    ? `${geom.xDomainMax}\u00a0ppm`
    : formatPercent(geom.xDomainMax, 0, lang);
  const plotRight = geom.width - geom.padRight;
  const showMinAxis = geom.xStart - geom.padLeft > (isCo2 ? 62 : 48);
  const showMaxAxis = plotRight - geom.xStart > (isCo2 ? 88 : 56);
  const showBothLevels = Math.abs(geom.yMin - geom.yMax) >= 13;

  return html`
    <svg
      class="us-curve-svg"
      viewBox="0 0 ${geom.width} ${geom.height}"
      role="img"
      aria-label=${ariaLabel}
    >
      <defs>
        <linearGradient id=${gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color=${accent} stop-opacity="0.24" />
          <stop offset="100%" stop-color=${accent} stop-opacity="0.02" />
        </linearGradient>
      </defs>

      ${[0, 50, 100].map((pct) => {
        const y = geom.padTop + (1 - pct / 100) * (geom.height - geom.padTop - geom.padBottom);
        return svg`
          <line
            x1=${geom.padLeft}
            x2=${plotRight}
            y1=${y.toFixed(1)}
            y2=${y.toFixed(1)}
            stroke="var(--divider-color, rgba(127, 127, 127, 0.24))"
            stroke-width="1"
          />
          <text class="us-svg-label" x=${geom.padLeft - 4} y=${(y + 3.5).toFixed(1)} text-anchor="end">
            ${formatPercent(pct, 0, lang)}
          </text>
        `;
      })}

      <path d=${geom.areaPath} fill="url(#${gradId})" />

      <line
        x1=${geom.padLeft}
        x2=${plotRight}
        y1=${geom.yMax.toFixed(1)}
        y2=${geom.yMax.toFixed(1)}
        stroke=${accent}
        stroke-width="1"
        stroke-dasharray="2 3"
        opacity="0.45"
      />
      <text
        class="us-svg-level"
        x=${plotRight + 4}
        y=${(geom.yMax + 3.5).toFixed(1)}
        text-anchor="start"
      >
        ${formatPercent(Math.round(geom.hiPct), 0, lang)}
      </text>
      ${
        showBothLevels
          ? svg`
              <line
                x1=${geom.padLeft}
                x2=${plotRight}
                y1=${geom.yMin.toFixed(1)}
                y2=${geom.yMin.toFixed(1)}
                stroke=${accent}
                stroke-width="1"
                stroke-dasharray="2 3"
                opacity="0.35"
              />
              <text
                class="us-svg-level"
                x=${plotRight + 4}
                y=${(geom.yMin + 3.5).toFixed(1)}
                text-anchor="start"
              >
                ${formatPercent(Math.round(geom.loPct), 0, lang)}
              </text>
            `
          : nothing
      }

      <line
        x1=${geom.xStart.toFixed(1)}
        x2=${geom.xStart.toFixed(1)}
        y1=${geom.padTop}
        y2=${geom.height - geom.padBottom}
        stroke=${accent}
        stroke-width="1.2"
        stroke-dasharray="3 3"
        opacity="0.7"
      />

      <path
        d=${geom.linePath}
        fill="none"
        stroke=${accent}
        stroke-width="2.5"
        stroke-linejoin="round"
        stroke-linecap="round"
      />

      ${
        showMinAxis
          ? svg`
              <text
                class="us-svg-label"
                x=${geom.padLeft}
                y=${geom.height - 5}
                text-anchor="start"
              >
                ${minAxisText}
              </text>
            `
          : nothing
      }

      <text
        class="us-svg-trigger"
        x=${geom.xStart.toFixed(1)}
        y=${geom.height - 5}
        text-anchor="middle"
      >
        ${startText}
      </text>

      ${
        showMaxAxis
          ? svg`
              <text
                class="us-svg-label"
                x=${plotRight}
                y=${geom.height - 5}
                text-anchor="end"
              >
                ${maxAxisText}
              </text>
            `
          : nothing
      }

      ${
        geom.liveX !== null && geom.liveY !== null
          ? svg`
              <line
                x1=${geom.liveX.toFixed(1)}
                x2=${geom.liveX.toFixed(1)}
                y1=${geom.padTop}
                y2=${geom.height - geom.padBottom}
                stroke=${liveStroke}
                stroke-width="1.6"
                opacity="0.92"
              />
              <polygon
                points="${(geom.liveX - 3.5).toFixed(1)},${geom.padTop - 4} ${(geom.liveX + 3.5).toFixed(1)},${geom.padTop - 4} ${geom.liveX.toFixed(1)},${geom.padTop + 1}"
                fill=${liveStroke}
              />
              <circle
                cx=${geom.liveX.toFixed(1)}
                cy=${geom.liveY.toFixed(1)}
                r="4.5"
                fill=${liveStroke}
                stroke="var(--ha-card-background, #fff)"
                stroke-width="1.8"
              />
            `
          : nothing
      }
    </svg>
  `;
}
