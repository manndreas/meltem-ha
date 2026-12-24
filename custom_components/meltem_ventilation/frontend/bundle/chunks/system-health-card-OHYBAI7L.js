// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as re}from"./chunk-CBKLHZ57.js";import{a as H}from"./chunk-ESLPT3NU.js";import{C as M,D as l,F as x,G as X,H as J,I as ee,J as te,K as se,L as G,M as ie,a as z,b as a,e as c,g as O,i as B,l as N,m as F,n as W,p as j,q as Y,r as V,s as q,t as Z,u as Q,v as h}from"./chunk-WXXE6WWC.js";import{c as C,e as v,g as E,l as A,m as I,n as K,p as D}from"./chunk-NDTPOFRI.js";var m={en:{title:"System & Modbus health",status_healthy:"All systems healthy",status_attention:"Attention needed",status_waiting:"Waiting for data",gateway_heading:"Gateway & Modbus link",conn_connected:"Connected",conn_disconnected:"Disconnected",conn_unknown:"Waiting\u2026",transport_serial:"USB serial",transport_rtu_over_tcp:"RTU over TCP",transport_modbus_tcp:"Modbus TCP",kpi_units:"Units online",kpi_units_reported:"{reported} reported",kpi_response_time:"Response time",kpi_success_rate:"Success (5 min)",kpi_last_answer:"Last answer",chip_rf_load:"RF load: {value}",chip_rf_messages:"{count} RF msgs/h",chip_uptime:"Uptime: {days} d",chip_backoff:"Backoff: {seconds} s",chip_timeouts:"Timeouts: {count}",last_job_error:"Last scheduler error: {error}",units_heading:"Unit communication & read health",unit_address:"#{slave}",unit_status_ok:"Healthy",unit_status_offline:"Offline",unit_fault_badge:"Fault",unit_rf_rssi:"{rssi} dBm",unit_rf_age:"RF {age}",fault_error_status:"Unit error",fault_rf_comm:"RF comm error",unit_chip_data_fresh:"Data fresh",unit_chip_data_stale:"Data stale",unit_chip_data_health:"Data health",unit_chip_updated:"Updated {age}",read_groups_label:"Read groups",read_groups_summary_ok:"{fresh}/{total} fresh",read_groups_summary_issues:"{issues} issue(s) \xB7 {fresh}/{total} fresh",read_groups_show_all:"Show all {count} groups",read_groups_hide_healthy:"Hide healthy groups",group_flow_control:"Mode & targets",group_status:"Unit status",group_temperature:"Temperatures",group_air_quality:"Air quality",group_filter:"Filter",group_hours:"Operating hours",group_fan_hours:"Fan motor hours",group_control_settings:"Control settings",group_rf_last_seen:"RF last seen",group_rf_signal:"RF signal",group_fresh:"Fresh",group_retrying:"Retrying",group_unsupported:"Unsupported",group_failures:"{count} failed",writes_label:"Recent commands",writes_none:"No recent command outcomes recorded.",write_control_setting:"Setting ({key})",write_external_input:"External input ({key})",write_setting_humidity_starting_point:"Humidity starting point",write_setting_humidity_min_level:"Humidity min level",write_setting_humidity_max_level:"Humidity max level",write_setting_co2_starting_point:"CO\u2082 starting point",write_setting_co2_min_level:"CO\u2082 min level",write_setting_co2_max_level:"CO\u2082 max level",write_status_superseded:"Replaced",last_room_error:"Last read error: {error}",open_room:"Open room",open_device:"Device page",cumulative_title:"Cumulative diagnostics",cumulative_since:"Period since {date}",cumulative_attempts:"Modbus attempts",cumulative_failures:"Modbus failures",cumulative_recycles:"Link recycles",cumulative_read_failures:"Failed read groups",cumulative_write_issues:"Command issues",cumulative_disabled_hint:"Persistent cumulative counters and the reset button are disabled by default. Enable them on the gateway device page to track long-term bus statistics.",cumulative_no_counters_hint:"No cumulative counter sensors are enabled yet. Enable individual counter entities on the gateway device page.",reset_counters_btn:"Reset counters",reset_confirm_prompt:"Reset all persisted communication counters and start a new period?",reset_confirm_btn:"Reset now",reset_toast:"Cumulative diagnostic counters reset",link_integration:"Integration options",link_repairs:"Repairs",link_gateway:"Gateway & diagnostics",ago_just_now:"just now",ago_seconds:"{value} s ago",ago_minutes:"{value} min ago",ago_hours:"{value} h ago",ago_days:"{value} d ago",age_seconds:"{value} s",age_minutes:"{value} min",age_hours:"{value} h",age_days:"{value} d",status_stale:"Stale",device_fault:"Device fault",value_error:"Value error"},de:{title:"System & Modbus-Status",status_healthy:"Alles in Ordnung",status_attention:"Pr\xFCfung erforderlich",status_waiting:"Warte auf Daten",gateway_heading:"Gateway & Modbus-Verbindung",conn_connected:"Verbunden",conn_disconnected:"Getrennt",conn_unknown:"Wartet\u2026",transport_serial:"USB-seriell",transport_rtu_over_tcp:"RTU \xFCber TCP",transport_modbus_tcp:"Modbus TCP",kpi_units:"Ger\xE4te online",kpi_units_reported:"{reported} gemeldet",kpi_response_time:"Antwortzeit",kpi_success_rate:"Erfolg (5\xA0Min.)",kpi_last_answer:"Letzte Antwort",chip_rf_load:"Funklast: {value}",chip_rf_messages:"{count} Funk-Nachr./h",chip_uptime:"Laufzeit: {days}\xA0T.",chip_backoff:"Pause: {seconds}\xA0s",chip_timeouts:"Timeouts: {count}",last_job_error:"Letzter Abfragefehler: {error}",units_heading:"Ger\xE4te-Status & Lesegruppen",unit_address:"Nr.\xA0{slave}",unit_status_ok:"OK",unit_status_offline:"Offline",unit_fault_badge:"St\xF6rung",unit_rf_rssi:"{rssi}\xA0dBm",unit_rf_age:"Funk {age}",fault_error_status:"Ger\xE4tefehler",fault_rf_comm:"Funkfehler",unit_chip_data_fresh:"Daten aktuell",unit_chip_data_stale:"Daten veraltet",unit_chip_data_health:"Datenstatus",unit_chip_updated:"Aktualisiert {age}",read_groups_label:"Lesegruppen",read_groups_summary_ok:"{fresh}/{total} aktuell",read_groups_summary_issues:"{issues} Problem(e) \xB7 {fresh}/{total} aktuell",read_groups_show_all:"Alle {count} Gruppen anzeigen",read_groups_hide_healthy:"Aktuelle Gruppen ausblenden",group_flow_control:"Modus & Sollwerte",group_status:"Ger\xE4testatus",group_temperature:"Temperaturen",group_air_quality:"Luftqualit\xE4t",group_filter:"Filter",group_hours:"Betriebsstunden",group_fan_hours:"L\xFCfterstunden",group_control_settings:"Regelkurven",group_rf_last_seen:"Letzter Funkkontakt",group_rf_signal:"Funksignal",group_fresh:"Aktuell",group_retrying:"Wiederholt",group_unsupported:"Nicht unterst\xFCtzt",group_failures:"{count} Fehler",writes_label:"Letzte Befehle",writes_none:"Keine aktuellen Befehlsr\xFCckmeldungen.",write_control_setting:"Einstellung ({key})",write_external_input:"Steuereingang ({key})",write_setting_humidity_starting_point:"Feuchte-Startpunkt",write_setting_humidity_min_level:"Feuchte-Min-Stufe",write_setting_humidity_max_level:"Feuchte-Max-Stufe",write_setting_co2_starting_point:"CO\u2082-Startpunkt",write_setting_co2_min_level:"CO\u2082-Min-Stufe",write_setting_co2_max_level:"CO\u2082-Max-Stufe",write_status_superseded:"Ersetzt",last_room_error:"Letzter Lesefehler: {error}",open_room:"Raum \xF6ffnen",open_device:"Ger\xE4teseite",cumulative_title:"Kumulative Diagnosez\xE4hler",cumulative_since:"Zeitraum seit {date}",cumulative_attempts:"Modbus-Versuche",cumulative_failures:"Modbus-Fehler",cumulative_recycles:"Neuverbindungen",cumulative_read_failures:"Fehlgeschl. Lesegruppen",cumulative_write_issues:"Befehlsprobleme",cumulative_disabled_hint:"Persistente kumulative Z\xE4hler und der Zur\xFCcksetzen-Button sind standardm\xE4\xDFig deaktiviert. Aktiviere sie bei Bedarf auf der Gateway-Ger\xE4teseite f\xFCr Langzeit-Statistiken.",cumulative_no_counters_hint:"Es sind noch keine kumulativen Z\xE4hlersensoren aktiviert. Aktiviere einzelne Z\xE4hler-Entit\xE4ten auf der Gateway-Ger\xE4teseite.",reset_counters_btn:"Z\xE4hler zur\xFCcksetzen",reset_confirm_prompt:"Alle gespeicherten Kommunikationsz\xE4hler zur\xFCcksetzen und neuen Zeitraum starten?",reset_confirm_btn:"Jetzt zur\xFCcksetzen",reset_toast:"Kumulative Diagnosez\xE4hler zur\xFCckgesetzt",link_integration:"Integrations-Optionen",link_repairs:"Reparaturen",link_gateway:"Gateway & Diagnose",ago_just_now:"gerade eben",ago_seconds:"vor {value}\xA0s",ago_minutes:"vor {value}\xA0Min.",ago_hours:"vor {value}\xA0Std.",ago_days:"vor {value}\xA0T.",age_seconds:"{value}\xA0s",age_minutes:"{value}\xA0Min.",age_hours:"{value}\xA0Std.",age_days:"{value}\xA0T.",status_stale:"Veraltet",device_fault:"Ger\xE4test\xF6rung",value_error:"Messwertfehler"}};var ae=98,ge=90,ve=new Set(["rf_last_seen","rf_signal","device_fault","value_error","fan_hours"]),ye={flow_control:"group_flow_control",status:"group_status",temperature:"group_temperature",air_quality:"group_air_quality",filter:"group_filter",hours:"group_hours",fan_hours:"group_fan_hours",control_settings:"group_control_settings",rf_last_seen:"group_rf_last_seen",rf_signal:"group_rf_signal",device_fault:"device_fault",value_error:"value_error"},be={flow:"airflow",intensive:"intensive"},we={humidity_starting_point:"write_setting_humidity_starting_point",humidity_min_level:"write_setting_humidity_min_level",humidity_max_level:"write_setting_humidity_max_level",co2_starting_point:"write_setting_co2_starting_point",co2_min_level:"write_setting_co2_min_level",co2_max_level:"write_setting_co2_max_level"},xe={external_input_level:"field_external_input_level",external_input_on_delay:"field_external_input_on_delay",external_input_run_on:"field_external_input_run_on"};function L(r){return r.error_status===!0||r.device_fault===!0||r.value_error_status===!0||r.rf_comm_status===!0}function ne(r){let n=r.gateway;if(!n)return"waiting";if(n.connected===!1)return"offline";let e=r.units.some(d=>{let u=k(d);return u==="offline"||u==="fault"||u==="stale"}),t=n.request_success_rate!==null&&n.request_success_rate<ae,i=n.reported_device_count!==null&&n.reported_device_count!==n.configured_unit_count,s=n.backoff_seconds!==null&&n.backoff_seconds>0,o=n.consecutive_timeouts>0;if(e||s||o||n.last_job_error!==null||t||i)return"attention";let _=r.units.some(d=>k(d)==="unknown");return n.connected===null||_?"waiting":"healthy"}function oe(r){switch(r){case"offline":return"red";case"attention":return"amber";case"waiting":return"blue";case"healthy":return"green"}}function le(r){return r===null?"muted":r>=ae?"ok":r>=ge?"warn":"error"}function k(r){return r.connectivity===!1?"offline":r.available?L(r)?"fault":r.data_health_stale===!0?"stale":"ok":r.connectivity===null?"unknown":"offline"}function U(r){if(r.stale===!0)return{state:"stale",tone:"warn",isIssue:!0,isWarnRow:!0};let n=r.consecutive_failures>0||r.last_error!==null;return r.stale===!1?n?{state:"retrying",tone:"warn",isIssue:!0,isWarnRow:!0}:{state:"fresh",tone:"ok",isIssue:!1,isWarnRow:!1}:n?ve.has(r.group)&&r.last_successful_read===null&&r.last_attempt!==null?{state:"unsupported",tone:"muted",isIssue:!1,isWarnRow:!1}:{state:"retrying",tone:"warn",isIssue:!0,isWarnRow:!0}:{state:"waiting",tone:"muted",isIssue:!1,isWarnRow:!1}}function ue(r){let n=[],e=[],t=[];for(let i of r){let s=U(i);s.isIssue?n.push(i):s.state==="fresh"?t.push(i):e.push(i)}return{issueGroups:n,waitingGroups:e,healthyGroups:t}}function ce(r){return r==="rtu_over_tcp"?"transport_rtu_over_tcp":r==="modbus_tcp"?"transport_modbus_tcp":"transport_serial"}function de(r,n){let e=be[r];if(e)return l(h,n,e);let t=ye[r];return t?l(m,n,t):r}function _e(r,n){if(r==="airflow_levels")return l(h,n,"airflow");if(r==="operation_mode")return l(h,n,"sensor_control");if(r==="preset_mode")return l(h,n,"quick_mode");if(r==="intensive")return l(h,n,"intensive");if(r.startsWith("control_setting:")){let e=r.slice(16),t=we[e],i=t?l(m,n,t):e;return l(m,n,"write_control_setting",{key:i})}if(r.startsWith("external_input:")){let e=r.slice(15),t=xe[e],i=t?l(h,n,t):e;return l(m,n,"write_external_input",{key:i})}return r}function he(r,n){switch(r){case"confirmed":return{label:l(h,n,"confirmed"),tone:"ok"};case"pending":return{label:l(h,n,"pending"),tone:"info"};case"unverifiable":return{label:l(h,n,"unverifiable"),tone:"muted"};case"superseded":return{label:l(m,n,"write_status_superseded"),tone:"muted"};case"mismatch":return{label:l(h,n,"mismatch"),tone:"warn"};case"unconfirmed":return{label:l(h,n,"unconfirmed"),tone:"warn"};case"failed":return{label:l(h,n,"failed"),tone:"error"}}}function $(r,n,e){if(!r)return"\u2014";let t=Date.parse(r);if(!Number.isFinite(t))return"\u2014";let i=Math.max(0,Math.round((n-t)/1e3));return i<5?l(m,e,"ago_just_now"):i<60?l(m,e,"ago_seconds",{value:i}):i<3600?l(m,e,"ago_minutes",{value:Math.floor(i/60)}):i<86400?l(m,e,"ago_hours",{value:Math.floor(i/3600)}):l(m,e,"ago_days",{value:Math.floor(i/86400)})}function P(r,n){if(r===null||!Number.isFinite(r)||r<0)return"\u2014";let e=Math.round(r);return e<60?l(m,n,"age_seconds",{value:e}):e<3600?l(m,n,"age_minutes",{value:Math.floor(e/60)}):e<86400?l(m,n,"age_hours",{value:Math.floor(e/3600)}):l(m,n,"age_days",{value:Math.floor(e/86400)})}function pe(r,n){if(!r)return"\u2014";let e=Date.parse(r);return Number.isFinite(e)?A(e,{dateStyle:"medium",timeStyle:"short"},n):"\u2014"}var me=z`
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

  .mv-kpi-tile.is-warn {
    border-color: color-mix(in srgb, var(--warning-color, #f59e0b) 48%, transparent);
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 10%, var(--mv-surface-subtle));
  }

  .mv-kpi-tile.is-error {
    border-color: color-mix(in srgb, var(--error-color, #e53935) 48%, transparent);
    background: color-mix(in srgb, var(--error-color, #e53935) 10%, var(--mv-surface-subtle));
  }

  .sh-callout-live.is-empty {
    height: 0;
    overflow: hidden;
    pointer-events: none;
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

  .sh-callout {
    font-size: var(--mv-font-xs);
  }

  .sh-callout-text {
    min-width: 0;
    flex: 1 1 140px;
    overflow-wrap: anywhere;
  }

  .sh-list {
    display: flex;
    flex-direction: column;
    border: 1px solid var(--mv-divider);
    border-radius: var(--mv-radius-m);
    overflow: hidden;
  }

  .sh-unit-item {
    border-bottom: 1px solid var(--mv-divider);
  }

  .sh-unit-item:last-child {
    border-bottom: none;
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

  .sh-unit-summary:focus-visible,
  .sh-disclosure-btn:focus-visible {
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

  .sh-detail-actions .mv-btn-secondary {
    background: var(--mv-surface-card);
  }

  :host(:dir(rtl)) .sh-detail-actions ha-icon[icon="mdi:arrow-right"] {
    transform: translateY(-1px) scaleX(-1);
  }

  .sh-disclosure {
    border: 1px solid var(--mv-divider);
    border-radius: var(--mv-radius-m);
    overflow: hidden;
  }

  .sh-disclosure-btn {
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
    font-size: var(--mv-font-s);
    font-weight: 600;
    cursor: pointer;
    text-align: start;
    transition: background-color 120ms ease;
  }

  .sh-disclosure-btn:hover {
    background: var(--mv-hover-bg);
  }

  .sh-disclosure-left {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .sh-disclosure-left ha-icon {
    --mdc-icon-size: 18px;
    color: var(--secondary-text-color);
  }

  .sh-disclosure-right {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .sh-disclosure-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 10px 12px 12px;
    border-top: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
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
    .sh-unit-summary,
    .sh-disclosure-btn {
      transition: none;
    }
  }
`;var b=D("meltem-system-health-card"),ke="meltem_ventilation/system_health",$e="meltem_ventilation/subscribe_system_health";function y(r){switch(r){case"ok":return" is-ok";case"warn":return" is-warn";case"error":return" is-error";case"info":return" is-info";case"subtle":return" is-subtle";default:return""}}var fe=class extends O{constructor(){super();this._cumulativeUserToggled=!1;this._resetGen=0;this._onVisibilityChange=()=>{typeof document<"u"&&!document.hidden&&this._hasVisibleRelativeTimestamps()&&(this._nowMs=Date.now())};this._config={},this._expandedUnits=new Set,this._expandedReadGroups=new Set,this._cumulativeExpanded=!1,this._confirmReset=!1,this._resetting=!1,this._nowMs=Date.now(),this._widget=new Q(this,{subscribeType:$e,fallbackType:ke,getParams:()=>({language:M(this._widget.hass,this._config.language)}),getWatchKey:()=>this._watchKey(),onData:e=>{this._nowMs=Date.now(),e.cumulative?.reset_button_entity_id||(this._confirmReset=!1)}}),this._clock=new re(this)}static{this.styles=[B,F,N,W,Y,j,V,q,me]}static{this.properties={_config:{state:!0},_expandedUnits:{state:!0},_expandedReadGroups:{state:!0},_cumulativeExpanded:{state:!0},_confirmReset:{state:!0},_resetting:{state:!0},_nowMs:{state:!0}}}static getStubConfig(){return b.stubConfig()}static getConfigForm(){return b.configForm?b.configForm():{schema:[]}}connectedCallback(){super.connectedCallback(),typeof document<"u"&&document.addEventListener("visibilitychange",this._onVisibilityChange),this._clock.ensure(()=>{(typeof document>"u"||!document.hidden)&&this._hasVisibleRelativeTimestamps()&&(this._nowMs=Date.now())},1e4)}disconnectedCallback(){super.disconnectedCallback(),typeof document<"u"&&document.removeEventListener("visibilitychange",this._onVisibilityChange),this._resetGen+=1,this._resetting=!1}setConfig(e){let t=e&&typeof e=="object"?e:{};this._config={...t,room_navigation_enabled:typeof t.room_navigation_enabled=="boolean"?t.room_navigation_enabled:void 0};let i=!!this._config.default_expand_diagnostics;(!this._cumulativeUserToggled||i!==this._lastDefaultExpandDiag)&&(this._cumulativeExpanded=i,this._lastDefaultExpandDiag=i),this._widget.resetForConfig(!1)}set hass(e){this._widget.setHass(e)}get hass(){return this._widget.hass??void 0}getCardSize(){return I(b)}getGridOptions(){return K(b)}_hasVisibleRelativeTimestamps(){let e=this._widget.data;return!!(e?.found&&e.gateway)}_watchKey(){let e=this._widget.hass,t=this._widget.data;if(!e?.states||!t)return"";let i=[];for(let s of Object.values(t.gateway?.entities??{}))s&&i.push(`${s}=${e.states[s]?.state??""}`);for(let s of Object.values(t.cumulative.entities))s&&i.push(`${s}=${e.states[s]?.state??""}`);for(let s of t.units)for(let o of Object.values(s.entities))o&&i.push(`${o}=${e.states[o]?.state??""}`);return i.join("|")}_locale(){return M(this._widget.hass,this._config.language,this._widget.data?.language)}_lang(){return this._locale()}_t(e,t){return l(m,this._lang(),e,t)}_common(e,t){return l(h,this._lang(),e,t)}_serverNow(){return this._widget.serverNowMs(this._nowMs)}_toggleUnit(e){let t=new Set(this._expandedUnits);t.has(e)?t.delete(e):(t.add(e),this._nowMs=Date.now()),this._expandedUnits=t}_toggleReadGroups(e){let t=new Set(this._expandedReadGroups);t.has(e)?t.delete(e):t.add(e),this._expandedReadGroups=t}_canNavigateRoom(e){return e?this._config.room_navigation_enabled===!0||e.startsWith("/"):!1}_roomHref(e){let t=typeof window<"u"?window.location?.pathname??"":"";return X(t,e)}_focusElement(e){this.updateComplete.then(()=>{this.isConnected&&this.shadowRoot?.querySelector(e)?.focus()})}_openResetConfirm(){this._confirmReset=!0,this._focusElement(".sh-confirm-cancel")}_cancelResetConfirm(){this._confirmReset=!1,this._focusElement(".sh-reset-trigger")}_navigateLink(e,t){t&&(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey||e.button!==0||(e.preventDefault(),J(t)))}async _confirmResetCounters(e){let t=this._widget.hass;if(!t||this._resetting)return;let i=++this._resetGen;this._resetting=!0;try{if(await ee(t,"button","press",{},{entity_id:e}),i!==this._resetGen||!this.isConnected)return;this._confirmReset=!1,H(this._t("reset_toast"),{kind:"success",host:this}),this._widget.isSubscribed||(this._widget.invalidateWatchKey(),this._widget.refresh()),this._focusElement(".sh-reset-trigger")}catch(s){if(i!==this._resetGen||!this.isConnected)return;H(Z(s,void 0,this._lang()),{kind:"error",host:this})}finally{i===this._resetGen&&(this._resetting=!1)}}_renderHeader(e){if(this._config.show_header===!1)return c;let t=e==="offline"?"error":e==="attention"?"warn":e==="waiting"?"info":"ok",i=e==="offline"?"mdi:lan-disconnect":e==="attention"?"mdi:alert-outline":e==="waiting"?"mdi:clock-outline":"mdi:check-circle-outline",s=e==="offline"?this._common("gateway_offline"):e==="attention"?this._t("status_attention"):e==="waiting"?this._t("status_waiting"):this._t("status_healthy");return a`
      <div class="mv-card-header">
        <h2 class="mv-card-title sh-title">
          <ha-icon icon="mdi:heart-pulse" aria-hidden="true"></ha-icon>
          <span>${this._t("title")}</span>
        </h2>
        <span class="mv-chip${y(t)}">
          <ha-icon icon=${i} aria-hidden="true"></ha-icon>
          <span>${s}</span>
        </span>
      </div>
    `}_renderChip(e,t,i,s){let o=`mv-chip${y(s)}`;return i?a`
        <button
          type="button"
          class=${o}
          @click=${()=>x(this,i)}
        >
          <ha-icon icon=${e} aria-hidden="true"></ha-icon>
          <span>${t}</span>
        </button>
      `:a`
      <span class=${o}>
        <ha-icon icon=${e} aria-hidden="true"></ha-icon>
        <span>${t}</span>
      </span>
    `}_renderCallout(e,t){return a`
      <div
        class="sh-callout-live ${e?"":`is-empty is-${t}`}"
        role="status"
        aria-live="polite"
      >
        ${e?a`
                <div class="mv-alert-row sev-warning sh-callout">
                  <ha-icon
                    class="mv-alert-row-icon"
                    icon="mdi:alert-outline"
                    aria-hidden="true"
                  ></ha-icon>
                  <span class="sh-callout-text">${e}</span>
                </div>
              `:c}
      </div>
    `}_renderGatewaySection(e,t){let i=this._locale(),s=e.connected===!0?t?"subtle":"ok":e.connected===!1?"error":"info",o=e.connected===!0?"mdi:lan-connect":e.connected===!1?"mdi:lan-disconnect":"mdi:lan-pending",_=e.connected===!0?this._t("conn_connected"):e.connected===!1?this._t("conn_disconnected"):this._t("conn_unknown"),d=le(e.request_success_rate),u=e.configured_unit_count===0?"muted":e.available_unit_count===0&&e.connected===!1?"error":e.available_unit_count<e.configured_unit_count?"warn":"ok",f=e.reported_device_count!==null&&e.reported_device_count!==e.configured_unit_count?this._t("kpi_units_reported",{reported:e.reported_device_count}):"",S=e.mean_response_time_ms!==null?`${C(e.mean_response_time_ms,0,i)} ms`:"\u2014",R=e.request_success_rate!==null?E(e.request_success_rate,0,i):"\u2014",w=$(e.last_answer_iso,this._serverNow(),i),p=[];if(e.rf_load_current_hour!==null){let T=E(e.rf_load_current_hour,2,i);p.push(this._renderChip("mdi:radio-tower",this._t("chip_rf_load",{value:T}),e.entities.gateway_rf_load_current_hour))}e.rf_messages_current_hour!==null&&p.push(this._renderChip("mdi:message-processing-outline",this._t("chip_rf_messages",{count:v(e.rf_messages_current_hour,i)}),e.entities.gateway_rf_messages_current_hour)),e.uptime_days!==null&&p.push(this._renderChip("mdi:timer-outline",this._t("chip_uptime",{days:C(e.uptime_days,1,i)}),e.entities.gateway_uptime)),e.backoff_seconds!==null&&e.backoff_seconds>0&&p.push(this._renderChip("mdi:clock-alert-outline",this._t("chip_backoff",{seconds:Math.round(e.backoff_seconds)}),void 0,"warn")),e.consecutive_timeouts>0&&p.push(this._renderChip("mdi:alert-outline",this._t("chip_timeouts",{count:v(e.consecutive_timeouts,i)}),void 0,"warn"));let g=e.entities.gateway_connectivity;return a`
      <section class="sh-section">
        <div class="sh-section-head">
          <h3 class="sh-section-title">${this._t("gateway_heading")}</h3>
          <div class="sh-gateway-head-badges">
            <span class="mv-chip is-muted">
              ${this._t(ce(e.connection_type))}
            </span>
            ${this._renderChip(o,_,g,s)}
          </div>
        </div>

        <div class="mv-kpi-grid sh-kpi-grid">
          ${this._renderKpiTile(this._t("kpi_units"),`${e.available_unit_count}/${e.configured_unit_count}`,f,u,e.entities.gateway_connected_devices)}
          ${this._renderKpiTile(this._t("kpi_response_time"),S,"","muted",e.entities.gateway_response_time)}
          ${this._renderKpiTile(this._t("kpi_success_rate"),R,"",d,e.entities.gateway_success_rate)}
          ${this._renderKpiTile(this._t("kpi_last_answer"),w,"",e.connected===!1?"error":"muted",e.entities.gateway_last_answer)}
        </div>

        ${p.length>0?a`<div class="sh-chip-row">${p}</div>`:c}
        ${this._renderCallout(e.last_job_error?this._t("last_job_error",{error:e.last_job_error}):null,"end")}
      </section>
    `}_renderKpiTile(e,t,i,s,o){let _=s==="warn"?" is-warn":s==="error"?" is-error":"",u=a`
      <span class="sh-kpi-label">${e}</span>
      <span class="sh-kpi-val-row">
        ${s==="ok"||s==="warn"||s==="error"?a`<span class="sh-kpi-dot ${s}" aria-hidden="true"></span>`:c}
        <span class="mv-kpi-val">${t}</span>
      </span>
      ${i?a`<span class="sh-kpi-sub">${i}</span>`:c}
    `;return o?a`
        <button
          type="button"
          class="mv-kpi-tile${_}"
          @click=${()=>x(this,o)}
        >
          ${u}
        </button>
      `:a`<div class="mv-kpi-tile${_}">${u}</div>`}_renderUnitsSection(e){return a`
      <section class="sh-section">
        <div class="sh-section-head">
          <h3 class="sh-section-title">${this._t("units_heading")}</h3>
        </div>
        <div class="sh-list">
          ${e.map(t=>this._renderUnitRow(t))}
        </div>
      </section>
    `}_renderUnitRow(e){let t=this._lang(),i=k(e),s=this._expandedUnits.has(e.key),_=`sh-unit-panel-${e.key.replace(/[^a-zA-Z0-9_-]/g,"_")}`,d=L(e),u=i==="offline"?this._t("unit_status_offline"):i==="fault"?this._t("unit_fault_badge"):i==="stale"?this._t("status_stale"):i==="ok"?this._t("unit_status_ok"):this._common("waiting"),f=i==="offline"||i==="fault"?"error":i==="stale"?"warn":i==="ok"?"ok":"muted";return a`
      <div class="sh-unit-item">
        <button
          type="button"
          class="sh-unit-summary"
          aria-expanded=${s?"true":"false"}
          aria-controls=${s?_:c}
          @click=${()=>this._toggleUnit(e.key)}
        >
          <span class="sh-unit-left">
            <span class="sh-dot ${i}" aria-hidden="true"></span>
            <span class="sh-unit-text">
              <span class="sh-unit-name-line">
                <span class="sh-unit-name">${e.name}</span>
                <span class="sh-unit-slave">
                  ${this._t("unit_address",{slave:e.slave})} · ${e.profile_label}
                </span>
              </span>
              ${e.rf_signal_strength!==null||e.rf_last_seen_age_seconds!==null?a`
                      <span class="sh-unit-sub">
                        ${e.rf_signal_strength!==null?this._t("unit_rf_rssi",{rssi:v(e.rf_signal_strength,this._locale())}):""}${e.rf_signal_strength!==null&&e.rf_last_seen_age_seconds!==null?" \xB7 ":""}${e.rf_last_seen_age_seconds!==null?this._t("unit_rf_age",{age:P(e.rf_last_seen_age_seconds,t)}):""}
                      </span>
                    `:c}
            </span>
          </span>

          <span class="sh-unit-right">
            ${i!=="fault"&&d?a`<span class="mv-chip is-compact is-error">${this._t("unit_fault_badge")}</span>`:c}
            ${i==="fault"&&e.data_health_stale===!0?a`<span class="mv-chip is-compact is-warn">${this._t("status_stale")}</span>`:c}
            <span class="mv-chip is-compact${y(f)}">${u}</span>
            <ha-icon
              class="sh-chevron ${s?"open":""}"
              icon="mdi:chevron-down"
              aria-hidden="true"
            ></ha-icon>
          </span>
        </button>

        ${s?this._renderUnitDetails(e,_):c}
      </div>
    `}_renderUnitTelemetryChips(e,t,i){let s=[];if(e.error_status===!0&&s.push(this._renderChip("mdi:alert-circle-outline",this._t("fault_error_status"),e.entities.error_status,"error")),e.device_fault===!0&&s.push(this._renderChip("mdi:alert-octagon-outline",this._t("device_fault"),e.entities.device_fault,"error")),e.value_error_status===!0&&s.push(this._renderChip("mdi:alert-outline",this._t("value_error"),e.entities.value_error_status,"error")),e.rf_comm_status===!0&&s.push(this._renderChip("mdi:radio-tower",this._t("fault_rf_comm"),e.entities.rf_comm_status,"error")),e.entities.connectivity){let o=e.connectivity===!0?"mdi:lan-connect":e.connectivity===!1?"mdi:lan-disconnect":"mdi:lan-pending",_=e.connectivity===!0?this._t("conn_connected"):e.connectivity===!1?this._t("conn_disconnected"):this._t("conn_unknown");s.push(this._renderChip(o,_,e.entities.connectivity,e.connectivity===!1?"error":void 0))}if(e.entities.data_health){let o=e.data_health_stale===!0?this._t("unit_chip_data_stale"):e.data_health_stale===!1?this._t("unit_chip_data_fresh"):this._t("unit_chip_data_health");s.push(this._renderChip("mdi:heart-pulse",o,e.entities.data_health,e.data_health_stale===!0?"warn":void 0))}return(e.last_successful_update!==null||e.entities.last_successful_update)&&s.push(this._renderChip("mdi:clock-check-outline",this._t("unit_chip_updated",{age:$(e.last_successful_update,i,t)}),e.entities.last_successful_update)),e.rf_signal_strength!==null&&s.push(this._renderChip("mdi:signal-variant",this._t("unit_rf_rssi",{rssi:v(e.rf_signal_strength,this._locale())}),e.entities.rf_signal_strength)),e.rf_last_seen_age_seconds!==null&&s.push(this._renderChip("mdi:radio-tower",this._t("unit_rf_age",{age:P(e.rf_last_seen_age_seconds,t)}),e.entities.rf_last_seen_age_seconds)),s.length>0?a`<div class="sh-chip-row">${s}</div>`:c}_renderReadGroupsBlock(e,t,i){if(e.read_groups.length===0)return c;let{issueGroups:s,waitingGroups:o,healthyGroups:_}=ue(e.read_groups),d=e.read_groups.length,u=d<=4||this._expandedReadGroups.has(e.key),f=u?[...s,...o,..._]:[...s,...o],S=s.length>0?this._t("read_groups_summary_issues",{issues:s.length,fresh:_.length,total:d}):this._t("read_groups_summary_ok",{fresh:_.length,total:d}),R=s.length>0?"warn":_.length===d?"ok":"muted",w=`sh-unit-groups-${e.key.replace(/[^a-zA-Z0-9_-]/g,"_")}`;return a`
      <div class="sh-groups-block">
        <div class="sh-groups-head">
          <span class="sh-subhead">${this._t("read_groups_label")}</span>
          <span class="sh-groups-head-right">
            <span class="mv-chip is-compact${y(R)}">
              ${S}
            </span>
            ${d>4&&_.length>0?a`
                    <button
                      type="button"
                      class="mv-chip sh-groups-toggle"
                      aria-expanded=${u?"true":"false"}
                      aria-controls=${f.length>0?w:c}
                      @click=${()=>this._toggleReadGroups(e.key)}
                    >
                      <span>
                        ${u?this._t("read_groups_hide_healthy"):this._t("read_groups_show_all",{count:d})}
                      </span>
                      <ha-icon
                        icon=${u?"mdi:chevron-up":"mdi:chevron-down"}
                        aria-hidden="true"
                      ></ha-icon>
                    </button>
                  `:c}
          </span>
        </div>
        ${f.length>0?a`
                <div id=${w} class="sh-group-grid">
                  ${f.map(p=>{let g=U(p),T=g.state==="stale"?this._t("status_stale"):g.state==="retrying"?this._t("group_retrying"):g.state==="unsupported"?this._t("group_unsupported"):g.state==="fresh"?this._t("group_fresh"):this._common("waiting");return a`
                      <div class="sh-group-row ${g.isWarnRow?"is-warn":""}">
                        <div class="sh-group-top">
                          <span class="sh-group-name">
                            ${de(p.group,t)}
                          </span>
                          <span class="sh-group-age">
                            ${$(p.last_successful_read,i,t)}
                          </span>
                          <span class="mv-chip is-compact${y(g.tone)}">
                            ${T}
                          </span>
                        </div>
                        ${p.consecutive_failures>0||p.last_error?a`
                                <div class="sh-group-meta">
                                  ${p.consecutive_failures>0?this._t("group_failures",{count:p.consecutive_failures}):""}${p.consecutive_failures>0&&p.last_error?" \xB7 ":""}${p.last_error??""}
                                </div>
                              `:c}
                      </div>
                    `})}
                </div>
              `:c}
      </div>
    `}_renderUnitDetails(e,t){let i=this._lang(),s=this._serverNow(),o=this._canNavigateRoom(e.navigation_path),_=e.entities.connectivity??e.entities.data_health??e.entities.error_status,d=o||!!_||!!e.device_url;return a`
      <div id=${t} class="sh-unit-details">
        ${this._renderCallout(e.last_room_error?this._t("last_room_error",{error:e.last_room_error}):null,"start")}

        ${this._renderUnitTelemetryChips(e,i,s)}
        ${this._renderReadGroupsBlock(e,i,s)}

        <div>
          <div class="sh-subhead">${this._t("writes_label")}</div>
          ${e.recent_writes.length>0?a`
                  <div class="sh-writes-list">
                    ${e.recent_writes.map(u=>{let f=he(u.status,i);return a`
                        <div class="sh-write-row">
                          <span>${_e(u.write_key,i)}</span>
                          <span class="mv-chip is-compact${y(f.tone)}">
                            ${f.label}
                          </span>
                          ${u.last_error?a`<span class="sh-write-err">${u.last_error}</span>`:c}
                        </div>
                      `})}
                  </div>
                `:a`<p class="sh-hint">${this._t("writes_none")}</p>`}
        </div>

        ${d?a`
                <div class="sh-detail-actions">
                  ${o?a`
                          <a
                            class="mv-btn-secondary"
                            href=${this._roomHref(e.navigation_path)}
                            @click=${u=>this._navigateLink(u,e.navigation_path)}
                          >
                            <ha-icon icon="mdi:arrow-right" aria-hidden="true"></ha-icon>
                            ${this._t("open_room")}
                          </a>
                        `:_?a`
                            <button
                              type="button"
                              class="mv-btn-secondary"
                              @click=${()=>x(this,_)}
                            >
                              <ha-icon icon="mdi:information-outline" aria-hidden="true"></ha-icon>
                              ${l(h,i,"open_details")}
                            </button>
                          `:c}
                  ${e.device_url?a`
                          <a
                            class="mv-btn-secondary"
                            href=${e.device_url}
                            @click=${u=>this._navigateLink(u,e.device_url)}
                          >
                            <ha-icon icon="mdi:cog-outline" aria-hidden="true"></ha-icon>
                            ${this._t("open_device")}
                          </a>
                        `:c}
                </div>
              `:c}
      </div>
    `}_renderCumulativeSection(e){let t=this._lang(),i=this._locale(),s=e.cumulative,o=e.gateway?.device_url??null;if(!s.any_enabled&&!o)return c;let _=s.reset_button_entity_id,d=[];return s.modbus_attempts_total!==null&&d.push({label:this._t("cumulative_attempts"),value:s.modbus_attempts_total,entityId:s.entities.gateway_modbus_attempts_total}),s.modbus_failures_total!==null&&d.push({label:this._t("cumulative_failures"),value:s.modbus_failures_total,entityId:s.entities.gateway_modbus_failures_total}),s.link_recycles_total!==null&&d.push({label:this._t("cumulative_recycles"),value:s.link_recycles_total,entityId:s.entities.gateway_link_recycles_total}),s.failed_read_groups_total!==null&&d.push({label:this._t("cumulative_read_failures"),value:s.failed_read_groups_total,entityId:s.entities.gateway_failed_read_groups_total}),s.write_issues_total!==null&&d.push({label:this._t("cumulative_write_issues"),value:s.write_issues_total,entityId:s.entities.gateway_write_issues_total}),a`
      <div class="sh-disclosure">
        <button
          type="button"
          class="sh-disclosure-btn"
          aria-expanded=${this._cumulativeExpanded?"true":"false"}
          aria-controls=${this._cumulativeExpanded?"sh-cumulative-panel":c}
          @click=${()=>{this._cumulativeUserToggled=!0,this._cumulativeExpanded=!this._cumulativeExpanded,this._cumulativeExpanded||(this._confirmReset=!1)}}
        >
          <span class="sh-disclosure-left">
            <ha-icon icon="mdi:counter" aria-hidden="true"></ha-icon>
            <span>${this._t("cumulative_title")}</span>
          </span>
          <span class="sh-disclosure-right">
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

        ${this._cumulativeExpanded?a`
                <div id="sh-cumulative-panel" class="sh-disclosure-body">
                  ${s.any_enabled?a`
                          ${s.period_started_at?a`
                                  <p class="sh-hint">
                                    ${this._t("cumulative_since",{date:pe(s.period_started_at,i)})}
                                  </p>
                                `:c}
                          ${d.length>0?a`
                                  <div class="mv-kpi-grid sh-cum-grid">
                                    ${d.map(u=>this._renderKpiTile(u.label,v(u.value,i),"","muted",u.entityId))}
                                  </div>
                                `:a`<p class="sh-hint">${this._t("cumulative_no_counters_hint")}</p>`}
                          ${_?this._confirmReset?a`
                                    <div
                                      id="sh-reset-confirm-bar"
                                      class="mv-confirm-bar is-warn"
                                      role="region"
                                      aria-label=${this._t("reset_counters_btn")}
                                      @keydown=${u=>{u.key==="Escape"&&!this._resetting&&(u.preventDefault(),this._cancelResetConfirm())}}
                                    >
                                      <span role="status">${this._t("reset_confirm_prompt")}</span>
                                      <div class="mv-confirm-actions">
                                        <button
                                          type="button"
                                          class="mv-btn-secondary sh-confirm-cancel"
                                          ?disabled=${this._resetting}
                                          @click=${()=>this._cancelResetConfirm()}
                                        >
                                          ${l(h,t,"cancel")}
                                        </button>
                                        <button
                                          type="button"
                                          class="mv-btn-secondary is-danger sh-confirm-submit"
                                          ?disabled=${this._resetting}
                                          @click=${()=>this._confirmResetCounters(_)}
                                        >
                                          ${this._t("reset_confirm_btn")}
                                        </button>
                                      </div>
                                    </div>
                                  `:a`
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
                                  `:c}
                        `:a`
                          <p class="sh-hint">${this._t("cumulative_disabled_hint")}</p>
                          ${o?a`
                                  <div>
                                    <a
                                      class="mv-btn-secondary"
                                      href=${o}
                                      @click=${u=>this._navigateLink(u,o)}
                                    >
                                      <ha-icon icon="mdi:cog-outline" aria-hidden="true"></ha-icon>
                                      ${this._t("link_gateway")}
                                    </a>
                                  </div>
                                `:c}
                        `}
                </div>
              `:c}
      </div>
    `}_renderQuickLinks(e){let t=e.gateway?.device_url??null,i=e.integration_url,s=e.repairs_url;return!i&&!s&&!t?c:a`
      <div class="sh-links-footer">
        ${i?a`
                <a
                  class="mv-btn-secondary"
                  href=${i}
                  @click=${o=>this._navigateLink(o,i)}
                >
                  <ha-icon icon="mdi:tune" aria-hidden="true"></ha-icon>
                  ${this._t("link_integration")}
                </a>
              `:c}
        ${s?a`
                <a
                  class="mv-btn-secondary"
                  href=${s}
                  @click=${o=>this._navigateLink(o,s)}
                >
                  <ha-icon icon="mdi:wrench-outline" aria-hidden="true"></ha-icon>
                  ${this._t("link_repairs")}
                </a>
              `:c}
        ${t?a`
                <a
                  class="mv-btn-secondary"
                  href=${t}
                  @click=${o=>this._navigateLink(o,t)}
                >
                  <ha-icon icon="mdi:router-network" aria-hidden="true"></ha-icon>
                  ${this._t("link_gateway")}
                </a>
              `:c}
      </div>
    `}render(){let e=this._lang(),{data:t,loading:i,error:s}=this._widget;if(i&&!t)return a`
        <ha-card class="is-chrome-state">
          ${ie([24,72,72],l(h,e,"loading"))}
        </ha-card>
      `;if(s&&!t)return a`
        <ha-card class="is-chrome-state">
          ${te(s,l(h,e,"retry"),()=>this._widget.retry())}
        </ha-card>
      `;if(!t?.found||!t.gateway)return a`
        <ha-card class="is-chrome-state">
          ${G(l(h,e,"no_units"),"mdi:heart-pulse")}
        </ha-card>
      `;let o=ne(t),_=oe(o),d=o==="healthy";return a`
      <ha-card class="tone-${_}">
        ${this._renderHeader(o)}
        ${s?a`
                <div class="sh-post-error">
                  ${se(s,l(h,e,"retry"),()=>this._widget.retry())}
                </div>
              `:c}
        <div class="sh-wrap">
          <div class="sh-col-gateway">
            ${this._renderGatewaySection(t.gateway,d)}
          </div>
          <div class="sh-col-units">
            ${t.units.length>0?this._renderUnitsSection(t.units):G(l(h,e,"no_units"),"mdi:air-filter")}
            ${this._renderCumulativeSection(t)}
          </div>
          ${this._renderQuickLinks(t)}
        </div>
      </ha-card>
    `}};export{fe as MeltemSystemHealthCard};
