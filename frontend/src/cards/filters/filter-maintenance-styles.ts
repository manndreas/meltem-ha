/**
 * Scoped styles for `custom:meltem-filter-maintenance-card`.
 */

import { css } from "lit";

export const FILTER_MAINTENANCE_CARD_STYLES = css`
  .fm-post-error:not(.is-empty),
  .fm-action-error:not(.is-empty) {
    margin-block-end: 10px;
  }

  .fm-filter-list {
    display: flex;
    flex-direction: column;
  }

  .fm-filter-row {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
    padding: 12px 6px;
    border-block-end: 1px solid var(--mv-divider);
  }

  .fm-filter-row:first-child {
    padding-block-start: 4px;
  }

  .fm-filter-row:last-child {
    padding-block-end: 2px;
    border-block-end: none;
  }

  .fm-filter-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    min-width: 0;
  }

  .fm-filter-name-btn {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
    min-height: 28px;
    padding: 3px 6px;
    margin-block: -3px;
    margin-inline: -6px 0;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    cursor: pointer;
    text-align: start;
    text-decoration: none;
    transition:
      background-color var(--mv-dur-fast) var(--mv-ease-standard),
      color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .fm-filter-name-text {
    display: inline-flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 2px 6px;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .fm-filter-name-static {
    display: inline-flex;
    align-items: center;
    min-width: 0;
    max-width: 100%;
    min-height: 26px;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color);
  }

  .fm-filter-name-btn:hover:not(:disabled) {
    background: var(--mv-state-hover);
    color: var(--mv-primary-ink);
  }

  .fm-filter-name-btn:hover:not(:disabled) .mv-drill-icon {
    opacity: 1;
    color: var(--mv-primary-accent);
  }

  .fm-filter-name-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .fm-profile-tag {
    font-size: var(--mv-font-xs);
    font-weight: 500;
    color: var(--mv-subtle-muted);
  }

  .fm-status-readout {
    box-sizing: border-box;
    display: inline-flex;
    flex-direction: column;
    align-items: flex-end;
    justify-content: center;
    gap: 1px;
    margin: 0;
    margin-inline-start: auto;
    max-width: 100%;
    text-align: end;
    line-height: 1.25;
  }

  button.fm-status-readout {
    appearance: none;
    min-width: 24px;
    min-height: 28px;
    padding: 3px 6px;
    margin-block: -3px;
    margin-inline: auto -6px;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: inherit;
    font-family: inherit;
    cursor: pointer;
    transition: background-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  button.fm-status-readout:hover:not(:disabled) {
    background: var(--mv-state-hover);
  }

  button.fm-status-readout:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .fm-status-primary {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .fm-status-secondary {
    font-size: var(--mv-font-xs);
    font-weight: 400;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .fm-status-readout.is-muted {
    min-height: 24px;
  }

  .fm-filter-top > .mv-chip {
    margin-inline-start: auto;
  }

  .fm-bar-track {
    width: 100%;
    height: 6px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-recessed);
    overflow: hidden;
  }

  .fm-bar-fill {
    height: 100%;
    border-radius: var(--mv-radius-pill);
    transition: width var(--mv-dur-slow) var(--mv-ease-standard);
  }

  .fm-bar-fill.ok {
    background: var(--mv-recovery-accent);
  }

  .fm-bar-fill.soon {
    min-width: 6px;
    background: var(--mv-warn-accent);
  }

  .fm-bar-fill.due {
    background: var(--mv-error-accent);
  }

  .fm-filter-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 10px;
    margin-inline: -4px;
    font-size: var(--mv-font-xs);
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .fm-filter-meta > span {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 24px;
    max-width: 100%;
    padding-inline: 4px;
    overflow-wrap: anywhere;
  }

  .fm-meta-link {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
    min-height: 28px;
    max-width: 100%;
    padding: 2px 4px;
    margin-block: -2px;
    margin-inline: 0;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--mv-subtle-muted);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    font-weight: inherit;
    line-height: 1.25;
    font-variant-numeric: tabular-nums;
    text-align: start;
    overflow-wrap: anywhere;
    cursor: pointer;
    text-decoration: underline dotted;
    text-underline-offset: 2px;
    transition: color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .fm-meta-link:hover:not(:disabled) {
    color: var(--mv-primary-ink);
  }

  .fm-meta-link:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .fm-meta-last-change {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
  }

  .fm-source-tag {
    display: inline-flex;
    align-items: center;
    padding: 1px 6px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-tonal);
    color: var(--mv-subtle-muted);
    font-size: var(--mv-font-xs);
    font-weight: 500;
    line-height: 1.25;
    text-decoration: none;
  }

  .fm-article-code {
    display: inline-flex;
    align-items: center;
    padding: 1px 6px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-recessed);
    color: var(--primary-text-color);
    font-family: var(--code-font-family, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.25;
    font-variant-numeric: tabular-nums;
    text-decoration: none;
  }

  .fm-checked-badge {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    color: var(--mv-subtle-muted);
    font-weight: 500;
  }

  .fm-checked-badge ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 14px;
    block-size: 14px;
    --mdc-icon-size: 14px;
    color: var(--mv-recovery-accent);
    flex-shrink: 0;
  }

  /* ── Calm Half-Year Check Callout & Heating-Season Tip ──────────────────── */
  .fm-check-callout {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 10px;
    padding: 9px 11px;
    border-radius: var(--mv-radius-s);
    border-inline-start: 3px solid var(--mv-supply-accent);
    background: var(--mv-tint-info);
    color: var(--primary-text-color);
    font-size: var(--mv-font-xs);
    line-height: var(--mv-lh-normal);
  }

  .fm-check-callout-main {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    flex: 1 1 200px;
    min-width: 0;
  }

  .fm-check-callout-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 17px;
    block-size: 17px;
    --mdc-icon-size: 17px;
    margin-block-start: 1px;
    color: var(--mv-supply-accent);
    flex-shrink: 0;
  }

  .fm-check-callout-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .fm-check-callout-title {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color);
  }

  .fm-check-callout-hint {
    font-size: var(--mv-font-xs);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .fm-ack-btn {
    min-height: 32px;
    padding: 5px 12px;
    font-size: var(--mv-font-xs);
    background: var(--mv-surface-card);
    box-shadow: inset 0 0 0 1px var(--mv-supply-accent);
    flex-shrink: 0;
    align-self: center;
  }

  .fm-ack-btn:hover:not(:disabled) {
    background: var(--mv-active-fill-hover);
  }

  .fm-season-tip {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    padding: 2px 0;
    font-size: var(--mv-font-xs);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
  }

  .fm-season-tip ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 15px;
    block-size: 15px;
    --mdc-icon-size: 15px;
    margin-block-start: 2px;
    color: var(--mv-warn-accent);
    flex-shrink: 0;
  }

  /* ── Per-Unit History & Admin Logging Disclosure ────────────────────────── */
  .fm-row-history {
    margin-block-start: 2px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-tonal);
    overflow: clip;
  }

  .fm-row-history::details-content {
    interpolate-size: allow-keywords;
    overflow: clip;
    contain: layout;
  }

  .fm-row-history:not([open])::details-content {
    block-size: 0;
  }

  .fm-row-history-summary {
    list-style: none;
    display: flex;
    align-items: center;
    gap: 6px;
    min-height: 30px;
    padding: 6px 10px;
    color: var(--mv-subtle-muted);
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    cursor: pointer;
    user-select: none;
    transition:
      background-color var(--mv-dur-fast) var(--mv-ease-standard),
      color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .fm-row-history-summary::-webkit-details-marker {
    display: none;
  }

  .fm-row-history-summary:hover {
    background: var(--mv-surface-tonal-hover);
    color: var(--primary-text-color);
  }

  .fm-row-history-summary:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: -2px;
  }

  .fm-row-history-summary::before {
    content: "";
    inline-size: 14px;
    block-size: 14px;
    flex-shrink: 0;
    background-color: currentColor;
    mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E")
      no-repeat center / contain;
    rotate: -90deg;
  }

  :host(:dir(rtl)) .fm-row-history-summary::before {
    rotate: 90deg;
  }

  .fm-row-history[open] > .fm-row-history-summary::before {
    rotate: 0deg;
  }

  .fm-row-history-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 10px;
    border-block-start: 1px solid var(--mv-divider);
  }

  .fm-history-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .fm-history-item {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 6px 8px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-card);
    font-size: var(--mv-font-xs);
    line-height: var(--mv-lh-normal);
  }

  .fm-history-item-head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px 8px;
    color: var(--primary-text-color);
  }

  .fm-history-date {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  .fm-history-jump {
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .fm-history-note {
    margin: 0;
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .fm-history-empty {
    margin: 0;
    font-size: var(--mv-font-xs);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
  }

  /* ── Admin Filter-Change Form ───────────────────────────────────────────── */
  .fm-log-form {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding-block-start: 8px;
    border-block-start: 1px solid var(--mv-divider);
  }

  .fm-log-form-heading {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color);
  }

  .fm-quick-articles {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .fm-quick-article-btn {
    min-height: 28px;
    padding: 4px 10px;
    background: var(--mv-surface-card);
    font-size: var(--mv-font-xs);
  }

  .fm-form-field {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .fm-form-label {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color);
  }

  .fm-form-input {
    box-sizing: border-box;
    inline-size: 100%;
    min-height: 36px;
    padding: 6px 10px;
    border: 1px solid var(--mv-control-border);
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-card);
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: max(1rem, 1em);
    line-height: 1.3;
    transition: border-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .fm-form-input::placeholder {
    color: var(--mv-subtle-muted);
    opacity: 0.85;
  }

  .fm-form-input:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: 1px;
    border-color: var(--mv-primary-accent);
  }

  .fm-form-input:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .fm-form-checkbox-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 28px;
  }

  .fm-form-checkbox {
    inline-size: 24px;
    block-size: 24px;
    margin: 0;
    accent-color: var(--mv-primary-fill);
    cursor: pointer;
    flex-shrink: 0;
  }

  .fm-form-checkbox:disabled {
    cursor: not-allowed;
  }

  .fm-form-checkbox-label {
    font-size: var(--mv-font-xs);
    font-weight: 500;
    line-height: var(--mv-lh-normal);
    color: var(--primary-text-color);
    cursor: pointer;
  }

  .fm-form-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
  }

  .fm-form-submit {
    min-height: 36px;
  }

  /* ── Curated Meltem Reference Guide Footer Disclosure ───────────────────── */
  .fm-guide-disclosure {
    margin-block-start: 10px;
    border-radius: var(--mv-radius-m);
    background: var(--mv-surface-tonal);
    overflow: clip;
  }

  .fm-guide-disclosure::details-content {
    interpolate-size: allow-keywords;
    overflow: clip;
    contain: layout;
  }

  .fm-guide-disclosure:not([open])::details-content {
    block-size: 0;
  }

  .fm-guide-summary {
    list-style: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 36px;
    padding: 9px 12px;
    color: var(--primary-text-color);
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    cursor: pointer;
    user-select: none;
    transition: background-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .fm-guide-summary::-webkit-details-marker {
    display: none;
  }

  .fm-guide-summary:hover {
    background: var(--mv-surface-tonal-hover);
  }

  .fm-guide-summary:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: -2px;
  }

  .fm-guide-summary-start {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
  }

  .fm-guide-summary-start::before {
    content: "";
    inline-size: 16px;
    block-size: 16px;
    flex-shrink: 0;
    background-color: var(--mv-subtle-muted);
    mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E")
      no-repeat center / contain;
    rotate: -90deg;
  }

  :host(:dir(rtl)) .fm-guide-summary-start::before {
    rotate: 90deg;
  }

  .fm-guide-disclosure[open] > .fm-guide-summary .fm-guide-summary-start::before {
    rotate: 0deg;
  }

  .fm-guide-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 17px;
    block-size: 17px;
    --mdc-icon-size: 17px;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .fm-guide-body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 10px 12px 12px;
    border-block-start: 1px solid var(--mv-divider);
  }

  .fm-guide-section {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .fm-guide-subheading {
    font-size: var(--mv-font-xs);
    font-weight: 700;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color);
  }

  .fm-guide-bullets {
    margin: 0;
    padding-inline-start: 18px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: var(--mv-font-xs);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
  }

  .fm-ref-filter-list {
    list-style: none;
    margin: 2px 0 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .fm-ref-filter-item {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 8px 10px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-card);
    font-size: var(--mv-font-xs);
    line-height: var(--mv-lh-normal);
  }

  .fm-ref-filter-head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px 8px;
  }

  .fm-ref-filter-type {
    font-weight: 600;
    color: var(--primary-text-color);
  }

  .fm-ref-filter-class {
    color: var(--mv-subtle-muted);
  }

  .fm-ref-tag {
    display: inline-flex;
    align-items: center;
    padding: 1px 6px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-tonal);
    color: var(--mv-subtle-muted);
    font-size: var(--mv-font-xs);
    font-weight: 500;
  }

  .fm-ref-badge {
    display: inline-flex;
    align-items: center;
    padding: 1px 6px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-tonal);
    color: var(--mv-subtle-muted);
    font-size: var(--mv-font-xs);
    font-weight: 600;
  }

  .fm-ref-badge.is-standard {
    background: var(--mv-tint-ok);
    color: var(--primary-text-color);
  }

  .fm-disc-indicator {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: var(--mv-font-xs);
    color: var(--mv-subtle-muted);
  }

  .fm-disc-dot {
    inline-size: 9px;
    block-size: 9px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .fm-disc-dot.is-turquoise {
    background: var(--mv-outdoor-accent);
  }

  .fm-disc-dot.is-yellow {
    background: var(--mv-warn-accent);
  }

  .fm-ref-filter-note {
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  @media (prefers-reduced-motion: no-preference) {
    .fm-row-history-summary::before,
    .fm-guide-summary-start::before {
      transition: rotate var(--mv-dur-normal) var(--mv-ease-standard);
    }

    .fm-row-history::details-content,
    .fm-guide-disclosure::details-content {
      transition: block-size, content-visibility, display;
      transition-duration: var(--mv-dur-slow);
      transition-timing-function: var(--mv-ease-standard);
      transition-behavior: allow-discrete;
    }
  }

  @media (pointer: coarse) {
    button.fm-status-readout,
    .fm-ack-btn,
    .fm-quick-article-btn,
    .fm-row-history-summary,
    .fm-guide-summary {
      min-height: 44px;
    }

    .fm-form-input,
    .fm-form-submit {
      min-height: 44px;
    }
  }

  @media (forced-colors: active) {
    .fm-bar-track,
    .fm-check-callout,
    .fm-row-history,
    .fm-guide-disclosure,
    .fm-ref-filter-item,
    .fm-history-item {
      border: 1px solid CanvasText;
    }

    .fm-bar-fill {
      background: Highlight;
    }

    .fm-row-history-summary::before,
    .fm-guide-summary-start::before {
      background-color: CanvasText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .fm-bar-fill,
    .fm-filter-name-btn,
    .fm-status-readout,
    .fm-meta-link,
    .fm-form-input,
    .fm-row-history-summary,
    .fm-row-history-summary::before,
    .fm-row-history::details-content,
    .fm-guide-summary,
    .fm-guide-summary-start::before,
    .fm-guide-disclosure::details-content {
      transition: none;
    }
  }
`;
