// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as he}from"./chunk-54P42GZG.js";import{a as E}from"./chunk-ZSWON2UR.js";import{$ as p,D as te,F as se,J as I,K as c,L as ae,M as G,O as re,P as ne,Q as ie,R as x,S as oe,T as b,W as le,X as ue,Y as _e,Z as ce,_ as de,b as z,c as i,f as u,h as N,j as B,k as F,l as W,m as V,o as Y,p as j,q,r as Z,s as Q,t as X,u as J,v as ee,w as g}from"./chunk-43IJ6ZF4.js";import{c as K,e as y,g as H,m as P,n as A,o as D,q as O}from"./chunk-SZ5I3RFR.js";var h={en:{title:"System & Modbus health",status_healthy:"All systems healthy",status_attention:"Attention needed",status_waiting:"Waiting for data",gateway_heading:"Gateway & Modbus link",conn_connected:"Connected",conn_disconnected:"Disconnected",conn_unknown:"Waiting\u2026",transport_serial:"USB serial",transport_rtu_over_tcp:"RTU over TCP",transport_modbus_tcp:"Modbus TCP",kpi_units:"Units online",kpi_units_reported:"{reported} reported",kpi_response_time:"Response time",kpi_success_rate:"Success (5 min)",kpi_last_answer:"Last answer",chip_rf_load:"RF load: {value}",chip_rf_messages:"{count} RF msgs/h",chip_uptime:"Uptime: {days} d",chip_backoff:"Backoff: {seconds} s",chip_timeouts:"Timeouts: {count}",last_job_error:"Last scheduler error: {error}",units_heading:"Unit communication & read health",unit_address:"#{slave}",unit_status_ok:"Healthy",unit_status_offline:"Offline",unit_fault_badge:"Fault",unit_rf_rssi:"{rssi} dBm",unit_rf_age:"RF {age}",fault_error_status:"Unit error",fault_rf_comm:"RF comm error",unit_chip_data_fresh:"Data fresh",unit_chip_data_stale:"Data stale",unit_chip_data_health:"Data health",unit_chip_updated:"Updated {age}",read_groups_label:"Read groups",read_groups_summary_ok:"{fresh}/{total} fresh",read_groups_summary_issues:"{issues} issue(s) \xB7 {fresh}/{total} fresh",read_groups_show_all:"Show all {count} groups",read_groups_hide_healthy:"Hide healthy groups",group_flow_control:"Mode & targets",group_status:"Unit status",group_temperature:"Temperatures",group_air_quality:"Air quality",group_filter:"Filter",group_hours:"Operating hours",group_fan_hours:"Fan motor hours",group_control_settings:"Control settings",group_rf_last_seen:"RF last seen",group_rf_signal:"RF signal",group_fresh:"Fresh",group_retrying:"Retrying",group_unsupported:"Unsupported",group_failures:"{count} failed",writes_label:"Recent commands",writes_none:"No recent command outcomes recorded.",write_control_setting:"Setting ({key})",write_external_input:"External input ({key})",write_setting_humidity_starting_point:"Humidity starting point",write_setting_humidity_min_level:"Humidity min level",write_setting_humidity_max_level:"Humidity max level",write_setting_co2_starting_point:"CO\u2082 starting point",write_setting_co2_min_level:"CO\u2082 min level",write_setting_co2_max_level:"CO\u2082 max level",write_status_superseded:"Replaced",last_room_error:"Last read error: {error}",open_room:"Open room",open_device:"Device page",cumulative_title:"Cumulative diagnostics",cumulative_since:"Period since {date}",cumulative_attempts:"Modbus attempts",cumulative_failures:"Modbus failures",cumulative_recycles:"Link recycles",cumulative_read_failures:"Failed read groups",cumulative_write_issues:"Command issues",cumulative_disabled_hint:"Persistent cumulative counters and the reset button are disabled by default. Enable them on the gateway device page to track long-term bus statistics.",cumulative_no_counters_hint:"No cumulative counter sensors are enabled yet. Enable individual counter entities on the gateway device page.",reset_counters_btn:"Reset counters",reset_confirm_prompt:"Reset all persisted communication counters and start a new period?",reset_confirm_btn:"Reset now",reset_toast:"Cumulative diagnostic counters reset",link_integration:"Integration options",link_repairs:"Repairs",link_gateway:"Gateway & diagnostics",ago_just_now:"just now",ago_seconds:"{value} s ago",ago_minutes:"{value} min ago",ago_hours:"{value} h ago",ago_days:"{value} d ago",age_seconds:"{value} s",age_minutes:"{value} min",age_hours:"{value} h",age_days:"{value} d",status_stale:"Stale",device_fault:"Device fault",value_error:"Value error"},de:{title:"System & Modbus-Status",status_healthy:"Alles in Ordnung",status_attention:"Pr\xFCfung erforderlich",status_waiting:"Warte auf Daten",gateway_heading:"Gateway & Modbus-Verbindung",conn_connected:"Verbunden",conn_disconnected:"Getrennt",conn_unknown:"Wartet\u2026",transport_serial:"USB-seriell",transport_rtu_over_tcp:"RTU \xFCber TCP",transport_modbus_tcp:"Modbus TCP",kpi_units:"Ger\xE4te online",kpi_units_reported:"{reported} gemeldet",kpi_response_time:"Antwortzeit",kpi_success_rate:"Erfolg (5\xA0Min.)",kpi_last_answer:"Letzte Antwort",chip_rf_load:"Funklast: {value}",chip_rf_messages:"{count} Funk-Nachr./h",chip_uptime:"Laufzeit: {days}\xA0T.",chip_backoff:"Pause: {seconds}\xA0s",chip_timeouts:"Timeouts: {count}",last_job_error:"Letzter Abfragefehler: {error}",units_heading:"Ger\xE4te-Status & Lesegruppen",unit_address:"Nr.\xA0{slave}",unit_status_ok:"OK",unit_status_offline:"Offline",unit_fault_badge:"St\xF6rung",unit_rf_rssi:"{rssi}\xA0dBm",unit_rf_age:"Funk {age}",fault_error_status:"Ger\xE4tefehler",fault_rf_comm:"Funkfehler",unit_chip_data_fresh:"Daten aktuell",unit_chip_data_stale:"Daten veraltet",unit_chip_data_health:"Datenstatus",unit_chip_updated:"Aktualisiert {age}",read_groups_label:"Lesegruppen",read_groups_summary_ok:"{fresh}/{total} aktuell",read_groups_summary_issues:"{issues} Problem(e) \xB7 {fresh}/{total} aktuell",read_groups_show_all:"Alle {count} Gruppen anzeigen",read_groups_hide_healthy:"Aktuelle Gruppen ausblenden",group_flow_control:"Modus & Sollwerte",group_status:"Ger\xE4testatus",group_temperature:"Temperaturen",group_air_quality:"Luftqualit\xE4t",group_filter:"Filter",group_hours:"Betriebsstunden",group_fan_hours:"L\xFCfterstunden",group_control_settings:"Regelkurven",group_rf_last_seen:"Letzter Funkkontakt",group_rf_signal:"Funksignal",group_fresh:"Aktuell",group_retrying:"Wiederholt",group_unsupported:"Nicht unterst\xFCtzt",group_failures:"{count} Fehler",writes_label:"Letzte Befehle",writes_none:"Keine aktuellen Befehlsr\xFCckmeldungen.",write_control_setting:"Einstellung ({key})",write_external_input:"Steuereingang ({key})",write_setting_humidity_starting_point:"Feuchte-Startpunkt",write_setting_humidity_min_level:"Feuchte-Min-Stufe",write_setting_humidity_max_level:"Feuchte-Max-Stufe",write_setting_co2_starting_point:"CO\u2082-Startpunkt",write_setting_co2_min_level:"CO\u2082-Min-Stufe",write_setting_co2_max_level:"CO\u2082-Max-Stufe",write_status_superseded:"Ersetzt",last_room_error:"Letzter Lesefehler: {error}",open_room:"Raum \xF6ffnen",open_device:"Ger\xE4teseite",cumulative_title:"Kumulative Diagnosez\xE4hler",cumulative_since:"Zeitraum seit {date}",cumulative_attempts:"Modbus-Versuche",cumulative_failures:"Modbus-Fehler",cumulative_recycles:"Neuverbindungen",cumulative_read_failures:"Fehlgeschl. Lesegruppen",cumulative_write_issues:"Befehlsprobleme",cumulative_disabled_hint:"Persistente kumulative Z\xE4hler und der Zur\xFCcksetzen-Button sind standardm\xE4\xDFig deaktiviert. Aktiviere sie bei Bedarf auf der Gateway-Ger\xE4teseite f\xFCr Langzeit-Statistiken.",cumulative_no_counters_hint:"Es sind noch keine kumulativen Z\xE4hlersensoren aktiviert. Aktiviere einzelne Z\xE4hler-Entit\xE4ten auf der Gateway-Ger\xE4teseite.",reset_counters_btn:"Z\xE4hler zur\xFCcksetzen",reset_confirm_prompt:"Alle gespeicherten Kommunikationsz\xE4hler zur\xFCcksetzen und neuen Zeitraum starten?",reset_confirm_btn:"Jetzt zur\xFCcksetzen",reset_toast:"Kumulative Diagnosez\xE4hler zur\xFCckgesetzt",link_integration:"Integrations-Optionen",link_repairs:"Reparaturen",link_gateway:"Gateway & Diagnose",ago_just_now:"gerade eben",ago_seconds:"vor {value}\xA0s",ago_minutes:"vor {value}\xA0Min.",ago_hours:"vor {value}\xA0Std.",ago_days:"vor {value}\xA0T.",age_seconds:"{value}\xA0s",age_minutes:"{value}\xA0Min.",age_hours:"{value}\xA0Std.",age_days:"{value}\xA0T.",status_stale:"Veraltet",device_fault:"Ger\xE4test\xF6rung",value_error:"Messwertfehler"}};var pe=98,Ke=90,He=new Set(["rf_last_seen","rf_signal","device_fault","value_error","fan_hours"]),Ee={flow_control:"group_flow_control",status:"group_status",temperature:"group_temperature",air_quality:"group_air_quality",filter:"group_filter",hours:"group_hours",fan_hours:"group_fan_hours",control_settings:"group_control_settings",rf_last_seen:"group_rf_last_seen",rf_signal:"group_rf_signal",device_fault:"device_fault",value_error:"value_error"},Ie={flow:"airflow",intensive:"intensive"},Ge={humidity_starting_point:"write_setting_humidity_starting_point",humidity_min_level:"write_setting_humidity_min_level",humidity_max_level:"write_setting_humidity_max_level",co2_starting_point:"write_setting_co2_starting_point",co2_min_level:"write_setting_co2_min_level",co2_max_level:"write_setting_co2_max_level"},Le={external_input_level:"field_external_input_level",external_input_on_delay:"field_external_input_on_delay",external_input_run_on:"field_external_input_run_on"};function L(a){return a.error_status===!0||a.device_fault===!0||a.value_error_status===!0||a.rf_comm_status===!0}function me(a){let n=a.gateway;if(!n)return"waiting";if(n.connected===!1)return"offline";let e=a.units.some(l=>{let d=k(l);return d==="offline"||d==="fault"||d==="stale"}),t=n.request_success_rate!==null&&n.request_success_rate<pe,s=n.reported_device_count!==null&&n.reported_device_count!==n.configured_unit_count,r=n.backoff_seconds!==null&&n.backoff_seconds>0,o=n.consecutive_timeouts>0;if(e||r||o||n.last_job_error!==null||t||s)return"attention";let _=a.units.some(l=>k(l)==="unknown");return n.connected===null||_?"waiting":"healthy"}function fe(a){switch(a){case"offline":return"red";case"attention":return"amber";case"waiting":return"blue";case"healthy":return"green"}}function ge(a){return a===null?"muted":a>=pe?"ok":a>=Ke?"warn":"error"}function k(a){return a.connectivity===!1?"offline":a.available?L(a)?"fault":a.data_health_stale===!0?"stale":"ok":a.connectivity===null?"unknown":"offline"}function M(a){if(a.stale===!0)return{state:"stale",tone:"warn",isIssue:!0,isWarnRow:!0};let n=a.consecutive_failures>0||a.last_error!==null;return a.stale===!1?n?{state:"retrying",tone:"warn",isIssue:!0,isWarnRow:!0}:{state:"fresh",tone:"ok",isIssue:!1,isWarnRow:!1}:n?He.has(a.group)&&a.last_successful_read===null&&a.last_attempt!==null?{state:"unsupported",tone:"muted",isIssue:!1,isWarnRow:!1}:{state:"retrying",tone:"warn",isIssue:!0,isWarnRow:!0}:{state:"waiting",tone:"muted",isIssue:!1,isWarnRow:!1}}function ve(a){let n=[],e=[],t=[];for(let s of a){let r=M(s);r.isIssue?n.push(s):r.state==="fresh"?t.push(s):e.push(s)}return{issueGroups:n,waitingGroups:e,healthyGroups:t}}function ye(a){return a==="rtu_over_tcp"?"transport_rtu_over_tcp":a==="modbus_tcp"?"transport_modbus_tcp":"transport_serial"}function be(a,n){let e=Ie[a];if(e)return c(g,n,e);let t=Ee[a];return t?c(h,n,t):a}function we(a,n){if(a==="airflow_levels")return c(g,n,"airflow");if(a==="operation_mode")return c(g,n,"sensor_control");if(a==="preset_mode")return c(g,n,"quick_mode");if(a==="intensive")return c(g,n,"intensive");if(a.startsWith("control_setting:")){let e=a.slice(16),t=Ge[e],s=t?c(h,n,t):e;return c(h,n,"write_control_setting",{key:s})}if(a.startsWith("external_input:")){let e=a.slice(15),t=Le[e],s=t?c(g,n,t):e;return c(h,n,"write_external_input",{key:s})}return a}function xe(a,n){if(a==="superseded")return{label:c(h,n,"write_status_superseded"),tone:"muted"};let e=te(a,null,ae(g,n),{showConfirmed:!0});if(!e)return{label:a,tone:"muted"};let t=a==="unverifiable"||e.tone==="neutral"?"muted":e.tone;return{label:e.label,tone:t}}function S(a,n,e){if(!a)return"\u2014";let t=Date.parse(a);if(!Number.isFinite(t))return"\u2014";let s=Math.max(0,Math.round((n-t)/1e3));return s<5?c(h,e,"ago_just_now"):s<60?c(h,e,"ago_seconds",{value:s}):s<3600?c(h,e,"ago_minutes",{value:Math.floor(s/60)}):s<86400?c(h,e,"ago_hours",{value:Math.floor(s/3600)}):c(h,e,"ago_days",{value:Math.floor(s/86400)})}function U(a,n){if(a===null||!Number.isFinite(a)||a<0)return"\u2014";let e=Math.round(a);return e<60?c(h,n,"age_seconds",{value:e}):e<3600?c(h,n,"age_minutes",{value:Math.floor(e/60)}):e<86400?c(h,n,"age_hours",{value:Math.floor(e/3600)}):c(h,n,"age_days",{value:Math.floor(e/86400)})}function ke(a,n){if(!a)return"\u2014";let e=Date.parse(a);return Number.isFinite(e)?P(e,{dateStyle:"medium",timeStyle:"short"},n):"\u2014"}var Se=z`
  .sh-wrap {
    display: flex;
    flex-direction: column;
    gap: 12px;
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

    .sh-wrap > .sh-links-footer {
      grid-column: 1 / -1;
    }
  }

  .sh-title {
    margin: 0;
  }

  .sh-post-error {
    margin-bottom: 10px;
  }

  .sh-section {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .sh-section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .sh-section-title {
    margin: 0;
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--primary-text-color);
  }

  .sh-gateway-head-badges {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  @container (min-width: 440px) {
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
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    max-width: 100%;
  }

  .sh-kpi-val-row {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    line-height: 1.25;
    min-width: 0;
    max-width: 100%;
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
    background: var(--error-color, #e53935);
  }

  .sh-kpi-sub {
    font-size: var(--mv-font-xs);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .sh-callout-live.is-empty.is-start {
    margin-block-end: -10px;
  }

  .sh-callout-live.is-empty.is-end {
    margin-block-start: -8px;
  }

  .sh-chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .sh-callout .mv-alert-row-title {
    font-size: var(--mv-font-xs);
    font-weight: 400;
    line-height: var(--mv-lh-normal);
  }

  .sh-unit-summary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
    padding: 10px 12px;
    border: none;
    background: transparent;
    color: var(--primary-text-color);
    font: inherit;
    cursor: pointer;
    text-align: start;
    transition: background-color 120ms ease;
  }

  .sh-unit-summary:hover {
    background: var(--mv-hover-bg);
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
    flex: 1 1 auto;
  }

  .sh-dot {
    width: 9px;
    height: 9px;
    border-radius: 50%;
    flex-shrink: 0;
    background: var(--secondary-text-color);
  }

  .sh-dot.ok {
    background: var(--mv-recovery-accent);
  }

  .sh-dot.stale {
    background: var(--mv-warn-accent);
  }

  .sh-dot.fault,
  .sh-dot.offline {
    background: var(--error-color, #e53935);
  }

  .sh-unit-text {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .sh-unit-name-line {
    display: flex;
    align-items: baseline;
    gap: 6px;
    flex-wrap: wrap;
  }

  .sh-unit-name {
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--primary-text-color);
  }

  .sh-unit-slave {
    font-size: var(--mv-font-xs);
    font-variant-numeric: tabular-nums;
    color: var(--secondary-text-color);
  }

  .sh-unit-sub {
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .sh-unit-right {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    flex-wrap: wrap;
    justify-content: flex-end;
  }

  .sh-chevron {
    --mdc-icon-size: 18px;
    color: var(--secondary-text-color);
    transition: transform 160ms ease;
  }

  .sh-chevron.open {
    transform: rotate(180deg);
  }

  .sh-unit-details {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 10px 12px 12px;
    background: var(--mv-surface-subtle);
    border-top: 1px solid var(--mv-divider);
  }

  .sh-groups-block {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .sh-groups-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .sh-groups-head-right {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .sh-groups-toggle {
    gap: 3px;
    background: var(--mv-surface-card);
    --mdc-icon-size: 15px;
  }

  .sh-subhead {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  .sh-group-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 4px;
  }

  @container (min-width: 440px) {
    .sh-group-grid {
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 4px 10px;
    }
  }

  .sh-group-row {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 5px 8px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-card);
    border: 1px solid var(--mv-divider);
  }

  .sh-group-row.is-warn {
    border-color: color-mix(in srgb, var(--warning-color, #f59e0b) 45%, transparent);
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 8%, var(--mv-surface-card));
  }

  .sh-group-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px;
  }

  .sh-group-name {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--primary-text-color);
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .sh-group-age {
    margin-inline-start: auto;
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .sh-group-meta {
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
    word-break: break-word;
  }

  .sh-writes-list {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .sh-write-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    padding: 5px 8px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-card);
    border: 1px solid var(--mv-divider);
    font-size: var(--mv-font-xs);
  }

  .sh-write-err {
    width: 100%;
    color: var(--secondary-text-color);
    word-break: break-word;
  }

  .sh-detail-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }

  :where(.sh-detail-actions) .mv-btn-secondary {
    background: var(--mv-surface-card);
  }

  :host(:dir(rtl)) .sh-detail-actions ha-icon[icon="mdi:arrow-right"] {
    transform: translateY(-1px) scaleX(-1);
  }

  .sh-hint {
    margin: 0;
    font-size: var(--mv-font-xs);
    line-height: 1.45;
    color: var(--mv-subtle-muted);
  }

  .sh-links-footer {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding-top: 10px;
    border-top: 1px solid var(--mv-divider);
  }

  @media (prefers-reduced-motion: reduce) {
    .sh-chevron,
    .sh-unit-summary {
      transition: none;
    }
  }
`;var w=O("meltem-system-health-card"),Me="meltem_ventilation/system_health",Ue="meltem_ventilation/subscribe_system_health",Pe={offline:{tone:"error",icon:"mdi:lan-disconnect",commonKey:"gateway_offline"},attention:{tone:"warn",icon:"mdi:alert-outline",cardKey:"status_attention"},waiting:{tone:"info",icon:"mdi:clock-outline",cardKey:"status_waiting"},healthy:{tone:"ok",icon:"mdi:check-circle-outline",cardKey:"status_healthy"}},Ae={offline:{tone:"error",cardKey:"unit_status_offline"},fault:{tone:"error",cardKey:"unit_fault_badge"},stale:{tone:"warn",cardKey:"status_stale"},ok:{tone:"ok",cardKey:"unit_status_ok"},unknown:{tone:"muted",commonKey:"waiting"}},De={stale:{cardKey:"status_stale"},retrying:{cardKey:"group_retrying"},unsupported:{cardKey:"group_unsupported"},fresh:{cardKey:"group_fresh"},waiting:{commonKey:"waiting"}},Oe=[{flag:"error_status",icon:"mdi:alert-circle-outline",labelKey:"fault_error_status"},{flag:"device_fault",icon:"mdi:alert-octagon-outline",labelKey:"device_fault"},{flag:"value_error_status",icon:"mdi:alert-outline",labelKey:"value_error"},{flag:"rf_comm_status",icon:"mdi:radio-tower",labelKey:"fault_rf_comm"}],ze=[{field:"modbus_attempts_total",entityKey:"gateway_modbus_attempts_total",labelKey:"cumulative_attempts"},{field:"modbus_failures_total",entityKey:"gateway_modbus_failures_total",labelKey:"cumulative_failures"},{field:"link_recycles_total",entityKey:"gateway_link_recycles_total",labelKey:"cumulative_recycles"},{field:"failed_read_groups_total",entityKey:"gateway_failed_read_groups_total",labelKey:"cumulative_read_failures"},{field:"write_issues_total",entityKey:"gateway_write_issues_total",labelKey:"cumulative_write_issues"}];function Re(a){return a.replace(/[^a-zA-Z0-9_-]/g,"_")}function R(a){return a==="muted"?void 0:a}function Ce(a){return a===!0?{icon:"mdi:lan-connect",textKey:"conn_connected"}:a===!1?{icon:"mdi:lan-disconnect",textKey:"conn_disconnected"}:{icon:"mdi:lan-pending",textKey:"conn_unknown"}}var Te=class extends N{constructor(){super();this._cumulativeUserToggled=!1;this._resetGen=0;this._onVisibilityChange=()=>{typeof document<"u"&&!document.hidden&&this._hasVisibleRelativeTimestamps()&&(this._nowMs=Date.now())};this._config={},this._expandedUnits=new Set,this._expandedReadGroups=new Set,this._cumulativeExpanded=!1,this._confirmReset=!1,this._resetting=!1,this._nowMs=Date.now(),this._widget=new ee(this,{subscribeType:Ue,fallbackType:Me,getParams:()=>({language:I(this._widget.hass,this._config.language)}),getWatchKey:()=>this._watchKey(),onData:e=>{this._nowMs=Date.now(),e.cumulative?.reset_button_entity_id||(this._confirmReset=!1)}}),this._clock=new he(this)}static{this.styles=[B,W,F,Z,V,j,Y,Q,q,X,Se]}static{this.properties={_config:{state:!0},_expandedUnits:{state:!0},_expandedReadGroups:{state:!0},_cumulativeExpanded:{state:!0},_confirmReset:{state:!0},_resetting:{state:!0},_nowMs:{state:!0}}}static getStubConfig(){return w.stubConfig()}static getConfigForm(){return w.configForm?w.configForm():{schema:[]}}connectedCallback(){super.connectedCallback(),typeof document<"u"&&document.addEventListener("visibilitychange",this._onVisibilityChange),this._clock.ensure(()=>{(typeof document>"u"||!document.hidden)&&this._hasVisibleRelativeTimestamps()&&(this._nowMs=Date.now())},1e4)}disconnectedCallback(){super.disconnectedCallback(),typeof document<"u"&&document.removeEventListener("visibilitychange",this._onVisibilityChange),this._resetGen+=1,this._resetting=!1}setConfig(e){let t=e&&typeof e=="object"?e:{};this._config={...t,room_navigation_enabled:typeof t.room_navigation_enabled=="boolean"?t.room_navigation_enabled:void 0};let s=!!this._config.default_expand_diagnostics;(!this._cumulativeUserToggled||s!==this._lastDefaultExpandDiag)&&(this._cumulativeExpanded=s,this._lastDefaultExpandDiag=s),this._widget.resetForConfig(!1)}set hass(e){this._widget.setHass(e)}get hass(){return this._widget.hass??void 0}getCardSize(){return A(w)}getGridOptions(){return D(w)}_hasVisibleRelativeTimestamps(){let e=this._widget.data;return!!(e?.found&&e.gateway)}_watchKey(){let e=this._widget.data;if(!e)return"";let t=[...Object.values(e.gateway?.entities??{}),...Object.values(e.cumulative.entities)];for(let s of e.units)t.push(...Object.values(s.entities));return se(this._widget.hass?.states,t)}_lang(){return I(this._widget.hass,this._config.language,this._widget.data?.language)}_t(e,t){return c(h,this._lang(),e,t)}_common(e,t){return c(g,this._lang(),e,t)}_resolveLabel(e){return e.commonKey?this._common(e.commonKey):this._t(e.cardKey)}_serverNow(){return this._widget.serverNowMs(this._nowMs)}_toggleUnit(e){let t=new Set(this._expandedUnits);t.has(e)?t.delete(e):(t.add(e),this._nowMs=Date.now()),this._expandedUnits=t}_toggleReadGroups(e){let t=new Set(this._expandedReadGroups);t.has(e)?t.delete(e):t.add(e),this._expandedReadGroups=t}_openResetConfirm(){this._confirmReset=!0,x(this,".sh-confirm-cancel")}_cancelResetConfirm(){this._confirmReset=!1,x(this,".sh-reset-trigger")}async _confirmResetCounters(e){let t=this._widget.hass;if(!t||this._resetting)return;let s=++this._resetGen;this._resetting=!0;try{if(await oe(t,"button","press",{},{entity_id:e}),s!==this._resetGen||!this.isConnected)return;this._confirmReset=!1,E(this._t("reset_toast"),{kind:"success",host:this}),this._widget.isSubscribed||(this._widget.invalidateWatchKey(),this._widget.refresh()),x(this,".sh-reset-trigger")}catch(r){if(s!==this._resetGen||!this.isConnected)return;E(J(r,void 0,this._lang()),{kind:"error",host:this})}finally{s===this._resetGen&&(this._resetting=!1)}}_renderNavLink(e,t,s,r=!1){return i`
      <a
        class="mv-btn-secondary"
        href=${r?ne(e):e}
        @click=${o=>ie(o,e)}
      >
        <ha-icon icon=${t} aria-hidden="true"></ha-icon>
        ${s}
      </a>
    `}_renderHeader(e){if(this._config.show_header===!1)return u;let t=Pe[e];return ce({icon:"mdi:heart-pulse",title:this._t("title"),titleClass:"sh-title",heading:!0,trailing:p(this,{icon:t.icon,label:this._resolveLabel(t),tone:t.tone})})}_renderCallout(e,t){return i`
      <div
        class="mv-live-region sh-callout-live ${e?"":`is-empty is-${t}`}"
        role="status"
        aria-live="polite"
      >
        ${e?de({severity:"warning",icon:"mdi:alert-outline",title:e,extraClass:"sh-callout"}):u}
      </div>
    `}_renderGatewaySection(e,t){let s=this._lang(),r=Ce(e.connected),o=e.connected===!0?t?"subtle":"ok":e.connected===!1?"error":"info",_=ge(e.request_success_rate),l=e.configured_unit_count===0?"muted":e.available_unit_count===0&&e.connected===!1?"error":e.available_unit_count<e.configured_unit_count?"warn":"ok",d=e.reported_device_count!==null&&e.reported_device_count!==e.configured_unit_count?this._t("kpi_units_reported",{reported:e.reported_device_count}):"",v=e.mean_response_time_ms!==null?`${K(e.mean_response_time_ms,0,s)} ms`:"\u2014",C=e.request_success_rate!==null?H(e.request_success_rate,0,s):"\u2014",T=S(e.last_answer_iso,this._serverNow(),s),m=[];return e.rf_load_current_hour!==null&&m.push(p(this,{icon:"mdi:radio-tower",label:this._t("chip_rf_load",{value:H(e.rf_load_current_hour,2,s)}),entityId:e.entities.gateway_rf_load_current_hour})),e.rf_messages_current_hour!==null&&m.push(p(this,{icon:"mdi:message-processing-outline",label:this._t("chip_rf_messages",{count:y(e.rf_messages_current_hour,s)}),entityId:e.entities.gateway_rf_messages_current_hour})),e.uptime_days!==null&&m.push(p(this,{icon:"mdi:timer-outline",label:this._t("chip_uptime",{days:K(e.uptime_days,1,s)}),entityId:e.entities.gateway_uptime})),e.backoff_seconds!==null&&e.backoff_seconds>0&&m.push(p(this,{icon:"mdi:clock-alert-outline",label:this._t("chip_backoff",{seconds:Math.round(e.backoff_seconds)}),tone:"warn"})),e.consecutive_timeouts>0&&m.push(p(this,{icon:"mdi:alert-outline",label:this._t("chip_timeouts",{count:y(e.consecutive_timeouts,s)}),tone:"warn"})),i`
      <section class="sh-section">
        <div class="sh-section-head">
          <h3 class="sh-section-title">${this._t("gateway_heading")}</h3>
          <div class="sh-gateway-head-badges">
            <span class="mv-chip is-muted">
              ${this._t(ye(e.connection_type))}
            </span>
            ${p(this,{icon:r.icon,label:this._t(r.textKey),entityId:e.entities.gateway_connectivity,tone:o})}
          </div>
        </div>

        <div class="mv-kpi-grid sh-kpi-grid">
          ${this._renderKpiTile(this._t("kpi_units"),`${e.available_unit_count}/${e.configured_unit_count}`,d,l,e.entities.gateway_connected_devices)}
          ${this._renderKpiTile(this._t("kpi_response_time"),v,"","muted",e.entities.gateway_response_time)}
          ${this._renderKpiTile(this._t("kpi_success_rate"),C,"",_,e.entities.gateway_success_rate)}
          ${this._renderKpiTile(this._t("kpi_last_answer"),T,"",e.connected===!1?"error":"muted",e.entities.gateway_last_answer)}
        </div>

        ${m.length>0?i`<div class="sh-chip-row">${m}</div>`:u}
        ${this._renderCallout(e.last_job_error?this._t("last_job_error",{error:e.last_job_error}):null,"end")}
      </section>
    `}_renderKpiTile(e,t,s,r,o){let _=r==="warn"?" is-warn":r==="error"?" is-error":"",d=i`
      <span class="sh-kpi-label">${e}</span>
      <span class="sh-kpi-val-row">
        ${r==="ok"||r==="warn"||r==="error"?i`<span class="sh-kpi-dot ${r}" aria-hidden="true"></span>`:u}
        <span class="mv-kpi-val">${t}</span>
      </span>
      ${s?i`<span class="sh-kpi-sub">${s}</span>`:u}
    `;return o?i`
        <button
          type="button"
          class="mv-kpi-tile${_}"
          @click=${()=>G(this,o)}
        >
          ${d}
        </button>
      `:i`<div class="mv-kpi-tile${_}">${d}</div>`}_renderUnitsSection(e){return i`
      <section class="sh-section">
        <div class="sh-section-head">
          <h3 class="sh-section-title">${this._t("units_heading")}</h3>
        </div>
        <div class="mv-bordered-list">
          ${e.map(t=>this._renderUnitRow(t))}
        </div>
      </section>
    `}_renderUnitRow(e){let t=this._lang(),s=k(e),r=Ae[s],o=this._expandedUnits.has(e.key),_=`sh-unit-panel-${Re(e.key)}`,l=L(e);return i`
      <div class="mv-bordered-row">
        <button
          type="button"
          class="sh-unit-summary"
          aria-expanded=${o?"true":"false"}
          aria-controls=${o?_:u}
          @click=${()=>this._toggleUnit(e.key)}
        >
          <span class="sh-unit-left">
            <span class="sh-dot ${s}" aria-hidden="true"></span>
            <span class="sh-unit-text">
              <span class="sh-unit-name-line">
                <span class="sh-unit-name">${e.name}</span>
                <span class="sh-unit-slave">
                  ${this._t("unit_address",{slave:e.slave})} · ${e.profile_label}
                </span>
              </span>
              ${e.rf_signal_strength!==null||e.rf_last_seen_age_seconds!==null?i`
                      <span class="sh-unit-sub">
                        ${e.rf_signal_strength!==null?this._t("unit_rf_rssi",{rssi:y(e.rf_signal_strength,t)}):""}${e.rf_signal_strength!==null&&e.rf_last_seen_age_seconds!==null?" \xB7 ":""}${e.rf_last_seen_age_seconds!==null?this._t("unit_rf_age",{age:U(e.rf_last_seen_age_seconds,t)}):""}
                      </span>
                    `:u}
            </span>
          </span>

          <span class="sh-unit-right">
            ${s!=="fault"&&l?i`<span class="mv-chip is-compact is-error">${this._t("unit_fault_badge")}</span>`:u}
            ${s==="fault"&&e.data_health_stale===!0?i`<span class="mv-chip is-compact is-warn">${this._t("status_stale")}</span>`:u}
            <span class="mv-chip is-compact${b(R(r.tone))}">
              ${this._resolveLabel(r)}
            </span>
            <ha-icon
              class="sh-chevron ${o?"open":""}"
              icon="mdi:chevron-down"
              aria-hidden="true"
            ></ha-icon>
          </span>
        </button>

        ${o?this._renderUnitDetails(e,_):u}
      </div>
    `}_renderUnitTelemetryChips(e,t,s){let r=[];for(let o of Oe)e[o.flag]===!0&&r.push(p(this,{icon:o.icon,label:this._t(o.labelKey),entityId:e.entities[o.flag],tone:"error"}));if(e.entities.connectivity){let o=Ce(e.connectivity);r.push(p(this,{icon:o.icon,label:this._t(o.textKey),entityId:e.entities.connectivity,tone:e.connectivity===!1?"error":void 0}))}if(e.entities.data_health){let o=e.data_health_stale===!0?"unit_chip_data_stale":e.data_health_stale===!1?"unit_chip_data_fresh":"unit_chip_data_health";r.push(p(this,{icon:"mdi:heart-pulse",label:this._t(o),entityId:e.entities.data_health,tone:e.data_health_stale===!0?"warn":void 0}))}return(e.last_successful_update!==null||e.entities.last_successful_update)&&r.push(p(this,{icon:"mdi:clock-check-outline",label:this._t("unit_chip_updated",{age:S(e.last_successful_update,s,t)}),entityId:e.entities.last_successful_update})),e.rf_signal_strength!==null&&r.push(p(this,{icon:"mdi:signal-variant",label:this._t("unit_rf_rssi",{rssi:y(e.rf_signal_strength,t)}),entityId:e.entities.rf_signal_strength})),e.rf_last_seen_age_seconds!==null&&r.push(p(this,{icon:"mdi:radio-tower",label:this._t("unit_rf_age",{age:U(e.rf_last_seen_age_seconds,t)}),entityId:e.entities.rf_last_seen_age_seconds})),r.length>0?i`<div class="sh-chip-row">${r}</div>`:u}_renderReadGroupsBlock(e,t,s){if(e.read_groups.length===0)return u;let{issueGroups:r,waitingGroups:o,healthyGroups:_}=ve(e.read_groups),l=e.read_groups.length,d=l<=4||this._expandedReadGroups.has(e.key),v=d?[...r,...o,..._]:[...r,...o],C=r.length>0?this._t("read_groups_summary_issues",{issues:r.length,fresh:_.length,total:l}):this._t("read_groups_summary_ok",{fresh:_.length,total:l}),T=r.length>0?"warn":_.length===l?"ok":"muted",m=`sh-unit-groups-${Re(e.key)}`;return i`
      <div class="sh-groups-block">
        <div class="sh-groups-head">
          <span class="sh-subhead">${this._t("read_groups_label")}</span>
          <span class="sh-groups-head-right">
            <span class="mv-chip is-compact${b(R(T))}">
              ${C}
            </span>
            ${l>4&&_.length>0?i`
                    <button
                      type="button"
                      class="mv-chip sh-groups-toggle"
                      aria-expanded=${d?"true":"false"}
                      aria-controls=${v.length>0?m:u}
                      @click=${()=>this._toggleReadGroups(e.key)}
                    >
                      <span>
                        ${d?this._t("read_groups_hide_healthy"):this._t("read_groups_show_all",{count:l})}
                      </span>
                      <ha-icon
                        icon=${d?"mdi:chevron-up":"mdi:chevron-down"}
                        aria-hidden="true"
                      ></ha-icon>
                    </button>
                  `:u}
          </span>
        </div>
        ${v.length>0?i`
                <div id=${m} class="sh-group-grid">
                  ${v.map(f=>{let $=M(f),$e=this._resolveLabel(De[$.state]);return i`
                      <div class="sh-group-row ${$.isWarnRow?"is-warn":""}">
                        <div class="sh-group-top">
                          <span class="sh-group-name">
                            ${be(f.group,t)}
                          </span>
                          <span class="sh-group-age">
                            ${S(f.last_successful_read,s,t)}
                          </span>
                          <span class="mv-chip is-compact${b(R($.tone))}">
                            ${$e}
                          </span>
                        </div>
                        ${f.consecutive_failures>0||f.last_error?i`
                                <div class="sh-group-meta">
                                  ${f.consecutive_failures>0?this._t("group_failures",{count:f.consecutive_failures}):""}${f.consecutive_failures>0&&f.last_error?" \xB7 ":""}${f.last_error??""}
                                </div>
                              `:u}
                      </div>
                    `})}
                </div>
              `:u}
      </div>
    `}_renderUnitDetails(e,t){let s=this._lang(),r=this._serverNow(),o=re(e.navigation_path,this._config.room_navigation_enabled),_=e.entities.connectivity??e.entities.data_health??e.entities.error_status,l=o||!!_||!!e.device_url;return i`
      <div id=${t} class="sh-unit-details">
        ${this._renderCallout(e.last_room_error?this._t("last_room_error",{error:e.last_room_error}):null,"start")}

        ${this._renderUnitTelemetryChips(e,s,r)}
        ${this._renderReadGroupsBlock(e,s,r)}

        <div>
          <div class="sh-subhead">${this._t("writes_label")}</div>
          ${e.recent_writes.length>0?i`
                  <div class="sh-writes-list">
                    ${e.recent_writes.map(d=>{let v=xe(d.status,s);return i`
                        <div class="sh-write-row">
                          <span>${we(d.write_key,s)}</span>
                          <span class="mv-chip is-compact${b(R(v.tone))}">
                            ${v.label}
                          </span>
                          ${d.last_error?i`<span class="sh-write-err">${d.last_error}</span>`:u}
                        </div>
                      `})}
                  </div>
                `:i`<p class="sh-hint">${this._t("writes_none")}</p>`}
        </div>

        ${l?i`
                <div class="sh-detail-actions">
                  ${o?this._renderNavLink(e.navigation_path,"mdi:arrow-right",this._t("open_room"),!0):_?i`
                            <button
                              type="button"
                              class="mv-btn-secondary"
                              @click=${()=>G(this,_)}
                            >
                              <ha-icon icon="mdi:information-outline" aria-hidden="true"></ha-icon>
                              ${this._common("open_details")}
                            </button>
                          `:u}
                  ${e.device_url?this._renderNavLink(e.device_url,"mdi:cog-outline",this._t("open_device")):u}
                </div>
              `:u}
      </div>
    `}_renderCumulativeSection(e){let t=this._lang(),s=e.cumulative,r=e.gateway?.device_url??null;if(!s.any_enabled&&!r)return u;let o=s.reset_button_entity_id,_=ze.flatMap(l=>{let d=s[l.field];return d!==null?[{label:this._t(l.labelKey),value:d,entityId:s.entities[l.entityKey]}]:[]});return i`
      <div class="mv-disclosure">
        <button
          type="button"
          class="mv-disclosure-btn"
          aria-expanded=${this._cumulativeExpanded?"true":"false"}
          aria-controls=${this._cumulativeExpanded?"sh-cumulative-panel":u}
          @click=${()=>{this._cumulativeUserToggled=!0,this._cumulativeExpanded=!this._cumulativeExpanded,this._cumulativeExpanded||(this._confirmReset=!1)}}
        >
          <span class="mv-disclosure-left">
            <ha-icon icon="mdi:counter" aria-hidden="true"></ha-icon>
            <span>${this._t("cumulative_title")}</span>
          </span>
          <span class="mv-disclosure-right">
            <span class="mv-chip is-compact${s.any_enabled?" is-info":""}">
              ${this._common(s.any_enabled?"active":"optional")}
            </span>
            <ha-icon
              class="sh-chevron ${this._cumulativeExpanded?"open":""}"
              icon="mdi:chevron-down"
              aria-hidden="true"
            ></ha-icon>
          </span>
        </button>

        ${this._cumulativeExpanded?i`
                <div id="sh-cumulative-panel" class="mv-disclosure-body">
                  ${s.any_enabled?i`
                          ${s.period_started_at?i`
                                  <p class="sh-hint">
                                    ${this._t("cumulative_since",{date:ke(s.period_started_at,t)})}
                                  </p>
                                `:u}
                          ${_.length>0?i`
                                  <div class="mv-kpi-grid sh-cum-grid">
                                    ${_.map(l=>this._renderKpiTile(l.label,y(l.value,t),"","muted",l.entityId))}
                                  </div>
                                `:i`<p class="sh-hint">${this._t("cumulative_no_counters_hint")}</p>`}
                          ${o?this._confirmReset?i`
                                    <div
                                      id="sh-reset-confirm-bar"
                                      class="mv-confirm-bar is-warn"
                                      role="region"
                                      aria-label=${this._t("reset_counters_btn")}
                                      @keydown=${l=>{l.key==="Escape"&&!this._resetting&&(l.preventDefault(),this._cancelResetConfirm())}}
                                    >
                                      <span role="status">${this._t("reset_confirm_prompt")}</span>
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
                                          @click=${()=>this._confirmResetCounters(o)}
                                        >
                                          ${this._t("reset_confirm_btn")}
                                        </button>
                                      </div>
                                    </div>
                                  `:i`
                                    <div>
                                      <button
                                        type="button"
                                        class="mv-btn-secondary sh-reset-trigger"
                                        @click=${()=>this._openResetConfirm()}
                                      >
                                        <ha-icon icon="mdi:restart" aria-hidden="true"></ha-icon>
                                        ${this._t("reset_counters_btn")}
                                      </button>
                                    </div>
                                  `:u}
                        `:i`
                          <p class="sh-hint">${this._t("cumulative_disabled_hint")}</p>
                          ${r?i`
                                  <div>
                                    ${this._renderNavLink(r,"mdi:cog-outline",this._t("link_gateway"))}
                                  </div>
                                `:u}
                        `}
                </div>
              `:u}
      </div>
    `}_renderQuickLinks(e){let t=e.gateway?.device_url??null,s=[];return e.integration_url&&s.push({url:e.integration_url,icon:"mdi:tune",label:this._t("link_integration")}),e.repairs_url&&s.push({url:e.repairs_url,icon:"mdi:wrench-outline",label:this._t("link_repairs")}),t&&s.push({url:t,icon:"mdi:router-network",label:this._t("link_gateway")}),s.length===0?u:i`
      <div class="sh-links-footer">
        ${s.map(r=>this._renderNavLink(r.url,r.icon,r.label))}
      </div>
    `}render(){let e=this._lang(),{data:t,loading:s,error:r}=this._widget,o=_e({loading:s,hasData:!!t,error:r,lang:e,skeletonHeights:[24,72,72],onRetry:()=>this._widget.retry(),emptyMessage:t&&(!t.found||!t.gateway)?this._common("no_units"):null,emptyIcon:"mdi:heart-pulse"});if(o||!t||!t.gateway)return o;let _=me(t),l=fe(_),d=_==="healthy";return i`
      <ha-card class="tone-${l}">
        ${this._renderHeader(_)}
        ${r?i`
                <div class="sh-post-error">
                  ${le(r,this._common("retry"),()=>this._widget.retry())}
                </div>
              `:u}
        <div class="sh-wrap">
          <div class="sh-col-gateway">
            ${this._renderGatewaySection(t.gateway,d)}
          </div>
          <div class="sh-col-units">
            ${t.units.length>0?this._renderUnitsSection(t.units):ue(this._common("no_units"),"mdi:air-filter")}
            ${this._renderCumulativeSection(t)}
          </div>
          ${this._renderQuickLinks(t)}
        </div>
      </ha-card>
    `}};export{Te as MeltemSystemHealthCard};
