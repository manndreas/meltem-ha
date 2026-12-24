import { css } from "lit";

export const CLIMATE_MATRIX_CARD_STYLES = css`
  .cm-title {
    margin: 0;
  }

  .cm-header-meta {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    max-width: 100%;
  }

  .cm-post-error {
    margin-bottom: 10px;
  }

  .cm-table {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--mv-divider);
    border-radius: var(--mv-radius-m);
    overflow: visible;
  }

  .cm-head-group {
    display: block;
  }

  .cm-head {
    display: grid;
    grid-template-columns: var(--cm-cols);
    align-items: center;
    gap: 5px;
    padding: 7px 10px;
    background: var(--mv-surface-subtle);
    border-bottom: 1px solid var(--mv-divider);
    border-start-start-radius: calc(var(--mv-radius-m) - 1px);
    border-start-end-radius: calc(var(--mv-radius-m) - 1px);
  }

  .cm-col-head {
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
    grid-template-columns: var(--cm-cols);
    align-items: center;
    gap: 5px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--mv-divider);
    transition: background-color 120ms ease;
  }

  .cm-row:last-child {
    border-bottom: none;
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
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    max-width: 100%;
    min-height: 28px;
    padding: 2px 4px;
    margin-block: -2px;
    margin-inline-start: -4px;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--primary-text-color);
    font: inherit;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    cursor: pointer;
    text-align: start;
    text-decoration: none;
    transition: color 120ms ease;
  }

  .cm-room-link:hover {
    color: var(--mv-primary-ink);
  }

  .cm-room-link:hover .mv-drill-icon {
    opacity: 1;
    color: var(--mv-primary-accent);
  }

  .cm-room-static {
    display: inline-flex;
    align-items: center;
    min-height: 28px;
    min-width: 0;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color);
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
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    min-height: 28px;
    padding: 2px 4px;
    margin: -2px -4px;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--primary-text-color);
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
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .cm-val-btn:hover {
    background: var(--mv-hover-bg);
  }

  .cm-cell-lbl {
    display: none;
    font-size: var(--mv-font-xs);
    font-weight: 500;
    color: var(--mv-subtle-muted);
  }

  .cm-val-main {
    font-weight: 600;
    color: var(--primary-text-color);
    transition: color 120ms ease;
  }

  .cm-val-btn:hover .cm-val-main:not(.is-pill) {
    color: var(--mv-primary-ink);
  }

  .cm-val-main.is-muted {
    font-weight: 500;
    color: var(--mv-subtle-muted);
  }

  .cm-val-main.is-pill {
    display: inline-flex;
    align-items: center;
    /* +1px top / -1px bottom optical offset matching .mv-chip.is-compact. */
    padding: 3px 7px 1px;
    border-radius: var(--mv-radius-pill);
    font-size: var(--mv-font-xs);
    border: 1px solid var(--mv-divider);
  }

  .cm-val-main.is-pill.is-warn {
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 14%, transparent);
    border-color: color-mix(in srgb, var(--warning-color, #f59e0b) 42%, transparent);
    color: var(--primary-text-color);
  }

  .cm-val-main.is-pill.is-error {
    background: color-mix(in srgb, var(--error-color, #e53935) 14%, transparent);
    border-color: color-mix(in srgb, var(--error-color, #e53935) 44%, transparent);
    color: var(--primary-text-color);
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
    opacity: 0.72;
  }

  /* Compact stacked 2-line room layout matched to actual column-count track minima */
  @container (max-width: 619px) {
    .cm-table[data-cols="8"] .cm-head-group,
    .cm-table[data-cols="8"] .cm-head {
      display: none;
    }

    .cm-table[data-cols="8"] .cm-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
      padding: 9px 10px;
    }

    .cm-table[data-cols="8"] .cm-room-cell {
      flex: 1 1 160px;
      min-width: 0;
    }

    .cm-table[data-cols="8"] .cm-cell-airflow {
      margin-inline-start: auto;
      flex-shrink: 0;
    }

    .cm-table[data-cols="8"] .cm-cell:not(.cm-cell-airflow),
    .cm-table[data-cols="8"] .cm-cell-dehum {
      justify-content: flex-start;
    }

    .cm-table[data-cols="8"] .cm-val-btn,
    .cm-table[data-cols="8"] .cm-val-static {
      margin-block: 0;
      text-align: start;
      font-size: var(--mv-font-xs);
    }

    .cm-table[data-cols="8"] .cm-val-inner {
      flex-direction: row;
      align-items: baseline;
      gap: 4px;
    }

    .cm-table[data-cols="8"] .cm-cell-lbl {
      display: inline;
    }

    .cm-table[data-cols="8"] .cm-cell-lbl.is-mobile-sr {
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
  }

  @container (max-width: 579px) {
    .cm-table[data-cols="7"] .cm-head-group,
    .cm-table[data-cols="7"] .cm-head {
      display: none;
    }

    .cm-table[data-cols="7"] .cm-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
      padding: 9px 10px;
    }

    .cm-table[data-cols="7"] .cm-room-cell {
      flex: 1 1 160px;
      min-width: 0;
    }

    .cm-table[data-cols="7"] .cm-cell-airflow {
      margin-inline-start: auto;
      flex-shrink: 0;
    }

    .cm-table[data-cols="7"] .cm-cell:not(.cm-cell-airflow),
    .cm-table[data-cols="7"] .cm-cell-dehum {
      justify-content: flex-start;
    }

    .cm-table[data-cols="7"] .cm-val-btn,
    .cm-table[data-cols="7"] .cm-val-static {
      margin-block: 0;
      text-align: start;
      font-size: var(--mv-font-xs);
    }

    .cm-table[data-cols="7"] .cm-val-inner {
      flex-direction: row;
      align-items: baseline;
      gap: 4px;
    }

    .cm-table[data-cols="7"] .cm-cell-lbl {
      display: inline;
    }

    .cm-table[data-cols="7"] .cm-cell-lbl.is-mobile-sr {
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
  }

  @container (max-width: 559px) {
    .cm-head-group,
    .cm-head {
      display: none;
    }

    .cm-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
      padding: 9px 10px;
    }

    .cm-room-cell {
      flex: 1 1 160px;
      min-width: 0;
    }

    .cm-cell-airflow {
      margin-inline-start: auto;
      flex-shrink: 0;
    }

    .cm-cell:not(.cm-cell-airflow),
    .cm-cell-dehum {
      justify-content: flex-start;
    }

    .cm-val-btn,
    .cm-val-static {
      margin-block: 0;
      text-align: start;
      font-size: var(--mv-font-xs);
    }

    .cm-val-inner {
      flex-direction: row;
      align-items: baseline;
      gap: 4px;
    }

    .cm-cell-lbl {
      display: inline;
    }

    .cm-cell-lbl.is-mobile-sr {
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
