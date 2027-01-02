// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as mt}from"./chunk-EL5Z7TQH.js";import{a as ft}from"./chunk-KEK3GS4B.js";import{c as tt,f as ke,g as Re,h as Ee,j as ie,k as fe,l as ut}from"./chunk-FXKLJPTE.js";import{$ as N,Aa as ye,B as Xe,Ba as L,C as Je,D as Qe,F as et,H as j,K as O,P as st,S as nt,V as rt,aa as S,b as We,ba as it,c,ca as ue,ea as Y,f as d,fa as ce,ga as _e,ha as he,ia as at,ka as pe,la as ot,ma as lt,oa as dt,pa as D,r as Be,ra as me,t as Ve,ua as ge,va as ct,w as je,wa as _t,x as Ye,y as qe,ya as ht,z as Ze,za as pt}from"./chunk-W6QFGIZO.js";import{d as Fe}from"./chunk-Y2RHQXOF.js";import{C as ne,F as re,a as w,c as H,d as se,e as Z,j as ze,l as _,m as Oe,n as Te,z as Ne}from"./chunk-25MXKWEI.js";var U={en:{title:"System & Modbus health",status_healthy:"All systems healthy",status_attention:"Attention needed",status_waiting:"Waiting for data",overall_initializing:"Initializing\u2026",gateway_heading:"Gateway & Modbus link",conn_connected:"Connected",conn_disconnected:"Disconnected",conn_unknown:"Waiting\u2026",transport_serial:"USB serial",transport_rtu_over_tcp:"RTU over TCP",transport_modbus_tcp:"Modbus TCP",kpi_units:"Units online",kpi_units_reported:"{reported} reported",kpi_response_time:"Response time",kpi_success_rate:"Success (5 min)",kpi_last_answer:"Last answer",chip_rf_load:"RF load: {value}",chip_rf_messages:"{count} RF messages/h",chip_uptime:"Uptime: {days} d",chip_backoff:"Retry delay: {seconds} s",chip_timeouts:"Timeouts: {count}",last_job_error:"Last polling error: {error}",err_serial_open:"Meltem gateway serial port cannot be opened. Check the USB cable and gateway power.",err_tcp_connect:"Cannot connect to the Meltem gateway over the network. Check the host, port, and network reachability.",err_gateway_timeout:"The Meltem gateway is not responding. Check the link and gateway power.",err_unit_timeout:"One or more ventilation units are not responding. Check unit power and RF reception.",err_unit_timeout_single:"This unit is not responding. Check its power supply and RF link.",err_read_quarantined:"Reads are temporarily paused after repeated errors.",err_modbus_error:"Modbus communication error during the last poll.",technical_details_show:"Technical details",technical_details_hide:"Hide technical details",units_heading:"Unit communication & read health",unit_status_ok:"Healthy",unit_status_offline:"Offline",unit_initializing:"Initializing\u2026",unit_fault_badge:"Fault",unit_rf_rssi:"{rssi} dBm",unit_rf_age:"RF {age}",fault_error_status:"Unit error",fault_rf_comm:"RF communication error",unit_chip_data_fresh:"Data fresh",unit_chip_data_stale:"Data stale",unit_chip_data_health:"Data health",unit_chip_updated:"Updated {age}",read_groups_label:"Read groups",read_groups_summary_ok:"{fresh}/{total} fresh",read_groups_summary_issues:"{issues} issues \xB7 {fresh}/{total} fresh",read_groups_summary_issues_one:"1 issue \xB7 {fresh}/{total} fresh",read_groups_show_all:"Show all {count} groups",read_groups_show_all_one:"Show 1 group",read_groups_hide_healthy:"Hide healthy groups",read_groups_all_stale:"All {total} read groups stale",read_groups_all_stale_one:"1 read group stale",read_groups_all_stale_gateway:"All {total} read groups stale (gateway disconnected)",read_groups_all_stale_gateway_one:"1 read group stale (gateway disconnected)",read_groups_gateway_offline_stale_one:"Gateway offline \xB7 1 stale",read_groups_gateway_offline_stale:"Gateway offline \xB7 {stale} stale",read_groups_gateway_offline_fresh:"Gateway offline \xB7 {fresh}/{total} fresh",read_groups_unit_offline_stale_one:"Unit offline \xB7 1 stale",read_groups_unit_offline_stale:"Unit offline \xB7 {stale} stale",read_groups_unit_offline_fresh:"Unit offline \xB7 {fresh}/{total} fresh",read_groups_initializing:"Initializing \xB7 {waiting} waiting",read_groups_initializing_one:"Initializing \xB7 1 waiting",read_groups_show_details:"Show details ({count})",read_groups_hide_details:"Hide details",group_flow_control:"Mode & targets",group_status:"Unit status",group_temperature:"Temperatures",group_air_quality:"Air quality",group_filter:"Filter",group_hours:"Operating hours",group_fan_hours:"Fan motor hours",group_control_settings:"Control settings",group_rf_last_seen:"RF last seen",group_rf_signal:"RF signal",group_fresh:"Fresh",group_retrying:"Retrying",group_unsupported:"Unsupported",group_failures:"{count} failed",writes_label:"Recent commands",write_control_setting:"Setting ({key})",write_external_input:"External input ({key})",write_device_setting:"Device setting ({key})",write_setting_humidity_starting_point:"Humidity starting point",write_setting_humidity_min_level:"Humidity minimum level",write_setting_humidity_max_level:"Humidity maximum level",write_setting_co2_starting_point:"CO\u2082 starting point",write_setting_co2_min_level:"CO\u2082 minimum level",write_setting_co2_max_level:"CO\u2082 maximum level",write_status_superseded:"Replaced",last_room_error:"Last read error: {error}",open_room:"Open room",open_device:"Device page",cumulative_title:"Cumulative diagnostics",cumulative_since:"Period since {date}",cumulative_attempts:"Modbus attempts",cumulative_failures:"Modbus failures",cumulative_recycles:"Link recycles",cumulative_read_failures:"Failed read groups",cumulative_write_issues:"Command issues",cumulative_no_counters_hint:"No cumulative counter sensors are enabled yet. Enable individual counter entities on the gateway device page.",reset_counters_btn:"Reset counters",reset_confirm_prompt:"Reset all persisted communication counters and start a new period?",reset_confirm_btn:"Reset now",reset_toast:"Cumulative diagnostic counters reset",link_repairs:"Repairs",link_gateway:"Gateway & diagnostics",link_device_config:"Device settings & schedules",link_report_problem:"Report a problem",selftest_title:"Unit self-test",selftest_hint:"Steps through 20, 50, and 80 m\xB3/h sequentially, checks measured airflow against tolerance, and restores the previous state automatically.",selftest_target_label:"Test scope",selftest_target_all:"All units sequentially",selftest_start_btn:"Start self-test",selftest_starting:"Starting\u2026",selftest_cancel_btn:"Cancel",selftest_cancelling:"Cancelling\u2026",selftest_toast_started:"Unit self-test started",selftest_toast_cancelled:"Cancelling self-test \u2014 restoring unit\u2026",selftest_status_running:"Running",selftest_status_cancelled:"Cancelled",selftest_status_failed:"Failed",selftest_progress_unit:"Testing {unit} ({done}/{total})",selftest_progress_step:"Testing {unit} \u2014 {step} ({target} m\xB3/h), unit {done}/{total}",selftest_verdict_pass:"Pass",selftest_verdict_warn:"Warning",selftest_verdict_fail:"Failed",selftest_verdict_skipped:"Skipped",selftest_verdict_aborted:"Aborted",selftest_restored:"Restored",selftest_restore_failed:"Restore failed",selftest_restore_error:"Restore error: {error}",selftest_col_step:"Step",selftest_col_target:"Target",selftest_col_supply:"Supply",selftest_col_extract:"Extract",selftest_col_result:"Result",selftest_table_caption:"Self-test step results for {unit}",selftest_last_run:"Last run: {date}",selftest_issue_hint:"This self-test summary is included automatically when you click \u201CReport a problem\u201D below.",selftest_offline_hint:"Connect the Meltem gateway to run a unit self-test.",selftest_initializing_hint:"Initial startup warmup is still running \u2014 wait briefly before starting the self-test for reliable results.",selftest_reason_unit_unavailable:"Unit unavailable",selftest_reason_frost_protection_active:"Frost protection active",selftest_reason_unit_fault_active:"Active unit fault",selftest_reason_intensive_active:"Intensive ventilation active",selftest_reason_state_unknown:"Current operating state unknown",selftest_reason_cancelled:"Cancelled by user",selftest_reason_write_failed:"Command write failed",selftest_reason_read_failed:"Airflow readback failed",selftest_reason_missing_measurement:"No airflow measurement",selftest_reason_tolerance_warning:"Outside normal tolerance",selftest_reason_tolerance_exceeded:"Airflow did not follow target",ago_just_now:"just now",ago_seconds:"{value} s ago",ago_minutes:"{value} min ago",ago_hours:"{value} h ago",ago_days:"{value} d ago",age_seconds:"{value} s",age_minutes:"{value} min",age_hours:"{value} h",age_days:"{value} d",status_stale:"Stale",device_fault:"Device fault",value_error:"Value error",write_issue_badge:"Write issue",empty_units_title:"No ventilation units paired yet",empty_units_settings_hint:"Your Meltem gateway is connected and ready. Pair your first unit under Settings \u2192 Advanced & gateway.",open_gateway_settings_btn:"Open gateway settings"},de:{title:"System- & Modbus-Status",status_healthy:"Alles in Ordnung",status_attention:"Pr\xFCfung erforderlich",status_waiting:"Warten auf Daten",overall_initializing:"Initialisiert\u2026",gateway_heading:"Gateway & Modbus-Verbindung",conn_connected:"Verbunden",conn_disconnected:"Getrennt",conn_unknown:"Wartet\u2026",transport_serial:"USB-seriell",transport_rtu_over_tcp:"RTU \xFCber TCP",transport_modbus_tcp:"Modbus TCP",kpi_units:"Ger\xE4te online",kpi_units_reported:"{reported} gemeldet",kpi_response_time:"Antwortzeit",kpi_success_rate:"Erfolg (5\xA0Min.)",kpi_last_answer:"Letzte Antwort",chip_rf_load:"Funklast: {value}",chip_rf_messages:"{count} Funknachrichten/h",chip_uptime:"Betriebszeit: {days}\xA0T.",chip_backoff:"Wartezeit: {seconds}\xA0s",chip_timeouts:"Timeouts: {count}",last_job_error:"Letzter Abfragefehler: {error}",err_serial_open:"Serielle Schnittstelle des Meltem-Gateways nicht erreichbar. USB-Verbindung und Stromversorgung pr\xFCfen.",err_tcp_connect:"Netzwerkverbindung zum Meltem-Gateway fehlgeschlagen. IP-Adresse, Port und Erreichbarkeit pr\xFCfen.",err_gateway_timeout:"Das Meltem-Gateway antwortet derzeit nicht. Verbindung und Stromversorgung pr\xFCfen.",err_unit_timeout:"Mindestens ein L\xFCftungsger\xE4t antwortet derzeit nicht. Stromversorgung und Funkverbindung pr\xFCfen.",err_unit_timeout_single:"Das Ger\xE4t antwortet derzeit nicht. Stromversorgung und Funkverbindung pr\xFCfen.",err_read_quarantined:"Abfragen sind nach wiederholten Fehlern kurzzeitig pausiert.",err_modbus_error:"Modbus-Kommunikationsfehler bei der letzten Abfrage.",technical_details_show:"Technische Details",technical_details_hide:"Technische Details ausblenden",units_heading:"Ger\xE4testatus & Lesegruppen",unit_status_ok:"OK",unit_status_offline:"Offline",unit_initializing:"Initialisiert\u2026",unit_fault_badge:"St\xF6rung",unit_rf_rssi:"{rssi}\xA0dBm",unit_rf_age:"Funk {age}",fault_error_status:"Ger\xE4tefehler",fault_rf_comm:"Funkfehler",unit_chip_data_fresh:"Daten aktuell",unit_chip_data_stale:"Daten veraltet",unit_chip_data_health:"Datenstatus",unit_chip_updated:"Aktualisiert {age}",read_groups_label:"Lesegruppen",read_groups_summary_ok:"{fresh}/{total} aktuell",read_groups_summary_issues:"{issues} Probleme \xB7 {fresh}/{total} aktuell",read_groups_summary_issues_one:"1 Problem \xB7 {fresh}/{total} aktuell",read_groups_show_all:"Alle {count} Gruppen anzeigen",read_groups_show_all_one:"1 Gruppe anzeigen",read_groups_hide_healthy:"Aktuelle Gruppen ausblenden",read_groups_all_stale:"Alle {total} Lesegruppen veraltet",read_groups_all_stale_one:"1 Lesegruppe veraltet",read_groups_all_stale_gateway:"Alle {total} Lesegruppen veraltet (Gateway getrennt)",read_groups_all_stale_gateway_one:"1 Lesegruppe veraltet (Gateway getrennt)",read_groups_gateway_offline_stale_one:"Gateway getrennt \xB7 1 veraltet",read_groups_gateway_offline_stale:"Gateway getrennt \xB7 {stale} veraltet",read_groups_gateway_offline_fresh:"Gateway getrennt \xB7 {fresh}/{total} aktuell",read_groups_unit_offline_stale_one:"Ger\xE4t offline \xB7 1 veraltet",read_groups_unit_offline_stale:"Ger\xE4t offline \xB7 {stale} veraltet",read_groups_unit_offline_fresh:"Ger\xE4t offline \xB7 {fresh}/{total} aktuell",read_groups_initializing:"Initialisiert \xB7 {waiting} wartend",read_groups_initializing_one:"Initialisiert \xB7 1 wartend",read_groups_show_details:"Details anzeigen ({count})",read_groups_hide_details:"Details ausblenden",group_flow_control:"Modus & Sollwerte",group_status:"Ger\xE4testatus",group_temperature:"Temperaturen",group_air_quality:"Luftqualit\xE4t",group_filter:"Filter",group_hours:"Betriebsstunden",group_fan_hours:"L\xFCfterstunden",group_control_settings:"Regelkurven",group_rf_last_seen:"Letzter Funkkontakt",group_rf_signal:"Funksignal",group_fresh:"Aktuell",group_retrying:"Neuer Versuch",group_unsupported:"Nicht unterst\xFCtzt",group_failures:"{count} Fehler",writes_label:"Letzte Befehle",write_control_setting:"Einstellung ({key})",write_external_input:"Steuereingang ({key})",write_device_setting:"Ger\xE4teeinstellung ({key})",write_setting_humidity_starting_point:"Feuchte-Startpunkt",write_setting_humidity_min_level:"Feuchte-Minimalstufe",write_setting_humidity_max_level:"Feuchte-Maximalstufe",write_setting_co2_starting_point:"CO\u2082-Startpunkt",write_setting_co2_min_level:"CO\u2082-Minimalstufe",write_setting_co2_max_level:"CO\u2082-Maximalstufe",write_status_superseded:"Ersetzt",last_room_error:"Letzter Lesefehler: {error}",open_room:"Raum \xF6ffnen",open_device:"Ger\xE4teseite",cumulative_title:"Kumulative Diagnosez\xE4hler",cumulative_since:"Zeitraum seit {date}",cumulative_attempts:"Modbus-Versuche",cumulative_failures:"Modbus-Fehler",cumulative_recycles:"Neuverbindungen",cumulative_read_failures:"Lesegruppen-Fehler",cumulative_write_issues:"Befehlsprobleme",cumulative_no_counters_hint:"Es sind noch keine kumulativen Z\xE4hlersensoren aktiviert. Einzelne Z\xE4hler-Entit\xE4ten auf der Gateway-Ger\xE4teseite aktivieren.",reset_counters_btn:"Z\xE4hler zur\xFCcksetzen",reset_confirm_prompt:"Alle gespeicherten Kommunikationsz\xE4hler zur\xFCcksetzen und neuen Zeitraum starten?",reset_confirm_btn:"Jetzt zur\xFCcksetzen",reset_toast:"Kumulative Diagnosez\xE4hler zur\xFCckgesetzt",link_repairs:"Reparaturen",link_gateway:"Gateway & Diagnose",link_device_config:"Ger\xE4teeinstellungen & Zeitprogramme",link_report_problem:"Problem melden",selftest_title:"Ger\xE4te-Selbsttest",selftest_hint:"F\xE4hrt nacheinander 20, 50 und 80\xA0m\xB3/h an, pr\xFCft den gemessenen Luftstrom gegen die Toleranz und stellt danach automatisch den vorherigen Zustand wieder her.",selftest_target_label:"Testumfang",selftest_target_all:"Alle Ger\xE4te nacheinander",selftest_start_btn:"Selbsttest starten",selftest_starting:"Wird gestartet\u2026",selftest_cancel_btn:"Abbrechen",selftest_cancelling:"Wird abgebrochen\u2026",selftest_toast_started:"Ger\xE4te-Selbsttest gestartet",selftest_toast_cancelled:"Selbsttest wird abgebrochen \u2013 Zustand wird wiederhergestellt\u2026",selftest_status_running:"L\xE4uft",selftest_status_cancelled:"Abgebrochen",selftest_status_failed:"Fehlgeschlagen",selftest_progress_unit:"{unit} wird gepr\xFCft ({done}/{total})",selftest_progress_step:"{unit} wird gepr\xFCft \u2013 {step} ({target}\xA0m\xB3/h), Ger\xE4t {done}/{total}",selftest_verdict_pass:"OK",selftest_verdict_warn:"Warnung",selftest_verdict_fail:"Fehler",selftest_verdict_skipped:"\xDCbersprungen",selftest_verdict_aborted:"Abgebrochen",selftest_restored:"Wiederhergestellt",selftest_restore_failed:"Wiederherstellung fehlgeschlagen",selftest_restore_error:"Fehler bei Wiederherstellung: {error}",selftest_col_step:"Stufe",selftest_col_target:"Soll",selftest_col_supply:"Zuluft",selftest_col_extract:"Abluft",selftest_col_result:"Ergebnis",selftest_table_caption:"Selbsttest-Schritte f\xFCr {unit}",selftest_last_run:"Letzter Test: {date}",selftest_issue_hint:"Dieser Selbsttest-Bericht wird beim Klick auf \u201EProblem melden\u201C unten automatisch angeh\xE4ngt.",selftest_offline_hint:"F\xFCr einen Ger\xE4te-Selbsttest muss das Meltem-Gateway verbunden sein.",selftest_initializing_hint:"Erst-Initialisierung l\xE4uft noch \u2013 f\xFCr zuverl\xE4ssige Ergebnisse kurz warten, bevor der Selbsttest gestartet wird.",selftest_reason_unit_unavailable:"Ger\xE4t nicht erreichbar",selftest_reason_frost_protection_active:"Frostschutz aktiv",selftest_reason_unit_fault_active:"Aktive Ger\xE4test\xF6rung",selftest_reason_intensive_active:"Intensivl\xFCftung aktiv",selftest_reason_state_unknown:"Aktueller Betriebszustand unbekannt",selftest_reason_cancelled:"Vom Benutzer abgebrochen",selftest_reason_write_failed:"Schreibbefehl fehlgeschlagen",selftest_reason_read_failed:"Luftstrom-R\xFCcklesung fehlgeschlagen",selftest_reason_missing_measurement:"Kein Luftstrom-Messwert",selftest_reason_tolerance_warning:"Au\xDFerhalb der Normaltoleranz",selftest_reason_tolerance_exceeded:"Luftstrom folgte dem Sollwert nicht",ago_just_now:"gerade eben",ago_seconds:"vor {value}\xA0s",ago_minutes:"vor {value}\xA0Min.",ago_hours:"vor {value}\xA0Std.",ago_days:"vor {value}\xA0T.",age_seconds:"{value}\xA0s",age_minutes:"{value}\xA0Min.",age_hours:"{value}\xA0Std.",age_days:"{value}\xA0T.",status_stale:"Veraltet",device_fault:"Ger\xE4test\xF6rung",value_error:"Messwertfehler",write_issue_badge:"Schreibfehler",empty_units_title:"Noch keine L\xFCftungsger\xE4te gekoppelt",empty_units_settings_hint:"Das Meltem-Gateway ist verbunden und bereit. Erstes Ger\xE4t unter Einstellungen \u2192 Erweitert & Gateway koppeln.",open_gateway_settings_btn:"Gateway-Einstellungen \xF6ffnen"}};var rs=98,is=90,as=5,gt=60,yt=3600,vt=86400,os=864e13,bt="control_setting:",wt="external_input:",xt="device_setting:",ls={dateStyle:"medium",timeStyle:"short"},ds=/\p{Cc}/u,St=3,us={low:1,medium:2,high:3},cs={low:20,medium:50,high:80},_s={low:"preset_low",medium:"preset_medium",high:"preset_high"},hs={pass:"ok",warn:"warn",fail:"error",aborted:"warn",skipped:"muted"},ps={pass:"selftest_verdict_pass",warn:"selftest_verdict_warn",fail:"selftest_verdict_fail",aborted:"selftest_verdict_aborted",skipped:"selftest_verdict_skipped"},fs={unit_unavailable:"selftest_reason_unit_unavailable",frost_protection_active:"selftest_reason_frost_protection_active",unit_fault_active:"selftest_reason_unit_fault_active",intensive_active:"selftest_reason_intensive_active",state_unknown:"selftest_reason_state_unknown",cancelled:"selftest_reason_cancelled",write_failed:"selftest_reason_write_failed",read_failed:"selftest_reason_read_failed",missing_measurement:"selftest_reason_missing_measurement",tolerance_warning:"selftest_reason_tolerance_warning",tolerance_exceeded:"selftest_reason_tolerance_exceeded"},ms=new Set(["rf_last_seen","rf_signal","device_fault","value_error","fan_hours"]),X={stale:{state:"stale",tone:"warn",isIssue:!0,isWarnRow:!0},retrying:{state:"retrying",tone:"warn",isIssue:!0,isWarnRow:!0},unsupported:{state:"unsupported",tone:"muted",isIssue:!1,isWarnRow:!1},waiting:{state:"waiting",tone:"muted",isIssue:!1,isWarnRow:!1},fresh:{state:"fresh",tone:"ok",isIssue:!1,isWarnRow:!1}},gs={seconds:"ago_seconds",minutes:"ago_minutes",hours:"ago_hours",days:"ago_days"},ys={seconds:"age_seconds",minutes:"age_minutes",hours:"age_hours",days:"age_days"},vs={flow_control:"group_flow_control",status:"group_status",temperature:"group_temperature",air_quality:"group_air_quality",filter:"group_filter",hours:"group_hours",fan_hours:"group_fan_hours",control_settings:"group_control_settings",rf_last_seen:"group_rf_last_seen",rf_signal:"group_rf_signal",device_fault:"device_fault",value_error:"value_error"},bs={flow:"airflow",intensive:"intensive"},ws={airflow_levels:"airflow",operation_mode:"operation_mode",preset_mode:"quick_mode",intensive:"intensive",time_program:"time_program"},xs={humidity_starting_point:"write_setting_humidity_starting_point",humidity_min_level:"write_setting_humidity_min_level",humidity_max_level:"write_setting_humidity_max_level",co2_starting_point:"write_setting_co2_starting_point",co2_min_level:"write_setting_co2_min_level",co2_max_level:"write_setting_co2_max_level"},Ss={external_input_level:"field_external_input_level",external_input_on_delay:"field_external_input_on_delay",external_input_run_on:"field_external_input_run_on"};function ae(e){return w(e)&&e>0}function F(e){return typeof e=="string"&&e.trim().length>0}function G(e,s){return Object.hasOwn(e,s)?e[s]:void 0}function Ts(e){return Number.isFinite(e)&&Math.abs(e)<=os}function Et(e){if(typeof e!="string")return null;let s=Date.parse(e);return Number.isFinite(s)?s:null}function Ct(e,s,t){return e<gt?S(U,s,t.seconds,{value:_(e,s)}):e<yt?S(U,s,t.minutes,{value:_(Math.floor(e/gt),s)}):e<vt?S(U,s,t.hours,{value:_(Math.floor(e/yt),s)}):S(U,s,t.days,{value:_(Math.floor(e/vt),s)})}var ks=new Set(["serial_open","tcp_connect","gateway_timeout"]),Rs={serial_open:"err_serial_open",tcp_connect:"err_tcp_connect",gateway_timeout:"err_gateway_timeout",unit_timeout:"err_unit_timeout",read_quarantined:"err_read_quarantined",modbus_error:"err_modbus_error"};function Tt(e){return e!=null&&ks.has(e)}function $t(e,s){return e==null?null:e==="unit_timeout"&&s==="unit"?"err_unit_timeout_single":G(Rs,e)??null}function Ht(e,s){let t=s?.connected===!1;if(s?.connected===!0&&K(e,t)==="ok"&&Tt(e.last_room_error_kind))return!0;if(!t)return!1;if(Tt(e.last_room_error_kind))return!0;let n=F(e.last_room_error)?e.last_room_error.trim():"";if(!n)return!1;let r=F(s.last_job_error)?s.last_job_error.trim():"";return r&&n===r?!0:e.last_room_error_kind==null&&n.toLowerCase().includes("lost the meltem gateway")}function Lt(e,s,t){let n=F(e.last_error)?e.last_error.trim():"";if(!n)return!1;let r=t?.connected===!1;if(r)return!1;let o=K(s,r);if(o==="offline"||o==="initializing")return!1;let i=F(s.last_room_error)?s.last_room_error.trim():"";if(i&&n===i)return!1;let l=F(t?.last_job_error)?t.last_job_error.trim():"";return!(l&&n===l)}function B(e){return e.error_status===!0||e.device_fault===!0||e.value_error_status===!0||e.rf_comm_status===!0}function ve(e){return e.recent_writes.some(s=>st(s.status))}function Ut(e){let s=!1;for(let t of e.recent_writes){if(t.status==="failed")return"error";(t.status==="mismatch"||t.status==="unconfirmed")&&(s=!0)}return s?"warn":null}function Es(e,s=!1){let t=K(e,s);return t==="offline"||t==="fault"||t==="stale"||B(e)||ve(e)||e.data_health_stale===!0}function It(e,s=!1){return s?B(e)||ve(e):Es(e,!1)}function kt(e,s=!1){let t=K(e,s);return t==="offline"?0:t==="fault"||B(e)?1:ve(e)?2:t==="stale"||e.data_health_stale===!0?3:t==="unknown"||t==="initializing"?4:5}function Kt(e,s=!1){return[...e].sort((t,n)=>kt(t,s)-kt(n,s))}function Pt(e){let s=e.gateway;if(!s)return"waiting";if(s.connected===!1)return"offline";let t=!1,n=!1;for(let a of e.units){if(ve(a))return"attention";let u=K(a,!1);if(u!=="ok"){if(u==="initializing"&&!B(a)&&a.data_health_stale!==!0){n=!0;continue}if(u==="unknown"&&!B(a)&&a.data_health_stale!==!0){t=!0;continue}return"attention"}}let r=Ce(s.request_success_rate),o=r==="warn"||r==="error",i=w(s.reported_device_count)&&w(s.configured_unit_count)&&s.reported_device_count!==s.configured_unit_count,l=s.initializing===!0&&!ae(s.backoff_seconds);return ae(s.backoff_seconds)||!l&&ae(s.consecutive_timeouts)||F(s.last_job_error)||s.last_job_error_kind!=null||!l&&o||i?"attention":s.initializing===!0||n?"initializing":s.connected===null||t?"waiting":"healthy"}function Gt(e){switch(e){case"offline":return"error";case"attention":return"warn";case"initializing":case"waiting":return"info";case"healthy":return"primary"}}function Ce(e){return w(e)?e>=rs?"ok":e>=is?"warn":"error":"muted"}function K(e,s=!1){return e.connectivity===!1?"offline":e.available?B(e)?"fault":e.data_health_stale===!0?"stale":"ok":!s&&e.initializing===!0?"initializing":e.connectivity===null?"unknown":"offline"}function J(e){if(e.stale===!0)return X.stale;let s=ae(e.consecutive_failures)||F(e.last_error);return e.stale===!1?s?X.retrying:X.fresh:s?ms.has(e.group)&&!F(e.last_successful_read)&&F(e.last_attempt)?X.unsupported:X.retrying:X.waiting}function be(e){let s=[],t=[],n=[],r=[];for(let o of e){let i=J(o);i.isIssue?s.push(o):i.state==="fresh"?n.push(o):i.state==="unsupported"?r.push(o):t.push(o)}return{issueGroups:s,waitingGroups:t,healthyGroups:n,unsupportedGroups:r}}function Dt(e){switch(e){case"rtu_over_tcp":return"transport_rtu_over_tcp";case"modbus_tcp":return"transport_modbus_tcp";default:return"transport_serial"}}function Mt(e,s){let t=G(bs,e);if(t)return S(j,s,t);let n=G(vs,e);return n?S(U,s,n):e}function At(e,s){let t=G(ws,e);if(t)return S(j,s,t);if(e.startsWith(bt)){let n=e.slice(bt.length).trim();if(!n)return e;let r=G(xs,n),o=r?S(U,s,r):n;return S(U,s,"write_control_setting",{key:o})}if(e.startsWith(wt)){let n=e.slice(wt.length).trim();if(!n)return e;let r=G(Ss,n),o=r?S(j,s,r):n;return S(U,s,"write_external_input",{key:o})}if(e.startsWith(xt)){let n=e.slice(xt.length).trim();if(!n)return e;let r=mt[N(s)],o=Z(r,`field_${n}`)??n;return S(U,s,"write_device_setting",{key:o})}return e}function zt(e,s){if(e==="superseded")return{label:S(U,s,"write_status_superseded"),tone:"muted"};let t=nt(e,null,it(j,s),{showConfirmed:!0});if(!t)return{label:e,tone:"muted"};let n=e==="unverifiable"||t.tone==="neutral"?"muted":t.tone;return{label:t.label,tone:n}}function oe(e,s,t){if(!Ts(s))return"\u2014";let n=Et(e);if(n===null)return"\u2014";let r=Math.max(0,Math.round((s-n)/1e3));return r<as?S(U,t,"ago_just_now"):Ct(r,t,gs)}function Ot(e,s){if(!w(e)||e<0)return"\u2014";let t=Math.round(e)||0;return Ct(t,s,ys)}function we(e,s){let t=Et(e);return t===null?"\u2014":Ne(t,ls,s)}function le(e){if(typeof e!="string"||ds.test(e))return null;let s=e.trim();if(!s||s.includes("\\")||!s.startsWith("https://"))return null;let t;try{t=new URL(s)}catch{return null}return t.protocol!=="https:"||t.hostname!=="github.com"||t.username!==""||t.password!==""?null:s}var Cs=new Set(["template","labels","projects","assignees"]),Rt=3e3;function Nt(e){let s;try{s=new URL(e)}catch{return""}let t=[];for(let[r,o]of s.searchParams.entries()){let i=r.trim(),l=o.trim();!i||!l||Cs.has(i.toLowerCase())||t.push(i==="body"?l:`${i}: ${l}`)}let n=t.join(`

