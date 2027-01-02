/**
 * Flat hairline Material 3 styles for `custom:meltem-integration-settings-card`.
 *
 * Mirrors `unit-settings-card` visual rhythm (zero nested card boxes): 4 flat
 * hairline disclosures directly on `<ha-card>`, clean responsive form grids,
 * accessible room reorder controls, and a shared Discard / Save footer.
 */

import { css } from "lit";

export const INTEGRATION_SETTINGS_STYLES = css`
  ha-card {
    --mv-stack-gap: 10px;
    container-name: ig-settings-card;
  }

  .ig-header-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .ig-toolbar-btn {
    min-height: 28px;
    padding: 4px 10px;
  }

  /* ── Flat Hairline Disclosure List ─────────────────────────────────────── */
  .ig-flat-list {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .ig-flat-section {
    container-type: inline-size;
    container-name: ig-section;
    display: flex;
    flex-direction: column;
    min-width: 0;
    border-top: 1px solid var(--mv-divider);
  }

  .ig-flat-section:first-child {
    border-top: none;
  }

  .ig-disclosure-btn {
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

  .ig-disclosure-btn:hover:not(:disabled) {
    background: var(--mv-state-hover);
  }

  .ig-disclosure-btn.is-invalid:hover:not(:disabled) {
    background: var(--mv-tint-error);
  }

  .ig-disclosure-lead {
    display: flex;
    align-items: center;
    gap: 10px;
    flex: 1 1 0;
    min-width: 0;
  }

  .ig-section-icon {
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

  .ig-disclosure-btn.is-dirty .ig-section-icon {
    color: var(--mv-primary-accent);
  }

  .ig-disclosure-btn.is-invalid .ig-section-icon {
    color: var(--mv-error-accent);
  }

  .ig-disclosure-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    flex: 1 1 auto;
    min-width: 0;
  }

  .ig-disclosure-title-row {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
  }

  .ig-disclosure-title {
    font-size: var(--mv-font-l);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
    hyphens: auto;
    overflow-wrap: break-word;
  }

  .ig-disclosure-sub {
    font-size: var(--mv-font-s);
    font-weight: 500;
    line-height: 1.3;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .ig-disclosure-trail {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .ig-dirty-dot {
    width: 7px;
    height: 7px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-primary-accent);
    flex-shrink: 0;
  }

  .ig-issue-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    --mdc-icon-size: 16px;
    color: var(--mv-error-accent);
    flex-shrink: 0;
  }

  .ig-chevron {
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

  .ig-chevron.is-open {
    transform: rotate(180deg);
  }

  .ig-disclosure-body {
    container-type: inline-size;
    container-name: ig-section;
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 4px 4px 16px 34px;
    min-width: 0;
    animation: mv-panel-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  /* ── Form Layout & Controls ────────────────────────────────────────────── */
  .ig-fieldset {
    border: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }

  .ig-legend,
  .ig-subheading {
    margin: 0;
    padding: 0;
    font-size: var(--mv-font-s);
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--mv-subtle-muted);
  }

  .ig-field-grid,
  .ig-planner-grid {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  .ig-field {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .ig-field-row {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .ig-field-copy {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .ig-field-control {
    display: flex;
    align-items: center;
    width: 100%;
    min-width: 0;
  }

  .ig-field-control > .ig-input-wrap {
    width: 100%;
  }

  .ig-field-row .ig-hint,
  .ig-switch-copy .ig-hint {
    font-size: var(--mv-font-s);
  }

  .ig-label {
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
  }

  .ig-hint {
    margin: 0;
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .ig-error-text {
    margin: 0;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: var(--mv-lh-normal);
    color: var(--mv-error-accent);
    overflow-wrap: anywhere;
  }

  .ig-input-wrap {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .ig-input,
  .ig-select {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    height: 38px;
    min-height: 38px;
    padding: 6px 10px;
    border-radius: var(--mv-radius-s);
    border: 1px solid var(--mv-control-border);
    background-color: var(--mv-surface-card);
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-m);
    line-height: 1.3;
    font-variant-numeric: tabular-nums;
    transition:
      border-color var(--mv-dur-fast) var(--mv-ease-standard),
      background-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .ig-select {
    appearance: none;
    -webkit-appearance: none;
    padding-inline: 10px 34px;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%2378828e' stroke-width='2.25' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-position: right 10px center;
    background-size: 16px 16px;
    cursor: pointer;
  }

  :host(:dir(rtl)) .ig-select,
  .ig-select:dir(rtl) {
    background-position: left 10px center;
  }

  .ig-select option {
    background-color: var(--mv-surface-card, #fff);
    color: var(--primary-text-color, #212121);
  }

  .ig-input:hover:not(:disabled),
  .ig-select:hover:not(:disabled) {
    border-color: var(--mv-border-strong);
  }

  .ig-input:focus-visible,
  .ig-select:focus-visible {
    border-color: var(--mv-primary-accent);
  }

  .ig-input[aria-invalid="true"],
  .ig-select[aria-invalid="true"] {
    border-color: var(--mv-error-accent);
  }

  .ig-input:disabled,
  .ig-select:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  .ig-unit {
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    white-space: nowrap;
    flex-shrink: 0;
  }

  .ig-input-compact {
    width: 100%;
  }

  /* ── Segmented Mode Row ────────────────────────────────────────────────── */
  .ig-segmented {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
  }

  .ig-seg-btn {
    min-height: 32px;
    padding: 5px 11px;
  }

  .ig-seg-btn[aria-pressed="true"] {
    background: var(--mv-active-fill);
    border-color: var(--mv-primary-accent);
    color: var(--primary-text-color, #212121);
    font-weight: 700;
  }

  /* ── Switch Row ────────────────────────────────────────────────────────── */
  .ig-switch-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding-top: 12px;
    border-top: 1px solid var(--mv-divider);
    min-width: 0;
  }

  .ig-switch-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    flex: 1 1 auto;
    min-width: 0;
  }

  /* ── Room Order List ───────────────────────────────────────────────────── */
  .ig-room-order-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .ig-room-order-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 2px;
    min-width: 0;
  }

  .ig-room-order-item + .ig-room-order-item {
    border-top: 1px solid color-mix(in srgb, var(--mv-divider) 60%, transparent);
  }

  .ig-room-order-info {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 8px;
    flex: 1 1 auto;
    min-width: 0;
  }

  .ig-order-index {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 22px;
    height: 22px;
    padding: 0 5px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-recessed);
    color: var(--mv-subtle-muted);
    font-size: var(--mv-font-s);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    flex-shrink: 0;
  }

  .ig-room-name {
    font-size: var(--mv-font-m);
    font-weight: 600;
    color: var(--primary-text-color, #212121);
    hyphens: auto;
    overflow-wrap: break-word;
  }

  .ig-room-meta {
    font-size: var(--mv-font-s);
    font-weight: 500;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .ig-order-actions {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .ig-move-btn {
    min-width: 30px;
    min-height: 30px;
    padding: 0;
    justify-content: center;
    --mdc-icon-size: 18px;
  }

  /* ── Live DIN 4-Stage Target Preview & Room Volume Summary ─────────────── */
  .ig-din-preview {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 12px;
    padding: 8px 12px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-tonal);
    min-width: 0;
  }

  .ig-din-preview-label {
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  .ig-din-preview-values {
    font-size: var(--mv-font-m);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .ig-subheading-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 10px;
    min-width: 0;
  }

  .ig-volume-total {
    font-size: var(--mv-font-s);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--mv-subtle-muted);
  }

  /* ── Per-Room Physics List ─────────────────────────────────────────────── */
  .ig-room-physics-list {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .ig-room-physics-row {
    display: grid;
    grid-template-columns: minmax(110px, 1fr) minmax(96px, 120px) minmax(160px, 1.3fr);
    align-items: center;
    gap: 8px 12px;
    padding: 9px 2px;
    min-width: 0;
  }

  .ig-room-physics-row.is-volumes-only {
    grid-template-columns: minmax(110px, 1fr) minmax(96px, 120px);
  }

  .ig-room-physics-row + .ig-room-physics-row {
    border-top: 1px solid color-mix(in srgb, var(--mv-divider) 65%, transparent);
  }

  .ig-room-physics-name {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .ig-room-physics-cell {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .ig-inline-cell-label {
    display: none;
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  /* ── Nested Planner Disclosure ─────────────────────────────────────────── */
  .ig-planner-disclosure {
    border: 1px solid var(--mv-divider);
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-recessed);
    padding: 0;
  }

  .ig-planner-summary {
    list-style: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    cursor: pointer;
    font-size: var(--mv-font-m);
    font-weight: 600;
    color: var(--primary-text-color, #212121);
  }

  .ig-planner-summary::-webkit-details-marker {
    display: none;
  }

  .ig-planner-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 2px 10px 10px;
  }

  /* ── Gateway Management, Pairing & Paired Units ────────────────────────── */
  .ig-reload-banner.is-workspace {
    padding: 12px 16px 0;
  }

  .ig-gw-mgmt,
  .ig-gw-empty-onboarding {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }

  .ig-gw-empty-onboarding {
    align-items: flex-start;
    padding: 14px;
    border-radius: var(--mv-radius-m);
    background: var(--mv-surface-tonal);
  }

  .ig-gw-empty-head,
  .ig-gw-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 10px;
    width: 100%;
    min-width: 0;
  }

  .ig-gw-empty-title-wrap {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .ig-gw-empty-title-wrap ha-icon {
    color: var(--mv-primary-accent);
    --mdc-icon-size: 20px;
    flex-shrink: 0;
  }

  .ig-gw-empty-title {
    margin: 0;
    font-size: var(--mv-font-l);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .ig-gw-head-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .ig-gw-hw-sub {
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-tight);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .ig-gw-chips {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
  }

  .ig-gw-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .ig-gw-actions .mv-btn-secondary {
    min-height: 36px;
    padding: 7px 14px;
    font-size: var(--mv-font-m);
    --mdc-icon-size: 17px;
    max-width: 100%;
  }

  .ig-gw-empty-onboarding .mv-btn-secondary:where(:not(.is-danger)) {
    background: var(--mv-surface-card);
  }

  .ig-gw-action-error.is-empty:not(:first-child),
  .ig-dialog-error.is-empty:not(:first-child) {
    margin-block-start: -10px;
  }

  .ig-paired-disclosure {
    display: flex;
    flex-direction: column;
    border-top: 1px solid var(--mv-divider);
    padding-top: 4px;
    min-width: 0;
  }

  .ig-paired-toggle {
    appearance: none;
    box-sizing: border-box;
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin: 0;
    padding: 8px 4px;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    text-align: start;
    cursor: pointer;
    transition: background-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .ig-paired-toggle:hover {
    background: var(--mv-state-hover);
  }

  .ig-paired-toggle-lead {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .ig-paired-toggle-lead ha-icon {
    width: 18px;
    height: 18px;
    --mdc-icon-size: 18px;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .ig-paired-toggle-trail {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .ig-paired-list {
    display: flex;
    flex-direction: column;
    padding-top: 4px;
    min-width: 0;
  }

  .ig-paired-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 10px;
    padding: 7px 4px;
    min-width: 0;
  }

  .ig-paired-row + .ig-paired-row {
    border-top: 1px solid color-mix(in srgb, var(--mv-divider) 65%, transparent);
  }

  .ig-paired-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    flex: 1 1 140px;
    min-width: 0;
  }

  .ig-paired-unbind-btn {
    flex-shrink: 0;
    max-width: 100%;
  }

  .ig-advanced-rate-row {
    padding-top: 12px;
    border-top: 1px solid var(--mv-divider);
  }

  /* ── Open-Source Support Footer ────────────────────────────────────────── */
  .ig-support-footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 3px 7px;
    padding-top: 10px;
    border-top: 1px solid var(--mv-divider);
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    min-width: 0;
  }

  .ig-support-footer.is-workspace {
    padding: 12px 16px;
  }

  .ig-support-prefix {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .ig-support-links {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px;
    margin-inline-start: -3px;
    min-width: 0;
  }

  .ig-support-sep {
    user-select: none;
  }

  .mv-chip.ig-ws-pairing-chip {
    display: block;
    max-width: 112px;
    padding-block: 3px;
    line-height: 1.333;
    text-align: start;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ig-ws-nav-btn:has(.ig-ws-pairing-chip) {
    flex-wrap: wrap;
    row-gap: 4px;
  }

  .ig-ws-nav-btn:has(.ig-ws-pairing-chip) .ig-ws-nav-lead {
    flex: 1 0 100%;
  }

  .ig-ws-nav-btn:has(.ig-ws-pairing-chip) .ig-ws-nav-trail {
    box-sizing: border-box;
    width: 100%;
    padding-inline-start: 26px;
    justify-content: flex-start;
  }

  .ig-ws-nav-btn:has(.ig-ws-pairing-chip) .mv-chip.ig-ws-pairing-chip {
    max-width: 100%;
  }

  /* ── External Link Row (Rescan) ────────────────────────────────────────── */
  .ig-link-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 12px;
    padding-top: 10px;
    border-top: 1px solid var(--mv-divider);
  }

  .ig-link-btn {
    text-decoration: none;
    white-space: nowrap;
  }

  /* ── Save / Discard Bar ────────────────────────────────────────────────── */
  .ig-save-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 10px;
    padding-top: 10px;
    border-top: 1px solid var(--mv-divider);
  }

  .ig-save-status {
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--primary-text-color, #212121);
  }

  .ig-save-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-inline-start: auto;
  }

  /* ── Split-Pane Settings Workspace (layout: "workspace") ───────────────── */
  ha-card.ig-ws-card {
    padding: 0;
    overflow: visible;
  }

  .ig-ws-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 10px;
    padding: 10px 12px;
    border-bottom: 1px solid var(--mv-divider);
    border-start-start-radius: inherit;
    border-start-end-radius: inherit;
  }

  .ig-ws-header-lead {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .ig-ws-header-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .ig-ws-header-sub {
    display: none;
    margin: 0;
    font-size: var(--mv-font-s);
    line-height: 1.3;
    color: var(--mv-subtle-muted);
  }

  .ig-ws-header-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-inline-start: auto;
  }

  .ig-ws-mobile-nav {
    display: grid;
    grid-template-columns: 1fr;
    gap: 6px 8px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--mv-divider);
    background: var(--mv-surface-recessed);
  }

  .ig-ws-mobile-nav.has-subpage {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .ig-ws-mobile-field {
    display: flex;
    flex-direction: column;
    gap: 0;
    min-width: 0;
  }

  .ig-ws-mobile-nav .ig-select {
    height: 36px;
    min-height: 36px;
    padding-block: 4px;
  }

  .ig-ws-dirty-guard {
    margin: 10px 14px 0;
    align-items: center;
  }

  .ig-ws-dirty-guard-text {
    margin: 0;
    flex: 1 1 200px;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: var(--mv-lh-normal);
    color: var(--primary-text-color, #212121);
    overflow-wrap: break-word;
  }

  .ig-ws-dirty-guard-actions {
    flex-shrink: 0;
  }

  .ig-ws-dirty-stay,
  .ig-ws-dirty-discard {
    white-space: nowrap;
  }

  .ig-ws-split {
    display: grid;
    grid-template-columns: 1fr;
    min-width: 0;
  }

  .ig-ws-sidebar {
    display: none;
    flex-direction: column;
    gap: 14px;
    padding: 12px 10px;
    border-inline-end: 1px solid var(--mv-divider);
    background: color-mix(in srgb, var(--mv-surface-recessed) 55%, var(--mv-surface-card));
    min-width: 0;
  }

  .ig-ws-nav-group {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .ig-ws-nav-group-sep {
    padding-top: 12px;
    border-top: 1px solid var(--mv-divider);
  }

  .ig-ws-group-title {
    padding: 0 8px 4px;
    font-size: var(--mv-font-s);
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--mv-subtle-muted);
  }

  .ig-ws-nav-list,
  .ig-ws-room-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .ig-ws-nav-btn,
  .ig-ws-branch-btn {
    appearance: none;
    box-sizing: border-box;
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 36px;
    margin: 0;
    padding: 7px 9px;
    border: 1px solid transparent;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-m);
    font-weight: 500;
    line-height: 1.25;
    text-align: start;
    cursor: pointer;
    transition:
      background-color var(--mv-dur-fast) var(--mv-ease-standard),
      border-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .ig-ws-nav-btn:hover,
  .ig-ws-branch-btn:hover {
    background: var(--mv-state-hover);
  }

  .ig-ws-nav-btn.is-active {
    background: var(--mv-active-fill);
    border-color: color-mix(in srgb, var(--mv-primary-accent) 45%, transparent);
    box-shadow: inset 3px 0 0 0 var(--mv-primary-accent);
    font-weight: 600;
  }

  .ig-ws-nav-btn.is-active .ig-ws-nav-icon {
    color: var(--mv-primary-accent);
  }

  .ig-ws-nav-lead {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex: 1 1 0;
    min-width: 0;
  }

  .ig-ws-nav-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    --mdc-icon-size: 18px;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .ig-ws-nav-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }

  .ig-ws-nav-trail {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex-shrink: 0;
  }

  .ig-ws-nav-meta {
    font-size: var(--mv-font-s);
    font-weight: 500;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .ig-ws-branch-btn {
    justify-content: flex-start;
    min-height: 32px;
    padding: 5px 8px;
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  .ig-ws-branch-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    --mdc-icon-size: 16px;
    transition: transform var(--mv-dur-fast) var(--mv-ease-standard);
    flex-shrink: 0;
  }

  .ig-ws-branch-chevron.is-open {
    transform: rotate(90deg);
  }

  .ig-ws-branch-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ig-ws-room-branch {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .ig-ws-room-btn {
    padding-inline-start: 10px;
    min-height: 34px;
  }

  .ig-ws-room-btn.is-expanded {
    font-weight: 600;
  }

  .ig-ws-room-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    --mdc-icon-size: 15px;
    color: var(--mv-subtle-muted);
    transition: transform var(--mv-dur-fast) var(--mv-ease-standard);
    flex-shrink: 0;
  }

  .ig-ws-room-chevron.is-open {
    transform: rotate(90deg);
  }

  .ig-ws-subpage-list {
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding-inline-start: 22px;
    padding-block: 2px 4px;
    min-width: 0;
  }

  .ig-ws-subpage-btn {
    min-height: 32px;
    padding: 5px 10px;
    font-size: var(--mv-font-m);
    color: var(--mv-subtle-muted);
  }

  .ig-ws-subpage-btn:hover,
  .ig-ws-subpage-btn.is-active {
    color: var(--primary-text-color, #212121);
  }

  .ig-embed-state {
    display: block;
    min-width: 0;
  }

  .ig-ws-status-dot {
    width: 7px;
    height: 7px;
    border-radius: var(--mv-radius-pill);
    flex-shrink: 0;
  }

  .ig-ws-status-dot.tone-ok {
    background: var(--mv-recovery-accent);
  }

  .ig-ws-status-dot.tone-error {
    background: var(--mv-error-accent);
  }

  .ig-ws-status-dot.tone-muted {
    background: var(--mv-subtle-muted);
  }

  .ig-ws-main {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .ig-ws-form {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-width: 0;
  }

  .ig-ws-detail-body {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 18px 20px 20px;
    flex: 1 1 auto;
    min-width: 0;
  }

  .ig-ws-detail-head {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .ig-ws-detail-title {
    margin: 0;
    font-size: var(--mv-font-l);
    font-weight: 700;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
  }

  .ig-ws-detail-desc {
    margin: 0;
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
  }

  .ig-ws-section-fields {
    container-type: inline-size;
    container-name: ig-section;
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
  }

  .ig-ws-save-bar {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 12px;
    min-height: 58px;
    padding: 12px 20px;
    border-top: 1px solid var(--mv-divider);
    background: color-mix(in srgb, var(--mv-surface-recessed) 55%, var(--mv-surface-card));
  }

  .ig-ws-save-hint {
    font-size: var(--mv-font-s);
    font-weight: 500;
    color: var(--mv-subtle-muted);
    flex: 1 1 180px;
    min-width: 0;
  }

  .ig-ws-room-head {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--mv-divider);
    min-width: 0;
  }

  .ig-ws-room-top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px 12px;
    min-width: 0;
  }

  .ig-ws-room-title-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 8px;
    min-width: 0;
  }

  .ig-ws-crumb-room,
  .ig-ws-crumb-sep {
    font-size: var(--mv-font-m);
    font-weight: 500;
    color: var(--mv-subtle-muted);
  }

  .ig-ws-room-menu-anchor {
    flex-shrink: 0;
  }

  .ig-ws-room-menu-btn {
    width: 36px;
    height: 36px;
    min-height: 36px;
    padding: 0;
    border-radius: var(--mv-radius-pill);
    --mdc-icon-size: 20px;
  }

  .ig-ws-room-menu-btn.is-active {
    background: var(--mv-active-fill);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .ig-ws-room-menu .mv-menu-item > ha-icon:last-child:not(:first-child) {
    margin-inline-start: auto;
    --mdc-icon-size: 15px;
    opacity: 0.78;
  }

  .ig-ws-tabpanel {
    min-width: 0;
  }

  @container ig-section (min-width: 33.75rem) {
    .ig-field-row,
    .ig-link-row {
      display: grid;
      grid-template-columns: minmax(180px, 1fr) auto;
      align-items: center;
      gap: 4px 20px;
    }

    .ig-field-row > .ig-field-control {
      justify-content: flex-end;
    }

    .ig-field-row .ig-select {
      width: clamp(220px, 36cqi, 320px);
    }

    .ig-field-row .ig-input-wrap {
      justify-content: flex-end;
    }

    .ig-field-row .ig-input-compact {
      width: 112px;
      max-width: 112px;
    }

    .ig-field-row .ig-segmented {
      justify-content: flex-end;
    }
  }

  @container ig-settings-card (min-width: 45rem) {
    .ig-ws-header {
      padding: 14px 16px;
      gap: 10px 12px;
    }

    .ig-ws-header-sub {
      display: block;
    }

    .ig-ws-mobile-nav {
      display: none;
    }

    .ig-ws-split {
      grid-template-columns: clamp(13.5rem, 27cqi, 17rem) minmax(0, 1fr);
      min-height: 540px;
    }

    .ig-ws-sidebar {
      display: flex;
    }
  }

  @container ig-settings-card (max-width: 36rem) {
    .ig-ws-room-head .ig-ws-detail-desc {
      display: none;
    }

    .ig-ws-room-head {
      padding-bottom: 8px;
    }
  }

  @container ig-section (max-width: 32.5rem) {
    .ig-field-grid,
    .ig-planner-grid,
    .ig-room-physics-row,
    .ig-room-physics-row.is-volumes-only {
      grid-template-columns: 1fr;
    }

    .ig-room-physics-row {
      gap: 6px;
    }

    .ig-room-physics-name {
      padding-top: 0;
    }

    .ig-inline-cell-label {
      display: block;
    }
  }

  @container ig-settings-card (max-width: 32.5rem) {
    .ig-disclosure-body {
      padding-inline-start: 0;
    }

    .ig-ws-detail-body {
      padding: 12px 12px 16px;
    }

    .ig-ws-save-bar {
      padding: 10px 12px;
    }
  }

  @media (pointer: coarse) {
    .ig-move-btn {
      min-width: 38px;
      min-height: 38px;
    }

    .ig-input,
    .ig-select {
      min-height: 40px;
    }

    .ig-ws-nav-btn {
      min-height: 40px;
    }
  }

  @media (forced-colors: active) {
    .ig-gw-empty-onboarding,
    .ig-din-preview,
    .ig-ws-dirty-guard {
      border: 1px solid CanvasText;
    }

    .ig-input,
    .ig-select {
      border-color: ButtonBorder;
      background: Field;
      color: FieldText;
    }

    .ig-dirty-dot {
      forced-color-adjust: none;
      background: Highlight;
    }

    .ig-ws-nav-btn.is-active {
      forced-color-adjust: none;
      border: 2px solid Highlight;
      background: Highlight;
      color: HighlightText;
      box-shadow: none;
    }

    .ig-ws-nav-btn.is-active .ig-ws-nav-icon,
    .ig-ws-nav-btn.is-active .ig-ws-nav-meta,
    .ig-ws-nav-btn.is-active .ig-issue-icon,
    .ig-ws-nav-btn.is-active .ig-ws-room-chevron {
      color: HighlightText;
    }

    .ig-ws-nav-btn.is-active .ig-dirty-dot {
      background: HighlightText;
    }

    .ig-ws-nav-btn.is-active .ig-ws-pairing-chip {
      forced-color-adjust: auto;
      background: Canvas;
      color: CanvasText;
      border-color: HighlightText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .ig-disclosure-btn,
    .ig-paired-toggle,
    .ig-chevron,
    .ig-disclosure-body,
    .ig-input,
    .ig-select,
    .ig-ws-nav-btn,
    .ig-ws-branch-btn,
    .ig-ws-branch-chevron,
    .ig-ws-room-chevron {
      animation: none;
      transition: none;
    }
  }
`;
