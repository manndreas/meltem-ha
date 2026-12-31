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
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .ig-disclosure-sub {
    font-size: var(--mv-font-xs);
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
    font-size: var(--mv-font-xs);
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--mv-subtle-muted);
  }

  .ig-field-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
    gap: 12px 14px;
    min-width: 0;
  }

  .ig-planner-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(135px, 1fr));
    gap: 10px 12px;
    min-width: 0;
  }

  .ig-field {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .ig-label {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
  }

  .ig-hint {
    margin: 0;
    font-size: var(--mv-font-xs);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .ig-error-text {
    margin: 0;
    font-size: var(--mv-font-xs);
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
    min-height: 36px;
    padding: 6px 10px;
    border-radius: var(--mv-radius-s);
    border: 1px solid var(--mv-control-border);
    background: var(--mv-surface-card);
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-s);
    line-height: 1.3;
    font-variant-numeric: tabular-nums;
    transition:
      border-color var(--mv-dur-fast) var(--mv-ease-standard),
      background-color var(--mv-dur-fast) var(--mv-ease-standard);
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
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    white-space: nowrap;
    flex-shrink: 0;
  }

  .ig-input-compact {
    max-width: 112px;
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
    font-size: var(--mv-font-xs);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    flex-shrink: 0;
  }

  .ig-room-name {
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .ig-room-meta {
    font-size: var(--mv-font-xs);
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

  /* ── Per-Room Physics List ─────────────────────────────────────────────── */
  .ig-room-physics-list {
    display: flex;
    flex-direction: column;
    border-top: 1px solid var(--mv-divider);
    min-width: 0;
  }

  .ig-room-physics-row {
    display: grid;
    grid-template-columns: minmax(110px, 1fr) minmax(96px, 120px) minmax(160px, 1.3fr);
    align-items: start;
    gap: 8px 12px;
    padding: 9px 2px;
    border-bottom: 1px solid var(--mv-divider);
    min-width: 0;
  }

  .ig-room-physics-name {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding-top: 7px;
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
    font-size: var(--mv-font-xs);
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
    font-size: var(--mv-font-s);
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
    font-size: var(--mv-font-xs);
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

  @container ig-section (max-width: 520px) {
    .ig-disclosure-body {
      padding-inline-start: 0;
    }

    .ig-room-physics-row {
      grid-template-columns: 1fr;
      gap: 6px;
    }

    .ig-room-physics-name {
      padding-top: 0;
    }

    .ig-inline-cell-label {
      display: block;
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
  }

  @media (forced-colors: active) {
    .ig-input,
    .ig-select {
      border-color: ButtonBorder;
      background: Field;
      color: FieldText;
    }

    .ig-dirty-dot {
      background: Highlight;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .ig-disclosure-btn,
    .ig-chevron,
    .ig-disclosure-body,
    .ig-input,
    .ig-select {
      animation: none;
      transition: none;
    }
  }
`;
