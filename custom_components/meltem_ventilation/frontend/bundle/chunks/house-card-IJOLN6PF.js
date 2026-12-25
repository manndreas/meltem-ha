// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import"./chunk-BJMCR5XJ.js";import{a as h}from"./chunk-ZSWON2UR.js";import{a as oe}from"./chunk-NUE7ZYWY.js";import"./chunk-2DLPC774.js";import{$ as f,A as fe,F as he,G as L,H as T,I as ge,J as M,L as R,M as O,N as k,O as be,R as g,S as b,V as ye,W as we,Y as xe,Z as Ce,_ as $e,b as ne,c as u,f as d,h as ie,j as ae,k as re,l as se,m as le,n as ce,o as ue,p as pe,t as me,u as de,v as _e,w as ve,x as w,z as A}from"./chunk-43IJ6ZF4.js";import"./chunk-LABZDZA5.js";import{a as Q,c as Y,g as q,i as Z,k as X,n as J,o as ee,q as te}from"./chunk-SZ5I3RFR.js";var Se={en:{title:"Whole-house ventilation",units_online:"{available}/{total} online",filter_soon_multi:"{count} filters soon",filter_soon_tooltip:"Filter replacement due soon: {details}",capacity_tooltip:"{pct} of {max} m\xB3/h total installed capacity",total_supply:"Total supply",total_extract:"Total extract",total_balance:"House balance",balance_negative:"Negative",balance_positive:"Positive",totals_incomplete:"Incomplete",totals_incomplete_tooltip:"Missing live airflow readings from: {units}",quick_actions:"All units",preset_all_off:"All Off",preset_sensor_tooltip:"Switches all sensor-capable units to automatic sensor control (plain units stay unchanged).",preset_sensor_partial_hint:"Sensor control active on {active} of {total} online sensor-capable units.",preset_intensive_tooltip:"Temporarily overrides all supporting units with maximum intensive airflow until their unit timers end.",preset_intensive_partial_hint:"Intensive active on {active} of {total} online units. Click to activate remaining units.",preset_all_hint:"Low, Medium, and High apply each unit's configured Meltem quick mode.",preset_custom:"Custom",custom_panel_label:"Custom whole-house airflow",custom_apply:"Apply to all ({value} m\xB3/h)",confirm_all_off:"Turn off all configured ventilation units ({count})?",confirm_all_off_partial:"Turn off {count} of {total} online ventilation units?",confirm_all_off_label:"Confirm turning off ventilation units",confirm_all_off_btn:"Turn all off",applying:"Applying to {count} unit(s)\u2026",write_pending_units:"Confirming {count} unit(s)\u2026",write_pending_tooltip:"Waiting for Modbus readback confirmation from the unit(s).",write_issue_units:"{count} write issue(s)",write_issue_tooltip:"One or more units did not confirm the latest command.",cross_vent_return:"Return to balanced ({value} m\xB3/h)",cross_vent_open_studio:"Studio",cross_vent_studio_btn:"Cross-vent",alerts_more:"+{count} more",alerts_less:"Show less",toast_house_sent:"Sent {value} m\xB3/h to all units",toast_house_sent_partial:"Sent {value} m\xB3/h to {count}/{total} online units",toast_house_preset_sent:"Sent \u201C{preset}\u201D to all units",toast_house_preset_sent_partial:"Sent \u201C{preset}\u201D to {count}/{total} online units",toast_house_intensive_on:"Intensive start sent to all units",toast_house_intensive_on_partial:"Intensive start sent to {count}/{total} online units",toast_house_intensive_off:"Intensive stop sent to all units",toast_house_intensive_off_partial:"Intensive stop sent to {count}/{total} online units",toast_house_off:"Turn-off command sent to all units",toast_house_off_partial:"Turn-off command sent to {count}/{total} online units",toast_balanced_restored:"Balanced ventilation ({value} m\xB3/h) sent to all units",toast_balanced_restored_partial:"Balanced ventilation ({value} m\xB3/h) sent to {count}/{total} online units"},de:{title:"Gesamtl\xFCftung",units_online:"{available}/{total} online",filter_soon_multi:"{count} Filter bald f\xE4llig",filter_soon_tooltip:"Filterwechsel bald f\xE4llig: {details}",capacity_tooltip:"{pct} von {max}\xA0m\xB3/h installierter Gesamtkapazit\xE4t",total_supply:"Gesamt-Zuluft",total_extract:"Gesamt-Abluft",total_balance:"Haus-Bilanz",balance_negative:"Unterdruck",balance_positive:"\xDCberdruck",totals_incomplete:"Unvollst\xE4ndig",totals_incomplete_tooltip:"Aktuelle Luftstromwerte fehlen f\xFCr: {units}",quick_actions:"Alle Ger\xE4te",preset_all_off:"Alle Aus",preset_sensor_tooltip:"Schaltet alle sensorf\xE4higen Ger\xE4te auf automatische Sensorregelung (Basisger\xE4te bleiben unver\xE4ndert).",preset_sensor_partial_hint:"Sensorregelung aktiv auf {active} von {total} erreichbaren sensorf\xE4higen Ger\xE4ten.",preset_intensive_tooltip:"\xDCbersteuert alle unterst\xFCtzten Ger\xE4te vor\xFCbergehend mit maximaler Intensivl\xFCftung bis zum Ablauf ihrer Laufzeit.",preset_intensive_partial_hint:"Intensiv aktiv auf {active} von {total} erreichbaren Ger\xE4ten. Klicken aktiviert die \xFCbrigen.",preset_all_hint:"Niedrig, Mittel und Hoch wenden den jeweiligen ger\xE4tespezifischen Schnellmodus an.",preset_custom:"Eigener Wert",custom_panel_label:"Eigener Gesamt-Volumenstrom",custom_apply:"Auf alle anwenden ({value}\xA0m\xB3/h)",confirm_all_off:"Alle eingerichteten L\xFCftungsger\xE4te ({count}) ausschalten?",confirm_all_off_partial:"Erreichbare L\xFCftungsger\xE4te ({count} von {total}) ausschalten?",confirm_all_off_label:"Ausschalten der L\xFCftungsger\xE4te best\xE4tigen",confirm_all_off_btn:"Alle ausschalten",applying:"Wird auf {count} Ger\xE4t(e) angewendet\u2026",write_pending_units:"Best\xE4tige {count} Ger\xE4t(e)\u2026",write_pending_tooltip:"Warte auf Modbus-R\xFCcklesebest\xE4tigung der Ger\xE4te.",write_issue_units:"{count} Schreibproblem(e)",write_issue_tooltip:"Mindestens ein Ger\xE4t hat den letzten Befehl nicht best\xE4tigt.",cross_vent_return:"Ausgeglichen ({value}\xA0m\xB3/h)",cross_vent_open_studio:"Studio",cross_vent_studio_btn:"Querl\xFCftung",alerts_more:"+{count} weitere",alerts_less:"Weniger anzeigen",toast_house_sent:"{value}\xA0m\xB3/h an alle Ger\xE4te gesendet",toast_house_sent_partial:"{value}\xA0m\xB3/h an {count}/{total} erreichbare Ger\xE4te gesendet",toast_house_preset_sent:"\u201E{preset}\u201C an alle Ger\xE4te gesendet",toast_house_preset_sent_partial:"\u201E{preset}\u201C an {count}/{total} erreichbare Ger\xE4te gesendet",toast_house_intensive_on:"Intensivl\xFCftung f\xFCr alle Ger\xE4te gesendet",toast_house_intensive_on_partial:"Intensivl\xFCftung f\xFCr {count}/{total} erreichbare Ger\xE4te gesendet",toast_house_intensive_off:"Intensiv-Stopp f\xFCr alle Ger\xE4te gesendet",toast_house_intensive_off_partial:"Intensiv-Stopp f\xFCr {count}/{total} erreichbare Ger\xE4te gesendet",toast_house_off:"Ausschaltbefehl an alle Ger\xE4te gesendet",toast_house_off_partial:"Ausschaltbefehl an {count}/{total} erreichbare Ger\xE4te gesendet",toast_balanced_restored:"Ausgeglichene L\xFCftung ({value}\xA0m\xB3/h) an alle Ger\xE4te gesendet",toast_balanced_restored_partial:"Ausgeglichene L\xFCftung ({value}\xA0m\xB3/h) an {count}/{total} erreichbare Ger\xE4te gesendet"}};var Ae=[{id:"low",option:"low",icon:"mdi:fan-speed-1"},{id:"medium",option:"medium",icon:"mdi:fan-speed-2"},{id:"high",option:"high",icon:"mdi:fan-speed-3"}],ze=30;function H(i){return Number.isFinite(i.max_common_airflow)&&i.max_common_airflow>0?Math.round(i.max_common_airflow):100}function G(i,r,e){switch(i){case"off":return r.preset_all_off;case"low":return e.preset_low;case"medium":return e.preset_medium;case"high":return e.preset_high}}function ke(i){return i.units.some(r=>!!r.intensive_entity_id)}function U(i){return i.units.some(r=>L(r))}function He(i,r,e){let t=i.filter(r),n=t.filter(c=>c.available),o=n.filter(e).length,a=n.length>0&&o===n.length,s=n.length===t.length;return{state:o===0?"none":a&&s?"all":"partial",activeCount:o,onlineCapableCount:n.length,configuredCapableCount:t.length,allOnlineActive:a}}function Pe(i){return T(i.units,w).sensorTargets}function N(i){let r=He(i.units,e=>L(e),e=>A(e.operation_mode));return{...r,allUnitsCapable:i.configured_unit_count>0&&r.configuredCapableCount===i.configured_unit_count}}function W(i){let r=[];for(let e of i.units)e.available&&e.preset_mode_entity_id&&r.push({entityId:e.preset_mode_entity_id,unitName:e.name});return r}function B(i,r){let e=[];for(let t of i.units)!t.available||!t.intensive_entity_id||r&&t.intensive_active===!0||e.push({entityId:t.intensive_entity_id,unitName:t.name});return e}function D(i){if(i.gateway_connected===!1||i.available_unit_count<=0)return null;let r=i.units.filter(e=>e.available&&!!e.device_id).map(e=>e.device_id);return i.available_unit_count<i.configured_unit_count&&r.length>0?{target:{device_id:r},targetCount:r.length}:i.gateway_device_id?{target:{device_id:i.gateway_device_id},targetCount:i.available_unit_count}:r.length>0?{target:{device_id:r},targetCount:r.length}:null}function Ve(i){return i.units.some(r=>r.available&&r.intensive_active===!0)}function Te(i){let{state:r,activeCount:e,onlineCapableCount:t,allOnlineActive:n}=He(i.units,o=>!!o.intensive_entity_id,o=>o.intensive_active===!0);return{state:r,activeCount:e,onlineCapableCount:t,allOnlineActive:n}}function Oe(i){if(i.configured_unit_count<=0)return null;let r=i.units.filter(n=>n.available);if(i.units.length===0)return i.totals_complete&&i.available_unit_count===i.configured_unit_count&&i.total_supply_air_flow===0&&i.total_extract_air_flow===0?"off":null;if(r.length<i.configured_unit_count)return null;if(r.every(n=>n.intensive_active!==!0&&!A(n.operation_mode)&&(n.operation_mode==="off"||n.supply_air_flow===0&&n.extract_air_flow===0)))return"off";let t=r[0].preset_mode;return(t==="low"||t==="medium"||t==="high")&&r.every(n=>n.preset_mode===t&&n.intensive_active!==!0&&!A(n.operation_mode))?t:null}function Ie(i){return i.gateway_connected===!1||i.alerts.some(r=>r.severity==="error")?"red":i.alerts.some(r=>r.severity==="warning")||i.available_unit_count<i.configured_unit_count||i.write_issue_unit_count>0||!i.totals_complete||Ve(i)?"amber":i.active_cross_ventilation.active?"blue":(i.total_supply_air_flow??0)===0&&(i.total_extract_air_flow??0)===0&&!i.units.some(r=>r.available&&A(r.operation_mode))?"grey":"green"}function Ee(i,r,e){if(i.gateway_connected===!1)return{label:e.gateway_offline,tone:"error",icon:"mdi:lan-disconnect"};let t=r.units_online.replaceAll("{available}",String(i.available_unit_count)).replaceAll("{total}",String(i.configured_unit_count));return i.available_unit_count<i.configured_unit_count?{label:t,tone:"warn",icon:"mdi:alert-outline"}:{label:t,tone:"ok",icon:"mdi:check-circle-outline"}}function Le(i,r){if(i.write_issue_unit_count>0){let e=i.units.filter(t=>fe(t.write_status)).map(t=>t.write_status_detail?`${t.name}: ${t.write_status_detail}`:t.name);return{kind:"issue",tone:"warn",icon:"mdi:alert-outline",label:r.write_issue_units.replaceAll("{count}",String(i.write_issue_unit_count)),tooltip:e.length>0?e.join(" \xB7 "):r.write_issue_tooltip}}return i.pending_unit_count>0?{kind:"pending",tone:"info",icon:"mdi:progress-clock",label:r.write_pending_units.replaceAll("{count}",String(i.pending_unit_count)),tooltip:r.write_pending_tooltip}:null}function Me(i){let r={error:0,warning:1,info:2};return[...i].sort((e,t)=>r[e.severity]-r[t.severity])}function Re(i){let r=i.units.reduce((o,a)=>o+(Number.isFinite(a.max_airflow)&&a.max_airflow>0?Math.round(a.max_airflow):0),0);if(!i.totals_complete||r<=0)return{maxTotalAirflow:r,supplyPct:null,extractPct:null,supplyFillPct:0,extractFillPct:0};let e=o=>{if(o===null||!Number.isFinite(o))return{pct:null,fillPct:0};let a=Math.max(0,o),s=Math.min(100,Math.round(a/r*100)),l=a<=0?0:Math.min(100,Math.max(3,s));return{pct:s,fillPct:l}},t=e(i.total_supply_air_flow),n=e(i.total_extract_air_flow);return{maxTotalAirflow:r,supplyPct:t.pct,extractPct:n.pct,supplyFillPct:t.fillPct,extractFillPct:n.fillPct}}function Ge(i,r,e,t){let n=i.units.filter(m=>m.filter_change_due!==!0&&typeof m.days_until_filter_change=="number"&&Number.isFinite(m.days_until_filter_change)&&m.days_until_filter_change<=ze).sort((m,_)=>m.days_until_filter_change-_.days_until_filter_change||m.name.localeCompare(_.name));if(n.length===0)return null;let o=Math.max(0,Math.round(n[0].days_until_filter_change)),a=n.length===1?e.filter_days.replaceAll("{days}",String(o)):r.filter_soon_multi.replaceAll("{count}",String(n.length)),s=Q(t),l=n.map(m=>{let _=Math.max(0,Math.round(m.days_until_filter_change));return s?`${m.name} (${_}\xA0T.)`:`${m.name} (${_} d)`}).join(", "),c=r.filter_soon_tooltip.replaceAll("{details}",l),p=n.length===1?n[0].navigation_path:"maintenance";return{count:n.length,minDays:o,label:a,tooltip:c,navigationPath:p}}function Ue(i,r,e){if(!i.totals_complete||i.total_airflow_balance===null)return{known:!1,direction:"balanced",fillStartPct:50,fillWidthPct:0,deltaValue:r.totals_incomplete,deltaText:r.totals_incomplete,directionLabel:r.totals_incomplete};let t=Math.round(i.total_airflow_balance),n=Math.max(40,Math.abs(t),Math.round(((i.total_supply_air_flow??0)+(i.total_extract_air_flow??0))/2)),o=Math.min(1,Math.abs(t)/n),a=Math.round(o*50);if(t>0){let s=`+${t}`;return{known:!0,direction:"positive",fillStartPct:50,fillWidthPct:Math.max(6,a),deltaValue:s,deltaText:`${s} ${e.m3h_unit}`,directionLabel:r.balance_positive}}if(t<0){let s=Math.max(6,a),l=`\u2212${Math.abs(t)}`;return{known:!0,direction:"negative",fillStartPct:50-s,fillWidthPct:s,deltaValue:l,deltaText:`${l} ${e.m3h_unit}`,directionLabel:r.balance_negative}}return{known:!0,direction:"balanced",fillStartPct:50,fillWidthPct:0,deltaValue:"0",deltaText:`0 ${e.m3h_unit}`,directionLabel:e.balanced}}function Ne(i){let r=H(i);if(i.totals_complete&&i.configured_unit_count>0&&i.total_supply_air_flow!==null&&i.total_extract_air_flow!==null){let e=Math.round((i.total_supply_air_flow+i.total_extract_air_flow)/(2*i.configured_unit_count));if(e>0)return Math.min(r,e)}return Math.min(r,Math.max(1,w))}var We=ne`
  ha-card {
    container-name: mv-house-card;
  }

  .mv-house-header-end {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
    margin-inline-start: auto;
  }

  .mv-house-alerts-toggle {
    align-self: flex-start;
  }

  .mv-house-alert-action {
    margin-inline-start: auto;
    flex-shrink: 0;
  }

  :host(:dir(rtl)) .mv-house-alert-action ha-icon[icon="mdi:chevron-right"],
  :host(:dir(rtl)) .mv-house-cv-chevron {
    transform: scaleX(-1);
  }

  .mv-cross-banner {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    padding: 10px 12px;
    border-radius: var(--mv-radius-m);
    border: 1px solid color-mix(in srgb, var(--info-color, #0288d1) 42%, transparent);
    background: color-mix(in srgb, var(--info-color, #0288d1) 10%, transparent);
    color: var(--primary-text-color);
  }

  .mv-cross-banner-info {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    min-width: 0;
    flex: 1 1 200px;
  }

  .mv-cross-banner-info ha-icon {
    --mdc-icon-size: 19px;
    color: var(--mv-supply-accent);
    flex-shrink: 0;
    margin-top: 1px;
  }

  .mv-cross-banner-text {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
  }

  .mv-cross-banner-title {
    font-size: var(--mv-font-s);
    font-weight: 700;
    line-height: var(--mv-lh-tight);
  }

  .mv-cross-banner-flow {
    font-size: var(--mv-font-xs);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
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
  .mv-custom-actions .mv-btn-tonal {
    font-variant-numeric: tabular-nums;
  }

  /* ── Main Interactive Body (Telemetry + Controls + Full-Width Drawers) ─── */
  .mv-house-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .mv-house-error-live.is-empty {
    margin-block-start: -10px;
  }

  .mv-house-main {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }

  /* ── Unified Airflow & Balance Strip ────────────────────────────────────── */
  .mv-house-kpis {
    container-type: inline-size;
    container-name: mv-house-kpis;
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1.25fr);
    min-width: 0;
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
    overflow: visible;
  }

  .mv-flow-cell {
    appearance: none;
    box-sizing: border-box;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    align-items: stretch;
    gap: 5px;
    min-width: 0;
    margin: 0;
    padding: 9px 11px;
    border: none;
    border-inline-start: 1px solid var(--mv-divider);
    background: transparent;
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    line-height: 1.25;
    text-align: start;
    overflow: visible;
    transition: background-color 0.15s ease;
  }

  .mv-flow-cell:first-child {
    border-inline-start: none;
    border-start-start-radius: calc(var(--mv-radius-m) - 1px);
    border-end-start-radius: calc(var(--mv-radius-m) - 1px);
  }

  .mv-balance-cell {
    border-start-end-radius: calc(var(--mv-radius-m) - 1px);
    border-end-end-radius: calc(var(--mv-radius-m) - 1px);
  }

  button.mv-flow-cell {
    cursor: pointer;
  }

  button.mv-flow-cell:hover:not(:disabled) {
    background: var(--mv-hover-bg);
  }

  button.mv-flow-cell:focus-visible {
    position: relative;
    z-index: 2;
    outline: var(--mv-focus-ring);
    outline-offset: -2px;
  }

  .mv-flow-head {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    padding-top: 2px;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    --mdc-icon-size: 14px;
  }

  .mv-flow-head ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    line-height: 1;
    transform: translateY(-1px);
    flex-shrink: 0;
  }

  .mv-flow-label {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mv-flow-head.is-supply ha-icon {
    color: var(--mv-supply-color);
  }

  .mv-flow-head.is-extract ha-icon {
    color: var(--mv-extract-accent);
  }

  .mv-flow-head.is-balance ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-flow-val-row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 2px 6px;
    min-width: 0;
  }

  .mv-flow-num-group {
    display: inline-flex;
    align-items: baseline;
    gap: 3px;
    min-width: 0;
  }

  .mv-flow-num {
    font-size: 1.28rem;
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: -0.02em;
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .mv-flow-num.is-muted {
    color: var(--mv-subtle-muted);
  }

  .mv-flow-unit {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.15;
    color: var(--mv-subtle-muted);
  }

  .mv-flow-meta {
    font-size: var(--mv-font-xs);
    font-weight: 500;
    line-height: 1.2;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .mv-flow-track,
  .mv-balance-track {
    display: block;
    position: relative;
    width: 100%;
    height: 5px;
    margin-top: 2px;
    border-radius: var(--mv-radius-pill);
    background: color-mix(in srgb, var(--mv-divider) 78%, transparent);
    overflow: hidden;
  }

  .mv-flow-fill {
    display: block;
    height: 100%;
    border-radius: var(--mv-radius-pill);
    transition: width 0.2s ease;
  }

  .mv-flow-fill.is-supply {
    background: var(--mv-supply-color);
  }

  .mv-flow-fill.is-extract {
    background: var(--mv-extract-accent);
  }

  .mv-balance-center {
    display: block;
    position: absolute;
    inset-inline-start: calc(50% - 1px);
    top: 0;
    bottom: 0;
    width: 2px;
    background: var(--mv-subtle-muted);
    opacity: 0.7;
    z-index: 2;
  }

  .mv-balance-fill {
    display: block;
    position: absolute;
    top: 0;
    bottom: 0;
    border-radius: var(--mv-radius-pill);
    transition: inset-inline-start 0.2s ease, width 0.2s ease;
  }

  .mv-balance-fill.dir-positive {
    background: var(--mv-supply-color);
  }

  .mv-balance-fill.dir-negative {
    background: var(--mv-extract-accent);
  }

  .mv-incomplete-wrap {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    margin-top: auto;
  }

  .mv-thermal-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  /* ── Whole-House Controls ───────────────────────────────────────────────── */
  .mv-actions-block {
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 8px;
    min-width: 0;
    padding-top: 8px;
    border-top: 1px solid var(--mv-divider);
  }

  .mv-actions-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--secondary-text-color);
  }

  .mv-actions-head-left {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  .mv-house-status-live {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .mv-house-cv-link {
    appearance: none;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 28px;
    padding: 4px 8px;
    margin-block: -4px;
    margin-inline-end: -8px;
    border-radius: var(--mv-radius-s);
    border: none;
    background: transparent;
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.25;
    cursor: pointer;
    --mdc-icon-size: 15px;
    transition: background-color 0.15s ease;
  }

  .mv-house-cv-link ha-icon:first-child {
    color: var(--mv-primary-accent);
  }

  .mv-house-cv-link:hover {
    background: var(--mv-hover-bg);
  }

  .mv-house-cv-chevron {
    --mdc-icon-size: 16px;
    color: var(--secondary-text-color);
    opacity: 0.85;
  }

  .mv-presets-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
  }

  .mv-house-presets-seg .mv-seg-btn {
    min-height: 30px;
    padding-inline: 11px;
  }

  .mv-house-presets-seg .mv-seg-btn.is-active ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-preset-btn:where(:not(.mv-seg-btn)) {
    flex: 0 0 auto;
    min-height: 36px;
    padding-inline: 12px;
  }

  .mv-preset-btn:where(:not(.mv-seg-btn)).is-active {
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 55%, transparent);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 14%, transparent);
    color: var(--primary-text-color);
  }

  .mv-preset-btn:where(:not(.mv-seg-btn)).is-active ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-disclosure-chevron {
    --mdc-icon-size: 16px;
    margin-inline-start: -1px;
    opacity: 0.78;
  }

  .mv-preset-sensor.is-active {
    border-color: color-mix(in srgb, var(--info-color, #0288d1) 55%, transparent);
    background: color-mix(in srgb, var(--info-color, #0288d1) 14%, transparent);
    color: var(--primary-text-color);
  }

  .mv-preset-sensor.is-active ha-icon {
    color: var(--mv-supply-color);
  }

  .mv-preset-sensor.is-partial {
    border-color: color-mix(in srgb, var(--info-color, #0288d1) 55%, transparent);
    border-style: dashed;
    background: color-mix(in srgb, var(--info-color, #0288d1) 9%, transparent);
    color: var(--primary-text-color);
  }

  .mv-preset-sensor.is-partial ha-icon {
    color: var(--mv-supply-color);
  }

  .mv-preset-intensive.is-active {
    border-color: color-mix(in srgb, var(--mv-intensive-color) 65%, transparent);
    background: color-mix(in srgb, var(--mv-intensive-color) 18%, transparent);
    color: var(--primary-text-color);
  }

  .mv-preset-intensive.is-active ha-icon {
    color: var(--mv-intensive-color);
  }

  .mv-preset-intensive.is-partial {
    border-color: color-mix(in srgb, var(--mv-intensive-color) 55%, transparent);
    border-style: dashed;
    background: color-mix(in srgb, var(--mv-intensive-color) 10%, transparent);
    color: var(--primary-text-color);
  }

  .mv-preset-intensive.is-partial ha-icon {
    color: var(--mv-intensive-color);
  }

  .mv-preset-off {
    flex: 0 0 auto;
    margin-inline-start: auto;
  }

  .mv-preset-off.is-active {
    border-color: color-mix(in srgb, var(--secondary-text-color) 45%, transparent);
    background: color-mix(in srgb, var(--secondary-text-color) 12%, transparent);
    color: var(--primary-text-color);
  }

  .mv-preset-off.is-active ha-icon {
    color: var(--secondary-text-color);
  }

  .mv-preset-off:hover:not(:disabled),
  .mv-preset-off.is-confirming {
    border-color: color-mix(in srgb, var(--error-color, #e53935) 55%, transparent);
    background: color-mix(in srgb, var(--error-color, #e53935) 10%, transparent);
    color: var(--primary-text-color);
  }

  .mv-preset-off:hover:not(:disabled) ha-icon,
  .mv-preset-off.is-confirming ha-icon {
    color: var(--error-color, #e53935);
  }

  .mv-custom-panel {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px 12px;
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
  }

  .mv-custom-actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    flex-wrap: wrap;
  }

  /* ── Desktop 2-Zone Command Bar Split ───────────────────────────────────── */
  @container mv-house-card (min-width: 860px) {
    .mv-house-main {
      display: grid;
      grid-template-columns: minmax(0, 0.95fr) minmax(0, 1.05fr);
      gap: 16px;
      align-items: stretch;
    }

    .mv-actions-block {
      padding-top: 0;
      border-top: none;
      padding-inline-start: 16px;
      border-inline-start: 1px solid var(--mv-divider);
      justify-content: space-between;
      padding-block: 2px;
    }
  }

  @container mv-house-card (min-width: 1160px) {
    .mv-house-main {
      grid-template-columns: minmax(0, 520px) minmax(0, 1fr);
    }
  }

  /* ── Nested Strip Compact Density (narrow split-edge column) ────────────── */
  @container mv-house-kpis (max-width: 430px) {
    .mv-flow-cell {
      padding: 8px 9px;
    }

    .mv-flow-num {
      font-size: 1.18rem;
    }
  }

  /* ── Narrow / Mobile / 1-Column Layout ──────────────────────────────────── */
  @container mv-house-card (max-width: 480px) {
    .mv-house-header-end {
      margin-inline-start: 0;
      gap: 4px;
    }

    .mv-house-header-end .mv-chip {
      min-height: 24px;
      padding: 3px 7px 1px;
    }

    .mv-house-kpis {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .mv-flow-cell:first-child {
      border-end-start-radius: 0;
    }

    .mv-flow-cell:nth-child(2) {
      border-start-end-radius: calc(var(--mv-radius-m) - 1px);
    }

    .mv-balance-cell {
      grid-column: 1 / -1;
      border-inline-start: none;
      border-top: 1px solid var(--mv-divider);
      border-start-end-radius: 0;
      border-end-start-radius: calc(var(--mv-radius-m) - 1px);
      border-end-end-radius: calc(var(--mv-radius-m) - 1px);
    }

    .mv-house-presets-seg {
      display: flex;
      width: 100%;
    }

    .mv-house-presets-seg .mv-seg-btn {
      flex: 1 1 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-flow-cell,
    .mv-flow-fill,
    .mv-balance-fill,
    .mv-house-cv-link {
      transition: none;
    }
  }
`;var I=te("meltem-house-control-card"),Be=2;function x(i,r,e,t,n={}){let a=e<t?r:i;a=a.replaceAll("{count}",String(e)).replaceAll("{total}",String(t));for(let[s,l]of Object.entries(n))a=a.replaceAll(`{${s}}`,String(l));return a}var De=class extends ie{constructor(){super();this._actionGen=0;this._onActionsKeyDown=e=>{e.key==="Escape"&&(this._confirmAllOff?(e.preventDefault(),this._confirmAllOff=!1,g(this,".mv-preset-off")):this._customOpen&&(e.preventDefault(),this._customOpen=!1,g(this,".mv-preset-custom")))};this._config={},this._alertsExpanded=!1,this._confirmAllOff=!1,this._customOpen=!1,this._customValue=w,this._busy=!1,this._busyTargetCount=0,this._actionError=null,this._widget=new _e(this,{subscribeType:"meltem_ventilation/subscribe_house_overview",fallbackType:"meltem_ventilation/house_overview",getParams:()=>({language:M(this._widget.hass,this._config.language)}),getWatchKey:()=>this._watchKey()})}static{this.styles=[ae,se,re,le,ce,ue,pe,me,We]}static{this.properties={_config:{state:!0},_alertsExpanded:{state:!0},_confirmAllOff:{state:!0},_customOpen:{state:!0},_customValue:{state:!0},_busy:{state:!0},_busyTargetCount:{state:!0},_actionError:{state:!0}}}static getStubConfig(){return I.stubConfig()}static getConfigForm(){return I.configForm?.()??{}}setConfig(e){let t=e||{};this._config={...e||{},show_header:typeof t.show_header=="boolean"?t.show_header:void 0,room_navigation_enabled:typeof t.room_navigation_enabled=="boolean"?t.room_navigation_enabled:void 0,cross_ventilation_path:typeof t.cross_ventilation_path=="string"&&t.cross_ventilation_path.trim()||void 0,language:typeof t.language=="string"&&t.language.trim()||void 0},this._widget.resetForConfig(!1)}set hass(e){this._widget.setHass(e)}get hass(){return this._widget.hass??void 0}getCardSize(){return J(I)}getGridOptions(){return ee(I)}disconnectedCallback(){super.disconnectedCallback(),this._actionGen+=1,this._busy=!1,this._busyTargetCount=0,this._confirmAllOff=!1,this._customOpen=!1}_watchKey(){let e=this._widget.data;if(!e?.found)return"";let t=[...Object.values(e.gateway_entities),e.outdoor_temperature_entity_id];for(let n of e.units)t.push(n.preset_mode_entity_id,n.operation_mode_entity_id,n.intensive_entity_id);for(let n of e.alerts)t.push(n.entity_id);return he(this._widget.hass?.states,t)}_lang(){return M(this._widget.hass,this._config.language,this._widget.data?.language)}_dismissActionError(){this._actionError=null,g(this,[".mv-house-presets-seg .mv-seg-btn",".mv-preset-btn",".mv-house-cv-link",".mv-card-header button"])}async _runUnitWriteBatch(e,t){let n=++this._actionGen;this._busy=!0,this._busyTargetCount=e.length,this._actionError=null,this._confirmAllOff=!1,this._customOpen=!1;try{let o=await ge(e,this._lang(),()=>n===this._actionGen);if(o.aborted)return;if(!o.ok){let a=o.errorMessage??"";this._actionError=a,h(a,{host:this,kind:"error"}),o.updated.length>0&&!this._widget.isSubscribed&&this._widget.refresh();return}h(t(),{host:this,kind:"info"}),this._widget.isSubscribed||this._widget.refresh()}finally{n===this._actionGen&&(this._busy=!1,this._busyTargetCount=0)}}async _applyHouseAirflow(e,t,n,o={}){let a=this._widget.hass,s=D(e);if(!a||this._busy||!s)return!1;let l=H(e),c=Math.min(l,Math.max(0,Math.round(t))),p=++this._actionGen;this._busy=!0,this._busyTargetCount=s.targetCount,this._actionError=null,this._confirmAllOff=!1,o.closeCustomOnStart&&(this._customOpen=!1);try{if(await b(a,"meltem_ventilation","set_airflow",{supply_airflow:c,extract_airflow:c},s.target),p!==this._actionGen)return!1;o.closeCustomOnSuccess&&(this._customOpen=!1);let m=x(n.full,n.partial,s.targetCount,e.configured_unit_count,{value:c});return h(m,{host:this,kind:"info"}),this._widget.isSubscribed||this._widget.refresh(),!0}catch(m){if(p!==this._actionGen)return!1;let _=de(m,void 0,this._lang());return this._actionError=_,h(_,{host:this,kind:"error"}),!1}finally{p===this._actionGen&&(this._busy=!1,this._busyTargetCount=0)}}async _applyHousePreset(e,t,n,o){let a=this._widget.hass,s=W(e);!a||this._busy||e.gateway_connected===!1||s.length===0||await this._runUnitWriteBatch(s.map(l=>({unitName:l.unitName,run:()=>b(a,"select","select_option",{entity_id:l.entityId,option:t.option})})),()=>x(o.toast_house_preset_sent,o.toast_house_preset_sent_partial,s.length,e.configured_unit_count,{preset:n}))}async _applyHouseSensorMode(e,t){let n=this._widget.hass;if(!n||this._busy||e.gateway_connected===!1)return;let o=Pe(e);if(o.length===0){this._actionError=null,this._confirmAllOff=!1,this._customOpen=!1,h(t.toast_sensor_already_active,{host:this,kind:"info"});return}await this._runUnitWriteBatch(o.map(a=>({unitName:a.unitName,run:()=>b(n,"select","select_option",{entity_id:a.entityId,option:a.option})})),()=>x(t.toast_sensor_sent,t.toast_sensor_sent_partial,o.length,e.configured_unit_count))}async _returnCrossVentToSensor(e,t,n,o){let a=this._widget.hass;if(!a||this._busy||e.gateway_connected===!1)return;let{sensorTargets:s,plainBalancedTargets:l}=T(e.units,t);if(s.length+l.length===0){this._actionError=null,this._confirmAllOff=!1,this._customOpen=!1,h(o.toast_sensor_already_active,{host:this,kind:"info"});return}let c=[...s.map(p=>({unitName:p.unitName,run:()=>b(a,"select","select_option",{entity_id:p.entityId,option:p.option})})),...l.map(p=>({unitName:p.unitName,run:()=>b(a,"meltem_ventilation","set_airflow",{supply_airflow:p.airflow,extract_airflow:p.airflow},{device_id:p.deviceId})}))];await this._runUnitWriteBatch(c,()=>s.length>0&&l.length>0?o.toast_sensor_mixed.replaceAll("{sensor_count}",String(s.length)).replaceAll("{plain_count}",String(l.length)).replaceAll("{value}",String(t)):s.length>0?x(o.toast_sensor_sent,o.toast_sensor_sent_partial,s.length,e.configured_unit_count):x(n.toast_balanced_restored,n.toast_balanced_restored_partial,l.length,e.configured_unit_count,{value:t}))}async _toggleHouseIntensive(e,t,n){let o=this._widget.hass,a=B(e,!t);!o||this._busy||e.gateway_connected===!1||a.length===0||await this._runUnitWriteBatch(a.map(s=>({unitName:s.unitName,run:()=>b(o,"switch",t?"turn_off":"turn_on",{entity_id:s.entityId})})),()=>x(t?n.toast_house_intensive_off:n.toast_house_intensive_on,t?n.toast_house_intensive_off_partial:n.toast_house_intensive_on_partial,a.length,e.configured_unit_count))}_toggleCustomSlider(e){this._confirmAllOff=!1,this._customOpen||(this._customValue=Ne(e)),this._customOpen=!this._customOpen}_toggleConfirmAllOff(){let e=!this._confirmAllOff;this._confirmAllOff=e,this._customOpen=!1,e&&g(this,".mv-confirm-cancel")}_renderHeader(e,t,n,o){if(this._config.show_header===!1)return d;let a=Ee(e,n,o),s=Ge(e,n,o,t),l=this._config.room_navigation_enabled===!0,c=e.outdoor_air_temperature,p=e.outdoor_temperature_entity_id,m=c!==null?o.outdoor_temp_chip.replaceAll("{temp}",X(c,1,t,Z(this._widget.hass,p))):null;return Ce({icon:e.gateway_connected===!1?"mdi:lan-disconnect":"mdi:home-thermometer-outline",title:n.title,trailing:u`
        <span class="mv-house-header-end">
          ${m!==null?f(this,{icon:"mdi:thermometer",label:m,entityId:p}):d}
          ${s!==null?f(this,{icon:"mdi:air-filter",label:s.label,tone:"warn",title:s.tooltip,onClick:l&&s.navigationPath?()=>k(s.navigationPath):void 0}):d}
          ${f(this,{icon:a.icon,label:a.label,tone:a.tone,entityId:e.gateway_entities.gateway_connectivity})}
        </span>
      `})}_renderAlerts(e,t,n){let o=this._config.room_navigation_enabled===!0,a=e.length>0?Me(e):[],s=this._alertsExpanded?a:a.slice(0,Be),l=a.length-s.length;return u`
      <div
        class="mv-alert-stack ${a.length===0?"is-empty":""}"
        role="status"
        aria-live="polite"
      >
        ${s.map(c=>{let p=`${n.open_details}: ${c.title}`,_=be(c.navigation_path,o)?u`
                <button
                  type="button"
                  class="mv-icon-btn mv-house-alert-action"
                  aria-label=${p}
                  @click=${()=>k(c.navigation_path??void 0)}
                >
                  <ha-icon icon="mdi:chevron-right" aria-hidden="true"></ha-icon>
                </button>
              `:c.entity_id?u`
                  <button
                    type="button"
                    class="mv-icon-btn mv-house-alert-action"
                    aria-label=${p}
                    @click=${()=>{c.entity_id&&O(this,c.entity_id)}}
                  >
                    <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                  </button>
                `:d;return $e({severity:c.severity,title:c.title,detail:c.detail,action:_})})}
        ${a.length>Be?u`
                <button
                  type="button"
                  class="mv-btn-secondary mv-house-alerts-toggle"
                  aria-expanded=${this._alertsExpanded?"true":"false"}
                  @click=${()=>{this._alertsExpanded=!this._alertsExpanded}}
                >
                  ${this._alertsExpanded?t.alerts_less:t.alerts_more.replaceAll("{count}",String(l))}
                </button>
              `:d}
      </div>
    `}_renderCrossVentBanner(e,t,n,o){let a=e.active_cross_ventilation;if(!a.active)return d;let s=n.cross_vent_flow.replaceAll("{supply_units}",a.supply_units.join(", ")).replaceAll("{supply_flow}",String(a.supply_flow)).replaceAll("{extract_units}",a.extract_units.join(", ")).replaceAll("{extract_flow}",String(a.extract_flow)),l=H(e),c=Math.min(l,w),p=this._config.cross_ventilation_path,m=U(e),_=N(e),C=m&&_.allUnitsCapable,E=this._busy||e.gateway_connected===!1||_.onlineCapableCount===0,P=u`
      <button
        type="button"
        class=${C?"mv-btn-secondary":"mv-btn-tonal"}
        data-action="return-balanced"
        ?disabled=${o}
        @click=${()=>{this._applyHouseAirflow(e,c,{full:t.toast_balanced_restored,partial:t.toast_balanced_restored_partial},{closeCustomOnStart:!0})}}
      >
        <ha-icon icon="mdi:scale-balance" aria-hidden="true"></ha-icon>
        <span>${t.cross_vent_return.replaceAll("{value}",String(c))}</span>
      </button>
    `,$=m?u`
          <button
            type="button"
            class=${C?"mv-btn-tonal":"mv-btn-secondary"}
            data-action="return-sensor"
            ?disabled=${E}
            @click=${()=>{this._returnCrossVentToSensor(e,c,t,n)}}
          >
            <ha-icon icon="mdi:fan-auto" aria-hidden="true"></ha-icon>
            <span>${n.cross_vent_return_sensor}</span>
          </button>
        `:d;return u`
      <div class="mv-cross-banner" role="status">
        <div class="mv-cross-banner-info">
          <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
          <div class="mv-cross-banner-text">
            <span class="mv-cross-banner-title">${n.cross_vent_active}</span>
            <span class="mv-cross-banner-flow">${s}</span>
          </div>
        </div>
        <div class="mv-cross-banner-actions">
          ${p?u`
                  <button
                    type="button"
                    class="mv-btn-secondary"
                    data-action="open-studio"
                    @click=${()=>k(p)}
                  >
                    <ha-icon icon="mdi:tune-variant" aria-hidden="true"></ha-icon>
                    <span>${t.cross_vent_open_studio}</span>
                  </button>
                `:d}
          ${C?u`${P}${$}`:u`${$}${P}`}
        </div>
      </div>
    `}_renderFlowStreamCell(e){let t=e.totalsComplete&&e.flow!==null,n=e.pct!==null?q(e.pct,0,e.lang):null,o=n!==null&&e.maxTotalAirflow>0?e.house.capacity_tooltip.replaceAll("{pct}",n).replaceAll("{max}",String(e.maxTotalAirflow)):null,a=u`
      <span class="mv-flow-head is-${e.stream}">
        <ha-icon icon=${e.icon} aria-hidden="true"></ha-icon>
        <span class="mv-flow-label">${e.label}</span>
      </span>
      <span class="mv-flow-val-row">
        <span class="mv-flow-num-group">
          ${t?u`
                  <span class="mv-flow-num">${e.flow}</span>
                  <span class="mv-flow-unit">${e.common.m3h_unit}</span>
                `:u`<span class="mv-flow-num is-muted">—</span>`}
        </span>
        ${n!==null?u`
                <span class="mv-flow-meta" aria-hidden="true">${n}</span>
                ${o?u`<span class="mv-sr-only">${o}</span>`:d}
              `:d}
      </span>
      <span class="mv-flow-track" aria-hidden="true">
        ${e.fillPct>0?u`
                <span
                  class="mv-flow-fill is-${e.stream}"
                  style=${`width: ${e.fillPct}%;`}
                ></span>
              `:d}
      </span>
    `;if(e.entityId){let s=e.entityId;return u`
        <button
          type="button"
          class="mv-flow-cell"
          title=${o??d}
          @click=${()=>O(this,s)}
        >
          ${a}
        </button>
      `}return u`<div class="mv-flow-cell" title=${o??d}>${a}</div>`}_renderKpis(e,t,n,o){let a=e.gateway_entities,s=Ue(e,n,o),l=Re(e),c=n.totals_incomplete_tooltip.replaceAll("{units}",e.unknown_units.join(", ")),p=u`
      <span class="mv-flow-head is-balance">
        <ha-icon icon="mdi:scale-balance" aria-hidden="true"></ha-icon>
        <span class="mv-flow-label">${n.total_balance}</span>
      </span>
      <span class="mv-flow-val-row">
        <span class="mv-flow-num-group">
          <span class="mv-flow-num">${s.deltaValue}</span>
          ${s.known?u`<span class="mv-flow-unit">${o.m3h_unit}</span>`:d}
        </span>
        ${s.known?u`<span class="mv-flow-meta">${s.directionLabel}</span>`:d}
      </span>
      <span class="mv-balance-track" aria-hidden="true">
        <span class="mv-balance-center"></span>
        ${s.known&&s.fillWidthPct>0?u`
                <span
                  class="mv-balance-fill dir-${s.direction}"
                  style=${`inset-inline-start: ${s.fillStartPct}%; width: ${s.fillWidthPct}%;`}
                ></span>
              `:d}
      </span>
    `;return u`
      <div class="mv-house-kpis">
        ${this._renderFlowStreamCell({stream:"supply",icon:"mdi:arrow-right-circle-outline",label:n.total_supply,flow:e.total_supply_air_flow,totalsComplete:e.totals_complete,pct:l.supplyPct,fillPct:l.supplyFillPct,maxTotalAirflow:l.maxTotalAirflow,entityId:a.gateway_supply_air_flow,lang:t,house:n,common:o})}
        ${this._renderFlowStreamCell({stream:"extract",icon:"mdi:arrow-left-circle-outline",label:n.total_extract,flow:e.total_extract_air_flow,totalsComplete:e.totals_complete,pct:l.extractPct,fillPct:l.extractFillPct,maxTotalAirflow:l.maxTotalAirflow,entityId:a.gateway_extract_air_flow,lang:t,house:n,common:o})}

        ${e.totals_complete?a.gateway_airflow_delta?u`
                  <button
                    type="button"
                    class="mv-flow-cell mv-balance-cell"
                    @click=${()=>O(this,a.gateway_airflow_delta)}
                  >
                    ${p}
                  </button>
                `:u`<div class="mv-flow-cell mv-balance-cell">${p}</div>`:u`
                <div class="mv-flow-cell mv-balance-cell">
                  <span class="mv-flow-head is-balance">
                    <ha-icon icon="mdi:scale-balance" aria-hidden="true"></ha-icon>
                    <span class="mv-flow-label">${n.total_balance}</span>
                  </span>
                  <span class="mv-incomplete-wrap">
                    ${f(this,{label:n.totals_incomplete,tone:"warn",entityId:a.gateway_airflow_delta})}
                    ${e.unknown_units.length>0?u`<mv-tooltip .text=${c} .label=${n.totals_incomplete}></mv-tooltip>`:d}
                  </span>
                </div>
              `}
      </div>
    `}_renderThermalChips(e,t,n){let o=e.gateway_entities,s=[{value:e.heat_recovery_power_w,decimals:0,unit:"W",icon:"mdi:fire-circle",label:n.heat_recovery,entityId:o.gateway_heat_recovery_power,tone:"ok"},{value:e.heat_recovery_energy_kwh,decimals:1,unit:"kWh",icon:"mdi:lightning-bolt-outline",label:n.heat_recovery,entityId:o.gateway_heat_recovery_energy,tone:"ok"},{value:e.heat_loss_power_w,decimals:0,unit:"W",icon:"mdi:thermometer-minus",label:n.heat_loss,entityId:o.gateway_heat_loss_power,tone:"warn"},{value:e.heat_loss_energy_kwh,decimals:1,unit:"kWh",icon:"mdi:chart-line-variant",label:n.heat_loss,entityId:o.gateway_heat_loss_energy,tone:"warn"}].filter(l=>l.value!==null).map(l=>f(this,{icon:l.icon,label:`${l.label}: ${Y(l.value,l.decimals,t)} ${l.unit}`,entityId:l.entityId,tone:l.tone}));return s.length?u`<div class="mv-thermal-row">${s}</div>`:d}_renderActions(e,t,n,o){let a=Oe(e),s=W(e),l=U(e),c=N(e),p=ke(e),m=Te(e),_=B(e,!m.allOnlineActive),C=this._busy||e.gateway_connected===!1||e.available_unit_count===0||s.length===0,E=this._busy||e.gateway_connected===!1||e.available_unit_count===0||c.onlineCapableCount===0,P=this._busy||e.gateway_connected===!1||e.available_unit_count===0||_.length===0,$=this._config.cross_ventilation_path,y=Le(e,t),S=[t.preset_all_hint];l&&(S.push(t.preset_sensor_tooltip),c.state==="partial"&&S.push(t.preset_sensor_partial_hint.replaceAll("{active}",String(c.activeCount)).replaceAll("{total}",String(c.onlineCapableCount)))),p&&(S.push(t.preset_intensive_tooltip),m.state==="partial"&&S.push(t.preset_intensive_partial_hint.replaceAll("{active}",String(m.activeCount)).replaceAll("{total}",String(m.onlineCapableCount))));let Fe=S.join(" "),F=v=>({pressed:v==="all"?"true":v==="partial"?"mixed":"false",cls:v==="all"?"is-active":v==="partial"?"is-partial":""}),z=F(c.state),V=F(m.state);return u`
      <div class="mv-actions-block">
        <div class="mv-actions-head">
          <div class="mv-actions-head-left">
            <span>${t.quick_actions}</span>
            <mv-tooltip .text=${Fe} .label=${t.quick_actions}></mv-tooltip>
            <span class="mv-house-status-live" role="status" aria-live="polite">
              ${this._busy?f(this,{icon:"mdi:progress-clock",label:t.applying.replaceAll("{count}",String(this._busyTargetCount)),tone:"info"}):y?u`
                        ${f(this,{icon:y.icon,label:y.label,tone:y.tone})}
                        <mv-tooltip
                          .text=${y.tooltip}
                          .label=${y.label}
                        ></mv-tooltip>
                      `:d}
            </span>
          </div>
          ${$&&e.configured_unit_count>=2?u`
                  <button
                    type="button"
                    class="mv-house-cv-link"
                    @click=${()=>k($)}
                  >
                    <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
                    <span>${t.cross_vent_studio_btn}</span>
                    <ha-icon
                      class="mv-house-cv-chevron"
                      icon="mdi:chevron-right"
                      aria-hidden="true"
                    ></ha-icon>
                  </button>
                `:d}
        </div>

        <div class="mv-presets-row">
          <div
            class="mv-segmented mv-house-presets-seg"
            role="group"
            aria-label=${t.quick_actions}
          >
            ${Ae.map(v=>{let K=G(v.id,t,n),j=a===v.id;return u`
                <button
                  type="button"
                  class="mv-seg-btn mv-preset-btn ${j?"is-active":""}"
                  aria-pressed=${j?"true":"false"}
                  ?disabled=${C}
                  @click=${()=>{this._applyHousePreset(e,v,K,t)}}
                >
                  <ha-icon icon=${v.icon} aria-hidden="true"></ha-icon>
                  <span>${K}</span>
                </button>
              `})}
          </div>
          ${l?u`
                  <button
                    type="button"
                    class="mv-btn-secondary mv-preset-btn mv-preset-sensor ${z.cls}"
                    aria-pressed=${z.pressed}
                    ?disabled=${E}
                    @click=${()=>{this._applyHouseSensorMode(e,n)}}
                  >
                    <ha-icon icon="mdi:fan-auto" aria-hidden="true"></ha-icon>
                    <span>${n.mode_automatic}</span>
                  </button>
                `:d}
          ${p?u`
                  <button
                    type="button"
                    class="mv-btn-secondary mv-preset-btn mv-preset-intensive ${V.cls}"
                    aria-pressed=${V.pressed}
                    ?disabled=${P}
                    @click=${()=>{this._toggleHouseIntensive(e,m.allOnlineActive,t)}}
                  >
                    <ha-icon icon="mdi:fan-plus" aria-hidden="true"></ha-icon>
                    <span>${n.intensive}</span>
                  </button>
                `:d}
          <button
            type="button"
            class="mv-btn-secondary mv-preset-btn mv-preset-custom ${this._customOpen?"is-active":""}"
            aria-expanded=${this._customOpen?"true":"false"}
            aria-controls=${this._customOpen?"mv-house-custom-panel":d}
            ?disabled=${o}
            @click=${()=>this._toggleCustomSlider(e)}
          >
            <ha-icon icon="mdi:tune-variant" aria-hidden="true"></ha-icon>
            <span>${t.preset_custom}</span>
            <ha-icon
              class="mv-disclosure-chevron"
              icon=${this._customOpen?"mdi:chevron-up":"mdi:chevron-down"}
              aria-hidden="true"
            ></ha-icon>
          </button>
          <button
            type="button"
            class="mv-btn-secondary mv-preset-btn mv-preset-off ${this._confirmAllOff?"is-confirming":""} ${a==="off"?"is-active":""}"
            aria-pressed=${a==="off"?"true":"false"}
            aria-expanded=${this._confirmAllOff?"true":"false"}
            aria-controls=${this._confirmAllOff?"mv-house-confirm-bar":d}
            ?disabled=${o}
            @click=${()=>this._toggleConfirmAllOff()}
          >
            <ha-icon icon="mdi:power-off" aria-hidden="true"></ha-icon>
            <span>${G("off",t,n)}</span>
          </button>
        </div>
      </div>
    `}_renderActionDrawers(e,t,n,o,a){if(!this._confirmAllOff&&!this._customOpen)return d;let s=H(e),l=Math.min(s,Math.max(1,Math.round(this._customValue))),c=a<e.configured_unit_count?t.confirm_all_off_partial.replaceAll("{count}",String(a)).replaceAll("{total}",String(e.configured_unit_count)):t.confirm_all_off.replaceAll("{count}",String(a));return u`
      ${this._confirmAllOff?u`
              <div
                id="mv-house-confirm-bar"
                class="mv-confirm-bar is-warn"
                role="region"
                aria-label=${t.confirm_all_off_label}
              >
                <span>${c}</span>
                <div class="mv-confirm-actions">
                  <button
                    type="button"
                    class="mv-btn-secondary mv-confirm-cancel"
                    @click=${()=>{this._confirmAllOff=!1,g(this,".mv-preset-off")}}
                  >
                    ${n.cancel}
                  </button>
                  <button
                    type="button"
                    class="mv-btn-secondary is-danger"
                    ?disabled=${o}
                    @click=${()=>{this._applyHouseAirflow(e,0,{full:t.toast_house_off,partial:t.toast_house_off_partial},{closeCustomOnStart:!0})}}
                  >
                    ${t.confirm_all_off_btn}
                  </button>
                </div>
              </div>
            `:d}
      ${this._customOpen?u`
              <div
                id="mv-house-custom-panel"
                class="mv-custom-panel"
                role="region"
                aria-label=${t.custom_panel_label}
              >
                <mv-airflow-slider
                  .value=${oe(l)}
                  .min=${1}
                  .max=${s}
                  .tone=${"balanced"}
                  .disabled=${o}
                  .label=${t.preset_custom}
                  .unitLabel=${n.m3h_unit}
                  @airflow-preview=${p=>{this._customValue=p.detail.value}}
                  @airflow-commit=${p=>{this._customValue=p.detail.value}}
                ></mv-airflow-slider>
                <div class="mv-custom-actions">
                  <button
                    type="button"
                    class="mv-btn-secondary"
                    @click=${()=>{this._customOpen=!1,g(this,".mv-preset-custom")}}
                  >
                    ${n.cancel}
                  </button>
                  <button
                    type="button"
                    class="mv-btn-tonal"
                    ?disabled=${o}
                    @click=${()=>{this._applyHouseAirflow(e,l,{full:t.toast_house_sent,partial:t.toast_house_sent_partial},{closeCustomOnSuccess:!0})}}
                  >
                    <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
                    <span>
                      ${t.custom_apply.replaceAll("{value}",String(l))}
                    </span>
                  </button>
                </div>
              </div>
            `:d}
    `}render(){let e=this._lang(),t=R(ve,e),n=R(Se,e),o=this._widget.data,a=xe({loading:!o,hasData:!!o,error:this._widget.error,errorFirst:!0,lang:e,skeletonHeights:[20,54,34],onRetry:this._widget.retry,emptyMessage:o&&(!o.found||o.configured_unit_count===0)?t.no_units:null,emptyIcon:"mdi:air-filter"});if(a||!o)return a;let s=Ie(o),l=D(o),c=this._busy||o.gateway_connected===!1||l===null;return u`
      <ha-card class="tone-${s}">
        ${this._renderHeader(o,e,n,t)}

        <div class="mv-stack">
          ${we(this._widget.error,t.retry,this._widget.retry)}
          ${this._renderAlerts(o.alerts,n,t)}
          ${this._renderCrossVentBanner(o,n,t,c)}

          <div class="mv-house-body" @keydown=${this._onActionsKeyDown}>
            <div class="mv-house-main">
              ${this._renderKpis(o,e,n,t)}
              ${this._renderActions(o,n,t,c)}
            </div>

            <div
              class="mv-live-region mv-house-error-live ${this._actionError?"":"is-empty"}"
              role="alert"
            >
              ${this._actionError?ye(this._actionError,t.close,()=>this._dismissActionError(),null):d}
            </div>

            ${this._renderActionDrawers(o,n,t,c,l?.targetCount??o.available_unit_count)}
          </div>

          ${this._renderThermalChips(o,e,t)}
        </div>
      </ha-card>
    `}};export{De as MeltemHouseControlCard};
