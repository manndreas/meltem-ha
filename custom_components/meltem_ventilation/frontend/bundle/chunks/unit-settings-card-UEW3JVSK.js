// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as ii}from"./chunk-GG5DMEF7.js";import{b as Zt,e as Jt,f as ei,g as ti}from"./chunk-JPVU5XK2.js";import{a as ni}from"./chunk-EL5Z7TQH.js";import"./chunk-H4JNQIMF.js";import"./chunk-77XGJMW3.js";import{a as Qt}from"./chunk-KEK3GS4B.js";import"./chunk-BXOSHFAV.js";import{b as Ot,c as Lt,e as Gt,j as B,k as te,l as Bt}from"./chunk-FXKLJPTE.js";import{Aa as q,B as At,Ba as Xt,C as Mt,H as Nt,K as Ie,P as de,Q as et,V as Wt,aa as tt,b as Pt,c as _,d as ee,ea as it,f as d,ga as nt,ha as De,ia as zt,p as Et,q as Je,r as Ut,ra as fe,ta as jt,u as It,va as Yt,w as Dt,wa as Ke,x as Kt,y as Vt,ya as Ht,z as Ft,za as qt}from"./chunk-W6QFGIZO.js";import{d as Tt}from"./chunk-Y2RHQXOF.js";import{C as Ue,F as le,b as Te,d as Pe,e as x,f as W,g as ye,j as F,l as $,m as Ct,n as z,u as Rt,w as Ee}from"./chunk-25MXKWEI.js";var Ii=["keypad","programs","cross_air","standby","sensors","external_input"];function li(n){if(typeof n=="string")return Ii.find(t=>t===n)}var si=300,Di=240,st=132,ai=52,Ve=16,ri=28,Ki=10,at="two_sensor_voc_enabled",ie="temperature_program_min_supply_temp",ne="temperature_program_max_supply_temp",ve=["keypad_low_airflow","keypad_medium_airflow","keypad_high_airflow"],ot=["keypad_enabled"],lt=["intensive_airflow","intensive_duration"],dt=["keypad_key4_supply_airflow","keypad_key4_extract_airflow"],se=["interval_operating_airflow","interval_pause_airflow","interval_operating_time","interval_pause_time"],ae=["temperature_program_airflow",ie,ne],re=["night_ventilation_supply_airflow","night_ventilation_extract_airflow","night_ventilation_duration"],ct=["cross_air_supply_mode_supply_airflow","cross_air_supply_mode_extract_airflow"],ut=["cross_air_extract_mode_supply_airflow","cross_air_extract_mode_extract_airflow"],pt=["standby_pause_time","standby_sample_time","standby_sample_airflow"],be=["standby_close_flaps","filter_buzzer_enabled"],Ae=["mode_led_on_time","status_led_on_time"],Me=["two_sensor_voc_threshold","two_sensor_voc_min_supply_airflow","two_sensor_voc_delay"],oi={humidity:{xDomainMin:35,xDomainMax:95,defaultStart:60,rampWidth:18,rampMargin:3},co2:{xDomainMin:400,xDomainMax:1600,defaultStart:800,rampWidth:300,rampMargin:60}},di=[{curve:"humidity",minKey:"humidity_min_level",maxKey:"humidity_max_level",unit:"%"},{curve:"co2",minKey:"co2_min_level",maxKey:"co2_max_level",unit:"%"},{curve:"temperature",minKey:ie,maxKey:ne,unit:"\xB0C"}];function ue(n){return n===0?0:n}function X(n){let t=Te(n);return t===null?null:ue(t)}function rt(n){return typeof n=="boolean"?n:null}function ce(n,t,e){return Math.max(t,Math.min(e,n))}function _t(n){return Number.isFinite(n)&&n>0?n:1}function ci(n,t){if(Number.isInteger(t))return ue(Math.round(n));let e=String(t).split(".")[1]??"",i=10**Math.max(1,e.length);return ue(Math.round(n*i)/i)}function mt(n){return n.enabled}function ht(n){return n.enabled}function Fe(n,t){let e=X(x(t,n.key));return e!==null?e:X(n.value)}function gt(n,t){let e=rt(x(t,n.key));return e!==null?e:rt(n.value)}function pe(n){let t=_t(n.step);return!Number.isInteger(t)}function Oe(n){let t=n.trim().replace(/\u00a0/g,"");if(!t)return null;let e=t.replace(",",".");if(!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(e))return null;let i=Number(e);return Number.isFinite(i)?ue(i):null}function Vi(n){return n.device_settings?Object.values(n.device_settings):[]}function _e(n){return n.device_switches?Object.values(n.device_switches):[]}function me(n){return[...n.humidity_settings,...n.co2_settings,...n.external_input_settings,...Vi(n)]}function S(n,t){return x(n.device_settings,t)??n.humidity_settings.find(e=>e.key===t)??n.co2_settings.find(e=>e.key===t)??n.external_input_settings.find(e=>e.key===t)}function N(n,t){return x(n.device_switches,t)}function T(n,t){return t.some(e=>x(n.device_settings,e)!==void 0||x(n.device_switches,e)!==void 0)}function xe(n){return T(n,Ae)}function ui(n){return x(n.device_switches,at)!==void 0||T(n,Me)}function Se(n){let t=[];return T(n,[...ve,...lt,...dt,...ot])&&t.push("keypad"),T(n,[...se,...ae,...re])&&t.push("programs"),T(n,[...ct,...ut])&&t.push("cross_air"),T(n,[...pt,...be,...Ae])&&t.push("standby"),(n.supports_humidity_control||n.supports_co2_control||ui(n))&&t.push("sensors"),n.external_input_enabled&&n.external_input_settings.some(e=>e.enabled)&&t.push("external_input"),t}function Le(n,t){let e=i=>i.filter(s=>S(n,s)!==void 0||N(n,s)!==void 0);switch(t){case"keypad":return e([...ve,...lt,...dt,...ot]);case"programs":return e([...se,...ae,...re]);case"cross_air":return e([...ct,...ut]);case"standby":return e([...pt,...be,...Ae]);case"sensors":{let i=[];for(let s of n.humidity_settings)i.push(s.key);for(let s of n.co2_settings)i.push(s.key);x(n.device_switches,at)&&i.push(at);for(let s of Me)x(n.device_settings,s)&&i.push(s);return i}case"external_input":return n.external_input_settings.filter(i=>i.enabled).map(i=>i.key)}}function we(n){let t=[],e=[];T(n,[...ve,...dt,...ot])&&e.push("keypad"),T(n,lt)&&e.push("intensive"),e.length>0&&t.push({id:"keypad",backendGroups:e});let i=[];return T(n,se)&&i.push("interval"),T(n,ae)&&i.push("temperature"),T(n,re)&&i.push("night"),i.length>0&&t.push({id:"programs",backendGroups:i}),T(n,[...ct,...ut])&&t.push({id:"cross_air",backendGroups:["cross_air"]}),T(n,[...pt,...be,...Ae])&&t.push({id:"standby",backendGroups:["standby"]}),ui(n)&&t.push({id:"two_sensor",backendGroups:["two_sensor"]}),t}function $e(n,t){let e=t?.trim();return e==="automatic"?!0:n==="humidity"?e==="humidity_control":e==="co2_control"}function he(n,t,e={},i={}){if(!n.found||!n.available||n.gateway_connected===!1||!n.can_manage||!mt(t))return!1;if(n.external_input_settings.some(a=>a.key===t.key))return n.external_input_enabled&&Fe(t,i)!==null;if(x(n.device_settings,t.key)!==void 0){if(!t.synced&&Fe(t,i)===null)return!1}else if(!n.control_settings_available)return!1;for(let a of di)if(t.key===a.minKey||t.key===a.maxKey){let r=t.key===a.minKey?a.maxKey:a.minKey,o=S(n,r);return o!==void 0&&P(o,e,i)!==null}return!0}function ke(n,t,e={}){return!n.found||!n.available||n.gateway_connected===!1||!n.can_manage||!ht(t)?!1:t.synced||gt(t,e)!==null}function P(n,t,e={}){return mt(n)&&Object.hasOwn(t,n.key)?X(x(t,n.key)):Fe(n,e)}function J(n,t,e={}){return ht(n)&&Object.hasOwn(t,n.key)?rt(x(t,n.key)):gt(n,e)}function pi(n,t,e){let i=_t(n.step),s=n.min_value,a=Math.max(s,n.max_value),o=((X(t)??s)-s)/i,l=1e-9,u=e>0?Math.floor(o+l)+1:Math.ceil(o-l)-1;return ci(ce(s+u*i,s,a),i)}function oe(n,t){if(!Number.isFinite(t))return t;let e=_t(n.step),i=Math.round((t-n.min_value)/e)*e+n.min_value;return ci(i,e)}function yt(n,t,e){let i=new Map;if(!n.can_manage)return i;for(let s of me(n)){if(!mt(s)||!Object.hasOwn(t,s.key))continue;let a=x(t,s.key);typeof a=="number"&&a!==Fe(s,e)&&i.set(s.key,{field:s,value:a})}return i}function _i(n,t,e){let i=new Map;if(!n.can_manage)return i;for(let s of _e(n)){if(!ht(s)||!Object.hasOwn(t,s.key))continue;let a=x(t,s.key);typeof a=="boolean"&&a!==gt(s,e)&&i.set(s.key,{field:s,value:a})}return i}function Ne(n,t,e={}){let i=yt(n,t,e),s=_i(n,t,e);return[...i.keys(),...s.keys()]}function ft(n,t,e={}){let i=[],s=yt(n,t,e);for(let{field:a,value:r}of s.values())(!Number.isFinite(r)||r<a.min_value||r>a.max_value)&&i.push({kind:"out_of_range",fieldKey:a.key,min:a.min_value,max:a.max_value,unit:a.unit});for(let a of di){if(!s.has(a.minKey)&&!s.has(a.maxKey))continue;let r=S(n,a.minKey),o=S(n,a.maxKey);if(!r||!o)continue;let l=P(r,t,e),u=P(o,t,e);l!==null&&u!==null&&l>u&&i.push({kind:"min_exceeds_max",curve:a.curve,min:l,max:u,unit:a.unit})}return i}function mi(n,t,e={}){if(!n.found||!n.available||n.gateway_connected===!1||!n.can_manage)return[];let i=yt(n,t,e),s=_i(n,t,e);if(i.size===0&&s.size===0)return[];if(ft(n,t,e).length>0)return[];let a=[];for(let[r,o]of i)he(n,o.field,t,e)&&a.push({key:r,entity_id:o.field.entity_id,value:ue(o.value)});for(let[r,o]of s)ke(n,o.field,e)&&a.push({key:r,entity_id:o.field.entity_id,value:o.value});return a}function hi(n){let t={};for(let e of n)W(t,e.key,e.value);return t}function vt(n,t){let e=X(n);return e===null||!Number.isFinite(t)||t<=0?null:ue(Math.round(ce(e,0,100)/100*t))}function gi(n,t,e,i,s,a=si,r=st){let o=x(oi,n)??oi.humidity,l=Math.max(Di,Math.round(Number.isFinite(a)?a:si)),u=Math.max(st,Math.round(Number.isFinite(r)?r:st)),p=l<300?44:ai,c=l<300?50:ai,m=l-p-c,y=u-Ve-ri,f=o.xDomainMax-o.xDomainMin,b=X(t)??o.defaultStart,h=ce(X(e)??20,0,100),g=ce(X(i)??80,h,100),v=H=>p+(ce(H,o.xDomainMin,o.xDomainMax)-o.xDomainMin)/f*m,w=H=>Ve+(1-ce(H,0,100)/100)*y,E=Math.max(b,Math.min(o.xDomainMax-o.rampMargin,b+o.rampWidth)),U=p,C=v(b),D=l-c,A=v(E),R=Math.min(D,Math.max(C+Ki,A)),G=R===A?E:Math.max(b,o.xDomainMin+(R-p)/m*f),M=w(h),O=w(g),j=Ve+y,K=`M${U.toFixed(1)},${M.toFixed(1)} L${C.toFixed(1)},${M.toFixed(1)} L${R.toFixed(1)},${O.toFixed(1)} L${D.toFixed(1)},${O.toFixed(1)}`,I=`${K} L${D.toFixed(1)},${j.toFixed(1)} L${U.toFixed(1)},${j.toFixed(1)} Z`,k=null,Y=null,Q=!1,ge=X(s);if(ge!==null){k=v(ge);let H=h;if(ge>b){if(Q=!0,k>=R)H=g;else if(k>C){let qe=(k-C)/(R-C);H=h+qe*(g-h)}}Y=w(H)}return{width:l,height:u,padLeft:p,padRight:c,padTop:Ve,padBottom:ri,xDomainMin:o.xDomainMin,xDomainMax:o.xDomainMax,rampEndVal:G,loPct:h,hiPct:g,xStart:C,xRampEnd:R,yMin:M,yMax:O,linePath:K,areaPath:I,liveX:k,liveY:Y,liveActive:Q}}var Fi={keypad:"section_keypad_intensive",programs:"section_app_programs",cross_air:"section_cross_air",standby:"section_standby",two_sensor:"subgroup_two_sensor_voc"};function Ai(n,t){return n==="standby"&&xe(t)?"section_standby_leds":x(Fi,n)??"section_keypad_intensive"}function yi(n){let{data:t,copyOpen:e,copying:i,cancelling:s,hasUnsavedChanges:a,copyTargets:r,copyGroupIds:o,copyDone:l,copyTotal:u,effectiveAvailable:p,t:c,common:m}=n;if(!e||!t.can_manage||t.copy_targets.length===0)return d;let y=we(t),f=t.copy_targets.filter(g=>g.available).map(g=>g.key),b=f.filter(g=>r.has(g)).length,h=!a&&b>0&&(y.length===0||y.some(g=>o.has(g.id)));return _`
    <div id=${n.panelId} class="us-copy-panel" role="region" aria-label=${c("copy_panel_title")}>
      <div class="us-copy-head">
        <span class="us-copy-title">${c("copy_panel_title")}</span>
        <button
          type="button"
          class="mv-icon-btn us-copy-close"
          aria-label=${m("close")}
          title=${m("close")}
          ?disabled=${i}
          @click=${n.onClose}
        >
          <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
        </button>
      </div>

      ${a&&!i?q({severity:"warning",icon:"mdi:content-save-alert-outline",title:c("copy_unsaved_warning")}):d}

      <div class="us-copy-subhead">
        <span>${c("copy_select_targets")}</span>
        <button
          type="button"
          class="mv-chip us-copy-chip"
          ?disabled=${i||f.length===0}
          @click=${n.onToggleSelectAll}
        >
          ${c("copy_select_all")}
        </button>
      </div>

      <div class="us-copy-chips">
        ${t.copy_targets.map(g=>{let v=r.has(g.key),w=!!g.profile_label&&!!t.profile_label&&g.profile_label!==t.profile_label;return _`
            <button
              type="button"
              class="mv-chip us-copy-chip ${v?"is-active":""}"
              data-copy-target=${g.key}
              aria-pressed=${v?"true":"false"}
              title=${w?g.profile_label:d}
              ?disabled=${i||!g.available}
              @click=${()=>n.onToggleTarget(g.key)}
            >
              ${v?_`<ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>`:d}
              <span>${g.name}</span>
              ${w?_`<span class="us-copy-profile">${g.profile_label}</span>`:d}
            </button>
          `})}
      </div>

      ${y.length>0?_`
              <div class="us-copy-chips">
                ${y.map(g=>{let v=o.has(g.id),w=Ai(g.id,t);return _`
                    <button
                      type="button"
                      class="mv-chip us-copy-chip ${v?"is-active":""}"
                      data-copy-group=${g.id}
                      aria-pressed=${v?"true":"false"}
                      ?disabled=${i}
                      @click=${()=>n.onToggleGroup(g.id)}
                    >
                      ${v?_`<ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>`:d}
                      <span>${c(w)}</span>
                    </button>
                  `})}
              </div>
            `:d}

      ${t.supports_humidity_control||t.supports_co2_control?_`<p class="us-copy-note">${c("copy_sensor_curves_note")}</p>`:d}

      <div class="us-copy-foot">
        <span class="us-copy-progress" role="status" aria-live="polite">
          ${i?c("copy_progress",{done:l,total:u}):""}
        </span>
        <span class="mv-confirm-actions">
          ${i?_`
                  <button
                    type="button"
                    class="mv-btn-secondary"
                    data-copy-cancel
                    ?disabled=${s}
                    @click=${n.onCancelCopy}
                  >
                    ${s?m("cancelling"):c("copy_cancel_btn")}
                  </button>
                `:_`
                  <button
                    type="button"
                    class="mv-btn-primary"
                    data-copy-apply
                    ?disabled=${!p||!h}
                    @click=${n.onRunCopy}
                  >
                    <ha-icon icon="mdi:content-copy" aria-hidden="true"></ha-icon>
                    <span>
                      ${c(b===1?"copy_apply_btn_one":"copy_apply_btn",{count:b})}
                    </span>
                  </button>
                `}
        </span>
      </div>
    </div>
  `}var We=class{constructor(t){this._drafts={};this._editingRaw={};this._invalidRawKeys=new Set;this._submitAttempted=!1;this._editingPreDraft=new Map;this._sliderPreDrag=new Map;this._host=t,t.addController(this)}get drafts(){return this._drafts}get editingRaw(){return this._editingRaw}get invalidRawKeys(){return this._invalidRawKeys}hostDisconnected(){this.clearTransientEditing()}clearTransientEditing(){let t=Object.keys(this._editingRaw).length>0||this._invalidRawKeys.size>0||this._submitAttempted;this._editingRaw={},this._invalidRawKeys=new Set,this._submitAttempted=!1,this._editingPreDraft.clear(),this._sliderPreDrag.clear(),t&&this._host.requestUpdate()}discardAll(){this._drafts={},this._editingRaw={},this._invalidRawKeys=new Set,this._submitAttempted=!1,this._editingPreDraft.clear(),this._sliderPreDrag.clear(),this._host.requestUpdate()}removeDraftKeys(t){let e={...this._drafts},i=!1;for(let s of t)Object.hasOwn(e,s)&&(delete e[s],i=!0);this._submitAttempted=!1,i&&(this._drafts=e,this._host.requestUpdate())}markSubmitAttempted(){this._submitAttempted||(this._submitAttempted=!0,this._host.requestUpdate())}hasIncompleteRawEdit(){for(let t of Object.values(this._editingRaw)){let e=t.trim();if(e==="."||e===",")return!0}return!1}hasUnsavedChanges(t,e){return this._invalidRawKeys.size>0||this.hasIncompleteRawEdit()?!0:t?.found?Ne(t,this._drafts,e).length>0:!1}dirtyKeys(t,e){return Ne(t,this._drafts,e)}dirtySections(t,e){let i=new Set(Ne(t,this._drafts,e));for(let a of this._invalidRawKeys)i.add(a);for(let a of Object.keys(this._editingRaw)){let r=x(this._editingRaw,a)?.trim();(r==="."||r===",")&&i.add(a)}if(i.size===0)return[];let s=[];for(let a of Se(t))Le(t,a).some(r=>i.has(r))&&s.push(a);return s}computeValidation(t,e){let i=ft(t,this._drafts,e),s=[...i],a=new Set;for(let o of i)o.kind==="out_of_range"&&a.add(o.fieldKey);if(t.can_manage)for(let o of this._invalidRawKeys){if(a.has(o))continue;let l=S(t,o);l?.enabled&&s.push({kind:"out_of_range",fieldKey:l.key,min:l.min_value,max:l.max_value,unit:l.unit})}if(this._submitAttempted)return{strictIssues:s,visibleIssues:s};let r=s.filter(o=>{if(o.kind!=="out_of_range"||this._invalidRawKeys.has(o.fieldKey)||!Object.hasOwn(this._editingRaw,o.fieldKey))return!0;let l=x(this._drafts,o.fieldKey);return!(typeof l=="number"&&l>=0&&l<o.min)});return{strictIssues:s,visibleIssues:r}}step(t,e,i){this._clearEditingKey(t.key);let s=P(t,this._drafts,i),a=pi(t,s,e);this.setDraftValue(t.key,t.value,a,i)}applyQuickChip(t,e,i){this._clearEditingKey(t.key),this.setDraftValue(t.key,t.value,oe(t,e),i)}sliderPreview(t,e,i){this._sliderPreDrag.has(t.key)||this._sliderPreDrag.set(t.key,Object.hasOwn(this._drafts,t.key)?x(this._drafts,t.key):void 0);let s=oe(t,e);this.setDraftValue(t.key,t.value,s,i)}sliderCommit(t,e,i){this._sliderPreDrag.delete(t.key);let s=oe(t,e);this.setDraftValue(t.key,t.value,s,i)}sliderCancel(t){if(!this._sliderPreDrag.has(t.key))return;let e=this._sliderPreDrag.get(t.key);this._sliderPreDrag.delete(t.key);let i={...this._drafts};e===void 0?delete i[t.key]:W(i,t.key,e),this._drafts=i,this._host.requestUpdate()}toggleSwitch(t,e){let s=!(J(t,this._drafts,e)??!1);if(this.setDraftValue(t.key,t.value,s,e),t.key==="two_sensor_voc_enabled"&&!s){let a={...this._drafts},r=!1;for(let o of Me)this._clearEditingKey(o),this._sliderPreDrag.delete(o),Object.hasOwn(a,o)&&(delete a[o],r=!0);r&&(this._drafts=a,this._host.requestUpdate())}}handleNumberTyping(t,e,i){Object.hasOwn(this._editingRaw,t.key)||this._editingPreDraft.set(t.key,Object.hasOwn(this._drafts,t.key)?x(this._drafts,t.key):void 0);let s=e.value,a={...this._editingRaw};W(a,t.key,s),this._editingRaw=a;let r=s.trim();if(!!e.validity?.badInput){this._setInvalidRawKey(t.key,!0),this._host.requestUpdate();return}if(r===""){this._setInvalidRawKey(t.key,!1),this._restorePreEditDraft(t.key),this._host.requestUpdate();return}if(pe(t)&&(r==="."||r===",")){this._setInvalidRawKey(t.key,!1),this._restorePreEditDraft(t.key),this._host.requestUpdate();return}let l=Oe(r);if(l===null){this._setInvalidRawKey(t.key,!0),this._host.requestUpdate();return}this._setInvalidRawKey(t.key,!1);let u=l<t.min_value||l>t.max_value?l:oe(t,l);this.setDraftValue(t.key,t.value,u,i)}revertNumberEscape(t,e,i,s){if(!Object.hasOwn(this._editingRaw,t.key))return!1;this._restorePreEditDraft(t.key),this._clearEditingKey(t.key);let a=P(t,this._drafts,i);return e.value=s(t,a),this._host.requestUpdate(),!0}commitNumberInput(t,e,i,s){let a=e.value,o=!!e.validity?.badInput?null:Oe(a);if(o===null){this._restorePreEditDraft(t.key),this._clearEditingKey(t.key);let p=P(t,this._drafts,i);e.value=s(t,p),this._host.requestUpdate();return}this._clearEditingKey(t.key);let l=oe(t,o);this.setDraftValue(t.key,t.value,l,i);let u=s(t,l);e.value!==u&&(e.value=u)}flushPendingRaw(t,e){let i=Object.entries(this._editingRaw);if(i.length===0)return;let s=new Set(this._invalidRawKeys);this._editingRaw={},this._invalidRawKeys=new Set,this._editingPreDraft.clear();for(let[a,r]of i){if(s.has(a))continue;let o=S(t,a);if(!o?.enabled)continue;let l=Oe(r);l!==null&&this.setDraftValue(o.key,o.value,oe(o,l),e)}this._host.requestUpdate()}setDraftValue(t,e,i,s){let a={...this._drafts},r=Object.hasOwn(s,t)?x(s,t):e;i===r?delete a[t]:W(a,t,i),this._drafts=a,this._host.requestUpdate()}_clearEditingKey(t){if(this._editingPreDraft.delete(t),this._invalidRawKeys.has(t)){let i=new Set(this._invalidRawKeys);i.delete(t),this._invalidRawKeys=i}if(!Object.hasOwn(this._editingRaw,t))return;let e={...this._editingRaw};delete e[t],this._editingRaw=e}_setInvalidRawKey(t,e){if(this._invalidRawKeys.has(t)===e)return;let i=new Set(this._invalidRawKeys);e?i.add(t):i.delete(t),this._invalidRawKeys=i}_restorePreEditDraft(t){if(!this._editingPreDraft.has(t))return;let e=this._editingPreDraft.get(t),i={...this._drafts};e===void 0?delete i[t]:W(i,t,e),this._drafts=i}};var Mi=[0,50,100],Oi=16,bt=8,xt=8,St=4.2,fi=3.4,Li=4.8,Ni=9.5,vi=3.5,ze="var(--mv-surface-card, var(--ha-card-background, #fff))",Wi=0;function zi(n,t){let e=n.trim().replace(/[^A-Za-z0-9_-]+/g,"-").replace(/^-+|-+$/g,"");return e?/^[A-Za-z_]/.test(e)?e:`us-${e}`:`us-curve-${t}-${++Wi}`}function bi(n,t,e){return typeof n!="number"||!Number.isFinite(n)?null:Math.max(t,Math.min(e,n))}function Ge(n,t,e,i){if(n==="co2"){let s=$(t,e);return s==="\u2014"?"\u2014":i?`${s}\xA0ppm`:s}return z(t,0,e)}function Be(n,t=!1){let e=t?1.08:1,i=0;for(let s of n)s===" "||s==="\xA0"||s==="\u202F"?i+=3.5:s===","||s==="."?i+=3.8:s==="%"||s==="m"||s==="\u2014"?i+=10.6:i+=7.5;return i*e}function Gi(n,t,e,i){let s=Be(t,!0),a=s/2;if(s>=i-e){let r=(e+i)/2;return{x:r,anchor:"middle",left:r-a,right:r+a}}return n-a<e?{x:e,anchor:"start",left:e,right:e+s}:n+a>i?{x:i,anchor:"end",left:i-s,right:i}:{x:n,anchor:"middle",left:n-a,right:n+a}}function xi(n){let{kind:t,geom:e,startVal:i,accent:s,gradId:a,liveStroke:r,ariaLabel:o,lang:l}=n,u=e.padLeft,p=e.width-e.padRight,c=e.padTop,m=e.height-e.padBottom,y=m-c,f=(e.height-4).toFixed(1),b=zi(a,t),h=o.trim(),g=`color-mix(in srgb, ${s} 78%, var(--primary-text-color, #212121))`,v=`color-mix(in srgb, ${r} 64%, var(--primary-text-color, #212121))`,w=Math.max(u,Math.min(p,e.xStart)),E=Math.max(u,Math.min(p,e.xRampEnd)),U=Math.max(c,Math.min(m,e.yMax)),C=Math.max(c,Math.min(m,e.yMin)),D=Math.hypot(E-w,U-C)>=10,A=Ge(t,i,l,!0),R=Ge(t,e.xDomainMin,l,!1),G=Ge(t,e.xDomainMax,l,!0),M=Ge(t,e.xDomainMax,l,!1),O=Gi(w,A,u,p),K=u+Be(R)+bt<=O.left,I=p-Be(G),k=O.right+bt<=I,Y=p-Be(M),Q=t==="co2"&&!K&&!k&&O.right+bt<=Y,ge=Q?M:G,H=k||Q,qe=Math.abs(C-U)>=Oi,Z=bi(e.liveX,u,p),Xe=bi(e.liveY,c,m);return _`
    <svg
      class="us-curve-svg"
      viewBox="0 0 ${e.width} ${e.height}"
      direction="ltr"
      role=${h?"img":d}
      aria-label=${h||d}
      aria-hidden=${h?d:"true"}
    >
      <defs>
        <linearGradient id=${b} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color=${s} stop-opacity="0.28" />
          <stop offset="100%" stop-color=${s} stop-opacity="0.02" />
        </linearGradient>
      </defs>

      <g aria-hidden="true">
        ${Mi.map(Qe=>{let Ze=c+(1-Qe/100)*y,kt=Qe===0;return ee`
            <line
              x1=${u}
              x2=${p}
              y1=${Ze.toFixed(1)}
              y2=${Ze.toFixed(1)}
              stroke="var(--mv-divider, var(--divider-color, rgba(127, 127, 127, 0.24)))"
              stroke-width="1"
              stroke-dasharray=${kt?d:"3 4"}
              opacity=${kt?"0.8":"0.6"}
            />
            <text
              class="us-svg-label"
              x=${(u-xt).toFixed(1)}
              y=${(Ze+St).toFixed(1)}
              text-anchor="end"
            >
              ${z(Qe,0,l)}
            </text>
          `})}

        <path d=${e.areaPath} fill=${`url(#${b})`} />

        <line
          x1=${u}
          x2=${p}
          y1=${U.toFixed(1)}
          y2=${U.toFixed(1)}
          stroke=${g}
          stroke-width="1"
          stroke-dasharray="2 3"
          opacity="0.5"
        />
        <text
          class="us-svg-level"
          x=${(p+xt).toFixed(1)}
          y=${(U+St).toFixed(1)}
          text-anchor="start"
        >
          ${z(Math.round(e.hiPct),0,l)}
        </text>
        ${qe?ee`
                <line
                  x1=${u}
                  x2=${p}
                  y1=${C.toFixed(1)}
                  y2=${C.toFixed(1)}
                  stroke=${g}
                  stroke-width="1"
                  stroke-dasharray="2 3"
                  opacity="0.4"
                />
                <text
                  class="us-svg-level"
                  x=${(p+xt).toFixed(1)}
                  y=${(C+St).toFixed(1)}
                  text-anchor="start"
                >
                  ${z(Math.round(e.loPct),0,l)}
                </text>
              `:d}

        <line
          x1=${w.toFixed(1)}
          x2=${w.toFixed(1)}
          y1=${c}
          y2=${m}
          stroke=${g}
          stroke-width="1.2"
          stroke-dasharray="3 3"
          opacity="0.75"
        />

        <path
          d=${e.linePath}
          fill="none"
          stroke=${g}
          stroke-width="2.5"
          stroke-linejoin="round"
          stroke-linecap="round"
        />

        <circle
          cx=${w.toFixed(1)}
          cy=${C.toFixed(1)}
          r=${fi}
          fill=${g}
          stroke=${ze}
          stroke-width="1.6"
        />
        ${D?ee`
                <circle
                  cx=${E.toFixed(1)}
                  cy=${U.toFixed(1)}
                  r=${fi}
                  fill=${g}
                  stroke=${ze}
                  stroke-width="1.6"
                />
              `:d}

        ${K?ee`
                <text
                  class="us-svg-label"
                  x=${u}
                  y=${f}
                  text-anchor="start"
                >
                  ${R}
                </text>
              `:d}

        <text
          class="us-svg-trigger"
          x=${O.x.toFixed(1)}
          y=${f}
          text-anchor=${O.anchor}
        >
          ${A}
        </text>

        ${H?ee`
                <text
                  class="us-svg-label"
                  x=${p}
                  y=${f}
                  text-anchor="end"
                >
                  ${ge}
                </text>
              `:d}

        ${Z!==null&&Xe!==null?ee`
                <line
                  x1=${Z.toFixed(1)}
                  x2=${Z.toFixed(1)}
                  y1=${c}
                  y2=${m}
                  stroke=${v}
                  stroke-width="1.5"
                  opacity="0.85"
                />
                <polygon
                  points=${`${(Z-vi).toFixed(1)},${(c-4).toFixed(1)} ${(Z+vi).toFixed(1)},${(c-4).toFixed(1)} ${Z.toFixed(1)},${(c+1).toFixed(1)}`}
                  fill=${v}
                  stroke=${ze}
                  stroke-width="0.9"
                  stroke-linejoin="round"
                />
                <circle
                  cx=${Z.toFixed(1)}
                  cy=${Xe.toFixed(1)}
                  r=${Ni}
                  fill=${v}
                  opacity="0.2"
                />
                <circle
                  data-live-marker
                  cx=${Z.toFixed(1)}
                  cy=${Xe.toFixed(1)}
                  r=${Li}
                  fill=${v}
                  stroke=${ze}
                  stroke-width="2"
                />
              `:d}
      </g>
    </svg>
  `}var Bi=8,Ce={tone:"supply",icon:"mdi:home-import-outline",iconToneClass:"us-tone-supply"},je={tone:"extract",icon:"mdi:home-export-outline",iconToneClass:"us-tone-extract"},ji={confirmed:{icon:"mdi:check-circle-outline",toneClass:"is-confirmed"},pending:{icon:"mdi:progress-clock",toneClass:"is-pending"},mismatch:{icon:"mdi:alert-outline",toneClass:"is-warn"},unconfirmed:{icon:"mdi:clock-alert-outline",toneClass:"is-warn"},unverifiable:{icon:"mdi:information-outline",toneClass:"is-pending"},failed:{icon:"mdi:alert-circle-outline",toneClass:"is-error"}},Yi={keypad:"mdi:dialpad",programs:"mdi:calendar-clock",cross_air:"mdi:swap-horizontal",standby:"mdi:volume-low",sensors:"mdi:tune-vertical",external_input:"mdi:electric-switch"},Hi={keypad:"section_keypad_intensive",programs:"section_app_programs",cross_air:"section_cross_air",standby:"section_standby",sensors:"section_sensor_curves",external_input:"section_external_input"},qi={keypad_enabled:"field_keypad_enabled_desc",standby_close_flaps:"field_standby_close_flaps_desc",filter_buzzer_enabled:"field_filter_buzzer_enabled_desc",two_sensor_voc_enabled:"field_two_sensor_voc_enabled_desc"},Xi=new Set(["humidity_min_level","humidity_max_level","co2_min_level","co2_max_level","external_input_level"]);function Re(n,t,e,i){if(!t||t==="superseded")return d;let s=x(ji,t);if(!s)return d;let a=n.common(t),r=B(e);if((t==="confirmed"||t==="pending")&&!r)return _`
      <span
        class="us-write-tag ${s.toneClass}"
        role="img"
        aria-label=${`${i}: ${a}`}
        title=${a}
      >
        <ha-icon icon=${s.icon} aria-hidden="true"></ha-icon>
      </span>
    `;let o=r?`${a}: ${r}`:a;return _`
    <mv-tooltip
      class="us-write-tip ${s.toneClass}"
      .text=${o}
      .label=${`${i}: ${a}`}
    >
      <ha-icon icon=${s.icon} aria-hidden="true"></ha-icon>
    </mv-tooltip>
  `}function Si(n,t){return _`
    <a
      class="mv-btn-secondary"
      href=${n}
      @click=${e=>nt(e,n)}
    >
      <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
      <span>${t("open_device_settings")}</span>
    </a>
  `}function Qi(n,t,e){let{lang:i}=n;return t.key==="mode_led_on_time"||t.key==="status_led_on_time"?e===0?n.t("chip_off"):n.t("chip_seconds",{value:$(e,i)}):t.key==="night_ventilation_duration"&&e>=60&&e%60===0?n.t("chip_hours",{value:$(e/60,i)}):t.unit==="min"?n.t("chip_minutes",{value:$(e,i)}):$(e,i)}function $i(n,t,e,i={}){let{data:s,applied:a,dirtyKeySet:r,invalidKeys:o}=e,{lang:l}=n,u=P(t,n.drafts,a),p=r.has(t.key),c=o.has(t.key),m=n.fieldLabel(t.key),y=n.scopedFieldLabel(t.key),b=!he(s,t,n.drafts,a)||!!i.extraDisabled||n.saving,h=i.showApproxAirflow||i.inlineApproxAirflow||Xi.has(t.key)?vt(u,s.max_airflow):null,g=!!i.inlineApproxAirflow&&u!==null&&h!==null,v=h!==null&&!g,w=n.displayUnit(t.unit,l),E=u!==null?n.formatValueWithUnit(u,t.unit):n.common("unsynced"),U=g?`${E} \xB7 ${n.t("level_m3h_hint",{m3h:$(h,l)})}`:E,C=t.write_status==="confirmed",D=C&&n.isConfirmedVisible(t.key)?Re(n,t.write_status,t.write_status_detail,y):d,A=t.write_status&&!C?Re(n,t.write_status,t.write_status_detail,y):d;return _`
    <div
      class="us-field us-field-slider ${p?"is-dirty":""} ${c?"is-invalid":""} ${i.extraDisabled?"is-disabled":""} ${g?"has-inline-approx":""}"
      data-field-key=${t.key}
    >
      <div class="us-field-copy">
        <span class="us-field-label-wrap">
          ${i.icon?_`<ha-icon
                  class=${i.iconToneClass??d}
                  icon=${i.icon}
                  aria-hidden="true"
                ></ha-icon>`:d}
          <span class="us-field-label" title=${m}>${m}</span>
          ${p?_`<span class="us-dirty-dot" aria-hidden="true"></span>`:d}
          ${D}
        </span>
        ${v||A!==d?_`
                <div class="us-field-foot">
                  ${v?_`<span class="us-m3h-hint">
                          ${n.t("level_m3h_hint",{m3h:$(h,l)})}
                        </span>`:d}
                  ${A}
                </div>
              `:d}
      </div>

      <div class="us-field-control">
        <div class="us-slider-row">
          <button
            type="button"
            class="us-step-btn"
            aria-label=${n.t("decrease_value",{field:y})}
            ?disabled=${b||u!==null&&u<=t.min_value}
            @click=${()=>n.onStep(t,-1)}
          >
            <ha-icon icon="mdi:minus" aria-hidden="true"></ha-icon>
          </button>
          <mv-airflow-slider
            class="us-slider"
            .value=${u??t.min_value}
            .min=${t.min_value}
            .max=${t.max_value}
            .step=${t.step}
            .tone=${i.tone??"balanced"}
            .label=${y}
            .unitLabel=${w}
            .language=${l}
            ?disabled=${b}
            ?invalid=${c}
            @airflow-preview=${R=>n.onSliderPreview(t,R)}
            @airflow-commit=${R=>n.onSliderCommit(t,R)}
            @airflow-cancel=${()=>n.onSliderCancel(t)}
          ></mv-airflow-slider>
          <button
            type="button"
            class="us-step-btn"
            aria-label=${n.t("increase_value",{field:y})}
            ?disabled=${b||u!==null&&u>=t.max_value}
            @click=${()=>n.onStep(t,1)}
          >
            <ha-icon icon="mdi:plus" aria-hidden="true"></ha-icon>
          </button>
        </div>
        <span class="us-value-wrap">
          <span class="us-value-text ${c?"is-invalid":p?"is-dirty":""}">
            ${U}
          </span>
        </span>
      </div>
    </div>
  `}function Zi(n,t,e,i={}){let{data:s,applied:a,dirtyKeySet:r,invalidKeys:o,alertId:l}=e,{lang:u}=n,p=pe(t),c=P(t,n.drafts,a),m=Object.hasOwn(n.editingRaw,t.key)?x(n.editingRaw,t.key)??"":n.formatInputValue(t,c),y=r.has(t.key),f=o.has(t.key),b=n.fieldLabel(t.key),h=n.scopedFieldLabel(t.key),v=!he(s,t,n.drafts,a)||!!i.extraDisabled||n.saving,w=n.displayUnit(t.unit,u),E=w==="%"&&!ye(u)?"":"\xA0",U=p?F(t.min_value,1,u):$(t.min_value,u),C=p?F(t.max_value,1,u):$(t.max_value,u),D=`${U}\u2013${C}${E}${w}`,A=Math.min(Bi,Math.max(2,m.length))+.8,R=`${n.uid}-foot-${Pe(t.key)}`,G=f?`${R} ${l}`:R,M=t.write_status==="confirmed",O=M&&n.isConfirmedVisible(t.key)?Re(n,t.write_status,t.write_status_detail,h):d,j=t.write_status&&!M?Re(n,t.write_status,t.write_status_detail,h):d,K=n.imperialTemp&&t.unit==="\xB0C"&&c!==null?` (${F(Ee(c,"\xB0F"),1,u)}\xA0\xB0F)`:"";return _`
    <div
      class="us-field us-field-stepper ${y?"is-dirty":""} ${f?"is-invalid":""} ${i.extraDisabled?"is-disabled":""}"
      role="group"
      aria-label=${h}
      data-field-key=${t.key}
    >
      <div class="us-field-copy">
        <span class="us-field-label-wrap">
          <span class="us-field-label" title=${b}>${b}</span>
          ${y?_`<span class="us-dirty-dot" aria-hidden="true"></span>`:d}
          ${O}
        </span>
        <div class="us-field-foot">
          <span id=${R}
            >${c===null&&!t.synced?n.common("unsynced"):D}${K?_`<span class="us-imperial-hint">${K}</span>`:d}</span
          >
          ${j}
        </div>
      </div>

      <div class="us-field-control">
        ${i.quickChips&&i.quickChips.length>0?_`
                <span class="us-quick-chips">
                  ${i.quickChips.map(I=>_`
                      <button
                        type="button"
                        class="mv-chip us-quick-chip ${c===I?"is-active":""}"
                        data-chip-value=${I}
                        ?disabled=${v}
                        @click=${()=>n.onQuickChip(t,I)}
                      >
                        ${Qi(n,t,I)}
                      </button>
                    `)}
                </span>
              `:d}
        <div class="us-stepper">
          <button
            type="button"
            class="us-step-btn"
            aria-label=${n.t("decrease_value",{field:h})}
            ?disabled=${v||c!==null&&c<=t.min_value}
            @click=${()=>n.onStep(t,-1)}
          >
            <ha-icon icon="mdi:minus" aria-hidden="true"></ha-icon>
          </button>
          <label class="us-num-wrap" title=${D}>
            <span class="us-num-inner">
              <input
                type=${p?"text":"number"}
                inputmode=${p?"decimal":"numeric"}
                dir="ltr"
                class="us-num-input"
                aria-label=${h}
                aria-invalid=${f?"true":d}
                aria-describedby=${G}
                min=${p?d:t.min_value}
                max=${p?d:t.max_value}
                step=${p?d:t.step}
                style=${`width: ${A}ch`}
                .value=${Et(m)}
                placeholder="—"
                ?disabled=${v}
                @input=${I=>n.onNumberTyping(t,I)}
                @keydown=${I=>n.onNumberKeyDown(t,I)}
                @blur=${I=>n.onNumberBlur(t,I)}
                @change=${I=>n.onNumberInput(t,I)}
              />
              <span class="us-num-unit" aria-hidden="true">${w}</span>
            </span>
          </label>
          <button
            type="button"
            class="us-step-btn"
            aria-label=${n.t("increase_value",{field:h})}
            ?disabled=${v||c!==null&&c>=t.max_value}
            @click=${()=>n.onStep(t,1)}
          >
            <ha-icon icon="mdi:plus" aria-hidden="true"></ha-icon>
          </button>
        </div>
      </div>
    </div>
  `}function $t(n,t,e){let{data:i,applied:s,dirtyKeySet:a}=e,r=J(t,n.drafts,s),o=a.has(t.key),l=n.fieldLabel(t.key),u=x(qi,t.key),p=u?n.t(u):"",m=!ke(i,t,s)||n.saving,y=`${n.uid}-sw-lbl-${Pe(t.key)}`,f=`${n.uid}-sw-desc-${Pe(t.key)}`,b=t.write_status!=="confirmed"||n.isConfirmedVisible(t.key);return _`
    <div class="us-switch-row" data-field-key=${t.key}>
      <div class="us-switch-copy">
        <span class="us-switch-label-row">
          <span id=${y}>${l}</span>
          ${o?_`<span class="us-dirty-dot" aria-hidden="true"></span>`:d}
          ${b?Re(n,t.write_status,t.write_status_detail,l):d}
        </span>
        ${p?_`<span id=${f} class="us-switch-desc">${p}</span>`:d}
      </div>
      <button
        type="button"
        role="switch"
        class="mv-switch"
        aria-checked=${r===!0?"true":"false"}
        aria-labelledby=${y}
        aria-describedby=${p?f:d}
        ?disabled=${m}
        @click=${()=>n.onSwitchToggle(t)}
      >
        <span class="mv-switch-thumb" aria-hidden="true"></span>
      </button>
    </div>
  `}function wt(n,t,e){if(n.effectiveAvailable&&e.operation_mode===t)return _`<span class="mv-chip is-compact is-ok">${n.t("program_active_badge")}</span>`;if(!B(x(e.entities,"operation_mode"))||!e.available_programs.includes(t))return d;let a=n.startingProgram===t;return _`
    <button
      type="button"
      class="mv-chip us-prog-start-btn"
      data-start-program=${t}
      aria-busy=${a?"true":d}
      ?disabled=${!n.effectiveAvailable||!!n.startingProgram}
      @click=${()=>n.onStartProgram(t)}
    >
      <ha-icon icon="mdi:play" aria-hidden="true"></ha-icon>
      <span>${n.t("program_start_btn")}</span>
    </button>
  `}function V(n,t,e,i){let s=S(t.data,e);return s?$i(n,s,t,i):d}function L(n,t,e,i){let s=S(t.data,e);return s?Zi(n,s,t,i):d}function Ji(n,t,e){let i=N(t.data,e);return i?$t(n,i,t):d}function en(n,t){return n==="standby"&&xe(t)?"section_standby_leds":Hi[n]}function tn(n,t){let e=ve.map(r=>S(t.data,r)).filter(r=>r!==void 0),i=S(t.data,"intensive_airflow")||S(t.data,"intensive_duration"),s=S(t.data,"keypad_key4_supply_airflow")||S(t.data,"keypad_key4_extract_airflow"),a=Ji(n,t,"keypad_enabled");return _`
    ${e.length>0?_`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${n.t("subgroup_keypad_presets")}</span>
              </div>
              <div class="us-grid-3">
                ${e.map(r=>$i(n,r,t))}
              </div>
            </div>
          `:d}
    ${s?_`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${n.t("subgroup_keypad_key4")}</span>
              </div>
              <div class="us-grid-2">
                ${V(n,t,"keypad_key4_supply_airflow",Ce)}
                ${V(n,t,"keypad_key4_extract_airflow",je)}
              </div>
            </div>
          `:d}
    ${i?_`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">
                  <ha-icon class="us-tone-intensive" icon="mdi:lightning-bolt" aria-hidden="true"></ha-icon>
                  <span>${n.t(s?"subgroup_intensive_key5":"subgroup_intensive")}</span>
                </span>
              </div>
              <div class="us-grid-2">
                ${V(n,t,"intensive_airflow",{tone:"intensive"})}
                ${L(n,t,"intensive_duration",{quickChips:[15,30,60]})}
              </div>
            </div>
          `:d}
    ${a!==d?_`
            <div class="us-block">
              <div class="us-switch-list">${a}</div>
            </div>
          `:d}
  `}function nn(n,t){let{lang:e}=n,{data:i,applied:s}=t,a=T(i,se),r=T(i,ae),o=T(i,re),l=S(i,ie),u=S(i,ne),p=l?P(l,n.drafts,s):null,c=u?P(u,n.drafts,s):null,m=p!==null&&c!==null&&p<=c,y=p!==null?Math.max(0,Math.min(100,p/50*100)):0,f=m?Math.max(2,(c-p)/50*100):0;return _`
    ${a?_`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${n.t("subgroup_interval")}</span>
                ${wt(n,"interval",i)}
              </div>
              <div class="us-grid-2">
                ${V(n,t,"interval_operating_airflow")}
                ${V(n,t,"interval_pause_airflow")}
              </div>
              <div class="us-grid-2">
                ${L(n,t,"interval_operating_time",{quickChips:[30,60,120]})}
                ${L(n,t,"interval_pause_time",{quickChips:[30,60,120]})}
              </div>
            </div>
          `:d}
    ${r?_`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${n.t("subgroup_temperature")}</span>
                ${wt(n,"temperature_program",i)}
              </div>
              ${V(n,t,"temperature_program_airflow")}
              ${l&&u?_`
                      <div
                        class="us-temp-window"
                        dir="ltr"
                        role="img"
                        aria-label=${n.t("temp_window_aria",{min:F(p,1,e),max:F(c,1,e)})}
                      >
                        <div class="us-temp-scale" aria-hidden="true">
                          <span>0&#160;°C</span>
                          <span class="us-temp-range-label ${m?"":"is-invalid"}">
                            ${`${F(p,1,e)}\u2013${F(c,1,e)}\xA0\xB0C`}${n.imperialTemp&&p!==null&&c!==null?_`<span class="us-imperial-hint"
                                    >${` (${F(Ee(p,"\xB0F"),1,e)}\u2013${F(Ee(c,"\xB0F"),1,e)}\xA0\xB0F)`}</span
                                  >`:d}
                          </span>
                          <span>50&#160;°C</span>
                        </div>
                        <div class="us-temp-bar" aria-hidden="true">
                          ${m?_`<div
                                  class="us-temp-fill"
                                  style=${`left:${y.toFixed(1)}%;width:${f.toFixed(1)}%`}
                                ></div>`:d}
                        </div>
                      </div>
                      <div class="us-grid-2">
                        ${L(n,t,ie)}
                        ${L(n,t,ne)}
                      </div>
                    `:d}
            </div>
          `:d}
    ${o?_`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${n.t("subgroup_night")}</span>
                ${wt(n,"night_ventilation",i)}
              </div>
              <div class="us-grid-2">
                ${V(n,t,"night_ventilation_supply_airflow",Ce)}
                ${V(n,t,"night_ventilation_extract_airflow",je)}
              </div>
              ${L(n,t,"night_ventilation_duration",{quickChips:[180,360,480]})}
            </div>
          `:d}
  `}function sn(n,t){return _`
    <div class="us-block">
      <p class="us-note">${n.t("cross_air_hardware_note")}</p>
      <div class="us-split-cols">
        <div class="us-split-col">
          <span class="us-block-title">
            <ha-icon class="us-tone-supply" icon="mdi:home-import-outline" aria-hidden="true"></ha-icon>
            <span>${n.t("subgroup_cross_air_supply")}</span>
          </span>
          ${V(n,t,"cross_air_supply_mode_supply_airflow",Ce)}
          ${V(n,t,"cross_air_supply_mode_extract_airflow",je)}
        </div>
        <div class="us-split-col">
          <span class="us-block-title">
            <ha-icon class="us-tone-extract" icon="mdi:home-export-outline" aria-hidden="true"></ha-icon>
            <span>${n.t("subgroup_cross_air_extract")}</span>
          </span>
          ${V(n,t,"cross_air_extract_mode_supply_airflow",Ce)}
          ${V(n,t,"cross_air_extract_mode_extract_airflow",je)}
        </div>
      </div>
    </div>
  `}function an(n,t){let e=!!(S(t.data,"standby_pause_time")||S(t.data,"standby_sample_time")||S(t.data,"standby_sample_airflow")),i=be.map(a=>N(t.data,a)).filter(a=>a!==void 0),s=xe(t.data);return _`
    ${e?_`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${n.t("subgroup_standby_timing")}</span>
              </div>
              <p class="us-note">${n.t("standby_timing_note")}</p>
              <div class="us-grid-2">
                ${L(n,t,"standby_pause_time",{quickChips:[30,60,120]})}
                ${L(n,t,"standby_sample_time",{quickChips:[5,10,15]})}
              </div>
              ${V(n,t,"standby_sample_airflow")}
            </div>
          `:d}
    ${i.length>0?_`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${n.t("subgroup_standby_switches")}</span>
              </div>
              <div class="us-switch-list">
                ${i.map(a=>$t(n,a,t))}
              </div>
            </div>
          `:d}
    ${s?_`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${n.t("subgroup_standby_leds")}</span>
              </div>
              <div class="us-grid-2">
                ${L(n,t,"mode_led_on_time",{quickChips:[0,10,30,180]})}
                ${L(n,t,"status_led_on_time",{quickChips:[0,10,30,180]})}
              </div>
            </div>
          `:d}
  `}function wi(n,t,e,i,s){let{data:a,applied:r}=s,{lang:o}=n,l=t==="co2",u=l?"var(--mv-co2-color, #8b5cf6)":"var(--mv-supply-color, #0288d1)",p=`${n.uid}-${t}-grad`,c=`${t}_starting_point`,m=`${t}_min_level`,y=`${t}_max_level`,f=e.find(K=>K.key===c),b=e.find(K=>K.key===m),h=e.find(K=>K.key===y),g=f?P(f,n.drafts,r):null,v=b?P(b,n.drafts,r):null,w=h?P(h,n.drafts,r):null,E=Te(i),U=Math.max(240,Math.min(740,Math.round(n.curveWidth))),C=U>=480?156:136,D=gi(t,g,v,w,E,U,C),A=n.effectiveAvailable&&$e(t,a.operation_mode),R=E!==null?l?`${$(E,o)}\xA0ppm`:z(E,0,o):"",G=R?n.t("curve_live_badge",{value:R}):"",M=B(x(a.entities,l?"co2_extract_air":"humidity_extract_air"))??null,O=n.t(l?"curve_aria_co2":"curve_aria_humidity",{start:$(g,o),min:$(v,o),max:$(w,o)}),j=D.liveActive?"var(--warning-color, #ffa600)":"var(--mv-outdoor-color, #26a69a)";return _`
    <div class="us-curve-col" data-curve=${t}>
      <div class="us-block-head">
        <span class="us-block-title">
          <ha-icon
            class=${l?"us-tone-co2":"us-tone-supply"}
            icon=${l?"mdi:molecule-co2":"mdi:water-percent"}
            aria-hidden="true"
          ></ha-icon>
          <span>${n.t(l?"co2_curve_title":"humidity_curve_title")}</span>
        </span>
        ${A?_`<span class="mv-chip is-compact is-ok">${n.common("active")}</span>`:d}
      </div>

      <div class="us-curve-wrap">
        ${G?_`
                <div class="us-curve-plot-head">
                  ${Xt(n.host,{entityId:M,label:_`
                      <span
                        class="us-live-dot${D.liveActive?" is-active":""}"
                        aria-hidden="true"
                      ></span>
                      <span>${G}</span>
                    `,tone:D.liveActive?"warn":void 0,extraClass:M?"us-live-chip":void 0,ariaLabel:M?`${G}${Ct(o)}${n.common("open_details")}`:void 0})}
                </div>
              `:d}
        ${xi({kind:t,geom:D,startVal:g,accent:u,gradId:p,liveStroke:j,ariaLabel:O,lang:o})}
        <p class="us-curve-caption">${n.t("curve_schematic_note")}</p>
      </div>

      ${L(n,s,c)}
      <div class="us-grid-2">
        ${V(n,s,m,{showApproxAirflow:!0})}
        ${V(n,s,y,{showApproxAirflow:!0})}
      </div>
    </div>
  `}function rn(n,t){let{data:e,applied:i}=t,s=e.supports_humidity_control||e.supports_co2_control,a=N(e,"two_sensor_voc_enabled"),r=a?J(a,n.drafts,i)!==!1:!0,o=!!(a||S(e,"two_sensor_voc_threshold")||S(e,"two_sensor_voc_min_supply_airflow")||S(e,"two_sensor_voc_delay"));return _`
    ${s?_`
            <div class="us-block">
              <div
                class="us-curves-grid ${e.supports_humidity_control&&e.supports_co2_control?"has-two":""}"
              >
                ${e.supports_humidity_control?wi(n,"humidity",e.humidity_settings,e.humidity_extract_air,t):d}
                ${e.supports_co2_control?wi(n,"co2",e.co2_settings,e.co2_extract_air,t):d}
              </div>
            </div>
          `:d}
    ${o?_`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${n.t("subgroup_two_sensor_voc")}</span>
              </div>
              ${a?_`<div class="us-switch-list">${$t(n,a,t)}</div>`:d}
              <div class="us-grid-3">
                ${L(n,t,"two_sensor_voc_threshold",{extraDisabled:!r})}
                ${V(n,t,"two_sensor_voc_min_supply_airflow",{...Ce,extraDisabled:!r})}
                ${L(n,t,"two_sensor_voc_delay",{extraDisabled:!r})}
              </div>
            </div>
          `:d}
  `}function on(n,t){let{data:e,applied:i}=t,s=e.external_input_settings.filter(h=>h.enabled),a=it(e.device_url,!1)?e.device_url.trim():null;if(!e.external_input_enabled||s.length===0)return _`
      <div class="us-block">
        <div class="us-optin-box">
          <span class="us-optin-text">${n.t("external_input_disabled_hint")}</span>
          ${a?Si(a,n.t):d}
        </div>
      </div>
    `;let r=s.length<e.external_input_settings.length,o=n.effectiveAvailable&&s.every(h=>P(h,{},i)===null),l=new Set(s.map(h=>h.key)),u=s.find(h=>h.key==="external_input_level"),p=s.find(h=>h.key==="external_input_on_delay"),c=s.find(h=>h.key==="external_input_run_on"),m=u?P(u,n.drafts,i):null,y=p?P(p,n.drafts,i):null,f=c?P(c,n.drafts,i):null,b=null;if(u&&p&&c&&m!==null&&y!==null&&f!==null){let h=vt(m,e.max_airflow),g=h!==null?`${z(m,0,n.lang)} (${n.t("level_m3h_hint",{m3h:$(h,n.lang)})})`:z(m,0,n.lang),v=f>0?n.t("external_input_run_on_duration",{duration:n.formatValueWithUnit(f,c.unit)}):n.t("external_input_run_on_immediate");b=y>0?n.t("external_input_sequence_delay",{delay:n.formatValueWithUnit(y,p.unit),level:g,run_on:v}):n.t("external_input_sequence_instant",{level:g,run_on:v})}return _`
    <div class="us-block">
      ${o?Ke(n.t("external_input_waiting"),"mdi:clock-outline"):d}
      ${l.has("external_input_level")?V(n,t,"external_input_level",{inlineApproxAirflow:!0}):d}
      ${l.has("external_input_on_delay")||l.has("external_input_run_on")?_`
              <div class="us-grid-2">
                ${l.has("external_input_on_delay")?L(n,t,"external_input_on_delay",{quickChips:[0,1,5]}):d}
                ${l.has("external_input_run_on")?L(n,t,"external_input_run_on",{quickChips:[10,15,30]}):d}
              </div>
            `:d}
      ${b?_`<p class="us-ext-summary">${b}</p>`:d}
      ${r&&a?_`
              <div class="us-optin-box">
                <span class="us-optin-text">${n.t("external_input_partial_hint")}</span>
                ${Si(a,n.t)}
              </div>
            `:d}
    </div>
  `}function ki(n,t,e){switch(t){case"keypad":return tn(n,e);case"programs":return nn(n,e);case"cross_air":return sn(n,e);case"standby":return an(n,e);case"sensors":return rn(n,e);case"external_input":return on(n,e)}}function Ci(n,t,e){let{data:i,applied:s,dirtyKeySet:a,invalidKeys:r}=t,o=e.expandedSections.has(n),l=n==="external_input"?`${e.uid}-ext-body`:`${e.uid}-${n}-body`,u=Le(i,n),p=u.filter(f=>a.has(f)).length,c=u.some(f=>r.has(f)),m=e.worstSectionWriteIssue(i,u),y=e.sectionSummary(n,i,s);return _`
    <div class="us-flat-section" data-section-wrap=${n}>
      <button
        type="button"
        class="us-disclosure-btn ${c?"is-invalid":p>0?"is-dirty":""}"
        data-section=${n}
        aria-expanded=${o?"true":"false"}
        aria-controls=${o?l:d}
        @click=${()=>e.onToggleSection(n)}
      >
        <span class="us-disclosure-lead">
          <ha-icon
            class="us-section-icon"
            icon=${Yi[n]}
            aria-hidden="true"
          ></ha-icon>
          <span class="us-disclosure-text">
            <span class="us-disclosure-title-row">
              <span class="us-disclosure-title">${e.t(en(n,i))}</span>
              ${c?_`
                      <ha-icon
                        class="us-row-issue-icon is-error"
                        icon="mdi:alert-circle-outline"
                        aria-hidden="true"
                      ></ha-icon>
                    `:!o&&m?_`
                        <ha-icon
                          class="us-row-issue-icon ${m==="failed"?"is-error":"is-warn"}"
                          icon=${m==="failed"?"mdi:alert-circle-outline":"mdi:alert-outline"}
                          aria-hidden="true"
                        ></ha-icon>
                        <span class="mv-sr-only">${e.common(m)}</span>
                      `:d}
            </span>
            ${y?_`<span class="us-disclosure-sub">${y}</span>`:d}
          </span>
        </span>
        <span class="us-disclosure-trail">
          ${p>0?_`
                  <span class="mv-chip is-compact us-unsaved-chip">
                    ${e.t("unsaved_count",{count:p})}
                  </span>
                `:d}
          <ha-icon
            class="us-chevron ${o?"is-open":""}"
            icon="mdi:chevron-down"
            aria-hidden="true"
          ></ha-icon>
        </span>
      </button>
      ${o?_`
              <div id=${l} class="us-disclosure-body">
                ${ki(e,n,t)}
              </div>
            `:d}
    </div>
  `}function Ri(n,t,e){return ki(e,n,t)}function Ti(n,t){if(n.external_input_enabled&&n.external_input_settings.some(i=>i.enabled))return d;let e=it(n.device_url,!1)?n.device_url.trim():null;return e?_`
    <div class="us-ext-footnote" data-section="external_input">
      <span class="us-ext-footnote-label">
        <ha-icon icon="mdi:electric-switch" aria-hidden="true"></ha-icon>
        <span>${t("external_input_title")}</span>
      </span>
      <a
        class="us-ext-footnote-link"
        href=${e}
        @click=${i=>nt(i,e)}
      >
        <span>${t("open_device_settings")}</span>
        <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
      </a>
    </div>
  `:d}var Pi=Pt`
  ha-card {
    --mv-stack-gap: 10px;
    container-name: us-settings-card;
  }

  :host(:has(.us-copy-panel)) {
    position: relative;
    z-index: 30;
  }

  .us-header-meta {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
  }

  .us-unit-name {
    color: var(--mv-subtle-muted);
    max-width: min(160px, 100%);
  }

  .us-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 10px;
    min-width: 0;
  }

  .us-sync-status {
    font-variant-numeric: tabular-nums;
    max-width: 100%;
  }

  .us-toolbar-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    margin-inline-start: auto;
    max-width: 100%;
  }

  .us-toolbar-btn {
    min-height: 28px;
    padding: 4px 10px;
  }

  .us-toolbar-btn.is-active {
    background: var(--mv-active-fill);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .us-mode-hint-text {
    font-size: var(--mv-font-s);
    font-weight: 500;
    line-height: var(--mv-lh-normal);
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  /* ── Flat Hairline Disclosure List (Zero Nested Card Boxes) ─────────────── */
  .us-flat-list {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .us-single-section {
    container-type: inline-size;
    container-name: us-section;
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding-top: 4px;
    min-width: 0;
  }

  .us-flat-section {
    container-type: inline-size;
    container-name: us-section;
    display: flex;
    flex-direction: column;
    min-width: 0;
    border-top: 1px solid var(--mv-divider);
  }

  .us-flat-section:first-child {
    border-top: none;
  }

  .us-disclosure-btn {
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

  .us-disclosure-btn:hover:not(:disabled) {
    background: var(--mv-state-hover);
  }

  .us-disclosure-btn.is-invalid:hover:not(:disabled) {
    background: var(--mv-tint-error);
  }

  .us-disclosure-lead {
    display: flex;
    align-items: center;
    gap: 10px;
    flex: 1 1 0;
    min-width: 0;
  }

  .us-section-icon {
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

  .us-disclosure-btn.is-dirty .us-section-icon {
    color: var(--mv-primary-accent);
  }

  .us-disclosure-btn.is-invalid .us-section-icon {
    color: var(--mv-error-accent);
  }

  .us-disclosure-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    flex: 1 1 auto;
    min-width: 0;
  }

  .us-disclosure-title-row {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
  }

  .us-disclosure-title {
    font-size: var(--mv-font-l);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .us-disclosure-sub {
    font-size: var(--mv-font-s);
    font-weight: 500;
    line-height: 1.3;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .us-disclosure-trail {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .us-unsaved-chip {
    background: var(--mv-active-fill);
    color: var(--primary-text-color, #212121);
    box-shadow: inset 0 0 0 1px var(--mv-primary-accent);
  }

  .us-row-issue-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    --mdc-icon-size: 16px;
    line-height: 1;
    flex-shrink: 0;
  }

  .us-row-issue-icon.is-error {
    color: var(--mv-error-accent);
  }

  .us-row-issue-icon.is-warn {
    color: var(--mv-warn-accent);
  }

  .us-chevron {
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

  .us-chevron.is-open {
    transform: rotate(180deg);
  }

  .us-disclosure-body {
    display: flex;
    flex-direction: column;
    gap: 0;
    padding: 4px 0 16px 30px;
    min-width: 0;
    animation: mv-panel-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  /* ── Flat Typographic Subgroups (Zero Box-in-Box Wrappers) ──────────────── */
  .us-block {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  .us-block + .us-block {
    margin-top: 14px;
    padding-top: 14px;
    border-top: 1px solid var(--mv-divider);
  }

  .us-block-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 10px;
    min-width: 0;
  }

  .us-block-title {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: var(--mv-font-s);
    font-weight: 700;
    letter-spacing: 0.03em;
    text-transform: uppercase;
    line-height: var(--mv-lh-tight);
    color: var(--mv-subtle-muted);
    min-width: 0;
    --mdc-icon-size: 18px;
  }

  .us-block-title ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    line-height: 1;
    flex-shrink: 0;
  }

  .us-tone-intensive {
    color: var(--mv-intensive-accent);
  }

  .us-tone-supply {
    color: var(--mv-supply-accent);
  }

  .us-tone-extract {
    color: var(--mv-extract-accent);
  }

  .us-tone-co2 {
    color: var(--mv-co2-accent);
  }

  .us-note {
    margin: 0;
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .us-prog-start-btn {
    min-height: 26px;
    padding: 3px 10px;
    background: var(--mv-active-fill);
    box-shadow: inset 0 0 0 1px var(--mv-primary-accent);
  }

  .us-prog-start-btn:hover:not(:disabled) {
    background: var(--mv-active-fill-hover);
  }

  /* ── Single-Column Settings Rows (1 Setting per Row on All Viewports) ───── */
  .us-grid-3,
  .us-grid-2 {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  .us-split-cols {
    display: flex;
    flex-direction: column;
    gap: 0;
    min-width: 0;
  }

  .us-split-col {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  .us-split-col + .us-split-col {
    margin-top: 14px;
    padding-top: 14px;
    border-top: 1px solid var(--mv-divider);
  }

  /* ── Flat Field (Mobile: stacked; Desktop >= 560px: Title left · Control right) */
  .us-field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .us-field-slider {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: center;
    gap: 6px 10px;
  }

  .us-field-slider > .us-field-copy {
    grid-column: 1;
    grid-row: 1;
  }

  .us-field-slider > .us-field-control {
    display: contents;
  }

  .us-field-slider .us-value-wrap {
    grid-column: 2;
    grid-row: 1;
    justify-self: end;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }

  .us-field-slider .us-slider-row {
    grid-column: 1 / -1;
    grid-row: 2;
  }

  .us-field-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .us-field-stepper > .us-field-control {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .us-field.is-disabled {
    opacity: 0.55;
  }

  .us-field-label-wrap {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    --mdc-icon-size: 15px;
  }

  .us-field-label-wrap ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    line-height: 1;
    flex-shrink: 0;
  }

  .us-field-label-wrap ha-icon:is(.us-tone-supply, .us-tone-extract) {
    --mdc-icon-size: 17px;
    width: 17px;
    height: 17px;
  }

  :host(:dir(rtl))
    ha-icon:is([icon="mdi:home-import-outline"], [icon="mdi:home-export-outline"]) {
    transform: scaleX(-1);
  }

  .us-field-label {
    display: block;
    min-width: 0;
    font-size: var(--mv-font-m);
    font-weight: 600;
    color: var(--primary-text-color, #212121);
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .us-dirty-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--mv-primary-accent);
    flex-shrink: 0;
  }

  .us-value-text {
    font-size: var(--mv-font-m);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
    white-space: nowrap;
    flex-shrink: 0;
  }

  .us-value-text.is-dirty {
    color: var(--mv-primary-ink);
  }

  .us-value-text.is-invalid {
    color: var(--mv-error-accent);
  }

  /* ── Airflow Slider Row with Fine -/+ Nudges ────────────────────────────── */
  .us-slider-row {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .us-slider {
    flex: 1 1 auto;
    min-width: 0;
    --mv-slider-height: 32px;
  }

  /* ── Stepper Controls & Quick Chips ─────────────────────────────────────── */
  .us-quick-chips {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px;
    flex-shrink: 0;
  }

  .us-quick-chip {
    min-height: 24px;
    min-width: 24px;
    padding: 2px 8px;
    font-size: var(--mv-font-s);
    font-variant-numeric: tabular-nums;
  }

  .us-quick-chip.is-active {
    background: var(--mv-active-fill);
    box-shadow: inset 0 0 0 1px var(--mv-primary-accent);
  }

  .us-stepper {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .us-step-btn {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    margin: 0;
    padding: 0;
    border-radius: var(--mv-radius-s);
    border: none;
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color, #212121);
    cursor: pointer;
    flex-shrink: 0;
    --mdc-icon-size: 16px;
    transition:
      color var(--mv-dur-normal) var(--mv-ease-standard),
      background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .us-step-btn ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 16px);
    height: var(--mdc-icon-size, 16px);
    line-height: 1;
  }

  .us-step-btn:hover:not(:disabled) {
    color: var(--primary-text-color, #212121);
    background: var(--mv-surface-tonal-hover);
  }

  .us-step-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  /* Retain >= 3:1 control border for WCAG 2.2 SC 1.4.11 numeric input boundary. */
  .us-num-wrap {
    position: relative;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    flex: 1 1 auto;
    min-width: 0;
    height: 32px;
    padding-inline: 8px;
    border-radius: var(--mv-radius-s);
    border: 1px solid var(--mv-control-border);
    background: var(--mv-surface-card);
    cursor: text;
    transition: border-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .us-num-inner {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    height: 100%;
    max-width: 100%;
    min-width: 0;
  }

  .us-num-wrap:focus-within {
    border-color: var(--mv-primary-accent);
  }

  .us-num-wrap:has(.us-num-input:focus-visible) {
    border-color: var(--mv-primary-accent);
    outline: var(--mv-focus-ring);
    outline-offset: 2px;
  }

  .us-field.is-dirty .us-num-wrap {
    border-color: var(--mv-primary-accent);
  }

  .us-field.is-invalid .us-num-wrap {
    border-color: var(--mv-error-accent);
    background: var(--mv-tint-error);
  }

  .us-num-wrap:has(.us-num-input:disabled) {
    cursor: not-allowed;
  }

  .us-num-wrap:has(.us-num-input:disabled) .us-num-unit {
    opacity: 0.55;
  }

  /* Explicit >= 24px min-height/min-width so raw DOM rect passes WCAG 2.2 SC 2.5.8 directly. */
  .us-num-input {
    box-sizing: border-box;
    width: 4.8ch;
    max-width: 100%;
    min-width: max(24px, 2.8ch);
    min-height: 24px;
    height: 100%;
    flex: 0 1 auto;
    margin: 0;
    padding: 0;
    border: none;
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-m);
    font-weight: 700;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
    text-align: end;
    appearance: textfield;
    -moz-appearance: textfield;
  }

  .us-num-input::placeholder {
    color: var(--secondary-text-color, #727272);
    opacity: 1;
  }

  .us-num-input:focus-visible {
    outline: none;
  }

  .us-num-input:focus {
    min-width: 4.8ch;
  }

  .us-num-unit {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.2;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
    user-select: none;
  }

  .us-num-input::-webkit-inner-spin-button,
  .us-num-input::-webkit-outer-spin-button {
    -webkit-appearance: none;
    margin: 0;
  }

  .us-num-input:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .us-field-foot {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 8px;
    min-width: 0;
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    line-height: 1.3;
  }

  .us-field-foot > span:first-child {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .us-m3h-hint {
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  /* ── Temperature Program 0–50 °C Visual Window Bar (Always LTR) ─────────── */
  .us-temp-window {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .us-temp-scale {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 8px;
    font-size: var(--mv-font-s);
    font-variant-numeric: tabular-nums;
    color: var(--mv-subtle-muted);
  }

  .us-temp-range-label {
    font-weight: 600;
    color: var(--primary-text-color, #212121);
    text-align: center;
  }

  .us-temp-range-label.is-invalid {
    color: var(--mv-error-accent);
  }

  .us-temp-bar {
    position: relative;
    height: 8px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-recessed);
    overflow: hidden;
  }

  .us-temp-fill {
    position: absolute;
    top: 0;
    bottom: 0;
    border-radius: var(--mv-radius-pill);
    background: linear-gradient(90deg, var(--mv-slider-fill-supply), var(--mv-slider-fill-extract));
  }

  /* ── Flat Hairline-Separated Switch Rows ────────────────────────────────── */
  .us-switch-list {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .us-switch-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    padding: 8px 0;
    min-width: 0;
  }

  .us-switch-row + .us-switch-row {
    border-top: 1px solid var(--mv-divider);
  }

  .us-switch-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1 1 auto;
  }

  .us-switch-label-row {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
  }

  .us-switch-desc {
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .us-switch-row .mv-switch {
    --mv-switch-disabled-opacity: 0.45;
  }

  /* ── Visual Control Curve SVG (Side-by-Side inside Sensors Section) ─────── */
  .us-curves-grid {
    display: flex;
    flex-direction: column;
    gap: 0;
    min-width: 0;
  }

  .us-curve-col {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  .us-curve-col + .us-curve-col {
    margin-top: 16px;
    padding-top: 16px;
    border-top: 1px solid var(--mv-divider);
  }

  .us-curve-wrap {
    border-radius: var(--mv-radius-m);
    border: none;
    background: var(--mv-surface-recessed);
    padding: 12px 14px 10px;
  }

  .us-curve-plot-head {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    min-width: 0;
    margin-block-end: 6px;
  }

  .us-curve-svg {
    display: block;
    width: 100%;
    height: auto;
  }

  /* 1:1 viewBox tracks container width (floor-snapped), so 13px stays >= 12px on all viewports. */
  .us-svg-label {
    font-size: 13px;
    fill: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .us-svg-trigger,
  .us-svg-level {
    font-size: 13px;
    font-weight: 700;
    fill: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
  }

  .us-curve-plot-head .mv-chip,
  button.us-live-chip {
    min-height: 24px;
  }

  .us-live-dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    flex-shrink: 0;
    background: var(--mv-outdoor-accent);
  }

  .us-live-dot.is-active {
    background: var(--mv-warn-accent);
  }

  /* ── Write Status Tags & Tooltips ───────────────────────────────────────── */
  .us-write-tag {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-weight: 600;
    flex-shrink: 0;
    --mdc-icon-size: 13px;
  }

  .us-write-tag ha-icon,
  .us-write-tip ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 13px);
    height: var(--mdc-icon-size, 13px);
    line-height: 1;
  }

  .us-write-tip {
    --mv-tip-size: 20px;
    --mv-tip-gap: 0px;
    --mv-tip-font-size: 13px;
    --mdc-icon-size: 13px;
    flex-shrink: 0;
  }

  .us-write-tag.is-confirmed,
  .us-write-tip.is-confirmed ha-icon {
    color: var(--mv-recovery-accent);
  }

  .us-write-tag.is-confirmed {
    animation: mv-confirm-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  .us-write-tag.is-pending,
  .us-write-tip.is-pending ha-icon {
    color: var(--mv-supply-accent);
  }

  .us-write-tip.is-warn ha-icon {
    color: var(--mv-warn-accent);
  }

  .us-write-tip.is-error ha-icon {
    color: var(--mv-error-accent);
  }

  /* ── Copy Settings Popout (Desktop) / Inline Drawer (Mobile) ────────────── */
  .us-toolbar-actions:has(.us-copy-panel) {
    flex: 1 0 100%;
    width: 100%;
  }

  .us-copy-anchor {
    display: contents;
  }

  .us-copy-panel {
    box-sizing: border-box;
    order: 10;
    flex: 1 0 100%;
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px 14px;
    border-radius: var(--mv-radius-l);
    background: var(--mv-surface-tonal);
    box-shadow: inset 0 0 0 1px var(--mv-divider);
    min-width: 0;
    animation: mv-panel-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  .us-copy-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }

  .us-copy-title {
    flex: 1 1 auto;
    min-width: 0;
    font-size: var(--mv-font-m);
    font-weight: 700;
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .us-copy-close {
    width: 30px;
    height: 30px;
    background: transparent;
  }

  .us-copy-close:hover:where(:not(:disabled)) {
    background: var(--mv-surface-tonal-hover);
  }

  .us-copy-subhead {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  .us-copy-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .us-copy-chip {
    min-height: 28px;
  }

  .us-copy-chip[data-copy-target].is-active {
    background: var(--mv-tint-ok);
    box-shadow: inset 0 0 0 1.5px var(--mv-recovery-accent);
  }

  .us-copy-chip[data-copy-target].is-active ha-icon {
    color: var(--mv-recovery-accent);
  }

  .us-copy-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    padding-top: 4px;
  }

  .us-copy-progress {
    font-size: var(--mv-font-s);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
  }

  /* ── External 230 V Sequence Summary, Opt-In Footnote & Partial Box ────── */
  .us-ext-summary {
    margin: 0;
    padding: 8px 12px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-tonal);
    font-size: var(--mv-font-s);
    font-weight: 500;
    line-height: var(--mv-lh-normal);
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .us-optin-box {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 12px;
    padding: 10px 12px;
    border-radius: var(--mv-radius-m);
    border: none;
    background: var(--mv-surface-tonal);
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
  }

  .us-optin-text {
    flex: 1 1 200px;
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .us-ext-footnote {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 10px;
    padding: 8px 4px 2px;
    border-top: 1px solid var(--mv-divider);
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
  }

  .us-ext-footnote-label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    --mdc-icon-size: 15px;
  }

  .us-ext-footnote-label ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    line-height: 1;
    flex-shrink: 0;
  }

  .us-ext-footnote-link {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-width: 24px;
    min-height: 24px;
    padding: 2px 4px;
    border-radius: var(--mv-radius-s);
    color: var(--mv-primary-ink);
    font-size: var(--mv-font-s);
    font-weight: 600;
    text-decoration: none;
    --mdc-icon-size: 14px;
  }

  .us-ext-footnote-link ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    line-height: 1;
    flex-shrink: 0;
  }

  .us-ext-footnote-link:hover,
  .us-ext-footnote-link:focus-visible {
    text-decoration: underline;
  }

  .us-error-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    max-width: 100%;
    flex-shrink: 0;
    margin-inline-start: auto;
  }

  .us-save-summary {
    min-width: 0;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  /* ── Container Breakpoints ──────────────────────────────────────────────── */
  @container us-settings-card (min-width: 600px) {
    .us-toolbar-actions:has(.us-copy-panel) {
      flex: initial;
      width: auto;
    }

    .us-copy-anchor:not(.is-inline) {
      display: inline-flex;
      position: relative;
      align-items: center;
    }

    .us-copy-anchor:not(.is-inline) > .us-copy-panel {
      position: absolute;
      top: calc(100% + 8px);
      inset-inline-end: 0;
      z-index: 40;
      order: 0;
      flex: none;
      width: min(440px, calc(100cqi - 32px));
      max-width: min(440px, calc(100vw - 24px));
      border: 1px solid var(--mv-border-overlay);
      background: var(--mv-surface-overlay);
      box-shadow: var(--mv-shadow-popover);
    }

    .us-copy-panel[data-popout-shifted] {
      translate: var(--mv-popout-shift-x, 0px) 0;
    }

    .us-copy-panel[data-popout-placement="above"] {
      top: auto;
      bottom: calc(100% + 8px);
    }
  }

  @container us-section (min-width: 560px) {
    .us-field-slider {
      grid-template-columns: minmax(160px, 1fr) minmax(280px, 420px);
      align-items: center;
      gap: 4px 20px;
    }

    .us-field-slider > .us-field-copy {
      grid-column: 1;
      grid-row: 1;
    }

    .us-field-slider > .us-field-control {
      grid-column: 2;
      grid-row: 1;
      display: grid;
      grid-template-columns: 92px minmax(0, 1fr);
      align-items: center;
      gap: 10px;
      min-width: 0;
    }

    .us-field-slider.has-inline-approx {
      grid-template-columns: minmax(150px, 1fr) minmax(320px, 460px);
    }

    .us-field-slider.has-inline-approx > .us-field-control {
      grid-template-columns: minmax(92px, auto) minmax(0, 1fr);
    }

    .us-field-slider .us-value-wrap {
      grid-column: 1;
      grid-row: 1;
      justify-self: end;
      justify-content: flex-end;
      text-align: end;
    }

    .us-field-slider .us-slider-row {
      grid-column: 2;
      grid-row: 1;
    }

    .us-field-stepper {
      display: grid;
      grid-template-columns: minmax(160px, 1fr) auto;
      align-items: center;
      gap: 4px 20px;
    }

    .us-field-stepper > .us-field-control {
      display: inline-flex;
      flex-direction: row;
      align-items: center;
      justify-content: flex-end;
      flex-wrap: wrap;
      gap: 6px 10px;
    }

    .us-field-stepper .us-stepper {
      flex-shrink: 0;
    }

    .us-field-stepper .us-num-wrap {
      flex: 0 0 auto;
      min-width: 104px;
      max-width: 148px;
    }
  }

  @container us-section (max-width: 520px) {
    .us-disclosure-body {
      padding-inline-start: 0;
    }
  }

  .us-imperial-hint {
    color: var(--mv-subtle-muted);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }

  .us-curve-caption {
    margin: 4px 0 0;
    font-size: var(--mv-font-s);
    line-height: 1.3;
    color: var(--mv-subtle-muted);
    text-align: center;
  }

  .us-copy-profile {
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
    font-weight: 500;
  }

  .us-copy-note {
    margin: 0;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
  }

  /* ── Coarse Pointer Touch Targets ───────────────────────────────────────── */
  @media (pointer: coarse) {
    .us-disclosure-btn {
      min-height: 44px;
    }

    .us-step-btn {
      width: 40px;
      height: 40px;
    }

    .us-num-wrap {
      height: 40px;
    }

    .us-quick-chip,
    .us-toolbar-btn,
    .us-prog-start-btn,
    .us-copy-chip {
      min-height: 36px;
    }

    .us-copy-close {
      width: 36px;
      height: 36px;
    }
  }

  /* ── Forced Colors / Windows High Contrast Fallbacks ────────────────────── */
  @media (forced-colors: active) {
    .us-flat-section,
    .us-block + .us-block,
    .us-switch-row + .us-switch-row,
    .us-ext-footnote {
      border-top-color: CanvasText;
    }

    .us-split-col + .us-split-col,
    .us-curves-grid.has-two > .us-curve-col + .us-curve-col {
      border-inline-start-color: CanvasText;
    }

    .us-disclosure-btn {
      border: 1px solid transparent;
    }

    .us-disclosure-btn.is-dirty,
    .us-disclosure-btn.is-invalid {
      border-color: Highlight;
    }

    .us-curve-wrap,
    .us-ext-summary,
    .us-optin-box,
    .us-copy-panel {
      border: 1px solid CanvasText;
    }

    .us-step-btn {
      border: 1px solid ButtonBorder;
    }

    .us-step-btn:disabled {
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }

    .us-num-wrap {
      border-color: ButtonBorder;
      background: Field;
      color: FieldText;
    }

    .us-field.is-dirty .us-num-wrap,
    .us-field.is-invalid .us-num-wrap {
      border: 2px solid Highlight;
    }

    .us-field.is-disabled {
      opacity: 1;
      color: GrayText;
    }

    .us-temp-bar {
      border: 1px solid CanvasText;
      background: Canvas;
    }

    .us-temp-fill {
      forced-color-adjust: none;
      background: Highlight;
    }

    .us-unsaved-chip,
    .us-quick-chip.is-active,
    .us-toolbar-btn.is-active,
    .us-prog-start-btn {
      border: 1px solid Highlight;
    }

    .us-live-dot,
    .us-dirty-dot {
      border: 1px solid CanvasText;
      background: CanvasText;
    }

    .us-live-dot.is-active,
    .us-dirty-dot {
      forced-color-adjust: none;
      border-color: Highlight;
      background: Highlight;
    }
  }

  /* ── Reduced Motion ─────────────────────────────────────────────────────── */
  @media (prefers-reduced-motion: reduce) {
    .us-disclosure-btn,
    .us-chevron,
    .us-step-btn,
    .us-num-wrap {
      transition: none;
    }

    .us-disclosure-body,
    .us-copy-panel,
    .us-write-tag.is-confirmed {
      animation: none;
    }
  }
`;var Ye=2e4,ln=4e3;function Ei(n){return n.available&&n.gateway_connected!==!1}var He=class{constructor(t){this._appliedState={};this._visibleConfirmedKeys=new Set;this._appliedExpiryTimer=null;this._confirmedSignatures=new Map;this._confirmedEpoch=new Map;this._confirmedTimers=new Map;this._seeded=!1;this._batchSaving=!1;this._deferredConfirmedKeys=new Set;this._host=t,t.addController(this)}get visibleConfirmedKeys(){return this._visibleConfirmedKeys}isConfirmedVisible(t){return this._visibleConfirmedKeys.has(t)}appliedValues(){let t={};for(let[e,i]of Object.entries(this._appliedState))W(t,e,i.value);return t}hostConnected(){this.pruneExpiredApplied()}hostDisconnected(){this.clearTimers(!1)}clearTimers(t){this._clearAppliedExpiryTimer(),this._clearConfirmedTimers(),this._batchSaving=!1,this._deferredConfirmedKeys.clear();let e=this._visibleConfirmedKeys.size>0;this._visibleConfirmedKeys=new Set;let i=e;t&&(this._confirmedSignatures.clear(),this._confirmedEpoch.clear(),this._seeded=!1,Object.keys(this._appliedState).length>0&&(this._appliedState={},i=!0)),i&&this._host.requestUpdate()}syncFromPayload(t){this._pruneAppliedFromPayload(t),this._syncConfirmedVisibility(t)}beginBatchSave(t){this._batchSaving=!0,this._seeded=!0;for(let e of t)this._confirmedEpoch.set(e,(this._confirmedEpoch.get(e)??0)+1),this._confirmedSignatures.delete(e)}recordSavedWrites(t,e,i,s,a=Date.now()){let r={...this._appliedState},o=!1;for(let l of t){let u=s?.found?S(s,l.key)??N(s,l.key):void 0,p=x(e,l.key)??null;s!==i&&(!s?.found||!Ei(s)||!u?.enabled||de(u.write_status)||u.value===l.value||u.value!==p)?Object.hasOwn(r,l.key)&&(delete r[l.key],o=!0):(W(r,l.key,{value:l.value,preValue:p,at:a}),o=!0)}o&&(this._appliedState=r,this._host.requestUpdate()),this._syncAppliedExpiryTimer()}finishBatchSave(){if(!this._batchSaving||(this._batchSaving=!1,this._deferredConfirmedKeys.size===0))return;let t=[...this._deferredConfirmedKeys];this._deferredConfirmedKeys.clear();for(let e of t)this._visibleConfirmedKeys.has(e)&&this._scheduleHideConfirmed(e)}pruneExpiredApplied(){let t=Object.entries(this._appliedState);if(t.length===0)return;let e=Date.now(),i=t.filter(([,s])=>e-s.at>=Ye).map(([s])=>s);i.length>0&&this._deleteAppliedKeys(i),this._syncAppliedExpiryTimer()}_pruneAppliedFromPayload(t){let e=Object.entries(this._appliedState);if(e.length===0)return;let i=Date.now(),s=[];for(let[a,r]of e){let o=S(t,a),l=o?void 0:N(t,a),u=o??l;(!Ei(t)||!u?.enabled||u.value===r.value||u.value!==r.preValue||de(u.write_status)||i-r.at>=Ye)&&s.push(a)}s.length>0&&this._deleteAppliedKeys(s),this._syncAppliedExpiryTimer()}_syncConfirmedVisibility(t){let e=new Map;for(let a of me(t))if(a.write_status==="confirmed"){let r=this._confirmedEpoch.get(a.key)??0;e.set(a.key,`${r}|${String(a.value)}|${a.write_status_detail??""}`)}for(let a of _e(t))if(a.write_status==="confirmed"){let r=this._confirmedEpoch.get(a.key)??0;e.set(a.key,`${r}|${String(a.value)}|${a.write_status_detail??""}`)}if(!this._seeded){this._seeded=!0;for(let[a,r]of e)this._confirmedSignatures.set(a,r);return}let i=null,s=()=>(i||(i=new Set(this._visibleConfirmedKeys)),i);for(let a of[...this._confirmedSignatures.keys()])if(!e.has(a)){this._confirmedSignatures.delete(a),this._deferredConfirmedKeys.delete(a);let r=this._confirmedTimers.get(a);r!==void 0&&(clearTimeout(r),this._confirmedTimers.delete(a)),this._visibleConfirmedKeys.has(a)&&s().delete(a)}for(let[a,r]of e)if(this._confirmedSignatures.get(a)!==r)if(this._confirmedSignatures.set(a,r),s().add(a),this._batchSaving){let o=this._confirmedTimers.get(a);o!==void 0&&(clearTimeout(o),this._confirmedTimers.delete(a)),this._deferredConfirmedKeys.add(a)}else this._scheduleHideConfirmed(a);i&&(this._visibleConfirmedKeys=i,this._host.requestUpdate())}_scheduleHideConfirmed(t){let e=this._confirmedTimers.get(t);e!==void 0&&clearTimeout(e);let i=setTimeout(()=>{if(this._confirmedTimers.delete(t),!this._visibleConfirmedKeys.has(t))return;let s=new Set(this._visibleConfirmedKeys);s.delete(t),this._visibleConfirmedKeys=s,this._host.requestUpdate()},ln);Je(i),this._confirmedTimers.set(t,i)}_deleteAppliedKeys(t){let e={...this._appliedState},i=!1;for(let s of t)Object.hasOwn(e,s)&&(delete e[s],i=!0);i&&(this._appliedState=e,this._host.requestUpdate())}_clearAppliedExpiryTimer(){this._appliedExpiryTimer!==null&&(clearTimeout(this._appliedExpiryTimer),this._appliedExpiryTimer=null)}_clearConfirmedTimers(){for(let t of this._confirmedTimers.values())clearTimeout(t);this._confirmedTimers.clear()}_syncAppliedExpiryTimer(){this._clearAppliedExpiryTimer();let t=Object.values(this._appliedState);if(t.length===0||!this._host.isConnected)return;let e=Date.now(),i=Ye;for(let s of t){let a=e-s.at;i=Math.min(i,Math.max(0,Ye-a))}this._appliedExpiryTimer=setTimeout(()=>{this._appliedExpiryTimer=null,this.pruneExpiredApplied()},i+25),Je(this._appliedExpiryTimer)}};var dn=0,cn={humidity_starting_point:"field_starting_point",humidity_min_level:"field_min_level",humidity_max_level:"field_max_level",co2_starting_point:"field_starting_point",co2_min_level:"field_min_level",co2_max_level:"field_max_level",intensive_airflow:"field_intensive_airflow",intensive_duration:"field_intensive_duration",keypad_low_airflow:"field_keypad_low_airflow",keypad_medium_airflow:"field_keypad_medium_airflow",keypad_high_airflow:"field_keypad_high_airflow",keypad_enabled:"field_keypad_enabled",keypad_key4_supply_airflow:"field_keypad_key4_supply_airflow",keypad_key4_extract_airflow:"field_keypad_key4_extract_airflow",cross_air_supply_mode_supply_airflow:"field_cross_air_supply_mode_supply_airflow",cross_air_supply_mode_extract_airflow:"field_cross_air_supply_mode_extract_airflow",cross_air_extract_mode_supply_airflow:"field_cross_air_extract_mode_supply_airflow",cross_air_extract_mode_extract_airflow:"field_cross_air_extract_mode_extract_airflow",standby_pause_time:"field_standby_pause_time",standby_sample_time:"field_standby_sample_time",standby_sample_airflow:"field_standby_sample_airflow",standby_close_flaps:"field_standby_close_flaps",filter_buzzer_enabled:"field_filter_buzzer_enabled",mode_led_on_time:"field_mode_led_on_time",status_led_on_time:"field_status_led_on_time",interval_operating_airflow:"field_interval_operating_airflow",interval_pause_airflow:"field_interval_pause_airflow",interval_operating_time:"field_interval_operating_time",interval_pause_time:"field_interval_pause_time",temperature_program_airflow:"field_temperature_program_airflow",temperature_program_min_supply_temp:"field_temperature_program_min_supply_temp",temperature_program_max_supply_temp:"field_temperature_program_max_supply_temp",night_ventilation_duration:"field_night_ventilation_duration",night_ventilation_supply_airflow:"field_night_ventilation_supply_airflow",night_ventilation_extract_airflow:"field_night_ventilation_extract_airflow",two_sensor_voc_enabled:"field_two_sensor_voc_enabled",two_sensor_voc_threshold:"field_two_sensor_voc_threshold",two_sensor_voc_min_supply_airflow:"field_two_sensor_voc_min_supply_airflow",two_sensor_voc_delay:"field_two_sensor_voc_delay"},un={external_input_level:"field_external_input_level",external_input_on_delay:"field_external_input_on_delay",external_input_run_on:"field_external_input_run_on"},Ui=class extends Bt{constructor(){super({subscribeType:le.subscribeUnitSettings,fallbackType:le.unitSettings,initialConfig:{}});this._uid=`us${++dn}`;this._draft=new We(this);this._writeTracker=new He(this);this._bulkCopy=new ti(this);this._sectionsUserToggled=!1;this._lastUnitKey=null;this._lastNotifiedDirtySig="";this._saveGen=0;this._refreshGen=0;this._expandedSections=new Set,this._saving=!1,this._refreshing=!1,this._startingProgram=null,this._copyOpen=!1,this._copyTargets=new Set,this._copyGroupIds=new Set,this._actionError=null,this._cardWidth=0,new Gt(this,e=>{let i=Math.max(0,Math.floor(e/16)*16);i!==this._cardWidth&&(this._cardWidth=i)}),this._escape=new Ot(this),this._outsidePointer=new Lt(this),this._popoutPosition=new Qt(this),this._unitSync=new ii(this,{isEnabled:()=>this._config.sync_selected_unit===!0,getConfigEntryId:()=>this._config.entry_id,getConfigUnitKey:()=>this._config.unit,getDataEntryId:()=>this._widget.data?.entry_id,getDataUnitKey:()=>this._widget.data?.unit_key,getDataUnitName:()=>this._widget.data?.name,isBlocked:()=>this.hasUnsavedChanges(),onUnitChanged:()=>{this._cancelTransientState(!0),this._widget.resetForConfig(!0)}})}static{this._meta=Tt("meltem-unit-settings-card")}static{this.styles=[Dt,Vt,Kt,Ft,Mt,At,Ut,It,Pi]}static{this.properties={_expandedSections:{state:!0},_saving:{state:!0},_refreshing:{state:!0},_startingProgram:{state:!0},_copyOpen:{state:!0},_copyTargets:{state:!0},_copyGroupIds:{state:!0},_actionError:{state:!0},_cardWidth:{state:!0}}}hasUnsavedChanges(){return this._draft.hasUnsavedChanges(this._widget.data,this._writeTracker.appliedValues())||this._bulkCopy.running||this._saving}getDirtySections(){let e=this._widget.data;return e?.found?this._draft.dirtySections(e,this._writeTracker.appliedValues()):[]}discardUnsavedChanges(){this._draft.discardAll(),this._actionError=null,this._notifyDirtyStateIfChanged()}_notifyDirtyStateIfChanged(){let e=this.hasUnsavedChanges(),i=this.getDirtySections(),s=`${e?"1":"0"}:${i.join(",")}`;s!==this._lastNotifiedDirtySig&&(this._lastNotifiedDirtySig=s,this.dispatchEvent(new CustomEvent("mv-embedded-dirty-change",{detail:{dirty:e,dirtySections:i,unitKey:this._widget.data?.unit_key??null},bubbles:!0,composed:!0})))}_onPayload(e){if(!e.found){this._lastUnitKey!==null&&this._cancelTransientState(!0);return}if(this._lastUnitKey!==null&&e.unit_key!==this._lastUnitKey&&this._cancelTransientState(!0),this._lastUnitKey=e.unit_key,e.can_manage||(this._bulkCopy.reset(),this._draft.discardAll(),this._copyOpen=!1,this._actionError=null),this._writeTracker.syncFromPayload(e),e.copy_targets.length===0&&!this._bulkCopy.running&&this._copyOpen&&(this._copyOpen=!1),this._copyTargets.size>0){let i=new Set(e.copy_targets.filter(a=>a.available).map(a=>a.key)),s=new Set([...this._copyTargets].filter(a=>i.has(a)));s.size!==this._copyTargets.size&&(this._copyTargets=s)}}_isEffectiveAvailable(e){return e.available&&e.gateway_connected!==!1}_defaultExpandedSections(e){return e?new Set(["sensors"]):new Set}_cancelTransientState(e){this._saveGen+=1,this._refreshGen+=1,this._bulkCopy.reset(),this._saving=!1,this._refreshing=!1,this._startingProgram=null,this._writeTracker.clearTimers(e),e?(this._draft.discardAll(),this._actionError=null,this._copyOpen=!1,this._copyTargets=new Set,this._copyGroupIds=new Set,this._sectionsUserToggled=!1,this._expandedSections=this._defaultExpandedSections(!!this._config.default_expand_curves),this._lastUnitKey=null):this._draft.clearTransientEditing()}_syncCopyEscape(){if(!(this._copyOpen&&!this._bulkCopy.running)){this._escape.stop();return}this._escape.sync(!0,i=>{i.preventDefault(),this._closeCopyPanel(!0)})}_closeCopyPanel(e){this._copyOpen&&(this._copyOpen=!1,this._syncCopyEscape(),this._config.hide_toolbar_actions===!0?this.dispatchEvent(new CustomEvent("mv-copy-close",{bubbles:!0,composed:!0})):e&&this.shadowRoot?.querySelector('button[data-action="copy"]')?.focus())}updated(e){super.updated(e),this._outsidePointer.sync(this._copyOpen&&!this._bulkCopy.running,()=>this._closeCopyPanel(!1),i=>{let s=this.shadowRoot?.querySelector('.us-copy-anchor[data-menu="copy"]');return!!(s&&i.includes(s))}),this._popoutPosition.sync(this._copyOpen&&this._config.hide_toolbar_actions!==!0,()=>[{panel:this.shadowRoot?.querySelector(".us-copy-panel"),preferredPlacement:"below"}]),this._syncCopyEscape(),this._notifyDirtyStateIfChanged()}disconnectedCallback(){this._copyOpen=!1,this._outsidePointer.stop(),this._popoutPosition.stop(),this._escape.stop(),super.disconnectedCallback(),this._cancelTransientState(!1)}_normalizeConfig(e){return{type:B(e.type),unit:et(e.unit),entity:et(e.entity),entry_id:B(e.entry_id),show_header:te(e.show_header),show_unit_badge:te(e.show_unit_badge),show_profile_badge:te(e.show_profile_badge),default_expand_curves:te(e.default_expand_curves),sync_selected_unit:te(e.sync_selected_unit),hide_toolbar_actions:te(e.hide_toolbar_actions),active_section:li(e.active_section),language:B(e.language)}}_configResetAction(e,i,s){return e.unit!==i.unit||e.entity!==i.entity||e.entry_id!==i.entry_id?"clear":super._configResetAction(e,i,s)}_onConfigChanged(e,i){let s=e.unit!==i.unit||e.entity!==i.entity||e.entry_id!==i.entry_id,a=!!i.default_expand_curves;s?(this._unitSync.clear(),this._cancelTransientState(!0),this._lastDefaultExpandCurves=a):(!this._sectionsUserToggled||a!==this._lastDefaultExpandCurves)&&(this._expandedSections=this._defaultExpandedSections(a),this._lastDefaultExpandCurves=a),this._unitSync.sync({notifyIfEntryChanged:e.entry_id!==i.entry_id})}_wsParams(){let e=super._wsParams(),i=this._unitSync.entryId??this._config.entry_id;return i&&(e.entry_id=i),this._config.sync_selected_unit===!0&&this._unitSync.unitKey?(e.unit=this._unitSync.unitKey,e):(this._config.unit&&(e.unit=this._config.unit),this._config.entity&&(e.entity_id=this._config.entity),e)}_cardSizeOptions(){return this._config}getCardSize(){let e=this._widget.data;if(!e?.found)return super.getCardSize();let i=Se(e),s=i.filter(a=>this._expandedSections.has(a)).length;return Math.max(4,2+Math.ceil(i.length*.5)+s*2+(this._copyOpen?2:0))}_t(e,i){return tt(ni,this._lang(),e,i)}_common(e){return tt(Nt,this._lang(),e)}_fieldLabel(e){let i=x(un,e);if(i)return this._common(i);let s=x(cn,e);return s?this._t(s):e}_scopedFieldLabel(e){let i=this._fieldLabel(e);return e.startsWith("humidity_")?`${this._t("humidity_curve_title")}: ${i}`:e.startsWith("co2_")?`${this._t("co2_curve_title")}: ${i}`:e.startsWith("external_input_")?`${this._t("external_input_title")}: ${i}`:e.startsWith("cross_air_supply_mode_")?`${this._t("subgroup_cross_air_supply")}: ${i}`:e.startsWith("cross_air_extract_mode_")?`${this._t("subgroup_cross_air_extract")}: ${i}`:e.startsWith("night_ventilation_")?`${this._t("subgroup_night")}: ${i}`:i}_watchKey(){let e=this._widget.data;if(!e?.found)return"";let i=[...me(e).map(s=>s.entity_id),..._e(e).map(s=>s.entity_id),...Object.values(e.entities??{})];return Wt(this._widget.hass?.states,i)}_formatInputValue(e,i){return i===null?"":pe(e)?F(i,1,this._lang()):String(i)}_onStep(e,i){this._actionError=null,this._draft.step(e,i,this._writeTracker.appliedValues())}_onQuickChip(e,i){this._actionError=null,this._draft.applyQuickChip(e,i,this._writeTracker.appliedValues())}_onSliderPreview(e,i){this._actionError=null,this._draft.sliderPreview(e,i.detail.value,this._writeTracker.appliedValues())}_onSliderCommit(e,i){this._actionError=null,this._draft.sliderCommit(e,i.detail.value,this._writeTracker.appliedValues())}_onSliderCancel(e){this._draft.sliderCancel(e)}_onSwitchToggle(e){this._actionError=null,this._draft.toggleSwitch(e,this._writeTracker.appliedValues())}_onNumberTyping(e,i){this._saving||!(i.currentTarget instanceof HTMLInputElement)||(this._actionError=null,this._draft.handleNumberTyping(e,i.currentTarget,this._writeTracker.appliedValues()))}_onNumberKeyDown(e,i){if(!(this._saving||i.isComposing||i.altKey||i.ctrlKey||i.metaKey||i.shiftKey||!(i.currentTarget instanceof HTMLInputElement))){if(i.key==="Enter"){this._draft.commitNumberInput(e,i.currentTarget,this._writeTracker.appliedValues(),(s,a)=>this._formatInputValue(s,a));return}i.key==="Escape"&&this._draft.revertNumberEscape(e,i.currentTarget,this._writeTracker.appliedValues(),(s,a)=>this._formatInputValue(s,a))&&(i.preventDefault(),i.stopPropagation())}}_onNumberBlur(e,i){Object.hasOwn(this._draft.editingRaw,e.key)&&this._draft.commitNumberInput(e,i.currentTarget,this._writeTracker.appliedValues(),(s,a)=>this._formatInputValue(s,a))}_onNumberInput(e,i){this._draft.commitNumberInput(e,i.currentTarget,this._writeTracker.appliedValues(),(s,a)=>this._formatInputValue(s,a))}_discardChanges(){this._draft.discardAll(),this._actionError=null,De(this,['.us-disclosure-btn[aria-expanded="true"]',".us-disclosure-btn"])}_dismissActionError(){this._actionError=null,De(this,[".mv-confirm-bar .mv-btn-primary",".mv-confirm-bar .mv-btn-secondary",".us-disclosure-btn"])}_toggleSection(e){this._sectionsUserToggled=!0;let i=new Set(this._expandedSections);i.has(e)?i.delete(e):i.add(e),this._expandedSections=i}_toggleAllSections(e){this._sectionsUserToggled=!0;let i=e.length>0&&e.every(s=>this._expandedSections.has(s));this._expandedSections=i?new Set:new Set(e)}_displayUnit(e,i){return e==="min"&&ye(i)?"Min.":e}_formatValueWithUnit(e,i){let s=this._lang();if(i==="%")return z(e,0,s);let a=this._displayUnit(i,s);return`${$(e,s)}\xA0${a}`}_worstSectionWriteIssue(e,i){let s=null;for(let a of i){let r=(S(e,a)??N(e,a))?.write_status??null;if(de(r)){if(r==="failed")return"failed";s??=r}}return s}_sectionSummary(e,i,s){let a=this._lang(),r=l=>{let u=S(i,l);return u?P(u,this._draft.drafts,s):null},o=l=>l===null?"\u2014":$(l,a);switch(e){case"keypad":{let l=this._t("summary_keypad",{low:o(r("keypad_low_airflow")),med:o(r("keypad_medium_airflow")),high:o(r("keypad_high_airflow")),intensive:o(r("intensive_airflow")),duration:o(r("intensive_duration"))}),u=N(i,"keypad_enabled");return u&&J(u,this._draft.drafts,s)===!1?`${l} \xB7 ${this._t("summary_keypad_locked")}`:l}case"programs":{let l=0;return T(i,se)&&(l+=1),T(i,ae)&&(l+=1),T(i,re)&&(l+=1),this._t(l===1?"summary_programs_one":"summary_programs",{count:l})}case"cross_air":return this._t("summary_cross_air",{s_sup:o(r("cross_air_supply_mode_supply_airflow")),s_ext:o(r("cross_air_supply_mode_extract_airflow")),e_sup:o(r("cross_air_extract_mode_supply_airflow")),e_ext:o(r("cross_air_extract_mode_extract_airflow"))});case"standby":return this._t("summary_standby",{pause:o(r("standby_pause_time")),sample:o(r("standby_sample_time"))});case"sensors":{let l=[];if(i.supports_humidity_control){let p=r("humidity_starting_point");p!==null&&l.push(`${this._common("humidity")} ${z(p,0,a)}`)}if(i.supports_co2_control){let p=r("co2_starting_point");p!==null&&l.push(`${this._common("co2")} ${$(p,a)}\xA0ppm`)}let u=N(i,"two_sensor_voc_enabled");if(u){let p=J(u,this._draft.drafts,s);l.push(`${this._common("voc")} ${p?this._common("active"):this._common("mode_off")}`)}return l.join(" \xB7 ")}case"external_input":{let l=r("external_input_level");return l!==null?z(l,0,a):this._t("external_input_badge_enabled")}}}async _saveChanges(){let e=this._widget.hass,i=this._widget.data;if(!e||!i?.found||!this._isEffectiveAvailable(i)||!i.unit_key||!i.can_manage||this._saving||this._draft.invalidRawKeys.size>0||this._draft.hasIncompleteRawEdit())return;this._draft.markSubmitAttempted();let s=this._writeTracker.appliedValues();this._draft.flushPendingRaw(i,s);let a=mi(i,this._draft.drafts,s);if(a.length===0)return;let r=++this._saveGen,o=i,l={};for(let c of me(i))W(l,c.key,c.value);for(let c of _e(i))W(l,c.key,c.value);let u=hi(a),p={type:le.setUnitSettings,unit:i.unit_key,settings:u,language:this._lang()};i.entry_id&&(p.entry_id=i.entry_id),this._saving=!0,this._actionError=null,this._writeTracker.beginBatchSave(a.map(c=>c.key));try{if(await e.callWS(p),r!==this._saveGen||!this.isConnected||(this._draft.removeDraftKeys(a.map(b=>b.key)),this._writeTracker.recordSavedWrites(a,l,o,this._widget.data),!this._widget.isSubscribed&&(await this._widget.refresh(),r!==this._saveGen||!this.isConnected)))return;let c=this._widget.data,m=c?.found&&c!==o?a.some(b=>{let h=S(c,b.key)??N(c,b.key);return de(h?.write_status)}):!1,y=a.length,f=m?y===1?"toast_saved_with_issues_one":"toast_saved_with_issues":y===1?"toast_saved_one":"toast_saved";Ie(this._t(f,{count:y}),{host:this,kind:m?"warning":"success"})}catch(c){if(r!==this._saveGen||!this.isConnected)return;this._actionError=Ue(c,void 0,this._lang())}finally{r===this._saveGen&&(this._saving=!1,this._writeTracker.finishBatchSave())}}triggerRefresh(){let e=this._widget.data;!e?.found||!e.can_manage||!this._isEffectiveAvailable(e)||this._refreshing||this._saving||this._refreshSettings()}toggleCopyPanel(){let e=this._widget.data;!e?.found||!e.can_manage||e.copy_targets.length===0||!this._isEffectiveAvailable(e)||this._bulkCopy.running||this._toggleCopyPanel(e)}async _refreshSettings(){let e=this._widget.hass,i=this._widget.data;if(!e||!i?.found||!this._isEffectiveAvailable(i)||!i.unit_key||!i.can_manage||this._refreshing)return;let s=++this._refreshGen;this._refreshing=!0,this._actionError=null;let a={type:le.syncDeviceSettings,unit:i.unit_key,include_schedule:!1,language:this._lang()};i.entry_id&&(a.entry_id=i.entry_id);try{if(await e.callWS(a),s!==this._refreshGen||!this.isConnected||!this._widget.isSubscribed&&(await this._widget.refresh(),s!==this._refreshGen||!this.isConnected))return;Ie(this._t("refresh_toast"),{host:this,kind:"success"})}catch(r){if(s!==this._refreshGen||!this.isConnected)return;this._actionError=Ue(r,void 0,this._lang())}finally{s===this._refreshGen&&(this._refreshing=!1)}}async _startProgram(e){let i=this._widget.hass,s=this._widget.data,a=B(x(s?.entities,"operation_mode"));if(!(!i||!s||!this._isEffectiveAvailable(s)||!a||this._startingProgram)){this._startingProgram=e,this._actionError=null;try{if(await zt(i,"select","select_option",{entity_id:a,option:e}),!this.isConnected)return;this._widget.isSubscribed||await this._widget.refresh()}catch(r){if(!this.isConnected)return;this._actionError=Ue(r,void 0,this._lang())}finally{this._startingProgram=null}}}_toggleCopyPanel(e){let i=!this._copyOpen;if(!(i&&!this._isEffectiveAvailable(e))){if(!i){this._closeCopyPanel(!0);return}this._copyOpen=!0,this._copyGroupIds.size===0&&(this._copyGroupIds=new Set(we(e).map(s=>s.id))),De(this,[".us-copy-panel button[data-copy-target]:not(:disabled)",".us-copy-panel button:not(:disabled)",".us-copy-close"])}}_toggleCopyTarget(e){let i=new Set(this._copyTargets);i.has(e)?i.delete(e):i.add(e),this._copyTargets=i}_toggleSelectAllCopyTargets(e){let i=e.copy_targets.filter(a=>a.available).map(a=>a.key),s=i.length>0&&i.every(a=>this._copyTargets.has(a));this._copyTargets=s?new Set:new Set(i)}_toggleCopyGroup(e){let i=new Set(this._copyGroupIds);i.has(e)?i.delete(e):i.add(e),this._copyGroupIds=i}_cancelCopy(){this._bulkCopy.cancel()}async _runSequentialCopy(){let e=this._widget.hass,i=this._widget.data;if(!e||!i?.found||!this._isEffectiveAvailable(i)||!i.unit_key||!i.can_manage||this._bulkCopy.running||this._draft.hasUnsavedChanges(i,this._writeTracker.appliedValues()))return;let s=i.copy_targets.filter(c=>c.available&&this._copyTargets.has(c.key));if(s.length===0)return;let a=we(i),r=[];for(let c of a)this._copyGroupIds.has(c.id)&&r.push(...c.backendGroups);let o=i.unit_key,l=i.entry_id;this._actionError=null;let u=await this._bulkCopy.run(s,async c=>{if(!this._widget.data?.can_manage||!this.isConnected)return{aborted:!1,copiedCount:0,clampedCount:0,unsupportedCount:0,skippedCount:0,warningCount:0,error:null,cancelledMidStep:!0};let m=this._widget.hass;if(!m)return{aborted:!1,copiedCount:0,clampedCount:0,unsupportedCount:0,skippedCount:0,warningCount:0,error:null,cancelledMidStep:!0};let y={type:le.copyDeviceSettings,source_unit:o,target_units:[c.key],language:this._lang()};r.length>0&&(y.groups=r),l&&(y.entry_id=l);let f=await m.callWS(y);return Zt(f)});if(u.outcome==="reset"||!this.isConnected)return;if(u.outcome==="error"){this._actionError=ei(u,this._lang());return}let p=Jt(u,this._lang(),{success:c=>this._t(c===1?"copy_toast_done_one":"copy_toast_done",{count:c}),cancelled:(c,m)=>this._t("copy_toast_cancelled",{done:c,total:m})});(u.outcome==="success"||u.outcome==="partial_warnings")&&this._closeCopyPanel(!1),p&&Ie(p.message,{host:this,kind:p.kind})}_formatIssue(e){let i=this._lang();if(e.kind==="min_exceeds_max"){if(e.curve==="temperature")return this._t("validation_temp_min_exceeds_max",{min:F(e.min,1,i),max:F(e.max,1,i)});let p=e.curve==="co2"?this._t("co2_curve_title"):this._t("humidity_curve_title");return this._t("validation_min_exceeds_max",{curve:p,min:$(e.min,i),max:$(e.max,i)})}let s=this._displayUnit(e.unit,i),a=s==="%"&&!ye(i)?"":"\xA0",r=e.unit==="\xB0C",o=r?F(e.min,1,i):$(e.min,i),u=`${r?F(e.max,1,i):$(e.max,i)}${a}${s}`;return this._t("validation_out_of_range",{field:this._scopedFieldLabel(e.fieldKey),min:o,max_with_unit:u})}_sectionsView(e){return{host:this,uid:this._uid,lang:this._lang(),imperialTemp:Rt(this._widget.hass)==="\xB0F",drafts:this._draft.drafts,editingRaw:this._draft.editingRaw,saving:this._saving,startingProgram:this._startingProgram,expandedSections:this._expandedSections,effectiveAvailable:e,curveWidth:this._cardWidth>0?Math.max(240,Math.min(740,this._cardWidth-36)):280,t:(i,s)=>this._t(i,s),common:i=>this._common(i),fieldLabel:i=>this._fieldLabel(i),scopedFieldLabel:i=>this._scopedFieldLabel(i),displayUnit:(i,s)=>this._displayUnit(i,s),formatValueWithUnit:(i,s)=>this._formatValueWithUnit(i,s),formatInputValue:(i,s)=>this._formatInputValue(i,s),worstSectionWriteIssue:(i,s)=>this._worstSectionWriteIssue(i,s),isConfirmedVisible:i=>this._writeTracker.isConfirmedVisible(i),sectionSummary:(i,s,a)=>this._sectionSummary(i,s,a),onStep:(i,s)=>this._onStep(i,s),onQuickChip:(i,s)=>this._onQuickChip(i,s),onSliderPreview:(i,s)=>this._onSliderPreview(i,s),onSliderCommit:(i,s)=>this._onSliderCommit(i,s),onSliderCancel:i=>this._onSliderCancel(i),onSwitchToggle:i=>this._onSwitchToggle(i),onNumberTyping:(i,s)=>this._onNumberTyping(i,s),onNumberKeyDown:(i,s)=>this._onNumberKeyDown(i,s),onNumberBlur:(i,s)=>this._onNumberBlur(i,s),onNumberInput:(i,s)=>this._onNumberInput(i,s),onStartProgram:i=>{this._startProgram(i)},onToggleSection:i=>this._toggleSection(i)}}_isControlSettingsWarming(e){return e.available&&e.initializing===!0&&e.gateway_connected!==!1&&!e.control_settings_available}_headerBadgeTone(e){if(!this._isEffectiveAvailable(e))return e.gateway_connected===!1||e.initializing===!0?"off":"warn";if((e.supports_humidity_control||e.supports_co2_control)&&!e.control_settings_available&&!this._isControlSettingsWarming(e))return"warn";if(e.supports_humidity_control&&$e("humidity",e.operation_mode)||e.supports_co2_control&&$e("co2",e.operation_mode))return"ok";let a=B(e.operation_mode);return a==="off"||a==="inactive"?"off":"primary"}_renderHeader(e){if(this._config.show_header===!1)return d;let i=this._config.show_unit_badge!==!1,s=this._config.show_profile_badge===!0,a=e.gateway_connected===!1,r=this._isEffectiveAvailable(e),o=!e.available&&e.initializing===!0&&!a,l=r?d:a?_`
            <span class="mv-chip is-compact is-muted" title=${this._t("gateway_offline")}>
              <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
              <span>${this._common("gateway_offline")}</span>
            </span>
          `:o?_`
              <span class="mv-chip is-compact is-muted" title=${this._common("initializing_detail")}>
                <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                <span>${this._common("initializing")}</span>
              </span>
            `:_`
              <span class="mv-chip is-compact is-warn" title=${this._t("unit_offline")}>
                <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
                <span>${this._common("unavailable")}</span>
              </span>
            `,u=!!(!r||i&&e.name||s&&e.profile_label);return qt({icon:"mdi:tune-variant",badgeTone:this._headerBadgeTone(e),title:this._t("title_device_settings"),heading:!0,trailing:u?_`
            <span class="us-header-meta">
              ${l}
              ${i&&e.name?_`<span class="mv-chip is-compact us-unit-name"
                      ><span class="mv-chip-truncate">${e.name}</span></span
                    >`:d}
              ${s&&e.profile_label?_`<span class="mv-chip">${e.profile_label}</span>`:d}
            </span>
          `:d})}_renderToolbar(e,i,s,a){let r=i.length>0&&i.every(v=>this._expandedSections.has(v)),o=e.device_settings_total_count>0&&e.device_settings_synced_count<e.device_settings_total_count,l=this._refreshing?"is-info":o?"is-warn":"",u=this._refreshing?"mdi:progress-clock":"mdi:alert-outline",p=this._refreshing?this._t("refreshing"):o?this._t("sync_status_pending",{synced:e.device_settings_synced_count,total:e.device_settings_total_count}):"",c=this._config.hide_toolbar_actions===!0,m=!s&&i.length>0,y=e.can_manage&&!c,f=e.can_manage&&e.copy_targets.length>0&&!c,b=c&&e.can_manage&&e.copy_targets.length>0&&this._copyOpen,h=this._isEffectiveAvailable(e);if(!p&&!m&&!y&&!f&&!b)return d;let g=yi({panelId:`${this._uid}-copy-panel`,data:e,copyOpen:this._copyOpen,copying:this._bulkCopy.running,cancelling:this._bulkCopy.cancelling,hasUnsavedChanges:a,copyTargets:this._copyTargets,copyGroupIds:this._copyGroupIds,copyDone:this._bulkCopy.currentStep,copyTotal:this._bulkCopy.total,effectiveAvailable:h,t:(v,w)=>this._t(v,w),common:v=>this._common(v),onClose:()=>this._closeCopyPanel(!c),onToggleSelectAll:()=>this._toggleSelectAllCopyTargets(e),onToggleTarget:v=>this._toggleCopyTarget(v),onToggleGroup:v=>this._toggleCopyGroup(v),onCancelCopy:()=>this._cancelCopy(),onRunCopy:()=>{this._runSequentialCopy()}});return _`
      <div class="us-toolbar">
        ${p?_`<span class="mv-chip is-compact ${l} us-sync-status">
                <ha-icon icon=${u} aria-hidden="true"></ha-icon>
                <span>${p}</span>
              </span>`:d}
        ${m||y||f?_`
                <span class="us-toolbar-actions">
                  ${m?_`
                          <button
                            type="button"
                            class="mv-chip us-toolbar-btn"
                            data-action="toggle-all"
                            aria-expanded=${r?"true":"false"}
                            @click=${()=>this._toggleAllSections(i)}
                          >
                            ${this._t(r?"collapse_all":"expand_all")}
                          </button>
                        `:d}
                  ${y?_`
                          <button
                            type="button"
                            class="mv-chip us-toolbar-btn"
                            data-action="refresh"
                            aria-busy=${this._refreshing?"true":d}
                            ?disabled=${!h||this._refreshing||this._saving}
                            @click=${()=>{this._refreshSettings()}}
                          >
                            <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
                            <span>${this._t("refresh_btn")}</span>
                          </button>
                        `:d}
                  ${f?_`
                          <span class="us-copy-anchor" data-menu="copy">
                            <button
                              type="button"
                              class="mv-chip us-toolbar-btn ${this._copyOpen?"is-active":""}"
                              data-action="copy"
                              aria-expanded=${this._copyOpen?"true":"false"}
                              aria-controls=${this._copyOpen?`${this._uid}-copy-panel`:d}
                              ?disabled=${!h||this._bulkCopy.running}
                              @click=${()=>this._toggleCopyPanel(e)}
                            >
                              <ha-icon icon="mdi:content-copy" aria-hidden="true"></ha-icon>
                              <span>${this._t("copy_btn")}</span>
                            </button>
                            ${g}
                          </span>
                        `:d}
                </span>
              `:b?_`<span class="us-copy-anchor is-inline" data-menu="copy">${g}</span>`:d}
      </div>
    `}_renderActionErrorBox(e,i){return jt({message:this._actionError,actionsClass:"us-error-actions",retry:e?{label:this._common("retry"),onRetry:()=>{this._saveChanges()},disabled:this._saving||!i,busy:this._saving}:null,dismissLabel:this._common("close"),onDismiss:this._dismissActionError})}_renderSaveBar(e,i,s){return e===0&&!this._saving?d:_`
      <div
        class="mv-confirm-bar ${i?"is-danger":""}"
        role="region"
        aria-label=${this._t("save_changes")}
      >
        <span class="us-save-summary">
          ${this._saving?this._common("pending"):this._t(e===1?"unsaved_changes_one":"unsaved_changes",{count:e})}
        </span>
        <span class="mv-confirm-actions">
          <button
            type="button"
            class="mv-btn-secondary"
            ?disabled=${this._saving}
            @click=${this._discardChanges}
          >
            ${this._t("discard")}
          </button>
          <button
            type="button"
            class="mv-btn-primary"
            aria-busy=${this._saving?"true":d}
            ?disabled=${this._saving||!s}
            @click=${()=>{this._saveChanges()}}
          >
            <ha-icon icon="mdi:content-save-outline" aria-hidden="true"></ha-icon>
            <span>
              ${this._t(e===1?"save_changes_count_one":"save_changes_count",{count:e})}
            </span>
          </button>
        </span>
      </div>
    `}render(){let e=this._widget.data,i=this._widget.error,s=Ht({loading:!e,hasData:!!e,error:i,errorFirst:!0,lang:this._lang(),skeletonHeights:this._config.default_expand_curves?[18,104,64]:[18,48,48,48,40],onRetry:this._widget.retry,emptyMessage:e&&!e.found?this._common("unit_not_found"):null,emptyIcon:"mdi:tune-variant"});if(s)return s;let a=e,r=this._writeTracker.appliedValues(),o=this._draft.dirtyKeys(a,r),l=new Set(o),{strictIssues:u,visibleIssues:p}=this._draft.computeValidation(a,r),c=new Set;for(let k of p)k.kind==="out_of_range"?c.add(k.fieldKey):k.curve==="temperature"?(c.add(ie),c.add(ne)):(c.add(`${k.curve}_min_level`),c.add(`${k.curve}_max_level`));let m=this._isEffectiveAvailable(a),y=m&&a.can_manage&&o.length>0&&u.length===0&&!this._draft.hasIncompleteRawEdit()&&o.every(k=>{let Y=S(a,k);if(Y)return he(a,Y,this._draft.drafts,r);let Q=N(a,k);return!!(Q&&ke(a,Q,r))}),f=Se(a),b=this._config.active_section,h=b==="external_input"?"external_input":b&&f.length>0?f.includes(b)?b:f[0]:null,g=a.supports_humidity_control||a.supports_co2_control,v=h?h==="sensors":this._expandedSections.has("sensors"),w=`${this._uid}-validation-alert`,E=B(a.operation_mode)??null,U=E==="manual"||E==="unbalanced",C=E==="off"||E==="inactive",D=g&&m&&a.control_settings_available,A=v&&D?U?"manual_mode_hint":C?"off_mode_hint":null:null,R=this._config.show_header!==!1,G=!a.available&&a.initializing===!0&&a.gateway_connected!==!1,M=this._isControlSettingsWarming(a),O=m?a.can_manage?g&&!a.control_settings_available&&!M?q({severity:"warning",icon:"mdi:clock-alert-outline",title:this._t("control_unavailable")}):d:q({severity:"info",icon:"mdi:shield-lock-outline",title:this._t("readonly_admin_hint"),titleClass:"us-mode-hint-text"}):R?d:G?q({severity:"info",icon:"mdi:progress-clock",title:this._common("initializing"),detail:this._common("initializing_detail")}):q({severity:"error",icon:"mdi:lan-disconnect",title:this._t(a.gateway_connected===!1?"gateway_offline":"unit_offline")}),j=this._sectionsView(m),K={data:a,applied:r,dirtyKeySet:l,invalidKeys:c,alertId:w},I=this._draft.hasUnsavedChanges(a,r);return _`
      <ha-card>
        ${this._renderHeader(a)}

        <div class="mv-stack">
          ${Yt(i,this._common("retry"),this._widget.retry)}
          ${this._renderToolbar(a,f,h!==null,I)}
          ${fe({role:"status",politeness:"polite",extraClass:"mv-alert-stack",content:O})}
          ${fe({role:"status",politeness:"polite",content:A?q({severity:"info",icon:"mdi:information-outline",title:this._t(A),titleClass:"us-mode-hint-text"}):d})}

          <div
            id=${w}
            class="mv-live-region mv-alert-stack${p.length>0?"":" is-empty"}"
            role="alert"
            aria-live="assertive"
            aria-atomic="true"
          >
            ${p.map(k=>q({severity:"error",title:this._formatIssue(k)}))}
          </div>

          ${f.length===0?Ke(this._t("unsupported_curves")):h!==null?_`
                    <div class="us-single-section">
                      ${Ri(h,K,j)}
                    </div>
                  `:_`
                    <div class="us-flat-list">
                      ${f.map(k=>Ci(k,K,j))}
                    </div>
                  `}

          ${h===null?Ti(a,(k,Y)=>this._t(k,Y)):d}

          ${fe({role:"alert",politeness:"assertive",content:this._renderActionErrorBox(o.length>0,y)})}

          ${fe({role:"status",politeness:"polite",atomic:!1,content:this._renderSaveBar(o.length,p.length>0,y)})}
        </div>
      </ha-card>
    `}};export{Ui as MeltemUnitSettingsCard};
