// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as xe}from"./chunk-K5L5G4OL.js";import{a as oe}from"./chunk-MPE5VZGY.js";import"./chunk-ULJGWYED.js";import{$ as Ce,B as U,C as X,G as ye,K as be,L as Z,N as $e,P as q,U as we,Y as Se,Z as J,a as ae,aa as ke,b as u,ba as W,c as P,ca as Te,e as c,g as se,h as le,i as ue,l as de,m as ce,n as pe,p as me,q as he,t as _e,v as ve,w as ge,x as fe}from"./chunk-L2NUCJMP.js";import"./chunk-LABZDZA5.js";import{a as j,f as Y,g as T,m as ie,n as ne,p as re}from"./chunk-NDTPOFRI.js";var Ee={en:{title:"Sensor control & inputs",unsupported_curves:"Automatic humidity and CO\u2082 control curves are available on -F, -FC, and O/VOC-AUL units.",unit_offline:"Unit is currently unreachable \u2014 settings cannot be saved until the connection returns.",control_unavailable:"Control settings are currently waiting for a fresh readback from the unit.",manual_mode_hint:"Unit is currently in manual mode \u2014 switch the unit to sensor control to activate these curves.",off_mode_hint:"Unit is currently off \u2014 sensor curves take effect when sensor control is active.",mode_chip_manual:"Inactive \xB7 Manual",mode_chip_off:"Inactive \xB7 Off",humidity_curve_title:"Humidity control curve",co2_curve_title:"CO\u2082 control curve",curve_summary:"From {start} \xB7 {range}",curve_summary_start_only:"From {start}",curve_live_badge:"Now: {value}",curve_aria_humidity:"Humidity control curve: starts at {start}%, ramps from {min}% to {max}%.",curve_aria_co2:"CO\u2082 control curve: starts at {start} ppm, ramps from {min}% to {max}%.",level_m3h_hint:"\u2248 {m3h} m\xB3/h",validation_min_exceeds_max:"{curve}: Minimum level ({min}%) cannot exceed maximum level ({max}%).",validation_out_of_range:"{field} must be between {min} and {max_with_unit}.",unsaved_changes:"{count} unsaved change(s)",discard:"Discard",save_changes:"Save changes",saving_progress:"Saving {done}/{total}\u2026",toast_saved:"Saved {count} setting(s) to unit",toast_saved_with_issues:"Sent {count} setting(s), but device readback needs attention",save_aborted_offline:"Unit went offline while saving \u2014 remaining changes were not sent.",external_input_title:"230 V external input",external_input_badge_enabled:"Enabled",external_input_disabled_hint:"External 230 V input settings are disabled by default to avoid extra Modbus reads. Enable them on the device page if you use this input.",external_input_partial_hint:"Some external input entities are disabled in Home Assistant.",external_input_waiting:"Waiting for on-demand readback\u2026",open_device_settings:"Open device settings",decrease_value:"Decrease {field}",increase_value:"Increase {field}",field_starting_point:"Starting point",field_min_level:"Min level",field_max_level:"Max level"},de:{title:"Sensorregelung & Steuereingang",unsupported_curves:"Automatische Feuchte- und CO\u2082-Regelkurven stehen auf -F-, -FC- und O/VOC-AUL-Ger\xE4ten zur Verf\xFCgung.",unit_offline:"Ger\xE4t ist derzeit nicht erreichbar \u2013 Einstellungen k\xF6nnen erst nach Wiederverbindung gespeichert werden.",control_unavailable:"Regelungs-Einstellungen warten derzeit auf eine aktuelle R\xFCckmeldung vom Ger\xE4t.",manual_mode_hint:"Ger\xE4t l\xE4uft derzeit manuell \u2013 aktiviere die Sensorregelung am Ger\xE4t, damit diese Kurven greifen.",off_mode_hint:"Ger\xE4t ist derzeit aus \u2013 Regelkurven greifen bei aktiver Sensorregelung.",mode_chip_manual:"Inaktiv \xB7 Manuell",mode_chip_off:"Inaktiv \xB7 Aus",humidity_curve_title:"Feuchte-Regelkurve",co2_curve_title:"CO\u2082-Regelkurve",curve_summary:"ab {start} \xB7 {range}",curve_summary_start_only:"ab {start}",curve_live_badge:"Aktuell: {value}",curve_aria_humidity:"Feuchte-Regelkurve: Start bei {start}\xA0%, Rampe von {min}\xA0% bis {max}\xA0%.",curve_aria_co2:"CO\u2082-Regelkurve: Start bei {start}\xA0ppm, Rampe von {min}\xA0% bis {max}\xA0%.",level_m3h_hint:"\u2248\xA0{m3h}\xA0m\xB3/h",validation_min_exceeds_max:"{curve}: Min-Stufe ({min}\xA0%) darf nicht gr\xF6\xDFer als Max-Stufe ({max}\xA0%) sein.",validation_out_of_range:"{field} muss zwischen {min} und {max_with_unit} liegen.",unsaved_changes:"{count} ungespeicherte \xC4nderung(en)",discard:"Verwerfen",save_changes:"\xC4nderungen speichern",saving_progress:"Speichere {done}/{total}\u2026",toast_saved:"{count} Einstellung(en) am Ger\xE4t gespeichert",toast_saved_with_issues:"{count} Einstellung(en) gesendet \u2013 Ger\xE4ter\xFCckmeldung bitte pr\xFCfen",save_aborted_offline:"Ger\xE4t ist w\xE4hrend des Speicherns offline gegangen \u2013 verbleibende \xC4nderungen wurden nicht gesendet.",external_input_title:"Externer 230-V-Steuereingang",external_input_badge_enabled:"Aktiviert",external_input_disabled_hint:"Einstellungen f\xFCr den externen 230-V-Steuereingang sind standardm\xE4\xDFig deaktiviert, um zus\xE4tzliche Modbus-Abfragen zu vermeiden. Aktiviere sie bei Bedarf auf der Ger\xE4teseite.",external_input_partial_hint:"Einzelne Entit\xE4ten des externen Steuereingangs sind in Home Assistant deaktiviert.",external_input_waiting:"Warte auf On-Demand-R\xFCckmeldung\u2026",open_device_settings:"Ger\xE4teeinstellungen \xF6ffnen",decrease_value:"{field} verringern",increase_value:"{field} erh\xF6hen",field_starting_point:"Startpunkt",field_min_level:"Min-Stufe",field_max_level:"Max-Stufe"}};function Re(a){let{kind:l,geom:e,startVal:i,accent:t,gradId:n,liveStroke:s,ariaLabel:r,lang:o}=a,d=l==="co2",m=i!==null?d?`${i} ppm`:T(i,0,o):"\u2014",p=d?`${e.xDomainMin}`:T(e.xDomainMin,0,o),v=d?`${e.xDomainMax} ppm`:T(e.xDomainMax,0,o),g=e.width-e.padRight,h=e.xStart-e.padLeft>(d?62:48),_=g-e.xStart>(d?88:56),y=Math.abs(e.yMin-e.yMax)>=13;return u`
    <svg
      class="us-curve-svg"
      viewBox="0 0 ${e.width} ${e.height}"
      role="img"
      aria-label=${r}
    >
      <defs>
        <linearGradient id=${n} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color=${t} stop-opacity="0.24" />
          <stop offset="100%" stop-color=${t} stop-opacity="0.02" />
        </linearGradient>
      </defs>

      ${[0,50,100].map(b=>{let x=e.padTop+(1-b/100)*(e.height-e.padTop-e.padBottom);return P`
          <line
            x1=${e.padLeft}
            x2=${g}
            y1=${x.toFixed(1)}
            y2=${x.toFixed(1)}
            stroke="var(--divider-color, rgba(127, 127, 127, 0.24))"
            stroke-width="1"
          />
          <text class="us-svg-label" x=${e.padLeft-4} y=${(x+3.5).toFixed(1)} text-anchor="end">
            ${T(b,0,o)}
          </text>
        `})}

      <path d=${e.areaPath} fill="url(#${n})" />

      <line
        x1=${e.padLeft}
        x2=${g}
        y1=${e.yMax.toFixed(1)}
        y2=${e.yMax.toFixed(1)}
        stroke=${t}
        stroke-width="1"
        stroke-dasharray="2 3"
        opacity="0.45"
      />
      <text
        class="us-svg-level"
        x=${g+4}
        y=${(e.yMax+3.5).toFixed(1)}
        text-anchor="start"
      >
        ${T(Math.round(e.hiPct),0,o)}
      </text>
      ${y?P`
              <line
                x1=${e.padLeft}
                x2=${g}
                y1=${e.yMin.toFixed(1)}
                y2=${e.yMin.toFixed(1)}
                stroke=${t}
                stroke-width="1"
                stroke-dasharray="2 3"
                opacity="0.35"
              />
              <text
                class="us-svg-level"
                x=${g+4}
                y=${(e.yMin+3.5).toFixed(1)}
                text-anchor="start"
              >
                ${T(Math.round(e.loPct),0,o)}
              </text>
            `:c}

      <line
        x1=${e.xStart.toFixed(1)}
        x2=${e.xStart.toFixed(1)}
        y1=${e.padTop}
        y2=${e.height-e.padBottom}
        stroke=${t}
        stroke-width="1.2"
        stroke-dasharray="3 3"
        opacity="0.7"
      />

      <path
        d=${e.linePath}
        fill="none"
        stroke=${t}
        stroke-width="2.5"
        stroke-linejoin="round"
        stroke-linecap="round"
      />

      ${h?P`
              <text
                class="us-svg-label"
                x=${e.padLeft}
                y=${e.height-5}
                text-anchor="start"
              >
                ${p}
              </text>
            `:c}

      <text
        class="us-svg-trigger"
        x=${e.xStart.toFixed(1)}
        y=${e.height-5}
        text-anchor="middle"
      >
        ${m}
      </text>

      ${_?P`
              <text
                class="us-svg-label"
                x=${g}
                y=${e.height-5}
                text-anchor="end"
              >
                ${v}
              </text>
            `:c}

      ${e.liveX!==null&&e.liveY!==null?P`
              <line
                x1=${e.liveX.toFixed(1)}
                x2=${e.liveX.toFixed(1)}
                y1=${e.padTop}
                y2=${e.height-e.padBottom}
                stroke=${s}
                stroke-width="1.6"
                opacity="0.92"
              />
              <polygon
                points="${(e.liveX-3.5).toFixed(1)},${e.padTop-4} ${(e.liveX+3.5).toFixed(1)},${e.padTop-4} ${e.liveX.toFixed(1)},${e.padTop+1}"
                fill=${s}
              />
              <circle
                cx=${e.liveX.toFixed(1)}
                cy=${e.liveY.toFixed(1)}
                r="4.5"
                fill=${s}
                stroke="var(--ha-card-background, #fff)"
                stroke-width="1.8"
              />
            `:c}
    </svg>
  `}var Q=300,Ie=128,ee=[{curve:"humidity",minKey:"humidity_min_level",maxKey:"humidity_max_level"},{curve:"co2",minKey:"co2_min_level",maxKey:"co2_max_level"}];function F(a){return[...a.humidity_settings,...a.co2_settings,...a.external_input_settings]}function E(a,l){return F(a).find(e=>e.key===l)}function Me(a,l){return l==="automatic"?!0:a==="humidity"?l==="humidity_control":l==="co2_control"}function O(a,l,e={},i={}){if(!a.found||!a.available||!l.enabled||!l.entity_id)return!1;if(a.external_input_settings.some(n=>n.key===l.key))return a.external_input_enabled&&(l.value!==null||l.key in i);if(!a.control_settings_available)return!1;for(let n of ee)if(l.key===n.minKey||l.key===n.maxKey){let s=l.key===n.minKey?n.maxKey:n.minKey,r=E(a,s);if(r&&R(r,e,i)===null)return!1}return!0}function R(a,l,e={}){return a.key in l?l[a.key]:a.key in e?e[a.key]:a.value}function Fe(a,l,e){let i=l??a.min_value,n=(a.step>1?Math.round((i-a.min_value)/a.step)*a.step+a.min_value:Math.round(i))+e*a.step;return Math.max(a.min_value,Math.min(a.max_value,n))}function Ke(a,l){let e=Math.round(l);return a.step<=1?e:Math.round((e-a.min_value)/a.step)*a.step+a.min_value}function V(a,l,e={}){let i=[];for(let t of F(a)){if(!t.enabled||!t.entity_id||!(t.key in l))continue;let n=l[t.key],s=t.key in e?e[t.key]:t.value;n!==s&&i.push(t.key)}return i}function te(a,l,e={}){let i=[];for(let t of F(a)){if(!t.enabled||!(t.key in l))continue;let n=l[t.key];(!Number.isFinite(n)||n<t.min_value||n>t.max_value)&&i.push({kind:"out_of_range",fieldKey:t.key,min:t.min_value,max:t.max_value,unit:t.unit})}for(let t of ee){let n=E(a,t.minKey),s=E(a,t.maxKey);if(!n||!s)continue;let r=R(n,l,e),o=R(s,l,e);r!==null&&o!==null&&r>o&&i.push({kind:"min_exceeds_max",curve:t.curve,min:r,max:o,unit:"%"})}return i}function De(a,l,e={}){let i=new Set(V(a,l,e));if(i.size===0)return[];let t=[],n=new Set,s=r=>{if(!i.has(r)||n.has(r))return;let o=E(a,r);if(!o?.entity_id||!O(a,o,l,e))return;let d=l[r];Number.isFinite(d)&&(t.push({key:r,entity_id:o.entity_id,value:d}),n.add(r))};for(let r of ee){let o=i.has(r.minKey),d=i.has(r.maxKey);if(o&&d){let m=E(a,r.maxKey),p=(r.maxKey in e?e[r.maxKey]:m?.value)??0,v=l[r.minKey];l[r.maxKey]>p||v>p?(s(r.maxKey),s(r.minKey)):(s(r.minKey),s(r.maxKey))}else s(r.minKey),s(r.maxKey)}for(let r of F(a))s(r.key);return t}function Ae(a,l){return a===null||!Number.isFinite(a)||!Number.isFinite(l)||l<=0?null:Math.round(Math.max(0,Math.min(100,a))/100*l)}function Le(a,l,e,i,t){let d=Q-44-46,m=Ie-14-24,p=a==="humidity"?35:400,v=a==="humidity"?95:1600,g=a==="humidity"?18:300,h=l??(a==="humidity"?60:800),_=Math.max(0,Math.min(100,e??20)),y=Math.max(_,Math.min(100,i??80)),b=M=>44+(Math.max(p,Math.min(v,M))-p)/(v-p)*d,x=M=>14+(1-Math.max(0,Math.min(100,M))/100)*m,$=Math.min(v-(a==="humidity"?3:60),h+g),w=44,f=b(h),S=Q-46,K=Math.min(S,Math.max(f+10,b($))),k=x(_),I=x(y),D=14+m,A=`M${w.toFixed(1)},${k.toFixed(1)} L${f.toFixed(1)},${k.toFixed(1)} L${K.toFixed(1)},${I.toFixed(1)} L${S.toFixed(1)},${I.toFixed(1)}`,N=`${A} L${S.toFixed(1)},${D.toFixed(1)} L${w.toFixed(1)},${D.toFixed(1)} Z`,L=null,C=null,z=!1;if(t!==null&&Number.isFinite(t)){L=b(t);let M=_;if(t<=h)M=_,z=!1;else if(t>=$)M=y,z=!0;else{let H=(t-h)/Math.max(1,$-h);M=_+H*(y-_),z=!0}C=x(M)}return{width:Q,height:Ie,padLeft:44,padRight:46,padTop:14,padBottom:24,xDomainMin:p,xDomainMax:v,rampEndVal:$,loPct:_,hiPct:y,xStart:f,xRampEnd:K,yMin:k,yMax:I,linePath:A,areaPath:N,liveX:L,liveY:C,liveActive:z}}var Pe=ae`
  ha-card {
    --mv-stack-gap: 10px;
  }

  .us-header-meta {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
  }

  .us-unit-name {
    color: var(--secondary-text-color);
    max-width: 160px;
  }

  .us-mode-chip {
    white-space: nowrap;
  }

  .us-mode-hint-text {
    font-size: var(--mv-font-xs);
    font-weight: 500;
    line-height: var(--mv-lh-normal);
    color: var(--primary-text-color);
    overflow-wrap: anywhere;
  }

  .us-curves-grid {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .us-section {
    container-type: inline-size;
    container-name: us-section;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  /* ── Visual Control Curve SVG ───────────────────────────────────────────── */
  .us-curve-wrap {
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-divider);
    background: color-mix(in srgb, var(--mv-surface-subtle) 75%, transparent);
    padding: 6px 8px 4px;
  }

  .us-curve-plot-head {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    margin-bottom: 4px;
  }

  .us-curve-svg {
    display: block;
    width: 100%;
    height: auto;
    max-height: 136px;
  }

  .us-svg-label {
    font-size: 12.5px;
    fill: var(--secondary-text-color, #6b7280);
    font-variant-numeric: tabular-nums;
  }

  .us-svg-trigger {
    font-size: 12.5px;
    font-weight: 700;
    fill: var(--primary-text-color, #111827);
    font-variant-numeric: tabular-nums;
  }

  .us-svg-level {
    font-size: 12.5px;
    font-weight: 700;
    fill: var(--primary-text-color, #111827);
    font-variant-numeric: tabular-nums;
  }

  button.us-live-chip {
    min-height: 24px;
  }

  .us-live-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  /* ── Stepper Controls Grid ──────────────────────────────────────────────── */
  .us-fields-grid {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
  }

  .us-field {
    display: flex;
    flex-direction: column;
    gap: 7px;
    min-width: 0;
    padding: 8px 9px;
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
    transition: border-color 0.15s ease, background-color 0.15s ease;
  }

  .us-field.is-dirty {
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 70%, transparent);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 7%, transparent);
  }

  .us-field.is-invalid {
    border-color: color-mix(in srgb, var(--error-color, #e53935) 75%, transparent);
    background: color-mix(in srgb, var(--error-color, #e53935) 7%, transparent);
  }

  .us-field-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }

  .us-field-label {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--secondary-text-color);
    line-height: 1.25;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .us-field-label-btn {
    appearance: none;
    display: inline-flex;
    align-items: center;
    gap: 2px;
    min-width: 0;
    min-height: 24px;
    padding: 0;
    border: none;
    background: transparent;
    color: var(--secondary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.25;
    text-align: start;
    cursor: pointer;
    transition: color 0.15s ease;
  }

  .us-field-label-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .us-field-label-btn:hover {
    color: var(--primary-text-color);
  }

  .us-field-label-btn:hover .mv-drill-icon {
    opacity: 1;
    color: var(--primary-text-color);
  }

  :host(:dir(rtl)) .us-field-label-btn .mv-drill-icon {
    transform: scaleX(-1);
  }

  .us-dirty-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--primary-color, #03a9f4);
    flex-shrink: 0;
  }

  .us-stepper {
    display: flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
  }

  .us-step-btn {
    appearance: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 30px;
    height: 30px;
    padding: 0;
    border-radius: var(--mv-radius-s);
    border: 1px solid var(--mv-border-strong);
    background: var(--mv-surface-card);
    color: var(--primary-text-color);
    cursor: pointer;
    flex-shrink: 0;
    --mdc-icon-size: 16px;
    transition: border-color 0.15s ease, color 0.15s ease, background-color 0.15s ease;
  }

  .us-step-btn:hover:not(:disabled) {
    border-color: var(--primary-color, #03a9f4);
    color: var(--primary-text-color);
    background: var(--mv-hover-bg);
  }

  .us-step-btn:disabled {
    opacity: 0.45;
    cursor: not-allowed;
  }

  .us-num-wrap {
    position: relative;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    flex: 1 1 auto;
    min-width: 0;
    height: 30px;
    padding-inline: 6px;
    border-radius: var(--mv-radius-s);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-card);
    cursor: text;
  }

  .us-num-inner {
    display: inline-flex;
    align-items: baseline;
    justify-content: center;
    gap: 3px;
    max-width: 100%;
    min-width: 0;
  }

  .us-num-wrap:focus-within {
    border-color: var(--primary-color, #03a9f4);
  }

  .us-num-wrap:has(.us-num-input:focus-visible) {
    border-color: var(--primary-color, #03a9f4);
    outline: var(--mv-focus-ring);
    outline-offset: 1px;
  }

  .us-num-input {
    box-sizing: border-box;
    width: 4.4ch;
    max-width: 100%;
    min-width: 2.2ch;
    flex: 0 1 auto;
    height: auto;
    margin: 0;
    padding: 0;
    border: none;
    background: transparent;
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-s);
    font-weight: 700;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
    text-align: end;
    appearance: textfield;
    -moz-appearance: textfield;
  }

  .us-num-input:focus-visible {
    outline: none;
  }

  .us-num-input:focus {
    min-width: 4.4ch;
  }

  .us-num-unit {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.2;
    color: var(--secondary-text-color);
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
    justify-content: space-between;
    gap: 4px;
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
    line-height: 1.25;
  }

  .us-m3h-hint {
    font-weight: 600;
    color: var(--primary-text-color);
  }

  .us-write-tag {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    font-weight: 600;
    --mdc-icon-size: 13px;
  }

  .us-write-tag.is-confirmed {
    color: var(--success-color, #10b981);
  }

  .us-write-tag.is-pending {
    color: var(--info-color, #0288d1);
  }

  .us-write-tip {
    --mv-tip-size: 20px;
    --mv-tip-gap: 0px;
    --mv-tip-font-size: 13px;
    --mdc-icon-size: 13px;
    flex-shrink: 0;
  }

  .us-write-tip.is-confirmed ha-icon {
    color: var(--success-color, #10b981);
  }

  .us-write-tip.is-pending ha-icon {
    color: var(--info-color, #0288d1);
  }

  .us-write-tip.is-warn ha-icon {
    color: var(--mv-warn-accent);
  }

  .us-write-tip.is-error ha-icon {
    color: var(--error-color, #e53935);
  }

  /* ── Collapsible Curve & 230V Disclosure Rows (layered onto MV_DISCLOSURE_STYLES) ── */
  .us-disclosure-btn {
    flex-wrap: wrap;
    gap: 6px 8px;
    padding: 9px 11px;
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
  }

  .us-disclosure-btn.is-dirty {
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 70%, transparent);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 7%, var(--mv-surface-subtle));
  }

  .us-disclosure-btn.is-invalid {
    border-color: color-mix(in srgb, var(--error-color, #e53935) 75%, transparent);
    background: color-mix(in srgb, var(--error-color, #e53935) 7%, var(--mv-surface-subtle));
  }

  .us-disclosure-btn:hover {
    border-color: var(--primary-color, #03a9f4);
  }

  .us-disclosure-btn .mv-chip:not(.is-ok):not(.is-warn):not(.is-info):not(.is-error) {
    background: var(--mv-surface-card);
  }

  .us-disclosure-left {
    flex: 1 1 140px;
  }

  .us-disclosure-left > ha-icon.us-curve-icon {
    color: var(--us-accent, var(--mv-primary-accent));
  }

  .us-disclosure-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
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
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color);
  }

  .us-disclosure-sub {
    font-size: var(--mv-font-xs);
    font-weight: 500;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .us-row-issue-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    --mdc-icon-size: 15px;
    line-height: 1;
    flex-shrink: 0;
  }

  .us-row-issue-icon.is-error {
    color: var(--error-color, #e53935);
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
    color: var(--secondary-text-color);
    flex-shrink: 0;
  }

  .us-disclosure-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding-top: 2px;
  }

  .us-optin-box {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 12px;
    padding: 10px 12px;
    border-radius: var(--mv-radius-m);
    border: 1px dashed var(--mv-border-strong);
    background: color-mix(in srgb, var(--mv-surface-subtle) 65%, transparent);
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--secondary-text-color);
  }

  .us-optin-text {
    flex: 1 1 200px;
    min-width: 0;
  }

  .us-error-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .us-save-summary {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  @container (min-width: 780px) {
    .us-curves-grid.has-two {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
      align-items: start;
    }

    .us-curves-grid.has-two .us-curve-svg {
      max-height: 164px;
    }

    .us-curves-grid:not(.has-two) .us-section {
      max-width: 680px;
    }

    .us-curves-grid:not(.has-two) .us-curve-svg {
      max-height: 164px;
    }
  }

  @container us-section (max-width: 480px) {
    .us-fields-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .us-fields-grid > .us-field:first-child:nth-last-child(3) {
      grid-column: 1 / -1;
    }
  }

  @container us-section (max-width: 280px) {
    .us-fields-grid {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .us-field,
    .us-step-btn,
    .us-field-label-btn {
      transition: none;
    }
  }
`;var G=re("meltem-unit-settings-card"),B=2e4,We=0,Oe={humidity_starting_point:"field_starting_point",humidity_min_level:"field_min_level",humidity_max_level:"field_max_level",co2_starting_point:"field_starting_point",co2_min_level:"field_min_level",co2_max_level:"field_max_level"},ze={external_input_level:"field_external_input_level",external_input_on_delay:"field_external_input_on_delay",external_input_run_on:"field_external_input_run_on"},Ve=new Set(["humidity_min_level","humidity_max_level","co2_min_level","co2_max_level","external_input_level"]),Ue=class extends se{constructor(){super();this._uid=`us${++We}`;this._curvesUserToggled=!1;this._extUserToggled=!1;this._appliedExpiryTimer=null;this._saveGen=0;this._config={},this._drafts={},this._editingRaw={},this._appliedState={},this._expandedCurves=new Set,this._extExpanded=!1,this._saving=!1,this._saveDone=0,this._saveTotal=0,this._actionError=null,this._ctrl=new ge(this,{subscribeType:"meltem_ventilation/subscribe_unit_settings",fallbackType:"meltem_ventilation/unit_settings",getParams:()=>{let e={language:this._lang()};return this._config.unit&&(e.unit=this._config.unit),this._config.entity&&(e.entity_id=this._config.entity),e},getWatchKey:()=>this._computeWatchKey(),onData:e=>{if(e.found&&Object.keys(this._appliedState).length>0){let i=Date.now(),t=[];for(let n of F(e)){let s=this._appliedState[n.key];if(!s)continue;let r=U(n.write_status),o=n.value!==s.preValue,d=i-s.at>B;(n.value===s.value||o||r||d)&&t.push(n.key)}t.length>0&&this._deleteAppliedKeys(t),this._syncAppliedExpiryTimer()}!this._extUserToggled&&e.found&&e.external_input_enabled&&!e.supports_humidity_control&&!e.supports_co2_control&&(this._extExpanded=!0)}})}static{this.styles=[ue,ce,de,pe,he,me,_e,Pe]}static{this.properties={_config:{state:!0},_drafts:{state:!0},_editingRaw:{state:!0},_appliedState:{state:!0},_expandedCurves:{state:!0},_extExpanded:{state:!0},_saving:{state:!0},_saveDone:{state:!0},_saveTotal:{state:!0},_actionError:{state:!0}}}static getStubConfig(){return G.stubConfig()}static getConfigForm(){return G.configForm?.()??{}}_appliedValues(){let e={};for(let[i,t]of Object.entries(this._appliedState))e[i]=t.value;return e}_setApplied(e,i,t,n){this._appliedState={...this._appliedState,[e]:{value:i,preValue:t,at:n}}}_deleteAppliedKeys(e){let i={...this._appliedState},t=!1;for(let n of e)n in i&&(delete i[n],t=!0);t&&(this._appliedState=i)}_clearAppliedExpiryTimer(){this._appliedExpiryTimer!==null&&(clearTimeout(this._appliedExpiryTimer),this._appliedExpiryTimer=null)}_syncAppliedExpiryTimer(){this._clearAppliedExpiryTimer();let e=Object.values(this._appliedState);if(e.length===0||!this.isConnected)return;let i=Date.now(),t=B;for(let n of e){let s=i-n.at;t=Math.min(t,Math.max(0,B-s))}this._appliedExpiryTimer=setTimeout(()=>{this._appliedExpiryTimer=null,this._pruneExpiredApplied()},t+25),le(this._appliedExpiryTimer)}_pruneExpiredApplied(){let e=Object.entries(this._appliedState);if(e.length===0)return;let i=Date.now(),t=e.filter(([,n])=>i-n.at>=B).map(([n])=>n);t.length>0&&this._deleteAppliedKeys(t),this._syncAppliedExpiryTimer()}_defaultExpandedCurves(e){return e?new Set(["humidity","co2"]):new Set}_cancelTransientState(e){this._saveGen+=1,this._saving=!1,this._saveDone=0,this._saveTotal=0,this._editingRaw={},this._clearAppliedExpiryTimer(),e&&(this._drafts={},this._appliedState={},this._actionError=null,this._curvesUserToggled=!1,this._expandedCurves=this._defaultExpandedCurves(!!this._config.default_expand_curves),this._extUserToggled=!1,this._extExpanded=!1)}disconnectedCallback(){super.disconnectedCallback(),this._cancelTransientState(!1)}setConfig(e){let i=this._config,t=e||{},n=X(t.unit),s=X(t.entity),r=typeof t.default_expand_curves=="boolean"?t.default_expand_curves:void 0,o=typeof t.show_unit_badge=="boolean"?t.show_unit_badge:void 0;this._config={...e||{},unit:n,entity:s,show_unit_badge:o,default_expand_curves:r};let d=i.unit!==this._config.unit||i.entity!==this._config.entity,m=!!r;d?(this._cancelTransientState(!0),this._lastDefaultExpandCurves=m):(!this._curvesUserToggled||m!==this._lastDefaultExpandCurves)&&(this._expandedCurves=this._defaultExpandedCurves(m),this._lastDefaultExpandCurves=m),this._ctrl.resetForConfig(d)}set hass(e){this._ctrl.setHass(e)}get hass(){return this._ctrl.hass}getCardSize(){let e=this._ctrl.data;if(!e?.found)return ie(G,this._config);let i=e.supports_humidity_control,t=e.supports_co2_control,n=(i?1:0)+(t?1:0),s=(i&&this._expandedCurves.has("humidity")?1:0)+(t&&this._expandedCurves.has("co2")?1:0),r=n-s;return Math.max(3,2+Math.ceil(r*.5)+s*2+(this._extExpanded?1:0))}getGridOptions(){return ne(G)}_lang(){return be(this._ctrl.hass,this._config.language)}_t(e,i){return Z(Ee,this._lang(),e,i)}_common(e){return Z(fe,this._lang(),e)}_fieldLabel(e){let i=ze[e];if(i)return this._common(i);let t=Oe[e];return t?this._t(t):e}_scopedFieldLabel(e){let i=this._fieldLabel(e);return e.startsWith("humidity_")?`${this._t("humidity_curve_title")}: ${i}`:e.startsWith("co2_")?`${this._t("co2_curve_title")}: ${i}`:e.startsWith("external_input_")?`${this._t("external_input_title")}: ${i}`:i}_computeWatchKey(){let e=this._ctrl.data;if(!e?.found)return"";let i=[...F(e).map(t=>t.entity_id),...Object.values(e.entities??{})];return ye(this._ctrl.hass?.states,i)}_clearEditingKey(e){if(!(e in this._editingRaw))return;let i={...this._editingRaw};delete i[e],this._editingRaw=i}_setDraft(e,i){this._actionError=null;let t={...this._drafts},n=e.key in this._appliedState?this._appliedState[e.key].value:e.value;i===n?delete t[e.key]:t[e.key]=i,this._drafts=t}_onStep(e,i){this._clearEditingKey(e.key);let t=R(e,this._drafts,this._appliedValues()),n=Fe(e,t,i);this._setDraft(e,n)}_onNumberTyping(e,i){let t=i.target;t&&(this._editingRaw={...this._editingRaw,[e.key]:t.value})}_onNumberBlur(e,i){e.key in this._editingRaw&&this._onNumberInput(e,i)}_onNumberInput(e,i){this._clearEditingKey(e.key);let t=i.target,n=t?.value??"",s=Number(n);if(!Number.isFinite(s)||n.trim()===""){if(t){let o=R(e,this._drafts,this._appliedValues());t.value=o!==null?String(o):""}return}let r=Ke(e,s);this._setDraft(e,r),t&&t.value!==String(r)&&(t.value=String(r))}_discardChanges(){this._drafts={},this._editingRaw={},this._actionError=null}_toggleCurve(e){this._curvesUserToggled=!0;let i=new Set(this._expandedCurves);i.has(e)?i.delete(e):i.add(e),this._expandedCurves=i}_toggleExternalInput(){this._extUserToggled=!0,this._extExpanded=!this._extExpanded}_formatCurveSummary(e,i,t,n){let s=this._lang(),o=i!==null?e==="co2"?`${i} ppm`:T(i,0,s):"",d=t!==null&&n!==null?`${t}\u2013${T(n,0,s)}`:"";return o&&d?this._t("curve_summary",{start:o,range:d}):o?this._t("curve_summary_start_only",{start:o}):d}_worstSectionWriteIssue(e){let i=null;for(let t of e)if(U(t.write_status)){if(t.write_status==="failed")return"failed";i??=t.write_status}return i}async _saveChanges(){let e=this._ctrl.hass,i=this._ctrl.data;if(!e||!i?.found||!i.available||this._saving)return;let t=this._appliedValues();if(te(i,this._drafts,t).length>0)return;let s=V(i,this._drafts,t);if(s.length===0||s.some(v=>{let g=E(i,v);return!g||!O(i,g,this._drafts,t)}))return;let r=De(i,this._drafts,t);if(r.length===0)return;let o=++this._saveGen,d={};for(let v of F(i))d[v.key]=v.value;this._saving=!0,this._saveDone=0,this._saveTotal=r.length,this._actionError=null;let m=0,p=[];try{for(let h of r){if(o!==this._saveGen||!this.isConnected)return;let _=this._ctrl.data,y=_?.found?E(_,h.key):void 0;if(!_?.found||!y||!O(_,y,this._drafts,this._appliedValues())){this._actionError=this._t("save_aborted_offline");return}let b=_;if(await we(e,"number","set_value",{entity_id:h.entity_id,value:h.value}),o!==this._saveGen||!this.isConnected)return;m+=1,p.push(h.key),this._saveDone=m;let x={...this._drafts};delete x[h.key],this._drafts=x;let $=this._ctrl.data,w=$?.found?E($,h.key):void 0,f=d[h.key]??null;$!==b&&w!==void 0&&(U(w.write_status)||w.value===h.value||f!==null&&w.value!==f)?this._deleteAppliedKeys([h.key]):this._setApplied(h.key,h.value,f,Date.now()),this._syncAppliedExpiryTimer()}if(!this._ctrl.isSubscribed&&(await this._ctrl.refresh(),o!==this._saveGen||!this.isConnected))return;let v=this._ctrl.data,g=!!v?.found&&p.some(h=>U(E(v,h)?.write_status));xe(this._t(g?"toast_saved_with_issues":"toast_saved",{count:m}),{host:this,kind:g?"warning":"success"})}catch(v){if(o!==this._saveGen||!this.isConnected)return;this._actionError=ve(v,void 0,this._lang())}finally{o===this._saveGen&&(this._saving=!1)}}_formatIssue(e){if(e.kind==="min_exceeds_max"){let s=e.curve==="co2"?this._t("co2_curve_title"):this._t("humidity_curve_title");return this._t("validation_min_exceeds_max",{curve:s,min:e.min,max:e.max})}let i=this._lang(),t=e.unit==="%"&&!j(i)?"":" ",n=e.unit?`${e.max}${t}${e.unit}`:String(e.max);return this._t("validation_out_of_range",{field:this._scopedFieldLabel(e.fieldKey??""),min:e.min,max_with_unit:n})}_renderWriteTag(e,i,t){if(!e||e==="superseded")return c;let n=this._common(e);if((e==="confirmed"||e==="pending")&&!i){let m=e==="confirmed"?"mdi:check-circle-outline":"mdi:progress-clock";return u`
        <span
          class="us-write-tag is-${e}"
          role="img"
          aria-label=${`${t}: ${n}`}
          title=${n}
        >
          <ha-icon icon=${m} aria-hidden="true"></ha-icon>
        </span>
      `}let s=e==="failed",r=s?"is-error":e==="confirmed"?"is-confirmed":e==="pending"?"is-pending":"is-warn",o=s?"mdi:alert-circle-outline":e==="confirmed"?"mdi:check-circle-outline":e==="pending"?"mdi:progress-clock":"mdi:alert-outline",d=i?`${n}: ${i}`:n;return u`
      <mv-tooltip
        class="us-write-tip ${r}"
        .text=${d}
        .label=${`${t}: ${n}`}
      >
        <ha-icon icon=${o} aria-hidden="true"></ha-icon>
      </mv-tooltip>
    `}_renderDisclosureHeader(e){let i=e.hasInvalid?"is-invalid":e.hasDirty?"is-dirty":"",t=u`
      <span class="us-disclosure-title-row">
        <span class="us-disclosure-title">${e.title}</span>
        ${e.titleBadge??c}
        ${e.hasDirty?u`<span class="us-dirty-dot" aria-hidden="true"></span>`:c}
        ${e.hasInvalid?u`
                <ha-icon
                  class="us-row-issue-icon is-error"
                  icon="mdi:alert-circle-outline"
                  aria-hidden="true"
                ></ha-icon>
              `:!e.expanded&&e.worstWriteIssue?u`
                  <ha-icon
                    class="us-row-issue-icon ${e.worstWriteIssue==="failed"?"is-error":"is-warn"}"
                    icon=${e.worstWriteIssue==="failed"?"mdi:alert-circle-outline":"mdi:alert-outline"}
                    aria-hidden="true"
                  ></ha-icon>
                  <span class="mv-sr-only">${this._common(e.worstWriteIssue)}</span>
                `:c}
      </span>
    `;return u`
      <button
        type="button"
        class="mv-disclosure-btn us-disclosure-btn ${i}"
        data-curve=${e.dataCurve??c}
        data-section=${e.dataSection??c}
        aria-expanded=${e.expanded?"true":"false"}
        aria-controls=${e.expanded?e.bodyId:c}
        @click=${e.onToggle}
      >
        <span class="mv-disclosure-left us-disclosure-left">
          <ha-icon
            class=${e.iconClass??c}
            icon=${e.icon}
            aria-hidden="true"
          ></ha-icon>
          ${e.subtitle!==void 0?u`
                  <span class="us-disclosure-text">
                    ${t}
                    ${e.subtitle?u`<span class="us-disclosure-sub">${e.subtitle}</span>`:c}
                  </span>
                `:t}
        </span>
        <span class="mv-disclosure-right">
          ${e.trailingBadge??c}
          <ha-icon
            class="us-chevron"
            icon=${e.expanded?"mdi:chevron-up":"mdi:chevron-down"}
            aria-hidden="true"
          ></ha-icon>
        </span>
      </button>
    `}_renderFieldControl(e,i,t,n,s,r,o){let d=this._lang(),m=R(e,this._drafts,t),p=e.key in this._editingRaw?this._editingRaw[e.key]:m!==null?String(m):"",v=n.has(e.key),g=s.has(e.key),h=this._fieldLabel(e.key),_=this._scopedFieldLabel(e.key),y=e.entity_id,b=r||!e.enabled||!y||this._saving,x=Ve.has(e.key)?Ae(m,i):null,$=e.unit==="%"&&!j(d)?"":" ",w=`${e.min_value}\u2013${e.max_value}${e.unit?`${$}${e.unit}`:""}`,f=Math.max(2,p.length)+.6,S=`${this._uid}-foot-${e.key}`,K=g?`${S} ${o}`:S;return u`
      <div
        class="us-field ${v?"is-dirty":""} ${g?"is-invalid":""}"
        role="group"
        aria-label=${_}
      >
        <div class="us-field-head">
          ${y?u`
                  <button
                    type="button"
                    class="us-field-label-btn"
                    aria-label=${`${_}${Y(d)}${this._common("open_details")}`}
                    title=${h}
                    @click=${()=>$e(this,y)}
                  >
                    <span class="us-field-label-text">${h}</span>
                    <ha-icon
                      class="mv-drill-icon"
                      icon="mdi:chevron-right"
                      aria-hidden="true"
                    ></ha-icon>
                  </button>
                `:u`<span class="us-field-label" title=${h}>${h}</span>`}
          ${v?u`<span class="us-dirty-dot" aria-hidden="true"></span>`:c}
        </div>
        <div class="us-stepper">
          <button
            type="button"
            class="us-step-btn"
            aria-label=${this._t("decrease_value",{field:_})}
            ?disabled=${b||m!==null&&m<=e.min_value}
            @click=${()=>this._onStep(e,-1)}
          >
            <ha-icon icon="mdi:minus" aria-hidden="true"></ha-icon>
          </button>
          <label class="us-num-wrap" title=${w}>
            <span class="us-num-inner">
              <input
                type="number"
                class="us-num-input"
                aria-label=${_}
                aria-invalid=${g?"true":c}
                aria-describedby=${K}
                min=${e.min_value}
                max=${e.max_value}
                step=${e.step}
                style=${`width: ${f}ch`}
                .value=${oe(p)}
                placeholder="—"
                ?disabled=${b}
                @input=${k=>this._onNumberTyping(e,k)}
                @blur=${k=>this._onNumberBlur(e,k)}
                @change=${k=>this._onNumberInput(e,k)}
              />
              ${e.unit?u`<span class="us-num-unit" aria-hidden="true">${e.unit}</span>`:c}
            </span>
          </label>
          <button
            type="button"
            class="us-step-btn"
            aria-label=${this._t("increase_value",{field:_})}
            ?disabled=${b||m!==null&&m>=e.max_value}
            @click=${()=>this._onStep(e,1)}
          >
            <ha-icon icon="mdi:plus" aria-hidden="true"></ha-icon>
          </button>
        </div>
        <div class="us-field-foot">
          <span id=${S} class=${x!==null?"us-m3h-hint":""}>
            ${x!==null?this._t("level_m3h_hint",{m3h:x}):w}
          </span>
          ${this._renderWriteTag(e.write_status,e.write_status_detail,_)}
        </div>
      </div>
    `}_renderCurveSection(e,i,t,n,s,r,o,d){let m=this._lang(),p=e==="co2",v=this._expandedCurves.has(e),g=`${this._uid}-${e}-body`,h=p?"var(--mv-co2-color, #8b5cf6)":"var(--mv-supply-color, #0288d1)",_=`${this._uid}-${e}-grad`,y=i.find(C=>C.key===`${e}_starting_point`),b=i.find(C=>C.key===`${e}_min_level`),x=i.find(C=>C.key===`${e}_max_level`),$=y?R(y,this._drafts,s):null,w=b?R(b,this._drafts,s):null,f=x?R(x,this._drafts,s):null,S=Le(e,$,w,f,t),K=n.available&&Me(e,n.operation_mode),k=this._formatCurveSummary(e,$,w,f),I=t!==null?p?`${Math.round(t)} ppm`:T(t,0,m):"",D=I?this._t("curve_live_badge",{value:I}):"",A=p?n.entities?.co2_extract_air:n.entities?.humidity_extract_air,N=this._t(p?"curve_aria_co2":"curve_aria_humidity",{start:$??"\u2014",min:w??"\u2014",max:f??"\u2014"}),L=S.liveActive?"var(--warning-color, #f59e0b)":"var(--mv-outdoor-color, #26a69a)";return u`
      <div class="us-section" style="--us-accent:${h}">
        ${this._renderDisclosureHeader({icon:p?"mdi:molecule-co2":"mdi:water-percent",iconClass:"us-curve-icon",title:this._t(p?"co2_curve_title":"humidity_curve_title"),titleBadge:K?u`<span class="mv-chip is-compact is-ok">${this._common("active")}</span>`:c,subtitle:k,trailingBadge:!v&&I?u`
                  <span class="mv-chip is-compact ${S.liveActive?"is-warn":""}">
                    <span
                      class="us-live-dot"
                      style=${`background:${L}`}
                      aria-hidden="true"
                    ></span>
                    <span>${I}</span>
                  </span>
                `:c,expanded:v,bodyId:g,dataCurve:e,hasDirty:i.some(C=>r.has(C.key)),hasInvalid:i.some(C=>o.has(C.key)),worstWriteIssue:this._worstSectionWriteIssue(i),onToggle:()=>this._toggleCurve(e)})}

        ${v?u`
                <div id=${g} class="us-disclosure-body">
                  <div class="us-curve-wrap">
                    ${D?u`
                            <div class="us-curve-plot-head">
                              ${Te(this,{entityId:A,label:u`
                                  <span
                                    class="us-live-dot"
                                    style=${`background:${L}`}
                                    aria-hidden="true"
                                  ></span>
                                  <span>${D}</span>
                                `,tone:S.liveActive?"warn":void 0,extraClass:A?"us-live-chip":void 0,ariaLabel:A?`${D}${Y(m)}${this._common("open_details")}`:void 0})}
                            </div>
                          `:c}
                    ${Re({kind:e,geom:S,startVal:$,accent:h,gradId:_,liveStroke:L,ariaLabel:N,lang:m})}
                  </div>

                  <div class="us-fields-grid">
                    ${i.map(C=>this._renderFieldControl(C,n.max_airflow,s,r,o,!n.available||!n.control_settings_available,d))}
                  </div>
                </div>
              `:c}
      </div>
    `}_renderExternalInputSection(e,i,t,n,s){let r=e.external_input_settings.filter(p=>p.enabled),o=r.length<e.external_input_settings.length,d=e.external_input_enabled&&r.every(p=>p.value===null),m=`${this._uid}-ext-body`;return u`
      <div class="us-section">
        ${this._renderDisclosureHeader({icon:"mdi:electric-switch",title:this._t("external_input_title"),trailingBadge:u`
            <span class="mv-chip is-compact ${e.external_input_enabled?"is-info":""}">
              ${e.external_input_enabled?this._t("external_input_badge_enabled"):this._common("optional")}
            </span>
          `,expanded:this._extExpanded,bodyId:m,dataSection:"external_input",hasDirty:r.some(p=>t.has(p.key)),hasInvalid:r.some(p=>n.has(p.key)),worstWriteIssue:this._worstSectionWriteIssue(r),onToggle:()=>this._toggleExternalInput()})}

        ${this._extExpanded?u`
                <div id=${m} class="us-disclosure-body">
                  ${e.external_input_enabled?u`
                          ${d?J(this._t("external_input_waiting"),"mdi:clock-outline"):c}
                          <div class="us-fields-grid">
                            ${r.map(p=>this._renderFieldControl(p,e.max_airflow,i,t,n,!e.available||p.value===null,s))}
                          </div>
                          ${o&&e.device_url?u`
                                  <div class="us-optin-box">
                                    <span class="us-optin-text">
                                      ${this._t("external_input_partial_hint")}
                                    </span>
                                    <button
                                      type="button"
                                      class="mv-btn-secondary"
                                      @click=${()=>q(e.device_url??void 0)}
                                    >
                                      <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                                      <span>${this._t("open_device_settings")}</span>
                                    </button>
                                  </div>
                                `:c}
                        `:u`
                          <div class="us-optin-box">
                            <span class="us-optin-text">
                              ${this._t("external_input_disabled_hint")}
                            </span>
                            ${e.device_url?u`
                                    <button
                                      type="button"
                                      class="mv-btn-secondary"
                                      @click=${()=>q(e.device_url??void 0)}
                                    >
                                      <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                                      <span>${this._t("open_device_settings")}</span>
                                    </button>
                                  `:c}
                          </div>
                        `}
                </div>
              `:c}
      </div>
    `}render(){let e=this._ctrl.data,i=this._ctrl.error,t=Ce({loading:!e,hasData:!!e,error:i,errorFirst:!0,lang:this._lang(),skeletonHeights:this._config.default_expand_curves?[18,104,64]:[18,48,48,40],onRetry:this._ctrl.retry,emptyMessage:e&&!e.found?this._common("unit_not_found"):null,emptyIcon:"mdi:tune-variant"});if(t||!e)return t;let n=this._appliedValues(),s=V(e,this._drafts,n),r=new Set(s),o=te(e,this._drafts,n),d=new Set;for(let f of o)f.fieldKey&&d.add(f.fieldKey),f.kind==="min_exceeds_max"&&f.curve&&(d.add(`${f.curve}_min_level`),d.add(`${f.curve}_max_level`));let m=e.available&&s.length>0&&o.length===0&&s.every(f=>{let S=E(e,f);return!!(S&&O(e,S,this._drafts,n))}),p=e.supports_humidity_control||e.supports_co2_control,v=e.supports_humidity_control&&this._expandedCurves.has("humidity")||e.supports_co2_control&&this._expandedCurves.has("co2"),g=this._config.show_unit_badge!==!1,h=this._config.show_profile_badge!==!1,_=`${this._uid}-validation-alert`,y=e.operation_mode==="manual"||e.operation_mode==="unbalanced",b=e.operation_mode==="off"||e.operation_mode==="inactive",x=p&&e.available&&e.control_settings_available?y?"mode_chip_manual":b?"mode_chip_off":null:null,$=v&&p&&e.available&&e.control_settings_available?y?"manual_mode_hint":b?"off_mode_hint":null:null,w=!!(x||g&&e.name||h&&e.profile_label);return u`
      <ha-card>
        ${this._config.show_header!==!1?ke({icon:"mdi:tune-variant",title:this._t("title"),trailing:w?u`
                      <span class="us-header-meta">
                        ${x?u`<span class="mv-chip is-compact is-muted us-mode-chip"
                                >${this._t(x)}</span
                              >`:c}
                        ${g&&e.name?u`<span class="mv-chip is-compact us-unit-name"
                                ><span class="mv-chip-truncate">${e.name}</span></span
                              >`:c}
                        ${h&&e.profile_label?u`<span class="mv-chip">${e.profile_label}</span>`:c}
                      </span>
                    `:c}):c}

        <div class="mv-stack">
          ${Se(i,this._common("retry"),this._ctrl.retry)}
          ${e.available?p&&!e.control_settings_available?u`
                    <div class="mv-alert-stack" role="status" aria-live="polite">
                      ${W({severity:"warning",icon:"mdi:clock-alert-outline",title:this._t("control_unavailable")})}
                    </div>
                  `:c:u`
                  <div class="mv-alert-stack" role="status" aria-live="polite">
                    ${W({severity:"error",icon:"mdi:lan-disconnect",title:this._t("unit_offline")})}
                  </div>
                `}
          ${$?W({severity:"info",icon:"mdi:information-outline",title:this._t($),titleClass:"us-mode-hint-text",role:"status"}):c}

          ${o.length>0?u`
                  <div id=${_} class="mv-alert-stack" role="alert">
                    ${o.map(f=>W({severity:"error",title:this._formatIssue(f)}))}
                  </div>
                `:c}

          ${this._actionError?u`
                  <div class="mv-error-box" role="alert">
                    <span class="mv-error-msg">
                      <ha-icon icon="mdi:alert-outline" aria-hidden="true"></ha-icon>
                      <span>${this._actionError}</span>
                    </span>
                    <span class="us-error-actions">
                      ${s.length>0?u`
                              <button
                                type="button"
                                class="mv-retry-btn"
                                ?disabled=${this._saving||!m}
                                @click=${()=>{this._saveChanges()}}
                              >
                                <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
                                <span>${this._common("retry")}</span>
                              </button>
                            `:c}
                      <button
                        type="button"
                        class="mv-retry-btn"
                        aria-label=${this._common("close")}
                        @click=${()=>{this._actionError=null}}
                      >
                        <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
                      </button>
                    </span>
                  </div>
                `:c}

          ${p?u`
                  <div
                    class="us-curves-grid ${e.supports_humidity_control&&e.supports_co2_control?"has-two":""}"
                  >
                    ${e.supports_humidity_control?this._renderCurveSection("humidity",e.humidity_settings,e.humidity_extract_air,e,n,r,d,_):c}
                    ${e.supports_co2_control?this._renderCurveSection("co2",e.co2_settings,e.co2_extract_air,e,n,r,d,_):c}
                  </div>
                `:J(this._t("unsupported_curves"))}

          ${this._renderExternalInputSection(e,n,r,d,_)}

          ${s.length>0||this._saving?u`
                  <div
                    class="mv-confirm-bar ${o.length>0?"is-danger":""}"
                    role="region"
                    aria-label=${this._t("save_changes")}
                  >
                    <span class="us-save-summary">
                      ${this._saving?this._t("saving_progress",{done:this._saveDone,total:this._saveTotal}):this._t("unsaved_changes",{count:s.length})}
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
                        class="mv-btn-tonal"
                        ?disabled=${this._saving||!m}
                        @click=${()=>{this._saveChanges()}}
                      >
                        <ha-icon icon="mdi:content-save-outline" aria-hidden="true"></ha-icon>
                        <span>${this._t("save_changes")}</span>
                      </button>
                    </span>
                  </div>
                `:c}
        </div>
      </ha-card>
    `}};export{Ue as MeltemUnitSettingsCard};
