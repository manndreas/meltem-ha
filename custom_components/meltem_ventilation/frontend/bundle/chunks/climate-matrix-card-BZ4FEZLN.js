// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import"./chunk-WCEW25TP.js";import{j as W,k as Y,l as be}from"./chunk-TBT4MAD4.js";import{Aa as M,C as he,H as N,R as z,T as fe,U as _e,V as xe,a as ce,aa as B,b as me,ba as j,c,ca as F,ea as ve,f as m,fa as ge,ga as ye,pa as we,va as Ce,w as de,x as ue,xa as Me,y as pe,ya as $e,za as Te}from"./chunk-NQ2CIAPB.js";import{d as se}from"./chunk-AVGWQHU4.js";import{a as _,b as x,c as p,e as oe,l as k,m as le,n as V,o as I,p as C,r as L,z as O}from"./chunk-PJFY7XH3.js";var G={en:{title:"Room climate overview",rooms_offline:"{count} offline",col_temp:"Temp",col_humidity:"RH",col_dehum:"Drying",col_dehum_aria:"Dehumidification",mode_frost:"Frost",dehum_not_possible:"Drying not possible",dehum_tooltip_aria:"Dehumidification info for {unit}",open_details:"{unit}: open {metric} details",airflow_aria:"Supply {supply}, extract {extract}",hrv_power_hint:"{power} W",dew_point_short:"Dew pt. {value}",dew_point_compact:"DP {value}",mold_risk_elevated_sr:"Elevated moisture",mold_risk_high_sr:"Mold risk"},de:{title:"Raumklima-\xDCbersicht",rooms_offline:"{count} offline",col_temp:"Temp.",col_humidity:"rF",col_dehum:"Trocknen",col_dehum_aria:"Entfeuchtung",mode_frost:"Frost",dehum_not_possible:"Entfeuchtung nicht m\xF6glich",dehum_tooltip_aria:"Entfeuchtungs-Info f\xFCr {unit}",open_details:"{unit}: Details zu {metric} \xF6ffnen",airflow_aria:"Zuluft {supply}, Abluft {extract}",hrv_power_hint:"{power}\xA0W",dew_point_short:"Taupunkt {value}",dew_point_compact:"TP {value}",mold_risk_elevated_sr:"Erh\xF6hte Feuchte",mold_risk_high_sr:"Schimmelrisiko"}};var Qe=500,et=1e3,tt=30,rt=65,Re=["minmax(124px, 1.5fr)","minmax(68px, 0.85fr)"],Ie=[["hasTemp","minmax(56px, 0.72fr)"],["hasHumidity","minmax(68px, 0.78fr)"],["hasCo2","minmax(76px, 0.86fr)"],["hasVoc","minmax(72px, 0.82fr)"],["hasHrv","minmax(56px, 0.72fr)"],["hasDehum","minmax(40px, 0.48fr)"]];function g(i,e){if(!i||!Object.hasOwn(i,e))return!1;let t=i[e];return typeof t=="string"&&t.trim().length>0}function D(i){return _(i)?Math.round(i)||0:null}function ke(i){return i===null?"\u2014":i<0?`\u2212${Math.abs(i)}`:String(i)}function X(i){let e=!1,t=!1,r=!1,l=!1,o=!1,s=!1;for(let a of i){let n=a.entities;e||=_(a.extract_air_temperature)||g(n,"extract_air_temperature"),t||=_(a.humidity_extract_air)||g(n,"humidity_extract_air"),r||=_(a.co2_extract_air)||g(n,"co2_extract_air"),l||=_(a.voc_supply_air)||_(a.voc_extract_air)||g(n,"voc_supply_air")||g(n,"voc_extract_air"),o||=_(a.heat_recovery_efficiency)||_(a.heat_recovery_power_w)||g(n,"heat_recovery_efficiency")||g(n,"heat_recovery_power"),s||=typeof a.dehumidification_possible=="boolean"||g(n,"dehumidification_possible")}return{hasTemp:e,hasHumidity:t,hasCo2:r,hasVoc:l,hasHrv:o,hasDehum:s}}function it(i){let e=X([i]);return e.hasTemp||e.hasHumidity||e.hasCo2||e.hasVoc||e.hasHrv||e.hasDehum}function Le(i){let e=i.filter(it);return e.length>0?e:i}function Ae(i){let e=Re.length;for(let[t]of Ie)i[t]&&(e+=1);return e}function Se(i){let e=[...Re];for(let[t,r]of Ie)i[t]&&e.push(r);return e.join(" ")}function Ee(i){return _(i)?i>=et?"error":i>=Qe?"warn":"ok":"neutral"}function ze(i,e){return _(i)?e==="high"?"error":e==="elevated"||i<tt||i>=rt?"warn":"neutral":"neutral"}function Z(i,e,t,r="\xB0C"){return _(i)?fe(e,{value:L(i,1,t,r)}):null}function De(i,e){let t=D(i),r=D(e);return t===null&&r===null?{text:"\u2014",split:!1,known:!1}:t!==null&&r!==null&&t===r?{text:I(t),split:!1,known:!0}:{text:`${ke(t)}\u2191/${ke(r)}\u2193`,split:!0,known:!0}}function He(i,e,t,r=!1){if(!i.available)return r?null:i.initializing===!0?{label:t.initializing,tone:"neutral",icon:"mdi:progress-clock"}:{label:t.unavailable,tone:"error",icon:"mdi:lan-disconnect"};if(i.frost_protection_active===!0)return{label:e.mode_frost,tone:"info",icon:"mdi:snowflake-alert"};if(i.intensive_active===!0)return{label:t.intensive,tone:"warn",icon:"mdi:fan-plus"};switch(i.operation_mode?.trim()){case"automatic":return{label:t.mode_automatic,tone:"info",icon:"mdi:fan-auto"};case"humidity_control":return{label:t.humidity,tone:"info",icon:"mdi:water-percent"};case"co2_control":return{label:t.co2,tone:"info",icon:"mdi:molecule-co2"};case"unbalanced":return{label:t.mode_unbalanced,tone:"info",icon:"mdi:swap-horizontal"};case"off":return{label:t.mode_off,tone:"neutral",icon:"mdi:power"};default:{let l=D(i.supply_air_flow),o=D(i.extract_air_flow);return l===null&&o===null?{label:t.unknown,tone:"neutral",icon:"mdi:help-circle-outline"}:l===0&&o===0?{label:t.mode_off,tone:"neutral",icon:"mdi:power"}:l!==null&&o!==null&&l!==o?{label:t.mode_unbalanced,tone:"info",icon:"mdi:swap-horizontal"}:null}}}function Pe(i){let e=0,t=0,r=0;for(let o of i)o.available?z(o.co2_extract_air)==="error"&&(r+=1):o.initializing===!0?t+=1:e+=1;let l=e>0?"red":r>0?"amber":"green";return{total:i.length,offline:e,initializing:t,highCo2:r,tone:l}}function q(i,e=""){let t=e?`${e} `:"";return ce(`
    @container (max-width: ${i}px) {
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
        margin-block: 0;
        text-align: start;
        font-size: var(--mv-font-s);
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
  `)}var Ue=me`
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
    grid-template-columns: var(--cm-cols, minmax(124px, 1.5fr) minmax(68px, 0.85fr));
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
    grid-template-columns: var(--cm-cols, minmax(124px, 1.5fr) minmax(68px, 0.85fr));
    align-items: center;
    gap: 8px;
    padding: 9px 12px;
    border-radius: var(--mv-radius-m);
    background: var(--mv-surface-tonal);
    transition: background-color var(--mv-dur-fast) var(--mv-ease-standard);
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

  /* Compact stacked 2-line room layout matched to actual column-count track minima */
  ${q(639,'.cm-table[data-cols="8"]')}
  ${q(599,'.cm-table[data-cols="7"]')}
  ${q(559)}

  @media (prefers-reduced-motion: reduce) {
    .cm-row,
    .cm-room-link,
    .cm-val-btn,
    .cm-val-main {
      transition: none;
    }
  }
`;var nt=["extract_air_temperature","supply_air_flow","extract_air_flow","connectivity","data_health"],at=["connectivity","data_health","extract_air_temperature","supply_air_flow","extract_air_flow"];function J(i){return i==="warn"||i==="error"}function ot(i,e){let t=e?nt:at;for(let r of t){let l=p(oe(i,r));if(l)return l}}var Ke=class extends be{static{this._meta=se("meltem-climate-matrix-card")}static{this.styles=[de,pe,ue,he,Ue]}constructor(){super({subscribeType:O.subscribeClimateMatrix,fallbackType:O.climateMatrix,initialConfig:{}})}_normalizeConfig(e){return{type:W(e.type),show_header:Y(e.show_header),room_navigation_enabled:Y(e.room_navigation_enabled),language:W(e.language)}}_watchKey(){let e=this._widget.data;return e?.found?xe(this._widget.hass?.states,[e.outdoor_temperature_entity_id,...e.units.flatMap(t=>Object.values(t.entities??{}))]):""}_hassReactivitySignature(e){let t=this._widget.data;if(!t?.found)return"";let r=[C(e,p(t.outdoor_temperature_entity_id))];for(let l of t.units)r.push(C(e,p(l.entities?.extract_air_temperature)),C(e,p(l.entities?.dew_point_extract_air)));return r.join("|")}_t(e,t){return B(G,this._lang(),e,t)}_common(e,t){return B(N,this._lang(),e,t)}_renderHeader(e,t,r,l,o,s,a,n){if(this._config.show_header===!1)return m;let d=x(e.outdoor_air_temperature),h=p(e.outdoor_temperature_entity_id),v=C(this._widget.hass,h),u=d!==null?this._common("outdoor_temp_chip",{temp:L(d,1,s,v)}):null,f=e.gateway_connected!==!1&&r===0&&(l>0||e.initializing===!0);return $e({icon:"mdi:thermometer-lines",badgeTone:o,title:a.title,heading:!0,trailing:c`
        <div class="cm-header-meta">
          ${u?M(this,{entityId:h,icon:"mdi:weather-partly-cloudy",label:u,compact:!0}):m}
          ${e.gateway_connected===!1?M(this,{icon:"mdi:lan-disconnect",label:n.gateway_offline,tone:"error",compact:!0}):r>0?M(this,{icon:"mdi:lan-disconnect",label:this._t("rooms_offline",{count:k(r,s)}),tone:"error",compact:!0}):f?M(this,{icon:"mdi:progress-clock",label:n.initializing,compact:!0,muted:!0}):M(this,{label:t===1?n.rooms_count_one:this._common("rooms_count",{count:k(t,s)}),compact:!0,muted:!0})}
        </div>
      `})}_renderMetricCell(e,t,r,l,o,s){let a=s?.tone??"neutral",n=r==="\u2014",d=s?.subText??null,h=s?.title?.trim()||"",v=n?null:s?.riskIcon??null,u=n?null:s?.riskSrText??null,f=n?" is-muted":we(a),$=s?.pill&&!n?" is-pill":"",y=!n||d?p(l):void 0,b=s?.srMetricLabel??t,w=y?this._t("open_details",{unit:e,metric:b}):null,T=s?.showMobileLabel?"cm-cell-lbl":"cm-cell-lbl mv-sr-only",A=v?c`<ha-icon class="cm-risk-icon" icon=${v} aria-hidden="true"></ha-icon>`:m,S=c`
      <span class="cm-val-inner">
        <span class=${T}>${s?.showMobileLabel?t:b} </span>
        ${s?.srValueText?c`
                <span class="cm-val-main${f}${$}" aria-hidden="true">${r}</span>
                <span class="mv-sr-only">${s.srValueText}</span>
              `:c`<span class="cm-val-main${f}${$}">${A}${r}</span>`}
        ${u?c`<span class="mv-sr-only"> (${u})</span>`:m}
        ${d?c` <span class="cm-val-sub" aria-hidden=${s?.subAriaHidden?"true":m}>${d}</span>`:m}
        ${w?c`<span class="mv-sr-only">${le(o)}${w}</span>`:m}
      </span>
    `;return c`
      <div class="cm-cell${s?.extraCls?` ${s.extraCls}`:""}" role="cell">
        ${y?c`
                <button
                  type="button"
                  class="cm-val-btn"
                  title=${h||m}
                  @click=${()=>F(this,y)}
                >
                  ${S}
                </button>
              `:c`<span class="cm-val-static" title=${h||m}>${S}</span>`}
      </div>
    `}_renderDehumCell(e,t,r,l,o,s){if(r===null)return c`
        <div class="cm-cell cm-cell-dehum" role="cell">
          <span class="cm-val-static">
            <span class="cm-val-inner">
              <span class="cm-cell-lbl">${o.col_dehum} </span>
              <span class="mv-sr-only">${o.col_dehum_aria} </span>
              <span class="cm-val-main is-muted">—</span>
            </span>
          </span>
        </div>
      `;let a=_e(r,e.absolute_humidity_supply_air,e.absolute_humidity_extract_air,l),n=r?s.dehumidify_possible:o.dehum_not_possible,d=r?"mdi:water-minus-outline":"mdi:water-off-outline";return c`
      <div class="cm-cell cm-cell-dehum" role="cell">
        <span class="cm-dehum-wrap">
          <span class="cm-cell-lbl">${o.col_dehum}</span>
          <ha-icon
            class="cm-dehum-icon ${r?"is-ok":"is-muted"}"
            icon=${d}
            aria-hidden="true"
          ></ha-icon>
          <span class="mv-sr-only">${n}</span>
          <mv-tooltip
            .text=${a}
            .label=${this._t("dehum_tooltip_aria",{unit:t})}
          ></mv-tooltip>
        </span>
      </div>
    `}_renderRoomCell(e,t,r,l,o,s){return c`
      <div class="cm-room-cell" role="rowheader">
        <div class="cm-room-head">
          ${l?c`
                  <a
                    class="cm-room-link"
                    href=${ge(e.navigation_path,this)}
                    aria-label=${this._common("open_room",{unit:t})}
                    @click=${a=>ye(a,e.navigation_path)}
                  >
                    <span class="cm-room-name">${t}</span>
                    <ha-icon
                      class="mv-drill-icon"
                      icon="mdi:chevron-right"
                      aria-hidden="true"
                    ></ha-icon>
                  </a>
                `:o?c`
                    <button
                      type="button"
                      class="cm-room-link"
                      @click=${()=>F(this,o)}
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
          ${r?M(this,{icon:r.icon,label:r.label,tone:r.tone,compact:!0,extraClass:"cm-mode-chip"}):m}
        </div>
      </div>
    `}_renderRow(e,t,r,l,o,s){let a=e.available===!0,n=e.entities??{},d=e.name.trim()||e.key,h=He(e,l,o,s),v=a?x(e.supply_air_flow):null,u=a?x(e.extract_air_flow):null,f=De(v,u),$=v===null&&u!==null?p(n.extract_air_flow)??p(n.supply_air_flow):p(n.supply_air_flow)??p(n.extract_air_flow),y=f.split?this._t("airflow_aria",{supply:v!==null?I(v):o.unknown,extract:u!==null?I(u):o.unknown}):void 0,b=ve(e.navigation_path,this._config.room_navigation_enabled),w=b?void 0:ot(n,a),T=a?x(e.extract_air_temperature):null,A=p(n.extract_air_temperature),S=T!==null?L(T,1,r,C(this._widget.hass,A)):"\u2014",E=a?x(e.humidity_extract_air):null,R=a?e.mold_risk:null,Q=ze(E,R),Ve=E!==null?V(E,0,r):"\u2014",ee=a&&E!==null?x(e.dew_point_extract_air):null,te=C(this._widget.hass,p(n.dew_point_extract_air)),Oe=Z(ee,l.dew_point_short,r,te),Ne=Z(ee,l.dew_point_compact,r,te),Be=R==="high"?"mdi:alert":R==="elevated"?"mdi:alert-outline":null,je=R==="high"?l.mold_risk_high_sr:R==="elevated"?l.mold_risk_elevated_sr:null,H=a?x(e.co2_extract_air):null,re=z(H),Fe=H!==null?`${k(H,r)}\xA0ppm`:"\u2014",ie=a?x(e.voc_supply_air):null,ne=a?x(e.voc_extract_air):null,P=ie??ne,We=ie!==null?p(n.voc_supply_air):ne!==null?p(n.voc_extract_air):void 0,ae=Ee(P),Ye=P!==null?`${k(P,r)}\xA0ppm`:"\u2014",U=a?x(e.heat_recovery_efficiency):null,K=a?x(e.heat_recovery_power_w):null,Ge=U!==null?p(n.heat_recovery_efficiency)??p(n.heat_recovery_power):K!==null?p(n.heat_recovery_power):void 0,Xe=U!==null?V(U,0,r):"\u2014",Ze=K!==null?this._t("hrv_power_hint",{power:k(K,r)}):null,qe=a&&typeof e.dehumidification_possible=="boolean"?e.dehumidification_possible:null,Je=!a&&e.initializing===!0&&!s;return c`
      <div class="cm-row ${a?"":Je?"is-initializing":"is-offline"}" role="row">
        ${this._renderRoomCell(e,d,h,b,w,o)}

        ${this._renderMetricCell(d,o.airflow,f.text,$,r,{subText:f.split?o.m3h_unit:null,subAriaHidden:f.split,srValueText:y,extraCls:"cm-cell-airflow"})}

        ${t.hasTemp?this._renderMetricCell(d,l.col_temp,S,A,r,{srMetricLabel:o.temperature,showMobileLabel:!0}):m}

        ${t.hasHumidity?this._renderMetricCell(d,l.col_humidity,Ve,n.humidity_extract_air,r,{srMetricLabel:o.humidity,tone:Q,pill:J(Q),subText:Ne,title:Oe,riskIcon:Be,riskSrText:je,showMobileLabel:!0}):m}

        ${t.hasCo2?this._renderMetricCell(d,o.co2,Fe,n.co2_extract_air,r,{tone:re,pill:J(re),showMobileLabel:!0}):m}

        ${t.hasVoc?this._renderMetricCell(d,o.voc,Ye,We,r,{tone:ae,pill:J(ae),showMobileLabel:!0}):m}

        ${t.hasHrv?this._renderMetricCell(d,o.hrv,Xe,Ge,r,{subText:Ze,showMobileLabel:!0}):m}

        ${t.hasDehum?this._renderDehumCell(e,d,qe,r,l,o):m}
      </div>
    `}render(){let e=this._lang(),{data:t,loading:r,error:l}=this._widget,o=Me({loading:r,hasData:!!(t?.found&&t.units.length>0),error:l,lang:e,skeletonHeights:[24,42,42,42],onRetry:this._widget.retry,emptyIcon:"mdi:thermometer-lines"});if(o)return o;let s=t,a=j(G,e),n=j(N,e),d=Le(s.units),h=X(d),v=Ae(h),u=Pe(d),f=s.gateway_connected===!1,$=!f&&u.total>0&&u.initializing===u.total,y=f||u.tone==="red"?"error":u.tone==="amber"?"warn":$?"off":"primary",b=Se(h),w=this._config.show_header===!1&&f;return c`
      <ha-card>
        ${this._renderHeader(s,d.length,u.offline,u.initializing,y,e,a,n)}
        ${Ce(l,n.retry,this._widget.retry,"cm-post-error")}
        <div
          class="mv-alert-stack cm-offline-alert ${w?"":"is-empty"}"
          role="status"
          aria-live="polite"
        >
          ${w?Te({severity:"error",icon:"mdi:lan-disconnect",title:n.gateway_offline}):m}
        </div>
        <div
          class="cm-table"
          role="table"
          data-cols=${v}
          aria-label=${a.title}
          style="--cm-cols:${b}"
        >
          <div class="cm-head-group" role="rowgroup">
            <div class="cm-head" role="row">
              <span class="cm-col-head is-room" role="columnheader">${n.room}</span>
              <span class="cm-col-head" role="columnheader">${n.airflow}</span>
              ${h.hasTemp?c`<span class="cm-col-head" role="columnheader" title=${n.temperature}>${a.col_temp}</span>`:m}
              ${h.hasHumidity?c`<span class="cm-col-head" role="columnheader" title=${n.humidity}>${a.col_humidity}</span>`:m}
              ${h.hasCo2?c`<span class="cm-col-head" role="columnheader">${n.co2}</span>`:m}
              ${h.hasVoc?c`<span class="cm-col-head" role="columnheader">${n.voc}</span>`:m}
              ${h.hasHrv?c`<span class="cm-col-head" role="columnheader" title=${n.heat_recovery}>${n.hrv}</span>`:m}
              ${h.hasDehum?c`<span class="cm-col-head is-center" role="columnheader" title=${a.col_dehum_aria}>${a.col_dehum}</span>`:m}
            </div>
          </div>
          <div class="cm-body" role="rowgroup">
            ${d.map(T=>this._renderRow(T,h,e,a,n,f))}
          </div>
        </div>
      </ha-card>
    `}};export{Ke as MeltemClimateMatrixCard};
