// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as ft}from"./chunk-CZTYA6JW.js";import{a as pt}from"./chunk-KEK3GS4B.js";import{c as Ze,f as ot,g as we,h as xe,j as ne,k as _e,l as dt}from"./chunk-TBT4MAD4.js";import{$ as tt,Aa as R,B as je,C as Ye,D as qe,F as Xe,H as B,K as W,P as Je,S as Qe,V as et,aa as b,b as ze,ba as st,c as u,ca as le,ea as V,f as d,fa as de,ga as ue,ha as ce,ia as nt,ka as rt,la as at,ma as it,oa as lt,pa as K,r as Oe,ra as he,t as Ne,ua as pe,va as ut,w as Fe,wa as ct,x as Be,xa as _t,y as We,ya as ht,z as Ve,za as fe}from"./chunk-NQ2CIAPB.js";import{d as Ae}from"./chunk-AVGWQHU4.js";import{a as v,c as k,d as te,e as Y,j as Pe,l as _,m as De,n as be,t as Me,w as oe,z as se}from"./chunk-PJFY7XH3.js";var E={en:{title:"System & Modbus health",status_healthy:"All systems healthy",status_attention:"Attention needed",status_waiting:"Waiting for data",overall_initializing:"Initializing\u2026",gateway_heading:"Gateway & Modbus link",conn_connected:"Connected",conn_disconnected:"Disconnected",conn_unknown:"Waiting\u2026",transport_serial:"USB serial",transport_rtu_over_tcp:"RTU over TCP",transport_modbus_tcp:"Modbus TCP",kpi_units:"Units online",kpi_units_reported:"{reported} reported",kpi_response_time:"Response time",kpi_success_rate:"Success (5 min)",kpi_last_answer:"Last answer",chip_rf_load:"RF load: {value}",chip_rf_messages:"{count} RF messages/h",chip_uptime:"Uptime: {days} d",chip_backoff:"Retry delay: {seconds} s",chip_timeouts:"Timeouts: {count}",last_job_error:"Last polling error: {error}",err_serial_open:"Meltem gateway serial port cannot be opened. Check the USB cable and gateway power.",err_tcp_connect:"Cannot connect to the Meltem gateway over the network. Check the host, port, and network reachability.",err_gateway_timeout:"The Meltem gateway is not responding. Check the link and gateway power.",err_unit_timeout:"One or more ventilation units are not responding. Check unit power and RF reception.",err_unit_timeout_single:"This unit is not responding. Check its power supply and RF link.",err_read_quarantined:"Reads are temporarily paused after repeated errors.",err_modbus_error:"Modbus communication error during the last poll.",technical_details_show:"Technical details",technical_details_hide:"Hide technical details",units_heading:"Unit communication & read health",unit_status_ok:"Healthy",unit_status_offline:"Offline",unit_initializing:"Initializing\u2026",unit_fault_badge:"Fault",unit_rf_rssi:"{rssi} dBm",unit_rf_age:"RF {age}",fault_error_status:"Unit error",fault_rf_comm:"RF communication error",unit_chip_data_fresh:"Data fresh",unit_chip_data_stale:"Data stale",unit_chip_data_health:"Data health",unit_chip_updated:"Updated {age}",read_groups_label:"Read groups",read_groups_summary_ok:"{fresh}/{total} fresh",read_groups_summary_issues:"{issues} issues \xB7 {fresh}/{total} fresh",read_groups_summary_issues_one:"1 issue \xB7 {fresh}/{total} fresh",read_groups_show_all:"Show all {count} groups",read_groups_hide_healthy:"Hide healthy groups",read_groups_all_stale:"All {total} read groups stale",read_groups_all_stale_one:"1 read group stale",read_groups_all_stale_gateway:"All {total} read groups stale (gateway disconnected)",read_groups_all_stale_gateway_one:"1 read group stale (gateway disconnected)",read_groups_gateway_offline_stale_one:"Gateway offline \xB7 1 stale",read_groups_gateway_offline_stale:"Gateway offline \xB7 {stale} stale",read_groups_gateway_offline_fresh:"Gateway offline \xB7 {fresh}/{total} fresh",read_groups_unit_offline_stale_one:"Unit offline \xB7 1 stale",read_groups_unit_offline_stale:"Unit offline \xB7 {stale} stale",read_groups_unit_offline_fresh:"Unit offline \xB7 {fresh}/{total} fresh",read_groups_initializing:"Initializing \xB7 {waiting} waiting",read_groups_initializing_one:"Initializing \xB7 1 waiting",read_groups_show_details:"Show details ({count})",read_groups_hide_details:"Hide details",group_flow_control:"Mode & targets",group_status:"Unit status",group_temperature:"Temperatures",group_air_quality:"Air quality",group_filter:"Filter",group_hours:"Operating hours",group_fan_hours:"Fan motor hours",group_control_settings:"Control settings",group_rf_last_seen:"RF last seen",group_rf_signal:"RF signal",group_fresh:"Fresh",group_retrying:"Retrying",group_unsupported:"Unsupported",group_failures:"{count} failed",writes_label:"Recent commands",write_control_setting:"Setting ({key})",write_external_input:"External input ({key})",write_device_setting:"Device setting ({key})",write_setting_humidity_starting_point:"Humidity starting point",write_setting_humidity_min_level:"Humidity minimum level",write_setting_humidity_max_level:"Humidity maximum level",write_setting_co2_starting_point:"CO\u2082 starting point",write_setting_co2_min_level:"CO\u2082 minimum level",write_setting_co2_max_level:"CO\u2082 maximum level",write_status_superseded:"Replaced",last_room_error:"Last read error: {error}",open_room:"Open room",open_device:"Device page",cumulative_title:"Cumulative diagnostics",cumulative_since:"Period since {date}",cumulative_attempts:"Modbus attempts",cumulative_failures:"Modbus failures",cumulative_recycles:"Link recycles",cumulative_read_failures:"Failed read groups",cumulative_write_issues:"Command issues",cumulative_no_counters_hint:"No cumulative counter sensors are enabled yet. Enable individual counter entities on the gateway device page.",reset_counters_btn:"Reset counters",reset_confirm_prompt:"Reset all persisted communication counters and start a new period?",reset_confirm_btn:"Reset now",reset_toast:"Cumulative diagnostic counters reset",link_repairs:"Repairs",link_gateway:"Gateway & diagnostics",link_device_config:"Device settings & schedules",link_report_problem:"Report a problem",selftest_title:"Unit self-test",selftest_hint:"Steps through 20, 50, and 80 m\xB3/h sequentially, checks measured airflow against tolerance, and restores the previous state automatically.",selftest_target_label:"Test scope",selftest_target_all:"All units sequentially",selftest_start_btn:"Start self-test",selftest_starting:"Starting\u2026",selftest_cancel_btn:"Cancel",selftest_cancelling:"Cancelling\u2026",selftest_toast_started:"Unit self-test started",selftest_toast_cancelled:"Cancelling self-test \u2014 restoring unit\u2026",selftest_status_running:"Running",selftest_status_cancelled:"Cancelled",selftest_status_failed:"Failed",selftest_progress_unit:"Testing {unit} ({done}/{total})",selftest_progress_step:"Testing {unit} \u2014 {step} ({target} m\xB3/h), unit {done}/{total}",selftest_verdict_pass:"Pass",selftest_verdict_warn:"Warning",selftest_verdict_fail:"Failed",selftest_verdict_skipped:"Skipped",selftest_verdict_aborted:"Aborted",selftest_restored:"Restored",selftest_restore_failed:"Restore failed",selftest_restore_error:"Restore error: {error}",selftest_col_step:"Step",selftest_col_target:"Target",selftest_col_supply:"Supply",selftest_col_extract:"Extract",selftest_col_result:"Result",selftest_table_caption:"Self-test step results for {unit}",selftest_last_run:"Last run: {date}",selftest_issue_hint:"This self-test summary is included automatically when you click \u201CReport a problem\u201D below.",selftest_offline_hint:"Connect the Meltem gateway to run a unit self-test.",selftest_initializing_hint:"Initial startup warmup is still running \u2014 wait briefly before starting the self-test for reliable results.",selftest_reason_unit_unavailable:"Unit unavailable",selftest_reason_frost_protection_active:"Frost protection active",selftest_reason_unit_fault_active:"Active unit fault",selftest_reason_intensive_active:"Intensive ventilation active",selftest_reason_state_unknown:"Current operating state unknown",selftest_reason_cancelled:"Cancelled by user",selftest_reason_write_failed:"Command write failed",selftest_reason_read_failed:"Airflow readback failed",selftest_reason_missing_measurement:"No airflow measurement",selftest_reason_tolerance_warning:"Outside normal tolerance",selftest_reason_tolerance_exceeded:"Airflow did not follow target",ago_just_now:"just now",ago_seconds:"{value} s ago",ago_minutes:"{value} min ago",ago_hours:"{value} h ago",ago_days:"{value} d ago",age_seconds:"{value} s",age_minutes:"{value} min",age_hours:"{value} h",age_days:"{value} d",status_stale:"Stale",device_fault:"Device fault",value_error:"Value error",write_issue_badge:"Write issue",empty_units_title:"No ventilation units paired yet",empty_units_settings_hint:"Your Meltem gateway is connected and ready. Pair your first unit under Settings \u2192 Advanced & gateway.",open_gateway_settings_btn:"Open gateway settings"},de:{title:"System- & Modbus-Status",status_healthy:"Alles in Ordnung",status_attention:"Pr\xFCfung erforderlich",status_waiting:"Warten auf Daten",overall_initializing:"Initialisiert\u2026",gateway_heading:"Gateway & Modbus-Verbindung",conn_connected:"Verbunden",conn_disconnected:"Getrennt",conn_unknown:"Wartet\u2026",transport_serial:"USB-seriell",transport_rtu_over_tcp:"RTU \xFCber TCP",transport_modbus_tcp:"Modbus TCP",kpi_units:"Ger\xE4te online",kpi_units_reported:"{reported} gemeldet",kpi_response_time:"Antwortzeit",kpi_success_rate:"Erfolg (5\xA0Min.)",kpi_last_answer:"Letzte Antwort",chip_rf_load:"Funklast: {value}",chip_rf_messages:"{count} Funknachrichten/h",chip_uptime:"Betriebszeit: {days}\xA0T.",chip_backoff:"Wartezeit: {seconds}\xA0s",chip_timeouts:"Timeouts: {count}",last_job_error:"Letzter Abfragefehler: {error}",err_serial_open:"Serielle Schnittstelle des Meltem-Gateways nicht erreichbar. USB-Verbindung und Stromversorgung pr\xFCfen.",err_tcp_connect:"Netzwerkverbindung zum Meltem-Gateway fehlgeschlagen. IP-Adresse, Port und Erreichbarkeit pr\xFCfen.",err_gateway_timeout:"Das Meltem-Gateway antwortet derzeit nicht. Verbindung und Stromversorgung pr\xFCfen.",err_unit_timeout:"Mindestens ein L\xFCftungsger\xE4t antwortet derzeit nicht. Stromversorgung und Funkverbindung pr\xFCfen.",err_unit_timeout_single:"Das Ger\xE4t antwortet derzeit nicht. Stromversorgung und Funkverbindung pr\xFCfen.",err_read_quarantined:"Abfragen sind nach wiederholten Fehlern kurzzeitig pausiert.",err_modbus_error:"Modbus-Kommunikationsfehler bei der letzten Abfrage.",technical_details_show:"Technische Details",technical_details_hide:"Technische Details ausblenden",units_heading:"Ger\xE4testatus & Lesegruppen",unit_status_ok:"OK",unit_status_offline:"Offline",unit_initializing:"Initialisiert\u2026",unit_fault_badge:"St\xF6rung",unit_rf_rssi:"{rssi}\xA0dBm",unit_rf_age:"Funk {age}",fault_error_status:"Ger\xE4tefehler",fault_rf_comm:"Funkfehler",unit_chip_data_fresh:"Daten aktuell",unit_chip_data_stale:"Daten veraltet",unit_chip_data_health:"Datenstatus",unit_chip_updated:"Aktualisiert {age}",read_groups_label:"Lesegruppen",read_groups_summary_ok:"{fresh}/{total} aktuell",read_groups_summary_issues:"{issues} Probleme \xB7 {fresh}/{total} aktuell",read_groups_summary_issues_one:"1 Problem \xB7 {fresh}/{total} aktuell",read_groups_show_all:"Alle {count} Gruppen anzeigen",read_groups_hide_healthy:"Aktuelle Gruppen ausblenden",read_groups_all_stale:"Alle {total} Lesegruppen veraltet",read_groups_all_stale_one:"1 Lesegruppe veraltet",read_groups_all_stale_gateway:"Alle {total} Lesegruppen veraltet (Gateway getrennt)",read_groups_all_stale_gateway_one:"1 Lesegruppe veraltet (Gateway getrennt)",read_groups_gateway_offline_stale_one:"Gateway getrennt \xB7 1 veraltet",read_groups_gateway_offline_stale:"Gateway getrennt \xB7 {stale} veraltet",read_groups_gateway_offline_fresh:"Gateway getrennt \xB7 {fresh}/{total} aktuell",read_groups_unit_offline_stale_one:"Ger\xE4t offline \xB7 1 veraltet",read_groups_unit_offline_stale:"Ger\xE4t offline \xB7 {stale} veraltet",read_groups_unit_offline_fresh:"Ger\xE4t offline \xB7 {fresh}/{total} aktuell",read_groups_initializing:"Initialisiert \xB7 {waiting} wartend",read_groups_initializing_one:"Initialisiert \xB7 1 wartend",read_groups_show_details:"Details anzeigen ({count})",read_groups_hide_details:"Details ausblenden",group_flow_control:"Modus & Sollwerte",group_status:"Ger\xE4testatus",group_temperature:"Temperaturen",group_air_quality:"Luftqualit\xE4t",group_filter:"Filter",group_hours:"Betriebsstunden",group_fan_hours:"L\xFCfterstunden",group_control_settings:"Regelkurven",group_rf_last_seen:"Letzter Funkkontakt",group_rf_signal:"Funksignal",group_fresh:"Aktuell",group_retrying:"Neuer Versuch",group_unsupported:"Nicht unterst\xFCtzt",group_failures:"{count} Fehler",writes_label:"Letzte Befehle",write_control_setting:"Einstellung ({key})",write_external_input:"Steuereingang ({key})",write_device_setting:"Ger\xE4teeinstellung ({key})",write_setting_humidity_starting_point:"Feuchte-Startpunkt",write_setting_humidity_min_level:"Feuchte-Minimalstufe",write_setting_humidity_max_level:"Feuchte-Maximalstufe",write_setting_co2_starting_point:"CO\u2082-Startpunkt",write_setting_co2_min_level:"CO\u2082-Minimalstufe",write_setting_co2_max_level:"CO\u2082-Maximalstufe",write_status_superseded:"Ersetzt",last_room_error:"Letzter Lesefehler: {error}",open_room:"Raum \xF6ffnen",open_device:"Ger\xE4teseite",cumulative_title:"Kumulative Diagnosez\xE4hler",cumulative_since:"Zeitraum seit {date}",cumulative_attempts:"Modbus-Versuche",cumulative_failures:"Modbus-Fehler",cumulative_recycles:"Neuverbindungen",cumulative_read_failures:"Lesegruppen-Fehler",cumulative_write_issues:"Befehlsprobleme",cumulative_no_counters_hint:"Es sind noch keine kumulativen Z\xE4hlersensoren aktiviert. Einzelne Z\xE4hler-Entit\xE4ten auf der Gateway-Ger\xE4teseite aktivieren.",reset_counters_btn:"Z\xE4hler zur\xFCcksetzen",reset_confirm_prompt:"Alle gespeicherten Kommunikationsz\xE4hler zur\xFCcksetzen und neuen Zeitraum starten?",reset_confirm_btn:"Jetzt zur\xFCcksetzen",reset_toast:"Kumulative Diagnosez\xE4hler zur\xFCckgesetzt",link_repairs:"Reparaturen",link_gateway:"Gateway & Diagnose",link_device_config:"Ger\xE4teeinstellungen & Zeitprogramme",link_report_problem:"Problem melden",selftest_title:"Ger\xE4te-Selbsttest",selftest_hint:"F\xE4hrt nacheinander 20, 50 und 80\xA0m\xB3/h an, pr\xFCft den gemessenen Luftstrom gegen die Toleranz und stellt danach automatisch den vorherigen Zustand wieder her.",selftest_target_label:"Testumfang",selftest_target_all:"Alle Ger\xE4te nacheinander",selftest_start_btn:"Selbsttest starten",selftest_starting:"Wird gestartet\u2026",selftest_cancel_btn:"Abbrechen",selftest_cancelling:"Wird abgebrochen\u2026",selftest_toast_started:"Ger\xE4te-Selbsttest gestartet",selftest_toast_cancelled:"Selbsttest wird abgebrochen \u2013 Zustand wird wiederhergestellt\u2026",selftest_status_running:"L\xE4uft",selftest_status_cancelled:"Abgebrochen",selftest_status_failed:"Fehlgeschlagen",selftest_progress_unit:"{unit} wird gepr\xFCft ({done}/{total})",selftest_progress_step:"{unit} wird gepr\xFCft \u2013 {step} ({target}\xA0m\xB3/h), Ger\xE4t {done}/{total}",selftest_verdict_pass:"OK",selftest_verdict_warn:"Warnung",selftest_verdict_fail:"Fehler",selftest_verdict_skipped:"\xDCbersprungen",selftest_verdict_aborted:"Abgebrochen",selftest_restored:"Wiederhergestellt",selftest_restore_failed:"Wiederherstellung fehlgeschlagen",selftest_restore_error:"Fehler bei Wiederherstellung: {error}",selftest_col_step:"Stufe",selftest_col_target:"Soll",selftest_col_supply:"Zuluft",selftest_col_extract:"Abluft",selftest_col_result:"Ergebnis",selftest_table_caption:"Selbsttest-Schritte f\xFCr {unit}",selftest_last_run:"Letzter Test: {date}",selftest_issue_hint:"Dieser Selbsttest-Bericht wird beim Klick auf \u201EProblem melden\u201C unten automatisch angeh\xE4ngt.",selftest_offline_hint:"F\xFCr einen Ger\xE4te-Selbsttest muss das Meltem-Gateway verbunden sein.",selftest_initializing_hint:"Erst-Initialisierung l\xE4uft noch \u2013 f\xFCr zuverl\xE4ssige Ergebnisse kurz warten, bevor der Selbsttest gestartet wird.",selftest_reason_unit_unavailable:"Ger\xE4t nicht erreichbar",selftest_reason_frost_protection_active:"Frostschutz aktiv",selftest_reason_unit_fault_active:"Aktive Ger\xE4test\xF6rung",selftest_reason_intensive_active:"Intensivl\xFCftung aktiv",selftest_reason_state_unknown:"Aktueller Betriebszustand unbekannt",selftest_reason_cancelled:"Vom Benutzer abgebrochen",selftest_reason_write_failed:"Schreibbefehl fehlgeschlagen",selftest_reason_read_failed:"Luftstrom-R\xFCcklesung fehlgeschlagen",selftest_reason_missing_measurement:"Kein Luftstrom-Messwert",selftest_reason_tolerance_warning:"Au\xDFerhalb der Normaltoleranz",selftest_reason_tolerance_exceeded:"Luftstrom folgte dem Sollwert nicht",ago_just_now:"gerade eben",ago_seconds:"vor {value}\xA0s",ago_minutes:"vor {value}\xA0Min.",ago_hours:"vor {value}\xA0Std.",ago_days:"vor {value}\xA0T.",age_seconds:"{value}\xA0s",age_minutes:"{value}\xA0Min.",age_hours:"{value}\xA0Std.",age_days:"{value}\xA0T.",status_stale:"Veraltet",device_fault:"Ger\xE4test\xF6rung",value_error:"Messwertfehler",write_issue_badge:"Schreibfehler",empty_units_title:"Noch keine L\xFCftungsger\xE4te gekoppelt",empty_units_settings_hint:"Das Meltem-Gateway ist verbunden und bereit. Erstes Ger\xE4t unter Einstellungen \u2192 Erweitert & Gateway koppeln.",open_gateway_settings_btn:"Gateway-Einstellungen \xF6ffnen"}};var ss=98,ns=90,rs=5,mt=60,gt=3600,yt=86400,as=864e13,vt="control_setting:",bt="external_input:",wt="device_setting:",is={dateStyle:"medium",timeStyle:"short"},os=/\p{Cc}/u,xt=3,ls={low:0,medium:1,high:2},ds={low:20,medium:50,high:80},us={low:"preset_low",medium:"preset_medium",high:"preset_high"},cs={pass:"ok",warn:"warn",fail:"error",aborted:"warn",skipped:"muted"},_s={pass:"selftest_verdict_pass",warn:"selftest_verdict_warn",fail:"selftest_verdict_fail",aborted:"selftest_verdict_aborted",skipped:"selftest_verdict_skipped"},hs={unit_unavailable:"selftest_reason_unit_unavailable",frost_protection_active:"selftest_reason_frost_protection_active",unit_fault_active:"selftest_reason_unit_fault_active",intensive_active:"selftest_reason_intensive_active",state_unknown:"selftest_reason_state_unknown",cancelled:"selftest_reason_cancelled",write_failed:"selftest_reason_write_failed",read_failed:"selftest_reason_read_failed",missing_measurement:"selftest_reason_missing_measurement",tolerance_warning:"selftest_reason_tolerance_warning",tolerance_exceeded:"selftest_reason_tolerance_exceeded"},ps=new Set(["rf_last_seen","rf_signal","device_fault","value_error","fan_hours"]),q={stale:{state:"stale",tone:"warn",isIssue:!0,isWarnRow:!0},retrying:{state:"retrying",tone:"warn",isIssue:!0,isWarnRow:!0},unsupported:{state:"unsupported",tone:"muted",isIssue:!1,isWarnRow:!1},waiting:{state:"waiting",tone:"muted",isIssue:!1,isWarnRow:!1},fresh:{state:"fresh",tone:"ok",isIssue:!1,isWarnRow:!1}},fs={seconds:"ago_seconds",minutes:"ago_minutes",hours:"ago_hours",days:"ago_days"},ms={seconds:"age_seconds",minutes:"age_minutes",hours:"age_hours",days:"age_days"},gs={flow_control:"group_flow_control",status:"group_status",temperature:"group_temperature",air_quality:"group_air_quality",filter:"group_filter",hours:"group_hours",fan_hours:"group_fan_hours",control_settings:"group_control_settings",rf_last_seen:"group_rf_last_seen",rf_signal:"group_rf_signal",device_fault:"device_fault",value_error:"value_error"},ys={flow:"airflow",intensive:"intensive"},vs={airflow_levels:"airflow",operation_mode:"operation_mode",preset_mode:"quick_mode",intensive:"intensive",time_program:"time_program"},bs={humidity_starting_point:"write_setting_humidity_starting_point",humidity_min_level:"write_setting_humidity_min_level",humidity_max_level:"write_setting_humidity_max_level",co2_starting_point:"write_setting_co2_starting_point",co2_min_level:"write_setting_co2_min_level",co2_max_level:"write_setting_co2_max_level"},ws={external_input_level:"field_external_input_level",external_input_on_delay:"field_external_input_on_delay",external_input_run_on:"field_external_input_run_on"};function re(e){return v(e)&&e>0}function A(e){return typeof e=="string"&&e.trim().length>0}function U(e,t){return Object.hasOwn(e,t)?e[t]:void 0}function xs(e){return Number.isFinite(e)&&Math.abs(e)<=as}function kt(e){if(typeof e!="string")return null;let t=Date.parse(e);return Number.isFinite(t)?t:null}function Rt(e,t,s){return e<mt?b(E,t,s.seconds,{value:_(e,t)}):e<gt?b(E,t,s.minutes,{value:_(Math.floor(e/mt),t)}):e<yt?b(E,t,s.hours,{value:_(Math.floor(e/gt),t)}):b(E,t,s.days,{value:_(Math.floor(e/yt),t)})}var Ss=new Set(["serial_open","tcp_connect","gateway_timeout"]),Ts={serial_open:"err_serial_open",tcp_connect:"err_tcp_connect",gateway_timeout:"err_gateway_timeout",unit_timeout:"err_unit_timeout",read_quarantined:"err_read_quarantined",modbus_error:"err_modbus_error"};function St(e){return e!=null&&Ss.has(e)}function Et(e,t){return e==null?null:e==="unit_timeout"&&t==="unit"?"err_unit_timeout_single":U(Ts,e)??null}function Ct(e,t){let s=t?.connected===!1;if(t?.connected===!0&&L(e,s)==="ok"&&St(e.last_room_error_kind))return!0;if(!s)return!1;if(St(e.last_room_error_kind))return!0;let n=A(e.last_room_error)?e.last_room_error.trim():"";if(!n)return!1;let r=A(t.last_job_error)?t.last_job_error.trim():"";return r&&n===r?!0:e.last_room_error_kind==null&&n.toLowerCase().includes("lost the meltem gateway")}function $t(e,t,s){let n=A(e.last_error)?e.last_error.trim():"";if(!n)return!1;let r=s?.connected===!1;if(r)return!1;let i=L(t,r);if(i==="offline"||i==="initializing")return!1;let a=A(t.last_room_error)?t.last_room_error.trim():"";if(a&&n===a)return!1;let o=A(s?.last_job_error)?s.last_job_error.trim():"";return!(o&&n===o)}function j(e){return e.error_status===!0||e.device_fault===!0||e.value_error_status===!0||e.rf_comm_status===!0}function Se(e){return e.recent_writes.some(t=>Je(t.status))}function Ht(e){let t=!1;for(let s of e.recent_writes){if(s.status==="failed")return"error";(s.status==="mismatch"||s.status==="unconfirmed")&&(t=!0)}return t?"warn":null}function Lt(e,t=!1){let s=L(e,t);return s==="offline"||s==="fault"||s==="stale"||j(e)||Se(e)||e.data_health_stale===!0}function Tt(e,t=!1){let s=L(e,t);return s==="offline"?0:s==="fault"||j(e)?1:Se(e)?2:s==="stale"||e.data_health_stale===!0?3:s==="unknown"||s==="initializing"?4:5}function Ut(e,t=!1){return[...e].sort((s,n)=>Tt(s,t)-Tt(n,t))}function It(e){let t=e.gateway;if(!t)return"waiting";if(t.connected===!1)return"offline";let s=!1,n=!1;for(let l of e.units){if(Se(l))return"attention";let c=L(l,!1);if(c!=="ok"){if(c==="initializing"&&!j(l)&&l.data_health_stale!==!0){n=!0;continue}if(c==="unknown"&&!j(l)&&l.data_health_stale!==!0){s=!0;continue}return"attention"}}let r=Te(t.request_success_rate),i=r==="warn"||r==="error",a=v(t.reported_device_count)&&v(t.configured_unit_count)&&t.reported_device_count!==t.configured_unit_count,o=t.initializing===!0&&!re(t.backoff_seconds);return re(t.backoff_seconds)||!o&&re(t.consecutive_timeouts)||A(t.last_job_error)||t.last_job_error_kind!=null||!o&&i||a?"attention":t.initializing===!0||n?"initializing":t.connected===null||s?"waiting":"healthy"}function Gt(e){switch(e){case"offline":return"error";case"attention":return"warn";case"initializing":case"waiting":return"info";case"healthy":return"primary"}}function Te(e){return v(e)?e>=ss?"ok":e>=ns?"warn":"error":"muted"}function L(e,t=!1){return e.connectivity===!1?"offline":e.available?j(e)?"fault":e.data_health_stale===!0?"stale":"ok":!t&&e.initializing===!0?"initializing":e.connectivity===null?"unknown":"offline"}function X(e){if(e.stale===!0)return q.stale;let t=re(e.consecutive_failures)||A(e.last_error);return e.stale===!1?t?q.retrying:q.fresh:t?ps.has(e.group)&&!A(e.last_successful_read)&&A(e.last_attempt)?q.unsupported:q.retrying:q.waiting}function me(e){let t=[],s=[],n=[],r=[];for(let i of e){let a=X(i);a.isIssue?t.push(i):a.state==="fresh"?n.push(i):a.state==="unsupported"?r.push(i):s.push(i)}return{issueGroups:t,waitingGroups:s,healthyGroups:n,unsupportedGroups:r}}function Kt(e){switch(e){case"rtu_over_tcp":return"transport_rtu_over_tcp";case"modbus_tcp":return"transport_modbus_tcp";default:return"transport_serial"}}function Pt(e,t){let s=U(ys,e);if(s)return b(B,t,s);let n=U(gs,e);return n?b(E,t,n):e}function Dt(e,t){let s=U(vs,e);if(s)return b(B,t,s);if(e.startsWith(vt)){let n=e.slice(vt.length).trim();if(!n)return e;let r=U(bs,n),i=r?b(E,t,r):n;return b(E,t,"write_control_setting",{key:i})}if(e.startsWith(bt)){let n=e.slice(bt.length).trim();if(!n)return e;let r=U(ws,n),i=r?b(B,t,r):n;return b(E,t,"write_external_input",{key:i})}if(e.startsWith(wt)){let n=e.slice(wt.length).trim();if(!n)return e;let r=ft[tt(t)],i=Y(r,`field_${n}`)??n;return b(E,t,"write_device_setting",{key:i})}return e}function Mt(e,t){if(e==="superseded")return{label:b(E,t,"write_status_superseded"),tone:"muted"};let s=Qe(e,null,st(B,t),{showConfirmed:!0});if(!s)return{label:e,tone:"muted"};let n=e==="unverifiable"||s.tone==="neutral"?"muted":s.tone;return{label:s.label,tone:n}}function ae(e,t,s){if(!xs(t))return"\u2014";let n=kt(e);if(n===null)return"\u2014";let r=Math.max(0,Math.round((t-n)/1e3));return r<rs?b(E,s,"ago_just_now"):Rt(r,s,fs)}function At(e,t){if(!v(e)||e<0)return"\u2014";let s=Math.round(e)||0;return Rt(s,t,ms)}function ge(e,t){let s=kt(e);return s===null?"\u2014":Me(s,is,t)}function ye(e){if(typeof e!="string"||os.test(e))return null;let t=e.trim();if(!t||t.includes("\\")||!t.startsWith("https://"))return null;let s;try{s=new URL(t)}catch{return null}return s.protocol!=="https:"||s.hostname!=="github.com"||s.username!==""||s.password!==""?null:t}function zt(e){return e.status==="running"?"info":e.status==="failed"?"error":e.status==="cancelled"?e.units.some(t=>t.verdict==="fail"||!t.restored)?"error":"warn":e.status==="completed"&&e.units.length>0?e.units.some(t=>t.verdict==="fail"||!t.restored)?"error":e.units.some(t=>t.verdict==="warn"||t.verdict==="aborted")?"warn":e.units.every(t=>t.verdict==="skipped")?"muted":"ok":null}function Ot(e){return e.status==="running"?"selftest_status_running":e.status==="failed"?"selftest_status_failed":e.status==="cancelled"?"selftest_status_cancelled":e.status==="completed"&&e.units.length>0?e.units.some(t=>t.verdict==="fail"||!t.restored)?"selftest_verdict_fail":e.units.some(t=>t.verdict==="warn"||t.verdict==="aborted")?"selftest_verdict_warn":e.units.every(t=>t.verdict==="skipped")?"selftest_verdict_skipped":"selftest_verdict_pass":null}function ke(e){return U(cs,e)??"muted"}function Re(e){return U(_s,e)??"selftest_verdict_skipped"}function Ee(e){return U(us,e)??"preset_low"}function Nt(e){return U(ds,e)??0}function Ft(e){let t=re(e.total_units)?Math.trunc(e.total_units):1,s=t*xt,n=v(e.completed_units)?Math.max(0,Math.min(t,Math.trunc(e.completed_units))):0,r=e.current_step?U(ls,e.current_step)??0:0,i=Math.min(s,n*xt+r),a=Math.min(t,n+1);return{completedSteps:i,totalSteps:s,currentUnitIndex:a}}function Ce(e){if(typeof e!="string")return null;let t=e.trim();return t?U(hs,t)??null:null}function Bt(e,t){if(!v(e))return"";let s=Math.round(e)||0;return s===0?_(0,t):s>0?`+${_(s,t)}`:`\u2212${_(Math.abs(s),t)}`}function Wt(e){return!e||e.status==="running"?!1:e.units.some(t=>t.verdict==="warn"||t.verdict==="fail"||t.verdict==="aborted"||!t.restored)}function T(e){return v(e)&&e>=0}function J(e){return v(e)&&e>0}function x(e){return typeof e!="string"?null:e.trim()||null}function ie(e){return V(e,!1)?e.trim():null}function z(e){return e==="muted"?void 0:e}function $e(e){return e===!0?{icon:"mdi:lan-connect",textKey:"conn_connected"}:e===!1?{icon:"mdi:lan-disconnect",textKey:"conn_disconnected"}:{icon:"mdi:lan-pending",textKey:"conn_unknown"}}function Q(e,t,s,n,r){let i=r?.resolveRelative?de(t,e):t;return u`
    <a
      class="mv-btn-secondary"
      href=${i}
      aria-label=${r?.ariaLabel||d}
      @click=${a=>ue(a,t)}
    >
      <ha-icon icon=${s} aria-hidden="true"></ha-icon>
      <span>${n}</span>
    </a>
  `}function Z(e,t,s,n,r,i){let a=r==="warn"?" is-warn":r==="error"?" is-error":"",l=u`
    <span class="sh-kpi-label">${t}</span>
    <span class="sh-kpi-val-row">
      ${r==="ok"||r==="warn"||r==="error"?u`<span class="sh-kpi-dot ${r}" aria-hidden="true"></span>`:d}
      <span class="mv-kpi-val">${s}</span>
    </span>
    ${n?u`<span class="sh-kpi-sub">${n}</span>`:d}
  `,c=k(i);return c?u`
      <button
        type="button"
        class="mv-kpi-tile${a}"
        @click=${()=>le(e,c)}
      >
        ${l}
      </button>
    `:u`<div class="mv-kpi-tile${a}">${l}</div>`}function He(e){let{id:t,primaryMessage:s,technicalDetail:n,pos:r,scopeLabel:i,text:a}=e,o=!!n&&e.expandedErrorDetails.has(t),l=`sh-tech-detail-${te(t)}`,c=o?a.t("technical_details_hide"):a.t("technical_details_show"),p=i?a.scopedUnitLabel(c,i):void 0;return u`
    <div class="sh-callout-stack ${s?"":`is-empty is-${r}`}">
      <div
        class="mv-live-region sh-callout-live ${s?"":"is-empty"}"
        role="status"
        aria-live="polite"
      >
        ${s?fe({severity:"warning",icon:"mdi:alert-outline",title:s,extraClass:"sh-callout"}):d}
      </div>
      ${s&&n?u`
              <button
                type="button"
                class="mv-chip sh-tech-toggle"
                aria-expanded=${o?"true":"false"}
                aria-controls=${o?l:d}
                aria-label=${p??d}
                @click=${()=>e.onToggleErrorDetail(t)}
              >
                <span>${c}</span>
                <ha-icon
                  class="mv-disclosure-chevron ${o?"is-open":""}"
                  icon="mdi:chevron-down"
                  aria-hidden="true"
                ></ha-icon>
              </button>
              ${o?u`<div id=${l} class="sh-tech-detail">${n}</div>`:d}
            `:d}
    </div>
  `}function Le(e){let t=x(e.rawError),s=Et(e.kind,e.scope),n=null,r=null;return s?(n=e.text.t(s),r=t&&t!==n?t:null):t&&(n=e.text.t(e.fallbackKey,{error:t})),He({id:e.id,primaryMessage:n,technicalDetail:r,pos:e.pos,scopeLabel:e.scopeLabel,expandedErrorDetails:e.expandedErrorDetails,text:e.text,onToggleErrorDetail:e.onToggleErrorDetail})}function ks(e,t,s){let{lang:n}=s,r=[];return T(t.rf_load_current_hour)&&r.push(R(e,{icon:"mdi:radio-tower",label:s.t("chip_rf_load",{value:be(t.rf_load_current_hour,2,n)}),entityId:t.entities.gateway_rf_load_current_hour})),T(t.rf_messages_current_hour)&&r.push(R(e,{icon:"mdi:message-processing-outline",label:s.t("chip_rf_messages",{count:_(t.rf_messages_current_hour,n)}),entityId:t.entities.gateway_rf_messages_current_hour})),J(t.backoff_seconds)&&r.push(R(e,{icon:"mdi:clock-alert-outline",label:s.t("chip_backoff",{seconds:_(Math.max(1,Math.round(t.backoff_seconds)),n)}),tone:"warn"})),J(t.consecutive_timeouts)&&r.push(R(e,{icon:"mdi:alert-outline",label:s.t("chip_timeouts",{count:_(t.consecutive_timeouts,n)}),tone:"warn"})),r.length>0?u`<div class="sh-chip-row">${r}</div>`:d}function Vt(e){let{host:t,gw:s,overallHealthy:n,units:r,showHeader:i,serverNowMs:a,text:o}=e,{lang:l}=o,c=s.connected===!1,p=i&&c,h=$e(s.connected),m=s.connected===!0?n?"subtle":"ok":c?"error":"info",g=c?"muted":Te(s.request_success_rate),f=T(s.configured_unit_count)&&T(s.available_unit_count),C=r.some(F=>{let Ke=L(F,c);return Ke==="offline"||Ke==="fault"}),S=!c&&s.initializing===!0&&!C,w=c||!f||s.configured_unit_count===0?"muted":s.available_unit_count<s.configured_unit_count?S?"muted":"warn":"ok",$=f?`${_(s.available_unit_count,l)}/${_(s.configured_unit_count,l)}`:"\u2014",I=f&&T(s.reported_device_count)&&s.reported_device_count!==s.configured_unit_count?o.t("kpi_units_reported",{reported:_(s.reported_device_count,l)}):"",y=T(s.mean_response_time_ms)?`${_(s.mean_response_time_ms,l)}\xA0ms`:"\u2014",H=be(s.request_success_rate,0,l),G=ae(s.last_answer_iso,a,l),P=T(s.uptime_days),N=P?o.t("chip_uptime",{days:Pe(s.uptime_days,1,l)}):"",ee=k(s.entities.gateway_last_answer)??(P?k(s.entities.gateway_uptime):null),M=it(s,l),D=at(s.clock_status);return u`
    <section class="sh-section" aria-labelledby="sh-gateway-heading">
      <div class="sh-section-head">
        <div class="sh-section-title-group">
          <h3 id="sh-gateway-heading" class="sh-section-title">${o.t("gateway_heading")}</h3>
          ${M?u`<span class="sh-gw-hw-sub">${M}</span>`:d}
        </div>
        <div class="sh-gateway-head-badges">
          <span class="mv-chip is-muted">
            ${o.t(Kt(s.connection_type))}
          </span>
          ${D?R(t,{icon:D.icon,label:o.common(D.labelKey),tone:D.tone==="ok"&&n?"subtle":D.tone}):d}
          ${p?d:R(t,{icon:h.icon,label:o.t(h.textKey),entityId:s.entities.gateway_connectivity,tone:m})}
        </div>
      </div>

      <div class="mv-kpi-grid sh-kpi-grid">
        ${Z(t,o.t("kpi_units"),$,I,w,s.entities.gateway_connected_devices)}
        ${Z(t,o.t("kpi_response_time"),y,"","muted",s.entities.gateway_response_time)}
        ${Z(t,o.t("kpi_success_rate"),H,"",g,s.entities.gateway_success_rate)}
        ${Z(t,o.t("kpi_last_answer"),G,N,"muted",ee??void 0)}
      </div>

      ${ks(t,s,o)}
      ${Le({id:"gateway",kind:s.last_job_error_kind,rawError:s.last_job_error,scope:"gateway",fallbackKey:"last_job_error",pos:"end",scopeLabel:o.t("gateway_heading"),expandedErrorDetails:e.expandedErrorDetails,text:o,onToggleErrorDetail:e.onToggleErrorDetail})}
    </section>
  `}var O="__all__";function jt(e,t,s){if(!v(e))return"\u2014";let n=_(e,s),r=v(t)&&Math.round(t)!==0?Bt(t,s):"";return r?u`${n} <span class="sh-selftest-dev">(${r})</span>`:n}function Rs(e,t){let{lang:s}=t,n=t.common(Ee(e.step)),r=`${_(e.target_airflow,s)}\xA0${t.common("m3h_unit")}`,i=ke(e.verdict),a=t.t(Re(e.verdict)),o=Ce(e.detail),l=o?t.t(o):x(e.detail)??"";return u`
    <tr>
      <td>${n}</td>
      <td>${r}</td>
      <td>${jt(e.supply_measured,e.supply_deviation,s)}</td>
      <td>${jt(e.extract_measured,e.extract_deviation,s)}</td>
      <td>
        <span
          class="mv-chip is-compact${K(z(i))}"
          title=${l||d}
        >
          ${a}
        </span>
      </td>
    </tr>
  `}function Es(e,t){let{lang:s}=t,n=ke(e.verdict),r=t.t(Re(e.verdict)),i=T(e.slave)?t.common("unit_address",{slave:_(e.slave,s)}):"",a=x(e.skip_reason)??x(e.abort_reason),o=Ce(a),l=o?t.t(o):a,c=x(e.restore_error);return u`
    <div class="sh-selftest-unit" role="listitem">
      <div class="sh-selftest-unit-head">
        <span class="sh-selftest-unit-name-line">
          <span class="sh-unit-name">${e.name}</span>
          ${i?u`<span class="sh-unit-slave">${i}</span>`:d}
        </span>
        <span class="sh-selftest-unit-badges">
          <span class="mv-chip is-compact${K(z(n))}">
            ${r}
          </span>
          ${e.verdict!=="skipped"?u`
                  <span class="mv-chip is-compact${e.restored?" is-muted":" is-error"}">
                    ${t.t(e.restored?"selftest_restored":"selftest_restore_failed")}
                  </span>
                `:d}
        </span>
      </div>

      ${l?u`<p class="sh-hint sh-selftest-reason">${l}</p>`:d}
      ${c?u`
              <p class="sh-hint sh-selftest-restore-err">
                ${t.t("selftest_restore_error",{error:c})}
              </p>
            `:d}

      ${e.steps.length>0?u`
              <table class="sh-selftest-table">
                <caption class="mv-sr-only">
                  ${t.t("selftest_table_caption",{unit:e.name})}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">${t.t("selftest_col_step")}</th>
                    <th scope="col">${t.t("selftest_col_target")}</th>
                    <th scope="col">${t.t("selftest_col_supply")}</th>
                    <th scope="col">${t.t("selftest_col_extract")}</th>
                    <th scope="col">${t.t("selftest_col_result")}</th>
                  </tr>
                </thead>
                <tbody>
                  ${e.steps.map(p=>Rs(p,t))}
                </tbody>
              </table>
            `:d}
    </div>
  `}function Cs(e,t,s,n){let{lang:r}=n,i=e.current_room_key?t.find(l=>l.key===e.current_room_key):void 0,a=x(i?.name)??x(e.current_room_key),o=J(e.total_units)?Math.trunc(e.total_units):1;return a&&e.current_step?n.t("selftest_progress_step",{unit:a,step:n.common(Ee(e.current_step)),target:_(Nt(e.current_step),r),done:_(s,r),total:_(o,r)}):a?n.t("selftest_progress_unit",{unit:a,done:_(s,r),total:_(o,r)}):n.t("selftest_status_running")}function Yt(e){let{data:t,expanded:s,target:n,submitting:r,error:i,text:a}=e,o=t.self_test;if(!o)return d;if(t.units.length===0&&o.units.length===0)return d;let{lang:l}=a,c=o.status==="running",p=rt(t.pairing),h=t.gateway?.connected===!1,m=!h&&t.gateway?.initializing===!0,g=Ot(o),f=zt(o),C=[...t.units].sort((y,H)=>(v(y.slave)?y.slave:0)-(v(H.slave)?H.slave:0)),S=c?Ft(o):null,w=S?Cs(o,t.units,S.currentUnitIndex,a):"",$=ge(o.finished_at??o.started_at,l),I=Wt(o)&&!!ye(t.issue_report_url);return u`
    <div class="mv-disclosure sh-disclosure">
      <button
        type="button"
        class="mv-disclosure-btn sh-selftest-toggle"
        aria-expanded=${s?"true":"false"}
        aria-controls=${s?"sh-selftest-panel":d}
        @click=${e.onToggle}
      >
        <span class="mv-disclosure-left">
          <ha-icon icon="mdi:check-decagram-outline" aria-hidden="true"></ha-icon>
          <span>${a.t("selftest_title")}</span>
        </span>
        <span class="mv-disclosure-right">
          ${g?u`
                  <span class="mv-chip is-compact${K(z(f??void 0))}">
                    ${a.t(g)}
                  </span>
                `:d}
          <ha-icon
            class="sh-chevron ${s?"open":""}"
            icon="mdi:chevron-down"
            aria-hidden="true"
          ></ha-icon>
        </span>
      </button>

      ${s?u`
              <div id="sh-selftest-panel" class="mv-disclosure-body">
                <p class="sh-hint">${a.t("selftest_hint")}</p>
                ${h&&!c?u`<p class="sh-hint">${a.t("selftest_offline_hint")}</p>`:m&&!c?fe({severity:"info",icon:"mdi:progress-clock",title:a.t("selftest_initializing_hint")}):d}
                <div class="sh-selftest-controls">
                  <label class="sh-selftest-label" for="sh-selftest-target">
                    ${a.t("selftest_target_label")}
                  </label>
                  <div class="sh-selftest-control-row">
                    <select
                      id="sh-selftest-target"
                      class="mv-select sh-selftest-select"
                      .value=${n}
                      ?disabled=${c||r||t.units.length===0}
                      @change=${y=>{let H=y.currentTarget,G=H.value||O;e.onTargetChange(G),H.value!==G&&(H.value=G)}}
                    >
                      <option
                        value=${O}
                        ?selected=${n===O}
                      >
                        ${a.t("selftest_target_all")}
                      </option>
                      ${C.map(y=>{let H=T(y.slave)?` (${a.common("unit_address",{slave:_(y.slave,l)})})`:"";return u`
                          <option value=${y.key} ?selected=${n===y.key}>
                            ${y.name}${H}
                          </option>
                        `})}
                    </select>
                    ${c?u`
                            <button
                              type="button"
                              class="mv-btn-secondary is-danger sh-selftest-cancel"
                              ?disabled=${r}
                              aria-busy=${r?"true":d}
                              @click=${()=>e.onCancel(t.entry_id)}
                            >
                              <ha-icon icon="mdi:stop-circle-outline" aria-hidden="true"></ha-icon>
                              <span>
                                ${a.t(r?"selftest_cancelling":"selftest_cancel_btn")}
                              </span>
                            </button>
                          `:u`
                            <button
                              type="button"
                              class="mv-btn-secondary sh-selftest-start"
                              ?disabled=${!o.can_run||r||h||m||p}
                              aria-busy=${r?"true":d}
                              @click=${()=>e.onStart(t.entry_id)}
                            >
                              <ha-icon icon="mdi:play-circle-outline" aria-hidden="true"></ha-icon>
                              <span>
                                ${a.t(r?"selftest_starting":"selftest_start_btn")}
                              </span>
                            </button>
                          `}
                  </div>
                </div>

                ${S?u`
                        <div class="sh-selftest-progress-wrap">
                          <progress
                            class="sh-selftest-progress"
                            max=${S.totalSteps}
                            value=${S.completedSteps}
                            aria-label=${w}
                          ></progress>
                          <p
                            class="sh-hint sh-selftest-progress-text"
                            role="status"
                            aria-live="polite"
                          >
                            ${w}
                          </p>
                        </div>
                      `:d}

                ${he({content:i?pe(i,a.common("close"),e.onDismissError,null):d,role:"alert",politeness:"assertive",extraClass:"sh-selftest-error"})}

                ${o.units.length>0?u`
                        ${$!=="\u2014"?u`
                                <p class="sh-hint">
                                  ${a.t("selftest_last_run",{date:$})}
                                </p>
                              `:d}
                        <div class="sh-selftest-results" role="list">
                          ${o.units.map(y=>Es(y,a))}
                        </div>
                        ${I?u`
                                <p class="sh-hint sh-selftest-issue-hint">
                                  ${a.t("selftest_issue_hint")}
                                </p>
                              `:d}
                      `:d}
              </div>
            `:d}
    </div>
  `}var qt=ze`
  ha-card {
    container-name: sh-health-card;
  }

  :host(:has(.sh-reset-confirm-popout)) {
    position: relative;
    z-index: 30;
  }

  .sh-confirm-anchor {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
    min-width: 0;
  }

  .sh-reset-confirm-popout {
    box-sizing: border-box;
    width: 100%;
  }

  @container sh-health-card (min-width: 560px) {
    .sh-confirm-anchor {
      display: inline-flex;
      position: relative;
      flex-direction: row;
      align-items: center;
    }

    .sh-reset-confirm-popout {
      position: absolute;
      bottom: calc(100% + 8px);
      inset-inline-start: 0;
      z-index: 40;
      flex-direction: column;
      align-items: stretch;
      gap: 10px;
      width: min(360px, calc(100cqi - 32px));
      max-width: min(360px, calc(100vw - 24px));
      padding: 12px 14px;
      border-radius: var(--mv-radius-l);
      border: 1px solid var(--mv-border-overlay);
      background: var(--mv-surface-overlay);
      box-shadow: var(--mv-shadow-popover);
    }

    .sh-reset-confirm-popout[data-popout-shifted] {
      translate: var(--mv-popout-shift-x, 0px) 0;
    }

    .sh-reset-confirm-popout[data-popout-placement="below"] {
      top: calc(100% + 8px);
      bottom: auto;
    }
  }

  .sh-wrap {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  .sh-col-gateway,
  .sh-col-units {
    display: contents;
  }

  @container (min-width: 820px) {
    .sh-wrap {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 20px;
      align-items: start;
    }

    .sh-wrap .sh-col-gateway,
    .sh-wrap .sh-col-units {
      display: flex;
      flex-direction: column;
      gap: 12px;
      min-width: 0;
      container-type: inline-size;
    }

    .sh-wrap .sh-col-units {
      padding-inline-start: 20px;
      border-inline-start: 1px solid var(--mv-divider);
    }

    .sh-wrap > .sh-footer {
      grid-column: 1 / -1;
    }
  }

  .sh-post-error:not(.is-empty) {
    margin-block-end: 10px;
  }

  .sh-section {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }

  .sh-section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    min-width: 0;
  }

  .sh-section-title-group {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .sh-section-title {
    margin: 0;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .sh-gw-hw-sub {
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-tight);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .sh-gateway-head-badges {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    min-width: 0;
    max-width: 100%;
  }

  @container (min-width: 480px) {
    .sh-kpi-grid {
      --mv-kpi-cols: 4;
    }

    .sh-cum-grid {
      --mv-kpi-cols: 3;
    }
  }

  .sh-cum-grid {
    --mv-kpi-bg: var(--mv-surface-card);
  }

  .sh-kpi-label {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
    max-width: 100%;
  }

  .sh-kpi-val-row {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    line-height: 1.25;
    min-width: 0;
    max-width: 100%;
    white-space: nowrap;
    overflow: hidden;
  }

  .sh-kpi-val-row .mv-kpi-val {
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }

  .sh-kpi-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .sh-kpi-dot.ok {
    background: var(--mv-recovery-accent);
  }

  .sh-kpi-dot.warn {
    background: var(--mv-warn-accent);
  }

  .sh-kpi-dot.error {
    background: var(--mv-error-accent);
  }

  .sh-kpi-sub {
    font-size: var(--mv-font-s);
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .sh-callout-stack.is-empty {
    height: 0;
    overflow: hidden;
    pointer-events: none;
  }

  .sh-callout-stack.is-empty.is-start {
    margin-block-end: -10px;
  }

  .sh-callout-stack.is-empty.is-end {
    margin-block-start: -8px;
  }

  .sh-chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .sh-callout .mv-alert-row-title {
    font-size: var(--mv-font-s);
    font-weight: 400;
    line-height: var(--mv-lh-normal);
  }

  .sh-callout-stack {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
    min-width: 0;
  }

  .sh-callout-stack > .sh-callout-live {
    width: 100%;
  }

  .sh-tech-toggle {
    gap: 4px;
    --mdc-icon-size: 15px;
  }

  .sh-tech-detail {
    box-sizing: border-box;
    width: 100%;
    padding: 8px 10px;
    border-radius: var(--mv-radius-s);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color, #212121);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    word-break: break-word;
  }

  .sh-unit-details .sh-tech-detail {
    background: var(--mv-surface-card);
  }

  .sh-unit-list {
    display: flex;
    flex-direction: column;
    border-radius: var(--mv-radius-l);
    background: var(--mv-surface-tonal);
    overflow: hidden;
  }

  .sh-unit-item {
    border-block-end: 1px solid var(--mv-divider);
  }

  .sh-unit-item:last-child {
    border-block-end: none;
  }

  .sh-unit-summary {
    appearance: none;
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 8px;
    width: 100%;
    margin: 0;
    padding: 11px 14px;
    border: none;
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-tight);
    cursor: pointer;
    text-align: start;
    transition: background-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .sh-unit-summary:hover:not(:disabled) {
    background: var(--mv-surface-tonal-hover);
  }

  .sh-unit-summary:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .sh-unit-summary:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: -2px;
  }

  .sh-unit-left {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1 1 120px;
  }

  .sh-dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    flex-shrink: 0;
    background: var(--mv-subtle-muted);
  }

  .sh-dot.ok {
    background: var(--mv-recovery-accent);
  }

  .sh-dot.stale {
    background: var(--mv-warn-accent);
  }

  .sh-dot.initializing {
    background: var(--mv-subtle-muted);
  }

  .sh-dot.fault,
  .sh-dot.offline {
    background: var(--mv-error-accent);
  }

  .sh-unit-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .sh-unit-name-line {
    display: flex;
    align-items: baseline;
    gap: 2px 6px;
    flex-wrap: wrap;
    min-width: 0;
  }

  .sh-unit-name {
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .sh-unit-slave {
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-tight);
    font-variant-numeric: tabular-nums;
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .sh-unit-sub {
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-tight);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .sh-unit-right {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    flex-wrap: wrap;
    justify-content: flex-end;
    max-width: 100%;
    margin-inline-start: auto;
  }

  .sh-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 18px;
    height: 18px;
    --mdc-icon-size: 18px;
    line-height: 1;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
    transition: transform var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .sh-chevron.open {
    transform: rotate(180deg);
  }

  .sh-unit-details {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
    padding: 10px 14px 12px;
    background: var(--mv-surface-tonal);
    border-block-start: 1px solid var(--mv-divider);
    animation: mv-panel-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  /* Lift neutral chips inside tonal unit rows & drawers while keeping zero extra specificity for hover & semantic tones. */
  :where(
      .sh-unit-right,
      .sh-unit-details > .sh-chip-row,
      .sh-groups-head-right,
      .sh-group-top,
      .sh-write-row,
      .sh-unit-details .sh-callout-stack
    )
    > .mv-chip:where(:not(.is-ok):not(.is-warn):not(.is-error):not(.is-info)) {
    background: var(--mv-surface-card);
  }

  .sh-groups-block {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .sh-groups-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    min-width: 0;
  }

  .sh-groups-head-right {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    min-width: 0;
    max-width: 100%;
  }

  .sh-groups-toggle {
    gap: 3px;
    --mdc-icon-size: 15px;
  }

  .sh-subhead {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
  }

  .sh-subhead + .sh-writes-list {
    margin-block-start: 6px;
  }

  .sh-group-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
    border-block-end: 1px solid var(--mv-divider);
  }

  @container (min-width: 480px) {
    .sh-group-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0 20px;
    }
  }

  .sh-group-row {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    padding: 6px 2px;
    border-radius: 0;
    background: transparent;
    border-block-start: 1px solid var(--mv-divider);
  }

  .sh-group-row.is-warn {
    background: var(--mv-tint-warn);
    padding-inline: 8px;
    border-inline-start: 2px solid var(--mv-warn-accent);
  }

  .sh-group-top {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto auto;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .sh-group-top > .mv-chip {
    flex-shrink: 0;
    min-width: 64px;
    justify-content: center;
  }

  .sh-group-name {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color, #212121);
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sh-group-age {
    justify-self: end;
    font-size: var(--mv-font-s);
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .sh-group-meta {
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .sh-writes-list {
    display: flex;
    flex-direction: column;
    gap: 0;
    min-width: 0;
    border-block-end: 1px solid var(--mv-divider);
  }

  .sh-write-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px 8px;
    flex-wrap: wrap;
    min-width: 0;
    padding: 6px 2px;
    border-radius: 0;
    background: transparent;
    border-block-start: 1px solid var(--mv-divider);
    color: var(--primary-text-color, #212121);
    font-size: var(--mv-font-s);
    line-height: 1.3;
    overflow-wrap: anywhere;
  }

  .sh-write-err {
    width: 100%;
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .sh-detail-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  :where(.sh-detail-actions, .mv-disclosure-body, .sh-empty-onboarding)
    .mv-btn-secondary:where(:not(.is-danger)) {
    background: var(--mv-surface-card);
  }

  :where(.sh-detail-actions, .sh-links-footer, .mv-disclosure-body, .sh-empty-onboarding)
    .mv-btn-secondary {
    max-width: 100%;
  }

  :host(:dir(rtl)) .sh-detail-actions ha-icon[icon="mdi:arrow-right"] {
    transform: scaleX(-1);
  }

  .sh-disclosure {
    border: none;
    background: var(--mv-surface-tonal);
  }

  .sh-reset-error.is-empty:not(:first-child),
  .sh-selftest-error.is-empty:not(:first-child) {
    margin-block-start: -10px;
  }

  .sh-empty-onboarding {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
    padding: 16px;
    border-radius: var(--mv-radius-l);
    background: var(--mv-surface-tonal);
    min-width: 0;
  }

  .sh-empty-onboarding-head {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }

  .sh-empty-onboarding-head ha-icon {
    color: var(--mv-primary-accent);
    --mdc-icon-size: 20px;
    flex-shrink: 0;
  }

  .sh-empty-onboarding-title {
    margin: 0;
    font-size: var(--mv-font-l);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
  }

  .sh-selftest-controls {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .sh-selftest-label {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
  }

  .sh-selftest-control-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    min-width: 0;
  }

  .sh-selftest-select {
    flex: 1 1 160px;
    min-width: 0;
    max-width: 100%;
    height: auto;
    min-height: 36px;
    min-block-size: 36px;
    padding-block: 6px;
    padding-inline: 10px 32px;
    border-radius: var(--mv-radius-s);
    background-color: var(--mv-surface-card);
    background-position: right 10px center;
    font-size: var(--mv-font-s);
  }

  .sh-selftest-select:dir(rtl),
  :host(:dir(rtl)) .sh-selftest-select {
    background-position: left 10px center;
  }

  .sh-selftest-start,
  .sh-selftest-cancel {
    flex-shrink: 0;
    min-block-size: 36px;
  }

  .sh-selftest-progress-wrap {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .sh-selftest-progress {
    display: block;
    width: 100%;
    height: 6px;
    accent-color: var(--mv-primary-accent);
  }

  .sh-selftest-progress-text {
    font-variant-numeric: tabular-nums;
  }

  .sh-selftest-results {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
  }

  .sh-selftest-unit {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
    padding: 8px 10px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-card);
  }

  .sh-selftest-unit-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 8px;
    min-width: 0;
  }

  .sh-selftest-unit-name-line {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 2px 6px;
    min-width: 0;
  }

  .sh-selftest-unit-badges {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px;
    margin-inline-start: auto;
    max-width: 100%;
  }

  .sh-selftest-reason {
    color: var(--mv-subtle-muted);
  }

  .sh-selftest-restore-err {
    color: var(--primary-text-color, #212121);
  }

  .sh-selftest-table {
    width: 100%;
    border-collapse: collapse;
    font-size: var(--mv-font-s);
    line-height: 1.3;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
  }

  .sh-selftest-table th,
  .sh-selftest-table td {
    padding: 4px 3px;
    text-align: start;
    vertical-align: middle;
    border-block-end: 1px solid var(--mv-divider);
  }

  .sh-selftest-table th {
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  .sh-selftest-table tbody tr:last-child td {
    border-block-end: none;
  }

  .sh-selftest-table th:last-child,
  .sh-selftest-table td:last-child {
    text-align: end;
  }

  .sh-selftest-dev {
    color: var(--mv-subtle-muted);
  }

  .sh-selftest-issue-hint {
    color: var(--mv-subtle-muted);
  }

  .sh-report-issue-link {
    gap: 5px;
  }

  .sh-hint {
    margin: 0;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .sh-footer {
    border-block-start: 1px solid var(--mv-divider);
    padding-block-start: 10px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  .sh-device-config-link {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    width: 100%;
    min-height: 44px;
    padding: 8px 12px;
    border-radius: var(--mv-radius-l);
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color, #212121);
    text-decoration: none;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    transition: background-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .sh-device-config-link:hover {
    background: var(--mv-surface-tonal-hover);
  }

  .sh-device-config-link:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: 2px;
  }

  .sh-device-config-main {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }

  .sh-device-config-badge {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 32px;
    height: 32px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-active-fill);
    color: var(--mv-primary-accent);
    --mdc-icon-size: 18px;
    line-height: 1;
    flex-shrink: 0;
  }

  .sh-device-config-label {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .sh-device-config-chevron {
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  .sh-device-config-link:hover .sh-device-config-chevron {
    opacity: 1;
    color: var(--mv-primary-accent);
  }

  :host(:dir(rtl)) .sh-device-config-chevron {
    transform: scaleX(-1);
  }

  .sh-links-footer {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  @media (pointer: coarse) {
    .sh-selftest-select {
      min-height: 40px;
      min-block-size: 40px;
    }
  }

  @media (forced-colors: active) {
    .sh-unit-list,
    .sh-disclosure,
    .sh-selftest-unit,
    .sh-empty-onboarding,
    .sh-device-config-link,
    .sh-device-config-badge,
    .sh-tech-detail {
      border: 1px solid CanvasText;
    }

    .sh-group-grid,
    .sh-group-row,
    .sh-writes-list,
    .sh-write-row {
      border-color: CanvasText;
    }

    .sh-dot,
    .sh-kpi-dot {
      border: 1px solid CanvasText;
      background: CanvasText;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .sh-chevron,
    .sh-unit-summary,
    .sh-device-config-link {
      transition: none;
    }

    .sh-unit-details {
      animation: none;
    }
  }
`;var ve=4,$s={offline:{tone:"error",cardKey:"unit_status_offline"},fault:{tone:"error",cardKey:"unit_fault_badge"},stale:{tone:"warn",cardKey:"status_stale"},initializing:{tone:"muted",cardKey:"unit_initializing"},ok:{tone:"ok",cardKey:"unit_status_ok"},unknown:{tone:"muted",commonKey:"waiting"}},Hs={stale:{cardKey:"status_stale"},retrying:{cardKey:"group_retrying"},unsupported:{cardKey:"group_unsupported"},fresh:{cardKey:"group_fresh"},waiting:{commonKey:"waiting"}},Ls=[{flag:"error_status",icon:"mdi:alert-circle-outline",labelKey:"fault_error_status"},{flag:"device_fault",icon:"mdi:alert-octagon-outline",labelKey:"device_fault"},{flag:"value_error_status",icon:"mdi:alert-outline",labelKey:"value_error"},{flag:"rf_comm_status",icon:"mdi:radio-tower",labelKey:"fault_rf_comm"}];function Ue(e){let t=0;for(let s of e)X(s).state==="stale"&&(t+=1);return t}function Us(e,t,s,n){let{host:r,serverNowMs:i,text:a}=e,{lang:o}=a,l=[];for(let g of Ls)if(t[g.flag]===!0){let f=a.t(g.labelKey);l.push(R(r,{icon:g.icon,label:f,entityId:Y(t.entities,g.flag),ariaLabel:a.scopedUnitLabel(f,t.name),tone:"error"}))}let c=k(t.entities.connectivity);if(c&&!(n&&s==="offline")){let g=$e(t.connectivity),f=a.t(g.textKey);l.push(R(r,{icon:g.icon,label:f,entityId:c,ariaLabel:a.scopedUnitLabel(f,t.name),tone:t.connectivity===!1?"error":void 0}))}let p=k(t.entities.data_health);if(!(s==="offline"&&t.data_health_stale===!0)&&(t.data_health_stale!==null||p)){let g=t.data_health_stale===!0?"unit_chip_data_stale":t.data_health_stale===!1?"unit_chip_data_fresh":"unit_chip_data_health",f=a.t(g);l.push(R(r,{icon:"mdi:heart-pulse",label:f,entityId:p??void 0,ariaLabel:a.scopedUnitLabel(f,t.name),tone:t.data_health_stale===!0?"warn":void 0}))}let h=k(t.entities.last_successful_update),m=ae(t.last_successful_update,i,o);if(m!=="\u2014"||h){let g=a.t("unit_chip_updated",{age:m});l.push(R(r,{icon:"mdi:clock-check-outline",label:g,entityId:h,ariaLabel:a.scopedUnitLabel(g,t.name)}))}return l.length>0?u`<div class="sh-chip-row">${l}</div>`:d}function Is(e,t,s,n,r){let{lang:i}=n,a=X(e),o=n.resolveLabel(Hs[a.state]),l=J(e.consecutive_failures),c=$t(e,t,s)?x(e.last_error):null,p=[];return l&&p.push(n.t("group_failures",{count:_(e.consecutive_failures,i)})),c&&p.push(c),u`
    <div class="sh-group-row ${a.isWarnRow?"is-warn":""}" role="listitem">
      <div class="sh-group-top">
        <span class="sh-group-name">${Pt(e.group,i)}</span>
        <span class="sh-group-age">
          ${ae(e.last_successful_read,r,i)}
        </span>
        <span class="mv-chip is-compact${K(z(a.tone))}">
          ${o}
        </span>
      </div>
      ${p.length>0?u`<div class="sh-group-meta">${p.join(" \xB7 ")}</div>`:d}
    </div>
  `}function Gs(e,t,s){if(t.read_groups.length===0)return d;let{serverNowMs:n,text:r}=e,{lang:i}=r,{issueGroups:a,waitingGroups:o,healthyGroups:l,unsupportedGroups:c}=me(t.read_groups),p=t.read_groups.length,h=a.length+o.length+l.length,m=[...a,...o,...l,...c],g=s?.connected===!1,f=L(t,g),C=f==="offline",S=f==="initializing",w=Ue(a),$=h>0&&w===h,I=g||C||S||$,y=e.expandedReadGroups.has(t.key),H=`sh-unit-groups-${te(t.key)}`,G,P,N,ee,M,D;if(I){if(M=y,G=y?m:[],g)$?P=r.t(h===1?"read_groups_all_stale_gateway_one":"read_groups_all_stale_gateway",{total:_(h,i)}):P=w>0?r.t(w===1?"read_groups_gateway_offline_stale_one":"read_groups_gateway_offline_stale",{stale:_(w,i)}):r.t("read_groups_gateway_offline_fresh",{fresh:_(l.length,i),total:_(h,i)}),N="muted";else if(S){let F=h-l.length;P=F>0?r.t(F===1?"read_groups_initializing_one":"read_groups_initializing",{waiting:_(F,i)}):r.t("read_groups_summary_ok",{fresh:_(l.length,i),total:_(h,i)}),N="muted"}else $?(P=r.t(h===1?"read_groups_all_stale_one":"read_groups_all_stale",{total:_(h,i)}),N="warn"):(P=w>0?r.t(w===1?"read_groups_unit_offline_stale_one":"read_groups_unit_offline_stale",{stale:_(w,i)}):r.t("read_groups_unit_offline_fresh",{fresh:_(l.length,i),total:_(h,i)}),N="warn");ee=!0,D=y?r.t("read_groups_hide_details"):r.t("read_groups_show_details",{count:_(p,i)})}else M=p<=ve||y,G=M?m:[...a,...o],P=a.length>0?r.t(a.length===1?"read_groups_summary_issues_one":"read_groups_summary_issues",{issues:_(a.length,i),fresh:_(l.length,i),total:_(h,i)}):r.t("read_groups_summary_ok",{fresh:_(l.length,i),total:_(h,i)}),N=a.length>0?"warn":h>0&&l.length===h?"ok":"muted",ee=p>ve&&l.length+c.length>0,D=M?r.t("read_groups_hide_healthy"):r.t("read_groups_show_all",{count:_(p,i)});return u`
    <div class="sh-groups-block">
      <div class="sh-groups-head">
        <span class="sh-subhead">${r.t("read_groups_label")}</span>
        <span class="sh-groups-head-right">
          <span class="mv-chip is-compact${K(z(N))}">
            ${P}
          </span>
          ${ee?u`
                  <button
                    type="button"
                    class="mv-chip sh-groups-toggle"
                    aria-expanded=${M?"true":"false"}
                    aria-controls=${G.length>0?H:d}
                    aria-label=${r.scopedUnitLabel(D,t.name)??d}
                    @click=${()=>e.onToggleReadGroups(t.key)}
                  >
                    <span>${D}</span>
                    <ha-icon
                      class="mv-disclosure-chevron ${M?"is-open":""}"
                      icon="mdi:chevron-down"
                      aria-hidden="true"
                    ></ha-icon>
                  </button>
                `:d}
        </span>
      </div>
      ${G.length>0?u`
              <div id=${H} class="sh-group-grid" role="list">
                ${G.map(F=>Is(F,t,s,r,n))}
              </div>
            `:d}
    </div>
  `}function Ks(e,t,s){let{host:n,data:r,roomNavigationEnabled:i,text:a}=e,{lang:o}=a,l=r.gateway?.connected===!1,c=L(t,l),p=V(t.navigation_path,i),h=ie(t.device_url),m=Ct(t,r.gateway),g=k(t.entities.connectivity)??k(t.entities.data_health)??k(t.entities.error_status),f=p||!!g||!!h,C=a.t("open_room"),S=a.common("open_details"),w=a.t("open_device");return u`
    <div id=${s} class="sh-unit-details">
      ${m?He({id:`unit:${t.key}`,primaryMessage:null,technicalDetail:null,pos:"start",expandedErrorDetails:e.expandedErrorDetails,text:a,onToggleErrorDetail:e.onToggleErrorDetail}):Le({id:`unit:${t.key}`,kind:t.last_room_error_kind,rawError:t.last_room_error,scope:"unit",fallbackKey:"last_room_error",pos:"start",scopeLabel:t.name,expandedErrorDetails:e.expandedErrorDetails,text:a,onToggleErrorDetail:e.onToggleErrorDetail})}

      ${Us(e,t,c,l)}
      ${Gs(e,t,r.gateway)}

      ${t.recent_writes.length>0?u`
              <div>
                <div class="sh-subhead">${a.t("writes_label")}</div>
                <div class="sh-writes-list" role="list">
                  ${t.recent_writes.map($=>{let I=Mt($.status,o),y=x($.last_error);return u`
                      <div class="sh-write-row" role="listitem">
                        <span>${Dt($.write_key,o)}</span>
                        <span class="mv-chip is-compact${K(z(I.tone))}">
                          ${I.label}
                        </span>
                        ${y?u`<span class="sh-write-err">${y}</span>`:d}
                      </div>
                    `})}
                </div>
              </div>
            `:d}

      ${f?u`
              <div class="sh-detail-actions">
                ${p?Q(n,t.navigation_path.trim(),"mdi:arrow-right",C,{resolveRelative:!0,ariaLabel:a.scopedUnitLabel(C,t.name)}):g?u`
                          <button
                            type="button"
                            class="mv-btn-secondary"
                            aria-label=${a.scopedUnitLabel(S,t.name)??d}
                            @click=${()=>le(n,g)}
                          >
                            <ha-icon icon="mdi:information-outline" aria-hidden="true"></ha-icon>
                            <span>${S}</span>
                          </button>
                        `:d}
                ${h?Q(n,h,"mdi:cog-outline",w,{ariaLabel:a.scopedUnitLabel(w,t.name)}):d}
              </div>
            `:d}
    </div>
  `}function Ps(e,t){let{data:s,expandedUnits:n,text:r}=e,{lang:i}=r,a=s.gateway?.connected===!1,o=L(t,a),l=$s[o],c=Ht(t),p=c!==null,h=j(t),m=a&&o==="offline"&&!h&&!p,g=m?"muted":o==="ok"&&p?c==="error"?"fault":"stale":o,f=m?"muted":l.tone,C=n.has(t.key),S=`sh-unit-panel-${te(t.key)}`,w=x(t.profile_label),I=[T(t.slave)?r.common("unit_address",{slave:_(t.slave,i)}):"",w].filter(Boolean).join(" \xB7 "),y=[];return v(t.rf_signal_strength)&&y.push(r.t("unit_rf_rssi",{rssi:_(t.rf_signal_strength,i)})),T(t.rf_last_seen_age_seconds)&&y.push(r.t("unit_rf_age",{age:At(t.rf_last_seen_age_seconds,i)})),u`
    <div class="sh-unit-item" role="listitem">
      <button
        type="button"
        class="sh-unit-summary"
        aria-expanded=${C?"true":"false"}
        aria-controls=${C?S:d}
        @click=${()=>e.onToggleUnit(t.key)}
      >
        <span class="sh-unit-left">
          <span class="sh-dot ${g}" aria-hidden="true"></span>
          <span class="sh-unit-text">
            <span class="sh-unit-name-line">
              <span class="sh-unit-name">${t.name}</span>
              ${I?u`<span class="sh-unit-slave">${I}</span>`:d}
            </span>
            ${y.length>0?u`<span class="sh-unit-sub">${y.join(" \xB7 ")}</span>`:d}
          </span>
        </span>

        <span class="sh-unit-right">
          ${o==="ok"&&p?u`<span class="mv-chip is-compact${K(c)}">${r.t("write_issue_badge")}</span>`:u`
                  ${o!=="fault"&&h?u`<span class="mv-chip is-compact is-error">${r.t("unit_fault_badge")}</span>`:d}
                  ${p?u`<span class="mv-chip is-compact${K(c)}">${r.t("write_issue_badge")}</span>`:d}
                  ${(o==="fault"||o==="unknown")&&t.data_health_stale===!0?u`<span class="mv-chip is-compact is-warn">${r.t("status_stale")}</span>`:d}
                  <span class="mv-chip is-compact${K(z(f))}">
                    ${r.resolveLabel(l)}
                  </span>
                `}
          <ha-icon
            class="sh-chevron ${C?"open":""}"
            icon="mdi:chevron-down"
            aria-hidden="true"
          ></ha-icon>
        </span>
      </button>

      ${C?Ks(e,t,S):d}
    </div>
  `}function Xt(e){let t=Ut(e.units,e.data.gateway?.connected===!1);return u`
    <section class="sh-section" aria-labelledby="sh-units-heading">
      <div class="sh-section-head">
        <h3 id="sh-units-heading" class="sh-section-title">${e.text.t("units_heading")}</h3>
      </div>
      <div class="sh-unit-list" role="list">
        ${t.map(s=>Ps(e,s))}
      </div>
    </section>
  `}function Zt(e){let{host:t,data:s,settingsPath:n,text:r}=e;return s.can_manage_gateway?u`
    <div class="sh-empty-onboarding">
      <div class="sh-empty-onboarding-head">
        <ha-icon icon="mdi:radio-tower" aria-hidden="true"></ha-icon>
        <h3 class="sh-empty-onboarding-title">${r.t("empty_units_title")}</h3>
      </div>
      <p class="sh-hint">${r.t("empty_units_settings_hint")}</p>
      ${n?Q(t,n,"mdi:cog-outline",r.t("open_gateway_settings_btn"),{resolveRelative:!0}):d}
    </div>
  `:ct(r.common("no_units"),"mdi:air-filter")}var Ds=1e4,Jt="system_health:cumulative",Qt="system_health:selftest",Ms={offline:{tone:"error",icon:"mdi:lan-disconnect",commonKey:"gateway_offline"},attention:{tone:"warn",icon:"mdi:alert-outline",cardKey:"status_attention"},initializing:{tone:"info",icon:"mdi:progress-clock",cardKey:"overall_initializing"},waiting:{tone:"info",icon:"mdi:clock-outline",cardKey:"status_waiting"},healthy:{tone:"ok",icon:"mdi:check-circle-outline",cardKey:"status_healthy"}},ts=[{field:"modbus_attempts_total",entityKey:"gateway_modbus_attempts_total",labelKey:"cumulative_attempts"},{field:"modbus_failures_total",entityKey:"gateway_modbus_failures_total",labelKey:"cumulative_failures"},{field:"link_recycles_total",entityKey:"gateway_link_recycles_total",labelKey:"cumulative_recycles"},{field:"failed_read_groups_total",entityKey:"gateway_failed_read_groups_total",labelKey:"cumulative_read_failures"},{field:"write_issues_total",entityKey:"gateway_write_issues_total",labelKey:"cumulative_write_issues"}];function Ie(e){return typeof e=="string"&&Number.isFinite(Date.parse(e))}function Ge(e,t){if(e.size===0)return e;let s=!1;for(let r of e)if(!t.has(r)){s=!0;break}if(!s)return e;let n=new Set;for(let r of e)t.has(r)&&n.add(r);return n}function As(e){return ts.some(t=>T(e[t.field]))}var es=class extends dt{constructor(){super({subscribeType:se.subscribeSystemHealth,fallbackType:se.systemHealth,initialConfig:{}});this._toggledUnits=new Set;this._cumulativeUserToggled=!1;this._lastEntryId=null;this._resetGen=0;this._selfTestGen=0;this._selfTestWasRunning=!1;this._selfTestUserCollapsedWhileRunning=!1;this._refreshClock=()=>{this._hasVisibleRelativeTimestamps()&&(this._nowMs=Date.now())};this._expandedUnits=new Set,this._expandedReadGroups=new Set,this._expandedErrorDetails=new Set,this._cumulativeExpanded=!1,this._resetting=!1,this._resetError=null,this._selfTestExpanded=!1,this._selfTestTarget=O,this._selfTestSubmitting=!1,this._selfTestError=null,this._nowMs=Date.now(),this._clock=new lt(this),this._resetConfirm=new ot(this,{isBusy:()=>this._resetting,onCancel:()=>{this._resetError=null}}),this._outsidePointer=new Ze(this),this._popoutPosition=new pt(this)}static{this._meta=Ae("meltem-system-health-card")}static{this.styles=[Fe,We,Be,Ve,Ye,je,Oe,Xe,qe,Ne,qt]}static{this.properties={_expandedUnits:{state:!0},_expandedReadGroups:{state:!0},_expandedErrorDetails:{state:!0},_cumulativeExpanded:{state:!0},_resetting:{state:!0},_resetError:{state:!0},_selfTestExpanded:{state:!0},_selfTestTarget:{state:!0},_selfTestSubmitting:{state:!0},_selfTestError:{state:!0},_nowMs:{state:!0}}}connectedCallback(){super.connectedCallback();let s=we(Jt,this);s!==null&&(this._cumulativeUserToggled=!0,this._cumulativeExpanded=s);let n=we(Qt,this);n!==null&&(this._selfTestExpanded=n),this._clock.ensure(this._refreshClock,Ds,{pauseWhenHidden:!0,onVisible:this._refreshClock}),this._refreshClock()}disconnectedCallback(){this._outsidePointer.stop(),this._popoutPosition.stop(),super.disconnectedCallback(),this._resetTransientResetState(),this._resetTransientSelfTestState(!1),this._clock.stop()}updated(s){super.updated(s),this._outsidePointer.sync(this._resetConfirm.isOpen&&!this._resetting,()=>this._resetConfirm.close(!1),n=>{let r=this.shadowRoot?.querySelector('.sh-confirm-anchor[data-menu="reset"]');return!!(r&&n.includes(r))}),this._popoutPosition.sync(this._resetConfirm.isOpen,()=>[{panel:this.shadowRoot?.querySelector(".sh-reset-confirm-popout"),preferredPlacement:"above"}])}_normalizeConfig(s){let n=ne(s.device_config_path),r=ne(s.settings_path);return{type:ne(s.type),show_header:_e(s.show_header),default_expand_diagnostics:_e(s.default_expand_diagnostics),room_navigation_enabled:_e(s.room_navigation_enabled),device_config_path:V(n,!0)?n:void 0,settings_path:V(r,!0)?r:void 0,language:ne(s.language)}}_onConfigChanged(s,n){let r=n.default_expand_diagnostics===!0;(!this._cumulativeUserToggled||r!==this._lastDefaultExpandDiag)&&(this._cumulativeExpanded=r,this._lastDefaultExpandDiag=r,this._cumulativeExpanded||(this._resetConfirm.close(!1),this._resetError=null))}_onHassChanged(s,n){n||(this._resetTransientResetState(),this._resetTransientSelfTestState(!1))}_resetTransientResetState(){this._resetGen+=1,this._resetting=!1,this._resetConfirm.close(!1),this._resetError=null}_resetTransientSelfTestState(s){this._selfTestGen+=1,this._selfTestSubmitting=!1,this._selfTestError=null,s&&(this._selfTestExpanded=!1,this._selfTestTarget=O,this._selfTestWasRunning=!1,this._selfTestUserCollapsedWhileRunning=!1)}_shouldRestoreConfirmFocus(){let s=this.shadowRoot?.activeElement??null;if(s!==null)return s.closest("#sh-reset-confirm-bar")!==null;let n=this.ownerDocument?.activeElement??null;return n===null||n===this.ownerDocument?.body||n===this}_onPayload(s){this._nowMs=Date.now();let n=s.found?x(s.entry_id):null,r=this._lastEntryId!==null&&n!==null&&n!==this._lastEntryId;if(n!==null&&(this._lastEntryId=n),(r||!s.found||!s.gateway)&&(this._resetTransientResetState(),this._resetTransientSelfTestState(!0),this._toggledUnits.clear(),this._expandedUnits.size>0&&(this._expandedUnits=new Set),this._expandedReadGroups.size>0&&(this._expandedReadGroups=new Set),this._expandedErrorDetails.size>0&&(this._expandedErrorDetails=new Set)),s.found&&s.gateway){let a=new Set(s.units.map(f=>f.key));this._selfTestTarget!==O&&!a.has(this._selfTestTarget)&&(this._selfTestTarget=O);let o=s.self_test;if(o?o.status==="running"?(this._selfTestWasRunning||(this._selfTestUserCollapsedWhileRunning=!1),this._selfTestUserCollapsedWhileRunning||(this._selfTestExpanded=!0),this._selfTestWasRunning=!0):(this._selfTestWasRunning=!1,this._selfTestUserCollapsedWhileRunning=!1):(this._selfTestExpanded=!1,this._selfTestError=null,this._selfTestWasRunning=!1,this._selfTestUserCollapsedWhileRunning=!1),this._toggledUnits.size>0)for(let f of Array.from(this._toggledUnits))a.has(f)||this._toggledUnits.delete(f);let l=Ge(this._expandedReadGroups,a);l!==this._expandedReadGroups&&(this._expandedReadGroups=l);let c=new Set(["gateway"]);for(let f of a)c.add(`unit:${f}`);let p=Ge(this._expandedErrorDetails,c);p!==this._expandedErrorDetails&&(this._expandedErrorDetails=p);let h=Ge(this._expandedUnits,a),m=h!==this._expandedUnits?new Set(h):null,g=s.gateway.connected===!1;for(let f of s.units)Lt(f,g)&&!this._toggledUnits.has(f.key)&&!h.has(f.key)&&(m??=new Set(h),m.add(f.key));m!==null&&(this._expandedUnits=m)}if(!!!(s.found&&s.gateway&&s.cumulative.any_enabled&&As(s.cumulative)&&k(s.cumulative.reset_button_entity_id))&&(this._resetError!==null&&(this._resetError=null),this._resetConfirm.isOpen)){let a=this._shouldRestoreConfirmFocus();this._resetConfirm.close(a)}}_hasVisibleRelativeTimestamps(){let s=this._widget.data;if(!s?.found||!s.gateway)return!1;if(Ie(s.gateway.last_answer_iso))return!0;if(this._expandedUnits.size===0)return!1;let n=s.gateway.connected===!1;for(let r of s.units){if(!this._expandedUnits.has(r.key))continue;if(Ie(r.last_successful_update))return!0;if(r.read_groups.length===0)continue;let{issueGroups:i}=me(r.read_groups),o=Ue(i)===r.read_groups.length,l=L(r,n),c=n||l==="offline"||l==="initializing"||o;if(c&&!this._expandedReadGroups.has(r.key))continue;let p=c||r.read_groups.length<=ve||this._expandedReadGroups.has(r.key);if(r.read_groups.some(h=>Ie(h.last_successful_read)&&(p||X(h).state!=="fresh")))return!0}return!1}_watchKey(){let s=this._widget.data;if(!s?.found)return"";let n=[...Object.values(s.gateway?.entities??{}),...Object.values(s.cumulative.entities),s.cumulative.reset_button_entity_id];for(let r of s.units)n.push(...Object.values(r.entities));return et(this._widget.hass?.states,n)}_t(s,n){return b(E,this._lang(),s,n)}_common(s,n){return b(B,this._lang(),s,n)}_resolveLabel(s){return s.commonKey!==void 0?this._common(s.commonKey):this._t(s.cardKey)}_scopedUnitLabel(s,n,r){let i=x(n);return i?`${s}${De(r)}${i}`:void 0}_textHelper(s){return{lang:s,t:(n,r)=>this._t(n,r),common:(n,r)=>this._common(n,r),resolveLabel:n=>this._resolveLabel(n),scopedUnitLabel:(n,r)=>this._scopedUnitLabel(n,r,s)}}_serverNow(){return this._widget.serverNowMs(this._nowMs)}_toggleUnit(s){this._toggledUnits.add(s);let n=new Set(this._expandedUnits);n.has(s)?n.delete(s):(n.add(s),this._nowMs=Date.now()),this._expandedUnits=n}_toggleReadGroups(s){let n=new Set(this._expandedReadGroups);n.has(s)?n.delete(s):(n.add(s),this._nowMs=Date.now()),this._expandedReadGroups=n}_toggleErrorDetail(s){let n=new Set(this._expandedErrorDetails);n.has(s)?n.delete(s):n.add(s),this._expandedErrorDetails=n}_openResetConfirm(){this._resetting||(this._resetError=null,this._resetConfirm.open("reset_counters",{open:".sh-confirm-cancel",returnPrimary:".sh-reset-trigger",returnFallback:".sh-cumulative-toggle"}))}_cancelResetConfirm(){if(this._resetting||!this._resetConfirm.isOpen)return;let s=this._shouldRestoreConfirmFocus();this._resetError=null,this._resetConfirm.close(s)}_dismissResetError(){let s=this.shadowRoot?.activeElement?.closest(".sh-reset-error")!==null;this._resetError=null,s&&ce(this,[".sh-confirm-submit",".sh-confirm-cancel",".sh-reset-trigger",".sh-cumulative-toggle"])}_toggleSelfTest(){let s=!this._selfTestExpanded;this._selfTestExpanded=s,xe(Qt,s,this),this._widget.data?.self_test?.status==="running"&&(this._selfTestUserCollapsedWhileRunning=!s),s||(this._selfTestError=null)}_dismissSelfTestError(){let s=this.shadowRoot?.activeElement?.closest(".sh-selftest-error")!==null;this._selfTestError=null,s&&ce(this,[".sh-selftest-cancel",".sh-selftest-start",".sh-selftest-toggle"])}async _startSelfTest(s){let n=this._widget.hass;if(!n||this._selfTestSubmitting)return;let r=++this._selfTestGen;this._selfTestSubmitting=!0,this._selfTestError=null;let i=x(s),a=this._lang(),o={type:se.startSelfTest,language:a};i&&(o.entry_id=i),this._selfTestTarget!==O&&(o.unit=this._selfTestTarget);try{if(await n.callWS(o),r!==this._selfTestGen||!this.isConnected)return;this._selfTestExpanded=!0,this._selfTestUserCollapsedWhileRunning=!1,W(this._t("selftest_toast_started"),{kind:"success",host:this,lang:a}),this._widget.isSubscribed||(this._widget.invalidateWatchKey(),this._widget.refresh())}catch(l){if(r!==this._selfTestGen||!this.isConnected)return;let c=oe(l,void 0,this._lang());this._selfTestError=c,W(c,{kind:"error",host:this,lang:this._lang()})}finally{r===this._selfTestGen&&(this._selfTestSubmitting=!1)}}async _cancelSelfTest(s){let n=this._widget.hass;if(!n||this._selfTestSubmitting)return;let r=++this._selfTestGen;this._selfTestSubmitting=!0,this._selfTestError=null;let i=x(s),a=this._lang(),o={type:se.cancelSelfTest,language:a};i&&(o.entry_id=i);try{if(await n.callWS(o),r!==this._selfTestGen||!this.isConnected)return;W(this._t("selftest_toast_cancelled"),{kind:"info",host:this,lang:a}),this._widget.isSubscribed||(this._widget.invalidateWatchKey(),this._widget.refresh())}catch(l){if(r!==this._selfTestGen||!this.isConnected)return;let c=oe(l,void 0,this._lang());this._selfTestError=c,W(c,{kind:"error",host:this,lang:this._lang()})}finally{r===this._selfTestGen&&(this._selfTestSubmitting=!1)}}async _confirmResetCounters(s){let n=this._widget.hass;if(!n||this._resetting)return;let r=++this._resetGen;this._resetting=!0,this._resetError=null;try{if(await nt(n,"button","press",{},{entity_id:s}),r!==this._resetGen||!this.isConnected)return;let i=this._shouldRestoreConfirmFocus();this._resetConfirm.close(i),this._resetError=null,W(this._t("reset_toast"),{kind:"success",host:this,lang:this._lang()}),this._widget.isSubscribed||(this._widget.invalidateWatchKey(),this._widget.refresh())}catch(i){if(r!==this._resetGen||!this.isConnected)return;let a=oe(i,void 0,this._lang());this._resetError=a,W(a,{kind:"error",host:this,lang:this._lang()}),this._resetConfirm.isOpen&&this._shouldRestoreConfirmFocus()&&ce(this,[".sh-confirm-submit",".sh-confirm-cancel"])}finally{r===this._resetGen&&(this._resetting=!1)}}_renderHeader(s,n){if(this._config.show_header===!1)return d;let r=Ms[s];return ht({icon:"mdi:heart-pulse",badgeTone:Gt(s),title:this._t("title"),heading:!0,trailing:R(this,{icon:r.icon,label:this._resolveLabel(r),tone:r.tone,entityId:s==="offline"?n.entities.gateway_connectivity:void 0})})}_renderResetControl(s){if(!s)return d;let n=this._resetConfirm.is("reset_counters");return u`
      <div class="sh-confirm-anchor" data-menu="reset">
        <button
          type="button"
          class="mv-btn-secondary sh-reset-trigger ${n?"is-active":""}"
          aria-expanded=${n?"true":"false"}
          aria-controls=${n?"sh-reset-confirm-bar":d}
          ?disabled=${this._resetting}
          aria-busy=${this._resetting?"true":d}
          @click=${()=>n?this._cancelResetConfirm():this._openResetConfirm()}
        >
          <ha-icon icon="mdi:restart" aria-hidden="true"></ha-icon>
          <span>${this._t("reset_counters_btn")}</span>
        </button>
        ${n?u`
                <div
                  id="sh-reset-confirm-bar"
                  class="mv-confirm-bar is-warn sh-reset-confirm-popout"
                  role="region"
                  aria-label=${this._t("reset_counters_btn")}
                  aria-describedby="sh-reset-confirm-prompt"
                  @keydown=${this._resetConfirm.handleKeydown}
                >
                  <span id="sh-reset-confirm-prompt">${this._t("reset_confirm_prompt")}</span>
                  <div class="mv-confirm-actions">
                    <button
                      type="button"
                      class="mv-btn-secondary sh-confirm-cancel"
                      ?disabled=${this._resetting}
                      @click=${()=>this._cancelResetConfirm()}
                    >
                      ${this._common("cancel")}
                    </button>
                    <button
                      type="button"
                      class="mv-btn-secondary is-danger sh-confirm-submit"
                      ?disabled=${this._resetting}
                      aria-busy=${this._resetting?"true":d}
                      @click=${()=>{this._confirmResetCounters(s)}}
                    >
                      ${this._t("reset_confirm_btn")}
                    </button>
                  </div>
                </div>
              `:d}
      </div>
    `}_renderCumulativeSection(s){let n=this._lang(),r=s.cumulative;if(!r.any_enabled)return d;let i=k(r.reset_button_entity_id),a=ge(r.period_started_at,n),o=ts.flatMap(l=>{let c=r[l.field];return T(c)?[{label:this._t(l.labelKey),value:c,entityId:Y(r.entities,l.entityKey)}]:[]});return u`
      <div class="mv-disclosure sh-disclosure">
        <button
          type="button"
          class="mv-disclosure-btn sh-cumulative-toggle"
          aria-expanded=${this._cumulativeExpanded?"true":"false"}
          aria-controls=${this._cumulativeExpanded?"sh-cumulative-panel":d}
          @click=${()=>{this._cumulativeUserToggled=!0,this._cumulativeExpanded=!this._cumulativeExpanded,xe(Jt,this._cumulativeExpanded,this),this._cumulativeExpanded||(this._resetConfirm.close(!1),this._resetError=null)}}
        >
          <span class="mv-disclosure-left">
            <ha-icon icon="mdi:counter" aria-hidden="true"></ha-icon>
            <span>${this._t("cumulative_title")}</span>
          </span>
          <span class="mv-disclosure-right">
            <span class="mv-chip is-compact is-info">${this._common("active")}</span>
            <ha-icon
              class="sh-chevron ${this._cumulativeExpanded?"open":""}"
              icon="mdi:chevron-down"
              aria-hidden="true"
            ></ha-icon>
          </span>
        </button>

        ${this._cumulativeExpanded?u`
                <div id="sh-cumulative-panel" class="mv-disclosure-body">
                  ${a!=="\u2014"?u`
                          <p class="sh-hint">
                            ${this._t("cumulative_since",{date:a})}
                          </p>
                        `:d}
                  ${o.length>0?u`
                          <div class="mv-kpi-grid sh-cum-grid">
                            ${o.map(l=>Z(this,l.label,_(l.value,n),"","muted",l.entityId))}
                          </div>
                        `:u`<p class="sh-hint">${this._t("cumulative_no_counters_hint")}</p>`}
                  ${o.length>0?this._renderResetControl(i??null):d}
                  ${he({content:this._resetError?pe(this._resetError,this._common("close"),()=>this._dismissResetError(),null):d,role:"alert",politeness:"assertive",extraClass:"sh-reset-error"})}
                </div>
              `:d}
      </div>
    `}_renderQuickLinks(s){let n=ie(s.repairs_url),r=ie(s.gateway?.device_url),i=ye(s.issue_report_url),a=[];if(n&&a.push({url:n,icon:"mdi:wrench-outline",label:this._t("link_repairs")}),r&&a.push({url:r,icon:"mdi:router-network",label:this._t("link_gateway")}),a.length===0&&!i)return d;let o=this._t("link_report_problem");return u`
      <div class="sh-links-footer">
        ${a.map(l=>Q(this,l.url,l.icon,l.label))}
        ${i?u`
                <a
                  class="mv-btn-secondary sh-report-issue-link"
                  href=${i}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="${o} (${this._common("opens_in_new_tab")})"
                >
                  <ha-icon icon="mdi:bug-outline" aria-hidden="true"></ha-icon>
                  <span>${o}</span>
                  <ha-icon
                    class="mv-ext-link-icon"
                    icon="mdi:open-in-new"
                    aria-hidden="true"
                  ></ha-icon>
                </a>
              `:d}
      </div>
    `}_renderDeviceConfigEntry(s){if(this._config.room_navigation_enabled===!1)return d;let n=this._config.device_config_path;if(!n||s.units.length===0)return d;let r=de(n,this);return u`
      <a
        class="sh-device-config-link"
        href=${r}
        @click=${i=>ue(i,n)}
      >
        <span class="sh-device-config-main">
          <span class="sh-device-config-badge" aria-hidden="true">
            <ha-icon icon="mdi:tune-variant" aria-hidden="true"></ha-icon>
          </span>
          <span class="sh-device-config-label">${this._t("link_device_config")}</span>
        </span>
        <ha-icon
          class="mv-drill-icon sh-device-config-chevron"
          icon="mdi:chevron-right"
          aria-hidden="true"
        ></ha-icon>
      </a>
    `}_renderFooter(s){let n=this._renderDeviceConfigEntry(s),r=this._renderQuickLinks(s);return n===d&&r===d?d:u`
      <div class="sh-footer">
        ${n}
        ${r}
      </div>
    `}render(){let s=this._lang(),{data:n,loading:r,error:i}=this._widget,a=n?.found?n.gateway:null;if(!n||!a)return _t({loading:r,hasData:!1,error:i,lang:s,skeletonHeights:[24,72,72],onRetry:this._widget.retry,emptyIcon:"mdi:heart-pulse",errorFirst:!0});let o=It(n),l=o==="healthy",c=this._textHelper(s),p=this._serverNow(),h=m=>{this._toggleErrorDetail(m)};return u`
      <ha-card>
        ${this._renderHeader(o,a)}
        ${ut(i,this._common("retry"),this._widget.retry,"sh-post-error")}
        <div class="sh-wrap">
          <div class="sh-col-gateway">
            ${Vt({host:this,gw:a,overallHealthy:l,units:n.units,showHeader:this._config.show_header!==!1,serverNowMs:p,expandedErrorDetails:this._expandedErrorDetails,text:c,onToggleErrorDetail:h})}
          </div>
          <div class="sh-col-units">
            ${n.units.length>0?Xt({host:this,data:n,units:n.units,roomNavigationEnabled:this._config.room_navigation_enabled,serverNowMs:p,expandedUnits:this._expandedUnits,expandedReadGroups:this._expandedReadGroups,expandedErrorDetails:this._expandedErrorDetails,text:c,onToggleUnit:m=>this._toggleUnit(m),onToggleReadGroups:m=>this._toggleReadGroups(m),onToggleErrorDetail:h}):Zt({host:this,data:n,settingsPath:this._config.settings_path,text:c})}
            ${Yt({data:n,expanded:this._selfTestExpanded,target:this._selfTestTarget,submitting:this._selfTestSubmitting,error:this._selfTestError,text:c,onToggle:()=>this._toggleSelfTest(),onTargetChange:m=>{this._selfTestTarget=m},onStart:m=>{this._startSelfTest(m)},onCancel:m=>{this._cancelSelfTest(m)},onDismissError:()=>this._dismissSelfTestError()})}
            ${this._renderCumulativeSection(n)}
          </div>
          ${this._renderFooter(n)}
        </div>
      </ha-card>
    `}};export{es as MeltemSystemHealthCard};
