// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as Ct}from"./chunk-2KTAOFQR.js";import{a as Mt}from"./chunk-SNDPXFCI.js";import{a as dt}from"./chunk-LXHXWQFC.js";import"./chunk-SYS2HGO5.js";import{B as Ke,J as vt,K as Oe,M as yt,U as be,W as We,X as Ne,Z as bt,_ as xt,b as Fe,c as p,d as G,f as y,h as ct,j as ut,k as mt,l as ht,m as pt,n as ft,p as gt,u as ye,v as _t,w as Ae,y as Ue}from"./chunk-ENORDC6W.js";import"./chunk-LABZDZA5.js";import{a as De,c as V,d as ve,g as nt,h as Ie,j as ot,m as X,n as at,o as st,q as lt}from"./chunk-SZ5I3RFR.js";var wt={en:{title:"Ventilation & climate history",title_room_short:"History",title_house:"Whole-house airflow history",title_house_compare:"Room climate comparison",scope_house:"Whole house",unit_selector_aria:"Select unit or whole house",unit_offline_suffix:"offline",metric_tabs_aria:"Chart metrics",range_group_aria:"Time range",humidity_mode_aria:"Humidity unit",humidity_mode_rh:"% RH",humidity_mode_abs:"g/m\xB3",plot_roledescription:"interactive chart",tab_temp:"Temps",tab_thermal:"Heat",range_6h:"6h",range_24h:"24h",range_7d:"7d",range_30d:"30d",series_balance:"Balance",series_room_temp:"Room (extract)",series_voc_supply:"Supply VOC",series_voc_extract:"Room VOC",series_humidity_room:"Room RH",series_humidity_supply:"Supply RH",series_abs_humidity_room:"Room moisture",series_abs_humidity_supply:"Supply moisture",series_hrv:"HRV efficiency",series_recovery_power:"Recovered heat",series_minmax:"Hourly min\u2013max",series_minmax_daily:"Daily min\u2013max",tooltip_avg_hourly:"Hourly avg",tooltip_avg_daily:"Daily avg",tooltip_minmax:"Min\u2013max: {min} \u2013 {max}",tooltip_spread:"Spread: {delta}",tooltip_dehum_delta:"Supply vs. room: {delta}",threshold_co2:"CO\u2082 start ({value} ppm)",threshold_humidity:"Humidity start ({value}%)",threshold_tooltip_co2:"Configured CO\u2082 starting point where automatic CO\u2082 control begins ramping airflow.",threshold_tooltip_co2_inactive:"Configured CO\u2082 starting point ({value} ppm). Unit is currently not in CO\u2082 sensor control.",threshold_tooltip_co2_aria:"Info about CO\u2082 starting point",threshold_tooltip_humidity:"Configured humidity starting point where automatic humidity control begins ramping airflow.",threshold_tooltip_humidity_inactive:"Configured humidity starting point ({value}%). Unit is currently not in humidity sensor control.",threshold_tooltip_humidity_aria:"Info about humidity starting point",temp_gain_tooltip:"Shaded region between outdoor and supply temperature shows sensible heat recovered by the heat exchanger.",temp_cooling_tooltip:"Shaded region between outdoor and supply temperature shows sensible pre-cooling by the heat exchanger.",temp_gain_tooltip_aria:"Info about temperature gain",window_span:"{range} range: {min} \u2013 {max}",summary_temp_gain:"Avg \u0394T {delta}",summary_temp_cooling:"Avg cooling {delta}",summary_room_span:"Room {min}\u2013{max}",summary_outdoor_span:"Outdoor {min}\u2013{max}",summary_peak:"Peak {value} ({time})",series_toggle_aria:"Toggle {series} series",scrub_dismiss:"Close inspection readout",open_history:"Open Home Assistant history",open_history_series:"Open Home Assistant history: {series}",no_data:"No recorded history data for this time range yet.",no_metrics:"No enabled history sensors found for this target.",recorder_unavailable:"Home Assistant Recorder is not available \u2014 history charts require the recorder integration.",alert_unit_unavailable:"Unit is currently unavailable; live readings are paused.",alert_house_unavailable:"All units are currently unavailable; live readings are paused.",aria_plot:"{target} \u2014 {metric} history over {range}. Use left and right arrow keys to inspect values.",aria_plot_with_bounds:"{target} \u2014 {metric} history over {range}, ranging from {min} to {max}. Use left and right arrow keys to inspect values."},de:{title:"L\xFCftungs- & Klimaverlauf",title_room_short:"Verlauf",title_house:"Gesamt-Luftstromverlauf",title_house_compare:"Raumklima-Vergleich",scope_house:"Gesamtes Haus",unit_selector_aria:"Ger\xE4t oder Gesamthaus ausw\xE4hlen",unit_offline_suffix:"offline",metric_tabs_aria:"Diagramm-Metriken",range_group_aria:"Zeitraum",humidity_mode_aria:"Feuchte-Einheit",humidity_mode_rh:"%\xA0rF",humidity_mode_abs:"g/m\xB3",plot_roledescription:"interaktives Diagramm",tab_temp:"Temp.",tab_thermal:"W\xE4rme",range_6h:"6\xA0Std.",range_24h:"24\xA0Std.",range_7d:"7\xA0Tage",range_30d:"30\xA0Tage",series_balance:"Bilanz",series_room_temp:"Raum (Abluft)",series_voc_supply:"Zuluft-VOC",series_voc_extract:"Raum-VOC",series_humidity_room:"Raum-rF",series_humidity_supply:"Zuluft-rF",series_abs_humidity_room:"Raumfeuchte",series_abs_humidity_supply:"Zuluftfeuchte",series_hrv:"WRG-Wirkungsgrad",series_recovery_power:"R\xFCckgewinnung",series_minmax:"Stunden-Min\u2013Max",series_minmax_daily:"Tages-Min\u2013Max",tooltip_avg_hourly:"Stunden-\xD8",tooltip_avg_daily:"Tages-\xD8",tooltip_minmax:"Min\u2013Max: {min} \u2013 {max}",tooltip_spread:"Spanne: {delta}",tooltip_dehum_delta:"Zuluft zu Raum: {delta}",threshold_co2:"CO\u2082-Startpunkt ({value}\xA0ppm)",threshold_humidity:"Feuchte-Startpunkt ({value}\xA0%)",threshold_tooltip_co2:"Eingestellter CO\u2082-Startpunkt, ab dem die automatische CO\u2082-Regelung den Luftstrom erh\xF6ht.",threshold_tooltip_co2_inactive:"Eingestellter CO\u2082-Startpunkt ({value}\xA0ppm). Ger\xE4t l\xE4uft derzeit nicht in der CO\u2082-Sensorregelung.",threshold_tooltip_co2_aria:"Info zum CO\u2082-Startpunkt",threshold_tooltip_humidity:"Eingestellter Feuchte-Startpunkt, ab dem die automatische Feuchteregelung den Luftstrom erh\xF6ht.",threshold_tooltip_humidity_inactive:"Eingestellter Feuchte-Startpunkt ({value}\xA0%). Ger\xE4t l\xE4uft derzeit nicht in der Feuchte-Sensorregelung.",threshold_tooltip_humidity_aria:"Info zum Feuchte-Startpunkt",temp_gain_tooltip:"Die schattierte Fl\xE4che zwischen Au\xDFen- und Zulufttemperatur zeigt den sensiblen Temperaturgewinn des W\xE4rmetauschers.",temp_cooling_tooltip:"Die schattierte Fl\xE4che zwischen Au\xDFen- und Zulufttemperatur zeigt die sensible Vork\xFChlung durch den W\xE4rmetauscher.",temp_gain_tooltip_aria:"Info zum Temperaturgewinn",window_span:"Bereich {range}: {min} \u2013 {max}",summary_temp_gain:"\xD8 \u0394T {delta}",summary_temp_cooling:"\xD8 K\xFChlung {delta}",summary_room_span:"Raum {min}\u2013{max}",summary_outdoor_span:"Au\xDFen {min}\u2013{max}",summary_peak:"Spitze {value} ({time})",series_toggle_aria:"Kurve {series} ein- oder ausblenden",scrub_dismiss:"Wertanzeige schlie\xDFen",open_history:"Home-Assistant-Verlauf \xF6ffnen",open_history_series:"Home-Assistant-Verlauf \xF6ffnen: {series}",no_data:"F\xFCr diesen Zeitraum liegen noch keine Verlaufsdaten vor.",no_metrics:"Keine aktivierten Verlaufssensoren f\xFCr dieses Ziel gefunden.",recorder_unavailable:"Home-Assistant-Recorder ist nicht verf\xFCgbar \u2013 Verlaufsdiagramme ben\xF6tigen die Recorder-Integration.",alert_unit_unavailable:"Ger\xE4t ist derzeit nicht verf\xFCgbar; Live-Werte sind pausiert.",alert_house_unavailable:"Alle Ger\xE4te sind derzeit nicht verf\xFCgbar; Live-Werte sind pausiert.",aria_plot:"{target} \u2013 {metric}-Verlauf \xFCber {range}. Mit Pfeiltasten links/rechts Werte inspizieren.",aria_plot_with_bounds:"{target} \u2013 {metric}-Verlauf \xFCber {range}, Bereich von {min} bis {max}. Mit Pfeiltasten links/rechts Werte inspizieren."}};var q=400,Y=164,St=6,ze=90,Pt=300*1e3,ue=1.5*36e5,xe=36*36e5,Ht={weekday:"short",day:"numeric"},hr={day:"numeric",month:"short"},pr={hour:"2-digit",minute:"2-digit"},fr={weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"},gr={weekday:"short",day:"numeric",month:"short"},_r={weekday:"short",day:"numeric",hour:"2-digit",minute:"2-digit"},vr={hour:"2-digit",minute:"2-digit"},Et={"6h":6,"24h":24,"7d":168,"30d":720},Me={airflow:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))",temp:"var(--mc-color-extract, var(--mv-extract-color, #f57c00))",co2:"var(--mc-color-co2, var(--mv-co2-color, #8b5cf6))",voc:"var(--mc-color-voc, var(--mv-voc-color, #db2777))",humidity:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))",hrv:"var(--mc-color-recovery, var(--mv-recovery-color, #10b981))",thermal:"var(--mc-color-recovery, var(--mv-recovery-color, #10b981))"},Ve={airflow:"mdi:weather-windy",temp:"mdi:thermometer",co2:"mdi:molecule",voc:"mdi:air-purifier",humidity:"mdi:water-percent",hrv:"mdi:swap-horizontal-circle-outline",thermal:"mdi:fire"},Be=[{color:"var(--mc-room-0, #0288d1)"},{color:"var(--mc-room-1, #f57c00)"},{color:"var(--mc-room-2, #10b981)"},{color:"var(--mc-room-3, #8b5cf6)"},{color:"var(--mc-room-4, #db2777)",dash:"6 3"},{color:"var(--mc-room-5, #00897b)",dash:"3 3"},{color:"var(--mc-room-6, #dc2626)",dash:"8 3 2 3"},{color:"var(--mc-room-7, #607d8b)",dash:"2 3"}],yr=[{key:"absolute_humidity_extract_air",labelKey:"series_abs_humidity_room",color:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))"},{key:"absolute_humidity_supply_air",labelKey:"series_abs_humidity_supply",color:"var(--mc-color-outdoor, var(--mv-outdoor-color, #26a69a))",dash:"4 3"}],br={airflow:[{key:"supply_air_flow",labelKey:"supply",color:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))",strokeWidth:2.6,areaFill:!0},{key:"extract_air_flow",labelKey:"extract",color:"var(--mc-color-extract, var(--mv-extract-color, #f57c00))",dash:"6 6",strokeWidth:2.3}],temp:[{key:"extract_air_temperature",labelKey:"series_room_temp",color:"var(--mc-color-extract, var(--mv-extract-color, #f57c00))"},{key:"supply_air_temperature",labelKey:"supply",color:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))"},{key:"outdoor_air_temperature",labelKey:"outdoor_air",color:"var(--mc-color-outdoor, var(--mv-outdoor-color, #26a69a))"},{key:"exhaust_temperature",labelKey:"exhaust",color:"var(--mc-color-exhaust, var(--mv-exhaust-color, #78909c))",dash:"4 3"}],co2:[{key:"co2_extract_air",labelKey:"co2",color:"var(--mc-color-co2, var(--mv-co2-color, #8b5cf6))",areaFill:!0}],voc:[{key:"voc_supply_air",labelKey:"series_voc_supply",color:"var(--mc-color-voc, var(--mv-voc-color, #db2777))",areaFill:!0},{key:"voc_extract_air",labelKey:"series_voc_extract",color:"var(--mc-color-co2, var(--mv-co2-color, #8b5cf6))",dash:"4 3"}],humidity:[{key:"humidity_extract_air",labelKey:"series_humidity_room",color:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))"},{key:"humidity_supply_air",labelKey:"series_humidity_supply",color:"var(--mc-color-outdoor, var(--mv-outdoor-color, #26a69a))",dash:"4 3"}],hrv:[{key:"heat_recovery_efficiency",labelKey:"series_hrv",color:"var(--mc-color-recovery, var(--mv-recovery-color, #10b981))",areaFill:!0}],thermal:[{key:"heat_recovery_power",labelKey:"series_recovery_power",color:"var(--mc-color-recovery, var(--mv-recovery-color, #10b981))",areaFill:!0},{key:"heat_loss_power",labelKey:"heat_loss",color:"var(--mc-color-extract, var(--mv-extract-color, #f57c00))",dash:"6 4"}]},xr=["airflow","temp","co2","voc","humidity","hrv","thermal"];function Lt(e,r){return e==="airflow"&&(r==="6h"||r==="24h")?"step-after":"linear"}function ie(e){return e==="7d"||e==="30d"}function Dt(e){if(typeof e=="number")return Number.isFinite(e)?Math.abs(e)<1e12?e*1e3:e:null;if(typeof e=="string"){let r=e.trim();if(!r)return null;let t=Number(r);if(Number.isFinite(t))return Math.abs(t)<1e12?t*1e3:t;let i=Date.parse(r);return Number.isFinite(i)?i:null}return null}function se(e){if(typeof e=="number")return Number.isFinite(e)?e:null;if(typeof e=="string"){let r=e.trim().toLowerCase();if(!r||r==="unknown"||r==="unavailable"||r==="none")return null;let t=Number(r);return Number.isFinite(t)?t:null}return null}function It(e){e.sort((t,i)=>t.t-i.t);let r=[];for(let t of e)r.length>0&&r[r.length-1].t===t.t?r[r.length-1]=t:r.push(t);return r}function Ft(e,r,t){if(!e||typeof e!="object")return[];let i=e[r];if(!Array.isArray(i))return[];let a=[];for(let o of i){if(!o||typeof o!="object")continue;let l=o,d=l.lu??l.lc??l.last_updated??l.last_changed??null,u=Dt(d);if(u===null)continue;let f="s"in l?l.s:l.state,m=se(f);a.push({t:u,v:m})}let n=It(a);if(typeof t=="number"&&Number.isFinite(t)){let o=null,l=[];for(let d of n)d.t<=t?o=d:l.push(d);o&&(n=[{t,v:o.v},...l])}let s=[],c=!1;for(let o of n){if(o.v===null){if(!c&&s.length>0){let d=s[s.length-1];o.t>d.t&&s.push({t:o.t,v:d.v})}c=!0;continue}let l={t:o.t,v:o.v};s.length>0&&c&&(l.gapBefore=!0),c=!1,s.push(l)}return c&&s.length>0&&(s[s.length-1].gapAfter=!0),s}function At(e,r,t=ue){if(!e||typeof e!="object")return[];let i=e[r];if(!Array.isArray(i))return[];let a=[];for(let o of i){if(!o||typeof o!="object")continue;let l=o,d=Dt(l.start??l.end??null);if(d===null)continue;let u=se(l.mean),f=se(l.state),m=u??f;if(m===null){a.push({t:d,pt:null});continue}let h={t:d,v:m},_=se(l.min),g=se(l.max);_!==null&&g!==null&&(h.min=Math.min(_,m),h.max=Math.max(g,m)),a.push({t:d,pt:h})}let n=It(a),s=[],c=!1;for(let o of n){if(o.pt===null){c=!0;continue}let l=s.length>0?s[s.length-1]:null;l&&(c||o.pt.t-l.t>t)&&(o.pt.gapBefore=!0),c=!1,s.push(o.pt)}return c&&s.length>0&&(s[s.length-1].gapAfter=!0),s}function Ce(e){if(e.length===0)return[];let r=[],t=[];for(let i of e)i.gapBefore&&t.length>0?(r.push(t),t=[i]):t.push(i);return t.length>0&&r.push(t),r}function $t(e,r){if(e.length<=r*2||r<2)return[...e];let t=e[0],i=e[e.length-1],a=e.length-2,n=Math.max(1,r-1),s=a/n,c=[t];for(let o=0;o<n;o++){let l=1+Math.floor(o*s),d=Math.min(e.length-1,1+Math.floor((o+1)*s));if(l>=d)continue;let u=l,f=l;for(let m=l+1;m<d;m++)e[m].v<e[u].v&&(u=m),e[m].v>e[f].v&&(f=m);u===f?c.push(e[u]):u<f?c.push(e[u],e[f]):c.push(e[f],e[u])}return c.push(i),c}function Ut(e,r=ze){if(e.length<=r*2||r<2)return[...e];let t=Ce(e);if(t.length<=1)return $t(e,r);let i=e.length,a=[];for(let n=0;n<t.length;n+=1){let s=t[n],c=Math.max(2,Math.round(s.length/i*r)),o=$t(s,c);n>0&&o.length>0&&!o[0].gapBefore&&(o[0]={...o[0],gapBefore:!0}),a.push(...o)}return a}function Ge(e){return e?.found?e.scope==="house"?(e.compare_units??[]).some(r=>!!r.entities.humidity_extract_air):!!(e.entities.humidity_extract_air||e.entities.humidity_supply_air):!1}function me(e){return e?.found?e.scope==="house"?(e.compare_units??[]).some(r=>!!r.entities.absolute_humidity_extract_air):!!(e.entities.absolute_humidity_extract_air||e.entities.absolute_humidity_supply_air):!1}function ne(e,r){return!!(r?.found&&r.scope==="house"&&e!=="airflow"&&e!=="thermal"&&(r.compare_units?.length??0)>0)}function J(e,r){return e.entityId??r?.entities?.[e.key]}function Mr(e,r,t){switch(e){case"temp":return"extract_air_temperature";case"co2":return"co2_extract_air";case"voc":return r.voc_supply_air?"voc_supply_air":"voc_extract_air";case"humidity":return t?"absolute_humidity_extract_air":"humidity_extract_air";case"hrv":return"heat_recovery_efficiency";default:return null}}function j(e,r,t="rh"){if(!r)return[];let i=e==="humidity"&&t==="abs"&&me(r);if(ne(e,r)){let a=r.compare_units??[],n=[];for(let s=0;s<a.length;s+=1){let c=a[s],o=Mr(e,c.entities,i);if(!o)continue;let l=c.entities[o];if(!l)continue;let d=Be[s%Be.length],u=s>=Be.length?d.dash?"2 2 6 2":"5 3":d.dash;n.push({key:`room_${c.key}`,labelText:c.name,entityId:l,unitKey:c.key,liveFallback:c.live[o]??null,color:d.color,dash:u,strokeWidth:2.2})}return n}return r.entities?i?yr.filter(a=>!!r.entities[a.key]):br[e].filter(a=>!!r.entities[a.key]):[]}function le(e){return e?.found?xr.filter(r=>j(r,e,"rh").length>0||r==="humidity"&&j("humidity",e,"abs").length>0):[]}function Cr(e){return e.includes("temperature")?"temp":e.includes("flow")||e==="airflow_balance"?"airflow":e.includes("co2")?"co2":e.includes("voc")?"voc":e.includes("humidity")?"humidity":e.includes("power")?"thermal":e.includes("heat_recovery")?"hrv":null}function oe(e,r,t,i="rh",a){if(r&&t){let n=j(e,r,i);for(let s of n){let c=J(s,r),o=c?t[c]?.attributes?.unit_of_measurement:void 0;if(typeof o=="string"&&o.trim())return o.trim()}}return e==="temp"&&typeof a=="string"&&a.trim()?a.trim():Zt(e,i)}function wr(e,r,t){if(!Number.isFinite(r))return r;let i=t.trim();return e==="temp"?ot(r,i):e==="airflow"?i==="ft\xB3/min"||i==="CFM"||i==="cfm"?r*.588577779:i==="L/s"||i==="l/s"?r/3.6:i==="m\xB3/min"?r/60:r:e==="thermal"&&i==="kW"?r/1e3:r}function Kt(e,r,t,i="rh"){if(!r||!t)return;let a=j(e,r,i),n=null;for(let s of a){let c=J(s,r),o=c?t[c]?.attributes?.unit_of_measurement:void 0;if(typeof o=="string"&&o.trim()){n=o.trim();break}}if(n){if(e==="temp")return{temperature:n};if(e==="airflow")return{volume_flow_rate:n};if(e==="thermal")return{power:n}}}function Ot(e,r,t,i,a,n){if(e&&r&&e in r){let s=r[e]?.state,c=typeof s=="string"?s.trim().toLowerCase():"";if(c==="unavailable"||c==="unknown")return{value:null,unavailable:!0};let o=se(s);if(o!==null)return{value:o,unavailable:!1}}return typeof t=="number"&&Number.isFinite(t)?{value:i&&a?wr(i,t,a):t,unavailable:!1}:{value:null,unavailable:n}}function he(e,r,t,i,a){let n=e.liveFallback!==void 0?e.liveFallback:t?.live?.[e.key],s=e.unitKey?t?.compare_units?.find(o=>o.key===e.unitKey):void 0,c=s?!s.available:t?.available===!1;return Ot(J(e,t),r,n,i,a,c)}function L(e,r,t,i){return Ot(t?.entities?.[e],r,t?.live?.[e],Cr(e),i,t?.available===!1)}function we(e,r,t="rh"){return!r||r.scope==="house"?null:e==="co2"&&typeof r.co2_starting_point=="number"?r.co2_starting_point:e==="humidity"&&t==="rh"&&typeof r.humidity_starting_point=="number"?r.humidity_starting_point:null}function Wt(e,r){let t=r?.operation_mode;return t?e==="co2"?t==="co2_control"||t==="automatic":e==="humidity"?t==="humidity_control"||t==="automatic":null:null}var Sr=[1,2,2.5,5,10];function kt(e,r,t,i,a){let n=i?Math.max(0,Math.floor(e/t)*t):Math.floor(e/t)*t,s=a?Math.min(100,Math.ceil(r/t)*t):Math.ceil(r/t)*t,c=[];for(let o=n;o<=s+t*.001;o+=t){let l=Number(o.toFixed(4)),d=l===0?0:l;if((c.length===0||c[c.length-1]!==d)&&c.push(d),c.length>9)break}return c}function $r(e,r,t,i){let a=Math.max(.001,r-e),n=a/5,s=Math.floor(Math.log10(n)),c=[];for(let u of[s-1,s,s+1]){let f=10**u;for(let m of Sr){let h=Number((m*f).toPrecision(6));h>0&&!c.includes(h)&&c.push(h)}}c.sort((u,f)=>u-f);let o=null,l=Number.POSITIVE_INFINITY;for(let u of c){let f=kt(e,r,u,t,i),m=f.length-1;if(m<3||m>6)continue;let h=Math.max(.001,f[f.length-1]-f[0]),v=(h-a)/h+(m===6?.14:m===3?.08:0);v<l&&(l=v,o=f)}if(o)return o;let d=Math.floor(Math.log10(Math.max(.001,a/4)));return kt(e,r,10**d,t,i)}function Nt(e,r,t=null,i=!0,a,n="rh"){let s=[];for(let _ of Object.values(r))for(let g of _)s.push(g.v),i&&(g.min!==void 0&&s.push(g.min),g.max!==void 0&&s.push(g.max));t!==null&&Number.isFinite(t)&&s.push(t);let c=e==="humidity"&&n==="abs",o=a?.trim()||Zt(e,n);if(s.length===0)return e==="airflow"?o==="ft\xB3/min"||o==="CFM"||o==="cfm"?{min:0,max:60,ticks:[0,15,30,45,60]}:{min:0,max:100,ticks:[0,25,50,75,100]}:e==="temp"?o==="\xB0F"||o==="F"?{min:30,max:80,ticks:[30,40,50,60,70,80]}:{min:0,max:25,ticks:[0,5,10,15,20,25]}:e==="co2"?{min:400,max:1200,ticks:[400,600,800,1e3,1200]}:e==="voc"?{min:0,max:1e3,ticks:[0,250,500,750,1e3]}:c?{min:0,max:16,ticks:[0,4,8,12,16]}:e==="humidity"?{min:30,max:80,ticks:[30,40,50,60,70,80]}:e==="thermal"?o==="kW"?{min:0,max:1,ticks:[0,.25,.5,.75,1]}:{min:0,max:500,ticks:[0,100,200,300,400,500]}:{min:0,max:100,ticks:[0,25,50,75,100]};let l=Math.min(...s),d=Math.max(...s);if(e==="airflow")l=0,d=Math.max(d,o==="ft\xB3/min"||o==="CFM"||o==="cfm"?25:o==="L/s"||o==="l/s"?12:o==="m\xB3/min"?1:40);else if(e==="thermal")l=0,d=Math.max(d,o==="kW"?.5:50);else{let _=e==="temp"?o==="\xB0F"||o==="F"?8:4:e==="co2"?300:e==="voc"?200:c?3:20;if(d-l<_){let g=(l+d)/2;l=g-_/2,d=g+_/2}}let u=(d-l)*.06;e!=="airflow"&&e!=="thermal"&&(l-=u),d+=u;let f=e==="airflow"||e==="thermal"||e==="co2"||e==="voc"||e==="humidity"||e==="hrv",m=e==="humidity"&&!c||e==="hrv";f&&(l=Math.max(0,l)),m&&(d=Math.min(100,d));let h=$r(l,d,f,m);return{min:h[0]??l,max:h[h.length-1]??d,ticks:h}}function pe(e,r=!0){let t=Number.POSITIVE_INFINITY,i=Number.NEGATIVE_INFINITY;for(let a of Object.values(e))for(let n of a)n.v<t&&(t=n.v),n.v>i&&(i=n.v),r&&(n.min!==void 0&&n.min<t&&(t=n.min),n.max!==void 0&&n.max>i&&(i=n.max));return!Number.isFinite(t)||!Number.isFinite(i)?null:{min:t,max:i}}function Z(e,r,t=!1,i="linear"){if(e.length===0)return null;if(r<e[0].t)return t?e[0].v:null;if(r===e[0].t)return e[0].v;let a=e[e.length-1];if(r>a.t)return t?a.v:null;if(r===a.t)return a.v;let n=0,s=e.length-1;for(;n+1<s;){let u=n+s>>1;e[u].t<=r?n=u:s=u}let c=e[n],o=e[s];if(r===c.t)return c.v;if(r===o.t)return o.v;if(o.gapBefore)return null;if(i==="step-after")return c.v;let l=o.t-c.t;if(l<=0)return c.v;let d=(r-c.t)/l;return c.v+d*(o.v-c.v)}function Bt(e,r){if(e.length===0)return-1;let t=0,i=e.length-1;for(;t<i;){let a=t+i>>1;e[a].t<r?t=a+1:i=a}if(t>0){let a=Math.abs(e[t-1].t-r),n=Math.abs(e[t].t-r);if(a<=n)return t-1}return t}function W(e,r,t){let i=Math.max(1,t-r);return Math.max(0,Math.min(q,(e-r)/i*q))}function N(e,r){let t=Math.max(1e-4,r.max-r.min),i=Math.max(r.min,Math.min(r.max,e)),a=Y-2*St;return Y-St-(i-r.min)/t*a}function zt(e,r,t,i,a="linear"){if(e.length===0)return"";if(e.length===1){let n=W(e[0].t,r,t).toFixed(2),s=N(e[0].v,i).toFixed(2);return`M${n},${s} L${n},${s}`}return e.map((n,s)=>{let c=W(n.t,r,t).toFixed(2),o=N(n.v,i).toFixed(2);return s===0?`M${c},${o}`:a==="step-after"?`H${c} V${o}`:`L${c},${o}`}).join(" ")}function Vt(e,r,t,i,a="linear"){return e.length===0?"":Ce(e).map(n=>zt(n,r,t,i,a)).filter(Boolean).join(" ")}function Gt(e,r,t,i,a="linear"){if(e.length<2)return"";let n=N(i.min,i).toFixed(2),s=[];for(let c of Ce(e)){if(c.length<2)continue;let o=zt(c,r,t,i,a),l=W(c[c.length-1].t,r,t).toFixed(2),d=W(c[0].t,r,t).toFixed(2);s.push(`${o} L${l},${n} L${d},${n} Z`)}return s.join(" ")}function Yt(e,r,t,i){let a=[];for(let n of Ce(e)){let s=n.filter(l=>l.min!==void 0&&l.max!==void 0);if(s.length<2)continue;let c=s.map((l,d)=>{let u=W(l.t,r,t).toFixed(2),f=N(l.max??l.v,i).toFixed(2);return`${d===0?"M":"L"}${u},${f}`}).join(" "),o=[...s].reverse().map(l=>{let d=W(l.t,r,t).toFixed(2),u=N(l.min??l.v,i).toFixed(2);return`L${d},${u}`}).join(" ");a.push(`${c} ${o} Z`)}return a.join(" ")}function Tt(e,r,t,i){let a=e.map((s,c)=>{let o=W(s.t,r,t).toFixed(2),l=N(s.sup,i).toFixed(2);return`${c===0?"M":"L"}${o},${l}`}).join(" "),n=[...e].reverse().map(s=>{let c=W(s.t,r,t).toFixed(2),o=N(s.out,i).toFixed(2);return`L${c},${o}`}).join(" ");return`${a} ${n} Z`}function jt(e,r,t,i,a){if(e.length<2||r.length===0)return{gainPath:"",coolingPath:"",avgDelta:null,mode:"none"};let n=Math.max(e[0].t,r[0].t),s=Math.min(e[e.length-1].t,r[r.length-1].t),c=r.length>=2&&s>n,o=new Set;for(let C of e)(!c||C.t>=n&&C.t<=s)&&o.add(C.t);if(c)for(let C of r)C.t>=n&&C.t<=s&&o.add(C.t);let l=Array.from(o).sort((C,T)=>C-T);if(l.length<2)return{gainPath:"",coolingPath:"",avgDelta:null,mode:"none"};let d=!c,u=[],f=[],m=()=>{f.length>=2&&u.push(f),f=[]};for(let C of l){let T=Z(e,C,d),E=Z(r,C,d);if(T===null||E===null){m();continue}if(f.length>0){let P=(f[f.length-1].t+C)/2;(Z(e,P,d)===null||Z(r,P,d)===null)&&m()}f.push({t:C,sup:T,out:E})}m();let h=[],_=[],g=0,v=0;for(let C of u){let T=[C[0]],E=C[0].sup-C[0].out>=0?1:-1,B=(P,I)=>{P.length<2||!P.some(H=>Math.abs(H.sup-H.out)>.2)||(I>=0?h.push(P):_.push(P))};for(let P=1;P<C.length;P+=1){let I=C[P-1],H=C[P],F=I.sup-I.out,D=H.sup-H.out,S=Math.max(0,H.t-I.t);S>0&&(g+=(F+D)/2*S,v+=S);let M=D>=0?1:-1;if(F>0&&D<0||F<0&&D>0){let A=Math.abs(F)/(Math.abs(F)+Math.abs(D)),O=I.t+A*(H.t-I.t),U=I.sup+A*(H.sup-I.sup),ee={t:O,sup:U,out:U};T.push(ee),B(T,E),T=[ee,H],E=M}else F===0&&D!==0&&(E=M),T.push(H)}B(T,E)}let b=h.map(C=>Tt(C,t,i,a)).join(" "),w=_.map(C=>Tt(C,t,i,a)).join(" "),k=v>0?Math.round(g/v*10)/10:null;return{gainPath:b,coolingPath:w,avgDelta:k,mode:b&&w?"mixed":b?"gain":w?"cooling":"none"}}function qt(e){if(e&&typeof e=="object"&&e.code==="unknown_command")return!0;let r=ye(e).toLowerCase();return r.includes("unknown command")||r.includes("unknown_command")||r.includes("recorder is not")||r.includes("recorder not")||r.includes("not configured")||r.includes("not loaded")}function Xt(e){return e.some(r=>Math.abs(Math.round(r*10)-r*10)>1e-4)?2:e.some(r=>Math.abs(Math.round(r)-r)>1e-4)?1:0}function fe(e){return e==="L/s"||e==="l/s"||e==="m\xB3/min"?1:0}function Zt(e,r="rh"){switch(e){case"airflow":return"m\xB3/h";case"temp":return"\xB0C";case"co2":case"voc":return"ppm";case"humidity":return r==="abs"?"g/m\xB3":"%";case"hrv":return"%";case"thermal":return"W"}}function $(e,r,t,i,a="rh"){if(r===null||!Number.isFinite(r))return"\u2014";if(e==="airflow"){let n=i?.trim()||"m\xB3/h";return n==="m\xB3/h"?Ie(r):`${V(r,fe(n),t)}\xA0${n}`}if(e==="temp"){let n=i?.trim()||"\xB0C";return`${V(r,1,t)}\xA0${n}`}if(e==="co2"||e==="voc"){let n=i?.trim()||"ppm";return`${Math.round(r)}\xA0${n}`}if(e==="thermal"){let n=i?.trim()||"W";return`${V(r,n==="kW"?2:0,t)}\xA0${n}`}if(e==="humidity"&&(a==="abs"||i?.trim()==="g/m\xB3")){let n=i?.trim()||"g/m\xB3";return`${V(r,1,t)}\xA0${n}`}return nt(r,0,t)}function ae(e,r,t,i){if(!Number.isFinite(r))return"\u2014";if(e==="airflow"){let n=i?.trim()||"m\xB3/h";return n==="m\xB3/h"?Ie(r,!0):`${ve(r,fe(n),t)}\xA0${n}`}if(e==="abs_humidity"){let n=i?.trim()||"g/m\xB3";return`${ve(r,1,t)}\xA0${n}`}let a=i?.trim()||"\xB0C";return`${ve(r,1,t)}\xA0${a}`}function Jt(e,r,t){return r==="30d"?X(e,hr,t):r==="7d"?X(e,Ht,t):X(e,pr,t)}function Rt(e,r,t,i){let a=[0,.25,.5,.75,1];return a.map((n,s)=>({frac:n,label:Jt(e+n*r,t,i),align:s===0?"start":s===a.length-1?"end":"mid",isSecondary:s===1||s===3}))}function Qt(e,r){let t=new Date(e),i=new Date(t.getFullYear(),t.getMonth(),t.getDate()+1,0,0,0,0),a=[];for(;i.getTime()<r;)a.push(i.getTime()),i.setDate(i.getDate()+1);return a}function er(e,r,t,i){let a=Math.max(1,r-e);if(t==="6h"||t==="24h")return Rt(e,a,t,i);let n=Qt(e,r),s=t==="7d"?n.length>5?2:1:Math.max(1,Math.round(n.length/5)),c=t==="7d"?0:Math.floor(s/2),o=t==="7d"?.04:.06,l=[];for(let d=c;d<n.length;d+=s){let u=(n[d]-e)/a;u>=o&&u<=1-o&&l.push(n[d])}return l.length>=2?l.map((d,u)=>({frac:(d-e)/a,label:Jt(d,t,i),align:"mid",isSecondary:l.length>=3&&u%2===1})):Rt(e,a,t,i)}function tr(e,r,t,i){if(t!=="24h")return[];let a=Math.max(1,r-e),n=[];for(let s of Qt(e,r)){let c=(s-e)/a;c>=.08&&c<=.92&&n.push({frac:c,label:X(s,Ht,i)})}return n}function rr(e){if(e.length===0)return null;let r=e[0];for(let t=1;t<e.length;t+=1)e[t].v>r.v&&(r=e[t]);return r}function kr(e,r){let t=new Date(e),i=new Date(r);return t.getFullYear()!==i.getFullYear()||t.getMonth()!==i.getMonth()||t.getDate()!==i.getDate()}function Se(e,r,t,i){return r==="30d"?X(e,gr,t):r==="7d"?X(e,fr,t):i!==void 0&&Number.isFinite(i)&&Number.isFinite(e)&&kr(e,i)?X(e,_r,t):X(e,vr,t)}function ir(e,r){let t=r.map(a=>e[a]).filter(a=>!!(a&&a.length>0));if(t.length===0)return[];if(t.length===1)return[...t[0]];let i=new Map;for(let a of t)for(let n of a)i.has(n.t)||i.set(n.t,n);return Array.from(i.values()).sort((a,n)=>a.t-n.t)}var Q="__house__";function nr(e){let r=(i,a)=>Oe(wt,e,i,a),t=(i,a)=>Oe(Ae,e,i,a);return{lang:e,t:r,common:t,metricTabLabel(i){switch(i){case"airflow":return t("airflow");case"temp":return r("tab_temp");case"co2":return t("co2");case"voc":return t("voc");case"humidity":return t("humidity");case"hrv":return t("hrv");case"thermal":return r("tab_thermal")}},seriesLabel(i){return i.labelText?i.labelText:i.labelKey?Object.hasOwn(Ae.en,i.labelKey)?t(i.labelKey):r(i.labelKey):i.key}}}function Ye(e){let{metric:r,meta:t,states:i,fallbackTempUnit:a,text:n}=e,s=n.lang,c=r==="humidity"?e.humidityMode:"rh",o=oe(r,t,i,c,a);if(ne(r,t)){let l=j(r,t,c),d=[];for(let g of l){let v=he(g,i,t,r,o);!v.unavailable&&v.value!==null&&Number.isFinite(v.value)&&d.push(v.value)}if(d.length===0)return{text:"\u2014"};let u=Math.min(...d),f=Math.max(...d),m=$(r,u,s,o,c),h=$(r,f,s,o,c);if(d.length===1||Math.abs(f-u)<.05||m===h)return{text:h};let _=r==="temp"||r==="humidity"&&c==="abs"?1:r==="airflow"?fe(o):r==="thermal"&&o==="kW"?2:0;return{text:`${V(u,_,s)}\u2013${h}`}}if(r==="airflow"){let l=L("supply_air_flow",i,t,o).value,d=L("extract_air_flow",i,t,o).value;if(l!==null&&d!==null){let u=$("airflow",l,s,o),f=$("airflow",d,s,o);if(u===f)return{text:u};let m=fe(o),h=V(l,m,s),_=V(d,m,s);return{text:`${h}\xA0\u2191 / ${_}\xA0\u2193\xA0${o}`,srText:`${n.common("supply")} ${u}, ${n.common("extract")} ${f}`}}return l!==null?{text:$("airflow",l,s,o)}:d!==null?{text:$("airflow",d,s,o)}:{text:"\u2014"}}if(r==="temp"){let l=L("extract_air_temperature",i,t,o).value??L("supply_air_temperature",i,t,o).value??L("exhaust_temperature",i,t,o).value;return{text:$("temp",l,s,o)}}if(r==="co2")return{text:$("co2",L("co2_extract_air",i,t,o).value,s,o)};if(r==="voc"){let l=L("voc_supply_air",i,t,o).value??L("voc_extract_air",i,t,o).value;return{text:$("voc",l,s,o)}}if(r==="humidity"){if(c==="abs"){let d=L("absolute_humidity_extract_air",i,t,o).value??L("absolute_humidity_supply_air",i,t,o).value;return{text:$("humidity",d,s,o,"abs")}}let l=L("humidity_extract_air",i,t,o).value??L("humidity_supply_air",i,t,o).value;return{text:$("humidity",l,s,o)}}if(r==="thermal"){let l=L("heat_recovery_power",i,t,o).value??L("heat_loss_power",i,t,o).value;return{text:$("thermal",l,s,o)}}return{text:$("hrv",L("heat_recovery_efficiency",i,t,o).value,s,o)}}function je(e){let{meta:r,selectedTarget:t,isWideHeader:i,text:a,onSelectTarget:n}=e,s=t??(r.scope==="house"?Q:r.unit_key??""),c=a.t("scope_house");return i&&r.available_units.length<=4&&r.found?p`
      <div
        class="mv-segmented mc-unit-pills"
        role="group"
        aria-label=${a.t("unit_selector_aria")}
      >
        <button
          type="button"
          class="mv-seg-btn ${s===Q?"is-active":""}"
          aria-pressed=${s===Q?"true":"false"}
          @click=${()=>n(Q)}
        >
          <span class="mc-unit-pill-text">${c}</span>
        </button>
        ${r.available_units.map(o=>p`
            <button
              type="button"
              class="mv-seg-btn ${o.key===s?"is-active":""}"
              aria-pressed=${o.key===s?"true":"false"}
              @click=${()=>n(o.key)}
            >
              ${o.available?y:p`<span class="mc-unit-offline-dot" aria-hidden="true"></span>`}
              <span class="mc-unit-pill-text">${o.name}</span>
              ${o.available?y:p`<span class="mv-sr-only"> (${a.t("unit_offline_suffix")})</span>`}
            </button>
          `)}
      </div>
    `:p`
    <select
      class="mv-select mc-unit-select"
      aria-label=${a.t("unit_selector_aria")}
      .value=${dt(s)}
      @change=${o=>{let l=o.target?.value;l&&n(l)}}
    >
      ${!r.found&&!s?p`<option value="" disabled ?selected=${!s}>—</option>`:y}
      <option value=${Q} ?selected=${s===Q}>
        ${c}
      </option>
      ${r.available_units.map(o=>p`
          <option value=${o.key} ?selected=${o.key===s}>
            ${o.available?o.name:`${o.name} (${a.t("unit_offline_suffix")})`}
          </option>
        `)}
    </select>
  `}function qe(e){let{meta:r,config:t,selectedTarget:i,isWideHeader:a,text:n,onSelectTarget:s}=e;if(t.show_header===!1)return y;let c=t.show_unit_selector===!0&&r.available_units.length>=2,o=t.show_profile_badge!==!1,l=(r.compare_units?.length??0)>0?n.t("title_house_compare"):n.t("title_house"),d=c?n.t("title"):r.scope==="house"?l:t.compact_title?n.t("title_room_short"):`${r.name}`;return bt({icon:"mdi:chart-areaspline",title:d,trailing:p`
      <span class="mc-header-right">
        ${c?je({meta:r,selectedTarget:i,isWideHeader:a,text:n,onSelectTarget:s}):o&&r.profile_label?p`<span class="mv-chip">${r.profile_label}</span>`:y}
      </span>
    `})}function Xe(e){let{meta:r,states:t,displayUnit:i,text:a}=e,n=L("supply_air_flow",t,r,i).value,s=L("extract_air_flow",t,r,i).value,c=n!==null&&s!==null?n-s:L("airflow_balance",t,r,i).value;return c===null||!Number.isFinite(c)?y:Math.abs(c)<.5?p`<span class="mv-chip is-compact is-ok">${a.common("balanced")}</span>`:p`
    <span class="mv-chip is-compact is-info">
      ${a.common("balance_delta",{delta:ae("airflow",c,a.lang,i)})}
    </span>
  `}function or(e){let{meta:r,states:t,metric:i,seriesRange:a,geom:n,seriesMatches:s,renderHumidityMode:c,displayUnit:o,text:l}=e,d=l.lang;if(!s||!n.bounds)return p`<span class="mc-span-text">${l.metricTabLabel(i)}</span>`;let u=a==="30d"?` \xB7 ${l.t("tooltip_avg_daily")}`:a==="7d"?` \xB7 ${l.t("tooltip_avg_hourly")}`:"";if(ne(i,r)){let h=l.t("window_span",{range:l.t(`range_${a}`),min:$(i,n.bounds.min,d,o,c),max:$(i,n.bounds.max,d,o,c)});return p`
      <div class="mc-summary-row">
        <span class="mc-span-text mc-span-strong">
          ${n.visibleSeries.length===1?l.common("rooms_count_one"):l.common("rooms_count",{count:n.visibleSeries.length})}
        </span>
        <span class="mc-span-text" aria-hidden="true">·</span>
        <span class="mc-span-text">${h}${u}</span>
      </div>
    `}if(i==="temp"){let h=[];if(n.tempDelta.avgDelta!==null){let v=n.tempDelta.avgDelta<-.2,b=ae("temp",n.tempDelta.avgDelta,d,o);h.push(p`
        <span class="mc-span-text mc-span-strong">
          ${l.t(v?"summary_temp_cooling":"summary_temp_gain",{delta:b})}
        </span>
      `)}let _=n.visibleSeries.some(v=>v.key==="extract_air_temperature")?n.effectiveMap.extract_air_temperature??[]:[],g=pe({r:_},!1);if(g)h.push(p`
        <span class="mc-span-text">
          ${l.t("summary_room_span",{min:$("temp",g.min,d,o),max:$("temp",g.max,d,o)})}
        </span>
      `);else{let v=n.visibleSeries.some(w=>w.key==="outdoor_air_temperature")?n.effectiveMap.outdoor_air_temperature??[]:[],b=pe({o:v},!1);b&&h.push(p`
          <span class="mc-span-text">
            ${l.t("summary_outdoor_span",{min:$("temp",b.min,d,o),max:$("temp",b.max,d,o)})}
          </span>
        `)}if(h.length>0)return p`
        <div class="mc-summary-row">
          ${h.map((v,b)=>p`
              ${b>0?p`<span class="mc-span-text" aria-hidden="true">·</span>`:y}
              ${v}
            `)}
          ${u?p`<span class="mc-span-text">${u}</span>`:y}
        </div>
      `}if(i==="airflow"){let h=l.t("window_span",{range:l.t(`range_${a}`),min:$("airflow",n.bounds.min,d,o),max:$("airflow",n.bounds.max,d,o)}),_=le(r).length>1;return p`
      <div class="mc-summary-row">
        <span class="mc-span-text">${h}${u}</span>
        ${_?Xe({meta:r,states:t,displayUnit:o,text:l}):y}
      </div>
    `}let f=l.t("window_span",{range:l.t(`range_${a}`),min:$(i,n.bounds.min,d,o,c),max:$(i,n.bounds.max,d,o,c)}),m="";if(!ie(a)&&(i==="co2"||i==="voc"||i==="humidity")&&n.visibleSeries.length>0){let h=n.effectiveMap[n.visibleSeries[0].key]??[],_=rr(h);_&&_.v>n.bounds.min&&(m=l.t("summary_peak",{value:$(i,_.v,d,o,c),time:Se(_.t,a,d,n.endMs)}))}return p`
    <div class="mc-summary-row">
      <span class="mc-span-text">${f}${u}</span>
      ${m?p`<span class="mc-span-text">· ${m}</span>`:y}
    </div>
  `}function Je(e,r){if(r.length===0||e.length<=1)return e;let t=e.filter(i=>!r.includes(i.key));return t.length>0?t:e}function Tr(e){let r={},{meta:t,states:i,renderMetric:a,renderHumidityMode:n,displayUnit:s}=e,c=`${t.scope}|${t.unit_key??""}`,o=e.seriesMetric===a&&e.seriesHumidityMode===n&&e.seriesTargetKey===c,l=Math.max(e.serverNowMs,e.seriesWindowEndMs),d=e.seriesRange==="30d"?xe:ue;for(let u of e.activeSeries){let f=[...e.seriesMap[u.key]??[]];if(o&&f.length>0){let m=he(u,i,t,a,s);if(!m.unavailable&&m.value!==null){let h=f[f.length-1],_=Math.max(l,h.t);if(_-h.t>1e3){let g=!!h.gapAfter||ie(e.seriesRange)&&_-h.t>d;f.push(g?{t:_,v:m.value,gapBefore:!0}:{t:_,v:m.value})}}}r[u.key]=f}return r}function ar(e){let r=Je(e.activeSeries,e.hiddenSeries),t=[e.renderMetric,e.renderHumidityMode,e.metric,e.humidityMode,e.range,e.seriesMetric,e.seriesHumidityMode,e.seriesRange,e.seriesTargetKey,e.seriesWindowStartMs,e.seriesWindowEndMs,e.windowEndMs,e.liveTick,e.hiddenSeries.join(","),e.meta.operation_mode??"",e.lang,e.displayUnit].join("|"),i=e.prevCache;if(i&&i.cacheKey===t&&i.meta===e.meta&&i.seriesMap===e.seriesMap)return i;let{meta:a,renderMetric:n,renderHumidityMode:s,seriesRange:c,lang:o,displayUnit:l}=e,d=Tr(e),u={};for(let S of r)u[S.key]=d[S.key]??[];let f=Object.values(d).some(S=>S.length>0),m=e.seriesWindowStartMs,h=f?e.seriesWindowEndMs:e.windowEndMs;for(let S of Object.values(d))S.length>0&&(h=Math.max(h,S[S.length-1].t));let _=Lt(n,c),g=we(n,a,s),v=Wt(n,a),b=r[0]?.key??"",w=ie(c)&&r.length===1&&!!b&&(u[b]?.some(S=>S.min!==void 0&&S.max!==void 0)??!1),k=Nt(n,u,g,w,l,s),K=Xt(k.ticks),C=k.ticks.reduce((S,M)=>{let A=V(M,K,o);return A.length>S.length?A:S},""),T=ir(u,r.map(S=>S.key)),E=g!==null&&g>=k.min&&g<=k.max?N(g,k):null,B=r.some(S=>S.key==="supply_air_temperature"),P=r.some(S=>S.key==="outdoor_air_temperature"),H=n==="temp"&&B&&P&&(u.supply_air_temperature?.length??0)>=2&&(u.outdoor_air_temperature?.length??0)>0?jt(u.supply_air_temperature??[],u.outdoor_air_temperature??[],m,h,k):{gainPath:"",coolingPath:"",avgDelta:null,mode:"none"},F=w?Yt(u[b]??[],m,h,k):"",D=[];for(let S of r){let M=u[S.key]??[];if(M.length===0)continue;let A=Vt(M,m,h,k,_),O=S.areaFill?Gt(M,m,h,k,_):"",U=M[M.length-1],ee=U&&!U.gapAfter?{xPct:W(U.t,m,h)/q*100,yPct:N(U.v,k)/Y*100}:null;D.push({descriptor:S,linePath:A,areaPath:O,lastPoint:ee})}return{cacheKey:t,meta:a,seriesMap:e.seriesMap,effectiveMap:d,visibleSeries:r,hasPoints:f,startMs:m,endMs:h,stepMode:_,threshold:g,thresholdY:E,thresholdActive:v,showMinMaxEnv:w,yDomain:k,yDecimals:K,widestTick:C,anchorPoints:T,tempDelta:H,minMaxPath:F,seriesItems:D,xTicks:er(m,h,c,o),midnightMarkers:tr(m,h,c,o),bounds:f?pe(u,w):null}}function Rr(e){let{meta:r,renderMetric:t,renderHumidityMode:i,seriesRange:a,visibleSeries:n,effectiveMap:s,hoverTimeMs:c,hoverIdx:o,stepMode:l,displayUnit:d,text:u}=e,f=u.lang,m=ne(t,r);if(m&&n.length>=2){let g=[];for(let v of n){let b=Z(s[v.key]??[],c,!1);b!==null&&Number.isFinite(b)&&g.push(b)}if(g.length>=2){let v=Math.max(...g)-Math.min(...g);return u.t("tooltip_spread",{delta:$(t,v,f,d,i)})}return""}let h=new Set(n.map(g=>g.key)),_=(g,v="linear")=>Z(s[g]??[],c,!1,v);if(!m&&t==="airflow"&&h.has("supply_air_flow")&&h.has("extract_air_flow")){let g=_("supply_air_flow",l),v=_("extract_air_flow",l);if(g!==null&&v!==null)return`${u.t("series_balance")}: ${ae("airflow",g-v,f,d)}`}else if(!m&&t==="temp"&&h.has("supply_air_temperature")&&h.has("outdoor_air_temperature")){let g=_("supply_air_temperature"),v=_("outdoor_air_temperature");if(g!==null&&v!==null){let b=g-v;return`${b<-.2?u.common("temp_cooling"):u.common("temp_gain")}: ${ae("temp",b,f,d)}`}}else if(!m&&t==="humidity"&&i==="abs"&&h.has("absolute_humidity_supply_air")&&h.has("absolute_humidity_extract_air")){let g=_("absolute_humidity_supply_air"),v=_("absolute_humidity_extract_air");if(g!==null&&v!==null)return u.t("tooltip_dehum_delta",{delta:ae("abs_humidity",g-v,f,d)})}if(ie(a)&&n.length===1&&o!==null){let g=s[n[0].key]?.[o];if(g&&g.min!==void 0&&g.max!==void 0)return u.t("tooltip_minmax",{min:$(t,g.min,f,d,i),max:$(t,g.max,f,d,i)})}return""}function Pr(e){let{meta:r,renderMetric:t,renderHumidityMode:i,seriesRange:a,geom:n,hoverTimeMs:s,hoverIdx:c,displayUnit:o,text:l}=e,d=l.lang,u=n.visibleSeries.map(m=>({descriptor:m,val:Z(n.effectiveMap[m.key]??[],s,!1,n.stepMode)}));ne(t,r)&&u.sort((m,h)=>m.val===null&&h.val===null?0:m.val===null?1:h.val===null?-1:h.val-m.val);let f=a==="30d"?l.t("tooltip_avg_daily"):a==="7d"?l.t("tooltip_avg_hourly"):"";return{timeText:Se(s,a,d,n.endMs),avgLabel:f,rows:u.map(({descriptor:m,val:h})=>({color:m.color,label:l.seriesLabel(m),formattedValue:$(t,h,d,o,i)})),extraLine:Rr({meta:r,renderMetric:t,renderHumidityMode:i,seriesRange:a,visibleSeries:n.visibleSeries,effectiveMap:n.effectiveMap,hoverTimeMs:s,hoverIdx:c,stepMode:n.stepMode,displayUnit:o,text:l})}}function Hr(e,r,t,i){return p`
    <div class="mc-scrub-dock">
      <div class="mc-scrub-dock-head">
        <span class="mc-scrub-dock-time">
          <span>${e.timeText}</span>
          ${e.avgLabel?p`<span class="mc-scrub-avg-tag">· ${e.avgLabel}</span>`:y}
        </span>
        ${r?p`
                <button
                  type="button"
                  class="mc-scrub-dismiss"
                  aria-label=${t.t("scrub_dismiss")}
                  @click=${i}
                >
                  <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
                </button>
              `:y}
      </div>
      <div class="mc-scrub-dock-items">
        ${e.rows.map(a=>p`
            <span class="mc-scrub-dock-item">
              <span class="mc-tt-dot" style="background:${a.color}"></span>
              <span>${a.label}</span>
              <span class="mc-tt-val">${a.formattedValue}</span>
            </span>
          `)}
        ${e.extraLine?p`<span class="mc-scrub-avg-tag">· ${e.extraLine}</span>`:y}
      </div>
    </div>
  `}function Er(e,r){let i=r>55?`right:clamp(4px, ${Math.max(4,100-r+2).toFixed(1)}%, max(4px, calc(100% - 244px)));left:auto`:`left:clamp(4px, ${Math.max(4,r+2).toFixed(1)}%, max(4px, calc(100% - 244px)));right:auto`;return p`
    <div class="mc-tooltip" data-hover-x=${r.toFixed(2)} style=${i}>
      <span class="mc-tt-time">
        <span>${e.timeText}</span>
        ${e.avgLabel?p`<span class="mc-tt-avg">${e.avgLabel}</span>`:y}
      </span>
      ${e.rows.map(a=>p`
          <span class="mc-tt-row">
            <span class="mc-tt-series">
              <span class="mc-tt-dot" style="background:${a.color}"></span>
              <span class="mc-tt-name">${a.label}</span>
            </span>
            <span class="mc-tt-val">${a.formattedValue}</span>
          </span>
        `)}
      ${e.extraLine?p`<span class="mc-tt-meta">${e.extraLine}</span>`:y}
    </div>
  `}function Ze(e,r){return p`
    <svg
      class="mc-swatch-line ${r?"is-dashed":""}"
      viewBox="0 0 22 6"
      width="22"
      height="6"
      aria-hidden="true"
      style="color:${e}"
    >
      <line
        x1="0"
        y1="3"
        x2="22"
        y2="3"
        stroke="currentColor"
        stroke-width="2.5"
        stroke-linecap=${r?"butt":"round"}
        stroke-dasharray=${r??""}
      />
    </svg>
  `}function Lr(e){let{meta:r,states:t,renderMetric:i,renderHumidityMode:a,seriesRange:n,activeSeries:s,hiddenSeries:c,displayUnit:o,threshold:l,thresholdActive:d,tempDelta:u,hasMinMax:f,text:m,onToggleSeries:h}=e,_=m.lang,g=s.length>1,v=s.filter(k=>!c.includes(k.key)).length,b=!!u.gainPath,w=!!u.coolingPath;return p`
    <div class="mc-legend">
      ${s.map(k=>{let K=c.includes(k.key),C=he(k,t,r,i,o).value,T=C!==null?$(i,C,_,o,a):"",E=m.seriesLabel(k);if(g){let B=!K&&v<=1,P=m.t("series_toggle_aria",{series:E}),I=T?`${P}: ${T}`:P;return p`
            <button
              type="button"
              class="mc-leg-btn ${K?"is-hidden":""}"
              aria-pressed=${K?"false":"true"}
              aria-label=${I}
              ?disabled=${B}
              @click=${()=>h(k.key)}
            >
              ${Ze(k.color,k.dash)}
              <span>${E}</span>
              ${T?p`<span class="mc-leg-val">${T}</span>`:y}
            </button>
          `}return p`
          <span class="mc-leg-item">
            ${Ze(k.color,k.dash)}
            <span>${E}</span>
            ${T?p`<span class="mc-leg-val">${T}</span>`:y}
          </span>
        `})}
      ${b?p`
              <span class="mc-leg-item">
                <span class="mc-swatch-area"></span>
                <span>${m.common("temp_gain")}</span>
                <mv-tooltip
                  text=${m.t("temp_gain_tooltip")}
                  label=${m.t("temp_gain_tooltip_aria")}
                ></mv-tooltip>
              </span>
            `:y}
      ${w?p`
              <span class="mc-leg-item">
                <span class="mc-swatch-area is-cooling"></span>
                <span>${m.common("temp_cooling")}</span>
                <mv-tooltip
                  text=${m.t("temp_cooling_tooltip")}
                  label=${m.t("temp_gain_tooltip_aria")}
                ></mv-tooltip>
              </span>
            `:y}
      ${f?p`
              <span class="mc-leg-item">
                <span class="mc-swatch-minmax"></span>
                <span>
                  ${m.t(n==="30d"?"series_minmax_daily":"series_minmax")}
                </span>
              </span>
            `:y}
      ${l!==null?p`
              <span class="mc-leg-item">
                ${Ze("var(--mc-color-threshold)","5 4")}
                <span>
                  ${m.t(i==="co2"?"threshold_co2":"threshold_humidity",{value:l})}
                </span>
                <mv-tooltip
                  text=${m.t(i==="co2"?d===!1?"threshold_tooltip_co2_inactive":"threshold_tooltip_co2":d===!1?"threshold_tooltip_humidity_inactive":"threshold_tooltip_humidity",{value:l})}
                  label=${m.t(i==="co2"?"threshold_tooltip_co2_aria":"threshold_tooltip_humidity_aria")}
                ></mv-tooltip>
              </span>
            `:y}
    </div>
  `}function sr(e){let{svgUid:r,meta:t,states:i,renderMetric:a,renderHumidityMode:n,seriesRange:s,activeSeries:c,hiddenSeries:o,geom:l,displayUnit:d,isNarrowPlot:u,isStale:f,isLoading:m,switchingTarget:h,hasMetaError:_,recorderUnavailable:g,seriesError:v,scrub:b,text:w,onRetrySeries:k,onToggleSeries:K}=e,C=w.lang,T=Me[a],E=l.visibleSeries[0]?.color??T;if(h&&_)return y;let B=h&&!_;if(g)return p`
      <div class="mc-empty-plot" role="status">
        <ha-icon icon="mdi:database-off-outline" aria-hidden="true"></ha-icon>
        <span>${w.t("recorder_unavailable")}</span>
      </div>
    `;if(v)return be(v,w.common("retry"),k);if((m||B)&&!l.hasPoints)return p`
      <div class="mc-skel-stage" aria-busy="true">
        <div class="mv-skel-box mc-skel-plot"></div>
        <div class="mv-skel-box mc-skel-legend"></div>
      </div>
    `;if(!l.hasPoints)return p`
      <div class="mc-empty-plot" role="status">
        <ha-icon icon="mdi:chart-line-variant" aria-hidden="true"></ha-icon>
        <span>${w.t("no_data")}</span>
      </div>
    `;let{effectiveMap:P,visibleSeries:I,startMs:H,endMs:F,stepMode:D,threshold:S,thresholdY:M,thresholdActive:A,yDomain:O,yDecimals:U,widestTick:ee,anchorPoints:ce,tempDelta:de,minMaxPath:Re,seriesItems:Pe,xTicks:He,midnightMarkers:Qe,bounds:Ee}=l,ge=b.hoverIdx!==null&&b.hoverIdx>=0&&b.hoverIdx<ce.length?b.hoverIdx:null,z=ge!==null?ce[ge].t:null,_e=z!==null?W(z,H,F)/q*100:null,te=ge!==null&&z!==null?Pr({meta:t,renderMetric:a,renderHumidityMode:n,seriesRange:s,geom:l,hoverTimeMs:z,hoverIdx:ge,displayUnit:d,text:w}):null,et=t.name||(t.scope==="house"?w.t("title_house"):w.t("title")),ur=Ee?w.t("aria_plot_with_bounds",{target:et,metric:w.metricTabLabel(a),range:w.t(`range_${s}`),min:$(a,Ee.min,C,d,n),max:$(a,Ee.max,C,d,n)}):w.t("aria_plot",{target:et,metric:w.metricTabLabel(a),range:w.t(`range_${s}`)}),mr=b.hoverAnnounceLive&&te?[`${te.timeText}: ${te.rows.map(x=>`${x.label} ${x.formattedValue}`).join(", ")}`,te.extraLine].filter(Boolean).join(". "):"",tt=`mc-grad-gain-${r}`,rt=`mc-grad-cool-${r}`,it=S!==null?a==="co2"?`${S}${De(C)?"\xA0":" "}ppm`:`${S}${De(C)?"\xA0":""}%`:"";return p`
    <div
      class="mc-chart-stage ${f?"is-stale":""}"
      aria-busy=${f?"true":"false"}
      style="--mc-accent:${T};--mc-minmax-color:${E}"
    >
      ${u&&te?Hr(te,b.hoverPinnedByTouch,w,()=>b.clear()):y}

      <div class="mc-plot-area">
        <div class="mc-chart-shell">
          <span class="mc-y-unit" aria-hidden="true">${d}</span>
          <div class="mc-y-axis" aria-hidden="true">
            <span class="mc-y-sizer">${ee}</span>
            ${O.ticks.map((x,R)=>{let re=N(x,O)/Y*100,Le=R===0?"is-bottom":R===O.ticks.length-1?"is-top":"";return p`
                <span class="mc-y-tick ${Le}" style="top:${re.toFixed(2)}%">
                  ${V(x,U,C)}
                </span>
              `})}
          </div>

          <div
            class="mc-plot-wrap"
            tabindex="0"
            role="application"
            aria-roledescription=${w.t("plot_roledescription")}
            aria-label=${ur}
            @pointerdown=${x=>b.handlePointerDown(x,ce,H,F)}
            @pointermove=${x=>b.handlePointerMove(x,ce,H,F)}
            @pointerup=${x=>b.handlePointerUp(x)}
            @pointerleave=${x=>b.handlePointerLeave(x)}
            @pointercancel=${()=>b.clear()}
            @blur=${()=>b.handleBlur()}
            @keydown=${x=>b.handlePlotKeydown(x,ce)}
          >
            <svg
              class="mc-plot-svg"
              viewBox="0 0 ${q} ${Y}"
              preserveAspectRatio="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id=${tt} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="var(--mv-recovery-color, #10b981)" stop-opacity="0.22" />
                  <stop offset="100%" stop-color="var(--mv-recovery-color, #10b981)" stop-opacity="0.05" />
                </linearGradient>
                <linearGradient id=${rt} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="var(--mv-supply-color, #0288d1)" stop-opacity="0.22" />
                  <stop offset="100%" stop-color="var(--mv-supply-color, #0288d1)" stop-opacity="0.05" />
                </linearGradient>
                ${Pe.map(({descriptor:x,areaPath:R})=>R?G`
                        <linearGradient
                          id=${`mc-grad-area-${r}-${x.key}`}
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop offset="0%" stop-color=${x.color} stop-opacity="0.18" />
                          <stop offset="100%" stop-color=${x.color} stop-opacity="0.02" />
                        </linearGradient>
                      `:y)}
              </defs>

              ${O.ticks.map(x=>{let R=N(x,O).toFixed(2);return G`
                  <line
                    x1="0"
                    x2=${q}
                    y1=${R}
                    y2=${R}
                    stroke="var(--divider-color, rgba(127, 127, 127, 0.2))"
                    stroke-width="1"
                    vector-effect="non-scaling-stroke"
                  />
                `})}

              ${He.map(x=>{if(x.frac<=.02||x.frac>=.98)return y;let R=(x.frac*q).toFixed(2);return G`
                  <line
                    x1=${R}
                    x2=${R}
                    y1="0"
                    y2=${Y}
                    stroke="var(--divider-color, rgba(127, 127, 127, 0.14))"
                    stroke-width="1"
                    stroke-dasharray="2 4"
                    vector-effect="non-scaling-stroke"
                  />
                `})}

              ${Qe.map(x=>{let R=(x.frac*q).toFixed(2);return G`
                  <line
                    x1=${R}
                    x2=${R}
                    y1="0"
                    y2=${Y}
                    stroke="var(--secondary-text-color, #888)"
                    stroke-opacity="0.38"
                    stroke-width="1"
                    stroke-dasharray="3 3"
                    vector-effect="non-scaling-stroke"
                  />
                `})}

              ${de.gainPath?G`<path d=${de.gainPath} fill=${`url(#${tt})`} stroke="none" />`:y}
              ${de.coolingPath?G`<path d=${de.coolingPath} fill=${`url(#${rt})`} stroke="none" />`:y}
              ${Re?G`<path d=${Re} fill="color-mix(in srgb, ${E} 18%, transparent)" stroke="none" />`:y}

              ${M!==null?G`
                      <line
                        x1="0"
                        x2=${q}
                        y1=${M.toFixed(2)}
                        y2=${M.toFixed(2)}
                        stroke="var(--mc-color-threshold)"
                        stroke-opacity=${A===!1?"0.55":"1"}
                        stroke-width="1.5"
                        stroke-dasharray="5 4"
                        vector-effect="non-scaling-stroke"
                      />
                    `:y}

              ${Pe.map(({descriptor:x,linePath:R,areaPath:re})=>G`
                  ${re?G`<path d=${re} fill=${`url(#mc-grad-area-${r}-${x.key})`} stroke="none" />`:y}
                  <path
                    d=${R}
                    fill="none"
                    stroke=${x.color}
                    stroke-width=${x.strokeWidth??2}
                    stroke-dasharray=${x.dash??""}
                    stroke-linejoin="round"
                    stroke-linecap="round"
                    vector-effect="non-scaling-stroke"
                  />
                `)}

              ${z!==null?G`
                      <line
                        x1=${W(z,H,F).toFixed(2)}
                        x2=${W(z,H,F).toFixed(2)}
                        y1="0"
                        y2=${Y}
                        stroke="var(--secondary-text-color, #888)"
                        stroke-width="1"
                        stroke-dasharray="3 3"
                        vector-effect="non-scaling-stroke"
                      />
                    `:y}
            </svg>

            ${z===null?Qe.map(x=>p`
                      <span
                        class="mc-midnight-lbl"
                        style="left:${(x.frac*100).toFixed(2)}%"
                        aria-hidden="true"
                      >
                        ${x.label}
                      </span>
                    `):y}

            ${M!==null&&it&&z===null?p`
                    <span
                      class="mc-threshold-badge ${A===!1?"is-inactive":""}"
                      style="top:${(M/Y*100).toFixed(2)}%"
                      aria-hidden="true"
                    >
                      ${it}
                    </span>
                  `:y}

            ${z===null?Pe.map(({descriptor:x,lastPoint:R})=>R?p`
                          <span
                            class="mc-live-dot"
                            style="left:${R.xPct.toFixed(2)}%;top:${R.yPct.toFixed(2)}%;background:${x.color}"
                            aria-hidden="true"
                          ></span>
                        `:y):y}

            ${z!==null&&_e!==null?I.map(x=>{let R=Z(P[x.key]??[],z,!1,D);if(R===null)return y;let re=N(R,O)/Y*100;return p`
                      <span
                        class="mc-dot-marker"
                        style="left:${_e.toFixed(2)}%;top:${re.toFixed(2)}%;background:${x.color}"
                      ></span>
                    `}):y}

            ${!u&&te&&_e!==null?Er(te,_e):y}
          </div>
          <span class="mv-sr-only" aria-live="polite" aria-atomic="true">${mr}</span>

          <div class="mc-x-wrap" aria-hidden="true">
            <div class="mc-x-ticks">
              ${He.map(x=>p`
                  <span
                    class="mc-x-tick ${x.align==="end"?"is-end":""}"
                    style="left:${(x.frac*100).toFixed(1)}%"
                  ></span>
                `)}
            </div>
            <div class="mc-x-axis">
              ${He.map(x=>{let R=`is-${x.align}`,re=x.isSecondary?"is-quarter":"",Le=x.align==="mid"?`left:${(x.frac*100).toFixed(2)}%`:"";return p`
                  <span class="mc-x-lbl ${R} ${re}" style=${Le}>
                    ${x.label}
                  </span>
                `})}
            </div>
          </div>
        </div>
      </div>

      ${Lr({meta:t,states:i,renderMetric:a,renderHumidityMode:n,seriesRange:s,activeSeries:c,hiddenSeries:o,displayUnit:d,threshold:S,thresholdActive:A,tempDelta:de,hasMinMax:!!Re,text:w,onToggleSeries:K})}
    </div>
  `}var $e=class{constructor(r,t){this.hoverIdx=null;this.hoverPinnedByTouch=!1;this.hoverAnnounceLive=!1;this._touchTapCandidateIdx=null;this._outsideListening=!1;this._onOutsidePointerDown=r=>{let t=this._host.shadowRoot?.querySelector(".mc-plot-wrap"),i=this._host.shadowRoot?.querySelector(".mc-scrub-dock"),a=typeof r.composedPath=="function"?r.composedPath():[];(!t||!a.includes(t))&&(!i||!a.includes(i))&&this.clear()};this._onWindowResize=()=>{this.hoverIdx!==null&&!this._isNarrowPlot()&&this.syncTooltipPosition()};this._host=r,this._isNarrowPlot=t,r.addController(this)}hostUpdated(){this.hoverIdx!==null&&!this._isNarrowPlot()&&this.syncTooltipPosition()}hostDisconnected(){this.clear(!1)}clear(r=!0){let t=this.hoverIdx!==null||this.hoverPinnedByTouch||this.hoverAnnounceLive||this._touchTapCandidateIdx!==null;this.hoverIdx=null,this.hoverPinnedByTouch=!1,this.hoverAnnounceLive=!1,this._touchTapCandidateIdx=null,this._removeOutsideListeners(),t&&r&&this._host.requestUpdate()}handlePointerDown(r,t,i,a){let n=this._resolvePointerIndex(r,t,i,a);n!==null&&(r.pointerType==="touch"?(this._touchTapCandidateIdx=this.hoverPinnedByTouch&&this.hoverIdx===n?n:null,this.hoverPinnedByTouch=!0,this.hoverAnnounceLive=!0,this.hoverIdx=n,this._addOutsideListeners()):(this.hoverPinnedByTouch=!1,this.hoverAnnounceLive=!1,this._touchTapCandidateIdx=null,this._removeOutsideListeners(),this.hoverIdx=n),this._host.requestUpdate())}handlePointerMove(r,t,i,a){if(r.pointerType==="touch"&&r.buttons===0)return;let n=this._resolvePointerIndex(r,t,i,a);n!==null&&(r.pointerType==="touch"&&n!==this._touchTapCandidateIdx&&(this._touchTapCandidateIdx=null),this.hoverAnnounceLive=!1,this.hoverIdx=n,this._host.requestUpdate())}handlePointerUp(r){if(r.pointerType==="touch"&&this._touchTapCandidateIdx!==null){this.clear();return}this._touchTapCandidateIdx=null}handlePointerLeave(r){r.pointerType!=="touch"&&this.clear()}handleBlur(){this.hoverPinnedByTouch||this.clear()}handlePlotKeydown(r,t){if(t.length===0)return;if(r.key==="Escape"){this.clear();return}if(r.key==="Home"){r.preventDefault(),this.hoverAnnounceLive=!0,this.hoverIdx=0,this._host.requestUpdate();return}if(r.key==="End"){r.preventDefault(),this.hoverAnnounceLive=!0,this.hoverIdx=t.length-1,this._host.requestUpdate();return}let i=r.shiftKey?10:1;r.key==="ArrowLeft"?(r.preventDefault(),this.hoverAnnounceLive=!0,this.hoverIdx=this.hoverIdx===null?t.length-1:Math.max(0,this.hoverIdx-i),this._host.requestUpdate()):r.key==="ArrowRight"&&(r.preventDefault(),this.hoverAnnounceLive=!0,this.hoverIdx=this.hoverIdx===null?0:Math.min(t.length-1,this.hoverIdx+i),this._host.requestUpdate())}syncTooltipPosition(){let r=this._host.shadowRoot?.querySelector(".mc-plot-wrap"),t=this._host.shadowRoot?.querySelector(".mc-tooltip");if(!r||!t)return;let i=r.getBoundingClientRect().width,a=t.getBoundingClientRect().width;if(i<=0||a<=0)return;let n=Number(t.dataset.hoverX??"0");if(!Number.isFinite(n))return;let s=4,c=10,o=n/100*i,l=Math.max(s,i-a-s);if(n>55){let d=i-o+c,u=Math.max(s,Math.min(l,d));t.style.right=`${Math.round(u)}px`,t.style.left="auto"}else{let d=o+c,u=Math.max(s,Math.min(l,d));t.style.left=`${Math.round(u)}px`,t.style.right="auto"}}_resolvePointerIndex(r,t,i,a){if(t.length===0)return null;let n=r.currentTarget;if(!n)return null;let s=n.getBoundingClientRect();if(s.width<=0)return null;let c=Math.max(0,Math.min(1,(r.clientX-s.left)/s.width)),o=i+c*(a-i);return Bt(t,o)}_addOutsideListeners(){this._outsideListening||typeof document>"u"||(this._outsideListening=!0,document.addEventListener("pointerdown",this._onOutsidePointerDown,!0),typeof window<"u"&&window.addEventListener("resize",this._onWindowResize,{passive:!0}))}_removeOutsideListeners(){!this._outsideListening||typeof document>"u"||(this._outsideListening=!1,document.removeEventListener("pointerdown",this._onOutsidePointerDown,!0),typeof window<"u"&&window.removeEventListener("resize",this._onWindowResize))}};var Dr=6e4,ke=class{constructor(r,t){this.seriesMap={};this.loadingSeries=!1;this.recorderUnavailable=!1;this.seriesError=null;this.seriesMetric="airflow";this.seriesHumidityMode="rh";this.seriesRange="24h";this.seriesTargetKey="";this._fetchedSeriesKey="";this._inFlightSeriesKey="";this._seriesSeq=0;this._lastDisplayUnit="";this._onVisibilityChange=()=>{typeof document>"u"||document.hidden||!this._cb.getMeta()?.found||this.loadingSeries||this._cb.serverNowMs()-this.seriesWindowEndMs>=Dr&&this.fetchSeries(!0)};this._host=r,this._cb=t;let i=Date.now();this.windowEndMs=i,this.windowStartMs=i-24*36e5,this.seriesWindowEndMs=this.windowEndMs,this.seriesWindowStartMs=this.windowStartMs,this._poll=new Ct(r),r.addController(this)}hostConnected(){typeof document<"u"&&document.addEventListener("visibilitychange",this._onVisibilityChange),this._poll.running||this._poll.ensure(()=>{this._cb.getMeta()?.found&&(typeof document>"u"||!document.hidden)&&this.fetchSeries(!0)},Pt),this._cb.getMeta()?.found&&this.fetchSeries(!1)}hostDisconnected(){typeof document<"u"&&document.removeEventListener("visibilitychange",this._onVisibilityChange),this._seriesSeq+=1,this._inFlightSeriesKey="",this.loadingSeries=!1,this._poll.stop()}reset(r){this._seriesSeq+=1,this.seriesMap={},this._fetchedSeriesKey="",this._inFlightSeriesKey="",r?.clearTargetKey&&(this.seriesTargetKey=""),this.loadingSeries=!1,this.recorderUnavailable=!1,this.seriesError=null,this._cb.onSeriesChanged(),this._host.requestUpdate()}clearForRetry(){this.seriesError=null,this.recorderUnavailable=!1,this._fetchedSeriesKey="",this._inFlightSeriesKey="",this._host.requestUpdate()}syncDisplayUnit(r){let t=this._cb.getMeta();if(!t?.found)return;let i=this._cb.getEffectiveHumidityMode(t),a=oe(this._cb.getMetric(),t,r.states,i,r.config?.unit_system?.temperature);this._lastDisplayUnit&&a!==this._lastDisplayUnit?(this._lastDisplayUnit=a,this.fetchSeries(!1)):this._lastDisplayUnit=a}async fetchSeries(r){let t=this._cb.getHass(),i=this._cb.getMeta();if(!t||typeof t.callWS!="function"||!i?.found)return;let a=this._cb.getMetric(),n=this._cb.getRange(),s=this._cb.getEffectiveHumidityMode(i),c=j(a,i,s),o=c.map(_=>J(_,i)).filter(_=>!!_),l=`${i.scope}|${i.unit_key??""}`,d=oe(a,i,t.states,s,t.config?.unit_system?.temperature);if(this._lastDisplayUnit=d,o.length===0){this._seriesSeq+=1,this.seriesMap={},this.seriesMetric=a,this.seriesHumidityMode=s,this.seriesRange=n,this.seriesTargetKey=l,this._fetchedSeriesKey=`${l}|${a}|${s}|${n}||${d}`,this._inFlightSeriesKey="",this.loadingSeries=!1,this.recorderUnavailable=!1,this.seriesError=null,this._cb.onSeriesChanged(),this._host.requestUpdate();return}let u=`${l}|${a}|${s}|${n}|${o.join(",")}|${d}`;if(!r&&u===this._fetchedSeriesKey){(this._inFlightSeriesKey!==""||this.loadingSeries)&&(this._seriesSeq+=1,this._inFlightSeriesKey="",this.loadingSeries=!1,this.windowStartMs=this.seriesWindowStartMs,this.windowEndMs=this.seriesWindowEndMs,this._host.requestUpdate());return}if(!r&&u===this._inFlightSeriesKey)return;(this.seriesError!==null||this.recorderUnavailable)&&(this._fetchedSeriesKey=""),this._inFlightSeriesKey=u;let f=++this._seriesSeq;this.loadingSeries=!0,this.recorderUnavailable=!1,this.seriesError=null,this._cb.onBeforeFetch();let m=this._cb.serverNowMs(),h=m-Et[n]*36e5;this.windowStartMs=h,this.windowEndMs=m,this._host.requestUpdate();try{let _={};if(ie(n)){let g=n==="30d"?"day":"hour",v=n==="30d"?xe:ue,b={type:"recorder/statistics_during_period",start_time:new Date(h).toISOString(),end_time:new Date(m).toISOString(),statistic_ids:o,period:g,types:["mean","min","max","state"]},w=Kt(a,i,t.states,s);w&&(b.units=w);let k=await t.callWS(b);if(f!==this._seriesSeq)return;for(let K of c){let C=J(K,i);C&&(_[K.key]=At(k,C,v))}}else{let g=await t.callWS({type:"history/history_during_period",start_time:new Date(h).toISOString(),end_time:new Date(m).toISOString(),entity_ids:o,include_start_time_state:!0,minimal_response:!0,no_attributes:!0,significant_changes_only:!1});if(f!==this._seriesSeq)return;for(let v of c){let b=J(v,i);b&&(_[v.key]=Ut(Ft(g,b,h),ze))}}this._fetchedSeriesKey=u,this.seriesMetric=a,this.seriesHumidityMode=s,this.seriesRange=n,this.seriesTargetKey=l,this.seriesWindowStartMs=h,this.seriesWindowEndMs=m,this.seriesMap=_,this._cb.onSeriesChanged()}catch(_){if(f!==this._seriesSeq)return;this._fetchedSeriesKey=u,this.seriesMetric=a,this.seriesHumidityMode=s,this.seriesRange=n,this.seriesTargetKey=l,this.seriesWindowStartMs=h,this.seriesWindowEndMs=m,this.seriesMap={},this._cb.onSeriesChanged(),qt(_)?this.recorderUnavailable=!0:this.seriesError=ye(_,void 0,this._cb.getLang())}finally{f===this._seriesSeq&&(this._inFlightSeriesKey="",this.loadingSeries=!1,this._host.requestUpdate())}}};var lr=Fe`
  .mv-select {
    appearance: none;
    -webkit-appearance: none;
    box-sizing: border-box;
    min-height: 40px;
    height: 40px;
    padding-block: 0;
    padding-inline: 12px 36px;
    border-radius: var(--mv-radius-m, 10px);
    border: 1px solid var(--mv-border-strong, rgba(127, 127, 127, 0.36));
    background-color: var(--mv-surface-subtle, rgba(127, 127, 127, 0.08));
    background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%2378828e' stroke-width='2.25' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E");
    background-repeat: no-repeat;
    background-position: right 11px center;
    background-size: 16px 16px;
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-m, 0.875rem);
    font-weight: 500;
    line-height: 1.25;
    cursor: pointer;
    transition: border-color 0.15s ease, background-color 0.15s ease;
  }

  .mv-select:dir(rtl),
  :host(:dir(rtl)) .mv-select {
    background-position: left 11px center;
  }

  .mv-select:hover:not(:disabled) {
    border-color: var(--primary-color, #03a9f4);
  }

  .mv-select:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-select {
      transition: none;
    }
  }
`,cr=Fe`
  :host {
    /* Contrast-safe chart series strokes derived from MV_TOKENS (>= 3.5:1 in Light & Dark) */
    --mc-color-supply: var(--mv-supply-accent);
    --mc-color-extract: var(--mv-extract-accent);
    --mc-color-outdoor: var(--mv-outdoor-accent);
    --mc-color-exhaust: var(--mv-exhaust-accent);
    --mc-color-recovery: var(--mv-recovery-accent);
    --mc-color-co2: var(--mv-co2-accent);
    --mc-color-voc: var(--mv-voc-accent);
    --mc-color-threshold: var(--mv-warn-accent);
    /* WCAG AA multi-room comparison palette (>= 3.5:1 in Light & Dark, distinct hues) */
    --mc-room-0: var(--mc-color-supply);
    --mc-room-1: var(--mc-color-extract);
    --mc-room-2: var(--mc-color-recovery);
    --mc-room-3: var(--mc-color-co2);
    --mc-room-4: var(--mc-color-voc);
    --mc-room-5: var(--mc-color-outdoor);
    --mc-room-6: color-mix(in srgb, #dc2626 80%, var(--primary-text-color, #1f2933));
    --mc-room-7: var(--mc-color-exhaust);
    --mc-plot-height: 168px;
  }

  ha-card {
    overflow-anchor: none;
  }

  .mc-tabpanel {
    display: flex;
    flex-direction: column;
    gap: var(--mv-stack-gap, 12px);
  }

  .mc-header-right {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    max-width: 100%;
  }

  .mc-unit-select {
    min-height: 34px;
    height: 34px;
    padding-inline: 10px 30px;
    font-size: var(--mv-font-xs);
    max-width: 210px;
  }

  .mc-unit-pills .mv-seg-btn {
    min-height: 28px;
    padding-inline: 9px;
    max-width: 150px;
  }

  .mc-unit-pill-text {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mc-unit-offline-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--error-color, #e53935);
    flex-shrink: 0;
  }

  /* ── Metric Tabs ────────────────────────────────────────────────────────── */
  .mc-tabs {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(92px, 1fr));
    gap: 5px;
  }

  .mc-tab {
    appearance: none;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 3px;
    min-width: 0;
    margin: 0;
    padding: 6px 8px;
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
    color: var(--primary-text-color);
    font-family: inherit;
    line-height: 1.25;
    cursor: pointer;
    text-align: start;
    transition: border-color 0.15s ease, background-color 0.15s ease, box-shadow 0.15s ease;
  }

  .mc-tab:hover {
    background: var(--mv-hover-bg);
  }

  .mc-tab.is-active {
    border-color: color-mix(in srgb, var(--mc-accent, var(--primary-color, #03a9f4)) 72%, transparent);
    background: color-mix(in srgb, var(--mc-accent, var(--primary-color, #03a9f4)) 11%, transparent);
    box-shadow: inset 0 -2px 0 var(--mc-accent, var(--primary-color, #03a9f4));
  }

  .mc-tab-label {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    max-width: 100%;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    line-height: 1.25;
  }

  .mc-tab.is-active .mc-tab-label {
    color: var(--primary-text-color);
  }

  .mc-tab-label ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    --mdc-icon-size: 14px;
    line-height: 1;
    transform: translateY(-1px);
    flex-shrink: 0;
  }

  .mc-tab.is-active .mc-tab-label ha-icon {
    color: var(--mc-accent, var(--primary-color, #03a9f4));
  }

  .mc-tab-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mc-tab-val {
    font-size: var(--mv-font-s);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color);
    line-height: 1.25;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mc-tab-val.is-muted {
    color: var(--mv-subtle-muted);
    font-weight: 600;
  }

  /* ── Toolbar (Summary + Range Switcher + More-Info) ─────────────────────── */
  .mc-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
  }

  .mc-meta-summary {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
    flex: 1 1 170px;
  }

  .mc-single-live {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    font-size: var(--mv-font-m);
    font-weight: 700;
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
    line-height: 1.25;
    --mdc-icon-size: 16px;
  }

  .mc-single-live ha-icon {
    color: var(--mc-accent, var(--primary-color, #03a9f4));
    flex-shrink: 0;
  }

  .mc-summary-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 8px;
    min-width: 0;
  }

  .mc-span-text {
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
    line-height: 1.3;
  }

  .mc-span-strong {
    font-weight: 600;
    color: var(--primary-text-color);
  }

  .mc-threshold-text {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
    line-height: 1.3;
  }

  .mc-controls {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    margin-inline-start: auto;
    flex-shrink: 0;
  }

  .mc-ranges .mv-seg-btn,
  .mc-hum-mode .mv-seg-btn {
    min-height: 30px;
    padding-inline: 8px;
  }

  /* ── Docked Scrub Readout (Narrow / Mobile) ─────────────────────────────── */
  .mc-scrub-dock {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 7px 10px;
    margin-bottom: 6px;
    border-radius: var(--mv-radius-s);
    border: 1px solid var(--mv-border-strong);
    background: var(--mv-surface-subtle);
    font-size: var(--mv-font-xs);
    line-height: 1.35;
    color: var(--primary-text-color);
  }

  .mc-scrub-dock-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .mc-scrub-dock-time {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    font-weight: 600;
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .mc-scrub-avg-tag {
    font-size: var(--mv-font-xs);
    font-weight: 500;
    color: var(--mv-subtle-muted);
  }

  .mc-scrub-dismiss {
    appearance: none;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 26px;
    height: 26px;
    padding: 0;
    border-radius: var(--mv-radius-s);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-card);
    color: var(--primary-text-color);
    --mdc-icon-size: 15px;
    cursor: pointer;
    flex-shrink: 0;
  }

  .mc-scrub-dismiss:hover {
    border-color: var(--primary-color, #03a9f4);
  }

  .mc-scrub-dock-items {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 3px 10px;
    font-variant-numeric: tabular-nums;
  }

  .mc-scrub-dock-item {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    white-space: nowrap;
  }

  /* ── SVG Plot Stage (Zero-CLS) ──────────────────────────────────────────── */
  .mc-plot-area {
    position: relative;
    min-height: calc(var(--mc-plot-height) + 28px);
  }

  .mc-chart-stage.is-stale .mc-chart-shell {
    opacity: 0.48;
    pointer-events: none;
  }

  .mc-chart-shell {
    display: grid;
    grid-template-columns: max-content 1fr;
    grid-template-rows: auto var(--mc-plot-height) 24px;
    column-gap: 8px;
    row-gap: 3px;
    align-items: stretch;
    transition: opacity 0.12s ease;
  }

  .mc-y-unit {
    grid-column: 1;
    grid-row: 1;
    text-align: end;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--secondary-text-color);
    line-height: 1.1;
    user-select: none;
  }

  .mc-y-axis {
    grid-column: 1;
    grid-row: 2;
    position: relative;
    height: var(--mc-plot-height);
    min-width: 28px;
    user-select: none;
  }

  .mc-y-sizer {
    display: block;
    height: 0;
    overflow: hidden;
    visibility: hidden;
    font-size: var(--mv-font-xs);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .mc-y-tick {
    position: absolute;
    inset-inline-end: 0;
    transform: translateY(-50%);
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
    line-height: 1;
    white-space: nowrap;
  }

  .mc-y-tick.is-top {
    transform: translateY(-25%);
  }

  .mc-y-tick.is-bottom {
    transform: translateY(-75%);
  }

  .mc-plot-wrap {
    grid-column: 2;
    grid-row: 2;
    position: relative;
    height: var(--mc-plot-height);
    border-radius: var(--mv-radius-s);
    overflow: visible;
    touch-action: pan-y;
    cursor: crosshair;
  }

  .mc-plot-svg {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: var(--mv-radius-s);
    background: color-mix(in srgb, var(--mv-surface-subtle) 72%, transparent);
    border: 1px solid var(--mv-divider);
    box-sizing: border-box;
  }

  .mc-midnight-lbl {
    position: absolute;
    top: 4px;
    transform: translateX(-50%);
    padding: 1px 5px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--mv-surface-card) 86%, transparent);
    border: 1px solid var(--mv-divider);
    font-size: var(--mv-font-xs);
    font-weight: 500;
    line-height: 1.15;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    pointer-events: none;
    z-index: 2;
  }

  .mc-threshold-badge {
    position: absolute;
    inset-inline-end: 6px;
    transform: translateY(-50%);
    padding: 1px 5px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--mv-surface-card) 90%, transparent);
    border: 1px solid color-mix(in srgb, var(--mc-color-threshold) 55%, transparent);
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.15;
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    pointer-events: none;
    z-index: 2;
  }

  .mc-threshold-badge.is-inactive {
    border-style: dashed;
    border-color: var(--mv-border-strong);
    color: var(--mv-subtle-muted);
  }

  .mc-x-wrap {
    grid-column: 2;
    grid-row: 3;
    width: 100%;
    user-select: none;
  }

  .mc-x-ticks {
    position: relative;
    width: 100%;
    height: 4px;
  }

  .mc-x-tick {
    position: absolute;
    top: 0;
    width: 1px;
    height: 4px;
    background: var(--mv-border-strong);
  }

  .mc-x-tick.is-end {
    transform: translateX(-1px);
  }

  .mc-x-axis {
    position: relative;
    width: 100%;
    height: 16px;
    margin-top: 3px;
    font-size: var(--mv-font-xs);
    line-height: 1.25;
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .mc-x-lbl {
    position: absolute;
    top: 0;
    white-space: nowrap;
  }

  .mc-x-lbl.is-start {
    left: 0;
  }

  .mc-x-lbl.is-mid {
    transform: translateX(-50%);
  }

  .mc-x-lbl.is-end {
    right: 0;
  }

  .mc-live-dot {
    position: absolute;
    box-sizing: border-box;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    border: 1.5px solid var(--mv-surface-card);
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.2);
    transform: translate(-50%, -50%);
    pointer-events: none;
    z-index: 2;
  }

  .mc-dot-marker {
    position: absolute;
    box-sizing: border-box;
    width: 11px;
    height: 11px;
    border-radius: 50%;
    border: 2px solid var(--mv-surface-card);
    box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.25);
    transform: translate(-50%, -50%);
    pointer-events: none;
    z-index: 3;
  }

  .mc-tooltip {
    position: absolute;
    top: 6px;
    z-index: 6;
    display: flex;
    flex-direction: column;
    gap: 3px;
    box-sizing: border-box;
    pointer-events: none;
    min-width: min(156px, calc(100% - 16px));
    max-width: min(236px, calc(100% - 16px));
    padding: 8px 10px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-card);
    border: 1px solid var(--mv-border-strong);
    box-shadow: 0 4px 14px rgba(0, 0, 0, 0.22);
    font-size: var(--mv-font-xs);
    line-height: 1.35;
    color: var(--primary-text-color);
  }

  .mc-tt-time {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    color: var(--secondary-text-color);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    padding-bottom: 3px;
    border-bottom: 1px solid var(--mv-divider);
  }

  .mc-tt-avg {
    font-weight: 500;
    color: var(--mv-subtle-muted);
    white-space: nowrap;
  }

  .mc-tt-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-variant-numeric: tabular-nums;
  }

  .mc-tt-series {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    color: var(--secondary-text-color);
  }

  .mc-tt-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mc-tt-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .mc-tt-val {
    font-weight: 700;
    color: var(--primary-text-color);
    white-space: nowrap;
  }

  .mc-tt-meta {
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
    padding-top: 2px;
    border-top: 1px solid var(--mv-divider);
  }

  /* ── Interactive Legend ─────────────────────────────────────────────────── */
  .mc-legend {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px 14px;
    padding-top: 10px;
    margin-bottom: -2px;
    border-top: 1px solid var(--mv-divider);
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    line-height: 1.35;
  }

  .mc-leg-item {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-weight: 500;
  }

  button.mc-leg-btn {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 26px;
    margin: 0;
    padding: 3px 6px 2px;
    border-radius: var(--mv-radius-s);
    border: 1px solid transparent;
    background: transparent;
    color: var(--secondary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    font-weight: 500;
    line-height: 1.25;
    cursor: pointer;
    transition: background-color 0.15s ease, border-color 0.15s ease, color 0.15s ease;
  }

  button.mc-leg-btn:hover:not(:disabled) {
    background: var(--mv-hover-bg);
    border-color: var(--mv-divider);
    color: var(--primary-text-color);
  }

  button.mc-leg-btn:disabled {
    cursor: default;
  }

  button.mc-leg-btn.is-hidden {
    color: var(--mv-subtle-muted);
    text-decoration: line-through;
  }

  button.mc-leg-btn.is-hidden .mc-swatch-line {
    opacity: 0.35;
  }

  .mc-leg-val {
    font-weight: 600;
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  button.mc-leg-btn.is-hidden .mc-leg-val {
    color: var(--mv-subtle-muted);
  }

  .mc-swatch-line {
    display: block;
    width: 22px;
    height: 6px;
    flex-shrink: 0;
    overflow: visible;
  }

  .mc-swatch-area {
    width: 12px;
    height: 10px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--mv-recovery-color, #10b981) 22%, transparent);
    border: 1px solid color-mix(in srgb, var(--mc-color-recovery) 68%, transparent);
    flex-shrink: 0;
  }

  .mc-swatch-area.is-cooling {
    background: color-mix(in srgb, var(--mv-supply-color, #0288d1) 22%, transparent);
    border-color: color-mix(in srgb, var(--mc-color-supply) 68%, transparent);
  }

  .mc-swatch-minmax {
    width: 12px;
    height: 10px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--mc-minmax-color, var(--mc-accent, var(--mv-supply-color, #0288d1))) 22%, transparent);
    border: 1px solid color-mix(in srgb, var(--mc-minmax-color, var(--mc-accent, var(--mv-supply-color, #0288d1))) 58%, transparent);
    flex-shrink: 0;
  }

  .mc-empty-plot {
    min-height: calc(var(--mc-plot-height) + 28px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    border-radius: var(--mv-radius-s);
    border: 1px dashed var(--mv-divider);
    background: color-mix(in srgb, var(--mv-surface-subtle) 55%, transparent);
    color: var(--mv-subtle-muted);
    font-size: var(--mv-font-s);
    text-align: center;
    box-sizing: border-box;
    gap: 8px;
  }

  .mc-skel-tabs {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 6px;
  }

  .mc-skel-tab {
    height: 48px;
  }

  .mc-skel-stage {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-height: calc(var(--mc-plot-height) + 64px);
  }

  .mc-skel-plot {
    height: calc(var(--mc-plot-height) + 28px);
  }

  .mc-skel-legend {
    height: 24px;
    width: 65%;
  }

  @container (min-width: 680px) {
    .mc-chart-stage,
    .mc-empty-plot,
    .mc-skel-stage {
      --mc-plot-height: 216px;
    }
  }

  /* Balanced 2-row tab grids on narrow cards (zero empty orphan holes for 5/6 tabs). */
  @container (max-width: 520px) {
    .mc-tabs[data-count="5"],
    .mc-tabs[data-count="7"] {
      grid-template-columns: repeat(6, minmax(0, 1fr));
    }
    .mc-tabs[data-count="5"] > .mc-tab:nth-child(-n + 3),
    .mc-tabs[data-count="7"] > .mc-tab:nth-child(-n + 3) {
      grid-column: span 2;
    }
    .mc-tabs[data-count="5"] > .mc-tab:nth-child(n + 4),
    .mc-tabs[data-count="7"] > .mc-tab:nth-child(n + 4) {
      grid-column: span 3;
    }
    .mc-tabs[data-count="6"] {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    .mc-tabs[data-count="4"] {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @container (max-width: 460px) {
    .mc-controls {
      width: 100%;
      justify-content: flex-end;
      margin-inline-start: 0;
    }
    .mc-unit-select {
      max-width: 100%;
    }
  }

  @container (max-width: 340px) {
    .mc-x-lbl.is-quarter {
      display: none;
    }
    .mc-tabs[data-count="5"],
    .mc-tabs[data-count="6"],
    .mc-tabs[data-count="7"] {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
    .mc-tabs[data-count="5"] > .mc-tab:nth-child(-n + 3),
    .mc-tabs[data-count="5"] > .mc-tab:nth-child(n + 4),
    .mc-tabs[data-count="7"] > .mc-tab:nth-child(-n + 3),
    .mc-tabs[data-count="7"] > .mc-tab:nth-child(n + 4) {
      grid-column: auto;
    }
    .mc-tabs[data-count="5"] > .mc-tab:last-child,
    .mc-tabs[data-count="7"] > .mc-tab:last-child {
      grid-column: 1 / -1;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mc-tab,
    .mc-chart-shell,
    button.mc-leg-btn {
      transition: none;
    }
  }
`;var Te=lt("meltem-climate-chart-card"),Ir=["6h","24h","7d","30d"],Fr=0;function Ar(e){return e==="airflow"||e==="temp"||e==="co2"||e==="voc"||e==="humidity"||e==="hrv"||e==="thermal"}function Ur(e){return e==="6h"||e==="24h"||e==="7d"||e==="30d"}function Kr(e){if(!e||typeof e!="object")return{};let r={};typeof e.type=="string"&&(r.type=e.type),(e.scope==="room"||e.scope==="house")&&(r.scope=e.scope);let t=Ke(e.unit);t&&(r.unit=t);let i=Ke(e.entity);return i&&(r.entity=i),Ar(e.default_metric)&&(r.default_metric=e.default_metric),Ur(e.default_range)&&(r.default_range=e.default_range),typeof e.show_header=="boolean"&&(r.show_header=e.show_header),typeof e.show_unit_selector=="boolean"&&(r.show_unit_selector=e.show_unit_selector),typeof e.show_profile_badge=="boolean"&&(r.show_profile_badge=e.show_profile_badge),typeof e.compact_title=="boolean"&&(r.compact_title=e.compact_title),typeof e.language=="string"&&e.language.trim()&&(r.language=e.language.trim()),r}var dr=class extends ct{constructor(){super();this._lastWatchKey="";this._hasConfig=!1;this._metricChosenByUser=!1;this._cachedMetaRef=null;this._cachedWatchEntityIds=[];this._plotCache=null;this._onExternalSelectUnit=t=>{if(this._config.show_unit_selector!==!0)return;let i=t.detail,a=typeof i?.unitKey=="string"?i.unitKey.trim():"";if(!(!a||!(this._ctrl.data?.available_units??[]).some(s=>s.key===a))&&(this._selectTarget(a),i?.scroll!==!1&&typeof this.scrollIntoView=="function")){let s=typeof window<"u"&&typeof window.matchMedia=="function"&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;this.scrollIntoView({behavior:s?"auto":"smooth",block:"nearest"})}};this._svgUid=++Fr,this._config={},this._metric="airflow",this._humidityMode="rh",this._range="24h",this._selectedTarget=null,this._switchingTarget=!1,this._hiddenSeries=[],this._liveTick=0,this._isNarrowPlot=!1,this._isWideHeader=!1,this._ctrl=new _t(this,{subscribeType:"meltem_ventilation/subscribe_climate_history_meta",fallbackType:"meltem_ventilation/climate_history_meta",getParams:()=>this._buildWsParams(),getWatchKey:()=>this._computeWatchKey(),onData:t=>this._handleMetaData(t)}),this._scrub=new $e(this,()=>this._isNarrowPlot),this._series=new ke(this,{getHass:()=>this._ctrl.hass,getMeta:()=>this._ctrl.data,getMetric:()=>this._metric,getRange:()=>this._range,getEffectiveHumidityMode:t=>this._effectiveHumidityMode(t),getLang:()=>this._lang(),serverNowMs:()=>this._ctrl.serverNowMs(),onBeforeFetch:()=>this._scrub.clear(!1),onSeriesChanged:()=>{this._plotCache=null}}),new Mt(this,t=>{this._isNarrowPlot=t<480,this._isWideHeader=t>=680})}static{this.styles=[ut,ht,mt,pt,gt,ft,lr,cr]}static{this.properties={_config:{state:!0},_metric:{state:!0},_humidityMode:{state:!0},_range:{state:!0},_selectedTarget:{state:!0},_switchingTarget:{state:!0},_hiddenSeries:{state:!0},_liveTick:{state:!0},_isNarrowPlot:{state:!0},_isWideHeader:{state:!0}}}static getStubConfig(){return Te.stubConfig()}static getConfigForm(){return Te.configForm?.()??{}}connectedCallback(){super.connectedCallback(),typeof window<"u"&&window.addEventListener(Ue,this._onExternalSelectUnit)}disconnectedCallback(){super.disconnectedCallback(),typeof window<"u"&&window.removeEventListener(Ue,this._onExternalSelectUnit),this._switchingTarget=!1}setConfig(t){let i=this._config,a=!this._hasConfig,n=this._metric,s=this._range;this._hasConfig=!0,this._config=Kr(t),this._config.default_metric&&(a||this._config.default_metric!==i.default_metric)&&(this._metric=this._config.default_metric,this._metricChosenByUser=!1,this._hiddenSeries=[]),this._config.default_range&&(a||this._config.default_range!==i.default_range)&&(this._range=this._config.default_range);let o=this._config.show_unit_selector!==!0&&this._selectedTarget!==null||i.scope!==this._config.scope||i.unit!==this._config.unit||i.entity!==this._config.entity;if(o&&(this._scrub.clear(),this._selectedTarget=null,this._switchingTarget=!1,this._hiddenSeries=[],this._series.reset({clearTargetKey:!0})),this._ctrl.resetForConfig(o),!o&&this._ctrl.data?.found){let l=le(this._ctrl.data);l.length>0&&!l.includes(this._metric)&&(this._metric=l[0],this._hiddenSeries=[]),(this._metric!==n||this._range!==s)&&(this._scrub.clear(),this._series.fetchSeries(!1))}}set hass(t){if(this._ctrl.setHass(t),t){let i=this._computeWatchKey();i!==this._lastWatchKey&&(this._lastWatchKey=i,this._liveTick+=1,this._series.syncDisplayUnit(t))}}get hass(){return this._ctrl.hass}getCardSize(){return at(Te)}getGridOptions(){return st(Te)}_lang(){return vt(this._ctrl.hass,this._config.language)}_buildWsParams(){let t={language:this._lang()};return this._selectedTarget===Q?(t.scope="house",t):this._selectedTarget?(t.scope="room",t.unit=this._selectedTarget,t):(this._config.scope&&(t.scope=this._config.scope),this._config.unit&&(t.unit=this._config.unit),this._config.entity&&(t.entity_id=this._config.entity),t)}_effectiveHumidityMode(t){return me(t)&&(this._humidityMode==="abs"||!Ge(t))?"abs":"rh"}_watchEntityIds(){let t=this._ctrl.data??null;if(t!==this._cachedMetaRef){this._cachedMetaRef=t;let i=new Set,a=[],n=s=>{if(s)for(let c of Object.keys(s).sort()){if(c==="airflow_balance")continue;let o=s[c];o&&!i.has(o)&&(i.add(o),a.push(o))}};n(t?.entities);for(let s of t?.compare_units??[])n(s.entities);this._cachedWatchEntityIds=a}return this._cachedWatchEntityIds}_computeWatchKey(){let t=this._ctrl.hass?.states;if(!t)return"";let i=this._watchEntityIds();if(i.length===0)return"";let a="";for(let n=0;n<i.length;n+=1){let s=t[i[n]],c=s?.attributes?.unit_of_measurement;n>0&&(a+="|"),a+=`${s?.state??""}@${typeof c=="string"?c:""}`}return a}_handleMetaData(t){if(this._switchingTarget=!1,!t.found){this._series.reset();return}let i=le(t);i.length>0&&!i.includes(this._metric)?(this._metric=i[0],this._hiddenSeries=[]):!this._metricChosenByUser&&this._config.default_metric&&i.includes(this._config.default_metric)&&(this._metric=this._config.default_metric),this._humidityMode==="abs"&&!me(t)&&(this._humidityMode="rh",this._hiddenSeries=[]),this._series.fetchSeries(!1)}_selectMetric(t){this._metric!==t&&(this._metric=t,this._metricChosenByUser=!0,this._hiddenSeries=[],this._scrub.clear(),this._series.fetchSeries(!1))}_selectHumidityMode(t){this._humidityMode!==t&&(this._humidityMode=t,this._hiddenSeries=[],this._plotCache=null,this._scrub.clear(),this._series.fetchSeries(!1))}_selectRange(t){this._range!==t&&(this._range=t,this._scrub.clear(),this._series.fetchSeries(!1))}_toggleSeriesVisibility(t,i){if(i.length<=1)return;if(this._hiddenSeries.includes(t))this._hiddenSeries=this._hiddenSeries.filter(n=>n!==t);else{if(i.filter(s=>!this._hiddenSeries.includes(s.key)).length<=1)return;this._hiddenSeries=[...this._hiddenSeries,t]}this._plotCache=null,this._scrub.clear()}_handleTabKeydown(t,i,a){if(i.length<=1)return;let n=typeof getComputedStyle=="function"&&getComputedStyle(this).direction==="rtl",s=null;if(t.key==="ArrowRight"?s=n?(a-1+i.length)%i.length:(a+1)%i.length:t.key==="ArrowLeft"?s=n?(a+1)%i.length:(a-1+i.length)%i.length:t.key==="Home"?s=0:t.key==="End"&&(s=i.length-1),s===null)return;t.preventDefault();let c=i[s];this._selectMetric(c),this.updateComplete.then(()=>{this.shadowRoot?.getElementById(`mc-tab-${c}`)?.focus()})}_selectTarget(t){if(!t)return;let i=this._selectedTarget??(this._ctrl.data?.scope==="house"?Q:this._ctrl.data?.unit_key??"");t===i&&!this._ctrl.error||(this._scrub.clear(),this._selectedTarget=t,this._switchingTarget=!0,this._hiddenSeries=[],this._series.reset({clearTargetKey:!0}),this._ctrl.resetForConfig(!1,!0))}_onMetaRetryClick(){this._series.clearForRetry(),this._ctrl.retry()}_onSeriesRetryClick(){this._series.clearForRetry(),!this._ctrl.data||this._ctrl.error?this._ctrl.retry():this._series.fetchSeries(!0)}render(){this._liveTick;let t=this._ctrl.data,i=this._ctrl.loading,a=this._ctrl.error,n=nr(this._lang()),s=this._ctrl.hass?.states,c=this._ctrl.hass?.config?.unit_system?.temperature;if(i&&!t){let M=this._config.scope==="house";return p`
        <ha-card>
          <div class="mv-skeleton" aria-busy="true">
            <div class="mv-skel-box" style="width:48%"></div>
            ${M?y:p`
                    <div class="mc-skel-tabs">
                      <div class="mv-skel-box mc-skel-tab"></div>
                      <div class="mv-skel-box mc-skel-tab"></div>
                      <div class="mv-skel-box mc-skel-tab"></div>
                    </div>
                  `}
            <div class="mv-skel-box mc-skel-plot"></div>
          </div>
        </ha-card>
      `}if(a&&!t)return p`
        <ha-card>
          ${be(a,n.common("retry"),()=>this._onMetaRetryClick())}
        </ha-card>
      `;if(!t?.found){let M=!!t&&this._config.show_unit_selector===!0&&(t?.available_units?.length??0)>=2;return p`
        <ha-card>
          ${M&&t?qe({meta:t,config:this._config,selectedTarget:this._selectedTarget,isWideHeader:this._isWideHeader,text:n,onSelectTarget:A=>this._selectTarget(A)}):y}
          ${Ne(n.common("unit_not_found"),"mdi:chart-areaspline")}
        </ha-card>
      `}let o=le(t),l=qe({meta:t,config:this._config,selectedTarget:this._selectedTarget,isWideHeader:this._isWideHeader,text:n,onSelectTarget:M=>this._selectTarget(M)});if(o.length===0)return p`
        <ha-card>
          ${l}
          ${We(a,n.common("retry"),()=>this._onMetaRetryClick())}
          ${Ne(n.t("no_metrics"),"mdi:chart-line-variant")}
        </ha-card>
      `;let d=`${t.scope}|${t.unit_key??""}`,u=this._effectiveHumidityMode(t),f=this._series.seriesTargetKey===d&&Object.values(this._series.seriesMap).some(M=>M.length>0),m=this._series.loadingSeries&&f&&o.includes(this._series.seriesMetric)?this._series.seriesMetric:this._metric,h=this._series.loadingSeries&&f?this._series.seriesHumidityMode:u,_=j(this._metric,t,u),g=m===this._metric&&h===u?_:j(m,t,h),v=oe(m,t,s,h,c),b=ar({prevCache:this._plotCache,meta:t,states:s,renderMetric:m,renderHumidityMode:h,metric:this._metric,humidityMode:this._humidityMode,range:this._range,seriesMap:this._series.seriesMap,seriesMetric:this._series.seriesMetric,seriesHumidityMode:this._series.seriesHumidityMode,seriesRange:this._series.seriesRange,seriesTargetKey:this._series.seriesTargetKey,seriesWindowStartMs:this._series.seriesWindowStartMs,seriesWindowEndMs:this._series.seriesWindowEndMs,windowEndMs:this._series.windowEndMs,serverNowMs:this._ctrl.serverNowMs(),liveTick:this._liveTick,activeSeries:g,hiddenSeries:this._hiddenSeries,lang:n.lang,displayUnit:v});this._plotCache=b;let w=this._series.seriesMetric===this._metric&&this._series.seriesHumidityMode===u&&this._series.seriesRange===this._range&&this._series.seriesTargetKey===d,k=this._switchingTarget&&!a,K=(this._series.loadingSeries||k)&&!w,T=Je(_,this._hiddenSeries)[0]??_[0],E=T?J(T,t):void 0,B=T?n.t("open_history_series",{series:n.seriesLabel(T)}):n.t("open_history"),P=we(this._metric,t,u),I=this._metric==="humidity"&&me(t)&&Ge(t),H=o.length>1,F=this._config.show_header===!1&&this._config.show_unit_selector===!0&&t.available_units.length>=2,D=H?null:Ye({metric:this._metric,meta:t,states:s,fallbackTempUnit:c,humidityMode:u,text:n}),S=p`
      <div class="mc-toolbar">
        <div class="mc-meta-summary">
          ${D?p`
                  <span class="mc-single-live">
                    <ha-icon icon=${Ve[this._metric]} aria-hidden="true"></ha-icon>
                    ${D.srText?p`
                            <span aria-hidden="true">${D.text}</span>
                            <span class="mv-sr-only">${D.srText}</span>
                          `:p`<span>${D.text}</span>`}
                    ${this._metric==="airflow"?Xe({meta:t,states:s,displayUnit:v,text:n}):y}
                  </span>
                `:y}
          ${P!==null&&!b.hasPoints?p`
                  <span class="mc-threshold-text">
                    <span>
                      ${n.t(this._metric==="co2"?"threshold_co2":"threshold_humidity",{value:P})}
                    </span>
                  </span>
                `:y}
          ${or({meta:t,states:s,metric:this._metric,seriesRange:this._series.seriesRange,geom:b,seriesMatches:w,renderHumidityMode:h,displayUnit:v,text:n})}
        </div>

        <div class="mc-controls">
          ${F?je({meta:t,selectedTarget:this._selectedTarget,isWideHeader:this._isWideHeader,text:n,onSelectTarget:M=>this._selectTarget(M)}):y}
          ${I?p`
                  <div
                    class="mv-segmented mc-hum-mode"
                    role="group"
                    aria-label=${n.t("humidity_mode_aria")}
                  >
                    <button
                      type="button"
                      class="mv-seg-btn ${u==="rh"?"is-active":""}"
                      aria-pressed=${u==="rh"?"true":"false"}
                      @click=${()=>this._selectHumidityMode("rh")}
                    >
                      ${n.t("humidity_mode_rh")}
                    </button>
                    <button
                      type="button"
                      class="mv-seg-btn ${u==="abs"?"is-active":""}"
                      aria-pressed=${u==="abs"?"true":"false"}
                      @click=${()=>this._selectHumidityMode("abs")}
                    >
                      ${n.t("humidity_mode_abs")}
                    </button>
                  </div>
                `:y}
          <div
            class="mv-segmented mc-ranges"
            role="group"
            aria-label=${n.t("range_group_aria")}
          >
            ${Ir.map(M=>p`
                <button
                  type="button"
                  class="mv-seg-btn ${this._range===M?"is-active":""}"
                  aria-pressed=${this._range===M?"true":"false"}
                  @click=${()=>this._selectRange(M)}
                >
                  ${n.t(`range_${M}`)}
                </button>
              `)}
          </div>
          ${E?p`
                  <button
                    type="button"
                    class="mv-icon-btn"
                    aria-label=${B}
                    title=${B}
                    @click=${()=>yt(this,E)}
                  >
                    <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                  </button>
                `:y}
        </div>
      </div>

      ${sr({svgUid:this._svgUid,meta:t,states:s,renderMetric:m,renderHumidityMode:h,seriesRange:this._series.seriesRange,activeSeries:g,hiddenSeries:this._hiddenSeries,geom:b,displayUnit:v,isNarrowPlot:this._isNarrowPlot,isStale:K,isLoading:this._series.loadingSeries,switchingTarget:this._switchingTarget,hasMetaError:!!a,recorderUnavailable:this._series.recorderUnavailable,seriesError:this._series.seriesError,scrub:this._scrub,text:n,onRetrySeries:()=>this._onSeriesRetryClick(),onToggleSeries:M=>this._toggleSeriesVisibility(M,g)})}
    `;return p`
      <ha-card>
        ${l}
        <div class="mv-stack">
          ${We(a,n.common("retry"),()=>this._onMetaRetryClick())}

          <div
            class="mv-alert-stack ${t.available?"is-empty":""}"
            role="status"
            aria-live="polite"
          >
            ${t.available?y:xt({severity:"warning",icon:"mdi:lan-disconnect",title:n.t(t.scope==="house"?"alert_house_unavailable":"alert_unit_unavailable")})}
          </div>

          ${H?p`
                  <div
                    class="mc-tabs"
                    data-count=${o.length}
                    role="tablist"
                    aria-label=${n.t("metric_tabs_aria")}
                  >
                    ${o.map((M,A)=>{let O=M===this._metric,U=Ye({metric:M,meta:t,states:s,fallbackTempUnit:c,humidityMode:u,text:n});return p`
                        <button
                          id=${`mc-tab-${M}`}
                          type="button"
                          role="tab"
                          aria-selected=${O?"true":"false"}
                          aria-controls="mc-tabpanel"
                          tabindex=${O?"0":"-1"}
                          class="mc-tab ${O?"is-active":""}"
                          style="--mc-accent:${Me[M]}"
                          @click=${()=>this._selectMetric(M)}
                          @keydown=${ee=>this._handleTabKeydown(ee,o,A)}
                        >
                          <span class="mc-tab-label">
                            <ha-icon icon=${Ve[M]} aria-hidden="true"></ha-icon>
                            <span class="mc-tab-name">${n.metricTabLabel(M)}</span>
                          </span>
                          <span class="mc-tab-val ${U.text==="\u2014"?"is-muted":""}">
                            ${U.srText?p`
                                    <span aria-hidden="true">${U.text}</span>
                                    <span class="mv-sr-only">${U.srText}</span>
                                  `:U.text}
                          </span>
                        </button>
                      `})}
                  </div>
                `:y}

          ${H?p`
                  <div
                    id="mc-tabpanel"
                    class="mc-tabpanel"
                    role="tabpanel"
                    aria-labelledby=${`mc-tab-${this._metric}`}
                  >
                    ${S}
                  </div>
                `:S}
        </div>
      </ha-card>
    `}};export{Ue as CLIMATE_CHART_SELECT_UNIT_EVENT,dr as MeltemClimateChartCard};
