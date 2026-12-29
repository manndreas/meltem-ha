/**
 * Styles for `custom:meltem-cross-ventilation-card`.
 *
 * Uses Material 3 tonal surfaces, CSS logical properties, `@container`
 * breakpoints, centralized RTL mirroring from `MV_TOKENS`, WCAG AA non-text
 * contrast, and `prefers-reduced-motion` to maintain zero horizontal overflow
 * down to 360px in Light & Dark themes.
 */

import { css } from "lit";

export const CROSS_VENT_CARD_STYLES = css`
  ha-card {
    container-name: mv-cv-card;
  }

  .mv-cv-header-right {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
  }

  /* Collapse stack gap beneath empty mounted live regions (zero-height box from MV_CARD_CHROME_STYLES). */
  .mv-cv-live-region.is-empty {
    margin-block-end: calc(-1 * var(--mv-stack-gap, 12px));
  }

  .mv-cv-banner-title-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-height: 26px;
  }

  .mv-cv-banner-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    min-width: 0;
    max-width: 100%;
    margin-inline-start: auto;
  }

  .mv-cv-banner-actions button {
    max-width: 100%;
    min-height: 36px;
    font-variant-numeric: tabular-nums;
  }

  .mv-cv-write-retry {
    margin-inline-start: auto;
    align-self: center;
  }

  .mv-cv-suggestions,
  .mv-cv-presets {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .mv-cv-presets-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 10px;
  }

  .mv-cv-section-label {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  .mv-cv-fav-local-note {
    font-size: var(--mv-font-xs);
    color: var(--mv-subtle-muted);
    line-height: 1.3;
  }

  .mv-cv-suggestions-row,
  .mv-cv-presets-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .mv-cv-suggestion-btn,
  .mv-cv-preset-btn {
    max-width: 100%;
    text-align: start;
    overflow-wrap: anywhere;
  }

  .mv-cv-suggestion-btn {
    flex-wrap: wrap;
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 9%, var(--mv-surface-tonal));
  }

  .mv-cv-suggestion-btn:hover:where(:not(:disabled)) {
    background: var(--mv-active-fill);
  }

  .mv-cv-suggestion-btn ha-icon,
  .mv-cv-preset-btn.is-selected ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-cv-suggestion-detail {
    font-weight: 500;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .mv-cv-suggestion-btn.is-selected,
  .mv-cv-preset-btn.is-selected {
    background: var(--mv-active-fill);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .mv-cv-fav-pill {
    box-sizing: border-box;
    display: inline-flex;
    align-items: stretch;
    max-width: 100%;
    border-radius: var(--mv-radius-pill);
    border: none;
    background: var(--mv-surface-tonal);
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-cv-fav-pill.is-selected {
    background: var(--mv-active-fill);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .mv-cv-fav-apply {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 32px;
    min-width: 0;
    margin: 0;
    padding-block: 5px;
    padding-inline: 11px 9px;
    border: none;
    border-start-start-radius: var(--mv-radius-pill);
    border-end-start-radius: var(--mv-radius-pill);
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.2;
    cursor: pointer;
    --mdc-icon-size: 15px;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-cv-fav-apply ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    line-height: 1;
    color: var(--mv-primary-accent);
    flex-shrink: 0;
  }

  .mv-cv-fav-apply span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-box: normal;
  }

  .mv-cv-fav-delete {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 30px;
    min-height: 32px;
    margin: 0;
    padding: 0 7px;
    border: none;
    border-inline-start: 1px solid var(--mv-divider);
    border-start-end-radius: var(--mv-radius-pill);
    border-end-end-radius: var(--mv-radius-pill);
    background: transparent;
    color: var(--mv-subtle-muted);
    cursor: pointer;
    flex-shrink: 0;
    --mdc-icon-size: 14px;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-cv-fav-delete ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    line-height: 1;
  }

  .mv-cv-fav-apply:focus-visible,
  .mv-cv-fav-delete:focus-visible {
    position: relative;
    z-index: 1;
  }

  .mv-cv-fav-apply:hover:not(:disabled) {
    background: var(--mv-state-hover);
  }

  .mv-cv-fav-delete:hover:not(:disabled) {
    background: var(--mv-tint-error);
    color: var(--mv-error-accent);
  }

  .mv-cv-fav-apply:disabled,
  .mv-cv-fav-delete:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .mv-cv-fav-confirm {
    margin-top: 2px;
  }

  .mv-cv-fav-delete-cancel,
  .mv-cv-fav-delete-confirm {
    min-height: 32px;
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
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
    min-height: 26px;
  }

  .mv-cv-unit-name {
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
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
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .mv-cv-ctx-item {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    --mdc-icon-size: 13px;
  }

  .mv-cv-ctx-item ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 13px;
    height: 13px;
    line-height: 1;
    flex-shrink: 0;
  }

  .mv-cv-role-group {
    flex-shrink: 0;
  }

  .mv-cv-role-btn.role-supply.is-active {
    background: var(--mv-tint-info);
    box-shadow: inset 0 0 0 1.5px var(--mv-supply-accent);
    color: var(--primary-text-color, #212121);
  }

  .mv-cv-role-btn.role-supply.is-active ha-icon {
    color: var(--mv-supply-accent);
  }

  .mv-cv-role-btn.role-extract.is-active {
    background: color-mix(in srgb, var(--mv-extract-color) 16%, var(--mv-surface-card));
    box-shadow: inset 0 0 0 1.5px var(--mv-extract-accent);
    color: var(--primary-text-color, #212121);
  }

  .mv-cv-role-btn.role-extract.is-active ha-icon {
    color: var(--mv-extract-accent);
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
    min-height: 24px;
  }

  .mv-cv-slider-readout {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    max-width: 100%;
    margin-inline-start: auto;
  }

  .mv-cv-limit-pill {
    color: var(--mv-subtle-muted);
  }

  .mv-cv-limit-pill.is-exceeded {
    color: var(--primary-text-color, #212121);
  }

  .mv-cv-slider-val {
    font-size: var(--mv-font-l);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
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
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 0;
    min-width: 0;
    max-width: 100%;
    min-height: 32px;
    padding-inline: 0 7px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-tonal);
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-cv-balance-wrap:hover:where(:not(.is-disabled)) {
    background: var(--mv-surface-tonal-hover);
  }

  .mv-cv-balance-wrap.is-active {
    background: var(--mv-active-fill);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .mv-cv-balance-wrap.is-active:hover:where(:not(.is-disabled)) {
    background: var(--mv-active-fill-hover);
  }

  .mv-cv-balance-wrap.is-disabled {
    opacity: 0.55;
  }

  .mv-cv-balance-btn {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    max-width: 100%;
    min-height: 32px;
    margin: 0;
    padding-block: 5px;
    padding-inline: 8px 5px;
    border-radius: var(--mv-radius-pill);
    border: none;
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.25;
    text-align: start;
    cursor: pointer;
  }

  .mv-cv-balance-btn:disabled {
    cursor: not-allowed;
  }

  .mv-cv-balance-tip {
    flex-shrink: 0;
    --mv-tip-size: 18px;
    --mv-tip-border: color-mix(in srgb, var(--primary-text-color, #212121) 52%, transparent);
    --mv-tip-bg: color-mix(in srgb, var(--primary-text-color, #212121) 6%, transparent);
    --mv-tip-color: var(--primary-text-color, #212121);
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
    border: 1px solid color-mix(in srgb, var(--primary-text-color, #212121) 28%, transparent);
    background: var(--mv-control-border);
    flex-shrink: 0;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      border-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-cv-switch-thumb {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.28);
    transform: translateX(0);
    transition: transform var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-cv-balance-btn.is-active .mv-cv-switch-track {
    background: var(--mv-slider-fill-balanced);
    border-color: var(--mv-primary-accent);
  }

  .mv-cv-balance-btn.is-active .mv-cv-switch-thumb {
    transform: translateX(14px);
  }

  :host(:dir(rtl)) .mv-cv-balance-btn.is-active .mv-cv-switch-thumb {
    transform: translateX(-14px);
  }

  .mv-cv-preview {
    container-type: inline-size;
    container-name: mv-cv-preview;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    border-radius: var(--mv-radius-m);
    border: none;
    background: var(--mv-surface-tonal);
  }

  .mv-cv-preview.is-unbalanced {
    background: var(--mv-tint-warn);
  }

  .mv-cv-preview-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px;
    min-height: 20px;
  }

  .mv-cv-preview-empty {
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
    line-height: var(--mv-lh-normal);
  }

  .mv-cv-stage {
    display: grid;
    grid-template-columns: minmax(68px, 1fr) clamp(206px, 56cqi, 264px) minmax(68px, 1fr);
    grid-template-areas: "supply house extract";
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  /* Seamless 24-unit dash cycle driven via WAAPI FlowAnimationController. */
  .mv-cv-stage .mv-hf-flow-line {
    stroke-dasharray: 7 5;
    animation: none;
  }

  .mv-cv-stage-side {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .mv-cv-stage-side.is-supply {
    grid-area: supply;
    align-items: flex-start;
    text-align: start;
  }

  .mv-cv-stage-side.is-extract {
    grid-area: extract;
    align-items: flex-end;
    text-align: end;
  }

  .mv-cv-stage-label {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.2;
    color: var(--mv-subtle-muted);
    --mdc-icon-size: 14px;
    min-width: 0;
    max-width: 100%;
  }

  .mv-cv-stage-label > span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mv-cv-stage-side.is-extract .mv-cv-stage-label {
    flex-direction: row-reverse;
  }

  .mv-cv-stage-label ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    line-height: 1;
    flex-shrink: 0;
  }

  .mv-cv-stage-label.is-supply ha-icon {
    color: var(--mv-supply-accent);
  }

  .mv-cv-stage-label.is-extract ha-icon {
    color: var(--mv-extract-accent);
  }

  .mv-cv-stage-val-row {
    display: inline-flex;
    align-items: baseline;
    gap: 3px;
    font-variant-numeric: tabular-nums;
    line-height: 1.15;
  }

  .mv-cv-stage-val {
    font-size: var(--mv-font-l);
    font-weight: 700;
    letter-spacing: -0.015em;
    color: var(--primary-text-color, #212121);
    white-space: nowrap;
  }

  .mv-cv-stage-unit {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    white-space: nowrap;
  }

  .mv-cv-stage-house {
    grid-area: house;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    min-width: 0;
  }

  .mv-cv-stage-house .mv-hf-stage {
    max-width: 264px;
  }

  .mv-cv-stage-house .mv-hf-overlay {
    bottom: 11%;
  }

  .mv-cv-preview-chips {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 6px 12px;
    padding-top: 8px;
    border-block-start: 1px solid var(--mv-divider);
  }

  .mv-cv-flow-group {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
    min-width: 0;
    max-width: 100%;
  }

  .mv-cv-flow-group.is-extract {
    justify-content: flex-end;
    margin-inline-start: auto;
  }

  .mv-cv-flow-pill {
    min-width: 0;
    gap: 5px;
    background: var(--mv-surface-card);
  }

  .mv-cv-flow-pill-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-box: normal;
  }

  .mv-cv-flow-pill-val {
    flex-shrink: 0;
    font-weight: 700;
    white-space: nowrap;
  }

  .mv-cv-flow-pill.is-supply {
    background: var(--mv-tint-info);
  }

  .mv-cv-flow-pill.is-extract {
    background: color-mix(in srgb, var(--mv-extract-color) 14%, var(--mv-surface-card));
  }

  .mv-cv-flow-pill.is-overloaded {
    background: var(--mv-tint-error);
    box-shadow: inset 0 0 0 1.5px var(--mv-error-accent);
  }

  .mv-cv-preview-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 8px;
  }

  .mv-cv-neutral-note {
    font-size: var(--mv-font-xs);
    color: var(--mv-subtle-muted);
    line-height: 1.3;
    flex: 1 1 160px;
    min-width: 0;
  }

  .mv-cv-imbalance-note {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    --mdc-icon-size: 14px;
  }

  .mv-cv-imbalance-note ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    line-height: 1;
    color: var(--mv-warn-accent);
    flex-shrink: 0;
  }

  .mv-cv-save-trigger {
    min-height: 30px;
  }

  .mv-cv-save-limit {
    font-size: var(--mv-font-xs);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .mv-cv-save-bar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    padding: 10px 12px;
    border-radius: var(--mv-radius-m);
    border: none;
    background: var(--mv-active-fill);
  }

  .mv-cv-save-input {
    box-sizing: border-box;
    flex: 1 1 160px;
    min-width: 0;
    min-height: 34px;
    padding: 6px 10px;
    border-radius: var(--mv-radius-s);
    border: 1px solid var(--mv-control-border);
    background: var(--mv-surface-card);
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-s);
    line-height: 1.25;
  }

  .mv-cv-save-input::placeholder {
    color: var(--secondary-text-color, #727272);
    opacity: 1;
  }

  .mv-cv-save-input:focus {
    outline: var(--mv-focus-ring);
    outline-offset: 1px;
    border-color: var(--mv-primary-accent);
  }

  .mv-cv-save-input:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .mv-cv-save-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    max-width: 100%;
    margin-inline-start: auto;
    flex-shrink: 0;
  }

  .mv-cv-save-confirm,
  .mv-cv-save-cancel {
    min-height: 32px;
  }

  .mv-cv-save-note {
    flex-basis: 100%;
  }

  .mv-cv-unbalanced-warning {
    font-variant-numeric: tabular-nums;
  }

  @container mv-cv-preview (max-width: 380px) {
    .mv-cv-stage {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      grid-template-areas:
        "house house"
        "supply extract";
      gap: 6px 10px;
    }

    .mv-cv-stage-house {
      justify-self: center;
      max-width: 264px;
    }
  }

  .mv-cv-issue-action {
    max-width: 100%;
    flex-shrink: 0;
    align-self: center;
    margin-inline-start: auto;
    font-variant-numeric: tabular-nums;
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

  .mv-cv-footer-actions button {
    max-width: 100%;
    min-height: 36px;
    font-variant-numeric: tabular-nums;
  }

  .mv-cv-reset-btn {
    margin-inline-start: auto;
  }

  @container mv-cv-card (min-width: 820px) {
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
      container-type: inline-size;
      container-name: mv-cv-units;
    }

    .mv-cv-console-col {
      display: flex;
      flex-direction: column;
      gap: var(--mv-stack-gap, 12px);
      min-width: 0;
      padding-inline-start: 20px;
      border-inline-start: 1px solid var(--mv-divider);
      container-type: inline-size;
      container-name: mv-cv-console;
    }

    .mv-cv-units-col:has(mv-tooltip[data-open]),
    .mv-cv-console-col:has(mv-tooltip[data-open]) {
      position: relative;
      z-index: 5;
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

    .mv-cv-banner-actions {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      width: 100%;
      margin-inline-start: 0;
    }

    .mv-cv-banner-actions button {
      width: 100%;
    }

    .mv-cv-footer-actions {
      display: flex;
      flex-direction: column;
      align-items: stretch;
    }

    .mv-cv-footer-actions button {
      width: 100%;
      margin-inline-start: 0;
    }

    .mv-cv-save-actions,
    .mv-cv-fav-confirm .mv-confirm-actions {
      width: 100%;
      margin-inline-start: 0;
    }

    .mv-cv-save-actions button,
    .mv-cv-fav-confirm .mv-confirm-actions button {
      flex: 1 1 0;
    }
  }

  @media (pointer: coarse) {
    .mv-cv-fav-apply,
    .mv-cv-fav-delete,
    .mv-cv-balance-wrap,
    .mv-cv-balance-btn,
    .mv-cv-save-trigger,
    .mv-cv-save-confirm,
    .mv-cv-save-cancel,
    .mv-cv-fav-delete-cancel,
    .mv-cv-fav-delete-confirm {
      min-height: 40px;
    }
  }

  @media (forced-colors: active) {
    .mv-cv-suggestion-btn.is-selected,
    .mv-cv-preset-btn.is-selected,
    .mv-cv-role-btn.role-supply.is-active,
    .mv-cv-role-btn.role-extract.is-active {
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
    }

    .mv-cv-suggestion-btn.is-selected ha-icon,
    .mv-cv-suggestion-btn.is-selected .mv-cv-suggestion-detail,
    .mv-cv-preset-btn.is-selected ha-icon,
    .mv-cv-role-btn.role-supply.is-active ha-icon,
    .mv-cv-role-btn.role-extract.is-active ha-icon {
      color: HighlightText;
    }

    .mv-cv-fav-pill,
    .mv-cv-balance-wrap {
      border: 1px solid ButtonBorder;
    }

    .mv-cv-fav-pill.is-selected,
    .mv-cv-balance-wrap.is-active {
      border: 2px solid Highlight;
    }

    .mv-cv-fav-delete {
      border-inline-start-color: ButtonBorder;
    }

    .mv-cv-switch-track {
      border: 1px solid ButtonBorder;
      background: Canvas;
    }

    .mv-cv-switch-thumb {
      background: ButtonText;
    }

    .mv-cv-balance-btn.is-active .mv-cv-switch-track {
      background: Highlight;
      border-color: Highlight;
    }

    .mv-cv-balance-btn.is-active .mv-cv-switch-thumb {
      background: HighlightText;
    }

    .mv-cv-preview,
    .mv-cv-save-bar {
      border: 1px solid CanvasText;
    }

    .mv-cv-flow-pill.is-overloaded {
      border: 2px solid Highlight;
    }

    .mv-cv-save-input {
      border-color: ButtonBorder;
      background: Field;
      color: FieldText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-cv-balance-wrap,
    .mv-cv-switch-track,
    .mv-cv-switch-thumb,
    .mv-cv-fav-pill,
    .mv-cv-fav-apply,
    .mv-cv-fav-delete {
      transition: none;
    }
  }
`;
