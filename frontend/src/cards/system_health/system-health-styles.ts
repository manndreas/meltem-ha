/**
 * Scoped styles for `custom:meltem-system-health-card`.
 *
 * Responsive 1-column / 2-column gateway & unit layout using nested
 * `@container` contexts, logical CSS properties, RTL arrow mirroring,
 * WCAG 2.1 AA Light & Dark contrast, and `prefers-reduced-motion` guards.
 */

import { css } from "lit";

export const SYSTEM_HEALTH_CARD_STYLES = css`
  ha-card {
    container-name: sh-health-card;
  }

  :host(:has(.sh-reset-confirm-popout)) {
    position: relative;
    z-index: 30;
  }

  .sh-confirm-anchor {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
    min-width: 0;
  }

  .sh-reset-confirm-popout {
    box-sizing: border-box;
    width: 100%;
  }

  @container sh-health-card (min-width: 560px) {
    .sh-confirm-anchor {
      display: inline-flex;
      position: relative;
      flex-direction: row;
      align-items: center;
    }

    .sh-reset-confirm-popout {
      position: absolute;
      bottom: calc(100% + 8px);
      inset-inline-start: 0;
      z-index: 40;
      flex-direction: column;
      align-items: stretch;
      gap: 10px;
      width: min(360px, calc(100cqi - 32px));
      max-width: min(360px, calc(100vw - 24px));
      padding: 12px 14px;
      border-radius: var(--mv-radius-l);
      border: 1px solid var(--mv-border-overlay);
      background: var(--mv-surface-overlay);
      box-shadow: var(--mv-shadow-popover);
    }

    .sh-reset-confirm-popout[data-popout-shifted] {
      translate: var(--mv-popout-shift-x, 0px) 0;
    }

    .sh-reset-confirm-popout[data-popout-placement="below"] {
      top: calc(100% + 8px);
      bottom: auto;
    }
  }

  .sh-wrap {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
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

    .sh-wrap > .sh-footer {
      grid-column: 1 / -1;
    }
  }

  .sh-post-error:not(.is-empty) {
    margin-block-end: 10px;
  }

  .sh-section {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }

  .sh-section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    min-width: 0;
  }

  .sh-section-title-group {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .sh-section-title {
    margin: 0;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
    min-width: 0;
    hyphens: auto;
    overflow-wrap: anywhere;
  }

  .sh-gw-hw-sub {
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-tight);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .sh-gateway-head-badges {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    min-width: 0;
    max-width: 100%;
  }

  @container (min-width: 480px) {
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
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    hyphens: auto;
    overflow-wrap: anywhere;
    max-width: 100%;
  }

  .sh-kpi-val-row {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    line-height: 1.25;
    min-width: 0;
    max-width: 100%;
    white-space: nowrap;
    overflow: hidden;
  }

  .sh-kpi-val-row .mv-kpi-val {
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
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
    background: var(--mv-error-accent);
  }

  .sh-kpi-sub {
    font-size: var(--mv-font-s);
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .sh-callout-stack.is-empty {
    height: 0;
    overflow: hidden;
    pointer-events: none;
  }

  .sh-callout-stack.is-empty.is-start {
    margin-block-end: -10px;
  }

  .sh-callout-stack.is-empty.is-end {
    margin-block-start: -8px;
  }

  .sh-chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .sh-callout .mv-alert-row-title {
    font-size: var(--mv-font-s);
    font-weight: 400;
    line-height: var(--mv-lh-normal);
  }

  .sh-callout-stack {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    min-width: 0;
  }

  .sh-callout-stack > .sh-callout-live {
    width: 100%;
  }

  .sh-tech-toggle {
    gap: 4px;
    --mdc-icon-size: 15px;
  }

  .sh-tech-detail {
    box-sizing: border-box;
    width: 100%;
    padding: 8px 10px;
    border-radius: var(--mv-radius-s);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color, #212121);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    word-break: break-word;
  }

  .sh-unit-details .sh-tech-detail {
    background: var(--mv-surface-card);
  }

  .sh-unit-list {
    display: flex;
    flex-direction: column;
    border-radius: var(--mv-radius-l);
    background: var(--mv-surface-tonal);
    overflow: hidden;
  }

  .sh-unit-item {
    border-block-end: 1px solid var(--mv-divider);
  }

  .sh-unit-item:last-child {
    border-block-end: none;
  }

  .sh-unit-summary {
    appearance: none;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 8px;
    width: 100%;
    margin: 0;
    padding: 11px 14px;
    border: none;
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-tight);
    cursor: pointer;
    text-align: start;
    transition: background-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .sh-unit-summary:hover:not(:disabled) {
    background: var(--mv-surface-tonal-hover);
  }

  .sh-unit-summary:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .sh-unit-summary:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: -2px;
  }

  .sh-unit-left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1 1 120px;
  }

  .sh-dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    flex-shrink: 0;
    background: var(--mv-subtle-muted);
  }

  .sh-dot.ok {
    background: var(--mv-recovery-accent);
  }

  .sh-dot.stale {
    background: var(--mv-warn-accent);
  }

  .sh-dot.initializing {
    background: var(--mv-subtle-muted);
  }

  .sh-dot.fault,
  .sh-dot.offline {
    background: var(--mv-error-accent);
  }

  .sh-unit-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .sh-unit-name-line {
    display: flex;
    align-items: baseline;
    gap: 2px 6px;
    flex-wrap: wrap;
    min-width: 0;
  }

  .sh-unit-name {
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
    hyphens: auto;
    overflow-wrap: anywhere;
  }

  .sh-unit-slave {
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-tight);
    font-variant-numeric: tabular-nums;
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .sh-unit-sub {
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-tight);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .sh-unit-right {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    flex-wrap: wrap;
    justify-content: flex-end;
    max-width: 100%;
    margin-inline-start: auto;
  }

  .sh-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    --mdc-icon-size: 18px;
    line-height: 1;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
    transition: transform var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .sh-chevron.open {
    transform: rotate(180deg);
  }

  .sh-unit-details {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
    padding: 10px 14px 12px;
    background: var(--mv-surface-tonal);
    border-block-start: 1px solid var(--mv-divider);
    animation: mv-panel-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  /* Lift neutral chips inside tonal unit rows & drawers while keeping zero extra specificity for hover & semantic tones. */
  :where(
      .sh-unit-right,
      .sh-unit-details > .sh-chip-row,
      .sh-groups-head-right,
      .sh-group-top,
      .sh-write-row,
      .sh-unit-details .sh-callout-stack
    )
    > .mv-chip:where(:not(.is-ok):not(.is-warn):not(.is-error):not(.is-info)) {
    background: var(--mv-surface-card);
  }

  .sh-groups-block {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .sh-groups-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    min-width: 0;
  }

  .sh-groups-head-right {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    min-width: 0;
    max-width: 100%;
  }

  .sh-groups-toggle {
    gap: 3px;
    --mdc-icon-size: 15px;
  }

  .sh-subhead {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
  }

  .sh-subhead + .sh-writes-list {
    margin-block-start: 6px;
  }

  .sh-group-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
    border-block-end: 1px solid var(--mv-divider);
  }

  @container (min-width: 480px) {
    .sh-group-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0 20px;
    }
  }

  .sh-group-row {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    padding: 6px 2px;
    border-radius: 0;
    background: transparent;
    border-block-start: 1px solid var(--mv-divider);
  }

  .sh-group-row.is-warn {
    background: var(--mv-tint-warn);
    padding-inline: 8px;
    border-inline-start: 2px solid var(--mv-warn-accent);
  }

  .sh-group-top {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .sh-group-top > .mv-chip {
    flex-shrink: 0;
    min-width: 64px;
    justify-content: center;
  }

  .sh-group-name {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color, #212121);
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  @container sh-health-card (max-width: 360px) {
    .sh-group-name {
      white-space: normal;
      hyphens: auto;
      overflow-wrap: anywhere;
    }
  }

  .sh-group-age {
    justify-self: end;
    font-size: var(--mv-font-s);
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .sh-group-meta {
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .sh-writes-list {
    display: flex;
    flex-direction: column;
    gap: 0;
    min-width: 0;
    border-block-end: 1px solid var(--mv-divider);
  }

  .sh-write-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px 8px;
    flex-wrap: wrap;
    min-width: 0;
    padding: 6px 2px;
    border-radius: 0;
    background: transparent;
    border-block-start: 1px solid var(--mv-divider);
    color: var(--primary-text-color, #212121);
    font-size: var(--mv-font-s);
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .sh-write-err {
    width: 100%;
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .sh-detail-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  :where(.sh-detail-actions, .mv-disclosure-body, .sh-empty-onboarding)
    .mv-btn-secondary:where(:not(.is-danger)) {
    background: var(--mv-surface-card);
  }

  :where(.sh-detail-actions, .sh-links-footer, .mv-disclosure-body, .sh-empty-onboarding)
    .mv-btn-secondary {
    max-width: 100%;
  }

  :host(:dir(rtl)) .sh-detail-actions ha-icon[icon="mdi:arrow-right"] {
    transform: scaleX(-1);
  }

  .sh-disclosure {
    border: none;
    background: var(--mv-surface-tonal);
  }

  .sh-reset-error.is-empty:not(:first-child),
  .sh-selftest-error.is-empty:not(:first-child) {
    margin-block-start: -10px;
  }

  .sh-empty-onboarding {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
    padding: 16px;
    border-radius: var(--mv-radius-l);
    background: var(--mv-surface-tonal);
    min-width: 0;
  }

  .sh-empty-onboarding-head {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .sh-empty-onboarding-head ha-icon {
    color: var(--mv-primary-accent);
    --mdc-icon-size: 20px;
    flex-shrink: 0;
  }

  .sh-empty-onboarding-title {
    margin: 0;
    font-size: var(--mv-font-l);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
  }

  .sh-selftest-controls {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .sh-selftest-label {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
  }

  .sh-selftest-control-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    min-width: 0;
  }

  .sh-selftest-select {
    flex: 1 1 160px;
    min-width: 0;
    max-width: 100%;
    height: auto;
    min-height: 36px;
    min-block-size: 36px;
    padding-block: 6px;
    padding-inline: 10px 32px;
    border-radius: var(--mv-radius-s);
    background-color: var(--mv-surface-card);
    background-position: right 10px center;
    font-size: var(--mv-font-s);
  }

  .sh-selftest-select:dir(rtl),
  :host(:dir(rtl)) .sh-selftest-select {
    background-position: left 10px center;
  }

  .sh-selftest-start,
  .sh-selftest-cancel {
    flex-shrink: 0;
    min-block-size: 36px;
  }

  .sh-selftest-confirm {
    box-sizing: border-box;
    width: 100%;
  }

  .sh-selftest-confirm-submit {
    gap: 5px;
  }

  .sh-selftest-progress-wrap {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .sh-selftest-progress {
    display: block;
    width: 100%;
    height: 6px;
    accent-color: var(--mv-primary-accent);
  }

  .sh-selftest-progress-text {
    font-variant-numeric: tabular-nums;
  }

  .sh-selftest-results {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }

  .sh-selftest-unit {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
    padding: 8px 10px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-card);
  }

  .sh-selftest-unit-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 8px;
    min-width: 0;
  }

  .sh-selftest-unit-name-line {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 2px 6px;
    min-width: 0;
  }

  .sh-selftest-unit-badges {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px;
    margin-inline-start: auto;
    max-width: 100%;
  }

  .sh-selftest-reason {
    color: var(--mv-subtle-muted);
  }

  .sh-selftest-restore-err {
    color: var(--primary-text-color, #212121);
  }

  .sh-selftest-table-wrap {
    width: 100%;
    max-width: 100%;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    -webkit-overflow-scrolling: touch;
    border-radius: var(--mv-radius-s);
    background:
      linear-gradient(to right, var(--mv-surface-card) 30%, transparent) left center / 18px 100%
        no-repeat local,
      linear-gradient(to left, var(--mv-surface-card) 30%, transparent) right center / 18px 100%
        no-repeat local,
      radial-gradient(
          farthest-side at 0 50%,
          color-mix(in oklab, var(--primary-text-color, #212121) 18%, transparent),
          transparent
        )
        left center / 10px 100% no-repeat scroll,
      radial-gradient(
          farthest-side at 100% 50%,
          color-mix(in oklab, var(--primary-text-color, #212121) 18%, transparent),
          transparent
        )
        right center / 10px 100% no-repeat scroll;
  }

  .sh-selftest-table-wrap:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: 2px;
  }

  .sh-selftest-table {
    width: 100%;
    min-width: 244px;
    border-collapse: collapse;
    font-size: var(--mv-font-s);
    line-height: 1.3;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
  }

  @container sh-health-card (max-width: 340px) {
    .sh-selftest-table th,
    .sh-selftest-table td {
      padding: 4px 3px;
    }
  }

  .sh-selftest-table th,
  .sh-selftest-table td {
    padding: 4px 5px;
    text-align: start;
    vertical-align: middle;
    border-block-end: 1px solid var(--mv-divider);
  }

  .sh-selftest-table th {
    font-weight: 600;
    color: var(--mv-subtle-muted);
    hyphens: auto;
    overflow-wrap: anywhere;
  }

  .sh-selftest-table td {
    white-space: nowrap;
  }

  .sh-selftest-table tbody tr:last-child td {
    border-block-end: none;
  }

  .sh-selftest-table th:last-child,
  .sh-selftest-table td:last-child {
    text-align: end;
  }

  .sh-selftest-dev {
    color: var(--mv-subtle-muted);
  }

  .sh-selftest-issue-hint {
    color: var(--mv-subtle-muted);
  }

  .sh-report-issue-link,
  .sh-report-issue-trigger,
  .sh-report-issue-copy {
    gap: 5px;
  }

  .sh-issue-report-panel {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    padding: 10px 12px;
    border-radius: var(--mv-radius-m);
    background: var(--mv-surface-tonal);
  }

  .sh-issue-preview {
    box-sizing: border-box;
    margin: 0;
    width: 100%;
    max-width: 100%;
    max-height: 180px;
    overflow: auto;
    padding: 8px 10px;
    border-radius: var(--mv-radius-s);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-card);
    color: var(--primary-text-color, #212121);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    word-break: break-word;
  }

  .sh-issue-report-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .sh-issue-report-actions .mv-btn-secondary {
    background: var(--mv-surface-card);
    max-width: 100%;
  }

  .sh-report-issue-close {
    margin-inline-start: auto;
  }

  .sh-hint {
    margin: 0;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .sh-footer {
    border-block-start: 1px solid var(--mv-divider);
    padding-block-start: 10px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  .sh-device-config-link {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    width: 100%;
    min-height: 44px;
    padding: 8px 12px;
    border-radius: var(--mv-radius-l);
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color, #212121);
    text-decoration: none;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    transition: background-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .sh-device-config-link:hover {
    background: var(--mv-surface-tonal-hover);
  }

  .sh-device-config-link:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: 2px;
  }

  .sh-device-config-main {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .sh-device-config-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-active-fill);
    color: var(--mv-primary-accent);
    --mdc-icon-size: 18px;
    line-height: 1;
    flex-shrink: 0;
  }

  .sh-device-config-label {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .sh-device-config-chevron {
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .sh-device-config-link:hover .sh-device-config-chevron {
    opacity: 1;
    color: var(--mv-primary-accent);
  }

  :host(:dir(rtl)) .sh-device-config-chevron {
    transform: scaleX(-1);
  }

  .sh-links-footer {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  @media (pointer: coarse) {
    .sh-selftest-select {
      min-height: 40px;
      min-block-size: 40px;
    }
  }

  @media (forced-colors: active) {
    .sh-unit-list,
    .sh-disclosure,
    .sh-selftest-unit,
    .sh-empty-onboarding,
    .sh-device-config-link,
    .sh-device-config-badge,
    .sh-tech-detail,
    .sh-issue-report-panel,
    .sh-issue-preview {
      border: 1px solid CanvasText;
    }

    .sh-group-grid,
    .sh-group-row,
    .sh-writes-list,
    .sh-write-row {
      border-color: CanvasText;
    }

    .sh-dot,
    .sh-kpi-dot {
      border: 1px solid CanvasText;
      background: CanvasText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .sh-chevron,
    .sh-unit-summary,
    .sh-device-config-link {
      transition: none;
    }

    .sh-unit-details {
      animation: none;
    }
  }
`;
