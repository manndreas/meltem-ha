/**
 * Scoped stylesheet for the architectural house airflow graphic shared by
 * `meltem-house-control-card` and `meltem-cross-ventilation-card`.
 *
 * Uses pure Material 3 design-system tokens so Light and Dark themes render
 * crisply without hardcoded surface or stream hex colors. Dash motion is driven
 * smoothly via WAAPI (`FlowAnimationController`) rather than CSS duration jumps.
 */

import { css } from "lit";

export const MV_HOUSE_FLOW_STYLES = css`
  :host {
    --mv-hf-interior: color-mix(
      in srgb,
      var(--primary-text-color, #212121) 4%,
      var(--mv-surface-card)
    );
    --mv-hf-stroke: color-mix(
      in srgb,
      var(--primary-text-color, #212121) 34%,
      var(--mv-surface-card)
    );
    --mv-hf-roof-back: color-mix(
      in srgb,
      var(--primary-text-color, #212121) 24%,
      var(--mv-surface-card)
    );
    --mv-hf-roof-front: color-mix(
      in srgb,
      var(--primary-text-color, #212121) 46%,
      var(--mv-surface-card)
    );
    --mv-hf-ground: color-mix(
      in srgb,
      var(--primary-text-color, #212121) 20%,
      var(--mv-surface-card)
    );
    --mv-hf-duct-supply: color-mix(
      in srgb,
      var(--mv-supply-color) 16%,
      var(--mv-surface-card)
    );
    --mv-hf-duct-extract: color-mix(
      in srgb,
      var(--mv-extract-color) 16%,
      var(--mv-surface-card)
    );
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
    stroke-width: 1.3;
    stroke-linecap: round;
  }

  .mv-hf-body-fill {
    fill: var(--mv-hf-interior);
  }

  .mv-hf-wash {
    pointer-events: none;
  }

  .mv-hf-walls {
    fill: none;
    stroke: var(--mv-hf-stroke);
    stroke-width: 1.6;
    stroke-linejoin: round;
  }

  .mv-hf-roof-back {
    fill: none;
    stroke: var(--mv-hf-roof-back);
    stroke-width: 4.2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .mv-hf-roof-front {
    fill: none;
    stroke: var(--mv-hf-roof-front);
    stroke-width: 2.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .mv-hf-svg.is-unbalanced .mv-hf-walls {
    stroke: color-mix(in srgb, var(--warning-color, #ffa600) 48%, var(--mv-hf-stroke));
  }

  .mv-hf-svg.is-unbalanced .mv-hf-roof-back {
    stroke: color-mix(in srgb, var(--warning-color, #ffa600) 28%, var(--mv-hf-roof-back));
  }

  .mv-hf-svg.is-unbalanced .mv-hf-roof-front {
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

  /* Recessed wall ducts with exterior louvers. */
  .mv-hf-port {
    stroke-width: 1.4;
  }

  .mv-hf-port.is-supply {
    fill: var(--mv-hf-duct-supply);
    stroke: var(--mv-supply-accent);
  }

  .mv-hf-port.is-extract {
    fill: var(--mv-hf-duct-extract);
    stroke: var(--mv-extract-accent);
  }

  .mv-hf-port.is-idle {
    fill: var(--mv-hf-interior);
    stroke: var(--mv-hf-stroke);
    opacity: 0.55;
  }

  .mv-hf-louver {
    stroke-width: 1.6;
    stroke-linecap: round;
    opacity: 0.9;
  }

  .mv-hf-louver.is-supply {
    stroke: var(--mv-supply-accent);
  }

  .mv-hf-louver.is-extract {
    stroke: var(--mv-extract-accent);
  }

  .mv-hf-louver.is-idle {
    stroke: var(--mv-hf-stroke);
    opacity: 0.35;
  }

  .mv-hf-guide {
    fill: none;
    stroke-linecap: round;
    opacity: 0.18;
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
    stroke-dasharray: 7 5;
  }

  .mv-hf-flow-line.is-supply {
    stroke: var(--mv-supply-accent);
  }

  .mv-hf-flow-line.is-extract {
    stroke: var(--mv-extract-accent);
  }

  .mv-hf-flow-line.mv-hf-inner-stream {
    stroke-width: 1.3;
    opacity: 0.62;
  }

  .mv-hf-flow-line.is-interior {
    stroke-width: 2.1;
  }

  .mv-hf-svg.is-cross-vent-variant .mv-hf-flow-line.is-interior {
    stroke-width: 2.3;
  }

  .mv-hf-idle {
    fill: none;
    stroke: var(--mv-hf-stroke);
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-dasharray: 4 5;
    opacity: 0.45;
  }

  .mv-hf-idle.is-interior {
    stroke-width: 1.7;
  }

  .mv-hf-arrow {
    fill: none;
    stroke-width: 1.5;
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
    opacity: 0.45;
  }

  .mv-hf-interior-halo {
    fill: none;
    stroke-width: 5.5;
    stroke-linecap: round;
    opacity: 0.14;
  }

  .mv-hf-chevron {
    fill: none;
    stroke: var(--mv-recovery-accent);
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .mv-hf-chevron.is-unbalanced {
    stroke: var(--mv-warn-accent);
  }

  .mv-hf-chevron.is-idle {
    stroke: var(--mv-hf-stroke);
    opacity: 0.45;
  }

  /* Crisp upright HTML overlay centered in the widened house cavity, clearing inner streams and cross-vent arc. */
  .mv-hf-overlay {
    position: absolute;
    top: 41%;
    bottom: 9%;
    inset-inline: 27%;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 3px;
    text-align: center;
    pointer-events: none;
  }

  .mv-hf-svg.is-cross-vent-variant + .mv-hf-overlay {
    top: 40%;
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
    font-size: var(--mv-font-m);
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
    box-sizing: border-box;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.15;
    color: var(--mv-subtle-muted);
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mv-hf-dir.is-balanced,
  .mv-hf-dir.is-imbalance,
  .mv-hf-dir.is-cross,
  .mv-hf-dir.is-off {
    padding: 2px 7px;
    border-radius: var(--mv-radius-pill);
  }

  .mv-hf-dir.is-balanced {
    background: var(--mv-tint-ok);
    color: var(--primary-text-color, #212121);
  }

  .mv-hf-dir.is-imbalance {
    background: var(--mv-tint-warn);
    color: var(--primary-text-color, #212121);
  }

  .mv-hf-dir.is-cross {
    background: var(--mv-tint-info);
    color: var(--primary-text-color, #212121);
  }

  .mv-hf-dir.is-off {
    background: var(--mv-surface-recessed);
    color: var(--mv-subtle-muted);
  }
`;
