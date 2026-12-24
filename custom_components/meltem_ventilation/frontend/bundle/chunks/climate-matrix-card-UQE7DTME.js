// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import"./chunk-ULJGWYED.js";import{F as V,K as T,L as u,M as g,N as v,O as j,P as N,W as B,Y as O,Z as W,_ as F,a as A,b as n,e as s,g as I,i as H,m as P,q as U,u as z,w as K,x as p}from"./chunk-L2NUCJMP.js";import"./chunk-LABZDZA5.js";import{c as R,f as S,g as C,i as $,j as M,m as D,n as E,p as L}from"./chunk-NDTPOFRI.js";var b={en:{title:"Room climate overview",rooms_offline:"{count} offline",col_temp:"Temp",col_humidity:"RH",col_dehum:"Dry",mode_unbalanced:"Split",mode_frost:"Frost",dehum_not_possible:"Drying not possible",dehum_tooltip_aria:"Dehumidification info for {unit}",open_details:"{unit}: open {metric} details",airflow_aria:"Supply {supply}, extract {extract}",hrv_power_hint:"{power} W"},de:{title:"Raumklima-\xDCbersicht",rooms_offline:"{count} offline",col_temp:"Temp.",col_humidity:"rF",col_dehum:"Entf.",mode_unbalanced:"Unbal.",mode_frost:"Frost",dehum_not_possible:"Entfeuchtung nicht m\xF6glich",dehum_tooltip_aria:"Entfeuchtungs-Info f\xFCr {unit}",open_details:"{unit}: Details zu {metric} \xF6ffnen",airflow_aria:"Zuluft {supply}, Abluft {extract}",hrv_power_hint:"{power}\xA0W"}};function Y(a){let e=!1,t=!1,l=!1,i=!1,r=!1,c=!1;for(let o of a)(o.extract_air_temperature!==null||o.entities.extract_air_temperature)&&(e=!0),(o.humidity_extract_air!==null||o.entities.humidity_extract_air)&&(t=!0),(o.co2_extract_air!==null||o.entities.co2_extract_air)&&(l=!0),(o.voc_supply_air!==null||o.voc_extract_air!==null||o.entities.voc_supply_air||o.entities.voc_extract_air)&&(i=!0),(o.heat_recovery_efficiency!==null||o.entities.heat_recovery_efficiency)&&(r=!0),(o.dehumidification_possible!==null||o.entities.dehumidification_possible)&&(c=!0);return{hasTemp:e,hasHumidity:t,hasCo2:l,hasVoc:i,hasHrv:r,hasDehum:c}}function X(a){let e=2;return a.hasTemp&&(e+=1),a.hasHumidity&&(e+=1),a.hasCo2&&(e+=1),a.hasVoc&&(e+=1),a.hasHrv&&(e+=1),a.hasDehum&&(e+=1),e}function G(a){let e=["minmax(124px, 1.5fr)","minmax(68px, 0.85fr)"];return a.hasTemp&&e.push("minmax(56px, 0.72fr)"),a.hasHumidity&&e.push("minmax(52px, 0.64fr)"),a.hasCo2&&e.push("minmax(76px, 0.86fr)"),a.hasVoc&&e.push("minmax(72px, 0.82fr)"),a.hasHrv&&e.push("minmax(56px, 0.72fr)"),a.hasDehum&&e.push("minmax(40px, 0.48fr)"),e.join(" ")}function Z(a){return a===null?"neutral":a>1200?"error":a>=800?"warn":"ok"}function q(a){return a===null?"neutral":a>=1e3?"error":a>=500?"warn":"ok"}function k(a){return a===null?"neutral":a<30||a>=65?"warn":"neutral"}function J(a,e){if(a===null&&e===null)return{text:"\u2014",split:!1,known:!1};if(a!==null&&e!==null&&a===e)return{text:`${a}\xA0m\xB3/h`,split:!1,known:!0};let t=a!==null?String(a):"\u2014",l=e!==null?String(e):"\u2014";return{text:`${t}\u2191/${l}\u2193`,split:!0,known:!0}}function Q(a,e,t){if(!a.available)return{label:t.unavailable,tone:"error",icon:"mdi:lan-disconnect"};if(a.frost_protection_active===!0)return{label:e.mode_frost,tone:"info",icon:"mdi:snowflake-alert"};if(a.intensive_active===!0)return{label:t.intensive,tone:"warn",icon:"mdi:fan-plus"};switch(a.operation_mode){case"automatic":return{label:t.mode_automatic,tone:"info",icon:"mdi:fan-auto"};case"humidity_control":return{label:t.humidity,tone:"info",icon:"mdi:water-percent"};case"co2_control":return{label:t.co2,tone:"info",icon:"mdi:molecule-co2"};case"unbalanced":return{label:e.mode_unbalanced,tone:"info",icon:"mdi:swap-horizontal"};case"off":return{label:t.mode_off,tone:"neutral",icon:"mdi:power-off"};default:{let l=a.supply_air_flow,i=a.extract_air_flow;return l===null&&i===null?{label:t.unknown,tone:"neutral",icon:"mdi:help-circle-outline"}:l===0&&i===0?{label:t.mode_off,tone:"neutral",icon:"mdi:power-off"}:l!==null&&i!==null&&l!==i?{label:e.mode_unbalanced,tone:"info",icon:"mdi:swap-horizontal"}:{label:t.mode_manual,tone:"ok",icon:"mdi:fan"}}}}function ee(a){let e=0,t=0;for(let i of a)i.available?i.co2_extract_air!==null&&i.co2_extract_air>1200&&(t+=1):e+=1;let l=e>0?"red":t>0?"amber":"green";return{total:a.length,offline:e,highCo2:t,tone:l}}function te(a,e,t){return V(a.dehumidification_possible,a.absolute_humidity_supply_air,a.absolute_humidity_extract_air,t)}var ae=A`
  .cm-title {
    margin: 0;
  }

  .cm-header-meta {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    max-width: 100%;
  }

  .cm-post-error {
    margin-bottom: 10px;
  }

  .cm-table {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--mv-divider);
    border-radius: var(--mv-radius-m);
    overflow: visible;
  }

  .cm-head-group {
    display: block;
  }

  .cm-head {
    display: grid;
    grid-template-columns: var(--cm-cols);
    align-items: center;
    gap: 5px;
    padding: 7px 10px;
    background: var(--mv-surface-subtle);
    border-bottom: 1px solid var(--mv-divider);
    border-start-start-radius: calc(var(--mv-radius-m) - 1px);
    border-start-end-radius: calc(var(--mv-radius-m) - 1px);
  }

  .cm-col-head {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    text-align: end;
    line-height: 1.2;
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
  }

  .cm-row {
    display: grid;
    grid-template-columns: var(--cm-cols);
    align-items: center;
    gap: 5px;
    padding: 8px 10px;
    border-bottom: 1px solid var(--mv-divider);
    transition: background-color 120ms ease;
  }

  .cm-row:last-child {
    border-bottom: none;
  }

  .cm-row.is-offline {
    background: color-mix(in srgb, var(--error-color, #e53935) 6%, transparent);
  }

  .cm-room-cell {
    min-width: 0;
  }

  .cm-room-head {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 6px;
    min-width: 0;
  }

  .cm-room-link {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    max-width: 100%;
    min-height: 28px;
    padding: 2px 4px;
    margin-block: -2px;
    margin-inline-start: -4px;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--primary-text-color);
    font: inherit;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    cursor: pointer;
    text-align: start;
    text-decoration: none;
    transition: color 120ms ease;
  }

  .cm-room-link:hover {
    color: var(--mv-primary-ink);
  }

  .cm-room-link:hover .mv-drill-icon {
    opacity: 1;
    color: var(--mv-primary-accent);
  }

  .cm-room-static {
    display: inline-flex;
    align-items: center;
    min-height: 28px;
    min-width: 0;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color);
  }

  .cm-room-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .cm-mode-chip {
    flex-shrink: 0;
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

  .cm-val-btn,
  .cm-val-static {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    min-height: 28px;
    padding: 2px 4px;
    margin: -2px -4px;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--primary-text-color);
    font: inherit;
    font-size: var(--mv-font-s);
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
    cursor: pointer;
    transition: background-color 120ms ease;
  }

  .cm-val-btn:hover {
    background: var(--mv-hover-bg);
  }

  .cm-cell-lbl {
    display: none;
    font-size: var(--mv-font-xs);
    font-weight: 500;
    color: var(--mv-subtle-muted);
  }

  .cm-val-main {
    font-weight: 600;
    color: var(--primary-text-color);
    transition: color 120ms ease;
  }

  .cm-val-btn:hover .cm-val-main:not(.is-pill) {
    color: var(--mv-primary-ink);
  }

  .cm-val-main.is-muted {
    font-weight: 500;
    color: var(--mv-subtle-muted);
  }

  .cm-val-main.is-pill {
    display: inline-flex;
    align-items: center;
    /* +1px top / -1px bottom optical offset matching .mv-chip.is-compact. */
    padding: 3px 7px 1px;
    border-radius: var(--mv-radius-pill);
    font-size: var(--mv-font-xs);
    border: 1px solid var(--mv-divider);
  }

  .cm-val-main.is-pill.is-warn {
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 14%, transparent);
    border-color: color-mix(in srgb, var(--warning-color, #f59e0b) 42%, transparent);
    color: var(--primary-text-color);
  }

  .cm-val-main.is-pill.is-error {
    background: color-mix(in srgb, var(--error-color, #e53935) 14%, transparent);
    border-color: color-mix(in srgb, var(--error-color, #e53935) 44%, transparent);
    color: var(--primary-text-color);
  }

  .cm-val-sub {
    font-size: var(--mv-font-xs);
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
    opacity: 0.72;
  }

  /* Compact stacked 2-line room layout matched to actual column-count track minima */
  @container (max-width: 619px) {
    .cm-table[data-cols="8"] .cm-head-group,
    .cm-table[data-cols="8"] .cm-head {
      display: none;
    }

    .cm-table[data-cols="8"] .cm-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
      padding: 9px 10px;
    }

    .cm-table[data-cols="8"] .cm-room-cell {
      flex: 1 1 160px;
      min-width: 0;
    }

    .cm-table[data-cols="8"] .cm-cell-airflow {
      margin-inline-start: auto;
      flex-shrink: 0;
    }

    .cm-table[data-cols="8"] .cm-cell:not(.cm-cell-airflow),
    .cm-table[data-cols="8"] .cm-cell-dehum {
      justify-content: flex-start;
    }

    .cm-table[data-cols="8"] .cm-val-btn,
    .cm-table[data-cols="8"] .cm-val-static {
      margin-block: 0;
      text-align: start;
      font-size: var(--mv-font-xs);
    }

    .cm-table[data-cols="8"] .cm-val-inner {
      flex-direction: row;
      align-items: baseline;
      gap: 4px;
    }

    .cm-table[data-cols="8"] .cm-cell-lbl {
      display: inline;
    }

    .cm-table[data-cols="8"] .cm-cell-lbl.is-mobile-sr {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
      border: 0;
    }
  }

  @container (max-width: 579px) {
    .cm-table[data-cols="7"] .cm-head-group,
    .cm-table[data-cols="7"] .cm-head {
      display: none;
    }

    .cm-table[data-cols="7"] .cm-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
      padding: 9px 10px;
    }

    .cm-table[data-cols="7"] .cm-room-cell {
      flex: 1 1 160px;
      min-width: 0;
    }

    .cm-table[data-cols="7"] .cm-cell-airflow {
      margin-inline-start: auto;
      flex-shrink: 0;
    }

    .cm-table[data-cols="7"] .cm-cell:not(.cm-cell-airflow),
    .cm-table[data-cols="7"] .cm-cell-dehum {
      justify-content: flex-start;
    }

    .cm-table[data-cols="7"] .cm-val-btn,
    .cm-table[data-cols="7"] .cm-val-static {
      margin-block: 0;
      text-align: start;
      font-size: var(--mv-font-xs);
    }

    .cm-table[data-cols="7"] .cm-val-inner {
      flex-direction: row;
      align-items: baseline;
      gap: 4px;
    }

    .cm-table[data-cols="7"] .cm-cell-lbl {
      display: inline;
    }

    .cm-table[data-cols="7"] .cm-cell-lbl.is-mobile-sr {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
      border: 0;
    }
  }

  @container (max-width: 559px) {
    .cm-head-group,
    .cm-head {
      display: none;
    }

    .cm-row {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 12px;
      padding: 9px 10px;
    }

    .cm-room-cell {
      flex: 1 1 160px;
      min-width: 0;
    }

    .cm-cell-airflow {
      margin-inline-start: auto;
      flex-shrink: 0;
    }

    .cm-cell:not(.cm-cell-airflow),
    .cm-cell-dehum {
      justify-content: flex-start;
    }

    .cm-val-btn,
    .cm-val-static {
      margin-block: 0;
      text-align: start;
      font-size: var(--mv-font-xs);
    }

    .cm-val-inner {
      flex-direction: row;
      align-items: baseline;
      gap: 4px;
    }

    .cm-cell-lbl {
      display: inline;
    }

    .cm-cell-lbl.is-mobile-sr {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
      border: 0;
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
`;var _=L("meltem-climate-matrix-card"),pe="meltem_ventilation/climate_matrix",ue="meltem_ventilation/subscribe_climate_matrix";function ie(a){switch(a){case"ok":return" is-ok";case"warn":return" is-warn";case"error":return" is-error";case"info":return" is-info";default:return""}}var re=class extends I{static{this.styles=[H,P,U,z,ae]}static{this.properties={_config:{state:!0}}}constructor(){super(),this._config={},this._widget=new K(this,{subscribeType:ue,fallbackType:pe,getParams:()=>({language:T(this._widget.hass,this._config.language)}),getWatchKey:()=>this._watchKey()})}static getStubConfig(){return _.stubConfig()}static getConfigForm(){return _.configForm?_.configForm():{schema:[]}}setConfig(e){let t=e&&typeof e=="object"?e:{};this._config={...t,room_navigation_enabled:typeof t.room_navigation_enabled=="boolean"?t.room_navigation_enabled:void 0,language:typeof t.language=="string"&&t.language.trim()||void 0},this._widget.resetForConfig(!1)}set hass(e){this._widget.setHass(e)}get hass(){return this._widget.hass??void 0}getCardSize(){return D(_)}getGridOptions(){return E(_)}_watchKey(){let e=this._widget.hass?.states,t=this._widget.data;if(!e||!t?.found)return"";let l=new Set;t.outdoor_temperature_entity_id&&l.add(t.outdoor_temperature_entity_id);for(let i of t.units)for(let r of Object.values(i.entities??{}))r&&l.add(r);return Array.from(l).sort().map(i=>`${i}:${e[i]?.state??""}:${e[i]?.last_updated??""}`).join("|")}_locale(){return T(this._widget.hass,this._config.language,this._widget.data?.language)}_lang(){return this._locale()}_t(e,t){return u(b,this._lang(),e,t)}_common(e,t){return u(p,this._lang(),e,t)}_canNavigateRoom(e){return e?this._config.room_navigation_enabled===!0||e.startsWith("/"):!1}_roomHref(e){let t=typeof window<"u"?window.location?.pathname??"":"";return j(t,e)}_navigateLink(e,t){t&&(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button!==0||(e.preventDefault(),N(t)))}_renderHeader(e,t){if(this._config.show_header===!1)return s;let l=this._locale(),i=e.outdoor_air_temperature,r=e.outdoor_temperature_entity_id,c=$(this._widget.hass,r),o=i!==null?this._common("outdoor_temp_chip",{temp:M(i,1,l,c)}):null;return n`
      <div class="mv-card-header">
        <h2 class="mv-card-title cm-title">
          <ha-icon icon="mdi:thermometer-lines" aria-hidden="true"></ha-icon>
          <span>${this._t("title")}</span>
        </h2>
        <div class="cm-header-meta">
          ${o?r?n`
                    <button
                      type="button"
                      class="mv-chip is-compact"
                      @click=${()=>v(this,r)}
                    >
                      <ha-icon icon="mdi:weather-partly-cloudy" aria-hidden="true"></ha-icon>
                      <span>${o}</span>
                    </button>
                  `:n`
                    <span class="mv-chip is-compact">
                      <ha-icon icon="mdi:weather-partly-cloudy" aria-hidden="true"></ha-icon>
                      <span>${o}</span>
                    </span>
                  `:s}
          ${t>0?n`
                  <span class="mv-chip is-compact is-error">
                    <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
                    <span>${this._t("rooms_offline",{count:t})}</span>
                  </span>
                `:n`
                  <span class="mv-chip is-compact is-muted">
                    ${e.units.length===1?this._common("rooms_count_one"):this._common("rooms_count",{count:e.units.length})}
                  </span>
                `}
        </div>
      </div>
    `}_renderMetricCell(e,t,l,i,r){let c=r?.tone??"neutral",o=l==="\u2014",m=o?" is-muted":ie(c),h=r?.pill&&!o?" is-pill":"",f=!!(i&&!o),d=this._t("open_details",{unit:e,metric:t}),y=r?.showMobileLabel?"cm-cell-lbl":"cm-cell-lbl is-mobile-sr",w=S(this._lang()),x=n`
      <span class="cm-val-inner">
        <span class=${y}>${t} </span>
        ${r?.srValueText?n`
                <span class="cm-val-main${m}${h}" aria-hidden="true">${l}</span>
                <span class="mv-sr-only">${r.srValueText}</span>
              `:n`<span class="cm-val-main${m}${h}">${l}</span>`}
        ${r?.subText?n` <span class="cm-val-sub">${r.subText}</span>`:s}
        ${f?n`<span class="mv-sr-only">${w}${d}</span>`:s}
      </span>
    `;return n`
      <div class="cm-cell${r?.extraCls?` ${r.extraCls}`:""}" role="cell">
        ${f&&i?n`
                <button
                  type="button"
                  class="cm-val-btn"
                  @click=${()=>v(this,i)}
                >
                  ${x}
                </button>
              `:n`<span class="cm-val-static">${x}</span>`}
      </div>
    `}_renderDehumCell(e){let t=this._lang(),l=this._locale(),i=g(b,t),r=e.dehumidification_possible;if(r===null)return n`
        <div class="cm-cell cm-cell-dehum" role="cell">
          <span class="cm-val-static">
            <span class="cm-val-inner">
              <span class="cm-cell-lbl is-mobile-sr">${i.col_dehum} </span>
              <span class="cm-val-main is-muted">—</span>
            </span>
          </span>
        </div>
      `;let c=te(e,i,l),o=r?this._common("dehumidify_possible"):i.dehum_not_possible;return n`
      <div class="cm-cell cm-cell-dehum" role="cell">
        <span class="cm-dehum-wrap">
          <ha-icon
            class="cm-dehum-icon ${r?"is-ok":"is-muted"}"
            icon=${r?"mdi:water-minus-outline":"mdi:water-off-outline"}
            aria-hidden="true"
          ></ha-icon>
          <span class="mv-sr-only">${o}</span>
          <mv-tooltip
            text=${c}
            label=${this._t("dehum_tooltip_aria",{unit:e.name})}
          ></mv-tooltip>
        </span>
      </div>
    `}_renderRow(e,t){let l=this._lang(),i=this._locale(),r=g(b,l),c=g(p,l),o=Q(e,r,c),m=J(e.supply_air_flow,e.extract_air_flow),h=this._canNavigateRoom(e.navigation_path),f=e.entities.extract_air_temperature??e.entities.supply_air_flow??e.entities.connectivity,d=e.voc_supply_air??e.voc_extract_air,y=e.entities.voc_supply_air??e.entities.voc_extract_air,w=$(this._widget.hass,e.entities.extract_air_temperature),x=e.extract_air_temperature!==null?M(e.extract_air_temperature,1,i,w):"\u2014",oe=e.humidity_extract_air!==null?C(e.humidity_extract_air,0,i):"\u2014",ne=e.co2_extract_air!==null?`${e.co2_extract_air}\xA0ppm`:"\u2014",le=d!==null?`${d}\xA0ppm`:"\u2014",se=e.heat_recovery_efficiency!==null?C(e.heat_recovery_efficiency,0,i):"\u2014",ce=e.heat_recovery_power_w!==null?this._t("hrv_power_hint",{power:R(e.heat_recovery_power_w,0,i)}):null,me=m.split&&e.supply_air_flow!==null&&e.extract_air_flow!==null?this._t("airflow_aria",{supply:`${e.supply_air_flow}\xA0m\xB3/h`,extract:`${e.extract_air_flow}\xA0m\xB3/h`}):void 0;return n`
      <div class="cm-row ${e.available?"":"is-offline"}" role="row">
        <div class="cm-room-cell" role="rowheader">
          <div class="cm-room-head">
            ${h?n`
                    <a
                      class="cm-room-link"
                      href=${this._roomHref(e.navigation_path)}
                      aria-label=${this._common("open_room",{unit:e.name})}
                      @click=${de=>this._navigateLink(de,e.navigation_path)}
                    >
                      <span class="cm-room-name">${e.name}</span>
                      <ha-icon
                        class="mv-drill-icon"
                        icon="mdi:chevron-right"
                        aria-hidden="true"
                      ></ha-icon>
                    </a>
                  `:f?n`
                      <button
                        type="button"
                        class="cm-room-link"
                        @click=${()=>v(this,f)}
                      >
                        <span class="cm-room-name">${e.name}</span>
                        <span class="mv-sr-only"> (${c.open_details})</span>
                        <ha-icon
                          class="mv-drill-icon"
                          icon="mdi:information-outline"
                          aria-hidden="true"
                        ></ha-icon>
                      </button>
                    `:n`<span class="cm-room-static">${e.name}</span>`}
            <span class="mv-chip is-compact cm-mode-chip${ie(o.tone)}">
              <ha-icon icon=${o.icon} aria-hidden="true"></ha-icon>
              <span>${o.label}</span>
            </span>
          </div>
        </div>

        ${this._renderMetricCell(e.name,c.airflow,m.text,e.entities.supply_air_flow??e.entities.extract_air_flow,{srValueText:me,extraCls:"cm-cell-airflow"})}

        ${t.hasTemp?this._renderMetricCell(e.name,r.col_temp,x,e.entities.extract_air_temperature):s}

        ${t.hasHumidity?this._renderMetricCell(e.name,r.col_humidity,oe,e.entities.humidity_extract_air,{tone:k(e.humidity_extract_air),pill:k(e.humidity_extract_air)==="warn"}):s}

        ${t.hasCo2?this._renderMetricCell(e.name,c.co2,ne,e.entities.co2_extract_air,{tone:Z(e.co2_extract_air),pill:e.co2_extract_air!==null&&e.co2_extract_air>=800,showMobileLabel:!0}):s}

        ${t.hasVoc?this._renderMetricCell(e.name,c.voc,le,y,{tone:q(d),pill:d!==null&&d>=500,showMobileLabel:!0}):s}

        ${t.hasHrv?this._renderMetricCell(e.name,c.hrv,se,e.entities.heat_recovery_efficiency,{subText:ce,showMobileLabel:!0}):s}

        ${t.hasDehum?this._renderDehumCell(e):s}
      </div>
    `}render(){let e=this._lang(),{data:t,loading:l,error:i}=this._widget;if(l&&!t)return n`
        <ha-card class="is-chrome-state">
          ${F([24,42,42,42],u(p,e,"loading"))}
        </ha-card>
      `;if(i&&!t)return n`
        <ha-card class="is-chrome-state">
          ${B(i,u(p,e,"retry"),()=>this._widget.retry())}
        </ha-card>
      `;if(!t?.found||t.units.length===0)return n`
        <ha-card class="is-chrome-state">
          ${W(u(p,e,"no_units"),"mdi:thermometer-lines")}
        </ha-card>
      `;let r=Y(t.units),c=X(r),o=ee(t.units),m=G(r);return n`
      <ha-card class="tone-${o.tone}">
        ${this._renderHeader(t,o.offline)}
        ${i?n`
                <div class="cm-post-error">
                  ${O(i,u(p,e,"retry"),()=>this._widget.retry())}
                </div>
              `:s}
        <div
          class="cm-table"
          role="table"
          data-cols=${c}
          aria-label=${this._t("title")}
          style="--cm-cols:${m}"
        >
          <div class="cm-head-group" role="rowgroup">
            <div class="cm-head" role="row">
              <span class="cm-col-head is-room" role="columnheader">${this._common("room")}</span>
              <span class="cm-col-head" role="columnheader">${this._common("airflow")}</span>
              ${r.hasTemp?n`<span class="cm-col-head" role="columnheader">${this._t("col_temp")}</span>`:s}
              ${r.hasHumidity?n`<span class="cm-col-head" role="columnheader">${this._t("col_humidity")}</span>`:s}
              ${r.hasCo2?n`<span class="cm-col-head" role="columnheader">${this._common("co2")}</span>`:s}
              ${r.hasVoc?n`<span class="cm-col-head" role="columnheader">${this._common("voc")}</span>`:s}
              ${r.hasHrv?n`<span class="cm-col-head" role="columnheader">${this._common("hrv")}</span>`:s}
              ${r.hasDehum?n`<span class="cm-col-head is-center" role="columnheader">${this._t("col_dehum")}</span>`:s}
            </div>
          </div>
          <div class="cm-body" role="rowgroup">
            ${t.units.map(h=>this._renderRow(h,r))}
          </div>
        </div>
      </ha-card>
    `}};export{re as MeltemClimateMatrixCard};