`).trim();return n.length<=Rt?n:`${n.slice(0,Rt).trimEnd()}\u2026`}function Ft(e){return e.status==="running"?"info":e.status==="failed"?"error":e.status==="cancelled"?e.units.some(s=>s.verdict==="fail"||!s.restored)?"error":"warn":e.status==="completed"&&e.units.length>0?e.units.some(s=>s.verdict==="fail"||!s.restored)?"error":e.units.some(s=>s.verdict==="warn"||s.verdict==="aborted")?"warn":e.units.every(s=>s.verdict==="skipped")?"muted":"ok":null}function Wt(e){return e.status==="running"?"selftest_status_running":e.status==="failed"?"selftest_status_failed":e.status==="cancelled"?"selftest_status_cancelled":e.status==="completed"&&e.units.length>0?e.units.some(s=>s.verdict==="fail"||!s.restored)?"selftest_verdict_fail":e.units.some(s=>s.verdict==="warn"||s.verdict==="aborted")?"selftest_verdict_warn":e.units.every(s=>s.verdict==="skipped")?"selftest_verdict_skipped":"selftest_verdict_pass":null}function $e(e){return G(hs,e)??"muted"}function He(e){return G(ps,e)??"selftest_verdict_skipped"}function Le(e){return G(_s,e)??"preset_low"}function Bt(e){return G(cs,e)??0}function xe(e,s=0){let t=ae(e.total_units)?Math.trunc(e.total_units):1,n=t*St,r=w(e.completed_units)?Math.max(0,Math.min(t,Math.trunc(e.completed_units))):0,o=e.current_step?G(us,e.current_step)??0:0,i=Math.min(n,r*St+o),l=w(s)?Math.max(0,Math.trunc(s)):0,a=Math.min(n,Math.max(i,l)),u=Math.min(t,r+1);return{completedSteps:a,totalSteps:n,currentUnitIndex:u}}function Ue(e){if(typeof e!="string")return null;let s=e.trim();return s?G(fs,s)??null:null}function Vt(e,s){if(!w(e))return"";let t=Math.round(e)||0;return t===0?_(0,s):t>0?`+${_(t,s)}`:`\u2212${_(Math.abs(t),s)}`}function jt(e){return!e||e.status==="running"?!1:e.units.some(s=>s.verdict==="warn"||s.verdict==="fail"||s.verdict==="aborted"||!s.restored)}function C(e){return w(e)&&e>=0}function ee(e){return w(e)&&e>0}function x(e){return typeof e!="string"?null:e.trim()||null}function de(e){return Y(e,!1)?e.trim():null}function W(e){return e==="muted"?void 0:e}function Ie(e){return e===!0?{icon:"mdi:lan-connect",textKey:"conn_connected"}:e===!1?{icon:"mdi:lan-disconnect",textKey:"conn_disconnected"}:{icon:"mdi:lan-pending",textKey:"conn_unknown"}}function te(e,s,t,n,r){let o=r?.resolveRelative?ce(s,e):s;return c`
    <a
      class="mv-btn-secondary"
      href=${o}
      aria-label=${r?.ariaLabel||d}
      @click=${i=>_e(i,s)}
    >
      <ha-icon icon=${t} aria-hidden="true"></ha-icon>
      <span>${n}</span>
    </a>
  `}function Q(e,s,t,n,r,o){let i=r==="warn"?" is-warn":r==="error"?" is-error":"",a=c`
    <span class="sh-kpi-label">${s}</span>
    <span class="sh-kpi-val-row">
      ${r==="ok"||r==="warn"||r==="error"?c`<span class="sh-kpi-dot ${r}" aria-hidden="true"></span>`:d}
      <span class="mv-kpi-val">${t}</span>
    </span>
    ${n?c`<span class="sh-kpi-sub">${n}</span>`:d}
  `,u=H(o);return u?c`
      <button
        type="button"
        class="mv-kpi-tile${i}"
        @click=${()=>ue(e,u)}
      >
        ${a}
      </button>
    `:c`<div class="mv-kpi-tile${i}">${a}</div>`}function Ke(e){let{id:s,primaryMessage:t,technicalDetail:n,pos:r,scopeLabel:o,text:i}=e,l=!!n&&e.expandedErrorDetails.has(s),a=`sh-tech-detail-${se(s)}`,u=l?i.t("technical_details_hide"):i.t("technical_details_show"),p=o?i.scopedUnitLabel(u,o):void 0;return c`
    <div class="sh-callout-stack ${t?"":`is-empty is-${r}`}">
      <div
        class="mv-live-region sh-callout-live ${t?"":"is-empty"}"
        role="status"
        aria-live="polite"
      >
        ${t?ye({severity:"warning",icon:"mdi:alert-outline",title:t,extraClass:"sh-callout"}):d}
      </div>
      ${t&&n?c`
              <button
                type="button"
                class="mv-chip sh-tech-toggle"
                aria-expanded=${l?"true":"false"}
                aria-controls=${l?a:d}
                aria-label=${p??d}
                @click=${()=>e.onToggleErrorDetail(s)}
              >
                <span>${u}</span>
                <ha-icon
                  class="mv-disclosure-chevron ${l?"is-open":""}"
                  icon="mdi:chevron-down"
                  aria-hidden="true"
                ></ha-icon>
              </button>
              ${l?c`<div id=${a} class="sh-tech-detail">${n}</div>`:d}
            `:d}
    </div>
  `}function Pe(e){let s=x(e.rawError),t=$t(e.kind,e.scope),n=null,r=null;return t?(n=e.text.t(t),r=s&&s!==n?s:null):s&&(n=e.text.t(e.fallbackKey,{error:s})),Ke({id:e.id,primaryMessage:n,technicalDetail:r,pos:e.pos,scopeLabel:e.scopeLabel,expandedErrorDetails:e.expandedErrorDetails,text:e.text,onToggleErrorDetail:e.onToggleErrorDetail})}function $s(e,s,t){let{lang:n}=t,r=[];return C(s.rf_load_current_hour)&&r.push(L(e,{icon:"mdi:radio-tower",label:t.t("chip_rf_load",{value:Te(s.rf_load_current_hour,2,n)}),entityId:s.entities.gateway_rf_load_current_hour})),C(s.rf_messages_current_hour)&&r.push(L(e,{icon:"mdi:message-processing-outline",label:t.t("chip_rf_messages",{count:_(s.rf_messages_current_hour,n)}),entityId:s.entities.gateway_rf_messages_current_hour})),ee(s.backoff_seconds)&&r.push(L(e,{icon:"mdi:clock-alert-outline",label:t.t("chip_backoff",{seconds:_(Math.max(1,Math.round(s.backoff_seconds)),n)}),tone:"warn"})),ee(s.consecutive_timeouts)&&r.push(L(e,{icon:"mdi:alert-outline",label:t.t("chip_timeouts",{count:_(s.consecutive_timeouts,n)}),tone:"warn"})),r.length>0?c`<div class="sh-chip-row">${r}</div>`:d}function Yt(e){let{host:s,gw:t,overallHealthy:n,units:r,showHeader:o,serverNowMs:i,text:l}=e,{lang:a}=l,u=t.connected===!1,p=o&&u,h=Ie(t.connected),m=t.connected===!0?n?"subtle":"ok":u?"error":"info",f=u?"muted":Ce(t.request_success_rate),g=C(t.configured_unit_count)&&C(t.available_unit_count),b=r.some(V=>{let Ae=K(V,u);return Ae==="offline"||Ae==="fault"}),y=!u&&t.initializing===!0&&!b,T=u||!g||t.configured_unit_count===0?"muted":t.available_unit_count<t.configured_unit_count?y?"muted":"warn":"ok",R=g?`${_(t.available_unit_count,a)}/${_(t.configured_unit_count,a)}`:"\u2014",P=g&&C(t.reported_device_count)&&t.reported_device_count!==t.configured_unit_count?l.t("kpi_units_reported",{reported:_(t.reported_device_count,a)}):"",k=C(t.mean_response_time_ms)?`${_(t.mean_response_time_ms,a)}\xA0ms`:"\u2014",q=Te(t.request_success_rate,0,a),M=oe(t.last_answer_iso,i,a),E=C(t.uptime_days),v=E?l.t("chip_uptime",{days:ze(t.uptime_days,1,a)}):"",$=H(t.entities.gateway_last_answer)??(E?H(t.entities.gateway_uptime):null),I=lt(t,a),A=ot(t.clock_status);return c`
    <section class="sh-section" aria-labelledby="sh-gateway-heading">
      <div class="sh-section-head">
        <div class="sh-section-title-group">
          <h3 id="sh-gateway-heading" class="sh-section-title">${l.t("gateway_heading")}</h3>
          ${I?c`<span class="sh-gw-hw-sub">${I}</span>`:d}
        </div>
        <div class="sh-gateway-head-badges">
          <span class="mv-chip is-muted">
            ${l.t(Dt(t.connection_type))}
          </span>
          ${A?L(s,{icon:A.icon,label:l.common(A.labelKey),tone:A.tone==="ok"&&n?"subtle":A.tone}):d}
          ${p?d:L(s,{icon:h.icon,label:l.t(h.textKey),entityId:t.entities.gateway_connectivity,tone:m})}
        </div>
      </div>

      <div class="mv-kpi-grid sh-kpi-grid">
        ${Q(s,l.t("kpi_units"),R,P,T,t.entities.gateway_connected_devices)}
        ${Q(s,l.t("kpi_response_time"),k,"","muted",t.entities.gateway_response_time)}
        ${Q(s,l.t("kpi_success_rate"),q,"",f,t.entities.gateway_success_rate)}
        ${Q(s,l.t("kpi_last_answer"),M,v,"muted",$??void 0)}
      </div>

      ${$s(s,t,l)}
      ${Pe({id:"gateway",kind:t.last_job_error_kind,rawError:t.last_job_error,scope:"gateway",fallbackKey:"last_job_error",pos:"end",scopeLabel:l.t("gateway_heading"),expandedErrorDetails:e.expandedErrorDetails,text:l,onToggleErrorDetail:e.onToggleErrorDetail})}
    </section>
  `}var z="__all__";function qt(e,s,t){if(!w(e))return"\u2014";let n=_(e,t),r=w(s)&&Math.round(s)!==0?Vt(s,t):"";return r?c`${n} <span class="sh-selftest-dev">(${r})</span>`:n}function Hs(e,s){let{lang:t}=s,n=s.common(Le(e.step)),r=`${_(e.target_airflow,t)}\xA0${s.common("m3h_unit")}`,o=$e(e.verdict),i=s.t(He(e.verdict)),l=Ue(e.detail),a=l?s.t(l):x(e.detail)??"";return c`
    <tr>
      <td>${n}</td>
      <td>${r}</td>
      <td>${qt(e.supply_measured,e.supply_deviation,t)}</td>
      <td>${qt(e.extract_measured,e.extract_deviation,t)}</td>
      <td>
        <span
          class="mv-chip is-compact${D(W(o))}"
          title=${a||d}
        >
          ${i}
        </span>
      </td>
    </tr>
  `}function Ls(e,s){let{lang:t}=s,n=$e(e.verdict),r=s.t(He(e.verdict)),o=C(e.slave)?s.common("unit_address",{slave:_(e.slave,t)}):"",i=x(e.skip_reason)??x(e.abort_reason),l=Ue(i),a=l?s.t(l):i,u=x(e.restore_error);return c`
    <div class="sh-selftest-unit" role="listitem">
      <div class="sh-selftest-unit-head">
        <span class="sh-selftest-unit-name-line">
          <span class="sh-unit-name">${e.name}</span>
          ${o?c`<span class="sh-unit-slave">${o}</span>`:d}
        </span>
        <span class="sh-selftest-unit-badges">
          <span class="mv-chip is-compact${D(W(n))}">
            ${r}
          </span>
          ${e.verdict!=="skipped"?c`
                  <span class="mv-chip is-compact${e.restored?" is-muted":" is-error"}">
                    ${s.t(e.restored?"selftest_restored":"selftest_restore_failed")}
                  </span>
                `:d}
        </span>
      </div>

      ${a?c`<p class="sh-hint sh-selftest-reason">${a}</p>`:d}
      ${u?c`
              <p class="sh-hint sh-selftest-restore-err">
                ${s.t("selftest_restore_error",{error:u})}
              </p>
            `:d}

      ${e.steps.length>0?c`
              <div
                class="sh-selftest-table-wrap"
                role="region"
                tabindex="0"
                aria-label=${s.t("selftest_table_caption",{unit:e.name})}
              >
                <table class="sh-selftest-table">
                  <caption class="mv-sr-only">
                    ${s.t("selftest_table_caption",{unit:e.name})}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">${s.t("selftest_col_step")}</th>
                      <th scope="col">${s.t("selftest_col_target")}</th>
                      <th scope="col">${s.t("selftest_col_supply")}</th>
                      <th scope="col">${s.t("selftest_col_extract")}</th>
                      <th scope="col">${s.t("selftest_col_result")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${e.steps.map(p=>Hs(p,s))}
                  </tbody>
                </table>
              </div>
            `:d}
    </div>
  `}function Us(e,s,t,n){let{lang:r}=n,o=e.current_room_key?s.find(a=>a.key===e.current_room_key):void 0,i=x(o?.name)??x(e.current_room_key),l=ee(e.total_units)?Math.trunc(e.total_units):1;return i&&e.current_step?n.t("selftest_progress_step",{unit:i,step:n.common(Le(e.current_step)),target:_(Bt(e.current_step),r),done:_(t,r),total:_(l,r)}):i?n.t("selftest_progress_unit",{unit:i,done:_(t,r),total:_(l,r)}):n.t("selftest_status_running")}function Is(e,s,t){let n=N(t)==="de",r=e!==z?s.find(a=>a.key===e):void 0;if(r){let a=x(r.name)??r.key;return n?`Selbsttest f\xFCr ${a} starten (~2\xA0Min.)? L\xFCfter laufen kurz auf 80\xA0m\xB3/h hoch und stellen sich danach automatisch wieder her.`:`Run self-test for ${a} (~2 min)? Fans will briefly ramp up to 80 m\xB3/h and restore automatically.`}let o=Math.max(1,s.length),i=_(o*2,t),l=_(o,t);return o===1?n?`Selbsttest f\xFCr 1 Ger\xE4t starten (~${i}\xA0Min.)? L\xFCfter laufen kurz auf 80\xA0m\xB3/h hoch und stellen sich danach automatisch wieder her.`:`Run self-test for 1 unit (~${i} min)? Fans will briefly ramp up to 80 m\xB3/h and restore automatically.`:n?`Selbsttest f\xFCr alle ${l} Ger\xE4te starten (~${i}\xA0Min.)? L\xFCfter laufen nacheinander kurz auf 80\xA0m\xB3/h hoch und stellen sich danach automatisch wieder her.`:`Run self-test for all ${l} units (~${i} min)? Fans will briefly ramp up to 80 m\xB3/h one by one and restore automatically.`}function Zt(e){let{data:s,expanded:t,target:n,confirming:r,highWaterSteps:o,submitting:i,error:l,text:a}=e,u=s.self_test;if(!u)return d;if(s.units.length===0&&u.units.length===0)return d;let{lang:p}=a,h=u.status==="running",m=pe(s.pairing),f=s.gateway?.connected===!1,g=!f&&s.gateway?.initializing===!0,b=Wt(u),y=Ft(u),T=[...s.units].sort((v,$)=>(w(v.slave)?v.slave:0)-(w($.slave)?$.slave:0)),R=h?xe(u,o):null,P=R?Us(u,s.units,R.currentUnitIndex,a):"",k=we(u.finished_at??u.started_at,p),q=jt(u)&&!!le(s.issue_report_url),M=!u.can_run||i||f||g||m,E=r&&!h&&!M;return c`
    <div class="mv-disclosure sh-disclosure">
      <button
        type="button"
        class="mv-disclosure-btn sh-selftest-toggle"
        aria-expanded=${t?"true":"false"}
        aria-controls=${t?"sh-selftest-panel":d}
        @click=${e.onToggle}
      >
        <span class="mv-disclosure-left">
          <ha-icon icon="mdi:check-decagram-outline" aria-hidden="true"></ha-icon>
          <span>${a.t("selftest_title")}</span>
        </span>
        <span class="mv-disclosure-right">
          ${b?c`
                  <span class="mv-chip is-compact${D(W(y??void 0))}">
                    ${a.t(b)}
                  </span>
                `:d}
          <ha-icon
            class="sh-chevron ${t?"open":""}"
            icon="mdi:chevron-down"
            aria-hidden="true"
          ></ha-icon>
        </span>
      </button>

      ${t?c`
              <div id="sh-selftest-panel" class="mv-disclosure-body">
                <p class="sh-hint">${a.t("selftest_hint")}</p>
                ${f&&!h?c`<p class="sh-hint">${a.t("selftest_offline_hint")}</p>`:g&&!h?ye({severity:"info",icon:"mdi:progress-clock",title:a.t("selftest_initializing_hint")}):d}
                <div class="sh-selftest-controls">
                  <label class="sh-selftest-label" for="sh-selftest-target">
                    ${a.t("selftest_target_label")}
                  </label>
                  <div class="sh-selftest-control-row">
                    <select
                      id="sh-selftest-target"
                      class="mv-select sh-selftest-select"
                      .value=${n}
                      ?disabled=${h||i||s.units.length===0}
                      @change=${v=>{let $=v.currentTarget,I=$.value||z;e.onTargetChange(I),$.value!==I&&($.value=I)}}
                    >
                      <option
                        value=${z}
                        ?selected=${n===z}
                      >
                        ${a.t("selftest_target_all")}
                      </option>
                      ${T.map(v=>{let $=C(v.slave)?` (${a.common("unit_address",{slave:_(v.slave,p)})})`:"";return c`
                          <option value=${v.key} ?selected=${n===v.key}>
                            ${v.name}${$}
                          </option>
                        `})}
                    </select>
                    ${h?c`
                            <button
                              type="button"
                              class="mv-btn-secondary is-danger sh-selftest-cancel"
                              ?disabled=${i}
                              aria-busy=${i?"true":d}
                              @click=${()=>e.onCancel(s.entry_id)}
                            >
                              <ha-icon icon="mdi:stop-circle-outline" aria-hidden="true"></ha-icon>
                              <span>
                                ${a.t(i?"selftest_cancelling":"selftest_cancel_btn")}
                              </span>
                            </button>
                          `:c`
                            <button
                              type="button"
                              class="mv-btn-secondary sh-selftest-start ${E?"is-active":""}"
                              aria-expanded=${E?"true":"false"}
                              aria-controls=${E?"sh-selftest-confirm-bar":d}
                              ?disabled=${M}
                              aria-busy=${i?"true":d}
                              @click=${()=>E?e.onCancelConfirm():e.onRequestStart()}
                            >
                              <ha-icon icon="mdi:play-circle-outline" aria-hidden="true"></ha-icon>
                              <span>
                                ${a.t(i?"selftest_starting":"selftest_start_btn")}
                              </span>
                            </button>
                          `}
                  </div>
                </div>

                ${E?c`
                        <div
                          id="sh-selftest-confirm-bar"
                          class="mv-confirm-bar is-warn sh-selftest-confirm"
                          role="region"
                          aria-label=${a.t("selftest_start_btn")}
                          aria-describedby="sh-selftest-confirm-prompt"
                          @keydown=${e.onConfirmKeydown}
                        >
                          <span id="sh-selftest-confirm-prompt">
                            ${Is(n,T,p)}
                          </span>
                          <div class="mv-confirm-actions">
                            <button
                              type="button"
                              class="mv-btn-secondary sh-selftest-confirm-cancel"
                              ?disabled=${i}
                              @click=${e.onCancelConfirm}
                            >
                              ${a.common("cancel")}
                            </button>
                            <button
                              type="button"
                              class="mv-btn-secondary sh-selftest-confirm-submit"
                              ?disabled=${i}
                              aria-busy=${i?"true":d}
                              @click=${()=>e.onConfirmStart(s.entry_id)}
                            >
                              <ha-icon icon="mdi:play-circle-outline" aria-hidden="true"></ha-icon>
                              <span>
                                ${a.t(i?"selftest_starting":"selftest_start_btn")}
                              </span>
                            </button>
                          </div>
                        </div>
                      `:d}

                ${R?c`
                        <div class="sh-selftest-progress-wrap">
                          <progress
                            class="sh-selftest-progress"
                            max=${R.totalSteps}
                            value=${R.completedSteps}
                            aria-label=${P}
                          ></progress>
                          <p
                            class="sh-hint sh-selftest-progress-text"
                            role="status"
                            aria-live="polite"
                          >
                            ${P}
                          </p>
                        </div>
                      `:d}

                ${me({content:l?ge(l,a.common("close"),e.onDismissError,null):d,role:"alert",politeness:"assertive",extraClass:"sh-selftest-error"})}

                ${u.units.length>0?c`
                        ${k!=="\u2014"?c`
                                <p class="sh-hint">
                                  ${a.t("selftest_last_run",{date:k})}
                                </p>
                              `:d}
                        <div class="sh-selftest-results" role="list">
                          ${u.units.map(v=>Ls(v,a))}
                        </div>
                        ${q?c`
                                <p class="sh-hint sh-selftest-issue-hint">
                                  ${a.t("selftest_issue_hint")}
                                </p>
                              `:d}
                      `:d}
              </div>
            `:d}
    </div>
  `}var Xt=We`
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
    hyphens: auto;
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
    hyphens: auto;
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
    hyphens: auto;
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

  @container sh-health-card (max-width: 360px) {
    .sh-group-name {
      white-space: normal;
      hyphens: auto;
      overflow-wrap: anywhere;
    }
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

  .sh-selftest-confirm {
    box-sizing: border-box;
    width: 100%;
  }

  .sh-selftest-confirm-submit {
    gap: 5px;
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

  .sh-selftest-table-wrap {
    width: 100%;
    max-width: 100%;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    -webkit-overflow-scrolling: touch;
    border-radius: var(--mv-radius-s);
    background:
      linear-gradient(to right, var(--mv-surface-card) 30%, transparent) left center / 18px 100%
        no-repeat local,
      linear-gradient(to left, var(--mv-surface-card) 30%, transparent) right center / 18px 100%
        no-repeat local,
      radial-gradient(
          farthest-side at 0 50%,
          color-mix(in oklab, var(--primary-text-color, #212121) 18%, transparent),
          transparent
        )
        left center / 10px 100% no-repeat scroll,
      radial-gradient(
          farthest-side at 100% 50%,
          color-mix(in oklab, var(--primary-text-color, #212121) 18%, transparent),
          transparent
        )
        right center / 10px 100% no-repeat scroll;
  }

  .sh-selftest-table-wrap:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: 2px;
  }

  .sh-selftest-table {
    width: 100%;
    min-width: 244px;
    border-collapse: collapse;
    font-size: var(--mv-font-s);
    line-height: 1.3;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
  }

  @container sh-health-card (max-width: 340px) {
    .sh-selftest-table th,
    .sh-selftest-table td {
      padding: 4px 3px;
    }
  }

  .sh-selftest-table th,
  .sh-selftest-table td {
    padding: 4px 5px;
    text-align: start;
    vertical-align: middle;
    border-block-end: 1px solid var(--mv-divider);
  }

  .sh-selftest-table th {
    font-weight: 600;
    color: var(--mv-subtle-muted);
    hyphens: auto;
    overflow-wrap: anywhere;
  }

  .sh-selftest-table td {
    white-space: nowrap;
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

  .sh-report-issue-link,
  .sh-report-issue-trigger,
  .sh-report-issue-copy {
    gap: 5px;
  }

  .sh-issue-report-panel {
    display: flex;
    flex-direction: column;
    gap: 8px;
    min-width: 0;
    padding: 10px 12px;
    border-radius: var(--mv-radius-m);
    background: var(--mv-surface-tonal);
  }

  .sh-issue-preview {
    box-sizing: border-box;
    margin: 0;
    width: 100%;
    max-width: 100%;
    max-height: 180px;
    overflow: auto;
    padding: 8px 10px;
    border-radius: var(--mv-radius-s);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-card);
    color: var(--primary-text-color, #212121);
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    word-break: break-word;
  }

  .sh-issue-report-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .sh-issue-report-actions .mv-btn-secondary {
    background: var(--mv-surface-card);
    max-width: 100%;
  }

  .sh-report-issue-close {
    margin-inline-start: auto;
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
    .sh-tech-detail,
    .sh-issue-report-panel,
    .sh-issue-preview {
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
`;var Se=4,Ks={offline:{tone:"error",cardKey:"unit_status_offline"},fault:{tone:"error",cardKey:"unit_fault_badge"},stale:{tone:"warn",cardKey:"status_stale"},initializing:{tone:"muted",cardKey:"unit_initializing"},ok:{tone:"ok",cardKey:"unit_status_ok"},unknown:{tone:"muted",commonKey:"waiting"}},Ps={stale:{cardKey:"status_stale"},retrying:{cardKey:"group_retrying"},unsupported:{cardKey:"group_unsupported"},fresh:{cardKey:"group_fresh"},waiting:{commonKey:"waiting"}},Gs=[{flag:"error_status",icon:"mdi:alert-circle-outline",labelKey:"fault_error_status"},{flag:"device_fault",icon:"mdi:alert-octagon-outline",labelKey:"device_fault"},{flag:"value_error_status",icon:"mdi:alert-outline",labelKey:"value_error"},{flag:"rf_comm_status",icon:"mdi:radio-tower",labelKey:"fault_rf_comm"}];function Ge(e){let s=0;for(let t of e)J(t).state==="stale"&&(s+=1);return s}function Ds(e,s,t,n){let{host:r,serverNowMs:o,text:i}=e,{lang:l}=i,a=[];for(let f of Gs)if(s[f.flag]===!0){let g=i.t(f.labelKey);a.push(L(r,{icon:f.icon,label:g,entityId:Z(s.entities,f.flag),ariaLabel:i.scopedUnitLabel(g,s.name),tone:"error"}))}let u=H(s.entities.connectivity);if(u&&!(n&&t==="offline")){let f=Ie(s.connectivity),g=i.t(f.textKey);a.push(L(r,{icon:f.icon,label:g,entityId:u,ariaLabel:i.scopedUnitLabel(g,s.name),tone:s.connectivity===!1?"error":void 0}))}let p=H(s.entities.data_health);if(!(t==="offline"&&s.data_health_stale===!0)&&(s.data_health_stale!==null||p)){let f=s.data_health_stale===!0?"unit_chip_data_stale":s.data_health_stale===!1?"unit_chip_data_fresh":"unit_chip_data_health",g=i.t(f);a.push(L(r,{icon:"mdi:heart-pulse",label:g,entityId:p??void 0,ariaLabel:i.scopedUnitLabel(g,s.name),tone:s.data_health_stale===!0?"warn":void 0}))}let h=H(s.entities.last_successful_update),m=oe(s.last_successful_update,o,l);if(m!=="\u2014"||h){let f=i.t("unit_chip_updated",{age:m});a.push(L(r,{icon:"mdi:clock-check-outline",label:f,entityId:h,ariaLabel:i.scopedUnitLabel(f,s.name)}))}return a.length>0?c`<div class="sh-chip-row">${a}</div>`:d}function Ms(e,s,t,n,r){let{lang:o}=n,i=J(e),l=n.resolveLabel(Ps[i.state]),a=ee(e.consecutive_failures),u=Lt(e,s,t)?x(e.last_error):null,p=[];return a&&p.push(n.t("group_failures",{count:_(e.consecutive_failures,o)})),u&&p.push(u),c`
    <div class="sh-group-row ${i.isWarnRow?"is-warn":""}" role="listitem">
      <div class="sh-group-top">
        <span class="sh-group-name">${Mt(e.group,o)}</span>
        <span class="sh-group-age">
          ${oe(e.last_successful_read,r,o)}
        </span>
        <span class="mv-chip is-compact${D(W(i.tone))}">
          ${l}
        </span>
      </div>
      ${p.length>0?c`<div class="sh-group-meta">${p.join(" \xB7 ")}</div>`:d}
    </div>
  `}function As(e,s,t){if(s.read_groups.length===0)return d;let{serverNowMs:n,text:r}=e,{lang:o}=r,{issueGroups:i,waitingGroups:l,healthyGroups:a,unsupportedGroups:u}=be(s.read_groups),p=s.read_groups.length,h=i.length+l.length+a.length,m=[...i,...l,...a,...u],f=t?.connected===!1,g=K(s,f),b=g==="offline",y=g==="initializing",T=Ge(i),R=h>0&&T===h,P=f||b||y||R,k=e.expandedReadGroups.has(s.key),q=`sh-unit-groups-${se(s.key)}`,M,E,v,$,I,A;if(P){if(I=k,M=k?m:[],f)R?E=r.t(h===1?"read_groups_all_stale_gateway_one":"read_groups_all_stale_gateway",{total:_(h,o)}):E=T>0?r.t(T===1?"read_groups_gateway_offline_stale_one":"read_groups_gateway_offline_stale",{stale:_(T,o)}):r.t("read_groups_gateway_offline_fresh",{fresh:_(a.length,o),total:_(h,o)}),v="muted";else if(y){let V=h-a.length;E=V>0?r.t(V===1?"read_groups_initializing_one":"read_groups_initializing",{waiting:_(V,o)}):r.t("read_groups_summary_ok",{fresh:_(a.length,o),total:_(h,o)}),v="muted"}else R?(E=r.t(h===1?"read_groups_all_stale_one":"read_groups_all_stale",{total:_(h,o)}),v="warn"):(E=T>0?r.t(T===1?"read_groups_unit_offline_stale_one":"read_groups_unit_offline_stale",{stale:_(T,o)}):r.t("read_groups_unit_offline_fresh",{fresh:_(a.length,o),total:_(h,o)}),v="warn");$=!0,A=k?r.t("read_groups_hide_details"):r.t("read_groups_show_details",{count:_(p,o)})}else I=p<=Se||k,M=I?m:[...i,...l],E=i.length>0?r.t(i.length===1?"read_groups_summary_issues_one":"read_groups_summary_issues",{issues:_(i.length,o),fresh:_(a.length,o),total:_(h,o)}):r.t("read_groups_summary_ok",{fresh:_(a.length,o),total:_(h,o)}),v=i.length>0?"warn":h>0&&a.length===h?"ok":"muted",$=p>Se&&a.length+u.length>0,A=I?r.t("read_groups_hide_healthy"):r.t("read_groups_show_all",{count:_(p,o)});return c`
    <div class="sh-groups-block">
      <div class="sh-groups-head">
        <span class="sh-subhead">${r.t("read_groups_label")}</span>
        <span class="sh-groups-head-right">
          <span class="mv-chip is-compact${D(W(v))}">
            ${E}
          </span>
          ${$?c`
                  <button
                    type="button"
                    class="mv-chip sh-groups-toggle"
                    aria-expanded=${I?"true":"false"}
                    aria-controls=${M.length>0?q:d}
                    aria-label=${r.scopedUnitLabel(A,s.name)??d}
                    @click=${()=>e.onToggleReadGroups(s.key)}
                  >
                    <span>${A}</span>
                    <ha-icon
                      class="mv-disclosure-chevron ${I?"is-open":""}"
                      icon="mdi:chevron-down"
                      aria-hidden="true"
                    ></ha-icon>
                  </button>
                `:d}
        </span>
      </div>
      ${M.length>0?c`
              <div id=${q} class="sh-group-grid" role="list">
                ${M.map(V=>Ms(V,s,t,r,n))}
              </div>
            `:d}
    </div>
  `}function zs(e,s,t){let{host:n,data:r,roomNavigationEnabled:o,text:i}=e,{lang:l}=i,a=r.gateway?.connected===!1,u=K(s,a),p=Y(s.navigation_path,o),h=de(s.device_url),m=Ht(s,r.gateway),f=H(s.entities.connectivity)??H(s.entities.data_health)??H(s.entities.error_status),g=p||!!f||!!h,b=i.t("open_room"),y=i.common("open_details"),T=i.t("open_device");return c`
    <div id=${t} class="sh-unit-details">
      ${m?Ke({id:`unit:${s.key}`,primaryMessage:null,technicalDetail:null,pos:"start",expandedErrorDetails:e.expandedErrorDetails,text:i,onToggleErrorDetail:e.onToggleErrorDetail}):Pe({id:`unit:${s.key}`,kind:s.last_room_error_kind,rawError:s.last_room_error,scope:"unit",fallbackKey:"last_room_error",pos:"start",scopeLabel:s.name,expandedErrorDetails:e.expandedErrorDetails,text:i,onToggleErrorDetail:e.onToggleErrorDetail})}

      ${Ds(e,s,u,a)}
      ${As(e,s,r.gateway)}

      ${s.recent_writes.length>0?c`
              <div>
                <div class="sh-subhead">${i.t("writes_label")}</div>
                <div class="sh-writes-list" role="list">
                  ${s.recent_writes.map(R=>{let P=zt(R.status,l),k=x(R.last_error);return c`
                      <div class="sh-write-row" role="listitem">
                        <span>${At(R.write_key,l)}</span>
                        <span class="mv-chip is-compact${D(W(P.tone))}">
                          ${P.label}
                        </span>
                        ${k?c`<span class="sh-write-err">${k}</span>`:d}
                      </div>
                    `})}
                </div>
              </div>
            `:d}

      ${g?c`
              <div class="sh-detail-actions">
                ${p?te(n,s.navigation_path.trim(),"mdi:arrow-right",b,{resolveRelative:!0,ariaLabel:i.scopedUnitLabel(b,s.name)}):f?c`
                          <button
                            type="button"
                            class="mv-btn-secondary"
                            aria-label=${i.scopedUnitLabel(y,s.name)??d}
                            @click=${()=>ue(n,f)}
                          >
                            <ha-icon icon="mdi:information-outline" aria-hidden="true"></ha-icon>
                            <span>${y}</span>
                          </button>
                        `:d}
                ${h?te(n,h,"mdi:cog-outline",T,{ariaLabel:i.scopedUnitLabel(T,s.name)}):d}
              </div>
            `:d}
    </div>
  `}function Os(e,s){let{data:t,expandedUnits:n,text:r}=e,{lang:o}=r,i=t.gateway?.connected===!1,l=K(s,i),a=Ks[l],u=Ut(s),p=u!==null,h=B(s),m=i&&l==="offline"&&!h&&!p,f=m?"muted":l==="ok"&&p?u==="error"?"fault":"stale":l,g=m?"muted":a.tone,b=n.has(s.key),y=`sh-unit-panel-${se(s.key)}`,T=x(s.profile_label),P=[C(s.slave)?r.common("unit_address",{slave:_(s.slave,o)}):"",T].filter(Boolean).join(" \xB7 "),k=[];return w(s.rf_signal_strength)&&k.push(r.t("unit_rf_rssi",{rssi:_(s.rf_signal_strength,o)})),C(s.rf_last_seen_age_seconds)&&k.push(r.t("unit_rf_age",{age:Ot(s.rf_last_seen_age_seconds,o)})),c`
    <div class="sh-unit-item" role="listitem">
      <button
        type="button"
        class="sh-unit-summary"
        aria-expanded=${b?"true":"false"}
        aria-controls=${b?y:d}
        @click=${()=>e.onToggleUnit(s.key)}
      >
        <span class="sh-unit-left">
          <span class="sh-dot ${f}" aria-hidden="true"></span>
          <span class="sh-unit-text">
            <span class="sh-unit-name-line">
              <span class="sh-unit-name">${s.name}</span>
              ${P?c`<span class="sh-unit-slave">${P}</span>`:d}
            </span>
            ${k.length>0?c`<span class="sh-unit-sub">${k.join(" \xB7 ")}</span>`:d}
          </span>
        </span>

        <span class="sh-unit-right">
          ${l==="ok"&&p?c`<span class="mv-chip is-compact${D(u)}">${r.t("write_issue_badge")}</span>`:c`
                  ${l!=="fault"&&h?c`<span class="mv-chip is-compact is-error">${r.t("unit_fault_badge")}</span>`:d}
                  ${p?c`<span class="mv-chip is-compact${D(u)}">${r.t("write_issue_badge")}</span>`:d}
                  ${(l==="fault"||l==="unknown")&&s.data_health_stale===!0?c`<span class="mv-chip is-compact is-warn">${r.t("status_stale")}</span>`:d}
                  <span class="mv-chip is-compact${D(W(g))}">
                    ${r.resolveLabel(a)}
                  </span>
                `}
          <ha-icon
            class="sh-chevron ${b?"open":""}"
            icon="mdi:chevron-down"
            aria-hidden="true"
          ></ha-icon>
        </span>
      </button>

      ${b?zs(e,s,y):d}
    </div>
  `}function Jt(e){let s=Kt(e.units,e.data.gateway?.connected===!1);return c`
    <section class="sh-section" aria-labelledby="sh-units-heading">
      <div class="sh-section-head">
        <h3 id="sh-units-heading" class="sh-section-title">${e.text.t("units_heading")}</h3>
      </div>
      <div class="sh-unit-list" role="list">
        ${s.map(t=>Os(e,t))}
      </div>
    </section>
  `}function Qt(e){let{host:s,data:t,settingsPath:n,text:r}=e;return t.can_manage_gateway?c`
    <div class="sh-empty-onboarding">
      <div class="sh-empty-onboarding-head">
        <ha-icon icon="mdi:radio-tower" aria-hidden="true"></ha-icon>
        <h3 class="sh-empty-onboarding-title">${r.t("empty_units_title")}</h3>
      </div>
      <p class="sh-hint">${r.t("empty_units_settings_hint")}</p>
      ${n?te(s,n,"mdi:cog-outline",r.t("open_gateway_settings_btn"),{resolveRelative:!0}):d}
    </div>
  `:_t(r.common("no_units"),"mdi:air-filter")}var Ns=1e4,es="system_health:cumulative",ts="system_health:selftest",Fs={offline:{tone:"error",icon:"mdi:lan-disconnect",commonKey:"gateway_offline"},attention:{tone:"warn",icon:"mdi:alert-outline",cardKey:"status_attention"},initializing:{tone:"info",icon:"mdi:progress-clock",cardKey:"overall_initializing"},waiting:{tone:"info",icon:"mdi:clock-outline",cardKey:"status_waiting"},healthy:{tone:"ok",icon:"mdi:check-circle-outline",cardKey:"status_healthy"}},ns=[{field:"modbus_attempts_total",entityKey:"gateway_modbus_attempts_total",labelKey:"cumulative_attempts"},{field:"modbus_failures_total",entityKey:"gateway_modbus_failures_total",labelKey:"cumulative_failures"},{field:"link_recycles_total",entityKey:"gateway_link_recycles_total",labelKey:"cumulative_recycles"},{field:"failed_read_groups_total",entityKey:"gateway_failed_read_groups_total",labelKey:"cumulative_read_failures"},{field:"write_issues_total",entityKey:"gateway_write_issues_total",labelKey:"cumulative_write_issues"}];function De(e){return typeof e=="string"&&Number.isFinite(Date.parse(e))}function Me(e,s){if(e.size===0)return e;let t=!1;for(let r of e)if(!s.has(r)){t=!0;break}if(!t)return e;let n=new Set;for(let r of e)s.has(r)&&n.add(r);return n}function Ws(e){return ns.some(s=>C(e[s.field]))}var ss=class extends ut{constructor(){super({subscribeType:re.subscribeSystemHealth,fallbackType:re.systemHealth,initialConfig:{}});this._toggledUnits=new Set;this._cumulativeUserToggled=!1;this._lastEntryId=null;this._resetGen=0;this._selfTestGen=0;this._selfTestWasRunning=!1;this._selfTestUserCollapsedWhileRunning=!1;this._selfTestHighWaterSteps=0;this._selfTestRunKey=null;this._issueCopyTimer=null;this._refreshClock=()=>{this._hasVisibleRelativeTimestamps()&&(this._nowMs=Date.now())};this._expandedUnits=new Set,this._expandedReadGroups=new Set,this._expandedErrorDetails=new Set,this._cumulativeExpanded=!1,this._resetting=!1,this._resetError=null,this._selfTestExpanded=!1,this._selfTestTarget=z,this._selfTestSubmitting=!1,this._selfTestError=null,this._issueReportOpen=!1,this._issueReportCopied=!1,this._nowMs=Date.now(),this._clock=new dt(this),this._resetConfirm=new ke(this,{isBusy:()=>this._resetting,onCancel:()=>{this._resetError=null}}),this._selfTestConfirm=new ke(this,{isBusy:()=>this._selfTestSubmitting,onCancel:()=>{this._selfTestError=null}}),this._outsidePointer=new tt(this),this._popoutPosition=new ft(this)}static{this._meta=Fe("meltem-system-health-card")}static{this.styles=[je,qe,Ye,Ze,Je,Xe,Be,et,Qe,Ve,Xt]}static{this.properties={_expandedUnits:{state:!0},_expandedReadGroups:{state:!0},_expandedErrorDetails:{state:!0},_cumulativeExpanded:{state:!0},_resetting:{state:!0},_resetError:{state:!0},_selfTestExpanded:{state:!0},_selfTestTarget:{state:!0},_selfTestSubmitting:{state:!0},_selfTestError:{state:!0},_issueReportOpen:{state:!0},_issueReportCopied:{state:!0},_nowMs:{state:!0}}}connectedCallback(){super.connectedCallback();let t=Re(es,this);t!==null&&(this._cumulativeUserToggled=!0,this._cumulativeExpanded=t);let n=Re(ts,this);n!==null&&(this._selfTestExpanded=n),this._clock.ensure(this._refreshClock,Ns,{pauseWhenHidden:!0,onVisible:this._refreshClock}),this._refreshClock()}disconnectedCallback(){this._outsidePointer.stop(),this._popoutPosition.stop(),super.disconnectedCallback(),this._resetTransientResetState(),this._resetTransientSelfTestState(!1),this._resetIssueReportState(),this._clock.stop()}updated(t){super.updated(t),this._outsidePointer.sync(this._resetConfirm.isOpen&&!this._resetting,()=>this._resetConfirm.close(!1),n=>{let r=this.shadowRoot?.querySelector('.sh-confirm-anchor[data-menu="reset"]');return!!(r&&n.includes(r))}),this._popoutPosition.sync(this._resetConfirm.isOpen,()=>[{panel:this.shadowRoot?.querySelector(".sh-reset-confirm-popout"),preferredPlacement:"above"}])}_normalizeConfig(t){let n=ie(t.device_config_path),r=ie(t.settings_path);return{type:ie(t.type),show_header:fe(t.show_header),default_expand_diagnostics:fe(t.default_expand_diagnostics),room_navigation_enabled:fe(t.room_navigation_enabled),device_config_path:Y(n,!0)?n:void 0,settings_path:Y(r,!0)?r:void 0,language:ie(t.language)}}_onConfigChanged(t,n){let r=n.default_expand_diagnostics===!0;(!this._cumulativeUserToggled||r!==this._lastDefaultExpandDiag)&&(this._cumulativeExpanded=r,this._lastDefaultExpandDiag=r,this._cumulativeExpanded||(this._resetConfirm.close(!1),this._resetError=null))}_onHassChanged(t,n){n||(this._resetTransientResetState(),this._resetTransientSelfTestState(!1),this._resetIssueReportState())}_resetIssueReportState(){this._issueCopyTimer!==null&&(clearTimeout(this._issueCopyTimer),this._issueCopyTimer=null),this._issueReportOpen=!1,this._issueReportCopied=!1}_resetTransientResetState(){this._resetGen+=1,this._resetting=!1,this._resetConfirm.close(!1),this._resetError=null}_resetTransientSelfTestState(t){this._selfTestGen+=1,this._selfTestSubmitting=!1,this._selfTestConfirm.close(!1),this._selfTestError=null,t&&(this._selfTestExpanded=!1,this._selfTestTarget=z,this._selfTestWasRunning=!1,this._selfTestUserCollapsedWhileRunning=!1,this._selfTestHighWaterSteps=0,this._selfTestRunKey=null)}_shouldRestoreConfirmFocus(){let t=this.shadowRoot?.activeElement??null;if(t!==null)return t.closest("#sh-reset-confirm-bar")!==null;let n=this.ownerDocument?.activeElement??null;return n===null||n===this.ownerDocument?.body||n===this}_onPayload(t){this._nowMs=Date.now();let n=t.found?x(t.entry_id):null,r=this._lastEntryId!==null&&n!==null&&n!==this._lastEntryId;if(n!==null&&(this._lastEntryId=n),(r||!t.found||!t.gateway)&&(this._resetTransientResetState(),this._resetTransientSelfTestState(!0),this._resetIssueReportState(),this._toggledUnits.clear(),this._expandedUnits.size>0&&(this._expandedUnits=new Set),this._expandedReadGroups.size>0&&(this._expandedReadGroups=new Set),this._expandedErrorDetails.size>0&&(this._expandedErrorDetails=new Set)),t.found&&t.gateway){this._issueReportOpen&&!le(t.issue_report_url)&&this._resetIssueReportState();let i=new Set(t.units.map(y=>y.key));this._selfTestTarget!==z&&!i.has(this._selfTestTarget)&&(this._selfTestTarget=z,this._selfTestConfirm.close(!1));let l=t.self_test,a=t.gateway.connected===!1,u=!a&&t.gateway.initializing===!0,p=pe(t.pairing);if(!l)this._selfTestExpanded=!1,this._selfTestError=null,this._selfTestConfirm.close(!1),this._selfTestWasRunning=!1,this._selfTestUserCollapsedWhileRunning=!1,this._selfTestHighWaterSteps=0,this._selfTestRunKey=null;else if(l.status==="running"){let y=x(l.started_at)??"__running__";(!this._selfTestWasRunning||y!==this._selfTestRunKey)&&(this._selfTestUserCollapsedWhileRunning=!1,this._selfTestHighWaterSteps=0,this._selfTestRunKey=y),this._selfTestHighWaterSteps=xe(l,this._selfTestHighWaterSteps).completedSteps,this._selfTestConfirm.close(!1),this._selfTestUserCollapsedWhileRunning||(this._selfTestExpanded=!0),this._selfTestWasRunning=!0}else this._selfTestWasRunning=!1,this._selfTestUserCollapsedWhileRunning=!1,this._selfTestHighWaterSteps=0,this._selfTestRunKey=null,(!l.can_run||a||u||p)&&this._selfTestConfirm.close(!1);if(this._toggledUnits.size>0)for(let y of Array.from(this._toggledUnits))i.has(y)||this._toggledUnits.delete(y);let h=Me(this._expandedReadGroups,i);h!==this._expandedReadGroups&&(this._expandedReadGroups=h);let m=new Set(["gateway"]);for(let y of i)m.add(`unit:${y}`);let f=Me(this._expandedErrorDetails,m);f!==this._expandedErrorDetails&&(this._expandedErrorDetails=f);let g=Me(this._expandedUnits,i),b=g!==this._expandedUnits?new Set(g):null;for(let y of t.units)It(y,a)&&!this._toggledUnits.has(y.key)&&!g.has(y.key)&&(b??=new Set(g),b.add(y.key));b!==null&&(this._expandedUnits=b)}if(!!!(t.found&&t.gateway&&t.cumulative.any_enabled&&Ws(t.cumulative)&&H(t.cumulative.reset_button_entity_id))&&(this._resetError!==null&&(this._resetError=null),this._resetConfirm.isOpen)){let i=this._shouldRestoreConfirmFocus();this._resetConfirm.close(i)}}_hasVisibleRelativeTimestamps(){let t=this._widget.data;if(!t?.found||!t.gateway)return!1;if(De(t.gateway.last_answer_iso))return!0;if(this._expandedUnits.size===0)return!1;let n=t.gateway.connected===!1;for(let r of t.units){if(!this._expandedUnits.has(r.key))continue;if(De(r.last_successful_update))return!0;if(r.read_groups.length===0)continue;let{issueGroups:o}=be(r.read_groups),l=Ge(o)===r.read_groups.length,a=K(r,n),u=n||a==="offline"||a==="initializing"||l;if(u&&!this._expandedReadGroups.has(r.key))continue;let p=u||r.read_groups.length<=Se||this._expandedReadGroups.has(r.key);if(r.read_groups.some(h=>De(h.last_successful_read)&&(p||J(h).state!=="fresh")))return!0}return!1}_watchKey(){let t=this._widget.data;if(!t?.found)return"";let n=[...Object.values(t.gateway?.entities??{}),...Object.values(t.cumulative.entities),t.cumulative.reset_button_entity_id];for(let r of t.units)n.push(...Object.values(r.entities));return rt(this._widget.hass?.states,n)}_t(t,n){return S(U,this._lang(),t,n)}_common(t,n){return S(j,this._lang(),t,n)}_resolveLabel(t){return t.commonKey!==void 0?this._common(t.commonKey):this._t(t.cardKey)}_scopedUnitLabel(t,n,r){let o=x(n);return o?`${t}${Oe(r)}${o}`:void 0}_textHelper(t){return{lang:t,t:(n,r)=>this._t(n,r),common:(n,r)=>this._common(n,r),resolveLabel:n=>this._resolveLabel(n),scopedUnitLabel:(n,r)=>this._scopedUnitLabel(n,r,t)}}_serverNow(){return this._widget.serverNowMs(this._nowMs)}_toggleUnit(t){this._toggledUnits.add(t);let n=new Set(this._expandedUnits);n.has(t)?n.delete(t):(n.add(t),this._nowMs=Date.now()),this._expandedUnits=n}_toggleReadGroups(t){let n=new Set(this._expandedReadGroups);n.has(t)?n.delete(t):(n.add(t),this._nowMs=Date.now()),this._expandedReadGroups=n}_toggleErrorDetail(t){let n=new Set(this._expandedErrorDetails);n.has(t)?n.delete(t):n.add(t),this._expandedErrorDetails=n}_openResetConfirm(){this._resetting||(this._resetError=null,this._resetConfirm.open("reset_counters",{open:".sh-confirm-cancel",returnPrimary:".sh-reset-trigger",returnFallback:".sh-cumulative-toggle"}))}_cancelResetConfirm(){if(this._resetting||!this._resetConfirm.isOpen)return;let t=this._shouldRestoreConfirmFocus();this._resetError=null,this._resetConfirm.close(t)}_dismissResetError(){let t=this.shadowRoot?.activeElement?.closest(".sh-reset-error")!==null;this._resetError=null,t&&he(this,[".sh-confirm-submit",".sh-confirm-cancel",".sh-reset-trigger",".sh-cumulative-toggle"])}_toggleSelfTest(){let t=!this._selfTestExpanded;this._selfTestExpanded=t,Ee(ts,t,this),this._widget.data?.self_test?.status==="running"&&(this._selfTestUserCollapsedWhileRunning=!t),t||(this._selfTestConfirm.close(!1),this._selfTestError=null)}_openSelfTestConfirm(){this._selfTestSubmitting||(this._selfTestError=null,this._selfTestConfirm.open("start_selftest",{open:".sh-selftest-confirm-cancel",returnPrimary:".sh-selftest-start",returnFallback:".sh-selftest-toggle"}))}_cancelSelfTestConfirm(){if(this._selfTestSubmitting||!this._selfTestConfirm.isOpen)return;let t=this.shadowRoot?.activeElement?.closest("#sh-selftest-confirm-bar")!==null;this._selfTestError=null,this._selfTestConfirm.close(t)}_toggleIssueReport(){let t=!this._issueReportOpen;this._issueReportOpen=t,this._issueReportCopied=!1,!t&&this._issueCopyTimer!==null&&(clearTimeout(this._issueCopyTimer),this._issueCopyTimer=null)}async _copyIssueReport(t,n){let r=t||n,o=this._lang(),i=N(o)==="de";try{if(typeof navigator?.clipboard?.writeText!="function")throw new Error(this._common("unavailable"));if(await navigator.clipboard.writeText(r),!this.isConnected)return;this._issueReportCopied=!0,this._issueCopyTimer!==null&&clearTimeout(this._issueCopyTimer),this._issueCopyTimer=setTimeout(()=>{this._issueCopyTimer=null,this._issueReportCopied=!1},2500),O(i?"Diagnosebericht in die Zwischenablage kopiert":"Diagnostics copied to clipboard",{kind:"success",host:this,lang:o})}catch(l){if(!this.isConnected)return;let a=ne(l,void 0,o);O(i?`Kopieren fehlgeschlagen: ${a}`:`Could not copy diagnostics: ${a}`,{kind:"error",host:this,lang:o})}}_dismissSelfTestError(){let t=this.shadowRoot?.activeElement?.closest(".sh-selftest-error")!==null;this._selfTestError=null,t&&he(this,[".sh-selftest-cancel",".sh-selftest-start",".sh-selftest-toggle"])}async _startSelfTest(t){let n=this._widget.hass;if(!n||this._selfTestSubmitting)return;let r=++this._selfTestGen;this._selfTestSubmitting=!0,this._selfTestError=null;let o=x(t),i=this._lang(),l={type:re.startSelfTest,language:i};o&&(l.entry_id=o),this._selfTestTarget!==z&&(l.unit=this._selfTestTarget);try{if(await n.callWS(l),r!==this._selfTestGen||!this.isConnected)return;this._selfTestConfirm.close(!1),this._selfTestExpanded=!0,this._selfTestUserCollapsedWhileRunning=!1,O(this._t("selftest_toast_started"),{kind:"success",host:this,lang:i}),this._widget.isSubscribed||(this._widget.invalidateWatchKey(),this._widget.refresh())}catch(a){if(r!==this._selfTestGen||!this.isConnected)return;this._selfTestConfirm.close(!1);let u=ne(a,void 0,this._lang());this._selfTestError=u,O(u,{kind:"error",host:this,lang:this._lang()})}finally{r===this._selfTestGen&&(this._selfTestSubmitting=!1)}}async _cancelSelfTest(t){let n=this._widget.hass;if(!n||this._selfTestSubmitting)return;let r=++this._selfTestGen;this._selfTestSubmitting=!0,this._selfTestError=null;let o=x(t),i=this._lang(),l={type:re.cancelSelfTest,language:i};o&&(l.entry_id=o);try{let a=await n.callWS(l);if(r!==this._selfTestGen||!this.isConnected)return;let p=a!==null&&typeof a=="object"&&"cancelled"in a&&a.cancelled===!1?N(i)==="de"?"Selbsttest ist bereits beendet":"Self-test already finished":this._t("selftest_toast_cancelled");O(p,{kind:"info",host:this,lang:i}),this._widget.isSubscribed||(this._widget.invalidateWatchKey(),this._widget.refresh())}catch(a){if(r!==this._selfTestGen||!this.isConnected)return;let u=ne(a,void 0,this._lang());this._selfTestError=u,O(u,{kind:"error",host:this,lang:this._lang()})}finally{r===this._selfTestGen&&(this._selfTestSubmitting=!1)}}async _confirmResetCounters(t){let n=this._widget.hass;if(!n||this._resetting)return;let r=++this._resetGen;this._resetting=!0,this._resetError=null;try{if(await at(n,"button","press",{},{entity_id:t}),r!==this._resetGen||!this.isConnected)return;let o=this._shouldRestoreConfirmFocus();this._resetConfirm.close(o),this._resetError=null,O(this._t("reset_toast"),{kind:"success",host:this,lang:this._lang()}),this._widget.isSubscribed||(this._widget.invalidateWatchKey(),this._widget.refresh())}catch(o){if(r!==this._resetGen||!this.isConnected)return;let i=ne(o,void 0,this._lang());this._resetError=i,O(i,{kind:"error",host:this,lang:this._lang()}),this._resetConfirm.isOpen&&this._shouldRestoreConfirmFocus()&&he(this,[".sh-confirm-submit",".sh-confirm-cancel"])}finally{r===this._resetGen&&(this._resetting=!1)}}_renderHeader(t,n){if(this._config.show_header===!1)return d;let r=Fs[t];return pt({icon:"mdi:heart-pulse",badgeTone:Gt(t),title:this._t("title"),heading:!0,trailing:L(this,{icon:r.icon,label:this._resolveLabel(r),tone:r.tone,entityId:t==="offline"?n.entities.gateway_connectivity:void 0})})}_renderResetControl(t){if(!t)return d;let n=this._resetConfirm.is("reset_counters");return c`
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
        ${n?c`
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
                      @click=${()=>{this._confirmResetCounters(t)}}
                    >
                      ${this._t("reset_confirm_btn")}
                    </button>
                  </div>
                </div>
              `:d}
      </div>
    `}_renderCumulativeSection(t){let n=this._lang(),r=t.cumulative;if(!r.any_enabled)return d;let o=H(r.reset_button_entity_id),i=we(r.period_started_at,n),l=ns.flatMap(a=>{let u=r[a.field];return C(u)?[{label:this._t(a.labelKey),value:u,entityId:Z(r.entities,a.entityKey)}]:[]});return c`
      <div class="mv-disclosure sh-disclosure">
        <button
          type="button"
          class="mv-disclosure-btn sh-cumulative-toggle"
          aria-expanded=${this._cumulativeExpanded?"true":"false"}
          aria-controls=${this._cumulativeExpanded?"sh-cumulative-panel":d}
          @click=${()=>{this._cumulativeUserToggled=!0,this._cumulativeExpanded=!this._cumulativeExpanded,Ee(es,this._cumulativeExpanded,this),this._cumulativeExpanded||(this._resetConfirm.close(!1),this._resetError=null)}}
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

        ${this._cumulativeExpanded?c`
                <div id="sh-cumulative-panel" class="mv-disclosure-body">
                  ${i!=="\u2014"?c`
                          <p class="sh-hint">
                            ${this._t("cumulative_since",{date:i})}
                          </p>
                        `:d}
                  ${l.length>0?c`
                          <div class="mv-kpi-grid sh-cum-grid">
                            ${l.map(a=>Q(this,a.label,_(a.value,n),"","muted",a.entityId))}
                          </div>
                        `:c`<p class="sh-hint">${this._t("cumulative_no_counters_hint")}</p>`}
                  ${l.length>0?this._renderResetControl(o??null):d}
                  ${me({content:this._resetError?ge(this._resetError,this._common("close"),()=>this._dismissResetError(),null):d,role:"alert",politeness:"assertive",extraClass:"sh-reset-error"})}
                </div>
              `:d}
      </div>
    `}_renderQuickLinks(t,n){let r=de(t.repairs_url),o=de(t.gateway?.device_url),i=[];if(r&&i.push({url:r,icon:"mdi:wrench-outline",label:this._t("link_repairs")}),o&&i.push({url:o,icon:"mdi:router-network",label:this._t("link_gateway")}),i.length===0&&!n)return d;let l=this._t("link_report_problem");return c`
      <div class="sh-links-footer">
        ${i.map(a=>te(this,a.url,a.icon,a.label))}
        ${n?c`
                <button
                  type="button"
                  class="mv-btn-secondary sh-report-issue-trigger ${this._issueReportOpen?"is-active":""}"
                  aria-expanded=${this._issueReportOpen?"true":"false"}
                  aria-controls=${this._issueReportOpen?"sh-issue-report-panel":d}
                  @click=${()=>this._toggleIssueReport()}
                >
                  <ha-icon icon="mdi:bug-outline" aria-hidden="true"></ha-icon>
                  <span>${l}</span>
                  <ha-icon
                    class="sh-chevron ${this._issueReportOpen?"open":""}"
                    icon="mdi:chevron-down"
                    aria-hidden="true"
                  ></ha-icon>
                </button>
              `:d}
      </div>
    `}_renderIssueReportPanel(t,n){if(!this._issueReportOpen||!t)return d;let r=N(n)==="de",o=Nt(t),i=this._t("link_report_problem"),l=r?"Auf GitHub \xF6ffnen":"Open on GitHub",a=this._issueReportCopied?r?"Kopiert":"Copied":r?"Diagnose kopieren":"Copy diagnostics";return c`
      <div
        id="sh-issue-report-panel"
        class="sh-issue-report-panel"
        role="region"
        aria-label=${i}
      >
        <p class="sh-hint">${r?"Anonymisierte Diagnosedaten werden vorab zusammengestellt (ohne Zugangsdaten oder Hostnamen) und erst beim \xD6ffnen an GitHub \xFCbertragen.":"Anonymized diagnostics are prepared on demand (no credentials or hostnames) and are only sent if you open GitHub."}</p>
        ${o?c`<pre class="sh-issue-preview">${o}</pre>`:d}
        <div class="sh-issue-report-actions">
          <a
            class="mv-btn-secondary sh-report-issue-link"
            href=${t}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="${l} (${this._common("opens_in_new_tab")})"
          >
            <ha-icon icon="mdi:bug-outline" aria-hidden="true"></ha-icon>
            <span>${l}</span>
            <ha-icon
              class="mv-ext-link-icon"
              icon="mdi:open-in-new"
              aria-hidden="true"
            ></ha-icon>
          </a>
          <button
            type="button"
            class="mv-btn-secondary sh-report-issue-copy"
            @click=${()=>{this._copyIssueReport(o,t)}}
          >
            <ha-icon
              icon=${this._issueReportCopied?"mdi:check":"mdi:content-copy"}
              aria-hidden="true"
            ></ha-icon>
            <span>${a}</span>
          </button>
          <button
            type="button"
            class="mv-btn-secondary sh-report-issue-close"
            @click=${()=>this._toggleIssueReport()}
          >
            ${this._common("close")}
          </button>
        </div>
      </div>
    `}_renderDeviceConfigEntry(t){if(this._config.room_navigation_enabled===!1)return d;let n=this._config.device_config_path;if(!n||t.units.length===0)return d;let r=ce(n,this);return c`
      <a
        class="sh-device-config-link"
        href=${r}
        @click=${o=>_e(o,n)}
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
    `}_renderFooter(t,n){let r=this._renderDeviceConfigEntry(t),o=le(t.issue_report_url),i=this._renderQuickLinks(t,o),l=this._renderIssueReportPanel(o,n);return r===d&&i===d&&l===d?d:c`
      <div class="sh-footer">
        ${r}
        ${i}
        ${l}
      </div>
    `}render(){let t=this._lang(),{data:n,loading:r,error:o}=this._widget,i=n?.found?n.gateway:null;if(!n||!i)return ht({loading:r,hasData:!1,error:o,lang:t,skeletonHeights:[24,72,72],onRetry:this._widget.retry,emptyIcon:"mdi:heart-pulse",errorFirst:!0});let l=Pt(n),a=l==="healthy",u=this._textHelper(t),p=this._serverNow(),h=m=>{this._toggleErrorDetail(m)};return c`
      <ha-card lang=${N(t)}>
        ${this._renderHeader(l,i)}
        ${ct(o,this._common("retry"),this._widget.retry,"sh-post-error")}
        <div class="sh-wrap">
          <div class="sh-col-gateway">
            ${Yt({host:this,gw:i,overallHealthy:a,units:n.units,showHeader:this._config.show_header!==!1,serverNowMs:p,expandedErrorDetails:this._expandedErrorDetails,text:u,onToggleErrorDetail:h})}
          </div>
          <div class="sh-col-units">
            ${n.units.length>0?Jt({host:this,data:n,units:n.units,roomNavigationEnabled:this._config.room_navigation_enabled,serverNowMs:p,expandedUnits:this._expandedUnits,expandedReadGroups:this._expandedReadGroups,expandedErrorDetails:this._expandedErrorDetails,text:u,onToggleUnit:m=>this._toggleUnit(m),onToggleReadGroups:m=>this._toggleReadGroups(m),onToggleErrorDetail:h}):Qt({host:this,data:n,settingsPath:this._config.settings_path,text:u})}
            ${Zt({data:n,expanded:this._selfTestExpanded,target:this._selfTestTarget,confirming:this._selfTestConfirm.is("start_selftest"),highWaterSteps:this._selfTestHighWaterSteps,submitting:this._selfTestSubmitting,error:this._selfTestError,text:u,onToggle:()=>this._toggleSelfTest(),onTargetChange:m=>{this._selfTestTarget=m,this._selfTestConfirm.close(!1)},onRequestStart:()=>this._openSelfTestConfirm(),onConfirmStart:m=>{this._startSelfTest(m)},onCancelConfirm:()=>this._cancelSelfTestConfirm(),onConfirmKeydown:this._selfTestConfirm.handleKeydown,onCancel:m=>{this._cancelSelfTest(m)},onDismissError:()=>this._dismissSelfTestError()})}
            ${this._renderCumulativeSection(n)}
          </div>
          ${this._renderFooter(n,t)}
        </div>
      </ha-card>
    `}};export{ss as MeltemSystemHealthCard};
