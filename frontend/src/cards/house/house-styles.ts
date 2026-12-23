/**
 * Scoped styles for `custom:meltem-house-control-card`.
 */

import { css } from "lit";

export const HOUSE_CARD_STYLES = css`
  .mv-house-alerts-toggle {
    align-self: flex-start;
  }

  .mv-house-alert-action {
    margin-inline-start: auto;
    flex-shrink: 0;
  }

  :host(:dir(rtl)) .mv-house-alert-action ha-icon[icon="mdi:chevron-right"],
  :host(:dir(rtl)) .mv-house-cv-chevron {
    transform: scaleX(-1);
  }

  .mv-cross-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    padding: 10px 12px;
    border-radius: var(--mv-radius-m);
    border: 1px solid color-mix(in srgb, var(--info-color, #0288d1) 42%, transparent);
    border-inline-start: 3px solid var(--info-color, #0288d1);
    background: color-mix(in srgb, var(--info-color, #0288d1) 10%, transparent);
    color: var(--primary-text-color);
  }

  .mv-cross-banner-info {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    min-width: 0;
    flex: 1 1 200px;
  }

  .mv-cross-banner-info ha-icon {
    --mdc-icon-size: 19px;
    color: var(--info-color, #0288d1);
    flex-shrink: 0;
    margin-top: 1px;
  }

  .mv-cross-banner-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .mv-cross-banner-title {
    font-size: var(--mv-font-s);
    font-weight: 700;
    line-height: var(--mv-lh-tight);
  }

  .mv-cross-banner-flow {
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .mv-cross-banner-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    flex-shrink: 0;
    margin-inline-start: auto;
  }

  .mv-cross-banner-actions .mv-btn-tonal,
  .mv-custom-actions .mv-btn-tonal {
    font-variant-numeric: tabular-nums;
  }

  .mv-house-kpis {
    --mv-kpi-cols: 3;
  }

  .mv-house-kpis .mv-kpi-tile {
    padding: 10px 12px;
    gap: 5px;
    justify-content: flex-start;
  }

  .mv-house-kpis .mv-kpi-val {
    font-size: var(--mv-font-xl);
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: -0.01em;
  }

  .mv-kpi-val-row {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 2px 8px;
  }

  .mv-kpi-head {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--secondary-text-color);
    --mdc-icon-size: 15px;
  }

  .mv-kpi-head.is-supply ha-icon {
    color: var(--mv-supply-color);
  }

  .mv-kpi-head.is-extract ha-icon {
    color: var(--mv-extract-color);
  }

  .mv-kpi-head.is-balance ha-icon {
    color: var(--primary-color, #03a9f4);
  }

  .mv-kpi-sub {
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
  }

  .mv-balance-tile {
    gap: 5px;
  }

  .mv-balance-track {
    display: block;
    position: relative;
    width: 100%;
    height: 7px;
    margin-top: 2px;
    border-radius: var(--mv-radius-pill);
    background: color-mix(in srgb, var(--mv-divider) 65%, transparent);
    overflow: hidden;
  }

  .mv-balance-center {
    display: block;
    position: absolute;
    inset-inline-start: calc(50% - 1px);
    top: 0;
    bottom: 0;
    width: 2px;
    background: var(--secondary-text-color);
    opacity: 0.55;
    z-index: 2;
  }

  .mv-balance-fill {
    display: block;
    position: absolute;
    top: 0;
    bottom: 0;
    border-radius: var(--mv-radius-pill);
    transition: inset-inline-start 0.2s ease, width 0.2s ease;
  }

  .mv-balance-fill.dir-positive {
    background: var(--mv-supply-color);
  }

  .mv-balance-fill.dir-negative {
    background: var(--mv-extract-color);
  }

  .mv-incomplete-wrap {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .mv-thermal-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .mv-actions-block {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-top: 8px;
    border-top: 1px solid var(--mv-divider);
  }

  .mv-actions-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--secondary-text-color);
  }

  .mv-actions-head-left {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  .mv-house-status-live {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .mv-house-cv-link {
    appearance: none;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 32px;
    padding: 6px 8px;
    margin-inline-end: -8px;
    border-radius: var(--mv-radius-s);
    border: none;
    background: transparent;
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.25;
    cursor: pointer;
    --mdc-icon-size: 15px;
    transition: background-color 0.15s ease;
  }

  .mv-house-cv-link ha-icon:first-child {
    color: var(--primary-color, #03a9f4);
  }

  .mv-house-cv-link:hover {
    background: var(--mv-hover-bg);
  }

  .mv-house-cv-chevron {
    --mdc-icon-size: 16px;
    color: var(--secondary-text-color);
    opacity: 0.85;
  }

  .mv-presets-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
  }

  .mv-presets-primary {
    display: flex;
    align-items: center;
    flex: 1 1 260px;
    flex-wrap: wrap;
    gap: 8px;
  }

  .mv-house-presets-seg .mv-seg-btn {
    min-height: 30px;
    padding: 4px 12px;
  }

  .mv-house-presets-seg .mv-seg-btn.is-active ha-icon {
    color: var(--primary-color, #03a9f4);
  }

  .mv-preset-btn:not(.mv-seg-btn) {
    flex: 0 0 auto;
    min-height: 36px;
    padding-inline: 13px;
  }

  .mv-preset-btn:not(.mv-seg-btn).is-active {
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 55%, transparent);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 14%, transparent);
    color: var(--primary-text-color);
  }

  .mv-preset-btn:not(.mv-seg-btn).is-active ha-icon {
    color: var(--primary-color, #03a9f4);
  }

  .mv-disclosure-chevron {
    --mdc-icon-size: 16px;
    margin-inline-start: -1px;
    opacity: 0.78;
  }

  .mv-preset-intensive.is-active {
    border-color: color-mix(in srgb, var(--mv-intensive-color) 65%, transparent);
    background: color-mix(in srgb, var(--mv-intensive-color) 18%, transparent);
    color: var(--primary-text-color);
  }

  .mv-preset-intensive.is-active ha-icon {
    color: var(--mv-intensive-color);
  }

  .mv-preset-intensive.is-partial {
    border-color: color-mix(in srgb, var(--mv-intensive-color) 55%, transparent);
    border-style: dashed;
    background: color-mix(in srgb, var(--mv-intensive-color) 10%, transparent);
    color: var(--primary-text-color);
  }

  .mv-preset-intensive.is-partial ha-icon {
    color: var(--mv-intensive-color);
  }

  .mv-preset-off {
    flex: 0 0 auto;
  }

  .mv-preset-off.is-active {
    border-color: color-mix(in srgb, var(--secondary-text-color) 45%, transparent);
    background: color-mix(in srgb, var(--secondary-text-color) 12%, transparent);
    color: var(--primary-text-color);
  }

  .mv-preset-off.is-active ha-icon {
    color: var(--secondary-text-color);
  }

  .mv-preset-off:hover:not(:disabled),
  .mv-preset-off.is-confirming {
    border-color: color-mix(in srgb, var(--error-color, #e53935) 55%, transparent);
    background: color-mix(in srgb, var(--error-color, #e53935) 10%, transparent);
    color: var(--primary-text-color);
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
  }

  .mv-custom-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    flex-wrap: wrap;
  }

  @container (max-width: 480px) {
    .mv-house-kpis {
      --mv-kpi-cols: 2;
    }

    .mv-balance-tile {
      grid-column: 1 / -1;
    }

    .mv-presets-primary {
      display: contents;
    }

    .mv-house-presets-seg {
      display: flex;
      width: 100%;
    }

    .mv-house-presets-seg .mv-seg-btn {
      flex: 1 1 0;
    }

    .mv-preset-off {
      margin-inline-start: auto;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-balance-fill,
    .mv-house-cv-link {
      transition: none;
    }
  }
`;
