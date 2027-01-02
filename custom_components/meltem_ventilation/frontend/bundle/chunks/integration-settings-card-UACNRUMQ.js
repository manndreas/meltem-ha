// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as J,f as $i,g as Ci,h as Q,i as ve}from"./chunk-H6AUQEEL.js";import{a as xi,b as Si}from"./chunk-OWWO5XDK.js";import{a as ki}from"./chunk-H4JNQIMF.js";import{b as di,c as ci,d as gi,g as Pe,h as pe,j as me,k as ue,l as hi}from"./chunk-FXKLJPTE.js";import{Aa as W,B as ri,C as si,Da as wi,Ea as We,F as li,H as de,K as O,_ as ce,aa as G,b as oe,c,da as pi,ea as mi,f as p,g as ii,ga as X,ha as H,ka as ge,la as ui,ma as _i,p as Ne,pa as Z,r as ti,ra as V,sa as vi,ta as _e,u as ni,ua as Oe,v as ai,va as he,w as re,x as oi,xa as fi,y as se,ya as yi,z as le,za as bi}from"./chunk-W6QFGIZO.js";import{d as ei}from"./chunk-Y2RHQXOF.js";import{C as z,D as Te,F as U,H as Ae,I as Qe,e as D,f as B,j as T,l as R,m as Je}from"./chunk-25MXKWEI.js";var tt="https://github.com/sponsors/manndreas",nt="https://ko-fi.com/manndreas";function Le(i,n,e){if(!i)return null;let t=Q(i),a=ve(i);return!t&&!(a!==null&&a!==n)?null:{label:e($i(i.status)),tone:Ci(i.status)}}function fe(i){return Z(i==="muted"?void 0:i)}function at(i){let{entryId:n,isEmptyGateway:e,pairingBadge:t,pairDisabled:a,otherActionsDisabled:o,actionKind:s,t:l}=i,r=t?l("gateway_mgmt_resume_pairing",{status:t.label}):l(e?"gateway_mgmt_pair_first_btn":"gateway_mgmt_pair_btn");return c`
    <div class="ig-gw-actions">
      <button
        type="button"
        class="mv-btn-primary ig-gw-pair-btn"
        data-action=${e?"pair-first":"pair"}
        ?disabled=${a}
        @click=${i.onOpenPairing}
      >
        <ha-icon
          icon=${t?"mdi:radio-tower":"mdi:plus-circle-outline"}
          aria-hidden="true"
        ></ha-icon>
        <span>${r}</span>
      </button>
      <button
        type="button"
        class="mv-btn-secondary"
        data-action="sync-tz"
        ?disabled=${o}
        aria-busy=${s==="sync_tz"?"true":p}
        @click=${()=>i.onSyncGatewayTime(n)}
      >
        <ha-icon icon="mdi:update" aria-hidden="true"></ha-icon>
        <span>
          ${l(s==="sync_tz"?"gateway_mgmt_syncing_tz":"gateway_mgmt_sync_tz_btn")}
        </span>
      </button>
      <button
        type="button"
        class="mv-btn-secondary is-danger"
        data-action="reboot"
        ?disabled=${o}
        aria-busy=${s==="reboot"?"true":p}
        @click=${i.onOpenRebootConfirm}
      >
        <ha-icon icon="mdi:restart" aria-hidden="true"></ha-icon>
        <span>
          ${l(s==="reboot"?"gateway_mgmt_rebooting":"gateway_mgmt_reboot_btn")}
        </span>
      </button>
    </div>
  `}function Ei(i){let{payload:n,rooms:e,holdingOver:t,actionBusy:a,actionKind:o,actionError:s,lang:l,t:r,tc:d}=i,g=n.gateway;if(!n.can_manage||!g)return p;let m=Le(n.pairing,i.acknowledgedPairingFailureKey,r),h=ge(n.pairing),f=g.connected===!1,v=g.self_test_running,x=t||a||v||f||!m&&g.free_slot_count===0,S=t||a||v||f||h,k=_i(g,l),I=ui(g.clock_status),u=e.length===0,y=V({content:s&&!i.hasConfirmModal?Oe(s,d("close"),i.onDismissActionError,null):p,role:"alert",politeness:"assertive",extraClass:"ig-gw-action-error"}),w=at({entryId:n.entry_id,isEmptyGateway:u,pairingBadge:m,pairDisabled:x,otherActionsDisabled:S,actionKind:o,t:r,onOpenPairing:i.onOpenPairing,onSyncGatewayTime:i.onSyncGatewayTime,onOpenRebootConfirm:i.onOpenRebootConfirm}),$=g.clock_status==="no_ntp"?"gateway_clock_alert_no_ntp":g.clock_status==="tz_mismatch"?"gateway_clock_alert_tz_mismatch":g.clock_status==="clock_drift"?"gateway_clock_alert_clock_drift":null,E=!f&&$?W({severity:"warning",icon:"mdi:clock-alert-outline",title:r($)}):p,_=f?c`<p class="ig-hint">${r("gateway_mgmt_offline_hint")}</p>`:v?c`<p class="ig-hint">${r("gateway_mgmt_selftest_blocked")}</p>`:p;if(u)return c`
      <div class="ig-gw-empty-onboarding">
        <div class="ig-gw-empty-head">
          <div class="ig-gw-empty-title-wrap">
            <ha-icon icon="mdi:radio-tower" aria-hidden="true"></ha-icon>
            <h4 class="ig-gw-empty-title">${r("empty_units_onboarding_title")}</h4>
          </div>
          ${I||m?c`
                  <div class="ig-gw-chips">
                    ${I?c`
                            <span class="mv-chip is-compact${fe(I.tone)}">
                              <ha-icon icon=${I.icon} aria-hidden="true"></ha-icon>
                              <span>${d(I.labelKey)}</span>
                            </span>
                          `:p}
                    ${m?c`
                            <span class="mv-chip is-compact${fe(m.tone)}">
                              ${m.label}
                            </span>
                          `:p}
                  </div>
                `:p}
        </div>
        ${k?c`<span class="ig-gw-hw-sub">${k}</span>`:p}
        <p class="ig-hint">${r("empty_units_onboarding_body")}</p>
        ${E}
        ${_}
        ${w}
        ${y}
      </div>
    `;let b=`${i.uid}-paired-units-list`,N=e.length===1?r("gateway_mgmt_paired_units_count_one"):r("gateway_mgmt_paired_units_count",{count:R(e.length,l)}),Y=r("unit_unbind_btn");return c`
    <div class="ig-gw-mgmt">
      <div class="ig-gw-head">
        <div class="ig-gw-head-copy">
          <span class="ig-subheading">${r("gateway_mgmt_title")}</span>
          ${k?c`<span class="ig-gw-hw-sub">${k}</span>`:p}
        </div>
        <div class="ig-gw-chips">
          ${I?c`
                  <span class="mv-chip is-compact${fe(I.tone)}">
                    <ha-icon icon=${I.icon} aria-hidden="true"></ha-icon>
                    <span>${d(I.labelKey)}</span>
                  </span>
                `:p}
          ${m?c`
                  <span class="mv-chip is-compact${fe(m.tone)}">
                    ${m.label}
                  </span>
                `:c`
                  <span class="mv-chip is-compact is-muted">
                    ${r("gateway_mgmt_slots",{free:R(g.free_slot_count,l),max:R(g.max_units,l)})}
                  </span>
                `}
        </div>
      </div>

      <p class="ig-hint">${r("gateway_mgmt_hint")}</p>
      ${E}
      ${_}
      ${w}
      ${y}

      <div class="ig-paired-disclosure">
        <button
          type="button"
          class="ig-paired-toggle"
          aria-expanded=${i.pairedUnitsExpanded?"true":"false"}
          aria-controls=${i.pairedUnitsExpanded?b:p}
          @click=${i.onTogglePairedUnits}
        >
          <span class="ig-paired-toggle-lead">
            <ha-icon icon="mdi:link-variant" aria-hidden="true"></ha-icon>
            <span>${r("gateway_mgmt_paired_units")}</span>
          </span>
          <span class="ig-paired-toggle-trail">
            <span class="mv-chip is-compact is-muted">${N}</span>
            <ha-icon
              class="ig-chevron ${i.pairedUnitsExpanded?"is-open":""}"
              icon="mdi:chevron-down"
              aria-hidden="true"
            ></ha-icon>
          </span>
        </button>

        ${i.pairedUnitsExpanded?c`
                <div id=${b} class="ig-paired-list" role="list">
                  ${e.map(C=>{let De=d("unit_address",{slave:R(C.slave,l)}),Me=[C.profile_label,De].filter(Boolean).join(" \xB7 ");return c`
                      <div class="ig-paired-row" role="listitem">
                        <div class="ig-paired-info">
                          <span class="ig-room-name">${C.name}</span>
                          <span class="ig-room-meta">${Me}</span>
                        </div>
                        <button
                          type="button"
                          class="mv-btn-secondary is-danger ig-paired-unbind-btn"
                          data-action="unbind"
                          ?disabled=${S}
                          aria-label="${Y}${Je(l)}${C.name}"
                          @click=${()=>i.onOpenUnbindModal({name:C.name,slave:C.slave})}
                        >
                          <ha-icon icon="mdi:link-variant-off" aria-hidden="true"></ha-icon>
                          <span>${r("unit_unbind_short_btn")}</span>
                        </button>
                      </div>
                    `})}
                </div>
              `:p}
      </div>
    </div>
  `}function Ri(i){let{entryId:n,lang:e,modal:t,actionBusy:a,actionKind:o,actionError:s,t:l,tc:r}=i,d=t?.kind==="reboot"?l("gateway_mgmt_reboot_title"):t?.kind==="unbind"?l("unit_unbind_title",{unit:t.unit.name}):"",g=t?.kind==="reboot"?l("gateway_mgmt_reboot_body"):t?.kind==="unbind"?l("unit_unbind_body",{unit:t.unit.name,address:r("unit_address",{slave:R(t.unit.slave,e)})}):"",m=t?.kind==="reboot"?l(o==="reboot"?"gateway_mgmt_rebooting":"gateway_mgmt_reboot_confirm"):t?.kind==="unbind"?l(o==="unbind"?"unit_unbind_busy":"unit_unbind_confirm"):"";return c`
    <dialog
      class="mv-dialog ig-confirm-dialog"
      closedby=${a?"none":"any"}
      aria-labelledby=${t?"ig-confirm-dialog-title":p}
      aria-describedby=${t?"ig-confirm-dialog-body":p}
      @cancel=${i.onCancelDialog}
      @close=${i.onCloseDialog}
    >
      ${t?c`
              <div class="mv-dialog-surface">
                <div class="mv-dialog-header">
                  <h1 id="ig-confirm-dialog-title" class="mv-dialog-title">${d}</h1>
                </div>
                <div class="mv-dialog-body">
                  <p id="ig-confirm-dialog-body" class="mv-dialog-body-text">${g}</p>
                  ${t.kind==="reboot"&&a&&o==="reboot"?W({severity:"info",icon:"mdi:progress-clock",title:l("gateway_mgmt_reboot_progress")}):p}
                  ${V({content:s?Oe(s,r("close"),i.onDismissModalError,null):p,role:"alert",politeness:"assertive",extraClass:"ig-dialog-error"})}
                </div>
                <div class="mv-dialog-actions mv-dialog-footer">
                  <button
                    type="button"
                    class="mv-btn-secondary ig-dialog-cancel"
                    ?autofocus=${!0}
                    ?disabled=${a}
                    @click=${i.onCloseModal}
                  >
                    ${r("cancel")}
                  </button>
                  <button
                    type="button"
                    class="mv-btn-secondary is-danger"
                    data-action="confirm-modal"
                    ?disabled=${a}
                    aria-busy=${a?"true":p}
                    @click=${()=>i.onConfirmModal(n)}
                  >
                    ${m}
                  </button>
                </div>
              </div>
            `:p}
    </dialog>
  `}function ye(i,n,e=!1){return i?c`
    <div class="ig-reload-banner ${e?"is-workspace":""}" role="status" aria-live="polite">
      ${W({severity:"info",icon:"mdi:refresh",title:n("reloading_banner")})}
    </div>
  `:p}function be(i,n,e,t=!1){if(!i)return p;let a=e("opens_in_new_tab");return c`
    <div class="ig-support-footer ${t?"is-workspace":""}">
      <span class="ig-support-prefix">${n("support_prefix")}</span>
      <span class="ig-support-links">
        ${We({href:tt,label:n("support_sponsors"),newTabLabel:a})}
        <span class="ig-support-sep" aria-hidden="true">·</span>
        ${We({href:nt,label:n("support_kofi"),newTabLabel:a})}
      </span>
    </div>
  `}var K=["dashboard","physics","filters","advanced"],Di=["floor_and_name","name","slave","custom"],Mi=["off","half_year","custom"],Ue=10,Ke=1e3,Ge=1,Ti=2e3,Ai=1,Ni=2e3,ot=30,rt=330,Ii=210,st=164.3,lt=.31;function F(i){return typeof i!="number"||!Number.isFinite(i)?"":String(i)}function M(i){let n=i.trim();if(!n)return null;let e=n.replace(",",".");if(!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(e))return"invalid";let t=Number(e);return Number.isFinite(t)?t:"invalid"}function P(i){let n={},e={};for(let a of i.rooms)B(n,a.key,F(a.volume_m3)),a.has_humidity_sensor&&B(e,a.key,a.surface_temperature_entity??"");let t=i.room_order.length>0?[...i.room_order,...i.rooms.map(a=>a.key).filter(a=>!i.room_order.includes(a))]:i.rooms.map(a=>a.key);return{show_sidebar_dashboard:i.show_sidebar_dashboard,room_sort_mode:i.room_sort_mode,room_order:t,living_area_m2:F(i.living_area_m2),din_insulation_level:i.din_insulation_level,planner_moisture_protection_m3h:F(i.planner_moisture_protection_m3h),planner_reduced_m3h:F(i.planner_reduced_m3h),planner_nominal_m3h:F(i.planner_nominal_m3h),planner_intensive_m3h:F(i.planner_intensive_m3h),outdoor_temperature_entity:i.outdoor_temperature_entity??"",room_volumes_m3:n,surface_temperature_entities:e,filter_check_mode:i.filter_check_mode,filter_check_days:String(i.filter_check_days),filter_heating_season_hint:i.filter_heating_season_hint,max_requests_per_second:F(i.max_requests_per_second)}}function Pi(i,n,e){let t=n+e;if(n<0||n>=i.length||t<0||t>=i.length)return[...i];let a=[...i],o=a[n];return a[n]=a[t],a[t]=o,a}var dt=new Set(["unauthorized","nicht autorisiert"]);function we(i,n){if(n?.user?.is_admin===!1)return!0;if(typeof i!="string")return!1;let e=i.trim().toLowerCase().replace(/\.+$/,"");return dt.has(e)}function L(i,n){if(i.rooms.length===0)return[];if(n.room_sort_mode==="custom"){let e=new Map(i.rooms.map(a=>[a.key,a])),t=[];for(let a of n.room_order){let o=e.get(a);o&&(t.push(o),e.delete(a))}for(let a of e.values())t.push(a);return t}return n.room_sort_mode===i.room_sort_mode?[...i.rooms]:n.room_sort_mode==="slave"?[...i.rooms].sort((e,t)=>e.slave-t.slave||e.key.localeCompare(t.key)):n.room_sort_mode==="name"?[...i.rooms].sort((e,t)=>e.name.localeCompare(t.name,void 0,{sensitivity:"base"})||e.slave-t.slave):[...i.rooms].sort((e,t)=>{let a=e.floor_name?0:1,o=t.floor_name?0:1;if(a!==o)return a-o;if(e.floor_name&&t.floor_name){let s=e.floor_name.localeCompare(t.floor_name,void 0,{sensitivity:"base"});if(s!==0)return s}return e.name.localeCompare(t.name,void 0,{sensitivity:"base"})||e.slave-t.slave})}function Oi(i){let n=i?.states;if(!n)return[];let e=[];for(let[t,a]of Object.entries(n)){if(!a||!t.startsWith("sensor.")||a.attributes?.device_class!=="temperature")continue;let s=typeof a.attributes?.friendly_name=="string"?a.attributes.friendly_name.trim():"";e.push({entityId:t,label:s?`${s} (${t})`:t})}return e.sort((t,a)=>t.label.localeCompare(a.label,void 0,{sensitivity:"base"})),e}function Wi(i){return i<=Ii?-.002*i*i+1.15*i+11:st+lt*(i-Ii)}function Li(i,n,e){let[t,a,o,s]=e;if(typeof i=="number"&&!(t!==null&&a!==null&&o!==null&&s!==null)){let l=Wi(i);return[t??Math.round((n==="low"?.4:.3)*l*10)/10,a??Math.round(.7*l*10)/10,o??Math.round(l*10)/10,s??Math.round(1.3*l*10)/10]}return[t,a,o,s]}function Ui(i){let n=M(i.living_area_m2);if(n==="invalid"||n!==null&&(n<Ue||n>Ke))return null;let e=[i.planner_moisture_protection_m3h,i.planner_reduced_m3h,i.planner_nominal_m3h,i.planner_intensive_m3h],t=[];for(let r of e){let d=M(r);if(d==="invalid"||d!==null&&(d<Ge||d>Ti))return null;t.push(d)}let[a,o,s,l]=Li(n,i.din_insulation_level,t);return a===null||o===null||s===null||l===null||a>o||o>s||s>l?null:{fl:Math.round(a),rl:Math.round(o),nl:Math.round(s),il:Math.round(l)}}function Ki(i,n){let e=0,t=0;for(let a of i){let o=D(n.room_volumes_m3,a.key)??"",s=M(o);typeof s=="number"&&s>=Ai&&s<=Ni&&(e+=s,t+=1)}return t===0?null:{totalM3:Math.round(e*10)/10,configured:t,total:i.length}}function Gi(i){let n=M(i.planner_nominal_m3h);if(typeof n=="number"&&n>=Ge)return Math.round(n*10)/10;let e=M(i.living_area_m2);return typeof e=="number"&&e>=Ue&&e<=Ke?Math.round(Wi(e)*10)/10:null}function A(i,n){let e=M(i);return e==="invalid"?!1:e===null&&n===null?!0:e===null||n===null?!1:Math.abs(e-n)<1e-6}function Hi(i,n){if(i.length!==n.length)return!1;for(let e=0;e<i.length;e+=1)if(i[e]!==n[e])return!1;return!0}function He(i,n){let e=new Set,t=0;n.show_sidebar_dashboard!==i.show_sidebar_dashboard&&(e.add("dashboard"),t+=1),n.room_sort_mode!==i.room_sort_mode&&(e.add("dashboard"),t+=1);let a=i.room_order.length>0?[...i.room_order,...i.rooms.map(o=>o.key).filter(o=>!i.room_order.includes(o))]:i.rooms.map(o=>o.key);n.room_sort_mode==="custom"&&!Hi(n.room_order,a)&&(e.add("dashboard"),t+=1),A(n.living_area_m2,i.living_area_m2)||(e.add("physics"),t+=1),n.din_insulation_level!==i.din_insulation_level&&(e.add("physics"),t+=1),A(n.planner_moisture_protection_m3h,i.planner_moisture_protection_m3h)||(e.add("physics"),t+=1),A(n.planner_reduced_m3h,i.planner_reduced_m3h)||(e.add("physics"),t+=1),A(n.planner_nominal_m3h,i.planner_nominal_m3h)||(e.add("physics"),t+=1),A(n.planner_intensive_m3h,i.planner_intensive_m3h)||(e.add("physics"),t+=1),n.outdoor_temperature_entity.trim()!==(i.outdoor_temperature_entity??"")&&(e.add("physics"),t+=1);for(let o of i.rooms){let s=D(n.room_volumes_m3,o.key)??"";A(s,o.volume_m3)||(e.add("physics"),t+=1),o.has_humidity_sensor&&(D(n.surface_temperature_entities,o.key)??"").trim()!==(o.surface_temperature_entity??"")&&(e.add("physics"),t+=1)}return n.filter_check_mode!==i.filter_check_mode&&(e.add("filters"),t+=1),n.filter_check_mode==="custom"&&!A(n.filter_check_days,i.filter_check_days)&&(e.add("filters"),t+=1),n.filter_heating_season_hint!==i.filter_heating_season_hint&&(e.add("filters"),t+=1),A(n.max_requests_per_second,i.max_requests_per_second)||(e.add("advanced"),t+=1),{dirtySections:e,count:t}}function Be(i,n){let e=[],t=M(n.living_area_m2),a=t===null||t!=="invalid"&&t>=Ue&&t<=Ke;a||e.push({section:"physics",field:"living_area_m2",kind:"living_area"});let o=[["planner_moisture_protection_m3h",n.planner_moisture_protection_m3h],["planner_reduced_m3h",n.planner_reduced_m3h],["planner_nominal_m3h",n.planner_nominal_m3h],["planner_intensive_m3h",n.planner_intensive_m3h]],s=[],l=!0;for(let[d,g]of o){let m=M(g);m==="invalid"||m!==null&&(m<Ge||m>Ti)?(e.push({section:"physics",field:d,kind:"planner_range"}),l=!1,s.push(null)):s.push(m)}if(a&&l){let g=Li(typeof t=="number"?t:null,n.din_insulation_level,s).filter(m=>m!==null);for(let m=0;m<g.length-1;m+=1)if(g[m]>g[m+1]){e.push({section:"physics",field:"planner_order",kind:"planner_order"});break}}for(let d of i.rooms){let g=D(n.room_volumes_m3,d.key)??"",m=M(g);(m==="invalid"||m!==null&&(m<Ai||m>Ni))&&e.push({section:"physics",field:`room_volume_${d.key}`,kind:"room_volume",roomName:d.name})}if(n.filter_check_mode==="custom"){let d=M(n.filter_check_days);(typeof d!="number"||!Number.isInteger(d)||d<ot||d>rt)&&e.push({section:"filters",field:"filter_check_days",kind:"filter_days"})}let r=M(n.max_requests_per_second);return(typeof r!="number"||r<i.min_requests_per_second||r>i.max_requests_per_second_limit)&&e.push({section:"advanced",field:"max_requests_per_second",kind:"request_rate"}),e}function Bi(i,n){let e={};n.show_sidebar_dashboard!==i.show_sidebar_dashboard&&(e.show_sidebar_dashboard=n.show_sidebar_dashboard);let t=i.room_order.length>0?[...i.room_order,...i.rooms.map(r=>r.key).filter(r=>!i.room_order.includes(r))]:i.rooms.map(r=>r.key);if(n.room_sort_mode!==i.room_sort_mode&&(e.room_sort_mode=n.room_sort_mode),n.room_sort_mode==="custom"&&(n.room_sort_mode!==i.room_sort_mode||!Hi(n.room_order,t))&&(e.room_order=[...n.room_order]),!A(n.living_area_m2,i.living_area_m2)){let r=M(n.living_area_m2);r!=="invalid"&&(e.living_area_m2=r)}n.din_insulation_level!==i.din_insulation_level&&(e.din_insulation_level=n.din_insulation_level);let a=[["planner_moisture_protection_m3h",n.planner_moisture_protection_m3h],["planner_reduced_m3h",n.planner_reduced_m3h],["planner_nominal_m3h",n.planner_nominal_m3h],["planner_intensive_m3h",n.planner_intensive_m3h]];for(let[r,d]of a){let g=i[r];if(!A(d,g)){let m=M(d);m!=="invalid"&&(e[r]=m)}}let o=n.outdoor_temperature_entity.trim();o!==(i.outdoor_temperature_entity??"")&&(e.outdoor_temperature_entity=o||null);let s={},l={};for(let r of i.rooms){let d=D(n.room_volumes_m3,r.key)??"";if(!A(d,r.volume_m3)){let g=M(d);g!=="invalid"&&B(s,r.key,g)}if(r.has_humidity_sensor){let g=(D(n.surface_temperature_entities,r.key)??"").trim();g!==(r.surface_temperature_entity??"")&&B(l,r.key,g||null)}}if(Object.keys(s).length>0&&(e.room_volumes_m3=s),Object.keys(l).length>0&&(e.surface_temperature_entities=l),n.filter_check_mode!==i.filter_check_mode&&(e.filter_check_mode=n.filter_check_mode),n.filter_check_mode==="custom"&&!A(n.filter_check_days,i.filter_check_days)){let r=M(n.filter_check_days);typeof r=="number"&&Number.isInteger(r)&&(e.filter_check_days=r)}if(n.filter_heating_season_hint!==i.filter_heating_season_hint&&(e.filter_heating_season_hint=n.filter_heating_season_hint),!A(n.max_requests_per_second,i.max_requests_per_second)){let r=M(n.max_requests_per_second);typeof r=="number"&&(e.max_requests_per_second=r)}return e}function zi(i,n,e){let t=P(i),a=P(n),o=g=>e[g]===t[g]?a[g]:e[g],s=e.room_sort_mode==="custom"&&(e.room_order.length!==t.room_order.length||e.room_order.some((g,m)=>g!==t.room_order[m])),l;if(s){let g=new Set(n.rooms.map(v=>v.key)),m=e.room_order.filter(v=>g.has(v)),h=new Set(m),f=a.room_order.filter(v=>!h.has(v));l=[...m,...f]}else l=a.room_order;let r={},d={};for(let g of n.rooms){let m=g.key,h=D(t.room_volumes_m3,m),f=D(e.room_volumes_m3,m),v=D(a.room_volumes_m3,m)??"";if(B(r,m,f!==void 0&&h!==void 0&&f!==h?f:v),g.has_humidity_sensor){let x=D(t.surface_temperature_entities,m),S=D(e.surface_temperature_entities,m),k=D(a.surface_temperature_entities,m)??"";B(d,m,S!==void 0&&x!==void 0&&S!==x?S:k)}}return{show_sidebar_dashboard:o("show_sidebar_dashboard"),room_sort_mode:o("room_sort_mode"),room_order:l,living_area_m2:o("living_area_m2"),din_insulation_level:o("din_insulation_level"),planner_moisture_protection_m3h:o("planner_moisture_protection_m3h"),planner_reduced_m3h:o("planner_reduced_m3h"),planner_nominal_m3h:o("planner_nominal_m3h"),planner_intensive_m3h:o("planner_intensive_m3h"),outdoor_temperature_entity:o("outdoor_temperature_entity"),room_volumes_m3:r,surface_temperature_entities:d,filter_check_mode:o("filter_check_mode"),filter_check_days:o("filter_check_days"),filter_heating_season_hint:o("filter_heating_season_hint"),max_requests_per_second:o("max_requests_per_second")}}function Vi(i,n){let e=Date.parse(i),t=Date.parse(n);return Number.isFinite(e)&&Number.isFinite(t)?e<t:i<n}function ze(i){if(!i)return null;let n=i.startsWith("#")?i.slice(1).trim():i.trim();if(!n?.includes("section="))return null;let e=new URLSearchParams(n),t=e.get("section")?.trim();if(!t)return null;if(t==="room"){let a=e.get("unit")?.trim();if(!a)return null;let o=e.get("page")?.trim()||void 0;return{node:`room:${a}`,subpage:o}}return t==="dashboard"||t==="physics"||t==="filters"||t==="advanced"||t==="hub"?{node:t}:null}function Fi(i,n){if(i.startsWith("room:")){let t=i.slice(5),a=new URLSearchParams;return a.set("section","room"),a.set("unit",t),n&&a.set("page",n),`#${a.toString()}`}let e=new URLSearchParams;return e.set("section",i),`#${e.toString()}`}var ji={floor_and_name:"sort_mode_floor_and_name",name:"sort_mode_name",slave:"sort_mode_slave",custom:"sort_mode_custom"},ct={off:"filter_mode_off",half_year:"filter_mode_half_year",custom:"filter_mode_custom"};function xe(i){switch(i){case"dashboard":return"mdi:view-dashboard-outline";case"physics":return"mdi:home-analytics";case"filters":return"mdi:air-filter";case"advanced":return"mdi:tune"}}function ie(i){switch(i){case"dashboard":return"section_dashboard";case"physics":return"section_physics";case"filters":return"section_filters";case"advanced":return"section_advanced"}}function Yi(i,n){let{draft:e,payload:t,lang:a,t:o,tc:s}=n;switch(i){case"dashboard":{let l=o(ji[e.room_sort_mode]);if(!e.show_sidebar_dashboard)return o("summary_dashboard_no_sidebar",{mode:l});let r=t.rooms.length,d=r===1?s("rooms_count_one"):s("rooms_count",{count:R(r,a)});return o("summary_dashboard",{mode:l,rooms:d})}case"physics":{let l=e.living_area_m2.trim(),r=Gi(e),d=[e.planner_moisture_protection_m3h,e.planner_reduced_m3h,e.planner_nominal_m3h,e.planner_intensive_m3h].some(g=>g.trim()!=="");if(l&&r!==null){let g=Number(l.replace(",",".")),m=Number.isFinite(g)?T(g,g%1===0?0:1,a):l;return o("summary_physics_area_nl",{area:m,nl:T(r,1,a)})}return r!==null?o("summary_physics_nl_only",{nl:T(r,1,a)}):o(d?"summary_physics_planner_only":"summary_physics_not_configured")}case"filters":{let l=e.filter_check_mode==="off"?o("summary_filters_off"):e.filter_check_mode==="half_year"?o("summary_filters_half_year"):o("summary_filters_custom",{days:e.filter_check_days.trim()||"182"});return e.filter_heating_season_hint?o("summary_filters_season_on",{base:l}):l}case"advanced":{let l=Number(e.max_requests_per_second.replace(",",".")),r=Number.isFinite(l)?T(l,1,a):e.max_requests_per_second;return o("summary_advanced",{rate:r})}}}function te(i,n){let{t:e,payload:t,lang:a}=n;switch(i.kind){case"living_area":return e("validation_living_area");case"planner_range":return e("validation_planner_range");case"planner_order":return e("validation_planner_order");case"room_volume":return e("validation_room_volume",{room:i.roomName??""});case"filter_days":return e("validation_filter_days");case"request_rate":return e("validation_request_rate",{min:T(t.min_requests_per_second,1,a),max:T(t.max_requests_per_second_limit,1,a)})}}function ee(i,n){return i.errors.find(e=>e.field===n)}function qi(i,n,e){let t=i!==""&&!n.some(a=>a.entityId===i);return c`
    <option value="" ?selected=${i===""}>${e.t("sensor_none")}</option>
    ${t?c`
            <option value=${i} selected>
              ${i} ${e.t("sensor_unavailable_suffix")}
            </option>
          `:p}
    ${n.map(a=>c`
        <option value=${a.entityId} ?selected=${i===a.entityId}>
          ${a.label}
        </option>
      `)}
  `}function gt(i){let{uid:n,draft:e,payload:t,canManage:a,saving:o,t:s}=i,l=!a||o,r=L(t,e);return c`
    <fieldset class="ig-fieldset">
      <legend class="ig-legend">${s("sort_mode_label")}</legend>
      <div class="ig-segmented" role="group" aria-label=${s("sort_mode_label")}>
        ${Di.map(d=>c`
            <button
              type="button"
              class="mv-btn-secondary ig-seg-btn"
              aria-pressed=${e.room_sort_mode===d?"true":"false"}
              ?disabled=${l}
              @click=${()=>i.onUpdateDraft(g=>({...g,room_sort_mode:d,room_order:d==="custom"?r.map(m=>m.key):g.room_order}))}
            >
              ${s(ji[d])}
            </button>
          `)}
      </div>
      <p class="ig-hint">${s("sort_mode_hint")}</p>
    </fieldset>

    ${r.length>0?c`
            <div class="ig-field">
              <span class="ig-subheading" id="${n}-order-heading">
                ${s("room_order_list_label")}
              </span>
              <ol class="ig-room-order-list" aria-labelledby="${n}-order-heading">
                ${r.map((d,g)=>c`
                    <li class="ig-room-order-item">
                      <div class="ig-room-order-info">
                        <span class="ig-order-index" aria-hidden="true">${g+1}</span>
                        <span class="ig-room-name">${d.name}</span>
                        ${d.floor_name?c`<span class="mv-chip ig-room-meta">${d.floor_name}</span>`:p}
                        <span class="ig-room-meta">#${d.slave}</span>
                      </div>
                      ${a&&r.length>1?c`
                              <div class="ig-order-actions">
                                <button
                                  type="button"
                                  class="mv-btn-secondary ig-move-btn"
                                  aria-label=${s("move_up_aria",{room:d.name})}
                                  ?disabled=${o||g===0}
                                  @click=${()=>i.onMoveRoom(g,-1)}
                                >
                                  <ha-icon icon="mdi:chevron-up" aria-hidden="true"></ha-icon>
                                </button>
                                <button
                                  type="button"
                                  class="mv-btn-secondary ig-move-btn"
                                  aria-label=${s("move_down_aria",{room:d.name})}
                                  ?disabled=${o||g===r.length-1}
                                  @click=${()=>i.onMoveRoom(g,1)}
                                >
                                  <ha-icon icon="mdi:chevron-down" aria-hidden="true"></ha-icon>
                                </button>
                              </div>
                            `:p}
                    </li>
                  `)}
              </ol>
            </div>
          `:p}

    <div class="ig-switch-row">
      <div class="ig-switch-copy">
        <span class="ig-label" id="${n}-sidebar-label">${s("show_sidebar_label")}</span>
        <p class="ig-hint" id="${n}-sidebar-desc">${s("show_sidebar_desc")}</p>
      </div>
      <button
        type="button"
        role="switch"
        class="mv-switch ${e.show_sidebar_dashboard?"is-checked":""}"
        aria-checked=${e.show_sidebar_dashboard?"true":"false"}
        aria-labelledby="${n}-sidebar-label"
        aria-describedby="${n}-sidebar-desc"
        ?disabled=${l}
        @click=${()=>i.onUpdateDraft(d=>({...d,show_sidebar_dashboard:!d.show_sidebar_dashboard}))}
      >
        <span class="mv-switch-thumb"></span>
      </button>
    </div>
  `}function pt(i){let{uid:n,lang:e,draft:t,payload:a,canManage:o,saving:s,sensors:l,t:r}=i,d=!o||s,g=ee(i,"living_area_m2"),m=ee(i,"planner_order"),h=i.errors.filter(u=>u.kind==="planner_range"||u.kind==="planner_order"),f=[t.planner_moisture_protection_m3h,t.planner_reduced_m3h,t.planner_nominal_m3h,t.planner_intensive_m3h].some(u=>u.trim()!==""),v=L(a,t),x=v.some(u=>u.has_humidity_sensor),S=Ui(t),k=Ki(v,t),I=[{field:"planner_moisture_protection_m3h",labelKey:"planner_fl"},{field:"planner_reduced_m3h",labelKey:"planner_rl"},{field:"planner_nominal_m3h",labelKey:"planner_nl"},{field:"planner_intensive_m3h",labelKey:"planner_il"}];return c`
    <div class="ig-field-grid">
      <div class="ig-field ig-field-row">
        <div class="ig-field-copy">
          <label class="ig-label" for="${n}-living-area">${r("living_area_label")}</label>
          <p class="ig-hint" id="${n}-living-area-hint">${r("living_area_hint")}</p>
          ${g?c`<p class="ig-error-text" id="${n}-living-area-err">
                  ${te(g,i)}
                </p>`:p}
        </div>
        <div class="ig-field-control">
          <div class="ig-input-wrap">
            <input
              id="${n}-living-area"
              name="living_area_m2"
              type="text"
              inputmode="decimal"
              class="ig-input ig-input-compact"
              .value=${t.living_area_m2}
              placeholder=${r("living_area_placeholder")}
              aria-invalid=${g?"true":"false"}
              aria-describedby="${n}-living-area-hint${g?` ${n}-living-area-err`:""}"
              ?disabled=${d}
              @input=${u=>{let y=u.target.value;i.onUpdateDraft(w=>({...w,living_area_m2:y}))}}
            />
            <span class="ig-unit" aria-hidden="true">m²</span>
          </div>
        </div>
      </div>

      <div class="ig-field ig-field-row">
        <div class="ig-field-copy">
          <label class="ig-label" for="${n}-insulation">${r("insulation_label")}</label>
        </div>
        <div class="ig-field-control">
          <select
            id="${n}-insulation"
            name="din_insulation_level"
            class="ig-select"
            ?disabled=${d}
            @change=${u=>{let y=u.target.value;i.onUpdateDraft(w=>({...w,din_insulation_level:y==="low"?"low":"high"}))}}
          >
            <option value="high" ?selected=${t.din_insulation_level==="high"}>
              ${r("insulation_high")}
            </option>
            <option value="low" ?selected=${t.din_insulation_level==="low"}>
              ${r("insulation_low")}
            </option>
          </select>
        </div>
      </div>
    </div>

    ${S?c`
            <div class="ig-din-preview">
              <span class="ig-din-preview-label">${r("din_preview_label")}</span>
              <span class="ig-din-preview-values">
                ${r("din_preview_values",{fl:R(S.fl,e),rl:R(S.rl,e),nl:R(S.nl,e),il:R(S.il,e)})}
              </span>
            </div>
          `:p}

    <details
      class="ig-planner-disclosure"
      ?open=${f||h.length>0}
    >
      <summary class="ig-planner-summary">
        <span>${r("planner_toggle")}</span>
        <ha-icon icon="mdi:chevron-down" aria-hidden="true"></ha-icon>
      </summary>
      <div class="ig-planner-body">
        <div class="ig-planner-grid">
          ${I.map(u=>{let y=ee(i,u.field);return c`
              <div class="ig-field ig-field-row">
                <div class="ig-field-copy">
                  <label class="ig-label" for="${n}-${u.field}">${r(u.labelKey)}</label>
                </div>
                <div class="ig-field-control">
                  <div class="ig-input-wrap">
                    <input
                      id="${n}-${u.field}"
                      name=${u.field}
                      type="text"
                      inputmode="decimal"
                      class="ig-input ig-input-compact"
                      .value=${t[u.field]}
                      placeholder=${r("planner_placeholder")}
                      aria-invalid=${y||m?"true":"false"}
                      ?disabled=${d}
                      @input=${w=>{let $=w.target.value;i.onUpdateDraft(E=>({...E,[u.field]:$}))}}
                    />
                    <span class="ig-unit" aria-hidden="true">m³/h</span>
                  </div>
                </div>
              </div>
            `})}
        </div>
        ${h.length>0?c`
                <p class="ig-error-text">
                  ${te(h[0],i)}
                </p>
              `:p}
      </div>
    </details>

    <div class="ig-field ig-field-row">
      <div class="ig-field-copy">
        <label class="ig-label" for="${n}-outdoor-sensor">${r("outdoor_sensor_label")}</label>
        <p class="ig-hint" id="${n}-outdoor-sensor-hint">${r("outdoor_sensor_hint")}</p>
      </div>
      <div class="ig-field-control">
        <select
          id="${n}-outdoor-sensor"
          name="outdoor_temperature_entity"
          class="ig-select"
          aria-describedby="${n}-outdoor-sensor-hint"
          ?disabled=${d}
          @change=${u=>{let y=u.target.value;i.onUpdateDraft(w=>({...w,outdoor_temperature_entity:y}))}}
        >
          ${qi(t.outdoor_temperature_entity,l,i)}
        </select>
      </div>
    </div>

    ${v.length>0?c`
            <div class="ig-field">
              <div class="ig-subheading-row">
                <span class="ig-subheading">
                  ${r(x?"rooms_physics_heading":"rooms_physics_heading_volumes_only")}
                </span>
                ${k?c`
                        <span class="ig-volume-total">
                          ${r("rooms_volume_total",{volume:k.totalM3%1===0?R(k.totalM3,e):T(k.totalM3,1,e),configured:R(k.configured,e),total:R(k.total,e)})}
                        </span>
                      `:p}
              </div>
              <div class="ig-room-physics-list">
                ${v.map(u=>{let y=D(t.room_volumes_m3,u.key)??"",w=ee(i,`room_volume_${u.key}`),$=D(t.surface_temperature_entities,u.key)??"";return c`
                    <div class="ig-room-physics-row ${x?"":"is-volumes-only"}">
                      <div class="ig-room-physics-name">
                        <span class="ig-room-name">${u.name}</span>
                        ${u.floor_name?c`<span class="ig-room-meta">${u.floor_name}</span>`:p}
                      </div>
                      <div class="ig-room-physics-cell">
                        <label class="ig-inline-cell-label" for="${n}-vol-${u.key}">
                          ${r("room_volume_label")}
                        </label>
                        <div class="ig-input-wrap">
                          <input
                            id="${n}-vol-${u.key}"
                            name="volume_${u.key}"
                            type="text"
                            inputmode="decimal"
                            class="ig-input"
                            .value=${y}
                            placeholder=${r("room_volume_placeholder")}
                            aria-label=${r("room_volume_aria",{room:u.name})}
                            aria-invalid=${w?"true":"false"}
                            ?disabled=${d}
                            @input=${E=>{let _=E.target.value;i.onUpdateDraft(b=>({...b,room_volumes_m3:{...b.room_volumes_m3,[u.key]:_}}))}}
                          />
                          <span class="ig-unit" aria-hidden="true">m³</span>
                        </div>
                        ${w?c`<p class="ig-error-text">${te(w,i)}</p>`:p}
                      </div>
                      ${x?c`
                              <div class="ig-room-physics-cell">
                                ${u.has_humidity_sensor?c`
                                        <label
                                          class="ig-inline-cell-label"
                                          for="${n}-surf-${u.key}"
                                        >
                                          ${r("room_surface_label")}
                                        </label>
                                        <select
                                          id="${n}-surf-${u.key}"
                                          name="surface_${u.key}"
                                          class="ig-select"
                                          aria-label=${r("room_surface_aria",{room:u.name})}
                                          ?disabled=${d}
                                          @change=${E=>{let _=E.target.value;i.onUpdateDraft(b=>({...b,surface_temperature_entities:{...b.surface_temperature_entities,[u.key]:_}}))}}
                                        >
                                          ${qi($,l,i)}
                                        </select>
                                      `:p}
                              </div>
                            `:p}
                    </div>
                  `})}
              </div>
            </div>
          `:p}
  `}function mt(i){let{uid:n,draft:e,canManage:t,saving:a,t:o}=i,s=!t||a,l=ee(i,"filter_check_days");return c`
    <div class="ig-field ig-field-row">
      <div class="ig-field-copy">
        <span class="ig-label" id="${n}-filter-mode-label">${o("filter_mode_label")}</span>
        <p class="ig-hint" id="${n}-filter-mode-hint">${o("filter_mode_hint")}</p>
      </div>
      <div class="ig-field-control">
        <div
          class="ig-segmented"
          role="group"
          aria-labelledby="${n}-filter-mode-label"
          aria-describedby="${n}-filter-mode-hint"
        >
          ${Mi.map(r=>c`
              <button
                type="button"
                class="mv-btn-secondary ig-seg-btn"
                aria-pressed=${e.filter_check_mode===r?"true":"false"}
                ?disabled=${s}
                @click=${()=>i.onUpdateDraft(d=>({...d,filter_check_mode:r}))}
              >
                ${o(ct[r])}
              </button>
            `)}
        </div>
      </div>
    </div>

    ${e.filter_check_mode==="custom"?c`
            <div class="ig-field ig-field-row">
              <div class="ig-field-copy">
                <label class="ig-label" for="${n}-filter-days">${o("filter_days_label")}</label>
                <p class="ig-hint" id="${n}-filter-days-hint">${o("filter_days_hint")}</p>
                ${l?c`<p class="ig-error-text" id="${n}-filter-days-err">
                        ${te(l,i)}
                      </p>`:p}
              </div>
              <div class="ig-field-control">
                <div class="ig-input-wrap">
                  <input
                    id="${n}-filter-days"
                    name="filter_check_days"
                    type="text"
                    inputmode="numeric"
                    class="ig-input ig-input-compact"
                    .value=${e.filter_check_days}
                    aria-invalid=${l?"true":"false"}
                    aria-describedby="${n}-filter-days-hint${l?` ${n}-filter-days-err`:""}"
                    ?disabled=${s}
                    @input=${r=>{let d=r.target.value;i.onUpdateDraft(g=>({...g,filter_check_days:d}))}}
                  />
                  <span class="ig-unit" aria-hidden="true">d</span>
                </div>
              </div>
            </div>
          `:p}

    <div class="ig-switch-row">
      <div class="ig-switch-copy">
        <span class="ig-label" id="${n}-season-label">${o("filter_season_label")}</span>
        <p class="ig-hint" id="${n}-season-desc">${o("filter_season_desc")}</p>
      </div>
      <button
        type="button"
        role="switch"
        class="mv-switch ${e.filter_heating_season_hint?"is-checked":""}"
        aria-checked=${e.filter_heating_season_hint?"true":"false"}
        aria-labelledby="${n}-season-label"
        aria-describedby="${n}-season-desc"
        ?disabled=${s}
        @click=${()=>i.onUpdateDraft(r=>({...r,filter_heating_season_hint:!r.filter_heating_season_hint}))}
      >
        <span class="mv-switch-thumb"></span>
      </button>
    </div>
  `}function ne(i){return mi(i,!1)?i.trim():null}function ut(i){let{uid:n,draft:e,payload:t,lang:a,canManage:o,saving:s,t:l}=i,r=!o||s,d=ee(i,"max_requests_per_second"),g=i.gatewayMgmt?Ei(i.gatewayMgmt):p,m=ne(t.gateway_device_url),h=ne(t.integration_url);return c`
    ${g}

    <div class="ig-field ig-field-row ${g!==p?"ig-advanced-rate-row":""}">
      <div class="ig-field-copy">
        <label class="ig-label" for="${n}-request-rate">${l("request_rate_label")}</label>
        <p class="ig-hint" id="${n}-rate-hint">
          ${l("request_rate_hint",{min:T(t.min_requests_per_second,1,a),max:T(t.max_requests_per_second_limit,1,a)})}
        </p>
        ${d?c`<p class="ig-error-text" id="${n}-rate-err">
                ${te(d,i)}
              </p>`:p}
      </div>
      <div class="ig-field-control">
        <div class="ig-input-wrap">
          <input
            id="${n}-request-rate"
            name="max_requests_per_second"
            type="text"
            inputmode="decimal"
            class="ig-input ig-input-compact"
            .value=${e.max_requests_per_second}
            aria-invalid=${d?"true":"false"}
            aria-describedby="${n}-rate-hint${d?` ${n}-rate-err`:""}"
            ?disabled=${r}
            @input=${f=>{let v=f.target.value;i.onUpdateDraft(x=>({...x,max_requests_per_second:v}))}}
          />
          <span class="ig-unit" aria-hidden="true">${l("request_rate_unit")}</span>
        </div>
      </div>
    </div>

    ${m?c`
            <div class="ig-link-row">
              <div class="ig-switch-copy">
                <span class="ig-label">${l("gateway_device_label")}</span>
                <p class="ig-hint">${l("gateway_device_desc")}</p>
              </div>
              <a
                class="mv-btn-secondary ig-link-btn"
                href=${m}
                @click=${f=>X(f,m)}
              >
                <ha-icon icon="mdi:router-wireless-settings" aria-hidden="true"></ha-icon>
                <span>${l("gateway_device_btn")}</span>
              </a>
            </div>
          `:p}

    ${h?c`
            <div class="ig-link-row">
              <div class="ig-switch-copy">
                <span class="ig-label">${l("rescan_label")}</span>
                <p class="ig-hint">${l("rescan_desc")}</p>
              </div>
              <a
                class="mv-btn-secondary ig-link-btn"
                href=${h}
                @click=${f=>X(f,h)}
              >
                <ha-icon icon="mdi:cog-sync-outline" aria-hidden="true"></ha-icon>
                <span>${l("rescan_btn")}</span>
              </a>
            </div>
          `:p}
  `}function Se(i,n){switch(i){case"dashboard":return gt(n);case"physics":return pt(n);case"filters":return mt(n);case"advanced":return ut(n)}}var Xi=oe`
  ha-card {
    --mv-stack-gap: 10px;
    container-name: ig-settings-card;
  }

  .ig-header-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .ig-toolbar-btn {
    min-height: 28px;
    padding: 4px 10px;
  }

  /* ── Flat Hairline Disclosure List ─────────────────────────────────────── */
  .ig-flat-list {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .ig-flat-section {
    container-type: inline-size;
    container-name: ig-section;
    display: flex;
    flex-direction: column;
    min-width: 0;
    border-top: 1px solid var(--mv-divider);
  }

  .ig-flat-section:first-child {
    border-top: none;
  }

  .ig-disclosure-btn {
    appearance: none;
    box-sizing: border-box;
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px 10px;
    margin: 0;
    padding: 12px 4px;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    text-align: start;
    cursor: pointer;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .ig-disclosure-btn:hover:not(:disabled) {
    background: var(--mv-state-hover);
  }

  .ig-disclosure-btn.is-invalid:hover:not(:disabled) {
    background: var(--mv-tint-error);
  }

  .ig-disclosure-lead {
    display: flex;
    align-items: center;
    gap: 10px;
    flex: 1 1 0;
    min-width: 0;
  }

  .ig-section-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    --mdc-icon-size: 20px;
    line-height: 1;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .ig-disclosure-btn.is-dirty .ig-section-icon {
    color: var(--mv-primary-accent);
  }

  .ig-disclosure-btn.is-invalid .ig-section-icon {
    color: var(--mv-error-accent);
  }

  .ig-disclosure-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    flex: 1 1 auto;
    min-width: 0;
  }

  .ig-disclosure-title-row {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
  }

  .ig-disclosure-title {
    font-size: var(--mv-font-l);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
    hyphens: auto;
    overflow-wrap: break-word;
  }

  .ig-disclosure-sub {
    font-size: var(--mv-font-s);
    font-weight: 500;
    line-height: 1.3;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .ig-disclosure-trail {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .ig-dirty-dot {
    width: 7px;
    height: 7px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-primary-accent);
    flex-shrink: 0;
  }

  .ig-issue-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    --mdc-icon-size: 16px;
    color: var(--mv-error-accent);
    flex-shrink: 0;
  }

  .ig-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    --mdc-icon-size: 18px;
    line-height: 1;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
    transition: transform var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .ig-chevron.is-open {
    transform: rotate(180deg);
  }

  .ig-disclosure-body {
    container-type: inline-size;
    container-name: ig-section;
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 4px 4px 16px 34px;
    min-width: 0;
    animation: mv-panel-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  /* ── Form Layout & Controls ────────────────────────────────────────────── */
  .ig-fieldset {
    border: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }

  .ig-legend,
  .ig-subheading {
    margin: 0;
    padding: 0;
    font-size: var(--mv-font-s);
    font-weight: 700;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--mv-subtle-muted);
  }

  .ig-field-grid,
  .ig-planner-grid {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  .ig-field {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .ig-field-row {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .ig-field-copy {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .ig-field-control {
    display: flex;
    align-items: center;
    width: 100%;
    min-width: 0;
  }

  .ig-field-control > .ig-input-wrap {
    width: 100%;
  }

  .ig-field-row .ig-hint,
  .ig-switch-copy .ig-hint {
    font-size: var(--mv-font-s);
  }

  .ig-label {
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
  }

  .ig-hint {
    margin: 0;
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .ig-error-text {
    margin: 0;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: var(--mv-lh-normal);
    color: var(--mv-error-accent);
    overflow-wrap: anywhere;
  }

  .ig-input-wrap {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .ig-input,
  .ig-select {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    height: 38px;
    min-height: 38px;
    padding: 6px 10px;
    border-radius: var(--mv-radius-s);
    border: 1px solid var(--mv-control-border);
    background-color: var(--mv-surface-card);
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-m);
    line-height: 1.3;
    font-variant-numeric: tabular-nums;
    transition:
      border-color var(--mv-dur-fast) var(--mv-ease-standard),
      background-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .ig-select {
    appearance: none;
    -webkit-appearance: none;
    padding-inline: 10px 34px;
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%2378828e' stroke-width='2.25' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-position: right 10px center;
    background-size: 16px 16px;
    cursor: pointer;
  }

  :host(:dir(rtl)) .ig-select,
  .ig-select:dir(rtl) {
    background-position: left 10px center;
  }

  .ig-select option {
    background-color: var(--mv-surface-card, #fff);
    color: var(--primary-text-color, #212121);
  }

  .ig-input:hover:not(:disabled),
  .ig-select:hover:not(:disabled) {
    border-color: var(--mv-border-strong);
  }

  .ig-input:focus-visible,
  .ig-select:focus-visible {
    border-color: var(--mv-primary-accent);
  }

  .ig-input[aria-invalid="true"],
  .ig-select[aria-invalid="true"] {
    border-color: var(--mv-error-accent);
  }

  .ig-input:disabled,
  .ig-select:disabled {
    opacity: 0.6;
    cursor: not-allowed;
  }

  .ig-unit {
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    white-space: nowrap;
    flex-shrink: 0;
  }

  .ig-input-compact {
    width: 100%;
  }

  /* ── Segmented Mode Row ────────────────────────────────────────────────── */
  .ig-segmented {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
  }

  .ig-seg-btn {
    min-height: 32px;
    padding: 5px 11px;
  }

  .ig-seg-btn[aria-pressed="true"] {
    background: var(--mv-active-fill);
    border-color: var(--mv-primary-accent);
    color: var(--primary-text-color, #212121);
    font-weight: 700;
  }

  /* ── Switch Row ────────────────────────────────────────────────────────── */
  .ig-switch-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    padding-top: 12px;
    border-top: 1px solid var(--mv-divider);
    min-width: 0;
  }

  .ig-switch-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    flex: 1 1 auto;
    min-width: 0;
  }

  /* ── Room Order List ───────────────────────────────────────────────────── */
  .ig-room-order-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .ig-room-order-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 6px 2px;
    min-width: 0;
  }

  .ig-room-order-item + .ig-room-order-item {
    border-top: 1px solid color-mix(in srgb, var(--mv-divider) 60%, transparent);
  }

  .ig-room-order-info {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 8px;
    flex: 1 1 auto;
    min-width: 0;
  }

  .ig-order-index {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 22px;
    height: 22px;
    padding: 0 5px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-recessed);
    color: var(--mv-subtle-muted);
    font-size: var(--mv-font-s);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    flex-shrink: 0;
  }

  .ig-room-name {
    font-size: var(--mv-font-m);
    font-weight: 600;
    color: var(--primary-text-color, #212121);
    hyphens: auto;
    overflow-wrap: break-word;
  }

  .ig-room-meta {
    font-size: var(--mv-font-s);
    font-weight: 500;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .ig-order-actions {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .ig-move-btn {
    min-width: 30px;
    min-height: 30px;
    padding: 0;
    justify-content: center;
    --mdc-icon-size: 18px;
  }

  /* ── Live DIN 4-Stage Target Preview & Room Volume Summary ─────────────── */
  .ig-din-preview {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 12px;
    padding: 8px 12px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-tonal);
    min-width: 0;
  }

  .ig-din-preview-label {
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  .ig-din-preview-values {
    font-size: var(--mv-font-m);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .ig-subheading-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 10px;
    min-width: 0;
  }

  .ig-volume-total {
    font-size: var(--mv-font-s);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--mv-subtle-muted);
  }

  /* ── Per-Room Physics List ─────────────────────────────────────────────── */
  .ig-room-physics-list {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .ig-room-physics-row {
    display: grid;
    grid-template-columns: minmax(110px, 1fr) minmax(96px, 120px) minmax(160px, 1.3fr);
    align-items: center;
    gap: 8px 12px;
    padding: 9px 2px;
    min-width: 0;
  }

  .ig-room-physics-row.is-volumes-only {
    grid-template-columns: minmax(110px, 1fr) minmax(96px, 120px);
  }

  .ig-room-physics-row + .ig-room-physics-row {
    border-top: 1px solid color-mix(in srgb, var(--mv-divider) 65%, transparent);
  }

  .ig-room-physics-name {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .ig-room-physics-cell {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .ig-inline-cell-label {
    display: none;
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  /* ── Nested Planner Disclosure ─────────────────────────────────────────── */
  .ig-planner-disclosure {
    border: 1px solid var(--mv-divider);
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-recessed);
    padding: 0;
  }

  .ig-planner-summary {
    list-style: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 10px;
    cursor: pointer;
    font-size: var(--mv-font-m);
    font-weight: 600;
    color: var(--primary-text-color, #212121);
  }

  .ig-planner-summary::-webkit-details-marker {
    display: none;
  }

  .ig-planner-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 2px 10px 10px;
  }

  /* ── Gateway Management, Pairing & Paired Units ────────────────────────── */
  .ig-reload-banner.is-workspace {
    padding: 12px 16px 0;
  }

  .ig-gw-mgmt,
  .ig-gw-empty-onboarding {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }

  .ig-gw-empty-onboarding {
    align-items: flex-start;
    padding: 14px;
    border-radius: var(--mv-radius-m);
    background: var(--mv-surface-tonal);
  }

  .ig-gw-empty-head,
  .ig-gw-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 10px;
    width: 100%;
    min-width: 0;
  }

  .ig-gw-empty-title-wrap {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .ig-gw-empty-title-wrap ha-icon {
    color: var(--mv-primary-accent);
    --mdc-icon-size: 20px;
    flex-shrink: 0;
  }

  .ig-gw-empty-title {
    margin: 0;
    font-size: var(--mv-font-l);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .ig-gw-head-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .ig-gw-hw-sub {
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-tight);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .ig-gw-chips {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
  }

  .ig-gw-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .ig-gw-actions .mv-btn-secondary {
    min-height: 36px;
    padding: 7px 14px;
    font-size: var(--mv-font-m);
    --mdc-icon-size: 17px;
    max-width: 100%;
  }

  .ig-gw-empty-onboarding .mv-btn-secondary:where(:not(.is-danger)) {
    background: var(--mv-surface-card);
  }

  .ig-gw-action-error.is-empty:not(:first-child),
  .ig-dialog-error.is-empty:not(:first-child) {
    margin-block-start: -10px;
  }

  .ig-paired-disclosure {
    display: flex;
    flex-direction: column;
    border-top: 1px solid var(--mv-divider);
    padding-top: 4px;
    min-width: 0;
  }

  .ig-paired-toggle {
    appearance: none;
    box-sizing: border-box;
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin: 0;
    padding: 8px 4px;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    text-align: start;
    cursor: pointer;
    transition: background-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .ig-paired-toggle:hover {
    background: var(--mv-state-hover);
  }

  .ig-paired-toggle-lead {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .ig-paired-toggle-lead ha-icon {
    width: 18px;
    height: 18px;
    --mdc-icon-size: 18px;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .ig-paired-toggle-trail {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .ig-paired-list {
    display: flex;
    flex-direction: column;
    padding-top: 4px;
    min-width: 0;
  }

  .ig-paired-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 10px;
    padding: 7px 4px;
    min-width: 0;
  }

  .ig-paired-row + .ig-paired-row {
    border-top: 1px solid color-mix(in srgb, var(--mv-divider) 65%, transparent);
  }

  .ig-paired-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    flex: 1 1 140px;
    min-width: 0;
  }

  .ig-paired-unbind-btn {
    flex-shrink: 0;
    max-width: 100%;
  }

  .ig-advanced-rate-row {
    padding-top: 12px;
    border-top: 1px solid var(--mv-divider);
  }

  /* ── Open-Source Support Footer ────────────────────────────────────────── */
  .ig-support-footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 3px 7px;
    padding-top: 10px;
    border-top: 1px solid var(--mv-divider);
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    min-width: 0;
  }

  .ig-support-footer.is-workspace {
    padding: 12px 16px;
  }

  .ig-support-prefix {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .ig-support-links {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px;
    margin-inline-start: -3px;
    min-width: 0;
  }

  .ig-support-sep {
    user-select: none;
  }

  .mv-chip.ig-ws-pairing-chip {
    display: block;
    max-width: 112px;
    padding-block: 3px;
    line-height: 1.333;
    text-align: start;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ig-ws-nav-btn:has(.ig-ws-pairing-chip) {
    flex-wrap: wrap;
    row-gap: 4px;
  }

  .ig-ws-nav-btn:has(.ig-ws-pairing-chip) .ig-ws-nav-lead {
    flex: 1 0 100%;
  }

  .ig-ws-nav-btn:has(.ig-ws-pairing-chip) .ig-ws-nav-trail {
    box-sizing: border-box;
    width: 100%;
    padding-inline-start: 26px;
    justify-content: flex-start;
  }

  .ig-ws-nav-btn:has(.ig-ws-pairing-chip) .mv-chip.ig-ws-pairing-chip {
    max-width: 100%;
  }

  /* ── External Link Row (Rescan) ────────────────────────────────────────── */
  .ig-link-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 12px;
    padding-top: 10px;
    border-top: 1px solid var(--mv-divider);
  }

  .ig-link-btn {
    text-decoration: none;
    white-space: nowrap;
  }

  /* ── Save / Discard Bar ────────────────────────────────────────────────── */
  .ig-save-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 10px;
    padding-top: 10px;
    border-top: 1px solid var(--mv-divider);
  }

  .ig-save-status {
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--primary-text-color, #212121);
  }

  .ig-save-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-inline-start: auto;
  }

  /* ── Split-Pane Settings Workspace (layout: "workspace") ───────────────── */
  ha-card.ig-ws-card {
    padding: 0;
    overflow: visible;
  }

  .ig-ws-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 10px;
    padding: 10px 12px;
    border-bottom: 1px solid var(--mv-divider);
    border-start-start-radius: inherit;
    border-start-end-radius: inherit;
  }

  .ig-ws-header-lead {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .ig-ws-header-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .ig-ws-header-sub {
    display: none;
    margin: 0;
    font-size: var(--mv-font-s);
    line-height: 1.3;
    color: var(--mv-subtle-muted);
  }

  .ig-ws-header-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-inline-start: auto;
  }

  .ig-ws-mobile-nav {
    display: grid;
    grid-template-columns: 1fr;
    gap: 6px 8px;
    padding: 8px 12px;
    border-bottom: 1px solid var(--mv-divider);
    background: var(--mv-surface-recessed);
  }

  .ig-ws-mobile-nav.has-subpage {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .ig-ws-mobile-field {
    display: flex;
    flex-direction: column;
    gap: 0;
    min-width: 0;
  }

  .ig-ws-mobile-nav .ig-select {
    height: 36px;
    min-height: 36px;
    padding-block: 4px;
  }

  .ig-ws-dirty-guard {
    margin: 10px 14px 0;
    align-items: center;
  }

  .ig-ws-dirty-guard-text {
    margin: 0;
    flex: 1 1 200px;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: var(--mv-lh-normal);
    color: var(--primary-text-color, #212121);
    overflow-wrap: break-word;
  }

  .ig-ws-dirty-guard-actions {
    flex-shrink: 0;
  }

  .ig-ws-dirty-stay,
  .ig-ws-dirty-discard {
    white-space: nowrap;
  }

  .ig-ws-split {
    display: grid;
    grid-template-columns: 1fr;
    min-width: 0;
  }

  .ig-ws-sidebar {
    display: none;
    flex-direction: column;
    gap: 14px;
    padding: 12px 10px;
    border-inline-end: 1px solid var(--mv-divider);
    background: color-mix(in srgb, var(--mv-surface-recessed) 55%, var(--mv-surface-card));
    min-width: 0;
  }

  .ig-ws-nav-group {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .ig-ws-nav-group-sep {
    padding-top: 12px;
    border-top: 1px solid var(--mv-divider);
  }

  .ig-ws-group-title {
    padding: 0 8px 4px;
    font-size: var(--mv-font-s);
    font-weight: 700;
    letter-spacing: 0.05em;
    text-transform: uppercase;
    color: var(--mv-subtle-muted);
  }

  .ig-ws-nav-list,
  .ig-ws-room-list {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .ig-ws-nav-btn,
  .ig-ws-branch-btn {
    appearance: none;
    box-sizing: border-box;
    width: 100%;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 36px;
    margin: 0;
    padding: 7px 9px;
    border: 1px solid transparent;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-m);
    font-weight: 500;
    line-height: 1.25;
    text-align: start;
    cursor: pointer;
    transition:
      background-color var(--mv-dur-fast) var(--mv-ease-standard),
      border-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .ig-ws-nav-btn:hover,
  .ig-ws-branch-btn:hover {
    background: var(--mv-state-hover);
  }

  .ig-ws-nav-btn.is-active {
    background: var(--mv-active-fill);
    border-color: color-mix(in srgb, var(--mv-primary-accent) 45%, transparent);
    box-shadow: inset 3px 0 0 0 var(--mv-primary-accent);
    font-weight: 600;
  }

  .ig-ws-nav-btn.is-active .ig-ws-nav-icon {
    color: var(--mv-primary-accent);
  }

  .ig-ws-nav-lead {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex: 1 1 0;
    min-width: 0;
  }

  .ig-ws-nav-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    --mdc-icon-size: 18px;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .ig-ws-nav-label {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }

  .ig-ws-nav-trail {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex-shrink: 0;
  }

  .ig-ws-nav-meta {
    font-size: var(--mv-font-s);
    font-weight: 500;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .ig-ws-branch-btn {
    justify-content: flex-start;
    min-height: 32px;
    padding: 5px 8px;
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  .ig-ws-branch-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    --mdc-icon-size: 16px;
    transition: transform var(--mv-dur-fast) var(--mv-ease-standard);
    flex-shrink: 0;
  }

  .ig-ws-branch-chevron.is-open {
    transform: rotate(90deg);
  }

  .ig-ws-branch-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .ig-ws-room-branch {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .ig-ws-room-btn {
    padding-inline-start: 10px;
    min-height: 34px;
  }

  .ig-ws-room-btn.is-expanded {
    font-weight: 600;
  }

  .ig-ws-room-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    --mdc-icon-size: 15px;
    color: var(--mv-subtle-muted);
    transition: transform var(--mv-dur-fast) var(--mv-ease-standard);
    flex-shrink: 0;
  }

  .ig-ws-room-chevron.is-open {
    transform: rotate(90deg);
  }

  .ig-ws-subpage-list {
    display: flex;
    flex-direction: column;
    gap: 1px;
    padding-inline-start: 22px;
    padding-block: 2px 4px;
    min-width: 0;
  }

  .ig-ws-subpage-btn {
    min-height: 32px;
    padding: 5px 10px;
    font-size: var(--mv-font-m);
    color: var(--mv-subtle-muted);
  }

  .ig-ws-subpage-btn:hover,
  .ig-ws-subpage-btn.is-active {
    color: var(--primary-text-color, #212121);
  }

  .ig-embed-state {
    display: block;
    min-width: 0;
  }

  .ig-ws-status-dot {
    width: 7px;
    height: 7px;
    border-radius: var(--mv-radius-pill);
    flex-shrink: 0;
  }

  .ig-ws-status-dot.tone-ok {
    background: var(--mv-recovery-accent);
  }

  .ig-ws-status-dot.tone-error {
    background: var(--mv-error-accent);
  }

  .ig-ws-status-dot.tone-muted {
    background: var(--mv-subtle-muted);
  }

  .ig-ws-main {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .ig-ws-form {
    display: flex;
    flex-direction: column;
    flex: 1 1 auto;
    min-width: 0;
  }

  .ig-ws-detail-body {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 18px 20px 20px;
    flex: 1 1 auto;
    min-width: 0;
  }

  .ig-ws-detail-head {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .ig-ws-detail-title {
    margin: 0;
    font-size: var(--mv-font-l);
    font-weight: 700;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
  }

  .ig-ws-detail-desc {
    margin: 0;
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
  }

  .ig-ws-section-fields {
    container-type: inline-size;
    container-name: ig-section;
    display: flex;
    flex-direction: column;
    gap: 14px;
    min-width: 0;
  }

  .ig-ws-save-bar {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 12px;
    min-height: 58px;
    padding: 12px 20px;
    border-top: 1px solid var(--mv-divider);
    background: color-mix(in srgb, var(--mv-surface-recessed) 55%, var(--mv-surface-card));
  }

  .ig-ws-save-hint {
    font-size: var(--mv-font-s);
    font-weight: 500;
    color: var(--mv-subtle-muted);
    flex: 1 1 180px;
    min-width: 0;
  }

  .ig-ws-room-head {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--mv-divider);
    min-width: 0;
  }

  .ig-ws-room-top {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 8px 12px;
    min-width: 0;
  }

  .ig-ws-room-title-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 8px;
    min-width: 0;
  }

  .ig-ws-crumb-room,
  .ig-ws-crumb-sep {
    font-size: var(--mv-font-m);
    font-weight: 500;
    color: var(--mv-subtle-muted);
  }

  .ig-ws-room-menu-anchor {
    flex-shrink: 0;
  }

  .ig-ws-room-menu-btn {
    width: 36px;
    height: 36px;
    min-height: 36px;
    padding: 0;
    border-radius: var(--mv-radius-pill);
    --mdc-icon-size: 20px;
  }

  .ig-ws-room-menu-btn.is-active {
    background: var(--mv-active-fill);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .ig-ws-room-menu .mv-menu-item > ha-icon:last-child:not(:first-child) {
    margin-inline-start: auto;
    --mdc-icon-size: 15px;
    opacity: 0.78;
  }

  .ig-ws-tabpanel {
    min-width: 0;
  }

  @container ig-section (min-width: 33.75rem) {
    .ig-field-row,
    .ig-link-row {
      display: grid;
      grid-template-columns: minmax(180px, 1fr) auto;
      align-items: center;
      gap: 4px 20px;
    }

    .ig-field-row > .ig-field-control {
      justify-content: flex-end;
    }

    .ig-field-row .ig-select {
      width: clamp(220px, 36cqi, 320px);
    }

    .ig-field-row .ig-input-wrap {
      justify-content: flex-end;
    }

    .ig-field-row .ig-input-compact {
      width: 112px;
      max-width: 112px;
    }

    .ig-field-row .ig-segmented {
      justify-content: flex-end;
    }
  }

  @container ig-settings-card (min-width: 45rem) {
    .ig-ws-header {
      padding: 14px 16px;
      gap: 10px 12px;
    }

    .ig-ws-header-sub {
      display: block;
    }

    .ig-ws-mobile-nav {
      display: none;
    }

    .ig-ws-split {
      grid-template-columns: clamp(13.5rem, 27cqi, 17rem) minmax(0, 1fr);
      min-height: 540px;
    }

    .ig-ws-sidebar {
      display: flex;
    }
  }

  @container ig-settings-card (max-width: 36rem) {
    .ig-ws-room-head .ig-ws-detail-desc {
      display: none;
    }

    .ig-ws-room-head {
      padding-bottom: 8px;
    }
  }

  @container ig-section (max-width: 32.5rem) {
    .ig-field-grid,
    .ig-planner-grid,
    .ig-room-physics-row,
    .ig-room-physics-row.is-volumes-only {
      grid-template-columns: 1fr;
    }

    .ig-room-physics-row {
      gap: 6px;
    }

    .ig-room-physics-name {
      padding-top: 0;
    }

    .ig-inline-cell-label {
      display: block;
    }
  }

  @container ig-settings-card (max-width: 32.5rem) {
    .ig-disclosure-body {
      padding-inline-start: 0;
    }

    .ig-ws-detail-body {
      padding: 12px 12px 16px;
    }

    .ig-ws-save-bar {
      padding: 10px 12px;
    }
  }

  @media (pointer: coarse) {
    .ig-move-btn {
      min-width: 38px;
      min-height: 38px;
    }

    .ig-input,
    .ig-select {
      min-height: 40px;
    }

    .ig-ws-nav-btn {
      min-height: 40px;
    }
  }

  @media (forced-colors: active) {
    .ig-gw-empty-onboarding,
    .ig-din-preview,
    .ig-ws-dirty-guard {
      border: 1px solid CanvasText;
    }

    .ig-input,
    .ig-select {
      border-color: ButtonBorder;
      background: Field;
      color: FieldText;
    }

    .ig-dirty-dot {
      forced-color-adjust: none;
      background: Highlight;
    }

    .ig-ws-nav-btn.is-active {
      forced-color-adjust: none;
      border: 2px solid Highlight;
      background: Highlight;
      color: HighlightText;
      box-shadow: none;
    }

    .ig-ws-nav-btn.is-active .ig-ws-nav-icon,
    .ig-ws-nav-btn.is-active .ig-ws-nav-meta,
    .ig-ws-nav-btn.is-active .ig-issue-icon,
    .ig-ws-nav-btn.is-active .ig-ws-room-chevron {
      color: HighlightText;
    }

    .ig-ws-nav-btn.is-active .ig-dirty-dot {
      background: HighlightText;
    }

    .ig-ws-nav-btn.is-active .ig-ws-pairing-chip {
      forced-color-adjust: auto;
      background: Canvas;
      color: CanvasText;
      border-color: HighlightText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .ig-disclosure-btn,
    .ig-paired-toggle,
    .ig-chevron,
    .ig-disclosure-body,
    .ig-input,
    .ig-select,
    .ig-ws-nav-btn,
    .ig-ws-branch-btn,
    .ig-ws-branch-chevron,
    .ig-ws-room-chevron {
      animation: none;
      transition: none;
    }
  }
`;var _t={"meltem-device-config-hub-card":async()=>(await import("./device-config-hub-card-UKKB5YDC.js")).MeltemDeviceConfigHubCard,"meltem-unit-settings-card":async()=>(await import("./unit-settings-card-UEW3JVSK.js")).MeltemUnitSettingsCard,"meltem-schedule-card":async()=>(await import("./schedule-card-UUUQXXU2.js")).MeltemScheduleCard};function ht(i,n){if(i===n)return!0;if(!i||!n)return!1;let e=Object.keys(i),t=Object.keys(n);if(e.length!==t.length)return!1;for(let a of e)if(!Object.hasOwn(n,a)||i[a]!==n[a])return!1;return!0}function ke(i,n){if(!i)return null;let e=i;if(typeof e[n]=="function")return e;let t=i.firstElementChild;return t&&typeof t[n]=="function"?t:null}var Ve=class extends ii{constructor(){super();this._mountedTag=null;this._mountedEl=null;this._appliedConfig=null;this._pendingAction=null;this._mountGen=0;this._loading=!1,this._loadError=null}static{this.styles=[re,le,se,oe`
      :host {
        display: block;
        min-width: 0;
      }

      .ig-embed-slot {
        display: block;
        min-width: 0;
      }

      .ig-embed-state {
        display: block;
        min-width: 0;
      }
    `]}static{this.properties={cardTag:{attribute:!1},cardConfig:{attribute:!1},hass:{attribute:!1},language:{attribute:!1},_loading:{state:!0},_loadError:{state:!0}}}get mountedElement(){return this._mountedEl}hasUnsavedChanges(){return ke(this._mountedEl,"hasUnsavedChanges")?.hasUnsavedChanges?.()===!0}discardUnsavedChanges(){ke(this._mountedEl,"discardUnsavedChanges")?.discardUnsavedChanges?.()}triggerUnitAction(e){if(this._mountedEl&&!this._loading){this._invokeAction(e);return}this._pendingAction=e}_invokeAction(e){e==="refresh"?ke(this._mountedEl,"triggerRefresh")?.triggerRefresh?.():ke(this._mountedEl,"toggleCopyPanel")?.toggleCopyPanel?.()}disconnectedCallback(){this._mountGen+=1,this._pendingAction=null,this._loading=!1,super.disconnectedCallback()}willUpdate(e){if(e.has("cardTag")){let t=this.cardTag;t?this._mountedTag!==t&&(this._loadError=null,this._loading=!customElements.get(t)):(this._loading=!1,this._loadError=null)}}updated(e){if(e.has("cardTag")||!this._mountedEl&&!this._loadError&&!this._loading){if(this.cardTag&&(this._mountedTag!==this.cardTag||!this._mountedEl)){this._ensureMounted();return}if(!this.cardTag&&this._mountedEl){this._clearMounted();return}}this._syncMountedElement()}_clearMounted(){this._mountedTag=null,this._mountedEl=null,this._appliedConfig=null,this._pendingAction=null,this.renderRoot.querySelector(".ig-embed-slot")?.replaceChildren()}_resolvedLang(){return ce(this.hass??null,this.language)}async _ensureMounted(){let e=this.cardTag,t=this.renderRoot.querySelector(".ig-embed-slot");if(!e||!t)return;let a=++this._mountGen;if(this._mountedTag!==e&&this._clearMounted(),this._loadError!==null&&(this._loadError=null),!customElements.get(e)){this._loading||(this._loading=!0);try{let s=D(_t,e);if(!s)throw new Error(`Unknown embedded card tag: ${String(e)}`);let l=await s();if(!this.isConnected||a!==this._mountGen||this.cardTag!==e)return;Te(e,l)}catch(s){if(!this.isConnected||a!==this._mountGen||this.cardTag!==e)return;let l=this._resolvedLang(),r=z(s,void 0,l);this._loading=!1,this._pendingAction=null,this._loadError=G(J,l,"embed_load_error",{reason:r});return}}if(!this.isConnected||a!==this._mountGen||this.cardTag!==e)return;let o=document.createElement(e);if(o.setAttribute("data-mv-embedded",""),this._mountedTag=e,this._mountedEl=o,this._appliedConfig=null,this._loading&&(this._loading=!1),this._loadError!==null&&(this._loadError=null),t.replaceChildren(o),this._syncMountedElement(),this._pendingAction){let s=this._pendingAction;this._pendingAction=null,this._invokeAction(s)}}_syncMountedElement(){let e=this._mountedEl;if(!e)return;let t=this.cardConfig??{};ht(this._appliedConfig,t)||(this._appliedConfig={...t},e.setConfig({...t})),this.hass!==void 0&&(e.hass=this.hass)}render(){let e=this._resolvedLang();return c`
      ${this._loadError?c`
              <div class="ig-embed-state">
                ${vi(this._loadError,G(de,e,"retry"),()=>{this._ensureMounted()})}
              </div>
            `:this._loading?c`<div class="ig-embed-state">${fi([28,72,72])}</div>`:p}
      <div class="ig-embed-slot"></div>
    `}};Te("mv-embedded-card-host",Ve);var vt=["keypad","programs","cross_air","standby","sensors","external_input","schedule"],ft={dashboard:"workspace_desc_dashboard",physics:"workspace_desc_physics",filters:"workspace_desc_filters",advanced:"workspace_desc_advanced"},yt={keypad:"workspace_page_keypad",programs:"workspace_page_programs",cross_air:"workspace_page_cross_air",standby:"workspace_page_standby",sensors:"workspace_page_sensors",external_input:"workspace_page_external_input",schedule:"workspace_page_schedule"};function Fe(i,n){return i==="standby"&&n.profile_label.includes("M-WRG-S")?"workspace_page_standby_no_leds":yt[i]}function ae(i){return!i||i==="settings"?"keypad":vt.find(n=>n===i)??"keypad"}function qe(i){let n=["keypad","programs","cross_air","standby"];return i.has_humidity_sensor&&n.push("sensors"),n.push("external_input","schedule"),n}function je(i,n){return qe(n).includes(i)?i:"keypad"}function Ye(i){return i==="dashboard"||i==="physics"||i==="filters"||i==="advanced"}function q(i){return i.startsWith("room:")?i.slice(5):null}function j(i,n){if(!i)return"dashboard";if(i==="dashboard"||i==="physics"||i==="filters"||i==="advanced")return i;if(i==="hub"&&n.length>0)return"hub";if(i.startsWith("room:")){let e=i.slice(5);if(n.some(t=>t.key===e))return`room:${e}`}return"dashboard"}function bt(i,n){let{draft:e,payload:t,lang:a,t:o}=n;switch(i){case"dashboard":{let s=t.rooms.length;return s===1?o("workspace_nav_meta_dashboard_one"):o("workspace_nav_meta_dashboard",{count:R(s,a)})}case"physics":{let s=e.living_area_m2.trim();if(!s)return"\u2013";let l=Number(s.replace(",","."));return`${Number.isFinite(l)?T(l,l%1===0?0:1,a):s} m\xB2`}case"filters":return e.filter_check_mode==="off"?o("workspace_nav_meta_filters_off"):e.filter_check_mode==="half_year"?o("workspace_nav_meta_filters_half_year"):o("workspace_nav_meta_filters_custom",{days:e.filter_check_days.trim()||"182"});case"advanced":{let s=Number(e.max_requests_per_second.replace(",","."));return`${Number.isFinite(s)?T(s,1,a):e.max_requests_per_second} ${o("request_rate_unit")}`}}}function wt(i,n){return n?.gateway_connected===!1?"error":i?!i.available&&i.initializing!==!0?"error":i.available?"ok":"muted":"muted"}function xt(i,n){if(!i.showHeader)return p;let{payload:e,dirtyCount:t,lang:a,t:o}=i,s=ne(e.integration_url),l=n===0?o("workspace_subtitle_zero"):n===1?o("workspace_subtitle_one"):o("workspace_subtitle",{count:R(n,a)});return c`
    <div class="ig-ws-header">
      <div class="ig-ws-header-lead">
        <span class="mv-icon-badge is-primary" aria-hidden="true">
          <ha-icon icon="mdi:cog-outline" aria-hidden="true"></ha-icon>
        </span>
        <div class="ig-ws-header-copy">
          <h2 class="mv-card-title">${o("workspace_title")}</h2>
          <p class="ig-ws-header-sub">${l}</p>
        </div>
      </div>
      <div class="ig-ws-header-actions">
        ${t>0?c`<span class="mv-chip is-compact is-primary">${o("workspace_unsaved_pill")}</span>`:p}
        ${s?c`
                <a
                  class="mv-btn-secondary ig-toolbar-btn"
                  href=${s}
                  @click=${r=>X(r,s)}
                >
                  <span>${o("workspace_ha_integration_short")}</span>
                  <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                </a>
              `:p}
      </div>
    </div>
  `}function St(i,n,e){let{uid:t,activeNode:a,roomSubpage:o,t:s}=i,l=e?qe(e):[],r=e?je(o,e):"keypad";return c`
    <div class="ig-ws-mobile-nav ${e?"has-subpage":""}">
      <div class="ig-ws-mobile-field">
        <label class="mv-sr-only" for="${t}-ws-mobile-sel">
          ${s("workspace_mobile_section_label")}
        </label>
        <select
          id="${t}-ws-mobile-sel"
          class="ig-select"
          .value=${Ne(a)}
          @change=${d=>{let g=d.target;i.onSelectNode(j(g.value,n))===!1&&(g.value=a)}}
        >
          <optgroup label=${s("workspace_group_integration")}>
            ${K.map(d=>{let g=s(ie(d)),m=d==="advanced"&&i.canManage&&i.pairingBadge?`${g} (${i.pairingBadge.label})`:g;return c`
                <option value=${d} ?selected=${a===d}>
                  ${m}
                </option>
              `})}
          </optgroup>
          ${n.length>0?c`
                  <optgroup label=${s("workspace_group_devices")}>
                    <option value="hub" ?selected=${a==="hub"}>
                      ${s("workspace_hub_label")}
                    </option>
                    ${n.map(d=>{let g=`room:${d.key}`;return c`
                        <option value=${g} ?selected=${a===g}>
                          ${d.name} (#${d.slave})
                        </option>
                      `})}
                  </optgroup>
                `:p}
        </select>
      </div>
      ${e?c`
              <div class="ig-ws-mobile-field">
                <label class="mv-sr-only" for="${t}-ws-mobile-subpage">
                  ${s("workspace_mobile_subpage_label")}
                </label>
                <select
                  id="${t}-ws-mobile-subpage"
                  class="ig-select"
                  .value=${Ne(r)}
                  @change=${d=>{let g=d.target;i.onSelectRoomSubpage(ae(g.value))===!1&&(g.value=r)}}
                >
                  ${l.map(d=>c`
                      <option value=${d} ?selected=${r===d}>
                        ${s(Fe(d,e))}
                      </option>
                    `)}
                </select>
              </div>
            `:p}
    </div>
  `}function kt(i,n,e){let{uid:t,activeNode:a,roomSubpage:o,dirtySections:s,errors:l,devicesExpanded:r,lang:d,t:g}=i,m=`${t}-ws-devices-list`;return c`
    <nav class="ig-ws-sidebar" aria-label=${g("workspace_nav_aria")}>
      <div class="ig-ws-nav-group">
        <div class="ig-ws-group-title">${g("workspace_group_integration")}</div>
        <div class="ig-ws-nav-list">
          ${K.map(h=>{let f=a===h,v=s.has(h),x=l.some(S=>S.section===h);return c`
              <button
                type="button"
                class="ig-ws-nav-btn ${f?"is-active":""}"
                aria-current=${f?"page":p}
                @click=${()=>i.onSelectNode(h)}
              >
                <span class="ig-ws-nav-lead">
                  <ha-icon
                    class="ig-ws-nav-icon"
                    icon=${xe(h)}
                    aria-hidden="true"
                  ></ha-icon>
                  <span class="ig-ws-nav-label">${g(ie(h))}</span>
                </span>
                <span class="ig-ws-nav-trail">
                  ${x?c`<ha-icon
                          class="ig-issue-icon"
                          icon="mdi:alert-circle-outline"
                          aria-hidden="true"
                        ></ha-icon>`:v?c`<span class="ig-dirty-dot" aria-hidden="true"></span>`:p}
                  ${h==="advanced"&&i.canManage&&i.pairingBadge?c`
                          <span
                            class="mv-chip is-compact${Z(i.pairingBadge.tone==="muted"?void 0:i.pairingBadge.tone)} ig-ws-pairing-chip"
                          >
                            ${i.pairingBadge.label}
                          </span>
                        `:c`<span class="ig-ws-nav-meta">${bt(h,i)}</span>`}
                </span>
              </button>
            `})}
        </div>
      </div>

      ${n.length>0?c`
              <div class="ig-ws-nav-group ig-ws-nav-group-sep">
                <div class="ig-ws-group-title">${g("workspace_group_devices")}</div>
                <div class="ig-ws-nav-list">
                  <button
                    type="button"
                    class="ig-ws-nav-btn ${a==="hub"?"is-active":""}"
                    aria-current=${a==="hub"?"page":p}
                    @click=${()=>i.onSelectNode("hub")}
                  >
                    <span class="ig-ws-nav-lead">
                      <ha-icon
                        class="ig-ws-nav-icon"
                        icon="mdi:compare-horizontal"
                        aria-hidden="true"
                      ></ha-icon>
                      <span class="ig-ws-nav-label">${g("workspace_hub_label")}</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    class="ig-ws-branch-btn"
                    aria-expanded=${r?"true":"false"}
                    aria-controls=${r?m:p}
                    @click=${()=>i.onToggleDevicesBranch()}
                  >
                    <ha-icon
                      class="ig-ws-branch-chevron ${r?"is-open":""}"
                      icon="mdi:chevron-right"
                      aria-hidden="true"
                    ></ha-icon>
                    <span class="ig-ws-branch-label">
                      ${g("workspace_devices_branch",{count:R(n.length,d)})}
                    </span>
                  </button>

                  ${r?c`
                          <div class="ig-ws-room-list" id=${m}>
                            ${n.map(h=>{let f=`room:${h.key}`,v=a===f,x=e.get(h.key),S=wt(x,i.hubPayload),k=v?qe(h):[],I=v?je(o,h):"keypad",u=`${t}-ws-sub-${h.key}`,y=x?.schedule_count??0,w=i.embeddedDirtyUnitKey===h.key;return c`
                                <div class="ig-ws-room-branch">
                                  <button
                                    type="button"
                                    class="ig-ws-nav-btn ig-ws-room-btn ${v?"is-expanded":""}"
                                    aria-expanded=${v?"true":"false"}
                                    aria-controls=${v?u:p}
                                    @click=${()=>i.onSelectNode(f)}
                                  >
                                    <span class="ig-ws-nav-lead">
                                      <ha-icon
                                        class="ig-ws-room-chevron ${v?"is-open":""}"
                                        icon="mdi:chevron-right"
                                        aria-hidden="true"
                                      ></ha-icon>
                                      <span
                                        class="ig-ws-status-dot tone-${S}"
                                        aria-hidden="true"
                                      ></span>
                                      <span class="ig-ws-nav-label">${h.name}</span>
                                    </span>
                                    <span class="ig-ws-nav-trail">
                                      ${w?c`<span class="ig-dirty-dot" aria-hidden="true"></span>`:p}
                                      <span class="ig-ws-nav-meta">#${h.slave}</span>
                                    </span>
                                  </button>

                                  ${v?c`
                                          <div class="ig-ws-subpage-list" id=${u}>
                                            ${k.map($=>{let E=I===$,_=w&&($==="schedule"?I==="schedule":!!i.embeddedDirtySections?.has($));return c`
                                                <button
                                                  type="button"
                                                  class="ig-ws-nav-btn ig-ws-subpage-btn ${E?"is-active":""}"
                                                  aria-current=${E?"page":p}
                                                  @click=${()=>i.onSelectRoomSubpage($)}
                                                >
                                                  <span class="ig-ws-nav-label">
                                                    ${g(Fe($,h))}
                                                  </span>
                                                  <span class="ig-ws-nav-trail">
                                                    ${_?c`<span class="ig-dirty-dot" aria-hidden="true"></span>`:p}
                                                    ${$==="schedule"&&y>0?c`<span class="ig-ws-nav-meta"
                                                            >${R(y,d)}</span
                                                          >`:p}
                                                  </span>
                                                </button>
                                              `})}
                                          </div>
                                        `:p}
                                </div>
                              `})}
                          </div>
                        `:p}
                </div>
              </div>
            `:p}
    </nav>
  `}function Zi(i,n){let{payload:e,canManage:t,saving:a,dirtyCount:o,reloadRecommended:s,actionError:l,t:r,tc:d}=n;return c`
    <form class="ig-ws-form" novalidate @submit=${g=>n.onSubmit(g)}>
      <div class="ig-ws-detail-body">
        <div class="ig-ws-detail-head">
          <h3 class="ig-ws-detail-title">${r(ie(i))}</h3>
          <p class="ig-ws-detail-desc">${r(ft[i])}</p>
        </div>

        ${t?p:W({severity:"info",icon:"mdi:lock-outline",title:r("readonly_admin_hint")})}

        <div class="ig-ws-section-fields">
          ${Se(i,n)}
        </div>

        ${V({role:"alert",politeness:"assertive",content:_e({message:l,dismissLabel:d("close"),onDismiss:()=>n.onDismissActionError()})})}
      </div>

      ${e.can_manage?c`
              <div class="ig-ws-save-bar ${o>0||a?"is-dirty":""}">
                ${o>0||a?c`
                        <span class="ig-save-status">
                          ${o===1?r("unsaved_changes_one"):r("unsaved_changes",{count:o})}
                        </span>
                        <div class="ig-save-actions">
                          <button
                            type="button"
                            class="mv-btn-secondary"
                            ?disabled=${a}
                            @click=${()=>n.onDiscard()}
                          >
                            ${r("discard")}
                          </button>
                          <button type="submit" class="mv-btn-primary" ?disabled=${a}>
                            ${a?r("saving"):r("save_changes_count",{count:o})}
                          </button>
                        </div>
                      `:s?c`
                          <span class="ig-ws-save-hint">${r("reload_hint")}</span>
                          <div class="ig-save-actions">
                            <button
                              type="button"
                              class="mv-btn-secondary ig-toolbar-btn"
                              @click=${()=>n.onReloadPage()}
                            >
                              ${r("reload_btn")}
                            </button>
                          </div>
                        `:c`
                          <span class="ig-ws-save-hint">${r("workspace_all_saved")}</span>
                          <div class="ig-save-actions">
                            <button type="submit" class="mv-btn-primary" disabled>
                              ${r("save_changes")}
                            </button>
                          </div>
                        `}
              </div>
            `:p}
    </form>
  `}function $t(i){let{entryId:n,roomNavigationEnabled:e,hass:t,t:a}=i,o={show_header:!1,room_navigation_enabled:e};return n&&(o.entry_id=n),c`
    <div class="ig-ws-detail-body">
      <div class="ig-ws-detail-head">
        <h3 class="ig-ws-detail-title">${a("workspace_hub_label")}</h3>
        <p class="ig-ws-detail-desc">${a("workspace_hub_desc")}</p>
      </div>
      <mv-embedded-card-host
        .cardTag=${"meltem-device-config-hub-card"}
        .cardConfig=${o}
        .hass=${t}
        .language=${i.lang}
      ></mv-embedded-card-host>
    </div>
  `}function Ct(i,n,e){let{entryId:t,roomSubpage:a,roomNavigationEnabled:o,hass:s,host:l,t:r}=e,d=je(a,i),g=r(Fe(d,i)),m=[],h=n?.profile_label||i.profile_label;h&&m.push(h),i.floor_name&&m.push(i.floor_name),m.push(`#${i.slave}`);let f=!!(o&&n?.room_path),v={unit:i.key,show_header:!1,show_unit_badge:!1,show_profile_badge:!1,hide_toolbar_actions:!0,active_section:d==="schedule"?"keypad":d};t&&(v.entry_id=t);let x={unit:i.key,show_header:!1,show_unit_badge:!1,show_profile_badge:!1,gateway_clock_status:e.payload.gateway?.clock_status??null};t&&(x.entry_id=t);let S=ne(i.device_url),k=!!(f&&n?.room_path),I=d!=="schedule",u=n?n.available:!0,y=()=>e.onCloseRoomMenu?.(),w=[];I&&e.canManage&&(w.push({label:r("workspace_refresh_unit"),icon:"mdi:refresh",disabled:!u,onSelect:()=>{y(),e.onRefreshUnit?.()}}),e.payload.rooms.length>1&&w.push({label:r("workspace_copy_unit"),icon:"mdi:content-copy",disabled:!u,onSelect:()=>{y(),e.onCopyUnit?.()}}));let $=[];S&&$.push({label:r("workspace_open_device"),icon:"mdi:devices",trailingIcon:"mdi:open-in-new",href:S,onSelect:N=>{y(),X(N,S)}}),k&&n?.room_path&&$.push({label:r("workspace_open_room"),icon:"mdi:door-open",trailingIcon:"mdi:open-in-new",onSelect:()=>{y(),pi(n.room_path,{host:l})}});let E=[...w,...w.length>0&&$.length>0?["divider"]:[],...$];e.canManage&&e.payload.gateway&&(E.length>0&&E.push("divider"),E.push({label:r("unit_unbind_btn"),icon:"mdi:link-variant-off",extraClass:"is-danger",disabled:e.unbindDisabled,onSelect:()=>{y(),e.onOpenUnbindModal({name:i.name,slave:i.slave})}}));let _=!!(e.roomMenuOpen&&E.length>0),b=l.shadowRoot?.querySelector(".ig-ws-room-menu-btn")??null;return c`
    <div class="ig-ws-detail-body">
      <div class="ig-ws-room-head">
        <div class="ig-ws-room-top">
          <div class="ig-ws-detail-head">
            <div class="ig-ws-room-title-row">
              <span class="ig-ws-crumb-room">${i.name}</span>
              <span class="ig-ws-crumb-sep" aria-hidden="true">›</span>
              <h3 class="ig-ws-detail-title">${g}</h3>
              <span class="mv-chip is-compact is-muted">${m.join(" \xB7 ")}</span>
            </div>
            <p class="ig-ws-detail-desc">${r("workspace_room_subtitle")}</p>
          </div>
          ${E.length>0?c`
                  <div class="mv-menu-anchor ig-ws-room-menu-anchor" data-menu="room-actions">
                    <button
                      type="button"
                      class="mv-btn-secondary ig-ws-room-menu-btn ${_?"is-active":""}"
                      aria-haspopup="menu"
                      aria-expanded=${_?"true":"false"}
                      aria-label=${r("workspace_room_actions_aria")}
                      title=${r("workspace_room_actions_aria")}
                      @click=${()=>e.onToggleRoomMenu?.()}
                    >
                      <ha-icon icon="mdi:dots-vertical" aria-hidden="true"></ha-icon>
                    </button>
                    ${wi({open:_,items:E,ariaLabel:r("workspace_room_actions_aria"),align:"end",extraClass:"ig-ws-room-menu",onClose:y,restoreFocusTo:b})}
                  </div>
                `:p}
        </div>
      </div>

      <div class="ig-ws-tabpanel">
        ${d==="schedule"?c`
                <mv-embedded-card-host
                  .cardTag=${"meltem-schedule-card"}
                  .cardConfig=${x}
                  .hass=${s}
                  .language=${e.lang}
                  @mv-embedded-dirty-change=${N=>e.onEmbeddedDirtyChange?.(N)}
                ></mv-embedded-card-host>
              `:c`
                <mv-embedded-card-host
                  .cardTag=${"meltem-unit-settings-card"}
                  .cardConfig=${v}
                  .hass=${s}
                  .language=${e.lang}
                  @mv-embedded-dirty-change=${N=>e.onEmbeddedDirtyChange?.(N)}
                  @mv-copy-close=${()=>e.onEmbeddedCopyClose?.()}
                ></mv-embedded-card-host>
              `}
      </div>
    </div>
  `}function Xe(i){return c`
    <ha-card class="is-chrome-state">
      <div class="mv-stack">
        ${i.showHeader?c`
                <div class="mv-card-header">
                  <div class="mv-card-header-start">
                    <span class="mv-icon-badge is-primary" aria-hidden="true">
                      <ha-icon icon="mdi:cog-outline" aria-hidden="true"></ha-icon>
                    </span>
                    <h2 class="mv-card-title">${i.title}</h2>
                  </div>
                </div>
              `:p}
        ${W({severity:"info",icon:"mdi:lock-outline",title:i.message})}
      </div>
    </ha-card>
  `}function Et(i){let n=i.pendingNavGuard;if(!n)return p;let e=n.unitName?i.t("workspace_dirty_guard_prompt_unit",{unit:n.unitName}):i.t("workspace_dirty_guard_prompt"),t=`${i.uid}-dirty-guard-prompt`;return c`
    <div
      class="mv-confirm-bar is-warn ig-ws-dirty-guard"
      role="region"
      aria-labelledby=${t}
    >
      <p id=${t} class="ig-ws-dirty-guard-text">${e}</p>
      <div class="mv-confirm-actions ig-ws-dirty-guard-actions">
        <button
          type="button"
          class="mv-btn-secondary ig-ws-dirty-stay"
          @click=${()=>i.onCancelDirtyNav?.()}
        >
          ${i.t("workspace_dirty_guard_stay")}
        </button>
        <button
          type="button"
          class="mv-btn-primary ig-ws-dirty-discard"
          @click=${()=>i.onConfirmDiscardNav?.()}
        >
          ${i.t("workspace_dirty_guard_discard")}
        </button>
      </div>
    </div>
  `}function Ji(i){if(we(i.widgetError,i.hass))return Xe({showHeader:i.showHeader,title:i.t("workspace_title"),message:i.t("readonly_admin_hint")});let n=L(i.payload,i.draft),e=j(i.activeNode,n),t=new Map;for(let s of i.hubPayload?.units??[])t.set(s.key,s);let a=null,o;if(Ye(e))o=Zi(e,i);else if(e==="hub")o=$t(i);else{let s=q(e);a=n.find(l=>l.key===s)??n[0]??null,o=a?Ct(a,t.get(a.key),i):Zi("dashboard",i)}return c`
    <ha-card class="ig-ws-card">
      ${xt(i,n.length)}
      ${ye(i.holdingOver,i.t,!0)}
      ${he(i.widgetError,i.tc("retry"),()=>i.onRetryWidget())}
      ${St(i,n,a)}
      ${Et(i)}
      <div class="ig-ws-split">
        ${kt(i,n,t)}
        <div class="ig-ws-main">${o}</div>
      </div>
      ${be(i.showSupportLinks,i.t,i.tc,!0)}
      ${i.dialogs??p}
    </ha-card>
  `}var Rt=0,Qi="settings_workspace:devices_branch",$e="meltem_disclosure_v1:settings_workspace_nav",Ce="meltem_disclosure_v1:settings_workspace_room_tab",et=1e4;function Ze(i){return`integration_settings:${i}`}function It(i){let n=new Set;for(let e of K)Pe(Ze(e),i)===!0&&n.add(e);return n}function Ee(i,n){try{let t=(n?.ownerDocument?.defaultView??(typeof window<"u"?window:null))?.localStorage?.getItem(i);return t?.trim()?t.trim():null}catch{return null}}function Re(i,n,e){try{(e?.ownerDocument?.defaultView??(typeof window<"u"?window:null))?.localStorage?.setItem(i,n)}catch{}}function Ie(i,n){let e=n?.trim();return e?`${i}:${e}`:i}function Dt(i){return i==="workspace"?"workspace":"compact"}var it=class extends hi{constructor(){super({subscribeType:U.subscribeIntegrationSettings,fallbackType:U.integrationSettings,initialConfig:{}});this._uid=`ig${++Rt}`;this._saveGen=0;this._gatewayActionGen=0;this._lastPayload=null;this._draftBaseline=null;this._lastValidPayload=null;this._savedOverride=null;this._unitSelectWindow=null;this._beforeUnloadWindow=null;this._reloadHoldoverUntilMs=0;this._reloadHoldoverTimer=null;this._pairingWasResumable=!1;this._pairingUserCollapsedWhileRunning=!1;this._acknowledgedPairingFailureKey=null;this._pairingDialogLoadPromise=null;this._hadSavedNav=!1;this._didApplyInitialEmptyNav=!1;this._boundConfirmDialog=null;this._unbindConfirmLightDismiss=null;this._handleBeforeUnload=e=>{this._hasAnyUnsavedChanges()&&e.preventDefault()};this._handleHashChange=()=>{if(!this._isWorkspace())return;let e=this._hostWindow(),t=ze(e?.location?.hash);if(!t)return;let a=this._resolvedData(),o=a?.found?L(a,this._draft??P(a)):[],s=j(t.node,o),l=t.subpage?ae(t.subpage):void 0;if(this._wouldLoseDraftOnNodeSwitch(s)||s===j(this._activeNode,o)&&l!==void 0&&this._wouldLoseDraftOnSubpageSwitch(l)){this._pendingNav={kind:"hash",node:s,page:l},H(this,[".ig-ws-dirty-stay",".ig-ws-dirty-discard"]);return}this._commitWorkspaceNode(s,!1),l!==void 0&&this._commitRoomSubpage(l,!1)};this._handleSelectUnitEvent=e=>{if(!this._isWorkspace())return;let a=e.detail;if(!a?.unitKey)return;let o=this._config.entry_id??this._widget.data?.entry_id??null;if(o&&a.entryId&&a.entryId!==o)return;let s=`room:${a.unitKey}`;if(a.handled=!0,a.checkOnly){!a.force&&this._wouldLoseDraftOnNodeSwitch(s)&&e.preventDefault();return}a.force?(this._discardActiveViewDrafts(),this._commitWorkspaceNode(s,!0)):this._selectWorkspaceNode(s)};this._hubWidget=new gi(this,{subscribeType:U.subscribeDeviceConfigHub,fallbackType:U.deviceConfigHub,getParams:()=>this._wsParams(),getWatchKey:()=>""}),this._escape=new di(this),this._outsidePointer=new ci(this),this._draft=null,this._expandedSections=new Set,this._saving=!1,this._actionError=null,this._reloadRecommended=!1,this._activeNode="dashboard",this._roomSubpage="keypad",this._roomMenuOpen=!1,this._devicesExpanded=!0,this._pairedUnitsExpanded=!1,this._embeddedDirtyUnitKey=null,this._embeddedDirtySections=new Set,this._pendingNav=null,this._gatewayActionBusy=!1,this._gatewayActionKind=null,this._gatewayActionError=null,this._gatewayConfirmModal=null,this._pairingDialogLoaded=!1,this._pairingDialogOpen=!1}static{this._meta=ei("meltem-integration-settings-card")}static{this.styles=[re,se,oi,le,si,ri,ti,li,ai,ki,Si,ni,Xi]}static{this.properties={_draft:{state:!0},_expandedSections:{state:!0},_saving:{state:!0},_actionError:{state:!0},_reloadRecommended:{state:!0},_activeNode:{state:!0},_roomSubpage:{state:!0},_roomMenuOpen:{state:!0},_devicesExpanded:{state:!0},_pairedUnitsExpanded:{state:!0},_embeddedDirtyUnitKey:{state:!0},_embeddedDirtySections:{state:!0},_pendingNav:{state:!0},_gatewayActionBusy:{state:!0},_gatewayActionKind:{state:!0},_gatewayActionError:{state:!0},_gatewayConfirmModal:{state:!0},_pairingDialogLoaded:{state:!0},_pairingDialogOpen:{state:!0}}}_isWorkspace(){return this._config.layout==="workspace"}_hostWindow(){return this.ownerDocument?.defaultView??(typeof window<"u"?window:null)}_embeddedHost(){return this.shadowRoot?.querySelector("mv-embedded-card-host")??null}_hasIntegrationDraftChanges(){let e=this._resolvedData();return!e?.found||!this._draft?!1:He(e,this._draft).count>0}_hasEmbeddedUnsavedChanges(){return this._embeddedDirtyUnitKey!==null||this._embeddedHost()?.hasUnsavedChanges()===!0}_hasAnyUnsavedChanges(){return this._hasIntegrationDraftChanges()||this._hasEmbeddedUnsavedChanges()}_wouldLoseDraftOnNodeSwitch(e){let t=this._resolvedData(),a=t?.found?L(t,this._draft??P(t)):[],o=j(this._activeNode,a);return e===o?!1:!!(Ye(o)&&this._hasIntegrationDraftChanges()||q(o)!==null&&this._hasEmbeddedUnsavedChanges())}_wouldLoseDraftOnSubpageSwitch(e){return e===this._roomSubpage?!1:this._roomSubpage==="schedule"!=(e==="schedule")&&this._hasEmbeddedUnsavedChanges()}_syncBeforeUnloadGuard(){let e=this._hostWindow(),t=this.isConnected&&this._hasAnyUnsavedChanges()&&e!==null;t&&this._beforeUnloadWindow!==e?(this._detachBeforeUnloadGuard(),e.addEventListener("beforeunload",this._handleBeforeUnload),this._beforeUnloadWindow=e):t||this._detachBeforeUnloadGuard()}_detachBeforeUnloadGuard(){this._beforeUnloadWindow&&(this._beforeUnloadWindow.removeEventListener("beforeunload",this._handleBeforeUnload),this._beforeUnloadWindow=null)}_syncWorkspaceWindowListener(){let e=this._hostWindow(),t=this.isConnected&&this._isWorkspace()&&e!==null;t&&this._unitSelectWindow!==e?(this._detachWorkspaceWindowListener(),e.addEventListener(Ae,this._handleSelectUnitEvent),e.addEventListener("hashchange",this._handleHashChange),this._unitSelectWindow=e,e.dispatchEvent(new CustomEvent(Qe))):t||this._detachWorkspaceWindowListener()}_detachWorkspaceWindowListener(){this._unitSelectWindow&&(this._unitSelectWindow.removeEventListener(Ae,this._handleSelectUnitEvent),this._unitSelectWindow.removeEventListener("hashchange",this._handleHashChange),this._unitSelectWindow=null)}_storageEntryId(){return this._config.entry_id??this._widget.data?.entry_id??null}_syncUrlHash(e,t){if(!this._isWorkspace())return;let a=this._hostWindow();if(!a?.history?.replaceState||!a.location)return;let o=Fi(e,e.startsWith("room:")?t:void 0);if(a.location.hash!==o)try{a.history.replaceState(a.history.state,"",`${a.location.pathname}${a.location.search}${o}`)}catch{}}connectedCallback(){super.connectedCallback();let e=new Set(It(this));this._pairingWasResumable&&!this._pairingUserCollapsedWhileRunning&&e.add("advanced"),this._expandedSections=e;let t=Pe(Qi,this);this._devicesExpanded=t!==!1;let a=this._storageEntryId(),o=Ee(Ie(Ce,a),this)??Ee(Ce,this);this._roomSubpage=ae(o);let s=this._isWorkspace()?ze(this._hostWindow()?.location?.hash):null;if(s)this._hadSavedNav=!0,this._activeNode=s.node,s.subpage&&(this._roomSubpage=ae(s.subpage));else{let l=Ee(Ie($e,a),this)??Ee($e,this);this._hadSavedNav=l!==null,l&&(this._activeNode=l)}this._syncWorkspaceWindowListener(),this._syncBeforeUnloadGuard()}disconnectedCallback(){this._roomMenuOpen=!1,this._pendingNav=null,this._embeddedDirtyUnitKey=null,this._embeddedDirtySections=new Set,this._escape.stop(),this._outsidePointer.stop(),this._detachConfirmLightDismiss(),this._detachWorkspaceWindowListener(),this._detachBeforeUnloadGuard(),this._resetTransientGatewayState(!1),this._clearReloadHoldover(),super.disconnectedCallback()}_detachConfirmLightDismiss(){this._unbindConfirmLightDismiss?.(),this._unbindConfirmLightDismiss=null,this._boundConfirmDialog=null}_syncConfirmLightDismiss(e){e!==this._boundConfirmDialog&&(this._detachConfirmLightDismiss(),e&&(this._boundConfirmDialog=e,this._unbindConfirmLightDismiss=xi(e,()=>this._closeGatewayConfirmModal(),{canDismiss:()=>!this._gatewayActionBusy,manageAttribute:!1})))}updated(e){super.updated(e),this._escape.sync(this._pendingNav!==null,a=>{a.preventDefault(),this._cancelDirtyNav()}),this._outsidePointer.sync(this._roomMenuOpen,()=>{this._roomMenuOpen=!1},a=>{let o=this.shadowRoot?.querySelector(".ig-ws-room-menu-anchor");return!!(o&&a.includes(o))});let t=this.shadowRoot?.querySelector("dialog.ig-confirm-dialog")??null;this._syncConfirmLightDismiss(t),e.has("_gatewayConfirmModal")&&t&&(this._gatewayConfirmModal&&!t.open&&t.isConnected?(t.showModal(),this.shadowRoot?.querySelector(".ig-dialog-cancel")?.focus()):!this._gatewayConfirmModal&&t.open&&t.close()),this._syncBeforeUnloadGuard()}_normalizeConfig(e){return{type:me(e.type),entry_id:me(e.entry_id),show_header:ue(e.show_header),layout:Dt(e.layout),room_navigation_enabled:ue(e.room_navigation_enabled),show_support_links:ue(e.show_support_links),language:me(e.language)}}_cardSizeOptions(){return{layout:this._config.layout??"compact"}}_configResetAction(e,t,a){return e.entry_id!==t.entry_id?"clear":super._configResetAction(e,t,a)}_onConfigChanged(e,t){e.entry_id!==t.entry_id?(this._draft=null,this._draftBaseline=null,this._lastPayload=null,this._lastValidPayload=null,this._savedOverride=null,this._actionError=null,this._reloadRecommended=!1,this._didApplyInitialEmptyNav=!1,this._pendingNav=null,this._embeddedDirtyUnitKey=null,this._embeddedDirtySections=new Set,this._resetTransientGatewayState(!0),this._clearReloadHoldover(),this._hubWidget.resetForConfig(!0)):e.language!==t.language&&this._hubWidget.resetForConfig(!1),this._hubWidget.setHass(t.layout==="workspace"?this._widget.hass:null),this._syncWorkspaceWindowListener()}_onHassChanged(e,t){this._hubWidget.setHass(this._isWorkspace()?t:null),t||this._resetTransientGatewayState(!1)}_clearReloadHoldover(){this._reloadHoldoverUntilMs=0,this._reloadHoldoverTimer!==null&&(clearTimeout(this._reloadHoldoverTimer),this._reloadHoldoverTimer=null)}_armReloadHoldover(){this._savedOverride=null,this._clearReloadHoldover(),this._reloadHoldoverUntilMs=Date.now()+et,this._reloadHoldoverTimer=setTimeout(()=>{this._reloadHoldoverTimer=null,this._reloadHoldoverUntilMs=0,this.requestUpdate()},et)}_isInReloadHoldover(){return this._reloadHoldoverUntilMs>0&&Date.now()<this._reloadHoldoverUntilMs}_resetTransientGatewayState(e){this._gatewayActionGen+=1,this._gatewayActionBusy=!1,this._gatewayActionKind=null,this._gatewayActionError=null,this._gatewayConfirmModal=null;let t=this.shadowRoot?.querySelector("dialog.ig-confirm-dialog");t?.open&&t.close(),e&&(this._pairedUnitsExpanded=!1,this._pairingDialogOpen=!1,this._pairingWasResumable=!1,this._pairingUserCollapsedWhileRunning=!1,this._acknowledgedPairingFailureKey=null)}async _ensurePairingDialogLoaded(){this._pairingDialogLoaded||(this._pairingDialogLoadPromise||(this._pairingDialogLoadPromise=import("./pairing_dialog-4SXHRHCG.js").catch(e=>{throw this._pairingDialogLoadPromise=null,e})),await this._pairingDialogLoadPromise,this.isConnected&&(this._pairingDialogLoaded=!0))}async _openPairingDialog(){try{await this._ensurePairingDialogLoaded(),this.isConnected&&(this._pairingDialogOpen=!0)}catch(e){if(!this.isConnected)return;let t=z(e,void 0,this._lang());this._gatewayActionError=t,O(t,{kind:"error",host:this,lang:this._lang()})}}_refreshAfterGatewayAction(){this._widget.isSubscribed||(this._widget.invalidateWatchKey(),this._widget.refresh()),this._isWorkspace()&&!this._hubWidget.isSubscribed&&(this._hubWidget.invalidateWatchKey(),this._hubWidget.refresh())}_wsParams(){let e={language:ce(this._widget.hass,this._config.language)};return this._config.entry_id&&(e.entry_id=this._config.entry_id),e}_onPayload(e){if(this._savedOverride?.found&&e.found&&Vi(e.server_now_utc,this._savedOverride.server_now_utc))return;this._savedOverride=null;let t=this._isInReloadHoldover();if(e.found)this._lastValidPayload=e,this._clearReloadHoldover();else{if(t)return;this._lastValidPayload=null}let a=this._draftBaseline??this._lastPayload;if(this._lastPayload=e,!e.found){this._resetTransientGatewayState(!0),this._draft=null,this._draftBaseline=null;return}if(!e.can_manage)this._resetTransientGatewayState(!0);else if(Q(e.pairing)){if(this._acknowledgedPairingFailureKey=null,this._pairingWasResumable||(this._pairingUserCollapsedWhileRunning=!1),!this._isWorkspace()&&!this._pairingUserCollapsedWhileRunning){let s=new Set(this._expandedSections);s.add("advanced"),this._expandedSections=s}this._pairingWasResumable=!0,this._ensurePairingDialogLoaded()}else this._pairingWasResumable=!1,this._pairingUserCollapsedWhileRunning=!1;this._didApplyInitialEmptyNav||(this._didApplyInitialEmptyNav=!0,e.can_manage&&e.rooms.length===0&&!this._hadSavedNav&&(this._activeNode="advanced")),this._draft===null||!a?.found?this._draft=P(e):this._draft=zi(a,e,this._draft),this._draftBaseline=e}_t(e,t){return G(J,this._lang(),e,t)}_tc(e,t){return G(de,this._lang(),e,t)}_toggleSection(e){let t=new Set(this._expandedSections),a=!t.has(e);a?t.add(e):t.delete(e),pe(Ze(e),a,this),e==="advanced"&&(Q(this._resolvedData()?.pairing)&&(this._pairingUserCollapsedWhileRunning=!a),a||(this._gatewayActionError=null)),this._expandedSections=t}_toggleAllSections(){let e=K.every(a=>this._expandedSections.has(a)),t=new Set;for(let a of K)pe(Ze(a),!e,this),e||t.add(a);Q(this._resolvedData()?.pairing)&&(this._pairingUserCollapsedWhileRunning=e),e&&(this._gatewayActionError=null),this._expandedSections=t}_dismissGatewayActionError(){let e=this.shadowRoot?.activeElement?.closest(".ig-gw-action-error")!==null;this._gatewayActionError=null,e&&H(this,[".ig-gw-pair-btn",".ig-disclosure-btn"])}_dismissConfirmModalError(){let e=this.shadowRoot?.activeElement?.closest(".ig-dialog-error")!==null;this._gatewayActionError=null,e&&H(this,['.ig-confirm-dialog [data-action="confirm-modal"]',".ig-dialog-cancel"])}_openGatewayConfirmModal(e){this._gatewayActionBusy||(this._gatewayActionError=null,this._gatewayConfirmModal=e)}_closeGatewayConfirmModal(){if(this._gatewayActionBusy)return;let e=this.shadowRoot?.querySelector("dialog.ig-confirm-dialog");e?.open?e.close():(this._gatewayActionError=null,this._gatewayConfirmModal=null)}_onConfirmDialogCancel(e){this._gatewayActionBusy&&e.preventDefault()}_onConfirmDialogClose(){let e=this.shadowRoot?.querySelector("dialog.ig-confirm-dialog");e&&(e.returnValue=""),this._gatewayActionError=null,this._gatewayConfirmModal=null}async _syncGatewayTime(e){let t=this._widget.hass;if(!t||this._gatewayActionBusy)return;let a=++this._gatewayActionGen;this._gatewayActionBusy=!0,this._gatewayActionKind="sync_tz",this._gatewayActionError=null;let o=this._lang(),s=e?.trim()||null,l={type:U.syncGatewayTimeSettings,language:o};s&&(l.entry_id=s);try{let r=await t.callWS(l);if(a!==this._gatewayActionGen||!this.isConnected)return;let d=r?.dst_rule_supported===!1?`${this._t("gateway_mgmt_sync_tz_toast")} \xB7 ${this._t("gateway_mgmt_sync_tz_non_eu_note")}`:this._t("gateway_mgmt_sync_tz_toast");O(d,{kind:"success",host:this,lang:o}),this._refreshAfterGatewayAction()}catch(r){if(a!==this._gatewayActionGen||!this.isConnected)return;let d=z(r,void 0,this._lang());this._gatewayActionError=d,O(d,{kind:"error",host:this,lang:this._lang()})}finally{a===this._gatewayActionGen&&(this._gatewayActionBusy=!1,this._gatewayActionKind=null)}}async _confirmGatewayModal(e){let t=this._gatewayConfirmModal,a=this._widget.hass;if(!t||!a||this._gatewayActionBusy)return;let o=++this._gatewayActionGen;this._gatewayActionBusy=!0,this._gatewayActionKind=t.kind,this._gatewayActionError=null;let s=this._lang(),l=e?.trim()||null;try{if(t.kind==="reboot"){let r={type:U.rebootGateway,language:s};if(l&&(r.entry_id=l),await a.callWS(r),o!==this._gatewayActionGen||!this.isConnected)return;this._gatewayActionBusy=!1,this._gatewayActionKind=null,this._closeGatewayConfirmModal(),O(this._t("gateway_mgmt_reboot_toast"),{kind:"success",host:this,lang:s})}else{let r={type:U.unbindUnit,slave:t.unit.slave,remove_from_ha:!0,language:s};l&&(r.entry_id=l);let d=await a.callWS(r);if(o!==this._gatewayActionGen||!this.isConnected)return;d?.reloading&&this._armReloadHoldover(),this._gatewayActionBusy=!1,this._gatewayActionKind=null,this._closeGatewayConfirmModal(),O(this._t("unit_unbind_toast",{unit:t.unit.name}),{kind:"success",host:this,lang:s})}this._refreshAfterGatewayAction()}catch(r){if(o!==this._gatewayActionGen||!this.isConnected)return;this._clearReloadHoldover();let d=z(r,void 0,this._lang());this._gatewayActionError=d,this._gatewayActionBusy=!1,this._gatewayActionKind=null,O(d,{kind:"error",host:this,lang:this._lang()})}finally{o===this._gatewayActionGen&&(this._gatewayActionBusy=!1,this._gatewayActionKind=null)}}_commitWorkspaceNode(e,t){this._roomMenuOpen=!1,this._pendingNav=null,q(e)!==q(this._activeNode)&&(this._embeddedDirtyUnitKey=null,this._embeddedDirtySections=new Set),this._activeNode=e;let a=this._storageEntryId();Re(Ie($e,a),e,this),Re($e,e,this),t&&this._syncUrlHash(e,this._roomSubpage)}_commitRoomSubpage(e,t){this._roomMenuOpen=!1,this._pendingNav=null,this._roomSubpage==="schedule"!=(e==="schedule")&&(this._embeddedDirtyUnitKey=null,this._embeddedDirtySections=new Set),this._roomSubpage=e;let a=this._storageEntryId();Re(Ie(Ce,a),e,this),Re(Ce,e,this),t&&this._syncUrlHash(this._activeNode,e)}_selectWorkspaceNode(e){return this._wouldLoseDraftOnNodeSwitch(e)?(this._roomMenuOpen=!1,this._pendingNav={kind:"node",node:e},H(this,[".ig-ws-dirty-stay",".ig-ws-dirty-discard"]),!1):(this._commitWorkspaceNode(e,!0),!0)}_selectRoomSubpage(e){return this._wouldLoseDraftOnSubpageSwitch(e)?(this._roomMenuOpen=!1,this._pendingNav={kind:"subpage",page:e},H(this,[".ig-ws-dirty-stay",".ig-ws-dirty-discard"]),!1):(this._commitRoomSubpage(e,!0),!0)}_discardActiveViewDrafts(){this._hasIntegrationDraftChanges()&&this._discardChanges(),this._hasEmbeddedUnsavedChanges()&&(this._embeddedHost()?.discardUnsavedChanges(),this._embeddedDirtyUnitKey=null,this._embeddedDirtySections=new Set)}_confirmDiscardNav(){let e=this._pendingNav;this._pendingNav=null,e&&(this._discardActiveViewDrafts(),e.kind==="node"?this._commitWorkspaceNode(e.node,!0):e.kind==="subpage"?this._commitRoomSubpage(e.page,!0):(this._commitWorkspaceNode(e.node,!1),e.page!==void 0&&this._commitRoomSubpage(e.page,!1)))}_cancelDirtyNav(){if(!this._pendingNav)return;let e=this._pendingNav.kind==="hash";this._pendingNav=null,e&&this._syncUrlHash(this._activeNode,this._roomSubpage)}_onEmbeddedDirtyChange(e){let t=e.detail?.dirty===!0,a=q(this._activeNode),o=e.detail?.unitKey??a;t&&o?(this._embeddedDirtyUnitKey=o,this._embeddedDirtySections=new Set(e.detail?.dirtySections??[])):(this._embeddedDirtyUnitKey=null,this._embeddedDirtySections=new Set),this._syncBeforeUnloadGuard()}_onEmbeddedCopyClose(){H(this,[".ig-ws-room-menu-btn"])}_triggerEmbeddedUnitAction(e){this._embeddedHost()?.triggerUnitAction(e)}_toggleDevicesBranch(){let e=!this._devicesExpanded;this._devicesExpanded=e,pe(Qi,e,this)}_updateDraft(e){let t=this._resolvedData();if(!t?.found)return;let a=this._draft??P(t);this._draft=e(a),this._actionError=null}_moveRoom(e,t){let a=this._resolvedData();if(!a?.found)return;let o=this._draft??P(a),s=L(a,o).map(r=>r.key),l=Pi(s,e,t);this._draft={...o,room_sort_mode:"custom",room_order:l},this._actionError=null}_discardChanges(){let e=this._resolvedData();e?.found&&(this._draft=P(e),this._actionError=null)}_isHoldingOver(){return!this._savedOverride?.found&&!this._widget.data?.found&&this._isInReloadHoldover()&&this._lastValidPayload!==null}_resolvedData(){return this._savedOverride?.found?this._savedOverride:this._widget.data?.found?this._widget.data:this._isInReloadHoldover()&&this._lastValidPayload?.found?this._lastValidPayload:this._widget.data}async _onSubmit(e){e.preventDefault(),await this._saveChanges()}async _saveChanges(){let e=this._resolvedData(),t=this._widget.hass;if(!e?.found||!e.can_manage||!t||this._saving)return;let a=this._draft??P(e),o=Be(e,a);if(o.length>0){if(this._isWorkspace())this._commitWorkspaceNode(o[0].section,!0);else{let r=new Set(this._expandedSections);for(let d of o)r.add(d.section);this._expandedSections=r}H(this,['[aria-invalid="true"]']);return}let s=Bi(e,a);if(Object.keys(s).length===0){O(this._t("toast_no_changes"),{host:this,lang:this._lang()});return}let l=++this._saveGen;this._saving=!0,this._actionError=null;try{let r={type:U.setIntegrationSettings,settings:s,language:this._lang()};e.entry_id&&(r.entry_id=e.entry_id);let d=await t.callWS(r);if(!this.isConnected||l!==this._saveGen)return;this._savedOverride=d.settings,this._lastPayload=d.settings,this._draftBaseline=d.settings,this._draft=P(d.settings),d.dashboard_reload_recommended&&(this._reloadRecommended=!0),O(this._t("toast_saved"),{host:this,kind:"success",lang:this._lang()}),this._widget.refresh(),this._isWorkspace()&&this._hubWidget.refresh()}catch(r){if(!this.isConnected||l!==this._saveGen)return;let d=z(r,void 0,this._lang());this._actionError=d,O(d,{host:this,kind:"error",lang:this._lang()})}finally{l===this._saveGen&&(this._saving=!1)}}_reloadPage(){(this.ownerDocument?.defaultView??(typeof window<"u"?window:null))?.location?.reload()}_renderGatewayDialogs(e,t){let a=e.gateway;return!e.can_manage||!a?p:c`
      ${Ri({entryId:e.entry_id,lang:t,modal:this._gatewayConfirmModal,actionBusy:this._gatewayActionBusy,actionKind:this._gatewayActionKind,actionError:this._gatewayActionError,t:(o,s)=>this._t(o,s),tc:(o,s)=>this._tc(o,s),onCancelDialog:o=>this._onConfirmDialogCancel(o),onCloseDialog:()=>this._onConfirmDialogClose(),onCloseModal:()=>this._closeGatewayConfirmModal(),onConfirmModal:o=>{this._confirmGatewayModal(o)},onDismissModalError:()=>this._dismissConfirmModalError()})}
      ${this._pairingDialogLoaded?c`
              <mv-pairing-dialog
                .hass=${this._widget.hass}
                .entryId=${e.entry_id}
                .lang=${t}
                .pairing=${e.pairing}
                .freeSlaves=${a.free_slaves}
                .serverClockOffsetMs=${this._widget.clockOffsetMs}
                .open=${this._pairingDialogOpen}
                @mv-pairing-close=${()=>{this._pairingDialogOpen=!1}}
                @mv-pairing-failure-acknowledged=${o=>{this._acknowledgedPairingFailureKey=o.detail?.failureKey??ve(e.pairing),this.requestUpdate()}}
                @mv-pairing-completed=${o=>{this._pairingDialogOpen=!1,this._lastValidPayload&&(this._lastValidPayload={...this._lastValidPayload,pairing:null}),o.detail?.reloading!==!1&&this._armReloadHoldover(),this._refreshAfterGatewayAction()}}
                @mv-pairing-undone=${()=>{this._pairingDialogOpen=!1,this._refreshAfterGatewayAction()}}
                @mv-pairing-refresh=${()=>{this._refreshAfterGatewayAction()}}
              ></mv-pairing-dialog>
            `:p}
    `}render(){let e=this._lang(),{loading:t,error:a}=this._widget,o=this._isHoldingOver(),s=this._resolvedData();if(!s?.found){if(we(a,this._widget.hass)){let _=this._config.show_header!==!1,b=this._isWorkspace()?"workspace_title":"title";return Xe({showHeader:_,title:G(J,e,b),message:G(J,e,"readonly_admin_hint")})}return yi({loading:t,hasData:!1,error:a,lang:e,skeletonHeights:[28,52,52,52,52],onRetry:()=>this._widget.refresh(),emptyIcon:"mdi:cog-outline",errorFirst:!0})}let l=this._draft??P(s),{count:r,dirtySections:d}=He(s,l),g=Be(s,l),m=Oi(this._widget.hass),h=this._config.show_header!==!1,f=this._config.show_support_links!==!1,v=L(s,l),x=(_,b)=>this._t(_,b),S=(_,b)=>this._tc(_,b),k=Le(s.pairing,this._acknowledgedPairingFailureKey,x),I=o||this._gatewayActionBusy||s.gateway?.connected===!1||s.gateway?.self_test_running===!0||ge(s.pairing),u={uid:this._uid,lang:e,payload:s,rooms:v,holdingOver:o,pairedUnitsExpanded:this._pairedUnitsExpanded,actionBusy:this._gatewayActionBusy,actionKind:this._gatewayActionKind,actionError:this._gatewayActionError,hasConfirmModal:this._gatewayConfirmModal!==null,acknowledgedPairingFailureKey:this._acknowledgedPairingFailureKey,t:x,tc:S,onTogglePairedUnits:()=>{this._pairedUnitsExpanded=!this._pairedUnitsExpanded},onOpenPairing:()=>{this._openPairingDialog()},onSyncGatewayTime:_=>{this._syncGatewayTime(_)},onOpenRebootConfirm:()=>this._openGatewayConfirmModal({kind:"reboot"}),onOpenUnbindModal:_=>this._openGatewayConfirmModal({kind:"unbind",unit:_}),onDismissActionError:()=>this._dismissGatewayActionError()},y={uid:this._uid,lang:e,payload:s,draft:l,canManage:s.can_manage,saving:this._saving,sensors:m,errors:g,gatewayMgmt:u,t:x,tc:S,onUpdateDraft:_=>this._updateDraft(_),onMoveRoom:(_,b)=>this._moveRoom(_,b)},w=this._renderGatewayDialogs(s,e);if(this._isWorkspace()){let _=j(this._activeNode,v),b=q(_),N=b?v.find(C=>C.key===b)?.name??null:null,Y=this._pendingNav?{unitName:this._hasEmbeddedUnsavedChanges()?N:null}:null;return Ji({...y,host:this,hass:this._widget.hass,showHeader:h,showSupportLinks:f,entryId:this._config.entry_id??s.entry_id??null,roomNavigationEnabled:this._config.room_navigation_enabled===!0,hubPayload:this._hubWidget.data?.found?this._hubWidget.data:null,activeNode:_,roomSubpage:this._roomSubpage,roomMenuOpen:this._roomMenuOpen,devicesExpanded:this._devicesExpanded,dirtySections:d,dirtyCount:r,embeddedDirtyUnitKey:this._embeddedDirtyUnitKey,embeddedDirtySections:this._embeddedDirtySections,pendingNavGuard:Y,reloadRecommended:this._reloadRecommended,holdingOver:o,pairingBadge:k,unbindDisabled:I,widgetError:this._widget.error,actionError:this._actionError,dialogs:w,onSelectNode:C=>this._selectWorkspaceNode(C),onSelectRoomSubpage:C=>this._selectRoomSubpage(C),onConfirmDiscardNav:()=>this._confirmDiscardNav(),onCancelDirtyNav:()=>this._cancelDirtyNav(),onEmbeddedDirtyChange:C=>this._onEmbeddedDirtyChange(C),onEmbeddedCopyClose:()=>this._onEmbeddedCopyClose(),onToggleRoomMenu:()=>{this._roomMenuOpen=!this._roomMenuOpen},onCloseRoomMenu:()=>{this._roomMenuOpen=!1},onRefreshUnit:()=>this._triggerEmbeddedUnitAction("refresh"),onCopyUnit:()=>this._triggerEmbeddedUnitAction("copy"),onOpenUnbindModal:C=>this._openGatewayConfirmModal({kind:"unbind",unit:C}),onToggleDevicesBranch:()=>this._toggleDevicesBranch(),onRetryWidget:()=>{this._widget.refresh(),this._hubWidget.refresh()},onReloadPage:()=>this._reloadPage(),onDismissActionError:()=>{this._actionError=null},onDiscard:()=>this._discardChanges(),onSubmit:C=>{this._onSubmit(C)}})}let $=K.every(_=>this._expandedSections.has(_)),E=c`
      <div class="ig-header-actions">
        <button
          type="button"
          class="mv-btn-secondary ig-toolbar-btn"
          aria-expanded=${$?"true":"false"}
          @click=${()=>this._toggleAllSections()}
        >
          ${$?this._t("collapse_all"):this._t("expand_all")}
        </button>
      </div>
    `;return c`
      <ha-card>
        <div class="mv-stack">
          ${h?bi({icon:"mdi:cog-outline",badgeTone:"primary",title:this._t("title"),trailing:E}):p}

          ${ye(o,x,!1)}

          ${he(this._widget.error,this._tc("retry"),()=>this._widget.refresh())}

          ${s.can_manage?p:W({severity:"info",icon:"mdi:lock-outline",title:this._t("readonly_admin_hint")})}

          ${this._reloadRecommended?W({severity:"info",icon:"mdi:refresh",title:this._t("reload_hint"),action:c`
                    <button
                      type="button"
                      class="mv-btn-secondary ig-toolbar-btn"
                      @click=${()=>this._reloadPage()}
                    >
                      ${this._t("reload_btn")}
                    </button>
                  `}):p}

          <form novalidate @submit=${_=>this._onSubmit(_)}>
            <div class="ig-flat-list">
              ${K.map(_=>{let b=this._expandedSections.has(_),N=d.has(_),Y=g.some(Me=>Me.section===_),C=`${this._uid}-sec-${_}`,De=_==="advanced"&&s.can_manage&&k!==null;return c`
                  <div class="ig-flat-section">
                    <button
                      type="button"
                      class="ig-disclosure-btn ${N?"is-dirty":""} ${Y?"is-invalid":""}"
                      aria-expanded=${b?"true":"false"}
                      aria-controls=${b?C:p}
                      @click=${()=>this._toggleSection(_)}
                    >
                      <span class="ig-disclosure-lead">
                        <ha-icon
                          class="ig-section-icon"
                          icon=${xe(_)}
                          aria-hidden="true"
                        ></ha-icon>
                        <span class="ig-disclosure-text">
                          <span class="ig-disclosure-title-row">
                            <span class="ig-disclosure-title">${this._t(ie(_))}</span>
                          </span>
                          <span class="ig-disclosure-sub">
                            ${Yi(_,y)}
                          </span>
                        </span>
                      </span>
                      <span class="ig-disclosure-trail">
                        ${De&&k?c`
                                <span
                                  class="mv-chip is-compact${Z(k.tone==="muted"?void 0:k.tone)}"
                                >
                                  ${k.label}
                                </span>
                              `:p}
                        ${Y?c`<ha-icon
                                class="ig-issue-icon"
                                icon="mdi:alert-circle-outline"
                                aria-hidden="true"
                              ></ha-icon>`:N?c`<span class="ig-dirty-dot" aria-hidden="true"></span>`:p}
                        <ha-icon
                          class="ig-chevron ${b?"is-open":""}"
                          icon="mdi:chevron-down"
                          aria-hidden="true"
                        ></ha-icon>
                      </span>
                    </button>
                    ${b?c`
                            <div class="ig-disclosure-body" id=${C}>
                              ${Se(_,y)}
                            </div>
                          `:p}
                  </div>
                `})}
            </div>

            ${V({role:"alert",politeness:"assertive",content:_e({message:this._actionError,dismissLabel:this._tc("close"),onDismiss:()=>{this._actionError=null}})})}

            ${s.can_manage&&(r>0||this._saving)?c`
                    <div class="ig-save-bar">
                      <span class="ig-save-status">
                        ${r===1?this._t("unsaved_changes_one"):this._t("unsaved_changes",{count:r})}
                      </span>
                      <div class="ig-save-actions">
                        <button
                          type="button"
                          class="mv-btn-secondary"
                          ?disabled=${this._saving}
                          @click=${()=>this._discardChanges()}
                        >
                          ${this._t("discard")}
                        </button>
                        <button
                          type="submit"
                          class="mv-btn-primary"
                          ?disabled=${this._saving}
                        >
                          ${this._saving?this._t("saving"):this._t("save_changes_count",{count:r})}
                        </button>
                      </div>
                    </div>
                  `:p}
          </form>

          ${be(f,x,S,!1)}
        </div>
        ${w}
      </ha-card>
    `}};export{it as MeltemIntegrationSettingsCard};
