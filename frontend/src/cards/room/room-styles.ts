/**
 * Scoped styles for `custom:meltem-room-card`.
 *
 * Uses `MV_TOKENS` and container queries (`@container`) so `full`, `compact`,
 * and native-HA `tile` layouts stay crisp from 2-up tiles (~220px) and 360px
 * mobile through 1280px desktop with zero horizontal overflow.
 */

import { css } from "lit";

export const ROOM_CARD_STYLES = css`
  .mv-room-card > .mv-card-header {
    flex-wrap: nowrap;
  }

  .mv-room-header-main {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1 1 0;
  }

  .mv-room-header-main .mv-card-title {
    flex-wrap: nowrap;
  }

  .mv-room-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mv-room-title-btn {
    appearance: none;
    box-sizing: border-box;
    min-height: 28px;
    padding: 2px 6px;
    margin-inline: -6px;
    border-radius: var(--mv-radius-s);
    border: none;
    background: transparent;
    font-family: inherit;
    text-align: start;
    cursor: pointer;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-room-title-btn:hover:not(:disabled) {
    background: var(--mv-hover-bg);
    color: var(--primary-text-color, #212121);
  }

  .mv-room-profile {
    color: var(--mv-subtle-muted);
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
    box-sizing: border-box;
    display: flex;
    align-items: baseline;
    gap: 6px;
    min-width: 0;
    flex-wrap: nowrap;
    /* Preserve 4px breathing room inside overflow clip so :focus-visible rings on balance chips never clip. */
    padding: 4px;
    margin: -4px;
    overflow: hidden;
  }

  .mv-hero-readout .mv-chip {
    align-items: baseline;
  }

  .mv-hero-readout .mv-chip ha-icon {
    align-self: center;
  }

  .mv-hero-primary {
    display: inline-flex;
    align-items: baseline;
    gap: 5px;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .mv-hero-value {
    font-size: 1.55rem;
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: -0.02em;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
  }

  .mv-hero-value.is-muted {
    font-size: var(--mv-font-l);
    color: var(--secondary-text-color, #727272);
  }

  .mv-hero-unit {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.15;
    color: var(--secondary-text-color, #727272);
  }

  .mv-hero-write-chip {
    min-width: 0;
    max-width: 100%;
    white-space: nowrap;
    flex-shrink: 1;
  }

  .mv-hero-write-label {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .mv-balance-chip,
  .mv-balance-apply-btn {
    white-space: nowrap;
  }

  .mv-balance-chip.is-dragging {
    color: var(--mv-subtle-muted);
    border-style: dashed;
  }

  .mv-split-readout {
    display: inline-flex;
    align-items: baseline;
    gap: 5px;
    flex-wrap: nowrap;
    white-space: nowrap;
    flex-shrink: 0;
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
    color: var(--primary-text-color, #212121);
  }

  .mv-supply-arrow,
  .mv-extract-arrow {
    font-size: max(12px, 0.82em);
    line-height: 1;
  }

  .mv-supply-arrow {
    color: var(--mv-supply-accent);
  }

  .mv-extract-arrow {
    color: var(--mv-extract-accent);
  }

  .mv-hero-sep {
    font-size: 1.15rem;
    line-height: 1.15;
    color: var(--secondary-text-color, #727272);
    font-weight: 500;
  }

  .mv-hero-actions {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
    margin-inline-start: auto;
  }

  .mv-link-toggle.is-linked,
  .mv-power-btn.is-on {
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 48%, transparent);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 12%, transparent);
    color: var(--primary-text-color, #212121);
  }

  .mv-link-toggle.is-linked ha-icon,
  .mv-power-btn.is-on ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-status-strip {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .mv-slider-section {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .mv-slider-group {
    position: relative;
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: start;
    gap: 4px 8px;
    padding-inline-start: 10px;
  }

  .mv-slider-group.is-linked::before {
    content: "";
    position: absolute;
    inset-inline-start: 0;
    top: 13px;
    width: 4px;
    height: 34px;
    box-sizing: border-box;
    border-inline-start: 2px solid color-mix(in srgb, var(--mv-primary-accent) 62%, transparent);
    border-block-start: 2px solid color-mix(in srgb, var(--mv-primary-accent) 62%, transparent);
    border-block-end: 2px solid color-mix(in srgb, var(--mv-primary-accent) 62%, transparent);
    border-start-start-radius: 3px;
    border-end-start-radius: 3px;
    pointer-events: none;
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
    color: var(--primary-text-color, #212121);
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
    color: var(--mv-supply-accent);
  }

  .mv-split-slider-label.is-extract ha-icon {
    color: var(--mv-extract-accent);
  }

  .mv-split-slider-val {
    box-sizing: border-box;
    display: inline-flex;
    flex-direction: column;
    align-items: flex-end;
    justify-content: center;
    min-height: 28px;
    min-width: 2.3ch;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.2;
    color: var(--secondary-text-color, #727272);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .mv-split-slider-val.has-measured {
    line-height: 1.15;
  }

  .mv-slider-target-val {
    font-weight: 700;
    color: var(--primary-text-color, #212121);
  }

  .mv-slider-measured-val {
    font-size: var(--mv-font-xs);
    font-weight: 500;
    color: var(--mv-subtle-muted);
  }

  .mv-measured-note {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: var(--mv-font-xs);
    font-weight: 500;
    line-height: 1.3;
    color: var(--mv-subtle-muted);
    --mdc-icon-size: 14px;
  }

  .mv-measured-note ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    line-height: 1;
    color: var(--mv-primary-accent);
    flex-shrink: 0;
  }

  .mv-measured-note mv-tooltip {
    margin-inline-start: 2px;
    flex-shrink: 0;
  }

  @media (pointer: coarse) {
    .mv-slider-group {
      gap: 8px 8px;
    }

    .mv-slider-group.is-linked::before {
      top: 15px;
      height: 42px;
    }

    .mv-split-slider {
      --mv-slider-height: 32px;
      --mv-thumb-width: 16px;
      --mv-thumb-height: 20px;
    }

    .mv-split-slider-label {
      height: 32px;
    }

    .mv-split-slider-val {
      min-height: 32px;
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
    gap: 8px 10px;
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
    color: var(--primary-text-color, #212121);
    box-shadow: none;
  }

  .mv-sensor-toggle.is-active ha-icon,
  .mv-sensor-segmented .mv-seg-btn.is-active ha-icon {
    color: var(--mv-supply-accent);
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
    color: var(--secondary-text-color, #727272);
  }

  .mv-intensive-btn {
    min-height: 36px;
    flex-shrink: 0;
  }

  .mv-intensive-btn.is-active {
    border-color: color-mix(in srgb, var(--mv-intensive-color, #ef6c00) 65%, transparent);
    background: color-mix(in srgb, var(--mv-intensive-color, #ef6c00) 18%, transparent);
    color: var(--primary-text-color, #212121);
  }

  .mv-intensive-btn.is-active ha-icon {
    color: color-mix(
      in srgb,
      var(--mv-intensive-color, #ef6c00) 76%,
      var(--primary-text-color, #212121)
    );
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
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    line-height: 1.2;
    --mdc-icon-size: 14px;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      border-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  button.mv-metric-item {
    cursor: pointer;
  }

  button.mv-metric-item:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  /* Declared before .is-warn/.is-error at equal specificity so toned metric pills keep their status colors on hover. */
  .mv-metric-item:hover:where(button:not(:disabled)) {
    background: var(--mv-hover-bg);
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 35%, transparent);
  }

  .mv-metric-item:active:where(button:not(:disabled)) {
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 14%, transparent);
  }

  .mv-metric-item ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    line-height: 1;
    color: var(--secondary-text-color, #727272);
    flex-shrink: 0;
  }

  .mv-metric-item.is-ok ha-icon {
    color: var(--mv-recovery-accent);
  }

  .mv-metric-item.is-warn {
    padding: 4px 8px 2px;
    margin-inline: 4px;
    border-radius: var(--mv-radius-pill);
    background: color-mix(in srgb, var(--warning-color, #ffa600) 13%, transparent);
    border-color: color-mix(in srgb, var(--warning-color, #ffa600) 42%, transparent);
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
    color: var(--mv-subtle-muted);
    font-weight: 500;
  }

  .mv-kpi-chip-val {
    color: var(--primary-text-color, #212121);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .mv-dehum-wrap {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }

  .mv-card-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 10px;
    padding-top: 11px;
    margin-bottom: -3px;
    border-top: 1px solid var(--mv-divider);
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color, #727272);
  }

  .mv-room-card.is-compact .mv-room-profile {
    display: none;
  }

  .mv-room-card.is-compact .mv-hero-value,
  .mv-room-card.is-compact .mv-supply-val,
  .mv-room-card.is-compact .mv-extract-val {
    font-size: 1.35rem;
  }

  .mv-room-card.is-compact {
    --mv-stack-gap: 10px;
  }

  /* Native-HA tile layout (layout: "tile"): ~120–145px tall, 3 compact rows. */
  .mv-room-card.is-tile {
    padding: 10px 12px;
    --mv-stack-gap: 8px;
  }

  .mv-tile-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 38px;
  }

  .mv-tile-main {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    flex: 1 1 auto;
  }

  .mv-tile-main-btn {
    appearance: none;
    box-sizing: border-box;
    padding: 2px 6px;
    margin: -2px -6px;
    border: none;
    border-radius: var(--mv-radius-m, 10px);
    background: transparent;
    color: inherit;
    font-family: inherit;
    text-align: start;
    cursor: pointer;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-tile-main-btn:hover:not(:disabled) {
    background: var(--mv-hover-bg);
  }

  .mv-tile-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    flex-shrink: 0;
    --mdc-icon-size: 19px;
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 14%, transparent);
    color: var(--mv-primary-accent);
  }

  .mv-tile-icon ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 19px);
    height: var(--mdc-icon-size, 19px);
    line-height: 1;
  }

  .mv-room-card.is-tile.tone-blue .mv-tile-icon {
    background: color-mix(in srgb, var(--info-color, #0288d1) 15%, transparent);
    color: var(--mv-supply-accent);
  }

  .mv-room-card.is-tile.tone-amber .mv-tile-icon {
    background: color-mix(in srgb, var(--warning-color, #ffa600) 16%, transparent);
    color: var(--mv-warn-accent);
  }

  .mv-room-card.is-tile.tone-red .mv-tile-icon {
    background: color-mix(in srgb, var(--error-color, #e53935) 15%, transparent);
    color: var(--error-color, #e53935);
  }

  .mv-room-card.is-tile.tone-grey .mv-tile-icon {
    background: var(--mv-surface-subtle);
    color: var(--mv-subtle-muted);
  }

  .mv-tile-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1 1 auto;
  }

  .mv-tile-name {
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color, #212121);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mv-tile-sub {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    min-height: 22px;
    flex-wrap: nowrap;
  }

  .mv-tile-flow {
    display: inline-flex;
    align-items: baseline;
    gap: 3px;
    font-size: var(--mv-font-s);
    font-weight: 700;
    line-height: 1.2;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .mv-tile-flow.is-muted {
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  .mv-tile-split-num {
    display: inline-flex;
    align-items: baseline;
    gap: 1px;
  }

  .mv-tile-split-sep {
    color: var(--mv-subtle-muted);
    font-weight: 500;
  }

  .mv-tile-unit {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  .mv-tile-mode-chip {
    min-height: 20px;
    padding-inline: 7px;
    min-width: 0;
    white-space: nowrap;
    --mdc-icon-size: 13px;
  }

  .mv-tile-mode-chip.is-write {
    flex-shrink: 1;
  }

  .mv-tile-mode-label {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .mv-tile-actual {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.2;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }

  .mv-tile-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .mv-tile-alert {
    appearance: none;
    box-sizing: border-box;
    --mv-tile-alert-color: var(--info-color, #0288d1);
    --mv-tile-alert-icon: var(--mv-supply-accent);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 3px;
    min-width: 28px;
    height: 28px;
    margin: 0;
    padding: 0 6px;
    border-radius: var(--mv-radius-pill);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    line-height: 1;
    --mdc-icon-size: 15px;
    flex-shrink: 0;
    transition:
      border-color var(--mv-dur-normal) var(--mv-ease-standard),
      background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  button.mv-tile-alert {
    cursor: pointer;
  }

  button.mv-tile-alert:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .mv-tile-alert ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    line-height: 1;
    color: var(--mv-tile-alert-icon);
    flex-shrink: 0;
  }

  .mv-tile-alert.is-error {
    --mv-tile-alert-color: var(--error-color, #e53935);
    --mv-tile-alert-icon: var(--error-color, #e53935);
    background: color-mix(in srgb, var(--mv-tile-alert-color) 14%, transparent);
    border-color: color-mix(in srgb, var(--mv-tile-alert-color) 45%, transparent);
  }

  .mv-tile-alert.is-warn {
    --mv-tile-alert-color: var(--warning-color, #ffa600);
    --mv-tile-alert-icon: var(--mv-warn-accent);
    background: color-mix(in srgb, var(--mv-tile-alert-color) 15%, transparent);
    border-color: color-mix(in srgb, var(--mv-tile-alert-color) 45%, transparent);
  }

  .mv-tile-alert.is-info {
    --mv-tile-alert-color: var(--info-color, #0288d1);
    --mv-tile-alert-icon: var(--mv-supply-accent);
    background: color-mix(in srgb, var(--mv-tile-alert-color) 14%, transparent);
    border-color: color-mix(in srgb, var(--mv-tile-alert-color) 44%, transparent);
  }

  button.mv-tile-alert:hover:not(:disabled) {
    background: color-mix(in srgb, var(--mv-tile-alert-color) 21%, transparent);
    border-color: color-mix(in srgb, var(--mv-tile-alert-color) 68%, transparent);
  }

  .mv-tile-alert-count {
    font-size: var(--mv-font-xs);
    font-weight: 700;
    line-height: 1;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
  }

  .mv-tile-power {
    width: 34px;
    height: 34px;
    border-radius: 50%;
    --mdc-icon-size: 17px;
  }

  .mv-tile-slider {
    --mv-slider-height: 32px;
    --mv-track-radius: 9px;
    --mv-thumb-width: 14px;
    --mv-thumb-height: 20px;
    --mv-thumb-radius: 5px;
  }

  .mv-tile-kpis {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 2px 8px;
    padding-top: 6px;
    margin-inline: -5px;
    margin-bottom: -3px;
    border-top: 1px solid var(--mv-divider);
  }

  .mv-tile-kpi-item {
    min-height: 26px;
    padding: 2px 5px;
    gap: 3px;
  }

  .mv-tile-kpi-item.is-warn,
  .mv-tile-kpi-item.is-error {
    padding: 3px 7px 1px;
    margin-inline: 2px;
  }

  @container (max-width: 290px) {
    .mv-room-card.is-tile .mv-tile-icon {
      width: 32px;
      height: 32px;
      --mdc-icon-size: 17px;
    }

    .mv-room-card.is-tile .mv-tile-main {
      gap: 8px;
    }

    .mv-room-card.is-tile .mv-tile-actual {
      display: none;
    }

    .mv-room-card.is-tile .mv-tile-flow.is-split .mv-tile-unit {
      display: none;
    }

    .mv-room-card.is-tile .mv-tile-kpis {
      gap: 2px 4px;
    }
  }

  @container (max-width: 245px) {
    .mv-room-card.is-tile .mv-tile-mode-chip ha-icon {
      display: none;
    }

    .mv-room-card.is-tile .mv-tile-mode-chip {
      padding-inline: 6px;
    }
  }

  @container (max-width: 215px) {
    .mv-room-card.is-tile .mv-tile-mode-chip:not(.is-write) {
      display: none;
    }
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
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
      border: 0;
    }

    .mv-hero-readout.is-split .mv-hero-write-chip {
      padding-inline: 6px;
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
    .mv-room-title-btn,
    .mv-tile-main-btn,
    .mv-tile-alert,
    .mv-metric-item {
      transition: none;
    }
  }
`;
