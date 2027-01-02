// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as Nt}from"./chunk-MURKB22C.js";import{a as Wt}from"./chunk-CZTYA6JW.js";import"./chunk-NEROXSGL.js";import"./chunk-T3GSHKFG.js";import{a as Gt}from"./chunk-KEK3GS4B.js";import"./chunk-WCEW25TP.js";import{b as Et,c as Pt,e as Kt,j as B,k as Z,l as Mt}from"./chunk-TBT4MAD4.js";import{Aa as Lt,B as Rt,C as Tt,H as It,K as he,P as ge,Q as Ne,V as Dt,aa as We,b as vt,c as p,d as Q,ea as ze,f as u,ga as Be,ha as De,ia as Ut,p as bt,q as Ge,r as xt,ra as ye,ta as At,u as St,va as Ft,w as wt,wa as Ue,x as $t,xa as Vt,y as kt,ya as Ot,z as Ct,za as J}from"./chunk-NQ2CIAPB.js";import{d as ft}from"./chunk-AVGWQHU4.js";import{b as Pe,d as Ie,e as x,f as z,g as _e,j as L,l as R,m as yt,n as G,w as me,z as oe}from"./chunk-PJFY7XH3.js";var yi=["keypad","programs","cross_air","standby","sensors","external_input"];function jt(i){if(typeof i=="string")return yi.find(n=>n===i)}var zt=300,fi=240,Ye=132,vi=52,Ke=16,Bt=28,bi=10,fe="two_sensor_voc_enabled",xi="two_sensor_voc_",ee="temperature_program_min_supply_temp",te="temperature_program_max_supply_temp",ve=["keypad_low_airflow","keypad_medium_airflow","keypad_high_airflow"],He=["keypad_enabled"],qe=["intensive_airflow","intensive_duration"],Xe=["keypad_key4_supply_airflow","keypad_key4_extract_airflow"],ie=["interval_operating_airflow","interval_pause_airflow","interval_operating_time","interval_pause_time"],ne=["temperature_program_airflow",ee,te],se=["night_ventilation_supply_airflow","night_ventilation_extract_airflow","night_ventilation_duration"],Qe=["cross_air_supply_mode_supply_airflow","cross_air_supply_mode_extract_airflow"],Ze=["cross_air_extract_mode_supply_airflow","cross_air_extract_mode_extract_airflow"],Je=["standby_pause_time","standby_sample_time","standby_sample_airflow"],be=["standby_close_flaps","filter_buzzer_enabled"],Me=["mode_led_on_time","status_led_on_time"],Ae=["two_sensor_voc_threshold","two_sensor_voc_min_supply_airflow","two_sensor_voc_delay"],Yt={humidity:{xDomainMin:35,xDomainMax:95,defaultStart:60,rampWidth:18,rampMargin:3},co2:{xDomainMin:400,xDomainMax:1600,defaultStart:800,rampWidth:300,rampMargin:60}},et=[{curve:"humidity",minKey:"humidity_min_level",maxKey:"humidity_max_level",unit:"%"},{curve:"co2",minKey:"co2_min_level",maxKey:"co2_max_level",unit:"%"},{curve:"temperature",minKey:ee,maxKey:te,unit:"\xB0C"}];function de(i){return i===0?0:i}function X(i){let n=Pe(i);return n===null?null:de(n)}function je(i){return typeof i=="boolean"?i:null}function le(i,n,e){return Math.max(n,Math.min(e,i))}function tt(i){return Number.isFinite(i)&&i>0?i:1}function Ht(i,n){if(Number.isInteger(n))return de(Math.round(i));let e=String(n).split(".")[1]??"",t=10**Math.max(1,e.length);return de(Math.round(i*t)/t)}function it(i){return i.enabled}function nt(i){return i.enabled}function ce(i,n){let e=X(x(n,i.key));return e!==null?e:X(i.value)}function st(i,n){let e=je(x(n,i.key));return e!==null?e:je(i.value)}function xe(i){let n=tt(i.step);return!Number.isInteger(n)}function Fe(i){let n=i.trim().replace(/\u00a0/g,"");if(!n)return null;let e=n.replace(",",".");if(!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(e))return null;let t=Number(e);return Number.isFinite(t)?de(t):null}function Si(i){return i.device_settings?Object.values(i.device_settings):[]}function Se(i){return i.device_switches?Object.values(i.device_switches):[]}function we(i){return[...i.humidity_settings,...i.co2_settings,...i.external_input_settings,...Si(i)]}function S(i,n){return x(i.device_settings,n)??i.humidity_settings.find(e=>e.key===n)??i.co2_settings.find(e=>e.key===n)??i.external_input_settings.find(e=>e.key===n)}function N(i,n){return x(i.device_switches,n)}function P(i,n){return n.some(e=>x(i.device_settings,e)!==void 0||x(i.device_switches,e)!==void 0)}function $e(i){return P(i,Me)}function qt(i){return x(i.device_switches,fe)!==void 0||P(i,Ae)}function at(i){let n=[];return P(i,[...ve,...qe,...Xe,...He])&&n.push("keypad"),P(i,[...ie,...ne,...se])&&n.push("programs"),P(i,[...Qe,...Ze])&&n.push("cross_air"),P(i,[...Je,...be,...Me])&&n.push("standby"),(i.supports_humidity_control||i.supports_co2_control||qt(i))&&n.push("sensors"),i.external_input_enabled&&i.external_input_settings.some(e=>e.enabled)&&n.push("external_input"),n}function Xt(i,n){let e=t=>t.filter(s=>S(i,s)!==void 0||N(i,s)!==void 0);switch(n){case"keypad":return e([...ve,...qe,...Xe,...He]);case"programs":return e([...ie,...ne,...se]);case"cross_air":return e([...Qe,...Ze]);case"standby":return e([...Je,...be,...Me]);case"sensors":{let t=[];for(let s of i.humidity_settings)t.push(s.key);for(let s of i.co2_settings)t.push(s.key);x(i.device_switches,fe)&&t.push(fe);for(let s of Ae)x(i.device_settings,s)&&t.push(s);return t}case"external_input":return i.external_input_settings.filter(t=>t.enabled).map(t=>t.key)}}function ke(i){let n=[],e=[];P(i,[...ve,...Xe,...He])&&e.push("keypad"),P(i,qe)&&e.push("intensive"),e.length>0&&n.push({id:"keypad",backendGroups:e});let t=[];return P(i,ie)&&t.push("interval"),P(i,ne)&&t.push("temperature"),P(i,se)&&t.push("night"),t.length>0&&n.push({id:"programs",backendGroups:t}),P(i,[...Qe,...Ze])&&n.push({id:"cross_air",backendGroups:["cross_air"]}),P(i,[...Je,...be,...Me])&&n.push({id:"standby",backendGroups:["standby"]}),qt(i)&&n.push({id:"two_sensor",backendGroups:["two_sensor"]}),n}function Ce(i,n){let e=n?.trim();return e==="automatic"?!0:i==="humidity"?e==="humidity_control":e==="co2_control"}function ue(i,n,e={},t={}){if(!i.found||!i.available||i.gateway_connected===!1||!i.can_manage||!it(n))return!1;if(i.external_input_settings.some(a=>a.key===n.key))return i.external_input_enabled&&ce(n,t)!==null;if(x(i.device_settings,n.key)!==void 0){if(!n.synced&&ce(n,t)===null)return!1}else if(!i.control_settings_available)return!1;for(let a of et)if(n.key===a.minKey||n.key===a.maxKey){let r=n.key===a.minKey?a.maxKey:a.minKey,l=S(i,r);return l!==void 0&&I(l,e,t)!==null}return!0}function Re(i,n,e={}){return!i.found||!i.available||i.gateway_connected===!1||!i.can_manage||!nt(n)?!1:n.synced||st(n,e)!==null}function I(i,n,e={}){return it(i)&&Object.hasOwn(n,i.key)?X(x(n,i.key)):ce(i,e)}function ae(i,n,e={}){return nt(i)&&Object.hasOwn(n,i.key)?je(x(n,i.key)):st(i,e)}function Qt(i,n,e){let t=tt(i.step),s=i.min_value,a=Math.max(s,i.max_value),l=((X(n)??s)-s)/t,c=1e-9,o=e>0?Math.floor(l+c)+1:Math.ceil(l-c)-1;return Ht(le(s+o*t,s,a),t)}function re(i,n){if(!Number.isFinite(n))return n;let e=tt(i.step),t=Math.round((n-i.min_value)/e)*e+i.min_value;return Ht(t,e)}function rt(i,n,e){let t=new Map;if(!i.can_manage)return t;for(let s of we(i)){if(!it(s)||!Object.hasOwn(n,s.key))continue;let a=x(n,s.key);typeof a=="number"&&a!==ce(s,e)&&t.set(s.key,{field:s,value:a})}return t}function Zt(i,n,e){let t=new Map;if(!i.can_manage)return t;for(let s of Se(i)){if(!nt(s)||!Object.hasOwn(n,s.key))continue;let a=x(n,s.key);typeof a=="boolean"&&a!==st(s,e)&&t.set(s.key,{field:s,value:a})}return t}function ot(i,n,e={}){let t=rt(i,n,e),s=Zt(i,n,e);return[...t.keys(),...s.keys()]}function lt(i,n,e={}){let t=[],s=rt(i,n,e);for(let{field:a,value:r}of s.values())(!Number.isFinite(r)||r<a.min_value||r>a.max_value)&&t.push({kind:"out_of_range",fieldKey:a.key,min:a.min_value,max:a.max_value,unit:a.unit});for(let a of et){if(!s.has(a.minKey)&&!s.has(a.maxKey))continue;let r=S(i,a.minKey),l=S(i,a.maxKey);if(!r||!l)continue;let c=I(r,n,e),o=I(l,n,e);c!==null&&o!==null&&c>o&&t.push({kind:"min_exceeds_max",curve:a.curve,min:c,max:o,unit:a.unit})}return t}function Jt(i,n,e={}){if(!i.found||!i.available||i.gateway_connected===!1||!i.can_manage)return[];let t=rt(i,n,e),s=Zt(i,n,e);if(t.size===0&&s.size===0)return[];if(lt(i,n,e).length>0)return[];let a=[],r=new Set,l=o=>{let d=t.get(o);!d||r.has(o)||ue(i,d.field,n,e)&&(a.push({key:o,entity_id:d.field.entity_id,value:de(d.value)}),r.add(o))},c=o=>{let d=s.get(o);!d||r.has(o)||Re(i,d.field,e)&&(a.push({key:o,entity_id:d.field.entity_id,value:d.value}),r.add(o))};s.get(fe)?.value===!0&&c(fe);for(let o of et){let d=t.get(o.minKey),_=t.get(o.maxKey);if(d&&_){let m=ce(d.field,e),y=ce(_.field,e);y!==null&&(d.value>y||_.value>y&&(m===null||_.value>=m))?(l(o.maxKey),l(o.minKey)):(l(o.minKey),l(o.maxKey))}else l(o.minKey),l(o.maxKey)}for(let o of t.keys())o.startsWith(xi)&&l(o);for(let o of t.keys())l(o);for(let o of s.keys())c(o);return a}function ei(i){let n={};for(let e of i)z(n,e.key,e.value);return n}function dt(i,n){let e=X(i);return e===null||!Number.isFinite(n)||n<=0?null:de(Math.round(le(e,0,100)/100*n))}function ti(i,n,e,t,s,a=zt,r=Ye){let l=x(Yt,i)??Yt.humidity,c=Math.max(fi,Math.round(Number.isFinite(a)?a:zt)),o=Math.max(Ye,Math.round(Number.isFinite(r)?r:Ye)),d=c<300?44:vi,_=c-d-d,m=o-Ke-Bt,y=l.xDomainMax-l.xDomainMin,f=X(n)??l.defaultStart,h=le(X(e)??20,0,100),g=le(X(t)??80,h,100),v=W=>d+(le(W,l.xDomainMin,l.xDomainMax)-l.xDomainMin)/y*_,b=W=>Ke+(1-le(W,0,100)/100)*m,w=Math.max(f,Math.min(l.xDomainMax-l.rampMargin,f+l.rampWidth)),E=d,$=v(f),D=c-d,F=v(w),U=Math.min(D,Math.max($+bi,F)),K=U===F?w:Math.max(f,l.xDomainMin+(U-d)/_*y),O=b(h),M=b(g),Y=Ke+m,j=`M${E.toFixed(1)},${O.toFixed(1)} L${$.toFixed(1)},${O.toFixed(1)} L${U.toFixed(1)},${M.toFixed(1)} L${D.toFixed(1)},${M.toFixed(1)}`,k=`${j} L${D.toFixed(1)},${Y.toFixed(1)} L${E.toFixed(1)},${Y.toFixed(1)} Z`,H=null,C=null,T=!1,q=X(s);if(q!==null){H=v(q);let W=h;if(q>f){if(T=!0,H>=U)W=g;else if(H>$){let pe=(H-$)/(U-$);W=h+pe*(g-h)}}C=b(W)}return{width:c,height:o,padLeft:d,padRight:d,padTop:Ke,padBottom:Bt,xDomainMin:l.xDomainMin,xDomainMax:l.xDomainMax,rampEndVal:K,loPct:h,hiPct:g,xStart:$,xRampEnd:U,yMin:O,yMax:M,linePath:j,areaPath:k,liveX:H,liveY:C,liveActive:T}}var wi={keypad:"section_keypad_intensive",programs:"section_app_programs",cross_air:"section_cross_air",standby:"section_standby",two_sensor:"subgroup_two_sensor_voc"};function $i(i,n){return i==="standby"&&$e(n)?"section_standby_leds":x(wi,i)??"section_keypad_intensive"}function ii(i){let{data:n,copyOpen:e,copying:t,copyTargets:s,copyGroupIds:a,copyDone:r,copyTotal:l,effectiveAvailable:c,t:o,common:d}=i;if(!e||!n.can_manage||n.copy_targets.length===0)return u;let _=ke(n),m=n.copy_targets.filter(h=>h.available).map(h=>h.key),y=m.filter(h=>s.has(h)).length,f=y>0&&(_.length===0||_.some(h=>a.has(h.id)));return p`
    <div id=${i.panelId} class="us-copy-panel" role="region" aria-label=${o("copy_panel_title")}>
      <div class="us-copy-head">
        <span class="us-copy-title">${o("copy_panel_title")}</span>
        <button
          type="button"
          class="mv-icon-btn us-copy-close"
          aria-label=${d("close")}
          title=${d("close")}
          ?disabled=${t}
          @click=${i.onClose}
        >
          <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
        </button>
      </div>

      <div class="us-copy-subhead">
        <span>${o("copy_select_targets")}</span>
        <button
          type="button"
          class="mv-chip us-copy-chip"
          ?disabled=${t||m.length===0}
          @click=${i.onToggleSelectAll}
        >
          ${o("copy_select_all")}
        </button>
      </div>

      <div class="us-copy-chips">
        ${n.copy_targets.map(h=>{let g=s.has(h.key);return p`
            <button
              type="button"
              class="mv-chip us-copy-chip ${g?"is-active":""}"
              data-copy-target=${h.key}
              aria-pressed=${g?"true":"false"}
              ?disabled=${t||!h.available}
              @click=${()=>i.onToggleTarget(h.key)}
            >
              ${g?p`<ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>`:u}
              <span>${h.name}</span>
            </button>
          `})}
      </div>

      ${_.length>0?p`
              <div class="us-copy-chips">
                ${_.map(h=>{let g=a.has(h.id),v=$i(h.id,n);return p`
                    <button
                      type="button"
                      class="mv-chip us-copy-chip ${g?"is-active":""}"
                      data-copy-group=${h.id}
                      aria-pressed=${g?"true":"false"}
                      ?disabled=${t}
                      @click=${()=>i.onToggleGroup(h.id)}
                    >
                      ${g?p`<ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>`:u}
                      <span>${o(v)}</span>
                    </button>
                  `})}
              </div>
            `:u}

      <div class="us-copy-foot">
        <span class="us-copy-progress" role="status" aria-live="polite">
          ${t?o("copy_progress",{done:r,total:l}):""}
        </span>
        <span class="mv-confirm-actions">
          ${t?p`
                  <button
                    type="button"
                    class="mv-btn-secondary"
                    data-copy-cancel
                    @click=${i.onCancelCopy}
                  >
                    ${o("copy_cancel_btn")}
                  </button>
                `:p`
                  <button
                    type="button"
                    class="mv-btn-primary"
                    data-copy-apply
                    ?disabled=${!c||!f}
                    @click=${i.onRunCopy}
                  >
                    <ha-icon icon="mdi:content-copy" aria-hidden="true"></ha-icon>
                    <span>
                      ${o(y===1?"copy_apply_btn_one":"copy_apply_btn",{count:y})}
                    </span>
                  </button>
                `}
        </span>
      </div>
    </div>
  `}var ki=[0,50,100],Ci=16,ni=8,ct=8,ut=4.2,si=3.4,Ri=4.8,Ti=9.5,ai=3.5,Ve="var(--mv-surface-card, var(--ha-card-background, #fff))",Ei=0;function Pi(i,n){let e=i.trim().replace(/[^A-Za-z0-9_-]+/g,"-").replace(/^-+|-+$/g,"");return e?/^[A-Za-z_]/.test(e)?e:`us-${e}`:`us-curve-${n}-${++Ei}`}function ri(i,n,e){return typeof i!="number"||!Number.isFinite(i)?null:Math.max(n,Math.min(e,i))}function pt(i,n,e,t){if(i==="co2"){let s=R(n,e);return s==="\u2014"?"\u2014":t?`${s}\xA0ppm`:s}return G(n,0,e)}function _t(i,n=!1){let e=n?1.08:1,t=0;for(let s of i)s===" "||s==="\xA0"||s==="\u202F"?t+=3.5:s===","||s==="."?t+=3.8:s==="%"||s==="m"||s==="\u2014"?t+=10.6:t+=7.5;return t*e}function Ii(i,n,e,t){let s=_t(n,!0),a=s/2;if(s>=t-e){let r=(e+t)/2;return{x:r,anchor:"middle",left:r-a,right:r+a}}return i-a<e?{x:e,anchor:"start",left:e,right:e+s}:i+a>t?{x:t,anchor:"end",left:t-s,right:t}:{x:i,anchor:"middle",left:i-a,right:i+a}}function oi(i){let{kind:n,geom:e,startVal:t,accent:s,gradId:a,liveStroke:r,ariaLabel:l,lang:c}=i,o=e.padLeft,d=e.width-e.padRight,_=e.padTop,m=e.height-e.padBottom,y=m-_,f=(e.height-4).toFixed(1),h=Pi(a,n),g=l.trim(),v=`color-mix(in srgb, ${s} 78%, var(--primary-text-color, #212121))`,b=`color-mix(in srgb, ${r} 64%, var(--primary-text-color, #212121))`,w=Math.max(o,Math.min(d,e.xStart)),E=Math.max(o,Math.min(d,e.xRampEnd)),$=Math.max(_,Math.min(m,e.yMax)),D=Math.max(_,Math.min(m,e.yMin)),F=Math.hypot(E-w,$-D)>=10,U=pt(n,t,c,!0),K=pt(n,e.xDomainMin,c,!1),O=pt(n,e.xDomainMax,c,!0),M=Ii(w,U,o,d),Y=o+_t(K),j=d-_t(O),k=Y+ni<=M.left,H=M.right+ni<=j,C=Math.abs(D-$)>=Ci,T=ri(e.liveX,o,d),q=ri(e.liveY,_,m);return p`
    <svg
      class="us-curve-svg"
      viewBox="0 0 ${e.width} ${e.height}"
      direction="ltr"
      role=${g?"img":u}
      aria-label=${g||u}
      aria-hidden=${g?u:"true"}
    >
      <defs>
        <linearGradient id=${h} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color=${s} stop-opacity="0.28" />
          <stop offset="100%" stop-color=${s} stop-opacity="0.02" />
        </linearGradient>
      </defs>

      <g aria-hidden="true">
        ${ki.map(W=>{let pe=_+(1-W/100)*y,gt=W===0;return Q`
            <line
              x1=${o}
              x2=${d}
              y1=${pe.toFixed(1)}
              y2=${pe.toFixed(1)}
              stroke="var(--mv-divider, var(--divider-color, rgba(127, 127, 127, 0.24)))"
              stroke-width="1"
              stroke-dasharray=${gt?u:"3 4"}
              opacity=${gt?"0.8":"0.6"}
            />
            <text
              class="us-svg-label"
              x=${(o-ct).toFixed(1)}
              y=${(pe+ut).toFixed(1)}
              text-anchor="end"
            >
              ${G(W,0,c)}
            </text>
          `})}

        <path d=${e.areaPath} fill=${`url(#${h})`} />

        <line
          x1=${o}
          x2=${d}
          y1=${$.toFixed(1)}
          y2=${$.toFixed(1)}
          stroke=${v}
          stroke-width="1"
          stroke-dasharray="2 3"
          opacity="0.5"
        />
        <text
          class="us-svg-level"
          x=${(d+ct).toFixed(1)}
          y=${($+ut).toFixed(1)}
          text-anchor="start"
        >
          ${G(Math.round(e.hiPct),0,c)}
        </text>
        ${C?Q`
                <line
                  x1=${o}
                  x2=${d}
                  y1=${D.toFixed(1)}
                  y2=${D.toFixed(1)}
                  stroke=${v}
                  stroke-width="1"
                  stroke-dasharray="2 3"
                  opacity="0.4"
                />
                <text
                  class="us-svg-level"
                  x=${(d+ct).toFixed(1)}
                  y=${(D+ut).toFixed(1)}
                  text-anchor="start"
                >
                  ${G(Math.round(e.loPct),0,c)}
                </text>
              `:u}

        <line
          x1=${w.toFixed(1)}
          x2=${w.toFixed(1)}
          y1=${_}
          y2=${m}
          stroke=${v}
          stroke-width="1.2"
          stroke-dasharray="3 3"
          opacity="0.75"
        />

        <path
          d=${e.linePath}
          fill="none"
          stroke=${v}
          stroke-width="2.5"
          stroke-linejoin="round"
          stroke-linecap="round"
        />

        <circle
          cx=${w.toFixed(1)}
          cy=${D.toFixed(1)}
          r=${si}
          fill=${v}
          stroke=${Ve}
          stroke-width="1.6"
        />
        ${F?Q`
                <circle
                  cx=${E.toFixed(1)}
                  cy=${$.toFixed(1)}
                  r=${si}
                  fill=${v}
                  stroke=${Ve}
                  stroke-width="1.6"
                />
              `:u}

        ${k?Q`
                <text
                  class="us-svg-label"
                  x=${o}
                  y=${f}
                  text-anchor="start"
                >
                  ${K}
                </text>
              `:u}

        <text
          class="us-svg-trigger"
          x=${M.x.toFixed(1)}
          y=${f}
          text-anchor=${M.anchor}
        >
          ${U}
        </text>

        ${H?Q`
                <text
                  class="us-svg-label"
                  x=${d}
                  y=${f}
                  text-anchor="end"
                >
                  ${O}
                </text>
              `:u}

        ${T!==null&&q!==null?Q`
                <line
                  x1=${T.toFixed(1)}
                  x2=${T.toFixed(1)}
                  y1=${_}
                  y2=${m}
                  stroke=${b}
                  stroke-width="1.5"
                  opacity="0.85"
                />
                <polygon
                  points=${`${(T-ai).toFixed(1)},${(_-4).toFixed(1)} ${(T+ai).toFixed(1)},${(_-4).toFixed(1)} ${T.toFixed(1)},${(_+1).toFixed(1)}`}
                  fill=${b}
                  stroke=${Ve}
                  stroke-width="0.9"
                  stroke-linejoin="round"
                />
                <circle
                  cx=${T.toFixed(1)}
                  cy=${q.toFixed(1)}
                  r=${Ti}
                  fill=${b}
                  opacity="0.2"
                />
                <circle
                  data-live-marker
                  cx=${T.toFixed(1)}
                  cy=${q.toFixed(1)}
                  r=${Ri}
                  fill=${b}
                  stroke=${Ve}
                  stroke-width="2"
                />
              `:u}
      </g>
    </svg>
  `}var Di=8,Te={tone:"supply",icon:"mdi:home-import-outline",iconToneClass:"us-tone-supply"},Oe={tone:"extract",icon:"mdi:home-export-outline",iconToneClass:"us-tone-extract"},Ui={confirmed:{icon:"mdi:check-circle-outline",toneClass:"is-confirmed"},pending:{icon:"mdi:progress-clock",toneClass:"is-pending"},mismatch:{icon:"mdi:alert-outline",toneClass:"is-warn"},unconfirmed:{icon:"mdi:clock-alert-outline",toneClass:"is-warn"},unverifiable:{icon:"mdi:information-outline",toneClass:"is-pending"},failed:{icon:"mdi:alert-circle-outline",toneClass:"is-error"}},Ki={keypad:"mdi:dialpad",programs:"mdi:calendar-clock",cross_air:"mdi:swap-horizontal",standby:"mdi:volume-low",sensors:"mdi:tune-vertical",external_input:"mdi:electric-switch"},Mi={keypad:"section_keypad_intensive",programs:"section_app_programs",cross_air:"section_cross_air",standby:"section_standby",sensors:"section_sensor_curves",external_input:"section_external_input"},Ai={keypad_enabled:"field_keypad_enabled_desc",standby_close_flaps:"field_standby_close_flaps_desc",filter_buzzer_enabled:"field_filter_buzzer_enabled_desc",two_sensor_voc_enabled:"field_two_sensor_voc_enabled_desc"},Fi=new Set(["humidity_min_level","humidity_max_level","co2_min_level","co2_max_level","external_input_level"]);function Ee(i,n,e,t){if(!n||n==="superseded")return u;let s=x(Ui,n);if(!s)return u;let a=i.common(n),r=B(e);if((n==="confirmed"||n==="pending")&&!r)return p`
      <span
        class="us-write-tag ${s.toneClass}"
        role="img"
        aria-label=${`${t}: ${a}`}
        title=${a}
      >
        <ha-icon icon=${s.icon} aria-hidden="true"></ha-icon>
      </span>
    `;let l=r?`${a}: ${r}`:a;return p`
    <mv-tooltip
      class="us-write-tip ${s.toneClass}"
      .text=${l}
      .label=${`${t}: ${a}`}
    >
      <ha-icon icon=${s.icon} aria-hidden="true"></ha-icon>
    </mv-tooltip>
  `}function li(i,n){return p`
    <a
      class="mv-btn-secondary"
      href=${i}
      @click=${e=>Be(e,i)}
    >
      <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
      <span>${n("open_device_settings")}</span>
    </a>
  `}function Vi(i,n,e){let{lang:t}=i;return n.key==="mode_led_on_time"||n.key==="status_led_on_time"?e===0?i.t("chip_off"):i.t("chip_seconds",{value:R(e,t)}):n.key==="night_ventilation_duration"&&e>=60&&e%60===0?i.t("chip_hours",{value:R(e/60,t)}):n.unit==="min"?i.t("chip_minutes",{value:R(e,t)}):R(e,t)}function ci(i,n,e,t={}){let{data:s,applied:a,dirtyKeySet:r,invalidKeys:l}=e,{lang:c}=i,o=I(n,i.drafts,a),d=r.has(n.key),_=l.has(n.key),m=i.fieldLabel(n.key),y=i.scopedFieldLabel(n.key),h=!ue(s,n,i.drafts,a)||!!t.extraDisabled||i.saving,g=t.showApproxAirflow||t.inlineApproxAirflow||Fi.has(n.key)?dt(o,s.max_airflow):null,v=!!t.inlineApproxAirflow&&o!==null&&g!==null,b=g!==null&&!v,w=i.displayUnit(n.unit,c),E=o!==null?i.formatValueWithUnit(o,n.unit):i.common("unsynced"),$=v?`${E} \xB7 ${i.t("level_m3h_hint",{m3h:R(g,c)})}`:E,D=n.write_status==="confirmed",F=D&&i.isConfirmedVisible(n.key)?Ee(i,n.write_status,n.write_status_detail,y):u,U=n.write_status&&!D?Ee(i,n.write_status,n.write_status_detail,y):u;return p`
    <div
      class="us-field us-field-slider ${d?"is-dirty":""} ${_?"is-invalid":""} ${t.extraDisabled?"is-disabled":""} ${v?"has-inline-approx":""}"
      data-field-key=${n.key}
    >
      <div class="us-field-copy">
        <span class="us-field-label-wrap">
          ${t.icon?p`<ha-icon
                  class=${t.iconToneClass??u}
                  icon=${t.icon}
                  aria-hidden="true"
                ></ha-icon>`:u}
          <span class="us-field-label" title=${m}>${m}</span>
          ${d?p`<span class="us-dirty-dot" aria-hidden="true"></span>`:u}
        </span>
        ${b||U!==u?p`
                <div class="us-field-foot">
                  ${b?p`<span class="us-m3h-hint">
                          ${i.t("level_m3h_hint",{m3h:R(g,c)})}
                        </span>`:u}
                  ${U}
                </div>
              `:u}
      </div>

      <div class="us-field-control">
        <div class="us-slider-row">
          <button
            type="button"
            class="us-step-btn"
            aria-label=${i.t("decrease_value",{field:y})}
            ?disabled=${h||o!==null&&o<=n.min_value}
            @click=${()=>i.onStep(n,-1)}
          >
            <ha-icon icon="mdi:minus" aria-hidden="true"></ha-icon>
          </button>
          <mv-airflow-slider
            class="us-slider"
            .value=${o??n.min_value}
            .min=${n.min_value}
            .max=${n.max_value}
            .step=${n.step}
            .tone=${t.tone??"balanced"}
            .label=${y}
            .unitLabel=${w}
            .language=${c}
            ?disabled=${h}
            ?invalid=${_}
            @airflow-preview=${K=>i.onSliderPreview(n,K)}
            @airflow-commit=${K=>i.onSliderCommit(n,K)}
            @airflow-cancel=${()=>i.onSliderCancel(n)}
          ></mv-airflow-slider>
          <button
            type="button"
            class="us-step-btn"
            aria-label=${i.t("increase_value",{field:y})}
            ?disabled=${h||o!==null&&o>=n.max_value}
            @click=${()=>i.onStep(n,1)}
          >
            <ha-icon icon="mdi:plus" aria-hidden="true"></ha-icon>
          </button>
        </div>
        <span class="us-value-wrap">
          <span class="us-value-text ${_?"is-invalid":d?"is-dirty":""}">
            ${$}
          </span>
          ${F}
        </span>
      </div>
    </div>
  `}function Oi(i,n,e,t={}){let{data:s,applied:a,dirtyKeySet:r,invalidKeys:l,alertId:c}=e,{lang:o}=i,d=xe(n),_=I(n,i.drafts,a),m=Object.hasOwn(i.editingRaw,n.key)?x(i.editingRaw,n.key)??"":i.formatInputValue(n,_),y=r.has(n.key),f=l.has(n.key),h=i.fieldLabel(n.key),g=i.scopedFieldLabel(n.key),b=!ue(s,n,i.drafts,a)||!!t.extraDisabled||i.saving,w=i.displayUnit(n.unit,o),E=w==="%"&&!_e(o)?"":"\xA0",$=d?L(n.min_value,1,o):R(n.min_value,o),D=d?L(n.max_value,1,o):R(n.max_value,o),F=`${$}\u2013${D}${E}${w}`,U=Math.min(Di,Math.max(2,m.length))+.8,K=`${i.uid}-foot-${Ie(n.key)}`,O=f?`${K} ${c}`:K,M=n.write_status==="confirmed",Y=M&&i.isConfirmedVisible(n.key)?Ee(i,n.write_status,n.write_status_detail,g):u,j=n.write_status&&!M?Ee(i,n.write_status,n.write_status_detail,g):u;return p`
    <div
      class="us-field us-field-stepper ${y?"is-dirty":""} ${f?"is-invalid":""} ${t.extraDisabled?"is-disabled":""}"
      role="group"
      aria-label=${g}
      data-field-key=${n.key}
    >
      <div class="us-field-copy">
        <span class="us-field-label-wrap">
          <span class="us-field-label" title=${h}>${h}</span>
          ${y?p`<span class="us-dirty-dot" aria-hidden="true"></span>`:u}
          ${Y}
        </span>
        <div class="us-field-foot">
          <span id=${K}>${_===null&&!n.synced?i.common("unsynced"):F}</span>
          ${j}
        </div>
      </div>

      <div class="us-field-control">
        ${t.quickChips&&t.quickChips.length>0?p`
                <span class="us-quick-chips">
                  ${t.quickChips.map(k=>p`
                      <button
                        type="button"
                        class="mv-chip us-quick-chip ${_===k?"is-active":""}"
                        data-chip-value=${k}
                        ?disabled=${b}
                        @click=${()=>i.onQuickChip(n,k)}
                      >
                        ${Vi(i,n,k)}
                      </button>
                    `)}
                </span>
              `:u}
        <div class="us-stepper">
          <button
            type="button"
            class="us-step-btn"
            aria-label=${i.t("decrease_value",{field:g})}
            ?disabled=${b||_!==null&&_<=n.min_value}
            @click=${()=>i.onStep(n,-1)}
          >
            <ha-icon icon="mdi:minus" aria-hidden="true"></ha-icon>
          </button>
          <label class="us-num-wrap" title=${F}>
            <span class="us-num-inner">
              <input
                type=${d?"text":"number"}
                inputmode=${d?"decimal":"numeric"}
                dir="ltr"
                class="us-num-input"
                aria-label=${g}
                aria-invalid=${f?"true":u}
                aria-describedby=${O}
                min=${d?u:n.min_value}
                max=${d?u:n.max_value}
                step=${d?u:n.step}
                style=${`width: ${U}ch`}
                .value=${bt(m)}
                placeholder="—"
                ?disabled=${b}
                @input=${k=>i.onNumberTyping(n,k)}
                @keydown=${k=>i.onNumberKeyDown(n,k)}
                @blur=${k=>i.onNumberBlur(n,k)}
                @change=${k=>i.onNumberInput(n,k)}
              />
              <span class="us-num-unit" aria-hidden="true">${w}</span>
            </span>
          </label>
          <button
            type="button"
            class="us-step-btn"
            aria-label=${i.t("increase_value",{field:g})}
            ?disabled=${b||_!==null&&_>=n.max_value}
            @click=${()=>i.onStep(n,1)}
          >
            <ha-icon icon="mdi:plus" aria-hidden="true"></ha-icon>
          </button>
        </div>
      </div>
    </div>
  `}function ht(i,n,e){let{data:t,applied:s,dirtyKeySet:a}=e,r=ae(n,i.drafts,s),l=a.has(n.key),c=i.fieldLabel(n.key),o=x(Ai,n.key),d=o?i.t(o):"",m=!Re(t,n,s)||i.saving,y=`${i.uid}-sw-lbl-${Ie(n.key)}`,f=`${i.uid}-sw-desc-${Ie(n.key)}`,h=n.write_status!=="confirmed"||i.isConfirmedVisible(n.key);return p`
    <div class="us-switch-row" data-field-key=${n.key}>
      <div class="us-switch-copy">
        <span class="us-switch-label-row">
          <span id=${y}>${c}</span>
          ${l?p`<span class="us-dirty-dot" aria-hidden="true"></span>`:u}
          ${h?Ee(i,n.write_status,n.write_status_detail,c):u}
        </span>
        ${d?p`<span id=${f} class="us-switch-desc">${d}</span>`:u}
      </div>
      <button
        type="button"
        role="switch"
        class="mv-switch"
        aria-checked=${r===!0?"true":"false"}
        aria-labelledby=${y}
        aria-describedby=${d?f:u}
        ?disabled=${m}
        @click=${()=>i.onSwitchToggle(n)}
      >
        <span class="mv-switch-thumb" aria-hidden="true"></span>
      </button>
    </div>
  `}function mt(i,n,e){if(i.effectiveAvailable&&e.operation_mode===n)return p`<span class="mv-chip is-compact is-ok">${i.t("program_active_badge")}</span>`;if(!B(x(e.entities,"operation_mode"))||!e.available_programs.includes(n))return u;let a=i.startingProgram===n;return p`
    <button
      type="button"
      class="mv-chip us-prog-start-btn"
      data-start-program=${n}
      aria-busy=${a?"true":u}
      ?disabled=${!i.effectiveAvailable||!!i.startingProgram}
      @click=${()=>i.onStartProgram(n)}
    >
      <ha-icon icon="mdi:play" aria-hidden="true"></ha-icon>
      <span>${i.t("program_start_btn")}</span>
    </button>
  `}function A(i,n,e,t){let s=S(n.data,e);return s?ci(i,s,n,t):u}function V(i,n,e,t){let s=S(n.data,e);return s?Oi(i,s,n,t):u}function Li(i,n,e){let t=N(n.data,e);return t?ht(i,t,n):u}function Gi(i,n){return i==="standby"&&$e(n)?"section_standby_leds":Mi[i]}function Ni(i,n){let e=ve.map(r=>S(n.data,r)).filter(r=>r!==void 0),t=S(n.data,"intensive_airflow")||S(n.data,"intensive_duration"),s=S(n.data,"keypad_key4_supply_airflow")||S(n.data,"keypad_key4_extract_airflow"),a=Li(i,n,"keypad_enabled");return p`
    ${e.length>0?p`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${i.t("subgroup_keypad_presets")}</span>
              </div>
              <div class="us-grid-3">
                ${e.map(r=>ci(i,r,n))}
              </div>
            </div>
          `:u}
    ${s?p`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${i.t("subgroup_keypad_key4")}</span>
              </div>
              <div class="us-grid-2">
                ${A(i,n,"keypad_key4_supply_airflow",Te)}
                ${A(i,n,"keypad_key4_extract_airflow",Oe)}
              </div>
            </div>
          `:u}
    ${t?p`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">
                  <ha-icon class="us-tone-intensive" icon="mdi:lightning-bolt" aria-hidden="true"></ha-icon>
                  <span>${i.t(s?"subgroup_intensive_key5":"subgroup_intensive")}</span>
                </span>
              </div>
              <div class="us-grid-2">
                ${A(i,n,"intensive_airflow",{tone:"intensive"})}
                ${V(i,n,"intensive_duration",{quickChips:[15,30,60]})}
              </div>
            </div>
          `:u}
    ${a!==u?p`
            <div class="us-block">
              <div class="us-switch-list">${a}</div>
            </div>
          `:u}
  `}function Wi(i,n){let{lang:e}=i,{data:t,applied:s}=n,a=P(t,ie),r=P(t,ne),l=P(t,se),c=S(t,ee),o=S(t,te),d=c?I(c,i.drafts,s):null,_=o?I(o,i.drafts,s):null,m=d!==null&&_!==null&&d<=_,y=d!==null?Math.max(0,Math.min(100,d/50*100)):0,f=m?Math.max(2,(_-d)/50*100):0;return p`
    ${a?p`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${i.t("subgroup_interval")}</span>
                ${mt(i,"interval",t)}
              </div>
              <div class="us-grid-2">
                ${A(i,n,"interval_operating_airflow")}
                ${A(i,n,"interval_pause_airflow")}
              </div>
              <div class="us-grid-2">
                ${V(i,n,"interval_operating_time",{quickChips:[30,60,120]})}
                ${V(i,n,"interval_pause_time",{quickChips:[30,60,120]})}
              </div>
            </div>
          `:u}
    ${r?p`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${i.t("subgroup_temperature")}</span>
                ${mt(i,"temperature_program",t)}
              </div>
              ${A(i,n,"temperature_program_airflow")}
              ${c&&o?p`
                      <div
                        class="us-temp-window"
                        dir="ltr"
                        role="img"
                        aria-label=${i.t("temp_window_aria",{min:L(d,1,e),max:L(_,1,e)})}
                      >
                        <div class="us-temp-scale" aria-hidden="true">
                          <span>0&#160;°C</span>
                          <span class="us-temp-range-label ${m?"":"is-invalid"}">
                            ${`${L(d,1,e)}\u2013${L(_,1,e)}\xA0\xB0C`}
                          </span>
                          <span>50&#160;°C</span>
                        </div>
                        <div class="us-temp-bar" aria-hidden="true">
                          ${m?p`<div
                                  class="us-temp-fill"
                                  style=${`left:${y.toFixed(1)}%;width:${f.toFixed(1)}%`}
                                ></div>`:u}
                        </div>
                      </div>
                      <div class="us-grid-2">
                        ${V(i,n,ee)}
                        ${V(i,n,te)}
                      </div>
                    `:u}
            </div>
          `:u}
    ${l?p`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${i.t("subgroup_night")}</span>
                ${mt(i,"night_ventilation",t)}
              </div>
              <div class="us-grid-2">
                ${A(i,n,"night_ventilation_supply_airflow",Te)}
                ${A(i,n,"night_ventilation_extract_airflow",Oe)}
              </div>
              ${V(i,n,"night_ventilation_duration",{quickChips:[180,360,480]})}
            </div>
          `:u}
  `}function zi(i,n){return p`
    <div class="us-block">
      <p class="us-note">${i.t("cross_air_hardware_note")}</p>
      <div class="us-split-cols">
        <div class="us-split-col">
          <span class="us-block-title">
            <ha-icon class="us-tone-supply" icon="mdi:home-import-outline" aria-hidden="true"></ha-icon>
            <span>${i.t("subgroup_cross_air_supply")}</span>
          </span>
          ${A(i,n,"cross_air_supply_mode_supply_airflow",Te)}
          ${A(i,n,"cross_air_supply_mode_extract_airflow",Oe)}
        </div>
        <div class="us-split-col">
          <span class="us-block-title">
            <ha-icon class="us-tone-extract" icon="mdi:home-export-outline" aria-hidden="true"></ha-icon>
            <span>${i.t("subgroup_cross_air_extract")}</span>
          </span>
          ${A(i,n,"cross_air_extract_mode_supply_airflow",Te)}
          ${A(i,n,"cross_air_extract_mode_extract_airflow",Oe)}
        </div>
      </div>
    </div>
  `}function Bi(i,n){let e=!!(S(n.data,"standby_pause_time")||S(n.data,"standby_sample_time")||S(n.data,"standby_sample_airflow")),t=be.map(a=>N(n.data,a)).filter(a=>a!==void 0),s=$e(n.data);return p`
    ${e?p`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${i.t("subgroup_standby_timing")}</span>
              </div>
              <p class="us-note">${i.t("standby_timing_note")}</p>
              <div class="us-grid-2">
                ${V(i,n,"standby_pause_time",{quickChips:[30,60,120]})}
                ${V(i,n,"standby_sample_time",{quickChips:[5,10,15]})}
              </div>
              ${A(i,n,"standby_sample_airflow")}
            </div>
          `:u}
    ${t.length>0?p`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${i.t("subgroup_standby_switches")}</span>
              </div>
              <div class="us-switch-list">
                ${t.map(a=>ht(i,a,n))}
              </div>
            </div>
          `:u}
    ${s?p`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${i.t("subgroup_standby_leds")}</span>
              </div>
              <div class="us-grid-2">
                ${V(i,n,"mode_led_on_time",{quickChips:[0,10,30,180]})}
                ${V(i,n,"status_led_on_time",{quickChips:[0,10,30,180]})}
              </div>
            </div>
          `:u}
  `}function di(i,n,e,t,s){let{data:a,applied:r}=s,{lang:l}=i,c=n==="co2",o=c?"var(--mv-co2-color, #8b5cf6)":"var(--mv-supply-color, #0288d1)",d=`${i.uid}-${n}-grad`,_=`${n}_starting_point`,m=`${n}_min_level`,y=`${n}_max_level`,f=e.find(k=>k.key===_),h=e.find(k=>k.key===m),g=e.find(k=>k.key===y),v=f?I(f,i.drafts,r):null,b=h?I(h,i.drafts,r):null,w=g?I(g,i.drafts,r):null,E=Pe(t),$=Math.max(240,Math.min(740,Math.round(i.curveWidth))),D=$>=480?156:136,F=ti(n,v,b,w,E,$,D),U=i.effectiveAvailable&&Ce(n,a.operation_mode),K=E!==null?c?`${R(E,l)}\xA0ppm`:G(E,0,l):"",O=K?i.t("curve_live_badge",{value:K}):"",M=B(x(a.entities,c?"co2_extract_air":"humidity_extract_air"))??null,Y=i.t(c?"curve_aria_co2":"curve_aria_humidity",{start:R(v,l),min:R(b,l),max:R(w,l)}),j=F.liveActive?"var(--warning-color, #ffa600)":"var(--mv-outdoor-color, #26a69a)";return p`
    <div class="us-curve-col" data-curve=${n}>
      <div class="us-block-head">
        <span class="us-block-title">
          <ha-icon
            class=${c?"us-tone-co2":"us-tone-supply"}
            icon=${c?"mdi:molecule-co2":"mdi:water-percent"}
            aria-hidden="true"
          ></ha-icon>
          <span>${i.t(c?"co2_curve_title":"humidity_curve_title")}</span>
        </span>
        ${U?p`<span class="mv-chip is-compact is-ok">${i.common("active")}</span>`:u}
      </div>

      <div class="us-curve-wrap">
        ${O?p`
                <div class="us-curve-plot-head">
                  ${Lt(i.host,{entityId:M,label:p`
                      <span
                        class="us-live-dot${F.liveActive?" is-active":""}"
                        aria-hidden="true"
                      ></span>
                      <span>${O}</span>
                    `,tone:F.liveActive?"warn":void 0,extraClass:M?"us-live-chip":void 0,ariaLabel:M?`${O}${yt(l)}${i.common("open_details")}`:void 0})}
                </div>
              `:u}
        ${oi({kind:n,geom:F,startVal:v,accent:o,gradId:d,liveStroke:j,ariaLabel:Y,lang:l})}
      </div>

      ${V(i,s,_)}
      <div class="us-grid-2">
        ${A(i,s,m,{showApproxAirflow:!0})}
        ${A(i,s,y,{showApproxAirflow:!0})}
      </div>
    </div>
  `}function Yi(i,n){let{data:e,applied:t}=n,s=e.supports_humidity_control||e.supports_co2_control,a=N(e,"two_sensor_voc_enabled"),r=a?ae(a,i.drafts,t)!==!1:!0,l=!!(a||S(e,"two_sensor_voc_threshold")||S(e,"two_sensor_voc_min_supply_airflow")||S(e,"two_sensor_voc_delay"));return p`
    ${s?p`
            <div class="us-block">
              <div
                class="us-curves-grid ${e.supports_humidity_control&&e.supports_co2_control?"has-two":""}"
              >
                ${e.supports_humidity_control?di(i,"humidity",e.humidity_settings,e.humidity_extract_air,n):u}
                ${e.supports_co2_control?di(i,"co2",e.co2_settings,e.co2_extract_air,n):u}
              </div>
            </div>
          `:u}
    ${l?p`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${i.t("subgroup_two_sensor_voc")}</span>
              </div>
              ${a?p`<div class="us-switch-list">${ht(i,a,n)}</div>`:u}
              <div class="us-grid-3">
                ${V(i,n,"two_sensor_voc_threshold",{extraDisabled:!r})}
                ${A(i,n,"two_sensor_voc_min_supply_airflow",{...Te,extraDisabled:!r})}
                ${V(i,n,"two_sensor_voc_delay",{extraDisabled:!r})}
              </div>
            </div>
          `:u}
  `}function ji(i,n){let{data:e,applied:t}=n,s=e.external_input_settings.filter(g=>g.enabled),a=ze(e.device_url,!1)?e.device_url.trim():null;if(!e.external_input_enabled||s.length===0)return p`
      <div class="us-block">
        <div class="us-optin-box">
          <span class="us-optin-text">${i.t("external_input_disabled_hint")}</span>
          ${a?li(a,i.t):u}
        </div>
      </div>
    `;let r=s.length<e.external_input_settings.length,l=i.effectiveAvailable&&s.every(g=>I(g,{},t)===null),c=new Set(s.map(g=>g.key)),o=s.find(g=>g.key==="external_input_level"),d=s.find(g=>g.key==="external_input_on_delay"),_=s.find(g=>g.key==="external_input_run_on"),m=o?I(o,i.drafts,t):null,y=d?I(d,i.drafts,t):null,f=_?I(_,i.drafts,t):null,h=null;if(o&&d&&_&&m!==null&&y!==null&&f!==null){let g=dt(m,e.max_airflow),v=g!==null?`${G(m,0,i.lang)} (${i.t("level_m3h_hint",{m3h:R(g,i.lang)})})`:G(m,0,i.lang),b=f>0?i.t("external_input_run_on_duration",{duration:i.formatValueWithUnit(f,_.unit)}):i.t("external_input_run_on_immediate");h=y>0?i.t("external_input_sequence_delay",{delay:i.formatValueWithUnit(y,d.unit),level:v,run_on:b}):i.t("external_input_sequence_instant",{level:v,run_on:b})}return p`
    <div class="us-block">
      ${l?Ue(i.t("external_input_waiting"),"mdi:clock-outline"):u}
      ${c.has("external_input_level")?A(i,n,"external_input_level",{inlineApproxAirflow:!0}):u}
      ${c.has("external_input_on_delay")||c.has("external_input_run_on")?p`
              <div class="us-grid-2">
                ${c.has("external_input_on_delay")?V(i,n,"external_input_on_delay",{quickChips:[0,1,5]}):u}
                ${c.has("external_input_run_on")?V(i,n,"external_input_run_on",{quickChips:[10,15,30]}):u}
              </div>
            `:u}
      ${h?p`<p class="us-ext-summary">${h}</p>`:u}
      ${r&&a?p`
              <div class="us-optin-box">
                <span class="us-optin-text">${i.t("external_input_partial_hint")}</span>
                ${li(a,i.t)}
              </div>
            `:u}
    </div>
  `}function ui(i,n,e){switch(n){case"keypad":return Ni(i,e);case"programs":return Wi(i,e);case"cross_air":return zi(i,e);case"standby":return Bi(i,e);case"sensors":return Yi(i,e);case"external_input":return ji(i,e)}}function pi(i,n,e){let{data:t,applied:s,dirtyKeySet:a,invalidKeys:r}=n,l=e.expandedSections.has(i),c=i==="external_input"?`${e.uid}-ext-body`:`${e.uid}-${i}-body`,o=Xt(t,i),d=o.filter(f=>a.has(f)).length,_=o.some(f=>r.has(f)),m=e.worstSectionWriteIssue(t,o),y=e.sectionSummary(i,t,s);return p`
    <div class="us-flat-section" data-section-wrap=${i}>
      <button
        type="button"
        class="us-disclosure-btn ${_?"is-invalid":d>0?"is-dirty":""}"
        data-section=${i}
        aria-expanded=${l?"true":"false"}
        aria-controls=${l?c:u}
        @click=${()=>e.onToggleSection(i)}
      >
        <span class="us-disclosure-lead">
          <ha-icon
            class="us-section-icon"
            icon=${Ki[i]}
            aria-hidden="true"
          ></ha-icon>
          <span class="us-disclosure-text">
            <span class="us-disclosure-title-row">
              <span class="us-disclosure-title">${e.t(Gi(i,t))}</span>
              ${_?p`
                      <ha-icon
                        class="us-row-issue-icon is-error"
                        icon="mdi:alert-circle-outline"
                        aria-hidden="true"
                      ></ha-icon>
                    `:!l&&m?p`
                        <ha-icon
                          class="us-row-issue-icon ${m==="failed"?"is-error":"is-warn"}"
                          icon=${m==="failed"?"mdi:alert-circle-outline":"mdi:alert-outline"}
                          aria-hidden="true"
                        ></ha-icon>
                        <span class="mv-sr-only">${e.common(m)}</span>
                      `:u}
            </span>
            ${y?p`<span class="us-disclosure-sub">${y}</span>`:u}
          </span>
        </span>
        <span class="us-disclosure-trail">
          ${d>0?p`
                  <span class="mv-chip is-compact us-unsaved-chip">
                    ${e.t("unsaved_count",{count:d})}
                  </span>
                `:u}
          <ha-icon
            class="us-chevron ${l?"is-open":""}"
            icon="mdi:chevron-down"
            aria-hidden="true"
          ></ha-icon>
        </span>
      </button>
      ${l?p`
              <div id=${c} class="us-disclosure-body">
                ${ui(e,i,n)}
              </div>
            `:u}
    </div>
  `}function _i(i,n,e){return ui(e,i,n)}function mi(i,n){if(i.external_input_enabled&&i.external_input_settings.some(t=>t.enabled))return u;let e=ze(i.device_url,!1)?i.device_url.trim():null;return e?p`
    <div class="us-ext-footnote" data-section="external_input">
      <span class="us-ext-footnote-label">
        <ha-icon icon="mdi:electric-switch" aria-hidden="true"></ha-icon>
        <span>${n("external_input_title")}</span>
      </span>
      <a
        class="us-ext-footnote-link"
        href=${e}
        @click=${t=>Be(t,e)}
      >
        <span>${n("open_device_settings")}</span>
        <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
      </a>
    </div>
  `:u}var hi=vt`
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
`;var Le=2e4,Hi=4e3,qi=0,Xi={humidity_starting_point:"field_starting_point",humidity_min_level:"field_min_level",humidity_max_level:"field_max_level",co2_starting_point:"field_starting_point",co2_min_level:"field_min_level",co2_max_level:"field_max_level",intensive_airflow:"field_intensive_airflow",intensive_duration:"field_intensive_duration",keypad_low_airflow:"field_keypad_low_airflow",keypad_medium_airflow:"field_keypad_medium_airflow",keypad_high_airflow:"field_keypad_high_airflow",keypad_enabled:"field_keypad_enabled",keypad_key4_supply_airflow:"field_keypad_key4_supply_airflow",keypad_key4_extract_airflow:"field_keypad_key4_extract_airflow",cross_air_supply_mode_supply_airflow:"field_cross_air_supply_mode_supply_airflow",cross_air_supply_mode_extract_airflow:"field_cross_air_supply_mode_extract_airflow",cross_air_extract_mode_supply_airflow:"field_cross_air_extract_mode_supply_airflow",cross_air_extract_mode_extract_airflow:"field_cross_air_extract_mode_extract_airflow",standby_pause_time:"field_standby_pause_time",standby_sample_time:"field_standby_sample_time",standby_sample_airflow:"field_standby_sample_airflow",standby_close_flaps:"field_standby_close_flaps",filter_buzzer_enabled:"field_filter_buzzer_enabled",mode_led_on_time:"field_mode_led_on_time",status_led_on_time:"field_status_led_on_time",interval_operating_airflow:"field_interval_operating_airflow",interval_pause_airflow:"field_interval_pause_airflow",interval_operating_time:"field_interval_operating_time",interval_pause_time:"field_interval_pause_time",temperature_program_airflow:"field_temperature_program_airflow",temperature_program_min_supply_temp:"field_temperature_program_min_supply_temp",temperature_program_max_supply_temp:"field_temperature_program_max_supply_temp",night_ventilation_duration:"field_night_ventilation_duration",night_ventilation_supply_airflow:"field_night_ventilation_supply_airflow",night_ventilation_extract_airflow:"field_night_ventilation_extract_airflow",two_sensor_voc_enabled:"field_two_sensor_voc_enabled",two_sensor_voc_threshold:"field_two_sensor_voc_threshold",two_sensor_voc_min_supply_airflow:"field_two_sensor_voc_min_supply_airflow",two_sensor_voc_delay:"field_two_sensor_voc_delay"},Qi={external_input_level:"field_external_input_level",external_input_on_delay:"field_external_input_on_delay",external_input_run_on:"field_external_input_run_on"},gi=class extends Mt{constructor(){super({subscribeType:oe.subscribeUnitSettings,fallbackType:oe.unitSettings,initialConfig:{}});this._uid=`us${++qi}`;this._sectionsUserToggled=!1;this._lastUnitKey=null;this._appliedExpiryTimer=null;this._confirmedSignatures=new Map;this._confirmedEpoch=new Map;this._confirmedTimers=new Map;this._saveGen=0;this._refreshGen=0;this._copyGen=0;this._copyCancelled=!1;this._editingPreDraft=new Map;this._sliderPreDrag=new Map;this._drafts={},this._editingRaw={},this._invalidRawKeys=new Set,this._appliedState={},this._visibleConfirmedKeys=new Set,this._expandedSections=new Set,this._saving=!1,this._refreshing=!1,this._startingProgram=null,this._copyOpen=!1,this._copyTargets=new Set,this._copyGroupIds=new Set,this._copying=!1,this._copyDone=0,this._copyTotal=0,this._actionError=null,this._cardWidth=0,new Kt(this,e=>{let t=Math.max(0,Math.floor(e/16)*16);t!==this._cardWidth&&(this._cardWidth=t)}),this._escape=new Et(this),this._outsidePointer=new Pt(this),this._popoutPosition=new Gt(this),this._unitSync=new Nt(this,{isEnabled:()=>this._config.sync_selected_unit===!0,getConfigEntryId:()=>this._config.entry_id,getConfigUnitKey:()=>this._config.unit,getDataEntryId:()=>this._widget.data?.entry_id,getDataUnitKey:()=>this._widget.data?.unit_key,getDataUnitName:()=>this._widget.data?.name,isBlocked:()=>this._hasUnsavedDrafts()||this._copying||this._saving,onUnitChanged:()=>{this._cancelTransientState(!0),this._widget.resetForConfig(!0)}})}static{this._meta=ft("meltem-unit-settings-card")}static{this.styles=[wt,kt,$t,Ct,Tt,Rt,xt,St,hi]}static{this.properties={_drafts:{state:!0},_editingRaw:{state:!0},_invalidRawKeys:{state:!0},_appliedState:{state:!0},_visibleConfirmedKeys:{state:!0},_expandedSections:{state:!0},_saving:{state:!0},_refreshing:{state:!0},_startingProgram:{state:!0},_copyOpen:{state:!0},_copyTargets:{state:!0},_copyGroupIds:{state:!0},_copying:{state:!0},_copyDone:{state:!0},_copyTotal:{state:!0},_actionError:{state:!0},_cardWidth:{state:!0}}}_hasIncompleteRawEdit(){for(let e of Object.values(this._editingRaw)){let t=e.trim();if(t==="."||t===",")return!0}return!1}_hasUnsavedDrafts(){if(this._invalidRawKeys.size>0||this._hasIncompleteRawEdit())return!0;let e=this._widget.data;return e?.found?ot(e,this._drafts,this._appliedValues()).length>0:!1}_onPayload(e){if(!e.found){this._lastUnitKey!==null&&this._cancelTransientState(!0);return}if(this._lastUnitKey!==null&&e.unit_key!==this._lastUnitKey&&this._cancelTransientState(!0),this._lastUnitKey=e.unit_key,e.can_manage||(this._copyGen+=1,this._copyCancelled=!0,this._copying=!1,this._copyDone=0,this._copyTotal=0,this._drafts={},this._editingRaw={},this._invalidRawKeys=new Set,this._editingPreDraft.clear(),this._sliderPreDrag.clear(),this._copyOpen=!1,this._actionError=null),this._pruneAppliedFromPayload(e),this._syncConfirmedVisibility(e),e.copy_targets.length===0&&!this._copying&&this._copyOpen&&(this._copyOpen=!1),this._copyTargets.size>0){let t=new Set(e.copy_targets.filter(a=>a.available).map(a=>a.key)),s=new Set([...this._copyTargets].filter(a=>t.has(a)));s.size!==this._copyTargets.size&&(this._copyTargets=s)}}_isEffectiveAvailable(e){return e.available&&e.gateway_connected!==!1}_pruneAppliedFromPayload(e){let t=Object.entries(this._appliedState);if(t.length===0)return;let s=Date.now(),a=[];for(let[r,l]of t){let c=S(e,r),o=c?void 0:N(e,r),d=c??o;(!this._isEffectiveAvailable(e)||!d?.enabled||d.value===l.value||d.value!==l.preValue||ge(d.write_status)||s-l.at>=Le)&&a.push(r)}a.length>0&&this._deleteAppliedKeys(a),this._syncAppliedExpiryTimer()}_appliedValues(){let e={};for(let[t,s]of Object.entries(this._appliedState))z(e,t,s.value);return e}_setApplied(e,t,s,a){let r={...this._appliedState};z(r,e,{value:t,preValue:s,at:a}),this._appliedState=r}_deleteAppliedKeys(e){let t={...this._appliedState},s=!1;for(let a of e)Object.hasOwn(t,a)&&(delete t[a],s=!0);s&&(this._appliedState=t)}_clearAppliedExpiryTimer(){this._appliedExpiryTimer!==null&&(clearTimeout(this._appliedExpiryTimer),this._appliedExpiryTimer=null)}_clearConfirmedTimers(){for(let e of this._confirmedTimers.values())clearTimeout(e);this._confirmedTimers.clear()}_syncConfirmedVisibility(e){let t=new Map;for(let r of we(e))if(r.write_status==="confirmed"){let l=this._confirmedEpoch.get(r.key)??0;t.set(r.key,`${l}|${String(r.value)}|${r.write_status_detail??""}`)}for(let r of Se(e))if(r.write_status==="confirmed"){let l=this._confirmedEpoch.get(r.key)??0;t.set(r.key,`${l}|${String(r.value)}|${r.write_status_detail??""}`)}let s=null,a=()=>(s||(s=new Set(this._visibleConfirmedKeys)),s);for(let r of[...this._confirmedSignatures.keys()])if(!t.has(r)){this._confirmedSignatures.delete(r);let l=this._confirmedTimers.get(r);l!==void 0&&(clearTimeout(l),this._confirmedTimers.delete(r)),this._visibleConfirmedKeys.has(r)&&a().delete(r)}for(let[r,l]of t){if(this._confirmedSignatures.get(r)===l)continue;this._confirmedSignatures.set(r,l),a().add(r);let c=this._confirmedTimers.get(r);c!==void 0&&clearTimeout(c);let o=setTimeout(()=>{this._confirmedTimers.delete(r);let d=new Set(this._visibleConfirmedKeys);d.delete(r),this._visibleConfirmedKeys=d},Hi);Ge(o),this._confirmedTimers.set(r,o)}s&&(this._visibleConfirmedKeys=s)}_syncAppliedExpiryTimer(){this._clearAppliedExpiryTimer();let e=Object.values(this._appliedState);if(e.length===0||!this.isConnected)return;let t=Date.now(),s=Le;for(let a of e){let r=t-a.at;s=Math.min(s,Math.max(0,Le-r))}this._appliedExpiryTimer=setTimeout(()=>{this._appliedExpiryTimer=null,this._pruneExpiredApplied()},s+25),Ge(this._appliedExpiryTimer)}_pruneExpiredApplied(){let e=Object.entries(this._appliedState);if(e.length===0)return;let t=Date.now(),s=e.filter(([,a])=>t-a.at>=Le).map(([a])=>a);s.length>0&&this._deleteAppliedKeys(s),this._syncAppliedExpiryTimer()}_defaultExpandedSections(e){return e?new Set(["sensors"]):new Set}_cancelTransientState(e){this._saveGen+=1,this._refreshGen+=1,this._copyGen+=1,this._copyCancelled=!0,this._saving=!1,this._refreshing=!1,this._startingProgram=null,this._copying=!1,this._copyDone=0,this._copyTotal=0,this._editingRaw={},this._invalidRawKeys=new Set,this._editingPreDraft.clear(),this._sliderPreDrag.clear(),this._clearAppliedExpiryTimer(),this._clearConfirmedTimers(),this._visibleConfirmedKeys=new Set,e&&(this._confirmedSignatures.clear(),this._confirmedEpoch.clear(),this._drafts={},this._appliedState={},this._actionError=null,this._copyOpen=!1,this._copyTargets=new Set,this._copyGroupIds=new Set,this._sectionsUserToggled=!1,this._expandedSections=this._defaultExpandedSections(!!this._config.default_expand_curves),this._lastUnitKey=null)}_syncCopyEscape(){if(!(this._copyOpen&&!this._copying)){this._escape.stop();return}this._escape.sync(!0,t=>{t.preventDefault(),this._closeCopyPanel(!0)})}_closeCopyPanel(e){this._copyOpen&&(this._copyOpen=!1,this._syncCopyEscape(),e&&this.shadowRoot?.querySelector('button[data-action="copy"]')?.focus())}updated(e){super.updated(e),this._outsidePointer.sync(this._copyOpen&&!this._copying,()=>this._closeCopyPanel(!1),t=>{let s=this.shadowRoot?.querySelector('.us-copy-anchor[data-menu="copy"]');return!!(s&&t.includes(s))}),this._popoutPosition.sync(this._copyOpen&&this._config.hide_toolbar_actions!==!0,()=>[{panel:this.shadowRoot?.querySelector(".us-copy-panel"),preferredPlacement:"below"}]),this._syncCopyEscape()}connectedCallback(){super.connectedCallback(),this._pruneExpiredApplied()}disconnectedCallback(){this._copyOpen=!1,this._outsidePointer.stop(),this._popoutPosition.stop(),this._escape.stop(),super.disconnectedCallback(),this._cancelTransientState(!1)}_normalizeConfig(e){return{type:B(e.type),unit:Ne(e.unit),entity:Ne(e.entity),entry_id:B(e.entry_id),show_header:Z(e.show_header),show_unit_badge:Z(e.show_unit_badge),show_profile_badge:Z(e.show_profile_badge),default_expand_curves:Z(e.default_expand_curves),sync_selected_unit:Z(e.sync_selected_unit),hide_toolbar_actions:Z(e.hide_toolbar_actions),active_section:jt(e.active_section),language:B(e.language)}}_configResetAction(e,t,s){return e.unit!==t.unit||e.entity!==t.entity||e.entry_id!==t.entry_id?"clear":super._configResetAction(e,t,s)}_onConfigChanged(e,t){let s=e.unit!==t.unit||e.entity!==t.entity||e.entry_id!==t.entry_id,a=!!t.default_expand_curves;s?(this._unitSync.clear(),this._cancelTransientState(!0),this._lastDefaultExpandCurves=a):(!this._sectionsUserToggled||a!==this._lastDefaultExpandCurves)&&(this._expandedSections=this._defaultExpandedSections(a),this._lastDefaultExpandCurves=a),this._unitSync.sync({notifyIfEntryChanged:e.entry_id!==t.entry_id})}_wsParams(){let e=super._wsParams(),t=this._unitSync.entryId??this._config.entry_id;return t&&(e.entry_id=t),this._config.sync_selected_unit===!0&&this._unitSync.unitKey?(e.unit=this._unitSync.unitKey,e):(this._config.unit&&(e.unit=this._config.unit),this._config.entity&&(e.entity_id=this._config.entity),e)}_cardSizeOptions(){return this._config}getCardSize(){let e=this._widget.data;if(!e?.found)return super.getCardSize();let t=at(e),s=t.filter(a=>this._expandedSections.has(a)).length;return Math.max(4,2+Math.ceil(t.length*.5)+s*2+(this._copyOpen?2:0))}_t(e,t){return We(Wt,this._lang(),e,t)}_common(e){return We(It,this._lang(),e)}_fieldLabel(e){let t=x(Qi,e);if(t)return this._common(t);let s=x(Xi,e);return s?this._t(s):e}_scopedFieldLabel(e){let t=this._fieldLabel(e);return e.startsWith("humidity_")?`${this._t("humidity_curve_title")}: ${t}`:e.startsWith("co2_")?`${this._t("co2_curve_title")}: ${t}`:e.startsWith("external_input_")?`${this._t("external_input_title")}: ${t}`:e.startsWith("cross_air_supply_mode_")?`${this._t("subgroup_cross_air_supply")}: ${t}`:e.startsWith("cross_air_extract_mode_")?`${this._t("subgroup_cross_air_extract")}: ${t}`:e.startsWith("night_ventilation_")?`${this._t("subgroup_night")}: ${t}`:t}_watchKey(){let e=this._widget.data;if(!e?.found)return"";let t=[...we(e).map(s=>s.entity_id),...Se(e).map(s=>s.entity_id),...Object.values(e.entities??{})];return Dt(this._widget.hass?.states,t)}_clearEditingKey(e){if(this._editingPreDraft.delete(e),this._invalidRawKeys.has(e)){let s=new Set(this._invalidRawKeys);s.delete(e),this._invalidRawKeys=s}if(!Object.hasOwn(this._editingRaw,e))return;let t={...this._editingRaw};delete t[e],this._editingRaw=t}_setInvalidRawKey(e,t){if(this._invalidRawKeys.has(e)===t)return;let s=new Set(this._invalidRawKeys);t?s.add(e):s.delete(e),this._invalidRawKeys=s}_restorePreEditDraft(e){if(!this._editingPreDraft.has(e))return;let t=this._editingPreDraft.get(e),s={...this._drafts};t===void 0?delete s[e]:z(s,e,t),this._drafts=s}_setDraftValue(e,t,s){this._actionError=null;let a={...this._drafts},r=x(this._appliedState,e),l=r?r.value:t;s===l?delete a[e]:z(a,e,s),this._drafts=a}_onStep(e,t){this._clearEditingKey(e.key);let s=I(e,this._drafts,this._appliedValues()),a=Qt(e,s,t);this._setDraftValue(e.key,e.value,a)}_onQuickChip(e,t){this._clearEditingKey(e.key),this._setDraftValue(e.key,e.value,re(e,t))}_onSliderPreview(e,t){this._sliderPreDrag.has(e.key)||this._sliderPreDrag.set(e.key,Object.hasOwn(this._drafts,e.key)?x(this._drafts,e.key):void 0);let s=re(e,t.detail.value);this._setDraftValue(e.key,e.value,s)}_onSliderCommit(e,t){this._sliderPreDrag.delete(e.key);let s=re(e,t.detail.value);this._setDraftValue(e.key,e.value,s)}_onSliderCancel(e){if(!this._sliderPreDrag.has(e.key))return;let t=this._sliderPreDrag.get(e.key);this._sliderPreDrag.delete(e.key);let s={...this._drafts};t===void 0?delete s[e.key]:z(s,e.key,t),this._drafts=s}_onSwitchToggle(e){let s=!(ae(e,this._drafts,this._appliedValues())??!1);if(this._setDraftValue(e.key,e.value,s),e.key==="two_sensor_voc_enabled"&&!s){let a={...this._drafts},r=!1;for(let l of Ae)this._clearEditingKey(l),this._sliderPreDrag.delete(l),Object.hasOwn(a,l)&&(delete a[l],r=!0);r&&(this._drafts=a)}}_formatInputValue(e,t){return t===null?"":xe(e)?L(t,1,this._lang()):String(t)}_onNumberTyping(e,t){if(this._saving||!(t.currentTarget instanceof HTMLInputElement))return;let s=t.currentTarget;Object.hasOwn(this._editingRaw,e.key)||this._editingPreDraft.set(e.key,Object.hasOwn(this._drafts,e.key)?x(this._drafts,e.key):void 0);let a=s.value,r={...this._editingRaw};z(r,e.key,a),this._editingRaw=r;let l=a.trim();if(!!s.validity?.badInput){this._setInvalidRawKey(e.key,!0);return}if(l===""){this._setInvalidRawKey(e.key,!1),this._restorePreEditDraft(e.key);return}if(xe(e)&&(l==="."||l===",")){this._setInvalidRawKey(e.key,!1),this._restorePreEditDraft(e.key);return}let o=Fe(l);if(o===null){this._setInvalidRawKey(e.key,!0);return}this._setInvalidRawKey(e.key,!1);let d=o<e.min_value||o>e.max_value?o:re(e,o);this._setDraftValue(e.key,e.value,d)}_onNumberKeyDown(e,t){if(!(this._saving||t.isComposing||t.altKey||t.ctrlKey||t.metaKey||t.shiftKey||!(t.currentTarget instanceof HTMLInputElement))){if(t.key==="Enter"){this._commitNumberInput(e,t.currentTarget);return}if(t.key==="Escape"&&Object.hasOwn(this._editingRaw,e.key)){t.preventDefault(),t.stopPropagation(),this._restorePreEditDraft(e.key),this._clearEditingKey(e.key);let s=I(e,this._drafts,this._appliedValues());t.currentTarget.value=this._formatInputValue(e,s)}}}_onNumberBlur(e,t){Object.hasOwn(this._editingRaw,e.key)&&this._commitNumberInput(e,t.currentTarget)}_onNumberInput(e,t){this._commitNumberInput(e,t.currentTarget)}_commitNumberInput(e,t){let s=t.value,r=!!t.validity?.badInput?null:Fe(s);if(r===null){this._restorePreEditDraft(e.key),this._clearEditingKey(e.key);let o=I(e,this._drafts,this._appliedValues());t.value=this._formatInputValue(e,o);return}this._clearEditingKey(e.key);let l=re(e,r);this._setDraftValue(e.key,e.value,l);let c=this._formatInputValue(e,l);t.value!==c&&(t.value=c)}_flushPendingEditingRaw(e){let t=Object.entries(this._editingRaw);if(t.length===0)return;let s=new Set(this._invalidRawKeys);this._editingRaw={},this._invalidRawKeys=new Set,this._editingPreDraft.clear();for(let[a,r]of t){if(s.has(a))continue;let l=S(e,a);if(!l?.enabled)continue;let c=Fe(r);c!==null&&this._setDraftValue(l.key,l.value,re(l,c))}}_discardChanges(){this._drafts={},this._editingRaw={},this._invalidRawKeys=new Set,this._editingPreDraft.clear(),this._sliderPreDrag.clear(),this._actionError=null,De(this,['.us-disclosure-btn[aria-expanded="true"]',".us-disclosure-btn"])}_dismissActionError(){this._actionError=null,De(this,[".mv-confirm-bar .mv-btn-primary",".mv-confirm-bar .mv-btn-secondary",".us-disclosure-btn"])}_toggleSection(e){this._sectionsUserToggled=!0;let t=new Set(this._expandedSections);t.has(e)?t.delete(e):t.add(e),this._expandedSections=t}_toggleAllSections(e){this._sectionsUserToggled=!0;let t=e.length>0&&e.every(s=>this._expandedSections.has(s));this._expandedSections=t?new Set:new Set(e)}_displayUnit(e,t){return e==="min"&&_e(t)?"Min.":e}_formatValueWithUnit(e,t){let s=this._lang();if(t==="%")return G(e,0,s);let a=this._displayUnit(t,s);return`${R(e,s)}\xA0${a}`}_worstSectionWriteIssue(e,t){let s=null;for(let a of t){let r=(S(e,a)??N(e,a))?.write_status??null;if(ge(r)){if(r==="failed")return"failed";s??=r}}return s}_sectionSummary(e,t,s){let a=this._lang(),r=c=>{let o=S(t,c);return o?I(o,this._drafts,s):null},l=c=>c===null?"\u2014":R(c,a);switch(e){case"keypad":{let c=this._t("summary_keypad",{low:l(r("keypad_low_airflow")),med:l(r("keypad_medium_airflow")),high:l(r("keypad_high_airflow")),intensive:l(r("intensive_airflow")),duration:l(r("intensive_duration"))}),o=N(t,"keypad_enabled");return o&&ae(o,this._drafts,s)===!1?`${c} \xB7 ${this._t("summary_keypad_locked")}`:c}case"programs":{let c=0;return P(t,ie)&&(c+=1),P(t,ne)&&(c+=1),P(t,se)&&(c+=1),this._t("summary_programs",{count:c})}case"cross_air":return this._t("summary_cross_air",{s_sup:l(r("cross_air_supply_mode_supply_airflow")),s_ext:l(r("cross_air_supply_mode_extract_airflow")),e_sup:l(r("cross_air_extract_mode_supply_airflow")),e_ext:l(r("cross_air_extract_mode_extract_airflow"))});case"standby":return this._t("summary_standby",{pause:l(r("standby_pause_time")),sample:l(r("standby_sample_time"))});case"sensors":{let c=[];if(t.supports_humidity_control){let d=r("humidity_starting_point");d!==null&&c.push(`${this._common("humidity")} ${G(d,0,a)}`)}if(t.supports_co2_control){let d=r("co2_starting_point");d!==null&&c.push(`${this._common("co2")} ${R(d,a)}\xA0ppm`)}let o=N(t,"two_sensor_voc_enabled");if(o){let d=ae(o,this._drafts,s);c.push(`${this._common("voc")} ${d?this._common("active"):this._common("mode_off")}`)}return c.join(" \xB7 ")}case"external_input":{let c=r("external_input_level");return c!==null?G(c,0,a):this._t("external_input_badge_enabled")}}}async _saveChanges(){let e=this._widget.hass,t=this._widget.data;if(!e||!t?.found||!this._isEffectiveAvailable(t)||!t.unit_key||!t.can_manage||this._saving||this._invalidRawKeys.size>0||this._hasIncompleteRawEdit())return;this._flushPendingEditingRaw(t);let s=this._appliedValues(),a=Jt(t,this._drafts,s);if(a.length===0)return;let r=++this._saveGen,l=t,c={};for(let _ of we(t))z(c,_.key,_.value);for(let _ of Se(t))z(c,_.key,_.value);let o=ei(a),d={type:oe.setUnitSettings,unit:t.unit_key,settings:o,language:this._lang()};t.entry_id&&(d.entry_id=t.entry_id),this._saving=!0,this._actionError=null;for(let _ of a)this._confirmedEpoch.set(_.key,(this._confirmedEpoch.get(_.key)??0)+1),this._confirmedSignatures.delete(_.key);try{if(await e.callWS(d),r!==this._saveGen||!this.isConnected)return;let _={...this._drafts};for(let b of a)delete _[b.key];this._drafts=_;let m=this._widget.data,y=Date.now();for(let b of a){let w=m?.found?S(m,b.key)??N(m,b.key):void 0,E=x(c,b.key)??null;m!==l&&(!m?.found||!this._isEffectiveAvailable(m)||!w?.enabled||ge(w.write_status)||w.value===b.value||w.value!==E)?this._deleteAppliedKeys([b.key]):this._setApplied(b.key,b.value,E,y)}if(this._syncAppliedExpiryTimer(),!this._widget.isSubscribed&&(await this._widget.refresh(),r!==this._saveGen||!this.isConnected))return;let f=this._widget.data,h=f?.found&&f!==l?a.some(b=>{let w=S(f,b.key)??N(f,b.key);return ge(w?.write_status)}):!1,g=a.length,v=h?g===1?"toast_saved_with_issues_one":"toast_saved_with_issues":g===1?"toast_saved_one":"toast_saved";he(this._t(v,{count:g}),{host:this,kind:h?"warning":"success"})}catch(_){if(r!==this._saveGen||!this.isConnected)return;this._actionError=me(_,void 0,this._lang())}finally{r===this._saveGen&&(this._saving=!1)}}triggerRefresh(){let e=this._widget.data;!e?.found||!e.can_manage||!this._isEffectiveAvailable(e)||this._refreshing||this._saving||this._refreshSettings()}toggleCopyPanel(){let e=this._widget.data;!e?.found||!e.can_manage||e.copy_targets.length===0||!this._isEffectiveAvailable(e)||this._copying||this._toggleCopyPanel(e)}async _refreshSettings(){let e=this._widget.hass,t=this._widget.data;if(!e||!t?.found||!this._isEffectiveAvailable(t)||!t.unit_key||!t.can_manage||this._refreshing)return;let s=++this._refreshGen;this._refreshing=!0,this._actionError=null;let a={type:oe.syncDeviceSettings,unit:t.unit_key,include_schedule:!1,language:this._lang()};t.entry_id&&(a.entry_id=t.entry_id);try{if(await e.callWS(a),s!==this._refreshGen||!this.isConnected||!this._widget.isSubscribed&&(await this._widget.refresh(),s!==this._refreshGen||!this.isConnected))return;he(this._t("refresh_toast"),{host:this,kind:"success"})}catch(r){if(s!==this._refreshGen||!this.isConnected)return;this._actionError=me(r,void 0,this._lang())}finally{s===this._refreshGen&&(this._refreshing=!1)}}async _startProgram(e){let t=this._widget.hass,s=this._widget.data,a=B(x(s?.entities,"operation_mode"));if(!(!t||!s||!this._isEffectiveAvailable(s)||!a||this._startingProgram)){this._startingProgram=e,this._actionError=null;try{if(await Ut(t,"select","select_option",{entity_id:a,option:e}),!this.isConnected)return;this._widget.isSubscribed||await this._widget.refresh()}catch(r){if(!this.isConnected)return;this._actionError=me(r,void 0,this._lang())}finally{this._startingProgram=null}}}_toggleCopyPanel(e){let t=!this._copyOpen;t&&!this._isEffectiveAvailable(e)||(this._copyOpen=t,t&&(this._copyGroupIds.size===0&&(this._copyGroupIds=new Set(ke(e).map(s=>s.id))),De(this,[".us-copy-panel button[data-copy-target]:not(:disabled)",".us-copy-panel button:not(:disabled)",".us-copy-close"])))}_toggleCopyTarget(e){let t=new Set(this._copyTargets);t.has(e)?t.delete(e):t.add(e),this._copyTargets=t}_toggleSelectAllCopyTargets(e){let t=e.copy_targets.filter(a=>a.available).map(a=>a.key),s=t.length>0&&t.every(a=>this._copyTargets.has(a));this._copyTargets=s?new Set:new Set(t)}_toggleCopyGroup(e){let t=new Set(this._copyGroupIds);t.has(e)?t.delete(e):t.add(e),this._copyGroupIds=t}_cancelCopy(){this._copyCancelled=!0}async _runSequentialCopy(){let e=this._widget.hass,t=this._widget.data;if(!e||!t?.found||!this._isEffectiveAvailable(t)||!t.unit_key||!t.can_manage||this._copying)return;let s=t.copy_targets.filter(o=>o.available&&this._copyTargets.has(o.key)).map(o=>o.key);if(s.length===0)return;let a=ke(t),r=[];for(let o of a)this._copyGroupIds.has(o.id)&&r.push(...o.backendGroups);let l=++this._copyGen;this._copyCancelled=!1,this._copying=!0,this._copyDone=0,this._copyTotal=s.length,this._actionError=null;let c=0;try{for(let o of s){if(!this._widget.data?.can_manage||l!==this._copyGen||this._copyCancelled||!this.isConnected)break;this._copyDone=c+1;let d=this._widget.hass;if(!d)break;let _={type:oe.copyDeviceSettings,source_unit:t.unit_key,target_units:[o],language:this._lang()};if(r.length>0&&(_.groups=r),t.entry_id&&(_.entry_id=t.entry_id),await d.callWS(_),l!==this._copyGen||!this.isConnected)return;c+=1}if(l!==this._copyGen||!this.isConnected)return;this._copyCancelled&&c<s.length?he(this._t("copy_toast_cancelled",{done:c,total:s.length}),{host:this,kind:"warning"}):(this._copyOpen=!1,he(this._t(c===1?"copy_toast_done_one":"copy_toast_done",{count:c}),{host:this,kind:"success"}))}catch(o){if(l!==this._copyGen||!this.isConnected)return;this._actionError=me(o,void 0,this._lang())}finally{l===this._copyGen&&(this._copying=!1,this._copyDone=0,this._copyTotal=0)}}_formatIssue(e){let t=this._lang();if(e.kind==="min_exceeds_max"){if(e.curve==="temperature")return this._t("validation_temp_min_exceeds_max",{min:L(e.min,1,t),max:L(e.max,1,t)});let d=e.curve==="co2"?this._t("co2_curve_title"):this._t("humidity_curve_title");return this._t("validation_min_exceeds_max",{curve:d,min:R(e.min,t),max:R(e.max,t)})}let s=this._displayUnit(e.unit,t),a=s==="%"&&!_e(t)?"":"\xA0",r=e.unit==="\xB0C",l=r?L(e.min,1,t):R(e.min,t),o=`${r?L(e.max,1,t):R(e.max,t)}${a}${s}`;return this._t("validation_out_of_range",{field:this._scopedFieldLabel(e.fieldKey),min:l,max_with_unit:o})}_sectionsView(e){return{host:this,uid:this._uid,lang:this._lang(),drafts:this._drafts,editingRaw:this._editingRaw,saving:this._saving,startingProgram:this._startingProgram,expandedSections:this._expandedSections,effectiveAvailable:e,curveWidth:this._cardWidth>0?Math.max(240,Math.min(740,this._cardWidth-36)):280,t:(t,s)=>this._t(t,s),common:t=>this._common(t),fieldLabel:t=>this._fieldLabel(t),scopedFieldLabel:t=>this._scopedFieldLabel(t),displayUnit:(t,s)=>this._displayUnit(t,s),formatValueWithUnit:(t,s)=>this._formatValueWithUnit(t,s),formatInputValue:(t,s)=>this._formatInputValue(t,s),worstSectionWriteIssue:(t,s)=>this._worstSectionWriteIssue(t,s),isConfirmedVisible:t=>this._visibleConfirmedKeys.has(t),sectionSummary:(t,s,a)=>this._sectionSummary(t,s,a),onStep:(t,s)=>this._onStep(t,s),onQuickChip:(t,s)=>this._onQuickChip(t,s),onSliderPreview:(t,s)=>this._onSliderPreview(t,s),onSliderCommit:(t,s)=>this._onSliderCommit(t,s),onSliderCancel:t=>this._onSliderCancel(t),onSwitchToggle:t=>this._onSwitchToggle(t),onNumberTyping:(t,s)=>this._onNumberTyping(t,s),onNumberKeyDown:(t,s)=>this._onNumberKeyDown(t,s),onNumberBlur:(t,s)=>this._onNumberBlur(t,s),onNumberInput:(t,s)=>this._onNumberInput(t,s),onStartProgram:t=>{this._startProgram(t)},onToggleSection:t=>this._toggleSection(t)}}_isControlSettingsWarming(e){return e.available&&e.initializing===!0&&e.gateway_connected!==!1&&!e.control_settings_available}_headerBadgeTone(e){if(!this._isEffectiveAvailable(e))return e.gateway_connected===!1||e.initializing===!0?"off":"warn";if((e.supports_humidity_control||e.supports_co2_control)&&!e.control_settings_available&&!this._isControlSettingsWarming(e))return"warn";if(e.supports_humidity_control&&Ce("humidity",e.operation_mode)||e.supports_co2_control&&Ce("co2",e.operation_mode))return"ok";let a=B(e.operation_mode);return a==="off"||a==="inactive"?"off":"primary"}_renderHeader(e){if(this._config.show_header===!1)return u;let t=this._config.show_unit_badge!==!1,s=this._config.show_profile_badge===!0,a=e.gateway_connected===!1,r=this._isEffectiveAvailable(e),l=!e.available&&e.initializing===!0&&!a,c=r?u:a?p`
            <span class="mv-chip is-compact is-muted" title=${this._t("gateway_offline")}>
              <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
              <span>${this._common("gateway_offline")}</span>
            </span>
          `:l?p`
              <span class="mv-chip is-compact is-muted" title=${this._common("initializing_detail")}>
                <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                <span>${this._common("initializing")}</span>
              </span>
            `:p`
              <span class="mv-chip is-compact is-warn" title=${this._t("unit_offline")}>
                <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
                <span>${this._common("unavailable")}</span>
              </span>
            `,o=!!(!r||t&&e.name||s&&e.profile_label);return Ot({icon:"mdi:tune-variant",badgeTone:this._headerBadgeTone(e),title:this._t("title_device_settings"),heading:!0,trailing:o?p`
            <span class="us-header-meta">
              ${c}
              ${t&&e.name?p`<span class="mv-chip is-compact us-unit-name"
                      ><span class="mv-chip-truncate">${e.name}</span></span
                    >`:u}
              ${s&&e.profile_label?p`<span class="mv-chip">${e.profile_label}</span>`:u}
            </span>
          `:u})}_renderToolbar(e,t,s){let a=t.length>0&&t.every(v=>this._expandedSections.has(v)),r=e.device_settings_total_count>0&&e.device_settings_synced_count<e.device_settings_total_count,l=this._refreshing?"is-info":r?"is-warn":"",c=this._refreshing?"mdi:progress-clock":"mdi:alert-outline",o=this._refreshing?this._t("refreshing"):r?this._t("sync_status_pending",{synced:e.device_settings_synced_count,total:e.device_settings_total_count}):"",d=this._config.hide_toolbar_actions===!0,_=!s&&t.length>0,m=e.can_manage&&!d,y=e.can_manage&&e.copy_targets.length>0&&!d,f=d&&e.can_manage&&e.copy_targets.length>0&&this._copyOpen,h=this._isEffectiveAvailable(e);if(!o&&!_&&!m&&!y&&!f)return u;let g=ii({panelId:`${this._uid}-copy-panel`,data:e,copyOpen:this._copyOpen,copying:this._copying,copyTargets:this._copyTargets,copyGroupIds:this._copyGroupIds,copyDone:this._copyDone,copyTotal:this._copyTotal,effectiveAvailable:h,t:(v,b)=>this._t(v,b),common:v=>this._common(v),onClose:()=>this._closeCopyPanel(!d),onToggleSelectAll:()=>this._toggleSelectAllCopyTargets(e),onToggleTarget:v=>this._toggleCopyTarget(v),onToggleGroup:v=>this._toggleCopyGroup(v),onCancelCopy:()=>this._cancelCopy(),onRunCopy:()=>{this._runSequentialCopy()}});return p`
      <div class="us-toolbar">
        ${o?p`<span class="mv-chip is-compact ${l} us-sync-status">
                <ha-icon icon=${c} aria-hidden="true"></ha-icon>
                <span>${o}</span>
              </span>`:u}
        ${_||m||y?p`
                <span class="us-toolbar-actions">
                  ${_?p`
                          <button
                            type="button"
                            class="mv-chip us-toolbar-btn"
                            data-action="toggle-all"
                            aria-expanded=${a?"true":"false"}
                            @click=${()=>this._toggleAllSections(t)}
                          >
                            ${this._t(a?"collapse_all":"expand_all")}
                          </button>
                        `:u}
                  ${m?p`
                          <button
                            type="button"
                            class="mv-chip us-toolbar-btn"
                            data-action="refresh"
                            aria-busy=${this._refreshing?"true":u}
                            ?disabled=${!h||this._refreshing||this._saving}
                            @click=${()=>{this._refreshSettings()}}
                          >
                            <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
                            <span>${this._t("refresh_btn")}</span>
                          </button>
                        `:u}
                  ${y?p`
                          <span class="us-copy-anchor" data-menu="copy">
                            <button
                              type="button"
                              class="mv-chip us-toolbar-btn ${this._copyOpen?"is-active":""}"
                              data-action="copy"
                              aria-expanded=${this._copyOpen?"true":"false"}
                              aria-controls=${this._copyOpen?`${this._uid}-copy-panel`:u}
                              ?disabled=${!h||this._copying}
                              @click=${()=>this._toggleCopyPanel(e)}
                            >
                              <ha-icon icon="mdi:content-copy" aria-hidden="true"></ha-icon>
                              <span>${this._t("copy_btn")}</span>
                            </button>
                            ${g}
                          </span>
                        `:u}
                </span>
              `:f?p`<span class="us-copy-anchor is-inline" data-menu="copy">${g}</span>`:u}
      </div>
    `}_renderActionErrorBox(e,t){return At({message:this._actionError,actionsClass:"us-error-actions",retry:e?{label:this._common("retry"),onRetry:()=>{this._saveChanges()},disabled:this._saving||!t,busy:this._saving}:null,dismissLabel:this._common("close"),onDismiss:this._dismissActionError})}_renderSaveBar(e,t,s){return e===0&&!this._saving?u:p`
      <div
        class="mv-confirm-bar ${t?"is-danger":""}"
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
            aria-busy=${this._saving?"true":u}
            ?disabled=${this._saving||!s}
            @click=${()=>{this._saveChanges()}}
          >
            <ha-icon icon="mdi:content-save-outline" aria-hidden="true"></ha-icon>
            <span>${this._t("save_changes_count",{count:e})}</span>
          </button>
        </span>
      </div>
    `}render(){let e=this._widget.data,t=this._widget.error,s=Vt({loading:!e,hasData:!!e,error:t,errorFirst:!0,lang:this._lang(),skeletonHeights:this._config.default_expand_curves?[18,104,64]:[18,48,48,48,40],onRetry:this._widget.retry,emptyMessage:e&&!e.found?this._common("unit_not_found"):null,emptyIcon:"mdi:tune-variant"});if(s)return s;let a=e,r=this._appliedValues(),l=ot(a,this._drafts,r),c=new Set(l),o=lt(a,this._drafts,r),d=[...o],_=new Set;for(let C of o)C.kind==="out_of_range"&&_.add(C.fieldKey);if(a.can_manage)for(let C of this._invalidRawKeys){if(_.has(C))continue;let T=S(a,C);T?.enabled&&d.push({kind:"out_of_range",fieldKey:T.key,min:T.min_value,max:T.max_value,unit:T.unit})}let m=new Set;for(let C of d)C.kind==="out_of_range"?m.add(C.fieldKey):C.curve==="temperature"?(m.add(ee),m.add(te)):(m.add(`${C.curve}_min_level`),m.add(`${C.curve}_max_level`));let y=this._isEffectiveAvailable(a),f=y&&a.can_manage&&l.length>0&&d.length===0&&!this._hasIncompleteRawEdit()&&l.every(C=>{let T=S(a,C);if(T)return ue(a,T,this._drafts,r);let q=N(a,C);return!!(q&&Re(a,q,r))}),h=at(a),g=this._config.active_section,v=g==="external_input"?"external_input":g&&h.length>0?h.includes(g)?g:h[0]:null,b=a.supports_humidity_control||a.supports_co2_control,w=v?v==="sensors":this._expandedSections.has("sensors"),E=`${this._uid}-validation-alert`,$=B(a.operation_mode)??null,D=$==="manual"||$==="unbalanced",F=$==="off"||$==="inactive",U=b&&y&&a.control_settings_available,K=w&&U?D?"manual_mode_hint":F?"off_mode_hint":null:null,O=this._config.show_header!==!1,M=!a.available&&a.initializing===!0&&a.gateway_connected!==!1,Y=this._isControlSettingsWarming(a),j=y?a.can_manage?b&&!a.control_settings_available&&!Y?J({severity:"warning",icon:"mdi:clock-alert-outline",title:this._t("control_unavailable")}):u:J({severity:"info",icon:"mdi:shield-lock-outline",title:this._t("readonly_admin_hint"),titleClass:"us-mode-hint-text"}):O?u:M?J({severity:"info",icon:"mdi:progress-clock",title:this._common("initializing"),detail:this._common("initializing_detail")}):J({severity:"error",icon:"mdi:lan-disconnect",title:this._t(a.gateway_connected===!1?"gateway_offline":"unit_offline")}),k=this._sectionsView(y),H={data:a,applied:r,dirtyKeySet:c,invalidKeys:m,alertId:E};return p`
      <ha-card>
        ${this._renderHeader(a)}

        <div class="mv-stack">
          ${Ft(t,this._common("retry"),this._widget.retry)}
          ${this._renderToolbar(a,h,v!==null)}
          ${ye({role:"status",politeness:"polite",extraClass:"mv-alert-stack",content:j})}
          ${ye({role:"status",politeness:"polite",content:K?J({severity:"info",icon:"mdi:information-outline",title:this._t(K),titleClass:"us-mode-hint-text"}):u})}

          <div
            id=${E}
            class="mv-live-region mv-alert-stack${d.length>0?"":" is-empty"}"
            role="alert"
            aria-live="assertive"
            aria-atomic="true"
          >
            ${d.map(C=>J({severity:"error",title:this._formatIssue(C)}))}
          </div>

          ${h.length===0?Ue(this._t("unsupported_curves")):v!==null?p`
                    <div class="us-single-section">
                      ${_i(v,H,k)}
                    </div>
                  `:p`
                    <div class="us-flat-list">
                      ${h.map(C=>pi(C,H,k))}
                    </div>
                  `}

          ${v===null?mi(a,(C,T)=>this._t(C,T)):u}

          ${ye({role:"alert",politeness:"assertive",content:this._renderActionErrorBox(l.length>0,f)})}

          ${ye({role:"status",politeness:"polite",atomic:!1,content:this._renderSaveBar(l.length,d.length>0,f)})}
        </div>
      </ha-card>
    `}};export{gi as MeltemUnitSettingsCard};
