/**
 * Scoped styles for `custom:meltem-house-control-card`.
 */

import { css } from "lit";

export const HOUSE_CARD_STYLES = css`
  ha-card {
    container-name: mv-house-card;
  }

  .mv-house-header-end {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    min-width: 0;
    max-width: 100%;
    margin-inline-start: auto;
  }

  .mv-house-alerts-toggle {
    align-self: flex-start;
  }

  .mv-house-alerts-summary {
    align-items: center;
    padding: 8px 12px;
    min-height: 36px;
  }

  .mv-house-alerts-summary .mv-alert-row-icon {
    margin-top: 0;
  }

  .mv-house-alerts-summary-text {
    flex: 1 1 auto;
    min-width: 0;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.3;
    color: var(--primary-text-color, #212121);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mv-house-alerts-summary-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    --mdc-icon-size: 18px;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .mv-house-alert-action {
    margin-inline-start: auto;
    flex-shrink: 0;
  }

  .mv-house-cv-live {
    display: block;
  }

  .mv-cross-banner-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
    margin-inline-start: auto;
  }

  .mv-cross-banner-actions button,
  .mv-custom-actions .mv-btn-tonal,
  .mv-custom-actions .mv-btn-primary {
    font-variant-numeric: tabular-nums;
  }

  /* ── Main Interactive Body (Telemetry + Controls + Drawers) ─────────────── */
  .mv-house-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .mv-house-error-live.is-empty {
    margin-block-start: -10px;
  }

  .mv-house-error-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    flex-shrink: 0;
  }

  .mv-house-retry-remaining ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-house-main {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  /* ── Borderless Tonal Architectural House Airflow & Balance Strip ───────── */
  .mv-house-kpis {
    container-type: inline-size;
    container-name: mv-house-kpis;
    display: block;
    min-width: 0;
    border-radius: var(--mv-radius-l);
    border: none;
    background: var(--mv-surface-tonal);
    overflow: visible;
  }

  .mv-house-kpis-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) clamp(192px, 48cqi, 240px) minmax(0, 1fr);
    grid-template-areas: "supply center extract";
    align-items: stretch;
    min-width: 0;
    height: 100%;
  }

  .mv-house-kpis.is-crossvent {
    background: color-mix(in srgb, var(--mv-supply-color) 8%, var(--mv-surface-tonal));
  }

  /* Lift the KPI strip above following drawers/confirm bars when its incomplete-totals tooltip opens. */
  .mv-house-kpis:has(mv-tooltip[data-open]) {
    position: relative;
    z-index: 25;
  }

  .mv-flow-cell {
    appearance: none;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: stretch;
    gap: 4px;
    min-width: 0;
    min-height: 92px;
    margin: 0;
    padding: 12px 14px;
    border: none;
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    line-height: 1.25;
    text-align: start;
    overflow: visible;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-flow-cell.is-supply {
    grid-area: supply;
    border-start-start-radius: var(--mv-radius-l);
    border-end-start-radius: var(--mv-radius-l);
  }

  .mv-balance-cell.mv-hf-center {
    grid-area: center;
    justify-content: center;
    align-items: center;
    gap: 5px;
    padding: 8px 4px 10px;
    border-radius: 0;
  }

  .mv-hf-center .mv-hf-stage {
    max-width: 240px;
  }

  .mv-hf-center .mv-balance-track {
    width: min(84px, 76%);
    height: 4px;
    margin-top: 2px;
  }

  .mv-flow-cell.is-extract {
    grid-area: extract;
    align-items: flex-end;
    text-align: end;
    border-start-end-radius: var(--mv-radius-l);
    border-end-end-radius: var(--mv-radius-l);
  }

  .mv-flow-cell.is-extract .mv-flow-head {
    flex-direction: row-reverse;
  }

  .mv-flow-cell.is-extract .mv-flow-val-row {
    justify-content: flex-end;
  }

  .mv-flow-cell.is-extract .mv-flow-meta-wrap {
    align-items: flex-end;
  }

  button.mv-flow-cell {
    cursor: pointer;
  }

  button.mv-flow-cell:hover:not(:disabled) {
    background: var(--mv-surface-tonal-hover);
  }

  button.mv-flow-cell:focus-visible {
    position: relative;
    z-index: 2;
    outline: var(--mv-focus-ring);
    outline-offset: -2px;
  }

  .mv-flow-head {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    max-width: 100%;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    --mdc-icon-size: 15px;
  }

  .mv-flow-head ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    line-height: 1;
    flex-shrink: 0;
  }

  .mv-flow-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mv-flow-head.is-supply ha-icon {
    color: var(--mv-supply-accent);
  }

  .mv-flow-head.is-extract ha-icon {
    color: var(--mv-extract-accent);
  }

  .mv-flow-val-row {
    display: flex;
    align-items: baseline;
    justify-content: flex-start;
    flex-wrap: wrap;
    gap: 2px 5px;
    width: 100%;
    min-width: 0;
    min-height: 24px;
  }

  .mv-flow-num-group {
    display: inline-flex;
    align-items: baseline;
    gap: 3px;
    min-width: 0;
    flex-shrink: 0;
  }

  .mv-flow-num {
    font-size: var(--mv-font-kpi);
    font-weight: 700;
    line-height: 1.12;
    letter-spacing: -0.02em;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
  }

  .mv-flow-num.is-muted {
    color: var(--mv-subtle-muted);
  }

  .mv-flow-unit {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.15;
    color: var(--mv-subtle-muted);
  }

  .mv-flow-partial {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.15;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .mv-flow-meta-wrap {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 2px;
    width: 100%;
    min-width: 0;
  }

  .mv-flow-meta {
    font-size: var(--mv-font-xs);
    font-weight: 500;
    line-height: 1.2;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
    max-width: 100%;
  }

  .mv-balance-track {
    display: block;
    position: relative;
    width: 100%;
    height: 4px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-recessed);
    overflow: hidden;
  }

  .mv-balance-center {
    display: block;
    position: absolute;
    inset-inline-start: calc(50% - 1px);
    top: 0;
    bottom: 0;
    width: 2px;
    background: var(--mv-subtle-muted);
    z-index: 2;
  }

  .mv-balance-fill {
    display: block;
    position: absolute;
    top: 0;
    bottom: 0;
    transition: width var(--mv-dur-slow) var(--mv-ease-standard);
  }

  .mv-balance-fill.dir-positive {
    inset-inline-start: 50%;
    border-start-end-radius: var(--mv-radius-pill);
    border-end-end-radius: var(--mv-radius-pill);
    background: var(--mv-supply-accent);
  }

  .mv-balance-fill.dir-negative {
    inset-inline-end: 50%;
    border-start-start-radius: var(--mv-radius-pill);
    border-end-start-radius: var(--mv-radius-pill);
    background: var(--mv-extract-accent);
  }

  .mv-incomplete-wrap {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    flex-wrap: nowrap;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
  }

  .mv-thermal-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  /* ── Whole-House Controls (5-Pill Consolidated Toolbar) ─────────────────── */
  .mv-actions-block {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 10px;
    min-width: 0;
    padding-top: 8px;
    border-top: 1px solid var(--mv-divider);
  }

  .mv-actions-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: nowrap;
    min-height: 24px;
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  .mv-actions-head-left {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: nowrap;
    min-width: 0;
    flex: 1 1 auto;
  }

  .mv-actions-head-left > span:first-child {
    white-space: nowrap;
    flex-shrink: 0;
  }

  .mv-actions-head-left mv-tooltip {
    flex-shrink: 0;
  }

  .mv-house-status-live {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    min-height: 22px;
    flex: 0 1 auto;
  }

  .mv-house-status-live .mv-chip {
    min-width: 0;
  }

  .mv-presets-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 7px;
  }

  .mv-preset-btn {
    flex: 0 0 auto;
    max-width: 100%;
    min-height: 36px;
    padding-inline: 12px;
    font-variant-numeric: tabular-nums;
  }

  .mv-preset-btn.is-active ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-preset-menu-trigger.is-partial {
    background: var(--mv-tint-info);
    box-shadow: inset 0 0 0 1.5px var(--mv-supply-accent);
  }

  .mv-preset-menu-trigger.is-partial ha-icon {
    color: var(--mv-supply-accent);
  }

  .mv-house-chevron {
    --mdc-icon-size: 16px;
    margin-inline-start: -1px;
    color: var(--mv-subtle-muted);
    transition: transform var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-house-chevron.is-open {
    transform: rotate(180deg);
  }

  .mv-preset-intensive ha-icon,
  .mv-preset-intensive.is-active ha-icon,
  .mv-preset-intensive.is-partial ha-icon {
    color: var(--mv-intensive-accent);
  }

  .mv-preset-intensive.is-active,
  .mv-preset-intensive.is-partial {
    background: var(--mv-tint-intensive);
    box-shadow: inset 0 0 0 1.5px var(--mv-intensive-accent);
  }

  .mv-preset-intensive.is-active:hover:where(:not(:disabled)),
  .mv-preset-intensive.is-partial:hover:where(:not(:disabled)) {
    background: color-mix(in srgb, var(--mv-intensive-color) 22%, var(--mv-surface-card));
  }

  .mv-preset-cv ha-icon:first-child {
    color: var(--mv-supply-accent);
  }

  .mv-preset-cv.is-active {
    background: var(--mv-tint-info);
    box-shadow: inset 0 0 0 1.5px var(--mv-supply-accent);
  }

  .mv-preset-cv.is-active:hover:where(:not(:disabled)) {
    background: color-mix(in srgb, var(--mv-supply-color) 22%, var(--mv-surface-card));
  }

  .mv-house-fav-menu {
    min-width: 248px;
  }

  .mv-house-fav-unbalanced .mv-menu-item-meta {
    color: var(--mv-warn-accent);
    font-weight: 600;
  }

  .mv-preset-off {
    margin-inline-start: auto;
  }

  .mv-preset-off.is-active {
    background: var(--mv-surface-recessed);
    box-shadow: inset 0 0 0 1.5px var(--mv-subtle-muted);
  }

  .mv-preset-off.is-active ha-icon {
    color: var(--mv-subtle-muted);
  }

  .mv-preset-off:hover:where(:not(:disabled)),
  .mv-preset-off.is-confirming {
    background: var(--mv-tint-error);
    box-shadow: inset 0 0 0 1.5px var(--mv-error-accent);
  }

  .mv-preset-off:hover:where(:not(:disabled)) ha-icon,
  .mv-preset-off.is-confirming ha-icon {
    color: var(--mv-error-accent);
  }

  /* ── Inline Tonal Custom Value Panel (max-width: 480px) ─────────────────── */
  .mv-custom-panel {
    box-sizing: border-box;
    width: 100%;
    max-width: 480px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px 16px;
    border-radius: var(--mv-radius-l);
    border: none;
    background: var(--mv-surface-tonal);
    animation: mv-panel-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  .mv-custom-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
  }

  .mv-custom-headline {
    font-size: var(--mv-font-m);
    font-weight: 700;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
  }

  .mv-custom-link-chip {
    min-height: 28px;
  }

  .mv-custom-warn-live.is-empty {
    margin-block-end: -10px;
  }

  .mv-custom-sliders {
    display: grid;
    grid-template-columns: 18px minmax(0, 1fr);
    align-items: center;
    gap: 8px;
  }

  .mv-custom-bracket {
    display: block;
    width: 18px;
    height: 76px;
    color: var(--mv-primary-accent);
    flex-shrink: 0;
  }

  .mv-custom-bracket.is-split {
    color: var(--mv-subtle-muted);
  }

  :host(:dir(rtl)) .mv-custom-bracket {
    transform: scaleX(-1);
  }

  .mv-custom-slider-rows {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }

  .mv-custom-slider-row {
    display: grid;
    grid-template-columns: minmax(66px, auto) minmax(0, 1fr);
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .mv-custom-slider-label {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    white-space: nowrap;
    --mdc-icon-size: 15px;
  }

  .mv-custom-slider-label ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    line-height: 1;
    flex-shrink: 0;
  }

  .mv-custom-slider-label.is-supply ha-icon {
    color: var(--mv-supply-accent);
  }

  .mv-custom-slider-label.is-extract ha-icon {
    color: var(--mv-extract-accent);
  }

  .mv-custom-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
  }

  .mv-custom-guard-hint {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--mv-warn-accent);
  }

  .mv-custom-actions {
    display: inline-flex;
    justify-content: flex-end;
    gap: 8px;
    flex-wrap: wrap;
    margin-inline-start: auto;
  }

  /* ── Desktop 2-Zone Command Bar Split (Label Grouped Directly Above Row) ── */
  @container mv-house-card (min-width: 860px) {
    .mv-house-main {
      display: grid;
      grid-template-columns: minmax(0, 1.02fr) minmax(0, 0.98fr);
      gap: 16px;
      align-items: center;
    }

    .mv-actions-block {
      border-top: none;
      padding-top: 4px;
      padding-bottom: 4px;
      padding-inline-start: 16px;
      border-inline-start: 1px solid var(--mv-divider);
      justify-content: center;
    }
  }

  @container mv-house-card (min-width: 1160px) {
    .mv-house-main {
      grid-template-columns: minmax(0, 520px) minmax(0, 1fr);
    }
  }

  /* ── Nested Strip Compact Density (narrow split-edge column) ────────────── */
  @container mv-house-kpis (max-width: 440px) {
    .mv-flow-cell:not(.mv-hf-center) {
      padding: 10px;
      min-height: 82px;
    }

    .mv-flow-num {
      font-size: 1.15rem;
    }
  }

  /* ── Stacked Mobile Architectural House Strip (<= 390px strip width) ────── */
  @container mv-house-kpis (max-width: 390px) {
    .mv-house-kpis-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      grid-template-areas:
        "center center"
        "supply extract";
    }

    .mv-balance-cell.mv-hf-center {
      min-height: 0;
      padding: 8px 10px 6px;
      border-start-start-radius: var(--mv-radius-l);
      border-start-end-radius: var(--mv-radius-l);
    }

    .mv-hf-center .mv-hf-stage {
      max-width: 240px;
    }

    .mv-flow-cell.is-supply {
      border-block-start: 1px solid var(--mv-divider);
      border-start-start-radius: 0;
      border-end-start-radius: var(--mv-radius-l);
    }

    .mv-flow-cell.is-extract {
      align-items: stretch;
      text-align: start;
      border-block-start: 1px solid var(--mv-divider);
      border-inline-start: 1px solid var(--mv-divider);
      border-start-end-radius: 0;
      border-end-end-radius: var(--mv-radius-l);
    }

    .mv-flow-cell.is-extract .mv-flow-head {
      flex-direction: row;
    }

    .mv-flow-cell.is-extract .mv-flow-val-row {
      justify-content: flex-start;
    }

    .mv-flow-cell.is-extract .mv-flow-meta-wrap {
      align-items: stretch;
    }
  }

  /* ── Narrow / Mobile / 1-Column Card Controls ───────────────────────────── */
  @container mv-house-card (max-width: 480px) {
    .mv-house-header-end {
      margin-inline-start: 0;
      gap: 4px;
    }

    .mv-house-header-end .mv-chip {
      min-height: 24px;
      padding: 3px 8px;
    }

    .mv-preset-off {
      margin-inline-start: 0;
    }

    .mv-custom-slider-row {
      grid-template-columns: 1fr;
      gap: 4px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-flow-cell,
    .mv-balance-fill,
    .mv-house-chevron {
      transition: none;
    }

    .mv-custom-panel {
      animation: none;
    }
  }
`;
