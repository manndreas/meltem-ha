// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as pe,b as he,c as ge,d as fe,e as _e,f as me,g as be,h as ve}from"./chunk-JPVU5XK2.js";import{a as ue}from"./chunk-KEK3GS4B.js";import{b as J,c as Q,j as R,k as K,l as ae}from"./chunk-FXKLJPTE.js";import{Aa as N,B as q,C as X,H as k,K as A,_ as ee,aa as _,b as V,ba as M,c as r,ca as te,da as ie,ea as ne,f as c,ha as S,pa as se,ra as O,t as F,ua as oe,va as re,w as G,wa as le,x as j,y as Y,ya as ce,z as Z,za as de}from"./chunk-W6QFGIZO.js";import{d as W}from"./chunk-Y2RHQXOF.js";import{F as D,H as B,I as H,e as T,g as L,l as g}from"./chunk-25MXKWEI.js";var v={en:{title:"Device settings & schedules",subtitle_units:"{count} configured units",subtitle_units_one:"1 configured unit",col_room:"Room",col_presets:"Low / Med / High",col_intensive:"Intensive",col_schedule:"Schedule",col_standby:"Standby / Buzzer",col_sync:"Sync status",diff_badge:"Differs",diff_tooltip:"Differs from the majority of other units",diff_legend:"Marked values differ from the majority of your other units \u2014 use \u201CCopy settings\u201D to unify them.",all_aligned:"All rooms aligned",diffs_count:"{count} rooms differ",diffs_count_one:"1 room differs",schedule_active_count:"On \xB7 {count} pts",schedule_inactive_count:"Off \xB7 {count} pts",schedule_unsynced:"Not synced",standby_flaps_on:"Flaps closed",standby_flaps_off:"Flaps open",buzzer_on:"Buzzer on",buzzer_off:"Buzzer off",sync_counts:"{synced}/{total}",btn_align:"Copy settings",align_panel_title:"Copy from {unit} to other rooms",align_scope_label:"What to copy",align_targets_label:"Copy to rooms",align_compat_warning:"Rooms marked with a warning icon have a different unit profile \u2014 unsupported settings or schedule modes are skipped or clamped automatically.",align_compat_unit_tooltip:"Different unit profile ({profile}) \u2014 unsupported settings or schedule modes will be skipped or clamped.",align_include_settings:"Device settings",align_include_schedule:"Weekly schedule",align_start_btn:"Copy to {count} rooms",align_start_btn_one:"Copy to 1 room",align_progress:"Copying to unit {done} of {total}\u2026",toast_aligned:"Copied from {unit} to {count} rooms",toast_aligned_one:"Copied from {unit} to 1 room",toast_align_cancelled:"Copying cancelled after {done} of {total} rooms",discard_unsaved_prompt:"Discard unsaved changes on {unit} and switch to {target}?",discard_unsaved_confirm:"Discard & switch",selected_unit_hint:"Showing settings and schedule below for {unit}",row_select_aria:"Select {unit} to view settings and schedule",gateway_offline_hint:"Meltem gateway is disconnected \u2014 copying settings requires a connection.",initializing_hint:"Initial startup warmup is still running \u2014 wait briefly before copying settings."},de:{title:"Ger\xE4teeinstellungen & Zeitprogramme",subtitle_units:"{count} eingerichtete Ger\xE4te",subtitle_units_one:"1 eingerichtetes Ger\xE4t",col_room:"Raum",col_presets:"Niedrig / Mittel / Hoch",col_intensive:"Intensiv",col_schedule:"Zeitprogramm",col_standby:"Standby / Summer",col_sync:"Sync-Status",diff_badge:"Abweichend",diff_tooltip:"Weicht von der Mehrheit der \xFCbrigen Ger\xE4te ab",diff_legend:"Markierte Werte weichen von der Mehrheit der \xFCbrigen Ger\xE4te ab \u2013 \xFCber \u201EEinstellungen kopieren\u201C lassen sie sich vereinheitlichen.",all_aligned:"Alle R\xE4ume einheitlich",diffs_count:"{count} R\xE4ume weichen ab",diffs_count_one:"1 Raum weicht ab",schedule_active_count:"Ein \xB7 {count}\xA0Pkt.",schedule_inactive_count:"Aus \xB7 {count}\xA0Pkt.",schedule_unsynced:"Nicht synchronisiert",standby_flaps_on:"Klappen zu",standby_flaps_off:"Klappen auf",buzzer_on:"Summer ein",buzzer_off:"Summer aus",sync_counts:"{synced}/{total}",btn_align:"Einstellungen kopieren",align_panel_title:"Von {unit} auf andere R\xE4ume kopieren",align_scope_label:"Was kopieren",align_targets_label:"Auf welche R\xE4ume",align_compat_warning:"R\xE4ume mit Warnsymbol haben ein anderes Ger\xE4teprofil \u2013 nicht unterst\xFCtzte Einstellungen oder Zeitprogramm-Modi werden automatisch \xFCbersprungen oder angepasst.",align_compat_unit_tooltip:"Anderes Ger\xE4teprofil ({profile}) \u2013 nicht unterst\xFCtzte Einstellungen oder Zeitprogramm-Modi werden \xFCbersprungen oder angepasst.",align_include_settings:"Ger\xE4teeinstellungen",align_include_schedule:"Wochenzeitprogramm",align_start_btn:"Auf {count} R\xE4ume kopieren",align_start_btn_one:"Auf 1 Raum kopieren",align_progress:"Kopiere auf Ger\xE4t {done} von {total}\u2026",toast_aligned:"Von {unit} auf {count} R\xE4ume kopiert",toast_aligned_one:"Von {unit} auf 1 Raum kopiert",toast_align_cancelled:"Kopieren nach {done} von {total} R\xE4umen abgebrochen",discard_unsaved_prompt:"Ungespeicherte \xC4nderungen f\xFCr {unit} verwerfen und zu {target} wechseln?",discard_unsaved_confirm:"Verwerfen & wechseln",selected_unit_hint:"Unten angezeigt: Einstellungen und Zeitprogramm f\xFCr {unit}",row_select_aria:"{unit} ausw\xE4hlen, um Einstellungen und Zeitprogramm anzuzeigen",gateway_offline_hint:"Meltem-Gateway ist getrennt \u2013 zum Kopieren ist eine Verbindung erforderlich.",initializing_hint:"Erst-Initialisierung l\xE4uft noch \u2013 vor dem Kopieren kurz warten."}};var Ue={presets:!0,intensive:!0,schedule:!0,standby:!0},He={s_plain:0,ii_plain:0,s_f:1,ii_f:1,s_fc:2,ii_fc:2,ii_fc_voc:2};function y(n){return typeof n=="number"&&Number.isFinite(n)?Math.round(n):null}function we(n){return L(n)?"Min.":"min"}function z(n,a){return!a||!T(Ue,a)?!1:Array.isArray(n.differing_columns)&&n.differing_columns.includes(a)}function xe(n){let a=0;for(let e of n)e.differs_from_majority===!0&&(a+=1);return a}function U(n,a){return n.length===0?null:typeof a=="string"&&a.trim().length>0&&n.some(e=>e.key===a)?a:n[0].key}function $(n,a){return typeof a!="string"||!a?null:n.find(e=>e.key===a)??null}function Ce(n,a){let e=y(n.low_airflow),t=y(n.medium_airflow),i=y(n.high_airflow);if(e===null&&t===null&&i===null)return{text:"\u2014",synced:!1};let o=M(k,a);return{text:`${[e,t,i].map(d=>d===null?"\u2014":g(d,a)).join(" / ")}\xA0${o.m3h_unit}`,synced:!0}}function ke(n,a){let e=y(n.intensive_airflow),t=y(n.intensive_duration);if(e===null&&t===null)return{text:"\u2014",synced:!1};let i=M(k,a),o=we(a),s=[];return e!==null&&s.push(`${g(e,a)}\xA0${i.m3h_unit}`),t!==null&&s.push(`${g(t,a)}\xA0${o}`),{text:s.join(" \xB7 "),synced:!0}}function Se(n,a){if(!n.schedule_synced)return{text:_(v,a,"schedule_unsynced"),tone:"muted",synced:!1};let e=Math.max(0,y(n.schedule_count)??0),t=n.time_program_active===!0;return{text:_(v,a,t?"schedule_active_count":"schedule_inactive_count",{count:g(e,a)}),tone:t?"ok":"muted",synced:!0}}function $e(n,a){let e=[];if(typeof n.standby_close_flaps=="boolean"&&e.push(_(v,a,n.standby_close_flaps?"standby_flaps_on":"standby_flaps_off")),typeof n.filter_buzzer_enabled=="boolean"&&e.push(_(v,a,n.filter_buzzer_enabled?"buzzer_on":"buzzer_off")),e.length===0){let t=y(n.standby_pause_time);t!==null&&e.push(`${g(t,a)}\xA0${we(a)}`)}return e.length===0?{text:"\u2014",synced:!1}:{text:e.join(" \xB7 "),synced:!0}}function Ie(n,a,e=!1){let t=Math.max(0,y(n.synced_tag_count)??0),i=Math.max(0,y(n.total_tag_count)??0),o=i>0&&t>=i;return n.available?i===0?{text:"\u2014",isComplete:!1,isOffline:!1}:{text:_(v,a,"sync_counts",{synced:g(t,a),total:g(i,a)}),isComplete:o,isOffline:!1}:e?{text:i>0?_(v,a,"sync_counts",{synced:g(t,a),total:g(i,a)}):"\u2014",isComplete:!1,isOffline:!1,isMuted:!0}:n.initializing===!0?{text:_(k,a,"initializing"),isComplete:!1,isOffline:!1,isInitializing:!0,isMuted:!0}:{text:_(k,a,"unavailable"),isComplete:!1,isOffline:!0}}function ye(n){return T(He,n)??0}function Te(n,a){return ye(n)>ye(a)}function E(n,a){let e=$(n,a);if(!e)return[];let t=[];for(let i of n)i.key!==e.key&&t.push({key:i.key,name:i.name,profile:i.profile,profileLabel:i.profile_label,available:i.available,scheduleCompatibilityWarning:Te(e.profile,i.profile)});return t}function De(n,a,e,t){let i={type:D.copyDeviceSettings,source_unit:n,target_units:[a],language:t};return e&&(i.entry_id=e),i}function Ee(n,a,e,t){let i={type:D.copySchedule,source_unit:n,target_units:[a],language:t};return e&&(i.entry_id=e),i}var Pe=V`
  ha-card {
    container-name: dc-hub-card;
  }

  :host(:has(.dc-align-panel)) {
    position: relative;
    z-index: 30;
  }

  .dc-wrap {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  .dc-post-error:not(.is-empty),
  .dc-action-error:not(.is-empty) {
    margin-block-end: 0;
  }

  .dc-action-error.is-empty,
  .dc-status-live.is-empty,
  .dc-offline-alert.is-empty {
    margin-block-end: -12px;
  }

  .dc-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    min-width: 0;
  }

  .dc-toolbar-actions {
    display: flex;
    align-items: center;
    gap: 8px;
    flex-wrap: wrap;
    width: 100%;
    min-width: 0;
  }

  .dc-toolbar-btn {
    min-height: 36px;
  }

  .dc-align-anchor {
    display: contents;
  }

  .dc-discard-bar {
    align-items: center;
  }

  .dc-confirm-text {
    margin: 0;
    flex: 1 1 200px;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: var(--mv-lh-normal);
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .dc-align-cancel,
  .dc-align-start {
    flex-shrink: 0;
  }

  .dc-align-panel {
    box-sizing: border-box;
    order: 10;
    flex: 1 0 100%;
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 12px 14px;
    border-radius: var(--mv-radius-l);
    background: var(--mv-surface-tonal);
    box-shadow: inset 0 0 0 1px var(--mv-divider);
    min-width: 0;
    animation: mv-panel-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  .dc-align-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }

  .dc-align-title {
    flex: 1 1 auto;
    min-width: 0;
    margin: 0;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .dc-align-close {
    width: 30px;
    height: 30px;
    background: transparent;
  }

  .dc-align-close:hover:where(:not(:disabled)) {
    background: var(--mv-surface-tonal-hover);
  }

  .dc-align-controls {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 10px;
    min-width: 0;
  }

  .dc-align-select-wrap {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    max-width: 100%;
  }

  .dc-align-label {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
  }

  .dc-align-select {
    width: 100%;
    min-width: 0;
    max-width: 100%;
    background-color: var(--mv-surface-card);
  }

  .dc-align-group {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
  }

  .dc-align-scopes {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    min-width: 0;
  }

  .dc-scope-chip,
  .dc-target-chip {
    background: var(--mv-surface-card);
  }

  .dc-scope-chip[aria-pressed="true"] {
    background: var(--mv-active-fill);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .dc-target-chip[aria-pressed="true"] {
    background: var(--mv-tint-ok);
    box-shadow: inset 0 0 0 1.5px var(--mv-recovery-accent);
  }

  .dc-target-chip[aria-pressed="true"] > ha-icon:not(.dc-compat-icon) {
    color: var(--mv-recovery-accent);
  }

  .dc-target-chip:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .dc-align-targets {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
  }

  .dc-compat-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    --mdc-icon-size: 14px;
    line-height: 1;
    color: var(--mv-warn-accent);
    flex-shrink: 0;
  }

  .dc-compat-note {
    margin: 2px 0 0;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
  }

  .dc-align-progress-wrap {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .dc-align-progress-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    flex-wrap: wrap;
    min-width: 0;
  }

  .dc-align-progress {
    display: block;
    width: 100%;
    height: 6px;
    accent-color: var(--mv-primary-accent);
  }

  .dc-align-progress-text {
    margin: 0;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.3;
    color: var(--primary-text-color, #212121);
    font-variant-numeric: tabular-nums;
  }

  .dc-align-footer {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 8px;
    flex-wrap: wrap;
  }

  .dc-table-wrap {
    overflow-x: auto;
    max-inline-size: 100%;
    container-type: inline-size;
    border-radius: var(--mv-radius-m);
  }

  .dc-table-wrap:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: 2px;
  }

  table.dc-table {
    width: 100%;
    border-collapse: separate;
    border-spacing: 0;
    font-size: var(--mv-font-s);
    line-height: 1.35;
    color: var(--primary-text-color, #212121);
  }

  table.dc-table thead {
    position: sticky;
    inset-block-start: 0;
    z-index: 1;
    background: var(--mv-surface-card);
  }

  table.dc-table thead th {
    padding: 8px 8px;
    text-align: start;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    border-block-end: 1px solid var(--mv-divider);
    white-space: nowrap;
  }

  tr.dc-row {
    cursor: pointer;
    transition: background-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  tr.dc-row.is-busy {
    cursor: default;
  }

  tr.dc-row:hover {
    background: var(--mv-surface-tonal);
  }

  tr.dc-row.is-selected {
    background: var(--mv-active-fill);
  }

  tr.dc-row.is-offline:not(.is-selected) {
    background: color-mix(in srgb, var(--error-color, #e53935) 7%, var(--mv-surface-card));
  }

  th.dc-room-cell,
  td.dc-cell {
    padding: 10px 8px;
    border-block-end: 1px solid var(--mv-divider);
    vertical-align: middle;
    text-align: start;
    font-weight: 400;
  }

  td.dc-cell.is-diff {
    background: color-mix(in srgb, var(--mv-primary-accent) 6%, transparent);
  }

  tbody tr.dc-row:last-child th.dc-room-cell,
  tbody tr.dc-row:last-child td.dc-cell {
    border-block-end: none;
  }

  th.dc-room-cell {
    border-inline-start: 3px solid transparent;
    min-width: 132px;
  }

  tr.dc-row.is-selected > th.dc-room-cell {
    border-inline-start-color: var(--mv-primary-accent);
  }

  .dc-room-stack {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 2px;
    min-width: 0;
  }

  .dc-row-btn {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    max-width: 100%;
    min-height: 28px;
    padding: 2px 4px;
    margin-block: -2px;
    margin-inline: -4px 0;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.25;
    text-align: start;
    cursor: pointer;
    transition: color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .dc-row-btn:hover:not(:disabled) {
    color: var(--mv-primary-ink);
  }

  .dc-row-btn:disabled {
    cursor: not-allowed;
    opacity: 0.65;
  }

  .dc-row-btn:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: 2px;
  }

  .dc-room-name {
    hyphens: auto;
    overflow-wrap: break-word;
  }

  .dc-row-chevron {
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  tr.dc-row.is-selected .dc-row-chevron {
    color: var(--mv-primary-accent);
    opacity: 1;
  }

  :host(:dir(rtl)) .dc-row-chevron {
    transform: scaleX(-1);
  }

  .dc-room-meta {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 4px 6px;
    min-width: 0;
    max-width: 100%;
  }

  .dc-profile-label {
    font-size: var(--mv-font-s);
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .dc-diff-chip {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 1px 6px;
    border-radius: var(--mv-radius-pill);
    background: color-mix(in srgb, var(--mv-primary-accent) 10%, var(--mv-surface-card));
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mv-primary-accent) 32%, transparent);
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.3;
    color: var(--primary-text-color, #212121);
    white-space: nowrap;
  }

  .dc-diff-dot {
    display: inline-block;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--mv-primary-accent);
    flex-shrink: 0;
  }

  .dc-diff-legend {
    margin: 0;
    display: flex;
    align-items: baseline;
    gap: 7px;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: break-word;
  }

  .dc-cell-value {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-variant-numeric: tabular-nums;
    font-weight: 500;
    color: var(--primary-text-color, #212121);
    white-space: nowrap;
    max-width: 100%;
  }

  .dc-cell-value.is-diff {
    font-weight: 600;
  }

  .dc-cell-value.is-muted {
    color: var(--mv-subtle-muted);
  }

  td.dc-cell .mv-chip.is-compact {
    padding: 4px 10px;
    line-height: 1.35;
  }

  .dc-sync-cell {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    font-variant-numeric: tabular-nums;
    color: var(--mv-subtle-muted);
    white-space: nowrap;
  }

  .dc-sync-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 14px;
    height: 14px;
    --mdc-icon-size: 14px;
    line-height: 1;
    flex-shrink: 0;
  }

  .dc-sync-icon.is-complete {
    color: var(--mv-recovery-accent);
  }

  .dc-sync-icon.is-pending {
    color: var(--mv-subtle-muted);
  }

  .dc-selected-hint {
    margin: 0;
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .dc-selected-hint ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    --mdc-icon-size: 15px;
    line-height: 1;
    color: var(--mv-primary-accent);
    flex-shrink: 0;
  }

  @container dc-hub-card (min-width: 600px) {
    .dc-align-anchor {
      display: inline-flex;
      position: relative;
      align-items: center;
    }

    .dc-align-panel {
      position: absolute;
      top: calc(100% + 8px);
      inset-inline-start: 0;
      z-index: 40;
      order: 0;
      flex: none;
      width: min(460px, calc(100cqi - 32px));
      max-width: min(460px, calc(100vw - 24px));
      border: 1px solid var(--mv-border-overlay);
      background: var(--mv-surface-overlay);
      box-shadow: var(--mv-shadow-popover);
    }

    .dc-align-panel[data-popout-shifted] {
      translate: var(--mv-popout-shift-x, 0px) 0;
    }

    .dc-align-panel[data-popout-placement="above"] {
      top: auto;
      bottom: calc(100% + 8px);
    }

    .dc-scope-chip,
    .dc-target-chip {
      background: var(--mv-surface-tonal);
    }

    .dc-scope-chip[aria-pressed="true"] {
      background: var(--mv-active-fill);
    }

    .dc-target-chip[aria-pressed="true"] {
      background: var(--mv-tint-ok);
    }
  }

  @container (max-width: 679px) {
    table.dc-table,
    table.dc-table thead,
    table.dc-table tbody,
    table.dc-table tr,
    table.dc-table th,
    table.dc-table td {
      display: block;
    }

    table.dc-table thead {
      display: none;
    }

    table.dc-table tbody {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    tr.dc-row {
      border-radius: var(--mv-radius-m);
      background: var(--mv-surface-tonal);
      padding: 10px 12px;
    }

    tr.dc-row:hover {
      background: var(--mv-surface-tonal-hover);
    }

    tr.dc-row.is-selected {
      background: var(--mv-active-fill);
      box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
    }

    th.dc-room-cell {
      min-width: 0;
      border-inline-start: none;
      padding: 0 0 8px;
      margin-block-end: 6px;
      border-block-end: 1px solid var(--mv-divider);
    }

    tr.dc-row.is-selected > th.dc-room-cell {
      border-inline-start-color: transparent;
    }

    td.dc-cell {
      display: flex;
      align-items: center;
      justify-content: space-between;
      flex-wrap: wrap;
      gap: 4px 8px;
      padding: 4px 0;
      border-block-end: none;
      min-width: 0;
    }

    td.dc-cell[data-label]::before {
      content: attr(data-label);
      font-size: var(--mv-font-s);
      font-weight: 600;
      color: var(--mv-subtle-muted);
      flex-shrink: 0;
    }
  }

  @media (pointer: coarse) {
    .dc-toolbar-btn,
    .dc-row-btn {
      min-height: 40px;
    }

    .dc-align-close {
      width: 36px;
      height: 36px;
    }
  }

  @media (forced-colors: active) {
    .dc-align-panel,
    .dc-diff-chip {
      border: 1px solid CanvasText;
      box-shadow: none;
    }

    .dc-scope-chip[aria-pressed="true"],
    .dc-target-chip[aria-pressed="true"] {
      border: 2px solid Highlight;
      box-shadow: none;
    }

    tr.dc-row.is-selected > th.dc-room-cell {
      border-inline-start: 3px solid Highlight;
    }

    .dc-diff-dot {
      forced-color-adjust: none;
      background: Highlight;
    }

    @container (max-width: 679px) {
      tr.dc-row {
        border: 1px solid CanvasText;
      }

      tr.dc-row.is-selected {
        border: 2px solid Highlight;
        box-shadow: none;
      }
    }
  }

  @media (prefers-reduced-motion: reduce) {
    tr.dc-row,
    .dc-row-btn {
      transition: none;
    }

    .dc-align-panel {
      animation: none;
    }
  }
`;var Ae=0,Re=class extends ae{constructor(){super({subscribeType:D.subscribeDeviceConfigHub,fallbackType:D.deviceConfigHub,initialConfig:{}});this._uid=`dc${++Ae}`;this._bulkCopy=new be(this);this._siblingReadyWindow=null;this._onSiblingReady=()=>{this._probeSiblingListener()};this._selectedUnitKey=null,this._hasSiblingListener=!1,this._pendingSwitch=null,this._alignOpen=!1,this._alignRefKey=null,this._alignIncludeSettings=!0,this._alignIncludeSchedule=!0,this._alignTargets=new Set,this._actionError=null,this._statusAnnouncement="",this._escape=new J(this),this._outsidePointer=new Q(this),this._popoutPosition=new ue(this)}static{this._meta=W("meltem-device-config-hub-card")}static{this.styles=[G,Y,j,Z,X,q,F,Pe]}static{this.properties={_selectedUnitKey:{state:!0},_hasSiblingListener:{state:!0},_pendingSwitch:{state:!0},_alignOpen:{state:!0},_alignRefKey:{state:!0},_alignIncludeSettings:{state:!0},_alignIncludeSchedule:{state:!0},_alignTargets:{state:!0},_actionError:{state:!0},_statusAnnouncement:{state:!0}}}updated(e){super.updated(e),this._outsidePointer.sync(this._alignOpen&&!this._bulkCopy.running,()=>this._closeAlignPanel(!1),t=>{let i=this.shadowRoot?.querySelector('.dc-align-anchor[data-menu="align"]');return!!(i&&t.includes(i))}),this._popoutPosition.sync(this._alignOpen,()=>[{panel:this.shadowRoot?.querySelector(".dc-align-panel"),preferredPlacement:"below"}])}connectedCallback(){super.connectedCallback();let e=this.ownerDocument?.defaultView??window;this._siblingReadyWindow!==e&&(this._siblingReadyWindow?.removeEventListener(H,this._onSiblingReady),e.addEventListener(H,this._onSiblingReady),this._siblingReadyWindow=e),this._probeSiblingListener()}disconnectedCallback(){this._siblingReadyWindow?.removeEventListener(H,this._onSiblingReady),this._siblingReadyWindow=null,this._bulkCopy.reset(),this._alignOpen=!1,this._pendingSwitch=null,this._outsidePointer.stop(),this._popoutPosition.stop(),this._escape.stop(),super.disconnectedCallback()}_normalizeConfig(e){return{type:R(e.type),entry_id:R(e.entry_id),show_header:K(e.show_header),room_navigation_enabled:K(e.room_navigation_enabled),language:R(e.language)}}_configResetAction(e,t,i){return i&&e.entry_id!==t.entry_id?"clear":super._configResetAction(e,t,i)}_wsParams(){let e={language:ee(this._widget.hass,this._config.language)};return this._config.entry_id&&(e.entry_id=this._config.entry_id),e}_onPayload(e){if(!e.found||e.units.length===0){this._selectedUnitKey=null,this._hasSiblingListener=!1,this._pendingSwitch=null,this._alignOpen=!1,this._alignRefKey=null,this._alignTargets=new Set,this._syncEscape();return}let t=U(e.units,this._selectedUnitKey);this._selectedUnitKey=t,this._pendingSwitch&&!$(e.units,this._pendingSwitch.toKey)&&(this._pendingSwitch=null),e.can_manage?!this._bulkCopy.running&&(e.gateway_connected===!1||e.units.length<2)&&(this._alignOpen=!1):(this._bulkCopy.reset(),this._alignOpen=!1);let i=U(e.units,this._alignRefKey??t);if(this._alignRefKey=i,this._alignTargets.size>0){let o=new Set(E(e.units,i).filter(d=>d.available).map(d=>d.key)),s=new Set;for(let d of this._alignTargets)o.has(d)&&s.add(d);s.size!==this._alignTargets.size&&(this._alignTargets=s)}this._probeSiblingListener(e),this._syncEscape()}_t(e,t){return _(v,this._lang(),e,t)}_common(e,t){return _(k,this._lang(),e,t)}_isBusy(){return this._bulkCopy.running}_syncEscape(){if(!(this._pendingSwitch!==null||this._alignOpen&&!this._bulkCopy.running)){this._escape.stop();return}this._escape.sync(!0,t=>{t.preventDefault(),this._pendingSwitch!==null?this._cancelPendingSwitch(this._pendingSwitch):this._closeAlignPanel(!0)})}_dispatchSelectUnit(e){let t=this.ownerDocument?.defaultView??window,i=new CustomEvent(B,{detail:e,bubbles:!0,composed:!0,cancelable:!0});return t.dispatchEvent(i),{prevented:i.defaultPrevented,handled:e.handled===!0}}_probeSiblingListener(e=this._widget.data){if(!this.isConnected||!e?.found||e.units.length===0)return this._hasSiblingListener=!1,!1;let i={unitKey:U(e.units,this._selectedUnitKey)??e.units[0].key,entryId:e.entry_id,force:!1,checkOnly:!0,handled:!1},o=this._dispatchSelectUnit(i),s=o.handled||o.prevented;return this._hasSiblingListener=s,s}_selectUnit(e,t){if(this._isBusy())return;let i=t.entry_id,o={unitKey:e.key,entryId:i,force:!1,checkOnly:!0,handled:!1},s=this._dispatchSelectUnit(o);if(this._hasSiblingListener=s.handled||s.prevented,s.prevented){let d=$(t.units,this._selectedUnitKey)??e,h=R(o.blockedByUnitName)??d.name;this._pendingSwitch={fromKey:d.key,fromName:h,toKey:e.key,toName:e.name,entryId:i},this._syncEscape(),S(this,[".dc-discard-cancel",".dc-discard-confirm"]);return}if(this._pendingSwitch=null,s.handled){this._dispatchSelectUnit({unitKey:e.key,entryId:i,force:!1,handled:!1}),this._selectedUnitKey=e.key,this._statusAnnouncement=this._t("selected_unit_hint",{unit:e.name}),this._syncEscape();return}this._selectedUnitKey=e.key,this._syncEscape(),this._config.room_navigation_enabled!==!1&&ne(e.room_path,this._config.room_navigation_enabled)?ie(e.room_path,{host:this}):e.entity_id&&te(this,e.entity_id)}_confirmDiscardAndSwitch(e){this._pendingSwitch=null,this._dispatchSelectUnit({unitKey:e.toKey,entryId:e.entryId,force:!0,handled:!1}),this._selectedUnitKey=e.toKey,this._statusAnnouncement=this._t("selected_unit_hint",{unit:e.toName}),this._syncEscape(),S(this,[`button.dc-row-btn[data-unit-key="${e.toKey}"]`,"button.dc-row-btn"])}_cancelPendingSwitch(e){this._pendingSwitch=null,this._syncEscape(),S(this,[`button.dc-row-btn[data-unit-key="${e.toKey}"]`,`button.dc-row-btn[data-unit-key="${e.fromKey}"]`,"button.dc-row-btn"])}_dismissActionError(){let e=!!this.shadowRoot?.activeElement?.closest(".dc-action-error");this._actionError=null,e&&S(this,[".dc-align-toggle","button.dc-row-btn"])}_allUnitsInitializing(e){return e.gateway_connected!==!1&&e.initializing===!0&&e.units.length>0&&e.units.every(t=>!t.available&&t.initializing===!0)}_toggleAlignPanel(e){if(this._alignOpen){this._closeAlignPanel(!1);return}if(e.gateway_connected===!1||this._allUnitsInitializing(e))return;let t=U(e.units,this._selectedUnitKey);this._alignRefKey=t,this._alignIncludeSettings=!0,this._alignIncludeSchedule=!0,this._alignTargets=new Set(E(e.units,t).filter(i=>i.available).map(i=>i.key)),this._actionError=null,this._alignOpen=!0,this._syncEscape(),S(this,`#${this._uid}-align-ref`)}_closeAlignPanel(e){this._alignOpen=!1,this._syncEscape(),e&&S(this,[".dc-align-toggle","button.dc-row-btn"])}_onAlignRefChange(e,t){this._alignRefKey=t,this._alignTargets=new Set(E(e.units,t).filter(i=>i.available).map(i=>i.key))}_toggleAlignTarget(e){let t=new Set(this._alignTargets);t.has(e)?t.delete(e):t.add(e),this._alignTargets=t}_cancelAlign(){this._bulkCopy.cancel()}async _runAlign(e){let t=this._widget.hass,i=$(e.units,this._alignRefKey);if(!t||!e.can_manage||e.gateway_connected===!1||!i||this._isBusy())return;let o=E(e.units,i.key).filter(u=>u.available&&this._alignTargets.has(u.key));if(o.length===0||!this._alignIncludeSettings&&!this._alignIncludeSchedule)return;let s=this._lang(),d=this._alignIncludeSettings,h=this._alignIncludeSchedule;this._actionError=null,this._syncEscape();let f=await this._bulkCopy.run(o,async(u,w)=>{this._statusAnnouncement=this._t("align_progress",{done:g(this._bulkCopy.currentStep,s),total:g(o.length,s)});let m=this._widget.hass;if(!m)return{...pe,cancelledMidStep:!0};let b=null;if(d){let l=await m.callWS(De(i.key,u.key,e.entry_id,s));if(b=he(l),h&&w.isCancelled())return{...b,cancelledMidStep:!0}}let x=null;if(h)try{let l=await m.callWS(Ee(i.key,u.key,e.entry_id,s));x=ge(l)}catch(l){throw b?new ve(l):l}return fe(b,x)});if(this._syncEscape(),f.outcome==="reset"||!this.isConnected)return;if(f.outcome==="error"){let u=me(f,s);this._actionError=u,A(u,{kind:"error",host:this,lang:s});return}let p=_e(f,s,{success:u=>u===1?this._t("toast_aligned_one",{unit:i.name}):this._t("toast_aligned",{count:g(u,s),unit:i.name}),cancelled:(u,w)=>this._t("toast_align_cancelled",{done:g(u,s),total:g(w,s)})});p&&(this._statusAnnouncement=p.message,(f.outcome==="success"||f.outcome==="partial_warnings")&&(this._alignOpen=!1),A(p.message,{kind:p.kind,host:this,lang:s})),this._widget.isSubscribed||this._widget.refresh()}_renderHeader(e){if(this._config.show_header===!1)return c;let t=this._lang(),i=e.units.length,o=e.units.some(u=>!u.available&&u.initializing!==!0),s=e.gateway_connected===!1,d=this._allUnitsInitializing(e),h=i===1?this._t("subtitle_units_one"):this._t("subtitle_units",{count:g(i,t)}),f=s?"error":d?"off":o?"warn":"primary",p=s?r`
          <span class="mv-chip is-compact is-error">
            <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
            <span>${this._common("gateway_offline")}</span>
          </span>
        `:d?r`
            <span class="mv-chip is-compact is-muted" title=${this._t("initializing_hint")}>
              <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
              <span>${this._common("initializing")}</span>
            </span>
          `:c;return de({icon:"mdi:tune-variant",badgeTone:f,title:this._t("title"),titleSuffix:r`<span class="mv-chip is-compact is-muted">${h}</span>`,heading:!0,trailing:p})}_renderAdminToolbar(e){if(!e.can_manage||e.units.length<2)return c;let t=this._isBusy(),i=e.gateway_connected===!1,o=this._allUnitsInitializing(e),s=i||o,d=i?this._t("gateway_offline_hint"):o?this._t("initializing_hint"):c,h=`${this._uid}-align-panel`;return r`
      <div class="dc-toolbar">
        <div class="dc-toolbar-actions">
          <div class="dc-align-anchor" data-menu="align">
            <button
              type="button"
              class="mv-btn-tonal dc-toolbar-btn dc-align-toggle ${this._alignOpen?"is-active":""}"
              ?disabled=${t||s}
              title=${d}
              aria-expanded=${this._alignOpen?"true":"false"}
              aria-controls=${this._alignOpen?h:c}
              @click=${()=>this._toggleAlignPanel(e)}
            >
              <ha-icon icon="mdi:content-copy" aria-hidden="true"></ha-icon>
              <span>${this._t("btn_align")}</span>
            </button>
            ${this._renderAlignPanel(e)}
          </div>
        </div>
      </div>
    `}_renderDiscardConfirmBar(){let e=this._pendingSwitch;if(!e)return c;let t=`${this._uid}-discard-prompt`;return r`
      <div
        class="mv-confirm-bar is-warn dc-discard-bar"
        role="region"
        aria-labelledby=${t}
        @keydown=${i=>{i.key==="Escape"&&!i.defaultPrevented&&(i.preventDefault(),this._cancelPendingSwitch(e))}}
      >
        <p id=${t} class="dc-confirm-text">
          ${this._t("discard_unsaved_prompt",{unit:e.fromName,target:e.toName})}
        </p>
        <div class="mv-confirm-actions">
          <button
            type="button"
            class="mv-btn-tonal dc-discard-cancel"
            @click=${()=>this._cancelPendingSwitch(e)}
          >
            <span>${this._common("cancel")}</span>
          </button>
          <button
            type="button"
            class="mv-btn-primary dc-discard-confirm"
            @click=${()=>this._confirmDiscardAndSwitch(e)}
          >
            <span>${this._t("discard_unsaved_confirm")}</span>
          </button>
        </div>
      </div>
    `}_renderAlignPanel(e){if(!this._alignOpen||!e.can_manage||e.units.length<2)return c;let t=this._lang(),i=$(e.units,this._alignRefKey)??e.units[0],o=E(e.units,i.key),s=o.filter(l=>l.available&&this._alignTargets.has(l.key)).length,d=this._alignIncludeSettings||this._alignIncludeSchedule,h=this._bulkCopy.running,f=this._bulkCopy.cancelling,p=!h&&e.gateway_connected!==!1&&d&&s>0,u=`${this._uid}-align-panel`,w=`${this._uid}-align-ref`,m=s===1?this._t("align_start_btn_one"):this._t("align_start_btn",{count:g(s,t)}),b=this._t("align_progress",{done:g(Math.max(1,this._bulkCopy.currentStep),t),total:g(Math.max(1,this._bulkCopy.total),t)}),x=this._alignIncludeSchedule&&o.some(l=>l.scheduleCompatibilityWarning);return r`
      <div id=${u} class="dc-align-panel" role="region" aria-label=${this._t("btn_align")}>
        <div class="dc-align-head">
          <h3 class="dc-align-title">
            ${this._t("align_panel_title",{unit:i.name})}
          </h3>
          <button
            type="button"
            class="mv-icon-btn dc-align-close"
            aria-label=${this._common("close")}
            title=${this._common("close")}
            ?disabled=${h}
            @click=${()=>this._closeAlignPanel(!0)}
          >
            <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
          </button>
        </div>

        <div class="dc-align-controls">
          <div class="dc-align-select-wrap">
            <label class="dc-align-label" for=${w}>${this._t("col_room")}</label>
            <select
              id=${w}
              class="mv-select dc-align-select"
              ?disabled=${h}
              .value=${i.key}
              @change=${l=>{let C=l.target.value;this._onAlignRefChange(e,C)}}
            >
              ${e.units.map(l=>r`
                  <option value=${l.key} ?selected=${l.key===i.key}>
                    ${l.name} (${l.profile_label})
                  </option>
                `)}
            </select>
          </div>

          <div class="dc-align-group">
            <span class="dc-align-label">${this._t("align_scope_label")}</span>
            <div class="dc-align-scopes" role="group" aria-label=${this._t("align_scope_label")}>
            <button
              type="button"
              class="mv-chip dc-scope-chip"
              aria-pressed=${this._alignIncludeSettings?"true":"false"}
              ?disabled=${h}
              @click=${()=>{this._alignIncludeSettings=!this._alignIncludeSettings}}
            >
              ${this._alignIncludeSettings?r`<ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>`:c}
              <span>${this._t("align_include_settings")}</span>
            </button>
            <button
              type="button"
              class="mv-chip dc-scope-chip"
              aria-pressed=${this._alignIncludeSchedule?"true":"false"}
              ?disabled=${h}
              @click=${()=>{this._alignIncludeSchedule=!this._alignIncludeSchedule}}
            >
              ${this._alignIncludeSchedule?r`<ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>`:c}
              <span>${this._t("align_include_schedule")}</span>
            </button>
          </div>
          </div>
        </div>

        <div class="dc-align-group">
          <span class="dc-align-label">${this._t("align_targets_label")}</span>
          <div class="dc-align-targets" role="group" aria-label=${this._t("align_targets_label")}>
          ${o.map(l=>{let C=l.available&&this._alignTargets.has(l.key),I=this._alignIncludeSchedule&&l.scheduleCompatibilityWarning;return r`
              <button
                type="button"
                class="mv-chip dc-target-chip"
                data-align-target=${l.key}
                aria-pressed=${C?"true":"false"}
                title=${I?this._t("align_compat_unit_tooltip",{profile:l.profileLabel}):c}
                ?disabled=${h||!l.available}
                @click=${()=>this._toggleAlignTarget(l.key)}
              >
                ${C?r`<ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>`:c}
                <span>${l.name}</span>
                ${I?r`
                        <ha-icon
                          class="dc-compat-icon"
                          icon="mdi:alert-outline"
                          aria-hidden="true"
                        ></ha-icon>
                        <span class="mv-sr-only">(${l.profileLabel})</span>
                      `:c}
                ${l.available?c:r`<span class="mv-sr-only">(${this._common("unavailable")})</span>`}
              </button>
            `})}
          </div>
          ${x?r`<p class="dc-compat-note">${this._t("align_compat_warning")}</p>`:c}
        </div>

        ${h?r`
                <div class="dc-align-progress-wrap">
                  <progress
                    class="dc-align-progress"
                    max=${Math.max(1,this._bulkCopy.total)}
                    value=${this._bulkCopy.done}
                    aria-label=${b}
                  ></progress>
                  <div class="dc-align-progress-row">
                    <p class="dc-align-progress-text">${b}</p>
                    <button
                      type="button"
                      class="mv-btn-tonal dc-align-cancel"
                      ?disabled=${f}
                      @click=${()=>this._cancelAlign()}
                    >
                      <span>${f?this._common("cancelling"):this._common("cancel")}</span>
                    </button>
                  </div>
                </div>
              `:r`
                <div class="dc-align-footer">
                  <button
                    type="button"
                    class="mv-btn-primary dc-align-start"
                    ?disabled=${!p}
                    @click=${()=>{this._runAlign(e)}}
                  >
                    <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
                    <span>${m}</span>
                  </button>
                </div>
              `}
      </div>
    `}_renderDataCellValue(e,t,i=!1){return r`
      <span class="dc-cell-value ${t?"":"is-muted"} ${i?"is-diff":""}">
        ${i?r`<span class="dc-diff-dot" aria-hidden="true"></span>`:c}
        <span>${e}</span>
        ${i?r`<span class="mv-sr-only"> (${this._t("diff_badge")})</span>`:c}
      </span>
    `}_renderScheduleCellValue(e,t=!1){let i=Se(e,this._lang()),o=se(i.tone);return r`
      <span class="dc-cell-value ${t?"is-diff":""}">
        ${t?r`<span class="dc-diff-dot" aria-hidden="true"></span>`:c}
        <span class="mv-chip is-compact${o}">${i.text}</span>
        ${t?r`<span class="mv-sr-only"> (${this._t("diff_badge")})</span>`:c}
      </span>
    `}_renderMatrixRow(e,t,i){let o=this._lang(),s=!this._isEmbedded()&&e.key===this._selectedUnitKey,d=Ce(e,o),h=ke(e,o),f=$e(e,o),p=Ie(e,o,t.gateway_connected===!1),u=this._isBusy(),w=!e.available&&e.initializing===!0&&t.gateway_connected!==!1,m=["dc-row"];s&&m.push("is-selected"),!e.available&&!w&&m.push("is-offline"),u&&m.push("is-busy");let b=ze=>{this._isBusy()||ze.target?.closest("button.dc-row-btn")||this._selectUnit(e,t)},x=z(e,"presets"),l=z(e,"intensive"),C=z(e,"schedule"),I=z(e,"standby"),P=this._t("diff_tooltip");return r`
      <tr
        class=${m.join(" ")}
        data-unit-key=${e.key}
        @click=${b}
      >
        <th scope="row" class="dc-room-cell">
          <div class="dc-room-stack">
            <button
              type="button"
              class="dc-row-btn"
              data-unit-key=${e.key}
              aria-pressed=${s?"true":"false"}
              aria-label=${this._t("row_select_aria",{unit:e.name})}
              ?disabled=${u}
              @click=${()=>this._selectUnit(e,t)}
            >
              <span class="dc-room-name">${e.name}</span>
              <ha-icon
                class="mv-drill-icon dc-row-chevron"
                icon="mdi:chevron-right"
                aria-hidden="true"
              ></ha-icon>
            </button>
            <div class="dc-room-meta">
              <span class="dc-profile-label">${e.profile_label}</span>
              ${e.differs_from_majority?r`
                      <span class="dc-diff-chip" title=${P}>
                        <span class="dc-diff-dot" aria-hidden="true"></span>
                        <span>${this._t("diff_badge")}</span>
                      </span>
                    `:c}
            </div>
          </div>
        </th>
        <td
          class="dc-cell ${x?"is-diff":""}"
          data-label=${i.presets}
          title=${x?P:c}
        >
          ${this._renderDataCellValue(d.text,d.synced,x)}
        </td>
        <td
          class="dc-cell ${l?"is-diff":""}"
          data-label=${i.intensive}
          title=${l?P:c}
        >
          ${this._renderDataCellValue(h.text,h.synced,l)}
        </td>
        <td
          class="dc-cell ${C?"is-diff":""}"
          data-label=${i.schedule}
          title=${C?P:c}
        >
          ${this._renderScheduleCellValue(e,C)}
        </td>
        <td
          class="dc-cell ${I?"is-diff":""}"
          data-label=${i.standby}
          title=${I?P:c}
        >
          ${this._renderDataCellValue(f.text,f.synced,I)}
        </td>
        <td class="dc-cell" data-label=${i.sync}>
          ${p.isOffline?r`<span class="mv-chip is-compact is-error">${p.text}</span>`:p.isInitializing?r`
                    <span class="mv-chip is-compact is-muted">
                      <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                      <span>${p.text}</span>
                    </span>
                  `:p.isMuted?r`<span class="dc-cell-value is-muted">${p.text}</span>`:r`
                      <span class="dc-sync-cell">
                        <ha-icon
                          class="dc-sync-icon ${p.isComplete?"is-complete":"is-pending"}"
                          icon=${p.isComplete?"mdi:check-circle-outline":"mdi:progress-clock"}
                          aria-hidden="true"
                        ></ha-icon>
                        <span>${p.text}</span>
                      </span>
                    `}
        </td>
      </tr>
    `}_renderMatrix(e){let t={room:this._t("col_room"),presets:this._t("col_presets"),intensive:this._t("col_intensive"),schedule:this._t("col_schedule"),standby:this._t("col_standby"),sync:this._t("col_sync")};return r`
      <div
        class="dc-table-wrap"
        tabindex="0"
        role="region"
        aria-label=${this._t("title")}
      >
        <table class="dc-table">
          <thead>
            <tr>
              <th scope="col">${t.room}</th>
              <th scope="col">${t.presets}</th>
              <th scope="col">${t.intensive}</th>
              <th scope="col">${t.schedule}</th>
              <th scope="col">${t.standby}</th>
              <th scope="col">${t.sync}</th>
            </tr>
          </thead>
          <tbody>
            ${e.units.map(i=>this._renderMatrixRow(i,e,t))}
          </tbody>
        </table>
      </div>
    `}_isEmbedded(){return this.hasAttribute("data-mv-embedded")}render(){let e=this._lang(),{data:t,loading:i,error:o}=this._widget;if(!t?.found)return ce({loading:i,hasData:!1,error:o,lang:e,skeletonHeights:[24,56,56,56],onRetry:this._widget.retry,emptyIcon:"mdi:tune-variant",errorFirst:!0});let s=$(t.units,this._selectedUnitKey),d=t.gateway_connected===!1,h=this._allUnitsInitializing(t),f=this._config.show_header===!1&&(d||h);return r`
      <ha-card>
        ${this._renderHeader(t)}
        <div class="dc-wrap">
          ${re(o,this._common("retry"),this._widget.retry,"dc-post-error")}
          ${O({content:this._actionError?oe(this._actionError,this._common("close"),()=>this._dismissActionError(),null):c,role:"alert",politeness:"assertive",extraClass:"dc-action-error"})}
          ${O({content:this._statusAnnouncement?r`<span class="mv-sr-only">${this._statusAnnouncement}</span>`:c,role:"status",politeness:"polite",extraClass:"dc-status-live"})}
          <div
            class="mv-alert-stack dc-offline-alert ${f?"":"is-empty"}"
            role="status"
            aria-live="polite"
          >
            ${f?d?N({severity:"error",icon:"mdi:lan-disconnect",title:this._common("gateway_offline"),detail:this._t("gateway_offline_hint")}):N({severity:"info",icon:"mdi:progress-clock",title:this._common("initializing"),detail:this._t("initializing_hint")}):c}
          </div>
          ${this._renderAdminToolbar(t)}
          ${this._renderDiscardConfirmBar()}
          ${t.units.length>0?this._renderMatrix(t):le(this._common("no_units"),"mdi:tune-variant")}
          ${(()=>{let p=xe(t.units);if(p<=0)return c;let u=p===1?this._t("diffs_count_one"):this._t("diffs_count",{count:g(p,e)});return r`
              <p class="dc-diff-legend">
                <span class="dc-diff-dot" aria-hidden="true"></span>
                <span><strong>${u}</strong> — ${this._t("diff_legend")}</span>
              </p>
            `})()}
          ${s&&this._hasSiblingListener&&!this._isEmbedded()?r`
                  <p class="dc-selected-hint">
                    <ha-icon icon="mdi:information-outline" aria-hidden="true"></ha-icon>
                    <span>${this._t("selected_unit_hint",{unit:s.name})}</span>
                  </p>
                `:c}
        </div>
      </ha-card>
    `}};export{Re as MeltemDeviceConfigHubCard};
