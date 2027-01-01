/**
 * Styles for `custom:meltem-heat-recovery-card` ("Iso Glass Core").
 *
 * Dead-center alignment of the four borderless air-stream metrics at `y = 42px`
 * and `y = 106px` with a frosted-glass regular-hexagon core (`260x156`),
 * fluid container scaling down to 350px mobile widths, full RTL mirroring,
 * WCAG 2.2 AA contrast in Light & Dark themes, and `prefers-reduced-motion`.
 */

import { css } from "lit";

export const HRV_CARD_STYLES = css`
  :host {
    /* Light theme 2.5D Iso Glass-Slate Core palette matching the house stage */
    --mv-hrv-outdoor: #0d9488;
    --mv-hrv-exhaust: #64748b;
    --mv-hrv-extract: #d9480f;
    --mv-hrv-supply: #0284c7;

    --mv-hex-roof-a: #e7edf5;
    --mv-hex-roof-b: #d5dfe9;
    --mv-hex-wl-a: #dce4ee;
    --mv-hex-wl-b: #cbd5e1;
    --mv-hex-wf-a: #cbd5e1;
    --mv-hex-wf-b: #b8c5d6;
    --mv-hex-wr-a: #c3cfe0;
    --mv-hex-wr-b: #aebdcc;
    --mv-hex-sheen: #ffffff;
    --mv-hex-edge: rgba(15, 23, 42, 0.24);
    --mv-hex-highlight: rgba(15, 23, 42, 0.56);
    --mv-hex-inner-stroke: rgba(15, 23, 42, 0.13);
    --mv-hex-shadow: rgba(15, 23, 42, 0.16);
    --mv-hrv-vent-recess: var(--mv-surface-card);

    --mv-hrv-pill-bg: var(--mv-surface-card);
    --mv-hrv-pill-tint: color-mix(in srgb, var(--mv-recovery-color) 5%, transparent);
    --mv-hrv-ring-track: rgba(15, 23, 42, 0.14);
    --mv-hrv-ring-good: #16a34a;
    --mv-hrv-ring-good-glow: rgba(22, 163, 74, 0.28);
    --mv-hrv-ring-low: #d9480f;
    --mv-hrv-ring-low-glow: rgba(217, 72, 15, 0.28);
    --mv-hrv-pill-shadow: 0 3px 12px rgba(15, 23, 42, 0.12);
    --mv-hrv-svg-scale: 1;
  }

  ha-card.is-dark {
    --mv-hrv-outdoor: #2dd4bf;
    --mv-hrv-exhaust: #94a3b8;
    --mv-hrv-extract: #fb923c;
    --mv-hrv-supply: #38bdf8;

    --mv-hex-roof-a: #363e4a;
    --mv-hex-roof-b: #242a33;
    --mv-hex-wl-a: #2a313c;
    --mv-hex-wl-b: #1e232b;
    --mv-hex-wf-a: #222831;
    --mv-hex-wf-b: #171b22;
    --mv-hex-wr-a: #1d222a;
    --mv-hex-wr-b: #14181e;
    --mv-hex-sheen: #ffffff;
    --mv-hex-edge: rgba(255, 255, 255, 0.25);
    --mv-hex-highlight: rgba(255, 255, 255, 0.62);
    --mv-hex-inner-stroke: rgba(255, 255, 255, 0.14);
    --mv-hex-shadow: rgba(0, 0, 0, 0.56);
    --mv-hrv-vent-recess: #111418;

    --mv-hrv-pill-bg: #161b1e;
    --mv-hrv-pill-tint: rgba(74, 222, 128, 0.05);
    --mv-hrv-ring-track: rgba(255, 255, 255, 0.14);
    --mv-hrv-ring-good: #4ade80;
    --mv-hrv-ring-good-glow: rgba(74, 222, 128, 0.42);
    --mv-hrv-ring-low: #fb923c;
    --mv-hrv-ring-low-glow: rgba(251, 146, 60, 0.42);
    --mv-hrv-pill-shadow: 0 4px 16px rgba(0, 0, 0, 0.5);
  }

  .mv-hrv-header-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    max-width: 100%;
    flex-shrink: 0;
  }

  .mv-hrv-status-pill {
    border: 1px solid var(--mv-divider);
  }

  .mv-hrv-status-pill.is-ok {
    border-color: color-mix(in srgb, var(--mv-recovery-accent) 48%, transparent);
  }

  .mv-hrv-status-pill.is-warn {
    border-color: color-mix(in srgb, var(--mv-extract-accent) 48%, transparent);
  }

  .mv-hrv-status-pill.is-info {
    border-color: color-mix(in srgb, var(--mv-supply-accent) 48%, transparent);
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

  /* ── Main Schematic Stage (Zone Row + Fixed 156px Aligned Flow Stage) ──── */
  .mv-hrv-schematic {
    container-type: inline-size;
    container-name: mv-hrv-schematic;
    /* Shared icon-column width & gap keep Außen/Raum labels pixel-aligned with the stream metrics below. */
    --mv-hrv-col-icon: 24px;
    --mv-hrv-col-gap: 9px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: 100%;
    max-width: 520px;
    margin-inline: auto;
    min-width: 0;
  }

  .mv-hrv-zone-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: center;
    gap: 8px;
    /* Reserve exact tooltip row height so showing/hiding the HRV status tooltip causes 0px CLS. */
    min-height: 24px;
    padding: 0;
  }

  .mv-hrv-zone-status {
    grid-column: 2;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-width: 0;
  }

  .mv-hrv-side-label {
    display: inline-flex;
    align-items: center;
    gap: var(--mv-hrv-col-gap);
    min-width: 0;
    font-size: var(--mv-font-m);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    --mdc-icon-size: 20px;
  }

  .mv-hrv-side-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mv-hrv-col-icon);
    height: var(--mv-hrv-col-icon);
    flex-shrink: 0;
  }

  .mv-hrv-side-icon ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 20px);
    height: var(--mdc-icon-size, 20px);
    line-height: 1;
  }

  .mv-hrv-side-outside {
    grid-column: 1;
    justify-self: start;
  }

  .mv-hrv-side-room {
    grid-column: 3;
    justify-self: end;
    text-align: end;
  }

  .mv-hrv-stage {
    position: relative;
    height: 156px;
    width: 100%;
    min-width: 0;
  }

  /* Centered 260x156 SVG + Core Badge Wrapper */
  .mv-hrv-core {
    position: absolute;
    left: 50%;
    top: 0;
    transform: translateX(-50%);
    width: 260px;
    height: 156px;
    display: flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
    z-index: 2;
  }

  .mv-hrv-svg {
    display: block;
    width: 260px;
    height: 156px;
    overflow: visible;
    transform: scale(var(--mv-hrv-svg-scale, 1));
    transform-origin: center 74px;
  }

  /* Mirror flow paths horizontally in RTL while keeping the HTML core badge upright. */
  :host(:dir(rtl)) .mv-hrv-svg {
    transform: scaleX(-1) scale(var(--mv-hrv-svg-scale, 1));
  }

  /* Resolve gradient stops via CSS for WebKit/WKWebView parity. */
  .mv-hrv-stop-shadow {
    stop-color: var(--mv-hex-shadow);
  }

  .mv-hrv-stop-roof-a {
    stop-color: var(--mv-hex-roof-a);
  }

  .mv-hrv-stop-roof-b {
    stop-color: var(--mv-hex-roof-b);
  }

  .mv-hrv-stop-wl-a {
    stop-color: var(--mv-hex-wl-a);
  }

  .mv-hrv-stop-wl-b {
    stop-color: var(--mv-hex-wl-b);
  }

  .mv-hrv-stop-wf-a {
    stop-color: var(--mv-hex-wf-a);
  }

  .mv-hrv-stop-wf-b {
    stop-color: var(--mv-hex-wf-b);
  }

  .mv-hrv-stop-wr-a {
    stop-color: var(--mv-hex-wr-a);
  }

  .mv-hrv-stop-wr-b {
    stop-color: var(--mv-hex-wr-b);
  }

  .mv-hrv-stop-sheen {
    stop-color: var(--mv-hex-sheen);
  }

  .mv-hrv-stop-outdoor {
    stop-color: var(--mv-hrv-outdoor);
  }

  .mv-hrv-stop-extract {
    stop-color: var(--mv-hrv-extract);
  }

  .mv-hrv-stop-exhaust {
    stop-color: var(--mv-hrv-exhaust);
  }

  .mv-hrv-stop-supply {
    stop-color: var(--mv-hrv-supply);
  }

  .mv-hrv-box {
    stroke: none;
    fill-opacity: 0.78;
  }

  .mv-hrv-interior-group {
    pointer-events: none;
  }

  .mv-hrv-interior-guide {
    opacity: 0.16;
  }

  .mv-hrv-hex-side {
    stroke: var(--mv-hex-edge);
    stroke-width: 1.1;
    stroke-linejoin: round;
  }

  .mv-hrv-hex-edge {
    fill: none;
    stroke: var(--mv-hex-edge);
    stroke-width: 1.2;
    stroke-linejoin: round;
  }

  .mv-hrv-hex-hi {
    fill: none;
    stroke: var(--mv-hex-highlight);
    stroke-width: 1.45;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .mv-hrv-hex-inner {
    fill: none;
    stroke: var(--mv-hex-inner-stroke);
    stroke-width: 1;
    stroke-linejoin: round;
  }

  .mv-hrv-amb-glow,
  .mv-hrv-port-glow,
  .mv-hrv-ribbon,
  .mv-hrv-interior-glow,
  .mv-hrv-stream-group {
    transition: opacity 0.7s var(--mv-ease-standard);
  }

  .mv-hrv-port-recess {
    fill: var(--mv-hrv-vent-recess);
  }

  .mv-hrv-port-glow.is-supply {
    fill: var(--mv-hrv-supply);
  }

  .mv-hrv-port-glow.is-exhaust {
    fill: var(--mv-hrv-exhaust);
  }

  .mv-hrv-port-frame {
    fill: none;
    stroke-width: 1;
    stroke-linejoin: round;
    opacity: 0.72;
    transition: stroke 0.5s var(--mv-ease-standard);
  }

  .mv-hrv-port-frame.is-supply {
    stroke: var(--mv-hrv-supply);
  }

  .mv-hrv-port-frame.is-exhaust {
    stroke: var(--mv-hrv-exhaust);
  }

  .mv-hrv-port-frame.is-idle {
    stroke: var(--mv-hex-edge);
  }

  .mv-hrv-slot-recess {
    stroke: var(--mv-hrv-vent-recess);
    stroke-width: 3.4;
    stroke-linecap: round;
  }

  .mv-hrv-slot-accent {
    stroke-width: 1.75;
    stroke-linecap: round;
    transition: stroke 0.5s var(--mv-ease-standard);
  }

  .mv-hrv-slot-accent.is-outdoor {
    stroke: var(--mv-hrv-outdoor);
  }

  .mv-hrv-slot-accent.is-supply {
    stroke: var(--mv-hrv-supply);
  }

  .mv-hrv-slot-accent.is-extract {
    stroke: var(--mv-hrv-extract);
  }

  .mv-hrv-slot-accent.is-exhaust {
    stroke: var(--mv-hrv-exhaust);
  }

  .mv-hrv-slot-accent.is-idle {
    stroke: var(--mv-hex-edge);
  }

  .mv-hrv-stream-group.is-outdoor {
    stroke: var(--mv-hrv-outdoor);
  }

  .mv-hrv-stream-group.is-supply {
    stroke: var(--mv-hrv-supply);
  }

  .mv-hrv-stream-group.is-extract {
    stroke: var(--mv-hrv-extract);
  }

  .mv-hrv-stream-group.is-exhaust {
    stroke: var(--mv-hrv-exhaust);
  }

  .mv-hrv-stream-group.is-idle {
    opacity: 0;
  }

  .mv-hrv-ribbon path,
  .mv-hrv-track,
  .mv-hrv-stream-flow {
    fill: none;
    stroke-linecap: round;
  }

  .mv-hrv-stream-flow {
    transition:
      opacity 0.7s var(--mv-ease-standard),
      stroke-width 0.7s var(--mv-ease-standard);
  }

  /* Center HRV Dial: circular Apple-Fitness-style efficiency ring centered on top hexagon face (130, 71) */
  .mv-hrv-core-badge {
    box-sizing: border-box;
    position: absolute;
    left: 50%;
    top: 71px;
    transform: translate(-50%, -50%);
    pointer-events: auto;
    z-index: 6;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 66px;
    height: 66px;
    border-radius: 50%;
    background: linear-gradient(180deg, var(--mv-hrv-pill-tint), transparent), var(--mv-hrv-pill-bg);
    box-shadow: var(--mv-hrv-pill-shadow);
    font-variant-numeric: tabular-nums;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-hrv-core-badge.is-idle {
    background: var(--mv-hrv-pill-bg);
  }

  .mv-hrv-core-badge:has(button.mv-hrv-core-btn:hover:not(:disabled)) {
    filter: brightness(1.06);
  }

  .mv-hrv-ring-svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    overflow: visible;
    pointer-events: none;
  }

  .mv-hrv-ring-track {
    fill: none;
    stroke: var(--mv-hrv-ring-track);
    stroke-width: 3.5;
  }

  .mv-hrv-ring-arc {
    fill: none;
    stroke-width: 3.5;
    stroke-linecap: round;
    transition:
      stroke-dashoffset 0.5s var(--mv-ease-standard),
      stroke var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-hrv-ring-arc.is-good {
    stroke: var(--mv-hrv-ring-good);
    filter: drop-shadow(0 0 3px var(--mv-hrv-ring-good-glow));
  }

  .mv-hrv-ring-arc.is-low {
    stroke: var(--mv-hrv-ring-low);
    filter: drop-shadow(0 0 3px var(--mv-hrv-ring-low-glow));
  }

  .mv-hrv-core-btn {
    appearance: none;
    box-sizing: border-box;
    position: relative;
    z-index: 1;
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1px;
    width: 100%;
    height: 100%;
    margin: 0;
    padding: 0;
    border-radius: 50%;
    border: none;
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    line-height: 1.05;
  }

  button.mv-hrv-core-btn {
    cursor: pointer;
  }

  button.mv-hrv-core-btn:disabled {
    cursor: default;
  }

  .mv-hrv-core-label {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--mv-subtle-muted);
    line-height: 1.05;
  }

  .mv-hrv-core-val {
    font-size: 1rem;
    font-weight: 700;
    color: var(--primary-text-color, #212121);
    line-height: 1.1;
  }

  .mv-hrv-core-sub {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    line-height: 1.15;
    white-space: nowrap;
  }

  .mv-hrv-core-tip {
    flex-shrink: 0;
  }

  .mv-hrv-core-tip[data-open] {
    z-index: 50;
  }

  /* 4 Borderless Outer Metric Blocks — Positioned Dead-Center at y = 42px & y = 106px */
  .mv-hrv-node {
    appearance: none;
    box-sizing: border-box;
    position: absolute;
    z-index: 8;
    transform: translateY(-50%);
    display: flex;
    align-items: center;
    gap: var(--mv-hrv-col-gap);
    margin: 0 -6px;
    padding: 4px 6px;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    text-align: start;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-hrv-node-outdoor {
    top: 42px;
    inset-inline-start: 0;
    --mv-hrv-node-icon-color: var(--mv-hrv-outdoor);
  }

  .mv-hrv-node-exhaust {
    top: 106px;
    inset-inline-start: 0;
    --mv-hrv-node-icon-color: var(--mv-hrv-exhaust);
  }

  .mv-hrv-node-extract {
    top: 42px;
    inset-inline-end: 0;
    text-align: end;
    --mv-hrv-node-icon-color: var(--mv-hrv-extract);
  }

  .mv-hrv-node-supply {
    top: 106px;
    inset-inline-end: 0;
    text-align: end;
    --mv-hrv-node-icon-color: var(--mv-hrv-supply);
  }

  button.mv-hrv-node {
    cursor: pointer;
  }

  button.mv-hrv-node:hover:not(:disabled) {
    background: var(--mv-state-hover);
  }

  .mv-hrv-node-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mv-hrv-col-icon);
    height: var(--mv-hrv-col-icon);
    --mdc-icon-size: var(--mv-hrv-col-icon);
    flex-shrink: 0;
    color: var(--mv-hrv-node-icon-color);
  }

  .mv-hrv-node-icon ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    line-height: 1;
  }

  .mv-hrv-node.is-idle .mv-hrv-node-icon {
    color: var(--mv-subtle-muted);
  }

  /* Mirror directional airflow icons in RTL. */
  :host(:dir(rtl)) .mv-hrv-node-outdoor .mv-hrv-node-icon ha-icon,
  :host(:dir(rtl)) .mv-hrv-node-exhaust .mv-hrv-node-icon ha-icon,
  :host(:dir(rtl)) .mv-hrv-node-supply .mv-hrv-node-icon ha-icon,
  :host(:dir(rtl))
    ha-icon:is([icon="mdi:home-import-outline"], [icon="mdi:home-export-outline"]) {
    transform: scaleX(-1);
  }

  .mv-hrv-node-stack {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
    line-height: 1.1;
    font-variant-numeric: tabular-nums;
  }

  .mv-hrv-node-temp {
    font-size: 1.1875rem;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: var(--primary-text-color, #212121);
    white-space: nowrap;
  }

  .mv-hrv-node-sub {
    font-size: var(--mv-font-xs);
    font-weight: 500;
    color: var(--mv-subtle-muted);
    white-space: nowrap;
  }

  /* ── Footer KPI Tiles (Borderless Material 3 Tonal Surfaces) ───────────── */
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

  .mv-hrv-kpi-tile-wrap.is-dehum-yes .mv-hrv-kpi-head-main ha-icon {
    color: var(--mv-recovery-accent);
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

  /* ── Responsive Scaling & Wide 2-Column Split ──────────────────────────── */
  @container mv-hrv-schematic (max-width: 400px) {
    .mv-hrv-zone-row,
    .mv-hrv-stage {
      --mv-hrv-col-icon: 21px;
      --mv-hrv-col-gap: 6px;
    }

    .mv-hrv-side-label {
      --mdc-icon-size: 18px;
    }

    .mv-hrv-node-temp {
      font-size: 1rem;
    }

    .mv-hrv-core {
      --mv-hrv-svg-scale: 0.9;
    }
  }

  @container mv-hrv-schematic (max-width: 350px) {
    .mv-hrv-zone-row,
    .mv-hrv-stage {
      --mv-hrv-col-icon: 19px;
      --mv-hrv-col-gap: 5px;
    }

    .mv-hrv-side-label {
      font-size: var(--mv-font-s);
      --mdc-icon-size: 17px;
    }

    .mv-hrv-node-temp {
      font-size: 0.9375rem;
    }

    .mv-hrv-core {
      --mv-hrv-svg-scale: 0.8;
    }

    .mv-hrv-core-badge {
      width: 58px;
      height: 58px;
    }

    .mv-hrv-core-val {
      font-size: 0.9375rem;
    }
  }

  @container mv-hrv-schematic (max-width: 315px) {
    .mv-hrv-core {
      --mv-hrv-svg-scale: 0.74;
    }
  }

  @container (min-width: 820px) {
    .mv-hrv-body {
      display: grid;
      grid-template-columns: minmax(0, 1.85fr) minmax(240px, 1fr);
      gap: 20px;
      align-items: center;
    }

    .mv-hrv-kpis {
      --mv-kpi-cols: 1;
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

  @container (max-width: 360px) {
    .mv-hrv-kpis {
      --mv-kpi-cols: 1;
    }
  }

  @media (forced-colors: active) {
    .mv-hrv-core-badge,
    .mv-hrv-kpis > .mv-kpi-tile,
    .mv-hrv-kpi-tile-wrap {
      border: 1px solid CanvasText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-hrv-node,
    .mv-hrv-core-badge,
    .mv-hrv-ring-arc,
    .mv-hrv-amb-glow,
    .mv-hrv-port-glow,
    .mv-hrv-port-frame,
    .mv-hrv-slot-accent,
    .mv-hrv-ribbon,
    .mv-hrv-interior-glow,
    .mv-hrv-stream-group,
    .mv-hrv-stream-flow,
    .mv-hrv-kpi-tile-wrap {
      transition: none;
    }
  }
`;
