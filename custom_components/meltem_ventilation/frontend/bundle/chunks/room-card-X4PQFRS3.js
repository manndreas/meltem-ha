// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import"./chunk-LRTHX2DH.js";import{a as Q}from"./chunk-ESLPT3NU.js";import{a as j}from"./chunk-L5HFVXKF.js";import"./chunk-LX7FP3Q6.js";import{C as oe,E as O,F as M,H as Z,I as E,J as Oe,K as ae,L as Me,M as Pe,a as ye,b as s,e as m,g as xe,h as $e,i as ke,l as Te,m as Se,n as Re,o as Ce,q as Ae,s as Le,t as Ee,u as Ie,v as re}from"./chunk-WXXE6WWC.js";import"./chunk-LABZDZA5.js";import{c as ne,g as N,h as ge,i as B,j as V,m as be,n as we,p as G}from"./chunk-NDTPOFRI.js";var D={en:{power_on_restore:"Turn ventilation on ({value} m\xB3/h)",power_off:"Turn ventilation off",link_mode_group:"Airflow slider mode",link_coupled:"Coupled",link_split:"Split",link_coupled_aria:"Coupled \u2014 single balanced airflow slider",link_split_aria:"Split \u2014 separate supply and extract sliders",link_tooltip:"Switch between one balanced airflow slider and separate supply/extract sliders. Syncs with the Link supply and extract air switch.",intensive_tooltip:"Temporarily overrides the base operating mode with maximum intensive airflow until the unit timer ends.",sensor_auto_short:"Sensor",sensor_manual_hint:"Click again to return to manual",sensor_tooltip:"In sensor control mode, the unit regulates airflow automatically based on measured indoor air quality.",source_measured:"Measured (unit-controlled)",manual_override_preview:"\u2192 Manual",measured_actual:"Actual {value}",balance_apply:"Balance ({value})",balance_apply_aria:"Balance supply and extract to {value} m\xB3/h",kpi_outdoor_temp:"Outdoor",dehumidify_tooltip:"Supply air ({supply} g/m\xB3) is drier than room air ({extract} g/m\xB3) \u2014 ventilating lowers indoor moisture.",hrv_fans_stopped:"Heat recovery efficiency is unavailable while supply or extract fan is stopped.",hrv_missing:"Waiting for temperature and airflow readings.",filter_due:"Filter change due",toast_airflow_sent:"Airflow target sent ({supply}/{extract} m\xB3/h)",toast_mode_sent:"Operating mode sent",toast_preset_sent:"Quick mode sent",toast_intensive_on:"Intensive start sent",toast_intensive_off:"Intensive stop sent",error_no_target_entity:"No target ventilation entity available."},de:{power_on_restore:"L\xFCftung einschalten ({value}\xA0m\xB3/h)",power_off:"L\xFCftung ausschalten",link_mode_group:"Volumenstrom-Regler",link_coupled:"Gekoppelt",link_split:"Getrennt",link_coupled_aria:"Gekoppelt \u2013 gemeinsamer Volumenstrom-Regler",link_split_aria:"Getrennt \u2013 separate Zu- und Abluft-Regler",link_tooltip:"Wechselt zwischen einem gemeinsamen Volumenstrom-Regler und getrennten Zu-/Abluft-Reglern. Synchron mit dem Schalter \u201EZu- und Abluft koppeln\u201C.",intensive_tooltip:"\xDCbersteuert den Grundbetrieb vor\xFCbergehend mit maximaler Intensivl\xFCftung bis zum Ablauf der eingestellten Laufzeit.",sensor_auto_short:"Sensor",sensor_manual_hint:"Erneut klicken f\xFCr manuellen Betrieb",sensor_tooltip:"In der Sensorregelung regelt das Ger\xE4t den Luftstrom automatisch anhand der gemessenen Raumluftqualit\xE4t.",source_measured:"Gemessen (Ger\xE4teautomatik)",manual_override_preview:"\u2192 Manuell",measured_actual:"Ist {value}",balance_apply:"Ausgleichen ({value})",balance_apply_aria:"Zu- und Abluft auf {value}\xA0m\xB3/h ausgleichen",kpi_outdoor_temp:"Au\xDFen",dehumidify_tooltip:"Zuluft ({supply}\xA0g/m\xB3) ist trockener als Raumluft ({extract}\xA0g/m\xB3) \u2013 L\xFCften senkt die Raumfeuchte.",hrv_fans_stopped:"WRG-Wirkungsgrad ist nicht verf\xFCgbar, solange Zu- oder Abluftl\xFCfter steht.",hrv_missing:"Warte auf Temperatur- und Luftstromwerte.",filter_due:"Filterwechsel f\xE4llig",toast_airflow_sent:"Luftstrom-Ziel gesendet ({supply}/{extract}\xA0m\xB3/h)",toast_mode_sent:"Betriebsart gesendet",toast_preset_sent:"Schnellmodus gesendet",toast_intensive_on:"Intensiv-Start gesendet",toast_intensive_off:"Intensiv-Stopp gesendet",error_no_target_entity:"Keine Ziel-L\xFCftungsentit\xE4t verf\xFCgbar."}};var P=40,ze="meltem_room_last_airflow:";function U(t){return t.layout==="tile"||t.layout==="compact"?t.layout:"full"}function Ve(t){return t.kpi_mode==="all"||t.kpi_mode==="overview"||t.kpi_mode==="air_quality"||t.kpi_mode==="none"?t.kpi_mode:t.show_kpis===!1?"none":"all"}function De(t,l){if(!t||typeof localStorage>"u")return k(P,l);try{let e=localStorage.getItem(`${ze}${t}`);if(e===null)return k(P,l);let i=Number(e);return!Number.isFinite(i)||i<=0?k(P,l):k(i,l)}catch{return k(P,l)}}function Fe(t,l,e){if(!t||typeof localStorage>"u")return;let i=k(l,e);if(!(i<=0))try{localStorage.setItem(`${ze}${t}`,String(i))}catch{}}function k(t,l){let e=Number.isFinite(l)&&l>0?Math.round(l):100;return Number.isFinite(t)?Math.min(e,Math.max(0,Math.round(t))):0}function se(t,l){let e=Number.isFinite(l)&&l>0?Math.round(l):100,i=k(t,e);return i<=0?0:i>=e?100:Math.min(100,Math.max(1,Math.floor(i*100/e)))}function K(t){return t==="humidity_control"||t==="co2_control"||t==="automatic"}function He(t,l){return l!==null?l:t.airflow_linked?!1:t.supply_level!==null&&t.extract_level!==null&&t.supply_level!==t.extract_level}function z(t){let l=t.supply_level??t.supply_measured,e=t.extract_level??t.extract_measured,i=l!==null?k(l,t.max_airflow):null,n=e!==null?k(e,t.max_airflow):null;return{supply:i,extract:n,known:i!==null&&n!==null}}function Y(t){return t.supply_measured!==null&&t.extract_measured!==null?Math.round((t.supply_measured+t.extract_measured)/2):t.supply_measured??t.extract_measured}function J(t){return t.supply!==null&&t.extract!==null?Math.round((t.supply+t.extract)/2):t.supply??t.extract??0}function F(t){if(t.operation_mode==="off")return!0;if(K(t.operation_mode)||t.intensive_active)return!1;let{supply:l,extract:e,known:i}=z(t);return i?l===0&&e===0:!1}function We(t){return!t.available||t.alerts.some(l=>l.severity==="error")?"red":t.frost_protection_active?"blue":t.intensive_active||t.alerts.some(l=>l.severity==="warning")?"amber":F(t)?"grey":"green"}function Ne(t){return!t.available||t.alerts.some(l=>l.severity==="error")?"mdi:fan-alert":t.frost_protection_active?"mdi:snowflake-alert":t.intensive_active?"mdi:fan-plus":K(t.operation_mode)?"mdi:fan-auto":F(t)?"mdi:fan-off":"mdi:fan"}function Be(t,l,e){if(!t.available)return{label:e.unavailable,tone:"error",icon:"mdi:lan-disconnect"};if(t.intensive_active)return{label:e.intensive,tone:"warn",icon:"mdi:fan-plus"};switch(t.operation_mode){case"humidity_control":return{label:e.humidity,tone:"info",icon:"mdi:water-percent"};case"co2_control":return{label:e.co2,tone:"info",icon:"mdi:molecule-co2"};case"automatic":return{label:e.mode_automatic,tone:"info",icon:"mdi:fan-auto"};case"unbalanced":return{label:e.mode_unbalanced,tone:"info",icon:"mdi:swap-horizontal"};case"off":return{label:e.mode_off,tone:"neutral",icon:"mdi:power-off"};default:{let{supply:i,extract:n,known:r}=z(t);return i===null&&n===null?{label:e.unknown,tone:"neutral",icon:"mdi:help-circle-outline"}:r&&i===0&&n===0?{label:e.mode_off,tone:"neutral",icon:"mdi:power-off"}:r&&i!==n?{label:e.mode_unbalanced,tone:"info",icon:"mdi:swap-horizontal"}:{label:e.mode_manual,tone:"ok",icon:"mdi:fan"}}}}function ee(t){return t==="pending"||t==="confirmed"}function le(t,l,e,i,n){if(!t.available||n||i==="pending_balanced"||t.level_source==="measured")return null;if(!(e||l.supply!==l.extract)){let u=Y(t);return u===null||l.supply===null?null:Math.abs(u-l.supply)>=2?String(u):null}let o=t.supply_measured!==null&&l.supply!==null&&Math.abs(t.supply_measured-l.supply)>=2,p=t.extract_measured!==null&&l.extract!==null&&Math.abs(t.extract_measured-l.extract)>=2;if(!o&&!p)return null;let a=t.supply_measured!==null?String(Math.round(t.supply_measured)):"\u2014",c=t.extract_measured!==null?String(Math.round(t.extract_measured)):"\u2014";return`${a}/${c}`}function Ge(t,l,e,i){if(!t.available)return{mode:"unavailable",primary:i.unavailable,secondary:null,supplyText:null,extractText:null,supplyValue:null,extractValue:null,balanceDelta:null};let n=z(t),r=l.supply??n.supply,o=l.extract??n.extract;if(r===null&&o===null)return{mode:"unknown",primary:"\u2014",secondary:i.m3h_unit,supplyText:null,extractText:null,supplyValue:null,extractValue:null,balanceDelta:null};if(e||r!==o){let a=r!==null&&o!==null?r-o:null,c=a===null?null:a===0?i.balanced:ge(a,!0),u=r!==null?String(r):"\u2014",d=o!==null?String(o):"\u2014";return{mode:"split",primary:`${u}/${d}`,secondary:i.m3h_unit,supplyText:`${u} \u2191`,extractText:`${d} \u2193`,supplyValue:r,extractValue:o,balanceDelta:c}}let p=Y(t);return l.supply===null&&t.level_source==="pending"&&p!==null&&p!==r?{mode:"pending_balanced",primary:`${p} \u2192 ${r}`,secondary:i.m3h_unit,supplyText:null,extractText:null,supplyValue:r,extractValue:o,balanceDelta:null}:{mode:"balanced",primary:String(r),secondary:i.m3h_unit,supplyText:null,extractText:null,supplyValue:r,extractValue:o,balanceDelta:null}}function je(t,l,e,i){if(!t||t==="superseded")return null;if(t==="confirmed")return e?{label:i.confirmed,tone:"ok",icon:"mdi:check-circle-outline",detail:null}:null;switch(t){case"pending":return{label:i.pending,tone:"info",icon:"mdi:progress-clock",detail:null};case"mismatch":return{label:i.mismatch,tone:"warn",icon:"mdi:alert-outline",detail:l};case"unconfirmed":return{label:i.unconfirmed,tone:"warn",icon:"mdi:clock-alert-outline",detail:l};case"unverifiable":return{label:i.unverifiable,tone:"info",icon:"mdi:information-outline",detail:l};case"failed":return{label:i.failed,tone:"error",icon:"mdi:alert-circle-outline",detail:l}}}function ce(t){return t===null?"neutral":t>1200?"error":t>=800?"warn":"ok"}function pe(t,l){return l?"error":t!==null&&t<=30?"warn":"neutral"}function Ze(t,l,e){switch(t){case"fans_stopped":return l.hrv_fans_stopped;case"temperature_spread_too_small":return e.hrv_spread_small;case"missing_readings":return l.hrv_missing;default:return null}}function ue(t,l){switch(t){case"humidity_control":return l.humidity;case"co2_control":return l.co2;case"automatic":return l.mode_automatic;default:return t}}function me(t){switch(t){case"humidity_control":return"mdi:water-percent";case"co2_control":return"mdi:molecule-co2";case"automatic":return"mdi:fan-auto";default:return"mdi:tune-variant"}}function Ue(t,l){switch(t){case"low":return l.preset_low;case"medium":return l.preset_medium;case"high":return l.preset_high;default:return t}}function Ye(t){switch(t){case"low":return"mdi:fan-speed-1";case"medium":return"mdi:fan-speed-2";case"high":return"mdi:fan-speed-3";default:return"mdi:fan"}}function qe(t,l,e){let i=t.absolute_humidity_supply_air!==null?ne(t.absolute_humidity_supply_air,1,l):"\u2014",n=t.absolute_humidity_extract_air!==null?ne(t.absolute_humidity_extract_air,1,l):"\u2014";return e.replaceAll("{supply}",i).replaceAll("{extract}",n)}function Ke(t){return t==="error"?0:t==="warn"?1:2}function Xe(t,l,e,i){let n=[];for(let a of t.alerts){let c=a.severity==="error"?"error":a.severity==="warning"?"warn":"info",u=a.severity==="error"?"mdi:alert-circle-outline":a.code==="unit_frost"?"mdi:snowflake-alert":a.code==="unit_filter"?"mdi:air-filter":a.severity==="warning"?"mdi:alert-outline":"mdi:information-outline";n.push({severity:c,icon:u,text:a.title,entityId:a.entity_id})}if(i&&(t.write_status==="failed"||t.write_status==="mismatch"||t.write_status==="unconfirmed")){let a=t.write_status==="failed"?"error":"warn",c=i.detail?`${i.label}: ${i.detail}`:i.label,u=t.entities.supply_level??t.entities.extract_level??null;n.push({severity:a,icon:i.icon,text:c,entityId:u})}if(!t.alerts.some(a=>a.code==="unit_filter")){let a=pe(t.days_until_filter_change,t.filter_change_due);if(a!=="neutral"){let c=t.filter_change_due?l.filter_due:e.filter_days.replaceAll("{days}",String(t.days_until_filter_change??0)),u=t.entities.days_until_filter_change??t.entities.filter_change_due??null;n.push({severity:a==="error"?"error":"warn",icon:"mdi:air-filter",text:c,entityId:u})}}if(n.length===0)return null;let o=n[0];for(let a=1;a<n.length;a++)Ke(n[a].severity)<Ke(o.severity)&&(o=n[a]);let p=o.entityId??n.find(a=>a.entityId!==null)?.entityId??null;return{severity:o.severity,icon:o.icon,label:n.map(a=>a.text).join(" \xB7 "),count:n.length,entityId:p}}function Qe(t,l,e,i,n="\xB0C"){if(e==="none")return[];let r=[],o=e==="all"||e==="overview";o&&t.extract_air_temperature!==null&&r.push({key:"room_temp",icon:"mdi:home-thermometer-outline",label:l.room,value:V(t.extract_air_temperature,1,i,n),entityId:t.entities.extract_air_temperature,tone:"neutral"}),o&&t.supports_humidity&&t.humidity_extract_air!==null&&r.push({key:"humidity",icon:"mdi:water-percent",label:l.humidity,value:N(t.humidity_extract_air,0,i),entityId:t.entities.humidity_extract_air,tone:"neutral"}),t.supports_co2&&t.co2_extract_air!==null&&r.push({key:"co2",icon:"mdi:molecule-co2",label:l.co2,value:`${t.co2_extract_air}\xA0ppm`,entityId:t.entities.co2_extract_air,tone:ce(t.co2_extract_air)});let p=t.voc_supply_air!==null,a=p?t.voc_supply_air:t.voc_extract_air,c=p?t.entities.voc_supply_air:t.entities.voc_extract_air;return r.length<3&&t.supports_voc&&a!==null&&r.push({key:"voc",icon:"mdi:air-purifier",label:l.voc,value:`${a}\xA0ppm`,entityId:c,tone:"neutral"}),r.slice(0,3)}var Je=ye`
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
`;var dt=4e3;function et(t){if(typeof t=="string")return t.trim()||void 0;if(typeof t=="number"&&Number.isFinite(t))return String(t)}function tt(t){return t==="failed"||t==="mismatch"||t==="unconfirmed"}var it=class extends xe{constructor(){super();this._lastNonZero=P;this._lastNonZeroUnitKey=null;this._lastAirflowLinked=null;this._confirmedTimer=null;this._awaitingConfirm=!1;this._awaitingConfirmSince=null;this._actionGen=0;this._config={},this._splitOverride=null,this._previewSupply=null,this._previewExtract=null,this._busy=!1,this._showConfirmed=!1,this._widget=new Ie(this,{subscribeType:"meltem_ventilation/subscribe_room_overview",fallbackType:"meltem_ventilation/room_overview",getParams:()=>this._wsParams(),getWatchKey:()=>this._watchKey(),onData:e=>this._onPayload(e)})}static{this.styles=[ke,Se,Te,Re,Ce,Ae,Le,Je]}static{this.properties={_config:{state:!0},_splitOverride:{state:!0},_previewSupply:{state:!0},_previewExtract:{state:!0},_busy:{state:!0},_showConfirmed:{state:!0}}}static getStubConfig(){return G("meltem-room-card").stubConfig()}static getConfigForm(){return G("meltem-room-card").configForm?.()??{}}setConfig(e){let i=this._config.unit,n=this._config.entity,r=e||{};this._config={...e||{},unit:et(r.unit),entity:et(r.entity),navigation_path:typeof r.navigation_path=="string"&&r.navigation_path.trim()||void 0,language:typeof r.language=="string"&&r.language.trim()||void 0};let o=this._config.unit!==i||this._config.entity!==n;o&&(this._actionGen+=1,this._busy=!1,this._splitOverride=null,this._lastAirflowLinked=null,this._previewSupply=null,this._previewExtract=null,this._lastNonZero=P,this._lastNonZeroUnitKey=null,this._awaitingConfirm=!1,this._awaitingConfirmSince=null,this._clearConfirmedState()),this._widget.resetForConfig(o)}set hass(e){this._widget.setHass(e)}get hass(){return this._widget.hass??void 0}getCardSize(){return be(G("meltem-room-card"),{layout:U(this._config)})}getGridOptions(){return we(G("meltem-room-card"),{layout:U(this._config)})}disconnectedCallback(){super.disconnectedCallback(),this._actionGen+=1,this._busy=!1,this._previewSupply=null,this._previewExtract=null,this._awaitingConfirm=!1,this._awaitingConfirmSince=null,this._clearConfirmedState()}_clearConfirmedState(){this._confirmedTimer!==null&&(clearTimeout(this._confirmedTimer),this._confirmedTimer=null),this._showConfirmed=!1}_wsParams(){let e={language:oe(this._widget.hass,this._config.language)};return this._config.unit&&(e.unit=this._config.unit),this._config.entity&&(e.entity_id=this._config.entity),e}_watchKey(){let e=this._widget.hass?.states,i=this._widget.data;if(!e||!i?.found)return"";let n=new Set;for(let r of Object.values(i.entities??{}))r&&n.add(r);for(let r of i.alerts)r.entity_id&&n.add(r.entity_id);return Array.from(n).sort().map(r=>`${r}:${e[r]?.state??""}:${e[r]?.last_updated??""}`).join("|")}_onPayload(e){if(!e.found)return;this._lastAirflowLinked!==null&&e.airflow_linked!==this._lastAirflowLinked&&(this._splitOverride=null,this._previewSupply=null,this._previewExtract=null),e.available||(this._previewSupply=null,this._previewExtract=null),this._lastAirflowLinked=e.airflow_linked,e.unit_key&&this._lastNonZeroUnitKey!==e.unit_key&&(this._lastNonZeroUnitKey=e.unit_key,this._lastNonZero=De(e.unit_key,e.max_airflow));let{supply:i,extract:n}=z(e),r=Math.max(i??0,n??0);r>0&&!e.intensive_active&&(this._lastNonZero=r,Fe(e.unit_key,r,e.max_airflow)),e.write_status==="confirmed"&&this._awaitingConfirm?(e.write_status_at===null||this._awaitingConfirmSince===null||e.write_status_at!==this._awaitingConfirmSince)&&(this._awaitingConfirm=!1,this._awaitingConfirmSince=null,this._armConfirmedTimer()):tt(e.write_status)&&(this._awaitingConfirm=!1,this._awaitingConfirmSince=null)}_armConfirmedTimer(){this._confirmedTimer!==null&&clearTimeout(this._confirmedTimer),this._showConfirmed=!0,this._confirmedTimer=setTimeout(()=>{this._confirmedTimer=null,this._showConfirmed=!1},dt),$e(this._confirmedTimer)}_lang(){return oe(this._widget.hass,this._config.language,this._widget.data?.language)}async _runAction(e,i={}){if(this._busy||!this._widget.hass)return!1;let n=i.expectConfirm!==!1,r=++this._actionGen,o=this._widget.data,p=o?.write_status_at??null;this._busy=!0,n&&(this._awaitingConfirm=!0,this._awaitingConfirmSince=p);try{if(await e(),r!==this._actionGen||!this.isConnected||!this._widget.isSubscribed&&(await this._widget.refresh(),r!==this._actionGen||!this.isConnected))return!1;let a=this._widget.data;if(n&&a!==o&&!!a?.found&&tt(a?.write_status??null)&&a?.write_status){let u=O(re,this._lang()),d=a.write_status,_=d==="mismatch"||d==="unconfirmed"||d==="failed"?u[d]:u.failed;Q(a.write_status_detail||_,{host:this,kind:"warning"})}else i.successToast&&Q(i.successToast,{host:this,kind:"info"});return!0}catch(a){return r!==this._actionGen||!this.isConnected||(n&&(this._awaitingConfirm=!1,this._awaitingConfirmSince=null),Q(Ee(a,void 0,this._lang()),{host:this,kind:"error"})),!1}finally{r===this._actionGen&&(this._busy=!1)}}async _sendAirflow(e,i,n){let r=this._widget.hass;if(!r||this._busy){this._previewSupply=null,this._previewExtract=null;return}let o=k(i,e.max_airflow),p=k(n,e.max_airflow),a=O(D,this._lang()),c=a.toast_airflow_sent.replaceAll("{supply}",String(o)).replaceAll("{extract}",String(p));this._previewSupply=o,this._previewExtract=p;try{await this._runAction(async()=>{if(e.device_id){await E(r,"meltem_ventilation","set_airflow",{supply_airflow:o,extract_airflow:p},{device_id:e.device_id});return}let u=e.entities.supply_level,d=e.entities.extract_level;if(!u&&!d)throw new Error(a.error_no_target_entity);let _=p!==o;_&&e.airflow_linked&&e.entities.link_airflow&&await E(r,"switch","turn_off",{entity_id:e.entities.link_airflow}),u&&await E(r,"fan","set_percentage",{entity_id:u,percentage:se(o,e.max_airflow)}),d&&(!e.airflow_linked||_)&&await E(r,"fan","set_percentage",{entity_id:d,percentage:se(p,e.max_airflow)})},{successToast:c})}finally{this._previewSupply=null,this._previewExtract=null}}async _onTogglePower(e){if(F(e)){let n=k(this._lastNonZero,e.max_airflow);await this._sendAirflow(e,n,n);return}(z(e).known||K(e.operation_mode)||e.intensive_active)&&await this._sendAirflow(e,0,0)}async _onSetSplitMode(e,i,n){if(this._busy||i===n)return;let r=this._splitOverride;this._splitOverride=i;let o=this._widget.hass,p=e.entities.link_airflow;if(!o||!p)return;let a=!i;if(e.airflow_linked===a)return;await this._runAction(async()=>{await E(o,"switch",a?"turn_on":"turn_off",{entity_id:p})},{expectConfirm:!1})||(this._splitOverride=r)}async _onSelectPreset(e,i){let n=this._widget.hass;if(!n||this._busy)return;let r=F(e),o=K(e.operation_mode);if(e.preset_mode===i&&!r&&!e.intensive_active&&!o)return;let p=e.entities.preset_mode;if(!p)return;let a=O(D,this._lang());await this._runAction(async()=>{await E(n,"select","select_option",{entity_id:p,option:i})},{successToast:a.toast_preset_sent})}async _onToggleIntensive(e){let i=this._widget.hass,n=e.entities.intensive;if(!i||!n)return;let r=!e.intensive_active,o=O(D,this._lang());await this._runAction(async()=>{await E(i,"switch",r?"turn_on":"turn_off",{entity_id:n})},{successToast:r?o.toast_intensive_on:o.toast_intensive_off})}async _onSelectSensorMode(e,i){let n=this._widget.hass,r=e.entities.operation_mode;if(!n||!r)return;let o=e.operation_mode===i?"inactive":i,p=O(D,this._lang());await this._runAction(async()=>{await E(n,"select","select_option",{entity_id:r,option:o})},{successToast:p.toast_mode_sent})}_renderHeader(e,i,n,r,o,p){return s`
      <div class="mv-card-header">
        <div class="mv-room-header-main">
          ${p?s`
                  <button
                    type="button"
                    class="mv-card-title mv-room-title-btn"
                    @click=${()=>Z(p)}
                  >
                    <ha-icon icon=${r} aria-hidden="true"></ha-icon>
                    <span class="mv-room-name">${e.name}</span>
                  </button>
                `:s`
                  <span class="mv-card-title">
                    <ha-icon icon=${r} aria-hidden="true"></ha-icon>
                    <span class="mv-room-name">${e.name}</span>
                  </span>
                `}
          ${o?s`<span class="mv-chip is-compact mv-room-profile">${e.profile_label}</span>`:m}
        </div>
        <div class="mv-room-header-end">
          <span class="mv-chip ${n.tone==="neutral"?"":`is-${n.tone}`}">
            <ha-icon icon=${n.icon} aria-hidden="true"></ha-icon>
            <span>${n.label}</span>
          </span>
          ${p?s`
                  <button
                    type="button"
                    class="mv-icon-btn mv-nav-btn"
                    aria-label=${`${e.name}: ${i.open_details}`}
                    @click=${()=>Z(p)}
                  >
                    <ha-icon icon="mdi:chevron-right" aria-hidden="true"></ha-icon>
                  </button>
                `:m}
        </div>
      </div>
    `}_renderHero(e,i,n,r,o,p,a,c,u,d,_,y,R){let T=!c&&r.mode!=="unknown",v=k(this._lastNonZero,e.max_airflow),C=T?i.power_off:i.power_on_restore.replaceAll("{value}",String(v)),b=r.mode==="split"?`${n.supply} ${r.supplyValue??"\u2014"} ${n.m3h_unit}, ${n.extract} ${r.extractValue??"\u2014"} ${n.m3h_unit}`:void 0,f=p&&ee(e.write_status)?p:null,x=J(o),S=!f&&!a&&!u&&!y&&d&&o.known&&o.supply!==o.extract,w=!f&&!S&&r.mode==="split"&&!!r.balanceDelta,I=f?null:le(e,o,a,r.mode,u),L=e.entities.airflow_balance,$=r.balanceDelta?n.balance_delta.replaceAll("{delta}",r.balanceDelta):"";return s`
      <div class="mv-hero-row">
        <div class="mv-hero-readout ${r.mode==="split"?"is-split":""}">
          ${r.mode==="split"?s`
                  <span class="mv-split-readout">
                    ${b?s`<span class="mv-sr-only">${b}</span>`:m}
                    <span class="mv-supply-val" aria-hidden="true">
                      <span>${r.supplyValue??"\u2014"}</span>
                      <span class="mv-supply-arrow">↑</span>
                    </span>
                    <span class="mv-hero-sep" aria-hidden="true">/</span>
                    <span class="mv-extract-val" aria-hidden="true">
                      <span>${r.extractValue??"\u2014"}</span>
                      <span class="mv-extract-arrow">↓</span>
                    </span>
                    <span class="mv-hero-unit" aria-hidden="true">${r.secondary}</span>
                  </span>
                `:s`
                  <span class="mv-hero-primary">
                    <span
                      class="mv-hero-value ${r.mode==="unavailable"||r.mode==="unknown"?"is-muted":""} ${r.mode==="pending_balanced"?"mv-pending-pulse":""}"
                    >
                      ${r.mode==="unknown"?s`
                              <span aria-hidden="true">${r.primary}</span>
                              <span class="mv-sr-only">${n.unknown}</span>
                            `:r.primary}
                    </span>
                    ${r.secondary?s`<span class="mv-hero-unit">${r.secondary}</span>`:m}
                  </span>
                `}
          ${f?s`
                  <span
                    class="mv-chip is-compact mv-hero-write-chip ${f.tone==="neutral"?"":`is-${f.tone}`} ${e.write_status==="pending"?"mv-pending-pulse":""}"
                  >
                    <ha-icon icon=${f.icon} aria-hidden="true"></ha-icon>
                    <span class="mv-hero-write-label">${f.label}</span>
                  </span>
                `:m}
          ${S?s`
                  <button
                    type="button"
                    class="mv-chip is-compact is-info mv-balance-apply-btn"
                    aria-label=${i.balance_apply_aria.replaceAll("{value}",String(x))}
                    @click=${()=>{this._sendAirflow(e,x,x)}}
                  >
                    <ha-icon icon="mdi:scale-balance" aria-hidden="true"></ha-icon>
                    <span>${i.balance_apply.replaceAll("{value}",String(x))}</span>
                  </button>
                `:m}
          ${w&&r.balanceDelta?L?s`
                    <button
                      type="button"
                      class="mv-chip is-compact mv-balance-chip"
                      aria-label=${$}
                      @click=${()=>M(this,L)}
                    >
                      <ha-icon icon="mdi:scale-balance" aria-hidden="true"></ha-icon>
                      <span>${R?r.balanceDelta:$}</span>
                    </button>
                  `:s`
                    <span class="mv-chip is-compact mv-balance-chip">
                      <ha-icon icon="mdi:scale-balance" aria-hidden="true"></ha-icon>
                      ${R?s`
                              <span aria-hidden="true">${r.balanceDelta}</span>
                              <span class="mv-sr-only">${$}</span>
                            `:s`<span>${$}</span>`}
                    </span>
                  `:m}
          ${I?s`
                  <span class="mv-hero-actual">
                    · ${i.measured_actual.replaceAll("{value}",I)}
                  </span>
                `:m}
        </div>

        <div class="mv-hero-actions">
          ${R?m:s`<mv-tooltip .text=${i.link_tooltip} .label=${i.link_mode_group}></mv-tooltip>`}
          <div class="mv-segmented mv-link-toggle" role="group" aria-label=${i.link_mode_group}>
            <button
              type="button"
              class="mv-seg-btn mv-link-seg-btn ${a?"":"is-active"}"
              aria-pressed=${a?"false":"true"}
              aria-label=${i.link_coupled_aria}
              title=${i.link_coupled}
              ?disabled=${y}
              @click=${()=>{this._onSetSplitMode(e,!1,a)}}
            >
              <ha-icon icon="mdi:link-variant" aria-hidden="true"></ha-icon>
            </button>
            <button
              type="button"
              class="mv-seg-btn mv-link-seg-btn ${a?"is-active":""}"
              aria-pressed=${a?"true":"false"}
              aria-label=${i.link_split_aria}
              title=${i.link_split}
              ?disabled=${y}
              @click=${()=>{this._onSetSplitMode(e,!0,a)}}
            >
              <ha-icon icon="mdi:link-variant-off" aria-hidden="true"></ha-icon>
            </button>
          </div>

          <button
            type="button"
            class="mv-icon-btn mv-power-btn ${T?"is-on":""}"
            aria-label=${C}
            ?disabled=${y||!_}
            @click=${()=>{this._onTogglePower(e)}}
          >
            <ha-icon icon="mdi:power" aria-hidden="true"></ha-icon>
          </button>
        </div>
      </div>
    `}_renderStatusStrip(e,i,n,r,o,p){let a=n&&!ee(e.write_status)?n:null,c=!r&&o;return!a&&!c?m:s`
      <div class="mv-status-strip">
        ${a?s`
                <span
                  class="mv-chip ${a.tone==="neutral"?"":`is-${a.tone}`}"
                >
                  <ha-icon icon=${a.icon} aria-hidden="true"></ha-icon>
                  <span>${a.label}</span>
                </span>
                ${a.detail?s`<mv-tooltip .text=${a.detail} .label=${a.label}></mv-tooltip>`:m}
              `:m}
        ${c?s`
                <span class="mv-chip is-info">
                  <ha-icon
                    icon=${p?"mdi:hand-back-right-outline":"mdi:fan-auto"}
                    aria-hidden="true"
                  ></ha-icon>
                  <span>
                    ${p?i.manual_override_preview:i.source_measured}
                  </span>
                </span>
              `:m}
      </div>
    `}_renderSliders(e,i,n,r,o,p,a,c,u,d,_){let y=p||!a,R=Y(e),T=d?i.manual_override_preview:"";return s`
      <div class="mv-slider-group ${o?"is-split":""}">
        ${o?s`
                <div class="mv-split-slider-row">
                  <span class="mv-split-slider-label is-supply">
                    <ha-icon icon="mdi:arrow-right-circle-outline" aria-hidden="true"></ha-icon>
                    <span>${n.supply}</span>
                  </span>
                  <mv-airflow-slider
                    class="mv-split-slider"
                    .value=${j(this._previewSupply??r.supply??0)}
                    .measured=${e.supply_measured}
                    .max=${e.max_airflow}
                    .tone=${"supply"}
                    .disabled=${y||r.extract===null}
                    .pending=${c}
                    .autoModulated=${u}
                    .overrideHint=${T}
                    .showTicks=${!1}
                    .label=${`${e.name} ${n.supply}`}
                    .unitLabel=${n.m3h_unit}
                    @airflow-preview=${v=>{this._previewSupply=v.detail.value}}
                    @airflow-cancel=${()=>{this._previewSupply=null}}
                    @airflow-commit=${v=>{if(this._busy||r.extract===null){v.preventDefault(),this._previewSupply=null;return}this._sendAirflow(e,v.detail.value,r.extract)}}
                  ></mv-airflow-slider>
                  <span class="mv-split-slider-val" aria-hidden="true">
                    ${this._previewSupply??r.supply??"\u2014"}
                  </span>
                </div>
                <div class="mv-split-slider-row">
                  <span class="mv-split-slider-label is-extract">
                    <ha-icon icon="mdi:arrow-left-circle-outline" aria-hidden="true"></ha-icon>
                    <span>${n.extract}</span>
                  </span>
                  <mv-airflow-slider
                    class="mv-split-slider"
                    .value=${j(this._previewExtract??r.extract??0)}
                    .measured=${e.extract_measured}
                    .max=${e.max_airflow}
                    .tone=${"extract"}
                    .disabled=${y||r.supply===null}
                    .pending=${c}
                    .autoModulated=${u}
                    .overrideHint=${T}
                    .showTicks=${!0}
                    .label=${`${e.name} ${n.extract}`}
                    .unitLabel=${n.m3h_unit}
                    @airflow-preview=${v=>{this._previewExtract=v.detail.value}}
                    @airflow-cancel=${()=>{this._previewExtract=null}}
                    @airflow-commit=${v=>{if(this._busy||r.supply===null){v.preventDefault(),this._previewExtract=null;return}this._sendAirflow(e,r.supply,v.detail.value)}}
                  ></mv-airflow-slider>
                  <span class="mv-split-slider-val" aria-hidden="true">
                    ${this._previewExtract??r.extract??"\u2014"}
                  </span>
                </div>
              `:s`
                <mv-airflow-slider
                  class="mv-coupled-slider"
                  .value=${j(this._previewSupply??J(r))}
                  .measured=${R}
                  .max=${e.max_airflow}
                  .tone=${_}
                  .disabled=${y}
                  .pending=${c}
                  .autoModulated=${u}
                  .overrideHint=${T}
                  .showTicks=${!0}
                  .label=${`${e.name} ${n.balanced}`}
                  .unitLabel=${n.m3h_unit}
                  @airflow-preview=${v=>{this._previewSupply=v.detail.value,this._previewExtract=v.detail.value}}
                  @airflow-cancel=${()=>{this._previewSupply=null,this._previewExtract=null}}
                  @airflow-commit=${v=>{if(this._busy){v.preventDefault(),this._previewSupply=null,this._previewExtract=null;return}this._sendAirflow(e,v.detail.value,v.detail.value)}}
                ></mv-airflow-slider>
              `}
      </div>
    `}_renderSensorControl(e,i,n,r,o){if(e.sensor_control_options.length===0)return m;let a=K(e.operation_mode)?`${i.sensor_tooltip} ${i.sensor_manual_hint}`:i.sensor_tooltip;if(e.sensor_control_options.length===1){let c=e.sensor_control_options[0],u=e.operation_mode===c,d=ue(c,n);return s`
        <div class="mv-sensor-row">
          <span class="mv-control-label">
            <span>${o?i.sensor_auto_short:n.sensor_control}</span>
            ${o?m:s`<mv-tooltip .text=${a} .label=${n.sensor_control}></mv-tooltip>`}
          </span>
          <button
            type="button"
            class="mv-btn-secondary mv-sensor-toggle ${u?"is-active":""}"
            aria-pressed=${u?"true":"false"}
            title=${u?i.sensor_manual_hint:i.sensor_tooltip}
            ?disabled=${r||!e.entities.operation_mode}
            @click=${()=>{this._onSelectSensorMode(e,c)}}
          >
            <ha-icon icon=${me(c)} aria-hidden="true"></ha-icon>
            <span>${d}</span>
          </button>
        </div>
      `}return s`
      <div class="mv-sensor-row">
        <span class="mv-control-label">
          <span>${o?i.sensor_auto_short:n.sensor_control}</span>
          ${o?m:s`<mv-tooltip .text=${a} .label=${n.sensor_control}></mv-tooltip>`}
        </span>
        <div
          class="mv-segmented mv-sensor-segmented"
          role="group"
          aria-label=${n.sensor_control}
        >
          ${e.sensor_control_options.map(c=>{let u=e.operation_mode===c;return s`
              <button
                type="button"
                class="mv-seg-btn ${u?"is-active":""}"
                aria-pressed=${u?"true":"false"}
                title=${u?i.sensor_manual_hint:m}
                ?disabled=${r||!e.entities.operation_mode}
                @click=${()=>{this._onSelectSensorMode(e,c)}}
              >
                <ha-icon icon=${me(c)} aria-hidden="true"></ha-icon>
                <span>${ue(c,n)}</span>
              </button>
            `})}
        </div>
      </div>
    `}_renderToolbar(e,i,n,r,o,p,a){return s`
      <div class="mv-room-toolbar">
        <div class="mv-controls-row">
          ${e.preset_options.length>0?s`
                  <div
                    class="mv-segmented mv-preset-segmented"
                    role="group"
                    aria-label=${n.quick_mode}
                  >
                    ${e.preset_options.map(c=>{let u=e.preset_mode===c&&!r&&!o&&!e.intensive_active;return s`
                        <button
                          type="button"
                          class="mv-seg-btn ${u?"is-active":""}"
                          aria-pressed=${u?"true":"false"}
                          ?disabled=${p||!e.entities.preset_mode}
                          @click=${()=>{this._onSelectPreset(e,c)}}
                        >
                          <ha-icon icon=${Ye(c)} aria-hidden="true"></ha-icon>
                          <span>${Ue(c,n)}</span>
                        </button>
                      `})}
                  </div>
                `:m}

          ${e.supports_intensive?s`
                  <button
                    type="button"
                    class="mv-btn-secondary mv-intensive-btn ${e.intensive_active?"is-active":""}"
                    aria-pressed=${e.intensive_active?"true":"false"}
                    title=${i.intensive_tooltip}
                    ?disabled=${p||!e.entities.intensive}
                    @click=${()=>{this._onToggleIntensive(e)}}
                  >
                    <ha-icon icon="mdi:fan-plus" aria-hidden="true"></ha-icon>
                    <span>${n.intensive}</span>
                  </button>
                `:m}
        </div>

        ${this._renderSensorControl(e,i,n,p,a)}
      </div>
    `}_renderAlerts(e){return s`
      <div
        class="mv-alert-stack ${e.length===0?"is-empty":""}"
        role="status"
        aria-live="polite"
      >
        ${e.map(i=>{let n=i.severity==="error"?"mdi:alert-circle-outline":i.severity==="warning"?"mdi:alert-outline":"mdi:information-outline";if(i.entity_id){let r=i.entity_id;return s`
              <button
                type="button"
                class="mv-alert-row mv-alert-btn sev-${i.severity}"
                @click=${()=>M(this,r)}
              >
                <ha-icon class="mv-alert-row-icon" icon=${n} aria-hidden="true"></ha-icon>
                <span class="mv-alert-row-text">
                  <span class="mv-alert-row-title">${i.title}</span>
                  <span class="mv-alert-row-detail">${i.detail}</span>
                </span>
              </button>
            `}return s`
            <div class="mv-alert-row sev-${i.severity}">
              <ha-icon class="mv-alert-row-icon" icon=${n} aria-hidden="true"></ha-icon>
              <div class="mv-alert-row-text">
                <span class="mv-alert-row-title">${i.title}</span>
                <span class="mv-alert-row-detail">${i.detail}</span>
              </div>
            </div>
          `})}
      </div>
    `}_renderMetricItem(e,i,n,r,o="neutral"){let p=o==="neutral"?"":`is-${o}`;return r?s`
        <button
          type="button"
          class="mv-metric-item mv-kpi-chip ${p}"
          @click=${()=>M(this,r)}
        >
          <ha-icon icon=${e} aria-hidden="true"></ha-icon>
          ${i?s`<span class="mv-kpi-chip-label">${i}</span>`:m}
          <span class="mv-kpi-chip-val">${n}</span>
        </button>
      `:s`
      <span class="mv-metric-item mv-kpi-chip ${p}">
        <ha-icon icon=${e} aria-hidden="true"></ha-icon>
        ${i?s`<span class="mv-kpi-chip-label">${i}</span>`:m}
        <span class="mv-kpi-chip-val">${n}</span>
      </span>
    `}_renderKpiChip(e,i,n,r,o="neutral",p){let a=o==="neutral"?"":`is-${o}`;return r?s`
        <button
          type="button"
          class="mv-chip mv-kpi-chip ${a}"
          title=${p??m}
          @click=${()=>M(this,r)}
        >
          <ha-icon icon=${e} aria-hidden="true"></ha-icon>
          ${i?s`<span class="mv-kpi-chip-label">${i}</span>`:m}
          ${n?s`<span class="mv-kpi-chip-val">${n}</span>`:m}
        </button>
      `:s`
      <span class="mv-chip mv-kpi-chip ${a}" title=${p??m}>
        <ha-icon icon=${e} aria-hidden="true"></ha-icon>
        ${i?s`<span class="mv-kpi-chip-label">${i}</span>`:m}
        ${n?s`<span class="mv-kpi-chip-val">${n}</span>`:m}
      </span>
    `}_renderKpisAndFooter(e,i,n,r){let o=this._lang(),p=this._config.layout==="compact",a=r==="all"||r==="overview",c=r==="all",u=r==="all"||r==="overview"||r==="air_quality",d=[],_=[];a&&e.extract_air_temperature!==null&&d.push(this._renderMetricItem("mdi:home-thermometer-outline",n.room,V(e.extract_air_temperature,1,o,B(this._widget.hass,e.entities.extract_air_temperature)),e.entities.extract_air_temperature)),c&&e.supply_air_temperature!==null&&d.push(this._renderMetricItem("mdi:thermometer-lines",n.supply,V(e.supply_air_temperature,1,o,B(this._widget.hass,e.entities.supply_air_temperature)),e.entities.supply_air_temperature)),a&&e.supports_humidity&&e.humidity_extract_air!==null&&d.push(this._renderMetricItem("mdi:water-percent",n.humidity,N(e.humidity_extract_air,0,o),e.entities.humidity_extract_air)),u&&e.supports_co2&&e.co2_extract_air!==null&&d.push(this._renderMetricItem("mdi:molecule-co2",n.co2,`${e.co2_extract_air}\xA0ppm`,e.entities.co2_extract_air,ce(e.co2_extract_air)));let y=e.voc_supply_air!==null,R=y?e.voc_supply_air:e.voc_extract_air,T=y?e.entities.voc_supply_air:e.entities.voc_extract_air;if(u&&e.supports_voc&&R!==null&&d.push(this._renderMetricItem("mdi:air-purifier",n.voc,`${R}\xA0ppm`,T)),c&&e.heat_recovery_efficiency!==null)d.push(this._renderMetricItem("mdi:swap-horizontal-circle-outline",n.hrv,N(e.heat_recovery_efficiency,0,o),e.entities.heat_recovery_efficiency,e.heat_recovery_efficiency>=75?"ok":"neutral"));else if(c&&!p&&e.heat_recovery_status!==null){let $=Ze(e.heat_recovery_status,i,n);$&&_.push(s`
          <span class="mv-dehum-wrap">
            ${this._renderKpiChip("mdi:swap-horizontal-circle-outline",n.hrv,"\u2014",e.entities.heat_recovery_efficiency,"neutral")}
            <mv-tooltip .text=${$} .label=${n.hrv}></mv-tooltip>
          </span>
        `)}if(c&&e.supports_humidity&&e.dehumidification_possible===!0){let $=qe(e,o,i.dehumidify_tooltip);p?d.push(s`
          <span class="mv-dehum-wrap">
            ${this._renderMetricItem("mdi:water-minus-outline","",n.dehumidify_possible,e.entities.dehumidification_possible,"ok")}
            <mv-tooltip .text=${$} .label=${n.dehumidify_possible}></mv-tooltip>
          </span>
        `):_.push(s`
          <span class="mv-dehum-wrap">
            ${this._renderKpiChip("mdi:water-minus-outline","",n.dehumidify_possible,e.entities.dehumidification_possible,"ok")}
            <mv-tooltip .text=${$} .label=${n.dehumidify_possible}></mv-tooltip>
          </span>
        `)}let v=pe(e.days_until_filter_change,e.filter_change_due),C=e.days_until_filter_change!==null||e.filter_change_due===!0,b=e.filter_change_due?i.filter_due:n.filter_days.replaceAll("{days}",String(e.days_until_filter_change??0)),f=e.entities.days_until_filter_change??e.entities.filter_change_due;p&&C&&v!=="neutral"&&d.push(this._renderMetricItem("mdi:air-filter","",b,f,v));let x=c&&e.outdoor_air_temperature!==null,S=!p&&!x&&C&&(d.length>0||_.length>0);S&&_.push(this._renderKpiChip("mdi:air-filter","",b,f,v));let w=d.length||_.length?s`
            <div class="mv-kpi-row ${S?"is-inline-footer":""}">
              ${d.length?s`<div class="mv-metrics-grid">${d}</div>`:m}
              ${_.length?s`<div class="mv-callouts-row">${_}</div>`:m}
            </div>
          `:m,L=!p&&!S&&(C||x)?s`
          <div class="mv-card-footer">
            ${C?this._renderKpiChip("mdi:air-filter","",b,f,v):s`<span></span>`}
            ${x&&e.outdoor_air_temperature!==null?this._renderKpiChip("mdi:thermometer",i.kpi_outdoor_temp,V(e.outdoor_air_temperature,1,o,B(this._widget.hass,e.entities.outdoor_air_temperature)),e.entities.outdoor_air_temperature):m}
          </div>
        `:m;return w===m&&L===m?m:s`${w}${L}`}_renderTileLayout(e,i,n,r,o,p,a,c,u,d,_,y,R,T,v,C,b,f,x,S,w,I,L,$){let H=!_&&c.mode!=="unknown",q=k(this._lastNonZero,e.max_airflow),W=H?i.power_off:i.power_on_restore.replaceAll("{value}",String(q)),A=d&&ee(e.write_status)?d:null,X=A?null:le(e,u,!1,c.mode,y),h=Xe(e,i,n,d),de=Qe(e,n,I,r,B(this._widget.hass,e.entities.extract_air_temperature)),nt=c.mode==="split"?`${n.supply} ${c.supplyValue??"\u2014"} ${n.m3h_unit}, ${n.extract} ${c.extractValue??"\u2014"} ${n.m3h_unit}`:void 0,te=e.entities.supply_level??e.entities.extract_level??e.entities.operation_mode??e.entities.connectivity,rt=!!(w||te),ot=()=>{w?Z(w):te&&M(this,te)},at=A===null&&e.available,st=f||!C,lt=Y(e),ct=v?i.manual_override_preview:"",ve=s`
      <span class="mv-tile-sub">
        ${c.mode==="split"?s`
                <span class="mv-tile-flow is-split">
                  <span class="mv-sr-only">${nt}</span>
                  <span class="mv-tile-split-num" aria-hidden="true">
                    <span>${c.supplyValue??"\u2014"}</span>
                    <span class="mv-supply-arrow">↑</span>
                  </span>
                  <span class="mv-tile-split-sep" aria-hidden="true">/</span>
                  <span class="mv-tile-split-num" aria-hidden="true">
                    <span>${c.extractValue??"\u2014"}</span>
                    <span class="mv-extract-arrow">↓</span>
                  </span>
                  ${c.secondary?s`<span class="mv-tile-unit" aria-hidden="true">${c.secondary}</span>`:m}
                </span>
              `:s`
                <span
                  class="mv-tile-flow ${c.mode==="unavailable"||c.mode==="unknown"?"is-muted":""} ${c.mode==="pending_balanced"?"mv-pending-pulse":""}"
                >
                  <span>${c.primary}</span>
                  ${c.secondary?s`<span class="mv-tile-unit">${c.secondary}</span>`:m}
                </span>
              `}
        ${A?s`
                <span
                  class="mv-chip is-compact mv-tile-mode-chip is-write ${A.tone==="neutral"?"":`is-${A.tone}`} ${e.write_status==="pending"?"mv-pending-pulse":""}"
                >
                  <ha-icon icon=${A.icon} aria-hidden="true"></ha-icon>
                  <span class="mv-tile-mode-label">${A.label}</span>
                </span>
              `:at?s`
                  <span
                    class="mv-chip is-compact mv-tile-mode-chip ${a.tone==="neutral"?"":`is-${a.tone}`}"
                  >
                    <ha-icon icon=${a.icon} aria-hidden="true"></ha-icon>
                    <span class="mv-tile-mode-label">${a.label}</span>
                  </span>
                `:m}
        ${X?s`
                <span class="mv-tile-actual">
                  · ${i.measured_actual.replaceAll("{value}",X)}
                </span>
              `:m}
      </span>
    `,he=s`
      ${S?s`
              <span class="mv-tile-icon" aria-hidden="true">
                <ha-icon icon=${p}></ha-icon>
              </span>
              <span class="mv-tile-info">
                <span class="mv-tile-name">${e.name}</span>
                ${ve}
              </span>
            `:s`<span class="mv-tile-info">${ve}</span>`}
    `,fe=h?h.count>1?`${h.count}: ${h.label}`:h.label:"",pt=!!(h&&(h.entityId||w)),ut=()=>{h&&(h.entityId?M(this,h.entityId):w&&Z(w))};return s`
      <ha-card class="mv-room-card is-tile tone-${o}">
        <div class="mv-stack">
          ${ae(L,n.retry,this._widget.retry)}
          <span class="mv-sr-only" role="status" aria-live="polite">${$}</span>

          <div class="mv-tile-row">
            ${S&&rt?s`
                    <button
                      type="button"
                      class="mv-tile-main mv-tile-main-btn"
                      title=${w?n.open_details:m}
                      @click=${ot}
                    >
                      ${he}
                    </button>
                  `:s`<div class="mv-tile-main">${he}</div>`}

            <div class="mv-tile-actions">
              ${h?pt?s`
                        <button
                          type="button"
                          class="mv-tile-alert is-${h.severity}"
                          aria-label=${fe}
                          title=${h.label}
                          @click=${ut}
                        >
                          <ha-icon icon=${h.icon} aria-hidden="true"></ha-icon>
                          ${h.count>1?s`<span class="mv-tile-alert-count">${h.count}</span>`:m}
                        </button>
                      `:s`
                        <span
                          class="mv-tile-alert is-${h.severity}"
                          role="img"
                          aria-label=${fe}
                          title=${h.label}
                        >
                          <ha-icon icon=${h.icon} aria-hidden="true"></ha-icon>
                          ${h.count>1?s`<span class="mv-tile-alert-count">${h.count}</span>`:m}
                        </span>
                      `:m}

              <button
                type="button"
                class="mv-icon-btn mv-power-btn mv-tile-power ${H?"is-on":""}"
                aria-label=${W}
                ?disabled=${f||!b}
                @click=${()=>{this._onTogglePower(e)}}
              >
                <ha-icon icon="mdi:power" aria-hidden="true"></ha-icon>
              </button>
            </div>
          </div>

          <mv-airflow-slider
            class="mv-tile-slider"
            .value=${j(this._previewSupply??J(u))}
            .measured=${lt}
            .max=${e.max_airflow}
            .tone=${x}
            .disabled=${st}
            .pending=${R}
            .autoModulated=${T}
            .overrideHint=${ct}
            .showTicks=${!1}
            .label=${`${e.name} ${n.balanced}`}
            .unitLabel=${n.m3h_unit}
            @airflow-preview=${g=>{this._previewSupply=g.detail.value,this._previewExtract=g.detail.value}}
            @airflow-cancel=${()=>{this._previewSupply=null,this._previewExtract=null}}
            @airflow-commit=${g=>{if(this._busy){g.preventDefault(),this._previewSupply=null,this._previewExtract=null;return}this._sendAirflow(e,g.detail.value,g.detail.value)}}
          ></mv-airflow-slider>

          ${de.length>0?s`
                  <div class="mv-tile-kpis">
                    ${de.map(g=>{let _e=g.tone==="neutral"?"":`is-${g.tone}`,ie=`${g.label}: ${g.value}`;if(g.entityId){let mt=g.entityId;return s`
                          <button
                            type="button"
                            class="mv-metric-item mv-kpi-chip mv-tile-kpi-item ${_e}"
                            aria-label=${ie}
                            title=${ie}
                            @click=${()=>M(this,mt)}
                          >
                            <ha-icon icon=${g.icon} aria-hidden="true"></ha-icon>
                            <span class="mv-kpi-chip-val">${g.value}</span>
                          </button>
                        `}return s`
                        <span
                          class="mv-metric-item mv-kpi-chip mv-tile-kpi-item ${_e}"
                          title=${ie}
                        >
                          <ha-icon icon=${g.icon} aria-hidden="true"></ha-icon>
                          <span class="mv-sr-only">${g.label}: </span>
                          <span class="mv-kpi-chip-val">${g.value}</span>
                        </span>
                      `})}
                  </div>
                `:m}
        </div>
      </ha-card>
    `}render(){let e=this._lang(),i=O(re,e),n=O(D,e),r=this._widget.error,o=this._widget.data;if(r&&!o)return s`
        <ha-card class="is-chrome-state">
          ${Oe(r,i.retry,this._widget.retry)}
        </ha-card>
      `;if(!o)return s`
        <ha-card class="is-chrome-state" aria-busy="true" aria-label=${i.loading}>
          ${Pe(U(this._config)==="tile"?[24,30]:[20,40,28],i.loading)}
        </ha-card>
      `;if(!o.found)return s`
        <ha-card class="is-chrome-state">
          ${Me(i.unit_not_found,"mdi:air-filter")}
        </ha-card>
      `;let p=U(this._config),a=p==="tile",c=p==="compact",u=this._config.show_header!==!1,d=!c&&this._config.show_profile_badge!==!1,_=We(o),y=Ne(o),R=Be(o,n,i),T=a?!1:He(o,this._splitOverride),v=z(o),C=Ge(o,{supply:this._previewSupply,extract:this._previewExtract},T,i),b=je(o.write_status,o.write_status_detail,this._showConfirmed,i),f=K(o.operation_mode),x=F(o),S=!o.available||this._busy,w=!!(o.device_id||o.entities.supply_level||o.entities.extract_level),I=w&&(x||v.known||f||!!o.intensive_active),L=o.level_source==="pending"||this._busy,$=o.intensive_active?"intensive":"balanced",H=this._config.navigation_path?.trim(),q=Ve(this._config),W=this._previewSupply!==null||this._previewExtract!==null,A=f&&o.level_source==="measured",X=f&&W,h=b?b.detail?`${b.label}: ${b.detail}`:b.label:"";return a?this._renderTileLayout(o,n,i,e,_,y,R,C,v,b,x,W,L,A,f,w,I,S,$,u,H,q,r,h):s`
      <ha-card class="mv-room-card tone-${_} ${c?"is-compact":""}">
        ${u?this._renderHeader(o,i,R,y,d,H):m}

        <div class="mv-stack">
          ${ae(r,i.retry,this._widget.retry)}
          <span class="mv-sr-only" role="status" aria-live="polite">${h}</span>
          ${this._renderAlerts(o.alerts)}
          ${this._renderHero(o,n,i,C,v,b,T,x,W,w,I,S,c)}
          ${this._renderStatusStrip(o,n,b,c,A,X)}
          ${this._renderSliders(o,n,i,v,T,S,w,L,A,f,$)}
          ${this._renderToolbar(o,n,i,x,f,S,c)}
          ${this._renderKpisAndFooter(o,n,i,q)}
        </div>
      </ha-card>
    `}};export{it as MeltemRoomCard};
