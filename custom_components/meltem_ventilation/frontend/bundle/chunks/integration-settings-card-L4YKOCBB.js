// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as se,f as di,g as ci,h as z,i as le}from"./chunk-WHZ66JRN.js";import{a as ri,b as si}from"./chunk-PEDCZYEA.js";import{a as li}from"./chunk-NEROXSGL.js";import{c as je,d as Xe,g as ye,h as te,j as ne,k as ae,l as ti}from"./chunk-TBT4MAD4.js";import{C as Ve,Ca as oi,Da as we,F as qe,H as Ye,K as P,_ as Ze,aa as Y,b as ee,c,da as Je,ea as Qe,f as p,g as We,ga as U,ha as fe,ka as ie,la as ei,ma as ii,pa as B,r as He,ra as K,ta as oe,u as Ke,ua as be,v as Ge,va as re,w as Ue,x as Be,xa as ni,y as ze,ya as ai,z as Fe,za as W}from"./chunk-NQ2CIAPB.js";import{d as Ne}from"./chunk-AVGWQHU4.js";import{B as ve,C as Le,e as A,f as q,j as M,l as k,m as Oe,w as j,x as he,z as O}from"./chunk-PJFY7XH3.js";var Bi="https://github.com/sponsors/manndreas",zi="https://ko-fi.com/manndreas";function xe(i,t,e){if(!i)return null;let n=z(i),a=le(i);return!n&&!(a!==null&&a!==t)?null:{label:e(di(i.status)),tone:ci(i.status)}}function de(i){return B(i==="muted"?void 0:i)}function Fi(i){let{entryId:t,isEmptyGateway:e,pairingBadge:n,pairDisabled:a,otherActionsDisabled:r,actionKind:s,t:d}=i,o=n?d("gateway_mgmt_resume_pairing",{status:n.label}):d(e?"gateway_mgmt_pair_first_btn":"gateway_mgmt_pair_btn");return c`
    <div class="ig-gw-actions">
      <button
        type="button"
        class="mv-btn-primary ig-gw-pair-btn"
        data-action=${e?"pair-first":"pair"}
        ?disabled=${a}
        @click=${i.onOpenPairing}
      >
        <ha-icon
          icon=${n?"mdi:radio-tower":"mdi:plus-circle-outline"}
          aria-hidden="true"
        ></ha-icon>
        <span>${o}</span>
      </button>
      <button
        type="button"
        class="mv-btn-secondary"
        data-action="sync-tz"
        ?disabled=${r}
        aria-busy=${s==="sync_tz"?"true":p}
        @click=${()=>i.onSyncGatewayTime(t)}
      >
        <ha-icon icon="mdi:update" aria-hidden="true"></ha-icon>
        <span>
          ${d(s==="sync_tz"?"gateway_mgmt_syncing_tz":"gateway_mgmt_sync_tz_btn")}
        </span>
      </button>
      <button
        type="button"
        class="mv-btn-secondary is-danger"
        data-action="reboot"
        ?disabled=${r}
        aria-busy=${s==="reboot"?"true":p}
        @click=${i.onOpenRebootConfirm}
      >
        <ha-icon icon="mdi:restart" aria-hidden="true"></ha-icon>
        <span>
          ${d(s==="reboot"?"gateway_mgmt_rebooting":"gateway_mgmt_reboot_btn")}
        </span>
      </button>
    </div>
  `}function gi(i){let{payload:t,rooms:e,holdingOver:n,actionBusy:a,actionKind:r,actionError:s,lang:d,t:o,tc:l}=i,g=t.gateway;if(!t.can_manage||!g)return p;let m=xe(t.pairing,i.acknowledgedPairingFailureKey,o),h=ie(t.pairing),b=g.connected===!1,f=g.self_test_running,x=n||a||f||b||!m&&g.free_slot_count===0,$=n||a||f||b||h,w=ii(g,d),C=ei(g.clock_status),u=e.length===0,y=K({content:s&&!i.hasConfirmModal?be(s,l("close"),i.onDismissActionError,null):p,role:"alert",politeness:"assertive",extraClass:"ig-gw-action-error"}),v=Fi({entryId:t.entry_id,isEmptyGateway:u,pairingBadge:m,pairDisabled:x,otherActionsDisabled:$,actionKind:r,t:o,onOpenPairing:i.onOpenPairing,onSyncGatewayTime:i.onSyncGatewayTime,onOpenRebootConfirm:i.onOpenRebootConfirm}),R=b?c`<p class="ig-hint">${o("gateway_mgmt_offline_hint")}</p>`:f?c`<p class="ig-hint">${o("gateway_mgmt_selftest_blocked")}</p>`:p;if(u)return c`
      <div class="ig-gw-empty-onboarding">
        <div class="ig-gw-empty-head">
          <div class="ig-gw-empty-title-wrap">
            <ha-icon icon="mdi:radio-tower" aria-hidden="true"></ha-icon>
            <h4 class="ig-gw-empty-title">${o("empty_units_onboarding_title")}</h4>
          </div>
          ${C||m?c`
                  <div class="ig-gw-chips">
                    ${C?c`
                            <span class="mv-chip is-compact${de(C.tone)}">
                              <ha-icon icon=${C.icon} aria-hidden="true"></ha-icon>
                              <span>${l(C.labelKey)}</span>
                            </span>
                          `:p}
                    ${m?c`
                            <span class="mv-chip is-compact${de(m.tone)}">
                              ${m.label}
                            </span>
                          `:p}
                  </div>
                `:p}
        </div>
        ${w?c`<span class="ig-gw-hw-sub">${w}</span>`:p}
        <p class="ig-hint">${o("empty_units_onboarding_body")}</p>
        ${R}
        ${v}
        ${y}
      </div>
    `;let E=`${i.uid}-paired-units-list`,_=e.length===1?o("gateway_mgmt_paired_units_count_one"):o("gateway_mgmt_paired_units_count",{count:k(e.length,d)}),S=o("unit_unbind_btn");return c`
    <div class="ig-gw-mgmt">
      <div class="ig-gw-head">
        <div class="ig-gw-head-copy">
          <span class="ig-subheading">${o("gateway_mgmt_title")}</span>
          ${w?c`<span class="ig-gw-hw-sub">${w}</span>`:p}
        </div>
        <div class="ig-gw-chips">
          ${C?c`
                  <span class="mv-chip is-compact${de(C.tone)}">
                    <ha-icon icon=${C.icon} aria-hidden="true"></ha-icon>
                    <span>${l(C.labelKey)}</span>
                  </span>
                `:p}
          ${m?c`
                  <span class="mv-chip is-compact${de(m.tone)}">
                    ${m.label}
                  </span>
                `:c`
                  <span class="mv-chip is-compact is-muted">
                    ${o("gateway_mgmt_slots",{free:k(g.free_slot_count,d),max:k(g.max_units,d)})}
                  </span>
                `}
        </div>
      </div>

      <p class="ig-hint">${o("gateway_mgmt_hint")}</p>
      ${R}
      ${v}
      ${y}

      <div class="ig-paired-disclosure">
        <button
          type="button"
          class="ig-paired-toggle"
          aria-expanded=${i.pairedUnitsExpanded?"true":"false"}
          aria-controls=${i.pairedUnitsExpanded?E:p}
          @click=${i.onTogglePairedUnits}
        >
          <span class="ig-paired-toggle-lead">
            <ha-icon icon="mdi:link-variant" aria-hidden="true"></ha-icon>
            <span>${o("gateway_mgmt_paired_units")}</span>
          </span>
          <span class="ig-paired-toggle-trail">
            <span class="mv-chip is-compact is-muted">${_}</span>
            <ha-icon
              class="ig-chevron ${i.pairedUnitsExpanded?"is-open":""}"
              icon="mdi:chevron-down"
              aria-hidden="true"
            ></ha-icon>
          </span>
        </button>

        ${i.pairedUnitsExpanded?c`
                <div id=${E} class="ig-paired-list" role="list">
                  ${e.map(D=>{let J=l("unit_address",{slave:k(D.slave,d)}),Q=[D.profile_label,J].filter(Boolean).join(" \xB7 ");return c`
                      <div class="ig-paired-row" role="listitem">
                        <div class="ig-paired-info">
                          <span class="ig-room-name">${D.name}</span>
                          <span class="ig-room-meta">${Q}</span>
                        </div>
                        <button
                          type="button"
                          class="mv-btn-secondary is-danger ig-paired-unbind-btn"
                          data-action="unbind"
                          ?disabled=${$}
                          aria-label="${S}${Oe(d)}${D.name}"
                          @click=${()=>i.onOpenUnbindModal({name:D.name,slave:D.slave})}
                        >
                          <ha-icon icon="mdi:link-variant-off" aria-hidden="true"></ha-icon>
                          <span>${o("unit_unbind_short_btn")}</span>
                        </button>
                      </div>
                    `})}
                </div>
              `:p}
      </div>
    </div>
  `}function pi(i){let{entryId:t,lang:e,modal:n,actionBusy:a,actionKind:r,actionError:s,t:d,tc:o}=i,l=n?.kind==="reboot"?d("gateway_mgmt_reboot_title"):n?.kind==="unbind"?d("unit_unbind_title",{unit:n.unit.name}):"",g=n?.kind==="reboot"?d("gateway_mgmt_reboot_body"):n?.kind==="unbind"?d("unit_unbind_body",{unit:n.unit.name,address:o("unit_address",{slave:k(n.unit.slave,e)})}):"",m=n?.kind==="reboot"?d(r==="reboot"?"gateway_mgmt_rebooting":"gateway_mgmt_reboot_confirm"):n?.kind==="unbind"?d(r==="unbind"?"unit_unbind_busy":"unit_unbind_confirm"):"";return c`
    <dialog
      class="mv-dialog ig-confirm-dialog"
      closedby=${a?"none":"any"}
      aria-labelledby=${n?"ig-confirm-dialog-title":p}
      aria-describedby=${n?"ig-confirm-dialog-body":p}
      @cancel=${i.onCancelDialog}
      @close=${i.onCloseDialog}
    >
      ${n?c`
              <div class="mv-dialog-surface">
                <div class="mv-dialog-header">
                  <h1 id="ig-confirm-dialog-title" class="mv-dialog-title">${l}</h1>
                </div>
                <div class="mv-dialog-body">
                  <p id="ig-confirm-dialog-body" class="mv-dialog-body-text">${g}</p>
                  ${K({content:s?be(s,o("close"),i.onDismissModalError,null):p,role:"alert",politeness:"assertive",extraClass:"ig-dialog-error"})}
                </div>
                <div class="mv-dialog-actions mv-dialog-footer">
                  <button
                    type="button"
                    class="mv-btn-secondary ig-dialog-cancel"
                    ?autofocus=${!0}
                    ?disabled=${a}
                    @click=${i.onCloseModal}
                  >
                    ${o("cancel")}
                  </button>
                  <button
                    type="button"
                    class="mv-btn-secondary is-danger"
                    data-action="confirm-modal"
                    ?disabled=${a}
                    aria-busy=${a?"true":p}
                    @click=${()=>i.onConfirmModal(t)}
                  >
                    ${m}
                  </button>
                </div>
              </div>
            `:p}
    </dialog>
  `}function ce(i,t,e=!1){return i?c`
    <div class="ig-reload-banner ${e?"is-workspace":""}" role="status" aria-live="polite">
      ${W({severity:"info",icon:"mdi:refresh",title:t("reloading_banner")})}
    </div>
  `:p}function ge(i,t,e,n=!1){if(!i)return p;let a=e("opens_in_new_tab");return c`
    <div class="ig-support-footer ${n?"is-workspace":""}">
      <span class="ig-support-prefix">${t("support_prefix")}</span>
      <span class="ig-support-links">
        ${we({href:Bi,label:t("support_sponsors"),newTabLabel:a})}
        <span class="ig-support-sep" aria-hidden="true">·</span>
        ${we({href:zi,label:t("support_kofi"),newTabLabel:a})}
      </span>
    </div>
  `}var L=["dashboard","physics","filters","advanced"],ui=["floor_and_name","name","slave","custom"],_i=["off","half_year","custom"],Se=10,$e=1e3,ke=1,hi=2e3,vi=1,fi=2e3,Vi=30,qi=330,mi=210,ji=164.3,Yi=.31;function G(i){return typeof i!="number"||!Number.isFinite(i)?"":String(i)}function I(i){let t=i.trim();if(!t)return null;let e=t.replace(",",".");if(!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(e))return"invalid";let n=Number(e);return Number.isFinite(n)?n:"invalid"}function N(i){let t={},e={};for(let a of i.rooms)q(t,a.key,G(a.volume_m3)),a.has_humidity_sensor&&q(e,a.key,a.surface_temperature_entity??"");let n=i.room_order.length>0?[...i.room_order,...i.rooms.map(a=>a.key).filter(a=>!i.room_order.includes(a))]:i.rooms.map(a=>a.key);return{show_sidebar_dashboard:i.show_sidebar_dashboard,room_sort_mode:i.room_sort_mode,room_order:n,living_area_m2:G(i.living_area_m2),din_insulation_level:i.din_insulation_level,planner_moisture_protection_m3h:G(i.planner_moisture_protection_m3h),planner_reduced_m3h:G(i.planner_reduced_m3h),planner_nominal_m3h:G(i.planner_nominal_m3h),planner_intensive_m3h:G(i.planner_intensive_m3h),outdoor_temperature_entity:i.outdoor_temperature_entity??"",room_volumes_m3:t,surface_temperature_entities:e,filter_check_mode:i.filter_check_mode,filter_check_days:String(i.filter_check_days),filter_heating_season_hint:i.filter_heating_season_hint,max_requests_per_second:G(i.max_requests_per_second)}}function yi(i,t,e){let n=t+e;if(t<0||t>=i.length||n<0||n>=i.length)return[...i];let a=[...i],r=a[t];return a[t]=a[n],a[n]=r,a}var Xi=new Set(["unauthorized","nicht autorisiert"]);function pe(i,t){if(t?.user?.is_admin===!1)return!0;if(typeof i!="string")return!1;let e=i.trim().toLowerCase().replace(/\.+$/,"");return Xi.has(e)}function H(i,t){if(i.rooms.length===0)return[];if(t.room_sort_mode==="custom"){let e=new Map(i.rooms.map(a=>[a.key,a])),n=[];for(let a of t.room_order){let r=e.get(a);r&&(n.push(r),e.delete(a))}for(let a of e.values())n.push(a);return n}return t.room_sort_mode===i.room_sort_mode?[...i.rooms]:t.room_sort_mode==="slave"?[...i.rooms].sort((e,n)=>e.slave-n.slave||e.key.localeCompare(n.key)):t.room_sort_mode==="name"?[...i.rooms].sort((e,n)=>e.name.localeCompare(n.name,void 0,{sensitivity:"base"})||e.slave-n.slave):[...i.rooms].sort((e,n)=>{let a=e.floor_name?0:1,r=n.floor_name?0:1;if(a!==r)return a-r;if(e.floor_name&&n.floor_name){let s=e.floor_name.localeCompare(n.floor_name,void 0,{sensitivity:"base"});if(s!==0)return s}return e.name.localeCompare(n.name,void 0,{sensitivity:"base"})||e.slave-n.slave})}function bi(i){let t=i?.states;if(!t)return[];let e=[];for(let[n,a]of Object.entries(t)){if(!a||!n.startsWith("sensor.")||a.attributes?.device_class!=="temperature")continue;let s=typeof a.attributes?.friendly_name=="string"?a.attributes.friendly_name.trim():"";e.push({entityId:n,label:s?`${s} (${n})`:n})}return e.sort((n,a)=>n.label.localeCompare(a.label,void 0,{sensitivity:"base"})),e}function wi(i){return i<=mi?-.002*i*i+1.15*i+11:ji+Yi*(i-mi)}function xi(i,t,e){let[n,a,r,s]=e;if(typeof i=="number"&&!(n!==null&&a!==null&&r!==null&&s!==null)){let d=wi(i);return[n??Math.round((t==="low"?.4:.3)*d*10)/10,a??Math.round(.7*d*10)/10,r??Math.round(d*10)/10,s??Math.round(1.3*d*10)/10]}return[n,a,r,s]}function Si(i){let t=I(i.living_area_m2);if(t==="invalid"||t!==null&&(t<Se||t>$e))return null;let e=[i.planner_moisture_protection_m3h,i.planner_reduced_m3h,i.planner_nominal_m3h,i.planner_intensive_m3h],n=[];for(let o of e){let l=I(o);if(l==="invalid"||l!==null&&(l<ke||l>hi))return null;n.push(l)}let[a,r,s,d]=xi(t,i.din_insulation_level,n);return a===null||r===null||s===null||d===null||a>r||r>s||s>d?null:{fl:Math.round(a),rl:Math.round(r),nl:Math.round(s),il:Math.round(d)}}function $i(i,t){let e=0,n=0;for(let a of i){let r=A(t.room_volumes_m3,a.key)??"",s=I(r);typeof s=="number"&&s>=vi&&s<=fi&&(e+=s,n+=1)}return n===0?null:{totalM3:Math.round(e*10)/10,configured:n,total:i.length}}function ki(i){let t=I(i.planner_nominal_m3h);if(typeof t=="number"&&t>=ke)return Math.round(t*10)/10;let e=I(i.living_area_m2);return typeof e=="number"&&e>=Se&&e<=$e?Math.round(wi(e)*10)/10:null}function T(i,t){let e=I(i);return e==="invalid"?!1:e===null&&t===null?!0:e===null||t===null?!1:Math.abs(e-t)<1e-6}function Ci(i,t){if(i.length!==t.length)return!1;for(let e=0;e<i.length;e+=1)if(i[e]!==t[e])return!1;return!0}function Ce(i,t){let e=new Set,n=0;t.show_sidebar_dashboard!==i.show_sidebar_dashboard&&(e.add("dashboard"),n+=1),t.room_sort_mode!==i.room_sort_mode&&(e.add("dashboard"),n+=1);let a=i.room_order.length>0?[...i.room_order,...i.rooms.map(r=>r.key).filter(r=>!i.room_order.includes(r))]:i.rooms.map(r=>r.key);t.room_sort_mode==="custom"&&!Ci(t.room_order,a)&&(e.add("dashboard"),n+=1),T(t.living_area_m2,i.living_area_m2)||(e.add("physics"),n+=1),t.din_insulation_level!==i.din_insulation_level&&(e.add("physics"),n+=1),T(t.planner_moisture_protection_m3h,i.planner_moisture_protection_m3h)||(e.add("physics"),n+=1),T(t.planner_reduced_m3h,i.planner_reduced_m3h)||(e.add("physics"),n+=1),T(t.planner_nominal_m3h,i.planner_nominal_m3h)||(e.add("physics"),n+=1),T(t.planner_intensive_m3h,i.planner_intensive_m3h)||(e.add("physics"),n+=1),t.outdoor_temperature_entity.trim()!==(i.outdoor_temperature_entity??"")&&(e.add("physics"),n+=1);for(let r of i.rooms){let s=A(t.room_volumes_m3,r.key)??"";T(s,r.volume_m3)||(e.add("physics"),n+=1),r.has_humidity_sensor&&(A(t.surface_temperature_entities,r.key)??"").trim()!==(r.surface_temperature_entity??"")&&(e.add("physics"),n+=1)}return t.filter_check_mode!==i.filter_check_mode&&(e.add("filters"),n+=1),t.filter_check_mode==="custom"&&!T(t.filter_check_days,i.filter_check_days)&&(e.add("filters"),n+=1),t.filter_heating_season_hint!==i.filter_heating_season_hint&&(e.add("filters"),n+=1),T(t.max_requests_per_second,i.max_requests_per_second)||(e.add("advanced"),n+=1),{dirtySections:e,count:n}}function Re(i,t){let e=[],n=I(t.living_area_m2),a=n===null||n!=="invalid"&&n>=Se&&n<=$e;a||e.push({section:"physics",field:"living_area_m2",kind:"living_area"});let r=[["planner_moisture_protection_m3h",t.planner_moisture_protection_m3h],["planner_reduced_m3h",t.planner_reduced_m3h],["planner_nominal_m3h",t.planner_nominal_m3h],["planner_intensive_m3h",t.planner_intensive_m3h]],s=[],d=!0;for(let[l,g]of r){let m=I(g);m==="invalid"||m!==null&&(m<ke||m>hi)?(e.push({section:"physics",field:l,kind:"planner_range"}),d=!1,s.push(null)):s.push(m)}if(a&&d){let g=xi(typeof n=="number"?n:null,t.din_insulation_level,s).filter(m=>m!==null);for(let m=0;m<g.length-1;m+=1)if(g[m]>g[m+1]){e.push({section:"physics",field:"planner_order",kind:"planner_order"});break}}for(let l of i.rooms){let g=A(t.room_volumes_m3,l.key)??"",m=I(g);(m==="invalid"||m!==null&&(m<vi||m>fi))&&e.push({section:"physics",field:`room_volume_${l.key}`,kind:"room_volume",roomName:l.name})}if(t.filter_check_mode==="custom"){let l=I(t.filter_check_days);(typeof l!="number"||!Number.isInteger(l)||l<Vi||l>qi)&&e.push({section:"filters",field:"filter_check_days",kind:"filter_days"})}let o=I(t.max_requests_per_second);return(typeof o!="number"||o<i.min_requests_per_second||o>i.max_requests_per_second_limit)&&e.push({section:"advanced",field:"max_requests_per_second",kind:"request_rate"}),e}function Ri(i,t){let e={};t.show_sidebar_dashboard!==i.show_sidebar_dashboard&&(e.show_sidebar_dashboard=t.show_sidebar_dashboard);let n=i.room_order.length>0?[...i.room_order,...i.rooms.map(o=>o.key).filter(o=>!i.room_order.includes(o))]:i.rooms.map(o=>o.key);if(t.room_sort_mode!==i.room_sort_mode&&(e.room_sort_mode=t.room_sort_mode),t.room_sort_mode==="custom"&&(t.room_sort_mode!==i.room_sort_mode||!Ci(t.room_order,n))&&(e.room_order=[...t.room_order]),!T(t.living_area_m2,i.living_area_m2)){let o=I(t.living_area_m2);o!=="invalid"&&(e.living_area_m2=o)}t.din_insulation_level!==i.din_insulation_level&&(e.din_insulation_level=t.din_insulation_level);let a=[["planner_moisture_protection_m3h",t.planner_moisture_protection_m3h],["planner_reduced_m3h",t.planner_reduced_m3h],["planner_nominal_m3h",t.planner_nominal_m3h],["planner_intensive_m3h",t.planner_intensive_m3h]];for(let[o,l]of a){let g=i[o];if(!T(l,g)){let m=I(l);m!=="invalid"&&(e[o]=m)}}let r=t.outdoor_temperature_entity.trim();r!==(i.outdoor_temperature_entity??"")&&(e.outdoor_temperature_entity=r||null);let s={},d={};for(let o of i.rooms){let l=A(t.room_volumes_m3,o.key)??"";if(!T(l,o.volume_m3)){let g=I(l);g!=="invalid"&&q(s,o.key,g)}if(o.has_humidity_sensor){let g=(A(t.surface_temperature_entities,o.key)??"").trim();g!==(o.surface_temperature_entity??"")&&q(d,o.key,g||null)}}if(Object.keys(s).length>0&&(e.room_volumes_m3=s),Object.keys(d).length>0&&(e.surface_temperature_entities=d),t.filter_check_mode!==i.filter_check_mode&&(e.filter_check_mode=t.filter_check_mode),t.filter_check_mode==="custom"&&!T(t.filter_check_days,i.filter_check_days)){let o=I(t.filter_check_days);typeof o=="number"&&Number.isInteger(o)&&(e.filter_check_days=o)}if(t.filter_heating_season_hint!==i.filter_heating_season_hint&&(e.filter_heating_season_hint=t.filter_heating_season_hint),!T(t.max_requests_per_second,i.max_requests_per_second)){let o=I(t.max_requests_per_second);typeof o=="number"&&(e.max_requests_per_second=o)}return e}var Ii={floor_and_name:"sort_mode_floor_and_name",name:"sort_mode_name",slave:"sort_mode_slave",custom:"sort_mode_custom"},Zi={off:"filter_mode_off",half_year:"filter_mode_half_year",custom:"filter_mode_custom"};function me(i){switch(i){case"dashboard":return"mdi:view-dashboard-outline";case"physics":return"mdi:home-analytics";case"filters":return"mdi:air-filter";case"advanced":return"mdi:tune"}}function V(i){switch(i){case"dashboard":return"section_dashboard";case"physics":return"section_physics";case"filters":return"section_filters";case"advanced":return"section_advanced"}}function Mi(i,t){let{draft:e,payload:n,lang:a,t:r,tc:s}=t;switch(i){case"dashboard":{let d=r(Ii[e.room_sort_mode]);if(!e.show_sidebar_dashboard)return r("summary_dashboard_no_sidebar",{mode:d});let o=n.rooms.length,l=o===1?s("rooms_count_one"):s("rooms_count",{count:k(o,a)});return r("summary_dashboard",{mode:d,rooms:l})}case"physics":{let d=e.living_area_m2.trim(),o=ki(e),l=[e.planner_moisture_protection_m3h,e.planner_reduced_m3h,e.planner_nominal_m3h,e.planner_intensive_m3h].some(g=>g.trim()!=="");if(d&&o!==null){let g=Number(d.replace(",",".")),m=Number.isFinite(g)?M(g,g%1===0?0:1,a):d;return r("summary_physics_area_nl",{area:m,nl:M(o,1,a)})}return o!==null?r("summary_physics_nl_only",{nl:M(o,1,a)}):r(l?"summary_physics_planner_only":"summary_physics_not_configured")}case"filters":{let d=e.filter_check_mode==="off"?r("summary_filters_off"):e.filter_check_mode==="half_year"?r("summary_filters_half_year"):r("summary_filters_custom",{days:e.filter_check_days.trim()||"182"});return e.filter_heating_season_hint?r("summary_filters_season_on",{base:d}):d}case"advanced":{let d=Number(e.max_requests_per_second.replace(",",".")),o=Number.isFinite(d)?M(d,1,a):e.max_requests_per_second;return r("summary_advanced",{rate:o})}}}function X(i,t){let{t:e,payload:n,lang:a}=t;switch(i.kind){case"living_area":return e("validation_living_area");case"planner_range":return e("validation_planner_range");case"planner_order":return e("validation_planner_order");case"room_volume":return e("validation_room_volume",{room:i.roomName??""});case"filter_days":return e("validation_filter_days");case"request_rate":return e("validation_request_rate",{min:M(n.min_requests_per_second,1,a),max:M(n.max_requests_per_second_limit,1,a)})}}function F(i,t){return i.errors.find(e=>e.field===t)}function Ei(i,t,e){let n=i!==""&&!t.some(a=>a.entityId===i);return c`
    <option value="" ?selected=${i===""}>${e.t("sensor_none")}</option>
    ${n?c`
            <option value=${i} selected>
              ${i} ${e.t("sensor_unavailable_suffix")}
            </option>
          `:p}
    ${t.map(a=>c`
        <option value=${a.entityId} ?selected=${i===a.entityId}>
          ${a.label}
        </option>
      `)}
  `}function Ji(i){let{uid:t,draft:e,payload:n,canManage:a,saving:r,t:s}=i,d=!a||r,o=H(n,e);return c`
    <fieldset class="ig-fieldset">
      <legend class="ig-legend">${s("sort_mode_label")}</legend>
      <div class="ig-segmented" role="group" aria-label=${s("sort_mode_label")}>
        ${ui.map(l=>c`
            <button
              type="button"
              class="mv-btn-secondary ig-seg-btn"
              aria-pressed=${e.room_sort_mode===l?"true":"false"}
              ?disabled=${d}
              @click=${()=>i.onUpdateDraft(g=>({...g,room_sort_mode:l,room_order:l==="custom"?o.map(m=>m.key):g.room_order}))}
            >
              ${s(Ii[l])}
            </button>
          `)}
      </div>
      <p class="ig-hint">${s("sort_mode_hint")}</p>
    </fieldset>

    ${o.length>0?c`
            <div class="ig-field">
              <span class="ig-subheading" id="${t}-order-heading">
                ${s("room_order_list_label")}
              </span>
              <ol class="ig-room-order-list" aria-labelledby="${t}-order-heading">
                ${o.map((l,g)=>c`
                    <li class="ig-room-order-item">
                      <div class="ig-room-order-info">
                        <span class="ig-order-index" aria-hidden="true">${g+1}</span>
                        <span class="ig-room-name">${l.name}</span>
                        ${l.floor_name?c`<span class="mv-chip ig-room-meta">${l.floor_name}</span>`:p}
                        <span class="ig-room-meta">#${l.slave}</span>
                      </div>
                      ${a&&o.length>1?c`
                              <div class="ig-order-actions">
                                <button
                                  type="button"
                                  class="mv-btn-secondary ig-move-btn"
                                  aria-label=${s("move_up_aria",{room:l.name})}
                                  ?disabled=${r||g===0}
                                  @click=${()=>i.onMoveRoom(g,-1)}
                                >
                                  <ha-icon icon="mdi:chevron-up" aria-hidden="true"></ha-icon>
                                </button>
                                <button
                                  type="button"
                                  class="mv-btn-secondary ig-move-btn"
                                  aria-label=${s("move_down_aria",{room:l.name})}
                                  ?disabled=${r||g===o.length-1}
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
        <span class="ig-label" id="${t}-sidebar-label">${s("show_sidebar_label")}</span>
        <p class="ig-hint" id="${t}-sidebar-desc">${s("show_sidebar_desc")}</p>
      </div>
      <button
        type="button"
        role="switch"
        class="mv-switch ${e.show_sidebar_dashboard?"is-checked":""}"
        aria-checked=${e.show_sidebar_dashboard?"true":"false"}
        aria-labelledby="${t}-sidebar-label"
        aria-describedby="${t}-sidebar-desc"
        ?disabled=${d}
        @click=${()=>i.onUpdateDraft(l=>({...l,show_sidebar_dashboard:!l.show_sidebar_dashboard}))}
      >
        <span class="mv-switch-thumb"></span>
      </button>
    </div>
  `}function Qi(i){let{uid:t,lang:e,draft:n,payload:a,canManage:r,saving:s,sensors:d,t:o}=i,l=!r||s,g=F(i,"living_area_m2"),m=F(i,"planner_order"),h=i.errors.filter(u=>u.kind==="planner_range"||u.kind==="planner_order"),b=[n.planner_moisture_protection_m3h,n.planner_reduced_m3h,n.planner_nominal_m3h,n.planner_intensive_m3h].some(u=>u.trim()!==""),f=H(a,n),x=f.some(u=>u.has_humidity_sensor),$=Si(n),w=$i(f,n),C=[{field:"planner_moisture_protection_m3h",labelKey:"planner_fl"},{field:"planner_reduced_m3h",labelKey:"planner_rl"},{field:"planner_nominal_m3h",labelKey:"planner_nl"},{field:"planner_intensive_m3h",labelKey:"planner_il"}];return c`
    <div class="ig-field-grid">
      <div class="ig-field ig-field-row">
        <div class="ig-field-copy">
          <label class="ig-label" for="${t}-living-area">${o("living_area_label")}</label>
          <p class="ig-hint" id="${t}-living-area-hint">${o("living_area_hint")}</p>
          ${g?c`<p class="ig-error-text" id="${t}-living-area-err">
                  ${X(g,i)}
                </p>`:p}
        </div>
        <div class="ig-field-control">
          <div class="ig-input-wrap">
            <input
              id="${t}-living-area"
              name="living_area_m2"
              type="text"
              inputmode="decimal"
              class="ig-input ig-input-compact"
              .value=${n.living_area_m2}
              placeholder=${o("living_area_placeholder")}
              aria-invalid=${g?"true":"false"}
              aria-describedby="${t}-living-area-hint${g?` ${t}-living-area-err`:""}"
              ?disabled=${l}
              @input=${u=>{let y=u.target.value;i.onUpdateDraft(v=>({...v,living_area_m2:y}))}}
            />
            <span class="ig-unit" aria-hidden="true">m²</span>
          </div>
        </div>
      </div>

      <div class="ig-field ig-field-row">
        <div class="ig-field-copy">
          <label class="ig-label" for="${t}-insulation">${o("insulation_label")}</label>
        </div>
        <div class="ig-field-control">
          <select
            id="${t}-insulation"
            name="din_insulation_level"
            class="ig-select"
            ?disabled=${l}
            @change=${u=>{let y=u.target.value;i.onUpdateDraft(v=>({...v,din_insulation_level:y==="low"?"low":"high"}))}}
          >
            <option value="high" ?selected=${n.din_insulation_level==="high"}>
              ${o("insulation_high")}
            </option>
            <option value="low" ?selected=${n.din_insulation_level==="low"}>
              ${o("insulation_low")}
            </option>
          </select>
        </div>
      </div>
    </div>

    ${$?c`
            <div class="ig-din-preview">
              <span class="ig-din-preview-label">${o("din_preview_label")}</span>
              <span class="ig-din-preview-values">
                ${o("din_preview_values",{fl:k($.fl,e),rl:k($.rl,e),nl:k($.nl,e),il:k($.il,e)})}
              </span>
            </div>
          `:p}

    <details
      class="ig-planner-disclosure"
      ?open=${b||h.length>0}
    >
      <summary class="ig-planner-summary">
        <span>${o("planner_toggle")}</span>
        <ha-icon icon="mdi:chevron-down" aria-hidden="true"></ha-icon>
      </summary>
      <div class="ig-planner-body">
        <div class="ig-planner-grid">
          ${C.map(u=>{let y=F(i,u.field);return c`
              <div class="ig-field ig-field-row">
                <div class="ig-field-copy">
                  <label class="ig-label" for="${t}-${u.field}">${o(u.labelKey)}</label>
                </div>
                <div class="ig-field-control">
                  <div class="ig-input-wrap">
                    <input
                      id="${t}-${u.field}"
                      name=${u.field}
                      type="text"
                      inputmode="decimal"
                      class="ig-input ig-input-compact"
                      .value=${n[u.field]}
                      placeholder=${o("planner_placeholder")}
                      aria-invalid=${y||m?"true":"false"}
                      ?disabled=${l}
                      @input=${v=>{let R=v.target.value;i.onUpdateDraft(E=>({...E,[u.field]:R}))}}
                    />
                    <span class="ig-unit" aria-hidden="true">m³/h</span>
                  </div>
                </div>
              </div>
            `})}
        </div>
        ${h.length>0?c`
                <p class="ig-error-text">
                  ${X(h[0],i)}
                </p>
              `:p}
      </div>
    </details>

    <div class="ig-field ig-field-row">
      <div class="ig-field-copy">
        <label class="ig-label" for="${t}-outdoor-sensor">${o("outdoor_sensor_label")}</label>
        <p class="ig-hint" id="${t}-outdoor-sensor-hint">${o("outdoor_sensor_hint")}</p>
      </div>
      <div class="ig-field-control">
        <select
          id="${t}-outdoor-sensor"
          name="outdoor_temperature_entity"
          class="ig-select"
          aria-describedby="${t}-outdoor-sensor-hint"
          ?disabled=${l}
          @change=${u=>{let y=u.target.value;i.onUpdateDraft(v=>({...v,outdoor_temperature_entity:y}))}}
        >
          ${Ei(n.outdoor_temperature_entity,d,i)}
        </select>
      </div>
    </div>

    ${f.length>0?c`
            <div class="ig-field">
              <div class="ig-subheading-row">
                <span class="ig-subheading">
                  ${o(x?"rooms_physics_heading":"rooms_physics_heading_volumes_only")}
                </span>
                ${w?c`
                        <span class="ig-volume-total">
                          ${o("rooms_volume_total",{volume:w.totalM3%1===0?k(w.totalM3,e):M(w.totalM3,1,e),configured:k(w.configured,e),total:k(w.total,e)})}
                        </span>
                      `:p}
              </div>
              <div class="ig-room-physics-list">
                ${f.map(u=>{let y=A(n.room_volumes_m3,u.key)??"",v=F(i,`room_volume_${u.key}`),R=A(n.surface_temperature_entities,u.key)??"";return c`
                    <div class="ig-room-physics-row ${x?"":"is-volumes-only"}">
                      <div class="ig-room-physics-name">
                        <span class="ig-room-name">${u.name}</span>
                        ${u.floor_name?c`<span class="ig-room-meta">${u.floor_name}</span>`:p}
                      </div>
                      <div class="ig-room-physics-cell">
                        <label class="ig-inline-cell-label" for="${t}-vol-${u.key}">
                          ${o("room_volume_label")}
                        </label>
                        <div class="ig-input-wrap">
                          <input
                            id="${t}-vol-${u.key}"
                            name="volume_${u.key}"
                            type="text"
                            inputmode="decimal"
                            class="ig-input"
                            .value=${y}
                            placeholder=${o("room_volume_placeholder")}
                            aria-label=${o("room_volume_aria",{room:u.name})}
                            aria-invalid=${v?"true":"false"}
                            ?disabled=${l}
                            @input=${E=>{let _=E.target.value;i.onUpdateDraft(S=>({...S,room_volumes_m3:{...S.room_volumes_m3,[u.key]:_}}))}}
                          />
                          <span class="ig-unit" aria-hidden="true">m³</span>
                        </div>
                        ${v?c`<p class="ig-error-text">${X(v,i)}</p>`:p}
                      </div>
                      ${x?c`
                              <div class="ig-room-physics-cell">
                                ${u.has_humidity_sensor?c`
                                        <label
                                          class="ig-inline-cell-label"
                                          for="${t}-surf-${u.key}"
                                        >
                                          ${o("room_surface_label")}
                                        </label>
                                        <select
                                          id="${t}-surf-${u.key}"
                                          name="surface_${u.key}"
                                          class="ig-select"
                                          aria-label=${o("room_surface_aria",{room:u.name})}
                                          ?disabled=${l}
                                          @change=${E=>{let _=E.target.value;i.onUpdateDraft(S=>({...S,surface_temperature_entities:{...S.surface_temperature_entities,[u.key]:_}}))}}
                                        >
                                          ${Ei(R,d,i)}
                                        </select>
                                      `:p}
                              </div>
                            `:p}
                    </div>
                  `})}
              </div>
            </div>
          `:p}
  `}function et(i){let{uid:t,draft:e,canManage:n,saving:a,t:r}=i,s=!n||a,d=F(i,"filter_check_days");return c`
    <div class="ig-field ig-field-row">
      <div class="ig-field-copy">
        <span class="ig-label" id="${t}-filter-mode-label">${r("filter_mode_label")}</span>
        <p class="ig-hint" id="${t}-filter-mode-hint">${r("filter_mode_hint")}</p>
      </div>
      <div class="ig-field-control">
        <div
          class="ig-segmented"
          role="group"
          aria-labelledby="${t}-filter-mode-label"
          aria-describedby="${t}-filter-mode-hint"
        >
          ${_i.map(o=>c`
              <button
                type="button"
                class="mv-btn-secondary ig-seg-btn"
                aria-pressed=${e.filter_check_mode===o?"true":"false"}
                ?disabled=${s}
                @click=${()=>i.onUpdateDraft(l=>({...l,filter_check_mode:o}))}
              >
                ${r(Zi[o])}
              </button>
            `)}
        </div>
      </div>
    </div>

    ${e.filter_check_mode==="custom"?c`
            <div class="ig-field ig-field-row">
              <div class="ig-field-copy">
                <label class="ig-label" for="${t}-filter-days">${r("filter_days_label")}</label>
                <p class="ig-hint" id="${t}-filter-days-hint">${r("filter_days_hint")}</p>
                ${d?c`<p class="ig-error-text" id="${t}-filter-days-err">
                        ${X(d,i)}
                      </p>`:p}
              </div>
              <div class="ig-field-control">
                <div class="ig-input-wrap">
                  <input
                    id="${t}-filter-days"
                    name="filter_check_days"
                    type="text"
                    inputmode="numeric"
                    class="ig-input ig-input-compact"
                    .value=${e.filter_check_days}
                    aria-invalid=${d?"true":"false"}
                    aria-describedby="${t}-filter-days-hint${d?` ${t}-filter-days-err`:""}"
                    ?disabled=${s}
                    @input=${o=>{let l=o.target.value;i.onUpdateDraft(g=>({...g,filter_check_days:l}))}}
                  />
                  <span class="ig-unit" aria-hidden="true">d</span>
                </div>
              </div>
            </div>
          `:p}

    <div class="ig-switch-row">
      <div class="ig-switch-copy">
        <span class="ig-label" id="${t}-season-label">${r("filter_season_label")}</span>
        <p class="ig-hint" id="${t}-season-desc">${r("filter_season_desc")}</p>
      </div>
      <button
        type="button"
        role="switch"
        class="mv-switch ${e.filter_heating_season_hint?"is-checked":""}"
        aria-checked=${e.filter_heating_season_hint?"true":"false"}
        aria-labelledby="${t}-season-label"
        aria-describedby="${t}-season-desc"
        ?disabled=${s}
        @click=${()=>i.onUpdateDraft(o=>({...o,filter_heating_season_hint:!o.filter_heating_season_hint}))}
      >
        <span class="mv-switch-thumb"></span>
      </button>
    </div>
  `}function Z(i){return Qe(i,!1)?i.trim():null}function it(i){let{uid:t,draft:e,payload:n,lang:a,canManage:r,saving:s,t:d}=i,o=!r||s,l=F(i,"max_requests_per_second"),g=i.gatewayMgmt?gi(i.gatewayMgmt):p,m=Z(n.gateway_device_url),h=Z(n.integration_url);return c`
    ${g}

    <div class="ig-field ig-field-row ${g!==p?"ig-advanced-rate-row":""}">
      <div class="ig-field-copy">
        <label class="ig-label" for="${t}-request-rate">${d("request_rate_label")}</label>
        <p class="ig-hint" id="${t}-rate-hint">
          ${d("request_rate_hint",{min:M(n.min_requests_per_second,1,a),max:M(n.max_requests_per_second_limit,1,a)})}
        </p>
        ${l?c`<p class="ig-error-text" id="${t}-rate-err">
                ${X(l,i)}
              </p>`:p}
      </div>
      <div class="ig-field-control">
        <div class="ig-input-wrap">
          <input
            id="${t}-request-rate"
            name="max_requests_per_second"
            type="text"
            inputmode="decimal"
            class="ig-input ig-input-compact"
            .value=${e.max_requests_per_second}
            aria-invalid=${l?"true":"false"}
            aria-describedby="${t}-rate-hint${l?` ${t}-rate-err`:""}"
            ?disabled=${o}
            @input=${b=>{let f=b.target.value;i.onUpdateDraft(x=>({...x,max_requests_per_second:f}))}}
          />
          <span class="ig-unit" aria-hidden="true">${d("request_rate_unit")}</span>
        </div>
      </div>
    </div>

    ${m?c`
            <div class="ig-link-row">
              <div class="ig-switch-copy">
                <span class="ig-label">${d("gateway_device_label")}</span>
                <p class="ig-hint">${d("gateway_device_desc")}</p>
              </div>
              <a
                class="mv-btn-secondary ig-link-btn"
                href=${m}
                @click=${b=>U(b,m)}
              >
                <ha-icon icon="mdi:router-wireless-settings" aria-hidden="true"></ha-icon>
                <span>${d("gateway_device_btn")}</span>
              </a>
            </div>
          `:p}

    ${h?c`
            <div class="ig-link-row">
              <div class="ig-switch-copy">
                <span class="ig-label">${d("rescan_label")}</span>
                <p class="ig-hint">${d("rescan_desc")}</p>
              </div>
              <a
                class="mv-btn-secondary ig-link-btn"
                href=${h}
                @click=${b=>U(b,h)}
              >
                <ha-icon icon="mdi:cog-sync-outline" aria-hidden="true"></ha-icon>
                <span>${d("rescan_btn")}</span>
              </a>
            </div>
          `:p}
  `}function ue(i,t){switch(i){case"dashboard":return Ji(t);case"physics":return Qi(t);case"filters":return et(t);case"advanced":return it(t)}}var Ti=ee`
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
    overflow-wrap: anywhere;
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
    overflow-wrap: anywhere;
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
    overflow: hidden;
  }

  .ig-ws-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 10px 12px;
    padding: 14px 16px;
    border-bottom: 1px solid var(--mv-divider);
  }

  .ig-ws-header-lead {
    display: flex;
    align-items: center;
    gap: 12px;
    min-width: 0;
  }

  .ig-ws-header-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .ig-ws-header-sub {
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
    gap: 10px 12px;
    padding: 12px 16px;
    border-bottom: 1px solid var(--mv-divider);
    background: var(--mv-surface-recessed);
  }

  .ig-ws-mobile-nav.has-subpage {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .ig-ws-mobile-field {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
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

  @container ig-section (min-width: 540px) {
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

  @container ig-settings-card (min-width: 740px) {
    .ig-ws-mobile-nav {
      display: none;
    }

    .ig-ws-split {
      grid-template-columns: 280px minmax(0, 1fr);
      min-height: 540px;
    }

    .ig-ws-sidebar {
      display: flex;
    }
  }

  @container ig-settings-card (max-width: 440px) {
    .ig-ws-mobile-nav.has-subpage {
      grid-template-columns: 1fr;
    }
  }

  @container ig-settings-card (max-width: 520px) {
    .ig-disclosure-body {
      padding-inline-start: 0;
    }

    .ig-ws-detail-body {
      padding: 14px 14px 16px;
    }

    .ig-ws-save-bar {
      padding: 10px 14px;
    }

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
    .ig-din-preview {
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
`;var tt={"meltem-device-config-hub-card":async()=>(await import("./device-config-hub-card-YCDDBVJ2.js")).MeltemDeviceConfigHubCard,"meltem-unit-settings-card":async()=>(await import("./unit-settings-card-DKIPYX4T.js")).MeltemUnitSettingsCard,"meltem-schedule-card":async()=>(await import("./schedule-card-A6NEKDLZ.js")).MeltemScheduleCard};function nt(i,t){if(i===t)return!0;if(!i||!t)return!1;let e=Object.keys(i),n=Object.keys(t);if(e.length!==n.length)return!1;for(let a of e)if(!Object.hasOwn(t,a)||i[a]!==t[a])return!1;return!0}var Ee=class extends We{constructor(){super(...arguments);this._mountedTag=null;this._mountedEl=null;this._appliedConfig=null;this._mountGen=0}static{this.styles=ee`
    :host {
      display: block;
      min-width: 0;
    }

    .ig-embed-slot {
      display: block;
      min-width: 0;
    }
  `}static{this.properties={cardTag:{attribute:!1},cardConfig:{attribute:!1},hass:{attribute:!1}}}get mountedElement(){return this._mountedEl}disconnectedCallback(){this._mountGen+=1,super.disconnectedCallback()}updated(e){if(e.has("cardTag")||!this._mountedEl||this._mountedTag!==this.cardTag){this._ensureMounted();return}this._syncMountedElement()}async _ensureMounted(){let e=this.cardTag,n=this.renderRoot.querySelector(".ig-embed-slot");if(!e||!n)return;let a=++this._mountGen;if(!customElements.get(e))try{let s=tt[e],d=await s();if(!this.isConnected||a!==this._mountGen||this.cardTag!==e)return;he(e,d)}catch{return}let r=document.createElement(e);r.setAttribute("data-mv-embedded",""),this._mountedTag=e,this._mountedEl=r,this._appliedConfig=null,n.replaceChildren(r),this._syncMountedElement()}_syncMountedElement(){let e=this._mountedEl;if(!e)return;let n=this.cardConfig??{};nt(this._appliedConfig,n)||(this._appliedConfig={...n},e.setConfig({...n})),this.hass!==void 0&&(e.hass=this.hass)}render(){return c`<div class="ig-embed-slot"></div>`}};he("mv-embedded-card-host",Ee);var at=["keypad","programs","cross_air","standby","sensors","external_input","schedule"],ot={dashboard:"workspace_desc_dashboard",physics:"workspace_desc_physics",filters:"workspace_desc_filters",advanced:"workspace_desc_advanced"},Ie={keypad:"workspace_page_keypad",programs:"workspace_page_programs",cross_air:"workspace_page_cross_air",standby:"workspace_page_standby",sensors:"workspace_page_sensors",external_input:"workspace_page_external_input",schedule:"workspace_page_schedule"};function Me(i){return!i||i==="settings"?"keypad":at.find(t=>t===i)??"keypad"}function Te(i){let t=["keypad","programs","cross_air","standby"];return i.has_humidity_sensor&&t.push("sensors"),t.push("external_input","schedule"),t}function De(i,t){return Te(t).includes(i)?i:"keypad"}function rt(i){return i==="dashboard"||i==="physics"||i==="filters"||i==="advanced"}function st(i){return i.startsWith("room:")?i.slice(5):null}function _e(i,t){if(!i)return"dashboard";if(i==="dashboard"||i==="physics"||i==="filters"||i==="advanced")return i;if(i==="hub"&&t.length>0)return"hub";if(i.startsWith("room:")){let e=i.slice(5);if(t.some(n=>n.key===e))return`room:${e}`}return"dashboard"}function lt(i,t){let{draft:e,payload:n,lang:a,t:r}=t;switch(i){case"dashboard":{let s=n.rooms.length;return s===1?r("workspace_nav_meta_dashboard_one"):r("workspace_nav_meta_dashboard",{count:k(s,a)})}case"physics":{let s=e.living_area_m2.trim();if(!s)return"\u2013";let d=Number(s.replace(",","."));return`${Number.isFinite(d)?M(d,d%1===0?0:1,a):s} m\xB2`}case"filters":return e.filter_check_mode==="off"?r("workspace_nav_meta_filters_off"):e.filter_check_mode==="half_year"?r("workspace_nav_meta_filters_half_year"):r("workspace_nav_meta_filters_custom",{days:e.filter_check_days.trim()||"182"});case"advanced":{let s=Number(e.max_requests_per_second.replace(",","."));return`${Number.isFinite(s)?M(s,1,a):e.max_requests_per_second} ${r("request_rate_unit")}`}}}function dt(i,t){return t?.gateway_connected===!1?"error":i?!i.available&&i.initializing!==!0?"error":i.available?"ok":"muted":"muted"}function ct(i,t){if(!i.showHeader)return p;let{payload:e,dirtyCount:n,lang:a,t:r}=i,s=Z(e.integration_url),d=t===0?r("workspace_subtitle_zero"):t===1?r("workspace_subtitle_one"):r("workspace_subtitle",{count:k(t,a)});return c`
    <div class="ig-ws-header">
      <div class="ig-ws-header-lead">
        <span class="mv-icon-badge is-primary" aria-hidden="true">
          <ha-icon icon="mdi:cog-outline" aria-hidden="true"></ha-icon>
        </span>
        <div class="ig-ws-header-copy">
          <h2 class="mv-card-title">${r("workspace_title")}</h2>
          <p class="ig-ws-header-sub">${d}</p>
        </div>
      </div>
      <div class="ig-ws-header-actions">
        ${n>0?c`<span class="mv-chip is-compact is-primary">${r("workspace_unsaved_pill")}</span>`:p}
        ${s?c`
                <a
                  class="mv-btn-secondary ig-toolbar-btn"
                  href=${s}
                  @click=${o=>U(o,s)}
                >
                  <span>${r("workspace_ha_integration_short")}</span>
                  <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                </a>
              `:p}
      </div>
    </div>
  `}function gt(i,t,e){let{uid:n,activeNode:a,roomSubpage:r,t:s}=i,d=e?Te(e):[],o=e?De(r,e):"keypad";return c`
    <div class="ig-ws-mobile-nav ${e?"has-subpage":""}">
      <div class="ig-ws-mobile-field">
        <label class="ig-label" for="${n}-ws-mobile-sel">
          ${s("workspace_mobile_section_label")}
        </label>
        <select
          id="${n}-ws-mobile-sel"
          class="ig-select"
          .value=${a}
          @change=${l=>{let g=l.target.value;i.onSelectNode(_e(g,t))}}
        >
          <optgroup label=${s("workspace_group_integration")}>
            ${L.map(l=>{let g=s(V(l)),m=l==="advanced"&&i.canManage&&i.pairingBadge?`${g} (${i.pairingBadge.label})`:g;return c`
                <option value=${l} ?selected=${a===l}>
                  ${m}
                </option>
              `})}
          </optgroup>
          ${t.length>0?c`
                  <optgroup label=${s("workspace_group_devices")}>
                    <option value="hub" ?selected=${a==="hub"}>
                      ${s("workspace_hub_label")}
                    </option>
                    ${t.map(l=>{let g=`room:${l.key}`;return c`
                        <option value=${g} ?selected=${a===g}>
                          ${l.name} (#${l.slave})
                        </option>
                      `})}
                  </optgroup>
                `:p}
        </select>
      </div>
      ${e?c`
              <div class="ig-ws-mobile-field">
                <label class="ig-label" for="${n}-ws-mobile-subpage">
                  ${s("workspace_mobile_subpage_label")}
                </label>
                <select
                  id="${n}-ws-mobile-subpage"
                  class="ig-select"
                  .value=${o}
                  @change=${l=>{let g=l.target.value;i.onSelectRoomSubpage(Me(g))}}
                >
                  ${d.map(l=>c`
                      <option value=${l} ?selected=${o===l}>
                        ${s(Ie[l])}
                      </option>
                    `)}
                </select>
              </div>
            `:p}
    </div>
  `}function pt(i,t,e){let{uid:n,activeNode:a,roomSubpage:r,dirtySections:s,errors:d,devicesExpanded:o,lang:l,t:g}=i,m=`${n}-ws-devices-list`;return c`
    <nav class="ig-ws-sidebar" aria-label=${g("workspace_nav_aria")}>
      <div class="ig-ws-nav-group">
        <div class="ig-ws-group-title">${g("workspace_group_integration")}</div>
        <div class="ig-ws-nav-list">
          ${L.map(h=>{let b=a===h,f=s.has(h),x=d.some($=>$.section===h);return c`
              <button
                type="button"
                class="ig-ws-nav-btn ${b?"is-active":""}"
                aria-current=${b?"page":p}
                @click=${()=>i.onSelectNode(h)}
              >
                <span class="ig-ws-nav-lead">
                  <ha-icon
                    class="ig-ws-nav-icon"
                    icon=${me(h)}
                    aria-hidden="true"
                  ></ha-icon>
                  <span class="ig-ws-nav-label">${g(V(h))}</span>
                </span>
                <span class="ig-ws-nav-trail">
                  ${x?c`<ha-icon
                          class="ig-issue-icon"
                          icon="mdi:alert-circle-outline"
                          aria-hidden="true"
                        ></ha-icon>`:f?c`<span class="ig-dirty-dot" aria-hidden="true"></span>`:p}
                  ${h==="advanced"&&i.canManage&&i.pairingBadge?c`
                          <span
                            class="mv-chip is-compact${B(i.pairingBadge.tone==="muted"?void 0:i.pairingBadge.tone)} ig-ws-pairing-chip"
                          >
                            ${i.pairingBadge.label}
                          </span>
                        `:c`<span class="ig-ws-nav-meta">${lt(h,i)}</span>`}
                </span>
              </button>
            `})}
        </div>
      </div>

      ${t.length>0?c`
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
                    aria-expanded=${o?"true":"false"}
                    aria-controls=${m}
                    @click=${()=>i.onToggleDevicesBranch()}
                  >
                    <ha-icon
                      class="ig-ws-branch-chevron ${o?"is-open":""}"
                      icon="mdi:chevron-right"
                      aria-hidden="true"
                    ></ha-icon>
                    <span class="ig-ws-branch-label">
                      ${g("workspace_devices_branch",{count:k(t.length,l)})}
                    </span>
                  </button>

                  ${o?c`
                          <div class="ig-ws-room-list" id=${m}>
                            ${t.map(h=>{let b=`room:${h.key}`,f=a===b,x=e.get(h.key),$=dt(x,i.hubPayload),w=f?Te(h):[],C=f?De(r,h):"keypad",u=`${n}-ws-sub-${h.key}`,y=x?.schedule_count??0;return c`
                                <div class="ig-ws-room-branch">
                                  <button
                                    type="button"
                                    class="ig-ws-nav-btn ig-ws-room-btn ${f?"is-expanded":""}"
                                    aria-expanded=${f?"true":"false"}
                                    aria-controls=${f?u:p}
                                    @click=${()=>i.onSelectNode(b)}
                                  >
                                    <span class="ig-ws-nav-lead">
                                      <ha-icon
                                        class="ig-ws-room-chevron ${f?"is-open":""}"
                                        icon="mdi:chevron-right"
                                        aria-hidden="true"
                                      ></ha-icon>
                                      <span
                                        class="ig-ws-status-dot tone-${$}"
                                        aria-hidden="true"
                                      ></span>
                                      <span class="ig-ws-nav-label">${h.name}</span>
                                    </span>
                                    <span class="ig-ws-nav-meta">#${h.slave}</span>
                                  </button>

                                  ${f?c`
                                          <div class="ig-ws-subpage-list" id=${u}>
                                            ${w.map(v=>{let R=C===v;return c`
                                                <button
                                                  type="button"
                                                  class="ig-ws-nav-btn ig-ws-subpage-btn ${R?"is-active":""}"
                                                  aria-current=${R?"page":p}
                                                  @click=${()=>i.onSelectRoomSubpage(v)}
                                                >
                                                  <span class="ig-ws-nav-label">
                                                    ${g(Ie[v])}
                                                  </span>
                                                  ${v==="schedule"&&y>0?c`<span class="ig-ws-nav-meta"
                                                          >${k(y,l)}</span
                                                        >`:p}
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
  `}function Di(i,t){let{payload:e,canManage:n,saving:a,dirtyCount:r,reloadRecommended:s,actionError:d,t:o,tc:l}=t;return c`
    <form class="ig-ws-form" novalidate @submit=${g=>t.onSubmit(g)}>
      <div class="ig-ws-detail-body">
        <div class="ig-ws-detail-head">
          <h3 class="ig-ws-detail-title">${o(V(i))}</h3>
          <p class="ig-ws-detail-desc">${o(ot[i])}</p>
        </div>

        ${n?p:W({severity:"info",icon:"mdi:lock-outline",title:o("readonly_admin_hint")})}

        <div class="ig-ws-section-fields">
          ${ue(i,t)}
        </div>

        ${K({role:"alert",politeness:"assertive",content:oe({message:d,dismissLabel:l("close"),onDismiss:()=>t.onDismissActionError()})})}
      </div>

      ${e.can_manage?c`
              <div class="ig-ws-save-bar ${r>0||a?"is-dirty":""}">
                ${r>0||a?c`
                        <span class="ig-save-status">
                          ${r===1?o("unsaved_changes_one"):o("unsaved_changes",{count:r})}
                        </span>
                        <div class="ig-save-actions">
                          <button
                            type="button"
                            class="mv-btn-secondary"
                            ?disabled=${a}
                            @click=${()=>t.onDiscard()}
                          >
                            ${o("discard")}
                          </button>
                          <button type="submit" class="mv-btn-primary" ?disabled=${a}>
                            ${a?o("saving"):o("save_changes_count",{count:r})}
                          </button>
                        </div>
                      `:s?c`
                          <span class="ig-ws-save-hint">${o("reload_hint")}</span>
                          <div class="ig-save-actions">
                            <button
                              type="button"
                              class="mv-btn-secondary ig-toolbar-btn"
                              @click=${()=>t.onReloadPage()}
                            >
                              ${o("reload_btn")}
                            </button>
                          </div>
                        `:c`
                          <span class="ig-ws-save-hint">${o("workspace_all_saved")}</span>
                          <div class="ig-save-actions">
                            <button type="submit" class="mv-btn-primary" disabled>
                              ${o("save_changes")}
                            </button>
                          </div>
                        `}
              </div>
            `:p}
    </form>
  `}function mt(i){let{entryId:t,roomNavigationEnabled:e,hass:n,t:a}=i,r={show_header:!1,room_navigation_enabled:e};return t&&(r.entry_id=t),c`
    <div class="ig-ws-detail-body">
      <div class="ig-ws-detail-head">
        <h3 class="ig-ws-detail-title">${a("workspace_hub_label")}</h3>
        <p class="ig-ws-detail-desc">${a("workspace_hub_desc")}</p>
      </div>
      <mv-embedded-card-host
        .cardTag=${"meltem-device-config-hub-card"}
        .cardConfig=${r}
        .hass=${n}
      ></mv-embedded-card-host>
    </div>
  `}function ut(i,t,e){let{entryId:n,roomSubpage:a,roomNavigationEnabled:r,hass:s,host:d,t:o}=e,l=De(a,i),g=o(Ie[l]),m=[],h=t?.profile_label||i.profile_label;h&&m.push(h),i.floor_name&&m.push(i.floor_name),m.push(`#${i.slave}`);let b=!!(r&&t?.room_path),f={unit:i.key,show_header:!1,show_unit_badge:!1,show_profile_badge:!1,hide_toolbar_actions:!0,active_section:l==="schedule"?"keypad":l};n&&(f.entry_id=n);let x={unit:i.key,show_header:!1,show_unit_badge:!1,show_profile_badge:!1};n&&(x.entry_id=n);let $=Z(i.device_url),w=!!(b&&t?.room_path),C=l!=="schedule",u=t?t.available:!0,y=()=>e.onCloseRoomMenu?.(),v=[];C&&e.canManage&&(v.push({label:o("workspace_refresh_unit"),icon:"mdi:refresh",disabled:!u,onSelect:()=>{y(),e.onRefreshUnit?.()}}),e.payload.rooms.length>1&&v.push({label:o("workspace_copy_unit"),icon:"mdi:content-copy",disabled:!u,onSelect:()=>{y(),e.onCopyUnit?.()}}));let R=[];$&&R.push({label:o("workspace_open_device"),icon:"mdi:devices",trailingIcon:"mdi:open-in-new",href:$,onSelect:D=>{y(),U(D,$)}}),w&&t?.room_path&&R.push({label:o("workspace_open_room"),icon:"mdi:door-open",trailingIcon:"mdi:open-in-new",onSelect:()=>{y(),Je(t.room_path,{host:d})}});let E=[...v,...v.length>0&&R.length>0?["divider"]:[],...R];e.canManage&&e.payload.gateway&&(E.length>0&&E.push("divider"),E.push({label:o("unit_unbind_btn"),icon:"mdi:link-variant-off",extraClass:"is-danger",disabled:e.unbindDisabled,onSelect:()=>{y(),e.onOpenUnbindModal({name:i.name,slave:i.slave})}}));let _=!!(e.roomMenuOpen&&E.length>0),S=d.shadowRoot?.querySelector(".ig-ws-room-menu-btn")??null;return c`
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
            <p class="ig-ws-detail-desc">${o("workspace_room_subtitle")}</p>
          </div>
          ${E.length>0?c`
                  <div class="mv-menu-anchor ig-ws-room-menu-anchor" data-menu="room-actions">
                    <button
                      type="button"
                      class="mv-btn-secondary ig-ws-room-menu-btn ${_?"is-active":""}"
                      aria-haspopup="menu"
                      aria-expanded=${_?"true":"false"}
                      aria-label=${o("workspace_room_actions_aria")}
                      title=${o("workspace_room_actions_aria")}
                      @click=${()=>e.onToggleRoomMenu?.()}
                    >
                      <ha-icon icon="mdi:dots-vertical" aria-hidden="true"></ha-icon>
                    </button>
                    ${oi({open:_,items:E,ariaLabel:o("workspace_room_actions_aria"),align:"end",extraClass:"ig-ws-room-menu",onClose:y,restoreFocusTo:S})}
                  </div>
                `:p}
        </div>
      </div>

      <div class="ig-ws-tabpanel">
        ${l==="schedule"?c`
                <mv-embedded-card-host
                  .cardTag=${"meltem-schedule-card"}
                  .cardConfig=${x}
                  .hass=${s}
                ></mv-embedded-card-host>
              `:c`
                <mv-embedded-card-host
                  .cardTag=${"meltem-unit-settings-card"}
                  .cardConfig=${f}
                  .hass=${s}
                ></mv-embedded-card-host>
              `}
      </div>
    </div>
  `}function Ae(i){return c`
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
  `}function Ai(i){if(pe(i.widgetError,i.hass))return Ae({showHeader:i.showHeader,title:i.t("workspace_title"),message:i.t("readonly_admin_hint")});let t=H(i.payload,i.draft),e=_e(i.activeNode,t),n=new Map;for(let s of i.hubPayload?.units??[])n.set(s.key,s);let a=null,r;if(rt(e))r=Di(e,i);else if(e==="hub")r=mt(i);else{let s=st(e);a=t.find(d=>d.key===s)??t[0]??null,r=a?ut(a,n.get(a.key),i):Di("dashboard",i)}return c`
    <ha-card class="ig-ws-card">
      ${ct(i,t.length)}
      ${ce(i.holdingOver,i.t,!0)}
      ${re(i.widgetError,i.tc("retry"),()=>i.onRetryWidget())}
      ${gt(i,t,a)}
      <div class="ig-ws-split">
        ${pt(i,t,n)}
        <div class="ig-ws-main">${r}</div>
      </div>
      ${ge(i.showSupportLinks,i.t,i.tc,!0)}
      ${i.dialogs??p}
    </ha-card>
  `}var _t=0,Pi="settings_workspace:devices_branch",Oi="meltem_disclosure_v1:settings_workspace_nav",Li="meltem_disclosure_v1:settings_workspace_room_tab",Ni=1e4;function Pe(i){return`integration_settings:${i}`}function ht(i){let t=new Set;for(let e of L)ye(Pe(e),i)===!0&&t.add(e);return t}function Wi(i,t){try{let n=(t?.ownerDocument?.defaultView??(typeof window<"u"?window:null))?.localStorage?.getItem(i);return n?.trim()?n.trim():null}catch{return null}}function Hi(i,t,e){try{(e?.ownerDocument?.defaultView??(typeof window<"u"?window:null))?.localStorage?.setItem(i,t)}catch{}}function vt(i){return i==="workspace"?"workspace":"compact"}var Ki=class extends ti{constructor(){super({subscribeType:O.subscribeIntegrationSettings,fallbackType:O.integrationSettings,initialConfig:{}});this._uid=`ig${++_t}`;this._saveGen=0;this._gatewayActionGen=0;this._lastPayload=null;this._lastValidPayload=null;this._savedOverride=null;this._unitSelectWindow=null;this._reloadHoldoverUntilMs=0;this._reloadHoldoverTimer=null;this._pairingWasResumable=!1;this._pairingUserCollapsedWhileRunning=!1;this._acknowledgedPairingFailureKey=null;this._pairingDialogLoadPromise=null;this._hadSavedNav=!1;this._didApplyInitialEmptyNav=!1;this._boundConfirmDialog=null;this._unbindConfirmLightDismiss=null;this._handleSelectUnitEvent=e=>{if(!this._isWorkspace())return;let a=e.detail;if(!a?.unitKey)return;let r=this._config.entry_id??this._widget.data?.entry_id??null;r&&a.entryId&&a.entryId!==r||(a.handled=!0,a.checkOnly||this._selectWorkspaceNode(`room:${a.unitKey}`))};this._hubWidget=new Xe(this,{subscribeType:O.subscribeDeviceConfigHub,fallbackType:O.deviceConfigHub,getParams:()=>this._wsParams(),getWatchKey:()=>""}),this._outsidePointer=new je(this),this._draft=null,this._expandedSections=new Set,this._saving=!1,this._actionError=null,this._reloadRecommended=!1,this._activeNode="dashboard",this._roomSubpage="keypad",this._roomMenuOpen=!1,this._devicesExpanded=!0,this._pairedUnitsExpanded=!1,this._gatewayActionBusy=!1,this._gatewayActionKind=null,this._gatewayActionError=null,this._gatewayConfirmModal=null,this._pairingDialogLoaded=!1,this._pairingDialogOpen=!1}static{this._meta=Ne("meltem-integration-settings-card")}static{this.styles=[Ue,ze,Be,Fe,Ve,He,qe,Ge,li,si,Ke,Ti]}static{this.properties={_draft:{state:!0},_expandedSections:{state:!0},_saving:{state:!0},_actionError:{state:!0},_reloadRecommended:{state:!0},_activeNode:{state:!0},_roomSubpage:{state:!0},_roomMenuOpen:{state:!0},_devicesExpanded:{state:!0},_pairedUnitsExpanded:{state:!0},_gatewayActionBusy:{state:!0},_gatewayActionKind:{state:!0},_gatewayActionError:{state:!0},_gatewayConfirmModal:{state:!0},_pairingDialogLoaded:{state:!0},_pairingDialogOpen:{state:!0}}}_isWorkspace(){return this._config.layout==="workspace"}_syncWorkspaceWindowListener(){let e=this.ownerDocument?.defaultView??(typeof window<"u"?window:null),n=this.isConnected&&this._isWorkspace()&&e!==null;n&&this._unitSelectWindow!==e?(this._detachWorkspaceWindowListener(),e.addEventListener(ve,this._handleSelectUnitEvent),this._unitSelectWindow=e,e.dispatchEvent(new CustomEvent(Le))):n||this._detachWorkspaceWindowListener()}_detachWorkspaceWindowListener(){this._unitSelectWindow&&(this._unitSelectWindow.removeEventListener(ve,this._handleSelectUnitEvent),this._unitSelectWindow=null)}connectedCallback(){super.connectedCallback();let e=new Set(ht(this));this._pairingWasResumable&&!this._pairingUserCollapsedWhileRunning&&e.add("advanced"),this._expandedSections=e;let n=ye(Pi,this);this._devicesExpanded=n!==!1;let a=Wi(Li,this);this._roomSubpage=Me(a);let r=Wi(Oi,this);this._hadSavedNav=r!==null,r&&(this._activeNode=r),this._syncWorkspaceWindowListener()}disconnectedCallback(){this._roomMenuOpen=!1,this._outsidePointer.stop(),this._detachConfirmLightDismiss(),this._detachWorkspaceWindowListener(),this._resetTransientGatewayState(!1),this._clearReloadHoldover(),super.disconnectedCallback()}_detachConfirmLightDismiss(){this._unbindConfirmLightDismiss?.(),this._unbindConfirmLightDismiss=null,this._boundConfirmDialog=null}_syncConfirmLightDismiss(e){e!==this._boundConfirmDialog&&(this._detachConfirmLightDismiss(),e&&(this._boundConfirmDialog=e,this._unbindConfirmLightDismiss=ri(e,()=>this._closeGatewayConfirmModal(),{canDismiss:()=>!this._gatewayActionBusy,manageAttribute:!1})))}updated(e){super.updated(e),this._outsidePointer.sync(this._roomMenuOpen,()=>{this._roomMenuOpen=!1},a=>{let r=this.shadowRoot?.querySelector(".ig-ws-room-menu-anchor");return!!(r&&a.includes(r))});let n=this.shadowRoot?.querySelector("dialog.ig-confirm-dialog")??null;this._syncConfirmLightDismiss(n),e.has("_gatewayConfirmModal")&&n&&(this._gatewayConfirmModal&&!n.open&&n.isConnected?(n.showModal(),this.shadowRoot?.querySelector(".ig-dialog-cancel")?.focus()):!this._gatewayConfirmModal&&n.open&&n.close())}_normalizeConfig(e){return{type:ne(e.type),entry_id:ne(e.entry_id),show_header:ae(e.show_header),layout:vt(e.layout),room_navigation_enabled:ae(e.room_navigation_enabled),show_support_links:ae(e.show_support_links),language:ne(e.language)}}_cardSizeOptions(){return{layout:this._config.layout??"compact"}}_configResetAction(e,n,a){return e.entry_id!==n.entry_id?"clear":super._configResetAction(e,n,a)}_onConfigChanged(e,n){e.entry_id!==n.entry_id?(this._draft=null,this._lastPayload=null,this._lastValidPayload=null,this._savedOverride=null,this._actionError=null,this._reloadRecommended=!1,this._didApplyInitialEmptyNav=!1,this._resetTransientGatewayState(!0),this._clearReloadHoldover(),this._hubWidget.resetForConfig(!0)):e.language!==n.language&&this._hubWidget.resetForConfig(!1),this._hubWidget.setHass(n.layout==="workspace"?this._widget.hass:null),this._syncWorkspaceWindowListener()}_onHassChanged(e,n){this._hubWidget.setHass(this._isWorkspace()?n:null),n||this._resetTransientGatewayState(!1)}_clearReloadHoldover(){this._reloadHoldoverUntilMs=0,this._reloadHoldoverTimer!==null&&(clearTimeout(this._reloadHoldoverTimer),this._reloadHoldoverTimer=null)}_armReloadHoldover(){this._savedOverride=null,this._clearReloadHoldover(),this._reloadHoldoverUntilMs=Date.now()+Ni,this._reloadHoldoverTimer=setTimeout(()=>{this._reloadHoldoverTimer=null,this._reloadHoldoverUntilMs=0,this.requestUpdate()},Ni)}_isInReloadHoldover(){return this._reloadHoldoverUntilMs>0&&Date.now()<this._reloadHoldoverUntilMs}_resetTransientGatewayState(e){this._gatewayActionGen+=1,this._gatewayActionBusy=!1,this._gatewayActionKind=null,this._gatewayActionError=null,this._gatewayConfirmModal=null;let n=this.shadowRoot?.querySelector("dialog.ig-confirm-dialog");n?.open&&n.close(),e&&(this._pairedUnitsExpanded=!1,this._pairingDialogOpen=!1,this._pairingWasResumable=!1,this._pairingUserCollapsedWhileRunning=!1,this._acknowledgedPairingFailureKey=null)}async _ensurePairingDialogLoaded(){this._pairingDialogLoaded||(this._pairingDialogLoadPromise||(this._pairingDialogLoadPromise=import("./pairing_dialog-W4AXQD4R.js").catch(e=>{throw this._pairingDialogLoadPromise=null,e})),await this._pairingDialogLoadPromise,this.isConnected&&(this._pairingDialogLoaded=!0))}async _openPairingDialog(){try{await this._ensurePairingDialogLoaded(),this.isConnected&&(this._pairingDialogOpen=!0)}catch(e){if(!this.isConnected)return;let n=j(e,void 0,this._lang());this._gatewayActionError=n,P(n,{kind:"error",host:this,lang:this._lang()})}}_refreshAfterGatewayAction(){this._widget.isSubscribed||(this._widget.invalidateWatchKey(),this._widget.refresh()),this._isWorkspace()&&!this._hubWidget.isSubscribed&&(this._hubWidget.invalidateWatchKey(),this._hubWidget.refresh())}_wsParams(){let e={language:Ze(this._widget.hass,this._config.language)};return this._config.entry_id&&(e.entry_id=this._config.entry_id),e}_onPayload(e){if(this._savedOverride?.found&&e.found&&e.server_now_utc<this._savedOverride.server_now_utc)return;this._savedOverride=null;let n=this._isInReloadHoldover();if(e.found)this._lastValidPayload=e,this._clearReloadHoldover();else{if(n)return;this._lastValidPayload=null}let a=this._lastPayload;if(this._lastPayload=e,!e.found){this._resetTransientGatewayState(!0),this._draft=null;return}if(!e.can_manage)this._resetTransientGatewayState(!0);else if(z(e.pairing)){if(this._acknowledgedPairingFailureKey=null,this._pairingWasResumable||(this._pairingUserCollapsedWhileRunning=!1),!this._isWorkspace()&&!this._pairingUserCollapsedWhileRunning){let d=new Set(this._expandedSections);d.add("advanced"),this._expandedSections=d}this._pairingWasResumable=!0,this._ensurePairingDialogLoaded()}else this._pairingWasResumable=!1,this._pairingUserCollapsedWhileRunning=!1;if(this._didApplyInitialEmptyNav||(this._didApplyInitialEmptyNav=!0,e.can_manage&&e.rooms.length===0&&!this._hadSavedNav&&(this._activeNode="advanced")),this._draft===null||!a?.found){this._draft=N(e);return}let{count:r}=Ce(a,this._draft);r===0&&(this._draft=N(e))}_t(e,n){return Y(se,this._lang(),e,n)}_tc(e,n){return Y(Ye,this._lang(),e,n)}_toggleSection(e){let n=new Set(this._expandedSections),a=!n.has(e);a?n.add(e):n.delete(e),te(Pe(e),a,this),e==="advanced"&&(z(this._resolvedData()?.pairing)&&(this._pairingUserCollapsedWhileRunning=!a),a||(this._gatewayActionError=null)),this._expandedSections=n}_toggleAllSections(){let e=L.every(a=>this._expandedSections.has(a)),n=new Set;for(let a of L)te(Pe(a),!e,this),e||n.add(a);z(this._resolvedData()?.pairing)&&(this._pairingUserCollapsedWhileRunning=e),e&&(this._gatewayActionError=null),this._expandedSections=n}_dismissGatewayActionError(){let e=this.shadowRoot?.activeElement?.closest(".ig-gw-action-error")!==null;this._gatewayActionError=null,e&&fe(this,[".ig-gw-pair-btn",".ig-disclosure-btn"])}_dismissConfirmModalError(){let e=this.shadowRoot?.activeElement?.closest(".ig-dialog-error")!==null;this._gatewayActionError=null,e&&fe(this,['.ig-confirm-dialog [data-action="confirm-modal"]',".ig-dialog-cancel"])}_openGatewayConfirmModal(e){this._gatewayActionBusy||(this._gatewayActionError=null,this._gatewayConfirmModal=e)}_closeGatewayConfirmModal(){if(this._gatewayActionBusy)return;let e=this.shadowRoot?.querySelector("dialog.ig-confirm-dialog");e?.open?e.close():(this._gatewayActionError=null,this._gatewayConfirmModal=null)}_onConfirmDialogCancel(e){this._gatewayActionBusy&&e.preventDefault()}_onConfirmDialogClose(){let e=this.shadowRoot?.querySelector("dialog.ig-confirm-dialog");e&&(e.returnValue=""),this._gatewayActionError=null,this._gatewayConfirmModal=null}async _syncGatewayTime(e){let n=this._widget.hass;if(!n||this._gatewayActionBusy)return;let a=++this._gatewayActionGen;this._gatewayActionBusy=!0,this._gatewayActionKind="sync_tz",this._gatewayActionError=null;let r=this._lang(),s=e?.trim()||null,d={type:O.syncGatewayTimeSettings,language:r};s&&(d.entry_id=s);try{let o=await n.callWS(d);if(a!==this._gatewayActionGen||!this.isConnected)return;let l=o?.dst_rule_supported===!1?`${this._t("gateway_mgmt_sync_tz_toast")} \xB7 ${this._t("gateway_mgmt_sync_tz_non_eu_note")}`:this._t("gateway_mgmt_sync_tz_toast");P(l,{kind:"success",host:this,lang:r}),this._refreshAfterGatewayAction()}catch(o){if(a!==this._gatewayActionGen||!this.isConnected)return;let l=j(o,void 0,this._lang());this._gatewayActionError=l,P(l,{kind:"error",host:this,lang:this._lang()})}finally{a===this._gatewayActionGen&&(this._gatewayActionBusy=!1,this._gatewayActionKind=null)}}async _confirmGatewayModal(e){let n=this._gatewayConfirmModal,a=this._widget.hass;if(!n||!a||this._gatewayActionBusy)return;let r=++this._gatewayActionGen;this._gatewayActionBusy=!0,this._gatewayActionKind=n.kind,this._gatewayActionError=null;let s=this._lang(),d=e?.trim()||null;try{if(n.kind==="reboot"){let o={type:O.rebootGateway,language:s};if(d&&(o.entry_id=d),this._armReloadHoldover(),await a.callWS(o),r!==this._gatewayActionGen||!this.isConnected)return;this._gatewayActionBusy=!1,this._gatewayActionKind=null,this._closeGatewayConfirmModal(),P(this._t("gateway_mgmt_reboot_toast"),{kind:"success",host:this,lang:s})}else{let o={type:O.unbindUnit,slave:n.unit.slave,remove_from_ha:!0,language:s};d&&(o.entry_id=d);let l=await a.callWS(o);if(r!==this._gatewayActionGen||!this.isConnected)return;l?.reloading&&this._armReloadHoldover(),this._gatewayActionBusy=!1,this._gatewayActionKind=null,this._closeGatewayConfirmModal(),P(this._t("unit_unbind_toast",{unit:n.unit.name}),{kind:"success",host:this,lang:s})}this._refreshAfterGatewayAction()}catch(o){if(r!==this._gatewayActionGen||!this.isConnected)return;this._clearReloadHoldover();let l=j(o,void 0,this._lang());this._gatewayActionError=l,this._gatewayActionBusy=!1,this._gatewayActionKind=null,P(l,{kind:"error",host:this,lang:this._lang()})}finally{r===this._gatewayActionGen&&(this._gatewayActionBusy=!1,this._gatewayActionKind=null)}}_selectWorkspaceNode(e){this._roomMenuOpen=!1,this._activeNode=e,Hi(Oi,e,this)}_selectRoomSubpage(e){this._roomMenuOpen=!1,this._roomSubpage=e,Hi(Li,e,this)}_triggerEmbeddedUnitAction(e){let a=this.shadowRoot?.querySelector("mv-embedded-card-host")?.mountedElement;if(!a)return;let r=e==="refresh"?"triggerRefresh":"toggleCopyPanel",s=a,d=a.firstElementChild;(typeof s[r]=="function"?s:d)?.[r]?.()}_toggleDevicesBranch(){let e=!this._devicesExpanded;this._devicesExpanded=e,te(Pi,e,this)}_updateDraft(e){let n=this._resolvedData();if(!n?.found)return;let a=this._draft??N(n);this._draft=e(a),this._actionError=null}_moveRoom(e,n){let a=this._resolvedData();if(!a?.found)return;let r=this._draft??N(a),s=H(a,r).map(o=>o.key),d=yi(s,e,n);this._draft={...r,room_sort_mode:"custom",room_order:d},this._actionError=null}_discardChanges(){let e=this._resolvedData();e?.found&&(this._draft=N(e),this._actionError=null)}_isHoldingOver(){return!this._savedOverride?.found&&!this._widget.data?.found&&this._isInReloadHoldover()&&this._lastValidPayload!==null}_resolvedData(){return this._savedOverride?.found?this._savedOverride:this._widget.data?.found?this._widget.data:this._isInReloadHoldover()&&this._lastValidPayload?.found?this._lastValidPayload:this._widget.data}async _onSubmit(e){e.preventDefault(),await this._saveChanges()}async _saveChanges(){let e=this._resolvedData(),n=this._widget.hass;if(!e?.found||!e.can_manage||!n||this._saving)return;let a=this._draft??N(e),r=Re(e,a);if(r.length>0){if(this._isWorkspace())this._selectWorkspaceNode(r[0].section);else{let o=new Set(this._expandedSections);for(let l of r)o.add(l.section);this._expandedSections=o}return}let s=Ri(e,a);if(Object.keys(s).length===0){P(this._t("toast_no_changes"),{host:this,lang:this._lang()});return}let d=++this._saveGen;this._saving=!0,this._actionError=null;try{let o={type:O.setIntegrationSettings,settings:s,language:this._lang()};e.entry_id&&(o.entry_id=e.entry_id);let l=await n.callWS(o);if(!this.isConnected||d!==this._saveGen)return;this._savedOverride=l.settings,this._lastPayload=l.settings,this._draft=N(l.settings),l.dashboard_reload_recommended&&(this._reloadRecommended=!0),P(this._t("toast_saved"),{host:this,kind:"success",lang:this._lang()}),this._widget.refresh(),this._isWorkspace()&&this._hubWidget.refresh()}catch(o){if(!this.isConnected||d!==this._saveGen)return;let l=j(o,void 0,this._lang());this._actionError=l,P(l,{host:this,kind:"error",lang:this._lang()})}finally{d===this._saveGen&&(this._saving=!1)}}_reloadPage(){(this.ownerDocument?.defaultView??(typeof window<"u"?window:null))?.location?.reload()}_renderGatewayDialogs(e,n){let a=e.gateway;return!e.can_manage||!a?p:c`
      ${pi({entryId:e.entry_id,lang:n,modal:this._gatewayConfirmModal,actionBusy:this._gatewayActionBusy,actionKind:this._gatewayActionKind,actionError:this._gatewayActionError,t:(r,s)=>this._t(r,s),tc:(r,s)=>this._tc(r,s),onCancelDialog:r=>this._onConfirmDialogCancel(r),onCloseDialog:()=>this._onConfirmDialogClose(),onCloseModal:()=>this._closeGatewayConfirmModal(),onConfirmModal:r=>{this._confirmGatewayModal(r)},onDismissModalError:()=>this._dismissConfirmModalError()})}
      ${this._pairingDialogLoaded?c`
              <mv-pairing-dialog
                .hass=${this._widget.hass}
                .entryId=${e.entry_id}
                .lang=${n}
                .pairing=${e.pairing}
                .freeSlaves=${a.free_slaves}
                .serverClockOffsetMs=${this._widget.clockOffsetMs}
                .open=${this._pairingDialogOpen}
                @mv-pairing-close=${()=>{this._pairingDialogOpen=!1}}
                @mv-pairing-failure-acknowledged=${r=>{this._acknowledgedPairingFailureKey=r.detail?.failureKey??le(e.pairing),this.requestUpdate()}}
                @mv-pairing-completed=${r=>{this._pairingDialogOpen=!1,this._lastValidPayload&&(this._lastValidPayload={...this._lastValidPayload,pairing:null}),r.detail?.reloading!==!1&&this._armReloadHoldover(),this._refreshAfterGatewayAction()}}
                @mv-pairing-undone=${()=>{this._pairingDialogOpen=!1,this._refreshAfterGatewayAction()}}
                @mv-pairing-refresh=${()=>{this._refreshAfterGatewayAction()}}
              ></mv-pairing-dialog>
            `:p}
    `}render(){let e=this._lang(),{loading:n,error:a}=this._widget,r=this._isHoldingOver(),s=this._resolvedData();if(!s?.found){if(pe(a,this._widget.hass)){let _=this._config.show_header!==!1,S=this._isWorkspace()?"workspace_title":"title";return Ae({showHeader:_,title:Y(se,S,e),message:Y(se,"readonly_admin_hint",e)})}return ni({loading:n,hasData:!1,error:a,lang:e,skeletonHeights:[28,52,52,52,52],onRetry:()=>this._widget.refresh(),emptyIcon:"mdi:cog-outline",errorFirst:!0})}let d=this._draft??N(s),{count:o,dirtySections:l}=Ce(s,d),g=Re(s,d),m=bi(this._widget.hass),h=this._config.show_header!==!1,b=this._config.show_support_links!==!1,f=H(s,d),x=(_,S)=>this._t(_,S),$=(_,S)=>this._tc(_,S),w=xe(s.pairing,this._acknowledgedPairingFailureKey,x),C=r||this._gatewayActionBusy||s.gateway?.connected===!1||s.gateway?.self_test_running===!0||ie(s.pairing),u={uid:this._uid,lang:e,payload:s,rooms:f,holdingOver:r,pairedUnitsExpanded:this._pairedUnitsExpanded,actionBusy:this._gatewayActionBusy,actionKind:this._gatewayActionKind,actionError:this._gatewayActionError,hasConfirmModal:this._gatewayConfirmModal!==null,acknowledgedPairingFailureKey:this._acknowledgedPairingFailureKey,t:x,tc:$,onTogglePairedUnits:()=>{this._pairedUnitsExpanded=!this._pairedUnitsExpanded},onOpenPairing:()=>{this._openPairingDialog()},onSyncGatewayTime:_=>{this._syncGatewayTime(_)},onOpenRebootConfirm:()=>this._openGatewayConfirmModal({kind:"reboot"}),onOpenUnbindModal:_=>this._openGatewayConfirmModal({kind:"unbind",unit:_}),onDismissActionError:()=>this._dismissGatewayActionError()},y={uid:this._uid,lang:e,payload:s,draft:d,canManage:s.can_manage,saving:this._saving,sensors:m,errors:g,gatewayMgmt:u,t:x,tc:$,onUpdateDraft:_=>this._updateDraft(_),onMoveRoom:(_,S)=>this._moveRoom(_,S)},v=this._renderGatewayDialogs(s,e);if(this._isWorkspace())return Ai({...y,host:this,hass:this._widget.hass,showHeader:h,showSupportLinks:b,entryId:this._config.entry_id??s.entry_id??null,roomNavigationEnabled:this._config.room_navigation_enabled===!0,hubPayload:this._hubWidget.data?.found?this._hubWidget.data:null,activeNode:_e(this._activeNode,f),roomSubpage:this._roomSubpage,roomMenuOpen:this._roomMenuOpen,devicesExpanded:this._devicesExpanded,dirtySections:l,dirtyCount:o,reloadRecommended:this._reloadRecommended,holdingOver:r,pairingBadge:w,unbindDisabled:C,widgetError:this._widget.error,actionError:this._actionError,dialogs:v,onSelectNode:_=>this._selectWorkspaceNode(_),onSelectRoomSubpage:_=>this._selectRoomSubpage(_),onToggleRoomMenu:()=>{this._roomMenuOpen=!this._roomMenuOpen},onCloseRoomMenu:()=>{this._roomMenuOpen=!1},onRefreshUnit:()=>this._triggerEmbeddedUnitAction("refresh"),onCopyUnit:()=>this._triggerEmbeddedUnitAction("copy"),onOpenUnbindModal:_=>this._openGatewayConfirmModal({kind:"unbind",unit:_}),onToggleDevicesBranch:()=>this._toggleDevicesBranch(),onRetryWidget:()=>{this._widget.refresh(),this._hubWidget.refresh()},onReloadPage:()=>this._reloadPage(),onDismissActionError:()=>{this._actionError=null},onDiscard:()=>this._discardChanges(),onSubmit:_=>{this._onSubmit(_)}});let R=L.every(_=>this._expandedSections.has(_)),E=c`
      <div class="ig-header-actions">
        <button
          type="button"
          class="mv-btn-secondary ig-toolbar-btn"
          aria-expanded=${R?"true":"false"}
          @click=${()=>this._toggleAllSections()}
        >
          ${R?this._t("collapse_all"):this._t("expand_all")}
        </button>
      </div>
    `;return c`
      <ha-card>
        <div class="mv-stack">
          ${h?ai({icon:"mdi:cog-outline",badgeTone:"primary",title:this._t("title"),trailing:E}):p}

          ${ce(r,x,!1)}

          ${re(this._widget.error,this._tc("retry"),()=>this._widget.refresh())}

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
              ${L.map(_=>{let S=this._expandedSections.has(_),D=l.has(_),J=g.some(Ui=>Ui.section===_),Q=`${this._uid}-sec-${_}`,Gi=_==="advanced"&&s.can_manage&&w!==null;return c`
                  <div class="ig-flat-section">
                    <button
                      type="button"
                      class="ig-disclosure-btn ${D?"is-dirty":""} ${J?"is-invalid":""}"
                      aria-expanded=${S?"true":"false"}
                      aria-controls=${Q}
                      @click=${()=>this._toggleSection(_)}
                    >
                      <span class="ig-disclosure-lead">
                        <ha-icon
                          class="ig-section-icon"
                          icon=${me(_)}
                          aria-hidden="true"
                        ></ha-icon>
                        <span class="ig-disclosure-text">
                          <span class="ig-disclosure-title-row">
                            <span class="ig-disclosure-title">${this._t(V(_))}</span>
                          </span>
                          <span class="ig-disclosure-sub">
                            ${Mi(_,y)}
                          </span>
                        </span>
                      </span>
                      <span class="ig-disclosure-trail">
                        ${Gi&&w?c`
                                <span
                                  class="mv-chip is-compact${B(w.tone==="muted"?void 0:w.tone)}"
                                >
                                  ${w.label}
                                </span>
                              `:p}
                        ${J?c`<ha-icon
                                class="ig-issue-icon"
                                icon="mdi:alert-circle-outline"
                                aria-hidden="true"
                              ></ha-icon>`:D?c`<span class="ig-dirty-dot" aria-hidden="true"></span>`:p}
                        <ha-icon
                          class="ig-chevron ${S?"is-open":""}"
                          icon="mdi:chevron-down"
                          aria-hidden="true"
                        ></ha-icon>
                      </span>
                    </button>
                    ${S?c`
                            <div class="ig-disclosure-body" id=${Q}>
                              ${ue(_,y)}
                            </div>
                          `:p}
                  </div>
                `})}
            </div>

            ${K({role:"alert",politeness:"assertive",content:oe({message:this._actionError,dismissLabel:this._tc("close"),onDismiss:()=>{this._actionError=null}})})}

            ${s.can_manage&&(o>0||this._saving)?c`
                    <div class="ig-save-bar">
                      <span class="ig-save-status">
                        ${o===1?this._t("unsaved_changes_one"):this._t("unsaved_changes",{count:o})}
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
                          ${this._saving?this._t("saving"):this._t("save_changes_count",{count:o})}
                        </button>
                      </div>
                    </div>
                  `:p}
          </form>

          ${ge(b,x,$,!1)}
        </div>
        ${v}
      </ha-card>
    `}};export{Ki as MeltemIntegrationSettingsCard};
