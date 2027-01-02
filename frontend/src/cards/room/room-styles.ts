/**
 * Scoped Material 3 styles for `custom:meltem-room-card`.
 *
 * Uses `MV_TOKENS` and container queries (`@container`) so `full`, `compact`,
 * and native-HA `tile` layouts stay crisp from 2-up tiles (~220px) and 320px
 * mobile through 1280px desktop with zero horizontal overflow or layout shift.
 */

import { css } from "lit";

export const ROOM_CARD_STYLES = css`
  :host {
    height: 100%;
    --mv-extract-color: #c2416b;
    --mv-extract-accent: color-mix(
      in oklab,
      var(--mv-extract-color) 68%,
      var(--primary-text-color, #212121)
    );
  }

  :host(:has(.mv-menu-panel)) {
    position: relative;
    z-index: 30;
  }

  .mv-room-card {
    box-sizing: border-box;
    height: 100%;
    display: flex;
    flex-direction: column;
  }

  .mv-room-card > .mv-stack {
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
  }

  .mv-room-card .mv-kpi-row,
  .mv-room-card.is-tile .mv-tile-kpis {
    margin-block-start: auto;
  }

  .mv-room-card > .mv-card-header {
    flex-wrap: nowrap;
    gap: 8px;
  }

  .mv-room-header-main {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    flex: 1 1 0;
  }

  .mv-room-icon-badge {
    --mdc-icon-size: 22px;
  }

  .mv-fan-rotor {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    line-height: 1;
    transform-origin: center;
  }

  .mv-room-title-block {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 1px;
    min-width: 0;
    flex: 1 1 0;
  }

  .mv-room-heading {
    display: flex;
    align-items: center;
    min-width: 0;
    max-width: 100%;
    flex-wrap: nowrap;
    gap: 0;
  }

  .mv-room-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mv-room-title-btn,
  .mv-room-title-link {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 2px;
    min-width: 0;
    max-width: 100%;
    min-height: 28px;
    margin: 0;
    margin-inline: -6px;
    padding: 2px 6px;
    border-radius: var(--mv-radius-s);
    border: none;
    background: transparent;
    color: inherit;
    font-family: inherit;
    font-size: inherit;
    font-weight: inherit;
    line-height: inherit;
    text-align: start;
    text-decoration: none;
    cursor: pointer;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-room-title-btn:hover:not(:disabled),
  .mv-room-title-link:hover {
    background: var(--mv-state-hover);
    color: var(--primary-text-color, #212121);
  }

  .mv-room-title-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    --mdc-icon-size: 16px;
    line-height: 1;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
    transition: color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-room-title-link:hover .mv-room-title-chevron {
    color: var(--primary-text-color, #212121);
  }

  .mv-room-profile {
    display: block;
    font-size: var(--mv-font-s);
    font-weight: 500;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mv-room-header-end {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    margin-inline-start: auto;
  }

  .mv-room-settings-btn {
    text-decoration: none;
  }

  .mv-room-status-chip {
    min-height: 28px;
    max-width: 160px;
    justify-content: flex-start;
    white-space: nowrap;
    overflow: hidden;
  }

  .mv-room-status-chip > span {
    display: block;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-box: normal;
  }

  .mv-mode-menu-anchor {
    width: 100%;
    min-width: 0;
  }

  .mv-mode-trigger {
    width: 100%;
    min-width: 0;
    min-height: 36px;
    padding-inline: 12px 10px;
    justify-content: space-between;
    gap: 6px;
    font-size: var(--mv-font-m);
  }

  .mv-mode-trigger.is-open {
    background: var(--mv-surface-tonal-hover);
  }

  .mv-mode-trigger.is-active.is-open {
    background: var(--mv-active-fill-hover);
  }

  .mv-mode-trigger-main {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    overflow: hidden;
  }

  .mv-mode-trigger-meta {
    font-size: var(--mv-font-s);
    font-weight: 500;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .mv-mode-trigger-end {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex-shrink: 0;
  }

  .mv-mode-schedule-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    --mdc-icon-size: 15px;
    line-height: 1;
    color: var(--mv-primary-accent);
    flex-shrink: 0;
  }

  .mv-mode-schedule-badge ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-mode-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    --mdc-icon-size: 16px;
    line-height: 1;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
    transition: transform var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .mv-mode-chevron.is-open {
    transform: rotate(180deg);
  }

  .mv-mode-menu {
    min-width: max(248px, 100%);
  }

  .mv-room-menu-heading {
    padding: 5px 10px 3px;
    font-size: var(--mv-font-s);
    font-weight: 700;
    line-height: 1.2;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--mv-subtle-muted);
    user-select: none;
  }

  .mv-mode-menu .mv-menu-item[aria-checked="true"]::after {
    content: "✓";
    content: "✓" / "";
    margin-inline-start: auto;
    padding-inline-start: 8px;
    color: var(--mv-primary-accent);
    font-weight: 700;
    line-height: 1;
  }

  .mv-mode-menu .mv-menu-item:has(.mv-menu-item-meta)[aria-checked="true"]::after {
    margin-inline-start: 6px;
    padding-inline-start: 0;
  }

  .mv-schedule-menu-item .mv-menu-item-meta {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 22px;
    padding: 2px 9px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-tonal);
    font-weight: 600;
    line-height: 1;
    text-box: normal;
  }

  .mv-schedule-menu-item[aria-checked="true"] .mv-menu-item-meta {
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 18%, var(--mv-surface-card));
    color: var(--mv-primary-accent);
  }

  .mv-room-menu-footer-link {
    justify-content: space-between;
    color: var(--mv-primary-ink);
    font-size: var(--mv-font-s);
    font-weight: 600;
    text-decoration: none;
    --mdc-icon-size: 16px;
  }

  .mv-room-menu-footer-link ha-icon {
    color: var(--mv-primary-ink);
  }

  :host(:dir(rtl)) .mv-room-menu-footer-link ha-icon {
    transform: scaleX(-1);
  }

  .mv-airflow-block {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .mv-hero-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 28px;
    min-width: 0;
  }

  .mv-hero-readout {
    display: inline-flex;
    align-items: baseline;
    margin-inline-start: auto;
    min-width: 0;
    flex-shrink: 0;
    white-space: nowrap;
  }

  .mv-hero-status-slot {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 6px;
    flex: 1 1 auto;
    min-width: 0;
    padding: 3px;
    margin: -3px;
    overflow: hidden;
  }

  .mv-hero-label {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }

  .mv-hero-end {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .mv-hero-primary {
    display: inline-flex;
    align-items: baseline;
    gap: 5px;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .mv-hero-value {
    font-size: var(--mv-font-hero, 1.5rem);
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: -0.02em;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
  }

  .mv-hero-value.is-muted {
    font-size: var(--mv-font-xl);
    color: var(--mv-subtle-muted);
  }

  .mv-hero-unit {
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.15;
    color: var(--mv-subtle-muted);
  }

  .mv-hero-write-chip {
    min-width: 0;
    max-width: 100%;
    white-space: nowrap;
    flex-shrink: 1;
  }

  .mv-hero-write-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-box: normal;
  }

  .mv-balance-chip,
  .mv-balance-apply-btn {
    white-space: nowrap;
  }

  .mv-balance-chip.is-dragging {
    color: var(--mv-subtle-muted);
    box-shadow: inset 0 0 0 1px var(--mv-border-strong);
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

  .mv-split-nums {
    display: inline-flex;
    align-items: baseline;
    gap: 4px;
    white-space: nowrap;
  }

  .mv-supply-val,
  .mv-extract-val {
    display: inline-flex;
    align-items: baseline;
    gap: 2px;
    font-size: var(--mv-font-hero, 1.5rem);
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
    color: var(--mv-subtle-muted);
    font-weight: 500;
  }

  .mv-power-btn.is-on {
    background: var(--mv-fan-badge-bg);
    color: var(--mv-fan-accent);
    box-shadow: inset 0 0 0 1.5px var(--mv-fan-accent);
  }

  .mv-power-btn.is-on:hover:not(:disabled) {
    background: color-mix(in srgb, var(--mv-fan-color) 24%, var(--mv-surface-card));
    color: var(--mv-fan-accent);
  }

  .mv-status-strip {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .mv-write-issue-row {
    width: 100%;
    align-items: center;
  }

  .mv-write-retry-btn {
    margin-inline-start: auto;
  }

  .mv-frost-lock-chip {
    max-width: 100%;
    line-height: var(--mv-lh-tight);
    text-align: start;
    padding-block: 5px;
  }

  .mv-slider-section {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .mv-slider-group {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: stretch;
    gap: 6px;
  }

  .mv-slider-rows {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: 6px 8px;
    min-width: 0;
  }

  .mv-split-slider-row {
    display: contents;
  }

  .mv-split-slider {
    --mv-slider-height: 30px;
    --mv-track-radius: var(--mv-radius-s);
    --mv-extract-color: #c2416b;
    --mv-slider-fill-extract: color-mix(in oklab, #c2416b 88%, #ffd6e4);
  }

  @supports (color: oklab(from white l a b)) {
    .mv-split-slider {
      --mv-slider-fill-extract: oklab(
        from #c2416b clamp(0.61, l, 0.63) calc(a * 0.9) calc(b * 0.9)
      );
    }
  }

  /* Keep hover feedback focused on the circular link node and bracket arms instead of a rectangular box. */
  .mv-coupling-bracket:hover:where(:not(:disabled):not(.is-locked)) {
    background: transparent;
  }

  .mv-coupling-bracket:hover:where(:not(:disabled):not(.is-locked)) .mv-coupling-arm {
    stroke-opacity: 1;
  }

  .mv-coupling-bracket-node {
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      border-color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard),
      transform var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-coupling-bracket:hover:where(:not(:disabled):not(.is-locked)) .mv-coupling-bracket-node {
    box-shadow: 0 0 0 4px var(--mv-state-hover);
    transform: scale(1.08);
  }

  .mv-coupling-bracket.is-linked:hover:where(:not(:disabled):not(.is-locked))
    .mv-coupling-bracket-node {
    box-shadow: 0 0 0 4px var(--mv-active-fill);
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-coupling-bracket-node {
      transition: none;
    }

    .mv-coupling-bracket:hover:where(:not(:disabled):not(.is-locked)) .mv-coupling-bracket-node {
      transform: none;
    }
  }

  .mv-split-slider-label {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.2;
    color: var(--primary-text-color, #212121);
    white-space: nowrap;
    --mdc-icon-size: 20px;
  }

  .mv-split-slider-label ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    line-height: 1;
    flex-shrink: 0;
  }

  .mv-split-slider-label.is-supply ha-icon {
    color: var(--mv-supply-accent);
  }

  .mv-split-slider-label.is-extract ha-icon {
    color: var(--mv-extract-accent);
  }

  :host(:dir(rtl))
    ha-icon:is([icon="mdi:home-import-outline"], [icon="mdi:home-export-outline"]) {
    transform: scaleX(-1);
  }

  .mv-measured-note {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: var(--mv-font-s);
    font-weight: 500;
    line-height: 1.3;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .mv-measured-note mv-tooltip {
    margin-inline-start: 2px;
    flex-shrink: 0;
  }

  @media (pointer: coarse) {
    .mv-mode-trigger,
    .mv-intensive-btn {
      min-height: 44px;
    }

    .mv-slider-rows {
      gap: 8px 8px;
    }

    .mv-split-slider {
      --mv-slider-height: 36px;
    }

    .mv-split-slider-label {
      height: 36px;
    }
  }

  .mv-room-toolbar {
    display: flex;
    flex-direction: column;
    gap: var(--mv-stack-gap, 12px);
  }

  .mv-controls-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 8px;
    align-items: center;
  }

  .mv-controls-row.is-menu-only {
    grid-template-columns: minmax(0, 1fr);
  }

  .mv-controls-row.is-single-control {
    grid-template-columns: minmax(0, auto);
    justify-content: start;
  }

  .mv-intensive-btn {
    min-height: 36px;
    padding: 6px 14px;
    gap: 6px;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .mv-intensive-btn ha-icon {
    color: var(--mv-intensive-accent);
  }

  .mv-intensive-btn.is-active {
    background: var(--mv-tint-intensive);
    box-shadow: inset 0 0 0 1.5px var(--mv-intensive-accent);
    color: var(--primary-text-color, #212121);
  }

  .mv-intensive-btn.is-active:hover:not(:disabled) {
    background: color-mix(in srgb, var(--mv-intensive-color, #e64a19) 22%, var(--mv-surface-card));
  }

  .mv-intensive-btn.is-active ha-icon {
    color: var(--mv-intensive-accent);
  }

  .mv-kpi-row {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-top: var(--mv-stack-gap, 12px);
    border-top: 1px solid var(--mv-divider);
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
    border: none;
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-s);
    line-height: 1.2;
    --mdc-icon-size: 14px;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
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
    background: var(--mv-state-hover);
  }

  .mv-metric-item:active:where(button:not(:disabled)) {
    background: var(--mv-state-pressed);
  }

  .mv-metric-item ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    line-height: 1;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .mv-metric-item.is-ok ha-icon {
    color: var(--mv-recovery-accent);
  }

  .mv-metric-item.is-warn {
    padding: 3px 8px;
    margin-inline: 2px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-tint-warn);
  }

  .mv-metric-item.is-warn ha-icon {
    color: var(--mv-warn-accent);
  }

  .mv-metric-item.is-error {
    padding: 3px 8px;
    margin-inline: 2px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-tint-error);
  }

  .mv-metric-item.is-error ha-icon {
    color: var(--mv-error-accent);
  }

  .mv-metric-item.is-muted {
    padding: 3px 8px;
    margin-inline: 2px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-tonal);
    color: var(--mv-subtle-muted);
  }

  .mv-metric-item.is-muted .mv-kpi-chip-val,
  .mv-chip.is-muted .mv-kpi-chip-val {
    color: var(--mv-subtle-muted);
    font-weight: 600;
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

  .mv-kpi-chip-sub {
    color: var(--mv-subtle-muted);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }

  .mv-kpi-row .mv-chip,
  .mv-kpi-row .mv-chip-main {
    min-height: 28px;
  }

  .mv-kpi-row .mv-chip.is-stopped .mv-chip-main {
    min-height: 26px;
  }

  .mv-metrics-grid .mv-dehum-wrap,
  .mv-metrics-grid .mv-mold-risk-wrap {
    margin-inline: 2px;
  }

  .mv-mold-risk-chip.is-stopped {
    border: 1px dashed var(--mv-warn-accent);
    background: var(--mv-tint-warn);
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

  /* Native-HA Material 3 tile layout (layout: "tile"): ~120–145px tall, 3 compact rows. */
  .mv-room-card.is-tile {
    padding: 12px;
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
    flex: 1 1 0;
    overflow: hidden;
  }

  .mv-tile-main-btn {
    appearance: none;
    box-sizing: border-box;
    padding: 2px 6px;
    margin: -2px -6px;
    border: none;
    border-radius: var(--mv-radius-m);
    background: transparent;
    color: inherit;
    font-family: inherit;
    text-align: start;
    cursor: pointer;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-tile-main-btn:hover:not(:disabled) {
    background: var(--mv-state-hover);
  }

  .mv-tile-icon {
    --mdc-icon-size: 20px;
  }

  .mv-tile-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1 1 0;
    overflow: hidden;
  }

  .mv-tile-name {
    font-size: var(--mv-font-l);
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
    max-width: 100%;
    min-height: 22px;
    flex-wrap: nowrap;
    overflow: hidden;
  }

  .mv-tile-flow {
    display: inline-flex;
    align-items: baseline;
    gap: 3px;
    font-size: var(--mv-font-m);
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
    font-size: var(--mv-font-s);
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
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-box: normal;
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
    padding: 0 7px;
    border-radius: var(--mv-radius-pill);
    border: none;
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    line-height: 1;
    --mdc-icon-size: 15px;
    flex-shrink: 0;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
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
    --mv-tile-alert-icon: var(--mv-error-accent);
    background: var(--mv-tint-error);
  }

  .mv-tile-alert.is-warn {
    --mv-tile-alert-color: var(--warning-color, #ffa600);
    --mv-tile-alert-icon: var(--mv-warn-accent);
    background: var(--mv-tint-warn);
  }

  .mv-tile-alert.is-info {
    --mv-tile-alert-color: var(--info-color, #0288d1);
    --mv-tile-alert-icon: var(--mv-supply-accent);
    background: var(--mv-tint-info);
  }

  button.mv-tile-alert:hover:not(:disabled) {
    background: color-mix(in srgb, var(--mv-tile-alert-color) 22%, var(--mv-surface-card));
  }

  .mv-tile-alert-count {
    font-size: var(--mv-font-s);
    font-weight: 700;
    line-height: 1;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
  }

  .mv-tile-power {
    width: 36px;
    height: 36px;
    border-radius: 50%;
    --mdc-icon-size: 18px;
  }

  .mv-tile-slider {
    --mv-slider-height: 34px;
    --mv-track-radius: var(--mv-radius-m);
  }

  .mv-tile-kpis {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 2px 8px;
    padding-top: 6px;
    margin-inline: -5px;
    border-top: 1px solid var(--mv-divider);
  }

  .mv-tile-kpi-item {
    min-height: 26px;
    padding: 2px 5px;
    gap: 3px;
  }

  .mv-tile-kpi-item.is-warn,
  .mv-tile-kpi-item.is-error {
    padding: 2px 7px;
    margin-inline: 2px;
  }

  @container (max-width: 290px) {
    .mv-room-card.is-tile .mv-tile-icon {
      width: 32px;
      height: 32px;
      --mdc-icon-size: 18px;
    }

    .mv-room-card.is-tile .mv-tile-main {
      gap: 8px;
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

  @container (max-width: 220px) {
    .mv-room-card.is-tile {
      padding: 10px;
      --mv-stack-gap: 6px;
    }

    .mv-room-card.is-tile .mv-tile-row {
      align-items: flex-start;
      gap: 6px;
    }

    .mv-room-card.is-tile .mv-tile-main {
      gap: 6px;
    }

    .mv-room-card.is-tile .mv-tile-main-btn {
      padding: 2px 4px;
      margin: -2px -4px;
    }

    .mv-room-card.is-tile .mv-tile-icon {
      width: 24px;
      height: 24px;
      --mdc-icon-size: 15px;
      margin-top: 2px;
    }

    .mv-room-card.is-tile .mv-tile-name {
      font-size: var(--mv-font-m);
    }

    .mv-room-card.is-tile .mv-tile-flow {
      font-size: var(--mv-font-s);
      gap: 2px;
    }

    .mv-room-card.is-tile .mv-split-nums {
      gap: 2px;
    }

    .mv-room-card.is-tile .mv-tile-mode-chip:not(.is-write) {
      display: none;
    }

    .mv-room-card.is-tile .mv-tile-actions {
      flex-direction: column-reverse;
      align-items: flex-end;
      gap: 4px;
    }

    .mv-room-card.is-tile .mv-tile-power {
      width: 30px;
      height: 30px;
      --mdc-icon-size: 16px;
    }

    .mv-room-card.is-tile .mv-tile-alert {
      min-width: 24px;
      height: 24px;
      padding: 0 5px;
      --mdc-icon-size: 13px;
    }

    .mv-room-card.is-tile .mv-tile-alert ha-icon {
      width: 13px;
      height: 13px;
    }
  }

  @container (min-width: 740px) {
    .mv-kpi-row {
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 6px 14px;
    }
  }

  @container (max-width: 379px) {
    .mv-hero-value,
    .mv-supply-val,
    .mv-extract-val {
      font-size: 1.35rem;
    }

    .mv-room-status-chip {
      max-width: 128px;
    }

    .mv-intensive-btn {
      padding-inline: 11px;
    }
  }

  @container (max-width: 340px) {
    .mv-room-card:not(.is-tile) {
      padding: 12px;
    }

    .mv-hero-row {
      flex-wrap: wrap;
      row-gap: 4px;
    }

    .mv-slider-group {
      gap: 4px;
    }

    .mv-slider-rows {
      gap: 6px 6px;
    }

    .mv-split-slider-label {
      gap: 4px;
      font-size: var(--mv-font-s);
      --mdc-icon-size: 16px;
    }

    .mv-split-slider-label ha-icon {
      width: 16px;
      height: 16px;
    }
  }

  @container (max-width: 332px) {
    .mv-hero-status-slot.is-split .mv-hero-write-label {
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

    .mv-hero-status-slot.is-split .mv-hero-write-chip {
      padding-inline: 6px;
    }

    .mv-mode-trigger-meta {
      display: none;
    }
  }

  @container (max-width: 300px) {
    .mv-room-card > .mv-card-header {
      flex-wrap: wrap;
      row-gap: 6px;
    }

    .mv-room-header-main {
      flex: 1 1 160px;
    }

    .mv-room-header-end {
      flex-wrap: wrap;
    }
  }

  @media (forced-colors: active) {
    .mv-intensive-btn.is-active,
    .mv-power-btn.is-on {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
      border: 1px solid Highlight;
      box-shadow: none;
    }

    .mv-intensive-btn.is-active ha-icon,
    .mv-power-btn.is-on ha-icon,
    .mv-mode-trigger.is-active .mv-mode-trigger-meta,
    .mv-mode-trigger.is-active .mv-mode-chevron,
    .mv-mode-trigger.is-active .mv-mode-schedule-badge ha-icon,
    .mv-mode-menu .mv-menu-item[aria-checked="true"]::after {
      color: HighlightText;
    }

    .mv-schedule-menu-item[aria-checked="true"] .mv-menu-item-meta {
      background: transparent;
      color: HighlightText;
    }

    .mv-intensive-btn.is-active:disabled,
    .mv-power-btn.is-on:disabled {
      forced-color-adjust: auto;
      background: ButtonFace;
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }

    .mv-intensive-btn.is-active:disabled ha-icon,
    .mv-power-btn.is-on:disabled ha-icon {
      color: GrayText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-room-title-btn,
    .mv-room-title-link,
    .mv-room-title-chevron,
    .mv-mode-chevron,
    .mv-tile-main-btn,
    .mv-tile-alert,
    .mv-metric-item {
      transition: none;
    }
  }
`;
