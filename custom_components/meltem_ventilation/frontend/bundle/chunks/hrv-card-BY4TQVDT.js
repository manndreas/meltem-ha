// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import"./chunk-LX7FP3Q6.js";import{C as oe,E as $,F as E,H as se,J as le,K as ce,L as M,M as ue,a as Y,b as o,c as k,e as c,g as Z,i as q,l as X,m as J,n as ee,q as re,r as te,s as ie,u as ae,v as F,x as ne}from"./chunk-WXXE6WWC.js";import"./chunk-LABZDZA5.js";import{c as m,g as x,i as Q,j as T,k as V,m as B,n as j,p as w}from"./chunk-NDTPOFRI.js";var D={en:{unsupported:"Heat recovery telemetry is available on -F, -FC, and O/VOC-AUL units with temperature sensors.",side_outside:"Outside",core_sub_spread_small:"\u0394T < 2 \xB0C",core_sub_stopped:"Standby",state_supply_only:"Supply only",state_extract_only:"Extract only",state_stopped:"Fans stopped",frost_active:"Frost protection active \u2014 supply airflow reduced or paused.",kpi_vs_room:"vs. room {delta}",kpi_dehumidify:"Dehumidification",dehumidify_yes:"Possible",dehumidify_no:"Not possible",dehumidify_drier:"{delta} g/m\xB3 drier",dehumidify_moister:"{delta} g/m\xB3 moister",dehumidify_equal:"Same moisture",kpi_recovery_power:"Recovered heat",status_ok:"Sensible heat recovery efficiency calculated from live temperatures and airflow.",status_fans_stopped:"Efficiency is unavailable while supply or extract fan is stopped.",status_missing:"Waiting for fresh temperature and airflow readings.",status_unavailable:"Unit is currently unavailable.",show_in_chart:"Show {unit} in climate history",aria_temp_gain_open:"{label}: {value} \u2014 open {entity} details",aria_schematic:"Heat exchanger schematic: outdoor {outdoor} to supply {supply}, extract {extract} to exhaust {exhaust}, heat recovery {hrv}."},de:{unsupported:"W\xE4rmer\xFCckgewinnungs-Werte stehen auf -F-, -FC- und O/VOC-AUL-Ger\xE4ten mit Temperatursensoren zur Verf\xFCgung.",side_outside:"Au\xDFen",core_sub_spread_small:"\u0394T < 2\xA0\xB0C",core_sub_stopped:"Aus",state_supply_only:"Nur Zuluft",state_extract_only:"Nur Abluft",state_stopped:"L\xFCfter aus",frost_active:"Frostschutz aktiv \u2013 Zuluftstrom reduziert oder pausiert.",kpi_vs_room:"zur Raumluft {delta}",kpi_dehumidify:"Entfeuchtung",dehumidify_yes:"M\xF6glich",dehumidify_no:"Nicht m\xF6glich",dehumidify_drier:"{delta}\xA0g/m\xB3 trockener",dehumidify_moister:"{delta}\xA0g/m\xB3 feuchter",dehumidify_equal:"Gleiche Feuchte",kpi_recovery_power:"R\xFCckgewonnene W\xE4rme",status_ok:"Sensibler WRG-Wirkungsgrad aus aktuellen Temperaturen und Luftstr\xF6men berechnet.",status_fans_stopped:"Wirkungsgrad ist nicht verf\xFCgbar, solange Zu- oder Abluftl\xFCfter stehen.",status_missing:"Warte auf aktuelle Temperatur- und Luftstromwerte.",status_unavailable:"Ger\xE4t ist derzeit nicht verf\xFCgbar.",show_in_chart:"{unit} im Klimaverlauf anzeigen",aria_temp_gain_open:"{label}: {value} \u2013 Details zu {entity} \xF6ffnen",aria_schematic:"W\xE4rmetauscher-Schema: Au\xDFenluft {outdoor} zu Zuluft {supply}, Abluft {extract} zu Fortluft {exhaust}, W\xE4rmer\xFCckgewinnung {hrv}."}};var z=[2.8,2.3,1.8,1.3,.8];function C(t){return t.available?t.level_source==="pending"?{supply:t.supply_level??t.supply_measured,extract:t.extract_level??t.extract_measured}:{supply:t.supply_measured,extract:t.extract_measured}:{supply:null,extract:null}}function P(t){if(!t.available)return"unavailable";let{supply:n,extract:e}=C(t);if(n===null&&e===null)return"unavailable";let r=n??0,a=e??0;return r<=0&&a<=0?"stopped":r>0&&a<=0?"supply_only":a>0&&r<=0?"extract_only":r===a?"balanced":"unbalanced"}function me(t,n,e,r=null,a=""){switch(t){case"balanced":{let i=r!==null&&Number.isFinite(r)&&r>0&&a?` \xB7 ${r}\xA0${a}`:"";return{label:`${e.balanced}${i}`,tone:"ok",icon:"mdi:scale-balance"}}case"unbalanced":return{label:e.mode_unbalanced,tone:"info",icon:"mdi:scale-unbalanced"};case"supply_only":return{label:n.state_supply_only,tone:"info",icon:"mdi:arrow-right-circle-outline"};case"extract_only":return{label:n.state_extract_only,tone:"warn",icon:"mdi:arrow-left-circle-outline"};case"stopped":return{label:n.state_stopped,tone:"neutral",icon:"mdi:fan-off"};case"unavailable":return{label:e.unavailable,tone:"error",icon:"mdi:lan-disconnect"}}}function G(t,n){if(t===null||!Number.isFinite(t)||t<=0)return null;let e=Number.isFinite(n)&&n>0?n:100,r=Math.min(1,Math.max(0,t/e)),a=Math.min(z.length-1,Math.max(0,Math.floor(r*(z.length-1)+.5)));return z[a]}function de(t){if(!t.available)return null;let{supply:n}=C(t);return n===null||!Number.isFinite(n)||n<=0||typeof t.supply_air_temperature!="number"||!Number.isFinite(t.supply_air_temperature)||typeof t.outdoor_air_temperature!="number"||!Number.isFinite(t.outdoor_air_temperature)?null:Math.round((t.supply_air_temperature-t.outdoor_air_temperature)*10)/10}function pe(t){if(!t.available)return null;let{supply:n}=C(t);return n===null||!Number.isFinite(n)||n<=0||typeof t.supply_air_temperature!="number"||!Number.isFinite(t.supply_air_temperature)||typeof t.extract_air_temperature!="number"||!Number.isFinite(t.extract_air_temperature)?null:Math.round((t.supply_air_temperature-t.extract_air_temperature)*10)/10}function ve(t){return!t.available||typeof t.absolute_humidity_supply_air!="number"||!Number.isFinite(t.absolute_humidity_supply_air)||typeof t.absolute_humidity_extract_air!="number"||!Number.isFinite(t.absolute_humidity_extract_air)?null:Math.round((t.absolute_humidity_supply_air-t.absolute_humidity_extract_air)*10)/10}function he(t){if(!t.available)return"red";if(t.frost_protection_active===!0)return"blue";let n=P(t);return n==="stopped"||n==="unavailable"?"grey":n==="supply_only"||n==="extract_only"?"blue":"green"}function ye(t,n,e,r=!0){if(!r)return n.status_unavailable;switch(t){case"ok":return n.status_ok;case"fans_stopped":return n.status_fans_stopped;case"temperature_spread_too_small":return e.hrv_spread_small;default:return n.status_missing}}function _e(t,n,e=!0){return e?t==="temperature_spread_too_small"?n.core_sub_spread_small:t==="fans_stopped"?n.core_sub_stopped:"":""}function H(t,n,e="\xB0C"){return V(t,1,n,e)}function fe(t,n,e){return Number.isFinite(t)?t<-.05?n.dehumidify_drier.replaceAll("{delta}",m(Math.abs(t),1,e)):t>.05?n.dehumidify_moister.replaceAll("{delta}",m(Math.abs(t),1,e)):n.dehumidify_equal:""}function ge(t,n,e,r="\xB0C"){let a=s=>T(s,1,e,r),i=typeof t.heat_recovery_efficiency=="number"&&Number.isFinite(t.heat_recovery_efficiency)?x(t.heat_recovery_efficiency,0,e):"\u2014";return n.aria_schematic.replaceAll("{outdoor}",a(t.outdoor_air_temperature)).replaceAll("{supply}",a(t.supply_air_temperature)).replaceAll("{extract}",a(t.extract_air_temperature)).replaceAll("{exhaust}",a(t.exhaust_temperature)).replaceAll("{hrv}",i)}var be=Y`
  :host {
    /* Contrast-safe icon/accent mixes (>= 3:1 graphical contrast in Light & Dark) */
    --hrv-icon-outdoor: color-mix(
      in srgb,
      var(--mv-outdoor-color, #26a69a) 78%,
      var(--primary-text-color, #1f2933)
    );
    --hrv-icon-supply: var(--mv-supply-color, #0288d1);
    --hrv-icon-extract: color-mix(
      in srgb,
      var(--mv-extract-color, #f57c00) 78%,
      var(--primary-text-color, #1f2933)
    );
    --hrv-icon-exhaust: color-mix(
      in srgb,
      var(--mv-exhaust-color, #78909c) 76%,
      var(--primary-text-color, #1f2933)
    );
    --hrv-icon-recovery: color-mix(
      in srgb,
      var(--mv-recovery-color, #10b981) 74%,
      var(--primary-text-color, #1f2933)
    );
  }

  .mv-hrv-unit-pill {
    color: var(--mv-subtle-muted);
    max-width: 165px;
    flex-shrink: 1;
  }

  button.mv-hrv-unit-pill {
    color: var(--primary-text-color);
  }

  button.mv-hrv-unit-pill:hover .mv-drill-icon {
    opacity: 1;
    color: var(--mv-primary-accent);
  }

  .mv-hrv-header-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .mv-hrv-chart-btn {
    width: 28px;
    height: 26px;
    border-radius: var(--mv-radius-pill);
    --mdc-icon-size: 15px;
  }

  /* Keep the alert live region mounted so screen readers observe insertions while taking 0px when empty. */
  .mv-alert-stack.is-empty {
    height: 0;
    overflow: hidden;
    margin-block-end: calc(-1 * var(--mv-stack-gap, 12px));
    pointer-events: none;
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
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--secondary-text-color);
    --mdc-icon-size: 14px;
    padding-inline: 2px;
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
    --mv-stream-icon-color: var(--hrv-icon-outdoor);
  }

  .mv-hrv-node-exhaust {
    grid-area: exhaust;
    --mv-stream-color: var(--mv-exhaust-color);
    --mv-stream-icon-color: var(--hrv-icon-exhaust);
  }

  .mv-hrv-node-extract {
    grid-area: extract;
    --mv-stream-color: var(--mv-extract-color);
    --mv-stream-icon-color: var(--hrv-icon-extract);
  }

  .mv-hrv-node-supply {
    grid-area: supply;
    --mv-stream-color: var(--mv-supply-color);
    --mv-stream-icon-color: var(--hrv-icon-supply);
  }

  :host(:dir(rtl)) .mv-hrv-node-exhaust .mv-hrv-node-head ha-icon {
    transform: scaleX(-1);
  }

  .mv-hrv-node {
    appearance: none;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 3px;
    width: 100%;
    min-width: 0;
    min-height: 76px;
    margin: 0;
    padding: 8px 10px;
    border-radius: var(--mv-radius-m);
    border: 1px solid color-mix(in srgb, var(--mv-stream-color) 36%, var(--mv-divider));
    border-inline-start: 3px solid var(--mv-stream-color);
    background: color-mix(in srgb, var(--mv-stream-color) 9%, var(--mv-surface-subtle));
    color: var(--primary-text-color);
    font-family: inherit;
    text-align: start;
    transition: border-color 0.15s ease, background-color 0.15s ease;
  }

  button.mv-hrv-node {
    cursor: pointer;
  }

  button.mv-hrv-node:hover:not(:disabled) {
    border-color: var(--mv-stream-color);
    background: color-mix(in srgb, var(--mv-stream-color) 16%, var(--mv-surface-subtle));
  }

  button.mv-hrv-node:hover:not(:disabled) .mv-drill-icon,
  button.mv-kpi-tile:hover:not(:disabled) .mv-drill-icon {
    opacity: 1;
    color: var(--mv-primary-accent);
  }

  /* Desaturate container chrome without reducing text opacity so idle labels keep >= 4.5:1 WCAG AA contrast. */
  .mv-hrv-node.is-idle {
    background: var(--mv-surface-subtle);
    border-color: var(--mv-divider);
    border-inline-start-color: color-mix(in srgb, var(--mv-stream-color) 42%, var(--mv-divider));
  }

  .mv-hrv-node.is-idle .mv-hrv-node-head ha-icon {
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
    --mdc-icon-size: 14px;
    min-width: 0;
  }

  .mv-hrv-node-head-main {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
  }

  .mv-hrv-node-head-main ha-icon {
    color: var(--mv-stream-icon-color, var(--mv-stream-color));
    flex-shrink: 0;
  }

  .mv-hrv-node .mv-drill-icon,
  .mv-hrv-kpis .mv-drill-icon {
    opacity: 0.45;
  }

  .mv-hrv-node-temp {
    font-size: var(--mv-font-l);
    font-weight: 700;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color);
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
    opacity: 0.65;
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

  /* Mirror flow paths & arrowheads horizontally in RTL so streams align with flipped CSS Grid columns. */
  :host(:dir(rtl)) .mv-hrv-svg {
    transform: scaleX(-1);
  }

  .mv-hrv-box {
    fill: var(--mv-surface-subtle);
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
    opacity: 0.16;
    stroke-dasharray: 4 6;
  }

  .mv-hrv-arrow {
    fill: none;
    stroke-width: 2.6;
    stroke-linecap: round;
    stroke-linejoin: round;
    opacity: 0.92;
  }

  .mv-hrv-arrow.is-entry {
    stroke-width: 2;
    opacity: 0.72;
  }

  .mv-hrv-arrow.is-extract {
    stroke: color-mix(in srgb, var(--primary-text-color) 42%, var(--mv-exhaust-color, #78909c));
  }

  .mv-hrv-arrow.is-extract.is-entry {
    stroke: var(--hrv-icon-extract);
  }

  .mv-hrv-arrow.is-supply {
    stroke: var(--mv-supply-color, #0288d1);
  }

  .mv-hrv-arrow.is-supply.is-entry {
    stroke: var(--hrv-icon-outdoor);
  }

  .mv-hrv-arrow.is-idle {
    opacity: 0.32;
  }

  .mv-hrv-stream-flow {
    fill: none;
    stroke-width: 3.4;
    stroke-linecap: round;
    stroke-dasharray: 8 12;
    animation: mv-hrv-flow var(--mv-flow-dur, 2s) linear infinite;
  }

  .mv-hrv-svg.is-paused .mv-hrv-stream-flow {
    animation-play-state: paused;
  }

  @keyframes mv-hrv-flow {
    from {
      stroke-dashoffset: 20;
    }
    to {
      stroke-dashoffset: 0;
    }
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
    pointer-events: auto;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    /* >= 8px gap guarantees 0px overlap between core button and <mv-tooltip>'s 7px hit halo. */
    gap: 8px;
    min-width: 54px;
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-border-strong);
    background: var(--mv-surface-card);
    box-shadow: 0 2px 6px rgba(0, 0, 0, 0.14);
    font-variant-numeric: tabular-nums;
    transition: border-color 0.15s ease, background-color 0.15s ease;
  }

  .mv-hrv-core-badge.has-tip {
    padding-inline-end: 8px;
  }

  .mv-hrv-core-badge.is-good {
    border-color: color-mix(in srgb, var(--mv-recovery-color) 55%, transparent);
  }

  .mv-hrv-core-badge:has(.mv-hrv-core-btn:hover:not(:disabled)) {
    border-color: var(--primary-color, #03a9f4);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 7%, var(--mv-surface-card));
  }

  .mv-hrv-core-btn {
    appearance: none;
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 0;
    min-width: 48px;
    min-height: 36px;
    padding: 4px 10px;
    border-radius: calc(var(--mv-radius-m) - 1px);
    border: none;
    background: transparent;
    color: var(--primary-text-color);
    font-family: inherit;
    line-height: 1.1;
    cursor: pointer;
  }

  .mv-hrv-core-badge.has-tip .mv-hrv-core-btn {
    padding-inline-end: 2px;
  }

  .mv-hrv-core-btn:disabled {
    cursor: default;
  }

  .mv-hrv-core-label {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--secondary-text-color);
    line-height: 1.1;
  }

  .mv-hrv-core-val {
    font-size: var(--mv-font-m);
    font-weight: 700;
    color: var(--primary-text-color);
    line-height: 1.2;
  }

  .mv-hrv-core-sub {
    font-size: var(--mv-font-xs);
    font-weight: 500;
    color: var(--secondary-text-color);
    line-height: 1.15;
    white-space: nowrap;
  }

  .mv-kpi-tile.is-dehum-yes {
    border-color: color-mix(in srgb, var(--mv-recovery-color) 42%, var(--mv-divider));
    background: color-mix(in srgb, var(--mv-recovery-color) 8%, var(--mv-surface-subtle));
  }

  .mv-kpi-tile.is-dehum-yes .mv-hrv-kpi-head-main ha-icon {
    color: var(--hrv-icon-recovery);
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

  .mv-hrv-kpi-tile-wrap .mv-kpi-tile.has-tip .mv-hrv-kpi-head {
    padding-inline-end: 24px;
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
    flex-shrink: 0;
  }

  .mv-hrv-kpi-tile-wrap {
    position: relative;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .mv-hrv-kpi-tile-wrap > .mv-kpi-tile {
    flex: 1 1 auto;
    width: 100%;
  }

  .mv-hrv-kpi-tip {
    position: absolute;
    inset-block-start: 7px;
    inset-inline-end: 8px;
    z-index: 2;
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
      padding-top: 22px;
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
      gap: 8px;
    }

    .mv-hrv-svg {
      width: 100%;
      max-height: 96px;
    }
  }

  @container (max-width: 370px) {
    .mv-hrv-kpis {
      --mv-kpi-cols: 1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-hrv-stream-flow {
      animation: none;
    }

    .mv-hrv-node,
    .mv-hrv-core-badge {
      transition: none;
    }
  }
`;var Ae=0,xe={wide:{viewBox:"0 0 180 132",supplyGrad:{x1:"0%",y1:"0%",x2:"100%",y2:"100%"},extractGrad:{x1:"100%",y1:"0%",x2:"0%",y2:"100%"},boxPath:"M 66 18 L 114 18 Q 120 18 123.3 23 L 148.7 61 Q 152 66 148.7 71 L 123.3 109 Q 120 114 114 114 L 66 114 Q 60 114 56.7 109 L 31.3 71 Q 28 66 31.3 61 L 56.7 23 Q 60 18 66 18 Z",fins:[{x1:59,y1:28,x2:121,y2:28},{x1:54,y1:36,x2:126,y2:36},{x1:54,y1:96,x2:126,y2:96},{x1:59,y1:104,x2:121,y2:104}],ports:[{x1:43.5,y1:42.8,x2:50.7,y2:32},{x1:129.3,y1:32,x2:136.5,y2:42.8},{x1:43.5,y1:89.2,x2:50.7,y2:100},{x1:129.3,y1:100,x2:136.5,y2:89.2}],extractPath:"M 174 26 L 164 26 Q 150 26 138.4 33.8 L 41.6 98.2 Q 30 106 16 106 L 9 106",extractEntryArrow:"M 169 22.5 L 163.5 26 L 169 29.5",extractArrow:"M 15.5 100.5 L 6.5 106 L 15.5 111.5",supplyPath:"M 6 26 L 16 26 Q 30 26 41.6 33.8 L 138.4 98.2 Q 150 106 164 106 L 171 106",supplyEntryArrow:"M 11 22.5 L 16.5 26 L 11 29.5",supplyArrow:"M 164.5 100.5 L 173.5 106 L 164.5 111.5"},narrow:{viewBox:"0 0 260 96",supplyGrad:{x1:"20%",y1:"0%",x2:"80%",y2:"100%"},extractGrad:{x1:"80%",y1:"0%",x2:"20%",y2:"100%"},boxPath:"M 102 12 L 158 12 Q 164 12 167.5 16.9 L 186.5 43.1 Q 190 48 186.5 52.9 L 167.5 79.1 Q 164 84 158 84 L 102 84 Q 96 84 92.5 79.1 L 73.5 52.9 Q 70 48 73.5 43.1 L 92.5 16.9 Q 96 12 102 12 Z",fins:[{x1:97,y1:21,x2:163,y2:21},{x1:97,y1:75,x2:163,y2:75}],ports:[{x1:81,y1:33,x2:87.4,y2:24},{x1:172.6,y1:24,x2:179,y2:33},{x1:81,y1:63,x2:87.4,y2:72},{x1:172.6,y1:72,x2:179,y2:63}],extractPath:"M 195 3 L 195 8 Q 195 20 184 24.7 L 76 71.3 Q 65 76 65 88 L 65 90",extractEntryArrow:"M 191.5 6.5 L 195 11.5 L 198.5 6.5",extractArrow:"M 60.5 84.5 L 65 92.5 L 69.5 84.5",supplyPath:"M 65 3 L 65 8 Q 65 20 76 24.7 L 184 71.3 Q 195 76 195 88 L 195 90",supplyEntryArrow:"M 61.5 6.5 L 65 11.5 L 68.5 6.5",supplyArrow:"M 190.5 84.5 L 195 92.5 L 199.5 84.5"}};function we(t){if(typeof t=="string")return t.trim()||void 0;if(typeof t=="number"&&Number.isFinite(t))return String(t)}var ke=class extends Z{constructor(){super();this._resizeObserver=null;this._observedCard=null;this._intersectionObserver=null;this._svgUid=++Ae,this._config={},this._isNarrow=!1,this._isOffscreen=!1,this._widget=new ae(this,{subscribeType:"meltem_ventilation/subscribe_room_overview",fallbackType:"meltem_ventilation/room_overview",getParams:()=>this._wsParams(),getWatchKey:()=>this._watchKey()})}static{this.styles=[q,J,X,ee,re,te,ie,be]}static{this.properties={_config:{state:!0},_isNarrow:{state:!0},_isOffscreen:{state:!0}}}connectedCallback(){super.connectedCallback();let e=this.clientWidth;Number.isFinite(e)&&e>0&&(this._isNarrow=Math.max(0,e-32)<=420),typeof IntersectionObserver<"u"&&!this._intersectionObserver&&(this._intersectionObserver=new IntersectionObserver(r=>{let a=r[r.length-1];a&&(this._isOffscreen=!a.isIntersecting)}),this._intersectionObserver.observe(this)),this._syncCardObserver()}updated(){this._syncCardObserver()}disconnectedCallback(){this._resizeObserver?.disconnect(),this._resizeObserver=null,this._observedCard=null,this._intersectionObserver?.disconnect(),this._intersectionObserver=null,this._isOffscreen=!1,super.disconnectedCallback()}_syncCardObserver(){let e=this.renderRoot.querySelector("ha-card");if(!(!e||e===this._observedCard)){if(typeof ResizeObserver>"u"){this._observedCard=e;return}this._resizeObserver?this._observedCard&&this._resizeObserver.unobserve(this._observedCard):this._resizeObserver=new ResizeObserver(r=>{let a=r[r.length-1]?.contentRect.width??0;a>0&&(this._isNarrow=a<=420)}),this._resizeObserver.observe(e),this._observedCard=e}}static getStubConfig(){return w("meltem-heat-recovery-card").stubConfig()}static getConfigForm(){return w("meltem-heat-recovery-card").configForm?.()??{}}setConfig(e){let r=e&&typeof e=="object"?e:{},a=this._config.unit??"",i=this._config.entity??"",s={type:typeof r.type=="string"?r.type:void 0,unit:we(r.unit),entity:we(r.entity),language:typeof r.language=="string"&&r.language.trim()||void 0,show_header:typeof r.show_header=="boolean"?r.show_header:void 0,show_unit_badge:typeof r.show_unit_badge=="boolean"?r.show_unit_badge:void 0,room_navigation_enabled:typeof r.room_navigation_enabled=="boolean"?r.room_navigation_enabled:void 0,chart_sync_enabled:typeof r.chart_sync_enabled=="boolean"?r.chart_sync_enabled:void 0};this._config=s;let l=(this._config.unit??"")!==a||(this._config.entity??"")!==i;this._widget.resetForConfig(l)}set hass(e){this._widget.setHass(e)}get hass(){return this._widget.hass??void 0}getCardSize(){return B(w("meltem-heat-recovery-card"))}getGridOptions(){return j(w("meltem-heat-recovery-card"))}_wsParams(){let e={language:oe(this._widget.hass,this._config.language)};return this._config.unit&&(e.unit=this._config.unit),this._config.entity&&(e.entity_id=this._config.entity),e}_watchKey(){let e=this._widget.hass?.states,r=this._widget.data;return!e||!r?.found?"":[r.entities.connectivity,r.entities.outdoor_air_temperature,r.entities.supply_air_temperature,r.entities.extract_air_temperature,r.entities.exhaust_temperature,r.entities.supply_air_flow,r.entities.extract_air_flow,r.entities.supply_level,r.entities.extract_level,r.entities.humidity_supply_air,r.entities.humidity_extract_air,r.entities.absolute_humidity_supply_air,r.entities.absolute_humidity_extract_air,r.entities.dehumidification_possible,r.entities.frost_protection_active,r.entities.heat_recovery_efficiency,r.entities.heat_recovery_power,r.entities.heat_recovery_energy,r.entities.heat_loss_power,r.entities.heat_loss_energy].filter(i=>!!i).map(i=>`${i}:${e[i]?.state??""}:${e[i]?.last_updated??""}`).join("|")}_lang(){return this._config.language?this._config.language:this._widget.hass?.locale?.language||this._widget.hass?.language||this._widget.data?.language||"en"}_focusClimateChart(e){typeof window>"u"||window.dispatchEvent(new CustomEvent(ne,{detail:{unitKey:e,scroll:!0}}))}_renderStreamNode(e){let r=T(e.temp,1,e.lang,e.tempUnit),a=[];typeof e.humidity=="number"&&Number.isFinite(e.humidity)&&a.push(x(e.humidity,0,e.lang)),e.showFlow&&typeof e.flow=="number"&&Number.isFinite(e.flow)&&a.push(`${e.flow}\xA0${e.m3hUnit}`);let i=o`
      <span class="mv-hrv-node-head">
        <span class="mv-hrv-node-head-main">
          <ha-icon icon=${e.icon} aria-hidden="true"></ha-icon>
          <span>${e.label}</span>
        </span>
        ${e.entityId?o`<ha-icon class="mv-drill-icon" icon="mdi:chevron-right" aria-hidden="true"></ha-icon>`:c}
      </span>
      <span class="mv-hrv-node-temp">${r}</span>
      ${a.length>0?o`
              <span class="mv-hrv-node-sub">
                ${a.map((l,h)=>o`
                    ${h>0?o`<span class="mv-hrv-sub-sep" aria-hidden="true">·</span>`:c}
                    <span>${l}</span>
                  `)}
              </span>
            `:c}
    `,s=`mv-hrv-node ${e.areaClass} ${e.idle?"is-idle":""}`;if(e.entityId){let l=e.entityId;return o`
        <button type="button" class=${s} @click=${()=>E(this,l)}>
          ${i}
        </button>
      `}return o`<div class=${s}>${i}</div>`}_renderKpiTile(e){let r=e.extraClass?`mv-kpi-tile ${e.extraClass}`:"mv-kpi-tile";if(e.entityId){let a=e.entityId;return o`
        <button
          type="button"
          class=${r}
          aria-label=${e.ariaLabel||c}
          @click=${()=>E(this,a)}
        >
          ${e.content}
        </button>
      `}return o`<div class=${r}>${e.content}</div>`}_renderThermalKpi(e){let r=typeof e.powerW=="number"&&Number.isFinite(e.powerW)?e.powerW:null,a=typeof e.energyKwh=="number"&&Number.isFinite(e.energyKwh)?e.energyKwh:null,i;if(r!==null)i=`${m(r,0,e.lang)} W`;else if(a!==null)i=`${m(a,1,e.lang)} kWh`;else return c;let s=r!==null?e.powerEntity??e.energyEntity:e.energyEntity??e.powerEntity;return this._renderKpiTile({entityId:s,content:o`
        <span class="mv-hrv-kpi-head">
          <span class="mv-hrv-kpi-head-main">
            <ha-icon icon=${e.icon} aria-hidden="true"></ha-icon>
            <span>${e.label}</span>
          </span>
          ${s?o`<ha-icon class="mv-drill-icon" icon="mdi:chevron-right" aria-hidden="true"></ha-icon>`:c}
        </span>
        <span class="mv-kpi-val">${i}</span>
        ${r!==null&&a!==null?o`
                <span class="mv-hrv-kpi-sub">
                  ${m(a,1,e.lang)} kWh
                </span>
              `:c}
      `})}_renderKpis(e,r){let a=this._lang(),i=$(F,a),s=$(D,a),l=de(e),h=pe(e),y=l!==null&&l<0,p=y?i.temp_cooling:i.temp_gain,_=l!==null?H(l,a,r):"\u2014",A=ve(e),u=e.dehumidification_possible,d=u!==null&&typeof e.absolute_humidity_supply_air=="number"&&Number.isFinite(e.absolute_humidity_supply_air)&&typeof e.absolute_humidity_extract_air=="number"&&Number.isFinite(e.absolute_humidity_extract_air)?(u?i.dehumidify_tooltip_yes:i.dehumidify_tooltip_no).replaceAll("{supply}",m(e.absolute_humidity_supply_air,1,a)).replaceAll("{extract}",m(e.absolute_humidity_extract_air,1,a)):"",L=u===!0?s.dehumidify_yes:u===!1?s.dehumidify_no:"\u2014",b=A!==null?fe(A,s,a):"",f=e.entities.supply_air_temperature??e.entities.outdoor_air_temperature,S=e.entities.supply_air_temperature?i.supply:i.outdoor_air,R=f?s.aria_temp_gain_open.replaceAll("{label}",p).replaceAll("{value}",_).replaceAll("{entity}",S):void 0,O=e.entities.dehumidification_possible,v=[u===!0?"is-dehum-yes":"",d?"has-tip":""].filter(Boolean).join(" ");return o`
      <div class="mv-kpi-grid mv-hrv-kpis">
        ${this._renderKpiTile({entityId:f,ariaLabel:R,content:o`
            <span class="mv-hrv-kpi-head">
              <span class="mv-hrv-kpi-head-main">
                <ha-icon
                  icon=${y?"mdi:thermometer-minus":"mdi:thermometer-plus"}
                  aria-hidden="true"
                ></ha-icon>
                <span>${p}</span>
              </span>
              ${f?o`<ha-icon class="mv-drill-icon" icon="mdi:chevron-right" aria-hidden="true"></ha-icon>`:c}
            </span>
            <span class="mv-hrv-kpi-row">
              <span class="mv-kpi-val">${_}</span>
              ${h!==null?o`
                      <span class="mv-hrv-kpi-sub">
                        ${s.kpi_vs_room.replaceAll("{delta}",H(h,a,r))}
                      </span>
                    `:c}
            </span>
          `})}

        <div class="mv-hrv-kpi-tile-wrap">
          ${this._renderKpiTile({entityId:O,extraClass:v,content:o`
              <span class="mv-hrv-kpi-head">
                <span class="mv-hrv-kpi-head-main">
                  <ha-icon icon="mdi:water-minus-outline" aria-hidden="true"></ha-icon>
                  <span>${s.kpi_dehumidify}</span>
                </span>
              </span>
              <span class="mv-hrv-kpi-row">
                <span class="mv-kpi-val">${L}</span>
                ${b?o`<span class="mv-hrv-kpi-sub">${b}</span>`:c}
              </span>
            `})}
          ${d?o`
                  <mv-tooltip
                    class="mv-hrv-kpi-tip"
                    .text=${d}
                    .label=${s.kpi_dehumidify}
                  ></mv-tooltip>
                `:c}
        </div>

        ${this._renderThermalKpi({icon:"mdi:fire-circle",label:s.kpi_recovery_power,powerW:e.heat_recovery_power_w,energyKwh:e.heat_recovery_energy_kwh,powerEntity:e.entities.heat_recovery_power,energyEntity:e.entities.heat_recovery_energy,lang:a})}

        ${this._renderThermalKpi({icon:"mdi:thermometer-minus",label:i.heat_loss,powerW:e.heat_loss_power_w,energyKwh:e.heat_loss_energy_kwh,powerEntity:e.entities.heat_loss_power,energyEntity:e.entities.heat_loss_energy,lang:a})}
      </div>
    `}_renderExchangerSvg(e){let r=e.narrow?xe.narrow:xe.wide,a=e.supplyDur===null,i=e.extractDur===null,s=`mv-hrv-svg ${e.narrow?"is-narrow":""} ${e.paused?"is-paused":""}`;return o`
      <svg
        class=${s}
        viewBox=${r.viewBox}
        role="img"
        aria-label=${e.ariaSchematic}
      >
        <defs>
          <linearGradient
            id=${e.gradSupplyId}
            x1=${r.supplyGrad.x1}
            y1=${r.supplyGrad.y1}
            x2=${r.supplyGrad.x2}
            y2=${r.supplyGrad.y2}
          >
            <stop offset="0%" stop-color="var(--mv-outdoor-color, #26a69a)" />
            <stop offset="100%" stop-color="var(--mv-supply-color, #0288d1)" />
          </linearGradient>
          <linearGradient
            id=${e.gradExtractId}
            x1=${r.extractGrad.x1}
            y1=${r.extractGrad.y1}
            x2=${r.extractGrad.x2}
            y2=${r.extractGrad.y2}
          >
            <stop offset="0%" stop-color="var(--mv-extract-color, #f57c00)" />
            <stop offset="100%" stop-color="var(--mv-exhaust-color, #78909c)" />
          </linearGradient>
        </defs>

        <path class="mv-hrv-box" d=${r.boxPath} />
        ${r.fins.map(l=>k`<line class="mv-hrv-fin" x1=${l.x1} y1=${l.y1} x2=${l.x2} y2=${l.y2} />`)}
        ${r.ports.map(l=>k`<line class="mv-hrv-port" x1=${l.x1} y1=${l.y1} x2=${l.x2} y2=${l.y2} />`)}

        <path
          class="mv-hrv-track ${i?"is-idle":""}"
          d=${r.extractPath}
          stroke=${`url(#${e.gradExtractId})`}
        />
        <path
          class="mv-hrv-arrow is-extract is-entry ${i?"is-idle":""}"
          d=${r.extractEntryArrow}
        />
        <path
          class="mv-hrv-arrow is-extract ${i?"is-idle":""}"
          d=${r.extractArrow}
        />
        ${e.extractDur!==null?k`
                <path
                  class="mv-hrv-stream-flow is-extract"
                  d=${r.extractPath}
                  stroke=${`url(#${e.gradExtractId})`}
                  style=${`--mv-flow-dur: ${e.extractDur}s`}
                />
              `:c}

        <path
          class="mv-hrv-track ${a?"is-idle":""}"
          d=${r.supplyPath}
          stroke=${`url(#${e.gradSupplyId})`}
        />
        <path
          class="mv-hrv-arrow is-supply is-entry ${a?"is-idle":""}"
          d=${r.supplyEntryArrow}
        />
        <path
          class="mv-hrv-arrow is-supply ${a?"is-idle":""}"
          d=${r.supplyArrow}
        />
        ${e.supplyDur!==null?k`
                <path
                  class="mv-hrv-stream-flow is-supply"
                  d=${r.supplyPath}
                  stroke=${`url(#${e.gradSupplyId})`}
                  style=${`--mv-flow-dur: ${e.supplyDur}s`}
                />
              `:c}
      </svg>
    `}render(){let e=this._lang(),r=$(F,e),a=$(D,e);if(this._widget.error&&!this._widget.data)return o`
        <ha-card class="is-chrome-state">
          ${le(this._widget.error,r.retry,this._widget.retry)}
        </ha-card>
      `;let i=this._widget.data;if(!i)return o`
        <ha-card class="is-chrome-state" aria-busy="true" aria-label=${r.loading}>
          ${ue([20,120,42],r.loading)}
        </ha-card>
      `;if(!i.found)return o`
        <ha-card class="is-chrome-state">
          ${M(r.unit_not_found,"mdi:swap-horizontal-circle-outline")}
        </ha-card>
      `;if(!i.supports_hrv)return o`
        <ha-card class="is-chrome-state">
          ${M(a.unsupported,"mdi:information-outline")}
        </ha-card>
      `;let s=this._config.show_header!==!1,l=this._config.show_unit_badge!==!1,h=he(i),y=P(i),{supply:p,extract:_}=C(i),u=me(y,a,r,y==="balanced"?p:null,r.m3h_unit),d=y!=="balanced",L=G(p,i.max_airflow),b=G(_,i.max_airflow),f=L===null,S=b===null,R=`mv-hrv-sup-${this._svgUid}`,O=`mv-hrv-ext-${this._svgUid}`,v=typeof i.heat_recovery_efficiency=="number"&&Number.isFinite(i.heat_recovery_efficiency)?i.heat_recovery_efficiency:null,$e=v!==null?x(v,0,e):"\u2014",K=v===null?_e(i.heat_recovery_status,a,i.available):"",Ce=v!==null&&Math.round(v)>=70,N=ye(i.heat_recovery_status,a,r,i.available),I=i.entities.heat_recovery_efficiency,g=Q(this._widget.hass,i.entities.extract_air_temperature??i.entities.supply_air_temperature??i.entities.outdoor_air_temperature),Le=ge(i,a,e,g),W=!i.available&&!s,U=i.frost_protection_active===!0,Se=W||U,Te=this._config.room_navigation_enabled===!0&&!!i.navigation_path,Ee=this._config.chart_sync_enabled===!0&&!!i.unit_key;return o`
      <ha-card class="tone-${h}">
        ${s?o`
                <div class="mv-card-header">
                  <span class="mv-card-title">
                    <ha-icon icon="mdi:swap-horizontal-circle-outline" aria-hidden="true"></ha-icon>
                    <span>${r.heat_recovery}</span>
                    ${l&&i.name?Te?o`
                              <button
                                type="button"
                                class="mv-chip is-compact mv-hrv-unit-pill"
                                aria-label=${r.open_room.replaceAll("{unit}",i.name)}
                                @click=${()=>se(i.navigation_path)}
                              >
                                <span class="mv-chip-truncate">${i.name}</span>
                                <ha-icon
                                  class="mv-drill-icon"
                                  icon="mdi:chevron-right"
                                  aria-hidden="true"
                                ></ha-icon>
                              </button>
                            `:o`<span class="mv-chip is-compact mv-hrv-unit-pill"
                              ><span class="mv-chip-truncate">${i.name}</span></span
                            >`:c}
                  </span>
                  <span class="mv-hrv-header-actions">
                    ${Ee&&i.unit_key?o`
                            <button
                              type="button"
                              class="mv-icon-btn mv-hrv-chart-btn"
                              aria-label=${a.show_in_chart.replaceAll("{unit}",i.name)}
                              title=${a.show_in_chart.replaceAll("{unit}",i.name)}
                              @click=${()=>this._focusClimateChart(i.unit_key)}
                            >
                              <ha-icon icon="mdi:chart-areaspline" aria-hidden="true"></ha-icon>
                            </button>
                          `:c}
                    <span
                      class="mv-chip ${u.tone==="neutral"?"":`is-${u.tone}`}"
                    >
                      <ha-icon icon=${u.icon} aria-hidden="true"></ha-icon>
                      <span>${u.label}</span>
                    </span>
                  </span>
                </div>
              `:c}

        <div class="mv-stack">
          ${ce(this._widget.error,r.retry,this._widget.retry)}

          <div
            class="mv-alert-stack ${Se?"":"is-empty"}"
            role="status"
            aria-live="polite"
          >
            ${W?o`
                    <div class="mv-alert-row sev-error">
                      <ha-icon
                        class="mv-alert-row-icon"
                        icon="mdi:lan-disconnect"
                        aria-hidden="true"
                      ></ha-icon>
                      <div class="mv-alert-row-text">
                        <span class="mv-alert-row-title">${r.unavailable}</span>
                        <span class="mv-alert-row-detail">${a.status_unavailable}</span>
                      </div>
                    </div>
                  `:c}
            ${U?o`
                    <div class="mv-alert-row sev-warning">
                      <ha-icon
                        class="mv-alert-row-icon"
                        icon="mdi:snowflake-alert"
                        aria-hidden="true"
                      ></ha-icon>
                      <div class="mv-alert-row-text">
                        <span class="mv-alert-row-title">${a.frost_active}</span>
                      </div>
                    </div>
                  `:c}
          </div>

          <div class="mv-hrv-body">
            <div class="mv-hrv-schematic" role="group" aria-label=${r.heat_recovery}>
              <span class="mv-hrv-side-label mv-hrv-side-outside" aria-hidden="true">
                <ha-icon icon="mdi:tree-outline"></ha-icon>
                <span>${a.side_outside}</span>
              </span>
              <span class="mv-hrv-side-label mv-hrv-side-room" aria-hidden="true">
                <ha-icon icon="mdi:home-outline"></ha-icon>
                <span>${r.room}</span>
              </span>

              ${this._renderStreamNode({areaClass:"mv-hrv-node-outdoor",icon:"mdi:weather-windy",label:r.outdoor_air,temp:i.outdoor_air_temperature,flow:p,showFlow:d,idle:f,entityId:i.entities.outdoor_air_temperature,lang:e,m3hUnit:r.m3h_unit,tempUnit:g})}

              ${this._renderStreamNode({areaClass:"mv-hrv-node-extract",icon:"mdi:home-thermometer-outline",label:r.extract,temp:i.extract_air_temperature,humidity:i.humidity_extract_air,flow:_,showFlow:d,idle:S,entityId:i.entities.extract_air_temperature,lang:e,m3hUnit:r.m3h_unit,tempUnit:g})}

              <div class="mv-hrv-core">
                ${this._renderExchangerSvg({narrow:this._isNarrow,paused:this._isOffscreen,ariaSchematic:Le,gradSupplyId:R,gradExtractId:O,supplyDur:L,extractDur:b})}

                <div class="mv-hrv-core-badge-wrap">
                  <div
                    class="mv-hrv-core-badge ${Ce?"is-good":""} ${N?"has-tip":""}"
                  >
                    <button
                      type="button"
                      class="mv-hrv-core-btn"
                      ?disabled=${!I}
                      @click=${()=>{I&&E(this,I)}}
                    >
                      <span class="mv-hrv-core-label">${r.hrv}</span>
                      <span class="mv-hrv-core-val">${$e}</span>
                      ${K?o`<span class="mv-hrv-core-sub">${K}</span>`:c}
                    </button>
                    ${N?o`<mv-tooltip .text=${N} .label=${r.hrv}></mv-tooltip>`:c}
                  </div>
                </div>
              </div>

              ${this._renderStreamNode({areaClass:"mv-hrv-node-exhaust",icon:"mdi:arrow-left-circle-outline",label:r.exhaust,temp:i.exhaust_temperature,flow:_,showFlow:d,idle:S,entityId:i.entities.exhaust_temperature,lang:e,m3hUnit:r.m3h_unit,tempUnit:g})}

              ${this._renderStreamNode({areaClass:"mv-hrv-node-supply",icon:"mdi:fan",label:r.supply,temp:i.supply_air_temperature,humidity:i.humidity_supply_air,flow:p,showFlow:d,idle:f,entityId:i.entities.supply_air_temperature,lang:e,m3hUnit:r.m3h_unit,tempUnit:g})}
            </div>

            ${this._renderKpis(i,g)}
          </div>
        </div>
      </ha-card>
    `}};export{ke as MeltemHeatRecoveryCard};
