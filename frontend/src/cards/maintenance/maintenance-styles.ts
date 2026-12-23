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

  .hm-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .hm-title-row {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .hm-title-row ha-icon {
    --mdc-icon-size: 20px;
    color: var(--primary-color);
    flex-shrink: 0;
  }

  .hm-title {
    margin: 0;
    font-size: var(--mv-card-title-size);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color);
  }

  .hm-status-pill {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 9px;
    border-radius: 999px;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--primary-text-color);
    border: 1px solid var(--divider-color, rgba(127, 127, 127, 0.28));
    background: var(--mv-surface-subtle);
  }

  .hm-post-error {
    margin-bottom: 10px;
  }

  button.hm-status-pill {
    min-height: 28px;
    padding: 4px 10px;
    cursor: pointer;
    font-family: inherit;
    transition: border-color 0.15s ease, background-color 0.15s ease;
  }

  button.hm-status-pill:hover {
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 45%, transparent);
    background: var(--mv-hover-bg);
  }

  .hm-status-pill ha-icon {
    --mdc-icon-size: 14px;
    flex-shrink: 0;
  }

  .hm-status-pill.subtle {
    background: var(--mv-surface-subtle);
    border-color: var(--mv-divider);
  }

  .hm-status-pill.subtle ha-icon {
    color: var(--mv-recovery-color);
  }

  .hm-status-pill.ok {
    background: color-mix(in srgb, var(--mv-recovery-color) 12%, transparent);
    border-color: color-mix(in srgb, var(--mv-recovery-color) 38%, transparent);
  }

  .hm-status-pill.ok ha-icon {
    color: var(--mv-recovery-color);
  }

  .hm-status-pill.warn {
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 14%, transparent);
    border-color: color-mix(in srgb, var(--warning-color, #f59e0b) 42%, transparent);
  }

  .hm-status-pill.warn ha-icon {
    color: var(--warning-color, #f59e0b);
  }

  .hm-status-pill.error {
    background: color-mix(in srgb, var(--error-color, #e53935) 12%, transparent);
    border-color: color-mix(in srgb, var(--error-color, #e53935) 42%, transparent);
  }

  .hm-status-pill.error ha-icon {
    color: var(--error-color, #e53935);
  }

  .hm-status-pill.info {
    background: color-mix(in srgb, var(--mv-supply-color) 12%, transparent);
    border-color: color-mix(in srgb, var(--mv-supply-color) 38%, transparent);
  }

  .hm-status-pill.info ha-icon {
    color: var(--mv-supply-color);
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

  .hm-transport-badge {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 9px;
    border-radius: 999px;
    font-size: var(--mv-font-xs);
    font-weight: 500;
    color: var(--secondary-text-color);
    background: var(--mv-surface-subtle);
    border: 1px solid var(--mv-divider);
  }

  .hm-kpi-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  @container (min-width: 440px) {
    .hm-kpi-grid {
      grid-template-columns: repeat(4, minmax(0, 1fr));
    }
  }

  .hm-kpi {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 3px;
    padding: 8px 10px;
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
    color: var(--primary-text-color);
    text-align: start;
    font: inherit;
    min-width: 0;
  }

  button.hm-kpi {
    cursor: pointer;
    transition: background 120ms ease, border-color 120ms ease;
  }

  button.hm-kpi:hover {
    background: var(--mv-hover-bg);
    border-color: color-mix(in srgb, var(--primary-color) 42%, transparent);
  }

  button.hm-kpi:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 2px;
  }

  .hm-kpi-label {
    font-size: var(--mv-font-xs);
    font-weight: 600;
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

  .hm-kpi-value {
    font-size: var(--mv-font-m);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    line-height: 1.25;
    color: var(--primary-text-color);
  }

  .hm-kpi-sub {
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .hm-kpi.is-warn {
    border-inline-start: 3px solid var(--warning-color, #f59e0b);
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 10%, var(--mv-surface-subtle));
  }

  .hm-kpi.is-error {
    border-inline-start: 3px solid var(--error-color, #e53935);
    background: color-mix(in srgb, var(--error-color, #e53935) 10%, var(--mv-surface-subtle));
  }

  .hm-chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .hm-chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 8px;
    border-radius: 999px;
    font-size: var(--mv-font-xs);
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color);
    background: var(--mv-surface-subtle);
    border: 1px solid var(--divider-color, rgba(127, 127, 127, 0.24));
    font-family: inherit;
  }

  button.hm-chip {
    min-height: 28px;
    padding: 4px 9px;
    cursor: pointer;
  }

  button.hm-chip:hover {
    background: var(--mv-hover-bg);
  }

  button.hm-chip:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 2px;
  }

  .hm-chip.warn {
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 14%, transparent);
    border-color: color-mix(in srgb, var(--warning-color, #f59e0b) 42%, transparent);
  }

  .hm-chip.error {
    background: color-mix(in srgb, var(--error-color, #e53935) 14%, transparent);
    border-color: color-mix(in srgb, var(--error-color, #e53935) 45%, transparent);
  }

  .hm-chip ha-icon {
    --mdc-icon-size: 13px;
    color: var(--secondary-text-color);
  }

  .hm-chip.warn ha-icon {
    color: var(--warning-color, #f59e0b);
  }

  .hm-chip.error ha-icon {
    color: var(--error-color, #e53935);
  }

  .hm-callout {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 8px 10px;
    border-radius: var(--mv-radius-s);
    font-size: var(--mv-font-xs);
    line-height: 1.4;
    color: var(--primary-text-color);
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 12%, transparent);
    border: 1px solid color-mix(in srgb, var(--warning-color, #f59e0b) 38%, transparent);
    border-inline-start: 3px solid var(--warning-color, #f59e0b);
    word-break: break-word;
  }

  .hm-callout ha-icon {
    --mdc-icon-size: 16px;
    color: var(--warning-color, #f59e0b);
    flex-shrink: 0;
    margin-top: 1px;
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
    align-items: center;
    gap: 6px;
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
    cursor: pointer;
    text-align: start;
    text-decoration: none;
  }

  .hm-filter-name-static {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--primary-text-color);
  }

  .hm-filter-name-btn:hover {
    color: var(--primary-color);
  }

  .hm-filter-name-btn:hover .mv-drill-icon {
    opacity: 1;
    color: var(--primary-color);
  }

  .hm-filter-name-btn:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 2px;
    border-radius: 4px;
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

  .hm-filter-status {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    border: 1px solid transparent;
    background: var(--mv-surface-subtle);
    color: var(--primary-text-color);
    font-family: inherit;
  }

  button.hm-filter-status {
    min-height: 28px;
    padding: 4px 9px;
    cursor: pointer;
  }

  button.hm-filter-status:hover {
    filter: brightness(0.96);
  }

  button.hm-filter-status:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 2px;
  }

  .hm-filter-status.due {
    background: color-mix(in srgb, var(--error-color, #e53935) 14%, transparent);
    border-color: color-mix(in srgb, var(--error-color, #e53935) 45%, transparent);
  }

  .hm-filter-status.soon {
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 15%, transparent);
    border-color: color-mix(in srgb, var(--warning-color, #f59e0b) 45%, transparent);
  }

  .hm-filter-status.ok {
    background: color-mix(in srgb, var(--mv-recovery-color) 12%, transparent);
    border-color: color-mix(in srgb, var(--mv-recovery-color) 35%, transparent);
  }

  .hm-bar-track {
    width: 100%;
    height: 6px;
    border-radius: 999px;
    background: var(--mv-surface-subtle);
    overflow: hidden;
  }

  .hm-bar-fill {
    height: 100%;
    border-radius: 999px;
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

  .hm-bar-fill.unknown {
    background: var(--divider-color, rgba(127, 127, 127, 0.35));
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
    transition: background 120ms ease;
  }

  .hm-unit-summary:hover {
    background: var(--mv-hover-bg);
  }

  .hm-unit-summary:focus-visible {
    outline: 2px solid var(--primary-color);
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
    appearance: none;
    display: inline-flex;
    align-items: center;
    gap: 3px;
    min-height: 28px;
    padding: 4px 10px;
    border-radius: var(--mv-radius-pill);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-card);
    color: var(--primary-text-color);
    font: inherit;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    cursor: pointer;
    --mdc-icon-size: 15px;
    transition: border-color 120ms ease, color 120ms ease, background-color 120ms ease;
  }

  .hm-groups-toggle:hover {
    border-color: var(--primary-color, #03a9f4);
    color: var(--primary-color, #03a9f4);
    background: var(--mv-hover-bg);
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

  .hm-mini-badge {
    display: inline-flex;
    align-items: center;
    padding: 2px 8px;
    border-radius: 999px;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color);
    background: var(--mv-surface-subtle);
    border: 1px solid var(--mv-divider);
  }

  .hm-mini-badge.ok {
    background: color-mix(in srgb, var(--mv-recovery-color) 12%, transparent);
    border-color: color-mix(in srgb, var(--mv-recovery-color) 35%, transparent);
  }

  .hm-mini-badge.warn {
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 15%, transparent);
    border-color: color-mix(in srgb, var(--warning-color, #f59e0b) 42%, transparent);
  }

  .hm-mini-badge.error {
    background: color-mix(in srgb, var(--error-color, #e53935) 14%, transparent);
    border-color: color-mix(in srgb, var(--error-color, #e53935) 45%, transparent);
  }

  .hm-mini-badge.info {
    background: color-mix(in srgb, var(--mv-supply-color) 12%, transparent);
    border-color: color-mix(in srgb, var(--mv-supply-color) 38%, transparent);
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
    border-radius: 6px;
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

  .hm-detail-actions .hm-btn {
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
  }

  .hm-disclosure-btn:hover {
    background: var(--mv-hover-bg);
  }

  .hm-disclosure-btn:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: -2px;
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

  .hm-cum-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 8px;
  }

  @container (min-width: 440px) {
    .hm-cum-grid {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
  }

  .hm-hint {
    margin: 0;
    font-size: var(--mv-font-xs);
    line-height: 1.45;
    color: var(--secondary-text-color);
  }

  .hm-confirm-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    padding: 8px 10px;
    border-radius: var(--mv-radius-s);
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 12%, transparent);
    border: 1px solid color-mix(in srgb, var(--warning-color, #f59e0b) 42%, transparent);
    border-inline-start: 3px solid var(--warning-color, #f59e0b);
    font-size: var(--mv-font-xs);
  }

  .hm-confirm-actions {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .hm-btn {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    padding: 5px 12px;
    min-height: 32px;
    border-radius: var(--mv-radius-pill);
    border: 1px solid var(--mv-border-strong);
    background: var(--mv-surface-subtle);
    color: var(--primary-text-color);
    font: inherit;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.25;
    cursor: pointer;
    text-decoration: none;
    transition: border-color 0.15s ease, background-color 0.15s ease, color 0.15s ease;
  }

  .hm-btn ha-icon {
    --mdc-icon-size: 15px;
  }

  .hm-btn:hover:not(:disabled) {
    background: var(--mv-hover-bg);
    border-color: color-mix(in srgb, var(--primary-color) 45%, transparent);
  }

  .hm-btn:focus-visible {
    outline: 2px solid var(--primary-color);
    outline-offset: 2px;
  }

  .hm-btn:disabled {
    opacity: 0.55;
    cursor: default;
  }

  .hm-btn.danger {
    background: color-mix(in srgb, var(--error-color, #e53935) 14%, transparent);
    border-color: color-mix(in srgb, var(--error-color, #e53935) 50%, transparent);
  }

  .hm-links-footer {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding-top: 10px;
    border-top: 1px solid var(--mv-divider);
  }

  .hm-skeleton-stack {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .hm-skeleton-row {
    height: 44px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-subtle);
    animation: mv-pulse 1.4s ease-in-out infinite;
  }

  @keyframes mv-pulse {
    0%,
    100% {
      opacity: 0.55;
    }
    50% {
      opacity: 0.9;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .hm-bar-fill,
    .hm-chevron,
    .hm-skeleton-row {
      transition: none;
      animation: none;
    }
  }
`;
