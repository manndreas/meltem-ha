// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{b as g,c as h}from"./chunk-JPR4MEZX.js";import{b as I,c as A,d,f as x}from"./chunk-NQ2CIAPB.js";import{a as v,i as C}from"./chunk-PJFY7XH3.js";var ee=I`
  :host {
    /* Light theme Iso Glass-Slate palette harmonized with MV_TOKENS (WCAG AA text & icon contrast) */
    --mv-hf-supply: #0284c7;
    --mv-hf-supply-text: #075985;
    --mv-hf-supply-soft: color-mix(in srgb, var(--mv-supply-color) 11%, transparent);
    --mv-hf-supply-border: color-mix(in srgb, var(--mv-supply-color) 32%, transparent);

    --mv-hf-extract: #d9480f;
    --mv-hf-extract-text: #9a3412;
    --mv-hf-extract-soft: color-mix(in srgb, var(--mv-extract-color) 12%, transparent);
    --mv-hf-extract-border: color-mix(in srgb, var(--mv-extract-color) 34%, transparent);

    --mv-hf-balanced-strong: #475569;
    --mv-hf-balanced-soft: color-mix(in srgb, var(--primary-text-color, #212121) 7%, transparent);
    --mv-hf-balanced-border: var(--mv-divider);

    --mv-iso-roof-a: #cbd5e1;
    --mv-iso-roof-b: #dce4ee;
    --mv-iso-wall-left-a: #e7edf5;
    --mv-iso-wall-left-b: #d9e2ec;
    --mv-iso-wall-right-a: #d5dfe9;
    --mv-iso-wall-right-b: #c7d2e0;
    --mv-iso-edge: rgba(15, 23, 42, 0.24);
    --mv-iso-highlight: rgba(15, 23, 42, 0.56);
    --mv-iso-wire-back: rgba(15, 23, 42, 0.2);
    --mv-iso-shadow: rgba(15, 23, 42, 0.12);
    --mv-hf-vent-recess: var(--mv-surface-card);

    --mv-hf-tree-a: #7aa899;
    --mv-hf-tree-b: #5c8a7c;
    --mv-hf-tree-stroke: rgba(15, 23, 42, 0.16);
    --mv-hf-tree-trunk: #8c7b6c;
    --mv-hf-sky-accent: rgba(100, 116, 139, 0.45);
    --mv-hf-sky-sun: #f59e0b;

    /* WCAG 1.4.11 >= 3.0:1 non-text contrast for pressure track, center tick, and fills */
    --mv-hf-track-bg: color-mix(in srgb, var(--primary-text-color, #212121) 11%, var(--mv-surface-tonal));
    --mv-hf-zero-tick: color-mix(in srgb, var(--primary-text-color, #212121) 60%, var(--mv-surface-tonal));
    --mv-hf-bar-supply: #0369a1;
    --mv-hf-bar-extract: #c2410c;
    --mv-hf-sway-deg: 0deg;
    --mv-hf-sway-dur: 6s;
  }

  .is-dark {
    --mv-hf-supply: #38bdf8;
    --mv-hf-supply-text: #38bdf8;
    --mv-hf-supply-soft: rgba(56, 189, 248, 0.13);
    --mv-hf-supply-border: rgba(56, 189, 248, 0.34);

    --mv-hf-extract: #fb923c;
    --mv-hf-extract-text: #fb923c;
    --mv-hf-extract-soft: rgba(251, 146, 60, 0.13);
    --mv-hf-extract-border: rgba(251, 146, 60, 0.35);

    --mv-hf-balanced-strong: #cbd5e1;
    --mv-hf-balanced-soft: rgba(148, 163, 184, 0.12);
    --mv-hf-balanced-border: rgba(148, 163, 184, 0.24);

    --mv-iso-roof-a: #363e4a;
    --mv-iso-roof-b: #252b34;
    --mv-iso-wall-left-a: #29303a;
    --mv-iso-wall-left-b: #20252d;
    --mv-iso-wall-right-a: #21262e;
    --mv-iso-wall-right-b: #191d24;
    --mv-iso-edge: rgba(255, 255, 255, 0.25);
    --mv-iso-highlight: rgba(255, 255, 255, 0.62);
    --mv-iso-wire-back: rgba(255, 255, 255, 0.18);
    --mv-iso-shadow: rgba(0, 0, 0, 0.36);
    --mv-hf-vent-recess: #111418;

    --mv-hf-tree-a: #3b5e58;
    --mv-hf-tree-b: #28423e;
    --mv-hf-tree-stroke: rgba(134, 214, 196, 0.28);
    --mv-hf-tree-trunk: #5b534b;
    --mv-hf-sky-accent: rgba(203, 213, 225, 0.5);
    --mv-hf-sky-sun: #fbbf24;

    --mv-hf-track-bg: rgba(255, 255, 255, 0.1);
    --mv-hf-zero-tick: rgba(255, 255, 255, 0.56);
    --mv-hf-bar-supply: #38bdf8;
    --mv-hf-bar-extract: #fb923c;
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
`;var S=80,_=40,w=2,E=2.5,M=1.7,k=2,O=100,G=140,z=4;function $(e){return v(e)&&e>0?e:null}function K(e,t){let r=$(e),o=$(t);return r!==null&&o!==null?Math.min(r,o):r??o??O}function oe(e,t){if(!v(e)||e<=0)return 0;let r=$(t)??O;return Math.min(1,e/r)}function H(e){let t=v(e)&&e>0?Math.min(1,e):0;return t<=0?{deg:"0deg",dur:"6s"}:{deg:`${(.8+t*3).toFixed(2)}deg`,dur:`${(5.2-t*2.8).toFixed(2)}s`}}function se(e,t=G){if(!v(e))return{known:!1,direction:"balanced",fillStartPct:50,fillWidthPct:0,markerPct:50};let r=Math.round(e);if(r===0)return{known:!0,direction:"balanced",fillStartPct:50,fillWidthPct:0,markerPct:50};let o=$(t)??G,a=Math.min(1,Math.abs(r)/o)*50,n=Math.round(Math.max(z,a)*10)/10;if(r<0){let s=Math.round((50-n)*10)/10;return{known:!0,direction:"negative",fillStartPct:s,fillWidthPct:n,markerPct:s}}return{known:!0,direction:"positive",fillStartPct:50,fillWidthPct:n,markerPct:Math.round((50+n)*10)/10}}function ie(e){if(!e.active)return{supplyRate:0,extractRate:0,interiorRate:0};let t=g(e.supplyFlow,e.supplyMax),r=g(e.extractFlow,e.extractMax),o=K(e.supplyMax,e.extractMax),a=t>0&&r>0?g(Math.min(e.supplyFlow,e.extractFlow),o):0;return{supplyRate:t,extractRate:r,interiorRate:a}}function ne(e,t,r){return!r||!v(e)||!v(t)?{supplyWidth:w,extractWidth:w}:e>t?{supplyWidth:E,extractWidth:M}:t>e?{supplyWidth:M,extractWidth:E}:{supplyWidth:w,extractWidth:w}}function le(e,t,r,o){let a=[];for(let i of e){let c=i.name.trim();if(!c)continue;let m=v(i.supply_air_flow)?Math.round(i.supply_air_flow):null,f=v(i.extract_air_flow)?Math.round(i.extract_air_flow):null,p=m!==null&&m>0&&i.extract_air_flow===0,y=f!==null&&f>0&&i.supply_air_flow===0;t==="supply"&&p?a.push({name:c,flow:m}):t==="extract"&&y&&a.push({name:c,flow:f})}if(a.length>0){let i=C(o);a.sort((f,p)=>p.flow-f.flow||f.name.localeCompare(p.name,i));let c=a.slice(0,k).map(f=>`${f.name} ${f.flow}`).join(" \xB7 "),m=a.length-k;return m>0?`${c} +${m}`:c}let n=r.map(i=>i.trim()).filter(i=>i.length>0);if(n.length===0)return null;let s=n.slice(0,k).join(" \xB7 "),l=n.length-k;return l>0?`${s} +${l}`:s}function ce(e,t){let r=v(e)?e:0,o=v(t)?t:0,a=Math.round(r-o);return a===0?{delta:0,deltaText:"0",kind:"balanced"}:a>0?{delta:a,deltaText:`+${a}`,kind:"overpressure"}:{delta:a,deltaText:`\u2212${Math.abs(a)}`,kind:"underpressure"}}var q=["M 10 52 C 52 48, 88 61, 128 66 C 150 69, 164 71, 181 72","M 10 71 C 54 76, 92 67, 130 73 C 151 76, 165 75.5, 181 76.5","M 10 90 C 52 94, 90 80, 128 80.5 C 150 81, 164 81, 181 81"],X=["M239 71 C 258 69, 272 67, 294 64 C 334 59, 370 48, 410 52","M239 75.5 C 258 75, 272 76, 294 73 C 334 67, 370 76, 410 71","M239 80 C 258 80.5, 272 82, 294 82 C 334 82, 370 94, 410 89"],Y=["M178 70 C 198 66, 218 65, 240 69","M178 76 C 198 73, 218 73, 240 75","M178 82 C 198 81, 218 81, 240 81"],Z=[h(S,1400,0),h(S,1400,-260),h(S,1400,-520)],J=[h(_,1050,0),h(_,1050,-180),h(_,1050,-360)],B=0;function de(){return B+=1,B}function he(e,t,r){let o=new Set;if(e)for(let a of e.querySelectorAll(".mv-hf-flow-line[data-mv-flow-stream]")){let n=a.dataset.mvFlowStream,s=Number(a.dataset.mvFlowStrand??"0"),l=Number.isInteger(s)&&s>=0&&s<3?s:0,i=n==="supply"?r.supplyRate:n==="extract"?r.extractRate:n==="interior"?r.interiorRate:0,c=n==="interior"?J[l]:Z[l];if(o.add(a),t.sync(a,i,c),typeof a.getAnimations=="function")for(let m of a.getAnimations())m.finished?.catch?.(()=>{})}t.prune(o)}function R(e){return Number.isFinite(e)&&e>0?Math.min(1,e):0}function D(e){let t=e.stream==="supply"?"is-supply":"is-extract",r=e.active?R(e.ratio):0,o=(.45+r*.55).toFixed(2),a=(.42+r*.58).toFixed(2),n=e.baseStrokeWidth/2;return d`
    <g mask=${e.maskUrl}>
      ${e.active?d`
              <g class="mv-hf-ribbon ${t}" filter=${e.blurUrl} opacity=${o}>
                ${e.paths.map((s,l)=>d`
                    <path
                      d=${s}
                      stroke-width=${l===1?6.5:5.5}
                      opacity=${l===1?"0.28":"0.22"}
                    />
                  `)}
              </g>
            `:x}
      <g class="mv-hf-guide ${t}${e.active?"":" is-idle"}">
        ${e.paths.map((s,l)=>d`
            <path
              d=${s}
              stroke-width=${l===1?1.35:1.15}
              opacity=${l===1?"0.30":"0.24"}
            />
          `)}
      </g>
      ${e.active?d`
              <g>
                ${e.paths.map((s,l)=>{let c=((l===1?2.2+r*.8:1.7+r*.6)*n).toFixed(2);return d`
                    <path
                      class="mv-hf-flow-line ${t}"
                      data-mv-flow-stream=${e.stream}
                      data-mv-flow-strand=${String(l)}
                      d=${s}
                      opacity=${a}
                      stroke-width=${c}
                      stroke-dasharray=${l===1?"40 40":"34 46"}
                    />
                  `})}
              </g>
            `:x}
    </g>
  `}function ue(e){let t=e.uid,r=(e.variant==="cross_vent"||e.crossVent)&&e.interiorActive,o=e.supplyActive?R(e.supplyRatio):0,a=e.extractActive?R(e.extractRatio):0,n=H(a),s=`mv-hf-roof-${t}`,l=`mv-hf-left-${t}`,i=`mv-hf-right-${t}`,c=`mv-hf-glows-${t}`,m=`mv-hf-glowe-${t}`,f=`mv-hf-cv-${t}`,p=`mv-hf-tree-${t}`,y=`mv-hf-masks-g-${t}`,F=`mv-hf-masks-${t}`,P=`mv-hf-maske-g-${t}`,T=`mv-hf-maske-${t}`,b=`mv-hf-blur-${t}`,L=["mv-hf-svg",e.dark?"is-dark":"",e.variant==="cross_vent"?"is-cross-vent-variant":"is-overview-variant",r?"is-xray":"",e.unbalanced?"is-unbalanced":"",e.paused?"is-paused":""].filter(Boolean).join(" "),U=(.16+o*.65).toFixed(2),N=(.16+a*.65).toFixed(2),V=(.12+o*.42).toFixed(2),j=(.12+a*.42).toFixed(2);return A`
    <svg class=${L} viewBox="0 0 420 132" direction="ltr" aria-hidden="true">
      <defs>
        <linearGradient id=${s} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop class="mv-hf-stop-roof-a" offset="0%" />
          <stop class="mv-hf-stop-roof-b" offset="100%" />
        </linearGradient>
        <linearGradient id=${l} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop class="mv-hf-stop-left-a" offset="0%" />
          <stop class="mv-hf-stop-left-b" offset="100%" />
        </linearGradient>
        <linearGradient id=${i} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop class="mv-hf-stop-right-a" offset="0%" />
          <stop class="mv-hf-stop-right-b" offset="100%" />
        </linearGradient>

        <radialGradient id=${c} cx="50%" cy="50%" r="50%">
          <stop class="mv-hf-stop-supply" offset="0%" stop-opacity="0.52" />
          <stop class="mv-hf-stop-supply" offset="55%" stop-opacity="0.15" />
          <stop class="mv-hf-stop-supply" offset="100%" stop-opacity="0" />
        </radialGradient>
        <radialGradient id=${m} cx="50%" cy="50%" r="50%">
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

        <linearGradient id=${y} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0" />
          <stop offset="28%" stop-color="#ffffff" stop-opacity="0" />
          <stop offset="46%" stop-color="#ffffff" stop-opacity="0.28" />
          <stop offset="66%" stop-color="#ffffff" stop-opacity="0.92" />
          <stop offset="88%" stop-color="#ffffff" stop-opacity="1" />
          <stop offset="95%" stop-color="#ffffff" stop-opacity="0.55" />
          <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
        </linearGradient>
        <mask id=${F}>
          <rect x="6" y="0" width="177" height="132" fill=${`url(#${y})`} />
        </mask>

        <linearGradient id=${P} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0" />
          <stop offset="5%" stop-color="#ffffff" stop-opacity="0.55" />
          <stop offset="12%" stop-color="#ffffff" stop-opacity="1" />
          <stop offset="34%" stop-color="#ffffff" stop-opacity="0.92" />
          <stop offset="54%" stop-color="#ffffff" stop-opacity="0.28" />
          <stop offset="72%" stop-color="#ffffff" stop-opacity="0" />
          <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
        </linearGradient>
        <mask id=${T}>
          <rect x="237" y="0" width="177" height="132" fill=${`url(#${P})`} />
        </mask>

        <filter id=${b} x="-12%" y="-30%" width="124%" height="160%">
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
          style=${`--mv-hf-sway-deg: ${n.deg}; --mv-hf-sway-dur: ${n.dur};`}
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
        fill=${`url(#${c})`}
        opacity=${e.supplyActive?U:"0"}
      />
      <ellipse
        class="mv-hf-amb-glow"
        cx="242"
        cy="75"
        rx="28"
        ry="20"
        fill=${`url(#${m})`}
        opacity=${e.extractActive?N:"0"}
      />

      ${r?d`
              <g class="mv-hf-wire-back">
                <line x1="154" y1="93" x2="213" y2="73" />
                <line x1="213" y1="73" x2="266" y2="89" />
                <line x1="213" y1="73" x2="213" y2="39" />
              </g>
              <g>
                ${Y.map((W,u)=>d`
                    <path
                      class="mv-hf-interior-glow"
                      d=${W}
                      stroke=${`url(#${f})`}
                      stroke-width=${u===1?5.5:4.5}
                      opacity=${u===1?"0.22":"0.18"}
                      filter=${`url(#${b})`}
                    />
                    <path
                      class="mv-hf-flow-line is-interior"
                      data-mv-flow-stream="interior"
                      data-mv-flow-strand=${String(u)}
                      d=${W}
                      stroke=${`url(#${f})`}
                      stroke-width=${u===1?2.2:1.8}
                      stroke-dasharray=${u===1?"22 18":"18 22"}
                    />
                  `)}
              </g>
            `:x}

      <polygon
        class="mv-hf-face-left"
        points="154,57 180,34 206,68 206,108 154,92"
        fill=${`url(#${l})`}
      />
      <polygon
        class="mv-hf-face-right"
        points="206,68 266,49 266,88 206,108"
        fill=${`url(#${i})`}
      />
      <polygon
        class="mv-hf-face-roof"
        points="180,32 239,20 270,48 207,68"
        fill=${`url(#${s})`}
      />
      <polyline class="mv-hf-roof-hi" points="149,58 180,32 207,68" />

      <polygon class="mv-hf-vent-recess" points="169,65 184,69.8 184,88.2 169,83.4" />
      <polygon
        class="mv-hf-recess-glow is-supply"
        points="169,65 184,69.8 184,88.2 169,83.4"
        opacity=${e.supplyActive?V:"0"}
      />
      <polygon class="mv-hf-vent-recess" points="234,68.8 250,63.5 250,81.8 234,87.1" />
      <polygon
        class="mv-hf-recess-glow is-extract"
        points="234,68.8 250,63.5 250,81.8 234,87.1"
        opacity=${e.extractActive?j:"0"}
      />

      ${D({stream:"supply",paths:q,maskUrl:`url(#${F})`,blurUrl:`url(#${b})`,active:e.supplyActive,ratio:o,baseStrokeWidth:e.supplyWidth})}
      ${D({stream:"extract",paths:X,maskUrl:`url(#${T})`,blurUrl:`url(#${b})`,active:e.extractActive,ratio:a,baseStrokeWidth:e.extractWidth})}

      <g class="mv-hf-vent is-supply${e.supplyActive?"":" is-idle"}">
        <polygon points="169,65 184,69.8 184,88.2 169,83.4" />
        <line x1="171.3" y1="69.8" x2="181.7" y2="73.1" />
        <line x1="171.3" y1="74.5" x2="181.7" y2="77.8" />
        <line x1="171.3" y1="79.2" x2="181.7" y2="82.5" />
      </g>
      <g class="mv-hf-vent is-extract${e.extractActive?"":" is-idle"}">
        <polygon points="234,68.8 250,63.5 250,81.8 234,87.1" />
        <line x1="236.4" y1="72.6" x2="247.6" y2="68.9" />
        <line x1="236.4" y1="77.3" x2="247.6" y2="73.6" />
        <line x1="236.4" y1="82.0" x2="247.6" y2="78.3" />
      </g>
    </svg>
  `}function ye(e,t){let r=t&&e.direction!=="balanced",o=r?e.direction==="negative"?"dir-negative":"dir-positive":"dir-balanced",a=`inset-inline-start: ${e.markerPct}%;`;return A`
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
          style=${`width: ${e.direction==="negative"?e.fillWidthPct:0}%;`}
        ></span>
        <span
          class="mv-balance-fill dir-positive"
          style=${`width: ${e.direction==="positive"?e.fillWidthPct:0}%;`}
        ></span>
        <span
          class="mv-balance-marker ${o}${r?" is-glow":""}"
          style=${a}
        ></span>
      </span>
      <span class="mv-hf-sign">
        <svg width="10" height="10" viewBox="0 0 10 10" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
          <line x1="2" y1="5" x2="8" y2="5" />
          <line x1="5" y1="2" x2="5" y2="8" />
        </svg>
      </span>
    </div>
  `}export{ee as a,oe as b,se as c,ie as d,ne as e,le as f,ce as g,de as h,he as i,ue as j,ye as k};
