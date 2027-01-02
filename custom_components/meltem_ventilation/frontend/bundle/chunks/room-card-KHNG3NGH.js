// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as le}from"./chunk-I3KXGHNZ.js";import{a as $t,d as Ct}from"./chunk-JPR4MEZX.js";import"./chunk-EBRYQHH6.js";import{a as Dt}from"./chunk-KEK3GS4B.js";import"./chunk-RJHOW76G.js";import{a as Tt,b as Rt,c as Mt,i as Qe,j as xe,k as Ee,l as Ot}from"./chunk-I7B7RMVY.js";import{Aa as re,Ba as It,C as xt,Ca as Lt,G as kt,H as je,K as J,N as we,O as se,P as Z,Q as qe,R as Ae,S as Pt,T as ee,U as St,V as At,b as ft,ba as te,c as d,ca as me,da as Ze,ea as Ye,f as g,fa as fe,ga as Oe,ha as Xe,ia as ie,p as Ue,pa as pe,q as Se,qa as Ie,ra as Le,v as _t,va as De,w as gt,x as yt,xa as Et,y as bt,z as wt,za as Ve}from"./chunk-EXCYIKYG.js";import{d as ht}from"./chunk-6DAAAUC2.js";import{b as y,c as _,j as be,m as pt,n as de,o as vt,p as G,r as oe,w as Ne,z as Ge}from"./chunk-ESRFGHRV.js";var He=40,Ht="meltem_room_last_airflow:",ke=2,Oi=30;function ce(t){let n=y(t);return n!==null&&n>=0?n:null}function Y(t){let n=y(t);return n!==null?Math.max(0,Math.round(n)):null}function Bt(t){if(!Number.isFinite(t))return 100;let n=Math.round(t);return n>0?n:100}function _e(t){return t.layout==="tile"||t.layout==="compact"?t.layout:"full"}function Wt(t){return t.kpi_mode==="all"||t.kpi_mode==="overview"||t.kpi_mode==="air_quality"||t.kpi_mode==="none"?t.kpi_mode:t.show_kpis===!1?"none":"all"}function Ft(t,n){let e=L(He,n),i=t?.trim();if(!i||typeof localStorage>"u")return e;try{let o=localStorage.getItem(`${Ht}${i}`);if(o===null)return e;let a=L(Number(o),n);return a>0?a:e}catch{return e}}function zt(t,n,e){let i=t?.trim();if(!i||typeof localStorage>"u")return;let o=L(n,e);if(!(o<=0))try{localStorage.setItem(`${Ht}${i}`,String(o))}catch{}}function L(t,n){let e=Bt(n);return Number.isFinite(t)?Math.min(e,Math.max(0,Math.round(t))):0}function Je(t,n){let e=Bt(n),i=L(t,e);return i<=0?0:i>=e?100:Math.min(100,Math.max(1,Math.floor(i*100/e)))}function Kt(t,n){if(n!==null)return n;if(t.airflow_linked)return!1;let{supply:e,extract:i,known:o}=K(t);return o&&e!==i}function K(t){let n=y(t.supply_level)??y(t.supply_measured),e=y(t.extract_level)??y(t.extract_measured),i=n!==null?L(n,t.max_airflow):null,o=e!==null?L(e,t.max_airflow):null;return{supply:i,extract:o,known:i!==null&&o!==null}}function et(t){let n=y(t.supply_measured),e=y(t.extract_measured);if(n!==null&&e!==null)return Math.max(0,Math.round((n+e)/2));let i=n??e;return i!==null?Math.max(0,Math.round(i)):null}function ge(t){let n=y(t.supply),e=y(t.extract);if(n!==null&&e!==null)return Math.max(0,Math.round((n+e)/2));let i=n??e;return i!==null?Math.max(0,Math.round(i)):0}function ae(t){if(t.intensive_active||t.external_override_active||se(t.operation_mode))return!1;if(t.operation_mode?.trim()==="off")return!0;let{supply:n,extract:e,known:i}=K(t);return i&&n===0&&e===0}function C(t){return t.available&&t.gateway_connected!==!1}function U(t){return t.initializing===!0&&!t.available&&t.gateway_connected!==!1}function Be(t){return!C(t)||t.write_status==="failed"||t.alerts.some(n=>n.severity==="error")}function tt(t,n){return!C(t)&&t.gateway_connected===!1&&n!=="full"&&t.write_status!=="failed"&&!t.alerts.some(e=>e.severity==="error"&&e.code!=="unit_offline")}function Te(t,n,e){return C(t)&&t.frost_protection_active===!0&&n!==e}function Nt(t,n="full"){return U(t)||tt(t,n)?"grey":Be(t)?"red":t.frost_protection_active?"blue":t.intensive_active||t.external_override_active||Z(t.write_status)||t.filter_change_due===!0||t.alerts.some(e=>e.severity==="warning")?"amber":ae(t)?"grey":"green"}function Gt(t,n="full"){return U(t)||tt(t,n)?"off":Be(t)?"error":t.frost_protection_active===!0?"info":t.intensive_active===!0?"intensive":t.external_override_active===!0||Z(t.write_status)||t.filter_change_due===!0||t.alerts.some(e=>e.severity==="warning")?"warn":ae(t)?"off":"fan"}function Ei(t,n=!1){if(Be(t)||t.frost_protection_active===!0||ae(t))return null;let e=t.level_source==="pending"||n,i=e?ce(t.supply_level)??ce(t.supply_measured):ce(t.supply_measured),o=e?ce(t.extract_level)??ce(t.extract_measured):ce(t.extract_measured);return i!==null&&o!==null?Math.max(i,o):i??o}function Ut(t,n=!1,e="full"){if(U(t))return{icon:"mdi:progress-clock",playbackRate:0};if(tt(t,e))return{icon:"mdi:lan-disconnect",playbackRate:0};if(Be(t))return{icon:"mdi:fan-alert",playbackRate:0};if(t.frost_protection_active===!0)return{icon:"mdi:snowflake-alert",playbackRate:0};if(ae(t))return{icon:"mdi:fan-off",playbackRate:0};let i=Ei(t,n),o=$t(i,t.max_airflow);return o>0?{icon:"mdi:fan",playbackRate:o}:t.intensive_active?{icon:"mdi:fan-plus",playbackRate:0}:se(t.operation_mode)?{icon:"mdi:fan-auto",playbackRate:0}:{icon:"mdi:fan",playbackRate:0}}function jt(t,n,e="full"){if(!C(t))return t.gateway_connected===!1?{label:n.gateway_offline,tone:e==="full"?"error":"neutral",icon:"mdi:lan-disconnect"}:U(t)?{label:n.initializing,tone:"neutral",icon:"mdi:progress-clock"}:{label:n.unavailable,tone:"error",icon:"mdi:lan-disconnect"};if(t.intensive_active)return{label:n.intensive,tone:"intensive",icon:"mdi:fan-plus"};if(t.external_override_active)return{label:n.external_override,tone:"warn",icon:"mdi:electric-switch-closed"};switch(t.operation_mode?.trim()){case"humidity_control":return{label:n.humidity,tone:"info",icon:"mdi:water-percent"};case"co2_control":return{label:n.co2,tone:"info",icon:"mdi:molecule-co2"};case"automatic":return{label:n.mode_automatic,tone:"info",icon:"mdi:fan-auto"};case"interval":return{label:n.mode_interval,tone:"info",icon:"mdi:timer-sync-outline"};case"temperature_program":return{label:n.mode_temperature_program,tone:"info",icon:"mdi:thermometer-auto"};case"night_ventilation":return{label:n.mode_night_ventilation,tone:"info",icon:"mdi:weather-night"};case"unbalanced":return{label:n.mode_unbalanced,tone:"info",icon:"mdi:swap-horizontal"};case"off":return{label:n.mode_off,tone:"neutral",icon:"mdi:power"};default:{let{supply:i,extract:o,known:a}=K(t);return i===null&&o===null?{label:n.unknown,tone:"neutral",icon:"mdi:help-circle-outline"}:a&&i===0&&o===0?{label:n.mode_off,tone:"neutral",icon:"mdi:power"}:a&&i!==o?{label:n.mode_unbalanced,tone:"info",icon:"mdi:swap-horizontal"}:{label:n.mode_manual,tone:"neutral",icon:"mdi:fan"}}}}function We(t){return t==="pending"||t==="confirmed"}var Ii=3e4,Li=6e4;function it(t,n){if(t.write_status!=="confirmed"||!t.write_status_at)return 0;let e=Date.parse(t.write_status_at);if(!Number.isFinite(e)||!Number.isFinite(n))return 0;let i=n-e;if(i<-Li)return 0;let o=Ii-Math.max(0,i);return Math.max(0,o)}function nt(t,n,e,i,o,a){if(!C(t)||o||a||i==="pending_balanced"||t.level_source==="measured")return null;let r=Y(e),l=y(n);return r===null||l===null?null:Math.abs(r-l)>=ke?r:null}function qt(t,n,e,i,o){if(!C(t)||o||i==="pending_balanced"||t.level_source==="measured")return null;let a=Y(t.supply_measured),r=Y(t.extract_measured),l=y(n.supply),s=y(n.extract),m=a!==null&&r!==null&&Math.abs(a-r)>=ke;if(!(e||l!==s||m)){let h=a!==null&&r!==null?Math.round((a+r)/2):a??r;return h===null||l===null?null:Math.abs(h-l)>=ke?String(h):null}let f=a!==null&&l!==null&&Math.abs(a-l)>=ke,v=r!==null&&s!==null&&Math.abs(r-s)>=ke;if(!f&&!v)return null;let c=a!==null?String(a):"\u2014",u=r!==null?String(r):"\u2014";return`${c}/${u}`}function Zt(t,n,e,i){if(n!==null)return n;if(e===null&&i===null)return null;let o=Y(t.supply_measured),a=Y(t.extract_measured);if(o!==null&&a!==null&&o===a)return String(o);let r=o!==null?String(o):"\u2014",l=a!==null?String(a):"\u2014";return`${r}/${l}`}function Yt(t,n,e,i){if(!C(t))return{mode:"unavailable",primary:"\u2014",secondary:i.m3h_unit,supplyText:null,extractText:null,supplyValue:null,extractValue:null,balanceDelta:null};let o=K(t),a=y(n.supply),r=y(n.extract),l=a!==null?L(a,t.max_airflow):null,s=r!==null?L(r,t.max_airflow):null,m=l??o.supply,p=s??o.extract;if(m===null&&p===null)return{mode:"unknown",primary:"\u2014",secondary:i.m3h_unit,supplyText:null,extractText:null,supplyValue:null,extractValue:null,balanceDelta:null};if(e||m!==p){let v=o.supply!==null&&o.extract!==null?o.supply-o.extract:null,c=v===null?null:v===0?i.balanced:vt(v,!0),u=m!==null?String(m):"\u2014",h=p!==null?String(p):"\u2014";return{mode:"split",primary:`${u}/${h}`,secondary:i.m3h_unit,supplyText:`${u} \u2191`,extractText:`${h} \u2193`,supplyValue:m,extractValue:p,balanceDelta:c}}let f=et(t);return l===null&&s===null&&t.level_source==="pending"&&f!==null&&f!==m?{mode:"pending_balanced",primary:`${f} \u2192 ${m}`,secondary:i.m3h_unit,supplyText:null,extractText:null,supplyValue:m,extractValue:p,balanceDelta:null}:{mode:"balanced",primary:String(m),secondary:i.m3h_unit,supplyText:null,extractText:null,supplyValue:m,extractValue:p,balanceDelta:null}}function Xt(t,n,e,i){return Pt(t,n,i,{showConfirmed:e})}function Qt(t,n){if(n)return{kind:"error"};let e=y(t);if(e!==null){let i=Math.round(e);if(i<=0)return{kind:"error"};if(i<=Oi)return{kind:"warn",days:i}}return{kind:"neutral"}}function Jt(t,n){return Qt(t,n).kind}function ei(t,n,e){switch(t){case"fans_stopped":return n.hrv_fans_stopped;case"temperature_spread_too_small":return e.hrv_spread_small;case"missing_readings":return n.hrv_missing;default:return null}}function ot(t){let n=t.operation_mode_options.length>0?t.operation_mode_options:t.sensor_control_options,e=new Set,i=[];for(let o of n){let a=typeof o=="string"?o.trim():"";!a||a==="inactive"||e.has(a)||(e.add(a),i.push(a))}return i}function ti(t,n){switch(t){case"humidity_control":return n.humidity;case"co2_control":return n.co2;case"automatic":return n.mode_automatic;case"interval":return n.mode_interval;case"temperature_program":return n.mode_temperature_program;case"night_ventilation":return n.mode_night_ventilation;default:return t}}function ii(t){switch(t){case"humidity_control":return"mdi:water-percent";case"co2_control":return"mdi:molecule-co2";case"automatic":return"mdi:fan-auto";case"interval":return"mdi:timer-sync-outline";case"temperature_program":return"mdi:thermometer-auto";case"night_ventilation":return"mdi:weather-night";default:return"mdi:tune-variant"}}function rt(t,n){switch(t){case"low":return n.preset_low;case"medium":return n.preset_medium;case"high":return n.preset_high;default:return t}}function at(t,n,e){let i;switch(t){case"low":i=n.preset_low_airflow;break;case"medium":i=n.preset_medium_airflow;break;case"high":i=n.preset_high_airflow;break;default:return null}let o=Y(i);return o===null?null:`${o}\xA0${e.m3h_unit}`}function ni(t,n,e){let i=Y(t.preset_intensive_airflow);if(i===null)return null;let o=Y(t.preset_intensive_duration);return o!==null&&o>0?ee(n.preset_intensive_meta,{airflow:i,duration:o}):`${i}\xA0${e.m3h_unit}`}function lt(t){switch(t){case"low":return"mdi:fan-speed-1";case"medium":return"mdi:fan-speed-2";case"high":return"mdi:fan-speed-3";default:return"mdi:fan"}}function Fe(t,n,e){return t.preset_options.length>0||n.length>0||!!e}function Re(t,n,e,i,o){if(!e||i||o||t.intensive_active||t.external_override_active===!0||n.known&&n.supply!==n.extract)return null;let a=t.preset_mode?.trim();return!a||!t.preset_options.includes(a)?null:a}function oi(t,n,e,i,o,a,r){if(!e)return{icon:"mdi:tune-variant",label:r.operation_mode,meta:null,tone:"neutral",isPresetActive:!1};if(t.external_override_active===!0)return{icon:"mdi:electric-switch-closed",label:r.external_override,meta:null,tone:"warn",isPresetActive:!1};if(o)return{icon:a.icon,label:a.label,meta:null,tone:"info",isPresetActive:!1};let l=Re(t,n,e,i,o);return l!==null?{icon:lt(l),label:rt(l,r),meta:at(l,t,r),tone:"neutral",isPresetActive:!0}:i?{icon:"mdi:power",label:r.mode_off,meta:null,tone:"neutral",isPresetActive:!1}:n.known&&n.supply!==n.extract||t.operation_mode?.trim()==="unbalanced"?{icon:"mdi:swap-horizontal",label:r.mode_unbalanced,meta:null,tone:"info",isPresetActive:!1}:n.supply===null&&n.extract===null&&!t.intensive_active?{icon:"mdi:help-circle-outline",label:r.unknown,meta:null,tone:"neutral",isPresetActive:!1}:{icon:"mdi:fan",label:r.mode_manual,meta:null,tone:"neutral",isPresetActive:!1}}function ri(t,n,e){return St(t.dehumidification_possible,t.absolute_humidity_supply_air,t.absolute_humidity_extract_air,n,e)}function ze(t,n){return t==="elevated"?"warn":t==="high"?n===!1?"warn":"error":"neutral"}function ai(t,n,e,i="\xB0C"){let o=y(t);return o===null?null:n.dew_point_short.replaceAll("{value}",oe(o,1,e,i))}function li(t,n,e,i="\xB0C",o){let a=o?.trim()||"",r=y(t),l=r!==null?n.dew_point_label.replaceAll("{value}",oe(r,1,e,i)):"";return a&&l?`${a}${pt(e)}${l}`:a||l||null}function si(t,n,e,i="\xB0C"){if(!C(t)||t.mold_risk!=="elevated"&&t.mold_risk!=="high")return null;let o=t.mold_risk_extract_air_moving===!1,a=ze(t.mold_risk,t.mold_risk_extract_air_moving),r=t.mold_risk==="high"?n.mold_risk_high:n.mold_risk_elevated,l=o?n.mold_risk_stopped_suffix.replaceAll("{label}",r):r,s=oe(t.dew_point_extract_air,1,e,i),m=y(t.mold_risk_surface_rh),p=y(t.mold_risk_dew_point_margin_k),f;t.mold_risk_basis==="surface_temperature"&&m!==null&&p!==null?f=ee(n.mold_risk_tooltip_surface,{surface_rh:de(m,0,e),margin:be(p,1,e),dew_point:s}):f=ee(n.mold_risk_tooltip_extract,{rh:de(t.humidity_extract_air,0,e),dew_point:s});let v=o?`${f} ${n.mold_risk_tooltip_stopped}`:f;return{level:t.mold_risk,label:l,tone:a,stopped:o,icon:"mdi:water-alert-outline",tooltip:v}}function mi(t,n,e){if(!C(t)||ae(t))return null;let i=ce(t.air_change_rate);if(i===null||i<=0)return null;let o=be(i,2,e),a=n.air_change_rate_label.replaceAll("{rate}",o),r=ce(t.room_volume_m3),l=r!==null&&r>0?ee(n.air_change_rate_tooltip,{rate:o,volume:Number.isInteger(r)?be(r,0,e):be(r,1,e)}):null;return{heading:n.air_change_rate_heading,label:a,icon:"mdi:weather-windy",tooltip:l}}function st(t,n){let e=n.trim();if(!e)return t;let i=`${e}: `;return t.startsWith(i)?t.slice(i.length):t}function Vt(t){return t==="error"?0:t==="warn"?1:2}function Di(t){return t.severity==="error"?"mdi:alert-circle-outline":t.code==="unit_frost"?"mdi:snowflake-alert":t.code==="unit_filter"?"mdi:air-filter":t.severity==="warning"?"mdi:alert-outline":"mdi:information-outline"}function ci(t,n,e,i){let o=[];for(let s of t.alerts){if(s.code==="unit_offline")continue;let m=s.severity==="error"?"error":s.severity==="warning"?"warn":"info";o.push({severity:m,icon:Di(s),text:st(s.title,t.name),entityId:s.entity_id})}if(i&&Z(i.status)){let s=i.status==="failed"?"error":"warn",m=i.detail?`${i.label}: ${i.detail}`:i.label,p=t.entities.supply_level??t.entities.extract_level??null;o.push({severity:s,icon:i.icon,text:m,entityId:p})}if(!t.alerts.some(s=>s.code==="unit_filter")){let s=Qt(t.days_until_filter_change,t.filter_change_due);if(s.kind!=="neutral"){let m=t.entities.days_until_filter_change??t.entities.filter_change_due??null;o.push({severity:s.kind,icon:"mdi:air-filter",text:s.kind==="error"?n.filter_due:e.filter_days.replaceAll("{days}",String(s.days)),entityId:m})}}if(o.length===0)return null;o.sort((s,m)=>Vt(s.severity)-Vt(m.severity));let r=o[0],l=o.find(s=>s.entityId!==null)?.entityId??null;return{severity:r.severity,icon:r.icon,label:o.map(s=>s.text).join(" \xB7 "),count:o.length,entityId:l}}function ui(t,n,e,i,o="\xB0C",a){if(e==="none")return[];let r=[],l=e==="all"||e==="overview",s=y(t.extract_air_temperature);l&&s!==null&&r.push({key:"room_temp",icon:"mdi:home-thermometer-outline",label:n.room,value:oe(s,1,i,o),entityId:t.entities.extract_air_temperature,tone:"neutral"});let m=y(t.humidity_extract_air);if(l&&t.supports_humidity&&m!==null){let u=C(t)?ze(t.mold_risk,t.mold_risk_extract_air_moving):"neutral",h=u!=="neutral"&&a?t.mold_risk==="high"?a.mold_risk_high:a.mold_risk_elevated:void 0;r.push({key:"humidity",icon:u!=="neutral"?"mdi:water-alert-outline":"mdi:water-percent",label:n.humidity,value:de(m,0,i),entityId:t.entities.humidity_extract_air,tone:u,...h?{srStatus:h}:{}})}let p=Y(t.co2_extract_air);t.supports_co2&&p!==null&&r.push({key:"co2",icon:"mdi:molecule-co2",label:n.co2,value:`${p}\xA0ppm`,entityId:t.entities.co2_extract_air,tone:Ae(p)});let f=Y(t.voc_supply_air),v=f??Y(t.voc_extract_air),c=f!==null?t.entities.voc_supply_air:t.entities.voc_extract_air;return r.length<3&&t.supports_voc&&v!==null&&r.push({key:"voc",icon:"mdi:air-purifier",label:n.voc,value:`${v}\xA0ppm`,entityId:c,tone:"neutral"}),r}function pi(t,n){let e=t.trim();return e?`${e} ${n}`:n}function mt(t,n){let{headline:e,splitAriaLabel:i}=t,o=n==="tile"?"mv-tile-flow is-split":"mv-split-readout",a=n==="tile"?"mv-tile-split-num":"mv-supply-val",r=n==="tile"?"mv-tile-split-num":"mv-extract-val",l=n==="tile"?"mv-tile-split-sep":"mv-hero-sep",s=n==="tile"?"mv-tile-unit":"mv-hero-unit";return d`
    <span class=${o}>
      ${i?d`<span class="mv-sr-only">${i}</span>`:g}
      <bdi dir="ltr" class="mv-split-nums" aria-hidden="true">
        <span class=${a}>
          <span>${e.supplyValue??"\u2014"}</span>
          <span class="mv-supply-arrow">↑</span>
        </span>
        <span class=${l}>/</span>
        <span class=${r}>
          <span>${e.extractValue??"\u2014"}</span>
          <span class="mv-extract-arrow">↓</span>
        </span>
      </bdi>
      ${e.secondary?d`<span class=${s} aria-hidden="true">${e.secondary}</span>`:g}
    </span>
  `}function Ke(t,n){let e=`mv-icon-btn mv-power-btn ${n.extraClass??""} ${t.isRunning?"is-on":""}`.trim();return d`
    <button
      type="button"
      class=${e}
      aria-label=${t.powerAriaLabel}
      title=${t.powerTitle}
      aria-busy=${n.busy?"true":g}
      ?disabled=${t.controlsDisabled||!t.canTogglePower}
      @click=${()=>n.onTogglePower(t.data)}
    >
      <ha-icon icon="mdi:power" aria-hidden="true"></ha-icon>
    </button>
  `}function ct(t,n,e){let i=t.inlineWriteBadge;if(!i)return g;let o=n==="tile"?"mv-chip is-compact mv-tile-mode-chip is-write":"mv-chip is-compact mv-hero-write-chip",a=n==="tile"?"mv-tile-mode-label":"mv-hero-write-label",r=i.status==="pending"?` mv-pending-pulse${e?" is-paused":""}`:i.status==="confirmed"?" mv-confirm-enter":"";return d`
    <span class="${o}${pe(i.tone)}${r}">
      <ha-icon icon=${i.icon} aria-hidden="true"></ha-icon>
      <span class=${a}>${i.label}</span>
    </span>
  `}function vi(t){if(!t.hasDivergence||!t.measuredSummaryValue)return g;let{room:n,common:e}=t,i=`${t.measuredSummaryValue}\xA0${e.m3h_unit}`,o=n.measured_actual_summary.replaceAll("{value}",i),r=t.measuredSummaryValue.includes("/")?n.measured_actual_summary.split("{value}"):null;return d`
    <div class="mv-measured-note">
      <span>
        ${r&&r.length===2?d`${r[0]}<bdi dir="ltr">${i}</bdi>${r[1]}`:o}
      </span>
      <mv-tooltip
        .text=${n.measured_divergence_hint}
        .label=${n.measured_differs_note}
      ></mv-tooltip>
    </div>
  `}function hi(t,n){let{data:e,room:i,common:o}=t,a=t.controlsDisabled||!t.canControlAirflow,r=t.hasDivergence&&t.measuredSummaryValue?`${i.measured_actual.replaceAll("{value}",t.measuredSummaryValue)} ${o.m3h_unit}`:"";return d`
    <mv-airflow-slider
      class=${n.className}
      .value=${Ue(t.effectiveAvailable?n.previewSupply??ge(t.target):0)}
      .measured=${t.effectiveAvailable?et(e):null}
      .measuredText=${r}
      .max=${e.max_airflow}
      .tone=${t.sliderTone}
      .disabled=${a}
      .pending=${t.isPending}
      .paused=${n.animPaused}
      .autoModulated=${t.isAutoModulated}
      .overrideHint=${t.isAutomatedMode?i.manual_override_preview:""}
      .showTicks=${!1}
      .label=${pi(e.name,o.airflow)}
      .unitLabel=${o.m3h_unit}
      @airflow-preview=${l=>{let s=y(l.detail?.value);a||s===null||n.onPreview(s)}}
      @airflow-cancel=${n.onCancel}
      @airflow-commit=${l=>{let s=y(l.detail?.value);if(a||s===null){l.preventDefault(),n.onCancel();return}n.onCommit(s)}}
    ></mv-airflow-slider>
  `}function fi(t,n){let{data:e,effectiveAvailable:i,common:o,badgeTone:a,fanVisual:r,modeBadge:l,showProfileBadge:s,navPath:m,settingsPath:p,canNavigateTitle:f,moreInfoEntity:v,room:c}=t,{host:u}=n,h;return f&&m?h=d`
      <a
        class="mv-room-title-link"
        href=${fe(m,u)}
        title=${o.open_room.replaceAll("{unit}",e.name)}
        @click=${x=>Oe(x,m)}
      >
        <span class="mv-room-name">${e.name}</span>
        <ha-icon
          class="mv-room-title-chevron"
          icon="mdi:chevron-right"
          aria-hidden="true"
        ></ha-icon>
      </a>
    `:v?h=d`
      <button
        type="button"
        class="mv-room-title-btn"
        title=${o.open_details}
        @click=${()=>me(u,v)}
      >
        <span class="mv-room-name">${e.name}</span>
      </button>
    `:h=d`<span class="mv-room-name">${e.name}</span>`,d`
    <div class="mv-card-header">
      <div class="mv-room-header-main">
        <span
          class="mv-icon-badge mv-room-icon-badge${Ie(a)}"
          aria-hidden="true"
        >
          <ha-icon class="mv-fan-rotor" icon=${r.icon} aria-hidden="true"></ha-icon>
        </span>
        <div class="mv-room-title-block">
          <h2 class="mv-card-title mv-room-heading">${h}</h2>
          ${s?d`<span class="mv-room-profile">${e.profile_label}</span>`:g}
        </div>
      </div>
      <div class="mv-room-header-end">
        ${i?g:re(u,{icon:l.icon,label:l.label,tone:l.tone,muted:U(e),extraClass:"mv-room-status-chip"})}
        ${p&&!f?d`
                <a
                  class="mv-icon-btn mv-room-settings-btn"
                  href=${fe(p,u)}
                  aria-label=${c.open_room_settings.replaceAll("{unit}",e.name)}
                  title=${c.open_room_settings.replaceAll("{unit}",e.name)}
                  @click=${x=>{Qe(e.unit_key,"keypad",u),Oe(x,p)}}
                >
                  <ha-icon icon="mdi:cog-outline" aria-hidden="true"></ha-icon>
                </a>
              `:g}
        ${Ke(t,{busy:n.busy,onTogglePower:n.onTogglePower})}
      </div>
    </div>
  `}function _i(t,n){let{data:e,room:i,common:o,target:a,headline:r,inlineWriteBadge:l,isPreviewing:s,showBalanceApply:m,isIntensiveActive:p,compact:f,showHeader:v,splitMode:c,effectiveAvailable:u,isStopped:h}=t,x=ge(a),P=r.mode==="split"&&r.balanceDelta===o.balanced,S=!l&&!m&&r.mode==="split"&&!!r.balanceDelta&&!P,R=_(e.entities.airflow_balance),T=r.balanceDelta&&!P?o.balance_delta.replaceAll("{delta}",r.balanceDelta):"",E=ct(t,"hero",n.animPaused),D=!!l||m||S&&!!r.balanceDelta,V=p?`${o.airflow} \xB7 ${o.intensive}`:u&&!h&&(!c&&(r.mode==="balanced"||r.mode==="pending_balanced")||P)?`${o.airflow} \xB7 ${o.balanced}`:o.airflow;return d`
    <div class="mv-hero-row">
      <div class="mv-hero-status-slot ${r.mode==="split"?"is-split":""}">
        ${E}
        ${!l&&m?re(n.host,{icon:"mdi:scale-balance",label:d`
                  <span>${i.balance_apply.replaceAll("{value}",String(x))}</span>
                  <span class="mv-sr-only">
                    ${o.m3h_unit} —
                    ${i.balance_apply_aria.replaceAll("{value}",String(x))}
                  </span>
                `,tone:"info",compact:!0,extraClass:"mv-balance-apply-btn",onClick:()=>n.onBalanceApply(e,x)}):g}
        ${S&&r.balanceDelta?re(n.host,{icon:"mdi:scale-balance",label:f&&!R?d`
                        <span aria-hidden="true">${r.balanceDelta}</span>
                        <span class="mv-sr-only">${T}</span>
                      `:f?r.balanceDelta:T,compact:!0,extraClass:s?"mv-balance-chip is-dragging":"mv-balance-chip",entityId:R,ariaLabel:R?T:void 0}):D?g:d`<span class="mv-hero-label">${V}</span>`}
      </div>

      <div class="mv-hero-readout ${r.mode==="split"?"is-split":""}">
        ${r.mode==="split"?mt(t,"hero"):d`
                <span class="mv-hero-primary">
                  <span
                    class="mv-hero-value ${r.mode==="unavailable"||r.mode==="unknown"?"is-muted":""} ${r.mode==="pending_balanced"?`mv-pending-pulse${n.animPaused?" is-paused":""}`:""}"
                  >
                    ${r.mode==="unknown"?d`
                            <span aria-hidden="true">${r.primary}</span>
                            <span class="mv-sr-only">${o.unknown}</span>
                          `:r.mode==="unavailable"?d`
                              <span aria-hidden="true">${r.primary}</span>
                              <span class="mv-sr-only">
                                ${e.gateway_connected===!1?o.gateway_offline:U(e)?o.initializing:o.unavailable}
                              </span>
                            `:r.mode==="pending_balanced"?d`<bdi dir="ltr">${r.primary}</bdi>`:r.primary}
                  </span>
                  ${r.secondary?d`<span
                          class="mv-hero-unit"
                          aria-hidden=${r.mode==="unavailable"||r.mode==="unknown"?"true":g}
                        >${r.secondary}</span>`:g}
                </span>
              `}
      </div>

      ${v?g:d`
              <div class="mv-hero-end">
                ${Ke(t,{busy:n.busy,onTogglePower:n.onTogglePower})}
              </div>
            `}
    </div>
  `}function gi(t,n){let{data:e,room:i,writeBadge:o,isFrostLocked:a,canRetryWrite:r,controlsDisabled:l}=t,s=o&&!We(o.status)?o:null,m=s!==null&&Z(s.status),p=a;return!s&&!p?g:d`
    <div class="mv-status-strip">
      ${s?m?Ve({severity:s.status==="failed"?"error":"warning",icon:s.icon,title:s.label,detail:s.detail,extraClass:"mv-write-issue-row",action:r?d`
                      <button
                        type="button"
                        class="mv-retry-btn mv-write-retry-btn"
                        ?disabled=${l}
                        @click=${()=>n.onRetryWrite(e)}
                      >
                        <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
                        <span>${i.retry_write}</span>
                      </button>
                    `:g}):Ve({severity:"info",icon:s.icon,title:s.label,detail:s.detail,extraClass:"mv-write-issue-row"}):g}
      ${p?re(n.host,{icon:"mdi:snowflake-alert",label:i.frost_split_blocked,tone:"info",extraClass:"mv-frost-lock-chip"}):g}
    </div>
  `}function di(t,n){let{data:e,room:i,common:o}=t,a=n.sliderDisabled,r=n.measuredDivergence!==null?`${i.measured_actual.replaceAll("{value}",String(n.measuredDivergence))} ${o.m3h_unit}`:"";return d`
    <div class="mv-split-slider-row">
      <span class="mv-split-slider-label is-${n.side}">
        <ha-icon icon=${n.icon} aria-hidden="true"></ha-icon>
        <span>${n.label}</span>
      </span>
      <mv-airflow-slider
        class="mv-split-slider"
        .value=${Ue(t.effectiveAvailable?n.preview??n.target??0:0)}
        .measured=${t.effectiveAvailable?n.measured:null}
        .measuredText=${r}
        .max=${e.max_airflow}
        .tone=${n.tone}
        .disabled=${a}
        .pending=${t.isPending}
        .paused=${n.animPaused}
        .autoModulated=${t.isAutoModulated}
        .overrideHint=${n.overrideHint}
        .showTicks=${!1}
        .label=${pi(e.name,n.label)}
        .unitLabel=${o.m3h_unit}
        @airflow-preview=${l=>{let s=y(l.detail?.value);a||s===null||n.onPreview(s)}}
        @airflow-cancel=${n.onCancel}
        @airflow-commit=${l=>{let s=y(l.detail?.value);if(a||s===null){l.preventDefault(),n.onCancel();return}n.onCommit(s,l)}}
      ></mv-airflow-slider>
    </div>
  `}function yi(t,n){let{data:e,room:i,common:o,target:a,splitMode:r,isFrostLocked:l,canToggleLink:s,controlsDisabled:m,canControlAirflow:p,isAutomatedMode:f,supplyDivergence:v,extractDivergence:c,sliderTone:u}=t,h=m||!p,x=f?i.manual_override_preview:"",P=a.known?ge(a):null,S=r?a.supply:a.supply??P,R=r?a.extract:a.extract??P,T=h||r&&a.extract===null,E=h||r&&a.supply===null,D=u==="intensive"?"intensive":"supply",V=u==="intensive"?"intensive":"extract",A=!r,B=l&&A,N=m||!s,O=B?i.frost_split_blocked:`${A?i.coupled_label:i.uncoupled_label} \u2014 ${i.link_toggle_aria}`;return d`
    <div class="mv-slider-section">
      <div class="mv-slider-group ${r?"is-split":"is-linked"}">
        ${It({linked:A,disabled:N,locked:B,ariaLabel:i.link_toggle_aria,title:O,onClick:()=>n.onSetSplitMode(e,!r,r)})}
        <div class="mv-slider-rows">
          ${di(t,{side:"supply",tone:D,icon:"mdi:home-import-outline",label:o.supply,preview:n.previewSupply,target:S,measured:e.supply_measured,measuredDivergence:v,sliderDisabled:T,animPaused:n.animPaused,overrideHint:x,onPreview:k=>{n.onPreviewChange(r?{supply:k}:{supply:k,extract:k})},onCancel:()=>{n.onPreviewChange(r?{supply:null}:{supply:null,extract:null})},onCommit:(k,w)=>{if(!r){n.onCommitAirflow(e,k,k);return}if(a.extract!==null){if(Te(e,L(k,e.max_airflow),a.extract)){w.preventDefault(),n.onPreviewChange({supply:null}),J(i.frost_split_blocked,{host:n.host,kind:"warning"});return}n.onCommitAirflow(e,k,a.extract)}}})}
          ${di(t,{side:"extract",tone:V,icon:"mdi:home-export-outline",label:o.extract,preview:n.previewExtract,target:R,measured:e.extract_measured,measuredDivergence:c,sliderDisabled:E,animPaused:n.animPaused,overrideHint:x,onPreview:k=>{n.onPreviewChange(r?{extract:k}:{supply:k,extract:k})},onCancel:()=>{n.onPreviewChange(r?{extract:null}:{supply:null,extract:null})},onCommit:(k,w)=>{if(!r){n.onCommitAirflow(e,k,k);return}if(a.supply!==null){if(Te(e,a.supply,L(k,e.max_airflow))){w.preventDefault(),n.onPreviewChange({extract:null}),J(i.frost_split_blocked,{host:n.host,kind:"warning"});return}n.onCommitAirflow(e,a.supply,k)}}})}
        </div>
      </div>
    </div>
  `}function Vi(t,n){let{data:e,effectiveAvailable:i,room:o,common:a,target:r,modeBadge:l,modeMenuOptions:s,isAutomatedMode:m,isStopped:p,isIntensiveActive:f,timeProgramEntity:v,isTimeProgramActive:c,isTimeProgramPending:u,controlsDisabled:h}=t,{host:x,animPaused:P,modeMenuOpen:S,onToggleModeMenu:R,onModeTriggerKeydown:T,onCloseModeMenu:E,onSelectMode:D,onSelectPreset:V,onToggleTimeProgram:A}=n,B=_(e.entities.preset_mode),N=_(e.entities.operation_mode),O=e.preset_options.length>0,k=s.length>0,w=!!v,ve=h||!(O&&!!B)&&!(k&&!!N)&&!w,q=Re(e,r,i,p,m),H=oi(e,r,i,p,m,l,a),M=[];if(O){M.push({kind:"heading",label:a.quick_mode,className:"mv-room-menu-heading"});let $=f||e.external_override_active===!0;for(let z of e.preset_options){let he=i&&e.preset_mode===z&&$;M.push({label:rt(z,a),icon:lt(z),meta:at(z,e,a),active:q===z,disabled:h||!B,role:"menuitemradio",title:he?o.preset_after_override:void 0,onSelect:()=>{E(!0),V(e,z)}})}}if(k){M.length>0&&M.push("divider"),M.push({kind:"heading",label:a.operation_mode,className:"mv-room-menu-heading"});let $=h||!N,z=i&&!m&&!p&&!f&&e.external_override_active!==!0&&!(r.supply===null&&r.extract===null)&&q===null,he=s.filter(F=>we(F)),Me=s.filter(F=>!we(F)),Pe=F=>({label:ti(F,a),icon:ii(F),active:i&&e.operation_mode===F,disabled:$,role:"menuitemradio",onSelect:()=>{E(!0),D(e,F)}});M.push({label:o.mode_manual,icon:"mdi:fan",active:z,disabled:$,role:"menuitemradio",onSelect:()=>{E(!0),D(e,"inactive")}});for(let F of he)M.push(Pe(F));for(let F of Me)M.push(Pe(F))}if(w){M.length>0&&M.push("divider");let $=u?` mv-pending-pulse${P?" is-paused":""}`:"";M.push({label:a.time_program,icon:u?"mdi:progress-clock":"mdi:calendar-clock",meta:c?o.schedule_state_on:o.schedule_state_off,active:c,disabled:h,role:"menuitemcheckbox",extraClass:`mv-schedule-menu-item${$}`,onSelect:()=>{E(!0),A(e)}})}let ne=x.shadowRoot?.querySelector(".mv-mode-trigger")??null,b=H.isPresetActive?" is-active":pe(H.tone),W=i&&w&&(c||u),Q=u?` mv-pending-pulse${P?" is-paused":""}`:"",I=w?t.settingsPath??(t.canNavigateTitle?t.navPath:void 0):void 0;return I&&(M.length>0&&M.push("divider"),M.push({label:o.schedule_configure,trailingIcon:"mdi:chevron-right",role:"menuitem",href:fe(I,x),extraClass:"mv-room-menu-footer-link",onSelect:$=>{E(!1),t.settingsPath&&Qe(e.unit_key,"schedule",x),Oe($,I)}})),d`
    <div class="mv-menu-anchor mv-mode-menu-anchor">
      <button
        type="button"
        class="mv-chip mv-mode-trigger${b}${S?" is-open":""}"
        aria-haspopup="menu"
        aria-expanded=${S?"true":"false"}
        title=${o.mode_select_aria}
        ?disabled=${ve}
        @click=${R}
        @keydown=${T}
      >
        <span class="mv-mode-trigger-main">
          <ha-icon icon=${H.icon} aria-hidden="true"></ha-icon>
          <span class="mv-chip-truncate">${H.label}</span>
          ${H.meta?d`<span class="mv-mode-trigger-meta">· ${H.meta}</span>`:g}
        </span>
        <span class="mv-sr-only">
          (${o.mode_select_aria}${W?`, ${o.schedule_chip_on}`:""})
        </span>
        <span class="mv-mode-trigger-end" aria-hidden="true">
          ${W?d`
                  <span
                    class="mv-mode-schedule-badge${Q}"
                    title=${o.schedule_chip_on}
                  >
                    <ha-icon
                      icon=${u?"mdi:progress-clock":"mdi:calendar-clock"}
                      aria-hidden="true"
                    ></ha-icon>
                  </span>
                `:g}
          <ha-icon
            class="mv-mode-chevron ${S?"is-open":""}"
            icon="mdi:chevron-down"
            aria-hidden="true"
          ></ha-icon>
        </span>
      </button>
      ${Lt({open:S,items:M,ariaLabel:o.mode_select_aria,align:"start",extraClass:"mv-mode-menu",onClose:()=>E(!1),restoreFocusTo:ne})}
    </div>
  `}function bi(t,n){let{data:e,room:i,common:o,modeMenuOptions:a,timeProgramEntity:r,isIntensiveActive:l,controlsDisabled:s}=t,m=Fe(e,a,r),p=e.supports_intensive;if(!m&&!p)return g;let f=_(e.entities.intensive),v=p?ni(e,i,o):null,c=e.external_override_active===!0&&!l?i.external_override_tooltip:i.intensive_tooltip,u=v?`${v} \u2014 ${c}`:c,h=m&&p?"mv-controls-row":m?"mv-controls-row is-menu-only":"mv-controls-row is-single-control";return d`
    <div class="mv-room-toolbar" aria-busy=${n.busy?"true":g}>
      <div class=${h} role="group" aria-label=${o.quick_mode}>
        ${m?Vi(t,n):g}
        ${p?d`
                <button
                  type="button"
                  class="mv-btn-secondary mv-intensive-btn ${l?"is-active":""}"
                  aria-pressed=${l?"true":"false"}
                  title=${u}
                  ?disabled=${s||!f||e.external_override_active===!0&&!l}
                  @click=${()=>n.onToggleIntensive(e)}
                >
                  <ha-icon icon="mdi:fan-plus" aria-hidden="true"></ha-icon>
                  <span>${o.intensive}</span>
                </button>
              `:g}
      </div>
    </div>
  `}function wi(t,n,e){let i=n.filter(o=>o.title.trim()||o.detail.trim());return d`
    <div
      class="mv-alert-stack ${i.length===0?"is-empty":""}"
      role="status"
      aria-live="polite"
    >
      ${i.map(o=>{let a=_(o.entity_id);return Ve({severity:o.severity,icon:o.code==="unit_initializing"?"mdi:progress-clock":void 0,title:st(o.title,e),detail:o.detail,onClick:a?()=>me(t,a):void 0})})}
    </div>
  `}function ut(t){let n=y(t);return n!==null?Math.max(0,Math.round(n)):null}function $e(t,n){let e=_(n.entityId),i=n.title?.trim()||"",o=n.ariaLabel?.trim()||"",a=n.extraClass?.trim()?` ${n.extraClass.trim()}`:"",r=`${n.baseClass}${pe(n.tone)}${a}`,l=d`
    <ha-icon icon=${n.icon} aria-hidden="true"></ha-icon>
    ${n.label?n.srLabel?e?g:d`<span class="mv-sr-only">${n.label}: </span>`:d`<span class="mv-kpi-chip-label">${n.label}</span>`:g}
    ${n.value?d`<span class="mv-kpi-chip-val">${n.value}</span>`:g}
    ${n.subValue?d`<span class="mv-kpi-chip-sub">· ${n.subValue}</span>`:g}
    ${!e&&n.srStatus?d`<span class="mv-sr-only"> (${n.srStatus})</span>`:g}
  `;return e?d`
      <button
        type="button"
        class=${r}
        aria-label=${o||g}
        title=${i||g}
        @click=${()=>me(t,e)}
      >
        ${l}
      </button>
    `:d`<span class=${r} title=${i||g}>${l}</span>`}function ue(t,n,e,i,o,a="neutral",r,l,s){return $e(t,{baseClass:"mv-metric-item mv-kpi-chip",icon:n,label:e,value:i,subValue:s,entityId:o,tone:a,extraClass:l,title:r})}function Hi(t,n,e,i,o,a="neutral",r,l){return $e(t,{baseClass:"mv-chip mv-kpi-chip",icon:n,label:e,value:i,entityId:o,tone:a,extraClass:l,title:r})}function xi(t,n,e){let{data:i,room:o,common:a,kpiMode:r,lang:l,compact:s}=e,m=r==="all"||r==="overview",p=r==="all",f=r==="all"||r==="overview"||r==="air_quality",v=[],c=[],u=y(i.extract_air_temperature);if(m&&u!==null){let b=_(i.entities.extract_air_temperature);v.push(ue(t,"mdi:home-thermometer-outline",a.room,oe(u,1,l,G(n,b)),b))}let h=y(i.supply_air_temperature);if(p&&h!==null){let b=_(i.entities.supply_air_temperature);v.push(ue(t,"mdi:thermometer-lines",a.supply,oe(h,1,l,G(n,b)),b))}let x=y(i.outdoor_air_temperature);if(!s&&p&&x!==null){let b=_(i.entities.outdoor_air_temperature);v.push(ue(t,"mdi:thermometer",o.kpi_outdoor_temp,oe(x,1,l,G(n,b)),b))}let P=_(i.entities.dew_point_extract_air),S=G(n,P),R=r!=="none"?si(i,o,l,S):null,T=s&&R?.level==="elevated",E=y(i.humidity_extract_air);if(m&&i.supports_humidity&&E!==null){let b=li(i.dew_point_extract_air,o,l,S),W=T?b?`${R.label}: ${R.tooltip} (${b})`:`${R.label}: ${R.tooltip}`:b,Q=s?null:ai(i.dew_point_extract_air,o,l,S),I=e.effectiveAvailable?ze(i.mold_risk,i.mold_risk_extract_air_moving):"neutral",$=I==="warn"||I==="error"?"mdi:water-alert-outline":"mdi:water-percent";v.push(ue(t,$,a.humidity,de(E,0,l),i.entities.humidity_extract_air,I,W??void 0,void 0,Q??void 0))}let D=ut(i.co2_extract_air);f&&i.supports_co2&&D!==null&&v.push(ue(t,"mdi:molecule-co2",a.co2,`${D}\xA0ppm`,i.entities.co2_extract_air,Ae(D)));let V=ut(i.voc_supply_air),A=V??ut(i.voc_extract_air),B=V!==null?i.entities.voc_supply_air:i.entities.voc_extract_air;f&&i.supports_voc&&A!==null&&v.push(ue(t,"mdi:air-purifier",a.voc,`${A}\xA0ppm`,B));let N=y(i.heat_recovery_efficiency);if(p&&N!==null)v.push(ue(t,"mdi:swap-horizontal-circle-outline",a.hrv,de(N,0,l),i.entities.heat_recovery_efficiency,Math.round(N)>=75?"ok":"neutral"));else if(p&&!s&&i.heat_recovery_status!==null){let b=ei(i.heat_recovery_status,o,a);b&&c.push(re(t,{icon:"mdi:swap-horizontal-circle-outline",label:d`
            <span class="mv-kpi-chip-label">${a.hrv}</span>
            <span class="mv-kpi-chip-val">—</span>
          `,entityId:i.entities.heat_recovery_efficiency,tone:"neutral",extraClass:"mv-kpi-chip mv-dehum-wrap",tooltip:{text:b,label:a.hrv}}))}if(p&&i.supports_humidity&&i.dehumidification_possible===!0){let b=ri(i,l,o.dehumidify_tooltip),W=re(t,{icon:"mdi:water-minus-outline",label:d`<span class="mv-kpi-chip-val">${a.dehumidify_possible}</span>`,entityId:i.entities.dehumidification_possible,tone:"ok",extraClass:"mv-kpi-chip mv-dehum-wrap",tooltip:{text:b,label:a.dehumidify_possible}});s?v.push(W):c.push(W)}let O=m?mi(i,o,l):null;if(O){let b=_(i.entities.air_change_rate)??_(i.entities.supply_air_flow);v.push($e(t,{baseClass:"mv-metric-item mv-kpi-chip",icon:O.icon,label:O.heading,value:O.label,entityId:b,tone:"neutral",title:O.tooltip??void 0,ariaLabel:O.tooltip?`${O.heading} ${O.label} \u2014 ${O.tooltip}`:void 0}))}if(R&&!T){let b=_(i.entities.mold_risk)??_(i.entities.dew_point_extract_air)??_(i.entities.humidity_extract_air),W=R.stopped?"mv-kpi-chip mv-mold-risk-wrap mv-mold-risk-chip is-stopped":"mv-kpi-chip mv-mold-risk-wrap mv-mold-risk-chip",Q=re(t,{icon:R.icon,label:d`<span class="mv-kpi-chip-val">${R.label}</span>`,entityId:b,tone:R.tone,extraClass:W,tooltip:{text:R.tooltip,label:R.label}});s?v.push(Q):c.push(Q)}let k=Jt(i.days_until_filter_change,i.filter_change_due),w=y(i.days_until_filter_change),X=w!==null?Math.round(w):null,j=i.filter_change_due===!0||X!==null&&X<=0,ve=j||X!==null,q=j?o.filter_due:a.filter_days.replaceAll("{days}",String(X??0)),H=_(i.entities.days_until_filter_change)??_(i.entities.filter_change_due),M=i.alerts.some(b=>b.code==="unit_filter");return ve&&k!=="neutral"&&!M&&(s?v.push(ue(t,"mdi:air-filter","",q,H,k)):c.push(Hi(t,"mdi:air-filter","",q,H,k))),!v.length&&!c.length?g:d`
    <div class="mv-kpi-row">
      ${v.length?d`<div class="mv-metrics-grid">${v}</div>`:g}
      ${c.length?d`<div class="mv-callouts-row">${c}</div>`:g}
    </div>
  `}var ki=ft`
  :host(:has(.mv-menu-panel)) {
    position: relative;
    z-index: 30;
  }

  .mv-room-card > .mv-card-header {
    flex-wrap: nowrap;
    gap: 8px;
  }

  .mv-room-header-main {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    flex: 1 1 0;
  }

  .mv-room-icon-badge {
    --mdc-icon-size: 22px;
  }

  .mv-fan-rotor {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    line-height: 1;
    transform-origin: center;
  }

  .mv-room-title-block {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 1px;
    min-width: 0;
    flex: 1 1 0;
  }

  .mv-room-heading {
    display: flex;
    align-items: center;
    min-width: 0;
    max-width: 100%;
    flex-wrap: nowrap;
    gap: 0;
  }

  .mv-room-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mv-room-title-btn,
  .mv-room-title-link {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 2px;
    min-width: 0;
    max-width: 100%;
    min-height: 28px;
    margin: 0;
    margin-inline: -6px;
    padding: 2px 6px;
    border-radius: var(--mv-radius-s);
    border: none;
    background: transparent;
    color: inherit;
    font-family: inherit;
    font-size: inherit;
    font-weight: inherit;
    line-height: inherit;
    text-align: start;
    text-decoration: none;
    cursor: pointer;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-room-title-btn:hover:not(:disabled),
  .mv-room-title-link:hover {
    background: var(--mv-state-hover);
    color: var(--primary-text-color, #212121);
  }

  .mv-room-title-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    --mdc-icon-size: 16px;
    line-height: 1;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
    transition: color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-room-title-link:hover .mv-room-title-chevron {
    color: var(--primary-text-color, #212121);
  }

  .mv-room-profile {
    display: block;
    font-size: var(--mv-font-s);
    font-weight: 500;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mv-room-header-end {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    margin-inline-start: auto;
  }

  .mv-room-settings-btn {
    text-decoration: none;
  }

  .mv-room-status-chip {
    min-height: 28px;
    max-width: 160px;
    justify-content: flex-start;
    white-space: nowrap;
    overflow: hidden;
  }

  .mv-room-status-chip > span {
    display: block;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-box: normal;
  }

  .mv-mode-menu-anchor {
    width: 100%;
    min-width: 0;
  }

  .mv-mode-trigger {
    width: 100%;
    min-width: 0;
    min-height: 36px;
    padding-inline: 12px 10px;
    justify-content: space-between;
    gap: 6px;
    font-size: var(--mv-font-m);
  }

  .mv-mode-trigger.is-open {
    background: var(--mv-surface-tonal-hover);
  }

  .mv-mode-trigger.is-active.is-open {
    background: var(--mv-active-fill-hover);
  }

  .mv-mode-trigger-main {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    overflow: hidden;
  }

  .mv-mode-trigger-meta {
    font-size: var(--mv-font-s);
    font-weight: 500;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .mv-mode-trigger-end {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    flex-shrink: 0;
  }

  .mv-mode-schedule-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    --mdc-icon-size: 15px;
    line-height: 1;
    color: var(--mv-primary-accent);
    flex-shrink: 0;
  }

  .mv-mode-schedule-badge ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-mode-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    --mdc-icon-size: 16px;
    line-height: 1;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
    transition: transform var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .mv-mode-chevron.is-open {
    transform: rotate(180deg);
  }

  .mv-mode-menu {
    min-width: max(248px, 100%);
  }

  .mv-room-menu-heading {
    padding: 5px 10px 3px;
    font-size: var(--mv-font-s);
    font-weight: 700;
    line-height: 1.2;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--mv-subtle-muted);
    user-select: none;
  }

  .mv-mode-menu .mv-menu-item[aria-checked="true"]::after {
    content: "✓";
    content: "✓" / "";
    margin-inline-start: auto;
    padding-inline-start: 8px;
    color: var(--mv-primary-accent);
    font-weight: 700;
    line-height: 1;
  }

  .mv-mode-menu .mv-menu-item:has(.mv-menu-item-meta)[aria-checked="true"]::after {
    margin-inline-start: 6px;
    padding-inline-start: 0;
  }

  .mv-schedule-menu-item .mv-menu-item-meta {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-height: 22px;
    padding: 2px 9px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-tonal);
    font-weight: 600;
    line-height: 1;
    text-box: normal;
  }

  .mv-schedule-menu-item[aria-checked="true"] .mv-menu-item-meta {
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 18%, var(--mv-surface-card));
    color: var(--mv-primary-accent);
  }

  .mv-room-menu-footer-link {
    justify-content: space-between;
    color: var(--mv-primary-ink);
    font-size: var(--mv-font-s);
    font-weight: 600;
    text-decoration: none;
    --mdc-icon-size: 16px;
  }

  .mv-room-menu-footer-link ha-icon {
    color: var(--mv-primary-ink);
  }

  :host(:dir(rtl)) .mv-room-menu-footer-link ha-icon {
    transform: scaleX(-1);
  }

  .mv-airflow-block {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .mv-hero-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 28px;
    min-width: 0;
  }

  .mv-hero-readout {
    display: inline-flex;
    align-items: baseline;
    margin-inline-start: auto;
    min-width: 0;
    flex-shrink: 0;
    white-space: nowrap;
  }

  .mv-hero-status-slot {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 6px;
    flex: 1 1 auto;
    min-width: 0;
    padding: 3px;
    margin: -3px;
    overflow: hidden;
  }

  .mv-hero-label {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }

  .mv-hero-end {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .mv-hero-primary {
    display: inline-flex;
    align-items: baseline;
    gap: 5px;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .mv-hero-value {
    font-size: var(--mv-font-hero, 1.5rem);
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: -0.02em;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
  }

  .mv-hero-value.is-muted {
    font-size: var(--mv-font-xl);
    color: var(--mv-subtle-muted);
  }

  .mv-hero-unit {
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.15;
    color: var(--mv-subtle-muted);
  }

  .mv-hero-write-chip {
    min-width: 0;
    max-width: 100%;
    white-space: nowrap;
    flex-shrink: 1;
  }

  .mv-hero-write-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-box: normal;
  }

  .mv-balance-chip,
  .mv-balance-apply-btn {
    white-space: nowrap;
  }

  .mv-balance-chip.is-dragging {
    color: var(--mv-subtle-muted);
    box-shadow: inset 0 0 0 1px var(--mv-border-strong);
  }

  .mv-split-readout {
    display: inline-flex;
    align-items: baseline;
    gap: 5px;
    flex-wrap: nowrap;
    white-space: nowrap;
    flex-shrink: 0;
    font-variant-numeric: tabular-nums;
  }

  .mv-split-nums {
    display: inline-flex;
    align-items: baseline;
    gap: 4px;
    white-space: nowrap;
  }

  .mv-supply-val,
  .mv-extract-val {
    display: inline-flex;
    align-items: baseline;
    gap: 2px;
    font-size: var(--mv-font-hero, 1.5rem);
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: -0.02em;
    color: var(--primary-text-color, #212121);
  }

  .mv-supply-arrow,
  .mv-extract-arrow {
    font-size: max(12px, 0.82em);
    line-height: 1;
  }

  .mv-supply-arrow {
    color: var(--mv-supply-accent);
  }

  .mv-extract-arrow {
    color: var(--mv-extract-accent);
  }

  .mv-hero-sep {
    font-size: 1.15rem;
    line-height: 1.15;
    color: var(--mv-subtle-muted);
    font-weight: 500;
  }

  .mv-power-btn.is-on {
    background: var(--mv-fan-badge-bg);
    color: var(--mv-fan-accent);
    box-shadow: inset 0 0 0 1.5px var(--mv-fan-accent);
  }

  .mv-power-btn.is-on:hover:not(:disabled) {
    background: color-mix(in srgb, var(--mv-fan-color) 24%, var(--mv-surface-card));
    color: var(--mv-fan-accent);
  }

  .mv-status-strip {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .mv-write-issue-row {
    width: 100%;
    align-items: center;
  }

  .mv-write-retry-btn {
    margin-inline-start: auto;
  }

  .mv-frost-lock-chip {
    max-width: 100%;
    line-height: var(--mv-lh-tight);
    text-align: start;
    padding-block: 5px;
  }

  .mv-slider-section {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .mv-slider-group {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: stretch;
    gap: 6px;
  }

  .mv-slider-rows {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: 6px 8px;
    min-width: 0;
  }

  .mv-split-slider-row {
    display: contents;
  }

  .mv-split-slider {
    --mv-slider-height: 30px;
    --mv-track-radius: var(--mv-radius-s);
  }

  /* Keep hover feedback focused on the circular link node and bracket arms instead of a rectangular box. */
  .mv-coupling-bracket:hover:where(:not(:disabled):not(.is-locked)) {
    background: transparent;
  }

  .mv-coupling-bracket:hover:where(:not(:disabled):not(.is-locked)) .mv-coupling-arm {
    stroke-opacity: 1;
  }

  .mv-coupling-bracket-node {
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      border-color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard),
      transform var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-coupling-bracket:hover:where(:not(:disabled):not(.is-locked)) .mv-coupling-bracket-node {
    box-shadow: 0 0 0 4px var(--mv-state-hover);
    transform: scale(1.08);
  }

  .mv-coupling-bracket.is-linked:hover:where(:not(:disabled):not(.is-locked))
    .mv-coupling-bracket-node {
    box-shadow: 0 0 0 4px var(--mv-active-fill);
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-coupling-bracket-node {
      transition: none;
    }

    .mv-coupling-bracket:hover:where(:not(:disabled):not(.is-locked)) .mv-coupling-bracket-node {
      transform: none;
    }
  }

  .mv-split-slider-label {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    height: 30px;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.2;
    color: var(--primary-text-color, #212121);
    white-space: nowrap;
    --mdc-icon-size: 20px;
  }

  .mv-split-slider-label ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    line-height: 1;
    flex-shrink: 0;
  }

  .mv-split-slider-label.is-supply ha-icon {
    color: var(--mv-supply-accent);
  }

  .mv-split-slider-label.is-extract ha-icon {
    color: var(--mv-extract-accent);
  }

  :host(:dir(rtl))
    ha-icon:is([icon="mdi:home-import-outline"], [icon="mdi:home-export-outline"]) {
    transform: scaleX(-1);
  }

  .mv-measured-note {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: var(--mv-font-s);
    font-weight: 500;
    line-height: 1.3;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .mv-measured-note mv-tooltip {
    margin-inline-start: 2px;
    flex-shrink: 0;
  }

  @media (pointer: coarse) {
    .mv-mode-trigger,
    .mv-intensive-btn {
      min-height: 44px;
    }

    .mv-slider-rows {
      gap: 8px 8px;
    }

    .mv-split-slider {
      --mv-slider-height: 36px;
    }

    .mv-split-slider-label {
      height: 36px;
    }
  }

  .mv-room-toolbar {
    display: flex;
    flex-direction: column;
    gap: var(--mv-stack-gap, 12px);
  }

  .mv-controls-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 8px;
    align-items: center;
  }

  .mv-controls-row.is-menu-only {
    grid-template-columns: minmax(0, 1fr);
  }

  .mv-controls-row.is-single-control {
    grid-template-columns: minmax(0, auto);
    justify-content: start;
  }

  .mv-intensive-btn {
    min-height: 36px;
    padding: 6px 14px;
    gap: 6px;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .mv-intensive-btn ha-icon {
    color: var(--mv-intensive-accent);
  }

  .mv-intensive-btn.is-active {
    background: var(--mv-tint-intensive);
    box-shadow: inset 0 0 0 1.5px var(--mv-intensive-accent);
    color: var(--primary-text-color, #212121);
  }

  .mv-intensive-btn.is-active:hover:not(:disabled) {
    background: color-mix(in srgb, var(--mv-intensive-color, #e64a19) 22%, var(--mv-surface-card));
  }

  .mv-intensive-btn.is-active ha-icon {
    color: var(--mv-intensive-accent);
  }

  .mv-kpi-row {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-top: var(--mv-stack-gap, 12px);
    border-top: 1px solid var(--mv-divider);
  }

  .mv-metrics-grid {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    margin-inline: -6px;
    margin-block: -2px;
  }

  .mv-metric-item {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 28px;
    margin: 0;
    padding: 3px 6px;
    border-radius: var(--mv-radius-s);
    border: none;
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-s);
    line-height: 1.2;
    --mdc-icon-size: 14px;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  button.mv-metric-item {
    cursor: pointer;
  }

  button.mv-metric-item:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  /* Declared before .is-warn/.is-error at equal specificity so toned metric pills keep their status colors on hover. */
  .mv-metric-item:hover:where(button:not(:disabled)) {
    background: var(--mv-state-hover);
  }

  .mv-metric-item:active:where(button:not(:disabled)) {
    background: var(--mv-state-pressed);
  }

  .mv-metric-item ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    line-height: 1;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .mv-metric-item.is-ok ha-icon {
    color: var(--mv-recovery-accent);
  }

  .mv-metric-item.is-warn {
    padding: 3px 8px;
    margin-inline: 2px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-tint-warn);
  }

  .mv-metric-item.is-warn ha-icon {
    color: var(--mv-warn-accent);
  }

  .mv-metric-item.is-error {
    padding: 3px 8px;
    margin-inline: 2px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-tint-error);
  }

  .mv-metric-item.is-error ha-icon {
    color: var(--mv-error-accent);
  }

  .mv-metric-item.is-muted {
    padding: 3px 8px;
    margin-inline: 2px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-tonal);
    color: var(--mv-subtle-muted);
  }

  .mv-metric-item.is-muted .mv-kpi-chip-val,
  .mv-chip.is-muted .mv-kpi-chip-val {
    color: var(--mv-subtle-muted);
    font-weight: 600;
  }

  .mv-callouts-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .mv-kpi-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .mv-kpi-chip-label {
    color: var(--mv-subtle-muted);
    font-weight: 500;
  }

  .mv-kpi-chip-val {
    color: var(--primary-text-color, #212121);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .mv-kpi-chip-sub {
    color: var(--mv-subtle-muted);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
  }

  .mv-kpi-row .mv-chip,
  .mv-kpi-row .mv-chip-main {
    min-height: 28px;
  }

  .mv-kpi-row .mv-chip.is-stopped .mv-chip-main {
    min-height: 26px;
  }

  .mv-metrics-grid .mv-dehum-wrap,
  .mv-metrics-grid .mv-mold-risk-wrap {
    margin-inline: 2px;
  }

  .mv-mold-risk-chip.is-stopped {
    border: 1px dashed var(--mv-warn-accent);
    background: var(--mv-tint-warn);
  }

  .mv-room-card.is-compact .mv-room-profile {
    display: none;
  }

  .mv-room-card.is-compact .mv-hero-value,
  .mv-room-card.is-compact .mv-supply-val,
  .mv-room-card.is-compact .mv-extract-val {
    font-size: 1.35rem;
  }

  .mv-room-card.is-compact {
    --mv-stack-gap: 10px;
  }

  /* Native-HA Material 3 tile layout (layout: "tile"): ~120–145px tall, 3 compact rows. */
  .mv-room-card.is-tile {
    padding: 12px;
    --mv-stack-gap: 8px;
  }

  .mv-tile-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 38px;
  }

  .mv-tile-main {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    flex: 1 1 auto;
  }

  .mv-tile-main-btn {
    appearance: none;
    box-sizing: border-box;
    padding: 2px 6px;
    margin: -2px -6px;
    border: none;
    border-radius: var(--mv-radius-m);
    background: transparent;
    color: inherit;
    font-family: inherit;
    text-align: start;
    cursor: pointer;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-tile-main-btn:hover:not(:disabled) {
    background: var(--mv-state-hover);
  }

  .mv-tile-icon {
    --mdc-icon-size: 20px;
  }

  .mv-tile-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1 1 auto;
  }

  .mv-tile-name {
    font-size: var(--mv-font-l);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color, #212121);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mv-tile-sub {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    min-height: 22px;
    flex-wrap: nowrap;
  }

  .mv-tile-flow {
    display: inline-flex;
    align-items: baseline;
    gap: 3px;
    font-size: var(--mv-font-m);
    font-weight: 700;
    line-height: 1.2;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .mv-tile-flow.is-muted {
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  .mv-tile-split-num {
    display: inline-flex;
    align-items: baseline;
    gap: 1px;
  }

  .mv-tile-split-sep {
    color: var(--mv-subtle-muted);
    font-weight: 500;
  }

  .mv-tile-unit {
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  .mv-tile-mode-chip {
    min-height: 20px;
    padding-inline: 7px;
    min-width: 0;
    white-space: nowrap;
    --mdc-icon-size: 13px;
  }

  .mv-tile-mode-chip.is-write {
    flex-shrink: 1;
  }

  .mv-tile-mode-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-box: normal;
  }

  .mv-tile-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .mv-tile-alert {
    appearance: none;
    box-sizing: border-box;
    --mv-tile-alert-color: var(--info-color, #0288d1);
    --mv-tile-alert-icon: var(--mv-supply-accent);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 3px;
    min-width: 28px;
    height: 28px;
    margin: 0;
    padding: 0 7px;
    border-radius: var(--mv-radius-pill);
    border: none;
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    line-height: 1;
    --mdc-icon-size: 15px;
    flex-shrink: 0;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  button.mv-tile-alert {
    cursor: pointer;
  }

  button.mv-tile-alert:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .mv-tile-alert ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    line-height: 1;
    color: var(--mv-tile-alert-icon);
    flex-shrink: 0;
  }

  .mv-tile-alert.is-error {
    --mv-tile-alert-color: var(--error-color, #e53935);
    --mv-tile-alert-icon: var(--mv-error-accent);
    background: var(--mv-tint-error);
  }

  .mv-tile-alert.is-warn {
    --mv-tile-alert-color: var(--warning-color, #ffa600);
    --mv-tile-alert-icon: var(--mv-warn-accent);
    background: var(--mv-tint-warn);
  }

  .mv-tile-alert.is-info {
    --mv-tile-alert-color: var(--info-color, #0288d1);
    --mv-tile-alert-icon: var(--mv-supply-accent);
    background: var(--mv-tint-info);
  }

  button.mv-tile-alert:hover:not(:disabled) {
    background: color-mix(in srgb, var(--mv-tile-alert-color) 22%, var(--mv-surface-card));
  }

  .mv-tile-alert-count {
    font-size: var(--mv-font-s);
    font-weight: 700;
    line-height: 1;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
  }

  .mv-tile-power {
    width: 36px;
    height: 36px;
    border-radius: 50%;
    --mdc-icon-size: 18px;
  }

  .mv-tile-slider {
    --mv-slider-height: 34px;
    --mv-track-radius: var(--mv-radius-m);
  }

  .mv-tile-kpis {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 2px 8px;
    padding-top: 6px;
    margin-inline: -5px;
    border-top: 1px solid var(--mv-divider);
  }

  .mv-tile-kpi-item {
    min-height: 26px;
    padding: 2px 5px;
    gap: 3px;
  }

  .mv-tile-kpi-item.is-warn,
  .mv-tile-kpi-item.is-error {
    padding: 2px 7px;
    margin-inline: 2px;
  }

  @container (max-width: 290px) {
    .mv-room-card.is-tile .mv-tile-icon {
      width: 32px;
      height: 32px;
      --mdc-icon-size: 18px;
    }

    .mv-room-card.is-tile .mv-tile-main {
      gap: 8px;
    }

    .mv-room-card.is-tile .mv-tile-flow.is-split .mv-tile-unit {
      display: none;
    }

    .mv-room-card.is-tile .mv-tile-kpis {
      gap: 2px 4px;
    }
  }

  @container (max-width: 245px) {
    .mv-room-card.is-tile .mv-tile-mode-chip ha-icon {
      display: none;
    }

    .mv-room-card.is-tile .mv-tile-mode-chip {
      padding-inline: 6px;
    }
  }

  @container (max-width: 215px) {
    .mv-room-card.is-tile .mv-tile-mode-chip:not(.is-write) {
      display: none;
    }
  }

  @container (min-width: 740px) {
    .mv-kpi-row {
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 6px 14px;
    }
  }

  @container (max-width: 379px) {
    .mv-hero-value,
    .mv-supply-val,
    .mv-extract-val {
      font-size: 1.35rem;
    }

    .mv-room-status-chip {
      max-width: 128px;
    }

    .mv-intensive-btn {
      padding-inline: 11px;
    }
  }

  @container (max-width: 332px) {
    .mv-hero-status-slot.is-split .mv-hero-write-label {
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

    .mv-hero-status-slot.is-split .mv-hero-write-chip {
      padding-inline: 6px;
    }

    .mv-mode-trigger-meta {
      display: none;
    }
  }

  @container (max-width: 300px) {
    .mv-room-card > .mv-card-header {
      flex-wrap: wrap;
      row-gap: 6px;
    }

    .mv-room-header-main {
      flex: 1 1 160px;
    }

    .mv-room-header-end {
      flex-wrap: wrap;
    }
  }

  @media (forced-colors: active) {
    .mv-intensive-btn.is-active,
    .mv-power-btn.is-on {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
      border: 1px solid Highlight;
      box-shadow: none;
    }

    .mv-intensive-btn.is-active ha-icon,
    .mv-power-btn.is-on ha-icon,
    .mv-mode-trigger.is-active .mv-mode-trigger-meta,
    .mv-mode-trigger.is-active .mv-mode-chevron,
    .mv-mode-trigger.is-active .mv-mode-schedule-badge ha-icon,
    .mv-mode-menu .mv-menu-item[aria-checked="true"]::after {
      color: HighlightText;
    }

    .mv-schedule-menu-item[aria-checked="true"] .mv-menu-item-meta {
      background: transparent;
      color: HighlightText;
    }

    .mv-intensive-btn.is-active:disabled,
    .mv-power-btn.is-on:disabled {
      forced-color-adjust: auto;
      background: ButtonFace;
      border-color: GrayText;
      color: GrayText;
      opacity: 1;
    }

    .mv-intensive-btn.is-active:disabled ha-icon,
    .mv-power-btn.is-on:disabled ha-icon {
      color: GrayText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-room-title-btn,
    .mv-room-title-link,
    .mv-room-title-chevron,
    .mv-mode-chevron,
    .mv-tile-main-btn,
    .mv-tile-alert,
    .mv-metric-item {
      transition: none;
    }
  }
`;function Ti(t){let{host:n,hass:e,view:i,busy:o,animPaused:a,previewSupply:r,onRetryLoad:l,onTogglePower:s,onCoupledPreview:m,onCoupledCancel:p,onCoupledCommit:f}=t,{data:v,room:c,common:u,lang:h,tone:x,badgeTone:P,fanVisual:S,modeBadge:R,headline:T,writeBadge:E,inlineWriteBadge:D,showHeader:V,navPath:A,moreInfoEntity:B,kpiMode:N,err:O,writeAnnouncement:k}=i,w=ci(v,c,u,E),X=ui(v,u,N,h,G(e,_(v.entities.extract_air_temperature)),c),j=!!(A||B),ve=()=>{A?Ze(A,{host:n}):B&&me(n,B)},q=D===null,H=d`
    <span class="mv-tile-sub">
      ${T.mode==="split"?mt(i,"tile"):d`
              <span
                class="mv-tile-flow ${T.mode==="unavailable"||T.mode==="unknown"?"is-muted":""} ${T.mode==="pending_balanced"?`mv-pending-pulse${a?" is-paused":""}`:""}"
              >
                ${T.mode==="unknown"?d`
                        <span aria-hidden="true">${T.primary}</span>
                        <span class="mv-sr-only">${u.unknown}</span>
                      `:T.mode==="unavailable"?d`
                          <span aria-hidden="true">${T.primary}</span>
                          ${q?g:d`
                                  <span class="mv-sr-only">
                                    ${v.gateway_connected===!1?u.gateway_offline:U(v)?u.initializing:u.unavailable}
                                  </span>
                                `}
                        `:T.mode==="pending_balanced"?d`<bdi dir="ltr">${T.primary}</bdi>`:d`<span>${T.primary}</span>`}
                ${T.secondary?d`<span
                        class="mv-tile-unit"
                        aria-hidden=${T.mode==="unavailable"||T.mode==="unknown"?"true":g}
                      >${T.secondary}</span>`:g}
              </span>
            `}
      ${D?ct(i,"tile",a):d`
              <span
                class="mv-chip is-compact mv-tile-mode-chip${pe(R.tone)}${U(v)?" is-muted":""}"
              >
                <ha-icon icon=${R.icon} aria-hidden="true"></ha-icon>
                <span class="mv-tile-mode-label">${R.label}</span>
              </span>
            `}
    </span>
  `,M=d`
    ${V?d`
            <span
              class="mv-icon-badge mv-tile-icon${Ie(P)}"
              aria-hidden="true"
            >
              <ha-icon class="mv-fan-rotor" icon=${S.icon} aria-hidden="true"></ha-icon>
            </span>
            <span class="mv-tile-info">
              <span class="mv-tile-name">${v.name}</span>
              ${H}
            </span>
          `:d`<span class="mv-tile-info">${H}</span>`}
  `,ne=_(w?.entityId),b=w?w.count>1?ee(c.tile_alerts_aria,{count:w.count,label:w.label}):w.label:"",W=!!(w&&(ne||A)),Q=()=>{ne?me(n,ne):A&&Ze(A,{host:n})},I=w?d`
        <ha-icon icon=${w.icon} aria-hidden="true"></ha-icon>
        ${w.count>1?d`<span class="mv-tile-alert-count">${w.count}</span>`:g}
      `:g;return d`
    <ha-card class="mv-room-card is-tile tone-${x}">
      ${Le({content:k?d`${k}`:g,role:"status",politeness:"polite",extraClass:"mv-sr-only"})}
      <div class="mv-stack">
        ${De(O,u.retry,l)}

        <div class="mv-tile-row">
          ${V&&j?d`
                  <button
                    type="button"
                    class="mv-tile-main mv-tile-main-btn"
                    title=${A?u.open_details:g}
                    @click=${ve}
                  >
                    ${M}
                  </button>
                `:d`<div class="mv-tile-main">${M}</div>`}

          <div class="mv-tile-actions">
            ${w?W?d`
                      <button
                        type="button"
                        class="mv-tile-alert is-${w.severity}"
                        aria-label=${b}
                        title=${w.label}
                        @click=${Q}
                      >
                        ${I}
                      </button>
                    `:d`
                      <span
                        class="mv-tile-alert is-${w.severity}"
                        role="img"
                        aria-label=${b}
                        title=${w.label}
                      >
                        ${I}
                      </span>
                    `:g}

            ${Ke(i,{busy:o,extraClass:"mv-tile-power",onTogglePower:s})}
          </div>
        </div>

        ${hi(i,{className:"mv-tile-slider",previewSupply:r,animPaused:a,onPreview:m,onCancel:p,onCommit:f})}
        ${vi(i)}

        ${X.length>0?d`
                <div class="mv-tile-kpis">
                  ${X.map($=>{let z=$.srStatus?`${$.label}: ${$.value} (${$.srStatus})`:`${$.label}: ${$.value}`;return $e(n,{baseClass:"mv-metric-item mv-kpi-chip mv-tile-kpi-item",icon:$.icon,label:$.label,srLabel:!0,value:$.value,srStatus:$.srStatus,entityId:$.entityId,tone:$.tone,title:z,ariaLabel:z})})}
                </div>
              `:g}
      </div>
    </ha-card>
  `}var Bi=4e3,Wi=3e3;function Ce(t,n){return t===null||n===null||t!==n}function dt(t){let n=typeof t=="string"?t.trim():"";return n?n.replace(/\/+$/,"")||"/":""}function Fi(t,n,e){if(!t)return!1;if(e===t)return!0;if(!n.startsWith("/")){let i=dt(`/${n}`);if(t===i)return!0}return!1}function zi(t){return _(t.entities.supply_level)??_(t.entities.extract_level)??_(t.entities.operation_mode)??_(t.entities.connectivity)}var Ri=class extends Ot{constructor(){super({subscribeType:Ge.subscribeRoomOverview,fallbackType:Ge.roomOverview,initialConfig:{}});this._lastNonZero=He;this._lastNonZeroUnitKey=null;this._lastAirflowLinked=null;this._lastWriteIntent=null;this._confirmedTimer=null;this._committedTargetTimer=null;this._rampGraceTimer=null;this._awaitingConfirm=!1;this._awaitingConfirmSince=null;this._actionGen=0;this._linkToggleGen=0;this._linkToggleInFlight=!1;this._currentFanRate=0;this._onModeMenuEscape=e=>{!this._modeMenuOpen||e.key!=="Escape"||e.defaultPrevented||e.isComposing||e.repeat||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||(e.preventDefault(),this._closeModeMenu(!0))};this._onModeMenuOutsideEvent=()=>{this._modeMenuOpen&&this._closeModeMenu(!1)};this._handleTogglePower=e=>{this._onTogglePower(e)};this._splitOverride=null,this._previewSupply=null,this._previewExtract=null,this._committedTarget=null,this._busy=!1,this._showConfirmed=!1,this._modeMenuOpen=!1,this._animVis=new Tt(this),this._flowAnim=new Ct(this),this._escape=new Rt(this),this._outsidePointer=new Mt(this,{includeClick:!0}),this._popoutPosition=new Dt(this)}static{this._meta=ht("meltem-room-card")}static{this.styles=[gt,bt,yt,wt,xt,kt,_t,ki]}static{this.properties={_splitOverride:{state:!0},_previewSupply:{state:!0},_previewExtract:{state:!0},_committedTarget:{state:!0},_busy:{state:!0},_showConfirmed:{state:!0},_modeMenuOpen:{state:!0}}}_normalizeConfig(e){let i=xe(e.navigation_path),o=xe(e.settings_path);return{type:xe(e.type),unit:qe(e.unit),entity:qe(e.entity),layout:e.layout==="full"||e.layout==="compact"||e.layout==="tile"?e.layout:void 0,show_header:Ee(e.show_header),show_profile_badge:Ee(e.show_profile_badge),show_kpis:Ee(e.show_kpis),kpi_mode:e.kpi_mode==="all"||e.kpi_mode==="overview"||e.kpi_mode==="air_quality"||e.kpi_mode==="none"?e.kpi_mode:void 0,navigation_path:Ye(i,!0)?i:void 0,settings_path:Ye(o,!0)?o:void 0,language:xe(e.language)}}_configResetAction(e,i,o){return i.unit!==e.unit||i.entity!==e.entity?"clear":super._configResetAction(e,i,o)}_onConfigChanged(e,i){i.unit!==e.unit||i.entity!==e.entity?this._resetTransientState(!0):_e(i)!==_e(e)&&(this._previewSupply=null,this._previewExtract=null,this._closeModeMenu(!1))}_cardSizeOptions(){return{layout:_e(this._config)}}_hassReactivitySignature(e){let i=this._widget.data;if(!e||!i?.found)return"";let o=i.entities;return[G(e,_(o.extract_air_temperature)),G(e,_(o.supply_air_temperature)),G(e,_(o.outdoor_air_temperature)),G(e,_(o.dew_point_extract_air))].join("|")}_onHassChanged(e,i){i||(this._previewSupply=null,this._previewExtract=null,this._clearCommittedTarget(),this._clearRampGraceTimer(),this._closeModeMenu(!1))}disconnectedCallback(){super.disconnectedCallback(),this._resetTransientState(!1),this._escape.stop(),this._outsidePointer.stop(),this._popoutPosition.stop()}updated(e){super.updated(e),this._syncModeMenuControllers(),this._syncFanAnimation()}_syncModeMenuControllers(){let e=this.isConnected&&this._modeMenuOpen;this._escape.sync(e,this._onModeMenuEscape),this._outsidePointer.sync(e,this._onModeMenuOutsideEvent,i=>{let o=this.shadowRoot?.querySelector(".mv-mode-menu-anchor");return!!(o&&i.includes(o))}),this._popoutPosition.sync(e,()=>[{panel:this.shadowRoot?.querySelector(".mv-mode-menu"),anchor:this.shadowRoot?.querySelector(".mv-mode-trigger"),preferredPlacement:"below",topLayer:!0,align:"start",minWidth:248,maxHeight:420}])}_syncFanAnimation(){this._flowAnim.setPaused(this._animVis.paused);let e=this.shadowRoot?.querySelector(".mv-fan-rotor")??null;if(!e){this._flowAnim.prune(new Set);return}if(this._flowAnim.prune(new Set([e])),this._flowAnim.syncFan(e,this._currentFanRate),typeof e.getAnimations=="function")for(let i of e.getAnimations())i.finished?.catch?.(()=>{})}_resetTransientState(e){this._actionGen+=1,this._linkToggleGen+=1,this._linkToggleInFlight=!1,this._busy=!1,this._previewSupply=null,this._previewExtract=null,this._clearCommittedTarget(),this._closeModeMenu(!1),this._awaitingConfirm=!1,this._awaitingConfirmSince=null,this._clearConfirmedState(),this._clearRampGraceTimer(),e&&(this._splitOverride=null,this._lastAirflowLinked=null,this._lastNonZero=He,this._lastNonZeroUnitKey=null,this._lastWriteIntent=null)}_effectiveData(e){if(this._committedTarget===null||!C(e))return e;let{supply:i,extract:o}=this._committedTarget,a=i===0&&o===0;return{...e,supply_level:i,extract_level:o,operation_mode:a?"off":i===o?"manual":"unbalanced",intensive_active:a?!1:e.intensive_active}}_clearCommittedTarget(){this._committedTargetTimer!==null&&(clearTimeout(this._committedTargetTimer),this._committedTargetTimer=null),this._committedTarget=null}_holdCommittedTarget(e){this.isConnected&&(this._committedTargetTimer!==null&&clearTimeout(this._committedTargetTimer),this._committedTarget=e,this._committedTargetTimer=Se(setTimeout(()=>{this._committedTargetTimer=null,this._committedTarget=null},Wi)))}_clearConfirmedState(){this._confirmedTimer!==null&&(clearTimeout(this._confirmedTimer),this._confirmedTimer=null),this._showConfirmed=!1}_clearRampGraceTimer(){this._rampGraceTimer!==null&&(clearTimeout(this._rampGraceTimer),this._rampGraceTimer=null)}_syncRampGraceTimer(e){if(this._clearRampGraceTimer(),!this.isConnected||!C(e))return;let i=it(e,this._widget.serverNowMs());i<=0||(this._rampGraceTimer=Se(setTimeout(()=>{this._rampGraceTimer=null,this.requestUpdate()},i+50)))}_openModeMenu(e){this._modeMenuOpen=!0,e==="first"?Xe(this,".mv-mode-menu .mv-menu-item"):e==="last"&&this.updateComplete.then(()=>{if(!this.isConnected||!this._modeMenuOpen)return;let i=Array.from(this.shadowRoot?.querySelectorAll(".mv-mode-menu .mv-menu-item")??[]).filter(o=>!o.hidden&&!o.disabled&&o.getAttribute("aria-disabled")!=="true");i[i.length-1]?.focus()})}_closeModeMenu(e){let i=this._modeMenuOpen;this._modeMenuOpen=!1,this._escape.stop(),this._outsidePointer.stop(),this._popoutPosition.stop(),e&&i&&this.shadowRoot?.querySelector(".mv-mode-trigger")?.focus?.()}_onToggleModeMenu(e){if(this._modeMenuOpen){this._closeModeMenu(!1);return}this._openModeMenu(e.detail===0?"first":"none")}_onModeTriggerKeydown(e){if(!(e.isComposing||e.altKey||e.ctrlKey||e.metaKey)){if(e.key==="ArrowDown"){e.preventDefault(),this._modeMenuOpen?Xe(this,".mv-mode-menu .mv-menu-item"):this._openModeMenu("first");return}if(e.key==="ArrowUp"){e.preventDefault(),this._openModeMenu("last");return}e.key==="Escape"&&this._modeMenuOpen&&(e.preventDefault(),e.stopPropagation(),this._closeModeMenu(!0))}}_wsParams(){let e=super._wsParams();return this._config.unit&&(e.unit=this._config.unit),this._config.entity&&(e.entity_id=this._config.entity),e}_watchKey(){let e=this._widget.data;if(!e?.found)return"";let i=[...Object.values(e.entities??{}),e.time_program_entity_id,...e.alerts.map(o=>o.entity_id)];return At(this._widget.hass?.states,i)}_onPayload(e){if(!e.found){this._resetTransientState(!0);return}let i=e.unit_key?.trim()||null;this._lastNonZeroUnitKey!==null&&i!==this._lastNonZeroUnitKey&&this._resetTransientState(!0);let o=C(e),a=_(e.time_program_entity_id)??_(e.entities.time_program);if((!o||!Fe(e,ot(e),a))&&this._closeModeMenu(!1),this._lastAirflowLinked!==null&&e.airflow_linked!==this._lastAirflowLinked&&(this._splitOverride!==null&&e.airflow_linked===!this._splitOverride||(this._splitOverride=null,this._previewSupply=null,this._previewExtract=null)),!o)this._previewSupply=null,this._previewExtract=null,this._clearCommittedTarget(),this._clearConfirmedState(),this._clearRampGraceTimer();else if(this._committedTarget!==null){let r=K(e),l=r.supply!==this._committedTarget.prevSupply||r.extract!==this._committedTarget.prevExtract,s=Ce(e.write_status_at,this._committedTarget.prevWriteAt);(l||e.level_source==="pending"||s&&(e.write_status==="superseded"||Z(e.write_status)))&&this._clearCommittedTarget()}if(this._lastAirflowLinked=e.airflow_linked,i&&this._lastNonZeroUnitKey!==i&&(this._lastNonZeroUnitKey=i,this._lastNonZero=Ft(i,e.max_airflow)),o){let{supply:r,extract:l}=K(e),s=Math.max(r??0,l??0);s>0&&!e.intensive_active&&(this._lastNonZero=s,zt(i,s,e.max_airflow))}e.write_status!=="confirmed"&&this._showConfirmed&&this._clearConfirmedState(),e.write_status==="confirmed"&&this._awaitingConfirm?Ce(e.write_status_at,this._awaitingConfirmSince)&&(this._awaitingConfirm=!1,this._awaitingConfirmSince=null,o&&this._armConfirmedTimer()):this._awaitingConfirm&&Z(e.write_status)&&Ce(e.write_status_at,this._awaitingConfirmSince)&&(this._awaitingConfirm=!1,this._awaitingConfirmSince=null),this._syncRampGraceTimer(e)}_armConfirmedTimer(){this.isConnected&&(this._confirmedTimer!==null&&clearTimeout(this._confirmedTimer),this._showConfirmed=!0,this._confirmedTimer=Se(setTimeout(()=>{this._confirmedTimer=null,this._showConfirmed=!1},Bi)))}async _runAction(e,i){if(this._busy||!this._widget.hass)return!1;let o=++this._actionGen,a=this._widget.data,r=a?.write_status_at??null;this._busy=!0,this._clearCommittedTarget(),this._clearConfirmedState(),this._awaitingConfirm=!0,this._awaitingConfirmSince=r;try{if(await e(),o!==this._actionGen||!this.isConnected||!this._widget.isSubscribed&&(await this._widget.refresh(),o!==this._actionGen||!this.isConnected))return!1;let l=this._widget.data,s=l!==a&&l?.found&&Ce(l.write_status_at,r)?l.write_status:null;if(Z(s)){let m=te(je,this._lang()),p=l?.write_status_detail?.trim()||m[s];J(p,{host:this,kind:s==="failed"?"error":"warning"})}else i&&J(i,{host:this,kind:"info"});return!0}catch(l){return o!==this._actionGen||!this.isConnected||(this._awaitingConfirm=!1,this._awaitingConfirmSince=null,J(Ne(l,void 0,this._lang()),{host:this,kind:"error"})),!1}finally{o===this._actionGen&&(this._busy=!1)}}async _sendAirflow(e,i,o,a){let r=this._widget.hass;if(!r||this._busy||!C(e)){this._previewSupply=null,this._previewExtract=null;return}let l=L(i,e.max_airflow),s=L(o,e.max_airflow),m=te(le,this._lang());if(Te(e,l,s)){this._previewSupply=null,this._previewExtract=null,J(m.frost_split_blocked,{host:this,kind:"warning"});return}this._lastWriteIntent={kind:"airflow",supply:l,extract:s};let p=a?.suppressSuccessToast?null:l===0&&s===0?m.toast_airflow_off:l===s?ee(m.toast_airflow_sent_coupled,{value:l}):ee(m.toast_airflow_sent,{supply:l,extract:s}),f=K(e);this._previewSupply=l,this._previewExtract=s;let v=this._actionGen+1,c=!1;try{c=await this._runAction(async()=>{let u=_(e.device_id);if(u){await ie(r,"meltem_ventilation","set_airflow",{supply_airflow:l,extract_airflow:s},{device_id:u});return}let h=_(e.entities.supply_level),x=_(e.entities.extract_level);if(!h&&!x)throw new Error(m.error_no_target_entity);let P=s!==l,S=_(e.entities.link_airflow);P&&e.airflow_linked&&S&&await ie(r,"switch","turn_off",{entity_id:S}),h&&await ie(r,"fan","set_percentage",{entity_id:h,percentage:Je(l,e.max_airflow)}),x&&(!h||!e.airflow_linked||P)&&await ie(r,"fan","set_percentage",{entity_id:x,percentage:Je(s,e.max_airflow)})},p)}finally{if(this._actionGen===v){let u=this._widget.data,h=u?.found?K(u):null,x=u!==null&&Ce(u.write_status_at,e.write_status_at),P=u!==e&&(u?.level_source==="pending"||x&&(u?.write_status==="superseded"||Z(u?.write_status??null))||h?.supply!==f.supply||h?.extract!==f.extract);c&&this.isConnected&&this._widget.isSubscribed&&u?.found&&C(u)&&!P&&(l!==f.supply||s!==f.extract)&&this._holdCommittedTarget({supply:l,extract:s,prevSupply:f.supply,prevExtract:f.extract,prevWriteAt:e.write_status_at}),this._previewSupply=null,this._previewExtract=null}}}async _onTogglePower(e){if(!this._widget.hass||this._busy||!C(e))return;let i=this._effectiveData(e);if(ae(i)){let a=L(this._lastNonZero,e.max_airflow);await this._sendAirflow(e,a,a);return}(K(i).known||se(e.operation_mode)||e.intensive_active)&&await this._sendAirflow(e,0,0)}async _onSetSplitMode(e,i,o){let a=this._widget.hass;if(!a||this._busy||!C(e)||i===o)return;if(e.frost_protection_active===!0&&i){let p=te(le,this._lang());J(p.frost_split_blocked,{host:this,kind:"warning"});return}let r=this._splitOverride;this._splitOverride=i,this._previewSupply=null,this._previewExtract=null;let l=_(e.entities.link_airflow);if(!l)return;let s=!i;if(!this._linkToggleInFlight&&e.airflow_linked===s)return;let m=++this._linkToggleGen;this._linkToggleInFlight=!0;try{if(await ie(a,"switch",s?"turn_on":"turn_off",{entity_id:l}),m!==this._linkToggleGen||!this.isConnected)return;this._widget.isSubscribed||await this._widget.refresh()}catch(p){if(m!==this._linkToggleGen||!this.isConnected)return;this._splitOverride=r,J(Ne(p,void 0,this._lang()),{host:this,kind:"error"})}finally{m===this._linkToggleGen&&(this._linkToggleInFlight=!1)}}async _onSelectPreset(e,i,o=!1){let a=this._widget.hass,r=_(e.entities.preset_mode);if(!a||this._busy||!C(e)||!r)return;if(!o){let s=this._effectiveData(e),m=K(s),p=ae(s),f=se(e.operation_mode);if(Re(s,m,!0,p,f)===i)return}this._lastWriteIntent={kind:"preset",option:i};let l=te(le,this._lang());await this._runAction(async()=>{await ie(a,"select","select_option",{entity_id:r,option:i})},l.toast_preset_sent)}async _onToggleIntensive(e,i){let o=this._widget.hass,a=_(e.entities.intensive);if(!o||this._busy||!C(e)||!a)return;let r=i??!e.intensive_active;this._lastWriteIntent={kind:"intensive",turnOn:r};let l=te(le,this._lang());await this._runAction(async()=>{await ie(o,"switch",r?"turn_on":"turn_off",{entity_id:a})},r?l.toast_intensive_on:l.toast_intensive_off)}async _onSelectMode(e,i,o=!1){let a=this._widget.hass,r=_(e.entities.operation_mode);if(!a||this._busy||!C(e)||!r)return;if(!o){if(i==="inactive"){if(!se(e.operation_mode)&&e.operation_mode!==null)return}else if(e.operation_mode===i)return}this._lastWriteIntent={kind:"mode",option:i};let l=te(le,this._lang()),s=i==="inactive"?l.toast_mode_manual_sent:we(i)?l.toast_mode_sent:l.toast_program_sent;await this._runAction(async()=>{await ie(a,"select","select_option",{entity_id:r,option:i})},s)}async _onToggleTimeProgram(e,i){let o=this._widget.hass,a=_(e.time_program_entity_id)??_(e.entities.time_program);if(!o||this._busy||!C(e)||!a)return;let r=i??e.time_program_active!==!0;this._lastWriteIntent={kind:"time_program",turnOn:r};let l=te(le,this._lang());await this._runAction(async()=>{await ie(o,"switch",r?"turn_on":"turn_off",{entity_id:a})},r?l.toast_schedule_on:l.toast_schedule_off)}async _onRetryWrite(e){if(!this._widget.hass||this._busy||!C(e))return;let i=this._lastWriteIntent;if(i){i.kind==="airflow"?await this._sendAirflow(e,i.supply,i.extract):i.kind==="preset"?await this._onSelectPreset(e,i.option,!0):i.kind==="intensive"?await this._onToggleIntensive(e,i.turnOn):i.kind==="time_program"?await this._onToggleTimeProgram(e,i.turnOn):await this._onSelectMode(e,i.option,!0);return}let o=K(e);o.supply!==null&&o.extract!==null&&await this._sendAirflow(e,o.supply,o.extract)}_buildRenderView(e,i,o,a,r){let l=_e(this._config),s=l==="tile",m=l==="compact",p=C(e),f=s?!1:Kt(e,this._splitOverride),v=this._effectiveData(e),c=K(v),u=Yt(v,{supply:this._previewSupply,extract:this._previewExtract},f,o),h=Xt(e.write_status,e.write_status_detail,this._showConfirmed,o),x=h&&We(h.status)?h:null,P=p&&se(e.operation_mode),S=ot(e),R=_(e.time_program_entity_id)??_(e.entities.time_program),T=p&&e.time_program_active===!0,E=p&&e.time_program_write_status==="pending",D=p&&e.frost_protection_active===!0,V=ae(v),A=p&&!V&&u.mode!=="unknown",B=L(this._lastNonZero,e.max_airflow),N=A?i.power_off:i.power_on_restore.replaceAll("{value}",String(B)),O=A?i.power_off:i.power_restore_title.replaceAll("{airflow}",String(B)),k=u.supplyValue!==null?`${u.supplyValue}\xA0${o.m3h_unit}`:o.unknown,w=u.extractValue!==null?`${u.extractValue}\xA0${o.m3h_unit}`:o.unknown,X=u.mode==="split"?`${o.supply} ${k}, ${o.extract} ${w}`:void 0,j=this._previewSupply!==null||this._previewExtract!==null,q=!!x||this._busy||this._committedTarget!==null||it(e,this._widget.serverNowMs())>0,H=q?null:qt(e,c,f,u.mode,j),M=c.known?ge(c):null,ne=nt(e,f?c.supply:c.supply??M,e.supply_measured,u.mode,j,q),b=nt(e,f?c.extract:c.extract??M,e.extract_measured,u.mode,j,q),W=Zt(e,H,ne,b),Q=W!==null,I=!!(_(e.device_id)||_(e.entities.supply_level)||_(e.entities.extract_level)),$=I||!!_(e.entities.link_airflow),z=I&&(V||c.known||P||!!e.intensive_active),he=!p||this._busy||!this._widget.hass,Me=p&&!!v.intensive_active,Pe=!x&&!f&&!j&&!he&&I&&c.known&&c.supply!==c.extract,F=!!(this._lastWriteIntent||I&&c.known),$i=h?h.detail?`${h.label}: ${h.detail}`:h.label:"",ye=this._config.navigation_path,Ci=dt(this.ownerDocument?.defaultView?.location?.pathname??""),Mi=ye?dt(fe(ye,this)):"",Pi=!!(ye&&!Fi(Ci,ye,Mi)),Si=zi(e),Ai=Ut(v,this._committedTarget!==null,l);return{data:e,effectiveAvailable:p,room:i,common:o,lang:a,layout:l,compact:m,tone:Nt(e,l),badgeTone:Gt(v,l),fanVisual:Ai,modeBadge:jt(v,o,l),modeMenuOptions:S,splitMode:f,target:c,headline:u,writeBadge:h,inlineWriteBadge:x,actualMismatch:H,supplyDivergence:ne,extractDivergence:b,measuredSummaryValue:W,hasDivergence:Q,isAutomatedMode:P,isFrostLocked:D,isStopped:V,isRunning:A,powerAriaLabel:N,powerTitle:O,splitAriaLabel:X,controlsDisabled:he,canControlAirflow:I,canTogglePower:z,canToggleLink:$,canRetryWrite:F,showBalanceApply:Pe,isIntensiveActive:Me,timeProgramEntity:R,isTimeProgramActive:T,isTimeProgramPending:E,isPending:p&&e.level_source==="pending"||this._busy,sliderTone:Me?"intensive":"balanced",showHeader:this._config.show_header!==!1,showProfileBadge:!m&&this._config.show_profile_badge===!0&&!!e.profile_label.trim(),navPath:ye,settingsPath:this._config.settings_path,canNavigateTitle:Pi,moreInfoEntity:Si,kpiMode:Wt(this._config),isPreviewing:j,isAutoModulated:P&&e.level_source==="measured",err:r,writeAnnouncement:$i}}render(){let e=this._lang(),i=te(je,e),o=te(le,e),a=this._widget.error,r=this._widget.data,l=Et({loading:!r,hasData:!!r,error:a,errorFirst:!0,lang:e,skeletonHeights:_e(this._config)==="tile"?[24,30]:[20,40,28],onRetry:this._widget.retry,emptyMessage:r&&!r.found?i.unit_not_found:null,emptyIcon:"mdi:air-filter"});if(l)return this._currentFanRate=0,l;let s=r,m=this._buildRenderView(s,o,i,e,a);if(this._currentFanRate=m.fanVisual.playbackRate,m.layout==="tile")return Ti({host:this,hass:this._widget.hass,view:m,busy:this._busy,animPaused:this._animVis.paused,previewSupply:this._previewSupply,onRetryLoad:this._widget.retry,onTogglePower:this._handleTogglePower,onCoupledPreview:c=>{this._previewSupply=c,this._previewExtract=c},onCoupledCancel:()=>{this._previewSupply=null,this._previewExtract=null},onCoupledCommit:c=>{this._sendAirflow(s,c,c,{suppressSuccessToast:!0})}});let p=m.kpiMode!=="none"&&m.effectiveAvailable&&(s.mold_risk==="high"||!m.compact&&s.mold_risk==="elevated"),f=U(s),v=s.alerts.filter(c=>!(p&&c.code==="unit_mold_risk"||(m.showHeader||f)&&c.code==="unit_offline"));return!m.showHeader&&!m.effectiveAvailable&&(s.gateway_connected===!1&&!v.some(c=>c.code==="gateway_offline")?v=[{code:"gateway_offline",severity:"error",title:i.gateway_offline,detail:"",unit_key:s.unit_key,entity_id:null,navigation_path:null},...v]:f&&!v.some(c=>c.code==="unit_initializing")&&(v=[{code:"unit_initializing",severity:"info",title:i.initializing,detail:"",unit_key:s.unit_key,entity_id:null,navigation_path:null},...v])),d`
      <ha-card class="mv-room-card tone-${m.tone} ${m.compact?"is-compact":""}">
        ${Le({content:m.writeAnnouncement?d`${m.writeAnnouncement}`:g,role:"status",politeness:"polite",extraClass:"mv-sr-only"})}
        ${m.showHeader?fi(m,{host:this,busy:this._busy,onTogglePower:this._handleTogglePower}):g}

        <div class="mv-stack">
          ${De(a,i.retry,this._widget.retry)}
          ${wi(this,v,s.name)}
          <div class="mv-airflow-block">
            ${_i(m,{host:this,busy:this._busy,animPaused:this._animVis.paused,onTogglePower:this._handleTogglePower,onBalanceApply:(c,u)=>{this._sendAirflow(c,u,u)}})}
            ${gi(m,{host:this,onRetryWrite:c=>{this._onRetryWrite(c)}})}
            ${yi(m,{host:this,previewSupply:this._previewSupply,previewExtract:this._previewExtract,animPaused:this._animVis.paused,onSetSplitMode:(c,u,h)=>{this._onSetSplitMode(c,u,h)},onPreviewChange:c=>{"supply"in c&&(this._previewSupply=c.supply??null),"extract"in c&&(this._previewExtract=c.extract??null)},onCommitAirflow:(c,u,h)=>{this._sendAirflow(c,u,h,{suppressSuccessToast:!0})}})}
          </div>
          ${bi(m,{host:this,busy:this._busy,animPaused:this._animVis.paused,modeMenuOpen:this._modeMenuOpen,onToggleModeMenu:c=>this._onToggleModeMenu(c),onModeTriggerKeydown:c=>this._onModeTriggerKeydown(c),onCloseModeMenu:c=>this._closeModeMenu(c),onSelectMode:(c,u)=>{this._onSelectMode(c,u)},onSelectPreset:(c,u)=>{this._onSelectPreset(c,u)},onToggleIntensive:c=>{this._onToggleIntensive(c)},onToggleTimeProgram:c=>{this._onToggleTimeProgram(c)}})}
          ${xi(this,this._widget.hass,m)}
        </div>
      </ha-card>
    `}};export{Ri as MeltemRoomCard};
