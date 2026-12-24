// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import"./chunk-SYS2HGO5.js";import{$ as h,C as B,E as O,F as W,J as T,K as v,L as g,M as k,O as F,P as Y,Q as X,T as G,W as Z,Y as q,Z as J,a as L,b as P,c as l,f as s,h as U,j as V,l as z,p as K,t as j,v as N,w as x}from"./chunk-ENORDC6W.js";import"./chunk-LABZDZA5.js";import{c as D,f as I,g as C,i as $,k as M,n as E,o as A,q as H}from"./chunk-SZ5I3RFR.js";var b={en:{title:"Room climate overview",rooms_offline:"{count} offline",col_temp:"Temp",col_humidity:"RH",col_dehum:"Dry",mode_unbalanced:"Split",mode_frost:"Frost",dehum_not_possible:"Drying not possible",dehum_tooltip_aria:"Dehumidification info for {unit}",open_details:"{unit}: open {metric} details",airflow_aria:"Supply {supply}, extract {extract}",hrv_power_hint:"{power} W"},de:{title:"Raumklima-\xDCbersicht",rooms_offline:"{count} offline",col_temp:"Temp.",col_humidity:"rF",col_dehum:"Entf.",mode_unbalanced:"Unbal.",mode_frost:"Frost",dehum_not_possible:"Entfeuchtung nicht m\xF6glich",dehum_tooltip_aria:"Entfeuchtungs-Info f\xFCr {unit}",open_details:"{unit}: Details zu {metric} \xF6ffnen",airflow_aria:"Zuluft {supply}, Abluft {extract}",hrv_power_hint:"{power}\xA0W"}};function Q(a){let e=!1,t=!1,o=!1,r=!1,n=!1,c=!1;for(let i of a)(i.extract_air_temperature!==null||i.entities.extract_air_temperature)&&(e=!0),(i.humidity_extract_air!==null||i.entities.humidity_extract_air)&&(t=!0),(i.co2_extract_air!==null||i.entities.co2_extract_air)&&(o=!0),(i.voc_supply_air!==null||i.voc_extract_air!==null||i.entities.voc_supply_air||i.entities.voc_extract_air)&&(r=!0),(i.heat_recovery_efficiency!==null||i.entities.heat_recovery_efficiency)&&(n=!0),(i.dehumidification_possible!==null||i.entities.dehumidification_possible)&&(c=!0);return{hasTemp:e,hasHumidity:t,hasCo2:o,hasVoc:r,hasHrv:n,hasDehum:c}}function ee(a){let e=2;return a.hasTemp&&(e+=1),a.hasHumidity&&(e+=1),a.hasCo2&&(e+=1),a.hasVoc&&(e+=1),a.hasHrv&&(e+=1),a.hasDehum&&(e+=1),e}function te(a){let e=["minmax(124px, 1.5fr)","minmax(68px, 0.85fr)"];return a.hasTemp&&e.push("minmax(56px, 0.72fr)"),a.hasHumidity&&e.push("minmax(52px, 0.64fr)"),a.hasCo2&&e.push("minmax(76px, 0.86fr)"),a.hasVoc&&e.push("minmax(72px, 0.82fr)"),a.hasHrv&&e.push("minmax(56px, 0.72fr)"),a.hasDehum&&e.push("minmax(40px, 0.48fr)"),e.join(" ")}function ae(a){return a===null?"neutral":a>=1e3?"error":a>=500?"warn":"ok"}function R(a){return a===null?"neutral":a<30||a>=65?"warn":"neutral"}function ie(a,e){if(a===null&&e===null)return{text:"\u2014",split:!1,known:!1};if(a!==null&&e!==null&&a===e)return{text:`${a}\xA0m\xB3/h`,split:!1,known:!0};let t=a!==null?String(a):"\u2014",o=e!==null?String(e):"\u2014";return{text:`${t}\u2191/${o}\u2193`,split:!0,known:!0}}function re(a,e,t){if(!a.available)return{label:t.unavailable,tone:"error",icon:"mdi:lan-disconnect"};if(a.frost_protection_active===!0)return{label:e.mode_frost,tone:"info",icon:"mdi:snowflake-alert"};if(a.intensive_active===!0)return{label:t.intensive,tone:"warn",icon:"mdi:fan-plus"};switch(a.operation_mode){case"automatic":return{label:t.mode_automatic,tone:"info",icon:"mdi:fan-auto"};case"humidity_control":return{label:t.humidity,tone:"info",icon:"mdi:water-percent"};case"co2_control":return{label:t.co2,tone:"info",icon:"mdi:molecule-co2"};case"unbalanced":return{label:e.mode_unbalanced,tone:"info",icon:"mdi:swap-horizontal"};case"off":return{label:t.mode_off,tone:"neutral",icon:"mdi:power-off"};default:{let o=a.supply_air_flow,r=a.extract_air_flow;return o===null&&r===null?{label:t.unknown,tone:"neutral",icon:"mdi:help-circle-outline"}:o===0&&r===0?{label:t.mode_off,tone:"neutral",icon:"mdi:power-off"}:o!==null&&r!==null&&o!==r?{label:e.mode_unbalanced,tone:"info",icon:"mdi:swap-horizontal"}:{label:t.mode_manual,tone:"ok",icon:"mdi:fan"}}}}function oe(a){let e=0,t=0;for(let r of a)r.available?r.co2_extract_air!==null&&r.co2_extract_air>1200&&(t+=1):e+=1;let o=e>0?"red":t>0?"amber":"green";return{total:a.length,offline:e,highCo2:t,tone:o}}function S(a,e=""){let t=e?`${e} `:"";return L(`
    @container (max-width: ${a}px) {
      ${t}.cm-head-group,
      ${t}.cm-head {
        display: none;
      }

      ${t}.cm-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px 12px;
        padding: 9px 10px;
      }

      ${t}.cm-room-cell {
        flex: 1 1 160px;
        min-width: 0;
      }

      ${t}.cm-cell-airflow {
        margin-inline-start: auto;
        flex-shrink: 0;
      }

      ${t}.cm-cell:not(.cm-cell-airflow),
      ${t}.cm-cell-dehum {
        justify-content: flex-start;
      }

      ${t}.cm-val-btn,
      ${t}.cm-val-static {
        margin-block: 0;
        text-align: start;
        font-size: var(--mv-font-xs);
      }

      ${t}.cm-val-inner {
        flex-direction: row;
        align-items: baseline;
        gap: 4px;
      }

      ${t}.cm-cell-lbl {
        display: inline;
      }
    }
  `)}var ne=P`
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
  ${S(619,'.cm-table[data-cols="8"]')}
  ${S(579,'.cm-table[data-cols="7"]')}
  ${S(559)}

  @media (prefers-reduced-motion: reduce) {
    .cm-row,
    .cm-room-link,
    .cm-val-btn,
    .cm-val-main {
      transition: none;
    }
  }
