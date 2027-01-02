/**
 * Scoped styles for `custom:meltem-device-config-hub-card`.
 *
 * Uses Material 3 tonal surfaces, `@container`-responsive table-to-card
 * transformation below `580px`, `320px` reflow safety, WCAG 2.2 AA contrast
 * in Light & Dark themes, RTL logical properties, `@media (forced-colors: active)`
 * fallbacks without transitions/animations, and `prefers-reduced-motion` guards.
 */

import { css } from "lit";

export const DEVICE_CONFIG_HUB_STYLES = css`
  ha-card {
    container-name: dc-hub-card;
  }

  :host(:has(.dc-align-panel)) {
    position: relative;
    z-index: 30;
  }

  .dc-wrap {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  .dc-post-error:not(.is-empty),
  .dc-action-error:not(.is-empty) {
    margin-block-end: 0;
  }

  .dc-action-error.is-empty,
  .dc-status-live.is-empty,
  .dc-offline-alert.is-empty {
    margin-block-end: -12px;
  }

  .dc-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    min-width: 0;
  }

  .dc-toolbar-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    width: 100%;
    min-width: 0;
  }

  .dc-toolbar-btn {
    min-height: 36px;
  }

  .dc-align-anchor {
    display: contents;
  }

  .dc-discard-bar {
    align-items: center;
  }

  .dc-confirm-text {
    margin: 0;
    flex: 1 1 200px;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: var(--mv-lh-normal);
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .dc-align-cancel,
  .dc-align-start {
    flex-shrink: 0;
  }

  .dc-align-panel {
    box-sizing: border-box;
    order: 10;
    flex: 1 0 100%;
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px 14px;
    border-radius: var(--mv-radius-l);
    background: var(--mv-surface-tonal);
    box-shadow: inset 0 0 0 1px var(--mv-divider);
    min-width: 0;
    animation: mv-panel-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  .dc-align-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }

  .dc-align-title {
    flex: 1 1 auto;
    min-width: 0;
    margin: 0;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .dc-align-close {
    width: 30px;
    height: 30px;
    background: transparent;
  }

  .dc-align-close:hover:where(:not(:disabled)) {
    background: var(--mv-surface-tonal-hover);
  }

  .dc-align-controls {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
    min-width: 0;
  }

  .dc-align-select-wrap {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    max-width: 100%;
  }

  .dc-align-label {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
  }

  .dc-align-select {
    width: 100%;
    min-width: 0;
    max-width: 100%;
    background-color: var(--mv-surface-card);
  }

  .dc-align-group {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
  }

  .dc-align-scopes {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .dc-scope-chip,
  .dc-target-chip {
    background: var(--mv-surface-card);
  }

  .dc-scope-chip[aria-pressed="true"] {
    background: var(--mv-active-fill);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .dc-target-chip[aria-pressed="true"] {
    background: var(--mv-tint-ok);
    box-shadow: inset 0 0 0 1.5px var(--mv-recovery-accent);
  }

  .dc-target-chip[aria-pressed="true"] > ha-icon:not(.dc-compat-icon) {
    color: var(--mv-recovery-accent);
  }

  .dc-target-chip:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .dc-align-targets {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
  }

  .dc-compat-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    --mdc-icon-size: 14px;
    line-height: 1;
    color: var(--mv-warn-accent);
    flex-shrink: 0;
  }

  .dc-compat-note {
    margin: 2px 0 0;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
  }

  .dc-align-progress-wrap {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .dc-align-progress-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    min-width: 0;
  }

  .dc-align-progress {
    display: block;
    width: 100%;
    height: 6px;
    accent-color: var(--mv-primary-accent);
  }

  .dc-align-progress-text {
    margin: 0;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.3;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
  }

  .dc-align-footer {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    flex-wrap: wrap;
  }

  .dc-table-wrap {
    overflow-x: auto;
    max-inline-size: 100%;
    container-type: inline-size;
    border-radius: var(--mv-radius-m);
  }

  .dc-table-wrap:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: 2px;
  }

  table.dc-table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    font-size: var(--mv-font-s);
    line-height: 1.35;
    color: var(--primary-text-color, #212121);
  }

  table.dc-table thead {
    position: sticky;
    inset-block-start: 0;
    z-index: 1;
    background: var(--mv-surface-card);
  }

  table.dc-table thead th {
    padding: 8px 8px;
    text-align: start;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    border-block-end: 1px solid var(--mv-divider);
    white-space: nowrap;
  }

  tr.dc-row {
    cursor: pointer;
    transition: background-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  tr.dc-row.is-busy {
    cursor: default;
  }

  tr.dc-row:hover {
    background: var(--mv-surface-tonal);
  }

  tr.dc-row.is-selected {
    background: var(--mv-active-fill);
  }

  tr.dc-row.is-offline:not(.is-selected) {
    background: color-mix(in srgb, var(--error-color, #e53935) 7%, var(--mv-surface-card));
  }

  th.dc-room-cell,
  td.dc-cell {
    padding: 10px 8px;
    border-block-end: 1px solid var(--mv-divider);
    vertical-align: middle;
    text-align: start;
    font-weight: 400;
  }

  td.dc-cell.is-diff {
    background: color-mix(in srgb, var(--mv-primary-accent) 6%, transparent);
  }

  tbody tr.dc-row:last-child th.dc-room-cell,
  tbody tr.dc-row:last-child td.dc-cell {
    border-block-end: none;
  }

  th.dc-room-cell {
    border-inline-start: 3px solid transparent;
    min-width: 132px;
  }

  tr.dc-row.is-selected > th.dc-room-cell {
    border-inline-start-color: var(--mv-primary-accent);
  }

  .dc-room-stack {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    min-width: 0;
  }

  .dc-row-btn {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    max-width: 100%;
    min-height: 28px;
    padding: 2px 4px;
    margin-block: -2px;
    margin-inline: -4px 0;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.25;
    text-align: start;
    cursor: pointer;
    transition: color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .dc-row-btn:hover:not(:disabled) {
    color: var(--mv-primary-ink);
  }

  .dc-row-btn:disabled {
    cursor: not-allowed;
    opacity: 0.65;
  }

  .dc-row-btn:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: 2px;
  }

  .dc-room-name {
    hyphens: auto;
    overflow-wrap: break-word;
  }

  .dc-row-chevron {
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  tr.dc-row.is-selected .dc-row-chevron {
    color: var(--mv-primary-accent);
    opacity: 1;
  }

  :host(:dir(rtl)) .dc-row-chevron {
    transform: scaleX(-1);
  }

  .dc-room-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 6px;
    min-width: 0;
    max-width: 100%;
  }

  .dc-profile-label {
    font-size: var(--mv-font-s);
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .dc-diff-chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 1px 6px;
    border-radius: var(--mv-radius-pill);
    background: color-mix(in srgb, var(--mv-primary-accent) 10%, var(--mv-surface-card));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mv-primary-accent) 32%, transparent);
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.3;
    color: var(--primary-text-color, #212121);
    white-space: nowrap;
  }

  .dc-diff-dot {
    display: inline-block;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--mv-primary-accent);
    flex-shrink: 0;
  }

  .dc-diff-legend {
    margin: 0;
    display: flex;
    align-items: baseline;
    gap: 7px;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: break-word;
  }

  .dc-cell-value {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-variant-numeric: tabular-nums;
    font-weight: 500;
    color: var(--primary-text-color, #212121);
    white-space: nowrap;
    max-width: 100%;
  }

  .dc-cell-value.is-diff {
    font-weight: 600;
  }

  .dc-cell-value.is-muted {
    color: var(--mv-subtle-muted);
  }

  td.dc-cell .mv-chip.is-compact {
    padding: 4px 10px;
    line-height: 1.35;
  }

  .dc-sync-cell {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-variant-numeric: tabular-nums;
    color: var(--mv-subtle-muted);
    white-space: nowrap;
  }

  .dc-sync-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    --mdc-icon-size: 14px;
    line-height: 1;
    flex-shrink: 0;
  }

  .dc-sync-icon.is-complete {
    color: var(--mv-recovery-accent);
  }

  .dc-sync-icon.is-pending {
    color: var(--mv-subtle-muted);
  }

  .dc-selected-hint {
    margin: 0;
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .dc-selected-hint ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    --mdc-icon-size: 15px;
    line-height: 1;
    color: var(--mv-primary-accent);
    flex-shrink: 0;
  }

  @container dc-hub-card (min-width: 600px) {
    .dc-align-anchor {
      display: inline-flex;
      position: relative;
      align-items: center;
    }

    .dc-align-panel {
      position: absolute;
      top: calc(100% + 8px);
      inset-inline-start: 0;
      z-index: 40;
      order: 0;
      flex: none;
      width: min(460px, calc(100cqi - 32px));
      max-width: min(460px, calc(100vw - 24px));
      border: 1px solid var(--mv-border-overlay);
      background: var(--mv-surface-overlay);
      box-shadow: var(--mv-shadow-popover);
    }

    .dc-align-panel[data-popout-shifted] {
      translate: var(--mv-popout-shift-x, 0px) 0;
    }

    .dc-align-panel[data-popout-placement="above"] {
      top: auto;
      bottom: calc(100% + 8px);
    }

    .dc-scope-chip,
    .dc-target-chip {
      background: var(--mv-surface-tonal);
    }

    .dc-scope-chip[aria-pressed="true"] {
      background: var(--mv-active-fill);
    }

    .dc-target-chip[aria-pressed="true"] {
      background: var(--mv-tint-ok);
    }
  }

  @container (max-width: 679px) {
    table.dc-table,
    table.dc-table thead,
    table.dc-table tbody,
    table.dc-table tr,
    table.dc-table th,
    table.dc-table td {
      display: block;
    }

    table.dc-table thead {
      display: none;
    }

    table.dc-table tbody {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    tr.dc-row {
      border-radius: var(--mv-radius-m);
      background: var(--mv-surface-tonal);
      padding: 10px 12px;
    }

    tr.dc-row:hover {
      background: var(--mv-surface-tonal-hover);
    }

    tr.dc-row.is-selected {
      background: var(--mv-active-fill);
      box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
    }

    th.dc-room-cell {
      min-width: 0;
      border-inline-start: none;
      padding: 0 0 8px;
      margin-block-end: 6px;
      border-block-end: 1px solid var(--mv-divider);
    }

    tr.dc-row.is-selected > th.dc-room-cell {
      border-inline-start-color: transparent;
    }

    td.dc-cell {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 4px 8px;
      padding: 4px 0;
      border-block-end: none;
      min-width: 0;
    }

    td.dc-cell[data-label]::before {
      content: attr(data-label);
      font-size: var(--mv-font-s);
      font-weight: 600;
      color: var(--mv-subtle-muted);
      flex-shrink: 0;
    }
  }

  @media (pointer: coarse) {
    .dc-toolbar-btn,
    .dc-row-btn {
      min-height: 40px;
    }

    .dc-align-close {
      width: 36px;
      height: 36px;
    }
  }

  @media (forced-colors: active) {
    .dc-align-panel,
    .dc-diff-chip {
      border: 1px solid CanvasText;
      box-shadow: none;
    }

    .dc-scope-chip[aria-pressed="true"],
    .dc-target-chip[aria-pressed="true"] {
      border: 2px solid Highlight;
      box-shadow: none;
    }

    tr.dc-row.is-selected > th.dc-room-cell {
      border-inline-start: 3px solid Highlight;
    }

    .dc-diff-dot {
      forced-color-adjust: none;
      background: Highlight;
    }

    @container (max-width: 679px) {
      tr.dc-row {
        border: 1px solid CanvasText;
      }

      tr.dc-row.is-selected {
        border: 2px solid Highlight;
        box-shadow: none;
      }
    }
  }

  @media (prefers-reduced-motion: reduce) {
    tr.dc-row,
    .dc-row-btn {
      transition: none;
    }

    .dc-align-panel {
      animation: none;
    }
  }
`;
