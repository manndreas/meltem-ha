/**
 * Scoped styles for `custom:meltem-house-control-card`.
 */

import { css } from "lit";

export const HOUSE_CARD_STYLES = css`
  :host {
    /* WCAG 2.1 AA graphical/icon mix (>= 3.0:1 on Light & Dark tinted preset buttons). */
    --mv-house-intensive-accent: color-mix(
      in srgb,
      var(--mv-intensive-color) 76%,
      var(--primary-text-color, #212121)
    );
  }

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

  :host(:dir(rtl)) .mv-house-alert-action ha-icon[icon="mdi:chevron-right"],
  :host(:dir(rtl)) .mv-house-cv-chevron {
    transform: scaleX(-1);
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
  .mv-custom-actions .mv-btn-tonal {
    font-variant-numeric: tabular-nums;
  }

  /* ── Main Interactive Body (Telemetry + Controls + Full-Width Drawers) ─── */
  .mv-house-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .mv-house-error-live.is-empty {
    margin-block-start: -10px;
  }

  .mv-house-main {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }

  /* ── Unified Architectural House Airflow & Balance Strip ────────────────── */
  .mv-house-kpis {
    container-type: inline-size;
    container-name: mv-house-kpis;
    display: block;
    min-width: 0;
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
    overflow: visible;
  }

  .mv-house-kpis-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) clamp(192px, 48cqi, 232px) minmax(0, 1fr);
    grid-template-areas: "supply center extract";
    align-items: stretch;
    min-width: 0;
    height: 100%;
  }

  .mv-house-kpis.is-crossvent {
    border-color: color-mix(in srgb, var(--info-color, #0288d1) 42%, var(--mv-divider));
    background: color-mix(in srgb, var(--info-color, #0288d1) 4%, var(--mv-surface-subtle));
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
    justify-content: space-between;
    align-items: stretch;
    gap: 4px;
    min-width: 0;
    min-height: 90px;
    margin: 0;
    padding: 9px 11px;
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
    border-start-start-radius: calc(var(--mv-radius-m) - 1px);
    border-end-start-radius: calc(var(--mv-radius-m) - 1px);
  }

  .mv-balance-cell.mv-hf-center {
    grid-area: center;
    justify-content: center;
    align-items: center;
    gap: 6px;
    padding: 6px 4px;
    border-radius: 0;
  }

  .mv-hf-center .mv-hf-stage {
    max-width: 232px;
  }

  .mv-hf-center .mv-balance-track {
    width: min(64px, 76%);
    height: 4px;
    margin-top: 2px;
  }

  .mv-flow-cell.is-extract {
    grid-area: extract;
    align-items: flex-end;
    text-align: end;
    border-start-end-radius: calc(var(--mv-radius-m) - 1px);
    border-end-end-radius: calc(var(--mv-radius-m) - 1px);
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

  .mv-flow-cell.is-extract .mv-flow-fill.is-extract {
    margin-inline-start: auto;
  }

  button.mv-flow-cell {
    cursor: pointer;
  }

  button.mv-flow-cell:hover:not(:disabled) {
    background: var(--mv-hover-bg);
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
    padding-top: 1px;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    --mdc-icon-size: 14px;
  }

  .mv-flow-head ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    line-height: 1;
    transform: translateY(-1px);
    flex-shrink: 0;
  }

  :host(:dir(rtl)) .mv-flow-head ha-icon {
    transform: translateY(-1px) scaleX(-1);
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
    flex-wrap: nowrap;
    gap: 2px 6px;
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
    font-size: 1.25rem;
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

  .mv-flow-meta-wrap {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 4px;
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

  .mv-flow-track,
  .mv-balance-track {
    display: block;
    position: relative;
    width: 100%;
    height: 4px;
    border-radius: var(--mv-radius-pill);
    background: color-mix(in srgb, var(--mv-divider) 78%, transparent);
    overflow: hidden;
  }

  .mv-flow-fill {
    display: block;
    height: 100%;
    border-radius: var(--mv-radius-pill);
    transition: width var(--mv-dur-slow) var(--mv-ease-standard);
  }

  .mv-flow-fill.is-supply {
    background: var(--mv-supply-accent);
  }

  .mv-flow-fill.is-extract {
    background: var(--mv-extract-accent);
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
    gap: 8px;
    min-width: 0;
    max-width: 100%;
  }

  .mv-thermal-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  /* ── Whole-House Controls ───────────────────────────────────────────────── */
  .mv-actions-block {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 8px;
    min-width: 0;
    padding-top: 8px;
    border-top: 1px solid var(--mv-divider);
  }

  .mv-actions-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    /* Keep single-line so transient pending/issue chips truncate with 0px vertical CLS. */
    flex-wrap: nowrap;
    min-height: 24px;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--secondary-text-color, #727272);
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

  .mv-house-cv-link {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 28px;
    margin: 0;
    margin-block: -2px;
    margin-inline-end: -8px;
    padding: 4px 8px;
    border-radius: var(--mv-radius-s);
    border: none;
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.25;
    white-space: nowrap;
    flex-shrink: 0;
    cursor: pointer;
    --mdc-icon-size: 15px;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-house-cv-link ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 15px);
    height: var(--mdc-icon-size, 15px);
    line-height: 1;
    flex-shrink: 0;
  }

  .mv-house-cv-link ha-icon:first-child {
    color: var(--mv-primary-accent);
  }

  .mv-house-cv-link:hover:not(:disabled) {
    background: var(--mv-hover-bg);
  }

  .mv-house-cv-chevron {
    --mdc-icon-size: 16px;
    color: var(--secondary-text-color, #727272);
    opacity: 0.85;
    transition:
      opacity var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-house-cv-link:hover:not(:disabled) .mv-house-cv-chevron {
    opacity: 1;
    color: var(--mv-primary-accent);
  }

  .mv-presets-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  .mv-house-presets-seg .mv-seg-btn {
    padding-inline: 11px;
  }

  .mv-house-presets-seg .mv-seg-btn.is-active ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-preset-btn:where(:not(.mv-seg-btn)) {
    flex: 0 0 auto;
    max-width: 100%;
    min-height: 36px;
    padding-inline: 12px;
  }

  .mv-preset-btn:where(:not(.mv-seg-btn)).is-active {
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 55%, transparent);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 14%, transparent);
  }

  .mv-preset-btn:where(:not(.mv-seg-btn)).is-active ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-disclosure-chevron {
    --mdc-icon-size: 16px;
    margin-inline-start: -1px;
    opacity: 0.78;
  }

  .mv-preset-sensor.is-active {
    border-color: color-mix(in srgb, var(--info-color, #0288d1) 55%, transparent);
    background: color-mix(in srgb, var(--info-color, #0288d1) 14%, transparent);
  }

  .mv-preset-sensor.is-partial {
    border-color: color-mix(in srgb, var(--info-color, #0288d1) 55%, transparent);
    border-style: dashed;
    background: color-mix(in srgb, var(--info-color, #0288d1) 9%, transparent);
  }

  .mv-preset-sensor.is-active ha-icon,
  .mv-preset-sensor.is-partial ha-icon {
    color: var(--mv-supply-accent);
  }

  .mv-preset-intensive.is-active {
    border-color: color-mix(in srgb, var(--mv-intensive-color) 65%, transparent);
    background: color-mix(in srgb, var(--mv-intensive-color) 18%, transparent);
  }

  .mv-preset-intensive.is-partial {
    border-color: color-mix(in srgb, var(--mv-intensive-color) 55%, transparent);
    border-style: dashed;
    background: color-mix(in srgb, var(--mv-intensive-color) 10%, transparent);
  }

  .mv-preset-intensive.is-active ha-icon,
  .mv-preset-intensive.is-partial ha-icon {
    color: var(--mv-house-intensive-accent);
  }

  .mv-preset-off {
    margin-inline-start: auto;
  }

  .mv-preset-off.is-active {
    border-color: color-mix(in srgb, var(--secondary-text-color, #727272) 45%, transparent);
    background: color-mix(in srgb, var(--secondary-text-color, #727272) 12%, transparent);
  }

  .mv-preset-off.is-active ha-icon {
    color: var(--secondary-text-color, #727272);
  }

  .mv-preset-off:hover:not(:disabled),
  .mv-preset-off.is-confirming {
    border-color: color-mix(in srgb, var(--error-color, #e53935) 55%, transparent);
    background: color-mix(in srgb, var(--error-color, #e53935) 10%, transparent);
  }

  .mv-preset-off:hover:not(:disabled) ha-icon,
  .mv-preset-off.is-confirming ha-icon {
    color: var(--error-color, #e53935);
  }

  .mv-custom-panel {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
    animation: mv-panel-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  .mv-custom-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    flex-wrap: wrap;
  }

  /* ── Desktop 2-Zone Command Bar Split ───────────────────────────────────── */
  @container mv-house-card (min-width: 860px) {
    .mv-house-main {
      display: grid;
      grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.05fr);
      gap: 16px;
      align-items: stretch;
    }

    .mv-actions-block {
      border-top: none;
      padding-inline-start: 16px;
      border-inline-start: 1px solid var(--mv-divider);
      justify-content: space-between;
      padding-block: 2px;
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
      padding: 8px 9px;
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
      padding: 6px 10px 4px;
      border-start-start-radius: calc(var(--mv-radius-m) - 1px);
      border-start-end-radius: calc(var(--mv-radius-m) - 1px);
    }

    .mv-hf-center .mv-hf-stage {
      max-width: 240px;
    }

    .mv-flow-cell.is-supply {
      border-block-start: 1px solid var(--mv-divider);
      border-start-start-radius: 0;
      border-end-start-radius: calc(var(--mv-radius-m) - 1px);
    }

    .mv-flow-cell.is-extract {
      align-items: stretch;
      text-align: start;
      border-block-start: 1px solid var(--mv-divider);
      border-inline-start: 1px solid var(--mv-divider);
      border-start-end-radius: 0;
      border-end-end-radius: calc(var(--mv-radius-m) - 1px);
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

    .mv-flow-cell.is-extract .mv-flow-fill.is-extract {
      margin-inline-start: 0;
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
      padding: 3px 7px 1px;
    }

    .mv-presets-row {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px;
    }

    .mv-house-presets-seg {
      grid-column: 1 / -1;
      display: flex;
      width: 100%;
    }

    .mv-house-presets-seg .mv-seg-btn {
      flex: 1 1 0;
      min-width: 0;
      padding-inline: 8px;
    }

    .mv-preset-btn:where(:not(.mv-seg-btn)) {
      width: 100%;
      justify-content: center;
      padding-inline: 10px;
    }

    .mv-preset-off {
      margin-inline-start: 0;
    }

    .mv-presets-row > .mv-preset-off:nth-child(even) {
      grid-column: 1 / -1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-flow-cell,
    .mv-flow-fill,
    .mv-balance-fill,
    .mv-house-cv-link,
    .mv-house-cv-chevron {
      transition: none;
    }

    .mv-custom-panel {
      animation: none;
    }
  }
`;
