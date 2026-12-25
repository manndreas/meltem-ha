// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import"./chunk-BJMCR5XJ.js";import{a as x}from"./chunk-ZSWON2UR.js";import{a as K}from"./chunk-NUE7ZYWY.js";import"./chunk-2DLPC774.js";import{$ as Y,A as _e,D as ge,F as he,G as D,H as be,I as ye,J as j,L as w,R,S as T,T as xe,V as we,W as Ce,Y as Se,Z as ke,_ as z,b as ae,c as f,f as g,h as se,j as oe,k as le,l as ce,m as de,n as ue,p as me,t as pe,u as ve,v as fe,w as G,x as N}from"./chunk-43IJ6ZF4.js";import"./chunk-LABZDZA5.js";import{f as te,g as I,i as O,k as E,n as ie,o as re,q as ne}from"./chunk-SZ5I3RFR.js";var k={en:{title:"Cross-ventilation studio",status_ready:"Ready",status_idle:"Select rooms",status_blocked:"Check setup",need_two_units:"Cross-ventilation requires at least two configured Meltem ventilation units.",suggestions_label:"Suggestions",suggestion_summer_cooling:"Cool warmest rooms",suggestion_summer_detail:"{warmest} vs. {outdoor}",suggestion_air_quality:"Purge stale air",suggestion_air_quality_co2:"{co2} ppm",suggestion_air_quality_humidity:"{humidity}",suggestion_air_quality_both:"{co2} ppm \xB7 {humidity}",suggestion_draft_only:"fills draft only",presets_label:"Scene presets",presets_and_favorites_label:"Presets & favorites",favorites_label:"Saved favorites",favorite_save_btn:"Save favorite",favorite_limit_reached:"Max {max} favorites",favorite_name_label:"Favorite name",favorite_name_placeholder:"e.g. Summer night",favorite_save_confirm:"Save",favorite_delete_aria:"Delete favorite {name}",toast_favorite_saved:"Favorite \u201C{name}\u201D saved",toast_favorite_deleted:"Favorite \u201C{name}\u201D removed",toast_favorite_storage_error:"Could not save favorite in browser storage",toast_favorite_missing_units:"Favorite \u201C{name}\u201D: {count} saved unit(s) no longer available",role_neutral:"Unchanged",unit_max:"max {max}",unit_live_flow_aria:"Supply {supply} m\xB3/h, Extract {extract} m\xB3/h",slider_limit_hint:"max {max} m\xB3/h",slider_limit_exceeded:"Target exceeds maximum feasible setting of {max} m\xB3/h.",frost_badge:"Frost protection",airflow_label:"Target airflow per unit",airflow_label_balanced:"Base airflow (auto-balanced)",balance_toggle:"Auto-balance total flow",balance_tooltip:"Distributes total supply and extract volume equally across uneven group sizes (e.g. 2 supply units vs. 1 extract unit).",balance_tooltip_label:"About auto-balance total flow",swap_direction:"Swap direction",preview_heading:"Distribution preview",preview_empty:"Assign at least one supply unit and one extract unit to preview airflow distribution.",preview_balanced:"Total {total} m\xB3/h \xB7 Balanced",preview_unbalanced:"Supply {supply} / Extract {extract} m\xB3/h \xB7 Unbalanced",preview_pill_aria:"{unit}: {role} {flow} m\xB3/h",preview_pill_overloaded_aria:"{unit}: {role} {flow} m\xB3/h, exceeds max {max} m\xB3/h",neutral_unbalanced_note:"Unchanged units ({units}) keep their current unbalanced flow.",issue_gateway_offline:"Meltem gateway is disconnected \u2014 cross-ventilation commands cannot be sent right now.",issue_write_failed:"Last command not confirmed: {units}.",issue_frost:"Frost protection active on {units} \u2014 one-sided airflow is locked by the unit.",issue_capacity:"{units} would exceed maximum airflow. Maximum feasible setting: {max} m\xB3/h.",issue_capacity_impossible:"{units} would exceed maximum airflow with this group ratio.",issue_offline:"Currently unavailable: {units} \u2014 commands may be rejected.",issue_device_missing:"Device registry entry missing for {units}.",apply_max_btn:"Use {max} m\xB3/h",start_btn:"Start cross-ventilation",starting:"Starting cross-ventilation\u2026",update_btn:"Update cross-ventilation",updating:"Updating cross-ventilation\u2026",resume_balanced_btn:"All balanced ({value} m\xB3/h)",resuming:"Restoring balanced mode\u2026",resuming_sensor:"Switching to sensor control\u2026",active_banner_pending:"Confirming via Modbus\u2026",toast_started:"Cross-ventilation sent ({supply} \u2191 / {extract} \u2193 m\xB3/h)",toast_resumed:"Balanced ventilation ({value} m\xB3/h) sent"},de:{title:"Querl\xFCftungs-Studio",status_ready:"Bereit",status_idle:"R\xE4ume w\xE4hlen",status_blocked:"Auswahl pr\xFCfen",need_two_units:"F\xFCr Querl\xFCftung werden mindestens zwei konfigurierte Meltem-L\xFCftungsger\xE4te ben\xF6tigt.",suggestions_label:"Vorschl\xE4ge",suggestion_summer_cooling:"W\xE4rmste R\xE4ume k\xFChlen",suggestion_summer_detail:"{warmest} (au\xDFen {outdoor})",suggestion_air_quality:"Verbrauchte Luft abf\xFChren",suggestion_air_quality_co2:"{co2}\xA0ppm",suggestion_air_quality_humidity:"{humidity}",suggestion_air_quality_both:"{co2}\xA0ppm \xB7 {humidity}",suggestion_draft_only:"f\xFCllt nur den Entwurf",presets_label:"Szenen-Presets",presets_and_favorites_label:"Presets & Favoriten",favorites_label:"Gespeicherte Favoriten",favorite_save_btn:"Als Favorit speichern",favorite_limit_reached:"Max.\xA0{max} Favoriten",favorite_name_label:"Favoritenname",favorite_name_placeholder:"z.\xA0B. Sommernacht",favorite_save_confirm:"Speichern",favorite_delete_aria:"Favorit {name} l\xF6schen",toast_favorite_saved:"Favorit \u201E{name}\u201C gespeichert",toast_favorite_deleted:"Favorit \u201E{name}\u201C entfernt",toast_favorite_storage_error:"Favorit konnte im Browser nicht gespeichert werden",toast_favorite_missing_units:"Favorit \u201E{name}\u201C: {count} gespeicherte(s) Ger\xE4t(e) nicht mehr vorhanden",role_neutral:"Unver\xE4ndert",unit_max:"max.\xA0{max}",unit_live_flow_aria:"Zuluft {supply}\xA0m\xB3/h, Abluft {extract}\xA0m\xB3/h",slider_limit_hint:"max.\xA0{max}\xA0m\xB3/h",slider_limit_exceeded:"Zielwert \xFCberschreitet das maximal m\xF6gliche Limit von {max}\xA0m\xB3/h.",frost_badge:"Frostschutz",airflow_label:"Ziel-Volumenstrom pro Ger\xE4t",airflow_label_balanced:"Basis-Volumenstrom (ausgeglichen)",balance_toggle:"Gesamtvolumen automatisch ausgleichen",balance_tooltip:"Verteilt Gesamt-Zuluft und Gesamt-Abluft gleichm\xE4\xDFig auf ungleich gro\xDFe Gruppen (z.\xA0B. 2\xD7 Zuluft gegen 1\xD7 Abluft).",balance_tooltip_label:"Info zu Gesamtvolumen automatisch ausgleichen",swap_direction:"Richtung umkehren",preview_heading:"Verteilungsvorschau",preview_empty:"Weise mindestens ein Zuluft- und ein Abluft-Ger\xE4t zu, um die Verteilung zu berechnen.",preview_balanced:"Gesamt {total}\xA0m\xB3/h \xB7 Ausgeglichen",preview_unbalanced:"Zuluft {supply} / Abluft {extract}\xA0m\xB3/h \xB7 Unbalanciert",preview_pill_aria:"{unit}: {role} {flow}\xA0m\xB3/h",preview_pill_overloaded_aria:"{unit}: {role} {flow}\xA0m\xB3/h, \xFCberschreitet max.\xA0{max}\xA0m\xB3/h",neutral_unbalanced_note:"Unver\xE4nderte Ger\xE4te ({units}) behalten ihren aktuellen unbalancierten Luftstrom.",issue_gateway_offline:"Meltem-Gateway ist getrennt \u2013 Querl\xFCftungsbefehle k\xF6nnen derzeit nicht gesendet werden.",issue_write_failed:"Letzter Befehl nicht best\xE4tigt: {units}.",issue_frost:"Frostschutz aktiv bei {units} \u2013 einseitiger Betrieb ist vom Ger\xE4t gesperrt.",issue_capacity:"Maximaler Volumenstrom \xFCberschritten ({units}). Maximal m\xF6glich: {max}\xA0m\xB3/h.",issue_capacity_impossible:"Maximaler Volumenstrom \xFCberschritten ({units}) bei diesem Gruppenverh\xE4ltnis.",issue_offline:"Derzeit nicht erreichbar: {units} \u2013 Befehle k\xF6nnen abgelehnt werden.",issue_device_missing:"Ger\xE4te-Registrierung fehlt f\xFCr {units}.",apply_max_btn:"{max}\xA0m\xB3/h \xFCbernehmen",start_btn:"Querl\xFCftung starten",starting:"Querl\xFCftung wird gestartet\u2026",update_btn:"Querl\xFCftung aktualisieren",updating:"Querl\xFCftung wird aktualisiert\u2026",resume_balanced_btn:"Alle ausgeglichen ({value}\xA0m\xB3/h)",resuming:"Ausgeglichener Betrieb wird hergestellt\u2026",resuming_sensor:"Sensorregelung wird aktiviert\u2026",active_banner_pending:"Warte auf Modbus-Best\xE4tigung\u2026",toast_started:"Querl\xFCftung gesendet ({supply} \u2191 / {extract} \u2193\xA0m\xB3/h)",toast_resumed:"Ausgeglichene L\xFCftung ({value}\xA0m\xB3/h) gesendet"}};var U=30,y=5,M=40,Qe=22.5,Xe=8,Ze=1.5,Je=.5,Me=900,Fe=65,et="meltem_cross_vent_favorites_v1:";function A(l){if(typeof l=="string"){let a=l.trim();return a?[a]:[]}if(Array.isArray(l))return l.filter(a=>typeof a=="string").map(a=>a.trim()).filter(a=>a.length>0)}function Le(l){if(!l||typeof l!="object"||Array.isArray(l))throw new Error("Invalid configuration");let a=l,e={};if(typeof a.type=="string"&&a.type.trim()&&(e.type=a.type.trim()),typeof a.show_header=="boolean"&&(e.show_header=a.show_header),typeof a.default_airflow=="number"&&Number.isFinite(a.default_airflow)&&(e.default_airflow=Math.min(100,Math.max(1,Math.round(a.default_airflow)))),typeof a.default_balance_airflow=="boolean"&&(e.default_balance_airflow=a.default_balance_airflow),typeof a.language=="string"&&a.language.trim()&&(e.language=a.language.trim()),Array.isArray(a.presets)){let t=[];for(let r of a.presets){if(!r||typeof r!="object"||Array.isArray(r))continue;let i=r;if(typeof i.name!="string"||!i.name.trim())continue;let s={name:i.name.trim()},n=A(i.supply_units);n!==void 0&&(s.supply_units=n);let o=A(i.extract_units);o!==void 0&&(s.extract_units=o),typeof i.airflow=="number"&&Number.isFinite(i.airflow)&&(s.airflow=Math.min(100,Math.max(1,Math.round(i.airflow)))),typeof i.balance_airflow=="boolean"&&(s.balance_airflow=i.balance_airflow),t.push(s)}e.presets=t}return e}function B(l,a){let e=a.length;if(e===0)return[];let t=Math.max(0,Math.floor(l)),r=Math.floor(t/e),i=t-r*e,s=Array(e).fill(r),n=a.map((o,c)=>({cap:o,index:c})).sort((o,c)=>c.cap!==o.cap?c.cap-o.cap:o.index-c.index);for(let o=0;o<i;o+=1)s[n[o].index]+=1;return s}function tt(l,a,e){if(l.length===0||a.length===0)return 0;if(!e)return Math.max(0,Math.min(...l,...a));let t=Math.max(l.length,a.length),r=n=>{if(n<1)return!1;let o=t*n,c=B(o,l),u=B(o,a);return c.every((d,p)=>d>=1&&d<=l[p])&&u.every((d,p)=>d>=1&&d<=a[p])},i=0,s=Math.max(...l,...a);for(;i<s;){let n=Math.ceil((i+s)/2);r(n)?i=n:s=n-1}return i}function Q(l,a){if(typeof a!="string")return!1;let e=a.trim();if(!e)return!1;if(l.device_id&&l.device_id===e)return!0;let t=e.toLowerCase();return l.key.toLowerCase()===t||l.name.toLowerCase()===t}function it(l){let a={};for(let e of l){let t=e.supply_air_flow,r=e.extract_air_flow;t!==null&&r!==null&&t>0&&r===0?a[e.key]="supply":t!==null&&r!==null&&r>0&&t===0?a[e.key]="extract":a[e.key]="neutral"}return a}function Ue(l,a){let e=it(l),t=l.filter(d=>e[d.key]==="supply"),r=l.filter(d=>e[d.key]==="extract"),i=t.length,s=r.length,n=a.supply_flow>0?a.supply_flow:t.reduce((d,p)=>d+(p.supply_air_flow??0),0),o=a.extract_flow>0?a.extract_flow:r.reduce((d,p)=>d+(p.extract_air_flow??0),0),c=!0,u=U;if(i>0&&s>0){if(c=n===o,c){let d=Math.max(i,s);u=Math.round(Math.max(n,o)/d)}else u=Math.round((n+o)/(i+s));u=Math.min(100,Math.max(1,u))}else if(n>0||o>0){let d=Math.max(1,i+s);u=Math.min(100,Math.max(1,Math.round((n+o)/d)))}return{roles:e,airflow:u,balanceAirflow:c}}function X(l,a){let e={},t=A(a.supply_units)??[],r=A(a.extract_units)??[];for(let i of l)t.some(s=>Q(i,s))?e[i.key]="supply":r.some(s=>Q(i,s))?e[i.key]="extract":e[i.key]="neutral";return e}function Pe(l,a){let e=[...A(a.supply_units)??[],...A(a.extract_units)??[]],t=0;for(let r of e)l.some(i=>Q(i,r))||(t+=1);return t}function Ee(l){let a={};for(let[e,t]of Object.entries(l))a[e]=t==="supply"?"extract":t==="extract"?"supply":"neutral";return a}function V(l){return typeof l=="number"&&Number.isFinite(l)}function Te(l){return l.available&&l.frost_protection_active!==!0&&!!l.device_id}function Ve(l){return V(l.co2_extract_air)&&l.co2_extract_air>=Me||V(l.humidity_extract_air)&&l.humidity_extract_air>=Fe}function Ae(l,a){return`${[...l].sort().join(",")}->${[...a].sort().join(",")}`}function Ie(l){if(l.gateway_connected===!1)return[];let a=l.units.filter(Te);if(a.length<2)return[];let e=[],t=new Set,r=l.outdoor_air_temperature;if(V(r)&&r>=Xe){let n=a.filter(o=>V(o.extract_air_temperature)&&o.extract_air_temperature>r);if(n.length>=2){let o=[...n].sort((d,p)=>d.extract_air_temperature-p.extract_air_temperature),c=o[0].extract_air_temperature,u=o[o.length-1].extract_air_temperature;if(u>=Qe&&u-r>=Ze&&u-c>=Je){let d=(c+u)/2,p=o.filter(v=>v.extract_air_temperature<=d).map(v=>v.key),_=o.filter(v=>v.extract_air_temperature>d).map(v=>v.key);p.length>0&&_.length>0&&(t.add(Ae(p,_)),e.push({kind:"summer_cooling",supplyKeys:p,extractKeys:_,warmestTemp:u,outdoorTemp:r}))}}}let i=a.filter(Ve),s=a.filter(n=>!Ve(n));if(i.length>0&&s.length>0){let n=s.filter(p=>V(p.co2_extract_air)||V(p.humidity_extract_air)),c=(n.length>0?n:s).map(p=>p.key),u=i.map(p=>p.key),d=Ae(c,u);if(!t.has(d)){let p=i.map(v=>v.co2_extract_air).filter(v=>V(v)&&v>=Me),_=i.map(v=>v.humidity_extract_air).filter(v=>V(v)&&v>=Fe);e.push({kind:"air_quality",supplyKeys:c,extractKeys:u,peakCo2:p.length>0?Math.max(...p):void 0,peakHumidity:_.length>0?Math.max(..._):void 0})}}return e}function Z(l,a){let e=new Set(a.supplyKeys),t=new Set(a.extractKeys),r={};for(let i of l)Te(i)?e.has(i.key)?r[i.key]="supply":t.has(i.key)?r[i.key]="extract":r[i.key]="neutral":r[i.key]="neutral";return r}function Oe(l,a,e){let t=Z(l,e);return l.every(r=>(a[r.key]??"neutral")===t[r.key])}function H(l){let a=l?.trim()||"default";return`${et}${a}`}function Ne(){try{if(typeof globalThis<"u"&&"localStorage"in globalThis)return globalThis.localStorage}catch{}return null}function rt(l){if(!Array.isArray(l))return[];let a=[],e=new Set;for(let t of l){if(!t||typeof t!="object"||Array.isArray(t))continue;let r=t,i=typeof r.id=="string"?r.id.trim():"",s=typeof r.name=="string"?r.name.trim().slice(0,M):"",n=A(r.supply_units)??[],o=A(r.extract_units)??[];if(!i||e.has(i)||!s||n.length===0||o.length===0)continue;let c=typeof r.airflow=="number"&&Number.isFinite(r.airflow)?r.airflow:U,u=Math.min(100,Math.max(1,Math.round(c))),d=typeof r.balance_airflow=="boolean"?r.balance_airflow:!0;if(e.add(i),a.push({id:i,name:s,supply_units:n,extract_units:o,airflow:u,balance_airflow:d}),a.length>=y)break}return a}function P(l,a){let e=a===void 0?Ne():a;if(!e)return[];try{let t=e.getItem(H(l));return t?rt(JSON.parse(t)):[]}catch{return[]}}function J(l,a,e){let t=e===void 0?Ne():e;if(!t)return!1;try{return t.setItem(H(l),JSON.stringify(a.slice(0,y))),!0}catch{return!1}}function De(l,a){let e=l.trim().slice(0,M);if(!e)return"";let t=new Set(a.map(r=>r.name.trim().toLowerCase()));if(!t.has(e.toLowerCase()))return e;for(let r=2;r<=y+2;r+=1){let i=` (${r})`,s=Math.max(1,M-i.length),n=`${e.slice(0,s).trimEnd()}${i}`;if(!t.has(n.toLowerCase()))return n}return e}function ze(l,a,e,t,r,i){if(i.length>=y)return null;let s=De(l,i);if(!s)return null;let n=a.filter(h=>e[h.key]==="supply").map(h=>h.key),o=a.filter(h=>e[h.key]==="extract").map(h=>h.key);if(n.length===0||o.length===0)return null;let c=new Set(i.map(h=>h.id)),u=`fav_${Date.now().toString(36)}`,d=u,p=1;for(;c.has(d);)d=`${u}_${p}`,p+=1;let _=Number.isFinite(t)?Math.min(100,Math.max(1,Math.round(t))):U,v={id:d,name:s,supply_units:n,extract_units:o,airflow:_,balance_airflow:r};return{favorite:v,next:[...i,v]}}function Be(l,a){return l.filter(e=>e.id!==a)}function He(l,a,e=[]){let t=l.filter(o=>a[o.key]==="supply").map(o=>o.name),r=l.filter(o=>a[o.key]==="extract").map(o=>o.name);if(t.length===0||r.length===0)return"";let i=o=>o.length===1?o[0]:`${o[0]} +${o.length-1}`,s=`${i(t)} \u2192 ${i(r)}`,n=s.length<=M?s:`${s.slice(0,M-1).trimEnd()}\u2026`;return De(n,e)}function $e(l,a){let e=l.filter(r=>r.frost_protection_active===!0).map(r=>r.name);e.length>0&&a.push({kind:"frost",blocking:!0,severity:"warning",units:e});let t=l.filter(r=>!r.device_id).map(r=>r.name);t.length>0&&a.push({kind:"device_missing",blocking:!0,severity:"error",units:t})}function Re(l,a){let e=l.filter(t=>!t.available).map(t=>t.name);e.length>0&&a.push({kind:"offline",blocking:!1,severity:"warning",units:e})}function ee(l,a,e,t,r="m\xB3/h"){let i=l.filter(m=>a[m.key]==="supply"),s=l.filter(m=>a[m.key]==="extract"),n=[...i,...s],o=Number.isFinite(e)?Math.max(1,Math.round(e)):1,c=[];if(i.length===0||s.length===0)return c.push({kind:"need_both",blocking:!0,severity:"info",units:[]}),$e(n,c),Re(n,c),{supplyAssignments:i.map(m=>({unit:m,flow:o,exceedsMax:o>m.max_airflow})),extractAssignments:s.map(m=>({unit:m,flow:o,exceedsMax:o>m.max_airflow})),totalSupply:i.length*o,totalExtract:s.length*o,balanced:!1,maxFeasibleAirflow:0,issues:c,canStart:!1};let u=i.map(m=>m.max_airflow),d=s.map(m=>m.max_airflow),p,_;if(t){let m=Math.max(i.length,s.length)*o;p=B(m,u),_=B(m,d)}else p=i.map(()=>o),_=s.map(()=>o);let v=i.map((m,S)=>({unit:m,flow:p[S],exceedsMax:p[S]>m.max_airflow})),h=s.map((m,S)=>({unit:m,flow:_[S],exceedsMax:_[S]>m.max_airflow}));$e(n,c);let F=tt(u,d,t),L=[...v,...h].filter(m=>m.exceedsMax).map(m=>`${m.unit.name} (${m.flow}/${m.unit.max_airflow} ${r})`);L.length>0&&c.push({kind:"capacity",blocking:!0,severity:"error",units:L,suggestedMax:F}),Re(n,c);let C=p.reduce((m,S)=>m+S,0),$=_.reduce((m,S)=>m+S,0),b=c.some(m=>m.blocking);return{supplyAssignments:v,extractAssignments:h,totalSupply:C,totalExtract:$,balanced:C===$&&C>0,maxFeasibleAirflow:F,issues:c,canStart:!b}}function We(l,a){let e=ge(l.write_status,l.write_status_detail,a,{levelSource:l.level_source});return!e||e.status==="confirmed"?null:{kind:e.status,label:e.label,tone:e.tone,icon:e.icon,detail:e.detail}}function qe(l,a){let e=c=>c.write_status==="pending"||c.level_source==="pending",t=l.some(e),r=new Set([...a.supply_units,...a.extract_units]),s=(a.active?l.filter(c=>r.has(c.name)||c.supply_air_flow!==null&&c.extract_air_flow!==null&&(c.supply_air_flow>0&&c.extract_air_flow===0||c.extract_air_flow>0&&c.supply_air_flow===0)):[]).some(e),n=l.filter(c=>c.write_status==="failed"),o=l.filter(c=>c.write_status==="mismatch"||c.write_status==="unconfirmed");return{hasPending:t,activePending:s,failedUnits:n,warningUnits:o,issueUnits:[...n,...o]}}function Ke(l,a){return l.gateway_connected===!1||a.issues.some(e=>e.kind==="device_missing")||l.units.some(e=>e.write_status==="failed")?"red":a.issues.some(e=>e.kind==="capacity"||e.kind==="frost"||e.kind==="offline")||l.units.some(e=>_e(e.write_status)&&e.write_status!=="failed")?"amber":l.active_cross_ventilation.active?"blue":"green"}function Ge(l,a,e,t){return l.gateway_connected===!1?{label:t.gateway_offline,tone:"error",icon:"mdi:lan-disconnect"}:l.active_cross_ventilation.active?{label:t.active,tone:"info",icon:"mdi:swap-horizontal-bold"}:a.issues.some(r=>r.blocking&&r.kind!=="need_both")?{label:e.status_blocked,tone:"warn",icon:"mdi:alert-outline"}:a.canStart?{label:e.status_ready,tone:"ok",icon:"mdi:check-circle-outline"}:{label:e.status_idle,tone:"neutral",icon:"mdi:tune-variant"}}var W=class{constructor(a,e){this._loadedEntryId=null;this.favorites=[];this.saveOpen=!1;this.saveName="";this._onStorage=a=>{if(!this._loadedEntryId)return;let e=H(this._loadedEntryId);if(a.key!==null&&a.key!==e)return;let t=P(this._loadedEntryId);this.favorites=t,this._cb.onSyncFavorites(t),this._host.requestUpdate()};this._host=a,this._cb=e,a.addController(this)}hostConnected(){typeof window<"u"&&window.addEventListener("storage",this._onStorage);let a=this._cb.getEntryId();a!==void 0&&this._loadScope(a)}hostDisconnected(){typeof window<"u"&&window.removeEventListener("storage",this._onStorage),this._loadedEntryId=null,this.saveOpen=!1,this.saveName=""}syncForEntry(a){(a?.trim()||"default")!==this._loadedEntryId&&(this._loadScope(a),this.saveOpen=!1,this.saveName="",this._host.requestUpdate())}closeSave(){this.saveOpen&&(this.saveOpen=!1,this._host.requestUpdate())}setSaveName(a){this.saveName=a,this._host.requestUpdate()}openSave(a,e){let t=P(a.entry_id);if(this.favorites=t,t.length>=y){this._host.requestUpdate();return}this.saveName=He(a.units,e,t),this.saveOpen=!0,this._host.requestUpdate(),this._host.updateComplete.then(()=>{if(!this._host.isConnected)return;let r=this._host.shadowRoot?.querySelector(".mv-cv-save-input");r?.focus(),r?.select()})}cancelSave(){this.saveOpen=!1,this.saveName="",this._host.requestUpdate(),R(this._host,[".mv-cv-save-trigger",".mv-cv-start-btn",".mv-cv-resume-btn"])}confirmSave(a,e,t,r){let i=w(k,this._cb.getLang()),s=P(a.entry_id),n=ze(this.saveName,a.units,e,t,r,s);if(!n){this.favorites=s,s.length>=y&&(this.saveOpen=!1,this.saveName="",this._focusFavoriteOr([".mv-cv-fav-apply",".mv-cv-start-btn"])),this._host.requestUpdate();return}if(!J(a.entry_id,n.next)){x(i.toast_favorite_storage_error,{host:this._host,kind:"error"});return}this.favorites=n.next,this.saveOpen=!1,this.saveName="",this._cb.onSaved(n.favorite.id),this._host.requestUpdate(),x(i.toast_favorite_saved.replaceAll("{name}",n.favorite.name),{host:this._host,kind:"info"}),n.next.length<y?R(this._host,[".mv-cv-save-trigger",".mv-cv-start-btn"]):this._focusFavoriteOr([".mv-cv-fav-apply",".mv-cv-start-btn"],n.favorite.id)}deleteFavorite(a,e){let t=w(k,this._cb.getLang()),r=P(a.entry_id),i=r.findIndex(o=>o.id===e.id),s=Be(r,e.id);if(!J(a.entry_id,s)){x(t.toast_favorite_storage_error,{host:this._host,kind:"error"});return}this.favorites=s,this._cb.onDeleted(e.id),this._host.requestUpdate(),x(t.toast_favorite_deleted.replaceAll("{name}",e.name),{host:this._host,kind:"info"});let n=s.length>0?s[Math.min(Math.max(0,i),s.length-1)]?.id??null:null;this._focusFavoriteOr([".mv-cv-preset-btn",".mv-cv-save-trigger",".mv-cv-start-btn",".mv-cv-resume-btn"],n)}_loadScope(a){let e=a?.trim()||"default";this._loadedEntryId=e,this.favorites=P(a),this._cb.onSyncFavorites(this.favorites)}_focusFavoriteOr(a,e){if(!e){R(this._host,a);return}this._host.updateComplete.then(()=>{if(!this._host.isConnected)return;let i=Array.from(this._host.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")??[]).find(s=>s.dataset.favoriteId===e)?.querySelector(".mv-cv-fav-apply");if(i&&!i.disabled){i.focus();return}R(this._host,a)})}};var je=ae`
  .mv-cv-header-right {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  /* Keep status live regions mounted for screen readers while occupying 0px when empty. */
  .mv-cv-live-region.is-empty {
    height: 0;
    overflow: hidden;
    margin-block-end: calc(-1 * var(--mv-stack-gap, 12px));
    pointer-events: none;
  }

  .mv-divider-list {
    display: flex;
    flex-direction: column;
    margin: 0;
    padding: 0;
  }

  .mv-divider-item {
    padding: 10px 0;
    border-top: 1px solid var(--mv-divider, rgba(127, 127, 127, 0.24));
    background: transparent;
    transition: background-color 0.15s ease;
  }

  .mv-divider-item:first-child {
    border-top: none;
    padding-top: 4px;
  }

  .mv-divider-item.is-warn {
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 9%, transparent);
    padding-inline: 8px;
    margin-inline: -8px;
    border-radius: var(--mv-radius-s, 6px);
  }

  .mv-divider-item.is-error {
    background: color-mix(in srgb, var(--error-color, #e53935) 9%, transparent);
    padding-inline: 8px;
    margin-inline: -8px;
    border-radius: var(--mv-radius-s, 6px);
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
    .mv-divider-item,
    .mv-cv-balance-btn,
    .mv-cv-switch-track,
    .mv-cv-switch-thumb,
    .mv-cv-fav-pill,
    .mv-cv-fav-apply,
    .mv-cv-fav-delete {
      transition: none;
    }
  }
`;var q=ne("meltem-cross-ventilation-card"),Ye=class extends se{constructor(){super();this._userDirty=!1;this._actionGen=0;this._config={},this._roles={},this._airflow=U,this._balanceAirflow=!0,this._activeSource=null,this._busyAction=null,this._actionError=null,this._widget=new fe(this,{subscribeType:"meltem_ventilation/subscribe_cross_ventilation",fallbackType:"meltem_ventilation/cross_ventilation",getParams:()=>({language:j(this._widget.hass,this._config.language)}),getWatchKey:()=>this._watchKey(),onData:e=>this._onPayload(e)}),this._favs=new W(this,{getEntryId:()=>this._widget.data?.found?this._widget.data.entry_id:void 0,getLang:()=>this._lang(),onSyncFavorites:e=>{let t=this._activeSource;t?.kind==="favorite"&&!e.some(r=>r.id===t.id)&&(this._activeSource=null)},onSaved:e=>{this._activeSource={kind:"favorite",id:e}},onDeleted:e=>{this._activeSource?.kind==="favorite"&&this._activeSource.id===e&&(this._activeSource=null)}})}static{this.styles=[oe,ce,le,de,me,ue,pe,je]}static{this.properties={_config:{state:!0},_roles:{state:!0},_airflow:{state:!0},_balanceAirflow:{state:!0},_activeSource:{state:!0},_busyAction:{state:!0},_actionError:{state:!0}}}static getStubConfig(){return q.stubConfig()}static getConfigForm(){return q.configForm?.()??{}}setConfig(e){let t=Le(e);this._config=t;let r=this._airflow,i=this._balanceAirflow,s=this._loadedUnitMaxAirflow(),n=t.default_airflow??U;this._airflow=s!==null?Math.min(s,n):n,this._balanceAirflow=t.default_balance_airflow??!0;let o=t.presets??[],c=this._activeSource;c?.kind==="preset"&&!o.some(u=>u.name===c.name)&&(this._activeSource=null),(this._airflow!==r||this._balanceAirflow!==i)&&(this._activeSource?.kind==="favorite"||this._activeSource?.kind==="suggestion")&&(this._activeSource=null),this._widget.resetForConfig(!1)}set hass(e){this._widget.setHass(e)}get hass(){return this._widget.hass??void 0}getCardSize(){return ie(q)}getGridOptions(){return re(q)}disconnectedCallback(){super.disconnectedCallback(),this._actionGen+=1,this._busyAction=null}_loadedUnitMaxAirflow(){let e=this._widget.data;return!e?.found||e.units.length===0?null:Math.max(1,...e.units.map(t=>t.max_airflow))}_watchKey(){let e=this._widget.data;return e?.found?he(this._widget.hass?.states,[...Object.values(e.gateway_entities??{}),...e.units.flatMap(t=>[t.operation_mode_entity_id,...Object.values(t.entities??{})])]):""}_lang(){return j(this._widget.hass,this._config.language,this._widget.data?.language)}_onPayload(e){if(!e.found||(this._favs.syncForEntry(e.entry_id),this._userDirty))return;let t=e.units.length>0?Math.max(1,...e.units.map(r=>r.max_airflow)):100;if(e.active_cross_ventilation.active){let r=Ue(e.units,e.active_cross_ventilation);this._roles=r.roles,this._airflow=Math.min(t,r.airflow),this._balanceAirflow=r.balanceAirflow}else this._airflow>t&&(this._airflow=t)}_mutateDraft(e){this._userDirty=!0,e.roles!==void 0&&(this._roles=e.roles),e.airflow!==void 0&&(this._airflow=e.airflow),e.balanceAirflow!==void 0&&(this._balanceAirflow=e.balanceAirflow),this._activeSource=e.source??null,e.closeSave&&this._favs.closeSave(),this._actionError=null}_setUnitRole(e,t){let r={...this._roles,[e]:t},i=Object.values(r);this._mutateDraft({roles:r,closeSave:!i.includes("supply")||!i.includes("extract")})}_applyPreset(e,t){this._mutateDraft({roles:X(e,t),airflow:typeof t.airflow=="number"&&Number.isFinite(t.airflow)?Math.min(100,Math.max(1,Math.round(t.airflow))):void 0,balanceAirflow:typeof t.balance_airflow=="boolean"?t.balance_airflow:void 0,source:{kind:"preset",name:t.name},closeSave:!0})}_applyFavorite(e,t){this._mutateDraft({roles:X(e,t),airflow:Math.min(100,Math.max(1,Math.round(t.airflow))),balanceAirflow:t.balance_airflow,source:{kind:"favorite",id:t.id},closeSave:!0});let r=Pe(e,t);if(r>0){let i=w(k,this._lang());x(i.toast_favorite_missing_units.replaceAll("{name}",t.name).replaceAll("{count}",String(r)),{host:this,kind:"warning"})}}_applySuggestion(e,t){let r=Z(e,t),i=ee(e,r,this._airflow,this._balanceAirflow);this._mutateDraft({roles:r,airflow:i.maxFeasibleAirflow>0&&this._airflow>i.maxFeasibleAirflow?i.maxFeasibleAirflow:void 0,source:{kind:"suggestion",kindName:t.kind},closeSave:!0})}_dismissActionError(){this._actionError=null,R(this,[".mv-cv-start-btn",".mv-cv-resume-btn",".mv-cv-sensor-btn",".mv-cv-role-btn"])}_onSwapDirection(){this._mutateDraft({roles:Ee(this._roles)})}_setAirflow(e){this._mutateDraft({airflow:Math.max(1,Math.round(e))})}_toggleBalance(){this._mutateDraft({balanceAirflow:!this._balanceAirflow})}async _runAction(e,t){let r=this._widget.hass;if(!r||this._busyAction!==null)return;let i=++this._actionGen,s=()=>i===this._actionGen&&this.isConnected;this._busyAction=e,this._actionError=null;try{let n=await t(r,s);if(!s()||n===null)return;x(n,{host:this,kind:"info"}),this._widget.isSubscribed||this._widget.refresh()}catch(n){if(!s())return;let o=ve(n,void 0,this._lang());this._actionError=o,x(o,{host:this,kind:"error"})}finally{i===this._actionGen&&(this._busyAction=null)}}async _startCrossVentilation(e){if(!e.canStart)return;let t=e.supplyAssignments.map(s=>s.unit.device_id).filter(s=>!!s),r=e.extractAssignments.map(s=>s.unit.device_id).filter(s=>!!s);if(t.length===0||r.length===0)return;let i=w(k,this._lang());await this._runAction("start",async s=>(await T(s,"meltem_ventilation","set_cross_ventilation",{supply_devices:t,extract_devices:r,airflow:this._airflow,balance_airflow:this._balanceAirflow}),i.toast_started.replaceAll("{supply}",String(e.totalSupply)).replaceAll("{extract}",String(e.totalExtract))))}async _resumeBalanced(e){if(!e.gateway_device_id)return;let t=e.max_common_airflow>0?e.max_common_airflow:100,r=Math.min(t,N),i=w(k,this._lang());await this._runAction("resume",async s=>(await T(s,"meltem_ventilation","set_airflow",{supply_airflow:r,extract_airflow:r},{device_id:e.gateway_device_id}),i.toast_resumed.replaceAll("{value}",String(r))))}async _resumeSensorAuto(e){if(!this._widget.hass||this._busyAction!==null||e.gateway_connected===!1)return;let t=e.max_common_airflow>0?e.max_common_airflow:100,r=Math.min(t,N),i=this._lang(),s=w(k,i),n=w(G,i),{sensorTargets:o,plainBalancedTargets:c}=be(e.units,r);if(o.length===0&&c.length===0){this._actionError=null,x(n.toast_sensor_already_active,{host:this,kind:"info"});return}await this._runAction("sensor",async(u,d)=>{let p=[...o.map(v=>({unitName:v.unitName,run:()=>T(u,"select","select_option",{entity_id:v.entityId,option:v.option})})),...c.map(v=>({unitName:v.unitName,run:()=>T(u,"meltem_ventilation","set_airflow",{supply_airflow:v.airflow,extract_airflow:v.airflow},{device_id:v.deviceId})}))],_=await ye(p,i,d);return _.aborted?null:_.ok?o.length>0&&c.length>0?n.toast_sensor_mixed.replaceAll("{sensor_count}",String(o.length)).replaceAll("{plain_count}",String(c.length)).replaceAll("{value}",String(r)):o.length>0?o.length<e.units.length?n.toast_sensor_sent_partial.replaceAll("{count}",String(o.length)).replaceAll("{total}",String(e.units.length)):n.toast_sensor_sent:s.toast_resumed.replaceAll("{value}",String(r)):(_.errorMessage&&(this._actionError=_.errorMessage,x(_.errorMessage,{host:this,kind:"error"})),_.updated.length>0&&!this._widget.isSubscribed&&this._widget.refresh(),null)})}_renderIssue(e,t,r){let i=e.units.join(", "),s=i,n=e.kind==="capacity"&&typeof e.suggestedMax=="number"&&e.suggestedMax>=1;return e.kind==="frost"?s=t.issue_frost.replaceAll("{units}",i):e.kind==="capacity"?s=n?t.issue_capacity.replaceAll("{units}",i).replaceAll("{max}",String(e.suggestedMax)):t.issue_capacity_impossible.replaceAll("{units}",i):e.kind==="offline"?s=t.issue_offline.replaceAll("{units}",i):e.kind==="device_missing"&&(s=t.issue_device_missing.replaceAll("{units}",i)),z({severity:e.severity,title:s,action:n?f`
            <button
              type="button"
              class="mv-btn-secondary mv-cv-issue-action"
              ?disabled=${r}
              @click=${()=>this._setAirflow(e.suggestedMax)}
            >
              ${t.apply_max_btn.replaceAll("{max}",String(e.suggestedMax))}
            </button>
          `:g})}_renderUnitRow(e,t,r,i,s){let n=this._roles[e.key]??"neutral",o=e.frost_protection_active===!0,c=s||o||!e.device_id,u=We(e,i),d=u?.kind==="failed",p=u?.kind==="mismatch"||u?.kind==="unconfirmed",_=!e.available||d?"is-error":o||p?"is-warn":"";return f`
      <div class="mv-divider-item mv-cv-unit-row ${_}" data-unit-key=${e.key}>
        <div class="mv-cv-unit-meta">
          <div class="mv-cv-unit-title-row">
            <span class="mv-cv-unit-name">${e.name}</span>
            <span class="mv-cv-unit-cap">
              ${r.unit_max.replaceAll("{max}",String(e.max_airflow))} ${i.m3h_unit}
            </span>
            ${o?f`
                    <span class="mv-chip is-warn">
                      <ha-icon icon="mdi:snowflake-alert" aria-hidden="true"></ha-icon>
                      <span>${r.frost_badge}</span>
                    </span>
                  `:g}
            ${e.available?g:f`
                    <span class="mv-chip is-error">
                      <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
                      <span>${i.unavailable}</span>
                    </span>
                  `}
            ${u?f`
                    <span class="mv-cv-write-badge" data-write-kind=${u.kind}>
                      <span class="mv-chip${xe(u.tone)}">
                        <ha-icon icon=${u.icon} aria-hidden="true"></ha-icon>
                        <span>${u.label}</span>
                      </span>
                      ${u.detail?f`
                              <mv-tooltip
                                .text=${u.detail}
                                .label=${`${e.name}: ${u.label}`}
                              ></mv-tooltip>
                            `:g}
                    </span>
                  `:g}
          </div>

          <div class="mv-cv-unit-context">
            ${e.extract_air_temperature!==null?f`
                    <span class="mv-cv-ctx-item">
                      <ha-icon icon="mdi:thermometer" aria-hidden="true"></ha-icon>
                      <span>${E(e.extract_air_temperature,1,t,O(this._widget.hass,e.entities.extract_air_temperature))}</span>
                    </span>
                  `:g}
            ${e.humidity_extract_air!==null?f`
                    <span class="mv-cv-ctx-item">
                      <ha-icon icon="mdi:water-percent" aria-hidden="true"></ha-icon>
                      <span>${I(e.humidity_extract_air,0,t)}</span>
                    </span>
                  `:g}
            ${e.co2_extract_air!==null?f`
                    <span class="mv-cv-ctx-item">
                      <ha-icon icon="mdi:molecule-co2" aria-hidden="true"></ha-icon>
                      <span>${e.co2_extract_air}\u00a0ppm</span>
                    </span>
                  `:g}
            ${e.supply_air_flow!==null&&e.extract_air_flow!==null?f`
                    <span class="mv-cv-ctx-item">
                      <ha-icon icon="mdi:fan" aria-hidden="true"></ha-icon>
                      <span aria-hidden="true">
                        ${e.supply_air_flow} ↑ / ${e.extract_air_flow} ↓
                      </span>
                      <span class="mv-sr-only">
                        ${r.unit_live_flow_aria.replaceAll("{supply}",String(e.supply_air_flow)).replaceAll("{extract}",String(e.extract_air_flow))}
                      </span>
                    </span>
                  `:g}
          </div>
        </div>

        <div class="mv-segmented mv-cv-role-group" role="group" aria-label=${e.name}>
          <button
            type="button"
            class="mv-seg-btn mv-cv-role-btn role-supply ${n==="supply"?"is-active":""}"
            aria-pressed=${n==="supply"?"true":"false"}
            ?disabled=${c}
            @click=${()=>this._setUnitRole(e.key,"supply")}
          >
            <ha-icon icon="mdi:arrow-right-circle-outline" aria-hidden="true"></ha-icon>
            <span>${i.supply}</span>
          </button>
          <button
            type="button"
            class="mv-seg-btn mv-cv-role-btn role-neutral ${n==="neutral"?"is-active":""}"
            aria-pressed=${n==="neutral"?"true":"false"}
            ?disabled=${s}
            @click=${()=>this._setUnitRole(e.key,"neutral")}
          >
            <span>${r.role_neutral}</span>
          </button>
          <button
            type="button"
            class="mv-seg-btn mv-cv-role-btn role-extract ${n==="extract"?"is-active":""}"
            aria-pressed=${n==="extract"?"true":"false"}
            ?disabled=${c}
            @click=${()=>this._setUnitRole(e.key,"extract")}
          >
            <ha-icon icon="mdi:arrow-left-circle-outline" aria-hidden="true"></ha-icon>
            <span>${i.extract}</span>
          </button>
        </div>
      </div>
    `}_renderHeader(e,t,r,i,s){if(this._config.show_header===!1)return g;let n=Ge(e,t,i,s);return ke({icon:"mdi:swap-horizontal-bold",title:i.title,trailing:f`
        <span class="mv-cv-header-right">
          ${e.outdoor_air_temperature!==null?Y(this,{icon:"mdi:thermometer",label:s.outdoor_temp_chip.replaceAll("{temp}",E(e.outdoor_air_temperature,1,r,O(this._widget.hass,e.units.find(o=>o.entities.outdoor_air_temperature)?.entities.outdoor_air_temperature)))}):g}
          ${Y(this,{icon:n.icon,label:n.label,tone:n.tone})}
        </span>
      `})}_renderSystemAlerts(e,t,r){let i=e.gateway_connected===!1,s=t.issueUnits.length>0,n=!i&&!s,o=t.failedUnits.length>0?"error":"warning",c=t.issueUnits.map(u=>u.write_status_detail?`${u.name} (${u.write_status_detail})`:u.name).join(", ");return f`
      <div
        class="mv-alert-stack ${n?"is-empty":""}"
        role="alert"
      >
        ${i?z({severity:"error",icon:"mdi:lan-disconnect",title:r.issue_gateway_offline,extraClass:"mv-cv-gateway-offline"}):g}
        ${s?z({severity:o,title:r.issue_write_failed.replaceAll("{units}",c),extraClass:"mv-cv-write-alert"}):g}
      </div>
    `}_renderActiveBanner(e,t,r,i){let s=e.active_cross_ventilation;return f`
      <div
        class="mv-cv-live-region ${s.active?"":"is-empty"}"
        role="status"
        aria-live="polite"
      >
        ${s.active?f`
                <div class="mv-cv-banner">
                  <div class="mv-cv-banner-info">
                    <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
                    <div class="mv-cv-banner-text">
                      <span class="mv-cv-banner-title-row">
                        <span class="mv-cv-banner-title">${i.cross_vent_active}</span>
                        ${t.activePending?f`
                                <span class="mv-chip is-info mv-cv-banner-pending">
                                  <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                                  <span>${r.active_banner_pending}</span>
                                </span>
                              `:g}
                      </span>
                      <span class="mv-cv-banner-flow">
                        ${i.cross_vent_flow.replaceAll("{supply_units}",s.supply_units.join(", ")).replaceAll("{supply_flow}",String(s.supply_flow)).replaceAll("{extract_units}",s.extract_units.join(", ")).replaceAll("{extract_flow}",String(s.extract_flow))}
                      </span>
                    </div>
                  </div>
                </div>
              `:g}
      </div>
    `}_renderSuggestions(e,t,r,i,s){return t.length===0?g:f`
      <div class="mv-cv-suggestions">
        <span class="mv-cv-section-label">${i.suggestions_label}</span>
        <div
          class="mv-cv-suggestions-row"
          role="group"
          aria-label=${i.suggestions_label}
        >
          ${t.map(n=>{let o=this._activeSource?.kind==="suggestion"&&this._activeSource.kindName===n.kind&&Oe(e.units,this._roles,n),c="mdi:weather-windy",u=i.suggestion_summer_cooling,d="";if(n.kind==="summer_cooling"){let p=O(this._widget.hass,e.units.find(h=>h.entities.extract_air_temperature)?.entities.extract_air_temperature??e.units.find(h=>h.entities.outdoor_air_temperature)?.entities.outdoor_air_temperature),_=n.warmestTemp!==void 0?E(n.warmestTemp,1,r,p):"",v=n.outdoorTemp!==void 0?E(n.outdoorTemp,1,r,p):"";d=i.suggestion_summer_detail.replaceAll("{warmest}",_).replaceAll("{outdoor}",v)}else c=n.peakCo2!==void 0?"mdi:molecule-co2":"mdi:water-percent",u=i.suggestion_air_quality,n.peakCo2!==void 0&&n.peakHumidity!==void 0?d=i.suggestion_air_quality_both.replaceAll("{co2}",String(n.peakCo2)).replaceAll("{humidity}",I(n.peakHumidity,0,r)):n.peakCo2!==void 0?d=i.suggestion_air_quality_co2.replaceAll("{co2}",String(n.peakCo2)):n.peakHumidity!==void 0&&(d=i.suggestion_air_quality_humidity.replaceAll("{humidity}",I(n.peakHumidity,0,r)));return f`
              <button
                type="button"
                class="mv-btn-secondary mv-cv-suggestion-btn ${o?"is-selected":""}"
                data-suggestion-kind=${n.kind}
                aria-pressed=${o?"true":"false"}
                ?disabled=${s}
                @click=${()=>this._applySuggestion(e.units,n)}
              >
                <ha-icon icon=${c} aria-hidden="true"></ha-icon>
                <span>${u}</span>
                ${d?f`<span class="mv-cv-suggestion-detail">${d}</span>`:g}
                <span class="mv-sr-only">${te(r)}${i.suggestion_draft_only}</span>
              </button>
            `})}
        </div>
      </div>
    `}_renderPresets(e,t,r){let i=this._config.presets??[],s=this._favs.favorites;if(i.length===0&&s.length===0)return g;let n=i.length>0&&s.length>0?t.presets_and_favorites_label:i.length>0?t.presets_label:t.favorites_label;return f`
      <div class="mv-cv-presets">
        <span class="mv-cv-section-label">${n}</span>
        <div class="mv-cv-presets-row" role="group" aria-label=${n}>
          ${i.map(o=>{let c=this._activeSource?.kind==="preset"&&this._activeSource.name===o.name;return f`
              <button
                type="button"
                class="mv-btn-secondary mv-cv-preset-btn ${c?"is-selected":""}"
                aria-pressed=${c?"true":"false"}
                ?disabled=${r}
                @click=${()=>this._applyPreset(e.units,o)}
              >
                <ha-icon icon="mdi:bookmark-outline" aria-hidden="true"></ha-icon>
                <span>${o.name}</span>
              </button>
            `})}
          ${s.map(o=>{let c=this._activeSource?.kind==="favorite"&&this._activeSource.id===o.id;return f`
              <span
                class="mv-cv-fav-pill ${c?"is-selected":""}"
                data-favorite-id=${o.id}
              >
                <button
                  type="button"
                  class="mv-cv-fav-apply"
                  aria-pressed=${c?"true":"false"}
                  ?disabled=${r}
                  @click=${()=>this._applyFavorite(e.units,o)}
                >
                  <ha-icon
                    icon=${c?"mdi:star":"mdi:star-outline"}
                    aria-hidden="true"
                  ></ha-icon>
                  <span>${o.name}</span>
                </button>
                <button
                  type="button"
                  class="mv-cv-fav-delete"
                  aria-label=${t.favorite_delete_aria.replaceAll("{name}",o.name)}
                  ?disabled=${r}
                  @click=${()=>this._favs.deleteFavorite(e,o)}
                >
                  <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
                </button>
              </span>
            `})}
        </div>
      </div>
    `}_renderControls(e,t,r,i,s,n){let o=Math.max(e,this._airflow),c=t!==null?t:this._airflow>e?e:null,u=c!==null&&this._airflow>c,d=this._balanceAirflow?i.airflow_label_balanced:i.airflow_label,p=c!==null?u?i.slider_limit_exceeded.replaceAll("{max}",String(c)):i.slider_limit_hint.replaceAll("{max}",String(c)):"";return f`
      <div class="mv-cv-controls">
        <div class="mv-cv-slider-head">
          <span class="mv-cv-section-label">${d}</span>
          <span class="mv-cv-slider-readout">
            ${c!==null?f`
                    <span
                      class="mv-chip is-compact mv-cv-limit-pill ${u?"is-warn is-exceeded":""}"
                    >
                      ${i.slider_limit_hint.replaceAll("{max}",String(c))}
                    </span>
                  `:g}
            <span class="mv-cv-slider-val">${this._airflow} ${s.m3h_unit}</span>
          </span>
        </div>

        <mv-airflow-slider
          .value=${K(this._airflow)}
          .min=${1}
          .max=${o}
          .softMax=${c}
          .tone=${"balanced"}
          .disabled=${n}
          .invalid=${u}
          .label=${d}
          .description=${p}
          .unitLabel=${s.m3h_unit}
          @airflow-preview=${_=>{this._setAirflow(_.detail.value)}}
          @airflow-commit=${_=>{this._setAirflow(_.detail.value)}}
        ></mv-airflow-slider>

        <div class="mv-cv-options-row">
          <span class="mv-cv-balance-wrap">
            <button
              type="button"
              role="switch"
              class="mv-cv-balance-btn ${this._balanceAirflow?"is-active":""}"
              aria-checked=${this._balanceAirflow?"true":"false"}
              ?disabled=${n}
              @click=${this._toggleBalance}
            >
              <span class="mv-cv-switch-track" aria-hidden="true">
                <span class="mv-cv-switch-thumb"></span>
              </span>
              <span>${i.balance_toggle}</span>
            </button>
            <mv-tooltip
              .text=${i.balance_tooltip}
              .label=${i.balance_tooltip_label}
            ></mv-tooltip>
          </span>

          <button
            type="button"
            class="mv-btn-secondary mv-cv-swap-btn"
            ?disabled=${n||!r}
            @click=${this._onSwapDirection}
          >
            <ha-icon icon="mdi:swap-horizontal" aria-hidden="true"></ha-icon>
            <span>${i.swap_direction}</span>
          </button>
        </div>
      </div>
    `}_renderPreview(e,t,r,i,s,n){let o=t.supplyAssignments.length>0&&t.extractAssignments.length>0,c=this._favs.favorites.length>=y,u=(d,p,_,v,h)=>(h?i.preview_pill_overloaded_aria:i.preview_pill_aria).replaceAll("{unit}",d).replaceAll("{role}",p).replaceAll("{flow}",String(_)).replaceAll("{max}",String(v));return f`
      <div class="mv-cv-preview" role="region" aria-label=${i.preview_heading}>
        <div class="mv-cv-preview-head">
          <span class="mv-cv-section-label">${i.preview_heading}</span>
          ${o?f`
                  <span class="mv-chip ${t.balanced?"is-ok":"is-info"}">
                    ${t.balanced?i.preview_balanced.replaceAll("{total}",String(t.totalSupply)):i.preview_unbalanced.replaceAll("{supply}",String(t.totalSupply)).replaceAll("{extract}",String(t.totalExtract))}
                  </span>
                `:g}
        </div>

        ${o?f`
                <div class="mv-cv-preview-flow">
                  <span class="mv-cv-flow-group" role="group" aria-label=${s.supply}>
                    ${t.supplyAssignments.map(d=>f`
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
                      ${t.extractAssignments.map(d=>f`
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
                  ${r.length>0?f`
                          <span class="mv-cv-neutral-note">
                            ${i.neutral_unbalanced_note.replaceAll("{units}",r.join(", "))}
                          </span>
                        `:g}
                  ${c?f`
                          <span class="mv-cv-save-limit">
                            ${i.favorite_limit_reached.replaceAll("{max}",String(y))}
                          </span>
                        `:f`
                          <button
                            type="button"
                            class="mv-btn-secondary mv-cv-save-trigger"
                            aria-expanded=${this._favs.saveOpen?"true":"false"}
                            ?disabled=${n}
                            @click=${()=>this._favs.saveOpen?this._favs.cancelSave():this._favs.openSave(e,this._roles)}
                          >
                            <ha-icon icon="mdi:star-plus-outline" aria-hidden="true"></ha-icon>
                            <span>${i.favorite_save_btn}</span>
                          </button>
                        `}
                </div>
              `:f`<span class="mv-cv-preview-empty">${i.preview_empty}</span>`}
      </div>
    `}_renderSaveBar(e,t,r,i,s){return!this._favs.saveOpen||!t||this._favs.favorites.length>=y?g:f`
      <div
        class="mv-cv-save-bar"
        role="group"
        aria-label=${r.favorite_save_btn}
        @keydown=${n=>{n.key==="Escape"&&(n.stopPropagation(),this._favs.cancelSave())}}
      >
        <input
          type="text"
          class="mv-cv-save-input"
          maxlength=${M}
          .value=${K(this._favs.saveName)}
          aria-label=${r.favorite_name_label}
          placeholder=${r.favorite_name_placeholder}
          ?disabled=${s}
          @input=${n=>{this._favs.setSaveName(n.target.value)}}
          @keydown=${n=>{n.key==="Enter"&&(n.preventDefault(),this._favs.confirmSave(e,this._roles,this._airflow,this._balanceAirflow))}}
        />
        <div class="mv-cv-save-actions">
          <button
            type="button"
            class="mv-btn-tonal mv-cv-save-confirm"
            ?disabled=${s||!this._favs.saveName.trim()}
            @click=${()=>this._favs.confirmSave(e,this._roles,this._airflow,this._balanceAirflow)}
          >
            ${r.favorite_save_confirm}
          </button>
          <button
            type="button"
            class="mv-btn-secondary mv-cv-save-cancel"
            ?disabled=${s}
            @click=${()=>this._favs.cancelSave()}
          >
            ${i.cancel}
          </button>
        </div>
      </div>
    `}_renderFooter(e,t,r,i,s,n){let o=e.active_cross_ventilation.active,c=this._busyAction==="start",u=this._busyAction==="resume",d=this._busyAction==="sensor",p=e.units.some(b=>D(b)),_=p&&e.units.every(b=>D(b)),v=n||e.gateway_connected===!1||!e.units.some(b=>b.available&&D(b)),h=c?o?i.updating:i.starting:o?i.update_btn:i.start_btn,F=o?_?"mv-btn-secondary":"mv-btn-primary":"mv-btn-secondary",L=o?_?"mv-btn-primary":"mv-btn-tonal":"mv-btn-secondary",C=f`
      <button
        type="button"
        class="${F} mv-cv-resume-btn"
        aria-busy=${u?"true":"false"}
        ?disabled=${n||!e.gateway_device_id||e.gateway_connected===!1}
        @click=${()=>{this._resumeBalanced(e)}}
      >
        <ha-icon
          icon=${u?"mdi:progress-clock":"mdi:scale-balance"}
          aria-hidden="true"
        ></ha-icon>
        <span>
          ${u?i.resuming:i.resume_balanced_btn.replaceAll("{value}",String(r))}
        </span>
      </button>
    `,$=p?f`
          <button
            type="button"
            class="${L} mv-cv-sensor-btn"
            aria-busy=${d?"true":"false"}
            ?disabled=${v}
            @click=${()=>{this._resumeSensorAuto(e)}}
          >
            <ha-icon
              icon=${d?"mdi:progress-clock":"mdi:fan-auto"}
              aria-hidden="true"
            ></ha-icon>
            <span>${d?i.resuming_sensor:s.cross_vent_return_sensor}</span>
          </button>
        `:g;return f`
      <div class="mv-cv-footer-actions">
        <button
          type="button"
          class="${o?"mv-btn-tonal":"mv-btn-primary"} mv-cv-start-btn"
          aria-busy=${c?"true":"false"}
          ?disabled=${n||!t.canStart||e.gateway_connected===!1}
          @click=${()=>{this._startCrossVentilation(t)}}
        >
          <ha-icon
            icon=${c?"mdi:progress-clock":"mdi:play-circle-outline"}
            aria-hidden="true"
          ></ha-icon>
          <span>${h}</span>
        </button>

        <div class="mv-cv-footer-returns">
          ${_?f`${C}${$}`:f`${$}${C}`}
        </div>
      </div>
    `}render(){let e=this._lang(),t=w(G,e),r=w(k,e),i=this._widget.data,s=Se({loading:!i,hasData:!!(i?.found&&i.units.length>=2),error:this._widget.error,lang:e,skeletonHeights:[20,52,52,36],onRetry:this._widget.retry,errorFirst:!0,emptyMessage:i&&(!i.found||i.units.length<2)?i.found?r.need_two_units:t.no_units:void 0,emptyIcon:"mdi:swap-horizontal-bold"});if(s)return s;let n=i,o=ee(n.units,this._roles,this._airflow,this._balanceAirflow,t.m3h_unit),c=Ke(n,o),u=qe(n.units,n.active_cross_ventilation),d=Math.max(1,...n.units.length>0?n.units.map(m=>m.max_airflow):[100]),p=o.maxFeasibleAirflow>0&&o.maxFeasibleAirflow<d?o.maxFeasibleAirflow:null,_=n.max_common_airflow>0?n.max_common_airflow:100,v=Math.min(_,N),h=n.units.filter(m=>(this._roles[m.key]??"neutral")==="neutral"&&m.supply_air_flow!==null&&m.extract_air_flow!==null&&m.supply_air_flow!==m.extract_air_flow).map(m=>m.name),F=o.supplyAssignments.length>0||o.extractAssignments.length>0,L=o.supplyAssignments.length>0&&o.extractAssignments.length>0,C=o.issues.filter(m=>m.kind!=="need_both"),$=Ie(n),b=this._busyAction!==null;return f`
      <ha-card class="tone-${c}">
        ${this._renderHeader(n,o,e,r,t)}

        <div class="mv-stack">
          ${Ce(this._widget.error,t.retry,this._widget.retry)}
          ${this._renderSystemAlerts(n,u,r)}
          ${this._renderActiveBanner(n,u,r,t)}

          <div
            class="mv-cv-live-region ${this._actionError?"":"is-empty"}"
            role="alert"
          >
            ${this._actionError?we(this._actionError,t.close,()=>this._dismissActionError(),null):g}
          </div>

          ${this._renderSuggestions(n,$,e,r,b)}
          ${this._renderPresets(n,r,b)}

          <div class="mv-cv-workspace">
            <div class="mv-cv-units-col">
              <div class="mv-divider-list">
                ${n.units.map(m=>this._renderUnitRow(m,e,r,t,b))}
              </div>
            </div>

            <div class="mv-cv-console-col">
              ${this._renderControls(d,p,F,r,t,b)}
              ${this._renderPreview(n,o,h,r,t,b)}
              ${this._renderSaveBar(n,L,r,t,b)}

              <div
                class="mv-alert-stack ${C.length===0?"is-empty":""}"
                role="status"
                aria-live="polite"
              >
                ${C.map(m=>this._renderIssue(m,r,b))}
              </div>

              ${this._renderFooter(n,o,v,r,t,b)}
            </div>
          </div>
        </div>
      </ha-card>
    `}};export{Ye as MeltemCrossVentilationCard};
