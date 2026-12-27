/**
 * Scoped styles for `custom:meltem-climate-matrix-card`.
 */

import { type CSSResult, css, unsafeCSS } from "lit";

function _compactMatrixRules(maxWidth: number, scope = ""): CSSResult {
  const p = scope ? `${scope} ` : "";
  return unsafeCSS(`
    @container (max-width: ${maxWidth}px) {
      ${p}.cm-head-group,
      ${p}.cm-head {
        display: none;
      }

      ${p}.cm-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px 12px;
        padding: 9px 10px;
      }

      ${p}.cm-row:first-child {
        border-start-start-radius: calc(var(--mv-radius-m) - 1px);
        border-start-end-radius: calc(var(--mv-radius-m) - 1px);
      }

      ${p}.cm-room-cell {
        flex: 1 1 160px;
        min-width: 0;
      }

      ${p}.cm-cell-airflow {
        margin-inline-start: auto;
        flex-shrink: 0;
      }

      ${p}.cm-cell:not(.cm-cell-airflow) {
        justify-content: flex-start;
      }

      ${p}.cm-val-btn,
      ${p}.cm-val-static {
        justify-content: flex-start;
        margin-block: 0;
        text-align: start;
        font-size: var(--mv-font-xs);
      }

      ${p}.cm-val-inner {
        flex-direction: row;
        align-items: baseline;
        gap: 4px;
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

  .cm-post-error {
    margin-block-end: 10px;
  }

  .cm-table {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--mv-divider);
    border-radius: var(--mv-radius-m);
    overflow: visible;
  }

  .cm-head {
    display: grid;
    grid-template-columns: var(--cm-cols, minmax(124px, 1.5fr) minmax(68px, 0.85fr));
    align-items: center;
    gap: 5px;
    padding: 7px 10px;
    background: var(--mv-surface-subtle);
    border-block-end: 1px solid var(--mv-divider);
    border-start-start-radius: calc(var(--mv-radius-m) - 1px);
    border-start-end-radius: calc(var(--mv-radius-m) - 1px);
  }

  .cm-col-head {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    text-align: end;
    line-height: 1.2;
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
  }

  .cm-row {
    display: grid;
    grid-template-columns: var(--cm-cols, minmax(124px, 1.5fr) minmax(68px, 0.85fr));
    align-items: center;
    gap: 5px;
    padding: 8px 10px;
    border-block-end: 1px solid var(--mv-divider);
    transition: background-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .cm-row:last-child {
    border-block-end: none;
    border-end-start-radius: calc(var(--mv-radius-m) - 1px);
    border-end-end-radius: calc(var(--mv-radius-m) - 1px);
  }

  .cm-row.is-offline {
    background: color-mix(in srgb, var(--error-color, #e53935) 6%, transparent);
  }

  .cm-room-cell {
    min-width: 0;
  }

  .cm-room-head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 6px;
    min-width: 0;
  }

  .cm-room-link {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    max-width: 100%;
    min-height: 28px;
    padding: 2px 4px;
    margin-block: -2px;
    margin-inline: -4px 0;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--primary-text-color, #212121);
    font: inherit;
    font-size: var(--mv-font-s);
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
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .cm-room-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .cm-mode-chip {
    flex-shrink: 0;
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

  .cm-val-btn,
  .cm-val-static {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    min-height: 28px;
    padding: 2px 4px;
    margin: -2px -4px;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--primary-text-color, #212121);
    font: inherit;
    font-size: var(--mv-font-s);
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
    background: var(--mv-hover-bg);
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
    font-size: var(--mv-font-xs);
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
    min-height: 22px;
    /* +1px top / -1px bottom optical offset matching .mv-chip.is-compact. */
    padding: 3px 7px 1px;
    border-radius: var(--mv-radius-pill);
    font-size: var(--mv-font-xs);
    border: 1px solid var(--mv-divider);
  }

  /* Pill borders carry warning/error state without an icon: enforce WCAG 1.4.11 >= 3.0:1. */
  .cm-val-main.is-pill.is-warn {
    background: color-mix(in srgb, var(--warning-color, #ffa600) 14%, transparent);
    border-color: color-mix(in srgb, var(--mv-warn-accent) 90%, transparent);
  }

  .cm-val-btn:hover:where(:not(:disabled)) .cm-val-main.is-pill.is-warn {
    background: color-mix(in srgb, var(--warning-color, #ffa600) 22%, transparent);
    border-color: var(--mv-warn-accent);
  }

  .cm-val-main.is-pill.is-error {
    background: color-mix(in srgb, var(--error-color, #e53935) 14%, transparent);
    border-color: color-mix(in srgb, var(--error-color, #e53935) 90%, transparent);
  }

  .cm-val-btn:hover:where(:not(:disabled)) .cm-val-main.is-pill.is-error {
    background: color-mix(in srgb, var(--error-color, #e53935) 22%, transparent);
    border-color: var(--error-color, #e53935);
  }

  .cm-val-sub {
    font-size: var(--mv-font-xs);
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

  /* Compact stacked 2-line room layout matched to actual column-count track minima */
  ${_compactMatrixRules(619, '.cm-table[data-cols="8"]')}
  ${_compactMatrixRules(579, '.cm-table[data-cols="7"]')}
  ${_compactMatrixRules(559)}

  @media (prefers-reduced-motion: reduce) {
    .cm-row,
    .cm-room-link,
    .cm-val-btn,
    .cm-val-main {
      transition: none;
    }
  }
`;
