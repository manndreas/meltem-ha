// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import"./chunk-BXOSHFAV.js";import{j as Z,k as q,l as Ie}from"./chunk-FXKLJPTE.js";import{Aa as Pe,Ba as A,C as Ce,H as Y,R as S,T as Me,U as $e,V as Te,a as ve,aa as F,b as xe,ba as G,c,ca as X,ea as ke,f as m,fa as Re,ga as Ae,pa as Le,va as Se,w as ge,x as ye,y as be,ya as Ee,z as we,za as ze}from"./chunk-W6QFGIZO.js";import{d as _e}from"./chunk-Y2RHQXOF.js";import{F as W,a as x,b as g,c as p,e as pe,g as ue,l as b,m as he,n as N,o as j,p as B,s as E,t as fe,u as R,x as z}from"./chunk-25MXKWEI.js";var J={en:{title:"Room climate overview",rooms_offline:"{count} offline",col_temp:"Temp",col_humidity:"RH",col_dehum:"Drying",col_dehum_aria:"Dehumidification",mode_frost:"Frost",dehum_not_possible:"Drying not possible",dehum_tooltip_aria:"Dehumidification info for {unit}",open_details:"{unit}: open {metric} details",airflow_aria:"Supply {supply}, extract {extract}",hrv_power_hint:"{power} W",dew_point_short:"Dew pt. {value}",dew_point_compact:"DP {value}",mold_risk_elevated_sr:"Elevated moisture",mold_risk_high_sr:"Mold risk"},de:{title:"Raumklima-\xDCbersicht",rooms_offline:"{count} offline",col_temp:"Temp.",col_humidity:"rF",col_dehum:"Trocknen",col_dehum_aria:"Entfeuchtung",mode_frost:"Frost",dehum_not_possible:"Entfeuchtung nicht m\xF6glich",dehum_tooltip_aria:"Entfeuchtungs-Info f\xFCr {unit}",open_details:"{unit}: Details zu {metric} \xF6ffnen",airflow_aria:"Zuluft {supply}, Abluft {extract}",hrv_power_hint:"{power}\xA0W",dew_point_short:"Taupunkt {value}",dew_point_compact:"TP {value}",mold_risk_elevated_sr:"Erh\xF6hte Feuchte",mold_risk_high_sr:"Schimmelrisiko"}};var st=500,ct=1e3,mt=30,dt=65,De=["minmax(8.25rem, 1.5fr)","minmax(5.25rem, 0.9fr)"],He=[["hasTemp","minmax(3.9rem, 0.72fr)"],["hasHumidity","minmax(4.75rem, 0.8fr)"],["hasCo2","minmax(5.5rem, 0.9fr)"],["hasVoc","minmax(5.25rem, 0.84fr)"],["hasHrv","minmax(4rem, 0.72fr)"],["hasDehum","minmax(4.25rem, 0.56fr)"]];function C(i,e){if(!i||!Object.hasOwn(i,e))return!1;let t=i[e];return typeof t=="string"&&t.trim().length>0}function U(i){return x(i)?Math.round(i)||0:null}function Ue(i){return i===null?"\u2014":i<0?`\u2212${Math.abs(i)}`:String(i)}function Q(i){let e=!1,t=!1,r=!1,o=!1,a=!1,s=!1;for(let l of i){let n=l.entities;e||=x(l.extract_air_temperature)||C(n,"extract_air_temperature"),t||=x(l.humidity_extract_air)||C(n,"humidity_extract_air"),r||=x(l.co2_extract_air)||C(n,"co2_extract_air"),o||=x(l.voc_supply_air)||x(l.voc_extract_air)||C(n,"voc_supply_air")||C(n,"voc_extract_air"),a||=x(l.heat_recovery_efficiency)||x(l.heat_recovery_power_w)||C(n,"heat_recovery_efficiency")||C(n,"heat_recovery_power"),s||=typeof l.dehumidification_possible=="boolean"||C(n,"dehumidification_possible")}return{hasTemp:e,hasHumidity:t,hasCo2:r,hasVoc:o,hasHrv:a,hasDehum:s}}function pt(i){let e=Q([i]);return e.hasTemp||e.hasHumidity||e.hasCo2||e.hasVoc||e.hasHrv||e.hasDehum}function Oe(i){let e=i.filter(pt);return e.length>0?e:i}function Ve(i){let e=De.length;for(let[t]of He)i[t]&&(e+=1);return e}function Ke(i){let e=[...De];for(let[t,r]of He)i[t]&&e.push(r);return e.join(" ")}function ee(i){return x(i)?i>=ct?"error":i>=st?"warn":"ok":"neutral"}function te(i,e){return x(i)?e==="high"?"error":e==="elevated"||i<mt||i>=dt?"warn":"neutral":"neutral"}function re(i,e,t,r="\xB0C"){return x(i)?Me(e,{value:z(i,1,t,r)}):null}function Ne(i,e,t="en",r="m\xB3/h"){let o=U(i),a=U(e);return o===null&&a===null?{text:"\u2014",split:!1,known:!1}:o!==null&&a!==null&&o===a?{text:E(o,!1,t,r),split:!1,known:!0}:{text:`${Ue(o)}\u2191/${Ue(a)}\u2193`,split:!0,known:!0}}function je(i,e=!1){let t=r=>!e&&r.available===!1&&r.initializing!==!0?0:r.mold_risk==="high"||S(r.co2_extract_air)==="error"?1:r.frost_protection_active===!0||r.mold_risk==="elevated"||S(r.co2_extract_air)==="warn"||te(r.humidity_extract_air,r.mold_risk)!=="neutral"||ee(r.voc_supply_air??r.voc_extract_air)==="error"?2:3;return i.map((r,o)=>({unit:r,index:o,rank:t(r)})).sort((r,o)=>r.rank-o.rank||r.index-o.index).map(r=>r.unit)}function Be(i,e,t,r=!1){if(!i.available)return r?null:i.initializing===!0?{label:t.initializing,tone:"neutral",icon:"mdi:progress-clock"}:{label:t.unavailable,tone:"error",icon:"mdi:lan-disconnect"};if(i.frost_protection_active===!0)return{label:e.mode_frost,tone:"info",icon:"mdi:snowflake-alert"};if(i.intensive_active===!0)return{label:t.intensive,tone:"warn",icon:"mdi:fan-plus"};switch(i.operation_mode?.trim()){case"automatic":return{label:t.mode_automatic,tone:"info",icon:"mdi:fan-auto"};case"humidity_control":return{label:t.humidity,tone:"info",icon:"mdi:water-percent"};case"co2_control":return{label:t.co2,tone:"info",icon:"mdi:molecule-co2"};case"unbalanced":return{label:t.mode_unbalanced,tone:"info",icon:"mdi:swap-horizontal"};case"off":return{label:t.mode_off,tone:"neutral",icon:"mdi:power"};default:{let o=U(i.supply_air_flow),a=U(i.extract_air_flow);return o===null&&a===null?{label:t.unknown,tone:"neutral",icon:"mdi:help-circle-outline"}:o===0&&a===0?{label:t.mode_off,tone:"neutral",icon:"mdi:power"}:o!==null&&a!==null&&o!==a?{label:t.mode_unbalanced,tone:"info",icon:"mdi:swap-horizontal"}:null}}}function We(i){let e=0,t=0,r=0;for(let a of i)a.available?S(a.co2_extract_air)==="error"&&(r+=1):a.initializing===!0?t+=1:e+=1;let o=e>0?"red":r>0?"amber":"green";return{total:i.length,offline:e,initializing:t,highCo2:r,tone:o}}function D(i,e=""){let t=e?`${e} `:"";return ve(`
    @container (max-width: ${i}) {
      ${t}.cm-head-group,
      ${t}.cm-head {
        display: none;
      }

      ${t}.cm-row {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        align-items: center;
        row-gap: 6px;
        column-gap: 0;
        padding: 10px 12px;
      }

      ${t}.cm-room-cell {
        grid-column: 1 / 2;
        align-self: stretch;
        display: flex;
        align-items: center;
        min-width: 0;
        padding-inline-end: 8px;
      }

      ${t}.cm-cell-airflow {
        grid-column: 2 / 3;
        align-self: stretch;
        justify-content: flex-end;
        padding-inline-start: 8px;
      }

      ${t}.cm-row:has(.cm-cell:not(.cm-cell-airflow)) .cm-room-cell,
      ${t}.cm-row:has(.cm-cell:not(.cm-cell-airflow)) .cm-cell-airflow {
        padding-block-end: 6px;
        margin-block-end: 2px;
        border-block-end: 1px solid var(--mv-divider);
      }

      ${t}.cm-cell:not(.cm-cell-airflow) {
        justify-content: flex-start;
        padding-inline-end: 8px;
      }

      ${t}.cm-dehum-wrap {
        justify-content: flex-start;
      }

      ${t}.cm-val-btn,
      ${t}.cm-val-static {
        justify-content: flex-start;
        max-width: 100%;
        min-width: 0;
        margin-block: 0;
        text-align: start;
        font-size: var(--mv-font-s);
        white-space: normal;
      }

      ${t}.cm-val-inner {
        flex-direction: row;
        align-items: center;
        flex-wrap: wrap;
        gap: 2px 5px;
      }

      ${t}.cm-cell-lbl {
        display: inline;
      }
    }
  `)}var Ye=xe`
  .cm-header-meta {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
  }

  .cm-post-error:not(.is-empty),
  .cm-offline-alert:not(.is-empty) {
    margin-block-end: 10px;
  }

  .cm-post-error.is-empty,
  .cm-offline-alert.is-empty {
    margin-block-end: 0;
  }

  .cm-table {
    display: flex;
    flex-direction: column;
    overflow: visible;
  }

  .cm-head {
    display: grid;
    grid-template-columns: var(--cm-cols, minmax(8.25rem, 1.5fr) minmax(5.25rem, 0.9fr));
    align-items: center;
    gap: 8px;
    padding: 2px 12px 8px;
  }

  .cm-col-head {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    padding-block: 1px 2px;
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    text-align: end;
    line-height: 1.4;
    white-space: nowrap;
  }

  .cm-col-head.is-room {
    text-align: start;
  }

  .cm-col-head.is-center {
    text-align: center;
  }

  .cm-body {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  /* Calm borderless Material 3 tonal rows with generous column gap preventing target overlap. */
  .cm-row {
    display: grid;
    grid-template-columns: var(--cm-cols, minmax(8.25rem, 1.5fr) minmax(5.25rem, 0.9fr));
    align-items: center;
    gap: 8px;
    padding: 9px 12px;
    border-radius: var(--mv-radius-m);
    background: var(--mv-surface-tonal);
    transition: background-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .cm-table.is-many-rooms .cm-body {
    gap: 4px;
  }

  .cm-table.is-many-rooms .cm-row {
    padding-block: 6px;
  }

  .cm-overflow-row {
    display: flex;
    justify-content: center;
    margin-block-start: 10px;
  }

  .cm-overflow-toggle {
    min-height: 34px;
    padding-inline: 14px;
  }

  .cm-row.is-offline {
    background: color-mix(in srgb, var(--error-color, #e53935) 7%, var(--mv-surface-card));
  }

  .cm-room-cell {
    min-width: 0;
  }

  .cm-room-head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 6px;
    flex: 1 1 auto;
    width: 100%;
    min-width: 0;
  }

  .cm-room-link {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    max-width: calc(100% + 4px);
    min-height: 28px;
    padding: 2px 4px;
    margin-block: -2px;
    margin-inline: -4px 0;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--primary-text-color, #212121);
    font: inherit;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.25;
    cursor: pointer;
    text-align: start;
    text-decoration: none;
    transition: color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  /* Keep rest drill-icon >= 3.0:1 (WCAG 1.4.11) on Light offline-tinted rows. */
  .cm-room-link .mv-drill-icon {
    color: var(--mv-subtle-muted);
  }

  .cm-room-link:hover:where(:not(:disabled)) {
    color: var(--mv-primary-ink);
  }

  .cm-room-link:hover:where(:not(:disabled)) .mv-drill-icon {
    opacity: 1;
    color: var(--mv-primary-accent);
  }

  .cm-room-link:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .cm-room-static {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    min-height: 28px;
    min-width: 0;
    max-width: 100%;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .cm-room-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .cm-mode-chip {
    flex-shrink: 0;
  }

  /* Keep neutral status pills (Off / Unknown) visually distinct over tonal rows. */
  .cm-mode-chip:not(.is-ok):not(.is-warn):not(.is-error):not(.is-info):not(.is-intensive) {
    background: var(--mv-surface-recessed);
  }

  .cm-cell {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    min-width: 0;
  }

  .cm-cell-dehum {
    justify-content: center;
  }

  /* Clamped -2px inline margin paired with 8px column gap guarantees zero target overlap. */
  .cm-val-btn,
  .cm-val-static {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    min-height: 28px;
    padding: 2px 4px;
    margin: -2px -2px;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--primary-text-color, #212121);
    font: inherit;
    font-size: var(--mv-font-m);
    font-variant-numeric: tabular-nums;
    line-height: 1.2;
    text-align: end;
    white-space: nowrap;
  }

  .cm-val-inner {
    display: inline-flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 1px;
  }

  .cm-val-btn {
    min-width: 28px;
    cursor: pointer;
    transition: background-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .cm-val-btn:hover:where(:not(:disabled)) {
    background: var(--mv-surface-tonal-hover);
  }

  /* Keep warning/error pill buttons free of blue hover wash; the pill itself deepens on hover. */
  .cm-val-btn:has(.is-pill.is-warn, .is-pill.is-error):hover:where(:not(:disabled)) {
    background: transparent;
  }

  .cm-val-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .cm-cell-lbl {
    display: none;
    font-size: var(--mv-font-s);
    font-weight: 500;
    color: var(--mv-subtle-muted);
  }

  .cm-val-main {
    font-weight: 600;
    color: var(--primary-text-color, #212121);
    transition:
      color var(--mv-dur-fast) var(--mv-ease-standard),
      background-color var(--mv-dur-fast) var(--mv-ease-standard),
      border-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .cm-val-btn:hover:where(:not(:disabled)) .cm-val-main:not(.is-pill) {
    color: var(--mv-primary-ink);
  }

  .cm-val-main.is-muted {
    font-weight: 500;
    color: var(--mv-subtle-muted);
  }

  .cm-val-main.is-pill {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 3px;
    min-height: 22px;
    padding: 2px 8px;
    border-radius: var(--mv-radius-pill);
    font-size: var(--mv-font-s);
    border: 1px solid transparent;
  }

  .cm-risk-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 13px;
    height: 13px;
    --mdc-icon-size: 13px;
    line-height: 1;
    flex-shrink: 0;
  }

  .cm-val-main.is-pill.is-warn .cm-risk-icon {
    color: var(--mv-warn-accent);
  }

  .cm-val-main.is-pill.is-error .cm-risk-icon {
    color: var(--mv-error-accent);
  }

  @supports (text-box: trim-both cap alphabetic) {
    .cm-val-main.is-pill {
      text-box: trim-both cap alphabetic;
    }
  }

  /* Pill borders carry warning/error state without an icon: enforce WCAG 1.4.11 >= 3.0:1. */
  .cm-val-main.is-pill.is-warn {
    background: var(--mv-tint-warn);
    border-color: var(--mv-warn-accent);
  }

  .cm-val-btn:hover:where(:not(:disabled)) .cm-val-main.is-pill.is-warn {
    background: color-mix(in srgb, var(--warning-color, #ffa600) 22%, var(--mv-surface-card));
    border-color: var(--mv-warn-accent);
  }

  .cm-val-main.is-pill.is-error {
    background: var(--mv-tint-error);
    border-color: var(--mv-error-accent);
  }

  .cm-val-btn:hover:where(:not(:disabled)) .cm-val-main.is-pill.is-error {
    background: color-mix(in srgb, var(--error-color, #e53935) 22%, var(--mv-surface-card));
    border-color: var(--mv-error-accent);
  }

  .cm-val-sub {
    font-size: var(--mv-font-s);
    font-weight: 500;
    color: var(--mv-subtle-muted);
    line-height: 1.15;
  }

  .cm-dehum-wrap {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    min-height: 28px;
  }

  .cm-dehum-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    --mdc-icon-size: 18px;
    line-height: 1;
  }

  .cm-dehum-icon.is-ok {
    color: var(--mv-recovery-accent);
  }

  .cm-dehum-icon.is-muted {
    color: var(--mv-subtle-muted);
  }

  /* Compact stacked 2-line room layout matched to rem column-count track minima + gaps + padding */
  ${D("46.25rem",'.cm-table[data-cols="8"]')}
  ${D("41.75rem",'.cm-table[data-cols="7"]')}
  ${D("37.25rem",'.cm-table[data-cols="6"]')}
  ${D("34rem")}

  @container (max-width: 22rem) {
    .cm-row {
      grid-template-columns: minmax(0, 1fr);
    }

    .cm-room-cell,
    .cm-cell-airflow {
      grid-column: 1 / -1;
      justify-content: flex-start;
      padding-inline: 0;
    }

    .cm-row:has(.cm-cell:not(.cm-cell-airflow)) .cm-room-cell {
      padding-block-end: 0;
      margin-block-end: 0;
      border-block-end: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .cm-row,
    .cm-room-link,
    .cm-val-btn,
    .cm-val-main {
      transition: none;
    }
  }
`;var Fe=6,ut=["extract_air_temperature","supply_air_flow","extract_air_flow","connectivity","data_health"],ht=["connectivity","data_health","extract_air_temperature","supply_air_flow","extract_air_flow"];function ie(i){return i==="warn"||i==="error"}function ft(i,e){let t=e?ut:ht;for(let r of t){let o=p(pe(i,r));if(o)return o}}var Ge=class extends Ie{static{this._meta=_e("meltem-climate-matrix-card")}static{this.styles=[ge,be,ye,we,Ce,Ye]}static{this.properties={_showAllRooms:{state:!0}}}constructor(){super({subscribeType:W.subscribeClimateMatrix,fallbackType:W.climateMatrix,initialConfig:{}}),this._showAllRooms=!1}_normalizeConfig(e){return{type:Z(e.type),show_header:q(e.show_header),room_navigation_enabled:q(e.room_navigation_enabled),language:Z(e.language)}}_watchKey(){let e=this._widget.data;return e?.found?Te(this._widget.hass?.states,[e.outdoor_temperature_entity_id,...e.units.flatMap(t=>Object.values(t.entities??{}))]):""}_hassReactivitySignature(e){let t=this._widget.data;if(!t?.found)return"";let r=[R(e,p(t.outdoor_temperature_entity_id))];for(let o of t.units)r.push(R(e,p(o.entities?.extract_air_temperature)),R(e,p(o.entities?.dew_point_extract_air)),j(e,p(o.entities?.supply_air_flow)),B(e,p(o.entities?.heat_recovery_power)));return r.join("|")}_t(e,t){return F(J,this._lang(),e,t)}_common(e,t){return F(Y,this._lang(),e,t)}_renderHeader(e,t,r,o,a,s,l,n){if(this._config.show_header===!1)return m;let d=g(e.outdoor_air_temperature),h=p(e.outdoor_temperature_entity_id),y=R(this._widget.hass,h),u=d!==null?this._common("outdoor_temp_chip",{temp:z(d,1,s,y)}):null,_=e.gateway_connected!==!1&&r===0&&(o>0||e.initializing===!0);return ze({icon:"mdi:thermometer-lines",badgeTone:a,title:l.title,heading:!0,trailing:c`
        <div class="cm-header-meta">
          ${u?A(this,{entityId:h,icon:"mdi:weather-partly-cloudy",label:u,compact:!0}):m}
          ${e.gateway_connected===!1?A(this,{icon:"mdi:lan-disconnect",label:n.gateway_offline,tone:"error",compact:!0}):r>0?A(this,{icon:"mdi:lan-disconnect",label:this._t("rooms_offline",{count:b(r,s)}),tone:"error",compact:!0}):_?A(this,{icon:"mdi:progress-clock",label:n.initializing,compact:!0,muted:!0}):A(this,{label:t===1?n.rooms_count_one:this._common("rooms_count",{count:b(t,s)}),compact:!0,muted:!0})}
        </div>
      `})}_renderMetricCell(e,t,r,o,a,s){let l=s?.tone??"neutral",n=r==="\u2014",d=s?.subText??null,h=s?.title?.trim()||"",y=n?null:s?.riskIcon??null,u=n?null:s?.riskSrText??null,_=n?" is-muted":Le(l),v=s?.pill&&!n?" is-pill":"",f=!n||d?p(o):void 0,M=s?.srMetricLabel??t,w=f?this._t("open_details",{unit:e,metric:M}):null,I=s?.showMobileLabel?"cm-cell-lbl":"cm-cell-lbl mv-sr-only",L=y?c`<ha-icon class="cm-risk-icon" icon=${y} aria-hidden="true"></ha-icon>`:m,$=c`
      <span class="cm-val-inner">
        <span class=${I}>${s?.showMobileLabel?t:M} </span>
        ${s?.srValueText?c`
                <span class="cm-val-main${_}${v}" aria-hidden="true">${r}</span>
                <span class="mv-sr-only">${s.srValueText}</span>
              `:c`<span class="cm-val-main${_}${v}">${L}${r}</span>`}
        ${u?c`<span class="mv-sr-only"> (${u})</span>`:m}
        ${d?c` <span class="cm-val-sub" aria-hidden=${s?.subAriaHidden?"true":m}>${d}</span>`:m}
        ${w?c`<span class="mv-sr-only">${he(a)}${w}</span>`:m}
      </span>
    `;return c`
      <div class="cm-cell${s?.extraCls?` ${s.extraCls}`:""}" role="cell">
        ${f?c`
                <button
                  type="button"
                  class="cm-val-btn"
                  title=${h||m}
                  @click=${()=>X(this,f)}
                >
                  ${$}
                </button>
              `:c`<span class="cm-val-static" title=${h||m}>${$}</span>`}
      </div>
    `}_renderDehumCell(e,t,r,o,a,s){if(r===null)return c`
        <div class="cm-cell cm-cell-dehum" role="cell">
          <span class="cm-val-static">
            <span class="cm-val-inner">
              <span class="cm-cell-lbl">${a.col_dehum} </span>
              <span class="mv-sr-only">${a.col_dehum_aria} </span>
              <span class="cm-val-main is-muted">—</span>
            </span>
          </span>
        </div>
      `;let l=$e(r,e.absolute_humidity_supply_air,e.absolute_humidity_extract_air,o),n=r?s.dehumidify_possible:a.dehum_not_possible,d=r?"mdi:water-minus-outline":"mdi:water-off-outline";return c`
      <div class="cm-cell cm-cell-dehum" role="cell">
        <span class="cm-dehum-wrap">
          <span class="cm-cell-lbl">${a.col_dehum}</span>
          <ha-icon
            class="cm-dehum-icon ${r?"is-ok":"is-muted"}"
            icon=${d}
            aria-hidden="true"
          ></ha-icon>
          <span class="mv-sr-only">${n}</span>
          <mv-tooltip
            .text=${l}
            .label=${this._t("dehum_tooltip_aria",{unit:t})}
          ></mv-tooltip>
        </span>
      </div>
    `}_renderRoomCell(e,t,r,o,a,s){return c`
      <div class="cm-room-cell" role="rowheader">
        <div class="cm-room-head">
          ${o?c`
                  <a
                    class="cm-room-link"
                    href=${Re(e.navigation_path,this)}
                    aria-label=${this._common("open_room",{unit:t})}
                    @click=${l=>Ae(l,e.navigation_path)}
                  >
                    <span class="cm-room-name">${t}</span>
                    <ha-icon
                      class="mv-drill-icon"
                      icon="mdi:chevron-right"
                      aria-hidden="true"
                    ></ha-icon>
                  </a>
                `:a?c`
                    <button
                      type="button"
                      class="cm-room-link"
                      @click=${()=>X(this,a)}
                    >
                      <span class="cm-room-name">${t}</span>
                      <span class="mv-sr-only"> (${s.open_details})</span>
                      <ha-icon
                        class="mv-drill-icon"
                        icon="mdi:information-outline"
                        aria-hidden="true"
                      ></ha-icon>
                    </button>
                  `:c`<span class="cm-room-static">${t}</span>`}
          ${r?A(this,{icon:r.icon,label:r.label,tone:r.tone,compact:!0,extraClass:"cm-mode-chip"}):m}
        </div>
      </div>
    `}_renderRow(e,t,r,o,a,s){let l=e.available===!0&&!s,n=e.entities??{},d=e.name.trim()||e.key,h=Be(e,o,a,s),y=l?g(e.supply_air_flow):null,u=l?g(e.extract_air_flow):null,_=y===null&&u!==null?p(n.extract_air_flow)??p(n.supply_air_flow):p(n.supply_air_flow)??p(n.extract_air_flow),v=j(this._widget.hass,_),f=Ne(y,u,r,v),M=f.split?this._t("airflow_aria",{supply:y!==null?E(y,!1,r,v):a.unknown,extract:u!==null?E(u,!1,r,v):a.unknown}):void 0,w=ke(e.navigation_path,this._config.room_navigation_enabled),I=w?void 0:ft(n,l),L=l?g(e.extract_air_temperature):null,$=p(n.extract_air_temperature),H=L!==null?z(L,1,r,R(this._widget.hass,$)):"\u2014",T=l?g(e.humidity_extract_air):null,k=l?e.mold_risk:null,ne=te(T,k),Xe=T!==null?N(T,0,r):"\u2014",oe=l&&T!==null?g(e.dew_point_extract_air):null,ae=R(this._widget.hass,p(n.dew_point_extract_air)),Ze=re(oe,o.dew_point_short,r,ae),qe=re(oe,o.dew_point_compact,r,ae),Je=k==="high"?"mdi:alert":k==="elevated"?"mdi:alert-outline":null,Qe=k==="high"?o.mold_risk_high_sr:k==="elevated"?o.mold_risk_elevated_sr:null,O=l?g(e.co2_extract_air):null,le=S(O),et=O!==null?`${b(O,r)}\xA0ppm`:"\u2014",se=l?g(e.voc_supply_air):null,ce=l?g(e.voc_extract_air):null,V=se??ce,tt=se!==null?p(n.voc_supply_air):ce!==null?p(n.voc_extract_air):void 0,me=ee(V),rt=V!==null?`${b(V,r)}\xA0ppm`:"\u2014",K=l?g(e.heat_recovery_efficiency):null,P=l?g(e.heat_recovery_power_w):null,it=K!==null?p(n.heat_recovery_efficiency)??p(n.heat_recovery_power):P!==null?p(n.heat_recovery_power):void 0,de=B(this._widget.hass,p(n.heat_recovery_power)),nt=K!==null?N(K,0,r):"\u2014",ot=P!==null?de!=="W"?fe(P,1,r,de):this._t("hrv_power_hint",{power:b(P,r)}):null,at=l&&typeof e.dehumidification_possible=="boolean"?e.dehumidification_possible:null,lt=!l&&e.initializing===!0&&!s;return c`
      <div class="cm-row ${l?"":lt?"is-initializing":"is-offline"}" role="row">
        ${this._renderRoomCell(e,d,h,w,I,a)}

        ${this._renderMetricCell(d,a.airflow,f.text,_,r,{subText:f.split?v:null,subAriaHidden:f.split,srValueText:M,extraCls:"cm-cell-airflow"})}

        ${t.hasTemp?this._renderMetricCell(d,o.col_temp,H,$,r,{srMetricLabel:a.temperature,showMobileLabel:!0}):m}

        ${t.hasHumidity?this._renderMetricCell(d,o.col_humidity,Xe,n.humidity_extract_air,r,{srMetricLabel:a.humidity,tone:ne,pill:ie(ne),subText:qe,title:Ze,riskIcon:Je,riskSrText:Qe,showMobileLabel:!0}):m}

        ${t.hasCo2?this._renderMetricCell(d,a.co2,et,n.co2_extract_air,r,{tone:le,pill:ie(le),showMobileLabel:!0}):m}

        ${t.hasVoc?this._renderMetricCell(d,a.voc,rt,tt,r,{tone:me,pill:ie(me),showMobileLabel:!0}):m}

        ${t.hasHrv?this._renderMetricCell(d,a.hrv,nt,it,r,{subText:ot,showMobileLabel:!0}):m}

        ${t.hasDehum?this._renderDehumCell(e,d,at,r,o,a):m}
      </div>
    `}render(){let e=this._lang(),{data:t,loading:r,error:o}=this._widget,a=Ee({loading:r,hasData:!!(t?.found&&t.units.length>0),error:o,lang:e,skeletonHeights:[24,42,42,42],onRetry:this._widget.retry,emptyIcon:"mdi:thermometer-lines"});if(a)return a;let s=t,l=G(J,e),n=G(Y,e),d=Oe(s.units),h=Q(d),y=Ve(h),u=We(d),_=s.gateway_connected===!1,v=d.length>Fe,f=v?je(d,_):d,M=v&&!this._showAllRooms?f.slice(0,Fe):f,w=f.length-M.length,I=ue(e),L=!_&&u.total>0&&u.initializing===u.total,$=_||u.tone==="red"?"error":u.tone==="amber"?"warn":L?"off":"primary",H=Ke(h),T=this._config.show_header===!1&&_;return c`
      <ha-card>
        ${this._renderHeader(s,d.length,u.offline,u.initializing,$,e,l,n)}
        ${Se(o,n.retry,this._widget.retry,"cm-post-error")}
        <div
          class="mv-alert-stack cm-offline-alert ${T?"":"is-empty"}"
          role="status"
          aria-live="polite"
        >
          ${T?Pe({severity:"error",icon:"mdi:lan-disconnect",title:n.gateway_offline}):m}
        </div>
        <div
          class="cm-table${v?" is-many-rooms":""}"
          role="table"
          data-cols=${y}
          aria-label=${l.title}
          style="--cm-cols:${H}"
        >
          <div class="cm-head-group" role="rowgroup">
            <div class="cm-head" role="row">
              <span class="cm-col-head is-room" role="columnheader">${n.room}</span>
              <span class="cm-col-head" role="columnheader">${n.airflow}</span>
              ${h.hasTemp?c`<span class="cm-col-head" role="columnheader" title=${n.temperature}>${l.col_temp}</span>`:m}
              ${h.hasHumidity?c`<span class="cm-col-head" role="columnheader" title=${n.humidity}>${l.col_humidity}</span>`:m}
              ${h.hasCo2?c`<span class="cm-col-head" role="columnheader">${n.co2}</span>`:m}
              ${h.hasVoc?c`<span class="cm-col-head" role="columnheader">${n.voc}</span>`:m}
              ${h.hasHrv?c`<span class="cm-col-head" role="columnheader" title=${n.heat_recovery}>${n.hrv}</span>`:m}
              ${h.hasDehum?c`<span class="cm-col-head is-center" role="columnheader" title=${l.col_dehum_aria}>${l.col_dehum}</span>`:m}
            </div>
          </div>
          <div class="cm-body" role="rowgroup">
            ${M.map(k=>this._renderRow(k,h,e,l,n,_))}
          </div>
        </div>
        ${v?c`
                <div class="cm-overflow-row">
                  <button
                    type="button"
                    class="mv-btn-secondary cm-overflow-toggle"
                    aria-expanded=${this._showAllRooms?"true":"false"}
                    @click=${()=>{this._showAllRooms=!this._showAllRooms}}
                  >
                    <ha-icon
                      icon=${this._showAllRooms?"mdi:chevron-up":"mdi:chevron-down"}
                      aria-hidden="true"
                    ></ha-icon>
                    <span>
                      ${this._showAllRooms?I?"Weniger anzeigen":"Show fewer rooms":I?`Alle ${b(f.length,e)} R\xE4ume anzeigen (+${b(w,e)})`:`Show all ${b(f.length,e)} rooms (+${b(w,e)})`}
                    </span>
                  </button>
                </div>
              `:m}
      </ha-card>
    `}};export{Ge as MeltemClimateMatrixCard};
