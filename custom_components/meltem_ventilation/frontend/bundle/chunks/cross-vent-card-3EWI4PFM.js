// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as rt,b as ve,c as ot,d as lt,e as ct,g as ne,h as dt,i as ut,j as vt,k as mt}from"./chunk-W2A2AT4O.js";import{d as ze}from"./chunk-JPR4MEZX.js";import"./chunk-NEROXSGL.js";import"./chunk-T3GSHKFG.js";import{a as st}from"./chunk-KEK3GS4B.js";import"./chunk-WCEW25TP.js";import{a as Ne,c as Ke,f as Je,l as et}from"./chunk-TBT4MAD4.js";import{A as Be,Aa as te,B as De,C as Oe,E as He,H as de,K as E,M as We,P as Ge,S as je,T as M,V as qe,W as Ye,X as K,Y as Qe,Z as Xe,aa as ee,b as Pe,ba as D,c as f,f as b,ha as q,ia as ue,ja as Ze,p as ce,ra as Y,s as Le,u as Me,ua as tt,va as nt,w as Ee,x as Ue,xa as at,y as Te,ya as it,z as Ie,za as W}from"./chunk-NQ2CIAPB.js";import{d as Fe}from"./chunk-AVGWQHU4.js";import{a as g,e as F,f as L,g as ke,m as $e,n as Z,p as J,r as j,w as Re,z as le}from"./chunk-PJFY7XH3.js";var U={en:{title:"Cross-ventilation studio",status_blocked:"Check setup",need_two_units:"Cross-ventilation requires at least two configured Meltem ventilation units.",suggestions_label:"Suggestions",suggestion_summer_cooling:"Cool warmest rooms",suggestion_summer_detail:"{warmest} (outdoor {outdoor})",suggestion_air_quality:"Purge stale air",suggestion_air_quality_co2:"{co2} ppm",suggestion_air_quality_both:"{co2} ppm \xB7 {humidity}",suggestion_draft_only:"fills draft only",presets_label:"Scene presets",presets_and_favorites_label:"Presets & favorites",favorites_label:"Saved favorites",favorite_save_btn:"Save favorite",favorite_limit_reached:"Max {max} favorites",favorite_name_label:"Favorite name",favorite_name_placeholder:"e.g. Summer night",favorite_save_confirm:"Save",favorite_delete_aria:"Delete favorite {name}",toast_favorite_saved:"Favorite \u201C{name}\u201D saved",toast_favorite_deleted:"Favorite \u201C{name}\u201D removed",toast_favorite_storage_error:"Could not update favorites in browser storage",toast_favorite_missing_units:"Favorite \u201C{name}\u201D: {count} saved units no longer available",toast_favorite_missing_units_one:"Favorite \u201C{name}\u201D: 1 saved unit no longer available",role_neutral:"Unchanged",unit_live_flow_aria:"Supply {supply} m\xB3/h, Extract {extract} m\xB3/h",slider_limit_hint:"max {max} m\xB3/h",slider_limit_exceeded:"Target exceeds maximum feasible setting of {max} m\xB3/h.",frost_badge:"Frost protection",airflow_label:"Target airflow per unit",airflow_label_balanced:"Base airflow (auto-balanced)",balance_toggle:"Auto-balance total flow",balance_tooltip:"Balances total supply and extract airflow across uneven group sizes (e.g. 2 supply units vs. 1 extract unit).",balance_tooltip_label:"About auto-balance total flow",swap_direction:"Swap direction",preview_heading:"Distribution preview",preview_empty:"Assign at least one supply unit and one extract unit to preview airflow distribution.",preview_overpressure:"Overpressure",preview_underpressure:"Underpressure",preview_auto_balance_off:"Auto-balance off",preview_pill_aria:"{unit}: {role} {flow} m\xB3/h",preview_pill_overloaded_aria:"{unit}: {role} {flow} m\xB3/h, exceeds max {max} m\xB3/h",neutral_unbalanced_note:"Not included ({units}): current unbalanced flow remains unchanged.",issue_gateway_offline:"Meltem gateway is disconnected \u2014 cross-ventilation commands cannot be sent right now.",issue_write_failed:"Last command not confirmed: {units}.",issue_frost:"Frost protection active on {units} \u2014 one-sided airflow is locked by the unit.",issue_capacity:"Maximum airflow exceeded: {units}. Maximum feasible setting: {max} m\xB3/h.",issue_capacity_impossible:"Maximum airflow exceeded with this group ratio: {units}.",issue_offline:"Currently unavailable: {units} \u2014 commands may be rejected.",issue_device_missing:"Device registry entry missing for {units}.",apply_max_btn:"Use {max} m\xB3/h",start_btn:"Start cross-ventilation",starting:"Starting cross-ventilation\u2026",update_btn:"Update cross-ventilation",updating:"Updating cross-ventilation\u2026",resume_balanced_btn:"All balanced ({value} m\xB3/h)",resuming:"Restoring balanced mode\u2026",resuming_sensor:"Switching to sensor control\u2026",active_banner_pending:"Confirming via Modbus\u2026",toast_started:"Cross-ventilation sent ({supply}\xA0\u2191 / {extract}\xA0\u2193 m\xB3/h)",toast_resumed:"Balanced ventilation ({value} m\xB3/h) sent",reset_draft:"Reset",favorite_delete_confirm:"Delete favorite \u201C{name}\u201D?",favorites_browser_local:"Saved in this browser",unbalanced_safety_warning:"Unbalanced airflow ({delta} m\xB3/h) can cause underpressure \u2014 verify fireplace/flue safety.",retry_write:"Retry"},de:{title:"Querl\xFCftungs-Studio",status_blocked:"Auswahl pr\xFCfen",need_two_units:"F\xFCr Querl\xFCftung werden mindestens zwei eingerichtete Meltem-L\xFCftungsger\xE4te ben\xF6tigt.",suggestions_label:"Vorschl\xE4ge",suggestion_summer_cooling:"W\xE4rmste R\xE4ume k\xFChlen",suggestion_summer_detail:"{warmest} (au\xDFen {outdoor})",suggestion_air_quality:"Verbrauchte Luft abf\xFChren",suggestion_air_quality_co2:"{co2}\xA0ppm",suggestion_air_quality_both:"{co2}\xA0ppm \xB7 {humidity}",suggestion_draft_only:"\xFCbernimmt nur in den Entwurf",presets_label:"Szenenvorlagen",presets_and_favorites_label:"Vorlagen & Favoriten",favorites_label:"Gespeicherte Favoriten",favorite_save_btn:"Als Favorit speichern",favorite_limit_reached:"Max.\xA0{max} Favoriten",favorite_name_label:"Favoritenname",favorite_name_placeholder:"z.\xA0B. Sommernacht",favorite_save_confirm:"Speichern",favorite_delete_aria:"Favorit {name} l\xF6schen",toast_favorite_saved:"Favorit \u201E{name}\u201C gespeichert",toast_favorite_deleted:"Favorit \u201E{name}\u201C entfernt",toast_favorite_storage_error:"Favoriten konnten im Browser nicht aktualisiert werden",toast_favorite_missing_units:"Favorit \u201E{name}\u201C: {count} gespeicherte Ger\xE4te nicht mehr vorhanden",toast_favorite_missing_units_one:"Favorit \u201E{name}\u201C: 1 gespeichertes Ger\xE4t nicht mehr vorhanden",role_neutral:"Unver\xE4ndert",unit_live_flow_aria:"Zuluft {supply}\xA0m\xB3/h, Abluft {extract}\xA0m\xB3/h",slider_limit_hint:"max.\xA0{max}\xA0m\xB3/h",slider_limit_exceeded:"Zielwert \xFCberschreitet das Maximum von {max}\xA0m\xB3/h.",frost_badge:"Frostschutz",airflow_label:"Ziel-Luftstrom pro Ger\xE4t",airflow_label_balanced:"Basis-Luftstrom (ausgeglichen)",balance_toggle:"Gesamtluftstrom automatisch ausgleichen",balance_tooltip:"Gleicht Gesamtzuluft und Gesamtabluft bei ungleich gro\xDFen Gruppen automatisch an (z.\xA0B. 2\xD7 Zuluft gegen 1\xD7 Abluft).",balance_tooltip_label:"Info zu \u201EGesamtluftstrom automatisch ausgleichen\u201C",swap_direction:"Richtung umkehren",preview_heading:"Verteilungsvorschau",preview_empty:"Mindestens ein Zuluft- und ein Abluftger\xE4t zuweisen, um die Verteilung zu berechnen.",preview_overpressure:"\xDCberdruck",preview_underpressure:"Unterdruck",preview_auto_balance_off:"Ausgleich aus",preview_pill_aria:"{unit}: {role} {flow}\xA0m\xB3/h",preview_pill_overloaded_aria:"{unit}: {role} {flow}\xA0m\xB3/h, \xFCberschreitet max.\xA0{max}\xA0m\xB3/h",neutral_unbalanced_note:"Unver\xE4ndert ({units}): aktueller unbalancierter Luftstrom bleibt bestehen.",issue_gateway_offline:"Meltem-Gateway ist getrennt \u2013 Querl\xFCftungsbefehle k\xF6nnen derzeit nicht gesendet werden.",issue_write_failed:"Letzter Befehl nicht best\xE4tigt: {units}.",issue_frost:"Frostschutz aktiv bei {units} \u2013 einseitiger Betrieb ist vom Ger\xE4t gesperrt.",issue_capacity:"Maximaler Luftstrom \xFCberschritten: {units}. Maximal m\xF6glich: {max}\xA0m\xB3/h.",issue_capacity_impossible:"Maximaler Luftstrom bei diesem Gruppenverh\xE4ltnis \xFCberschritten: {units}.",issue_offline:"Derzeit nicht erreichbar: {units} \u2013 Befehle k\xF6nnen abgelehnt werden.",issue_device_missing:"Ger\xE4teeintrag fehlt f\xFCr {units}.",apply_max_btn:"{max}\xA0m\xB3/h \xFCbernehmen",start_btn:"Querl\xFCftung starten",starting:"Querl\xFCftung wird gestartet\u2026",update_btn:"Querl\xFCftung aktualisieren",updating:"Querl\xFCftung wird aktualisiert\u2026",resume_balanced_btn:"Alle ausgeglichen ({value}\xA0m\xB3/h)",resuming:"Ausgeglichener Betrieb wird hergestellt\u2026",resuming_sensor:"Sensorregelung wird aktiviert\u2026",active_banner_pending:"Warten auf Modbus-Best\xE4tigung\u2026",toast_started:"Querl\xFCftung gesendet ({supply}\xA0\u2191 / {extract}\xA0\u2193\xA0m\xB3/h)",toast_resumed:"Ausgeglichene L\xFCftung ({value}\xA0m\xB3/h) gesendet",reset_draft:"Zur\xFCcksetzen",favorite_delete_confirm:"Favorit \u201E{name}\u201C l\xF6schen?",favorites_browser_local:"In diesem Browser gespeichert",unbalanced_safety_warning:"Unausgeglichener Luftstrom ({delta}\xA0m\xB3/h) kann Unterdruck erzeugen \u2013 Kamin-/Feuerst\xE4ttensicherheit pr\xFCfen.",retry_write:"Erneut versuchen"}};var N=30,P=5,T=40,me=1,rn=100,on=22.5,ln=8,cn=1.5,dn=.5,pt=1e-9,bt=900,wt=65,un="meltem_cross_vent_favorites_v1:";function pe(i){return typeof i=="object"&&i!==null&&!Array.isArray(i)}function I(i){return Number.isFinite(i)?Math.max(0,Math.floor(i)):0}function O(i){return Math.min(rn,Math.max(me,Math.round(i)))}function H(i){if(typeof i=="string"){let t=i.trim();return t?[t]:[]}if(!Array.isArray(i))return;let n=new Set,e=[];for(let t of i){if(typeof t!="string")continue;let a=t.trim();!a||n.has(a)||(n.add(a),e.push(a))}return e}function xt(i){let n=i.supply_air_flow,e=i.extract_air_flow;return!g(n)||!g(e)?{role:"neutral",flow:0}:n>0&&e===0?{role:"supply",flow:n}:e>0&&n===0?{role:"extract",flow:e}:{role:"neutral",flow:0}}function Ct(i){if(!pe(i))throw new Error("Invalid configuration");let n;if(Array.isArray(i.presets)){n=[];for(let e of i.presets){if(!pe(e)||typeof e.name!="string"||!e.name.trim())continue;let t=H(e.supply_units),a=H(e.extract_units);n.push({name:e.name.trim(),...t!==void 0?{supply_units:t}:{},...a!==void 0?{extract_units:a}:{},...g(e.airflow)?{airflow:O(e.airflow)}:{},...typeof e.balance_airflow=="boolean"?{balance_airflow:e.balance_airflow}:{}})}}return{...typeof i.type=="string"&&i.type.trim()?{type:i.type.trim()}:{},...typeof i.show_header=="boolean"?{show_header:i.show_header}:{},...g(i.default_airflow)?{default_airflow:O(i.default_airflow)}:{},...typeof i.default_balance_airflow=="boolean"?{default_balance_airflow:i.default_balance_airflow}:{},...typeof i.language=="string"&&i.language.trim()?{language:i.language.trim()}:{},...n!==void 0?{presets:n}:{}}}function ft(i,n){let e=n.length;if(e===0)return[];let t=Number.isFinite(i)?Math.max(0,Math.floor(i)):0,a=Math.floor(t/e),s=t-a*e,o=Array(e).fill(a);if(s===0)return o;let r=n.map((l,d)=>({cap:I(l),index:d})).sort((l,d)=>d.cap!==l.cap?d.cap-l.cap:l.index-d.index);for(let l=0;l<s;l+=1)o[r[l].index]+=1;return o}function ht(i){let n=i.length,e=[...i].sort((a,s)=>s-a),t=Number.POSITIVE_INFINITY;for(let a=0;a<n;a+=1){let s=n*e[a]+a;s<t&&(t=s)}return t}function vn(i,n,e){if(i.length===0||n.length===0)return 0;let t=i.map(I),a=n.map(I);if(!e)return Math.min(...t,...a);let s=Math.max(t.length,a.length),o=Math.min(ht(t),ht(a));return Math.floor(o/s)}function fe(i,n){if(typeof n!="string")return!1;let e=n.trim();if(!e)return!1;if(i.device_id&&i.device_id===e)return!0;let t=e.toLowerCase();return i.key.toLowerCase()===t||i.name.toLowerCase()===t}function he(i,n){let e={},t=0,a=0,s=0,o=0;for(let u of i){let m=xt(u);L(e,u.key,m.role),m.role==="supply"?(t+=1,s+=m.flow):m.role==="extract"&&(a+=1,o+=m.flow)}let r=g(n.supply_flow)&&n.supply_flow>0?n.supply_flow:s,l=g(n.extract_flow)&&n.extract_flow>0?n.extract_flow:o,d=!0,c=N;if(t>0&&a>0)if(d=r===l,d){let u=Math.max(t,a);c=O(Math.max(r,l)/u)}else c=O((r+l)/(t+a));else t>0&&r>0?c=O(r/t):a>0&&l>0&&(c=O(l/a));return{roles:e,airflow:c,balanceAirflow:d}}function _e(i,n){let e={},t=H(n.supply_units)??[],a=H(n.extract_units)??[];for(let s of i)t.some(o=>fe(s,o))?L(e,s.key,"supply"):a.some(o=>fe(s,o))?L(e,s.key,"extract"):L(e,s.key,"neutral");return e}function St(i,n){let e=new Set,t=[...H(n.supply_units)??[],...H(n.extract_units)??[]],a=0;for(let s of t)e.has(s)||(e.add(s),i.some(o=>fe(o,s))||(a+=1));return a}function Vt(i){let n={};for(let[e,t]of Object.entries(i))L(n,e,t==="supply"?"extract":t==="extract"?"supply":"neutral");return n}function At(i){return i.available&&i.frost_protection_active!==!0&&!!i.device_id?.trim()&&I(i.max_airflow)>0}function mn(i){return g(i.co2_extract_air)&&i.co2_extract_air>=bt||g(i.humidity_extract_air)&&i.humidity_extract_air>=wt}function _t(i,n){return JSON.stringify([[...i].sort(),[...n].sort()])}function pn(i,n){if(!g(n)||n<ln)return null;let e=i.filter(d=>g(d.extract_air_temperature)&&d.extract_air_temperature>n);if(e.length<2)return null;let t=[...e].sort((d,c)=>d.extract_air_temperature-c.extract_air_temperature),a=t[0].extract_air_temperature,s=t[t.length-1].extract_air_temperature;if(s<on||s-n<cn-pt||s-a<dn-pt)return null;let o=a+(s-a)/2,r=[],l=[];for(let d of t)d.extract_air_temperature<=o?r.push(d.key):l.push(d.key);return{kind:"summer_cooling",supplyKeys:r,extractKeys:l,warmestTemp:s,outdoorTemp:n}}function fn(i){let n=[],e=[];for(let r of i)mn(r)?n.push(r):e.push(r);if(n.length===0||e.length===0)return null;let t=e.filter(r=>g(r.co2_extract_air)||g(r.humidity_extract_air)),a=t.length>0?t:e,s,o;for(let r of n)g(r.co2_extract_air)&&r.co2_extract_air>=bt&&(s===void 0||r.co2_extract_air>s)&&(s=r.co2_extract_air),g(r.humidity_extract_air)&&r.humidity_extract_air>=wt&&(o===void 0||r.humidity_extract_air>o)&&(o=r.humidity_extract_air);return{kind:"air_quality",supplyKeys:a.map(r=>r.key),extractKeys:n.map(r=>r.key),peakCo2:s,peakHumidity:o}}function kt(i){if(i.gateway_connected===!1)return[];let n=i.units.filter(At);if(n.length<2)return[];let e=[],t=pn(n,i.outdoor_air_temperature);t&&e.push(t);let a=fn(n);return a&&(!t||_t(a.supplyKeys,a.extractKeys)!==_t(t.supplyKeys,t.extractKeys))&&e.push(a),e}function ge(i,n){let e=new Set(n.supplyKeys),t=new Set(n.extractKeys),a={};for(let s of i)At(s)?e.has(s.key)?L(a,s.key,"supply"):t.has(s.key)?L(a,s.key,"extract"):L(a,s.key,"neutral"):L(a,s.key,"neutral");return a}function $t(i,n,e){let t=ge(i,e);return i.every(a=>(F(n,a.key)??"neutral")===F(t,a.key))}function Q(i){let n=i?.trim()||"default";return`${un}${n}`}function Rt(){try{let i=globalThis.localStorage;if(i&&typeof i.getItem=="function"&&typeof i.setItem=="function")return i}catch{}return null}function hn(i){if(!Array.isArray(i))return[];let n=[],e=new Set;for(let t of i){if(!pe(t))continue;let a=typeof t.id=="string"?t.id.trim():"",s=typeof t.name=="string"?t.name.trim().slice(0,T).trimEnd():"",o=H(t.supply_units)??[],r=new Set(o.map(u=>u.toLowerCase())),l=(H(t.extract_units)??[]).filter(u=>!r.has(u.toLowerCase()));if(!a||e.has(a)||!s||o.length===0||l.length===0)continue;let d=g(t.airflow)?O(t.airflow):N,c=typeof t.balance_airflow=="boolean"?t.balance_airflow:!0;if(e.add(a),n.push({id:a,name:s,supply_units:o,extract_units:l,airflow:d,balance_airflow:c}),n.length>=P)break}return n}function ye(i,n){let e=n===void 0?Rt():n;if(!e)return[];try{let t=e.getItem(Q(i));return t?hn(JSON.parse(t)):[]}catch{return[]}}function be(i,n,e){let t=e===void 0?Rt():e;if(!t)return!1;try{return t.setItem(Q(i),JSON.stringify(n.slice(0,P))),!0}catch{return!1}}function _n(i,n){let e=i.trim().slice(0,T).trimEnd();if(!e)return"";let t=new Set(n.map(a=>a.name.trim().toLowerCase()));if(!t.has(e.toLowerCase()))return e;for(let a=2;;a+=1){let s=` (${a})`,o=Math.max(1,T-s.length),r=`${e.slice(0,o).trimEnd()}${s}`;if(!t.has(r.toLowerCase()))return r}}function Ft(i,n,e,t,a,s){let o=i.trim().slice(0,T).trimEnd();if(!o)return null;let r=n.filter(_=>F(e,_.key)==="supply").map(_=>_.key),l=n.filter(_=>F(e,_.key)==="extract").map(_=>_.key);if(r.length===0||l.length===0)return null;let d=g(t)?O(t):N,c=s.findIndex(_=>_.name.trim().toLowerCase()===o.toLowerCase());if(c!==-1){let w={id:s[c].id,name:o,supply_units:r,extract_units:l,airflow:d,balance_airflow:a};return{favorite:w,next:s.map((C,S)=>S===c?w:C),overwritten:!0}}if(s.length>=P)return null;let u=new Set(s.map(_=>_.id)),m=`fav_${Date.now().toString(36)}`,p=m,y=1;for(;u.has(p);)p=`${m}_${y}`,y+=1;let v={id:p,name:o,supply_units:r,extract_units:l,airflow:d,balance_airflow:a};return{favorite:v,next:[...s,v],overwritten:!1}}function Pt(i,n){return i.filter(e=>e.id!==n)}function Lt(i,n,e=[]){let t=i.filter(l=>F(n,l.key)==="supply").map(l=>l.name),a=i.filter(l=>F(n,l.key)==="extract").map(l=>l.name);if(t.length===0||a.length===0)return"";let s=l=>l.length===1?l[0]:`${l[0]} +${l.length-1}`,o=`${s(t)} \u2192 ${s(a)}`,r=o.length<=T?o:`${o.slice(0,T-1).trimEnd()}\u2026`;return _n(r,e)}function gt(i,n){let e=i.filter(a=>a.frost_protection_active===!0).map(a=>a.name);e.length>0&&n.push({kind:"frost",blocking:!0,severity:"warning",units:e});let t=i.filter(a=>!a.device_id?.trim()).map(a=>a.name);t.length>0&&n.push({kind:"device_missing",blocking:!0,severity:"error",units:t})}function yt(i,n){let e=i.filter(t=>!t.available).map(t=>t.name);e.length>0&&n.push({kind:"offline",blocking:!0,severity:"warning",units:e})}function we(i,n,e,t,a="m\xB3/h",s=!1){let o=i.filter(h=>F(n,h.key)==="supply"),r=i.filter(h=>F(n,h.key)==="extract"),l=[...o,...r],d=g(e)?Math.max(me,Math.round(e)):me,c=[];if(o.length===0||r.length===0)return c.push({kind:"need_both",blocking:!0,severity:"info",units:[]}),gt(l,c),s||yt(l,c),{supplyAssignments:o.map(h=>({unit:h,flow:d,exceedsMax:d>I(h.max_airflow)})),extractAssignments:r.map(h=>({unit:h,flow:d,exceedsMax:d>I(h.max_airflow)})),totalSupply:o.length*d,totalExtract:r.length*d,balanced:!1,maxFeasibleAirflow:0,issues:c,canStart:!1};let u=o.map(h=>I(h.max_airflow)),m=r.map(h=>I(h.max_airflow)),p,y;if(t){let h=Math.max(o.length,r.length)*d;p=ft(h,u),y=ft(h,m)}else p=o.map(()=>d),y=r.map(()=>d);let v=o.map((h,x)=>({unit:h,flow:p[x],exceedsMax:p[x]>u[x]})),_=r.map((h,x)=>({unit:h,flow:y[x],exceedsMax:y[x]>m[x]}));gt(l,c);let w=vn(u,m,t),C=[...v,..._].filter(h=>h.exceedsMax).map(h=>`${h.unit.name} (${h.flow}/${I(h.unit.max_airflow)}\xA0${a})`);C.length>0&&c.push({kind:"capacity",blocking:!0,severity:"error",units:C,suggestedMax:w}),s||yt(l,c);let S=p.reduce((h,x)=>h+x,0),A=y.reduce((h,x)=>h+x,0),k=c.some(h=>h.blocking);return{supplyAssignments:v,extractAssignments:_,totalSupply:S,totalExtract:A,balanced:S===A,maxFeasibleAirflow:w,issues:c,canStart:!k&&!s}}function Mt(i,n){let e=je(i.write_status,i.write_status_detail,n,{levelSource:i.level_source});return!e||e.status==="confirmed"?null:{kind:e.status,label:e.label,tone:e.tone,icon:e.icon,detail:e.detail}}function Et(i,n){let e=n.active?new Set([...n.supply_units,...n.extract_units]):null,t=!1,a=!1,s=[],o=[];for(let r of i)(r.write_status==="pending"||r.level_source==="pending")&&(t=!0,e&&(e.has(r.name)||xt(r).role!=="neutral")&&(a=!0)),r.write_status==="failed"?s.push(r):(r.write_status==="mismatch"||r.write_status==="unconfirmed")&&o.push(r);return{hasPending:t,activePending:a,failedUnits:s,warningUnits:o,issueUnits:[...s,...o]}}function Ut(i){return i.gateway_connected!==!1&&i.initializing===!0&&i.units.length>0&&i.units.every(n=>!n.available&&n.initializing===!0)}function Tt(i,n){return i.gateway_connected===!1||n.issues.some(e=>e.kind==="device_missing")||i.units.some(e=>e.write_status==="failed")?"red":Ut(i)?"grey":n.issues.some(e=>e.kind==="capacity"||e.kind==="frost"||e.kind==="offline")||i.units.some(e=>Ge(e.write_status)&&e.write_status!=="failed")?"amber":i.active_cross_ventilation.active?"blue":"green"}function It(i,n,e,t){return i.gateway_connected===!1?{label:t.gateway_offline,tone:"error",icon:"mdi:lan-disconnect"}:i.active_cross_ventilation.active?{label:t.active,tone:"info",icon:"mdi:swap-horizontal-bold"}:Ut(i)?{label:t.initializing,tone:"neutral",icon:"mdi:progress-clock"}:n.issues.some(a=>a.blocking&&a.kind!=="need_both")?{label:e.status_blocked,tone:"warn",icon:"mdi:alert-outline"}:null}var ae=[".mv-cv-save-trigger",".mv-cv-start-btn",".mv-cv-resume-btn"],ie=[".mv-cv-fav-apply",".mv-cv-start-btn",".mv-cv-resume-btn"],se=[".mv-cv-preset-btn",".mv-cv-save-trigger",".mv-cv-start-btn",".mv-cv-resume-btn"];function gn(i){return i.replace(/[\\"\n\r\f]/g,"\\$&")}function yn(i,n){return i.kind!==n.kind?!1:i.kind==="save"||n.kind==="delete"&&i.id===n.id}function bn(i,n){return i.key===n&&!i.defaultPrevented&&!i.isComposing&&!i.repeat&&!i.altKey&&!i.ctrlKey&&!i.metaKey&&!i.shiftKey}var re=class{constructor(n,e){this._listeningWindow=null;this._loadedStorageKey=null;this._loadedEntryId=null;this._favorites=[];this._saveName="";this._focusGen=0;this._needsReconnectUpdate=!1;this._onStorage=n=>{if(!this._loadedStorageKey)return;let e=this._resolveStorage();if(n.storageArea!==null&&e!==null&&n.storageArea!==e||n.key!==null&&n.key!==this._loadedStorageKey)return;let t=ye(this._loadedEntryId,e);this._favorites=t;let a=this.saveOpen&&t.length>=P,s=a&&this._isFocusInSaveBar();a&&this._overlay.close(!1);let o=this.pendingDeleteId,r=o!==null&&!t.some(d=>d.id===o),l=r&&this._isFocusInDeleteConfirm();r&&this._overlay.close(!1),this._cb.onSyncFavorites(t),this._host.requestUpdate(),s?this._focusFavoriteOr(ie):l&&this._focusFavoriteOr(se,t[0]?.id??null)};this._host=n,this._cb=e,this._overlay=new Je(n,{isEqual:yn,restoreFocusOnToggle:!0,isBusy:()=>!!this._cb.isBusy?.(),onClose:t=>{this._focusGen+=1,t.kind==="save"&&(this._saveName="")}}),n.addController(this)}get favorites(){return this._favorites}get saveOpen(){return this._overlay.pending?.kind==="save"}get saveName(){return this._saveName}get pendingDeleteId(){let n=this._overlay.pending;return n?.kind==="delete"?n.id:null}get pendingDeleteFavorite(){let n=this.pendingDeleteId;return n?this._favorites.find(e=>e.id===n)??null:null}hostConnected(){this._attachStorageListener();let n=this._cb.getEntryId();if(n!==void 0){this._favorites=this._readAndSyncScope(n),this._needsReconnectUpdate=!1,this._cb.onSyncFavorites(this._favorites),this._host.requestUpdate();return}(this._favorites.length>0||this._needsReconnectUpdate)&&(this._needsReconnectUpdate=!1,this._favorites.length>0&&(this._favorites=[],this._cb.onSyncFavorites(this._favorites)),this._host.requestUpdate())}hostDisconnected(){this._detachStorageListener(),this._loadedStorageKey=null,this._loadedEntryId=null,this._overlay.isOpen&&(this._needsReconnectUpdate=!0),this._overlay.reset(),this._saveName=""}syncForEntry(n){let e=Q(n);if(e===this._loadedStorageKey)return;let t=this.saveOpen&&this._isFocusInSaveBar(),a=this.pendingDeleteId!==null&&this._isFocusInDeleteConfirm();this._overlay.close(!1),this._favorites=this._readAndSyncScope(n,e),this._cb.onSyncFavorites(this._favorites),this._host.requestUpdate(),t?this._focusFavoriteOr(ae):a&&this._focusFavoriteOr(se)}closeSave(){this.saveOpen&&this._overlay.close(!1)}closeDeleteConfirm(){this.pendingDeleteId!==null&&this._overlay.close(!1)}requestDelete(n){if(!this._favorites.some(t=>t.id===n.id))return!1;let e=`[data-favorite-id="${gn(n.id)}"]`;return this._overlay.open({kind:"delete",id:n.id},{open:[".mv-cv-fav-delete-cancel",".mv-cv-fav-delete-confirm"],returnPrimary:`${e} .mv-cv-fav-delete`,returnFallback:[`${e} .mv-cv-fav-apply`,...se]})}cancelDelete(){this.pendingDeleteId!==null&&this._overlay.close(!0)}handleDeleteConfirmKeyDown(n,e=!1){return e||this.pendingDeleteId===null?!1:this._overlay.handleKeydown(n)}confirmDelete(n){let e=this.pendingDeleteFavorite;return e?(this._overlay.close(!1),this.deleteFavorite(n,e)):(this.closeDeleteConfirm(),!1)}setSaveName(n){if(!this.saveOpen)return;let e=n.slice(0,T);e!==this._saveName&&(this._saveName=e,this._host.requestUpdate())}openSave(n,e){let t=this._readAndSyncScope(n.entry_id);if(this._favorites=t,this._cb.onSyncFavorites(t),t.length>=P)return this._overlay.close(!1),this._host.requestUpdate(),this._focusFavoriteOr(ie),!1;let a=Lt(n.units,e,t);return a?(this.saveOpen&&this._overlay.close(!1),this._saveName=a,this._overlay.open({kind:"save"},{returnFallback:ae}),this._afterUpdate(s=>{let o=s.querySelector(".mv-cv-save-input");o&&!o.disabled&&!o.hidden&&(o.focus(),o.select())}),!0):(this._overlay.close(!1),this._host.requestUpdate(),!1)}cancelSave(){this.saveOpen&&this._overlay.close(!0)}handleSaveBarKeyDown(n,e=!1){return e||!this.saveOpen?!1:this._overlay.handleKeydown(n)}handleSaveInputKeyDown(n,e,t,a,s,o=!1){return o||!this.saveOpen||!bn(n,"Enter")?!1:(n.preventDefault(),this.confirmSave(e,t,a,s))}confirmSave(n,e,t,a){if(!this.saveOpen)return!1;let s=this._readAndSyncScope(n.entry_id),o=Ft(this._saveName,n.units,e,t,a,s);if(!o){this._favorites=s;let l=s.length>=P,d=!l&&this._saveName.trim().length>0;return(l||d)&&this._overlay.close(!1),this._cb.onSyncFavorites(s),this._host.requestUpdate(),(l||d)&&this._focusFavoriteOr(l?ie:ae),!1}if(!be(n.entry_id,o.next,this._resolveStorage()))return this._handleStorageWriteError(s),!1;this._favorites=o.next,this._overlay.close(!1),this._cb.onSaved(o.favorite.id),this._host.requestUpdate();let r=this._cb.getLang();return E(ee(U,r,"toast_favorite_saved",{name:o.favorite.name}),{host:this._host,kind:"info",lang:r}),o.next.length<P?this._focusFavoriteOr(ae):this._focusFavoriteOr(ie,o.favorite.id),!0}deleteFavorite(n,e){this.pendingDeleteId===e.id&&this._overlay.close(!1);let t=this._readAndSyncScope(n.entry_id),a=t.findIndex(l=>l.id===e.id),s=Pt(t,e.id);if(a!==-1&&!be(n.entry_id,s,this._resolveStorage()))return this._handleStorageWriteError(t),!1;this._favorites=s,this._cb.onSyncFavorites(s),this._cb.onDeleted(e.id),this._host.requestUpdate();let o=this._cb.getLang();E(ee(U,o,"toast_favorite_deleted",{name:e.name}),{host:this._host,kind:"info",lang:o});let r=s.length>0?s[Math.min(Math.max(0,a),s.length-1)].id:null;return this._focusFavoriteOr(se,r),!0}_handleStorageWriteError(n){this._favorites=n,this._cb.onSyncFavorites(n),this._host.requestUpdate();let e=this._cb.getLang();E(ee(U,e,"toast_favorite_storage_error"),{host:this._host,kind:"error",lang:e})}_resolveWindow(){return this._host.ownerDocument?.defaultView??(typeof window<"u"?window:null)}_resolveStorage(){let n=this._resolveWindow();if(!n)return null;try{return n.localStorage??null}catch{return null}}_attachStorageListener(){let n=this._resolveWindow();if(!n){this._detachStorageListener();return}this._listeningWindow!==n&&(this._detachStorageListener(),n.addEventListener("storage",this._onStorage),this._listeningWindow=n)}_detachStorageListener(){let n=this._listeningWindow;n&&(this._listeningWindow=null,n.removeEventListener("storage",this._onStorage))}_readAndSyncScope(n,e=Q(n)){return this._loadedStorageKey=e,this._loadedEntryId=n??null,ye(n,this._resolveStorage())}_isFocusInSaveBar(){return!!this._host.shadowRoot?.activeElement?.closest(".mv-cv-save-bar")}_isFocusInDeleteConfirm(){return!!this._host.shadowRoot?.activeElement?.closest(".mv-cv-fav-confirm")}_afterUpdate(n){let e=++this._focusGen;this._host.updateComplete.then(()=>{if(e!==this._focusGen||!this._host.isConnected)return;let t=this._host.shadowRoot;t&&n(t)},()=>{})}_focusFavoriteOr(n,e){this._afterUpdate(t=>{if(e){let a=t.querySelectorAll(".mv-cv-fav-pill");for(let s of a){if(s.dataset.favoriteId!==e)continue;let o=s.querySelector(".mv-cv-fav-apply");if(o&&!o.disabled&&!o.hidden){o.focus();return}break}}q(this._host,n)})}};function wn(i){return i==="red"?"error":i==="amber"?"warn":i==="blue"?"info":i==="grey"?"off":"primary"}function xe(i,n){for(let e of i){let t=F(e.entities,n)?.trim();if(t)return t}}function Bt(i){let{issue:n,labels:e,controlsBusy:t,onApplyMax:a}=i,s=n.units.join(", "),o=n.kind==="capacity"&&g(n.suggestedMax)&&n.suggestedMax>=1?Math.floor(n.suggestedMax):null,r;switch(n.kind){case"frost":r=e.issue_frost.replaceAll("{units}",s);break;case"capacity":r=o!==null?M(e.issue_capacity,{units:s,max:o}):e.issue_capacity_impossible.replaceAll("{units}",s);break;case"offline":r=e.issue_offline.replaceAll("{units}",s);break;case"device_missing":r=e.issue_device_missing.replaceAll("{units}",s);break}return W({severity:n.severity,title:r,action:o!==null?f`
            <button
              type="button"
              class="mv-btn-secondary mv-cv-issue-action"
              ?disabled=${t}
              @click=${()=>a(o)}
            >
              ${e.apply_max_btn.replaceAll("{max}",String(o))}
            </button>
          `:b})}function Dt(i){let{host:n,hass:e,units:t,unit:a,roles:s,lang:o,labels:r,common:l,controlsBusy:d,gatewayOffline:c,onSetUnitRole:u}=i,m=F(s,a.key)??"neutral",p=a.frost_protection_active===!0,y=d||p||!a.available||!a.device_id?.trim(),v=Mt(a,l),_=v?.kind==="failed",w=v?.kind==="mismatch"||v?.kind==="unconfirmed",C=!a.available&&a.initializing===!0&&!c,S=!a.available&&!C&&!c,A=S||_?"is-error":p||w?"is-warn":"",k=g(a.extract_air_temperature)?a.extract_air_temperature:null,h=g(a.humidity_extract_air)?a.humidity_extract_air:null,x=g(a.co2_extract_air)?Math.round(a.co2_extract_air):null,R=g(a.supply_air_flow)?Math.round(a.supply_air_flow):null,B=g(a.extract_air_flow)?Math.round(a.extract_air_flow):null,z=R!==null&&B!==null,$=k!==null||h!==null||x!==null||z;return f`
    <div class="mv-divider-item mv-cv-unit-row ${A}" data-unit-key=${a.key}>
      <div class="mv-cv-unit-meta">
        <div class="mv-cv-unit-title-row">
          <span class="mv-cv-unit-name">${a.name}</span>
          ${p?f`
                  <span class="mv-chip is-warn">
                    <ha-icon icon="mdi:snowflake-alert" aria-hidden="true"></ha-icon>
                    <span>${r.frost_badge}</span>
                  </span>
                `:b}
          ${C?f`
                  <span class="mv-chip is-muted">
                    <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                    <span>${l.initializing}</span>
                  </span>
                `:b}
          ${S?f`
                  <span class="mv-chip is-error">
                    <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
                    <span>${l.unavailable}</span>
                  </span>
                `:b}
          ${v?f`
                  <span class="mv-cv-write-badge" data-write-kind=${v.kind}>
                    ${te(n,{icon:v.icon,label:v.label,tone:v.tone,tooltip:v.detail?{text:v.detail,label:`${a.name}: ${v.label}`}:void 0})}
                  </span>
                `:b}
        </div>

        ${$?f`
                <div class="mv-cv-unit-context">
                  ${k!==null?f`
                          <span class="mv-cv-ctx-item">
                            <ha-icon icon="mdi:thermometer" aria-hidden="true"></ha-icon>
                            <span>${j(k,1,o,J(e,a.entities?.extract_air_temperature))}</span>
                          </span>
                        `:b}
                  ${h!==null?f`
                          <span class="mv-cv-ctx-item">
                            <ha-icon icon="mdi:water-percent" aria-hidden="true"></ha-icon>
                            <span>${Z(h,0,o)}</span>
                          </span>
                        `:b}
                  ${x!==null?f`
                          <span class="mv-cv-ctx-item">
                            <ha-icon icon="mdi:molecule-co2" aria-hidden="true"></ha-icon>
                            <span>${x}\u00a0ppm</span>
                          </span>
                        `:b}
                  ${z?f`
                          <span class="mv-cv-ctx-item">
                            <ha-icon icon="mdi:fan" aria-hidden="true"></ha-icon>
                            <span aria-hidden="true">
                              ${R} ↑ / ${B} ↓
                            </span>
                            <span class="mv-sr-only">
                              ${M(r.unit_live_flow_aria,{supply:R,extract:B})}
                            </span>
                          </span>
                        `:b}
                </div>
              `:b}
      </div>

      <div class="mv-segmented mv-cv-role-group" role="group" aria-label=${a.name}>
        <button
          type="button"
          class="mv-seg-btn mv-cv-role-btn role-supply ${m==="supply"?"is-active":""}"
          aria-pressed=${m==="supply"?"true":"false"}
          ?disabled=${y}
          @click=${()=>u(t,a.key,"supply")}
        >
          <ha-icon icon="mdi:home-import-outline" aria-hidden="true"></ha-icon>
          <span>${l.supply}</span>
        </button>
        <button
          type="button"
          class="mv-seg-btn mv-cv-role-btn role-neutral ${m==="neutral"?"is-active":""}"
          aria-pressed=${m==="neutral"?"true":"false"}
          ?disabled=${d}
          @click=${()=>u(t,a.key,"neutral")}
        >
          <span>${r.role_neutral}</span>
        </button>
        <button
          type="button"
          class="mv-seg-btn mv-cv-role-btn role-extract ${m==="extract"?"is-active":""}"
          aria-pressed=${m==="extract"?"true":"false"}
          ?disabled=${y}
          @click=${()=>u(t,a.key,"extract")}
        >
          <ha-icon icon="mdi:home-export-outline" aria-hidden="true"></ha-icon>
          <span>${l.extract}</span>
        </button>
      </div>
    </div>
  `}function Ot(i){let{host:n,hass:e,showHeader:t,data:a,plan:s,tone:o,lang:r,labels:l,common:d}=i;if(!t)return b;let c=It(a,s,l,d),u=g(a.outdoor_air_temperature)?a.outdoor_air_temperature:null,m=u!==null?xe(a.units,"outdoor_air_temperature"):void 0,p=a.gateway_connected===!1?a.gateway_entities?.gateway_connectivity:void 0,y=u!==null||c!==null;return it({icon:"mdi:swap-horizontal-bold",badgeTone:wn(o),title:l.title,heading:!0,trailing:y?f`
          <span class="mv-cv-header-right">
            ${u!==null?te(n,{icon:"mdi:thermometer",entityId:m,label:d.outdoor_temp_chip.replaceAll("{temp}",j(u,1,r,J(e,m)))}):b}
            ${c!==null?te(n,{icon:c.icon,label:c.label,tone:c.tone,entityId:p}):b}
          </span>
        `:b})}function Ht(i){let{data:n,showHeader:e,hasHass:t,writeSummary:a,retryHandler:s,labels:o,controlsBusy:r}=i,l=n.gateway_connected===!1,d=l&&!e,c=a.issueUnits.length>0,u=!d&&!c,m=a.failedUnits.length>0?"error":"warning",p=c?a.issueUnits.map(y=>{let v=y.write_status_detail?.trim().replace(/\.+$/,"");return v?`${y.name} (${v})`:y.name}).join(", "):"";return Y({role:"alert",politeness:"assertive",content:u?b:f`
          <div class="mv-alert-stack">
            ${d?W({severity:"error",icon:"mdi:lan-disconnect",title:o.issue_gateway_offline,extraClass:"mv-cv-gateway-offline"}):b}
            ${c?W({severity:m,title:o.issue_write_failed.replaceAll("{units}",p),extraClass:"mv-cv-write-alert",action:f`
                      <button
                        type="button"
                        class="mv-retry-btn mv-cv-write-retry"
                        ?disabled=${r||!t||l||s===null}
                        @click=${()=>s?.()}
                      >
                        <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
                        <span>${o.retry_write}</span>
                      </button>
                    `}):b}
          </div>
        `})}function Nt(i){let{data:n,hasHass:e,busyAction:t,animPaused:a,hasBalancedTarget:s,writeSummary:o,returnFlow:r,labels:l,common:d,controlsBusy:c,onResumeBalanced:u,onResumeSensorAuto:m}=i,p=n.active_cross_ventilation,y=g(p.supply_flow)?String(Math.round(p.supply_flow)):"\u2014",v=g(p.extract_flow)?String(Math.round(p.extract_flow)):"\u2014",_=!e,w=t==="resume",C=t==="sensor",S=n.units.some(R=>K(R)),A=S&&n.units.every(R=>K(R)),k=c||_||n.gateway_connected===!1||!n.units.some(R=>R.available&&K(R)),h=f`
    <button
      type="button"
      class="${A?"mv-btn-secondary":"mv-btn-primary"} mv-cv-resume-btn"
      aria-busy=${w?"true":"false"}
      ?disabled=${c||_||!s}
      @click=${u}
    >
      <ha-icon
        icon=${w?"mdi:progress-clock":"mdi:scale-balance"}
        aria-hidden="true"
      ></ha-icon>
      <span>
        ${w?l.resuming:l.resume_balanced_btn.replaceAll("{value}",String(r))}
      </span>
    </button>
  `,x=S?f`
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
          <span>${C?l.resuming_sensor:d.sensor_control}</span>
        </button>
      `:b;return Y({role:"status",politeness:"polite",extraClass:"mv-cv-live-region",content:p.active?f`
          <div class="mv-cross-banner">
            <div class="mv-cross-banner-info">
              <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
              <div class="mv-cross-banner-text">
                <span class="mv-cv-banner-title-row">
                  <span class="mv-cross-banner-title">${d.cross_vent_active}</span>
                  ${o.activePending?f`
                          <span
                            class="mv-chip is-info mv-cv-banner-pending mv-pending-pulse${a?" is-paused":""}"
                          >
                            <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                            <span>${l.active_banner_pending}</span>
                          </span>
                        `:b}
                </span>
                <span class="mv-cross-banner-flow">
                  ${M(d.cross_vent_flow,{supply_units:p.supply_units.join(", "),supply_flow:y,extract_units:p.extract_units.join(", "),extract_flow:v})}
                </span>
              </div>
            </div>

            <div class="mv-cv-banner-actions">
              ${A?f`${h}${x}`:f`${x}${h}`}
            </div>
          </div>
        `:b})}function zt(i){let{hass:n,data:e,roles:t,activeSource:a,suggestions:s,lang:o,labels:r,controlsBusy:l}=i;return s.length===0?b:f`
    <div class="mv-cv-suggestions">
      <span class="mv-cv-section-label">${r.suggestions_label}</span>
      <div class="mv-cv-suggestions-row" role="group" aria-label=${r.suggestions_label}>
        ${s.map(d=>{let c=a?.kind==="suggestion"&&a.kindName===d.kind&&$t(e.units,t,d),u,m,p="";if(d.kind==="summer_cooling"){u="mdi:weather-windy",m=r.suggestion_summer_cooling;let y=g(d.warmestTemp)?d.warmestTemp:null,v=g(d.outdoorTemp)?d.outdoorTemp:null;if(y!==null&&v!==null){let _=J(n,xe(e.units,"extract_air_temperature")??xe(e.units,"outdoor_air_temperature"));p=M(r.suggestion_summer_detail,{warmest:j(y,1,o,_),outdoor:j(v,1,o,_)})}}else{let y=g(d.peakCo2)?Math.round(d.peakCo2):null,v=g(d.peakHumidity)?d.peakHumidity:null;u=y!==null?"mdi:molecule-co2":"mdi:water-percent",m=r.suggestion_air_quality,y!==null&&v!==null?p=M(r.suggestion_air_quality_both,{co2:y,humidity:Z(v,0,o)}):y!==null?p=r.suggestion_air_quality_co2.replaceAll("{co2}",String(y)):v!==null&&(p=Z(v,0,o))}return f`
            <button
              type="button"
              class="mv-btn-secondary mv-cv-suggestion-btn ${c?"is-selected":""}"
              data-suggestion-kind=${d.kind}
              aria-pressed=${c?"true":"false"}
              ?disabled=${l}
              @click=${()=>i.onApplySuggestion(d)}
            >
              <ha-icon icon=${u} aria-hidden="true"></ha-icon>
              <span>${m}</span>
              ${p?f`<span class="mv-cv-suggestion-detail">${p}</span>`:b}
              <span class="mv-sr-only">${$e(o)}${r.suggestion_draft_only}</span>
            </button>
          `})}
      </div>
    </div>
  `}function Kt(i){let{data:n,presets:e,favs:t,activeSource:a,lang:s,labels:o,common:r,controlsBusy:l,onApplyPreset:d,onApplyFavorite:c}=i,u=t.favorites;if(e.length===0&&u.length===0)return b;let m=e.length>0&&u.length>0?o.presets_and_favorites_label:e.length>0?o.presets_label:o.favorites_label,p=t.pendingDeleteFavorite,y=p?o.favorite_delete_confirm.replaceAll("{name}",p.name):"";return f`
    <div class="mv-cv-presets">
      <div class="mv-cv-presets-head">
        <span class="mv-cv-section-label">${m}</span>
        ${u.length>0?f`<span class="mv-cv-fav-local-note">${o.favorites_browser_local}</span>`:b}
      </div>
      <div class="mv-cv-presets-row" role="group" aria-label=${m}>
        ${e.map(v=>{let _=a?.kind==="preset"&&a.name===v.name;return f`
            <button
              type="button"
              class="mv-btn-secondary mv-cv-preset-btn ${_?"is-selected":""}"
              aria-pressed=${_?"true":"false"}
              ?disabled=${l}
              @click=${()=>d(v)}
            >
              <ha-icon icon="mdi:bookmark-outline" aria-hidden="true"></ha-icon>
              <span>${v.name}</span>
            </button>
          `})}
        ${u.map(v=>{let _=a?.kind==="favorite"&&a.id===v.id,w=p?.id===v.id;return f`
            <span
              class="mv-cv-fav-pill ${_?"is-selected":""}"
              data-favorite-id=${v.id}
            >
              <button
                type="button"
                class="mv-cv-fav-apply"
                aria-pressed=${_?"true":"false"}
                ?disabled=${l}
                @click=${()=>c(v)}
              >
                <ha-icon
                  icon=${_?"mdi:star":"mdi:star-outline"}
                  aria-hidden="true"
                ></ha-icon>
                <span>${v.name}</span>
              </button>
              <button
                type="button"
                class="mv-cv-fav-delete"
                aria-label=${o.favorite_delete_aria.replaceAll("{name}",v.name)}
                aria-expanded=${w?"true":"false"}
                aria-controls=${w?"mv-cv-fav-delete-bar":b}
                ?disabled=${l}
                @click=${()=>t.requestDelete(v)}
              >
                <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
              </button>
            </span>
          `})}
      </div>
      ${p?f`
              <div
                id="mv-cv-fav-delete-bar"
                class="mv-confirm-bar is-danger mv-cv-fav-confirm"
                role="group"
                aria-label=${y}
                @keydown=${v=>t.handleDeleteConfirmKeyDown(v,l)}
              >
                <span>${y}</span>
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
                    <span>${ke(s)?"L\xF6schen":"Delete"}</span>
                  </button>
                </div>
              </div>
            `:b}
    </div>
  `}function Wt(i){let{airflow:n,displayAirflow:e,balanceAirflow:t,unitMaxSlider:a,effectiveLimit:s,hasAnyAssigned:o,animPaused:r,labels:l,common:d,controlsBusy:c,onAirflowPreview:u,onAirflowCommit:m,onAirflowCancel:p,onToggleBalance:y,onSwapDirection:v}=i,_=Math.max(a,n,e),w=s!==null?s:_>a?a:null,C=w!==null&&e>w,S=t?l.airflow_label_balanced:l.airflow_label,A=w!==null?C?l.slider_limit_exceeded.replaceAll("{max}",String(w)):l.slider_limit_hint.replaceAll("{max}",String(w)):"";return f`
    <div class="mv-cv-controls">
      <div class="mv-cv-slider-head">
        <span class="mv-cv-section-label">${S}</span>
        <span class="mv-cv-slider-readout">
          ${w!==null?f`
                  <span
                    class="mv-chip is-compact mv-cv-limit-pill ${C?"is-warn is-exceeded":""}"
                  >
                    ${l.slider_limit_hint.replaceAll("{max}",String(w))}
                  </span>
                `:b}
          <span class="mv-cv-slider-val">${e}\u00a0${d.m3h_unit}</span>
        </span>
      </div>

      <mv-airflow-slider
        .value=${ce(n)}
        .min=${1}
        .max=${_}
        .softMax=${w}
        .tone=${"balanced"}
        .disabled=${c}
        .invalid=${C}
        .paused=${r}
        .label=${S}
        .description=${A}
        .unitLabel=${d.m3h_unit}
        @airflow-preview=${u}
        @airflow-commit=${m}
        @airflow-cancel=${p}
      ></mv-airflow-slider>

      <div class="mv-cv-options-row">
        <span
          class="mv-cv-balance-wrap ${t?"is-active":""} ${c?"is-disabled":""}"
        >
          <button
            type="button"
            role="switch"
            class="mv-cv-balance-btn ${t?"is-active":""}"
            aria-checked=${t?"true":"false"}
            ?disabled=${c}
            @click=${y}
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
          ?disabled=${c||!o}
          @click=${v}
        >
          <ha-icon icon="mdi:swap-horizontal" aria-hidden="true"></ha-icon>
          <span>${l.swap_direction}</span>
        </button>
      </div>
    </div>
  `}function Gt(i){let{data:n,plan:e,roles:t,favs:a,svgUid:s,dark:o,animPaused:r,neutralUnbalancedUnits:l,saveBarOpen:d,labels:c,common:u,controlsBusy:m}=i;if(!(e.supplyAssignments.length>0&&e.extractAssignments.length>0))return{flowRates:null,template:f`
        <div class="mv-cv-preview" role="region" aria-label=${c.preview_heading}>
          <div class="mv-cv-preview-head">
            <span class="mv-cv-section-label">${c.preview_heading}</span>
          </div>
          <span class="mv-cv-preview-empty">${c.preview_empty}</span>
        </div>
      `};let y=a.favorites.length>=P,v=ne(e.totalSupply,e.totalExtract),_=v.kind!=="balanced",w=v.kind==="balanced"?u.balanced:v.kind==="overpressure"?c.preview_overpressure:c.preview_underpressure,C=V=>V.reduce((oe,X)=>oe+(g(X.unit.max_airflow)?Math.max(0,Math.floor(X.unit.max_airflow)):0),0),S=C(e.supplyAssignments),A=C(e.extractAssignments),k=lt({supplyFlow:e.totalSupply,extractFlow:e.totalExtract,supplyMax:S,extractMax:A,active:n.gateway_connected!==!1}),h=k.supplyRate>0,x=k.extractRate>0,R=ve(e.totalSupply,S),B=ve(e.totalExtract,A),{supplyWidth:z,extractWidth:$}=ct(e.totalSupply,e.totalExtract,_),Jt=Math.max(40,Math.round(Math.max(S,A,100)*.6)),en=ot(v.delta,Jt),tn=v.kind==="underpressure"?"is-neg":v.kind==="overpressure"?"is-pos":"",Ve=(V,oe,X,Ae,an)=>{let sn=g(Ae)?Math.max(0,Math.floor(Ae)):0;return M(an?c.preview_pill_overloaded_aria:c.preview_pill_aria,{unit:V,role:oe,flow:X,max:sn})},nn=["mv-cv-preview",o?"is-dark":"",_?"is-unbalanced":""].filter(Boolean).join(" ");return{flowRates:k,template:f`
      <div class=${nn} role="region" aria-label=${c.preview_heading}>
        <div class="mv-cv-preview-head">
          <span class="mv-cv-section-label">${c.preview_heading}</span>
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
                ${vt({uid:s,variant:"cross_vent",dark:o,crossVent:!0,unbalanced:_,supplyActive:h,extractActive:x,interiorActive:k.interiorRate>0,supplyRatio:R,extractRatio:B,supplyWidth:z,extractWidth:$,paused:r})}
              </div>
            </div>
          </div>

          ${mt(en,h||x)}

          <div class="mv-hf-balance-pill ${tn}" title=${w}>
            ${v.kind==="balanced"?f`
                    <span class="mv-cv-balance-prefix">${u.balanced}</span>
                    <span>0\u00a0${u.m3h_unit}</span>
                  `:f`
                    <span class="mv-sr-only">${w}: </span>
                    <span>${v.deltaText}\u00a0${u.m3h_unit}</span>
                  `}
          </div>
        </div>

        <div class="mv-cv-preview-chips">
          <span class="mv-cv-flow-group is-supply" role="group" aria-label=${u.supply}>
            ${e.supplyAssignments.map(V=>f`
                <span
                  class="mv-chip mv-cv-flow-pill is-supply ${V.exceedsMax?"is-overloaded":""}"
                  title=${V.unit.name}
                >
                  <span class="mv-cv-flow-pill-name" aria-hidden="true">${V.unit.name}</span>
                  <span class="mv-cv-flow-pill-val" aria-hidden="true">${V.flow} ↑</span>
                  <span class="mv-sr-only">
                    ${Ve(V.unit.name,u.supply,V.flow,V.unit.max_airflow,V.exceedsMax)}
                  </span>
                </span>
              `)}
          </span>
          <span class="mv-cv-flow-group is-extract" role="group" aria-label=${u.extract}>
            ${e.extractAssignments.map(V=>f`
                <span
                  class="mv-chip mv-cv-flow-pill is-extract ${V.exceedsMax?"is-overloaded":""}"
                  title=${V.unit.name}
                >
                  <span class="mv-cv-flow-pill-name" aria-hidden="true">${V.unit.name}</span>
                  <span class="mv-cv-flow-pill-val" aria-hidden="true">${V.flow} ↓</span>
                  <span class="mv-sr-only">
                    ${Ve(V.unit.name,u.extract,V.flow,V.unit.max_airflow,V.exceedsMax)}
                  </span>
                </span>
              `)}
          </span>
        </div>

        <div class="mv-cv-preview-footer">
          ${y?f`
                  <span class="mv-cv-save-limit">
                    ${c.favorite_limit_reached.replaceAll("{max}",String(P))}
                  </span>
                `:f`
                  <button
                    type="button"
                    class="mv-btn-secondary mv-cv-save-trigger"
                    aria-expanded=${d?"true":"false"}
                    aria-controls=${d?"mv-cv-save-bar":b}
                    ?disabled=${m}
                    @click=${()=>a.saveOpen?a.cancelSave():a.openSave(n,t)}
                  >
                    <ha-icon icon="mdi:star-plus-outline" aria-hidden="true"></ha-icon>
                    <span>${c.favorite_save_btn}</span>
                  </button>
                `}
          ${_?f`
                  <span class="mv-cv-imbalance-note">
                    <ha-icon icon="mdi:scale-unbalanced" aria-hidden="true"></ha-icon>
                    <span>${c.preview_auto_balance_off}</span>
                  </span>
                `:b}
          ${l.length>0?f`
                  <span class="mv-cv-neutral-note">
                    ${c.neutral_unbalanced_note.replaceAll("{units}",l.join(", "))}
                  </span>
                `:b}
        </div>
      </div>
    `}}function jt(i){let{data:n,roles:e,favs:t,saveBarOpen:a,displayAirflow:s,balanceAirflow:o,labels:r,common:l,controlsBusy:d}=i;return a?f`
    <div
      id="mv-cv-save-bar"
      class="mv-cv-save-bar"
      role="group"
      aria-label=${r.favorite_save_btn}
      @keydown=${c=>t.handleSaveBarKeyDown(c,d)}
    >
      <input
        type="text"
        class="mv-cv-save-input"
        maxlength=${T}
        .value=${ce(t.saveName)}
        aria-label=${r.favorite_name_label}
        placeholder=${r.favorite_name_placeholder}
        ?disabled=${d}
        @input=${c=>{c.currentTarget instanceof HTMLInputElement&&t.setSaveName(c.currentTarget.value)}}
        @keydown=${c=>t.handleSaveInputKeyDown(c,n,e,s,o,d)}
      />
      <div class="mv-cv-save-actions">
        <button
          type="button"
          class="mv-btn-tonal mv-cv-save-confirm"
          ?disabled=${d||!t.saveName.trim()}
          @click=${()=>t.confirmSave(n,e,s,o)}
        >
          ${r.favorite_save_confirm}
        </button>
        <button
          type="button"
          class="mv-btn-secondary mv-cv-save-cancel"
          ?disabled=${d}
          @click=${()=>t.cancelSave()}
        >
          ${l.cancel}
        </button>
      </div>
      <span class="mv-cv-fav-local-note mv-cv-save-note">${r.favorites_browser_local}</span>
    </div>
  `:b}function qt(i){let{data:n,plan:e,hasHass:t,busyAction:a,userDirty:s,labels:o,controlsBusy:r,onStart:l,onReset:d}=i,c=n.active_cross_ventilation.active,u=a==="start",m=u?c?o.updating:o.starting:c?o.update_btn:o.start_btn;return f`
    <div class="mv-cv-footer-actions">
      <button
        type="button"
        class="${c?"mv-btn-tonal":"mv-btn-primary"} mv-cv-start-btn"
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

      ${s?f`
              <button
                type="button"
                class="mv-btn-secondary mv-cv-reset-btn"
                ?disabled=${r}
                @click=${d}
              >
                <ha-icon icon="mdi:restore" aria-hidden="true"></ha-icon>
                <span>${o.reset_draft}</span>
              </button>
            `:b}
    </div>
  `}var Yt=Pe`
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
    border-radius: var(--mv-radius-pill);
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
`;function G(i){let n=0;for(let e of i)g(e.max_airflow)&&e.max_airflow>n&&(n=Math.floor(e.max_airflow));return Math.max(1,n)}function Ce(i){let n=g(i)&&i>=1?Math.floor(i):100;return Math.min(n,We)}function Se(i){if(i.gateway_connected===!1)return null;let n=i.gateway_device_id?.trim();if(!n)return null;let e=[],t=!1;for(let a of i.units){if(!a.available){t=!0;continue}let s=a.device_id?.trim();s&&e.push(s)}return t?e.length>0?{device_id:e}:null:{device_id:n}}function Qt(i,n){let e=!1,t=!1;for(let a of i){let s=F(n,a.key);if(s==="supply"?e=!0:s==="extract"&&(t=!0),e&&t)return!0}return!1}function Xt(i,n){return i===n?!0:!i||!n||i.length!==n.length?!1:i.every((e,t)=>e===n[t])}function xn(i,n){return i.name===n.name&&i.airflow===n.airflow&&i.balance_airflow===n.balance_airflow&&Xt(i.supply_units,n.supply_units)&&Xt(i.extract_units,n.extract_units)}var Zt=class extends et{constructor(){super({subscribeType:le.subscribeCrossVentilation,fallbackType:le.crossVentilation,initialConfig:{}});this._lastEntryId=void 0;this._lastAction=null;this._flowRates=null;this._actionGen=0;this._onAirflowPreview=e=>{if(this._busyAction!==null)return;let t=e.detail?.value;g(t)&&(this._airflowPreview=Math.max(1,Math.round(t)))};this._onAirflowCommit=e=>{if(this._airflowPreview=null,this._busyAction!==null)return;let t=e.detail?.value;g(t)&&this._setAirflow(t)};this._onAirflowCancel=()=>{this._airflowPreview=null};this._svgUid=dt(),this._animVis=new Ne(this),this._flowAnim=new ze(this),this._outsidePointer=new Ke(this),this._popoutPosition=new st(this),this._roles={},this._airflow=N,this._airflowPreview=null,this._balanceAirflow=!0,this._activeSource=null,this._busyAction=null,this._actionError=null,this._userDirty=!1,this._favs=new re(this,{getEntryId:()=>this._widget.data?.found?this._widget.data.entry_id:void 0,getLang:()=>this._lang(),isBusy:()=>this._busyAction!==null,onSyncFavorites:e=>{let t=this._activeSource;t?.kind==="favorite"&&!e.some(a=>a.id===t.id)&&(this._activeSource=null)},onSaved:e=>{this._activeSource={kind:"favorite",id:e}},onDeleted:()=>{}})}static{this._meta=Fe("meltem-cross-ventilation-card")}static{this.styles=[Ee,Te,Ue,Ie,Oe,De,Be,Le,He,rt,Me,Yt]}static{this.properties={_roles:{state:!0},_airflow:{state:!0},_airflowPreview:{state:!0},_balanceAirflow:{state:!0},_activeSource:{state:!0},_busyAction:{state:!0},_actionError:{state:!0},_userDirty:{state:!0}}}_normalizeConfig(e,t){return Ct(t)}_configResetAction(e,t,a){return a?super._configResetAction(e,t,a):"refetch"}_onConfigChanged(e,t,a){let s=!a,o=this._airflow,r=this._balanceAirflow,l=this._loadedUnitMaxAirflow();if(s||t.default_airflow!==e.default_airflow){let c=t.default_airflow??N;this._airflow=l!==null?Math.min(l,c):c,this._airflowPreview=null}(s||t.default_balance_airflow!==e.default_balance_airflow)&&(this._balanceAirflow=t.default_balance_airflow??!0);let d=this._activeSource;if(d?.kind==="preset"){let c=(t.presets??[]).find(m=>m.name===d.name),u=(e.presets??[]).find(m=>m.name===d.name);(!c||u&&!xn(u,c))&&(this._activeSource=null)}(this._airflow!==o||this._balanceAirflow!==r)&&(this._activeSource=null)}_onHassChanged(e,t){t||(this._actionGen+=1,this._busyAction=null,this._lastAction=null,this._airflowPreview=null,this._actionError=null,this._favs.closeSave(),this._favs.closeDeleteConfirm())}disconnectedCallback(){this._outsidePointer.stop(),this._popoutPosition.stop(),super.disconnectedCallback(),this._actionGen+=1,this._busyAction=null,this._airflowPreview=null,this._flowRates=null,this._favs.closeSave(),this._favs.closeDeleteConfirm()}updated(){this._syncFlowAnimations();let e=this._favs.pendingDeleteId!==null;this._outsidePointer.sync(e&&this._busyAction===null,()=>this._favs.closeDeleteConfirm(),t=>{let a=this.shadowRoot?.querySelector(".mv-cv-fav-confirm");return a&&t.includes(a)?!0:t.some(s=>s instanceof Element&&s.classList.contains("mv-cv-fav-delete"))}),this._popoutPosition.sync(e,()=>[{panel:this.shadowRoot?.querySelector(".mv-cv-fav-confirm"),preferredPlacement:"below"}])}_syncFlowAnimations(){this._flowAnim.setPaused(this._animVis.paused);let e=this._flowRates;ut(e?this.shadowRoot:null,this._flowAnim,e??{supplyRate:0,extractRate:0,interiorRate:0})}_loadedUnitMaxAirflow(){let e=this._widget.data;return!e?.found||e.units.length===0?null:G(e.units)}_watchKey(){let e=this._widget.data;return e?.found?qe(this._widget.hass?.states,[...Object.values(e.gateway_entities??{}),...e.units.flatMap(t=>[t.operation_mode_entity_id,...Object.values(t.entities??{})])]):""}_onPayload(e){if(!e.found){this._favs.closeSave(),this._favs.closeDeleteConfirm(),this._airflowPreview=null;return}if(this._lastEntryId!==void 0&&e.entry_id!==this._lastEntryId&&(this._actionError=null,this._lastAction=null,this._airflowPreview=null),this._lastEntryId=e.entry_id,this._favs.syncForEntry(e.entry_id),e.units.length<2){this._favs.closeSave(),this._favs.closeDeleteConfirm(),this._airflowPreview=null;return}if(this._favs.saveOpen&&!Qt(e.units,this._roles)&&this._favs.closeSave(),this._userDirty||this._airflowPreview!==null)return;let t=G(e.units);if(e.active_cross_ventilation.active){let a=he(e.units,e.active_cross_ventilation);this._roles=a.roles,this._airflow=Math.min(t,a.airflow),this._balanceAirflow=a.balanceAirflow}else this._airflow>t&&(this._airflow=t)}_mutateDraft(e){this._busyAction===null&&(this._userDirty=!0,this._airflowPreview=null,e.roles!==void 0&&(this._roles=e.roles),e.airflow!==void 0&&(this._airflow=e.airflow),e.balanceAirflow!==void 0&&(this._balanceAirflow=e.balanceAirflow),this._activeSource=e.source??null,e.closeSave&&this._favs.closeSave(),this._favs.closeDeleteConfirm(),this._actionError=null)}_resetDraft(e){if(this._busyAction!==null)return;let t=G(e.units);if(this._userDirty=!1,this._airflowPreview=null,this._activeSource=null,this._actionError=null,this._favs.closeSave(),this._favs.closeDeleteConfirm(),e.active_cross_ventilation.active){let a=he(e.units,e.active_cross_ventilation);this._roles=a.roles,this._airflow=Math.min(t,a.airflow),this._balanceAirflow=a.balanceAirflow}else{this._roles={};let a=this._config.default_airflow??N;this._airflow=Math.min(t,a),this._balanceAirflow=this._config.default_balance_airflow??!0}q(this,[".mv-cv-start-btn",".mv-cv-role-btn"])}_setUnitRole(e,t,a){if((F(this._roles,t)??"neutral")===a)return;let s={...this._roles};L(s,t,a),this._mutateDraft({roles:s,closeSave:!Qt(e,s)})}_applyPreset(e,t){let a=G(e);this._mutateDraft({roles:_e(e,t),airflow:g(t.airflow)?Math.min(a,Math.max(1,Math.round(t.airflow))):void 0,balanceAirflow:typeof t.balance_airflow=="boolean"?t.balance_airflow:void 0,source:{kind:"preset",name:t.name},closeSave:!0})}_applyFavorite(e,t){let a=G(e);this._mutateDraft({roles:_e(e,t),airflow:g(t.airflow)?Math.min(a,Math.max(1,Math.round(t.airflow))):Math.min(a,N),balanceAirflow:t.balance_airflow,source:{kind:"favorite",id:t.id},closeSave:!0});let s=St(e,t);if(s>0){let o=D(U,this._lang()),r=s===1?o.toast_favorite_missing_units_one:o.toast_favorite_missing_units;E(M(r,{name:t.name,count:s}),{host:this,kind:"warning"})}}_applySuggestion(e,t){let a=ge(e,t),s=we(e,a,this._airflow,this._balanceAirflow);this._mutateDraft({roles:a,airflow:s.maxFeasibleAirflow>0&&this._airflow>s.maxFeasibleAirflow?s.maxFeasibleAirflow:void 0,source:{kind:"suggestion",kindName:t.kind},closeSave:!0})}_dismissActionError(){this._actionError=null,q(this,[".mv-cv-start-btn",".mv-cv-resume-btn",".mv-cv-sensor-btn",".mv-cv-role-btn"])}_onSwapDirection(){this._mutateDraft({roles:Vt(this._roles)})}_setAirflow(e){g(e)&&this._mutateDraft({airflow:Math.max(1,Math.round(e))})}_toggleBalance(){this._mutateDraft({balanceAirflow:!this._balanceAirflow})}async _runAction(e,t){let a=this._widget.hass;if(!a||this._busyAction!==null)return;let s=++this._actionGen,o=()=>s===this._actionGen&&this.isConnected;this._airflowPreview=null,this._busyAction=e,this._actionError=null;try{let r=await t(a,o);if(!o()||r===null)return;E(r,{host:this,kind:"info"}),this._widget.isSubscribed||this._widget.refresh()}catch(r){if(!o())return;let l=Re(r,void 0,this._lang());this._actionError=l,E(l,{host:this,kind:"error"})}finally{s===this._actionGen&&(this._busyAction=null)}}async _startCrossVentilation(e,t,a){if(this._busyAction!==null||!t.canStart||e.gateway_connected===!1)return;let s=t.supplyAssignments.map(d=>d.unit.device_id?.trim()).filter(d=>!!d),o=t.extractAssignments.map(d=>d.unit.device_id?.trim()).filter(d=>!!d);if(s.length!==t.supplyAssignments.length||o.length!==t.extractAssignments.length)return;let r=Math.max(1,Math.round(a));this._airflowPreview!==null&&(this._airflow=r,this._airflowPreview=null,this._userDirty=!0);let l=D(U,this._lang());this._lastAction="start",await this._runAction("start",async(d,c)=>(await ue(d,"meltem_ventilation","set_cross_ventilation",{supply_devices:s,extract_devices:o,airflow:r,balance_airflow:this._balanceAirflow}),c()&&(this._userDirty=!1),M(l.toast_started,{supply:t.totalSupply,extract:t.totalExtract})))}async _resumeBalanced(e){let t=Se(e);if(!t)return;let a=Ce(e.max_common_airflow),s=D(U,this._lang());this._lastAction="resume",await this._runAction("resume",async(o,r)=>(await ue(o,"meltem_ventilation","set_airflow",{supply_airflow:a,extract_airflow:a},t),r()&&(this._userDirty=!1),s.toast_resumed.replaceAll("{value}",String(a))))}async _resumeSensorAuto(e){if(!this._widget.hass||this._busyAction!==null||e.gateway_connected===!1||!e.units.some(c=>c.available&&K(c)))return;let t=Ce(e.max_common_airflow),a=this._lang(),s=D(U,a),o=D(de,a),r=Qe(e.units,t),{sensorTargets:l,plainBalancedTargets:d}=r;if(l.length===0&&d.length===0){this._actionError=null,E(o.toast_sensor_already_active,{host:this,kind:"info"});return}this._lastAction="sensor",await this._runAction("sensor",async(c,u)=>{let m=Ye(c,r),p=await Xe(m,a,u);if(p.aborted)return null;if(!p.ok){let y=p.errorMessage??"";return this._actionError=y,E(y,{host:this,kind:"error"}),p.updated.length>0&&!this._widget.isSubscribed&&this._widget.refresh(),null}return this._userDirty=!1,l.length>0&&d.length>0?M(o.toast_sensor_mixed,{sensor_count:l.length,plain_count:d.length,value:t}):l.length>0?l.length<e.units.length?M(o.toast_sensor_sent_partial,{count:l.length,total:e.units.length}):o.toast_sensor_sent:s.toast_resumed.replaceAll("{value}",String(t))})}_resolveWriteRetryHandler(e,t,a){if(e.gateway_connected===!1)return null;let s=e.units.some(r=>r.available&&K(r)),o=Se(e)!==null;return this._lastAction==="sensor"&&s?()=>{this._resumeSensorAuto(e)}:this._lastAction==="resume"&&o?()=>{this._resumeBalanced(e)}:t.canStart?()=>{this._startCrossVentilation(e,t,a)}:o?()=>{this._resumeBalanced(e)}:null}_renderWorkspace(e){let{data:t,plan:a,displayAirflow:s,unitMaxSlider:o,effectiveLimit:r,hasAnyAssigned:l,neutralUnbalancedUnits:d,saveBarOpen:c,visibleIssues:u,showUnbalancedWarning:m,unbalancedDeltaText:p,lang:y,labels:v,common:_,controlsBusy:w,gatewayOffline:C}=e,S=Gt({data:t,plan:a,roles:this._roles,favs:this._favs,svgUid:this._svgUid,dark:Ze(this,this._widget.hass),animPaused:this._animVis.paused,neutralUnbalancedUnits:d,saveBarOpen:c,labels:v,common:_,controlsBusy:w});return this._flowRates=S.flowRates,f`
      <div class="mv-cv-workspace">
        <div class="mv-cv-units-col">
          <div class="mv-divider-list">
            ${t.units.map(A=>Dt({host:this,hass:this._widget.hass,units:t.units,unit:A,roles:this._roles,lang:y,labels:v,common:_,controlsBusy:w,gatewayOffline:C,onSetUnitRole:(k,h,x)=>this._setUnitRole(k,h,x)}))}
          </div>
        </div>

        <div class="mv-cv-console-col">
          ${Wt({airflow:this._airflow,displayAirflow:s,balanceAirflow:this._balanceAirflow,unitMaxSlider:o,effectiveLimit:r,hasAnyAssigned:l,animPaused:this._animVis.paused,labels:v,common:_,controlsBusy:w,onAirflowPreview:this._onAirflowPreview,onAirflowCommit:this._onAirflowCommit,onAirflowCancel:this._onAirflowCancel,onToggleBalance:()=>this._toggleBalance(),onSwapDirection:()=>this._onSwapDirection()})}
          ${S.template}
          ${jt({data:t,roles:this._roles,favs:this._favs,saveBarOpen:c,displayAirflow:s,balanceAirflow:this._balanceAirflow,labels:v,common:_,controlsBusy:w})}

          <div
            class="mv-alert-stack ${u.length===0&&!m?"is-empty":""}"
            role="status"
            aria-live="polite"
          >
            ${u.map(A=>Bt({issue:A,labels:v,controlsBusy:w,onApplyMax:k=>this._setAirflow(k)}))}
            ${m?W({severity:"warning",icon:"mdi:fireplace-off",title:v.unbalanced_safety_warning.replaceAll("{delta}",p),extraClass:"mv-cv-unbalanced-warning"}):b}
          </div>

          ${qt({data:t,plan:a,hasHass:!!this._widget.hass,busyAction:this._busyAction,userDirty:this._userDirty,labels:v,controlsBusy:w,onStart:()=>{this._startCrossVentilation(t,a,s)},onReset:()=>this._resetDraft(t)})}
        </div>
      </div>
    `}render(){this._flowRates=null;let e=this._lang(),t=D(de,e),a=D(U,e),s=this._widget.data,o=at({loading:!s,hasData:!!(s?.found&&s.units.length>=2),error:this._widget.error,lang:e,skeletonHeights:[20,52,52,36],onRetry:this._widget.retry,errorFirst:!0,emptyMessage:s&&(!s.found||s.units.length<2)?s.found?a.need_two_units:t.no_units:void 0,emptyIcon:"mdi:swap-horizontal-bold"});if(o)return o;let r=s,l=this._airflowPreview??this._airflow,d=r.gateway_connected===!1,c=we(r.units,this._roles,l,this._balanceAirflow,t.m3h_unit,d),u=Tt(r,c),m=Et(r.units,r.active_cross_ventilation),p=G(r.units),y=c.maxFeasibleAirflow>0&&c.maxFeasibleAirflow<p?c.maxFeasibleAirflow:null,v=Ce(r.max_common_airflow),_=r.units.filter($=>(F(this._roles,$.key)??"neutral")==="neutral"&&g($.supply_air_flow)&&g($.extract_air_flow)&&$.supply_air_flow!==$.extract_air_flow).map($=>$.name),w=c.supplyAssignments.length>0||c.extractAssignments.length>0,C=c.supplyAssignments.length>0&&c.extractAssignments.length>0,S=this._favs.saveOpen&&C&&this._favs.favorites.length<P,A=c.issues.filter($=>$.kind!=="need_both"),k=C&&!this._balanceAirflow&&!c.balanced,h=k?ne(c.totalSupply,c.totalExtract).deltaText:"",x=kt(r),R=this._busyAction!==null,B=this._config.show_header!==!1,z=!!this._widget.hass;return f`
      <ha-card class="tone-${u}">
        ${Ot({host:this,hass:this._widget.hass,showHeader:B,data:r,plan:c,tone:u,lang:e,labels:a,common:t})}

        <div class="mv-stack">
          ${nt(this._widget.error,t.retry,this._widget.retry)}
          ${Ht({data:r,showHeader:B,hasHass:z,writeSummary:m,retryHandler:m.issueUnits.length>0?this._resolveWriteRetryHandler(r,c,l):null,labels:a,controlsBusy:R})}
          ${Nt({data:r,hasHass:z,busyAction:this._busyAction,animPaused:this._animVis.paused,hasBalancedTarget:Se(r)!==null,writeSummary:m,returnFlow:v,labels:a,common:t,controlsBusy:R,onResumeBalanced:()=>{this._resumeBalanced(r)},onResumeSensorAuto:()=>{this._resumeSensorAuto(r)}})}

          ${Y({role:"alert",politeness:"assertive",extraClass:"mv-cv-live-region",content:this._actionError?tt(this._actionError,t.close,()=>this._dismissActionError(),null):b})}

          ${zt({hass:this._widget.hass,data:r,roles:this._roles,activeSource:this._activeSource,suggestions:x,lang:e,labels:a,controlsBusy:R,onApplySuggestion:$=>this._applySuggestion(r.units,$)})}
          ${Kt({data:r,presets:this._config.presets??[],favs:this._favs,activeSource:this._activeSource,lang:e,labels:a,common:t,controlsBusy:R,onApplyPreset:$=>this._applyPreset(r.units,$),onApplyFavorite:$=>this._applyFavorite(r.units,$)})}

          ${this._renderWorkspace({data:r,plan:c,displayAirflow:l,unitMaxSlider:p,effectiveLimit:y,hasAnyAssigned:w,neutralUnbalancedUnits:_,saveBarOpen:S,visibleIssues:A,showUnbalancedWarning:k,unbalancedDeltaText:h,lang:e,labels:a,common:t,controlsBusy:R,gatewayOffline:d})}
        </div>
      </ha-card>
    `}};export{Zt as MeltemCrossVentilationCard};
