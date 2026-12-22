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

  .mv-house-kpis {
    --mv-kpi-cols: 3;
  }

  .mv-house-kpis .mv-kpi-tile {
    padding: 10px 12px;
    gap: 4px;
    justify-content: space-between;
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

  .mv-balance-box {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .mv-balance-track {
    position: relative;
    height: 10px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-subtle);
    border: 1px solid var(--mv-divider);
    overflow: hidden;
  }

  .mv-balance-center {
    position: absolute;
    inset-inline-start: 50%;
    top: 0;
    bottom: 0;
    width: 2px;
    transform: translateX(-50%);
    background: var(--secondary-text-color);
    opacity: 0.55;
    z-index: 2;
  }

  .mv-balance-fill {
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

  .mv-balance-scale {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: center;
    gap: 8px;
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
  }

  .mv-balance-scale > :first-child {
    text-align: start;
  }

  .mv-balance-scale > :nth-child(2) {
    text-align: center;
    justify-self: center;
  }

  .mv-balance-scale > :last-child {
    text-align: end;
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
    gap: 8px;
    flex-wrap: wrap;
  }

  .mv-house-cv-link {
    appearance: none;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 4px 8px;
    border-radius: var(--mv-radius-s);
    border: none;
    background: transparent;
    color: var(--primary-color, #03a9f4);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.25;
    cursor: pointer;
    --mdc-icon-size: 15px;
    transition: background-color 0.15s ease;
  }

  .mv-house-cv-link:hover {
    background: var(--mv-hover-bg);
  }

  .mv-house-cv-chevron {
    --mdc-icon-size: 16px;
    opacity: 0.8;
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
    flex: 1 1 280px;
    flex-wrap: wrap;
    gap: 6px;
  }

  .mv-preset-btn {
    flex: 1 1 82px;
    min-height: 36px;
  }

  .mv-preset-btn.is-active {
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 55%, transparent);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 14%, transparent);
    color: var(--primary-text-color);
  }

  .mv-preset-btn.is-active ha-icon {
    color: var(--primary-color, #03a9f4);
  }

  .mv-preset-intensive.is-active {
    border-color: color-mix(in srgb, var(--mv-intensive-color) 65%, transparent);
    background: color-mix(in srgb, var(--mv-intensive-color) 18%, transparent);
    color: var(--primary-text-color);
  }

  .mv-preset-intensive.is-active ha-icon {
    color: var(--mv-intensive-color);
  }

  .mv-preset-off {
    flex: 0 0 auto;
    min-width: 96px;
  }

  .mv-preset-off.is-active {
    border-color: color-mix(in srgb, var(--error-color, #e53935) 65%, transparent);
    background: color-mix(in srgb, var(--error-color, #e53935) 18%, transparent);
  }

  .mv-preset-off.is-active ha-icon {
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

  @container (max-width: 440px) {
    .mv-house-kpis {
      --mv-kpi-cols: 2;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-balance-fill {
      transition: none;
    }
  }
`;
