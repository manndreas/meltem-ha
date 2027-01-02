/**
 * Scoped styles for `custom:meltem-climate-matrix-card`.
 */

import { type CSSResult, css, unsafeCSS } from "lit";

function _compactMatrixRules(maxWidth: string, scope = ""): CSSResult {
  const p = scope ? `${scope} ` : "";
  return unsafeCSS(`
    @container (max-width: ${maxWidth}) {
      ${p}.cm-head-group,
      ${p}.cm-head {
        display: none;
      }

      ${p}.cm-row {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        align-items: center;
        row-gap: 6px;
        column-gap: 0;
        padding: 10px 12px;
      }

      ${p}.cm-room-cell {
        grid-column: 1 / 2;
        align-self: stretch;
        display: flex;
        align-items: center;
        min-width: 0;
        padding-inline-end: 8px;
      }

      ${p}.cm-cell-airflow {
        grid-column: 2 / 3;
        align-self: stretch;
        justify-content: flex-end;
        padding-inline-start: 8px;
      }

      ${p}.cm-row:has(.cm-cell:not(.cm-cell-airflow)) .cm-room-cell,
      ${p}.cm-row:has(.cm-cell:not(.cm-cell-airflow)) .cm-cell-airflow {
        padding-block-end: 6px;
        margin-block-end: 2px;
        border-block-end: 1px solid var(--mv-divider);
      }

      ${p}.cm-cell:not(.cm-cell-airflow) {
        justify-content: flex-start;
        padding-inline-end: 8px;
      }

      ${p}.cm-dehum-wrap {
        justify-content: flex-start;
      }

      ${p}.cm-val-btn,
      ${p}.cm-val-static {
        justify-content: flex-start;
        max-width: 100%;
        min-width: 0;
        margin-block: 0;
        text-align: start;
        font-size: var(--mv-font-s);
        white-space: normal;
      }

      ${p}.cm-val-inner {
        flex-direction: row;
        align-items: center;
        flex-wrap: wrap;
        gap: 2px 5px;
      }

      ${p}.cm-cell-lbl {
        display: inline;
      }
    }
  `);
}

