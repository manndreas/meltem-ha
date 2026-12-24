// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import"./chunk-VHIBNILO.js";import{a as Y}from"./chunk-K5L5G4OL.js";import{a as U}from"./chunk-MPE5VZGY.js";import"./chunk-ULJGWYED.js";import{$ as Ie,A as T,B as V,C as te,D as q,E as Se,F as Ae,G as Me,K as ie,M as S,N as H,P as F,U as k,V as X,Y as re,a as _e,b as c,ba as Le,ca as B,e as u,g as fe,h as ge,i as be,l as ye,m as we,n as xe,o as $e,q as ke,u as Ce,v as Re,w as Te,x as ee}from"./chunk-L2NUCJMP.js";import"./chunk-LABZDZA5.js";import{g as K,h as ue,i as W,j as O,m as de,n as ve,p as he}from"./chunk-NDTPOFRI.js";var D={en:{power_on_restore:"Turn ventilation on ({value} m\xB3/h)",power_off:"Turn ventilation off",link_mode_group:"Airflow slider mode",link_coupled:"Coupled",link_split:"Split",link_coupled_aria:"Coupled \u2014 single balanced airflow slider",link_split_aria:"Split \u2014 separate supply and extract sliders",link_tooltip:"Switch between one balanced airflow slider and separate supply/extract sliders. Syncs with the Link supply and extract air switch.",intensive_tooltip:"Temporarily overrides the base operating mode with maximum intensive airflow until the unit timer ends.",sensor_auto_short:"Sensor",sensor_manual_hint:"Click again to return to manual",sensor_tooltip:"In sensor control mode, the unit regulates airflow automatically based on measured indoor air quality.",source_measured:"Measured (unit-controlled)",manual_override_preview:"\u2192 Manual",measured_actual:"Actual {value}",balance_apply:"Balance ({value})",balance_apply_aria:"Balance supply and extract to {value} m\xB3/h",kpi_outdoor_temp:"Outdoor",dehumidify_tooltip:"Supply air ({supply} g/m\xB3) is drier than room air ({extract} g/m\xB3) \u2014 ventilating lowers indoor moisture.",hrv_fans_stopped:"Heat recovery efficiency is unavailable while supply or extract fan is stopped.",hrv_missing:"Waiting for temperature and airflow readings.",filter_due:"Filter change due",toast_airflow_sent:"Airflow target sent ({supply}/{extract} m\xB3/h)",toast_mode_sent:"Operating mode sent",toast_preset_sent:"Quick mode sent",toast_intensive_on:"Intensive start sent",toast_intensive_off:"Intensive stop sent",error_no_target_entity:"No target ventilation entity available."},de:{power_on_restore:"L\xFCftung einschalten ({value}\xA0m\xB3/h)",power_off:"L\xFCftung ausschalten",link_mode_group:"Volumenstrom-Regler",link_coupled:"Gekoppelt",link_split:"Getrennt",link_coupled_aria:"Gekoppelt \u2013 gemeinsamer Volumenstrom-Regler",link_split_aria:"Getrennt \u2013 separate Zu- und Abluft-Regler",link_tooltip:"Wechselt zwischen einem gemeinsamen Volumenstrom-Regler und getrennten Zu-/Abluft-Reglern. Synchron mit dem Schalter \u201EZu- und Abluft koppeln\u201C.",intensive_tooltip:"\xDCbersteuert den Grundbetrieb vor\xFCbergehend mit maximaler Intensivl\xFCftung bis zum Ablauf der eingestellten Laufzeit.",sensor_auto_short:"Sensor",sensor_manual_hint:"Erneut klicken f\xFCr manuellen Betrieb",sensor_tooltip:"In der Sensorregelung regelt das Ger\xE4t den Luftstrom automatisch anhand der gemessenen Raumluftqualit\xE4t.",source_measured:"Gemessen (Ger\xE4teautomatik)",manual_override_preview:"\u2192 Manuell",measured_actual:"Ist {value}",balance_apply:"Ausgleichen ({value})",balance_apply_aria:"Zu- und Abluft auf {value}\xA0m\xB3/h ausgleichen",kpi_outdoor_temp:"Au\xDFen",dehumidify_tooltip:"Zuluft ({supply}\xA0g/m\xB3) ist trockener als Raumluft ({extract}\xA0g/m\xB3) \u2013 L\xFCften senkt die Raumfeuchte.",hrv_fans_stopped:"WRG-Wirkungsgrad ist nicht verf\xFCgbar, solange Zu- oder Abluftl\xFCfter steht.",hrv_missing:"Warte auf Temperatur- und Luftstromwerte.",filter_due:"Filterwechsel f\xE4llig",toast_airflow_sent:"Luftstrom-Ziel gesendet ({supply}/{extract}\xA0m\xB3/h)",toast_mode_sent:"Betriebsart gesendet",toast_preset_sent:"Schnellmodus gesendet",toast_intensive_on:"Intensiv-Start gesendet",toast_intensive_off:"Intensiv-Stopp gesendet",error_no_target_entity:"Keine Ziel-L\xFCftungsentit\xE4t verf\xFCgbar."}};var E=40,Pe="meltem_room_last_airflow:";function N(i){return i.layout==="tile"||i.layout==="compact"?i.layout:"full"}function Oe(i){return i.kpi_mode==="all"||i.kpi_mode==="overview"||i.kpi_mode==="air_quality"||i.kpi_mode==="none"?i.kpi_mode:i.show_kpis===!1?"none":"all"}function Ve(i,s){if(!i||typeof localStorage>"u")return b(E,s);try{let e=localStorage.getItem(`${Pe}${i}`);if(e===null)return b(E,s);let t=Number(e);return!Number.isFinite(t)||t<=0?b(E,s):b(t,s)}catch{return b(E,s)}}function Be(i,s,e){if(!i||typeof localStorage>"u")return;let t=b(s,e);if(!(t<=0))try{localStorage.setItem(`${Pe}${i}`,String(t))}catch{}}function b(i,s){let e=Number.isFinite(s)&&s>0?Math.round(s):100;return Number.isFinite(i)?Math.min(e,Math.max(0,Math.round(i))):0}function ne(i,s){let e=Number.isFinite(s)&&s>0?Math.round(s):100,t=b(i,e);return t<=0?0:t>=e?100:Math.min(100,Math.max(1,Math.floor(t*100/e)))}function De(i,s){return s!==null?s:i.airflow_linked?!1:i.supply_level!==null&&i.extract_level!==null&&i.supply_level!==i.extract_level}function P(i){let s=i.supply_level??i.supply_measured,e=i.extract_level??i.extract_measured,t=s!==null?b(s,i.max_airflow):null,r=e!==null?b(e,i.max_airflow):null;return{supply:t,extract:r,known:t!==null&&r!==null}}function Q(i){return i.supply_measured!==null&&i.extract_measured!==null?Math.round((i.supply_measured+i.extract_measured)/2):i.supply_measured??i.extract_measured}function oe(i){return i.supply!==null&&i.extract!==null?Math.round((i.supply+i.extract)/2):i.supply??i.extract??0}function z(i){if(i.operation_mode==="off")return!0;if(T(i.operation_mode)||i.intensive_active)return!1;let{supply:s,extract:e,known:t}=P(i);return t?s===0&&e===0:!1}function ze(i){return!i.available||i.alerts.some(s=>s.severity==="error")?"red":i.frost_protection_active?"blue":i.intensive_active||i.alerts.some(s=>s.severity==="warning")?"amber":z(i)?"grey":"green"}function Ke(i){return!i.available||i.alerts.some(s=>s.severity==="error")?"mdi:fan-alert":i.frost_protection_active?"mdi:snowflake-alert":i.intensive_active?"mdi:fan-plus":T(i.operation_mode)?"mdi:fan-auto":z(i)?"mdi:fan-off":"mdi:fan"}function We(i,s,e){if(!i.available)return{label:e.unavailable,tone:"error",icon:"mdi:lan-disconnect"};if(i.intensive_active)return{label:e.intensive,tone:"warn",icon:"mdi:fan-plus"};switch(i.operation_mode){case"humidity_control":return{label:e.humidity,tone:"info",icon:"mdi:water-percent"};case"co2_control":return{label:e.co2,tone:"info",icon:"mdi:molecule-co2"};case"automatic":return{label:e.mode_automatic,tone:"info",icon:"mdi:fan-auto"};case"unbalanced":return{label:e.mode_unbalanced,tone:"info",icon:"mdi:swap-horizontal"};case"off":return{label:e.mode_off,tone:"neutral",icon:"mdi:power-off"};default:{let{supply:t,extract:r,known:n}=P(i);return t===null&&r===null?{label:e.unknown,tone:"neutral",icon:"mdi:help-circle-outline"}:n&&t===0&&r===0?{label:e.mode_off,tone:"neutral",icon:"mdi:power-off"}:n&&t!==r?{label:e.mode_unbalanced,tone:"info",icon:"mdi:swap-horizontal"}:{label:e.mode_manual,tone:"ok",icon:"mdi:fan"}}}}function ae(i){return i==="pending"||i==="confirmed"}function He(i,s,e,t,r){if(!i.available||r||t==="pending_balanced"||i.level_source==="measured")return null;if(!(e||s.supply!==s.extract)){let p=Q(i);return p===null||s.supply===null?null:Math.abs(p-s.supply)>=2?String(p):null}let o=i.supply_measured!==null&&s.supply!==null&&Math.abs(i.supply_measured-s.supply)>=2,l=i.extract_measured!==null&&s.extract!==null&&Math.abs(i.extract_measured-s.extract)>=2;if(!o&&!l)return null;let a=i.supply_measured!==null?String(Math.round(i.supply_measured)):"\u2014",m=i.extract_measured!==null?String(Math.round(i.extract_measured)):"\u2014";return`${a}/${m}`}function Fe(i,s,e,t){if(!i.available)return{mode:"unavailable",primary:t.unavailable,secondary:null,supplyText:null,extractText:null,supplyValue:null,extractValue:null,balanceDelta:null};let r=P(i),n=s.supply??r.supply,o=s.extract??r.extract;if(n===null&&o===null)return{mode:"unknown",primary:"\u2014",secondary:t.m3h_unit,supplyText:null,extractText:null,supplyValue:null,extractValue:null,balanceDelta:null};if(e||n!==o){let a=n!==null&&o!==null?n-o:null,m=a===null?null:a===0?t.balanced:ue(a,!0),p=n!==null?String(n):"\u2014",v=o!==null?String(o):"\u2014";return{mode:"split",primary:`${p}/${v}`,secondary:t.m3h_unit,supplyText:`${p} \u2191`,extractText:`${v} \u2193`,supplyValue:n,extractValue:o,balanceDelta:m}}let l=Q(i);return s.supply===null&&i.level_source==="pending"&&l!==null&&l!==n?{mode:"pending_balanced",primary:`${l} \u2192 ${n}`,secondary:t.m3h_unit,supplyText:null,extractText:null,supplyValue:n,extractValue:o,balanceDelta:null}:{mode:"balanced",primary:String(n),secondary:t.m3h_unit,supplyText:null,extractText:null,supplyValue:n,extractValue:o,balanceDelta:null}}function Ne(i,s,e,t){let r=Se(i,s,t,{showConfirmed:e});return r?{label:r.label,tone:r.tone,icon:r.icon,detail:r.detail}:null}function le(i,s){return s?"error":i!==null&&i<=30?"warn":"neutral"}function Ge(i,s,e){switch(i){case"fans_stopped":return s.hrv_fans_stopped;case"temperature_spread_too_small":return e.hrv_spread_small;case"missing_readings":return s.hrv_missing;default:return null}}function se(i,s){switch(i){case"humidity_control":return s.humidity;case"co2_control":return s.co2;case"automatic":return s.mode_automatic;default:return i}}function ce(i){switch(i){case"humidity_control":return"mdi:water-percent";case"co2_control":return"mdi:molecule-co2";case"automatic":return"mdi:fan-auto";default:return"mdi:tune-variant"}}function je(i,s){switch(i){case"low":return s.preset_low;case"medium":return s.preset_medium;case"high":return s.preset_high;default:return i}}function Ze(i){switch(i){case"low":return"mdi:fan-speed-1";case"medium":return"mdi:fan-speed-2";case"high":return"mdi:fan-speed-3";default:return"mdi:fan"}}function Ue(i,s,e){return Ae(i.dehumidification_possible,i.absolute_humidity_supply_air,i.absolute_humidity_extract_air,s,e)}function Ee(i){return i==="error"?0:i==="warn"?1:2}function Ye(i,s,e,t){let r=[];for(let a of i.alerts){let m=a.severity==="error"?"error":a.severity==="warning"?"warn":"info",p=a.severity==="error"?"mdi:alert-circle-outline":a.code==="unit_frost"?"mdi:snowflake-alert":a.code==="unit_filter"?"mdi:air-filter":a.severity==="warning"?"mdi:alert-outline":"mdi:information-outline";r.push({severity:m,icon:p,text:a.title,entityId:a.entity_id})}if(t&&V(i.write_status)){let a=i.write_status==="failed"?"error":"warn",m=t.detail?`${t.label}: ${t.detail}`:t.label,p=i.entities.supply_level??i.entities.extract_level??null;r.push({severity:a,icon:t.icon,text:m,entityId:p})}if(!i.alerts.some(a=>a.code==="unit_filter")){let a=le(i.days_until_filter_change,i.filter_change_due);if(a!=="neutral"){let m=i.filter_change_due?s.filter_due:e.filter_days.replaceAll("{days}",String(i.days_until_filter_change??0)),p=i.entities.days_until_filter_change??i.entities.filter_change_due??null;r.push({severity:a==="error"?"error":"warn",icon:"mdi:air-filter",text:m,entityId:p})}}if(r.length===0)return null;let o=r[0];for(let a=1;a<r.length;a++)Ee(r[a].severity)<Ee(o.severity)&&(o=r[a]);let l=o.entityId??r.find(a=>a.entityId!==null)?.entityId??null;return{severity:o.severity,icon:o.icon,label:r.map(a=>a.text).join(" \xB7 "),count:r.length,entityId:l}}function qe(i,s,e,t,r="\xB0C"){if(e==="none")return[];let n=[],o=e==="all"||e==="overview";o&&i.extract_air_temperature!==null&&n.push({key:"room_temp",icon:"mdi:home-thermometer-outline",label:s.room,value:O(i.extract_air_temperature,1,t,r),entityId:i.entities.extract_air_temperature,tone:"neutral"}),o&&i.supports_humidity&&i.humidity_extract_air!==null&&n.push({key:"humidity",icon:"mdi:water-percent",label:s.humidity,value:K(i.humidity_extract_air,0,t),entityId:i.entities.humidity_extract_air,tone:"neutral"}),i.supports_co2&&i.co2_extract_air!==null&&n.push({key:"co2",icon:"mdi:molecule-co2",label:s.co2,value:`${i.co2_extract_air}\xA0ppm`,entityId:i.entities.co2_extract_air,tone:q(i.co2_extract_air)});let l=i.voc_supply_air!==null,a=l?i.voc_supply_air:i.voc_extract_air,m=l?i.entities.voc_supply_air:i.entities.voc_extract_air;return n.length<3&&i.supports_voc&&a!==null&&n.push({key:"voc",icon:"mdi:air-purifier",label:s.voc,value:`${a}\xA0ppm`,entityId:m,tone:"neutral"}),n.slice(0,3)}var Xe=_e`
  .mv-room-header-main {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1 1 auto;
  }

  .mv-room-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mv-room-title-btn {
    appearance: none;
    padding: 2px 6px;
    margin-inline: -6px;
    border-radius: var(--mv-radius-s);
    border: none;
    background: transparent;
    font-family: inherit;
    text-align: start;
    cursor: pointer;
    transition: background-color 0.15s ease, color 0.15s ease;
  }

  .mv-room-title-btn:hover {
    background: var(--mv-hover-bg);
    color: var(--primary-text-color);
  }

  .mv-room-profile {
    color: var(--mv-subtle-muted);
    white-space: nowrap;
    flex-shrink: 0;
  }

  .mv-room-header-end {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    margin-inline-start: auto;
  }

  .mv-nav-btn {
    width: 34px;
    height: 34px;
    border-radius: var(--mv-radius-m, 10px);
  }

  :host(:dir(rtl)) .mv-nav-btn ha-icon {
    transform: scaleX(-1);
  }

  .mv-hero-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: nowrap;
    min-height: 36px;
  }

  .mv-hero-readout {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    flex-wrap: wrap;
  }

  .mv-hero-primary {
    display: inline-flex;
    align-items: baseline;
    gap: 5px;
    white-space: nowrap;
  }

  .mv-hero-value {
    font-size: 1.55rem;
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: -0.02em;
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .mv-hero-value.is-muted {
    font-size: var(--mv-font-l);
    color: var(--secondary-text-color);
  }

  .mv-hero-unit {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.15;
    color: var(--secondary-text-color);
  }

  .mv-hero-actual {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.2;
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .mv-hero-write-chip {
    min-width: 0;
    max-width: 100%;
    white-space: nowrap;
  }

  .mv-hero-write-label {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .mv-balance-chip,
  .mv-balance-apply-btn {
    white-space: nowrap;
  }

  .mv-split-readout {
    display: inline-flex;
    align-items: baseline;
    gap: 5px;
    flex-wrap: nowrap;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  .mv-supply-val,
  .mv-extract-val {
    display: inline-flex;
    align-items: baseline;
    gap: 2px;
    font-size: 1.5rem;
    font-weight: 700;
    line-height: 1.15;
    letter-spacing: -0.02em;
    color: var(--primary-text-color);
  }

  .mv-supply-arrow,
  .mv-extract-arrow {
    font-size: max(12px, 0.82em);
    line-height: 1;
  }

  .mv-supply-arrow {
    color: var(--mv-supply-accent);
  }

  .mv-extract-arrow {
    color: var(--mv-extract-accent);
  }

  .mv-hero-sep {
    font-size: 1.15rem;
    line-height: 1.15;
    color: var(--secondary-text-color);
    font-weight: 500;
  }

  .mv-hero-actions {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
    margin-inline-start: auto;
  }

  .mv-link-toggle {
    flex-wrap: nowrap;
  }

  .mv-link-seg-btn {
    min-width: 30px;
    min-height: 30px;
    padding-inline: 7px;
    --mdc-icon-size: 16px;
  }

  .mv-link-seg-btn ha-icon {
    transform: none;
  }

  .mv-power-btn.is-on {
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 48%, transparent);
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 12%, transparent);
    color: var(--primary-text-color);
  }

  .mv-power-btn.is-on ha-icon {
    color: var(--mv-primary-accent);
  }

  .mv-status-strip {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
  }

  .mv-pending-pulse {
    animation: mv-pulse 1.4s ease-in-out infinite;
  }

  .mv-slider-group {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }

  .mv-coupled-slider {
    --mv-slider-height: 60px;
    --mv-thumb-width: 18px;
    --mv-thumb-height: 32px;
    --mv-thumb-radius: 6px;
  }

  .mv-slider-group.is-split {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: start;
    gap: 4px 8px;
  }

  .mv-split-slider-row {
    display: contents;
  }

  .mv-split-slider {
    --mv-slider-height: 28px;
    --mv-track-radius: 8px;
    --mv-thumb-width: 14px;
    --mv-thumb-height: 18px;
    --mv-thumb-radius: 5px;
  }

  .mv-split-slider-label {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    height: 28px;
    padding-top: 2px;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.2;
    color: var(--primary-text-color);
    white-space: nowrap;
    --mdc-icon-size: 14px;
  }

  .mv-split-slider-label ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    line-height: 1;
    transform: translateY(-1px);
    flex-shrink: 0;
  }

  .mv-split-slider-label.is-supply ha-icon {
    color: var(--mv-supply-accent);
  }

  .mv-split-slider-label.is-extract ha-icon {
    color: var(--mv-extract-accent);
  }

  .mv-split-slider-val {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    height: 28px;
    padding-top: 2px;
    min-width: 2.3ch;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.2;
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  @media (pointer: coarse) {
    .mv-slider-group.is-split {
      gap: 8px 8px;
    }

    .mv-split-slider {
      --mv-slider-height: 32px;
      --mv-thumb-width: 16px;
      --mv-thumb-height: 20px;
    }

    .mv-split-slider-label,
    .mv-split-slider-val {
      height: 32px;
    }
  }

  .mv-room-toolbar {
    display: flex;
    flex-direction: column;
    gap: var(--mv-stack-gap, 12px);
  }

  .mv-controls-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
  }

  .mv-preset-segmented .mv-seg-btn {
    padding-inline: 9px;
  }

  .mv-sensor-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 6px 10px;
    flex-wrap: wrap;
  }

  .mv-sensor-row .mv-segmented {
    flex: 0 1 auto;
  }

  .mv-sensor-toggle {
    min-height: 36px;
    border-radius: var(--mv-radius-m, 10px);
  }

  .mv-sensor-toggle.is-active,
  .mv-sensor-segmented .mv-seg-btn.is-active {
    border-color: color-mix(in srgb, var(--info-color, #0288d1) 55%, transparent);
    background: color-mix(in srgb, var(--info-color, #0288d1) 14%, transparent);
    color: var(--primary-text-color);
    box-shadow: none;
  }

  .mv-sensor-toggle.is-active ha-icon,
  .mv-sensor-segmented .mv-seg-btn.is-active ha-icon {
    color: var(--mv-supply-color);
  }

  .mv-sensor-segmented .mv-seg-btn {
    padding-inline: 8px;
  }

  .mv-control-label {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--secondary-text-color);
  }

  .mv-intensive-btn {
    min-height: 36px;
    flex-shrink: 0;
  }

  .mv-intensive-btn.is-active {
    border-color: color-mix(in srgb, var(--mv-intensive-color) 65%, transparent);
    background: color-mix(in srgb, var(--mv-intensive-color) 18%, transparent);
    color: var(--primary-text-color);
  }

  .mv-intensive-btn.is-active ha-icon {
    color: var(--mv-intensive-color);
  }

  .mv-kpi-row {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-top: var(--mv-stack-gap, 12px);
    border-top: 1px solid var(--mv-divider);
  }

  .mv-kpi-row.is-inline-footer {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px 12px;
  }

  .mv-metrics-grid {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
    margin-inline: -6px;
    margin-block: -2px;
  }

  .mv-metric-item {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 28px;
    margin: 0;
    padding: 3px 6px;
    border-radius: var(--mv-radius-s);
    border: 1px solid transparent;
    background: transparent;
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-xs);
    line-height: 1.2;
    --mdc-icon-size: 14px;
    transition: background-color 0.15s ease, border-color 0.15s ease;
  }

  button.mv-metric-item {
    cursor: pointer;
  }

  button.mv-metric-item:hover:not(:disabled) {
    background: var(--mv-hover-bg);
    border-color: color-mix(in srgb, var(--primary-color, #03a9f4) 35%, transparent);
  }

  button.mv-metric-item:active:not(:disabled) {
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 14%, transparent);
  }

  .mv-metric-item ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    line-height: 1;
    color: var(--secondary-text-color);
    flex-shrink: 0;
  }

  .mv-metric-item.is-ok ha-icon {
    color: var(--mv-recovery-accent);
  }

  .mv-metric-item.is-warn {
    padding: 4px 8px 2px;
    margin-inline: 4px;
    border-radius: var(--mv-radius-pill);
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 13%, transparent);
    border-color: color-mix(in srgb, var(--warning-color, #f59e0b) 42%, transparent);
  }

  .mv-metric-item.is-warn ha-icon {
    color: var(--mv-warn-accent);
    transform: translateY(-1px);
  }

  .mv-metric-item.is-error {
    padding: 4px 8px 2px;
    margin-inline: 4px;
    border-radius: var(--mv-radius-pill);
    background: color-mix(in srgb, var(--error-color, #e53935) 13%, transparent);
    border-color: color-mix(in srgb, var(--error-color, #e53935) 44%, transparent);
  }

  .mv-metric-item.is-error ha-icon {
    color: var(--error-color, #e53935);
    transform: translateY(-1px);
  }

  .mv-callouts-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }

  .mv-kpi-chip {
    display: inline-flex;
    align-items: center;
    gap: 5px;
  }

  .mv-kpi-chip-label {
    color: var(--secondary-text-color);
    font-weight: 500;
  }

  .mv-kpi-chip-val {
    color: var(--primary-text-color);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
  }

  .mv-dehum-wrap {
    display: inline-flex;
    align-items: center;
    gap: 8px;
  }

  .mv-card-footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 10px;
    padding-top: 11px;
    margin-bottom: -3px;
    border-top: 1px solid var(--mv-divider);
    font-size: var(--mv-font-xs);
    color: var(--secondary-text-color);
  }

  .mv-alert-btn {
    width: 100%;
    text-align: start;
    font-family: inherit;
    cursor: pointer;
  }

  .mv-room-card.is-compact .mv-room-profile {
    display: none;
  }

  .mv-room-card.is-compact .mv-hero-value,
  .mv-room-card.is-compact .mv-supply-val,
  .mv-room-card.is-compact .mv-extract-val {
    font-size: 1.35rem;
  }

  .mv-room-card.is-compact .mv-split-readout {
    gap: 5px;
  }

  .mv-room-card.is-compact {
    --mv-stack-gap: 10px;
  }

  /* Native-HA tile layout (layout: "tile"): ~120–145px tall, 3 compact rows. */
  .mv-room-card.is-tile {
    padding: 10px 12px;
    --mv-stack-gap: 8px;
  }

  .mv-tile-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-height: 38px;
  }

  .mv-tile-main {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    flex: 1 1 auto;
  }

  .mv-tile-main-btn {
    appearance: none;
    box-sizing: border-box;
    padding: 2px 6px;
    margin: -2px -6px;
    border: none;
    border-radius: var(--mv-radius-m, 10px);
    background: transparent;
    color: inherit;
    font-family: inherit;
    text-align: start;
    cursor: pointer;
    transition: background-color 0.15s ease;
  }

  .mv-tile-main-btn:hover {
    background: var(--mv-hover-bg);
  }

  .mv-tile-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    flex-shrink: 0;
    --mdc-icon-size: 19px;
    background: color-mix(in srgb, var(--primary-color, #03a9f4) 14%, transparent);
    color: var(--mv-primary-accent);
  }

  .mv-tile-icon ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 19px;
    height: 19px;
    line-height: 1;
  }

  .mv-room-card.is-tile.tone-blue .mv-tile-icon {
    background: color-mix(in srgb, var(--info-color, #0288d1) 15%, transparent);
    color: var(--mv-supply-color);
  }

  .mv-room-card.is-tile.tone-amber .mv-tile-icon {
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 16%, transparent);
    color: var(--mv-warn-accent);
  }

  .mv-room-card.is-tile.tone-red .mv-tile-icon {
    background: color-mix(in srgb, var(--error-color, #e53935) 15%, transparent);
    color: var(--error-color, #e53935);
  }

  .mv-room-card.is-tile.tone-grey .mv-tile-icon {
    background: var(--mv-surface-subtle);
    color: var(--secondary-text-color);
  }

  .mv-tile-info {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    flex: 1 1 auto;
  }

  .mv-tile-name {
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .mv-tile-sub {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
    flex-wrap: nowrap;
  }

  .mv-tile-flow {
    display: inline-flex;
    align-items: baseline;
    gap: 3px;
    font-size: var(--mv-font-s);
    font-weight: 700;
    line-height: 1.2;
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    flex-shrink: 0;
  }

  .mv-tile-flow.is-muted {
    font-weight: 600;
    color: var(--secondary-text-color);
  }

  .mv-tile-flow.is-split {
    gap: 3px;
  }

  .mv-tile-split-num {
    display: inline-flex;
    align-items: baseline;
    gap: 1px;
  }

  .mv-tile-split-sep {
    color: var(--secondary-text-color);
    font-weight: 500;
  }

  .mv-tile-unit {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    color: var(--secondary-text-color);
  }

  .mv-tile-mode-chip {
    min-height: 20px;
    padding-inline: 7px;
    min-width: 0;
    white-space: nowrap;
    --mdc-icon-size: 13px;
  }

  .mv-tile-mode-chip.is-write {
    flex-shrink: 1;
  }

  .mv-tile-mode-label {
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .mv-tile-actual {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.2;
    color: var(--secondary-text-color);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    min-width: 0;
  }

  .mv-tile-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
  }

  .mv-tile-alert {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 3px;
    min-width: 28px;
    height: 28px;
    margin: 0;
    padding: 0 6px;
    border-radius: var(--mv-radius-pill);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-subtle);
    color: var(--primary-text-color);
    font-family: inherit;
    line-height: 1;
    --mdc-icon-size: 15px;
    flex-shrink: 0;
    transition: border-color 0.15s ease, background-color 0.15s ease;
  }

  button.mv-tile-alert {
    cursor: pointer;
  }

  button.mv-tile-alert:hover {
    border-color: var(--primary-color, #03a9f4);
  }

  .mv-tile-alert ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    line-height: 1;
    flex-shrink: 0;
  }

  .mv-tile-alert.is-error {
    background: color-mix(in srgb, var(--error-color, #e53935) 14%, transparent);
    border-color: color-mix(in srgb, var(--error-color, #e53935) 45%, transparent);
  }

  .mv-tile-alert.is-error ha-icon {
    color: var(--error-color, #e53935);
  }

  .mv-tile-alert.is-warn {
    background: color-mix(in srgb, var(--warning-color, #f59e0b) 15%, transparent);
    border-color: color-mix(in srgb, var(--warning-color, #f59e0b) 45%, transparent);
  }

  .mv-tile-alert.is-warn ha-icon {
    color: var(--mv-warn-accent);
  }

  .mv-tile-alert.is-info {
    background: color-mix(in srgb, var(--info-color, #0288d1) 14%, transparent);
    border-color: color-mix(in srgb, var(--info-color, #0288d1) 44%, transparent);
  }

  .mv-tile-alert.is-info ha-icon {
    color: var(--mv-supply-color);
  }

  .mv-tile-alert-count {
    font-size: var(--mv-font-xs);
    font-weight: 700;
    line-height: 1;
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .mv-tile-power {
    width: 34px;
    height: 34px;
    border-radius: 50%;
    --mdc-icon-size: 17px;
  }

  .mv-tile-slider {
    --mv-slider-height: 32px;
    --mv-track-radius: 9px;
    --mv-thumb-width: 14px;
    --mv-thumb-height: 20px;
    --mv-thumb-radius: 5px;
  }

  .mv-tile-kpis {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 2px 8px;
    padding-top: 6px;
    margin-inline: -5px;
    margin-bottom: -3px;
    border-top: 1px solid var(--mv-divider);
  }

  .mv-tile-kpi-item {
    min-height: 26px;
    padding: 2px 5px;
    gap: 3px;
  }

  .mv-tile-kpi-item.is-warn,
  .mv-tile-kpi-item.is-error {
    padding: 3px 7px 1px;
    margin-inline: 2px;
  }

  @container (max-width: 290px) {
    .mv-room-card.is-tile .mv-tile-icon {
      width: 32px;
      height: 32px;
      --mdc-icon-size: 17px;
    }

    .mv-room-card.is-tile .mv-tile-main {
      gap: 8px;
    }

    .mv-room-card.is-tile .mv-tile-actual {
      display: none;
    }

    .mv-room-card.is-tile .mv-tile-flow.is-split .mv-tile-unit {
      display: none;
    }

    .mv-room-card.is-tile .mv-tile-kpis {
      gap: 2px 4px;
    }
  }

  @container (max-width: 245px) {
    .mv-room-card.is-tile .mv-tile-mode-chip ha-icon {
      display: none;
    }

    .mv-room-card.is-tile .mv-tile-mode-chip {
      padding-inline: 6px;
    }
  }

  @container (max-width: 215px) {
    .mv-room-card.is-tile .mv-tile-mode-chip:not(.is-write) {
      display: none;
    }
  }

  @container (min-width: 740px) {
    .mv-room-toolbar {
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 10px 16px;
    }

    .mv-room-toolbar .mv-controls-row {
      justify-content: flex-start;
    }

    .mv-room-toolbar .mv-sensor-row {
      justify-content: flex-end;
      margin-inline-start: auto;
    }

    .mv-kpi-row {
      flex-direction: row;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 6px 14px;
    }
  }

  @container (max-width: 420px) {
    .mv-hero-readout.is-split .mv-hero-write-label {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
      border: 0;
    }

    .mv-hero-readout.is-split .mv-hero-write-chip {
      padding-inline: 6px;
    }
  }

  @container (max-width: 340px) {
    .mv-hero-row {
      flex-wrap: wrap;
    }
  }

  @container (max-width: 380px) {
    .mv-room-profile {
      display: none;
    }

    .mv-hero-value,
    .mv-supply-val,
    .mv-extract-val {
      font-size: 1.35rem;
    }

    .mv-preset-segmented .mv-seg-btn,
    .mv-sensor-segmented .mv-seg-btn {
      padding-inline: 7px;
      gap: 4px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-pending-pulse {
      animation: none;
    }

    .mv-room-title-btn,
    .mv-tile-main-btn,
    .mv-tile-alert,
    .mv-metric-item {
      transition: none;
    }
  }
`;var J=he("meltem-room-card"),et=4e3,Qe=class extends fe{constructor(){super();this._lastNonZero=E;this._lastNonZeroUnitKey=null;this._lastAirflowLinked=null;this._confirmedTimer=null;this._awaitingConfirm=!1;this._awaitingConfirmSince=null;this._actionGen=0;this._config={},this._splitOverride=null,this._previewSupply=null,this._previewExtract=null,this._busy=!1,this._showConfirmed=!1,this._widget=new Te(this,{subscribeType:"meltem_ventilation/subscribe_room_overview",fallbackType:"meltem_ventilation/room_overview",getParams:()=>this._wsParams(),getWatchKey:()=>this._watchKey(),onData:e=>this._onPayload(e)})}static{this.styles=[be,we,ye,xe,$e,ke,Ce,Xe]}static{this.properties={_config:{state:!0},_splitOverride:{state:!0},_previewSupply:{state:!0},_previewExtract:{state:!0},_busy:{state:!0},_showConfirmed:{state:!0}}}static getStubConfig(){return J.stubConfig()}static getConfigForm(){return J.configForm?.()??{}}setConfig(e){let t=this._config.unit,r=this._config.entity,n=e||{};this._config={...e||{},unit:te(n.unit),entity:te(n.entity),navigation_path:typeof n.navigation_path=="string"&&n.navigation_path.trim()||void 0,language:typeof n.language=="string"&&n.language.trim()||void 0};let o=this._config.unit!==t||this._config.entity!==r;o&&(this._actionGen+=1,this._busy=!1,this._splitOverride=null,this._lastAirflowLinked=null,this._previewSupply=null,this._previewExtract=null,this._lastNonZero=E,this._lastNonZeroUnitKey=null,this._awaitingConfirm=!1,this._awaitingConfirmSince=null,this._clearConfirmedState()),this._widget.resetForConfig(o)}set hass(e){this._widget.setHass(e)}get hass(){return this._widget.hass??void 0}getCardSize(){return de(J,{layout:N(this._config)})}getGridOptions(){return ve(J,{layout:N(this._config)})}disconnectedCallback(){super.disconnectedCallback(),this._actionGen+=1,this._busy=!1,this._previewSupply=null,this._previewExtract=null,this._awaitingConfirm=!1,this._awaitingConfirmSince=null,this._clearConfirmedState()}_clearConfirmedState(){this._confirmedTimer!==null&&(clearTimeout(this._confirmedTimer),this._confirmedTimer=null),this._showConfirmed=!1}_wsParams(){let e={language:ie(this._widget.hass,this._config.language)};return this._config.unit&&(e.unit=this._config.unit),this._config.entity&&(e.entity_id=this._config.entity),e}_watchKey(){let e=this._widget.data;if(!e?.found)return"";let t=[...Object.values(e.entities??{}),...e.alerts.map(r=>r.entity_id)];return Me(this._widget.hass?.states,t)}_onPayload(e){if(!e.found)return;this._lastAirflowLinked!==null&&e.airflow_linked!==this._lastAirflowLinked&&(this._splitOverride=null,this._previewSupply=null,this._previewExtract=null),e.available||(this._previewSupply=null,this._previewExtract=null),this._lastAirflowLinked=e.airflow_linked,e.unit_key&&this._lastNonZeroUnitKey!==e.unit_key&&(this._lastNonZeroUnitKey=e.unit_key,this._lastNonZero=Ve(e.unit_key,e.max_airflow));let{supply:t,extract:r}=P(e),n=Math.max(t??0,r??0);n>0&&!e.intensive_active&&(this._lastNonZero=n,Be(e.unit_key,n,e.max_airflow)),e.write_status==="confirmed"&&this._awaitingConfirm?(e.write_status_at===null||this._awaitingConfirmSince===null||e.write_status_at!==this._awaitingConfirmSince)&&(this._awaitingConfirm=!1,this._awaitingConfirmSince=null,this._armConfirmedTimer()):V(e.write_status)&&(this._awaitingConfirm=!1,this._awaitingConfirmSince=null)}_armConfirmedTimer(){this._confirmedTimer!==null&&clearTimeout(this._confirmedTimer),this._showConfirmed=!0,this._confirmedTimer=setTimeout(()=>{this._confirmedTimer=null,this._showConfirmed=!1},et),ge(this._confirmedTimer)}_lang(){return ie(this._widget.hass,this._config.language,this._widget.data?.language)}async _runAction(e,t={}){if(this._busy||!this._widget.hass)return!1;let r=t.expectConfirm!==!1,n=++this._actionGen,o=this._widget.data,l=o?.write_status_at??null;this._busy=!0,r&&(this._awaitingConfirm=!0,this._awaitingConfirmSince=l);try{if(await e(),n!==this._actionGen||!this.isConnected||!this._widget.isSubscribed&&(await this._widget.refresh(),n!==this._actionGen||!this.isConnected))return!1;let a=this._widget.data;if(r&&a!==o&&!!a?.found&&V(a?.write_status??null)&&a?.write_status&&V(a.write_status)){let p=S(ee,this._lang());Y(a.write_status_detail||p[a.write_status],{host:this,kind:"warning"})}else t.successToast&&Y(t.successToast,{host:this,kind:"info"});return!0}catch(a){return n!==this._actionGen||!this.isConnected||(r&&(this._awaitingConfirm=!1,this._awaitingConfirmSince=null),Y(Re(a,void 0,this._lang()),{host:this,kind:"error"})),!1}finally{n===this._actionGen&&(this._busy=!1)}}async _sendAirflow(e,t,r){let n=this._widget.hass;if(!n||this._busy){this._previewSupply=null,this._previewExtract=null;return}let o=b(t,e.max_airflow),l=b(r,e.max_airflow),a=S(D,this._lang()),m=a.toast_airflow_sent.replaceAll("{supply}",String(o)).replaceAll("{extract}",String(l));this._previewSupply=o,this._previewExtract=l;try{await this._runAction(async()=>{if(e.device_id){await k(n,"meltem_ventilation","set_airflow",{supply_airflow:o,extract_airflow:l},{device_id:e.device_id});return}let p=e.entities.supply_level,v=e.entities.extract_level;if(!p&&!v)throw new Error(a.error_no_target_entity);let d=l!==o;d&&e.airflow_linked&&e.entities.link_airflow&&await k(n,"switch","turn_off",{entity_id:e.entities.link_airflow}),p&&await k(n,"fan","set_percentage",{entity_id:p,percentage:ne(o,e.max_airflow)}),v&&(!e.airflow_linked||d)&&await k(n,"fan","set_percentage",{entity_id:v,percentage:ne(l,e.max_airflow)})},{successToast:m})}finally{this._previewSupply=null,this._previewExtract=null}}async _onTogglePower(e){if(z(e)){let r=b(this._lastNonZero,e.max_airflow);await this._sendAirflow(e,r,r);return}(P(e).known||T(e.operation_mode)||e.intensive_active)&&await this._sendAirflow(e,0,0)}async _onSetSplitMode(e,t,r){if(this._busy||t===r)return;let n=this._splitOverride;this._splitOverride=t;let o=this._widget.hass,l=e.entities.link_airflow;if(!o||!l)return;let a=!t;if(e.airflow_linked===a)return;await this._runAction(async()=>{await k(o,"switch",a?"turn_on":"turn_off",{entity_id:l})},{expectConfirm:!1})||(this._splitOverride=n)}async _onSelectPreset(e,t){let r=this._widget.hass;if(!r||this._busy)return;let n=z(e),o=T(e.operation_mode);if(e.preset_mode===t&&!n&&!e.intensive_active&&!o)return;let l=e.entities.preset_mode;if(!l)return;let a=S(D,this._lang());await this._runAction(async()=>{await k(r,"select","select_option",{entity_id:l,option:t})},{successToast:a.toast_preset_sent})}async _onToggleIntensive(e){let t=this._widget.hass,r=e.entities.intensive;if(!t||!r)return;let n=!e.intensive_active,o=S(D,this._lang());await this._runAction(async()=>{await k(t,"switch",n?"turn_on":"turn_off",{entity_id:r})},{successToast:n?o.toast_intensive_on:o.toast_intensive_off})}async _onSelectSensorMode(e,t){let r=this._widget.hass,n=e.entities.operation_mode;if(!r||!n)return;let o=e.operation_mode===t?"inactive":t,l=S(D,this._lang());await this._runAction(async()=>{await k(r,"select","select_option",{entity_id:n,option:o})},{successToast:l.toast_mode_sent})}_renderSplitReadout(e,t){let{headline:r,splitAriaLabel:n}=e,o=t==="tile"?"mv-tile-flow is-split":"mv-split-readout",l=t==="tile"?"mv-tile-split-num":"mv-supply-val",a=t==="tile"?"mv-tile-split-num":"mv-extract-val",m=t==="tile"?"mv-tile-split-sep":"mv-hero-sep",p=t==="tile"?"mv-tile-unit":"mv-hero-unit";return c`
      <span class=${o}>
        ${n?c`<span class="mv-sr-only">${n}</span>`:u}
        <span class=${l} aria-hidden="true">
          <span>${r.supplyValue??"\u2014"}</span>
          <span class="mv-supply-arrow">↑</span>
        </span>
        <span class=${m} aria-hidden="true">/</span>
        <span class=${a} aria-hidden="true">
          <span>${r.extractValue??"\u2014"}</span>
          <span class="mv-extract-arrow">↓</span>
        </span>
        ${r.secondary?c`<span class=${p} aria-hidden="true">${r.secondary}</span>`:u}
      </span>
    `}_renderPowerButton(e,t=""){let r=`mv-icon-btn mv-power-btn ${t} ${e.isRunning?"is-on":""}`.trim();return c`
      <button
        type="button"
        class=${r}
        aria-label=${e.powerAriaLabel}
        ?disabled=${e.controlsDisabled||!e.canTogglePower}
        @click=${()=>{this._onTogglePower(e.data)}}
      >
        <ha-icon icon="mdi:power" aria-hidden="true"></ha-icon>
      </button>
    `}_renderInlineWriteChip(e,t){let r=e.inlineWriteBadge;if(!r)return u;let n=t==="tile"?"mv-chip is-compact mv-tile-mode-chip is-write":"mv-chip is-compact mv-hero-write-chip",o=t==="tile"?"mv-tile-mode-label":"mv-hero-write-label",l=e.data.write_status==="pending"?" mv-pending-pulse":"";return c`
      <span class="${n}${X(r.tone)}${l}">
        <ha-icon icon=${r.icon} aria-hidden="true"></ha-icon>
        <span class=${o}>${r.label}</span>
      </span>
    `}_renderCoupledSlider(e,t){let{data:r,room:n,common:o}=e;return c`
      <mv-airflow-slider
        class=${t.className}
        .value=${U(this._previewSupply??oe(e.target))}
        .measured=${Q(r)}
        .max=${r.max_airflow}
        .tone=${e.sliderTone}
        .disabled=${e.controlsDisabled||!e.canControlAirflow}
        .pending=${e.isPending}
        .autoModulated=${e.isAutoModulated}
        .overrideHint=${e.isSensorControlled?n.manual_override_preview:""}
        .showTicks=${t.showTicks}
        .label=${`${r.name} ${o.balanced}`}
        .unitLabel=${o.m3h_unit}
        @airflow-preview=${l=>{this._previewSupply=l.detail.value,this._previewExtract=l.detail.value}}
        @airflow-cancel=${()=>{this._previewSupply=null,this._previewExtract=null}}
        @airflow-commit=${l=>{if(this._busy){l.preventDefault(),this._previewSupply=null,this._previewExtract=null;return}this._sendAirflow(r,l.detail.value,l.detail.value)}}
      ></mv-airflow-slider>
    `}_renderEntityMetric(e){let t=`${e.baseClass}${X(e.tone)}`,r=c`
      <ha-icon icon=${e.icon} aria-hidden="true"></ha-icon>
      ${e.label?e.srLabel?e.entityId?u:c`<span class="mv-sr-only">${e.label}: </span>`:c`<span class="mv-kpi-chip-label">${e.label}</span>`:u}
      ${e.value?c`<span class="mv-kpi-chip-val">${e.value}</span>`:u}
    `;if(e.entityId){let n=e.entityId;return c`
        <button
          type="button"
          class=${t}
          aria-label=${e.ariaLabel??u}
          title=${e.title??u}
          @click=${()=>H(this,n)}
        >
          ${r}
        </button>
      `}return c`<span class=${t} title=${e.title??u}>${r}</span>`}_renderHeader(e){let{data:t,common:r,modeBadge:n,headerIcon:o,showProfileBadge:l,navPath:a}=e;return c`
      <div class="mv-card-header">
        <div class="mv-room-header-main">
          ${a?c`
                  <button
                    type="button"
                    class="mv-card-title mv-room-title-btn"
                    @click=${()=>F(a)}
                  >
                    <ha-icon icon=${o} aria-hidden="true"></ha-icon>
                    <span class="mv-room-name">${t.name}</span>
                  </button>
                `:c`
                  <span class="mv-card-title">
                    <ha-icon icon=${o} aria-hidden="true"></ha-icon>
                    <span class="mv-room-name">${t.name}</span>
                  </span>
                `}
          ${l?c`<span class="mv-chip is-compact mv-room-profile">${t.profile_label}</span>`:u}
        </div>
        <div class="mv-room-header-end">
          ${B(this,{icon:n.icon,label:n.label,tone:n.tone})}
          ${a?c`
                  <button
                    type="button"
                    class="mv-icon-btn mv-nav-btn"
                    aria-label=${`${t.name}: ${r.open_details}`}
                    @click=${()=>F(a)}
                  >
                    <ha-icon icon="mdi:chevron-right" aria-hidden="true"></ha-icon>
                  </button>
                `:u}
        </div>
      </div>
    `}_renderHero(e){let{data:t,room:r,common:n,headline:o,target:l,inlineWriteBadge:a,actualMismatch:m,splitMode:p,isPreviewing:v,canControlAirflow:d,controlsDisabled:f,compact:g}=e,h=oe(l),$=!a&&!p&&!v&&!f&&d&&l.known&&l.supply!==l.extract,w=!a&&!$&&o.mode==="split"&&!!o.balanceDelta,y=t.entities.airflow_balance,_=o.balanceDelta?n.balance_delta.replaceAll("{delta}",o.balanceDelta):"";return c`
      <div class="mv-hero-row">
        <div class="mv-hero-readout ${o.mode==="split"?"is-split":""}">
          ${o.mode==="split"?this._renderSplitReadout(e,"hero"):c`
                  <span class="mv-hero-primary">
                    <span
                      class="mv-hero-value ${o.mode==="unavailable"||o.mode==="unknown"?"is-muted":""} ${o.mode==="pending_balanced"?"mv-pending-pulse":""}"
                    >
                      ${o.mode==="unknown"?c`
                              <span aria-hidden="true">${o.primary}</span>
                              <span class="mv-sr-only">${n.unknown}</span>
                            `:o.primary}
                    </span>
                    ${o.secondary?c`<span class="mv-hero-unit">${o.secondary}</span>`:u}
                  </span>
                `}
          ${this._renderInlineWriteChip(e,"hero")}
          ${$?B(this,{icon:"mdi:scale-balance",label:r.balance_apply.replaceAll("{value}",String(h)),tone:"info",compact:!0,extraClass:"mv-balance-apply-btn",ariaLabel:r.balance_apply_aria.replaceAll("{value}",String(h)),onClick:()=>{this._sendAirflow(t,h,h)}}):u}
          ${w&&o.balanceDelta?B(this,{icon:"mdi:scale-balance",label:g&&!y?c`
                          <span aria-hidden="true">${o.balanceDelta}</span>
                          <span class="mv-sr-only">${_}</span>
                        `:g?o.balanceDelta:_,compact:!0,extraClass:"mv-balance-chip",entityId:y,ariaLabel:y?_:void 0}):u}
          ${m?c`
                  <span class="mv-hero-actual">
                    · ${r.measured_actual.replaceAll("{value}",m)}
                  </span>
                `:u}
        </div>

        <div class="mv-hero-actions">
          ${g?u:c`<mv-tooltip .text=${r.link_tooltip} .label=${r.link_mode_group}></mv-tooltip>`}
          <div class="mv-segmented mv-link-toggle" role="group" aria-label=${r.link_mode_group}>
            <button
              type="button"
              class="mv-seg-btn mv-link-seg-btn ${p?"":"is-active"}"
              aria-pressed=${p?"false":"true"}
              aria-label=${r.link_coupled_aria}
              title=${r.link_coupled}
              ?disabled=${f}
              @click=${()=>{this._onSetSplitMode(t,!1,p)}}
            >
              <ha-icon icon="mdi:link-variant" aria-hidden="true"></ha-icon>
            </button>
            <button
              type="button"
              class="mv-seg-btn mv-link-seg-btn ${p?"is-active":""}"
              aria-pressed=${p?"true":"false"}
              aria-label=${r.link_split_aria}
              title=${r.link_split}
              ?disabled=${f}
              @click=${()=>{this._onSetSplitMode(t,!0,p)}}
            >
              <ha-icon icon="mdi:link-variant-off" aria-hidden="true"></ha-icon>
            </button>
          </div>

          ${this._renderPowerButton(e)}
        </div>
      </div>
    `}_renderStatusStrip(e){let{data:t,room:r,writeBadge:n,compact:o,isAutoModulated:l,isPreviewingOverride:a}=e,m=n&&!ae(t.write_status)?n:null,p=!o&&l;return!m&&!p?u:c`
      <div class="mv-status-strip">
        ${m?c`
                ${B(this,{icon:m.icon,label:m.label,tone:m.tone})}
                ${m.detail?c`<mv-tooltip .text=${m.detail} .label=${m.label}></mv-tooltip>`:u}
              `:u}
        ${p?B(this,{icon:a?"mdi:hand-back-right-outline":"mdi:fan-auto",label:a?r.manual_override_preview:r.source_measured,tone:"info"}):u}
      </div>
    `}_renderSliders(e){let{data:t,room:r,common:n,target:o,splitMode:l,controlsDisabled:a,canControlAirflow:m,isPending:p,isAutoModulated:v,isSensorControlled:d}=e,f=a||!m,g=d?r.manual_override_preview:"";return c`
      <div class="mv-slider-group ${l?"is-split":""}">
        ${l?c`
                <div class="mv-split-slider-row">
                  <span class="mv-split-slider-label is-supply">
                    <ha-icon icon="mdi:arrow-right-circle-outline" aria-hidden="true"></ha-icon>
                    <span>${n.supply}</span>
                  </span>
                  <mv-airflow-slider
                    class="mv-split-slider"
                    .value=${U(this._previewSupply??o.supply??0)}
                    .measured=${t.supply_measured}
                    .max=${t.max_airflow}
                    .tone=${"supply"}
                    .disabled=${f||o.extract===null}
                    .pending=${p}
                    .autoModulated=${v}
                    .overrideHint=${g}
                    .showTicks=${!1}
                    .label=${`${t.name} ${n.supply}`}
                    .unitLabel=${n.m3h_unit}
                    @airflow-preview=${h=>{this._previewSupply=h.detail.value}}
                    @airflow-cancel=${()=>{this._previewSupply=null}}
                    @airflow-commit=${h=>{if(this._busy||o.extract===null){h.preventDefault(),this._previewSupply=null;return}this._sendAirflow(t,h.detail.value,o.extract)}}
                  ></mv-airflow-slider>
                  <span class="mv-split-slider-val" aria-hidden="true">
                    ${this._previewSupply??o.supply??"\u2014"}
                  </span>
                </div>
                <div class="mv-split-slider-row">
                  <span class="mv-split-slider-label is-extract">
                    <ha-icon icon="mdi:arrow-left-circle-outline" aria-hidden="true"></ha-icon>
                    <span>${n.extract}</span>
                  </span>
                  <mv-airflow-slider
                    class="mv-split-slider"
                    .value=${U(this._previewExtract??o.extract??0)}
                    .measured=${t.extract_measured}
                    .max=${t.max_airflow}
                    .tone=${"extract"}
                    .disabled=${f||o.supply===null}
                    .pending=${p}
                    .autoModulated=${v}
                    .overrideHint=${g}
                    .showTicks=${!0}
                    .label=${`${t.name} ${n.extract}`}
                    .unitLabel=${n.m3h_unit}
                    @airflow-preview=${h=>{this._previewExtract=h.detail.value}}
                    @airflow-cancel=${()=>{this._previewExtract=null}}
                    @airflow-commit=${h=>{if(this._busy||o.supply===null){h.preventDefault(),this._previewExtract=null;return}this._sendAirflow(t,o.supply,h.detail.value)}}
                  ></mv-airflow-slider>
                  <span class="mv-split-slider-val" aria-hidden="true">
                    ${this._previewExtract??o.extract??"\u2014"}
                  </span>
                </div>
              `:this._renderCoupledSlider(e,{className:"mv-coupled-slider",showTicks:!0})}
      </div>
    `}_renderSensorControl(e){let{data:t,room:r,common:n,controlsDisabled:o,compact:l}=e;if(t.sensor_control_options.length===0)return u;let m=T(t.operation_mode)?`${r.sensor_tooltip} ${r.sensor_manual_hint}`:r.sensor_tooltip,p=c`
      <span class="mv-control-label">
        <span>${l?r.sensor_auto_short:n.sensor_control}</span>
        ${l?u:c`<mv-tooltip .text=${m} .label=${n.sensor_control}></mv-tooltip>`}
      </span>
    `;if(t.sensor_control_options.length===1){let v=t.sensor_control_options[0],d=t.operation_mode===v;return c`
        <div class="mv-sensor-row">
          ${p}
          <button
            type="button"
            class="mv-btn-secondary mv-sensor-toggle ${d?"is-active":""}"
            aria-pressed=${d?"true":"false"}
            title=${d?r.sensor_manual_hint:r.sensor_tooltip}
            ?disabled=${o||!t.entities.operation_mode}
            @click=${()=>{this._onSelectSensorMode(t,v)}}
          >
            <ha-icon icon=${ce(v)} aria-hidden="true"></ha-icon>
            <span>${se(v,n)}</span>
          </button>
        </div>
      `}return c`
      <div class="mv-sensor-row">
        ${p}
        <div
          class="mv-segmented mv-sensor-segmented"
          role="group"
          aria-label=${n.sensor_control}
        >
          ${t.sensor_control_options.map(v=>{let d=t.operation_mode===v;return c`
              <button
                type="button"
                class="mv-seg-btn ${d?"is-active":""}"
                aria-pressed=${d?"true":"false"}
                title=${d?r.sensor_manual_hint:u}
                ?disabled=${o||!t.entities.operation_mode}
                @click=${()=>{this._onSelectSensorMode(t,v)}}
              >
                <ha-icon icon=${ce(v)} aria-hidden="true"></ha-icon>
                <span>${se(v,n)}</span>
              </button>
            `})}
        </div>
      </div>
    `}_renderToolbar(e){let{data:t,room:r,common:n,isStopped:o,isSensorControlled:l,controlsDisabled:a}=e;return c`
      <div class="mv-room-toolbar">
        <div class="mv-controls-row">
          ${t.preset_options.length>0?c`
                  <div
                    class="mv-segmented mv-preset-segmented"
                    role="group"
                    aria-label=${n.quick_mode}
                  >
                    ${t.preset_options.map(m=>{let p=t.preset_mode===m&&!o&&!l&&!t.intensive_active;return c`
                        <button
                          type="button"
                          class="mv-seg-btn ${p?"is-active":""}"
                          aria-pressed=${p?"true":"false"}
                          ?disabled=${a||!t.entities.preset_mode}
                          @click=${()=>{this._onSelectPreset(t,m)}}
                        >
                          <ha-icon icon=${Ze(m)} aria-hidden="true"></ha-icon>
                          <span>${je(m,n)}</span>
                        </button>
                      `})}
                  </div>
                `:u}

          ${t.supports_intensive?c`
                  <button
                    type="button"
                    class="mv-btn-secondary mv-intensive-btn ${t.intensive_active?"is-active":""}"
                    aria-pressed=${t.intensive_active?"true":"false"}
                    title=${r.intensive_tooltip}
                    ?disabled=${a||!t.entities.intensive}
                    @click=${()=>{this._onToggleIntensive(t)}}
                  >
                    <ha-icon icon="mdi:fan-plus" aria-hidden="true"></ha-icon>
                    <span>${n.intensive}</span>
                  </button>
                `:u}
        </div>

        ${this._renderSensorControl(e)}
      </div>
    `}_renderAlerts(e){return c`
      <div
        class="mv-alert-stack ${e.length===0?"is-empty":""}"
        role="status"
        aria-live="polite"
      >
        ${e.map(t=>{let r=t.entity_id;return Le({severity:t.severity,title:t.title,detail:t.detail,extraClass:r?"mv-alert-btn":void 0,onClick:r?()=>H(this,r):void 0})})}
      </div>
    `}_renderMetricItem(e,t,r,n,o="neutral"){return this._renderEntityMetric({baseClass:"mv-metric-item mv-kpi-chip",icon:e,label:t,value:r,entityId:n,tone:o})}_renderKpiChip(e,t,r,n,o="neutral"){return this._renderEntityMetric({baseClass:"mv-chip mv-kpi-chip",icon:e,label:t,value:r,entityId:n,tone:o})}_renderKpisAndFooter(e){let{data:t,room:r,common:n,kpiMode:o,lang:l,compact:a}=e,m=o==="all"||o==="overview",p=o==="all",v=o==="all"||o==="overview"||o==="air_quality",d=[],f=[];m&&t.extract_air_temperature!==null&&d.push(this._renderMetricItem("mdi:home-thermometer-outline",n.room,O(t.extract_air_temperature,1,l,W(this._widget.hass,t.entities.extract_air_temperature)),t.entities.extract_air_temperature)),p&&t.supply_air_temperature!==null&&d.push(this._renderMetricItem("mdi:thermometer-lines",n.supply,O(t.supply_air_temperature,1,l,W(this._widget.hass,t.entities.supply_air_temperature)),t.entities.supply_air_temperature)),m&&t.supports_humidity&&t.humidity_extract_air!==null&&d.push(this._renderMetricItem("mdi:water-percent",n.humidity,K(t.humidity_extract_air,0,l),t.entities.humidity_extract_air)),v&&t.supports_co2&&t.co2_extract_air!==null&&d.push(this._renderMetricItem("mdi:molecule-co2",n.co2,`${t.co2_extract_air}\xA0ppm`,t.entities.co2_extract_air,q(t.co2_extract_air)));let g=t.voc_supply_air!==null,h=g?t.voc_supply_air:t.voc_extract_air,$=g?t.entities.voc_supply_air:t.entities.voc_extract_air;if(v&&t.supports_voc&&h!==null&&d.push(this._renderMetricItem("mdi:air-purifier",n.voc,`${h}\xA0ppm`,$)),p&&t.heat_recovery_efficiency!==null)d.push(this._renderMetricItem("mdi:swap-horizontal-circle-outline",n.hrv,K(t.heat_recovery_efficiency,0,l),t.entities.heat_recovery_efficiency,t.heat_recovery_efficiency>=75?"ok":"neutral"));else if(p&&!a&&t.heat_recovery_status!==null){let L=Ge(t.heat_recovery_status,r,n);L&&f.push(c`
          <span class="mv-dehum-wrap">
            ${this._renderKpiChip("mdi:swap-horizontal-circle-outline",n.hrv,"\u2014",t.entities.heat_recovery_efficiency,"neutral")}
            <mv-tooltip .text=${L} .label=${n.hrv}></mv-tooltip>
          </span>
        `)}if(p&&t.supports_humidity&&t.dehumidification_possible===!0){let L=Ue(t,l,r.dehumidify_tooltip),j=a?this._renderMetricItem("mdi:water-minus-outline","",n.dehumidify_possible,t.entities.dehumidification_possible,"ok"):this._renderKpiChip("mdi:water-minus-outline","",n.dehumidify_possible,t.entities.dehumidification_possible,"ok"),Z=c`
        <span class="mv-dehum-wrap">
          ${j}
          <mv-tooltip .text=${L} .label=${n.dehumidify_possible}></mv-tooltip>
        </span>
      `;a?d.push(Z):f.push(Z)}let w=le(t.days_until_filter_change,t.filter_change_due),y=t.days_until_filter_change!==null||t.filter_change_due===!0,_=t.filter_change_due?r.filter_due:n.filter_days.replaceAll("{days}",String(t.days_until_filter_change??0)),C=t.entities.days_until_filter_change??t.entities.filter_change_due;a&&y&&w!=="neutral"&&d.push(this._renderMetricItem("mdi:air-filter","",_,C,w));let x=p&&t.outdoor_air_temperature!==null,A=!a&&!x&&y&&(d.length>0||f.length>0);A&&f.push(this._renderKpiChip("mdi:air-filter","",_,C,w));let M=d.length||f.length?c`
            <div class="mv-kpi-row ${A?"is-inline-footer":""}">
              ${d.length?c`<div class="mv-metrics-grid">${d}</div>`:u}
              ${f.length?c`<div class="mv-callouts-row">${f}</div>`:u}
            </div>
          `:u,I=!a&&!A&&(y||x)?c`
          <div class="mv-card-footer">
            ${y?this._renderKpiChip("mdi:air-filter","",_,C,w):c`<span></span>`}
            ${x&&t.outdoor_air_temperature!==null?this._renderKpiChip("mdi:thermometer",r.kpi_outdoor_temp,O(t.outdoor_air_temperature,1,l,W(this._widget.hass,t.entities.outdoor_air_temperature)),t.entities.outdoor_air_temperature):u}
          </div>
        `:u;return M===u&&I===u?u:c`${M}${I}`}_renderTileLayout(e){let{data:t,room:r,common:n,lang:o,tone:l,headerIcon:a,modeBadge:m,headline:p,writeBadge:v,inlineWriteBadge:d,actualMismatch:f,showHeader:g,navPath:h,kpiMode:$,err:w,writeAnnouncement:y}=e,_=Ye(t,r,n,v),C=qe(t,n,$,o,W(this._widget.hass,t.entities.extract_air_temperature)),x=t.entities.supply_level??t.entities.extract_level??t.entities.operation_mode??t.entities.connectivity,A=!!(h||x),M=()=>{h?F(h):x&&H(this,x)},G=d===null&&t.available,I=c`
      <span class="mv-tile-sub">
        ${p.mode==="split"?this._renderSplitReadout(e,"tile"):c`
                <span
                  class="mv-tile-flow ${p.mode==="unavailable"||p.mode==="unknown"?"is-muted":""} ${p.mode==="pending_balanced"?"mv-pending-pulse":""}"
                >
                  <span>${p.primary}</span>
                  ${p.secondary?c`<span class="mv-tile-unit">${p.secondary}</span>`:u}
                </span>
              `}
        ${d?this._renderInlineWriteChip(e,"tile"):G?c`
                  <span
                    class="mv-chip is-compact mv-tile-mode-chip${X(m.tone)}"
                  >
                    <ha-icon icon=${m.icon} aria-hidden="true"></ha-icon>
                    <span class="mv-tile-mode-label">${m.label}</span>
                  </span>
                `:u}
        ${f?c`
                <span class="mv-tile-actual">
                  · ${r.measured_actual.replaceAll("{value}",f)}
                </span>
              `:u}
      </span>
    `,L=c`
      ${g?c`
              <span class="mv-tile-icon" aria-hidden="true">
                <ha-icon icon=${a}></ha-icon>
              </span>
              <span class="mv-tile-info">
                <span class="mv-tile-name">${t.name}</span>
                ${I}
              </span>
            `:c`<span class="mv-tile-info">${I}</span>`}
    `,j=_?_.count>1?`${_.count}: ${_.label}`:_.label:"",Z=!!(_&&(_.entityId||h)),Je=()=>{_&&(_.entityId?H(this,_.entityId):h&&F(h))},pe=_?c`
          <ha-icon icon=${_.icon} aria-hidden="true"></ha-icon>
          ${_.count>1?c`<span class="mv-tile-alert-count">${_.count}</span>`:u}
        `:u;return c`
      <ha-card class="mv-room-card is-tile tone-${l}">
        <div class="mv-stack">
          ${re(w,n.retry,this._widget.retry)}
          <span class="mv-sr-only" role="status" aria-live="polite">${y}</span>

          <div class="mv-tile-row">
            ${g&&A?c`
                    <button
                      type="button"
                      class="mv-tile-main mv-tile-main-btn"
                      title=${h?n.open_details:u}
                      @click=${M}
                    >
                      ${L}
                    </button>
                  `:c`<div class="mv-tile-main">${L}</div>`}

            <div class="mv-tile-actions">
              ${_?Z?c`
                        <button
                          type="button"
                          class="mv-tile-alert is-${_.severity}"
                          aria-label=${j}
                          title=${_.label}
                          @click=${Je}
                        >
                          ${pe}
                        </button>
                      `:c`
                        <span
                          class="mv-tile-alert is-${_.severity}"
                          role="img"
                          aria-label=${j}
                          title=${_.label}
                        >
                          ${pe}
                        </span>
                      `:u}

              ${this._renderPowerButton(e,"mv-tile-power")}
            </div>
          </div>

          ${this._renderCoupledSlider(e,{className:"mv-tile-slider",showTicks:!1})}

          ${C.length>0?c`
                  <div class="mv-tile-kpis">
                    ${C.map(R=>{let me=`${R.label}: ${R.value}`;return this._renderEntityMetric({baseClass:"mv-metric-item mv-kpi-chip mv-tile-kpi-item",icon:R.icon,label:R.label,srLabel:!0,value:R.value,entityId:R.entityId,tone:R.tone,title:me,ariaLabel:R.entityId?me:void 0})})}
                  </div>
                `:u}
        </div>
      </ha-card>
    `}_buildRenderView(e,t,r,n,o){let l=N(this._config),a=l==="tile",m=l==="compact",p=a?!1:De(e,this._splitOverride),v=P(e),d=Fe(e,{supply:this._previewSupply,extract:this._previewExtract},p,r),f=Ne(e.write_status,e.write_status_detail,this._showConfirmed,r),g=f&&ae(e.write_status)?f:null,h=T(e.operation_mode),$=z(e),w=!$&&d.mode!=="unknown",y=b(this._lastNonZero,e.max_airflow),_=w?t.power_off:t.power_on_restore.replaceAll("{value}",String(y)),C=d.mode==="split"?`${r.supply} ${d.supplyValue??"\u2014"} ${r.m3h_unit}, ${r.extract} ${d.extractValue??"\u2014"} ${r.m3h_unit}`:void 0,x=this._previewSupply!==null||this._previewExtract!==null,A=g?null:He(e,v,p,d.mode,x),M=!!(e.device_id||e.entities.supply_level||e.entities.extract_level),G=M&&($||v.known||h||!!e.intensive_active),I=f?f.detail?`${f.label}: ${f.detail}`:f.label:"";return{data:e,room:t,common:r,lang:n,layout:l,compact:m,tone:ze(e),headerIcon:Ke(e),modeBadge:We(e,t,r),splitMode:p,target:v,headline:d,writeBadge:f,inlineWriteBadge:g,actualMismatch:A,isSensorControlled:h,isStopped:$,isRunning:w,powerAriaLabel:_,splitAriaLabel:C,controlsDisabled:!e.available||this._busy,canControlAirflow:M,canTogglePower:G,isPending:e.level_source==="pending"||this._busy,sliderTone:e.intensive_active?"intensive":"balanced",showHeader:this._config.show_header!==!1,showProfileBadge:!m&&this._config.show_profile_badge!==!1,navPath:this._config.navigation_path?.trim(),kpiMode:Oe(this._config),isPreviewing:x,isAutoModulated:h&&e.level_source==="measured",isPreviewingOverride:h&&x,err:o,writeAnnouncement:I}}render(){let e=this._lang(),t=S(ee,e),r=S(D,e),n=this._widget.error,o=this._widget.data,l=Ie({loading:!o,hasData:!!o,error:n,errorFirst:!0,lang:e,skeletonHeights:N(this._config)==="tile"?[24,30]:[20,40,28],onRetry:this._widget.retry,emptyMessage:o&&!o.found?t.unit_not_found:null,emptyIcon:"mdi:air-filter"});if(l||!o)return l;let a=this._buildRenderView(o,r,t,e,n);return a.layout==="tile"?this._renderTileLayout(a):c`
      <ha-card class="mv-room-card tone-${a.tone} ${a.compact?"is-compact":""}">
        ${a.showHeader?this._renderHeader(a):u}

        <div class="mv-stack">
          ${re(n,t.retry,this._widget.retry)}
          <span class="mv-sr-only" role="status" aria-live="polite">${a.writeAnnouncement}</span>
          ${this._renderAlerts(o.alerts)}
          ${this._renderHero(a)}
          ${this._renderStatusStrip(a)}
          ${this._renderSliders(a)}
          ${this._renderToolbar(a)}
          ${this._renderKpisAndFooter(a)}
        </div>
      </ha-card>
    `}};export{Qe as MeltemRoomCard};
