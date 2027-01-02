// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as oe}from"./chunk-KEK3GS4B.js";import{b as Y,c as q,j as $,k as U,l as ee}from"./chunk-TBT4MAD4.js";import{B as F,C as j,H as y,K as I,_ as Z,aa as m,b as N,ba as P,c,ca as X,da as J,ea as Q,f as h,ha as w,pa as te,ra as z,t as L,ua as ne,va as ie,w as V,wa as ae,x as B,xa as se,y as W,ya as le,z as G,za as H}from"./chunk-NQ2CIAPB.js";import{d as O}from"./chunk-AVGWQHU4.js";import{B as M,C as D,e as T,g as A,l as d,w as K,z as S}from"./chunk-PJFY7XH3.js";var b={en:{title:"Device settings & schedules",subtitle_units:"{count} configured units",subtitle_units_one:"1 configured unit",col_room:"Room",col_presets:"Low / Med / High",col_intensive:"Intensive",col_schedule:"Schedule",col_standby:"Standby / Buzzer",col_sync:"Sync status",diff_badge:"Differs",diff_tooltip:"Differs from the majority of other units",diff_legend:"Highlighted values differ from the majority of your other units \u2014 use \u201CAlign to reference\u201D to unify them.",all_aligned:"All rooms aligned",diffs_count:"{count} rooms differ",diffs_count_one:"1 room differs",schedule_active_count:"On \xB7 {count} pts",schedule_inactive_count:"Off \xB7 {count} pts",schedule_unsynced:"Not synced",standby_flaps_on:"Flaps closed",standby_flaps_off:"Flaps open",buzzer_on:"Buzzer on",buzzer_off:"Buzzer off",sync_counts:"{synced}/{total}",btn_align:"Copy settings",align_panel_title:"Copy from {unit} to other rooms",align_scope_label:"What to copy",align_targets_label:"Copy to rooms",align_include_settings:"Device settings",align_include_schedule:"Weekly schedule",align_start_btn:"Copy to {count} rooms",align_start_btn_one:"Copy to 1 room",align_progress:"Copying to unit {done} of {total}\u2026",toast_aligned:"Copied from {unit} to {count} rooms",toast_aligned_one:"Copied from {unit} to 1 room",toast_align_cancelled:"Copying cancelled after {done} of {total} rooms",discard_unsaved_prompt:"Discard unsaved changes on {unit} and switch to {target}?",discard_unsaved_confirm:"Discard & switch",selected_unit_hint:"Showing settings and schedule below for {unit}",row_select_aria:"Select {unit} to view settings and schedule",gateway_offline_hint:"Meltem gateway is disconnected \u2014 copying settings requires a connection.",initializing_hint:"Initial startup warmup is still running \u2014 wait briefly before copying settings."},de:{title:"Ger\xE4teeinstellungen & Zeitprogramme",subtitle_units:"{count} eingerichtete Ger\xE4te",subtitle_units_one:"1 eingerichtetes Ger\xE4t",col_room:"Raum",col_presets:"Niedrig / Mittel / Hoch",col_intensive:"Intensiv",col_schedule:"Zeitprogramm",col_standby:"Standby / Summer",col_sync:"Sync-Status",diff_badge:"Abweichend",diff_tooltip:"Weicht von der Mehrheit der \xFCbrigen Ger\xE4te ab",diff_legend:"Gelb markierte Werte weichen von der Mehrheit der \xFCbrigen Ger\xE4te ab \u2013 \xFCber \u201EAn Referenz angleichen\u201C lassen sie sich vereinheitlichen.",all_aligned:"Alle R\xE4ume einheitlich",diffs_count:"{count} R\xE4ume weichen ab",diffs_count_one:"1 Raum weicht ab",schedule_active_count:"Ein \xB7 {count}\xA0Pkt.",schedule_inactive_count:"Aus \xB7 {count}\xA0Pkt.",schedule_unsynced:"Nicht synchronisiert",standby_flaps_on:"Klappen zu",standby_flaps_off:"Klappen auf",buzzer_on:"Summer ein",buzzer_off:"Summer aus",sync_counts:"{synced}/{total}",btn_align:"Einstellungen kopieren",align_panel_title:"Von {unit} auf andere R\xE4ume kopieren",align_scope_label:"Was kopieren",align_targets_label:"Auf welche R\xE4ume",align_include_settings:"Ger\xE4teeinstellungen",align_include_schedule:"Wochenzeitprogramm",align_start_btn:"Auf {count} R\xE4ume kopieren",align_start_btn_one:"Auf 1 Raum kopieren",align_progress:"Kopiere auf Ger\xE4t {done} von {total}\u2026",toast_aligned:"Von {unit} auf {count} R\xE4ume kopiert",toast_aligned_one:"Von {unit} auf 1 Raum kopiert",toast_align_cancelled:"Kopieren nach {done} von {total} R\xE4umen abgebrochen",discard_unsaved_prompt:"Ungespeicherte \xC4nderungen f\xFCr {unit} verwerfen und zu {target} wechseln?",discard_unsaved_confirm:"Verwerfen & wechseln",selected_unit_hint:"Unten angezeigt: Einstellungen und Zeitprogramm f\xFCr {unit}",row_select_aria:"{unit} ausw\xE4hlen, um Einstellungen und Zeitprogramm anzuzeigen",gateway_offline_hint:"Meltem-Gateway ist getrennt \u2013 zum Kopieren ist eine Verbindung erforderlich.",initializing_hint:"Erst-Initialisierung l\xE4uft noch \u2013 vor dem Kopieren kurz warten."}};var ve={s_plain:0,ii_plain:0,s_f:1,ii_f:1,s_fc:2,ii_fc:2,ii_fc_voc:2};function v(i){return typeof i=="number"&&Number.isFinite(i)?Math.round(i):null}function ce(i){return A(i)?"Min.":"min"}function R(i,a){return i.length===0?null:typeof a=="string"&&a.trim().length>0&&i.some(e=>e.key===a)?a:i[0].key}function x(i,a){return typeof a!="string"||!a?null:i.find(e=>e.key===a)??null}function de(i,a){let e=v(i.low_airflow),t=v(i.medium_airflow),n=v(i.high_airflow);if(e===null&&t===null&&n===null)return{text:"\u2014",synced:!1};let l=P(y,a);return{text:`${[e,t,n].map(o=>o===null?"\u2014":d(o,a)).join(" / ")}\xA0${l.m3h_unit}`,synced:!0}}function ue(i,a){let e=v(i.intensive_airflow),t=v(i.intensive_duration);if(e===null&&t===null)return{text:"\u2014",synced:!1};let n=P(y,a),l=ce(a),s=[];return e!==null&&s.push(`${d(e,a)}\xA0${n.m3h_unit}`),t!==null&&s.push(`${d(t,a)}\xA0${l}`),{text:s.join(" \xB7 "),synced:!0}}function ge(i,a){if(!i.schedule_synced)return{text:m(b,a,"schedule_unsynced"),tone:"muted",synced:!1};let e=Math.max(0,v(i.schedule_count)??0),t=i.time_program_active===!0;return{text:m(b,a,t?"schedule_active_count":"schedule_inactive_count",{count:d(e,a)}),tone:t?"ok":"muted",synced:!0}}function he(i,a){let e=[];if(typeof i.standby_close_flaps=="boolean"&&e.push(m(b,a,i.standby_close_flaps?"standby_flaps_on":"standby_flaps_off")),typeof i.filter_buzzer_enabled=="boolean"&&e.push(m(b,a,i.filter_buzzer_enabled?"buzzer_on":"buzzer_off")),e.length===0){let t=v(i.standby_pause_time);t!==null&&e.push(`${d(t,a)}\xA0${ce(a)}`)}return e.length===0?{text:"\u2014",synced:!1}:{text:e.join(" \xB7 "),synced:!0}}function pe(i,a,e=!1){let t=Math.max(0,v(i.synced_tag_count)??0),n=Math.max(0,v(i.total_tag_count)??0),l=n>0&&t>=n;return i.available?n===0?{text:"\u2014",isComplete:!1,isOffline:!1}:{text:m(b,a,"sync_counts",{synced:d(t,a),total:d(n,a)}),isComplete:l,isOffline:!1}:e?{text:n>0?m(b,a,"sync_counts",{synced:d(t,a),total:d(n,a)}):"\u2014",isComplete:!1,isOffline:!1,isMuted:!0}:i.initializing===!0?{text:m(y,a,"initializing"),isComplete:!1,isOffline:!1,isInitializing:!0,isMuted:!0}:{text:m(y,a,"unavailable"),isComplete:!1,isOffline:!0}}function re(i){return T(ve,i)??0}function ye(i,a){return re(i)>re(a)}function k(i,a){let e=x(i,a);if(!e)return[];let t=[];for(let n of i)n.key!==e.key&&t.push({key:n.key,name:n.name,profile:n.profile,profileLabel:n.profile_label,available:n.available,scheduleCompatibilityWarning:ye(e.profile,n.profile)});return t}function _e(i,a,e,t){let n={type:S.copyDeviceSettings,source_unit:i,target_units:[a],language:t};return e&&(n.entry_id=e),n}function fe(i,a,e,t){let n={type:S.copySchedule,source_unit:i,target_units:[a],language:t};return e&&(n.entry_id=e),n}var me=N`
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
    padding: 8px 10px;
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
    padding: 10px;
    border-block-end: 1px solid var(--mv-divider);
    vertical-align: middle;
    text-align: start;
    font-weight: 400;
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
    overflow-wrap: anywhere;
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

  .dc-cell-value {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-variant-numeric: tabular-nums;
    font-weight: 500;
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
    max-width: 100%;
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

  @container (max-width: 579px) {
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

    @container (max-width: 579px) {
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
`;var we=0,be=class extends ee{constructor(){super({subscribeType:S.subscribeDeviceConfigHub,fallbackType:S.deviceConfigHub,initialConfig:{}});this._uid=`dc${++we}`;this._opGen=0;this._alignCancelled=!1;this._siblingReadyWindow=null;this._onSiblingReady=()=>{this._probeSiblingListener()};this._selectedUnitKey=null,this._hasSiblingListener=!1,this._pendingSwitch=null,this._alignOpen=!1,this._alignRefKey=null,this._alignIncludeSettings=!0,this._alignIncludeSchedule=!0,this._alignTargets=new Set,this._alignRunning=!1,this._alignDone=0,this._alignTotal=0,this._actionError=null,this._statusAnnouncement="",this._escape=new Y(this),this._outsidePointer=new q(this),this._popoutPosition=new oe(this)}static{this._meta=O("meltem-device-config-hub-card")}static{this.styles=[V,W,B,G,j,F,L,me]}static{this.properties={_selectedUnitKey:{state:!0},_hasSiblingListener:{state:!0},_pendingSwitch:{state:!0},_alignOpen:{state:!0},_alignRefKey:{state:!0},_alignIncludeSettings:{state:!0},_alignIncludeSchedule:{state:!0},_alignTargets:{state:!0},_alignRunning:{state:!0},_alignDone:{state:!0},_alignTotal:{state:!0},_actionError:{state:!0},_statusAnnouncement:{state:!0}}}updated(e){super.updated(e),this._outsidePointer.sync(this._alignOpen&&!this._alignRunning,()=>this._closeAlignPanel(!1),t=>{let n=this.shadowRoot?.querySelector('.dc-align-anchor[data-menu="align"]');return!!(n&&t.includes(n))}),this._popoutPosition.sync(this._alignOpen,()=>[{panel:this.shadowRoot?.querySelector(".dc-align-panel"),preferredPlacement:"below"}])}connectedCallback(){super.connectedCallback();let e=this.ownerDocument?.defaultView??window;this._siblingReadyWindow!==e&&(this._siblingReadyWindow?.removeEventListener(D,this._onSiblingReady),e.addEventListener(D,this._onSiblingReady),this._siblingReadyWindow=e),this._probeSiblingListener()}disconnectedCallback(){this._siblingReadyWindow?.removeEventListener(D,this._onSiblingReady),this._siblingReadyWindow=null,this._opGen+=1,this._alignCancelled=!0,this._alignRunning=!1,this._alignOpen=!1,this._pendingSwitch=null,this._outsidePointer.stop(),this._popoutPosition.stop(),this._escape.stop(),super.disconnectedCallback()}_normalizeConfig(e){return{type:$(e.type),entry_id:$(e.entry_id),show_header:U(e.show_header),room_navigation_enabled:U(e.room_navigation_enabled),language:$(e.language)}}_configResetAction(e,t,n){return n&&e.entry_id!==t.entry_id?"clear":super._configResetAction(e,t,n)}_wsParams(){let e={language:Z(this._widget.hass,this._config.language)};return this._config.entry_id&&(e.entry_id=this._config.entry_id),e}_onPayload(e){if(!e.found||e.units.length===0){this._selectedUnitKey=null,this._hasSiblingListener=!1,this._pendingSwitch=null,this._alignOpen=!1,this._alignRefKey=null,this._alignTargets=new Set,this._syncEscape();return}let t=R(e.units,this._selectedUnitKey);this._selectedUnitKey=t,this._pendingSwitch&&!x(e.units,this._pendingSwitch.toKey)&&(this._pendingSwitch=null),(!e.can_manage||!this._alignRunning&&(e.gateway_connected===!1||e.units.length<2))&&(this._alignOpen=!1);let n=R(e.units,this._alignRefKey??t);if(this._alignRefKey=n,this._alignTargets.size>0){let l=new Set(k(e.units,n).filter(o=>o.available).map(o=>o.key)),s=new Set;for(let o of this._alignTargets)l.has(o)&&s.add(o);s.size!==this._alignTargets.size&&(this._alignTargets=s)}this._probeSiblingListener(e),this._syncEscape()}_t(e,t){return m(b,this._lang(),e,t)}_common(e,t){return m(y,this._lang(),e,t)}_isBusy(){return this._alignRunning}_syncEscape(){if(!(this._pendingSwitch!==null||this._alignOpen&&!this._alignRunning)){this._escape.stop();return}this._escape.sync(!0,t=>{t.preventDefault(),this._pendingSwitch!==null?this._cancelPendingSwitch(this._pendingSwitch):this._closeAlignPanel(!0)})}_dispatchSelectUnit(e){let t=this.ownerDocument?.defaultView??window,n=new CustomEvent(M,{detail:e,bubbles:!0,composed:!0,cancelable:!0});return t.dispatchEvent(n),{prevented:n.defaultPrevented,handled:e.handled===!0}}_probeSiblingListener(e=this._widget.data){if(!this.isConnected||!e?.found||e.units.length===0)return this._hasSiblingListener=!1,!1;let n={unitKey:R(e.units,this._selectedUnitKey)??e.units[0].key,entryId:e.entry_id,force:!1,checkOnly:!0,handled:!1},l=this._dispatchSelectUnit(n),s=l.handled||l.prevented;return this._hasSiblingListener=s,s}_selectUnit(e,t){if(this._isBusy())return;let n=t.entry_id,l={unitKey:e.key,entryId:n,force:!1,checkOnly:!0,handled:!1},s=this._dispatchSelectUnit(l);if(this._hasSiblingListener=s.handled||s.prevented,s.prevented){let o=x(t.units,this._selectedUnitKey)??e,_=$(l.blockedByUnitName)??o.name;this._pendingSwitch={fromKey:o.key,fromName:_,toKey:e.key,toName:e.name,entryId:n},this._syncEscape(),w(this,[".dc-discard-cancel",".dc-discard-confirm"]);return}if(this._pendingSwitch=null,s.handled){this._dispatchSelectUnit({unitKey:e.key,entryId:n,force:!1,handled:!1}),this._selectedUnitKey=e.key,this._statusAnnouncement=this._t("selected_unit_hint",{unit:e.name}),this._syncEscape();return}this._selectedUnitKey=e.key,this._syncEscape(),this._config.room_navigation_enabled!==!1&&Q(e.room_path,this._config.room_navigation_enabled)?J(e.room_path,{host:this}):e.entity_id&&X(this,e.entity_id)}_confirmDiscardAndSwitch(e){this._pendingSwitch=null,this._dispatchSelectUnit({unitKey:e.toKey,entryId:e.entryId,force:!0,handled:!1}),this._selectedUnitKey=e.toKey,this._statusAnnouncement=this._t("selected_unit_hint",{unit:e.toName}),this._syncEscape(),w(this,[`button.dc-row-btn[data-unit-key="${e.toKey}"]`,"button.dc-row-btn"])}_cancelPendingSwitch(e){this._pendingSwitch=null,this._syncEscape(),w(this,[`button.dc-row-btn[data-unit-key="${e.toKey}"]`,`button.dc-row-btn[data-unit-key="${e.fromKey}"]`,"button.dc-row-btn"])}_dismissActionError(){let e=!!this.shadowRoot?.activeElement?.closest(".dc-action-error");this._actionError=null,e&&w(this,[".dc-align-toggle","button.dc-row-btn"])}_allUnitsInitializing(e){return e.gateway_connected!==!1&&e.initializing===!0&&e.units.length>0&&e.units.every(t=>!t.available&&t.initializing===!0)}_toggleAlignPanel(e){if(this._alignOpen){this._closeAlignPanel(!1);return}if(e.gateway_connected===!1||this._allUnitsInitializing(e))return;let t=R(e.units,this._selectedUnitKey);this._alignRefKey=t,this._alignIncludeSettings=!0,this._alignIncludeSchedule=!0,this._alignTargets=new Set(k(e.units,t).filter(n=>n.available).map(n=>n.key)),this._actionError=null,this._alignOpen=!0,this._syncEscape(),w(this,`#${this._uid}-align-ref`)}_closeAlignPanel(e){this._alignOpen=!1,this._syncEscape(),e&&w(this,[".dc-align-toggle","button.dc-row-btn"])}_onAlignRefChange(e,t){this._alignRefKey=t,this._alignTargets=new Set(k(e.units,t).filter(n=>n.available).map(n=>n.key))}_toggleAlignTarget(e){let t=new Set(this._alignTargets);t.has(e)?t.delete(e):t.add(e),this._alignTargets=t}_cancelAlign(){this._alignCancelled=!0}async _runAlign(e){let t=this._widget.hass,n=x(e.units,this._alignRefKey);if(!t||!e.can_manage||e.gateway_connected===!1||!n||this._isBusy())return;let l=k(e.units,n.key).filter(g=>g.available&&this._alignTargets.has(g.key));if(l.length===0||!this._alignIncludeSettings&&!this._alignIncludeSchedule)return;let s=this._lang(),o=++this._opGen;this._alignCancelled=!1,this._alignRunning=!0,this._alignDone=0,this._alignTotal=l.length,this._actionError=null,this._syncEscape();let _=this._alignIncludeSettings,f=this._alignIncludeSchedule,u=()=>o!==this._opGen||!this.isConnected,p=0;try{for(let g of l){if(this._alignCancelled||u())break;if(this._statusAnnouncement=this._t("align_progress",{done:d(p+1,s),total:d(l.length,s)}),_){if(await t.callWS(_e(n.key,g.key,e.entry_id,s)),u())return;if(f&&this._alignCancelled)break}if(f&&(await t.callWS(fe(n.key,g.key,e.entry_id,s)),u()))return;p+=1,this._alignDone=p}if(u())return;if(this._alignCancelled&&p<l.length){let g=this._t("toast_align_cancelled",{done:d(p,s),total:d(l.length,s)});this._statusAnnouncement=g,I(g,{kind:"info",host:this,lang:s})}else{let g=p===1?this._t("toast_aligned_one",{unit:n.name}):this._t("toast_aligned",{count:d(p,s),unit:n.name});this._statusAnnouncement=g,this._alignOpen=!1,I(g,{kind:"success",host:this,lang:s})}this._widget.isSubscribed||this._widget.refresh()}catch(g){if(o!==this._opGen||!this.isConnected)return;let r=K(g,void 0,s);this._actionError=r,I(r,{kind:"error",host:this,lang:s})}finally{o===this._opGen&&(this._alignRunning=!1,this._alignCancelled=!1,this._syncEscape())}}_renderHeader(e){if(this._config.show_header===!1)return h;let t=this._lang(),n=e.units.length,l=e.units.some(p=>!p.available&&p.initializing!==!0),s=e.gateway_connected===!1,o=this._allUnitsInitializing(e),_=n===1?this._t("subtitle_units_one"):this._t("subtitle_units",{count:d(n,t)}),f=s?"error":o?"off":l?"warn":"primary",u=s?c`
          <span class="mv-chip is-compact is-error">
            <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
            <span>${this._common("gateway_offline")}</span>
          </span>
        `:o?c`
            <span class="mv-chip is-compact is-muted" title=${this._t("initializing_hint")}>
              <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
              <span>${this._common("initializing")}</span>
            </span>
          `:h;return le({icon:"mdi:tune-variant",badgeTone:f,title:this._t("title"),titleSuffix:c`<span class="mv-chip is-compact is-muted">${_}</span>`,heading:!0,trailing:u})}_renderAdminToolbar(e){if(!e.can_manage||e.units.length<2)return h;let t=this._isBusy(),n=e.gateway_connected===!1,l=this._allUnitsInitializing(e),s=n||l,o=n?this._t("gateway_offline_hint"):l?this._t("initializing_hint"):h,_=`${this._uid}-align-panel`;return c`
      <div class="dc-toolbar">
        <div class="dc-toolbar-actions">
          <div class="dc-align-anchor" data-menu="align">
            <button
              type="button"
              class="mv-btn-tonal dc-toolbar-btn dc-align-toggle ${this._alignOpen?"is-active":""}"
              ?disabled=${t||s}
              title=${o}
              aria-expanded=${this._alignOpen?"true":"false"}
              aria-controls=${this._alignOpen?_:h}
              @click=${()=>this._toggleAlignPanel(e)}
            >
              <ha-icon icon="mdi:content-copy" aria-hidden="true"></ha-icon>
              <span>${this._t("btn_align")}</span>
            </button>
            ${this._renderAlignPanel(e)}
          </div>
        </div>
      </div>
    `}_renderDiscardConfirmBar(){let e=this._pendingSwitch;if(!e)return h;let t=`${this._uid}-discard-prompt`;return c`
      <div
        class="mv-confirm-bar is-warn dc-discard-bar"
        role="region"
        aria-labelledby=${t}
        @keydown=${n=>{n.key==="Escape"&&!n.defaultPrevented&&(n.preventDefault(),this._cancelPendingSwitch(e))}}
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
    `}_renderAlignPanel(e){if(!this._alignOpen||!e.can_manage||e.units.length<2)return h;let t=this._lang(),n=x(e.units,this._alignRefKey)??e.units[0],l=k(e.units,n.key),s=l.filter(r=>r.available&&this._alignTargets.has(r.key)).length,o=this._alignIncludeSettings||this._alignIncludeSchedule,_=!this._alignRunning&&e.gateway_connected!==!1&&o&&s>0,f=`${this._uid}-align-panel`,u=`${this._uid}-align-ref`,p=s===1?this._t("align_start_btn_one"):this._t("align_start_btn",{count:d(s,t)}),g=this._t("align_progress",{done:d(Math.min(this._alignDone+1,Math.max(1,this._alignTotal)),t),total:d(Math.max(1,this._alignTotal),t)});return c`
      <div id=${f} class="dc-align-panel" role="region" aria-label=${this._t("btn_align")}>
        <div class="dc-align-head">
          <h3 class="dc-align-title">
            ${this._t("align_panel_title",{unit:n.name})}
          </h3>
          <button
            type="button"
            class="mv-icon-btn dc-align-close"
            aria-label=${this._common("close")}
            title=${this._common("close")}
            ?disabled=${this._alignRunning}
            @click=${()=>this._closeAlignPanel(!0)}
          >
            <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
          </button>
        </div>

        <div class="dc-align-controls">
          <div class="dc-align-select-wrap">
            <label class="dc-align-label" for=${u}>${this._t("col_room")}</label>
            <select
              id=${u}
              class="mv-select dc-align-select"
              ?disabled=${this._alignRunning}
              .value=${n.key}
              @change=${r=>{let C=r.target.value;this._onAlignRefChange(e,C)}}
            >
              ${e.units.map(r=>c`
                  <option value=${r.key} ?selected=${r.key===n.key}>
                    ${r.name} (${r.profile_label})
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
              ?disabled=${this._alignRunning}
              @click=${()=>{this._alignIncludeSettings=!this._alignIncludeSettings}}
            >
              ${this._alignIncludeSettings?c`<ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>`:h}
              <span>${this._t("align_include_settings")}</span>
            </button>
            <button
              type="button"
              class="mv-chip dc-scope-chip"
              aria-pressed=${this._alignIncludeSchedule?"true":"false"}
              ?disabled=${this._alignRunning}
              @click=${()=>{this._alignIncludeSchedule=!this._alignIncludeSchedule}}
            >
              ${this._alignIncludeSchedule?c`<ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>`:h}
              <span>${this._t("align_include_schedule")}</span>
            </button>
          </div>
          </div>
        </div>

        <div class="dc-align-group">
          <span class="dc-align-label">${this._t("align_targets_label")}</span>
          <div class="dc-align-targets" role="group" aria-label=${this._t("align_targets_label")}>
          ${l.map(r=>{let C=r.available&&this._alignTargets.has(r.key),E=this._alignIncludeSchedule&&r.scheduleCompatibilityWarning;return c`
              <button
                type="button"
                class="mv-chip dc-target-chip"
                data-align-target=${r.key}
                aria-pressed=${C?"true":"false"}
                ?disabled=${this._alignRunning||!r.available}
                @click=${()=>this._toggleAlignTarget(r.key)}
              >
                ${C?c`<ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>`:h}
                <span>${r.name}</span>
                ${E?c`
                        <ha-icon
                          class="dc-compat-icon"
                          icon="mdi:alert-outline"
                          aria-hidden="true"
                        ></ha-icon>
                        <span class="mv-sr-only">(${r.profileLabel})</span>
                      `:h}
                ${r.available?h:c`<span class="mv-sr-only">(${this._common("unavailable")})</span>`}
              </button>
            `})}
          </div>
        </div>

        ${this._alignRunning?c`
                <div class="dc-align-progress-wrap">
                  <progress
                    class="dc-align-progress"
                    max=${Math.max(1,this._alignTotal)}
                    value=${this._alignDone}
                    aria-label=${g}
                  ></progress>
                  <div class="dc-align-progress-row">
                    <p class="dc-align-progress-text">${g}</p>
                    <button
                      type="button"
                      class="mv-btn-tonal dc-align-cancel"
                      @click=${()=>this._cancelAlign()}
                    >
                      <span>${this._common("cancel")}</span>
                    </button>
                  </div>
                </div>
              `:c`
                <div class="dc-align-footer">
                  <button
                    type="button"
                    class="mv-btn-primary dc-align-start"
                    ?disabled=${!_}
                    @click=${()=>{this._runAlign(e)}}
                  >
                    <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
                    <span>${p}</span>
                  </button>
                </div>
              `}
      </div>
    `}_renderDataCellValue(e,t){return c`
      <span class="dc-cell-value ${t?"":"is-muted"}">${e}</span>
    `}_renderScheduleCellValue(e){let t=ge(e,this._lang()),n=te(t.tone);return c`
      <span class="mv-chip is-compact${n}">${t.text}</span>
    `}_renderMatrixRow(e,t,n){let l=this._lang(),s=!this._isEmbedded()&&e.key===this._selectedUnitKey,o=de(e,l),_=ue(e,l),f=he(e,l),u=pe(e,l,t.gateway_connected===!1),p=this._isBusy(),g=!e.available&&e.initializing===!0&&t.gateway_connected!==!1,r=["dc-row"];s&&r.push("is-selected"),!e.available&&!g&&r.push("is-offline"),p&&r.push("is-busy");let C=E=>{this._isBusy()||E.target?.closest("button.dc-row-btn")||this._selectUnit(e,t)};return c`
      <tr
        class=${r.join(" ")}
        data-unit-key=${e.key}
        @click=${C}
      >
        <th scope="row" class="dc-room-cell">
          <div class="dc-room-stack">
            <button
              type="button"
              class="dc-row-btn"
              data-unit-key=${e.key}
              aria-pressed=${s?"true":"false"}
              aria-label=${this._t("row_select_aria",{unit:e.name})}
              ?disabled=${p}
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
            </div>
          </div>
        </th>
        <td class="dc-cell" data-label=${n.presets}>
          ${this._renderDataCellValue(o.text,o.synced)}
        </td>
        <td class="dc-cell" data-label=${n.intensive}>
          ${this._renderDataCellValue(_.text,_.synced)}
        </td>
        <td class="dc-cell" data-label=${n.schedule}>
          ${this._renderScheduleCellValue(e)}
        </td>
        <td class="dc-cell" data-label=${n.standby}>
          ${this._renderDataCellValue(f.text,f.synced)}
        </td>
        <td class="dc-cell" data-label=${n.sync}>
          ${u.isOffline?c`<span class="mv-chip is-compact is-error">${u.text}</span>`:u.isInitializing?c`
                    <span class="mv-chip is-compact is-muted">
                      <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                      <span>${u.text}</span>
                    </span>
                  `:u.isMuted?c`<span class="dc-cell-value is-muted">${u.text}</span>`:c`
                      <span class="dc-sync-cell">
                        <ha-icon
                          class="dc-sync-icon ${u.isComplete?"is-complete":"is-pending"}"
                          icon=${u.isComplete?"mdi:check-circle-outline":"mdi:progress-clock"}
                          aria-hidden="true"
                        ></ha-icon>
                        <span>${u.text}</span>
                      </span>
                    `}
        </td>
      </tr>
    `}_renderMatrix(e){let t={room:this._t("col_room"),presets:this._t("col_presets"),intensive:this._t("col_intensive"),schedule:this._t("col_schedule"),standby:this._t("col_standby"),sync:this._t("col_sync")};return c`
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
            ${e.units.map(n=>this._renderMatrixRow(n,e,t))}
          </tbody>
        </table>
      </div>
    `}_isEmbedded(){return this.hasAttribute("data-mv-embedded")}render(){let e=this._lang(),{data:t,loading:n,error:l}=this._widget;if(!t?.found)return se({loading:n,hasData:!1,error:l,lang:e,skeletonHeights:[24,56,56,56],onRetry:this._widget.retry,emptyIcon:"mdi:tune-variant",errorFirst:!0});let s=x(t.units,this._selectedUnitKey),o=t.gateway_connected===!1,_=this._allUnitsInitializing(t),f=this._config.show_header===!1&&(o||_);return c`
      <ha-card>
        ${this._renderHeader(t)}
        <div class="dc-wrap">
          ${ie(l,this._common("retry"),this._widget.retry,"dc-post-error")}
          ${z({content:this._actionError?ne(this._actionError,this._common("close"),()=>this._dismissActionError(),null):h,role:"alert",politeness:"assertive",extraClass:"dc-action-error"})}
          ${z({content:this._statusAnnouncement?c`<span class="mv-sr-only">${this._statusAnnouncement}</span>`:h,role:"status",politeness:"polite",extraClass:"dc-status-live"})}
          <div
            class="mv-alert-stack dc-offline-alert ${f?"":"is-empty"}"
            role="status"
            aria-live="polite"
          >
            ${f?o?H({severity:"error",icon:"mdi:lan-disconnect",title:this._common("gateway_offline"),detail:this._t("gateway_offline_hint")}):H({severity:"info",icon:"mdi:progress-clock",title:this._common("initializing"),detail:this._t("initializing_hint")}):h}
          </div>
          ${this._renderAdminToolbar(t)}
          ${this._renderDiscardConfirmBar()}
          ${t.units.length>0?this._renderMatrix(t):ae(this._common("no_units"),"mdi:tune-variant")}
          ${s&&this._hasSiblingListener&&!this._isEmbedded()?c`
                  <p class="dc-selected-hint">
                    <ha-icon icon="mdi:information-outline" aria-hidden="true"></ha-icon>
                    <span>${this._t("selected_unit_hint",{unit:s.name})}</span>
                  </p>
                `:h}
        </div>
      </ha-card>
    `}};export{be as MeltemDeviceConfigHubCard};
