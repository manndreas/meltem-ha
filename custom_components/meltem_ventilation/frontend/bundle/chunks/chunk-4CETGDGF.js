// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{b as w,c as u}from"./chunk-JPR4MEZX.js";import{b as M,c as C,d,f as k}from"./chunk-W6QFGIZO.js";import{a as v,i as O}from"./chunk-25MXKWEI.js";var mr=M`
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
`;var R=80,A=40,$=2,P=2.5,W=1.7,S=2,V=100,G=140,Z=4;function _(r){return v(r)&&r>0?r:null}function Q(r,t){let a=_(r),o=_(t);return a!==null&&o!==null?Math.min(a,o):a??o??V}function dr(r,t){if(!v(r)||r<=0)return 0;let a=_(t)??V;return Math.min(1,r/a)}function H(r){let t=v(r)&&r>0?Math.min(1,r):0;return t<=0?{deg:"0deg",dur:"6s"}:{deg:`${(.8+t*3).toFixed(2)}deg`,dur:`${(5.2-t*2.8).toFixed(2)}s`}}function ur(r,t=G){if(!v(r))return{known:!1,direction:"balanced",fillStartPct:50,fillWidthPct:0,markerPct:50};let a=Math.round(r);if(a===0)return{known:!0,direction:"balanced",fillStartPct:50,fillWidthPct:0,markerPct:50};let o=_(t)??G,e=Math.min(1,Math.abs(a)/o)*50,l=Math.round(Math.max(Z,e)*10)/10;if(a<0){let i=Math.round((50-l)*10)/10;return{known:!0,direction:"negative",fillStartPct:i,fillWidthPct:l,markerPct:i}}return{known:!0,direction:"positive",fillStartPct:50,fillWidthPct:l,markerPct:Math.round((50+l)*10)/10}}function hr(r){if(!r.active)return{supplyRate:0,extractRate:0,interiorRate:0};let t=w(r.supplyFlow,r.supplyMax),a=w(r.extractFlow,r.extractMax),o=Q(r.supplyMax,r.extractMax),e=t>0&&a>0?w(Math.min(r.supplyFlow,r.extractFlow),o):0;return{supplyRate:t,extractRate:a,interiorRate:e}}function yr(r,t,a){return!a||!v(r)||!v(t)?{supplyWidth:$,extractWidth:$}:r>t?{supplyWidth:P,extractWidth:W}:t>r?{supplyWidth:W,extractWidth:P}:{supplyWidth:$,extractWidth:$}}function xr(r,t,a,o){let e=[];for(let n of r){let m=n.name.trim();if(!m)continue;let c=v(n.supply_air_flow)?Math.round(n.supply_air_flow):null,f=v(n.extract_air_flow)?Math.round(n.extract_air_flow):null,p=c!==null&&c>0&&n.extract_air_flow===0,h=f!==null&&f>0&&n.supply_air_flow===0;t==="supply"&&p?e.push({name:m,flow:c}):t==="extract"&&h&&e.push({name:m,flow:f})}if(e.length>0){let n=O(o);e.sort((f,p)=>p.flow-f.flow||f.name.localeCompare(p.name,n));let m=e.slice(0,S).map(f=>`${f.name} ${f.flow}`).join(" \xB7 "),c=e.length-S;return c>0?`${m} +${c}`:m}let l=a.map(n=>n.trim()).filter(n=>n.length>0);if(l.length===0)return null;let i=l.slice(0,S).join(" \xB7 "),s=l.length-S;return s>0?`${i} +${s}`:i}function br(r,t){let a=v(r)?r:0,o=v(t)?t:0,e=Math.round(a-o);return e===0?{delta:0,deltaText:"0",kind:"balanced"}:e>0?{delta:e,deltaText:`+${e}`,kind:"overpressure"}:{delta:e,deltaText:`\u2212${Math.abs(e)}`,kind:"underpressure"}}var rr=["M 10 52 C 52 48, 88 61, 128 66 C 150 69, 164 71, 181 72","M 10 71 C 54 76, 92 67, 130 73 C 151 76, 165 75.5, 181 76.5","M 10 90 C 52 94, 90 80, 128 80.5 C 150 81, 164 81, 181 81"],tr=["M239 71 C 258 69, 272 67, 294 64 C 334 59, 370 48, 410 52","M239 75.5 C 258 75, 272 76, 294 73 C 334 67, 370 76, 410 71","M239 80 C 258 80.5, 272 82, 294 82 C 334 82, 370 94, 410 89"],er=["M178 70 C 198 66, 218 65, 240 69","M178 76 C 198 73, 218 73, 240 75","M178 82 C 198 81, 218 81, 240 81"],ar=[u(R,1400,0),u(R,1400,-260),u(R,1400,-520)],or=[u(A,1050,0),u(A,1050,-180),u(A,1050,-360)],L=0;function Sr(){return L+=1,L}function _r(r,t,a){let o=new Set;if(r)for(let e of r.querySelectorAll(".mv-hf-flow-line[data-mv-flow-stream]")){let l=e.dataset.mvFlowStream,i=Number(e.dataset.mvFlowStrand??"0"),s=Number.isInteger(i)&&i>=0&&i<3?i:0,n=l==="supply"?a.supplyRate:l==="extract"?a.extractRate:l==="interior"?a.interiorRate:0,m=l==="interior"?or[s]:ar[s];if(o.add(e),t.sync(e,n,m),typeof e.getAnimations=="function")for(let c of e.getAnimations())c.finished?.catch?.(()=>{})}t.prune(o)}function T(r){return Number.isFinite(r)&&r>0?Math.min(1,r):0}function N(r){let t=r.stream==="supply"?"is-supply":"is-extract",a=r.active?T(r.ratio):0,o=(.45+a*.55).toFixed(2),e=(.42+a*.58).toFixed(2),l=r.baseStrokeWidth/2;return d`
    <g mask=${r.maskUrl}>
      ${r.active?d`
              <g class="mv-hf-ribbon ${t}" filter=${r.blurUrl} opacity=${o}>
                ${r.paths.map((i,s)=>d`
                    <path
                      d=${i}
                      stroke-width=${s===1?6.5:5.5}
                      opacity=${s===1?"0.28":"0.22"}
                    />
                  `)}
              </g>
            `:k}
      <g class="mv-hf-guide ${t}${r.active?"":" is-idle"}">
        ${r.paths.map((i,s)=>d`
            <path
              d=${i}
              stroke-width=${s===1?1.35:1.15}
              opacity=${s===1?"0.30":"0.24"}
            />
          `)}
      </g>
      ${r.active?d`
              <g>
                ${r.paths.map((i,s)=>{let m=((s===1?2.2+a*.8:1.7+a*.6)*l).toFixed(2);return d`
                    <path
                      class="mv-hf-flow-line ${t}"
                      data-mv-flow-stream=${r.stream}
                      data-mv-flow-strand=${String(s)}
                      d=${i}
                      opacity=${e}
                      stroke-width=${m}
                      stroke-dasharray=${s===1?"40 40":"34 46"}
                    />
                  `})}
              </g>
            `:k}
    </g>
  `}function Rr(r){let t=r.uid,a=(r.variant==="cross_vent"||r.crossVent)&&r.interiorActive,o=r.supplyActive?T(r.supplyRatio):0,e=r.extractActive?T(r.extractRatio):0,l=H(e),i=`mv-hf-roof-${t}`,s=`mv-hf-left-${t}`,n=`mv-hf-right-${t}`,m=`mv-hf-glows-${t}`,c=`mv-hf-glowe-${t}`,f=`mv-hf-cv-${t}`,p=`mv-hf-tree-${t}`,h=`mv-hf-masks-g-${t}`,b=`mv-hf-masks-${t}`,y=`mv-hf-maske-g-${t}`,E=`mv-hf-maske-${t}`,g=`mv-hf-blur-${t}`,K=["mv-hf-svg",r.dark?"is-dark":"",r.variant==="cross_vent"?"is-cross-vent-variant":"is-overview-variant",a?"is-xray":"",r.unbalanced?"is-unbalanced":"",r.paused?"is-paused":""].filter(Boolean).join(" "),X=(.16+o*.65).toFixed(2),q=(.16+e*.65).toFixed(2),Y=(.12+o*.42).toFixed(2),J=(.12+e*.42).toFixed(2);return C`
    <svg class=${K} viewBox="0 0 420 132" direction="ltr" aria-hidden="true">
      <defs>
        <linearGradient id=${i} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop class="mv-hf-stop-roof-a" offset="0%" />
          <stop class="mv-hf-stop-roof-b" offset="100%" />
        </linearGradient>
        <linearGradient id=${s} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop class="mv-hf-stop-left-a" offset="0%" />
          <stop class="mv-hf-stop-left-b" offset="100%" />
        </linearGradient>
        <linearGradient id=${n} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop class="mv-hf-stop-right-a" offset="0%" />
          <stop class="mv-hf-stop-right-b" offset="100%" />
        </linearGradient>

        <radialGradient id=${m} cx="50%" cy="50%" r="50%">
          <stop class="mv-hf-stop-supply" offset="0%" stop-opacity="0.52" />
          <stop class="mv-hf-stop-supply" offset="55%" stop-opacity="0.15" />
          <stop class="mv-hf-stop-supply" offset="100%" stop-opacity="0" />
        </radialGradient>
        <radialGradient id=${c} cx="50%" cy="50%" r="50%">
          <stop class="mv-hf-stop-extract" offset="0%" stop-opacity="0.52" />
          <stop class="mv-hf-stop-extract" offset="55%" stop-opacity="0.15" />
          <stop class="mv-hf-stop-extract" offset="100%" stop-opacity="0" />
        </radialGradient>

        <linearGradient id=${f} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop class="mv-hf-stop-supply" offset="0%" />
          <stop class="mv-hf-stop-mid" offset="50%" />
          <stop class="mv-hf-stop-extract" offset="100%" />
        </linearGradient>

        <linearGradient id=${p} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop class="mv-hf-stop-tree-a" offset="0%" />
          <stop class="mv-hf-stop-tree-b" offset="100%" />
        </linearGradient>

        <linearGradient id=${h} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0" />
          <stop offset="28%" stop-color="#ffffff" stop-opacity="0" />
          <stop offset="46%" stop-color="#ffffff" stop-opacity="0.28" />
          <stop offset="66%" stop-color="#ffffff" stop-opacity="0.92" />
          <stop offset="88%" stop-color="#ffffff" stop-opacity="1" />
          <stop offset="95%" stop-color="#ffffff" stop-opacity="0.55" />
          <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
        </linearGradient>
        <mask id=${b}>
          <rect x="6" y="0" width="177" height="132" fill=${`url(#${h})`} />
        </mask>

        <linearGradient id=${y} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0" />
          <stop offset="5%" stop-color="#ffffff" stop-opacity="0.55" />
          <stop offset="12%" stop-color="#ffffff" stop-opacity="1" />
          <stop offset="34%" stop-color="#ffffff" stop-opacity="0.92" />
          <stop offset="54%" stop-color="#ffffff" stop-opacity="0.28" />
          <stop offset="72%" stop-color="#ffffff" stop-opacity="0" />
          <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
        </linearGradient>
        <mask id=${E}>
          <rect x="237" y="0" width="177" height="132" fill=${`url(#${y})`} />
        </mask>

        <filter id=${g} x="-12%" y="-30%" width="124%" height="160%">
          <feGaussianBlur stdDeviation="2.5" />
        </filter>
      </defs>

      <g class="mv-hf-sky-dark">
        <path d="M294 16 A8.5 8.5 0 1 0 304 26 A6.8 6.8 0 1 1 294 16 Z" opacity="0.65" />
        <circle cx="314" cy="17" r="1.15" opacity="0.55" />
        <circle cx="282" cy="13" r="0.9" opacity="0.42" />
        <circle cx="308" cy="29" r="0.8" opacity="0.38" />
      </g>
      <g class="mv-hf-sky-light">
        <circle cx="298" cy="21" r="6.5" opacity="0.5" />
        <circle cx="298" cy="21" r="11.5" opacity="0.16" />
      </g>

      <g>
        <ellipse class="mv-hf-shadow" cx="290" cy="88" rx="13" ry="4.5" opacity="0.7" />
        <path class="mv-hf-tree-trunk" d="M290 88 L290 67" stroke-width="2.2" />
        <path class="mv-hf-tree-trunk" d="M290 76 L294 72" stroke-width="1.2" opacity="0.8" />
        <g
          class="mv-hf-tree-sway"
          style=${`--mv-hf-sway-deg: ${l.deg}; --mv-hf-sway-dur: ${l.dur};`}
        >
          <ellipse
            class="mv-hf-tree-foliage"
            cx="290"
            cy="59"
            rx="11.5"
            ry="15"
            fill=${`url(#${p})`}
            stroke-width="1"
            opacity="0.82"
          />
          <ellipse
            class="mv-hf-tree-foliage"
            cx="295"
            cy="64"
            rx="7.5"
            ry="9.5"
            fill=${`url(#${p})`}
            stroke-width="0.9"
            opacity="0.75"
          />
        </g>
        <ellipse
          class="mv-hf-tree-foliage"
          cx="277"
          cy="86.5"
          rx="5.5"
          ry="3.8"
          fill=${`url(#${p})`}
          stroke-width="0.8"
          opacity="0.72"
        />
      </g>

      <ellipse class="mv-hf-shadow" cx="208" cy="98" rx="64" ry="16" />
      <ellipse
        class="mv-hf-amb-glow"
        cx="176"
        cy="76"
        rx="28"
        ry="20"
        fill=${`url(#${m})`}
        opacity=${r.supplyActive?X:"0"}
      />
      <ellipse
        class="mv-hf-amb-glow"
        cx="242"
        cy="75"
        rx="28"
        ry="20"
        fill=${`url(#${c})`}
        opacity=${r.extractActive?q:"0"}
      />

      ${a?d`
              <g class="mv-hf-wire-back">
                <line x1="154" y1="93" x2="213" y2="73" />
                <line x1="213" y1="73" x2="266" y2="89" />
                <line x1="213" y1="73" x2="213" y2="39" />
              </g>
              <g>
                ${er.map((I,x)=>d`
                    <path
                      class="mv-hf-interior-glow"
                      d=${I}
                      stroke=${`url(#${f})`}
                      stroke-width=${x===1?5.5:4.5}
                      opacity=${x===1?"0.22":"0.18"}
                      filter=${`url(#${g})`}
                    />
                    <path
                      class="mv-hf-flow-line is-interior"
                      data-mv-flow-stream="interior"
                      data-mv-flow-strand=${String(x)}
                      d=${I}
                      stroke=${`url(#${f})`}
                      stroke-width=${x===1?2.2:1.8}
                      stroke-dasharray=${x===1?"22 18":"18 22"}
                    />
                  `)}
              </g>
            `:k}

      <polygon
        class="mv-hf-face-left"
        points="154,57 180,34 206,68 206,108 154,92"
        fill=${`url(#${s})`}
      />
      <polygon
        class="mv-hf-face-right"
        points="206,68 266,49 266,88 206,108"
        fill=${`url(#${n})`}
      />
      <polygon
        class="mv-hf-face-roof"
        points="180,32 239,20 270,48 207,68"
        fill=${`url(#${i})`}
      />
      <polyline class="mv-hf-roof-hi" points="149,58 180,32 207,68" />

      <polygon class="mv-hf-vent-recess" points="169,65 184,69.8 184,88.2 169,83.4" />
      <polygon
        class="mv-hf-recess-glow is-supply"
        points="169,65 184,69.8 184,88.2 169,83.4"
        opacity=${r.supplyActive?Y:"0"}
      />
      <polygon class="mv-hf-vent-recess" points="234,68.8 250,63.5 250,81.8 234,87.1" />
      <polygon
        class="mv-hf-recess-glow is-extract"
        points="234,68.8 250,63.5 250,81.8 234,87.1"
        opacity=${r.extractActive?J:"0"}
      />

      ${N({stream:"supply",paths:rr,maskUrl:`url(#${b})`,blurUrl:`url(#${g})`,active:r.supplyActive,ratio:o,baseStrokeWidth:r.supplyWidth})}
      ${N({stream:"extract",paths:tr,maskUrl:`url(#${E})`,blurUrl:`url(#${g})`,active:r.extractActive,ratio:e,baseStrokeWidth:r.extractWidth})}

      <g class="mv-hf-vent is-supply${r.supplyActive?"":" is-idle"}">
        <polygon points="169,65 184,69.8 184,88.2 169,83.4" />
        <line x1="171.3" y1="69.8" x2="181.7" y2="73.1" />
        <line x1="171.3" y1="74.5" x2="181.7" y2="77.8" />
        <line x1="171.3" y1="79.2" x2="181.7" y2="82.5" />
      </g>
      <g class="mv-hf-vent is-extract${r.extractActive?"":" is-idle"}">
        <polygon points="234,68.8 250,63.5 250,81.8 234,87.1" />
        <line x1="236.4" y1="72.6" x2="247.6" y2="68.9" />
        <line x1="236.4" y1="77.3" x2="247.6" y2="73.6" />
        <line x1="236.4" y1="82.0" x2="247.6" y2="78.3" />
      </g>
    </svg>
  `}function Ar(r,t){let a=t&&r.direction!=="balanced",o=a?r.direction==="negative"?"dir-negative":"dir-positive":"dir-balanced",e=`inset-inline-start: ${r.markerPct}%;`;return C`
    <div class="mv-hf-bottom-bar" aria-hidden="true">
      <span class="mv-hf-sign">
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
          <line x1="2" y1="5" x2="8" y2="5" />
        </svg>
      </span>
      <span class="mv-balance-track">
        <span class="mv-balance-center"></span>
        <span
          class="mv-balance-fill dir-negative"
          style=${`width: ${r.direction==="negative"?r.fillWidthPct:0}%;`}
        ></span>
        <span
          class="mv-balance-fill dir-positive"
          style=${`width: ${r.direction==="positive"?r.fillWidthPct:0}%;`}
        ></span>
        <span
          class="mv-balance-marker ${o}${a?" is-glow":""}"
          style=${e}
        ></span>
      </span>
      <span class="mv-hf-sign">
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
          <line x1="2" y1="5" x2="8" y2="5" />
          <line x1="5" y1="2" x2="5" y2="8" />
        </svg>
      </span>
    </div>
  `}var sr="meltem_cross_vent_favorites_v1:",U=5,nr=40,B=30,D=100;function j(r){return typeof r=="object"&&r!==null&&!Array.isArray(r)}function F(r){if(typeof r=="string"){let o=r.trim();return o?[o]:[]}if(!Array.isArray(r))return[];let t=new Set,a=[];for(let o of r){if(typeof o!="string")continue;let e=o.trim();!e||t.has(e)||(t.add(e),a.push(e))}return a}function z(r){return typeof r!="string"?"":r.trim().slice(0,nr).trimEnd()}function ir(r){let t=r?.trim()||"default";return`${sr}${t}`}function lr(){try{let r=globalThis.localStorage;if(r&&typeof r.getItem=="function")return r}catch{}return null}function Tr(r){if(!Array.isArray(r))return[];let t=[],a=new Set;for(let o of r){if(!j(o))continue;let e=typeof o.id=="string"?o.id.trim():"",l=z(o.name),i=F(o.supply_rooms),s=new Set(i.map(c=>c.toLowerCase())),n=F(o.extract_rooms).filter(c=>!s.has(c.toLowerCase()));if(!e||a.has(e)||!l||i.length===0||n.length===0)continue;let m=v(o.flow)?Math.min(D,Math.max(1,Math.round(o.flow))):B;if(a.add(e),t.push({id:e,name:l,supply_units:i,extract_units:n,airflow:m,balance_airflow:!0}),t.length>=U)break}return t}function Er(r,t){let a=t===void 0?lr():t;if(!a)return[];let o;try{o=a.getItem(ir(r))}catch{return[]}if(!o)return[];let e;try{e=JSON.parse(o)}catch{return[]}if(!Array.isArray(e))return[];let l=[],i=new Set;for(let s of e){if(!j(s))continue;let n=typeof s.id=="string"?s.id.trim():"",m=z(s.name),c=F(s.supply_units),f=new Set(c.map(y=>y.toLowerCase())),p=F(s.extract_units).filter(y=>!f.has(y.toLowerCase()));if(!n||i.has(n)||!m||c.length===0||p.length===0)continue;let h=v(s.airflow)?Math.min(D,Math.max(1,Math.round(s.airflow))):B,b=typeof s.balance_airflow=="boolean"?s.balance_airflow:!0;if(i.add(n),l.push({id:n,name:m,supply_units:c,extract_units:p,airflow:h,balance_airflow:b}),l.length>=U)break}return l}export{mr as a,dr as b,ur as c,hr as d,yr as e,xr as f,br as g,Sr as h,_r as i,Rr as j,Ar as k,U as l,ir as m,Tr as n,Er as o};
