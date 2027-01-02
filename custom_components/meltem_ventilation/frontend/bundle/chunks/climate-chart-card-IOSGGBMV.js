// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import"./chunk-BXOSHFAV.js";import{b as Yr,e as qr,j as rr,k as st,l as Jr}from"./chunk-FXKLJPTE.js";import{Aa as ei,C as zr,H as Qt,L as Gr,Q as er,aa as tr,b as Dr,c as M,ca as Xr,d as V,f as w,ha as jr,i as Nr,j as Lr,oa as Zr,p as ot,s as Br,sa as Ct,t as Or,va as St,w as Kr,wa as ir,x as Ur,y as Wr,z as Vr,za as Qr}from"./chunk-W6QFGIZO.js";import{d as Fr}from"./chunk-Y2RHQXOF.js";import{B as Er,C as wt,F as Zt,G as Jt,e as $,f as X,j as z,k as xt,n as $r,q as Ir,r as Xt,s as jt,v as Ar,w as qt,z as ce}from"./chunk-25MXKWEI.js";var nr={en:{title:"Ventilation & climate history",title_room_short:"History",title_house:"Whole-house airflow history",title_house_compare:"Room climate comparison",scope_house:"Whole house",unit_selector_aria:"Select unit or whole house",unit_offline_suffix:"offline",metric_tabs_aria:"Chart metrics",range_group_aria:"Time range",humidity_mode_aria:"Humidity unit",humidity_mode_rh:"% RH",humidity_mode_abs:"g/m\xB3",temp_mode_aria:"Temperature view",temp_mode_summary:"Summary",temp_mode_rooms:"Rooms",airflow_mode_aria:"Airflow view",airflow_mode_total:"Total",airflow_mode_rooms:"Rooms",plot_roledescription:"interactive chart",tab_temp:"Temps",tab_thermal:"Heat",range_6h:"6h",range_24h:"24h",range_7d:"7d",range_30d:"30d",range_365d:"1y",series_balance:"Balance",series_room_temp:"Room (extract)",series_house_room_avg:"Room avg",series_house_supply_avg:"Supply avg",series_house_room_range:"Room range",series_house_exhaust_avg:"Exhaust avg",series_house_exhaust_range:"Exhaust range",series_voc_supply:"Supply VOC",series_voc_extract:"Room VOC",series_humidity_room:"Room RH",series_humidity_supply:"Supply RH",series_abs_humidity_room:"Room moisture",series_abs_humidity_supply:"Supply moisture",series_hrv:"HRV efficiency",series_minmax:"Hourly min\u2013max",series_minmax_daily:"Daily min\u2013max",tooltip_avg_hourly:"Hourly avg",tooltip_avg_daily:"Daily avg",tooltip_minmax:"Min\u2013max: {min} \u2013 {max}",tooltip_room_range_named:"{min} ({min_room}) \u2013 {max} ({max_room})",tooltip_spread:"Spread: {delta}",tooltip_dehum_delta:"Supply vs. room: {delta}",threshold_co2:"CO\u2082 start ({value} ppm)",threshold_humidity:"Humidity start ({value}%)",threshold_tooltip_co2:"Configured CO\u2082 starting point where automatic CO\u2082 control begins ramping airflow.",threshold_tooltip_co2_inactive:"Configured CO\u2082 starting point ({value} ppm). CO\u2082 sensor control is currently not active.",threshold_tooltip_co2_aria:"Info about CO\u2082 starting point",threshold_tooltip_humidity:"Configured humidity starting point where automatic humidity control begins ramping airflow.",threshold_tooltip_humidity_inactive:"Configured humidity starting point ({value}%). Humidity sensor control is currently not active.",threshold_tooltip_humidity_aria:"Info about humidity starting point",temp_gain_tooltip:"Shaded region between outdoor and supply temperature shows the temperature gain from the heat exchanger.",temp_cooling_tooltip:"Shaded region between outdoor and supply temperature shows pre-cooling by the heat exchanger.",temp_gain_tooltip_aria:"Info about temperature gain",temp_cooling_tooltip_aria:"Info about pre-cooling",window_span:"{range} range: {min} \u2013 {max}",summary_avg:"Avg {value}",summary_temp_gain:"Avg \u0394T {delta}",summary_temp_cooling:"Avg cooling {delta}",summary_room_span:"Room {min} \u2013 {max}",summary_exhaust_span:"Exhaust {min} \u2013 {max}",summary_outdoor_span:"Outdoor {min} \u2013 {max}",summary_peak:"Peak {value} ({time})",din_ref_fl:"FL {value}",din_ref_nl:"NL {value}",din_ref_fl_aria:"DIN 1946-6 moisture protection target ({value})",din_ref_nl_aria:"DIN 1946-6 nominal ventilation target ({value})",status_band_intensive:"Intensive",status_band_frost:"Frost protection",status_band_cross_vent:"Cross-vent / 1-way",status_band_tooltip:"Status: {states}",no_temp_sensor_hint:"Without room temperature sensor: {units}",no_temp_sensor_tooltip_aria:"Units without room temperature sensor",no_exhaust_sensor_hint:"Without exhaust air temperature sensor: {units}",no_exhaust_sensor_tooltip_aria:"Units without exhaust temperature sensor",series_toggle_aria:"Toggle {series} series",scrub_dismiss:"Close inspection readout",open_history_series:"Open Home Assistant history: {series}",no_data:"No recorded history data for this time range yet.",no_metrics:"No enabled history sensors found for this selection.",recorder_unavailable:"The Home Assistant Recorder is not available \u2014 history charts require the Recorder integration.",live_paused:"Live paused",alert_gateway_offline:"Meltem gateway is disconnected \u2014 live readings are paused.",alert_initializing:"Reading initial data after restart\u2026",alert_unit_unavailable:"Unit is currently unavailable \u2014 live readings are paused.",alert_house_unavailable:"All units are currently unavailable \u2014 live readings are paused.",aria_plot:"{target} \u2014 {metric} history over {range}. Use left and right arrow keys to inspect values.",aria_plot_with_bounds:"{target} \u2014 {metric} history over {range}, ranging from {min} to {max}. Use left and right arrow keys to inspect values.",metric_exhaust_temp:"Exhaust",focus_band_label:"Room range ({count} rooms)",focus_mean_label:"House mean",focus_toggle_band:"Band + focus",focus_toggle_all:"All ({count})",focus_view_aria:"Multi-room display mode",tooltip_more_rooms:"+{count} more rooms",tooltip_more_rooms_one:"+1 more room"},de:{title:"L\xFCftungs- & Klimaverlauf",title_room_short:"Verlauf",title_house:"Gesamtluftstrom-Verlauf",title_house_compare:"Raumklima-Vergleich",scope_house:"Gesamtes Haus",unit_selector_aria:"Ger\xE4t oder gesamtes Haus ausw\xE4hlen",unit_offline_suffix:"offline",metric_tabs_aria:"Diagramm-Metriken",range_group_aria:"Zeitraum",humidity_mode_aria:"Feuchte-Einheit",humidity_mode_rh:"%\xA0rF",humidity_mode_abs:"g/m\xB3",temp_mode_aria:"Temperaturansicht",temp_mode_summary:"\xDCbersicht",temp_mode_rooms:"R\xE4ume",airflow_mode_aria:"Luftstromansicht",airflow_mode_total:"Gesamt",airflow_mode_rooms:"R\xE4ume",plot_roledescription:"interaktives Diagramm",tab_temp:"Temp.",tab_thermal:"W\xE4rme",range_6h:"6\xA0h",range_24h:"24\xA0h",range_7d:"7\xA0T",range_30d:"30\xA0T",range_365d:"1\xA0J",series_balance:"Bilanz",series_room_temp:"Raum (Abluft)",series_house_room_avg:"Raum-\xD8",series_house_supply_avg:"Zuluft-\xD8",series_house_room_range:"Raumspanne",series_house_exhaust_avg:"Fortluft-\xD8",series_house_exhaust_range:"Fortluftspanne",series_voc_supply:"Zuluft-VOC",series_voc_extract:"Raum-VOC",series_humidity_room:"Raum-rF",series_humidity_supply:"Zuluft-rF",series_abs_humidity_room:"Raumfeuchte",series_abs_humidity_supply:"Zuluftfeuchte",series_hrv:"WRG-Wirkungsgrad",series_minmax:"Min\u2013Max (st\xFCndlich)",series_minmax_daily:"Min\u2013Max (t\xE4glich)",tooltip_avg_hourly:"Stunden-\xD8",tooltip_avg_daily:"Tages-\xD8",tooltip_minmax:"Min\u2013Max: {min} \u2013 {max}",tooltip_room_range_named:"{min} ({min_room}) \u2013 {max} ({max_room})",tooltip_spread:"Spanne: {delta}",tooltip_dehum_delta:"Zuluft zu Raum: {delta}",threshold_co2:"CO\u2082-Startpunkt ({value}\xA0ppm)",threshold_humidity:"Feuchte-Startpunkt ({value}\xA0%)",threshold_tooltip_co2:"Eingestellter CO\u2082-Startpunkt, ab dem die automatische CO\u2082-Regelung den Luftstrom erh\xF6ht.",threshold_tooltip_co2_inactive:"Eingestellter CO\u2082-Startpunkt ({value}\xA0ppm). Die CO\u2082-Sensorregelung ist derzeit nicht aktiv.",threshold_tooltip_co2_aria:"Info zum CO\u2082-Startpunkt",threshold_tooltip_humidity:"Eingestellter Feuchte-Startpunkt, ab dem die automatische Feuchteregelung den Luftstrom erh\xF6ht.",threshold_tooltip_humidity_inactive:"Eingestellter Feuchte-Startpunkt ({value}\xA0%). Die Feuchte-Sensorregelung ist derzeit nicht aktiv.",threshold_tooltip_humidity_aria:"Info zum Feuchte-Startpunkt",temp_gain_tooltip:"Die schattierte Fl\xE4che zwischen Au\xDFen- und Zulufttemperatur zeigt den Temperaturgewinn durch den W\xE4rmetauscher.",temp_cooling_tooltip:"Die schattierte Fl\xE4che zwischen Au\xDFen- und Zulufttemperatur zeigt die Vork\xFChlung durch den W\xE4rmetauscher.",temp_gain_tooltip_aria:"Info zum Temperaturgewinn",temp_cooling_tooltip_aria:"Info zur Vork\xFChlung",window_span:"Bereich {range}: {min} \u2013 {max}",summary_avg:"\xD8\xA0{value}",summary_temp_gain:"\xD8\xA0\u0394T {delta}",summary_temp_cooling:"\xD8\xA0K\xFChlung {delta}",summary_room_span:"Raum {min} \u2013 {max}",summary_exhaust_span:"Fortluft {min} \u2013 {max}",summary_outdoor_span:"Au\xDFen {min} \u2013 {max}",summary_peak:"Spitze {value} ({time})",din_ref_fl:"FL\xA0{value}",din_ref_nl:"NL\xA0{value}",din_ref_fl_aria:"DIN-1946-6-Ziel Feuchteschutz ({value})",din_ref_nl_aria:"DIN-1946-6-Ziel Nennl\xFCftung ({value})",status_band_intensive:"Intensiv",status_band_frost:"Frostschutz",status_band_cross_vent:"Querl\xFCftung / einseitig",status_band_tooltip:"Status: {states}",no_temp_sensor_hint:"Ohne Raumtemperatursensor: {units}",no_temp_sensor_tooltip_aria:"Ger\xE4te ohne Raumtemperatursensor",no_exhaust_sensor_hint:"Ohne Fortlufttemperatursensor: {units}",no_exhaust_sensor_tooltip_aria:"Ger\xE4te ohne Fortluftsensor",series_toggle_aria:"Kurve {series} ein- oder ausblenden",scrub_dismiss:"Wertanzeige schlie\xDFen",open_history_series:"Home-Assistant-Verlauf \xF6ffnen: {series}",no_data:"F\xFCr diesen Zeitraum liegen noch keine Verlaufsdaten vor.",no_metrics:"Keine aktivierten Verlaufssensoren f\xFCr diese Auswahl gefunden.",recorder_unavailable:"Der Home-Assistant-Recorder ist nicht verf\xFCgbar \u2013 Verlaufsdiagramme ben\xF6tigen die Recorder-Integration.",live_paused:"Live pausiert",alert_gateway_offline:"Meltem-Gateway ist getrennt \u2013 aktuelle Messwerte pausieren.",alert_initializing:"Erste Daten werden nach dem Neustart eingelesen\u2026",alert_unit_unavailable:"Das Ger\xE4t ist derzeit nicht verf\xFCgbar \u2013 aktuelle Messwerte pausieren.",alert_house_unavailable:"Alle Ger\xE4te sind derzeit nicht verf\xFCgbar \u2013 aktuelle Messwerte pausieren.",aria_plot:"{target} \u2013 Verlauf f\xFCr {metric} \xFCber {range}. Werte mit den Pfeiltasten links und rechts ablesen.",aria_plot_with_bounds:"{target} \u2013 Verlauf f\xFCr {metric} \xFCber {range}, Bereich von {min} bis {max}. Werte mit den Pfeiltasten links und rechts ablesen.",metric_exhaust_temp:"Fortluft",focus_band_label:"Raumspanne ({count} R\xE4ume)",focus_mean_label:"Haus-\xD8",focus_toggle_band:"Band + Fokus",focus_toggle_all:"Alle ({count})",focus_view_aria:"Darstellungsmodus f\xFCr viele R\xE4ume",tooltip_more_rooms:"+{count} weitere R\xE4ume",tooltip_more_rooms_one:"+1 weiterer Raum"}};var Ce="_multi_room_mean",ni=["airflow","temp","co2","voc","humidity","hrv","thermal"];function ti(t){let e=t.trim().toUpperCase();return e==="\xB0F"||e==="F"||e==="\u2109"}function mn(t){return t.trim().toUpperCase()==="K"}function ri(t){let e=t.trim(),r=e.toUpperCase();return e==="ft\xB3/min"||r==="CFM"||r==="FT\xB3/MIN"||r==="FT3/MIN"}function ii(t){let e=t.trim();return e==="L/s"||e==="l/s"}var hn=[{key:"absolute_humidity_extract_air",labelKey:"series_abs_humidity_room",color:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))"},{key:"absolute_humidity_supply_air",labelKey:"series_abs_humidity_supply",color:"var(--mc-color-outdoor, var(--mv-outdoor-color, #26a69a))",dash:"4 3"}],j={airflow:{id:"airflow",color:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))",icon:"mdi:weather-windy",defaultUnit:()=>"m\xB3/h",stepMode:t=>t==="6h"||t==="24h"?"step-after":"linear",supportsMultiRoomCompare:!1,zeroBaseline:!0,clampHundred:()=>!1,minSpan:()=>0,minTop:t=>ri(t)?25:ii(t)?12:t.trim()==="m\xB3/min"?1:40,emptyYDomain:t=>ri(t)?{min:0,max:60,ticks:[0,15,30,45,60]}:ii(t)?{min:0,max:30,ticks:[0,10,20,30]}:t.trim()==="m\xB3/min"?{min:0,max:2,ticks:[0,.5,1,1.5,2]}:{min:0,max:100,ticks:[0,25,50,75,100]},supportsStatusBands:!0,supportsDinRefs:!0,supportsThreshold:!1,supportsPeakSummary:!1,statsUnitKey:"volume_flow_rate",seriesDefs:[{key:"supply_air_flow",labelKey:"supply",color:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))",strokeWidth:2.6,areaFill:!0},{key:"extract_air_flow",labelKey:"extract",color:"var(--mc-color-extract, var(--mv-extract-color, #f57c00))",dash:"6 6",strokeWidth:2.3}]},temp:{id:"temp",color:"var(--mc-color-extract, var(--mv-extract-color, #f57c00))",icon:"mdi:thermometer",defaultUnit:()=>"\xB0C",stepMode:()=>"linear",supportsMultiRoomCompare:!0,zeroBaseline:!1,clampHundred:()=>!1,minSpan:t=>ti(t)?8:4,emptyYDomain:t=>ti(t)?{min:30,max:80,ticks:[30,40,50,60,70,80]}:mn(t)?{min:270,max:300,ticks:[270,280,290,300]}:{min:0,max:25,ticks:[0,5,10,15,20,25]},supportsStatusBands:!1,supportsDinRefs:!1,supportsThreshold:!1,supportsPeakSummary:!1,statsUnitKey:"temperature",seriesDefs:[{key:"extract_air_temperature",labelKey:"series_room_temp",color:"var(--mc-color-extract, var(--mv-extract-color, #f57c00))"},{key:"supply_air_temperature",labelKey:"supply",color:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))"},{key:"outdoor_air_temperature",labelKey:"outdoor_air",color:"var(--mc-color-outdoor, var(--mv-outdoor-color, #26a69a))"},{key:"exhaust_temperature",labelKey:"exhaust",color:"var(--mc-color-exhaust, var(--mv-exhaust-color, #78909c))",dash:"4 3"}]},co2:{id:"co2",color:"var(--mc-color-co2, var(--mv-co2-color, #8b5cf6))",icon:"mdi:molecule",defaultUnit:()=>"ppm",stepMode:()=>"linear",supportsMultiRoomCompare:!0,zeroBaseline:!1,clampHundred:()=>!1,minSpan:()=>300,emptyYDomain:()=>({min:400,max:1200,ticks:[400,600,800,1e3,1200]}),supportsStatusBands:!1,supportsDinRefs:!1,supportsThreshold:!0,supportsPeakSummary:!0,seriesDefs:[{key:"co2_extract_air",labelKey:"co2",color:"var(--mc-color-co2, var(--mv-co2-color, #8b5cf6))",areaFill:!0}]},voc:{id:"voc",color:"var(--mc-color-voc, var(--mv-voc-color, #db2777))",icon:"mdi:air-purifier",defaultUnit:()=>"ppm",stepMode:()=>"linear",supportsMultiRoomCompare:!0,zeroBaseline:!1,clampHundred:()=>!1,minSpan:()=>200,emptyYDomain:()=>({min:0,max:1e3,ticks:[0,250,500,750,1e3]}),supportsStatusBands:!1,supportsDinRefs:!1,supportsThreshold:!1,supportsPeakSummary:!0,seriesDefs:[{key:"voc_supply_air",labelKey:"series_voc_supply",color:"var(--mc-color-voc, var(--mv-voc-color, #db2777))",areaFill:!0},{key:"voc_extract_air",labelKey:"series_voc_extract",color:"var(--mc-color-co2, var(--mv-co2-color, #8b5cf6))",dash:"4 3"}]},humidity:{id:"humidity",color:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))",icon:"mdi:water-percent",defaultUnit:(t="rh")=>t==="abs"?"g/m\xB3":"%",stepMode:()=>"linear",supportsMultiRoomCompare:!0,zeroBaseline:!1,clampHundred:(t="rh")=>t!=="abs",minSpan:(t,e="rh")=>e==="abs"?3:20,emptyYDomain:(t,e="rh")=>e==="abs"?{min:0,max:16,ticks:[0,4,8,12,16]}:{min:30,max:80,ticks:[30,40,50,60,70,80]},supportsStatusBands:!1,supportsDinRefs:!1,supportsThreshold:!0,supportsPeakSummary:!0,seriesDefs:[{key:"humidity_extract_air",labelKey:"series_humidity_room",color:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))"},{key:"humidity_supply_air",labelKey:"series_humidity_supply",color:"var(--mc-color-outdoor, var(--mv-outdoor-color, #26a69a))",dash:"4 3"}],altSeriesDefs:hn},hrv:{id:"hrv",color:"var(--mc-color-recovery, var(--mv-recovery-color, #10b981))",icon:"mdi:swap-horizontal-circle-outline",defaultUnit:()=>"%",stepMode:()=>"linear",supportsMultiRoomCompare:!0,zeroBaseline:!1,clampHundred:()=>!0,minSpan:()=>20,emptyYDomain:()=>({min:0,max:100,ticks:[0,25,50,75,100]}),supportsStatusBands:!1,supportsDinRefs:!1,supportsThreshold:!1,supportsPeakSummary:!1,seriesDefs:[{key:"heat_recovery_efficiency",labelKey:"series_hrv",color:"var(--mc-color-recovery, var(--mv-recovery-color, #10b981))",areaFill:!0}]},thermal:{id:"thermal",color:"var(--mc-color-recovery, var(--mv-recovery-color, #10b981))",icon:"mdi:fire",defaultUnit:()=>"W",stepMode:()=>"linear",supportsMultiRoomCompare:!1,zeroBaseline:!0,clampHundred:()=>!1,minSpan:()=>0,minTop:t=>t.trim().toLowerCase()==="kw"?.5:50,emptyYDomain:t=>t.trim().toLowerCase()==="kw"?{min:0,max:1,ticks:[0,.25,.5,.75,1]}:{min:0,max:500,ticks:[0,100,200,300,400,500]},supportsStatusBands:!1,supportsDinRefs:!1,supportsThreshold:!1,supportsPeakSummary:!1,statsUnitKey:"power",seriesDefs:[{key:"heat_recovery_power",labelKey:"recovered_heat",color:"var(--mc-color-recovery, var(--mv-recovery-color, #10b981))",areaFill:!0},{key:"heat_loss_power",labelKey:"heat_loss",color:"var(--mc-color-extract, var(--mv-extract-color, #f57c00))",dash:"6 4"}]}};function Ve(t){return j[t]}var $e="house_temp_avg",Se="house_exhaust_avg",Be="house_supply_avg",q="house_outdoor_temp",de=400,me=164,ze=6,ut=90,cr=300*1e3,Xe=1.5*36e5,Rt=36*36e5,je=864e13,oi=400,mi={weekday:"short",day:"numeric"},pn={day:"numeric",month:"short"},fn={month:"short"},_n={month:"short",year:"2-digit"},yn={hour:"2-digit",minute:"2-digit"},gn={weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"},vn={weekday:"short",day:"numeric",month:"short"},bn={day:"numeric",month:"short",year:"numeric"},Mn={weekday:"short",day:"numeric",hour:"2-digit",minute:"2-digit"},xn={hour:"2-digit",minute:"2-digit"},Pt={"6h":6,"24h":24,"7d":168,"30d":720,"365d":24*365},Ke={airflow:j.airflow.color,temp:j.temp.color,co2:j.co2.color,voc:j.voc.color,humidity:j.humidity.color,hrv:j.hrv.color,thermal:j.thermal.color},ur={airflow:j.airflow.icon,temp:j.temp.icon,co2:j.co2.icon,voc:j.voc.icon,humidity:j.humidity.icon,hrv:j.hrv.icon,thermal:j.thermal.icon},re=[{color:"var(--mc-room-0, #0288d1)"},{color:"var(--mc-room-1, #f57c00)"},{color:"var(--mc-room-2, #10b981)"},{color:"var(--mc-room-3, #8b5cf6)"},{color:"var(--mc-room-4, #db2777)",dash:"6 3"},{color:"var(--mc-room-5, #00897b)",dash:"3 3"},{color:"var(--mc-room-6, #dc2626)",dash:"8 3 2 3"},{color:"var(--mc-room-7, #607d8b)",dash:"2 3"}];function dr(t,e){return Ve(t).stepMode(e)}function be(t){return t==="7d"||t==="30d"||t==="365d"}function si(t){if(!Number.isFinite(t))return null;let e=Math.abs(t)<1e12?t*1e3:t;return Math.abs(e)>je?null:e===0?0:e}function ye(t){if(typeof t=="number")return si(t);if(typeof t=="string"){let e=t.trim();if(!e)return null;let r=Number(e);if(Number.isFinite(r))return si(r);let i=Date.parse(e);return Number.isFinite(i)&&Math.abs(i)<=je?i:null}return null}function Ye(t){if(typeof t=="number")return Number.isFinite(t)?t===0?0:t:null;if(typeof t=="string"){let e=t.trim().toLowerCase();if(!e||e==="unknown"||e==="unavailable"||e==="none")return null;let r=Number(e);return Number.isFinite(r)?r===0?0:r:null}return null}function mr(t){t.sort((r,i)=>r.t-i.t);let e=[];for(let r of t)e.length>0&&e[e.length-1].t===r.t?e[e.length-1]=r:e.push(r);return e}function hi(t,e,r,i){if(!t||typeof t!="object"||!Object.hasOwn(t,e))return[];let o=t[e];if(!Array.isArray(o))return[];let n=[];for(let l of o){if(!l||typeof l!="object")continue;let u=l,d=ye(u.lu)??ye(u.lc)??ye(u.last_updated)??ye(u.last_changed);if(d===null)continue;let m=u.s!==void 0?u.s:u.state,h=Ye(m),p=h!==null&&i?i(h):h;n.push({t:d,v:p!==null&&Number.isFinite(p)?p:null})}let s=mr(n);if(typeof r=="number"&&Number.isFinite(r)){let l=null,u=[];for(let d of s)d.t<=r?l=d:u.push(d);l&&(s=[{t:r,v:l.v},...u])}let a=[],c=!1;for(let l of s){if(l.v===null){if(!c&&a.length>0){let u=a[a.length-1];l.t>u.t&&a.push({t:l.t,v:u.v})}c=!0;continue}a.push(a.length>0&&c?{t:l.t,v:l.v,gapBefore:!0}:{t:l.t,v:l.v}),c=!1}if(c&&a.length>0){let l=a.length-1;a[l]={...a[l],gapAfter:!0}}return a}function pi(t,e,r=Xe){if(!t||typeof t!="object"||!Object.hasOwn(t,e))return[];let i=t[e];if(!Array.isArray(i))return[];let o=Number.isFinite(r)&&r>0?r:Xe,n=[];for(let l of i){if(!l||typeof l!="object")continue;let u=l,d=ye(u.start)??ye(u.end);if(d===null)continue;let m=Ye(u.mean)??Ye(u.state);if(m===null){n.push({t:d,pt:null});continue}let h=Ye(u.min),p=Ye(u.max),g=h!==null&&p!==null?{t:d,v:m,min:Math.min(h,m),max:Math.max(p,m)}:{t:d,v:m};n.push({t:d,pt:g})}let s=mr(n),a=[],c=!1;for(let l of s){if(l.pt===null){c=!0;continue}let u=a.length>0?a[a.length-1]:null,d=u!==null&&(c||l.pt.t-u.t>o);a.push(d?{...l.pt,gapBefore:!0}:l.pt),c=!1}if(c&&a.length>0){let l=a.length-1;a[l]={...a[l],gapAfter:!0}}return a}function dt(t){if(t.length===0)return[];let e=[],r=[];for(let i of t)i.gapBefore&&r.length>0?(e.push(r),r=[i]):r.push(i);return e.push(r),e}function at(t,e,r,i){return e?{...t,min:Math.min(t.v,r),max:Math.max(t.v,i)}:t}function ai(t,e){if(t.length<=e*2)return[...t];let r=t[0],i=t[t.length-1],o=t.length-2,n=e-1,s=[r];for(let a=0;a<n;a+=1){let c=1+Math.floor(a*o/n),l=1+Math.floor((a+1)*o/n),u=c,d=c,m=!1,h=Number.POSITIVE_INFINITY,p=Number.NEGATIVE_INFINITY;for(let g=c;g<l;g+=1){let b=t[g];b.v<t[u].v&&(u=g),b.v>t[d].v&&(d=g),b.min!==void 0&&b.max!==void 0&&Number.isFinite(b.min)&&Number.isFinite(b.max)&&(m=!0,b.min<h&&(h=b.min),b.max>p&&(p=b.max))}u===d?s.push(at(t[u],m,h,p)):u<d?s.push(at(t[u],m,h,p),at(t[d],m,h,p)):s.push(at(t[d],m,h,p),at(t[u],m,h,p))}return s.push(i),s}function hr(t,e=ut){if(!Number.isFinite(e))return[...t];let r=Math.floor(e);if(t.length<=r*2||r<2)return[...t];let i=dt(t);if(i.length<=1)return ai(t,r);let o=t.length,n=[];for(let s of i){let a=Math.max(2,Math.round(s.length/o*r));n.push(...ai(s,a))}return n}function fi(t){return t!=="airflow"&&t!=="thermal"}function mt(t){return t?.found?t.scope==="house"?t.compare_units.some(e=>!!e.entities.humidity_extract_air):!!(t.entities.humidity_extract_air||t.entities.humidity_supply_air):!1}function Ue(t){return t?.found?t.scope==="house"?t.compare_units.some(e=>!!e.entities.absolute_humidity_extract_air):!!(t.entities.absolute_humidity_extract_air||t.entities.absolute_humidity_supply_air):!1}function Me(t){return!t?.found||t.scope!=="house"?[]:t.compare_units.filter(e=>!!e.entities.extract_air_temperature)}function Te(t){return!t?.found||t.scope!=="house"?[]:t.compare_units.filter(e=>!!e.entities.exhaust_temperature)}function ie(t){return!t?.found||t.scope!=="house"?!1:Me(t).length===0&&!t.compare_units.some(e=>!!e.entities.supply_air_temperature)&&Te(t).length>0}function ke(t){return!t?.found||t.scope!=="house"?[]:t.compare_units.filter(e=>!!(e.entities.supply_air_flow||e.entities.extract_air_flow))}function Ht(t){return ke(t).length>=2}function $t(t,e,r="total"){return!!(e?.found&&e.scope==="house"&&t==="airflow"&&r==="rooms"&&ke(e).length>0)}function It(t){return Me(t).length>=2||ie(t)&&Te(t).length>=2}function _i(t){if(!t?.found||t.scope!=="house"||t.available_units.length===0)return[];if(ie(t)){let r=new Set(Te(t).map(i=>i.key));return t.available_units.filter(i=>!r.has(i.key))}let e=new Set(Me(t).map(r=>r.key));return t.available_units.filter(r=>!e.has(r.key))}function ne(t,e){return!!(e?.found&&e.scope==="house"&&t==="temp"&&e.compare_units.length>0)}function oe(t,e,r="total"){return $t(t,e,r)?!0:!!(e?.found&&e.scope==="house"&&fi(t)&&e.compare_units.length>0)}function At(t){return!t?.found||t.scope!=="house"?!1:t.compare_units.some(e=>!!(e.entities.extract_air_temperature||e.entities.supply_air_temperature||e.entities.outdoor_air_temperature||e.entities.exhaust_temperature||e.entities.humidity_extract_air||e.entities.absolute_humidity_extract_air||e.entities.co2_extract_air||e.entities.voc_supply_air||e.entities.voc_extract_air||e.entities.heat_recovery_efficiency))}function qe(t,e,r="summary"){if(!ne(t,e)||r!=="rooms")return[];if(!e)return[];let i=e.compare_units.some(n=>!!n.entities.extract_air_temperature)||ie(e),o=e.compare_units.some(n=>!!n.entities.outdoor_air_temperature)||!!e.entities.outdoor_air_temperature;return i&&o?[q]:[]}function Et(t,e){return t.entityId??$(e?.entities,t.key)}function wn(t,e,r){switch(t){case"temp":return"extract_air_temperature";case"co2":return"co2_extract_air";case"voc":return e.voc_supply_air?"voc_supply_air":"voc_extract_air";case"humidity":return r?"absolute_humidity_extract_air":"humidity_extract_air";case"hrv":return"heat_recovery_efficiency"}}function Tt(t,e,r=2){if(e.length>0)return{key:q,labelKey:"outdoor_air",entityId:e.length===1?e[0].entities.outdoor_air_temperature:void 0,color:"var(--mc-color-outdoor, var(--mv-outdoor-color, #26a69a))",dash:"5 4",strokeWidth:r,aggregateKind:"house_outdoor_avg"};let i=t.entities.outdoor_air_temperature?.trim();return i?{key:q,labelKey:"outdoor_air",entityId:i,liveFallback:t.live.outdoor_air_temperature??null,color:"var(--mc-color-outdoor, var(--mv-outdoor-color, #26a69a))",dash:"5 4",strokeWidth:r}:null}function Cn(t,e){let r=t.compare_units,i=r.filter(d=>!!d.entities.extract_air_temperature),o=r.filter(d=>!!d.entities.supply_air_temperature),n=r.filter(d=>!!d.entities.outdoor_air_temperature),s=r.filter(d=>!!d.entities.exhaust_temperature),a=o.length>=2?"series_house_supply_avg":"supply",c=o.length===1?o[0].entities.supply_air_temperature:void 0,l=[];if(i.length===0&&o.length===0&&s.length>0){if(s.length>=2&&e==="summary")l.push({key:Se,labelKey:"series_house_exhaust_avg",color:"var(--mc-color-extract, var(--mv-extract-color, #f57c00))",strokeWidth:2.5,aggregateKind:"house_exhaust_avg"});else for(let m=0;m<s.length;m+=1){let h=s[m],p=re[m%re.length],g=m>=re.length?p.dash?"2 2 6 2":"5 3":p.dash;l.push({key:`room_${h.key}`,labelText:h.name,entityId:h.entities.exhaust_temperature,unitKey:h.key,liveFallback:h.live.exhaust_temperature??null,color:s.length===1?"var(--mc-color-extract, var(--mv-extract-color, #f57c00))":p.color,dash:s.length===1?void 0:g,strokeWidth:2.2})}let d=Tt(t,n,1.9);return d&&l.push(d),l}if(i.length>=2&&e==="summary"){l.push({key:$e,labelKey:"series_house_room_avg",color:"var(--mc-color-extract, var(--mv-extract-color, #f57c00))",strokeWidth:2.5,aggregateKind:"house_room_avg"}),o.length>0&&l.push({key:Be,labelKey:a,entityId:c,color:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))",strokeWidth:2,aggregateKind:"house_supply_avg"});let d=Tt(t,n,2);return d&&l.push(d),l}if(i.length===1){let d=i[0];l.push({key:`room_${d.key}`,labelText:d.name,entityId:d.entities.extract_air_temperature,unitKey:d.key,liveFallback:d.live.extract_air_temperature??null,color:"var(--mc-color-extract, var(--mv-extract-color, #f57c00))",strokeWidth:2.3}),o.length>0&&l.push({key:Be,labelKey:a,entityId:c,color:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))",strokeWidth:2,aggregateKind:"house_supply_avg"});let m=Tt(t,n,2);return m&&l.push(m),l}for(let d=0;d<r.length;d+=1){let m=r[d],h=m.entities.extract_air_temperature;if(!h)continue;let p=re[d%re.length],g=d>=re.length?p.dash?"2 2 6 2":"5 3":p.dash;l.push({key:`room_${m.key}`,labelText:m.name,entityId:h,unitKey:m.key,liveFallback:m.live.extract_air_temperature??null,color:p.color,dash:g,strokeWidth:2.2})}i.length===0&&o.length>0&&l.push({key:Be,labelKey:a,entityId:c,color:"var(--mc-color-supply, var(--mv-supply-color, #0288d1))",strokeWidth:2,aggregateKind:"house_supply_avg"});let u=Tt(t,n,1.9);return u&&l.push(u),l}function Z(t,e,r="rh",i="summary",o="total"){if(!e?.found)return[];if($t(t,e,o))return ke(e).map((c,l)=>{let u=c.entities.supply_air_flow?"supply_air_flow":"extract_air_flow",d=$(c.live,"supply_air_flow"),m=$(c.live,"extract_air_flow"),h=typeof d=="number"&&Number.isFinite(d)&&typeof m=="number"&&Number.isFinite(m)?Math.max(d,m):typeof d=="number"&&Number.isFinite(d)?d:typeof m=="number"&&Number.isFinite(m)?m:null,p=re[l%re.length],g=l>=re.length?p.dash?"2 2 6 2":"5 3":p.dash;return{key:`room_${c.key}`,labelText:c.name,entityId:$(c.entities,u),unitKey:c.key,liveFallback:h,color:p.color,dash:g,strokeWidth:2.2}});let n=t==="humidity"&&r==="abs"&&Ue(e);if(e.scope==="house"&&e.compare_units.length>0&&fi(t)){if(t==="temp")return Cn(e,i);let a=e.compare_units,c=[];for(let l=0;l<a.length;l+=1){let u=a[l],d=wn(t,u.entities,n),m=$(u.entities,d);if(!m)continue;let h=re[l%re.length],p=l>=re.length?h.dash?"2 2 6 2":"5 3":h.dash;c.push({key:`room_${u.key}`,labelText:u.name,entityId:m,unitKey:u.key,liveFallback:$(u.live,d)??null,color:h.color,dash:p,strokeWidth:2.2})}return c}let s=Ve(t);return n&&s.altSeriesDefs?s.altSeriesDefs.filter(a=>!!$(e.entities,a.key)):s.seriesDefs.filter(a=>!!$(e.entities,a.key))}function ht(t,e,r="rh",i="total"){if(!e?.found)return[];if(t==="airflow"&&e.scope==="house"){let n=[];e.entities.supply_air_flow&&n.push({key:"supply_air_flow",entityId:e.entities.supply_air_flow}),e.entities.extract_air_flow&&n.push({key:"extract_air_flow",entityId:e.entities.extract_air_flow});for(let s of ke(e))s.entities.supply_air_flow&&n.push({key:`room_supply_${s.key}`,entityId:s.entities.supply_air_flow}),s.entities.extract_air_flow&&n.push({key:`room_extract_${s.key}`,entityId:s.entities.extract_air_flow});return n}if(ne(t,e)){let n=[],s=ie(e),a=!1;for(let c of e.compare_units)s?c.entities.exhaust_temperature&&n.push({key:`room_${c.key}`,entityId:c.entities.exhaust_temperature}):(c.entities.extract_air_temperature&&n.push({key:`room_${c.key}`,entityId:c.entities.extract_air_temperature}),c.entities.supply_air_temperature&&n.push({key:`supply_${c.key}`,entityId:c.entities.supply_air_temperature})),c.entities.outdoor_air_temperature&&(a=!0,n.push({key:`outdoor_${c.key}`,entityId:c.entities.outdoor_air_temperature}));return!a&&e.entities.outdoor_air_temperature&&n.push({key:q,entityId:e.entities.outdoor_air_temperature}),n}let o=[];for(let n of Z(t,e,r,"summary",i)){let s=Et(n,e);s&&o.push({key:n.key,entityId:s})}return o}function pr(t){return t?.found?t.scope==="house"?ie(t)?!0:!!(t.compare_units.length===0&&t.entities.exhaust_temperature&&!t.entities.extract_air_temperature&&!t.entities.supply_air_temperature&&!t.entities.outdoor_air_temperature):!!(t.entities.exhaust_temperature&&!t.entities.extract_air_temperature&&!t.entities.supply_air_temperature&&!t.entities.outdoor_air_temperature):!1}function Ie(t){return t?.found?ni.filter(e=>Z(e,t,"rh").length>0||e==="humidity"&&Z("humidity",t,"abs").length>0):[]}function Sn(t){return t.includes("temperature")?"temp":t.includes("flow")?"airflow":t.includes("co2")?"co2":t.includes("voc")?"voc":t.includes("humidity")?"humidity":t.includes("power")?"thermal":t.includes("heat_recovery")?"hrv":null}function Tn(t){let e=t.toUpperCase();return e==="\xB0F"||e==="F"||e==="\u2109"}function kn(t){return t.toUpperCase()==="K"}function Rn(t){let e=t.toUpperCase();return t==="ft\xB3/min"||e==="CFM"||e==="FT\xB3/MIN"||e==="FT3/MIN"}function yi(t){return t==="L/s"||t==="l/s"}function li(t,e){let r=e.trim();if(!r)return"";if(t==="temp"){if(Tn(r))return"\xB0F";if(kn(r))return"K";let i=r.toUpperCase();return i==="\xB0C"||i==="C"||i==="\u2103"?"\xB0C":r}if(t==="airflow"){if(Rn(r))return"CFM";if(yi(r))return"L/s";if(r==="m\xB3/min")return"m\xB3/min";let i=r.toUpperCase();return r==="m\xB3/h"||i==="M3/H"||i==="M\xB3/H"?"m\xB3/h":r}if(t==="thermal"){let i=r.toLowerCase();return i==="kw"?"kW":i==="w"?"W":r}return r}function fr(t,e,r,i){if(!Number.isFinite(e)||!r||!i)return e;let o=li(t,r),n=li(t,i);if(!o||!n||o===n)return e;if(t==="temp"){let s=o==="\xB0F"?(e-32)*5/9:o==="K"?e-273.15:e;return qt(s,n)}if(t==="airflow"){let s=o==="CFM"?e/.588577779:o==="L/s"?e*3.6:o==="m\xB3/min"?e*60:e;return kt("airflow",s,n)}if(t==="thermal"){let s=o==="kW"?e*1e3:e;return Xt(s,n)}return e}function gi(t,e,r,i,o="total"){if(!e||!r)return null;if(t==="airflow"&&e.scope==="house"&&o==="rooms")for(let n of ke(e))for(let s of[n.entities.supply_air_flow,n.entities.extract_air_flow]){if(!s)continue;let a=$(r,s)?.attributes?.unit_of_measurement;if(typeof a=="string"&&a.trim())return a.trim()}for(let n of ht(t,e,i,o)){let s=$(r,n.entityId)?.attributes?.unit_of_measurement;if(typeof s=="string"&&s.trim())return s.trim()}return null}function Ze(t,e,r,i="rh",o,n="total",s){let a=gi(t,e,r,i,n);return a||(t==="temp"&&typeof o=="string"&&o.trim()?o.trim():t==="airflow"&&typeof s=="string"&&s.trim()?Ar({config:{unit_system:{temperature:o??void 0,volume:s}}}).airflow:Hi(t,i))}function kt(t,e,r){if(!Number.isFinite(e))return e;let i=r.trim();return t==="temp"?qt(e,i):t==="airflow"?i==="m\xB3/min"?e/60:Ir(e,i):t==="thermal"?Xt(e,i):e}function vi(t,e,r,i="rh",o="total"){let n=gi(t,e,r,i,o);if(!n)return;let s=Ve(t).statsUnitKey;return s?{[s]:n}:void 0}function _r(t,e,r,i,o,n){if(t&&e&&Object.hasOwn(e,t)){let s=e[t]?.state,a=typeof s=="string"?s.trim().toLowerCase():"";if(a==="unavailable"||a==="unknown")return{value:null,unavailable:!0};let c=Ye(s);if(c!==null){let l=e[t]?.attributes?.unit_of_measurement,u=i&&o&&typeof l=="string"&&l.trim()?fr(i,c,l,o):c;return{value:Number.isFinite(u)?u:c,unavailable:!1}}}return typeof r=="number"&&Number.isFinite(r)?{value:i&&o?kt(i,r,o):r,unavailable:!1}:{value:null,unavailable:n}}function Pn(t){switch(t){case"house_room_avg":return"extract_air_temperature";case"house_exhaust_avg":return"exhaust_temperature";case"house_supply_avg":return"supply_air_temperature";case"house_outdoor_avg":return"outdoor_air_temperature"}}function ue(t,e,r,i,o){return _r($(t.entities,e),r,$(t.live,e),i,o,!t.available)}function Ft(t,e,r){let i=ie(t),o=i?Te(t):Me(t),n=i?"exhaust_temperature":"extract_air_temperature",s=0,a=0,c=Number.POSITIVE_INFINITY,l=Number.NEGATIVE_INFINITY;for(let u of o){let d=ue(u,n,e,"temp",r);!d.unavailable&&d.value!==null&&Number.isFinite(d.value)&&(s+=1,a+=d.value,d.value<c&&(c=d.value),d.value>l&&(l=d.value))}return s===0?null:{min:c,max:l,avg:a/s,count:s}}function Ae(t,e,r,i,o){if(t.aggregateKind&&r?.compare_units){let c=Pn(t.aggregateKind),l=0,u=0,d=!1;for(let m of r.compare_units){if(!$(m.entities,c))continue;let h=ue(m,c,e,i,o);h.unavailable?d=!0:h.value!==null&&Number.isFinite(h.value)&&(l+=1,u+=h.value)}return l>0?{value:u/l,unavailable:!1}:{value:null,unavailable:d||r.available===!1}}let n=t.unitKey?r?.compare_units?.find(c=>c.key===t.unitKey):void 0;if(i==="airflow"&&n&&r?.scope==="house"){let c=!!n.entities.supply_air_flow,l=!!n.entities.extract_air_flow;if(c&&l){let u=ue(n,"supply_air_flow",e,"airflow",o),d=ue(n,"extract_air_flow",e,"airflow",o),m=!u.unavailable&&u.value!==null?u.value:null,h=!d.unavailable&&d.value!==null?d.value:null;return m!==null&&h!==null?{value:Math.max(m,h),unavailable:!1}:m!==null?{value:m,unavailable:!1}:h!==null?{value:h,unavailable:!1}:{value:null,unavailable:u.unavailable||d.unavailable||!n.available}}}let s=t.liveFallback!==void 0?t.liveFallback:$(r?.live,t.key),a=n?!n.available:r?.available===!1;return _r(Et(t,r),e,s,i,o,a)}function Je(t,e,r,i){return _r($(r?.entities,t),e,$(r?.live,t),Sn(t),i,r?.available===!1)}function bi(t,e,r="total",i){if(!e?.found||e.scope!=="house"||t!=="airflow"||r!=="total")return[];let o=i?.trim()||"m\xB3/h",n=[],s=e.din_moisture_protection_m3h;typeof s=="number"&&Number.isFinite(s)&&s>0&&n.push({key:"fl",value:kt("airflow",s,o)});let a=e.din_nominal_m3h;return typeof a=="number"&&Number.isFinite(a)&&a>0&&n.push({key:"nl",value:kt("airflow",a,o)}),n}function Dt(t,e,r="rh"){return!e||e.scope==="house"?null:t==="co2"&&typeof e.co2_starting_point=="number"&&Number.isFinite(e.co2_starting_point)?e.co2_starting_point:t==="humidity"&&r==="rh"&&typeof e.humidity_starting_point=="number"&&Number.isFinite(e.humidity_starting_point)?e.humidity_starting_point:null}function Mi(t,e){let r=e?.operation_mode;return r?t==="co2"?r==="co2_control"||r==="automatic":t==="humidity"?r==="humidity_control"||r==="automatic":null:null}var Hn=[1,2,2.5,5,10];function $n(t,e){if(Math.abs(t)<e*1e-6)return 0;let r=Math.max(0,Math.min(8,Math.ceil(-Math.log10(e))+2));return Number(t.toFixed(r))}function In(t,e,r,i,o){let n=Math.floor(t/r+1e-9)*r,s=Math.ceil(e/r-1e-9)*r,a=i?Math.max(0,n):n,c=o?Math.min(100,s):s,l=Math.floor((c-a)/r+1e-9);if(l<1||l>10)return[];let u=[];for(let d=0;d<=l;d+=1){let m=$n(a+d*r,r);(u.length===0||u[u.length-1]!==m)&&u.push(m)}return u}function An(t,e,r,i){let o=Math.max(1e-6,e-t),n=o/5,s=Math.floor(Math.log10(n)),a=new Set;for(let h of[s-1,s,s+1]){let p=10**h;for(let g of Hn){let b=Number((g*p).toPrecision(6));b>0&&Number.isFinite(b)&&a.add(b)}}let c=Array.from(a).sort((h,p)=>h-p),l=null,u=Number.POSITIVE_INFINITY,d=null,m=Number.POSITIVE_INFINITY;for(let h of c){let p=In(t,e,h,r,i),g=p.length-1;if(g<1)continue;let b=Math.abs(g-4);if(b<m&&(m=b,d=p),g<3||g>6)continue;let x=Math.max(1e-6,p[p.length-1]-p[0]),f=(x-o)/x+(g===6?.14:g===3?.08:0);f<u&&(u=f,l=p)}return l??d??[t,e]}function xi(t,e,r=null,i=!0,o,n="rh"){let s=Ve(t),a=xe(e,i),c=r!==null&&Number.isFinite(r),l=o?.trim()||Hi(t,n);if(!a&&!c)return s.emptyYDomain(l,n);let u=a&&c?Math.min(a.min,r):a?a.min:r,d=a&&c?Math.max(a.max,r):a?a.max:r,m=u,h=d;if(s.zeroBaseline){u>=0&&(m=0);let v=s.minTop?.(l)??0;h=Math.max(h,v)}else{let v=s.minSpan(l,n);if(h-m<v){let _=(m+h)/2;m=_-v/2,h=_+v/2}}let p=(h-m)*.06;(!s.zeroBaseline||u<0)&&(m-=p),h+=p;let g=u>=0&&t!=="temp",b=d<=100&&s.clampHundred(n);g&&(m=Math.max(0,m)),b&&(h=Math.min(100,h));let x=An(m,h,g,b);return{min:x[0],max:x[x.length-1],ticks:x}}function xe(t,e=!0){let r=Number.POSITIVE_INFINITY,i=Number.NEGATIVE_INFINITY;for(let o of Object.values(t))for(let n of o)Number.isFinite(n.v)&&(n.v<r&&(r=n.v),n.v>i&&(i=n.v)),e&&(n.min!==void 0&&Number.isFinite(n.min)&&n.min<r&&(r=n.min),n.max!==void 0&&Number.isFinite(n.max)&&n.max>i&&(i=n.max));return!Number.isFinite(r)||!Number.isFinite(i)?null:{min:r,max:i}}function ge(t,e,r=!1,i="linear"){if(t.length===0||!Number.isFinite(e))return null;let o=t[0];if(e<o.t)return r&&!o.gapBefore?o.v:null;if(e===o.t)return o.v;let n=t[t.length-1];if(e>n.t)return r&&!n.gapAfter?n.v:null;if(e===n.t)return n.v;let s=0,a=t.length-1;for(;s+1<a;){let d=s+a>>>1;t[d].t<=e?s=d:a=d}let c=t[s],l=t[a];if(e===c.t)return c.v;if(l.gapBefore)return null;if(i==="step-after")return c.v;let u=(e-c.t)/(l.t-c.t);return c.v+u*(l.v-c.v)}function wi(t,e){if(t.length===0||!Number.isFinite(e))return-1;let r=0,i=t.length-1;for(;r<i;){let o=r+i>>>1;t[o].t<e?r=o+1:i=o}if(r>0){let o=Math.abs(t[r-1].t-e),n=Math.abs(t[r].t-e);if(o<=n)return r-1}return r}function ee(t,e,r,i=de){if(!Number.isFinite(t)||!Number.isFinite(e)||!Number.isFinite(r))return 0;let o=Number.isFinite(i)&&i>0?i:de,n=Math.max(1,r-e);return Math.max(0,Math.min(o,(t-e)/n*o))}function J(t,e,r=me){let i=Number.isFinite(r)&&r>2*ze?r:me;if(!Number.isFinite(t)||!Number.isFinite(e.min)||!Number.isFinite(e.max))return i-ze;let o=Math.max(1e-4,e.max-e.min),n=Math.max(e.min,Math.min(e.max,t)),s=i-2*ze;return i-ze-(n-e.min)/o*s}function Ci(t,e,r,i,o="linear",n=de,s=me){if(t.length===1){let a=ee(t[0].t,e,r,n).toFixed(2),c=J(t[0].v,i,s).toFixed(2);return`M${a},${c} L${a},${c}`}return t.map((a,c)=>{let l=ee(a.t,e,r,n).toFixed(2),u=J(a.v,i,s).toFixed(2);return c===0?`M${l},${u}`:o==="step-after"?`H${l} V${u}`:`L${l},${u}`}).join(" ")}function Si(t,e,r,i,o="linear",n=de,s=me){return t.length===0?"":dt(t).map(a=>Ci(a,e,r,i,o,n,s)).join(" ")}function Ti(t,e,r,i,o="linear",n=de,s=me){if(t.length<2)return"";let a=J(i.min,i,s).toFixed(2),c=[];for(let l of dt(t)){if(l.length<2)continue;let u=Ci(l,e,r,i,o,n,s),d=ee(l[l.length-1].t,e,r,n).toFixed(2),m=ee(l[0].t,e,r,n).toFixed(2);c.push(`${u} L${d},${a} L${m},${a} Z`)}return c.join(" ")}function sr(t){return t.min!==void 0&&t.max!==void 0&&Number.isFinite(t.min)&&Number.isFinite(t.max)}function ci(t,e,r,i,o=de,n=me){let s=[];for(let a=0;a<t.length;a+=1){let c=t[a],l=ee(c.t,e,r,o).toFixed(2),u=J(c.max,i,n).toFixed(2);s.push(`${a===0?"M":"L"}${l},${u}`)}for(let a=t.length-1;a>=0;a-=1){let c=t[a],l=ee(c.t,e,r,o).toFixed(2),u=J(c.min,i,n).toFixed(2);s.push(`L${l},${u}`)}return s.push("Z"),s.join(" ")}function Nt(t,e,r,i,o=de,n=me){let s=[];for(let a of dt(t)){let c=[];for(let l of a)sr(l)?c.push(l):(c.length>=2&&s.push(ci(c,e,r,i,o,n)),c=[]);c.length>=2&&s.push(ci(c,e,r,i,o,n))}return s.join(" ")}function ui(t,e,r,i,o=de,n=me){let s=[];for(let a=0;a<t.length;a+=1){let c=t[a],l=ee(c.t,e,r,o).toFixed(2),u=J(c.sup,i,n).toFixed(2);s.push(`${a===0?"M":"L"}${l},${u}`)}for(let a=t.length-1;a>=0;a-=1){let c=t[a],l=ee(c.t,e,r,o).toFixed(2),u=J(c.out,i,n).toFixed(2);s.push(`L${l},${u}`)}return s.push("Z"),s.join(" ")}function ki(t,e,r,i,o,n=de,s=me){if(t.length<2||e.length===0)return{gainPath:"",coolingPath:"",avgDelta:null,mode:"none"};let a=Math.max(t[0].t,e[0].t),c=Math.min(t[t.length-1].t,e[e.length-1].t);if(e.length>=2&&c<=a)return{gainPath:"",coolingPath:"",avgDelta:null,mode:"none"};let l=e.length>=2,u=new Set;for(let C of t)(!l||C.t>=a&&C.t<=c)&&u.add(C.t);if(l)for(let C of e)C.t>=a&&C.t<=c&&u.add(C.t);let d=Array.from(u).sort((C,F)=>C-F);if(d.length<2)return{gainPath:"",coolingPath:"",avgDelta:null,mode:"none"};let m=!l,h=[],p=[],g=()=>{p.length>=2&&h.push(p),p=[]};for(let C of d){let F=ge(t,C,m),I=ge(e,C,m);if(F===null||I===null){g();continue}if(p.length>0){let T=(p[p.length-1].t+C)/2;(ge(t,T,m)===null||ge(e,T,m)===null)&&g()}p.push({t:C,sup:F,out:I})}g();let b=[],x=[],v=0,_=0;for(let C of h){let F=[C[0]],I=C[0].sup-C[0].out>=0?1:-1,D=(T,k)=>{T.length<2||!T.some(H=>Math.abs(H.sup-H.out)>.2)||(k>=0?b.push(T):x.push(T))};for(let T=1;T<C.length;T+=1){let k=C[T-1],H=C[T],L=k.sup-k.out,A=H.sup-H.out,B=Math.max(0,H.t-k.t);B>0&&(v+=(L+A)/2*B,_+=B);let U=A>=0?1:-1;if(L>0&&A<0||L<0&&A>0){let K=Math.abs(L)/(Math.abs(L)+Math.abs(A)),he=k.t+K*(H.t-k.t),P=k.sup+K*(H.sup-k.sup),G={t:he,sup:P,out:P};F.push(G),D(F,I),F=[G,H],I=U}else L===0&&A!==0?(F.length>1&&U!==I?(D(F,I),F=[k,H]):F.push(H),I=U):F.push(H)}D(F,I)}let f=b.map(C=>ui(C,r,i,o,n,s)).join(" "),y=x.map(C=>ui(C,r,i,o,n,s)).join(" "),R=_>0?Math.round(v/_*10)/10||0:null;return{gainPath:f,coolingPath:y,avgDelta:R,mode:f&&y?"mixed":f?"gain":y?"cooling":"none"}}function Ri(t){if(Er(t)?.toLowerCase()==="unknown_command")return!0;let e=wt(t).toLowerCase();return e.includes("unknown command")||e.includes("unknown_command")||e.includes("recorder is not")||e.includes("recorder not")||e.includes("not configured")||e.includes("not loaded")}function Pi(t){return t.some(e=>Number.isFinite(e)&&Math.abs(Math.round(e*10)-e*10)>1e-4)?2:t.some(e=>Number.isFinite(e)&&Math.abs(Math.round(e)-e)>1e-4)?1:0}function Lt(t){return yi(t)||t==="m\xB3/min"?1:0}function Hi(t,e="rh"){return Ve(t).defaultUnit(e)}function E(t,e,r,i,o="rh"){if(e===null||!Number.isFinite(e))return"\u2014";if(t==="airflow"){let n=i?.trim()||"m\xB3/h";return n==="m\xB3/h"?jt(e):`${z(e,Lt(n),r)}\xA0${n}`}if(t==="temp"){let n=i?.trim()||"\xB0C";return`${z(e,1,r)}\xA0${n}`}if(t==="co2"||t==="voc"){let n=i?.trim()||"ppm";return`${z(e,0,r)}\xA0${n}`}if(t==="thermal"){let n=i?.trim()||"W";return`${z(e,n==="kW"?2:0,r)}\xA0${n}`}if(t==="humidity"&&(o==="abs"||i?.trim()==="g/m\xB3")){let n=i?.trim()||"g/m\xB3";return`${z(e,1,r)}\xA0${n}`}return $r(e,0,r)}function Qe(t,e,r,i,o=!0){let n=E("temp",t,r,i),s=E("temp",e,r,i);if(Math.abs(e-t)<.05||n===s)return o?s:"";let a=s.startsWith("\u2212")?" \u2013 ":"\u2013";return`${z(t,1,r)}${a}${s}`}function Ee(t,e,r,i){if(!Number.isFinite(e))return"\u2014";if(t==="airflow"){let n=i?.trim()||"m\xB3/h";return n==="m\xB3/h"?jt(e,!0):`${xt(e,Lt(n),r)}\xA0${n}`}if(t==="abs_humidity"){let n=i?.trim()||"g/m\xB3";return`${xt(e,1,r)}\xA0${n}`}let o=i?.trim()||"\xB0C";return`${xt(e,1,r)}\xA0${o}`}var lt=new Map,ct=new Map;function Fe(t){if(typeof t!="string")return;let e=t.trim();if(!e)return;let r=lt.get(e);if(r!==void 0)return r?e:void 0;let i=!1;try{new Intl.DateTimeFormat("en-US",{timeZone:e}).format(0),i=!0}catch{i=!1}if(lt.size>=32)for(let o of lt.keys()){lt.delete(o);break}return lt.set(e,i),i?e:void 0}function En(t){let e=ct.get(t);if(!e){if(e=new Intl.DateTimeFormat("en-US",{timeZone:t,year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"}),ct.size>=32)for(let r of ct.keys()){ct.delete(r);break}ct.set(t,e)}return e}function ve(t,e){if(!e){let l=new Date(t);return{year:l.getFullYear(),month:l.getMonth()+1,day:l.getDate(),hour:l.getHours(),minute:l.getMinutes(),second:l.getSeconds()}}let r=En(e).formatToParts(t),i=1970,o=1,n=1,s=0,a=0,c=0;for(let l of r){let u=Number(l.value);Number.isFinite(u)&&(l.type==="year"?i=u:l.type==="month"?o=u:l.type==="day"?n=u:l.type==="hour"?s=u===24?0:u:l.type==="minute"?a=u:l.type==="second"&&(c=u))}return{year:i,month:o,day:n,hour:s,minute:a,second:c}}function $i(t,e,r,i){let o=Date.UTC(t,e-1,r,0,0,0),n=ve(o,i),s=Date.UTC(n.year,n.month-1,n.day,n.hour,n.minute,n.second),a=o-(s-o),c=ve(a,i),l=Date.UTC(c.year,c.month-1,c.day,c.hour,c.minute,c.second);return o-(l-a)}function _e(t,e){return e?{...t,timeZone:e}:t}function ar(t,e,r,i){let o=Fe(i);if(e==="365d"){let n=ve(t,o);return ce(t,_e(n.month===1?_n:fn,o),r)}return e==="30d"?ce(t,_e(pn,o),r):e==="7d"?ce(t,_e(mi,o),r):ce(t,_e(yn,o),r)}function or(t,e,r,i,o){let n=[0,.25,.5,.75,1];return n.map((s,a)=>({frac:s,label:ar(t+s*e,r,i,o),align:a===0?"start":a===n.length-1?"end":"mid",isSecondary:a===1||a===3}))}function Ii(t,e,r){if(!Number.isFinite(t)||!Number.isFinite(e)||e<=t||Math.abs(t)>je||Math.abs(e)>je)return[];let i=Fe(r),o=ve(t,i),n=[];for(let s=1;s<=oi+2;s+=1){let a=new Date(Date.UTC(o.year,o.month-1,o.day+s)),c=i?$i(a.getUTCFullYear(),a.getUTCMonth()+1,a.getUTCDate(),i):new Date(o.year,o.month-1,o.day+s,0,0,0,0).getTime();if(!Number.isFinite(c)||c>=e||c>t&&(n.push(c),n.length>=oi))break}return n}function Fn(t,e,r){if(!Number.isFinite(t)||!Number.isFinite(e)||e<=t||Math.abs(t)>je||Math.abs(e)>je)return[];let i=Fe(r),o=ve(t,i),n=[];for(let s=1;s<=26;s+=1){let a=new Date(Date.UTC(o.year,o.month-1+s,1)),c=i?$i(a.getUTCFullYear(),a.getUTCMonth()+1,1,i):new Date(o.year,o.month-1+s,1,0,0,0,0).getTime();if(!Number.isFinite(c)||c>=e||c>t&&(n.push(c),n.length>=24))break}return n}function Ai(t,e,r,i,o){let n=Fe(o),s=Math.max(1,e-t);if(r==="6h"||r==="24h")return or(t,s,r,i,n);if(r==="365d"){let m=Fn(t,e,n),h=m.length<=3?1:2,p=m.findIndex(f=>{let y=(f-t)/s;return y>=.08&&y<=.92&&ve(f,n).month===1}),g=p>=0?p:m.findIndex(f=>ve(f,n).month===1),b=h===2&&g>=0?g%2:0,x=[];for(let f=b;f<m.length;f+=h){let y=(m[f]-t)/s;y>=.08&&y<=.92&&x.push(m[f])}if(x.length>=2)return x.map((f,y)=>({frac:(f-t)/s,label:ar(f,r,i,n),align:"mid",isSecondary:ve(f,n).month!==1&&x.length>=3&&y%2===1}));let v=new Set,_=[];for(let f of or(t,s,r,i,n))v.has(f.label)||(v.add(f.label),_.push(f));return _.map(f=>({...f,isSecondary:_.length>=3&&f.isSecondary}))}let a=Ii(t,e,n),c=r==="7d"?a.length>5?2:1:Math.max(1,Math.round(a.length/5)),l=r==="7d"?0:Math.floor(c/2),u=.08,d=[];for(let m=l;m<a.length;m+=c){let h=(a[m]-t)/s;h>=u&&h<=1-u&&d.push(a[m])}return d.length>=2?d.map((m,h)=>({frac:(m-t)/s,label:ar(m,r,i,n),align:"mid",isSecondary:d.length>=3&&h%2===1})):or(t,s,r,i,n)}function Ei(t,e,r,i,o){if(r!=="24h")return[];let n=Fe(o),s=Math.max(1,e-t),a=[];for(let c of Ii(t,e,n)){let l=(c-t)/s;l>=.08&&l<=.92&&a.push({frac:l,label:ce(c,_e(mi,n),i)})}return a}function Fi(t){let e=null;for(let r of t)Number.isFinite(r.v)&&(e===null||r.v>e.v)&&(e=r);return e}function Dn(t,e,r){let i=ve(t,r),o=ve(e,r);return i.year!==o.year||i.month!==o.month||i.day!==o.day}function Bt(t,e,r,i,o){let n=Fe(o);return e==="365d"?ce(t,_e(bn,n),r):e==="30d"?ce(t,_e(vn,n),r):e==="7d"?ce(t,_e(gn,n),r):i!==void 0&&Number.isFinite(i)&&Number.isFinite(t)&&Dn(t,i,n)?ce(t,_e(Mn,n),r):ce(t,_e(xn,n),r)}function et(t,e=!1){let r=t.filter(a=>a.length>0);if(r.length===0)return[];if(r.length===1)return r[0].map(a=>e?{t:a.t,v:a.v,...a.gapBefore?{gapBefore:!0}:{},...a.gapAfter?{gapAfter:!0}:{}}:{...a});let i=new Set;for(let a of r)for(let c of a)Number.isFinite(c.t)&&i.add(c.t);let o=Array.from(i).sort((a,c)=>a-c),n=[],s=!1;for(let a of o){let c=0,l=0,u=Number.POSITIVE_INFINITY,d=Number.NEGATIVE_INFINITY;for(let p of r){let g=ge(p,a,!1,"linear");g!==null&&Number.isFinite(g)&&(c+=1,l+=g,g<u&&(u=g),g>d&&(d=g))}if(c===0){s=!0;continue}if(n.length>0&&!s){let p=(n[n.length-1].t+a)/2;r.some(b=>ge(b,p,!1,"linear")!==null)||(s=!0)}let m=l/c,h={t:a,v:m,...e&&c>=2?{min:u,max:d}:{},...n.length>0&&s?{gapBefore:!0}:{}};n.push(h),s=!1}if(n.length>0&&(s||r.every(a=>!!a[a.length-1].gapAfter))){let a=n.length-1;n[a]={...n[a],gapAfter:!0}}return n.length>ut*2?hr(n,ut):n}function Di(t,e){let r=e.map(o=>$(t,o)).filter(o=>!!(o&&o.length>0));if(r.length===0)return[];if(r.length===1)return[...r[0]];let i=new Map;for(let o of r)for(let n of o)i.has(n.t)||i.set(n.t,n);return Array.from(i.values()).sort((o,n)=>o.t-n.t)}function Ge(t,e,r="step-after"){if(t.length===0||!Number.isFinite(e)||e<t[0].t)return null;let i=t[t.length-1];return e>i.t?r==="step-after"&&!i.gapAfter?i.v:null:ge(t,e,!1,r)}function Ni(t,e,r="step-after"){let i=!!(t&&t.length>0),o=!!(e&&e.length>0);if(!i&&!o)return[];if(i&&!o)return[...t];if(!i&&o)return[...e];let n=t,s=e,a=new Map,c=new Map,l=new Set;for(let h of n)Number.isFinite(h.t)&&(l.add(h.t),a.set(h.t,h));for(let h of s)Number.isFinite(h.t)&&(l.add(h.t),c.set(h.t,h));let u=Array.from(l).sort((h,p)=>h-p),d=[],m=!1;for(let h of u){let p=Ge(n,h,r),g=Ge(s,h,r);if(p===null&&g===null){m=!0;continue}if(d.length>0&&!m){let R=(d[d.length-1].t+h)/2;Ge(n,R,r)===null&&Ge(s,R,r)===null&&(m=!0)}let b=p!==null&&g!==null?Math.max(p,g):p??g,x=a.get(h),v=c.get(h),_=x&&sr(x)?x:null,f=v&&sr(v)?v:null,y={};_&&f?y={min:Math.min(b,Math.max(_.min,f.min)),max:Math.max(b,Math.max(_.max,f.max))}:_&&g===null?y={min:_.min,max:_.max}:f&&p===null&&(y={min:f.min,max:f.max}),d.push({t:h,v:b,...y,...d.length>0&&m?{gapBefore:!0}:{}}),m=!1}if(d.length>0&&(m||n[n.length-1].gapAfter&&s[s.length-1].gapAfter)){let h=d.length-1;d[h]={...d[h],gapAfter:!0}}return d}function Li(t,e="linear",r){let i=t.filter(c=>Number.isFinite(c.t)&&Number.isFinite(c.v));if(i.length===0)return null;if(i.length===1)return i[0].v;let o=0,n=0,s=dt(i);for(let c=0;c<s.length;c+=1){let l=s[c];for(let u=0;u<l.length-1;u+=1){let d=Math.max(0,l[u+1].t-l[u].t);if(d<=0)continue;let m=e==="step-after"?l[u].v:(l[u].v+l[u+1].v)/2;o+=m*d,n+=d}if(c===s.length-1&&e==="step-after"&&typeof r=="number"&&Number.isFinite(r)){let u=l[l.length-1];if(!u.gapAfter&&r>u.t){let d=r-u.t;o+=u.v*d,n+=d}}}if(n>0)return o/n;let a=0;for(let c of i)a+=c.v;return a/i.length}function tt(t,e){let r=e.filter(o=>Number.isFinite(o.startMs)&&Number.isFinite(o.endMs)&&o.endMs>o.startMs).sort((o,n)=>o.startMs-n.startMs||o.endMs-n.endMs);if(r.length===0)return[];let i=[{startMs:r[0].startMs,endMs:r[0].endMs}];for(let o=1;o<r.length;o+=1){let n=r[o],s=i[i.length-1];n.startMs<=s.endMs?n.endMs>s.endMs&&(s.endMs=n.endMs):i.push({startMs:n.startMs,endMs:n.endMs})}return i.map(o=>({kind:t,startMs:o.startMs,endMs:o.endMs}))}function yr(t,e,r,i){if(!t||typeof t!="object"||!Object.hasOwn(t,e)||!Number.isFinite(r)||!Number.isFinite(i)||i<=r)return[];let o=t[e];if(!Array.isArray(o))return[];let n=[];for(let l of o){if(!l||typeof l!="object")continue;let u=l,d=ye(u.lu)??ye(u.lc)??ye(u.last_updated)??ye(u.last_changed);if(d===null)continue;let m=u.s!==void 0?u.s:u.state,h=typeof m=="string"&&m.trim().toLowerCase()==="on";n.push({t:d,on:h})}let s=mr(n),a=[],c=null;for(let l of s){let u=Math.max(r,Math.min(i,l.t));l.on?c===null&&(c=u):c!==null&&(u>c&&a.push({startMs:c,endMs:u}),c=null)}return c!==null&&i>c&&a.push({startMs:c,endMs:i}),a}function gr(t,e,r,i){if(!t?.length||!e?.length||!Number.isFinite(r)||!Number.isFinite(i)||i<=r)return[];let o=new Set([r,i]);for(let a of t)Number.isFinite(a.t)&&a.t>=r&&a.t<=i&&o.add(a.t);for(let a of e)Number.isFinite(a.t)&&a.t>=r&&a.t<=i&&o.add(a.t);let n=Array.from(o).sort((a,c)=>a-c);if(n.length<2)return[];let s=[];for(let a=0;a<n.length-1;a+=1){let c=n[a],l=n[a+1];if(l<=c)continue;let u=c+(l-c)*.5,d=Ge(t,u,"step-after"),m=Ge(e,u,"step-after");if(d===null||m===null)continue;(d>0&&m===0||m>0&&d===0)&&s.push({startMs:c,endMs:l})}return tt("cross_vent",s)}function Bi(t,e,r){if(e.length===0)return[];if(r.length===0)return[...e];let i=[...r].sort((n,s)=>n.startMs-s.startMs||n.endMs-s.endMs),o=[];for(let n of e){let s=n.startMs;for(let a of i)if(!(a.endMs<=s)&&(a.startMs>=n.endMs||(a.startMs>s&&o.push({startMs:s,endMs:Math.min(a.startMs,n.endMs)}),s=Math.max(s,a.endMs),s>=n.endMs)))break;s<n.endMs&&o.push({startMs:s,endMs:n.endMs})}return tt(t,o)}function Oi(t,e,r,i,o,n=2){if(t.length===0||n<=0)return[];let s=[];for(let c of t){let l=Ae(c,e,r,i,o);!l.unavailable&&l.value!==null&&Number.isFinite(l.value)&&s.push({key:c.key,val:l.value})}if(s.length===0)return t.slice(0,n).map(c=>c.key);s.sort((c,l)=>l.val-c.val);let a=[s[0].key];if(n>=2&&s.length>=2){let c=s[s.length-1].key;a.includes(c)||a.push(c)}for(let c of s){if(a.length>=n)break;a.includes(c.key)||a.push(c.key)}return a}function Ki(t,e){if(!t.length||!Number.isFinite(e))return[];let r=new Set;for(let o of t)e>=o.startMs&&e<=o.endMs&&r.add(o.kind);return["intensive","frost","cross_vent"].filter(o=>r.has(o))}var Nn=new Set(["airflow","temp","co2","voc","humidity","hrv","thermal"]),Ln=new Set(["6h","24h","7d","30d","365d"]);function Ui(t){return`meltem.climate_chart.prefs.v1:${t}`}function vr(t,e){if(!t)return{};try{let r=t.getItem(Ui(e));if(!r)return{};let i=JSON.parse(r);if(!i||typeof i!="object"||Array.isArray(i))return{};let o=i;return{metric:typeof o.metric=="string"&&Nn.has(o.metric)?o.metric:void 0,range:typeof o.range=="string"&&Ln.has(o.range)?o.range:void 0,humidityMode:o.humidityMode==="rh"||o.humidityMode==="abs"?o.humidityMode:void 0,houseTempMode:o.houseTempMode==="summary"||o.houseTempMode==="rooms"?o.houseTempMode:void 0,houseAirflowMode:o.houseAirflowMode==="total"||o.houseAirflowMode==="rooms"?o.houseAirflowMode:void 0}}catch{return{}}}function Wi(t,e,r){if(t)try{let i=vr(t,e),o={},n={...i,...r};n.metric&&(o.metric=n.metric),n.range&&(o.range=n.range),n.humidityMode&&(o.humidityMode=n.humidityMode),n.houseTempMode&&(o.houseTempMode=n.houseTempMode),n.houseAirflowMode&&(o.houseAirflowMode=n.houseAirflowMode),t.setItem(Ui(e),JSON.stringify(o))}catch{}}var se="__house__";function Bn(t){return Object.hasOwn(Qt.en,t)}function On(t){return Object.hasOwn(nr.en,t)}function pt(t){return t!==null&&Number.isFinite(t)?t:null}function it(t,e,r,i){return pt(Je(t,e,r,i).value)}function Ot(t,e,r,i){for(let o of t){let n=it(o,e,r,i);if(n!==null)return n}return null}function Vi(t,e){let r=t.name.trim()||t.key,i=t.available?r:`${r} (${e})`;return{name:r,fullLabel:i}}function Kn(t){let e=t.currentTarget??t.target;return e&&"value"in e&&typeof e.value=="string"?e.value:""}function Un(t,e){return t==="30d"||t==="365d"?e.t("tooltip_avg_daily"):t==="7d"?e.t("tooltip_avg_hourly"):""}function Kt(t,e,r,i,o,n){return n.t("window_span",{range:n.t(`range_${e}`),min:E(t,r.min,n.lang,i,o),max:E(t,r.max,n.lang,i,o)})}function rt(){return M`<span class="mc-span-text mc-span-dot" aria-hidden="true">·</span>`}var br=class extends Lr{render(e){return w}update(e,[r]){let i=e.parentNode;return"value"in i&&i.value!==r&&(i.value=r),this.render(r)}},Wn=Nr(br);function zi(t){let e=(s,a)=>tr(nr,t,s,a),r=(s,a)=>tr(Qt,t,s,a),i=(s,a)=>{switch(s){case"airflow":return r("airflow");case"temp":return pr(a??null)?e("metric_exhaust_temp"):e("tab_temp");case"co2":return r("co2");case"voc":return r("voc");case"humidity":return r("humidity");case"hrv":return r("hrv");case"thermal":return e("tab_thermal")}};return{lang:t,t:e,common:r,metricTabLabel:i,metricAriaLabel:(s,a)=>s==="temp"?pr(a??null)?e("metric_exhaust_temp"):r("temperature"):s==="hrv"?e("series_hrv"):i(s,a),seriesLabel:s=>{let a=s.labelText?.trim();if(a)return a;let c=s.labelKey;if(c){if(Bn(c))return r(c);if(On(c))return e(c)}return s.key}}}function Mr(t){let{metric:e,meta:r,states:i,fallbackTempUnit:o,fallbackVolumeUnit:n,text:s}=t,a=s.lang,c=e==="humidity"&&Ue(r)&&(t.humidityMode==="abs"||!mt(r))?"abs":"rh",l=Ze(e,r,i,c,o,"total",n);if(ne(e,r)){if(Me(r).length>0||Te(r).length>0){let u=Ft(r,i,l);return u?u.count===1?{text:E("temp",u.max,a,l)}:{text:Qe(u.min,u.max,a,l,!0)}:{text:"\u2014"}}for(let u of Z("temp",r,c)){let d=pt(Ae(u,i,r,"temp",l).value);if(d!==null)return{text:E("temp",d,a,l)}}return{text:"\u2014"}}if(oe(e,r)){let u=Z(e,r,c),d=0,m=Number.POSITIVE_INFINITY,h=Number.NEGATIVE_INFINITY;for(let v of u){let _=pt(Ae(v,i,r,e,l).value);_!==null&&(d+=1,_<m&&(m=_),_>h&&(h=_))}if(d===0)return{text:"\u2014"};let p=E(e,m,a,l,c),g=E(e,h,a,l,c);if(d===1||Math.abs(h-m)<.05||p===g)return{text:g};let b=e==="temp"||e==="humidity"&&(c==="abs"||l==="g/m\xB3")?1:0,x=g.startsWith("\u2212")?" \u2013 ":"\u2013";return{text:`${z(m,b,a)}${x}${g}`}}switch(e){case"airflow":{let u=it("supply_air_flow",i,r,l),d=it("extract_air_flow",i,r,l);if(u!==null&&d!==null){let m=E("airflow",u,a,l),h=E("airflow",d,a,l);if(m===h)return{text:m};let p=Lt(l),g=z(u,p,a),b=z(d,p,a);return{text:`${g}\xA0\u2191 / ${b}\xA0\u2193\xA0${l}`,srText:`${s.common("supply")} ${m}, ${s.common("extract")} ${h}`}}return{text:E("airflow",u??d,a,l)}}case"temp":return{text:E("temp",Ot(["extract_air_temperature","supply_air_temperature","exhaust_temperature","outdoor_air_temperature"],i,r,l),a,l)};case"co2":return{text:E("co2",it("co2_extract_air",i,r,l),a,l)};case"voc":return{text:E("voc",Ot(["voc_supply_air","voc_extract_air"],i,r,l),a,l)};case"humidity":return{text:E("humidity",Ot(c==="abs"?["absolute_humidity_extract_air","absolute_humidity_supply_air"]:["humidity_extract_air","humidity_supply_air"],i,r,l),a,l,c)};case"thermal":return{text:E("thermal",Ot(["heat_recovery_power","heat_loss_power"],i,r,l),a,l)};case"hrv":return{text:E("hrv",it("heat_recovery_efficiency",i,r,l),a,l)}}}function Ut(t){let{meta:e,selectedTarget:r,isWideHeader:i,text:o,onSelectTarget:n}=t,s=r?.trim()||(e.scope==="house"?se:e.unit_key?.trim()??""),a=o.t("scope_house"),c=o.t("unit_offline_suffix");if(i&&e.available_units.length<=4&&e.found)return M`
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
        ${e.available_units.map(d=>{let{name:m,fullLabel:h}=Vi(d,c),p=d.key===s;return M`
            <button
              type="button"
              class="mv-seg-btn ${p?"is-active":""}"
              aria-pressed=${p?"true":"false"}
              title=${h||w}
              @click=${()=>n(d.key)}
            >
              ${d.available?w:M`<span class="mc-unit-offline-dot" aria-hidden="true"></span>`}
              <span class="mc-unit-pill-text">${m}</span>
              ${d.available?w:M`<span class="mv-sr-only"> (${c})</span>`}
            </button>
          `})}
      </div>
    `;let l=s===se||e.available_units.some(d=>d.key===s),u=l?s:"";return M`
    <select
      class="mv-select mc-unit-select"
      aria-label=${o.t("unit_selector_aria")}
      .value=${ot(u)}
      @change=${d=>{let m=Kn(d);m&&n(m)}}
    >
      ${l?w:M`<option value="" disabled ?selected=${!0} .selected=${ot(!0)}>—</option>`}
      <option
        value=${se}
        ?selected=${u===se}
        .selected=${ot(u===se)}
      >
        ${a}
      </option>
      ${e.available_units.map(d=>{let{fullLabel:m}=Vi(d,c),h=d.key===u;return M`
          <option value=${d.key} ?selected=${h} .selected=${ot(h)}>
            ${m}
          </option>
        `})}
      ${Wn(u)}
    </select>
  `}function xr(t){let{meta:e,config:r,selectedTarget:i,isWideHeader:o,text:n,onSelectTarget:s}=t;if(r.show_header===!1)return w;let a=r.show_unit_selector===!0&&e.available_units.length>=2,c=r.show_profile_badge===!0,l=e.profile_label.trim(),u=At(e)?n.t("title_house_compare"):n.t("title_house"),d=a?n.t("title"):e.scope==="house"?u:r.compact_title?n.t("title_room_short"):e.name.trim()||n.t("title"),m=a?Ut({meta:e,selectedTarget:i,isWideHeader:o,text:n,onSelectTarget:s}):c&&l?M`<span class="mv-chip">${l}</span>`:null,h=e.gateway_connected===!1,p=e.available&&!h,g=!e.available&&e.initializing===!0&&!h,b=e.found&&!p?h?M`
            <span class="mv-chip is-compact is-muted" title=${n.t("alert_gateway_offline")}>
              <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
              <span>${n.common("gateway_offline")}</span>
            </span>
          `:g?M`
              <span class="mv-chip is-compact is-muted" title=${n.t("alert_initializing")}>
                <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                <span>${n.common("initializing")}</span>
              </span>
            `:M`
              <span
                class="mv-chip is-compact is-warn"
                title=${n.t(e.scope==="house"?"alert_house_unavailable":"alert_unit_unavailable")}
              >
                <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
                <span>${n.t("live_paused")}</span>
              </span>
            `:null,x=e.found?p?"primary":h||g?"off":"warn":"off";return Qr({icon:"mdi:chart-areaspline",badgeTone:x,title:d,heading:!0,trailing:m||b?M`<div class="mc-header-right">${b??w}${m??w}</div>`:w})}function wr(t){let{meta:e,states:r,displayUnit:i,text:o}=t,n=Je("supply_air_flow",r,e,i),s=Je("extract_air_flow",r,e,i);if(n.unavailable||s.unavailable)return w;let a=pt(n.value),c=pt(s.value),l=a!==null&&c!==null?a-c:it("airflow_balance",r,e,i);if(l===null||!Number.isFinite(l))return w;let u=Ee("airflow",l,o.lang,i);return!u.startsWith("+")&&!u.startsWith("\u2212")?M`<span class="mv-chip is-compact is-ok">${o.common("balanced")}</span>`:M`
    <span class="mv-chip is-compact is-info">
      ${o.common("balance_delta",{delta:u})}
    </span>
  `}function Yi(t){let{meta:e,states:r,metric:i,seriesRange:o,geom:n,seriesMatches:s,renderHumidityMode:a,renderHouseAirflowMode:c="total",displayUnit:l,text:u}=t,d=u.lang;if(!s||!n.bounds||!Number.isFinite(n.bounds.min)||!Number.isFinite(n.bounds.max))return M`<span class="mc-span-text">${u.metricTabLabel(i,e)}</span>`;let m=Un(o,u),h=m?` \xB7 ${m}`:"",p=v=>{if(!v)return"";let _=$(n.effectiveMap,v)??[],f=Li(_,n.stepMode,n.endMs);return f===null||!Number.isFinite(f)?"":u.t("summary_avg",{value:E(i,f,d,l,a)})};if(ne(i,e)){let v=new Set(n.visibleSeries.map(k=>k.key)),_=ie(e),f=_?Se:$e,y=_?Te(e):Me(e),R=v.has(f),S=n.visibleSeries.filter(k=>k.key.startsWith("room_")),C=n.isMultiRoomBandActive?n.bandRoomCount:R?y.length:S.length,F=_i(e),I=F.length>0?M`
            <mv-tooltip
              text=${u.t(_?"no_exhaust_sensor_hint":"no_temp_sensor_hint",{units:F.map(k=>k.name.trim()||k.key).join(", ")})}
              label=${u.t(_?"no_exhaust_sensor_tooltip_aria":"no_temp_sensor_tooltip_aria")}
            ></mv-tooltip>
          `:w,D=[];C>0&&D.push(M`
        <span class="mc-room-count-wrap">
          <span class="mc-span-text mc-span-strong">
            ${C===1?u.common("rooms_count_one"):u.common("rooms_count",{count:C})}
          </span>
          ${I}
        </span>
      `);let T=null;if(R){T=xe({avg:$(n.effectiveMap,f)??[]},!0);let k=p(f);k&&D.push(M`<span class="mc-span-text"><bdi>${k}</bdi></span>`)}else if(S.length>0){let k={};for(let H of S)X(k,H.key,$(n.effectiveMap,H.key)??[]);if(T=xe(k,!1),S.length===1){let H=p(S[0].key);H&&D.push(M`<span class="mc-span-text"><bdi>${H}</bdi></span>`)}}if(T&&D.push(M`
        <span class="mc-span-text">
          <bdi dir="ltr">
            ${Qe(T.min,T.max,d,l,!0)}
          </bdi>
        </span>
      `),v.has(q)){let k=xe({out:$(n.effectiveMap,q)??[]},!1);k&&D.push(M`
          <span class="mc-span-text">
            ${u.common("outdoor_temp_chip",{temp:Qe(k.min,k.max,d,l,!0)})}
          </span>
        `)}return D.length>0?(m&&D.push(M`<span class="mc-span-text">${m}</span>`),M`
        <div class="mc-summary-row">
          ${D.map((k,H)=>M`
              ${H>0?rt():w}
              ${k}
            `)}
          ${C===0?I:w}
        </div>
      `):M`
      <div class="mc-summary-row">
        <span class="mc-span-text">
          ${Kt(i,o,n.bounds,l,a,u)}${h}
        </span>
        ${I}
      </div>
    `}if(oe(i,e,c)){let v=Kt(i,o,n.bounds,l,a,u),_=n.isMultiRoomBandActive?n.bandRoomCount:n.visibleSeries.length;return M`
      <div class="mc-summary-row">
        <span class="mc-span-text mc-span-strong">
          ${_===1?u.common("rooms_count_one"):u.common("rooms_count",{count:_})}
        </span>
        ${rt()}
        <span class="mc-span-text">${v}${h}</span>
      </div>
    `}if(i==="temp"){let v=[],_=n.tempDelta.avgDelta;if(_!==null&&Number.isFinite(_)){let S=_<-.2,C=Ee("temp",_,d,l);v.push(M`
        <span class="mc-span-text mc-span-strong">
          ${u.t(S?"summary_temp_cooling":"summary_temp_gain",{delta:C})}
        </span>
      `)}let f=new Set(n.visibleSeries.map(S=>S.key)),y=f.has("extract_air_temperature")?xe({r:n.effectiveMap.extract_air_temperature??[]},!1):null,R=!y&&f.has("exhaust_temperature")?xe({e:n.effectiveMap.exhaust_temperature??[]},!1):null;if(y){let S=p("extract_air_temperature");S&&v.push(M`<span class="mc-span-text"><bdi>${S}</bdi></span>`),v.push(M`
        <span class="mc-span-text">
          ${u.t("summary_room_span",{min:E("temp",y.min,d,l),max:E("temp",y.max,d,l)})}
        </span>
      `)}else if(R){let S=p("exhaust_temperature");S&&v.push(M`<span class="mc-span-text"><bdi>${S}</bdi></span>`),v.push(M`
        <span class="mc-span-text">
          ${u.t("summary_exhaust_span",{min:E("temp",R.min,d,l),max:E("temp",R.max,d,l)})}
        </span>
      `)}if(f.has("outdoor_air_temperature")&&(!y||R)){let S=xe({o:n.effectiveMap.outdoor_air_temperature??[]},!1);S&&v.push(M`
          <span class="mc-span-text">
            ${u.t("summary_outdoor_span",{min:E("temp",S.min,d,l),max:E("temp",S.max,d,l)})}
          </span>
        `)}if(v.length>0)return m&&v.push(M`<span class="mc-span-text">${m}</span>`),M`
        <div class="mc-summary-row">
          ${v.map((S,C)=>M`
              ${C>0?rt():w}
              ${S}
            `)}
        </div>
      `}if(i==="airflow"){let v=Kt("airflow",o,n.bounds,l,a,u),_=p(n.visibleSeries[0]?.key),f=Ie(e).length>1;return M`
      <div class="mc-summary-row">
        ${_?M`<span class="mc-span-text mc-span-strong"><bdi>${_}</bdi></span>${rt()}`:w}
        <span class="mc-span-text">${v}${h}</span>
        ${f?wr({meta:e,states:r,displayUnit:l,text:u}):w}
      </div>
    `}let g=Kt(i,o,n.bounds,l,a,u),b=p(n.visibleSeries[0]?.key),x="";if(!be(o)&&(i==="co2"||i==="voc"||i==="humidity")&&n.visibleSeries.length>0){let v=$(n.effectiveMap,n.visibleSeries[0].key)??[],_=Fi(v);if(_&&Number.isFinite(_.t)&&_.v>n.bounds.min){let f=E(i,_.v,d,l,a),y=E(i,n.bounds.min,d,l,a);f!==y&&(x=u.t("summary_peak",{value:f,time:Bt(_.t,o,d,n.endMs,n.timeZone)}))}}return M`
    <div class="mc-summary-row">
      ${b?M`<span class="mc-span-text mc-span-strong"><bdi>${b}</bdi></span>${rt()}`:w}
      <span class="mc-span-text">${g}${h}</span>
      ${x?M`${rt()}<span class="mc-span-text">${x}</span>`:w}
    </div>
  `}var Gi=0;function Y(t){return typeof t=="number"&&Number.isFinite(t)?t:null}function we(t){return Math.max(0,Math.min(100,t))}function _t(t){return Math.max(0,Math.min(1,t))}function Wt(t){return t.min!==void 0&&t.max!==void 0&&Number.isFinite(t.min)&&Number.isFinite(t.max)}function Vn(t){return Number.isFinite(t)&&t>=0?Math.trunc(t):(Gi+=1,Gi)}function zn(t){return t.trim().replace(/[^A-Za-z0-9_-]+/g,"-").replace(/^-+|-+$/g,"")||"series"}function Yn(t,e){let r=Y(t),i=Y(e);return r!==null&&i!==null?Math.max(r,i):r??i}function Gn(t,e,r){let i=Y(t.seriesWindowStartMs),o=Y(t.seriesWindowEndMs),n=Y(t.windowEndMs),s=(r?o:n)??n??o??i??0;for(let c of Object.values(e)){let l=Y(c[c.length-1]?.t);l!==null&&l>s&&(s=l)}return{startMs:i!==null?Math.min(i,s):s,endMs:s}}function yt(t,e){if(e.length===0||t.length<=1)return t;let r=t.filter(i=>!e.includes(i.key));return r.length>0?r:t}function Re(t,e,r,i,o){if(r===null||t.length===0||e.unavailable)return;let n=Y(e.value),s=t[t.length-1];if(n===null||!Number.isFinite(s.t))return;let a=Math.max(r,s.t);if(a-s.t<=1e3)return;let c=!!s.gapAfter||be(i)&&a-s.t>o;t.push(c?{t:a,v:n,gapBefore:!0}:{t:a,v:n})}function Xn(t){let e={},{meta:r,states:i,renderMetric:o,renderHumidityMode:n,displayUnit:s}=t,a=t.renderHouseAirflowMode??"total",c=`${r.scope}|${r.unit_key??""}`,u=t.seriesMetric===o&&t.seriesHumidityMode===n&&t.seriesTargetKey===c?Yn(t.serverNowMs,t.seriesWindowEndMs):null,d=t.seriesRange==="30d"||t.seriesRange==="365d"?Rt:Xe;if(ne(o,r)){let m=ie(r),h=[],p=[],g=[];for(let b of r.compare_units){if(m){if(b.entities.exhaust_temperature){let x=`room_${b.key}`,v=[...$(t.seriesMap,x)??[]];u!==null&&Re(v,ue(b,"exhaust_temperature",i,"temp",s),u,t.seriesRange,d),X(e,x,v),v.length>0&&h.push(v)}}else{if(b.entities.extract_air_temperature){let x=`room_${b.key}`,v=[...$(t.seriesMap,x)??[]];u!==null&&Re(v,ue(b,"extract_air_temperature",i,"temp",s),u,t.seriesRange,d),X(e,x,v),v.length>0&&h.push(v)}if(b.entities.supply_air_temperature){let x=`supply_${b.key}`,v=[...$(t.seriesMap,x)??[]];u!==null&&Re(v,ue(b,"supply_air_temperature",i,"temp",s),u,t.seriesRange,d),X(e,x,v),v.length>0&&p.push(v)}}if(b.entities.outdoor_air_temperature){let x=`outdoor_${b.key}`,v=[...$(t.seriesMap,x)??[]];u!==null&&Re(v,ue(b,"outdoor_air_temperature",i,"temp",s),u,t.seriesRange,d),X(e,x,v),v.length>0&&g.push(v)}}if(m?e[Se]=et(h,!0):(e[$e]=et(h,!0),e[Be]=et(p,!1)),g.length>0)e[q]=et(g,!1);else if(r.entities.outdoor_air_temperature){let b=[...$(t.seriesMap,q)??[]];u!==null&&Re(b,Je("outdoor_air_temperature",i,r,s),u,t.seriesRange,d),e[q]=b}else e[q]=[];return e}if($t(o,r,a)){let m=dr(o,t.seriesRange);for(let h of ke(r)){let p=`room_${h.key}`,g=$(t.seriesMap,`room_supply_${h.key}`),b=$(t.seriesMap,`room_extract_${h.key}`);if(g!==void 0||b!==void 0){let x=g?[...g]:[],v=b?[...b]:[];u!==null&&(h.entities.supply_air_flow&&Re(x,ue(h,"supply_air_flow",i,"airflow",s),u,t.seriesRange,d),h.entities.extract_air_flow&&Re(v,ue(h,"extract_air_flow",i,"airflow",s),u,t.seriesRange,d)),X(e,p,Ni(x,v,m))}else{let x=[...$(t.seriesMap,p)??[]],v=t.activeSeries.find(_=>_.key===p);u!==null&&v&&Re(x,Ae(v,i,r,o,s),u,t.seriesRange,d),X(e,p,x)}}return e}for(let m of t.activeSeries){let h=[...$(t.seriesMap,m.key)??[]];u!==null&&Re(h,Ae(m,i,r,o,s),u,t.seriesRange,d),X(e,m.key,h)}return e}var jn=[];function ji(t){let e=t.renderHouseAirflowMode??"total",r=t.statusBands??jn,i=typeof t.plotWidth=="number"&&Number.isFinite(t.plotWidth)&&t.plotWidth>0?Math.round(t.plotWidth):de,o=typeof t.plotHeight=="number"&&Number.isFinite(t.plotHeight)&&t.plotHeight>2*ze?Math.round(t.plotHeight):me,n=Fe(t.timeZone),s=t.activeSeries.filter(N=>N.key.startsWith("room_")),a=!!(t.multiRoomBandMode&&s.length>6&&oe(t.renderMetric,t.meta,e)),c=a?t.focusedRoomKeys??[]:[],l=JSON.stringify([t.renderMetric,t.renderHumidityMode,e,t.seriesMetric,t.seriesHumidityMode,t.seriesRange,t.seriesTargetKey,t.seriesWindowStartMs,t.seriesWindowEndMs,t.windowEndMs,t.liveTick,t.activeSeries.map(N=>N.key),t.hiddenSeries,a,c,i,o,n??"",r.length,t.meta.operation_mode??"",t.meta.din_moisture_protection_m3h??"",t.meta.din_nominal_m3h??"",t.lang,t.displayUnit]),u=t.prevCache;if(u&&u.cacheKey===l&&u.meta===t.meta&&u.seriesMap===t.seriesMap&&u.statusBands===r)return u;let{meta:d,renderMetric:m,renderHumidityMode:h,seriesRange:p,lang:g,displayUnit:b}=t,x=Xn(t),v;if(a){let N=[];for(let le of s){let fe=$(x,le.key);fe&&fe.length>0&&N.push(fe)}X(x,Ce,et(N,!0));let ae=new Set(c),W={key:Ce,labelKey:"focus_mean_label",color:Ke[m],dash:"5 3",strokeWidth:2.2},nt=t.activeSeries.filter(le=>!le.key.startsWith("room_")&&!t.hiddenSeries.includes(le.key));v=[W,...s.filter(le=>ae.has(le.key)),...nt]}else v=yt(t.activeSeries,t.hiddenSeries);let _={};for(let N of v)X(_,N.key,$(x,N.key)??[]);let f=t.activeSeries.some(N=>($(x,N.key)?.length??0)>0),{startMs:y,endMs:R}=Gn(t,x,f),S=dr(m,p),C=Dt(m,d,h),F=Mi(m,d),I=bi(m,d,e,b),D=I.filter(N=>!t.hiddenSeries.includes(`din_${N.key}`)),T=C!==null?C:D.length>0?Math.max(...D.map(N=>N.value)):null,k=ie(d)?Se:$e,H=ne(m,d)?$(_,k):void 0,L=a?$(_,Ce):void 0,A=!!L?.some(Wt),B=!!(!A&&H?.some(Wt)),U=v.length===1?$(_,v[0].key):void 0,K=!A&&!B&&be(p)&&!!U?.some(Wt),he=A||B||K,P=xi(m,_,T,he,b,h),G=Pi(P.ticks),pe=P.ticks.reduce((N,ae)=>{let W=z(ae,G,g);return W.length>N.length?W:N},""),Q=Di(_,v.map(N=>N.key)),te=C!==null&&C>=P.min&&C<=P.max?J(C,P,o):null,Pe=D.filter(N=>N.value>=P.min&&N.value<=P.max).map(N=>({key:N.key,value:N.value,y:J(N.value,P,o)})),De=_.supply_air_temperature,He=_.outdoor_air_temperature,Ne=m==="temp"&&De!==void 0&&He!==void 0&&De.length>=2&&He.length>0?ki(De,He,y,R,P,i,o):{gainPath:"",coolingPath:"",avgDelta:null,mode:"none"},We=A&&L?Nt(L,y,R,P,i,o):B&&H?Nt(H,y,R,P,i,o):K&&U?Nt(U,y,R,P,i,o):"",Le=[];for(let N of v){let ae=$(_,N.key)??[];if(ae.length===0)continue;let W=N.key===Ce?"linear":S,nt=Si(ae,y,R,P,W,i,o),le=N.areaFill?Ti(ae,y,R,P,W,i,o):"",fe=ae[ae.length-1],Yt=!fe.gapAfter&&Number.isFinite(fe.t)&&Number.isFinite(fe.v)?{xPct:we(ee(fe.t,y,R,i)/i*100),yPct:we(J(fe.v,P,o)/o*100)}:null;Le.push({descriptor:N,linePath:nt,areaPath:le,lastPoint:Yt})}return{cacheKey:l,meta:d,seriesMap:t.seriesMap,effectiveMap:x,visibleSeries:v,hasPoints:f,startMs:y,endMs:R,plotWidth:i,plotHeight:o,timeZone:n,stepMode:S,threshold:C,thresholdY:te,thresholdActive:F,allDinRefLines:I,dinRefLines:Pe,statusBands:r,showMinMaxEnv:K,showHouseRoomBand:B,isMultiRoomBandActive:a,bandRoomCount:s.length,yDomain:P,yDecimals:G,widestTick:pe,anchorPoints:Q,tempDelta:Ne,minMaxPath:We,seriesItems:Le,xTicks:Ai(y,R,p,g,n),midnightMarkers:Ei(y,R,p,g,n),bounds:f?xe(_,he):null}}function Xi(t,e,r,i,o,n){if(t.length<2)return"";let s=0,a=Number.POSITIVE_INFINITY,c=Number.NEGATIVE_INFINITY;for(let u of t){let d=e(u.key);d!==null&&(s+=1,d<a&&(a=d),d>c&&(c=d))}let l=s>=2?Y(c-a):null;return l===null?"":n.t("tooltip_spread",{delta:E(r,l,n.lang,o,i)})}function qi(t,e){switch(t){case"intensive":return e.t("status_band_intensive");case"frost":return e.t("status_band_frost");case"cross_vent":return e.t("status_band_cross_vent")}}function qn(t){switch(t){case"intensive":return"var(--mv-intensive-accent, #e64a19)";case"frost":return"var(--mv-supply-accent, #0288d1)";case"cross_vent":return"var(--mv-outdoor-accent, #26a69a)"}}function Zn(t){let{meta:e,renderMetric:r,renderHumidityMode:i,renderHouseAirflowMode:o,seriesRange:n,visibleSeries:s,effectiveMap:a,statusBands:c,sampledByKey:l,hoverTimeMs:u,hoverIdx:d,displayUnit:m,text:h}=t,p=h.lang,g=oe(r,e,o),b=f=>l.get(f)??null,x=Ki(c,u),v=x.length>0?h.t("status_band_tooltip",{states:x.map(f=>qi(f,h)).join(", ")}):"",_=f=>f&&v?`${f} \xB7 ${v}`:f||v;if(ne(r,e)){let f=new Set(s.map(I=>I.key)),y=ie(e),R=y?Se:$e;if(f.has(R)){let I=y?Te(e):Me(e),D=0,T=Number.POSITIVE_INFINITY,k=Number.NEGATIVE_INFINITY,H="",L="";for(let A of I){let B=Y(ge($(a,`room_${A.key}`)??[],u,!1,"linear"));if(B===null)continue;let U=A.name.trim()||A.key;D+=1,B<T&&(T=B,H=U),B>k&&(k=B,L=U)}if(D>=2&&k-T>=.05){let A=E("temp",T,p,m),B=E("temp",k,p,m);if(A!==B)return h.t("tooltip_room_range_named",{min:A,min_room:H,max:B,max_room:L})}}else{let I=s.filter(T=>T.key.startsWith("room_")),D=Xi(I,b,"temp",i,m,h);if(D)return D}let S=b(Be),C=b(q),F=S!==null&&C!==null?Y(S-C):null;if(F!==null)return`${F<-.2?h.common("temp_cooling"):h.common("temp_gain")}: ${Ee("temp",F,p,m)}`}else if(g&&s.length>=2)return _(Xi(s,b,r,i,m,h));if(!g&&r==="airflow"){let f=b("supply_air_flow"),y=b("extract_air_flow"),R=f!==null&&y!==null?Y(f-y):null;if(R!==null)return _(`${h.t("series_balance")}: ${Ee("airflow",R,p,m)}`)}else if(!g&&r==="temp"){let f=b("supply_air_temperature"),y=b("outdoor_air_temperature"),R=f!==null&&y!==null?Y(f-y):null;if(R!==null)return`${R<-.2?h.common("temp_cooling"):h.common("temp_gain")}: ${Ee("temp",R,p,m)}`}else if(!g&&r==="humidity"&&i==="abs"){let f=b("absolute_humidity_supply_air"),y=b("absolute_humidity_extract_air"),R=f!==null&&y!==null?Y(f-y):null;if(R!==null)return h.t("tooltip_dehum_delta",{delta:Ee("abs_humidity",R,p,m)})}if(be(n)&&s.length===1){let f=$(a,s[0].key)?.[d];if(f&&f.t===u&&Wt(f))return _(h.t("tooltip_minmax",{min:E(r,f.min,p,m,i),max:E(r,f.max,p,m,i)}))}return v}function Jn(t){let{meta:e,renderMetric:r,renderHumidityMode:i,renderHouseAirflowMode:o,seriesRange:n,geom:s,hoverTimeMs:a,hoverIdx:c,displayUnit:l,text:u}=t,d=u.lang,m=new Map,h=s.visibleSeries.map(x=>{let v=x.key===Ce?"linear":s.stepMode,_=Y(ge($(s.effectiveMap,x.key)??[],a,!1,v));return m.set(x.key,_),{descriptor:x,val:_}});if(oe(r,e,o)){let x=ne(r,e);(!x||s.visibleSeries.some(_=>_.key.startsWith("room_")&&!s.visibleSeries.some(f=>f.key===Be)))&&h.sort((_,f)=>{if(_.descriptor.key===Ce)return-1;if(f.descriptor.key===Ce)return 1;if(x){let y=_.descriptor.key===q,R=f.descriptor.key===q;if(y!==R)return y?1:-1}return _.val===null&&f.val===null?0:_.val===null?1:f.val===null?-1:f.val-_.val})}let p=h.slice(0,6),g=Math.max(0,h.length-p.length),b=n==="30d"||n==="365d"?u.t("tooltip_avg_daily"):n==="7d"?u.t("tooltip_avg_hourly"):"";return{timeText:Bt(a,n,d,s.endMs,s.timeZone),avgLabel:b,rows:p.map(({descriptor:x,val:v})=>({color:x.color,label:u.seriesLabel(x),formattedValue:E(r,v,d,l,i)})),hiddenRowCount:g,extraLine:Zn({meta:e,renderMetric:r,renderHumidityMode:i,renderHouseAirflowMode:o,seriesRange:n,visibleSeries:s.visibleSeries,effectiveMap:s.effectiveMap,statusBands:s.statusBands,sampledByKey:m,hoverTimeMs:a,hoverIdx:c,displayUnit:l,text:u}),sampledByKey:m}}function Qn(t,e){let r=t.detail===0&&t.currentTarget instanceof Element?t.currentTarget.closest(".mc-plot-area")?.querySelector(".mc-plot-wrap")??null:null;e(),r?.focus()}function eo(t,e,r,i){return M`
    <div class="mc-scrub-dock ${e?"is-pinned":""}">
      <div class="mc-scrub-dock-head">
        <span class="mc-scrub-dock-time">
          <span>${t.timeText}</span>
          ${t.avgLabel?M`<span class="mc-scrub-avg-tag"><span aria-hidden="true">· </span>${t.avgLabel}</span>`:w}
        </span>
        ${e?M`
                <button
                  type="button"
                  class="mc-scrub-dismiss"
                  aria-label=${r.t("scrub_dismiss")}
                  @click=${o=>Qn(o,i)}
                >
                  <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
                </button>
              `:w}
      </div>
      <div class="mc-scrub-dock-items">
        ${t.rows.map(o=>M`
            <span class="mc-scrub-dock-item">
              <span class="mc-tt-dot" style="background:${o.color}" aria-hidden="true"></span>
              <span>${o.label}</span>
              <span class="mc-tt-val"><bdi dir="ltr">${o.formattedValue}</bdi></span>
            </span>
          `)}
        ${t.hiddenRowCount>0?M`
                <span class="mc-scrub-more">
                  ${t.hiddenRowCount===1?r.t("tooltip_more_rooms_one"):r.t("tooltip_more_rooms",{count:t.hiddenRowCount})}
                </span>
              `:w}
        ${t.extraLine?M`<span class="mc-scrub-avg-tag"><span aria-hidden="true">· </span>${t.extraLine}</span>`:w}
      </div>
    </div>
  `}function to(t,e,r){let i=we(e),n=i>55?`right:clamp(4px, ${Math.max(4,100-i+2).toFixed(1)}%, max(4px, calc(100% - 244px)));left:auto`:`left:clamp(4px, ${Math.max(4,i+2).toFixed(1)}%, max(4px, calc(100% - 244px)));right:auto`;return M`
    <div class="mc-tooltip" data-hover-x=${i.toFixed(2)} style=${n}>
      <span class="mc-tt-time">
        <span>${t.timeText}</span>
        ${t.avgLabel?M`<span class="mc-tt-avg">${t.avgLabel}</span>`:w}
      </span>
      ${t.rows.map(s=>M`
          <span class="mc-tt-row">
            <span class="mc-tt-series">
              <span class="mc-tt-dot" style="background:${s.color}" aria-hidden="true"></span>
              <span class="mc-tt-name">${s.label}</span>
            </span>
            <span class="mc-tt-val"><bdi dir="ltr">${s.formattedValue}</bdi></span>
          </span>
        `)}
      ${t.hiddenRowCount>0?M`
              <span class="mc-tt-more">
                ${t.hiddenRowCount===1?r.t("tooltip_more_rooms_one"):r.t("tooltip_more_rooms",{count:t.hiddenRowCount})}
              </span>
            `:w}
      ${t.extraLine?M`<span class="mc-tt-meta">${t.extraLine}</span>`:w}
    </div>
  `}function ft(t,e){return M`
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
        stroke-dasharray=${e||w}
      />
    </svg>
  `}function ro(t){let e=Ie(t);if(e.length<=1)return"";let r=t.compare_units.length;if(t.scope==="house"&&r>=5&&e.some(i=>oe(i,t)))return"is-dense-legend";for(let i of e){let o=Math.max(Z(i,t,"rh").length,i==="humidity"?Z(i,t,"abs").length:0),n=i==="temp"&&(!oe(i,t)||ne(i,t)&&Me(t).length>=2)?1:0,s=i==="temp"&&ne(i,t)?Z(i,t,"rh","rooms").length:i==="airflow"&&t.scope==="house"?Z(i,t,"rh","summary","rooms").length:0;if(Math.max(o+n,s)>=4)return"is-multi-series"}return""}function io(t){let{meta:e,states:r,renderMetric:i,renderHumidityMode:o,seriesRange:n,activeSeries:s,hiddenSeries:a,focusedRoomKeys:c,isMultiRoomBandActive:l,bandRoomCount:u,displayUnit:d,threshold:m,thresholdActive:h,allDinRefLines:p,statusBands:g,tempDelta:b,hasMinMax:x,hasHouseRoomBand:v,text:_,onToggleSeries:f,onToggleFocusRoom:y}=t,R=_.lang,S=s.length>1,C=!!b.gainPath,F=!!b.coolingPath,I=["intensive","frost","cross_vent"].filter(P=>g.some(G=>G.kind===P)),D=m!==null&&Number.isFinite(m)&&(i==="co2"||i==="humidity")?m:null;if(!S&&!l&&!v&&!C&&!F&&!x&&D===null&&p.length===0&&I.length===0)return w;let T=new Set(yt(s,a).map(P=>P.key)),k=new Set(c),H=T.size,L=ro(e),A=v?Ft(e,r,d):null,B=A&&A.count>=2?Qe(A.min,A.max,R,d,!1):"",U=D!==null?z(D,0,R):"",K=_.metricAriaLabel(i,e),he=S?_.t("series_toggle_aria",{series:K}):K;return M`
    <div class="mc-legend ${L}" role="group" aria-label=${he}>
      ${l?M`
              <span class="mc-leg-item">
                <span class="mc-swatch-minmax" aria-hidden="true"></span>
                <span>${_.t("focus_band_label",{count:u})}</span>
              </span>
              <span class="mc-leg-item">
                ${ft(Ke[i],"5 3")}
                <span>${_.t("focus_mean_label")}</span>
              </span>
            `:w}
      ${s.map(P=>{let G=l&&P.key.startsWith("room_"),pe=G?!k.has(P.key):!T.has(P.key),Q=Y(Ae(P,r,e,i,d).value),te=Q!==null?E(i,Q,R,d,o):"",Pe=_.seriesLabel(P),He=v&&(P.key===$e||P.key===Se)?M`
              <span class="mc-leg-item">
                <span class="mc-swatch-minmax" aria-hidden="true"></span>
                <span>
                  ${_.t(P.key===Se?"series_house_exhaust_range":"series_house_room_range")}
                </span>
                ${B?M`<span class="mc-leg-val"><bdi dir="ltr">${B}</bdi></span>`:w}
              </span>
            `:w;if(S){let bt=!G&&!pe&&H<=1;return M`
            <button
              type="button"
              class="mc-leg-btn ${pe?"is-hidden":""}"
              style="--mc-leg-color:${P.color}"
              aria-pressed=${pe?"false":"true"}
              ?disabled=${bt}
              @click=${()=>G&&y?y(P.key):f(P.key)}
            >
              ${ft(P.color,P.dash)}
              <span>${Pe}</span>
              ${te?M`<span class="mc-leg-val"><bdi dir="ltr">${te}</bdi></span>`:w}
            </button>
            ${He}
          `}return M`
          <span class="mc-leg-item">
            ${ft(P.color,P.dash)}
            <span>${Pe}</span>
            ${te?M`<span class="mc-leg-val"><bdi dir="ltr">${te}</bdi></span>`:w}
          </span>
          ${He}
        `})}
      ${C?M`
              <span class="mc-leg-item">
                <span class="mc-swatch-area" aria-hidden="true"></span>
                <span>${_.common("temp_gain")}</span>
                <mv-tooltip
                  text=${_.t("temp_gain_tooltip")}
                  label=${_.t("temp_gain_tooltip_aria")}
                ></mv-tooltip>
              </span>
            `:w}
      ${F?M`
              <span class="mc-leg-item">
                <span class="mc-swatch-area is-cooling" aria-hidden="true"></span>
                <span>${_.common("temp_cooling")}</span>
                <mv-tooltip
                  text=${_.t("temp_cooling_tooltip")}
                  label=${_.t("temp_cooling_tooltip_aria")}
                ></mv-tooltip>
              </span>
            `:w}
      ${x&&!v&&!l?M`
              <span class="mc-leg-item">
                <span class="mc-swatch-minmax" aria-hidden="true"></span>
                <span>
                  ${_.t(n==="30d"||n==="365d"?"series_minmax_daily":"series_minmax")}
                </span>
              </span>
            `:w}
      ${p.map(P=>{let G=`din_${P.key}`,pe=a.includes(G),Q=E("airflow",P.value,R,d),te=P.key==="fl"?"var(--mv-warn-accent, #f59e0b)":"var(--mv-recovery-accent, #10b981)";return M`
          <button
            type="button"
            class="mc-leg-btn ${pe?"is-hidden":""}"
            style="--mc-leg-color:${te}"
            aria-pressed=${pe?"false":"true"}
            title=${_.t(P.key==="fl"?"din_ref_fl_aria":"din_ref_nl_aria",{value:Q})}
            @click=${()=>f(G)}
          >
            ${ft(te,"4 4")}
            <span>${_.t(P.key==="fl"?"din_ref_fl":"din_ref_nl",{value:Q})}</span>
          </button>
        `})}
      ${I.map(P=>M`
          <span class="mc-leg-item">
            <span
              class="mc-swatch-status is-${P==="cross_vent"?"cross-vent":P}"
              aria-hidden="true"
            ></span>
            <span>${qi(P,_)}</span>
          </span>
        `)}
      ${D!==null?M`
              <span class="mc-leg-item">
                ${ft("var(--mc-color-threshold)","5 4")}
                <span>
                  ${_.t(i==="co2"?"threshold_co2":"threshold_humidity",{value:U})}
                </span>
                <mv-tooltip
                  text=${_.t(i==="co2"?h===!1?"threshold_tooltip_co2_inactive":"threshold_tooltip_co2":h===!1?"threshold_tooltip_humidity_inactive":"threshold_tooltip_humidity",{value:U})}
                  label=${_.t(i==="co2"?"threshold_tooltip_co2_aria":"threshold_tooltip_humidity_aria")}
                ></mv-tooltip>
              </span>
            `:w}
    </div>
  `}function no(t){let{uid:e,startMs:r,endMs:i,plotWidth:o,plotHeight:n,yDomain:s,finiteYTicks:a,finiteXTicks:c,finiteMidnights:l,tempDelta:u,minMaxPath:d,minMaxColor:m,thresholdY:h,thresholdActive:p,dinRefLines:g,statusBands:b,seriesItems:x,hoverX:v}=t,_=`mc-grad-gain-${e}`,f=`mc-grad-cool-${e}`,y=x.map((T,k)=>T.areaPath?`mc-grad-area-${e}-${k}-${zn(T.descriptor.key)}`:""),R=!!u.gainPath||!!u.coolingPath||y.some(T=>T.length>0),S=v!==null?v.toFixed(2):null,C=["intensive","frost","cross_vent"].filter(T=>b.some(k=>k.kind===T)),F=new Map(C.map((T,k)=>[T,k])),I=3.5,D=1.5;return M`
    <svg
      class="mc-plot-svg"
      viewBox="0 0 ${o} ${n}"
      direction="ltr"
      aria-hidden="true"
    >
      ${R?V`
              <defs>
                ${u.gainPath?V`
                        <linearGradient id=${_} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stop-color="var(--mv-recovery-color, #10b981)" stop-opacity="0.22" />
                          <stop offset="100%" stop-color="var(--mv-recovery-color, #10b981)" stop-opacity="0.05" />
                        </linearGradient>
                      `:w}
                ${u.coolingPath?V`
                        <linearGradient id=${f} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stop-color="var(--mv-supply-color, #0288d1)" stop-opacity="0.22" />
                          <stop offset="100%" stop-color="var(--mv-supply-color, #0288d1)" stop-opacity="0.05" />
                        </linearGradient>
                      `:w}
                ${x.map(({descriptor:T},k)=>{let H=y[k];return H?V`
                    <linearGradient id=${H} x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stop-color=${T.color} stop-opacity="0.18" />
                      <stop offset="100%" stop-color=${T.color} stop-opacity="0.02" />
                    </linearGradient>
                  `:w})}
              </defs>
            `:w}

      ${a.map(T=>{let k=J(T,s,n).toFixed(2);return V`
          <line
            x1="0"
            x2=${o}
            y1=${k}
            y2=${k}
            stroke="var(--divider-color, rgba(127, 127, 127, 0.2))"
            stroke-width="1"
            vector-effect="non-scaling-stroke"
          />
        `})}

      ${c.map(T=>{let k=_t(T.frac);if(k<=.02||k>=.98)return w;let H=(k*o).toFixed(2);return V`
          <line
            x1=${H}
            x2=${H}
            y1="0"
            y2=${n}
            stroke="var(--divider-color, rgba(127, 127, 127, 0.14))"
            stroke-width="1"
            stroke-dasharray="2 4"
            vector-effect="non-scaling-stroke"
          />
        `})}

      ${l.map(T=>{let k=(_t(T.frac)*o).toFixed(2);return V`
          <line
            x1=${k}
            x2=${k}
            y1="0"
            y2=${n}
            stroke="var(--secondary-text-color, #727272)"
            stroke-opacity="0.38"
            stroke-width="1"
            stroke-dasharray="3 3"
            vector-effect="non-scaling-stroke"
          />
        `})}

      ${u.gainPath?V`<path d=${u.gainPath} fill=${`url(#${_})`} stroke="none" />`:w}
      ${u.coolingPath?V`<path d=${u.coolingPath} fill=${`url(#${f})`} stroke="none" />`:w}
      ${d?V`<path d=${d} fill=${m} fill-opacity="0.18" stroke="none" />`:w}

      ${h!==null?V`
              <line
                x1="0"
                x2=${o}
                y1=${h.toFixed(2)}
                y2=${h.toFixed(2)}
                stroke="var(--mc-color-threshold)"
                stroke-opacity=${p===!1?"0.55":"1"}
                stroke-width="1.5"
                stroke-dasharray="5 4"
                vector-effect="non-scaling-stroke"
              />
            `:w}

      ${g.map(T=>V`
          <line
            x1="0"
            x2=${o}
            y1=${T.y.toFixed(2)}
            y2=${T.y.toFixed(2)}
            stroke=${T.key==="fl"?"var(--mv-warn-accent, #f59e0b)":"var(--mv-recovery-accent, #10b981)"}
            stroke-opacity="0.72"
            stroke-width="1.25"
            stroke-dasharray="4 4"
            vector-effect="non-scaling-stroke"
          />
        `)}

      ${b.map(T=>{let k=ee(T.startMs,r,i,o),H=ee(T.endMs,r,i,o),L=Math.min(o,Math.max(2,H-k)),A=Math.max(0,Math.min(k,o-L)),B=F.get(T.kind)??0,U=n-4.5-B*(I+D);return V`
          <rect
            class="mc-status-band is-${T.kind==="cross_vent"?"cross-vent":T.kind}"
            x=${A.toFixed(2)}
            y=${U.toFixed(2)}
            width=${L.toFixed(2)}
            height=${I.toFixed(1)}
            rx="1.5"
            fill=${qn(T.kind)}
            fill-opacity="0.95"
          />
        `})}

      ${x.map(({descriptor:T,linePath:k,areaPath:H},L)=>{let A=y[L];return V`
          ${H?V`<path d=${H} fill=${`url(#${A})`} stroke="none" />`:w}
          ${k?V`
                  <path
                    d=${k}
                    fill="none"
                    stroke=${T.color}
                    stroke-width=${T.strokeWidth??2}
                    stroke-dasharray=${T.dash||w}
                    stroke-linejoin="round"
                    stroke-linecap="round"
                    vector-effect="non-scaling-stroke"
                  />
                `:w}
        `})}

      ${S!==null?V`
              <line
                x1=${S}
                x2=${S}
                y1="0"
                y2=${n}
                stroke="var(--secondary-text-color, #727272)"
                stroke-width="1"
                stroke-dasharray="3 3"
                vector-effect="non-scaling-stroke"
              />
            `:w}
    </svg>
  `}function oo(t,e){let n=t.map(s=>({line:s,topPct:Math.max(8,Math.min(84,s.y/e*100))})).sort((s,a)=>s.topPct-a.topPct||(s.line.key==="nl"?-1:1));if(n.length===2&&n[1].topPct-n[0].topPct<14){let a=(n[0].topPct+n[1].topPct)/2,c=a-14/2,l=a+14/2;c<8?(c=8,l=Math.min(84,c+14)):l>84&&(l=84,c=Math.max(8,l-14)),n[0]={line:n[0].line,topPct:c},n[1]={line:n[1].line,topPct:l}}return n}function so(t){let{plotHeight:e,thresholdY:r,thresholdActive:i,thresholdBadgeText:o,dinRefLines:n,displayUnit:s,text:a,seriesItems:c,visibleSeries:l,yDomain:u,crosshair:d,hoverXPct:m,isNarrowPlot:h}=t,p=d!==null&&m!==null,g=p?[]:oo(n,e);return M`
    ${p?w:c.map(({descriptor:b,lastPoint:x})=>!x||!Number.isFinite(x.xPct)||!Number.isFinite(x.yPct)?w:M`
              <span
                class="mc-live-dot"
                style="left:${we(x.xPct).toFixed(2)}%;top:${we(x.yPct).toFixed(2)}%;background:${b.color}"
                aria-hidden="true"
              ></span>
            `)}

    ${!p&&r!==null&&o?M`
            <span
              class="mc-threshold-badge ${i===!1?"is-inactive":""}"
              style="top:${we(r/e*100).toFixed(2)}%"
              aria-hidden="true"
            >
              <bdi dir="ltr">${o}</bdi>
            </span>
          `:w}

    ${g.map(({line:b,topPct:x})=>{let v=E("airflow",b.value,a.lang,s);return M`
        <span
          class="mc-din-badge is-${b.key}"
          style="top:${x.toFixed(2)}%"
          aria-hidden="true"
        >
          <bdi dir="ltr">
            ${a.t(b.key==="fl"?"din_ref_fl":"din_ref_nl",{value:v})}
          </bdi>
        </span>
      `})}

    ${p?l.map(b=>{let x=d.sampledByKey.get(b.key)??null;if(x===null)return w;let v=we(J(x,u,e)/e*100);return M`
              <span
                class="mc-dot-marker"
                style="left:${we(m).toFixed(2)}%;top:${v.toFixed(2)}%;background:${b.color}"
                aria-hidden="true"
              ></span>
            `}):w}

    ${!h&&p?to(d,m,a):w}
  `}function ao(t){return M`
    <div class="mc-x-wrap" aria-hidden="true">
      <div class="mc-x-ticks">
        ${t.map(e=>M`
            <span
              class="mc-x-tick ${e.align==="end"?"is-end":""}"
              style="left:${(_t(e.frac)*100).toFixed(2)}%"
            ></span>
          `)}
      </div>
      <div class="mc-x-axis">
        ${t.map(e=>{let r=`is-${e.align}`,i=e.isSecondary?"is-quarter":"",o=e.align==="mid"?`left:${(_t(e.frac)*100).toFixed(2)}%`:"";return M`
            <span class="mc-x-lbl ${r} ${i}" style=${o||w}>
              ${e.label}
            </span>
          `})}
      </div>
    </div>
  `}function Zi(t){let{svgUid:e,meta:r,states:i,renderMetric:o,renderHumidityMode:n,renderHouseAirflowMode:s="total",seriesRange:a,activeSeries:c,hiddenSeries:l,focusedRoomKeys:u=[],geom:d,displayUnit:m,isNarrowPlot:h,isStale:p,isLoading:g,switchingTarget:b,hasMetaError:x,recorderUnavailable:v,seriesError:_,scrub:f,text:y,onRetrySeries:R,onToggleSeries:S,onToggleFocusRoom:C}=t,F=y.lang,I=Ke[o],D=d.isMultiRoomBandActive?I:d.showHouseRoomBand?"var(--mc-color-extract, var(--mv-extract-color, #f57c00))":d.visibleSeries[0]?.color??I;if(b&&x)return w;let T=b&&!x;if(v)return M`
      <div class="mc-empty-plot" role="status">
        <ha-icon icon="mdi:database-off-outline" aria-hidden="true"></ha-icon>
        <span>${y.t("recorder_unavailable")}</span>
      </div>
    `;if(_)return Ct(_,y.common("retry"),R);if((g||T)&&!d.hasPoints)return M`
      <div class="mc-skel-stage" role="status" aria-busy="true" aria-label=${y.common("loading")}>
        <div class="mv-skel-box mc-skel-plot"></div>
        <div class="mv-skel-box mc-skel-legend"></div>
      </div>
    `;if(!d.hasPoints)return M`
      <div class="mc-empty-plot" role="status">
        <ha-icon icon="mdi:chart-line-variant" aria-hidden="true"></ha-icon>
        <span>${y.t("no_data")}</span>
      </div>
    `;let{visibleSeries:k,startMs:H,endMs:L,plotWidth:A,plotHeight:B,threshold:U,thresholdY:K,thresholdActive:he,yDomain:P,yDecimals:G,widestTick:pe,anchorPoints:Q,tempDelta:te,minMaxPath:Pe,seriesItems:De,xTicks:He,midnightMarkers:bt,bounds:Ne}=d,We=f.hoverIdx!==null&&f.hoverIdx>=0&&f.hoverIdx<Q.length?f.hoverIdx:null,Le=We!==null?Y(Q[We].t):null,N=Le!==null?ee(Le,H,L,A):null,ae=N!==null?we(N/A*100):null,W=We!==null&&Le!==null?Jn({meta:r,renderMetric:o,renderHumidityMode:n,renderHouseAirflowMode:s,seriesRange:a,geom:d,hoverTimeMs:Le,hoverIdx:We,displayUnit:m,text:y}):null,nt=At(r)?y.t("title_house_compare"):y.t("title_house"),le=r.name.trim()||(r.scope==="house"?nt:y.t("title")),Yt=Ne!==null&&Number.isFinite(Ne.min)&&Number.isFinite(Ne.max)?y.t("aria_plot_with_bounds",{target:le,metric:y.metricAriaLabel(o,r),range:y.t(`range_${a}`),min:E(o,Ne.min,F,m,n),max:E(o,Ne.max,F,m,n)}):y.t("aria_plot",{target:le,metric:y.metricAriaLabel(o,r),range:y.t(`range_${a}`)}),an=f.hoverAnnounceLive&&W?[`${W.avgLabel?`${W.timeText} (${W.avgLabel})`:W.timeText}: ${W.rows.map(O=>`${O.label} ${O.formattedValue}`).join(", ")}`,W.extraLine].filter(Boolean).join(". "):"",Gt=Y(U),kr=K!==null&&Number.isFinite(K)?Math.max(0,Math.min(B,K)):null,ln=Gt!==null?E(o,Gt,F,m,n):"",cn=Vn(e),Mt=P.ticks.filter(O=>Number.isFinite(O)),Rr=He.filter(O=>Number.isFinite(O.frac)),Pr=bt.filter(O=>Number.isFinite(O.frac));return M`
    <div
      class="mc-chart-stage ${p?"is-stale":""}"
      aria-busy=${p?"true":"false"}
      style="--mc-accent:${I};--mc-minmax-color:${D}"
    >
      <div class="mc-plot-area">
        ${h&&W?eo(W,f.hoverPinnedByTouch,y,()=>f.clear()):w}
        <div class="mc-chart-shell">
          <span class="mc-y-unit" aria-hidden="true"><bdi dir="ltr">${m}</bdi></span>
          <div class="mc-plot-header" aria-hidden="true">
            ${W?w:Pr.map(O=>M`
                      <span
                        class="mc-midnight-lbl"
                        style="left:${(_t(O.frac)*100).toFixed(2)}%"
                      >
                        ${O.label}
                      </span>
                    `)}
          </div>
          <div class="mc-y-axis" aria-hidden="true">
            <span class="mc-y-sizer">${pe}</span>
            ${Mt.map((O,Hr)=>{let un=we(J(O,P,B)/B*100),dn=Mt.length>1?Hr===0?"is-bottom":Hr===Mt.length-1?"is-top":"":"";return M`
                <span class="mc-y-tick ${dn}" style="top:${un.toFixed(2)}%">
                  <bdi dir="ltr">${z(O,G,F)}</bdi>
                </span>
              `})}
          </div>

          <div
            class="mc-plot-wrap"
            tabindex="0"
            role="application"
            aria-roledescription=${y.t("plot_roledescription")}
            aria-label=${Yt}
            @pointerdown=${O=>f.handlePointerDown(O,Q,H,L)}
            @pointermove=${O=>f.handlePointerMove(O,Q,H,L)}
            @pointerup=${O=>f.handlePointerUp(O)}
            @pointerleave=${O=>f.handlePointerLeave(O)}
            @pointercancel=${O=>f.handlePointerCancel(O)}
            @blur=${()=>f.handleBlur()}
            @keydown=${O=>f.handlePlotKeydown(O,Q)}
          >
            ${no({uid:cn,startMs:H,endMs:L,plotWidth:A,plotHeight:B,yDomain:P,finiteYTicks:Mt,finiteXTicks:Rr,finiteMidnights:Pr,tempDelta:te,minMaxPath:Pe,minMaxColor:D,thresholdY:kr,thresholdActive:he,dinRefLines:d.dinRefLines,statusBands:d.statusBands,seriesItems:De,hoverX:N})}
            ${so({plotHeight:B,thresholdY:kr,thresholdActive:he,thresholdBadgeText:ln,dinRefLines:d.dinRefLines,displayUnit:m,text:y,seriesItems:De,visibleSeries:k,yDomain:P,crosshair:W,hoverXPct:ae,isNarrowPlot:h})}
          </div>
          <span class="mv-sr-only" aria-live="polite" aria-atomic="true">${an}</span>

          ${ao(Rr)}
        </div>
      </div>

      ${io({meta:r,states:i,renderMetric:o,renderHumidityMode:n,seriesRange:a,activeSeries:c,hiddenSeries:l,focusedRoomKeys:u,isMultiRoomBandActive:d.isMultiRoomBandActive,bandRoomCount:d.bandRoomCount,displayUnit:m,threshold:Gt,thresholdActive:he,allDinRefLines:d.allDinRefLines,statusBands:d.statusBands,tempDelta:te,hasMinMax:!!Pe,hasHouseRoomBand:d.showHouseRoomBand&&!!Pe,text:y,onToggleSeries:S,onToggleFocusRoom:C})}
    </div>
  `}var Ji=4,Qi=10,lo=55,en=10,tn=8,co=1.4;function gt(t){return typeof t.pointerId=="number"&&Number.isFinite(t.pointerId)?t.pointerId:null}function vt(t){return t.isTrusted&&!t.isPrimary}function uo(t){return typeof t=="object"&&t!==null&&"nodeType"in t}function Cr(t,e){if(!e)return!1;if(typeof t.composedPath=="function"){let r=t.composedPath();if(r.length>0)return r.includes(e)}return uo(t.target)&&e.contains(t.target)}var Vt=class{constructor(e,r){this._hoverIdx=null;this._hoverTimeMs=null;this._hoverPinnedByTouch=!1;this._hoverAnnounceLive=!1;this._touchGesture=null;this._activePointerId=null;this._capture=null;this._listeningDoc=null;this._listeningShadow=null;this._listeningWin=null;this._onOutsidePointerDown=e=>{vt(e)||this._isEventInsidePlotOrDock(e)||this.clear()};this._onOutsideFocusIn=e=>{this._isEventInsidePlotOrDock(e)||this.clear()};this._onPinnedEscape=e=>{if(!this._hoverPinnedByTouch)return;let r=this._host.shadowRoot,i=r?.querySelector(".mc-scrub-dock")??null,o=Cr(e,i)?r?.querySelector(".mc-plot-wrap")??null:null;e.preventDefault(),e.stopPropagation(),this.clear(),o?.focus()};this._onWindowResize=()=>{this._isNarrowPlot()||this.syncTooltipPosition()};this._host=e,this._isNarrowPlot=r,this._connected=typeof e.isConnected=="boolean"?e.isConnected:!0,this._escape=new Yr(e),e.addController(this)}get hoverIdx(){return this._hoverIdx}get hoverTimeMs(){return this._hoverTimeMs}get hoverPinnedByTouch(){return this._hoverPinnedByTouch}get hoverAnnounceLive(){return this._hoverAnnounceLive}hostConnected(){this._connected=!0,this._syncGlobalListeners()}hostUpdated(){if(this._hoverIdx===null)return;let e=this._host.shadowRoot;if(e&&!e.querySelector(".mc-plot-wrap")){this.clear(!1);return}this._isNarrowPlot()||this.syncTooltipPosition()}hostDisconnected(){this._connected=!1,this.clear(!1)}clear(e=!0){let r=this._hoverIdx!==null;this._hoverIdx=null,this._hoverTimeMs=null,this._hoverPinnedByTouch=!1,this._hoverAnnounceLive=!1,this._touchGesture=null,this._releasePointerCapture(),this._syncGlobalListeners(),r&&e&&this._host.requestUpdate()}handlePointerDown(e,r,i,o){if(vt(e)||e.button!==0)return;let n=gt(e);if(this._isOtherActivePointer(n))return;if(r.length===0){this.clear();return}let s=this._resolvePlotElement(e);if(!s)return;let a=this._resolvePointerIndex(e,s,r,i,o);if(a!==null){if(e.pointerType==="touch"){if(this._touchGesture&&this._touchGesture.pointerId!==n)return;this._touchGesture={phase:"pending",pointerId:n,startX:Number.isFinite(e.clientX)?e.clientX:0,startY:Number.isFinite(e.clientY)?e.clientY:0,target:s,tapIdx:a,anchorPoints:r,toggleOffOnTap:this._hoverPinnedByTouch&&this._hoverIdx===a};return}this._touchGesture=null,n!==null&&this._acquirePointerCapture(s,n),this._setHoverState(a,r,!1,!1)}}handlePointerMove(e,r,i,o){if(vt(e))return;let n=gt(e);if(this._isOtherActivePointer(n))return;let s=e.pointerType==="touch";if(s){if(e.buttons===0)return;let l=this._touchGesture;if(!l||l.pointerId!==null&&n!==null&&l.pointerId!==n||l.phase==="scrolling")return;if(l.phase==="pending"){let u=Number.isFinite(e.clientX)?e.clientX:l.startX,d=Number.isFinite(e.clientY)?e.clientY:l.startY,m=Math.abs(u-l.startX),h=Math.abs(d-l.startY);if(h>tn&&h>=m){l.phase="scrolling";return}if(m<=tn||m<=h*co)return;l.phase="scrubbing",n!==null&&this._acquirePointerCapture(l.target,n)}}else{if(e.buttons>0&&(e.buttons&1)===0)return;e.buttons===0&&this._activePointerId!==null&&this._releasePointerCapture()}if(r.length===0){this.clear();return}let a=this._resolvePlotElement(e);if(!a)return;let c=this._resolvePointerIndex(e,a,r,i,o);c!==null&&(s?this._setHoverState(c,r,!0,!1):(this._touchGesture=null,this._setHoverState(c,r,!1,!1)))}handlePointerUp(e){if(vt(e))return;let r=gt(e);if(!this._isOtherActivePointer(r)){if(this._releasePointerCapture(),e.pointerType==="touch"){let i=this._touchGesture;if(i&&i.pointerId!==null&&r!==null&&i.pointerId!==r||(this._touchGesture=null,!i||i.phase==="scrolling"))return;i.phase==="pending"&&(i.toggleOffOnTap?this.clear():i.tapIdx>=0&&i.tapIdx<i.anchorPoints.length&&this._setHoverState(i.tapIdx,i.anchorPoints,!0,!0));return}this._touchGesture=null}}handlePointerCancel(e){if(e){if(vt(e))return;let r=gt(e);if(this._isOtherActivePointer(r))return;if(e.pointerType==="touch"){let i=this._touchGesture;if(i&&i.pointerId!==null&&r!==null&&i.pointerId!==r||(this._touchGesture=null,i&&i.phase!=="scrubbing"))return}}this.clear()}handlePointerLeave(e){if(e.pointerType==="touch")return;let r=gt(e);this._isOtherActivePointer(r)||this.clear()}handleBlur(){this._hoverPinnedByTouch||this.clear()}handlePlotKeydown(e,r){if(e.defaultPrevented||e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;if(e.key==="Escape"){!e.shiftKey&&this._hoverIdx!==null&&(e.preventDefault(),e.stopPropagation(),this.clear());return}if(r.length===0){this.clear();return}let i=r.length-1,o=this._hoverIdx!==null&&this._hoverIdx<=i?this._hoverIdx:null,n=null;if(e.key==="Home"&&!e.shiftKey)n=0;else if(e.key==="End"&&!e.shiftKey)n=i;else if(e.key==="ArrowLeft"){let s=e.shiftKey?en:1;n=o===null?i:Math.max(0,o-s)}else if(e.key==="ArrowRight"){let s=e.shiftKey?en:1;n=o===null?0:Math.min(i,o+s)}n!==null&&(e.preventDefault(),this._touchGesture=null,this._releasePointerCapture(),this._setHoverState(n,r,!1,!0))}syncTooltipPosition(){let e=this._host.shadowRoot,r=e?.querySelector(".mc-plot-wrap"),i=e?.querySelector(".mc-tooltip");if(!r||!i)return;let o=r.getBoundingClientRect().width,n=i.getBoundingClientRect().width;if(!Number.isFinite(o)||o<=0||!Number.isFinite(n)||n<=0)return;let s=i.dataset.hoverX?.trim()??"";if(!s)return;let a=Number(s);if(!Number.isFinite(a))return;let c=Math.max(0,Math.min(100,a)),l=c/100*o,u=Math.max(0,Math.floor(o-n-Ji)),d=Math.min(Ji,u);if(c>lo){let m=Math.round(o-l+Qi),h=Math.max(d,Math.min(u,m));i.style.right=`${h}px`,i.style.left="auto"}else{let m=Math.round(l+Qi),h=Math.max(d,Math.min(u,m));i.style.left=`${h}px`,i.style.right="auto"}}_isOtherActivePointer(e){return this._activePointerId!==null&&e!==null&&e!==this._activePointerId}_setHoverState(e,r,i,o){let n=r[e].t,s=this._hoverIdx!==e||this._hoverTimeMs!==n||this._hoverPinnedByTouch!==i||this._hoverAnnounceLive!==o;this._hoverIdx=e,this._hoverTimeMs=n,this._hoverPinnedByTouch=i,this._hoverAnnounceLive=o,this._syncGlobalListeners(),s&&this._host.requestUpdate()}_resolvePlotElement(e){let r=e.currentTarget;return r&&typeof r.getBoundingClientRect=="function"?r:this._host.shadowRoot?.querySelector(".mc-plot-wrap")??null}_resolvePointerIndex(e,r,i,o,n){if(!Number.isFinite(o)||!Number.isFinite(n)||n<o)return null;let s=r.getBoundingClientRect();if(!Number.isFinite(s.width)||s.width<=0||!Number.isFinite(s.left)||!Number.isFinite(e.clientX))return null;let a=Math.max(0,Math.min(1,(e.clientX-s.left)/s.width)),c=o+a*(n-o);return Number.isFinite(c)?wi(i,c):null}_acquirePointerCapture(e,r){if(!(this._capture?.target===e&&this._capture.pointerId===r)&&(this._releasePointerCapture(),this._activePointerId=r,typeof e.setPointerCapture=="function"))try{e.setPointerCapture(r),this._capture={target:e,pointerId:r}}catch{this._capture=null}}_releasePointerCapture(){let e=this._capture;if(this._capture=null,this._activePointerId=null,!e)return;let{target:r,pointerId:i}=e;try{(typeof r.hasPointerCapture!="function"||r.hasPointerCapture(i))&&typeof r.releasePointerCapture=="function"&&r.releasePointerCapture(i)}catch{}}_resolveDocument(){return this._host.ownerDocument??(typeof document<"u"?document:null)}_resolveWindow(e){return e?.defaultView??(typeof window<"u"?window:null)}_isEventInsidePlotOrDock(e){let r=this._host.shadowRoot,i=r?.querySelector(".mc-plot-wrap")??null,o=r?.querySelector(".mc-scrub-dock")??null;return Cr(e,i)||Cr(e,o)}_detachPinnedDocListeners(){let e=this._listeningDoc;e&&(this._listeningDoc=null,e.removeEventListener("pointerdown",this._onOutsidePointerDown,!0),e.removeEventListener("focusin",this._onOutsideFocusIn,!0));let r=this._listeningShadow;r&&(this._listeningShadow=null,r.removeEventListener("focusin",this._onOutsideFocusIn,!0))}_detachResizeListener(){let e=this._listeningWin;e&&(this._listeningWin=null,e.removeEventListener("resize",this._onWindowResize))}_syncGlobalListeners(){if(!this._connected){this._detachPinnedDocListeners(),this._detachResizeListener(),this._escape.sync(this._hoverPinnedByTouch,this._onPinnedEscape);return}let e=this._resolveDocument(),r=this._host.shadowRoot;this._hoverPinnedByTouch&&e?(this._listeningDoc!==e||this._listeningShadow!==r)&&(this._detachPinnedDocListeners(),e.addEventListener("pointerdown",this._onOutsidePointerDown,!0),e.addEventListener("focusin",this._onOutsideFocusIn,!0),this._listeningDoc=e,r&&(r.addEventListener("focusin",this._onOutsideFocusIn,!0),this._listeningShadow=r)):this._detachPinnedDocListeners(),this._escape.sync(this._hoverPinnedByTouch,this._onPinnedEscape);let i=this._hoverIdx!==null?this._resolveWindow(e):null;i?this._listeningWin!==i&&(this._detachResizeListener(),i.addEventListener("resize",this._onWindowResize,{passive:!0}),this._listeningWin=i):this._detachResizeListener()}};var Sr=36e5,rn=6e4,mo=6;function ho(t,e,r,i,o,n,s,a){return JSON.stringify([t,e,r,i,o,n.map(c=>[c.key,c.entityId]),s,a])}function po(t,e,r,i,o,n,s,a,c,l){let u=new Date(o).toISOString(),d=new Date(n).toISOString();if(be(i)){let g=[...new Set(s.map(f=>f.entityId))],b=i==="30d"||i==="365d",x=b?"day":"hour",v=b?Rt:Xe,_={type:"recorder/statistics_during_period",start_time:u,end_time:d,statistic_ids:g,period:x,types:["mean","min","max","state"]};return l&&(_.units=l),{wsMsg:_,parse:f=>{let y={};for(let{key:R,entityId:S}of s)X(y,R,pi(f,S,v));return{map:y,statusBands:[]}}}}let m=r==="airflow"?a?.intensive??[]:[],h=r==="airflow"?a?.frost_protection_active??[]:[],p=[...new Set([...s.map(g=>g.entityId),...m,...h])];return{wsMsg:{type:"history/history_during_period",start_time:u,end_time:d,entity_ids:p,include_start_time_state:!0,minimal_response:!0,no_attributes:!0,significant_changes_only:!1},parse:g=>{let b={},x={};for(let{key:_,entityId:f}of s){let y=$(e,f)?.attributes?.unit_of_measurement,R=typeof y=="string"&&y.trim()?C=>fr(r,C,y,c):void 0,S=hi(g,f,o,R);X(x,_,S),X(b,_,hr(S,ut))}let v=[];if(r==="airflow"){let _=m.flatMap(C=>yr(g,C,o,n)),f=h.flatMap(C=>yr(g,C,o,n)),y=tt("frost",f),R=[...gr($(x,"supply_air_flow"),$(x,"extract_air_flow"),o,n)];if(t.scope==="house")for(let C of ke(t))!C.entities.supply_air_flow||!C.entities.extract_air_flow||R.push(...gr($(x,`room_supply_${C.key}`),$(x,`room_extract_${C.key}`),o,n));let S=Bi("cross_vent",tt("cross_vent",R),y);v.push(...tt("intensive",_),...y,...S)}return{map:b,statusBands:v}}}}var zt=class{constructor(e,r){this._cache=new Map;this._seriesMap={};this._statusBands=[];this._recorderUnavailable=!1;this._seriesError=null;this._seriesMetric="airflow";this._seriesHumidityMode="rh";this._seriesRange="24h";this._seriesTargetKey="";this._fetchedSeriesKey="";this._inFlightSeriesKey="";this._seriesSeq=0;this._lastDisplayUnitContext="";this._lastDisplayUnitSig="";this._host=e,this._cb=r;let i=Date.now();this._windowEndMs=i,this._windowStartMs=i-Pt[this._seriesRange]*Sr,this._seriesWindowEndMs=this._windowEndMs,this._seriesWindowStartMs=this._windowStartMs,this._connected=typeof e.isConnected=="boolean"?e.isConnected:!0,this._poll=new Zr(e),e.addController(this)}get seriesMap(){return this._seriesMap}get statusBands(){return this._statusBands}get windowStartMs(){return this._windowStartMs}get windowEndMs(){return this._windowEndMs}get seriesWindowStartMs(){return this._seriesWindowStartMs}get seriesWindowEndMs(){return this._seriesWindowEndMs}get loadingSeries(){return this._inFlightSeriesKey!==""}get recorderUnavailable(){return this._recorderUnavailable}get seriesError(){return this._seriesError}get seriesMetric(){return this._seriesMetric}get seriesHumidityMode(){return this._seriesHumidityMode}get seriesRange(){return this._seriesRange}get seriesTargetKey(){return this._seriesTargetKey}_resolvedNowMs(){let e=this._cb.serverNowMs();return Number.isFinite(e)?e:Date.now()}_readCache(e,r){let i=this._cache.get(e);return i?r-i.cachedAtMs>=cr?(this._cache.delete(e),null):(this._cache.delete(e),this._cache.set(e,i),i):null}_writeCache(e,r){if(this._cache.delete(e),this._cache.size>=mo)for(let i of this._cache.keys()){this._cache.delete(i);break}this._cache.set(e,r)}_resolveDisplayUnitInfo(e,r,i,o,n,s){let a=Ze(e,i,o.states,n,o.config?.unit_system?.temperature,s,o.config?.unit_system?.volume),c=be(r)?vi(e,i,o.states,n,s):void 0;return{displayUnit:a,statUnits:c,signature:c?`${a}\0${JSON.stringify(c)}`:a}}_commitSeriesState(e){this._fetchedSeriesKey=e.seriesError!==null?"":e.seriesKey,this._inFlightSeriesKey="",this._seriesMetric=e.metric,this._seriesHumidityMode=e.humidityMode,this._seriesRange=e.range,this._seriesTargetKey=e.targetKey,this._windowStartMs=e.startMs,this._windowEndMs=e.endMs,this._seriesWindowStartMs=e.startMs,this._seriesWindowEndMs=e.endMs,this._seriesMap=e.seriesMap,this._statusBands=e.statusBands,this._recorderUnavailable=e.recorderUnavailable,this._seriesError=e.seriesError,this._cb.onSeriesChanged()}hostConnected(){if(this._connected=!0,this._poll.ensure(()=>{this._cb.getMeta()?.found&&!this.loadingSeries&&this.fetchSeries(!0)},cr,{pauseWhenHidden:!0,onVisible:()=>{!this._cb.getMeta()?.found||this.loadingSeries||this._resolvedNowMs()-this._seriesWindowEndMs>=rn&&this.fetchSeries(!0)}}),this._cb.getMeta()?.found&&!this.loadingSeries){let e=this._fetchedSeriesKey!==""&&this._resolvedNowMs()-this._seriesWindowEndMs>=rn;this.fetchSeries(e||this._seriesError!==null)}}hostDisconnected(){this._connected=!1,this._seriesSeq+=1,this._inFlightSeriesKey="",this._windowStartMs=this._seriesWindowStartMs,this._windowEndMs=this._seriesWindowEndMs,this._poll.stop()}reset(e){this._seriesSeq+=1,this._cache.clear(),this._seriesMap={},this._statusBands=[],this._fetchedSeriesKey="",this._inFlightSeriesKey="",this._lastDisplayUnitContext="",this._lastDisplayUnitSig="",e?.clearTargetKey&&(this._seriesTargetKey=""),this._windowStartMs=this._seriesWindowStartMs,this._windowEndMs=this._seriesWindowEndMs,this._recorderUnavailable=!1,this._seriesError=null,this._cb.onSeriesChanged(),this._host.requestUpdate()}clearForRetry(){this._seriesSeq+=1,this._cache.clear(),this._seriesError=null,this._recorderUnavailable=!1,this._fetchedSeriesKey="",this._inFlightSeriesKey="",this._windowStartMs=this._seriesWindowStartMs,this._windowEndMs=this._seriesWindowEndMs,this._host.requestUpdate()}syncDisplayUnit(e){if(!this._connected)return;let r=this._cb.getMeta();if(!r?.found)return;let i=this._cb.getMetric(),o=this._cb.getRange(),n=this._cb.getEffectiveHumidityMode(r),s=this._cb.getEffectiveHouseAirflowMode?.(r)??"total",a=`${i}|${n}|${s}|${o}`,{signature:c}=this._resolveDisplayUnitInfo(i,o,r,e,n,s),l=this._lastDisplayUnitContext===a&&c!==this._lastDisplayUnitSig;this._lastDisplayUnitContext=a,this._lastDisplayUnitSig=c,l&&this.fetchSeries(!1)}async fetchSeries(e){if(!this._connected)return;let r=this._cb.getHass(),i=this._cb.getMeta();if(!r||typeof r.callWS!="function"||!i?.found)return;let o=this._cb.getMetric(),n=this._cb.getRange(),s=this._cb.getEffectiveHumidityMode(i),a=this._cb.getEffectiveHouseAirflowMode?.(i)??"total",c=ht(o,i,s,a),l=o==="airflow"&&!be(n)?[...i.status_entities?.intensive??[],...i.status_entities?.frost_protection_active??[]]:[],u=i.unit_key??"",d=`${i.scope}|${u}`,{displayUnit:m,statUnits:h,signature:p}=this._resolveDisplayUnitInfo(o,n,i,r,s,a);this._lastDisplayUnitContext=`${o}|${s}|${a}|${n}`,this._lastDisplayUnitSig=p;let g=ho(i.scope,u,o,s,n,c,l,p);if(c.length===0){if(!e&&g===this._fetchedSeriesKey&&!this.loadingSeries)return;let S=this._resolvedNowMs(),C=S-Pt[n]*Sr;this._seriesSeq+=1,this._commitSeriesState({seriesKey:g,metric:o,humidityMode:s,range:n,targetKey:d,startMs:C,endMs:S,seriesMap:{},statusBands:[],recorderUnavailable:!1,seriesError:null}),this._host.requestUpdate();return}if(this._seriesError!==null&&(this._fetchedSeriesKey=""),!e&&g===this._fetchedSeriesKey){if(this._inFlightSeriesKey===g)return;this._inFlightSeriesKey!==""&&(this._seriesSeq+=1,this._inFlightSeriesKey="",this._windowStartMs=this._seriesWindowStartMs,this._windowEndMs=this._seriesWindowEndMs,this._host.requestUpdate());return}if(!e&&g===this._inFlightSeriesKey)return;let b=this._resolvedNowMs();if(!e){let S=this._readCache(g,b);if(S){this._seriesSeq+=1,this._cb.onBeforeFetch(),this._commitSeriesState({seriesKey:g,metric:o,humidityMode:s,range:n,targetKey:d,startMs:S.startMs,endMs:S.endMs,seriesMap:S.seriesMap,statusBands:S.statusBands,recorderUnavailable:!1,seriesError:null}),this._host.requestUpdate();return}}this._inFlightSeriesKey=g;let x=++this._seriesSeq;this._recorderUnavailable=!1,this._seriesError=null;let v=b,_=v-Pt[n]*Sr;this._windowStartMs=_,this._windowEndMs=v,this._cb.onBeforeFetch(),this._host.requestUpdate();let f=po(i,r.states,o,n,_,v,c,i.status_entities,m,h),y;try{let S=await r.callWS(f.wsMsg);if(x!==this._seriesSeq)return;let C=f.parse(S);y={ok:!0,map:C.map,statusBands:C.statusBands}}catch(S){if(x!==this._seriesSeq)return;y={ok:!1,err:S}}let R={seriesKey:g,metric:o,humidityMode:s,range:n,targetKey:d,startMs:_,endMs:v};if(y.ok)this._writeCache(g,{seriesMap:y.map,statusBands:y.statusBands,startMs:_,endMs:v,cachedAtMs:v}),this._commitSeriesState({...R,seriesMap:y.map,statusBands:y.statusBands,recorderUnavailable:!1,seriesError:null});else{let S=Ri(y.err);this._cache.delete(g),this._commitSeriesState({...R,seriesMap:{},statusBands:[],recorderUnavailable:S,seriesError:S?null:wt(y.err,void 0,this._cb.getLang())})}this._host.requestUpdate()}};var nn=Dr`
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
  .mc-airflow-mode .mv-seg-btn,
  .mc-focus-mode .mv-seg-btn {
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
    max-height: 156px;
    overflow-y: auto;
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

  .mc-scrub-more {
    font-size: var(--mv-font-s);
    font-weight: 500;
    color: var(--mv-subtle-muted);
    white-space: nowrap;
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

  .mc-plot-header {
    grid-column: 2;
    grid-row: 1;
    position: relative;
    height: 16px;
    pointer-events: none;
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
    top: 0;
    transform: translateX(-50%);
    padding: 1px 6px;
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
    max-height: calc(var(--mc-plot-height) - 12px);
    overflow-y: auto;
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

  .mc-tt-more {
    color: var(--mv-subtle-muted);
    font-weight: 500;
    font-variant-numeric: tabular-nums;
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

  @container (max-width: 440px) {
    .mc-x-lbl.is-quarter {
      display: none;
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
`;var sn=["6h","24h","7d","30d","365d"],fo=new Set(["airflow","temp","co2","voc","humidity","hrv","thermal"]),_o=new Set(sn),yo=0;function Tr(t){let e=t?.config;return typeof e?.time_zone=="string"?e.time_zone:void 0}function go(t){return typeof t=="string"&&fo.has(t)}function vo(t){return typeof t=="string"&&_o.has(t)}function bo(t){return t==="summary"||t==="rooms"}function Mo(t){return t==="total"||t==="rooms"}function xo(t){if(!("detail"in t))return null;let e=t.detail;if(!e||typeof e!="object")return null;let r=e,i=typeof r.unitKey=="string"?r.unitKey.trim():"";return i?{unitKey:i,scroll:r.scroll!==!1}:null}var on=class extends Jr{constructor(){super({subscribeType:Zt.subscribeClimateHistoryMeta,fallbackType:Zt.climateHistoryMeta,initialConfig:{}});this._listeningWin=null;this._lastWatchKey="";this._lastActiveWatchKey="";this._lastLang=null;this._metricChosenByUser=!1;this._hiddenSeriesInitialized=!1;this._focusInitializedKey="";this._cachedMetaRef=null;this._cachedWatchEntityIds=[];this._plotCache=null;this._onExternalSelectUnit=r=>{if(this._config.show_unit_selector!==!0)return;let i=xo(r);if(!(!i||!(this._widget.data?.available_units??[]).some(n=>n.key===i.unitKey))&&(this._selectTarget(i.unitKey),i.scroll&&typeof this.scrollIntoView=="function")){let n=this._listeningWin??this._resolveWindow(),s=typeof n?.matchMedia=="function"&&n.matchMedia("(prefers-reduced-motion: reduce)").matches;this.scrollIntoView({behavior:s?"auto":"smooth",block:"nearest"})}};this._svgUid=++yo,this._metric="airflow",this._humidityMode="rh",this._houseTempMode="summary",this._houseAirflowMode="total",this._multiRoomDisplayMode="band",this._focusedRoomKeys=[],this._range="24h",this._selectedTarget=null,this._switchingTarget=!1,this._hiddenSeries=[],this._liveTick=0,this._tabTick=0,this._plotWidth=0,this._plotHeight=0,this._isNarrowPlot=!1,this._isWideHeader=!1,this._scrub=new Vt(this,()=>this._isNarrowPlot),this._series=new zt(this,{getHass:()=>this._widget.hass,getMeta:()=>this._widget.data,getMetric:()=>this._metric,getRange:()=>this._range,getEffectiveHumidityMode:r=>this._effectiveHumidityMode(r),getEffectiveHouseAirflowMode:r=>this._effectiveHouseAirflowMode(r),getLang:()=>this._lang(),serverNowMs:()=>this._widget.serverNowMs(),onBeforeFetch:()=>this._scrub.clear(!1),onSeriesChanged:()=>{this._plotCache=null}}),new qr(this,r=>{this._isNarrowPlot=r<480,this._isWideHeader=r>=680,this._syncPlotDimensions()})}static{this._meta=Fr("meltem-climate-chart-card")}static{this.styles=[Kr,Wr,Ur,Vr,zr,Br,Or,nn]}static{this.properties={_metric:{state:!0},_humidityMode:{state:!0},_houseTempMode:{state:!0},_houseAirflowMode:{state:!0},_multiRoomDisplayMode:{state:!0},_focusedRoomKeys:{state:!0},_range:{state:!0},_selectedTarget:{state:!0},_switchingTarget:{state:!0},_hiddenSeries:{state:!0},_liveTick:{state:!0},_tabTick:{state:!0},_plotWidth:{state:!0},_plotHeight:{state:!0},_isNarrowPlot:{state:!0},_isWideHeader:{state:!0}}}_syncPlotDimensions(){let r=this.shadowRoot?.querySelector(".mc-plot-wrap");if(!r)return;let i=r.getBoundingClientRect();if(Number.isFinite(i.width)&&i.width>0&&Number.isFinite(i.height)&&i.height>0){let o=Math.round(i.width),n=Math.round(i.height);o!==this._plotWidth&&(this._plotWidth=o),n!==this._plotHeight&&(this._plotHeight=n)}}_resolveWindow(){return this.ownerDocument?.defaultView??(typeof window<"u"?window:null)}_detachExternalSelectListener(){let r=this._listeningWin;r&&(this._listeningWin=null,r.removeEventListener(Jt,this._onExternalSelectUnit))}_metaTargetValue(r){return r?.found?r.scope==="house"?se:r.unit_key?.trim()??"":""}_isTargetConfigChange(r,i){return i.show_unit_selector!==!0&&this._selectedTarget!==null||r.scope!==i.scope||r.unit!==i.unit||r.entity!==i.entity}connectedCallback(){super.connectedCallback();let r=this._resolveWindow();r&&this._listeningWin!==r&&(this._detachExternalSelectListener(),r.addEventListener(Jt,this._onExternalSelectUnit),this._listeningWin=r),this._selectedTarget!==null&&this._widget.hass&&this._metaTargetValue(this._widget.data)!==this._selectedTarget&&(this._switchingTarget=!0)}disconnectedCallback(){super.disconnectedCallback(),this._detachExternalSelectListener(),this._switchingTarget=!1}_normalizeConfig(r){return{type:rr(r.type),scope:r.scope==="room"||r.scope==="house"?r.scope:void 0,unit:er(r.unit),entity:er(r.entity),default_metric:go(r.default_metric)?r.default_metric:void 0,default_range:vo(r.default_range)?r.default_range:void 0,default_house_temp_mode:bo(r.default_house_temp_mode)?r.default_house_temp_mode:void 0,default_house_airflow_mode:Mo(r.default_house_airflow_mode)?r.default_house_airflow_mode:void 0,show_header:st(r.show_header),show_unit_selector:st(r.show_unit_selector),show_profile_badge:st(r.show_profile_badge),compact_title:st(r.compact_title),language:rr(r.language)}}_configResetAction(r,i,o){return this._isTargetConfigChange(r,i)?"clear":super._configResetAction(r,i,o)}_resolveStorage(){try{return this.ownerDocument?.defaultView?.localStorage??globalThis.localStorage??null}catch{return null}}_prefsScope(r=this._config){return this._selectedTarget===se?"house":this._selectedTarget?"room":r.scope==="house"?"house":r.scope==="room"||r.unit||r.entity?"room":"house"}_saveViewPrefs(r){Wi(this._resolveStorage(),this._prefsScope(),r)}_onConfigChanged(r,i,o){let n=this._metric,s=this._range,a=this._houseAirflowMode,c=this._isTargetConfigChange(r,i);if(!o||c){let l=vr(this._resolveStorage(),this._prefsScope(i));this._metric=l.metric??i.default_metric??"airflow",this._range=l.range??i.default_range??"24h",this._humidityMode=l.humidityMode??"rh",this._houseTempMode=l.houseTempMode??i.default_house_temp_mode??"summary",this._houseAirflowMode=l.houseAirflowMode??i.default_house_airflow_mode??"total",this._metricChosenByUser=!!l.metric,this._hiddenSeriesInitialized=!1,this._hiddenSeries=[]}else{let l=i.default_metric!==r.default_metric,u=i.default_house_temp_mode!==r.default_house_temp_mode,d=i.default_house_airflow_mode!==r.default_house_airflow_mode;u&&(this._houseTempMode=i.default_house_temp_mode??"summary"),d&&(this._houseAirflowMode=i.default_house_airflow_mode??"total"),l&&(this._metric=i.default_metric??"airflow",this._metricChosenByUser=!1),(l||u||d)&&(this._hiddenSeries=qe(this._metric,this._widget.data,this._effectiveHouseTempMode(this._widget.data)),(u||d)&&(this._plotCache=null,this._scrub.clear())),i.default_range!==r.default_range&&(this._range=i.default_range??"24h")}if(c)this._scrub.clear(),this._selectedTarget=null,this._switchingTarget=!1,this._plotCache=null,this._series.reset({clearTargetKey:!0});else if(this._widget.data?.found){let l=Ie(this._widget.data);l.length>0&&!l.includes(this._metric)&&(this._metric=l[0],this._hiddenSeries=qe(this._metric,this._widget.data,this._effectiveHouseTempMode(this._widget.data))),(this._metric!==n||this._range!==s||this._metric==="airflow"&&this._houseAirflowMode!==a)&&(this._plotCache=null,this._scrub.clear(),this._series.fetchSeries(!1))}this._syncEffectiveLang()}_syncEffectiveLang(){let r=this._lang(),i=this._lastLang!==null&&r!==this._lastLang;return this._lastLang=r,i&&(this._plotCache=null),i}_onHassChanged(r,i){if(!i){this._lastWatchKey="",this._lastActiveWatchKey="",this._lastLang=null,this._switchingTarget=!1,this._plotCache=null,this._scrub.clear(!1),this._series.loadingSeries&&this._series.clearForRetry();return}let o=this._syncEffectiveLang(),n=this._activePlotWatchKey(),s=this._watchKey();n!==this._lastActiveWatchKey?(this._lastActiveWatchKey=n,this._lastWatchKey=s,this._liveTick+=1,this._series.syncDisplayUnit(i)):s!==this._lastWatchKey?(this._lastWatchKey=s,this._tabTick+=1):o&&this.requestUpdate()}_wsParams(){let r=super._wsParams();return this._selectedTarget===se?(r.scope="house",r):this._selectedTarget?(r.scope="room",r.unit=this._selectedTarget,r):(this._config.scope&&(r.scope=this._config.scope),this._config.unit&&(r.unit=this._config.unit),this._config.entity&&(r.entity_id=this._config.entity),r)}_effectiveHumidityMode(r){return Ue(r)&&(this._humidityMode==="abs"||!mt(r))?"abs":"rh"}_effectiveHouseTempMode(r){return It(r)?this._houseTempMode:"summary"}_effectiveHouseAirflowMode(r){return Ht(r)?this._houseAirflowMode:"total"}_watchEntityIds(){let r=this._widget.data??null;if(r!==this._cachedMetaRef){this._cachedMetaRef=r;let i=new Set,o=[],n=s=>{if(s)for(let a of Object.keys(s).sort()){let c=s[a];c&&!i.has(c)&&(i.add(c),o.push(c))}};n(r?.entities);for(let s of r?.compare_units??[])n(s.entities);this._cachedWatchEntityIds=o}return this._cachedWatchEntityIds}_activePlotWatchKey(){let r=this._widget.hass;if(!r)return"";let i=r.config?.unit_system?.temperature??"",o=r.config?.unit_system?.volume??"",n=Tr(r)??"",s=this._widget.data??null,a=r.states,c=`unit:${i}|vol:${o}|tz:${n}`;if(!s?.found||!a)return c;let l=this._effectiveHumidityMode(s),u=this._effectiveHouseAirflowMode(s),d=ht(this._metric,s,l,u),m=new Set,h=[];for(let g of d)g.entityId&&!m.has(g.entityId)&&(m.add(g.entityId),h.push(g.entityId));if(this._metric==="airflow"&&s.entities.airflow_balance){let g=s.entities.airflow_balance;m.has(g)||(m.add(g),h.push(g))}h.sort();let p=c;for(let g=0;g<h.length;g+=1){let b=h[g],x=Object.hasOwn(a,b)?a[b]:void 0,v=x?.attributes?.unit_of_measurement;p+=`|${x?.state??""}@${typeof v=="string"?v:""}`}return p}_watchKey(){let r=this._widget.hass;if(!r)return"";let i=r.config?.unit_system?.temperature??"",o=r.config?.unit_system?.volume??"",n=Tr(r)??"",s=r.states,a=this._watchEntityIds(),c=`unit:${i}|vol:${o}|tz:${n}`;if(!s||a.length===0)return i||o||n?c:"";let l=c;for(let u=0;u<a.length;u+=1){let d=a[u],m=Object.hasOwn(s,d)?s[d]:void 0,h=m?.attributes?.unit_of_measurement;l+=`|${m?.state??""}@${typeof h=="string"?h:""}`}return l}_onPayload(r){if(this._switchingTarget=!1,this._lastWatchKey=this._watchKey(),this._lastActiveWatchKey=this._activePlotWatchKey(),this._syncEffectiveLang(),!r.found){this._hiddenSeries=[],this._hiddenSeriesInitialized=!1,this._plotCache=null,this._scrub.clear(!1),this._series.reset({clearTargetKey:!0});return}let i=this._metric,o=this._humidityMode,n=this._houseTempMode,s=this._houseAirflowMode,a=Ie(r);if(a.length===0){this._hiddenSeries=[],this._hiddenSeriesInitialized=!1,this._plotCache=null,this._scrub.clear(!1),this._series.reset({clearTargetKey:!0});return}a.includes(this._metric)?!this._metricChosenByUser&&this._config.default_metric&&a.includes(this._config.default_metric)&&(this._metric=this._config.default_metric):this._metric=a[0],this._humidityMode==="abs"&&!Ue(r)&&(this._humidityMode="rh"),this._houseTempMode==="rooms"&&!It(r)&&(this._houseTempMode="summary"),this._houseAirflowMode==="rooms"&&!Ht(r)&&(this._houseAirflowMode="total");let c=this._effectiveHouseTempMode(r),l=this._effectiveHouseAirflowMode(r);if(!this._hiddenSeriesInitialized||this._metric!==i||this._humidityMode!==o||this._houseTempMode!==n||this._houseAirflowMode!==s)this._hiddenSeries=qe(this._metric,r,c),this._hiddenSeriesInitialized=!0,this._plotCache=null,this._scrub.clear(!1);else if(this._hiddenSeries.length>0){let u=this._effectiveHumidityMode(r),d=new Set(Z(this._metric,r,u,c,l).map(p=>p.key)),m=this._hiddenSeries.filter(p=>d.has(p)),h=m.length<d.size?m:[];h.length!==this._hiddenSeries.length&&(this._hiddenSeries=h,this._plotCache=null,this._scrub.clear(!1))}this._series.fetchSeries(!1)}_selectMetric(r){this._metric!==r&&(this._metric=r,this._metricChosenByUser=!0,this._saveViewPrefs({metric:r}),this._hiddenSeries=qe(r,this._widget.data,this._effectiveHouseTempMode(this._widget.data)),this._focusInitializedKey="",this._plotCache=null,this._lastActiveWatchKey=this._activePlotWatchKey(),this._scrub.clear(),this._switchingTarget||this._series.fetchSeries(!1))}_selectHumidityMode(r){this._humidityMode!==r&&(this._humidityMode=r,this._saveViewPrefs({humidityMode:r}),this._hiddenSeries=[],this._focusInitializedKey="",this._plotCache=null,this._lastActiveWatchKey=this._activePlotWatchKey(),this._scrub.clear(),this._switchingTarget||this._series.fetchSeries(!1))}_selectHouseTempMode(r){this._houseTempMode!==r&&(this._houseTempMode=r,this._saveViewPrefs({houseTempMode:r}),this._hiddenSeries=qe(this._metric,this._widget.data,r),this._focusInitializedKey="",this._plotCache=null,this._scrub.clear())}_selectHouseAirflowMode(r){this._houseAirflowMode!==r&&(this._houseAirflowMode=r,this._saveViewPrefs({houseAirflowMode:r}),this._hiddenSeries=[],this._focusInitializedKey="",this._plotCache=null,this._lastActiveWatchKey=this._activePlotWatchKey(),this._scrub.clear(),this._switchingTarget||this._series.fetchSeries(!1))}_selectMultiRoomDisplayMode(r){this._multiRoomDisplayMode!==r&&(this._multiRoomDisplayMode=r,this._plotCache=null,this._scrub.clear())}_toggleFocusRoom(r,i){if(i.some(o=>o.key===r&&o.key.startsWith("room_"))){if(this._focusedRoomKeys.includes(r))this._focusedRoomKeys=this._focusedRoomKeys.filter(o=>o!==r);else{let o=[...this._focusedRoomKeys,r];this._focusedRoomKeys=o.length>4?o.slice(o.length-4):o}this._plotCache=null,this._scrub.clear()}}_ensureFocusedRooms(r,i,o,n,s,a){let c=i.filter(d=>d.key.startsWith("room_"));if(c.length<=6)return[];let l=new Set(c.map(d=>d.key));if(this._focusInitializedKey!==r){this._focusInitializedKey=r;let d=Oi(c,n,o,s,a,2);return this._focusedRoomKeys=d,d}let u=this._focusedRoomKeys.filter(d=>l.has(d));return u.length!==this._focusedRoomKeys.length&&(this._focusedRoomKeys=u),u}_selectRange(r){this._range!==r&&(this._range=r,this._saveViewPrefs({range:r}),this._scrub.clear(),this._switchingTarget||this._series.fetchSeries(!1))}_toggleSeriesVisibility(r,i){if(r==="din_fl"||r==="din_nl"){this._hiddenSeries=this._hiddenSeries.includes(r)?this._hiddenSeries.filter(n=>n!==r):[...this._hiddenSeries,r],this._plotCache=null;return}if(i.length<=1||!i.some(n=>n.key===r))return;let o=new Set(yt(i,this._hiddenSeries).map(n=>n.key));if(!o.has(r))this._hiddenSeries=this._hiddenSeries.filter(n=>n!==r);else{if(o.size<=1)return;let n=new Set(i.map(s=>s.key));this._hiddenSeries=[...this._hiddenSeries.filter(s=>(n.has(s)||s==="din_fl"||s==="din_nl")&&s!==r),r]}this._plotCache=null,this._scrub.clear()}_handleTabKeydown(r,i,o){Gr(r,i,o,n=>{n!==o&&(this._selectMetric(n),jr(this,`#mc-tab-${n}`))},{dirElement:this})}_selectTarget(r){let i=r.trim();if(!i)return;let o=this._selectedTarget??this._metaTargetValue(this._widget.data);i===o&&!this._widget.error||(this._scrub.clear(),this._selectedTarget=i,this._switchingTarget=!!(this._widget.hass&&this.isConnected),this._houseTempMode=this._config.default_house_temp_mode??"summary",this._houseAirflowMode=this._config.default_house_airflow_mode??"total",this._hiddenSeriesInitialized=!1,this._focusInitializedKey="",this._focusedRoomKeys=[],this._hiddenSeries=[],this._plotCache=null,this._series.reset({clearTargetKey:!0}),this._widget.resetForConfig(!1,!0))}_onMetaRetryClick(){this._series.clearForRetry(),this._widget.retry()}_onSeriesRetryClick(){this._series.clearForRetry(),!this._widget.data||this._widget.error?this._widget.retry():this._series.fetchSeries(!0)}_renderLoadingSkeleton(r){let i=this._config.scope==="house";return M`
      <ha-card class="is-chrome-state">
        <div
          class="mv-skeleton"
          role="status"
          aria-busy="true"
          aria-label=${r.common("loading")}
        >
          <div class="mv-skel-box" style="width:48%"></div>
          ${i?w:M`
                  <div class="mc-skel-tabs">
                    <div class="mv-skel-box mc-skel-tab"></div>
                    <div class="mv-skel-box mc-skel-tab"></div>
                    <div class="mv-skel-box mc-skel-tab"></div>
                  </div>
                `}
          <div class="mv-skel-box mc-skel-plot"></div>
        </div>
      </ha-card>
    `}_renderRecoveryToolbar(r,i){return M`
      <div class="mc-toolbar">
        <div class="mc-controls">
          ${Ut({meta:r,selectedTarget:this._selectedTarget,isWideHeader:this._isWideHeader,text:i,onSelectTarget:o=>this._selectTarget(o)})}
        </div>
      </div>
    `}_renderMetricTabs(r){let{availMetrics:i,selectedMetric:o,meta:n,states:s,fallbackTempUnit:a,fallbackVolumeUnit:c,effHumMode:l,text:u}=r;return M`
      <div
        class="mc-tabs"
        data-count=${i.length}
        role="tablist"
        aria-label=${u.t("metric_tabs_aria")}
      >
        ${i.map(d=>{let m=d===o,h=Mr({metric:d,meta:n,states:s,fallbackTempUnit:a,fallbackVolumeUnit:c,humidityMode:l,text:u});return M`
            <button
              id=${`mc-tab-${d}`}
              type="button"
              role="tab"
              aria-selected=${m?"true":"false"}
              aria-controls="mc-tabpanel"
              tabindex=${m?"0":"-1"}
              class="mc-tab ${m?"is-active":""}"
              style="--mc-accent:${Ke[d]}"
              @click=${()=>this._selectMetric(d)}
              @keydown=${p=>this._handleTabKeydown(p,i,d)}
            >
              <span class="mc-tab-label">
                <ha-icon icon=${ur[d]} aria-hidden="true"></ha-icon>
                <span class="mc-tab-name">${u.metricTabLabel(d,n)}</span>
              </span>
              <span class="mc-tab-val ${h.text==="\u2014"?"is-muted":""}">
                ${h.srText?M`
                        <span aria-hidden="true"><bdi dir="ltr">${h.text}</bdi></span>
                        <span class="mv-sr-only">${h.srText}</span>
                      `:M`<bdi dir="ltr">${h.text}</bdi>`}
              </span>
            </button>
          `})}
      </div>
    `}_renderToolbar(r){let{meta:i,states:o,fallbackTempUnit:n,fallbackVolumeUnit:s,selectedMetric:a,renderMetric:c,effHumMode:l,renderHumidityMode:u,effTempMode:d,effAirflowMode:m,renderHouseAirflowMode:h,selectedSeries:p,geom:g,displayUnit:b,seriesMatches:x,hasTabs:v,showToolbarSelector:_,multiRoomCount:f,text:y}=r,S=yt(p,this._hiddenSeries)[0],C=S&&Et(S,i)?.trim()||void 0,F=C?y.t("open_history_series",{series:y.seriesLabel(S)}):"",I=Dt(a,i,l),D=a==="humidity"&&Ue(i)&&mt(i),T=a==="temp"&&It(i),k=a==="airflow"&&Ht(i),H=f>6,L=v?null:Mr({metric:a,meta:i,states:o,fallbackTempUnit:n,fallbackVolumeUnit:s,humidityMode:l,text:y});return M`
      <div class="mc-toolbar">
        <div class="mc-meta-summary">
          ${L?M`
                  <span
                    class="mc-single-live"
                    style="--mc-accent:${Ke[a]}"
                  >
                    <ha-icon icon=${ur[a]} aria-hidden="true"></ha-icon>
                    ${L.srText?M`
                            <span aria-hidden="true"><bdi dir="ltr">${L.text}</bdi></span>
                            <span class="mv-sr-only">${L.srText}</span>
                          `:M`<bdi dir="ltr">${L.text}</bdi>`}
                    ${a==="airflow"?wr({meta:i,states:o,displayUnit:b,text:y}):w}
                  </span>
                `:w}
          ${I!==null&&Number.isFinite(I)&&!g.hasPoints?M`
                  <span class="mc-threshold-text">
                    <span>
                      ${y.t(a==="co2"?"threshold_co2":"threshold_humidity",{value:z(I,0,y.lang)})}
                    </span>
                  </span>
                `:w}
          ${Yi({meta:i,states:o,metric:c,seriesRange:this._series.seriesRange,geom:g,seriesMatches:x,renderHumidityMode:u,renderHouseAirflowMode:h,displayUnit:b,text:y})}
        </div>

        <div class="mc-controls">
          ${_?Ut({meta:i,selectedTarget:this._selectedTarget,isWideHeader:this._isWideHeader,text:y,onSelectTarget:A=>this._selectTarget(A)}):w}
          ${k?M`
                  <div
                    class="mv-segmented mc-airflow-mode"
                    role="group"
                    aria-label=${y.t("airflow_mode_aria")}
                  >
                    <button
                      type="button"
                      class="mv-seg-btn ${m==="total"?"is-active":""}"
                      aria-pressed=${m==="total"?"true":"false"}
                      @click=${()=>this._selectHouseAirflowMode("total")}
                    >
                      <span>${y.t("airflow_mode_total")}</span>
                    </button>
                    <button
                      type="button"
                      class="mv-seg-btn ${m==="rooms"?"is-active":""}"
                      aria-pressed=${m==="rooms"?"true":"false"}
                      @click=${()=>this._selectHouseAirflowMode("rooms")}
                    >
                      <span>${y.t("airflow_mode_rooms")}</span>
                    </button>
                  </div>
                `:w}
          ${T?M`
                  <div
                    class="mv-segmented mc-temp-mode"
                    role="group"
                    aria-label=${y.t("temp_mode_aria")}
                  >
                    <button
                      type="button"
                      class="mv-seg-btn ${d==="summary"?"is-active":""}"
                      aria-pressed=${d==="summary"?"true":"false"}
                      @click=${()=>this._selectHouseTempMode("summary")}
                    >
                      <span>${y.t("temp_mode_summary")}</span>
                    </button>
                    <button
                      type="button"
                      class="mv-seg-btn ${d==="rooms"?"is-active":""}"
                      aria-pressed=${d==="rooms"?"true":"false"}
                      @click=${()=>this._selectHouseTempMode("rooms")}
                    >
                      <span>${y.t("temp_mode_rooms")}</span>
                    </button>
                  </div>
                `:w}
          ${D?M`
                  <div
                    class="mv-segmented mc-hum-mode"
                    role="group"
                    aria-label=${y.t("humidity_mode_aria")}
                  >
                    <button
                      type="button"
                      class="mv-seg-btn ${l==="rh"?"is-active":""}"
                      aria-pressed=${l==="rh"?"true":"false"}
                      @click=${()=>this._selectHumidityMode("rh")}
                    >
                      <span>${y.t("humidity_mode_rh")}</span>
                    </button>
                    <button
                      type="button"
                      class="mv-seg-btn ${l==="abs"?"is-active":""}"
                      aria-pressed=${l==="abs"?"true":"false"}
                      @click=${()=>this._selectHumidityMode("abs")}
                    >
                      <span>${y.t("humidity_mode_abs")}</span>
                    </button>
                  </div>
                `:w}
          ${H?M`
                  <div
                    class="mv-segmented mc-focus-mode"
                    role="group"
                    aria-label=${y.t("focus_view_aria")}
                  >
                    <button
                      type="button"
                      class="mv-seg-btn ${this._multiRoomDisplayMode==="band"?"is-active":""}"
                      aria-pressed=${this._multiRoomDisplayMode==="band"?"true":"false"}
                      @click=${()=>this._selectMultiRoomDisplayMode("band")}
                    >
                      <span>${y.t("focus_toggle_band")}</span>
                    </button>
                    <button
                      type="button"
                      class="mv-seg-btn ${this._multiRoomDisplayMode==="all"?"is-active":""}"
                      aria-pressed=${this._multiRoomDisplayMode==="all"?"true":"false"}
                      @click=${()=>this._selectMultiRoomDisplayMode("all")}
                    >
                      <span>${y.t("focus_toggle_all",{count:f})}</span>
                    </button>
                  </div>
                `:w}
          <div
            class="mv-segmented mc-ranges"
            role="group"
            aria-label=${y.t("range_group_aria")}
          >
            ${sn.map(A=>M`
                <button
                  type="button"
                  class="mv-seg-btn ${this._range===A?"is-active":""}"
                  aria-pressed=${this._range===A?"true":"false"}
                  @click=${()=>this._selectRange(A)}
                >
                  <span>${y.t(`range_${A}`)}</span>
                </button>
              `)}
          </div>
          ${C?M`
                  <button
                    type="button"
                    class="mv-icon-btn"
                    aria-label=${F}
                    title=${F}
                    @click=${()=>Xr(this,C)}
                  >
                    <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                  </button>
                `:w}
        </div>
      </div>
    `}_renderNotFoundState(r,i,o){let n=r&&this._config.show_unit_selector===!0&&r.available_units.length>=2?r:null;return M`
      <ha-card class="is-chrome-state">
        ${n?xr({meta:n,config:this._config,selectedTarget:this._selectedTarget,isWideHeader:this._isWideHeader,text:o,onSelectTarget:s=>this._selectTarget(s)}):w}
        <div class="mv-stack">
          ${n&&this._config.show_header===!1?this._renderRecoveryToolbar(n,o):w}
          ${St(i,o.common("retry"),()=>this._onMetaRetryClick())}
          ${ir(o.common("unit_not_found"),"mdi:chart-areaspline")}
        </div>
      </ha-card>
    `}_renderNoMetricsState(r){let{meta:i,err:o,headerTpl:n,showToolbarSelector:s,text:a}=r;return M`
      <ha-card class="is-chrome-state">
        ${n}
        <div class="mv-stack">
          ${s?this._renderRecoveryToolbar(i,a):w}
          ${St(o,a.common("retry"),()=>this._onMetaRetryClick())}
          ${ir(a.t("no_metrics"),"mdi:chart-line-variant")}
        </div>
      </ha-card>
    `}_renderOfflineAlert(r,i){let o=r.gateway_connected===!1,n=r.available&&!o,s=!r.available&&r.initializing===!0&&!o,a=!n&&this._config.show_header===!1;return M`
      <div
        class="mv-alert-stack ${a?"":"is-empty"}"
        role="status"
        aria-live="polite"
      >
        ${a?ei({severity:s?"info":"warning",icon:s?"mdi:progress-clock":"mdi:lan-disconnect",title:i.t(o?"alert_gateway_offline":s?"alert_initializing":r.scope==="house"?"alert_house_unavailable":"alert_unit_unavailable")}):w}
      </div>
    `}_renderChartPanel(r){let{meta:i,states:o,fallbackTempUnit:n,fallbackVolumeUnit:s,timeZone:a,availMetrics:c,selectedMetric:l,effHumMode:u,effTempMode:d,effAirflowMode:m,showToolbarSelector:h,err:p,text:g}=r,b=`${i.scope}|${i.unit_key??""}`,x=this._series.seriesTargetKey===b&&Object.values(this._series.seriesMap).some(K=>K.length>0),v=this._series.loadingSeries&&x&&c.includes(this._series.seriesMetric),_=v?this._series.seriesMetric:l,f=v?this._series.seriesHumidityMode:u,y=m,R=Z(l,i,u,d,m),S=_===l&&f===u?R:Z(_,i,f,d,y),C=Ze(_,i,o,f,n,y,s),F=oe(l,i,m)?R.filter(K=>K.key.startsWith("room_")).length:0,I=oe(_,i,y)?S.filter(K=>K.key.startsWith("room_")).length:0,D=`${b}|${_}|${f}|${d}|${y}`,T=I>6?this._ensureFocusedRooms(D,S,i,o,_,C):[],k=I>6&&this._multiRoomDisplayMode==="band",H=ji({prevCache:this._plotCache,meta:i,states:o,renderMetric:_,renderHumidityMode:f,renderHouseAirflowMode:y,seriesMap:this._series.seriesMap,statusBands:this._series.statusBands,seriesMetric:this._series.seriesMetric,seriesHumidityMode:this._series.seriesHumidityMode,seriesRange:this._series.seriesRange,seriesTargetKey:this._series.seriesTargetKey,seriesWindowStartMs:this._series.seriesWindowStartMs,seriesWindowEndMs:this._series.seriesWindowEndMs,windowEndMs:this._series.windowEndMs,serverNowMs:this._widget.serverNowMs(),liveTick:this._liveTick,activeSeries:S,hiddenSeries:this._hiddenSeries,lang:g.lang,displayUnit:C,plotWidth:this._plotWidth>0?this._plotWidth:void 0,plotHeight:this._plotHeight>0?this._plotHeight:void 0,timeZone:a,multiRoomBandMode:k,focusedRoomKeys:T});this._plotCache=H;let L=this._series.seriesMetric===l&&this._series.seriesHumidityMode===u&&this._series.seriesRange===this._range&&this._series.seriesTargetKey===b,A=this._switchingTarget&&!p,B=(this._series.loadingSeries||A)&&!L,U=c.length>1;return M`
      ${this._renderToolbar({meta:i,states:o,fallbackTempUnit:n,fallbackVolumeUnit:s,selectedMetric:l,renderMetric:_,effHumMode:u,renderHumidityMode:f,effTempMode:d,effAirflowMode:m,renderHouseAirflowMode:y,selectedSeries:R,geom:H,displayUnit:C,seriesMatches:L||v,hasTabs:U,showToolbarSelector:h,multiRoomCount:F,text:g})}

      ${Zi({svgUid:this._svgUid,meta:i,states:o,renderMetric:_,renderHumidityMode:f,renderHouseAirflowMode:y,seriesRange:this._series.seriesRange,activeSeries:S,hiddenSeries:this._hiddenSeries,focusedRoomKeys:T,geom:H,displayUnit:C,isNarrowPlot:this._isNarrowPlot,isStale:B,isLoading:this._series.loadingSeries,switchingTarget:this._switchingTarget,hasMetaError:!!p,recorderUnavailable:this._series.recorderUnavailable,seriesError:this._series.seriesError,scrub:this._scrub,text:g,onRetrySeries:()=>this._onSeriesRetryClick(),onToggleSeries:K=>{_!==l||f!==u||this._toggleSeriesVisibility(K,S)},onToggleFocusRoom:K=>{_!==l||f!==u||this._toggleFocusRoom(K,S)}})}
    `}render(){this._liveTick,this._tabTick;let r=this._widget.data,i=this._widget.loading,o=this._widget.error,n=zi(this._lang()),s=this._widget.hass?.states,a=this._widget.hass?.config?.unit_system?.temperature,c=this._widget.hass?.config?.unit_system?.volume,l=Tr(this._widget.hass);if(i&&!r)return this._renderLoadingSkeleton(n);if(o&&!r)return M`
        <ha-card class="is-chrome-state">
          ${Ct(o,n.common("retry"),()=>this._onMetaRetryClick())}
        </ha-card>
      `;if(!r?.found)return this._renderNotFoundState(r??null,o,n);let u=Ie(r),d=xr({meta:r,config:this._config,selectedTarget:this._selectedTarget,isWideHeader:this._isWideHeader,text:n,onSelectTarget:_=>this._selectTarget(_)}),m=this._config.show_header===!1&&this._config.show_unit_selector===!0&&r.available_units.length>=2;if(u.length===0)return this._renderNoMetricsState({meta:r,err:o,headerTpl:d,showToolbarSelector:m,text:n});let h=u.includes(this._metric)?this._metric:u[0],p=this._effectiveHumidityMode(r),g=this._effectiveHouseTempMode(r),b=this._effectiveHouseAirflowMode(r),x=u.length>1,v=this._renderChartPanel({meta:r,states:s,fallbackTempUnit:a,fallbackVolumeUnit:c,timeZone:l,availMetrics:u,selectedMetric:h,effHumMode:p,effTempMode:g,effAirflowMode:b,showToolbarSelector:m,err:o,text:n});return M`
      <ha-card>
        ${d}
        <div class="mv-stack">
          ${St(o,n.common("retry"),()=>this._onMetaRetryClick())}
          ${this._renderOfflineAlert(r,n)}

          ${x?this._renderMetricTabs({availMetrics:u,selectedMetric:h,meta:r,states:s,fallbackTempUnit:a,fallbackVolumeUnit:c,effHumMode:p,text:n}):w}

          ${x?M`
                  <div
                    id="mc-tabpanel"
                    class="mc-tabpanel"
                    role="tabpanel"
                    aria-labelledby=${`mc-tab-${h}`}
                  >
                    ${v}
                  </div>
                `:v}
        </div>
      </ha-card>
    `}};export{on as MeltemClimateChartCard};
