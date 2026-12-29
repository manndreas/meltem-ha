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
    max-width: 100%;
  }

  .us-unit-name {
    color: var(--mv-subtle-muted);
    max-width: min(160px, 100%);
  }

  .us-mode-hint-text {
    font-size: var(--mv-font-xs);
    font-weight: 500;
    line-height: var(--mv-lh-normal);
    color: var(--primary-text-color, #212121);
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
    min-width: 0;
  }

  /* Elevate active container-query section above sibling sections while a tooltip is open. */
  .us-section:has(mv-tooltip[data-open]) {
    position: relative;
    z-index: 25;
  }

  /* ── Visual Control Curve SVG ───────────────────────────────────────────── */
  .us-curve-wrap {
    border-radius: var(--mv-radius-m);
    border: none;
    background: var(--mv-surface-recessed);
    padding: 8px 8px 6px;
  }

  .us-curve-plot-head {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    min-width: 0;
    margin-block-end: 4px;
  }

  .us-curve-svg {
    display: block;
    width: 100%;
    height: auto;
    max-height: 140px;
  }

  /* 14.5px within viewBox="0 0 300 132" stays >= 12px even at 320px viewport width. */
  .us-svg-label {
    font-size: 14.5px;
    fill: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .us-svg-trigger,
  .us-svg-level {
    font-size: 14.5px;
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

  /* ── Stepper Controls Grid ──────────────────────────────────────────────── */
  .us-fields-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }

  .us-field {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    padding: 9px 10px;
    border-radius: var(--mv-radius-m);
    border: none;
    background: var(--mv-surface-tonal);
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .us-field.is-dirty {
    background: var(--mv-active-fill);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .us-field.is-invalid {
    background: var(--mv-tint-error);
    box-shadow: inset 0 0 0 1.5px var(--mv-error-accent);
  }

  .us-field-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }

  .us-field-label {
    display: block;
    min-width: 0;
    min-height: 20px;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    line-height: 20px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .us-dirty-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--mv-primary-accent);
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
    background: var(--mv-surface-recessed);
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
    opacity: 0.55;
    cursor: not-allowed;
  }

  /* Retain >= 3:1 control border for WCAG 2.1 SC 1.4.11 numeric input boundary. */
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
    border: 1px solid var(--mv-control-border);
    background: var(--mv-surface-card);
    cursor: text;
    transition: border-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .us-num-inner {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 3px;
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

  .us-field.is-invalid .us-num-wrap {
    border-color: var(--mv-error-accent);
  }

  .us-field.is-invalid .us-num-wrap:focus-within {
    border-color: var(--mv-error-accent);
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
    width: 4.4ch;
    max-width: 100%;
    min-width: max(24px, 2.6ch);
    min-height: 24px;
    height: 100%;
    flex: 0 1 auto;
    margin: 0;
    padding: 0;
    border: none;
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-s);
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
    min-width: 4.4ch;
  }

  .us-num-unit {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.2;
    color: var(--secondary-text-color, #727272);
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
    gap: 6px;
    min-width: 0;
    min-height: 20px;
    font-size: var(--mv-font-xs);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    line-height: 1.25;
  }

  .us-field-foot > span:first-child {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .us-m3h-hint {
    font-weight: 600;
    color: var(--primary-text-color, #212121);
  }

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

  .us-write-tag.is-pending,
  .us-write-tip.is-pending ha-icon {
    color: var(--mv-supply-accent);
  }

  .us-write-tip.is-warn ha-icon {
    color: var(--mv-warn-accent);
  }

  .us-write-tip.is-error ha-icon {
    color: var(--error-color, #e53935);
  }

  /* ── Collapsible Curve & 230V Disclosure Rows (Material 3 tonal surfaces) ── */
  .us-disclosure-btn {
    flex-wrap: wrap;
    gap: 6px 8px;
    padding: 10px 12px;
    border-radius: var(--mv-radius-m);
    border: none;
    background: var(--mv-surface-tonal);
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .us-disclosure-btn:hover:not(:disabled) {
    background: var(--mv-surface-tonal-hover);
  }

  .us-disclosure-btn.is-dirty {
    background: var(--mv-active-fill);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .us-disclosure-btn.is-dirty:hover:not(:disabled) {
    background: var(--mv-active-fill-hover);
  }

  .us-disclosure-btn.is-invalid {
    background: var(--mv-tint-error);
    box-shadow: inset 0 0 0 1.5px var(--mv-error-accent);
  }

  .us-disclosure-btn.is-invalid:hover:not(:disabled) {
    background: color-mix(in srgb, var(--error-color, #e53935) 20%, var(--mv-surface-card));
  }

  .us-disclosure-btn .mv-chip:not(.is-ok):not(.is-warn):not(.is-info):not(.is-error) {
    background: var(--mv-surface-card);
  }

  .us-unsaved-chip {
    background: var(--mv-surface-card);
    color: var(--primary-text-color, #212121);
    box-shadow: inset 0 0 0 1px var(--mv-primary-accent);
  }

  .us-disclosure-left {
    flex: 1 1 140px;
  }

  .us-disclosure-left > ha-icon.us-curve-icon {
    color: color-mix(
      in srgb,
      var(--us-accent, var(--mv-primary-accent)) 78%,
      var(--primary-text-color, #212121)
    );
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
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .us-disclosure-sub {
    font-size: var(--mv-font-xs);
    font-weight: 500;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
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
    gap: 10px;
    padding-block-start: 2px;
    animation: mv-panel-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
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
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
  }

  .us-optin-text {
    flex: 1 1 200px;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  /* Compact 1-line admin footnote when 230 V external input is disabled. */
  .us-ext-footnote {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 10px;
    padding: 2px 4px;
    font-size: var(--mv-font-xs);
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
    font-size: var(--mv-font-xs);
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

  @container (min-width: 780px) {
    .us-curves-grid.has-two {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
      align-items: start;
    }

    .us-curves-grid:not(.has-two) .us-section {
      max-width: 680px;
    }

    .us-curves-grid .us-curve-svg {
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

  @container us-section (max-width: 340px) {
    .us-field {
      padding-inline: 7px;
    }

    .us-step-btn {
      width: 28px;
      height: 28px;
    }

    .us-num-wrap {
      height: 28px;
      padding-inline: 4px;
    }

    .us-num-input:focus {
      min-width: 3.4ch;
    }
  }

  @container us-section (max-width: 300px) {
    .us-fields-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @media (forced-colors: active) {
    .us-curve-wrap,
    .us-field,
    .us-optin-box {
      border: 1px solid CanvasText;
    }

    .us-field.is-dirty,
    .us-field.is-invalid {
      border: 2px solid Highlight;
    }

    .us-step-btn,
    .us-disclosure-btn {
      border: 1px solid ButtonBorder;
    }

    .us-disclosure-btn.is-dirty,
    .us-disclosure-btn.is-invalid {
      border: 2px solid Highlight;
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

    .us-unsaved-chip {
      border: 1px solid Highlight;
    }

    .us-live-dot,
    .us-dirty-dot {
      border: 1px solid CanvasText;
      background: CanvasText;
    }

    .us-live-dot.is-active,
    .us-dirty-dot {
      border-color: Highlight;
      background: Highlight;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .us-field,
    .us-step-btn,
    .us-num-wrap,
    .us-disclosure-btn,
    .us-chevron {
      transition: none;
    }

    .us-disclosure-body {
      animation: none;
    }
  }
`;
