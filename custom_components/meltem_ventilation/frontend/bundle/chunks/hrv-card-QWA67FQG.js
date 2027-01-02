// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{b as A,c as I,d as de}from"./chunk-JPR4MEZX.js";import"./chunk-RJHOW76G.js";import{a as me,j as Y,k as F,l as be}from"./chunk-I7B7RMVY.js";import{Aa as $e,C as ce,D as ve,H as pe,Q as W,T as R,U as he,V as ue,b as ie,ba as j,c as v,ca as E,d as $,da as fe,ea as ye,f,ja as ge,va as _e,w as ae,x as ne,xa as xe,y as se,ya as we,z as le,za as q}from"./chunk-EXCYIKYG.js";import{d as oe}from"./chunk-6DAAAUC2.js";import{A as re,b as V,c as x,e as K,j as T,m as Q,n as H,p as ee,r as z,s as te,z as U}from"./chunk-ESRFGHRV.js";var ke={en:{unsupported:"Heat recovery telemetry is available on -F, -FC, and O/VOC-AUL units with temperature sensors.",side_outside:"Outside",core_sub_spread_small:"\u0394T < 2 \xB0C",core_sub_stopped:"Inactive",state_supply_only:"Supply only",state_extract_only:"Extract only",state_stopped:"Fans stopped",frost_active:"Frost protection active \u2014 supply airflow reduced or paused.",kpi_vs_room:"vs. room {delta}",kpi_dehumidify:"Dehumidification",dehumidify_yes:"Possible",dehumidify_no:"Not possible",dehumidify_drier:"{delta} g/m\xB3 drier",dehumidify_moister:"{delta} g/m\xB3 moister",dehumidify_equal:"Same moisture",status_ok:"Sensible heat recovery efficiency calculated from live temperatures and airflow.",status_fans_stopped:"Efficiency is unavailable while the supply or extract fan is stopped.",status_missing:"Waiting for fresh temperature and airflow readings.",status_unavailable:"Unit is currently unavailable.",status_gateway_offline:"The Meltem gateway is currently disconnected.",show_in_chart:"Show {unit} in climate history",aria_schematic:"Heat exchanger schematic: outdoor {outdoor} to supply {supply}, extract {extract} to exhaust {exhaust}, heat recovery {hrv}."},de:{unsupported:"Messwerte zur W\xE4rmer\xFCckgewinnung stehen bei -F-, -FC- und O/VOC-AUL-Ger\xE4ten mit Temperatursensoren zur Verf\xFCgung.",side_outside:"Au\xDFen",core_sub_spread_small:"\u0394T < 2\xA0\xB0C",core_sub_stopped:"Inaktiv",state_supply_only:"Nur Zuluft",state_extract_only:"Nur Abluft",state_stopped:"L\xFCfter aus",frost_active:"Frostschutz aktiv \u2013 Zuluftstrom reduziert oder pausiert.",kpi_vs_room:"zur Raumluft {delta}",kpi_dehumidify:"Entfeuchtung",dehumidify_yes:"M\xF6glich",dehumidify_no:"Nicht m\xF6glich",dehumidify_drier:"{delta}\xA0g/m\xB3 trockener",dehumidify_moister:"{delta}\xA0g/m\xB3 feuchter",dehumidify_equal:"Gleiche Feuchte",status_ok:"Sensibler WRG-Wirkungsgrad aus aktuellen Temperaturen und Luftstr\xF6men berechnet.",status_fans_stopped:"Der Wirkungsgrad ist nicht verf\xFCgbar, solange der Zu- oder Abluftl\xFCfter steht.",status_missing:"Warten auf aktuelle Temperatur- und Luftstromwerte.",status_unavailable:"Ger\xE4t ist derzeit nicht verf\xFCgbar.",status_gateway_offline:"Das Meltem-Gateway ist derzeit getrennt.",show_in_chart:"{unit} im Klimaverlauf anzeigen",aria_schematic:"W\xE4rmetauscher-Schema: Au\xDFenluft {outdoor} zu Zuluft {supply}, Abluft {extract} zu Fortluft {exhaust}, W\xE4rmer\xFCckgewinnung {hrv}."}};var M=68;function C(t){return typeof t!="number"||!Number.isFinite(t)||t<0?null:t===0?0:t}function Re(t){let e=Math.sign(t)*Math.round(Math.abs(t)*10)/10;return Number.isFinite(e)?e===0?0:e:null}function X(t){return t.available&&t.gateway_connected!==!1}function L(t){return X(t)?t.level_source==="pending"?{supply:C(t.supply_level)??C(t.supply_measured),extract:C(t.extract_level)??C(t.extract_measured)}:{supply:C(t.supply_measured),extract:C(t.extract_measured)}:{supply:null,extract:null}}function O(t){let{supply:e,extract:r}=L(t);return e===null||r===null?"unavailable":e===0&&r===0?"stopped":r===0?"supply_only":e===0?"extract_only":e===r?"balanced":"unbalanced"}function Ce(t){return t.initializing===!0&&t.gateway_connected!==!1&&O(t)==="unavailable"}function Te(t,e,r,a=null,i="",n=!1,o=!1,s=null){let l=i.trim(),c=a!==null&&Number.isFinite(a)?Math.round(a):null,h=s!==null&&Number.isFinite(s)?Math.round(s):null;switch(t){case"balanced":{let p=c!==null&&c>0&&!!l,m=p?`${c}\xA0${l}`:r.balanced,d=p?`${r.balanced} \xB7 ${m}`:r.balanced;return{label:m,tooltip:d,tone:"ok",icon:"mdi:scale-balance"}}case"unbalanced":{let p=c!==null&&h!==null&&!!l,m=p?`${c}\u2191/${h}\u2193\xA0${l}`:r.mode_unbalanced,d=p?`${r.mode_unbalanced} \xB7 ${m}`:r.mode_unbalanced;return{label:m,tooltip:d,tone:"warn",icon:"mdi:scale-unbalanced"}}case"supply_only":{let p=c!==null&&c>0&&!!l,m=p?`${c}\u2191\xA0${l}`:e.state_supply_only,d=p?`${e.state_supply_only} \xB7 ${c}\xA0${l}`:e.state_supply_only;return{label:m,tooltip:d,tone:"info",icon:"mdi:home-import-outline"}}case"extract_only":{let p=h!==null&&h>0&&!!l,m=p?`${h}\u2193\xA0${l}`:e.state_extract_only,d=p?`${e.state_extract_only} \xB7 ${h}\xA0${l}`:e.state_extract_only;return{label:m,tooltip:d,tone:"warn",icon:"mdi:home-export-outline"}}case"stopped":return{label:r.mode_off,tooltip:e.state_stopped,tone:"neutral",icon:"mdi:fan-off"};case"unavailable":return n?{label:r.gateway_offline,tone:"neutral",icon:"mdi:lan-disconnect"}:o?{label:r.initializing,tone:"neutral",icon:"mdi:progress-clock"}:{label:r.unavailable,tone:"error",icon:"mdi:lan-disconnect"}}}function Se(t){return typeof t!="number"||!Number.isFinite(t)?"idle":Math.round(t)>=60?"good":"low"}function Ae(t,e){let{supply:r}=L(t);if(r===null||r<=0)return null;let a=V(t.supply_air_temperature),i=V(e);return a===null||i===null?null:Re(a-i)}function He(t){return Ae(t,t.outdoor_air_temperature)}function Fe(t){return Ae(t,t.extract_air_temperature)}function Le(t){if(!X(t))return null;let e=C(t.absolute_humidity_supply_air),r=C(t.absolute_humidity_extract_air);return e===null||r===null?null:Re(e-r)}function Ke(t){if(!X(t))return t.gateway_connected===!1||t.initializing===!0?"grey":"red";if(t.frost_protection_active===!0)return"blue";let e=O(t);return e==="stopped"||e==="unavailable"?"grey":e==="supply_only"||e==="extract_only"?"blue":"green"}function ze(t){let e=Ke(t);return e==="red"?"error":e==="blue"?"info":e==="grey"?"off":"ok"}function Ie(t,e,r,a=!0,i=!1,n=!1){if(!a)return i?e.status_gateway_offline:n?r.initializing_detail:e.status_unavailable;switch(t){case"ok":return e.status_ok;case"fans_stopped":return e.status_fans_stopped;case"temperature_spread_too_small":return r.hrv_spread_small;default:return e.status_missing}}function Ee(t,e,r=!0){return r&&t==="temperature_spread_too_small"?e.core_sub_spread_small:""}function Z(t,e,r="\xB0C"){return te(t,1,e,r)}function Me(t,e,r){return typeof t!="number"||!Number.isFinite(t)?"":t<=-.05?R(e.dehumidify_drier,{delta:T(Math.abs(t),1,r)}):t>=.05?R(e.dehumidify_moister,{delta:T(Math.abs(t),1,r)}):e.dehumidify_equal}function Oe(t,e,r,a="\xB0C"){let i=o=>z(o,1,r,a),n=H(t.heat_recovery_efficiency,0,r);return R(e.aria_schematic,{outdoor:i(t.outdoor_air_temperature),supply:i(t.supply_air_temperature),extract:i(t.extract_air_temperature),exhaust:i(t.exhaust_temperature),hrv:n})}var Ue=["M 4 19 C 38 22.5, 75 31.5, 91.5 41.0","M 4 39 C 38 39.5, 72.5 38.0, 88.0 47.0","M 4 59 C 40 53.0, 71.0 45.2, 84.5 53.0"],We=["M 175.5 89.0 C 189.0 96.8, 220 93.0, 256 87","M 172.0 95.0 C 187.5 104.0, 222 106.5, 256 107","M 168.5 101.0 C 185.0 110.5, 222 123.0, 256 127"],je=["M 256 19 C 222 22.5, 185 31.5, 168.5 41.0","M 256 39 C 222 39.5, 187.5 38.0, 172.0 47.0","M 256 59 C 220 53.0, 189.0 45.2, 175.5 53.0"],Ye=["M 84.5 89.0 C 71.0 96.8, 40 93.0, 4 87","M 88.0 95.0 C 72.5 104.0, 38 106.5, 4 107","M 91.5 101.0 C 75.0 110.5, 38 123.0, 4 127"],P={tl:{x1:82.4,y1:56.6,x2:93.6,y2:37.4},tr:{x1:177.6,y1:56.6,x2:166.4,y2:37.4},bl:{x1:82.4,y1:85.4,x2:93.6,y2:104.6},br:{x1:177.6,y1:85.4,x2:166.4,y2:104.6}},qe=[I(M,1350,0),I(M,1350,-240),I(M,1350,-480)],Pe=0;function De(){return Pe+=1,Pe}function Be(t,e,r){let a=new Set;if(t)for(let i of t.querySelectorAll(".mv-hrv-stream-flow[data-mv-flow-stream]")){let n=i.dataset.mvFlowStream,o=Number(i.dataset.mvFlowStrand??"0"),s=Number.isInteger(o)&&o>=0&&o<3?o:0,l=n==="supply"?r.supplyRate:n==="extract"?r.extractRate:0;if(a.add(i),e.sync(i,l,qe[s]),typeof i.getAnimations=="function")for(let c of i.getAnimations())c.finished?.catch?.(()=>{})}e.prune(a)}function J(t){return Number.isFinite(t)&&t>0?Math.min(1,t):0}function D(t){let e=t.stream==="supply"?"is-supply":"is-extract",r=t.active?J(t.ratio):0,a=(.45+r*.55).toFixed(2),i=(.48+r*.52).toFixed(2);return $`
    <g class="mv-hrv-stream-group ${t.colorClass}${t.active?"":" is-idle"}">
      ${t.active?$`
              <g class="mv-hrv-ribbon" filter=${t.blurUrl} opacity=${a}>
                ${t.paths.map((n,o)=>$`
                    <path
                      d=${n}
                      stroke-width=${o===1?5.6:4.6}
                      opacity=${o===1?"0.28":"0.20"}
                    />
                  `)}
              </g>
            `:f}
      ${t.paths.map((n,o)=>$`
          <path
            class="mv-hrv-track"
            d=${n}
            stroke-width=${o===1?1.3:1.1}
            opacity=${o===1?"0.30":"0.24"}
          />
        `)}
      ${t.active?t.paths.map((n,o)=>{let s=(o===1?2.1+r*.65:1.65+r*.5).toFixed(2);return $`
                <path
                  class="mv-hrv-stream-flow ${e}"
                  data-mv-flow-stream=${t.stream}
                  data-mv-flow-strand=${String(o)}
                  d=${n}
                  opacity=${i}
                  stroke-width=${s}
                  stroke-dasharray=${o===1?"34 34":"28 40"}
                />
              `}):f}
    </g>
  `}function B(t){let{slot:e,colorClass:r,active:a}=t;return $`
    <line
      class="mv-hrv-slot-recess"
      x1=${e.x1}
      y1=${e.y1}
      x2=${e.x2}
      y2=${e.y2}
    />
    <line
      class="mv-hrv-slot-accent ${r}${a?"":" is-idle"}"
      x1=${e.x1}
      y1=${e.y1}
      x2=${e.x2}
      y2=${e.y2}
    />
  `}function Ne(t){let{uid:e}=t,r=t.supplyActive?J(t.supplyRatio):0,a=t.extractActive?J(t.extractRatio):0,i=(.22+r*.45).toFixed(2),n=(.22+a*.45).toFixed(2),o=`mv-hrv-shadow-${e}`,s=`mv-hrv-fill-${e}`,l=`mv-hrv-wl-${e}`,c=`mv-hrv-wf-${e}`,h=`mv-hrv-wr-${e}`,p=`mv-hrv-gl-tl-${e}`,m=`mv-hrv-gl-tr-${e}`,d=`mv-hrv-gl-bl-${e}`,u=`mv-hrv-gl-br-${e}`,_=`mv-hrv-fade-g-${e}`,y=`mv-hrv-fade-${e}`,g=`mv-hrv-blur-${e}`,b=`url(#${g})`,w=["mv-hrv-svg",t.dark?"is-dark":"",t.paused?"is-paused":""].filter(Boolean).join(" ");return v`
    <svg
      class=${w}
      width="260"
      height="156"
      viewBox="0 0 260 156"
      direction="ltr"
      role="img"
      aria-label=${t.ariaLabel}
    >
      <defs>
        <radialGradient id=${o} cx="50%" cy="50%" r="50%">
          <stop class="mv-hrv-stop-shadow" offset="0%" />
          <stop class="mv-hrv-stop-shadow" offset="100%" stop-opacity="0" />
        </radialGradient>

        <linearGradient id=${s} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop class="mv-hrv-stop-roof-a" offset="0%" />
          <stop class="mv-hrv-stop-roof-b" offset="100%" />
        </linearGradient>
        <linearGradient id=${l} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop class="mv-hrv-stop-wl-a" offset="0%" />
          <stop class="mv-hrv-stop-wl-b" offset="100%" />
        </linearGradient>
        <linearGradient id=${c} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop class="mv-hrv-stop-wf-a" offset="0%" />
          <stop class="mv-hrv-stop-wf-b" offset="100%" />
        </linearGradient>
        <linearGradient id=${h} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop class="mv-hrv-stop-wr-a" offset="0%" />
          <stop class="mv-hrv-stop-wr-b" offset="100%" />
        </linearGradient>

        <radialGradient id=${p} cx="50%" cy="50%" r="50%">
          <stop class="mv-hrv-stop-outdoor" offset="0%" stop-opacity="0.34" />
          <stop class="mv-hrv-stop-outdoor" offset="55%" stop-opacity="0.10" />
          <stop class="mv-hrv-stop-outdoor" offset="100%" stop-opacity="0" />
        </radialGradient>
        <radialGradient id=${m} cx="50%" cy="50%" r="50%">
          <stop class="mv-hrv-stop-extract" offset="0%" stop-opacity="0.34" />
          <stop class="mv-hrv-stop-extract" offset="55%" stop-opacity="0.10" />
          <stop class="mv-hrv-stop-extract" offset="100%" stop-opacity="0" />
        </radialGradient>
        <radialGradient id=${d} cx="50%" cy="50%" r="50%">
          <stop class="mv-hrv-stop-exhaust" offset="0%" stop-opacity="0.28" />
          <stop class="mv-hrv-stop-exhaust" offset="55%" stop-opacity="0.08" />
          <stop class="mv-hrv-stop-exhaust" offset="100%" stop-opacity="0" />
        </radialGradient>
        <radialGradient id=${u} cx="50%" cy="50%" r="50%">
          <stop class="mv-hrv-stop-supply" offset="0%" stop-opacity="0.34" />
          <stop class="mv-hrv-stop-supply" offset="55%" stop-opacity="0.10" />
          <stop class="mv-hrv-stop-supply" offset="100%" stop-opacity="0" />
        </radialGradient>

        <linearGradient id=${_} x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#ffffff" stop-opacity="0" />
          <stop offset="8%" stop-color="#ffffff" stop-opacity="0" />
          <stop offset="16%" stop-color="#ffffff" stop-opacity="0.14" />
          <stop offset="24%" stop-color="#ffffff" stop-opacity="0.56" />
          <stop offset="32%" stop-color="#ffffff" stop-opacity="1" />
          <stop offset="68%" stop-color="#ffffff" stop-opacity="1" />
          <stop offset="76%" stop-color="#ffffff" stop-opacity="0.56" />
          <stop offset="84%" stop-color="#ffffff" stop-opacity="0.14" />
          <stop offset="92%" stop-color="#ffffff" stop-opacity="0" />
          <stop offset="100%" stop-color="#ffffff" stop-opacity="0" />
        </linearGradient>
        <mask id=${y} maskUnits="userSpaceOnUse" x="0" y="0" width="260" height="156">
          <rect x="0" y="0" width="260" height="156" fill=${`url(#${_})`} />
        </mask>
        <filter id=${g} x="-12%" y="-30%" width="124%" height="160%">
          <feGaussianBlur stdDeviation="2.5" />
        </filter>
      </defs>

      <g aria-hidden="true">
        <!-- Elliptical Ground Shadow & Soft Ambient Port Glows -->
        <ellipse cx="130" cy="133" rx="56" ry="10" fill=${`url(#${o})`} />
        <ellipse
          class="mv-hrv-amb-glow"
          cx="86"
          cy="48"
          rx="22"
          ry="18"
          fill=${`url(#${p})`}
          opacity=${t.supplyActive?i:"0"}
        />
        <ellipse
          class="mv-hrv-amb-glow"
          cx="174"
          cy="95"
          rx="22"
          ry="18"
          fill=${`url(#${u})`}
          opacity=${t.supplyActive?i:"0"}
        />
        <ellipse
          class="mv-hrv-amb-glow"
          cx="174"
          cy="48"
          rx="22"
          ry="18"
          fill=${`url(#${m})`}
          opacity=${t.extractActive?n:"0"}
        />
        <ellipse
          class="mv-hrv-amb-glow"
          cx="86"
          cy="95"
          rx="22"
          ry="18"
          fill=${`url(#${d})`}
          opacity=${t.extractActive?n:"0"}
        />

        <!-- Smooth 2.5D Extruded Base Facets (Left / Front / Right) -->
        <polygon
          class="mv-hrv-hex-side"
          points="74,71 102,119 102,126 74,78"
          fill=${`url(#${l})`}
        />
        <polygon
          class="mv-hrv-hex-side"
          points="102,119 158,119 158,126 102,126"
          fill=${`url(#${c})`}
        />
        <polygon
          class="mv-hrv-hex-side"
          points="158,119 186,71 186,78 158,126"
          fill=${`url(#${h})`}
        />

        <!-- Calm Glass-Slate Hexagon Face, Outer Edge & Crisp Upper Light Rim -->
        <polygon
          class="mv-hrv-box"
          points="102,23 158,23 186,71 158,119 102,119 74,71"
          fill=${`url(#${s})`}
        />
        <polygon
          class="mv-hrv-hex-edge"
          points="102,23 158,23 186,71 158,119 102,119 74,71"
        />
        <polyline class="mv-hrv-hex-hi" points="74,71 102,23 158,23 186,71" />

        <!-- Four 3-Strand Glowing Laminar Airflow Streams -->
        <g mask=${`url(#${y})`} fill="none" stroke-linecap="round">
          ${D({colorClass:"is-outdoor",stream:"supply",paths:Ue,blurUrl:b,active:t.supplyActive,ratio:t.supplyRatio})}
          ${D({colorClass:"is-supply",stream:"supply",paths:We,blurUrl:b,active:t.supplyActive,ratio:t.supplyRatio})}
          ${D({colorClass:"is-extract",stream:"extract",paths:je,blurUrl:b,active:t.extractActive,ratio:t.extractRatio})}
          ${D({colorClass:"is-exhaust",stream:"extract",paths:Ye,blurUrl:b,active:t.extractActive,ratio:t.extractRatio})}
        </g>

        <!-- Flush Illuminated Edge Slots Integrated Into the 4 Diagonal Hexagon Edges -->
        ${B({slot:P.tl,colorClass:"is-outdoor",active:t.supplyActive})}
        ${B({slot:P.tr,colorClass:"is-extract",active:t.extractActive})}
        ${B({slot:P.bl,colorClass:"is-exhaust",active:t.extractActive})}
        ${B({slot:P.br,colorClass:"is-supply",active:t.supplyActive})}
      </g>
    </svg>
  `}var Ge=ie`
  :host {
    /* Light theme 2.5D Iso Glass-Slate Core palette matching the house stage */
    --mv-hrv-outdoor: #0d9488;
    --mv-hrv-exhaust: #64748b;
    --mv-hrv-extract: #d9480f;
    --mv-hrv-supply: #0284c7;

    --mv-hex-roof-a: #e7edf5;
    --mv-hex-roof-b: #d5dfe9;
    --mv-hex-wl-a: #dce4ee;
    --mv-hex-wl-b: #cbd5e1;
    --mv-hex-wf-a: #cbd5e1;
    --mv-hex-wf-b: #b8c5d6;
    --mv-hex-wr-a: #c3cfe0;
    --mv-hex-wr-b: #aebdcc;
    --mv-hex-edge: rgba(15, 23, 42, 0.24);
    --mv-hex-highlight: rgba(15, 23, 42, 0.56);
    --mv-hex-shadow: rgba(15, 23, 42, 0.16);
    --mv-hrv-vent-recess: var(--mv-surface-card);

    --mv-hrv-pill-bg: var(--mv-surface-card);
    --mv-hrv-pill-tint: color-mix(in srgb, var(--mv-recovery-color) 5%, transparent);
    --mv-hrv-ring-track: rgba(15, 23, 42, 0.14);
    --mv-hrv-ring-good: #16a34a;
    --mv-hrv-ring-good-glow: rgba(22, 163, 74, 0.28);
    --mv-hrv-ring-low: #d9480f;
    --mv-hrv-ring-low-glow: rgba(217, 72, 15, 0.28);
    --mv-hrv-pill-shadow: 0 3px 12px rgba(15, 23, 42, 0.12);
    --mv-hrv-svg-scale: 1;
  }

  ha-card.is-dark {
    --mv-hrv-outdoor: #2dd4bf;
    --mv-hrv-exhaust: #94a3b8;
    --mv-hrv-extract: #fb923c;
    --mv-hrv-supply: #38bdf8;

    --mv-hex-roof-a: #363e4a;
    --mv-hex-roof-b: #242a33;
    --mv-hex-wl-a: #2a313c;
    --mv-hex-wl-b: #1e232b;
    --mv-hex-wf-a: #222831;
    --mv-hex-wf-b: #171b22;
    --mv-hex-wr-a: #1d222a;
    --mv-hex-wr-b: #14181e;
    --mv-hex-edge: rgba(255, 255, 255, 0.25);
    --mv-hex-highlight: rgba(255, 255, 255, 0.62);
    --mv-hex-shadow: rgba(0, 0, 0, 0.56);
    --mv-hrv-vent-recess: #111418;

    --mv-hrv-pill-bg: #161b1e;
    --mv-hrv-pill-tint: rgba(74, 222, 128, 0.05);
    --mv-hrv-ring-track: rgba(255, 255, 255, 0.14);
    --mv-hrv-ring-good: #4ade80;
    --mv-hrv-ring-good-glow: rgba(74, 222, 128, 0.42);
    --mv-hrv-ring-low: #fb923c;
    --mv-hrv-ring-low-glow: rgba(251, 146, 60, 0.42);
    --mv-hrv-pill-shadow: 0 4px 16px rgba(0, 0, 0, 0.5);
  }

  /* Keep HRV card headers strictly single-line so multi-column Climate rows stay aligned. */
  .mv-card-header,
  .mv-card-header-start {
    flex-wrap: nowrap;
  }

  .mv-card-title {
    display: block;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mv-hrv-header-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: nowrap;
    gap: 6px;
    max-width: 100%;
    flex-shrink: 0;
  }

  .mv-hrv-status-pill {
    border: 1px solid var(--mv-divider);
  }

  .mv-hrv-status-pill.is-ok {
    border-color: color-mix(in srgb, var(--mv-recovery-accent) 48%, transparent);
  }

  .mv-hrv-status-pill.is-warn {
    border-color: color-mix(in srgb, var(--mv-extract-accent) 48%, transparent);
  }

  .mv-hrv-status-pill.is-info {
    border-color: color-mix(in srgb, var(--mv-supply-accent) 48%, transparent);
  }

  .mv-hrv-chart-btn,
  .mv-hrv-nav-btn {
    width: 28px;
    height: 28px;
    --mdc-icon-size: 16px;
  }

  @media (pointer: coarse) {
    .mv-hrv-chart-btn,
    .mv-hrv-nav-btn {
      width: 36px;
      height: 36px;
    }
  }

  .mv-hrv-body {
    display: flex;
    flex-direction: column;
    gap: var(--mv-stack-gap, 12px);
  }

  /* ── Main Schematic Stage (Zone Row + Fixed 156px Aligned Flow Stage) ──── */
  .mv-hrv-schematic {
    container-type: inline-size;
    container-name: mv-hrv-schematic;
    /* Shared icon-column width & gap keep Außen/Raum labels pixel-aligned with the stream metrics below. */
    --mv-hrv-col-icon: 24px;
    --mv-hrv-col-gap: 9px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    width: 100%;
    max-width: 520px;
    margin-inline: auto;
    min-width: 0;
  }

  .mv-hrv-zone-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
    align-items: center;
    gap: 8px;
    /* Reserve exact tooltip row height so showing/hiding the HRV status tooltip causes 0px CLS. */
    min-height: 24px;
    padding: 0;
  }

  .mv-hrv-zone-status {
    grid-column: 2;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-width: 0;
  }

  .mv-hrv-side-label {
    display: inline-flex;
    align-items: center;
    gap: var(--mv-hrv-col-gap);
    min-width: 0;
    font-size: var(--mv-font-m);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    --mdc-icon-size: 20px;
  }

  .mv-hrv-side-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mv-hrv-col-icon);
    height: var(--mv-hrv-col-icon);
    flex-shrink: 0;
  }

  .mv-hrv-side-icon ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 20px);
    height: var(--mdc-icon-size, 20px);
    line-height: 1;
  }

  .mv-hrv-side-outside {
    grid-column: 1;
    justify-self: start;
  }

  .mv-hrv-side-room {
    grid-column: 3;
    justify-self: end;
    text-align: end;
  }

  .mv-hrv-stage {
    position: relative;
    height: 156px;
    width: 100%;
    min-width: 0;
  }

  /* Centered 260x156 SVG + Core Badge Wrapper */
  .mv-hrv-core {
    position: absolute;
    left: 50%;
    top: 0;
    transform: translateX(-50%);
    width: 260px;
    height: 156px;
    display: flex;
    align-items: center;
    justify-content: center;
    pointer-events: none;
    z-index: 2;
  }

  .mv-hrv-svg {
    display: block;
    width: 260px;
    height: 156px;
    overflow: visible;
    transform: scale(var(--mv-hrv-svg-scale, 1));
    transform-origin: center 74px;
  }

  /* Mirror flow paths horizontally in RTL while keeping the HTML core badge upright. */
  :host(:dir(rtl)) .mv-hrv-svg {
    transform: scaleX(-1) scale(var(--mv-hrv-svg-scale, 1));
  }

  /* Resolve gradient stops via CSS for WebKit/WKWebView parity. */
  .mv-hrv-stop-shadow {
    stop-color: var(--mv-hex-shadow);
  }

  .mv-hrv-stop-roof-a {
    stop-color: var(--mv-hex-roof-a);
  }

  .mv-hrv-stop-roof-b {
    stop-color: var(--mv-hex-roof-b);
  }

  .mv-hrv-stop-wl-a {
    stop-color: var(--mv-hex-wl-a);
  }

  .mv-hrv-stop-wl-b {
    stop-color: var(--mv-hex-wl-b);
  }

  .mv-hrv-stop-wf-a {
    stop-color: var(--mv-hex-wf-a);
  }

  .mv-hrv-stop-wf-b {
    stop-color: var(--mv-hex-wf-b);
  }

  .mv-hrv-stop-wr-a {
    stop-color: var(--mv-hex-wr-a);
  }

  .mv-hrv-stop-wr-b {
    stop-color: var(--mv-hex-wr-b);
  }

  .mv-hrv-stop-outdoor {
    stop-color: var(--mv-hrv-outdoor);
  }

  .mv-hrv-stop-extract {
    stop-color: var(--mv-hrv-extract);
  }

  .mv-hrv-stop-exhaust {
    stop-color: var(--mv-hrv-exhaust);
  }

  .mv-hrv-stop-supply {
    stop-color: var(--mv-hrv-supply);
  }

  .mv-hrv-box {
    stroke: none;
    fill-opacity: 0.86;
  }

  .mv-hrv-hex-side {
    stroke: var(--mv-hex-edge);
    stroke-width: 1.1;
    stroke-linejoin: round;
  }

  .mv-hrv-hex-edge {
    fill: none;
    stroke: var(--mv-hex-edge);
    stroke-width: 1.2;
    stroke-linejoin: round;
  }

  .mv-hrv-hex-hi {
    fill: none;
    stroke: var(--mv-hex-highlight);
    stroke-width: 1.45;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .mv-hrv-amb-glow,
  .mv-hrv-ribbon,
  .mv-hrv-stream-group {
    transition: opacity 0.7s var(--mv-ease-standard);
  }

  .mv-hrv-slot-recess {
    stroke: var(--mv-hrv-vent-recess);
    stroke-width: 3.4;
    stroke-linecap: round;
  }

  .mv-hrv-slot-accent {
    stroke-width: 1.75;
    stroke-linecap: round;
    transition: stroke 0.5s var(--mv-ease-standard);
  }

  .mv-hrv-slot-accent.is-outdoor {
    stroke: var(--mv-hrv-outdoor);
  }

  .mv-hrv-slot-accent.is-supply {
    stroke: var(--mv-hrv-supply);
  }

  .mv-hrv-slot-accent.is-extract {
    stroke: var(--mv-hrv-extract);
  }

  .mv-hrv-slot-accent.is-exhaust {
    stroke: var(--mv-hrv-exhaust);
  }

  .mv-hrv-slot-accent.is-idle {
    stroke: var(--mv-hex-edge);
  }

  .mv-hrv-stream-group.is-outdoor {
    stroke: var(--mv-hrv-outdoor);
  }

  .mv-hrv-stream-group.is-supply {
    stroke: var(--mv-hrv-supply);
  }

  .mv-hrv-stream-group.is-extract {
    stroke: var(--mv-hrv-extract);
  }

  .mv-hrv-stream-group.is-exhaust {
    stroke: var(--mv-hrv-exhaust);
  }

  .mv-hrv-stream-group.is-idle {
    opacity: 0;
  }

  .mv-hrv-ribbon path,
  .mv-hrv-track,
  .mv-hrv-stream-flow {
    fill: none;
    stroke-linecap: round;
  }

  .mv-hrv-stream-flow {
    transition:
      opacity 0.7s var(--mv-ease-standard),
      stroke-width 0.7s var(--mv-ease-standard);
  }

  /* Center HRV Dial: circular Apple-Fitness-style efficiency ring centered on top hexagon face (130, 71) */
  .mv-hrv-core-badge {
    box-sizing: border-box;
    position: absolute;
    left: 50%;
    top: 71px;
    transform: translate(-50%, -50%);
    pointer-events: auto;
    z-index: 6;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 66px;
    height: 66px;
    border-radius: 50%;
    background: linear-gradient(180deg, var(--mv-hrv-pill-tint), transparent), var(--mv-hrv-pill-bg);
    box-shadow: var(--mv-hrv-pill-shadow);
    font-variant-numeric: tabular-nums;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-hrv-core-badge.is-idle {
    background: var(--mv-hrv-pill-bg);
  }

  .mv-hrv-core-badge:has(button.mv-hrv-core-btn:hover:not(:disabled)) {
    filter: brightness(1.06);
  }

  .mv-hrv-ring-svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    overflow: visible;
    pointer-events: none;
  }

  .mv-hrv-ring-track {
    fill: none;
    stroke: var(--mv-hrv-ring-track);
    stroke-width: 3.5;
  }

  .mv-hrv-ring-arc {
    fill: none;
    stroke-width: 3.5;
    stroke-linecap: round;
    transition:
      stroke-dashoffset 0.5s var(--mv-ease-standard),
      stroke var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-hrv-ring-arc.is-good {
    stroke: var(--mv-hrv-ring-good);
    filter: drop-shadow(0 0 3px var(--mv-hrv-ring-good-glow));
  }

  .mv-hrv-ring-arc.is-low {
    stroke: var(--mv-hrv-ring-low);
    filter: drop-shadow(0 0 3px var(--mv-hrv-ring-low-glow));
  }

  .mv-hrv-core-btn {
    appearance: none;
    box-sizing: border-box;
    position: relative;
    z-index: 1;
    display: inline-flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 1px;
    width: 100%;
    height: 100%;
    margin: 0;
    padding: 0;
    border-radius: 50%;
    border: none;
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    line-height: 1.05;
  }

  button.mv-hrv-core-btn {
    cursor: pointer;
  }

  button.mv-hrv-core-btn:disabled {
    cursor: default;
  }

  .mv-hrv-core-label {
    font-size: var(--mv-font-s);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--mv-subtle-muted);
    line-height: 1.05;
  }

  .mv-hrv-core-val {
    font-size: 1rem;
    font-weight: 700;
    color: var(--primary-text-color, #212121);
    line-height: 1.1;
  }

  .mv-hrv-core-sub {
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    line-height: 1.15;
    white-space: nowrap;
  }

  .mv-hrv-core-tip {
    flex-shrink: 0;
  }

  .mv-hrv-core-tip[data-open] {
    z-index: 50;
  }

  /* 4 Borderless Outer Metric Blocks — Positioned Dead-Center at y = 42px & y = 106px */
  .mv-hrv-node {
    appearance: none;
    box-sizing: border-box;
    position: absolute;
    z-index: 8;
    transform: translateY(-50%);
    display: flex;
    align-items: center;
    gap: var(--mv-hrv-col-gap);
    margin: 0 -6px;
    padding: 4px 6px;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    text-align: start;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-hrv-node-outdoor {
    top: 42px;
    inset-inline-start: 0;
    --mv-hrv-node-icon-color: var(--mv-hrv-outdoor);
  }

  .mv-hrv-node-exhaust {
    top: 106px;
    inset-inline-start: 0;
    --mv-hrv-node-icon-color: var(--mv-hrv-exhaust);
  }

  .mv-hrv-node-extract {
    top: 42px;
    inset-inline-end: 0;
    text-align: end;
    --mv-hrv-node-icon-color: var(--mv-hrv-extract);
  }

  .mv-hrv-node-supply {
    top: 106px;
    inset-inline-end: 0;
    text-align: end;
    --mv-hrv-node-icon-color: var(--mv-hrv-supply);
  }

  button.mv-hrv-node {
    cursor: pointer;
  }

  button.mv-hrv-node:hover:not(:disabled) {
    background: var(--mv-state-hover);
  }

  .mv-hrv-node-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mv-hrv-col-icon);
    height: var(--mv-hrv-col-icon);
    --mdc-icon-size: var(--mv-hrv-col-icon);
    flex-shrink: 0;
    color: var(--mv-hrv-node-icon-color);
  }

  .mv-hrv-node-icon ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    line-height: 1;
  }

  .mv-hrv-node.is-idle .mv-hrv-node-icon {
    color: var(--mv-subtle-muted);
  }

  /* Mirror directional airflow icons in RTL. */
  :host(:dir(rtl)) .mv-hrv-node-outdoor .mv-hrv-node-icon ha-icon,
  :host(:dir(rtl)) .mv-hrv-node-exhaust .mv-hrv-node-icon ha-icon,
  :host(:dir(rtl)) .mv-hrv-node-supply .mv-hrv-node-icon ha-icon,
  :host(:dir(rtl))
    ha-icon:is([icon="mdi:home-import-outline"], [icon="mdi:home-export-outline"]) {
    transform: scaleX(-1);
  }

  .mv-hrv-node-stack {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
    line-height: 1.1;
    font-variant-numeric: tabular-nums;
  }

  .mv-hrv-node-temp {
    font-size: 1.1875rem;
    font-weight: 700;
    letter-spacing: -0.02em;
    color: var(--primary-text-color, #212121);
    white-space: nowrap;
  }

  .mv-hrv-node-sub {
    font-size: var(--mv-font-s);
    font-weight: 500;
    color: var(--mv-subtle-muted);
    white-space: nowrap;
  }

  /* ── Footer KPI Tiles (Borderless Material 3 Tonal Surfaces) ───────────── */
  .mv-hrv-kpis {
    --mv-kpi-cols: 2;
  }

  .mv-hrv-kpis .mv-kpi-val {
    white-space: nowrap;
  }

  .mv-hrv-kpi-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 5px;
    width: 100%;
    min-height: 18px;
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    --mdc-icon-size: 15px;
  }

  .mv-hrv-kpi-head-main {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
  }

  .mv-hrv-kpi-head-main > span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mv-hrv-kpi-head-main ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: var(--mdc-icon-size, 15px);
    height: var(--mdc-icon-size, 15px);
    line-height: 1;
    flex-shrink: 0;
  }

  /* Non-overlapping flex sibling wrapper so <mv-tooltip> sits cleanly beside the KPI button. */
  .mv-hrv-kpi-tile-wrap {
    position: relative;
    display: flex;
    flex-direction: row;
    align-items: stretch;
    min-width: 0;
    border-radius: var(--mv-radius-m);
    background: var(--mv-surface-tonal);
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-hrv-kpi-tile-wrap.is-dehum-yes {
    background: var(--mv-surface-tonal);
  }

  .mv-hrv-kpi-tile-wrap.is-dehum-yes .mv-hrv-kpi-head-main ha-icon {
    color: var(--mv-recovery-accent);
  }

  .mv-hrv-kpi-tile-wrap:has(> button.mv-kpi-tile:hover:not(:disabled)),
  .mv-hrv-kpi-tile-wrap.is-dehum-yes:has(> button.mv-kpi-tile:hover:not(:disabled)) {
    background: var(--mv-surface-tonal-hover);
  }

  .mv-hrv-kpi-tile-wrap > .mv-kpi-tile {
    flex: 1 1 auto;
    min-width: 0;
    background: transparent;
  }

  .mv-hrv-kpi-tile-wrap > button.mv-kpi-tile:hover:not(:disabled) {
    background: transparent;
  }

  .mv-hrv-kpi-tile-wrap > .mv-kpi-tile.has-tip .mv-hrv-kpi-head {
    box-sizing: border-box;
    padding-inline-end: 26px;
  }

  .mv-hrv-kpi-tip {
    position: absolute;
    top: 7px;
    inset-inline-end: 9px;
    z-index: 2;
  }

  /* Preserve <mv-tooltip>'s open elevation above outer shadow-tree z-index. */
  .mv-hrv-kpi-tip[data-open] {
    z-index: 50;
  }

  .mv-hrv-kpi-sub {
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .mv-hrv-kpi-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 2px 6px;
    width: 100%;
  }

  /* ── Responsive Scaling & Wide 2-Column Split ──────────────────────────── */
  @container mv-hrv-schematic (max-width: 400px) {
    .mv-hrv-zone-row,
    .mv-hrv-stage {
      --mv-hrv-col-icon: 21px;
      --mv-hrv-col-gap: 6px;
    }

    .mv-hrv-side-label {
      --mdc-icon-size: 18px;
    }

    .mv-hrv-node-temp {
      font-size: 1rem;
    }

    .mv-hrv-core {
      --mv-hrv-svg-scale: 0.9;
    }
  }

  @container mv-hrv-schematic (max-width: 350px) {
    .mv-hrv-zone-row,
    .mv-hrv-stage {
      --mv-hrv-col-icon: 19px;
      --mv-hrv-col-gap: 5px;
    }

    .mv-hrv-side-label {
      font-size: var(--mv-font-s);
      --mdc-icon-size: 17px;
    }

    .mv-hrv-node-temp {
      font-size: 0.9375rem;
    }

    .mv-hrv-core {
      --mv-hrv-svg-scale: 0.8;
    }

    .mv-hrv-core-badge {
      width: 58px;
      height: 58px;
    }

    .mv-hrv-core-val {
      font-size: 0.9375rem;
    }
  }

  @container mv-hrv-schematic (max-width: 315px) {
    .mv-hrv-core {
      --mv-hrv-svg-scale: 0.74;
    }
  }

  @container (min-width: 820px) {
    .mv-hrv-body {
      display: grid;
      grid-template-columns: minmax(0, 1.85fr) minmax(240px, 1fr);
      gap: 20px;
      align-items: center;
    }

    .mv-hrv-kpis {
      --mv-kpi-cols: 1;
      padding-inline-start: 20px;
      border-inline-start: 1px solid var(--mv-divider);
      align-content: stretch;
    }

    .mv-hrv-kpis .mv-kpi-tile {
      justify-content: center;
    }
  }

  @container (min-width: 1280px) {
    .mv-hrv-kpis:has(> :nth-child(3)) {
      --mv-kpi-cols: 2;
    }
  }

  @container (max-width: 360px) {
    .mv-hrv-kpis {
      --mv-kpi-cols: 1;
    }
  }

  @media (forced-colors: active) {
    .mv-hrv-core-badge,
    .mv-hrv-kpis > .mv-kpi-tile,
    .mv-hrv-kpi-tile-wrap {
      border: 1px solid CanvasText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-hrv-node,
    .mv-hrv-core-badge,
    .mv-hrv-ring-arc,
    .mv-hrv-amb-glow,
    .mv-hrv-slot-accent,
    .mv-hrv-ribbon,
    .mv-hrv-stream-group,
    .mv-hrv-stream-flow,
    .mv-hrv-kpi-tile-wrap {
      transition: none;
    }
  }
`;var Xe=["connectivity","data_health","outdoor_air_temperature","supply_air_temperature","extract_air_temperature","exhaust_temperature","supply_air_flow","extract_air_flow","supply_level","extract_level","humidity_supply_air","humidity_extract_air","absolute_humidity_supply_air","absolute_humidity_extract_air","dehumidification_possible","frost_protection_active","heat_recovery_efficiency","heat_recovery_power","heat_recovery_energy","heat_loss_power","heat_loss_energy"],Ve=class extends be{static{this._meta=oe("meltem-heat-recovery-card")}static{this.styles=[ae,se,ne,le,ce,ve,Ge]}constructor(){super({subscribeType:U.subscribeRoomOverview,fallbackType:U.roomOverview,initialConfig:{}}),this._svgUid=De(),this._animVis=new me(this),this._flowAnim=new de(this)}updated(e){super.updated(e),this._syncFlowAnimations()}_syncFlowAnimations(){this._flowAnim.setPaused(this._animVis.paused);let e=this._widget.data,r=this.shadowRoot;if(!e?.found||!e.supports_hrv||!r){this._flowAnim.prune(new Set);return}let{supply:a,extract:i}=L(e);Be(r,this._flowAnim,{supplyRate:A(a,e.max_airflow),extractRate:A(i,e.max_airflow)})}_normalizeConfig(e){return{type:Y(e.type),unit:W(e.unit),entity:W(e.entity),language:Y(e.language),show_header:F(e.show_header),show_unit_badge:F(e.show_unit_badge),room_navigation_enabled:F(e.room_navigation_enabled),chart_sync_enabled:F(e.chart_sync_enabled)}}_configResetAction(e,r,a){return r.unit!==e.unit||r.entity!==e.entity?"clear":a?super._configResetAction(e,r,a):"refetch"}_wsParams(){let e=super._wsParams();return this._config.unit&&(e.unit=this._config.unit),this._config.entity&&(e.entity_id=this._config.entity),e}_watchKey(){let e=this._widget.data;return!e?.found||!e.entities?"":ue(this._widget.hass?.states,Xe.map(r=>K(e.entities,r)))}_resolveTempUnit(e){let r=this._widget.hass?.states,a=[x(e.extract_air_temperature),x(e.supply_air_temperature),x(e.outdoor_air_temperature),x(e.exhaust_temperature)],i=a.find(n=>!!(n&&K(r,n)?.attributes?.unit_of_measurement))??a.find(n=>!!n);return ee(this._widget.hass,i)}_focusClimateChart(e){(this.ownerDocument?.defaultView??(typeof window<"u"?window:null))?.dispatchEvent(new CustomEvent(re,{detail:{unitKey:e,scroll:!0}}))}_renderHeader(e){let{data:r,badgeTone:a,showUnitBadge:i,flowBadge:n,common:o,labels:s}=e,l=(r.name??"").trim(),c=(r.unit_key??"").trim(),h=i&&!!l,p=h&&ye(r.navigation_path,this._config.room_navigation_enabled)?r.navigation_path:null,m=this._config.chart_sync_enabled===!0&&!!c,d=p?R(o.open_room,{unit:l}):"",u=p?v`
          <button
            type="button"
            class="mv-icon-btn mv-hrv-nav-btn"
            aria-label=${d}
            title=${d}
            @click=${()=>fe(p,{host:this})}
          >
            <ha-icon icon="mdi:chevron-right" aria-hidden="true"></ha-icon>
          </button>
        `:f,_=m?R(s.show_in_chart,{unit:l||c}):"";return we({icon:"mdi:swap-horizontal-circle-outline",badgeTone:a,title:h?l:o.heat_recovery,titleSuffix:u,heading:!0,trailing:v`
        <span class="mv-hrv-header-actions">
          ${m?v`
                  <button
                    type="button"
                    class="mv-icon-btn mv-hrv-chart-btn"
                    aria-label=${_}
                    title=${_}
                    @click=${()=>this._focusClimateChart(c)}
                  >
                    <ha-icon icon="mdi:chart-areaspline" aria-hidden="true"></ha-icon>
                  </button>
                `:f}
          ${$e(this,{icon:n.icon,label:n.label,title:n.tooltip,ariaLabel:n.tooltip,tone:n.tone,extraClass:"mv-hrv-status-pill"})}
        </span>
      `})}_renderStreamNode(e){let r=x(e.entityId),a=z(e.temp,1,e.lang,e.tempUnit),i=typeof e.humidity=="number"&&Number.isFinite(e.humidity)?H(e.humidity,0,e.lang):null,n=i?`${e.label} \xB7 ${i}`:e.label,o=v`
      <span class="mv-hrv-node-icon" aria-hidden="true">
        <ha-icon icon=${e.icon} aria-hidden="true"></ha-icon>
      </span>
    `,s=v`
      <span class="mv-hrv-node-stack">
        <span class="mv-hrv-node-temp">${a}</span>
        <span class="mv-hrv-node-sub">${n}</span>
      </span>
    `,l=e.side==="right"?v`${s}${o}`:v`${o}${s}`,c=e.idle?`mv-hrv-node ${e.areaClass} is-idle`:`mv-hrv-node ${e.areaClass}`;return r?v`
        <button type="button" class=${c} @click=${()=>E(this,r)}>
          ${l}
        </button>
      `:v`<div class=${c}>${l}</div>`}_renderCoreBadge(e){let r=x(e.hrvEntity),a=29,i=2*Math.PI*a,n=e.efficiencyPct!==null?Math.max(0,Math.min(100,e.efficiencyPct)):0,o=(i*(1-n/100)).toFixed(2),s=i.toFixed(2),l=e.efficiencyPct!==null&&n>0,c=v`
      <span class="mv-hrv-core-label">${e.hrvLabel}</span>
      <span class="mv-hrv-core-val">${e.hrvVal}</span>
    `,h=e.pillTone==="good"?"is-good":e.pillTone==="low"?"is-low":"is-idle";return v`
      <div class="mv-hrv-core-badge ${h}">
        <svg class="mv-hrv-ring-svg" viewBox="0 0 66 66" aria-hidden="true">
          <circle class="mv-hrv-ring-track" cx="33" cy="33" r=${a} />
          ${l?$`
                  <circle
                    class="mv-hrv-ring-arc ${h}"
                    cx="33"
                    cy="33"
                    r=${a}
                    stroke-dasharray=${s}
                    stroke-dashoffset=${o}
                    transform="rotate(-90 33 33)"
                  />
                `:f}
        </svg>
        ${r?v`
                <button
                  type="button"
                  class="mv-hrv-core-btn"
                  @click=${()=>E(this,r)}
                >
                  ${c}
                </button>
              `:v`<div class="mv-hrv-core-btn">${c}</div>`}
      </div>
    `}_renderKpiTile(e){let r=x(e.entityId),a=e.extraClass?`mv-kpi-tile ${e.extraClass}`:"mv-kpi-tile";return r?v`
        <button
          type="button"
          class=${a}
          @click=${()=>E(this,r)}
        >
          ${e.content}
        </button>
      `:v`<div class=${a}>${e.content}</div>`}_renderThermalKpi(e){let r=typeof e.powerW=="number"&&Number.isFinite(e.powerW)?e.powerW:null,a=typeof e.energyKwh=="number"&&Number.isFinite(e.energyKwh)?e.energyKwh:null,i;if(r!==null)i=`${T(r,0,e.lang)}\xA0W`;else if(a!==null)i=`${T(a,1,e.lang)}\xA0kWh`;else return f;let n=x(e.powerEntity),o=x(e.energyEntity),s=r!==null?n??o:o??n;return this._renderKpiTile({entityId:s,content:v`
        <span class="mv-hrv-kpi-head">
          <span class="mv-hrv-kpi-head-main">
            <ha-icon icon=${e.icon} aria-hidden="true"></ha-icon>
            <span>${e.label}</span>
          </span>
        </span>
        <span class="mv-kpi-val">${i}</span>
        ${r!==null&&a!==null?v`
                <span class="mv-hrv-kpi-sub">
                  ${T(a,1,e.lang)}\u00a0kWh
                </span>
              `:f}
      `})}_renderKpis(e,r,a,i,n,o){let s=He(e),l=Fe(e),c=s!==null&&s<0,h=c?n.temp_cooling:n.temp_gain,p=s!==null?Z(s,i,a):"\u2014",m=Le(e),d=e.available&&e.gateway_connected!==!1?e.dehumidification_possible:null,u=d!==null&&m!==null?he(d,e.absolute_humidity_supply_air,e.absolute_humidity_extract_air,i):"",_=d===!0?o.dehumidify_yes:d===!1?o.dehumidify_no:"\u2014",y=m!==null?Me(m,o,i):"",g=x(r.supply_air_temperature),b=x(r.outdoor_air_temperature),w=g??b,k=g?n.supply:n.outdoor_air,N=x(r.dehumidification_possible),S=d===!0,G=[S?"is-dehum-yes":"",u?"has-tip":""].filter(Boolean).join(" ");return v`
      <div class="mv-kpi-grid mv-hrv-kpis">
        ${this._renderKpiTile({entityId:w,content:v`
            <span class="mv-hrv-kpi-head">
              <span class="mv-hrv-kpi-head-main">
                <ha-icon
                  icon=${c?"mdi:thermometer-minus":"mdi:thermometer-plus"}
                  aria-hidden="true"
                ></ha-icon>
                <span>${h}</span>
              </span>
            </span>
            <span class="mv-hrv-kpi-row">
              <span class="mv-kpi-val">${p}</span>
              ${l!==null?v`
                      <span class="mv-hrv-kpi-sub">
                        ${R(o.kpi_vs_room,{delta:Z(l,i,a)})}
                      </span>
                    `:f}
            </span>
            ${w?v`<span class="mv-sr-only">${Q(i)}${n.open_details}: ${k}</span>`:f}
          `})}

        <div class="mv-hrv-kpi-tile-wrap${S?" is-dehum-yes":""}">
          ${this._renderKpiTile({entityId:N,extraClass:G,content:v`
              <span class="mv-hrv-kpi-head">
                <span class="mv-hrv-kpi-head-main">
                  <ha-icon icon="mdi:water-minus-outline" aria-hidden="true"></ha-icon>
                  <span>${o.kpi_dehumidify}</span>
                </span>
              </span>
              <span class="mv-hrv-kpi-row">
                <span class="mv-kpi-val">${_}</span>
                ${y?v`<span class="mv-hrv-kpi-sub">${y}</span>`:f}
              </span>
            `})}
          ${u?v`
                  <mv-tooltip
                    class="mv-hrv-kpi-tip"
                    .text=${u}
                    .label=${o.kpi_dehumidify}
                  ></mv-tooltip>
                `:f}
        </div>

        ${this._renderThermalKpi({icon:"mdi:fire-circle",label:n.recovered_heat,powerW:e.heat_recovery_power_w,energyKwh:e.heat_recovery_energy_kwh,powerEntity:r.heat_recovery_power,energyEntity:r.heat_recovery_energy,lang:i})}

        ${this._renderThermalKpi({icon:"mdi:thermometer-minus",label:n.heat_loss,powerW:e.heat_loss_power_w,energyKwh:e.heat_loss_energy_kwh,powerEntity:r.heat_loss_power,energyEntity:r.heat_loss_energy,lang:i})}
      </div>
    `}_renderAlerts(e){let{showOfflineAlert:r,showFrostAlert:a,gatewayOffline:i,unitInitializing:n,common:o,labels:s}=e;return v`
      <div
        class="mv-alert-stack${r||a?"":" is-empty"}"
        role="status"
        aria-live="polite"
      >
        ${r?q({severity:n?"info":"error",icon:n?"mdi:progress-clock":"mdi:lan-disconnect",title:i?o.gateway_offline:n?o.initializing:o.unavailable,detail:i?s.status_gateway_offline:n?o.initializing_detail:s.status_unavailable}):f}
        ${a?q({severity:"warning",icon:"mdi:snowflake-alert",title:s.frost_active}):f}
      </div>
    `}_renderSchematic(e){let{data:r,entities:a,dark:i,supplyRate:n,extractRate:o,supplyRatio:s,extractRatio:l,effectiveAvailable:c,gatewayOffline:h,unitInitializing:p,lang:m,tempUnit:d,common:u,labels:_}=e,y=n>0,g=o>0,b=c&&typeof r.heat_recovery_efficiency=="number"&&Number.isFinite(r.heat_recovery_efficiency)?r.heat_recovery_efficiency:null,w=b!==null?H(b,0,m):"\u2014",k=b===null?Ee(r.heat_recovery_status,_,c):"",N=Se(b),S=b===null?Ie(r.heat_recovery_status,_,u,c,h,p):"",G=Oe(r,_,m,d);return v`
      <div class="mv-hrv-schematic" role="group" aria-label=${u.heat_recovery}>
        <div class="mv-hrv-zone-row">
          <span class="mv-hrv-side-label mv-hrv-side-outside" aria-hidden="true">
            <span class="mv-hrv-side-icon">
              <ha-icon icon="mdi:tree-outline" aria-hidden="true"></ha-icon>
            </span>
            <span>${_.side_outside}</span>
          </span>
          ${k||S?v`
                  <span class="mv-hrv-zone-status">
                    ${k?v`<span class="mv-hrv-core-sub">${k}</span>`:f}
                    ${S?v`
                            <mv-tooltip
                              class="mv-hrv-core-tip"
                              .text=${S}
                              .label=${u.hrv}
                            ></mv-tooltip>
                          `:f}
                  </span>
                `:f}
          <span class="mv-hrv-side-label mv-hrv-side-room" aria-hidden="true">
            <span>${u.room}</span>
            <span class="mv-hrv-side-icon">
              <ha-icon icon="mdi:home-outline" aria-hidden="true"></ha-icon>
            </span>
          </span>
        </div>

        <div class="mv-hrv-stage">
          ${this._renderStreamNode({areaClass:"mv-hrv-node-outdoor",side:"left",icon:"mdi:weather-windy",label:u.outdoor_air,temp:r.outdoor_air_temperature,idle:!y,entityId:a.outdoor_air_temperature,lang:m,tempUnit:d})}

          ${this._renderStreamNode({areaClass:"mv-hrv-node-exhaust",side:"left",icon:"mdi:home-export-outline",label:u.exhaust,temp:r.exhaust_temperature,idle:!g,entityId:a.exhaust_temperature,lang:m,tempUnit:d})}

          <div class="mv-hrv-core">
            ${Ne({uid:this._svgUid,dark:i,paused:this._animVis.paused,ariaLabel:G,supplyActive:y,extractActive:g,supplyRatio:s,extractRatio:l})}
          </div>

          ${this._renderCoreBadge({hrvEntity:a.heat_recovery_efficiency,pillTone:N,efficiencyPct:b,hrvVal:w,hrvLabel:u.hrv})}

          ${this._renderStreamNode({areaClass:"mv-hrv-node-extract",side:"right",icon:"mdi:home-thermometer-outline",label:u.extract,temp:r.extract_air_temperature,humidity:r.humidity_extract_air,idle:!g,entityId:a.extract_air_temperature,lang:m,tempUnit:d})}

          ${this._renderStreamNode({areaClass:"mv-hrv-node-supply",side:"right",icon:"mdi:home-import-outline",label:u.supply,temp:r.supply_air_temperature,humidity:r.humidity_supply_air,idle:!y,entityId:a.supply_air_temperature,lang:m,tempUnit:d})}
        </div>
      </div>
    `}render(){let e=this._lang(),r=j(pe,e),a=j(ke,e),i=this._widget.data,n=xe({loading:!i,hasData:!!(i?.found&&i.supports_hrv),error:this._widget.error,lang:e,skeletonHeights:[20,120,42],onRetry:this._widget.retry,errorFirst:!0,emptyMessage:i&&!i.found?r.unit_not_found:i&&!i.supports_hrv?a.unsupported:void 0,emptyIcon:i&&!i.found?"mdi:swap-horizontal-circle-outline":"mdi:information-outline"});if(n)return n;let o=i,s=o.entities??{},l=this._config.show_header!==!1,c=this._config.show_unit_badge!==!1,h=o.gateway_connected===!1,p=o.available&&!h,m=!o.available&&o.initializing===!0&&!h,d=Ce(o),u=ze(o),_=O(o),{supply:y,extract:g}=L(o),b=Te(_,a,r,y,r.m3h_unit,h,d,g),w=this._resolveTempUnit(s),k=ge(this,this._widget.hass);return v`
      <ha-card class=${k?"is-dark":""}>
        ${l?this._renderHeader({data:o,badgeTone:u,showUnitBadge:c,flowBadge:b,common:r,labels:a}):f}

        <div class="mv-stack">
          ${_e(this._widget.error,r.retry,this._widget.retry)}

          ${this._renderAlerts({showOfflineAlert:!p&&!l,showFrostAlert:p&&o.frost_protection_active===!0,gatewayOffline:h,unitInitializing:m,common:r,labels:a})}

          <div class="mv-hrv-body">
            ${this._renderSchematic({data:o,entities:s,dark:k,supplyRate:A(y,o.max_airflow),extractRate:A(g,o.max_airflow),supplyRatio:y!==null&&y>0?Math.min(1,y/(o.max_airflow>0?o.max_airflow:100)):0,extractRatio:g!==null&&g>0?Math.min(1,g/(o.max_airflow>0?o.max_airflow:100)):0,effectiveAvailable:p,gatewayOffline:h,unitInitializing:m,lang:e,tempUnit:w,common:r,labels:a})}

            ${this._renderKpis(o,s,w,e,r,a)}
          </div>
        </div>
      </ha-card>
    `}};export{Ve as MeltemHeatRecoveryCard};
