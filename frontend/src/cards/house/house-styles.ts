/**
 * Scoped styles for `custom:meltem-house-control-card`.
 */

import { css } from "lit";

export const HOUSE_CARD_STYLES = css`
  :host {
    --mv-extract-color: #c2416b;
    --mv-extract-accent: color-mix(
      in oklab,
      var(--mv-extract-color) 68%,
      var(--primary-text-color, #212121)
    );
  }

  ha-card {
    container-name: mv-house-card;
  }

  :host(:has(.mv-custom-panel, .mv-menu-panel, .mv-confirm-bar)) {
    position: relative;
    z-index: 30;
  }

  .mv-house-header-end {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    min-width: 0;
    max-width: 100%;
    margin-inline-start: auto;
  }

  .mv-house-alerts-toggle {
    align-self: flex-start;
  }

  .mv-house-alerts-summary {
    align-items: center;
    padding: 8px 12px;
    min-height: 36px;
  }

  .mv-house-alerts-summary .mv-alert-row-icon {
    margin-top: 0;
  }

  .mv-house-alerts-summary-text {
    flex: 1 1 auto;
    min-width: 0;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.3;
    color: var(--primary-text-color, #212121);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mv-house-alerts-summary-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    --mdc-icon-size: 18px;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .mv-house-alert-action {
    margin-inline-start: auto;
    flex-shrink: 0;
  }

  .mv-house-cv-live {
    display: block;
  }

  .mv-cross-banner-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
    margin-inline-start: auto;
  }

  .mv-cross-banner-actions button,
  .mv-custom-actions .mv-btn-tonal,
  .mv-custom-actions .mv-btn-primary {
    font-variant-numeric: tabular-nums;
  }

  /* ── Main Interactive Body (Telemetry + Controls + Drawers) ─────────────── */
  .mv-house-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .mv-house-error-live.is-empty {
    margin-block-start: -10px;
  }

  .mv-house-error-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    flex-shrink: 0;
  }

  .mv-house-retry-remaining ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-house-main {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  .mv-house-side {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  /* ── Iso Glass Stage Architectural House Airflow Canvas ─────────────────── */
  .mv-house-kpis {
    container-type: inline-size;
    container-name: mv-house-kpis;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 4px;
    width: 100%;
    min-width: 0;
    padding: 0 2px;
    overflow: visible;
  }

  /* Lift the KPI strip above following drawers/confirm bars when its incomplete-totals tooltip opens. */
  .mv-house-kpis:has(mv-tooltip[data-open]) {
    position: relative;
    z-index: 25;
  }

  .mv-flow-cell {
    appearance: none;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    min-height: 36px;
    margin: 0;
    padding: 3px 5px;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-s);
    line-height: 1.15;
    text-align: start;
    overflow: visible;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-flow-cell.is-extract {
    justify-content: flex-end;
    text-align: end;
  }

  .mv-flow-cell.mv-balance-cell {
    min-height: 28px;
    margin-top: 10px;
    padding: 4px 11px;
    gap: 4px;
    border-radius: var(--mv-radius-pill);
    border: 1px solid var(--mv-hf-balanced-border);
    background: var(--mv-hf-balanced-soft);
  }

  .mv-flow-cell.mv-balance-cell.is-neg {
    background: var(--mv-hf-extract-soft);
    border-color: var(--mv-hf-extract-border);
    color: var(--mv-hf-extract-text);
  }

  .mv-flow-cell.mv-balance-cell.is-pos {
    background: var(--mv-hf-supply-soft);
    border-color: var(--mv-hf-supply-border);
    color: var(--mv-hf-supply-text);
  }

  button.mv-flow-cell:not(.mv-balance-cell) {
    cursor: pointer;
  }

  button.mv-flow-cell:not(.mv-balance-cell):hover:not(:disabled) {
    background: var(--mv-surface-tonal-hover);
  }

  button.mv-flow-cell:focus-visible {
    z-index: 9;
    outline: var(--mv-focus-ring);
    outline-offset: 1px;
  }

  .mv-flow-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    --mdc-icon-size: 28px;
    flex-shrink: 0;
    transition: opacity var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-flow-icon ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    line-height: 1;
  }

  .mv-flow-icon.is-supply {
    color: var(--mv-hf-supply);
  }

  .mv-flow-icon.is-extract {
    color: var(--mv-hf-extract);
  }

  .mv-flow-icon.is-idle {
    opacity: 0.35;
  }

  :host(:dir(rtl))
    ha-icon:is([icon="mdi:home-import-outline"], [icon="mdi:home-export-outline"]) {
    transform: scaleX(-1);
  }

  .mv-flow-stack {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
    min-width: 0;
  }

  .mv-flow-val-row {
    display: inline-flex;
    align-items: baseline;
    justify-content: flex-start;
    flex-wrap: wrap;
    gap: 2px 4px;
    min-width: 0;
    line-height: 1.1;
  }

  .mv-flow-cell.is-extract .mv-flow-val-row {
    justify-content: flex-end;
  }

  .mv-flow-num-group {
    display: inline-flex;
    align-items: baseline;
    gap: 3px;
    min-width: 0;
    flex-shrink: 0;
  }

  .mv-flow-num {
    font-size: var(--mv-font-hero, 1.5rem);
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: -0.02em;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
  }

  .mv-flow-num.is-muted {
    color: var(--mv-subtle-muted);
  }

  .mv-flow-unit {
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.15;
    color: var(--mv-subtle-muted);
  }

  .mv-flow-partial {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.15;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .mv-flow-meta {
    font-size: var(--mv-font-s);
    font-weight: 500;
    line-height: 1.15;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
    max-width: 100%;
  }

  .mv-hf-balance-prefix {
    display: inline;
  }

  .mv-incomplete-wrap {
    align-self: center;
    margin-top: 4px;
    max-width: 100%;
  }

  .mv-incomplete-wrap.is-muted {
    background: var(--mv-surface-card);
  }

  .mv-thermal-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  /* ── Compact DIN 1946-6 Trigger & Modal Dialog ───────────────────────────── */
  .hc-din-trigger {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: space-between;
    align-self: flex-start;
    flex-wrap: wrap;
    gap: 6px 10px;
    max-width: 100%;
    min-height: 40px;
    margin: 0;
    padding: 7px 10px 7px 12px;
    border: none;
    border-radius: var(--mv-radius-m);
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    text-align: start;
    cursor: pointer;
    transition: background-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .hc-din-trigger:hover {
    background: var(--mv-surface-tonal-hover);
  }

  .hc-din-trigger:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: 2px;
  }

  .hc-din-trigger-start {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
  }

  .hc-din-trigger-end {
    display: inline-flex;
    align-items: center;
    flex-wrap: nowrap;
    gap: 6px;
    margin-inline-start: auto;
    max-width: 100%;
    min-width: 0;
  }

  .hc-din-trigger-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 16px;
    block-size: 16px;
    --mdc-icon-size: 16px;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  :host(:dir(rtl)) .hc-din-trigger-chevron {
    transform: scaleX(-1);
  }

  .hc-din-title-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 17px;
    block-size: 17px;
    --mdc-icon-size: 17px;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .hc-din-title {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .hc-din-level-badge.tone-neutral {
    background: var(--mv-surface-recessed);
    border: 1px solid var(--mv-divider);
  }

  .hc-din-summary-cov {
    font-size: var(--mv-font-s);
    font-weight: 500;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  dialog.hc-din-dialog {
    --mv-dialog-max-width: 720px;
  }

  .hc-din-dialog-surface {
    container-type: inline-size;
    container-name: hc-din;
    gap: 12px;
  }

  .hc-din-dialog-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-width: 0;
  }

  .hc-din-dialog-title-row {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    min-width: 0;
  }

  .hc-din-dialog-title-row .hc-din-title-icon {
    inline-size: 22px;
    block-size: 22px;
    --mdc-icon-size: 22px;
  }

  .hc-din-dialog-title {
    min-width: 0;
  }

  .hc-din-progress-end {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 8px;
    margin-inline-start: auto;
  }

  .hc-din-dialog-close {
    flex-shrink: 0;
    width: 32px;
    height: 32px;
    --mdc-icon-size: 18px;
  }

  .hc-din-body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding-block-start: 12px;
    border-block-start: 1px solid var(--mv-divider);
  }

  .hc-din-under-vent-note {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
  }

  .hc-din-under-vent-note ha-icon {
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

  .hc-din-waiting {
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
  }

  .hc-din-waiting ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 15px;
    block-size: 15px;
    --mdc-icon-size: 15px;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .hc-din-progress-block {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .hc-din-progress-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 8px;
    min-width: 0;
  }

  .hc-din-current-flow {
    font-size: var(--mv-font-m);
    font-weight: 600;
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .hc-din-details-btn {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 28px;
    margin: 0;
    padding: 3px 8px;
    border-radius: var(--mv-radius-pill);
    border: 1px solid var(--mv-divider);
    background: transparent;
    color: var(--mv-subtle-muted);
    font-family: inherit;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.2;
    cursor: pointer;
    --mdc-icon-size: 14px;
    transition:
      background-color var(--mv-dur-fast) var(--mv-ease-standard),
      color var(--mv-dur-fast) var(--mv-ease-standard),
      border-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .hc-din-details-btn ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 14px;
    block-size: 14px;
    line-height: 1;
    flex-shrink: 0;
  }

  .hc-din-details-btn:hover {
    background: var(--mv-surface-tonal-hover);
    color: var(--primary-text-color);
    border-color: var(--mv-border-strong);
  }

  .hc-din-details-btn:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: 2px;
  }

  .hc-din-seg-track {
    display: grid;
    grid-template-columns: repeat(var(--hc-din-seg-cols, 4), minmax(0, 1fr));
    gap: 6px;
    inline-size: 100%;
  }

  .hc-din-seg {
    display: block;
    block-size: 6px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-recessed);
    overflow: clip;
  }

  .hc-din-seg-fill {
    display: block;
    block-size: 100%;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-primary-accent);
    transition: inline-size var(--mv-dur-slow) var(--mv-ease-standard);
  }

  .hc-din-seg-fill.tone-ok {
    background: var(--mv-recovery-accent);
  }

  .hc-din-seg-fill.tone-info {
    background: var(--mv-supply-accent);
  }

  .hc-din-seg-fill.tone-warn {
    background: var(--mv-warn-accent);
  }

  .hc-din-seg-fill.tone-neutral {
    background: var(--mv-control-border);
  }

  .hc-din-stages {
    display: grid;
    grid-template-columns: repeat(var(--hc-din-seg-cols, 4), minmax(0, 1fr));
    gap: 6px;
    align-items: stretch;
  }

  .hc-din-stage {
    appearance: none;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 4px;
    width: 100%;
    min-width: 0;
    margin: 0;
    padding: 8px 10px;
    border: none;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color);
    font-family: inherit;
    text-align: start;
    cursor: pointer;
    transition:
      background-color var(--mv-dur-fast) var(--mv-ease-standard),
      box-shadow var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .hc-din-stage:hover:where(:not(:disabled)) {
    background: var(--mv-surface-tonal-hover);
    box-shadow: inset 0 0 0 1px var(--mv-border-strong);
  }

  .hc-din-stage:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: -2px;
  }

  .hc-din-stage:disabled {
    cursor: default;
    background: var(--mv-surface-tonal);
    color: var(--mv-subtle-muted);
  }

  /* Cumulatively met subordinate DIN stages (subtle tint + muted check). */
  .hc-din-stage.is-reached {
    background: var(--mv-surface-recessed);
    box-shadow: inset 0 0 0 1px var(--mv-divider);
  }

  .hc-din-stage.is-reached.tone-ok {
    background: color-mix(in srgb, var(--mv-recovery-color) 8%, var(--mv-surface-card));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mv-recovery-accent) 42%, transparent);
  }

  .hc-din-stage.is-reached.tone-info {
    background: color-mix(in srgb, var(--mv-supply-color) 8%, var(--mv-surface-card));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mv-supply-accent) 42%, transparent);
  }

  .hc-din-stage.is-reached.tone-warn {
    background: color-mix(in srgb, var(--warning-color, #ffa600) 8%, var(--mv-surface-card));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mv-warn-accent) 42%, transparent);
  }

  .hc-din-stage.is-reached.tone-neutral {
    background: var(--mv-surface-recessed);
    box-shadow: inset 0 0 0 1px var(--mv-divider);
  }

  .hc-din-stage.is-reached:hover:where(:not(:disabled)) {
    box-shadow: inset 0 0 0 1.5px var(--mv-border-strong);
  }

  .hc-din-stage.is-reached.tone-ok:hover:where(:not(:disabled)) {
    background: color-mix(in srgb, var(--mv-recovery-color) 14%, var(--mv-surface-card));
    box-shadow: inset 0 0 0 1.5px var(--mv-recovery-accent);
  }

  .hc-din-stage.is-reached.tone-info:hover:where(:not(:disabled)) {
    background: color-mix(in srgb, var(--mv-supply-color) 14%, var(--mv-surface-card));
    box-shadow: inset 0 0 0 1.5px var(--mv-supply-accent);
  }

  /* Highest currently reached DIN stage (stronger tint + 1.5px accent border). */
  .hc-din-stage.is-current {
    background: var(--mv-surface-recessed);
    box-shadow: inset 0 0 0 1.5px var(--mv-control-border);
  }

  .hc-din-stage.is-current.tone-ok {
    background: var(--mv-tint-ok);
    box-shadow: inset 0 0 0 1.5px var(--mv-recovery-accent);
  }

  .hc-din-stage.is-current.tone-info {
    background: var(--mv-tint-info);
    box-shadow: inset 0 0 0 1.5px var(--mv-supply-accent);
  }

  .hc-din-stage.is-current.tone-warn {
    background: var(--mv-tint-warn);
    box-shadow: inset 0 0 0 1.5px var(--mv-warn-accent);
  }

  .hc-din-stage.is-current.tone-neutral {
    background: var(--mv-surface-recessed);
    box-shadow: inset 0 0 0 1.5px var(--mv-control-border);
  }

  .hc-din-stage.is-confirming {
    box-shadow: inset 0 0 0 2px var(--mv-primary-accent);
  }

  .hc-din-stage-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    min-width: 0;
  }

  .hc-din-stage-title {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    max-width: 100%;
  }

  .hc-din-stage-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 14px;
    block-size: 14px;
    --mdc-icon-size: 14px;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .hc-din-stage.is-current.tone-ok .hc-din-stage-icon,
  .hc-din-stage.is-reached.tone-ok .hc-din-stage-icon {
    color: var(--mv-recovery-accent);
  }

  .hc-din-stage.is-current.tone-info .hc-din-stage-icon,
  .hc-din-stage.is-reached.tone-info .hc-din-stage-icon {
    color: var(--mv-supply-accent);
  }

  .hc-din-stage.is-current.tone-warn .hc-din-stage-icon,
  .hc-din-stage.is-reached.tone-warn .hc-din-stage-icon {
    color: var(--mv-warn-accent);
  }

  .hc-din-stage.is-current.tone-neutral .hc-din-stage-icon,
  .hc-din-stage.is-reached.tone-neutral .hc-din-stage-icon {
    color: var(--primary-text-color);
  }

  .hc-din-stage-code {
    font-size: var(--mv-font-s);
    font-weight: 700;
    letter-spacing: 0.02em;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .hc-din-stage-sep {
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .hc-din-stage.is-current .hc-din-stage-code,
  .hc-din-stage.is-reached .hc-din-stage-code {
    color: var(--primary-text-color);
  }

  .hc-din-stage-check {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 14px;
    block-size: 14px;
    --mdc-icon-size: 14px;
    margin-inline-start: auto;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .hc-din-stage.is-current.tone-ok .hc-din-stage-check,
  .hc-din-stage.is-reached.tone-ok .hc-din-stage-check {
    color: var(--mv-recovery-accent);
  }

  .hc-din-stage.is-current.tone-info .hc-din-stage-check,
  .hc-din-stage.is-reached.tone-info .hc-din-stage-check {
    color: var(--mv-supply-accent);
  }

  .hc-din-stage.is-current.tone-warn .hc-din-stage-check,
  .hc-din-stage.is-reached.tone-warn .hc-din-stage-check {
    color: var(--mv-warn-accent);
  }

  .hc-din-stage-val {
    font-size: var(--mv-font-l);
    font-weight: 700;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color);
    white-space: nowrap;
  }

  .hc-din-stage-name {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color);
    overflow-wrap: anywhere;
  }

  .hc-din-stage-desc {
    font-size: var(--mv-font-s);
    line-height: 1.3;
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .hc-din-confirm-bar {
    font-variant-numeric: tabular-nums;
  }

  .hc-din-confirm-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .hc-din-confirm-title {
    font-size: var(--mv-font-m);
    font-weight: 700;
    line-height: 1.25;
    color: var(--primary-text-color);
  }

  .hc-din-confirm-text {
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--primary-text-color);
  }

  .hc-din-confirm-apply {
    font-variant-numeric: tabular-nums;
  }

  .hc-din-ach-block {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .hc-din-ach-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 10px;
    min-width: 0;
  }

  .hc-din-ach-heading-wrap {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
  }

  .hc-din-ach-heading {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color);
  }

  .hc-din-house-ach {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    margin-inline-start: auto;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .hc-din-house-ach-text {
    white-space: nowrap;
  }

  .hc-din-ach-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .hc-din-ach-chip {
    background: var(--mv-surface-card);
  }

  .hc-din-ach-chip.is-static {
    background: var(--mv-surface-recessed);
    color: var(--mv-subtle-muted);
    cursor: default;
  }

  .hc-din-ach-chip.ach-off {
    color: var(--mv-subtle-muted);
  }

  .hc-din-ach-chip.ach-off ha-icon {
    color: var(--mv-subtle-muted);
  }

  .hc-din-ach-chip.ach-low ha-icon {
    color: var(--mv-warn-accent);
  }

  .hc-din-ach-chip.ach-reduced ha-icon {
    color: var(--mv-supply-accent);
  }

  .hc-din-ach-chip.ach-nominal ha-icon {
    color: var(--mv-recovery-accent);
  }

  .hc-din-ach-chip.ach-high ha-icon {
    color: var(--mv-outdoor-accent);
  }

  .hc-din-meta {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding-block-start: 8px;
    border-block-start: 1px solid var(--mv-divider);
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
  }

  .hc-din-source {
    font-weight: 500;
    color: var(--mv-subtle-muted);
  }

  .hc-din-area-note {
    display: inline-flex;
    align-items: flex-start;
    gap: 6px;
    padding: 6px 8px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-tint-warn);
    color: var(--primary-text-color);
  }

  .hc-din-area-note ha-icon {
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

  .hc-din-disclaimer {
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  @media (pointer: coarse) {
    .hc-din-trigger {
      min-height: 44px;
    }

    .hc-din-stage {
      min-height: 44px;
    }

    .hc-din-details-btn,
    button.hc-din-ach-chip {
      min-height: 40px;
    }
  }

  @media (forced-colors: active) {
    .hc-din-stage,
    .hc-din-seg {
      border: 1px solid CanvasText;
    }

    .hc-din-stage.is-current {
      border: 2px solid Highlight;
    }

    .hc-din-seg-fill {
      background-color: CanvasText;
    }
  }

  /* ── Whole-House Controls (5-Pill Consolidated Toolbar) ─────────────────── */
  .mv-actions-block {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 10px;
    min-width: 0;
    padding-top: 8px;
    border-top: 1px solid var(--mv-divider);
  }

  .mv-actions-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: nowrap;
    min-height: 24px;
    font-size: var(--mv-font-m);
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  .mv-actions-head-left {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: nowrap;
    min-width: 0;
    flex: 1 1 auto;
  }

  .mv-actions-head-left > span:first-child {
    white-space: nowrap;
    flex-shrink: 0;
  }

  .mv-actions-head-left mv-tooltip {
    flex-shrink: 0;
  }

  .mv-house-status-live {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    min-height: 22px;
    flex: 0 1 auto;
  }

  .mv-house-status-live .mv-chip {
    min-width: 0;
  }

  .mv-presets-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 7px;
  }

  .mv-preset-btn {
    flex: 0 0 auto;
    max-width: 100%;
    min-height: 36px;
    padding-inline: 12px;
    font-variant-numeric: tabular-nums;
  }

  .mv-preset-btn.is-active ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-preset-menu-trigger.is-partial {
    background: var(--mv-tint-info);
    box-shadow: inset 0 0 0 1.5px var(--mv-supply-accent);
  }

  .mv-preset-menu-trigger.is-partial ha-icon {
    color: var(--mv-supply-accent);
  }

  .mv-house-chevron {
    --mdc-icon-size: 16px;
    margin-inline-start: -1px;
    color: var(--mv-subtle-muted);
    transition: transform var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-house-chevron.is-open {
    transform: rotate(180deg);
  }

  .mv-house-mode-menu {
    min-width: min(236px, 100%);
  }

  .mv-house-menu-heading {
    padding: 5px 10px 3px;
    font-size: var(--mv-font-s);
    font-weight: 700;
    line-height: 1.2;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--mv-subtle-muted);
    user-select: none;
  }

  .mv-house-mode-menu .mv-menu-item[aria-checked="true"]::after {
    content: "✓";
    content: "✓" / "";
    margin-inline-start: auto;
    padding-inline-start: 8px;
    color: var(--mv-primary-accent);
    font-weight: 700;
    line-height: 1;
  }

  .mv-house-mode-menu .mv-menu-item:has(.mv-menu-item-meta)[aria-checked="true"]::after {
    margin-inline-start: 6px;
    padding-inline-start: 0;
  }

  .mv-preset-intensive ha-icon,
  .mv-preset-intensive.is-active ha-icon,
  .mv-preset-intensive.is-partial ha-icon {
    color: var(--mv-intensive-accent);
  }

  .mv-preset-intensive.is-active,
  .mv-preset-intensive.is-partial {
    background: var(--mv-tint-intensive);
    box-shadow: inset 0 0 0 1.5px var(--mv-intensive-accent);
  }

  .mv-preset-intensive.is-active:hover:where(:not(:disabled)),
  .mv-preset-intensive.is-partial:hover:where(:not(:disabled)) {
    background: color-mix(in srgb, var(--mv-intensive-color) 22%, var(--mv-surface-card));
  }

  .mv-preset-cv ha-icon:first-child {
    color: var(--mv-supply-accent);
  }

  .mv-preset-cv.is-active {
    background: var(--mv-tint-info);
    box-shadow: inset 0 0 0 1.5px var(--mv-supply-accent);
  }

  .mv-preset-cv.is-active:hover:where(:not(:disabled)) {
    background: color-mix(in srgb, var(--mv-supply-color) 22%, var(--mv-surface-card));
  }

  .mv-house-fav-menu {
    min-width: 248px;
  }

  .mv-house-fav-unbalanced .mv-menu-item-meta {
    color: var(--mv-warn-accent);
    font-weight: 600;
  }

  .mv-house-fav-blocked .mv-menu-item-meta {
    color: var(--mv-warn-accent);
    font-weight: 600;
  }

  .mv-preset-off {
    margin-inline-start: auto;
  }

  .mv-preset-off.is-active {
    background: var(--mv-surface-recessed);
    box-shadow: inset 0 0 0 1.5px var(--mv-subtle-muted);
  }

  .mv-preset-off.is-active ha-icon {
    color: var(--mv-subtle-muted);
  }

  .mv-preset-off:hover:where(:not(:disabled)),
  .mv-preset-off.is-confirming {
    background: var(--mv-tint-error);
    box-shadow: inset 0 0 0 1.5px var(--mv-error-accent);
  }

  .mv-preset-off:hover:where(:not(:disabled)) ha-icon,
  .mv-preset-off.is-confirming ha-icon {
    color: var(--mv-error-accent);
  }

  /* ── Custom Value & Confirm Popouts (Desktop) / Inline Drawers (Mobile) ─── */
  .mv-custom-anchor,
  .mv-confirm-anchor {
    display: contents;
  }

  .mv-house-confirm-popout {
    box-sizing: border-box;
    order: 10;
    flex: 1 0 100%;
    width: 100%;
    margin-top: 4px;
  }

  .mv-custom-panel {
    box-sizing: border-box;
    order: 10;
    flex: 1 0 100%;
    width: 100%;
    max-width: 480px;
    margin-top: 4px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px 16px;
    border-radius: var(--mv-radius-l);
    border: none;
    background: var(--mv-surface-tonal);
    animation: mv-panel-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  .mv-custom-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 28px;
    min-width: 0;
  }

  .mv-custom-link-status {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }

  .mv-custom-headline {
    display: inline-flex;
    align-items: baseline;
    gap: 5px;
    margin-inline-start: auto;
    white-space: nowrap;
    flex-shrink: 0;
    font-variant-numeric: tabular-nums;
  }

  .mv-custom-hero-val,
  .mv-custom-split-val {
    display: inline-flex;
    align-items: baseline;
    gap: 2px;
    font-size: var(--mv-font-hero, 1.5rem);
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: -0.02em;
    color: var(--primary-text-color, #212121);
  }

  .mv-custom-split-nums {
    display: inline-flex;
    align-items: baseline;
    gap: 4px;
    white-space: nowrap;
  }

  .mv-custom-arrow {
    font-size: max(12px, 0.82em);
    line-height: 1;
  }

  .mv-custom-arrow.is-supply {
    color: var(--mv-supply-accent);
  }

  .mv-custom-arrow.is-extract {
    color: var(--mv-extract-accent);
  }

  .mv-custom-hero-sep {
    font-size: 1.15rem;
    line-height: 1.15;
    color: var(--mv-subtle-muted);
    font-weight: 500;
  }

  .mv-custom-hero-unit {
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.15;
    color: var(--mv-subtle-muted);
  }

  .mv-custom-warn-live.is-empty {
    margin-block-end: -10px;
  }

  .mv-custom-sliders {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: stretch;
    gap: 6px;
  }

  .mv-custom-bracket {
    align-self: stretch;
  }

  .mv-custom-bracket:hover:where(:not(:disabled):not(.is-locked)) {
    background: transparent;
  }

  .mv-custom-bracket:hover:where(:not(:disabled):not(.is-locked)) .mv-coupling-arm {
    stroke-opacity: 1;
  }

  .mv-custom-bracket .mv-coupling-bracket-node {
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      border-color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard),
      transform var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-custom-bracket:hover:where(:not(:disabled):not(.is-locked)) .mv-coupling-bracket-node {
    box-shadow: 0 0 0 4px var(--mv-state-hover);
    transform: scale(1.08);
  }

  .mv-custom-bracket.is-linked:hover:where(:not(:disabled):not(.is-locked))
    .mv-coupling-bracket-node {
    box-shadow: 0 0 0 4px var(--mv-active-fill);
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-custom-bracket .mv-coupling-bracket-node {
      transition: none;
    }

    .mv-custom-bracket:hover:where(:not(:disabled):not(.is-locked)) .mv-coupling-bracket-node {
      transform: none;
    }
  }

  .mv-custom-slider-rows {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }

  .mv-custom-slider-row {
    display: grid;
    grid-template-columns: minmax(66px, auto) minmax(0, 1fr);
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .mv-custom-slider-row mv-airflow-slider {
    --mv-slider-height: 30px;
    --mv-track-radius: var(--mv-radius-s);
    --mv-extract-color: #c2416b;
    --mv-slider-fill-extract: color-mix(in oklab, #c2416b 88%, #ffd6e4);
  }

  @supports (color: oklab(from white l a b)) {
    .mv-custom-slider-row mv-airflow-slider {
      --mv-slider-fill-extract: oklab(
        from #c2416b clamp(0.61, l, 0.63) calc(a * 0.9) calc(b * 0.9)
      );
    }
  }

  @media (pointer: coarse) {
    .mv-custom-slider-row mv-airflow-slider {
      --mv-slider-height: 36px;
    }
  }

  .mv-custom-slider-label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: var(--mv-font-m);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    white-space: nowrap;
    --mdc-icon-size: 20px;
  }

  .mv-custom-slider-label ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    line-height: 1;
    flex-shrink: 0;
  }

  .mv-custom-slider-label.is-supply ha-icon {
    color: var(--mv-supply-accent);
  }

  .mv-custom-slider-label.is-extract ha-icon {
    color: var(--mv-extract-accent);
  }

  .mv-custom-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
  }

  .mv-custom-guard-hint {
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-warn-accent);
  }

  .mv-custom-actions {
    display: inline-flex;
    justify-content: flex-end;
    gap: 8px;
    flex-wrap: wrap;
    margin-inline-start: auto;
  }

  /* ── Desktop Contextual Popouts (>= 600px) ──────────────────────────────── */
  @container mv-house-card (min-width: 600px) {
    .mv-custom-anchor,
    .mv-confirm-anchor {
      display: inline-flex;
      position: relative;
      align-items: center;
    }

    .mv-confirm-anchor.is-end {
      margin-inline-start: auto;
    }

    .mv-confirm-anchor.is-end > .mv-preset-off {
      margin-inline-start: 0;
    }

    .mv-house-confirm-popout {
      position: absolute;
      top: calc(100% + 8px);
      inset-inline-end: 0;
      z-index: 40;
      order: 0;
      flex: none;
      flex-direction: column;
      align-items: stretch;
      gap: 10px;
      width: min(360px, calc(100cqi - 32px));
      max-width: min(360px, calc(100vw - 24px));
      margin-top: 0;
      padding: 12px 14px;
      border-radius: var(--mv-radius-l);
      border: 1px solid var(--mv-border-overlay);
      background: var(--mv-surface-overlay);
      box-shadow: var(--mv-shadow-popover);
    }

    .mv-confirm-anchor[data-menu="confirm-intensive"] > .mv-house-confirm-popout {
      inset-inline-start: 0;
      inset-inline-end: auto;
    }

    .mv-custom-panel {
      position: absolute;
      top: calc(100% + 8px);
      inset-inline-end: 0;
      z-index: 40;
      order: 0;
      flex: none;
      width: min(392px, calc(100cqi - 32px));
      max-width: min(392px, calc(100vw - 24px));
      margin-top: 0;
      border: 1px solid var(--mv-border-overlay);
      background: var(--mv-surface-overlay);
      box-shadow: var(--mv-shadow-popover);
    }

    .mv-house-confirm-popout[data-popout-shifted],
    .mv-custom-panel[data-popout-shifted] {
      translate: var(--mv-popout-shift-x, 0px) 0;
    }

    .mv-house-confirm-popout[data-popout-placement="above"],
    .mv-custom-panel[data-popout-placement="above"] {
      top: auto;
      bottom: calc(100% + 8px);
    }
  }

  /* ── Desktop 2-Zone Command Bar Split (Controls + Compact DIN Trigger Beside House) */
  @container mv-house-card (min-width: 940px) {
    .mv-house-main {
      display: grid;
      grid-template-columns: minmax(0, 1.02fr) minmax(0, 0.98fr);
      gap: 16px;
      align-items: stretch;
    }

    .mv-house-side {
      justify-content: flex-start;
      gap: 14px;
      padding-top: 2px;
      padding-bottom: 4px;
      padding-inline-start: 16px;
      border-inline-start: 1px solid var(--mv-divider);
    }

    .mv-actions-block {
      border-top: none;
      padding-top: 0;
    }
  }

  @container mv-house-card (min-width: 1160px) {
    .mv-house-main {
      grid-template-columns: minmax(0, 520px) minmax(0, 1fr);
    }
  }

  /* Adapt DIN stage tiles inside the modal dialog (4x1 on wide, 2x2 on tablet/mobile, 1x4 on 320px reflow). */
  @container hc-din (max-width: 660px) {
    .hc-din-stages {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @container hc-din (max-width: 420px) {
    .hc-din-house-ach-text {
      white-space: normal;
    }
  }

  @container hc-din (max-width: 380px) {
    .hc-din-stages {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  /* ── Intermediate Side-Aligned Stage (440px..499px canvas width) ────────── */
  @container mv-hf-canvas (min-width: 440px) and (max-width: 499px) {
    .mv-flow-cell.mv-hf-side {
      gap: 6px;
      padding: 2px 3px;
    }

    .mv-flow-icon {
      width: 22px;
      height: 22px;
      --mdc-icon-size: 22px;
    }

    .mv-flow-num {
      font-size: var(--mv-font-kpi, 1.25rem);
    }

    .mv-flow-unit {
      font-size: var(--mv-font-s);
    }
  }

  /* ── Compact Iso Glass Stage Density (<= 380px sub-card width) ──────────── */
  @container mv-house-kpis (max-width: 380px) {
    .mv-hf-top-row {
      gap: 6px;
    }

    .mv-flow-cell {
      gap: 6px;
      padding: 2px 3px;
    }

    .mv-flow-cell.mv-balance-cell {
      padding: 3px 8px;
    }

    .mv-flow-icon {
      width: 22px;
      height: 22px;
      --mdc-icon-size: 22px;
    }

    .mv-flow-num {
      font-size: var(--mv-font-kpi, 1.25rem);
    }

    .mv-flow-unit {
      font-size: var(--mv-font-s);
    }

    .mv-hf-stage {
      height: 92px;
    }

    .mv-hf-svg {
      height: 108px;
    }
  }

  /* ── Narrow / Mobile / 1-Column Card Controls ───────────────────────────── */
  @container mv-house-card (max-width: 480px) {
    .mv-house-header-end {
      margin-inline-start: 0;
      gap: 4px;
    }

    .mv-house-header-end .mv-chip {
      min-height: 24px;
      padding: 3px 8px;
    }

    .mv-preset-off {
      margin-inline-start: 0;
    }

    .mv-custom-slider-row {
      grid-template-columns: 1fr;
      gap: 4px;
    }

    .hc-din-trigger {
      width: 100%;
    }
  }

  @container mv-house-card (max-width: 420px) {
    ha-card {
      padding: 12px;
    }

    .mv-house-body,
    .mv-house-main,
    .mv-house-side {
      gap: 8px;
    }

    .mv-actions-block {
      gap: 8px;
      padding-top: 6px;
    }

    .mv-flow-cell.mv-balance-cell {
      margin-top: 4px;
    }

    .mv-hf-stage {
      height: 84px;
    }

    .mv-hf-svg {
      height: 100px;
    }

    .hc-din-summary-cov {
      white-space: normal;
    }
  }

  .mv-house-empty-gateway {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
    padding: 16px;
    border-radius: var(--mv-radius-l);
    background: var(--mv-surface-tonal);
    min-width: 0;
  }

  .mv-house-empty-head {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .mv-house-empty-head ha-icon {
    color: var(--mv-primary-accent);
    --mdc-icon-size: 20px;
    flex-shrink: 0;
  }

  .mv-house-empty-title {
    margin: 0;
    font-size: var(--mv-font-l);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
  }

  .mv-house-empty-body {
    margin: 0;
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  @media (forced-colors: active) {
    .mv-custom-panel,
    .hc-din-trigger {
      border: 1px solid CanvasText;
    }

    .mv-house-mode-menu .mv-menu-item[aria-checked="true"]::after {
      color: HighlightText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-flow-cell,
    .mv-flow-icon,
    .mv-house-chevron,
    .hc-din-trigger,
    .hc-din-stage,
    .hc-din-details-btn,
    .hc-din-seg-fill {
      transition: none;
    }

    .mv-custom-panel {
      animation: none;
    }
  }
`;
