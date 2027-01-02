// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as le}from"./chunk-VJ5BT4KY.js";import{a as Pt,d as St}from"./chunk-JPR4MEZX.js";import"./chunk-77XGJMW3.js";import{a as Bt}from"./chunk-KEK3GS4B.js";import"./chunk-BXOSHFAV.js";import{a as $t,b as Mt,c as At,i as Je,j as ke,k as Ee,l as Lt}from"./chunk-FXKLJPTE.js";import{Aa as Ve,Ba as oe,C as Rt,Ca as Vt,Da as Ht,G as Ct,H as qe,K as Q,N as xe,O as se,P as q,Q as Ze,R as Ae,S as Ot,T as J,U as Et,V as It,b as yt,ba as ee,c,ca as me,da as Ye,ea as Xe,f as g,fa as fe,ga as Oe,ha as Qe,ia as te,p as je,pa as ve,q as Se,qa as Ie,ra as Le,v as bt,va as De,w as wt,x as xt,y as kt,ya as Dt,z as Tt}from"./chunk-W6QFGIZO.js";import{d as gt}from"./chunk-Y2RHQXOF.js";import{C as Ge,F as Ue,b as k,c as _,j as we,m as ft,n as pe,s as _t,u as G,x as ne}from"./chunk-25MXKWEI.js";var He=40,Wt="meltem_room_last_airflow:",Te=2,Ii=14;function ce(t){let n=k(t);return n!==null&&n>=0?n:null}function Z(t){let n=k(t);return n!==null?Math.max(0,Math.round(n)):null}function Ft(t){if(!Number.isFinite(t))return 100;let n=Math.round(t);return n>0?n:100}function he(t){return t.layout==="tile"||t.layout==="compact"?t.layout:"full"}function et(t){return t.kpi_mode==="all"||t.kpi_mode==="overview"||t.kpi_mode==="air_quality"||t.kpi_mode==="none"?t.kpi_mode:t.show_kpis===!1?"none":"all"}function Nt(t,n){let e=L(He,n),i=t?.trim();if(!i||typeof localStorage>"u")return e;try{let o=localStorage.getItem(`${Wt}${i}`);if(o===null)return e;let r=L(Number(o),n);return r>0?r:e}catch{return e}}function Kt(t,n,e){let i=t?.trim();if(!i||typeof localStorage>"u")return;let o=L(n,e);if(!(o<=0))try{localStorage.setItem(`${Wt}${i}`,String(o))}catch{}}function L(t,n){let e=Ft(n);return Number.isFinite(t)?Math.min(e,Math.max(0,Math.round(t))):0}function tt(t,n){let e=Ft(n),i=L(t,e);return i<=0?0:i>=e?100:Math.min(100,Math.max(1,Math.floor(i*100/e)))}function Gt(t,n){if(n!==null)return n;if(t.airflow_linked)return!1;let{supply:e,extract:i,known:o}=N(t);return o&&e!==i}function N(t){let n=k(t.supply_level)??k(t.supply_measured),e=k(t.extract_level)??k(t.extract_measured),i=n!==null?L(n,t.max_airflow):null,o=e!==null?L(e,t.max_airflow):null;return{supply:i,extract:o,known:i!==null&&o!==null}}function it(t){let n=k(t.supply_measured),e=k(t.extract_measured);if(n!==null&&e!==null)return Math.max(0,Math.round((n+e)/2));let i=n??e;return i!==null?Math.max(0,Math.round(i)):null}function _e(t){let n=k(t.supply),e=k(t.extract);if(n!==null&&e!==null)return Math.max(0,Math.round((n+e)/2));let i=n??e;return i!==null?Math.max(0,Math.round(i)):0}function re(t){if(t.intensive_active||t.external_override_active||se(t.operation_mode))return!1;if(t.operation_mode?.trim()==="off")return!0;let{supply:n,extract:e,known:i}=N(t);return i&&n===0&&e===0}function M(t){return t.available&&t.gateway_connected!==!1}function Y(t){return t.initializing===!0&&!t.available&&t.gateway_connected!==!1}function Be(t){return!M(t)||t.write_status==="failed"||t.alerts.some(n=>n.severity==="error")}function nt(t,n){return!M(t)&&t.gateway_connected===!1&&n!=="full"&&t.write_status!=="failed"&&!t.alerts.some(e=>e.severity==="error"&&e.code!=="unit_offline")}function Re(t,n,e){return M(t)&&t.frost_protection_active===!0&&n!==e}function Ut(t,n="full"){return Y(t)||nt(t,n)?"grey":Be(t)?"red":t.frost_protection_active?"blue":t.intensive_active||t.external_override_active||q(t.write_status)||t.filter_change_due===!0||t.alerts.some(e=>e.severity==="warning")?"amber":re(t)?"grey":"green"}function jt(t,n="full"){return Y(t)||nt(t,n)?"off":Be(t)?"error":t.frost_protection_active===!0?"info":t.intensive_active===!0?"intensive":t.external_override_active===!0||q(t.write_status)||t.filter_change_due===!0||t.alerts.some(e=>e.severity==="warning")?"warn":re(t)?"off":"fan"}function Li(t,n=!1){if(Be(t)||t.frost_protection_active===!0||re(t))return null;let e=t.level_source==="pending"||n,i=e?ce(t.supply_level)??ce(t.supply_measured):ce(t.supply_measured),o=e?ce(t.extract_level)??ce(t.extract_measured):ce(t.extract_measured);return i!==null&&o!==null?Math.max(i,o):i??o}function qt(t,n=!1,e="full"){if(Y(t))return{icon:"mdi:progress-clock",playbackRate:0};if(nt(t,e))return{icon:"mdi:lan-disconnect",playbackRate:0};if(Be(t))return{icon:"mdi:fan-alert",playbackRate:0};if(t.frost_protection_active===!0)return{icon:"mdi:snowflake-alert",playbackRate:0};if(re(t))return{icon:"mdi:fan-off",playbackRate:0};let i=Li(t,n),o=Pt(i,t.max_airflow);return o>0?{icon:"mdi:fan",playbackRate:o}:t.intensive_active?{icon:"mdi:fan-plus",playbackRate:0}:se(t.operation_mode)?{icon:"mdi:fan-auto",playbackRate:0}:{icon:"mdi:fan",playbackRate:0}}function Zt(t,n,e="full"){if(!M(t))return t.gateway_connected===!1?{label:n.gateway_offline,tone:e==="full"?"error":"neutral",icon:"mdi:lan-disconnect"}:Y(t)?{label:n.initializing,tone:"neutral",icon:"mdi:progress-clock"}:{label:n.unavailable,tone:"error",icon:"mdi:lan-disconnect"};if(t.intensive_active)return{label:n.intensive,tone:"intensive",icon:"mdi:fan-plus"};if(t.external_override_active)return{label:n.external_override,tone:"warn",icon:"mdi:electric-switch-closed"};switch(t.operation_mode?.trim()){case"humidity_control":return{label:n.humidity,tone:"info",icon:"mdi:water-percent"};case"co2_control":return{label:n.co2,tone:"info",icon:"mdi:molecule-co2"};case"automatic":return{label:n.mode_automatic,tone:"info",icon:"mdi:fan-auto"};case"interval":return{label:n.mode_interval,tone:"info",icon:"mdi:timer-sync-outline"};case"temperature_program":return{label:n.mode_temperature_program,tone:"info",icon:"mdi:thermometer-auto"};case"night_ventilation":return{label:n.mode_night_ventilation,tone:"info",icon:"mdi:weather-night"};case"unbalanced":return{label:n.mode_unbalanced,tone:"info",icon:"mdi:swap-horizontal"};case"off":return{label:n.mode_off,tone:"neutral",icon:"mdi:power"};default:{let{supply:i,extract:o,known:r}=N(t);return i===null&&o===null?{label:n.unknown,tone:"neutral",icon:"mdi:help-circle-outline"}:r&&i===0&&o===0?{label:n.mode_off,tone:"neutral",icon:"mdi:power"}:r&&i!==o?{label:n.mode_unbalanced,tone:"info",icon:"mdi:swap-horizontal"}:{label:n.mode_manual,tone:"neutral",icon:"mdi:fan"}}}}function ze(t){return t==="pending"||t==="confirmed"}var Di=3e4,Vi=6e4;function ot(t,n){if(t.write_status!=="confirmed"||!t.write_status_at)return 0;let e=Date.parse(t.write_status_at);if(!Number.isFinite(e)||!Number.isFinite(n))return 0;let i=n-e;if(i<-Vi)return 0;let o=Di-Math.max(0,i);return Math.max(0,o)}function rt(t,n,e,i,o,r){if(!M(t)||o||r||i==="pending_balanced"||t.level_source==="measured")return null;let a=Z(e),s=k(n);return a===null||s===null?null:Math.abs(a-s)>=Te?a:null}function Yt(t,n,e,i,o){if(!M(t)||o||i==="pending_balanced"||t.level_source==="measured")return null;let r=Z(t.supply_measured),a=Z(t.extract_measured),s=k(n.supply),l=k(n.extract),m=r!==null&&a!==null&&Math.abs(r-a)>=Te;if(!(e||s!==l||m)){let v=r!==null&&a!==null?Math.round((r+a)/2):r??a;return v===null||s===null?null:Math.abs(v-s)>=Te?String(v):null}let f=r!==null&&s!==null&&Math.abs(r-s)>=Te,h=a!==null&&l!==null&&Math.abs(a-l)>=Te;if(!f&&!h)return null;let y=r!==null?String(r):"\u2014",u=a!==null?String(a):"\u2014";return`${y}/${u}`}function Xt(t,n,e,i){if(n!==null)return n;if(e===null&&i===null)return null;let o=Z(t.supply_measured),r=Z(t.extract_measured);if(o!==null&&r!==null&&o===r)return String(o);let a=o!==null?String(o):"\u2014",s=r!==null?String(r):"\u2014";return`${a}/${s}`}function Qt(t,n,e,i){if(!M(t))return{mode:"unavailable",primary:"\u2014",secondary:i.m3h_unit,supplyText:null,extractText:null,supplyValue:null,extractValue:null,balanceDelta:null};let o=N(t),r=k(n.supply),a=k(n.extract),s=r!==null?L(r,t.max_airflow):null,l=a!==null?L(a,t.max_airflow):null,m=s??o.supply,p=l??o.extract;if(m===null&&p===null)return{mode:"unknown",primary:"\u2014",secondary:i.m3h_unit,supplyText:null,extractText:null,supplyValue:null,extractValue:null,balanceDelta:null};if(e||m!==p){let h=o.supply!==null&&o.extract!==null?o.supply-o.extract:null,y=h===null?null:h===0?i.balanced:_t(h,!0),u=m!==null?String(m):"\u2014",v=p!==null?String(p):"\u2014";return{mode:"split",primary:`${u}/${v}`,secondary:i.m3h_unit,supplyText:`${u} \u2191`,extractText:`${v} \u2193`,supplyValue:m,extractValue:p,balanceDelta:y}}let f=it(t);return s===null&&l===null&&t.level_source==="pending"&&f!==null&&f!==m?{mode:"pending_balanced",primary:`${f} \u2192 ${m}`,secondary:i.m3h_unit,supplyText:null,extractText:null,supplyValue:m,extractValue:p,balanceDelta:null}:{mode:"balanced",primary:String(m),secondary:i.m3h_unit,supplyText:null,extractText:null,supplyValue:m,extractValue:p,balanceDelta:null}}function Jt(t,n,e,i){return Ot(t,n,i,{showConfirmed:e})}function ei(t,n){if(n)return{kind:"error"};let e=k(t);if(e!==null){let i=Math.round(e);if(i<=0)return{kind:"error"};if(i<=Ii)return{kind:"warn",days:i}}return{kind:"neutral"}}function ti(t,n){return ei(t,n).kind}function ii(t,n,e){switch(t){case"fans_stopped":return n.hrv_fans_stopped;case"temperature_spread_too_small":return e.hrv_spread_small;case"missing_readings":return n.hrv_missing;default:return null}}function at(t){let n=t.operation_mode_options.length>0?t.operation_mode_options:t.sensor_control_options,e=new Set,i=[];for(let o of n){let r=typeof o=="string"?o.trim():"";!r||r==="inactive"||e.has(r)||(e.add(r),i.push(r))}return i}function ni(t,n){switch(t){case"humidity_control":return n.humidity;case"co2_control":return n.co2;case"automatic":return n.mode_automatic;case"interval":return n.mode_interval;case"temperature_program":return n.mode_temperature_program;case"night_ventilation":return n.mode_night_ventilation;default:return t}}function oi(t){switch(t){case"humidity_control":return"mdi:water-percent";case"co2_control":return"mdi:molecule-co2";case"automatic":return"mdi:fan-auto";case"interval":return"mdi:timer-sync-outline";case"temperature_program":return"mdi:thermometer-auto";case"night_ventilation":return"mdi:weather-night";default:return"mdi:tune-variant"}}function lt(t,n){switch(t){case"low":return n.preset_low;case"medium":return n.preset_medium;case"high":return n.preset_high;default:return t}}function st(t,n,e){let i;switch(t){case"low":i=n.preset_low_airflow;break;case"medium":i=n.preset_medium_airflow;break;case"high":i=n.preset_high_airflow;break;default:return null}let o=Z(i);return o===null?null:`${o}\xA0${e.m3h_unit}`}function ri(t,n,e){let i=Z(t.preset_intensive_airflow);if(i===null)return null;let o=Z(t.preset_intensive_duration);return o!==null&&o>0?J(n.preset_intensive_meta,{airflow:i,duration:o}):`${i}\xA0${e.m3h_unit}`}function mt(t){switch(t){case"low":return"mdi:fan-speed-1";case"medium":return"mdi:fan-speed-2";case"high":return"mdi:fan-speed-3";default:return"mdi:fan"}}function We(t,n,e){return t.preset_options.length>0||n.length>0||!!e}function Ce(t,n,e,i,o){if(!e||i||o||t.intensive_active||t.external_override_active===!0||n.known&&n.supply!==n.extract)return null;let r=t.preset_mode?.trim();return!r||!t.preset_options.includes(r)?null:r}function ai(t,n,e,i,o,r,a){if(!e)return{icon:"mdi:tune-variant",label:a.operation_mode,meta:null,tone:"neutral",isPresetActive:!1};if(t.external_override_active===!0)return{icon:"mdi:electric-switch-closed",label:a.external_override,meta:null,tone:"warn",isPresetActive:!1};if(o)return{icon:r.icon,label:r.label,meta:null,tone:"info",isPresetActive:!1};let s=Ce(t,n,e,i,o);return s!==null?{icon:mt(s),label:lt(s,a),meta:st(s,t,a),tone:"neutral",isPresetActive:!0}:i?{icon:"mdi:power",label:a.mode_off,meta:null,tone:"neutral",isPresetActive:!1}:n.known&&n.supply!==n.extract||t.operation_mode?.trim()==="unbalanced"?{icon:"mdi:swap-horizontal",label:a.mode_unbalanced,meta:null,tone:"info",isPresetActive:!1}:n.supply===null&&n.extract===null&&!t.intensive_active?{icon:"mdi:help-circle-outline",label:a.unknown,meta:null,tone:"neutral",isPresetActive:!1}:{icon:"mdi:fan",label:a.mode_manual,meta:null,tone:"neutral",isPresetActive:!1}}function li(t,n,e){return Et(t.dehumidification_possible,t.absolute_humidity_supply_air,t.absolute_humidity_extract_air,n,e)}function Fe(t,n){return t==="elevated"?"warn":t==="high"?n===!1?"warn":"error":"neutral"}function si(t,n,e,i="\xB0C"){let o=k(t);return o===null?null:n.dew_point_short.replaceAll("{value}",ne(o,1,e,i))}function mi(t,n,e,i="\xB0C",o){let r=o?.trim()||"",a=k(t),s=a!==null?n.dew_point_label.replaceAll("{value}",ne(a,1,e,i)):"";return r&&s?`${r}${ft(e)}${s}`:r||s||null}function ci(t,n,e,i="\xB0C"){if(!M(t)||t.mold_risk!=="elevated"&&t.mold_risk!=="high")return null;let o=t.mold_risk_extract_air_moving===!1,r=Fe(t.mold_risk,t.mold_risk_extract_air_moving),a=t.mold_risk==="high"?n.mold_risk_high:n.mold_risk_elevated,s=o?n.mold_risk_stopped_suffix.replaceAll("{label}",a):a,l=ne(t.dew_point_extract_air,1,e,i),m=k(t.mold_risk_surface_rh),p=k(t.mold_risk_dew_point_margin_k),f;t.mold_risk_basis==="surface_temperature"&&m!==null&&p!==null?f=J(n.mold_risk_tooltip_surface,{surface_rh:pe(m,0,e),margin:we(p,1,e),dew_point:l}):f=J(n.mold_risk_tooltip_extract,{rh:pe(t.humidity_extract_air,0,e),dew_point:l});let h=o?`${f} ${n.mold_risk_tooltip_stopped}`:f;return{level:t.mold_risk,label:s,tone:r,stopped:o,icon:"mdi:water-alert-outline",tooltip:h}}function ui(t,n,e){if(!M(t)||re(t))return null;let i=ce(t.air_change_rate);if(i===null||i<=0)return null;let o=we(i,2,e),r=n.air_change_rate_label.replaceAll("{rate}",o),a=ce(t.room_volume_m3),s=a!==null&&a>0?J(n.air_change_rate_tooltip,{rate:o,volume:Number.isInteger(a)?we(a,0,e):we(a,1,e)}):null;return{heading:n.air_change_rate_heading,label:r,icon:"mdi:weather-windy",tooltip:s}}function ct(t,n){let e=n.trim();if(!e)return t;let i=`${e}: `;return t.startsWith(i)?t.slice(i.length):t}function zt(t){return t==="error"?0:t==="warn"?1:2}function Hi(t){return t.severity==="error"?"mdi:alert-circle-outline":t.code==="unit_frost"?"mdi:snowflake-alert":t.code==="unit_filter"?"mdi:air-filter":t.severity==="warning"?"mdi:alert-outline":"mdi:information-outline"}function di(t,n,e,i){let o=[];for(let l of t.alerts){if(l.code==="unit_offline")continue;let m=l.severity==="error"?"error":l.severity==="warning"?"warn":"info";o.push({severity:m,icon:Hi(l),text:ct(l.title,t.name),entityId:l.entity_id})}if(i&&q(i.status)){let l=i.status==="failed"?"error":"warn",m=i.detail?`${i.label}: ${i.detail}`:i.label,p=t.entities.supply_level??t.entities.extract_level??null;o.push({severity:l,icon:i.icon,text:m,entityId:p})}if(!t.alerts.some(l=>l.code==="unit_filter")){let l=ei(t.days_until_filter_change,t.filter_change_due);if(l.kind!=="neutral"){let m=t.entities.days_until_filter_change??t.entities.filter_change_due??null;o.push({severity:l.kind,icon:"mdi:air-filter",text:l.kind==="error"?n.filter_due:e.filter_days.replaceAll("{days}",String(l.days)),entityId:m})}}if(o.length===0)return null;o.sort((l,m)=>zt(l.severity)-zt(m.severity));let a=o[0],s=o.find(l=>l.entityId!==null)?.entityId??null;return{severity:a.severity,icon:a.icon,label:o.map(l=>l.text).join(" \xB7 "),count:o.length,entityId:s}}function pi(t,n,e,i,o="\xB0C",r){if(e==="none")return[];let a=[],s=e==="all"||e==="overview",l=k(t.extract_air_temperature);s&&l!==null&&a.push({key:"room_temp",icon:"mdi:home-thermometer-outline",label:n.room,value:ne(l,1,i,o),entityId:t.entities.extract_air_temperature,tone:"neutral"});let m=k(t.humidity_extract_air);if(s&&t.supports_humidity&&m!==null){let u=M(t)?Fe(t.mold_risk,t.mold_risk_extract_air_moving):"neutral",v=u!=="neutral"&&r?t.mold_risk==="high"?r.mold_risk_high:r.mold_risk_elevated:void 0;a.push({key:"humidity",icon:u!=="neutral"?"mdi:water-alert-outline":"mdi:water-percent",label:n.humidity,value:pe(m,0,i),entityId:t.entities.humidity_extract_air,tone:u,...v?{srStatus:v}:{}})}let p=Z(t.co2_extract_air);t.supports_co2&&p!==null&&a.push({key:"co2",icon:"mdi:molecule-co2",label:n.co2,value:`${p}\xA0ppm`,entityId:t.entities.co2_extract_air,tone:Ae(p)});let f=Z(t.voc_supply_air),h=f??Z(t.voc_extract_air),y=f!==null?t.entities.voc_supply_air:t.entities.voc_extract_air;return a.length<3&&t.supports_voc&&h!==null&&a.push({key:"voc",icon:"mdi:air-purifier",label:n.voc,value:`${h}\xA0ppm`,entityId:y,tone:"neutral"}),a}function hi(t,n){let e=t.trim();return e?`${e} ${n}`:n}function ut(t,n){let{headline:e,splitAriaLabel:i}=t,o=n==="tile"?"mv-tile-flow is-split":"mv-split-readout",r=n==="tile"?"mv-tile-split-num":"mv-supply-val",a=n==="tile"?"mv-tile-split-num":"mv-extract-val",s=n==="tile"?"mv-tile-split-sep":"mv-hero-sep",l=n==="tile"?"mv-tile-unit":"mv-hero-unit";return c`
    <span class=${o}>
      ${i?c`<span class="mv-sr-only">${i}</span>`:g}
      <bdi dir="ltr" class="mv-split-nums" aria-hidden="true">
        <span class=${r}>
          <span>${e.supplyValue??"\u2014"}</span>
          <span class="mv-supply-arrow">↑</span>
        </span>
        <span class=${s}>/</span>
        <span class=${a}>
          <span>${e.extractValue??"\u2014"}</span>
          <span class="mv-extract-arrow">↓</span>
        </span>
      </bdi>
      ${e.secondary?c`<span class=${l} aria-hidden="true">${e.secondary}</span>`:g}
    </span>
  `}function dt(t,n){let{data:e,common:i,headline:o}=t,r=n.variant==="tile",a=r?"mv-tile-flow":"mv-hero-value",s=r?"mv-tile-unit":"mv-hero-unit",l=!r||!n.showModeChip,m=e.gateway_connected===!1?i.gateway_offline:Y(e)?i.initializing:i.unavailable,p=c`
    <span
      class="${a} ${o.mode==="unavailable"||o.mode==="unknown"?"is-muted":""} ${o.mode==="pending_balanced"?`mv-pending-pulse${n.animPaused?" is-paused":""}`:""}"
    >
      ${o.mode==="unknown"?c`
              <span aria-hidden="true">${o.primary}</span>
              <span class="mv-sr-only">${i.unknown}</span>
            `:o.mode==="unavailable"?c`
                <span aria-hidden="true">${o.primary}</span>
                ${l?c`<span class="mv-sr-only">${m}</span>`:g}
              `:o.mode==="pending_balanced"?c`<bdi dir="ltr">${o.primary}</bdi>`:r?c`<span>${o.primary}</span>`:o.primary}
      ${r&&o.secondary?c`<span
              class=${s}
              aria-hidden=${o.mode==="unavailable"||o.mode==="unknown"?"true":g}
            >${o.secondary}</span>`:g}
    </span>
  `;return r?p:c`
    <span class="mv-hero-primary">
      ${p}
      ${o.secondary?c`<span
              class=${s}
              aria-hidden=${o.mode==="unavailable"||o.mode==="unknown"?"true":g}
            >${o.secondary}</span>`:g}
    </span>
  `}function Ne(t,n){let e=`mv-icon-btn mv-power-btn ${n.extraClass??""} ${t.isRunning?"is-on":""}`.trim();return c`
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
  `}function pt(t,n,e){let i=t.inlineWriteBadge;if(!i)return g;let o=n==="tile"?"mv-chip is-compact mv-tile-mode-chip is-write":"mv-chip is-compact mv-hero-write-chip",r=n==="tile"?"mv-tile-mode-label":"mv-hero-write-label",a=i.status==="pending"?` mv-pending-pulse${e?" is-paused":""}`:i.status==="confirmed"?" mv-confirm-enter":"";return c`
    <span class="${o}${ve(i.tone)}${a}">
      <ha-icon icon=${i.icon} aria-hidden="true"></ha-icon>
      <span class=${r}>${i.label}</span>
    </span>
  `}function Ke(t){if(!t.hasDivergence||!t.measuredSummaryValue)return g;let{room:n,common:e}=t,i=`${t.measuredSummaryValue}\xA0${e.m3h_unit}`,o=n.measured_actual_summary.replaceAll("{value}",i),a=t.measuredSummaryValue.includes("/")?n.measured_actual_summary.split("{value}"):null;return c`
    <div class="mv-measured-note">
      <span>
        ${a&&a.length===2?c`${a[0]}<bdi dir="ltr">${i}</bdi>${a[1]}`:o}
      </span>
      <mv-tooltip
        .text=${n.measured_divergence_hint}
        .label=${n.measured_differs_note}
      ></mv-tooltip>
    </div>
  `}function fi(t,n){let{data:e,room:i,common:o}=t,r=t.controlsDisabled||!t.canControlAirflow,a=t.hasDivergence&&t.measuredSummaryValue?`${i.measured_actual.replaceAll("{value}",t.measuredSummaryValue)} ${o.m3h_unit}`:"";return c`
    <mv-airflow-slider
      class=${n.className}
      .value=${je(t.effectiveAvailable?n.previewSupply??_e(t.target):0)}
      .measured=${t.effectiveAvailable?it(e):null}
      .measuredText=${a}
      .max=${e.max_airflow}
      .tone=${t.sliderTone}
      .disabled=${r}
      .pending=${t.isPending}
      .paused=${n.animPaused}
      .autoModulated=${t.isAutoModulated}
      .overrideHint=${t.isAutomatedMode?i.manual_override_preview:""}
      .showTicks=${!1}
      .label=${hi(e.name,o.airflow)}
      .unitLabel=${o.m3h_unit}
      @airflow-preview=${s=>{let l=k(s.detail?.value);r||l===null||n.onPreview(l)}}
      @airflow-cancel=${n.onCancel}
      @airflow-commit=${s=>{let l=k(s.detail?.value);if(r||l===null){s.preventDefault(),n.onCancel();return}n.onCommit(l)}}
    ></mv-airflow-slider>
  `}function _i(t,n){let{data:e,effectiveAvailable:i,common:o,badgeTone:r,fanVisual:a,modeBadge:s,showProfileBadge:l,navPath:m,settingsPath:p,canNavigateTitle:f,moreInfoEntity:h,room:y}=t,{host:u}=n,v;return f&&m?v=c`
      <a
        class="mv-room-title-link"
        href=${fe(m,u)}
        title=${o.open_room.replaceAll("{unit}",e.name)}
        @click=${w=>Oe(w,m)}
      >
        <span class="mv-room-name">${e.name}</span>
        <ha-icon
          class="mv-room-title-chevron"
          icon="mdi:chevron-right"
          aria-hidden="true"
        ></ha-icon>
      </a>
    `:h?v=c`
      <button
        type="button"
        class="mv-room-title-btn"
        title=${o.open_details}
        @click=${()=>me(u,h)}
      >
        <span class="mv-room-name">${e.name}</span>
      </button>
    `:v=c`<span class="mv-room-name">${e.name}</span>`,c`
    <div class="mv-card-header">
      <div class="mv-room-header-main">
        <span
          class="mv-icon-badge mv-room-icon-badge${Ie(r)}"
          aria-hidden="true"
        >
          <ha-icon class="mv-fan-rotor" icon=${a.icon} aria-hidden="true"></ha-icon>
        </span>
        <div class="mv-room-title-block">
          <h2 class="mv-card-title mv-room-heading">${v}</h2>
          ${l?c`<span class="mv-room-profile">${e.profile_label}</span>`:g}
        </div>
      </div>
      <div class="mv-room-header-end">
        ${i?g:oe(u,{icon:s.icon,label:s.label,tone:s.tone,muted:Y(e),extraClass:"mv-room-status-chip"})}
        ${p&&!f?c`
                <a
                  class="mv-icon-btn mv-room-settings-btn"
                  href=${fe(p,u)}
                  aria-label=${y.open_room_settings.replaceAll("{unit}",e.name)}
                  title=${y.open_room_settings.replaceAll("{unit}",e.name)}
                  @click=${w=>{Je(e.unit_key,"keypad",u),Oe(w,p)}}
                >
                  <ha-icon icon="mdi:cog-outline" aria-hidden="true"></ha-icon>
                </a>
              `:g}
        ${Ne(t,{busy:n.busy,onTogglePower:n.onTogglePower})}
      </div>
    </div>
  `}function gi(t,n){let{data:e,room:i,common:o,target:r,headline:a,inlineWriteBadge:s,isPreviewing:l,showBalanceApply:m,isIntensiveActive:p,compact:f,showHeader:h,splitMode:y,effectiveAvailable:u,isStopped:v}=t,w=_e(r),b=a.mode==="split"&&a.balanceDelta===o.balanced,d=!s&&!m&&a.mode==="split"&&!!a.balanceDelta&&!b,x=_(e.entities.airflow_balance),A=a.balanceDelta&&!b?o.balance_delta.replaceAll("{delta}",a.balanceDelta):"",E=pt(t,"hero",n.animPaused),D=!!s||m||d&&!!a.balanceDelta,z=p?`${o.airflow} \xB7 ${o.intensive}`:u&&!v&&(!y&&(a.mode==="balanced"||a.mode==="pending_balanced")||b)?`${o.airflow} \xB7 ${o.balanced}`:o.airflow;return c`
    <div class="mv-hero-row">
      <div class="mv-hero-status-slot ${a.mode==="split"?"is-split":""}">
        ${E}
        ${!s&&m?oe(n.host,{icon:"mdi:scale-balance",label:c`
                  <span>${i.balance_apply.replaceAll("{value}",String(w))}</span>
                  <span class="mv-sr-only">
                    ${o.m3h_unit} —
                    ${i.balance_apply_aria.replaceAll("{value}",String(w))}
                  </span>
                `,tone:"info",compact:!0,extraClass:"mv-balance-apply-btn",onClick:()=>n.onBalanceApply(e,w)}):g}
        ${d&&a.balanceDelta?oe(n.host,{icon:"mdi:scale-balance",label:f&&!x?c`
                        <span aria-hidden="true">${a.balanceDelta}</span>
                        <span class="mv-sr-only">${A}</span>
                      `:f?a.balanceDelta:A,compact:!0,extraClass:l?"mv-balance-chip is-dragging":"mv-balance-chip",entityId:x,ariaLabel:x?A:void 0}):D?g:c`<span class="mv-hero-label">${z}</span>`}
      </div>

      <div class="mv-hero-readout ${a.mode==="split"?"is-split":""}">
        ${a.mode==="split"?ut(t,"hero"):dt(t,{variant:"hero",animPaused:n.animPaused})}
      </div>

      ${h?g:c`
              <div class="mv-hero-end">
                ${Ne(t,{busy:n.busy,onTogglePower:n.onTogglePower})}
              </div>
            `}
    </div>
  `}function yi(t,n){let{data:e,room:i,writeBadge:o,isFrostLocked:r,canRetryWrite:a,controlsDisabled:s}=t,l=o&&!ze(o.status)?o:null,m=l!==null&&q(l.status),p=r&&!t.hasDisplayedFrostAlert;return!l&&!p?g:c`
    <div class="mv-status-strip">
      ${l?m?Ve({severity:l.status==="failed"?"error":"warning",icon:l.icon,title:l.label,detail:l.detail,extraClass:"mv-write-issue-row",action:a?c`
                      <button
                        type="button"
                        class="mv-retry-btn mv-write-retry-btn"
                        ?disabled=${s}
                        @click=${()=>n.onRetryWrite(e)}
                      >
                        <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
                        <span>${i.retry_write}</span>
                      </button>
                    `:g}):Ve({severity:"info",icon:l.icon,title:l.label,detail:l.detail,extraClass:"mv-write-issue-row"}):g}
      ${p?oe(n.host,{icon:"mdi:snowflake-alert",label:i.frost_split_blocked,tone:"info",extraClass:"mv-frost-lock-chip"}):g}
    </div>
  `}function vi(t,n){let{data:e,room:i,common:o}=t,r=n.sliderDisabled,a=n.measuredDivergence!==null?`${i.measured_actual.replaceAll("{value}",String(n.measuredDivergence))} ${o.m3h_unit}`:"";return c`
    <div class="mv-split-slider-row">
      <span class="mv-split-slider-label is-${n.side}">
        <ha-icon icon=${n.icon} aria-hidden="true"></ha-icon>
        <span>${n.label}</span>
      </span>
      <mv-airflow-slider
        class="mv-split-slider"
        .value=${je(t.effectiveAvailable?n.preview??n.target??0:0)}
        .measured=${t.effectiveAvailable?n.measured:null}
        .measuredText=${a}
        .max=${e.max_airflow}
        .tone=${n.tone}
        .disabled=${r}
        .pending=${t.isPending}
        .paused=${n.animPaused}
        .autoModulated=${t.isAutoModulated}
        .overrideHint=${n.overrideHint}
        .showTicks=${!1}
        .label=${hi(e.name,n.label)}
        .unitLabel=${o.m3h_unit}
        @airflow-preview=${s=>{let l=k(s.detail?.value);r||l===null||n.onPreview(l)}}
        @airflow-cancel=${n.onCancel}
        @airflow-commit=${s=>{let l=k(s.detail?.value);if(r||l===null){s.preventDefault(),n.onCancel();return}n.onCommit(l,s)}}
      ></mv-airflow-slider>
    </div>
  `}function bi(t,n){let{data:e,room:i,common:o,target:r,splitMode:a,isFrostLocked:s,canToggleLink:l,controlsDisabled:m,canControlAirflow:p,isAutomatedMode:f,supplyDivergence:h,extractDivergence:y,sliderTone:u}=t,v=m||!p,w=f?i.manual_override_preview:"",b=r.known?_e(r):null,d=a?r.supply:r.supply??b,x=a?r.extract:r.extract??b,A=v||a&&r.extract===null,E=v||a&&r.supply===null,D=u==="intensive"?"intensive":"supply",z=u==="intensive"?"intensive":"extract",S=!a,V=s&&S,W=m||!l,O=V?i.frost_split_blocked:`${S?i.coupled_label:i.uncoupled_label} \u2014 ${i.link_toggle_aria}`;return c`
    <div class="mv-slider-section">
      <div class="mv-slider-group ${a?"is-split":"is-linked"}">
        ${Vt({linked:S,disabled:W,locked:V,ariaLabel:i.link_toggle_aria,title:O,onClick:()=>n.onSetSplitMode(e,!a,a)})}
        <div class="mv-slider-rows">
          ${vi(t,{side:"supply",tone:D,icon:"mdi:home-import-outline",label:o.supply,preview:n.previewSupply,target:d,measured:e.supply_measured,measuredDivergence:h,sliderDisabled:A,animPaused:n.animPaused,overrideHint:w,onPreview:C=>{n.onPreviewChange(a?{supply:C}:{supply:C,extract:C})},onCancel:()=>{n.onPreviewChange(a?{supply:null}:{supply:null,extract:null})},onCommit:(C,R)=>{if(!a){n.onCommitAirflow(e,C,C);return}if(r.extract!==null){if(Re(e,L(C,e.max_airflow),r.extract)){R.preventDefault(),n.onPreviewChange({supply:null}),Q(i.frost_split_blocked,{host:n.host,kind:"warning"});return}n.onCommitAirflow(e,C,r.extract)}}})}
          ${vi(t,{side:"extract",tone:z,icon:"mdi:home-export-outline",label:o.extract,preview:n.previewExtract,target:x,measured:e.extract_measured,measuredDivergence:y,sliderDisabled:E,animPaused:n.animPaused,overrideHint:w,onPreview:C=>{n.onPreviewChange(a?{extract:C}:{supply:C,extract:C})},onCancel:()=>{n.onPreviewChange(a?{extract:null}:{supply:null,extract:null})},onCommit:(C,R)=>{if(!a){n.onCommitAirflow(e,C,C);return}if(r.supply!==null){if(Re(e,r.supply,L(C,e.max_airflow))){R.preventDefault(),n.onPreviewChange({extract:null}),Q(i.frost_split_blocked,{host:n.host,kind:"warning"});return}n.onCommitAirflow(e,r.supply,C)}}})}
        </div>
      </div>
    </div>
  `}function Bi(t,n){let{data:e,effectiveAvailable:i,room:o,common:r,target:a,modeBadge:s,modeMenuOptions:l,isAutomatedMode:m,isStopped:p,isIntensiveActive:f,timeProgramEntity:h,isTimeProgramActive:y,isTimeProgramPending:u,controlsDisabled:v}=t,{host:w,animPaused:b,modeMenuOpen:d,onToggleModeMenu:x,onModeTriggerKeydown:A,onCloseModeMenu:E,onSelectMode:D,onSelectPreset:z,onToggleTimeProgram:S}=n,V=_(e.entities.preset_mode),W=_(e.entities.operation_mode),O=e.preset_options.length>0,C=l.length>0,R=!!h,U=v||!(O&&!!V)&&!(C&&!!W)&&!R,ae=Ce(e,a,i,p,m),I=ai(e,a,i,p,m,s,r),P=[];if(O){P.push({kind:"heading",label:r.quick_mode,className:"mv-room-menu-heading"});let $=f||e.external_override_active===!0;for(let F of e.preset_options){let ge=i&&e.preset_mode===F&&$;P.push({label:lt(F,r),icon:mt(F),meta:st(F,e,r),active:ae===F,disabled:v||!V,role:"menuitemradio",title:ge?o.preset_after_override:void 0,onSelect:()=>{E(!0),z(e,F)}})}}if(C){P.length>0&&P.push("divider"),P.push({kind:"heading",label:r.operation_mode,className:"mv-room-menu-heading"});let $=v||!W,F=i&&!m&&!p&&!f&&e.external_override_active!==!0&&!(a.supply===null&&a.extract===null)&&ae===null,ge=l.filter(B=>xe(B)),Pe=l.filter(B=>!xe(B)),ye=B=>({label:ni(B,r),icon:oi(B),active:i&&e.operation_mode===B,disabled:$,role:"menuitemradio",onSelect:()=>{E(!0),D(e,B)}});P.push({label:o.mode_manual,icon:"mdi:fan",active:F,disabled:$,role:"menuitemradio",onSelect:()=>{E(!0),D(e,"inactive")}});for(let B of ge)P.push(ye(B));for(let B of Pe)P.push(ye(B))}if(R){P.length>0&&P.push("divider");let $=u?` mv-pending-pulse${b?" is-paused":""}`:"";P.push({label:r.time_program,icon:u?"mdi:progress-clock":"mdi:calendar-clock",meta:y?o.schedule_state_on:o.schedule_state_off,active:y,disabled:v,role:"menuitemcheckbox",extraClass:`mv-schedule-menu-item${$}`,onSelect:()=>{E(!0),S(e)}})}let ie=w.shadowRoot?.querySelector(".mv-mode-trigger")??null,T=I.isPresetActive?" is-active":ve(I.tone),H=i&&R&&(y||u),j=u?` mv-pending-pulse${b?" is-paused":""}`:"",K=R?t.settingsPath??(t.canNavigateTitle?t.navPath:void 0):void 0;return K&&(P.length>0&&P.push("divider"),P.push({label:o.schedule_configure,trailingIcon:"mdi:chevron-right",role:"menuitem",href:fe(K,w),extraClass:"mv-room-menu-footer-link",onSelect:$=>{E(!1),t.settingsPath&&Je(e.unit_key,"schedule",w),Oe($,K)}})),c`
    <div class="mv-menu-anchor mv-mode-menu-anchor">
      <button
        type="button"
        class="mv-chip mv-mode-trigger${T}${d?" is-open":""}"
        aria-haspopup="menu"
        aria-expanded=${d?"true":"false"}
        title=${o.mode_select_aria}
        ?disabled=${U}
        @click=${x}
        @keydown=${A}
      >
        <span class="mv-mode-trigger-main">
          <ha-icon icon=${I.icon} aria-hidden="true"></ha-icon>
          <span class="mv-chip-truncate">${I.label}</span>
          ${I.meta?c`<span class="mv-mode-trigger-meta">· ${I.meta}</span>`:g}
        </span>
        <span class="mv-sr-only">
          (${o.mode_select_aria}${H?`, ${o.schedule_chip_on}`:""})
        </span>
        <span class="mv-mode-trigger-end" aria-hidden="true">
          ${H?c`
                  <span
                    class="mv-mode-schedule-badge${j}"
                    title=${o.schedule_chip_on}
                  >
                    <ha-icon
                      icon=${u?"mdi:progress-clock":"mdi:calendar-clock"}
                      aria-hidden="true"
                    ></ha-icon>
                  </span>
                `:g}
          <ha-icon
            class="mv-mode-chevron ${d?"is-open":""}"
            icon="mdi:chevron-down"
            aria-hidden="true"
          ></ha-icon>
        </span>
      </button>
      ${Ht({open:d,items:P,ariaLabel:o.mode_select_aria,align:"start",extraClass:"mv-mode-menu",onClose:()=>E(!1),restoreFocusTo:ie})}
    </div>
  `}function wi(t,n){let{data:e,room:i,common:o,modeMenuOptions:r,timeProgramEntity:a,isIntensiveActive:s,controlsDisabled:l}=t,m=We(e,r,a),p=e.supports_intensive;if(!m&&!p)return g;let f=_(e.entities.intensive),h=p?ri(e,i,o):null,y=e.external_override_active===!0&&!s?i.external_override_tooltip:i.intensive_tooltip,u=h?`${h} \u2014 ${y}`:y,v=m&&p?"mv-controls-row":m?"mv-controls-row is-menu-only":"mv-controls-row is-single-control";return c`
    <div class="mv-room-toolbar" aria-busy=${n.busy?"true":g}>
      <div class=${v} role="group" aria-label=${o.quick_mode}>
        ${m?Bi(t,n):g}
        ${p?c`
                <button
                  type="button"
                  class="mv-btn-secondary mv-intensive-btn ${s?"is-active":""}"
                  aria-pressed=${s?"true":"false"}
                  title=${u}
                  ?disabled=${l||!f||e.external_override_active===!0&&!s}
                  @click=${()=>n.onToggleIntensive(e)}
                >
                  <ha-icon icon="mdi:fan-plus" aria-hidden="true"></ha-icon>
                  <span>${o.intensive}</span>
                </button>
              `:g}
      </div>
    </div>
  `}function xi(t,n,e){let i=n.filter(o=>o.title.trim()||o.detail.trim());return c`
    <div
      class="mv-alert-stack ${i.length===0?"is-empty":""}"
      role="status"
      aria-live="polite"
    >
      ${i.map(o=>{let r=_(o.entity_id);return Ve({severity:o.severity,icon:o.code==="unit_initializing"?"mdi:progress-clock":void 0,title:ct(o.title,e),detail:o.detail,onClick:r?()=>me(t,r):void 0})})}
    </div>
  `}function vt(t){let n=k(t);return n!==null?Math.max(0,Math.round(n)):null}function $e(t,n){let e=_(n.entityId),i=n.title?.trim()||"",o=n.ariaLabel?.trim()||"",r=n.extraClass?.trim()?` ${n.extraClass.trim()}`:"",a=`${n.baseClass}${ve(n.tone)}${r}`,s=c`
    <ha-icon icon=${n.icon} aria-hidden="true"></ha-icon>
    ${n.label?n.srLabel?e?g:c`<span class="mv-sr-only">${n.label}: </span>`:c`<span class="mv-kpi-chip-label">${n.label}</span>`:g}
    ${n.value?c`<span class="mv-kpi-chip-val">${n.value}</span>`:g}
    ${n.subValue?c`<span class="mv-kpi-chip-sub">· ${n.subValue}</span>`:g}
    ${!e&&n.srStatus?c`<span class="mv-sr-only"> (${n.srStatus})</span>`:g}
  `;return e?c`
      <button
        type="button"
        class=${a}
        aria-label=${o||g}
        title=${i||g}
        @click=${()=>me(t,e)}
      >
        ${s}
      </button>
    `:c`<span class=${a} title=${i||g}>${s}</span>`}function ue(t,n,e,i,o,r="neutral",a,s,l){return $e(t,{baseClass:"mv-metric-item mv-kpi-chip",icon:n,label:e,value:i,subValue:l,entityId:o,tone:r,extraClass:s,title:a})}function zi(t,n,e,i,o,r="neutral",a,s){return $e(t,{baseClass:"mv-chip mv-kpi-chip",icon:n,label:e,value:i,entityId:o,tone:r,extraClass:s,title:a})}function ki(t,n,e){let{data:i,room:o,common:r,kpiMode:a,lang:s,compact:l}=e,m=a==="all"||a==="overview",p=a==="all",f=a==="all"||a==="overview"||a==="air_quality",h=[],y=[],u=k(i.extract_air_temperature);if(m&&u!==null){let T=_(i.entities.extract_air_temperature);h.push(ue(t,"mdi:home-thermometer-outline",r.room,ne(u,1,s,G(n,T)),T))}let v=k(i.supply_air_temperature);if(p&&v!==null){let T=_(i.entities.supply_air_temperature);h.push(ue(t,"mdi:thermometer-lines",r.supply,ne(v,1,s,G(n,T)),T))}let w=k(i.outdoor_air_temperature);if(!l&&p&&w!==null){let T=_(i.entities.outdoor_air_temperature);h.push(ue(t,"mdi:thermometer",o.kpi_outdoor_temp,ne(w,1,s,G(n,T)),T))}let b=_(i.entities.dew_point_extract_air),d=G(n,b),x=a!=="none"?ci(i,o,s,d):null,A=l&&x?.level==="elevated",E=k(i.humidity_extract_air);if(m&&i.supports_humidity&&E!==null){let T=mi(i.dew_point_extract_air,o,s,d),H=A?T?`${x.label}: ${x.tooltip} (${T})`:`${x.label}: ${x.tooltip}`:T,j=l?null:si(i.dew_point_extract_air,o,s,d),K=e.effectiveAvailable?Fe(i.mold_risk,i.mold_risk_extract_air_moving):"neutral",$=K==="warn"||K==="error"?"mdi:water-alert-outline":"mdi:water-percent";h.push(ue(t,$,r.humidity,pe(E,0,s),i.entities.humidity_extract_air,K,H??void 0,void 0,j??void 0))}let D=vt(i.co2_extract_air);f&&i.supports_co2&&D!==null&&h.push(ue(t,"mdi:molecule-co2",r.co2,`${D}\xA0ppm`,i.entities.co2_extract_air,Ae(D)));let z=vt(i.voc_supply_air),S=z??vt(i.voc_extract_air),V=z!==null?i.entities.voc_supply_air:i.entities.voc_extract_air;f&&i.supports_voc&&S!==null&&h.push(ue(t,"mdi:air-purifier",r.voc,`${S}\xA0ppm`,V));let W=k(i.heat_recovery_efficiency);if(p&&W!==null)h.push(ue(t,"mdi:swap-horizontal-circle-outline",r.hrv,pe(W,0,s),i.entities.heat_recovery_efficiency,Math.round(W)>=75?"ok":"neutral"));else if(p&&!l&&i.heat_recovery_status!==null){let T=ii(i.heat_recovery_status,o,r);T&&y.push(oe(t,{icon:"mdi:swap-horizontal-circle-outline",label:c`
            <span class="mv-kpi-chip-label">${r.hrv}</span>
            <span class="mv-kpi-chip-val">—</span>
          `,entityId:i.entities.heat_recovery_efficiency,tone:"neutral",extraClass:"mv-kpi-chip mv-dehum-wrap",tooltip:{text:T,label:r.hrv}}))}if(p&&i.supports_humidity&&i.dehumidification_possible===!0){let T=li(i,s,o.dehumidify_tooltip),H=oe(t,{icon:"mdi:water-minus-outline",label:c`<span class="mv-kpi-chip-val">${r.dehumidify_possible}</span>`,entityId:i.entities.dehumidification_possible,tone:"ok",extraClass:"mv-kpi-chip mv-dehum-wrap",tooltip:{text:T,label:r.dehumidify_possible}});l?h.push(H):y.push(H)}let O=m?ui(i,o,s):null;if(O){let T=_(i.entities.air_change_rate)??_(i.entities.supply_air_flow);h.push($e(t,{baseClass:"mv-metric-item mv-kpi-chip",icon:O.icon,label:O.heading,value:O.label,entityId:T,tone:"neutral",title:O.tooltip??void 0,ariaLabel:O.tooltip?`${O.heading} ${O.label} \u2014 ${O.tooltip}`:void 0}))}if(x&&!A){let T=_(i.entities.mold_risk)??_(i.entities.dew_point_extract_air)??_(i.entities.humidity_extract_air),H=x.stopped?"mv-kpi-chip mv-mold-risk-wrap mv-mold-risk-chip is-stopped":"mv-kpi-chip mv-mold-risk-wrap mv-mold-risk-chip",j=oe(t,{icon:x.icon,label:c`<span class="mv-kpi-chip-val">${x.label}</span>`,entityId:T,tone:x.tone,extraClass:H,tooltip:{text:x.tooltip,label:x.label}});l?h.push(j):y.push(j)}let C=ti(i.days_until_filter_change,i.filter_change_due),R=k(i.days_until_filter_change),X=R!==null?Math.round(R):null,de=i.filter_change_due===!0||X!==null&&X<=0,U=de||X!==null,ae=de?o.filter_due:r.filter_days.replaceAll("{days}",String(X??0)),I=_(i.entities.days_until_filter_change)??_(i.entities.filter_change_due),P=i.alerts.some(T=>T.code==="unit_filter");return U&&C!=="neutral"&&!P&&(l?h.push(ue(t,"mdi:air-filter","",ae,I,C)):y.push(zi(t,"mdi:air-filter","",ae,I,C))),!h.length&&!y.length?g:c`
    <div class="mv-kpi-row">
      ${h.length?c`<div class="mv-metrics-grid">${h}</div>`:g}
      ${y.length?c`<div class="mv-callouts-row">${y}</div>`:g}
    </div>
  `}var Ti=yt`
  :host {
    height: 100%;
    --mv-extract-color: #c2416b;
    --mv-extract-accent: color-mix(
      in oklab,
      var(--mv-extract-color) 68%,
      var(--primary-text-color, #212121)
    );
  }

  :host(:has(.mv-menu-panel)) {
    position: relative;
    z-index: 30;
  }

  .mv-room-card {
    box-sizing: border-box;
    height: 100%;
    display: flex;
    flex-direction: column;
  }

  .mv-room-card > .mv-stack {
    flex: 1 1 auto;
    display: flex;
    flex-direction: column;
  }

  .mv-room-card .mv-kpi-row,
  .mv-room-card.is-tile .mv-tile-kpis {
    margin-block-start: auto;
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
    --mv-extract-color: #c2416b;
    --mv-slider-fill-extract: color-mix(in oklab, #c2416b 88%, #ffd6e4);
  }

  @supports (color: oklab(from white l a b)) {
    .mv-split-slider {
      --mv-slider-fill-extract: oklab(
        from #c2416b clamp(0.61, l, 0.63) calc(a * 0.9) calc(b * 0.9)
      );
    }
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
    flex: 1 1 0;
    overflow: hidden;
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
    flex: 1 1 0;
    overflow: hidden;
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
    max-width: 100%;
    min-height: 22px;
    flex-wrap: nowrap;
    overflow: hidden;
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

  @container (max-width: 220px) {
    .mv-room-card.is-tile {
      padding: 10px;
      --mv-stack-gap: 6px;
    }

    .mv-room-card.is-tile .mv-tile-row {
      align-items: flex-start;
      gap: 6px;
    }

    .mv-room-card.is-tile .mv-tile-main {
      gap: 6px;
    }

    .mv-room-card.is-tile .mv-tile-main-btn {
      padding: 2px 4px;
      margin: -2px -4px;
    }

    .mv-room-card.is-tile .mv-tile-icon {
      width: 24px;
      height: 24px;
      --mdc-icon-size: 15px;
      margin-top: 2px;
    }

    .mv-room-card.is-tile .mv-tile-name {
      font-size: var(--mv-font-m);
    }

    .mv-room-card.is-tile .mv-tile-flow {
      font-size: var(--mv-font-s);
      gap: 2px;
    }

    .mv-room-card.is-tile .mv-split-nums {
      gap: 2px;
    }

    .mv-room-card.is-tile .mv-tile-mode-chip:not(.is-write) {
      display: none;
    }

    .mv-room-card.is-tile .mv-tile-actions {
      flex-direction: column-reverse;
      align-items: flex-end;
      gap: 4px;
    }

    .mv-room-card.is-tile .mv-tile-power {
      width: 30px;
      height: 30px;
      --mdc-icon-size: 16px;
    }

    .mv-room-card.is-tile .mv-tile-alert {
      min-width: 24px;
      height: 24px;
      padding: 0 5px;
      --mdc-icon-size: 13px;
    }

    .mv-room-card.is-tile .mv-tile-alert ha-icon {
      width: 13px;
      height: 13px;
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

  @container (max-width: 340px) {
    .mv-room-card:not(.is-tile) {
      padding: 12px;
    }

    .mv-hero-row {
      flex-wrap: wrap;
      row-gap: 4px;
    }

    .mv-slider-group {
      gap: 4px;
    }

    .mv-slider-rows {
      gap: 6px 6px;
    }

    .mv-split-slider-label {
      gap: 4px;
      font-size: var(--mv-font-s);
      --mdc-icon-size: 16px;
    }

    .mv-split-slider-label ha-icon {
      width: 16px;
      height: 16px;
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
`;function Ri(t){let{host:n,hass:e,view:i,busy:o,animPaused:r,previewSupply:a,onRetryLoad:s,onTogglePower:l,onCoupledPreview:m,onCoupledCancel:p,onCoupledCommit:f}=t,{data:h,room:y,common:u,lang:v,tone:w,badgeTone:b,fanVisual:d,modeBadge:x,headline:A,writeBadge:E,inlineWriteBadge:D,showHeader:z,navPath:S,moreInfoEntity:V,kpiMode:W,err:O,writeAnnouncement:C}=i,R=di(h,y,u,E),X=pi(h,u,W,v,G(e,_(h.entities.extract_air_temperature)),y),de=!!(S||V),U=()=>{S?Ye(S,{host:n}):V&&me(n,V)},ae=D===null,I=c`
    <span class="mv-tile-sub">
      ${A.mode==="split"?ut(i,"tile"):dt(i,{variant:"tile",animPaused:r,showModeChip:ae})}
      ${D?pt(i,"tile",r):c`
              <span
                class="mv-chip is-compact mv-tile-mode-chip${ve(x.tone)}${Y(h)?" is-muted":""}"
              >
                <ha-icon icon=${x.icon} aria-hidden="true"></ha-icon>
                <span class="mv-tile-mode-label">${x.label}</span>
              </span>
            `}
    </span>
  `,P=c`
    ${z?c`
            <span
              class="mv-icon-badge mv-tile-icon${Ie(b)}"
              aria-hidden="true"
            >
              <ha-icon class="mv-fan-rotor" icon=${d.icon} aria-hidden="true"></ha-icon>
            </span>
            <span class="mv-tile-info">
              <span class="mv-tile-name">${h.name}</span>
              ${I}
            </span>
          `:c`<span class="mv-tile-info">${I}</span>`}
  `,ie=_(R?.entityId),T=R?R.count>1?J(y.tile_alerts_aria,{count:R.count,label:R.label}):R.label:"",H=!!(R&&(ie||S)),j=()=>{ie?me(n,ie):S&&Ye(S,{host:n})},K=R?c`
        <ha-icon icon=${R.icon} aria-hidden="true"></ha-icon>
        ${R.count>1?c`<span class="mv-tile-alert-count">${R.count}</span>`:g}
      `:g;return c`
    <ha-card class="mv-room-card is-tile tone-${w}">
      ${Le({content:C?c`${C}`:g,role:"status",politeness:"polite",extraClass:"mv-sr-only"})}
      <div class="mv-stack">
        ${De(O,u.retry,s)}

        <div class="mv-tile-row">
          ${z&&de?c`
                  <button
                    type="button"
                    class="mv-tile-main mv-tile-main-btn"
                    title=${S?u.open_details:g}
                    @click=${U}
                  >
                    ${P}
                  </button>
                `:c`<div class="mv-tile-main">${P}</div>`}

          <div class="mv-tile-actions">
            ${R?H?c`
                      <button
                        type="button"
                        class="mv-tile-alert is-${R.severity}"
                        aria-label=${T}
                        title=${R.label}
                        @click=${j}
                      >
                        ${K}
                      </button>
                    `:c`
                      <span
                        class="mv-tile-alert is-${R.severity}"
                        role="img"
                        aria-label=${T}
                        title=${R.label}
                      >
                        ${K}
                      </span>
                    `:g}

            ${Ne(i,{busy:o,extraClass:"mv-tile-power",onTogglePower:l})}
          </div>
        </div>

        ${fi(i,{className:"mv-tile-slider",previewSupply:a,animPaused:r,onPreview:m,onCancel:p,onCommit:f})}
        ${Ke(i)}

        ${X.length>0?c`
                <div class="mv-tile-kpis">
                  ${X.map($=>{let F=$.srStatus?`${$.label}: ${$.value} (${$.srStatus})`:`${$.label}: ${$.value}`;return $e(n,{baseClass:"mv-metric-item mv-kpi-chip mv-tile-kpi-item",icon:$.icon,label:$.label,srLabel:!0,value:$.value,srStatus:$.srStatus,entityId:$.entityId,tone:$.tone,title:F,ariaLabel:F})})}
                </div>
              `:g}
      </div>
    </ha-card>
  `}var Wi=4e3,Fi=3e3;function Me(t,n){return t===null||n===null||t!==n}function ht(t){let n=typeof t=="string"?t.trim():"";return n?n.replace(/\/+$/,"")||"/":""}function Ni(t,n,e){if(!t)return!1;if(e===t)return!0;if(!n.startsWith("/")){let i=ht(`/${n}`);if(t===i)return!0}return!1}function Ki(t){return _(t.entities.supply_level)??_(t.entities.extract_level)??_(t.entities.operation_mode)??_(t.entities.connectivity)}var Ci=class extends Lt{constructor(){super({subscribeType:Ue.subscribeRoomOverview,fallbackType:Ue.roomOverview,initialConfig:{}});this._lastNonZero=He;this._lastNonZeroUnitKey=null;this._lastAirflowLinked=null;this._lastWriteIntent=null;this._confirmedTimer=null;this._committedTargetTimer=null;this._rampGraceTimer=null;this._awaitingConfirm=!1;this._awaitingConfirmSince=null;this._actionGen=0;this._linkToggleGen=0;this._linkToggleInFlight=!1;this._currentFanRate=0;this._onModeMenuEscape=e=>{!this._modeMenuOpen||e.key!=="Escape"||e.defaultPrevented||e.isComposing||e.repeat||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||(e.preventDefault(),this._closeModeMenu(!0))};this._onModeMenuOutsideEvent=()=>{this._modeMenuOpen&&this._closeModeMenu(!1)};this._handleTogglePower=e=>{this._onTogglePower(e)};this._splitOverride=null,this._previewSupply=null,this._previewExtract=null,this._committedTarget=null,this._busy=!1,this._showConfirmed=!1,this._modeMenuOpen=!1,this._animVis=new $t(this),this._flowAnim=new St(this),this._escape=new Mt(this),this._outsidePointer=new At(this,{includeClick:!0}),this._popoutPosition=new Bt(this)}static{this._meta=gt("meltem-room-card")}static{this.styles=[wt,kt,xt,Tt,Rt,Ct,bt,Ti]}static{this.properties={_splitOverride:{state:!0},_previewSupply:{state:!0},_previewExtract:{state:!0},_committedTarget:{state:!0},_busy:{state:!0},_showConfirmed:{state:!0},_modeMenuOpen:{state:!0}}}_normalizeConfig(e){let i=ke(e.navigation_path),o=ke(e.settings_path);return{type:ke(e.type),unit:Ze(e.unit),entity:Ze(e.entity),layout:e.layout==="full"||e.layout==="compact"||e.layout==="tile"?e.layout:void 0,show_header:Ee(e.show_header),show_profile_badge:Ee(e.show_profile_badge),show_kpis:Ee(e.show_kpis),kpi_mode:e.kpi_mode==="all"||e.kpi_mode==="overview"||e.kpi_mode==="air_quality"||e.kpi_mode==="none"?e.kpi_mode:void 0,navigation_path:Xe(i,!0)?i:void 0,settings_path:Xe(o,!0)?o:void 0,language:ke(e.language)}}_configResetAction(e,i,o){return i.unit!==e.unit||i.entity!==e.entity?"clear":super._configResetAction(e,i,o)}_onConfigChanged(e,i){i.unit!==e.unit||i.entity!==e.entity?this._resetTransientState(!0):he(i)!==he(e)&&(this._previewSupply=null,this._previewExtract=null,this._closeModeMenu(!1))}_cardSizeOptions(){return{layout:he(this._config)}}_hassReactivitySignature(e){let i=this._widget.data;if(!e||!i?.found)return"";let o=i.entities;return[G(e,_(o.extract_air_temperature)),G(e,_(o.supply_air_temperature)),G(e,_(o.outdoor_air_temperature)),G(e,_(o.dew_point_extract_air))].join("|")}_onHassChanged(e,i){i||(this._previewSupply=null,this._previewExtract=null,this._clearCommittedTarget(),this._clearRampGraceTimer(),this._closeModeMenu(!1))}disconnectedCallback(){super.disconnectedCallback(),this._resetTransientState(!1),this._escape.stop(),this._outsidePointer.stop(),this._popoutPosition.stop()}updated(e){super.updated(e),this._syncModeMenuControllers(),this._syncFanAnimation()}_syncModeMenuControllers(){let e=this.isConnected&&this._modeMenuOpen;this._escape.sync(e,this._onModeMenuEscape),this._outsidePointer.sync(e,this._onModeMenuOutsideEvent,i=>{let o=this.shadowRoot?.querySelector(".mv-mode-menu-anchor");return!!(o&&i.includes(o))}),this._popoutPosition.sync(e,()=>[{panel:this.shadowRoot?.querySelector(".mv-mode-menu"),anchor:this.shadowRoot?.querySelector(".mv-mode-trigger"),preferredPlacement:"below",topLayer:!0,align:"start",minWidth:248,maxHeight:420}])}_syncFanAnimation(){this._flowAnim.setPaused(this._animVis.paused);let e=this.shadowRoot?.querySelector(".mv-fan-rotor")??null;if(!e){this._flowAnim.prune(new Set);return}if(this._flowAnim.prune(new Set([e])),this._flowAnim.syncFan(e,this._currentFanRate),typeof e.getAnimations=="function")for(let i of e.getAnimations())i.finished?.catch?.(()=>{})}_resetTransientState(e){this._actionGen+=1,this._linkToggleGen+=1,this._linkToggleInFlight=!1,this._busy=!1,this._previewSupply=null,this._previewExtract=null,this._clearCommittedTarget(),this._closeModeMenu(!1),this._awaitingConfirm=!1,this._awaitingConfirmSince=null,this._clearConfirmedState(),this._clearRampGraceTimer(),e&&(this._splitOverride=null,this._lastAirflowLinked=null,this._lastNonZero=He,this._lastNonZeroUnitKey=null,this._lastWriteIntent=null)}_effectiveData(e){if(this._committedTarget===null||!M(e))return e;let{supply:i,extract:o}=this._committedTarget,r=i===0&&o===0;return{...e,supply_level:i,extract_level:o,operation_mode:r?"off":i===o?"manual":"unbalanced",intensive_active:r?!1:e.intensive_active}}_clearCommittedTarget(){this._committedTargetTimer!==null&&(clearTimeout(this._committedTargetTimer),this._committedTargetTimer=null),this._committedTarget=null}_holdCommittedTarget(e){this.isConnected&&(this._committedTargetTimer!==null&&clearTimeout(this._committedTargetTimer),this._committedTarget=e,this._committedTargetTimer=Se(setTimeout(()=>{this._committedTargetTimer=null,this._committedTarget=null},Fi)))}_clearConfirmedState(){this._confirmedTimer!==null&&(clearTimeout(this._confirmedTimer),this._confirmedTimer=null),this._showConfirmed=!1}_clearRampGraceTimer(){this._rampGraceTimer!==null&&(clearTimeout(this._rampGraceTimer),this._rampGraceTimer=null)}_syncRampGraceTimer(e){if(this._clearRampGraceTimer(),!this.isConnected||!M(e))return;let i=ot(e,this._widget.serverNowMs());i<=0||(this._rampGraceTimer=Se(setTimeout(()=>{this._rampGraceTimer=null,this.requestUpdate()},i+50)))}_openModeMenu(e){this._modeMenuOpen=!0,e==="first"?Qe(this,".mv-mode-menu .mv-menu-item"):e==="last"&&this.updateComplete.then(()=>{if(!this.isConnected||!this._modeMenuOpen)return;let i=Array.from(this.shadowRoot?.querySelectorAll(".mv-mode-menu .mv-menu-item")??[]).filter(o=>!o.hidden&&!o.disabled&&o.getAttribute("aria-disabled")!=="true");i[i.length-1]?.focus()})}_closeModeMenu(e){let i=this._modeMenuOpen;this._modeMenuOpen=!1,this._escape.stop(),this._outsidePointer.stop(),this._popoutPosition.stop(),e&&i&&this.shadowRoot?.querySelector(".mv-mode-trigger")?.focus?.()}_onToggleModeMenu(e){if(this._modeMenuOpen){this._closeModeMenu(!1);return}this._openModeMenu(e.detail===0?"first":"none")}_onModeTriggerKeydown(e){if(!(e.isComposing||e.altKey||e.ctrlKey||e.metaKey)){if(e.key==="ArrowDown"){e.preventDefault(),this._modeMenuOpen?Qe(this,".mv-mode-menu .mv-menu-item"):this._openModeMenu("first");return}if(e.key==="ArrowUp"){e.preventDefault(),this._openModeMenu("last");return}e.key==="Escape"&&this._modeMenuOpen&&(e.preventDefault(),e.stopPropagation(),this._closeModeMenu(!0))}}_wsParams(){let e=super._wsParams();return this._config.unit&&(e.unit=this._config.unit),this._config.entity&&(e.entity_id=this._config.entity),e}_watchKey(){let e=this._widget.data;if(!e?.found)return"";let i=[...Object.values(e.entities??{}),e.time_program_entity_id,...e.alerts.map(o=>o.entity_id)];return It(this._widget.hass?.states,i)}_onPayload(e){if(!e.found){this._resetTransientState(!0);return}let i=e.unit_key?.trim()||null;this._lastNonZeroUnitKey!==null&&i!==this._lastNonZeroUnitKey&&this._resetTransientState(!0);let o=M(e),r=_(e.time_program_entity_id)??_(e.entities.time_program);if((!o||!We(e,at(e),r))&&this._closeModeMenu(!1),this._lastAirflowLinked!==null&&e.airflow_linked!==this._lastAirflowLinked&&(this._splitOverride!==null&&e.airflow_linked===!this._splitOverride||(this._splitOverride=null,this._previewSupply=null,this._previewExtract=null)),!o)this._previewSupply=null,this._previewExtract=null,this._clearCommittedTarget(),this._clearConfirmedState(),this._clearRampGraceTimer();else if(this._committedTarget!==null){let a=N(e),s=a.supply!==this._committedTarget.prevSupply||a.extract!==this._committedTarget.prevExtract,l=Me(e.write_status_at,this._committedTarget.prevWriteAt);(s||e.level_source==="pending"||l&&(e.write_status==="superseded"||q(e.write_status)))&&this._clearCommittedTarget()}if(this._lastAirflowLinked=e.airflow_linked,i&&this._lastNonZeroUnitKey!==i&&(this._lastNonZeroUnitKey=i,this._lastNonZero=Nt(i,e.max_airflow)),o){let{supply:a,extract:s}=N(e),l=Math.max(a??0,s??0);l>0&&!e.intensive_active&&(this._lastNonZero=l,Kt(i,l,e.max_airflow))}e.write_status!=="confirmed"&&this._showConfirmed&&this._clearConfirmedState(),e.write_status==="confirmed"&&this._awaitingConfirm?Me(e.write_status_at,this._awaitingConfirmSince)&&(this._awaitingConfirm=!1,this._awaitingConfirmSince=null,o&&this._armConfirmedTimer()):this._awaitingConfirm&&q(e.write_status)&&Me(e.write_status_at,this._awaitingConfirmSince)&&(this._awaitingConfirm=!1,this._awaitingConfirmSince=null),this._syncRampGraceTimer(e)}_armConfirmedTimer(){this.isConnected&&(this._confirmedTimer!==null&&clearTimeout(this._confirmedTimer),this._showConfirmed=!0,this._confirmedTimer=Se(setTimeout(()=>{this._confirmedTimer=null,this._showConfirmed=!1},Wi)))}async _runAction(e,i){if(this._busy||!this._widget.hass)return!1;let o=++this._actionGen,r=this._widget.data,a=r?.write_status_at??null;this._busy=!0,this._clearCommittedTarget(),this._clearConfirmedState(),this._awaitingConfirm=!0,this._awaitingConfirmSince=a;try{if(await e(),o!==this._actionGen||!this.isConnected||!this._widget.isSubscribed&&(await this._widget.refresh(),o!==this._actionGen||!this.isConnected))return!1;let s=this._widget.data,l=s!==r&&s?.found&&Me(s.write_status_at,a)?s.write_status:null;if(q(l)){let m=ee(qe,this._lang()),p=s?.write_status_detail?.trim()||m[l];Q(p,{host:this,kind:l==="failed"?"error":"warning"})}else i&&Q(i,{host:this,kind:"info"});return!0}catch(s){return o!==this._actionGen||!this.isConnected||(this._awaitingConfirm=!1,this._awaitingConfirmSince=null,Q(Ge(s,void 0,this._lang()),{host:this,kind:"error"})),!1}finally{o===this._actionGen&&(this._busy=!1)}}async _sendAirflow(e,i,o,r){let a=this._widget.hass;if(!a||this._busy||!M(e)){this._previewSupply=null,this._previewExtract=null;return}let s=L(i,e.max_airflow),l=L(o,e.max_airflow),m=ee(le,this._lang());if(Re(e,s,l)){this._previewSupply=null,this._previewExtract=null,Q(m.frost_split_blocked,{host:this,kind:"warning"});return}this._lastWriteIntent={kind:"airflow",supply:s,extract:l};let p=r?.suppressSuccessToast?null:s===0&&l===0?m.toast_airflow_off:s===l?J(m.toast_airflow_sent_coupled,{value:s}):J(m.toast_airflow_sent,{supply:s,extract:l}),f=N(e);this._previewSupply=s,this._previewExtract=l;let h=this._actionGen+1,y=!1;try{y=await this._runAction(async()=>{let u=_(e.device_id);if(u){await te(a,"meltem_ventilation","set_airflow",{supply_airflow:s,extract_airflow:l},{device_id:u});return}let v=_(e.entities.supply_level),w=_(e.entities.extract_level);if(!v&&!w)throw new Error(m.error_no_target_entity);let b=l!==s,d=_(e.entities.link_airflow);b&&e.airflow_linked&&d&&await te(a,"switch","turn_off",{entity_id:d}),v&&await te(a,"fan","set_percentage",{entity_id:v,percentage:tt(s,e.max_airflow)}),w&&(!v||!e.airflow_linked||b)&&await te(a,"fan","set_percentage",{entity_id:w,percentage:tt(l,e.max_airflow)})},p)}finally{if(this._actionGen===h){let u=this._widget.data,v=u?.found?N(u):null,w=u!==null&&Me(u.write_status_at,e.write_status_at),b=u!==e&&(u?.level_source==="pending"||w&&(u?.write_status==="superseded"||q(u?.write_status??null))||v?.supply!==f.supply||v?.extract!==f.extract);y&&this.isConnected&&this._widget.isSubscribed&&u?.found&&M(u)&&!b&&(s!==f.supply||l!==f.extract)&&this._holdCommittedTarget({supply:s,extract:l,prevSupply:f.supply,prevExtract:f.extract,prevWriteAt:e.write_status_at}),this._previewSupply=null,this._previewExtract=null}}}async _onTogglePower(e){if(!this._widget.hass||this._busy||!M(e))return;let i=this._effectiveData(e);if(re(i)){let r=L(this._lastNonZero,e.max_airflow);await this._sendAirflow(e,r,r);return}(N(i).known||se(e.operation_mode)||e.intensive_active)&&await this._sendAirflow(e,0,0)}async _onSetSplitMode(e,i,o){let r=this._widget.hass;if(!r||this._busy||!M(e)||i===o)return;if(e.frost_protection_active===!0&&i){let p=ee(le,this._lang());Q(p.frost_split_blocked,{host:this,kind:"warning"});return}let a=this._splitOverride;this._splitOverride=i,this._previewSupply=null,this._previewExtract=null;let s=_(e.entities.link_airflow);if(!s)return;let l=!i;if(!this._linkToggleInFlight&&e.airflow_linked===l)return;let m=++this._linkToggleGen;this._linkToggleInFlight=!0;try{if(await te(r,"switch",l?"turn_on":"turn_off",{entity_id:s}),m!==this._linkToggleGen||!this.isConnected)return;this._widget.isSubscribed||await this._widget.refresh()}catch(p){if(m!==this._linkToggleGen||!this.isConnected)return;this._splitOverride=a,Q(Ge(p,void 0,this._lang()),{host:this,kind:"error"})}finally{m===this._linkToggleGen&&(this._linkToggleInFlight=!1)}}async _onSelectPreset(e,i,o=!1){let r=this._widget.hass,a=_(e.entities.preset_mode);if(!r||this._busy||!M(e)||!a)return;if(!o){let l=this._effectiveData(e),m=N(l),p=re(l),f=se(e.operation_mode);if(Ce(l,m,!0,p,f)===i)return}this._lastWriteIntent={kind:"preset",option:i};let s=ee(le,this._lang());await this._runAction(async()=>{await te(r,"select","select_option",{entity_id:a,option:i})},s.toast_preset_sent)}async _onToggleIntensive(e,i){let o=this._widget.hass,r=_(e.entities.intensive);if(!o||this._busy||!M(e)||!r)return;let a=this._effectiveData(e),s=i??!a.intensive_active;this._lastWriteIntent={kind:"intensive",turnOn:s};let l=ee(le,this._lang());await this._runAction(async()=>{await te(o,"switch",s?"turn_on":"turn_off",{entity_id:r})},s?l.toast_intensive_on:l.toast_intensive_off)}async _onSelectMode(e,i,o=!1){let r=this._widget.hass,a=_(e.entities.operation_mode);if(!r||this._busy||!M(e)||!a)return;if(!o){if(i==="inactive"){if(!se(e.operation_mode)&&e.operation_mode!==null)return}else if(e.operation_mode===i)return}this._lastWriteIntent={kind:"mode",option:i};let s=ee(le,this._lang()),l=i==="inactive"?s.toast_mode_manual_sent:xe(i)?s.toast_mode_sent:s.toast_program_sent;await this._runAction(async()=>{await te(r,"select","select_option",{entity_id:a,option:i})},l)}async _onToggleTimeProgram(e,i){let o=this._widget.hass,r=_(e.time_program_entity_id)??_(e.entities.time_program);if(!o||this._busy||!M(e)||!r)return;let a=i??e.time_program_active!==!0;this._lastWriteIntent={kind:"time_program",turnOn:a};let s=ee(le,this._lang());await this._runAction(async()=>{await te(o,"switch",a?"turn_on":"turn_off",{entity_id:r})},a?s.toast_schedule_on:s.toast_schedule_off)}async _onRetryWrite(e){if(!this._widget.hass||this._busy||!M(e))return;let i=this._lastWriteIntent;if(i){i.kind==="airflow"?await this._sendAirflow(e,i.supply,i.extract):i.kind==="preset"?await this._onSelectPreset(e,i.option,!0):i.kind==="intensive"?await this._onToggleIntensive(e,i.turnOn):i.kind==="time_program"?await this._onToggleTimeProgram(e,i.turnOn):await this._onSelectMode(e,i.option,!0);return}let o=N(e);o.supply!==null&&o.extract!==null&&await this._sendAirflow(e,o.supply,o.extract)}_buildRenderView(e,i,o,r,a,s){let l=he(this._config),m=l==="tile",p=l==="compact",f=M(e),h=m?!1:Gt(e,this._splitOverride),y=this._effectiveData(e),u=N(y),v=Qt(y,{supply:this._previewSupply,extract:this._previewExtract},h,o),w=Jt(e.write_status,e.write_status_detail,this._showConfirmed,o),b=w&&ze(w.status)?w:null,d=f&&se(e.operation_mode),x=at(e),A=_(e.time_program_entity_id)??_(e.entities.time_program),E=f&&e.time_program_active===!0,D=f&&e.time_program_write_status==="pending",z=f&&e.frost_protection_active===!0,S=re(y),V=f&&!S&&v.mode!=="unknown",W=L(this._lastNonZero,e.max_airflow),O=V?i.power_off:i.power_on_restore.replaceAll("{value}",String(W)),C=V?i.power_off:i.power_restore_title.replaceAll("{airflow}",String(W)),R=v.supplyValue!==null?`${v.supplyValue}\xA0${o.m3h_unit}`:o.unknown,X=v.extractValue!==null?`${v.extractValue}\xA0${o.m3h_unit}`:o.unknown,de=v.mode==="split"?`${o.supply} ${R}, ${o.extract} ${X}`:void 0,U=this._previewSupply!==null||this._previewExtract!==null,I=!!b||this._busy||this._committedTarget!==null||ot(e,this._widget.serverNowMs())>0,P=I?null:Yt(e,u,h,v.mode,U),ie=u.known?_e(u):null,T=rt(e,h?u.supply:u.supply??ie,e.supply_measured,v.mode,U,I),H=rt(e,h?u.extract:u.extract??ie,e.extract_measured,v.mode,U,I),j=Xt(e,P,T,H),K=j!==null,$=!!(_(e.device_id)||_(e.entities.supply_level)||_(e.entities.extract_level)),F=$||!!_(e.entities.link_airflow),ge=$&&(S||u.known||d||!!e.intensive_active),Pe=!f||this._busy||!this._widget.hass,ye=f&&!!y.intensive_active,B=!b&&!h&&!U&&!Pe&&$&&u.known&&u.supply!==u.extract,$i=!!(this._lastWriteIntent||$&&u.known),Mi=w?w.detail?`${w.label}: ${w.detail}`:w.label:"",be=this._config.navigation_path,Pi=ht(this.ownerDocument?.defaultView?.location?.pathname??""),Si=be?ht(fe(be,this)):"",Ai=!!(be&&!Ni(Pi,be,Si)),Oi=Ki(e),Ei=qt(y,this._committedTarget!==null,l);return{data:e,effectiveAvailable:f,room:i,common:o,lang:r,layout:l,compact:p,tone:Ut(e,l),badgeTone:jt(y,l),fanVisual:Ei,modeBadge:Zt(y,o,l),modeMenuOptions:x,splitMode:h,target:u,headline:v,writeBadge:w,inlineWriteBadge:b,actualMismatch:P,supplyDivergence:T,extractDivergence:H,measuredSummaryValue:j,hasDivergence:K,isAutomatedMode:d,isFrostLocked:z,hasDisplayedFrostAlert:s,isStopped:S,isRunning:V,powerAriaLabel:O,powerTitle:C,splitAriaLabel:de,controlsDisabled:Pe,canControlAirflow:$,canTogglePower:ge,canToggleLink:F,canRetryWrite:$i,showBalanceApply:B,isIntensiveActive:ye,timeProgramEntity:A,isTimeProgramActive:E,isTimeProgramPending:D,isPending:f&&e.level_source==="pending"||this._busy,sliderTone:ye?"intensive":"balanced",showHeader:this._config.show_header!==!1,showProfileBadge:!p&&this._config.show_profile_badge===!0&&!!e.profile_label.trim(),navPath:be,settingsPath:this._config.settings_path,canNavigateTitle:Ai,moreInfoEntity:Oi,kpiMode:et(this._config),isPreviewing:U,isAutoModulated:d,err:a,writeAnnouncement:Mi}}render(){let e=this._lang(),i=ee(qe,e),o=ee(le,e),r=this._widget.error,a=this._widget.data,s=Dt({loading:!a,hasData:!!a,error:r,errorFirst:!0,lang:e,skeletonHeights:he(this._config)==="tile"?[24,30]:[20,40,28],onRetry:this._widget.retry,emptyMessage:a&&!a.found?i.unit_not_found:null,emptyIcon:"mdi:air-filter"});if(s)return this._currentFanRate=0,s;let l=a,m=he(this._config),p=et(this._config),f=this._config.show_header!==!1,h=M(l),y=p!=="none"&&h&&(l.mold_risk==="high"||m!=="compact"&&l.mold_risk==="elevated"),u=Y(l),v=l.alerts.filter(d=>!(y&&d.code==="unit_mold_risk"||(f||u)&&d.code==="unit_offline"));!f&&!h&&(l.gateway_connected===!1&&!v.some(d=>d.code==="gateway_offline")?v=[{code:"gateway_offline",severity:"error",title:i.gateway_offline,detail:"",unit_key:l.unit_key,entity_id:null,navigation_path:null},...v]:u&&!v.some(d=>d.code==="unit_initializing")&&(v=[{code:"unit_initializing",severity:"info",title:i.initializing,detail:"",unit_key:l.unit_key,entity_id:null,navigation_path:null},...v]));let w=m!=="tile"&&v.some(d=>d.code==="unit_frost"&&!!(d.title.trim()||d.detail.trim())),b=this._buildRenderView(l,o,i,e,r,w);return this._currentFanRate=b.fanVisual.playbackRate,b.layout==="tile"?Ri({host:this,hass:this._widget.hass,view:b,busy:this._busy,animPaused:this._animVis.paused,previewSupply:this._previewSupply,onRetryLoad:this._widget.retry,onTogglePower:this._handleTogglePower,onCoupledPreview:d=>{this._previewSupply=d,this._previewExtract=d},onCoupledCancel:()=>{this._previewSupply=null,this._previewExtract=null},onCoupledCommit:d=>{this._sendAirflow(l,d,d,{suppressSuccessToast:!0})}}):c`
      <ha-card class="mv-room-card tone-${b.tone} ${b.compact?"is-compact":""}">
        ${Le({content:b.writeAnnouncement?c`${b.writeAnnouncement}`:g,role:"status",politeness:"polite",extraClass:"mv-sr-only"})}
        ${b.showHeader?_i(b,{host:this,busy:this._busy,onTogglePower:this._handleTogglePower}):g}

        <div class="mv-stack">
          ${De(r,i.retry,this._widget.retry)}
          ${xi(this,v,l.name)}
          <div class="mv-airflow-block">
            ${gi(b,{host:this,busy:this._busy,animPaused:this._animVis.paused,onTogglePower:this._handleTogglePower,onBalanceApply:(d,x)=>{this._sendAirflow(d,x,x)}})}
            ${yi(b,{host:this,onRetryWrite:d=>{this._onRetryWrite(d)}})}
            ${bi(b,{host:this,previewSupply:this._previewSupply,previewExtract:this._previewExtract,animPaused:this._animVis.paused,onSetSplitMode:(d,x,A)=>{this._onSetSplitMode(d,x,A)},onPreviewChange:d=>{"supply"in d&&(this._previewSupply=d.supply??null),"extract"in d&&(this._previewExtract=d.extract??null)},onCommitAirflow:(d,x,A)=>{this._sendAirflow(d,x,A,{suppressSuccessToast:!0})}})}
            ${Ke(b)}
          </div>
          ${wi(b,{host:this,busy:this._busy,animPaused:this._animVis.paused,modeMenuOpen:this._modeMenuOpen,onToggleModeMenu:d=>this._onToggleModeMenu(d),onModeTriggerKeydown:d=>this._onModeTriggerKeydown(d),onCloseModeMenu:d=>this._closeModeMenu(d),onSelectMode:(d,x)=>{this._onSelectMode(d,x)},onSelectPreset:(d,x)=>{this._onSelectPreset(d,x)},onToggleIntensive:d=>{this._onToggleIntensive(d)},onToggleTimeProgram:d=>{this._onToggleTimeProgram(d)}})}
          ${ki(this,this._widget.hass,b)}
        </div>
      </ha-card>
    `}};export{Ci as MeltemRoomCard};
