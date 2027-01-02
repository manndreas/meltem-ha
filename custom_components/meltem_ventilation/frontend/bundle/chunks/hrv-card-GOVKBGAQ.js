// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{b as S,c as I,d as fe}from"./chunk-JPR4MEZX.js";import"./chunk-BXOSHFAV.js";import{a as he,j as Z,k as z,l as ke}from"./chunk-FXKLJPTE.js";import{Aa as q,Ba as Ce,C as de,D as ue,H as ye,Q as j,T as $,U as ge,V as xe,b as le,ba as Y,c,ca as O,d as k,da as be,ea as _e,f,ja as we,va as $e,w as ce,x as ve,y as me,ya as Re,z as pe,za as Te}from"./chunk-W6QFGIZO.js";import{d as se}from"./chunk-Y2RHQXOF.js";import{F as W,G as ne,b as V,c as x,e as K,g as re,j as T,m as te,n as F,o as oe,p as U,u as ae,x as E,y as ie}from"./chunk-25MXKWEI.js";var Se={en:{unsupported:"Heat recovery telemetry is available on -F, -FC, and O/VOC-AUL units with temperature sensors.",side_outside:"Outside",core_sub_spread_small:"\u0394T < 2 \xB0C",state_supply_only:"Supply only",state_extract_only:"Extract only",state_stopped:"Fans stopped",frost_active:"Frost protection active \u2014 supply airflow reduced or paused.",kpi_vs_room:"vs. room {delta}",kpi_dehumidify:"Dehumidification",dehumidify_yes:"Possible",dehumidify_no:"Not possible",dehumidify_drier:"{delta} g/m\xB3 drier",dehumidify_moister:"{delta} g/m\xB3 moister",dehumidify_equal:"Same moisture",status_ok:"Sensible heat recovery efficiency calculated from live temperatures and airflow.",status_fans_stopped:"Efficiency is unavailable while the supply or extract fan is stopped.",status_missing:"Waiting for fresh temperature and airflow readings.",status_unavailable:"Unit is currently unavailable.",status_gateway_offline:"The Meltem gateway is currently disconnected.",show_in_chart:"Show {unit} in climate history",aria_schematic:"Heat exchanger schematic: outdoor {outdoor} to supply {supply}, extract {extract} to exhaust {exhaust}, heat recovery {hrv}."},de:{unsupported:"Messwerte zur W\xE4rmer\xFCckgewinnung stehen bei -F-, -FC- und O/VOC-AUL-Ger\xE4ten mit Temperatursensoren zur Verf\xFCgung.",side_outside:"Au\xDFen",core_sub_spread_small:"\u0394T < 2\xA0\xB0C",state_supply_only:"Nur Zuluft",state_extract_only:"Nur Abluft",state_stopped:"L\xFCfter aus",frost_active:"Frostschutz aktiv \u2013 Zuluftstrom reduziert oder pausiert.",kpi_vs_room:"zur Raumluft {delta}",kpi_dehumidify:"Entfeuchtung",dehumidify_yes:"M\xF6glich",dehumidify_no:"Nicht m\xF6glich",dehumidify_drier:"{delta}\xA0g/m\xB3 trockener",dehumidify_moister:"{delta}\xA0g/m\xB3 feuchter",dehumidify_equal:"Gleiche Feuchte",status_ok:"Sensibler WRG-Wirkungsgrad aus aktuellen Temperaturen und Luftstr\xF6men berechnet.",status_fans_stopped:"Der Wirkungsgrad ist nicht verf\xFCgbar, solange der Zu- oder Abluftl\xFCfter steht.",status_missing:"Warten auf aktuelle Temperatur- und Luftstromwerte.",status_unavailable:"Ger\xE4t ist derzeit nicht verf\xFCgbar.",status_gateway_offline:"Das Meltem-Gateway ist derzeit getrennt.",show_in_chart:"{unit} im Klimaverlauf anzeigen",aria_schematic:"W\xE4rmetauscher-Schema: Au\xDFenluft {outdoor} zu Zuluft {supply}, Abluft {extract} zu Fortluft {exhaust}, W\xE4rmer\xFCckgewinnung {hrv}."}};var P=68;function R(r){return typeof r!="number"||!Number.isFinite(r)||r<0?null:r===0?0:r}function Ae(r){let e=Math.sign(r)*Math.round(Math.abs(r)*10)/10;return Number.isFinite(e)?e===0?0:e:null}function X(r){return r.available&&r.gateway_connected!==!1}function L(r){return X(r)?r.level_source==="pending"?{supply:R(r.supply_level)??R(r.supply_measured),extract:R(r.extract_level)??R(r.extract_measured)}:{supply:R(r.supply_measured),extract:R(r.extract_measured)}:{supply:null,extract:null}}function D(r){let{supply:e,extract:t}=L(r);return e===null||t===null?"unavailable":e===0&&t===0?"stopped":t===0?"supply_only":e===0?"extract_only":e===t?"balanced":"unbalanced"}function He(r){return r.initializing===!0&&r.gateway_connected!==!1&&D(r)==="unavailable"}function Fe(r,e,t,o=null,a="",n=!1,i=!1,s=null){let l=a.trim(),v=o!==null&&Number.isFinite(o)?Math.round(o):null,p=s!==null&&Number.isFinite(s)?Math.round(s):null;switch(r){case"balanced":{let d=v!==null&&v>0&&!!l,u=d?`${v}\xA0${l}`:t.balanced,m=d?`${t.balanced} \xB7 ${u}`:t.balanced;return{label:u,tooltip:m,tone:"ok",icon:"mdi:scale-balance"}}case"unbalanced":{let d=v!==null&&p!==null&&!!l,u=d?`${v}\u2191/${p}\u2193\xA0${l}`:t.mode_unbalanced,m=d?`${t.mode_unbalanced} \xB7 ${u}`:t.mode_unbalanced;return{label:u,tooltip:m,tone:"warn",icon:"mdi:scale-unbalanced"}}case"supply_only":{let d=v!==null&&v>0&&!!l,u=d?`${v}\u2191\xA0${l}`:e.state_supply_only,m=d?`${e.state_supply_only} \xB7 ${v}\xA0${l}`:e.state_supply_only;return{label:u,tooltip:m,tone:"info",icon:"mdi:home-import-outline"}}case"extract_only":{let d=p!==null&&p>0&&!!l,u=d?`${p}\u2193\xA0${l}`:e.state_extract_only,m=d?`${e.state_extract_only} \xB7 ${p}\xA0${l}`:e.state_extract_only;return{label:u,tooltip:m,tone:"warn",icon:"mdi:home-export-outline"}}case"stopped":return{label:t.mode_off,tooltip:e.state_stopped,tone:"neutral",icon:"mdi:fan-off"};case"unavailable":return n?{label:t.gateway_offline,tone:"neutral",icon:"mdi:lan-disconnect"}:i?{label:t.initializing,tone:"neutral",icon:"mdi:progress-clock"}:{label:t.unavailable,tone:"error",icon:"mdi:lan-disconnect"}}}function ze(r){return typeof r!="number"||!Number.isFinite(r)?"idle":Math.round(r)>=60?"good":"low"}function Le(r,e){let{supply:t}=L(r);if(t===null||t<=0)return null;let o=V(r.supply_air_temperature),a=V(e);return o===null||a===null?null:Ae(o-a)}function J(r){return Le(r,r.outdoor_air_temperature)}function Me(r){return Le(r,r.extract_air_temperature)}function Ee(r){if(!X(r))return null;let e=R(r.absolute_humidity_supply_air),t=R(r.absolute_humidity_extract_air);return e===null||t===null?null:Ae(e-t)}function Ze(r){if(!X(r))return r.gateway_connected===!1||r.initializing===!0?"grey":"red";if(r.frost_protection_active===!0)return"blue";let e=D(r);return e==="stopped"||e==="unavailable"?"grey":e==="supply_only"||e==="extract_only"?"blue":"green"}function Ie(r){let e=Ze(r);return e==="red"?"error":e==="blue"?"info":e==="grey"?"off":"ok"}function Oe(r,e,t,o=!0,a=!1,n=!1){if(!o)return a?e.status_gateway_offline:n?t.initializing_detail:e.status_unavailable;switch(r){case"ok":return e.status_ok;case"fans_stopped":return e.status_fans_stopped;case"temperature_spread_too_small":return t.hrv_spread_small;default:return e.status_missing}}function Pe(r,e,t){let o=re(t),a=[],n=J(r);return n!==null&&n<0&&a.push(o?"K\xE4lter\xFCckgewinnung im Sommer: Au\xDFenluft ist w\xE4rmer als die Raumluft, der W\xE4rmetauscher k\xFChlt die Zuluft vor.":"Summer cold recovery: outdoor air is warmer than indoor air, so the exchanger pre-cools incoming supply air."),e==="unbalanced"&&a.push(o?"Unbalancierter Luftstrom: Bei ungleicher Zu- und Abluft ist der Temperatur-Wirkungsgrad nur eingeschr\xE4nkt aussagekr\xE4ftig.":"Unbalanced airflow: when supply and extract flows differ, sensible temperature efficiency is only an approximation."),r.frost_protection_active===!0&&a.push(o?"Frostschutz aktiv: Die Zuluft wird moduliert, um Vereisung am W\xE4rmetauscher zu verhindern.":"Frost protection active: supply flow is modulated to prevent heat-exchanger icing."),a.join(" ")}function De(r,e,t=!0){return t&&r==="temperature_spread_too_small"?e.core_sub_spread_small:""}function Q(r,e,t="\xB0C"){return ie(r,1,e,t)}function Be(r,e,t){return typeof r!="number"||!Number.isFinite(r)?"":r<=-.05?$(e.dehumidify_drier,{delta:T(Math.abs(r),1,t)}):r>=.05?$(e.dehumidify_moister,{delta:T(Math.abs(r),1,t)}):e.dehumidify_equal}function Ne(r,e,t,o="\xB0C"){let a=i=>E(i,1,t,o),n=F(r.heat_recovery_efficiency,0,t);return $(e.aria_schematic,{outdoor:a(r.outdoor_air_temperature),supply:a(r.supply_air_temperature),extract:a(r.extract_air_temperature),exhaust:a(r.exhaust_temperature),hrv:n})}var qe=["M 4 19 C 38 22.5, 75 31.5, 91.5 41.0","M 4 39 C 38 39.5, 72.5 38.0, 88.0 47.0","M 4 59 C 40 53.0, 71.0 45.2, 84.5 53.0"],Xe=["M 175.5 89.0 C 189.0 96.8, 220 93.0, 256 87","M 172.0 95.0 C 187.5 104.0, 222 106.5, 256 107","M 168.5 101.0 C 185.0 110.5, 222 123.0, 256 127"],Je=["M 256 19 C 222 22.5, 185 31.5, 168.5 41.0","M 256 39 C 222 39.5, 187.5 38.0, 172.0 47.0","M 256 59 C 220 53.0, 189.0 45.2, 175.5 53.0"],Qe=["M 84.5 89.0 C 71.0 96.8, 40 93.0, 4 87","M 88.0 95.0 C 72.5 104.0, 38 106.5, 4 107","M 91.5 101.0 C 75.0 110.5, 38 123.0, 4 127"],B={tl:{x1:82.4,y1:56.6,x2:93.6,y2:37.4},tr:{x1:177.6,y1:56.6,x2:166.4,y2:37.4},bl:{x1:82.4,y1:85.4,x2:93.6,y2:104.6},br:{x1:177.6,y1:85.4,x2:166.4,y2:104.6}},er=[I(P,1350,0),I(P,1350,-240),I(P,1350,-480)],Ge=0;function Ve(){return Ge+=1,Ge}function Ke(r,e,t){let o=new Set;if(r)for(let a of r.querySelectorAll(".mv-hrv-stream-flow[data-mv-flow-stream]")){let n=a.dataset.mvFlowStream,i=Number(a.dataset.mvFlowStrand??"0"),s=Number.isInteger(i)&&i>=0&&i<3?i:0,l=n==="supply"?t.supplyRate:n==="extract"?t.extractRate:0;if(o.add(a),e.sync(a,l,er[s]),typeof a.getAnimations=="function")for(let v of a.getAnimations())v.finished?.catch?.(()=>{})}e.prune(o)}function ee(r){return Number.isFinite(r)&&r>0?Math.min(1,r):0}function N(r){let e=r.stream==="supply"?"is-supply":"is-extract",t=r.active?ee(r.ratio):0,o=(.45+t*.55).toFixed(2),a=(.48+t*.52).toFixed(2);return k`
    <g class="mv-hrv-stream-group ${r.colorClass}${r.active?"":" is-idle"}">
      ${r.active?k`
              <g class="mv-hrv-ribbon" filter=${r.blurUrl} opacity=${o}>
                ${r.paths.map((n,i)=>k`
                    <path
                      d=${n}
                      stroke-width=${i===1?5.6:4.6}
                      opacity=${i===1?"0.28":"0.20"}
                    />
                  `)}
              </g>
            `:f}
      ${r.paths.map((n,i)=>k`
          <path
            class="mv-hrv-track"
            d=${n}
            stroke-width=${i===1?1.3:1.1}
            opacity=${i===1?"0.30":"0.24"}
          />
        `)}
      ${r.active?r.paths.map((n,i)=>{let s=(i===1?2.1+t*.65:1.65+t*.5).toFixed(2);return k`
                <path
                  class="mv-hrv-stream-flow ${e}"
                  data-mv-flow-stream=${r.stream}
                  data-mv-flow-strand=${String(i)}
                  d=${n}
                  opacity=${a}
                  stroke-width=${s}
                  stroke-dasharray=${i===1?"34 34":"28 40"}
                />
              `}):f}
    </g>
  `}function G(r){let{slot:e,colorClass:t,active:o}=r;return k`
    <line
      class="mv-hrv-slot-recess"
      x1=${e.x1}
      y1=${e.y1}
      x2=${e.x2}
      y2=${e.y2}
    />
    <line
      class="mv-hrv-slot-accent ${t}${o?"":" is-idle"}"
      x1=${e.x1}
      y1=${e.y1}
      x2=${e.x2}
      y2=${e.y2}
    />
  `}function Ue(r){let{uid:e}=r,t=r.supplyActive?ee(r.supplyRatio):0,o=r.extractActive?ee(r.extractRatio):0,a=(.22+t*.45).toFixed(2),n=(.22+o*.45).toFixed(2),i=`mv-hrv-shadow-${e}`,s=`mv-hrv-fill-${e}`,l=`mv-hrv-wl-${e}`,v=`mv-hrv-wf-${e}`,p=`mv-hrv-wr-${e}`,d=`mv-hrv-gl-tl-${e}`,u=`mv-hrv-gl-tr-${e}`,m=`mv-hrv-gl-bl-${e}`,y=`mv-hrv-gl-br-${e}`,h=`mv-hrv-fade-g-${e}`,g=`mv-hrv-fade-${e}`,b=`mv-hrv-blur-${e}`,w=`url(#${b})`,_=["mv-hrv-svg",r.dark?"is-dark":"",r.paused?"is-paused":""].filter(Boolean).join(" ");return c`
    <svg
      class=${_}
      width="260"
      height="156"
      viewBox="0 0 260 156"
      direction="ltr"
      role="img"
      aria-label=${r.ariaLabel}
    >
      <defs>
        <radialGradient id=${i} cx="50%" cy="50%" r="50%">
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
        <linearGradient id=${v} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop class="mv-hrv-stop-wf-a" offset="0%" />
          <stop class="mv-hrv-stop-wf-b" offset="100%" />
        </linearGradient>
        <linearGradient id=${p} x1="0%" y1="0%" x2="0%" y2="100%">
          <stop class="mv-hrv-stop-wr-a" offset="0%" />
          <stop class="mv-hrv-stop-wr-b" offset="100%" />
        </linearGradient>

        <radialGradient id=${d} cx="50%" cy="50%" r="50%">
          <stop class="mv-hrv-stop-outdoor" offset="0%" stop-opacity="0.34" />
          <stop class="mv-hrv-stop-outdoor" offset="55%" stop-opacity="0.10" />
          <stop class="mv-hrv-stop-outdoor" offset="100%" stop-opacity="0" />
        </radialGradient>
        <radialGradient id=${u} cx="50%" cy="50%" r="50%">
          <stop class="mv-hrv-stop-extract" offset="0%" stop-opacity="0.34" />
          <stop class="mv-hrv-stop-extract" offset="55%" stop-opacity="0.10" />
          <stop class="mv-hrv-stop-extract" offset="100%" stop-opacity="0" />
        </radialGradient>
        <radialGradient id=${m} cx="50%" cy="50%" r="50%">
          <stop class="mv-hrv-stop-exhaust" offset="0%" stop-opacity="0.28" />
          <stop class="mv-hrv-stop-exhaust" offset="55%" stop-opacity="0.08" />
          <stop class="mv-hrv-stop-exhaust" offset="100%" stop-opacity="0" />
        </radialGradient>
        <radialGradient id=${y} cx="50%" cy="50%" r="50%">
          <stop class="mv-hrv-stop-supply" offset="0%" stop-opacity="0.34" />
          <stop class="mv-hrv-stop-supply" offset="55%" stop-opacity="0.10" />
          <stop class="mv-hrv-stop-supply" offset="100%" stop-opacity="0" />
        </radialGradient>

        <linearGradient id=${h} x1="0%" y1="0%" x2="100%" y2="0%">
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
        <mask id=${g} maskUnits="userSpaceOnUse" x="0" y="0" width="260" height="156">
          <rect x="0" y="0" width="260" height="156" fill=${`url(#${h})`} />
        </mask>
        <filter id=${b} x="-12%" y="-30%" width="124%" height="160%">
          <feGaussianBlur stdDeviation="2.5" />
        </filter>
      </defs>

      <g aria-hidden="true">
        <!-- Elliptical Ground Shadow & Soft Ambient Port Glows -->
        <ellipse cx="130" cy="133" rx="56" ry="10" fill=${`url(#${i})`} />
        <ellipse
          class="mv-hrv-amb-glow"
          cx="86"
          cy="48"
          rx="22"
          ry="18"
          fill=${`url(#${d})`}
          opacity=${r.supplyActive?a:"0"}
        />
        <ellipse
          class="mv-hrv-amb-glow"
          cx="174"
          cy="95"
          rx="22"
          ry="18"
          fill=${`url(#${y})`}
          opacity=${r.supplyActive?a:"0"}
        />
        <ellipse
          class="mv-hrv-amb-glow"
          cx="174"
          cy="48"
          rx="22"
          ry="18"
          fill=${`url(#${u})`}
          opacity=${r.extractActive?n:"0"}
        />
        <ellipse
          class="mv-hrv-amb-glow"
          cx="86"
          cy="95"
          rx="22"
          ry="18"
          fill=${`url(#${m})`}
          opacity=${r.extractActive?n:"0"}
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
          fill=${`url(#${v})`}
        />
        <polygon
          class="mv-hrv-hex-side"
          points="158,119 186,71 186,78 158,126"
          fill=${`url(#${p})`}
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
        <g mask=${`url(#${g})`} fill="none" stroke-linecap="round">
          ${N({colorClass:"is-outdoor",stream:"supply",paths:qe,blurUrl:w,active:r.supplyActive,ratio:r.supplyRatio})}
          ${N({colorClass:"is-supply",stream:"supply",paths:Xe,blurUrl:w,active:r.supplyActive,ratio:r.supplyRatio})}
          ${N({colorClass:"is-extract",stream:"extract",paths:Je,blurUrl:w,active:r.extractActive,ratio:r.extractRatio})}
          ${N({colorClass:"is-exhaust",stream:"extract",paths:Qe,blurUrl:w,active:r.extractActive,ratio:r.extractRatio})}
        </g>

        <!-- Flush Illuminated Edge Slots Integrated Into the 4 Diagonal Hexagon Edges -->
        ${G({slot:B.tl,colorClass:"is-outdoor",active:r.supplyActive})}
        ${G({slot:B.tr,colorClass:"is-extract",active:r.extractActive})}
        ${G({slot:B.bl,colorClass:"is-exhaust",active:r.extractActive})}
        ${G({slot:B.br,colorClass:"is-supply",active:r.supplyActive})}
      </g>
    </svg>
  `}var We=le`
  :host {
    /* Theme-adaptive 2.5D Iso Glass Core palette grounded in MV_TOKENS */
    --mv-extract-color: #c2416b;
    --mv-extract-accent: color-mix(
      in oklab,
      var(--mv-extract-color) 68%,
      var(--primary-text-color, #212121)
    );
    --mv-hrv-outdoor: color-mix(
      in oklab,
      var(--mv-outdoor-color, #26a69a) 82%,
      var(--primary-text-color, #212121)
    );
    --mv-hrv-exhaust: var(--mv-exhaust-color, #78909c);
    --mv-hrv-extract: var(--mv-extract-color);
    --mv-hrv-supply: var(--mv-supply-color, #0288d1);

    --mv-hex-roof-a: color-mix(
      in oklab,
      var(--primary-text-color, #212121) 10%,
      var(--mv-surface-card)
    );
    --mv-hex-roof-b: color-mix(
      in oklab,
      var(--primary-text-color, #212121) 16%,
      var(--mv-surface-card)
    );
    --mv-hex-wl-a: color-mix(
      in oklab,
      var(--primary-text-color, #212121) 14%,
      var(--mv-surface-card)
    );
    --mv-hex-wl-b: color-mix(
      in oklab,
      var(--primary-text-color, #212121) 20%,
      var(--mv-surface-card)
    );
    --mv-hex-wf-a: color-mix(
      in oklab,
      var(--primary-text-color, #212121) 18%,
      var(--mv-surface-card)
    );
    --mv-hex-wf-b: color-mix(
      in oklab,
      var(--primary-text-color, #212121) 25%,
      var(--mv-surface-card)
    );
    --mv-hex-wr-a: color-mix(
      in oklab,
      var(--primary-text-color, #212121) 21%,
      var(--mv-surface-card)
    );
    --mv-hex-wr-b: color-mix(
      in oklab,
      var(--primary-text-color, #212121) 28%,
      var(--mv-surface-card)
    );
    --mv-hex-edge: color-mix(in oklab, var(--primary-text-color, #212121) 26%, transparent);
    --mv-hex-highlight: color-mix(in oklab, var(--primary-text-color, #212121) 54%, transparent);
    --mv-hex-shadow: color-mix(in oklab, var(--primary-text-color, #212121) 16%, transparent);
    --mv-hrv-vent-recess: var(--mv-surface-card);

    --mv-hrv-pill-bg: var(--mv-surface-card);
    --mv-hrv-pill-tint: color-mix(in oklab, var(--mv-recovery-color) 6%, transparent);
    --mv-hrv-ring-track: color-mix(in oklab, var(--primary-text-color, #212121) 14%, transparent);
    --mv-hrv-ring-good: var(--mv-recovery-accent);
    --mv-hrv-ring-good-glow: color-mix(in oklab, var(--mv-recovery-color) 32%, transparent);
    --mv-hrv-ring-low: var(--mv-extract-accent);
    --mv-hrv-ring-low-glow: color-mix(in oklab, var(--mv-extract-color) 32%, transparent);
    --mv-hrv-pill-shadow: 0 3px 12px color-mix(in oklab, var(--primary-text-color, #212121) 14%, transparent);
    --mv-hrv-svg-scale: 1;
  }

  ha-card.is-dark {
    --mv-hrv-outdoor: color-mix(in oklab, var(--mv-outdoor-color) 76%, var(--primary-text-color));
    --mv-hrv-exhaust: color-mix(in oklab, var(--mv-exhaust-color) 72%, var(--primary-text-color));
    --mv-hrv-extract: color-mix(in oklab, var(--mv-extract-color) 74%, var(--primary-text-color));
    --mv-hrv-supply: color-mix(in oklab, var(--mv-supply-color) 76%, var(--primary-text-color));

    --mv-hex-roof-a: color-mix(in oklab, var(--primary-text-color) 18%, var(--mv-surface-card));
    --mv-hex-roof-b: color-mix(in oklab, var(--primary-text-color) 11%, var(--mv-surface-card));
    --mv-hex-wl-a: color-mix(in oklab, var(--primary-text-color) 14%, var(--mv-surface-card));
    --mv-hex-wl-b: color-mix(in oklab, var(--primary-text-color) 8%, var(--mv-surface-card));
    --mv-hex-wf-a: color-mix(in oklab, var(--primary-text-color) 10%, var(--mv-surface-card));
    --mv-hex-wf-b: color-mix(in oklab, var(--primary-text-color) 5%, var(--mv-surface-card));
    --mv-hex-wr-a: color-mix(in oklab, var(--primary-text-color) 8%, var(--mv-surface-card));
    --mv-hex-wr-b: color-mix(in oklab, var(--primary-text-color) 4%, var(--mv-surface-card));
    --mv-hex-edge: color-mix(in oklab, var(--primary-text-color) 28%, transparent);
    --mv-hex-highlight: color-mix(in oklab, var(--primary-text-color) 62%, transparent);
    --mv-hex-shadow: color-mix(
      in oklab,
      var(--primary-background-color, var(--mv-surface-card)) 72%,
      transparent
    );
    --mv-hrv-vent-recess: var(--mv-surface-recessed);

    --mv-hrv-pill-bg: var(--mv-surface-card);
    --mv-hrv-pill-tint: color-mix(in oklab, var(--mv-recovery-color) 8%, transparent);
    --mv-hrv-ring-track: color-mix(in oklab, var(--primary-text-color) 16%, transparent);
    --mv-hrv-ring-good: var(--mv-recovery-accent);
    --mv-hrv-ring-good-glow: color-mix(in oklab, var(--mv-recovery-color) 42%, transparent);
    --mv-hrv-ring-low: var(--mv-hrv-extract);
    --mv-hrv-ring-low-glow: color-mix(in oklab, var(--mv-extract-color) 42%, transparent);
    --mv-hrv-pill-shadow: 0 4px 16px color-mix(in oklab, var(--primary-background-color, var(--mv-surface-card)) 68%, transparent);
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
    min-height: max(156px, 9.75rem);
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

  /* Center HRV Dial: rem-scaled circular efficiency ring so 200% text zoom never bursts the ring */
  .mv-hrv-core-badge {
    box-sizing: border-box;
    position: absolute;
    left: 50%;
    top: max(71px, 4.45rem);
    transform: translate(-50%, -50%);
    pointer-events: auto;
    z-index: 6;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: clamp(66px, 4.65rem, 136px);
    height: clamp(66px, 4.65rem, 136px);
    padding: 5px;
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
    font-size: clamp(11px, 0.72rem, 1.05rem);
    font-weight: 600;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--mv-subtle-muted);
    line-height: 1.05;
  }

  .mv-hrv-core-val {
    font-size: clamp(15px, 0.98rem, 1.45rem);
    font-weight: 700;
    color: var(--primary-text-color, #212121);
    line-height: 1.05;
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
    overflow-wrap: anywhere;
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
      width: clamp(58px, 4.1rem, 118px);
      height: clamp(58px, 4.1rem, 118px);
    }

    .mv-hrv-core-val {
      font-size: clamp(14px, 0.9rem, 1.3rem);
    }
  }

  @container mv-hrv-schematic (max-width: 315px) {
    .mv-hrv-core {
      --mv-hrv-svg-scale: 0.74;
    }
  }

  /* Reflow schematic into non-overlapping rows under 200% text zoom or ultra-narrow rem containers */
  @container mv-hrv-schematic (max-width: 17.5rem) {
    .mv-hrv-stage {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      align-items: center;
      gap: 8px 10px;
      min-height: 0;
      padding-block: 4px;
    }

    .mv-hrv-core {
      display: none;
    }

    .mv-hrv-core-badge {
      position: relative;
      inset: auto;
      grid-column: 1 / -1;
      grid-row: 1;
      justify-self: center;
      transform: none;
    }

    .mv-hrv-node {
      position: static;
      transform: none;
      margin: 0;
      max-width: 100%;
    }

    .mv-hrv-node-outdoor {
      grid-column: 1;
      grid-row: 2;
    }

    .mv-hrv-node-extract {
      grid-column: 2;
      grid-row: 2;
      justify-content: flex-end;
    }

    .mv-hrv-node-exhaust {
      grid-column: 1;
      grid-row: 3;
    }

    .mv-hrv-node-supply {
      grid-column: 2;
      grid-row: 3;
      justify-content: flex-end;
    }
  }

  @container (min-width: 51.25rem) {
    .mv-hrv-body {
      display: grid;
      grid-template-columns: minmax(0, 1.85fr) minmax(15rem, 1fr);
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

  @container (min-width: 80rem) {
    .mv-hrv-kpis:has(> :nth-child(3)) {
      --mv-kpi-cols: 2;
    }
  }

  @container (max-width: 28rem) {
    .mv-hrv-kpis {
      --mv-kpi-cols: 1;
    }
  }

  @container (max-width: 23.75rem) {
    .mv-card-header {
      flex-wrap: wrap;
      row-gap: 6px;
    }

    .mv-hrv-header-actions {
      margin-inline-start: auto;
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
`;var rr=["connectivity","data_health","outdoor_air_temperature","supply_air_temperature","extract_air_temperature","exhaust_temperature","supply_air_flow","extract_air_flow","supply_level","extract_level","humidity_supply_air","humidity_extract_air","absolute_humidity_supply_air","absolute_humidity_extract_air","dehumidification_possible","frost_protection_active","heat_recovery_efficiency","heat_recovery_power","heat_recovery_energy","heat_loss_power","heat_loss_energy"],je=class extends ke{static{this._meta=se("meltem-heat-recovery-card")}static{this.styles=[ce,me,ve,pe,de,ue,We]}constructor(){super({subscribeType:W.subscribeRoomOverview,fallbackType:W.roomOverview,initialConfig:{}}),this._svgUid=Ve(),this._animVis=new he(this),this._flowAnim=new fe(this)}updated(e){super.updated(e),this._syncFlowAnimations()}_syncFlowAnimations(){this._flowAnim.setPaused(this._animVis.paused);let e=this._widget.data,t=this.shadowRoot;if(!e?.found||!e.supports_hrv||!t){this._flowAnim.prune(new Set);return}let{supply:o,extract:a}=L(e);Ke(t,this._flowAnim,{supplyRate:S(o,e.max_airflow),extractRate:S(a,e.max_airflow)})}_normalizeConfig(e){return{type:Z(e.type),unit:j(e.unit),entity:j(e.entity),language:Z(e.language),show_header:z(e.show_header),show_unit_badge:z(e.show_unit_badge),room_navigation_enabled:z(e.room_navigation_enabled),chart_sync_enabled:z(e.chart_sync_enabled)}}_configResetAction(e,t,o){return t.unit!==e.unit||t.entity!==e.entity?"clear":o?super._configResetAction(e,t,o):"refetch"}_wsParams(){let e=super._wsParams();return this._config.unit&&(e.unit=this._config.unit),this._config.entity&&(e.entity_id=this._config.entity),e}_watchKey(){let e=this._widget.data;return!e?.found||!e.entities?"":xe(this._widget.hass?.states,rr.map(t=>K(e.entities,t)))}_hassReactivitySignature(e){let t=this._widget.data;if(!e||!t?.found)return"";let o=t.entities??{};return[this._resolveTempUnit(o),oe(e,x(o.supply_air_flow)),U(e,x(o.heat_recovery_power)),U(e,x(o.heat_loss_power))].join("|")}_resolveTempUnit(e){let t=this._widget.hass?.states,o=[x(e.extract_air_temperature),x(e.supply_air_temperature),x(e.outdoor_air_temperature),x(e.exhaust_temperature)],a=o.find(n=>!!(n&&K(t,n)?.attributes?.unit_of_measurement))??o.find(n=>!!n);return ae(this._widget.hass,a)}_focusClimateChart(e){(this.ownerDocument?.defaultView??(typeof window<"u"?window:null))?.dispatchEvent(new CustomEvent(ne,{detail:{unitKey:e,scroll:!0}}))}_renderHeader(e){let{data:t,badgeTone:o,showUnitBadge:a,flowBadge:n,common:i,labels:s}=e,l=(t.name??"").trim(),v=(t.unit_key??"").trim(),p=a&&!!l,d=p&&_e(t.navigation_path,this._config.room_navigation_enabled)?t.navigation_path:null,u=this._config.chart_sync_enabled===!0&&!!v,m=d?$(i.open_room,{unit:l}):"",y=d?c`
          <button
            type="button"
            class="mv-icon-btn mv-hrv-nav-btn"
            aria-label=${m}
            title=${m}
            @click=${()=>be(d,{host:this})}
          >
            <ha-icon icon="mdi:chevron-right" aria-hidden="true"></ha-icon>
          </button>
        `:f,h=u?$(s.show_in_chart,{unit:l||v}):"";return Te({icon:"mdi:swap-horizontal-circle-outline",badgeTone:o,title:p?l:i.heat_recovery,titleSuffix:y,heading:!0,trailing:c`
        <span class="mv-hrv-header-actions">
          ${u?c`
                  <button
                    type="button"
                    class="mv-icon-btn mv-hrv-chart-btn"
                    aria-label=${h}
                    title=${h}
                    @click=${()=>this._focusClimateChart(v)}
                  >
                    <ha-icon icon="mdi:chart-areaspline" aria-hidden="true"></ha-icon>
                  </button>
                `:f}
          ${Ce(this,{icon:n.icon,label:n.label,title:n.tooltip,ariaLabel:n.tooltip,tone:n.tone,extraClass:"mv-hrv-status-pill"})}
        </span>
      `})}_renderStreamNode(e){let t=x(e.entityId),o=E(e.temp,1,e.lang,e.tempUnit),a=typeof e.humidity=="number"&&Number.isFinite(e.humidity)?F(e.humidity,0,e.lang):null,n=a?`${e.label} \xB7 ${a}`:e.label,i=c`
      <span class="mv-hrv-node-icon" aria-hidden="true">
        <ha-icon icon=${e.icon} aria-hidden="true"></ha-icon>
      </span>
    `,s=c`
      <span class="mv-hrv-node-stack">
        <span class="mv-hrv-node-temp">${o}</span>
        <span class="mv-hrv-node-sub">${n}</span>
      </span>
    `,l=e.side==="right"?c`${s}${i}`:c`${i}${s}`,v=e.idle?`mv-hrv-node ${e.areaClass} is-idle`:`mv-hrv-node ${e.areaClass}`;return t?c`
        <button type="button" class=${v} @click=${()=>O(this,t)}>
          ${l}
        </button>
      `:c`<div class=${v}>${l}</div>`}_renderCoreBadge(e){let t=x(e.hrvEntity),o=29,a=2*Math.PI*o,n=e.efficiencyPct!==null?Math.max(0,Math.min(100,e.efficiencyPct)):0,i=(a*(1-n/100)).toFixed(2),s=a.toFixed(2),l=e.efficiencyPct!==null&&n>0,v=c`
      <span class="mv-hrv-core-label">${e.hrvLabel}</span>
      <span class="mv-hrv-core-val">${e.hrvVal}</span>
    `,p=e.pillTone==="good"?"is-good":e.pillTone==="low"?"is-low":"is-idle";return c`
      <div class="mv-hrv-core-badge ${p}">
        <svg class="mv-hrv-ring-svg" viewBox="0 0 66 66" aria-hidden="true">
          <circle class="mv-hrv-ring-track" cx="33" cy="33" r=${o} />
          ${l?k`
                  <circle
                    class="mv-hrv-ring-arc ${p}"
                    cx="33"
                    cy="33"
                    r=${o}
                    stroke-dasharray=${s}
                    stroke-dashoffset=${i}
                    transform="rotate(-90 33 33)"
                  />
                `:f}
        </svg>
        ${t?c`
                <button
                  type="button"
                  class="mv-hrv-core-btn"
                  @click=${()=>O(this,t)}
                >
                  ${v}
                </button>
              `:c`<div class="mv-hrv-core-btn">${v}</div>`}
      </div>
    `}_renderKpiTile(e){let t=x(e.entityId),o=e.extraClass?`mv-kpi-tile ${e.extraClass}`:"mv-kpi-tile";return t?c`
        <button
          type="button"
          class=${o}
          @click=${()=>O(this,t)}
        >
          ${e.content}
        </button>
      `:c`<div class=${o}>${e.content}</div>`}_renderThermalKpi(e){let t=typeof e.powerW=="number"&&Number.isFinite(e.powerW)?e.powerW:null,o=typeof e.energyKwh=="number"&&Number.isFinite(e.energyKwh)?e.energyKwh:null,a;if(t!==null)a=`${T(t,0,e.lang)}\xA0W`;else if(o!==null)a=`${T(o,1,e.lang)}\xA0kWh`;else return f;let n=x(e.powerEntity),i=x(e.energyEntity),s=t!==null?n??i:i??n;return this._renderKpiTile({entityId:s,content:c`
        <span class="mv-hrv-kpi-head">
          <span class="mv-hrv-kpi-head-main">
            <ha-icon icon=${e.icon} aria-hidden="true"></ha-icon>
            <span>${e.label}</span>
          </span>
        </span>
        <span class="mv-kpi-val">${a}</span>
        ${t!==null&&o!==null?c`
                <span class="mv-hrv-kpi-sub">
                  ${T(o,1,e.lang)}\u00a0kWh
                </span>
              `:f}
      `})}_renderKpis(e,t,o,a,n,i){let s=J(e),l=Me(e),v=s!==null&&s<0,p=v?n.temp_cooling:n.temp_gain,d=s!==null?Q(s,a,o):"\u2014",u=Ee(e),m=e.available&&e.gateway_connected!==!1?e.dehumidification_possible:null,y=m!==null&&u!==null?ge(m,e.absolute_humidity_supply_air,e.absolute_humidity_extract_air,a):"",h=m===!0?i.dehumidify_yes:m===!1?i.dehumidify_no:"\u2014",g=u!==null?Be(u,i,a):"",b=x(t.supply_air_temperature),w=x(t.outdoor_air_temperature),_=b??w,C=b?n.supply:n.outdoor_air,A=x(t.dehumidification_possible),M=m===!0,H=[M?"is-dehum-yes":"",y?"has-tip":""].filter(Boolean).join(" ");return c`
      <div class="mv-kpi-grid mv-hrv-kpis">
        ${this._renderKpiTile({entityId:_,content:c`
            <span class="mv-hrv-kpi-head">
              <span class="mv-hrv-kpi-head-main">
                <ha-icon
                  icon=${v?"mdi:thermometer-minus":"mdi:thermometer-plus"}
                  aria-hidden="true"
                ></ha-icon>
                <span>${p}</span>
              </span>
            </span>
            <span class="mv-hrv-kpi-row">
              <span class="mv-kpi-val">${d}</span>
              ${l!==null?c`
                      <span class="mv-hrv-kpi-sub">
                        ${$(i.kpi_vs_room,{delta:Q(l,a,o)})}
                      </span>
                    `:f}
            </span>
            ${_?c`<span class="mv-sr-only">${te(a)}${n.open_details}: ${C}</span>`:f}
          `})}

        <div class="mv-hrv-kpi-tile-wrap${M?" is-dehum-yes":""}">
          ${this._renderKpiTile({entityId:A,extraClass:H,content:c`
              <span class="mv-hrv-kpi-head">
                <span class="mv-hrv-kpi-head-main">
                  <ha-icon icon="mdi:water-minus-outline" aria-hidden="true"></ha-icon>
                  <span>${i.kpi_dehumidify}</span>
                </span>
              </span>
              <span class="mv-hrv-kpi-row">
                <span class="mv-kpi-val">${h}</span>
                ${g?c`<span class="mv-hrv-kpi-sub">${g}</span>`:f}
              </span>
            `})}
          ${y?c`
                  <mv-tooltip
                    class="mv-hrv-kpi-tip"
                    .text=${y}
                    .label=${i.kpi_dehumidify}
                  ></mv-tooltip>
                `:f}
        </div>

        ${this._renderThermalKpi({icon:"mdi:fire-circle",label:n.recovered_heat,powerW:e.heat_recovery_power_w,energyKwh:e.heat_recovery_energy_kwh,powerEntity:t.heat_recovery_power,energyEntity:t.heat_recovery_energy,lang:a})}

        ${this._renderThermalKpi({icon:"mdi:thermometer-minus",label:n.heat_loss,powerW:e.heat_loss_power_w,energyKwh:e.heat_loss_energy_kwh,powerEntity:t.heat_loss_power,energyEntity:t.heat_loss_energy,lang:a})}
      </div>
    `}_renderAlerts(e){let{showOfflineAlert:t,showFrostAlert:o,gatewayOffline:a,unitInitializing:n,common:i,labels:s}=e;return c`
      <div
        class="mv-alert-stack${t||o?"":" is-empty"}"
        role="status"
        aria-live="polite"
      >
        ${t?q({severity:n?"info":"error",icon:n?"mdi:progress-clock":"mdi:lan-disconnect",title:a?i.gateway_offline:n?i.initializing:i.unavailable,detail:a?s.status_gateway_offline:n?i.initializing_detail:s.status_unavailable}):f}
        ${o?q({severity:"warning",icon:"mdi:snowflake-alert",title:s.frost_active}):f}
      </div>
    `}_renderSchematic(e){let{data:t,entities:o,dark:a,flowMode:n,supplyRate:i,extractRate:s,supplyRatio:l,extractRatio:v,effectiveAvailable:p,gatewayOffline:d,unitInitializing:u,lang:m,tempUnit:y,common:h,labels:g}=e,b=i>0,w=s>0,_=p&&typeof t.heat_recovery_efficiency=="number"&&Number.isFinite(t.heat_recovery_efficiency)?t.heat_recovery_efficiency:null,C=_!==null?F(_,0,m):"\u2014",A=_===null?De(t.heat_recovery_status,g,p):"",M=ze(_),H=_===null?Oe(t.heat_recovery_status,g,h,p,d,u):Pe(t,n,m),Ye=Ne(t,g,m,y);return c`
      <div class="mv-hrv-schematic" role="group" aria-label=${h.heat_recovery}>
        <div class="mv-hrv-zone-row">
          <span class="mv-hrv-side-label mv-hrv-side-outside" aria-hidden="true">
            <span class="mv-hrv-side-icon">
              <ha-icon icon="mdi:tree-outline" aria-hidden="true"></ha-icon>
            </span>
            <span>${g.side_outside}</span>
          </span>
          ${A||H?c`
                  <span class="mv-hrv-zone-status">
                    ${A?c`<span class="mv-hrv-core-sub">${A}</span>`:f}
                    ${H?c`
                            <mv-tooltip
                              class="mv-hrv-core-tip"
                              .text=${H}
                              .label=${h.hrv}
                            ></mv-tooltip>
                          `:f}
                  </span>
                `:f}
          <span class="mv-hrv-side-label mv-hrv-side-room" aria-hidden="true">
            <span>${h.room}</span>
            <span class="mv-hrv-side-icon">
              <ha-icon icon="mdi:home-outline" aria-hidden="true"></ha-icon>
            </span>
          </span>
        </div>

        <div class="mv-hrv-stage">
          ${this._renderStreamNode({areaClass:"mv-hrv-node-outdoor",side:"left",icon:"mdi:weather-windy",label:h.outdoor_air,temp:t.outdoor_air_temperature,idle:!b,entityId:o.outdoor_air_temperature,lang:m,tempUnit:y})}

          ${this._renderStreamNode({areaClass:"mv-hrv-node-exhaust",side:"left",icon:"mdi:home-export-outline",label:h.exhaust,temp:t.exhaust_temperature,idle:!w,entityId:o.exhaust_temperature,lang:m,tempUnit:y})}

          <div class="mv-hrv-core">
            ${Ue({uid:this._svgUid,dark:a,paused:this._animVis.paused,ariaLabel:Ye,supplyActive:b,extractActive:w,supplyRatio:l,extractRatio:v})}
          </div>

          ${this._renderCoreBadge({hrvEntity:o.heat_recovery_efficiency,pillTone:M,efficiencyPct:_,hrvVal:C,hrvLabel:h.hrv})}

          ${this._renderStreamNode({areaClass:"mv-hrv-node-extract",side:"right",icon:"mdi:home-thermometer-outline",label:h.extract,temp:t.extract_air_temperature,humidity:t.humidity_extract_air,idle:!w,entityId:o.extract_air_temperature,lang:m,tempUnit:y})}

          ${this._renderStreamNode({areaClass:"mv-hrv-node-supply",side:"right",icon:"mdi:home-import-outline",label:h.supply,temp:t.supply_air_temperature,humidity:t.humidity_supply_air,idle:!b,entityId:o.supply_air_temperature,lang:m,tempUnit:y})}
        </div>
      </div>
    `}render(){let e=this._lang(),t=Y(ye,e),o=Y(Se,e),a=this._widget.data,n=Re({loading:!a,hasData:!!(a?.found&&a.supports_hrv),error:this._widget.error,lang:e,skeletonHeights:[20,120,42],onRetry:this._widget.retry,errorFirst:!0,emptyMessage:a&&!a.found?t.unit_not_found:a&&!a.supports_hrv?o.unsupported:void 0,emptyIcon:a&&!a.found?"mdi:swap-horizontal-circle-outline":"mdi:information-outline"});if(n)return n;let i=a,s=i.entities??{},l=this._config.show_header!==!1,v=this._config.show_unit_badge!==!1,p=i.gateway_connected===!1,d=i.available&&!p,u=!i.available&&i.initializing===!0&&!p,m=He(i),y=Ie(i),h=D(i),{supply:g,extract:b}=L(i),w=Fe(h,o,t,g,t.m3h_unit,p,m,b),_=this._resolveTempUnit(s),C=we(this,this._widget.hass);return c`
      <ha-card class=${C?"is-dark":""}>
        ${l?this._renderHeader({data:i,badgeTone:y,showUnitBadge:v,flowBadge:w,common:t,labels:o}):f}

        <div class="mv-stack">
          ${$e(this._widget.error,t.retry,this._widget.retry)}

          ${this._renderAlerts({showOfflineAlert:!d&&!l,showFrostAlert:d&&i.frost_protection_active===!0,gatewayOffline:p,unitInitializing:u,common:t,labels:o})}

          <div class="mv-hrv-body">
            ${this._renderSchematic({data:i,entities:s,dark:C,flowMode:h,supplyRate:S(g,i.max_airflow),extractRate:S(b,i.max_airflow),supplyRatio:g!==null&&g>0?Math.min(1,g/(i.max_airflow>0?i.max_airflow:100)):0,extractRatio:b!==null&&b>0?Math.min(1,b/(i.max_airflow>0?i.max_airflow:100)):0,effectiveAvailable:d,gatewayOffline:p,unitInitializing:u,lang:e,tempUnit:_,common:t,labels:o})}

            ${this._renderKpis(i,s,_,e,t,o)}
          </div>
        </div>
      </ha-card>
    `}};export{je as MeltemHeatRecoveryCard};
