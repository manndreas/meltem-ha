/**
 * Styles for `custom:meltem-cross-ventilation-card`.
 *
 * Uses CSS logical properties, `@container` breakpoints, RTL mirroring,
 * WCAG AA non-text contrast, `prefers-reduced-motion`, and `MV_TOKENS`
 * to maintain zero horizontal overflow down to 360px in Light & Dark themes.
 */

import { css } from "lit";

export const CROSS_VENT_CARD_STYLES = css`
  .mv-sr-only {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
    border: 0;
  }

  .mv-cv-header-right {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  /* Keep status live regions mounted for screen readers while occupying 0px when empty. */
  .mv-cv-live-region.is-empty,
  .mv-alert-stack.is-empty {
    height: 0;
    overflow: hidden;
    margin-block-end: calc(-1 * var(--mv-stack-gap, 12px));
    pointer-events: none;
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

  .mv-cv-banner-title-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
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

  .mv-cv-workspace,
  .mv-cv-units-col,
  .mv-cv-console-col {
    display: contents;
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
    align-items: baseline;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
  }

  .mv-cv-unit-name {
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color);
    overflow-wrap: anywhere;
  }

  .mv-cv-unit-cap {
    font-size: var(--mv-font-xs);
    line-height: 1.25;
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .mv-cv-write-badge {
    display: inline-flex;
    align-items: center;
    align-self: center;
    gap: 4px;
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
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 8px;
  }

  .mv-cv-slider-readout {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    margin-inline-start: auto;
  }

  .mv-cv-limit-pill {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 22px;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.15;
    font-variant-numeric: tabular-nums;
    color: var(--secondary-text-color);
    padding: 2px 8px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-subtle);
    border: 1px solid var(--mv-divider);
  }

  .mv-cv-limit-pill.is-exceeded {
    color: var(--primary-text-color);
    border-color: color-mix(in srgb, var(--warning-color, #f59e0b) 55%, transparent);
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 14%, transparent);
  }

  .mv-cv-slider-val {
    font-size: var(--mv-font-l);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color);
    white-space: nowrap;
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
    gap: 6px;
    min-width: 0;
    max-width: 100%;
  }

  .mv-cv-balance-btn {
    appearance: none;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 32px;
    padding-block: 4px;
    padding-inline: 6px 10px;
    border-radius: var(--mv-radius-pill);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.25;
    text-align: start;
    cursor: pointer;
    transition: border-color 0.15s ease, background-color 0.15s ease;
  }

  .mv-cv-balance-btn:hover:not(:disabled) {
    border-color: var(--primary-color, #03a9f4);
  }

  .mv-cv-balance-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .mv-cv-switch-track {
    position: relative;
    display: inline-flex;
    align-items: center;
    width: 32px;
    height: 18px;
    padding: 1px;
    box-sizing: border-box;
    border-radius: var(--mv-radius-pill);
    border: 1px solid color-mix(in srgb, var(--primary-text-color) 28%, transparent);
    background: color-mix(in srgb, var(--primary-text-color) 54%, var(--mv-surface-card));
    flex-shrink: 0;
    transition: background-color 0.16s ease, border-color 0.16s ease;
  }

  .mv-cv-switch-thumb {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.28);
    transform: translateX(0);
    transition: transform 0.16s ease;
  }

  .mv-cv-balance-btn.is-active {
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 45%, transparent);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 10%, transparent);
  }

  .mv-cv-balance-btn.is-active .mv-cv-switch-track {
    background: var(--primary-color, #03a9f4);
    border-color: transparent;
  }

  .mv-cv-balance-btn.is-active .mv-cv-switch-thumb {
    transform: translateX(14px);
  }

  :host(:dir(rtl)) .mv-cv-balance-btn.is-active .mv-cv-switch-thumb {
    transform: translateX(-14px);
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

  .mv-cv-neutral-note {
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    line-height: 1.3;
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
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-height: 26px;
    max-width: 100%;
    overflow-wrap: anywhere;
    padding: 3px 9px;
    border-radius: var(--mv-radius-pill);
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.2;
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

  :host(:dir(rtl)) .mv-cv-preview-arrow {
    transform: scaleX(-1);
  }

  .mv-cv-issue-action {
    flex-shrink: 0;
    align-self: center;
    margin-inline-start: auto;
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

  .mv-cv-footer-actions > button {
    min-height: 36px;
  }

  @container (min-width: 820px) {
    .mv-cv-workspace {
      display: grid;
      grid-template-columns: minmax(0, 1.12fr) minmax(0, 1fr);
      gap: 20px;
      align-items: start;
    }

    .mv-cv-units-col {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }

    .mv-cv-console-col {
      display: flex;
      flex-direction: column;
      gap: var(--mv-stack-gap, 12px);
      min-width: 0;
      padding-inline-start: 20px;
      border-inline-start: 1px solid var(--mv-divider);
    }

    .mv-cv-console-col .mv-cv-controls {
      padding-top: 0;
      border-top: none;
    }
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

  @media (prefers-reduced-motion: reduce) {
    .mv-cv-balance-btn,
    .mv-cv-switch-track,
    .mv-cv-switch-thumb {
      transition: none;
    }
  }
`;
