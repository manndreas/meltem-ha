/**
 * Styles for `custom:meltem-unit-settings-card`.
 */

import { css } from "lit";

export const UNIT_SETTINGS_STYLES = css`
  ha-card {
    --mv-stack-gap: 10px;
  }

  .us-header-meta {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
  }

  .us-unit-name {
    color: var(--secondary-text-color);
    max-width: 160px;
  }

  .us-mode-chip {
    white-space: nowrap;
  }

  .us-mode-hint-text {
    font-size: var(--mv-font-xs);
    font-weight: 500;
    line-height: var(--mv-lh-normal);
    color: var(--primary-text-color);
    overflow-wrap: anywhere;
  }

  .us-curves-grid {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .us-section {
    container-type: inline-size;
    container-name: us-section;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  /* ── Visual Control Curve SVG ───────────────────────────────────────────── */
  .us-curve-wrap {
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-divider);
    background: color-mix(in srgb, var(--mv-surface-subtle) 75%, transparent);
    padding: 6px 8px 4px;
  }

  .us-curve-plot-head {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    margin-bottom: 4px;
  }

  .us-curve-svg {
    display: block;
    width: 100%;
    height: auto;
    max-height: 136px;
  }

  .us-svg-label {
    font-size: 12.5px;
    fill: var(--secondary-text-color, #6b7280);
    font-variant-numeric: tabular-nums;
  }

  .us-svg-trigger {
    font-size: 12.5px;
    font-weight: 700;
    fill: var(--primary-text-color, #111827);
    font-variant-numeric: tabular-nums;
  }

  .us-svg-level {
    font-size: 12.5px;
    font-weight: 700;
    fill: var(--primary-text-color, #111827);
    font-variant-numeric: tabular-nums;
  }

  button.us-live-chip {
    appearance: none;
    font-family: inherit;
    min-height: 24px;
    cursor: pointer;
    transition: border-color 0.15s ease, background-color 0.15s ease;
  }

  button.us-live-chip:hover {
    border-color: var(--primary-color, #03a9f4);
    background: var(--mv-hover-bg);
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
    gap: 7px;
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
    gap: 8px;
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

  .us-field-label-btn {
    appearance: none;
    display: inline-flex;
    align-items: center;
    gap: 2px;
    min-width: 0;
    min-height: 24px;
    padding: 0;
    border: none;
    background: transparent;
    color: var(--secondary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.25;
    text-align: start;
    cursor: pointer;
    transition: color 0.15s ease;
  }

  .us-field-label-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .us-field-label-btn:hover {
    color: var(--primary-text-color);
  }

  .us-field-label-btn:hover .mv-drill-icon {
    opacity: 1;
    color: var(--primary-text-color);
  }

  :host(:dir(rtl)) .us-field-label-btn .mv-drill-icon {
    transform: scaleX(-1);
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
    color: var(--primary-text-color);
    background: var(--mv-hover-bg);
  }

  .us-step-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .us-num-wrap {
    position: relative;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    flex: 1 1 auto;
    min-width: 0;
    height: 30px;
    padding-inline: 6px;
    border-radius: var(--mv-radius-s);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-card);
    cursor: text;
  }

  .us-num-inner {
    display: inline-flex;
    align-items: baseline;
    justify-content: center;
    gap: 3px;
    max-width: 100%;
    min-width: 0;
  }

  .us-num-wrap:focus-within {
    border-color: var(--primary-color, #03a9f4);
  }

  .us-num-wrap:has(.us-num-input:focus-visible) {
    border-color: var(--primary-color, #03a9f4);
    outline: var(--mv-focus-ring);
    outline-offset: 1px;
  }

  .us-num-input {
    box-sizing: border-box;
    width: 4.4ch;
    max-width: 100%;
    min-width: 2.2ch;
    flex: 0 1 auto;
    height: auto;
    margin: 0;
    padding: 0;
    border: none;
    background: transparent;
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-s);
    font-weight: 700;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
    text-align: end;
    appearance: textfield;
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
    line-height: 1.2;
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
    color: var(--mv-warn-accent);
  }

  .us-write-tag.is-error {
    color: var(--error-color, #e53935);
  }

  .us-write-tip {
    --mv-tip-size: 20px;
    --mv-tip-gap: 0px;
    --mv-tip-font-size: 13px;
    --mdc-icon-size: 13px;
    flex-shrink: 0;
  }

  .us-write-tip.is-confirmed ha-icon {
    color: var(--success-color, #10b981);
  }

  .us-write-tip.is-pending ha-icon {
    color: var(--info-color, #0288d1);
  }

  .us-write-tip.is-warn ha-icon {
    color: var(--mv-warn-accent);
  }

  .us-write-tip.is-error ha-icon {
    color: var(--error-color, #e53935);
  }

  /* ── Collapsible Curve & 230V Disclosure Rows ───────────────────────────── */
  .us-disclosure-btn {
    appearance: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 8px;
    width: 100%;
    padding: 9px 11px;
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

  .us-disclosure-btn.is-dirty {
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 70%, transparent);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 7%, var(--mv-surface-subtle));
  }

  .us-disclosure-btn.is-invalid {
    border-color: color-mix(in srgb, var(--error-color, #e53935) 75%, transparent);
    background: color-mix(in srgb, var(--error-color, #e53935) 7%, var(--mv-surface-subtle));
  }

  .us-disclosure-btn:hover {
    border-color: var(--primary-color, #03a9f4);
    background: var(--mv-hover-bg);
  }

  .us-disclosure-btn .mv-chip:not(.is-ok):not(.is-warn):not(.is-info):not(.is-error) {
    background: var(--mv-surface-card);
  }

  .us-disclosure-left {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1 1 140px;
  }

  .us-disclosure-left > ha-icon {
    --mdc-icon-size: 18px;
    color: var(--secondary-text-color);
    flex-shrink: 0;
  }

  .us-disclosure-left > ha-icon.us-curve-icon {
    color: var(--us-accent, var(--mv-primary-accent));
  }

  .us-disclosure-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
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
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color);
  }

  .us-disclosure-sub {
    font-size: var(--mv-font-xs);
    font-weight: 500;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .us-row-issue-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    --mdc-icon-size: 15px;
    line-height: 1;
    flex-shrink: 0;
  }

  .us-row-issue-icon.is-error {
    color: var(--error-color, #e53935);
  }

  .us-row-issue-icon.is-warn {
    color: var(--mv-warn-accent);
  }

  .us-disclosure-right {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    margin-inline-start: auto;
  }

  .us-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    --mdc-icon-size: 18px;
    line-height: 1;
    color: var(--secondary-text-color);
    flex-shrink: 0;
  }

  .us-disclosure-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding-top: 2px;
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
      gap: 12px;
      align-items: start;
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

  @container us-section (max-width: 480px) {
    .us-fields-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .us-fields-grid > .us-field:first-child:nth-last-child(3) {
      grid-column: 1 / -1;
    }
  }

  @container us-section (max-width: 280px) {
    .us-fields-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .us-field,
    .us-step-btn,
    .us-disclosure-btn,
    .us-field-label-btn,
    button.us-live-chip {
      transition: none;
    }
  }
`;
