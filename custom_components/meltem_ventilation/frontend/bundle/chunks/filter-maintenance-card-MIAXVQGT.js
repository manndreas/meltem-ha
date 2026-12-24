// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{C as b,D as s,F as u,G as D,H as K,J as P,K as L,L as Y,M as O,a as E,b as o,e as c,g as M,i as I,m as N,q as S,s as R,u as A,v as d}from"./chunk-WXXE6WWC.js";import{e as f,l as C,m as $,n as F,p as T}from"./chunk-NDTPOFRI.js";var U={en:{title:"Filter maintenance",filters_due_count:"{count} due",filters_soon_count:"{count} due soon",filters_partial_ok:"{ok}/{total} OK",filters_all_ok:"All OK",filter_due:"Change due",filter_days_left:"{days} d left",filter_due_date:"~{date}",filter_hours:"Unit {op} h",filter_motor_hours:"Fan {fan} h",filter_bar_aria:"{unit}: {status}"},de:{title:"Filterwartung",filters_due_count:"{count} f\xE4llig",filters_soon_count:"{count} bald f\xE4llig",filters_partial_ok:"{ok}/{total} OK",filters_all_ok:"Alle OK",filter_due:"Wechsel f\xE4llig",filter_days_left:"noch {days}\xA0T.",filter_due_date:"ca.\xA0{date}",filter_hours:"Ger\xE4t {op}\xA0h",filter_motor_hours:"L\xFCfter {fan}\xA0h",filter_bar_aria:"{unit}: {status}"}};var X=180,Z=30;function g(n){return n.filter_change_due===!0?"due":n.days_until_filter_change!==null?n.days_until_filter_change<=0?"due":n.days_until_filter_change<=Z?"soon":"ok":n.available?"unknown":"unavailable"}function H(n){let t=g(n);if(t==="due")return 100;if(t==="unknown"||t==="unavailable"||n.days_until_filter_change===null)return null;let e=Math.max(0,Math.min(1,1-n.days_until_filter_change/X));return Math.round(e*100)}function z(n){let t=0,e=0,i=0,r=0,a=0;for(let l of n)switch(g(l)){case"due":t+=1;break;case"soon":e+=1;break;case"ok":i+=1;break;case"unavailable":r+=1;break;case"unknown":a+=1;break}return{due:t,soon:e,ok:i,unavailable:r,unknown:a,total:n.length}}function W(n){return n.due>0?"red":n.soon>0?"amber":n.total>0&&n.unavailable===n.total?"grey":n.unavailable>0||n.unknown>0?"blue":n.ok>0?"green":"grey"}function B(n,t,e){if(n===null||!Number.isFinite(n)||n<=0||!Number.isFinite(t))return null;let i=new Date(t),r=new Date(t+n*864e5),l=r.getFullYear()!==i.getFullYear()?{month:"short",day:"numeric",year:"numeric"}:{month:"short",day:"numeric"};return C(r,l,e)}var V=E`
  .fm-title {
    margin: 0;
  }

  .fm-post-error {
    margin-bottom: 10px;
  }

  .fm-list {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--mv-divider);
    border-radius: var(--mv-radius-m);
    overflow: hidden;
  }

  .fm-filter-row {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 10px 12px;
    background: transparent;
    border-bottom: 1px solid var(--mv-divider);
  }

  .fm-filter-row:last-child {
    border-bottom: none;
  }

  .fm-filter-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .fm-filter-name-btn {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-height: 26px;
    padding: 3px 4px;
    margin-block: -3px;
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

  .fm-filter-name-text {
    display: inline-flex;
    align-items: baseline;
    gap: 6px;
    min-width: 0;
  }

  .fm-filter-name-static {
    display: inline-flex;
    align-items: center;
    min-height: 26px;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color);
  }

  .fm-filter-name-btn:hover {
    color: var(--mv-primary-ink);
  }

  .fm-filter-name-btn:hover .mv-drill-icon {
    opacity: 1;
    color: var(--mv-primary-accent);
  }

  .fm-profile-tag {
    font-size: var(--mv-font-xs);
    font-weight: 500;
    color: var(--secondary-text-color);
  }

  @container (max-width: 390px) {
    .fm-profile-tag {
      display: none;
    }
  }

  .fm-bar-track {
    width: 100%;
    height: 6px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-subtle);
    overflow: hidden;
  }

  .fm-bar-fill {
    height: 100%;
    border-radius: var(--mv-radius-pill);
    transition: width 220ms ease;
  }

  .fm-bar-fill.ok {
    background: var(--mv-recovery-accent);
  }

  .fm-bar-fill.soon {
    background: var(--mv-warn-accent);
  }

  .fm-bar-fill.due {
    background: var(--error-color, #e53935);
  }

  .fm-filter-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-inline: -4px;
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .fm-filter-meta > span {
    padding-inline: 4px;
  }

  .fm-meta-link {
    display: inline-flex;
    align-items: center;
    min-height: 28px;
    padding: 2px 4px;
    margin-block: -2px;
    border: none;
    border-radius: 4px;
    background: transparent;
    color: var(--secondary-text-color);
    font: inherit;
    font-size: var(--mv-font-xs);
    cursor: pointer;
    text-decoration: underline dotted;
    text-underline-offset: 2px;
    transition: color 120ms ease;
  }

  .fm-meta-link:hover {
    color: var(--mv-primary-ink);
  }

  @media (prefers-reduced-motion: reduce) {
    .fm-bar-fill,
    .fm-filter-name-btn,
    .fm-meta-link {
      transition: none;
    }
  }
`;var _=T("meltem-filter-maintenance-card"),tt="meltem_ventilation/filter_maintenance",et="meltem_ventilation/subscribe_filter_maintenance";function j(n){switch(n){case"ok":return" is-ok";case"warn":case"soon":return" is-warn";case"error":case"due":return" is-error";case"info":return" is-info";default:return""}}var G=class extends M{static{this.styles=[I,N,S,R,V]}static{this.properties={_config:{state:!0}}}constructor(){super(),this._config={},this._widget=new A(this,{subscribeType:et,fallbackType:tt,getParams:()=>({language:b(this._widget.hass,this._config.language)}),getWatchKey:()=>this._watchKey()})}static getStubConfig(){return _.stubConfig()}static getConfigForm(){return _.configForm?_.configForm():{schema:[]}}setConfig(t){let e=t&&typeof t=="object"?t:{};this._config={...e,room_navigation_enabled:typeof e.room_navigation_enabled=="boolean"?e.room_navigation_enabled:void 0},this._widget.resetForConfig(!1)}set hass(t){this._widget.setHass(t)}get hass(){return this._widget.hass??void 0}getCardSize(){return $(_)}getGridOptions(){return F(_)}_watchKey(){let t=this._widget.hass,e=this._widget.data;if(!t?.states||!e)return"";let i=[];for(let r of e.filters)for(let a of[r.filter_entity_id,r.days_entity_id,r.operating_hours_entity_id,r.fan_motor_hours_entity_id])a&&i.push(`${a}=${t.states[a]?.state??""}`);return i.join("|")}_locale(){return b(this._widget.hass,this._config.language,this._widget.data?.language)}_lang(){return this._locale()}_t(t,e){return s(U,this._lang(),t,e)}_common(t,e){return s(d,this._lang(),t,e)}_canNavigateRoom(t){return t?this._config.room_navigation_enabled===!0||t.startsWith("/"):!1}_roomHref(t){let e=typeof window<"u"?window.location?.pathname??"":"";return D(e,t)}_navigateLink(t,e){e&&(t.metaKey||t.ctrlKey||t.shiftKey||t.altKey||t.button!==0||(t.preventDefault(),K(e)))}_renderHeader(t){if(this._config.show_header===!1)return c;let e=t.unavailable+t.unknown,i="muted",r="mdi:check-circle-outline",a;return t.due>0?(i="error",r="mdi:alert-circle-outline",a=this._t("filters_due_count",{count:t.due})):t.soon>0?(i="warn",r="mdi:alert-outline",a=this._t("filters_soon_count",{count:t.soon})):t.total>0&&e===t.total?(i=t.unavailable===t.total?"muted":"info",r=t.unavailable===t.total?"mdi:alert-circle-outline":"mdi:clock-outline",a=t.unavailable===t.total?this._common("unavailable"):this._common("waiting")):e>0?(i="muted",r="mdi:clock-outline",a=this._t("filters_partial_ok",{ok:t.ok,total:t.total})):(i="ok",r="mdi:check-circle-outline",a=this._t("filters_all_ok")),o`
      <div class="mv-card-header">
        <h2 class="mv-card-title fm-title">
          <ha-icon icon="mdi:air-filter" aria-hidden="true"></ha-icon>
          <span>${this._t("title")}</span>
        </h2>
        <span class="mv-chip${j(i)}">
          <ha-icon icon=${r} aria-hidden="true"></ha-icon>
          <span>${a}</span>
        </span>
      </div>
    `}_renderFilterRow(t,e){let i=this._lang(),r=this._locale(),a=g(t),l=H(t),p=a!=="due"?B(t.days_until_filter_change,e,r):null,m=a==="due"?this._t("filter_due"):a==="unavailable"?s(d,i,"unavailable"):t.days_until_filter_change!==null?this._t("filter_days_left",{days:f(t.days_until_filter_change,r)}):this._common("unknown"),h=p?`${m} \xB7 ${this._t("filter_due_date",{date:p})}`:m,y=`mv-chip fm-filter-status${j(a)}`,v=t.days_entity_id??t.filter_entity_id,x=v??t.operating_hours_entity_id??t.fan_motor_hours_entity_id,q=t.operating_hours!==null||t.fan_motor_hours!==null,w=t.operating_hours_entity_id,k=t.fan_motor_hours_entity_id,J=this._canNavigateRoom(t.navigation_path);return o`
      <div class="fm-filter-row">
        <div class="fm-filter-top">
          ${J?o`
                  <a
                    class="fm-filter-name-btn"
                    href=${this._roomHref(t.navigation_path)}
                    @click=${Q=>this._navigateLink(Q,t.navigation_path)}
                  >
                    <span class="fm-filter-name-text">
                      <span>${t.name}</span>
                      <span class="fm-profile-tag">${t.profile_label}</span>
                    </span>
                    <ha-icon
                      class="mv-drill-icon"
                      icon="mdi:chevron-right"
                      aria-hidden="true"
                    ></ha-icon>
                  </a>
                `:x?o`
                    <button
                      type="button"
                      class="fm-filter-name-btn"
                      @click=${()=>u(this,x)}
                    >
                      <span class="fm-filter-name-text">
                        <span>${t.name}</span>
                        <span class="fm-profile-tag">${t.profile_label}</span>
                      </span>
                      <ha-icon
                        class="mv-drill-icon"
                        icon="mdi:information-outline"
                        aria-hidden="true"
                      ></ha-icon>
                    </button>
                  `:o`
                    <span class="fm-filter-name-static">
                      <span class="fm-filter-name-text">
                        <span>${t.name}</span>
                        <span class="fm-profile-tag">${t.profile_label}</span>
                      </span>
                    </span>
                  `}
          ${v?o`
                  <button
                    type="button"
                    class=${y}
                    data-urgency=${a}
                    @click=${()=>u(this,v)}
                  >
                    ${h}
                  </button>
                `:o`<span class=${y} data-urgency=${a}>${h}</span>`}
        </div>
        <div
          class="fm-bar-track"
          role="progressbar"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow=${l??c}
          aria-valuetext=${h}
          aria-label=${this._t("filter_bar_aria",{unit:t.name,status:h})}
        >
          <div class="fm-bar-fill ${a}" style="width: ${l??0}%"></div>
        </div>
        ${q?o`
                <div class="fm-filter-meta">
                  ${t.operating_hours!==null?w?o`
                            <button
                              type="button"
                              class="fm-meta-link"
                              @click=${()=>u(this,w)}
                            >
                              ${this._t("filter_hours",{op:f(t.operating_hours,r)})}
                            </button>
                          `:o`
                            <span>
                              ${this._t("filter_hours",{op:f(t.operating_hours,r)})}
                            </span>
                          `:c}
                  ${t.fan_motor_hours!==null?k?o`
                            <button
                              type="button"
                              class="fm-meta-link"
                              @click=${()=>u(this,k)}
                            >
                              ${this._t("filter_motor_hours",{fan:f(t.fan_motor_hours,r)})}
                            </button>
                          `:o`
                            <span>
                              ${this._t("filter_motor_hours",{fan:f(t.fan_motor_hours,r)})}
                            </span>
                          `:c}
                </div>
              `:c}
      </div>
    `}render(){let t=this._lang(),{data:e,loading:i,error:r}=this._widget;if(i&&!e)return o`
        <ha-card class="is-chrome-state">
          ${O([24,54,54],s(d,t,"loading"))}
        </ha-card>
      `;if(r&&!e)return o`
        <ha-card class="is-chrome-state">
          ${P(r,s(d,t,"retry"),()=>this._widget.retry())}
        </ha-card>
      `;if(!e?.found||e.filters.length===0)return o`
        <ha-card class="is-chrome-state">
          ${Y(s(d,t,"no_units"),"mdi:air-filter")}
        </ha-card>
      `;let a=z(e.filters),l=W(a),p=this._widget.serverNowMs(Date.now());return o`
      <ha-card class="tone-${l}">
        ${this._renderHeader(a)}
        ${r?o`
                <div class="fm-post-error">
                  ${L(r,s(d,t,"retry"),()=>this._widget.retry())}
                </div>
              `:c}
        <div class="fm-list">
          ${e.filters.map(m=>this._renderFilterRow(m,p))}
        </div>
      </ha-card>
    `}};export{G as MeltemFilterMaintenanceCard};
