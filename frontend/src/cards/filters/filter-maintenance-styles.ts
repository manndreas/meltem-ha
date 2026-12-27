/**
 * Scoped styles for `custom:meltem-filter-maintenance-card`.
 */

import { css } from "lit";

export const FILTER_MAINTENANCE_CARD_STYLES = css`
  .fm-post-error {
    margin-block-end: 10px;
  }

  .fm-filter-row {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
    padding: 10px 12px;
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
    padding: 3px 4px;
    margin-block: -3px;
    margin-inline: -4px 0;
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
    transition: color var(--mv-dur-fast) var(--mv-ease-standard);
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
    color: var(--secondary-text-color, #727272);
  }

  @container (max-width: 390px) {
    .fm-profile-tag {
      display: none;
    }
  }

  .fm-bar-track {
    width: 100%;
    height: 6px;
    border-radius: var(--mv-radius-pill);
    background: color-mix(in srgb, var(--primary-text-color, #212121) 8%, var(--mv-surface-card));
    box-shadow: inset 0 0 0 1px var(--mv-border-strong);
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
    background: var(--mv-warn-accent);
  }

  .fm-bar-fill.due {
    background: var(--error-color, #e53935);
  }

  .fm-filter-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-inline: -4px;
    font-size: var(--mv-font-xs);
    line-height: 1.25;
    color: var(--secondary-text-color, #727272);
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
    color: var(--secondary-text-color, #727272);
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

  @media (prefers-reduced-motion: reduce) {
    .fm-bar-fill,
    .fm-filter-name-btn,
    .fm-meta-link {
      transition: none;
    }
  }
`;
