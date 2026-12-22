/**
 * Styles for `custom:meltem-cross-ventilation-card`.
 *
 * Uses CSS logical properties, `@container` breakpoints, and `MV_TOKENS`
 * to maintain zero horizontal overflow down to 360px in Light & Dark themes.
 */

import { css } from "lit";

export const CROSS_VENT_CARD_STYLES = css`
  .mv-cv-header-right {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    margin-inline-start: auto;
  }

  .mv-cv-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 10px;
    padding: 9px 11px;
    border-radius: var(--mv-radius-m);
    border: 1px solid color-mix(in srgb, var(--mv-supply-color) 42%, transparent);
    border-inline-start: 3px solid var(--mv-supply-color);
    background: color-mix(in srgb, var(--mv-supply-color) 11%, transparent);
  }

  .mv-cv-banner-info {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    min-width: 0;
    flex: 1 1 190px;
  }

  .mv-cv-banner-info ha-icon {
    --mdc-icon-size: 18px;
    color: var(--mv-supply-color);
    flex-shrink: 0;
    margin-top: 1px;
  }

  .mv-cv-banner-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .mv-cv-banner-title {
    font-size: var(--mv-font-s);
    font-weight: 700;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color);
  }

  .mv-cv-banner-flow {
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .mv-cv-presets {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .mv-cv-section-label {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--secondary-text-color);
  }

  .mv-cv-presets-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .mv-cv-preset-btn.is-selected {
    border-color: var(--primary-color, #03a9f4);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 14%, transparent);
  }

  .mv-cv-unit-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 12px;
  }

  .mv-cv-unit-meta {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    flex: 1 1 180px;
  }

  .mv-cv-unit-title-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
  }

  .mv-cv-unit-name {
    font-size: var(--mv-font-m);
    font-weight: 600;
    color: var(--primary-text-color);
    overflow-wrap: anywhere;
  }

  .mv-cv-unit-cap {
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .mv-cv-unit-context {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 2px 10px;
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .mv-cv-ctx-item {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    --mdc-icon-size: 13px;
  }

  .mv-cv-role-group {
    flex-shrink: 0;
  }

  .mv-cv-role-btn.role-supply.is-active {
    background: color-mix(in srgb, var(--mv-supply-color) 18%, var(--mv-surface-card));
    border-color: color-mix(in srgb, var(--mv-supply-color) 55%, transparent);
    color: var(--primary-text-color);
  }

  .mv-cv-role-btn.role-supply.is-active ha-icon {
    color: var(--mv-supply-color);
  }

  .mv-cv-role-btn.role-extract.is-active {
    background: color-mix(in srgb, var(--mv-extract-color) 18%, var(--mv-surface-card));
    border-color: color-mix(in srgb, var(--mv-extract-color) 55%, transparent);
    color: var(--primary-text-color);
  }

  .mv-cv-role-btn.role-extract.is-active ha-icon {
    color: var(--mv-extract-color);
  }

  .mv-cv-controls {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding-top: 8px;
    border-top: 1px solid var(--mv-divider);
  }

  .mv-cv-slider-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
  }

  .mv-cv-slider-val {
    font-size: var(--mv-font-l);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color);
  }

  .mv-cv-options-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
  }

  .mv-cv-balance-wrap {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
  }

  .mv-cv-balance-btn.is-active {
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 55%, transparent);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 14%, transparent);
  }

  .mv-cv-balance-btn.is-active ha-icon {
    color: var(--primary-color, #03a9f4);
  }

  .mv-cv-preview {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
  }

  .mv-cv-preview-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px;
  }

  .mv-cv-preview-empty {
    font-size: var(--mv-font-s);
    color: var(--secondary-text-color);
    line-height: var(--mv-lh-normal);
  }

  .mv-cv-preview-flow {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 8px;
    font-size: var(--mv-font-s);
    font-variant-numeric: tabular-nums;
  }

  .mv-cv-flow-group {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
  }

  .mv-cv-flow-pill {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    max-width: 100%;
    overflow-wrap: anywhere;
    padding: 3px 8px;
    border-radius: var(--mv-radius-pill);
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--primary-text-color);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-card);
  }

  .mv-cv-flow-pill.is-supply {
    border-color: color-mix(in srgb, var(--mv-supply-color) 48%, transparent);
    background: color-mix(in srgb, var(--mv-supply-color) 12%, var(--mv-surface-card));
  }

  .mv-cv-flow-pill.is-extract {
    border-color: color-mix(in srgb, var(--mv-extract-color) 48%, transparent);
    background: color-mix(in srgb, var(--mv-extract-color) 12%, var(--mv-surface-card));
  }

  .mv-cv-flow-pill.is-overloaded {
    border-color: var(--error-color, #e53935);
    background: color-mix(in srgb, var(--error-color, #e53935) 14%, var(--mv-surface-card));
  }

  .mv-cv-preview-arrow {
    --mdc-icon-size: 18px;
    color: var(--secondary-text-color);
    flex-shrink: 0;
  }

  .mv-cv-issue-action {
    flex-shrink: 0;
    align-self: center;
  }

  .mv-cv-footer-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    padding-top: 8px;
    border-top: 1px solid var(--mv-divider);
  }

  @container (max-width: 440px) {
    .mv-cv-role-group {
      width: 100%;
    }

    .mv-cv-role-group .mv-seg-btn {
      flex: 1 1 0;
      padding-inline: 6px;
    }

    .mv-cv-footer-actions {
      flex-direction: column;
      align-items: stretch;
    }

    .mv-cv-footer-actions > button {
      width: 100%;
    }
  }
`;
