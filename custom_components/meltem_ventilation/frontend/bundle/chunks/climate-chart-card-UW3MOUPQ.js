// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import"./chunk-RJHOW76G.js";import{b as Sr,e as Hr,j as It,k as Ke,l as Rr}from"./chunk-I7B7RMVY.js";import{C as Cr,H as $t,L as Tr,Q as Rt,aa as At,b as fr,c as b,ca as kr,d as O,f as M,ha as Pr,i as _r,j as yr,oa as $r,p as Oe,s as gr,sa as nt,t as vr,va as ot,w as br,wa as Et,x as xr,y as Mr,ya as Ar,z as wr,za as Ir}from"./chunk-EXCYIKYG.js";import{d as pr}from"./chunk-6DAAAUC2.js";import{A as Ht,e as $,f as V,j as U,k as rt,n as dr,o as kt,q as mr,t as ne,v as hr,w as it,z as Pt}from"./chunk-ESRFGHRV.js";var Ft={en:{title:"Ventilation & climate history",title_room_short:"History",title_house:"Whole-house airflow history",title_house_compare:"Room climate comparison",scope_house:"Whole house",unit_selector_aria:"Select unit or whole house",unit_offline_suffix:"offline",metric_tabs_aria:"Chart metrics",range_group_aria:"Time range",humidity_mode_aria:"Humidity unit",humidity_mode_rh:"% RH",humidity_mode_abs:"g/m\xB3",temp_mode_aria:"Temperature view",temp_mode_summary:"Summary",temp_mode_rooms:"Rooms",airflow_mode_aria:"Airflow view",airflow_mode_total:"Total",airflow_mode_rooms:"Rooms",plot_roledescription:"interactive chart",tab_temp:"Temps",tab_thermal:"Heat",range_6h:"6h",range_24h:"24h",range_7d:"7d",range_30d:"30d",range_365d:"1y",series_balance:"Balance",series_room_temp:"Room (extract)",series_house_room_avg:"Room avg",series_house_supply_avg:"Supply avg",series_house_room_range:"Room range",series_house_exhaust_avg:"Exhaust avg",series_house_exhaust_range:"Exhaust range",series_voc_supply:"Supply VOC",series_voc_extract:"Room VOC",series_humidity_room:"Room RH",series_humidity_supply:"Supply RH",series_abs_humidity_room:"Room moisture",series_abs_humidity_supply:"Supply moisture",series_hrv:"HRV efficiency",series_minmax:"Hourly min\u2013max",series_minmax_daily:"Daily min\u2013max",tooltip_avg_hourly:"Hourly avg",tooltip_avg_daily:"Daily avg",tooltip_minmax:"Min\u2013max: {min} \u2013 {max}",tooltip_room_range_named:"{min} ({min_room}) \u2013 {max} ({max_room})",tooltip_spread:"Spread: {delta}",tooltip_dehum_delta:"Supply vs. room: {delta}",threshold_co2:"CO\u2082 start ({value} ppm)",threshold_humidity:"Humidity start ({value}%)",threshold_tooltip_co2:"Configured CO\u2082 starting point where automatic CO\u2082 control begins ramping airflow.",threshold_tooltip_co2_inactive:"Configured CO\u2082 starting point ({value} ppm). CO\u2082 sensor control is currently not active.",threshold_tooltip_co2_aria:"Info about CO\u2082 starting point",threshold_tooltip_humidity:"Configured humidity starting point where automatic humidity control begins ramping airflow.",threshold_tooltip_humidity_inactive:"Configured humidity starting point ({value}%). Humidity sensor control is currently not active.",threshold_tooltip_humidity_aria:"Info about humidity starting point",temp_gain_tooltip:"Shaded region between outdoor and supply temperature shows the temperature gain from the heat exchanger.",temp_cooling_tooltip:"Shaded region between outdoor and supply temperature shows pre-cooling by the heat exchanger.",temp_gain_tooltip_aria:"Info about temperature gain",temp_cooling_tooltip_aria:"Info about pre-cooling",window_span:"{range} range: {min} \u2013 {max}",summary_avg:"Avg {value}",summary_temp_gain:"Avg \u0394T {delta}",summary_temp_cooling:"Avg cooling {delta}",summary_room_span:"Room {min} \u2013 {max}",summary_exhaust_span:"Exhaust {min} \u2013 {max}",summary_outdoor_span:"Outdoor {min} \u2013 {max}",summary_peak:"Peak {value} ({time})",din_ref_fl:"FL {value}",din_ref_nl:"NL {value}",din_ref_fl_aria:"DIN 1946-6 moisture protection target ({value})",din_ref_nl_aria:"DIN 1946-6 nominal ventilation target ({value})",status_band_intensive:"Intensive",status_band_frost:"Frost protection",status_band_cross_vent:"Cross-vent / 1-way",status_band_tooltip:"Status: {states}",no_temp_sensor_hint:"Without room temperature sensor: {units}",no_temp_sensor_tooltip_aria:"Units without room temperature sensor",no_exhaust_sensor_hint:"Without exhaust air temperature sensor: {units}",no_exhaust_sensor_tooltip_aria:"Units without exhaust temperature sensor",series_toggle_aria:"Toggle {series} series",scrub_dismiss:"Close inspection readout",open_history_series:"Open Home Assistant history: {series}",no_data:"No recorded history data for this time range yet.",no_metrics:"No enabled history sensors found for this selection.",recorder_unavailable:"The Home Assistant Recorder is not available \u2014 history charts require the Recorder integration.",live_paused:"Live paused",alert_gateway_offline:"Meltem gateway is disconnected \u2014 live readings are paused.",alert_initializing:"Reading initial data after restart\u2026",alert_unit_unavailable:"Unit is currently unavailable \u2014 live readings are paused.",alert_house_unavailable:"All units are currently unavailable \u2014 live readings are paused.",aria_plot:"{target} \u2014 {metric} history over {range}. Use left and right arrow keys to inspect values.",aria_plot_with_bounds:"{target} \u2014 {metric} history over {range}, ranging from {min} to {max}. Use left and right arrow keys to inspect values.",metric_exhaust_temp:"Exhaust"},de:{title:"L\xFCftungs- & Klimaverlauf",title_room_short:"Verlauf",title_house:"Gesamtluftstrom-Verlauf",title_house_compare:"Raumklima-Vergleich",scope_house:"Gesamtes Haus",unit_selector_aria:"Ger\xE4t oder gesamtes Haus ausw\xE4hlen",unit_offline_suffix:"offline",metric_tabs_aria:"Diagramm-Metriken",range_group_aria:"Zeitraum",humidity_mode_aria:"Feuchte-Einheit",humidity_mode_rh:"%\xA0rF",humidity_mode_abs:"g/m\xB3",temp_mode_aria:"Temperaturansicht",temp_mode_summary:"\xDCbersicht",temp_mode_rooms:"R\xE4ume",airflow_mode_aria:"Luftstromansicht",airflow_mode_total:"Gesamt",airflow_mode_rooms:"R\xE4ume",plot_roledescription:"interaktives Diagramm",tab_temp:"Temp.",tab_thermal:"W\xE4rme",range_6h:"6\xA0Std.",range_24h:"24\xA0Std.",range_7d:"7\xA0Tage",range_30d:"30\xA0Tage",range_365d:"1J",series_balance:"Bilanz",series_room_temp:"Raum (Abluft)",series_house_room_avg:"Raum-\xD8",series_house_supply_avg:"Zuluft-\xD8",series_house_room_range:"Raumspanne",series_house_exhaust_avg:"Fortluft-\xD8",series_house_exhaust_range:"Fortluftspanne",series_voc_supply:"Zuluft-VOC",series_voc_extract:"Raum-VOC",series_humidity_room:"Raum-rF",series_humidity_supply:"Zuluft-rF",series_abs_humidity_room:"Raumfeuchte",series_abs_humidity_supply:"Zuluftfeuchte",series_hrv:"WRG-Wirkungsgrad",series_minmax:"Min\u2013Max (st\xFCndlich)",series_minmax_daily:"Min\u2013Max (t\xE4glich)",tooltip_avg_hourly:"Stunden-\xD8",tooltip_avg_daily:"Tages-\xD8",tooltip_minmax:"Min\u2013Max: {min} \u2013 {max}",tooltip_room_range_named:"{min} ({min_room}) \u2013 {max} ({max_room})",tooltip_spread:"Spanne: {delta}",tooltip_dehum_delta:"Zuluft zu Raum: {delta}",threshold_co2:"CO\u2082-Startpunkt ({value}\xA0ppm)",threshold_humidity:"Feuchte-Startpunkt ({value}\xA0%)",threshold_tooltip_co2:"Eingestellter CO\u2082-Startpunkt, ab dem die automatische CO\u2082-Regelung den Luftstrom erh\xF6ht.",threshold_tooltip_co2_inactive:"Eingestellter CO\u2082-Startpunkt ({value}\xA0ppm). Die CO\u2082-Sensorregelung ist derzeit nicht aktiv.",threshold_tooltip_co2_aria:"Info zum CO\u2082-Startpunkt",threshold_tooltip_humidity:"Eingestellter Feuchte-Startpunkt, ab dem die automatische Feuchteregelung den Luftstrom erh\xF6ht.",threshold_tooltip_humidity_inactive:"Eingestellter Feuchte-Startpunkt ({value}\xA0%). Die Feuchte-Sensorregelung ist derzeit nicht aktiv.",threshold_tooltip_humidity_aria:"Info zum Feuchte-Startpunkt",temp_gain_tooltip:"Die schattierte Fl\xE4che zwischen Au\xDFen- und Zulufttemperatur zeigt den Temperaturgewinn durch den W\xE4rmetauscher.",temp_cooling_tooltip:"Die schattierte Fl\xE4che zwischen Au\xDFen- und Zulufttemperatur zeigt die Vork\xFChlung durch den W\xE4rmetauscher.",temp_gain_tooltip_aria:"Info zum Temperaturgewinn",temp_cooling_tooltip_aria:"Info zur Vork\xFChlung",window_span:"Bereich {range}: {min} \u2013 {max}",summary_avg:"\xD8\xA0{value}",summary_temp_gain:"\xD8\xA0\u0394T {delta}",summary_temp_cooling:"\xD8\xA0K\xFChlung {delta}",summary_room_span:"Raum {min} \u2013 {max}",summary_exhaust_span:"Fortluft {min} \u2013 {max}",summary_outdoor_span:"Au\xDFen {min} \u2013 {max}",summary_peak:"Spitze {value} ({time})",din_ref_fl:"FL\xA0{value}",din_ref_nl:"NL\xA0{value}",din_ref_fl_aria:"DIN-1946-6-Ziel Feuchteschutz ({value})",din_ref_nl_aria:"DIN-1946-6-Ziel Nennl\xFCftung ({value})",status_band_intensive:"Intensiv",status_band_frost:"Frostschutz",status_band_cross_vent:"Querl\xFCftung / einseitig",status_band_tooltip:"Status: {states}",no_temp_sensor_hint:"Ohne Raumtemperatursensor: {units}",no_temp_sensor_tooltip_aria:"Ger\xE4te ohne Raumtemperatursensor",no_exhaust_sensor_hint:"Ohne Fortlufttemperatursensor: {units}",no_exhaust_sensor_tooltip_aria:"Ger\xE4te ohne Fortluftsensor",series_toggle_aria:"Kurve {series} ein- oder ausblenden",scrub_dismiss:"Wertanzeige schlie\xDFen",open_history_series:"Home-Assistant-Verlauf \xF6ffnen: {series}",no_data:"F\xFCr diesen Zeitraum liegen noch keine Verlaufsdaten vor.",no_metrics:"Keine aktivierten Verlaufssensoren f\xFCr diese Auswahl gefunden.",recorder_unavailable:"Der Home-Assistant-Recorder ist nicht verf\xFCgbar \u2013 Verlaufsdiagramme ben\xF6tigen die Recorder-Integration.",live_paused:"Live pausiert",alert_gateway_offline:"Meltem-Gateway ist getrennt \u2013 aktuelle Messwerte pausieren.",alert_initializing:"Erste Daten werden nach dem Neustart eingelesen\u2026",alert_unit_unavailable:"Das Ger\xE4t ist derzeit nicht verf\xFCgbar \u2013 aktuelle Messwerte pausieren.",alert_house_unavailable:"Alle Ger\xE4te sind derzeit nicht verf\xFCgbar \u2013 aktuelle Messwerte pausieren.",aria_plot:"{target} \u2013 Verlauf f\xFCr {metric} \xFCber {range}. Werte mit den Pfeiltasten links und rechts ablesen.",aria_plot_with_bounds:"{target} \u2013 Verlauf f\xFCr {metric} \xFCber {range}, Bereich von {min} bis {max}. Werte mit den Pfeiltasten links und rechts ablesen.",metric_exhaust_temp:"Fortluft"}};var ge="house_temp_avg",pe="house_exhaust_avg",Se="house_supply_avg",G="house_outdoor_temp",Z=400,z=164,Dt=6,We=90,Nr=300*1e3,Re=1.5*36e5,at=36*36e5,Ae=864e13,Di=400,Br={weekday:"short",day:"numeric"},Li={day:"numeric",month:"short"},Ni={month:"short"},Bi={month:"short",year:"2-digit"},Oi={hour:"2-digit",minute:"2-digit"},Ki={weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"},Ui={weekday:"short",day:"numeric",month:"short"},Wi={day:"numeric",month:"short",year:"numeric"},Vi={weekday:"short",day:"numeric",hour:"2-digit",minute:"2-digit"},zi={hour:"2-digit",minute:"2-digit"},lt={"6h":6,"24h":24,"7d":168,"30d":720,"365d":24*365},Ve={airflow:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))",temp:"var(--mc-color-extract, var(--mv-extract-color, #f57c00))",co2:"var(--mc-color-co2, var(--mv-co2-color, #8b5cf6))",voc:"var(--mc-color-voc, var(--mv-voc-color, #db2777))",humidity:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))",hrv:"var(--mc-color-recovery, var(--mv-recovery-color, #10b981))",thermal:"var(--mc-color-recovery, var(--mv-recovery-color, #10b981))"},Kt={airflow:"mdi:weather-windy",temp:"mdi:thermometer",co2:"mdi:molecule",voc:"mdi:air-purifier",humidity:"mdi:water-percent",hrv:"mdi:swap-horizontal-circle-outline",thermal:"mdi:fire"},te=[{color:"var(--mc-room-0, #0288d1)"},{color:"var(--mc-room-1, #f57c00)"},{color:"var(--mc-room-2, #10b981)"},{color:"var(--mc-room-3, #8b5cf6)"},{color:"var(--mc-room-4, #db2777)",dash:"6 3"},{color:"var(--mc-room-5, #00897b)",dash:"3 3"},{color:"var(--mc-room-6, #dc2626)",dash:"8 3 2 3"},{color:"var(--mc-room-7, #607d8b)",dash:"2 3"}],Gi=[{key:"absolute_humidity_extract_air",labelKey:"series_abs_humidity_room",color:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))"},{key:"absolute_humidity_supply_air",labelKey:"series_abs_humidity_supply",color:"var(--mc-color-outdoor, var(--mv-outdoor-color, #26a69a))",dash:"4 3"}],Yi={airflow:[{key:"supply_air_flow",labelKey:"supply",color:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))",strokeWidth:2.6,areaFill:!0},{key:"extract_air_flow",labelKey:"extract",color:"var(--mc-color-extract, var(--mv-extract-color, #f57c00))",dash:"6 6",strokeWidth:2.3}],temp:[{key:"extract_air_temperature",labelKey:"series_room_temp",color:"var(--mc-color-extract, var(--mv-extract-color, #f57c00))"},{key:"supply_air_temperature",labelKey:"supply",color:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))"},{key:"outdoor_air_temperature",labelKey:"outdoor_air",color:"var(--mc-color-outdoor, var(--mv-outdoor-color, #26a69a))"},{key:"exhaust_temperature",labelKey:"exhaust",color:"var(--mc-color-exhaust, var(--mv-exhaust-color, #78909c))",dash:"4 3"}],co2:[{key:"co2_extract_air",labelKey:"co2",color:"var(--mc-color-co2, var(--mv-co2-color, #8b5cf6))",areaFill:!0}],voc:[{key:"voc_supply_air",labelKey:"series_voc_supply",color:"var(--mc-color-voc, var(--mv-voc-color, #db2777))",areaFill:!0},{key:"voc_extract_air",labelKey:"series_voc_extract",color:"var(--mc-color-co2, var(--mv-co2-color, #8b5cf6))",dash:"4 3"}],humidity:[{key:"humidity_extract_air",labelKey:"series_humidity_room",color:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))"},{key:"humidity_supply_air",labelKey:"series_humidity_supply",color:"var(--mc-color-outdoor, var(--mv-outdoor-color, #26a69a))",dash:"4 3"}],hrv:[{key:"heat_recovery_efficiency",labelKey:"series_hrv",color:"var(--mc-color-recovery, var(--mv-recovery-color, #10b981))",areaFill:!0}],thermal:[{key:"heat_recovery_power",labelKey:"recovered_heat",color:"var(--mc-color-recovery, var(--mv-recovery-color, #10b981))",areaFill:!0},{key:"heat_loss_power",labelKey:"heat_loss",color:"var(--mc-color-extract, var(--mv-extract-color, #f57c00))",dash:"6 4"}]},Xi=["airflow","temp","co2","voc","humidity","hrv","thermal"];function Ut(t,e){return t==="airflow"&&(e==="6h"||e==="24h")?"step-after":"linear"}function ce(t){return t==="7d"||t==="30d"||t==="365d"}function Er(t){if(!Number.isFinite(t))return null;let e=Math.abs(t)<1e12?t*1e3:t;return Math.abs(e)>Ae?null:e===0?0:e}function ae(t){if(typeof t=="number")return Er(t);if(typeof t=="string"){let e=t.trim();if(!e)return null;let r=Number(e);if(Number.isFinite(r))return Er(r);let i=Date.parse(e);return Number.isFinite(i)&&Math.abs(i)<=Ae?i:null}return null}function He(t){if(typeof t=="number")return Number.isFinite(t)?t===0?0:t:null;if(typeof t=="string"){let e=t.trim().toLowerCase();if(!e||e==="unknown"||e==="unavailable"||e==="none")return null;let r=Number(e);return Number.isFinite(r)?r===0?0:r:null}return null}function Wt(t){t.sort((r,i)=>r.t-i.t);let e=[];for(let r of t)e.length>0&&e[e.length-1].t===r.t?e[e.length-1]=r:e.push(r);return e}function Or(t,e,r){if(!t||typeof t!="object"||!Object.hasOwn(t,e))return[];let i=t[e];if(!Array.isArray(i))return[];let o=[];for(let l of i){if(!l||typeof l!="object")continue;let d=l,c=ae(d.lu)??ae(d.lc)??ae(d.last_updated)??ae(d.last_changed);if(c===null)continue;let u=d.s!==void 0?d.s:d.state;o.push({t:c,v:He(u)})}let n=Wt(o);if(typeof r=="number"&&Number.isFinite(r)){let l=null,d=[];for(let c of n)c.t<=r?l=c:d.push(c);l&&(n=[{t:r,v:l.v},...d])}let s=[],a=!1;for(let l of n){if(l.v===null){if(!a&&s.length>0){let d=s[s.length-1];l.t>d.t&&s.push({t:l.t,v:d.v})}a=!0;continue}s.push(s.length>0&&a?{t:l.t,v:l.v,gapBefore:!0}:{t:l.t,v:l.v}),a=!1}if(a&&s.length>0){let l=s.length-1;s[l]={...s[l],gapAfter:!0}}return s}function Kr(t,e,r=Re){if(!t||typeof t!="object"||!Object.hasOwn(t,e))return[];let i=t[e];if(!Array.isArray(i))return[];let o=Number.isFinite(r)&&r>0?r:Re,n=[];for(let d of i){if(!d||typeof d!="object")continue;let c=d,u=ae(c.start)??ae(c.end);if(u===null)continue;let h=He(c.mean)??He(c.state);if(h===null){n.push({t:u,pt:null});continue}let m=He(c.min),f=He(c.max),g=m!==null&&f!==null?{t:u,v:h,min:Math.min(m,h),max:Math.max(f,h)}:{t:u,v:h};n.push({t:u,pt:g})}let s=Wt(n),a=[],l=!1;for(let d of s){if(d.pt===null){l=!0;continue}let c=a.length>0?a[a.length-1]:null,u=c!==null&&(l||d.pt.t-c.t>o);a.push(u?{...d.pt,gapBefore:!0}:d.pt),l=!1}if(l&&a.length>0){let d=a.length-1;a[d]={...a[d],gapAfter:!0}}return a}function ze(t){if(t.length===0)return[];let e=[],r=[];for(let i of t)i.gapBefore&&r.length>0?(e.push(r),r=[i]):r.push(i);return e.push(r),e}function Ue(t,e,r,i){return e?{...t,min:Math.min(t.v,r),max:Math.max(t.v,i)}:t}function Fr(t,e){if(t.length<=e*2)return[...t];let r=t[0],i=t[t.length-1],o=t.length-2,n=e-1,s=[r];for(let a=0;a<n;a+=1){let l=1+Math.floor(a*o/n),d=1+Math.floor((a+1)*o/n),c=l,u=l,h=!1,m=Number.POSITIVE_INFINITY,f=Number.NEGATIVE_INFINITY;for(let g=l;g<d;g+=1){let _=t[g];_.v<t[c].v&&(c=g),_.v>t[u].v&&(u=g),_.min!==void 0&&_.max!==void 0&&Number.isFinite(_.min)&&Number.isFinite(_.max)&&(h=!0,_.min<m&&(m=_.min),_.max>f&&(f=_.max))}c===u?s.push(Ue(t[c],h,m,f)):c<u?s.push(Ue(t[c],h,m,f),Ue(t[u],h,m,f)):s.push(Ue(t[u],h,m,f),Ue(t[c],h,m,f))}return s.push(i),s}function Vt(t,e=We){if(!Number.isFinite(e))return[...t];let r=Math.floor(e);if(t.length<=r*2||r<2)return[...t];let i=ze(t);if(i.length<=1)return Fr(t,r);let o=t.length,n=[];for(let s of i){let a=Math.max(2,Math.round(s.length/o*r));n.push(...Fr(s,a))}return n}function Ur(t){return t!=="airflow"&&t!=="thermal"}function Ge(t){return t?.found?t.scope==="house"?t.compare_units.some(e=>!!e.entities.humidity_extract_air):!!(t.entities.humidity_extract_air||t.entities.humidity_supply_air):!1}function Te(t){return t?.found?t.scope==="house"?t.compare_units.some(e=>!!e.entities.absolute_humidity_extract_air):!!(t.entities.absolute_humidity_extract_air||t.entities.absolute_humidity_supply_air):!1}function ue(t){return!t?.found||t.scope!=="house"?[]:t.compare_units.filter(e=>!!e.entities.extract_air_temperature)}function fe(t){return!t?.found||t.scope!=="house"?[]:t.compare_units.filter(e=>!!e.entities.exhaust_temperature)}function re(t){return!t?.found||t.scope!=="house"?!1:ue(t).length===0&&!t.compare_units.some(e=>!!e.entities.supply_air_temperature)&&fe(t).length>0}function _e(t){return!t?.found||t.scope!=="house"?[]:t.compare_units.filter(e=>!!(e.entities.supply_air_flow||e.entities.extract_air_flow))}function ct(t){return _e(t).length>=2}function ut(t,e,r="total"){return!!(e?.found&&e.scope==="house"&&t==="airflow"&&r==="rooms"&&_e(e).length>0)}function dt(t){return ue(t).length>=2||re(t)&&fe(t).length>=2}function Wr(t){if(!t?.found||t.scope!=="house"||t.available_units.length===0)return[];if(re(t)){let r=new Set(fe(t).map(i=>i.key));return t.available_units.filter(i=>!r.has(i.key))}let e=new Set(ue(t).map(r=>r.key));return t.available_units.filter(r=>!e.has(r.key))}function ie(t,e){return!!(e?.found&&e.scope==="house"&&t==="temp"&&e.compare_units.length>0)}function ve(t,e,r="total"){return ut(t,e,r)?!0:!!(e?.found&&e.scope==="house"&&Ur(t)&&e.compare_units.length>0)}function mt(t){return!t?.found||t.scope!=="house"?!1:t.compare_units.some(e=>!!(e.entities.extract_air_temperature||e.entities.supply_air_temperature||e.entities.outdoor_air_temperature||e.entities.exhaust_temperature||e.entities.humidity_extract_air||e.entities.absolute_humidity_extract_air||e.entities.co2_extract_air||e.entities.voc_supply_air||e.entities.voc_extract_air||e.entities.heat_recovery_efficiency))}function Ie(t,e,r="summary"){if(!ie(t,e)||r!=="rooms")return[];if(!e)return[];let i=e.compare_units.some(n=>!!n.entities.extract_air_temperature)||re(e),o=e.compare_units.some(n=>!!n.entities.outdoor_air_temperature)||!!e.entities.outdoor_air_temperature;return i&&o?[G]:[]}function ht(t,e){return t.entityId??$(e?.entities,t.key)}function ji(t,e,r){switch(t){case"temp":return"extract_air_temperature";case"co2":return"co2_extract_air";case"voc":return e.voc_supply_air?"voc_supply_air":"voc_extract_air";case"humidity":return r?"absolute_humidity_extract_air":"humidity_extract_air";case"hrv":return"heat_recovery_efficiency"}}function st(t,e,r=2){if(e.length>0)return{key:G,labelKey:"outdoor_air",entityId:e.length===1?e[0].entities.outdoor_air_temperature:void 0,color:"var(--mc-color-outdoor, var(--mv-outdoor-color, #26a69a))",dash:"5 4",strokeWidth:r,aggregateKind:"house_outdoor_avg"};let i=t.entities.outdoor_air_temperature?.trim();return i?{key:G,labelKey:"outdoor_air",entityId:i,liveFallback:t.live.outdoor_air_temperature??null,color:"var(--mc-color-outdoor, var(--mv-outdoor-color, #26a69a))",dash:"5 4",strokeWidth:r}:null}function qi(t,e){let r=t.compare_units,i=r.filter(u=>!!u.entities.extract_air_temperature),o=r.filter(u=>!!u.entities.supply_air_temperature),n=r.filter(u=>!!u.entities.outdoor_air_temperature),s=r.filter(u=>!!u.entities.exhaust_temperature),a=o.length>=2?"series_house_supply_avg":"supply",l=o.length===1?o[0].entities.supply_air_temperature:void 0,d=[];if(i.length===0&&o.length===0&&s.length>0){if(s.length>=2&&e==="summary")d.push({key:pe,labelKey:"series_house_exhaust_avg",color:"var(--mc-color-extract, var(--mv-extract-color, #f57c00))",strokeWidth:2.5,aggregateKind:"house_exhaust_avg"});else for(let h=0;h<s.length;h+=1){let m=s[h],f=te[h%te.length],g=h>=te.length?f.dash?"2 2 6 2":"5 3":f.dash;d.push({key:`room_${m.key}`,labelText:m.name,entityId:m.entities.exhaust_temperature,unitKey:m.key,liveFallback:m.live.exhaust_temperature??null,color:s.length===1?"var(--mc-color-extract, var(--mv-extract-color, #f57c00))":f.color,dash:s.length===1?void 0:g,strokeWidth:2.2})}let u=st(t,n,1.9);return u&&d.push(u),d}if(i.length>=2&&e==="summary"){d.push({key:ge,labelKey:"series_house_room_avg",color:"var(--mc-color-extract, var(--mv-extract-color, #f57c00))",strokeWidth:2.5,aggregateKind:"house_room_avg"}),o.length>0&&d.push({key:Se,labelKey:a,entityId:l,color:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))",strokeWidth:2,aggregateKind:"house_supply_avg"});let u=st(t,n,2);return u&&d.push(u),d}if(i.length===1){let u=i[0];d.push({key:`room_${u.key}`,labelText:u.name,entityId:u.entities.extract_air_temperature,unitKey:u.key,liveFallback:u.live.extract_air_temperature??null,color:"var(--mc-color-extract, var(--mv-extract-color, #f57c00))",strokeWidth:2.3}),o.length>0&&d.push({key:Se,labelKey:a,entityId:l,color:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))",strokeWidth:2,aggregateKind:"house_supply_avg"});let h=st(t,n,2);return h&&d.push(h),d}for(let u=0;u<r.length;u+=1){let h=r[u],m=h.entities.extract_air_temperature;if(!m)continue;let f=te[u%te.length],g=u>=te.length?f.dash?"2 2 6 2":"5 3":f.dash;d.push({key:`room_${h.key}`,labelText:h.name,entityId:m,unitKey:h.key,liveFallback:h.live.extract_air_temperature??null,color:f.color,dash:g,strokeWidth:2.2})}i.length===0&&o.length>0&&d.push({key:Se,labelKey:a,entityId:l,color:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))",strokeWidth:2,aggregateKind:"house_supply_avg"});let c=st(t,n,1.9);return c&&d.push(c),d}function Y(t,e,r="rh",i="summary",o="total"){if(!e?.found)return[];if(ut(t,e,o))return _e(e).map((a,l)=>{let d=a.entities.supply_air_flow?"supply_air_flow":"extract_air_flow",c=$(a.live,"supply_air_flow"),u=$(a.live,"extract_air_flow"),h=typeof c=="number"&&Number.isFinite(c)&&typeof u=="number"&&Number.isFinite(u)?Math.max(c,u):typeof c=="number"&&Number.isFinite(c)?c:typeof u=="number"&&Number.isFinite(u)?u:null,m=te[l%te.length],f=l>=te.length?m.dash?"2 2 6 2":"5 3":m.dash;return{key:`room_${a.key}`,labelText:a.name,entityId:$(a.entities,d),unitKey:a.key,liveFallback:h,color:m.color,dash:f,strokeWidth:2.2}});let n=t==="humidity"&&r==="abs"&&Te(e);if(e.scope==="house"&&e.compare_units.length>0&&Ur(t)){if(t==="temp")return qi(e,i);let s=e.compare_units,a=[];for(let l=0;l<s.length;l+=1){let d=s[l],c=ji(t,d.entities,n),u=$(d.entities,c);if(!u)continue;let h=te[l%te.length],m=l>=te.length?h.dash?"2 2 6 2":"5 3":h.dash;a.push({key:`room_${d.key}`,labelText:d.name,entityId:u,unitKey:d.key,liveFallback:$(d.live,c)??null,color:h.color,dash:m,strokeWidth:2.2})}return a}return n?Gi.filter(s=>!!$(e.entities,s.key)):Yi[t].filter(s=>!!$(e.entities,s.key))}function zt(t,e,r="rh",i="total"){if(!e?.found)return[];if(t==="airflow"&&e.scope==="house"){let n=[];e.entities.supply_air_flow&&n.push({key:"supply_air_flow",entityId:e.entities.supply_air_flow}),e.entities.extract_air_flow&&n.push({key:"extract_air_flow",entityId:e.entities.extract_air_flow});for(let s of _e(e))s.entities.supply_air_flow&&n.push({key:`room_supply_${s.key}`,entityId:s.entities.supply_air_flow}),s.entities.extract_air_flow&&n.push({key:`room_extract_${s.key}`,entityId:s.entities.extract_air_flow});return n}if(ie(t,e)){let n=[],s=re(e),a=!1;for(let l of e.compare_units)s?l.entities.exhaust_temperature&&n.push({key:`room_${l.key}`,entityId:l.entities.exhaust_temperature}):(l.entities.extract_air_temperature&&n.push({key:`room_${l.key}`,entityId:l.entities.extract_air_temperature}),l.entities.supply_air_temperature&&n.push({key:`supply_${l.key}`,entityId:l.entities.supply_air_temperature})),l.entities.outdoor_air_temperature&&(a=!0,n.push({key:`outdoor_${l.key}`,entityId:l.entities.outdoor_air_temperature}));return!a&&e.entities.outdoor_air_temperature&&n.push({key:G,entityId:e.entities.outdoor_air_temperature}),n}let o=[];for(let n of Y(t,e,r,"summary",i)){let s=ht(n,e);s&&o.push({key:n.key,entityId:s})}return o}function Gt(t){return t?.found?t.scope==="house"?re(t)?!0:!!(t.compare_units.length===0&&t.entities.exhaust_temperature&&!t.entities.extract_air_temperature&&!t.entities.supply_air_temperature&&!t.entities.outdoor_air_temperature):!!(t.entities.exhaust_temperature&&!t.entities.extract_air_temperature&&!t.entities.supply_air_temperature&&!t.entities.outdoor_air_temperature):!1}function be(t){return t?.found?Xi.filter(e=>Y(e,t,"rh").length>0||e==="humidity"&&Y("humidity",t,"abs").length>0):[]}function Zi(t){return t.includes("temperature")?"temp":t.includes("flow")?"airflow":t.includes("co2")?"co2":t.includes("voc")?"voc":t.includes("humidity")?"humidity":t.includes("power")?"thermal":t.includes("heat_recovery")?"hrv":null}function Vr(t){let e=t.toUpperCase();return e==="\xB0F"||e==="F"||e==="\u2109"}function Ji(t){return t.toUpperCase()==="K"}function Yt(t){return t==="ft\xB3/min"||t.toUpperCase()==="CFM"}function pt(t){return t==="L/s"||t==="l/s"}function zr(t,e,r,i,o="total"){if(!e||!r)return null;if(t==="airflow"&&e.scope==="house"&&o==="rooms")for(let n of _e(e))for(let s of[n.entities.supply_air_flow,n.entities.extract_air_flow]){if(!s)continue;let a=$(r,s)?.attributes?.unit_of_measurement;if(typeof a=="string"&&a.trim())return a.trim()}for(let n of zt(t,e,i,o)){let s=$(r,n.entityId)?.attributes?.unit_of_measurement;if(typeof s=="string"&&s.trim())return s.trim()}return null}function Ee(t,e,r,i="rh",o,n="total"){let s=zr(t,e,r,i,n);return s||(t==="temp"&&typeof o=="string"&&o.trim()?o.trim():ii(t,i))}function Nt(t,e,r){if(!Number.isFinite(e))return e;let i=r.trim();return t==="temp"?mr(e,i):t==="airflow"?Yt(i)?e*.588577779:pt(i)?e/3.6:i==="m\xB3/min"?e/60:e:t==="thermal"&&i==="kW"?e/1e3:e}function Gr(t,e,r,i="rh",o="total"){let n=zr(t,e,r,i,o);if(n){if(t==="temp")return{temperature:n};if(t==="airflow")return{volume_flow_rate:n};if(t==="thermal")return{power:n}}}function Xt(t,e,r,i,o,n){if(t&&e&&Object.hasOwn(e,t)){let s=e[t]?.state,a=typeof s=="string"?s.trim().toLowerCase():"";if(a==="unavailable"||a==="unknown")return{value:null,unavailable:!0};let l=He(s);if(l!==null)return{value:l,unavailable:!1}}return typeof r=="number"&&Number.isFinite(r)?{value:i&&o?Nt(i,r,o):r,unavailable:!1}:{value:null,unavailable:n}}function Qi(t){switch(t){case"house_room_avg":return"extract_air_temperature";case"house_exhaust_avg":return"exhaust_temperature";case"house_supply_avg":return"supply_air_temperature";case"house_outdoor_avg":return"outdoor_air_temperature"}}function oe(t,e,r,i,o){return Xt($(t.entities,e),r,$(t.live,e),i,o,!t.available)}function ft(t,e,r){let i=re(t),o=i?fe(t):ue(t),n=i?"exhaust_temperature":"extract_air_temperature",s=0,a=0,l=Number.POSITIVE_INFINITY,d=Number.NEGATIVE_INFINITY;for(let c of o){let u=oe(c,n,e,"temp",r);!u.unavailable&&u.value!==null&&Number.isFinite(u.value)&&(s+=1,a+=u.value,u.value<l&&(l=u.value),u.value>d&&(d=u.value))}return s===0?null:{min:l,max:d,avg:a/s,count:s}}function ke(t,e,r,i,o){if(t.aggregateKind&&r?.compare_units){let l=Qi(t.aggregateKind),d=0,c=0,u=!1;for(let h of r.compare_units){if(!$(h.entities,l))continue;let m=oe(h,l,e,i,o);m.unavailable?u=!0:m.value!==null&&Number.isFinite(m.value)&&(d+=1,c+=m.value)}return d>0?{value:c/d,unavailable:!1}:{value:null,unavailable:u||r.available===!1}}let n=t.unitKey?r?.compare_units?.find(l=>l.key===t.unitKey):void 0;if(i==="airflow"&&n&&r?.scope==="house"){let l=!!n.entities.supply_air_flow,d=!!n.entities.extract_air_flow;if(l&&d){let c=oe(n,"supply_air_flow",e,"airflow",o),u=oe(n,"extract_air_flow",e,"airflow",o),h=!c.unavailable&&c.value!==null?c.value:null,m=!u.unavailable&&u.value!==null?u.value:null;return h!==null&&m!==null?{value:Math.max(h,m),unavailable:!1}:h!==null?{value:h,unavailable:!1}:m!==null?{value:m,unavailable:!1}:{value:null,unavailable:c.unavailable||u.unavailable||!n.available}}}let s=t.liveFallback!==void 0?t.liveFallback:$(r?.live,t.key),a=n?!n.available:r?.available===!1;return Xt(ht(t,r),e,s,i,o,a)}function Fe(t,e,r,i){return Xt($(r?.entities,t),e,$(r?.live,t),Zi(t),i,r?.available===!1)}function Yr(t,e,r="total",i){if(!e?.found||e.scope!=="house"||t!=="airflow"||r!=="total")return[];let o=i?.trim()||"m\xB3/h",n=[],s=e.din_moisture_protection_m3h;typeof s=="number"&&Number.isFinite(s)&&s>0&&n.push({key:"fl",value:Nt("airflow",s,o)});let a=e.din_nominal_m3h;return typeof a=="number"&&Number.isFinite(a)&&a>0&&n.push({key:"nl",value:Nt("airflow",a,o)}),n}function _t(t,e,r="rh"){return!e||e.scope==="house"?null:t==="co2"&&typeof e.co2_starting_point=="number"&&Number.isFinite(e.co2_starting_point)?e.co2_starting_point:t==="humidity"&&r==="rh"&&typeof e.humidity_starting_point=="number"&&Number.isFinite(e.humidity_starting_point)?e.humidity_starting_point:null}function Xr(t,e){let r=e?.operation_mode;return r?t==="co2"?r==="co2_control"||r==="automatic":t==="humidity"?r==="humidity_control"||r==="automatic":null:null}var en=[1,2,2.5,5,10];function tn(t,e){if(Math.abs(t)<e*1e-6)return 0;let r=Math.max(0,Math.min(8,Math.ceil(-Math.log10(e))+2));return Number(t.toFixed(r))}function rn(t,e,r,i,o){let n=Math.floor(t/r+1e-9)*r,s=Math.ceil(e/r-1e-9)*r,a=i?Math.max(0,n):n,l=o?Math.min(100,s):s,d=Math.floor((l-a)/r+1e-9);if(d<1||d>10)return[];let c=[];for(let u=0;u<=d;u+=1){let h=tn(a+u*r,r);(c.length===0||c[c.length-1]!==h)&&c.push(h)}return c}function nn(t,e,r,i){let o=Math.max(1e-6,e-t),n=o/5,s=Math.floor(Math.log10(n)),a=new Set;for(let m of[s-1,s,s+1]){let f=10**m;for(let g of en){let _=Number((g*f).toPrecision(6));_>0&&Number.isFinite(_)&&a.add(_)}}let l=Array.from(a).sort((m,f)=>m-f),d=null,c=Number.POSITIVE_INFINITY,u=null,h=Number.POSITIVE_INFINITY;for(let m of l){let f=rn(t,e,m,r,i),g=f.length-1;if(g<1)continue;let _=Math.abs(g-4);if(_<h&&(h=_,u=f),g<3||g>6)continue;let v=Math.max(1e-6,f[f.length-1]-f[0]),x=(v-o)/v+(g===6?.14:g===3?.08:0);x<c&&(c=x,d=f)}return d??u??[t,e]}function on(t,e,r){return t==="airflow"?Yt(e)?{min:0,max:60,ticks:[0,15,30,45,60]}:pt(e)?{min:0,max:30,ticks:[0,10,20,30]}:e==="m\xB3/min"?{min:0,max:2,ticks:[0,.5,1,1.5,2]}:{min:0,max:100,ticks:[0,25,50,75,100]}:t==="temp"?Vr(e)?{min:30,max:80,ticks:[30,40,50,60,70,80]}:Ji(e)?{min:270,max:300,ticks:[270,280,290,300]}:{min:0,max:25,ticks:[0,5,10,15,20,25]}:t==="co2"?{min:400,max:1200,ticks:[400,600,800,1e3,1200]}:t==="voc"?{min:0,max:1e3,ticks:[0,250,500,750,1e3]}:r?{min:0,max:16,ticks:[0,4,8,12,16]}:t==="humidity"?{min:30,max:80,ticks:[30,40,50,60,70,80]}:t==="thermal"?e==="kW"?{min:0,max:1,ticks:[0,.25,.5,.75,1]}:{min:0,max:500,ticks:[0,100,200,300,400,500]}:{min:0,max:100,ticks:[0,25,50,75,100]}}function jr(t,e,r=null,i=!0,o,n="rh"){let s=de(e,i),a=r!==null&&Number.isFinite(r),l=t==="humidity"&&n==="abs",d=o?.trim()||ii(t,n);if(!s&&!a)return on(t,d,l);let c=s&&a?Math.min(s.min,r):s?s.min:r,u=s&&a?Math.max(s.max,r):s?s.max:r,h=c,m=u;if(t==="airflow"){c>=0&&(h=0);let p=Yt(d)?25:pt(d)?12:d==="m\xB3/min"?1:40;m=Math.max(m,p)}else if(t==="thermal")c>=0&&(h=0),m=Math.max(m,d==="kW"?.5:50);else{let p=t==="temp"?Vr(d)?8:4:t==="co2"?300:t==="voc"?200:l?3:20;if(m-h<p){let x=(h+m)/2;h=x-p/2,m=x+p/2}}let f=(m-h)*.06;(!(t==="airflow"||t==="thermal")||c<0)&&(h-=f),m+=f;let _=c>=0&&t!=="temp",v=u<=100&&(t==="humidity"&&!l||t==="hrv");_&&(h=Math.max(0,h)),v&&(m=Math.min(100,m));let y=nn(h,m,_,v);return{min:y[0],max:y[y.length-1],ticks:y}}function de(t,e=!0){let r=Number.POSITIVE_INFINITY,i=Number.NEGATIVE_INFINITY;for(let o of Object.values(t))for(let n of o)Number.isFinite(n.v)&&(n.v<r&&(r=n.v),n.v>i&&(i=n.v)),e&&(n.min!==void 0&&Number.isFinite(n.min)&&n.min<r&&(r=n.min),n.max!==void 0&&Number.isFinite(n.max)&&n.max>i&&(i=n.max));return!Number.isFinite(r)||!Number.isFinite(i)?null:{min:r,max:i}}function le(t,e,r=!1,i="linear"){if(t.length===0||!Number.isFinite(e))return null;let o=t[0];if(e<o.t)return r&&!o.gapBefore?o.v:null;if(e===o.t)return o.v;let n=t[t.length-1];if(e>n.t)return r&&!n.gapAfter?n.v:null;if(e===n.t)return n.v;let s=0,a=t.length-1;for(;s+1<a;){let u=s+a>>>1;t[u].t<=e?s=u:a=u}let l=t[s],d=t[a];if(e===l.t)return l.v;if(d.gapBefore)return null;if(i==="step-after")return l.v;let c=(e-l.t)/(d.t-l.t);return l.v+c*(d.v-l.v)}function qr(t,e){if(t.length===0||!Number.isFinite(e))return-1;let r=0,i=t.length-1;for(;r<i;){let o=r+i>>>1;t[o].t<e?r=o+1:i=o}if(r>0){let o=Math.abs(t[r-1].t-e),n=Math.abs(t[r].t-e);if(o<=n)return r-1}return r}function J(t,e,r){if(!Number.isFinite(t)||!Number.isFinite(e)||!Number.isFinite(r))return 0;let i=Math.max(1,r-e);return Math.max(0,Math.min(Z,(t-e)/i*Z))}function q(t,e){if(!Number.isFinite(t)||!Number.isFinite(e.min)||!Number.isFinite(e.max))return z-Dt;let r=Math.max(1e-4,e.max-e.min),i=Math.max(e.min,Math.min(e.max,t)),o=z-2*Dt;return z-Dt-(i-e.min)/r*o}function Zr(t,e,r,i,o="linear"){if(t.length===1){let n=J(t[0].t,e,r).toFixed(2),s=q(t[0].v,i).toFixed(2);return`M${n},${s} L${n},${s}`}return t.map((n,s)=>{let a=J(n.t,e,r).toFixed(2),l=q(n.v,i).toFixed(2);return s===0?`M${a},${l}`:o==="step-after"?`H${a} V${l}`:`L${a},${l}`}).join(" ")}function Jr(t,e,r,i,o="linear"){return t.length===0?"":ze(t).map(n=>Zr(n,e,r,i,o)).join(" ")}function Qr(t,e,r,i,o="linear"){if(t.length<2)return"";let n=q(i.min,i).toFixed(2),s=[];for(let a of ze(t)){if(a.length<2)continue;let l=Zr(a,e,r,i,o),d=J(a[a.length-1].t,e,r).toFixed(2),c=J(a[0].t,e,r).toFixed(2);s.push(`${l} L${d},${n} L${c},${n} Z`)}return s.join(" ")}function Bt(t){return t.min!==void 0&&t.max!==void 0&&Number.isFinite(t.min)&&Number.isFinite(t.max)}function Dr(t,e,r,i){let o=[];for(let n=0;n<t.length;n+=1){let s=t[n],a=J(s.t,e,r).toFixed(2),l=q(s.max,i).toFixed(2);o.push(`${n===0?"M":"L"}${a},${l}`)}for(let n=t.length-1;n>=0;n-=1){let s=t[n],a=J(s.t,e,r).toFixed(2),l=q(s.min,i).toFixed(2);o.push(`L${a},${l}`)}return o.push("Z"),o.join(" ")}function jt(t,e,r,i){let o=[];for(let n of ze(t)){let s=[];for(let a of n)Bt(a)?s.push(a):(s.length>=2&&o.push(Dr(s,e,r,i)),s=[]);s.length>=2&&o.push(Dr(s,e,r,i))}return o.join(" ")}function Lr(t,e,r,i){let o=[];for(let n=0;n<t.length;n+=1){let s=t[n],a=J(s.t,e,r).toFixed(2),l=q(s.sup,i).toFixed(2);o.push(`${n===0?"M":"L"}${a},${l}`)}for(let n=t.length-1;n>=0;n-=1){let s=t[n],a=J(s.t,e,r).toFixed(2),l=q(s.out,i).toFixed(2);o.push(`L${a},${l}`)}return o.push("Z"),o.join(" ")}function ei(t,e,r,i,o){if(t.length<2||e.length===0)return{gainPath:"",coolingPath:"",avgDelta:null,mode:"none"};let n=Math.max(t[0].t,e[0].t),s=Math.min(t[t.length-1].t,e[e.length-1].t);if(e.length>=2&&s<=n)return{gainPath:"",coolingPath:"",avgDelta:null,mode:"none"};let a=e.length>=2,l=new Set;for(let w of t)(!a||w.t>=n&&w.t<=s)&&l.add(w.t);if(a)for(let w of e)w.t>=n&&w.t<=s&&l.add(w.t);let d=Array.from(l).sort((w,T)=>w-T);if(d.length<2)return{gainPath:"",coolingPath:"",avgDelta:null,mode:"none"};let c=!a,u=[],h=[],m=()=>{h.length>=2&&u.push(h),h=[]};for(let w of d){let T=le(t,w,c),E=le(e,w,c);if(T===null||E===null){m();continue}if(h.length>0){let C=(h[h.length-1].t+w)/2;(le(t,C,c)===null||le(e,C,c)===null)&&m()}h.push({t:w,sup:T,out:E})}m();let f=[],g=[],_=0,v=0;for(let w of u){let T=[w[0]],E=w[0].sup-w[0].out>=0?1:-1,L=(C,S)=>{C.length<2||!C.some(P=>Math.abs(P.sup-P.out)>.2)||(S>=0?f.push(C):g.push(C))};for(let C=1;C<w.length;C+=1){let S=w[C-1],P=w[C],H=S.sup-S.out,A=P.sup-P.out,K=Math.max(0,P.t-S.t);K>0&&(_+=(H+A)/2*K,v+=K);let R=A>=0?1:-1;if(H>0&&A<0||H<0&&A>0){let D=Math.abs(H)/(Math.abs(H)+Math.abs(A)),X=S.t+D*(P.t-S.t),j=S.sup+D*(P.sup-S.sup),B={t:X,sup:j,out:j};T.push(B),L(T,E),T=[B,P],E=R}else H===0&&A!==0?(T.length>1&&R!==E?(L(T,E),T=[S,P]):T.push(P),E=R):T.push(P)}L(T,E)}let y=f.map(w=>Lr(w,r,i,o)).join(" "),p=g.map(w=>Lr(w,r,i,o)).join(" "),x=v>0?Math.round(_/v*10)/10||0:null;return{gainPath:y,coolingPath:p,avgDelta:x,mode:y&&p?"mixed":y?"gain":p?"cooling":"none"}}function ti(t){if(hr(t)?.toLowerCase()==="unknown_command")return!0;let e=it(t).toLowerCase();return e.includes("unknown command")||e.includes("unknown_command")||e.includes("recorder is not")||e.includes("recorder not")||e.includes("not configured")||e.includes("not loaded")}function ri(t){return t.some(e=>Number.isFinite(e)&&Math.abs(Math.round(e*10)-e*10)>1e-4)?2:t.some(e=>Number.isFinite(e)&&Math.abs(Math.round(e)-e)>1e-4)?1:0}function yt(t){return pt(t)||t==="m\xB3/min"?1:0}function ii(t,e="rh"){switch(t){case"airflow":return"m\xB3/h";case"temp":return"\xB0C";case"co2":case"voc":return"ppm";case"humidity":return e==="abs"?"g/m\xB3":"%";case"hrv":return"%";case"thermal":return"W"}}function I(t,e,r,i,o="rh"){if(e===null||!Number.isFinite(e))return"\u2014";if(t==="airflow"){let n=i?.trim()||"m\xB3/h";return n==="m\xB3/h"?kt(e):`${U(e,yt(n),r)}\xA0${n}`}if(t==="temp"){let n=i?.trim()||"\xB0C";return`${U(e,1,r)}\xA0${n}`}if(t==="co2"||t==="voc"){let n=i?.trim()||"ppm";return`${U(e,0,r)}\xA0${n}`}if(t==="thermal"){let n=i?.trim()||"W";return`${U(e,n==="kW"?2:0,r)}\xA0${n}`}if(t==="humidity"&&(o==="abs"||i?.trim()==="g/m\xB3")){let n=i?.trim()||"g/m\xB3";return`${U(e,1,r)}\xA0${n}`}return dr(e,0,r)}function De(t,e,r,i,o=!0){let n=I("temp",t,r,i),s=I("temp",e,r,i);if(Math.abs(e-t)<.05||n===s)return o?s:"";let a=s.startsWith("\u2212")?" \u2013 ":"\u2013";return`${U(t,1,r)}${a}${s}`}function xe(t,e,r,i){if(!Number.isFinite(e))return"\u2014";if(t==="airflow"){let n=i?.trim()||"m\xB3/h";return n==="m\xB3/h"?kt(e,!0):`${rt(e,yt(n),r)}\xA0${n}`}if(t==="abs_humidity"){let n=i?.trim()||"g/m\xB3";return`${rt(e,1,r)}\xA0${n}`}let o=i?.trim()||"\xB0C";return`${rt(e,1,r)}\xA0${o}`}function Ot(t,e,r){if(e==="365d"){let i=new Date(t);return ne(t,i.getMonth()===0?Bi:Ni,r)}return e==="30d"?ne(t,Li,r):e==="7d"?ne(t,Br,r):ne(t,Oi,r)}function Lt(t,e,r,i){let o=[0,.25,.5,.75,1];return o.map((n,s)=>({frac:n,label:Ot(t+n*e,r,i),align:s===0?"start":s===o.length-1?"end":"mid",isSecondary:s===1||s===3}))}function ni(t,e){if(!Number.isFinite(t)||!Number.isFinite(e)||e<=t||Math.abs(t)>Ae||Math.abs(e)>Ae)return[];let r=new Date(t),i=new Date(r.getFullYear(),r.getMonth(),r.getDate()+1,0,0,0,0),o=[];for(;o.length<Di;){let n=i.getTime();if(!Number.isFinite(n)||n>=e)break;o.push(n),i.setDate(i.getDate()+1)}return o}function sn(t,e){if(!Number.isFinite(t)||!Number.isFinite(e)||e<=t||Math.abs(t)>Ae||Math.abs(e)>Ae)return[];let r=new Date(t),i=new Date(r.getFullYear(),r.getMonth()+1,1,0,0,0,0),o=[];for(;o.length<24;){let n=i.getTime();if(!Number.isFinite(n)||n>=e)break;o.push(n),i.setMonth(i.getMonth()+1)}return o}function oi(t,e,r,i){let o=Math.max(1,e-t);if(r==="6h"||r==="24h")return Lt(t,o,r,i);if(r==="365d"){let c=sn(t,e),u=c.length<=3?1:2,h=c.findIndex(y=>{let p=(y-t)/o;return p>=.05&&p<=.95&&new Date(y).getMonth()===0}),m=h>=0?h:c.findIndex(y=>new Date(y).getMonth()===0),f=u===2&&m>=0?m%2:0,g=[];for(let y=f;y<c.length;y+=u){let p=(c[y]-t)/o;p>=.05&&p<=.95&&g.push(c[y])}if(g.length>=2)return g.map((y,p)=>({frac:(y-t)/o,label:Ot(y,r,i),align:"mid",isSecondary:new Date(y).getMonth()!==0&&g.length>=3&&p%2===1}));let _=new Set,v=[];for(let y of Lt(t,o,r,i))_.has(y.label)||(_.add(y.label),v.push(y));return v.map(y=>({...y,isSecondary:v.length>=3&&y.isSecondary}))}let n=ni(t,e),s=r==="7d"?n.length>5?2:1:Math.max(1,Math.round(n.length/5)),a=r==="7d"?0:Math.floor(s/2),l=r==="7d"?.04:.06,d=[];for(let c=a;c<n.length;c+=s){let u=(n[c]-t)/o;u>=l&&u<=1-l&&d.push(n[c])}return d.length>=2?d.map((c,u)=>({frac:(c-t)/o,label:Ot(c,r,i),align:"mid",isSecondary:d.length>=3&&u%2===1})):Lt(t,o,r,i)}function si(t,e,r,i){if(r!=="24h")return[];let o=Math.max(1,e-t),n=[];for(let s of ni(t,e)){let a=(s-t)/o;a>=.08&&a<=.92&&n.push({frac:a,label:ne(s,Br,i)})}return n}function ai(t){let e=null;for(let r of t)Number.isFinite(r.v)&&(e===null||r.v>e.v)&&(e=r);return e}function an(t,e){let r=new Date(t),i=new Date(e);return r.getFullYear()!==i.getFullYear()||r.getMonth()!==i.getMonth()||r.getDate()!==i.getDate()}function gt(t,e,r,i){return e==="365d"?ne(t,Wi,r):e==="30d"?ne(t,Ui,r):e==="7d"?ne(t,Ki,r):i!==void 0&&Number.isFinite(i)&&Number.isFinite(t)&&an(t,i)?ne(t,Vi,r):ne(t,zi,r)}function Ye(t,e=!1){let r=t.filter(a=>a.length>0);if(r.length===0)return[];if(r.length===1)return r[0].map(a=>e?{t:a.t,v:a.v,...a.gapBefore?{gapBefore:!0}:{},...a.gapAfter?{gapAfter:!0}:{}}:{...a});let i=new Set;for(let a of r)for(let l of a)Number.isFinite(l.t)&&i.add(l.t);let o=Array.from(i).sort((a,l)=>a-l),n=[],s=!1;for(let a of o){let l=0,d=0,c=Number.POSITIVE_INFINITY,u=Number.NEGATIVE_INFINITY;for(let f of r){let g=le(f,a,!1,"linear");g!==null&&Number.isFinite(g)&&(l+=1,d+=g,g<c&&(c=g),g>u&&(u=g))}if(l===0){s=!0;continue}if(n.length>0&&!s){let f=(n[n.length-1].t+a)/2;r.some(_=>le(_,f,!1,"linear")!==null)||(s=!0)}let h=d/l,m={t:a,v:h,...e&&l>=2?{min:c,max:u}:{},...n.length>0&&s?{gapBefore:!0}:{}};n.push(m),s=!1}if(n.length>0&&(s||r.every(a=>!!a[a.length-1].gapAfter))){let a=n.length-1;n[a]={...n[a],gapAfter:!0}}return n.length>We*2?Vt(n,We):n}function li(t,e){let r=e.map(o=>$(t,o)).filter(o=>!!(o&&o.length>0));if(r.length===0)return[];if(r.length===1)return[...r[0]];let i=new Map;for(let o of r)for(let n of o)i.has(n.t)||i.set(n.t,n);return Array.from(i.values()).sort((o,n)=>o.t-n.t)}function $e(t,e,r="step-after"){if(t.length===0||!Number.isFinite(e)||e<t[0].t)return null;let i=t[t.length-1];return e>i.t?r==="step-after"&&!i.gapAfter?i.v:null:le(t,e,!1,r)}function ci(t,e,r="step-after"){let i=!!(t&&t.length>0),o=!!(e&&e.length>0);if(!i&&!o)return[];if(i&&!o)return[...t];if(!i&&o)return[...e];let n=t,s=e,a=new Map,l=new Map,d=new Set;for(let m of n)Number.isFinite(m.t)&&(d.add(m.t),a.set(m.t,m));for(let m of s)Number.isFinite(m.t)&&(d.add(m.t),l.set(m.t,m));let c=Array.from(d).sort((m,f)=>m-f),u=[],h=!1;for(let m of c){let f=$e(n,m,r),g=$e(s,m,r);if(f===null&&g===null){h=!0;continue}if(u.length>0&&!h){let w=(u[u.length-1].t+m)/2;$e(n,w,r)===null&&$e(s,w,r)===null&&(h=!0)}let _=f!==null&&g!==null?Math.max(f,g):f??g,v=a.get(m),y=l.get(m),p=v&&Bt(v)?v:null,x=y&&Bt(y)?y:null,k={};p&&x?k={min:Math.min(_,Math.max(p.min,x.min)),max:Math.max(_,Math.max(p.max,x.max))}:p&&g===null?k={min:p.min,max:p.max}:x&&f===null&&(k={min:x.min,max:x.max}),u.push({t:m,v:_,...k,...u.length>0&&h?{gapBefore:!0}:{}}),h=!1}if(u.length>0&&(h||n[n.length-1].gapAfter&&s[s.length-1].gapAfter)){let m=u.length-1;u[m]={...u[m],gapAfter:!0}}return u}function ui(t,e="linear",r){let i=t.filter(l=>Number.isFinite(l.t)&&Number.isFinite(l.v));if(i.length===0)return null;if(i.length===1)return i[0].v;let o=0,n=0,s=ze(i);for(let l=0;l<s.length;l+=1){let d=s[l];for(let c=0;c<d.length-1;c+=1){let u=Math.max(0,d[c+1].t-d[c].t);if(u<=0)continue;let h=e==="step-after"?d[c].v:(d[c].v+d[c+1].v)/2;o+=h*u,n+=u}if(l===s.length-1&&e==="step-after"&&typeof r=="number"&&Number.isFinite(r)){let c=d[d.length-1];if(!c.gapAfter&&r>c.t){let u=r-c.t;o+=c.v*u,n+=u}}}if(n>0)return o/n;let a=0;for(let l of i)a+=l.v;return a/i.length}function Xe(t,e){let r=e.filter(o=>Number.isFinite(o.startMs)&&Number.isFinite(o.endMs)&&o.endMs>o.startMs).sort((o,n)=>o.startMs-n.startMs||o.endMs-n.endMs);if(r.length===0)return[];let i=[{startMs:r[0].startMs,endMs:r[0].endMs}];for(let o=1;o<r.length;o+=1){let n=r[o],s=i[i.length-1];n.startMs<=s.endMs?n.endMs>s.endMs&&(s.endMs=n.endMs):i.push({startMs:n.startMs,endMs:n.endMs})}return i.map(o=>({kind:t,startMs:o.startMs,endMs:o.endMs}))}function qt(t,e,r,i){if(!t||typeof t!="object"||!Object.hasOwn(t,e)||!Number.isFinite(r)||!Number.isFinite(i)||i<=r)return[];let o=t[e];if(!Array.isArray(o))return[];let n=[];for(let d of o){if(!d||typeof d!="object")continue;let c=d,u=ae(c.lu)??ae(c.lc)??ae(c.last_updated)??ae(c.last_changed);if(u===null)continue;let h=c.s!==void 0?c.s:c.state,m=typeof h=="string"&&h.trim().toLowerCase()==="on";n.push({t:u,on:m})}let s=Wt(n),a=[],l=null;for(let d of s){let c=Math.max(r,Math.min(i,d.t));d.on?l===null&&(l=c):l!==null&&(c>l&&a.push({startMs:l,endMs:c}),l=null)}return l!==null&&i>l&&a.push({startMs:l,endMs:i}),a}function Zt(t,e,r,i){if(!t?.length||!e?.length||!Number.isFinite(r)||!Number.isFinite(i)||i<=r)return[];let o=new Set([r,i]);for(let a of t)Number.isFinite(a.t)&&a.t>=r&&a.t<=i&&o.add(a.t);for(let a of e)Number.isFinite(a.t)&&a.t>=r&&a.t<=i&&o.add(a.t);let n=Array.from(o).sort((a,l)=>a-l);if(n.length<2)return[];let s=[];for(let a=0;a<n.length-1;a+=1){let l=n[a],d=n[a+1];if(d<=l)continue;let c=l+(d-l)*.5,u=$e(t,c,"step-after"),h=$e(e,c,"step-after");if(u===null||h===null)continue;(u>0&&h===0||h>0&&u===0)&&s.push({startMs:l,endMs:d})}return Xe("cross_vent",s)}function di(t,e){if(!t.length||!Number.isFinite(e))return[];let r=new Set;for(let o of t)e>=o.startMs&&e<=o.endMs&&r.add(o.kind);return["intensive","frost","cross_vent"].filter(o=>r.has(o))}var ln=new Set(["airflow","temp","co2","voc","humidity","hrv","thermal"]),cn=new Set(["6h","24h","7d","30d","365d"]);function mi(t){return`meltem.climate_chart.prefs.v1:${t}`}function Jt(t,e){if(!t)return{};try{let r=t.getItem(mi(e));if(!r)return{};let i=JSON.parse(r);if(!i||typeof i!="object"||Array.isArray(i))return{};let o=i;return{metric:typeof o.metric=="string"&&ln.has(o.metric)?o.metric:void 0,range:typeof o.range=="string"&&cn.has(o.range)?o.range:void 0,humidityMode:o.humidityMode==="rh"||o.humidityMode==="abs"?o.humidityMode:void 0,houseTempMode:o.houseTempMode==="summary"||o.houseTempMode==="rooms"?o.houseTempMode:void 0,houseAirflowMode:o.houseAirflowMode==="total"||o.houseAirflowMode==="rooms"?o.houseAirflowMode:void 0}}catch{return{}}}function hi(t,e,r){if(t)try{let i=Jt(t,e),o={},n={...i,...r};n.metric&&(o.metric=n.metric),n.range&&(o.range=n.range),n.humidityMode&&(o.humidityMode=n.humidityMode),n.houseTempMode&&(o.houseTempMode=n.houseTempMode),n.houseAirflowMode&&(o.houseAirflowMode=n.houseAirflowMode),t.setItem(mi(e),JSON.stringify(o))}catch{}}var se="__house__";function un(t){return Object.hasOwn($t.en,t)}function dn(t){return Object.hasOwn(Ft.en,t)}function je(t){return t!==null&&Number.isFinite(t)?t:null}function Ne(t,e,r,i){return je(Fe(t,e,r,i).value)}function vt(t,e,r,i){for(let o of t){let n=Ne(o,e,r,i);if(n!==null)return n}return null}function pi(t,e){let r=t.name.trim()||t.key,i=t.available?r:`${r} (${e})`;return{name:r,fullLabel:i}}function mn(t){let e=t.currentTarget??t.target;return e&&"value"in e&&typeof e.value=="string"?e.value:""}function hn(t,e){return t==="30d"||t==="365d"?e.t("tooltip_avg_daily"):t==="7d"?e.t("tooltip_avg_hourly"):""}function bt(t,e,r,i,o,n){return n.t("window_span",{range:n.t(`range_${e}`),min:I(t,r.min,n.lang,i,o),max:I(t,r.max,n.lang,i,o)})}function Le(){return b`<span class="mc-span-text mc-span-dot" aria-hidden="true">·</span>`}var Qt=class extends yr{render(e){return M}update(e,[r]){let i=e.parentNode;return"value"in i&&i.value!==r&&(i.value=r),this.render(r)}},pn=_r(Qt);function fi(t){let e=(s,a)=>At(Ft,t,s,a),r=(s,a)=>At($t,t,s,a),i=(s,a)=>{switch(s){case"airflow":return r("airflow");case"temp":return Gt(a??null)?e("metric_exhaust_temp"):e("tab_temp");case"co2":return r("co2");case"voc":return r("voc");case"humidity":return r("humidity");case"hrv":return r("hrv");case"thermal":return e("tab_thermal")}};return{lang:t,t:e,common:r,metricTabLabel:i,metricAriaLabel:(s,a)=>s==="temp"?Gt(a??null)?e("metric_exhaust_temp"):r("temperature"):s==="hrv"?e("series_hrv"):i(s,a),seriesLabel:s=>{let a=s.labelText?.trim();if(a)return a;let l=s.labelKey;if(l){if(un(l))return r(l);if(dn(l))return e(l)}return s.key}}}function er(t){let{metric:e,meta:r,states:i,fallbackTempUnit:o,text:n}=t,s=n.lang,a=e==="humidity"&&Te(r)&&(t.humidityMode==="abs"||!Ge(r))?"abs":"rh",l=Ee(e,r,i,a,o);if(ie(e,r)){if(ue(r).length>0||fe(r).length>0){let d=ft(r,i,l);return d?d.count===1?{text:I("temp",d.max,s,l)}:{text:De(d.min,d.max,s,l,!0)}:{text:"\u2014"}}for(let d of Y("temp",r,a)){let c=je(ke(d,i,r,"temp",l).value);if(c!==null)return{text:I("temp",c,s,l)}}return{text:"\u2014"}}if(ve(e,r)){let d=Y(e,r,a),c=0,u=Number.POSITIVE_INFINITY,h=Number.NEGATIVE_INFINITY;for(let v of d){let y=je(ke(v,i,r,e,l).value);y!==null&&(c+=1,y<u&&(u=y),y>h&&(h=y))}if(c===0)return{text:"\u2014"};let m=I(e,u,s,l,a),f=I(e,h,s,l,a);if(c===1||Math.abs(h-u)<.05||m===f)return{text:f};let g=e==="temp"||e==="humidity"&&(a==="abs"||l==="g/m\xB3")?1:0,_=f.startsWith("\u2212")?" \u2013 ":"\u2013";return{text:`${U(u,g,s)}${_}${f}`}}switch(e){case"airflow":{let d=Ne("supply_air_flow",i,r,l),c=Ne("extract_air_flow",i,r,l);if(d!==null&&c!==null){let u=I("airflow",d,s,l),h=I("airflow",c,s,l);if(u===h)return{text:u};let m=yt(l),f=U(d,m,s),g=U(c,m,s);return{text:`${f}\xA0\u2191 / ${g}\xA0\u2193\xA0${l}`,srText:`${n.common("supply")} ${u}, ${n.common("extract")} ${h}`}}return{text:I("airflow",d??c,s,l)}}case"temp":return{text:I("temp",vt(["extract_air_temperature","supply_air_temperature","exhaust_temperature","outdoor_air_temperature"],i,r,l),s,l)};case"co2":return{text:I("co2",Ne("co2_extract_air",i,r,l),s,l)};case"voc":return{text:I("voc",vt(["voc_supply_air","voc_extract_air"],i,r,l),s,l)};case"humidity":return{text:I("humidity",vt(a==="abs"?["absolute_humidity_extract_air","absolute_humidity_supply_air"]:["humidity_extract_air","humidity_supply_air"],i,r,l),s,l,a)};case"thermal":return{text:I("thermal",vt(["heat_recovery_power","heat_loss_power"],i,r,l),s,l)};case"hrv":return{text:I("hrv",Ne("heat_recovery_efficiency",i,r,l),s,l)}}}function xt(t){let{meta:e,selectedTarget:r,isWideHeader:i,text:o,onSelectTarget:n}=t,s=r?.trim()||(e.scope==="house"?se:e.unit_key?.trim()??""),a=o.t("scope_house"),l=o.t("unit_offline_suffix");if(i&&e.available_units.length<=4&&e.found)return b`
      <div
        class="mv-segmented mc-unit-pills"
        role="group"
        aria-label=${o.t("unit_selector_aria")}
      >
        <button
          type="button"
          class="mv-seg-btn ${s===se?"is-active":""}"
          aria-pressed=${s===se?"true":"false"}
          title=${a}
          @click=${()=>n(se)}
        >
          <span class="mc-unit-pill-text">${a}</span>
        </button>
        ${e.available_units.map(u=>{let{name:h,fullLabel:m}=pi(u,l),f=u.key===s;return b`
            <button
              type="button"
              class="mv-seg-btn ${f?"is-active":""}"
              aria-pressed=${f?"true":"false"}
              title=${m||M}
              @click=${()=>n(u.key)}
            >
              ${u.available?M:b`<span class="mc-unit-offline-dot" aria-hidden="true"></span>`}
              <span class="mc-unit-pill-text">${h}</span>
              ${u.available?M:b`<span class="mv-sr-only"> (${l})</span>`}
            </button>
          `})}
      </div>
    `;let d=s===se||e.available_units.some(u=>u.key===s),c=d?s:"";return b`
    <select
      class="mv-select mc-unit-select"
      aria-label=${o.t("unit_selector_aria")}
      .value=${Oe(c)}
      @change=${u=>{let h=mn(u);h&&n(h)}}
    >
      ${d?M:b`<option value="" disabled ?selected=${!0} .selected=${Oe(!0)}>—</option>`}
      <option
        value=${se}
        ?selected=${c===se}
        .selected=${Oe(c===se)}
      >
        ${a}
      </option>
      ${e.available_units.map(u=>{let{fullLabel:h}=pi(u,l),m=u.key===c;return b`
          <option value=${u.key} ?selected=${m} .selected=${Oe(m)}>
            ${h}
          </option>
        `})}
      ${pn(c)}
    </select>
  `}function tr(t){let{meta:e,config:r,selectedTarget:i,isWideHeader:o,text:n,onSelectTarget:s}=t;if(r.show_header===!1)return M;let a=r.show_unit_selector===!0&&e.available_units.length>=2,l=r.show_profile_badge===!0,d=e.profile_label.trim(),c=mt(e)?n.t("title_house_compare"):n.t("title_house"),u=a?n.t("title"):e.scope==="house"?c:r.compact_title?n.t("title_room_short"):e.name.trim()||n.t("title"),h=a?xt({meta:e,selectedTarget:i,isWideHeader:o,text:n,onSelectTarget:s}):l&&d?b`<span class="mv-chip">${d}</span>`:null,m=e.gateway_connected===!1,f=e.available&&!m,g=!e.available&&e.initializing===!0&&!m,_=e.found&&!f?m?b`
            <span class="mv-chip is-compact is-muted" title=${n.t("alert_gateway_offline")}>
              <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
              <span>${n.common("gateway_offline")}</span>
            </span>
          `:g?b`
              <span class="mv-chip is-compact is-muted" title=${n.t("alert_initializing")}>
                <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                <span>${n.common("initializing")}</span>
              </span>
            `:b`
              <span
                class="mv-chip is-compact is-warn"
                title=${n.t(e.scope==="house"?"alert_house_unavailable":"alert_unit_unavailable")}
              >
                <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
                <span>${n.t("live_paused")}</span>
              </span>
            `:null,v=e.found?f?"primary":m||g?"off":"warn":"off";return Ar({icon:"mdi:chart-areaspline",badgeTone:v,title:u,heading:!0,trailing:h||_?b`<div class="mc-header-right">${_??M}${h??M}</div>`:M})}function rr(t){let{meta:e,states:r,displayUnit:i,text:o}=t,n=Fe("supply_air_flow",r,e,i),s=Fe("extract_air_flow",r,e,i);if(n.unavailable||s.unavailable)return M;let a=je(n.value),l=je(s.value),d=a!==null&&l!==null?a-l:Ne("airflow_balance",r,e,i);if(d===null||!Number.isFinite(d))return M;let c=xe("airflow",d,o.lang,i);return!c.startsWith("+")&&!c.startsWith("\u2212")?b`<span class="mv-chip is-compact is-ok">${o.common("balanced")}</span>`:b`
    <span class="mv-chip is-compact is-info">
      ${o.common("balance_delta",{delta:c})}
    </span>
  `}function _i(t){let{meta:e,states:r,metric:i,seriesRange:o,geom:n,seriesMatches:s,renderHumidityMode:a,renderHouseAirflowMode:l="total",displayUnit:d,text:c}=t,u=c.lang;if(!s||!n.bounds||!Number.isFinite(n.bounds.min)||!Number.isFinite(n.bounds.max))return b`<span class="mc-span-text">${c.metricTabLabel(i,e)}</span>`;let h=hn(o,c),m=h?` \xB7 ${h}`:"",f=y=>{if(!y)return"";let p=$(n.effectiveMap,y)??[],x=ui(p,n.stepMode,n.endMs);return x===null||!Number.isFinite(x)?"":c.t("summary_avg",{value:I(i,x,u,d,a)})};if(ie(i,e)){let y=new Set(n.visibleSeries.map(H=>H.key)),p=re(e),x=p?pe:ge,k=p?fe(e):ue(e),w=y.has(x),T=n.visibleSeries.filter(H=>H.key.startsWith("room_")),E=w?k.length:T.length,L=Wr(e),C=L.length>0?b`
            <mv-tooltip
              text=${c.t(p?"no_exhaust_sensor_hint":"no_temp_sensor_hint",{units:L.map(H=>H.name.trim()||H.key).join(", ")})}
              label=${c.t(p?"no_exhaust_sensor_tooltip_aria":"no_temp_sensor_tooltip_aria")}
            ></mv-tooltip>
          `:M,S=[];E>0&&S.push(b`
        <span class="mc-room-count-wrap">
          <span class="mc-span-text mc-span-strong">
            ${E===1?c.common("rooms_count_one"):c.common("rooms_count",{count:E})}
          </span>
          ${C}
        </span>
      `);let P=null;if(w){P=de({avg:$(n.effectiveMap,x)??[]},!0);let H=f(x);H&&S.push(b`<span class="mc-span-text"><bdi>${H}</bdi></span>`)}else if(T.length>0){let H={};for(let A of T)V(H,A.key,$(n.effectiveMap,A.key)??[]);if(P=de(H,!1),T.length===1){let A=f(T[0].key);A&&S.push(b`<span class="mc-span-text"><bdi>${A}</bdi></span>`)}}if(P&&S.push(b`
        <span class="mc-span-text">
          <bdi dir="ltr">
            ${De(P.min,P.max,u,d,!0)}
          </bdi>
        </span>
      `),y.has(G)){let H=de({out:$(n.effectiveMap,G)??[]},!1);H&&S.push(b`
          <span class="mc-span-text">
            ${c.common("outdoor_temp_chip",{temp:De(H.min,H.max,u,d,!0)})}
          </span>
        `)}return S.length>0?(h&&S.push(b`<span class="mc-span-text">${h}</span>`),b`
        <div class="mc-summary-row">
          ${S.map((H,A)=>b`
              ${A>0?Le():M}
              ${H}
            `)}
          ${E===0?C:M}
        </div>
      `):b`
      <div class="mc-summary-row">
        <span class="mc-span-text">
          ${bt(i,o,n.bounds,d,a,c)}${m}
        </span>
        ${C}
      </div>
    `}if(ve(i,e,l)){let y=bt(i,o,n.bounds,d,a,c),p=n.visibleSeries.length;return b`
      <div class="mc-summary-row">
        <span class="mc-span-text mc-span-strong">
          ${p===1?c.common("rooms_count_one"):c.common("rooms_count",{count:p})}
        </span>
        ${Le()}
        <span class="mc-span-text">${y}${m}</span>
      </div>
    `}if(i==="temp"){let y=[],p=n.tempDelta.avgDelta;if(p!==null&&Number.isFinite(p)){let T=p<-.2,E=xe("temp",p,u,d);y.push(b`
        <span class="mc-span-text mc-span-strong">
          ${c.t(T?"summary_temp_cooling":"summary_temp_gain",{delta:E})}
        </span>
      `)}let x=new Set(n.visibleSeries.map(T=>T.key)),k=x.has("extract_air_temperature")?de({r:n.effectiveMap.extract_air_temperature??[]},!1):null,w=!k&&x.has("exhaust_temperature")?de({e:n.effectiveMap.exhaust_temperature??[]},!1):null;if(k){let T=f("extract_air_temperature");T&&y.push(b`<span class="mc-span-text"><bdi>${T}</bdi></span>`),y.push(b`
        <span class="mc-span-text">
          ${c.t("summary_room_span",{min:I("temp",k.min,u,d),max:I("temp",k.max,u,d)})}
        </span>
      `)}else if(w){let T=f("exhaust_temperature");T&&y.push(b`<span class="mc-span-text"><bdi>${T}</bdi></span>`),y.push(b`
        <span class="mc-span-text">
          ${c.t("summary_exhaust_span",{min:I("temp",w.min,u,d),max:I("temp",w.max,u,d)})}
        </span>
      `)}if(x.has("outdoor_air_temperature")&&(!k||w)){let T=de({o:n.effectiveMap.outdoor_air_temperature??[]},!1);T&&y.push(b`
          <span class="mc-span-text">
            ${c.t("summary_outdoor_span",{min:I("temp",T.min,u,d),max:I("temp",T.max,u,d)})}
          </span>
        `)}if(y.length>0)return h&&y.push(b`<span class="mc-span-text">${h}</span>`),b`
        <div class="mc-summary-row">
          ${y.map((T,E)=>b`
              ${E>0?Le():M}
              ${T}
            `)}
        </div>
      `}if(i==="airflow"){let y=bt("airflow",o,n.bounds,d,a,c),p=f(n.visibleSeries[0]?.key),x=be(e).length>1;return b`
      <div class="mc-summary-row">
        ${p?b`<span class="mc-span-text mc-span-strong"><bdi>${p}</bdi></span>${Le()}`:M}
        <span class="mc-span-text">${y}${m}</span>
        ${x?rr({meta:e,states:r,displayUnit:d,text:c}):M}
      </div>
    `}let g=bt(i,o,n.bounds,d,a,c),_=f(n.visibleSeries[0]?.key),v="";if(!ce(o)&&(i==="co2"||i==="voc"||i==="humidity")&&n.visibleSeries.length>0){let y=$(n.effectiveMap,n.visibleSeries[0].key)??[],p=ai(y);if(p&&Number.isFinite(p.t)&&p.v>n.bounds.min){let x=I(i,p.v,u,d,a),k=I(i,n.bounds.min,u,d,a);x!==k&&(v=c.t("summary_peak",{value:x,time:gt(p.t,o,u,n.endMs)}))}}return b`
    <div class="mc-summary-row">
      ${_?b`<span class="mc-span-text mc-span-strong"><bdi>${_}</bdi></span>${Le()}`:M}
      <span class="mc-span-text">${g}${m}</span>
      ${v?b`${Le()}<span class="mc-span-text">${v}</span>`:M}
    </div>
  `}var yi=0;function W(t){return typeof t=="number"&&Number.isFinite(t)?t:null}function me(t){return Math.max(0,Math.min(100,t))}function qe(t){return Math.max(0,Math.min(1,t))}function ir(t){return t.min!==void 0&&t.max!==void 0&&Number.isFinite(t.min)&&Number.isFinite(t.max)}function fn(t){return Number.isFinite(t)&&t>=0?Math.trunc(t):(yi+=1,yi)}function _n(t){return t.trim().replace(/[^A-Za-z0-9_-]+/g,"-").replace(/^-+|-+$/g,"")||"series"}function yn(t,e){let r=W(t),i=W(e);return r!==null&&i!==null?Math.max(r,i):r??i}function gn(t,e,r){let i=W(t.seriesWindowStartMs),o=W(t.seriesWindowEndMs),n=W(t.windowEndMs),s=(r?o:n)??n??o??i??0;for(let l of Object.values(e)){let d=W(l[l.length-1]?.t);d!==null&&d>s&&(s=d)}return{startMs:i!==null?Math.min(i,s):s,endMs:s}}function Ze(t,e){if(e.length===0||t.length<=1)return t;let r=t.filter(i=>!e.includes(i.key));return r.length>0?r:t}function ye(t,e,r,i,o){if(r===null||t.length===0||e.unavailable)return;let n=W(e.value),s=t[t.length-1];if(n===null||!Number.isFinite(s.t))return;let a=Math.max(r,s.t);if(a-s.t<=1e3)return;let l=!!s.gapAfter||ce(i)&&a-s.t>o;t.push(l?{t:a,v:n,gapBefore:!0}:{t:a,v:n})}function vn(t){let e={},{meta:r,states:i,renderMetric:o,renderHumidityMode:n,displayUnit:s}=t,a=t.renderHouseAirflowMode??"total",l=t.seriesHouseAirflowMode??"total",d=`${r.scope}|${r.unit_key??""}`,u=t.seriesMetric===o&&t.seriesHumidityMode===n&&l===a&&t.seriesTargetKey===d?yn(t.serverNowMs,t.seriesWindowEndMs):null,h=t.seriesRange==="30d"||t.seriesRange==="365d"?at:Re;if(ie(o,r)){let m=re(r),f=[],g=[],_=[];for(let v of r.compare_units){if(m){if(v.entities.exhaust_temperature){let y=`room_${v.key}`,p=[...$(t.seriesMap,y)??[]];u!==null&&ye(p,oe(v,"exhaust_temperature",i,"temp",s),u,t.seriesRange,h),V(e,y,p),p.length>0&&f.push(p)}}else{if(v.entities.extract_air_temperature){let y=`room_${v.key}`,p=[...$(t.seriesMap,y)??[]];u!==null&&ye(p,oe(v,"extract_air_temperature",i,"temp",s),u,t.seriesRange,h),V(e,y,p),p.length>0&&f.push(p)}if(v.entities.supply_air_temperature){let y=`supply_${v.key}`,p=[...$(t.seriesMap,y)??[]];u!==null&&ye(p,oe(v,"supply_air_temperature",i,"temp",s),u,t.seriesRange,h),V(e,y,p),p.length>0&&g.push(p)}}if(v.entities.outdoor_air_temperature){let y=`outdoor_${v.key}`,p=[...$(t.seriesMap,y)??[]];u!==null&&ye(p,oe(v,"outdoor_air_temperature",i,"temp",s),u,t.seriesRange,h),V(e,y,p),p.length>0&&_.push(p)}}if(m?e[pe]=Ye(f,!0):(e[ge]=Ye(f,!0),e[Se]=Ye(g,!1)),_.length>0)e[G]=Ye(_,!1);else if(r.entities.outdoor_air_temperature){let v=[...$(t.seriesMap,G)??[]];u!==null&&ye(v,Fe("outdoor_air_temperature",i,r,s),u,t.seriesRange,h),e[G]=v}else e[G]=[];return e}if(ut(o,r,a)){let m=Ut(o,t.seriesRange);for(let f of _e(r)){let g=`room_${f.key}`,_=$(t.seriesMap,`room_supply_${f.key}`),v=$(t.seriesMap,`room_extract_${f.key}`);if(_!==void 0||v!==void 0){let y=_?[..._]:[],p=v?[...v]:[];u!==null&&(f.entities.supply_air_flow&&ye(y,oe(f,"supply_air_flow",i,"airflow",s),u,t.seriesRange,h),f.entities.extract_air_flow&&ye(p,oe(f,"extract_air_flow",i,"airflow",s),u,t.seriesRange,h)),V(e,g,ci(y,p,m))}else{let y=[...$(t.seriesMap,g)??[]],p=t.activeSeries.find(x=>x.key===g);u!==null&&p&&ye(y,ke(p,i,r,o,s),u,t.seriesRange,h),V(e,g,y)}}return e}for(let m of t.activeSeries){let f=[...$(t.seriesMap,m.key)??[]];u!==null&&ye(f,ke(m,i,r,o,s),u,t.seriesRange,h),V(e,m.key,f)}return e}var bn=[];function vi(t){let e=Ze(t.activeSeries,t.hiddenSeries),r=t.renderHouseAirflowMode??"total",i=t.seriesHouseAirflowMode??"total",o=t.statusBands??bn,n=JSON.stringify([t.renderMetric,t.renderHumidityMode,r,t.seriesMetric,t.seriesHumidityMode,i,t.seriesRange,t.seriesTargetKey,t.seriesWindowStartMs,t.seriesWindowEndMs,t.windowEndMs,t.liveTick,t.activeSeries.map(F=>F.key),t.hiddenSeries,o.length,t.meta.operation_mode??"",t.meta.din_moisture_protection_m3h??"",t.meta.din_nominal_m3h??"",t.lang,t.displayUnit]),s=t.prevCache;if(s&&s.cacheKey===n&&s.meta===t.meta&&s.seriesMap===t.seriesMap&&s.statusBands===o)return s;let{meta:a,renderMetric:l,renderHumidityMode:d,seriesRange:c,lang:u,displayUnit:h}=t,m=vn(t),f={};for(let F of e)V(f,F.key,$(m,F.key)??[]);let g=t.activeSeries.some(F=>($(m,F.key)?.length??0)>0),{startMs:_,endMs:v}=gn(t,m,g),y=Ut(l,c),p=_t(l,a,d),x=Xr(l,a),k=Yr(l,a,r,h),w=k.filter(F=>!t.hiddenSeries.includes(`din_${F.key}`)),T=p!==null?p:w.length>0?Math.max(...w.map(F=>F.value)):null,E=re(a)?pe:ge,L=ie(l,a)?$(f,E):void 0,C=!!L?.some(ir),S=e.length===1?$(f,e[0].key):void 0,P=!C&&ce(c)&&!!S?.some(ir),H=C||P,A=jr(l,f,T,H,h,d),K=ri(A.ticks),R=A.ticks.reduce((F,Q)=>{let he=U(Q,K,u);return he.length>F.length?he:F},""),D=li(f,e.map(F=>F.key)),X=p!==null&&p>=A.min&&p<=A.max?q(p,A):null,j=w.filter(F=>F.value>=A.min&&F.value<=A.max).map(F=>({key:F.key,value:F.value,y:q(F.value,A)})),B=f.supply_air_temperature,Me=f.outdoor_air_temperature,Pe=l==="temp"&&B!==void 0&&Me!==void 0&&B.length>=2&&Me.length>0?ei(B,Me,_,v,A):{gainPath:"",coolingPath:"",avgDelta:null,mode:"none"},St=C&&L?jt(L,_,v,A):P&&S?jt(S,_,v,A):"",et=[];for(let F of e){let Q=$(f,F.key)??[];if(Q.length===0)continue;let he=Jr(Q,_,v,A,y),Be=F.areaFill?Qr(Q,_,v,A,y):"",Ce=Q[Q.length-1],ee=!Ce.gapAfter&&Number.isFinite(Ce.t)&&Number.isFinite(Ce.v)?{xPct:me(J(Ce.t,_,v)/Z*100),yPct:me(q(Ce.v,A)/z*100)}:null;et.push({descriptor:F,linePath:he,areaPath:Be,lastPoint:ee})}return{cacheKey:n,meta:a,seriesMap:t.seriesMap,effectiveMap:m,visibleSeries:e,hasPoints:g,startMs:_,endMs:v,stepMode:y,threshold:p,thresholdY:X,thresholdActive:x,allDinRefLines:k,dinRefLines:j,statusBands:o,showMinMaxEnv:P,showHouseRoomBand:C,yDomain:A,yDecimals:K,widestTick:R,anchorPoints:D,tempDelta:Pe,minMaxPath:St,seriesItems:et,xTicks:oi(_,v,c,u),midnightMarkers:si(_,v,c,u),bounds:g?de(f,H):null}}function gi(t,e,r,i,o,n){if(t.length<2)return"";let s=0,a=Number.POSITIVE_INFINITY,l=Number.NEGATIVE_INFINITY;for(let c of t){let u=e(c.key);u!==null&&(s+=1,u<a&&(a=u),u>l&&(l=u))}let d=s>=2?W(l-a):null;return d===null?"":n.t("tooltip_spread",{delta:I(r,d,n.lang,o,i)})}function bi(t,e){switch(t){case"intensive":return e.t("status_band_intensive");case"frost":return e.t("status_band_frost");case"cross_vent":return e.t("status_band_cross_vent")}}function xn(t){switch(t){case"intensive":return"var(--mv-intensive-accent, #e64a19)";case"frost":return"var(--mv-supply-accent, #0288d1)";case"cross_vent":return"var(--mv-outdoor-accent, #26a69a)"}}function Mn(t){let{meta:e,renderMetric:r,renderHumidityMode:i,renderHouseAirflowMode:o,seriesRange:n,visibleSeries:s,effectiveMap:a,statusBands:l,sampledByKey:d,hoverTimeMs:c,hoverIdx:u,displayUnit:h,text:m}=t,f=m.lang,g=ve(r,e,o),_=x=>d.get(x)??null,v=di(l,c),y=v.length>0?m.t("status_band_tooltip",{states:v.map(x=>bi(x,m)).join(", ")}):"",p=x=>x&&y?`${x} \xB7 ${y}`:x||y;if(ie(r,e)){let x=new Set(s.map(C=>C.key)),k=re(e),w=k?pe:ge;if(x.has(w)){let C=k?fe(e):ue(e),S=0,P=Number.POSITIVE_INFINITY,H=Number.NEGATIVE_INFINITY,A="",K="";for(let R of C){let D=W(le($(a,`room_${R.key}`)??[],c,!1,"linear"));if(D===null)continue;let X=R.name.trim()||R.key;S+=1,D<P&&(P=D,A=X),D>H&&(H=D,K=X)}if(S>=2&&H-P>=.05){let R=I("temp",P,f,h),D=I("temp",H,f,h);if(R!==D)return m.t("tooltip_room_range_named",{min:R,min_room:A,max:D,max_room:K})}}else{let C=s.filter(P=>P.key.startsWith("room_")),S=gi(C,_,"temp",i,h,m);if(S)return S}let T=_(Se),E=_(G),L=T!==null&&E!==null?W(T-E):null;if(L!==null)return`${L<-.2?m.common("temp_cooling"):m.common("temp_gain")}: ${xe("temp",L,f,h)}`}else if(g&&s.length>=2)return p(gi(s,_,r,i,h,m));if(!g&&r==="airflow"){let x=_("supply_air_flow"),k=_("extract_air_flow"),w=x!==null&&k!==null?W(x-k):null;if(w!==null)return p(`${m.t("series_balance")}: ${xe("airflow",w,f,h)}`)}else if(!g&&r==="temp"){let x=_("supply_air_temperature"),k=_("outdoor_air_temperature"),w=x!==null&&k!==null?W(x-k):null;if(w!==null)return`${w<-.2?m.common("temp_cooling"):m.common("temp_gain")}: ${xe("temp",w,f,h)}`}else if(!g&&r==="humidity"&&i==="abs"){let x=_("absolute_humidity_supply_air"),k=_("absolute_humidity_extract_air"),w=x!==null&&k!==null?W(x-k):null;if(w!==null)return m.t("tooltip_dehum_delta",{delta:xe("abs_humidity",w,f,h)})}if(ce(n)&&s.length===1){let x=$(a,s[0].key)?.[u];if(x&&x.t===c&&ir(x))return p(m.t("tooltip_minmax",{min:I(r,x.min,f,h,i),max:I(r,x.max,f,h,i)}))}return y}function wn(t){let{meta:e,renderMetric:r,renderHumidityMode:i,renderHouseAirflowMode:o,seriesRange:n,geom:s,hoverTimeMs:a,hoverIdx:l,displayUnit:d,text:c}=t,u=c.lang,h=new Map,m=s.visibleSeries.map(g=>{let _=W(le($(s.effectiveMap,g.key)??[],a,!1,s.stepMode));return h.set(g.key,_),{descriptor:g,val:_}});if(ve(r,e,o)){let g=ie(r,e);(!g||s.visibleSeries.some(v=>v.key.startsWith("room_")&&!s.visibleSeries.some(y=>y.key===Se)))&&m.sort((v,y)=>{if(g){let p=v.descriptor.key===G,x=y.descriptor.key===G;if(p!==x)return p?1:-1}return v.val===null&&y.val===null?0:v.val===null?1:y.val===null?-1:y.val-v.val})}let f=n==="30d"||n==="365d"?c.t("tooltip_avg_daily"):n==="7d"?c.t("tooltip_avg_hourly"):"";return{timeText:gt(a,n,u,s.endMs),avgLabel:f,rows:m.map(({descriptor:g,val:_})=>({color:g.color,label:c.seriesLabel(g),formattedValue:I(r,_,u,d,i)})),extraLine:Mn({meta:e,renderMetric:r,renderHumidityMode:i,renderHouseAirflowMode:o,seriesRange:n,visibleSeries:s.visibleSeries,effectiveMap:s.effectiveMap,statusBands:s.statusBands,sampledByKey:h,hoverTimeMs:a,hoverIdx:l,displayUnit:d,text:c}),sampledByKey:h}}function Cn(t,e){let r=t.detail===0&&t.currentTarget instanceof Element?t.currentTarget.closest(".mc-plot-area")?.querySelector(".mc-plot-wrap")??null:null;e(),r?.focus()}function Sn(t,e,r,i){return b`
    <div class="mc-scrub-dock ${e?"is-pinned":""}">
      <div class="mc-scrub-dock-head">
        <span class="mc-scrub-dock-time">
          <span>${t.timeText}</span>
          ${t.avgLabel?b`<span class="mc-scrub-avg-tag"><span aria-hidden="true">· </span>${t.avgLabel}</span>`:M}
        </span>
        ${e?b`
                <button
                  type="button"
                  class="mc-scrub-dismiss"
                  aria-label=${r.t("scrub_dismiss")}
                  @click=${o=>Cn(o,i)}
                >
                  <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
                </button>
              `:M}
      </div>
      <div class="mc-scrub-dock-items">
        ${t.rows.map(o=>b`
            <span class="mc-scrub-dock-item">
              <span class="mc-tt-dot" style="background:${o.color}" aria-hidden="true"></span>
              <span>${o.label}</span>
              <span class="mc-tt-val"><bdi dir="ltr">${o.formattedValue}</bdi></span>
            </span>
          `)}
        ${t.extraLine?b`<span class="mc-scrub-avg-tag"><span aria-hidden="true">· </span>${t.extraLine}</span>`:M}
      </div>
    </div>
  `}function Tn(t,e){let r=me(e),o=r>55?`right:clamp(4px, ${Math.max(4,100-r+2).toFixed(1)}%, max(4px, calc(100% - 244px)));left:auto`:`left:clamp(4px, ${Math.max(4,r+2).toFixed(1)}%, max(4px, calc(100% - 244px)));right:auto`;return b`
    <div class="mc-tooltip" data-hover-x=${r.toFixed(2)} style=${o}>
      <span class="mc-tt-time">
        <span>${t.timeText}</span>
        ${t.avgLabel?b`<span class="mc-tt-avg">${t.avgLabel}</span>`:M}
      </span>
      ${t.rows.map(n=>b`
          <span class="mc-tt-row">
            <span class="mc-tt-series">
              <span class="mc-tt-dot" style="background:${n.color}" aria-hidden="true"></span>
              <span class="mc-tt-name">${n.label}</span>
            </span>
            <span class="mc-tt-val"><bdi dir="ltr">${n.formattedValue}</bdi></span>
          </span>
        `)}
      ${t.extraLine?b`<span class="mc-tt-meta">${t.extraLine}</span>`:M}
    </div>
  `}function Mt(t,e){return b`
    <svg
      class="mc-swatch-line ${e?"is-dashed":""}"
      viewBox="0 0 22 6"
      width="22"
      height="6"
      direction="ltr"
      aria-hidden="true"
      style="color:${t}"
    >
      <line
        x1="0"
        y1="3"
        x2="22"
        y2="3"
        stroke="currentColor"
        stroke-width="2.5"
        stroke-linecap=${e?"butt":"round"}
        stroke-dasharray=${e||M}
      />
    </svg>
  `}function kn(t){let e=be(t);if(e.length<=1)return"";let r=t.compare_units.length;if(t.scope==="house"&&r>=5&&e.some(i=>ve(i,t)))return"is-dense-legend";for(let i of e){let o=Math.max(Y(i,t,"rh").length,i==="humidity"?Y(i,t,"abs").length:0),n=i==="temp"&&(!ve(i,t)||ie(i,t)&&ue(t).length>=2)?1:0,s=i==="temp"&&ie(i,t)?Y(i,t,"rh","rooms").length:i==="airflow"&&t.scope==="house"?Y(i,t,"rh","summary","rooms").length:0;if(Math.max(o+n,s)>=4)return"is-multi-series"}return""}function Pn(t){let{meta:e,states:r,renderMetric:i,renderHumidityMode:o,seriesRange:n,activeSeries:s,hiddenSeries:a,displayUnit:l,threshold:d,thresholdActive:c,allDinRefLines:u,statusBands:h,tempDelta:m,hasMinMax:f,hasHouseRoomBand:g,text:_,onToggleSeries:v}=t,y=_.lang,p=s.length>1,x=!!m.gainPath,k=!!m.coolingPath,w=["intensive","frost","cross_vent"].filter(R=>h.some(D=>D.kind===R)),T=d!==null&&Number.isFinite(d)&&(i==="co2"||i==="humidity")?d:null;if(!p&&!g&&!x&&!k&&!f&&T===null&&u.length===0&&w.length===0)return M;let E=new Set(Ze(s,a).map(R=>R.key)),L=E.size,C=kn(e),S=g?ft(e,r,l):null,P=S&&S.count>=2?De(S.min,S.max,y,l,!1):"",H=T!==null?U(T,0,y):"",A=_.metricAriaLabel(i,e),K=p?_.t("series_toggle_aria",{series:A}):A;return b`
    <div class="mc-legend ${C}" role="group" aria-label=${K}>
      ${s.map(R=>{let D=!E.has(R.key),X=W(ke(R,r,e,i,l).value),j=X!==null?I(i,X,y,l,o):"",B=_.seriesLabel(R),we=g&&(R.key===ge||R.key===pe)?b`
              <span class="mc-leg-item">
                <span class="mc-swatch-minmax" aria-hidden="true"></span>
                <span>
                  ${_.t(R.key===pe?"series_house_exhaust_range":"series_house_room_range")}
                </span>
                ${P?b`<span class="mc-leg-val"><bdi dir="ltr">${P}</bdi></span>`:M}
              </span>
            `:M;if(p){let Pe=!D&&L<=1;return b`
            <button
              type="button"
              class="mc-leg-btn ${D?"is-hidden":""}"
              style="--mc-leg-color:${R.color}"
              aria-pressed=${D?"false":"true"}
              ?disabled=${Pe}
              @click=${()=>v(R.key)}
            >
              ${Mt(R.color,R.dash)}
              <span>${B}</span>
              ${j?b`<span class="mc-leg-val"><bdi dir="ltr">${j}</bdi></span>`:M}
            </button>
            ${we}
          `}return b`
          <span class="mc-leg-item">
            ${Mt(R.color,R.dash)}
            <span>${B}</span>
            ${j?b`<span class="mc-leg-val"><bdi dir="ltr">${j}</bdi></span>`:M}
          </span>
          ${we}
        `})}
      ${x?b`
              <span class="mc-leg-item">
                <span class="mc-swatch-area" aria-hidden="true"></span>
                <span>${_.common("temp_gain")}</span>
                <mv-tooltip
                  text=${_.t("temp_gain_tooltip")}
                  label=${_.t("temp_gain_tooltip_aria")}
                ></mv-tooltip>
              </span>
            `:M}
      ${k?b`
              <span class="mc-leg-item">
                <span class="mc-swatch-area is-cooling" aria-hidden="true"></span>
                <span>${_.common("temp_cooling")}</span>
                <mv-tooltip
                  text=${_.t("temp_cooling_tooltip")}
                  label=${_.t("temp_cooling_tooltip_aria")}
                ></mv-tooltip>
              </span>
            `:M}
      ${f&&!g?b`
              <span class="mc-leg-item">
                <span class="mc-swatch-minmax" aria-hidden="true"></span>
                <span>
                  ${_.t(n==="30d"||n==="365d"?"series_minmax_daily":"series_minmax")}
                </span>
              </span>
            `:M}
      ${u.map(R=>{let D=`din_${R.key}`,X=a.includes(D),j=I("airflow",R.value,y,l),B=R.key==="fl"?"var(--mv-warn-accent, #f59e0b)":"var(--mv-recovery-accent, #10b981)";return b`
          <button
            type="button"
            class="mc-leg-btn ${X?"is-hidden":""}"
            style="--mc-leg-color:${B}"
            aria-pressed=${X?"false":"true"}
            title=${_.t(R.key==="fl"?"din_ref_fl_aria":"din_ref_nl_aria",{value:j})}
            @click=${()=>v(D)}
          >
            ${Mt(B,"4 4")}
            <span>${_.t(R.key==="fl"?"din_ref_fl":"din_ref_nl",{value:j})}</span>
          </button>
        `})}
      ${w.map(R=>b`
          <span class="mc-leg-item">
            <span
              class="mc-swatch-status is-${R==="cross_vent"?"cross-vent":R}"
              aria-hidden="true"
            ></span>
            <span>${bi(R,_)}</span>
          </span>
        `)}
      ${T!==null?b`
              <span class="mc-leg-item">
                ${Mt("var(--mc-color-threshold)","5 4")}
                <span>
                  ${_.t(i==="co2"?"threshold_co2":"threshold_humidity",{value:H})}
                </span>
                <mv-tooltip
                  text=${_.t(i==="co2"?c===!1?"threshold_tooltip_co2_inactive":"threshold_tooltip_co2":c===!1?"threshold_tooltip_humidity_inactive":"threshold_tooltip_humidity",{value:H})}
                  label=${_.t(i==="co2"?"threshold_tooltip_co2_aria":"threshold_tooltip_humidity_aria")}
                ></mv-tooltip>
              </span>
            `:M}
    </div>
  `}function Hn(t){let{uid:e,startMs:r,endMs:i,yDomain:o,finiteYTicks:n,finiteXTicks:s,finiteMidnights:a,tempDelta:l,minMaxPath:d,minMaxColor:c,thresholdY:u,thresholdActive:h,dinRefLines:m,statusBands:f,seriesItems:g,hoverX:_}=t,v=`mc-grad-gain-${e}`,y=`mc-grad-cool-${e}`,p=g.map((C,S)=>C.areaPath?`mc-grad-area-${e}-${S}-${_n(C.descriptor.key)}`:""),x=!!l.gainPath||!!l.coolingPath||p.some(C=>C.length>0),k=_!==null?_.toFixed(2):null,w=["intensive","frost","cross_vent"].filter(C=>f.some(S=>S.kind===C)),T=new Map(w.map((C,S)=>[C,S])),E=3.5,L=1.5;return b`
    <svg
      class="mc-plot-svg"
      viewBox="0 0 ${Z} ${z}"
      preserveAspectRatio="none"
      direction="ltr"
      aria-hidden="true"
    >
      ${x?O`
              <defs>
                ${l.gainPath?O`
                        <linearGradient id=${v} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stop-color="var(--mv-recovery-color, #10b981)" stop-opacity="0.22" />
                          <stop offset="100%" stop-color="var(--mv-recovery-color, #10b981)" stop-opacity="0.05" />
                        </linearGradient>
                      `:M}
                ${l.coolingPath?O`
                        <linearGradient id=${y} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stop-color="var(--mv-supply-color, #0288d1)" stop-opacity="0.22" />
                          <stop offset="100%" stop-color="var(--mv-supply-color, #0288d1)" stop-opacity="0.05" />
                        </linearGradient>
                      `:M}
                ${g.map(({descriptor:C},S)=>{let P=p[S];return P?O`
                    <linearGradient id=${P} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stop-color=${C.color} stop-opacity="0.18" />
                      <stop offset="100%" stop-color=${C.color} stop-opacity="0.02" />
                    </linearGradient>
                  `:M})}
              </defs>
            `:M}

      ${n.map(C=>{let S=q(C,o).toFixed(2);return O`
          <line
            x1="0"
            x2=${Z}
            y1=${S}
            y2=${S}
            stroke="var(--divider-color, rgba(127, 127, 127, 0.2))"
            stroke-width="1"
            vector-effect="non-scaling-stroke"
          />
        `})}

      ${s.map(C=>{let S=qe(C.frac);if(S<=.02||S>=.98)return M;let P=(S*Z).toFixed(2);return O`
          <line
            x1=${P}
            x2=${P}
            y1="0"
            y2=${z}
            stroke="var(--divider-color, rgba(127, 127, 127, 0.14))"
            stroke-width="1"
            stroke-dasharray="2 4"
            vector-effect="non-scaling-stroke"
          />
        `})}

      ${a.map(C=>{let S=(qe(C.frac)*Z).toFixed(2);return O`
          <line
            x1=${S}
            x2=${S}
            y1="0"
            y2=${z}
            stroke="var(--secondary-text-color, #727272)"
            stroke-opacity="0.38"
            stroke-width="1"
            stroke-dasharray="3 3"
            vector-effect="non-scaling-stroke"
          />
        `})}

      ${l.gainPath?O`<path d=${l.gainPath} fill=${`url(#${v})`} stroke="none" />`:M}
      ${l.coolingPath?O`<path d=${l.coolingPath} fill=${`url(#${y})`} stroke="none" />`:M}
      ${d?O`<path d=${d} fill=${c} fill-opacity="0.18" stroke="none" />`:M}

      ${u!==null?O`
              <line
                x1="0"
                x2=${Z}
                y1=${u.toFixed(2)}
                y2=${u.toFixed(2)}
                stroke="var(--mc-color-threshold)"
                stroke-opacity=${h===!1?"0.55":"1"}
                stroke-width="1.5"
                stroke-dasharray="5 4"
                vector-effect="non-scaling-stroke"
              />
            `:M}

      ${m.map(C=>O`
          <line
            x1="0"
            x2=${Z}
            y1=${C.y.toFixed(2)}
            y2=${C.y.toFixed(2)}
            stroke=${C.key==="fl"?"var(--mv-warn-accent, #f59e0b)":"var(--mv-recovery-accent, #10b981)"}
            stroke-opacity="0.72"
            stroke-width="1.25"
            stroke-dasharray="4 4"
            vector-effect="non-scaling-stroke"
          />
        `)}

      ${f.map(C=>{let S=J(C.startMs,r,i),P=J(C.endMs,r,i),H=Math.min(Z,Math.max(2,P-S)),A=Math.max(0,Math.min(S,Z-H)),K=T.get(C.kind)??0,R=z-4.5-K*(E+L);return O`
          <rect
            class="mc-status-band is-${C.kind==="cross_vent"?"cross-vent":C.kind}"
            x=${A.toFixed(2)}
            y=${R.toFixed(2)}
            width=${H.toFixed(2)}
            height=${E.toFixed(1)}
            rx="1.5"
            fill=${xn(C.kind)}
            fill-opacity="0.95"
          />
        `})}

      ${g.map(({descriptor:C,linePath:S,areaPath:P},H)=>{let A=p[H];return O`
          ${P?O`<path d=${P} fill=${`url(#${A})`} stroke="none" />`:M}
          ${S?O`
                  <path
                    d=${S}
                    fill="none"
                    stroke=${C.color}
                    stroke-width=${C.strokeWidth??2}
                    stroke-dasharray=${C.dash||M}
                    stroke-linejoin="round"
                    stroke-linecap="round"
                    vector-effect="non-scaling-stroke"
                  />
                `:M}
        `})}

      ${k!==null?O`
              <line
                x1=${k}
                x2=${k}
                y1="0"
                y2=${z}
                stroke="var(--secondary-text-color, #727272)"
                stroke-width="1"
                stroke-dasharray="3 3"
                vector-effect="non-scaling-stroke"
              />
            `:M}
    </svg>
  `}function $n(t){let o=t.map(n=>({line:n,topPct:Math.max(8,Math.min(84,n.y/z*100))})).sort((n,s)=>n.topPct-s.topPct||(n.line.key==="nl"?-1:1));if(o.length===2&&o[1].topPct-o[0].topPct<14){let s=(o[0].topPct+o[1].topPct)/2,a=s-14/2,l=s+14/2;a<8?(a=8,l=Math.min(84,a+14)):l>84&&(l=84,a=Math.max(8,l-14)),o[0]={line:o[0].line,topPct:a},o[1]={line:o[1].line,topPct:l}}return o}function Rn(t){let{finiteMidnights:e,thresholdY:r,thresholdActive:i,thresholdBadgeText:o,dinRefLines:n,displayUnit:s,text:a,seriesItems:l,visibleSeries:d,yDomain:c,crosshair:u,hoverXPct:h,isNarrowPlot:m}=t,f=u!==null&&h!==null,g=f?[]:$n(n);return b`
    ${f?M:e.map(_=>b`
              <span
                class="mc-midnight-lbl"
                style="left:${(qe(_.frac)*100).toFixed(2)}%"
                aria-hidden="true"
              >
                ${_.label}
              </span>
            `)}

    ${f?M:l.map(({descriptor:_,lastPoint:v})=>!v||!Number.isFinite(v.xPct)||!Number.isFinite(v.yPct)?M:b`
              <span
                class="mc-live-dot"
                style="left:${me(v.xPct).toFixed(2)}%;top:${me(v.yPct).toFixed(2)}%;background:${_.color}"
                aria-hidden="true"
              ></span>
            `)}

    ${!f&&r!==null&&o?b`
            <span
              class="mc-threshold-badge ${i===!1?"is-inactive":""}"
              style="top:${me(r/z*100).toFixed(2)}%"
              aria-hidden="true"
            >
              <bdi dir="ltr">${o}</bdi>
            </span>
          `:M}

    ${g.map(({line:_,topPct:v})=>{let y=I("airflow",_.value,a.lang,s);return b`
        <span
          class="mc-din-badge is-${_.key}"
          style="top:${v.toFixed(2)}%"
          aria-hidden="true"
        >
          <bdi dir="ltr">
            ${a.t(_.key==="fl"?"din_ref_fl":"din_ref_nl",{value:y})}
          </bdi>
        </span>
      `})}

    ${f?d.map(_=>{let v=u.sampledByKey.get(_.key)??null;if(v===null)return M;let y=me(q(v,c)/z*100);return b`
              <span
                class="mc-dot-marker"
                style="left:${me(h).toFixed(2)}%;top:${y.toFixed(2)}%;background:${_.color}"
                aria-hidden="true"
              ></span>
            `}):M}

    ${!m&&f?Tn(u,h):M}
  `}function An(t){return b`
    <div class="mc-x-wrap" aria-hidden="true">
      <div class="mc-x-ticks">
        ${t.map(e=>b`
            <span
              class="mc-x-tick ${e.align==="end"?"is-end":""}"
              style="left:${(qe(e.frac)*100).toFixed(2)}%"
            ></span>
          `)}
      </div>
      <div class="mc-x-axis">
        ${t.map(e=>{let r=`is-${e.align}`,i=e.isSecondary?"is-quarter":"",o=e.align==="mid"?`left:${(qe(e.frac)*100).toFixed(2)}%`:"";return b`
            <span class="mc-x-lbl ${r} ${i}" style=${o||M}>
              ${e.label}
            </span>
          `})}
      </div>
    </div>
  `}function xi(t){let{svgUid:e,meta:r,states:i,renderMetric:o,renderHumidityMode:n,renderHouseAirflowMode:s="total",seriesRange:a,activeSeries:l,hiddenSeries:d,geom:c,displayUnit:u,isNarrowPlot:h,isStale:m,isLoading:f,switchingTarget:g,hasMetaError:_,recorderUnavailable:v,seriesError:y,scrub:p,text:x,onRetrySeries:k,onToggleSeries:w}=t,T=x.lang,E=Ve[o],L=c.showHouseRoomBand?"var(--mc-color-extract, var(--mv-extract-color, #f57c00))":c.visibleSeries[0]?.color??E;if(g&&_)return M;let C=g&&!_;if(v)return b`
      <div class="mc-empty-plot" role="status">
        <ha-icon icon="mdi:database-off-outline" aria-hidden="true"></ha-icon>
        <span>${x.t("recorder_unavailable")}</span>
      </div>
    `;if(y)return nt(y,x.common("retry"),k);if((f||C)&&!c.hasPoints)return b`
      <div class="mc-skel-stage" role="status" aria-busy="true" aria-label=${x.common("loading")}>
        <div class="mv-skel-box mc-skel-plot"></div>
        <div class="mv-skel-box mc-skel-legend"></div>
      </div>
    `;if(!c.hasPoints)return b`
      <div class="mc-empty-plot" role="status">
        <ha-icon icon="mdi:chart-line-variant" aria-hidden="true"></ha-icon>
        <span>${x.t("no_data")}</span>
      </div>
    `;let{visibleSeries:S,startMs:P,endMs:H,threshold:A,thresholdY:K,thresholdActive:R,yDomain:D,yDecimals:X,widestTick:j,anchorPoints:B,tempDelta:Me,minMaxPath:we,seriesItems:Pe,xTicks:St,midnightMarkers:et,bounds:F}=c,Q=p.hoverIdx!==null&&p.hoverIdx>=0&&p.hoverIdx<B.length?p.hoverIdx:null,he=Q!==null?W(B[Q].t):null,Be=he!==null?J(he,P,H):null,Ce=Be!==null?me(Be/Z*100):null,ee=Q!==null&&he!==null?wn({meta:r,renderMetric:o,renderHumidityMode:n,renderHouseAirflowMode:s,seriesRange:a,geom:c,hoverTimeMs:he,hoverIdx:Q,displayUnit:u,text:x}):null,Hi=mt(r)?x.t("title_house_compare"):x.t("title_house"),sr=r.name.trim()||(r.scope==="house"?Hi:x.t("title")),$i=F!==null&&Number.isFinite(F.min)&&Number.isFinite(F.max)?x.t("aria_plot_with_bounds",{target:sr,metric:x.metricAriaLabel(o,r),range:x.t(`range_${a}`),min:I(o,F.min,T,u,n),max:I(o,F.max,T,u,n)}):x.t("aria_plot",{target:sr,metric:x.metricAriaLabel(o,r),range:x.t(`range_${a}`)}),Ri=p.hoverAnnounceLive&&ee?[`${ee.avgLabel?`${ee.timeText} (${ee.avgLabel})`:ee.timeText}: ${ee.rows.map(N=>`${N.label} ${N.formattedValue}`).join(", ")}`,ee.extraLine].filter(Boolean).join(". "):"",Tt=W(A),ar=K!==null&&Number.isFinite(K)?Math.max(0,Math.min(z,K)):null,Ai=Tt!==null?I(o,Tt,T,u,n):"",Ii=fn(e),tt=D.ticks.filter(N=>Number.isFinite(N)),lr=St.filter(N=>Number.isFinite(N.frac)),cr=et.filter(N=>Number.isFinite(N.frac));return b`
    <div
      class="mc-chart-stage ${m?"is-stale":""}"
      aria-busy=${m?"true":"false"}
      style="--mc-accent:${E};--mc-minmax-color:${L}"
    >
      <div class="mc-plot-area">
        ${h&&ee?Sn(ee,p.hoverPinnedByTouch,x,()=>p.clear()):M}
        <div class="mc-chart-shell">
          <span class="mc-y-unit" aria-hidden="true"><bdi dir="ltr">${u}</bdi></span>
          <div class="mc-y-axis" aria-hidden="true">
            <span class="mc-y-sizer">${j}</span>
            ${tt.map((N,ur)=>{let Ei=me(q(N,D)/z*100),Fi=tt.length>1?ur===0?"is-bottom":ur===tt.length-1?"is-top":"":"";return b`
                <span class="mc-y-tick ${Fi}" style="top:${Ei.toFixed(2)}%">
                  <bdi dir="ltr">${U(N,X,T)}</bdi>
                </span>
              `})}
          </div>

          <div
            class="mc-plot-wrap"
            tabindex="0"
            role="application"
            aria-roledescription=${x.t("plot_roledescription")}
            aria-label=${$i}
            @pointerdown=${N=>p.handlePointerDown(N,B,P,H)}
            @pointermove=${N=>p.handlePointerMove(N,B,P,H)}
            @pointerup=${N=>p.handlePointerUp(N)}
            @pointerleave=${N=>p.handlePointerLeave(N)}
            @pointercancel=${N=>p.handlePointerCancel(N)}
            @blur=${()=>p.handleBlur()}
            @keydown=${N=>p.handlePlotKeydown(N,B)}
          >
            ${Hn({uid:Ii,startMs:P,endMs:H,yDomain:D,finiteYTicks:tt,finiteXTicks:lr,finiteMidnights:cr,tempDelta:Me,minMaxPath:we,minMaxColor:L,thresholdY:ar,thresholdActive:R,dinRefLines:c.dinRefLines,statusBands:c.statusBands,seriesItems:Pe,hoverX:Be})}
            ${Rn({finiteMidnights:cr,thresholdY:ar,thresholdActive:R,thresholdBadgeText:Ai,dinRefLines:c.dinRefLines,displayUnit:u,text:x,seriesItems:Pe,visibleSeries:S,yDomain:D,crosshair:ee,hoverXPct:Ce,isNarrowPlot:h})}
          </div>
          <span class="mv-sr-only" aria-live="polite" aria-atomic="true">${Ri}</span>

          ${An(lr)}
        </div>
      </div>

      ${Pn({meta:r,states:i,renderMetric:o,renderHumidityMode:n,seriesRange:a,activeSeries:l,hiddenSeries:d,displayUnit:u,threshold:Tt,thresholdActive:R,allDinRefLines:c.allDinRefLines,statusBands:c.statusBands,tempDelta:Me,hasMinMax:!!we,hasHouseRoomBand:c.showHouseRoomBand&&!!we,text:x,onToggleSeries:w})}
    </div>
  `}var Mi=4,wi=10,In=55,Ci=10;function Je(t){return typeof t.pointerId=="number"&&Number.isFinite(t.pointerId)?t.pointerId:null}function Qe(t){return t.isTrusted&&!t.isPrimary}function En(t){return typeof t=="object"&&t!==null&&"nodeType"in t}function nr(t,e){if(!e)return!1;if(typeof t.composedPath=="function"){let r=t.composedPath();if(r.length>0)return r.includes(e)}return En(t.target)&&e.contains(t.target)}var wt=class{constructor(e,r){this._hoverIdx=null;this._hoverTimeMs=null;this._hoverPinnedByTouch=!1;this._hoverAnnounceLive=!1;this._touchTapCandidateIdx=null;this._activePointerId=null;this._capture=null;this._listeningDoc=null;this._listeningShadow=null;this._listeningWin=null;this._onOutsidePointerDown=e=>{Qe(e)||this._isEventInsidePlotOrDock(e)||this.clear()};this._onOutsideFocusIn=e=>{this._isEventInsidePlotOrDock(e)||this.clear()};this._onPinnedEscape=e=>{if(!this._hoverPinnedByTouch)return;let r=this._host.shadowRoot,i=r?.querySelector(".mc-scrub-dock")??null,o=nr(e,i)?r?.querySelector(".mc-plot-wrap")??null:null;e.preventDefault(),e.stopPropagation(),this.clear(),o?.focus()};this._onWindowResize=()=>{this._isNarrowPlot()||this.syncTooltipPosition()};this._host=e,this._isNarrowPlot=r,this._connected=typeof e.isConnected=="boolean"?e.isConnected:!0,this._escape=new Sr(e),e.addController(this)}get hoverIdx(){return this._hoverIdx}get hoverTimeMs(){return this._hoverTimeMs}get hoverPinnedByTouch(){return this._hoverPinnedByTouch}get hoverAnnounceLive(){return this._hoverAnnounceLive}hostConnected(){this._connected=!0,this._syncGlobalListeners()}hostUpdated(){if(this._hoverIdx===null)return;let e=this._host.shadowRoot;if(e&&!e.querySelector(".mc-plot-wrap")){this.clear(!1);return}this._isNarrowPlot()||this.syncTooltipPosition()}hostDisconnected(){this._connected=!1,this.clear(!1)}clear(e=!0){let r=this._hoverIdx!==null;this._hoverIdx=null,this._hoverTimeMs=null,this._hoverPinnedByTouch=!1,this._hoverAnnounceLive=!1,this._touchTapCandidateIdx=null,this._releasePointerCapture(),this._syncGlobalListeners(),r&&e&&this._host.requestUpdate()}handlePointerDown(e,r,i,o){if(Qe(e)||e.button!==0)return;let n=Je(e);if(this._isOtherActivePointer(n))return;if(r.length===0){this.clear();return}let s=this._resolvePlotElement(e);if(!s)return;let a=this._resolvePointerIndex(e,s,r,i,o);a!==null&&(n!==null&&this._acquirePointerCapture(s,n),e.pointerType==="touch"?(this._touchTapCandidateIdx=this._hoverPinnedByTouch&&this._hoverIdx===a?a:null,this._setHoverState(a,r,!0,!0)):(this._touchTapCandidateIdx=null,this._setHoverState(a,r,!1,!1)))}handlePointerMove(e,r,i,o){if(Qe(e))return;let n=Je(e);if(this._isOtherActivePointer(n))return;let s=e.pointerType==="touch";if(s){if(e.buttons===0)return}else{if(e.buttons>0&&(e.buttons&1)===0)return;e.buttons===0&&this._activePointerId!==null&&this._releasePointerCapture()}if(r.length===0){this.clear();return}let a=this._resolvePlotElement(e);if(!a)return;let l=this._resolvePointerIndex(e,a,r,i,o);l!==null&&(s?(l!==this._touchTapCandidateIdx&&(this._touchTapCandidateIdx=null),this._setHoverState(l,r,!0,!1)):(this._touchTapCandidateIdx=null,this._setHoverState(l,r,!1,!1)))}handlePointerUp(e){if(Qe(e))return;let r=Je(e);if(!this._isOtherActivePointer(r)){if(this._releasePointerCapture(),e.pointerType==="touch"&&this._touchTapCandidateIdx!==null){this.clear();return}this._touchTapCandidateIdx=null}}handlePointerCancel(e){if(e){if(Qe(e))return;let r=Je(e);if(this._isOtherActivePointer(r))return}this.clear()}handlePointerLeave(e){if(e.pointerType==="touch")return;let r=Je(e);this._isOtherActivePointer(r)||this.clear()}handleBlur(){this._hoverPinnedByTouch||this.clear()}handlePlotKeydown(e,r){if(e.defaultPrevented||e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;if(e.key==="Escape"){!e.shiftKey&&this._hoverIdx!==null&&(e.preventDefault(),e.stopPropagation(),this.clear());return}if(r.length===0){this.clear();return}let i=r.length-1,o=this._hoverIdx!==null&&this._hoverIdx<=i?this._hoverIdx:null,n=null;if(e.key==="Home"&&!e.shiftKey)n=0;else if(e.key==="End"&&!e.shiftKey)n=i;else if(e.key==="ArrowLeft"){let s=e.shiftKey?Ci:1;n=o===null?i:Math.max(0,o-s)}else if(e.key==="ArrowRight"){let s=e.shiftKey?Ci:1;n=o===null?0:Math.min(i,o+s)}n!==null&&(e.preventDefault(),this._touchTapCandidateIdx=null,this._releasePointerCapture(),this._setHoverState(n,r,!1,!0))}syncTooltipPosition(){let e=this._host.shadowRoot,r=e?.querySelector(".mc-plot-wrap"),i=e?.querySelector(".mc-tooltip");if(!r||!i)return;let o=r.getBoundingClientRect().width,n=i.getBoundingClientRect().width;if(!Number.isFinite(o)||o<=0||!Number.isFinite(n)||n<=0)return;let s=i.dataset.hoverX?.trim()??"";if(!s)return;let a=Number(s);if(!Number.isFinite(a))return;let l=Math.max(0,Math.min(100,a)),d=l/100*o,c=Math.max(0,Math.floor(o-n-Mi)),u=Math.min(Mi,c);if(l>In){let h=Math.round(o-d+wi),m=Math.max(u,Math.min(c,h));i.style.right=`${m}px`,i.style.left="auto"}else{let h=Math.round(d+wi),m=Math.max(u,Math.min(c,h));i.style.left=`${m}px`,i.style.right="auto"}}_isOtherActivePointer(e){return this._activePointerId!==null&&e!==null&&e!==this._activePointerId}_setHoverState(e,r,i,o){let n=r[e].t,s=this._hoverIdx!==e||this._hoverTimeMs!==n||this._hoverPinnedByTouch!==i||this._hoverAnnounceLive!==o;this._hoverIdx=e,this._hoverTimeMs=n,this._hoverPinnedByTouch=i,this._hoverAnnounceLive=o,this._syncGlobalListeners(),s&&this._host.requestUpdate()}_resolvePlotElement(e){let r=e.currentTarget;return r&&typeof r.getBoundingClientRect=="function"?r:this._host.shadowRoot?.querySelector(".mc-plot-wrap")??null}_resolvePointerIndex(e,r,i,o,n){if(!Number.isFinite(o)||!Number.isFinite(n)||n<o)return null;let s=r.getBoundingClientRect();if(!Number.isFinite(s.width)||s.width<=0||!Number.isFinite(s.left)||!Number.isFinite(e.clientX))return null;let a=Math.max(0,Math.min(1,(e.clientX-s.left)/s.width)),l=o+a*(n-o);return Number.isFinite(l)?qr(i,l):null}_acquirePointerCapture(e,r){if(!(this._capture?.target===e&&this._capture.pointerId===r)&&(this._releasePointerCapture(),this._activePointerId=r,typeof e.setPointerCapture=="function"))try{e.setPointerCapture(r),this._capture={target:e,pointerId:r}}catch{this._capture=null}}_releasePointerCapture(){let e=this._capture;if(this._capture=null,this._activePointerId=null,!e)return;let{target:r,pointerId:i}=e;try{(typeof r.hasPointerCapture!="function"||r.hasPointerCapture(i))&&typeof r.releasePointerCapture=="function"&&r.releasePointerCapture(i)}catch{}}_resolveDocument(){return this._host.ownerDocument??(typeof document<"u"?document:null)}_resolveWindow(e){return e?.defaultView??(typeof window<"u"?window:null)}_isEventInsidePlotOrDock(e){let r=this._host.shadowRoot,i=r?.querySelector(".mc-plot-wrap")??null,o=r?.querySelector(".mc-scrub-dock")??null;return nr(e,i)||nr(e,o)}_detachPinnedDocListeners(){let e=this._listeningDoc;e&&(this._listeningDoc=null,e.removeEventListener("pointerdown",this._onOutsidePointerDown,!0),e.removeEventListener("focusin",this._onOutsideFocusIn,!0));let r=this._listeningShadow;r&&(this._listeningShadow=null,r.removeEventListener("focusin",this._onOutsideFocusIn,!0))}_detachResizeListener(){let e=this._listeningWin;e&&(this._listeningWin=null,e.removeEventListener("resize",this._onWindowResize))}_syncGlobalListeners(){if(!this._connected){this._detachPinnedDocListeners(),this._detachResizeListener(),this._escape.sync(this._hoverPinnedByTouch,this._onPinnedEscape);return}let e=this._resolveDocument(),r=this._host.shadowRoot;this._hoverPinnedByTouch&&e?(this._listeningDoc!==e||this._listeningShadow!==r)&&(this._detachPinnedDocListeners(),e.addEventListener("pointerdown",this._onOutsidePointerDown,!0),e.addEventListener("focusin",this._onOutsideFocusIn,!0),this._listeningDoc=e,r&&(r.addEventListener("focusin",this._onOutsideFocusIn,!0),this._listeningShadow=r)):this._detachPinnedDocListeners(),this._escape.sync(this._hoverPinnedByTouch,this._onPinnedEscape);let i=this._hoverIdx!==null?this._resolveWindow(e):null;i?this._listeningWin!==i&&(this._detachResizeListener(),i.addEventListener("resize",this._onWindowResize,{passive:!0}),this._listeningWin=i):this._detachResizeListener()}};var or=36e5,Si=6e4;function Fn(t,e,r,i,o,n,s,a){return JSON.stringify([t,e,r,i,o,n.map(l=>[l.key,l.entityId]),s,a])}function Dn(t,e,r,i,o,n,s,a){let l=new Date(i).toISOString(),d=new Date(o).toISOString();if(ce(r)){let m=[...new Set(n.map(y=>y.entityId))],f=r==="30d"||r==="365d",g=f?"day":"hour",_=f?at:Re,v={type:"recorder/statistics_during_period",start_time:l,end_time:d,statistic_ids:m,period:g,types:["mean","min","max","state"]};return a&&(v.units=a),{wsMsg:v,parse:y=>{let p={};for(let{key:x,entityId:k}of n)V(p,x,Kr(y,k,_));return{map:p,statusBands:[]}}}}let c=e==="airflow"?s?.intensive??[]:[],u=e==="airflow"?s?.frost_protection_active??[]:[],h=[...new Set([...n.map(m=>m.entityId),...c,...u])];return{wsMsg:{type:"history/history_during_period",start_time:l,end_time:d,entity_ids:h,include_start_time_state:!0,minimal_response:!0,no_attributes:!0,significant_changes_only:!1},parse:m=>{let f={},g={};for(let{key:v,entityId:y}of n){let p=Or(m,y,i);V(g,v,p),V(f,v,Vt(p,We))}let _=[];if(e==="airflow"){let v=c.flatMap(x=>qt(m,x,i,o)),y=u.flatMap(x=>qt(m,x,i,o)),p=[...Zt($(g,"supply_air_flow"),$(g,"extract_air_flow"),i,o)];if(t.scope==="house")for(let x of _e(t))!x.entities.supply_air_flow||!x.entities.extract_air_flow||p.push(...Zt($(g,`room_supply_${x.key}`),$(g,`room_extract_${x.key}`),i,o));_.push(...Xe("intensive",v),...Xe("frost",y),...Xe("cross_vent",p))}return{map:f,statusBands:_}}}}var Ct=class{constructor(e,r){this._seriesMap={};this._statusBands=[];this._recorderUnavailable=!1;this._seriesError=null;this._seriesMetric="airflow";this._seriesHumidityMode="rh";this._seriesHouseAirflowMode="total";this._seriesRange="24h";this._seriesTargetKey="";this._fetchedSeriesKey="";this._inFlightSeriesKey="";this._seriesSeq=0;this._lastDisplayUnitContext="";this._lastDisplayUnitSig="";this._host=e,this._cb=r;let i=Date.now();this._windowEndMs=i,this._windowStartMs=i-lt[this._seriesRange]*or,this._seriesWindowEndMs=this._windowEndMs,this._seriesWindowStartMs=this._windowStartMs,this._connected=typeof e.isConnected=="boolean"?e.isConnected:!0,this._poll=new $r(e),e.addController(this)}get seriesMap(){return this._seriesMap}get statusBands(){return this._statusBands}get windowStartMs(){return this._windowStartMs}get windowEndMs(){return this._windowEndMs}get seriesWindowStartMs(){return this._seriesWindowStartMs}get seriesWindowEndMs(){return this._seriesWindowEndMs}get loadingSeries(){return this._inFlightSeriesKey!==""}get recorderUnavailable(){return this._recorderUnavailable}get seriesError(){return this._seriesError}get seriesMetric(){return this._seriesMetric}get seriesHumidityMode(){return this._seriesHumidityMode}get seriesHouseAirflowMode(){return this._seriesHouseAirflowMode}get seriesRange(){return this._seriesRange}get seriesTargetKey(){return this._seriesTargetKey}_resolvedNowMs(){let e=this._cb.serverNowMs();return Number.isFinite(e)?e:Date.now()}_resolveDisplayUnitInfo(e,r,i,o,n,s){let a=Ee(e,i,o.states,n,o.config?.unit_system?.temperature,s),l=ce(r)?Gr(e,i,o.states,n,s):void 0;return{statUnits:l,signature:l?`${a}\0${JSON.stringify(l)}`:a}}_commitSeriesState(e){this._fetchedSeriesKey=e.seriesKey,this._inFlightSeriesKey="",this._seriesMetric=e.metric,this._seriesHumidityMode=e.humidityMode,this._seriesHouseAirflowMode=e.houseAirflowMode,this._seriesRange=e.range,this._seriesTargetKey=e.targetKey,this._windowStartMs=e.startMs,this._windowEndMs=e.endMs,this._seriesWindowStartMs=e.startMs,this._seriesWindowEndMs=e.endMs,this._seriesMap=e.seriesMap,this._statusBands=e.statusBands,this._recorderUnavailable=e.recorderUnavailable,this._seriesError=e.seriesError,this._cb.onSeriesChanged()}hostConnected(){if(this._connected=!0,this._poll.ensure(()=>{this._cb.getMeta()?.found&&!this.loadingSeries&&this.fetchSeries(!0)},Nr,{pauseWhenHidden:!0,onVisible:()=>{!this._cb.getMeta()?.found||this.loadingSeries||this._resolvedNowMs()-this._seriesWindowEndMs>=Si&&this.fetchSeries(!0)}}),this._cb.getMeta()?.found&&!this.loadingSeries){let e=this._fetchedSeriesKey!==""&&this._resolvedNowMs()-this._seriesWindowEndMs>=Si;this.fetchSeries(e||this._seriesError!==null)}}hostDisconnected(){this._connected=!1,this._seriesSeq+=1,this._inFlightSeriesKey="",this._windowStartMs=this._seriesWindowStartMs,this._windowEndMs=this._seriesWindowEndMs,this._poll.stop()}reset(e){this._seriesSeq+=1,this._seriesMap={},this._statusBands=[],this._fetchedSeriesKey="",this._inFlightSeriesKey="",this._lastDisplayUnitContext="",this._lastDisplayUnitSig="",e?.clearTargetKey&&(this._seriesTargetKey=""),this._windowStartMs=this._seriesWindowStartMs,this._windowEndMs=this._seriesWindowEndMs,this._recorderUnavailable=!1,this._seriesError=null,this._cb.onSeriesChanged(),this._host.requestUpdate()}clearForRetry(){this._seriesSeq+=1,this._seriesError=null,this._recorderUnavailable=!1,this._fetchedSeriesKey="",this._inFlightSeriesKey="",this._windowStartMs=this._seriesWindowStartMs,this._windowEndMs=this._seriesWindowEndMs,this._host.requestUpdate()}syncDisplayUnit(e){if(!this._connected)return;let r=this._cb.getMeta();if(!r?.found)return;let i=this._cb.getMetric(),o=this._cb.getRange(),n=this._cb.getEffectiveHumidityMode(r),s=this._cb.getEffectiveHouseAirflowMode?.(r)??"total",a=`${i}|${n}|${s}|${o}`,{signature:l}=this._resolveDisplayUnitInfo(i,o,r,e,n,s),d=this._lastDisplayUnitContext===a&&l!==this._lastDisplayUnitSig;this._lastDisplayUnitContext=a,this._lastDisplayUnitSig=l,d&&this.fetchSeries(!1)}async fetchSeries(e){if(!this._connected)return;let r=this._cb.getHass(),i=this._cb.getMeta();if(!r||typeof r.callWS!="function"||!i?.found)return;let o=this._cb.getMetric(),n=this._cb.getRange(),s=this._cb.getEffectiveHumidityMode(i),a=this._cb.getEffectiveHouseAirflowMode?.(i)??"total",l=zt(o,i,s,a),d=o==="airflow"&&!ce(n)?[...i.status_entities?.intensive??[],...i.status_entities?.frost_protection_active??[]]:[],c=i.unit_key??"",u=`${i.scope}|${c}`,{statUnits:h,signature:m}=this._resolveDisplayUnitInfo(o,n,i,r,s,a);this._lastDisplayUnitContext=`${o}|${s}|${a}|${n}`,this._lastDisplayUnitSig=m;let f=Fn(i.scope,c,o,s,n,l,d,m);if(l.length===0){if(!e&&f===this._fetchedSeriesKey&&!this.loadingSeries){this._seriesHouseAirflowMode=a;return}let k=this._resolvedNowMs(),w=k-lt[n]*or;this._seriesSeq+=1,this._commitSeriesState({seriesKey:f,metric:o,humidityMode:s,houseAirflowMode:a,range:n,targetKey:u,startMs:w,endMs:k,seriesMap:{},statusBands:[],recorderUnavailable:!1,seriesError:null}),this._host.requestUpdate();return}if(!e&&f===this._fetchedSeriesKey){if(this._seriesHouseAirflowMode=a,this._inFlightSeriesKey===f)return;this._inFlightSeriesKey!==""&&(this._seriesSeq+=1,this._inFlightSeriesKey="",this._windowStartMs=this._seriesWindowStartMs,this._windowEndMs=this._seriesWindowEndMs,this._host.requestUpdate());return}if(!e&&f===this._inFlightSeriesKey)return;(this._seriesError!==null||this._recorderUnavailable)&&(this._fetchedSeriesKey=""),this._inFlightSeriesKey=f;let g=++this._seriesSeq;this._recorderUnavailable=!1,this._seriesError=null;let _=this._resolvedNowMs(),v=_-lt[n]*or;this._windowStartMs=v,this._windowEndMs=_,this._cb.onBeforeFetch(),this._host.requestUpdate();let y=Dn(i,o,n,v,_,l,i.status_entities,h),p;try{let k=await r.callWS(y.wsMsg);if(g!==this._seriesSeq)return;let w=y.parse(k);p={ok:!0,map:w.map,statusBands:w.statusBands}}catch(k){if(g!==this._seriesSeq)return;p={ok:!1,err:k}}let x={seriesKey:f,metric:o,humidityMode:s,houseAirflowMode:a,range:n,targetKey:u,startMs:v,endMs:_};if(p.ok)this._commitSeriesState({...x,seriesMap:p.map,statusBands:p.statusBands,recorderUnavailable:!1,seriesError:null});else{let k=ti(p.err);this._commitSeriesState({...x,seriesMap:{},statusBands:[],recorderUnavailable:k,seriesError:k?null:it(p.err,void 0,this._cb.getLang())})}this._host.requestUpdate()}};var Ti=fr`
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
    /* WCAG 2.1 SC 1.4.11 >= 3.0:1 boundary border for interactive controls & scrub overlays. */
    --mc-control-border: var(--mv-control-border);
    /* WCAG AA multi-room comparison palette (>= 3.5:1 in Light & Dark, distinct hues) */
    --mc-room-0: var(--mc-color-supply);
    --mc-room-1: var(--mc-color-extract);
    --mc-room-2: var(--mc-color-recovery);
    --mc-room-3: var(--mc-color-co2);
    --mc-room-4: var(--mc-color-voc);
    --mc-room-5: var(--mc-color-outdoor);
    --mc-room-6: var(--mv-error-accent);
    --mc-room-7: var(--mc-color-exhaust);
    --mc-plot-height: 168px;
    --mc-control-height: 36px;
    --mc-tab-max-width: 180px;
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
    min-width: 0;
    max-width: 100%;
  }

  .mc-unit-select {
    min-height: var(--mc-control-height);
    height: var(--mc-control-height);
    padding-inline: 10px 32px;
    font-size: var(--mv-font-s);
    max-width: min(210px, 100%);
  }

  .mc-unit-pills .mv-seg-btn {
    min-width: 64px;
    padding-inline: 10px;
    max-width: 132px;
  }

  .mc-unit-pill-text {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    text-box: normal;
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
    gap: 6px;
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
    padding: 8px 10px;
    border-radius: var(--mv-radius-m);
    border: none;
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    line-height: 1.25;
    cursor: pointer;
    text-align: start;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard);
  }

  /* Declared before .is-active at equal specificity so hovering active tabs keeps their semantic accent. */
  .mc-tab:hover:where(:not(:disabled)) {
    background: var(--mv-surface-tonal-hover);
  }

  .mc-tab:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .mc-tab.is-active {
    background: color-mix(
      in srgb,
      var(--mc-accent, var(--mv-primary-accent, #0277bd)) 15%,
      var(--mv-surface-card)
    );
    box-shadow: inset 0 0 0 1.5px var(--mc-accent, var(--mv-primary-accent, #0277bd));
  }

  .mc-tab.is-active:hover:where(:not(:disabled)) {
    background: color-mix(
      in srgb,
      var(--mc-accent, var(--mv-primary-accent, #0277bd)) 20%,
      var(--mv-surface-card)
    );
  }

  .mc-tab-label {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    max-width: 100%;
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    line-height: 1.25;
  }

  .mc-tab.is-active .mc-tab-label {
    color: var(--primary-text-color, #212121);
  }

  .mc-tab-label ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    --mdc-icon-size: 14px;
    line-height: 1;
    flex-shrink: 0;
  }

  .mc-tab.is-active .mc-tab-label ha-icon {
    color: var(--mc-accent, var(--mv-primary-accent, #0277bd));
  }

  .mc-tab-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mc-tab-val {
    font-size: var(--mv-font-m);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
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
    min-height: 36px;
  }

  .mc-meta-summary {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 3px;
    min-width: 0;
    min-height: 24px;
    flex: 1 1 170px;
  }

  .mc-single-live {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    font-size: var(--mv-font-l);
    font-weight: 700;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
    line-height: 1.25;
    --mdc-icon-size: 16px;
  }

  .mc-single-live ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 16px;
    height: 16px;
    line-height: 1;
    color: var(--mc-accent, var(--mv-primary-accent, #0277bd));
    flex-shrink: 0;
  }

  .mc-summary-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 6px;
    min-width: 0;
    min-height: 24px;
    overflow: visible;
  }

  .mc-room-count-wrap {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    flex-shrink: 0;
  }

  .mc-summary-row .mv-chip {
    flex-shrink: 0;
  }

  .mc-span-text {
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    line-height: 1.3;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }

  .mc-span-strong {
    font-weight: 600;
    color: var(--primary-text-color, #212121);
    flex-shrink: 0;
  }

  .mc-span-dot {
    flex-shrink: 0;
  }

  .mc-threshold-text {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
    line-height: 1.3;
  }

  .mc-controls {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    margin-inline-start: auto;
    min-width: 0;
    max-width: 100%;
    flex-shrink: 0;
  }

  .mc-ranges .mv-seg-btn,
  .mc-hum-mode .mv-seg-btn,
  .mc-temp-mode .mv-seg-btn,
  .mc-airflow-mode .mv-seg-btn {
    min-width: 40px;
    padding-inline: 10px;
  }

  /* ── Docked Scrub Readout (Narrow / Mobile — zero-CLS overlay above plot) ─ */
  .mc-scrub-dock {
    box-sizing: border-box;
    position: absolute;
    inset-block-end: calc(100% + 4px);
    inset-inline: 0;
    z-index: 12;
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 8px 10px;
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-control-border);
    background: var(--mv-surface-card);
    box-shadow: var(--mv-shadow-popover);
    font-size: var(--mv-font-s);
    line-height: 1.35;
    color: var(--primary-text-color, #212121);
    pointer-events: none;
  }

  .mc-scrub-dock.is-pinned {
    pointer-events: auto;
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
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
  }

  .mc-scrub-avg-tag {
    font-size: var(--mv-font-s);
    font-weight: 500;
    color: var(--mv-subtle-muted);
  }

  .mc-scrub-dismiss {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    margin: 0;
    padding: 0;
    border-radius: 50%;
    border: none;
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color, #212121);
    --mdc-icon-size: 15px;
    cursor: pointer;
    flex-shrink: 0;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mc-scrub-dismiss ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    line-height: 1;
  }

  .mc-scrub-dismiss:hover:not(:disabled) {
    background: var(--mv-surface-tonal-hover);
  }

  .mc-scrub-dismiss:disabled {
    opacity: 0.55;
    cursor: not-allowed;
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
    min-width: 0;
    max-width: 100%;
    white-space: nowrap;
  }

  .mc-scrub-dock-item > span:not(.mc-tt-dot):not(.mc-tt-val) {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  /* ── SVG Plot Stage (Zero-CLS) ──────────────────────────────────────────── */
  .mc-plot-area {
    position: relative;
    min-height: calc(var(--mc-plot-height) + 46px);
  }

  .mc-chart-stage.is-stale .mc-chart-shell {
    opacity: 0.48;
    pointer-events: none;
  }

  .mc-chart-shell {
    display: grid;
    grid-template-columns: max-content minmax(0, 1fr);
    grid-template-rows: 16px var(--mc-plot-height) 24px;
    column-gap: 8px;
    row-gap: 3px;
    align-items: stretch;
    transition: opacity var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .mc-y-unit {
    grid-column: 1;
    grid-row: 1;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    text-align: end;
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    line-height: 1;
    user-select: none;
  }

  .mc-y-axis {
    grid-column: 1;
    grid-row: 2;
    position: relative;
    height: var(--mc-plot-height);
    min-width: 40px;
    user-select: none;
  }

  .mc-y-sizer {
    display: block;
    height: 0;
    overflow: hidden;
    visibility: hidden;
    font-size: var(--mv-font-s);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .mc-y-tick {
    position: absolute;
    inset-inline-end: 0;
    transform: translateY(-50%);
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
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

  /* Borderless floating plot stage: horizontal gridlines sit directly on the card surface. */
  .mc-plot-svg {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: var(--mv-radius-s);
    background: transparent;
    box-sizing: border-box;
  }

  .mc-midnight-lbl {
    position: absolute;
    top: 4px;
    transform: translateX(-50%);
    padding: 2px 7px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-tonal);
    font-size: var(--mv-font-s);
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
    background: color-mix(in srgb, var(--mv-surface-card, #fff) 90%, transparent);
    border: 1px solid var(--mc-color-threshold);
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.15;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    pointer-events: none;
    z-index: 2;
  }

  .mc-threshold-badge.is-inactive {
    border-style: dashed;
    border-color: var(--mc-control-border);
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
    margin-block-start: 3px;
    font-size: var(--mv-font-s);
    line-height: 1.25;
    color: var(--mv-subtle-muted);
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
    border: 1.5px solid var(--mv-surface-card, #fff);
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--primary-text-color, #212121) 20%, transparent);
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
    border: 2px solid var(--mv-surface-card, #fff);
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--primary-text-color, #212121) 25%, transparent);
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
    min-width: min(156px, calc(100% - 16px));
    max-width: min(236px, calc(100% - 16px));
    padding: 8px 10px;
    border-radius: var(--mv-radius-m);
    background: var(--mv-surface-card);
    border: 1px solid var(--mv-control-border);
    box-shadow: var(--mv-shadow-popover);
    font-size: var(--mv-font-s);
    line-height: 1.35;
    color: var(--primary-text-color, #212121);
    pointer-events: none;
  }

  .mc-tt-time {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    color: var(--mv-subtle-muted);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    padding-block-end: 3px;
    border-block-end: 1px solid var(--mv-divider);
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
    color: var(--mv-subtle-muted);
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
    color: var(--primary-text-color, #212121);
    white-space: nowrap;
    flex-shrink: 0;
  }

  .mc-tt-meta {
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    padding-block-start: 2px;
    border-block-start: 1px solid var(--mv-divider);
    overflow-wrap: anywhere;
  }

  /* ── Interactive Legend (Material 3 tonal chips, no cramped top divider) ── */
  .mc-legend {
    box-sizing: border-box;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 8px;
    min-height: 28px;
    margin-block-start: 12px;
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
    line-height: 1.3;
  }

  /* Passive legend notes (thresholds, shaded ΔT / min-max bands) stay calm and non-interactive. */
  .mc-leg-item {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 26px;
    padding: 2px 4px;
    max-width: 100%;
    font-weight: 500;
    color: var(--mv-subtle-muted);
    cursor: default;
  }

  button.mc-leg-btn {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
    min-height: 28px;
    margin: 0;
    padding: 4px 10px;
    border-radius: var(--mv-radius-pill);
    border: none;
    background: var(--mv-surface-tonal);
    box-shadow: inset 0 0 0 1px
      color-mix(in srgb, var(--mc-leg-color, var(--mv-primary-accent)) 38%, var(--mv-divider));
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-s);
    font-weight: 500;
    line-height: 1.25;
    cursor: pointer;
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  button.mc-leg-btn > span:not(.mc-leg-val) {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  button.mc-leg-btn:hover:not(:disabled) {
    background: var(--mv-surface-tonal-hover);
    box-shadow: inset 0 0 0 1px
      color-mix(in srgb, var(--mc-leg-color, var(--mv-primary-accent)) 62%, var(--mv-border-strong));
    color: var(--primary-text-color, #212121);
  }

  button.mc-leg-btn:disabled {
    cursor: default;
  }

  /* Hidden series recede off the tonal chip while preserving >= 4.5:1 WCAG AA contrast on card surface. */
  button.mc-leg-btn.is-hidden {
    background: transparent;
    box-shadow: inset 0 0 0 1px var(--mv-divider);
    color: var(--mv-subtle-muted);
    text-decoration: line-through;
  }

  button.mc-leg-btn.is-hidden .mc-swatch-line {
    opacity: 0.4;
  }

  .mc-leg-val {
    font-weight: 600;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    flex-shrink: 0;
  }

  button.mc-leg-btn.is-hidden .mc-leg-val {
    color: var(--mv-subtle-muted);
  }

  button.mc-leg-btn.is-hidden:hover:not(:disabled) {
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color, #212121);
  }

  button.mc-leg-btn.is-hidden:hover:not(:disabled) .mc-leg-val {
    color: var(--primary-text-color, #212121);
  }

  .mc-swatch-line {
    display: block;
    width: 22px;
    height: 6px;
    flex-shrink: 0;
    overflow: visible;
  }

  .mc-swatch-area {
    box-sizing: border-box;
    width: 12px;
    height: 10px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--mv-recovery-color, #10b981) 22%, transparent);
    border: 1px solid var(--mc-color-recovery);
    flex-shrink: 0;
  }

  .mc-swatch-area.is-cooling {
    background: color-mix(in srgb, var(--mv-supply-color, #0288d1) 22%, transparent);
    border-color: var(--mc-color-supply);
  }

  .mc-swatch-minmax {
    box-sizing: border-box;
    width: 12px;
    height: 10px;
    border-radius: 3px;
    background: color-mix(
      in srgb,
      var(--mc-minmax-color, var(--mc-accent, var(--mc-color-supply))) 22%,
      transparent
    );
    border: 1px solid var(--mc-minmax-color, var(--mc-accent, var(--mc-color-supply)));
    flex-shrink: 0;
  }

  .mc-status-band {
    pointer-events: none;
    shape-rendering: crispEdges;
  }

  .mc-swatch-status {
    box-sizing: border-box;
    width: 14px;
    height: 5px;
    border-radius: 2px;
    flex-shrink: 0;
  }

  .mc-swatch-status.is-intensive {
    background: var(--mv-intensive-accent, #e64a19);
  }

  .mc-swatch-status.is-frost {
    background: var(--mv-supply-accent, #0288d1);
  }

  .mc-swatch-status.is-cross-vent {
    background: var(--mv-outdoor-accent, #26a69a);
  }

  .mc-din-badge {
    position: absolute;
    inset-inline-end: 6px;
    transform: translateY(-50%);
    padding: 1px 5px;
    border-radius: 4px;
    background: color-mix(in srgb, var(--card-background-color, #fff) 92%, transparent);
    border: 1px solid var(--mv-warn-accent);
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.15;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    pointer-events: none;
    z-index: 2;
  }

  .mc-din-badge.is-fl {
    border-color: var(--mv-warn-accent);
  }

  .mc-din-badge.is-nl {
    border-color: var(--mv-recovery-accent);
  }

  .mc-empty-plot {
    min-height: calc(var(--mc-plot-height) + 46px);
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    border-radius: var(--mv-radius-m);
    background: var(--mv-surface-tonal);
    color: var(--mv-subtle-muted);
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal, 1.45);
    text-align: center;
    box-sizing: border-box;
    gap: 8px;
  }

  .mc-empty-plot ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    --mdc-icon-size: 18px;
    line-height: 1;
    flex-shrink: 0;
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
    min-height: calc(var(--mc-plot-height) + 93px);
  }

  .mc-skel-plot {
    height: calc(var(--mc-plot-height) + 46px);
  }

  .mc-skel-legend {
    height: 24px;
    width: 65%;
  }

  @container (min-width: 680px) {
    .mv-skeleton,
    .mc-chart-stage,
    .mc-empty-plot,
    .mc-skel-stage {
      --mc-plot-height: 216px;
    }
  }

  /* Cap tab widths on medium & desktop cards so 2–5 metric tabs stay compact and evenly proportioned. */
  @container (min-width: 521px) {
    .mc-tabs[data-count="2"] {
      grid-template-columns: repeat(2, minmax(0, var(--mc-tab-max-width)));
    }
    .mc-tabs[data-count="3"] {
      grid-template-columns: repeat(3, minmax(0, var(--mc-tab-max-width)));
    }
    .mc-tabs[data-count="4"] {
      grid-template-columns: repeat(4, minmax(0, var(--mc-tab-max-width)));
    }
    .mc-tabs[data-count="5"] {
      grid-template-columns: repeat(5, minmax(0, var(--mc-tab-max-width)));
    }
    .mc-tabs[data-count="6"] {
      grid-template-columns: repeat(6, minmax(0, var(--mc-tab-max-width)));
    }
    .mc-tabs[data-count="7"] {
      grid-template-columns: repeat(7, minmax(0, var(--mc-tab-max-width)));
    }
    .mc-skel-tabs {
      grid-template-columns: repeat(3, minmax(0, var(--mc-tab-max-width)));
    }
  }

  /* Balanced multi-row tab grids across every intermediate width (zero orphan holes for 4–7 tabs). */
  @container (max-width: 679px) {
    .mc-tabs[data-count="7"] {
      grid-template-columns: repeat(12, minmax(0, 1fr));
    }
    .mc-tabs[data-count="7"] > .mc-tab:nth-child(-n + 4) {
      grid-column: span 3;
    }
    .mc-tabs[data-count="7"] > .mc-tab:nth-child(n + 5) {
      grid-column: span 4;
    }
  }

  @container (max-width: 580px) {
    .mc-tabs[data-count="6"] {
      grid-template-columns: repeat(3, minmax(0, 1fr));
    }
    .mc-controls {
      width: 100%;
      justify-content: flex-end;
      margin-inline-start: 0;
    }
    .mc-unit-select {
      max-width: 100%;
    }
  }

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
    .mc-tabs[data-count="4"] {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @container (max-width: 480px) {
    .mc-meta-summary {
      justify-content: flex-start;
    }
    .mc-summary-row {
      min-height: 46px;
      align-content: flex-start;
    }
  }

  @container (max-width: 420px) {
    .mc-ranges .mv-seg-btn {
      min-width: 30px;
      padding-inline: 6px;
    }
  }

  @container (max-width: 1120px) {
    .mc-legend.is-dense-legend {
      min-height: 67px;
      align-content: flex-start;
    }
  }

  @container (max-width: 680px) {
    .mc-legend.is-multi-series {
      min-height: 67px;
      align-content: flex-start;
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
    .mc-tabs[data-count="5"] > .mc-tab:nth-child(n),
    .mc-tabs[data-count="7"] > .mc-tab:nth-child(n) {
      grid-column: auto;
    }
    .mc-tabs[data-count="5"] > .mc-tab:last-child,
    .mc-tabs[data-count="7"] > .mc-tab:last-child {
      grid-column: 1 / -1;
    }
  }

  @media (forced-colors: active) {
    .mc-tab,
    .mc-scrub-dismiss,
    button.mc-leg-btn {
      border: 1px solid ButtonBorder;
    }

    .mc-tab.is-active {
      forced-color-adjust: none;
      background: Highlight;
      color: HighlightText;
      border-color: Highlight;
      box-shadow: none;
    }

    .mc-tab.is-active .mc-tab-label,
    .mc-tab.is-active .mc-tab-label ha-icon,
    .mc-tab.is-active .mc-tab-val {
      color: HighlightText;
    }

    button.mc-leg-btn.is-hidden {
      border-style: dashed;
      border-color: GrayText;
    }

    .mc-scrub-dock,
    .mc-tooltip,
    .mc-midnight-lbl,
    .mc-threshold-badge,
    .mc-din-badge,
    .mc-swatch-status,
    .mc-empty-plot {
      border: 1px solid CanvasText;
    }

    .mc-unit-offline-dot {
      border: 1px solid CanvasText;
      background: CanvasText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mc-tab,
    .mc-scrub-dismiss,
    .mc-chart-shell,
    button.mc-leg-btn {
      transition: none;
    }
  }
`;var Pi=["6h","24h","7d","30d","365d"],Ln=new Set(["airflow","temp","co2","voc","humidity","hrv","thermal"]),Nn=new Set(Pi),Bn=0;function On(t){return typeof t=="string"&&Ln.has(t)}function Kn(t){return typeof t=="string"&&Nn.has(t)}function Un(t){return t==="summary"||t==="rooms"}function Wn(t){return t==="total"||t==="rooms"}function Vn(t){if(!("detail"in t))return null;let e=t.detail;if(!e||typeof e!="object")return null;let r=e,i=typeof r.unitKey=="string"?r.unitKey.trim():"";return i?{unitKey:i,scroll:r.scroll!==!1}:null}var ki=class extends Rr{constructor(){super({subscribeType:Pt.subscribeClimateHistoryMeta,fallbackType:Pt.climateHistoryMeta,initialConfig:{}});this._listeningWin=null;this._lastWatchKey="";this._lastLang=null;this._metricChosenByUser=!1;this._hiddenSeriesInitialized=!1;this._cachedMetaRef=null;this._cachedWatchEntityIds=[];this._plotCache=null;this._onExternalSelectUnit=r=>{if(this._config.show_unit_selector!==!0)return;let i=Vn(r);if(!(!i||!(this._widget.data?.available_units??[]).some(n=>n.key===i.unitKey))&&(this._selectTarget(i.unitKey),i.scroll&&typeof this.scrollIntoView=="function")){let n=this._listeningWin??this._resolveWindow(),s=typeof n?.matchMedia=="function"&&n.matchMedia("(prefers-reduced-motion: reduce)").matches;this.scrollIntoView({behavior:s?"auto":"smooth",block:"nearest"})}};this._svgUid=++Bn,this._metric="airflow",this._humidityMode="rh",this._houseTempMode="summary",this._houseAirflowMode="total",this._range="24h",this._selectedTarget=null,this._switchingTarget=!1,this._hiddenSeries=[],this._liveTick=0,this._isNarrowPlot=!1,this._isWideHeader=!1,this._scrub=new wt(this,()=>this._isNarrowPlot),this._series=new Ct(this,{getHass:()=>this._widget.hass,getMeta:()=>this._widget.data,getMetric:()=>this._metric,getRange:()=>this._range,getEffectiveHumidityMode:r=>this._effectiveHumidityMode(r),getEffectiveHouseAirflowMode:r=>this._effectiveHouseAirflowMode(r),getLang:()=>this._lang(),serverNowMs:()=>this._widget.serverNowMs(),onBeforeFetch:()=>this._scrub.clear(!1),onSeriesChanged:()=>{this._plotCache=null}}),new Hr(this,r=>{this._isNarrowPlot=r<480,this._isWideHeader=r>=680})}static{this._meta=pr("meltem-climate-chart-card")}static{this.styles=[br,Mr,xr,wr,Cr,gr,vr,Ti]}static{this.properties={_metric:{state:!0},_humidityMode:{state:!0},_houseTempMode:{state:!0},_houseAirflowMode:{state:!0},_range:{state:!0},_selectedTarget:{state:!0},_switchingTarget:{state:!0},_hiddenSeries:{state:!0},_liveTick:{state:!0},_isNarrowPlot:{state:!0},_isWideHeader:{state:!0}}}_resolveWindow(){return this.ownerDocument?.defaultView??(typeof window<"u"?window:null)}_detachExternalSelectListener(){let r=this._listeningWin;r&&(this._listeningWin=null,r.removeEventListener(Ht,this._onExternalSelectUnit))}_metaTargetValue(r){return r?.found?r.scope==="house"?se:r.unit_key?.trim()??"":""}_isTargetConfigChange(r,i){return i.show_unit_selector!==!0&&this._selectedTarget!==null||r.scope!==i.scope||r.unit!==i.unit||r.entity!==i.entity}connectedCallback(){super.connectedCallback();let r=this._resolveWindow();r&&this._listeningWin!==r&&(this._detachExternalSelectListener(),r.addEventListener(Ht,this._onExternalSelectUnit),this._listeningWin=r),this._selectedTarget!==null&&this._widget.hass&&this._metaTargetValue(this._widget.data)!==this._selectedTarget&&(this._switchingTarget=!0)}disconnectedCallback(){super.disconnectedCallback(),this._detachExternalSelectListener(),this._switchingTarget=!1}_normalizeConfig(r){return{type:It(r.type),scope:r.scope==="room"||r.scope==="house"?r.scope:void 0,unit:Rt(r.unit),entity:Rt(r.entity),default_metric:On(r.default_metric)?r.default_metric:void 0,default_range:Kn(r.default_range)?r.default_range:void 0,default_house_temp_mode:Un(r.default_house_temp_mode)?r.default_house_temp_mode:void 0,default_house_airflow_mode:Wn(r.default_house_airflow_mode)?r.default_house_airflow_mode:void 0,show_header:Ke(r.show_header),show_unit_selector:Ke(r.show_unit_selector),show_profile_badge:Ke(r.show_profile_badge),compact_title:Ke(r.compact_title),language:It(r.language)}}_configResetAction(r,i,o){return this._isTargetConfigChange(r,i)?"clear":super._configResetAction(r,i,o)}_resolveStorage(){try{return this.ownerDocument?.defaultView?.localStorage??globalThis.localStorage??null}catch{return null}}_prefsScope(r=this._config){return r.scope==="house"?"house":r.scope==="room"||r.unit||r.entity?"room":"house"}_saveViewPrefs(r){hi(this._resolveStorage(),this._prefsScope(),r)}_onConfigChanged(r,i,o){let n=this._metric,s=this._range,a=this._houseAirflowMode,l=this._isTargetConfigChange(r,i);if(!o||l){let d=Jt(this._resolveStorage(),this._prefsScope(i));this._metric=d.metric??i.default_metric??"airflow",this._range=d.range??i.default_range??"24h",this._humidityMode=d.humidityMode??"rh",this._houseTempMode=d.houseTempMode??i.default_house_temp_mode??"summary",this._houseAirflowMode=d.houseAirflowMode??i.default_house_airflow_mode??"total",this._metricChosenByUser=!!d.metric,this._hiddenSeriesInitialized=!1,this._hiddenSeries=[]}else{let d=i.default_metric!==r.default_metric,c=i.default_house_temp_mode!==r.default_house_temp_mode,u=i.default_house_airflow_mode!==r.default_house_airflow_mode;c&&(this._houseTempMode=i.default_house_temp_mode??"summary"),u&&(this._houseAirflowMode=i.default_house_airflow_mode??"total"),d&&(this._metric=i.default_metric??"airflow",this._metricChosenByUser=!1),(d||c||u)&&(this._hiddenSeries=Ie(this._metric,this._widget.data,this._effectiveHouseTempMode(this._widget.data)),(c||u)&&(this._plotCache=null,this._scrub.clear())),i.default_range!==r.default_range&&(this._range=i.default_range??"24h")}if(l)this._scrub.clear(),this._selectedTarget=null,this._switchingTarget=!1,this._plotCache=null,this._series.reset({clearTargetKey:!0});else if(this._widget.data?.found){let d=be(this._widget.data);d.length>0&&!d.includes(this._metric)&&(this._metric=d[0],this._hiddenSeries=Ie(this._metric,this._widget.data,this._effectiveHouseTempMode(this._widget.data))),(this._metric!==n||this._range!==s||this._metric==="airflow"&&this._houseAirflowMode!==a)&&(this._plotCache=null,this._scrub.clear(),this._series.fetchSeries(!1))}this._syncEffectiveLang()}_syncEffectiveLang(){let r=this._lang(),i=this._lastLang!==null&&r!==this._lastLang;return this._lastLang=r,i&&(this._plotCache=null),i}_onHassChanged(r,i){if(!i){this._lastWatchKey="",this._lastLang=null,this._switchingTarget=!1,this._plotCache=null,this._scrub.clear(!1),this._series.loadingSeries&&this._series.clearForRetry();return}let o=this._syncEffectiveLang(),n=this._watchKey();n!==this._lastWatchKey?(this._lastWatchKey=n,this._liveTick+=1,this._series.syncDisplayUnit(i)):o&&this.requestUpdate()}_wsParams(){let r=super._wsParams();return this._selectedTarget===se?(r.scope="house",r):this._selectedTarget?(r.scope="room",r.unit=this._selectedTarget,r):(this._config.scope&&(r.scope=this._config.scope),this._config.unit&&(r.unit=this._config.unit),this._config.entity&&(r.entity_id=this._config.entity),r)}_effectiveHumidityMode(r){return Te(r)&&(this._humidityMode==="abs"||!Ge(r))?"abs":"rh"}_effectiveHouseTempMode(r){return dt(r)?this._houseTempMode:"summary"}_effectiveHouseAirflowMode(r){return ct(r)?this._houseAirflowMode:"total"}_watchEntityIds(){let r=this._widget.data??null;if(r!==this._cachedMetaRef){this._cachedMetaRef=r;let i=new Set,o=[],n=s=>{if(s)for(let a of Object.keys(s).sort()){let l=s[a];l&&!i.has(l)&&(i.add(l),o.push(l))}};n(r?.entities);for(let s of r?.compare_units??[])n(s.entities);this._cachedWatchEntityIds=o}return this._cachedWatchEntityIds}_watchKey(){let r=this._widget.hass;if(!r)return"";let i=r.config?.unit_system?.temperature??"",o=r.states,n=this._watchEntityIds();if(!o||n.length===0)return i?`unit:${i}`:"";let s=`unit:${i}`;for(let a=0;a<n.length;a+=1){let l=n[a],d=Object.hasOwn(o,l)?o[l]:void 0,c=d?.attributes?.unit_of_measurement;s+=`|${d?.state??""}@${typeof c=="string"?c:""}`}return s}_onPayload(r){if(this._switchingTarget=!1,this._lastWatchKey=this._watchKey(),this._syncEffectiveLang(),!r.found){this._hiddenSeries=[],this._hiddenSeriesInitialized=!1,this._plotCache=null,this._scrub.clear(!1),this._series.reset({clearTargetKey:!0});return}let i=this._metric,o=this._humidityMode,n=this._houseTempMode,s=this._houseAirflowMode,a=be(r);if(a.length===0){this._hiddenSeries=[],this._hiddenSeriesInitialized=!1,this._plotCache=null,this._scrub.clear(!1),this._series.reset({clearTargetKey:!0});return}a.includes(this._metric)?!this._metricChosenByUser&&this._config.default_metric&&a.includes(this._config.default_metric)&&(this._metric=this._config.default_metric):this._metric=a[0],this._humidityMode==="abs"&&!Te(r)&&(this._humidityMode="rh"),this._houseTempMode==="rooms"&&!dt(r)&&(this._houseTempMode="summary"),this._houseAirflowMode==="rooms"&&!ct(r)&&(this._houseAirflowMode="total");let l=this._effectiveHouseTempMode(r),d=this._effectiveHouseAirflowMode(r);if(!this._hiddenSeriesInitialized||this._metric!==i||this._humidityMode!==o||this._houseTempMode!==n||this._houseAirflowMode!==s)this._hiddenSeries=Ie(this._metric,r,l),this._hiddenSeriesInitialized=!0,this._plotCache=null,this._scrub.clear(!1);else if(this._hiddenSeries.length>0){let c=this._effectiveHumidityMode(r),u=new Set(Y(this._metric,r,c,l,d).map(f=>f.key)),h=this._hiddenSeries.filter(f=>u.has(f)),m=h.length<u.size?h:[];m.length!==this._hiddenSeries.length&&(this._hiddenSeries=m,this._plotCache=null,this._scrub.clear(!1))}this._series.fetchSeries(!1)}_selectMetric(r){this._metric!==r&&(this._metric=r,this._metricChosenByUser=!0,this._saveViewPrefs({metric:r}),this._hiddenSeries=Ie(r,this._widget.data,this._effectiveHouseTempMode(this._widget.data)),this._plotCache=null,this._scrub.clear(),this._series.fetchSeries(!1))}_selectHumidityMode(r){this._humidityMode!==r&&(this._humidityMode=r,this._saveViewPrefs({humidityMode:r}),this._hiddenSeries=[],this._plotCache=null,this._scrub.clear(),this._series.fetchSeries(!1))}_selectHouseTempMode(r){this._houseTempMode!==r&&(this._houseTempMode=r,this._saveViewPrefs({houseTempMode:r}),this._hiddenSeries=Ie(this._metric,this._widget.data,r),this._plotCache=null,this._scrub.clear())}_selectHouseAirflowMode(r){this._houseAirflowMode!==r&&(this._houseAirflowMode=r,this._saveViewPrefs({houseAirflowMode:r}),this._hiddenSeries=[],this._plotCache=null,this._scrub.clear(),this._series.fetchSeries(!1))}_selectRange(r){this._range!==r&&(this._range=r,this._saveViewPrefs({range:r}),this._scrub.clear(),this._series.fetchSeries(!1))}_toggleSeriesVisibility(r,i){if(r==="din_fl"||r==="din_nl"){this._hiddenSeries=this._hiddenSeries.includes(r)?this._hiddenSeries.filter(n=>n!==r):[...this._hiddenSeries,r],this._plotCache=null;return}if(i.length<=1||!i.some(n=>n.key===r))return;let o=new Set(Ze(i,this._hiddenSeries).map(n=>n.key));if(!o.has(r))this._hiddenSeries=this._hiddenSeries.filter(n=>n!==r);else{if(o.size<=1)return;let n=new Set(i.map(s=>s.key));this._hiddenSeries=[...this._hiddenSeries.filter(s=>(n.has(s)||s==="din_fl"||s==="din_nl")&&s!==r),r]}this._plotCache=null,this._scrub.clear()}_handleTabKeydown(r,i,o){Tr(r,i,o,n=>{n!==o&&(this._selectMetric(n),Pr(this,`#mc-tab-${n}`))},{dirElement:this})}_selectTarget(r){let i=r.trim();if(!i)return;let o=this._selectedTarget??this._metaTargetValue(this._widget.data);i===o&&!this._widget.error||(this._scrub.clear(),this._selectedTarget=i,this._switchingTarget=!!(this._widget.hass&&this.isConnected),this._houseTempMode=this._config.default_house_temp_mode??"summary",this._houseAirflowMode=this._config.default_house_airflow_mode??"total",this._hiddenSeriesInitialized=!1,this._hiddenSeries=[],this._plotCache=null,this._series.reset({clearTargetKey:!0}),this._widget.resetForConfig(!1,!0))}_onMetaRetryClick(){this._series.clearForRetry(),this._widget.retry()}_onSeriesRetryClick(){this._series.clearForRetry(),!this._widget.data||this._widget.error?this._widget.retry():this._series.fetchSeries(!0)}_renderLoadingSkeleton(r){let i=this._config.scope==="house";return b`
      <ha-card class="is-chrome-state">
        <div
          class="mv-skeleton"
          role="status"
          aria-busy="true"
          aria-label=${r.common("loading")}
        >
          <div class="mv-skel-box" style="width:48%"></div>
          ${i?M:b`
                  <div class="mc-skel-tabs">
                    <div class="mv-skel-box mc-skel-tab"></div>
                    <div class="mv-skel-box mc-skel-tab"></div>
                    <div class="mv-skel-box mc-skel-tab"></div>
                  </div>
                `}
          <div class="mv-skel-box mc-skel-plot"></div>
        </div>
      </ha-card>
    `}_renderRecoveryToolbar(r,i){return b`
      <div class="mc-toolbar">
        <div class="mc-controls">
          ${xt({meta:r,selectedTarget:this._selectedTarget,isWideHeader:this._isWideHeader,text:i,onSelectTarget:o=>this._selectTarget(o)})}
        </div>
      </div>
    `}_renderMetricTabs(r){let{availMetrics:i,selectedMetric:o,meta:n,states:s,fallbackTempUnit:a,effHumMode:l,text:d}=r;return b`
      <div
        class="mc-tabs"
        data-count=${i.length}
        role="tablist"
        aria-label=${d.t("metric_tabs_aria")}
      >
        ${i.map(c=>{let u=c===o,h=er({metric:c,meta:n,states:s,fallbackTempUnit:a,humidityMode:l,text:d});return b`
            <button
              id=${`mc-tab-${c}`}
              type="button"
              role="tab"
              aria-selected=${u?"true":"false"}
              aria-controls="mc-tabpanel"
              tabindex=${u?"0":"-1"}
              class="mc-tab ${u?"is-active":""}"
              style="--mc-accent:${Ve[c]}"
              @click=${()=>this._selectMetric(c)}
              @keydown=${m=>this._handleTabKeydown(m,i,c)}
            >
              <span class="mc-tab-label">
                <ha-icon icon=${Kt[c]} aria-hidden="true"></ha-icon>
                <span class="mc-tab-name">${d.metricTabLabel(c,n)}</span>
              </span>
              <span class="mc-tab-val ${h.text==="\u2014"?"is-muted":""}">
                ${h.srText?b`
                        <span aria-hidden="true"><bdi dir="ltr">${h.text}</bdi></span>
                        <span class="mv-sr-only">${h.srText}</span>
                      `:b`<bdi dir="ltr">${h.text}</bdi>`}
              </span>
            </button>
          `})}
      </div>
    `}_renderToolbar(r){let{meta:i,states:o,fallbackTempUnit:n,selectedMetric:s,renderMetric:a,effHumMode:l,renderHumidityMode:d,effTempMode:c,effAirflowMode:u,renderHouseAirflowMode:h,selectedSeries:m,geom:f,displayUnit:g,seriesMatches:_,hasTabs:v,showToolbarSelector:y,text:p}=r,k=Ze(m,this._hiddenSeries)[0],w=k&&ht(k,i)?.trim()||void 0,T=w?p.t("open_history_series",{series:p.seriesLabel(k)}):"",E=_t(s,i,l),L=s==="humidity"&&Te(i)&&Ge(i),C=s==="temp"&&dt(i),S=s==="airflow"&&ct(i),P=v?null:er({metric:s,meta:i,states:o,fallbackTempUnit:n,humidityMode:l,text:p});return b`
      <div class="mc-toolbar">
        <div class="mc-meta-summary">
          ${P?b`
                  <span
                    class="mc-single-live"
                    style="--mc-accent:${Ve[s]}"
                  >
                    <ha-icon icon=${Kt[s]} aria-hidden="true"></ha-icon>
                    ${P.srText?b`
                            <span aria-hidden="true"><bdi dir="ltr">${P.text}</bdi></span>
                            <span class="mv-sr-only">${P.srText}</span>
                          `:b`<bdi dir="ltr">${P.text}</bdi>`}
                    ${s==="airflow"?rr({meta:i,states:o,displayUnit:g,text:p}):M}
                  </span>
                `:M}
          ${E!==null&&Number.isFinite(E)&&!f.hasPoints?b`
                  <span class="mc-threshold-text">
                    <span>
                      ${p.t(s==="co2"?"threshold_co2":"threshold_humidity",{value:U(E,0,p.lang)})}
                    </span>
                  </span>
                `:M}
          ${_i({meta:i,states:o,metric:a,seriesRange:this._series.seriesRange,geom:f,seriesMatches:_,renderHumidityMode:d,renderHouseAirflowMode:h,displayUnit:g,text:p})}
        </div>

        <div class="mc-controls">
          ${y?xt({meta:i,selectedTarget:this._selectedTarget,isWideHeader:this._isWideHeader,text:p,onSelectTarget:H=>this._selectTarget(H)}):M}
          ${S?b`
                  <div
                    class="mv-segmented mc-airflow-mode"
                    role="group"
                    aria-label=${p.t("airflow_mode_aria")}
                  >
                    <button
                      type="button"
                      class="mv-seg-btn ${u==="total"?"is-active":""}"
                      aria-pressed=${u==="total"?"true":"false"}
                      @click=${()=>this._selectHouseAirflowMode("total")}
                    >
                      <span>${p.t("airflow_mode_total")}</span>
                    </button>
                    <button
                      type="button"
                      class="mv-seg-btn ${u==="rooms"?"is-active":""}"
                      aria-pressed=${u==="rooms"?"true":"false"}
                      @click=${()=>this._selectHouseAirflowMode("rooms")}
                    >
                      <span>${p.t("airflow_mode_rooms")}</span>
                    </button>
                  </div>
                `:M}
          ${C?b`
                  <div
                    class="mv-segmented mc-temp-mode"
                    role="group"
                    aria-label=${p.t("temp_mode_aria")}
                  >
                    <button
                      type="button"
                      class="mv-seg-btn ${c==="summary"?"is-active":""}"
                      aria-pressed=${c==="summary"?"true":"false"}
                      @click=${()=>this._selectHouseTempMode("summary")}
                    >
                      <span>${p.t("temp_mode_summary")}</span>
                    </button>
                    <button
                      type="button"
                      class="mv-seg-btn ${c==="rooms"?"is-active":""}"
                      aria-pressed=${c==="rooms"?"true":"false"}
                      @click=${()=>this._selectHouseTempMode("rooms")}
                    >
                      <span>${p.t("temp_mode_rooms")}</span>
                    </button>
                  </div>
                `:M}
          ${L?b`
                  <div
                    class="mv-segmented mc-hum-mode"
                    role="group"
                    aria-label=${p.t("humidity_mode_aria")}
                  >
                    <button
                      type="button"
                      class="mv-seg-btn ${l==="rh"?"is-active":""}"
                      aria-pressed=${l==="rh"?"true":"false"}
                      @click=${()=>this._selectHumidityMode("rh")}
                    >
                      <span>${p.t("humidity_mode_rh")}</span>
                    </button>
                    <button
                      type="button"
                      class="mv-seg-btn ${l==="abs"?"is-active":""}"
                      aria-pressed=${l==="abs"?"true":"false"}
                      @click=${()=>this._selectHumidityMode("abs")}
                    >
                      <span>${p.t("humidity_mode_abs")}</span>
                    </button>
                  </div>
                `:M}
          <div
            class="mv-segmented mc-ranges"
            role="group"
            aria-label=${p.t("range_group_aria")}
          >
            ${Pi.map(H=>b`
                <button
                  type="button"
                  class="mv-seg-btn ${this._range===H?"is-active":""}"
                  aria-pressed=${this._range===H?"true":"false"}
                  @click=${()=>this._selectRange(H)}
                >
                  <span>${p.t(`range_${H}`)}</span>
                </button>
              `)}
          </div>
          ${w?b`
                  <button
                    type="button"
                    class="mv-icon-btn"
                    aria-label=${T}
                    title=${T}
                    @click=${()=>kr(this,w)}
                  >
                    <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                  </button>
                `:M}
        </div>
      </div>
    `}_renderNotFoundState(r,i,o){let n=r&&this._config.show_unit_selector===!0&&r.available_units.length>=2?r:null;return b`
      <ha-card class="is-chrome-state">
        ${n?tr({meta:n,config:this._config,selectedTarget:this._selectedTarget,isWideHeader:this._isWideHeader,text:o,onSelectTarget:s=>this._selectTarget(s)}):M}
        <div class="mv-stack">
          ${n&&this._config.show_header===!1?this._renderRecoveryToolbar(n,o):M}
          ${ot(i,o.common("retry"),()=>this._onMetaRetryClick())}
          ${Et(o.common("unit_not_found"),"mdi:chart-areaspline")}
        </div>
      </ha-card>
    `}_renderNoMetricsState(r){let{meta:i,err:o,headerTpl:n,showToolbarSelector:s,text:a}=r;return b`
      <ha-card class="is-chrome-state">
        ${n}
        <div class="mv-stack">
          ${s?this._renderRecoveryToolbar(i,a):M}
          ${ot(o,a.common("retry"),()=>this._onMetaRetryClick())}
          ${Et(a.t("no_metrics"),"mdi:chart-line-variant")}
        </div>
      </ha-card>
    `}_renderOfflineAlert(r,i){let o=r.gateway_connected===!1,n=r.available&&!o,s=!r.available&&r.initializing===!0&&!o,a=!n&&this._config.show_header===!1;return b`
      <div
        class="mv-alert-stack ${a?"":"is-empty"}"
        role="status"
        aria-live="polite"
      >
        ${a?Ir({severity:s?"info":"warning",icon:s?"mdi:progress-clock":"mdi:lan-disconnect",title:i.t(o?"alert_gateway_offline":s?"alert_initializing":r.scope==="house"?"alert_house_unavailable":"alert_unit_unavailable")}):M}
      </div>
    `}_renderChartPanel(r){let{meta:i,states:o,fallbackTempUnit:n,availMetrics:s,selectedMetric:a,effHumMode:l,effTempMode:d,effAirflowMode:c,showToolbarSelector:u,err:h,text:m}=r,f=`${i.scope}|${i.unit_key??""}`,g=this._series.seriesTargetKey===f&&Object.values(this._series.seriesMap).some(P=>P.length>0),_=this._series.loadingSeries&&g&&s.includes(this._series.seriesMetric),v=_?this._series.seriesMetric:a,y=_?this._series.seriesHumidityMode:l,p=_?this._series.seriesHouseAirflowMode:c,x=Y(a,i,l,d,c),k=v===a&&y===l&&p===c?x:Y(v,i,y,d,p),w=Ee(v,i,o,y,n,p),T=vi({prevCache:this._plotCache,meta:i,states:o,renderMetric:v,renderHumidityMode:y,renderHouseAirflowMode:p,seriesMap:this._series.seriesMap,statusBands:this._series.statusBands,seriesMetric:this._series.seriesMetric,seriesHumidityMode:this._series.seriesHumidityMode,seriesHouseAirflowMode:this._series.seriesHouseAirflowMode,seriesRange:this._series.seriesRange,seriesTargetKey:this._series.seriesTargetKey,seriesWindowStartMs:this._series.seriesWindowStartMs,seriesWindowEndMs:this._series.seriesWindowEndMs,windowEndMs:this._series.windowEndMs,serverNowMs:this._widget.serverNowMs(),liveTick:this._liveTick,activeSeries:k,hiddenSeries:this._hiddenSeries,lang:m.lang,displayUnit:w});this._plotCache=T;let E=this._series.seriesMetric===a&&this._series.seriesHumidityMode===l&&this._series.seriesHouseAirflowMode===c&&this._series.seriesRange===this._range&&this._series.seriesTargetKey===f,L=this._switchingTarget&&!h,C=(this._series.loadingSeries||L)&&!E,S=s.length>1;return b`
      ${this._renderToolbar({meta:i,states:o,fallbackTempUnit:n,selectedMetric:a,renderMetric:v,effHumMode:l,renderHumidityMode:y,effTempMode:d,effAirflowMode:c,renderHouseAirflowMode:p,selectedSeries:x,geom:T,displayUnit:w,seriesMatches:E||_,hasTabs:S,showToolbarSelector:u,text:m})}

      ${xi({svgUid:this._svgUid,meta:i,states:o,renderMetric:v,renderHumidityMode:y,renderHouseAirflowMode:p,seriesRange:this._series.seriesRange,activeSeries:k,hiddenSeries:this._hiddenSeries,geom:T,displayUnit:w,isNarrowPlot:this._isNarrowPlot,isStale:C,isLoading:this._series.loadingSeries,switchingTarget:this._switchingTarget,hasMetaError:!!h,recorderUnavailable:this._series.recorderUnavailable,seriesError:this._series.seriesError,scrub:this._scrub,text:m,onRetrySeries:()=>this._onSeriesRetryClick(),onToggleSeries:P=>{v!==a||y!==l||p!==c||this._toggleSeriesVisibility(P,k)}})}
    `}render(){this._liveTick;let r=this._widget.data,i=this._widget.loading,o=this._widget.error,n=fi(this._lang()),s=this._widget.hass?.states,a=this._widget.hass?.config?.unit_system?.temperature;if(i&&!r)return this._renderLoadingSkeleton(n);if(o&&!r)return b`
        <ha-card class="is-chrome-state">
          ${nt(o,n.common("retry"),()=>this._onMetaRetryClick())}
        </ha-card>
      `;if(!r?.found)return this._renderNotFoundState(r??null,o,n);let l=be(r),d=tr({meta:r,config:this._config,selectedTarget:this._selectedTarget,isWideHeader:this._isWideHeader,text:n,onSelectTarget:v=>this._selectTarget(v)}),c=this._config.show_header===!1&&this._config.show_unit_selector===!0&&r.available_units.length>=2;if(l.length===0)return this._renderNoMetricsState({meta:r,err:o,headerTpl:d,showToolbarSelector:c,text:n});let u=l.includes(this._metric)?this._metric:l[0],h=this._effectiveHumidityMode(r),m=this._effectiveHouseTempMode(r),f=this._effectiveHouseAirflowMode(r),g=l.length>1,_=this._renderChartPanel({meta:r,states:s,fallbackTempUnit:a,availMetrics:l,selectedMetric:u,effHumMode:h,effTempMode:m,effAirflowMode:f,showToolbarSelector:c,err:o,text:n});return b`
      <ha-card>
        ${d}
        <div class="mv-stack">
          ${ot(o,n.common("retry"),()=>this._onMetaRetryClick())}
          ${this._renderOfflineAlert(r,n)}

          ${g?this._renderMetricTabs({availMetrics:l,selectedMetric:u,meta:r,states:s,fallbackTempUnit:a,effHumMode:h,text:n}):M}

          ${g?b`
                  <div
                    id="mc-tabpanel"
                    class="mc-tabpanel"
                    role="tabpanel"
                    aria-labelledby=${`mc-tab-${u}`}
                  >
                    ${_}
                  </div>
                `:_}
        </div>
      </ha-card>
    `}};export{ki as MeltemClimateChartCard};
