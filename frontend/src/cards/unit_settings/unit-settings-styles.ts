/**
 * Flat hairline Material 3 styles for `custom:meltem-unit-settings-card`.
 *
 * Uses zero box-in-box nesting: the 6 collapsible sections render as flat
 * hairline-separated disclosure rows directly on `<ha-card>`, with logical
 * subgroups separated strictly by uppercase typographic headings and 1px
 * hairline dividers.
 */

import { css } from "lit";

export const UNIT_SETTINGS_STYLES = css`
  ha-card {
    --mv-stack-gap: 10px;
    container-name: us-settings-card;
  }

  :host(:has(.us-copy-panel)) {
    position: relative;
    z-index: 30;
  }

  .us-header-meta {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
  }

  .us-unit-name {
    color: var(--mv-subtle-muted);
    max-width: min(160px, 100%);
  }

  .us-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 10px;
    min-width: 0;
  }

  .us-sync-status {
    font-variant-numeric: tabular-nums;
    max-width: 100%;
  }

  .us-toolbar-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    margin-inline-start: auto;
    max-width: 100%;
  }

  .us-toolbar-btn {
    min-height: 28px;
    padding: 4px 10px;
  }

  .us-toolbar-btn.is-active {
    background: var(--mv-active-fill);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .us-mode-hint-text {
    font-size: var(--mv-font-s);
    font-weight: 500;
    line-height: var(--mv-lh-normal);
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  /* ── Flat Hairline Disclosure List (Zero Nested Card Boxes) ─────────────── */
  .us-flat-list {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .us-single-section {
    container-type: inline-size;
    container-name: us-section;
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding-top: 4px;
    min-width: 0;
  }

  .us-flat-section {
    container-type: inline-size;
    container-name: us-section;
    display: flex;
    flex-direction: column;
    min-width: 0;
    border-top: 1px solid var(--mv-divider);
  }

  .us-flat-section:first-child {
    border-top: none;
  }

  .us-disclosure-btn {
    appearance: none;
    box-sizing: border-box;
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px 10px;
    margin: 0;
    padding: 12px 4px;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    text-align: start;
    cursor: pointer;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .us-disclosure-btn:hover:not(:disabled) {
    background: var(--mv-state-hover);
  }

  .us-disclosure-btn.is-invalid:hover:not(:disabled) {
    background: var(--mv-tint-error);
  }

  .us-disclosure-lead {
    display: flex;
    align-items: center;
    gap: 10px;
    flex: 1 1 0;
    min-width: 0;
  }

  .us-section-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    --mdc-icon-size: 20px;
    line-height: 1;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .us-disclosure-btn.is-dirty .us-section-icon {
    color: var(--mv-primary-accent);
  }

  .us-disclosure-btn.is-invalid .us-section-icon {
    color: var(--mv-error-accent);
  }

  .us-disclosure-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    flex: 1 1 auto;
    min-width: 0;
  }

  .us-disclosure-title-row {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
  }

  .us-disclosure-title {
    font-size: var(--mv-font-l);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .us-disclosure-sub {
    font-size: var(--mv-font-s);
    font-weight: 500;
    line-height: 1.3;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .us-disclosure-trail {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .us-unsaved-chip {
    background: var(--mv-active-fill);
    color: var(--primary-text-color, #212121);
    box-shadow: inset 0 0 0 1px var(--mv-primary-accent);
  }

  .us-row-issue-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    --mdc-icon-size: 16px;
    line-height: 1;
    flex-shrink: 0;
  }

  .us-row-issue-icon.is-error {
    color: var(--mv-error-accent);
  }

  .us-row-issue-icon.is-warn {
    color: var(--mv-warn-accent);
  }

  .us-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    --mdc-icon-size: 18px;
    line-height: 1;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
    transition: transform var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .us-chevron.is-open {
    transform: rotate(180deg);
  }

  .us-disclosure-body {
    display: flex;
    flex-direction: column;
    gap: 0;
    padding: 4px 0 16px 30px;
    min-width: 0;
    animation: mv-panel-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  /* ── Flat Typographic Subgroups (Zero Box-in-Box Wrappers) ──────────────── */
  .us-block {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  .us-block + .us-block {
    margin-top: 14px;
    padding-top: 14px;
    border-top: 1px solid var(--mv-divider);
  }

  .us-block-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 10px;
    min-width: 0;
  }

  .us-block-title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: var(--mv-font-s);
    font-weight: 700;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    line-height: var(--mv-lh-tight);
    color: var(--mv-subtle-muted);
    min-width: 0;
    --mdc-icon-size: 18px;
  }

  .us-block-title ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    line-height: 1;
    flex-shrink: 0;
  }

  .us-tone-intensive {
    color: var(--mv-intensive-accent);
  }

  .us-tone-supply {
    color: var(--mv-supply-accent);
  }

  .us-tone-extract {
    color: var(--mv-extract-accent);
  }

  .us-tone-co2 {
    color: var(--mv-co2-accent);
  }

  .us-note {
    margin: 0;
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .us-prog-start-btn {
    min-height: 26px;
    padding: 3px 10px;
    background: var(--mv-active-fill);
    box-shadow: inset 0 0 0 1px var(--mv-primary-accent);
  }

  .us-prog-start-btn:hover:not(:disabled) {
    background: var(--mv-active-fill-hover);
  }

  /* ── Single-Column Settings Rows (1 Setting per Row on All Viewports) ───── */
  .us-grid-3,
  .us-grid-2 {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  .us-split-cols {
    display: flex;
    flex-direction: column;
    gap: 0;
    min-width: 0;
  }

  .us-split-col {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  .us-split-col + .us-split-col {
    margin-top: 14px;
    padding-top: 14px;
    border-top: 1px solid var(--mv-divider);
  }

  /* ── Flat Field (Mobile: stacked; Desktop >= 560px: Title left · Control right) */
  .us-field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .us-field-slider {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 6px 10px;
  }

  .us-field-slider > .us-field-copy {
    grid-column: 1;
    grid-row: 1;
  }

  .us-field-slider > .us-field-control {
    display: contents;
  }

  .us-field-slider .us-value-wrap {
    grid-column: 2;
    grid-row: 1;
    justify-self: end;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }

  .us-field-slider .us-slider-row {
    grid-column: 1 / -1;
    grid-row: 2;
  }

  .us-field-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .us-field-stepper > .us-field-control {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .us-field.is-disabled {
    opacity: 0.55;
  }

  .us-field-label-wrap {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    --mdc-icon-size: 15px;
  }

  .us-field-label-wrap ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    line-height: 1;
    flex-shrink: 0;
  }

  .us-field-label-wrap ha-icon:is(.us-tone-supply, .us-tone-extract) {
    --mdc-icon-size: 17px;
    width: 17px;
    height: 17px;
  }

  :host(:dir(rtl))
    ha-icon:is([icon="mdi:home-import-outline"], [icon="mdi:home-export-outline"]) {
    transform: scaleX(-1);
  }

  .us-field-label {
    display: block;
    min-width: 0;
    font-size: var(--mv-font-m);
    font-weight: 600;
    color: var(--primary-text-color, #212121);
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .us-dirty-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--mv-primary-accent);
    flex-shrink: 0;
  }

  .us-value-text {
    font-size: var(--mv-font-m);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
    white-space: nowrap;
    flex-shrink: 0;
  }

  .us-value-text.is-dirty {
    color: var(--mv-primary-ink);
  }

  .us-value-text.is-invalid {
    color: var(--mv-error-accent);
  }

  /* ── Airflow Slider Row with Fine -/+ Nudges ────────────────────────────── */
  .us-slider-row {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .us-slider {
    flex: 1 1 auto;
    min-width: 0;
    --mv-slider-height: 32px;
  }

  /* ── Stepper Controls & Quick Chips ─────────────────────────────────────── */
  .us-quick-chips {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px;
    flex-shrink: 0;
  }

  .us-quick-chip {
    min-height: 24px;
    min-width: 24px;
    padding: 2px 8px;
    font-size: var(--mv-font-s);
    font-variant-numeric: tabular-nums;
  }

  .us-quick-chip.is-active {
    background: var(--mv-active-fill);
    box-shadow: inset 0 0 0 1px var(--mv-primary-accent);
  }

  .us-stepper {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .us-step-btn {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    margin: 0;
    padding: 0;
    border-radius: var(--mv-radius-s);
    border: none;
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color, #212121);
    cursor: pointer;
    flex-shrink: 0;
    --mdc-icon-size: 16px;
    transition:
      color var(--mv-dur-normal) var(--mv-ease-standard),
      background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .us-step-btn ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 16px);
    height: var(--mdc-icon-size, 16px);
    line-height: 1;
  }

  .us-step-btn:hover:not(:disabled) {
    color: var(--primary-text-color, #212121);
    background: var(--mv-surface-tonal-hover);
  }

  .us-step-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  /* Retain >= 3:1 control border for WCAG 2.2 SC 1.4.11 numeric input boundary. */
  .us-num-wrap {
    position: relative;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    flex: 1 1 auto;
    min-width: 0;
    height: 32px;
    padding-inline: 8px;
    border-radius: var(--mv-radius-s);
    border: 1px solid var(--mv-control-border);
    background: var(--mv-surface-card);
    cursor: text;
    transition: border-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .us-num-inner {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    height: 100%;
    max-width: 100%;
    min-width: 0;
  }

  .us-num-wrap:focus-within {
    border-color: var(--mv-primary-accent);
  }

  .us-num-wrap:has(.us-num-input:focus-visible) {
    border-color: var(--mv-primary-accent);
    outline: var(--mv-focus-ring);
    outline-offset: 2px;
  }

  .us-field.is-dirty .us-num-wrap {
    border-color: var(--mv-primary-accent);
  }

  .us-field.is-invalid .us-num-wrap {
    border-color: var(--mv-error-accent);
    background: var(--mv-tint-error);
  }

  .us-num-wrap:has(.us-num-input:disabled) {
    cursor: not-allowed;
  }

  .us-num-wrap:has(.us-num-input:disabled) .us-num-unit {
    opacity: 0.55;
  }

  /* Explicit >= 24px min-height/min-width so raw DOM rect passes WCAG 2.2 SC 2.5.8 directly. */
  .us-num-input {
    box-sizing: border-box;
    width: 4.8ch;
    max-width: 100%;
    min-width: max(24px, 2.8ch);
    min-height: 24px;
    height: 100%;
    flex: 0 1 auto;
    margin: 0;
    padding: 0;
    border: none;
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-m);
    font-weight: 700;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
    text-align: end;
    appearance: textfield;
    -moz-appearance: textfield;
  }

  .us-num-input::placeholder {
    color: var(--secondary-text-color, #727272);
    opacity: 1;
  }

  .us-num-input:focus-visible {
    outline: none;
  }

  .us-num-input:focus {
    min-width: 4.8ch;
  }

  .us-num-unit {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.2;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
    user-select: none;
  }

  .us-num-input::-webkit-inner-spin-button,
  .us-num-input::-webkit-outer-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }

  .us-num-input:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .us-field-foot {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 8px;
    min-width: 0;
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    line-height: 1.3;
  }

  .us-field-foot > span:first-child {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .us-m3h-hint {
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  /* ── Temperature Program 0–50 °C Visual Window Bar (Always LTR) ─────────── */
  .us-temp-window {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .us-temp-scale {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    font-size: var(--mv-font-s);
    font-variant-numeric: tabular-nums;
    color: var(--mv-subtle-muted);
  }

  .us-temp-range-label {
    font-weight: 600;
    color: var(--primary-text-color, #212121);
    text-align: center;
  }

  .us-temp-range-label.is-invalid {
    color: var(--mv-error-accent);
  }

  .us-temp-bar {
    position: relative;
    height: 8px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-recessed);
    overflow: hidden;
  }

  .us-temp-fill {
    position: absolute;
    top: 0;
    bottom: 0;
    border-radius: var(--mv-radius-pill);
    background: linear-gradient(90deg, var(--mv-slider-fill-supply), var(--mv-slider-fill-extract));
  }

  /* ── Flat Hairline-Separated Switch Rows ────────────────────────────────── */
  .us-switch-list {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .us-switch-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    padding: 8px 0;
    min-width: 0;
  }

  .us-switch-row + .us-switch-row {
    border-top: 1px solid var(--mv-divider);
  }

  .us-switch-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1 1 auto;
  }

  .us-switch-label-row {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
  }

  .us-switch-desc {
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .us-switch-row .mv-switch {
    --mv-switch-disabled-opacity: 0.45;
  }

  /* ── Visual Control Curve SVG (Side-by-Side inside Sensors Section) ─────── */
  .us-curves-grid {
    display: flex;
    flex-direction: column;
    gap: 0;
    min-width: 0;
  }

  .us-curve-col {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  .us-curve-col + .us-curve-col {
    margin-top: 16px;
    padding-top: 16px;
    border-top: 1px solid var(--mv-divider);
  }

  .us-curve-wrap {
    border-radius: var(--mv-radius-m);
    border: none;
    background: var(--mv-surface-recessed);
    padding: 12px 14px 10px;
  }

  .us-curve-plot-head {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    min-width: 0;
    margin-block-end: 6px;
  }

  .us-curve-svg {
    display: block;
    width: 100%;
    height: auto;
  }

  /* 1:1 viewBox tracks container width (floor-snapped), so 13px stays >= 12px on all viewports. */
  .us-svg-label {
    font-size: 13px;
    fill: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .us-svg-trigger,
  .us-svg-level {
    font-size: 13px;
    font-weight: 700;
    fill: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
  }

  .us-curve-plot-head .mv-chip,
  button.us-live-chip {
    min-height: 24px;
  }

  .us-live-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex-shrink: 0;
    background: var(--mv-outdoor-accent);
  }

  .us-live-dot.is-active {
    background: var(--mv-warn-accent);
  }

  /* ── Write Status Tags & Tooltips ───────────────────────────────────────── */
  .us-write-tag {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-weight: 600;
    flex-shrink: 0;
    --mdc-icon-size: 13px;
  }

  .us-write-tag ha-icon,
  .us-write-tip ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 13px);
    height: var(--mdc-icon-size, 13px);
    line-height: 1;
  }

  .us-write-tip {
    --mv-tip-size: 20px;
    --mv-tip-gap: 0px;
    --mv-tip-font-size: 13px;
    --mdc-icon-size: 13px;
    flex-shrink: 0;
  }

  .us-write-tag.is-confirmed,
  .us-write-tip.is-confirmed ha-icon {
    color: var(--mv-recovery-accent);
  }

  .us-write-tag.is-confirmed {
    animation: mv-confirm-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  .us-write-tag.is-pending,
  .us-write-tip.is-pending ha-icon {
    color: var(--mv-supply-accent);
  }

  .us-write-tip.is-warn ha-icon {
    color: var(--mv-warn-accent);
  }

  .us-write-tip.is-error ha-icon {
    color: var(--mv-error-accent);
  }

  /* ── Copy Settings Popout (Desktop) / Inline Drawer (Mobile) ────────────── */
  .us-toolbar-actions:has(.us-copy-panel) {
    flex: 1 0 100%;
    width: 100%;
  }

  .us-copy-anchor {
    display: contents;
  }

  .us-copy-panel {
    box-sizing: border-box;
    order: 10;
    flex: 1 0 100%;
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px 14px;
    border-radius: var(--mv-radius-l);
    background: var(--mv-surface-tonal);
    box-shadow: inset 0 0 0 1px var(--mv-divider);
    min-width: 0;
    animation: mv-panel-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  .us-copy-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }

  .us-copy-title {
    flex: 1 1 auto;
    min-width: 0;
    font-size: var(--mv-font-m);
    font-weight: 700;
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .us-copy-close {
    width: 30px;
    height: 30px;
    background: transparent;
  }

  .us-copy-close:hover:where(:not(:disabled)) {
    background: var(--mv-surface-tonal-hover);
  }

  .us-copy-subhead {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  .us-copy-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .us-copy-chip {
    min-height: 28px;
  }

  .us-copy-chip[data-copy-target].is-active {
    background: var(--mv-tint-ok);
    box-shadow: inset 0 0 0 1.5px var(--mv-recovery-accent);
  }

  .us-copy-chip[data-copy-target].is-active ha-icon {
    color: var(--mv-recovery-accent);
  }

  .us-copy-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    padding-top: 4px;
  }

  .us-copy-progress {
    font-size: var(--mv-font-s);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
  }

  /* ── External 230 V Sequence Summary, Opt-In Footnote & Partial Box ────── */
  .us-ext-summary {
    margin: 0;
    padding: 8px 12px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-tonal);
    font-size: var(--mv-font-s);
    font-weight: 500;
    line-height: var(--mv-lh-normal);
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .us-optin-box {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 12px;
    padding: 10px 12px;
    border-radius: var(--mv-radius-m);
    border: none;
    background: var(--mv-surface-tonal);
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
  }

  .us-optin-text {
    flex: 1 1 200px;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .us-ext-footnote {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 10px;
    padding: 8px 4px 2px;
    border-top: 1px solid var(--mv-divider);
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
  }

  .us-ext-footnote-label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    --mdc-icon-size: 15px;
  }

  .us-ext-footnote-label ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    line-height: 1;
    flex-shrink: 0;
  }

  .us-ext-footnote-link {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-width: 24px;
    min-height: 24px;
    padding: 2px 4px;
    border-radius: var(--mv-radius-s);
    color: var(--mv-primary-ink);
    font-size: var(--mv-font-s);
    font-weight: 600;
    text-decoration: none;
    --mdc-icon-size: 14px;
  }

  .us-ext-footnote-link ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    line-height: 1;
    flex-shrink: 0;
  }

  .us-ext-footnote-link:hover,
  .us-ext-footnote-link:focus-visible {
    text-decoration: underline;
  }

  .us-error-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    max-width: 100%;
    flex-shrink: 0;
    margin-inline-start: auto;
  }

  .us-save-summary {
    min-width: 0;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  /* ── Container Breakpoints ──────────────────────────────────────────────── */
  @container us-settings-card (min-width: 600px) {
    .us-toolbar-actions:has(.us-copy-panel) {
      flex: initial;
      width: auto;
    }

    .us-copy-anchor:not(.is-inline) {
      display: inline-flex;
      position: relative;
      align-items: center;
    }

    .us-copy-anchor:not(.is-inline) > .us-copy-panel {
      position: absolute;
      top: calc(100% + 8px);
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

    .us-copy-panel[data-popout-shifted] {
      translate: var(--mv-popout-shift-x, 0px) 0;
    }

    .us-copy-panel[data-popout-placement="above"] {
      top: auto;
      bottom: calc(100% + 8px);
    }
  }

  @container us-section (min-width: 560px) {
    .us-field-slider {
      grid-template-columns: minmax(160px, 1fr) minmax(280px, 420px);
      align-items: center;
      gap: 4px 20px;
    }

    .us-field-slider > .us-field-copy {
      grid-column: 1;
      grid-row: 1;
    }

    .us-field-slider > .us-field-control {
      grid-column: 2;
      grid-row: 1;
      display: grid;
      grid-template-columns: 92px minmax(0, 1fr);
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .us-field-slider.has-inline-approx {
      grid-template-columns: minmax(150px, 1fr) minmax(320px, 460px);
    }

    .us-field-slider.has-inline-approx > .us-field-control {
      grid-template-columns: minmax(92px, auto) minmax(0, 1fr);
    }

    .us-field-slider .us-value-wrap {
      grid-column: 1;
      grid-row: 1;
      justify-self: end;
      justify-content: flex-end;
      text-align: end;
    }

    .us-field-slider .us-slider-row {
      grid-column: 2;
      grid-row: 1;
    }

    .us-field-stepper {
      display: grid;
      grid-template-columns: minmax(160px, 1fr) auto;
      align-items: center;
      gap: 4px 20px;
    }

    .us-field-stepper > .us-field-control {
      display: inline-flex;
      flex-direction: row;
      align-items: center;
      justify-content: flex-end;
      flex-wrap: wrap;
      gap: 6px 10px;
    }

    .us-field-stepper .us-stepper {
      flex-shrink: 0;
    }

    .us-field-stepper .us-num-wrap {
      flex: 0 0 auto;
      min-width: 104px;
      max-width: 148px;
    }
  }

  @container us-section (max-width: 520px) {
    .us-disclosure-body {
      padding-inline-start: 0;
    }
  }

  .us-imperial-hint {
    color: var(--mv-subtle-muted);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }

  .us-curve-caption {
    margin: 4px 0 0;
    font-size: var(--mv-font-s);
    line-height: 1.3;
    color: var(--mv-subtle-muted);
    text-align: center;
  }

  .us-copy-profile {
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
    font-weight: 500;
  }

  .us-copy-note {
    margin: 0;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
  }

  /* ── Coarse Pointer Touch Targets ───────────────────────────────────────── */
  @media (pointer: coarse) {
    .us-disclosure-btn {
      min-height: 44px;
    }

    .us-step-btn {
      width: 40px;
      height: 40px;
    }

    .us-num-wrap {
      height: 40px;
    }

    .us-quick-chip,
    .us-toolbar-btn,
    .us-prog-start-btn,
    .us-copy-chip {
      min-height: 36px;
    }

    .us-copy-close {
      width: 36px;
      height: 36px;
    }
  }

  /* ── Forced Colors / Windows High Contrast Fallbacks ────────────────────── */
  @media (forced-colors: active) {
    .us-flat-section,
    .us-block + .us-block,
    .us-switch-row + .us-switch-row,
    .us-ext-footnote {
      border-top-color: CanvasText;
    }

    .us-split-col + .us-split-col,
    .us-curves-grid.has-two > .us-curve-col + .us-curve-col {
      border-inline-start-color: CanvasText;
    }

    .us-disclosure-btn {
      border: 1px solid transparent;
    }

    .us-disclosure-btn.is-dirty,
    .us-disclosure-btn.is-invalid {
      border-color: Highlight;
    }

    .us-curve-wrap,
    .us-ext-summary,
    .us-optin-box,
    .us-copy-panel {
      border: 1px solid CanvasText;
    }

    .us-step-btn {
      border: 1px solid ButtonBorder;
    }

    .us-step-btn:disabled {
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }

    .us-num-wrap {
      border-color: ButtonBorder;
      background: Field;
      color: FieldText;
    }

    .us-field.is-dirty .us-num-wrap,
    .us-field.is-invalid .us-num-wrap {
      border: 2px solid Highlight;
    }

    .us-field.is-disabled {
      opacity: 1;
      color: GrayText;
    }

    .us-temp-bar {
      border: 1px solid CanvasText;
      background: Canvas;
    }

    .us-temp-fill {
      forced-color-adjust: none;
      background: Highlight;
    }

    .us-unsaved-chip,
    .us-quick-chip.is-active,
    .us-toolbar-btn.is-active,
    .us-prog-start-btn {
      border: 1px solid Highlight;
    }

    .us-live-dot,
    .us-dirty-dot {
      border: 1px solid CanvasText;
      background: CanvasText;
    }

    .us-live-dot.is-active,
    .us-dirty-dot {
      forced-color-adjust: none;
      border-color: Highlight;
      background: Highlight;
    }
  }

  /* ── Reduced Motion ─────────────────────────────────────────────────────── */
  @media (prefers-reduced-motion: reduce) {
    .us-disclosure-btn,
    .us-chevron,
    .us-step-btn,
    .us-num-wrap {
      transition: none;
    }

    .us-disclosure-body,
    .us-copy-panel,
    .us-write-tag.is-confirmed {
      animation: none;
    }
  }
`;
