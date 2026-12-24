// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as fe}from"./chunk-ESLPT3NU.js";import{a as le}from"./chunk-L5HFVXKF.js";import"./chunk-LX7FP3Q6.js";import{C as ye,D as J,F as Q,H as ee,I as be,J as $e,K as we,L as te,M as Se,a as ae,b as l,c as W,e as p,g as oe,h as de,i as ce,l as ue,m as pe,n as me,p as he,q as _e,t as ve,u as ge,v as xe}from"./chunk-WXXE6WWC.js";import"./chunk-LABZDZA5.js";import{a as Z,f as q,g as R,m as re,n as se,p as N}from"./chunk-NDTPOFRI.js";var ke={en:{title:"Sensor control & inputs",unsupported_curves:"Automatic humidity and CO\u2082 control curves are available on -F, -FC, and O/VOC-AUL units.",unit_offline:"Unit is currently unreachable \u2014 settings cannot be saved until the connection returns.",control_unavailable:"Control settings are currently waiting for a fresh readback from the unit.",manual_mode_hint:"Unit is currently in manual mode \u2014 switch the unit to sensor control to activate these curves.",off_mode_hint:"Unit is currently off \u2014 sensor curves take effect when sensor control is active.",mode_chip_manual:"Inactive \xB7 Manual",mode_chip_off:"Inactive \xB7 Off",humidity_curve_title:"Humidity control curve",co2_curve_title:"CO\u2082 control curve",curve_summary:"From {start} \xB7 {range}",curve_summary_start_only:"From {start}",curve_live_badge:"Now: {value}",curve_aria_humidity:"Humidity control curve: starts at {start}%, ramps from {min}% to {max}%.",curve_aria_co2:"CO\u2082 control curve: starts at {start} ppm, ramps from {min}% to {max}%.",level_m3h_hint:"\u2248 {m3h} m\xB3/h",validation_min_exceeds_max:"{curve}: Minimum level ({min}%) cannot exceed maximum level ({max}%).",validation_out_of_range:"{field} must be between {min} and {max_with_unit}.",unsaved_changes:"{count} unsaved change(s)",discard:"Discard",save_changes:"Save changes",saving_progress:"Saving {done}/{total}\u2026",toast_saved:"Saved {count} setting(s) to unit",toast_saved_with_issues:"Sent {count} setting(s), but device readback needs attention",save_aborted_offline:"Unit went offline while saving \u2014 remaining changes were not sent.",external_input_title:"230 V external input",external_input_badge_enabled:"Enabled",external_input_disabled_hint:"External 230 V input settings are disabled by default to avoid extra Modbus reads. Enable them on the device page if you use this input.",external_input_partial_hint:"Some external input entities are disabled in Home Assistant.",external_input_waiting:"Waiting for on-demand readback\u2026",open_device_settings:"Open device settings",decrease_value:"Decrease {field}",increase_value:"Increase {field}",field_starting_point:"Starting point",field_min_level:"Min level",field_max_level:"Max level"},de:{title:"Sensorregelung & Steuereingang",unsupported_curves:"Automatische Feuchte- und CO\u2082-Regelkurven stehen auf -F-, -FC- und O/VOC-AUL-Ger\xE4ten zur Verf\xFCgung.",unit_offline:"Ger\xE4t ist derzeit nicht erreichbar \u2013 Einstellungen k\xF6nnen erst nach Wiederverbindung gespeichert werden.",control_unavailable:"Regelungs-Einstellungen warten derzeit auf eine aktuelle R\xFCckmeldung vom Ger\xE4t.",manual_mode_hint:"Ger\xE4t l\xE4uft derzeit manuell \u2013 aktiviere die Sensorregelung am Ger\xE4t, damit diese Kurven greifen.",off_mode_hint:"Ger\xE4t ist derzeit aus \u2013 Regelkurven greifen bei aktiver Sensorregelung.",mode_chip_manual:"Inaktiv \xB7 Manuell",mode_chip_off:"Inaktiv \xB7 Aus",humidity_curve_title:"Feuchte-Regelkurve",co2_curve_title:"CO\u2082-Regelkurve",curve_summary:"ab {start} \xB7 {range}",curve_summary_start_only:"ab {start}",curve_live_badge:"Aktuell: {value}",curve_aria_humidity:"Feuchte-Regelkurve: Start bei {start}\xA0%, Rampe von {min}\xA0% bis {max}\xA0%.",curve_aria_co2:"CO\u2082-Regelkurve: Start bei {start}\xA0ppm, Rampe von {min}\xA0% bis {max}\xA0%.",level_m3h_hint:"\u2248\xA0{m3h}\xA0m\xB3/h",validation_min_exceeds_max:"{curve}: Min-Stufe ({min}\xA0%) darf nicht gr\xF6\xDFer als Max-Stufe ({max}\xA0%) sein.",validation_out_of_range:"{field} muss zwischen {min} und {max_with_unit} liegen.",unsaved_changes:"{count} ungespeicherte \xC4nderung(en)",discard:"Verwerfen",save_changes:"\xC4nderungen speichern",saving_progress:"Speichere {done}/{total}\u2026",toast_saved:"{count} Einstellung(en) am Ger\xE4t gespeichert",toast_saved_with_issues:"{count} Einstellung(en) gesendet \u2013 Ger\xE4ter\xFCckmeldung bitte pr\xFCfen",save_aborted_offline:"Ger\xE4t ist w\xE4hrend des Speicherns offline gegangen \u2013 verbleibende \xC4nderungen wurden nicht gesendet.",external_input_title:"Externer 230-V-Steuereingang",external_input_badge_enabled:"Aktiviert",external_input_disabled_hint:"Einstellungen f\xFCr den externen 230-V-Steuereingang sind standardm\xE4\xDFig deaktiviert, um zus\xE4tzliche Modbus-Abfragen zu vermeiden. Aktiviere sie bei Bedarf auf der Ger\xE4teseite.",external_input_partial_hint:"Einzelne Entit\xE4ten des externen Steuereingangs sind in Home Assistant deaktiviert.",external_input_waiting:"Warte auf On-Demand-R\xFCckmeldung\u2026",open_device_settings:"Ger\xE4teeinstellungen \xF6ffnen",decrease_value:"{field} verringern",increase_value:"{field} erh\xF6hen",field_starting_point:"Startpunkt",field_min_level:"Min-Stufe",field_max_level:"Max-Stufe"}};var ie=[{curve:"humidity",minKey:"humidity_min_level",maxKey:"humidity_max_level"},{curve:"co2",minKey:"co2_min_level",maxKey:"co2_max_level"}];function I(s){return[...s.humidity_settings,...s.co2_settings,...s.external_input_settings]}function E(s,c){return I(s).find(e=>e.key===c)}function O(s){return s==="failed"||s==="mismatch"||s==="unconfirmed"}function Ce(s,c){return c==="automatic"?!0:s==="humidity"?c==="humidity_control":c==="co2_control"}function B(s,c,e={},i={}){if(!s.found||!s.available||!c.enabled||!c.entity_id)return!1;if(s.external_input_settings.some(n=>n.key===c.key))return s.external_input_enabled&&(c.value!==null||c.key in i);if(!s.control_settings_available)return!1;for(let n of ie)if(c.key===n.minKey||c.key===n.maxKey){let o=c.key===n.minKey?n.maxKey:n.minKey,a=E(s,o);if(a&&M(a,e,i)===null)return!1}return!0}function M(s,c,e={}){return s.key in c?c[s.key]:s.key in e?e[s.key]:s.value}function Ee(s,c,e){let i=c??s.min_value,n=(s.step>1?Math.round((i-s.min_value)/s.step)*s.step+s.min_value:Math.round(i))+e*s.step;return Math.max(s.min_value,Math.min(s.max_value,n))}function Te(s,c){let e=Math.round(c);return s.step<=1?e:Math.round((e-s.min_value)/s.step)*s.step+s.min_value}function j(s,c,e={}){let i=[];for(let t of I(s)){if(!t.enabled||!t.entity_id||!(t.key in c))continue;let n=c[t.key],o=t.key in e?e[t.key]:t.value;n!==o&&i.push(t.key)}return i}function ne(s,c,e={}){let i=[];for(let t of I(s)){if(!t.enabled||!(t.key in c))continue;let n=c[t.key];(!Number.isFinite(n)||n<t.min_value||n>t.max_value)&&i.push({kind:"out_of_range",fieldKey:t.key,min:t.min_value,max:t.max_value,unit:t.unit})}for(let t of ie){let n=E(s,t.minKey),o=E(s,t.maxKey);if(!n||!o)continue;let a=M(n,c,e),m=M(o,c,e);a!==null&&m!==null&&a>m&&i.push({kind:"min_exceeds_max",curve:t.curve,min:a,max:m,unit:"%"})}return i}function Re(s,c,e={}){let i=new Set(j(s,c,e));if(i.size===0)return[];let t=[],n=new Set,o=a=>{if(!i.has(a)||n.has(a))return;let m=E(s,a);if(!m?.entity_id||!B(s,m,c,e))return;let d=c[a];Number.isFinite(d)&&(t.push({key:a,entity_id:m.entity_id,value:d}),n.add(a))};for(let a of ie){let m=i.has(a.minKey),d=i.has(a.maxKey);if(m&&d){let v=E(s,a.maxKey),h=(a.maxKey in e?e[a.maxKey]:v?.value)??0,x=c[a.minKey];c[a.maxKey]>h||x>h?(o(a.maxKey),o(a.minKey)):(o(a.minKey),o(a.maxKey))}else o(a.minKey),o(a.maxKey)}for(let a of I(s))o(a.key);return t}function Me(s,c){return s===null||!Number.isFinite(s)||!Number.isFinite(c)||c<=0?null:Math.round(Math.max(0,Math.min(100,s))/100*c)}function Fe(s,c,e,i,t){let h=s==="humidity"?35:400,x=s==="humidity"?95:1600,u=s==="humidity"?18:300,_=c??(s==="humidity"?60:800),f=Math.max(0,Math.min(100,e??20)),b=Math.max(f,Math.min(100,i??80)),$=T=>44+(Math.max(h,Math.min(x,T))-h)/(x-h)*210,g=T=>14+(1-Math.max(0,Math.min(100,T))/100)*90,y=Math.min(x-(s==="humidity"?3:60),_+u),S=44,r=$(_),k=254,C=Math.min(k,Math.max(r,Math.min(k,Math.max(r+10,$(y))))),A=g(f),F=g(b),H=104,z=`M${S.toFixed(1)},${A.toFixed(1)} L${r.toFixed(1)},${A.toFixed(1)} L${C.toFixed(1)},${F.toFixed(1)} L${k.toFixed(1)},${F.toFixed(1)}`,P=`${z} L${k.toFixed(1)},${H.toFixed(1)} L${S.toFixed(1)},${H.toFixed(1)} Z`,K=null,V=null,U=!1;if(t!==null&&Number.isFinite(t)){K=$(t);let T=f;if(t<=_)T=f,U=!1;else if(t>=y)T=b,U=!0;else{let G=(t-_)/Math.max(1,y-_);T=f+G*(b-f),U=!0}V=g(T)}return{width:300,height:128,padLeft:44,padRight:46,padTop:14,padBottom:24,xDomainMin:h,xDomainMax:x,rampEndVal:y,loPct:f,hiPct:b,xStart:r,xRampEnd:C,yMin:A,yMax:F,linePath:z,areaPath:P,liveX:K,liveY:V,liveActive:U}}var Ie=ae`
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
    appearance: none;
    font-family: inherit;
    min-height: 24px;
    cursor: pointer;
    transition: border-color 0.15s ease, background-color 0.15s ease;
  }

  button.us-live-chip:hover {
    border-color: var(--primary-color, #03a9f4);
    background: var(--mv-hover-bg);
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

  .us-write-tag.is-warn {
    color: var(--mv-warn-accent);
  }

  .us-write-tag.is-error {
    color: var(--error-color, #e53935);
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

  /* ── Collapsible Curve & 230V Disclosure Rows ───────────────────────────── */
  .us-disclosure-btn {
    appearance: none;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 8px;
    width: 100%;
    padding: 9px 11px;
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-s);
    font-weight: 600;
    cursor: pointer;
    text-align: start;
    transition: border-color 0.15s ease, background-color 0.15s ease;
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
    background: var(--mv-hover-bg);
  }

  .us-disclosure-btn .mv-chip:not(.is-ok):not(.is-warn):not(.is-info):not(.is-error) {
    background: var(--mv-surface-card);
  }

  .us-disclosure-left {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1 1 140px;
  }

  .us-disclosure-left > ha-icon {
    --mdc-icon-size: 18px;
    color: var(--secondary-text-color);
    flex-shrink: 0;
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

  .us-disclosure-right {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    margin-inline-start: auto;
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
    .us-disclosure-btn,
    .us-field-label-btn,
    button.us-live-chip {
      transition: none;
    }
  }
`;var Y=2e4,We=0;function Ke(s){if(typeof s=="string")return s.trim()||void 0;if(typeof s=="number"&&Number.isFinite(s))return String(s)}var ze={humidity_starting_point:"field_starting_point",humidity_min_level:"field_min_level",humidity_max_level:"field_max_level",co2_starting_point:"field_starting_point",co2_min_level:"field_min_level",co2_max_level:"field_max_level"},Ve={external_input_level:"field_external_input_level",external_input_on_delay:"field_external_input_on_delay",external_input_run_on:"field_external_input_run_on"},Ge=new Set(["humidity_min_level","humidity_max_level","co2_min_level","co2_max_level","external_input_level"]),Ae=class extends oe{constructor(){super();this._uid=`us${++We}`;this._curvesUserToggled=!1;this._extUserToggled=!1;this._appliedExpiryTimer=null;this._saveGen=0;this._appliedPreValue={};this._appliedAt={};this._config={},this._drafts={},this._editingRaw={},this._applied={},this._expandedCurves=new Set,this._extExpanded=!1,this._saving=!1,this._saveDone=0,this._saveTotal=0,this._actionError=null,this._ctrl=new ge(this,{subscribeType:"meltem_ventilation/subscribe_unit_settings",fallbackType:"meltem_ventilation/unit_settings",getParams:()=>{let e={language:this._lang()};return this._config.unit&&(e.unit=this._config.unit),this._config.entity&&(e.entity_id=this._config.entity),e},getWatchKey:()=>this._computeWatchKey(),onData:e=>{if(e.found&&Object.keys(this._applied).length>0){let i=Date.now(),t={...this._applied};for(let n of I(e)){if(!(n.key in t))continue;let o=O(n.write_status),a=this._appliedPreValue[n.key],m=a!==void 0&&n.value!==a,d=i-(this._appliedAt[n.key]??0)>Y;(n.value===t[n.key]||m||o||d)&&(delete t[n.key],delete this._appliedPreValue[n.key],delete this._appliedAt[n.key])}this._applied=t,this._syncAppliedExpiryTimer()}!this._extUserToggled&&e.found&&e.external_input_enabled&&!e.supports_humidity_control&&!e.supports_co2_control&&(this._extExpanded=!0)}})}static{this.styles=[ce,pe,ue,me,_e,he,Ie]}static{this.properties={_config:{state:!0},_drafts:{state:!0},_editingRaw:{state:!0},_applied:{state:!0},_expandedCurves:{state:!0},_extExpanded:{state:!0},_saving:{state:!0},_saveDone:{state:!0},_saveTotal:{state:!0},_actionError:{state:!0}}}static getStubConfig(){return N("meltem-unit-settings-card").stubConfig()}static getConfigForm(){return N("meltem-unit-settings-card").configForm?.()??{}}_clearAppliedExpiryTimer(){this._appliedExpiryTimer!==null&&(clearTimeout(this._appliedExpiryTimer),this._appliedExpiryTimer=null)}_syncAppliedExpiryTimer(){this._clearAppliedExpiryTimer();let e=Object.keys(this._applied);if(e.length===0||!this.isConnected)return;let i=Date.now(),t=Y;for(let n of e){let o=i-(this._appliedAt[n]??i);t=Math.min(t,Math.max(0,Y-o))}this._appliedExpiryTimer=setTimeout(()=>{this._appliedExpiryTimer=null,this._pruneExpiredApplied()},t+25),de(this._appliedExpiryTimer)}_pruneExpiredApplied(){let e=Object.keys(this._applied);if(e.length===0)return;let i=Date.now(),t={...this._applied},n=!1;for(let o of e)i-(this._appliedAt[o]??0)>=Y&&(delete t[o],delete this._appliedPreValue[o],delete this._appliedAt[o],n=!0);n&&(this._applied=t),this._syncAppliedExpiryTimer()}_defaultExpandedCurves(e){return e?new Set(["humidity","co2"]):new Set}_cancelTransientState(e){this._saveGen+=1,this._saving=!1,this._saveDone=0,this._saveTotal=0,this._editingRaw={},this._clearAppliedExpiryTimer(),e&&(this._drafts={},this._applied={},this._appliedPreValue={},this._appliedAt={},this._actionError=null,this._curvesUserToggled=!1,this._expandedCurves=this._defaultExpandedCurves(!!this._config.default_expand_curves),this._extUserToggled=!1,this._extExpanded=!1)}disconnectedCallback(){super.disconnectedCallback(),this._cancelTransientState(!1)}setConfig(e){let i=this._config,t=e||{},n=Ke(t.unit),o=Ke(t.entity),a=typeof t.default_expand_curves=="boolean"?t.default_expand_curves:void 0,m=typeof t.show_unit_badge=="boolean"?t.show_unit_badge:void 0;this._config={...e||{},unit:n,entity:o,show_unit_badge:m,default_expand_curves:a};let d=i.unit!==this._config.unit||i.entity!==this._config.entity,v=!!a;d?(this._cancelTransientState(!0),this._lastDefaultExpandCurves=v):(!this._curvesUserToggled||v!==this._lastDefaultExpandCurves)&&(this._expandedCurves=this._defaultExpandedCurves(v),this._lastDefaultExpandCurves=v),this._ctrl.resetForConfig(d)}set hass(e){this._ctrl.setHass(e)}get hass(){return this._ctrl.hass}getCardSize(){let e=this._ctrl.data;if(!e?.found)return re(N("meltem-unit-settings-card"),this._config);let i=e.supports_humidity_control,t=e.supports_co2_control,n=(i?1:0)+(t?1:0),o=(i&&this._expandedCurves.has("humidity")?1:0)+(t&&this._expandedCurves.has("co2")?1:0),a=n-o;return Math.max(3,2+Math.ceil(a*.5)+o*2+(this._extExpanded?1:0))}getGridOptions(){return se(N("meltem-unit-settings-card"))}_lang(){return ye(this._ctrl.hass,this._config.language)}_t(e,i){return J(ke,this._lang(),e,i)}_common(e){return J(xe,this._lang(),e)}_fieldLabel(e){let i=Ve[e];if(i)return this._common(i);let t=ze[e];return t?this._t(t):e}_scopedFieldLabel(e){let i=this._fieldLabel(e);return e.startsWith("humidity_")?`${this._t("humidity_curve_title")}: ${i}`:e.startsWith("co2_")?`${this._t("co2_curve_title")}: ${i}`:e.startsWith("external_input_")?`${this._t("external_input_title")}: ${i}`:i}_computeWatchKey(){let e=this._ctrl.hass?.states,i=this._ctrl.data;return!e||!i?.found?"":[...I(i).map(n=>n.entity_id),...Object.values(i.entities??{})].filter(n=>!!n).map(n=>e[n]?.state??"").join("|")}_clearEditingKey(e){if(!(e in this._editingRaw))return;let i={...this._editingRaw};delete i[e],this._editingRaw=i}_setDraft(e,i){this._actionError=null;let t={...this._drafts},n=e.key in this._applied?this._applied[e.key]:e.value;i===n?delete t[e.key]:t[e.key]=i,this._drafts=t}_onStep(e,i){this._clearEditingKey(e.key);let t=M(e,this._drafts,this._applied),n=Ee(e,t,i);this._setDraft(e,n)}_onNumberTyping(e,i){let t=i.target;t&&(this._editingRaw={...this._editingRaw,[e.key]:t.value})}_onNumberBlur(e,i){e.key in this._editingRaw&&this._onNumberInput(e,i)}_onNumberInput(e,i){this._clearEditingKey(e.key);let t=i.target,n=t?.value??"",o=Number(n);if(!Number.isFinite(o)||n.trim()===""){if(t){let m=M(e,this._drafts,this._applied);t.value=m!==null?String(m):""}return}let a=Te(e,o);this._setDraft(e,a),t&&t.value!==String(a)&&(t.value=String(a))}_discardChanges(){this._drafts={},this._editingRaw={},this._actionError=null}_toggleCurve(e){this._curvesUserToggled=!0;let i=new Set(this._expandedCurves);i.has(e)?i.delete(e):i.add(e),this._expandedCurves=i}_toggleExternalInput(){this._extUserToggled=!0,this._extExpanded=!this._extExpanded}_formatCurveSummary(e,i,t,n){let o=this._lang(),m=i!==null?e==="co2"?`${i} ppm`:R(i,0,o):"",d=t!==null&&n!==null?`${t}\u2013${R(n,0,o)}`:"";return m&&d?this._t("curve_summary",{start:m,range:d}):m?this._t("curve_summary_start_only",{start:m}):d}_worstSectionWriteIssue(e){let i=null;for(let t of e)if(O(t.write_status)){if(t.write_status==="failed")return"failed";i??=t.write_status}return i}async _saveChanges(){let e=this._ctrl.hass,i=this._ctrl.data;if(!e||!i?.found||!i.available||this._saving||ne(i,this._drafts,this._applied).length>0)return;let n=j(i,this._drafts,this._applied);if(n.length===0||n.some(h=>{let x=E(i,h);return!x||!B(i,x,this._drafts,this._applied)}))return;let o=Re(i,this._drafts,this._applied);if(o.length===0)return;let a=++this._saveGen,m={};for(let h of I(i))m[h.key]=h.value;this._saving=!0,this._saveDone=0,this._saveTotal=o.length,this._actionError=null;let d=0,v=[];try{for(let u of o){if(a!==this._saveGen||!this.isConnected)return;let _=this._ctrl.data,f=_?.found?E(_,u.key):void 0;if(!_?.found||!f||!B(_,f,this._drafts,this._applied)){this._actionError=this._t("save_aborted_offline");return}let b=_;if(await be(e,"number","set_value",{entity_id:u.entity_id,value:u.value}),a!==this._saveGen||!this.isConnected)return;d+=1,v.push(u.key),this._saveDone=d;let $={...this._drafts};delete $[u.key],this._drafts=$;let g=this._ctrl.data,y=g?.found?E(g,u.key):void 0,S=m[u.key]??null;if(g!==b&&y!==void 0&&(O(y.write_status)||y.value===u.value||S!==null&&y.value!==S)){if(u.key in this._applied){let k={...this._applied};delete k[u.key],delete this._appliedPreValue[u.key],delete this._appliedAt[u.key],this._applied=k}}else this._appliedPreValue[u.key]=S,this._appliedAt[u.key]=Date.now(),this._applied={...this._applied,[u.key]:u.value};this._syncAppliedExpiryTimer()}if(!this._ctrl.isSubscribed&&(await this._ctrl.refresh(),a!==this._saveGen||!this.isConnected))return;let h=this._ctrl.data,x=!!h?.found&&v.some(u=>O(E(h,u)?.write_status));fe(this._t(x?"toast_saved_with_issues":"toast_saved",{count:d}),{host:this,kind:x?"warning":"success"})}catch(h){if(a!==this._saveGen||!this.isConnected)return;this._actionError=ve(h,void 0,this._lang())}finally{a===this._saveGen&&(this._saving=!1)}}_formatIssue(e){if(e.kind==="min_exceeds_max"){let o=e.curve==="co2"?this._t("co2_curve_title"):this._t("humidity_curve_title");return this._t("validation_min_exceeds_max",{curve:o,min:e.min,max:e.max})}let i=this._lang(),t=e.unit==="%"&&!Z(i)?"":" ",n=e.unit?`${e.max}${t}${e.unit}`:String(e.max);return this._t("validation_out_of_range",{field:this._scopedFieldLabel(e.fieldKey??""),min:e.min,max_with_unit:n})}_renderWriteTag(e,i,t){if(!e||e==="superseded")return p;let n=this._common(e);if((e==="confirmed"||e==="pending")&&!i){let v=e==="confirmed"?"mdi:check-circle-outline":"mdi:progress-clock";return l`
        <span
          class="us-write-tag is-${e}"
          role="img"
          aria-label=${`${t}: ${n}`}
          title=${n}
        >
          <ha-icon icon=${v} aria-hidden="true"></ha-icon>
        </span>
      `}let o=e==="failed",a=o?"is-error":e==="confirmed"?"is-confirmed":e==="pending"?"is-pending":"is-warn",m=o?"mdi:alert-circle-outline":e==="confirmed"?"mdi:check-circle-outline":e==="pending"?"mdi:progress-clock":"mdi:alert-outline",d=i?`${n}: ${i}`:n;return l`
      <mv-tooltip
        class="us-write-tip ${a}"
        .text=${d}
        .label=${`${t}: ${n}`}
      >
        <ha-icon icon=${m} aria-hidden="true"></ha-icon>
      </mv-tooltip>
    `}_renderFieldControl(e,i,t,n,o,a){let m=this._lang(),d=M(e,this._drafts,this._applied),v=e.key in this._editingRaw?this._editingRaw[e.key]:d!==null?String(d):"",h=t.has(e.key),x=n.has(e.key),u=this._fieldLabel(e.key),_=this._scopedFieldLabel(e.key),f=e.entity_id,b=o||!e.enabled||!f||this._saving,$=Ge.has(e.key)?Me(d,i):null,g=e.unit==="%"&&!Z(m)?"":" ",y=`${e.min_value}\u2013${e.max_value}${e.unit?`${g}${e.unit}`:""}`,S=Math.max(2,v.length)+.6,r=`${this._uid}-foot-${e.key}`,k=x?`${r} ${a}`:r;return l`
      <div
        class="us-field ${h?"is-dirty":""} ${x?"is-invalid":""}"
        role="group"
        aria-label=${_}
      >
        <div class="us-field-head">
          ${f?l`
                  <button
                    type="button"
                    class="us-field-label-btn"
                    aria-label=${`${_}${q(this._lang())}${this._common("open_details")}`}
                    title=${u}
                    @click=${()=>Q(this,f)}
                  >
                    <span class="us-field-label-text">${u}</span>
                    <ha-icon
                      class="mv-drill-icon"
                      icon="mdi:chevron-right"
                      aria-hidden="true"
                    ></ha-icon>
                  </button>
                `:l`<span class="us-field-label" title=${u}>${u}</span>`}
          ${h?l`<span class="us-dirty-dot" aria-hidden="true"></span>`:p}
        </div>
        <div class="us-stepper">
          <button
            type="button"
            class="us-step-btn"
            aria-label=${this._t("decrease_value",{field:_})}
            ?disabled=${b||d!==null&&d<=e.min_value}
            @click=${()=>this._onStep(e,-1)}
          >
            <ha-icon icon="mdi:minus" aria-hidden="true"></ha-icon>
          </button>
          <label class="us-num-wrap" title=${y}>
            <span class="us-num-inner">
              <input
                type="number"
                class="us-num-input"
                aria-label=${_}
                aria-invalid=${x?"true":p}
                aria-describedby=${k}
                min=${e.min_value}
                max=${e.max_value}
                step=${e.step}
                style=${`width: ${S}ch`}
                .value=${le(v)}
                placeholder="—"
                ?disabled=${b}
                @input=${C=>this._onNumberTyping(e,C)}
                @blur=${C=>this._onNumberBlur(e,C)}
                @change=${C=>this._onNumberInput(e,C)}
              />
              ${e.unit?l`<span class="us-num-unit" aria-hidden="true">${e.unit}</span>`:p}
            </span>
          </label>
          <button
            type="button"
            class="us-step-btn"
            aria-label=${this._t("increase_value",{field:_})}
            ?disabled=${b||d!==null&&d>=e.max_value}
            @click=${()=>this._onStep(e,1)}
          >
            <ha-icon icon="mdi:plus" aria-hidden="true"></ha-icon>
          </button>
        </div>
        <div class="us-field-foot">
          <span id=${r} class=${$!==null?"us-m3h-hint":""}>
            ${$!==null?this._t("level_m3h_hint",{m3h:$}):y}
          </span>
          ${this._renderWriteTag(e.write_status,e.write_status_detail,_)}
        </div>
      </div>
    `}_renderCurveSection(e,i,t,n,o,a,m){let d=this._lang(),v=e==="co2",h=this._expandedCurves.has(e),x=`${this._uid}-${e}-body`,u=v?"var(--mv-co2-color, #8b5cf6)":"var(--mv-supply-color, #0288d1)",_=`${this._uid}-${e}-grad`,f=i.find(w=>w.key===`${e}_starting_point`),b=i.find(w=>w.key===`${e}_min_level`),$=i.find(w=>w.key===`${e}_max_level`),g=f?M(f,this._drafts,this._applied):null,y=b?M(b,this._drafts,this._applied):null,S=$?M($,this._drafts,this._applied):null,r=Fe(e,g,y,S,t),k=n.available&&Ce(e,n.operation_mode),C=i.some(w=>o.has(w.key)),A=i.some(w=>a.has(w.key)),F=this._worstSectionWriteIssue(i),H=A?"is-invalid":C?"is-dirty":"",z=this._formatCurveSummary(e,g,y,S),P=t!==null?v?`${Math.round(t)} ppm`:R(t,0,d):"",K=P?this._t("curve_live_badge",{value:P}):"",V=v?n.entities?.co2_extract_air:n.entities?.humidity_extract_air,U=this._t(v?"curve_aria_co2":"curve_aria_humidity",{start:g??"\u2014",min:y??"\u2014",max:S??"\u2014"}),T=g!==null?v?`${g} ppm`:R(g,0,d):"\u2014",G=v?`${r.xDomainMin}`:R(r.xDomainMin,0,d),Pe=v?`${r.xDomainMax} ppm`:R(r.xDomainMax,0,d),D=r.width-r.padRight,Ue=r.xStart-r.padLeft>(v?62:48),De=D-r.xStart>(v?88:56),Le=Math.abs(r.yMin-r.yMax)>=13,L=r.liveActive?"var(--warning-color, #f59e0b)":"var(--mv-outdoor-color, #26a69a)";return l`
      <div class="us-section" style="--us-accent:${u}">
        <button
          type="button"
          class="us-disclosure-btn ${H}"
          data-curve=${e}
          aria-expanded=${h?"true":"false"}
          aria-controls=${h?x:p}
          @click=${()=>this._toggleCurve(e)}
        >
          <span class="us-disclosure-left">
            <ha-icon
              class="us-curve-icon"
              icon=${v?"mdi:molecule-co2":"mdi:water-percent"}
              aria-hidden="true"
            ></ha-icon>
            <span class="us-disclosure-text">
              <span class="us-disclosure-title-row">
                <span class="us-disclosure-title">
                  ${this._t(v?"co2_curve_title":"humidity_curve_title")}
                </span>
                ${k?l`<span class="mv-chip is-compact is-ok">
                        ${this._common("active")}
                      </span>`:p}
                ${C?l`<span class="us-dirty-dot" aria-hidden="true"></span>`:p}
                ${A?l`
                        <ha-icon
                          class="us-row-issue-icon is-error"
                          icon="mdi:alert-circle-outline"
                          aria-hidden="true"
                        ></ha-icon>
                      `:!h&&F?l`
                          <ha-icon
                            class="us-row-issue-icon ${F==="failed"?"is-error":"is-warn"}"
                            icon=${F==="failed"?"mdi:alert-circle-outline":"mdi:alert-outline"}
                            aria-hidden="true"
                          ></ha-icon>
                          <span class="mv-sr-only">${this._common(F)}</span>
                        `:p}
              </span>
              ${z?l`<span class="us-disclosure-sub">${z}</span>`:p}
            </span>
          </span>
          <span class="us-disclosure-right">
            ${!h&&P?l`
                    <span class="mv-chip is-compact ${r.liveActive?"is-warn":""}">
                      <span
                        class="us-live-dot"
                        style=${`background:${L}`}
                        aria-hidden="true"
                      ></span>
                      <span>${P}</span>
                    </span>
                  `:p}
            <ha-icon
              class="us-chevron"
              icon=${h?"mdi:chevron-up":"mdi:chevron-down"}
              aria-hidden="true"
            ></ha-icon>
          </span>
        </button>

        ${h?l`
                <div id=${x} class="us-disclosure-body">
                  <div class="us-curve-wrap">
                    ${K?l`
                            <div class="us-curve-plot-head">
                              ${V?l`
                                      <button
                                        type="button"
                                        class="mv-chip us-live-chip ${r.liveActive?"is-warn":""}"
                                        aria-label=${`${K}${q(d)}${this._common("open_details")}`}
                                        @click=${()=>Q(this,V)}
                                      >
                                        <span
                                          class="us-live-dot"
                                          style=${`background:${L}`}
                                          aria-hidden="true"
                                        ></span>
                                        <span>${K}</span>
                                      </button>
                                    `:l`
                                      <span class="mv-chip ${r.liveActive?"is-warn":""}">
                                        <span
                                          class="us-live-dot"
                                          style=${`background:${L}`}
                                          aria-hidden="true"
                                        ></span>
                                        <span>${K}</span>
                                      </span>
                                    `}
                            </div>
                          `:p}
                    <svg
                      class="us-curve-svg"
                      viewBox="0 0 ${r.width} ${r.height}"
                      role="img"
                      aria-label=${U}
                    >
                      <defs>
                        <linearGradient id=${_} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stop-color=${u} stop-opacity="0.24" />
                          <stop offset="100%" stop-color=${u} stop-opacity="0.02" />
                        </linearGradient>
                      </defs>

                      ${[0,50,100].map(w=>{let X=r.padTop+(1-w/100)*(r.height-r.padTop-r.padBottom);return W`
                          <line
                            x1=${r.padLeft}
                            x2=${r.width-r.padRight}
                            y1=${X.toFixed(1)}
                            y2=${X.toFixed(1)}
                            stroke="var(--divider-color, rgba(127, 127, 127, 0.24))"
                            stroke-width="1"
                          />
                          <text class="us-svg-label" x=${r.padLeft-4} y=${(X+3.5).toFixed(1)} text-anchor="end">
                            ${R(w,0,d)}
                          </text>
                        `})}

                      <path d=${r.areaPath} fill="url(#${_})" />

                      <line
                        x1=${r.padLeft}
                        x2=${D}
                        y1=${r.yMax.toFixed(1)}
                        y2=${r.yMax.toFixed(1)}
                        stroke=${u}
                        stroke-width="1"
                        stroke-dasharray="2 3"
                        opacity="0.45"
                      />
                      <text
                        class="us-svg-level"
                        x=${D+4}
                        y=${(r.yMax+3.5).toFixed(1)}
                        text-anchor="start"
                      >
                        ${R(Math.round(r.hiPct),0,d)}
                      </text>
                      ${Le?W`
                              <line
                                x1=${r.padLeft}
                                x2=${D}
                                y1=${r.yMin.toFixed(1)}
                                y2=${r.yMin.toFixed(1)}
                                stroke=${u}
                                stroke-width="1"
                                stroke-dasharray="2 3"
                                opacity="0.35"
                              />
                              <text
                                class="us-svg-level"
                                x=${D+4}
                                y=${(r.yMin+3.5).toFixed(1)}
                                text-anchor="start"
                              >
                                ${R(Math.round(r.loPct),0,d)}
                              </text>
                            `:p}

                      <line
                        x1=${r.xStart.toFixed(1)}
                        x2=${r.xStart.toFixed(1)}
                        y1=${r.padTop}
                        y2=${r.height-r.padBottom}
                        stroke=${u}
                        stroke-width="1.2"
                        stroke-dasharray="3 3"
                        opacity="0.7"
                      />

                      <path
                        d=${r.linePath}
                        fill="none"
                        stroke=${u}
                        stroke-width="2.5"
                        stroke-linejoin="round"
                        stroke-linecap="round"
                      />

                      ${Ue?W`
                              <text
                                class="us-svg-label"
                                x=${r.padLeft}
                                y=${r.height-5}
                                text-anchor="start"
                              >
                                ${G}
                              </text>
                            `:p}

                      <text
                        class="us-svg-trigger"
                        x=${r.xStart.toFixed(1)}
                        y=${r.height-5}
                        text-anchor="middle"
                      >
                        ${T}
                      </text>

                      ${De?W`
                              <text
                                class="us-svg-label"
                                x=${D}
                                y=${r.height-5}
                                text-anchor="end"
                              >
                                ${Pe}
                              </text>
                            `:p}

                      ${r.liveX!==null&&r.liveY!==null?W`
                              <line
                                x1=${r.liveX.toFixed(1)}
                                x2=${r.liveX.toFixed(1)}
                                y1=${r.padTop}
                                y2=${r.height-r.padBottom}
                                stroke=${L}
                                stroke-width="1.6"
                                opacity="0.92"
                              />
                              <polygon
                                points="${(r.liveX-3.5).toFixed(1)},${r.padTop-4} ${(r.liveX+3.5).toFixed(1)},${r.padTop-4} ${r.liveX.toFixed(1)},${r.padTop+1}"
                                fill=${L}
                              />
                              <circle
                                cx=${r.liveX.toFixed(1)}
                                cy=${r.liveY.toFixed(1)}
                                r="4.5"
                                fill=${L}
                                stroke="var(--ha-card-background, #fff)"
                                stroke-width="1.8"
                              />
                            `:p}
                    </svg>
                  </div>

                  <div class="us-fields-grid">
                    ${i.map(w=>this._renderFieldControl(w,n.max_airflow,o,a,!n.available||!n.control_settings_available,m))}
                  </div>
                </div>
              `:p}
      </div>
    `}_renderExternalInputSection(e,i,t,n){let o=e.external_input_settings.filter(_=>_.enabled),a=o.length<e.external_input_settings.length,m=e.external_input_enabled&&o.every(_=>_.value===null),d=o.some(_=>i.has(_.key)),v=o.some(_=>t.has(_.key)),h=this._worstSectionWriteIssue(o),x=v?"is-invalid":d?"is-dirty":"",u=`${this._uid}-ext-body`;return l`
      <div class="us-section">
        <button
          type="button"
          class="us-disclosure-btn ${x}"
          data-section="external_input"
          aria-expanded=${this._extExpanded?"true":"false"}
          aria-controls=${this._extExpanded?u:p}
          @click=${this._toggleExternalInput}
        >
          <span class="us-disclosure-left">
            <ha-icon icon="mdi:electric-switch" aria-hidden="true"></ha-icon>
            <span class="us-disclosure-title-row">
              <span class="us-disclosure-title">${this._t("external_input_title")}</span>
              ${d?l`<span class="us-dirty-dot" aria-hidden="true"></span>`:p}
              ${v?l`
                      <ha-icon
                        class="us-row-issue-icon is-error"
                        icon="mdi:alert-circle-outline"
                        aria-hidden="true"
                      ></ha-icon>
                    `:!this._extExpanded&&h?l`
                        <ha-icon
                          class="us-row-issue-icon ${h==="failed"?"is-error":"is-warn"}"
                          icon=${h==="failed"?"mdi:alert-circle-outline":"mdi:alert-outline"}
                          aria-hidden="true"
                        ></ha-icon>
                        <span class="mv-sr-only">${this._common(h)}</span>
                      `:p}
            </span>
          </span>
          <span class="us-disclosure-right">
            <span class="mv-chip is-compact ${e.external_input_enabled?"is-info":""}">
              ${e.external_input_enabled?this._t("external_input_badge_enabled"):this._common("optional")}
            </span>
            <ha-icon
              class="us-chevron"
              icon=${this._extExpanded?"mdi:chevron-up":"mdi:chevron-down"}
              aria-hidden="true"
            ></ha-icon>
          </span>
        </button>

        ${this._extExpanded?l`
                <div id=${u} class="us-disclosure-body">
                  ${e.external_input_enabled?l`
                          ${m?l`
                                  <div class="mv-empty-state">
                                    <ha-icon icon="mdi:clock-outline" aria-hidden="true"></ha-icon>
                                    <span>${this._t("external_input_waiting")}</span>
                                  </div>
                                `:p}
                          <div class="us-fields-grid">
                            ${o.map(_=>this._renderFieldControl(_,e.max_airflow,i,t,!e.available||_.value===null,n))}
                          </div>
                          ${a&&e.device_url?l`
                                  <div class="us-optin-box">
                                    <span class="us-optin-text">
                                      ${this._t("external_input_partial_hint")}
                                    </span>
                                    <button
                                      type="button"
                                      class="mv-btn-secondary"
                                      @click=${()=>ee(e.device_url??void 0)}
                                    >
                                      <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                                      <span>${this._t("open_device_settings")}</span>
                                    </button>
                                  </div>
                                `:p}
                        `:l`
                          <div class="us-optin-box">
                            <span class="us-optin-text">
                              ${this._t("external_input_disabled_hint")}
                            </span>
                            ${e.device_url?l`
                                    <button
                                      type="button"
                                      class="mv-btn-secondary"
                                      @click=${()=>ee(e.device_url??void 0)}
                                    >
                                      <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                                      <span>${this._t("open_device_settings")}</span>
                                    </button>
                                  `:p}
                          </div>
                        `}
                </div>
              `:p}
      </div>
    `}render(){let e=this._ctrl.data,i=this._ctrl.error;if(i&&!e)return l`
        <ha-card>${$e(i,this._common("retry"),this._ctrl.retry)}</ha-card>
      `;if(!e){let g=this._config.default_expand_curves?[18,104,64]:[18,48,48,40];return l`
        <ha-card>${Se(g,this._common("loading"))}</ha-card>
      `}if(!e.found)return l`
        <ha-card>${te(this._common("unit_not_found"),"mdi:tune-variant")}</ha-card>
      `;let t=j(e,this._drafts,this._applied),n=new Set(t),o=ne(e,this._drafts,this._applied),a=new Set;for(let g of o)g.fieldKey&&a.add(g.fieldKey),g.kind==="min_exceeds_max"&&g.curve&&(a.add(`${g.curve}_min_level`),a.add(`${g.curve}_max_level`));let m=e.available&&t.length>0&&o.length===0&&t.every(g=>{let y=E(e,g);return!!(y&&B(e,y,this._drafts,this._applied))}),d=e.supports_humidity_control||e.supports_co2_control,v=e.supports_humidity_control&&this._expandedCurves.has("humidity")||e.supports_co2_control&&this._expandedCurves.has("co2"),h=this._config.show_unit_badge!==!1,x=this._config.show_profile_badge!==!1,u=`${this._uid}-validation-alert`,_=e.operation_mode==="manual"||e.operation_mode==="unbalanced",f=e.operation_mode==="off"||e.operation_mode==="inactive",b=d&&e.available&&e.control_settings_available?_?"mode_chip_manual":f?"mode_chip_off":null:null,$=v&&d&&e.available&&e.control_settings_available?_?"manual_mode_hint":f?"off_mode_hint":null:null;return l`
      <ha-card>
        ${this._config.show_header!==!1?l`
                <div class="mv-card-header">
                  <span class="mv-card-title">
                    <ha-icon icon="mdi:tune-variant" aria-hidden="true"></ha-icon>
                    <span>${this._t("title")}</span>
                  </span>
                  ${b||h&&e.name||x&&e.profile_label?l`
                          <span class="us-header-meta">
                            ${b?l`<span class="mv-chip is-compact is-muted us-mode-chip"
                                    >${this._t(b)}</span
                                  >`:p}
                            ${h&&e.name?l`<span class="mv-chip is-compact us-unit-name"
                                    ><span class="mv-chip-truncate">${e.name}</span></span
                                  >`:p}
                            ${x&&e.profile_label?l`<span class="mv-chip">${e.profile_label}</span>`:p}
                          </span>
                        `:p}
                </div>
              `:p}

        <div class="mv-stack">
          ${we(i,this._common("retry"),this._ctrl.retry)}
          ${e.available?d&&!e.control_settings_available?l`
                    <div class="mv-alert-stack" role="status" aria-live="polite">
                      <div class="mv-alert-row sev-warning">
                        <ha-icon
                          class="mv-alert-row-icon"
                          icon="mdi:clock-alert-outline"
                          aria-hidden="true"
                        ></ha-icon>
                        <div class="mv-alert-row-text">
                          <span class="mv-alert-row-title">${this._t("control_unavailable")}</span>
                        </div>
                      </div>
                    </div>
                  `:p:l`
                  <div class="mv-alert-stack" role="status" aria-live="polite">
                    <div class="mv-alert-row sev-error">
                      <ha-icon
                        class="mv-alert-row-icon"
                        icon="mdi:lan-disconnect"
                        aria-hidden="true"
                      ></ha-icon>
                      <div class="mv-alert-row-text">
                        <span class="mv-alert-row-title">${this._t("unit_offline")}</span>
                      </div>
                    </div>
                  </div>
                `}
          ${$?l`
                  <div class="mv-alert-row sev-info" role="status">
                    <ha-icon
                      class="mv-alert-row-icon"
                      icon="mdi:information-outline"
                      aria-hidden="true"
                    ></ha-icon>
                    <div class="mv-alert-row-text">
                      <span class="us-mode-hint-text">${this._t($)}</span>
                    </div>
                  </div>
                `:p}

          ${o.length>0?l`
                  <div id=${u} class="mv-alert-stack" role="alert">
                    ${o.map(g=>l`
                        <div class="mv-alert-row sev-error">
                          <ha-icon
                            class="mv-alert-row-icon"
                            icon="mdi:alert-circle-outline"
                            aria-hidden="true"
                          ></ha-icon>
                          <div class="mv-alert-row-text">
                            <span class="mv-alert-row-title">${this._formatIssue(g)}</span>
                          </div>
                        </div>
                      `)}
                  </div>
                `:p}

          ${this._actionError?l`
                  <div class="mv-error-box" role="alert">
                    <span class="mv-error-msg">
                      <ha-icon icon="mdi:alert-outline" aria-hidden="true"></ha-icon>
                      <span>${this._actionError}</span>
                    </span>
                    <span class="us-error-actions">
                      ${t.length>0?l`
                              <button
                                type="button"
                                class="mv-retry-btn"
                                ?disabled=${this._saving||!m}
                                @click=${()=>{this._saveChanges()}}
                              >
                                <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
                                <span>${this._common("retry")}</span>
                              </button>
                            `:p}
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
                `:p}

          ${d?l`
                  <div
                    class="us-curves-grid ${e.supports_humidity_control&&e.supports_co2_control?"has-two":""}"
                  >
                    ${e.supports_humidity_control?this._renderCurveSection("humidity",e.humidity_settings,e.humidity_extract_air,e,n,a,u):p}
                    ${e.supports_co2_control?this._renderCurveSection("co2",e.co2_settings,e.co2_extract_air,e,n,a,u):p}
                  </div>
                `:te(this._t("unsupported_curves"))}

          ${this._renderExternalInputSection(e,n,a,u)}

          ${t.length>0||this._saving?l`
                  <div
                    class="mv-confirm-bar ${o.length>0?"is-danger":""}"
                    role="region"
                    aria-label=${this._t("save_changes")}
                  >
                    <span class="us-save-summary">
                      ${this._saving?this._t("saving_progress",{done:this._saveDone,total:this._saveTotal}):this._t("unsaved_changes",{count:t.length})}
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
                `:p}
        </div>
      </ha-card>
    `}};export{Ae as MeltemUnitSettingsCard};
