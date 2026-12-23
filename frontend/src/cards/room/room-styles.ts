/**
 * Scoped styles for `custom:meltem-room-card`.
 *
 * Uses `MV_TOKENS` and container queries (`@container`) so both `compact`
 * overview tiles and `full` detail cards stay crisp down to 360px with zero
 * horizontal overflow.
 */

import { css } from "lit";

export const ROOM_CARD_STYLES = css`
  .mv-room-header-main {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1 1 auto;
  }

  .mv-room-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mv-room-title-btn {
    appearance: none;
    padding: 2px 6px;
    margin-inline: -6px;
    border-radius: var(--mv-radius-s);
    border: none;
    background: transparent;
    font-family: inherit;
    text-align: start;
    cursor: pointer;
    transition: background-color 0.15s ease, color 0.15s ease;
  }

  .mv-room-title-btn:hover {
    background: var(--mv-hover-bg);
    color: var(--primary-text-color);
  }

  .mv-room-profile {
    color: var(--secondary-text-color);
    white-space: nowrap;
    flex-shrink: 0;
  }

  .mv-room-header-end {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    margin-inline-start: auto;
  }

  .mv-nav-btn {
    width: 34px;
    height: 34px;
    border-radius: var(--mv-radius-m, 10px);
  }

  :host(:dir(rtl)) .mv-nav-btn ha-icon {
    transform: scaleX(-1);
  }

  .mv-hero-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: nowrap;
    min-height: 36px;
  }

  .mv-hero-readout {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    flex-wrap: wrap;
  }

  .mv-hero-primary {
    display: inline-flex;
    align-items: baseline;
    gap: 5px;
    white-space: nowrap;
  }

  .mv-hero-value {
    font-size: 1.55rem;
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: -0.02em;
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .mv-hero-value.is-muted {
    font-size: var(--mv-font-l);
    color: var(--secondary-text-color);
  }

  .mv-hero-unit {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.15;
    color: var(--secondary-text-color);
  }

  .mv-hero-actual {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.2;
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .mv-hero-write-chip {
    min-width: 0;
    max-width: 100%;
    white-space: nowrap;
  }

  .mv-hero-write-label {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .mv-balance-chip,
  .mv-balance-apply-btn {
    white-space: nowrap;
  }

  .mv-split-readout {
    display: inline-flex;
    align-items: baseline;
    gap: 5px;
    flex-wrap: nowrap;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  .mv-supply-val,
  .mv-extract-val {
    display: inline-flex;
    align-items: baseline;
    gap: 2px;
    font-size: 1.5rem;
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: -0.02em;
    color: var(--primary-text-color);
  }

  .mv-supply-arrow,
  .mv-extract-arrow {
    font-size: 0.82em;
    line-height: 1;
  }

  .mv-supply-arrow {
    color: var(--mv-supply-color);
  }

  .mv-extract-arrow {
    color: color-mix(in srgb, var(--mv-extract-color) 75%, var(--primary-text-color));
  }

  .mv-hero-sep {
    font-size: 1.15rem;
    line-height: 1.15;
    color: var(--secondary-text-color);
    font-weight: 500;
  }

  .mv-hero-actions {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  .mv-link-toggle {
    flex-wrap: nowrap;
  }

  .mv-link-seg-btn {
    min-width: 30px;
    min-height: 30px;
    padding-inline: 7px;
    --mdc-icon-size: 16px;
  }

  .mv-link-seg-btn ha-icon {
    transform: none;
  }

  .mv-power-btn.is-on {
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 48%, transparent);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 12%, transparent);
    color: var(--primary-text-color);
  }

  .mv-power-btn.is-on ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-status-strip {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .mv-pending-pulse {
    animation: mv-pulse 1.4s ease-in-out infinite;
  }

  .mv-slider-group {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .mv-coupled-slider {
    --mv-slider-height: 60px;
    --mv-thumb-width: 18px;
    --mv-thumb-height: 32px;
    --mv-thumb-radius: 6px;
  }

  .mv-slider-group.is-split {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: start;
    gap: 4px 8px;
  }

  .mv-split-slider-row {
    display: contents;
  }

  .mv-split-slider {
    --mv-slider-height: 28px;
    --mv-track-radius: 8px;
    --mv-thumb-width: 14px;
    --mv-thumb-height: 18px;
    --mv-thumb-radius: 5px;
  }

  .mv-split-slider-label {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 28px;
    padding-top: 2px;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.2;
    color: var(--primary-text-color);
    white-space: nowrap;
    --mdc-icon-size: 14px;
  }

  .mv-split-slider-label ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    line-height: 1;
    transform: translateY(-1px);
    flex-shrink: 0;
  }

  .mv-split-slider-label.is-supply ha-icon {
    color: var(--mv-supply-color);
  }

  .mv-split-slider-label.is-extract ha-icon {
    color: color-mix(in srgb, var(--mv-extract-color) 84%, var(--primary-text-color));
  }

  .mv-split-slider-val {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    height: 28px;
    padding-top: 2px;
    min-width: 2.3ch;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.2;
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  @media (pointer: coarse) {
    .mv-slider-group.is-split {
      gap: 8px 8px;
    }

    .mv-split-slider {
      --mv-slider-height: 32px;
      --mv-thumb-width: 16px;
      --mv-thumb-height: 20px;
    }

    .mv-split-slider-label,
    .mv-split-slider-val {
      height: 32px;
    }
  }

  .mv-room-toolbar {
    display: flex;
    flex-direction: column;
    gap: var(--mv-stack-gap, 12px);
  }

  .mv-controls-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .mv-preset-segmented .mv-seg-btn {
    padding-inline: 9px;
  }

  .mv-sensor-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px 10px;
    flex-wrap: wrap;
  }

  .mv-sensor-row .mv-segmented {
    flex: 0 1 auto;
  }

  .mv-sensor-toggle {
    min-height: 36px;
    border-radius: var(--mv-radius-m, 10px);
  }

  .mv-sensor-toggle.is-active,
  .mv-sensor-segmented .mv-seg-btn.is-active {
    border-color: color-mix(in srgb, var(--info-color, #0288d1) 55%, transparent);
    background: color-mix(in srgb, var(--info-color, #0288d1) 14%, transparent);
    color: var(--primary-text-color);
    box-shadow: none;
  }

  .mv-sensor-toggle.is-active ha-icon,
  .mv-sensor-segmented .mv-seg-btn.is-active ha-icon {
    color: var(--mv-supply-color);
  }

  .mv-sensor-segmented .mv-seg-btn {
    padding-inline: 8px;
  }

  .mv-control-label {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--secondary-text-color);
  }

  .mv-intensive-btn {
    min-height: 36px;
    flex-shrink: 0;
  }

  .mv-intensive-btn.is-active {
    border-color: color-mix(in srgb, var(--mv-intensive-color) 65%, transparent);
    background: color-mix(in srgb, var(--mv-intensive-color) 18%, transparent);
    color: var(--primary-text-color);
  }

  .mv-intensive-btn.is-active ha-icon {
    color: var(--mv-intensive-color);
  }

  .mv-kpi-row {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-top: var(--mv-stack-gap, 12px);
    border-top: 1px solid var(--mv-divider);
  }

  .mv-kpi-row.is-inline-footer {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 12px;
  }

  .mv-metrics-grid {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    margin-inline: -6px;
    margin-block: -2px;
  }

  .mv-metric-item {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 28px;
    margin: 0;
    padding: 3px 6px;
    border-radius: var(--mv-radius-s);
    border: 1px solid transparent;
    background: transparent;
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    line-height: 1.2;
    --mdc-icon-size: 14px;
    transition: background-color 0.15s ease, border-color 0.15s ease;
  }

  button.mv-metric-item {
    cursor: pointer;
  }

  button.mv-metric-item:hover:not(:disabled) {
    background: var(--mv-hover-bg);
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 35%, transparent);
  }

  button.mv-metric-item:active:not(:disabled) {
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 14%, transparent);
  }

  .mv-metric-item ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    line-height: 1;
    color: var(--secondary-text-color);
    flex-shrink: 0;
  }

  .mv-metric-item.is-ok ha-icon {
    color: var(--mv-recovery-color);
  }

  .mv-metric-item.is-warn {
    padding: 4px 8px 2px;
    margin-inline: 4px;
    border-radius: var(--mv-radius-pill);
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 13%, transparent);
    border-color: color-mix(in srgb, var(--warning-color, #f59e0b) 42%, transparent);
  }

  .mv-metric-item.is-warn ha-icon {
    color: var(--mv-warn-accent);
    transform: translateY(-1px);
  }

  .mv-metric-item.is-error {
    padding: 4px 8px 2px;
    margin-inline: 4px;
    border-radius: var(--mv-radius-pill);
    background: color-mix(in srgb, var(--error-color, #e53935) 13%, transparent);
    border-color: color-mix(in srgb, var(--error-color, #e53935) 44%, transparent);
  }

  .mv-metric-item.is-error ha-icon {
    color: var(--error-color, #e53935);
    transform: translateY(-1px);
  }

  .mv-callouts-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .mv-kpi-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .mv-kpi-chip-label {
    color: var(--secondary-text-color);
    font-weight: 500;
  }

  .mv-kpi-chip-val {
    color: var(--primary-text-color);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .mv-dehum-wrap {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }

  .mv-alert-btn {
    width: 100%;
    text-align: start;
    font-family: inherit;
    cursor: pointer;
  }

  .mv-room-card.is-compact .mv-room-profile {
    display: none;
  }

  .mv-room-card.is-compact .mv-hero-value,
  .mv-room-card.is-compact .mv-supply-val,
  .mv-room-card.is-compact .mv-extract-val {
    font-size: 1.35rem;
  }

  .mv-room-card.is-compact .mv-split-readout {
    gap: 5px;
  }

  .mv-room-card.is-compact {
    --mv-stack-gap: 10px;
  }

  @container (min-width: 740px) {
    .mv-room-toolbar {
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px 16px;
    }

    .mv-room-toolbar .mv-controls-row {
      justify-content: flex-start;
    }

    .mv-room-toolbar .mv-sensor-row {
      justify-content: flex-end;
      margin-inline-start: auto;
    }

    .mv-kpi-row {
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 6px 14px;
    }
  }

  @container (max-width: 420px) {
    .mv-hero-readout.is-split .mv-hero-write-label {
      display: none;
    }

    .mv-hero-readout.is-split .mv-hero-write-chip {
      padding-inline: 6px;
    }
  }

  @container (max-width: 340px) {
    .mv-hero-row {
      flex-wrap: wrap;
    }
  }

  @container (max-width: 380px) {
    .mv-room-profile {
      display: none;
    }

    .mv-hero-value,
    .mv-supply-val,
    .mv-extract-val {
      font-size: 1.35rem;
    }

    .mv-preset-segmented .mv-seg-btn,
    .mv-sensor-segmented .mv-seg-btn {
      padding-inline: 7px;
      gap: 4px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-pending-pulse {
      animation: none;
    }

    .mv-room-title-btn,
    .mv-metric-item {
      transition: none;
    }
  }
`;
