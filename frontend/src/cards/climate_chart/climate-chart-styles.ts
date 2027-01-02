/**
 * Styles for `custom:meltem-climate-chart-card`.
 */

import { css } from "lit";

export const CLIMATE_CHART_STYLES = css`
  :host {
    /* Contrast-safe chart series strokes derived from MV_TOKENS (>= 3.5:1 in Light & Dark) */
    --mc-color-supply: var(--mv-supply-accent);
    --mc-color-extract: var(--mv-extract-accent);
    --mc-color-outdoor: var(--mv-outdoor-accent);
    --mc-color-exhaust: var(--mv-exhaust-accent);
    --mc-color-recovery: var(--mv-recovery-accent);
    --mc-color-co2: var(--mv-co2-accent);
    --mc-color-voc: var(--mv-voc-accent);
    --mc-color-threshold: var(--mv-warn-accent);
    /* WCAG 2.1 SC 1.4.11 >= 3.0:1 boundary border for interactive controls & scrub overlays. */
    --mc-control-border: var(--mv-control-border);
    /* WCAG AA multi-room comparison palette (>= 3.5:1 in Light & Dark, distinct hues) */
    --mc-room-0: var(--mc-color-supply);
    --mc-room-1: var(--mc-color-extract);
    --mc-room-2: var(--mc-color-recovery);
    --mc-room-3: var(--mc-color-co2);
    --mc-room-4: var(--mc-color-voc);
    --mc-room-5: var(--mc-color-outdoor);
    --mc-room-6: var(--mv-error-accent);
    --mc-room-7: var(--mc-color-exhaust);
    --mc-plot-height: 168px;
    --mc-control-height: 36px;
    --mc-tab-max-width: 180px;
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
    min-width: 0;
    max-width: 100%;
  }

  .mc-unit-select {
    min-height: var(--mc-control-height);
    height: var(--mc-control-height);
    padding-inline: 10px 32px;
    font-size: var(--mv-font-s);
    max-width: min(210px, 100%);
  }

  .mc-unit-pills .mv-seg-btn {
    min-width: 64px;
    padding-inline: 10px;
    max-width: 132px;
  }

  .mc-unit-pill-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-box: normal;
  }

  .mc-unit-offline-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--error-color, #e53935);
    flex-shrink: 0;
  }

  /* ── Metric Tabs ────────────────────────────────────────────────────────── */
  .mc-tabs {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(92px, 1fr));
    gap: 6px;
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
    padding: 8px 10px;
    border-radius: var(--mv-radius-m);
    border: none;
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    line-height: 1.25;
    cursor: pointer;
    text-align: start;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard);
  }

  /* Declared before .is-active at equal specificity so hovering active tabs keeps their semantic accent. */
  .mc-tab:hover:where(:not(:disabled)) {
    background: var(--mv-surface-tonal-hover);
  }

  .mc-tab:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .mc-tab.is-active {
    background: color-mix(
      in srgb,
      var(--mc-accent, var(--mv-primary-accent, #0277bd)) 15%,
      var(--mv-surface-card)
    );
    box-shadow: inset 0 0 0 1.5px var(--mc-accent, var(--mv-primary-accent, #0277bd));
  }

  .mc-tab.is-active:hover:where(:not(:disabled)) {
    background: color-mix(
      in srgb,
      var(--mc-accent, var(--mv-primary-accent, #0277bd)) 20%,
      var(--mv-surface-card)
    );
  }

  .mc-tab-label {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    max-width: 100%;
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    line-height: 1.25;
  }

  .mc-tab.is-active .mc-tab-label {
    color: var(--primary-text-color, #212121);
  }

  .mc-tab-label ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    --mdc-icon-size: 14px;
    line-height: 1;
    flex-shrink: 0;
  }

  .mc-tab.is-active .mc-tab-label ha-icon {
    color: var(--mc-accent, var(--mv-primary-accent, #0277bd));
  }

  .mc-tab-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mc-tab-val {
    font-size: var(--mv-font-m);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
    line-height: 1.25;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mc-tab-val.is-muted {
    color: var(--mv-subtle-muted);
    font-weight: 600;
  }

  /* ── Toolbar (Summary + Range Switcher + More-Info) ─────────────────────── */
  .mc-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    min-height: 36px;
  }

  .mc-meta-summary {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 3px;
    min-width: 0;
    min-height: 24px;
    flex: 1 1 170px;
  }

  .mc-single-live {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    font-size: var(--mv-font-l);
    font-weight: 700;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
    line-height: 1.25;
    --mdc-icon-size: 16px;
  }

  .mc-single-live ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    line-height: 1;
    color: var(--mc-accent, var(--mv-primary-accent, #0277bd));
    flex-shrink: 0;
  }

  .mc-summary-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 6px;
    min-width: 0;
    min-height: 24px;
    overflow: visible;
  }

  .mc-room-count-wrap {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .mc-summary-row .mv-chip {
    flex-shrink: 0;
  }

  .mc-span-text {
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    line-height: 1.3;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }

  .mc-span-strong {
    font-weight: 600;
    color: var(--primary-text-color, #212121);
    flex-shrink: 0;
  }

  .mc-span-dot {
    flex-shrink: 0;
  }

  .mc-threshold-text {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
    line-height: 1.3;
  }

  .mc-controls {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    margin-inline-start: auto;
    min-width: 0;
    max-width: 100%;
    flex-shrink: 0;
  }

  .mc-ranges .mv-seg-btn,
  .mc-hum-mode .mv-seg-btn,
  .mc-temp-mode .mv-seg-btn,
  .mc-airflow-mode .mv-seg-btn,
  .mc-focus-mode .mv-seg-btn {
    min-width: 40px;
    padding-inline: 10px;
  }

  /* ── Docked Scrub Readout (Narrow / Mobile — zero-CLS overlay above plot) ─ */
  .mc-scrub-dock {
    box-sizing: border-box;
    position: absolute;
    inset-block-end: calc(100% + 4px);
    inset-inline: 0;
    z-index: 12;
    display: flex;
    flex-direction: column;
    gap: 4px;
    max-height: 156px;
    overflow-y: auto;
    padding: 8px 10px;
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-control-border);
    background: var(--mv-surface-card);
    box-shadow: var(--mv-shadow-popover);
    font-size: var(--mv-font-s);
    line-height: 1.35;
    color: var(--primary-text-color, #212121);
    pointer-events: none;
  }

  .mc-scrub-dock.is-pinned {
    pointer-events: auto;
  }

  .mc-scrub-dock-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .mc-scrub-dock-time {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    font-weight: 600;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
  }

  .mc-scrub-avg-tag {
    font-size: var(--mv-font-s);
    font-weight: 500;
    color: var(--mv-subtle-muted);
  }

  .mc-scrub-dismiss {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    margin: 0;
    padding: 0;
    border-radius: 50%;
    border: none;
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color, #212121);
    --mdc-icon-size: 15px;
    cursor: pointer;
    flex-shrink: 0;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mc-scrub-dismiss ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    line-height: 1;
  }

  .mc-scrub-dismiss:hover:not(:disabled) {
    background: var(--mv-surface-tonal-hover);
  }

  .mc-scrub-dismiss:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .mc-scrub-dock-items {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 3px 10px;
    font-variant-numeric: tabular-nums;
  }

  .mc-scrub-dock-item {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    max-width: 100%;
    white-space: nowrap;
  }

  .mc-scrub-dock-item > span:not(.mc-tt-dot):not(.mc-tt-val) {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .mc-scrub-more {
    font-size: var(--mv-font-s);
    font-weight: 500;
    color: var(--mv-subtle-muted);
    white-space: nowrap;
  }

  /* ── SVG Plot Stage (Zero-CLS) ──────────────────────────────────────────── */
  .mc-plot-area {
    position: relative;
    min-height: calc(var(--mc-plot-height) + 46px);
  }

  .mc-chart-stage.is-stale .mc-chart-shell {
    opacity: 0.48;
    pointer-events: none;
  }

  .mc-chart-shell {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    grid-template-rows: 16px var(--mc-plot-height) 24px;
    column-gap: 8px;
    row-gap: 3px;
    align-items: stretch;
    transition: opacity var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .mc-y-unit {
    grid-column: 1;
    grid-row: 1;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    text-align: end;
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    line-height: 1;
    user-select: none;
  }

  .mc-plot-header {
    grid-column: 2;
    grid-row: 1;
    position: relative;
    height: 16px;
    pointer-events: none;
    user-select: none;
  }

  .mc-y-axis {
    grid-column: 1;
    grid-row: 2;
    position: relative;
    height: var(--mc-plot-height);
    min-width: 40px;
    user-select: none;
  }

  .mc-y-sizer {
    display: block;
    height: 0;
    overflow: hidden;
    visibility: hidden;
    font-size: var(--mv-font-s);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .mc-y-tick {
    position: absolute;
    inset-inline-end: 0;
    transform: translateY(-50%);
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    line-height: 1;
    white-space: nowrap;
  }

  .mc-y-tick.is-top {
    transform: translateY(-25%);
  }

  .mc-y-tick.is-bottom {
    transform: translateY(-75%);
  }

  .mc-plot-wrap {
    grid-column: 2;
    grid-row: 2;
    position: relative;
    height: var(--mc-plot-height);
    border-radius: var(--mv-radius-s);
    overflow: visible;
    touch-action: pan-y;
    cursor: crosshair;
  }

  /* Borderless floating plot stage: horizontal gridlines sit directly on the card surface. */
  .mc-plot-svg {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: var(--mv-radius-s);
    background: transparent;
    box-sizing: border-box;
  }

  .mc-midnight-lbl {
    position: absolute;
    top: 0;
    transform: translateX(-50%);
    padding: 1px 6px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-tonal);
    font-size: var(--mv-font-s);
    font-weight: 500;
    line-height: 1.15;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    pointer-events: none;
    z-index: 2;
  }

  .mc-threshold-badge {
    position: absolute;
    inset-inline-end: 6px;
    transform: translateY(-50%);
    padding: 1px 5px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--mv-surface-card, #fff) 90%, transparent);
    border: 1px solid var(--mc-color-threshold);
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.15;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    pointer-events: none;
    z-index: 2;
  }

  .mc-threshold-badge.is-inactive {
    border-style: dashed;
    border-color: var(--mc-control-border);
    color: var(--mv-subtle-muted);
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
    margin-block-start: 3px;
    font-size: var(--mv-font-s);
    line-height: 1.25;
    color: var(--mv-subtle-muted);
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

  .mc-live-dot {
    position: absolute;
    box-sizing: border-box;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    border: 1.5px solid var(--mv-surface-card, #fff);
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--primary-text-color, #212121) 20%, transparent);
    transform: translate(-50%, -50%);
    pointer-events: none;
    z-index: 2;
  }

  .mc-dot-marker {
    position: absolute;
    box-sizing: border-box;
    width: 11px;
    height: 11px;
    border-radius: 50%;
    border: 2px solid var(--mv-surface-card, #fff);
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--primary-text-color, #212121) 25%, transparent);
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
    min-width: min(156px, calc(100% - 16px));
    max-width: min(236px, calc(100% - 16px));
    max-height: calc(var(--mc-plot-height) - 12px);
    overflow-y: auto;
    padding: 8px 10px;
    border-radius: var(--mv-radius-m);
    background: var(--mv-surface-card);
    border: 1px solid var(--mv-control-border);
    box-shadow: var(--mv-shadow-popover);
    font-size: var(--mv-font-s);
    line-height: 1.35;
    color: var(--primary-text-color, #212121);
    pointer-events: none;
  }

  .mc-tt-time {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    color: var(--mv-subtle-muted);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    padding-block-end: 3px;
    border-block-end: 1px solid var(--mv-divider);
  }

  .mc-tt-avg {
    font-weight: 500;
    color: var(--mv-subtle-muted);
    white-space: nowrap;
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
    color: var(--mv-subtle-muted);
  }

  .mc-tt-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mc-tt-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .mc-tt-val {
    font-weight: 700;
    color: var(--primary-text-color, #212121);
    white-space: nowrap;
    flex-shrink: 0;
  }

  .mc-tt-more {
    color: var(--mv-subtle-muted);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }

  .mc-tt-meta {
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    padding-block-start: 2px;
    border-block-start: 1px solid var(--mv-divider);
    overflow-wrap: anywhere;
  }

  /* ── Interactive Legend (Material 3 tonal chips, no cramped top divider) ── */
  .mc-legend {
    box-sizing: border-box;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 8px;
    min-height: 28px;
    margin-block-start: 12px;
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
    line-height: 1.3;
  }

  /* Passive legend notes (thresholds, shaded ΔT / min-max bands) stay calm and non-interactive. */
  .mc-leg-item {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 26px;
    padding: 2px 4px;
    max-width: 100%;
    font-weight: 500;
    color: var(--mv-subtle-muted);
    cursor: default;
  }

  button.mc-leg-btn {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
    min-height: 28px;
    margin: 0;
    padding: 4px 10px;
    border-radius: var(--mv-radius-pill);
    border: none;
    background: var(--mv-surface-tonal);
    box-shadow: inset 0 0 0 1px
      color-mix(in srgb, var(--mc-leg-color, var(--mv-primary-accent)) 38%, var(--mv-divider));
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-s);
    font-weight: 500;
    line-height: 1.25;
    cursor: pointer;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  button.mc-leg-btn > span:not(.mc-leg-val) {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  button.mc-leg-btn:hover:not(:disabled) {
    background: var(--mv-surface-tonal-hover);
    box-shadow: inset 0 0 0 1px
      color-mix(in srgb, var(--mc-leg-color, var(--mv-primary-accent)) 62%, var(--mv-border-strong));
    color: var(--primary-text-color, #212121);
  }

  button.mc-leg-btn:disabled {
    cursor: default;
  }

  /* Hidden series recede off the tonal chip while preserving >= 4.5:1 WCAG AA contrast on card surface. */
  button.mc-leg-btn.is-hidden {
    background: transparent;
    box-shadow: inset 0 0 0 1px var(--mv-divider);
    color: var(--mv-subtle-muted);
    text-decoration: line-through;
  }

  button.mc-leg-btn.is-hidden .mc-swatch-line {
    opacity: 0.4;
  }

  .mc-leg-val {
    font-weight: 600;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    flex-shrink: 0;
  }

  button.mc-leg-btn.is-hidden .mc-leg-val {
    color: var(--mv-subtle-muted);
  }

  button.mc-leg-btn.is-hidden:hover:not(:disabled) {
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color, #212121);
  }

  button.mc-leg-btn.is-hidden:hover:not(:disabled) .mc-leg-val {
    color: var(--primary-text-color, #212121);
  }

  .mc-swatch-line {
    display: block;
    width: 22px;
    height: 6px;
    flex-shrink: 0;
    overflow: visible;
  }

  .mc-swatch-area {
    box-sizing: border-box;
    width: 12px;
    height: 10px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--mv-recovery-color, #10b981) 22%, transparent);
    border: 1px solid var(--mc-color-recovery);
    flex-shrink: 0;
  }

  .mc-swatch-area.is-cooling {
    background: color-mix(in srgb, var(--mv-supply-color, #0288d1) 22%, transparent);
    border-color: var(--mc-color-supply);
  }

  .mc-swatch-minmax {
    box-sizing: border-box;
    width: 12px;
    height: 10px;
    border-radius: 3px;
    background: color-mix(
      in srgb,
      var(--mc-minmax-color, var(--mc-accent, var(--mc-color-supply))) 22%,
      transparent
    );
    border: 1px solid var(--mc-minmax-color, var(--mc-accent, var(--mc-color-supply)));
    flex-shrink: 0;
  }

  .mc-status-band {
    pointer-events: none;
    shape-rendering: crispEdges;
  }

  .mc-swatch-status {
    box-sizing: border-box;
    width: 14px;
    height: 5px;
    border-radius: 2px;
    flex-shrink: 0;
  }

  .mc-swatch-status.is-intensive {
    background: var(--mv-intensive-accent, #e64a19);
  }

  .mc-swatch-status.is-frost {
    background: var(--mv-supply-accent, #0288d1);
  }

  .mc-swatch-status.is-cross-vent {
    background: var(--mv-outdoor-accent, #26a69a);
  }

  .mc-din-badge {
    position: absolute;
    inset-inline-end: 6px;
    transform: translateY(-50%);
    padding: 1px 5px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--card-background-color, #fff) 92%, transparent);
    border: 1px solid var(--mv-warn-accent);
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.15;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    pointer-events: none;
    z-index: 2;
  }

  .mc-din-badge.is-fl {
    border-color: var(--mv-warn-accent);
  }

  .mc-din-badge.is-nl {
    border-color: var(--mv-recovery-accent);
  }

  .mc-empty-plot {
    min-height: calc(var(--mc-plot-height) + 46px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    border-radius: var(--mv-radius-m);
    background: var(--mv-surface-tonal);
    color: var(--mv-subtle-muted);
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal, 1.45);
    text-align: center;
    box-sizing: border-box;
    gap: 8px;
  }

  .mc-empty-plot ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    --mdc-icon-size: 18px;
    line-height: 1;
    flex-shrink: 0;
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
    min-height: calc(var(--mc-plot-height) + 93px);
  }

  .mc-skel-plot {
    height: calc(var(--mc-plot-height) + 46px);
  }

  .mc-skel-legend {
    height: 24px;
    width: 65%;
  }

  @container (min-width: 680px) {
    .mv-skeleton,
    .mc-chart-stage,
    .mc-empty-plot,
    .mc-skel-stage {
      --mc-plot-height: 216px;
    }
  }

  /* Cap tab widths on medium & desktop cards so 2–5 metric tabs stay compact and evenly proportioned. */
  @container (min-width: 521px) {
    .mc-tabs[data-count="2"] {
      grid-template-columns: repeat(2, minmax(0, var(--mc-tab-max-width)));
    }
    .mc-tabs[data-count="3"] {
      grid-template-columns: repeat(3, minmax(0, var(--mc-tab-max-width)));
    }
    .mc-tabs[data-count="4"] {
      grid-template-columns: repeat(4, minmax(0, var(--mc-tab-max-width)));
    }
    .mc-tabs[data-count="5"] {
      grid-template-columns: repeat(5, minmax(0, var(--mc-tab-max-width)));
    }
    .mc-tabs[data-count="6"] {
      grid-template-columns: repeat(6, minmax(0, var(--mc-tab-max-width)));
    }
    .mc-tabs[data-count="7"] {
      grid-template-columns: repeat(7, minmax(0, var(--mc-tab-max-width)));
    }
    .mc-skel-tabs {
      grid-template-columns: repeat(3, minmax(0, var(--mc-tab-max-width)));
    }
  }

  /* Balanced multi-row tab grids across every intermediate width (zero orphan holes for 4–7 tabs). */
  @container (max-width: 679px) {
    .mc-tabs[data-count="7"] {
      grid-template-columns: repeat(12, minmax(0, 1fr));
    }
    .mc-tabs[data-count="7"] > .mc-tab:nth-child(-n + 4) {
      grid-column: span 3;
    }
    .mc-tabs[data-count="7"] > .mc-tab:nth-child(n + 5) {
      grid-column: span 4;
    }
  }

  @container (max-width: 580px) {
    .mc-tabs[data-count="6"] {
      grid-template-columns: repeat(3, minmax(0, 1fr));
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

  @container (max-width: 520px) {
    .mc-tabs[data-count="5"],
    .mc-tabs[data-count="7"] {
      grid-template-columns: repeat(6, minmax(0, 1fr));
    }
    .mc-tabs[data-count="5"] > .mc-tab:nth-child(-n + 3),
    .mc-tabs[data-count="7"] > .mc-tab:nth-child(-n + 3) {
      grid-column: span 2;
    }
    .mc-tabs[data-count="5"] > .mc-tab:nth-child(n + 4),
    .mc-tabs[data-count="7"] > .mc-tab:nth-child(n + 4) {
      grid-column: span 3;
    }
    .mc-tabs[data-count="4"] {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @container (max-width: 480px) {
    .mc-meta-summary {
      justify-content: flex-start;
    }
    .mc-summary-row {
      min-height: 46px;
      align-content: flex-start;
    }
  }

  @container (max-width: 440px) {
    .mc-x-lbl.is-quarter {
      display: none;
    }
  }

  @container (max-width: 420px) {
    .mc-ranges .mv-seg-btn {
      min-width: 30px;
      padding-inline: 6px;
    }
  }

  @container (max-width: 1120px) {
    .mc-legend.is-dense-legend {
      min-height: 67px;
      align-content: flex-start;
    }
  }

  @container (max-width: 680px) {
    .mc-legend.is-multi-series {
      min-height: 67px;
      align-content: flex-start;
    }
  }

  @container (max-width: 340px) {
    .mc-tabs[data-count="5"],
    .mc-tabs[data-count="6"],
    .mc-tabs[data-count="7"] {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .mc-tabs[data-count="5"] > .mc-tab:nth-child(n),
    .mc-tabs[data-count="7"] > .mc-tab:nth-child(n) {
      grid-column: auto;
    }
    .mc-tabs[data-count="5"] > .mc-tab:last-child,
    .mc-tabs[data-count="7"] > .mc-tab:last-child {
      grid-column: 1 / -1;
    }
  }

  @media (forced-colors: active) {
    .mc-tab,
    .mc-scrub-dismiss,
    button.mc-leg-btn {
      border: 1px solid ButtonBorder;
    }

    .mc-tab.is-active {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
      box-shadow: none;
    }

    .mc-tab.is-active .mc-tab-label,
    .mc-tab.is-active .mc-tab-label ha-icon,
    .mc-tab.is-active .mc-tab-val {
      color: HighlightText;
    }

    button.mc-leg-btn.is-hidden {
      border-style: dashed;
      border-color: GrayText;
    }

    .mc-scrub-dock,
    .mc-tooltip,
    .mc-midnight-lbl,
    .mc-threshold-badge,
    .mc-din-badge,
    .mc-swatch-status,
    .mc-empty-plot {
      border: 1px solid CanvasText;
    }

    .mc-unit-offline-dot {
      border: 1px solid CanvasText;
      background: CanvasText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mc-tab,
    .mc-scrub-dismiss,
    .mc-chart-shell,
    button.mc-leg-btn {
      transition: none;
    }
  }
`;
