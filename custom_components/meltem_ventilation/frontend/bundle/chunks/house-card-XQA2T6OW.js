// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as Zt,b as Xt}from"./chunk-PEDCZYEA.js";import{a as $e}from"./chunk-I3KXGHNZ.js";import{a as en,b as it,c as tn,d as nn,e as on,f as at,h as an,i as rn,j as sn,k as ln}from"./chunk-W2A2AT4O.js";import{d as Et}from"./chunk-JPR4MEZX.js";import{a as Jt}from"./chunk-NEROXSGL.js";import"./chunk-T3GSHKFG.js";import{a as Yt}from"./chunk-KEK3GS4B.js";import"./chunk-WCEW25TP.js";import{a as Lt,b as Ot,c as It,f as Kt,j as ze,k as Ne,l as Wt}from"./chunk-TBT4MAD4.js";import{Aa as G,B as Dt,Ba as Qt,C as Tt,Ca as ot,E as Mt,G as Rt,H as Ft,K as U,M as oe,N as zt,O as Pe,P as Nt,T as x,V as Bt,W as Ut,X as tt,Y as Fe,Z as Vt,b as St,ba as de,c as p,ca as me,da as V,ea as te,f as v,ha as ie,ia as pe,ja as Gt,p as et,ra as xe,ta as jt,v as Ht,va as Be,w as kt,x as $t,xa as qt,y as Pt,ya as nt,z as At,za as he}from"./chunk-NQ2CIAPB.js";import{d as Ct}from"./chunk-AVGWQHU4.js";import{a as g,c as gt,e as Ze,g as yt,i as bt,j as ue,l as wt,m as He,n as ke,p as Ie,r as xt,w as Xe,z as Je}from"./chunk-PJFY7XH3.js";var cn={en:{title:"Whole-house ventilation",units_online:"{available}/{total} online",units_ready:"{available}/{total} ready",filter_soon_multi:"{count} filters due soon",filter_soon_tooltip:"Filter replacement due soon: {details}",capacity_tooltip:"{pct} of {max} m\xB3/h total installed capacity",total_supply:"Total supply",total_extract:"Total extract",total_balance:"House balance",balance_negative:"Negative",balance_positive:"Positive",totals_incomplete:"Incomplete",totals_incomplete_tooltip:"Missing live airflow readings from: {units}",totals_initializing:"Initializing\u2026",totals_initializing_tooltip:"Waiting for initial airflow readings from: {units}",quick_actions:"All units",preset_all_off:"All off",preset_sensor_tooltip:"Auto enables sensor-based control on all sensor-equipped units.",preset_intensive_tooltip:"Intensive temporarily runs maximum intensive airflow until each unit\u2019s timer ends.",preset_all_hint:"Mode sets a quick level or operating mode across all compatible units.",preset_custom:"Custom",custom_panel_label:"Custom airflow for all units",custom_apply:"Apply to all ({value} m\xB3/h)",confirm_all_off:"Turn off all configured ventilation units ({count})?",confirm_all_off_partial:"Turn off online ventilation units ({count} of {total})?",confirm_all_off_label:"Confirm turning off ventilation units",confirm_all_off_btn:"Turn all off",applying:"Applying to {count} units\u2026",applying_one:"Applying to 1 unit\u2026",write_pending_units:"Confirming {count} units\u2026",write_pending_units_one:"Confirming 1 unit\u2026",write_pending_tooltip:"Waiting for Modbus readback confirmation.",write_issue_units:"{count} write issues",write_issue_units_one:"1 write issue",write_issue_tooltip:"One or more units did not confirm the latest command.",cross_vent_return:"Return to balanced ({value} m\xB3/h)",cross_vent_studio_btn:"Cross-vent",alerts_more:"+{count} more",alerts_less:"Show less",alerts_summary_one:"1 active alert \xB7 {first}",alerts_summary_many:"{count} active alerts \xB7 {first}",toast_house_sent:"Sent {value} m\xB3/h to all units",toast_house_sent_partial:"Sent {value} m\xB3/h to {count}/{total} units",toast_house_preset_sent:"Sent \u201C{preset}\u201D to all units",toast_house_preset_sent_partial:"Sent \u201C{preset}\u201D to {count}/{total} units",toast_house_mode_already_active:"\u201C{mode}\u201D is already active",toast_house_intensive_on:"Intensive ventilation sent to all units",toast_house_intensive_on_partial:"Intensive ventilation sent to {count}/{total} units",toast_house_intensive_off:"Intensive stop sent to all units",toast_house_intensive_off_partial:"Intensive stop sent to {count}/{total} units",toast_house_off:"Turn-off command sent to all units",toast_house_off_partial:"Turn-off command sent to {count}/{total} units",toast_balanced_restored:"Balanced ventilation ({value} m\xB3/h) sent to all units",toast_balanced_restored_partial:"Balanced ventilation ({value} m\xB3/h) sent to {count}/{total} units",preset_menu_label:"Mode",cross_vent_favorites_heading:"Saved favorites",cross_vent_open_studio_menu:"Open cross-ventilation studio",cross_vent_browser_local:"Saved in this browser",cross_vent_unbalanced_badge:"Unbalanced",intensive_partial_title:"Intensive active in {active} of {total} rooms",intensive_start_remaining:"Start remaining ({count})",intensive_stop_active:"Stop active ({count})",custom_imbalance_warning:"Unbalanced house airflow ({delta} m\xB3/h). Check combustion appliances / flue safety.",custom_use_all_off:"Use \u201CAll off\u201D to stop all units.",batch_progress:"Applying {done}/{total}\u2026",retry_remaining:"Retry remaining",partial_totals_count:"{online}/{total}",din_section_title:"DIN 1946-6 ventilation concept",din_level_below_moisture_protection:"Below moisture protection",din_level_ventilation_off:"Ventilation off",din_level_moisture_protection:"Moisture protection",din_level_reduced:"Reduced",din_level_nominal:"Nominal",din_level_intensive:"Intensive",din_coverage_nominal:"{pct} of nominal",din_coverage_fl:"{pct} of moisture protection",din_target_ratio:"{current} / nominal target {target}",din_stage_progress_aria:"DIN 1946-6 stage progress: {level}",din_details_btn:"Details",din_target_fl:"Moisture protection",din_target_rl:"Reduced",din_target_nl:"Nominal",din_target_il:"Intensive",din_target_fl_desc:"Moisture protection, even when away",din_target_rl_desc:"Baseline airflow at low occupancy",din_target_nl_desc:"Standard daily occupancy",din_target_il_desc:"Peak demand (cooking, shower, guests)",din_stages_group_label:"DIN 1946-6 ventilation stages",din_stage_reached_sr:"met",din_stage_apply_label:"Apply DIN stage {stage}",din_stage_confirm_all:"Set all {count} units balanced to {per_unit} m\xB3/h (total {total_flow} m\xB3/h \u2265 {target})?",din_stage_confirm_partial:"Set {count} of {total} online units balanced to {per_unit} m\xB3/h (total {total_flow} m\xB3/h \u2265 {target})?",din_stage_confirm_capped:"Set {count} units to max {per_unit} m\xB3/h (total {total_flow} m\xB3/h \u2014 below {target} target)?",din_stage_confirm_capped_partial:"Set {count} of {total} online units to max {per_unit} m\xB3/h (total {total_flow} m\xB3/h \u2014 below {target} target)?",din_stage_confirm_btn:"Apply ({per_unit} m\xB3/h)",din_stage_toast:"{stage}: set all {count} units to {value} m\xB3/h",din_stage_toast_partial:"{stage}: set {count} of {total} units to {value} m\xB3/h",din_source_formula:"DIN 1946-6 area formula ({area} m\xB2)",din_source_planner:"Custom planner values",din_source_mixed:"DIN 1946-6 ({area} m\xB2) + planner overrides",din_area_range_note:"Area outside the 30\u2013210 m\xB2 DIN formula range \u2014 enter planner values for higher accuracy.",din_disclaimer:"Orientation only (not a compliance certificate); natural infiltration and window ventilation are not measured.",din_under_vent_banner:"Below moisture protection for {hours} h \u2014 consider raising ventilation to prevent moisture buildup.",din_waiting_totals:"Waiting for complete airflow readings from all units.",din_room_ach_heading:"Room air change rates",din_house_ach_summary:"Total: {rate} h\u207B\xB9 ({volume} m\xB3 room vol.)",din_house_ach_tooltip:"{flow} m\xB3/h across {volume} m\xB3 configured room volume.",din_ach_guide_tooltip:"Living-room guide: < 0.25 h\u207B\xB9 low \xB7 0.25\u20130.39 reduced \xB7 0.40\u20130.80 target range \xB7 > 0.80 elevated (e.g. bath/intensive).",din_ach_band_off:"Off",din_ach_band_low:"Low (< 0.25 h\u207B\xB9)",din_ach_band_reduced:"Reduced (0.25\u20130.39 h\u207B\xB9)",din_ach_band_nominal:"Target range (0.40\u20130.80 h\u207B\xB9)",din_ach_band_high:"Elevated (> 0.80 h\u207B\xB9)",empty_gateway_title:"Gateway ready \u2014 no units paired yet",empty_gateway_body:"Pair your first ventilation unit locally in the Settings tab under Advanced & gateway, or add an already paired unit under Settings \u2192 Devices & services.",empty_gateway_open_settings:"Open Settings tab"},de:{title:"Gesamtl\xFCftung",units_online:"{available}/{total} online",units_ready:"{available}/{total} bereit",filter_soon_multi:"{count} Filter bald f\xE4llig",filter_soon_tooltip:"Filterwechsel bald f\xE4llig: {details}",capacity_tooltip:"{pct} von {max}\xA0m\xB3/h installierter Gesamtkapazit\xE4t",total_supply:"Gesamtzuluft",total_extract:"Gesamtabluft",total_balance:"Hausbilanz",balance_negative:"Unterdruck",balance_positive:"\xDCberdruck",totals_incomplete:"Unvollst\xE4ndig",totals_incomplete_tooltip:"Aktuelle Luftstromwerte fehlen f\xFCr: {units}",totals_initializing:"Initialisiert\u2026",totals_initializing_tooltip:"Warten auf erste Luftstromwerte f\xFCr: {units}",quick_actions:"Alle Ger\xE4te",preset_all_off:"Alle aus",preset_sensor_tooltip:"Auto aktiviert die Sensorregelung bei allen Ger\xE4ten mit Sensoren.",preset_intensive_tooltip:"Intensiv startet vor\xFCbergehend die maximale Intensivl\xFCftung bis zum Ablauf der jeweiligen Laufzeit.",preset_all_hint:"Modus w\xE4hlt eine Schnellstufe oder Betriebsart f\xFCr alle kompatiblen Ger\xE4te.",preset_custom:"Eigener Wert",custom_panel_label:"Eigener Luftstrom f\xFCr alle Ger\xE4te",custom_apply:"Auf alle anwenden ({value}\xA0m\xB3/h)",confirm_all_off:"Alle eingerichteten L\xFCftungsger\xE4te ({count}) ausschalten?",confirm_all_off_partial:"Erreichbare L\xFCftungsger\xE4te ({count} von {total}) ausschalten?",confirm_all_off_label:"Ausschalten der L\xFCftungsger\xE4te best\xE4tigen",confirm_all_off_btn:"Alle ausschalten",applying:"Senden an {count} Ger\xE4te\u2026",applying_one:"Senden an 1 Ger\xE4t\u2026",write_pending_units:"Warten auf {count} Ger\xE4te\u2026",write_pending_units_one:"Warten auf 1 Ger\xE4t\u2026",write_pending_tooltip:"Warten auf Best\xE4tigung per Modbus-R\xFCcklesung.",write_issue_units:"{count} Schreibprobleme",write_issue_units_one:"1 Schreibproblem",write_issue_tooltip:"Mindestens ein Ger\xE4t hat den letzten Befehl nicht best\xE4tigt.",cross_vent_return:"Ausgeglichen ({value}\xA0m\xB3/h)",cross_vent_studio_btn:"Querl\xFCftung",alerts_more:"+{count} weitere",alerts_less:"Weniger anzeigen",alerts_summary_one:"1 aktiver Hinweis \xB7 {first}",alerts_summary_many:"{count} aktive Hinweise \xB7 {first}",toast_house_sent:"{value}\xA0m\xB3/h an alle Ger\xE4te gesendet",toast_house_sent_partial:"{value}\xA0m\xB3/h an {count}/{total} Ger\xE4te gesendet",toast_house_preset_sent:"\u201E{preset}\u201C an alle Ger\xE4te gesendet",toast_house_preset_sent_partial:"\u201E{preset}\u201C an {count}/{total} Ger\xE4te gesendet",toast_house_mode_already_active:"\u201E{mode}\u201C ist bereits aktiv",toast_house_intensive_on:"Intensivl\xFCftung an alle Ger\xE4te gesendet",toast_house_intensive_on_partial:"Intensivl\xFCftung an {count}/{total} Ger\xE4te gesendet",toast_house_intensive_off:"Intensiv-Stopp an alle Ger\xE4te gesendet",toast_house_intensive_off_partial:"Intensiv-Stopp an {count}/{total} Ger\xE4te gesendet",toast_house_off:"Ausschaltbefehl an alle Ger\xE4te gesendet",toast_house_off_partial:"Ausschaltbefehl an {count}/{total} Ger\xE4te gesendet",toast_balanced_restored:"Ausgeglichene L\xFCftung ({value}\xA0m\xB3/h) an alle Ger\xE4te gesendet",toast_balanced_restored_partial:"Ausgeglichene L\xFCftung ({value}\xA0m\xB3/h) an {count}/{total} Ger\xE4te gesendet",preset_menu_label:"Modus",cross_vent_favorites_heading:"Gespeicherte Favoriten",cross_vent_open_studio_menu:"Querl\xFCftungs-Studio \xF6ffnen",cross_vent_browser_local:"In diesem Browser gespeichert",cross_vent_unbalanced_badge:"Unbalanciert",intensive_partial_title:"Intensiv in {active} von {total} R\xE4umen aktiv",intensive_start_remaining:"\xDCbrige starten ({count})",intensive_stop_active:"Aktive stoppen ({count})",custom_imbalance_warning:"Unausgeglichener Haus-Luftstrom ({delta}\xA0m\xB3/h). Feuerst\xE4tten/Kamin beachten.",custom_use_all_off:"Zum Ausschalten aller Ger\xE4te \u201EAlle aus\u201C nutzen.",batch_progress:"Wird angewendet {done}/{total}\u2026",retry_remaining:"Verbleibende wiederholen",partial_totals_count:"{online}/{total}",din_section_title:"DIN 1946-6 L\xFCftungskonzept",din_level_below_moisture_protection:"Unter Feuchteschutz",din_level_ventilation_off:"L\xFCftung aus",din_level_moisture_protection:"Feuchteschutz",din_level_reduced:"Reduziert",din_level_nominal:"Nennl\xFCftung",din_level_intensive:"Intensivl\xFCftung",din_coverage_nominal:"{pct} Nennl\xFCftung",din_coverage_fl:"{pct} Feuchteschutz",din_target_ratio:"{current} / Ziel Nennl\xFCftung {target}",din_stage_progress_aria:"DIN-1946-6-Stufenfortschritt: {level}",din_details_btn:"Details",din_target_fl:"Feuchteschutz",din_target_rl:"Reduziert",din_target_nl:"Nennl\xFCftung",din_target_il:"Intensivl\xFCftung",din_target_fl_desc:"Mindestschutz gegen Feuchte, auch bei Abwesenheit",din_target_rl_desc:"Grundl\xFCftung bei geringer Nutzung",din_target_nl_desc:"Regelbetrieb bei normaler Nutzung",din_target_il_desc:"Spitzenbedarf (Kochen, Duschen, Besuch)",din_stages_group_label:"DIN-1946-6-L\xFCftungsstufen",din_stage_reached_sr:"erf\xFCllt",din_stage_apply_label:"DIN-Stufe {stage} einstellen",din_stage_confirm_all:"Alle {count} Ger\xE4te ausgeglichen auf {per_unit}\xA0m\xB3/h setzen (gesamt {total_flow}\xA0m\xB3/h \u2265 {target})?",din_stage_confirm_partial:"{count} von {total} erreichbaren Ger\xE4ten ausgeglichen auf {per_unit}\xA0m\xB3/h setzen (gesamt {total_flow}\xA0m\xB3/h \u2265 {target})?",din_stage_confirm_capped:"{count} Ger\xE4te auf Maximum {per_unit}\xA0m\xB3/h setzen (gesamt {total_flow}\xA0m\xB3/h \u2013 unter Ziel {target})?",din_stage_confirm_capped_partial:"{count} von {total} erreichbaren Ger\xE4ten auf Maximum {per_unit}\xA0m\xB3/h setzen (gesamt {total_flow}\xA0m\xB3/h \u2013 unter Ziel {target})?",din_stage_confirm_btn:"Einstellen ({per_unit}\xA0m\xB3/h)",din_stage_toast:"{stage}: alle {count} Ger\xE4te auf {value}\xA0m\xB3/h gesetzt",din_stage_toast_partial:"{stage}: {count} von {total} Ger\xE4ten auf {value}\xA0m\xB3/h gesetzt",din_source_formula:"DIN-1946-6-Fl\xE4chenformel ({area}\xA0m\xB2)",din_source_planner:"Eigene Planerwerte",din_source_mixed:"DIN 1946-6 ({area}\xA0m\xB2) + Planerwerte",din_area_range_note:"Fl\xE4che au\xDFerhalb des 30\u2013210-m\xB2-Formelbereichs \u2013 f\xFCr h\xF6here Genauigkeit eigene Planerwerte angeben.",din_disclaimer:"Nur zur Orientierung (kein normativer Nachweis); Infiltration und Fensterl\xFCftung werden nicht erfasst.",din_under_vent_banner:"Seit {hours}\xA0Std. unter Feuchteschutz \u2013 L\xFCftung ggf. erh\xF6hen, um Feuchtesch\xE4den vorzubeugen.",din_waiting_totals:"Warten auf vollst\xE4ndige Luftstromwerte aller Ger\xE4te.",din_room_ach_heading:"Luftwechselraten pro Raum",din_house_ach_summary:"Gesamt: {rate}\xA0h\u207B\xB9 ({volume}\xA0m\xB3 Raumvol.)",din_house_ach_tooltip:"{flow}\xA0m\xB3/h bezogen auf {volume}\xA0m\xB3 konfigurierte Raumvolumina.",din_ach_guide_tooltip:"Richtwerte Wohnr\xE4ume: < 0,25\xA0h\u207B\xB9 niedrig \xB7 0,25\u20130,39 reduziert \xB7 0,40\u20130,80 Zielbereich \xB7 > 0,80 erh\xF6ht (z. B. Bad/Intensiv).",din_ach_band_off:"Aus",din_ach_band_low:"Niedrig (< 0,25\xA0h\u207B\xB9)",din_ach_band_reduced:"Reduziert (0,25\u20130,39\xA0h\u207B\xB9)",din_ach_band_nominal:"Zielbereich (0,40\u20130,80\xA0h\u207B\xB9)",din_ach_band_high:"Erh\xF6ht (> 0,80\xA0h\u207B\xB9)",empty_gateway_title:"Gateway bereit \u2013 noch keine Ger\xE4te gekoppelt",empty_gateway_body:"Erstes L\xFCftungsger\xE4t lokal im Tab Einstellungen unter Erweitert & Gateway koppeln oder ein bereits gekoppeltes Ger\xE4t unter Einstellungen \u2192 Ger\xE4te & Dienste hinzuf\xFCgen.",empty_gateway_open_settings:"Tab Einstellungen \xF6ffnen"}};var st=[{id:"low",option:"low",icon:"mdi:fan-speed-1"},{id:"medium",option:"medium",icon:"mdi:fan-speed-2"},{id:"high",option:"high",icon:"mdi:fan-speed-3"}],hn=[{id:"interval",icon:"mdi:timer-sync-outline"},{id:"temperature_program",icon:"mdi:thermometer-auto"},{id:"night_ventilation",icon:"mdi:weather-night"}],So=1.05,Ho=100,ko=10,$o=30,Po="maintenance",Ao=40,Do=6,un=50,To=3,Mo="meltem_cross_vent_favorites_v1:",Ro=5,Lo=40,Oo=30,Eo=100,dn={error:0,warning:1,info:2};function Io(t){return typeof t=="object"&&t!==null&&!Array.isArray(t)}function K(t){return typeof t!="string"?null:t.trim()||null}function D(t){return g(t)?Math.max(0,Math.round(t)):0}function vn(t){if(!g(t))return null;let i=Math.round(t);return i>0?i:null}function _n(t){return K(t.intensive_entity_id)!==null}function fn(t,i){return K(t.operation_mode_entity_id)!==null&&Array.isArray(t.operation_mode_options)&&t.operation_mode_options.includes(i)}function Fo(t){return t==="low"||t==="medium"||t==="high"}function gn(t){return t.operation_mode==="off"||t.supply_air_flow===0&&t.extract_air_flow===0}function zo(t){return g(t.supply_air_flow)&&t.supply_air_flow>0&&t.extract_air_flow===0||g(t.extract_air_flow)&&t.extract_air_flow>0&&t.supply_air_flow===0}function yn(t,i){return t.preset_mode===i&&t.intensive_active!==!0&&t.operation_mode!=="unbalanced"&&!Pe(t.operation_mode)&&!gn(t)&&!zo(t)}function Ae(t){return t.totals_complete&&g(t.total_supply_air_flow)&&g(t.total_extract_air_flow)}function Y(t){return vn(t.max_common_airflow)??Ho}function Ue(t,i,e){switch(t){case"off":return i.preset_all_off;case"low":return e.preset_low;case"medium":return e.preset_medium;case"high":return e.preset_high}}function bn(t,i){switch(t){case"interval":return i.mode_interval;case"temperature_program":return i.mode_temperature_program;case"night_ventilation":return i.mode_night_ventilation}}function wn(t){return t.units.some(_n)}function Ve(t){return t.units.some(i=>tt(i))}function lt(t,i,e){let n=0,o=0,a=0;for(let c of t)i(c)&&(n+=1,c.available&&(o+=1,e(c)&&(a+=1)));let s=o>0&&a===o;return{state:a===0?"none":s&&o===n?"all":"partial",activeCount:a,onlineCapableCount:o,configuredCapableCount:n,allOnlineActive:s}}function xn(t){return t.gateway_connected===!1?[]:Fe(t.units,oe).sensorTargets}function ve(t){let i=lt(t.units,n=>tt(n),n=>zt(n.operation_mode)),e=D(t.configured_unit_count);return{...i,allUnitsCapable:e>0&&i.configuredCapableCount===e}}function Ge(t,i){let e=lt(t.units,o=>fn(o,i),o=>o.operation_mode===i),n=D(t.configured_unit_count);return{...e,allUnitsCapable:n>0&&e.configuredCapableCount===n}}function Cn(t,i){if(t.gateway_connected===!1)return[];let e=[];for(let n of t.units){if(!n.available||!fn(n,i)||n.operation_mode===i)continue;let o=K(n.operation_mode_entity_id);o&&e.push({entityId:o,unitName:n.name})}return e}function Ke(t,i){if(t.gateway_connected===!1)return[];let e=[];for(let n of t.units){if(!n.available)continue;let o=K(n.preset_mode_entity_id);o&&(i!==void 0&&yn(n,i)||e.push({entityId:o,unitName:n.name}))}return e}function _e(t,i){if(t.gateway_connected===!1)return[];let e=[];for(let n of t.units){if(!n.available)continue;let o=K(n.intensive_entity_id);o&&n.intensive_active!==i&&e.push({entityId:o,unitName:n.name})}return e}function De(t){let i=D(t.configured_unit_count),e=Math.min(i,D(t.available_unit_count));if(t.gateway_connected===!1||e<=0)return null;let n=[],o=!1;for(let s of t.units){if(!s.available){o=!0;continue}let r=K(s.device_id);r&&n.push(r)}if(o||e<i)return n.length===0?null:{target:{device_id:n},targetCount:n.length};let a=K(t.gateway_device_id);return a?{target:{device_id:a},targetCount:e}:n.length>0?{target:{device_id:n},targetCount:n.length}:null}function Sn(t){return t.units.some(i=>i.available&&i.intensive_active===!0)}function Ce(t){let{state:i,activeCount:e,onlineCapableCount:n,configuredCapableCount:o,allOnlineActive:a}=lt(t.units,_n,s=>s.intensive_active===!0);return{state:i,activeCount:e,onlineCapableCount:n,configuredCapableCount:o,allOnlineActive:a}}function Te(t){let i=D(t.configured_unit_count);if(t.gateway_connected===!1||i<=0)return null;if(t.units.length===0)return!t.active_cross_ventilation.active&&Ae(t)&&D(t.available_unit_count)===i&&t.total_supply_air_flow===0&&t.total_extract_air_flow===0?"off":null;let e=t.units.filter(a=>a.available);if(e.length<i||e.length<t.units.length)return null;if(e.every(a=>a.intensive_active!==!0&&!Pe(a.operation_mode)&&gn(a)))return"off";let o=e[0].preset_mode;return Fo(o)&&e.every(a=>yn(a,o))?o:null}function No(t){return t.units.some(i=>!i.available&&!i.initializing)}function We(t){return t.gateway_connected!==!1&&t.initializing===!0&&!No(t)}function Me(t){if(!We(t))return!1;let i=t.units.filter(e=>e.initializing);if(i.length===0)return!1;for(let e of t.units)if((!e.available||!g(e.supply_air_flow)||!g(e.extract_air_flow))&&!e.initializing)return!1;if(t.unknown_units.length>0){let e=new Set;for(let n of i)e.add(n.name),e.add(n.key);if(!t.unknown_units.every(n=>e.has(n)))return!1}return!0}function Hn(t){let i=D(t.configured_unit_count),e=Math.min(i,D(t.available_unit_count)),n=We(t);if(t.gateway_connected===!1||!n&&i>0&&e===0||t.alerts.some(a=>a.severity==="error"))return"red";let o=!Ae(t)&&!Me(t);return t.alerts.some(a=>a.severity==="warning")||!n&&e<i||D(t.write_issue_unit_count)>0||o||Sn(t)?"amber":t.active_cross_ventilation.active?"blue":n&&(e<i||!Ae(t))||t.total_supply_air_flow===0&&t.total_extract_air_flow===0&&!t.units.some(a=>a.available&&Pe(a.operation_mode))?"grey":"green"}function kn(t){let i=D(t.configured_unit_count),e=Math.min(i,D(t.available_unit_count)),n=We(t);if(t.gateway_connected===!1||!n&&i>0&&e===0||t.alerts.some(a=>a.severity==="error"))return"error";let o=!Ae(t)&&!Me(t);return t.alerts.some(a=>a.severity==="warning")||!n&&e<i||D(t.write_issue_unit_count)>0||o?"warn":Sn(t)?"intensive":t.active_cross_ventilation.active?"info":n&&(e<i||!Ae(t))||t.total_supply_air_flow===0&&t.total_extract_air_flow===0&&!t.units.some(a=>a.available&&Pe(a.operation_mode))?"off":"primary"}function $n(t,i,e){if(t.gateway_connected===!1)return{label:e.gateway_offline,tone:"error",icon:"mdi:lan-disconnect"};let n=D(t.configured_unit_count),o=Math.min(n,D(t.available_unit_count));if(We(t)&&o<n)return{label:x(i.units_ready,{available:o,total:n}),tone:"muted",icon:"mdi:progress-clock"};let a=x(i.units_online,{available:o,total:n});return n>0&&o===0?{label:a,tone:"error",icon:"mdi:alert-circle-outline"}:o<n?{label:a,tone:"warn",icon:"mdi:alert-outline"}:{label:a,tone:"subtle",icon:"mdi:check-circle-outline"}}function Pn(t,i){let e=D(t.write_issue_unit_count);if(e>0){let o=!1,a=[];for(let s of t.units){if(!Nt(s.write_status))continue;s.write_status==="failed"&&(o=!0);let r=K(s.write_status_detail);a.push(r?`${s.name}: ${r}`:s.name)}return{kind:"issue",tone:o?"error":"warn",icon:o?"mdi:alert-circle-outline":"mdi:alert-outline",label:(e===1?i.write_issue_units_one:i.write_issue_units).replaceAll("{count}",String(e)),tooltip:a.length>0?a.join(" \xB7 "):i.write_issue_tooltip}}let n=D(t.pending_unit_count);return n>0?{kind:"pending",tone:"info",icon:"mdi:progress-clock",label:(n===1?i.write_pending_units_one:i.write_pending_units).replaceAll("{count}",String(n)),tooltip:i.write_pending_tooltip}:null}function An(t){return[...t].sort((i,e)=>(Ze(dn,i.severity)??3)-(Ze(dn,e.severity)??3))}function je(t){let i=D(t.configured_unit_count),e=Math.max(i,t.units.length);if(t.totals_complete){let l=g(t.total_supply_air_flow)?t.total_supply_air_flow:null,c=g(t.total_extract_air_flow)?t.total_extract_air_flow:null,d=g(t.total_airflow_balance)?t.total_airflow_balance:null,m=l!==null&&c!==null&&d!==null;return{complete:m,partial:!1,supply:l,extract:c,balance:d,reportingCount:m?e:0,totalCount:e}}let n=0,o=0,a=0,s=0;for(let l of t.units)l.available&&(g(l.supply_air_flow)&&(n+=Math.max(0,l.supply_air_flow),a+=1),g(l.extract_air_flow)&&(o+=Math.max(0,l.extract_air_flow),s+=1));let r=Math.max(a,s);if(r>0&&e>0){let l=a>0?n:null,c=s>0?o:null,d=l!==null&&c!==null?l-c:null;return{complete:!1,partial:!0,supply:l,extract:c,balance:d,reportingCount:r,totalCount:e}}return{complete:!1,partial:!1,supply:null,extract:null,balance:null,reportingCount:0,totalCount:e}}function Dn(t){let i=0;for(let a of t.units){let s=vn(a.max_airflow);s!==null&&(i+=s)}if(!t.totals_complete||i<=0)return{maxTotalAirflow:i,supplyPct:null,extractPct:null,supplyFillPct:0,extractFillPct:0};let e=a=>{if(!g(a))return{pct:null,fillPct:0};let s=Math.max(0,a),r=Math.min(100,Math.round(s/i*100)),l=s<=0?0:Math.min(100,Math.max(To,r));return{pct:r,fillPct:l}},n=e(t.total_supply_air_flow),o=e(t.total_extract_air_flow);return{maxTotalAirflow:i,supplyPct:n.pct,extractPct:o.pct,supplyFillPct:n.fillPct,extractFillPct:o.fillPct}}function Tn(t,i,e,n){let o=t.units.filter(m=>m.filter_change_due!==!0&&g(m.days_until_filter_change)&&m.days_until_filter_change<=$o);if(o.length===0)return null;let a=bt(n);o.sort((m,f)=>m.days_until_filter_change-f.days_until_filter_change||m.name.localeCompare(f.name,a));let s=Math.max(0,Math.round(o[0].days_until_filter_change)),r=o.length===1?e.filter_days.replaceAll("{days}",String(s)):i.filter_soon_multi.replaceAll("{count}",String(o.length)),l=yt(n),c=o.map(m=>{let f=Math.max(0,Math.round(m.days_until_filter_change));return l?`${m.name} (${f}\xA0T.)`:`${m.name} (${f}\xA0d)`}).join(", "),d=i.filter_soon_tooltip.replaceAll("{details}",c);return{count:o.length,minDays:s,label:r,tooltip:d,navigationPath:Po}}function Mn(t,i,e){let n=je(t);if(n.balance===null){let d=Me(t)?i.totals_initializing:i.totals_incomplete;return{known:!1,direction:"balanced",fillStartPct:50,fillWidthPct:0,deltaValue:d,directionLabel:d}}let o=Math.round(n.balance);if(o===0)return{known:!0,direction:"balanced",fillStartPct:50,fillWidthPct:0,deltaValue:"0",directionLabel:e.balanced};let a=n.supply!==null?Math.max(0,n.supply):0,s=n.extract!==null?Math.max(0,n.extract):0,r=Math.max(Ao,Math.abs(o),Math.round((a+s)/2)),l=Math.min(1,Math.abs(o)/r),c=Math.min(un,Math.max(Do,Math.round(l*un)));return o>0?{known:!0,direction:"positive",fillStartPct:50-c,fillWidthPct:c,deltaValue:`+${o}`,directionLabel:i.balance_positive}:{known:!0,direction:"negative",fillStartPct:50,fillWidthPct:c,deltaValue:`\u2212${Math.abs(o)}`,directionLabel:i.balance_negative}}function Rn(t){let i=Y(t),e=je(t),n=e.complete?D(t.configured_unit_count):e.reportingCount;if(e.supply!==null&&e.extract!==null&&n>0){let o=Math.max(0,e.supply),a=Math.max(0,e.extract),s=Math.round((o+a)/(2*n));if(s>0)return Math.min(i,s)}return Math.min(i,Math.max(1,oe))}function ct(t){let i=t?.trim()||"default";return`${Mo}${i}`}function mn(t){if(typeof t=="string"){let n=t.trim();return n?[n]:[]}if(!Array.isArray(t))return[];let i=new Set,e=[];for(let n of t){if(typeof n!="string")continue;let o=n.trim();!o||i.has(o)||(i.add(o),e.push(o))}return e}function Bo(){try{let t=globalThis.localStorage;if(t&&typeof t.getItem=="function")return t}catch{}return null}function Ln(t,i){let e=i===void 0?Bo():i;if(!e)return[];let n;try{n=e.getItem(ct(t))}catch{return[]}if(!n)return[];let o;try{o=JSON.parse(n)}catch{return[]}if(!Array.isArray(o))return[];let a=[],s=new Set;for(let r of o){if(!Io(r))continue;let l=typeof r.id=="string"?r.id.trim():"",c=typeof r.name=="string"?r.name.trim().slice(0,Lo).trimEnd():"",d=mn(r.supply_units),m=new Set(d.map(u=>u.toLowerCase())),f=mn(r.extract_units).filter(u=>!m.has(u.toLowerCase()));if(!l||s.has(l)||!c||d.length===0||f.length===0)continue;let C=g(r.airflow)?Math.min(Eo,Math.max(1,Math.round(r.airflow))):Oo,b=typeof r.balance_airflow=="boolean"?r.balance_airflow:!0;if(s.add(l),a.push({id:l,name:c,supply_units:d,extract_units:f,airflow:C,balance_airflow:b}),a.length>=Ro)break}return a}function Uo(t,i){let e=i.trim();if(!e)return!1;if(t.device_id&&t.device_id===e)return!0;let n=e.toLowerCase();return t.key.toLowerCase()===n||t.name.toLowerCase()===n}function pn(t,i){let e=t.length;if(e===0)return!1;let n=[...t].sort((o,a)=>a-o);for(let o=0;o<e;o+=1)if(i>e*n[o]+o)return!1;return!0}function On(t){let i=new Set;for(let e of t.alerts)e.code==="unit_frost"&&e.unit_key&&i.add(e.unit_key);return i}function En(t,i){return t.frost_protection_active===!0||i.has(t.key)}function Se(t){if(t.gateway_connected===!1)return!1;let i=On(t);return t.alerts.some(e=>e.code==="unit_frost"&&!e.unit_key)?t.available_unit_count>0||t.units.some(e=>e.available):t.units.some(e=>e.available&&En(e,i))}function In(t,i,e){return i!==e&&Se(t)}function Fn(t,i){let e={canInvoke:!1,supplyDevices:[],extractDevices:[],participantCount:0};if(i.gateway_connected===!1)return e;let n=On(i),o=u=>{let h=[],y=new Set;for(let H of u){let S=i.units.find(P=>Uo(P,H));if(!S)return{units:[],complete:!1};y.has(S.key)||(y.add(S.key),h.push(S))}return{units:h,complete:h.length>0}},a=o(t.supply_units),s=o(t.extract_units);if(!a.complete||!s.complete)return e;let r=new Set(a.units.map(u=>u.key));if(s.units.some(u=>r.has(u.key)))return e;let l=[...a.units,...s.units],c=[],d=[];for(let u of l){let h=K(u.device_id);if(!u.available||!h||En(u,n))return{canInvoke:!1,supplyDevices:[],extractDevices:[],participantCount:l.length};r.has(u.key)?c.push(h):d.push(h)}let m=Math.max(1,Math.round(t.airflow)),f=a.units.map(u=>g(u.max_airflow)?Math.floor(u.max_airflow):0),C=s.units.map(u=>g(u.max_airflow)?Math.floor(u.max_airflow):0),b;if(t.balance_airflow){let u=Math.max(f.length,C.length)*m;b=pn(f,u)&&pn(C,u)}else b=f.every(u=>m<=u)&&C.every(u=>m<=u);return{canInvoke:b,supplyDevices:b?c:[],extractDevices:b?d:[],participantCount:l.length}}function ut(t,i){let e=Math.abs(t-Math.round(t))<.05?0:1;return ue(t,e,i)}function rt(t,i){return wt(Math.round(t),i)}function Vo(t){let i=t.ventilation_concept;return i!==null&&i.level_reached==="below_moisture_protection"&&!i.under_ventilation_hint&&Te(t)==="off"}function zn(t,i,e){let n=t.ventilation_concept;if(!n)return null;if(Vo(t))return{tone:"neutral",label:i.din_level_ventilation_off,icon:"mdi:fan-off",muted:!0};let o=n.level_reached;return{tone:Go(o),label:Ko(o,i,e),icon:dt(o),muted:o===null}}function Go(t){switch(t){case"below_moisture_protection":return"warn";case"moisture_protection":return"neutral";case"reduced":return"info";case"nominal":case"intensive":return"ok";case null:return"neutral"}}function Nn(t){if(!g(t.current_airflow_m3h)||t.current_airflow_m3h<=0)return[0,0,0,0];let i=t.current_airflow_m3h,e=[t.moisture_protection_m3h,t.reduced_m3h,t.nominal_m3h,t.intensive_m3h],n=[0,0,0,0],o=0;for(let a=0;a<4;a+=1){let s=e[a];if(!g(s)||s<0){n[a]=0;continue}if(s<=o){n[a]=i>=s?100:0;continue}i<=o?n[a]=0:i>=s?n[a]=100:n[a]=Math.min(100,Math.max(0,Math.round((i-o)/(s-o)*100))),o=s}return n}function Bn(t,i,e,n){if(!g(t.current_airflow_m3h))return null;let o=`${rt(t.current_airflow_m3h,n)}\xA0${e.m3h_unit}`;if(g(t.nominal_m3h)&&t.nominal_m3h>=0){let a=`${rt(t.nominal_m3h,n)}\xA0${e.m3h_unit}`;return x(i.din_target_ratio,{current:o,target:a})}return o}function Un(t,i,e){if(!g(t.house_air_change_rate)||t.house_air_change_rate<0||!g(t.total_room_volume_m3)||t.total_room_volume_m3<=0)return null;let n=ue(t.house_air_change_rate,2,e),o=ut(t.total_room_volume_m3,e),a=x(i.din_house_ach_summary,{rate:n,volume:o}),s=g(t.current_airflow_m3h)?x(i.din_house_ach_tooltip,{flow:Math.round(t.current_airflow_m3h),volume:o}):null;return{label:a,tooltip:s}}function Ko(t,i,e){switch(t){case"below_moisture_protection":return i.din_level_below_moisture_protection;case"moisture_protection":return i.din_level_moisture_protection;case"reduced":return i.din_level_reduced;case"nominal":return i.din_level_nominal;case"intensive":return i.din_level_intensive;case null:return e.waiting}}function dt(t){switch(t){case"below_moisture_protection":return"mdi:water-alert-outline";case"moisture_protection":return"mdi:water-check-outline";case"reduced":return"mdi:fan-chevron-down";case"nominal":return"mdi:fan";case"intensive":return"mdi:fan-chevron-up";case null:return"mdi:clock-outline"}}function Vn(t,i,e){if(g(t.nominal_coverage_pct)){let n=Math.max(0,t.nominal_coverage_pct),o=Math.round(n),a=ke(o,0,e);return{basis:"nominal",rawPct:n,label:i.din_coverage_nominal.replaceAll("{pct}",a),progressValue:Math.min(100,o),progressMax:100}}if(g(t.moisture_protection_coverage_pct)){let n=Math.max(0,t.moisture_protection_coverage_pct),o=Math.round(n),a=ke(o,0,e);return{basis:"fl",rawPct:n,label:i.din_coverage_fl.replaceAll("{pct}",a),progressValue:Math.min(100,o),progressMax:100}}return{basis:null,rawPct:null,label:null,progressValue:null,progressMax:100}}function qe(t){return`din_${t}`}function ae(t){switch(t){case"din_fl":return"fl";case"din_rl":return"rl";case"din_nl":return"nl";case"din_il":return"il";default:return null}}function mt(t,i){let e=De(t);if(!e||e.targetCount<=0||!g(i)||i<=0)return null;let n=Y(t),o=Math.min(n,ko),a=e.targetCount,s=Math.max(a,D(t.configured_unit_count)),r=Math.ceil(i*So/a),l=Math.min(n,Math.max(o,r)),c=l*a;return{perUnitM3h:l,totalM3h:c,targetCount:a,configuredCount:s,partial:a<s,reachesTarget:c>=i,capped:r>n}}function Wo(t){return t<=0?"off":t<.25?"low":t<.4?"reduced":t<=.8?"nominal":"high"}function Gn(t){switch(t){case"off":return"mdi:minus-circle-outline";case"low":return"mdi:arrow-down-circle-outline";case"reduced":return"mdi:chevron-down-circle-outline";case"nominal":return"mdi:check-circle-outline";case"high":return"mdi:arrow-up-circle-outline"}}function Kn(t,i){switch(t){case"off":return i.din_ach_band_off;case"low":return i.din_ach_band_low;case"reduced":return i.din_ach_band_reduced;case"nominal":return i.din_ach_band_nominal;case"high":return i.din_ach_band_high}}function Wn(t,i,e,n){let o=[{key:"fl",code:"FL",level:"moisture_protection",label:i.din_target_fl,description:i.din_target_fl_desc,value:t.moisture_protection_m3h},{key:"rl",code:"RL",level:"reduced",label:i.din_target_rl,description:i.din_target_rl_desc,value:t.reduced_m3h},{key:"nl",code:"NL",level:"nominal",label:i.din_target_nl,description:i.din_target_nl_desc,value:t.nominal_m3h},{key:"il",code:"IL",level:"intensive",label:i.din_target_il,description:i.din_target_il_desc,value:t.intensive_m3h}],a=g(t.current_airflow_m3h)?t.current_airflow_m3h:null,s=[];for(let r of o){if(!g(r.value)||r.value<0)continue;let l=t.level_reached===r.level,c=l||a!==null&&a>=r.value;s.push({key:r.key,code:r.code,level:r.level,label:r.label,description:r.description,airflowM3h:r.value,formattedAirflow:`${rt(r.value,n)}\xA0${e.m3h_unit}`,isCurrent:l,isReached:c})}return s}function jn(t,i,e){if(t.source==="planner")return i.din_source_planner;let n=g(t.living_area_m2)&&t.living_area_m2>0?ut(t.living_area_m2,e):"\u2014";return(t.source==="mixed"?i.din_source_mixed:i.din_source_formula).replaceAll("{area}",n)}function qn(t,i,e){if(!t.under_ventilation_hint||!g(t.below_moisture_protection_hours)||t.below_moisture_protection_hours<0)return null;let n=ut(t.below_moisture_protection_hours,e);return i.din_under_vent_banner.replaceAll("{hours}",n)}function Qn(t,i){let e=[];for(let n of t){if(!g(n.air_change_rate)||n.air_change_rate<0)continue;let o=`${ue(n.air_change_rate,2,i)}\xA0h\u207B\xB9`;e.push({key:n.key,name:n.name,rate:n.air_change_rate,band:Wo(n.air_change_rate),formattedRate:o,label:`${n.name}: ${o}`,navigationPath:n.navigation_path,entityId:K(n.air_change_rate_entity_id)})}return e}function Yn(t){return K(t.entity_id)}function W(t,i){return Math.min(i,Math.max(0,Math.round(t)))}function jo(t){let i=Math.round(t);return i>=0?`+${i}`:`\u2212${Math.abs(i)}`}function Zn(t){let{actionError:i,hasRetryBatch:e,house:n,common:o,baseDisabled:a,onRetryRemaining:s,onDismiss:r}=t;return xe({content:jt({message:i,actionsClass:"mv-house-error-actions",retry:e?{label:n.retry_remaining,onRetry:s,disabled:a,extraClass:"mv-house-retry-remaining",dataAction:"retry-remaining"}:null,dismissLabel:o.close,onDismiss:r,dismissDataAction:"dismiss-error"}),role:"alert",politeness:"assertive",extraClass:"mv-house-error-live"})}function Xn(t){let{host:i,data:e,cvPath:n,cvFavorites:o,busy:a,busyTargetCount:s,busyDoneCount:r,animPaused:l,presetMenuOpen:c,cvMenuOpen:d,customOpen:m,customPanel:f,allOffConfirmPanel:C,intensiveConfirmPanel:b,confirm:u,house:h,common:y,controlsDisabled:H,baseDisabled:S,onTogglePresetMenu:P,onClosePresetMenu:R,onToggleCvMenu:z,onCloseCvMenu:T,onMenuTriggerKeyDown:Z,onApplyPreset:k,onApplySensorMode:M,onApplyProgramMode:j,onIntensiveClick:ne,onApplyCvFavorite:L,onToggleCustomSlider:$,onToggleConfirmAllOff:O}=t,E=Te(e),fe=Ke(e),N=Ve(e),q=ve(e),X=hn.map(_=>({spec:_,label:bn(_.id,y),state:Ge(e,_.id)})).filter(_=>_.state.configuredCapableCount>0),se=wn(e),A=Ce(e),ge=_e(e,!0),J=_e(e,!1),B=S||fe.length===0,Q=S||q.onlineCapableCount===0,w=X.some(_=>!S&&_.state.onlineCapableCount>0),I=B&&(!N||Q)&&!w,le=S||(A.state==="partial"?ge.length===0&&J.length===0:A.allOnlineActive?J.length===0:ge.length===0),ce=e.configured_unit_count>=2&&(!!n||o.length>0),F=Pn(e,h),ye=l?"mv-pending-pulse is-paused":"mv-pending-pulse",be=[h.preset_all_hint];N&&be.push(h.preset_sensor_tooltip),se&&be.push(h.preset_intensive_tooltip);let fo=be.join(" "),Re=Math.max(e.configured_unit_count,e.units.length),we=[];N&&q.activeCount>0&&we.push({label:y.mode_automatic,icon:"mdi:fan-auto",state:q});for(let _ of X)_.state.activeCount>0&&we.push({label:_.label,icon:_.spec.icon,state:_.state});let Le=h.preset_menu_label,Ye="mdi:fan",Oe="";if(E==="low"||E==="medium"||E==="high"){let _=st.find(ee=>ee.id===E);Le=Ue(E,h,y),Ye=_?.icon??"mdi:fan",Oe="is-active"}else if(we.length===1){let _=we[0];if(Ye=_.icon,_.state.state==="all"&&_.state.allUnitsCapable)Le=_.label,Oe="is-active";else{let ee=Re>0?Re:_.state.onlineCapableCount;Le=`${_.label} (${_.state.activeCount}/${ee})`,Oe="is-partial"}}let ht=_=>_.activeCount>0&&(_.state==="partial"||!_.allUnitsCapable)?`${_.activeCount}/${Re>0?Re:_.onlineCapableCount}`:null,Ee=[{kind:"heading",label:y.quick_mode,className:"mv-house-menu-heading"},...st.map(_=>{let ee=Ue(_.id,h,y);return{label:ee,icon:_.icon,active:E===_.id,disabled:B,role:"menuitemradio",onSelect:()=>{R(),k(_,ee)}}})];if(N||X.length>0){Ee.push("divider",{kind:"heading",label:y.operation_mode,className:"mv-house-menu-heading"}),N&&Ee.push({label:y.mode_automatic,icon:"mdi:fan-auto",meta:ht(q),active:we.length===1&&q.state==="all",disabled:Q,role:"menuitemradio",onSelect:()=>{R(),M()}});for(let _ of X)Ee.push({label:_.label,icon:_.spec.icon,meta:ht(_.state),active:we.length===1&&_.state.state==="all",disabled:S||_.state.onlineCapableCount===0,role:"menuitemradio",onSelect:()=>{R(),j(_.spec.id,_.label)}})}let go=Math.max(A.onlineCapableCount,A.configuredCapableCount),yo=A.state==="partial"?`${y.intensive} (${A.activeCount}/${go})`:y.intensive,bo=A.state==="all"?"is-active":A.state==="partial"?"is-partial":"",vt=o.map(_=>{let ee=Fn(_,e),_t=`${_.supply_units.length}\u2192${_.extract_units.length} \xB7 ${_.airflow}\xA0${y.m3h_unit}`,xo=_.balance_airflow?_t:`${_t} \xB7 ${h.cross_vent_unbalanced_badge}`,ft=ee.canInvoke&&!S,Co=!!n;return{label:_.name,icon:"mdi:star-outline",meta:xo,extraClass:_.balance_airflow?void 0:"mv-house-fav-unbalanced",disabled:a||!ft&&!Co,role:"menuitem",onSelect:()=>{T(),ft?L(_,ee):n&&V(n,{host:i})}}});n&&vt.push("divider",{label:h.cross_vent_open_studio_menu,icon:"mdi:swap-horizontal-bold",role:"menuitem",onSelect:()=>{T(),V(n,{host:i})}});let wo=r>0&&s>1?x(h.batch_progress,{done:r,total:s}):x(s===1?h.applying_one:h.applying,{count:s});return p`
    <div class="mv-actions-block">
      <div class="mv-actions-head">
        <div class="mv-actions-head-left">
          <span>${h.quick_actions}</span>
          <mv-tooltip .text=${fo} .label=${h.quick_actions}></mv-tooltip>
          <span class="mv-house-status-live" role="status" aria-live="polite" aria-atomic="true">
            ${a?G(i,{icon:"mdi:progress-clock",label:p`<span class="mv-chip-truncate">${wo}</span>`,tone:"info",compact:!0,extraClass:ye}):F?G(i,{icon:F.icon,label:p`<span class="mv-chip-truncate">${F.label}</span>`,tone:F.tone,compact:!0,extraClass:F.kind==="pending"?ye:void 0,tooltip:{text:F.tooltip,label:F.label}}):v}
          </span>
        </div>
      </div>

      <div class="mv-presets-row" aria-busy=${a?"true":v}>
        <div class="mv-menu-anchor" data-menu="preset">
          <button
            type="button"
            class="mv-btn-secondary mv-preset-btn mv-preset-menu-trigger ${Oe} ${c?"is-active":""}"
            aria-haspopup="menu"
            aria-expanded=${c?"true":"false"}
            ?disabled=${I}
            @click=${P}
            @keydown=${_=>Z(_,"preset")}
          >
            <ha-icon icon=${Ye} aria-hidden="true"></ha-icon>
            <span>${Le}</span>
            <ha-icon
              class="mv-house-chevron ${c?"is-open":""}"
              icon="mdi:chevron-down"
              aria-hidden="true"
            ></ha-icon>
          </button>
          ${ot({open:c,items:Ee,ariaLabel:h.preset_menu_label,align:"start",extraClass:"mv-house-mode-menu",onClose:()=>R(!0),restoreFocusTo:i.shadowRoot?.querySelector(".mv-preset-menu-trigger")})}
        </div>

        ${se?p`
                <div class="mv-menu-anchor mv-confirm-anchor" data-menu="confirm-intensive">
                  <button
                    type="button"
                    class="mv-btn-secondary mv-preset-btn mv-preset-intensive ${bo}"
                    aria-pressed=${A.state==="partial"?v:A.state==="all"?"true":"false"}
                    aria-expanded=${A.state==="partial"?u.is("intensive_partial")?"true":"false":v}
                    aria-controls=${A.state==="partial"&&u.is("intensive_partial")?"mv-house-intensive-confirm-bar":v}
                    ?disabled=${le}
                    @click=${ne}
                  >
                    <ha-icon icon="mdi:fan-plus" aria-hidden="true"></ha-icon>
                    <span>${yo}</span>
                  </button>
                  ${b}
                </div>
              `:v}

        ${ce?o.length>0?p`
                  <div class="mv-menu-anchor" data-menu="cv">
                    <button
                      type="button"
                      class="mv-btn-secondary mv-preset-btn mv-preset-cv ${e.active_cross_ventilation.active||d?"is-active":""}"
                      aria-haspopup="menu"
                      aria-expanded=${d?"true":"false"}
                      ?disabled=${a}
                      @click=${z}
                      @keydown=${_=>Z(_,"cv")}
                    >
                      <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
                      <span>${h.cross_vent_studio_btn}</span>
                      <ha-icon
                        class="mv-house-chevron ${d?"is-open":""}"
                        icon="mdi:chevron-down"
                        aria-hidden="true"
                      ></ha-icon>
                    </button>
                    ${ot({open:d,items:vt,ariaLabel:h.cross_vent_favorites_heading,align:"start",extraClass:"mv-house-fav-menu",footer:p`<span>${h.cross_vent_browser_local}</span>`,onClose:()=>T(!0),restoreFocusTo:i.shadowRoot?.querySelector(".mv-preset-cv")})}
                  </div>
                `:p`
                  <button
                    type="button"
                    class="mv-btn-secondary mv-preset-btn mv-preset-cv ${e.active_cross_ventilation.active?"is-active":""}"
                    @click=${()=>{n&&V(n,{host:i})}}
                  >
                    <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
                    <span>${h.cross_vent_studio_btn}</span>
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
            class="mv-btn-secondary mv-preset-btn mv-preset-custom ${m?"is-active":""}"
            aria-expanded=${m?"true":"false"}
            aria-controls=${m?"mv-house-custom-panel":v}
            ?disabled=${H}
            @click=${$}
          >
            <ha-icon icon="mdi:tune-variant" aria-hidden="true"></ha-icon>
            <span>${h.preset_custom}</span>
            <ha-icon
              class="mv-house-chevron ${m?"is-open":""}"
              icon="mdi:chevron-down"
              aria-hidden="true"
            ></ha-icon>
          </button>
          ${f}
        </div>

        <div class="mv-menu-anchor mv-confirm-anchor is-end" data-menu="confirm-off">
          <button
            type="button"
            class="mv-btn-secondary mv-preset-btn mv-preset-off ${u.is("all_off")?"is-confirming":""} ${E==="off"?"is-active":""}"
            aria-expanded=${u.is("all_off")?"true":"false"}
            aria-controls=${u.is("all_off")?"mv-house-confirm-bar":v}
            ?disabled=${H}
            @click=${O}
          >
            <ha-icon icon="mdi:power" aria-hidden="true"></ha-icon>
            <span>${Ue("off",h,y)}</span>
          </button>
          ${C}
        </div>
      </div>
    </div>
  `}function Jn(t){let{data:i,customOpen:e,customCoupled:n,customSupply:o,customExtract:a,customSupplyPreview:s,customExtractPreview:r,busy:l,house:c,common:d,lang:m,controlsDisabled:f,onToggleCustomCoupled:C,onCustomPreview:b,onCustomCommit:u,onCustomCancel:h,onCancelCustomPanel:y,onApplyCustom:H}=t;if(!e)return v;let S=de($e,m),P=Y(i),R=Se(i),z=n||R,T=W(o,P),Z=W(z?o:a,P),k=W(s??T,P),M=W(z?s??T:r??Z,P),j=k===0&&M===0,ne=k!==M,L=k===M?k:`${k}/${M}`;return p`
    <div
      id="mv-house-custom-panel"
      class="mv-custom-panel"
      role="region"
      aria-label=${c.custom_panel_label}
    >
      <div class="mv-custom-head">
        <span class="mv-custom-link-status">
          ${d.airflow} · ${z?S.coupled_label:S.uncoupled_label}
        </span>
        <span class="mv-custom-headline">
          ${k===M?p`<span class="mv-custom-hero-val">${k}</span><span class="mv-custom-hero-unit">${d.m3h_unit}</span>`:p`<span class="mv-sr-only">${`${d.supply} ${k} ${d.m3h_unit}, ${d.extract} ${M} ${d.m3h_unit}`}</span><bdi dir="ltr" class="mv-custom-split-nums" aria-hidden="true"><span class="mv-custom-split-val">${k}<span class="mv-custom-arrow is-supply">↑</span></span><span class="mv-custom-hero-sep">/</span><span class="mv-custom-split-val">${M}<span class="mv-custom-arrow is-extract">↓</span></span></bdi><span class="mv-custom-hero-unit" aria-hidden="true">${d.m3h_unit}</span>`}
        </span>
      </div>

      ${xe({role:"alert",politeness:"assertive",extraClass:"mv-custom-warn-live",content:R?he({severity:"info",icon:"mdi:snowflake-alert",title:S.frost_split_blocked}):ne?he({severity:"warning",icon:"mdi:alert-outline",title:x(c.custom_imbalance_warning,{delta:jo(k-M)})}):v})}

      <div class="mv-custom-sliders">
        ${Qt({linked:z,disabled:f,locked:R,ariaLabel:S.link_toggle_aria,title:R?S.frost_split_blocked:`${z?S.coupled_label:S.uncoupled_label} \u2014 ${S.link_toggle_aria}`,extraClass:"mv-custom-bracket",onClick:()=>C(P)})}
        <div class="mv-custom-slider-rows">
          <div class="mv-custom-slider-row">
            <span class="mv-custom-slider-label is-supply">
              <ha-icon icon="mdi:home-import-outline" aria-hidden="true"></ha-icon>
              <span>${d.supply}</span>
            </span>
            <mv-airflow-slider
              data-stream="supply"
              .value=${et(k)}
              .min=${0}
              .max=${P}
              .tone=${"supply"}
              .disabled=${f}
              .label=${d.supply}
              .unitLabel=${d.m3h_unit}
              @airflow-preview=${$=>b("supply",$)}
              @airflow-commit=${$=>u("supply",$)}
              @airflow-cancel=${()=>h("supply")}
            ></mv-airflow-slider>
          </div>
          <div class="mv-custom-slider-row">
            <span class="mv-custom-slider-label is-extract">
              <ha-icon icon="mdi:home-export-outline" aria-hidden="true"></ha-icon>
              <span>${d.extract}</span>
            </span>
            <mv-airflow-slider
              data-stream="extract"
              .value=${et(M)}
              .min=${0}
              .max=${P}
              .tone=${"extract"}
              .disabled=${f}
              .label=${d.extract}
              .unitLabel=${d.m3h_unit}
              @airflow-preview=${$=>b("extract",$)}
              @airflow-commit=${$=>u("extract",$)}
              @airflow-cancel=${()=>h("extract")}
            ></mv-airflow-slider>
          </div>
        </div>
      </div>

      <div class="mv-custom-foot">
        ${j?p`<span class="mv-custom-guard-hint">${c.custom_use_all_off}</span>`:v}
        <div class="mv-custom-actions">
          <button
            type="button"
            class="mv-btn-secondary"
            ?disabled=${l}
            @click=${y}
          >
            ${d.cancel}
          </button>
          <button
            type="button"
            class="mv-btn-tonal"
            ?disabled=${f||j||R&&ne}
            aria-busy=${l?"true":v}
            @click=${()=>H(k,M)}
          >
            <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
            <span>
              ${x(c.custom_apply,{value:L})}
            </span>
          </button>
        </div>
      </div>
    </div>
  `}function eo(t){let{data:i,confirm:e,house:n,common:o,controlsDisabled:a,airflowTargetCount:s,onConfirmAllOff:r}=t;if(!e.is("all_off"))return v;let l=s<i.configured_unit_count?x(n.confirm_all_off_partial,{count:s,total:i.configured_unit_count}):x(n.confirm_all_off,{count:s});return p`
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
  `}function to(t){let{data:i,confirm:e,house:n,common:o,baseDisabled:a,onToggleIntensive:s}=t;if(!e.is("intensive_partial"))return v;let r=Ce(i);if(r.state!=="partial")return v;let l=_e(i,!0),c=_e(i,!1),d=Math.max(r.onlineCapableCount,r.configuredCapableCount),m=x(n.intensive_partial_title,{active:r.activeCount,total:d});return p`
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
        ${c.length>0?p`
                <button
                  type="button"
                  class="mv-btn-secondary"
                  data-action="intensive-stop-active"
                  ?disabled=${a}
                  @click=${()=>s(!0)}
                >
                  ${x(n.intensive_stop_active,{count:c.length})}
                </button>
              `:v}
        ${l.length>0?p`
                <button
                  type="button"
                  class="mv-btn-tonal"
                  data-action="intensive-start-remaining"
                  ?disabled=${a}
                  @click=${()=>s(!1)}
                >
                  ${x(n.intensive_start_remaining,{count:l.length})}
                </button>
              `:v}
      </div>
    </div>
  `}var no={fl:0,rl:1,nl:2,il:3};function qo(t,i,e){let n=i.reachesTarget?i.partial?e.din_stage_confirm_partial:e.din_stage_confirm_all:i.partial?e.din_stage_confirm_capped_partial:e.din_stage_confirm_capped;return x(n,{count:i.targetCount,total:i.configuredCount,per_unit:i.perUnitM3h,total_flow:i.totalM3h,target:t.formattedAirflow})}function oo(t,i,e,n){let o=t.ventilation_concept,a=zn(t,e,n);if(!o||!a)return null;let s=a.tone,r=a.label,l=a.icon,c=Vn(o,e,i),d=a.muted?"is-muted tone-neutral":s==="neutral"?"tone-neutral":`is-${s}`;return{concept:o,levelTone:s,levelLabel:r,levelIcon:l,coverage:c,levelChipToneCls:d}}function io(t){let{data:i,dinOpen:e,lang:n,house:o,common:a,onOpenDinDialog:s}=t,r=oo(i,n,o,a);return r?p`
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
        ${r.coverage.label!==null?p`<span class="hc-din-summary-cov">${r.coverage.label}</span>`:v}
        <ha-icon
          class="hc-din-trigger-chevron"
          icon="mdi:chevron-right"
          aria-hidden="true"
        ></ha-icon>
      </span>
    </button>
  `:v}function ao(t){let{host:i,data:e,allowRoomNav:n,dinOpen:o,confirm:a,controlsDisabled:s,busy:r,lang:l,house:c,common:d,onCloseDinDialog:m,onCancelDinDialog:f,onDinDialogClosed:C,onSelectDinStage:b,onConfirmDinStage:u}=t,h=oo(e,l,c,d);if(!h)return v;let{concept:y,levelTone:H,levelLabel:S,levelIcon:P,coverage:R,levelChipToneCls:z}=h,T=Wn(y,c,d,l),Z=Nn(y),k=Bn(y,c,d,l),M=jn(y,c,l),j=qn(y,c,l),ne=e.alerts.some(w=>w.code==="din_under_ventilation"),L=Qn(e.units,l),$=Un(y,c,l),O=Yn(y),E=g(y.current_airflow_m3h),fe=E&&T.length>0,N=T.map(w=>Z[no[w.key]]),q=N.length>0?Math.round(N.reduce((w,I)=>w+I,0)/N.length):0,X=x(c.din_stage_progress_aria,{level:S}),se=T.length!==4?`--hc-din-seg-cols:${T.length}`:v,A=$?.tooltip!=null?L.length>0?`${$.tooltip} ${c.din_ach_guide_tooltip}`:$.tooltip:null,ge=L.length>0&&A===null,J=ae(a.pending),B=J!==null?T.find(w=>w.key===J)??null:null,Q=B!==null?mt(e,B.airflowM3h):null;return p`
    <dialog
      class="mv-dialog hc-din-dialog"
      closedby=${r?"none":"any"}
      aria-labelledby=${o?"mv-house-din-dialog-title":v}
      @cancel=${f}
      @close=${C}
    >
      ${o?p`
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
                    aria-label=${d.close}
                    title=${d.close}
                    ?disabled=${r}
                    @click=${m}
                  >
                    <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
                  </button>
                </div>

                <div class="mv-dialog-body hc-din-body">
                  ${j!==null?ne?p`
                            <div class="hc-din-under-vent-note">
                              <ha-icon icon="mdi:clock-alert-outline" aria-hidden="true"></ha-icon>
                              <span>${j}</span>
                            </div>
                          `:he({severity:"warning",icon:"mdi:alert-outline",title:j}):v}

                  ${E?v:p`
                          <div class="hc-din-waiting">
                            <ha-icon icon="mdi:clock-outline" aria-hidden="true"></ha-icon>
                            <span>${c.din_waiting_totals}</span>
                          </div>
                        `}

                  ${k!==null||O!==null||fe?p`
                          <div class="hc-din-progress-block">
                            <div class="hc-din-progress-head">
                              ${k!==null?p`<span class="hc-din-current-flow">${k}</span>`:v}
                              <span class="hc-din-progress-end">
                                <span class="mv-chip is-compact hc-din-level-badge ${z}">
                                  <ha-icon icon=${P} aria-hidden="true"></ha-icon>
                                  <span>${S}</span>
                                </span>
                                ${R.label!==null?p`<span class="hc-din-summary-cov">${R.label}</span>`:v}
                                ${O!==null?p`
                                        <button
                                          type="button"
                                          class="hc-din-details-btn"
                                          title=${d.open_details}
                                          aria-label=${`${c.din_details_btn}${He(l)}${c.din_section_title}`}
                                          @click=${()=>{m(),me(i,O)}}
                                        >
                                          <span>${c.din_details_btn}</span>
                                          <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                                        </button>
                                      `:v}
                              </span>
                            </div>
                            ${fe?p`
                                    <div
                                      class="hc-din-seg-track"
                                      role="progressbar"
                                      aria-label=${X}
                                      aria-valuemin="0"
                                      aria-valuemax="100"
                                      aria-valuenow=${q}
                                      style=${se}
                                    >
                                      ${T.map(w=>{let I=Z[no[w.key]];return p`
                                          <span class="hc-din-seg" data-stage=${w.key}>
                                            <span
                                              class="hc-din-seg-fill tone-${H}"
                                              style=${`inline-size: ${I}%;`}
                                            ></span>
                                          </span>
                                        `})}
                                    </div>
                                  `:v}
                          </div>
                        `:v}

                  ${T.length>0?p`
                          <div
                            class="hc-din-stages"
                            role="group"
                            aria-label=${c.din_stages_group_label}
                            style=${se}
                          >
                            ${T.map(w=>{let I=mt(e,w.airflowM3h),le=qe(w.key),ce=a.is(le)&&I!==null,F=s||I===null,ye=w.isCurrent?`is-current tone-${H}`:w.isReached?`is-reached tone-${H}`:"";return p`
                                <button
                                  type="button"
                                  class="hc-din-stage ${ye} ${ce?"is-confirming":""}"
                                  aria-current=${w.isCurrent?"step":v}
                                  aria-expanded=${ce?"true":"false"}
                                  aria-controls=${ce?"mv-house-din-confirm-bar":v}
                                  data-stage=${w.key}
                                  ?disabled=${F}
                                  @click=${()=>b(w.key)}
                                >
                                  <span class="hc-din-stage-head">
                                    <span class="hc-din-stage-title">
                                      <ha-icon
                                        class="hc-din-stage-icon"
                                        icon=${dt(w.level)}
                                        aria-hidden="true"
                                      ></ha-icon>
                                      <span class="hc-din-stage-code">${w.code}</span>
                                      <span class="hc-din-stage-sep" aria-hidden="true">·</span>
                                      <span class="hc-din-stage-name">${w.label}</span>
                                    </span>
                                    ${w.isCurrent?p`
                                            <ha-icon
                                              class="hc-din-stage-check"
                                              icon="mdi:check-circle"
                                              aria-hidden="true"
                                            ></ha-icon>
                                          `:w.isReached?p`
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

                  ${B!==null&&Q!==null?(()=>{let w=x(c.din_stage_apply_label,{stage:B.label});return p`
                            <div
                              id="mv-house-din-confirm-bar"
                              class="mv-confirm-bar ${Q.reachesTarget?"":"is-warn"} hc-din-confirm-bar"
                              role="region"
                              aria-label=${w}
                              @keydown=${a.handleKeydown}
                            >
                              <div class="hc-din-confirm-copy">
                                <span class="hc-din-confirm-title">${w}</span>
                                <span class="hc-din-confirm-text">
                                  ${qo(B,Q,c)}
                                </span>
                              </div>
                              <div class="mv-confirm-actions">
                                <button
                                  type="button"
                                  class="mv-btn-secondary mv-confirm-cancel"
                                  ?disabled=${r}
                                  @click=${a.cancel}
                                >
                                  ${d.cancel}
                                </button>
                                <button
                                  type="button"
                                  class="mv-btn-tonal hc-din-confirm-apply"
                                  ?disabled=${s||r}
                                  @click=${()=>u(B,Q)}
                                >
                                  <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
                                  <span>
                                    ${x(c.din_stage_confirm_btn,{per_unit:Q.perUnitM3h})}
                                  </span>
                                </button>
                              </div>
                            </div>
                          `})():v}

                  ${L.length>0||$!==null?p`
                          <div class="hc-din-ach-block">
                            <div class="hc-din-ach-head">
                              <span class="hc-din-ach-heading-wrap">
                                <span class="hc-din-ach-heading">${c.din_room_ach_heading}</span>
                                ${ge?p`
                                        <mv-tooltip
                                          .text=${c.din_ach_guide_tooltip}
                                          .label=${c.din_room_ach_heading}
                                        ></mv-tooltip>
                                      `:v}
                              </span>
                              ${$!==null?p`
                                      <span class="hc-din-house-ach">
                                        <span
                                          class="hc-din-house-ach-text"
                                          title=${A??v}
                                        >
                                          ${$.label}
                                        </span>
                                        ${A!==null?p`
                                                <mv-tooltip
                                                  .text=${A}
                                                  .label=${$.label}
                                                ></mv-tooltip>
                                              `:v}
                                      </span>
                                    `:v}
                            </div>
                            ${L.length>0?p`
                                    <div class="hc-din-ach-chips">
                                      ${L.map(w=>{let I=te(w.navigationPath,n),le=I?void 0:w.entityId??void 0,ce=I||!!le,F=Kn(w.band,c),ye=`${w.label}${He(l)}${F}`,be=`hc-din-ach-chip ach-${w.band}`;return G(i,{icon:Gn(w.band),label:p`<span>${w.label}</span><span class="mv-sr-only"> (${F})</span>`,title:ye,compact:!0,extraClass:ce?be:`${be} is-static`,onClick:I?()=>{m(),V(w.navigationPath,{host:i})}:le?()=>{m(),me(i,le)}:void 0})})}
                                    </div>
                                  `:v}
                          </div>
                        `:v}

                  <div class="hc-din-meta">
                    <span class="hc-din-source">${M}</span>
                    ${y.area_outside_standard_range?p`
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
                    ${d.close}
                  </button>
                </div>
              </div>
            `:v}
    </dialog>
  `}var Qe=2,pt="maintenance",ro="settings";function lo(t){let{host:i,data:e,showHeader:n,allowRoomNav:o,error:a,house:s,common:r,onRetryLoad:l}=t,c=te(ro,o);return p`
    <ha-card>
      ${n?nt({icon:e.gateway_connected===!1?"mdi:lan-disconnect":"mdi:home-thermometer-outline",badgeTone:e.gateway_connected===!1?"error":"info",title:s.title,heading:!0}):v}
      <div class="mv-stack">
        ${Be(a,r.retry,l)}
        <div class="mv-house-empty-gateway" role="status">
          <div class="mv-house-empty-head">
            <ha-icon icon="mdi:radio-tower" aria-hidden="true"></ha-icon>
            <h3 class="mv-house-empty-title">${s.empty_gateway_title}</h3>
          </div>
          <p class="mv-house-empty-body">${s.empty_gateway_body}</p>
          ${c?p`
                  <button
                    type="button"
                    class="mv-btn-primary"
                    @click=${()=>V(ro,{host:i})}
                  >
                    <ha-icon icon="mdi:cog-outline" aria-hidden="true"></ha-icon>
                    <span>${s.empty_gateway_open_settings}</span>
                  </button>
                `:v}
        </div>
      </div>
    </ha-card>
  `}function co(t){let{host:i,hass:e,data:n,showHeader:o,allowRoomNav:a,lang:s,house:r,common:l}=t;if(!o)return v;let c=$n(n,r,l),d=Tn(n,r,l,s),m=n.outdoor_air_temperature,f=n.outdoor_temperature_entity_id,C=g(m)?x(l.outdoor_temp_chip,{temp:xt(m,1,s,Ie(e,f))}):null,b=te(pt,a);return nt({icon:n.gateway_connected===!1?"mdi:lan-disconnect":"mdi:home-thermometer-outline",badgeTone:kn(n),title:r.title,heading:!0,trailing:p`
      <span class="mv-house-header-end">
        ${C!==null?G(i,{icon:"mdi:thermometer",label:C,entityId:f}):v}
        ${d!==null?G(i,{icon:"mdi:air-filter",label:d.label,tone:"warn",title:d.tooltip,onClick:te(d.navigationPath,a)?()=>V(d.navigationPath,{host:i}):void 0}):v}
        ${G(i,{icon:c.icon,label:c.label,tone:c.tone,muted:c.tone==="subtle"||c.tone==="muted",onClick:b?()=>V(pt,{host:i}):void 0,entityId:b?void 0:n.gateway_entities.gateway_connectivity})}
      </span>
    `})}function uo(t){let{host:i,data:e,alerts:n,allowRoomNav:o,compactAlerts:a,alertsExpanded:s,house:r,common:l,lang:c,onToggleExpanded:d}=t,m=n.length>0?An(n):[];if(a&&m.length>0&&!s){let u=m[0],h=u.severity==="error"||u.severity==="warning"?u.severity:"info",y=h==="error"?"mdi:alert-circle-outline":h==="warning"?"mdi:alert-outline":"mdi:information-outline",H=x(m.length===1?r.alerts_summary_one:r.alerts_summary_many,{count:m.length,first:u.title});return p`
      <div class="mv-alert-stack" role="status" aria-live="polite">
        <button
          type="button"
          class="mv-alert-row sev-${h} mv-house-alerts-summary"
          aria-expanded="false"
          @click=${()=>d(!0)}
        >
          <ha-icon class="mv-alert-row-icon" icon=${y} aria-hidden="true"></ha-icon>
          <span class="mv-house-alerts-summary-text">${H}</span>
          <ha-icon
            class="mv-house-alerts-summary-chevron"
            icon="mdi:chevron-down"
            aria-hidden="true"
          ></ha-icon>
        </button>
      </div>
    `}let f=s?m:m.slice(0,Qe),C=m.length-f.length,b=m.length>Qe||a&&m.length>0&&s;return p`
    <div
      class="mv-alert-stack ${m.length===0?"is-empty":""}"
      role="status"
      aria-live="polite"
    >
      ${f.map(u=>{let h=`${l.open_details}${He(c)}${u.title}`,y=u.navigation_path??(u.code==="gateway_offline"?pt:null),H=te(y,o)?y:null,S=u.entity_id?.trim()||u.code==="gateway_offline"&&e.gateway_entities.gateway_connectivity?.trim()||"",P=H?p`
              <button
                type="button"
                class="mv-icon-btn mv-house-alert-action"
                aria-label=${h}
                @click=${()=>V(H,{host:i})}
              >
                <ha-icon icon="mdi:chevron-right" aria-hidden="true"></ha-icon>
              </button>
            `:S?p`
                <button
                  type="button"
                  class="mv-icon-btn mv-house-alert-action"
                  aria-label=${h}
                  @click=${()=>me(i,S)}
                >
                  <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                </button>
              `:v;return he({severity:u.severity,title:u.title,detail:u.detail,action:P})})}
      ${b?p`
              <button
                type="button"
                class="mv-btn-secondary mv-house-alerts-toggle"
                aria-expanded=${s?"true":"false"}
                @click=${()=>d(!s)}
              >
                ${s?r.alerts_less:x(r.alerts_more,{count:C})}
              </button>
            `:v}
    </div>
  `}function mo(t){let{data:i,busy:e,house:n,common:o,controlsDisabled:a,baseDisabled:s,onReturnBalanced:r,onReturnSensor:l}=t,c=i.active_cross_ventilation;if(!c.active)return xe({content:v,role:"status",politeness:"polite",extraClass:"mv-house-cv-live"});let d=Y(i),m=Math.min(d,oe),f=Ve(i),C=ve(i),b=f&&C.allUnitsCapable,u=s||C.onlineCapableCount===0,h=`\u2191 ${Math.round(c.supply_flow)} \xB7 \u2193 ${Math.round(c.extract_flow)}\xA0${o.m3h_unit}`,y=p`
    <button
      type="button"
      class=${b?"mv-btn-secondary":"mv-btn-tonal"}
      data-action="return-balanced"
      ?disabled=${a}
      aria-busy=${e?"true":v}
      @click=${()=>r(m)}
    >
      <ha-icon icon="mdi:scale-balance" aria-hidden="true"></ha-icon>
      <span>${x(n.cross_vent_return,{value:m})}</span>
    </button>
  `,H=f?p`
        <button
          type="button"
          class=${b?"mv-btn-tonal":"mv-btn-secondary"}
          data-action="return-sensor"
          ?disabled=${u}
          aria-busy=${e?"true":v}
          @click=${()=>l(m)}
        >
          <ha-icon icon="mdi:fan-auto" aria-hidden="true"></ha-icon>
          <span>${o.sensor_control}</span>
        </button>
      `:v;return xe({role:"status",politeness:"polite",extraClass:"mv-house-cv-live",content:p`
      <div class="mv-cross-banner">
        <div class="mv-cross-banner-info">
          <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
          <div class="mv-cross-banner-text">
            <span class="mv-cross-banner-title">${o.cross_vent_active}</span>
            <span class="mv-cross-banner-flow">${h}</span>
          </div>
        </div>
        <div class="mv-cross-banner-actions">
          ${b?p`${y}${H}`:p`${H}${y}`}
        </div>
      </div>
    `})}function so(t){let i=g(t.flow)?t.flow:null,e=t.pct!==null?ke(t.pct,0,t.lang):null,n=e!==null&&t.maxTotalAirflow>0?x(t.house.capacity_tooltip,{pct:e,max:t.maxTotalAirflow}):null,o=t.sideBreakdown??(e!==null?t.stream==="extract"?`${e} \xB7 ${t.label}`:`${t.label} \xB7 ${e}`:t.label),a=p`
    <span class="mv-flow-icon is-${t.stream}${t.active?"":" is-idle"}" aria-hidden="true">
      <ha-icon icon=${t.icon} aria-hidden="true"></ha-icon>
    </span>
  `,s=p`
    <span class="mv-flow-stack">
      <span class="mv-flow-val-row">
        <span class="mv-flow-num-group">
          ${i!==null?p`
                  <span class="mv-flow-num">${Math.round(i)}</span>
                  <span class="mv-flow-unit">${t.common.m3h_unit}</span>
                `:p`
                  <span class="mv-flow-num is-muted" aria-hidden="true">—</span>
                  <span class="mv-sr-only"
                    >${t.initializing?t.common.initializing:t.common.unavailable}</span
                  >
                `}
        </span>
        ${i!==null&&t.partialCountText!==null?p`<span class="mv-flow-partial">(${t.partialCountText})</span>`:v}
      </span>
      <span class="mv-flow-meta" title=${t.sideBreakdown??n??v}>
        ${o}
      </span>
      ${n!==null?p`<span class="mv-sr-only">${n}</span>`:v}
    </span>
  `,r=t.stream==="extract"?p`${s}${a}`:p`${a}${s}`,l=t.entityId?.trim()||"",c=`mv-flow-cell mv-hf-side is-${t.stream}`;return l?p`
      <button
        type="button"
        class=${c}
        title=${n??v}
        @click=${()=>me(t.host,l)}
      >
        ${r}
      </button>
    `:p`<div class=${c} title=${n??v}>${r}</div>`}function po(t){let{host:i,data:e,svgUid:n,dark:o,animPaused:a,lang:s,house:r,common:l}=t,c=e.gateway_entities,d=je(e),m=Mn(e,r,l),f=Dn(e),C=c.gateway_airflow_delta?.trim()||"",b=e.active_cross_ventilation.active,u=b&&m.known&&m.direction!=="balanced",h=e.gateway_connected!==!1&&e.available_unit_count>0&&(d.complete||d.partial),y=f.maxTotalAirflow>0?f.maxTotalAirflow:Y(e)*Math.max(1,e.configured_unit_count),H=nn({supplyFlow:d.supply,extractFlow:d.extract,supplyMax:y,extractMax:y,active:h}),S=H.supplyRate>0,P=H.extractRate>0,R=S||P,z=it(d.supply,y),T=it(d.extract,y),{supplyWidth:Z,extractWidth:k}=on(d.supply,d.extract,u),M=sn({uid:n,variant:"overview",dark:o,crossVent:b,unbalanced:u,supplyActive:S,extractActive:P,interiorActive:H.interiorRate>0,supplyRatio:z,extractRatio:T,supplyWidth:Z,extractWidth:k,paused:a}),j=b?at(e.units,"supply",e.active_cross_ventilation.supply_units,s):null,ne=b?at(e.units,"extract",e.active_cross_ventilation.extract_units,s):null,L=d.partial?x(r.partial_totals_count,{online:d.reportingCount,total:d.totalCount}):null,$=m.known&&d.supply===0&&d.extract===0&&!b,O=!d.complete&&Me(e),E=Math.max(40,Math.round(y*.45)),fe=tn(d.balance,E),N=m.known?$||m.direction==="balanced"?"":m.direction==="negative"?"is-neg":"is-pos":"is-muted",q=m.known?$?p`
          <span class="mv-sr-only">${r.total_balance}: </span>
          <span>${l.mode_off} · 0\u00a0${l.m3h_unit}</span>
        `:m.direction==="balanced"?p`
            <span class="mv-sr-only">${r.total_balance}: </span>
            <span class="mv-hf-balance-prefix">${l.balanced}</span>
            <span>0\u00a0${l.m3h_unit}</span>
          `:p`
            <span class="mv-sr-only">${r.total_balance}: ${m.directionLabel} </span>
            <span>${m.deltaValue}\u00a0${l.m3h_unit}</span>
          `:p`
        <span class="mv-sr-only">${r.total_balance}: ${l.unavailable}</span>
        <span aria-hidden="true">—</span>
      `,X=["mv-flow-cell","mv-balance-cell","mv-hf-balance-pill",N].filter(Boolean).join(" "),se=C?p`
        <button
          type="button"
          class=${X}
          title=${m.known?m.directionLabel:v}
          @click=${()=>me(i,C)}
        >
          ${q}
        </button>
      `:p`
        <div class=${X} title=${m.known?m.directionLabel:v}>
          ${q}
        </div>
      `,A=d.complete?v:(()=>{let J=O?r.totals_initializing:r.totals_incomplete,B=x(O?r.totals_initializing_tooltip:r.totals_incomplete_tooltip,{units:e.unknown_units.join(", ")}),Q=L?`${J} (${L})`:J;return G(i,{label:Q,tone:O?"":"warn",muted:O,compact:!0,entityId:C||void 0,extraClass:"mv-incomplete-wrap",tooltip:e.unknown_units.length>0?{text:B,label:J}:void 0})})(),ge=["mv-house-kpis",o?"is-dark":"",b?"is-crossvent":""].filter(Boolean).join(" ");return{flowRates:H,template:p`
      <div class=${ge}>
        <div class="mv-hf-canvas">
          <div class="mv-hf-top-row">
            ${so({host:i,stream:"supply",icon:"mdi:home-import-outline",label:l.supply,flow:d.supply,active:S,partialCountText:L,pct:f.supplyPct,maxTotalAirflow:f.maxTotalAirflow,sideBreakdown:j,entityId:c.gateway_supply_air_flow,initializing:O,lang:s,house:r,common:l})}
            ${so({host:i,stream:"extract",icon:"mdi:home-export-outline",label:l.extract,flow:d.extract,active:P,partialCountText:L,pct:f.extractPct,maxTotalAirflow:f.maxTotalAirflow,sideBreakdown:ne,entityId:c.gateway_extract_air_flow,initializing:O,lang:s,house:r,common:l})}
          </div>
          <div class="mv-hf-stage">${M}</div>
        </div>
        ${m.known?ln(fe,R):v}
        ${se}
        ${A}
      </div>
    `}}function ho(t){let{host:i,data:e,lang:n,common:o}=t,a=e.gateway_entities,s=[{powerW:e.heat_recovery_power_w,energyKwh:e.heat_recovery_energy_kwh,icon:"mdi:fire-circle",label:o.heat_recovery,powerEntity:a.gateway_heat_recovery_power,energyEntity:a.gateway_heat_recovery_energy,tone:"ok"},{powerW:e.heat_loss_power_w,energyKwh:e.heat_loss_energy_kwh,icon:"mdi:thermometer-minus",label:o.heat_loss,powerEntity:a.gateway_heat_loss_power,energyEntity:a.gateway_heat_loss_energy,tone:"warn"}],r=[];for(let l of s){let c=g(l.powerW)?l.powerW:null,d=g(l.energyKwh)?l.energyKwh:null;if(c===null&&d===null)continue;let m=[];c!==null&&m.push(`${ue(c,0,n)}\xA0W`),d!==null&&m.push(`${ue(d,1,n)}\xA0kWh`);let f=l.powerEntity?.trim()||void 0,C=l.energyEntity?.trim()||void 0,b=c!==null?f??C:C??f;r.push(G(i,{icon:l.icon,label:`${l.label}: ${m.join(" \xB7 ")}`,entityId:b,tone:l.tone}))}return r.length?p`<div class="mv-thermal-row">${r}</div>`:v}var vo=St`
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
    flex-wrap: wrap;
    gap: 6px;
    max-width: 100%;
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
    opacity: 0.78;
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
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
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
  @container mv-house-card (min-width: 860px) {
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

  /* Adapt DIN stage tiles inside the modal dialog (4x1 on desktop/tablet, 2x2 on mobile). */
  @container hc-din (max-width: 580px) {
    .hc-din-stages {
      grid-template-columns: repeat(2, minmax(0, 1fr));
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
`;function re(t,i,e,n,o={}){let a=Math.max(0,Math.round(n)),s=e<a?i:t;return x(s,{...o,count:e,total:a})}var _o=class extends Wt{constructor(){super({subscribeType:Je.subscribeHouseOverview,fallbackType:Je.houseOverview,initialConfig:{}});this._actionGen=0;this._lastFlowRates={supplyRate:0,extractRate:0,interiorRate:0};this._favoritesEntryId=void 0;this._storageWindow=null;this._boundDinDialog=null;this._unbindDinLightDismiss=null;this._onStorage=e=>{if(this._favoritesEntryId===void 0)return;let n=this._resolveStorage();e.storageArea!==null&&n!==null&&e.storageArea!==n||e.key!==null&&e.key!==ct(this._favoritesEntryId)||this._syncCvFavorites(this._favoritesEntryId)};this._onOutsidePointerDown=()=>{!this._presetMenuOpen&&!this._cvMenuOpen&&!this._customOpen&&!this._confirm.isOpen||(this._presetMenuOpen=!1,this._cvMenuOpen=!1,this._customOpen&&!this._busy&&(this._customOpen=!1,this._customSupplyPreview=null,this._customExtractPreview=null),this._confirm.isOpen&&!this._busy&&this._confirm.close(!1))};this._onActionsKeyDown=e=>{this._confirm.handleKeydown(e)||e.key!=="Escape"||e.defaultPrevented||e.isComposing||e.repeat||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||this._busy||(this._presetMenuOpen?(e.preventDefault(),this._closePresetMenu(!0)):this._cvMenuOpen?(e.preventDefault(),this._closeCvMenu(!0)):this._customOpen&&(e.preventDefault(),this._cancelCustomPanel()))};this._svgUid=an(),this._animVis=new Lt(this),this._flowAnim=new Et(this),this._confirm=new Kt(this,{isBusy:()=>this._busy}),this._escape=new Ot(this),this._outsidePointer=new It(this),this._popoutPosition=new Yt(this),this._alertsExpanded=!1,this._dinOpen=!1,this._presetMenuOpen=!1,this._cvMenuOpen=!1,this._cvFavorites=[],this._customOpen=!1,this._customCoupled=!0,this._customSupply=oe,this._customExtract=oe,this._customSupplyPreview=null,this._customExtractPreview=null,this._busy=!1,this._busyTargetCount=0,this._busyDoneCount=0,this._actionError=null,this._retryBatch=null}static{this._meta=Ct("meltem-house-control-card")}static{this.styles=[kt,Pt,$t,At,Dt,Tt,Rt,Ht,Mt,Jt,Xt,en,vo]}static{this.properties={_alertsExpanded:{state:!0},_dinOpen:{state:!0},_presetMenuOpen:{state:!0},_cvMenuOpen:{state:!0},_cvFavorites:{state:!0},_customOpen:{state:!0},_customCoupled:{state:!0},_customSupply:{state:!0},_customExtract:{state:!0},_customSupplyPreview:{state:!0},_customExtractPreview:{state:!0},_busy:{state:!0},_busyTargetCount:{state:!0},_busyDoneCount:{state:!0},_actionError:{state:!0},_retryBatch:{state:!0}}}_normalizeConfig(e){let n=ze(e.cross_ventilation_path);return{type:ze(e.type),show_header:Ne(e.show_header),room_navigation_enabled:Ne(e.room_navigation_enabled),compact_alerts:Ne(e.compact_alerts),cross_ventilation_path:te(n,!0)?n:void 0,language:ze(e.language)}}_onHassChanged(e,n){n||this._closeDrawers()}connectedCallback(){super.connectedCallback(),this._attachStorageListener(),this._widget.data?.found&&this._syncCvFavorites(this._widget.data.entry_id)}disconnectedCallback(){super.disconnectedCallback(),this._actionGen+=1,this._busy=!1,this._busyTargetCount=0,this._busyDoneCount=0,this._retryBatch=null,this._closeDrawers(),this._detachDinLightDismiss(),this._closeDinDialog(!1),this._escape.stop(),this._outsidePointer.stop(),this._popoutPosition.stop(),this._detachStorageListener()}_detachDinLightDismiss(){this._unbindDinLightDismiss?.(),this._unbindDinLightDismiss=null,this._boundDinDialog=null}_syncDinLightDismiss(e){e!==this._boundDinDialog&&(this._detachDinLightDismiss(),e&&(this._boundDinDialog=e,this._unbindDinLightDismiss=Zt(e,()=>this._closeDinDialog(!0),{canDismiss:()=>!this._busy,manageAttribute:!1})))}updated(){let e=this._widget.data,n=!!(e?.found&&e.configured_unit_count>0),o=this._customOpen||this._presetMenuOpen||this._cvMenuOpen,a=this._confirm.isOpen&&ae(this._confirm.pending)===null,s=o||a&&!this._busy;this._escape.sync(this.isConnected&&n&&o,this._onActionsKeyDown),this._outsidePointer.sync(this.isConnected&&n&&s,this._onOutsidePointerDown,c=>{let d=this._activeOutsideAnchor();return!!(d&&c.includes(d))});let r=n&&(this._customOpen||a||this._presetMenuOpen||this._cvMenuOpen);this._popoutPosition.sync(this.isConnected&&r,()=>[{panel:this.shadowRoot?.querySelector(".mv-house-mode-menu"),anchor:this.shadowRoot?.querySelector(".mv-preset-menu-trigger"),preferredPlacement:"below",topLayer:!0,align:"start",minWidth:236,maxHeight:420},{panel:this.shadowRoot?.querySelector(".mv-house-fav-menu"),anchor:this.shadowRoot?.querySelector(".mv-preset-cv"),preferredPlacement:"below",topLayer:!0,align:"start",minWidth:248,maxHeight:420},{panel:this.shadowRoot?.querySelector(".mv-custom-panel"),preferredPlacement:"below"},{panel:this.shadowRoot?.querySelector(".mv-house-confirm-popout"),preferredPlacement:"below"}]);let l=this.shadowRoot?.querySelector("dialog.hc-din-dialog")??null;this._syncDinLightDismiss(l),l&&(this._dinOpen&&!l.open&&l.isConnected?(l.showModal(),this.shadowRoot?.querySelector(".hc-din-dialog-close")?.focus()):!this._dinOpen&&l.open&&l.close()),this._flowAnim.setPaused(this._animVis.paused),rn(n?this.shadowRoot:null,this._flowAnim,n?this._lastFlowRates:{supplyRate:0,extractRate:0,interiorRate:0})}_onPayload(e){if((!e.found||!(e.configured_unit_count>0)||!e.ventilation_concept)&&this._closeDinDialog(!1),!e.found||!(e.configured_unit_count>0)||e.gateway_connected===!1||De(e)===null)this._closeDrawers();else if(this._confirm.reconcile(n=>{if(n==="intensive_partial")return Ce(e).state==="partial";let o=ae(n);if(o!==null){let a=e.ventilation_concept;if(!a)return!1;let s=o==="fl"?a.moisture_protection_m3h:o==="rl"?a.reduced_m3h:o==="nl"?a.nominal_m3h:a.intensive_m3h;return g(s)&&s>0}return!0}),this._customOpen&&!this._customCoupled&&Se(e)){let n=Y(e),o=this._customSupply>0?W(this._customSupply,n):W(Math.max(this._customSupply,this._customExtract),n);this._customCoupled=!0,this._customSupply=o,this._customExtract=o,this._customSupplyPreview=null,this._customExtractPreview=null}this._visibleAlerts(e).length<=Qe&&(this._alertsExpanded=!1),e.found?this._syncCvFavorites(e.entry_id):(this._favoritesEntryId=void 0,this._cvFavorites=[])}_watchKey(){let e=this._widget.data;if(!e?.found)return"";let n=[...Object.values(e.gateway_entities),e.outdoor_temperature_entity_id,e.ventilation_concept?.entity_id];for(let o of e.units)n.push(o.preset_mode_entity_id,o.operation_mode_entity_id,o.intensive_entity_id,o.air_change_rate_entity_id);for(let o of e.alerts)n.push(o.entity_id);return Bt(this._widget.hass?.states,n)}_hassReactivitySignature(e){let n=this._widget.data;return!e||!n?.found?null:Ie(e,gt(n.outdoor_temperature_entity_id))}_resolveStorage(){try{return this.ownerDocument?.defaultView?.localStorage??globalThis.localStorage??null}catch{return null}}_syncCvFavorites(e){this._favoritesEntryId=e??null;let n=Ln(e,this._resolveStorage());this._cvFavorites=n,n.length===0&&this._cvMenuOpen&&(this._cvMenuOpen=!1)}_attachStorageListener(){let e=this.ownerDocument?.defaultView??(typeof window<"u"?window:null);!e||this._storageWindow===e||(this._detachStorageListener(),e.addEventListener("storage",this._onStorage),this._storageWindow=e)}_detachStorageListener(){let e=this._storageWindow;e&&(this._storageWindow=null,e.removeEventListener("storage",this._onStorage))}_activeOutsideAnchor(){return this._presetMenuOpen?this.shadowRoot?.querySelector('.mv-menu-anchor[data-menu="preset"]')??null:this._cvMenuOpen?this.shadowRoot?.querySelector('.mv-menu-anchor[data-menu="cv"]')??null:this._customOpen?this.shadowRoot?.querySelector('.mv-menu-anchor[data-menu="custom"]')??null:this._confirm.is("all_off")?this.shadowRoot?.querySelector('.mv-confirm-anchor[data-menu="confirm-off"]')??null:this.shadowRoot?.querySelector('.mv-confirm-anchor[data-menu="confirm-intensive"]')??null}_readyHass(e){let n=this._widget.hass;return!n||this._busy||e.gateway_connected===!1?null:n}_closeNonConfirmDrawers(){this._presetMenuOpen=!1,this._cvMenuOpen=!1,this._customOpen=!1,this._customSupplyPreview=null,this._customExtractPreview=null}_closeDrawers(){this._confirm.close(!1),this._closeNonConfirmDrawers()}_shouldRestoreDrawerFocus(){let e=this.shadowRoot?.activeElement??null;return e===null||e.closest(".mv-confirm-bar, .mv-custom-panel")!==null}_cancelCustomPanel(){this._busy||(this._customOpen=!1,this._customSupplyPreview=null,this._customExtractPreview=null,ie(this,".mv-preset-custom"))}_closePresetMenu(e=!1){this._presetMenuOpen=!1,e&&ie(this,".mv-preset-menu-trigger")}_closeCvMenu(e=!1){this._cvMenuOpen=!1,e&&ie(this,".mv-preset-cv")}_dismissActionError(){this._actionError=null,this._retryBatch=null,ie(this,[".mv-preset-menu-trigger",".mv-preset-btn",".mv-card-header button",".mv-house-kpis button",".mv-house-alert-action"])}_onMenuTriggerKeyDown(e,n){if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||e.key!=="ArrowDown"&&e.key!=="ArrowUp")return;e.preventDefault(),(n==="preset"?this._presetMenuOpen:this._cvMenuOpen)||(n==="preset"?this._togglePresetMenu():this._toggleCvMenu());let a=n==="preset"?'.mv-menu-anchor[data-menu="preset"]':'.mv-menu-anchor[data-menu="cv"]',s=e.key==="ArrowUp";this.updateComplete.then(()=>{if(!this.isConnected)return;let r=Array.from(this.shadowRoot?.querySelectorAll(`${a} .mv-menu-item`)??[]).filter(c=>!c.hidden&&!c.disabled);if(r.length===0)return;(s?r[r.length-1]:r[0]).focus()})}_onCustomSliderPreview(e,n){let o=n.detail?.value;g(o)&&((this._customCoupled||e==="supply")&&(this._customSupplyPreview=o),(this._customCoupled||e==="extract")&&(this._customExtractPreview=o))}_onCustomSliderCommit(e,n){let o=n.detail?.value;g(o)&&((this._customCoupled||e==="supply")&&(this._customSupply=o,this._customSupplyPreview=null),(this._customCoupled||e==="extract")&&(this._customExtract=o,this._customExtractPreview=null))}_onCustomSliderCancel(e){(this._customCoupled||e==="supply")&&(this._customSupplyPreview=null),(this._customCoupled||e==="extract")&&(this._customExtractPreview=null)}_toggleCustomCoupled(e){if(this._busy)return;let n=this._widget.data;if(this._customCoupled&&n?.found&&Se(n)){let a=de($e,this._lang());U(a.frost_split_blocked,{host:this,kind:"warning"});return}let o=!this._customCoupled;if(this._customCoupled=o,this._customSupplyPreview=null,this._customExtractPreview=null,o){let a=this._customSupply>0?W(this._customSupply,e):W(Math.max(this._customSupply,this._customExtract),e);this._customSupply=a,this._customExtract=a}}_notifySensorAlreadyActive(e){this._actionError=null,this._retryBatch=null,this._closeDrawers(),U(e.toast_sensor_already_active,{host:this,kind:"info"})}async _runUnitWriteBatch(e,n,o=0){let a=++this._actionGen;this._busy=!0,this._busyTargetCount=e.length,this._busyDoneCount=0,this._actionError=null,this._retryBatch=null,this._closeDrawers();try{let s=await Vt(e,this._lang(),()=>a===this._actionGen&&this.isConnected,r=>{a===this._actionGen&&this.isConnected&&(this._busyDoneCount=r)});if(s.aborted)return;if(!s.ok){let r=s.errorMessage??"";this._actionError=r;let l=e.slice(s.updated.length);this._retryBatch=s.updated.length>0&&l.length>0?{targets:l,buildSuccessToast:n,priorCompleted:o+s.updated.length}:null,U(r,{host:this,kind:"error"}),s.updated.length>0&&!this._widget.isSubscribed&&this._widget.refresh();return}U(n(o+e.length),{host:this,kind:"info"}),this._widget.isSubscribed||this._widget.refresh()}finally{a===this._actionGen&&(this._busy=!1,this._busyTargetCount=0,this._busyDoneCount=0)}}async _retryRemainingBatch(e){let n=this._retryBatch;!n||!this._readyHass(e)||await this._runUnitWriteBatch(n.targets,n.buildSuccessToast,n.priorCompleted)}async _applyHouseAirflow(e,n,o,a,s={}){let r=this._readyHass(e),l=r?De(e):null;if(!r||!l)return!1;let c=Y(e),d=W(n,c),m=W(o,c);if(s.forbidAllZero&&d===0&&m===0)return!1;if(In(e,d,m)){let u=de($e,this._lang());return U(u.frost_split_blocked,{host:this,kind:"warning"}),!1}let f=++this._actionGen,C=this._confirm.isOpen,b=!1;this._busy=!0,this._busyTargetCount=l.targetCount,this._busyDoneCount=0,this._actionError=null,this._retryBatch=null,this._confirm.close(!1),this._presetMenuOpen=!1,this._cvMenuOpen=!1,s.closeCustomOnStart&&this._customOpen&&(this._customOpen=!1,this._customSupplyPreview=null,this._customExtractPreview=null,b=!0);try{if(await pe(r,"meltem_ventilation","set_airflow",{supply_airflow:d,extract_airflow:m},l.target),f!==this._actionGen||!this.isConnected)return!1;s.closeCustomOnSuccess&&this._customOpen&&(this._customOpen=!1,this._customSupplyPreview=null,this._customExtractPreview=null,b=!0);let u=d===m?d:`${d}/${m}`,h=re(a.full,a.partial,l.targetCount,e.configured_unit_count,{value:u});return U(h,{host:this,kind:"info"}),this._widget.isSubscribed||this._widget.refresh(),!0}catch(u){if(f!==this._actionGen||!this.isConnected)return!1;let h=Xe(u,void 0,this._lang());return this._actionError=h,U(h,{host:this,kind:"error"}),!1}finally{f===this._actionGen&&(this._busy=!1,this._busyTargetCount=0,this._busyDoneCount=0,s.restoreFocusSelector&&(C||b)&&this._shouldRestoreDrawerFocus()&&ie(this,s.restoreFocusSelector))}}async _applyCrossVentFavorite(e,n,o,a){let s=this._readyHass(e);if(!s||!o.canInvoke)return;let r=++this._actionGen;this._busy=!0,this._busyTargetCount=o.participantCount,this._busyDoneCount=0,this._actionError=null,this._retryBatch=null,this._closeDrawers();try{if(await pe(s,"meltem_ventilation","set_cross_ventilation",{supply_devices:[...o.supplyDevices],extract_devices:[...o.extractDevices],airflow:n.airflow,balance_airflow:n.balance_airflow}),r!==this._actionGen||!this.isConnected)return;let l=re(a.toast_house_preset_sent,a.toast_house_preset_sent_partial,o.participantCount,e.configured_unit_count,{preset:n.name});U(l,{host:this,kind:"info"}),this._widget.isSubscribed||this._widget.refresh()}catch(l){if(r!==this._actionGen||!this.isConnected)return;let c=Xe(l,void 0,this._lang());this._actionError=c,U(c,{host:this,kind:"error"})}finally{r===this._actionGen&&(this._busy=!1,this._busyTargetCount=0,this._busyDoneCount=0)}}async _applyHousePreset(e,n,o,a){let s=this._readyHass(e);if(!s)return;if(Te(e)===n.id){this._closePresetMenu(!0);return}let r=Ke(e,n.id);if(r.length===0){this._closePresetMenu(!0);return}await this._runUnitWriteBatch(r.map(l=>({unitName:l.unitName,run:()=>pe(s,"select","select_option",{entity_id:l.entityId,option:n.option})})),l=>re(a.toast_house_preset_sent,a.toast_house_preset_sent_partial,l,e.configured_unit_count,{preset:o}))}async _applyHouseSensorMode(e,n){let o=this._readyHass(e);if(!o||ve(e).onlineCapableCount===0)return;let a=xn(e);if(a.length===0){this._notifySensorAlreadyActive(n);return}await this._runUnitWriteBatch(a.map(s=>({unitName:s.unitName,run:()=>pe(o,"select","select_option",{entity_id:s.entityId,option:s.option})})),s=>re(n.toast_sensor_sent,n.toast_sensor_sent_partial,s,e.configured_unit_count))}async _applyHouseProgramMode(e,n,o,a){let s=this._readyHass(e);if(!s||Ge(e,n).onlineCapableCount===0)return;let r=Cn(e,n);if(r.length===0){this._actionError=null,this._retryBatch=null,this._closeDrawers(),U(x(a.toast_house_mode_already_active,{mode:o}),{host:this,kind:"info"});return}await this._runUnitWriteBatch(r.map(l=>({unitName:l.unitName,run:()=>pe(s,"select","select_option",{entity_id:l.entityId,option:n})})),l=>re(a.toast_house_preset_sent,a.toast_house_preset_sent_partial,l,e.configured_unit_count,{preset:o}))}async _returnCrossVentToSensor(e,n,o,a){let s=this._readyHass(e);if(!s||ve(e).onlineCapableCount===0)return;let r=Fe(e.units,n),{sensorTargets:l,plainBalancedTargets:c}=r;if(l.length+c.length===0){this._notifySensorAlreadyActive(a);return}let d=Ut(s,r);await this._runUnitWriteBatch(d,()=>l.length>0&&c.length>0?x(a.toast_sensor_mixed,{sensor_count:l.length,plain_count:c.length,value:n}):l.length>0?re(a.toast_sensor_sent,a.toast_sensor_sent_partial,l.length,e.configured_unit_count):re(o.toast_balanced_restored,o.toast_balanced_restored_partial,c.length,e.configured_unit_count,{value:n}))}async _toggleHouseIntensive(e,n,o){let a=this._readyHass(e),s=a?_e(e,!n):[];!a||s.length===0||await this._runUnitWriteBatch(s.map(r=>({unitName:r.unitName,run:()=>pe(a,"switch",n?"turn_off":"turn_on",{entity_id:r.entityId})})),r=>re(n?o.toast_house_intensive_off:o.toast_house_intensive_on,n?o.toast_house_intensive_off_partial:o.toast_house_intensive_on_partial,r,e.configured_unit_count))}_togglePresetMenu(){if(this._busy)return;let e=!this._presetMenuOpen;this._closeDrawers(),this._presetMenuOpen=e}_toggleCvMenu(){if(this._busy)return;this._widget.data?.found&&this._syncCvFavorites(this._widget.data.entry_id);let e=!this._cvMenuOpen&&this._cvFavorites.length>0;this._closeDrawers(),this._cvMenuOpen=e}_onIntensiveClick(e,n){if(this._busy)return;let o=Ce(e);if(o.state==="partial"){this._closeNonConfirmDrawers(),this._confirm.open("intensive_partial",{open:".mv-confirm-cancel",returnPrimary:".mv-preset-intensive"});return}this._toggleHouseIntensive(e,o.allOnlineActive,n)}_toggleCustomSlider(e){if(this._busy)return;let n=!this._customOpen;if(this._closeDrawers(),n){let o=Rn(e);this._customCoupled=!0,this._customSupply=o,this._customExtract=o}this._customOpen=n}_toggleConfirmAllOff(){this._busy||(this._closeNonConfirmDrawers(),this._confirm.open("all_off",{open:".mv-confirm-cancel",returnPrimary:".mv-preset-off"}))}_openDinDialog(){this._busy||(this._closeDrawers(),this._dinOpen=!0)}_closeDinDialog(e=!1){let n=this.shadowRoot?.querySelector("dialog.hc-din-dialog");n?.open&&n.close(),this._dinOpen=!1,ae(this._confirm.pending)!==null&&this._confirm.close(!1),e&&ie(this,".hc-din-trigger")}_onDinDialogCancel(e){if(this._busy){e.preventDefault();return}ae(this._confirm.pending)!==null&&(e.preventDefault(),this._confirm.close(!0))}_onDinDialogClose(){let e=this.shadowRoot?.querySelector("dialog.hc-din-dialog");e&&(e.returnValue="");let n=this._dinOpen;this._dinOpen=!1,ae(this._confirm.pending)!==null&&this._confirm.close(!1),n&&ie(this,".hc-din-trigger")}_toggleConfirmDinStage(e){this._busy||(this._closeNonConfirmDrawers(),this._confirm.open(qe(e),{open:".mv-confirm-cancel",returnPrimary:`.hc-din-stage[data-stage="${e}"]`}))}_applyDinStage(e,n,o,a){let s=x(a.din_stage_toast,{stage:n.label}),r=x(a.din_stage_toast_partial,{stage:n.label});this._closeDinDialog(!1),this._applyHouseAirflow(e,o.perUnitM3h,o.perUnitM3h,{full:s,partial:r},{closeCustomOnStart:!0,restoreFocusSelector:".hc-din-trigger"})}_visibleAlerts(e){return this._config.show_header!==!1&&e.gateway_connected===!1?e.alerts.filter(n=>n.code!=="gateway_offline"):e.alerts}render(){let e=this._lang(),n=de(Ft,e),o=de(cn,e),a=this._widget.data,s=qt({loading:!a,hasData:!!a?.found,error:this._widget.error,errorFirst:!0,lang:e,skeletonHeights:[20,54,34],onRetry:this._widget.retry,emptyMessage:a&&!a.found?n.no_units:null,emptyIcon:"mdi:air-filter"});if(s)return s;let r=a,l=this._config.show_header!==!1,c=this._config.room_navigation_enabled===!0;if(r.configured_unit_count===0)return lo({host:this,data:r,showHeader:l,allowRoomNav:c,error:this._widget.error,house:o,common:n,onRetryLoad:this._widget.retry});let d=Hn(r),m=De(r),f=this._busy||!this._widget.hass||r.gateway_connected===!1||r.available_unit_count===0,C=this._busy||!this._widget.hass||m===null,b=po({host:this,data:r,svgUid:this._svgUid,dark:Gt(this,this._widget.hass),animPaused:this._animVis.paused,lang:e,house:o,common:n});return this._lastFlowRates=b.flowRates,p`
      <ha-card class="tone-${d}">
        ${co({host:this,hass:this._widget.hass,data:r,showHeader:l,allowRoomNav:c,lang:e,house:o,common:n})}

        <div class="mv-stack">
          ${Be(this._widget.error,n.retry,this._widget.retry)}
          ${uo({host:this,data:r,alerts:this._visibleAlerts(r),allowRoomNav:c,compactAlerts:this._config.compact_alerts===!0,alertsExpanded:this._alertsExpanded,house:o,common:n,lang:e,onToggleExpanded:u=>{this._alertsExpanded=u}})}
          ${mo({data:r,busy:this._busy,house:o,common:n,controlsDisabled:C,baseDisabled:f,onReturnBalanced:u=>{this._applyHouseAirflow(r,u,u,{full:o.toast_balanced_restored,partial:o.toast_balanced_restored_partial},{closeCustomOnStart:!0})},onReturnSensor:u=>{this._returnCrossVentToSensor(r,u,o,n)}})}

          <div class="mv-house-body" @keydown=${this._onActionsKeyDown}>
            <div class="mv-house-main">
              ${b.template}
              <div class="mv-house-side">
                ${Xn({host:this,data:r,cvPath:this._config.cross_ventilation_path,cvFavorites:this._cvFavorites,busy:this._busy,busyTargetCount:this._busyTargetCount,busyDoneCount:this._busyDoneCount,animPaused:this._animVis.paused,presetMenuOpen:this._presetMenuOpen,cvMenuOpen:this._cvMenuOpen,customOpen:this._customOpen,customPanel:Jn({data:r,customOpen:this._customOpen,customCoupled:this._customCoupled,customSupply:this._customSupply,customExtract:this._customExtract,customSupplyPreview:this._customSupplyPreview,customExtractPreview:this._customExtractPreview,busy:this._busy,house:o,common:n,lang:e,controlsDisabled:C,onToggleCustomCoupled:u=>this._toggleCustomCoupled(u),onCustomPreview:(u,h)=>this._onCustomSliderPreview(u,h),onCustomCommit:(u,h)=>this._onCustomSliderCommit(u,h),onCustomCancel:u=>this._onCustomSliderCancel(u),onCancelCustomPanel:()=>this._cancelCustomPanel(),onApplyCustom:(u,h)=>{this._applyHouseAirflow(r,u,h,{full:o.toast_house_sent,partial:o.toast_house_sent_partial},{closeCustomOnSuccess:!0,forbidAllZero:!0,restoreFocusSelector:".mv-preset-custom"})}}),allOffConfirmPanel:eo({data:r,confirm:this._confirm,house:o,common:n,controlsDisabled:C,airflowTargetCount:m?.targetCount??r.available_unit_count,onConfirmAllOff:()=>{this._applyHouseAirflow(r,0,0,{full:o.toast_house_off,partial:o.toast_house_off_partial},{closeCustomOnStart:!0,restoreFocusSelector:".mv-preset-off"})}}),intensiveConfirmPanel:to({data:r,confirm:this._confirm,house:o,common:n,baseDisabled:f,onToggleIntensive:u=>{this._toggleHouseIntensive(r,u,o)}}),confirm:this._confirm,house:o,common:n,controlsDisabled:C,baseDisabled:f,onTogglePresetMenu:()=>this._togglePresetMenu(),onClosePresetMenu:u=>this._closePresetMenu(u),onToggleCvMenu:()=>this._toggleCvMenu(),onCloseCvMenu:u=>this._closeCvMenu(u),onMenuTriggerKeyDown:(u,h)=>this._onMenuTriggerKeyDown(u,h),onApplyPreset:(u,h)=>{this._applyHousePreset(r,u,h,o)},onApplySensorMode:()=>{this._applyHouseSensorMode(r,n)},onApplyProgramMode:(u,h)=>{this._applyHouseProgramMode(r,u,h,o)},onIntensiveClick:()=>this._onIntensiveClick(r,o),onApplyCvFavorite:(u,h)=>{this._applyCrossVentFavorite(r,u,h,o)},onToggleCustomSlider:()=>this._toggleCustomSlider(r),onToggleConfirmAllOff:()=>this._toggleConfirmAllOff()})}
                ${io({data:r,dinOpen:this._dinOpen,lang:e,house:o,common:n,onOpenDinDialog:()=>this._openDinDialog()})}
              </div>
            </div>

            ${Zn({actionError:this._actionError,hasRetryBatch:!!this._retryBatch,house:o,common:n,baseDisabled:f,onRetryRemaining:()=>{this._retryRemainingBatch(r)},onDismiss:()=>this._dismissActionError()})}
          </div>

          ${ho({host:this,data:r,lang:e,common:n})}
        </div>

        ${ao({host:this,data:r,allowRoomNav:c,dinOpen:this._dinOpen,confirm:this._confirm,controlsDisabled:C,busy:this._busy,lang:e,house:o,common:n,onCloseDinDialog:()=>this._closeDinDialog(!0),onCancelDinDialog:u=>this._onDinDialogCancel(u),onDinDialogClosed:()=>this._onDinDialogClose(),onSelectDinStage:u=>this._toggleConfirmDinStage(u),onConfirmDinStage:(u,h)=>this._applyDinStage(r,u,h,o)})}
      </ha-card>
    `}};export{_o as MeltemHouseControlCard};
