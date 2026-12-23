/**
 * Styles for `custom:meltem-unit-settings-card`.
 */

import { css } from "lit";

export const UNIT_SETTINGS_STYLES = css`
  .us-curves-grid {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .us-section {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding-top: 10px;
    border-top: 1px solid var(--mv-divider);
  }

  .us-section:first-child {
    padding-top: 0;
    border-top: none;
  }

  .us-section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .us-section-title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: var(--mv-font-m);
    font-weight: 600;
    color: var(--primary-text-color);
  }

  .us-section-title ha-icon {
    --mdc-icon-size: 18px;
    color: var(--us-accent, var(--primary-color, #03a9f4));
  }

  /* ── Visual Control Curve SVG ───────────────────────────────────────────── */
  .us-curve-wrap {
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-divider);
    background: color-mix(in srgb, var(--mv-surface-subtle) 75%, transparent);
    padding: 6px 8px 4px;
  }

  .us-curve-svg {
    display: block;
    width: 100%;
    height: auto;
    max-height: 136px;
  }

  .us-svg-label {
    font-size: 12px;
    fill: var(--secondary-text-color, #6b7280);
    font-variant-numeric: tabular-nums;
  }

  .us-svg-trigger {
    font-size: 12px;
    font-weight: 700;
    fill: var(--primary-text-color, #111827);
    font-variant-numeric: tabular-nums;
  }

  .us-svg-level {
    font-size: 12px;
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .us-live-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  /* ── Stepper Controls Grid ──────────────────────────────────────────────── */
  .us-fields-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }

  .us-field {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
    padding: 8px 9px;
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
    transition: border-color 0.15s ease, background-color 0.15s ease;
  }

  .us-field.is-dirty {
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 70%, transparent);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 7%, transparent);
  }

  .us-field.is-invalid {
    border-color: color-mix(in srgb, var(--error-color, #e53935) 75%, transparent);
    background: color-mix(in srgb, var(--error-color, #e53935) 7%, transparent);
  }

  .us-field-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    min-width: 0;
  }

  .us-field-label {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--secondary-text-color);
    line-height: 1.25;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .us-dirty-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--primary-color, #03a9f4);
    flex-shrink: 0;
  }

  .us-stepper {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }

  .us-step-btn {
    appearance: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    padding: 0;
    border-radius: var(--mv-radius-s);
    border: 1px solid var(--mv-border-strong);
    background: var(--mv-surface-card);
    color: var(--primary-text-color);
    cursor: pointer;
    flex-shrink: 0;
    --mdc-icon-size: 16px;
    transition: border-color 0.15s ease, color 0.15s ease, background-color 0.15s ease;
  }

  .us-step-btn:hover:not(:disabled) {
    border-color: var(--primary-color, #03a9f4);
    color: var(--primary-color, #03a9f4);
    background: var(--mv-hover-bg);
  }

  .us-step-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .us-num-wrap {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 3px;
    flex: 1 1 auto;
    min-width: 0;
    height: 30px;
    padding-inline: 6px;
    border-radius: var(--mv-radius-s);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-card);
    cursor: text;
  }

  .us-num-wrap:focus-within {
    border-color: var(--primary-color, #03a9f4);
  }

  .us-num-input {
    box-sizing: border-box;
    width: 4.4ch;
    max-width: 100%;
    min-width: 2.2ch;
    flex: 0 1 auto;
    height: 100%;
    padding: 0;
    border: none;
    background: transparent;
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-s);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    text-align: end;
    -moz-appearance: textfield;
  }

  .us-num-input:focus-visible {
    outline: none;
  }

  .us-num-input:focus {
    min-width: 4.4ch;
  }

  .us-num-unit {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--secondary-text-color);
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
    justify-content: space-between;
    gap: 4px;
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
    line-height: 1.25;
  }

  .us-m3h-hint {
    font-weight: 600;
    color: var(--primary-text-color);
  }

  .us-write-tag {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-weight: 600;
    --mdc-icon-size: 13px;
  }

  .us-write-tag.is-confirmed {
    color: var(--success-color, #10b981);
  }

  .us-write-tag.is-pending {
    color: var(--info-color, #0288d1);
  }

  .us-write-tag.is-warn {
    color: var(--warning-color, #f59e0b);
  }

  .us-write-tag.is-error {
    color: var(--error-color, #e53935);
  }

  /* ── Collapsible 230V External Input ────────────────────────────────────── */
  .us-disclosure-btn {
    appearance: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    padding: 8px 10px;
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-s);
    font-weight: 600;
    cursor: pointer;
    text-align: start;
    transition: border-color 0.15s ease, background-color 0.15s ease;
  }

  .us-disclosure-btn:hover {
    border-color: var(--primary-color, #03a9f4);
    background: var(--mv-hover-bg);
  }

  .us-disclosure-left {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
  }

  .us-disclosure-left ha-icon {
    --mdc-icon-size: 18px;
    color: var(--secondary-text-color);
    flex-shrink: 0;
  }

  .us-disclosure-right {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .us-disclosure-body {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-top: 4px;
  }

  .us-optin-box {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 12px;
    padding: 10px 12px;
    border-radius: var(--mv-radius-m);
    border: 1px dashed var(--mv-border-strong);
    background: color-mix(in srgb, var(--mv-surface-subtle) 65%, transparent);
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--secondary-text-color);
  }

  .us-optin-text {
    flex: 1 1 200px;
    min-width: 0;
  }

  .us-toast {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 7px 10px;
    border-radius: var(--mv-radius-s);
    border: 1px solid color-mix(in srgb, var(--success-color, #10b981) 45%, transparent);
    background: color-mix(in srgb, var(--success-color, #10b981) 12%, transparent);
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--primary-text-color);
    --mdc-icon-size: 16px;
  }

  .us-toast ha-icon {
    color: var(--success-color, #10b981);
    flex-shrink: 0;
  }

  .us-toast.is-warn {
    border-color: color-mix(in srgb, var(--warning-color, #f59e0b) 50%, transparent);
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 13%, transparent);
  }

  .us-toast.is-warn ha-icon {
    color: var(--warning-color, #f59e0b);
  }

  .us-error-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .us-save-summary {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  @container (min-width: 780px) {
    .us-curves-grid.has-two {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 20px;
      align-items: start;
    }

    .us-curves-grid.has-two > .us-section {
      padding-top: 0;
      border-top: none;
    }

    .us-curves-grid.has-two > .us-section:nth-child(2) {
      padding-inline-start: 20px;
      border-inline-start: 1px solid var(--mv-divider);
    }

    .us-curves-grid.has-two .us-curve-svg {
      max-height: 164px;
    }

    .us-curves-grid:not(.has-two) .us-section {
      max-width: 680px;
    }

    .us-curves-grid:not(.has-two) .us-curve-svg {
      max-height: 164px;
    }
  }

  @container (max-width: 440px) {
    .us-fields-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .us-fields-grid > .us-field:first-child:nth-last-child(3) {
      grid-column: 1 / -1;
    }
  }

  @container (max-width: 290px) {
    .us-fields-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .us-field,
    .us-step-btn,
    .us-disclosure-btn {
      transition: none;
    }
  }
`;
