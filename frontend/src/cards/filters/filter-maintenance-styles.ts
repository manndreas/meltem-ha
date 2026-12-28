/**
 * Scoped styles for `custom:meltem-filter-maintenance-card`.
 */

import { css } from "lit";

export const FILTER_MAINTENANCE_CARD_STYLES = css`
  .fm-post-error:not(.is-empty) {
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
    color: var(--primary-text-color, #212121);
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
    color: var(--primary-text-color, #212121);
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
    color: var(--primary-text-color, #212121);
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
    gap: 8px;
    margin-inline: -4px;
    font-size: var(--mv-font-xs);
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .fm-filter-meta > span {
    display: inline-flex;
    align-items: center;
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

  @media (pointer: coarse) {
    button.fm-status-readout {
      min-height: 40px;
    }
  }

  @media (forced-colors: active) {
    .fm-bar-track {
      border: 1px solid CanvasText;
    }

    .fm-bar-fill {
      background: Highlight;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .fm-bar-fill,
    .fm-filter-name-btn,
    .fm-status-readout,
    .fm-meta-link {
      transition: none;
    }
  }
`;
