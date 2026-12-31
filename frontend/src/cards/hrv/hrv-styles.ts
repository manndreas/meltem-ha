/**
 * Styles for `custom:meltem-heat-recovery-card`.
 *
 * Responsive 3-column exchanger schematic on wide cards (`> 420px`) that
 * seamlessly reflows to a 2x2 + full-width center core at narrow widths with
 * zero horizontal overflow, full RTL mirroring, WCAG AA text & icon contrast,
 * and `prefers-reduced-motion` + off-screen animation pausing.
 */

import { css } from "lit";

export const HRV_CARD_STYLES = css`
  .mv-hrv-header-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    max-width: 100%;
    flex-shrink: 0;
  }

  .mv-hrv-chart-btn,
  .mv-hrv-nav-btn {
    width: 28px;
    height: 28px;
    --mdc-icon-size: 16px;
  }

  @media (pointer: coarse) {
    .mv-hrv-chart-btn,
    .mv-hrv-nav-btn {
      width: 36px;
      height: 36px;
    }
  }

  .mv-hrv-body {
    display: flex;
    flex-direction: column;
    gap: var(--mv-stack-gap, 12px);
  }

  .mv-hrv-schematic {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(136px, 176px) minmax(0, 1fr);
    grid-template-rows: auto auto auto;
    grid-template-areas:
      "side-out . side-in"
      "outdoor core extract"
      "exhaust core supply";
    align-items: stretch;
    gap: 8px;
  }

  .mv-hrv-side-label {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--secondary-text-color, #727272);
    --mdc-icon-size: 14px;
    padding-inline: 2px;
  }

  .mv-hrv-side-label ha-icon,
  .mv-hrv-node-head-main ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 14px);
    height: var(--mdc-icon-size, 14px);
    line-height: 1;
    flex-shrink: 0;
  }

  .mv-hrv-side-outside {
    grid-area: side-out;
  }

  .mv-hrv-side-room {
    grid-area: side-in;
    justify-content: flex-end;
  }

  .mv-hrv-node-outdoor {
    grid-area: outdoor;
    --mv-stream-color: var(--mv-outdoor-color);
    --mv-stream-accent: var(--mv-outdoor-accent);
  }

  .mv-hrv-node-exhaust {
    grid-area: exhaust;
    --mv-stream-color: var(--mv-exhaust-color);
    --mv-stream-accent: var(--mv-exhaust-accent);
  }

  .mv-hrv-node-extract {
    grid-area: extract;
    --mv-stream-color: var(--mv-extract-color);
    --mv-stream-accent: var(--mv-extract-accent);
  }

  .mv-hrv-node-supply {
    grid-area: supply;
    --mv-stream-color: var(--mv-supply-color);
    --mv-stream-accent: var(--mv-supply-accent);
  }

  /* Mirror directional airflow stream & header icons in RTL. */
  :host(:dir(rtl)) .mv-hrv-node-outdoor .mv-hrv-node-head-main ha-icon,
  :host(:dir(rtl)) .mv-hrv-node-exhaust .mv-hrv-node-head-main ha-icon,
  :host(:dir(rtl)) .mv-hrv-node-supply .mv-hrv-node-head-main ha-icon,
  :host(:dir(rtl))
    ha-icon:is([icon="mdi:home-import-outline"], [icon="mdi:home-export-outline"]) {
    transform: scaleX(-1);
  }

  .mv-hrv-node {
    appearance: none;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    justify-content: center;
    align-items: stretch;
    gap: 3px;
    width: 100%;
    min-width: 0;
    min-height: 76px;
    margin: 0;
    padding: 10px 12px;
    border-radius: var(--mv-radius-m);
    border: none;
    background: color-mix(
      in srgb,
      var(--mv-stream-color, var(--mv-supply-color)) 7%,
      var(--mv-surface-tonal)
    );
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    line-height: 1.25;
    text-align: start;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  button.mv-hrv-node {
    cursor: pointer;
  }

  button.mv-hrv-node:disabled {
    cursor: default;
  }

  button.mv-hrv-node:hover:not(:disabled) {
    background: color-mix(
      in srgb,
      var(--mv-stream-color, var(--mv-supply-color)) 12%,
      var(--mv-surface-tonal-hover)
    );
  }

  /* Desaturate container chrome without reducing text opacity so idle labels keep >= 4.5:1 WCAG AA contrast. */
  .mv-hrv-node.is-idle {
    background: var(--mv-surface-tonal);
  }

  button.mv-hrv-node.is-idle:hover:not(:disabled) {
    background: var(--mv-surface-tonal-hover);
  }

  .mv-hrv-node.is-idle .mv-hrv-node-head-main ha-icon {
    color: var(--mv-subtle-muted);
  }

  .mv-hrv-node-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px;
    width: 100%;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    --mdc-icon-size: 17px;
    min-width: 0;
  }

  .mv-hrv-node-head-main {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
  }

  .mv-hrv-node-head-main > span {
    min-width: 0;
    overflow-wrap: break-word;
  }

  .mv-hrv-node-head-main ha-icon {
    color: var(--mv-stream-accent, var(--mv-supply-accent));
  }

  .mv-hrv-node-temp {
    font-size: var(--mv-font-l);
    font-weight: 700;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
    white-space: nowrap;
  }

  .mv-hrv-node-sub {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 2px 5px;
    font-size: var(--mv-font-xs);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .mv-hrv-node-sub > span {
    white-space: nowrap;
  }

  .mv-hrv-sub-sep {
    opacity: 0.8;
  }

  .mv-hrv-core {
    grid-area: core;
    align-self: center;
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    min-width: 0;
  }

  .mv-hrv-svg {
    display: block;
    width: 100%;
    height: auto;
    max-height: 132px;
    contain: layout paint;
  }

  /* Override raw gradient presentation stops with WCAG AA stream accents (>= 3.0:1 on Light & Dark core surfaces). */
  .mv-hrv-svg [id^="mv-hrv-sup-"] > stop[offset="0%"] {
    stop-color: var(--mv-outdoor-accent, #26a69a);
  }

  .mv-hrv-svg [id^="mv-hrv-sup-"] > stop[offset="100%"] {
    stop-color: var(--mv-supply-accent, #0288d1);
  }

  .mv-hrv-svg [id^="mv-hrv-ext-"] > stop[offset="0%"] {
    stop-color: var(--mv-extract-accent, #f57c00);
  }

  .mv-hrv-svg [id^="mv-hrv-ext-"] > stop[offset="100%"] {
    stop-color: var(--mv-exhaust-accent, #78909c);
  }

  /* Mirror flow paths & arrowheads horizontally in RTL so streams align with flipped CSS Grid columns. */
  :host(:dir(rtl)) .mv-hrv-svg {
    transform: scaleX(-1);
  }

  .mv-hrv-box {
    fill: var(--mv-surface-tonal);
    stroke: var(--mv-border-strong);
    stroke-width: 1.5;
  }

  .mv-hrv-fin {
    stroke: var(--mv-border-strong);
    stroke-width: 1;
    stroke-opacity: 0.38;
    stroke-linecap: round;
  }

  .mv-hrv-port {
    stroke: var(--mv-border-strong);
    stroke-width: 2.3;
    stroke-linecap: round;
  }

  .mv-hrv-track {
    fill: none;
    stroke-width: 5.5;
    stroke-linecap: round;
    opacity: 0.28;
  }

  .mv-hrv-track.is-idle {
    opacity: 0.26;
    stroke-dasharray: 4 6;
  }

  /* Keep full stream-accent opacity over --mv-surface-tonal so all arrows clear >= 3.0:1 in Light & Dark. */
  .mv-hrv-arrow {
    fill: none;
    stroke-width: 2.6;
    stroke-linecap: round;
    stroke-linejoin: round;
    opacity: 1;
  }

  .mv-hrv-arrow.is-entry {
    stroke-width: 2;
  }

  .mv-hrv-arrow.is-extract {
    stroke: var(--mv-exhaust-accent);
  }

  .mv-hrv-arrow.is-extract.is-entry {
    stroke: var(--mv-extract-accent);
  }

  .mv-hrv-arrow.is-supply {
    stroke: var(--mv-supply-accent);
  }

  .mv-hrv-arrow.is-supply.is-entry {
    stroke: var(--mv-outdoor-accent);
  }

  .mv-hrv-arrow.is-idle {
    opacity: 0.45;
  }

  .mv-hrv-stream-flow {
    fill: none;
    stroke-width: 3.4;
    stroke-linecap: round;
    stroke-dasharray: 8 12;
  }

  .mv-hrv-core-badge-wrap {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
  }

  .mv-hrv-core-badge {
    box-sizing: border-box;
    pointer-events: auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    /* >= 8px gap guarantees 0px overlap between core button and <mv-tooltip>'s 7px hit halo. */
    gap: 8px;
    min-width: 54px;
    max-width: 100%;
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-border-strong);
    background: var(--mv-surface-card);
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.14);
    font-variant-numeric: tabular-nums;
    transition:
      border-color var(--mv-dur-normal) var(--mv-ease-standard),
      background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-hrv-core-badge.has-tip {
    padding-inline-end: 8px;
  }

  .mv-hrv-core-badge.is-good {
    border-color: color-mix(in srgb, var(--mv-recovery-accent) 70%, var(--mv-border-strong));
  }

  .mv-hrv-core-badge:has(button.mv-hrv-core-btn:hover:not(:disabled)) {
    border-color: var(--mv-primary-accent);
    background: var(--mv-surface-tonal-hover);
  }

  .mv-hrv-core-btn {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0;
    min-width: 48px;
    min-height: 36px;
    margin: 0;
    padding: 4px 10px;
    border-radius: var(--mv-radius-m);
    border: none;
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    line-height: 1.1;
  }

  button.mv-hrv-core-btn {
    cursor: pointer;
  }

  .mv-hrv-core-badge.has-tip .mv-hrv-core-btn {
    padding-inline-end: 2px;
  }

  button.mv-hrv-core-btn:disabled {
    cursor: default;
  }

  .mv-hrv-core-label {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    line-height: 1.1;
  }

  .mv-hrv-core-val {
    font-size: var(--mv-font-m);
    font-weight: 700;
    color: var(--primary-text-color, #212121);
    line-height: 1.2;
  }

  .mv-hrv-core-sub {
    font-size: var(--mv-font-xs);
    font-weight: 500;
    color: var(--mv-subtle-muted);
    line-height: 1.15;
    white-space: nowrap;
  }

  .mv-kpi-tile.is-dehum-yes {
    background: var(--mv-tint-ok);
  }

  button.mv-kpi-tile.is-dehum-yes:hover:not(:disabled) {
    background: color-mix(in srgb, var(--mv-recovery-color) 20%, var(--mv-surface-card));
  }

  .mv-kpi-tile.is-dehum-yes .mv-hrv-kpi-head-main ha-icon {
    color: var(--mv-recovery-accent);
  }

  .mv-hrv-kpis {
    --mv-kpi-cols: 2;
  }

  .mv-hrv-kpis .mv-kpi-val {
    white-space: nowrap;
  }

  .mv-hrv-kpi-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 5px;
    width: 100%;
    min-height: 18px;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    --mdc-icon-size: 15px;
  }

  .mv-hrv-kpi-head-main {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
  }

  .mv-hrv-kpi-head-main > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mv-hrv-kpi-head-main ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 15px);
    height: var(--mdc-icon-size, 15px);
    line-height: 1;
    flex-shrink: 0;
  }

  /* Non-overlapping flex sibling wrapper so <mv-tooltip> sits cleanly beside the KPI button. */
  .mv-hrv-kpi-tile-wrap {
    position: relative;
    display: flex;
    flex-direction: row;
    align-items: stretch;
    min-width: 0;
    border-radius: var(--mv-radius-m);
    background: var(--mv-surface-tonal);
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-hrv-kpi-tile-wrap.is-dehum-yes {
    background: var(--mv-tint-ok);
  }

  .mv-hrv-kpi-tile-wrap:has(> button.mv-kpi-tile:hover:not(:disabled)) {
    background: var(--mv-surface-tonal-hover);
  }

  .mv-hrv-kpi-tile-wrap.is-dehum-yes:has(> button.mv-kpi-tile:hover:not(:disabled)) {
    background: color-mix(in srgb, var(--mv-recovery-color) 20%, var(--mv-surface-card));
  }

  .mv-hrv-kpi-tile-wrap > .mv-kpi-tile {
    flex: 1 1 auto;
    min-width: 0;
    background: transparent;
  }

  .mv-hrv-kpi-tile-wrap > button.mv-kpi-tile:hover:not(:disabled) {
    background: transparent;
  }

  .mv-hrv-kpi-tile-wrap > .mv-kpi-tile.has-tip {
    padding-inline-end: 6px;
  }

  .mv-hrv-kpi-tip {
    align-self: flex-start;
    flex-shrink: 0;
    margin-block-start: 6px;
    margin-inline-start: 2px;
    margin-inline-end: 6px;
  }

  /* Preserve <mv-tooltip>'s open elevation above outer shadow-tree z-index. */
  .mv-hrv-kpi-tip[data-open] {
    z-index: 50;
  }

  .mv-hrv-kpi-sub {
    font-size: var(--mv-font-xs);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .mv-hrv-kpi-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 2px 6px;
    width: 100%;
  }

  @container (min-width: 820px) {
    .mv-hrv-body {
      display: grid;
      grid-template-columns: minmax(0, 1.85fr) minmax(240px, 1fr);
      gap: 20px;
      align-items: stretch;
    }

    .mv-hrv-schematic {
      grid-template-columns: minmax(0, 1fr) minmax(156px, 200px) minmax(0, 1fr);
    }

    .mv-hrv-kpis {
      --mv-kpi-cols: 1;
      padding-block-start: 22px;
      padding-inline-start: 20px;
      border-inline-start: 1px solid var(--mv-divider);
      align-content: stretch;
    }

    .mv-hrv-kpis .mv-kpi-tile {
      justify-content: center;
    }
  }

  @container (min-width: 1280px) {
    .mv-hrv-kpis:has(> :nth-child(3)) {
      --mv-kpi-cols: 2;
    }
  }

  @container (max-width: 420px) {
    .mv-hrv-schematic {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      grid-template-rows: auto auto auto auto;
      grid-template-areas:
        "side-out side-in"
        "outdoor extract"
        "core core"
        "exhaust supply";
    }

    .mv-hrv-svg {
      max-height: 96px;
    }
  }

  @container (max-width: 370px) {
    .mv-hrv-kpis {
      --mv-kpi-cols: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-hrv-node,
    .mv-hrv-core-badge,
    .mv-hrv-kpi-tile-wrap {
      transition: none;
    }
  }
`;
