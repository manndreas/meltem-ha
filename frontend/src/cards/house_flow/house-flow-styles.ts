/**
 * Scoped stylesheet for the isometric 2.5D glass-slate house airflow stage
 * ("Iso Glass Stage") shared by `meltem-house-control-card` and
 * `meltem-cross-ventilation-card`.
 *
 * Harmonizes the Iso Glass Stage palette with Home Assistant's Light & Dark
 * theme tokens (`MV_TOKENS`), resolves SVG gradient stop colors via CSS rules
 * for WebKit/WKWebView parity, and drives laminar dash motion via WAAPI.
 */

import { css } from "lit";

export const MV_HOUSE_FLOW_STYLES = css`
  :host {
    /* Theme-adaptive Iso Glass Stage palette derived from MV_TOKENS & public HA variables */
    --mv-extract-color: #c2416b;
    --mv-extract-accent: color-mix(
      in oklab,
      var(--mv-extract-color) 68%,
      var(--primary-text-color, #212121)
    );

    --mv-hf-supply: var(--mv-supply-color, #0288d1);
    --mv-hf-supply-text: var(--mv-supply-accent);
    --mv-hf-supply-soft: color-mix(in oklab, var(--mv-supply-color) 13%, var(--mv-surface-card));
    --mv-hf-supply-border: color-mix(in oklab, var(--mv-supply-color) 34%, var(--mv-surface-card));

    --mv-hf-extract: var(--mv-extract-color);
    --mv-hf-extract-text: var(--mv-extract-accent);
    --mv-hf-extract-soft: color-mix(in oklab, var(--mv-extract-color) 13%, var(--mv-surface-card));
    --mv-hf-extract-border: color-mix(
      in oklab,
      var(--mv-extract-color) 34%,
      var(--mv-surface-card)
    );

    --mv-hf-balanced-strong: color-mix(
      in oklab,
      var(--primary-text-color, #212121) 66%,
      var(--mv-surface-card)
    );
    --mv-hf-balanced-soft: var(--mv-surface-tonal);
    --mv-hf-balanced-border: var(--mv-divider);

    --mv-iso-roof-a: color-mix(
      in oklab,
      var(--primary-text-color, #212121) 20%,
      var(--mv-surface-card)
    );
    --mv-iso-roof-b: color-mix(
      in oklab,
      var(--primary-text-color, #212121) 14%,
      var(--mv-surface-card)
    );
    --mv-iso-wall-left-a: color-mix(
      in oklab,
      var(--primary-text-color, #212121) 9%,
      var(--mv-surface-card)
    );
    --mv-iso-wall-left-b: color-mix(
      in oklab,
      var(--primary-text-color, #212121) 14%,
      var(--mv-surface-card)
    );
    --mv-iso-wall-right-a: color-mix(
      in oklab,
      var(--primary-text-color, #212121) 15%,
      var(--mv-surface-card)
    );
    --mv-iso-wall-right-b: color-mix(
      in oklab,
      var(--primary-text-color, #212121) 22%,
      var(--mv-surface-card)
    );
    --mv-iso-edge: color-mix(in oklab, var(--primary-text-color, #212121) 26%, transparent);
    --mv-iso-highlight: color-mix(in oklab, var(--primary-text-color, #212121) 54%, transparent);
    --mv-iso-wire-back: color-mix(in oklab, var(--primary-text-color, #212121) 22%, transparent);
    --mv-iso-shadow: color-mix(in oklab, var(--primary-text-color, #212121) 14%, transparent);
    --mv-hf-vent-recess: var(--mv-surface-card);

    --mv-hf-tree-a: color-mix(in oklab, var(--mv-outdoor-color) 56%, var(--mv-surface-card));
    --mv-hf-tree-b: color-mix(in oklab, var(--mv-outdoor-accent) 64%, var(--mv-surface-card));
    --mv-hf-tree-stroke: color-mix(in oklab, var(--primary-text-color, #212121) 20%, transparent);
    --mv-hf-tree-trunk: color-mix(
      in oklab,
      var(--primary-text-color, #212121) 46%,
      var(--mv-surface-card)
    );
    --mv-hf-sky-accent: color-mix(in oklab, var(--primary-text-color, #212121) 48%, transparent);
    --mv-hf-sky-sun: var(--warning-color, #ffa600);

    /* WCAG 1.4.11 >= 3.0:1 non-text contrast for pressure track, center tick, and fills */
    --mv-hf-track-bg: color-mix(
      in oklab,
      var(--primary-text-color, #212121) 12%,
      var(--mv-surface-tonal)
    );
    --mv-hf-zero-tick: color-mix(
      in oklab,
      var(--primary-text-color, #212121) 58%,
      var(--mv-surface-tonal)
    );
    --mv-hf-bar-supply: var(--mv-supply-accent);
    --mv-hf-bar-extract: var(--mv-extract-accent);
    --mv-hf-sway-deg: 0deg;
    --mv-hf-sway-dur: 6s;
  }

  .is-dark {
    --mv-hf-supply: color-mix(in oklab, var(--mv-supply-color) 76%, var(--primary-text-color));
    --mv-hf-supply-text: color-mix(
      in oklab,
      var(--mv-supply-color) 42%,
      var(--primary-text-color)
    );
    --mv-hf-supply-soft: color-mix(in oklab, var(--mv-supply-color) 16%, var(--mv-surface-card));
    --mv-hf-supply-border: color-mix(in oklab, var(--mv-supply-color) 40%, var(--mv-surface-card));

    --mv-hf-extract: color-mix(in oklab, var(--mv-extract-color) 74%, var(--primary-text-color));
    --mv-hf-extract-text: var(--mv-extract-accent);
    --mv-hf-extract-soft: color-mix(in oklab, var(--mv-extract-color) 16%, var(--mv-surface-card));
    --mv-hf-extract-border: color-mix(
      in oklab,
      var(--mv-extract-color) 40%,
      var(--mv-surface-card)
    );

    --mv-hf-balanced-strong: color-mix(
      in oklab,
      var(--primary-text-color) 78%,
      var(--mv-surface-card)
    );
    --mv-hf-balanced-soft: var(--mv-surface-tonal);
    --mv-hf-balanced-border: var(--mv-divider);

    --mv-iso-roof-a: color-mix(in oklab, var(--primary-text-color) 18%, var(--mv-surface-card));
    --mv-iso-roof-b: color-mix(in oklab, var(--primary-text-color) 10%, var(--mv-surface-card));
    --mv-iso-wall-left-a: color-mix(
      in oklab,
      var(--primary-text-color) 12%,
      var(--mv-surface-card)
    );
    --mv-iso-wall-left-b: color-mix(
      in oklab,
      var(--primary-text-color) 7%,
      var(--mv-surface-card)
    );
    --mv-iso-wall-right-a: color-mix(
      in oklab,
      var(--primary-text-color) 8%,
      var(--mv-surface-card)
    );
    --mv-iso-wall-right-b: color-mix(
      in oklab,
      var(--primary-text-color) 4%,
      var(--mv-surface-card)
    );
    --mv-iso-edge: color-mix(in oklab, var(--primary-text-color) 28%, transparent);
    --mv-iso-highlight: color-mix(in oklab, var(--primary-text-color) 62%, transparent);
    --mv-iso-wire-back: color-mix(in oklab, var(--primary-text-color) 20%, transparent);
    --mv-iso-shadow: color-mix(
      in oklab,
      var(--primary-background-color, var(--mv-surface-card)) 68%,
      transparent
    );
    --mv-hf-vent-recess: var(--mv-surface-recessed);

    --mv-hf-tree-a: color-mix(in oklab, var(--mv-outdoor-color) 48%, var(--mv-surface-card));
    --mv-hf-tree-b: color-mix(in oklab, var(--mv-outdoor-color) 32%, var(--mv-surface-card));
    --mv-hf-tree-stroke: color-mix(in oklab, var(--mv-outdoor-accent) 36%, transparent);
    --mv-hf-tree-trunk: color-mix(in oklab, var(--primary-text-color) 34%, var(--mv-surface-card));
    --mv-hf-sky-accent: color-mix(in oklab, var(--primary-text-color) 52%, transparent);
    --mv-hf-sky-sun: var(--warning-color, #ffa600);

    --mv-hf-track-bg: color-mix(in oklab, var(--primary-text-color) 14%, var(--mv-surface-card));
    --mv-hf-zero-tick: color-mix(in oklab, var(--primary-text-color) 58%, var(--mv-surface-card));
    --mv-hf-bar-supply: var(--mv-hf-supply);
    --mv-hf-bar-extract: var(--mv-hf-extract);
  }

  /* ── Unified House Airflow Stage Canvas (Stacked <= 439px, Side-Aligned >= 440px) */
  .mv-hf-canvas {
    container-type: inline-size;
    container-name: mv-hf-canvas;
    position: relative;
    display: flex;
    flex-direction: column;
    gap: 4px;
    width: 100%;
    max-width: 560px;
    margin-inline: auto;
    min-width: 0;
  }

  /* ── Top Telemetry Row (2-Column Supply/Extract on Narrow <= 439px) ─────── */
  .mv-hf-top-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .mv-hf-balance-pill {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    align-self: center;
    min-height: 28px;
    max-width: 100%;
    margin: 10px 0 0;
    padding: 4px 11px;
    border-radius: var(--mv-radius-pill);
    border: 1px solid var(--mv-hf-balanced-border);
    background: var(--mv-hf-balanced-soft);
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.15;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      border-color var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  button.mv-hf-balance-pill {
    cursor: pointer;
  }

  button.mv-hf-balance-pill:hover:not(:disabled) {
    filter: brightness(1.06);
  }

  button.mv-hf-balance-pill:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: 2px;
  }

  .mv-hf-balance-pill.is-neg {
    background: var(--mv-hf-extract-soft);
    border-color: var(--mv-hf-extract-border);
    color: var(--mv-hf-extract-text);
  }

  .mv-hf-balance-pill.is-pos {
    background: var(--mv-hf-supply-soft);
    border-color: var(--mv-hf-supply-border);
    color: var(--mv-hf-supply-text);
  }

  .mv-hf-balance-pill.is-muted {
    color: var(--mv-subtle-muted);
  }

  /* ── Central Isometric 2.5D SVG Stage ──────────────────────────────────── */
  .mv-hf-stage {
    position: relative;
    z-index: 2;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 104px;
    min-width: 0;
    pointer-events: none;
  }

  .mv-hf-svg {
    display: block;
    width: 100%;
    height: 124px;
    flex-shrink: 0;
    overflow: visible;
    transform: scale(var(--mv-hf-svg-scale, 1));
    transform-origin: center 53.8%;
  }

  :host(:dir(rtl)) .mv-hf-svg {
    transform: scaleX(-1) scale(var(--mv-hf-svg-scale, 1));
  }

  /* Wide Iso Glass Stage (>= 440px): align supply/extract metrics vertically with the laminar streams (HRV parity). */
  @container mv-hf-canvas (min-width: 440px) {
    .mv-hf-top-row {
      display: contents;
    }

    .mv-hf-side {
      position: absolute;
      bottom: 47px;
      transform: translateY(50%);
      z-index: 8;
      max-width: min(172px, 34cqi);
    }

    .mv-hf-side.is-supply {
      inset-inline-start: 0;
    }

    .mv-hf-side.is-extract {
      inset-inline-end: 0;
    }

    .mv-hf-stage {
      --mv-hf-svg-scale: 0.9;
      margin-top: -6px;
    }
  }

  @container mv-hf-canvas (min-width: 440px) and (max-width: 499px) {
    .mv-hf-stage {
      --mv-hf-svg-scale: 0.82;
    }

    .mv-hf-side {
      max-width: min(148px, 32cqi);
    }
  }

  /* Resolve gradient stops via CSS so WebKit/WKWebView evaluates custom properties reliably. */
  .mv-hf-stop-roof-a {
    stop-color: var(--mv-iso-roof-a);
  }

  .mv-hf-stop-roof-b {
    stop-color: var(--mv-iso-roof-b);
  }

  .mv-hf-stop-left-a {
    stop-color: var(--mv-iso-wall-left-a);
  }

  .mv-hf-stop-left-b {
    stop-color: var(--mv-iso-wall-left-b);
  }

  .mv-hf-stop-right-a {
    stop-color: var(--mv-iso-wall-right-a);
  }

  .mv-hf-stop-right-b {
    stop-color: var(--mv-iso-wall-right-b);
  }

  .mv-hf-stop-supply {
    stop-color: var(--mv-hf-supply);
  }

  .mv-hf-stop-mid {
    stop-color: var(--mv-hf-balanced-strong);
  }

  .mv-hf-svg.is-unbalanced .mv-hf-stop-mid {
    stop-color: var(--mv-warn-accent);
  }

  .mv-hf-stop-extract {
    stop-color: var(--mv-hf-extract);
  }

  .mv-hf-stop-tree-a {
    stop-color: var(--mv-hf-tree-a);
  }

  .mv-hf-stop-tree-b {
    stop-color: var(--mv-hf-tree-b);
  }

  /* Sky Accent: Light shows soft sun; Dark shows crescent moon & stars. */
  .mv-hf-sky-dark {
    display: none;
    fill: var(--mv-hf-sky-accent);
  }

  .mv-hf-sky-light {
    display: block;
    fill: var(--mv-hf-sky-sun);
  }

  .mv-hf-svg.is-dark .mv-hf-sky-dark {
    display: block;
  }

  .mv-hf-svg.is-dark .mv-hf-sky-light {
    display: none;
  }

  /* Tree & Shadow */
  .mv-hf-shadow {
    fill: var(--mv-iso-shadow);
  }

  .mv-hf-tree-trunk {
    fill: none;
    stroke: var(--mv-hf-tree-trunk);
    stroke-linecap: round;
  }

  .mv-hf-tree-foliage {
    stroke: var(--mv-hf-tree-stroke);
  }

  @keyframes mvTreeSway {
    0%,
    100% {
      transform: rotate(0deg);
    }
    50% {
      transform: rotate(var(--mv-hf-sway-deg, 1.8deg));
    }
  }

  .mv-hf-tree-sway {
    transform-box: fill-box;
    transform-origin: 50% 95%;
    animation: mvTreeSway var(--mv-hf-sway-dur, 4.2s) ease-in-out infinite;
  }

  .mv-hf-svg.is-paused .mv-hf-tree-sway {
    animation-play-state: paused;
  }

  /* 2.5D Glass House Shell */
  .mv-hf-face-left,
  .mv-hf-face-right {
    stroke: var(--mv-iso-edge);
    stroke-width: 1.25;
    stroke-linejoin: round;
    fill-opacity: 1;
    transition: fill-opacity 0.3s ease;
  }

  .mv-hf-face-roof {
    stroke: var(--mv-iso-highlight);
    stroke-width: 1.25;
    stroke-linejoin: round;
    fill-opacity: 1;
    transition: fill-opacity 0.3s ease;
  }

  .mv-hf-roof-hi {
    fill: none;
    stroke: var(--mv-iso-highlight);
    stroke-width: 1.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .mv-hf-svg.is-xray .mv-hf-face-left {
    fill-opacity: 0.34;
  }

  .mv-hf-svg.is-xray .mv-hf-face-right {
    fill-opacity: 0.32;
  }

  .mv-hf-svg.is-xray .mv-hf-face-roof {
    fill-opacity: 0.52;
  }

  .mv-hf-wire-back {
    stroke: var(--mv-iso-wire-back);
    stroke-width: 1;
    stroke-dasharray: 2.5 2.5;
    fill: none;
  }

  .mv-hf-interior-glow {
    fill: none;
    stroke-linecap: round;
  }

  .mv-hf-amb-glow,
  .mv-hf-recess-glow,
  .mv-hf-ribbon,
  .mv-hf-guide {
    transition: opacity 0.7s var(--mv-ease-standard);
  }

  .mv-hf-vent-recess {
    fill: var(--mv-hf-vent-recess);
  }

  .mv-hf-recess-glow.is-supply {
    fill: var(--mv-hf-supply);
  }

  .mv-hf-recess-glow.is-extract {
    fill: var(--mv-hf-extract);
  }

  /* Laminar Airflow Streams */
  .mv-hf-ribbon path,
  .mv-hf-guide path,
  .mv-hf-flow-line {
    fill: none;
    stroke-linecap: round;
  }

  .mv-hf-flow-line {
    transition:
      opacity 0.7s var(--mv-ease-standard),
      stroke-width 0.7s var(--mv-ease-standard);
  }

  .mv-hf-ribbon.is-supply path,
  .mv-hf-guide.is-supply path,
  .mv-hf-flow-line.is-supply {
    stroke: var(--mv-hf-supply);
  }

  .mv-hf-ribbon.is-extract path,
  .mv-hf-guide.is-extract path,
  .mv-hf-flow-line.is-extract {
    stroke: var(--mv-hf-extract);
  }

  .mv-hf-guide {
    opacity: 0.75;
  }

  .mv-hf-guide.is-idle {
    opacity: 0;
  }

  /* Front Louver Frames */
  .mv-hf-vent {
    fill: none;
    stroke-width: 1.35;
    stroke-linecap: round;
    stroke-linejoin: round;
    transition: stroke 0.5s var(--mv-ease-standard);
  }

  .mv-hf-vent.is-supply {
    stroke: var(--mv-hf-supply);
  }

  .mv-hf-vent.is-extract {
    stroke: var(--mv-hf-extract);
  }

  .mv-hf-vent.is-idle {
    stroke: var(--mv-iso-edge);
  }

  .mv-hf-vent line {
    stroke-width: 1.15;
    opacity: 0.88;
  }

  /* ── Bottom Pressure Balance Bar (− | track + center tick + dot | +) ───── */
  .mv-hf-bottom-bar {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    padding-top: 0;
  }

  .mv-hf-sign {
    width: 10px;
    height: 10px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .mv-hf-sign svg {
    display: block;
  }

  .mv-balance-track {
    display: block;
    position: relative;
    width: 66%;
    min-width: 150px;
    height: 4px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-hf-track-bg);
    overflow: visible;
  }

  .mv-balance-center {
    display: block;
    position: absolute;
    inset-inline-start: 50%;
    top: 50%;
    width: 1.5px;
    height: 10px;
    transform: translate(-50%, -50%);
    background: var(--mv-hf-zero-tick);
    border-radius: 1px;
    z-index: 2;
  }

  :host(:dir(rtl)) .mv-balance-center {
    transform: translate(50%, -50%);
  }

  .mv-balance-fill {
    display: block;
    position: absolute;
    top: 0;
    bottom: 0;
    border-radius: var(--mv-radius-pill);
    transition: width var(--mv-dur-slow) var(--mv-ease-standard);
  }

  .mv-balance-fill.dir-negative {
    inset-inline-end: 50%;
    background: var(--mv-hf-bar-extract);
  }

  .mv-balance-fill.dir-positive {
    inset-inline-start: 50%;
    background: var(--mv-hf-bar-supply);
  }

  .mv-balance-marker {
    display: block;
    position: absolute;
    top: 50%;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    transform: translate(-50%, -50%);
    background: var(--mv-hf-balanced-strong);
    z-index: 3;
    transition:
      inset-inline-start var(--mv-dur-slow) var(--mv-ease-standard),
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard);
  }

  :host(:dir(rtl)) .mv-balance-marker {
    transform: translate(50%, -50%);
  }

  .mv-balance-marker.dir-negative {
    background: var(--mv-hf-bar-extract);
  }

  .mv-balance-marker.dir-negative.is-glow {
    box-shadow: 0 0 8px var(--mv-hf-bar-extract);
  }

  .mv-balance-marker.dir-positive {
    background: var(--mv-hf-bar-supply);
  }

  .mv-balance-marker.dir-positive.is-glow {
    box-shadow: 0 0 8px var(--mv-hf-bar-supply);
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-hf-tree-sway {
      animation: none;
    }

    .mv-hf-face-left,
    .mv-hf-face-right,
    .mv-hf-face-roof,
    .mv-hf-amb-glow,
    .mv-hf-recess-glow,
    .mv-hf-ribbon,
    .mv-hf-guide,
    .mv-hf-flow-line,
    .mv-hf-vent,
    .mv-hf-balance-pill,
    .mv-balance-fill,
    .mv-balance-marker {
      transition: none;
    }
  }

  @media (forced-colors: active) {
    .mv-hf-balance-pill,
    .mv-balance-track {
      border: 1px solid CanvasText;
    }

    .mv-balance-center,
    .mv-balance-fill,
    .mv-balance-marker {
      background: CanvasText;
    }
  }
`;
