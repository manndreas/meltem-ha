// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{$ as Y,G as A,K as b,L as v,N as m,Q as D,R as K,S as L,V as P,Y as H,a as T,aa as O,b as o,ca as U,e as s,g as F,i as E,m as M,q as R,s as $,u as I,w as S,x as N}from"./chunk-L2NUCJMP.js";import{e as _,l as x,m as k,n as w,p as C}from"./chunk-NDTPOFRI.js";var z={en:{title:"Filter maintenance",filters_due_count:"{count} due",filters_soon_count:"{count} due soon",filters_partial_ok:"{ok}/{total} OK",filters_all_ok:"All OK",filter_due:"Change due",filter_days_left:"{days} d left",filter_due_date:"~{date}",filter_hours:"Unit {op} h",filter_motor_hours:"Fan {fan} h",filter_bar_aria:"{unit}: {status}"},de:{title:"Filterwartung",filters_due_count:"{count} f\xE4llig",filters_soon_count:"{count} bald f\xE4llig",filters_partial_ok:"{ok}/{total} OK",filters_all_ok:"Alle OK",filter_due:"Wechsel f\xE4llig",filter_days_left:"noch {days}\xA0T.",filter_due_date:"ca.\xA0{date}",filter_hours:"Ger\xE4t {op}\xA0h",filter_motor_hours:"L\xFCfter {fan}\xA0h",filter_bar_aria:"{unit}: {status}"}};var Z=180,ee=30;function p(n){return n.filter_change_due===!0?"due":n.days_until_filter_change!==null?n.days_until_filter_change<=0?"due":n.days_until_filter_change<=ee?"soon":"ok":n.available?"unknown":"unavailable"}function W(n){let e=p(n);if(e==="due")return 100;if(e==="unknown"||e==="unavailable"||n.days_until_filter_change===null)return null;let t=Math.max(0,Math.min(1,1-n.days_until_filter_change/Z));return Math.round(t*100)}function B(n){let e=0,t=0,i=0,r=0,a=0;for(let l of n)switch(p(l)){case"due":e+=1;break;case"soon":t+=1;break;case"ok":i+=1;break;case"unavailable":r+=1;break;case"unknown":a+=1;break}return{due:e,soon:t,ok:i,unavailable:r,unknown:a,total:n.length}}function V(n){return n.due>0?"red":n.soon>0?"amber":n.total>0&&n.unavailable===n.total?"grey":n.unavailable>0||n.unknown>0?"blue":n.ok>0?"green":"grey"}function G(n,e,t){if(n===null||!Number.isFinite(n)||n<=0||!Number.isFinite(e))return null;let i=new Date(e),r=new Date(e+n*864e5),l=r.getFullYear()!==i.getFullYear()?{month:"short",day:"numeric",year:"numeric"}:{month:"short",day:"numeric"};return x(r,l,t)}var j=T`
  .fm-title {
    margin: 0;
  }

  .fm-post-error {
    margin-bottom: 10px;
  }

  .fm-filter-row {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding: 10px 12px;
    background: transparent;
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
`;var d=C("meltem-filter-maintenance-card"),te="meltem_ventilation/filter_maintenance",ne="meltem_ventilation/subscribe_filter_maintenance",re={ok:"ok",soon:"warn",due:"error",unavailable:"neutral",unknown:"neutral"},q=class extends F{static{this.styles=[E,M,$,R,I,j]}static{this.properties={_config:{state:!0}}}constructor(){super(),this._config={},this._widget=new S(this,{subscribeType:ne,fallbackType:te,getParams:()=>({language:b(this._widget.hass,this._config.language)}),getWatchKey:()=>this._watchKey()})}static getStubConfig(){return d.stubConfig()}static getConfigForm(){return d.configForm?d.configForm():{schema:[]}}setConfig(e){let t=e&&typeof e=="object"?e:{};this._config={...t,room_navigation_enabled:typeof t.room_navigation_enabled=="boolean"?t.room_navigation_enabled:void 0},this._widget.resetForConfig(!1)}set hass(e){this._widget.setHass(e)}get hass(){return this._widget.hass??void 0}getCardSize(){return k(d)}getGridOptions(){return w(d)}_watchKey(){let e=this._widget.data;if(!e)return"";let t=[];for(let i of e.filters)t.push(i.filter_entity_id,i.days_entity_id,i.operating_hours_entity_id,i.fan_motor_hours_entity_id);return A(this._widget.hass?.states,t)}_lang(){return b(this._widget.hass,this._config.language,this._widget.data?.language)}_t(e,t){return v(z,this._lang(),e,t)}_common(e,t){return v(N,this._lang(),e,t)}_renderHeader(e){if(this._config.show_header===!1)return s;let t=e.unavailable+e.unknown,i="neutral",r="mdi:check-circle-outline",a;return e.due>0?(i="error",r="mdi:alert-circle-outline",a=this._t("filters_due_count",{count:e.due})):e.soon>0?(i="warn",r="mdi:alert-outline",a=this._t("filters_soon_count",{count:e.soon})):e.total>0&&t===e.total?(i=e.unavailable===e.total?"neutral":"info",r=e.unavailable===e.total?"mdi:alert-circle-outline":"mdi:clock-outline",a=e.unavailable===e.total?this._common("unavailable"):this._common("waiting")):t>0?(i="neutral",r="mdi:clock-outline",a=this._t("filters_partial_ok",{ok:e.ok,total:e.total})):(i="ok",r="mdi:check-circle-outline",a=this._t("filters_all_ok")),O({icon:"mdi:air-filter",title:this._t("title"),titleClass:"fm-title",heading:!0,trailing:U(this,{icon:r,label:a,tone:i})})}_renderMetaHour(e,t){return t?o`
        <button
          type="button"
          class="fm-meta-link"
          @click=${()=>m(this,t)}
        >
          ${e}
        </button>
      `:o`<span>${e}</span>`}_renderFilterRow(e,t){let i=this._lang(),r=p(e),a=W(e),l=r!=="due"?G(e.days_until_filter_change,t,i):null,u=r==="due"?this._t("filter_due"):r==="unavailable"?this._common("unavailable"):e.days_until_filter_change!==null?this._t("filter_days_left",{days:_(e.days_until_filter_change,i)}):this._common("unknown"),c=l?`${u} \xB7 ${this._t("filter_due_date",{date:l})}`:u,f=`mv-chip fm-filter-status${P(re[r])}`,g=e.days_entity_id??e.filter_entity_id,y=g??e.operating_hours_entity_id??e.fan_motor_hours_entity_id,J=e.operating_hours!==null||e.fan_motor_hours!==null,Q=D(e.navigation_path,this._config.room_navigation_enabled),h=o`
      <span class="fm-filter-name-text">
        <span>${e.name}</span>
        <span class="fm-profile-tag">${e.profile_label}</span>
      </span>
    `;return o`
      <div class="mv-bordered-row fm-filter-row">
        <div class="fm-filter-top">
          ${Q?o`
                  <a
                    class="fm-filter-name-btn"
                    href=${K(e.navigation_path)}
                    @click=${X=>L(X,e.navigation_path)}
                  >
                    ${h}
                    <ha-icon
                      class="mv-drill-icon"
                      icon="mdi:chevron-right"
                      aria-hidden="true"
                    ></ha-icon>
                  </a>
                `:y?o`
                    <button
                      type="button"
                      class="fm-filter-name-btn"
                      @click=${()=>m(this,y)}
                    >
                      ${h}
                      <ha-icon
                        class="mv-drill-icon"
                        icon="mdi:information-outline"
                        aria-hidden="true"
                      ></ha-icon>
                    </button>
                  `:o`<span class="fm-filter-name-static">${h}</span>`}
          ${g?o`
                  <button
                    type="button"
                    class=${f}
                    data-urgency=${r}
                    @click=${()=>m(this,g)}
                  >
                    ${c}
                  </button>
                `:o`<span class=${f} data-urgency=${r}>${c}</span>`}
        </div>
        <div
          class="fm-bar-track"
          role="progressbar"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow=${a??s}
          aria-valuetext=${c}
          aria-label=${this._t("filter_bar_aria",{unit:e.name,status:c})}
        >
          <div class="fm-bar-fill ${r}" style="width: ${a??0}%"></div>
        </div>
        ${J?o`
                <div class="fm-filter-meta">
                  ${e.operating_hours!==null?this._renderMetaHour(this._t("filter_hours",{op:_(e.operating_hours,i)}),e.operating_hours_entity_id):s}
                  ${e.fan_motor_hours!==null?this._renderMetaHour(this._t("filter_motor_hours",{fan:_(e.fan_motor_hours,i)}),e.fan_motor_hours_entity_id):s}
                </div>
              `:s}
      </div>
    `}render(){let e=this._lang(),{data:t,loading:i,error:r}=this._widget,a=Y({loading:i,hasData:!!t,error:r,lang:e,skeletonHeights:[24,54,54],onRetry:()=>this._widget.retry(),emptyMessage:t&&(!t.found||t.filters.length===0)?this._common("no_units"):null,emptyIcon:"mdi:air-filter"});if(a||!t)return a;let l=B(t.filters),u=V(l),c=this._widget.serverNowMs(Date.now());return o`
      <ha-card class="tone-${u}">
        ${this._renderHeader(l)}
        ${r?o`
                <div class="fm-post-error">
                  ${H(r,this._common("retry"),()=>this._widget.retry())}
                </div>
              `:s}
        <div class="mv-bordered-list">
          ${t.filters.map(f=>this._renderFilterRow(f,c))}
        </div>
      </ha-card>
    `}};export{q as MeltemFilterMaintenanceCard};
