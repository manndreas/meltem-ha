// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import"./chunk-LRTHX2DH.js";import{a as x}from"./chunk-ESLPT3NU.js";import{a as G}from"./chunk-L5HFVXKF.js";import"./chunk-LX7FP3Q6.js";import{A as N,B as H,C as me,E as k,I as U,J as ve,K as pe,L as fe,M as _e,a as ee,b as v,e as g,g as te,i as ie,k as ne,l as re,m as ae,n as se,o as oe,q as le,s as ce,t as O,u as de,v as K,w as ue}from"./chunk-WXXE6WWC.js";import"./chunk-LABZDZA5.js";import{f as X,g as I,i as T,j as L,m as Z,n as J,p as E}from"./chunk-NDTPOFRI.js";var A={en:{title:"Cross-ventilation studio",status_ready:"Ready",status_idle:"Select rooms",status_blocked:"Check setup",need_two_units:"Cross-ventilation requires at least two configured Meltem ventilation units.",suggestions_label:"Suggestions",suggestion_summer_cooling:"Cool warmest rooms",suggestion_summer_detail:"{warmest} vs. {outdoor}",suggestion_air_quality:"Purge stale air",suggestion_air_quality_co2:"{co2} ppm",suggestion_air_quality_humidity:"{humidity}",suggestion_air_quality_both:"{co2} ppm \xB7 {humidity}",suggestion_draft_only:"fills draft only",presets_label:"Scene presets",presets_and_favorites_label:"Presets & favorites",favorites_label:"Saved favorites",favorite_save_btn:"Save favorite",favorite_limit_reached:"Max {max} favorites",favorite_name_label:"Favorite name",favorite_name_placeholder:"e.g. Summer night",favorite_save_confirm:"Save",favorite_delete_aria:"Delete favorite {name}",toast_favorite_saved:"Favorite \u201C{name}\u201D saved",toast_favorite_deleted:"Favorite \u201C{name}\u201D removed",toast_favorite_storage_error:"Could not save favorite in browser storage",toast_favorite_missing_units:"Favorite \u201C{name}\u201D: {count} saved unit(s) no longer available",role_neutral:"Unchanged",unit_max:"max {max}",unit_live_flow_aria:"Supply {supply} m\xB3/h, Extract {extract} m\xB3/h",slider_limit_hint:"max {max} m\xB3/h",slider_limit_exceeded:"Target exceeds maximum feasible setting of {max} m\xB3/h.",frost_badge:"Frost protection",airflow_label:"Target airflow per unit",airflow_label_balanced:"Base airflow (auto-balanced)",balance_toggle:"Auto-balance total flow",balance_tooltip:"Distributes total supply and extract volume equally across uneven group sizes (e.g. 2 supply units vs. 1 extract unit).",balance_tooltip_label:"About auto-balance total flow",swap_direction:"Swap direction",preview_heading:"Distribution preview",preview_empty:"Assign at least one supply unit and one extract unit to preview airflow distribution.",preview_balanced:"Total {total} m\xB3/h \xB7 Balanced",preview_unbalanced:"Supply {supply} / Extract {extract} m\xB3/h \xB7 Unbalanced",preview_pill_aria:"{unit}: {role} {flow} m\xB3/h",preview_pill_overloaded_aria:"{unit}: {role} {flow} m\xB3/h, exceeds max {max} m\xB3/h",neutral_unbalanced_note:"Unchanged units ({units}) keep their current unbalanced flow.",issue_gateway_offline:"Meltem gateway is disconnected \u2014 cross-ventilation commands cannot be sent right now.",issue_write_failed:"Last command not confirmed: {units}.",issue_frost:"Frost protection active on {units} \u2014 one-sided airflow is locked by the unit.",issue_capacity:"{units} would exceed maximum airflow. Maximum feasible setting: {max} m\xB3/h.",issue_capacity_impossible:"{units} would exceed maximum airflow with this group ratio.",issue_offline:"Currently unavailable: {units} \u2014 commands may be rejected.",issue_device_missing:"Device registry entry missing for {units}.",apply_max_btn:"Use {max} m\xB3/h",start_btn:"Start cross-ventilation",starting:"Starting cross-ventilation\u2026",update_btn:"Update cross-ventilation",updating:"Updating cross-ventilation\u2026",resume_balanced_btn:"All balanced ({value} m\xB3/h)",resuming:"Restoring balanced mode\u2026",resuming_sensor:"Switching to sensor control\u2026",active_banner_pending:"Confirming via Modbus\u2026",toast_started:"Cross-ventilation sent ({supply} \u2191 / {extract} \u2193 m\xB3/h)",toast_resumed:"Balanced ventilation ({value} m\xB3/h) sent"},de:{title:"Querl\xFCftungs-Studio",status_ready:"Bereit",status_idle:"R\xE4ume w\xE4hlen",status_blocked:"Auswahl pr\xFCfen",need_two_units:"F\xFCr Querl\xFCftung werden mindestens zwei konfigurierte Meltem-L\xFCftungsger\xE4te ben\xF6tigt.",suggestions_label:"Vorschl\xE4ge",suggestion_summer_cooling:"W\xE4rmste R\xE4ume k\xFChlen",suggestion_summer_detail:"{warmest} (au\xDFen {outdoor})",suggestion_air_quality:"Verbrauchte Luft abf\xFChren",suggestion_air_quality_co2:"{co2}\xA0ppm",suggestion_air_quality_humidity:"{humidity}",suggestion_air_quality_both:"{co2}\xA0ppm \xB7 {humidity}",suggestion_draft_only:"f\xFCllt nur den Entwurf",presets_label:"Szenen-Presets",presets_and_favorites_label:"Presets & Favoriten",favorites_label:"Gespeicherte Favoriten",favorite_save_btn:"Als Favorit speichern",favorite_limit_reached:"Max.\xA0{max} Favoriten",favorite_name_label:"Favoritenname",favorite_name_placeholder:"z.\xA0B. Sommernacht",favorite_save_confirm:"Speichern",favorite_delete_aria:"Favorit {name} l\xF6schen",toast_favorite_saved:"Favorit \u201E{name}\u201C gespeichert",toast_favorite_deleted:"Favorit \u201E{name}\u201C entfernt",toast_favorite_storage_error:"Favorit konnte im Browser nicht gespeichert werden",toast_favorite_missing_units:"Favorit \u201E{name}\u201C: {count} gespeicherte(s) Ger\xE4t(e) nicht mehr vorhanden",role_neutral:"Unver\xE4ndert",unit_max:"max.\xA0{max}",unit_live_flow_aria:"Zuluft {supply}\xA0m\xB3/h, Abluft {extract}\xA0m\xB3/h",slider_limit_hint:"max.\xA0{max}\xA0m\xB3/h",slider_limit_exceeded:"Zielwert \xFCberschreitet das maximal m\xF6gliche Limit von {max}\xA0m\xB3/h.",frost_badge:"Frostschutz",airflow_label:"Ziel-Volumenstrom pro Ger\xE4t",airflow_label_balanced:"Basis-Volumenstrom (ausgeglichen)",balance_toggle:"Gesamtvolumen automatisch ausgleichen",balance_tooltip:"Verteilt Gesamt-Zuluft und Gesamt-Abluft gleichm\xE4\xDFig auf ungleich gro\xDFe Gruppen (z.\xA0B. 2\xD7 Zuluft gegen 1\xD7 Abluft).",balance_tooltip_label:"Info zu Gesamtvolumen automatisch ausgleichen",swap_direction:"Richtung umkehren",preview_heading:"Verteilungsvorschau",preview_empty:"Weise mindestens ein Zuluft- und ein Abluft-Ger\xE4t zu, um die Verteilung zu berechnen.",preview_balanced:"Gesamt {total}\xA0m\xB3/h \xB7 Ausgeglichen",preview_unbalanced:"Zuluft {supply} / Abluft {extract}\xA0m\xB3/h \xB7 Unbalanciert",preview_pill_aria:"{unit}: {role} {flow}\xA0m\xB3/h",preview_pill_overloaded_aria:"{unit}: {role} {flow}\xA0m\xB3/h, \xFCberschreitet max.\xA0{max}\xA0m\xB3/h",neutral_unbalanced_note:"Unver\xE4nderte Ger\xE4te ({units}) behalten ihren aktuellen unbalancierten Luftstrom.",issue_gateway_offline:"Meltem-Gateway ist getrennt \u2013 Querl\xFCftungsbefehle k\xF6nnen derzeit nicht gesendet werden.",issue_write_failed:"Letzter Befehl nicht best\xE4tigt: {units}.",issue_frost:"Frostschutz aktiv bei {units} \u2013 einseitiger Betrieb ist vom Ger\xE4t gesperrt.",issue_capacity:"Maximaler Volumenstrom \xFCberschritten ({units}). Maximal m\xF6glich: {max}\xA0m\xB3/h.",issue_capacity_impossible:"Maximaler Volumenstrom \xFCberschritten ({units}) bei diesem Gruppenverh\xE4ltnis.",issue_offline:"Derzeit nicht erreichbar: {units} \u2013 Befehle k\xF6nnen abgelehnt werden.",issue_device_missing:"Ger\xE4te-Registrierung fehlt f\xFCr {units}.",apply_max_btn:"{max}\xA0m\xB3/h \xFCbernehmen",start_btn:"Querl\xFCftung starten",starting:"Querl\xFCftung wird gestartet\u2026",update_btn:"Querl\xFCftung aktualisieren",updating:"Querl\xFCftung wird aktualisiert\u2026",resume_balanced_btn:"Alle ausgeglichen ({value}\xA0m\xB3/h)",resuming:"Ausgeglichener Betrieb wird hergestellt\u2026",resuming_sensor:"Sensorregelung wird aktiviert\u2026",active_banner_pending:"Warte auf Modbus-Best\xE4tigung\u2026",toast_started:"Querl\xFCftung gesendet ({supply} \u2191 / {extract} \u2193\xA0m\xB3/h)",toast_resumed:"Ausgeglichene L\xFCftung ({value}\xA0m\xB3/h) gesendet"}};var P=30,z=ue,He=22.5,je=8,We=1.5,qe=.5,we=900,xe=65,C=5,M=40,Ye="meltem_cross_vent_favorites_v1:";function Ce(l){return l.units.some(o=>N(o))}function ke(l){return l.units.length>0&&l.units.every(o=>N(o))}function $e(l){return l.units.some(o=>o.available&&N(o))}function F(l){if(typeof l=="string"){let o=l.trim();return o?[o]:[]}if(Array.isArray(l))return l.filter(o=>typeof o=="string").map(o=>o.trim()).filter(o=>o.length>0)}function Se(l){if(!l||typeof l!="object"||Array.isArray(l))throw new Error("Invalid configuration");let o=l,e={};if(typeof o.type=="string"&&o.type.trim()&&(e.type=o.type.trim()),typeof o.show_header=="boolean"&&(e.show_header=o.show_header),typeof o.default_airflow=="number"&&Number.isFinite(o.default_airflow)&&(e.default_airflow=Math.min(100,Math.max(1,Math.round(o.default_airflow)))),typeof o.default_balance_airflow=="boolean"&&(e.default_balance_airflow=o.default_balance_airflow),typeof o.language=="string"&&o.language.trim()&&(e.language=o.language.trim()),Array.isArray(o.presets)){let i=[];for(let n of o.presets){if(!n||typeof n!="object"||Array.isArray(n))continue;let t=n;if(typeof t.name!="string"||!t.name.trim())continue;let s={name:t.name.trim()},a=F(t.supply_units);a!==void 0&&(s.supply_units=a);let r=F(t.extract_units);r!==void 0&&(s.extract_units=r),typeof t.airflow=="number"&&Number.isFinite(t.airflow)&&(s.airflow=Math.min(100,Math.max(1,Math.round(t.airflow)))),typeof t.balance_airflow=="boolean"&&(s.balance_airflow=t.balance_airflow),i.push(s)}e.presets=i}return e}function D(l,o){let e=o.length;if(e===0)return[];let i=Math.max(0,Math.floor(l)),n=Math.floor(i/e),t=i-n*e,s=Array(e).fill(n),a=o.map((r,c)=>({cap:r,index:c})).sort((r,c)=>c.cap!==r.cap?c.cap-r.cap:r.index-c.index);for(let r=0;r<t;r+=1)s[a[r].index]+=1;return s}function Qe(l,o,e){if(l.length===0||o.length===0)return 0;if(!e)return Math.max(0,Math.min(...l,...o));let i=Math.max(l.length,o.length),n=a=>{if(a<1)return!1;let r=i*a,c=D(r,l),u=D(r,o);return c.every((d,m)=>d>=1&&d<=l[m])&&u.every((d,m)=>d>=1&&d<=o[m])},t=0,s=Math.max(...l,...o);for(;t<s;){let a=Math.ceil((t+s)/2);n(a)?t=a:s=a-1}return t}function j(l,o){if(typeof o!="string")return!1;let e=o.trim();if(!e)return!1;if(l.device_id&&l.device_id===e)return!0;let i=e.toLowerCase();return l.key.toLowerCase()===i||l.name.toLowerCase()===i}function Xe(l){let o={};for(let e of l){let i=e.supply_air_flow,n=e.extract_air_flow;i!==null&&n!==null&&i>0&&n===0?o[e.key]="supply":i!==null&&n!==null&&n>0&&i===0?o[e.key]="extract":o[e.key]="neutral"}return o}function Ae(l,o){let e=Xe(l),i=l.filter(d=>e[d.key]==="supply"),n=l.filter(d=>e[d.key]==="extract"),t=i.length,s=n.length,a=o.supply_flow>0?o.supply_flow:i.reduce((d,m)=>d+(m.supply_air_flow??0),0),r=o.extract_flow>0?o.extract_flow:n.reduce((d,m)=>d+(m.extract_air_flow??0),0),c=!0,u=P;if(t>0&&s>0){if(c=a===r,c){let d=Math.max(t,s);u=Math.round(Math.max(a,r)/d)}else u=Math.round((a+r)/(t+s));u=Math.min(100,Math.max(1,u))}else if(a>0||r>0){let d=Math.max(1,t+s);u=Math.min(100,Math.max(1,Math.round((a+r)/d)))}return{roles:e,airflow:u,balanceAirflow:c}}function W(l,o){let e={},i=F(o.supply_units)??[],n=F(o.extract_units)??[];for(let t of l)i.some(s=>j(t,s))?e[t.key]="supply":n.some(s=>j(t,s))?e[t.key]="extract":e[t.key]="neutral";return e}function Ve(l,o){let e=[...F(o.supply_units)??[],...F(o.extract_units)??[]],i=0;for(let n of e)l.some(t=>j(t,n))||(i+=1);return i}function Fe(l){let o={};for(let[e,i]of Object.entries(l))o[e]=i==="supply"?"extract":i==="extract"?"supply":"neutral";return o}function V(l){return typeof l=="number"&&Number.isFinite(l)}function Me(l){return l.available&&l.frost_protection_active!==!0&&!!l.device_id}function he(l){return V(l.co2_extract_air)&&l.co2_extract_air>=we||V(l.humidity_extract_air)&&l.humidity_extract_air>=xe}function ge(l,o){return`${[...l].sort().join(",")}->${[...o].sort().join(",")}`}function Re(l){if(l.gateway_connected===!1)return[];let o=l.units.filter(Me);if(o.length<2)return[];let e=[],i=new Set,n=l.outdoor_air_temperature;if(V(n)&&n>=je){let a=o.filter(r=>V(r.extract_air_temperature)&&r.extract_air_temperature>n);if(a.length>=2){let r=[...a].sort((d,m)=>d.extract_air_temperature-m.extract_air_temperature),c=r[0].extract_air_temperature,u=r[r.length-1].extract_air_temperature;if(u>=He&&u-n>=We&&u-c>=qe){let d=(c+u)/2,m=r.filter(p=>p.extract_air_temperature<=d).map(p=>p.key),h=r.filter(p=>p.extract_air_temperature>d).map(p=>p.key);m.length>0&&h.length>0&&(i.add(ge(m,h)),e.push({kind:"summer_cooling",supplyKeys:m,extractKeys:h,warmestTemp:u,outdoorTemp:n}))}}}let t=o.filter(he),s=o.filter(a=>!he(a));if(t.length>0&&s.length>0){let a=s.filter(m=>V(m.co2_extract_air)||V(m.humidity_extract_air)),c=(a.length>0?a:s).map(m=>m.key),u=t.map(m=>m.key),d=ge(c,u);if(!i.has(d)){let m=t.map(p=>p.co2_extract_air).filter(p=>V(p)&&p>=we),h=t.map(p=>p.humidity_extract_air).filter(p=>V(p)&&p>=xe);e.push({kind:"air_quality",supplyKeys:c,extractKeys:u,peakCo2:m.length>0?Math.max(...m):void 0,peakHumidity:h.length>0?Math.max(...h):void 0})}}return e}function q(l,o){let e=new Set(o.supplyKeys),i=new Set(o.extractKeys),n={};for(let t of l)Me(t)?e.has(t.key)?n[t.key]="supply":i.has(t.key)?n[t.key]="extract":n[t.key]="neutral":n[t.key]="neutral";return n}function Pe(l,o,e){let i=q(l,e);return l.every(n=>(o[n.key]??"neutral")===i[n.key])}function B(l){let o=l?.trim()||"default";return`${Ye}${o}`}function Le(){try{if(typeof globalThis<"u"&&"localStorage"in globalThis)return globalThis.localStorage}catch{}return null}function Ze(l){if(!Array.isArray(l))return[];let o=[],e=new Set;for(let i of l){if(!i||typeof i!="object"||Array.isArray(i))continue;let n=i,t=typeof n.id=="string"?n.id.trim():"",s=typeof n.name=="string"?n.name.trim().slice(0,M):"",a=F(n.supply_units)??[],r=F(n.extract_units)??[];if(!t||e.has(t)||!s||a.length===0||r.length===0)continue;let c=typeof n.airflow=="number"&&Number.isFinite(n.airflow)?n.airflow:P,u=Math.min(100,Math.max(1,Math.round(c))),d=typeof n.balance_airflow=="boolean"?n.balance_airflow:!0;if(e.add(t),o.push({id:t,name:s,supply_units:a,extract_units:r,airflow:u,balance_airflow:d}),o.length>=C)break}return o}function R(l,o){let e=o===void 0?Le():o;if(!e)return[];try{let i=e.getItem(B(l));return i?Ze(JSON.parse(i)):[]}catch{return[]}}function Y(l,o,e){let i=e===void 0?Le():e;if(!i)return!1;try{return i.setItem(B(l),JSON.stringify(o.slice(0,C))),!0}catch{return!1}}function Ee(l,o){let e=l.trim().slice(0,M);if(!e)return"";let i=new Set(o.map(n=>n.name.trim().toLowerCase()));if(!i.has(e.toLowerCase()))return e;for(let n=2;n<=C+2;n+=1){let t=` (${n})`,s=Math.max(1,M-t.length),a=`${e.slice(0,s).trimEnd()}${t}`;if(!i.has(a.toLowerCase()))return a}return e}function Ue(l,o,e,i,n,t){if(t.length>=C)return null;let s=Ee(l,t);if(!s)return null;let a=o.filter(f=>e[f.key]==="supply").map(f=>f.key),r=o.filter(f=>e[f.key]==="extract").map(f=>f.key);if(a.length===0||r.length===0)return null;let c=new Set(t.map(f=>f.id)),u=`fav_${Date.now().toString(36)}`,d=u,m=1;for(;c.has(d);)d=`${u}_${m}`,m+=1;let h=Number.isFinite(i)?Math.min(100,Math.max(1,Math.round(i))):P,p={id:d,name:s,supply_units:a,extract_units:r,airflow:h,balance_airflow:n};return{favorite:p,next:[...t,p]}}function Ie(l,o){return l.filter(e=>e.id!==o)}function Te(l,o,e=[]){let i=l.filter(r=>o[r.key]==="supply").map(r=>r.name),n=l.filter(r=>o[r.key]==="extract").map(r=>r.name);if(i.length===0||n.length===0)return"";let t=r=>r.length===1?r[0]:`${r[0]} +${r.length-1}`,s=`${t(i)} \u2192 ${t(n)}`,a=s.length<=M?s:`${s.slice(0,M-1).trimEnd()}\u2026`;return Ee(a,e)}function be(l,o){let e=l.filter(n=>n.frost_protection_active===!0).map(n=>n.name);e.length>0&&o.push({kind:"frost",blocking:!0,severity:"warning",units:e});let i=l.filter(n=>!n.device_id).map(n=>n.name);i.length>0&&o.push({kind:"device_missing",blocking:!0,severity:"error",units:i})}function ye(l,o){let e=l.filter(i=>!i.available).map(i=>i.name);e.length>0&&o.push({kind:"offline",blocking:!1,severity:"warning",units:e})}function Q(l,o,e,i,n="m\xB3/h"){let t=l.filter(_=>o[_.key]==="supply"),s=l.filter(_=>o[_.key]==="extract"),a=[...t,...s],r=Number.isFinite(e)?Math.max(1,Math.round(e)):1,c=[];if(t.length===0||s.length===0)return c.push({kind:"need_both",blocking:!0,severity:"info",units:[]}),be(a,c),ye(a,c),{supplyAssignments:t.map(_=>({unit:_,flow:r,exceedsMax:r>_.max_airflow})),extractAssignments:s.map(_=>({unit:_,flow:r,exceedsMax:r>_.max_airflow})),totalSupply:t.length*r,totalExtract:s.length*r,balanced:!1,maxFeasibleAirflow:0,issues:c,canStart:!1};let u=t.map(_=>_.max_airflow),d=s.map(_=>_.max_airflow),m,h;if(i){let _=Math.max(t.length,s.length)*r;m=D(_,u),h=D(_,d)}else m=t.map(()=>r),h=s.map(()=>r);let p=t.map((_,S)=>({unit:_,flow:m[S],exceedsMax:m[S]>_.max_airflow})),f=s.map((_,S)=>({unit:_,flow:h[S],exceedsMax:h[S]>_.max_airflow}));be(a,c);let w=Qe(u,d,i),$=[...p,...f].filter(_=>_.exceedsMax).map(_=>`${_.unit.name} (${_.flow}/${_.unit.max_airflow} ${n})`);$.length>0&&c.push({kind:"capacity",blocking:!0,severity:"error",units:$,suggestedMax:w}),ye(a,c);let y=m.reduce((_,S)=>_+S,0),b=h.reduce((_,S)=>_+S,0),Ke=c.some(_=>_.blocking);return{supplyAssignments:p,extractAssignments:f,totalSupply:y,totalExtract:b,balanced:y===b&&y>0,maxFeasibleAirflow:w,issues:c,canStart:!Ke}}function Oe(l,o){switch(l.write_status){case"failed":return{kind:"failed",label:o.failed,tone:"error",icon:"mdi:alert-circle-outline",detail:l.write_status_detail};case"mismatch":return{kind:"mismatch",label:o.mismatch,tone:"warn",icon:"mdi:alert-outline",detail:l.write_status_detail};case"unconfirmed":return{kind:"unconfirmed",label:o.unconfirmed,tone:"warn",icon:"mdi:clock-alert-outline",detail:l.write_status_detail};case"unverifiable":return{kind:"unverifiable",label:o.unverifiable,tone:"info",icon:"mdi:information-outline",detail:l.write_status_detail};case"pending":return{kind:"pending",label:o.pending,tone:"info",icon:"mdi:progress-clock",detail:null};default:return l.level_source==="pending"?{kind:"pending",label:o.pending,tone:"info",icon:"mdi:progress-clock",detail:null}:null}}function Ne(l,o){let e=c=>c.write_status==="pending"||c.level_source==="pending",i=l.some(e),n=new Set([...o.supply_units,...o.extract_units]),s=(o.active?l.filter(c=>n.has(c.name)||c.supply_air_flow!==null&&c.extract_air_flow!==null&&(c.supply_air_flow>0&&c.extract_air_flow===0||c.extract_air_flow>0&&c.supply_air_flow===0)):[]).some(e),a=l.filter(c=>c.write_status==="failed"),r=l.filter(c=>c.write_status==="mismatch"||c.write_status==="unconfirmed");return{hasPending:i,activePending:s,failedUnits:a,warningUnits:r,issueUnits:[...a,...r]}}function De(l,o){return l.gateway_connected===!1||o.issues.some(e=>e.kind==="device_missing")||l.units.some(e=>e.write_status==="failed")?"red":o.issues.some(e=>e.kind==="capacity"||e.kind==="frost"||e.kind==="offline")||l.units.some(e=>e.write_status==="mismatch"||e.write_status==="unconfirmed")?"amber":l.active_cross_ventilation.active?"blue":"green"}function ze(l,o,e,i){return l.gateway_connected===!1?{label:i.gateway_offline,tone:"error",icon:"mdi:lan-disconnect"}:l.active_cross_ventilation.active?{label:i.active,tone:"info",icon:"mdi:swap-horizontal-bold"}:o.issues.some(n=>n.blocking&&n.kind!=="need_both")?{label:e.status_blocked,tone:"warn",icon:"mdi:alert-outline"}:o.canStart?{label:e.status_ready,tone:"ok",icon:"mdi:check-circle-outline"}:{label:e.status_idle,tone:"neutral",icon:"mdi:tune-variant"}}var Be=ee`
  .mv-cv-header-right {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  /* Keep status live regions mounted for screen readers while occupying 0px when empty. */
  .mv-cv-live-region.is-empty,
  .mv-alert-stack.is-empty {
    height: 0;
    overflow: hidden;
    margin-block-end: calc(-1 * var(--mv-stack-gap, 12px));
    pointer-events: none;
  }

  .mv-cv-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 10px;
    padding: 9px 11px;
    border-radius: var(--mv-radius-m);
    border: 1px solid color-mix(in srgb, var(--mv-supply-color) 42%, transparent);
    background: color-mix(in srgb, var(--mv-supply-color) 11%, transparent);
  }

  .mv-cv-banner-info {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    min-width: 0;
    flex: 1 1 190px;
  }

  .mv-cv-banner-info ha-icon {
    --mdc-icon-size: 18px;
    color: var(--mv-supply-accent);
    flex-shrink: 0;
    margin-top: 1px;
  }

  .mv-cv-banner-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .mv-cv-banner-title-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  .mv-cv-banner-title {
    font-size: var(--mv-font-s);
    font-weight: 700;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color);
  }

  .mv-cv-banner-flow {
    font-size: var(--mv-font-xs);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .mv-cv-suggestions,
  .mv-cv-presets {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .mv-cv-section-label {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--secondary-text-color);
  }

  .mv-cv-suggestions-row,
  .mv-cv-presets-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .mv-cv-suggestion-btn {
    max-width: 100%;
    flex-wrap: wrap;
    text-align: start;
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 34%, var(--mv-border-strong));
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 6%, var(--mv-surface-subtle));
  }

  .mv-cv-suggestion-btn ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-cv-suggestion-detail {
    font-weight: 500;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .mv-cv-suggestion-btn.is-selected,
  .mv-cv-preset-btn.is-selected {
    border-color: var(--primary-color, #03a9f4);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 14%, transparent);
  }

  .mv-cv-fav-pill {
    box-sizing: border-box;
    display: inline-flex;
    align-items: stretch;
    max-width: 100%;
    border-radius: var(--mv-radius-pill);
    border: 1px solid var(--mv-border-strong);
    background: var(--mv-surface-subtle);
    transition: border-color 0.15s ease, background-color 0.15s ease;
  }

  .mv-cv-fav-pill.is-selected {
    border-color: var(--primary-color, #03a9f4);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 14%, transparent);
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
    padding-block: 6px 4px;
    padding-inline: 11px 9px;
    border: none;
    border-start-start-radius: var(--mv-radius-pill);
    border-end-start-radius: var(--mv-radius-pill);
    background: transparent;
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.2;
    cursor: pointer;
    --mdc-icon-size: 15px;
    transition: background-color 0.15s ease;
  }

  .mv-cv-fav-apply ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    line-height: 1;
    transform: translateY(-1px);
    color: var(--mv-primary-accent);
    flex-shrink: 0;
  }

  .mv-cv-fav-apply span {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
    transition: background-color 0.15s ease, color 0.15s ease;
  }

  .mv-cv-fav-delete ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    line-height: 1;
  }

  .mv-cv-fav-apply:hover:not(:disabled) {
    background: var(--mv-hover-bg);
  }

  .mv-cv-fav-delete:hover:not(:disabled) {
    background: color-mix(in srgb, var(--error-color, #e53935) 14%, transparent);
    color: var(--error-color, #e53935);
  }

  .mv-cv-fav-apply:disabled,
  .mv-cv-fav-delete:disabled {
    opacity: 0.55;
    cursor: not-allowed;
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
    gap: 8px 12px;
  }

  .mv-cv-unit-meta {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    flex: 1 1 180px;
  }

  .mv-cv-unit-title-row {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
  }

  .mv-cv-unit-name {
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color);
    overflow-wrap: anywhere;
  }

  .mv-cv-unit-cap {
    font-size: var(--mv-font-xs);
    line-height: 1.25;
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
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
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .mv-cv-ctx-item {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    --mdc-icon-size: 13px;
  }

  .mv-cv-role-group {
    flex-shrink: 0;
  }

  .mv-cv-role-btn.role-supply.is-active {
    background: color-mix(in srgb, var(--mv-supply-color) 18%, var(--mv-surface-card));
    border-color: color-mix(in srgb, var(--mv-supply-color) 55%, transparent);
    color: var(--primary-text-color);
  }

  .mv-cv-role-btn.role-supply.is-active ha-icon {
    color: var(--mv-supply-accent);
  }

  .mv-cv-role-btn.role-extract.is-active {
    background: color-mix(in srgb, var(--mv-extract-color) 18%, var(--mv-surface-card));
    border-color: color-mix(in srgb, var(--mv-extract-color) 55%, transparent);
    color: var(--primary-text-color);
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
  }

  .mv-cv-slider-readout {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    margin-inline-start: auto;
  }

  .mv-cv-limit-pill {
    color: var(--mv-subtle-muted);
  }

  .mv-cv-limit-pill.is-exceeded {
    color: var(--primary-text-color);
  }

  .mv-cv-slider-val {
    font-size: var(--mv-font-l);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color);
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
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    max-width: 100%;
  }

  .mv-cv-balance-btn {
    appearance: none;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-height: 32px;
    padding-block: 5px 3px;
    padding-inline: 6px 10px;
    border-radius: var(--mv-radius-pill);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.25;
    text-align: start;
    cursor: pointer;
    transition: border-color 0.15s ease, background-color 0.15s ease;
  }

  .mv-cv-balance-btn:hover:not(:disabled) {
    border-color: var(--primary-color, #03a9f4);
  }

  .mv-cv-balance-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .mv-cv-switch-track {
    position: relative;
    display: inline-flex;
    align-items: center;
    width: 32px;
    height: 18px;
    padding: 1px;
    box-sizing: border-box;
    border-radius: var(--mv-radius-pill);
    border: 1px solid color-mix(in srgb, var(--primary-text-color) 28%, transparent);
    background: color-mix(in srgb, var(--primary-text-color) 54%, var(--mv-surface-card));
    transform: translateY(-0.5px);
    flex-shrink: 0;
    transition: background-color 0.16s ease, border-color 0.16s ease;
  }

  .mv-cv-switch-thumb {
    width: 14px;
    height: 14px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.28);
    transform: translateX(0);
    transition: transform 0.16s ease;
  }

  .mv-cv-balance-btn.is-active {
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 45%, transparent);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 10%, transparent);
  }

  .mv-cv-balance-btn.is-active .mv-cv-switch-track {
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 80%, #000);
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 70%, var(--primary-text-color));
  }

  .mv-cv-balance-btn.is-active .mv-cv-switch-thumb {
    transform: translateX(14px);
  }

  :host(:dir(rtl)) .mv-cv-balance-btn.is-active .mv-cv-switch-thumb {
    transform: translateX(-14px);
  }

  .mv-cv-preview {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
  }

  .mv-cv-preview-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px;
  }

  .mv-cv-preview-empty {
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
    line-height: var(--mv-lh-normal);
  }

  .mv-cv-preview-footer {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    flex-wrap: wrap;
    gap: 6px 8px;
  }

  .mv-cv-neutral-note {
    font-size: var(--mv-font-xs);
    color: var(--mv-subtle-muted);
    line-height: 1.3;
    flex: 1 1 160px;
    min-width: 0;
  }

  .mv-cv-save-trigger {
    min-height: 30px;
  }

  .mv-cv-save-limit {
    font-size: var(--mv-font-xs);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .mv-cv-save-bar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    padding: 9px 11px;
    border-radius: var(--mv-radius-m);
    border: 1px solid color-mix(in srgb, var(--primary-color, #03a9f4) 42%, transparent);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 8%, var(--mv-surface-card));
  }

  .mv-cv-save-input {
    box-sizing: border-box;
    flex: 1 1 160px;
    min-width: 0;
    min-height: 34px;
    padding: 6px 10px;
    border-radius: var(--mv-radius-s);
    border: 1px solid var(--mv-border-strong);
    background: var(--mv-surface-card);
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-s);
    line-height: 1.25;
  }

  .mv-cv-save-input::placeholder {
    color: var(--secondary-text-color);
  }

  .mv-cv-save-input:focus {
    outline: var(--mv-focus-ring);
    outline-offset: 1px;
    border-color: var(--primary-color, #03a9f4);
  }

  .mv-cv-save-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    margin-inline-start: auto;
    flex-shrink: 0;
  }

  .mv-cv-save-confirm,
  .mv-cv-save-cancel {
    min-height: 32px;
  }

  .mv-cv-preview-flow {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 8px;
    font-size: var(--mv-font-s);
    font-variant-numeric: tabular-nums;
  }

  .mv-cv-flow-group {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
    min-width: 0;
  }

  .mv-cv-extract-flow {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
  }

  .mv-cv-flow-pill {
    gap: 4px;
    overflow-wrap: anywhere;
    background: var(--mv-surface-card);
  }

  .mv-cv-flow-pill.is-supply {
    border-color: color-mix(in srgb, var(--mv-supply-color) 48%, transparent);
    background: color-mix(in srgb, var(--mv-supply-color) 12%, var(--mv-surface-card));
  }

  .mv-cv-flow-pill.is-extract {
    border-color: color-mix(in srgb, var(--mv-extract-color) 48%, transparent);
    background: color-mix(in srgb, var(--mv-extract-color) 12%, var(--mv-surface-card));
  }

  .mv-cv-flow-pill.is-overloaded {
    border-color: var(--error-color, #e53935);
    background: color-mix(in srgb, var(--error-color, #e53935) 14%, var(--mv-surface-card));
  }

  .mv-cv-preview-arrow {
    --mdc-icon-size: 18px;
    color: var(--secondary-text-color);
    flex-shrink: 0;
  }

  :host(:dir(rtl)) .mv-cv-preview-arrow {
    transform: scaleX(-1);
  }

  .mv-cv-issue-action {
    flex-shrink: 0;
    align-self: center;
    margin-inline-start: auto;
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

  .mv-cv-footer-returns {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    min-width: 0;
    max-width: 100%;
  }

  .mv-cv-footer-actions button {
    min-height: 36px;
  }

  @container (min-width: 820px) {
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

    .mv-cv-console-col .mv-cv-controls {
      padding-top: 0;
      border-top: none;
    }
  }

  /* Avoid diagonal Z-break when the 2-column desktop console footer wraps around ~530px. */
  @container mv-cv-console (max-width: 560px) {
    .mv-cv-footer-actions {
      flex-direction: column;
      align-items: stretch;
    }

    .mv-cv-footer-returns {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      width: 100%;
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

    .mv-cv-footer-actions,
    .mv-cv-footer-returns {
      flex-direction: column;
      align-items: stretch;
    }

    .mv-cv-footer-returns {
      margin-inline-start: 0;
      width: 100%;
    }

    .mv-cv-footer-actions button {
      width: 100%;
    }

    .mv-cv-save-actions {
      width: 100%;
      margin-inline-start: 0;
    }

    .mv-cv-save-actions button {
      flex: 1 1 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-cv-balance-btn,
    .mv-cv-switch-track,
    .mv-cv-switch-thumb,
    .mv-cv-fav-pill,
    .mv-cv-fav-apply,
    .mv-cv-fav-delete {
      transition: none;
    }
  }
`;var Ge=class extends te{constructor(){super();this._userDirty=!1;this._actionGen=0;this._loadedFavoritesEntryId=null;this._onStorage=e=>{if(!this._loadedFavoritesEntryId)return;let i=B(this._loadedFavoritesEntryId);if(e.key!==null&&e.key!==i)return;let n=R(this._loadedFavoritesEntryId);this._favorites=n,this._activeFavoriteId&&!n.some(t=>t.id===this._activeFavoriteId)&&(this._activeFavoriteId=null)};this._config={},this._roles={},this._airflow=P,this._balanceAirflow=!0,this._activePreset=null,this._activeFavoriteId=null,this._activeSuggestion=null,this._favorites=[],this._saveOpen=!1,this._saveName="",this._busyAction=null,this._actionError=null,this._widget=new de(this,{subscribeType:"meltem_ventilation/subscribe_cross_ventilation",fallbackType:"meltem_ventilation/cross_ventilation",getParams:()=>({language:me(this._widget.hass,this._config.language)}),getWatchKey:()=>this._watchKey(),onData:e=>this._onPayload(e)})}static{this.styles=[ie,ae,re,se,le,ne,oe,ce,Be]}static{this.properties={_config:{state:!0},_roles:{state:!0},_airflow:{state:!0},_balanceAirflow:{state:!0},_activePreset:{state:!0},_activeFavoriteId:{state:!0},_activeSuggestion:{state:!0},_favorites:{state:!0},_saveOpen:{state:!0},_saveName:{state:!0},_busyAction:{state:!0},_actionError:{state:!0}}}static getStubConfig(){return E("meltem-cross-ventilation-card").stubConfig()}static getConfigForm(){return E("meltem-cross-ventilation-card").configForm?.()??{}}setConfig(e){let i=Se(e);this._config=i;let n=this._airflow,t=this._balanceAirflow,s=this._loadedUnitMaxAirflow(),a=i.default_airflow??P;this._airflow=s!==null?Math.min(s,a):a,this._balanceAirflow=i.default_balance_airflow??!0;let r=i.presets??[];this._activePreset&&!r.some(c=>c.name===this._activePreset)&&(this._activePreset=null),(this._airflow!==n||this._balanceAirflow!==t)&&(this._activeFavoriteId=null,this._activeSuggestion=null),this._widget.resetForConfig(!1)}set hass(e){this._widget.setHass(e)}get hass(){return this._widget.hass??void 0}getCardSize(){return Z(E("meltem-cross-ventilation-card"))}getGridOptions(){return J(E("meltem-cross-ventilation-card"))}connectedCallback(){super.connectedCallback(),typeof window<"u"&&window.addEventListener("storage",this._onStorage);let e=this._widget.data;if(e?.found){let i=e.entry_id?.trim()||"default";this._loadedFavoritesEntryId=i,this._favorites=R(e.entry_id),this._activeFavoriteId&&!this._favorites.some(n=>n.id===this._activeFavoriteId)&&(this._activeFavoriteId=null)}}disconnectedCallback(){super.disconnectedCallback(),typeof window<"u"&&window.removeEventListener("storage",this._onStorage),this._actionGen+=1,this._busyAction=null,this._loadedFavoritesEntryId=null,this._saveOpen=!1,this._saveName=""}_loadedUnitMaxAirflow(){let e=this._widget.data;return!e?.found||e.units.length===0?null:Math.max(1,...e.units.map(i=>i.max_airflow))}_watchKey(){let e=this._widget.hass?.states,i=this._widget.data;if(!e||!i?.found)return"";let n=new Set;for(let t of Object.values(i.gateway_entities??{}))t&&n.add(t);for(let t of i.units){t.operation_mode_entity_id&&n.add(t.operation_mode_entity_id);for(let s of Object.values(t.entities??{}))s&&n.add(s)}return Array.from(n).sort().map(t=>`${t}:${e[t]?.state??""}:${e[t]?.last_updated??""}`).join("|")}_lang(){return this._config.language||this._widget.hass?.locale?.language||this._widget.hass?.language||this._widget.data?.language||"en"}_onPayload(e){if(!e.found)return;let i=e.entry_id?.trim()||"default";if(i!==this._loadedFavoritesEntryId&&(this._loadedFavoritesEntryId=i,this._favorites=R(e.entry_id),this._activeFavoriteId&&!this._favorites.some(t=>t.id===this._activeFavoriteId)&&(this._activeFavoriteId=null),this._saveOpen=!1,this._saveName=""),this._userDirty)return;let n=e.units.length>0?Math.max(1,...e.units.map(t=>t.max_airflow)):100;if(e.active_cross_ventilation.active){let t=Ae(e.units,e.active_cross_ventilation);this._roles=t.roles,this._airflow=Math.min(n,t.airflow),this._balanceAirflow=t.balanceAirflow}else this._airflow>n&&(this._airflow=n)}_setUnitRole(e,i){this._userDirty=!0,this._roles={...this._roles,[e]:i},this._activePreset=null,this._activeFavoriteId=null,this._activeSuggestion=null,this._actionError=null;let n=Object.values(this._roles);(!n.includes("supply")||!n.includes("extract"))&&(this._saveOpen=!1)}_applyPreset(e,i){this._userDirty=!0,this._roles=W(e,i),typeof i.airflow=="number"&&Number.isFinite(i.airflow)&&(this._airflow=Math.min(100,Math.max(1,Math.round(i.airflow)))),typeof i.balance_airflow=="boolean"&&(this._balanceAirflow=i.balance_airflow),this._activePreset=i.name,this._activeFavoriteId=null,this._activeSuggestion=null,this._saveOpen=!1,this._actionError=null}_applyFavorite(e,i){this._userDirty=!0,this._roles=W(e,i),this._airflow=Math.min(100,Math.max(1,Math.round(i.airflow))),this._balanceAirflow=i.balance_airflow,this._activePreset=null,this._activeFavoriteId=i.id,this._activeSuggestion=null,this._saveOpen=!1,this._actionError=null;let n=Ve(e,i);if(n>0){let t=k(A,this._lang());x(t.toast_favorite_missing_units.replaceAll("{name}",i.name).replaceAll("{count}",String(n)),{host:this,kind:"warning"})}}_applySuggestion(e,i){this._userDirty=!0;let n=q(e,i);this._roles=n;let t=Q(e,n,this._airflow,this._balanceAirflow);t.maxFeasibleAirflow>0&&this._airflow>t.maxFeasibleAirflow&&(this._airflow=t.maxFeasibleAirflow),this._activePreset=null,this._activeFavoriteId=null,this._activeSuggestion=i.kind,this._saveOpen=!1,this._actionError=null}_focusFirstAvailable(e,i){this.updateComplete.then(()=>{if(this.isConnected){if(i){let s=Array.from(this.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")??[]).find(a=>a.dataset.favoriteId===i)?.querySelector(".mv-cv-fav-apply");if(s&&!s.disabled){s.focus();return}}for(let n of e){let s=Array.from(this.shadowRoot?.querySelectorAll(n)??[]).find(a=>!a.disabled);if(s){s.focus();return}}}})}_dismissActionError(){this._actionError=null,this._focusFirstAvailable([".mv-cv-start-btn",".mv-cv-resume-btn",".mv-cv-sensor-btn",".mv-cv-role-btn"])}_openSaveFavorite(e){let i=R(e.entry_id);this._favorites=i,!(i.length>=C)&&(this._saveName=Te(e.units,this._roles,i),this._saveOpen=!0,this.updateComplete.then(()=>{let n=this.shadowRoot?.querySelector(".mv-cv-save-input");n?.focus(),n?.select()}))}_cancelSaveFavorite(){this._saveOpen=!1,this._saveName="",this._focusFirstAvailable([".mv-cv-save-trigger",".mv-cv-start-btn",".mv-cv-resume-btn"])}_confirmSaveFavorite(e){let i=k(A,this._lang()),n=R(e.entry_id),t=Ue(this._saveName,e.units,this._roles,this._airflow,this._balanceAirflow,n);if(!t){this._favorites=n,n.length>=C&&(this._saveOpen=!1,this._saveName="",this._focusFirstAvailable([".mv-cv-fav-apply",".mv-cv-start-btn"]));return}if(!Y(e.entry_id,t.next)){x(i.toast_favorite_storage_error,{host:this,kind:"error"});return}this._favorites=t.next,this._activePreset=null,this._activeFavoriteId=t.favorite.id,this._activeSuggestion=null,this._saveOpen=!1,this._saveName="",x(i.toast_favorite_saved.replaceAll("{name}",t.favorite.name),{host:this,kind:"info"}),t.next.length<C?this._focusFirstAvailable([".mv-cv-save-trigger",".mv-cv-start-btn"],null):this._focusFirstAvailable([".mv-cv-fav-apply",".mv-cv-start-btn"],t.favorite.id)}_deleteFavorite(e,i){let n=k(A,this._lang()),t=R(e.entry_id),s=t.findIndex(c=>c.id===i.id),a=Ie(t,i.id);if(!Y(e.entry_id,a)){x(n.toast_favorite_storage_error,{host:this,kind:"error"});return}this._favorites=a,this._activeFavoriteId===i.id&&(this._activeFavoriteId=null),x(n.toast_favorite_deleted.replaceAll("{name}",i.name),{host:this,kind:"info"});let r=a.length>0?a[Math.min(Math.max(0,s),a.length-1)]?.id??null:null;this._focusFirstAvailable([".mv-cv-preset-btn",".mv-cv-save-trigger",".mv-cv-start-btn",".mv-cv-resume-btn"],r)}_onSwapDirection(){this._userDirty=!0,this._roles=Fe(this._roles),this._activePreset=null,this._activeFavoriteId=null,this._activeSuggestion=null,this._actionError=null}_setAirflow(e){this._userDirty=!0,this._airflow=Math.max(1,Math.round(e)),this._activePreset=null,this._activeFavoriteId=null,this._activeSuggestion=null,this._actionError=null}_toggleBalance(){this._userDirty=!0,this._balanceAirflow=!this._balanceAirflow,this._activePreset=null,this._activeFavoriteId=null,this._activeSuggestion=null,this._actionError=null}async _startCrossVentilation(e){let i=this._widget.hass;if(!i||this._busyAction!==null||!e.canStart)return;let n=e.supplyAssignments.map(r=>r.unit.device_id).filter(r=>!!r),t=e.extractAssignments.map(r=>r.unit.device_id).filter(r=>!!r);if(n.length===0||t.length===0)return;let s=k(A,this._lang()),a=++this._actionGen;this._busyAction="start",this._actionError=null;try{if(await U(i,"meltem_ventilation","set_cross_ventilation",{supply_devices:n,extract_devices:t,airflow:this._airflow,balance_airflow:this._balanceAirflow}),a!==this._actionGen||!this.isConnected)return;let r=s.toast_started.replaceAll("{supply}",String(e.totalSupply)).replaceAll("{extract}",String(e.totalExtract));x(r,{host:this,kind:"info"}),this._widget.isSubscribed||this._widget.refresh()}catch(r){if(a!==this._actionGen||!this.isConnected)return;let c=O(r,void 0,this._lang());this._actionError=c,x(c,{host:this,kind:"error"})}finally{a===this._actionGen&&(this._busyAction=null)}}async _resumeBalanced(e){let i=this._widget.hass;if(!i||this._busyAction!==null||!e.gateway_device_id)return;let n=e.max_common_airflow>0?e.max_common_airflow:100,t=Math.min(n,z),s=k(A,this._lang()),a=++this._actionGen;this._busyAction="resume",this._actionError=null;try{if(await U(i,"meltem_ventilation","set_airflow",{supply_airflow:t,extract_airflow:t},{device_id:e.gateway_device_id}),a!==this._actionGen||!this.isConnected)return;x(s.toast_resumed.replaceAll("{value}",String(t)),{host:this,kind:"info"}),this._widget.isSubscribed||this._widget.refresh()}catch(r){if(a!==this._actionGen||!this.isConnected)return;let c=O(r,void 0,this._lang());this._actionError=c,x(c,{host:this,kind:"error"})}finally{a===this._actionGen&&(this._busyAction=null)}}async _resumeSensorAuto(e){let i=this._widget.hass;if(!i||this._busyAction!==null||e.gateway_connected===!1)return;let n=e.max_common_airflow>0?e.max_common_airflow:100,t=Math.min(n,z),s=this._lang(),a=k(A,s),r=k(K,s),{sensorTargets:c,plainBalancedTargets:u}=H(e.units,t);if(c.length===0&&u.length===0){this._actionError=null,x(r.toast_sensor_already_active,{host:this,kind:"info"});return}let d=++this._actionGen;this._busyAction="sensor",this._actionError=null;let m=[],h=(p,f)=>{if(d!==this._actionGen||!this.isConnected)return;let w=O(f,void 0,this._lang()),$=m.length>0?r.error_partial_write.replaceAll("{unit}",p).replaceAll("{reason}",w).replaceAll("{updated_units}",m.join(", ")):w;this._actionError=$,x($,{host:this,kind:"error"}),m.length>0&&!this._widget.isSubscribed&&this._widget.refresh()};try{for(let f of c){try{await U(i,"select","select_option",{entity_id:f.entityId,option:f.option})}catch(w){h(f.unitName,w);return}m.push(f.unitName)}for(let f of u){try{await U(i,"meltem_ventilation","set_airflow",{supply_airflow:f.airflow,extract_airflow:f.airflow},{device_id:f.deviceId})}catch(w){h(f.unitName,w);return}m.push(f.unitName)}if(d!==this._actionGen||!this.isConnected)return;let p;c.length>0&&u.length>0?p=r.toast_sensor_mixed.replaceAll("{sensor_count}",String(c.length)).replaceAll("{plain_count}",String(u.length)).replaceAll("{value}",String(t)):c.length>0?p=c.length<e.units.length?r.toast_sensor_sent_partial.replaceAll("{count}",String(c.length)).replaceAll("{total}",String(e.units.length)):r.toast_sensor_sent:p=a.toast_resumed.replaceAll("{value}",String(t)),x(p,{host:this,kind:"info"}),this._widget.isSubscribed||this._widget.refresh()}finally{d===this._actionGen&&(this._busyAction=null)}}_renderIssue(e,i,n){let t=e.units.join(", "),s=t,a=e.kind==="capacity"&&typeof e.suggestedMax=="number"&&e.suggestedMax>=1;e.kind==="frost"?s=i.issue_frost.replaceAll("{units}",t):e.kind==="capacity"?s=a?i.issue_capacity.replaceAll("{units}",t).replaceAll("{max}",String(e.suggestedMax)):i.issue_capacity_impossible.replaceAll("{units}",t):e.kind==="offline"?s=i.issue_offline.replaceAll("{units}",t):e.kind==="device_missing"&&(s=i.issue_device_missing.replaceAll("{units}",t));let r=e.severity==="error"?"mdi:alert-circle-outline":e.severity==="warning"?"mdi:alert-outline":"mdi:information-outline";return v`
      <div class="mv-alert-row sev-${e.severity}">
        <ha-icon class="mv-alert-row-icon" icon=${r} aria-hidden="true"></ha-icon>
        <div class="mv-alert-row-text">
          <span class="mv-alert-row-title">${s}</span>
        </div>
        ${a?v`
                <button
                  type="button"
                  class="mv-btn-secondary mv-cv-issue-action"
                  ?disabled=${n}
                  @click=${()=>this._setAirflow(e.suggestedMax)}
                >
                  ${i.apply_max_btn.replaceAll("{max}",String(e.suggestedMax))}
                </button>
              `:g}
      </div>
    `}_renderUnitRow(e,i,n,t,s){let a=this._roles[e.key]??"neutral",r=e.frost_protection_active===!0,c=s||r||!e.device_id,u=Oe(e,t),d=u?.kind==="failed",m=u?.kind==="mismatch"||u?.kind==="unconfirmed",h=!e.available||d?"is-error":r||m?"is-warn":"";return v`
      <div class="mv-divider-item mv-cv-unit-row ${h}" data-unit-key=${e.key}>
        <div class="mv-cv-unit-meta">
          <div class="mv-cv-unit-title-row">
            <span class="mv-cv-unit-name">${e.name}</span>
            <span class="mv-cv-unit-cap">
              ${n.unit_max.replaceAll("{max}",String(e.max_airflow))} ${t.m3h_unit}
            </span>
            ${r?v`
                    <span class="mv-chip is-warn">
                      <ha-icon icon="mdi:snowflake-alert" aria-hidden="true"></ha-icon>
                      <span>${n.frost_badge}</span>
                    </span>
                  `:g}
            ${e.available?g:v`
                    <span class="mv-chip is-error">
                      <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
                      <span>${t.unavailable}</span>
                    </span>
                  `}
            ${u?v`
                    <span class="mv-cv-write-badge" data-write-kind=${u.kind}>
                      <span class="mv-chip is-${u.tone}">
                        <ha-icon icon=${u.icon} aria-hidden="true"></ha-icon>
                        <span>${u.label}</span>
                      </span>
                      ${u.detail?v`
                              <mv-tooltip
                                .text=${u.detail}
                                .label=${`${e.name}: ${u.label}`}
                              ></mv-tooltip>
                            `:g}
                    </span>
                  `:g}
          </div>

          <div class="mv-cv-unit-context">
            ${e.extract_air_temperature!==null?v`
                    <span class="mv-cv-ctx-item">
                      <ha-icon icon="mdi:thermometer" aria-hidden="true"></ha-icon>
                      <span>${L(e.extract_air_temperature,1,i,T(this._widget.hass,e.entities.extract_air_temperature))}</span>
                    </span>
                  `:g}
            ${e.humidity_extract_air!==null?v`
                    <span class="mv-cv-ctx-item">
                      <ha-icon icon="mdi:water-percent" aria-hidden="true"></ha-icon>
                      <span>${I(e.humidity_extract_air,0,i)}</span>
                    </span>
                  `:g}
            ${e.co2_extract_air!==null?v`
                    <span class="mv-cv-ctx-item">
                      <ha-icon icon="mdi:molecule-co2" aria-hidden="true"></ha-icon>
                      <span>${e.co2_extract_air}\u00a0ppm</span>
                    </span>
                  `:g}
            ${e.supply_air_flow!==null&&e.extract_air_flow!==null?v`
                    <span class="mv-cv-ctx-item">
                      <ha-icon icon="mdi:fan" aria-hidden="true"></ha-icon>
                      <span aria-hidden="true">
                        ${e.supply_air_flow} ↑ / ${e.extract_air_flow} ↓
                      </span>
                      <span class="mv-sr-only">
                        ${n.unit_live_flow_aria.replaceAll("{supply}",String(e.supply_air_flow)).replaceAll("{extract}",String(e.extract_air_flow))}
                      </span>
                    </span>
                  `:g}
          </div>
        </div>

        <div class="mv-segmented mv-cv-role-group" role="group" aria-label=${e.name}>
          <button
            type="button"
            class="mv-seg-btn mv-cv-role-btn role-supply ${a==="supply"?"is-active":""}"
            aria-pressed=${a==="supply"?"true":"false"}
            ?disabled=${c}
            @click=${()=>this._setUnitRole(e.key,"supply")}
          >
            <ha-icon icon="mdi:arrow-right-circle-outline" aria-hidden="true"></ha-icon>
            <span>${t.supply}</span>
          </button>
          <button
            type="button"
            class="mv-seg-btn mv-cv-role-btn role-neutral ${a==="neutral"?"is-active":""}"
            aria-pressed=${a==="neutral"?"true":"false"}
            ?disabled=${s}
            @click=${()=>this._setUnitRole(e.key,"neutral")}
          >
            <span>${n.role_neutral}</span>
          </button>
          <button
            type="button"
            class="mv-seg-btn mv-cv-role-btn role-extract ${a==="extract"?"is-active":""}"
            aria-pressed=${a==="extract"?"true":"false"}
            ?disabled=${c}
            @click=${()=>this._setUnitRole(e.key,"extract")}
          >
            <ha-icon icon="mdi:arrow-left-circle-outline" aria-hidden="true"></ha-icon>
            <span>${t.extract}</span>
          </button>
        </div>
      </div>
    `}_renderHeader(e,i,n,t,s){if(this._config.show_header===!1)return g;let a=ze(e,i,t,s);return v`
      <div class="mv-card-header">
        <span class="mv-card-title">
          <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
          <span>${t.title}</span>
        </span>
        <span class="mv-cv-header-right">
          ${e.outdoor_air_temperature!==null?v`
                  <span class="mv-chip">
                    <ha-icon icon="mdi:thermometer" aria-hidden="true"></ha-icon>
                    <span>
                      ${s.outdoor_temp_chip.replaceAll("{temp}",L(e.outdoor_air_temperature,1,n,T(this._widget.hass,e.units.find(r=>r.entities.outdoor_air_temperature)?.entities.outdoor_air_temperature)))}
                    </span>
                  </span>
                `:g}
          <span class="mv-chip ${a.tone==="neutral"?"":`is-${a.tone}`}">
            <ha-icon icon=${a.icon} aria-hidden="true"></ha-icon>
            <span>${a.label}</span>
          </span>
        </span>
      </div>
    `}_renderSystemAlerts(e,i,n){let t=e.gateway_connected===!1,s=i.issueUnits.length>0,a=!t&&!s,r=i.failedUnits.length>0?"error":"warning",c=r==="error"?"mdi:alert-circle-outline":"mdi:alert-outline",u=i.issueUnits.map(d=>d.write_status_detail?`${d.name} (${d.write_status_detail})`:d.name).join(", ");return v`
      <div
        class="mv-alert-stack ${a?"is-empty":""}"
        role="alert"
      >
        ${t?v`
                <div class="mv-alert-row sev-error mv-cv-gateway-offline">
                  <ha-icon
                    class="mv-alert-row-icon"
                    icon="mdi:lan-disconnect"
                    aria-hidden="true"
                  ></ha-icon>
                  <div class="mv-alert-row-text">
                    <span class="mv-alert-row-title">${n.issue_gateway_offline}</span>
                  </div>
                </div>
              `:g}
        ${s?v`
                <div class="mv-alert-row sev-${r} mv-cv-write-alert">
                  <ha-icon
                    class="mv-alert-row-icon"
                    icon=${c}
                    aria-hidden="true"
                  ></ha-icon>
                  <div class="mv-alert-row-text">
                    <span class="mv-alert-row-title">
                      ${n.issue_write_failed.replaceAll("{units}",u)}
                    </span>
                  </div>
                </div>
              `:g}
      </div>
    `}_renderActiveBanner(e,i,n,t){let s=e.active_cross_ventilation;return v`
      <div
        class="mv-cv-live-region ${s.active?"":"is-empty"}"
        role="status"
        aria-live="polite"
      >
        ${s.active?v`
                <div class="mv-cv-banner">
                  <div class="mv-cv-banner-info">
                    <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
                    <div class="mv-cv-banner-text">
                      <span class="mv-cv-banner-title-row">
                        <span class="mv-cv-banner-title">${t.cross_vent_active}</span>
                        ${i.activePending?v`
                                <span class="mv-chip is-info mv-cv-banner-pending">
                                  <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                                  <span>${n.active_banner_pending}</span>
                                </span>
                              `:g}
                      </span>
                      <span class="mv-cv-banner-flow">
                        ${t.cross_vent_flow.replaceAll("{supply_units}",s.supply_units.join(", ")).replaceAll("{supply_flow}",String(s.supply_flow)).replaceAll("{extract_units}",s.extract_units.join(", ")).replaceAll("{extract_flow}",String(s.extract_flow))}
                      </span>
                    </div>
                  </div>
                </div>
              `:g}
      </div>
    `}_renderSuggestions(e,i,n,t,s){return i.length===0?g:v`
      <div class="mv-cv-suggestions">
        <span class="mv-cv-section-label">${t.suggestions_label}</span>
        <div
          class="mv-cv-suggestions-row"
          role="group"
          aria-label=${t.suggestions_label}
        >
          ${i.map(a=>{let r=this._activeSuggestion===a.kind&&Pe(e.units,this._roles,a),c="mdi:weather-windy",u=t.suggestion_summer_cooling,d="";if(a.kind==="summer_cooling"){let m=T(this._widget.hass,e.units.find(f=>f.entities.extract_air_temperature)?.entities.extract_air_temperature??e.units.find(f=>f.entities.outdoor_air_temperature)?.entities.outdoor_air_temperature),h=a.warmestTemp!==void 0?L(a.warmestTemp,1,n,m):"",p=a.outdoorTemp!==void 0?L(a.outdoorTemp,1,n,m):"";d=t.suggestion_summer_detail.replaceAll("{warmest}",h).replaceAll("{outdoor}",p)}else c=a.peakCo2!==void 0?"mdi:molecule-co2":"mdi:water-percent",u=t.suggestion_air_quality,a.peakCo2!==void 0&&a.peakHumidity!==void 0?d=t.suggestion_air_quality_both.replaceAll("{co2}",String(a.peakCo2)).replaceAll("{humidity}",I(a.peakHumidity,0,n)):a.peakCo2!==void 0?d=t.suggestion_air_quality_co2.replaceAll("{co2}",String(a.peakCo2)):a.peakHumidity!==void 0&&(d=t.suggestion_air_quality_humidity.replaceAll("{humidity}",I(a.peakHumidity,0,n)));return v`
              <button
                type="button"
                class="mv-btn-secondary mv-cv-suggestion-btn ${r?"is-selected":""}"
                data-suggestion-kind=${a.kind}
                aria-pressed=${r?"true":"false"}
                ?disabled=${s}
                @click=${()=>this._applySuggestion(e.units,a)}
              >
                <ha-icon icon=${c} aria-hidden="true"></ha-icon>
                <span>${u}</span>
                ${d?v`<span class="mv-cv-suggestion-detail">${d}</span>`:g}
                <span class="mv-sr-only">${X(n)}${t.suggestion_draft_only}</span>
              </button>
            `})}
        </div>
      </div>
    `}_renderPresets(e,i,n){let t=Array.isArray(this._config.presets)?this._config.presets.filter(r=>!!(r&&typeof r.name=="string"&&r.name.trim())):[],s=this._favorites;if(t.length===0&&s.length===0)return g;let a=t.length>0&&s.length>0?i.presets_and_favorites_label:t.length>0?i.presets_label:i.favorites_label;return v`
      <div class="mv-cv-presets">
        <span class="mv-cv-section-label">${a}</span>
        <div class="mv-cv-presets-row" role="group" aria-label=${a}>
          ${t.map(r=>{let c=this._activePreset===r.name;return v`
              <button
                type="button"
                class="mv-btn-secondary mv-cv-preset-btn ${c?"is-selected":""}"
                aria-pressed=${c?"true":"false"}
                ?disabled=${n}
                @click=${()=>this._applyPreset(e.units,r)}
              >
                <ha-icon icon="mdi:bookmark-outline" aria-hidden="true"></ha-icon>
                <span>${r.name}</span>
              </button>
            `})}
          ${s.map(r=>{let c=this._activeFavoriteId===r.id;return v`
              <span
                class="mv-cv-fav-pill ${c?"is-selected":""}"
                data-favorite-id=${r.id}
              >
                <button
                  type="button"
                  class="mv-cv-fav-apply"
                  aria-pressed=${c?"true":"false"}
                  ?disabled=${n}
                  @click=${()=>this._applyFavorite(e.units,r)}
                >
                  <ha-icon
                    icon=${c?"mdi:star":"mdi:star-outline"}
                    aria-hidden="true"
                  ></ha-icon>
                  <span>${r.name}</span>
                </button>
                <button
                  type="button"
                  class="mv-cv-fav-delete"
                  aria-label=${i.favorite_delete_aria.replaceAll("{name}",r.name)}
                  ?disabled=${n}
                  @click=${()=>this._deleteFavorite(e,r)}
                >
                  <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
                </button>
              </span>
            `})}
        </div>
      </div>
    `}_renderControls(e,i,n,t,s,a){let r=Math.max(e,this._airflow),c=i!==null?i:this._airflow>e?e:null,u=c!==null&&this._airflow>c,d=this._balanceAirflow?t.airflow_label_balanced:t.airflow_label,m=c!==null?u?t.slider_limit_exceeded.replaceAll("{max}",String(c)):t.slider_limit_hint.replaceAll("{max}",String(c)):"";return v`
      <div class="mv-cv-controls">
        <div class="mv-cv-slider-head">
          <span class="mv-cv-section-label">${d}</span>
          <span class="mv-cv-slider-readout">
            ${c!==null?v`
                    <span
                      class="mv-chip is-compact mv-cv-limit-pill ${u?"is-warn is-exceeded":""}"
                    >
                      ${t.slider_limit_hint.replaceAll("{max}",String(c))}
                    </span>
                  `:g}
            <span class="mv-cv-slider-val">${this._airflow} ${s.m3h_unit}</span>
          </span>
        </div>

        <mv-airflow-slider
          .value=${G(this._airflow)}
          .min=${1}
          .max=${r}
          .softMax=${c}
          .tone=${"balanced"}
          .disabled=${a}
          .invalid=${u}
          .label=${d}
          .description=${m}
          .unitLabel=${s.m3h_unit}
          @airflow-preview=${h=>{this._setAirflow(h.detail.value)}}
          @airflow-commit=${h=>{this._setAirflow(h.detail.value)}}
        ></mv-airflow-slider>

        <div class="mv-cv-options-row">
          <span class="mv-cv-balance-wrap">
            <button
              type="button"
              role="switch"
              class="mv-cv-balance-btn ${this._balanceAirflow?"is-active":""}"
              aria-checked=${this._balanceAirflow?"true":"false"}
              ?disabled=${a}
              @click=${this._toggleBalance}
            >
              <span class="mv-cv-switch-track" aria-hidden="true">
                <span class="mv-cv-switch-thumb"></span>
              </span>
              <span>${t.balance_toggle}</span>
            </button>
            <mv-tooltip
              .text=${t.balance_tooltip}
              .label=${t.balance_tooltip_label}
            ></mv-tooltip>
          </span>

          <button
            type="button"
            class="mv-btn-secondary mv-cv-swap-btn"
            ?disabled=${a||!n}
            @click=${this._onSwapDirection}
          >
            <ha-icon icon="mdi:swap-horizontal" aria-hidden="true"></ha-icon>
            <span>${t.swap_direction}</span>
          </button>
        </div>
      </div>
    `}_renderPreview(e,i,n,t,s,a){let r=i.supplyAssignments.length>0&&i.extractAssignments.length>0,c=this._favorites.length>=C,u=(d,m,h,p,f)=>(f?t.preview_pill_overloaded_aria:t.preview_pill_aria).replaceAll("{unit}",d).replaceAll("{role}",m).replaceAll("{flow}",String(h)).replaceAll("{max}",String(p));return v`
      <div class="mv-cv-preview" role="region" aria-label=${t.preview_heading}>
        <div class="mv-cv-preview-head">
          <span class="mv-cv-section-label">${t.preview_heading}</span>
          ${r?v`
                  <span class="mv-chip ${i.balanced?"is-ok":"is-info"}">
                    ${i.balanced?t.preview_balanced.replaceAll("{total}",String(i.totalSupply)):t.preview_unbalanced.replaceAll("{supply}",String(i.totalSupply)).replaceAll("{extract}",String(i.totalExtract))}
                  </span>
                `:g}
        </div>

        ${r?v`
                <div class="mv-cv-preview-flow">
                  <span class="mv-cv-flow-group" role="group" aria-label=${s.supply}>
                    ${i.supplyAssignments.map(d=>v`
                        <span
                          class="mv-chip mv-cv-flow-pill is-supply ${d.exceedsMax?"is-overloaded":""}"
                        >
                          <span aria-hidden="true">${d.unit.name} ${d.flow} ↑</span>
                          <span class="mv-sr-only">
                            ${u(d.unit.name,s.supply,d.flow,d.unit.max_airflow,d.exceedsMax)}
                          </span>
                        </span>
                      `)}
                  </span>
                  <span class="mv-cv-extract-flow">
                    <ha-icon
                      class="mv-cv-preview-arrow"
                      icon="mdi:arrow-right"
                      aria-hidden="true"
                    ></ha-icon>
                    <span class="mv-cv-flow-group" role="group" aria-label=${s.extract}>
                      ${i.extractAssignments.map(d=>v`
                          <span
                            class="mv-chip mv-cv-flow-pill is-extract ${d.exceedsMax?"is-overloaded":""}"
                          >
                            <span aria-hidden="true">${d.unit.name} ${d.flow} ↓</span>
                            <span class="mv-sr-only">
                              ${u(d.unit.name,s.extract,d.flow,d.unit.max_airflow,d.exceedsMax)}
                            </span>
                          </span>
                        `)}
                    </span>
                  </span>
                </div>
                <div class="mv-cv-preview-footer">
                  ${n.length>0?v`
                          <span class="mv-cv-neutral-note">
                            ${t.neutral_unbalanced_note.replaceAll("{units}",n.join(", "))}
                          </span>
                        `:g}
                  ${c?v`
                          <span class="mv-cv-save-limit">
                            ${t.favorite_limit_reached.replaceAll("{max}",String(C))}
                          </span>
                        `:v`
                          <button
                            type="button"
                            class="mv-btn-secondary mv-cv-save-trigger"
                            aria-expanded=${this._saveOpen?"true":"false"}
                            ?disabled=${a}
                            @click=${()=>this._saveOpen?this._cancelSaveFavorite():this._openSaveFavorite(e)}
                          >
                            <ha-icon icon="mdi:star-plus-outline" aria-hidden="true"></ha-icon>
                            <span>${t.favorite_save_btn}</span>
                          </button>
                        `}
                </div>
              `:v`<span class="mv-cv-preview-empty">${t.preview_empty}</span>`}
      </div>
    `}_renderSaveBar(e,i,n,t,s){return!this._saveOpen||!i||this._favorites.length>=C?g:v`
      <div
        class="mv-cv-save-bar"
        role="group"
        aria-label=${n.favorite_save_btn}
        @keydown=${a=>{a.key==="Escape"&&(a.stopPropagation(),this._cancelSaveFavorite())}}
      >
        <input
          type="text"
          class="mv-cv-save-input"
          maxlength=${M}
          .value=${G(this._saveName)}
          aria-label=${n.favorite_name_label}
          placeholder=${n.favorite_name_placeholder}
          ?disabled=${s}
          @input=${a=>{this._saveName=a.target.value}}
          @keydown=${a=>{a.key==="Enter"&&(a.preventDefault(),this._confirmSaveFavorite(e))}}
        />
        <div class="mv-cv-save-actions">
          <button
            type="button"
            class="mv-btn-tonal mv-cv-save-confirm"
            ?disabled=${s||!this._saveName.trim()}
            @click=${()=>this._confirmSaveFavorite(e)}
          >
            ${n.favorite_save_confirm}
          </button>
          <button
            type="button"
            class="mv-btn-secondary mv-cv-save-cancel"
            ?disabled=${s}
            @click=${this._cancelSaveFavorite}
          >
            ${t.cancel}
          </button>
        </div>
      </div>
    `}_renderFooter(e,i,n,t,s,a){let r=e.active_cross_ventilation.active,c=this._busyAction==="start",u=this._busyAction==="resume",d=this._busyAction==="sensor",m=Ce(e),h=m&&ke(e),p=a||e.gateway_connected===!1||!$e(e),f=c?r?t.updating:t.starting:r?t.update_btn:t.start_btn,w=r?h?"mv-btn-secondary":"mv-btn-primary":"mv-btn-secondary",$=r?h?"mv-btn-primary":"mv-btn-tonal":"mv-btn-secondary",y=v`
      <button
        type="button"
        class="${w} mv-cv-resume-btn"
        aria-busy=${u?"true":"false"}
        ?disabled=${a||!e.gateway_device_id||e.gateway_connected===!1}
        @click=${()=>{this._resumeBalanced(e)}}
      >
        <ha-icon
          icon=${u?"mdi:progress-clock":"mdi:scale-balance"}
          aria-hidden="true"
        ></ha-icon>
        <span>
          ${u?t.resuming:t.resume_balanced_btn.replaceAll("{value}",String(n))}
        </span>
      </button>
    `,b=m?v`
          <button
            type="button"
            class="${$} mv-cv-sensor-btn"
            aria-busy=${d?"true":"false"}
            ?disabled=${p}
            @click=${()=>{this._resumeSensorAuto(e)}}
          >
            <ha-icon
              icon=${d?"mdi:progress-clock":"mdi:fan-auto"}
              aria-hidden="true"
            ></ha-icon>
            <span>${d?t.resuming_sensor:s.cross_vent_return_sensor}</span>
          </button>
        `:g;return v`
      <div class="mv-cv-footer-actions">
        <button
          type="button"
          class="${r?"mv-btn-tonal":"mv-btn-primary"} mv-cv-start-btn"
          aria-busy=${c?"true":"false"}
          ?disabled=${a||!i.canStart||e.gateway_connected===!1}
          @click=${()=>{this._startCrossVentilation(i)}}
        >
          <ha-icon
            icon=${c?"mdi:progress-clock":"mdi:play-circle-outline"}
            aria-hidden="true"
          ></ha-icon>
          <span>${f}</span>
        </button>

        <div class="mv-cv-footer-returns">
          ${h?v`${y}${b}`:v`${b}${y}`}
        </div>
      </div>
    `}render(){let e=this._lang(),i=k(K,e),n=k(A,e);if(this._widget.error&&!this._widget.data)return v`
        <ha-card class="is-chrome-state">
          ${ve(this._widget.error,i.retry,this._widget.retry)}
        </ha-card>
      `;let t=this._widget.data;if(!t)return v`
        <ha-card class="is-chrome-state">
          ${_e([20,52,52,36],i.loading)}
        </ha-card>
      `;if(!t.found||t.units.length<2)return v`
        <ha-card class="is-chrome-state">
          ${fe(t.found?n.need_two_units:i.no_units,"mdi:swap-horizontal-bold")}
        </ha-card>
      `;let s=Q(t.units,this._roles,this._airflow,this._balanceAirflow,i.m3h_unit),a=De(t,s),r=Ne(t.units,t.active_cross_ventilation),c=Math.max(1,...t.units.length>0?t.units.map(b=>b.max_airflow):[100]),u=s.maxFeasibleAirflow>0&&s.maxFeasibleAirflow<c?s.maxFeasibleAirflow:null,d=t.max_common_airflow>0?t.max_common_airflow:100,m=Math.min(d,z),h=t.units.filter(b=>(this._roles[b.key]??"neutral")==="neutral"&&b.supply_air_flow!==null&&b.extract_air_flow!==null&&b.supply_air_flow!==b.extract_air_flow).map(b=>b.name),p=s.supplyAssignments.length>0||s.extractAssignments.length>0,f=s.supplyAssignments.length>0&&s.extractAssignments.length>0,w=s.issues.filter(b=>b.kind!=="need_both"),$=Re(t),y=this._busyAction!==null;return v`
      <ha-card class="tone-${a}">
        ${this._renderHeader(t,s,e,n,i)}

        <div class="mv-stack">
          ${pe(this._widget.error,i.retry,this._widget.retry)}
          ${this._renderSystemAlerts(t,r,n)}
          ${this._renderActiveBanner(t,r,n,i)}

          <div
            class="mv-cv-live-region ${this._actionError?"":"is-empty"}"
            role="alert"
          >
            ${this._actionError?v`
                    <div class="mv-error-box">
                      <span class="mv-error-msg">
                        <ha-icon icon="mdi:alert-circle-outline" aria-hidden="true"></ha-icon>
                        <span>${this._actionError}</span>
                      </span>
                      <button
                        type="button"
                        class="mv-retry-btn"
                        @click=${()=>this._dismissActionError()}
                      >
                        ${i.close}
                      </button>
                    </div>
                  `:g}
          </div>

          ${this._renderSuggestions(t,$,e,n,y)}
          ${this._renderPresets(t,n,y)}

          <div class="mv-cv-workspace">
            <div class="mv-cv-units-col">
              <div class="mv-divider-list">
                ${t.units.map(b=>this._renderUnitRow(b,e,n,i,y))}
              </div>
            </div>

            <div class="mv-cv-console-col">
              ${this._renderControls(c,u,p,n,i,y)}
              ${this._renderPreview(t,s,h,n,i,y)}
              ${this._renderSaveBar(t,f,n,i,y)}

              <div
                class="mv-alert-stack ${w.length===0?"is-empty":""}"
                role="status"
                aria-live="polite"
              >
                ${w.map(b=>this._renderIssue(b,n,y))}
              </div>

              ${this._renderFooter(t,s,m,n,i,y)}
            </div>
          </div>
        </div>
      </ha-card>
    `}};export{Ge as MeltemCrossVentilationCard};
