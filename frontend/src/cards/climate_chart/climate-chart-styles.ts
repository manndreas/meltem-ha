/**
 * Styles for `custom:meltem-climate-chart-card`.
 */

import { css } from "lit";

export const CLIMATE_CHART_STYLES = css`
  :host {
    /* Contrast-safe chart series strokes derived from MV_TOKENS (>= 3:1 in Light & Dark) */
    --mc-color-supply: var(--mv-supply-color, #0288d1);
    --mc-color-extract: color-mix(
      in srgb,
      var(--mv-extract-color, #f57c00) 80%,
      var(--primary-text-color, #1f2933)
    );
    --mc-color-outdoor: color-mix(
      in srgb,
      var(--mv-outdoor-color, #26a69a) 82%,
      var(--primary-text-color, #1f2933)
    );
    --mc-color-exhaust: color-mix(
      in srgb,
      var(--mv-exhaust-color, #78909c) 82%,
      var(--primary-text-color, #1f2933)
    );
    --mc-color-recovery: color-mix(
      in srgb,
      var(--mv-recovery-color, #10b981) 76%,
      var(--primary-text-color, #1f2933)
    );
    --mc-color-co2: var(--mv-co2-color, #8b5cf6);
    --mc-color-threshold: color-mix(
      in srgb,
      var(--warning-color, #f59e0b) 74%,
      var(--primary-text-color, #1f2933)
    );
  }

  ha-card {
    overflow-anchor: none;
  }

  .mc-tabpanel {
    display: flex;
    flex-direction: column;
    gap: var(--mv-stack-gap, 12px);
  }

  .mc-header-right {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    max-width: 100%;
  }

  .mc-unit-select {
    min-height: 32px;
    height: 32px;
    padding-inline: 10px 30px;
    font-size: var(--mv-font-xs);
    max-width: 190px;
  }

  /* ── Metric Tabs ────────────────────────────────────────────────────────── */
  .mc-tabs {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(76px, 1fr));
    gap: 5px;
  }

  .mc-tab {
    appearance: none;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 3px;
    min-width: 0;
    margin: 0;
    padding: 6px 8px;
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
    color: var(--primary-text-color);
    font-family: inherit;
    line-height: 1.25;
    cursor: pointer;
    text-align: start;
    transition: border-color 0.15s ease, background-color 0.15s ease;
  }

  .mc-tab:hover {
    background: var(--mv-hover-bg);
  }

  .mc-tab.is-active {
    border-color: color-mix(in srgb, var(--mc-accent, var(--primary-color, #03a9f4)) 72%, transparent);
    background: color-mix(in srgb, var(--mc-accent, var(--primary-color, #03a9f4)) 11%, transparent);
  }

  .mc-tab-label {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    max-width: 100%;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--secondary-text-color);
    line-height: 1.25;
  }

  .mc-tab.is-active .mc-tab-label {
    color: var(--primary-text-color);
  }

  .mc-tab-label ha-icon {
    --mdc-icon-size: 14px;
    flex-shrink: 0;
  }

  .mc-tab.is-active .mc-tab-label ha-icon {
    color: var(--mc-accent, var(--primary-color, #03a9f4));
  }

  .mc-tab-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mc-tab-val {
    font-size: var(--mv-font-s);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color);
    line-height: 1.25;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mc-tab-val.is-muted {
    color: var(--secondary-text-color);
    font-weight: 600;
  }

  /* ── Toolbar (Observed Span + Range Switcher + More-Info) ───────────────── */
  .mc-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
  }

  .mc-meta-summary {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1 1 160px;
  }

  .mc-single-live {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: var(--mv-font-m);
    font-weight: 700;
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
    line-height: 1.25;
    --mdc-icon-size: 16px;
  }

  .mc-single-live ha-icon {
    color: var(--mc-accent, var(--primary-color, #03a9f4));
    flex-shrink: 0;
  }

  .mc-span-text {
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
    line-height: 1.3;
  }

  .mc-threshold-text {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
    line-height: 1.3;
  }

  .mc-controls {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-inline-start: auto;
    flex-shrink: 0;
  }

  .mc-ranges .mv-seg-btn {
    min-height: 30px;
    padding-inline: 9px;
  }

  /* ── SVG Plot Stage (Zero-CLS) ──────────────────────────────────────────── */
  .mc-plot-area {
    position: relative;
    min-height: 196px;
  }

  .mc-chart-stage.is-stale .mc-chart-shell {
    opacity: 0.48;
    pointer-events: none;
  }

  .mc-chart-shell {
    display: grid;
    grid-template-columns: max-content 1fr;
    grid-template-rows: auto 168px 24px;
    column-gap: 8px;
    row-gap: 3px;
    align-items: stretch;
    transition: opacity 0.12s ease;
  }

  .mc-y-unit {
    grid-column: 1;
    grid-row: 1;
    text-align: end;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--secondary-text-color);
    line-height: 1.1;
    user-select: none;
  }

  .mc-y-axis {
    grid-column: 1;
    grid-row: 2;
    position: relative;
    height: 168px;
    min-width: 28px;
    user-select: none;
  }

  .mc-y-sizer {
    display: block;
    height: 0;
    overflow: hidden;
    visibility: hidden;
    font-size: var(--mv-font-xs);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .mc-y-tick {
    position: absolute;
    inset-inline-end: 0;
    transform: translateY(-50%);
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
    line-height: 1;
    white-space: nowrap;
  }

  .mc-y-tick.is-top {
    transform: translateY(-10%);
  }

  .mc-y-tick.is-bottom {
    transform: translateY(-90%);
  }

  .mc-plot-wrap {
    grid-column: 2;
    grid-row: 2;
    position: relative;
    height: 168px;
    border-radius: var(--mv-radius-s);
    overflow: visible;
    touch-action: pan-y;
    cursor: crosshair;
  }

  .mc-plot-svg {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: var(--mv-radius-s);
    background: color-mix(in srgb, var(--mv-surface-subtle) 72%, transparent);
    border: 1px solid var(--mv-divider);
    box-sizing: border-box;
  }

  .mc-x-wrap {
    grid-column: 2;
    grid-row: 3;
    width: 100%;
    user-select: none;
  }

  .mc-x-ticks {
    position: relative;
    width: 100%;
    height: 4px;
  }

  .mc-x-tick {
    position: absolute;
    top: 0;
    width: 1px;
    height: 4px;
    background: var(--mv-border-strong);
  }

  .mc-x-tick.is-end {
    transform: translateX(-1px);
  }

  .mc-x-axis {
    position: relative;
    width: 100%;
    height: 16px;
    margin-top: 3px;
    font-size: var(--mv-font-xs);
    line-height: 1.25;
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .mc-x-lbl {
    position: absolute;
    top: 0;
    white-space: nowrap;
  }

  .mc-x-lbl.is-start {
    left: 0;
  }

  .mc-x-lbl.is-mid {
    transform: translateX(-50%);
  }

  .mc-x-lbl.is-end {
    right: 0;
  }

  .mc-dot-marker {
    position: absolute;
    box-sizing: border-box;
    width: 11px;
    height: 11px;
    border-radius: 50%;
    border: 2px solid var(--mv-surface-card);
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.25);
    transform: translate(-50%, -50%);
    pointer-events: none;
    z-index: 3;
  }

  .mc-tooltip {
    position: absolute;
    top: 6px;
    z-index: 6;
    display: flex;
    flex-direction: column;
    gap: 3px;
    box-sizing: border-box;
    pointer-events: none;
    min-width: min(146px, calc(100% - 16px));
    max-width: min(204px, calc(100% - 16px));
    padding: 8px 10px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-card);
    border: 1px solid var(--mv-border-strong);
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.22);
    font-size: var(--mv-font-xs);
    line-height: 1.35;
    color: var(--primary-text-color);
  }

  .mc-sr-live {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border: 0;
  }

  .mc-tt-time {
    color: var(--secondary-text-color);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    padding-bottom: 3px;
    border-bottom: 1px solid var(--mv-divider);
  }

  .mc-tt-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-variant-numeric: tabular-nums;
  }

  .mc-tt-series {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    color: var(--secondary-text-color);
  }

  .mc-tt-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .mc-tt-val {
    font-weight: 700;
    color: var(--primary-text-color);
    white-space: nowrap;
  }

  .mc-tt-meta {
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
  }

  /* ── Legend ─────────────────────────────────────────────────────────────── */
  .mc-legend {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 14px;
    padding-top: 10px;
    margin-bottom: -2px;
    border-top: 1px solid var(--mv-divider);
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    line-height: 1.35;
  }

  .mc-leg-item {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-weight: 500;
  }

  .mc-swatch-line {
    width: 17px;
    height: 2.5px;
    background: currentColor;
    border-radius: 1px;
    flex-shrink: 0;
  }

  .mc-swatch-line.is-dashed {
    background: repeating-linear-gradient(90deg, currentColor 0 6px, transparent 6px 11px);
    border-radius: 0;
  }

  .mc-swatch-area {
    width: 12px;
    height: 10px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--mv-recovery-color, #10b981) 22%, transparent);
    border: 1px solid color-mix(in srgb, var(--mc-color-recovery) 68%, transparent);
    flex-shrink: 0;
  }

  .mc-swatch-minmax {
    width: 12px;
    height: 10px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--mc-minmax-color, var(--mc-accent, var(--mv-supply-color, #0288d1))) 22%, transparent);
    border: 1px solid color-mix(in srgb, var(--mc-minmax-color, var(--mc-accent, var(--mv-supply-color, #0288d1))) 58%, transparent);
    flex-shrink: 0;
  }

  .mc-empty-plot {
    min-height: 196px;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    border-radius: var(--mv-radius-s);
    border: 1px dashed var(--mv-divider);
    background: color-mix(in srgb, var(--mv-surface-subtle) 55%, transparent);
    color: var(--secondary-text-color);
    font-size: var(--mv-font-s);
    text-align: center;
    box-sizing: border-box;
    gap: 8px;
  }

  .mc-skel-tabs {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
  }

  .mc-skel-tab {
    height: 48px;
  }

  .mc-skel-stage {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: 232px;
  }

  .mc-skel-plot {
    height: 196px;
  }

  .mc-skel-legend {
    height: 24px;
    width: 65%;
  }

  @container (max-width: 460px) {
    .mc-tabs {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .mc-controls {
      width: 100%;
      justify-content: flex-end;
      margin-inline-start: 0;
    }
    .mc-unit-select {
      max-width: 100%;
    }
  }

  @container (max-width: 340px) {
    .mc-x-lbl.is-quarter {
      display: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mc-tab,
    .mc-chart-shell {
      transition: none;
    }
  }
`;