`;var f=H("meltem-climate-matrix-card"),he="meltem_ventilation/climate_matrix",fe="meltem_ventilation/subscribe_climate_matrix",le=class extends U{static{this.styles=[V,z,K,j,ne]}static{this.properties={_config:{state:!0}}}constructor(){super(),this._config={},this._widget=new N(this,{subscribeType:fe,fallbackType:he,getParams:()=>({language:T(this._widget.hass,this._config.language)}),getWatchKey:()=>this._watchKey()})}static getStubConfig(){return f.stubConfig()}static getConfigForm(){return f.configForm?f.configForm():{schema:[]}}setConfig(e){let t=e&&typeof e=="object"?e:{};this._config={...t,room_navigation_enabled:typeof t.room_navigation_enabled=="boolean"?t.room_navigation_enabled:void 0,language:typeof t.language=="string"&&t.language.trim()||void 0},this._widget.resetForConfig(!1)}set hass(e){this._widget.setHass(e)}get hass(){return this._widget.hass??void 0}getCardSize(){return E(f)}getGridOptions(){return A(f)}_watchKey(){let e=this._widget.data;return e?.found?W(this._widget.hass?.states,[e.outdoor_temperature_entity_id,...e.units.flatMap(t=>Object.values(t.entities??{}))]):""}_lang(){return T(this._widget.hass,this._config.language,this._widget.data?.language)}_t(e,t){return v(b,this._lang(),e,t)}_common(e,t){return v(x,this._lang(),e,t)}_renderHeader(e,t){if(this._config.show_header===!1)return s;let o=this._lang(),r=e.outdoor_air_temperature,n=e.outdoor_temperature_entity_id,c=$(this._widget.hass,n),i=r!==null?this._common("outdoor_temp_chip",{temp:M(r,1,o,c)}):null;return J({icon:"mdi:thermometer-lines",title:this._t("title"),titleClass:"cm-title",heading:!0,trailing:l`
        <div class="cm-header-meta">
          ${i?h(this,{entityId:n,icon:"mdi:weather-partly-cloudy",label:i,compact:!0}):s}
          ${t>0?h(this,{icon:"mdi:lan-disconnect",label:this._t("rooms_offline",{count:t}),tone:"error",compact:!0}):h(this,{label:e.units.length===1?this._common("rooms_count_one"):this._common("rooms_count",{count:e.units.length}),compact:!0,muted:!0})}
        </div>
      `})}_renderMetricCell(e,t,o,r,n){let c=n?.tone??"neutral",i=o==="\u2014",p=i?" is-muted":G(c),d=n?.pill&&!i?" is-pill":"",m=!!(r&&!i),u=this._t("open_details",{unit:e,metric:t}),y=n?.showMobileLabel?"cm-cell-lbl":"cm-cell-lbl mv-sr-only",w=I(this._lang()),_=l`
      <span class="cm-val-inner">
        <span class=${y}>${t} </span>
        ${n?.srValueText?l`
                <span class="cm-val-main${p}${d}" aria-hidden="true">${o}</span>
                <span class="mv-sr-only">${n.srValueText}</span>
              `:l`<span class="cm-val-main${p}${d}">${o}</span>`}
        ${n?.subText?l` <span class="cm-val-sub">${n.subText}</span>`:s}
        ${m?l`<span class="mv-sr-only">${w}${u}</span>`:s}
      </span>
    `;return l`
      <div class="cm-cell${n?.extraCls?` ${n.extraCls}`:""}" role="cell">
        ${m&&r?l`
                <button
                  type="button"
                  class="cm-val-btn"
                  @click=${()=>k(this,r)}
                >
                  ${_}
                </button>
              `:l`<span class="cm-val-static">${_}</span>`}
      </div>
    `}_renderDehumCell(e){let t=this._lang(),o=g(b,t),r=e.dehumidification_possible;if(r===null)return l`
        <div class="cm-cell cm-cell-dehum" role="cell">
          <span class="cm-val-static">
            <span class="cm-val-inner">
              <span class="cm-cell-lbl mv-sr-only">${o.col_dehum} </span>
              <span class="cm-val-main is-muted">—</span>
            </span>
          </span>
        </div>
      `;let n=O(e.dehumidification_possible,e.absolute_humidity_supply_air,e.absolute_humidity_extract_air,t),c=r?this._common("dehumidify_possible"):o.dehum_not_possible;return l`
      <div class="cm-cell cm-cell-dehum" role="cell">
        <span class="cm-dehum-wrap">
          <ha-icon
            class="cm-dehum-icon ${r?"is-ok":"is-muted"}"
            icon=${r?"mdi:water-minus-outline":"mdi:water-off-outline"}
            aria-hidden="true"
          ></ha-icon>
          <span class="mv-sr-only">${c}</span>
          <mv-tooltip
            text=${n}
            label=${this._t("dehum_tooltip_aria",{unit:e.name})}
          ></mv-tooltip>
        </span>
      </div>
    `}_renderRow(e,t){let o=this._lang(),r=g(b,o),n=g(x,o),c=re(e,r,n),i=ie(e.supply_air_flow,e.extract_air_flow),p=F(e.navigation_path,this._config.room_navigation_enabled),d=e.entities.extract_air_temperature??e.entities.supply_air_flow??e.entities.connectivity,m=e.voc_supply_air??e.voc_extract_air,u=e.entities.voc_supply_air??e.entities.voc_extract_air,y=$(this._widget.hass,e.entities.extract_air_temperature),w=e.extract_air_temperature!==null?M(e.extract_air_temperature,1,o,y):"\u2014",_=e.humidity_extract_air!==null?C(e.humidity_extract_air,0,o):"\u2014",se=e.co2_extract_air!==null?`${e.co2_extract_air}\xA0ppm`:"\u2014",ce=m!==null?`${m}\xA0ppm`:"\u2014",me=e.heat_recovery_efficiency!==null?C(e.heat_recovery_efficiency,0,o):"\u2014",de=e.heat_recovery_power_w!==null?this._t("hrv_power_hint",{power:D(e.heat_recovery_power_w,0,o)}):null,pe=i.split&&e.supply_air_flow!==null&&e.extract_air_flow!==null?this._t("airflow_aria",{supply:`${e.supply_air_flow}\xA0m\xB3/h`,extract:`${e.extract_air_flow}\xA0m\xB3/h`}):void 0;return l`
      <div class="cm-row ${e.available?"":"is-offline"}" role="row">
        <div class="cm-room-cell" role="rowheader">
          <div class="cm-room-head">
            ${p?l`
                    <a
                      class="cm-room-link"
                      href=${Y(e.navigation_path)}
                      aria-label=${this._common("open_room",{unit:e.name})}
                      @click=${ue=>X(ue,e.navigation_path)}
                    >
                      <span class="cm-room-name">${e.name}</span>
                      <ha-icon
                        class="mv-drill-icon"
                        icon="mdi:chevron-right"
                        aria-hidden="true"
                      ></ha-icon>
                    </a>
                  `:d?l`
                      <button
                        type="button"
                        class="cm-room-link"
                        @click=${()=>k(this,d)}
                      >
                        <span class="cm-room-name">${e.name}</span>
                        <span class="mv-sr-only"> (${n.open_details})</span>
                        <ha-icon
                          class="mv-drill-icon"
                          icon="mdi:information-outline"
                          aria-hidden="true"
                        ></ha-icon>
                      </button>
                    `:l`<span class="cm-room-static">${e.name}</span>`}
            ${h(this,{icon:c.icon,label:c.label,tone:c.tone,compact:!0,extraClass:"cm-mode-chip"})}
          </div>
        </div>

        ${this._renderMetricCell(e.name,n.airflow,i.text,e.entities.supply_air_flow??e.entities.extract_air_flow,{srValueText:pe,extraCls:"cm-cell-airflow"})}

        ${t.hasTemp?this._renderMetricCell(e.name,r.col_temp,w,e.entities.extract_air_temperature):s}

        ${t.hasHumidity?this._renderMetricCell(e.name,r.col_humidity,_,e.entities.humidity_extract_air,{tone:R(e.humidity_extract_air),pill:R(e.humidity_extract_air)==="warn"}):s}

        ${t.hasCo2?this._renderMetricCell(e.name,n.co2,se,e.entities.co2_extract_air,{tone:B(e.co2_extract_air),pill:e.co2_extract_air!==null&&e.co2_extract_air>=800,showMobileLabel:!0}):s}

        ${t.hasVoc?this._renderMetricCell(e.name,n.voc,ce,u,{tone:ae(m),pill:m!==null&&m>=500,showMobileLabel:!0}):s}

        ${t.hasHrv?this._renderMetricCell(e.name,n.hrv,me,e.entities.heat_recovery_efficiency,{subText:de,showMobileLabel:!0}):s}

        ${t.hasDehum?this._renderDehumCell(e):s}
      </div>
    `}render(){let e=this._lang(),{data:t,loading:o,error:r}=this._widget,n=q({loading:o,hasData:!!(t?.found&&t.units.length>0),error:r,lang:e,skeletonHeights:[24,42,42,42],onRetry:()=>this._widget.retry(),emptyIcon:"mdi:thermometer-lines"});if(n)return n;let c=t,i=Q(c.units),p=ee(i),d=oe(c.units),m=te(i);return l`
      <ha-card class="tone-${d.tone}">
        ${this._renderHeader(c,d.offline)}
        ${r?l`
                <div class="cm-post-error">
                  ${Z(r,v(x,e,"retry"),()=>this._widget.retry())}
                </div>
              `:s}
        <div
          class="cm-table"
          role="table"
          data-cols=${p}
          aria-label=${this._t("title")}
          style="--cm-cols:${m}"
        >
          <div class="cm-head-group" role="rowgroup">
            <div class="cm-head" role="row">
              <span class="cm-col-head is-room" role="columnheader">${this._common("room")}</span>
              <span class="cm-col-head" role="columnheader">${this._common("airflow")}</span>
              ${i.hasTemp?l`<span class="cm-col-head" role="columnheader">${this._t("col_temp")}</span>`:s}
              ${i.hasHumidity?l`<span class="cm-col-head" role="columnheader">${this._t("col_humidity")}</span>`:s}
              ${i.hasCo2?l`<span class="cm-col-head" role="columnheader">${this._common("co2")}</span>`:s}
              ${i.hasVoc?l`<span class="cm-col-head" role="columnheader">${this._common("voc")}</span>`:s}
              ${i.hasHrv?l`<span class="cm-col-head" role="columnheader">${this._common("hrv")}</span>`:s}
              ${i.hasDehum?l`<span class="cm-col-head is-center" role="columnheader">${this._t("col_dehum")}</span>`:s}
            </div>
          </div>
          <div class="cm-body" role="rowgroup">
            ${c.units.map(u=>this._renderRow(u,i))}
          </div>
        </div>
      </ha-card>
    `}};export{le as MeltemClimateMatrixCard};
