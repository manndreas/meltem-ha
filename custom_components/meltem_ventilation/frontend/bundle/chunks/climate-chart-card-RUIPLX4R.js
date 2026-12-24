// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as tt}from"./chunk-RHWMHML7.js";import{a as Ve}from"./chunk-MPE5VZGY.js";import"./chunk-ULJGWYED.js";import{K as Qe,L as Te,N as et,W as Pe,Y as Re,Z as Ee,a as ze,b as f,c as z,e as y,g as Be,i as Ye,j as Ge,l as Ue,m as je,n as qe,o as Xe,q as Ze,v as ve,w as Je,x as $e,z as ke}from"./chunk-L2NUCJMP.js";import"./chunk-LABZDZA5.js";import{a as Me,c as B,d as fe,g as Oe,h as Se,l as X,m as Ne,n as We,p as he}from"./chunk-NDTPOFRI.js";var it={en:{title:"Ventilation & climate history",title_room_short:"History",title_house:"Whole-house airflow history",title_house_compare:"Room climate comparison",scope_house:"Whole house",unit_selector_aria:"Select unit or whole house",unit_offline_suffix:"offline",metric_tabs_aria:"Chart metrics",range_group_aria:"Time range",humidity_mode_aria:"Humidity unit",humidity_mode_rh:"% RH",humidity_mode_abs:"g/m\xB3",plot_roledescription:"interactive chart",tab_temp:"Temps",tab_thermal:"Heat",range_6h:"6h",range_24h:"24h",range_7d:"7d",range_30d:"30d",series_balance:"Balance",series_room_temp:"Room (extract)",series_voc_supply:"Supply VOC",series_voc_extract:"Room VOC",series_humidity_room:"Room RH",series_humidity_supply:"Supply RH",series_abs_humidity_room:"Room moisture",series_abs_humidity_supply:"Supply moisture",series_hrv:"HRV efficiency",series_recovery_power:"Recovered heat",series_minmax:"Hourly min\u2013max",series_minmax_daily:"Daily min\u2013max",tooltip_avg_hourly:"Hourly avg",tooltip_avg_daily:"Daily avg",tooltip_minmax:"Min\u2013max: {min} \u2013 {max}",tooltip_spread:"Spread: {delta}",tooltip_dehum_delta:"Supply vs. room: {delta}",threshold_co2:"CO\u2082 start ({value} ppm)",threshold_humidity:"Humidity start ({value}%)",threshold_tooltip_co2:"Configured CO\u2082 starting point where automatic CO\u2082 control begins ramping airflow.",threshold_tooltip_co2_inactive:"Configured CO\u2082 starting point ({value} ppm). Unit is currently not in CO\u2082 sensor control.",threshold_tooltip_co2_aria:"Info about CO\u2082 starting point",threshold_tooltip_humidity:"Configured humidity starting point where automatic humidity control begins ramping airflow.",threshold_tooltip_humidity_inactive:"Configured humidity starting point ({value}%). Unit is currently not in humidity sensor control.",threshold_tooltip_humidity_aria:"Info about humidity starting point",temp_gain_tooltip:"Shaded region between outdoor and supply temperature shows sensible heat recovered by the heat exchanger.",temp_cooling_tooltip:"Shaded region between outdoor and supply temperature shows sensible pre-cooling by the heat exchanger.",temp_gain_tooltip_aria:"Info about temperature gain",window_span:"{range} range: {min} \u2013 {max}",summary_temp_gain:"Avg \u0394T {delta}",summary_temp_cooling:"Avg cooling {delta}",summary_room_span:"Room {min}\u2013{max}",summary_outdoor_span:"Outdoor {min}\u2013{max}",summary_peak:"Peak {value} ({time})",series_toggle_aria:"Toggle {series} series",scrub_dismiss:"Close inspection readout",open_history:"Open Home Assistant history",open_history_series:"Open Home Assistant history: {series}",no_data:"No recorded history data for this time range yet.",no_metrics:"No enabled history sensors found for this target.",recorder_unavailable:"Home Assistant Recorder is not available \u2014 history charts require the recorder integration.",alert_unit_unavailable:"Unit is currently unavailable; live readings are paused.",alert_house_unavailable:"All units are currently unavailable; live readings are paused.",aria_plot:"{target} \u2014 {metric} history over {range}. Use left and right arrow keys to inspect values.",aria_plot_with_bounds:"{target} \u2014 {metric} history over {range}, ranging from {min} to {max}. Use left and right arrow keys to inspect values."},de:{title:"L\xFCftungs- & Klimaverlauf",title_room_short:"Verlauf",title_house:"Gesamt-Luftstromverlauf",title_house_compare:"Raumklima-Vergleich",scope_house:"Gesamtes Haus",unit_selector_aria:"Ger\xE4t oder Gesamthaus ausw\xE4hlen",unit_offline_suffix:"offline",metric_tabs_aria:"Diagramm-Metriken",range_group_aria:"Zeitraum",humidity_mode_aria:"Feuchte-Einheit",humidity_mode_rh:"%\xA0rF",humidity_mode_abs:"g/m\xB3",plot_roledescription:"interaktives Diagramm",tab_temp:"Temp.",tab_thermal:"W\xE4rme",range_6h:"6\xA0Std.",range_24h:"24\xA0Std.",range_7d:"7\xA0Tage",range_30d:"30\xA0Tage",series_balance:"Bilanz",series_room_temp:"Raum (Abluft)",series_voc_supply:"Zuluft-VOC",series_voc_extract:"Raum-VOC",series_humidity_room:"Raum-rF",series_humidity_supply:"Zuluft-rF",series_abs_humidity_room:"Raumfeuchte",series_abs_humidity_supply:"Zuluftfeuchte",series_hrv:"WRG-Wirkungsgrad",series_recovery_power:"R\xFCckgewinnung",series_minmax:"Stunden-Min\u2013Max",series_minmax_daily:"Tages-Min\u2013Max",tooltip_avg_hourly:"Stunden-\xD8",tooltip_avg_daily:"Tages-\xD8",tooltip_minmax:"Min\u2013Max: {min} \u2013 {max}",tooltip_spread:"Spanne: {delta}",tooltip_dehum_delta:"Zuluft zu Raum: {delta}",threshold_co2:"CO\u2082-Startpunkt ({value}\xA0ppm)",threshold_humidity:"Feuchte-Startpunkt ({value}\xA0%)",threshold_tooltip_co2:"Eingestellter CO\u2082-Startpunkt, ab dem die automatische CO\u2082-Regelung den Luftstrom erh\xF6ht.",threshold_tooltip_co2_inactive:"Eingestellter CO\u2082-Startpunkt ({value}\xA0ppm). Ger\xE4t l\xE4uft derzeit nicht in der CO\u2082-Sensorregelung.",threshold_tooltip_co2_aria:"Info zum CO\u2082-Startpunkt",threshold_tooltip_humidity:"Eingestellter Feuchte-Startpunkt, ab dem die automatische Feuchteregelung den Luftstrom erh\xF6ht.",threshold_tooltip_humidity_inactive:"Eingestellter Feuchte-Startpunkt ({value}\xA0%). Ger\xE4t l\xE4uft derzeit nicht in der Feuchte-Sensorregelung.",threshold_tooltip_humidity_aria:"Info zum Feuchte-Startpunkt",temp_gain_tooltip:"Die schattierte Fl\xE4che zwischen Au\xDFen- und Zulufttemperatur zeigt den sensiblen Temperaturgewinn des W\xE4rmetauschers.",temp_cooling_tooltip:"Die schattierte Fl\xE4che zwischen Au\xDFen- und Zulufttemperatur zeigt die sensible Vork\xFChlung durch den W\xE4rmetauscher.",temp_gain_tooltip_aria:"Info zum Temperaturgewinn",window_span:"Bereich {range}: {min} \u2013 {max}",summary_temp_gain:"\xD8 \u0394T {delta}",summary_temp_cooling:"\xD8 K\xFChlung {delta}",summary_room_span:"Raum {min}\u2013{max}",summary_outdoor_span:"Au\xDFen {min}\u2013{max}",summary_peak:"Spitze {value} ({time})",series_toggle_aria:"Kurve {series} ein- oder ausblenden",scrub_dismiss:"Wertanzeige schlie\xDFen",open_history:"Home-Assistant-Verlauf \xF6ffnen",open_history_series:"Home-Assistant-Verlauf \xF6ffnen: {series}",no_data:"F\xFCr diesen Zeitraum liegen noch keine Verlaufsdaten vor.",no_metrics:"Keine aktivierten Verlaufssensoren f\xFCr dieses Ziel gefunden.",recorder_unavailable:"Home-Assistant-Recorder ist nicht verf\xFCgbar \u2013 Verlaufsdiagramme ben\xF6tigen die Recorder-Integration.",alert_unit_unavailable:"Ger\xE4t ist derzeit nicht verf\xFCgbar; Live-Werte sind pausiert.",alert_house_unavailable:"Alle Ger\xE4te sind derzeit nicht verf\xFCgbar; Live-Werte sind pausiert.",aria_plot:"{target} \u2013 {metric}-Verlauf \xFCber {range}. Mit Pfeiltasten links/rechts Werte inspizieren.",aria_plot_with_bounds:"{target} \u2013 {metric}-Verlauf \xFCber {range}, Bereich von {min} bis {max}. Mit Pfeiltasten links/rechts Werte inspizieren."}};var G=400,V=164,rt=6,He=90,at=300*1e3,ye=1.5*36e5,Le=36*36e5,lt={weekday:"short",day:"numeric"},Lt={day:"numeric",month:"short"},It={hour:"2-digit",minute:"2-digit"},Ft={weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"},At={weekday:"short",day:"numeric",month:"short"},Kt={weekday:"short",day:"numeric",hour:"2-digit",minute:"2-digit"},Ot={hour:"2-digit",minute:"2-digit"},ct={"6h":6,"24h":24,"7d":168,"30d":720},Ie={airflow:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))",temp:"var(--mc-color-extract, var(--mv-extract-color, #f57c00))",co2:"var(--mc-color-co2, var(--mv-co2-color, #8b5cf6))",voc:"var(--mc-color-voc, var(--mv-voc-color, #db2777))",humidity:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))",hrv:"var(--mc-color-recovery, var(--mv-recovery-color, #10b981))",thermal:"var(--mc-color-recovery, var(--mv-recovery-color, #10b981))"},Fe={airflow:"mdi:weather-windy",temp:"mdi:thermometer",co2:"mdi:molecule",voc:"mdi:air-purifier",humidity:"mdi:water-percent",hrv:"mdi:swap-horizontal-circle-outline",thermal:"mdi:fire"},De=[{color:"var(--mc-room-0, #0288d1)"},{color:"var(--mc-room-1, #f57c00)"},{color:"var(--mc-room-2, #10b981)"},{color:"var(--mc-room-3, #8b5cf6)"},{color:"var(--mc-room-4, #db2777)",dash:"6 3"},{color:"var(--mc-room-5, #00897b)",dash:"3 3"},{color:"var(--mc-room-6, #dc2626)",dash:"8 3 2 3"},{color:"var(--mc-room-7, #607d8b)",dash:"2 3"}],Nt=[{key:"absolute_humidity_extract_air",labelKey:"series_abs_humidity_room",color:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))"},{key:"absolute_humidity_supply_air",labelKey:"series_abs_humidity_supply",color:"var(--mc-color-outdoor, var(--mv-outdoor-color, #26a69a))",dash:"4 3"}],Wt={airflow:[{key:"supply_air_flow",labelKey:"supply",color:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))",strokeWidth:2.6,areaFill:!0},{key:"extract_air_flow",labelKey:"extract",color:"var(--mc-color-extract, var(--mv-extract-color, #f57c00))",dash:"6 6",strokeWidth:2.3}],temp:[{key:"extract_air_temperature",labelKey:"series_room_temp",color:"var(--mc-color-extract, var(--mv-extract-color, #f57c00))"},{key:"supply_air_temperature",labelKey:"supply",color:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))"},{key:"outdoor_air_temperature",labelKey:"outdoor_air",color:"var(--mc-color-outdoor, var(--mv-outdoor-color, #26a69a))"},{key:"exhaust_temperature",labelKey:"exhaust",color:"var(--mc-color-exhaust, var(--mv-exhaust-color, #78909c))",dash:"4 3"}],co2:[{key:"co2_extract_air",labelKey:"co2",color:"var(--mc-color-co2, var(--mv-co2-color, #8b5cf6))",areaFill:!0}],voc:[{key:"voc_supply_air",labelKey:"series_voc_supply",color:"var(--mc-color-voc, var(--mv-voc-color, #db2777))",areaFill:!0},{key:"voc_extract_air",labelKey:"series_voc_extract",color:"var(--mc-color-co2, var(--mv-co2-color, #8b5cf6))",dash:"4 3"}],humidity:[{key:"humidity_extract_air",labelKey:"series_humidity_room",color:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))"},{key:"humidity_supply_air",labelKey:"series_humidity_supply",color:"var(--mc-color-outdoor, var(--mv-outdoor-color, #26a69a))",dash:"4 3"}],hrv:[{key:"heat_recovery_efficiency",labelKey:"series_hrv",color:"var(--mc-color-recovery, var(--mv-recovery-color, #10b981))",areaFill:!0}],thermal:[{key:"heat_recovery_power",labelKey:"series_recovery_power",color:"var(--mc-color-recovery, var(--mv-recovery-color, #10b981))",areaFill:!0},{key:"heat_loss_power",labelKey:"heat_loss",color:"var(--mc-color-extract, var(--mv-extract-color, #f57c00))",dash:"6 4"}]},zt=["airflow","temp","co2","voc","humidity","hrv","thermal"];function ht(i,o){return i==="airflow"&&(o==="6h"||o==="24h")?"step-after":"linear"}function oe(i){return i==="7d"||i==="30d"}function ut(i){if(typeof i=="number")return Number.isFinite(i)?Math.abs(i)<1e12?i*1e3:i:null;if(typeof i=="string"){let o=i.trim();if(!o)return null;let e=Number(o);if(Number.isFinite(e))return Math.abs(e)<1e12?e*1e3:e;let t=Date.parse(o);return Number.isFinite(t)?t:null}return null}function se(i){if(typeof i=="number")return Number.isFinite(i)?i:null;if(typeof i=="string"){let o=i.trim().toLowerCase();if(!o||o==="unknown"||o==="unavailable"||o==="none")return null;let e=Number(o);return Number.isFinite(e)?e:null}return null}function dt(i,o,e){if(!i||typeof i!="object")return[];let t=i[o];if(!Array.isArray(t))return[];let s=[];for(let l of t){if(!l||typeof l!="object")continue;let c=l,h=c.lu??c.lc??c.last_updated??c.last_changed??null,u=ut(h);if(u===null)continue;let d="s"in c?c.s:c.state,m=se(d);s.push({t:u,v:m})}s.sort((l,c)=>l.t-c.t);let r=[];for(let l of s)r.length>0&&r[r.length-1].t===l.t?r[r.length-1]=l:r.push(l);if(typeof e=="number"&&Number.isFinite(e)){let l=null,c=[];for(let h of r)h.t<=e?l=h:c.push(h);l&&(r=[{t:e,v:l.v},...c])}let a=[],n=!1;for(let l of r){if(l.v===null){if(!n&&a.length>0){let h=a[a.length-1];l.t>h.t&&a.push({t:l.t,v:h.v})}n=!0;continue}let c={t:l.t,v:l.v};a.length>0&&n&&(c.gapBefore=!0),n=!1,a.push(c)}return n&&a.length>0&&(a[a.length-1].gapAfter=!0),a}function mt(i,o,e=ye){if(!i||typeof i!="object")return[];let t=i[o];if(!Array.isArray(t))return[];let s=[];for(let l of t){if(!l||typeof l!="object")continue;let c=l,h=ut(c.start??c.end??null);if(h===null)continue;let u=se(c.mean),d=se(c.state),m=u??d;if(m===null){s.push({t:h,pt:null});continue}let p={t:h,v:m},_=se(c.min),v=se(c.max);_!==null&&v!==null&&(p.min=Math.min(_,m),p.max=Math.max(v,m)),s.push({t:h,pt:p})}s.sort((l,c)=>l.t-c.t);let r=[];for(let l of s)r.length>0&&r[r.length-1].t===l.t?r[r.length-1]=l:r.push(l);let a=[],n=!1;for(let l of r){if(l.pt===null){n=!0;continue}let c=a.length>0?a[a.length-1]:null;c&&(n||l.pt.t-c.t>e)&&(l.pt.gapBefore=!0),n=!1,a.push(l.pt)}return n&&a.length>0&&(a[a.length-1].gapAfter=!0),a}function be(i){if(i.length===0)return[];let o=[],e=[];for(let t of i)t.gapBefore&&e.length>0?(o.push(e),e=[t]):e.push(t);return e.length>0&&o.push(e),o}function nt(i,o){if(i.length<=o*2||o<2)return[...i];let e=i[0],t=i[i.length-1],s=i.length-2,r=Math.max(1,o-1),a=s/r,n=[e];for(let l=0;l<r;l++){let c=1+Math.floor(l*a),h=Math.min(i.length-1,1+Math.floor((l+1)*a));if(c>=h)continue;let u=c,d=c;for(let m=c+1;m<h;m++)i[m].v<i[u].v&&(u=m),i[m].v>i[d].v&&(d=m);u===d?n.push(i[u]):u<d?n.push(i[u],i[d]):n.push(i[d],i[u])}return n.push(t),n}function pt(i,o=He){if(i.length<=o*2||o<2)return[...i];let e=be(i);if(e.length<=1)return nt(i,o);let t=i.length,s=[];for(let r=0;r<e.length;r+=1){let a=e[r],n=Math.max(2,Math.round(a.length/t*o)),l=nt(a,n);r>0&&l.length>0&&!l[0].gapBefore&&(l[0]={...l[0],gapBefore:!0}),s.push(...l)}return s}function Ae(i){return i?.found?i.scope==="house"?(i.compare_units??[]).some(o=>!!o.entities.humidity_extract_air):!!(i.entities.humidity_extract_air||i.entities.humidity_supply_air):!1}function ue(i){return i?.found?i.scope==="house"?(i.compare_units??[]).some(o=>!!o.entities.absolute_humidity_extract_air):!!(i.entities.absolute_humidity_extract_air||i.entities.absolute_humidity_supply_air):!1}function ae(i,o){return!!(o?.found&&o.scope==="house"&&i!=="airflow"&&i!=="thermal"&&(o.compare_units?.length??0)>0)}function te(i,o){return i.entityId??o?.entities?.[i.key]}function Bt(i,o,e){switch(i){case"temp":return"extract_air_temperature";case"co2":return"co2_extract_air";case"voc":return o.voc_supply_air?"voc_supply_air":"voc_extract_air";case"humidity":return e?"absolute_humidity_extract_air":"humidity_extract_air";case"hrv":return"heat_recovery_efficiency";default:return null}}function Z(i,o,e="rh"){if(!o)return[];let t=i==="humidity"&&e==="abs"&&ue(o);if(ae(i,o)){let s=o.compare_units??[],r=[];for(let a=0;a<s.length;a+=1){let n=s[a],l=Bt(i,n.entities,t);if(!l)continue;let c=n.entities[l];if(!c)continue;let h=De[a%De.length],u=a>=De.length?h.dash?"2 2 6 2":"5 3":h.dash;r.push({key:`room_${n.key}`,labelText:n.name,entityId:c,unitKey:n.key,liveFallback:n.live[l]??null,color:h.color,dash:u,strokeWidth:2.2})}return r}return o.entities?t?Nt.filter(s=>!!o.entities[s.key]):Wt[i].filter(s=>!!o.entities[s.key]):[]}function de(i){return i?.found?zt.filter(o=>Z(o,i,"rh").length>0||o==="humidity"&&Z("humidity",i,"abs").length>0):[]}function Vt(i){return i.includes("temperature")?"temp":i.includes("flow")||i==="airflow_balance"?"airflow":i.includes("co2")?"co2":i.includes("voc")?"voc":i.includes("humidity")?"humidity":i.includes("power")?"thermal":i.includes("heat_recovery")?"hrv":null}function me(i,o,e,t="rh",s){if(o&&e){let r=Z(i,o,t);for(let a of r){let n=te(a,o),l=n?e[n]?.attributes?.unit_of_measurement:void 0;if(typeof l=="string"&&l.trim())return l.trim()}}return i==="temp"&&typeof s=="string"&&s.trim()?s.trim():kt(i,t)}function _t(i,o,e){if(!Number.isFinite(o))return o;let t=e.trim();return i==="temp"?t==="\xB0F"||t==="F"?o*9/5+32:t==="K"?o+273.15:o:i==="airflow"?t==="ft\xB3/min"||t==="CFM"||t==="cfm"?o*.588577779:t==="L/s"||t==="l/s"?o/3.6:t==="m\xB3/min"?o/60:o:i==="thermal"&&t==="kW"?o/1e3:o}function ft(i,o,e,t="rh"){if(!o||!e)return;let s=Z(i,o,t),r=null;for(let a of s){let n=te(a,o),l=n?e[n]?.attributes?.unit_of_measurement:void 0;if(typeof l=="string"&&l.trim()){r=l.trim();break}}if(r){if(i==="temp")return{temperature:r};if(i==="airflow")return{volume_flow_rate:r};if(i==="thermal")return{power:r}}}function xe(i,o,e,t,s){let r=te(i,e);if(r&&o&&r in o){let n=o[r]?.state,l=typeof n=="string"?n.trim().toLowerCase():"";if(l==="unavailable"||l==="unknown")return{value:null,unavailable:!0};let c=se(n);if(c!==null)return{value:c,unavailable:!1}}let a=i.liveFallback!==void 0?i.liveFallback:e?.live?.[i.key];if(typeof a=="number"&&Number.isFinite(a))return{value:s?_t(t,a,s):a,unavailable:!1};if(i.unitKey){let n=e?.compare_units?.find(l=>l.key===i.unitKey);return{value:null,unavailable:n?!n.available:e?.available===!1}}return{value:null,unavailable:e?.available===!1}}function H(i,o,e,t){let s=e?.entities?.[i];if(s&&o&&s in o){let a=o[s]?.state,n=typeof a=="string"?a.trim().toLowerCase():"";if(n==="unavailable"||n==="unknown")return{value:null,unavailable:!0};let l=se(a);if(l!==null)return{value:l,unavailable:!1}}let r=e?.live?.[i];if(typeof r=="number"&&Number.isFinite(r)){let a=Vt(i);return{value:a&&t?_t(a,r,t):r,unavailable:!1}}return{value:null,unavailable:e?.available===!1}}function Ke(i,o,e="rh"){return!o||o.scope==="house"?null:i==="co2"&&typeof o.co2_starting_point=="number"?o.co2_starting_point:i==="humidity"&&e==="rh"&&typeof o.humidity_starting_point=="number"?o.humidity_starting_point:null}function vt(i,o){let e=o?.operation_mode;return e?i==="co2"?e==="co2_control"||e==="automatic":i==="humidity"?e==="humidity_control"||e==="automatic":null:null}var Yt=[1,2,2.5,5,10];function st(i,o,e,t,s){let r=t?Math.max(0,Math.floor(i/e)*e):Math.floor(i/e)*e,a=s?Math.min(100,Math.ceil(o/e)*e):Math.ceil(o/e)*e,n=[];for(let l=r;l<=a+e*.001;l+=e){let c=Number(l.toFixed(4)),h=c===0?0:c;if((n.length===0||n[n.length-1]!==h)&&n.push(h),n.length>9)break}return n}function Gt(i,o,e,t){let s=Math.max(.001,o-i),r=s/5,a=Math.floor(Math.log10(r)),n=[];for(let u of[a-1,a,a+1]){let d=10**u;for(let m of Yt){let p=Number((m*d).toPrecision(6));p>0&&!n.includes(p)&&n.push(p)}}n.sort((u,d)=>u-d);let l=null,c=Number.POSITIVE_INFINITY;for(let u of n){let d=st(i,o,u,e,t),m=d.length-1;if(m<3||m>6)continue;let p=Math.max(.001,d[d.length-1]-d[0]),x=(p-s)/p+(m===6?.14:m===3?.08:0);x<c&&(c=x,l=d)}if(l)return l;let h=Math.floor(Math.log10(Math.max(.001,s/4)));return st(i,o,10**h,e,t)}function gt(i,o,e=null,t=!0,s,r="rh"){let a=[];for(let _ of Object.values(o))for(let v of _)a.push(v.v),t&&(v.min!==void 0&&a.push(v.min),v.max!==void 0&&a.push(v.max));e!==null&&Number.isFinite(e)&&a.push(e);let n=i==="humidity"&&r==="abs",l=s?.trim()||kt(i,r);if(a.length===0)return i==="airflow"?l==="ft\xB3/min"||l==="CFM"||l==="cfm"?{min:0,max:60,ticks:[0,15,30,45,60]}:{min:0,max:100,ticks:[0,25,50,75,100]}:i==="temp"?l==="\xB0F"||l==="F"?{min:30,max:80,ticks:[30,40,50,60,70,80]}:{min:0,max:25,ticks:[0,5,10,15,20,25]}:i==="co2"?{min:400,max:1200,ticks:[400,600,800,1e3,1200]}:i==="voc"?{min:0,max:1e3,ticks:[0,250,500,750,1e3]}:n?{min:0,max:16,ticks:[0,4,8,12,16]}:i==="humidity"?{min:30,max:80,ticks:[30,40,50,60,70,80]}:i==="thermal"?l==="kW"?{min:0,max:1,ticks:[0,.25,.5,.75,1]}:{min:0,max:500,ticks:[0,100,200,300,400,500]}:{min:0,max:100,ticks:[0,25,50,75,100]};let c=Math.min(...a),h=Math.max(...a);if(i==="airflow")c=0,h=Math.max(h,l==="ft\xB3/min"||l==="CFM"||l==="cfm"?25:l==="L/s"||l==="l/s"?12:l==="m\xB3/min"?1:40);else if(i==="thermal")c=0,h=Math.max(h,l==="kW"?.5:50);else{let _=i==="temp"?l==="\xB0F"||l==="F"?8:4:i==="co2"?300:i==="voc"?200:n?3:20;if(h-c<_){let v=(c+h)/2;c=v-_/2,h=v+_/2}}let u=(h-c)*.06;i!=="airflow"&&i!=="thermal"&&(c-=u),h+=u;let d=i==="airflow"||i==="thermal"||i==="co2"||i==="voc"||i==="humidity"||i==="hrv",m=i==="humidity"&&!n||i==="hrv";d&&(c=Math.max(0,c)),m&&(h=Math.min(100,h));let p=Gt(c,h,d,m);return{min:p[0]??c,max:p[p.length-1]??h,ticks:p}}function we(i,o=!0){let e=Number.POSITIVE_INFINITY,t=Number.NEGATIVE_INFINITY;for(let s of Object.values(i))for(let r of s)r.v<e&&(e=r.v),r.v>t&&(t=r.v),o&&(r.min!==void 0&&r.min<e&&(e=r.min),r.max!==void 0&&r.max>t&&(t=r.max));return!Number.isFinite(e)||!Number.isFinite(t)?null:{min:e,max:t}}function K(i,o,e=!1,t="linear"){if(i.length===0)return null;if(o<i[0].t)return e?i[0].v:null;if(o===i[0].t)return i[0].v;let s=i[i.length-1];if(o>s.t)return e?s.v:null;if(o===s.t)return s.v;let r=0,a=i.length-1;for(;r+1<a;){let u=r+a>>1;i[u].t<=o?r=u:a=u}let n=i[r],l=i[a];if(o===n.t)return n.v;if(o===l.t)return l.v;if(l.gapBefore)return null;if(t==="step-after")return n.v;let c=l.t-n.t;if(c<=0)return n.v;let h=(o-n.t)/c;return n.v+h*(l.v-n.v)}function yt(i,o){if(i.length===0)return-1;let e=0,t=i.length-1;for(;e<t;){let s=e+t>>1;i[s].t<o?e=s+1:t=s}if(e>0){let s=Math.abs(i[e-1].t-o),r=Math.abs(i[e].t-o);if(s<=r)return e-1}return e}function N(i,o,e){let t=Math.max(1,e-o);return Math.max(0,Math.min(G,(i-o)/t*G))}function W(i,o){let e=Math.max(1e-4,o.max-o.min),t=Math.max(o.min,Math.min(o.max,i)),s=V-2*rt;return V-rt-(t-o.min)/e*s}function bt(i,o,e,t,s="linear"){if(i.length===0)return"";if(i.length===1){let r=N(i[0].t,o,e).toFixed(2),a=W(i[0].v,t).toFixed(2);return`M${r},${a} L${r},${a}`}return i.map((r,a)=>{let n=N(r.t,o,e).toFixed(2),l=W(r.v,t).toFixed(2);return a===0?`M${n},${l}`:s==="step-after"?`H${n} V${l}`:`L${n},${l}`}).join(" ")}function xt(i,o,e,t,s="linear"){return i.length===0?"":be(i).map(r=>bt(r,o,e,t,s)).filter(Boolean).join(" ")}function wt(i,o,e,t,s="linear"){if(i.length<2)return"";let r=W(t.min,t).toFixed(2),a=[];for(let n of be(i)){if(n.length<2)continue;let l=bt(n,o,e,t,s),c=N(n[n.length-1].t,o,e).toFixed(2),h=N(n[0].t,o,e).toFixed(2);a.push(`${l} L${c},${r} L${h},${r} Z`)}return a.join(" ")}function Ct(i,o,e,t){let s=[];for(let r of be(i)){let a=r.filter(c=>c.min!==void 0&&c.max!==void 0);if(a.length<2)continue;let n=a.map((c,h)=>{let u=N(c.t,o,e).toFixed(2),d=W(c.max??c.v,t).toFixed(2);return`${h===0?"M":"L"}${u},${d}`}).join(" "),l=[...a].reverse().map(c=>{let h=N(c.t,o,e).toFixed(2),u=W(c.min??c.v,t).toFixed(2);return`L${h},${u}`}).join(" ");s.push(`${n} ${l} Z`)}return s.join(" ")}function ot(i,o,e,t){let s=i.map((a,n)=>{let l=N(a.t,o,e).toFixed(2),c=W(a.sup,t).toFixed(2);return`${n===0?"M":"L"}${l},${c}`}).join(" "),r=[...i].reverse().map(a=>{let n=N(a.t,o,e).toFixed(2),l=W(a.out,t).toFixed(2);return`L${n},${l}`}).join(" ");return`${s} ${r} Z`}function Mt(i,o,e,t,s){if(i.length<2||o.length===0)return{gainPath:"",coolingPath:"",avgDelta:null,mode:"none"};let r=Math.max(i[0].t,o[0].t),a=Math.min(i[i.length-1].t,o[o.length-1].t),n=o.length>=2&&a>r,l=new Set;for(let b of i)(!n||b.t>=r&&b.t<=a)&&l.add(b.t);if(n)for(let b of o)b.t>=r&&b.t<=a&&l.add(b.t);let c=Array.from(l).sort((b,S)=>b-S);if(c.length<2)return{gainPath:"",coolingPath:"",avgDelta:null,mode:"none"};let h=!n,u=[],d=[],m=()=>{d.length>=2&&u.push(d),d=[]};for(let b of c){let S=K(i,b,h),A=K(o,b,h);if(S===null||A===null){m();continue}if(d.length>0){let P=(d[d.length-1].t+b)/2;(K(i,P,h)===null||K(o,P,h)===null)&&m()}d.push({t:b,sup:S,out:A})}m();let p=[],_=[],v=0,x=0;for(let b of u){let S=[b[0]],A=b[0].sup-b[0].out>=0?1:-1,O=(P,C)=>{P.length<2||!P.some(L=>Math.abs(L.sup-L.out)>.2)||(C>=0?p.push(P):_.push(P))};for(let P=1;P<b.length;P+=1){let C=b[P-1],L=b[P],F=C.sup-C.out,I=L.sup-L.out,Y=Math.max(0,L.t-C.t);Y>0&&(v+=(F+I)/2*Y,x+=Y);let J=I>=0?1:-1;if(F>0&&I<0||F<0&&I>0){let U=Math.abs(F)/(Math.abs(F)+Math.abs(I)),R=C.t+U*(L.t-C.t),j=C.sup+U*(L.sup-C.sup),Q={t:R,sup:j,out:j};S.push(Q),O(S,A),S=[Q,L],A=J}else F===0&&I!==0&&(A=J),S.push(L)}O(S,A)}let w=p.map(b=>ot(b,e,t,s)).join(" "),k=_.map(b=>ot(b,e,t,s)).join(" "),T=x>0?Math.round(v/x*10)/10:null;return{gainPath:w,coolingPath:k,avgDelta:T,mode:w&&k?"mixed":w?"gain":k?"cooling":"none"}}function St(i){if(i&&typeof i=="object"&&i.code==="unknown_command")return!0;let o=ve(i).toLowerCase();return o.includes("unknown command")||o.includes("unknown_command")||o.includes("recorder is not")||o.includes("recorder not")||o.includes("not configured")||o.includes("not loaded")}function $t(i,o,e="rh"){return o.some(t=>Math.abs(Math.round(t*10)-t*10)>1e-4)?2:o.some(t=>Math.abs(Math.round(t)-t)>1e-4)?1:0}function kt(i,o="rh"){switch(i){case"airflow":return"m\xB3/h";case"temp":return"\xB0C";case"co2":case"voc":return"ppm";case"humidity":return o==="abs"?"g/m\xB3":"%";case"hrv":return"%";case"thermal":return"W"}}function M(i,o,e,t,s="rh"){if(o===null||!Number.isFinite(o))return"\u2014";if(i==="airflow"){let r=t?.trim()||"m\xB3/h";return r==="m\xB3/h"?Se(o):`${B(o,r==="L/s"||r==="l/s"||r==="m\xB3/min"?1:0,e)}\xA0${r}`}if(i==="temp"){let r=t?.trim()||"\xB0C";return`${B(o,1,e)}\xA0${r}`}if(i==="co2"||i==="voc"){let r=t?.trim()||"ppm";return`${Math.round(o)}\xA0${r}`}if(i==="thermal"){let r=t?.trim()||"W";return`${B(o,r==="kW"?2:0,e)}\xA0${r}`}if(i==="humidity"&&(s==="abs"||t?.trim()==="g/m\xB3")){let r=t?.trim()||"g/m\xB3";return`${B(o,1,e)}\xA0${r}`}return Oe(o,0,e)}function le(i,o,e,t){if(!Number.isFinite(o))return"\u2014";if(i==="airflow"){let r=t?.trim()||"m\xB3/h";return r==="m\xB3/h"?Se(o,!0):`${fe(o,r==="L/s"||r==="l/s"||r==="m\xB3/min"?1:0,e)}\xA0${r}`}if(i==="abs_humidity"){let r=t?.trim()||"g/m\xB3";return`${fe(o,1,e)}\xA0${r}`}let s=t?.trim()||"\xB0C";return`${fe(o,1,e)}\xA0${s}`}function ge(i,o,e){return o==="30d"?X(i,Lt,e):o==="7d"?X(i,lt,e):X(i,It,e)}function Tt(i,o,e,t){let s=Math.max(1,o-i);if(e==="6h"||e==="24h"){let h=[0,.25,.5,.75,1];return h.map((u,d)=>({frac:u,label:ge(i+u*s,e,t),align:d===0?"start":d===h.length-1?"end":"mid",isSecondary:d===1||d===3}))}let r=new Date(i),a=new Date(r.getFullYear(),r.getMonth(),r.getDate()+1,0,0,0,0),n=[],l=new Date(a.getTime());for(;l.getTime()<o;)n.push(l.getTime()),l.setDate(l.getDate()+1);if(e==="7d"){let h=[],u=n.length>5?2:1;for(let d=0;d<n.length;d+=u){let m=(n[d]-i)/s;m>=.04&&m<=.96&&h.push(n[d])}if(h.length>=2)return h.map((d,m)=>({frac:(d-i)/s,label:ge(d,"7d",t),align:"mid",isSecondary:h.length>=3&&m%2===1}))}else{let h=Math.max(1,Math.round(n.length/5)),u=[];for(let d=Math.floor(h/2);d<n.length;d+=h){let m=(n[d]-i)/s;m>=.06&&m<=.94&&u.push(n[d])}if(u.length>=2)return u.map((d,m)=>({frac:(d-i)/s,label:ge(d,"30d",t),align:"mid",isSecondary:u.length>=3&&m%2===1}))}let c=[0,.25,.5,.75,1];return c.map((h,u)=>({frac:h,label:ge(i+h*s,e,t),align:u===0?"start":u===c.length-1?"end":"mid",isSecondary:u===1||u===3}))}function Pt(i,o,e,t){if(e!=="24h")return[];let s=Math.max(1,o-i),r=new Date(i),a=new Date(r.getFullYear(),r.getMonth(),r.getDate()+1,0,0,0,0),n=[];for(;a.getTime()<o;){let l=a.getTime(),c=(l-i)/s;c>=.08&&c<=.92&&n.push({frac:c,label:X(l,lt,t)}),a.setDate(a.getDate()+1)}return n}function Rt(i){if(i.length===0)return null;let o=i[0];for(let e=1;e<i.length;e+=1)i[e].v>o.v&&(o=i[e]);return o}function Ut(i,o){let e=new Date(i),t=new Date(o);return e.getFullYear()!==t.getFullYear()||e.getMonth()!==t.getMonth()||e.getDate()!==t.getDate()}function pe(i,o,e,t){return o==="30d"?X(i,At,e):o==="7d"?X(i,Ft,e):t!==void 0&&Number.isFinite(t)&&Number.isFinite(i)&&Ut(i,t)?X(i,Kt,e):X(i,Ot,e)}function Et(i,o){let e=o.map(s=>i[s]).filter(s=>!!(s&&s.length>0));if(e.length===0)return[];if(e.length===1)return[...e[0]];let t=new Map;for(let s of e)for(let r of s)t.has(r.t)||t.set(r.t,r);return Array.from(t.values()).sort((s,r)=>s.t-r.t)}var Dt=ze`
  :host {
    /* Contrast-safe chart series strokes derived from MV_TOKENS (>= 3.5:1 in Light & Dark) */
    --mc-color-supply: var(--mv-supply-accent);
    --mc-color-extract: var(--mv-extract-accent);
    --mc-color-outdoor: color-mix(
      in srgb,
      var(--mv-outdoor-color, #26a69a) 76%,
      var(--primary-text-color, #1f2933)
    );
    --mc-color-exhaust: color-mix(
      in srgb,
      var(--mv-exhaust-color, #78909c) 82%,
      var(--primary-text-color, #1f2933)
    );
    --mc-color-recovery: var(--mv-recovery-accent);
    --mc-color-co2: color-mix(
      in srgb,
      var(--mv-co2-color, #8b5cf6) 84%,
      var(--primary-text-color, #1f2933)
    );
    --mc-color-voc: color-mix(
      in srgb,
      var(--mv-voc-color, #db2777) 82%,
      var(--primary-text-color, #1f2933)
    );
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

  /* Keep the alert live region mounted so screen readers observe insertions while taking 0px when empty. */
  .mv-alert-stack.is-empty {
    height: 0;
    overflow: hidden;
    margin-block-end: calc(-1 * var(--mv-stack-gap, 12px));
    pointer-events: none;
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

  .mc-sr-live {
    position: absolute;
    width: 1px;
    height: 1px;
    padding: 0;
    margin: -1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
    border: 0;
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
`;var jt=["6h","24h","7d","30d"],ie="__house__",qt=6e4,Xt=0;function Zt(i){return i==="airflow"||i==="temp"||i==="co2"||i==="voc"||i==="humidity"||i==="hrv"||i==="thermal"}function Jt(i){return i==="6h"||i==="24h"||i==="7d"||i==="30d"}function Qt(i){if(!i||typeof i!="object")return{};let o={};if(typeof i.type=="string"&&(o.type=i.type),(i.scope==="room"||i.scope==="house")&&(o.scope=i.scope),typeof i.unit=="string"){let e=i.unit.trim();e&&(o.unit=e)}else typeof i.unit=="number"&&Number.isFinite(i.unit)&&(o.unit=String(i.unit));if(typeof i.entity=="string"){let e=i.entity.trim();e&&(o.entity=e)}return Zt(i.default_metric)&&(o.default_metric=i.default_metric),Jt(i.default_range)&&(o.default_range=i.default_range),typeof i.show_header=="boolean"&&(o.show_header=i.show_header),typeof i.show_unit_selector=="boolean"&&(o.show_unit_selector=i.show_unit_selector),typeof i.show_profile_badge=="boolean"&&(o.show_profile_badge=i.show_profile_badge),typeof i.compact_title=="boolean"&&(o.compact_title=i.compact_title),typeof i.language=="string"&&i.language.trim()&&(o.language=i.language.trim()),o}var Ht=class extends Be{constructor(){super();this._poll=new tt(this);this._resizeObserver=null;this._observedCard=null;this._lastLiveKey="";this._fetchedSeriesKey="";this._inFlightSeriesKey="";this._seriesSeq=0;this._hasConfig=!1;this._metricChosenByUser=!1;this._seriesMetric="airflow";this._seriesHumidityMode="rh";this._seriesRange="24h";this._seriesTargetKey="";this._cachedMetaRef=null;this._cachedWatchEntityIds=[];this._plotCache=null;this._lastDisplayUnit="";this._hoverPinnedByTouch=!1;this._hoverAnnounceLive=!1;this._touchTapCandidateIdx=null;this._outsideListening=!1;this._onVisibilityChange=()=>{typeof document>"u"||document.hidden||!this._ctrl.data?.found||this._loadingSeries||this._ctrl.serverNowMs()-this._seriesWindowEndMs>=qt&&this._fetchSeries(!0)};this._onOutsidePointerDown=e=>{let t=this.shadowRoot?.querySelector(".mc-plot-wrap"),s=this.shadowRoot?.querySelector(".mc-scrub-dock"),r=typeof e.composedPath=="function"?e.composedPath():[];(!t||!r.includes(t))&&(!s||!r.includes(s))&&this._clearHover()};this._onWindowResize=()=>{this._hoverIdx!==null&&!this._isNarrowPlot&&this._syncTooltipPosition()};this._onExternalSelectUnit=e=>{if(this._config.show_unit_selector!==!0)return;let t=e.detail,s=typeof t?.unitKey=="string"?t.unitKey.trim():"";if(!(!s||!(this._ctrl.data?.available_units??[]).some(a=>a.key===s))&&(this._selectTarget(s),t?.scroll!==!1&&typeof this.scrollIntoView=="function")){let a=typeof window<"u"&&typeof window.matchMedia=="function"&&window.matchMedia("(prefers-reduced-motion: reduce)").matches;this.scrollIntoView({behavior:a?"auto":"smooth",block:"nearest"})}};this._svgUid=++Xt,this._config={},this._metric="airflow",this._humidityMode="rh",this._range="24h",this._selectedTarget=null,this._switchingTarget=!1,this._seriesMap={},this._hiddenSeries=[];let e=Date.now();this._windowEndMs=e,this._windowStartMs=e-24*36e5,this._seriesWindowEndMs=this._windowEndMs,this._seriesWindowStartMs=this._windowStartMs,this._loadingSeries=!1,this._recorderUnavailable=!1,this._seriesError=null,this._hoverIdx=null,this._liveTick=0,this._isNarrowPlot=!1,this._isWideHeader=!1,this._ctrl=new Je(this,{subscribeType:"meltem_ventilation/subscribe_climate_history_meta",fallbackType:"meltem_ventilation/climate_history_meta",getParams:()=>this._buildWsParams(),getWatchKey:()=>this._computeWatchKey(),onData:t=>{this._handleMetaData(t)}})}static{this.styles=[Ye,je,Ue,qe,Ze,Xe,Ge,Dt]}static{this.properties={_config:{state:!0},_metric:{state:!0},_humidityMode:{state:!0},_range:{state:!0},_selectedTarget:{state:!0},_switchingTarget:{state:!0},_seriesMap:{state:!0},_hiddenSeries:{state:!0},_windowStartMs:{state:!0},_windowEndMs:{state:!0},_loadingSeries:{state:!0},_recorderUnavailable:{state:!0},_seriesError:{state:!0},_hoverIdx:{state:!0},_liveTick:{state:!0},_isNarrowPlot:{state:!0},_isWideHeader:{state:!0}}}static getStubConfig(){return he("meltem-climate-chart-card").stubConfig()}static getConfigForm(){return he("meltem-climate-chart-card").configForm?.()??{}}connectedCallback(){super.connectedCallback();let e=this.clientWidth;if(Number.isFinite(e)&&e>0){let t=Math.max(0,e-32);this._isNarrowPlot=t<480,this._isWideHeader=t>=680}typeof document<"u"&&document.addEventListener("visibilitychange",this._onVisibilityChange),typeof window<"u"&&window.addEventListener(ke,this._onExternalSelectUnit),this._poll.running||this._poll.ensure(()=>{this._ctrl.data?.found&&(typeof document>"u"||!document.hidden)&&this._fetchSeries(!0)},at),this._ctrl.data?.found&&this._fetchSeries(!1),this._syncCardObserver()}disconnectedCallback(){super.disconnectedCallback(),typeof document<"u"&&document.removeEventListener("visibilitychange",this._onVisibilityChange),typeof window<"u"&&window.removeEventListener(ke,this._onExternalSelectUnit),this._resizeObserver?.disconnect(),this._resizeObserver=null,this._observedCard=null,this._clearHover(),this._seriesSeq+=1,this._inFlightSeriesKey="",this._loadingSeries=!1,this._switchingTarget=!1,this._poll.stop()}updated(){this._syncCardObserver(),this._hoverIdx!==null&&!this._isNarrowPlot&&this._syncTooltipPosition()}_syncCardObserver(){let e=this.renderRoot.querySelector("ha-card");if(!(!e||e===this._observedCard)){if(typeof ResizeObserver>"u"){this._observedCard=e;return}this._resizeObserver?this._observedCard&&this._resizeObserver.unobserve(this._observedCard):this._resizeObserver=new ResizeObserver(t=>{let s=t[t.length-1]?.contentRect.width??0;s>0&&(this._isNarrowPlot=s<480,this._isWideHeader=s>=680)}),this._resizeObserver.observe(e),this._observedCard=e}}_addOutsideHoverListeners(){this._outsideListening||typeof document>"u"||(this._outsideListening=!0,document.addEventListener("pointerdown",this._onOutsidePointerDown,!0),typeof window<"u"&&window.addEventListener("resize",this._onWindowResize,{passive:!0}))}_removeOutsideHoverListeners(){!this._outsideListening||typeof document>"u"||(this._outsideListening=!1,document.removeEventListener("pointerdown",this._onOutsidePointerDown,!0),typeof window<"u"&&window.removeEventListener("resize",this._onWindowResize))}_clearHover(){this._hoverIdx=null,this._hoverPinnedByTouch=!1,this._hoverAnnounceLive=!1,this._touchTapCandidateIdx=null,this._removeOutsideHoverListeners()}_syncTooltipPosition(){let e=this.shadowRoot?.querySelector(".mc-plot-wrap"),t=this.shadowRoot?.querySelector(".mc-tooltip");if(!e||!t)return;let s=e.getBoundingClientRect().width,r=t.getBoundingClientRect().width;if(s<=0||r<=0)return;let a=Number(t.dataset.hoverX??"0");if(!Number.isFinite(a))return;let n=4,l=10,c=a/100*s,h=Math.max(n,s-r-n);if(a>55){let u=s-c+l,d=Math.max(n,Math.min(h,u));t.style.right=`${Math.round(d)}px`,t.style.left="auto"}else{let u=c+l,d=Math.max(n,Math.min(h,u));t.style.left=`${Math.round(d)}px`,t.style.right="auto"}}setConfig(e){let t=this._config,s=!this._hasConfig,r=this._metric,a=this._range;this._hasConfig=!0,this._config=Qt(e),this._config.default_metric&&(s||this._config.default_metric!==t.default_metric)&&(this._metric=this._config.default_metric,this._metricChosenByUser=!1,this._hiddenSeries=[]),this._config.default_range&&(s||this._config.default_range!==t.default_range)&&(this._range=this._config.default_range);let l=this._config.show_unit_selector!==!0&&this._selectedTarget!==null||t.scope!==this._config.scope||t.unit!==this._config.unit||t.entity!==this._config.entity;if(l&&(this._clearHover(),this._seriesSeq+=1,this._selectedTarget=null,this._switchingTarget=!1,this._seriesMap={},this._hiddenSeries=[],this._fetchedSeriesKey="",this._inFlightSeriesKey="",this._seriesTargetKey="",this._loadingSeries=!1,this._recorderUnavailable=!1,this._seriesError=null,this._plotCache=null),this._ctrl.resetForConfig(l),!l&&this._ctrl.data?.found){let c=de(this._ctrl.data);c.length>0&&!c.includes(this._metric)&&(this._metric=c[0],this._hiddenSeries=[]),(this._metric!==r||this._range!==a)&&(this._clearHover(),this._fetchSeries(!1))}}set hass(e){if(this._ctrl.setHass(e),e){let t=this._computeLiveKey();if(t!==this._lastLiveKey&&(this._lastLiveKey=t,this._liveTick+=1,this._ctrl.data?.found)){let s=this._effectiveHumidityMode(this._ctrl.data),r=me(this._metric,this._ctrl.data,e.states,s,e.config?.unit_system?.temperature);this._lastDisplayUnit&&r!==this._lastDisplayUnit?(this._lastDisplayUnit=r,this._fetchSeries(!1)):this._lastDisplayUnit=r}}}get hass(){return this._ctrl.hass}getCardSize(){return Ne(he("meltem-climate-chart-card"))}getGridOptions(){return We(he("meltem-climate-chart-card"))}_lang(){return Qe(this._ctrl.hass,this._config.language)}_t(e,t){return Te(it,this._lang(),e,t)}_common(e,t){return Te($e,this._lang(),e,t)}_metricTabLabel(e){switch(e){case"airflow":return this._common("airflow");case"temp":return this._t("tab_temp");case"co2":return this._common("co2");case"voc":return this._common("voc");case"humidity":return this._common("humidity");case"hrv":return this._common("hrv");case"thermal":return this._t("tab_thermal")}}_buildWsParams(){let e={language:this._lang()};return this._selectedTarget===ie?(e.scope="house",e):this._selectedTarget?(e.scope="room",e.unit=this._selectedTarget,e):(this._config.scope&&(e.scope=this._config.scope),this._config.unit&&(e.unit=this._config.unit),this._config.entity&&(e.entity_id=this._config.entity),e)}_effectiveHumidityMode(e){return ue(e)&&(this._humidityMode==="abs"||!Ae(e))?"abs":"rh"}_seriesLabel(e){return e.labelText?e.labelText:e.labelKey?Object.hasOwn($e.en,e.labelKey)?this._common(e.labelKey):this._t(e.labelKey):e.key}_watchEntityIds(){let e=this._ctrl.data??null;if(e!==this._cachedMetaRef){this._cachedMetaRef=e;let t=new Set,s=[],r=a=>{if(a)for(let n of Object.keys(a).sort()){if(n==="airflow_balance")continue;let l=a[n];l&&!t.has(l)&&(t.add(l),s.push(l))}};r(e?.entities);for(let a of e?.compare_units??[])r(a.entities);this._cachedWatchEntityIds=s}return this._cachedWatchEntityIds}_computeWatchKey(){let e=this._ctrl.hass?.states;if(!e)return"";let t=this._watchEntityIds();if(t.length===0)return"";let s="";for(let r=0;r<t.length;r+=1){let a=e[t[r]],n=a?.attributes?.unit_of_measurement;r>0&&(s+="|"),s+=`${a?.state??""}@${typeof n=="string"?n:""}`}return s}_computeLiveKey(){return this._computeWatchKey()}_handleMetaData(e){if(this._switchingTarget=!1,!e.found){this._seriesSeq+=1,this._seriesMap={},this._fetchedSeriesKey="",this._inFlightSeriesKey="",this._loadingSeries=!1,this._recorderUnavailable=!1,this._seriesError=null,this._plotCache=null;return}let t=de(e);t.length>0&&!t.includes(this._metric)?(this._metric=t[0],this._hiddenSeries=[]):!this._metricChosenByUser&&this._config.default_metric&&t.includes(this._config.default_metric)&&(this._metric=this._config.default_metric),this._humidityMode==="abs"&&!ue(e)&&(this._humidityMode="rh",this._hiddenSeries=[]),this._fetchSeries(!1)}async _fetchSeries(e){let t=this._ctrl.hass,s=this._ctrl.data;if(!t||typeof t.callWS!="function"||!s?.found)return;let r=this._metric,a=this._range,n=this._effectiveHumidityMode(s),l=Z(r,s,n),c=l.map(v=>te(v,s)).filter(v=>!!v),h=`${s.scope}|${s.unit_key??""}`,u=me(r,s,t.states,n,t.config?.unit_system?.temperature);if(this._lastDisplayUnit=u,c.length===0){this._seriesSeq+=1,this._seriesMap={},this._seriesMetric=r,this._seriesHumidityMode=n,this._seriesRange=a,this._seriesTargetKey=h,this._fetchedSeriesKey=`${h}|${r}|${n}|${a}||${u}`,this._inFlightSeriesKey="",this._loadingSeries=!1,this._recorderUnavailable=!1,this._seriesError=null,this._plotCache=null;return}let d=`${h}|${r}|${n}|${a}|${c.join(",")}|${u}`;if(!e&&d===this._fetchedSeriesKey){(this._inFlightSeriesKey!==""||this._loadingSeries)&&(this._seriesSeq+=1,this._inFlightSeriesKey="",this._loadingSeries=!1,this._windowStartMs=this._seriesWindowStartMs,this._windowEndMs=this._seriesWindowEndMs);return}if(!e&&d===this._inFlightSeriesKey)return;(this._seriesError!==null||this._recorderUnavailable)&&(this._fetchedSeriesKey=""),this._inFlightSeriesKey=d;let m=++this._seriesSeq;this._loadingSeries=!0,this._recorderUnavailable=!1,this._seriesError=null,this._clearHover();let p=this._ctrl.serverNowMs(),_=p-ct[a]*36e5;this._windowStartMs=_,this._windowEndMs=p;try{let v={};if(oe(a)){let x=a==="30d"?"day":"hour",w=a==="30d"?Le:ye,k={type:"recorder/statistics_during_period",start_time:new Date(_).toISOString(),end_time:new Date(p).toISOString(),statistic_ids:c,period:x,types:["mean","min","max","state"]},T=ft(r,s,t.states,n);T&&(k.units=T);let D=await t.callWS(k);if(m!==this._seriesSeq)return;for(let b of l){let S=te(b,s);S&&(v[b.key]=mt(D,S,w))}}else{let x=await t.callWS({type:"history/history_during_period",start_time:new Date(_).toISOString(),end_time:new Date(p).toISOString(),entity_ids:c,include_start_time_state:!0,minimal_response:!0,no_attributes:!0,significant_changes_only:!1});if(m!==this._seriesSeq)return;for(let w of l){let k=te(w,s);k&&(v[w.key]=pt(dt(x,k,_),He))}}this._fetchedSeriesKey=d,this._seriesMetric=r,this._seriesHumidityMode=n,this._seriesRange=a,this._seriesTargetKey=h,this._seriesWindowStartMs=_,this._seriesWindowEndMs=p,this._seriesMap=v,this._plotCache=null}catch(v){if(m!==this._seriesSeq)return;this._fetchedSeriesKey=d,this._seriesMetric=r,this._seriesHumidityMode=n,this._seriesRange=a,this._seriesTargetKey=h,this._seriesWindowStartMs=_,this._seriesWindowEndMs=p,this._seriesMap={},this._plotCache=null,St(v)?this._recorderUnavailable=!0:this._seriesError=ve(v,void 0,this._lang())}finally{m===this._seriesSeq&&(this._inFlightSeriesKey="",this._loadingSeries=!1)}}_selectMetric(e){this._metric!==e&&(this._metric=e,this._metricChosenByUser=!0,this._hiddenSeries=[],this._clearHover(),this._fetchSeries(!1))}_selectHumidityMode(e){this._humidityMode!==e&&(this._humidityMode=e,this._hiddenSeries=[],this._plotCache=null,this._clearHover(),this._fetchSeries(!1))}_selectRange(e){this._range!==e&&(this._range=e,this._clearHover(),this._fetchSeries(!1))}_toggleSeriesVisibility(e,t){if(t.length<=1)return;if(this._hiddenSeries.includes(e))this._hiddenSeries=this._hiddenSeries.filter(r=>r!==e);else{if(t.filter(a=>!this._hiddenSeries.includes(a.key)).length<=1)return;this._hiddenSeries=[...this._hiddenSeries,e]}this._plotCache=null,this._clearHover()}_handleTabKeydown(e,t,s){if(t.length<=1)return;let r=typeof getComputedStyle=="function"&&getComputedStyle(this).direction==="rtl",a=null;if(e.key==="ArrowRight"?a=r?(s-1+t.length)%t.length:(s+1)%t.length:e.key==="ArrowLeft"?a=r?(s+1)%t.length:(s-1+t.length)%t.length:e.key==="Home"?a=0:e.key==="End"&&(a=t.length-1),a===null)return;e.preventDefault();let n=t[a];this._selectMetric(n),this.updateComplete.then(()=>{this.shadowRoot?.getElementById(`mc-tab-${n}`)?.focus()})}_selectTarget(e){if(!e)return;let t=this._selectedTarget??(this._ctrl.data?.scope==="house"?ie:this._ctrl.data?.unit_key??"");e===t&&!this._ctrl.error||(this._clearHover(),this._seriesSeq+=1,this._selectedTarget=e,this._switchingTarget=!0,this._seriesMap={},this._hiddenSeries=[],this._fetchedSeriesKey="",this._inFlightSeriesKey="",this._seriesTargetKey="",this._loadingSeries=!1,this._recorderUnavailable=!1,this._seriesError=null,this._plotCache=null,this._ctrl.resetForConfig(!1,!0))}_onUnitSelectChange(e){let t=e.target?.value;t&&this._selectTarget(t)}_onMetaRetryClick(){this._seriesError=null,this._recorderUnavailable=!1,this._fetchedSeriesKey="",this._inFlightSeriesKey="",this._ctrl.retry()}_onSeriesRetryClick(){this._seriesError=null,this._recorderUnavailable=!1,this._fetchedSeriesKey="",this._inFlightSeriesKey="",!this._ctrl.data||this._ctrl.error?this._ctrl.retry():this._fetchSeries(!0)}_effectiveSeriesMap(e,t,s,r){let a={},n=this._ctrl.data,l=this._ctrl.hass?.states,c=n?`${n.scope}|${n.unit_key??""}`:"",h=this._seriesMetric===e&&this._seriesHumidityMode===t&&this._seriesTargetKey===c,u=Math.max(this._ctrl.serverNowMs(),this._seriesWindowEndMs),d=this._seriesRange==="30d"?Le:ye;for(let m of s){let p=[...this._seriesMap[m.key]??[]];if(h&&p.length>0){let _=xe(m,l,n,e,r);if(!_.unavailable&&_.value!==null){let v=p[p.length-1],x=Math.max(u,v.t);if(x-v.t>1e3){let w=!!v.gapAfter||oe(this._seriesRange)&&x-v.t>d;p.push(w?{t:x,v:_.value,gapBefore:!0}:{t:x,v:_.value})}}}a[m.key]=p}return a}_effectiveEndMs(e){let t=Object.values(e).some(s=>s.length>0)?this._seriesWindowEndMs:this._windowEndMs;for(let s of Object.values(e))s.length>0&&(t=Math.max(t,s[s.length-1].t));return t}_visibleSeriesFor(e){if(this._hiddenSeries.length===0||e.length<=1)return e;let t=e.filter(s=>!this._hiddenSeries.includes(s.key));return t.length>0?t:e}_getPlotGeometry(e,t,s,r,a,n){let l=this._visibleSeriesFor(r),c=this._hiddenSeries.join(","),h=[t,s,this._metric,this._humidityMode,this._range,this._seriesMetric,this._seriesHumidityMode,this._seriesRange,this._seriesTargetKey,this._seriesWindowStartMs,this._seriesWindowEndMs,this._windowEndMs,this._liveTick,c,e.operation_mode??"",a,n].join("|"),u=this._plotCache;if(u&&u.cacheKey===h&&u.meta===e&&u.seriesMap===this._seriesMap)return u;let d=this._effectiveSeriesMap(t,s,r,n),m={};for(let E of l)m[E.key]=d[E.key]??[];let p=Object.values(d).some(E=>E.length>0),_=this._seriesWindowStartMs,v=this._effectiveEndMs(d),x=ht(t,this._seriesRange),w=Ke(t,e,s),k=vt(t,e),T=l[0]?.key??"",D=oe(this._seriesRange)&&l.length===1&&!!T&&(m[T]?.some(E=>E.min!==void 0&&E.max!==void 0)??!1),b=gt(t,m,w,D,n,s),S=$t(t,b.ticks,s),A=b.ticks.reduce((E,q)=>{let re=B(q,S,a);return re.length>E.length?re:E},""),O=l.map(E=>E.key),P=Et(m,O),C=w!==null&&w>=b.min&&w<=b.max?W(w,b):null,L=l.some(E=>E.key==="supply_air_temperature"),F=l.some(E=>E.key==="outdoor_air_temperature"),Y=t==="temp"&&L&&F&&(m.supply_air_temperature?.length??0)>=2&&(m.outdoor_air_temperature?.length??0)>0?Mt(m.supply_air_temperature??[],m.outdoor_air_temperature??[],_,v,b):{gainPath:"",coolingPath:"",avgDelta:null,mode:"none"},J=D?Ct(m[T]??[],_,v,b):"",U=[];for(let E of l){let q=m[E.key]??[];if(q.length===0)continue;let re=xt(q,_,v,b,x),_e=E.areaFill?wt(q,_,v,b,x):"",ne=q[q.length-1],g=ne&&!ne.gapAfter?{xPct:N(ne.t,_,v)/G*100,yPct:W(ne.v,b)/V*100}:null;U.push({descriptor:E,linePath:re,areaPath:_e,lastPoint:g})}let R=Tt(_,v,this._seriesRange,a),j=Pt(_,v,this._seriesRange,a),Q=p?we(m,D):null,ce={cacheKey:h,meta:e,seriesMap:this._seriesMap,effectiveMap:d,visibleSeries:l,hasPoints:p,startMs:_,endMs:v,stepMode:x,threshold:w,thresholdY:C,thresholdActive:k,showMinMaxEnv:D,yDomain:b,yDecimals:S,widestTick:A,anchorPoints:P,tempDelta:Y,minMaxPath:J,seriesItems:U,xTicks:R,midnightMarkers:j,bounds:Q};return this._plotCache=ce,ce}_resolvePointerIndex(e,t,s,r){if(t.length===0)return null;let a=e.currentTarget;if(!a)return null;let n=a.getBoundingClientRect();if(n.width<=0)return null;let l=Math.max(0,Math.min(1,(e.clientX-n.left)/n.width)),c=s+l*(r-s);return yt(t,c)}_handlePointerDown(e,t,s,r){let a=this._resolvePointerIndex(e,t,s,r);a!==null&&(e.pointerType==="touch"?(this._touchTapCandidateIdx=this._hoverPinnedByTouch&&this._hoverIdx===a?a:null,this._hoverPinnedByTouch=!0,this._hoverAnnounceLive=!0,this._hoverIdx=a,this._addOutsideHoverListeners()):(this._hoverPinnedByTouch=!1,this._hoverAnnounceLive=!1,this._touchTapCandidateIdx=null,this._removeOutsideHoverListeners(),this._hoverIdx=a))}_handlePointerMove(e,t,s,r){if(e.pointerType==="touch"&&e.buttons===0)return;let a=this._resolvePointerIndex(e,t,s,r);a!==null&&(e.pointerType==="touch"&&a!==this._touchTapCandidateIdx&&(this._touchTapCandidateIdx=null),this._hoverAnnounceLive=!1,this._hoverIdx=a)}_handlePointerUp(e){if(e.pointerType==="touch"&&this._touchTapCandidateIdx!==null){this._clearHover();return}this._touchTapCandidateIdx=null}_handlePlotKeydown(e,t){if(t.length===0)return;if(e.key==="Escape"){this._clearHover();return}if(e.key==="Home"){e.preventDefault(),this._hoverAnnounceLive=!0,this._hoverIdx=0;return}if(e.key==="End"){e.preventDefault(),this._hoverAnnounceLive=!0,this._hoverIdx=t.length-1;return}let s=e.shiftKey?10:1;e.key==="ArrowLeft"?(e.preventDefault(),this._hoverAnnounceLive=!0,this._hoverIdx=this._hoverIdx===null?t.length-1:Math.max(0,this._hoverIdx-s)):e.key==="ArrowRight"&&(e.preventDefault(),this._hoverAnnounceLive=!0,this._hoverIdx=this._hoverIdx===null?0:Math.min(t.length-1,this._hoverIdx+s))}_tabLiveSummary(e,t){let s=this._lang(),r=this._ctrl.hass?.states,a=e==="humidity"?this._effectiveHumidityMode(t):"rh",n=me(e,t,r,a,this._ctrl.hass?.config?.unit_system?.temperature);if(ae(e,t)){let l=Z(e,t,a),c=[];for(let v of l){let x=xe(v,r,t,e,n);!x.unavailable&&x.value!==null&&Number.isFinite(x.value)&&c.push(x.value)}if(c.length===0)return{text:"\u2014"};let h=Math.min(...c),u=Math.max(...c),d=M(e,h,s,n,a),m=M(e,u,s,n,a);return c.length===1||Math.abs(u-h)<.05||d===m?{text:m}:{text:`${B(h,e==="temp"||e==="humidity"&&a==="abs"||e==="airflow"&&(n==="L/s"||n==="l/s"||n==="m\xB3/min")?1:e==="thermal"&&n==="kW"?2:0,s)}\u2013${m}`}}if(e==="airflow"){let l=H("supply_air_flow",r,t,n).value,c=H("extract_air_flow",r,t,n).value;if(l!==null&&c!==null){let h=M("airflow",l,s,n),u=M("airflow",c,s,n);if(h===u)return{text:h};let d=n==="L/s"||n==="l/s"||n==="m\xB3/min"?1:0,m=B(l,d,s),p=B(c,d,s);return{text:`${m}\xA0\u2191 / ${p}\xA0\u2193\xA0${n}`,srText:`${this._common("supply")} ${h}, ${this._common("extract")} ${u}`}}return l!==null?{text:M("airflow",l,s,n)}:c!==null?{text:M("airflow",c,s,n)}:{text:"\u2014"}}if(e==="temp"){let l=H("extract_air_temperature",r,t,n).value??H("supply_air_temperature",r,t,n).value??H("exhaust_temperature",r,t,n).value;return{text:M("temp",l,s,n)}}if(e==="co2")return{text:M("co2",H("co2_extract_air",r,t,n).value,s,n)};if(e==="voc"){let l=H("voc_supply_air",r,t,n).value??H("voc_extract_air",r,t,n).value;return{text:M("voc",l,s,n)}}if(e==="humidity"){if(a==="abs"){let c=H("absolute_humidity_extract_air",r,t,n).value??H("absolute_humidity_supply_air",r,t,n).value;return{text:M("humidity",c,s,n,"abs")}}let l=H("humidity_extract_air",r,t,n).value??H("humidity_supply_air",r,t,n).value;return{text:M("humidity",l,s,n)}}if(e==="thermal"){let l=H("heat_recovery_power",r,t,n).value??H("heat_loss_power",r,t,n).value;return{text:M("thermal",l,s,n)}}return{text:M("hrv",H("heat_recovery_efficiency",r,t,n).value,s,n)}}_renderUnitSwitcher(e){let t=this._selectedTarget??(e.scope==="house"?ie:e.unit_key??""),s=this._t("scope_house");return this._isWideHeader&&e.available_units.length<=4&&e.found?f`
        <div
          class="mv-segmented mc-unit-pills"
          role="group"
          aria-label=${this._t("unit_selector_aria")}
        >
          <button
            type="button"
            class="mv-seg-btn ${t===ie?"is-active":""}"
            aria-pressed=${t===ie?"true":"false"}
            @click=${()=>this._selectTarget(ie)}
          >
            <span class="mc-unit-pill-text">${s}</span>
          </button>
          ${e.available_units.map(r=>f`
              <button
                type="button"
                class="mv-seg-btn ${r.key===t?"is-active":""}"
                aria-pressed=${r.key===t?"true":"false"}
                @click=${()=>this._selectTarget(r.key)}
              >
                ${r.available?y:f`<span class="mc-unit-offline-dot" aria-hidden="true"></span>`}
                <span class="mc-unit-pill-text">${r.name}</span>
                ${r.available?y:f`<span class="mv-sr-only"> (${this._t("unit_offline_suffix")})</span>`}
              </button>
            `)}
        </div>
      `:f`
      <select
        class="mv-select mc-unit-select"
        aria-label=${this._t("unit_selector_aria")}
        .value=${Ve(t)}
        @change=${this._onUnitSelectChange}
      >
        ${!e.found&&!t?f`<option value="" disabled ?selected=${!t}>—</option>`:y}
        <option value=${ie} ?selected=${t===ie}>
          ${s}
        </option>
        ${e.available_units.map(r=>f`
            <option value=${r.key} ?selected=${r.key===t}>
              ${r.available?r.name:`${r.name} (${this._t("unit_offline_suffix")})`}
            </option>
          `)}
      </select>
    `}_renderHeader(e){if(this._config.show_header===!1)return y;let t=this._config.show_unit_selector===!0&&e.available_units.length>=2,s=this._config.show_profile_badge!==!1,r=(e.compare_units?.length??0)>0?this._t("title_house_compare"):this._t("title_house"),a=t?this._t("title"):e.scope==="house"?r:this._config.compact_title?this._t("title_room_short"):`${e.name}`;return f`
      <div class="mv-card-header">
        <span class="mv-card-title">
          <ha-icon icon="mdi:chart-areaspline" aria-hidden="true"></ha-icon>
          <span>${a}</span>
        </span>
        <span class="mc-header-right">
          ${t?this._renderUnitSwitcher(e):s&&e.profile_label?f`<span class="mv-chip">${e.profile_label}</span>`:y}
        </span>
      </div>
    `}_orderedCrosshairRows(e,t,s,r,a,n){let l=s.map(c=>({descriptor:c,val:K(r[c.key]??[],a,!1,n)}));return ae(t,e)&&l.sort((c,h)=>c.val===null&&h.val===null?0:c.val===null?1:h.val===null?-1:h.val-c.val),l}_computeCrosshairExtraLine(e,t,s,r,a,n,l,c,h,u){let d=ae(t,e);if(d&&r.length>=2){let p=[];for(let _ of r){let v=K(a[_.key]??[],n,!1);v!==null&&Number.isFinite(v)&&p.push(v)}if(p.length>=2){let _=Math.max(...p)-Math.min(...p);return this._t("tooltip_spread",{delta:M(t,_,u,h,s)})}return""}let m=new Set(r.map(p=>p.key));if(!d&&t==="airflow"){if(m.has("supply_air_flow")&&m.has("extract_air_flow")){let p=K(a.supply_air_flow??[],n,!1,c),_=K(a.extract_air_flow??[],n,!1,c);if(p!==null&&_!==null)return`${this._t("series_balance")}: ${le("airflow",p-_,u,h)}`}}else if(!d&&t==="temp"){if(m.has("supply_air_temperature")&&m.has("outdoor_air_temperature")){let p=K(a.supply_air_temperature??[],n,!1),_=K(a.outdoor_air_temperature??[],n,!1);if(p!==null&&_!==null){let v=p-_;return`${v<-.2?this._common("temp_cooling"):this._common("temp_gain")}: ${le("temp",v,u,h)}`}}}else if(!d&&t==="humidity"&&s==="abs"&&m.has("absolute_humidity_supply_air")&&m.has("absolute_humidity_extract_air")){let p=K(a.absolute_humidity_supply_air??[],n,!1),_=K(a.absolute_humidity_extract_air??[],n,!1);if(p!==null&&_!==null)return this._t("tooltip_dehum_delta",{delta:le("abs_humidity",p-_,u,h)})}if(oe(this._seriesRange)&&r.length===1&&l!==null){let p=a[r[0].key]?.[l];if(p&&p.min!==void 0&&p.max!==void 0)return this._t("tooltip_minmax",{min:M(t,p.min,u,h,s),max:M(t,p.max,u,h,s)})}return""}_renderAirflowBalanceChip(e,t,s){let r=this._ctrl.hass?.states,a=H("supply_air_flow",r,e,t).value,n=H("extract_air_flow",r,e,t).value,l=null;return a!==null&&n!==null?l=a-n:l=H("airflow_balance",r,e,t).value,l===null||!Number.isFinite(l)?y:Math.abs(l)<.5?f`
        <span class="mv-chip is-compact is-ok">${this._common("balanced")}</span>
      `:f`
      <span class="mv-chip is-compact is-info">
        ${this._common("balance_delta",{delta:le("airflow",l,s,t)})}
      </span>
    `}_renderSummaryText(e,t,s,r,a,n){if(!s||!t.bounds)return f`<span class="mc-span-text">${this._metricTabLabel(this._metric)}</span>`;let l=this._seriesRange==="30d"?` \xB7 ${this._t("tooltip_avg_daily")}`:this._seriesRange==="7d"?` \xB7 ${this._t("tooltip_avg_hourly")}`:"";if(ae(this._metric,e)){let u=this._t("window_span",{range:this._t(`range_${this._seriesRange}`),min:M(this._metric,t.bounds.min,n,a,r),max:M(this._metric,t.bounds.max,n,a,r)});return f`
        <div class="mc-summary-row">
          <span class="mc-span-text mc-span-strong">
            ${t.visibleSeries.length===1?this._common("rooms_count_one"):this._common("rooms_count",{count:t.visibleSeries.length})}
          </span>
          <span class="mc-span-text" aria-hidden="true">·</span>
          <span class="mc-span-text">${u}${l}</span>
        </div>
      `}if(this._metric==="temp"){let u=[];if(t.tempDelta.avgDelta!==null){let p=t.tempDelta.avgDelta<-.2,_=le("temp",t.tempDelta.avgDelta,n,a);u.push(f`
          <span class="mc-span-text mc-span-strong">
            ${this._t(p?"summary_temp_cooling":"summary_temp_gain",{delta:_})}
          </span>
        `)}let d=t.visibleSeries.some(p=>p.key==="extract_air_temperature")?t.effectiveMap.extract_air_temperature??[]:[],m=we({r:d},!1);if(m)u.push(f`
          <span class="mc-span-text">
            ${this._t("summary_room_span",{min:M("temp",m.min,n,a),max:M("temp",m.max,n,a)})}
          </span>
        `);else{let p=t.visibleSeries.some(v=>v.key==="outdoor_air_temperature")?t.effectiveMap.outdoor_air_temperature??[]:[],_=we({o:p},!1);_&&u.push(f`
            <span class="mc-span-text">
              ${this._t("summary_outdoor_span",{min:M("temp",_.min,n,a),max:M("temp",_.max,n,a)})}
            </span>
          `)}if(u.length>0)return f`
          <div class="mc-summary-row">
            ${u.map((p,_)=>f`
                ${_>0?f`<span class="mc-span-text" aria-hidden="true">·</span>`:y}
                ${p}
              `)}
            ${l?f`<span class="mc-span-text">${l}</span>`:y}
          </div>
        `}if(this._metric==="airflow"){let u=this._t("window_span",{range:this._t(`range_${this._seriesRange}`),min:M("airflow",t.bounds.min,n,a),max:M("airflow",t.bounds.max,n,a)}),d=de(e).length>1;return f`
        <div class="mc-summary-row">
          <span class="mc-span-text">${u}${l}</span>
          ${d?this._renderAirflowBalanceChip(e,a,n):y}
        </div>
      `}let c=this._t("window_span",{range:this._t(`range_${this._seriesRange}`),min:M(this._metric,t.bounds.min,n,a,r),max:M(this._metric,t.bounds.max,n,a,r)}),h="";if(!oe(this._seriesRange)&&(this._metric==="co2"||this._metric==="voc"||this._metric==="humidity")&&t.visibleSeries.length>0){let u=t.effectiveMap[t.visibleSeries[0].key]??[],d=Rt(u);d&&d.v>t.bounds.min&&(h=this._t("summary_peak",{value:M(this._metric,d.v,n,a,r),time:pe(d.t,this._seriesRange,n,t.endMs)}))}return f`
      <div class="mc-summary-row">
        <span class="mc-span-text">${c}${l}</span>
        ${h?f`<span class="mc-span-text">· ${h}</span>`:y}
      </div>
    `}_renderScrubDock(e,t,s,r,a,n,l,c,h,u){let d=this._lang(),m=this._seriesRange==="30d"?this._t("tooltip_avg_daily"):this._seriesRange==="7d"?this._t("tooltip_avg_hourly"):"",p=this._orderedCrosshairRows(e,t,r,a,n,c);return f`
      <div class="mc-scrub-dock">
        <div class="mc-scrub-dock-head">
          <span class="mc-scrub-dock-time">
            <span>${pe(n,this._seriesRange,d,l)}</span>
            ${m?f`<span class="mc-scrub-avg-tag">· ${m}</span>`:y}
          </span>
          ${this._hoverPinnedByTouch?f`
                  <button
                    type="button"
                    class="mc-scrub-dismiss"
                    aria-label=${this._t("scrub_dismiss")}
                    @click=${()=>this._clearHover()}
                  >
                    <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
                  </button>
                `:y}
        </div>
        <div class="mc-scrub-dock-items">
          ${p.map(({descriptor:_,val:v})=>f`
              <span class="mc-scrub-dock-item">
                <span class="mc-tt-dot" style="background:${_.color}"></span>
                <span>${this._seriesLabel(_)}</span>
                <span class="mc-tt-val">
                  ${M(t,v,d,u,s)}
                </span>
              </span>
            `)}
          ${h?f`<span class="mc-scrub-avg-tag">· ${h}</span>`:y}
        </div>
      </div>
    `}_renderPlot(e,t,s,r,a,n){let l=this._lang(),c=Ie[t],h=a.visibleSeries[0]?.color??c,u=`${e.scope}|${e.unit_key??""}`,d=this._effectiveHumidityMode(e),m=this._switchingTarget&&!this._ctrl.error,p=(this._loadingSeries||m)&&(this._seriesMetric!==this._metric||this._seriesHumidityMode!==d||this._seriesRange!==this._range||this._seriesTargetKey!==u);if(this._switchingTarget&&this._ctrl.error)return y;if(this._recorderUnavailable)return f`
        <div class="mc-empty-plot" role="status">
          <ha-icon icon="mdi:database-off-outline" aria-hidden="true"></ha-icon>
          <span>${this._t("recorder_unavailable")}</span>
        </div>
      `;if(this._seriesError)return Pe(this._seriesError,this._common("retry"),()=>this._onSeriesRetryClick());if((this._loadingSeries||m)&&!a.hasPoints)return f`
        <div class="mc-skel-stage" aria-busy="true">
          <div class="mv-skel-box mc-skel-plot"></div>
          <div class="mv-skel-box mc-skel-legend"></div>
        </div>
      `;if(!a.hasPoints)return f`
        <div class="mc-empty-plot" role="status">
          <ha-icon icon="mdi:chart-line-variant" aria-hidden="true"></ha-icon>
          <span>${this._t("no_data")}</span>
        </div>
      `;let{effectiveMap:_,visibleSeries:v,startMs:x,endMs:w,stepMode:k,threshold:T,thresholdY:D,thresholdActive:b,yDomain:S,yDecimals:A,widestTick:O,anchorPoints:P,tempDelta:C,minMaxPath:L,seriesItems:F,xTicks:I,midnightMarkers:Y,bounds:J}=a,U=this._hoverIdx!==null&&this._hoverIdx>=0&&this._hoverIdx<P.length?this._hoverIdx:null,R=U!==null?P[U].t:null,j=R!==null?N(R,x,w)/G*100:null,Q=R!==null?this._computeCrosshairExtraLine(e,t,s,v,_,R,U,k,n,l):"",ce=e.name||(e.scope==="house"?this._t("title_house"):this._t("title")),E=J?this._t("aria_plot_with_bounds",{target:ce,metric:this._metricTabLabel(t),range:this._t(`range_${this._seriesRange}`),min:M(t,J.min,l,n,s),max:M(t,J.max,l,n,s)}):this._t("aria_plot",{target:ce,metric:this._metricTabLabel(t),range:this._t(`range_${this._seriesRange}`)}),q=this._hoverAnnounceLive&&R!==null?[`${pe(R,this._seriesRange,l,w)}: ${this._orderedCrosshairRows(e,t,v,_,R,k).map(({descriptor:g,val:$})=>`${this._seriesLabel(g)} ${M(t,$,l,n,s)}`).join(", ")}`,Q].filter(Boolean).join(". "):"",re=`mc-grad-gain-${this._svgUid}`,_e=`mc-grad-cool-${this._svgUid}`,ne=T!==null?t==="co2"?`${T}${Me(l)?"\xA0":" "}ppm`:`${T}${Me(l)?"\xA0":""}%`:"";return f`
      <div
        class="mc-chart-stage ${p?"is-stale":""}"
        aria-busy=${p?"true":"false"}
        style="--mc-accent:${c};--mc-minmax-color:${h}"
      >
        ${this._isNarrowPlot&&R!==null?this._renderScrubDock(e,t,s,v,_,R,w,k,Q,n):y}

        <div class="mc-plot-area">
          <div class="mc-chart-shell">
            <span class="mc-y-unit" aria-hidden="true">${n}</span>
            <div class="mc-y-axis" aria-hidden="true">
              <span class="mc-y-sizer">${O}</span>
              ${S.ticks.map((g,$)=>{let ee=W(g,S)/V*100,Ce=$===0?"is-bottom":$===S.ticks.length-1?"is-top":"";return f`
                  <span class="mc-y-tick ${Ce}" style="top:${ee.toFixed(2)}%">
                    ${B(g,A,l)}
                  </span>
                `})}
            </div>

            <div
              class="mc-plot-wrap"
              tabindex="0"
              role="application"
              aria-roledescription=${this._t("plot_roledescription")}
              aria-label=${E}
              @pointerdown=${g=>this._handlePointerDown(g,P,x,w)}
              @pointermove=${g=>this._handlePointerMove(g,P,x,w)}
              @pointerup=${g=>this._handlePointerUp(g)}
              @pointerleave=${g=>{g.pointerType!=="touch"&&this._clearHover()}}
              @pointercancel=${()=>{this._clearHover()}}
              @blur=${()=>{this._hoverPinnedByTouch||this._clearHover()}}
              @keydown=${g=>this._handlePlotKeydown(g,P)}
            >
              <svg
                class="mc-plot-svg"
                viewBox="0 0 ${G} ${V}"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id=${re} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="var(--mv-recovery-color, #10b981)" stop-opacity="0.22" />
                    <stop offset="100%" stop-color="var(--mv-recovery-color, #10b981)" stop-opacity="0.05" />
                  </linearGradient>
                  <linearGradient id=${_e} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="var(--mv-supply-color, #0288d1)" stop-opacity="0.22" />
                    <stop offset="100%" stop-color="var(--mv-supply-color, #0288d1)" stop-opacity="0.05" />
                  </linearGradient>
                  ${F.map(({descriptor:g,areaPath:$})=>$?z`
                          <linearGradient
                            id=${`mc-grad-area-${this._svgUid}-${g.key}`}
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop offset="0%" stop-color=${g.color} stop-opacity="0.18" />
                            <stop offset="100%" stop-color=${g.color} stop-opacity="0.02" />
                          </linearGradient>
                        `:y)}
                </defs>

                ${S.ticks.map(g=>{let $=W(g,S).toFixed(2);return z`
                    <line
                      x1="0"
                      x2=${G}
                      y1=${$}
                      y2=${$}
                      stroke="var(--divider-color, rgba(127, 127, 127, 0.2))"
                      stroke-width="1"
                      vector-effect="non-scaling-stroke"
                    />
                  `})}

                ${I.map(g=>{if(g.frac<=.02||g.frac>=.98)return y;let $=(g.frac*G).toFixed(2);return z`
                    <line
                      x1=${$}
                      x2=${$}
                      y1="0"
                      y2=${V}
                      stroke="var(--divider-color, rgba(127, 127, 127, 0.14))"
                      stroke-width="1"
                      stroke-dasharray="2 4"
                      vector-effect="non-scaling-stroke"
                    />
                  `})}

                ${Y.map(g=>{let $=(g.frac*G).toFixed(2);return z`
                    <line
                      x1=${$}
                      x2=${$}
                      y1="0"
                      y2=${V}
                      stroke="var(--secondary-text-color, #888)"
                      stroke-opacity="0.38"
                      stroke-width="1"
                      stroke-dasharray="3 3"
                      vector-effect="non-scaling-stroke"
                    />
                  `})}

                ${C.gainPath?z`<path d=${C.gainPath} fill=${`url(#${re})`} stroke="none" />`:y}
                ${C.coolingPath?z`<path d=${C.coolingPath} fill=${`url(#${_e})`} stroke="none" />`:y}

                ${L?z`<path d=${L} fill="color-mix(in srgb, ${h} 18%, transparent)" stroke="none" />`:y}

                ${D!==null?z`
                        <line
                          x1="0"
                          x2=${G}
                          y1=${D.toFixed(2)}
                          y2=${D.toFixed(2)}
                          stroke="var(--mc-color-threshold)"
                          stroke-opacity=${b===!1?"0.55":"1"}
                          stroke-width="1.5"
                          stroke-dasharray="5 4"
                          vector-effect="non-scaling-stroke"
                        />
                      `:y}

                ${F.map(({descriptor:g,linePath:$,areaPath:ee})=>z`
                    ${ee?z`<path d=${ee} fill=${`url(#mc-grad-area-${this._svgUid}-${g.key})`} stroke="none" />`:y}
                    <path
                      d=${$}
                      fill="none"
                      stroke=${g.color}
                      stroke-width=${g.strokeWidth??2}
                      stroke-dasharray=${g.dash??""}
                      stroke-linejoin="round"
                      stroke-linecap="round"
                      vector-effect="non-scaling-stroke"
                    />
                  `)}

                ${R!==null?z`
                        <line
                          x1=${N(R,x,w).toFixed(2)}
                          x2=${N(R,x,w).toFixed(2)}
                          y1="0"
                          y2=${V}
                          stroke="var(--secondary-text-color, #888)"
                          stroke-width="1"
                          stroke-dasharray="3 3"
                          vector-effect="non-scaling-stroke"
                        />
                      `:y}
              </svg>

              ${R===null?Y.map(g=>f`
                        <span
                          class="mc-midnight-lbl"
                          style="left:${(g.frac*100).toFixed(2)}%"
                          aria-hidden="true"
                        >
                          ${g.label}
                        </span>
                      `):y}

              ${D!==null&&ne&&R===null?f`
                      <span
                        class="mc-threshold-badge ${b===!1?"is-inactive":""}"
                        style="top:${(D/V*100).toFixed(2)}%"
                        aria-hidden="true"
                      >
                        ${ne}
                      </span>
                    `:y}

              ${R===null?F.map(({descriptor:g,lastPoint:$})=>$?f`
                            <span
                              class="mc-live-dot"
                              style="left:${$.xPct.toFixed(2)}%;top:${$.yPct.toFixed(2)}%;background:${g.color}"
                              aria-hidden="true"
                            ></span>
                          `:y):y}

              ${R!==null&&j!==null?v.map(g=>{let $=K(_[g.key]??[],R,!1,k);if($===null)return y;let ee=W($,S)/V*100;return f`
                        <span
                          class="mc-dot-marker"
                          style="left:${j.toFixed(2)}%;top:${ee.toFixed(2)}%;background:${g.color}"
                        ></span>
                      `}):y}

              ${!this._isNarrowPlot&&R!==null&&j!==null?this._renderCrosshairTooltip(e,t,s,v,_,R,w,j,k,Q,n):y}
            </div>
            <span class="mc-sr-live" aria-live="polite" aria-atomic="true">${q}</span>

            <div class="mc-x-wrap" aria-hidden="true">
              <div class="mc-x-ticks">
                ${I.map(g=>f`
                    <span
                      class="mc-x-tick ${g.align==="end"?"is-end":""}"
                      style="left:${(g.frac*100).toFixed(1)}%"
                    ></span>
                  `)}
              </div>
              <div class="mc-x-axis">
                ${I.map(g=>{let $=`is-${g.align}`,ee=g.isSecondary?"is-quarter":"",Ce=g.align==="mid"?`left:${(g.frac*100).toFixed(2)}%`:"";return f`
                    <span class="mc-x-lbl ${$} ${ee}" style=${Ce}>
                      ${g.label}
                    </span>
                  `})}
              </div>
            </div>
          </div>
        </div>

        ${this._renderLegend(e,t,s,r,n,T,b,C,!!L)}
      </div>
    `}_renderCrosshairTooltip(e,t,s,r,a,n,l,c,h,u,d){let m=this._lang(),_=c>55?`right:clamp(4px, ${Math.max(4,100-c+2).toFixed(1)}%, max(4px, calc(100% - 244px)));left:auto`:`left:clamp(4px, ${Math.max(4,c+2).toFixed(1)}%, max(4px, calc(100% - 244px)));right:auto`,v=this._seriesRange==="30d"?this._t("tooltip_avg_daily"):this._seriesRange==="7d"?this._t("tooltip_avg_hourly"):"",x=this._orderedCrosshairRows(e,t,r,a,n,h);return f`
      <div class="mc-tooltip" data-hover-x=${c.toFixed(2)} style=${_}>
        <span class="mc-tt-time">
          <span>${pe(n,this._seriesRange,m,l)}</span>
          ${v?f`<span class="mc-tt-avg">${v}</span>`:y}
        </span>
        ${x.map(({descriptor:w,val:k})=>f`
            <span class="mc-tt-row">
              <span class="mc-tt-series">
                <span class="mc-tt-dot" style="background:${w.color}"></span>
                <span class="mc-tt-name">${this._seriesLabel(w)}</span>
              </span>
              <span class="mc-tt-val">
                ${M(t,k,m,d,s)}
              </span>
            </span>
          `)}
        ${u?f`<span class="mc-tt-meta">${u}</span>`:y}
      </div>
    `}_renderLegendSwatch(e,t){return f`
      <svg
        class="mc-swatch-line ${t?"is-dashed":""}"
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
          stroke-linecap=${t?"butt":"round"}
          stroke-dasharray=${t??""}
        />
      </svg>
    `}_renderLegend(e,t,s,r,a,n,l,c,h){let u=this._lang(),d=this._ctrl.hass?.states,m=r.length>1,p=r.filter(x=>!this._hiddenSeries.includes(x.key)).length,_=!!c.gainPath,v=!!c.coolingPath;return f`
      <div class="mc-legend">
        ${r.map(x=>{let w=this._hiddenSeries.includes(x.key),k=xe(x,d,e,t,a).value,T=k!==null?M(t,k,u,a,s):"",D=this._seriesLabel(x);if(m){let b=!w&&p<=1,S=this._t("series_toggle_aria",{series:D}),A=T?`${S}: ${T}`:S;return f`
              <button
                type="button"
                class="mc-leg-btn ${w?"is-hidden":""}"
                aria-pressed=${w?"false":"true"}
                aria-label=${A}
                ?disabled=${b}
                @click=${()=>this._toggleSeriesVisibility(x.key,r)}
              >
                ${this._renderLegendSwatch(x.color,x.dash)}
                <span>${D}</span>
                ${T?f`<span class="mc-leg-val">${T}</span>`:y}
              </button>
            `}return f`
            <span class="mc-leg-item">
              ${this._renderLegendSwatch(x.color,x.dash)}
              <span>${D}</span>
              ${T?f`<span class="mc-leg-val">${T}</span>`:y}
            </span>
          `})}
        ${_?f`
                <span class="mc-leg-item">
                  <span class="mc-swatch-area"></span>
                  <span>${this._common("temp_gain")}</span>
                  <mv-tooltip
                    text=${this._t("temp_gain_tooltip")}
                    label=${this._t("temp_gain_tooltip_aria")}
                  ></mv-tooltip>
                </span>
              `:y}
        ${v?f`
                <span class="mc-leg-item">
                  <span class="mc-swatch-area is-cooling"></span>
                  <span>${this._common("temp_cooling")}</span>
                  <mv-tooltip
                    text=${this._t("temp_cooling_tooltip")}
                    label=${this._t("temp_gain_tooltip_aria")}
                  ></mv-tooltip>
                </span>
              `:y}
        ${h?f`
                <span class="mc-leg-item">
                  <span class="mc-swatch-minmax"></span>
                  <span>
                    ${this._t(this._seriesRange==="30d"?"series_minmax_daily":"series_minmax")}
                  </span>
                </span>
              `:y}
        ${n!==null?f`
                <span class="mc-leg-item">
                  ${this._renderLegendSwatch("var(--mc-color-threshold)","5 4")}
                  <span>
                    ${this._t(t==="co2"?"threshold_co2":"threshold_humidity",{value:n})}
                  </span>
                  <mv-tooltip
                    text=${this._t(t==="co2"?l===!1?"threshold_tooltip_co2_inactive":"threshold_tooltip_co2":l===!1?"threshold_tooltip_humidity_inactive":"threshold_tooltip_humidity",{value:n})}
                    label=${this._t(t==="co2"?"threshold_tooltip_co2_aria":"threshold_tooltip_humidity_aria")}
                  ></mv-tooltip>
                </span>
              `:y}
      </div>
    `}render(){this._liveTick;let e=this._ctrl.data,t=this._ctrl.loading,s=this._ctrl.error;if(t&&!e){let C=this._config.scope==="house";return f`
        <ha-card>
          <div class="mv-skeleton" aria-busy="true">
            <div class="mv-skel-box" style="width:48%"></div>
            ${C?y:f`
                    <div class="mc-skel-tabs">
                      <div class="mv-skel-box mc-skel-tab"></div>
                      <div class="mv-skel-box mc-skel-tab"></div>
                      <div class="mv-skel-box mc-skel-tab"></div>
                    </div>
                  `}
            <div class="mv-skel-box mc-skel-plot"></div>
          </div>
        </ha-card>
      `}if(s&&!e)return f`
        <ha-card>
          ${Pe(s,this._common("retry"),()=>this._onMetaRetryClick())}
        </ha-card>
      `;if(!e?.found){let C=!!e&&this._config.show_unit_selector===!0&&(e?.available_units?.length??0)>=2;return f`
        <ha-card>
          ${C&&e?this._renderHeader(e):y}
          ${Ee(this._common("unit_not_found"),"mdi:chart-areaspline")}
        </ha-card>
      `}let r=de(e);if(r.length===0)return f`
        <ha-card>
          ${this._renderHeader(e)}
          ${Re(s,this._common("retry"),()=>this._onMetaRetryClick())}
          ${Ee(this._t("no_metrics"),"mdi:chart-line-variant")}
        </ha-card>
      `;let a=this._lang(),n=`${e.scope}|${e.unit_key??""}`,l=this._effectiveHumidityMode(e),c=this._seriesTargetKey===n&&Object.values(this._seriesMap).some(C=>C.length>0),h=this._loadingSeries&&c&&r.includes(this._seriesMetric)?this._seriesMetric:this._metric,u=this._loadingSeries&&c?this._seriesHumidityMode:l,d=Z(this._metric,e,l),m=h===this._metric&&u===l?d:Z(h,e,u),p=me(h,e,this._ctrl.hass?.states,u,this._ctrl.hass?.config?.unit_system?.temperature),_=this._getPlotGeometry(e,h,u,m,a,p),v=this._seriesMetric===this._metric&&this._seriesHumidityMode===l&&this._seriesRange===this._range&&this._seriesTargetKey===n,w=this._visibleSeriesFor(d)[0]??d[0],k=w?te(w,e):void 0,T=w?this._t("open_history_series",{series:this._seriesLabel(w)}):this._t("open_history"),D=Ke(this._metric,e,l),b=this._metric==="humidity"&&ue(e)&&Ae(e),S=r.length>1,A=this._config.show_header===!1&&this._config.show_unit_selector===!0&&e.available_units.length>=2,O=S?null:this._tabLiveSummary(this._metric,e),P=f`
      <div class="mc-toolbar">
        <div class="mc-meta-summary">
          ${O?f`
                  <span class="mc-single-live">
                    <ha-icon icon=${Fe[this._metric]} aria-hidden="true"></ha-icon>
                    ${O.srText?f`
                            <span aria-hidden="true">${O.text}</span>
                            <span class="mv-sr-only">${O.srText}</span>
                          `:f`<span>${O.text}</span>`}
                    ${this._metric==="airflow"?this._renderAirflowBalanceChip(e,p,a):y}
                  </span>
                `:y}
          ${D!==null&&!_.hasPoints?f`
                  <span class="mc-threshold-text">
                    <span>
                      ${this._t(this._metric==="co2"?"threshold_co2":"threshold_humidity",{value:D})}
                    </span>
                  </span>
                `:y}
          ${this._renderSummaryText(e,_,v,u,p,a)}
        </div>

        <div class="mc-controls">
          ${A?this._renderUnitSwitcher(e):y}
          ${b?f`
                  <div
                    class="mv-segmented mc-hum-mode"
                    role="group"
                    aria-label=${this._t("humidity_mode_aria")}
                  >
                    <button
                      type="button"
                      class="mv-seg-btn ${l==="rh"?"is-active":""}"
                      aria-pressed=${l==="rh"?"true":"false"}
                      @click=${()=>this._selectHumidityMode("rh")}
                    >
                      ${this._t("humidity_mode_rh")}
                    </button>
                    <button
                      type="button"
                      class="mv-seg-btn ${l==="abs"?"is-active":""}"
                      aria-pressed=${l==="abs"?"true":"false"}
                      @click=${()=>this._selectHumidityMode("abs")}
                    >
                      ${this._t("humidity_mode_abs")}
                    </button>
                  </div>
                `:y}
          <div
            class="mv-segmented mc-ranges"
            role="group"
            aria-label=${this._t("range_group_aria")}
          >
            ${jt.map(C=>f`
                <button
                  type="button"
                  class="mv-seg-btn ${this._range===C?"is-active":""}"
                  aria-pressed=${this._range===C?"true":"false"}
                  @click=${()=>this._selectRange(C)}
                >
                  ${this._t(`range_${C}`)}
                </button>
              `)}
          </div>
          ${k?f`
                  <button
                    type="button"
                    class="mv-icon-btn"
                    aria-label=${T}
                    title=${T}
                    @click=${()=>et(this,k)}
                  >
                    <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                  </button>
                `:y}
        </div>
      </div>

      ${this._renderPlot(e,h,u,m,_,p)}
    `;return f`
      <ha-card>
        ${this._renderHeader(e)}
        <div class="mv-stack">
          ${Re(s,this._common("retry"),()=>this._onMetaRetryClick())}

          <div
            class="mv-alert-stack ${e.available?"is-empty":""}"
            role="status"
            aria-live="polite"
          >
            ${e.available?y:f`
                    <div class="mv-alert-row sev-warning">
                      <ha-icon
                        class="mv-alert-row-icon"
                        icon="mdi:lan-disconnect"
                        aria-hidden="true"
                      ></ha-icon>
                      <div class="mv-alert-row-text">
                        <span class="mv-alert-row-title">
                          ${this._t(e.scope==="house"?"alert_house_unavailable":"alert_unit_unavailable")}
                        </span>
                      </div>
                    </div>
                  `}
          </div>

          ${S?f`
                  <div
                    class="mc-tabs"
                    data-count=${r.length}
                    role="tablist"
                    aria-label=${this._t("metric_tabs_aria")}
                  >
                    ${r.map((C,L)=>{let F=C===this._metric,I=this._tabLiveSummary(C,e);return f`
                        <button
                          id=${`mc-tab-${C}`}
                          type="button"
                          role="tab"
                          aria-selected=${F?"true":"false"}
                          aria-controls="mc-tabpanel"
                          tabindex=${F?"0":"-1"}
                          class="mc-tab ${F?"is-active":""}"
                          style="--mc-accent:${Ie[C]}"
                          @click=${()=>this._selectMetric(C)}
                          @keydown=${Y=>this._handleTabKeydown(Y,r,L)}
                        >
                          <span class="mc-tab-label">
                            <ha-icon icon=${Fe[C]} aria-hidden="true"></ha-icon>
                            <span class="mc-tab-name">${this._metricTabLabel(C)}</span>
                          </span>
                          <span class="mc-tab-val ${I.text==="\u2014"?"is-muted":""}">
                            ${I.srText?f`
                                    <span aria-hidden="true">${I.text}</span>
                                    <span class="mv-sr-only">${I.srText}</span>
                                  `:I.text}
                          </span>
                        </button>
                      `})}
                  </div>
                `:y}

          ${S?f`
                  <div
                    id="mc-tabpanel"
                    class="mc-tabpanel"
                    role="tabpanel"
                    aria-labelledby=${`mc-tab-${this._metric}`}
                  >
                    ${P}
                  </div>
                `:P}
        </div>
      </ha-card>
    `}};export{ke as CLIMATE_CHART_SELECT_UNIT_EVENT,Ht as MeltemClimateChartCard};