export const CLIMATE_MATRIX_CARD_STYLES = css`
  .cm-header-meta {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
  }

  .cm-post-error:not(.is-empty),
  .cm-offline-alert:not(.is-empty) {
    margin-block-end: 10px;
  }

  .cm-post-error.is-empty,
  .cm-offline-alert.is-empty {
    margin-block-end: 0;
  }

  .cm-table {
    display: flex;
    flex-direction: column;
    overflow: visible;
  }

  .cm-head {
    display: grid;
    grid-template-columns: var(--cm-cols, minmax(8.25rem, 1.5fr) minmax(5.25rem, 0.9fr));
    align-items: center;
    gap: 8px;
    padding: 2px 12px 8px;
  }

  .cm-col-head {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    padding-block: 1px 2px;
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    text-align: end;
    line-height: 1.4;
    white-space: nowrap;
  }

  .cm-col-head.is-room {
    text-align: start;
  }

  .cm-col-head.is-center {
    text-align: center;
  }

  .cm-body {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  /* Calm borderless Material 3 tonal rows with generous column gap preventing target overlap. */
  .cm-row {
    display: grid;
    grid-template-columns: var(--cm-cols, minmax(8.25rem, 1.5fr) minmax(5.25rem, 0.9fr));
    align-items: center;
    gap: 8px;
    padding: 9px 12px;
    border-radius: var(--mv-radius-m);
    background: var(--mv-surface-tonal);
    transition: background-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .cm-table.is-many-rooms .cm-body {
    gap: 4px;
  }

  .cm-table.is-many-rooms .cm-row {
    padding-block: 6px;
  }

  .cm-overflow-row {
    display: flex;
    justify-content: center;
    margin-block-start: 10px;
  }

  .cm-overflow-toggle {
    min-height: 34px;
    padding-inline: 14px;
  }

  .cm-row.is-offline {
    background: color-mix(in srgb, var(--error-color, #e53935) 7%, var(--mv-surface-card));
  }

  .cm-room-cell {
    min-width: 0;
  }

  .cm-room-head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 6px;
    flex: 1 1 auto;
    width: 100%;
    min-width: 0;
  }

  .cm-room-link {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    max-width: calc(100% + 4px);
    min-height: 28px;
    padding: 2px 4px;
    margin-block: -2px;
    margin-inline: -4px 0;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--primary-text-color, #212121);
    font: inherit;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.25;
    cursor: pointer;
    text-align: start;
    text-decoration: none;
    transition: color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  /* Keep rest drill-icon >= 3.0:1 (WCAG 1.4.11) on Light offline-tinted rows. */
  .cm-room-link .mv-drill-icon {
    color: var(--mv-subtle-muted);
  }

  .cm-room-link:hover:where(:not(:disabled)) {
    color: var(--mv-primary-ink);
  }

  .cm-room-link:hover:where(:not(:disabled)) .mv-drill-icon {
    opacity: 1;
    color: var(--mv-primary-accent);
  }

  .cm-room-link:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .cm-room-static {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    min-height: 28px;
    min-width: 0;
    max-width: 100%;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .cm-room-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .cm-mode-chip {
    flex-shrink: 0;
  }

  /* Keep neutral status pills (Off / Unknown) visually distinct over tonal rows. */
  .cm-mode-chip:not(.is-ok):not(.is-warn):not(.is-error):not(.is-info):not(.is-intensive) {
    background: var(--mv-surface-recessed);
  }

  .cm-cell {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    min-width: 0;
  }

  .cm-cell-dehum {
    justify-content: center;
  }

  /* Clamped -2px inline margin paired with 8px column gap guarantees zero target overlap. */
  .cm-val-btn,
  .cm-val-static {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    min-height: 28px;
    padding: 2px 4px;
    margin: -2px -2px;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--primary-text-color, #212121);
    font: inherit;
    font-size: var(--mv-font-m);
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
    text-align: end;
    white-space: nowrap;
  }

  .cm-val-inner {
    display: inline-flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 1px;
  }

  .cm-val-btn {
    min-width: 28px;
    cursor: pointer;
    transition: background-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .cm-val-btn:hover:where(:not(:disabled)) {
    background: var(--mv-surface-tonal-hover);
  }

  /* Keep warning/error pill buttons free of blue hover wash; the pill itself deepens on hover. */
  .cm-val-btn:has(.is-pill.is-warn, .is-pill.is-error):hover:where(:not(:disabled)) {
    background: transparent;
  }

  .cm-val-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .cm-cell-lbl {
    display: none;
    font-size: var(--mv-font-s);
    font-weight: 500;
    color: var(--mv-subtle-muted);
  }

  .cm-val-main {
    font-weight: 600;
    color: var(--primary-text-color, #212121);
    transition:
      color var(--mv-dur-fast) var(--mv-ease-standard),
      background-color var(--mv-dur-fast) var(--mv-ease-standard),
      border-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .cm-val-btn:hover:where(:not(:disabled)) .cm-val-main:not(.is-pill) {
    color: var(--mv-primary-ink);
  }

  .cm-val-main.is-muted {
    font-weight: 500;
    color: var(--mv-subtle-muted);
  }

  .cm-val-main.is-pill {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 3px;
    min-height: 22px;
    padding: 2px 8px;
    border-radius: var(--mv-radius-pill);
    font-size: var(--mv-font-s);
    border: 1px solid transparent;
  }

  .cm-risk-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 13px;
    height: 13px;
    --mdc-icon-size: 13px;
    line-height: 1;
    flex-shrink: 0;
  }

  .cm-val-main.is-pill.is-warn .cm-risk-icon {
    color: var(--mv-warn-accent);
  }

  .cm-val-main.is-pill.is-error .cm-risk-icon {
    color: var(--mv-error-accent);
  }

  @supports (text-box: trim-both cap alphabetic) {
    .cm-val-main.is-pill {
      text-box: trim-both cap alphabetic;
    }
  }

  /* Pill borders carry warning/error state without an icon: enforce WCAG 1.4.11 >= 3.0:1. */
  .cm-val-main.is-pill.is-warn {
    background: var(--mv-tint-warn);
    border-color: var(--mv-warn-accent);
  }

  .cm-val-btn:hover:where(:not(:disabled)) .cm-val-main.is-pill.is-warn {
    background: color-mix(in srgb, var(--warning-color, #ffa600) 22%, var(--mv-surface-card));
    border-color: var(--mv-warn-accent);
  }

  .cm-val-main.is-pill.is-error {
    background: var(--mv-tint-error);
    border-color: var(--mv-error-accent);
  }

  .cm-val-btn:hover:where(:not(:disabled)) .cm-val-main.is-pill.is-error {
    background: color-mix(in srgb, var(--error-color, #e53935) 22%, var(--mv-surface-card));
    border-color: var(--mv-error-accent);
  }

  .cm-val-sub {
    font-size: var(--mv-font-s);
    font-weight: 500;
    color: var(--mv-subtle-muted);
    line-height: 1.15;
  }

  .cm-dehum-wrap {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-height: 28px;
  }

  .cm-dehum-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    --mdc-icon-size: 18px;
    line-height: 1;
  }

  .cm-dehum-icon.is-ok {
    color: var(--mv-recovery-accent);
  }

  .cm-dehum-icon.is-muted {
    color: var(--mv-subtle-muted);
  }

  /* Compact stacked 2-line room layout matched to rem column-count track minima + gaps + padding */
  ${_compactMatrixRules("46.25rem", '.cm-table[data-cols="8"]')}
  ${_compactMatrixRules("41.75rem", '.cm-table[data-cols="7"]')}
  ${_compactMatrixRules("37.25rem", '.cm-table[data-cols="6"]')}
  ${_compactMatrixRules("34rem")}

  @container (max-width: 22rem) {
    .cm-row {
      grid-template-columns: minmax(0, 1fr);
    }

    .cm-room-cell,
    .cm-cell-airflow {
      grid-column: 1 / -1;
      justify-content: flex-start;
      padding-inline: 0;
    }

    .cm-row:has(.cm-cell:not(.cm-cell-airflow)) .cm-room-cell {
      padding-block-end: 0;
      margin-block-end: 0;
      border-block-end: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .cm-row,
    .cm-room-link,
    .cm-val-btn,
    .cm-val-main {
      transition: none;
    }
  }
`;
