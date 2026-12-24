// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import"./chunk-LRTHX2DH.js";import{a as g}from"./chunk-ESLPT3NU.js";import{a as ee}from"./chunk-L5HFVXKF.js";import"./chunk-LX7FP3Q6.js";import{A as G,B as R,C as N,E as L,F as w,H as O,I as $,J as ue,K as pe,L as de,M as me,a as X,b as l,e as _,g as J,i as te,l as ne,m as ie,n as oe,o as ae,p as se,q as re,s as le,t as C,u as ce,v as I,w as P,y as A}from"./chunk-WXXE6WWC.js";import"./chunk-LABZDZA5.js";import{a as K,c as k,g as M,i as Q,j as Y,m as q,n as Z,p as H}from"./chunk-NDTPOFRI.js";var _e={en:{title:"Whole-house ventilation",units_online:"{available}/{total} online",filter_soon_multi:"{count} filters soon",filter_soon_tooltip:"Filter replacement due soon: {details}",capacity_tooltip:"{pct} of {max} m\xB3/h total installed capacity",total_supply:"Total supply",total_extract:"Total extract",total_balance:"House balance",balance_negative:"Negative",balance_positive:"Positive",totals_incomplete:"Incomplete",totals_incomplete_tooltip:"Missing live airflow readings from: {units}",quick_actions:"All units",preset_all_off:"All Off",preset_sensor_tooltip:"Switches all sensor-capable units to automatic sensor control (plain units stay unchanged).",preset_sensor_partial_hint:"Sensor control active on {active} of {total} online sensor-capable units.",preset_intensive_tooltip:"Temporarily overrides all supporting units with maximum intensive airflow until their unit timers end.",preset_intensive_partial_hint:"Intensive active on {active} of {total} online units. Click to activate remaining units.",preset_all_hint:"Low, Medium, and High apply each unit's configured Meltem quick mode.",preset_custom:"Custom",custom_panel_label:"Custom whole-house airflow",custom_apply:"Apply to all ({value} m\xB3/h)",confirm_all_off:"Turn off all configured ventilation units ({count})?",confirm_all_off_partial:"Turn off {count} of {total} online ventilation units?",confirm_all_off_label:"Confirm turning off ventilation units",confirm_all_off_btn:"Turn all off",applying:"Applying to {count} unit(s)\u2026",write_pending_units:"Confirming {count} unit(s)\u2026",write_pending_tooltip:"Waiting for Modbus readback confirmation from the unit(s).",write_issue_units:"{count} write issue(s)",write_issue_tooltip:"One or more units did not confirm the latest command.",cross_vent_return:"Return to balanced ({value} m\xB3/h)",cross_vent_open_studio:"Studio",cross_vent_studio_btn:"Cross-vent",alerts_more:"+{count} more",alerts_less:"Show less",toast_house_sent:"Sent {value} m\xB3/h to all units",toast_house_sent_partial:"Sent {value} m\xB3/h to {count}/{total} online units",toast_house_preset_sent:"Sent \u201C{preset}\u201D to all units",toast_house_preset_sent_partial:"Sent \u201C{preset}\u201D to {count}/{total} online units",toast_house_intensive_on:"Intensive start sent to all units",toast_house_intensive_on_partial:"Intensive start sent to {count}/{total} online units",toast_house_intensive_off:"Intensive stop sent to all units",toast_house_intensive_off_partial:"Intensive stop sent to {count}/{total} online units",toast_house_off:"Turn-off command sent to all units",toast_house_off_partial:"Turn-off command sent to {count}/{total} online units",toast_balanced_restored:"Balanced ventilation ({value} m\xB3/h) sent to all units",toast_balanced_restored_partial:"Balanced ventilation ({value} m\xB3/h) sent to {count}/{total} online units"},de:{title:"Gesamtl\xFCftung",units_online:"{available}/{total} online",filter_soon_multi:"{count} Filter bald f\xE4llig",filter_soon_tooltip:"Filterwechsel bald f\xE4llig: {details}",capacity_tooltip:"{pct} von {max}\xA0m\xB3/h installierter Gesamtkapazit\xE4t",total_supply:"Gesamt-Zuluft",total_extract:"Gesamt-Abluft",total_balance:"Haus-Bilanz",balance_negative:"Unterdruck",balance_positive:"\xDCberdruck",totals_incomplete:"Unvollst\xE4ndig",totals_incomplete_tooltip:"Aktuelle Luftstromwerte fehlen f\xFCr: {units}",quick_actions:"Alle Ger\xE4te",preset_all_off:"Alle Aus",preset_sensor_tooltip:"Schaltet alle sensorf\xE4higen Ger\xE4te auf automatische Sensorregelung (Basisger\xE4te bleiben unver\xE4ndert).",preset_sensor_partial_hint:"Sensorregelung aktiv auf {active} von {total} erreichbaren sensorf\xE4higen Ger\xE4ten.",preset_intensive_tooltip:"\xDCbersteuert alle unterst\xFCtzten Ger\xE4te vor\xFCbergehend mit maximaler Intensivl\xFCftung bis zum Ablauf ihrer Laufzeit.",preset_intensive_partial_hint:"Intensiv aktiv auf {active} von {total} erreichbaren Ger\xE4ten. Klicken aktiviert die \xFCbrigen.",preset_all_hint:"Niedrig, Mittel und Hoch wenden den jeweiligen ger\xE4tespezifischen Schnellmodus an.",preset_custom:"Eigener Wert",custom_panel_label:"Eigener Gesamt-Volumenstrom",custom_apply:"Auf alle anwenden ({value}\xA0m\xB3/h)",confirm_all_off:"Alle eingerichteten L\xFCftungsger\xE4te ({count}) ausschalten?",confirm_all_off_partial:"Erreichbare L\xFCftungsger\xE4te ({count} von {total}) ausschalten?",confirm_all_off_label:"Ausschalten der L\xFCftungsger\xE4te best\xE4tigen",confirm_all_off_btn:"Alle ausschalten",applying:"Wird auf {count} Ger\xE4t(e) angewendet\u2026",write_pending_units:"Best\xE4tige {count} Ger\xE4t(e)\u2026",write_pending_tooltip:"Warte auf Modbus-R\xFCcklesebest\xE4tigung der Ger\xE4te.",write_issue_units:"{count} Schreibproblem(e)",write_issue_tooltip:"Mindestens ein Ger\xE4t hat den letzten Befehl nicht best\xE4tigt.",cross_vent_return:"Ausgeglichen ({value}\xA0m\xB3/h)",cross_vent_open_studio:"Studio",cross_vent_studio_btn:"Querl\xFCftung",alerts_more:"+{count} weitere",alerts_less:"Weniger anzeigen",toast_house_sent:"{value}\xA0m\xB3/h an alle Ger\xE4te gesendet",toast_house_sent_partial:"{value}\xA0m\xB3/h an {count}/{total} erreichbare Ger\xE4te gesendet",toast_house_preset_sent:"\u201E{preset}\u201C an alle Ger\xE4te gesendet",toast_house_preset_sent_partial:"\u201E{preset}\u201C an {count}/{total} erreichbare Ger\xE4te gesendet",toast_house_intensive_on:"Intensivl\xFCftung f\xFCr alle Ger\xE4te gesendet",toast_house_intensive_on_partial:"Intensivl\xFCftung f\xFCr {count}/{total} erreichbare Ger\xE4te gesendet",toast_house_intensive_off:"Intensiv-Stopp f\xFCr alle Ger\xE4te gesendet",toast_house_intensive_off_partial:"Intensiv-Stopp f\xFCr {count}/{total} erreichbare Ger\xE4te gesendet",toast_house_off:"Ausschaltbefehl an alle Ger\xE4te gesendet",toast_house_off_partial:"Ausschaltbefehl an {count}/{total} erreichbare Ger\xE4te gesendet",toast_balanced_restored:"Ausgeglichene L\xFCftung ({value}\xA0m\xB3/h) an alle Ger\xE4te gesendet",toast_balanced_restored_partial:"Ausgeglichene L\xFCftung ({value}\xA0m\xB3/h) an {count}/{total} erreichbare Ger\xE4te gesendet"}};var fe=[{id:"low",option:"low",icon:"mdi:fan-speed-1"},{id:"medium",option:"medium",icon:"mdi:fan-speed-2"},{id:"high",option:"high",icon:"mdi:fan-speed-3"}],Ge=30;function T(o){return Number.isFinite(o.max_common_airflow)&&o.max_common_airflow>0?Math.round(o.max_common_airflow):100}function F(o,r,e){switch(o){case"off":return r.preset_all_off;case"low":return e.preset_low;case"medium":return e.preset_medium;case"high":return e.preset_high}}function ve(o){return o.units.some(r=>!!r.intensive_entity_id)}function U(o){return o.units.some(r=>G(r))}function he(o){let r=[];for(let e of o.units)!e.available||!e.operation_mode_entity_id||!e.default_sensor_mode||A(e.operation_mode)||r.push({entityId:e.operation_mode_entity_id,unitName:e.name,option:e.default_sensor_mode});return r}function z(o){let r=o.units.filter(s=>G(s)),e=r.filter(s=>s.available),t=e.filter(s=>A(s.operation_mode)).length,n=e.length>0&&t===e.length,i=o.configured_unit_count>0&&r.length===o.configured_unit_count;if(t===0)return{state:"none",activeCount:0,onlineCapableCount:e.length,configuredCapableCount:r.length,allOnlineActive:!1,allUnitsCapable:i};let a=e.length===r.length;return{state:n&&a?"all":"partial",activeCount:t,onlineCapableCount:e.length,configuredCapableCount:r.length,allOnlineActive:n,allUnitsCapable:i}}function B(o){let r=[];for(let e of o.units)e.available&&e.preset_mode_entity_id&&r.push({entityId:e.preset_mode_entity_id,unitName:e.name});return r}function D(o,r){let e=[];for(let t of o.units)!t.available||!t.intensive_entity_id||r&&t.intensive_active===!0||e.push({entityId:t.intensive_entity_id,unitName:t.name});return e}function W(o){if(o.gateway_connected===!1||o.available_unit_count<=0)return null;let r=o.units.filter(e=>e.available&&!!e.device_id).map(e=>e.device_id);return o.available_unit_count<o.configured_unit_count&&r.length>0?{target:{device_id:r},targetCount:r.length}:o.gateway_device_id?{target:{device_id:o.gateway_device_id},targetCount:o.available_unit_count}:r.length>0?{target:{device_id:r},targetCount:r.length}:null}function Re(o){return o.units.some(r=>r.available&&r.intensive_active===!0)}function ge(o){let r=o.units.filter(a=>!!a.intensive_entity_id),e=r.filter(a=>a.available),t=e.filter(a=>a.intensive_active===!0).length,n=e.length>0&&t===e.length;if(t===0)return{state:"none",activeCount:0,onlineCapableCount:e.length,allOnlineActive:!1};let i=e.length===r.length;return{state:n&&i?"all":"partial",activeCount:t,onlineCapableCount:e.length,allOnlineActive:n}}function be(o){if(o.configured_unit_count<=0)return null;let r=o.units.filter(n=>n.available);if(o.units.length===0)return o.totals_complete&&o.available_unit_count===o.configured_unit_count&&o.total_supply_air_flow===0&&o.total_extract_air_flow===0?"off":null;if(r.length<o.configured_unit_count)return null;if(r.every(n=>n.intensive_active!==!0&&!A(n.operation_mode)&&(n.operation_mode==="off"||n.supply_air_flow===0&&n.extract_air_flow===0)))return"off";let t=r[0].preset_mode;return(t==="low"||t==="medium"||t==="high")&&r.every(n=>n.preset_mode===t&&n.intensive_active!==!0&&!A(n.operation_mode))?t:null}function ye(o){return o.gateway_connected===!1||o.alerts.some(r=>r.severity==="error")?"red":o.alerts.some(r=>r.severity==="warning")||o.available_unit_count<o.configured_unit_count||o.write_issue_unit_count>0||!o.totals_complete||Re(o)?"amber":o.active_cross_ventilation.active?"blue":(o.total_supply_air_flow??0)===0&&(o.total_extract_air_flow??0)===0&&!o.units.some(r=>r.available&&A(r.operation_mode))?"grey":"green"}function we(o,r,e){if(o.gateway_connected===!1)return{label:e.gateway_offline,tone:"error",icon:"mdi:lan-disconnect"};let t=r.units_online.replaceAll("{available}",String(o.available_unit_count)).replaceAll("{total}",String(o.configured_unit_count));return o.available_unit_count<o.configured_unit_count?{label:t,tone:"warn",icon:"mdi:alert-outline"}:{label:t,tone:"ok",icon:"mdi:check-circle-outline"}}function xe(o,r){if(o.write_issue_unit_count>0){let e=o.units.filter(t=>t.write_status==="failed"||t.write_status==="mismatch"||t.write_status==="unconfirmed").map(t=>t.write_status_detail?`${t.name}: ${t.write_status_detail}`:t.name);return{kind:"issue",tone:"warn",icon:"mdi:alert-outline",label:r.write_issue_units.replaceAll("{count}",String(o.write_issue_unit_count)),tooltip:e.length>0?e.join(" \xB7 "):r.write_issue_tooltip}}return o.pending_unit_count>0?{kind:"pending",tone:"info",icon:"mdi:progress-clock",label:r.write_pending_units.replaceAll("{count}",String(o.pending_unit_count)),tooltip:r.write_pending_tooltip}:null}function $e(o){let r={error:0,warning:1,info:2};return[...o].sort((e,t)=>r[e.severity]-r[t.severity])}function Ce(o){let r=o.units.reduce((i,a)=>i+(Number.isFinite(a.max_airflow)&&a.max_airflow>0?Math.round(a.max_airflow):0),0);if(!o.totals_complete||r<=0)return{maxTotalAirflow:r,supplyPct:null,extractPct:null,supplyFillPct:0,extractFillPct:0};let e=i=>{if(i===null||!Number.isFinite(i))return{pct:null,fillPct:0};let a=Math.max(0,i),s=Math.min(100,Math.round(a/r*100)),c=a<=0?0:Math.min(100,Math.max(3,s));return{pct:s,fillPct:c}},t=e(o.total_supply_air_flow),n=e(o.total_extract_air_flow);return{maxTotalAirflow:r,supplyPct:t.pct,extractPct:n.pct,supplyFillPct:t.fillPct,extractFillPct:n.fillPct}}function Ae(o,r,e,t){let n=o.units.filter(p=>p.filter_change_due!==!0&&typeof p.days_until_filter_change=="number"&&Number.isFinite(p.days_until_filter_change)&&p.days_until_filter_change<=Ge).sort((p,d)=>p.days_until_filter_change-d.days_until_filter_change||p.name.localeCompare(d.name));if(n.length===0)return null;let i=Math.max(0,Math.round(n[0].days_until_filter_change)),a=n.length===1?e.filter_days.replaceAll("{days}",String(i)):r.filter_soon_multi.replaceAll("{count}",String(n.length)),s=K(t),c=n.map(p=>{let d=Math.max(0,Math.round(p.days_until_filter_change));return s?`${p.name} (${d}\xA0T.)`:`${p.name} (${d} d)`}).join(", "),u=r.filter_soon_tooltip.replaceAll("{details}",c),m=n.length===1?n[0].navigation_path:"maintenance";return{count:n.length,minDays:i,label:a,tooltip:u,navigationPath:m}}function Se(o,r,e){if(!o.totals_complete||o.total_airflow_balance===null)return{known:!1,direction:"balanced",fillStartPct:50,fillWidthPct:0,deltaValue:r.totals_incomplete,deltaText:r.totals_incomplete,directionLabel:r.totals_incomplete};let t=Math.round(o.total_airflow_balance),n=Math.max(40,Math.abs(t),Math.round(((o.total_supply_air_flow??0)+(o.total_extract_air_flow??0))/2)),i=Math.min(1,Math.abs(t)/n),a=Math.round(i*50);if(t>0){let s=`+${t}`;return{known:!0,direction:"positive",fillStartPct:50,fillWidthPct:Math.max(6,a),deltaValue:s,deltaText:`${s} ${e.m3h_unit}`,directionLabel:r.balance_positive}}if(t<0){let s=Math.max(6,a),c=`\u2212${Math.abs(t)}`;return{known:!0,direction:"negative",fillStartPct:50-s,fillWidthPct:s,deltaValue:c,deltaText:`${c} ${e.m3h_unit}`,directionLabel:r.balance_negative}}return{known:!0,direction:"balanced",fillStartPct:50,fillWidthPct:0,deltaValue:"0",deltaText:`0 ${e.m3h_unit}`,directionLabel:e.balanced}}function ke(o){let r=T(o);if(o.totals_complete&&o.configured_unit_count>0&&o.total_supply_air_flow!==null&&o.total_extract_air_flow!==null){let e=Math.round((o.total_supply_air_flow+o.total_extract_air_flow)/(2*o.configured_unit_count));if(e>0)return Math.min(r,e)}return Math.min(r,Math.max(1,P))}var He=X`
  :host {
    --mv-house-extract-accent: color-mix(
      in srgb,
      var(--mv-extract-color, #f57c00) 84%,
      var(--primary-text-color, #1f2933)
    );
  }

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
    height: 0;
    overflow: hidden;
    margin-block-start: -10px;
    pointer-events: none;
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
    color: var(--mv-house-extract-accent);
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
    background: var(--mv-house-extract-accent);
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
    background: var(--mv-house-extract-accent);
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

  .mv-preset-btn:not(.mv-seg-btn) {
    flex: 0 0 auto;
    min-height: 36px;
    padding-inline: 12px;
  }

  .mv-preset-btn:not(.mv-seg-btn).is-active {
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 55%, transparent);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 14%, transparent);
    color: var(--primary-text-color);
  }

  .mv-preset-btn:not(.mv-seg-btn).is-active ha-icon {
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
      container-type: inline-size;
      container-name: mv-house-actions;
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
`;var Pe=2;function S(o,r,e,t,n={}){let a=e<t?r:o;a=a.replaceAll("{count}",String(e)).replaceAll("{total}",String(t));for(let[s,c]of Object.entries(n))a=a.replaceAll(`{${s}}`,String(c));return a}var Oe=class extends J{constructor(){super();this._actionGen=0;this._onActionsKeyDown=e=>{e.key==="Escape"&&(this._confirmAllOff?(e.preventDefault(),this._confirmAllOff=!1,this._focusElement(".mv-preset-off")):this._customOpen&&(e.preventDefault(),this._customOpen=!1,this._focusElement(".mv-preset-custom")))};this._config={},this._alertsExpanded=!1,this._confirmAllOff=!1,this._customOpen=!1,this._customValue=P,this._busy=!1,this._busyTargetCount=0,this._actionError=null,this._widget=new ce(this,{subscribeType:"meltem_ventilation/subscribe_house_overview",fallbackType:"meltem_ventilation/house_overview",getParams:()=>({language:N(this._widget.hass,this._config.language)}),getWatchKey:()=>this._watchKey()})}static{this.styles=[te,ie,ne,oe,ae,se,re,le,He]}static{this.properties={_config:{state:!0},_alertsExpanded:{state:!0},_confirmAllOff:{state:!0},_customOpen:{state:!0},_customValue:{state:!0},_busy:{state:!0},_busyTargetCount:{state:!0},_actionError:{state:!0}}}static getStubConfig(){return H("meltem-house-control-card").stubConfig()}static getConfigForm(){return H("meltem-house-control-card").configForm?.()??{}}setConfig(e){let t=e||{};this._config={...e||{},show_header:typeof t.show_header=="boolean"?t.show_header:void 0,room_navigation_enabled:typeof t.room_navigation_enabled=="boolean"?t.room_navigation_enabled:void 0,cross_ventilation_path:typeof t.cross_ventilation_path=="string"&&t.cross_ventilation_path.trim()||void 0,language:typeof t.language=="string"&&t.language.trim()||void 0},this._widget.resetForConfig(!1)}set hass(e){this._widget.setHass(e)}get hass(){return this._widget.hass??void 0}getCardSize(){return q(H("meltem-house-control-card"))}getGridOptions(){return Z(H("meltem-house-control-card"))}disconnectedCallback(){super.disconnectedCallback(),this._actionGen+=1,this._busy=!1,this._busyTargetCount=0,this._confirmAllOff=!1,this._customOpen=!1}_watchKey(){let e=this._widget.hass?.states,t=this._widget.data;if(!e||!t?.found)return"";let n=new Set;for(let i of Object.values(t.gateway_entities))i&&n.add(i);t.outdoor_temperature_entity_id&&n.add(t.outdoor_temperature_entity_id);for(let i of t.units)i.preset_mode_entity_id&&n.add(i.preset_mode_entity_id),i.operation_mode_entity_id&&n.add(i.operation_mode_entity_id),i.intensive_entity_id&&n.add(i.intensive_entity_id);for(let i of t.alerts)i.entity_id&&n.add(i.entity_id);return Array.from(n).sort().map(i=>`${i}:${e[i]?.state??""}:${e[i]?.last_updated??""}`).join("|")}_lang(){return N(this._widget.hass,this._config.language,this._widget.data?.language)}_focusElement(e){this.updateComplete.then(()=>{this.isConnected&&this.shadowRoot?.querySelector(e)?.focus()})}_focusFirstAvailable(e){this.updateComplete.then(()=>{if(this.isConnected)for(let t of e){let i=Array.from(this.shadowRoot?.querySelectorAll(t)??[]).find(a=>!a.disabled);if(i){i.focus();return}}})}_dismissActionError(){this._actionError=null,this._focusFirstAvailable([".mv-house-presets-seg .mv-seg-btn",".mv-preset-btn",".mv-house-cv-link",".mv-card-header button"])}async _applyHouseAirflow(e,t,n,i={}){let a=this._widget.hass,s=W(e);if(!a||this._busy||!s)return!1;let c=T(e),u=Math.min(c,Math.max(0,Math.round(t))),m=++this._actionGen;this._busy=!0,this._busyTargetCount=s.targetCount,this._actionError=null,this._confirmAllOff=!1,i.closeCustomOnStart&&(this._customOpen=!1);try{if(await $(a,"meltem_ventilation","set_airflow",{supply_airflow:u,extract_airflow:u},s.target),m!==this._actionGen)return!1;i.closeCustomOnSuccess&&(this._customOpen=!1);let p=S(n.full,n.partial,s.targetCount,e.configured_unit_count,{value:u});return g(p,{host:this,kind:"info"}),this._widget.isSubscribed||this._widget.refresh(),!0}catch(p){if(m!==this._actionGen)return!1;let d=C(p,void 0,this._lang());return this._actionError=d,g(d,{host:this,kind:"error"}),!1}finally{m===this._actionGen&&(this._busy=!1,this._busyTargetCount=0)}}async _applyHousePreset(e,t,n,i){let a=this._widget.hass,s=B(e);if(!a||this._busy||e.gateway_connected===!1||s.length===0)return;let c=++this._actionGen;this._busy=!0,this._busyTargetCount=s.length,this._actionError=null,this._confirmAllOff=!1,this._customOpen=!1;let u=[],m=L(I,this._lang());try{for(let d of s){try{await $(a,"select","select_option",{entity_id:d.entityId,option:t.option})}catch(v){if(c!==this._actionGen)return;let f=C(v,void 0,this._lang()),h=u.length>0?m.error_partial_write.replaceAll("{unit}",d.unitName).replaceAll("{reason}",f).replaceAll("{updated_units}",u.join(", ")):f;this._actionError=h,g(h,{host:this,kind:"error"}),u.length>0&&!this._widget.isSubscribed&&this._widget.refresh();return}u.push(d.unitName)}if(c!==this._actionGen)return;let p=S(i.toast_house_preset_sent,i.toast_house_preset_sent_partial,s.length,e.configured_unit_count,{preset:n});g(p,{host:this,kind:"info"}),this._widget.isSubscribed||this._widget.refresh()}finally{c===this._actionGen&&(this._busy=!1,this._busyTargetCount=0)}}async _applyHouseSensorMode(e,t){let n=this._widget.hass;if(!n||this._busy||e.gateway_connected===!1)return;let i=he(e);if(i.length===0){this._actionError=null,this._confirmAllOff=!1,this._customOpen=!1,g(t.toast_sensor_already_active,{host:this,kind:"info"});return}let a=++this._actionGen;this._busy=!0,this._busyTargetCount=i.length,this._actionError=null,this._confirmAllOff=!1,this._customOpen=!1;let s=[];try{for(let u of i){try{await $(n,"select","select_option",{entity_id:u.entityId,option:u.option})}catch(m){if(a!==this._actionGen)return;let p=C(m,void 0,this._lang()),d=s.length>0?t.error_partial_write.replaceAll("{unit}",u.unitName).replaceAll("{reason}",p).replaceAll("{updated_units}",s.join(", ")):p;this._actionError=d,g(d,{host:this,kind:"error"}),s.length>0&&!this._widget.isSubscribed&&this._widget.refresh();return}s.push(u.unitName)}if(a!==this._actionGen)return;let c=S(t.toast_sensor_sent,t.toast_sensor_sent_partial,i.length,e.configured_unit_count);g(c,{host:this,kind:"info"}),this._widget.isSubscribed||this._widget.refresh()}finally{a===this._actionGen&&(this._busy=!1,this._busyTargetCount=0)}}async _returnCrossVentToSensor(e,t,n,i){let a=this._widget.hass;if(!a||this._busy||e.gateway_connected===!1)return;let{sensorTargets:s,plainBalancedTargets:c}=R(e.units,t),u=s.length+c.length;if(u===0){this._actionError=null,this._confirmAllOff=!1,this._customOpen=!1,g(i.toast_sensor_already_active,{host:this,kind:"info"});return}let m=++this._actionGen;this._busy=!0,this._busyTargetCount=u,this._actionError=null,this._confirmAllOff=!1,this._customOpen=!1;let p=[],d=(v,f)=>{if(m!==this._actionGen)return;let h=C(f,void 0,this._lang()),b=p.length>0?i.error_partial_write.replaceAll("{unit}",v).replaceAll("{reason}",h).replaceAll("{updated_units}",p.join(", ")):h;this._actionError=b,g(b,{host:this,kind:"error"}),p.length>0&&!this._widget.isSubscribed&&this._widget.refresh()};try{for(let f of s){try{await $(a,"select","select_option",{entity_id:f.entityId,option:f.option})}catch(h){d(f.unitName,h);return}p.push(f.unitName)}for(let f of c){try{await $(a,"meltem_ventilation","set_airflow",{supply_airflow:f.airflow,extract_airflow:f.airflow},{device_id:f.deviceId})}catch(h){d(f.unitName,h);return}p.push(f.unitName)}if(m!==this._actionGen)return;let v;s.length>0&&c.length>0?v=i.toast_sensor_mixed.replaceAll("{sensor_count}",String(s.length)).replaceAll("{plain_count}",String(c.length)).replaceAll("{value}",String(t)):s.length>0?v=S(i.toast_sensor_sent,i.toast_sensor_sent_partial,s.length,e.configured_unit_count):v=S(n.toast_balanced_restored,n.toast_balanced_restored_partial,c.length,e.configured_unit_count,{value:t}),g(v,{host:this,kind:"info"}),this._widget.isSubscribed||this._widget.refresh()}finally{m===this._actionGen&&(this._busy=!1,this._busyTargetCount=0)}}async _toggleHouseIntensive(e,t,n,i){let a=this._widget.hass,s=D(e,!t);if(!a||this._busy||e.gateway_connected===!1||s.length===0)return;let c=++this._actionGen;this._busy=!0,this._busyTargetCount=s.length,this._actionError=null,this._confirmAllOff=!1,this._customOpen=!1;let u=[];try{for(let p of s){try{await $(a,"switch",t?"turn_off":"turn_on",{entity_id:p.entityId})}catch(d){if(c!==this._actionGen)return;let v=C(d,void 0,this._lang()),f=u.length>0?i.error_partial_write.replaceAll("{unit}",p.unitName).replaceAll("{reason}",v).replaceAll("{updated_units}",u.join(", ")):v;this._actionError=f,g(f,{host:this,kind:"error"}),u.length>0&&!this._widget.isSubscribed&&this._widget.refresh();return}u.push(p.unitName)}if(c!==this._actionGen)return;let m=S(t?n.toast_house_intensive_off:n.toast_house_intensive_on,t?n.toast_house_intensive_off_partial:n.toast_house_intensive_on_partial,s.length,e.configured_unit_count);g(m,{host:this,kind:"info"}),this._widget.isSubscribed||this._widget.refresh()}finally{c===this._actionGen&&(this._busy=!1,this._busyTargetCount=0)}}_toggleCustomSlider(e){this._confirmAllOff=!1,this._customOpen||(this._customValue=ke(e)),this._customOpen=!this._customOpen}_toggleConfirmAllOff(){let e=!this._confirmAllOff;this._confirmAllOff=e,this._customOpen=!1,e&&this._focusElement(".mv-confirm-cancel")}_renderHeader(e,t,n,i){if(this._config.show_header===!1)return _;let a=we(e,n,i),s=Ae(e,n,i,t),c=this._config.room_navigation_enabled===!0,u=e.gateway_entities.gateway_connectivity,m=e.outdoor_air_temperature,p=e.outdoor_temperature_entity_id,d=m!==null?i.outdoor_temp_chip.replaceAll("{temp}",Y(m,1,t,Q(this._widget.hass,p))):null;return l`
      <div class="mv-card-header">
        <span class="mv-card-title">
          <ha-icon
            icon=${e.gateway_connected===!1?"mdi:lan-disconnect":"mdi:home-thermometer-outline"}
            aria-hidden="true"
          ></ha-icon>
          <span>${n.title}</span>
        </span>
        <span class="mv-house-header-end">
          ${d!==null?p?l`
                    <button
                      type="button"
                      class="mv-chip"
                      @click=${()=>w(this,p)}
                    >
                      <ha-icon icon="mdi:thermometer" aria-hidden="true"></ha-icon>
                      <span>${d}</span>
                    </button>
                  `:l`
                    <span class="mv-chip">
                      <ha-icon icon="mdi:thermometer" aria-hidden="true"></ha-icon>
                      <span>${d}</span>
                    </span>
                  `:_}
          ${s!==null?c&&s.navigationPath?l`
                    <button
                      type="button"
                      class="mv-chip is-warn"
                      title=${s.tooltip}
                      @click=${()=>O(s.navigationPath)}
                    >
                      <ha-icon icon="mdi:air-filter" aria-hidden="true"></ha-icon>
                      <span>${s.label}</span>
                    </button>
                  `:l`
                    <span class="mv-chip is-warn" title=${s.tooltip}>
                      <ha-icon icon="mdi:air-filter" aria-hidden="true"></ha-icon>
                      <span>${s.label}</span>
                    </span>
                  `:_}
          ${u?l`
                  <button
                    type="button"
                    class="mv-chip is-${a.tone}"
                    @click=${()=>w(this,u)}
                  >
                    <ha-icon icon=${a.icon} aria-hidden="true"></ha-icon>
                    <span>${a.label}</span>
                  </button>
                `:l`
                  <span class="mv-chip is-${a.tone}">
                    <ha-icon icon=${a.icon} aria-hidden="true"></ha-icon>
                    <span>${a.label}</span>
                  </span>
                `}
        </span>
      </div>
    `}_renderAlerts(e,t,n){let i=this._config.room_navigation_enabled===!0,a=e.length>0?$e(e):[],s=this._alertsExpanded?a:a.slice(0,Pe),c=a.length-s.length;return l`
      <div
        class="mv-alert-stack ${a.length===0?"is-empty":""}"
        role="status"
        aria-live="polite"
      >
        ${s.map(u=>{let m=u.severity==="error"?"mdi:alert-circle-outline":u.severity==="warning"?"mdi:alert-outline":"mdi:information-outline",p=`${n.open_details}: ${u.title}`,d=!!u.navigation_path&&(i||u.navigation_path.startsWith("/"));return l`
            <div class="mv-alert-row sev-${u.severity}">
              <ha-icon class="mv-alert-row-icon" icon=${m} aria-hidden="true"></ha-icon>
              <div class="mv-alert-row-text">
                <span class="mv-alert-row-title">${u.title}</span>
                <span class="mv-alert-row-detail">${u.detail}</span>
              </div>
              ${d?l`
                      <button
                        type="button"
                        class="mv-icon-btn mv-house-alert-action"
                        aria-label=${p}
                        @click=${()=>O(u.navigation_path??void 0)}
                      >
                        <ha-icon icon="mdi:chevron-right" aria-hidden="true"></ha-icon>
                      </button>
                    `:u.entity_id?l`
                        <button
                          type="button"
                          class="mv-icon-btn mv-house-alert-action"
                          aria-label=${p}
                          @click=${()=>{u.entity_id&&w(this,u.entity_id)}}
                        >
                          <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                        </button>
                      `:_}
            </div>
          `})}
        ${a.length>Pe?l`
                <button
                  type="button"
                  class="mv-btn-secondary mv-house-alerts-toggle"
                  aria-expanded=${this._alertsExpanded?"true":"false"}
                  @click=${()=>{this._alertsExpanded=!this._alertsExpanded}}
                >
                  ${this._alertsExpanded?t.alerts_less:t.alerts_more.replaceAll("{count}",String(c))}
                </button>
              `:_}
      </div>
    `}_renderCrossVentBanner(e,t,n,i){let a=e.active_cross_ventilation;if(!a.active)return _;let s=n.cross_vent_flow.replaceAll("{supply_units}",a.supply_units.join(", ")).replaceAll("{supply_flow}",String(a.supply_flow)).replaceAll("{extract_units}",a.extract_units.join(", ")).replaceAll("{extract_flow}",String(a.extract_flow)),c=T(e),u=Math.min(c,P),m=this._config.cross_ventilation_path,p=U(e),d=z(e),v=p&&d.allUnitsCapable,f=this._busy||e.gateway_connected===!1||d.onlineCapableCount===0,h=l`
      <button
        type="button"
        class=${v?"mv-btn-secondary":"mv-btn-tonal"}
        data-action="return-balanced"
        ?disabled=${i}
        @click=${()=>{this._applyHouseAirflow(e,u,{full:t.toast_balanced_restored,partial:t.toast_balanced_restored_partial},{closeCustomOnStart:!0})}}
      >
        <ha-icon icon="mdi:scale-balance" aria-hidden="true"></ha-icon>
        <span>${t.cross_vent_return.replaceAll("{value}",String(u))}</span>
      </button>
    `,b=p?l`
          <button
            type="button"
            class=${v?"mv-btn-tonal":"mv-btn-secondary"}
            data-action="return-sensor"
            ?disabled=${f}
            @click=${()=>{this._returnCrossVentToSensor(e,u,t,n)}}
          >
            <ha-icon icon="mdi:fan-auto" aria-hidden="true"></ha-icon>
            <span>${n.cross_vent_return_sensor}</span>
          </button>
        `:_;return l`
      <div class="mv-cross-banner" role="status">
        <div class="mv-cross-banner-info">
          <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
          <div class="mv-cross-banner-text">
            <span class="mv-cross-banner-title">${n.cross_vent_active}</span>
            <span class="mv-cross-banner-flow">${s}</span>
          </div>
        </div>
        <div class="mv-cross-banner-actions">
          ${m?l`
                  <button
                    type="button"
                    class="mv-btn-secondary"
                    data-action="open-studio"
                    @click=${()=>O(m)}
                  >
                    <ha-icon icon="mdi:tune-variant" aria-hidden="true"></ha-icon>
                    <span>${t.cross_vent_open_studio}</span>
                  </button>
                `:_}
          ${v?l`${h}${b}`:l`${b}${h}`}
        </div>
      </div>
    `}_renderKpis(e,t,n,i){let a=e.gateway_entities,s=Se(e,n,i),c=Ce(e),u=n.totals_incomplete_tooltip.replaceAll("{units}",e.unknown_units.join(", ")),m=e.totals_complete&&e.total_supply_air_flow!==null,p=e.totals_complete&&e.total_extract_air_flow!==null,d=c.supplyPct!==null?M(c.supplyPct,0,t):null,v=c.extractPct!==null?M(c.extractPct,0,t):null,f=d!==null&&c.maxTotalAirflow>0?n.capacity_tooltip.replaceAll("{pct}",d).replaceAll("{max}",String(c.maxTotalAirflow)):null,h=v!==null&&c.maxTotalAirflow>0?n.capacity_tooltip.replaceAll("{pct}",v).replaceAll("{max}",String(c.maxTotalAirflow)):null,b=l`
      <span class="mv-flow-head is-supply">
        <ha-icon icon="mdi:arrow-right-circle-outline" aria-hidden="true"></ha-icon>
        <span class="mv-flow-label">${n.total_supply}</span>
      </span>
      <span class="mv-flow-val-row">
        <span class="mv-flow-num-group">
          ${m?l`
                  <span class="mv-flow-num">${e.total_supply_air_flow}</span>
                  <span class="mv-flow-unit">${i.m3h_unit}</span>
                `:l`<span class="mv-flow-num is-muted">—</span>`}
        </span>
        ${d!==null?l`
                <span class="mv-flow-meta" aria-hidden="true">${d}</span>
                ${f?l`<span class="mv-sr-only">${f}</span>`:_}
              `:_}
      </span>
      <span class="mv-flow-track" aria-hidden="true">
        ${c.supplyFillPct>0?l`
                <span
                  class="mv-flow-fill is-supply"
                  style=${`width: ${c.supplyFillPct}%;`}
                ></span>
              `:_}
      </span>
    `,y=l`
      <span class="mv-flow-head is-extract">
        <ha-icon icon="mdi:arrow-left-circle-outline" aria-hidden="true"></ha-icon>
        <span class="mv-flow-label">${n.total_extract}</span>
      </span>
      <span class="mv-flow-val-row">
        <span class="mv-flow-num-group">
          ${p?l`
                  <span class="mv-flow-num">${e.total_extract_air_flow}</span>
                  <span class="mv-flow-unit">${i.m3h_unit}</span>
                `:l`<span class="mv-flow-num is-muted">—</span>`}
        </span>
        ${v!==null?l`
                <span class="mv-flow-meta" aria-hidden="true">${v}</span>
                ${h?l`<span class="mv-sr-only">${h}</span>`:_}
              `:_}
      </span>
      <span class="mv-flow-track" aria-hidden="true">
        ${c.extractFillPct>0?l`
                <span
                  class="mv-flow-fill is-extract"
                  style=${`width: ${c.extractFillPct}%;`}
                ></span>
              `:_}
      </span>
    `,x=l`
      <span class="mv-flow-head is-balance">
        <ha-icon icon="mdi:scale-balance" aria-hidden="true"></ha-icon>
        <span class="mv-flow-label">${n.total_balance}</span>
      </span>
      <span class="mv-flow-val-row">
        <span class="mv-flow-num-group">
          <span class="mv-flow-num">${s.deltaValue}</span>
          ${s.known?l`<span class="mv-flow-unit">${i.m3h_unit}</span>`:_}
        </span>
        ${s.known?l`<span class="mv-flow-meta">${s.directionLabel}</span>`:_}
      </span>
      <span class="mv-balance-track" aria-hidden="true">
        <span class="mv-balance-center"></span>
        ${s.known&&s.fillWidthPct>0?l`
                <span
                  class="mv-balance-fill dir-${s.direction}"
                  style=${`inset-inline-start: ${s.fillStartPct}%; width: ${s.fillWidthPct}%;`}
                ></span>
              `:_}
      </span>
    `;return l`
      <div class="mv-house-kpis">
        ${a.gateway_supply_air_flow?l`
                <button
                  type="button"
                  class="mv-flow-cell"
                  title=${f??_}
                  @click=${()=>w(this,a.gateway_supply_air_flow)}
                >
                  ${b}
                </button>
              `:l`<div class="mv-flow-cell" title=${f??_}>${b}</div>`}

        ${a.gateway_extract_air_flow?l`
                <button
                  type="button"
                  class="mv-flow-cell"
                  title=${h??_}
                  @click=${()=>w(this,a.gateway_extract_air_flow)}
                >
                  ${y}
                </button>
              `:l`<div class="mv-flow-cell" title=${h??_}>${y}</div>`}

        ${e.totals_complete?a.gateway_airflow_delta?l`
                  <button
                    type="button"
                    class="mv-flow-cell mv-balance-cell"
                    @click=${()=>w(this,a.gateway_airflow_delta)}
                  >
                    ${x}
                  </button>
                `:l`<div class="mv-flow-cell mv-balance-cell">${x}</div>`:l`
                <div class="mv-flow-cell mv-balance-cell">
                  <span class="mv-flow-head is-balance">
                    <ha-icon icon="mdi:scale-balance" aria-hidden="true"></ha-icon>
                    <span class="mv-flow-label">${n.total_balance}</span>
                  </span>
                  <span class="mv-incomplete-wrap">
                    ${a.gateway_airflow_delta?l`
                            <button
                              type="button"
                              class="mv-chip is-warn"
                              @click=${()=>w(this,a.gateway_airflow_delta)}
                            >
                              ${n.totals_incomplete}
                            </button>
                          `:l`<span class="mv-chip is-warn">${n.totals_incomplete}</span>`}
                    ${e.unknown_units.length>0?l`<mv-tooltip .text=${u} .label=${n.totals_incomplete}></mv-tooltip>`:_}
                  </span>
                </div>
              `}
      </div>
    `}_renderThermalChips(e,t,n){let i=[],a=e.gateway_entities,s=(c,u,m,p,d)=>{p?i.push(l`
          <button
            type="button"
            class="mv-chip ${d}"
            @click=${()=>w(this,p)}
          >
            <ha-icon icon=${c} aria-hidden="true"></ha-icon>
            <span>${u}: ${m}</span>
          </button>
        `):i.push(l`
          <span class="mv-chip ${d}">
            <ha-icon icon=${c} aria-hidden="true"></ha-icon>
            <span>${u}: ${m}</span>
          </span>
        `)};return e.heat_recovery_power_w!==null&&s("mdi:fire-circle",n.heat_recovery,`${k(e.heat_recovery_power_w,0,t)} W`,a.gateway_heat_recovery_power,"is-ok"),e.heat_recovery_energy_kwh!==null&&s("mdi:lightning-bolt-outline",n.heat_recovery,`${k(e.heat_recovery_energy_kwh,1,t)} kWh`,a.gateway_heat_recovery_energy,"is-ok"),e.heat_loss_power_w!==null&&s("mdi:thermometer-minus",n.heat_loss,`${k(e.heat_loss_power_w,0,t)} W`,a.gateway_heat_loss_power,"is-warn"),e.heat_loss_energy_kwh!==null&&s("mdi:chart-line-variant",n.heat_loss,`${k(e.heat_loss_energy_kwh,1,t)} kWh`,a.gateway_heat_loss_energy,"is-warn"),i.length?l`<div class="mv-thermal-row">${i}</div>`:_}_renderActions(e,t,n,i){let a=be(e),s=B(e),c=U(e),u=z(e),m=ve(e),p=ge(e),d=D(e,!p.allOnlineActive),v=this._busy||e.gateway_connected===!1||e.available_unit_count===0||s.length===0,f=this._busy||e.gateway_connected===!1||e.available_unit_count===0||u.onlineCapableCount===0,h=this._busy||e.gateway_connected===!1||e.available_unit_count===0||d.length===0,b=this._config.cross_ventilation_path,y=xe(e,t),x=[t.preset_all_hint];c&&(x.push(t.preset_sensor_tooltip),u.state==="partial"&&x.push(t.preset_sensor_partial_hint.replaceAll("{active}",String(u.activeCount)).replaceAll("{total}",String(u.onlineCapableCount)))),m&&(x.push(t.preset_intensive_tooltip),p.state==="partial"&&x.push(t.preset_intensive_partial_hint.replaceAll("{active}",String(p.activeCount)).replaceAll("{total}",String(p.onlineCapableCount))));let Te=x.join(" "),Ee=u.state==="all"?"true":u.state==="partial"?"mixed":"false",Le=u.state==="all"?"is-active":u.state==="partial"?"is-partial":"",Me=p.state==="all"?"true":p.state==="partial"?"mixed":"false",Ie=p.state==="all"?"is-active":p.state==="partial"?"is-partial":"";return l`
      <div class="mv-actions-block">
        <div class="mv-actions-head">
          <div class="mv-actions-head-left">
            <span>${t.quick_actions}</span>
            <mv-tooltip .text=${Te} .label=${t.quick_actions}></mv-tooltip>
            <span class="mv-house-status-live" role="status" aria-live="polite">
              ${this._busy?l`
                      <span class="mv-chip is-info">
                        <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                        <span>
                          ${t.applying.replaceAll("{count}",String(this._busyTargetCount))}
                        </span>
                      </span>
                    `:y?l`
                        <span class="mv-chip is-${y.tone}">
                          <ha-icon icon=${y.icon} aria-hidden="true"></ha-icon>
                          <span>${y.label}</span>
                        </span>
                        <mv-tooltip
                          .text=${y.tooltip}
                          .label=${y.label}
                        ></mv-tooltip>
                      `:_}
            </span>
          </div>
          ${b&&e.configured_unit_count>=2?l`
                  <button
                    type="button"
                    class="mv-house-cv-link"
                    @click=${()=>O(b)}
                  >
                    <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
                    <span>${t.cross_vent_studio_btn}</span>
                    <ha-icon
                      class="mv-house-cv-chevron"
                      icon="mdi:chevron-right"
                      aria-hidden="true"
                    ></ha-icon>
                  </button>
                `:_}
        </div>

        <div class="mv-presets-row">
          <div
            class="mv-segmented mv-house-presets-seg"
            role="group"
            aria-label=${t.quick_actions}
          >
            ${fe.map(E=>{let V=F(E.id,t,n),j=a===E.id;return l`
                <button
                  type="button"
                  class="mv-seg-btn mv-preset-btn ${j?"is-active":""}"
                  aria-pressed=${j?"true":"false"}
                  ?disabled=${v}
                  @click=${()=>{this._applyHousePreset(e,E,V,t)}}
                >
                  <ha-icon icon=${E.icon} aria-hidden="true"></ha-icon>
                  <span>${V}</span>
                </button>
              `})}
          </div>
          ${c?l`
                  <button
                    type="button"
                    class="mv-btn-secondary mv-preset-btn mv-preset-sensor ${Le}"
                    aria-pressed=${Ee}
                    ?disabled=${f}
                    @click=${()=>{this._applyHouseSensorMode(e,n)}}
                  >
                    <ha-icon icon="mdi:fan-auto" aria-hidden="true"></ha-icon>
                    <span>${n.mode_automatic}</span>
                  </button>
                `:_}
          ${m?l`
                  <button
                    type="button"
                    class="mv-btn-secondary mv-preset-btn mv-preset-intensive ${Ie}"
                    aria-pressed=${Me}
                    ?disabled=${h}
                    @click=${()=>{this._toggleHouseIntensive(e,p.allOnlineActive,t,n)}}
                  >
                    <ha-icon icon="mdi:fan-plus" aria-hidden="true"></ha-icon>
                    <span>${n.intensive}</span>
                  </button>
                `:_}
          <button
            type="button"
            class="mv-btn-secondary mv-preset-btn mv-preset-custom ${this._customOpen?"is-active":""}"
            aria-expanded=${this._customOpen?"true":"false"}
            aria-controls=${this._customOpen?"mv-house-custom-panel":_}
            ?disabled=${i}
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
            aria-controls=${this._confirmAllOff?"mv-house-confirm-bar":_}
            ?disabled=${i}
            @click=${()=>this._toggleConfirmAllOff()}
          >
            <ha-icon icon="mdi:power-off" aria-hidden="true"></ha-icon>
            <span>${F("off",t,n)}</span>
          </button>
        </div>
      </div>
    `}_renderActionDrawers(e,t,n,i,a){if(!this._confirmAllOff&&!this._customOpen)return _;let s=T(e),c=Math.min(s,Math.max(1,Math.round(this._customValue))),u=a<e.configured_unit_count?t.confirm_all_off_partial.replaceAll("{count}",String(a)).replaceAll("{total}",String(e.configured_unit_count)):t.confirm_all_off.replaceAll("{count}",String(a));return l`
      ${this._confirmAllOff?l`
              <div
                id="mv-house-confirm-bar"
                class="mv-confirm-bar is-warn"
                role="region"
                aria-label=${t.confirm_all_off_label}
              >
                <span>${u}</span>
                <div class="mv-confirm-actions">
                  <button
                    type="button"
                    class="mv-btn-secondary mv-confirm-cancel"
                    @click=${()=>{this._confirmAllOff=!1,this._focusElement(".mv-preset-off")}}
                  >
                    ${n.cancel}
                  </button>
                  <button
                    type="button"
                    class="mv-btn-secondary is-danger"
                    ?disabled=${i}
                    @click=${()=>{this._applyHouseAirflow(e,0,{full:t.toast_house_off,partial:t.toast_house_off_partial},{closeCustomOnStart:!0})}}
                  >
                    ${t.confirm_all_off_btn}
                  </button>
                </div>
              </div>
            `:_}
      ${this._customOpen?l`
              <div
                id="mv-house-custom-panel"
                class="mv-custom-panel"
                role="region"
                aria-label=${t.custom_panel_label}
              >
                <mv-airflow-slider
                  .value=${ee(c)}
                  .min=${1}
                  .max=${s}
                  .tone=${"balanced"}
                  .disabled=${i}
                  .label=${t.preset_custom}
                  .unitLabel=${n.m3h_unit}
                  @airflow-preview=${m=>{this._customValue=m.detail.value}}
                  @airflow-commit=${m=>{this._customValue=m.detail.value}}
                ></mv-airflow-slider>
                <div class="mv-custom-actions">
                  <button
                    type="button"
                    class="mv-btn-secondary"
                    @click=${()=>{this._customOpen=!1,this._focusElement(".mv-preset-custom")}}
                  >
                    ${n.cancel}
                  </button>
                  <button
                    type="button"
                    class="mv-btn-tonal"
                    ?disabled=${i}
                    @click=${()=>{this._applyHouseAirflow(e,c,{full:t.toast_house_sent,partial:t.toast_house_sent_partial},{closeCustomOnSuccess:!0})}}
                  >
                    <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
                    <span>
                      ${t.custom_apply.replaceAll("{value}",String(c))}
                    </span>
                  </button>
                </div>
              </div>
            `:_}
    `}render(){let e=this._lang(),t=L(I,e),n=L(_e,e);if(this._widget.error&&!this._widget.data)return l`
        <ha-card class="is-chrome-state">
          ${ue(this._widget.error,t.retry,this._widget.retry)}
        </ha-card>
      `;let i=this._widget.data;if(!i)return l`
        <ha-card class="is-chrome-state">
          ${me([20,54,34],t.loading)}
        </ha-card>
      `;if(!i.found||i.configured_unit_count===0)return l`
        <ha-card class="is-chrome-state">
          ${de(t.no_units,"mdi:air-filter")}
        </ha-card>
      `;let a=ye(i),s=W(i),c=this._busy||i.gateway_connected===!1||s===null;return l`
      <ha-card class="tone-${a}">
        ${this._renderHeader(i,e,n,t)}

        <div class="mv-stack">
          ${pe(this._widget.error,t.retry,this._widget.retry)}
          ${this._renderAlerts(i.alerts,n,t)}
          ${this._renderCrossVentBanner(i,n,t,c)}

          <div class="mv-house-body" @keydown=${this._onActionsKeyDown}>
            <div class="mv-house-main">
              ${this._renderKpis(i,e,n,t)}
              ${this._renderActions(i,n,t,c)}
            </div>

            <div
              class="mv-house-error-live ${this._actionError?"":"is-empty"}"
              role="alert"
            >
              ${this._actionError?l`
                      <div class="mv-error-box">
                        <span class="mv-error-msg">
                          <ha-icon icon="mdi:alert-circle-outline" aria-hidden="true"></ha-icon>
                          <span>${this._actionError}</span>
                        </span>
                        <button
                          type="button"
                          class="mv-retry-btn"
                          @click=${()=>this._dismissActionError()}
                        >
                          ${t.close}
                        </button>
                      </div>
                    `:_}
            </div>

            ${this._renderActionDrawers(i,n,t,c,s?.targetCount??i.available_unit_count)}
          </div>

          ${this._renderThermalChips(i,e,t)}
        </div>
      </ha-card>
    `}};export{Oe as MeltemHouseControlCard};
