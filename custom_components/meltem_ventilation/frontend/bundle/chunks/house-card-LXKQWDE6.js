// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as en,b as tn}from"./chunk-OWWO5XDK.js";import{a as xe}from"./chunk-VJ5BT4KY.js";import{a as on,b as ct,c as an,d as rn,e as sn,f as ut,h as ln,i as cn,j as un,k as dn,m as mn,n as pn,o as hn}from"./chunk-4M7GPJLL.js";import{d as zt}from"./chunk-JPR4MEZX.js";import{a as nn}from"./chunk-H4JNQIMF.js";import"./chunk-77XGJMW3.js";import{a as Jt}from"./chunk-KEK3GS4B.js";import"./chunk-BXOSHFAV.js";import{a as Et,b as Ft,c as Bt,f as qt,j as Ve,k as Ue,l as Qt}from"./chunk-FXKLJPTE.js";import{Aa as he,B as Rt,Ba as U,C as Lt,Ca as Xt,Da as lt,E as Ot,G as It,H as Nt,K as B,M as ne,N as Vt,O as Ae,P as Ut,T as k,V as Gt,W as Kt,X as rt,Y as Ne,Z as Wt,b as $t,ba as oe,c as h,ca as me,da as N,ea as Z,f as v,ha as ie,ia as pe,ja as jt,p as at,ra as Ce,ta as Yt,v as Pt,va as Ge,w as At,x as Dt,y as Tt,ya as Zt,z as Mt,za as st}from"./chunk-W6QFGIZO.js";import{d as Ht}from"./chunk-Y2RHQXOF.js";import{C as ot,F as it,a as y,c as xt,e as nt,g as ue,i as Ct,j as de,l as kt,m as $e,n as Pe,u as Be,x as St}from"./chunk-25MXKWEI.js";var vn={en:{title:"Whole-house ventilation",units_online:"{available}/{total} online",units_ready:"{available}/{total} ready",filter_soon_multi:"{count} filters due soon",filter_soon_multi_one:"1 filter due soon",filter_soon_tooltip:"Filter replacement due soon: {details}",capacity_tooltip:"{pct} of {max} m\xB3/h total installed capacity",total_supply:"Total supply",total_extract:"Total extract",total_balance:"House balance",balance_negative:"Negative",balance_positive:"Positive",totals_incomplete:"Incomplete",totals_incomplete_tooltip:"Missing live airflow readings from: {units}",totals_initializing:"Initializing\u2026",totals_initializing_tooltip:"Waiting for initial airflow readings from: {units}",quick_actions:"All units",preset_all_off:"All off",preset_sensor_tooltip:"Auto enables sensor-based control on all sensor-equipped units.",preset_intensive_tooltip:"Intensive temporarily runs maximum intensive airflow until each unit\u2019s timer ends.",preset_all_hint:"Mode sets a quick level or operating mode across all compatible units.",preset_custom:"Custom",custom_panel_label:"Custom airflow for all units",custom_apply:"Apply to all ({value} m\xB3/h)",confirm_all_off:"Turn off all configured ventilation units ({count})?",confirm_all_off_partial:"Turn off online ventilation units ({count} of {total})?",confirm_all_off_label:"Confirm turning off ventilation units",confirm_all_off_btn:"Turn all off",applying:"Applying to {count} units\u2026",applying_one:"Applying to 1 unit\u2026",write_pending_units:"Confirming {count} units\u2026",write_pending_units_one:"Confirming 1 unit\u2026",write_pending_tooltip:"Waiting for Modbus readback confirmation.",write_issue_units:"{count} write issues",write_issue_units_one:"1 write issue",write_issue_tooltip:"One or more units did not confirm the latest command.",cross_vent_return:"Return to balanced ({value} m\xB3/h)",cross_vent_studio_btn:"Cross-vent",alerts_more:"+{count} more",alerts_less:"Show less",alerts_summary_one:"1 active alert \xB7 {first}",alerts_summary_many:"{count} active alerts \xB7 {first}",toast_house_sent:"Sent {value} m\xB3/h to all units",toast_house_sent_partial:"Sent {value} m\xB3/h to {count}/{total} units",toast_house_preset_sent:"Sent \u201C{preset}\u201D to all units",toast_house_preset_sent_partial:"Sent \u201C{preset}\u201D to {count}/{total} units",toast_house_mode_already_active:"\u201C{mode}\u201D is already active",toast_house_intensive_on:"Intensive ventilation sent to all units",toast_house_intensive_on_partial:"Intensive ventilation sent to {count}/{total} units",toast_house_intensive_off:"Intensive stop sent to all units",toast_house_intensive_off_partial:"Intensive stop sent to {count}/{total} units",toast_house_off:"Turn-off command sent to all units",toast_house_off_partial:"Turn-off command sent to {count}/{total} units",toast_balanced_restored:"Balanced ventilation ({value} m\xB3/h) sent to all units",toast_balanced_restored_partial:"Balanced ventilation ({value} m\xB3/h) sent to {count}/{total} units",preset_menu_label:"Mode",cross_vent_favorites_heading:"Saved favorites",cross_vent_open_studio_menu:"Open cross-ventilation studio",cross_vent_browser_local:"Saved in this browser",cross_vent_unbalanced_badge:"Unbalanced",intensive_partial_title:"Intensive active in {active} of {total} rooms",intensive_start_remaining:"Start remaining ({count})",intensive_stop_active:"Stop active ({count})",custom_imbalance_warning:"Unbalanced house airflow ({delta} m\xB3/h). Check combustion appliances / flue safety.",custom_use_all_off:"Use \u201CAll off\u201D to stop all units.",batch_progress:"Applying {done}/{total}\u2026",retry_remaining:"Retry remaining",partial_totals_count:"{online}/{total}",din_section_title:"DIN 1946-6 ventilation concept",din_level_below_moisture_protection:"Below moisture protection",din_level_ventilation_off:"Ventilation off",din_level_moisture_protection:"Moisture protection",din_level_reduced:"Reduced",din_level_nominal:"Nominal",din_level_intensive:"Intensive",din_coverage_nominal:"{pct} of nominal",din_coverage_fl:"{pct} of moisture protection",din_target_ratio:"{current} / nominal target {target}",din_stage_progress_aria:"DIN 1946-6 stage progress: {level}",din_details_btn:"Details",din_target_fl:"Moisture protection",din_target_rl:"Reduced",din_target_nl:"Nominal",din_target_il:"Intensive",din_target_fl_desc:"Moisture protection, even when away",din_target_rl_desc:"Baseline airflow at low occupancy",din_target_nl_desc:"Standard daily occupancy",din_target_il_desc:"Peak demand (cooking, shower, guests)",din_stages_group_label:"DIN 1946-6 ventilation stages",din_stage_reached_sr:"met",din_stage_apply_label:"Apply DIN stage {stage}",din_stage_confirm_all:"Set all {count} units balanced to {per_unit} m\xB3/h (total {total_flow} m\xB3/h \u2265 {target})?",din_stage_confirm_partial:"Set {count} of {total} online units balanced to {per_unit} m\xB3/h (total {total_flow} m\xB3/h \u2265 {target})?",din_stage_confirm_capped:"Set {count} units to max {per_unit} m\xB3/h (total {total_flow} m\xB3/h \u2014 below {target} target)?",din_stage_confirm_capped_partial:"Set {count} of {total} online units to max {per_unit} m\xB3/h (total {total_flow} m\xB3/h \u2014 below {target} target)?",din_stage_confirm_btn:"Apply ({per_unit} m\xB3/h)",din_stage_toast:"{stage}: set all {count} units to {value} m\xB3/h",din_stage_toast_partial:"{stage}: set {count} of {total} units to {value} m\xB3/h",din_source_formula:"DIN 1946-6 area formula ({area} m\xB2)",din_source_planner:"Custom planner values",din_source_mixed:"DIN 1946-6 ({area} m\xB2) + planner overrides",din_area_range_note:"Area outside the 30\u2013210 m\xB2 DIN formula range \u2014 enter planner values for higher accuracy.",din_disclaimer:"Orientation only (not a compliance certificate); natural infiltration and window ventilation are not measured.",din_under_vent_banner:"Below moisture protection for {hours} h \u2014 consider raising ventilation to prevent moisture buildup.",din_waiting_totals:"Waiting for complete airflow readings from all units.",din_room_ach_heading:"Room air change rates",din_house_ach_summary:"Total: {rate} h\u207B\xB9 ({volume} m\xB3 room vol.)",din_house_ach_tooltip:"{flow} m\xB3/h across {volume} m\xB3 configured room volume.",din_ach_guide_tooltip:"Living-room guide: < 0.25 h\u207B\xB9 low \xB7 0.25\u20130.39 reduced \xB7 0.40\u20130.80 target range \xB7 > 0.80 elevated (e.g. bath/intensive).",din_ach_band_off:"Off",din_ach_band_low:"Low (< 0.25 h\u207B\xB9)",din_ach_band_reduced:"Reduced (0.25\u20130.39 h\u207B\xB9)",din_ach_band_nominal:"Target range (0.40\u20130.80 h\u207B\xB9)",din_ach_band_high:"Elevated (> 0.80 h\u207B\xB9)",empty_gateway_title:"Gateway ready \u2014 no units paired yet",empty_gateway_body:"Pair your first ventilation unit locally in the Settings tab under Advanced & gateway, or add an already paired unit under Settings \u2192 Devices & services.",empty_gateway_open_settings:"Open Settings tab"},de:{title:"Gesamtl\xFCftung",units_online:"{available}/{total} online",units_ready:"{available}/{total} bereit",filter_soon_multi:"{count} Filter bald f\xE4llig",filter_soon_multi_one:"1 Filter bald f\xE4llig",filter_soon_tooltip:"Filterwechsel bald f\xE4llig: {details}",capacity_tooltip:"{pct} von {max}\xA0m\xB3/h installierter Gesamtkapazit\xE4t",total_supply:"Gesamtzuluft",total_extract:"Gesamtabluft",total_balance:"Hausbilanz",balance_negative:"Unterdruck",balance_positive:"\xDCberdruck",totals_incomplete:"Unvollst\xE4ndig",totals_incomplete_tooltip:"Aktuelle Luftstromwerte fehlen f\xFCr: {units}",totals_initializing:"Initialisiert\u2026",totals_initializing_tooltip:"Warten auf erste Luftstromwerte f\xFCr: {units}",quick_actions:"Alle Ger\xE4te",preset_all_off:"Alle aus",preset_sensor_tooltip:"Auto aktiviert die Sensorregelung bei allen Ger\xE4ten mit Sensoren.",preset_intensive_tooltip:"Intensiv startet vor\xFCbergehend die maximale Intensivl\xFCftung bis zum Ablauf der jeweiligen Laufzeit.",preset_all_hint:"Modus w\xE4hlt eine Schnellstufe oder Betriebsart f\xFCr alle kompatiblen Ger\xE4te.",preset_custom:"Eigener Wert",custom_panel_label:"Eigener Luftstrom f\xFCr alle Ger\xE4te",custom_apply:"Auf alle anwenden ({value}\xA0m\xB3/h)",confirm_all_off:"Alle eingerichteten L\xFCftungsger\xE4te ({count}) ausschalten?",confirm_all_off_partial:"Erreichbare L\xFCftungsger\xE4te ({count} von {total}) ausschalten?",confirm_all_off_label:"Ausschalten der L\xFCftungsger\xE4te best\xE4tigen",confirm_all_off_btn:"Alle ausschalten",applying:"Senden an {count} Ger\xE4te\u2026",applying_one:"Senden an 1 Ger\xE4t\u2026",write_pending_units:"Warten auf {count} Ger\xE4te\u2026",write_pending_units_one:"Warten auf 1 Ger\xE4t\u2026",write_pending_tooltip:"Warten auf Best\xE4tigung per Modbus-R\xFCcklesung.",write_issue_units:"{count} Schreibprobleme",write_issue_units_one:"1 Schreibproblem",write_issue_tooltip:"Mindestens ein Ger\xE4t hat den letzten Befehl nicht best\xE4tigt.",cross_vent_return:"Ausgeglichen ({value}\xA0m\xB3/h)",cross_vent_studio_btn:"Querl\xFCftung",alerts_more:"+{count} weitere",alerts_less:"Weniger anzeigen",alerts_summary_one:"1 aktiver Hinweis \xB7 {first}",alerts_summary_many:"{count} aktive Hinweise \xB7 {first}",toast_house_sent:"{value}\xA0m\xB3/h an alle Ger\xE4te gesendet",toast_house_sent_partial:"{value}\xA0m\xB3/h an {count}/{total} Ger\xE4te gesendet",toast_house_preset_sent:"\u201E{preset}\u201C an alle Ger\xE4te gesendet",toast_house_preset_sent_partial:"\u201E{preset}\u201C an {count}/{total} Ger\xE4te gesendet",toast_house_mode_already_active:"\u201E{mode}\u201C ist bereits aktiv",toast_house_intensive_on:"Intensivl\xFCftung an alle Ger\xE4te gesendet",toast_house_intensive_on_partial:"Intensivl\xFCftung an {count}/{total} Ger\xE4te gesendet",toast_house_intensive_off:"Intensiv-Stopp an alle Ger\xE4te gesendet",toast_house_intensive_off_partial:"Intensiv-Stopp an {count}/{total} Ger\xE4te gesendet",toast_house_off:"Ausschaltbefehl an alle Ger\xE4te gesendet",toast_house_off_partial:"Ausschaltbefehl an {count}/{total} Ger\xE4te gesendet",toast_balanced_restored:"Ausgeglichene L\xFCftung ({value}\xA0m\xB3/h) an alle Ger\xE4te gesendet",toast_balanced_restored_partial:"Ausgeglichene L\xFCftung ({value}\xA0m\xB3/h) an {count}/{total} Ger\xE4te gesendet",preset_menu_label:"Modus",cross_vent_favorites_heading:"Gespeicherte Favoriten",cross_vent_open_studio_menu:"Querl\xFCftungs-Studio \xF6ffnen",cross_vent_browser_local:"In diesem Browser gespeichert",cross_vent_unbalanced_badge:"Unbalanciert",intensive_partial_title:"Intensiv in {active} von {total} R\xE4umen aktiv",intensive_start_remaining:"\xDCbrige starten ({count})",intensive_stop_active:"Aktive stoppen ({count})",custom_imbalance_warning:"Unausgeglichener Haus-Luftstrom ({delta}\xA0m\xB3/h). Feuerst\xE4tten/Kamin beachten.",custom_use_all_off:"Zum Ausschalten aller Ger\xE4te \u201EAlle aus\u201C nutzen.",batch_progress:"Wird angewendet {done}/{total}\u2026",retry_remaining:"Verbleibende wiederholen",partial_totals_count:"{online}/{total}",din_section_title:"DIN 1946-6 L\xFCftungskonzept",din_level_below_moisture_protection:"Unter Feuchteschutz",din_level_ventilation_off:"L\xFCftung aus",din_level_moisture_protection:"Feuchteschutz",din_level_reduced:"Reduziert",din_level_nominal:"Nennl\xFCftung",din_level_intensive:"Intensivl\xFCftung",din_coverage_nominal:"{pct} Nennl\xFCftung",din_coverage_fl:"{pct} Feuchteschutz",din_target_ratio:"{current} / Ziel Nennl\xFCftung {target}",din_stage_progress_aria:"DIN-1946-6-Stufenfortschritt: {level}",din_details_btn:"Details",din_target_fl:"Feuchteschutz",din_target_rl:"Reduziert",din_target_nl:"Nennl\xFCftung",din_target_il:"Intensivl\xFCftung",din_target_fl_desc:"Mindestschutz gegen Feuchte, auch bei Abwesenheit",din_target_rl_desc:"Grundl\xFCftung bei geringer Nutzung",din_target_nl_desc:"Regelbetrieb bei normaler Nutzung",din_target_il_desc:"Spitzenbedarf (Kochen, Duschen, Besuch)",din_stages_group_label:"DIN-1946-6-L\xFCftungsstufen",din_stage_reached_sr:"erf\xFCllt",din_stage_apply_label:"DIN-Stufe {stage} einstellen",din_stage_confirm_all:"Alle {count} Ger\xE4te ausgeglichen auf {per_unit}\xA0m\xB3/h setzen (gesamt {total_flow}\xA0m\xB3/h \u2265 {target})?",din_stage_confirm_partial:"{count} von {total} erreichbaren Ger\xE4ten ausgeglichen auf {per_unit}\xA0m\xB3/h setzen (gesamt {total_flow}\xA0m\xB3/h \u2265 {target})?",din_stage_confirm_capped:"{count} Ger\xE4te auf Maximum {per_unit}\xA0m\xB3/h setzen (gesamt {total_flow}\xA0m\xB3/h \u2013 unter Ziel {target})?",din_stage_confirm_capped_partial:"{count} von {total} erreichbaren Ger\xE4ten auf Maximum {per_unit}\xA0m\xB3/h setzen (gesamt {total_flow}\xA0m\xB3/h \u2013 unter Ziel {target})?",din_stage_confirm_btn:"Einstellen ({per_unit}\xA0m\xB3/h)",din_stage_toast:"{stage}: alle {count} Ger\xE4te auf {value}\xA0m\xB3/h gesetzt",din_stage_toast_partial:"{stage}: {count} von {total} Ger\xE4ten auf {value}\xA0m\xB3/h gesetzt",din_source_formula:"DIN-1946-6-Fl\xE4chenformel ({area}\xA0m\xB2)",din_source_planner:"Eigene Planerwerte",din_source_mixed:"DIN 1946-6 ({area}\xA0m\xB2) + Planerwerte",din_area_range_note:"Fl\xE4che au\xDFerhalb des 30\u2013210-m\xB2-Formelbereichs \u2013 f\xFCr h\xF6here Genauigkeit eigene Planerwerte angeben.",din_disclaimer:"Nur zur Orientierung (kein normativer Nachweis); Infiltration und Fensterl\xFCftung werden nicht erfasst.",din_under_vent_banner:"Seit {hours}\xA0Std. unter Feuchteschutz \u2013 L\xFCftung ggf. erh\xF6hen, um Feuchtesch\xE4den vorzubeugen.",din_waiting_totals:"Warten auf vollst\xE4ndige Luftstromwerte aller Ger\xE4te.",din_room_ach_heading:"Luftwechselraten pro Raum",din_house_ach_summary:"Gesamt: {rate}\xA0h\u207B\xB9 ({volume}\xA0m\xB3 Raumvol.)",din_house_ach_tooltip:"{flow}\xA0m\xB3/h bezogen auf {volume}\xA0m\xB3 konfigurierte Raumvolumina.",din_ach_guide_tooltip:"Richtwerte Wohnr\xE4ume: < 0,25\xA0h\u207B\xB9 niedrig \xB7 0,25\u20130,39 reduziert \xB7 0,40\u20130,80 Zielbereich \xB7 > 0,80 erh\xF6ht (z. B. Bad/Intensiv).",din_ach_band_off:"Aus",din_ach_band_low:"Niedrig (< 0,25\xA0h\u207B\xB9)",din_ach_band_reduced:"Reduziert (0,25\u20130,39\xA0h\u207B\xB9)",din_ach_band_nominal:"Zielbereich (0,40\u20130,80\xA0h\u207B\xB9)",din_ach_band_high:"Erh\xF6ht (> 0,80\xA0h\u207B\xB9)",empty_gateway_title:"Gateway bereit \u2013 noch keine Ger\xE4te gekoppelt",empty_gateway_body:"Erstes L\xFCftungsger\xE4t lokal im Tab Einstellungen unter Erweitert & Gateway koppeln oder ein bereits gekoppeltes Ger\xE4t unter Einstellungen \u2192 Ger\xE4te & Dienste hinzuf\xFCgen.",empty_gateway_open_settings:"Tab Einstellungen \xF6ffnen"}};var mt=[{id:"low",option:"low",icon:"mdi:fan-speed-1"},{id:"medium",option:"medium",icon:"mdi:fan-speed-2"},{id:"high",option:"high",icon:"mdi:fan-speed-3"}],wn=[{id:"interval",icon:"mdi:timer-sync-outline"},{id:"temperature_program",icon:"mdi:thermometer-auto"},{id:"night_ventilation",icon:"mdi:weather-night"}],Oo=1.05,Io=100,Eo=10,Fo=15,_n=97,zo=30,Bo="maintenance",No=40,Vo=6,fn=50,Uo=3,gn={error:0,warning:1,info:2};function G(t){return typeof t!="string"?null:t.trim()||null}function T(t){return y(t)?Math.max(0,Math.round(t)):0}function xn(t){if(!y(t))return null;let i=Math.round(t);return i>0?i:null}function Cn(t){return G(t.intensive_entity_id)!==null}function kn(t,i){return G(t.operation_mode_entity_id)!==null&&Array.isArray(t.operation_mode_options)&&t.operation_mode_options.includes(i)}function Go(t){return t==="low"||t==="medium"||t==="high"}function Sn(t){return t.operation_mode==="off"||t.supply_air_flow===0&&t.extract_air_flow===0}function Ko(t){return y(t.supply_air_flow)&&t.supply_air_flow>0&&t.extract_air_flow===0||y(t.extract_air_flow)&&t.extract_air_flow>0&&t.supply_air_flow===0}function Hn(t,i){return t.preset_mode===i&&t.intensive_active!==!0&&t.operation_mode!=="unbalanced"&&!Ae(t.operation_mode)&&!Sn(t)&&!Ko(t)}function De(t){return t.totals_complete&&y(t.total_supply_air_flow)&&y(t.total_extract_air_flow)}function Q(t){return xn(t.max_common_airflow)??Io}function Ke(t,i,e){switch(t){case"off":return i.preset_all_off;case"low":return e.preset_low;case"medium":return e.preset_medium;case"high":return e.preset_high}}function $n(t,i){switch(t){case"interval":return i.mode_interval;case"temperature_program":return i.mode_temperature_program;case"night_ventilation":return i.mode_night_ventilation}}function Pn(t){return t.units.some(Cn)}function We(t){return t.units.some(i=>rt(i))}function pt(t,i,e){let n=0,o=0,a=0;for(let c of t)i(c)&&(n+=1,c.available&&(o+=1,e(c)&&(a+=1)));let s=o>0&&a===o;return{state:a===0?"none":s&&o===n?"all":"partial",activeCount:a,onlineCapableCount:o,configuredCapableCount:n,allOnlineActive:s}}function An(t){return t.gateway_connected===!1?[]:Ne(t.units,ne).sensorTargets}function ve(t){let i=pt(t.units,n=>rt(n),n=>Vt(n.operation_mode)),e=T(t.configured_unit_count);return{...i,allUnitsCapable:e>0&&i.configuredCapableCount===e}}function je(t,i){let e=pt(t.units,o=>kn(o,i),o=>o.operation_mode===i),n=T(t.configured_unit_count);return{...e,allUnitsCapable:n>0&&e.configuredCapableCount===n}}function Dn(t,i){if(t.gateway_connected===!1)return[];let e=[];for(let n of t.units){if(!n.available||!kn(n,i)||n.operation_mode===i)continue;let o=G(n.operation_mode_entity_id);o&&e.push({entityId:o,unitName:n.name})}return e}function qe(t,i){if(t.gateway_connected===!1)return[];let e=[];for(let n of t.units){if(!n.available)continue;let o=G(n.preset_mode_entity_id);o&&(i!==void 0&&Hn(n,i)||e.push({entityId:o,unitName:n.name}))}return e}function _e(t,i){if(t.gateway_connected===!1)return[];let e=[];for(let n of t.units){if(!n.available)continue;let o=G(n.intensive_entity_id);o&&n.intensive_active!==i&&e.push({entityId:o,unitName:n.name})}return e}function Te(t){let i=T(t.configured_unit_count),e=Math.min(i,T(t.available_unit_count));if(t.gateway_connected===!1||e<=0)return null;let n=[],o=!1;for(let s of t.units){if(!s.available){o=!0;continue}let r=G(s.device_id);r&&n.push(r)}if(o||e<i)return n.length===0?null:{target:{device_id:n},targetCount:n.length};let a=G(t.gateway_device_id);return a?{target:{device_id:a},targetCount:e}:n.length>0?{target:{device_id:n},targetCount:n.length}:null}function Tn(t){return t.units.some(i=>i.available&&i.intensive_active===!0)}function ke(t){let{state:i,activeCount:e,onlineCapableCount:n,configuredCapableCount:o,allOnlineActive:a}=pt(t.units,Cn,s=>s.intensive_active===!0);return{state:i,activeCount:e,onlineCapableCount:n,configuredCapableCount:o,allOnlineActive:a}}function Me(t){let i=T(t.configured_unit_count);if(t.gateway_connected===!1||i<=0)return null;if(t.units.length===0)return!t.active_cross_ventilation.active&&De(t)&&T(t.available_unit_count)===i&&t.total_supply_air_flow===0&&t.total_extract_air_flow===0?"off":null;let e=t.units.filter(a=>a.available);if(e.length<i||e.length<t.units.length)return null;if(e.every(a=>a.intensive_active!==!0&&!Ae(a.operation_mode)&&Sn(a)))return"off";let o=e[0].preset_mode;return Go(o)&&e.every(a=>Hn(a,o))?o:null}function Wo(t){return t.units.some(i=>!i.available&&!i.initializing)}function Qe(t){return t.gateway_connected!==!1&&t.initializing===!0&&!Wo(t)}function Re(t){if(!Qe(t))return!1;let i=t.units.filter(e=>e.initializing);if(i.length===0)return!1;for(let e of t.units)if((!e.available||!y(e.supply_air_flow)||!y(e.extract_air_flow))&&!e.initializing)return!1;if(t.unknown_units.length>0){let e=new Set;for(let n of i)e.add(n.name),e.add(n.key);if(!t.unknown_units.every(n=>e.has(n)))return!1}return!0}function Mn(t){let i=T(t.configured_unit_count),e=Math.min(i,T(t.available_unit_count)),n=Qe(t);if(t.gateway_connected===!1||!n&&i>0&&e===0||t.alerts.some(a=>a.severity==="error"))return"red";let o=!De(t)&&!Re(t);return t.alerts.some(a=>a.severity==="warning")||!n&&e<i||T(t.write_issue_unit_count)>0||o||Tn(t)?"amber":t.active_cross_ventilation.active?"blue":n&&(e<i||!De(t))||t.total_supply_air_flow===0&&t.total_extract_air_flow===0&&!t.units.some(a=>a.available&&Ae(a.operation_mode))?"grey":"green"}function Rn(t){let i=T(t.configured_unit_count),e=Math.min(i,T(t.available_unit_count)),n=Qe(t);if(t.gateway_connected===!1||!n&&i>0&&e===0||t.alerts.some(a=>a.severity==="error"))return"error";let o=!De(t)&&!Re(t);return t.alerts.some(a=>a.severity==="warning")||!n&&e<i||T(t.write_issue_unit_count)>0||o?"warn":Tn(t)?"intensive":t.active_cross_ventilation.active?"info":n&&(e<i||!De(t))||t.total_supply_air_flow===0&&t.total_extract_air_flow===0&&!t.units.some(a=>a.available&&Ae(a.operation_mode))?"off":"primary"}function Ln(t,i,e){if(t.gateway_connected===!1)return{label:e.gateway_offline,tone:"error",icon:"mdi:lan-disconnect"};let n=T(t.configured_unit_count),o=Math.min(n,T(t.available_unit_count));if(Qe(t)&&o<n)return{label:k(i.units_ready,{available:o,total:n}),tone:"muted",icon:"mdi:progress-clock"};let a=k(i.units_online,{available:o,total:n});return n>0&&o===0?{label:a,tone:"error",icon:"mdi:alert-circle-outline"}:o<n?{label:a,tone:"warn",icon:"mdi:alert-outline"}:{label:a,tone:"subtle",icon:"mdi:check-circle-outline"}}function On(t,i){let e=T(t.write_issue_unit_count);if(e>0){let o=!1,a=[];for(let s of t.units){if(!Ut(s.write_status))continue;s.write_status==="failed"&&(o=!0);let r=G(s.write_status_detail);a.push(r?`${s.name}: ${r}`:s.name)}return{kind:"issue",tone:o?"error":"warn",icon:o?"mdi:alert-circle-outline":"mdi:alert-outline",label:(e===1?i.write_issue_units_one:i.write_issue_units).replaceAll("{count}",String(e)),tooltip:a.length>0?a.join(" \xB7 "):i.write_issue_tooltip}}let n=T(t.pending_unit_count);return n>0?{kind:"pending",tone:"info",icon:"mdi:progress-clock",label:(n===1?i.write_pending_units_one:i.write_pending_units).replaceAll("{count}",String(n)),tooltip:i.write_pending_tooltip}:null}function In(t){return[...t].sort((i,e)=>(nt(gn,i.severity)??3)-(nt(gn,e.severity)??3))}function En(t,i,e){let n=t.filter(d=>d.code==="unit_frost");if(n.length<=1)return[...t];let o=new Map;for(let d of i)o.set(d.key,d.name);let a=[],s=new Set,r="",l=null;for(let d of n){!r&&d.detail.trim()&&(r=d.detail.trim()),!l&&d.entity_id&&(l=d.entity_id);let g=(d.unit_key?o.get(d.unit_key):void 0)??(d.title.includes(":")?d.title.split(":")[0]?.trim():"");g&&!s.has(g)&&(s.add(g),a.push(g))}if(a.length<=1){let d=!1;return t.filter(g=>g.code!=="unit_frost"?!0:d?!1:(d=!0,!0))}let u=ue(e)?`Frostschutz aktiv (${a.length} R\xE4ume)`:`Frost protection active (${a.length} rooms)`,m=a.join(", "),f=r?`${m} \u2014 ${r}`:m,C={code:"unit_frost",severity:n.some(d=>d.severity==="error")?"error":"warning",unit_key:null,title:u,detail:f,entity_id:l,navigation_path:null},x=!1,p=[];for(let d of t){if(d.code==="unit_frost"){x||(p.push(C),x=!0);continue}p.push(d)}return p}function Ye(t){let i=T(t.configured_unit_count),e=Math.max(i,t.units.length);if(t.totals_complete){let l=y(t.total_supply_air_flow)?t.total_supply_air_flow:null,c=y(t.total_extract_air_flow)?t.total_extract_air_flow:null,u=y(t.total_airflow_balance)?t.total_airflow_balance:null,m=l!==null&&c!==null&&u!==null;return{complete:m,partial:!1,supply:l,extract:c,balance:u,reportingCount:m?e:0,totalCount:e}}let n=0,o=0,a=0,s=0;for(let l of t.units)l.available&&(y(l.supply_air_flow)&&(n+=Math.max(0,l.supply_air_flow),a+=1),y(l.extract_air_flow)&&(o+=Math.max(0,l.extract_air_flow),s+=1));let r=Math.max(a,s);if(r>0&&e>0){let l=a>0?n:null,c=s>0?o:null,u=l!==null&&c!==null?l-c:null;return{complete:!1,partial:!0,supply:l,extract:c,balance:u,reportingCount:r,totalCount:e}}return{complete:!1,partial:!1,supply:null,extract:null,balance:null,reportingCount:0,totalCount:e}}function Fn(t){let i=0;for(let a of t.units){let s=xn(a.max_airflow);s!==null&&(i+=s)}if(!t.totals_complete||i<=0)return{maxTotalAirflow:i,supplyPct:null,extractPct:null,supplyFillPct:0,extractFillPct:0};let e=a=>{if(!y(a))return{pct:null,fillPct:0};let s=Math.max(0,a),r=Math.min(100,Math.round(s/i*100)),l=s<=0?0:Math.min(100,Math.max(Uo,r));return{pct:r,fillPct:l}},n=e(t.total_supply_air_flow),o=e(t.total_extract_air_flow);return{maxTotalAirflow:i,supplyPct:n.pct,extractPct:o.pct,supplyFillPct:n.fillPct,extractFillPct:o.fillPct}}function zn(t,i,e,n){let o=t.units.filter(m=>m.filter_change_due!==!0&&y(m.days_until_filter_change)&&m.days_until_filter_change<=zo);if(o.length===0)return null;let a=Ct(n);o.sort((m,f)=>m.days_until_filter_change-f.days_until_filter_change||m.name.localeCompare(f.name,a));let s=Math.max(0,Math.round(o[0].days_until_filter_change)),r=o.length===1?e.filter_days.replaceAll("{days}",String(s)):i.filter_soon_multi.replaceAll("{count}",String(o.length)),l=ue(n),c=o.map(m=>{let f=Math.max(0,Math.round(m.days_until_filter_change));return l?`${m.name} (${f}\xA0T.)`:`${m.name} (${f}\xA0d)`}).join(", "),u=i.filter_soon_tooltip.replaceAll("{details}",c);return{count:o.length,minDays:s,label:r,tooltip:u,navigationPath:Bo}}function Bn(t,i,e){let n=Ye(t);if(n.balance===null){let u=Re(t)?i.totals_initializing:i.totals_incomplete;return{known:!1,direction:"balanced",fillStartPct:50,fillWidthPct:0,deltaValue:u,directionLabel:u}}let o=Math.round(n.balance);if(o===0)return{known:!0,direction:"balanced",fillStartPct:50,fillWidthPct:0,deltaValue:"0",directionLabel:e.balanced};let a=n.supply!==null?Math.max(0,n.supply):0,s=n.extract!==null?Math.max(0,n.extract):0,r=Math.max(No,Math.abs(o),Math.round((a+s)/2)),l=Math.min(1,Math.abs(o)/r),c=Math.min(fn,Math.max(Vo,Math.round(l*fn)));return o>0?{known:!0,direction:"positive",fillStartPct:50-c,fillWidthPct:c,deltaValue:`+${o}`,directionLabel:i.balance_positive}:{known:!0,direction:"negative",fillStartPct:50,fillWidthPct:c,deltaValue:`\u2212${Math.abs(o)}`,directionLabel:i.balance_negative}}function Nn(t){let i=Q(t),e=Ye(t),n=e.complete?T(t.configured_unit_count):e.reportingCount;if(e.supply!==null&&e.extract!==null&&n>0){let o=Math.max(0,e.supply),a=Math.max(0,e.extract),s=Math.round((o+a)/(2*n));if(s>0)return Math.min(i,s)}return Math.min(i,Math.max(1,ne))}function Vn(t){return mn(t)}function Un(t,i){return Array.isArray(t.saved_favorites)?{favorites:pn(t.saved_favorites),fromBackend:!0}:{favorites:hn(t.entry_id,i),fromBackend:!1}}function jo(t,i){let e=i.trim();if(!e)return!1;if(t.device_id&&t.device_id===e)return!0;let n=e.toLowerCase();return t.key.toLowerCase()===n||t.name.toLowerCase()===n}function yn(t,i){let e=t.length;if(e===0)return!1;let n=[...t].sort((o,a)=>a-o);for(let o=0;o<e;o+=1)if(i>e*n[o]+o)return!1;return!0}function Gn(t){let i=new Set;for(let e of t.alerts)e.code==="unit_frost"&&e.unit_key&&i.add(e.unit_key);return i}function Kn(t,i){return t.frost_protection_active===!0||i.has(t.key)}function Se(t){if(t.gateway_connected===!1)return!1;let i=Gn(t);return t.alerts.some(e=>e.code==="unit_frost"&&!e.unit_key)?t.available_unit_count>0||t.units.some(e=>e.available):t.units.some(e=>e.available&&Kn(e,i))}function Wn(t,i,e){return i!==e&&Se(t)}function jn(t,i){let e=(d,g=0)=>({canInvoke:!1,supplyDevices:[],extractDevices:[],participantCount:g,blockReason:d});if(i.gateway_connected===!1)return e("gateway_offline");let n=Gn(i),o=d=>{let g=[],b=new Set;for(let S of d){let H=i.units.find(D=>jo(D,S));if(!H)return{units:[],complete:!1};b.has(H.key)||(b.add(H.key),g.push(H))}return{units:g,complete:g.length>0}},a=o(t.supply_units),s=o(t.extract_units);if(!a.complete||!s.complete)return e("missing_unit");let r=new Set(a.units.map(d=>d.key));if(s.units.some(d=>r.has(d.key)))return e("missing_unit");let l=[...a.units,...s.units],c=[],u=[],m=!1;for(let d of l){let g=G(d.device_id);if(!d.available||!g)return e("offline",l.length);Kn(d,n)&&(m=!0),r.has(d.key)?c.push(g):u.push(g)}if(m)return e("frost",l.length);let f=Math.max(1,Math.round(t.airflow)),C=a.units.map(d=>y(d.max_airflow)?Math.floor(d.max_airflow):0),x=s.units.map(d=>y(d.max_airflow)?Math.floor(d.max_airflow):0),p;if(t.balance_airflow){let d=Math.max(C.length,x.length)*f;p=yn(C,d)&&yn(x,d)}else p=C.every(d=>f<=d)&&x.every(d=>f<=d);return p?{canInvoke:!0,supplyDevices:c,extractDevices:u,participantCount:l.length}:e("capacity",l.length)}function ht(t,i){let e=Math.abs(t-Math.round(t))<.05?0:1;return de(t,e,i)}function dt(t,i){return kt(Math.round(t),i)}function qo(t){let i=t.ventilation_concept;return i!==null&&i.level_reached==="below_moisture_protection"&&!i.under_ventilation_hint&&Me(t)==="off"}function qn(t,i,e){let n=t.ventilation_concept;if(!n)return null;if(qo(t))return{tone:"neutral",label:i.din_level_ventilation_off,icon:"mdi:fan-off",muted:!0};let o=n.level_reached;return{tone:Qo(o),label:Yo(o,i,e),icon:vt(o),muted:o===null}}function Qo(t){switch(t){case"below_moisture_protection":return"warn";case"moisture_protection":return"neutral";case"reduced":return"info";case"nominal":case"intensive":return"ok";case null:return"neutral"}}function Qn(t){if(!y(t.current_airflow_m3h)||t.current_airflow_m3h<=0)return[0,0,0,0];let i=t.current_airflow_m3h,e=[t.moisture_protection_m3h,t.reduced_m3h,t.nominal_m3h,t.intensive_m3h],n=[0,0,0,0],o=0;for(let a=0;a<4;a+=1){let s=e[a];if(!y(s)||s<0){n[a]=0;continue}if(s<=o){n[a]=i>=s?100:0;continue}i<=o?n[a]=0:i>=s?n[a]=100:n[a]=Math.min(100,Math.max(0,Math.round((i-o)/(s-o)*100))),o=s}return n}function Yn(t,i,e,n){if(!y(t.current_airflow_m3h))return null;let o=`${dt(t.current_airflow_m3h,n)}\xA0${e.m3h_unit}`;if(y(t.nominal_m3h)&&t.nominal_m3h>=0){let a=`${dt(t.nominal_m3h,n)}\xA0${e.m3h_unit}`;return k(i.din_target_ratio,{current:o,target:a})}return o}function Zn(t,i,e){if(!y(t.house_air_change_rate)||t.house_air_change_rate<0||!y(t.total_room_volume_m3)||t.total_room_volume_m3<=0)return null;let n=de(t.house_air_change_rate,2,e),o=ht(t.total_room_volume_m3,e),a=k(i.din_house_ach_summary,{rate:n,volume:o}),s=y(t.current_airflow_m3h)?k(i.din_house_ach_tooltip,{flow:Math.round(t.current_airflow_m3h),volume:o}):null;return{label:a,tooltip:s}}function Yo(t,i,e){switch(t){case"below_moisture_protection":return i.din_level_below_moisture_protection;case"moisture_protection":return i.din_level_moisture_protection;case"reduced":return i.din_level_reduced;case"nominal":return i.din_level_nominal;case"intensive":return i.din_level_intensive;case null:return e.waiting}}function vt(t){switch(t){case"below_moisture_protection":return"mdi:water-alert-outline";case"moisture_protection":return"mdi:water-check-outline";case"reduced":return"mdi:fan-chevron-down";case"nominal":return"mdi:fan";case"intensive":return"mdi:fan-chevron-up";case null:return"mdi:clock-outline"}}function bn(t,i,e){let n=Math.round(t);return n===100&&y(i)&&y(e)&&i<e?99:n}function Xn(t,i,e){if(y(t.nominal_coverage_pct)){let n=Math.max(0,t.nominal_coverage_pct),o=bn(n,t.current_airflow_m3h,t.nominal_m3h),a=Pe(o,0,e);return{basis:"nominal",rawPct:n,label:i.din_coverage_nominal.replaceAll("{pct}",a),progressValue:Math.min(100,o),progressMax:100}}if(y(t.moisture_protection_coverage_pct)){let n=Math.max(0,t.moisture_protection_coverage_pct),o=bn(n,t.current_airflow_m3h,t.moisture_protection_m3h),a=Pe(o,0,e);return{basis:"fl",rawPct:n,label:i.din_coverage_fl.replaceAll("{pct}",a),progressValue:Math.min(100,o),progressMax:100}}return{basis:null,rawPct:null,label:null,progressValue:null,progressMax:100}}function Ze(t){return`din_${t}`}function ae(t){switch(t){case"din_fl":return"fl";case"din_rl":return"rl";case"din_nl":return"nl";case"din_il":return"il";default:return null}}function Le(t,i){let e=Te(t);if(!e||e.targetCount<=0||!y(i)||i<=0)return null;let n=Q(t),o=n<=_n||t.units.some(m=>m.available&&y(m.max_airflow)&&Math.round(m.max_airflow)<=_n),a=Math.min(n,o?Fo:Eo),s=e.targetCount,r=Math.max(s,T(t.configured_unit_count)),l=Math.ceil(i*Oo/s),c=Math.min(n,Math.max(a,l)),u=c*s;return{perUnitM3h:c,totalM3h:u,targetCount:s,configuredCount:r,partial:s<r,reachesTarget:u>=i,capped:l>n}}function Zo(t){return t<=0?"off":t<.25?"low":t<.4?"reduced":t<=.8?"nominal":"high"}function Jn(t){switch(t){case"off":return"mdi:minus-circle-outline";case"low":return"mdi:arrow-down-circle-outline";case"reduced":return"mdi:chevron-down-circle-outline";case"nominal":return"mdi:check-circle-outline";case"high":return"mdi:arrow-up-circle-outline"}}function eo(t,i){switch(t){case"off":return i.din_ach_band_off;case"low":return i.din_ach_band_low;case"reduced":return i.din_ach_band_reduced;case"nominal":return i.din_ach_band_nominal;case"high":return i.din_ach_band_high}}function to(t,i,e,n){let o=[{key:"fl",code:"FL",level:"moisture_protection",label:i.din_target_fl,description:i.din_target_fl_desc,value:t.moisture_protection_m3h},{key:"rl",code:"RL",level:"reduced",label:i.din_target_rl,description:i.din_target_rl_desc,value:t.reduced_m3h},{key:"nl",code:"NL",level:"nominal",label:i.din_target_nl,description:i.din_target_nl_desc,value:t.nominal_m3h},{key:"il",code:"IL",level:"intensive",label:i.din_target_il,description:i.din_target_il_desc,value:t.intensive_m3h}],a=y(t.current_airflow_m3h)?t.current_airflow_m3h:null,s=[];for(let r of o){if(!y(r.value)||r.value<0)continue;let l=t.level_reached===r.level,c=l||a!==null&&a>=r.value;s.push({key:r.key,code:r.code,level:r.level,label:r.label,description:r.description,airflowM3h:r.value,formattedAirflow:`${dt(r.value,n)}\xA0${e.m3h_unit}`,isCurrent:l,isReached:c})}return s}function no(t,i,e){if(t.source==="planner")return i.din_source_planner;let n=y(t.living_area_m2)&&t.living_area_m2>0?ht(t.living_area_m2,e):"\u2014";return(t.source==="mixed"?i.din_source_mixed:i.din_source_formula).replaceAll("{area}",n)}function oo(t,i,e){if(!t.under_ventilation_hint||!y(t.below_moisture_protection_hours)||t.below_moisture_protection_hours<0)return null;let n=ht(t.below_moisture_protection_hours,e);return i.din_under_vent_banner.replaceAll("{hours}",n)}function io(t,i){let e=[];for(let n of t){if(!y(n.air_change_rate)||n.air_change_rate<0)continue;let o=`${de(n.air_change_rate,2,i)}\xA0h\u207B\xB9`;e.push({key:n.key,name:n.name,rate:n.air_change_rate,band:Zo(n.air_change_rate),formattedRate:o,label:`${n.name}: ${o}`,navigationPath:n.navigation_path,entityId:G(n.air_change_rate_entity_id)})}return e}function ao(t){return G(t.entity_id)}function K(t,i){return Math.min(i,Math.max(0,Math.round(t)))}function Xo(t){let i=Math.round(t);return i>=0?`+${i}`:`\u2212${Math.abs(i)}`}function Jo(t,i){let e=ue(i);switch(t){case"frost":return e?"Frostschutz":"Frost lock";case"offline":case"gateway_offline":return"Offline";case"capacity":return e?"Kapazit\xE4t":"Capacity";case"missing_unit":return e?"Pr\xFCfen":"Check rooms";default:return null}}function ro(t){let{actionError:i,hasRetryBatch:e,retryLabel:n,house:o,common:a,baseDisabled:s,onRetryRemaining:r,onDismiss:l}=t;return Ce({content:Yt({message:i,actionsClass:"mv-house-error-actions",retry:e?{label:n??o.retry_remaining,onRetry:r,disabled:s,extraClass:"mv-house-retry-remaining",dataAction:"retry-remaining"}:null,dismissLabel:a.close,onDismiss:l,dismissDataAction:"dismiss-error"}),role:"alert",politeness:"assertive",extraClass:"mv-house-error-live"})}function so(t){let{host:i,data:e,cvPath:n,cvFavorites:o,cvFavoritesFromBackend:a,lang:s,busy:r,busyTargetCount:l,busyDoneCount:c,animPaused:u,presetMenuOpen:m,cvMenuOpen:f,customOpen:C,customPanel:x,allOffConfirmPanel:p,intensiveConfirmPanel:d,confirm:g,house:b,common:S,controlsDisabled:H,baseDisabled:D,onTogglePresetMenu:V,onClosePresetMenu:M,onToggleCvMenu:X,onCloseCvMenu:$,onMenuTriggerKeyDown:R,onApplyPreset:W,onApplySensorMode:J,onApplyProgramMode:O,onIntensiveClick:A,onApplyCvFavorite:E,onBlockedCvFavorite:fe,onToggleCustomSlider:ge,onToggleConfirmAllOff:se}=t,F=Me(e),ye=qe(e),j=We(e),z=ve(e),ee=wn.map(_=>({spec:_,label:$n(_.id,S),state:je(e,_.id)})).filter(_=>_.state.configuredCapableCount>0),Y=Pn(e),P=ke(e),q=_e(e,!0),w=_e(e,!1),I=D||ye.length===0,te=D||z.onlineCapableCount===0,le=ee.some(_=>!D&&_.state.onlineCapableCount>0),be=I&&(!j||te)&&!le,He=D||(P.state==="partial"?q.length===0&&w.length===0:P.allOnlineActive?w.length===0:q.length===0),Oe=e.configured_unit_count>=2&&(!!n||o.length>0),ce=On(e,b),ft=u?"mv-pending-pulse is-paused":"mv-pending-pulse",Je=[b.preset_all_hint];j&&Je.push(b.preset_sensor_tooltip),Y&&Je.push(b.preset_intensive_tooltip);let Ho=Je.join(" "),Ie=Math.max(e.configured_unit_count,e.units.length),we=[];j&&z.activeCount>0&&we.push({label:S.mode_automatic,icon:"mdi:fan-auto",state:z});for(let _ of ee)_.state.activeCount>0&&we.push({label:_.label,icon:_.spec.icon,state:_.state});let Ee=b.preset_menu_label,et="mdi:fan",Fe="";if(F==="low"||F==="medium"||F==="high"){let _=mt.find(L=>L.id===F);Ee=Ke(F,b,S),et=_?.icon??"mdi:fan",Fe="is-active"}else if(we.length===1){let _=we[0];if(et=_.icon,_.state.state==="all"&&_.state.allUnitsCapable)Ee=_.label,Fe="is-active";else{let L=Ie>0?Ie:_.state.onlineCapableCount;Ee=`${_.label} (${_.state.activeCount}/${L})`,Fe="is-partial"}}let gt=_=>_.activeCount>0&&(_.state==="partial"||!_.allUnitsCapable)?`${_.activeCount}/${Ie>0?Ie:_.onlineCapableCount}`:null,ze=[{kind:"heading",label:S.quick_mode,className:"mv-house-menu-heading"},...mt.map(_=>{let L=Ke(_.id,b,S);return{label:L,icon:_.icon,active:F===_.id,disabled:I,role:"menuitemradio",onSelect:()=>{M(),W(_,L)}}})];if(j||ee.length>0){ze.push("divider",{kind:"heading",label:S.operation_mode,className:"mv-house-menu-heading"}),j&&ze.push({label:S.mode_automatic,icon:"mdi:fan-auto",meta:gt(z),active:we.length===1&&z.state==="all",disabled:te,role:"menuitemradio",onSelect:()=>{M(),J()}});for(let _ of ee)ze.push({label:_.label,icon:_.spec.icon,meta:gt(_.state),active:we.length===1&&_.state.state==="all",disabled:D||_.state.onlineCapableCount===0,role:"menuitemradio",onSelect:()=>{M(),O(_.spec.id,_.label)}})}let $o=Math.max(P.onlineCapableCount,P.configuredCapableCount),Po=P.state==="partial"?`${S.intensive} (${P.activeCount}/${$o})`:S.intensive,Ao=P.state==="all"?"is-active":P.state==="partial"?"is-partial":"",yt=o.map(_=>{let L=jn(_,e),To=`${_.supply_units.length}\u2192${_.extract_units.length} \xB7 ${_.airflow}\xA0${S.m3h_unit}`,bt=L.canInvoke?null:Jo(L.blockReason,s),tt=[To];_.balance_airflow||tt.push(b.cross_vent_unbalanced_badge),bt&&tt.push(bt);let Mo=tt.join(" \xB7 "),wt=L.canInvoke&&!D,Ro=!!n,Lo=[_.balance_airflow?"":"mv-house-fav-unbalanced",L.canInvoke?"":"mv-house-fav-blocked"].filter(Boolean).join(" ");return{label:_.name,icon:L.canInvoke?"mdi:star-outline":L.blockReason==="frost"?"mdi:snowflake-alert":"mdi:alert-circle-outline",meta:Mo,extraClass:Lo||void 0,disabled:r||!wt&&!Ro,role:"menuitem",onSelect:()=>{$(),wt?E(_,L):fe(_,L)}}});n&&yt.push("divider",{label:b.cross_vent_open_studio_menu,icon:"mdi:swap-horizontal-bold",role:"menuitem",onSelect:()=>{$(),N(n,{host:i})}});let Do=c>0&&l>1?k(b.batch_progress,{done:c,total:l}):k(l===1?b.applying_one:b.applying,{count:l});return h`
    <div class="mv-actions-block">
      <div class="mv-actions-head">
        <div class="mv-actions-head-left">
          <span>${b.quick_actions}</span>
          <mv-tooltip .text=${Ho} .label=${b.quick_actions}></mv-tooltip>
          <span class="mv-house-status-live" role="status" aria-live="polite" aria-atomic="true">
            ${r?U(i,{icon:"mdi:progress-clock",label:h`<span class="mv-chip-truncate">${Do}</span>`,tone:"info",compact:!0,extraClass:ft}):ce?U(i,{icon:ce.icon,label:h`<span class="mv-chip-truncate">${ce.label}</span>`,tone:ce.tone,compact:!0,extraClass:ce.kind==="pending"?ft:void 0,tooltip:{text:ce.tooltip,label:ce.label}}):v}
          </span>
        </div>
      </div>

      <div class="mv-presets-row" aria-busy=${r?"true":v}>
        <div class="mv-menu-anchor" data-menu="preset">
          <button
            type="button"
            class="mv-btn-secondary mv-preset-btn mv-preset-menu-trigger ${Fe} ${m?"is-active":""}"
            aria-haspopup="menu"
            aria-expanded=${m?"true":"false"}
            ?disabled=${be}
            @click=${V}
            @keydown=${_=>R(_,"preset")}
          >
            <ha-icon icon=${et} aria-hidden="true"></ha-icon>
            <span>${Ee}</span>
            <ha-icon
              class="mv-house-chevron ${m?"is-open":""}"
              icon="mdi:chevron-down"
              aria-hidden="true"
            ></ha-icon>
          </button>
          ${lt({open:m,items:ze,ariaLabel:b.preset_menu_label,align:"start",extraClass:"mv-house-mode-menu",onClose:()=>M(!0),restoreFocusTo:i.shadowRoot?.querySelector(".mv-preset-menu-trigger")})}
        </div>

        ${Y?h`
                <div class="mv-menu-anchor mv-confirm-anchor" data-menu="confirm-intensive">
                  <button
                    type="button"
                    class="mv-btn-secondary mv-preset-btn mv-preset-intensive ${Ao}"
                    aria-pressed=${P.state==="partial"?v:P.state==="all"?"true":"false"}
                    aria-expanded=${P.state==="partial"?g.is("intensive_partial")?"true":"false":v}
                    aria-controls=${P.state==="partial"&&g.is("intensive_partial")?"mv-house-intensive-confirm-bar":v}
                    ?disabled=${He}
                    @click=${A}
                  >
                    <ha-icon icon="mdi:fan-plus" aria-hidden="true"></ha-icon>
                    <span>${Po}</span>
                  </button>
                  ${d}
                </div>
              `:v}

        ${Oe?o.length>0?h`
                  <div class="mv-menu-anchor" data-menu="cv">
                    <button
                      type="button"
                      class="mv-btn-secondary mv-preset-btn mv-preset-cv ${e.active_cross_ventilation.active||f?"is-active":""}"
                      aria-haspopup="menu"
                      aria-expanded=${f?"true":"false"}
                      ?disabled=${r}
                      @click=${X}
                      @keydown=${_=>R(_,"cv")}
                    >
                      <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
                      <span>${b.cross_vent_studio_btn}</span>
                      <ha-icon
                        class="mv-house-chevron ${f?"is-open":""}"
                        icon="mdi:chevron-down"
                        aria-hidden="true"
                      ></ha-icon>
                    </button>
                    ${lt({open:f,items:yt,ariaLabel:b.cross_vent_favorites_heading,align:"start",extraClass:"mv-house-fav-menu",footer:a?void 0:h`<span>${b.cross_vent_browser_local}</span>`,onClose:()=>$(!0),restoreFocusTo:i.shadowRoot?.querySelector(".mv-preset-cv")})}
                  </div>
                `:h`
                  <button
                    type="button"
                    class="mv-btn-secondary mv-preset-btn mv-preset-cv ${e.active_cross_ventilation.active?"is-active":""}"
                    @click=${()=>{n&&N(n,{host:i})}}
                  >
                    <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
                    <span>${b.cross_vent_studio_btn}</span>
                    <ha-icon
                      class="mv-house-chevron"
                      icon="mdi:chevron-right"
                      aria-hidden="true"
                    ></ha-icon>
                  </button>
                `:v}

        <div class="mv-menu-anchor mv-custom-anchor" data-menu="custom">
          <button
            type="button"
            class="mv-btn-secondary mv-preset-btn mv-preset-custom ${C?"is-active":""}"
            aria-expanded=${C?"true":"false"}
            aria-controls=${C?"mv-house-custom-panel":v}
            ?disabled=${H}
            @click=${ge}
          >
            <ha-icon icon="mdi:tune-variant" aria-hidden="true"></ha-icon>
            <span>${b.preset_custom}</span>
            <ha-icon
              class="mv-house-chevron ${C?"is-open":""}"
              icon="mdi:chevron-down"
              aria-hidden="true"
            ></ha-icon>
          </button>
          ${x}
        </div>

        <div class="mv-menu-anchor mv-confirm-anchor is-end" data-menu="confirm-off">
          <button
            type="button"
            class="mv-btn-secondary mv-preset-btn mv-preset-off ${g.is("all_off")?"is-confirming":""} ${F==="off"?"is-active":""}"
            aria-expanded=${g.is("all_off")?"true":"false"}
            aria-controls=${g.is("all_off")?"mv-house-confirm-bar":v}
            ?disabled=${H}
            @click=${se}
          >
            <ha-icon icon="mdi:power" aria-hidden="true"></ha-icon>
            <span>${Ke("off",b,S)}</span>
          </button>
          ${p}
        </div>
      </div>
    </div>
  `}function lo(t){let{data:i,customOpen:e,customCoupled:n,customSupply:o,customExtract:a,customSupplyPreview:s,customExtractPreview:r,busy:l,house:c,common:u,lang:m,controlsDisabled:f,onToggleCustomCoupled:C,onCustomPreview:x,onCustomCommit:p,onCustomCancel:d,onCancelCustomPanel:g,onApplyCustom:b}=t;if(!e)return v;let S=oe(xe,m),H=Q(i),D=Se(i),V=n||D,M=K(o,H),X=K(V?o:a,H),$=K(s??M,H),R=K(V?s??M:r??X,H),W=$===0&&R===0,J=$!==R,O=$===R?$:`${$}/${R}`;return h`
    <div
      id="mv-house-custom-panel"
      class="mv-custom-panel"
      role="region"
      aria-label=${c.custom_panel_label}
    >
      <div class="mv-custom-head">
        <span class="mv-custom-link-status">
          ${u.airflow} · ${V?S.coupled_label:S.uncoupled_label}
        </span>
        <span class="mv-custom-headline">
          ${$===R?h`<span class="mv-custom-hero-val">${$}</span><span class="mv-custom-hero-unit">${u.m3h_unit}</span>`:h`<span class="mv-sr-only">${`${u.supply} ${$} ${u.m3h_unit}, ${u.extract} ${R} ${u.m3h_unit}`}</span><bdi dir="ltr" class="mv-custom-split-nums" aria-hidden="true"><span class="mv-custom-split-val">${$}<span class="mv-custom-arrow is-supply">↑</span></span><span class="mv-custom-hero-sep">/</span><span class="mv-custom-split-val">${R}<span class="mv-custom-arrow is-extract">↓</span></span></bdi><span class="mv-custom-hero-unit" aria-hidden="true">${u.m3h_unit}</span>`}
        </span>
      </div>

      ${Ce({role:"alert",politeness:"assertive",extraClass:"mv-custom-warn-live",content:D?he({severity:"info",icon:"mdi:snowflake-alert",title:S.frost_split_blocked}):J?he({severity:"warning",icon:"mdi:alert-outline",title:k(c.custom_imbalance_warning,{delta:Xo($-R)})}):v})}

      <div class="mv-custom-sliders">
        ${Xt({linked:V,disabled:f,locked:D,ariaLabel:S.link_toggle_aria,title:D?S.frost_split_blocked:`${V?S.coupled_label:S.uncoupled_label} \u2014 ${S.link_toggle_aria}`,extraClass:"mv-custom-bracket",onClick:()=>C(H)})}
        <div class="mv-custom-slider-rows">
          <div class="mv-custom-slider-row">
            <span class="mv-custom-slider-label is-supply">
              <ha-icon icon="mdi:home-import-outline" aria-hidden="true"></ha-icon>
              <span>${u.supply}</span>
            </span>
            <mv-airflow-slider
              data-stream="supply"
              .value=${at($)}
              .min=${0}
              .max=${H}
              .tone=${"supply"}
              .disabled=${f}
              .label=${u.supply}
              .unitLabel=${u.m3h_unit}
              @airflow-preview=${A=>x("supply",A)}
              @airflow-commit=${A=>p("supply",A)}
              @airflow-cancel=${()=>d("supply")}
            ></mv-airflow-slider>
          </div>
          <div class="mv-custom-slider-row">
            <span class="mv-custom-slider-label is-extract">
              <ha-icon icon="mdi:home-export-outline" aria-hidden="true"></ha-icon>
              <span>${u.extract}</span>
            </span>
            <mv-airflow-slider
              data-stream="extract"
              .value=${at(R)}
              .min=${0}
              .max=${H}
              .tone=${"extract"}
              .disabled=${f}
              .label=${u.extract}
              .unitLabel=${u.m3h_unit}
              @airflow-preview=${A=>x("extract",A)}
              @airflow-commit=${A=>p("extract",A)}
              @airflow-cancel=${()=>d("extract")}
            ></mv-airflow-slider>
          </div>
        </div>
      </div>

      <div class="mv-custom-foot">
        ${W?h`<span class="mv-custom-guard-hint">${c.custom_use_all_off}</span>`:v}
        <div class="mv-custom-actions">
          <button
            type="button"
            class="mv-btn-secondary"
            ?disabled=${l}
            @click=${g}
          >
            ${u.cancel}
          </button>
          <button
            type="button"
            class="mv-btn-tonal"
            ?disabled=${f||W||D&&J}
            aria-busy=${l?"true":v}
            @click=${()=>b($,R)}
          >
            <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
            <span>
              ${k(c.custom_apply,{value:O})}
            </span>
          </button>
        </div>
      </div>
    </div>
  `}function co(t){let{data:i,confirm:e,house:n,common:o,controlsDisabled:a,airflowTargetCount:s,onConfirmAllOff:r}=t;if(!e.is("all_off"))return v;let l=s<i.configured_unit_count?k(n.confirm_all_off_partial,{count:s,total:i.configured_unit_count}):k(n.confirm_all_off,{count:s});return h`
    <div
      id="mv-house-confirm-bar"
      class="mv-confirm-bar is-warn mv-house-confirm-popout"
      role="region"
      aria-label=${n.confirm_all_off_label}
      @keydown=${e.handleKeydown}
    >
      <span>${l}</span>
      <div class="mv-confirm-actions">
        <button
          type="button"
          class="mv-btn-secondary mv-confirm-cancel"
          @click=${e.cancel}
        >
          ${o.cancel}
        </button>
        <button
          type="button"
          class="mv-btn-secondary is-danger"
          ?disabled=${a}
          @click=${r}
        >
          ${n.confirm_all_off_btn}
        </button>
      </div>
    </div>
  `}function uo(t){let{data:i,confirm:e,house:n,common:o,baseDisabled:a,onToggleIntensive:s}=t;if(!e.is("intensive_partial"))return v;let r=ke(i);if(r.state!=="partial")return v;let l=_e(i,!0),c=_e(i,!1),u=Math.max(r.onlineCapableCount,r.configuredCapableCount),m=k(n.intensive_partial_title,{active:r.activeCount,total:u});return h`
    <div
      id="mv-house-intensive-confirm-bar"
      class="mv-confirm-bar is-warn mv-house-confirm-popout"
      role="region"
      aria-label=${m}
      @keydown=${e.handleKeydown}
    >
      <span>${m}</span>
      <div class="mv-confirm-actions">
        <button
          type="button"
          class="mv-btn-secondary mv-confirm-cancel"
          @click=${e.cancel}
        >
          ${o.cancel}
        </button>
        ${c.length>0?h`
                <button
                  type="button"
                  class="mv-btn-secondary"
                  data-action="intensive-stop-active"
                  ?disabled=${a}
                  @click=${()=>s(!0)}
                >
                  ${k(n.intensive_stop_active,{count:c.length})}
                </button>
              `:v}
        ${l.length>0?h`
                <button
                  type="button"
                  class="mv-btn-tonal"
                  data-action="intensive-start-remaining"
                  ?disabled=${a}
                  @click=${()=>s(!1)}
                >
                  ${k(n.intensive_start_remaining,{count:l.length})}
                </button>
              `:v}
      </div>
    </div>
  `}var mo={fl:0,rl:1,nl:2,il:3};function ei(t,i,e){let n=i.reachesTarget?i.partial?e.din_stage_confirm_partial:e.din_stage_confirm_all:i.partial?e.din_stage_confirm_capped_partial:e.din_stage_confirm_capped;return k(n,{count:i.targetCount,total:i.configuredCount,per_unit:i.perUnitM3h,total_flow:i.totalM3h,target:t.formattedAirflow})}function po(t,i,e,n){let o=t.ventilation_concept,a=qn(t,e,n);if(!o||!a)return null;let s=a.tone,r=a.label,l=a.icon,c=Xn(o,e,i),u=a.muted?"is-muted tone-neutral":s==="neutral"?"tone-neutral":`is-${s}`;return{concept:o,levelTone:s,levelLabel:r,levelIcon:l,coverage:c,levelChipToneCls:u}}function ho(t){let{data:i,dinOpen:e,lang:n,house:o,common:a,onOpenDinDialog:s}=t,r=po(i,n,o,a);return r?h`
    <button
      type="button"
      class="hc-din-trigger"
      aria-haspopup="dialog"
      aria-expanded=${e?"true":"false"}
      @click=${s}
    >
      <span class="hc-din-trigger-start">
        <ha-icon
          class="hc-din-title-icon"
          icon="mdi:home-analytics"
          aria-hidden="true"
        ></ha-icon>
        <span class="hc-din-title">${o.din_section_title}</span>
      </span>
      <span class="hc-din-trigger-end">
        <span class="mv-chip is-compact hc-din-level-badge ${r.levelChipToneCls}">
          <ha-icon icon=${r.levelIcon} aria-hidden="true"></ha-icon>
          <span>${r.levelLabel}</span>
        </span>
        ${r.coverage.label!==null?h`<span class="hc-din-summary-cov">${r.coverage.label}</span>`:v}
        <ha-icon
          class="hc-din-trigger-chevron"
          icon="mdi:chevron-right"
          aria-hidden="true"
        ></ha-icon>
      </span>
    </button>
  `:v}function vo(t){let{host:i,data:e,allowRoomNav:n,dinOpen:o,confirm:a,controlsDisabled:s,busy:r,lang:l,house:c,common:u,onCloseDinDialog:m,onCancelDinDialog:f,onDinDialogClosed:C,onSelectDinStage:x,onConfirmDinStage:p}=t,d=po(e,l,c,u);if(!d)return v;let{concept:g,levelTone:b,levelLabel:S,levelIcon:H,coverage:D,levelChipToneCls:V}=d,M=to(g,c,u,l),X=Qn(g),$=Yn(g,c,u,l),R=no(g,c,l),W=oo(g,c,l),J=e.alerts.some(w=>w.code==="din_under_ventilation"),O=io(e.units,l),A=Zn(g,c,l),E=ao(g),fe=y(g.current_airflow_m3h),ge=fe&&M.length>0,se=M.map(w=>X[mo[w.key]]),F=se.length>0?Math.round(se.reduce((w,I)=>w+I,0)/se.length):0,ye=k(c.din_stage_progress_aria,{level:S}),j=M.length!==4?`--hc-din-seg-cols:${M.length}`:v,z=A?.tooltip!=null?O.length>0?`${A.tooltip} ${c.din_ach_guide_tooltip}`:A.tooltip:null,ee=O.length>0&&z===null,Y=ae(a.pending),P=Y!==null?M.find(w=>w.key===Y)??null:null,q=P!==null?Le(e,P.airflowM3h):null;return h`
    <dialog
      class="mv-dialog hc-din-dialog"
      closedby=${r?"none":"any"}
      aria-labelledby=${o?"mv-house-din-dialog-title":v}
      @cancel=${f}
      @close=${C}
    >
      ${o?h`
              <div class="mv-dialog-surface hc-din-dialog-surface">
                <div class="mv-dialog-header hc-din-dialog-head">
                  <span class="hc-din-dialog-title-row">
                    <ha-icon
                      class="hc-din-title-icon"
                      icon="mdi:home-analytics"
                      aria-hidden="true"
                    ></ha-icon>
                    <h2 id="mv-house-din-dialog-title" class="mv-dialog-title hc-din-dialog-title">
                      ${c.din_section_title}
                    </h2>
                  </span>
                  <button
                    type="button"
                    class="mv-icon-btn hc-din-dialog-close"
                    aria-label=${u.close}
                    title=${u.close}
                    ?disabled=${r}
                    @click=${m}
                  >
                    <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
                  </button>
                </div>

                <div class="mv-dialog-body hc-din-body">
                  ${W!==null?J?h`
                            <div class="hc-din-under-vent-note">
                              <ha-icon icon="mdi:clock-alert-outline" aria-hidden="true"></ha-icon>
                              <span>${W}</span>
                            </div>
                          `:he({severity:"warning",icon:"mdi:alert-outline",title:W}):v}

                  ${fe?v:h`
                          <div class="hc-din-waiting">
                            <ha-icon icon="mdi:clock-outline" aria-hidden="true"></ha-icon>
                            <span>${c.din_waiting_totals}</span>
                          </div>
                        `}

                  ${$!==null||E!==null||ge?h`
                          <div class="hc-din-progress-block">
                            <div class="hc-din-progress-head">
                              ${$!==null?h`<span class="hc-din-current-flow">${$}</span>`:v}
                              <span class="hc-din-progress-end">
                                <span class="mv-chip is-compact hc-din-level-badge ${V}">
                                  <ha-icon icon=${H} aria-hidden="true"></ha-icon>
                                  <span>${S}</span>
                                </span>
                                ${D.label!==null?h`<span class="hc-din-summary-cov">${D.label}</span>`:v}
                                ${E!==null?h`
                                        <button
                                          type="button"
                                          class="hc-din-details-btn"
                                          title=${u.open_details}
                                          aria-label=${`${c.din_details_btn}${$e(l)}${c.din_section_title}`}
                                          @click=${()=>{m(),me(i,E)}}
                                        >
                                          <span>${c.din_details_btn}</span>
                                          <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                                        </button>
                                      `:v}
                              </span>
                            </div>
                            ${ge?h`
                                    <div
                                      class="hc-din-seg-track"
                                      role="progressbar"
                                      aria-label=${ye}
                                      aria-valuemin="0"
                                      aria-valuemax="100"
                                      aria-valuenow=${F}
                                      style=${j}
                                    >
                                      ${M.map(w=>{let I=X[mo[w.key]];return h`
                                          <span class="hc-din-seg" data-stage=${w.key}>
                                            <span
                                              class="hc-din-seg-fill tone-${b}"
                                              style=${`inline-size: ${I}%;`}
                                            ></span>
                                          </span>
                                        `})}
                                    </div>
                                  `:v}
                          </div>
                        `:v}

                  ${M.length>0?h`
                          <div
                            class="hc-din-stages"
                            role="group"
                            aria-label=${c.din_stages_group_label}
                            style=${j}
                          >
                            ${M.map(w=>{let I=Le(e,w.airflowM3h),te=Ze(w.key),le=a.is(te)&&I!==null,be=s||I===null,He=w.isCurrent?`is-current tone-${b}`:w.isReached?`is-reached tone-${b}`:"";return h`
                                <button
                                  type="button"
                                  class="hc-din-stage ${He} ${le?"is-confirming":""}"
                                  aria-current=${w.isCurrent?"step":v}
                                  aria-expanded=${le?"true":"false"}
                                  aria-controls=${le?"mv-house-din-confirm-bar":v}
                                  data-stage=${w.key}
                                  ?disabled=${be}
                                  @click=${()=>x(w.key)}
                                >
                                  <span class="hc-din-stage-head">
                                    <span class="hc-din-stage-title">
                                      <ha-icon
                                        class="hc-din-stage-icon"
                                        icon=${vt(w.level)}
                                        aria-hidden="true"
                                      ></ha-icon>
                                      <span class="hc-din-stage-code">${w.code}</span>
                                      <span class="hc-din-stage-sep" aria-hidden="true">·</span>
                                      <span class="hc-din-stage-name">${w.label}</span>
                                    </span>
                                    ${w.isCurrent?h`
                                            <ha-icon
                                              class="hc-din-stage-check"
                                              icon="mdi:check-circle"
                                              aria-hidden="true"
                                            ></ha-icon>
                                          `:w.isReached?h`
                                              <ha-icon
                                                class="hc-din-stage-check"
                                                icon="mdi:check"
                                                aria-hidden="true"
                                              ></ha-icon>
                                              <span class="mv-sr-only"> (${c.din_stage_reached_sr})</span>
                                            `:v}
                                  </span>
                                  <span class="hc-din-stage-val">${w.formattedAirflow}</span>
                                  <span class="hc-din-stage-desc">${w.description}</span>
                                </button>
                              `})}
                          </div>
                        `:v}

                  ${P!==null&&q!==null?(()=>{let w=k(c.din_stage_apply_label,{stage:P.label});return h`
                            <div
                              id="mv-house-din-confirm-bar"
                              class="mv-confirm-bar ${q.reachesTarget?"":"is-warn"} hc-din-confirm-bar"
                              role="region"
                              aria-label=${w}
                              @keydown=${a.handleKeydown}
                            >
                              <div class="hc-din-confirm-copy">
                                <span class="hc-din-confirm-title">${w}</span>
                                <span class="hc-din-confirm-text">
                                  ${ei(P,q,c)}
                                </span>
                              </div>
                              <div class="mv-confirm-actions">
                                <button
                                  type="button"
                                  class="mv-btn-secondary mv-confirm-cancel"
                                  ?disabled=${r}
                                  @click=${a.cancel}
                                >
                                  ${u.cancel}
                                </button>
                                <button
                                  type="button"
                                  class="mv-btn-tonal hc-din-confirm-apply"
                                  ?disabled=${s||r}
                                  @click=${()=>p(P,q)}
                                >
                                  <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
                                  <span>
                                    ${k(c.din_stage_confirm_btn,{per_unit:q.perUnitM3h})}
                                  </span>
                                </button>
                              </div>
                            </div>
                          `})():v}

                  ${O.length>0||A!==null?h`
                          <div class="hc-din-ach-block">
                            <div class="hc-din-ach-head">
                              <span class="hc-din-ach-heading-wrap">
                                <span class="hc-din-ach-heading">${c.din_room_ach_heading}</span>
                                ${ee?h`
                                        <mv-tooltip
                                          .text=${c.din_ach_guide_tooltip}
                                          .label=${c.din_room_ach_heading}
                                        ></mv-tooltip>
                                      `:v}
                              </span>
                              ${A!==null?h`
                                      <span class="hc-din-house-ach">
                                        <span
                                          class="hc-din-house-ach-text"
                                          title=${z??v}
                                        >
                                          ${A.label}
                                        </span>
                                        ${z!==null?h`
                                                <mv-tooltip
                                                  .text=${z}
                                                  .label=${A.label}
                                                ></mv-tooltip>
                                              `:v}
                                      </span>
                                    `:v}
                            </div>
                            ${O.length>0?h`
                                    <div class="hc-din-ach-chips">
                                      ${O.map(w=>{let I=Z(w.navigationPath,n),te=I?void 0:w.entityId??void 0,le=I||!!te,be=eo(w.band,c),He=`${w.label}${$e(l)}${be}`,Oe=`hc-din-ach-chip ach-${w.band}`;return U(i,{icon:Jn(w.band),label:h`<span>${w.label}</span><span class="mv-sr-only"> (${be})</span>`,title:He,compact:!0,extraClass:le?Oe:`${Oe} is-static`,onClick:I?()=>{m(),N(w.navigationPath,{host:i})}:te?()=>{m(),me(i,te)}:void 0})})}
                                    </div>
                                  `:v}
                          </div>
                        `:v}

                  <div class="hc-din-meta">
                    <span class="hc-din-source">${R}</span>
                    ${g.area_outside_standard_range?h`
                            <span class="hc-din-area-note">
                              <ha-icon icon="mdi:information-outline" aria-hidden="true"></ha-icon>
                              <span>${c.din_area_range_note}</span>
                            </span>
                          `:v}
                    <span class="hc-din-disclaimer">${c.din_disclaimer}</span>
                  </div>
                </div>

                <div class="mv-dialog-footer">
                  <button
                    type="button"
                    class="mv-btn-secondary"
                    ?disabled=${r}
                    @click=${m}
                  >
                    ${u.close}
                  </button>
                </div>
              </div>
            `:v}
    </dialog>
  `}var Xe=2,_t="maintenance",_o="settings";function go(t){let{host:i,data:e,showHeader:n,allowRoomNav:o,error:a,house:s,common:r,onRetryLoad:l}=t,c=Z(_o,o);return h`
    <ha-card>
      ${n?st({icon:e.gateway_connected===!1?"mdi:lan-disconnect":"mdi:home-thermometer-outline",badgeTone:e.gateway_connected===!1?"error":"info",title:s.title,heading:!0}):v}
      <div class="mv-stack">
        ${Ge(a,r.retry,l)}
        <div class="mv-house-empty-gateway" role="status">
          <div class="mv-house-empty-head">
            <ha-icon icon="mdi:radio-tower" aria-hidden="true"></ha-icon>
            <h3 class="mv-house-empty-title">${s.empty_gateway_title}</h3>
          </div>
          <p class="mv-house-empty-body">${s.empty_gateway_body}</p>
          ${c?h`
                  <button
                    type="button"
                    class="mv-btn-primary"
                    @click=${()=>N(_o,{host:i})}
                  >
                    <ha-icon icon="mdi:cog-outline" aria-hidden="true"></ha-icon>
                    <span>${s.empty_gateway_open_settings}</span>
                  </button>
                `:v}
        </div>
      </div>
    </ha-card>
  `}function yo(t){let{host:i,hass:e,data:n,showHeader:o,allowRoomNav:a,lang:s,house:r,common:l}=t;if(!o)return v;let c=Ln(n,r,l),u=zn(n,r,l,s),m=n.outdoor_air_temperature,f=n.outdoor_temperature_entity_id,C=y(m)?k(l.outdoor_temp_chip,{temp:St(m,1,s,Be(e,f))}):null,x=Z(_t,a);return st({icon:n.gateway_connected===!1?"mdi:lan-disconnect":"mdi:home-thermometer-outline",badgeTone:Rn(n),title:r.title,heading:!0,trailing:h`
      <span class="mv-house-header-end">
        ${C!==null?U(i,{icon:"mdi:thermometer",label:C,entityId:f}):v}
        ${u!==null?U(i,{icon:"mdi:air-filter",label:u.label,tone:"warn",title:u.tooltip,onClick:Z(u.navigationPath,a)?()=>N(u.navigationPath,{host:i}):void 0}):v}
        ${U(i,{icon:c.icon,label:c.label,tone:c.tone,muted:c.tone==="subtle"||c.tone==="muted",onClick:x?()=>N(_t,{host:i}):void 0,entityId:x?void 0:n.gateway_entities.gateway_connectivity})}
      </span>
    `})}function bo(t){let{host:i,data:e,alerts:n,allowRoomNav:o,compactAlerts:a,alertsExpanded:s,house:r,common:l,lang:c,onToggleExpanded:u}=t,m=n.length>0?In(n):[];if(a&&m.length>0&&!s){let p=m[0],d=p.severity==="error"||p.severity==="warning"?p.severity:"info",g=d==="error"?"mdi:alert-circle-outline":d==="warning"?"mdi:alert-outline":"mdi:information-outline",b=k(m.length===1?r.alerts_summary_one:r.alerts_summary_many,{count:m.length,first:p.title});return h`
      <div class="mv-alert-stack" role="status" aria-live="polite">
        <button
          type="button"
          class="mv-alert-row sev-${d} mv-house-alerts-summary"
          aria-expanded="false"
          @click=${()=>u(!0)}
        >
          <ha-icon class="mv-alert-row-icon" icon=${g} aria-hidden="true"></ha-icon>
          <span class="mv-house-alerts-summary-text">${b}</span>
          <ha-icon
            class="mv-house-alerts-summary-chevron"
            icon="mdi:chevron-down"
            aria-hidden="true"
          ></ha-icon>
        </button>
      </div>
    `}let f=s?m:m.slice(0,Xe),C=m.length-f.length,x=m.length>Xe||a&&m.length>0&&s;return h`
    <div
      class="mv-alert-stack ${m.length===0?"is-empty":""}"
      role="status"
      aria-live="polite"
    >
      ${f.map(p=>{let d=`${l.open_details}${$e(c)}${p.title}`,g=p.navigation_path??(p.code==="gateway_offline"?_t:null),b=Z(g,o)?g:null,S=p.entity_id?.trim()||p.code==="gateway_offline"&&e.gateway_entities.gateway_connectivity?.trim()||"",H=b?h`
              <button
                type="button"
                class="mv-icon-btn mv-house-alert-action"
                aria-label=${d}
                @click=${()=>N(b,{host:i})}
              >
                <ha-icon icon="mdi:chevron-right" aria-hidden="true"></ha-icon>
              </button>
            `:S?h`
                <button
                  type="button"
                  class="mv-icon-btn mv-house-alert-action"
                  aria-label=${d}
                  @click=${()=>me(i,S)}
                >
                  <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                </button>
              `:v;return he({severity:p.severity,title:p.title,detail:p.detail,action:H})})}
      ${x?h`
              <button
                type="button"
                class="mv-btn-secondary mv-house-alerts-toggle"
                aria-expanded=${s?"true":"false"}
                @click=${()=>u(!s)}
              >
                ${s?r.alerts_less:k(r.alerts_more,{count:C})}
              </button>
            `:v}
    </div>
  `}function wo(t){let{data:i,busy:e,house:n,common:o,controlsDisabled:a,baseDisabled:s,onReturnBalanced:r,onReturnSensor:l}=t,c=i.active_cross_ventilation;if(!c.active)return Ce({content:v,role:"status",politeness:"polite",extraClass:"mv-house-cv-live"});let u=Q(i),m=Math.min(u,ne),f=We(i),C=ve(i),x=f&&C.allUnitsCapable,p=s||C.onlineCapableCount===0,d=`\u2191 ${Math.round(c.supply_flow)} \xB7 \u2193 ${Math.round(c.extract_flow)}\xA0${o.m3h_unit}`,g=h`
    <button
      type="button"
      class=${x?"mv-btn-secondary":"mv-btn-tonal"}
      data-action="return-balanced"
      ?disabled=${a}
      aria-busy=${e?"true":v}
      @click=${()=>r(m)}
    >
      <ha-icon icon="mdi:scale-balance" aria-hidden="true"></ha-icon>
      <span>${k(n.cross_vent_return,{value:m})}</span>
    </button>
  `,b=f?h`
        <button
          type="button"
          class=${x?"mv-btn-tonal":"mv-btn-secondary"}
          data-action="return-sensor"
          ?disabled=${p}
          aria-busy=${e?"true":v}
          @click=${()=>l(m)}
        >
          <ha-icon icon="mdi:fan-auto" aria-hidden="true"></ha-icon>
          <span>${o.sensor_control}</span>
        </button>
      `:v;return Ce({role:"status",politeness:"polite",extraClass:"mv-house-cv-live",content:h`
      <div class="mv-cross-banner">
        <div class="mv-cross-banner-info">
          <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
          <div class="mv-cross-banner-text">
            <span class="mv-cross-banner-title">${o.cross_vent_active}</span>
            <span class="mv-cross-banner-flow">${d}</span>
          </div>
        </div>
        <div class="mv-cross-banner-actions">
          ${x?h`${g}${b}`:h`${b}${g}`}
        </div>
      </div>
    `})}function fo(t){let i=y(t.flow)?t.flow:null,e=t.pct!==null?Pe(t.pct,0,t.lang):null,n=e!==null&&t.maxTotalAirflow>0?k(t.house.capacity_tooltip,{pct:e,max:t.maxTotalAirflow}):null,o=t.sideBreakdown??(e!==null?t.stream==="extract"?`${e} \xB7 ${t.label}`:`${t.label} \xB7 ${e}`:t.label),a=h`
    <span class="mv-flow-icon is-${t.stream}${t.active?"":" is-idle"}" aria-hidden="true">
      <ha-icon icon=${t.icon} aria-hidden="true"></ha-icon>
    </span>
  `,s=h`
    <span class="mv-flow-stack">
      <span class="mv-flow-val-row">
        <span class="mv-flow-num-group">
          ${i!==null?h`
                  <span class="mv-flow-num">${Math.round(i)}</span>
                  <span class="mv-flow-unit">${t.common.m3h_unit}</span>
                `:h`
                  <span class="mv-flow-num is-muted" aria-hidden="true">—</span>
                  <span class="mv-sr-only"
                    >${t.initializing?t.common.initializing:t.common.unavailable}</span
                  >
                `}
        </span>
        ${i!==null&&t.partialCountText!==null?h`<span class="mv-flow-partial">(${t.partialCountText})</span>`:v}
      </span>
      <span class="mv-flow-meta" title=${t.sideBreakdown??n??v}>
        ${o}
      </span>
      ${n!==null?h`<span class="mv-sr-only">${n}</span>`:v}
    </span>
  `,r=t.stream==="extract"?h`${s}${a}`:h`${a}${s}`,l=t.entityId?.trim()||"",c=`mv-flow-cell mv-hf-side is-${t.stream}`;return l?h`
      <button
        type="button"
        class=${c}
        title=${n??v}
        @click=${()=>me(t.host,l)}
      >
        ${r}
      </button>
    `:h`<div class=${c} title=${n??v}>${r}</div>`}function xo(t){let{host:i,data:e,svgUid:n,dark:o,animPaused:a,lang:s,house:r,common:l}=t,c=e.gateway_entities,u=Ye(e),m=Bn(e,r,l),f=Fn(e),C=c.gateway_airflow_delta?.trim()||"",x=e.active_cross_ventilation.active,p=x&&m.known&&m.direction!=="balanced",d=e.gateway_connected!==!1&&e.available_unit_count>0&&(u.complete||u.partial),g=f.maxTotalAirflow>0?f.maxTotalAirflow:Q(e)*Math.max(1,e.configured_unit_count),b=rn({supplyFlow:u.supply,extractFlow:u.extract,supplyMax:g,extractMax:g,active:d}),S=b.supplyRate>0,H=b.extractRate>0,D=S||H,V=ct(u.supply,g),M=ct(u.extract,g),{supplyWidth:X,extractWidth:$}=sn(u.supply,u.extract,p),R=un({uid:n,variant:"overview",dark:o,crossVent:x,unbalanced:p,supplyActive:S,extractActive:H,interiorActive:b.interiorRate>0,supplyRatio:V,extractRatio:M,supplyWidth:X,extractWidth:$,paused:a}),W=x?ut(e.units,"supply",e.active_cross_ventilation.supply_units,s):null,J=x?ut(e.units,"extract",e.active_cross_ventilation.extract_units,s):null,O=u.partial?k(r.partial_totals_count,{online:u.reportingCount,total:u.totalCount}):null,A=m.known&&u.supply===0&&u.extract===0&&!x,E=!u.complete&&Re(e),fe=Math.max(40,Math.round(g*.45)),ge=an(u.balance,fe),se=m.known?A||m.direction==="balanced"?"":m.direction==="negative"?"is-neg":"is-pos":"is-muted",F=m.known?A?h`
          <span class="mv-sr-only">${r.total_balance}: </span>
          <span>${l.mode_off} · 0\u00a0${l.m3h_unit}</span>
        `:m.direction==="balanced"?h`
            <span class="mv-sr-only">${r.total_balance}: </span>
            <span class="mv-hf-balance-prefix">${l.balanced}</span>
            <span>0\u00a0${l.m3h_unit}</span>
          `:h`
            <span class="mv-sr-only">${r.total_balance}: ${m.directionLabel} </span>
            <span>${m.deltaValue}\u00a0${l.m3h_unit}</span>
          `:h`
        <span class="mv-sr-only">${r.total_balance}: ${l.unavailable}</span>
        <span aria-hidden="true">—</span>
      `,ye=["mv-flow-cell","mv-balance-cell","mv-hf-balance-pill",se].filter(Boolean).join(" "),j=C?h`
        <button
          type="button"
          class=${ye}
          title=${m.known?m.directionLabel:v}
          @click=${()=>me(i,C)}
        >
          ${F}
        </button>
      `:h`
        <div class=${ye} title=${m.known?m.directionLabel:v}>
          ${F}
        </div>
      `,z=u.complete?v:(()=>{let Y=E?r.totals_initializing:r.totals_incomplete,P=k(E?r.totals_initializing_tooltip:r.totals_incomplete_tooltip,{units:e.unknown_units.join(", ")}),q=O?`${Y} (${O})`:Y;return U(i,{label:q,tone:E?"":"warn",muted:E,compact:!0,entityId:C||void 0,extraClass:"mv-incomplete-wrap",tooltip:e.unknown_units.length>0?{text:P,label:Y}:void 0})})(),ee=["mv-house-kpis",o?"is-dark":"",x?"is-crossvent":""].filter(Boolean).join(" ");return{flowRates:b,template:h`
      <div class=${ee}>
        <div class="mv-hf-canvas">
          <div class="mv-hf-top-row">
            ${fo({host:i,stream:"supply",icon:"mdi:home-import-outline",label:l.supply,flow:u.supply,active:S,partialCountText:O,pct:f.supplyPct,maxTotalAirflow:f.maxTotalAirflow,sideBreakdown:W,entityId:c.gateway_supply_air_flow,initializing:E,lang:s,house:r,common:l})}
            ${fo({host:i,stream:"extract",icon:"mdi:home-export-outline",label:l.extract,flow:u.extract,active:H,partialCountText:O,pct:f.extractPct,maxTotalAirflow:f.maxTotalAirflow,sideBreakdown:J,entityId:c.gateway_extract_air_flow,initializing:E,lang:s,house:r,common:l})}
          </div>
          <div class="mv-hf-stage">${R}</div>
        </div>
        ${m.known?dn(ge,D):v}
        ${j}
        ${z}
      </div>
    `}}function Co(t){let{host:i,data:e,lang:n,common:o}=t,a=e.gateway_entities,s=[{powerW:e.heat_recovery_power_w,energyKwh:e.heat_recovery_energy_kwh,icon:"mdi:fire-circle",label:o.heat_recovery,powerEntity:a.gateway_heat_recovery_power,energyEntity:a.gateway_heat_recovery_energy,tone:"ok"},{powerW:e.heat_loss_power_w,energyKwh:e.heat_loss_energy_kwh,icon:"mdi:thermometer-minus",label:o.heat_loss,powerEntity:a.gateway_heat_loss_power,energyEntity:a.gateway_heat_loss_energy,tone:"warn"}],r=[];for(let l of s){let c=y(l.powerW)?l.powerW:null,u=y(l.energyKwh)?l.energyKwh:null;if(c===null&&u===null)continue;let m=[];c!==null&&m.push(`${de(c,0,n)}\xA0W`),u!==null&&m.push(`${de(u,1,n)}\xA0kWh`);let f=l.powerEntity?.trim()||void 0,C=l.energyEntity?.trim()||void 0,x=c!==null?f??C:C??f;r.push(U(i,{icon:l.icon,label:`${l.label}: ${m.join(" \xB7 ")}`,entityId:x,tone:l.tone}))}return r.length?h`<div class="mv-thermal-row">${r}</div>`:v}var ko=$t`
  :host {
    --mv-extract-color: #c2416b;
    --mv-extract-accent: color-mix(
      in oklab,
      var(--mv-extract-color) 68%,
      var(--primary-text-color, #212121)
    );
  }

  ha-card {
    container-name: mv-house-card;
  }

  :host(:has(.mv-custom-panel, .mv-menu-panel, .mv-confirm-bar)) {
    position: relative;
    z-index: 30;
  }

  .mv-house-header-end {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    min-width: 0;
    max-width: 100%;
    margin-inline-start: auto;
  }

  .mv-house-alerts-toggle {
    align-self: flex-start;
  }

  .mv-house-alerts-summary {
    align-items: center;
    padding: 8px 12px;
    min-height: 36px;
  }

  .mv-house-alerts-summary .mv-alert-row-icon {
    margin-top: 0;
  }

  .mv-house-alerts-summary-text {
    flex: 1 1 auto;
    min-width: 0;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.3;
    color: var(--primary-text-color, #212121);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mv-house-alerts-summary-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    --mdc-icon-size: 18px;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .mv-house-alert-action {
    margin-inline-start: auto;
    flex-shrink: 0;
  }

  .mv-house-cv-live {
    display: block;
  }

  .mv-cross-banner-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
    max-width: 100%;
    margin-inline-start: auto;
  }

  .mv-cross-banner-actions button,
  .mv-custom-actions .mv-btn-tonal,
  .mv-custom-actions .mv-btn-primary {
    font-variant-numeric: tabular-nums;
  }

  /* ── Main Interactive Body (Telemetry + Controls + Drawers) ─────────────── */
  .mv-house-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .mv-house-error-live.is-empty {
    margin-block-start: -10px;
  }

  .mv-house-error-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    flex-shrink: 0;
  }

  .mv-house-retry-remaining ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-house-main {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  .mv-house-side {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  /* ── Iso Glass Stage Architectural House Airflow Canvas ─────────────────── */
  .mv-house-kpis {
    container-type: inline-size;
    container-name: mv-house-kpis;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: 4px;
    width: 100%;
    min-width: 0;
    padding: 0 2px;
    overflow: visible;
  }

  /* Lift the KPI strip above following drawers/confirm bars when its incomplete-totals tooltip opens. */
  .mv-house-kpis:has(mv-tooltip[data-open]) {
    position: relative;
    z-index: 25;
  }

  .mv-flow-cell {
    appearance: none;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    min-height: 36px;
    margin: 0;
    padding: 3px 5px;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-s);
    line-height: 1.15;
    text-align: start;
    overflow: visible;
    transition: background-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-flow-cell.is-extract {
    justify-content: flex-end;
    text-align: end;
  }

  .mv-flow-cell.mv-balance-cell {
    min-height: 28px;
    margin-top: 10px;
    padding: 4px 11px;
    gap: 4px;
    border-radius: var(--mv-radius-pill);
    border: 1px solid var(--mv-hf-balanced-border);
    background: var(--mv-hf-balanced-soft);
  }

  .mv-flow-cell.mv-balance-cell.is-neg {
    background: var(--mv-hf-extract-soft);
    border-color: var(--mv-hf-extract-border);
    color: var(--mv-hf-extract-text);
  }

  .mv-flow-cell.mv-balance-cell.is-pos {
    background: var(--mv-hf-supply-soft);
    border-color: var(--mv-hf-supply-border);
    color: var(--mv-hf-supply-text);
  }

  button.mv-flow-cell:not(.mv-balance-cell) {
    cursor: pointer;
  }

  button.mv-flow-cell:not(.mv-balance-cell):hover:not(:disabled) {
    background: var(--mv-surface-tonal-hover);
  }

  button.mv-flow-cell:focus-visible {
    z-index: 9;
    outline: var(--mv-focus-ring);
    outline-offset: 1px;
  }

  .mv-flow-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    --mdc-icon-size: 28px;
    flex-shrink: 0;
    transition: opacity var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-flow-icon ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    height: 100%;
    line-height: 1;
  }

  .mv-flow-icon.is-supply {
    color: var(--mv-hf-supply);
  }

  .mv-flow-icon.is-extract {
    color: var(--mv-hf-extract);
  }

  .mv-flow-icon.is-idle {
    opacity: 0.35;
  }

  :host(:dir(rtl))
    ha-icon:is([icon="mdi:home-import-outline"], [icon="mdi:home-export-outline"]) {
    transform: scaleX(-1);
  }

  .mv-flow-stack {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 2px;
    min-width: 0;
  }

  .mv-flow-val-row {
    display: inline-flex;
    align-items: baseline;
    justify-content: flex-start;
    flex-wrap: wrap;
    gap: 2px 4px;
    min-width: 0;
    line-height: 1.1;
  }

  .mv-flow-cell.is-extract .mv-flow-val-row {
    justify-content: flex-end;
  }

  .mv-flow-num-group {
    display: inline-flex;
    align-items: baseline;
    gap: 3px;
    min-width: 0;
    flex-shrink: 0;
  }

  .mv-flow-num {
    font-size: var(--mv-font-hero, 1.5rem);
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: -0.02em;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
  }

  .mv-flow-num.is-muted {
    color: var(--mv-subtle-muted);
  }

  .mv-flow-unit {
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.15;
    color: var(--mv-subtle-muted);
  }

  .mv-flow-partial {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.15;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .mv-flow-meta {
    font-size: var(--mv-font-s);
    font-weight: 500;
    line-height: 1.15;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
    max-width: 100%;
  }

  .mv-hf-balance-prefix {
    display: inline;
  }

  .mv-incomplete-wrap {
    align-self: center;
    margin-top: 4px;
    max-width: 100%;
  }

  .mv-incomplete-wrap.is-muted {
    background: var(--mv-surface-card);
  }

  .mv-thermal-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  /* ── Compact DIN 1946-6 Trigger & Modal Dialog ───────────────────────────── */
  .hc-din-trigger {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: space-between;
    align-self: flex-start;
    flex-wrap: wrap;
    gap: 6px 10px;
    max-width: 100%;
    min-height: 40px;
    margin: 0;
    padding: 7px 10px 7px 12px;
    border: none;
    border-radius: var(--mv-radius-m);
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    text-align: start;
    cursor: pointer;
    transition: background-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .hc-din-trigger:hover {
    background: var(--mv-surface-tonal-hover);
  }

  .hc-din-trigger:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: 2px;
  }

  .hc-din-trigger-start {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
  }

  .hc-din-trigger-end {
    display: inline-flex;
    align-items: center;
    flex-wrap: nowrap;
    gap: 6px;
    margin-inline-start: auto;
    max-width: 100%;
    min-width: 0;
  }

  .hc-din-trigger-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 16px;
    block-size: 16px;
    --mdc-icon-size: 16px;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  :host(:dir(rtl)) .hc-din-trigger-chevron {
    transform: scaleX(-1);
  }

  .hc-din-title-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 17px;
    block-size: 17px;
    --mdc-icon-size: 17px;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .hc-din-title {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .hc-din-level-badge.tone-neutral {
    background: var(--mv-surface-recessed);
    border: 1px solid var(--mv-divider);
  }

  .hc-din-summary-cov {
    font-size: var(--mv-font-s);
    font-weight: 500;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  dialog.hc-din-dialog {
    --mv-dialog-max-width: 720px;
  }

  .hc-din-dialog-surface {
    container-type: inline-size;
    container-name: hc-din;
    gap: 12px;
  }

  .hc-din-dialog-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-width: 0;
  }

  .hc-din-dialog-title-row {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    min-width: 0;
  }

  .hc-din-dialog-title-row .hc-din-title-icon {
    inline-size: 22px;
    block-size: 22px;
    --mdc-icon-size: 22px;
  }

  .hc-din-dialog-title {
    min-width: 0;
  }

  .hc-din-progress-end {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px 8px;
    margin-inline-start: auto;
  }

  .hc-din-dialog-close {
    flex-shrink: 0;
    width: 32px;
    height: 32px;
    --mdc-icon-size: 18px;
  }

  .hc-din-body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding-block-start: 12px;
    border-block-start: 1px solid var(--mv-divider);
  }

  .hc-din-under-vent-note {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
  }

  .hc-din-under-vent-note ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 15px;
    block-size: 15px;
    --mdc-icon-size: 15px;
    margin-block-start: 2px;
    color: var(--mv-warn-accent);
    flex-shrink: 0;
  }

  .hc-din-waiting {
    display: flex;
    align-items: center;
    gap: 7px;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
  }

  .hc-din-waiting ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 15px;
    block-size: 15px;
    --mdc-icon-size: 15px;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .hc-din-progress-block {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .hc-din-progress-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 8px;
    min-width: 0;
  }

  .hc-din-current-flow {
    font-size: var(--mv-font-m);
    font-weight: 600;
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .hc-din-details-btn {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 28px;
    margin: 0;
    padding: 3px 8px;
    border-radius: var(--mv-radius-pill);
    border: 1px solid var(--mv-divider);
    background: transparent;
    color: var(--mv-subtle-muted);
    font-family: inherit;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.2;
    cursor: pointer;
    --mdc-icon-size: 14px;
    transition:
      background-color var(--mv-dur-fast) var(--mv-ease-standard),
      color var(--mv-dur-fast) var(--mv-ease-standard),
      border-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .hc-din-details-btn ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 14px;
    block-size: 14px;
    line-height: 1;
    flex-shrink: 0;
  }

  .hc-din-details-btn:hover {
    background: var(--mv-surface-tonal-hover);
    color: var(--primary-text-color);
    border-color: var(--mv-border-strong);
  }

  .hc-din-details-btn:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: 2px;
  }

  .hc-din-seg-track {
    display: grid;
    grid-template-columns: repeat(var(--hc-din-seg-cols, 4), minmax(0, 1fr));
    gap: 6px;
    inline-size: 100%;
  }

  .hc-din-seg {
    display: block;
    block-size: 6px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-recessed);
    overflow: clip;
  }

  .hc-din-seg-fill {
    display: block;
    block-size: 100%;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-primary-accent);
    transition: inline-size var(--mv-dur-slow) var(--mv-ease-standard);
  }

  .hc-din-seg-fill.tone-ok {
    background: var(--mv-recovery-accent);
  }

  .hc-din-seg-fill.tone-info {
    background: var(--mv-supply-accent);
  }

  .hc-din-seg-fill.tone-warn {
    background: var(--mv-warn-accent);
  }

  .hc-din-seg-fill.tone-neutral {
    background: var(--mv-control-border);
  }

  .hc-din-stages {
    display: grid;
    grid-template-columns: repeat(var(--hc-din-seg-cols, 4), minmax(0, 1fr));
    gap: 6px;
    align-items: stretch;
  }

  .hc-din-stage {
    appearance: none;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 4px;
    width: 100%;
    min-width: 0;
    margin: 0;
    padding: 8px 10px;
    border: none;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color);
    font-family: inherit;
    text-align: start;
    cursor: pointer;
    transition:
      background-color var(--mv-dur-fast) var(--mv-ease-standard),
      box-shadow var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .hc-din-stage:hover:where(:not(:disabled)) {
    background: var(--mv-surface-tonal-hover);
    box-shadow: inset 0 0 0 1px var(--mv-border-strong);
  }

  .hc-din-stage:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: -2px;
  }

  .hc-din-stage:disabled {
    cursor: default;
    background: var(--mv-surface-tonal);
    color: var(--mv-subtle-muted);
  }

  /* Cumulatively met subordinate DIN stages (subtle tint + muted check). */
  .hc-din-stage.is-reached {
    background: var(--mv-surface-recessed);
    box-shadow: inset 0 0 0 1px var(--mv-divider);
  }

  .hc-din-stage.is-reached.tone-ok {
    background: color-mix(in srgb, var(--mv-recovery-color) 8%, var(--mv-surface-card));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mv-recovery-accent) 42%, transparent);
  }

  .hc-din-stage.is-reached.tone-info {
    background: color-mix(in srgb, var(--mv-supply-color) 8%, var(--mv-surface-card));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mv-supply-accent) 42%, transparent);
  }

  .hc-din-stage.is-reached.tone-warn {
    background: color-mix(in srgb, var(--warning-color, #ffa600) 8%, var(--mv-surface-card));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mv-warn-accent) 42%, transparent);
  }

  .hc-din-stage.is-reached.tone-neutral {
    background: var(--mv-surface-recessed);
    box-shadow: inset 0 0 0 1px var(--mv-divider);
  }

  .hc-din-stage.is-reached:hover:where(:not(:disabled)) {
    box-shadow: inset 0 0 0 1.5px var(--mv-border-strong);
  }

  .hc-din-stage.is-reached.tone-ok:hover:where(:not(:disabled)) {
    background: color-mix(in srgb, var(--mv-recovery-color) 14%, var(--mv-surface-card));
    box-shadow: inset 0 0 0 1.5px var(--mv-recovery-accent);
  }

  .hc-din-stage.is-reached.tone-info:hover:where(:not(:disabled)) {
    background: color-mix(in srgb, var(--mv-supply-color) 14%, var(--mv-surface-card));
    box-shadow: inset 0 0 0 1.5px var(--mv-supply-accent);
  }

  /* Highest currently reached DIN stage (stronger tint + 1.5px accent border). */
  .hc-din-stage.is-current {
    background: var(--mv-surface-recessed);
    box-shadow: inset 0 0 0 1.5px var(--mv-control-border);
  }

  .hc-din-stage.is-current.tone-ok {
    background: var(--mv-tint-ok);
    box-shadow: inset 0 0 0 1.5px var(--mv-recovery-accent);
  }

  .hc-din-stage.is-current.tone-info {
    background: var(--mv-tint-info);
    box-shadow: inset 0 0 0 1.5px var(--mv-supply-accent);
  }

  .hc-din-stage.is-current.tone-warn {
    background: var(--mv-tint-warn);
    box-shadow: inset 0 0 0 1.5px var(--mv-warn-accent);
  }

  .hc-din-stage.is-current.tone-neutral {
    background: var(--mv-surface-recessed);
    box-shadow: inset 0 0 0 1.5px var(--mv-control-border);
  }

  .hc-din-stage.is-confirming {
    box-shadow: inset 0 0 0 2px var(--mv-primary-accent);
  }

  .hc-din-stage-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
    min-width: 0;
  }

  .hc-din-stage-title {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-width: 0;
    max-width: 100%;
  }

  .hc-din-stage-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 14px;
    block-size: 14px;
    --mdc-icon-size: 14px;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .hc-din-stage.is-current.tone-ok .hc-din-stage-icon,
  .hc-din-stage.is-reached.tone-ok .hc-din-stage-icon {
    color: var(--mv-recovery-accent);
  }

  .hc-din-stage.is-current.tone-info .hc-din-stage-icon,
  .hc-din-stage.is-reached.tone-info .hc-din-stage-icon {
    color: var(--mv-supply-accent);
  }

  .hc-din-stage.is-current.tone-warn .hc-din-stage-icon,
  .hc-din-stage.is-reached.tone-warn .hc-din-stage-icon {
    color: var(--mv-warn-accent);
  }

  .hc-din-stage.is-current.tone-neutral .hc-din-stage-icon,
  .hc-din-stage.is-reached.tone-neutral .hc-din-stage-icon {
    color: var(--primary-text-color);
  }

  .hc-din-stage-code {
    font-size: var(--mv-font-s);
    font-weight: 700;
    letter-spacing: 0.02em;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .hc-din-stage-sep {
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .hc-din-stage.is-current .hc-din-stage-code,
  .hc-din-stage.is-reached .hc-din-stage-code {
    color: var(--primary-text-color);
  }

  .hc-din-stage-check {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 14px;
    block-size: 14px;
    --mdc-icon-size: 14px;
    margin-inline-start: auto;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .hc-din-stage.is-current.tone-ok .hc-din-stage-check,
  .hc-din-stage.is-reached.tone-ok .hc-din-stage-check {
    color: var(--mv-recovery-accent);
  }

  .hc-din-stage.is-current.tone-info .hc-din-stage-check,
  .hc-din-stage.is-reached.tone-info .hc-din-stage-check {
    color: var(--mv-supply-accent);
  }

  .hc-din-stage.is-current.tone-warn .hc-din-stage-check,
  .hc-din-stage.is-reached.tone-warn .hc-din-stage-check {
    color: var(--mv-warn-accent);
  }

  .hc-din-stage-val {
    font-size: var(--mv-font-l);
    font-weight: 700;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color);
    white-space: nowrap;
  }

  .hc-din-stage-name {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color);
    overflow-wrap: anywhere;
  }

  .hc-din-stage-desc {
    font-size: var(--mv-font-s);
    line-height: 1.3;
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .hc-din-confirm-bar {
    font-variant-numeric: tabular-nums;
  }

  .hc-din-confirm-copy {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .hc-din-confirm-title {
    font-size: var(--mv-font-m);
    font-weight: 700;
    line-height: 1.25;
    color: var(--primary-text-color);
  }

  .hc-din-confirm-text {
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--primary-text-color);
  }

  .hc-din-confirm-apply {
    font-variant-numeric: tabular-nums;
  }

  .hc-din-ach-block {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .hc-din-ach-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 10px;
    min-width: 0;
  }

  .hc-din-ach-heading-wrap {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
  }

  .hc-din-ach-heading {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color);
  }

  .hc-din-house-ach {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    margin-inline-start: auto;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .hc-din-house-ach-text {
    white-space: nowrap;
  }

  .hc-din-ach-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .hc-din-ach-chip {
    background: var(--mv-surface-card);
  }

  .hc-din-ach-chip.is-static {
    background: var(--mv-surface-recessed);
    color: var(--mv-subtle-muted);
    cursor: default;
  }

  .hc-din-ach-chip.ach-off {
    color: var(--mv-subtle-muted);
  }

  .hc-din-ach-chip.ach-off ha-icon {
    color: var(--mv-subtle-muted);
  }

  .hc-din-ach-chip.ach-low ha-icon {
    color: var(--mv-warn-accent);
  }

  .hc-din-ach-chip.ach-reduced ha-icon {
    color: var(--mv-supply-accent);
  }

  .hc-din-ach-chip.ach-nominal ha-icon {
    color: var(--mv-recovery-accent);
  }

  .hc-din-ach-chip.ach-high ha-icon {
    color: var(--mv-outdoor-accent);
  }

  .hc-din-meta {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding-block-start: 8px;
    border-block-start: 1px solid var(--mv-divider);
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
  }

  .hc-din-source {
    font-weight: 500;
    color: var(--mv-subtle-muted);
  }

  .hc-din-area-note {
    display: inline-flex;
    align-items: flex-start;
    gap: 6px;
    padding: 6px 8px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-tint-warn);
    color: var(--primary-text-color);
  }

  .hc-din-area-note ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 15px;
    block-size: 15px;
    --mdc-icon-size: 15px;
    margin-block-start: 2px;
    color: var(--mv-warn-accent);
    flex-shrink: 0;
  }

  .hc-din-disclaimer {
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  @media (pointer: coarse) {
    .hc-din-trigger {
      min-height: 44px;
    }

    .hc-din-stage {
      min-height: 44px;
    }

    .hc-din-details-btn,
    button.hc-din-ach-chip {
      min-height: 40px;
    }
  }

  @media (forced-colors: active) {
    .hc-din-stage,
    .hc-din-seg {
      border: 1px solid CanvasText;
    }

    .hc-din-stage.is-current {
      border: 2px solid Highlight;
    }

    .hc-din-seg-fill {
      background-color: CanvasText;
    }
  }

  /* ── Whole-House Controls (5-Pill Consolidated Toolbar) ─────────────────── */
  .mv-actions-block {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 10px;
    min-width: 0;
    padding-top: 8px;
    border-top: 1px solid var(--mv-divider);
  }

  .mv-actions-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: nowrap;
    min-height: 24px;
    font-size: var(--mv-font-m);
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  .mv-actions-head-left {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: nowrap;
    min-width: 0;
    flex: 1 1 auto;
  }

  .mv-actions-head-left > span:first-child {
    white-space: nowrap;
    flex-shrink: 0;
  }

  .mv-actions-head-left mv-tooltip {
    flex-shrink: 0;
  }

  .mv-house-status-live {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    min-height: 22px;
    flex: 0 1 auto;
  }

  .mv-house-status-live .mv-chip {
    min-width: 0;
  }

  .mv-presets-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 7px;
  }

  .mv-preset-btn {
    flex: 0 0 auto;
    max-width: 100%;
    min-height: 36px;
    padding-inline: 12px;
    font-variant-numeric: tabular-nums;
  }

  .mv-preset-btn.is-active ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-preset-menu-trigger.is-partial {
    background: var(--mv-tint-info);
    box-shadow: inset 0 0 0 1.5px var(--mv-supply-accent);
  }

  .mv-preset-menu-trigger.is-partial ha-icon {
    color: var(--mv-supply-accent);
  }

  .mv-house-chevron {
    --mdc-icon-size: 16px;
    margin-inline-start: -1px;
    color: var(--mv-subtle-muted);
    transition: transform var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-house-chevron.is-open {
    transform: rotate(180deg);
  }

  .mv-house-mode-menu {
    min-width: min(236px, 100%);
  }

  .mv-house-menu-heading {
    padding: 5px 10px 3px;
    font-size: var(--mv-font-s);
    font-weight: 700;
    line-height: 1.2;
    letter-spacing: 0.04em;
    text-transform: uppercase;
    color: var(--mv-subtle-muted);
    user-select: none;
  }

  .mv-house-mode-menu .mv-menu-item[aria-checked="true"]::after {
    content: "✓";
    content: "✓" / "";
    margin-inline-start: auto;
    padding-inline-start: 8px;
    color: var(--mv-primary-accent);
    font-weight: 700;
    line-height: 1;
  }

  .mv-house-mode-menu .mv-menu-item:has(.mv-menu-item-meta)[aria-checked="true"]::after {
    margin-inline-start: 6px;
    padding-inline-start: 0;
  }

  .mv-preset-intensive ha-icon,
  .mv-preset-intensive.is-active ha-icon,
  .mv-preset-intensive.is-partial ha-icon {
    color: var(--mv-intensive-accent);
  }

  .mv-preset-intensive.is-active,
  .mv-preset-intensive.is-partial {
    background: var(--mv-tint-intensive);
    box-shadow: inset 0 0 0 1.5px var(--mv-intensive-accent);
  }

  .mv-preset-intensive.is-active:hover:where(:not(:disabled)),
  .mv-preset-intensive.is-partial:hover:where(:not(:disabled)) {
    background: color-mix(in srgb, var(--mv-intensive-color) 22%, var(--mv-surface-card));
  }

  .mv-preset-cv ha-icon:first-child {
    color: var(--mv-supply-accent);
  }

  .mv-preset-cv.is-active {
    background: var(--mv-tint-info);
    box-shadow: inset 0 0 0 1.5px var(--mv-supply-accent);
  }

  .mv-preset-cv.is-active:hover:where(:not(:disabled)) {
    background: color-mix(in srgb, var(--mv-supply-color) 22%, var(--mv-surface-card));
  }

  .mv-house-fav-menu {
    min-width: 248px;
  }

  .mv-house-fav-unbalanced .mv-menu-item-meta {
    color: var(--mv-warn-accent);
    font-weight: 600;
  }

  .mv-house-fav-blocked .mv-menu-item-meta {
    color: var(--mv-warn-accent);
    font-weight: 600;
  }

  .mv-preset-off {
    margin-inline-start: auto;
  }

  .mv-preset-off.is-active {
    background: var(--mv-surface-recessed);
    box-shadow: inset 0 0 0 1.5px var(--mv-subtle-muted);
  }

  .mv-preset-off.is-active ha-icon {
    color: var(--mv-subtle-muted);
  }

  .mv-preset-off:hover:where(:not(:disabled)),
  .mv-preset-off.is-confirming {
    background: var(--mv-tint-error);
    box-shadow: inset 0 0 0 1.5px var(--mv-error-accent);
  }

  .mv-preset-off:hover:where(:not(:disabled)) ha-icon,
  .mv-preset-off.is-confirming ha-icon {
    color: var(--mv-error-accent);
  }

  /* ── Custom Value & Confirm Popouts (Desktop) / Inline Drawers (Mobile) ─── */
  .mv-custom-anchor,
  .mv-confirm-anchor {
    display: contents;
  }

  .mv-house-confirm-popout {
    box-sizing: border-box;
    order: 10;
    flex: 1 0 100%;
    width: 100%;
    margin-top: 4px;
  }

  .mv-custom-panel {
    box-sizing: border-box;
    order: 10;
    flex: 1 0 100%;
    width: 100%;
    max-width: 480px;
    margin-top: 4px;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 14px 16px;
    border-radius: var(--mv-radius-l);
    border: none;
    background: var(--mv-surface-tonal);
    animation: mv-panel-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  .mv-custom-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 28px;
    min-width: 0;
  }

  .mv-custom-link-status {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }

  .mv-custom-headline {
    display: inline-flex;
    align-items: baseline;
    gap: 5px;
    margin-inline-start: auto;
    white-space: nowrap;
    flex-shrink: 0;
    font-variant-numeric: tabular-nums;
  }

  .mv-custom-hero-val,
  .mv-custom-split-val {
    display: inline-flex;
    align-items: baseline;
    gap: 2px;
    font-size: var(--mv-font-hero, 1.5rem);
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: -0.02em;
    color: var(--primary-text-color, #212121);
  }

  .mv-custom-split-nums {
    display: inline-flex;
    align-items: baseline;
    gap: 4px;
    white-space: nowrap;
  }

  .mv-custom-arrow {
    font-size: max(12px, 0.82em);
    line-height: 1;
  }

  .mv-custom-arrow.is-supply {
    color: var(--mv-supply-accent);
  }

  .mv-custom-arrow.is-extract {
    color: var(--mv-extract-accent);
  }

  .mv-custom-hero-sep {
    font-size: 1.15rem;
    line-height: 1.15;
    color: var(--mv-subtle-muted);
    font-weight: 500;
  }

  .mv-custom-hero-unit {
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.15;
    color: var(--mv-subtle-muted);
  }

  .mv-custom-warn-live.is-empty {
    margin-block-end: -10px;
  }

  .mv-custom-sliders {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: stretch;
    gap: 6px;
  }

  .mv-custom-bracket {
    align-self: stretch;
  }

  .mv-custom-bracket:hover:where(:not(:disabled):not(.is-locked)) {
    background: transparent;
  }

  .mv-custom-bracket:hover:where(:not(:disabled):not(.is-locked)) .mv-coupling-arm {
    stroke-opacity: 1;
  }

  .mv-custom-bracket .mv-coupling-bracket-node {
    transition:
      background-color var(--mv-dur-normal) var(--mv-ease-standard),
      border-color var(--mv-dur-normal) var(--mv-ease-standard),
      box-shadow var(--mv-dur-normal) var(--mv-ease-standard),
      color var(--mv-dur-normal) var(--mv-ease-standard),
      transform var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-custom-bracket:hover:where(:not(:disabled):not(.is-locked)) .mv-coupling-bracket-node {
    box-shadow: 0 0 0 4px var(--mv-state-hover);
    transform: scale(1.08);
  }

  .mv-custom-bracket.is-linked:hover:where(:not(:disabled):not(.is-locked))
    .mv-coupling-bracket-node {
    box-shadow: 0 0 0 4px var(--mv-active-fill);
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-custom-bracket .mv-coupling-bracket-node {
      transition: none;
    }

    .mv-custom-bracket:hover:where(:not(:disabled):not(.is-locked)) .mv-coupling-bracket-node {
      transform: none;
    }
  }

  .mv-custom-slider-rows {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }

  .mv-custom-slider-row {
    display: grid;
    grid-template-columns: minmax(66px, auto) minmax(0, 1fr);
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .mv-custom-slider-row mv-airflow-slider {
    --mv-slider-height: 30px;
    --mv-track-radius: var(--mv-radius-s);
    --mv-extract-color: #c2416b;
    --mv-slider-fill-extract: color-mix(in oklab, #c2416b 88%, #ffd6e4);
  }

  @supports (color: oklab(from white l a b)) {
    .mv-custom-slider-row mv-airflow-slider {
      --mv-slider-fill-extract: oklab(
        from #c2416b clamp(0.61, l, 0.63) calc(a * 0.9) calc(b * 0.9)
      );
    }
  }

  @media (pointer: coarse) {
    .mv-custom-slider-row mv-airflow-slider {
      --mv-slider-height: 36px;
    }
  }

  .mv-custom-slider-label {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: var(--mv-font-m);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    white-space: nowrap;
    --mdc-icon-size: 20px;
  }

  .mv-custom-slider-label ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 20px;
    height: 20px;
    line-height: 1;
    flex-shrink: 0;
  }

  .mv-custom-slider-label.is-supply ha-icon {
    color: var(--mv-supply-accent);
  }

  .mv-custom-slider-label.is-extract ha-icon {
    color: var(--mv-extract-accent);
  }

  .mv-custom-foot {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
  }

  .mv-custom-guard-hint {
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-warn-accent);
  }

  .mv-custom-actions {
    display: inline-flex;
    justify-content: flex-end;
    gap: 8px;
    flex-wrap: wrap;
    margin-inline-start: auto;
  }

  /* ── Desktop Contextual Popouts (>= 600px) ──────────────────────────────── */
  @container mv-house-card (min-width: 600px) {
    .mv-custom-anchor,
    .mv-confirm-anchor {
      display: inline-flex;
      position: relative;
      align-items: center;
    }

    .mv-confirm-anchor.is-end {
      margin-inline-start: auto;
    }

    .mv-confirm-anchor.is-end > .mv-preset-off {
      margin-inline-start: 0;
    }

    .mv-house-confirm-popout {
      position: absolute;
      top: calc(100% + 8px);
      inset-inline-end: 0;
      z-index: 40;
      order: 0;
      flex: none;
      flex-direction: column;
      align-items: stretch;
      gap: 10px;
      width: min(360px, calc(100cqi - 32px));
      max-width: min(360px, calc(100vw - 24px));
      margin-top: 0;
      padding: 12px 14px;
      border-radius: var(--mv-radius-l);
      border: 1px solid var(--mv-border-overlay);
      background: var(--mv-surface-overlay);
      box-shadow: var(--mv-shadow-popover);
    }

    .mv-confirm-anchor[data-menu="confirm-intensive"] > .mv-house-confirm-popout {
      inset-inline-start: 0;
      inset-inline-end: auto;
    }

    .mv-custom-panel {
      position: absolute;
      top: calc(100% + 8px);
      inset-inline-end: 0;
      z-index: 40;
      order: 0;
      flex: none;
      width: min(392px, calc(100cqi - 32px));
      max-width: min(392px, calc(100vw - 24px));
      margin-top: 0;
      border: 1px solid var(--mv-border-overlay);
      background: var(--mv-surface-overlay);
      box-shadow: var(--mv-shadow-popover);
    }

    .mv-house-confirm-popout[data-popout-shifted],
    .mv-custom-panel[data-popout-shifted] {
      translate: var(--mv-popout-shift-x, 0px) 0;
    }

    .mv-house-confirm-popout[data-popout-placement="above"],
    .mv-custom-panel[data-popout-placement="above"] {
      top: auto;
      bottom: calc(100% + 8px);
    }
  }

  /* ── Desktop 2-Zone Command Bar Split (Controls + Compact DIN Trigger Beside House) */
  @container mv-house-card (min-width: 940px) {
    .mv-house-main {
      display: grid;
      grid-template-columns: minmax(0, 1.02fr) minmax(0, 0.98fr);
      gap: 16px;
      align-items: stretch;
    }

    .mv-house-side {
      justify-content: flex-start;
      gap: 14px;
      padding-top: 2px;
      padding-bottom: 4px;
      padding-inline-start: 16px;
      border-inline-start: 1px solid var(--mv-divider);
    }

    .mv-actions-block {
      border-top: none;
      padding-top: 0;
    }
  }

  @container mv-house-card (min-width: 1160px) {
    .mv-house-main {
      grid-template-columns: minmax(0, 520px) minmax(0, 1fr);
    }
  }

  /* Adapt DIN stage tiles inside the modal dialog (4x1 on wide, 2x2 on tablet/mobile, 1x4 on 320px reflow). */
  @container hc-din (max-width: 660px) {
    .hc-din-stages {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @container hc-din (max-width: 420px) {
    .hc-din-house-ach-text {
      white-space: normal;
    }
  }

  @container hc-din (max-width: 380px) {
    .hc-din-stages {
      grid-template-columns: minmax(0, 1fr);
    }
  }

  /* ── Intermediate Side-Aligned Stage (440px..499px canvas width) ────────── */
  @container mv-hf-canvas (min-width: 440px) and (max-width: 499px) {
    .mv-flow-cell.mv-hf-side {
      gap: 6px;
      padding: 2px 3px;
    }

    .mv-flow-icon {
      width: 22px;
      height: 22px;
      --mdc-icon-size: 22px;
    }

    .mv-flow-num {
      font-size: var(--mv-font-kpi, 1.25rem);
    }

    .mv-flow-unit {
      font-size: var(--mv-font-s);
    }
  }

  /* ── Compact Iso Glass Stage Density (<= 380px sub-card width) ──────────── */
  @container mv-house-kpis (max-width: 380px) {
    .mv-hf-top-row {
      gap: 6px;
    }

    .mv-flow-cell {
      gap: 6px;
      padding: 2px 3px;
    }

    .mv-flow-cell.mv-balance-cell {
      padding: 3px 8px;
    }

    .mv-flow-icon {
      width: 22px;
      height: 22px;
      --mdc-icon-size: 22px;
    }

    .mv-flow-num {
      font-size: var(--mv-font-kpi, 1.25rem);
    }

    .mv-flow-unit {
      font-size: var(--mv-font-s);
    }

    .mv-hf-stage {
      height: 92px;
    }

    .mv-hf-svg {
      height: 108px;
    }
  }

  /* ── Narrow / Mobile / 1-Column Card Controls ───────────────────────────── */
  @container mv-house-card (max-width: 480px) {
    .mv-house-header-end {
      margin-inline-start: 0;
      gap: 4px;
    }

    .mv-house-header-end .mv-chip {
      min-height: 24px;
      padding: 3px 8px;
    }

    .mv-preset-off {
      margin-inline-start: 0;
    }

    .mv-custom-slider-row {
      grid-template-columns: 1fr;
      gap: 4px;
    }

    .hc-din-trigger {
      width: 100%;
    }
  }

  @container mv-house-card (max-width: 420px) {
    ha-card {
      padding: 12px;
    }

    .mv-house-body,
    .mv-house-main,
    .mv-house-side {
      gap: 8px;
    }

    .mv-actions-block {
      gap: 8px;
      padding-top: 6px;
    }

    .mv-flow-cell.mv-balance-cell {
      margin-top: 4px;
    }

    .mv-hf-stage {
      height: 84px;
    }

    .mv-hf-svg {
      height: 100px;
    }

    .hc-din-summary-cov {
      white-space: normal;
    }
  }

  .mv-house-empty-gateway {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
    padding: 16px;
    border-radius: var(--mv-radius-l);
    background: var(--mv-surface-tonal);
    min-width: 0;
  }

  .mv-house-empty-head {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .mv-house-empty-head ha-icon {
    color: var(--mv-primary-accent);
    --mdc-icon-size: 20px;
    flex-shrink: 0;
  }

  .mv-house-empty-title {
    margin: 0;
    font-size: var(--mv-font-l);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
  }

  .mv-house-empty-body {
    margin: 0;
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  @media (forced-colors: active) {
    .mv-custom-panel,
    .hc-din-trigger {
      border: 1px solid CanvasText;
    }

    .mv-house-mode-menu .mv-menu-item[aria-checked="true"]::after {
      color: HighlightText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-flow-cell,
    .mv-flow-icon,
    .mv-house-chevron,
    .hc-din-trigger,
    .hc-din-stage,
    .hc-din-details-btn,
    .hc-din-seg-fill {
      transition: none;
    }

    .mv-custom-panel {
      animation: none;
    }
  }
`;function re(t,i,e,n,o={}){let a=Math.max(0,Math.round(n)),s=e<a?i:t;return k(s,{...o,count:e,total:a})}var So=class extends Qt{constructor(){super({subscribeType:it.subscribeHouseOverview,fallbackType:it.houseOverview,initialConfig:{}});this._actionGen=0;this._lastFlowRates={supplyRate:0,extractRate:0,interiorRate:0};this._favoritesEntryId=void 0;this._storageWindow=null;this._boundDinDialog=null;this._unbindDinLightDismiss=null;this._onStorage=e=>{if(this._favoritesEntryId===void 0||this._cvFavoritesFromBackend)return;let n=this._widget.data;if(!n?.found)return;let o=this._resolveStorage();e.storageArea!==null&&o!==null&&e.storageArea!==o||e.key!==null&&e.key!==Vn(this._favoritesEntryId)||this._syncCvFavorites(n)};this._onOutsidePointerDown=()=>{!this._presetMenuOpen&&!this._cvMenuOpen&&!this._customOpen&&!this._confirm.isOpen||(this._presetMenuOpen=!1,this._cvMenuOpen=!1,this._customOpen&&!this._busy&&(this._customOpen=!1,this._customSupplyPreview=null,this._customExtractPreview=null),this._confirm.isOpen&&!this._busy&&this._confirm.close(!1))};this._onActionsKeyDown=e=>{this._confirm.handleKeydown(e)||e.key!=="Escape"||e.defaultPrevented||e.isComposing||e.repeat||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||this._busy||(this._presetMenuOpen?(e.preventDefault(),this._closePresetMenu(!0)):this._cvMenuOpen?(e.preventDefault(),this._closeCvMenu(!0)):this._customOpen&&(e.preventDefault(),this._cancelCustomPanel()))};this._svgUid=ln(),this._animVis=new Et(this),this._flowAnim=new zt(this),this._confirm=new qt(this,{isBusy:()=>this._busy}),this._escape=new Ft(this),this._outsidePointer=new Bt(this),this._popoutPosition=new Jt(this),this._alertsExpanded=!1,this._dinOpen=!1,this._presetMenuOpen=!1,this._cvMenuOpen=!1,this._cvFavorites=[],this._cvFavoritesFromBackend=!1,this._customOpen=!1,this._customCoupled=!0,this._customSupply=ne,this._customExtract=ne,this._customSupplyPreview=null,this._customExtractPreview=null,this._busy=!1,this._busyTargetCount=0,this._busyDoneCount=0,this._actionError=null,this._retryBatch=null}static{this._meta=Ht("meltem-house-control-card")}static{this.styles=[At,Tt,Dt,Mt,Rt,Lt,It,Pt,Ot,nn,tn,on,ko]}static{this.properties={_alertsExpanded:{state:!0},_dinOpen:{state:!0},_presetMenuOpen:{state:!0},_cvMenuOpen:{state:!0},_cvFavorites:{state:!0},_cvFavoritesFromBackend:{state:!0},_customOpen:{state:!0},_customCoupled:{state:!0},_customSupply:{state:!0},_customExtract:{state:!0},_customSupplyPreview:{state:!0},_customExtractPreview:{state:!0},_busy:{state:!0},_busyTargetCount:{state:!0},_busyDoneCount:{state:!0},_actionError:{state:!0},_retryBatch:{state:!0}}}_normalizeConfig(e){let n=Ve(e.cross_ventilation_path);return{type:Ve(e.type),show_header:Ue(e.show_header),room_navigation_enabled:Ue(e.room_navigation_enabled),compact_alerts:Ue(e.compact_alerts),cross_ventilation_path:Z(n,!0)?n:void 0,language:Ve(e.language)}}_onHassChanged(e,n){n||this._closeDrawers()}connectedCallback(){super.connectedCallback(),this._attachStorageListener(),this._widget.data?.found&&this._syncCvFavorites(this._widget.data)}disconnectedCallback(){super.disconnectedCallback(),this._actionGen+=1,this._busy=!1,this._busyTargetCount=0,this._busyDoneCount=0,this._retryBatch=null,this._closeDrawers(),this._detachDinLightDismiss(),this._closeDinDialog(!1),this._escape.stop(),this._outsidePointer.stop(),this._popoutPosition.stop(),this._detachStorageListener()}_detachDinLightDismiss(){this._unbindDinLightDismiss?.(),this._unbindDinLightDismiss=null,this._boundDinDialog=null}_syncDinLightDismiss(e){e!==this._boundDinDialog&&(this._detachDinLightDismiss(),e&&(this._boundDinDialog=e,this._unbindDinLightDismiss=en(e,()=>this._closeDinDialog(!0),{canDismiss:()=>!this._busy,manageAttribute:!1})))}updated(){let e=this._widget.data,n=!!(e?.found&&e.configured_unit_count>0),o=this._customOpen||this._presetMenuOpen||this._cvMenuOpen,a=this._confirm.isOpen&&ae(this._confirm.pending)===null,s=o||a&&!this._busy;this._escape.sync(this.isConnected&&n&&o,this._onActionsKeyDown),this._outsidePointer.sync(this.isConnected&&n&&s,this._onOutsidePointerDown,c=>{let u=this._activeOutsideAnchor();return!!(u&&c.includes(u))});let r=n&&(this._customOpen||a||this._presetMenuOpen||this._cvMenuOpen);this._popoutPosition.sync(this.isConnected&&r,()=>[{panel:this.shadowRoot?.querySelector(".mv-house-mode-menu"),anchor:this.shadowRoot?.querySelector(".mv-preset-menu-trigger"),preferredPlacement:"below",topLayer:!0,align:"start",minWidth:236,maxHeight:420},{panel:this.shadowRoot?.querySelector(".mv-house-fav-menu"),anchor:this.shadowRoot?.querySelector(".mv-preset-cv"),preferredPlacement:"below",topLayer:!0,align:"start",minWidth:248,maxHeight:420},{panel:this.shadowRoot?.querySelector(".mv-custom-panel"),preferredPlacement:"below"},{panel:this.shadowRoot?.querySelector(".mv-house-confirm-popout"),preferredPlacement:"below"}]);let l=this.shadowRoot?.querySelector("dialog.hc-din-dialog")??null;this._syncDinLightDismiss(l),l&&(this._dinOpen&&!l.open&&l.isConnected?(l.showModal(),this.shadowRoot?.querySelector(".hc-din-dialog-close")?.focus()):!this._dinOpen&&l.open&&l.close()),this._flowAnim.setPaused(this._animVis.paused),cn(n?this.shadowRoot:null,this._flowAnim,n?this._lastFlowRates:{supplyRate:0,extractRate:0,interiorRate:0})}_onPayload(e){if((!e.found||!(e.configured_unit_count>0)||!e.ventilation_concept)&&this._closeDinDialog(!1),!e.found||!(e.configured_unit_count>0)||e.gateway_connected===!1||Te(e)===null)this._closeDrawers();else if(this._confirm.reconcile(n=>{if(n==="intensive_partial")return ke(e).state==="partial";let o=ae(n);if(o!==null){let a=e.ventilation_concept;if(!a)return!1;let s=o==="fl"?a.moisture_protection_m3h:o==="rl"?a.reduced_m3h:o==="nl"?a.nominal_m3h:a.intensive_m3h;return y(s)&&s>0&&Le(e,s)!==null}return!0}),this._customOpen&&!this._customCoupled&&Se(e)){let n=Q(e),o=this._customSupply>0?K(this._customSupply,n):K(Math.max(this._customSupply,this._customExtract),n);this._customCoupled=!0,this._customSupply=o,this._customExtract=o,this._customSupplyPreview=null,this._customExtractPreview=null}this._visibleAlerts(e).length<=Xe&&(this._alertsExpanded=!1),e.found?this._syncCvFavorites(e):(this._favoritesEntryId=void 0,this._cvFavorites=[],this._cvFavoritesFromBackend=!1)}_watchKey(){let e=this._widget.data;if(!e?.found)return"";let n=[...Object.values(e.gateway_entities),e.outdoor_temperature_entity_id,e.ventilation_concept?.entity_id];for(let o of e.units)n.push(o.preset_mode_entity_id,o.operation_mode_entity_id,o.intensive_entity_id,o.air_change_rate_entity_id);for(let o of e.alerts)n.push(o.entity_id);return Gt(this._widget.hass?.states,n)}_hassReactivitySignature(e){let n=this._widget.data;return!e||!n?.found?null:Be(e,xt(n.outdoor_temperature_entity_id))}_resolveStorage(){try{return this.ownerDocument?.defaultView?.localStorage??globalThis.localStorage??null}catch{return null}}_syncCvFavorites(e){this._favoritesEntryId=e.entry_id??null;let n=Un(e,this._resolveStorage());this._cvFavorites=n.favorites,this._cvFavoritesFromBackend=n.fromBackend,n.favorites.length===0&&this._cvMenuOpen&&(this._cvMenuOpen=!1)}_attachStorageListener(){let e=this.ownerDocument?.defaultView??(typeof window<"u"?window:null);!e||this._storageWindow===e||(this._detachStorageListener(),e.addEventListener("storage",this._onStorage),this._storageWindow=e)}_detachStorageListener(){let e=this._storageWindow;e&&(this._storageWindow=null,e.removeEventListener("storage",this._onStorage))}_activeOutsideAnchor(){return this._presetMenuOpen?this.shadowRoot?.querySelector('.mv-menu-anchor[data-menu="preset"]')??null:this._cvMenuOpen?this.shadowRoot?.querySelector('.mv-menu-anchor[data-menu="cv"]')??null:this._customOpen?this.shadowRoot?.querySelector('.mv-menu-anchor[data-menu="custom"]')??null:this._confirm.is("all_off")?this.shadowRoot?.querySelector('.mv-confirm-anchor[data-menu="confirm-off"]')??null:this.shadowRoot?.querySelector('.mv-confirm-anchor[data-menu="confirm-intensive"]')??null}_readyHass(e){let n=this._widget.hass;return!n||this._busy||e.gateway_connected===!1?null:n}_closeNonConfirmDrawers(){this._presetMenuOpen=!1,this._cvMenuOpen=!1,this._customOpen=!1,this._customSupplyPreview=null,this._customExtractPreview=null}_closeDrawers(){this._confirm.close(!1),this._closeNonConfirmDrawers()}_shouldRestoreDrawerFocus(){let e=this.shadowRoot?.activeElement??null;return e===null||e.closest(".mv-confirm-bar, .mv-custom-panel")!==null}_cancelCustomPanel(){this._busy||(this._customOpen=!1,this._customSupplyPreview=null,this._customExtractPreview=null,ie(this,".mv-preset-custom"))}_closePresetMenu(e=!1){this._presetMenuOpen=!1,e&&ie(this,".mv-preset-menu-trigger")}_closeCvMenu(e=!1){this._cvMenuOpen=!1,e&&ie(this,".mv-preset-cv")}_dismissActionError(){this._actionError=null,this._retryBatch=null,ie(this,[".mv-preset-menu-trigger",".mv-preset-btn",".mv-card-header button",".mv-house-kpis button",".mv-house-alert-action"])}_onMenuTriggerKeyDown(e,n){if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.key!=="ArrowDown"&&e.key!=="ArrowUp")return;e.preventDefault(),(n==="preset"?this._presetMenuOpen:this._cvMenuOpen)||(n==="preset"?this._togglePresetMenu():this._toggleCvMenu());let a=n==="preset"?'.mv-menu-anchor[data-menu="preset"]':'.mv-menu-anchor[data-menu="cv"]',s=e.key==="ArrowUp";this.updateComplete.then(()=>{if(!this.isConnected)return;let r=Array.from(this.shadowRoot?.querySelectorAll(`${a} .mv-menu-item`)??[]).filter(c=>!c.hidden&&!c.disabled);if(r.length===0)return;(s?r[r.length-1]:r[0]).focus()})}_onCustomSliderPreview(e,n){let o=n.detail?.value;y(o)&&((this._customCoupled||e==="supply")&&(this._customSupplyPreview=o),(this._customCoupled||e==="extract")&&(this._customExtractPreview=o))}_onCustomSliderCommit(e,n){let o=n.detail?.value;y(o)&&((this._customCoupled||e==="supply")&&(this._customSupply=o,this._customSupplyPreview=null),(this._customCoupled||e==="extract")&&(this._customExtract=o,this._customExtractPreview=null))}_onCustomSliderCancel(e){(this._customCoupled||e==="supply")&&(this._customSupplyPreview=null),(this._customCoupled||e==="extract")&&(this._customExtractPreview=null)}_toggleCustomCoupled(e){if(this._busy)return;let n=this._widget.data;if(this._customCoupled&&n?.found&&Se(n)){let a=oe(xe,this._lang());B(a.frost_split_blocked,{host:this,kind:"warning"});return}let o=!this._customCoupled;if(this._customCoupled=o,this._customSupplyPreview=null,this._customExtractPreview=null,o){let a=this._customSupply>0?K(this._customSupply,e):K(Math.max(this._customSupply,this._customExtract),e);this._customSupply=a,this._customExtract=a}}_notifySensorAlreadyActive(e){this._actionError=null,this._retryBatch=null,this._closeDrawers(),B(e.toast_sensor_already_active,{host:this,kind:"info"})}async _runUnitWriteBatch(e,n,o=0){let a=++this._actionGen;this._busy=!0,this._busyTargetCount=e.length,this._busyDoneCount=0,this._actionError=null,this._retryBatch=null,this._closeDrawers();try{let s=await Wt(e,this._lang(),()=>a===this._actionGen&&this.isConnected,r=>{a===this._actionGen&&this.isConnected&&(this._busyDoneCount=r)});if(s.aborted)return;if(!s.ok){let r=s.errorMessage??"";this._actionError=r;let l=e.slice(s.updated.length);this._retryBatch=l.length>0?{kind:"batch",targets:l,buildSuccessToast:n,priorCompleted:o+s.updated.length}:null,B(r,{host:this,kind:"error"}),s.updated.length>0&&!this._widget.isSubscribed&&this._widget.refresh();return}B(n(o+e.length),{host:this,kind:"info"}),this._widget.isSubscribed||this._widget.refresh()}finally{a===this._actionGen&&(this._busy=!1,this._busyTargetCount=0,this._busyDoneCount=0)}}async _retryRemainingBatch(e){let n=this._retryBatch;if(!(!n||!this._readyHass(e))){if(n.kind==="action"){await n.run();return}await this._runUnitWriteBatch(n.targets,n.buildSuccessToast,n.priorCompleted)}}async _applyHouseAirflow(e,n,o,a,s={}){let r=this._readyHass(e),l=r?Te(e):null;if(!r||!l)return!1;let c=Q(e),u=K(n,c),m=K(o,c);if(s.forbidAllZero&&u===0&&m===0)return!1;if(Wn(e,u,m)){let p=oe(xe,this._lang());return B(p.frost_split_blocked,{host:this,kind:"warning"}),!1}let f=++this._actionGen,C=this._confirm.isOpen,x=!1;this._busy=!0,this._busyTargetCount=l.targetCount,this._busyDoneCount=0,this._actionError=null,this._retryBatch=null,this._confirm.close(!1),this._presetMenuOpen=!1,this._cvMenuOpen=!1,s.closeCustomOnStart&&this._customOpen&&(this._customOpen=!1,this._customSupplyPreview=null,this._customExtractPreview=null,x=!0);try{if(await pe(r,"meltem_ventilation","set_airflow",{supply_airflow:u,extract_airflow:m},l.target),f!==this._actionGen||!this.isConnected)return!1;s.closeCustomOnSuccess&&this._customOpen&&(this._customOpen=!1,this._customSupplyPreview=null,this._customExtractPreview=null,x=!0);let p=u===m?u:`${u}/${m}`,d=re(a.full,a.partial,l.targetCount,e.configured_unit_count,{value:p});return B(d,{host:this,kind:"info"}),this._widget.isSubscribed||this._widget.refresh(),!0}catch(p){if(f!==this._actionGen||!this.isConnected)return!1;let d=ot(p,void 0,this._lang());return this._actionError=d,this._retryBatch={kind:"action",run:async()=>{let g=this._widget.data;g?.found&&await this._applyHouseAirflow(g,u,m,a,s)}},B(d,{host:this,kind:"error"}),!1}finally{f===this._actionGen&&(this._busy=!1,this._busyTargetCount=0,this._busyDoneCount=0,s.restoreFocusSelector&&(C||x)&&this._shouldRestoreDrawerFocus()&&ie(this,s.restoreFocusSelector))}}async _applyCrossVentFavorite(e,n,o,a){let s=this._readyHass(e);if(!s||!o.canInvoke)return;let r=++this._actionGen;this._busy=!0,this._busyTargetCount=o.participantCount,this._busyDoneCount=0,this._actionError=null,this._retryBatch=null,this._closeDrawers();try{if(await pe(s,"meltem_ventilation","set_cross_ventilation",{supply_devices:[...o.supplyDevices],extract_devices:[...o.extractDevices],airflow:n.airflow,balance_airflow:n.balance_airflow}),r!==this._actionGen||!this.isConnected)return;let l=re(a.toast_house_preset_sent,a.toast_house_preset_sent_partial,o.participantCount,e.configured_unit_count,{preset:n.name});B(l,{host:this,kind:"info"}),this._widget.isSubscribed||this._widget.refresh()}catch(l){if(r!==this._actionGen||!this.isConnected)return;let c=ot(l,void 0,this._lang());this._actionError=c,this._retryBatch={kind:"action",run:async()=>{let u=this._widget.data;u?.found&&await this._applyCrossVentFavorite(u,n,o,a)}},B(c,{host:this,kind:"error"})}finally{r===this._actionGen&&(this._busy=!1,this._busyTargetCount=0,this._busyDoneCount=0)}}async _applyHousePreset(e,n,o,a){let s=this._readyHass(e);if(!s)return;if(Me(e)===n.id){this._closePresetMenu(!0);return}let r=qe(e,n.id);if(r.length===0){this._closePresetMenu(!0);return}await this._runUnitWriteBatch(r.map(l=>({unitName:l.unitName,run:()=>pe(s,"select","select_option",{entity_id:l.entityId,option:n.option})})),l=>re(a.toast_house_preset_sent,a.toast_house_preset_sent_partial,l,e.configured_unit_count,{preset:o}))}async _applyHouseSensorMode(e,n){let o=this._readyHass(e);if(!o||ve(e).onlineCapableCount===0)return;let a=An(e);if(a.length===0){this._notifySensorAlreadyActive(n);return}await this._runUnitWriteBatch(a.map(s=>({unitName:s.unitName,run:()=>pe(o,"select","select_option",{entity_id:s.entityId,option:s.option})})),s=>re(n.toast_sensor_sent,n.toast_sensor_sent_partial,s,e.configured_unit_count))}async _applyHouseProgramMode(e,n,o,a){let s=this._readyHass(e);if(!s||je(e,n).onlineCapableCount===0)return;let r=Dn(e,n);if(r.length===0){this._actionError=null,this._retryBatch=null,this._closeDrawers(),B(k(a.toast_house_mode_already_active,{mode:o}),{host:this,kind:"info"});return}await this._runUnitWriteBatch(r.map(l=>({unitName:l.unitName,run:()=>pe(s,"select","select_option",{entity_id:l.entityId,option:n})})),l=>re(a.toast_house_preset_sent,a.toast_house_preset_sent_partial,l,e.configured_unit_count,{preset:o}))}async _returnCrossVentToSensor(e,n,o,a){let s=this._readyHass(e);if(!s||ve(e).onlineCapableCount===0)return;let r=Ne(e.units,n),{sensorTargets:l,plainBalancedTargets:c}=r;if(l.length+c.length===0){this._notifySensorAlreadyActive(a);return}let u=Kt(s,r);await this._runUnitWriteBatch(u,()=>l.length>0&&c.length>0?k(a.toast_sensor_mixed,{sensor_count:l.length,plain_count:c.length,value:n}):l.length>0?re(a.toast_sensor_sent,a.toast_sensor_sent_partial,l.length,e.configured_unit_count):re(o.toast_balanced_restored,o.toast_balanced_restored_partial,c.length,e.configured_unit_count,{value:n}))}async _toggleHouseIntensive(e,n,o){let a=this._readyHass(e),s=a?_e(e,!n):[];!a||s.length===0||await this._runUnitWriteBatch(s.map(r=>({unitName:r.unitName,run:()=>pe(a,"switch",n?"turn_off":"turn_on",{entity_id:r.entityId})})),r=>re(n?o.toast_house_intensive_off:o.toast_house_intensive_on,n?o.toast_house_intensive_off_partial:o.toast_house_intensive_on_partial,r,e.configured_unit_count))}_togglePresetMenu(){if(this._busy)return;let e=!this._presetMenuOpen;this._closeDrawers(),this._presetMenuOpen=e}_onBlockedCrossVentFavorite(e,n){let o=this._lang(),a=ue(o),s=oe(xe,o),r;n.blockReason==="frost"?r=s.frost_split_blocked:n.blockReason==="offline"||n.blockReason==="gateway_offline"?r=a?`\u201E${e.name}\u201C nicht ausf\xFChrbar \u2014 mindestens ein Raum ist offline.`:`Cannot run \u201C${e.name}\u201D \u2014 at least one room is offline.`:n.blockReason==="capacity"?r=a?`\u201E${e.name}\u201C \xFCberschreitet die Luftstrom-Kapazit\xE4t eines Raums.`:`Cannot run \u201C${e.name}\u201D \u2014 airflow exceeds a room's capacity.`:r=a?`\u201E${e.name}\u201C ben\xF6tigt eine Pr\xFCfung im Querl\xFCftungs-Studio.`:`\u201C${e.name}\u201D needs review in the Cross-Ventilation Studio.`,B(r,{host:this,kind:"warning"});let l=this._config.cross_ventilation_path;l&&N(l,{host:this})}_toggleCvMenu(){if(this._busy)return;this._widget.data?.found&&this._syncCvFavorites(this._widget.data);let e=!this._cvMenuOpen&&this._cvFavorites.length>0;this._closeDrawers(),this._cvMenuOpen=e}_onIntensiveClick(e,n){if(this._busy)return;let o=ke(e);if(o.state==="partial"){this._closeNonConfirmDrawers(),this._confirm.open("intensive_partial",{open:".mv-confirm-cancel",returnPrimary:".mv-preset-intensive"});return}this._toggleHouseIntensive(e,o.allOnlineActive,n)}_toggleCustomSlider(e){if(this._busy)return;let n=!this._customOpen;if(this._closeDrawers(),n){let o=Nn(e);this._customCoupled=!0,this._customSupply=o,this._customExtract=o}this._customOpen=n}_toggleConfirmAllOff(){this._busy||(this._closeNonConfirmDrawers(),this._confirm.open("all_off",{open:".mv-confirm-cancel",returnPrimary:".mv-preset-off"}))}_openDinDialog(){this._busy||(this._closeDrawers(),this._dinOpen=!0)}_closeDinDialog(e=!1){let n=this.shadowRoot?.querySelector("dialog.hc-din-dialog");n?.open&&n.close(),this._dinOpen=!1,ae(this._confirm.pending)!==null&&this._confirm.close(!1),e&&ie(this,".hc-din-trigger")}_onDinDialogCancel(e){if(this._busy){e.preventDefault();return}ae(this._confirm.pending)!==null&&(e.preventDefault(),this._confirm.close(!0))}_onDinDialogClose(){let e=this.shadowRoot?.querySelector("dialog.hc-din-dialog");e&&(e.returnValue="");let n=this._dinOpen;this._dinOpen=!1,ae(this._confirm.pending)!==null&&this._confirm.close(!1),n&&ie(this,".hc-din-trigger")}_toggleConfirmDinStage(e){this._busy||(this._closeNonConfirmDrawers(),this._confirm.open(Ze(e),{open:".mv-confirm-cancel",returnPrimary:`.hc-din-stage[data-stage="${e}"]`}))}_applyDinStage(e,n,o,a){let s=k(a.din_stage_toast,{stage:n.label}),r=k(a.din_stage_toast_partial,{stage:n.label});this._closeDinDialog(!1),this._applyHouseAirflow(e,o.perUnitM3h,o.perUnitM3h,{full:s,partial:r},{closeCustomOnStart:!0,restoreFocusSelector:".hc-din-trigger"})}_visibleAlerts(e){let n=this._config.show_header!==!1&&e.gateway_connected===!1?e.alerts.filter(o=>o.code!=="gateway_offline"):e.alerts;return En(n,e.units,this._lang())}render(){let e=this._lang(),n=oe(Nt,e),o=oe(vn,e),a=this._widget.data,s=Zt({loading:!a,hasData:!!a?.found,error:this._widget.error,errorFirst:!0,lang:e,skeletonHeights:[20,54,34],onRetry:this._widget.retry,emptyMessage:a&&!a.found?n.no_units:null,emptyIcon:"mdi:air-filter"});if(s)return s;let r=a,l=this._config.show_header!==!1,c=this._config.room_navigation_enabled===!0;if(r.configured_unit_count===0)return go({host:this,data:r,showHeader:l,allowRoomNav:c,error:this._widget.error,house:o,common:n,onRetryLoad:this._widget.retry});let u=Mn(r),m=Te(r),f=this._busy||!this._widget.hass||r.gateway_connected===!1||r.available_unit_count===0,C=this._busy||!this._widget.hass||m===null,x=xo({host:this,data:r,svgUid:this._svgUid,dark:jt(this,this._widget.hass),animPaused:this._animVis.paused,lang:e,house:o,common:n});return this._lastFlowRates=x.flowRates,h`
      <ha-card class="tone-${u}">
        ${yo({host:this,hass:this._widget.hass,data:r,showHeader:l,allowRoomNav:c,lang:e,house:o,common:n})}

        <div class="mv-stack">
          ${Ge(this._widget.error,n.retry,this._widget.retry)}
          ${bo({host:this,data:r,alerts:this._visibleAlerts(r),allowRoomNav:c,compactAlerts:this._config.compact_alerts===!0,alertsExpanded:this._alertsExpanded,house:o,common:n,lang:e,onToggleExpanded:p=>{this._alertsExpanded=p}})}
          ${wo({data:r,busy:this._busy,house:o,common:n,controlsDisabled:C,baseDisabled:f,onReturnBalanced:p=>{this._applyHouseAirflow(r,p,p,{full:o.toast_balanced_restored,partial:o.toast_balanced_restored_partial},{closeCustomOnStart:!0})},onReturnSensor:p=>{this._returnCrossVentToSensor(r,p,o,n)}})}

          <div class="mv-house-body" @keydown=${this._onActionsKeyDown}>
            <div class="mv-house-main">
              ${x.template}
              <div class="mv-house-side">
                ${so({host:this,data:r,cvPath:this._config.cross_ventilation_path,cvFavorites:this._cvFavorites,cvFavoritesFromBackend:this._cvFavoritesFromBackend,lang:e,busy:this._busy,busyTargetCount:this._busyTargetCount,busyDoneCount:this._busyDoneCount,animPaused:this._animVis.paused,presetMenuOpen:this._presetMenuOpen,cvMenuOpen:this._cvMenuOpen,customOpen:this._customOpen,customPanel:lo({data:r,customOpen:this._customOpen,customCoupled:this._customCoupled,customSupply:this._customSupply,customExtract:this._customExtract,customSupplyPreview:this._customSupplyPreview,customExtractPreview:this._customExtractPreview,busy:this._busy,house:o,common:n,lang:e,controlsDisabled:C,onToggleCustomCoupled:p=>this._toggleCustomCoupled(p),onCustomPreview:(p,d)=>this._onCustomSliderPreview(p,d),onCustomCommit:(p,d)=>this._onCustomSliderCommit(p,d),onCustomCancel:p=>this._onCustomSliderCancel(p),onCancelCustomPanel:()=>this._cancelCustomPanel(),onApplyCustom:(p,d)=>{this._applyHouseAirflow(r,p,d,{full:o.toast_house_sent,partial:o.toast_house_sent_partial},{closeCustomOnSuccess:!0,forbidAllZero:!0,restoreFocusSelector:".mv-preset-custom"})}}),allOffConfirmPanel:co({data:r,confirm:this._confirm,house:o,common:n,controlsDisabled:C,airflowTargetCount:m?.targetCount??r.available_unit_count,onConfirmAllOff:()=>{this._applyHouseAirflow(r,0,0,{full:o.toast_house_off,partial:o.toast_house_off_partial},{closeCustomOnStart:!0,restoreFocusSelector:".mv-preset-off"})}}),intensiveConfirmPanel:uo({data:r,confirm:this._confirm,house:o,common:n,baseDisabled:f,onToggleIntensive:p=>{this._toggleHouseIntensive(r,p,o)}}),confirm:this._confirm,house:o,common:n,controlsDisabled:C,baseDisabled:f,onTogglePresetMenu:()=>this._togglePresetMenu(),onClosePresetMenu:p=>this._closePresetMenu(p),onToggleCvMenu:()=>this._toggleCvMenu(),onCloseCvMenu:p=>this._closeCvMenu(p),onMenuTriggerKeyDown:(p,d)=>this._onMenuTriggerKeyDown(p,d),onApplyPreset:(p,d)=>{this._applyHousePreset(r,p,d,o)},onApplySensorMode:()=>{this._applyHouseSensorMode(r,n)},onApplyProgramMode:(p,d)=>{this._applyHouseProgramMode(r,p,d,o)},onIntensiveClick:()=>this._onIntensiveClick(r,o),onApplyCvFavorite:(p,d)=>{this._applyCrossVentFavorite(r,p,d,o)},onBlockedCvFavorite:(p,d)=>this._onBlockedCrossVentFavorite(p,d),onToggleCustomSlider:()=>this._toggleCustomSlider(r),onToggleConfirmAllOff:()=>this._toggleConfirmAllOff()})}
                ${ho({data:r,dinOpen:this._dinOpen,lang:e,house:o,common:n,onOpenDinDialog:()=>this._openDinDialog()})}
              </div>
            </div>

            ${ro({actionError:this._actionError,hasRetryBatch:!!this._retryBatch,retryLabel:this._retryBatch?.kind==="batch"&&this._retryBatch.priorCompleted>0?o.retry_remaining:n.retry,house:o,common:n,baseDisabled:f,onRetryRemaining:()=>{this._retryRemainingBatch(r)},onDismiss:()=>this._dismissActionError()})}
          </div>

          ${Co({host:this,data:r,lang:e,common:n})}
        </div>

        ${vo({host:this,data:r,allowRoomNav:c,dinOpen:this._dinOpen,confirm:this._confirm,controlsDisabled:C,busy:this._busy,lang:e,house:o,common:n,onCloseDinDialog:()=>this._closeDinDialog(!0),onCancelDinDialog:p=>this._onDinDialogCancel(p),onDinDialogClosed:()=>this._onDinDialogClose(),onSelectDinStage:p=>this._toggleConfirmDinStage(p),onConfirmDinStage:(p,d)=>this._applyDinStage(r,p,d,o)})}
      </ha-card>
    `}};export{So as MeltemHouseControlCard};
