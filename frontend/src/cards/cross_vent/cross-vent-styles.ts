/**
 * Styles for `custom:meltem-cross-ventilation-card`.
 *
 * Uses CSS logical properties, `@container` breakpoints, RTL mirroring,
 * WCAG AA non-text contrast, `prefers-reduced-motion`, and `MV_TOKENS`
 * to maintain zero horizontal overflow down to 360px in Light & Dark themes.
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

  .mv-divider-list {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
  }

  .mv-divider-item {
    padding: 10px 0;
    border-top: 1px solid var(--mv-divider);
    background: transparent;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-divider-item:first-child {
    border-top: none;
    padding-top: 4px;
  }

  .mv-divider-item.is-warn,
  .mv-divider-item.is-error {
    padding-top: 10px;
    padding-inline: 8px;
    margin-inline: -8px;
    border-radius: var(--mv-radius-s);
  }

  .mv-divider-item.is-warn {
    background: color-mix(in srgb, var(--warning-color, #ffa600) 9%, transparent);
  }

  .mv-divider-item.is-error {
    background: color-mix(in srgb, var(--error-color, #e53935) 9%, transparent);
  }

  .mv-cv-banner-title-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-height: 26px;
  }

  .mv-cv-suggestions,
  .mv-cv-presets {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .mv-cv-section-label {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--mv-subtle-muted);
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
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 34%, var(--mv-border-strong));
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 6%, var(--mv-surface-subtle));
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
    border-color: var(--primary-color, #03a9f4);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 14%, transparent);
  }

  .mv-cv-fav-pill {
    box-sizing: border-box;
    display: inline-flex;
    align-items: stretch;
    max-width: 100%;
    border-radius: var(--mv-radius-pill);
    border: 1px solid var(--mv-border-strong);
    background: var(--mv-surface-subtle);
    transition:
      border-color var(--mv-dur-normal) var(--mv-ease-standard),
      background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-cv-fav-pill.is-selected {
    border-color: var(--primary-color, #03a9f4);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 14%, transparent);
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
    padding-block: 6px 4px;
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
    transform: translateY(-1px);
    color: var(--mv-primary-accent);
    flex-shrink: 0;
  }

  .mv-cv-fav-apply span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
    background: var(--mv-hover-bg);
  }

  .mv-cv-fav-delete:hover:not(:disabled) {
    background: color-mix(in srgb, var(--error-color, #e53935) 14%, var(--mv-surface-card));
    color: color-mix(
      in srgb,
      var(--error-color, #e53935) 82%,
      var(--primary-text-color, #212121)
    );
  }

  .mv-cv-fav-apply:disabled,
  .mv-cv-fav-delete:disabled {
    opacity: 0.55;
    cursor: not-allowed;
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

  :host(:dir(rtl)) .mv-cv-role-btn ha-icon {
    transform: translateY(-1px) scaleX(-1);
  }

  .mv-cv-role-btn.role-supply.is-active {
    background: color-mix(in srgb, var(--mv-supply-color) 18%, var(--mv-surface-card));
    border-color: color-mix(in srgb, var(--mv-supply-color) 55%, transparent);
    color: var(--primary-text-color, #212121);
  }

  .mv-cv-role-btn.role-supply.is-active ha-icon {
    color: var(--mv-supply-accent);
  }

  .mv-cv-role-btn.role-extract.is-active {
    background: color-mix(in srgb, var(--mv-extract-color) 18%, var(--mv-surface-card));
    border-color: color-mix(in srgb, var(--mv-extract-color) 55%, transparent);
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
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    max-width: 100%;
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
    padding-block: 5px 3px;
    padding-inline: 6px 10px;
    border-radius: var(--mv-radius-pill);
    border: 1px solid var(--mv-border-strong);
    background: var(--mv-surface-subtle);
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.25;
    text-align: start;
    cursor: pointer;
    transition:
      border-color var(--mv-dur-normal) var(--mv-ease-standard),
      background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  /* Zero-specificity :where() before .is-active so the active switch tint stays intact on hover. */
  .mv-cv-balance-btn:hover:where(:not(:disabled)) {
    border-color: var(--primary-color, #03a9f4);
    background: var(--mv-hover-bg);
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
    border: 1px solid color-mix(in srgb, var(--primary-text-color, #212121) 28%, transparent);
    background: color-mix(in srgb, var(--primary-text-color, #212121) 54%, var(--mv-surface-card));
    transform: translateY(-1px);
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

  .mv-cv-balance-btn.is-active {
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 45%, transparent);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 10%, transparent);
  }

  .mv-cv-balance-btn.is-active:hover:where(:not(:disabled)) {
    border-color: var(--primary-color, #03a9f4);
  }

  .mv-cv-balance-btn.is-active .mv-cv-switch-track {
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 80%, #000);
    border-color: color-mix(
      in srgb,
      var(--primary-color, #03a9f4) 70%,
      var(--primary-text-color, #212121)
    );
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
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
  }

  .mv-cv-preview.is-unbalanced {
    border-color: color-mix(in srgb, var(--warning-color, #ffa600) 48%, var(--mv-divider));
    background: color-mix(in srgb, var(--warning-color, #ffa600) 4%, var(--mv-surface-subtle));
  }

  .mv-cv-preview-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px;
    min-height: 26px;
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
    transform: translateY(-1px);
    flex-shrink: 0;
  }

  :host(:dir(rtl)) .mv-cv-stage-label ha-icon {
    transform: translateY(-1px) scaleX(-1);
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
  }

  .mv-cv-flow-pill-val {
    flex-shrink: 0;
    font-weight: 700;
    white-space: nowrap;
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
    padding: 9px 11px;
    border-radius: var(--mv-radius-m);
    border: 1px solid color-mix(in srgb, var(--primary-color, #03a9f4) 42%, transparent);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 8%, var(--mv-surface-card));
  }

  .mv-cv-save-input {
    box-sizing: border-box;
    flex: 1 1 160px;
    min-width: 0;
    min-height: 34px;
    padding: 6px 10px;
    border-radius: var(--mv-radius-s);
    border: 1px solid var(--mv-border-strong);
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
    border-color: var(--primary-color, #03a9f4);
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

  .mv-cv-footer-returns {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    min-width: 0;
    max-width: 100%;
  }

  .mv-cv-footer-actions button {
    max-width: 100%;
    min-height: 36px;
    font-variant-numeric: tabular-nums;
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

  /* Avoid diagonal Z-break when the 2-column desktop console footer wraps around ~530px. */
  @container mv-cv-console (max-width: 560px) {
    .mv-cv-footer-actions {
      flex-direction: column;
      align-items: stretch;
    }

    .mv-cv-footer-returns {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(150px, 100%), 1fr));
      width: 100%;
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

    .mv-cv-footer-actions,
    .mv-cv-footer-returns {
      display: flex;
      flex-direction: column;
      align-items: stretch;
    }

    .mv-cv-footer-returns {
      margin-inline-start: 0;
      width: 100%;
    }

    .mv-cv-footer-actions button {
      width: 100%;
    }

    .mv-cv-save-actions {
      width: 100%;
      margin-inline-start: 0;
    }

    .mv-cv-save-actions button {
      flex: 1 1 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-divider-item,
    .mv-cv-balance-btn,
    .mv-cv-switch-track,
    .mv-cv-switch-thumb,
    .mv-cv-fav-pill,
    .mv-cv-fav-apply,
    .mv-cv-fav-delete {
      transition: none;
    }
  }
`;
