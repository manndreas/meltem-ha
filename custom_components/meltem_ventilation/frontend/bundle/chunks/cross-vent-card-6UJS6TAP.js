// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as lt,b as _e,c as ct,d as dt,e as ut,g as ce,h as vt,i as mt,j as pt,k as ft,l as ht,m as _t,n as de,o as yt}from"./chunk-4CETGDGF.js";import{d as Ke}from"./chunk-JPR4MEZX.js";import"./chunk-H4JNQIMF.js";import"./chunk-77XGJMW3.js";import{a as ot}from"./chunk-KEK3GS4B.js";import"./chunk-BXOSHFAV.js";import{a as We,c as Ge,f as tt,l as nt}from"./chunk-FXKLJPTE.js";import{A as Oe,Aa as G,B as He,Ba as le,C as ze,E as Ne,H as fe,K as M,M as qe,P as je,S as Ye,T as E,V as Qe,W as Xe,X as z,Y as Ze,Z as Je,aa as oe,b as Me,ba as O,c as h,f as w,ha as Z,ia as he,ja as et,p as pe,ra as J,s as Ee,ta as at,u as Te,va as st,w as Ue,x as Be,y as Ie,ya as it,z as De,za as rt}from"./chunk-W6QFGIZO.js";import{d as Le}from"./chunk-Y2RHQXOF.js";import{C as X,F as K,a as g,c as me,e as R,f as L,g as Y,m as Pe,n as re,u as H,x as Q}from"./chunk-25MXKWEI.js";var T={en:{title:"Cross-ventilation studio",status_blocked:"Check setup",need_two_units:"Cross-ventilation requires at least two configured Meltem ventilation units.",suggestions_label:"Suggestions",suggestion_summer_cooling:"Cool warmest rooms",suggestion_summer_detail:"{warmest} (outdoor {outdoor})",suggestion_air_quality:"Purge stale air",suggestion_air_quality_co2:"{co2} ppm",suggestion_air_quality_both:"{co2} ppm \xB7 {humidity}",suggestion_draft_only:"fills draft only",presets_label:"Scene presets",presets_and_favorites_label:"Presets & favorites",favorites_label:"Saved favorites",favorite_save_btn:"Save favorite",favorite_limit_reached:"Max {max} favorites",favorite_name_label:"Favorite name",favorite_name_placeholder:"e.g. Summer night",favorite_save_confirm:"Save",favorite_delete_aria:"Delete favorite {name}",toast_favorite_saved:"Favorite \u201C{name}\u201D saved",toast_favorite_deleted:"Favorite \u201C{name}\u201D removed",toast_favorite_storage_error:"Could not update favorites in browser storage",toast_favorite_missing_units:"Favorite \u201C{name}\u201D: {count} saved units no longer available",toast_favorite_missing_units_one:"Favorite \u201C{name}\u201D: 1 saved unit no longer available",role_neutral:"Unchanged",unit_live_flow_aria:"Supply {supply} m\xB3/h, Extract {extract} m\xB3/h",slider_limit_hint:"max {max} m\xB3/h",slider_limit_exceeded:"Target exceeds maximum feasible setting of {max} m\xB3/h.",frost_badge:"Frost protection",airflow_label:"Target airflow per unit",airflow_label_balanced:"Base airflow (auto-balanced)",balance_toggle:"Auto-balance total flow",balance_tooltip:"Balances total supply and extract airflow across uneven group sizes (e.g. 2 supply units vs. 1 extract unit).",balance_tooltip_label:"About auto-balance total flow",swap_direction:"Swap direction",preview_heading:"Distribution preview",preview_empty:"Assign at least one supply unit and one extract unit to preview airflow distribution.",preview_overpressure:"Overpressure",preview_underpressure:"Underpressure",preview_auto_balance_off:"Auto-balance off",preview_pill_aria:"{unit}: {role} {flow} m\xB3/h",preview_pill_overloaded_aria:"{unit}: {role} {flow} m\xB3/h, exceeds max {max} m\xB3/h",neutral_unbalanced_note:"Not included ({units}): current unbalanced flow remains unchanged.",issue_gateway_offline:"Meltem gateway is disconnected \u2014 cross-ventilation commands cannot be sent right now.",issue_write_failed:"Last command not confirmed: {units}.",issue_frost:"Frost protection active on {units} \u2014 one-sided airflow is locked by the unit.",issue_capacity:"Maximum airflow exceeded: {units}. Maximum feasible setting: {max} m\xB3/h.",issue_capacity_impossible:"Maximum airflow exceeded with this group ratio: {units}.",issue_offline:"Currently unavailable: {units} \u2014 commands may be rejected.",issue_device_missing:"Device registry entry missing for {units}.",apply_max_btn:"Use {max} m\xB3/h",start_btn:"Start cross-ventilation",starting:"Starting cross-ventilation\u2026",update_btn:"Update cross-ventilation",updating:"Updating cross-ventilation\u2026",resume_balanced_btn:"All balanced ({value} m\xB3/h)",resuming:"Restoring balanced mode\u2026",resuming_sensor:"Switching to sensor control\u2026",active_banner_pending:"Confirming via Modbus\u2026",toast_started:"Cross-ventilation sent ({supply}\xA0\u2191 / {extract}\xA0\u2193 m\xB3/h)",toast_resumed:"Balanced ventilation ({value} m\xB3/h) sent",reset_draft:"Reset",favorite_delete_confirm:"Delete favorite \u201C{name}\u201D?",favorites_browser_local:"Saved in this browser",unbalanced_safety_warning:"Unbalanced airflow ({delta} m\xB3/h) can cause underpressure \u2014 verify fireplace/flue safety.",retry_write:"Retry"},de:{title:"Querl\xFCftungs-Studio",status_blocked:"Auswahl pr\xFCfen",need_two_units:"F\xFCr Querl\xFCftung werden mindestens zwei eingerichtete Meltem-L\xFCftungsger\xE4te ben\xF6tigt.",suggestions_label:"Vorschl\xE4ge",suggestion_summer_cooling:"W\xE4rmste R\xE4ume k\xFChlen",suggestion_summer_detail:"{warmest} (au\xDFen {outdoor})",suggestion_air_quality:"Verbrauchte Luft abf\xFChren",suggestion_air_quality_co2:"{co2}\xA0ppm",suggestion_air_quality_both:"{co2}\xA0ppm \xB7 {humidity}",suggestion_draft_only:"\xFCbernimmt nur in den Entwurf",presets_label:"Szenenvorlagen",presets_and_favorites_label:"Vorlagen & Favoriten",favorites_label:"Gespeicherte Favoriten",favorite_save_btn:"Als Favorit speichern",favorite_limit_reached:"Max.\xA0{max} Favoriten",favorite_name_label:"Favoritenname",favorite_name_placeholder:"z.\xA0B. Sommernacht",favorite_save_confirm:"Speichern",favorite_delete_aria:"Favorit {name} l\xF6schen",toast_favorite_saved:"Favorit \u201E{name}\u201C gespeichert",toast_favorite_deleted:"Favorit \u201E{name}\u201C entfernt",toast_favorite_storage_error:"Favoriten konnten im Browser nicht aktualisiert werden",toast_favorite_missing_units:"Favorit \u201E{name}\u201C: {count} gespeicherte Ger\xE4te nicht mehr vorhanden",toast_favorite_missing_units_one:"Favorit \u201E{name}\u201C: 1 gespeichertes Ger\xE4t nicht mehr vorhanden",role_neutral:"Unver\xE4ndert",unit_live_flow_aria:"Zuluft {supply}\xA0m\xB3/h, Abluft {extract}\xA0m\xB3/h",slider_limit_hint:"max.\xA0{max}\xA0m\xB3/h",slider_limit_exceeded:"Zielwert \xFCberschreitet das Maximum von {max}\xA0m\xB3/h.",frost_badge:"Frostschutz",airflow_label:"Ziel-Luftstrom pro Ger\xE4t",airflow_label_balanced:"Basis-Luftstrom (ausgeglichen)",balance_toggle:"Gesamtluftstrom automatisch ausgleichen",balance_tooltip:"Gleicht Gesamtzuluft und Gesamtabluft bei ungleich gro\xDFen Gruppen automatisch an (z.\xA0B. 2\xD7 Zuluft gegen 1\xD7 Abluft).",balance_tooltip_label:"Info zu \u201EGesamtluftstrom automatisch ausgleichen\u201C",swap_direction:"Richtung umkehren",preview_heading:"Verteilungsvorschau",preview_empty:"Mindestens ein Zuluft- und ein Abluftger\xE4t zuweisen, um die Verteilung zu berechnen.",preview_overpressure:"\xDCberdruck",preview_underpressure:"Unterdruck",preview_auto_balance_off:"Ausgleich aus",preview_pill_aria:"{unit}: {role} {flow}\xA0m\xB3/h",preview_pill_overloaded_aria:"{unit}: {role} {flow}\xA0m\xB3/h, \xFCberschreitet max.\xA0{max}\xA0m\xB3/h",neutral_unbalanced_note:"Unver\xE4ndert ({units}): aktueller unbalancierter Luftstrom bleibt bestehen.",issue_gateway_offline:"Meltem-Gateway ist getrennt \u2013 Querl\xFCftungsbefehle k\xF6nnen derzeit nicht gesendet werden.",issue_write_failed:"Letzter Befehl nicht best\xE4tigt: {units}.",issue_frost:"Frostschutz aktiv bei {units} \u2013 einseitiger Betrieb ist vom Ger\xE4t gesperrt.",issue_capacity:"Maximaler Luftstrom \xFCberschritten: {units}. Maximal m\xF6glich: {max}\xA0m\xB3/h.",issue_capacity_impossible:"Maximaler Luftstrom bei diesem Gruppenverh\xE4ltnis \xFCberschritten: {units}.",issue_offline:"Derzeit nicht erreichbar: {units} \u2013 Befehle k\xF6nnen abgelehnt werden.",issue_device_missing:"Ger\xE4teeintrag fehlt f\xFCr {units}.",apply_max_btn:"{max}\xA0m\xB3/h \xFCbernehmen",start_btn:"Querl\xFCftung starten",starting:"Querl\xFCftung wird gestartet\u2026",update_btn:"Querl\xFCftung aktualisieren",updating:"Querl\xFCftung wird aktualisiert\u2026",resume_balanced_btn:"Alle ausgeglichen ({value}\xA0m\xB3/h)",resuming:"Ausgeglichener Betrieb wird hergestellt\u2026",resuming_sensor:"Sensorregelung wird aktiviert\u2026",active_banner_pending:"Warten auf Modbus-Best\xE4tigung\u2026",toast_started:"Querl\xFCftung gesendet ({supply}\xA0\u2191 / {extract}\xA0\u2193\xA0m\xB3/h)",toast_resumed:"Ausgeglichene L\xFCftung ({value}\xA0m\xB3/h) gesendet",reset_draft:"Zur\xFCcksetzen",favorite_delete_confirm:"Favorit \u201E{name}\u201C l\xF6schen?",favorites_browser_local:"In diesem Browser gespeichert",unbalanced_safety_warning:"Unausgeglichener Luftstrom ({delta}\xA0m\xB3/h) kann Unterdruck erzeugen \u2013 Kamin-/Feuerst\xE4ttensicherheit pr\xFCfen.",retry_write:"Erneut versuchen"}};var W=30,P=5,B=40,ge=1,un=100,vn=22.5,mn=8,pn=1.5,fn=.5,ye=1e-9,Vt=900,At=65;function gt(s){return typeof s=="object"&&s!==null&&!Array.isArray(s)}function U(s){return Number.isFinite(s)?Math.max(0,Math.floor(s)):0}function N(s){return Math.min(un,Math.max(ge,Math.round(s)))}function q(s){if(typeof s=="string"){let t=s.trim();return t?[t]:[]}if(!Array.isArray(s))return;let n=new Set,e=[];for(let t of s){if(typeof t!="string")continue;let a=t.trim();!a||n.has(a)||(n.add(a),e.push(a))}return e}function kt(s){let n=s.supply_air_flow,e=s.extract_air_flow;return!g(n)||!g(e)?{role:"neutral",flow:0}:n>0&&e===0?{role:"supply",flow:n}:e>0&&n===0?{role:"extract",flow:e}:{role:"neutral",flow:0}}function $t(s){if(!gt(s))throw new Error("Invalid configuration");let n;if(Array.isArray(s.presets)){n=[];for(let e of s.presets){if(!gt(e)||typeof e.name!="string"||!e.name.trim())continue;let t=q(e.supply_units),a=q(e.extract_units);n.push({name:e.name.trim(),...t!==void 0?{supply_units:t}:{},...a!==void 0?{extract_units:a}:{},...g(e.airflow)?{airflow:N(e.airflow)}:{},...typeof e.balance_airflow=="boolean"?{balance_airflow:e.balance_airflow}:{}})}}return{...typeof s.type=="string"&&s.type.trim()?{type:s.type.trim()}:{},...typeof s.show_header=="boolean"?{show_header:s.show_header}:{},...g(s.default_airflow)?{default_airflow:N(s.default_airflow)}:{},...typeof s.default_balance_airflow=="boolean"?{default_balance_airflow:s.default_balance_airflow}:{},...typeof s.language=="string"&&s.language.trim()?{language:s.language.trim()}:{},...n!==void 0?{presets:n}:{}}}function bt(s,n){let e=n.length;if(e===0)return[];let t=Number.isFinite(s)?Math.max(0,Math.floor(s)):0,a=Math.floor(t/e),i=t-a*e,o=Array(e).fill(a);if(i===0)return o;let r=n.map((l,c)=>({cap:U(l),index:c})).sort((l,c)=>c.cap!==l.cap?c.cap-l.cap:l.index-c.index);for(let l=0;l<i;l+=1)o[r[l].index]+=1;return o}function wt(s){let n=s.length,e=[...s].sort((a,i)=>i-a),t=Number.POSITIVE_INFINITY;for(let a=0;a<n;a+=1){let i=n*e[a]+a;i<t&&(t=i)}return t}function hn(s,n,e){if(s.length===0||n.length===0)return 0;let t=s.map(U),a=n.map(U);if(!e)return Math.min(...t,...a);let i=Math.max(t.length,a.length),o=Math.min(wt(t),wt(a));return Math.floor(o/i)}function be(s,n){if(typeof n!="string")return!1;let e=n.trim();if(!e)return!1;if(s.device_id&&s.device_id===e)return!0;let t=e.toLowerCase();return s.key.toLowerCase()===t||s.name.toLowerCase()===t}function we(s,n){let e={},t=0,a=0,i=0,o=0;for(let u of s){let m=kt(u);L(e,u.key,m.role),m.role==="supply"?(t+=1,i+=m.flow):m.role==="extract"&&(a+=1,o+=m.flow)}let r=g(n.supply_flow)&&n.supply_flow>0?n.supply_flow:i,l=g(n.extract_flow)&&n.extract_flow>0?n.extract_flow:o,c=!0,d=W;if(t>0&&a>0)if(c=r===l,c){let u=Math.max(t,a);d=N(Math.max(r,l)/u)}else d=N((r+l)/(t+a));else t>0&&r>0?d=N(r/t):a>0&&l>0&&(d=N(l/a));return{roles:e,airflow:d,balanceAirflow:c}}function xe(s,n){let e={},t=q(n.supply_units)??[],a=q(n.extract_units)??[];for(let i of s)t.some(o=>be(i,o))?L(e,i.key,"supply"):a.some(o=>be(i,o))?L(e,i.key,"extract"):L(e,i.key,"neutral");return e}function Ft(s,n){let e=new Set,t=[...q(n.supply_units)??[],...q(n.extract_units)??[]],a=0;for(let i of t)e.has(i)||(e.add(i),s.some(o=>be(o,i))||(a+=1));return a}function Rt(s){let n={};for(let[e,t]of Object.entries(s))L(n,e,t==="supply"?"extract":t==="extract"?"supply":"neutral");return n}function Pt(s){return s.available&&s.frost_protection_active!==!0&&!!s.device_id?.trim()&&U(s.max_airflow)>0}function _n(s){return g(s.co2_extract_air)&&s.co2_extract_air>=Vt||g(s.humidity_extract_air)&&s.humidity_extract_air>=At}function xt(s,n){return JSON.stringify([[...s].sort(),[...n].sort()])}function yn(s,n){if(!g(n)||n<mn)return null;let e=s.filter(d=>g(d.extract_air_temperature)&&d.extract_air_temperature>n);if(e.length<2)return null;let t=[...e].sort((d,u)=>d.extract_air_temperature-u.extract_air_temperature),a=t[0].extract_air_temperature,i=t[t.length-1].extract_air_temperature,o=i-a,r=i-n;if(i<vn||r<pn-ye)return null;let l,c;if(o>=fn-ye){let d=a+o/2;l=[],c=[];for(let u of t)u.extract_air_temperature<=d?l.push(u.key):c.push(u.key)}else if(r>=2-ye){let d=Math.floor(t.length/2);l=t.slice(0,d).map(u=>u.key),c=t.slice(d).map(u=>u.key)}else return null;return{kind:"summer_cooling",supplyKeys:l,extractKeys:c,warmestTemp:i,outdoorTemp:n}}function gn(s){let n=[],e=[];for(let r of s)_n(r)?n.push(r):e.push(r);if(n.length===0||e.length===0)return null;let t=e.filter(r=>g(r.co2_extract_air)||g(r.humidity_extract_air)),a=t.length>0?t:e,i,o;for(let r of n)g(r.co2_extract_air)&&r.co2_extract_air>=Vt&&(i===void 0||r.co2_extract_air>i)&&(i=r.co2_extract_air),g(r.humidity_extract_air)&&r.humidity_extract_air>=At&&(o===void 0||r.humidity_extract_air>o)&&(o=r.humidity_extract_air);return{kind:"air_quality",supplyKeys:a.map(r=>r.key),extractKeys:n.map(r=>r.key),peakCo2:i,peakHumidity:o}}function Lt(s){if(s.gateway_connected===!1)return[];let n=s.units.filter(Pt);if(n.length<2)return[];let e=[],t=yn(n,s.outdoor_air_temperature);t&&e.push(t);let a=gn(n);return a&&(!t||xt(a.supplyKeys,a.extractKeys)!==xt(t.supplyKeys,t.extractKeys))&&e.push(a),e}function Ce(s,n){let e=new Set(n.supplyKeys),t=new Set(n.extractKeys),a={};for(let i of s)Pt(i)?e.has(i.key)?L(a,i.key,"supply"):t.has(i.key)?L(a,i.key,"extract"):L(a,i.key,"neutral"):L(a,i.key,"neutral");return a}function Mt(s,n,e){let t=Ce(s,e);return s.every(a=>(R(n,a.key)??"neutral")===R(t,a.key))}function ee(s){return _t(s)}function bn(){try{let s=globalThis.localStorage;if(s&&typeof s.getItem=="function"&&typeof s.setItem=="function")return s}catch{}return null}function Se(s,n){return yt(s,n)}function te(s,n,e){let t=e===void 0?bn():e;if(!t)return!1;try{return t.setItem(ee(s),JSON.stringify(n.slice(0,ht))),!0}catch{return!1}}function wn(s,n){let e=s.trim().slice(0,B).trimEnd();if(!e)return"";let t=new Set(n.map(a=>a.name.trim().toLowerCase()));if(!t.has(e.toLowerCase()))return e;for(let a=2;;a+=1){let i=` (${a})`,o=Math.max(1,B-i.length),r=`${e.slice(0,o).trimEnd()}${i}`;if(!t.has(r.toLowerCase()))return r}}function Et(s,n,e,t,a,i){let o=s.trim().slice(0,B).trimEnd();if(!o)return null;let r=n.filter(f=>R(e,f.key)==="supply").map(f=>f.key),l=n.filter(f=>R(e,f.key)==="extract").map(f=>f.key);if(r.length===0||l.length===0)return null;let c=g(t)?N(t):W,d=i.findIndex(f=>f.name.trim().toLowerCase()===o.toLowerCase());if(d!==-1){let b={id:i[d].id,name:o,supply_units:r,extract_units:l,airflow:c,balance_airflow:a};return{favorite:b,next:i.map((C,S)=>S===d?b:C),overwritten:!0}}if(i.length>=P)return null;let u=new Set(i.map(f=>f.id)),m=`fav_${Date.now().toString(36)}`,p=m,_=1;for(;u.has(p);)p=`${m}_${_}`,_+=1;let v={id:p,name:o,supply_units:r,extract_units:l,airflow:c,balance_airflow:a};return{favorite:v,next:[...i,v],overwritten:!1}}function Tt(s,n){return s.filter(e=>e.id!==n)}function Ut(s,n,e=[]){let t=s.filter(l=>R(n,l.key)==="supply").map(l=>l.name),a=s.filter(l=>R(n,l.key)==="extract").map(l=>l.name);if(t.length===0||a.length===0)return"";let i=l=>l.length===1?l[0]:`${l[0]} +${l.length-1}`,o=`${i(t)} \u2192 ${i(a)}`,r=o.length<=B?o:`${o.slice(0,B-1).trimEnd()}\u2026`;return wn(r,e)}function Ct(s,n){let e=s.filter(a=>a.frost_protection_active===!0).map(a=>a.name);e.length>0&&n.push({kind:"frost",blocking:!0,severity:"warning",units:e});let t=s.filter(a=>!a.device_id?.trim()).map(a=>a.name);t.length>0&&n.push({kind:"device_missing",blocking:!0,severity:"error",units:t})}function St(s,n){let e=s.filter(t=>!t.available).map(t=>t.name);e.length>0&&n.push({kind:"offline",blocking:!0,severity:"warning",units:e})}function Ve(s,n,e,t,a="m\xB3/h",i=!1){let o=s.filter(y=>R(n,y.key)==="supply"),r=s.filter(y=>R(n,y.key)==="extract"),l=[...o,...r],c=g(e)?Math.max(ge,Math.round(e)):ge,d=[];if(o.length===0||r.length===0)return d.push({kind:"need_both",blocking:!0,severity:"info",units:[]}),Ct(l,d),i||St(l,d),{supplyAssignments:o.map(y=>({unit:y,flow:c,exceedsMax:c>U(y.max_airflow)})),extractAssignments:r.map(y=>({unit:y,flow:c,exceedsMax:c>U(y.max_airflow)})),totalSupply:o.length*c,totalExtract:r.length*c,balanced:!1,maxFeasibleAirflow:0,issues:d,canStart:!1};let u=o.map(y=>U(y.max_airflow)),m=r.map(y=>U(y.max_airflow)),p,_;if(t){let y=Math.max(o.length,r.length)*c;p=bt(y,u),_=bt(y,m)}else p=o.map(()=>c),_=r.map(()=>c);let v=o.map((y,x)=>({unit:y,flow:p[x],exceedsMax:p[x]>u[x]})),f=r.map((y,x)=>({unit:y,flow:_[x],exceedsMax:_[x]>m[x]}));Ct(l,d);let b=hn(u,m,t),C=[...v,...f].filter(y=>y.exceedsMax).map(y=>`${y.unit.name} (${y.flow}/${U(y.unit.max_airflow)}\xA0${a})`);C.length>0&&d.push({kind:"capacity",blocking:!0,severity:"error",units:C,suggestedMax:b}),i||St(l,d);let S=p.reduce((y,x)=>y+x,0),A=_.reduce((y,x)=>y+x,0),k=d.some(y=>y.blocking);return{supplyAssignments:v,extractAssignments:f,totalSupply:S,totalExtract:A,balanced:S===A,maxFeasibleAirflow:b,issues:d,canStart:!k&&!i}}function Bt(s,n){let e=Ye(s.write_status,s.write_status_detail,n,{levelSource:s.level_source});return!e||e.status==="confirmed"?null:{kind:e.status,label:e.label,tone:e.tone,icon:e.icon,detail:e.detail}}function It(s,n){let e=n.active?new Set([...n.supply_units,...n.extract_units]):null,t=!1,a=!1,i=[],o=[];for(let r of s)(r.write_status==="pending"||r.level_source==="pending")&&(t=!0,e&&(e.has(r.name)||kt(r).role!=="neutral")&&(a=!0)),r.write_status==="failed"?i.push(r):(r.write_status==="mismatch"||r.write_status==="unconfirmed")&&o.push(r);return{hasPending:t,activePending:a,failedUnits:i,warningUnits:o,issueUnits:[...i,...o]}}function Dt(s){return s.gateway_connected!==!1&&s.initializing===!0&&s.units.length>0&&s.units.every(n=>!n.available&&n.initializing===!0)}function Ot(s,n){return s.gateway_connected===!1||n.issues.some(e=>e.kind==="device_missing")||s.units.some(e=>e.write_status==="failed")?"red":Dt(s)?"grey":n.issues.some(e=>e.kind==="capacity"||e.kind==="frost"||e.kind==="offline")||s.units.some(e=>je(e.write_status)&&e.write_status!=="failed")?"amber":s.active_cross_ventilation.active?"blue":"green"}function Ht(s,n,e,t){return s.gateway_connected===!1?{label:t.gateway_offline,tone:"error",icon:"mdi:lan-disconnect"}:s.active_cross_ventilation.active?{label:t.active,tone:"info",icon:"mdi:swap-horizontal-bold"}:Dt(s)?{label:t.initializing,tone:"neutral",icon:"mdi:progress-clock"}:n.issues.some(a=>a.blocking&&a.kind!=="need_both")?{label:e.status_blocked,tone:"warn",icon:"mdi:alert-outline"}:null}function zt(s){if(typeof s!="object"||s===null)return!1;let n=s.code;return n==="unknown_command"||n==="store_unavailable"||n==="not_found"}var ne=[".mv-cv-save-trigger",".mv-cv-start-btn",".mv-cv-resume-btn"],ae=[".mv-cv-fav-apply",".mv-cv-start-btn",".mv-cv-resume-btn"],se=[".mv-cv-preset-btn",".mv-cv-save-trigger",".mv-cv-start-btn",".mv-cv-resume-btn"];function xn(s){return s.replace(/[\\"\n\r\f]/g,"\\$&")}function Cn(s,n){return s.kind!==n.kind?!1:s.kind==="save"||n.kind==="delete"&&s.id===n.id}function Sn(s,n){return s.key===n&&!s.defaultPrevented&&!s.isComposing&&!s.repeat&&!s.altKey&&!s.ctrlKey&&!s.metaKey&&!s.shiftKey}var ue=class{constructor(n,e){this._listeningWindow=null;this._loadedStorageKey=null;this._loadedEntryId=null;this._favorites=[];this._fromBackend=!1;this._wsOpGen=0;this._saveName="";this._focusGen=0;this._needsReconnectUpdate=!1;this._onStorage=n=>{if(this._fromBackend||!this._loadedStorageKey)return;let e=this._resolveStorage();if(n.storageArea!==null&&e!==null&&n.storageArea!==e||n.key!==null&&n.key!==this._loadedStorageKey)return;let t=Se(this._loadedEntryId,e);this._favorites=t;let a=this.saveOpen&&t.length>=P,i=a&&this._isFocusInSaveBar();a&&this._overlay.close(!1);let o=this.pendingDeleteId,r=o!==null&&!t.some(c=>c.id===o),l=r&&this._isFocusInDeleteConfirm();r&&this._overlay.close(!1),this._cb.onSyncFavorites(t),this._host.requestUpdate(),i?this._focusFavoriteOr(ae):l&&this._focusFavoriteOr(se,t[0]?.id??null)};this._host=n,this._cb=e,this._overlay=new tt(n,{isEqual:Cn,restoreFocusOnToggle:!0,isBusy:()=>!!this._cb.isBusy?.(),onClose:t=>{this._focusGen+=1,t.kind==="save"&&(this._saveName="")}}),n.addController(this)}get favorites(){return this._favorites}get fromBackend(){return this._fromBackend}get saveOpen(){return this._overlay.pending?.kind==="save"}get saveName(){return this._saveName}get pendingDeleteId(){let n=this._overlay.pending;return n?.kind==="delete"?n.id:null}get pendingDeleteFavorite(){let n=this.pendingDeleteId;return n?this._favorites.find(e=>e.id===n)??null:null}hostConnected(){this._attachStorageListener();let n=this._cb.getEntryId();if(n!==void 0){this._favorites=this._readAndSyncScope(n),this._needsReconnectUpdate=!1,this._cb.onSyncFavorites(this._favorites),this._host.requestUpdate();return}(this._favorites.length>0||this._needsReconnectUpdate)&&(this._needsReconnectUpdate=!1,this._favorites.length>0&&(this._favorites=[],this._cb.onSyncFavorites(this._favorites)),this._host.requestUpdate())}hostDisconnected(){this._detachStorageListener(),this._wsOpGen+=1,this._loadedStorageKey=null,this._loadedEntryId=null,this._overlay.isOpen&&(this._needsReconnectUpdate=!0),this._overlay.reset(),this._saveName=""}syncFromPayload(n){if(!Array.isArray(n.saved_favorites)){this._fromBackend=!1,this.syncForEntry(n.entry_id);return}let e=this._loadedEntryId,t=n.entry_id??null,a=e!==null&&e!==t;this._fromBackend=!0,this._loadedEntryId=t,this._loadedStorageKey=ee(t);let i=de(n.saved_favorites),o=(a||i.length>=P)&&this.saveOpen&&this._isFocusInSaveBar(),r=this.pendingDeleteId,l=r!==null&&(a||!i.some(d=>d.id===r)),c=l&&this._isFocusInDeleteConfirm();(a||this.saveOpen&&i.length>=P||l)&&this._overlay.close(!1),this._favorites=i,this._cb.onSyncFavorites(i),this._host.requestUpdate(),o?this._focusFavoriteOr(i.length>=P?ae:ne):c&&this._focusFavoriteOr(se,i[0]?.id??null)}syncForEntry(n){let e=ee(n);if(e===this._loadedStorageKey)return;let t=this.saveOpen&&this._isFocusInSaveBar(),a=this.pendingDeleteId!==null&&this._isFocusInDeleteConfirm();this._overlay.close(!1),this._favorites=this._readAndSyncScope(n,e),this._cb.onSyncFavorites(this._favorites),this._host.requestUpdate(),t?this._focusFavoriteOr(ne):a&&this._focusFavoriteOr(se)}closeSave(){this.saveOpen&&this._overlay.close(!1)}closeDeleteConfirm(){this.pendingDeleteId!==null&&this._overlay.close(!1)}requestDelete(n){if(!this._favorites.some(t=>t.id===n.id))return!1;let e=`[data-favorite-id="${xn(n.id)}"]`;return this._overlay.open({kind:"delete",id:n.id},{open:[".mv-cv-fav-delete-cancel",".mv-cv-fav-delete-confirm"],returnPrimary:`${e} .mv-cv-fav-delete`,returnFallback:[`${e} .mv-cv-fav-apply`,...se]})}cancelDelete(){this.pendingDeleteId!==null&&this._overlay.close(!0)}handleDeleteConfirmKeyDown(n,e=!1){return e||this.pendingDeleteId===null?!1:this._overlay.handleKeydown(n)}confirmDelete(n){let e=this.pendingDeleteFavorite;return e?(this._overlay.close(!1),this.deleteFavorite(n,e)):(this.closeDeleteConfirm(),!1)}setSaveName(n){if(!this.saveOpen)return;let e=n.slice(0,B);e!==this._saveName&&(this._saveName=e,this._host.requestUpdate())}openSave(n,e){let t=Array.isArray(n.saved_favorites)?[...this._favorites]:this._readAndSyncScope(n.entry_id);if(this._favorites=t,this._cb.onSyncFavorites(t),t.length>=P)return this._overlay.close(!1),this._host.requestUpdate(),this._focusFavoriteOr(ae),!1;let a=Ut(n.units,e,t);return a?(this.saveOpen&&this._overlay.close(!1),this._saveName=a,this._overlay.open({kind:"save"},{returnFallback:ne}),this._afterUpdate(i=>{let o=i.querySelector(".mv-cv-save-input");o&&!o.disabled&&!o.hidden&&(o.focus(),o.select())}),!0):(this._overlay.close(!1),this._host.requestUpdate(),!1)}cancelSave(){this.saveOpen&&this._overlay.close(!0)}handleSaveBarKeyDown(n,e=!1){return e||!this.saveOpen?!1:this._overlay.handleKeydown(n)}handleSaveInputKeyDown(n,e,t,a,i,o=!1){return o||!this.saveOpen||!Sn(n,"Enter")?!1:(n.preventDefault(),this.confirmSave(e,t,a,i))}confirmSave(n,e,t,a){if(!this.saveOpen)return!1;let i=this._fromBackend||Array.isArray(n.saved_favorites),o=i?[...this._favorites]:this._readAndSyncScope(n.entry_id),r=Et(this._saveName,n.units,e,t,a,o);if(!r){this._favorites=o;let c=o.length>=P,d=!c&&this._saveName.trim().length>0;return(c||d)&&this._overlay.close(!1),this._cb.onSyncFavorites(o),this._host.requestUpdate(),(c||d)&&this._focusFavoriteOr(c?ae:ne),!1}let l=this._cb.getHass?.()??null;return i&&l?.callWS?(this._persistBackendSave(l,n,r.favorite,r.overwritten,r.next,o),!0):te(n.entry_id,r.next,this._resolveStorage())?(this._finishSaveSuccess(r.favorite,r.next),!0):(this._handleStorageWriteError(o),!1)}_finishSaveSuccess(n,e){this._favorites=e,this._overlay.close(!1),this._cb.onSaved(n.id),this._host.requestUpdate();let t=this._cb.getLang();M(oe(T,t,"toast_favorite_saved",{name:n.name}),{host:this._host,kind:"info",lang:t}),e.length<P?this._focusFavoriteOr(ne):this._focusFavoriteOr(ae,n.id)}async _persistBackendSave(n,e,t,a,i,o){let r=++this._wsOpGen;try{let l={type:K.saveCrossVentFavorite,name:t.name,supply_rooms:[...t.supply_units],extract_rooms:[...t.extract_units],flow:t.airflow};e.entry_id&&(l.entry_id=e.entry_id),a&&(l.favorite_id=t.id);let c=await n.callWS(l);if(r!==this._wsOpGen||!this._host.isConnected)return;let d=Array.isArray(c?.saved_favorites)?de(c.saved_favorites):i,u=typeof c?.favorite?.id=="string"&&c.favorite.id.trim()?c.favorite.id.trim():t.id,m=d.find(p=>p.id===u)??{...t,id:u};this._fromBackend=!0,this._finishSaveSuccess(m,d)}catch(l){if(r!==this._wsOpGen||!this._host.isConnected)return;if(zt(l)&&te(e.entry_id,i,this._resolveStorage())){this._fromBackend=!1,this._finishSaveSuccess(t,i);return}this._favorites=o,this._cb.onSyncFavorites(o),this._host.requestUpdate();let c=this._cb.getLang();M(X(l,void 0,c),{host:this._host,kind:"error",lang:c})}}deleteFavorite(n,e){this.pendingDeleteId===e.id&&this._overlay.close(!1);let t=this._fromBackend||Array.isArray(n.saved_favorites),a=t?[...this._favorites]:this._readAndSyncScope(n.entry_id),i=a.findIndex(l=>l.id===e.id),o=Tt(a,e.id),r=this._cb.getHass?.()??null;return t&&r?.callWS?(this._persistBackendDelete(r,n,e,i,o,a),!0):i!==-1&&!te(n.entry_id,o,this._resolveStorage())?(this._handleStorageWriteError(a),!1):(this._finishDeleteSuccess(e,i,o),!0)}_finishDeleteSuccess(n,e,t){this._favorites=t,this._cb.onSyncFavorites(t),this._cb.onDeleted(n.id),this._host.requestUpdate();let a=this._cb.getLang();M(oe(T,a,"toast_favorite_deleted",{name:n.name}),{host:this._host,kind:"info",lang:a});let i=t.length>0?t[Math.min(Math.max(0,e),t.length-1)].id:null;this._focusFavoriteOr(se,i)}async _persistBackendDelete(n,e,t,a,i,o){let r=++this._wsOpGen;try{let l={type:K.deleteCrossVentFavorite,favorite_id:t.id};e.entry_id&&(l.entry_id=e.entry_id);let c=await n.callWS(l);if(r!==this._wsOpGen||!this._host.isConnected)return;let d=Array.isArray(c?.saved_favorites)?de(c.saved_favorites):i;this._fromBackend=!0,this._finishDeleteSuccess(t,a,d)}catch(l){if(r!==this._wsOpGen||!this._host.isConnected)return;if(zt(l)&&te(e.entry_id,i,this._resolveStorage())){this._fromBackend=!1,this._finishDeleteSuccess(t,a,i);return}this._favorites=o,this._cb.onSyncFavorites(o),this._host.requestUpdate();let c=this._cb.getLang();M(X(l,void 0,c),{host:this._host,kind:"error",lang:c})}}_handleStorageWriteError(n){this._favorites=n,this._cb.onSyncFavorites(n),this._host.requestUpdate();let e=this._cb.getLang();M(oe(T,e,"toast_favorite_storage_error"),{host:this._host,kind:"error",lang:e})}_resolveWindow(){return this._host.ownerDocument?.defaultView??(typeof window<"u"?window:null)}_resolveStorage(){let n=this._resolveWindow();if(!n)return null;try{return n.localStorage??null}catch{return null}}_attachStorageListener(){let n=this._resolveWindow();if(!n){this._detachStorageListener();return}this._listeningWindow!==n&&(this._detachStorageListener(),n.addEventListener("storage",this._onStorage),this._listeningWindow=n)}_detachStorageListener(){let n=this._listeningWindow;n&&(this._listeningWindow=null,n.removeEventListener("storage",this._onStorage))}_readAndSyncScope(n,e=ee(n)){return this._loadedStorageKey=e,this._loadedEntryId=n??null,Se(n,this._resolveStorage())}_isFocusInSaveBar(){return!!this._host.shadowRoot?.activeElement?.closest(".mv-cv-save-bar")}_isFocusInDeleteConfirm(){return!!this._host.shadowRoot?.activeElement?.closest(".mv-cv-fav-confirm")}_afterUpdate(n){let e=++this._focusGen;this._host.updateComplete.then(()=>{if(e!==this._focusGen||!this._host.isConnected)return;let t=this._host.shadowRoot;t&&n(t)},()=>{})}_focusFavoriteOr(n,e){this._afterUpdate(t=>{if(e){let a=t.querySelectorAll(".mv-cv-fav-pill");for(let i of a){if(i.dataset.favoriteId!==e)continue;let o=i.querySelector(".mv-cv-fav-apply");if(o&&!o.disabled&&!o.hidden){o.focus();return}break}}Z(this._host,n)})}};function Vn(s){return s==="red"?"error":s==="amber"?"warn":s==="blue"?"info":s==="grey"?"off":"primary"}function Ae(s,n){for(let e of s){let t=R(e.entities,n)?.trim();if(t)return t}}function Nt(s){let{issue:n,labels:e,controlsBusy:t,onApplyMax:a}=s,i=n.units.join(", "),o=n.kind==="capacity"&&g(n.suggestedMax)&&n.suggestedMax>=1?Math.floor(n.suggestedMax):null,r;switch(n.kind){case"frost":r=e.issue_frost.replaceAll("{units}",i);break;case"capacity":r=o!==null?E(e.issue_capacity,{units:i,max:o}):e.issue_capacity_impossible.replaceAll("{units}",i);break;case"offline":r=e.issue_offline.replaceAll("{units}",i);break;case"device_missing":r=e.issue_device_missing.replaceAll("{units}",i);break}return G({severity:n.severity,title:r,action:o!==null?h`
            <button
              type="button"
              class="mv-btn-secondary mv-cv-issue-action"
              ?disabled=${t}
              @click=${()=>a(o)}
            >
              ${e.apply_max_btn.replaceAll("{max}",String(o))}
            </button>
          `:w})}function Wt(s){let{host:n,hass:e,units:t,unit:a,roles:i,lang:o,labels:r,common:l,controlsBusy:c,gatewayOffline:d,onSetUnitRole:u}=s,m=R(i,a.key)??"neutral",p=a.frost_protection_active===!0,_=c||p||!a.available||!a.device_id?.trim(),v=Bt(a,l),f=v?.kind==="failed",b=v?.kind==="mismatch"||v?.kind==="unconfirmed",C=!a.available&&a.initializing===!0&&!d,S=!a.available&&!C&&!d,A=S||f?"is-error":p||b?"is-warn":"",k=g(a.extract_air_temperature)?a.extract_air_temperature:null,y=g(a.humidity_extract_air)?a.humidity_extract_air:null,x=g(a.co2_extract_air)?Math.round(a.co2_extract_air):null,$=g(a.supply_air_flow)?Math.round(a.supply_air_flow):null,I=g(a.extract_air_flow)?Math.round(a.extract_air_flow):null,D=$!==null&&I!==null,F=k!==null||y!==null||x!==null||D;return h`
    <div class="mv-divider-item mv-cv-unit-row ${A}" data-unit-key=${a.key}>
      <div class="mv-cv-unit-meta">
        <div class="mv-cv-unit-title-row">
          <span class="mv-cv-unit-name">${a.name}</span>
          ${p?h`
                  <span class="mv-chip is-warn">
                    <ha-icon icon="mdi:snowflake-alert" aria-hidden="true"></ha-icon>
                    <span>${r.frost_badge}</span>
                  </span>
                `:w}
          ${C?h`
                  <span class="mv-chip is-muted">
                    <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                    <span>${l.initializing}</span>
                  </span>
                `:w}
          ${S?h`
                  <span class="mv-chip is-error">
                    <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
                    <span>${l.unavailable}</span>
                  </span>
                `:w}
          ${v?h`
                  <span class="mv-cv-write-badge" data-write-kind=${v.kind}>
                    ${le(n,{icon:v.icon,label:v.label,tone:v.tone,tooltip:v.detail?{text:v.detail,label:`${a.name}: ${v.label}`}:void 0})}
                  </span>
                `:w}
        </div>

        ${F?h`
                <div class="mv-cv-unit-context">
                  ${k!==null?h`
                          <span class="mv-cv-ctx-item">
                            <ha-icon icon="mdi:thermometer" aria-hidden="true"></ha-icon>
                            <span>${Q(k,1,o,H(e,a.entities?.extract_air_temperature))}</span>
                          </span>
                        `:w}
                  ${y!==null?h`
                          <span class="mv-cv-ctx-item">
                            <ha-icon icon="mdi:water-percent" aria-hidden="true"></ha-icon>
                            <span>${re(y,0,o)}</span>
                          </span>
                        `:w}
                  ${x!==null?h`
                          <span class="mv-cv-ctx-item">
                            <ha-icon icon="mdi:molecule-co2" aria-hidden="true"></ha-icon>
                            <span>${x}\u00a0ppm</span>
                          </span>
                        `:w}
                  ${D?h`
                          <span class="mv-cv-ctx-item">
                            <ha-icon icon="mdi:fan" aria-hidden="true"></ha-icon>
                            <span aria-hidden="true">
                              ${$} ↑ / ${I} ↓
                            </span>
                            <span class="mv-sr-only">
                              ${E(r.unit_live_flow_aria,{supply:$,extract:I})}
                            </span>
                          </span>
                        `:w}
                </div>
              `:w}
      </div>

      <div class="mv-segmented mv-cv-role-group" role="group" aria-label=${a.name}>
        <button
          type="button"
          class="mv-seg-btn mv-cv-role-btn role-supply ${m==="supply"?"is-active":""}"
          aria-pressed=${m==="supply"?"true":"false"}
          ?disabled=${_}
          @click=${()=>u(t,a.key,"supply")}
        >
          <ha-icon icon="mdi:home-import-outline" aria-hidden="true"></ha-icon>
          <span>${l.supply}</span>
        </button>
        <button
          type="button"
          class="mv-seg-btn mv-cv-role-btn role-neutral ${m==="neutral"?"is-active":""}"
          aria-pressed=${m==="neutral"?"true":"false"}
          ?disabled=${c}
          @click=${()=>u(t,a.key,"neutral")}
        >
          <span>${r.role_neutral}</span>
        </button>
        <button
          type="button"
          class="mv-seg-btn mv-cv-role-btn role-extract ${m==="extract"?"is-active":""}"
          aria-pressed=${m==="extract"?"true":"false"}
          ?disabled=${_}
          @click=${()=>u(t,a.key,"extract")}
        >
          <ha-icon icon="mdi:home-export-outline" aria-hidden="true"></ha-icon>
          <span>${l.extract}</span>
        </button>
      </div>
    </div>
  `}function Kt(s){let{host:n,hass:e,showHeader:t,data:a,plan:i,tone:o,lang:r,labels:l,common:c}=s;if(!t)return w;let d=Ht(a,i,l,c),u=g(a.outdoor_air_temperature)?a.outdoor_air_temperature:null,m=u!==null?Ae(a.units,"outdoor_air_temperature"):void 0,p=a.gateway_connected===!1?a.gateway_entities?.gateway_connectivity:void 0,_=u!==null||d!==null;return rt({icon:"mdi:swap-horizontal-bold",badgeTone:Vn(o),title:l.title,heading:!0,trailing:_?h`
          <span class="mv-cv-header-right">
            ${u!==null?le(n,{icon:"mdi:thermometer",entityId:m,label:c.outdoor_temp_chip.replaceAll("{temp}",Q(u,1,r,H(e,m)))}):w}
            ${d!==null?le(n,{icon:d.icon,label:d.label,tone:d.tone,entityId:p}):w}
          </span>
        `:w})}function Gt(s){let{data:n,showHeader:e,hasHass:t,writeSummary:a,retryHandler:i,labels:o,controlsBusy:r}=s,l=n.gateway_connected===!1,c=l&&!e,d=a.issueUnits.length>0,u=!c&&!d,m=a.failedUnits.length>0?"error":"warning",p=d?a.issueUnits.map(_=>{let v=_.write_status_detail?.trim().replace(/\.+$/,"");return v?`${_.name} (${v})`:_.name}).join(", "):"";return J({role:"alert",politeness:"assertive",content:u?w:h`
          <div class="mv-alert-stack">
            ${c?G({severity:"error",icon:"mdi:lan-disconnect",title:o.issue_gateway_offline,extraClass:"mv-cv-gateway-offline"}):w}
            ${d?G({severity:m,title:o.issue_write_failed.replaceAll("{units}",p),extraClass:"mv-cv-write-alert",action:h`
                      <button
                        type="button"
                        class="mv-retry-btn mv-cv-write-retry"
                        ?disabled=${r||!t||l||i===null}
                        @click=${()=>i?.()}
                      >
                        <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
                        <span>${o.retry_write}</span>
                      </button>
                    `}):w}
          </div>
        `})}function qt(s){let{data:n,hasHass:e,busyAction:t,animPaused:a,hasBalancedTarget:i,writeSummary:o,returnFlow:r,labels:l,common:c,controlsBusy:d,onResumeBalanced:u,onResumeSensorAuto:m}=s,p=n.active_cross_ventilation,_=g(p.supply_flow)?String(Math.round(p.supply_flow)):"\u2014",v=g(p.extract_flow)?String(Math.round(p.extract_flow)):"\u2014",f=!e,b=t==="resume",C=t==="sensor",S=n.units.some($=>z($)),A=S&&n.units.every($=>z($)),k=d||f||n.gateway_connected===!1||!n.units.some($=>$.available&&z($)),y=h`
    <button
      type="button"
      class="${A?"mv-btn-secondary":"mv-btn-primary"} mv-cv-resume-btn"
      aria-busy=${b?"true":"false"}
      ?disabled=${d||f||!i}
      @click=${u}
    >
      <ha-icon
        icon=${b?"mdi:progress-clock":"mdi:scale-balance"}
        aria-hidden="true"
      ></ha-icon>
      <span>
        ${b?l.resuming:l.resume_balanced_btn.replaceAll("{value}",String(r))}
      </span>
    </button>
  `,x=S?h`
        <button
          type="button"
          class="${A?"mv-btn-primary":"mv-btn-tonal"} mv-cv-sensor-btn"
          aria-busy=${C?"true":"false"}
          ?disabled=${k}
          @click=${m}
        >
          <ha-icon
            icon=${C?"mdi:progress-clock":"mdi:fan-auto"}
            aria-hidden="true"
          ></ha-icon>
          <span>${C?l.resuming_sensor:c.sensor_control}</span>
        </button>
      `:w;return J({role:"status",politeness:"polite",extraClass:"mv-cv-live-region",content:p.active?h`
          <div class="mv-cross-banner">
            <div class="mv-cross-banner-info">
              <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
              <div class="mv-cross-banner-text">
                <span class="mv-cv-banner-title-row">
                  <span class="mv-cross-banner-title">${c.cross_vent_active}</span>
                  ${o.activePending?h`
                          <span
                            class="mv-chip is-info mv-cv-banner-pending mv-pending-pulse${a?" is-paused":""}"
                          >
                            <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                            <span>${l.active_banner_pending}</span>
                          </span>
                        `:w}
                </span>
                <span class="mv-cross-banner-flow">
                  ${E(c.cross_vent_flow,{supply_units:p.supply_units.join(", "),supply_flow:_,extract_units:p.extract_units.join(", "),extract_flow:v})}
                </span>
              </div>
            </div>

            <div class="mv-cv-banner-actions">
              ${A?h`${y}${x}`:h`${x}${y}`}
            </div>
          </div>
        `:w})}function jt(s){let{hass:n,data:e,roles:t,activeSource:a,suggestions:i,lang:o,labels:r,controlsBusy:l}=s;return i.length===0?w:h`
    <div class="mv-cv-suggestions">
      <span class="mv-cv-section-label">${r.suggestions_label}</span>
      <div class="mv-cv-suggestions-row" role="group" aria-label=${r.suggestions_label}>
        ${i.map(c=>{let d=a?.kind==="suggestion"&&a.kindName===c.kind&&Mt(e.units,t,c),u,m,p="";if(c.kind==="summer_cooling"){u="mdi:weather-windy",m=r.suggestion_summer_cooling;let _=g(c.warmestTemp)?c.warmestTemp:null,v=g(c.outdoorTemp)?c.outdoorTemp:null;if(_!==null&&v!==null){let f=H(n,Ae(e.units,"extract_air_temperature")??Ae(e.units,"outdoor_air_temperature"));p=E(r.suggestion_summer_detail,{warmest:Q(_,1,o,f),outdoor:Q(v,1,o,f)})}}else{let _=g(c.peakCo2)?Math.round(c.peakCo2):null,v=g(c.peakHumidity)?c.peakHumidity:null;u=_!==null?"mdi:molecule-co2":"mdi:water-percent",m=r.suggestion_air_quality,_!==null&&v!==null?p=E(r.suggestion_air_quality_both,{co2:_,humidity:re(v,0,o)}):_!==null?p=r.suggestion_air_quality_co2.replaceAll("{co2}",String(_)):v!==null&&(p=re(v,0,o))}return h`
            <button
              type="button"
              class="mv-btn-secondary mv-cv-suggestion-btn ${d?"is-selected":""}"
              data-suggestion-kind=${c.kind}
              aria-pressed=${d?"true":"false"}
              ?disabled=${l}
              @click=${()=>s.onApplySuggestion(c)}
            >
              <ha-icon icon=${u} aria-hidden="true"></ha-icon>
              <span>${m}</span>
              ${p?h`<span class="mv-cv-suggestion-detail">${p}</span>`:w}
              <span class="mv-sr-only">${Pe(o)}${r.suggestion_draft_only}</span>
            </button>
          `})}
      </div>
    </div>
  `}function Yt(s){let{data:n,presets:e,favs:t,activeSource:a,lang:i,labels:o,common:r,controlsBusy:l,onApplyPreset:c,onApplyFavorite:d}=s,u=t.favorites;if(e.length===0&&u.length===0)return w;let m=e.length>0&&u.length>0?o.presets_and_favorites_label:e.length>0?o.presets_label:o.favorites_label,p=t.pendingDeleteFavorite,_=p?o.favorite_delete_confirm.replaceAll("{name}",p.name):"";return h`
    <div class="mv-cv-presets">
      <div class="mv-cv-presets-head">
        <span class="mv-cv-section-label">${m}</span>
        ${u.length>0&&!t.fromBackend?h`<span class="mv-cv-fav-local-note">${o.favorites_browser_local}</span>`:w}
      </div>
      <div class="mv-cv-presets-row" role="group" aria-label=${m}>
        ${e.map(v=>{let f=a?.kind==="preset"&&a.name===v.name;return h`
            <button
              type="button"
              class="mv-btn-secondary mv-cv-preset-btn ${f?"is-selected":""}"
              aria-pressed=${f?"true":"false"}
              ?disabled=${l}
              @click=${()=>c(v)}
            >
              <ha-icon icon="mdi:bookmark-outline" aria-hidden="true"></ha-icon>
              <span>${v.name}</span>
            </button>
          `})}
        ${u.map(v=>{let f=a?.kind==="favorite"&&a.id===v.id,b=p?.id===v.id;return h`
            <span
              class="mv-cv-fav-pill ${f?"is-selected":""}"
              data-favorite-id=${v.id}
            >
              <button
                type="button"
                class="mv-cv-fav-apply"
                aria-pressed=${f?"true":"false"}
                ?disabled=${l}
                @click=${()=>d(v)}
              >
                <ha-icon
                  icon=${f?"mdi:star":"mdi:star-outline"}
                  aria-hidden="true"
                ></ha-icon>
                <span>${v.name}</span>
              </button>
              <button
                type="button"
                class="mv-cv-fav-delete"
                aria-label=${o.favorite_delete_aria.replaceAll("{name}",v.name)}
                aria-expanded=${b?"true":"false"}
                aria-controls=${b?"mv-cv-fav-delete-bar":w}
                ?disabled=${l}
                @click=${()=>t.requestDelete(v)}
              >
                <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
              </button>
            </span>
          `})}
      </div>
      ${p?h`
              <div
                id="mv-cv-fav-delete-bar"
                class="mv-confirm-bar is-danger mv-cv-fav-confirm"
                role="group"
                aria-label=${_}
                @keydown=${v=>t.handleDeleteConfirmKeyDown(v,l)}
              >
                <span>${_}</span>
                <div class="mv-confirm-actions">
                  <button
                    type="button"
                    class="mv-btn-secondary mv-cv-fav-delete-cancel"
                    ?disabled=${l}
                    @click=${()=>t.cancelDelete()}
                  >
                    ${r.cancel}
                  </button>
                  <button
                    type="button"
                    class="mv-btn-secondary is-danger mv-cv-fav-delete-confirm"
                    aria-label=${o.favorite_delete_aria.replaceAll("{name}",p.name)}
                    ?disabled=${l}
                    @click=${()=>t.confirmDelete(n)}
                  >
                    <ha-icon icon="mdi:delete-outline" aria-hidden="true"></ha-icon>
                    <span>${Y(i)?"L\xF6schen":"Delete"}</span>
                  </button>
                </div>
              </div>
            `:w}
    </div>
  `}function Qt(s){let{airflow:n,displayAirflow:e,balanceAirflow:t,unitMaxSlider:a,effectiveLimit:i,hasAnyAssigned:o,animPaused:r,labels:l,common:c,controlsBusy:d,onAirflowPreview:u,onAirflowCommit:m,onAirflowCancel:p,onToggleBalance:_,onSwapDirection:v}=s,f=Math.max(a,n,e),b=i!==null?i:f>a?a:null,C=b!==null&&e>b,S=t?l.airflow_label_balanced:l.airflow_label,A=b!==null?C?l.slider_limit_exceeded.replaceAll("{max}",String(b)):l.slider_limit_hint.replaceAll("{max}",String(b)):"";return h`
    <div class="mv-cv-controls">
      <div class="mv-cv-slider-head">
        <span class="mv-cv-section-label">${S}</span>
        <span class="mv-cv-slider-readout">
          ${b!==null?h`
                  <span
                    class="mv-chip is-compact mv-cv-limit-pill ${C?"is-warn is-exceeded":""}"
                  >
                    ${l.slider_limit_hint.replaceAll("{max}",String(b))}
                  </span>
                `:w}
          <span class="mv-cv-slider-val">${e}\u00a0${c.m3h_unit}</span>
        </span>
      </div>

      <mv-airflow-slider
        .value=${pe(n)}
        .min=${1}
        .max=${f}
        .softMax=${b}
        .tone=${"balanced"}
        .disabled=${d}
        .invalid=${C}
        .paused=${r}
        .label=${S}
        .description=${A}
        .unitLabel=${c.m3h_unit}
        @airflow-preview=${u}
        @airflow-commit=${m}
        @airflow-cancel=${p}
      ></mv-airflow-slider>

      <div class="mv-cv-options-row">
        <span
          class="mv-cv-balance-wrap ${t?"is-active":""} ${d?"is-disabled":""}"
        >
          <button
            type="button"
            role="switch"
            class="mv-cv-balance-btn ${t?"is-active":""}"
            aria-checked=${t?"true":"false"}
            ?disabled=${d}
            @click=${_}
          >
            <span
              class="mv-switch is-compact ${t?"is-checked":""}"
              aria-hidden="true"
            >
              <span class="mv-switch-thumb"></span>
            </span>
            <span>${l.balance_toggle}</span>
          </button>
          <mv-tooltip
            class="mv-cv-balance-tip"
            .text=${l.balance_tooltip}
            .label=${l.balance_tooltip_label}
          ></mv-tooltip>
        </span>

        <button
          type="button"
          class="mv-btn-secondary mv-cv-swap-btn"
          ?disabled=${d||!o}
          @click=${v}
        >
          <ha-icon icon="mdi:swap-horizontal" aria-hidden="true"></ha-icon>
          <span>${l.swap_direction}</span>
        </button>
      </div>
    </div>
  `}function Xt(s){let{data:n,plan:e,roles:t,favs:a,svgUid:i,dark:o,animPaused:r,neutralUnbalancedUnits:l,saveBarOpen:c,labels:d,common:u,controlsBusy:m}=s;if(!(e.supplyAssignments.length>0&&e.extractAssignments.length>0))return{flowRates:null,template:h`
        <div class="mv-cv-preview" role="region" aria-label=${d.preview_heading}>
          <div class="mv-cv-preview-head">
            <span class="mv-cv-section-label">${d.preview_heading}</span>
          </div>
          <span class="mv-cv-preview-empty">${d.preview_empty}</span>
        </div>
      `};let _=a.favorites.length>=P,v=ce(e.totalSupply,e.totalExtract),f=v.kind!=="balanced",b=v.kind==="balanced"?u.balanced:v.kind==="overpressure"?d.preview_overpressure:d.preview_underpressure,C=V=>V.reduce((ve,ie)=>ve+(g(ie.unit.max_airflow)?Math.max(0,Math.floor(ie.unit.max_airflow)):0),0),S=C(e.supplyAssignments),A=C(e.extractAssignments),k=dt({supplyFlow:e.totalSupply,extractFlow:e.totalExtract,supplyMax:S,extractMax:A,active:n.gateway_connected!==!1}),y=k.supplyRate>0,x=k.extractRate>0,$=_e(e.totalSupply,S),I=_e(e.totalExtract,A),{supplyWidth:D,extractWidth:F}=ut(e.totalSupply,e.totalExtract,f),sn=Math.max(40,Math.round(Math.max(S,A,100)*.6)),rn=ct(v.delta,sn),on=v.kind==="underpressure"?"is-neg":v.kind==="overpressure"?"is-pos":"",Fe=(V,ve,ie,Re,cn)=>{let dn=g(Re)?Math.max(0,Math.floor(Re)):0;return E(cn?d.preview_pill_overloaded_aria:d.preview_pill_aria,{unit:V,role:ve,flow:ie,max:dn})},ln=["mv-cv-preview",o?"is-dark":"",f?"is-unbalanced":""].filter(Boolean).join(" ");return{flowRates:k,template:h`
      <div class=${ln} role="region" aria-label=${d.preview_heading}>
        <div class="mv-cv-preview-head">
          <span class="mv-cv-section-label">${d.preview_heading}</span>
        </div>

        <div class="mv-cv-stage">
          <div class="mv-hf-canvas">
            <div class="mv-hf-top-row">
              <div class="mv-cv-stage-side mv-hf-side is-supply">
                <span class="mv-cv-stage-icon is-supply" aria-hidden="true">
                  <ha-icon icon="mdi:home-import-outline" aria-hidden="true"></ha-icon>
                </span>
                <span class="mv-cv-stage-stack">
                  <span class="mv-cv-stage-val-row">
                    <span class="mv-cv-stage-val">${e.totalSupply}</span>
                    <span class="mv-cv-stage-unit">${u.m3h_unit}</span>
                  </span>
                  <span class="mv-cv-stage-label is-supply">${u.supply}</span>
                </span>
              </div>

              <div class="mv-cv-stage-side mv-hf-side is-extract">
                <span class="mv-cv-stage-stack">
                  <span class="mv-cv-stage-val-row">
                    <span class="mv-cv-stage-val">${e.totalExtract}</span>
                    <span class="mv-cv-stage-unit">${u.m3h_unit}</span>
                  </span>
                  <span class="mv-cv-stage-label is-extract">${u.extract}</span>
                </span>
                <span class="mv-cv-stage-icon is-extract" aria-hidden="true">
                  <ha-icon icon="mdi:home-export-outline" aria-hidden="true"></ha-icon>
                </span>
              </div>
            </div>

            <div class="mv-cv-stage-house">
              <div class="mv-hf-stage">
                ${pt({uid:i,variant:"cross_vent",dark:o,crossVent:!0,unbalanced:f,supplyActive:y,extractActive:x,interiorActive:k.interiorRate>0,supplyRatio:$,extractRatio:I,supplyWidth:D,extractWidth:F,paused:r})}
              </div>
            </div>
          </div>

          ${ft(rn,y||x)}

          <div class="mv-hf-balance-pill ${on}" title=${b}>
            ${v.kind==="balanced"?h`
                    <span class="mv-cv-balance-prefix">${u.balanced}</span>
                    <span>0\u00a0${u.m3h_unit}</span>
                  `:h`
                    <span class="mv-sr-only">${b}: </span>
                    <span>${v.deltaText}\u00a0${u.m3h_unit}</span>
                  `}
          </div>
        </div>

        <div class="mv-cv-preview-chips">
          <span class="mv-cv-flow-group is-supply" role="group" aria-label=${u.supply}>
            ${e.supplyAssignments.map(V=>h`
                <span
                  class="mv-chip mv-cv-flow-pill is-supply ${V.exceedsMax?"is-overloaded":""}"
                  title=${V.unit.name}
                >
                  <span class="mv-cv-flow-pill-name" aria-hidden="true">${V.unit.name}</span>
                  <span class="mv-cv-flow-pill-val" aria-hidden="true">${V.flow} ↑</span>
                  <span class="mv-sr-only">
                    ${Fe(V.unit.name,u.supply,V.flow,V.unit.max_airflow,V.exceedsMax)}
                  </span>
                </span>
              `)}
          </span>
          <span class="mv-cv-flow-group is-extract" role="group" aria-label=${u.extract}>
            ${e.extractAssignments.map(V=>h`
                <span
                  class="mv-chip mv-cv-flow-pill is-extract ${V.exceedsMax?"is-overloaded":""}"
                  title=${V.unit.name}
                >
                  <span class="mv-cv-flow-pill-name" aria-hidden="true">${V.unit.name}</span>
                  <span class="mv-cv-flow-pill-val" aria-hidden="true">${V.flow} ↓</span>
                  <span class="mv-sr-only">
                    ${Fe(V.unit.name,u.extract,V.flow,V.unit.max_airflow,V.exceedsMax)}
                  </span>
                </span>
              `)}
          </span>
        </div>

        <div class="mv-cv-preview-footer">
          ${_?h`
                  <span class="mv-cv-save-limit">
                    ${d.favorite_limit_reached.replaceAll("{max}",String(P))}
                  </span>
                `:h`
                  <button
                    type="button"
                    class="mv-btn-secondary mv-cv-save-trigger"
                    aria-expanded=${c?"true":"false"}
                    aria-controls=${c?"mv-cv-save-bar":w}
                    ?disabled=${m}
                    @click=${()=>a.saveOpen?a.cancelSave():a.openSave(n,t)}
                  >
                    <ha-icon icon="mdi:star-plus-outline" aria-hidden="true"></ha-icon>
                    <span>${d.favorite_save_btn}</span>
                  </button>
                `}
          ${f?h`
                  <span class="mv-cv-imbalance-note">
                    <ha-icon icon="mdi:scale-unbalanced" aria-hidden="true"></ha-icon>
                    <span>${d.preview_auto_balance_off}</span>
                  </span>
                `:w}
          ${l.length>0?h`
                  <span class="mv-cv-neutral-note">
                    ${d.neutral_unbalanced_note.replaceAll("{units}",l.join(", "))}
                  </span>
                `:w}
        </div>
      </div>
    `}}function Zt(s){let{data:n,roles:e,favs:t,saveBarOpen:a,displayAirflow:i,balanceAirflow:o,labels:r,common:l,controlsBusy:c}=s;return a?h`
    <div
      id="mv-cv-save-bar"
      class="mv-cv-save-bar"
      role="group"
      aria-label=${r.favorite_save_btn}
      @keydown=${d=>t.handleSaveBarKeyDown(d,c)}
    >
      <input
        type="text"
        class="mv-cv-save-input"
        maxlength=${B}
        .value=${pe(t.saveName)}
        aria-label=${r.favorite_name_label}
        placeholder=${r.favorite_name_placeholder}
        ?disabled=${c}
        @input=${d=>{d.currentTarget instanceof HTMLInputElement&&t.setSaveName(d.currentTarget.value)}}
        @keydown=${d=>t.handleSaveInputKeyDown(d,n,e,i,o,c)}
      />
      <div class="mv-cv-save-actions">
        <button
          type="button"
          class="mv-btn-tonal mv-cv-save-confirm"
          ?disabled=${c||!t.saveName.trim()}
          @click=${()=>t.confirmSave(n,e,i,o)}
        >
          ${r.favorite_save_confirm}
        </button>
        <button
          type="button"
          class="mv-btn-secondary mv-cv-save-cancel"
          ?disabled=${c}
          @click=${()=>t.cancelSave()}
        >
          ${l.cancel}
        </button>
      </div>
      <span class="mv-cv-fav-local-note mv-cv-save-note">${r.favorites_browser_local}</span>
    </div>
  `:w}function Jt(s){let{data:n,plan:e,hasHass:t,busyAction:a,userDirty:i,labels:o,controlsBusy:r,onStart:l,onReset:c}=s,d=n.active_cross_ventilation.active,u=a==="start",m=u?d?o.updating:o.starting:d?o.update_btn:o.start_btn;return h`
    <div class="mv-cv-footer-actions">
      <button
        type="button"
        class="${d?"mv-btn-tonal":"mv-btn-primary"} mv-cv-start-btn"
        aria-busy=${u?"true":"false"}
        ?disabled=${r||!t||!e.canStart||n.gateway_connected===!1}
        @click=${l}
      >
        <ha-icon
          icon=${u?"mdi:progress-clock":"mdi:play-circle-outline"}
          aria-hidden="true"
        ></ha-icon>
        <span>${m}</span>
      </button>

      ${i?h`
              <button
                type="button"
                class="mv-btn-secondary mv-cv-reset-btn"
                ?disabled=${r}
                @click=${c}
              >
                <ha-icon icon="mdi:restore" aria-hidden="true"></ha-icon>
                <span>${o.reset_draft}</span>
              </button>
            `:w}
    </div>
  `}var en=Me`
  :host {
    --mv-extract-color: #c2416b;
    --mv-extract-accent: color-mix(
      in oklab,
      var(--mv-extract-color) 68%,
      var(--primary-text-color, #212121)
    );
  }

  ha-card {
    container-name: mv-cv-card;
  }

  :host(:has(.mv-cv-fav-confirm)) {
    position: relative;
    z-index: 30;
  }

  .mv-cv-header-right {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
  }

  /* Collapse stack gap beneath empty mounted live regions (zero-height box from MV_CARD_CHROME_STYLES). */
  .mv-cv-live-region.is-empty {
    margin-block-end: calc(-1 * var(--mv-stack-gap, 12px));
  }

  .mv-cv-banner-title-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-height: 26px;
  }

  .mv-cv-banner-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    min-width: 0;
    max-width: 100%;
    margin-inline-start: auto;
  }

  .mv-cv-banner-actions button {
    max-width: 100%;
    min-height: 36px;
    font-variant-numeric: tabular-nums;
  }

  .mv-cv-write-retry {
    margin-inline-start: auto;
    align-self: center;
  }

  .mv-cv-suggestions,
  .mv-cv-presets {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .mv-cv-presets-head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 10px;
  }

  .mv-cv-section-label {
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  .mv-cv-fav-local-note {
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
    line-height: 1.3;
  }

  .mv-cv-suggestions-row,
  .mv-cv-presets-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .mv-cv-suggestion-btn,
  .mv-cv-preset-btn {
    max-width: 100%;
    text-align: start;
    overflow-wrap: anywhere;
  }

  .mv-cv-suggestion-btn {
    flex-wrap: wrap;
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 9%, var(--mv-surface-tonal));
  }

  .mv-cv-suggestion-btn:hover:where(:not(:disabled)) {
    background: var(--mv-active-fill);
  }

  .mv-cv-suggestion-btn ha-icon,
  .mv-cv-preset-btn.is-selected ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-cv-suggestion-detail {
    font-weight: 500;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .mv-cv-suggestion-btn.is-selected,
  .mv-cv-preset-btn.is-selected {
    background: var(--mv-active-fill);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .mv-cv-fav-pill {
    box-sizing: border-box;
    display: inline-flex;
    align-items: stretch;
    max-width: 100%;
    border-radius: var(--mv-radius-pill);
    border: none;
    background: var(--mv-surface-tonal);
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-cv-fav-pill.is-selected {
    background: var(--mv-active-fill);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .mv-cv-fav-apply {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 32px;
    min-width: 0;
    margin: 0;
    padding-block: 5px;
    padding-inline: 11px 9px;
    border: none;
    border-start-start-radius: var(--mv-radius-pill);
    border-end-start-radius: var(--mv-radius-pill);
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.2;
    cursor: pointer;
    --mdc-icon-size: 15px;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-cv-fav-apply ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    line-height: 1;
    color: var(--mv-primary-accent);
    flex-shrink: 0;
  }

  .mv-cv-fav-apply span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-box: normal;
  }

  .mv-cv-fav-delete {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    min-width: 30px;
    min-height: 32px;
    margin: 0;
    padding: 0 7px;
    border: none;
    border-inline-start: 1px solid var(--mv-divider);
    border-start-end-radius: var(--mv-radius-pill);
    border-end-end-radius: var(--mv-radius-pill);
    background: transparent;
    color: var(--mv-subtle-muted);
    cursor: pointer;
    flex-shrink: 0;
    --mdc-icon-size: 14px;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-cv-fav-delete ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    line-height: 1;
  }

  .mv-cv-fav-apply:focus-visible,
  .mv-cv-fav-delete:focus-visible {
    position: relative;
    z-index: 1;
  }

  .mv-cv-fav-apply:hover:not(:disabled) {
    background: var(--mv-state-hover);
  }

  .mv-cv-fav-delete:hover:not(:disabled) {
    background: var(--mv-tint-error);
    color: var(--mv-error-accent);
  }

  .mv-cv-fav-apply:disabled,
  .mv-cv-fav-delete:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .mv-cv-fav-confirm {
    margin-top: 2px;
  }

  @container mv-cv-card (min-width: 600px) {
    .mv-cv-presets {
      position: relative;
    }

    .mv-cv-fav-confirm {
      position: absolute;
      top: calc(100% + 8px);
      inset-inline-start: 0;
      z-index: 40;
      flex-direction: column;
      align-items: stretch;
      gap: 10px;
      width: min(360px, calc(100cqi - 32px));
      max-width: min(360px, calc(100vw - 24px));
      margin-top: 0;
      padding: 12px 14px;
      border-radius: var(--mv-radius-l);
      border: 1px solid var(--mv-border-overlay);
      border-inline-start: 3px solid var(--mv-error-accent);
      background: var(--mv-surface-overlay);
      box-shadow: var(--mv-shadow-popover);
    }

    .mv-cv-fav-confirm[data-popout-shifted] {
      translate: var(--mv-popout-shift-x, 0px) 0;
    }

    .mv-cv-fav-confirm[data-popout-placement="above"] {
      top: auto;
      bottom: calc(100% + 8px);
    }
  }

  .mv-cv-fav-delete-cancel,
  .mv-cv-fav-delete-confirm {
    min-height: 32px;
  }

  .mv-cv-workspace,
  .mv-cv-units-col,
  .mv-cv-console-col {
    display: contents;
  }

  .mv-cv-unit-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 10px;
  }

  .mv-cv-unit-meta {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    flex: 1 1 130px;
  }

  .mv-cv-unit-title-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
    min-height: 26px;
  }

  .mv-cv-unit-name {
    font-size: var(--mv-font-l);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .mv-cv-write-badge {
    display: inline-flex;
    align-items: center;
    align-self: center;
    gap: 4px;
  }

  .mv-cv-unit-context {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 2px 10px;
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .mv-cv-ctx-item {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    --mdc-icon-size: 13px;
  }

  .mv-cv-ctx-item ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 13px;
    height: 13px;
    line-height: 1;
    flex-shrink: 0;
  }

  .mv-cv-role-group {
    flex-shrink: 0;
  }

  .mv-cv-role-group .mv-seg-btn {
    padding: 5px 9px;
    gap: 4px;
  }

  .mv-cv-role-btn ha-icon {
    --mdc-icon-size: 17px;
  }

  .mv-cv-role-btn.role-supply.is-active {
    background: var(--mv-tint-info);
    box-shadow: inset 0 0 0 1.5px var(--mv-supply-accent);
    color: var(--primary-text-color, #212121);
  }

  .mv-cv-role-btn.role-supply.is-active ha-icon {
    color: var(--mv-supply-accent);
  }

  .mv-cv-role-btn.role-extract.is-active {
    background: color-mix(in srgb, var(--mv-extract-color) 16%, var(--mv-surface-card));
    box-shadow: inset 0 0 0 1.5px var(--mv-extract-accent);
    color: var(--primary-text-color, #212121);
  }

  .mv-cv-role-btn.role-extract.is-active ha-icon {
    color: var(--mv-extract-accent);
  }

  .mv-cv-controls {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding-top: 8px;
    border-top: 1px solid var(--mv-divider);
  }

  .mv-cv-slider-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 8px;
    min-height: 24px;
  }

  .mv-cv-slider-readout {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    max-width: 100%;
    margin-inline-start: auto;
  }

  .mv-cv-limit-pill {
    color: var(--mv-subtle-muted);
  }

  .mv-cv-limit-pill.is-exceeded {
    color: var(--primary-text-color, #212121);
  }

  .mv-cv-slider-val {
    font-size: var(--mv-font-xl);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
    white-space: nowrap;
  }

  .mv-cv-options-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
  }

  .mv-cv-balance-wrap {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 0;
    min-width: 0;
    max-width: 100%;
    min-height: 32px;
    padding-inline: 0 7px;
    border-radius: var(--mv-radius-l);
    background: var(--mv-surface-tonal);
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-cv-balance-wrap:hover:where(:not(.is-disabled)) {
    background: var(--mv-surface-tonal-hover);
  }

  .mv-cv-balance-wrap.is-active {
    background: var(--mv-active-fill);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .mv-cv-balance-wrap.is-active:hover:where(:not(.is-disabled)) {
    background: var(--mv-active-fill-hover);
  }

  .mv-cv-balance-wrap.is-disabled {
    opacity: 0.55;
  }

  .mv-cv-balance-btn {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    max-width: 100%;
    min-height: 32px;
    margin: 0;
    padding-block: 5px;
    padding-inline: 8px 5px;
    border-radius: var(--mv-radius-pill);
    border: none;
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    text-align: start;
    cursor: pointer;
  }

  .mv-cv-balance-btn:disabled {
    cursor: not-allowed;
  }

  .mv-cv-balance-tip {
    flex-shrink: 0;
    --mv-tip-size: 18px;
    --mv-tip-border: color-mix(in srgb, var(--primary-text-color, #212121) 52%, transparent);
    --mv-tip-bg: color-mix(in srgb, var(--primary-text-color, #212121) 6%, transparent);
    --mv-tip-color: var(--primary-text-color, #212121);
  }

  .mv-cv-preview {
    container-type: inline-size;
    container-name: mv-cv-preview;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px 2px 2px;
    border-top: 1px solid var(--mv-divider);
  }

  .mv-cv-preview-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px;
    min-height: 20px;
  }

  .mv-cv-preview-empty {
    font-size: var(--mv-font-m);
    color: var(--mv-subtle-muted);
    line-height: var(--mv-lh-normal);
  }

  .mv-cv-stage {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .mv-cv-stage .mv-hf-balance-pill {
    gap: 4px;
  }

  .mv-cv-balance-prefix {
    display: inline;
  }

  .mv-cv-stage-side {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .mv-cv-stage-side.is-extract {
    justify-content: flex-end;
    text-align: end;
  }

  .mv-cv-stage-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    --mdc-icon-size: 28px;
    flex-shrink: 0;
  }

  .mv-cv-stage-icon ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    line-height: 1;
  }

  .mv-cv-stage-icon.is-supply {
    color: var(--mv-hf-supply);
  }

  .mv-cv-stage-icon.is-extract {
    color: var(--mv-hf-extract);
  }

  :host(:dir(rtl))
    ha-icon:is([icon="mdi:home-import-outline"], [icon="mdi:home-export-outline"]) {
    transform: scaleX(-1);
  }

  .mv-cv-stage-stack {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
    min-width: 0;
  }

  .mv-cv-stage-val-row {
    display: inline-flex;
    align-items: baseline;
    gap: 3px;
    font-variant-numeric: tabular-nums;
    line-height: 1.1;
  }

  .mv-cv-stage-side.is-extract .mv-cv-stage-val-row {
    justify-content: flex-end;
  }

  .mv-cv-stage-val {
    font-size: var(--mv-font-hero, 1.5rem);
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: -0.02em;
    color: var(--primary-text-color, #212121);
    white-space: nowrap;
  }

  .mv-cv-stage-unit {
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.15;
    color: var(--mv-subtle-muted);
    white-space: nowrap;
  }

  .mv-cv-stage-label {
    font-size: var(--mv-font-s);
    font-weight: 500;
    line-height: 1.15;
    color: var(--mv-subtle-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .mv-cv-stage-house {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    min-width: 0;
  }

  .mv-cv-preview-chips {
    display: flex;
    flex-wrap: wrap;
    align-items: flex-start;
    justify-content: space-between;
    gap: 6px 12px;
    padding-top: 8px;
    border-block-start: 1px solid var(--mv-divider);
  }

  .mv-cv-flow-group {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
    min-width: 0;
    max-width: 100%;
  }

  .mv-cv-flow-group.is-extract {
    justify-content: flex-end;
    margin-inline-start: auto;
  }

  .mv-cv-flow-pill {
    min-width: 0;
    gap: 5px;
    background: var(--mv-surface-card);
  }

  .mv-cv-flow-pill-name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-box: normal;
  }

  .mv-cv-flow-pill-val {
    flex-shrink: 0;
    font-weight: 700;
    white-space: nowrap;
  }

  .mv-cv-flow-pill.is-supply {
    background: var(--mv-tint-info);
  }

  .mv-cv-flow-pill.is-extract {
    background: color-mix(in srgb, var(--mv-extract-color) 14%, var(--mv-surface-card));
  }

  .mv-cv-flow-pill.is-overloaded {
    background: var(--mv-tint-error);
    box-shadow: inset 0 0 0 1.5px var(--mv-error-accent);
  }

  .mv-cv-preview-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 8px;
  }

  .mv-cv-neutral-note {
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
    line-height: 1.3;
    flex: 1 1 160px;
    min-width: 0;
  }

  .mv-cv-imbalance-note {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    --mdc-icon-size: 14px;
  }

  .mv-cv-imbalance-note ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    line-height: 1;
    color: var(--mv-warn-accent);
    flex-shrink: 0;
  }

  .mv-cv-save-trigger {
    min-height: 30px;
  }

  .mv-cv-save-limit {
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .mv-cv-save-bar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    padding: 10px 12px;
    border-radius: var(--mv-radius-m);
    border: none;
    background: var(--mv-active-fill);
  }

  .mv-cv-save-input {
    box-sizing: border-box;
    flex: 1 1 160px;
    min-width: 0;
    min-height: 34px;
    padding: 6px 10px;
    border-radius: var(--mv-radius-s);
    border: 1px solid var(--mv-control-border);
    background: var(--mv-surface-card);
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-m);
    line-height: 1.25;
  }

  .mv-cv-save-input::placeholder {
    color: var(--secondary-text-color, #727272);
    opacity: 1;
  }

  .mv-cv-save-input:focus {
    outline: var(--mv-focus-ring);
    outline-offset: 1px;
    border-color: var(--mv-primary-accent);
  }

  .mv-cv-save-input:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .mv-cv-save-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    max-width: 100%;
    margin-inline-start: auto;
    flex-shrink: 0;
  }

  .mv-cv-save-confirm,
  .mv-cv-save-cancel {
    min-height: 32px;
  }

  .mv-cv-save-note {
    flex-basis: 100%;
  }

  .mv-cv-unbalanced-warning {
    font-variant-numeric: tabular-nums;
  }

  @container mv-hf-canvas (min-width: 440px) and (max-width: 499px) {
    .mv-cv-stage-side {
      gap: 6px;
    }

    .mv-cv-stage-icon {
      width: 22px;
      height: 22px;
      --mdc-icon-size: 22px;
    }

    .mv-cv-stage-val {
      font-size: var(--mv-font-kpi, 1.25rem);
    }

    .mv-cv-stage-unit {
      font-size: var(--mv-font-s);
    }
  }

  @container mv-cv-preview (max-width: 380px) {
    .mv-cv-stage-side {
      gap: 6px;
    }

    .mv-cv-stage-icon {
      width: 22px;
      height: 22px;
      --mdc-icon-size: 22px;
    }

    .mv-cv-stage-val {
      font-size: var(--mv-font-kpi, 1.25rem);
    }

    .mv-cv-stage-unit {
      font-size: var(--mv-font-s);
    }

    .mv-cv-stage-house .mv-hf-stage {
      height: 92px;
    }

    .mv-cv-stage-house .mv-hf-svg {
      height: 108px;
    }
  }

  .mv-cv-issue-action {
    max-width: 100%;
    flex-shrink: 0;
    align-self: center;
    margin-inline-start: auto;
    font-variant-numeric: tabular-nums;
  }

  .mv-cv-footer-actions {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    padding-top: 8px;
    border-top: 1px solid var(--mv-divider);
  }

  .mv-cv-footer-actions button {
    max-width: 100%;
    min-height: 36px;
    font-variant-numeric: tabular-nums;
  }

  .mv-cv-reset-btn {
    margin-inline-start: auto;
  }

  @container mv-cv-card (min-width: 820px) {
    .mv-cv-workspace {
      display: grid;
      grid-template-columns: minmax(0, 1.12fr) minmax(0, 1fr);
      gap: 20px;
      align-items: start;
    }

    .mv-cv-units-col {
      display: flex;
      flex-direction: column;
      min-width: 0;
      container-type: inline-size;
      container-name: mv-cv-units;
    }

    .mv-cv-console-col {
      display: flex;
      flex-direction: column;
      gap: var(--mv-stack-gap, 12px);
      min-width: 0;
      padding-inline-start: 20px;
      border-inline-start: 1px solid var(--mv-divider);
      container-type: inline-size;
      container-name: mv-cv-console;
    }

    .mv-cv-units-col:has(mv-tooltip[data-open]),
    .mv-cv-console-col:has(mv-tooltip[data-open]) {
      position: relative;
      z-index: 5;
    }

    .mv-cv-console-col .mv-cv-controls {
      padding-top: 0;
      border-top: none;
    }
  }

  @container (max-width: 440px) {
    .mv-cv-role-group {
      width: 100%;
    }

    .mv-cv-role-group .mv-seg-btn {
      flex: 1 1 0;
      padding-inline: 6px;
    }

    .mv-cv-banner-actions {
      display: flex;
      flex-direction: column;
      align-items: stretch;
      width: 100%;
      margin-inline-start: 0;
    }

    .mv-cv-banner-actions button {
      width: 100%;
    }

    .mv-cv-footer-actions {
      display: flex;
      flex-direction: column;
      align-items: stretch;
    }

    .mv-cv-footer-actions button {
      width: 100%;
      margin-inline-start: 0;
    }

    .mv-cv-save-actions,
    .mv-cv-fav-confirm .mv-confirm-actions {
      width: 100%;
      margin-inline-start: 0;
    }

    .mv-cv-save-actions button,
    .mv-cv-fav-confirm .mv-confirm-actions button {
      flex: 1 1 0;
    }
  }

  @media (pointer: coarse) {
    .mv-cv-fav-apply,
    .mv-cv-fav-delete,
    .mv-cv-balance-wrap,
    .mv-cv-balance-btn,
    .mv-cv-save-trigger,
    .mv-cv-save-confirm,
    .mv-cv-save-cancel,
    .mv-cv-fav-delete-cancel,
    .mv-cv-fav-delete-confirm {
      min-height: 40px;
    }
  }

  @media (forced-colors: active) {
    .mv-cv-suggestion-btn.is-selected,
    .mv-cv-preset-btn.is-selected,
    .mv-cv-role-btn.role-supply.is-active,
    .mv-cv-role-btn.role-extract.is-active {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
      box-shadow: none;
    }

    .mv-cv-suggestion-btn.is-selected ha-icon,
    .mv-cv-suggestion-btn.is-selected .mv-cv-suggestion-detail,
    .mv-cv-preset-btn.is-selected ha-icon,
    .mv-cv-role-btn.role-supply.is-active ha-icon,
    .mv-cv-role-btn.role-extract.is-active ha-icon {
      color: HighlightText;
    }

    .mv-cv-fav-pill,
    .mv-cv-balance-wrap {
      border: 1px solid ButtonBorder;
    }

    .mv-cv-fav-pill.is-selected,
    .mv-cv-balance-wrap.is-active {
      border: 2px solid Highlight;
    }

    .mv-cv-fav-delete {
      border-inline-start-color: ButtonBorder;
    }

    .mv-cv-save-bar {
      border: 1px solid CanvasText;
    }

    .mv-cv-flow-pill.is-overloaded {
      border: 2px solid Highlight;
    }

    .mv-cv-save-input {
      border-color: ButtonBorder;
      background: Field;
      color: FieldText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-cv-balance-wrap,
    .mv-cv-fav-pill,
    .mv-cv-fav-apply,
    .mv-cv-fav-delete {
      transition: none;
    }
  }
`;function j(s){let n=0;for(let e of s)g(e.max_airflow)&&e.max_airflow>n&&(n=Math.floor(e.max_airflow));return Math.max(1,n)}function ke(s){let n=g(s)&&s>=1?Math.floor(s):100;return Math.min(n,qe)}function $e(s){if(s.gateway_connected===!1)return null;let n=[],e=!1;for(let a of s.units){if(!a.available){e=!0;continue}let i=a.device_id?.trim();i&&n.push(i)}if(e)return n.length>0?{device_id:n}:null;let t=s.gateway_device_id?.trim();return t?{device_id:t}:n.length>0?{device_id:n}:null}function tn(s,n){let e=!1,t=!1;for(let a of s){let i=R(n,a.key);if(i==="supply"?e=!0:i==="extract"&&(t=!0),e&&t)return!0}return!1}function nn(s,n){return s===n?!0:!s||!n||s.length!==n.length?!1:s.every((e,t)=>e===n[t])}function An(s,n){return s.name===n.name&&s.airflow===n.airflow&&s.balance_airflow===n.balance_airflow&&nn(s.supply_units,n.supply_units)&&nn(s.extract_units,n.extract_units)}var an=class extends nt{constructor(){super({subscribeType:K.subscribeCrossVentilation,fallbackType:K.crossVentilation,initialConfig:{}});this._lastEntryId=void 0;this._lastAction=null;this._flowRates=null;this._actionGen=0;this._onAirflowPreview=e=>{if(this._busyAction!==null)return;let t=e.detail?.value;g(t)&&(this._airflowPreview=Math.max(1,Math.round(t)))};this._onAirflowCommit=e=>{if(this._airflowPreview=null,this._busyAction!==null)return;let t=e.detail?.value;g(t)&&this._setAirflow(t)};this._onAirflowCancel=()=>{this._airflowPreview=null};this._svgUid=vt(),this._animVis=new We(this),this._flowAnim=new Ke(this),this._outsidePointer=new Ge(this),this._popoutPosition=new ot(this),this._roles={},this._airflow=W,this._airflowPreview=null,this._balanceAirflow=!0,this._activeSource=null,this._busyAction=null,this._actionError=null,this._retrySensorTargets=null,this._userDirty=!1,this._favs=new ue(this,{getEntryId:()=>this._widget.data?.found?this._widget.data.entry_id:void 0,getHass:()=>this._widget.hass,getLang:()=>this._lang(),isBusy:()=>this._busyAction!==null,onSyncFavorites:e=>{let t=this._activeSource;t?.kind==="favorite"&&!e.some(a=>a.id===t.id)&&(this._activeSource=null)},onSaved:e=>{this._activeSource={kind:"favorite",id:e}},onDeleted:()=>{}})}static{this._meta=Le("meltem-cross-ventilation-card")}static{this.styles=[Ue,Ie,Be,De,ze,He,Oe,Ee,Ne,lt,Te,en]}static{this.properties={_roles:{state:!0},_airflow:{state:!0},_airflowPreview:{state:!0},_balanceAirflow:{state:!0},_activeSource:{state:!0},_busyAction:{state:!0},_actionError:{state:!0},_retrySensorTargets:{state:!0},_userDirty:{state:!0}}}_normalizeConfig(e,t){return $t(t)}_configResetAction(e,t,a){return a?super._configResetAction(e,t,a):"refetch"}_onConfigChanged(e,t,a){let i=!a,o=this._airflow,r=this._balanceAirflow,l=this._loadedUnitMaxAirflow();if(i||t.default_airflow!==e.default_airflow){let d=t.default_airflow??W;this._airflow=l!==null?Math.min(l,d):d,this._airflowPreview=null}(i||t.default_balance_airflow!==e.default_balance_airflow)&&(this._balanceAirflow=t.default_balance_airflow??!0);let c=this._activeSource;if(c?.kind==="preset"){let d=(t.presets??[]).find(m=>m.name===c.name),u=(e.presets??[]).find(m=>m.name===c.name);(!d||u&&!An(u,d))&&(this._activeSource=null)}(this._airflow!==o||this._balanceAirflow!==r)&&(this._activeSource=null)}_onHassChanged(e,t){t||(this._actionGen+=1,this._busyAction=null,this._lastAction=null,this._airflowPreview=null,this._actionError=null,this._retrySensorTargets=null,this._favs.closeSave(),this._favs.closeDeleteConfirm())}disconnectedCallback(){this._outsidePointer.stop(),this._popoutPosition.stop(),super.disconnectedCallback(),this._actionGen+=1,this._busyAction=null,this._airflowPreview=null,this._flowRates=null,this._favs.closeSave(),this._favs.closeDeleteConfirm()}updated(){this._syncFlowAnimations();let e=this._favs.pendingDeleteId!==null;this._outsidePointer.sync(e&&this._busyAction===null,()=>this._favs.closeDeleteConfirm(),t=>{let a=this.shadowRoot?.querySelector(".mv-cv-fav-confirm");return a&&t.includes(a)?!0:t.some(i=>i instanceof Element&&i.classList.contains("mv-cv-fav-delete"))}),this._popoutPosition.sync(e,()=>[{panel:this.shadowRoot?.querySelector(".mv-cv-fav-confirm"),preferredPlacement:"below"}])}_syncFlowAnimations(){this._flowAnim.setPaused(this._animVis.paused);let e=this._flowRates;mt(e?this.shadowRoot:null,this._flowAnim,e??{supplyRate:0,extractRate:0,interiorRate:0})}_loadedUnitMaxAirflow(){let e=this._widget.data;return!e?.found||e.units.length===0?null:j(e.units)}_watchKey(){let e=this._widget.data;return e?.found?Qe(this._widget.hass?.states,[...Object.values(e.gateway_entities??{}),...e.units.flatMap(t=>[t.operation_mode_entity_id,...Object.values(t.entities??{})])]):""}_hassReactivitySignature(e){let t=this._widget.data;if(!e||!t?.found)return null;let a=[];for(let i of t.units)a.push(H(e,me(i.entities?.extract_air_temperature)),H(e,me(i.entities?.outdoor_air_temperature)));return a.join("|")}_onPayload(e){if(!e.found){this._favs.closeSave(),this._favs.closeDeleteConfirm(),this._airflowPreview=null;return}if(this._lastEntryId!==void 0&&e.entry_id!==this._lastEntryId&&(this._actionError=null,this._retrySensorTargets=null,this._lastAction=null,this._airflowPreview=null),this._lastEntryId=e.entry_id,this._favs.syncFromPayload(e),e.units.length<2){this._favs.closeSave(),this._favs.closeDeleteConfirm(),this._airflowPreview=null;return}if(this._favs.saveOpen&&!tn(e.units,this._roles)&&this._favs.closeSave(),this._userDirty||this._airflowPreview!==null)return;let t=j(e.units);if(e.active_cross_ventilation.active){let a=we(e.units,e.active_cross_ventilation);this._roles=a.roles,this._airflow=Math.min(t,a.airflow),this._balanceAirflow=a.balanceAirflow}else this._airflow>t&&(this._airflow=t)}_mutateDraft(e){this._busyAction===null&&(this._userDirty=!0,this._airflowPreview=null,e.roles!==void 0&&(this._roles=e.roles),e.airflow!==void 0&&(this._airflow=e.airflow),e.balanceAirflow!==void 0&&(this._balanceAirflow=e.balanceAirflow),this._activeSource=e.source??null,e.closeSave&&this._favs.closeSave(),this._favs.closeDeleteConfirm(),this._actionError=null)}_resetDraft(e){if(this._busyAction!==null)return;let t=j(e.units);if(this._userDirty=!1,this._airflowPreview=null,this._activeSource=null,this._actionError=null,this._favs.closeSave(),this._favs.closeDeleteConfirm(),e.active_cross_ventilation.active){let a=we(e.units,e.active_cross_ventilation);this._roles=a.roles,this._airflow=Math.min(t,a.airflow),this._balanceAirflow=a.balanceAirflow}else{this._roles={};let a=this._config.default_airflow??W;this._airflow=Math.min(t,a),this._balanceAirflow=this._config.default_balance_airflow??!0}Z(this,[".mv-cv-start-btn",".mv-cv-role-btn"])}_setUnitRole(e,t,a){if((R(this._roles,t)??"neutral")===a)return;let i={...this._roles};L(i,t,a),this._mutateDraft({roles:i,closeSave:!tn(e,i)})}_applyPreset(e,t){let a=j(e);this._mutateDraft({roles:xe(e,t),airflow:g(t.airflow)?Math.min(a,Math.max(1,Math.round(t.airflow))):void 0,balanceAirflow:typeof t.balance_airflow=="boolean"?t.balance_airflow:void 0,source:{kind:"preset",name:t.name},closeSave:!0})}_applyFavorite(e,t){let a=j(e);this._mutateDraft({roles:xe(e,t),airflow:g(t.airflow)?Math.min(a,Math.max(1,Math.round(t.airflow))):Math.min(a,W),balanceAirflow:t.balance_airflow,source:{kind:"favorite",id:t.id},closeSave:!0});let i=Ft(e,t);if(i>0){let o=O(T,this._lang()),r=i===1?o.toast_favorite_missing_units_one:o.toast_favorite_missing_units;M(E(r,{name:t.name,count:i}),{host:this,kind:"warning"})}}_applySuggestion(e,t){let a=Ce(e,t),i=Ve(e,a,this._airflow,this._balanceAirflow);this._mutateDraft({roles:a,airflow:i.maxFeasibleAirflow>0&&this._airflow>i.maxFeasibleAirflow?i.maxFeasibleAirflow:void 0,source:{kind:"suggestion",kindName:t.kind},closeSave:!0})}_dismissActionError(){this._actionError=null,this._retrySensorTargets=null,Z(this,[".mv-cv-start-btn",".mv-cv-resume-btn",".mv-cv-sensor-btn",".mv-cv-role-btn"])}_onSwapDirection(){this._mutateDraft({roles:Rt(this._roles)})}_setAirflow(e){g(e)&&this._mutateDraft({airflow:Math.max(1,Math.round(e))})}_toggleBalance(){this._mutateDraft({balanceAirflow:!this._balanceAirflow})}async _runAction(e,t){let a=this._widget.hass;if(!a||this._busyAction!==null)return;let i=++this._actionGen,o=()=>i===this._actionGen&&this.isConnected;this._airflowPreview=null,this._busyAction=e,this._actionError=null,this._retrySensorTargets=null;try{let r=await t(a,o);if(!o()||r===null)return;M(r,{host:this,kind:"info"}),this._widget.isSubscribed||this._widget.refresh()}catch(r){if(!o())return;let l=X(r,void 0,this._lang());this._actionError=l,M(l,{host:this,kind:"error"})}finally{i===this._actionGen&&(this._busyAction=null)}}async _startCrossVentilation(e,t,a){if(this._busyAction!==null||!t.canStart||e.gateway_connected===!1)return;let i=t.supplyAssignments.map(c=>c.unit.device_id?.trim()).filter(c=>!!c),o=t.extractAssignments.map(c=>c.unit.device_id?.trim()).filter(c=>!!c);if(i.length!==t.supplyAssignments.length||o.length!==t.extractAssignments.length)return;let r=Math.max(1,Math.round(a));this._airflowPreview!==null&&(this._airflow=r,this._airflowPreview=null,this._userDirty=!0);let l=O(T,this._lang());this._lastAction="start",await this._runAction("start",async(c,d)=>(await he(c,"meltem_ventilation","set_cross_ventilation",{supply_devices:i,extract_devices:o,airflow:r,balance_airflow:this._balanceAirflow}),d()&&(this._userDirty=!1),E(l.toast_started,{supply:t.totalSupply,extract:t.totalExtract})))}async _resumeBalanced(e){let t=$e(e);if(!t)return;let a=ke(e.max_common_airflow),i=O(T,this._lang());this._lastAction="resume",await this._runAction("resume",async(o,r)=>(await he(o,"meltem_ventilation","set_airflow",{supply_airflow:a,extract_airflow:a},t),r()&&(this._userDirty=!1),i.toast_resumed.replaceAll("{value}",String(a))))}async _resumeSensorAuto(e,t){if(!this._widget.hass||this._busyAction!==null||e.gateway_connected===!1||!e.units.some(u=>u.available&&z(u)))return;let a=ke(e.max_common_airflow),i=this._lang(),o=O(T,i),r=O(fe,i),l=Ze(e.units,a),{sensorTargets:c,plainBalancedTargets:d}=l;if(!t&&c.length===0&&d.length===0){this._actionError=null,this._retrySensorTargets=null,M(r.toast_sensor_already_active,{host:this,kind:"info"});return}this._lastAction="sensor",await this._runAction("sensor",async(u,m)=>{let p=t??Xe(u,l),_=await Je(p,i,m);if(_.aborted)return null;if(!_.ok){let v=_.errorMessage??"";this._actionError=v;let f=p.slice(_.updated.length);return this._retrySensorTargets=f.length>0?f:null,M(v,{host:this,kind:"error"}),_.updated.length>0&&!this._widget.isSubscribed&&this._widget.refresh(),null}return this._retrySensorTargets=null,this._userDirty=!1,c.length>0&&d.length>0?E(r.toast_sensor_mixed,{sensor_count:c.length,plain_count:d.length,value:a}):c.length>0?c.length<e.units.length?E(r.toast_sensor_sent_partial,{count:c.length,total:e.units.length}):r.toast_sensor_sent:o.toast_resumed.replaceAll("{value}",String(a))})}_resolveWriteRetryHandler(e,t,a){if(e.gateway_connected===!1)return null;let i=e.units.some(r=>r.available&&z(r)),o=$e(e)!==null;if(this._lastAction==="sensor"&&i){let r=this._retrySensorTargets;return()=>{this._resumeSensorAuto(e,r??void 0)}}return this._lastAction==="resume"&&o?()=>{this._resumeBalanced(e)}:this._lastAction==="start"&&t.canStart?()=>{this._startCrossVentilation(e,t,a)}:this._lastAction===null&&!this._userDirty&&o?()=>{this._resumeBalanced(e)}:null}_renderWorkspace(e){let{data:t,plan:a,displayAirflow:i,unitMaxSlider:o,effectiveLimit:r,hasAnyAssigned:l,neutralUnbalancedUnits:c,saveBarOpen:d,visibleIssues:u,showUnbalancedWarning:m,unbalancedDeltaText:p,lang:_,labels:v,common:f,controlsBusy:b,gatewayOffline:C}=e,S=Xt({data:t,plan:a,roles:this._roles,favs:this._favs,svgUid:this._svgUid,dark:et(this,this._widget.hass),animPaused:this._animVis.paused,neutralUnbalancedUnits:c,saveBarOpen:d,labels:v,common:f,controlsBusy:b});return this._flowRates=S.flowRates,h`
      <div class="mv-cv-workspace">
        <div class="mv-cv-units-col">
          <div class="mv-divider-list">
            ${t.units.map(A=>Wt({host:this,hass:this._widget.hass,units:t.units,unit:A,roles:this._roles,lang:_,labels:v,common:f,controlsBusy:b,gatewayOffline:C,onSetUnitRole:(k,y,x)=>this._setUnitRole(k,y,x)}))}
          </div>
        </div>

        <div class="mv-cv-console-col">
          ${Qt({airflow:this._airflow,displayAirflow:i,balanceAirflow:this._balanceAirflow,unitMaxSlider:o,effectiveLimit:r,hasAnyAssigned:l,animPaused:this._animVis.paused,labels:v,common:f,controlsBusy:b,onAirflowPreview:this._onAirflowPreview,onAirflowCommit:this._onAirflowCommit,onAirflowCancel:this._onAirflowCancel,onToggleBalance:()=>this._toggleBalance(),onSwapDirection:()=>this._onSwapDirection()})}
          ${S.template}
          ${Zt({data:t,roles:this._roles,favs:this._favs,saveBarOpen:d,displayAirflow:i,balanceAirflow:this._balanceAirflow,labels:v,common:f,controlsBusy:b})}

          <div
            class="mv-alert-stack ${u.length===0&&!m?"is-empty":""}"
            role="status"
            aria-live="polite"
          >
            ${u.map(A=>Nt({issue:A,labels:v,controlsBusy:b,onApplyMax:k=>this._setAirflow(k)}))}
            ${m?G({severity:"warning",icon:a.totalSupply>a.totalExtract?"mdi:alert-outline":"mdi:fireplace-off",title:a.totalSupply>a.totalExtract?Y(_)?`Unausgeglichener Luftstrom (${p} ${f.m3h_unit} \xDCberdruck) kann feuchte Raumluft in die Au\xDFenw\xE4nde dr\xFCcken.`:`Unbalanced airflow (${p} ${f.m3h_unit} overpressure) can push moist indoor air into outer building walls.`:v.unbalanced_safety_warning.replaceAll("{delta}",p),extraClass:"mv-cv-unbalanced-warning"}):w}
          </div>

          ${Jt({data:t,plan:a,hasHass:!!this._widget.hass,busyAction:this._busyAction,userDirty:this._userDirty,labels:v,controlsBusy:b,onStart:()=>{this._startCrossVentilation(t,a,i)},onReset:()=>this._resetDraft(t)})}
        </div>
      </div>
    `}render(){this._flowRates=null;let e=this._lang(),t=O(fe,e),a=O(T,e),i=this._widget.data,o=it({loading:!i,hasData:!!(i?.found&&i.units.length>=2),error:this._widget.error,lang:e,skeletonHeights:[20,52,52,36],onRetry:this._widget.retry,errorFirst:!0,emptyMessage:i&&(!i.found||i.units.length<2)?i.found?a.need_two_units:t.no_units:void 0,emptyIcon:"mdi:swap-horizontal-bold"});if(o)return o;let r=i,l=this._airflowPreview??this._airflow,c=r.gateway_connected===!1,d=Ve(r.units,this._roles,l,this._balanceAirflow,t.m3h_unit,c),u=Ot(r,d),m=It(r.units,r.active_cross_ventilation),p=j(r.units),_=d.maxFeasibleAirflow>0&&d.maxFeasibleAirflow<p?d.maxFeasibleAirflow:null,v=ke(r.max_common_airflow),f=r.units.filter(F=>(R(this._roles,F.key)??"neutral")==="neutral"&&g(F.supply_air_flow)&&g(F.extract_air_flow)&&F.supply_air_flow!==F.extract_air_flow).map(F=>F.name),b=d.supplyAssignments.length>0||d.extractAssignments.length>0,C=d.supplyAssignments.length>0&&d.extractAssignments.length>0,S=this._favs.saveOpen&&C&&this._favs.favorites.length<P,A=d.issues.filter(F=>F.kind!=="need_both"),k=C&&!this._balanceAirflow&&!d.balanced,y=k?ce(d.totalSupply,d.totalExtract).deltaText:"",x=Lt(r),$=this._busyAction!==null,I=this._config.show_header!==!1,D=!!this._widget.hass;return h`
      <ha-card class="tone-${u}">
        ${Kt({host:this,hass:this._widget.hass,showHeader:I,data:r,plan:d,tone:u,lang:e,labels:a,common:t})}

        <div class="mv-stack">
          ${st(this._widget.error,t.retry,this._widget.retry)}
          ${Gt({data:r,showHeader:I,hasHass:D,writeSummary:m,retryHandler:m.issueUnits.length>0?this._resolveWriteRetryHandler(r,d,l):null,labels:a,controlsBusy:$})}
          ${qt({data:r,hasHass:D,busyAction:this._busyAction,animPaused:this._animVis.paused,hasBalancedTarget:$e(r)!==null,writeSummary:m,returnFlow:v,labels:a,common:t,controlsBusy:$,onResumeBalanced:()=>{this._resumeBalanced(r)},onResumeSensorAuto:()=>{this._resumeSensorAuto(r)}})}

          ${J({role:"alert",politeness:"assertive",extraClass:"mv-cv-live-region",content:at({message:this._actionError,retry:this._retrySensorTargets&&!c?{label:Y(e)?"Verbleibende wiederholen":"Retry remaining",onRetry:()=>{this._resumeSensorAuto(r,this._retrySensorTargets??void 0)},disabled:$||!D,dataAction:"retry-remaining"}:null,dismissLabel:t.close,onDismiss:()=>this._dismissActionError()})})}

          ${jt({hass:this._widget.hass,data:r,roles:this._roles,activeSource:this._activeSource,suggestions:x,lang:e,labels:a,controlsBusy:$,onApplySuggestion:F=>this._applySuggestion(r.units,F)})}
          ${Yt({data:r,presets:this._config.presets??[],favs:this._favs,activeSource:this._activeSource,lang:e,labels:a,common:t,controlsBusy:$,onApplyPreset:F=>this._applyPreset(r.units,F),onApplyFavorite:F=>this._applyFavorite(r.units,F)})}

          ${this._renderWorkspace({data:r,plan:d,displayAirflow:l,unitMaxSlider:p,effectiveLimit:_,hasAnyAssigned:b,neutralUnbalancedUnits:f,saveBarOpen:S,visibleIssues:A,showUnbalancedWarning:k,unbalancedDeltaText:y,lang:e,labels:a,common:t,controlsBusy:$,gatewayOffline:c})}
        </div>
      </ha-card>
    `}};export{an as MeltemCrossVentilationCard};
