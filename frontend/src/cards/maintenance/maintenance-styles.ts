import { css } from "lit";

export const MAINTENANCE_CARD_STYLES = css`
  .hm-wrap {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .hm-col-overview,
  .hm-col-diagnostics {
    display: contents;
  }

  @container (min-width: 820px) {
    .hm-wrap.is-all {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 20px;
      align-items: start;
    }

    .hm-wrap.is-all .hm-col-overview,
    .hm-wrap.is-all .hm-col-diagnostics {
      display: flex;
      flex-direction: column;
      gap: 12px;
      min-width: 0;
      container-type: inline-size;
    }

    .hm-wrap.is-all .hm-col-diagnostics {
      padding-inline-start: 20px;
      border-inline-start: 1px solid var(--mv-divider);
    }

    .hm-wrap.is-all > .hm-links-footer {
      grid-column: 1 / -1;
    }
  }

  .hm-title {
    margin: 0;
  }

  .hm-post-error {
    margin-bottom: 10px;
  }

  /* Shared chip refinements for maintenance card pills, badges, and interactive chips */
  .mv-chip.is-compact {
    min-height: 22px;
    padding: 2px 8px;
  }

  .mv-chip.is-muted {
    font-weight: 500;
    color: var(--secondary-text-color);
  }

  .mv-chip ha-icon {
    color: var(--secondary-text-color);
  }

  .mv-chip.is-ok ha-icon,
  .mv-chip.is-subtle ha-icon {
    color: var(--mv-recovery-color);
  }

  .mv-chip.is-warn ha-icon {
    color: var(--warning-color, #f59e0b);
  }

  .mv-chip.is-error ha-icon {
    color: var(--error-color, #e53935);
  }

  .mv-chip.is-info ha-icon {
    color: var(--mv-supply-color);
  }

  a.mv-btn-secondary {
    box-sizing: border-box;
    text-decoration: none;
  }

  .hm-section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .hm-section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .hm-section-title {
    margin: 0;
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--primary-text-color);
  }

  .hm-gateway-head-badges {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  @container (min-width: 440px) {
    .hm-kpi-grid {
      --mv-kpi-cols: 4;
    }

    .hm-cum-grid {
      --mv-kpi-cols: 3;
    }
  }

  .hm-cum-grid {
    --mv-kpi-bg: var(--mv-surface-card);
  }

  .hm-kpi-label {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.25;
    color: var(--secondary-text-color);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
  }

  .hm-kpi-val-row {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    line-height: 1.25;
    min-width: 0;
    max-width: 100%;
  }

  .hm-kpi-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .hm-kpi-dot.ok {
    background: var(--mv-recovery-color);
  }

  .hm-kpi-dot.warn {
    background: var(--warning-color, #f59e0b);
  }

  .hm-kpi-dot.error {
    background: var(--error-color, #e53935);
  }

  .hm-kpi-sub {
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .mv-kpi-tile.is-warn {
    border-inline-start: 3px solid var(--warning-color, #f59e0b);
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 10%, var(--mv-surface-subtle));
  }

  .mv-kpi-tile.is-error {
    border-inline-start: 3px solid var(--error-color, #e53935);
    background: color-mix(in srgb, var(--error-color, #e53935) 10%, var(--mv-surface-subtle));
  }

  button.mv-kpi-tile.is-warn:hover:not(:disabled) {
    border-inline-start-color: var(--warning-color, #f59e0b);
  }

  button.mv-kpi-tile.is-error:hover:not(:disabled) {
    border-inline-start-color: var(--error-color, #e53935);
  }

  .hm-chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .hm-callout {
    font-size: var(--mv-font-xs);
  }

  .hm-callout-text {
    min-width: 0;
    flex: 1 1 140px;
    overflow-wrap: anywhere;
  }

  .hm-list {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--mv-divider);
    border-radius: var(--mv-radius-m);
    overflow: hidden;
  }

  .hm-filter-row {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 10px 12px;
    background: transparent;
    border-bottom: 1px solid var(--mv-divider);
  }

  .hm-filter-row:last-child {
    border-bottom: none;
  }

  .hm-filter-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .hm-filter-name-btn {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    min-height: 26px;
    padding: 3px 4px;
    margin-block: -3px;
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

  .hm-filter-name-btn .mv-drill-icon {
    align-self: center;
  }

  .hm-filter-name-static {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color);
  }

  .hm-filter-name-btn:hover {
    color: var(--primary-color);
  }

  .hm-filter-name-btn:hover .mv-drill-icon {
    opacity: 1;
    color: var(--primary-color);
  }

  .hm-profile-tag {
    font-size: var(--mv-font-xs);
    font-weight: 500;
    color: var(--secondary-text-color);
  }

  @container (max-width: 390px) {
    .hm-profile-tag {
      display: none;
    }
  }

  .hm-bar-track {
    width: 100%;
    height: 6px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-subtle);
    overflow: hidden;
  }

  .hm-bar-fill {
    height: 100%;
    border-radius: var(--mv-radius-pill);
    transition: width 220ms ease;
  }

  .hm-bar-fill.ok {
    background: var(--mv-recovery-color);
  }

  .hm-bar-fill.soon {
    background: var(--warning-color, #f59e0b);
  }

  .hm-bar-fill.due {
    background: var(--error-color, #e53935);
  }

  .hm-filter-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .hm-meta-link {
    display: inline-flex;
    align-items: center;
    min-height: 28px;
    padding: 2px 4px;
    margin-block: -2px;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--secondary-text-color);
    font: inherit;
    font-size: var(--mv-font-xs);
    cursor: pointer;
    text-decoration: underline dotted;
    text-underline-offset: 2px;
    transition: color 120ms ease;
  }

  .hm-meta-link:hover {
    color: var(--primary-color);
  }

  .hm-unit-item {
    border-bottom: 1px solid var(--mv-divider);
  }

  .hm-unit-item:last-child {
    border-bottom: none;
  }

  .hm-unit-summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    padding: 10px 12px;
    border: none;
    background: transparent;
    color: var(--primary-text-color);
    font: inherit;
    cursor: pointer;
    text-align: start;
    transition: background-color 120ms ease;
  }

  .hm-unit-summary:hover {
    background: var(--mv-hover-bg);
  }

  .hm-unit-summary:focus-visible,
  .hm-disclosure-btn:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: -2px;
  }

  .hm-unit-left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1 1 auto;
  }

  .hm-dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    flex-shrink: 0;
    background: var(--secondary-text-color);
  }

  .hm-dot.ok {
    background: var(--mv-recovery-color);
  }

  .hm-dot.stale {
    background: var(--warning-color, #f59e0b);
  }

  .hm-dot.fault,
  .hm-dot.offline {
    background: var(--error-color, #e53935);
  }

  .hm-unit-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .hm-unit-name-line {
    display: flex;
    align-items: baseline;
    gap: 6px;
    flex-wrap: wrap;
  }

  .hm-unit-name {
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--primary-text-color);
  }

  .hm-unit-slave {
    font-size: var(--mv-font-xs);
    font-variant-numeric: tabular-nums;
    color: var(--secondary-text-color);
  }

  .hm-unit-sub {
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .hm-unit-right {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    flex-wrap: wrap;
    justify-content: flex-end;
  }

  .hm-chevron {
    --mdc-icon-size: 18px;
    color: var(--secondary-text-color);
    transition: transform 160ms ease;
  }

  .hm-chevron.open {
    transform: rotate(180deg);
  }

  .hm-unit-details {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 10px 12px 12px;
    background: var(--mv-surface-subtle);
    border-top: 1px solid var(--mv-divider);
  }

  .hm-groups-block {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .hm-groups-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .hm-groups-head-right {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .hm-groups-toggle {
    gap: 3px;
    background: var(--mv-surface-card);
    --mdc-icon-size: 15px;
  }

  .hm-subhead {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--secondary-text-color);
  }

  .hm-group-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
  }

  @container (min-width: 440px) {
    .hm-group-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 4px 10px;
    }
  }

  .hm-group-row {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 5px 8px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-card);
    border: 1px solid var(--mv-divider);
  }

  .hm-group-row.is-warn {
    border-color: color-mix(in srgb, var(--warning-color, #f59e0b) 45%, transparent);
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 8%, var(--mv-surface-card));
  }

  .hm-group-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .hm-group-name {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--primary-text-color);
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .hm-group-age {
    margin-inline-start: auto;
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .hm-group-meta {
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
    word-break: break-word;
  }

  .hm-writes-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .hm-write-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    padding: 5px 8px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-card);
    border: 1px solid var(--mv-divider);
    font-size: var(--mv-font-xs);
  }

  .hm-write-err {
    width: 100%;
    color: var(--secondary-text-color);
    word-break: break-word;
  }

  .hm-detail-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .hm-detail-actions .mv-btn-secondary {
    background: var(--mv-surface-card);
  }

  .hm-disclosure {
    border: 1px solid var(--mv-divider);
    border-radius: var(--mv-radius-m);
    overflow: hidden;
  }

  .hm-disclosure-btn {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    padding: 10px 12px;
    border: none;
    background: transparent;
    color: var(--primary-text-color);
    font: inherit;
    font-size: var(--mv-font-s);
    font-weight: 600;
    cursor: pointer;
    text-align: start;
    transition: background-color 120ms ease;
  }

  .hm-disclosure-btn:hover {
    background: var(--mv-hover-bg);
  }

  .hm-disclosure-left {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .hm-disclosure-left ha-icon {
    --mdc-icon-size: 18px;
    color: var(--secondary-text-color);
  }

  .hm-disclosure-right {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .hm-disclosure-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 10px 12px 12px;
    border-top: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
  }

  .hm-hint {
    margin: 0;
    font-size: var(--mv-font-xs);
    line-height: 1.45;
    color: var(--secondary-text-color);
  }

  .hm-links-footer {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding-top: 10px;
    border-top: 1px solid var(--mv-divider);
  }

  @media (prefers-reduced-motion: reduce) {
    .hm-bar-fill,
    .hm-chevron,
    .hm-unit-summary,
    .hm-disclosure-btn,
    .hm-filter-name-btn,
    .hm-meta-link {
      transition: none;
    }
  }
`;
