/**
 * Card-local styles for `meltem-schedule-card` (Unified 24 h Weekly Timeline,
 * immediate detail pane, inline Add/Edit form, and sequential Copy panel).
 *
 * Uses `sc-*` classes paired with shared `MV_*_STYLES` primitives from
 * `tokens.ts`, meeting WCAG 2.2 AA contrast in Light & Dark HA themes,
 * 320px reflow, RTL (`dir="ltr"` pinned on 24 h tracks), reduced motion,
 * and Windows Forced Colors Mode.
 */

import { css } from "lit";

export const SCHEDULE_STYLES = css`
  ha-card {
    container-name: sc-schedule-card;
    overflow: visible;
  }

  .sc-status-notices {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .sc-conflict-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 12px;
    padding: 10px 12px;
    border-radius: var(--mv-radius-m);
    background: var(--mv-tint-warn);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mv-warn-accent) 45%, transparent);
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--primary-text-color, #212121);
  }

  .sc-conflict-text {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex: 1 1 200px;
    min-width: 0;
  }

  .sc-conflict-text ha-icon {
    color: var(--mv-warn-accent);
    flex-shrink: 0;
  }

  .sc-day-group {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .sc-day-group + .sc-day-group {
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px solid var(--mv-divider);
  }

  .sc-day-group-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: var(--mv-font-s);
    font-weight: 700;
    letter-spacing: 0.02em;
    text-transform: uppercase;
    color: var(--mv-subtle-muted);
    padding: 2px 0;
  }

  .sc-point-delete-confirm {
    box-sizing: border-box;
    flex: 1 0 100%;
    width: 100%;
    margin-top: 4px;
  }

  :host(:has(.sc-copy-panel, .sc-form-panel, .mv-confirm-bar)) {
    position: relative;
    z-index: 30;
  }

  .sc-actions-trailing {
    display: inline-flex;
    align-items: center;
    margin-inline-start: auto;
  }

  .sc-subtitle-footer {
    margin: 2px 0 0;
    padding-top: 10px;
    border-top: 1px solid var(--mv-divider);
  }

  .sc-subtitle {
    margin: -4px 0 0;
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .sc-header-trailing {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  .sc-master-label {
    font-size: var(--mv-font-m);
    font-weight: 600;
    color: var(--primary-text-color, #212121);
    white-space: nowrap;
  }

  .sc-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  .sc-popout-anchor {
    display: contents;
  }

  .sc-popout-anchor > .mv-confirm-bar {
    box-sizing: border-box;
    order: 10;
    flex: 1 0 100%;
    width: 100%;
    margin-top: 4px;
  }

  .sc-readonly-note {
    margin: 0;
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  /* -------------------------------------------------------------------------
     Unified 24h Weekly Timeline (role="tablist" vertical master-detail)
     ------------------------------------------------------------------------- */
  .sc-timeline-section {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .sc-timeline-section.is-inactive .sc-track,
  .sc-timeline-section.is-inactive .sc-legend-swatch {
    filter: saturate(0.22);
  }

  .sc-inactive-hint {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    padding: 6px 10px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-tonal);
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .sc-inactive-hint ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    --mdc-icon-size: 15px;
    line-height: 1;
    flex-shrink: 0;
    margin-top: 2px;
    color: var(--mv-subtle-muted);
  }

  .sc-axis-row {
    display: grid;
    grid-template-columns: 44px minmax(0, 1fr) 40px;
    align-items: center;
    gap: 8px;
    padding-inline: 8px;
    font-size: var(--mv-font-s);
    line-height: 1.2;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .sc-axis-ticks {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-width: 0;
  }

  .sc-axis-spacer {
    display: block;
  }

  .sc-day-list {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .sc-day-row {
    appearance: none;
    box-sizing: border-box;
    width: 100%;
    min-height: 40px;
    margin: 0;
    padding: 6px 8px;
    display: grid;
    grid-template-columns: 44px minmax(0, 1fr) 40px;
    align-items: center;
    gap: 8px;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    text-align: start;
    cursor: pointer;
    transition:
      background-color var(--mv-dur-fast) var(--mv-ease-standard),
      box-shadow var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .sc-day-row:hover {
    background: var(--mv-surface-tonal);
  }

  .sc-day-row[aria-selected="true"] {
    background: var(--mv-active-fill);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .sc-day-row[aria-selected="true"]:hover {
    background: var(--mv-active-fill-hover);
  }

  .sc-day-name-cell {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    font-size: var(--mv-font-s);
    font-weight: 700;
    line-height: 1.2;
  }

  .sc-today-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--mv-primary-accent);
    flex-shrink: 0;
  }

  /* Physical LTR 24h track so chronological 00 -> 24 progression holds in RTL locales. */
  .sc-track {
    box-sizing: border-box;
    position: relative;
    display: flex;
    align-items: stretch;
    width: 100%;
    height: 26px;
    border-radius: 7px;
    background: var(--mv-surface-recessed);
    overflow: hidden;
    min-width: 0;
  }

  .sc-now-line {
    position: absolute;
    top: -2px;
    bottom: -2px;
    width: 2px;
    transform: translateX(-1px);
    background: var(--primary-text-color, #212121);
    box-shadow: 0 0 0 1px var(--mv-surface-card);
    border-radius: 1px;
    pointer-events: none;
    z-index: 2;
  }

  .sc-seg {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    min-width: 3px;
    padding-inline: 2px;
    border-right: 1px solid var(--mv-surface-card);
    font-size: var(--mv-font-s);
    font-weight: 700;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    overflow: hidden;
    white-space: nowrap;
  }

  .sc-seg:last-child {
    border-right: none;
  }

  .sc-seg-off {
    background-color: var(--mv-surface-recessed);
    color: var(--mv-subtle-muted);
  }

  .sc-seg-low {
    background-color: color-mix(in srgb, var(--mv-supply-color) 24%, var(--mv-surface-card));
    color: var(--primary-text-color, #212121);
  }

  .sc-seg-medium {
    background-color: color-mix(
      in srgb,
      var(--primary-color, #03a9f4) 36%,
      var(--mv-surface-card)
    );
    color: var(--primary-text-color, #212121);
  }

  .sc-seg-high {
    background-color: var(--mv-primary-fill);
    color: #ffffff;
  }

  .sc-seg-manual {
    background-color: color-mix(
      in srgb,
      var(--success-color, #10b981) 30%,
      var(--mv-surface-card)
    );
    color: var(--primary-text-color, #212121);
  }

  .sc-seg-unbalanced {
    background-color: color-mix(in srgb, var(--mv-extract-color) 32%, var(--mv-surface-card));
    color: var(--primary-text-color, #212121);
  }

  .sc-seg-sensor {
    background-color: color-mix(in srgb, var(--mv-co2-color) 28%, var(--mv-surface-card));
    color: var(--primary-text-color, #212121);
  }

  /* Overnight carry-over rendered with diagonal stripe hatching (never low opacity). */
  .sc-seg.is-carryover {
    background-image: repeating-linear-gradient(
      -45deg,
      transparent 0 5px,
      color-mix(in srgb, var(--mv-surface-card) 42%, transparent) 5px 9px
    );
  }

  .sc-seg-high.is-carryover {
    background-image: repeating-linear-gradient(
      -45deg,
      transparent 0 5px,
      rgba(255, 255, 255, 0.24) 5px 9px
    );
  }

  .sc-day-count-cell {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    gap: 2px;
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .sc-day-row[aria-selected="true"] .sc-day-count-cell {
    color: var(--mv-primary-accent);
    font-weight: 700;
  }

  .sc-day-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    --mdc-icon-size: 15px;
    line-height: 1;
    flex-shrink: 0;
  }

  .sc-legend {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
    padding: 4px 8px 0;
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
  }

  .sc-legend-item {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    white-space: nowrap;
  }

  .sc-legend-swatch {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 3px;
    flex-shrink: 0;
  }

  .sc-legend-swatch.is-carryover {
    background-image: repeating-linear-gradient(
      -45deg,
      transparent 0 2px,
      color-mix(in srgb, var(--mv-surface-card) 68%, transparent) 2px 4px
    );
  }

  /* -------------------------------------------------------------------------
     Selected Day Detail Pane (role="tabpanel")
     ------------------------------------------------------------------------- */
  .sc-detail-pane {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-top: 12px;
    border-top: 1px solid var(--mv-divider);
    min-width: 0;
  }

  .sc-detail-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
  }

  .sc-detail-title-group {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
  }

  .sc-detail-heading {
    margin: 0;
    font-size: var(--mv-font-l);
    font-weight: 700;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
  }

  .sc-detail-count {
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .sc-detail-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  .sc-carryover-note {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .sc-carryover-note ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    --mdc-icon-size: 15px;
    line-height: 1;
    flex-shrink: 0;
    margin-top: 2px;
  }

  .sc-point-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 10px;
  }

  .sc-point-info {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1 1 160px;
  }

  .sc-point-swatch {
    width: 8px;
    height: 22px;
    border-radius: 4px;
    flex-shrink: 0;
  }

  .sc-point-time {
    font-size: var(--mv-font-l);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    color: var(--primary-text-color, #212121);
  }

  .sc-point-mode {
    font-size: var(--mv-font-m);
    font-weight: 500;
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .sc-point-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    margin-inline-start: auto;
  }

  .sc-point-del {
    color: var(--mv-error-accent);
  }

  .sc-point-del ha-icon {
    color: var(--mv-error-accent);
  }

  /* -------------------------------------------------------------------------
     Contextual Add / Edit Form & Copy Popout (Desktop) / Inline Drawer (Mobile)
     ------------------------------------------------------------------------- */
  .sc-form-panel,
  .sc-copy-panel {
    box-sizing: border-box;
    order: 10;
    flex: 1 0 100%;
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 12px 14px;
    border-radius: var(--mv-radius-l);
    background: var(--mv-surface-tonal);
    box-shadow: inset 0 0 0 1px var(--mv-divider);
    animation: mv-panel-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  .sc-copy-panel .mv-chip.is-active {
    background: var(--mv-tint-ok);
    box-shadow: inset 0 0 0 1.5px var(--mv-recovery-accent);
  }

  .sc-copy-panel .mv-chip.is-active ha-icon {
    color: var(--mv-recovery-accent);
  }

  .sc-panel-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }

  .sc-panel-title {
    flex: 1 1 auto;
    min-width: 0;
    margin: 0;
    font-size: var(--mv-font-l);
    font-weight: 700;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .sc-panel-close {
    width: 30px;
    height: 30px;
    background: transparent;
  }

  .sc-panel-close:hover:where(:not(:disabled)) {
    background: var(--mv-surface-tonal-hover);
  }

  .sc-fieldset {
    margin: 0;
    padding: 0;
    border: none;
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .sc-legend-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px;
  }

  .sc-field-label {
    padding: 0;
    font-size: var(--mv-font-m);
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  .sc-chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .sc-form-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px 12px;
  }

  .sc-field {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
  }

  .sc-time-input {
    box-sizing: border-box;
    width: 100%;
    min-height: 40px;
    height: 40px;
    padding: 0 12px;
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-control-border);
    background: var(--mv-surface-card);
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-l);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    transition: border-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .sc-time-input:hover:not(:disabled) {
    border-color: var(--mv-primary-accent);
  }

  .sc-mode-select {
    width: 100%;
  }

  .sc-slider-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .sc-slider-val {
    font-size: var(--mv-font-m);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
  }

  .sc-form-footer {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 8px;
  }

  .sc-copy-warnings {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .sc-copy-progress {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    padding: 8px 10px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-card);
    font-size: var(--mv-font-s);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  /* -------------------------------------------------------------------------
     Desktop Contextual Popouts & Responsive Container Queries (320px Reflow)
     ------------------------------------------------------------------------- */
  @container sc-schedule-card (min-width: 600px) {
    .sc-popout-anchor {
      display: inline-flex;
      position: relative;
      align-items: center;
    }

    .sc-actions:not(.has-trailing-toggle) > .sc-popout-anchor[data-menu="clear"] {
      margin-inline-start: auto;
    }

    .sc-actions.has-trailing-toggle > .sc-popout-anchor[data-menu="clear"] {
      margin-inline-start: 6px;
      padding-inline-start: 10px;
      border-inline-start: 1px solid var(--mv-divider);
    }

    .sc-detail-head,
    .sc-point-row {
      position: relative;
    }

    .sc-popout-anchor > .sc-form-panel,
    .sc-popout-anchor > .sc-copy-panel {
      position: absolute;
      top: calc(100% + 8px);
      inset-inline-start: 0;
      z-index: 40;
      order: 0;
      flex: none;
      width: min(440px, calc(100cqi - 32px));
      max-width: min(440px, calc(100vw - 24px));
      border: 1px solid var(--mv-border-overlay);
      background: var(--mv-surface-overlay);
      box-shadow: var(--mv-shadow-popover);
    }

    .sc-popout-anchor[data-menu="copy"] > .sc-copy-panel {
      width: min(400px, calc(100cqi - 32px));
    }

    .sc-popout-anchor[data-menu="clear"] > .mv-confirm-bar {
      position: absolute;
      top: calc(100% + 8px);
      inset-inline-end: 0;
      z-index: 40;
      order: 0;
      flex: none;
      flex-direction: column;
      align-items: stretch;
      gap: 10px;
      width: min(360px, calc(100cqi - 32px));
      max-width: min(360px, calc(100vw - 24px));
      margin-top: 0;
      padding: 12px 14px;
      border-radius: var(--mv-radius-l);
      border: 1px solid var(--mv-border-overlay);
      border-inline-start: 3px solid var(--mv-error-accent);
      background: var(--mv-surface-overlay);
      box-shadow: var(--mv-shadow-popover);
    }

    .sc-detail-head > .sc-form-panel,
    .sc-point-row > .sc-form-panel {
      position: absolute;
      bottom: calc(100% + 8px);
      inset-inline-end: 0;
      z-index: 40;
      order: 0;
      flex: none;
      width: min(440px, calc(100cqi - 32px));
      max-width: min(440px, calc(100vw - 24px));
      border: 1px solid var(--mv-border-overlay);
      background: var(--mv-surface-overlay);
      box-shadow: var(--mv-shadow-popover);
    }

    .sc-form-panel[data-popout-shifted],
    .sc-copy-panel[data-popout-shifted],
    .sc-popout-anchor[data-menu="clear"] > .mv-confirm-bar[data-popout-shifted] {
      translate: var(--mv-popout-shift-x, 0px) 0;
    }

    .sc-form-panel[data-popout-placement="below"],
    .sc-copy-panel[data-popout-placement="below"],
    .sc-popout-anchor[data-menu="clear"] > .mv-confirm-bar[data-popout-placement="below"] {
      top: calc(100% + 8px);
      bottom: auto;
    }

    .sc-form-panel[data-popout-placement="above"],
    .sc-copy-panel[data-popout-placement="above"],
    .sc-popout-anchor[data-menu="clear"] > .mv-confirm-bar[data-popout-placement="above"] {
      top: auto;
      bottom: calc(100% + 8px);
    }
  }

  @container (max-width: 440px) {
    .sc-form-grid {
      grid-template-columns: 1fr;
    }

    .sc-axis-row,
    .sc-day-row {
      grid-template-columns: 38px minmax(0, 1fr) 34px;
      gap: 6px;
      padding-inline: 4px;
    }
  }

  @media (pointer: coarse) {
    .sc-day-row {
      min-height: 44px;
    }

    .sc-panel-close {
      width: 36px;
      height: 36px;
    }
  }

  /* -------------------------------------------------------------------------
     Windows Forced Colors Mode (ZERO transitions or animations inside)
     ------------------------------------------------------------------------- */
  @media (forced-colors: active) {
    .sc-day-row {
      border: 1px solid transparent;
    }

    .sc-day-row[aria-selected="true"] {
      forced-color-adjust: none;
      border-color: Highlight;
      background: Highlight;
      color: HighlightText;
      box-shadow: none;
    }

    .sc-day-row[aria-selected="true"] .sc-day-count-cell,
    .sc-day-row[aria-selected="true"] .sc-day-chevron {
      color: HighlightText;
    }

    .sc-today-dot {
      background: CanvasText;
      border: 1px solid CanvasText;
    }

    .sc-day-row[aria-selected="true"] .sc-today-dot {
      background: HighlightText;
      border-color: HighlightText;
    }

    .sc-track {
      border: 1px solid CanvasText;
      background: Canvas;
    }

    .sc-seg {
      forced-color-adjust: none;
      border: 1px solid CanvasText;
      background: Highlight;
      color: HighlightText;
      box-shadow: none;
    }

    .sc-seg.sc-seg-off {
      background: Canvas;
      color: CanvasText;
    }

    .sc-seg.is-carryover {
      border-style: dashed;
      background-image: none;
    }

    .sc-timeline-section.is-inactive .sc-track,
    .sc-timeline-section.is-inactive .sc-legend-swatch {
      filter: none;
    }

    .sc-timeline-section.is-inactive .sc-seg {
      background: Canvas;
      border-color: GrayText;
      color: GrayText;
    }

    .sc-inactive-hint {
      border: 1px solid CanvasText;
      background: Canvas;
      color: CanvasText;
    }

    .sc-inactive-hint ha-icon {
      color: CanvasText;
    }

    .sc-now-line {
      background: CanvasText;
      box-shadow: none;
      outline: 1px solid Canvas;
    }

    .sc-legend-swatch,
    .sc-point-swatch {
      border: 1px solid CanvasText;
    }

    .sc-legend-swatch.is-carryover {
      border-style: dashed;
      background-image: none;
    }

    .sc-form-panel,
    .sc-copy-panel,
    .sc-copy-progress,
    .sc-conflict-bar {
      border: 1px solid CanvasText;
    }

    .sc-time-input {
      border-color: ButtonBorder;
      background: Field;
      color: FieldText;
    }
  }

  /* -------------------------------------------------------------------------
     Reduced Motion (matches or exceeds every animated/transitioned selector)
     ------------------------------------------------------------------------- */
  @media (prefers-reduced-motion: reduce) {
    .sc-day-row,
    .sc-time-input {
      transition: none;
    }

    .sc-form-panel,
    .sc-copy-panel {
      animation: none;
    }
  }
`;
