/**
 * Scoped stylesheet for the architectural house airflow graphic shared by
 * `meltem-house-control-card` and `meltem-cross-ventilation-card`.
 *
 * Kept outside `styles/tokens.ts` so unrelated card chunks stay untouched.
 */

import { css } from "lit";

export const MV_HOUSE_FLOW_STYLES = css`
  :host {
    --mv-hf-stroke: color-mix(in srgb, var(--primary-text-color, #212121) 30%, transparent);
    --mv-hf-roof-stroke: color-mix(in srgb, var(--primary-text-color, #212121) 40%, transparent);
    --mv-hf-ground: color-mix(in srgb, var(--primary-text-color, #212121) 17%, transparent);
    --mv-hf-fill: color-mix(in srgb, var(--mv-surface-card) 92%, transparent);
  }

  @keyframes mv-house-flow {
    from {
      stroke-dashoffset: 21;
    }
    to {
      stroke-dashoffset: 0;
    }
  }

  .mv-hf-stage {
    position: relative;
    display: block;
    width: 100%;
    min-width: 0;
  }

  .mv-hf-svg {
    display: block;
    width: 100%;
    height: auto;
    overflow: visible;
  }

  :host(:dir(rtl)) .mv-hf-svg {
    transform: scaleX(-1);
  }

  .mv-hf-ground {
    stroke: var(--mv-hf-ground);
    stroke-width: 1.2;
    stroke-linecap: round;
  }

  .mv-hf-body-fill {
    fill: var(--mv-hf-fill);
  }

  .mv-hf-wash {
    pointer-events: none;
  }

  .mv-hf-walls {
    fill: none;
    stroke: var(--mv-hf-stroke);
    stroke-width: 1.5;
    stroke-linejoin: round;
  }

  .mv-hf-roof {
    fill: none;
    stroke: var(--mv-hf-roof-stroke);
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .mv-hf-svg.is-cross-vent-variant .mv-hf-roof {
    stroke-width: 1.8;
  }

  .mv-hf-svg.is-unbalanced .mv-hf-walls {
    stroke: color-mix(in srgb, var(--warning-color, #ffa600) 48%, var(--mv-hf-stroke));
  }

  .mv-hf-svg.is-unbalanced .mv-hf-roof {
    stroke: var(--mv-warn-accent);
  }

  /* Resolve gradient stop colors via CSS so WebKit/WKWebView evaluates custom properties reliably. */
  .mv-hf-stop-supply {
    stop-color: var(--mv-supply-accent);
  }

  .mv-hf-stop-mid {
    stop-color: var(--mv-recovery-accent);
  }

  .mv-hf-svg.is-unbalanced .mv-hf-stop-mid {
    stop-color: var(--mv-warn-accent);
  }

  .mv-hf-stop-extract {
    stop-color: var(--mv-extract-accent);
  }

  .mv-hf-wash-supply {
    stop-color: var(--mv-supply-color);
    stop-opacity: 0.09;
  }

  .mv-hf-wash-mid {
    stop-color: var(--mv-recovery-color);
    stop-opacity: 0.03;
  }

  .mv-hf-svg.is-unbalanced .mv-hf-wash-mid {
    stop-color: var(--warning-color, #ffa600);
    stop-opacity: 0.08;
  }

  .mv-hf-wash-extract {
    stop-color: var(--mv-extract-color);
    stop-opacity: 0.09;
  }

  .mv-hf-port {
    stroke-width: 3;
    stroke-linecap: round;
  }

  .mv-hf-svg.is-cross-vent-variant .mv-hf-port {
    stroke-width: 3.2;
  }

  .mv-hf-port.is-supply {
    stroke: var(--mv-supply-accent);
  }

  .mv-hf-port.is-extract {
    stroke: var(--mv-extract-accent);
  }

  .mv-hf-port.is-idle {
    stroke: var(--mv-hf-stroke);
  }

  .mv-hf-guide {
    fill: none;
    stroke-linecap: round;
    opacity: 0.2;
  }

  .mv-hf-guide.is-supply {
    stroke: var(--mv-supply-accent);
  }

  .mv-hf-guide.is-extract {
    stroke: var(--mv-extract-accent);
  }

  .mv-hf-flow-line {
    fill: none;
    stroke-linecap: round;
    stroke-dasharray: 6 4.5;
    animation: mv-house-flow var(--mv-hf-dur, 1.8s) linear infinite;
  }

  .mv-hf-flow-line.is-supply {
    stroke: var(--mv-supply-accent);
  }

  .mv-hf-flow-line.is-extract {
    stroke: var(--mv-extract-accent);
  }

  .mv-hf-flow-line.is-interior {
    stroke-width: 2.3;
  }

  .mv-hf-svg.is-cross-vent-variant .mv-hf-flow-line.is-interior {
    stroke-width: 2.4;
  }

  .mv-hf-svg.is-paused .mv-hf-flow-line {
    animation-play-state: paused;
  }

  .mv-hf-idle {
    fill: none;
    stroke: var(--mv-hf-stroke);
    stroke-width: 2;
    stroke-linecap: round;
    stroke-dasharray: 4 5;
  }

  .mv-hf-idle.is-interior {
    stroke-width: 1.8;
  }

  .mv-hf-arrow {
    fill: none;
    stroke-width: 2.2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .mv-hf-arrow.is-supply {
    stroke: var(--mv-supply-accent);
  }

  .mv-hf-arrow.is-extract {
    stroke: var(--mv-extract-accent);
  }

  .mv-hf-arrow.is-idle {
    stroke: var(--mv-hf-stroke);
  }

  .mv-hf-interior-halo {
    fill: none;
    stroke-width: 6;
    stroke-linecap: round;
    opacity: 0.14;
  }

  .mv-hf-chevron {
    fill: none;
    stroke: var(--mv-recovery-accent);
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .mv-hf-chevron.is-unbalanced {
    stroke: var(--mv-warn-accent);
  }

  .mv-hf-chevron.is-idle {
    stroke: var(--mv-hf-stroke);
  }

  /* Crisp HTML overlay constrained strictly inside the house cavity walls. */
  .mv-hf-overlay {
    position: absolute;
    top: 0;
    bottom: 9%;
    inset-inline: 27%;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
    gap: 1px;
    text-align: center;
    pointer-events: none;
  }

  .mv-hf-svg.is-cross-vent-variant + .mv-hf-overlay {
    inset-inline: 26%;
  }

  .mv-hf-val-row {
    display: inline-flex;
    align-items: baseline;
    justify-content: center;
    gap: 2px;
    max-width: 100%;
    font-variant-numeric: tabular-nums;
    line-height: 1.1;
  }

  .mv-hf-val {
    font-size: var(--mv-font-s);
    font-weight: 700;
    letter-spacing: -0.015em;
    color: var(--primary-text-color, #212121);
    white-space: nowrap;
  }

  .mv-hf-val.is-muted {
    color: var(--mv-subtle-muted);
  }

  .mv-hf-unit {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    white-space: nowrap;
  }

  .mv-hf-dir {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.12;
    color: var(--mv-subtle-muted);
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-hf-flow-line {
      animation: none;
    }
  }
`;
