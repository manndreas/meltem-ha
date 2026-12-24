import { css } from "lit";

export const SYSTEM_HEALTH_CARD_STYLES = css`
  .sh-wrap {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .sh-col-gateway,
  .sh-col-units {
    display: contents;
  }

  @container (min-width: 820px) {
    .sh-wrap {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 20px;
      align-items: start;
    }

    .sh-wrap .sh-col-gateway,
    .sh-wrap .sh-col-units {
      display: flex;
      flex-direction: column;
      gap: 12px;
      min-width: 0;
      container-type: inline-size;
    }

    .sh-wrap .sh-col-units {
      padding-inline-start: 20px;
      border-inline-start: 1px solid var(--mv-divider);
    }

    .sh-wrap > .sh-links-footer {
      grid-column: 1 / -1;
    }
  }

  .sh-title {
    margin: 0;
  }

  .sh-post-error {
    margin-bottom: 10px;
  }

  .sh-section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .sh-section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .sh-section-title {
    margin: 0;
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--primary-text-color);
  }

  .sh-gateway-head-badges {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  @container (min-width: 440px) {
    .sh-kpi-grid {
      --mv-kpi-cols: 4;
    }

    .sh-cum-grid {
      --mv-kpi-cols: 3;
    }
  }

  .sh-cum-grid {
    --mv-kpi-bg: var(--mv-surface-card);
  }

  .sh-kpi-label {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
  }

  .sh-kpi-val-row {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    line-height: 1.25;
    min-width: 0;
    max-width: 100%;
  }

  .sh-kpi-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .sh-kpi-dot.ok {
    background: var(--mv-recovery-accent);
  }

  .sh-kpi-dot.warn {
    background: var(--mv-warn-accent);
  }

  .sh-kpi-dot.error {
    background: var(--error-color, #e53935);
  }

  .sh-kpi-sub {
    font-size: var(--mv-font-xs);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .mv-kpi-tile.is-warn {
    border-color: color-mix(in srgb, var(--warning-color, #f59e0b) 48%, transparent);
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 10%, var(--mv-surface-subtle));
  }

  .mv-kpi-tile.is-error {
    border-color: color-mix(in srgb, var(--error-color, #e53935) 48%, transparent);
    background: color-mix(in srgb, var(--error-color, #e53935) 10%, var(--mv-surface-subtle));
  }

  .sh-callout-live.is-empty {
    height: 0;
    overflow: hidden;
    pointer-events: none;
  }

  .sh-callout-live.is-empty.is-start {
    margin-block-end: -10px;
  }

  .sh-callout-live.is-empty.is-end {
    margin-block-start: -8px;
  }

  .sh-chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .sh-callout {
    font-size: var(--mv-font-xs);
  }

  .sh-callout-text {
    min-width: 0;
    flex: 1 1 140px;
    overflow-wrap: anywhere;
  }

  .sh-list {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--mv-divider);
    border-radius: var(--mv-radius-m);
    overflow: hidden;
  }

  .sh-unit-item {
    border-bottom: 1px solid var(--mv-divider);
  }

  .sh-unit-item:last-child {
    border-bottom: none;
  }

  .sh-unit-summary {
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

  .sh-unit-summary:hover {
    background: var(--mv-hover-bg);
  }

  .sh-unit-summary:focus-visible,
  .sh-disclosure-btn:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: -2px;
  }

  .sh-unit-left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1 1 auto;
  }

  .sh-dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    flex-shrink: 0;
    background: var(--secondary-text-color);
  }

  .sh-dot.ok {
    background: var(--mv-recovery-accent);
  }

  .sh-dot.stale {
    background: var(--mv-warn-accent);
  }

  .sh-dot.fault,
  .sh-dot.offline {
    background: var(--error-color, #e53935);
  }

  .sh-unit-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .sh-unit-name-line {
    display: flex;
    align-items: baseline;
    gap: 6px;
    flex-wrap: wrap;
  }

  .sh-unit-name {
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--primary-text-color);
  }

  .sh-unit-slave {
    font-size: var(--mv-font-xs);
    font-variant-numeric: tabular-nums;
    color: var(--secondary-text-color);
  }

  .sh-unit-sub {
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .sh-unit-right {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    flex-wrap: wrap;
    justify-content: flex-end;
  }

  .sh-chevron {
    --mdc-icon-size: 18px;
    color: var(--secondary-text-color);
    transition: transform 160ms ease;
  }

  .sh-chevron.open {
    transform: rotate(180deg);
  }

  .sh-unit-details {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 10px 12px 12px;
    background: var(--mv-surface-subtle);
    border-top: 1px solid var(--mv-divider);
  }

  .sh-groups-block {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .sh-groups-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .sh-groups-head-right {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .sh-groups-toggle {
    gap: 3px;
    background: var(--mv-surface-card);
    --mdc-icon-size: 15px;
  }

  .sh-subhead {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  .sh-group-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
  }

  @container (min-width: 440px) {
    .sh-group-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 4px 10px;
    }
  }

  .sh-group-row {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 5px 8px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-card);
    border: 1px solid var(--mv-divider);
  }

  .sh-group-row.is-warn {
    border-color: color-mix(in srgb, var(--warning-color, #f59e0b) 45%, transparent);
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 8%, var(--mv-surface-card));
  }

  .sh-group-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .sh-group-name {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--primary-text-color);
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sh-group-age {
    margin-inline-start: auto;
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .sh-group-meta {
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
    word-break: break-word;
  }

  .sh-writes-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .sh-write-row {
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

  .sh-write-err {
    width: 100%;
    color: var(--secondary-text-color);
    word-break: break-word;
  }

  .sh-detail-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  .sh-detail-actions .mv-btn-secondary {
    background: var(--mv-surface-card);
  }

  :host(:dir(rtl)) .sh-detail-actions ha-icon[icon="mdi:arrow-right"] {
    transform: translateY(-1px) scaleX(-1);
  }

  .sh-disclosure {
    border: 1px solid var(--mv-divider);
    border-radius: var(--mv-radius-m);
    overflow: hidden;
  }

  .sh-disclosure-btn {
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

  .sh-disclosure-btn:hover {
    background: var(--mv-hover-bg);
  }

  .sh-disclosure-left {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .sh-disclosure-left ha-icon {
    --mdc-icon-size: 18px;
    color: var(--secondary-text-color);
  }

  .sh-disclosure-right {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .sh-disclosure-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 10px 12px 12px;
    border-top: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
  }

  .sh-hint {
    margin: 0;
    font-size: var(--mv-font-xs);
    line-height: 1.45;
    color: var(--mv-subtle-muted);
  }

  .sh-links-footer {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding-top: 10px;
    border-top: 1px solid var(--mv-divider);
  }

  @media (prefers-reduced-motion: reduce) {
    .sh-chevron,
    .sh-unit-summary,
    .sh-disclosure-btn {
      transition: none;
    }
  }
`;
