/**
 * Scoped styles for `custom:meltem-filter-maintenance-card`.
 */

import { css } from "lit";

export const FILTER_MAINTENANCE_CARD_STYLES = css`
  ha-card {
    container-type: inline-size;
    container-name: mv-filter-card;
  }

  .fm-post-error:not(.is-empty),
  .fm-row-error:not(.is-empty) {
    margin-block-start: 4px;
  }

  .fm-post-error:not(.is-empty),
  .fm-offline-alert:not(.is-empty) {
    margin-block-start: 0;
    margin-block-end: 10px;
  }

  .fm-offline-alert.is-empty {
    margin-block-end: 0;
  }

  .fm-filter-list {
    display: flex;
    flex-direction: column;
  }

  .fm-filter-row {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
    padding: 11px 4px;
    border-block-end: 1px solid var(--mv-divider);
  }

  .fm-filter-row:first-child {
    padding-block-start: 2px;
  }

  .fm-filter-row:last-child {
    padding-block-end: 2px;
    border-block-end: none;
  }

  .fm-filter-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px 10px;
    flex-wrap: wrap;
    min-width: 0;
  }

  .fm-filter-name-btn {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    max-width: 100%;
    min-height: 28px;
    padding: 3px 6px;
    margin-block: -3px;
    margin-inline: -6px 0;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    cursor: pointer;
    text-align: start;
    text-decoration: none;
    transition:
      background-color var(--mv-dur-fast) var(--mv-ease-standard),
      color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .fm-filter-name-text {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .fm-filter-name-static {
    display: inline-flex;
    align-items: center;
    min-width: 0;
    max-width: 100%;
    min-height: 24px;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color);
  }

  .fm-filter-name-btn:hover:not(:disabled) {
    background: var(--mv-state-hover);
    color: var(--mv-primary-ink);
  }

  .fm-filter-name-btn:hover:not(:disabled) .mv-drill-icon {
    opacity: 1;
    color: var(--mv-primary-accent);
  }

  .fm-filter-name-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .fm-status-readout {
    box-sizing: border-box;
    display: inline-flex;
    flex-direction: row;
    align-items: center;
    justify-content: flex-end;
    gap: 4px;
    margin: 0;
    margin-inline-start: auto;
    max-width: 100%;
    white-space: nowrap;
    text-align: end;
    line-height: 1.25;
  }

  .fm-status-inner {
    display: inline-flex;
    align-items: baseline;
    gap: 4px;
  }

  button.fm-status-readout {
    appearance: none;
    min-width: 24px;
    min-height: 28px;
    padding: 3px 6px;
    margin-block: -3px;
    margin-inline: auto -6px;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: inherit;
    font-family: inherit;
    cursor: pointer;
    transition: background-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  button.fm-status-readout:hover:not(:disabled) {
    background: var(--mv-state-hover);
  }

  button.fm-status-readout:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .fm-status-primary {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .fm-status-sep {
    font-size: var(--mv-font-xs);
    color: var(--mv-subtle-muted);
    user-select: none;
  }

  .fm-status-secondary {
    font-size: var(--mv-font-xs);
    font-weight: 400;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .fm-status-readout.is-muted {
    min-height: 24px;
  }

  .fm-filter-top > .mv-chip {
    margin-inline-start: auto;
  }

  .fm-bar-track {
    width: 100%;
    height: 6px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-recessed);
    overflow: hidden;
  }

  .fm-bar-fill {
    height: 100%;
    border-radius: var(--mv-radius-pill);
    transition: width var(--mv-dur-slow) var(--mv-ease-standard);
  }

  .fm-bar-fill.ok {
    background: var(--mv-recovery-accent);
  }

  .fm-bar-fill.soon {
    min-width: 6px;
    background: var(--mv-warn-accent);
  }

  .fm-bar-fill.due {
    background: var(--mv-error-accent);
  }

  /* ── Uniform-height Meta Row ────────────────────────────────────────────── */
  .fm-meta-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 10px;
    min-height: 28px;
    font-size: var(--mv-font-xs);
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .fm-meta-items {
    display: flex;
    flex: 1 1 auto;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 6px;
    min-width: 0;
  }

  .fm-meta-sep {
    color: var(--mv-subtle-muted);
    opacity: 0.7;
    user-select: none;
  }

  .fm-profile-tag {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  .fm-meta-static {
    display: inline-flex;
    align-items: center;
    max-width: 100%;
    overflow-wrap: anywhere;
  }

  .fm-meta-link {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    min-height: 24px;
    max-width: calc(100% + 6px);
    padding: 2px 3px;
    margin-inline: -3px;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--mv-subtle-muted);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    font-weight: inherit;
    line-height: 1.25;
    font-variant-numeric: tabular-nums;
    text-align: start;
    overflow-wrap: anywhere;
    cursor: pointer;
    text-decoration: none;
    transition: color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .fm-meta-link-text {
    text-decoration: underline dotted;
    text-underline-offset: 2px;
  }

  .fm-meta-link:hover:not(:disabled) {
    color: var(--mv-primary-ink);
  }

  .fm-meta-link:hover:not(:disabled) .fm-meta-link-text {
    text-decoration: underline solid;
  }

  .fm-meta-link:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .fm-checked-pill {
    font-weight: 600;
    text-decoration: none;
  }

  .fm-history-toggle {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 3px;
    min-height: 24px;
    margin: 0;
    margin-inline-start: auto;
    padding: 2px 8px;
    border: none;
    border-radius: var(--mv-radius-pill);
    background: transparent;
    color: var(--mv-subtle-muted);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    flex-shrink: 0;
    transition:
      background-color var(--mv-dur-fast) var(--mv-ease-standard),
      color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .fm-history-toggle:hover:not(:disabled) {
    background: var(--mv-state-hover);
    color: var(--primary-text-color);
  }

  .fm-history-toggle[aria-expanded="true"] {
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color);
  }

  .fm-history-toggle:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .fm-history-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 15px;
    block-size: 15px;
    --mdc-icon-size: 15px;
    flex-shrink: 0;
    transition: transform var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .fm-history-chevron.is-open {
    transform: rotate(180deg);
  }

  /* ── Inline Detected Filter-Change History Panel ────────────────────────── */
  .fm-history-panel {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 10px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-tonal);
    font-size: var(--mv-font-xs);
    line-height: var(--mv-lh-normal);
  }

  .fm-history-heading {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color);
  }

  .fm-history-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .fm-history-item {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 2px 10px;
    padding: 5px 8px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-card);
    font-variant-numeric: tabular-nums;
  }

  .fm-history-date {
    font-weight: 600;
    color: var(--primary-text-color);
  }

  .fm-history-jump {
    color: var(--mv-subtle-muted);
    margin-inline-start: auto;
  }

  /* ── Subtle Single-Line Half-Year Check Strip & Heating-Season Hint ─────── */
  .fm-check-strip {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 10px;
    padding: 7px 10px;
    border-radius: var(--mv-radius-s);
    border-inline-start: 3px solid var(--mv-supply-accent);
    background: var(--mv-tint-info);
    color: var(--primary-text-color);
    font-size: var(--mv-font-xs);
    line-height: var(--mv-lh-tight);
  }

  .fm-check-strip:has(mv-tooltip[data-open]) {
    z-index: 30;
  }

  .fm-check-strip-main {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
    flex: 1 1 180px;
  }

  .fm-check-strip-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 16px;
    block-size: 16px;
    --mdc-icon-size: 16px;
    color: var(--mv-supply-accent);
    flex-shrink: 0;
  }

  .fm-check-strip-label {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color);
    overflow-wrap: anywhere;
  }

  .fm-ack-btn {
    min-height: 28px;
    padding: 4px 11px;
    font-size: var(--mv-font-xs);
    background: var(--mv-surface-card);
    box-shadow: inset 0 0 0 1px var(--mv-supply-accent);
    flex-shrink: 0;
    margin-inline-start: auto;
  }

  .fm-ack-btn:hover:not(:disabled) {
    background: var(--mv-active-fill-hover);
  }

  .fm-season-tip {
    margin: 0;
    display: flex;
    align-items: flex-start;
    gap: 6px;
    padding: 2px 0;
    font-size: var(--mv-font-xs);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
  }

  .fm-season-tip ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 15px;
    block-size: 15px;
    --mdc-icon-size: 15px;
    margin-block-start: 2px;
    color: var(--mv-warn-accent);
    flex-shrink: 0;
  }

  /* ── Curated Meltem Filters & Shop Reference Guide ──────────────────────── */
  .fm-guide-wrap {
    border-block-start: 1px solid var(--mv-divider);
    margin-block-start: 14px;
    padding-block-start: 8px;
  }

  .fm-guide-disclosure {
    border-radius: 0;
    background: transparent;
  }

  .fm-guide-disclosure::details-content {
    interpolate-size: allow-keywords;
    overflow: clip;
    contain: layout;
  }

  .fm-guide-disclosure[open]::details-content {
    overflow: visible;
  }

  .fm-guide-disclosure:not([open])::details-content {
    block-size: 0;
  }

  .fm-guide-summary {
    list-style: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 36px;
    padding: 6px 6px;
    margin-inline: -6px;
    border-radius: var(--mv-radius-s);
    color: var(--primary-text-color);
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    cursor: pointer;
    user-select: none;
    transition: background-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .fm-guide-summary::-webkit-details-marker {
    display: none;
  }

  .fm-guide-summary:hover {
    background: var(--mv-state-hover);
  }

  .fm-guide-summary:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: -2px;
  }

  .fm-guide-summary-start {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
  }

  .fm-guide-summary-start::before {
    content: "";
    inline-size: 16px;
    block-size: 16px;
    flex-shrink: 0;
    background-color: var(--mv-subtle-muted);
    mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2.4' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E")
      no-repeat center / contain;
    rotate: -90deg;
  }

  :host(:dir(rtl)) .fm-guide-summary-start::before {
    rotate: 90deg;
  }

  .fm-guide-disclosure[open] > .fm-guide-summary .fm-guide-summary-start::before {
    rotate: 0deg;
  }

  .fm-guide-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 17px;
    block-size: 17px;
    --mdc-icon-size: 17px;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .fm-guide-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 8px 0 4px;
    border-block-start: none;
  }

  .fm-guide-topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 10px;
  }

  .fm-guide-tabs {
    flex-shrink: 0;
  }

  .fm-guide-tab {
    min-height: 28px;
    padding: 4px 10px;
  }

  .fm-shop-link {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 26px;
    padding: 2px 6px;
    margin-inline: auto -6px;
    border-radius: var(--mv-radius-s);
    color: var(--mv-primary-ink);
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.25;
    text-decoration: none;
    transition:
      background-color var(--mv-dur-fast) var(--mv-ease-standard),
      color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .fm-shop-link:hover,
  .fm-shop-link:focus-visible {
    background: var(--mv-state-hover);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .fm-shop-link-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 13px;
    block-size: 13px;
    --mdc-icon-size: 13px;
    flex-shrink: 0;
  }

  .fm-guide-panel {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }

  .fm-guide-kit-bar {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 10px;
    padding: 0;
    border-radius: 0;
    background: transparent;
    font-size: var(--mv-font-xs);
    line-height: var(--mv-lh-tight);
  }

  .fm-guide-kit-text {
    font-weight: 600;
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .fm-guide-shop-hint {
    color: var(--mv-subtle-muted);
    margin-inline-start: auto;
  }

  .fm-guide-section {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
  }

  .fm-guide-subheading {
    font-size: var(--mv-font-xs);
    font-weight: 700;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color);
  }

  .fm-guide-bullets {
    margin: 0;
    padding-inline-start: 18px;
    display: flex;
    flex-direction: column;
    gap: 3px;
    font-size: var(--mv-font-xs);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
  }

  .fm-ref-filter-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0;
    border-block: 1px solid var(--mv-divider);
  }

  .fm-ref-filter-item {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 9px 0;
    border-radius: 0;
    background: transparent;
    font-size: var(--mv-font-xs);
    line-height: var(--mv-lh-normal);
  }

  .fm-ref-filter-item + .fm-ref-filter-item {
    border-block-start: 1px solid var(--mv-divider);
  }

  .fm-ref-filter-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 8px;
  }

  .fm-ref-filter-lead {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px 7px;
    min-width: 0;
  }

  .fm-article-code,
  .fm-article-link {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 2px 6px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-recessed);
    color: var(--primary-text-color);
    font-family: var(--code-font-family, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.25;
    font-variant-numeric: tabular-nums;
    text-decoration: none;
  }

  .fm-article-link {
    min-height: 24px;
    background: var(--mv-surface-card);
    border: 1px solid var(--mv-control-border);
    color: var(--mv-primary-ink);
    transition:
      background-color var(--mv-dur-fast) var(--mv-ease-standard),
      border-color var(--mv-dur-fast) var(--mv-ease-standard),
      color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .fm-article-link code {
    font-family: inherit;
    font-size: inherit;
    font-weight: inherit;
  }

  .fm-article-link:hover,
  .fm-article-link:focus-visible {
    background: var(--mv-active-fill);
    color: var(--primary-text-color);
  }

  .fm-article-link-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 11px;
    block-size: 11px;
    --mdc-icon-size: 11px;
    opacity: 0.85;
    flex-shrink: 0;
  }

  .fm-ref-filter-type {
    font-weight: 600;
    color: var(--primary-text-color);
  }

  .fm-ref-badge {
    display: inline-flex;
    align-items: center;
    padding: 1px 6px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-tonal);
    color: var(--mv-subtle-muted);
    font-size: var(--mv-font-xs);
    font-weight: 600;
  }

  .fm-ref-badge.is-standard {
    background: var(--mv-tint-ok);
    color: var(--primary-text-color);
  }

  .fm-ref-pos {
    margin-inline-start: auto;
    color: var(--mv-subtle-muted);
    font-weight: 500;
    white-space: nowrap;
  }

  .fm-ref-filter-sub {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    gap: 4px 12px;
    color: var(--mv-subtle-muted);
  }

  .fm-ref-filter-detail {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .fm-disc-badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    justify-self: end;
    padding: 1px 7px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color);
    font-size: var(--mv-font-xs);
    font-weight: 500;
    white-space: nowrap;
  }

  .fm-disc-dot {
    box-sizing: border-box;
    inline-size: 10px;
    block-size: 10px;
    border-radius: 50%;
    border: 1px solid var(--mv-control-border);
    flex-shrink: 0;
  }

  .fm-disc-dot.is-turquoise {
    background: #14b8a6;
  }

  .fm-disc-dot.is-yellow {
    background: #facc15;
  }

  /* ── Container Queries (Narrow Cards) ───────────────────────────────────── */
  @container mv-filter-card (max-width: 440px) {
    .fm-filter-top {
      gap: 4px 8px;
    }

    .fm-check-strip {
      flex-direction: column;
      align-items: stretch;
    }

    .fm-check-strip-main {
      flex: 0 1 auto;
    }

    .fm-ack-btn {
      align-self: flex-start;
      margin-inline-start: 0;
    }

    .fm-guide-topbar,
    .fm-guide-kit-bar {
      flex-direction: column;
      align-items: flex-start;
    }

    .fm-shop-link,
    .fm-guide-shop-hint {
      margin-inline-start: 0;
    }
  }

  @container mv-filter-card (max-width: 380px) {
    .fm-ref-filter-sub {
      grid-template-columns: minmax(0, 1fr);
    }

    .fm-disc-badge {
      justify-self: start;
    }
  }

  @media (prefers-reduced-motion: no-preference) {
    .fm-guide-summary-start::before {
      transition: rotate var(--mv-dur-normal) var(--mv-ease-standard);
    }

    .fm-guide-disclosure::details-content {
      transition: block-size, content-visibility, display;
      transition-duration: var(--mv-dur-slow);
      transition-timing-function: var(--mv-ease-standard);
      transition-behavior: allow-discrete;
    }
  }

  @media (pointer: coarse) {
    .fm-meta-row {
      min-height: 40px;
    }

    .fm-filter-name-btn,
    button.fm-status-readout,
    .fm-meta-link,
    .fm-history-toggle,
    .fm-shop-link,
    .fm-article-link {
      min-height: 40px;
    }

    .fm-ack-btn,
    .fm-guide-summary {
      min-height: 44px;
    }
  }

  @media (forced-colors: active) {
    .fm-bar-track,
    .fm-check-strip,
    .fm-history-panel,
    .fm-history-item,
    .fm-disc-badge {
      border: 1px solid CanvasText;
    }

    .fm-guide-wrap,
    .fm-ref-filter-list,
    .fm-ref-filter-item + .fm-ref-filter-item {
      border-color: CanvasText;
    }

    .fm-bar-fill {
      background: Highlight;
    }

    .fm-disc-dot {
      forced-color-adjust: none;
    }

    .fm-guide-summary-start::before {
      background-color: CanvasText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .fm-bar-fill,
    .fm-filter-name-btn,
    button.fm-status-readout,
    .fm-meta-link,
    .fm-history-toggle,
    .fm-history-chevron,
    .fm-shop-link,
    .fm-article-link,
    .fm-guide-summary,
    .fm-guide-summary-start::before,
    .fm-guide-disclosure::details-content {
      transition: none;
    }
  }
`;
