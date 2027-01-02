// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as Le,b as Oe}from"./chunk-CM3LMAZH.js";import{a as Pe}from"./chunk-A4F73CEU.js";import"./chunk-RJHOW76G.js";import{j as K,k as B,l as j}from"./chunk-I7B7RMVY.js";import{Aa as He,C as Se,H as Re,K as A,L as Me,V as Fe,aa as U,b as me,c as s,ca as S,e as he,ea as Te,f,fa as Ee,ga as Ae,h as pe,ha as C,i as _e,j as ge,k as $,l as b,m as ve,n as be,o as E,ra as Ce,s as ye,ua as ze,va as W,w as xe,wa as Ie,x as ke,xa as De,y as we,ya as Y,z as $e,za as Ge}from"./chunk-EXCYIKYG.js";import{d as fe}from"./chunk-6DAAAUC2.js";import{a as M,c as w,d as le,e as O,f as P,j as de,l as x,n as ce,t as N,w as ue,z as T}from"./chunk-ESRFGHRV.js";var Ne=(n,c,e)=>{let t=new Map;for(let i=c;i<=e;i++)t.set(n[i],i);return t},Ue=_e(class extends ge{constructor(n){if(super(n),n.type!==pe.CHILD)throw Error("repeat() can only be used in text expressions")}dt(n,c,e){let t;e===void 0?e=c:c!==void 0&&(t=c);let i=[],r=[],a=0;for(let o of n)i[a]=t?t(o,a):a,r[a]=e(o,a),a++;return{values:r,keys:i}}render(n,c,e){return this.dt(n,c,e).values}update(n,[c,e,t]){let i=be(n),{values:r,keys:a}=this.dt(c,e,t);if(!Array.isArray(i))return this.ut=a,r;let o=this.ut??=[],l=[],u,h,d=0,m=i.length-1,p=0,_=r.length-1;for(;d<=m&&p<=_;)if(i[d]===null)d++;else if(i[m]===null)m--;else if(o[d]===a[p])l[p]=b(i[d],r[p]),d++,p++;else if(o[m]===a[_])l[_]=b(i[m],r[_]),m--,_--;else if(o[d]===a[_])l[_]=b(i[d],r[_]),$(n,l[_+1],i[d]),d++,_--;else if(o[m]===a[p])l[p]=b(i[m],r[p]),$(n,i[d],i[m]),m--,p++;else if(u===void 0&&(u=Ne(a,p,_),h=Ne(o,d,m)),u.has(o[d]))if(u.has(o[m])){let g=h.get(a[p]),k=g!==void 0?i[g]:null;if(k===null){let F=$(n,i[d]);b(F,r[p]),l[p]=F}else l[p]=b(k,r[p]),$(n,i[d],k),i[g]=null;p++}else E(i[m]),m--;else E(i[d]),d++;for(;p<=_;){let g=$(n,l[_+1]);b(g,r[p]),l[p++]=g}for(;d<=m;){let g=i[d++];g!==null&&E(g)}return this.ut=a,ve(n,l),he}});var Ke={en:{title:"Filter maintenance",filters_due_count:"{count} due",filters_soon_count:"{count} due soon",filters_check_count:"{count} check recommended",filters_partial_ok:"{ok}/{total} OK",filters_all_ok:"All OK",filter_due:"Change due",filter_days_left:"{days} d left",filter_due_date:"~{date}",filter_hours:"Unit {op} h",filter_hours_years:"Unit {years} yr",filter_motor_hours:"Fan {fan} h",filter_motor_hours_years:"Fan {years} yr",filter_bar_aria:"{unit}: {pct} filter life remaining",filter_check_badge:"Half-year check recommended",filter_check_custom_badge:"Filter check recommended (\u2264 {days} d)",filter_check_pill_short:"Check due",filter_check_hint:"DIN 1946-6 recommends checking filters after 6 months and replacing both if heavily soiled \u2014 never wash or vacuum fine filters.",filter_check_custom_hint:"Reminder at {days} days remaining. Replace both filters together if heavily soiled \u2014 never wash or vacuum fine filters.",filter_check_tooltip_aria:"Filter check details",filter_check_ack_btn:"Mark checked",filter_check_ack_aria:"Mark filter checked for {unit}",filter_check_ack_busy:"Saving\u2026",filter_check_acknowledged:"Checked",filter_check_ack_toast:"Filter check marked for {unit}",filter_check_ack_error:"Could not mark filter as checked: {reason}",filter_heating_season_hint:"Tip: Replacement falls in winter \u2014 ideally change filters before the heating season.",filter_last_changed:"Changed: {date}",filter_history_toggle:"History ({count})",filter_history_heading:"Detected filter changes",filter_history_days_jump:"{prev} \u2192 {next} d left",guide_toggle_title:"Meltem filters & maintenance guide",guide_series_tabs_aria:"Installed Meltem unit series",guide_shop_series_link:"Meltem shop ({series})",guide_kit_label:"Standard kit: {articles}",guide_article_shop_hint:"Click article number to search shop",guide_article_shop_aria:"Search article {article} in Meltem shop",guide_intervals_heading:"Recommended intervals (Meltem / DIN 1946-6)",guide_interval_din:"Every 6 months per DIN 1946-6 or in dusty/high-traffic areas.",guide_interval_max:"At the latest after 1 year for hygiene reasons, ideally before the heating season.",guide_interval_both:"Always replace outdoor and extract air filters together.",guide_no_cleaning:"Disposable filter cartridges \u2014 never wash or vacuum fine filters.",guide_safety_mains:"Switch off at the mains switch before changing filters (or isolate at the fuse with option O/NOF).",guide_safety_flaps_s:"M-WRG-S: open flaps block cartridge removal unless switched off first.",guide_plan_a_ii:"Annual maintenance: clean covers/grilles and gently vacuum the heat exchanger with a soft brush.",guide_plan_a_s:"Annual maintenance: clean covers, grilles, and flaps. Do not vacuum the M-WRG-S heat exchanger (fin damage risk).",guide_legacy_soiling_s:"M-WRG-S / M-WRG-K built up to 05/2017 monitor filter soiling instead of runtime days.",guide_filters_heading:"Permitted Meltem filters ({series})",guide_position_outdoor:"Outdoor air",guide_position_extract:"Extract air",guide_position_both:"Outdoor & extract",guide_standard_badge:"Standard",guide_optional_badge:"Optional",guide_disc_label:"End disc: {color}",guide_disc_turquoise:"turquoise",guide_disc_yellow:"yellow",guide_note_outdoor_standard:"Factory standard outdoor air filter",guide_note_outdoor_carbon:"Activated carbon filter against odors and gases",guide_note_extract_standard:"Factory standard extract air filter",guide_note_s_standard_both:"Standard cartridge for outdoor and extract air",guide_note_s_outdoor_allergy:"Allergy fine filter for outdoor air (ISO ePM1)",guide_note_s_outdoor_carbon:"Activated carbon filter for outdoor air"},de:{title:"Filterwartung",filters_due_count:"{count} f\xE4llig",filters_soon_count:"{count} bald f\xE4llig",filters_check_count:"{count} Pr\xFCfung empfohlen",filters_partial_ok:"{ok}/{total} OK",filters_all_ok:"Alle OK",filter_due:"Wechsel f\xE4llig",filter_days_left:"Noch {days}\xA0T.",filter_due_date:"ca.\xA0{date}",filter_hours:"Ger\xE4t {op}\xA0Std.",filter_hours_years:"Ger\xE4t {years}\xA0J.",filter_motor_hours:"L\xFCfter {fan}\xA0Std.",filter_motor_hours_years:"L\xFCfter {years}\xA0J.",filter_bar_aria:"{unit}: Noch {pct} Filterlaufzeit",filter_check_badge:"Halbzeitpr\xFCfung empfohlen",filter_check_custom_badge:"Filterpr\xFCfung empfohlen (\u2264\xA0{days}\xA0T.)",filter_check_pill_short:"Pr\xFCfung empfohlen",filter_check_hint:"DIN 1946-6 empfiehlt nach 6 Monaten eine Sichtpr\xFCfung. Stark verschmutzte Filter paarweise tauschen \u2013 Feinfilter niemals waschen oder absaugen.",filter_check_custom_hint:"Erinnerung ab {days}\xA0Resttagen. Stark verschmutzte Filter paarweise tauschen \u2013 Feinfilter niemals waschen oder absaugen.",filter_check_tooltip_aria:"Hinweis zur Filterpr\xFCfung",filter_check_ack_btn:"Gepr\xFCft",filter_check_ack_aria:"Filterpr\xFCfung f\xFCr {unit} als gepr\xFCft markieren",filter_check_ack_busy:"Speichern\u2026",filter_check_acknowledged:"Gepr\xFCft",filter_check_ack_toast:"Filterpr\xFCfung f\xFCr {unit} best\xE4tigt",filter_check_ack_error:"Filterpr\xFCfung konnte nicht best\xE4tigt werden: {reason}",filter_heating_season_hint:"Tipp: Wechsel f\xE4llt in den Winter \u2013 idealerweise vor der Heizperiode tauschen.",filter_last_changed:"Wechsel: {date}",filter_history_toggle:"Verlauf ({count})",filter_history_heading:"Erkannte Filterwechsel",filter_history_days_jump:"Resttage: {prev} \u2192 {next}\xA0T.",guide_toggle_title:"Passende Meltem-Filter & Hinweise",guide_series_tabs_aria:"Verbaute Meltem-Ger\xE4teserien",guide_shop_series_link:"Meltem-Shop ({series})",guide_kit_label:"Standard-Set: {articles}",guide_article_shop_hint:"Artikelnummer klickbar \u2192 Shop-Suche",guide_article_shop_aria:"Artikel {article} im Meltem-Shop suchen",guide_intervals_heading:"Empfohlene Intervalle (Meltem / DIN 1946-6)",guide_interval_din:"Alle 6 Monate nach DIN 1946-6 oder bei starker Staub-/Verkehrsbelastung.",guide_interval_max:"Sp\xE4testens nach 1 Jahr aus Hygienegr\xFCnden, idealerweise vor der Heizperiode.",guide_interval_both:"Au\xDFenluft- und Abluftfilter immer gemeinsam wechseln.",guide_no_cleaning:"Einweg-Filterpatronen \u2013 Feinfilter niemals waschen oder absaugen.",guide_safety_mains:"Vor dem Filterwechsel am Netzschalter ausschalten (bei Option O/NOF \xFCber die Sicherung freischalten).",guide_safety_flaps_s:"M-WRG-S: Ge\xF6ffnete Luftklappen blockieren die Entnahme \u2013 Ger\xE4t zuerst abschalten.",guide_plan_a_ii:"J\xE4hrliche Wartung: Abdeckungen/Gitter reinigen und W\xE4rmetauscher vorsichtig mit weicher B\xFCrste absaugen.",guide_plan_a_s:"J\xE4hrliche Wartung: Abdeckungen, Gitter und Klappen reinigen. W\xE4rmetauscher beim M-WRG-S nicht absaugen (Lamellenschaden).",guide_legacy_soiling_s:"M-WRG-S / M-WRG-K bis Baujahr 05/2017 \xFCberwachen den Verschmutzungsgrad statt der Laufzeittage.",guide_filters_heading:"Zugelassene Meltem-Filter ({series})",guide_position_outdoor:"Au\xDFenluft",guide_position_extract:"Abluft",guide_position_both:"Au\xDFen- & Abluft",guide_standard_badge:"Standard",guide_optional_badge:"Optional",guide_disc_label:"Endscheibe: {color}",guide_disc_turquoise:"t\xFCrkis",guide_disc_yellow:"gelb",guide_note_outdoor_standard:"Standard-Au\xDFenluftfilter ab Werk",guide_note_outdoor_carbon:"Aktivkohlefilter gegen Ger\xFCche und Gase",guide_note_extract_standard:"Standard-Abluftfilter ab Werk",guide_note_s_standard_both:"Standard-Filterpatrone f\xFCr Au\xDFen- und Abluft",guide_note_s_outdoor_allergy:"Allergie-Feinfilter f\xFCr Au\xDFenluft (ISO ePM1)",guide_note_s_outdoor_carbon:"Aktivkohlefilter f\xFCr Au\xDFenluft"}};var Be=365,ut=30,ft=864e5,mt=/\p{Cc}/u,ht=/\s*\([^)]*\)\s*$/,pt="shop.meltem.com",_t={month:"short",day:"numeric"},We={month:"short",day:"numeric",year:"numeric"},je=8760;function V(n){return typeof n!="number"||!Number.isFinite(n)?null:Math.round(n)||0}function q(n,c=!1){if(n.filter_change_due===!0)return"due";let e=V(n.days_until_filter_change);return e!==null?e<=0?"due":e<=ut?"soon":"ok":!c&&n.initializing===!0?"initializing":n.available?"unknown":"unavailable"}function Ye(n){if(n.filter_change_due===!0)return 0;let c=V(n.days_until_filter_change);if(c===null)return null;if(c<=0)return 0;let e=Math.min(Be,c);return Math.min(100,Math.max(1,Math.round(e/Be*100)))}function Ve(n,c,e=!1){let t=0,i=0,r=0,a=0,o=0,l=0,u=0;for(let h of n){let d=q(h,e),m=!!c?.has(h.unit_key);switch(h.check_recommended===!0&&!m&&d!=="due"&&(r+=1),d){case"due":t+=1;break;case"soon":i+=1;break;case"ok":a+=1;break;case"initializing":o+=1;break;case"unavailable":l+=1;break;case"unknown":u+=1;break}}return{due:t,soon:i,check:r,ok:a,initializing:o,unavailable:l,unknown:u,total:n.length}}function qe(n,c=!1){return n.due>0?"error":n.soon>0?"warn":n.check>0?"info":c&&n.total>0||n.total>0&&n.unavailable+n.initializing===n.total?"off":n.unavailable>0||n.unknown>0||n.initializing>0?"info":n.ok>0?"primary":"off"}function J(n){let c=n.profile_label.trim();return c?c.replace(ht,"").trim()||c:""}function Je(n){let c=null;for(let e of n){let t=J(e);if(t){if(c===null)c=t;else if(t!==c)return!0}}return!1}function Qe(n,c){return typeof n!="number"||!Number.isFinite(n)||n<je?null:de(n/je,1,c)}function Xe(n,c,e){let t=V(n);if(t===null||t<=0||typeof c!="number")return null;let i=new Date(c),r=new Date(c+t*ft);if(!Number.isFinite(i.getTime())||!Number.isFinite(r.getTime()))return null;let a=r.getFullYear()!==i.getFullYear();return N(r,a?We:_t,e)}function Q(n,c){if(typeof n!="string")return null;let e=n.trim();if(!e)return null;let t=Date.parse(e);return Number.isFinite(t)?N(t,We,c):null}function X(n,c){if(!n||n.length===0||typeof c!="string")return null;let e=c.trim();if(!e)return null;for(let t of n)if(t.series===e)return t;return null}function z(n){if(typeof n!="string"||mt.test(n))return!1;let c=n.trim();if(!c||c.includes("\\")||!c.toLowerCase().startsWith("https://"))return!1;let e;try{e=new URL(c)}catch{return!1}return e.protocol==="https:"&&e.hostname===pt&&e.username===""&&e.password===""&&e.port===""}var Ze=me`
  ha-card {
    container-type: inline-size;
    container-name: mv-filter-card;
  }

  .fm-post-error:not(.is-empty),
  .fm-row-error:not(.is-empty) {
    margin-block-start: 4px;
  }

  .fm-post-error:not(.is-empty),
  .fm-offline-alert:not(.is-empty) {
    margin-block-start: 0;
    margin-block-end: 10px;
  }

  .fm-offline-alert.is-empty {
    margin-block-end: 0;
  }

  .fm-filter-list {
    display: flex;
    flex-direction: column;
  }

  .fm-filter-row {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
    padding: 11px 4px;
    border-block-end: 1px solid var(--mv-divider);
  }

  .fm-filter-row:first-child {
    padding-block-start: 2px;
  }

  .fm-filter-row:last-child {
    padding-block-end: 2px;
    border-block-end: none;
  }

  .fm-filter-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 4px 10px;
    flex-wrap: wrap;
    min-width: 0;
  }

  .fm-filter-name-btn {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    max-width: 100%;
    min-height: 28px;
    padding: 3px 6px;
    margin-block: -3px;
    margin-inline: -6px 0;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.25;
    cursor: pointer;
    text-align: start;
    text-decoration: none;
    transition:
      background-color var(--mv-dur-fast) var(--mv-ease-standard),
      color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .fm-filter-name-text {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .fm-filter-name-static {
    display: inline-flex;
    align-items: center;
    min-width: 0;
    max-width: 100%;
    min-height: 24px;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color);
  }

  .fm-filter-name-btn:hover:not(:disabled) {
    background: var(--mv-state-hover);
    color: var(--mv-primary-ink);
  }

  .fm-filter-name-btn:hover:not(:disabled) .mv-drill-icon {
    opacity: 1;
    color: var(--mv-primary-accent);
  }

  .fm-filter-name-btn:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .fm-status-readout {
    box-sizing: border-box;
    display: inline-flex;
    flex-direction: row;
    align-items: center;
    justify-content: flex-end;
    gap: 4px;
    margin: 0;
    margin-inline-start: auto;
    max-width: 100%;
    white-space: nowrap;
    text-align: end;
    line-height: 1.25;
  }

  .fm-status-inner {
    display: inline-flex;
    align-items: baseline;
    gap: 4px;
  }

  button.fm-status-readout {
    appearance: none;
    min-width: 24px;
    min-height: 28px;
    padding: 3px 6px;
    margin-block: -3px;
    margin-inline: auto -6px;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: inherit;
    font-family: inherit;
    cursor: pointer;
    transition: background-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  button.fm-status-readout:hover:not(:disabled) {
    background: var(--mv-state-hover);
  }

  button.fm-status-readout:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .fm-status-primary {
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .fm-status-sep {
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
    user-select: none;
  }

  .fm-status-secondary {
    font-size: var(--mv-font-s);
    font-weight: 400;
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .fm-status-readout.is-muted {
    min-height: 24px;
  }

  .fm-filter-top > .mv-chip {
    margin-inline-start: auto;
  }

  .fm-bar-track {
    width: 100%;
    height: 6px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-recessed);
    overflow: hidden;
  }

  .fm-bar-track.is-due {
    background: var(--mv-tint-error);
  }

  .fm-bar-fill {
    height: 100%;
    border-radius: var(--mv-radius-pill);
    transition: width var(--mv-dur-slow) var(--mv-ease-standard);
  }

  .fm-bar-fill.ok {
    background: var(--mv-recovery-accent);
  }

  .fm-bar-fill.soon {
    min-width: 6px;
    background: var(--mv-warn-accent);
  }

  .fm-bar-fill.due {
    min-width: 6px;
    background: var(--mv-error-accent);
  }

  /* ── Uniform-height Meta Row ────────────────────────────────────────────── */
  .fm-meta-row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 10px;
    min-height: 28px;
    font-size: var(--mv-font-s);
    line-height: 1.25;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .fm-meta-items {
    display: flex;
    flex: 1 1 auto;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 6px;
    min-width: 0;
  }

  .fm-meta-sep {
    color: var(--mv-subtle-muted);
    opacity: 0.7;
    user-select: none;
  }

  .fm-profile-tag {
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  .fm-meta-static {
    display: inline-flex;
    align-items: center;
    max-width: 100%;
    overflow-wrap: anywhere;
  }

  .fm-meta-link {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    min-height: 24px;
    max-width: calc(100% + 6px);
    padding: 2px 3px;
    margin-inline: -3px;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--mv-subtle-muted);
    font-family: inherit;
    font-size: var(--mv-font-s);
    font-weight: inherit;
    line-height: 1.25;
    font-variant-numeric: tabular-nums;
    text-align: start;
    overflow-wrap: anywhere;
    cursor: pointer;
    text-decoration: none;
    transition: color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .fm-meta-link-text {
    text-decoration: underline dotted;
    text-underline-offset: 2px;
  }

  .fm-meta-link:hover:not(:disabled) {
    color: var(--mv-primary-ink);
  }

  .fm-meta-link:hover:not(:disabled) .fm-meta-link-text {
    text-decoration: underline solid;
  }

  .fm-meta-link:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .fm-meta-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    margin-inline-start: auto;
    max-width: 100%;
    min-width: 0;
  }

  .fm-check-pill,
  .fm-checked-pill {
    font-weight: 600;
    text-decoration: none;
  }

  .fm-history-toggle {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 3px;
    min-height: 24px;
    margin: 0;
    padding: 2px 8px;
    border: none;
    border-radius: var(--mv-radius-pill);
    background: transparent;
    color: var(--mv-subtle-muted);
    font-family: inherit;
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.2;
    font-variant-numeric: tabular-nums;
    cursor: pointer;
    flex-shrink: 0;
    transition:
      background-color var(--mv-dur-fast) var(--mv-ease-standard),
      color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .fm-history-toggle:hover:not(:disabled) {
    background: var(--mv-state-hover);
    color: var(--primary-text-color);
  }

  .fm-history-toggle[aria-expanded="true"] {
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color);
  }

  .fm-history-toggle:disabled {
    opacity: 0.55;
    cursor: not-allowed;
  }

  .fm-history-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 15px;
    block-size: 15px;
    --mdc-icon-size: 15px;
    flex-shrink: 0;
    transition: transform var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .fm-history-chevron.is-open {
    transform: rotate(180deg);
  }

  /* ── Inline Detected Filter-Change History Panel ────────────────────────── */
  .fm-history-panel {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 8px 10px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-tonal);
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
  }

  .fm-history-heading {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color);
  }

  .fm-history-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .fm-history-item {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 2px 10px;
    padding: 5px 8px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-card);
    font-variant-numeric: tabular-nums;
  }

  .fm-history-date {
    font-weight: 600;
    color: var(--primary-text-color);
  }

  .fm-history-jump {
    color: var(--mv-subtle-muted);
    margin-inline-start: auto;
  }

  /* ── Shared Half-Year Check Banner & Compact Inline Action ──────────────── */
  .fm-check-banner {
    position: relative;
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    margin-block-end: 10px;
    padding: 7px 10px;
    border-radius: var(--mv-radius-s);
    border-inline-start: 3px solid var(--mv-supply-accent);
    background: var(--mv-tint-info);
    color: var(--primary-text-color);
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-tight);
  }

  .fm-check-banner:has(mv-tooltip[data-open]) {
    z-index: 30;
  }

  .fm-check-banner-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 16px;
    block-size: 16px;
    --mdc-icon-size: 16px;
    color: var(--mv-supply-accent);
    flex-shrink: 0;
  }

  .fm-check-banner-label {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color);
    overflow-wrap: anywhere;
  }

  .fm-ack-btn {
    min-height: 24px;
    padding: 2px 9px;
    gap: 4px;
    font-size: var(--mv-font-s);
    line-height: 1.2;
    background: var(--mv-tint-info);
    box-shadow: inset 0 0 0 1px var(--mv-supply-accent);
    flex-shrink: 0;
    max-width: 100%;
  }

  .fm-ack-btn ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 14px;
    block-size: 14px;
    --mdc-icon-size: 14px;
    color: var(--mv-supply-accent);
    flex-shrink: 0;
  }

  .fm-ack-btn:hover:not(:disabled) {
    background: var(--mv-active-fill-hover);
  }

  .fm-season-tip {
    margin: 0;
    display: flex;
    align-items: flex-start;
    gap: 6px;
    padding: 2px 0;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
  }

  .fm-season-tip ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 15px;
    block-size: 15px;
    --mdc-icon-size: 15px;
    margin-block-start: 2px;
    color: var(--mv-warn-accent);
    flex-shrink: 0;
  }

  /* ── Curated Meltem Filters & Shop Reference Guide ──────────────────────── */
  .fm-guide-wrap {
    border-block-start: 1px solid var(--mv-divider);
    margin-block-start: 14px;
    padding-block-start: 10px;
  }

  .fm-guide-trigger {
    appearance: none;
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    max-width: 100%;
    min-height: 40px;
    margin: 0;
    padding: 7px 10px 7px 12px;
    border: none;
    border-radius: var(--mv-radius-m);
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color);
    font-family: inherit;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    text-align: start;
    cursor: pointer;
    transition: background-color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .fm-guide-trigger:hover {
    background: var(--mv-surface-tonal-hover);
  }

  .fm-guide-trigger:focus-visible {
    outline: var(--mv-focus-ring);
    outline-offset: 2px;
  }

  .fm-guide-trigger-start {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
  }

  .fm-guide-trigger-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 16px;
    block-size: 16px;
    --mdc-icon-size: 16px;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  :host(:dir(rtl)) .fm-guide-trigger-chevron {
    transform: scaleX(-1);
  }

  .fm-guide-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 17px;
    block-size: 17px;
    --mdc-icon-size: 17px;
    color: var(--mv-subtle-muted);
    flex-shrink: 0;
  }

  dialog.fm-guide-dialog {
    --mv-dialog-max-width: 640px;
  }

  .fm-guide-dialog-surface {
    container-type: inline-size;
    container-name: fm-guide;
    gap: 12px;
  }

  .fm-guide-dialog-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    min-width: 0;
  }

  .fm-guide-dialog-title-row {
    display: inline-flex;
    align-items: center;
    gap: 9px;
    min-width: 0;
  }

  .fm-guide-dialog-title-row .fm-guide-icon {
    inline-size: 22px;
    block-size: 22px;
    --mdc-icon-size: 22px;
  }

  .fm-guide-dialog-title {
    min-width: 0;
  }

  .fm-guide-dialog-close {
    flex-shrink: 0;
    width: 32px;
    height: 32px;
    --mdc-icon-size: 18px;
  }

  .fm-guide-body {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding-block-start: 12px;
    border-block-start: 1px solid var(--mv-divider);
  }

  .fm-guide-topbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 10px;
  }

  .fm-guide-tabs {
    flex-shrink: 0;
  }

  .fm-guide-tab {
    min-height: 28px;
    padding: 4px 10px;
  }

  .fm-shop-link {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    min-height: 26px;
    padding: 2px 6px;
    margin-inline: auto -6px;
    border-radius: var(--mv-radius-s);
    color: var(--mv-primary-ink);
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    text-decoration: none;
    transition:
      background-color var(--mv-dur-fast) var(--mv-ease-standard),
      color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .fm-shop-link:hover,
  .fm-shop-link:focus-visible {
    background: var(--mv-state-hover);
    text-decoration: underline;
    text-underline-offset: 2px;
  }

  .fm-shop-link-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 13px;
    block-size: 13px;
    --mdc-icon-size: 13px;
    flex-shrink: 0;
  }

  .fm-guide-panel {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }

  .fm-guide-kit-bar {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 10px;
    padding: 0;
    border-radius: 0;
    background: transparent;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-tight);
  }

  .fm-guide-kit-text {
    font-weight: 600;
    color: var(--primary-text-color);
    font-variant-numeric: tabular-nums;
  }

  .fm-guide-shop-hint {
    color: var(--mv-subtle-muted);
    margin-inline-start: auto;
  }

  .fm-guide-section {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
  }

  .fm-guide-subheading {
    font-size: var(--mv-font-s);
    font-weight: 700;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color);
  }

  .fm-guide-bullets {
    margin: 0;
    padding-inline-start: 18px;
    display: flex;
    flex-direction: column;
    gap: 3px;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
  }

  .fm-ref-filter-list {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
    gap: 0;
    border-block: 1px solid var(--mv-divider);
  }

  .fm-ref-filter-item {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 9px 0;
    border-radius: 0;
    background: transparent;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
  }

  .fm-ref-filter-item + .fm-ref-filter-item {
    border-block-start: 1px solid var(--mv-divider);
  }

  .fm-ref-filter-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 4px 8px;
  }

  .fm-ref-filter-lead {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px 7px;
    min-width: 0;
  }

  .fm-article-code,
  .fm-article-link {
    box-sizing: border-box;
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 2px 6px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-recessed);
    color: var(--primary-text-color);
    font-family: var(--code-font-family, ui-monospace, SFMono-Regular, Menlo, monospace);
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    font-variant-numeric: tabular-nums;
    text-decoration: none;
  }

  .fm-article-link {
    min-height: 24px;
    background: var(--mv-surface-card);
    border: 1px solid var(--mv-control-border);
    color: var(--mv-primary-ink);
    transition:
      background-color var(--mv-dur-fast) var(--mv-ease-standard),
      border-color var(--mv-dur-fast) var(--mv-ease-standard),
      color var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .fm-article-link code {
    font-family: inherit;
    font-size: inherit;
    font-weight: inherit;
  }

  .fm-article-link:hover,
  .fm-article-link:focus-visible {
    background: var(--mv-active-fill);
    color: var(--primary-text-color);
  }

  .fm-article-link-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 11px;
    block-size: 11px;
    --mdc-icon-size: 11px;
    opacity: 0.85;
    flex-shrink: 0;
  }

  .fm-ref-filter-type {
    font-weight: 600;
    color: var(--primary-text-color);
  }

  .fm-ref-badge {
    display: inline-flex;
    align-items: center;
    padding: 1px 6px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-tonal);
    color: var(--mv-subtle-muted);
    font-size: var(--mv-font-s);
    font-weight: 600;
  }

  .fm-ref-badge.is-standard {
    background: var(--mv-tint-ok);
    color: var(--primary-text-color);
  }

  .fm-ref-pos {
    margin-inline-start: auto;
    color: var(--mv-subtle-muted);
    font-weight: 500;
    white-space: nowrap;
  }

  .fm-ref-filter-sub {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
    gap: 4px 12px;
    color: var(--mv-subtle-muted);
  }

  .fm-ref-filter-detail {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .fm-disc-badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    justify-self: end;
    padding: 1px 7px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color);
    font-size: var(--mv-font-s);
    font-weight: 500;
    white-space: nowrap;
  }

  .fm-disc-dot {
    box-sizing: border-box;
    inline-size: 10px;
    block-size: 10px;
    border-radius: 50%;
    border: 1px solid var(--mv-control-border);
    flex-shrink: 0;
  }

  .fm-disc-dot.is-turquoise {
    background: #14b8a6;
  }

  .fm-disc-dot.is-yellow {
    background: #facc15;
  }

  /* ── Container Queries (Narrow Cards) ───────────────────────────────────── */
  @container mv-filter-card (max-width: 440px) {
    .fm-filter-top {
      gap: 4px 8px;
    }

    .fm-guide-topbar,
    .fm-guide-kit-bar {
      flex-direction: column;
      align-items: flex-start;
    }

    .fm-shop-link,
    .fm-guide-shop-hint {
      margin-inline-start: 0;
    }
  }

  @container mv-filter-card (max-width: 480px) {
    .fm-guide-trigger {
      width: 100%;
    }
  }

  @container fm-guide (max-width: 380px) {
    .fm-ref-filter-sub {
      grid-template-columns: minmax(0, 1fr);
    }

    .fm-disc-badge {
      justify-self: start;
    }
  }

  @media (pointer: coarse) {
    .fm-meta-row {
      min-height: 40px;
    }

    .fm-filter-name-btn,
    button.fm-status-readout,
    .fm-meta-link,
    .fm-history-toggle,
    .fm-shop-link,
    .fm-article-link {
      min-height: 40px;
    }

    .fm-ack-btn,
    .fm-guide-trigger {
      min-height: 44px;
    }
  }

  @media (forced-colors: active) {
    .fm-bar-track,
    .fm-check-banner,
    .fm-history-panel,
    .fm-history-item,
    .fm-disc-badge,
    .fm-guide-trigger {
      border: 1px solid CanvasText;
    }

    .fm-bar-track.is-due {
      border-color: Highlight;
    }

    .fm-ack-btn {
      box-shadow: none;
    }

    .fm-guide-wrap,
    .fm-ref-filter-list,
    .fm-ref-filter-item + .fm-ref-filter-item {
      border-color: CanvasText;
    }

    .fm-bar-fill,
    .fm-bar-fill.due {
      forced-color-adjust: none;
      background: Highlight;
    }

    .fm-disc-dot {
      forced-color-adjust: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .fm-bar-fill,
    .fm-filter-name-btn,
    button.fm-status-readout,
    .fm-meta-link,
    .fm-history-toggle,
    .fm-history-chevron,
    .fm-shop-link,
    .fm-article-link,
    .fm-guide-trigger {
      transition: none;
    }
  }
`;var gt=182,vt={outdoor:"guide_position_outdoor",extract:"guide_position_extract",both:"guide_position_both"},bt={outdoor_standard:"guide_note_outdoor_standard",outdoor_carbon:"guide_note_outdoor_carbon",extract_standard:"guide_note_extract_standard",s_standard_both:"guide_note_s_standard_both",s_outdoor_allergy:"guide_note_s_outdoor_allergy",s_outdoor_carbon:"guide_note_s_outdoor_carbon"},yt=0;function et(n){return!M(n)||n<0?null:n}function xt(n){return M(n)&&n>0&&Math.round(n)!==gt}var tt=class extends j{constructor(){super({subscribeType:T.subscribeFilterMaintenance,fallbackType:T.filterMaintenance,initialConfig:{}});this._instanceId=++yt;this._boundGuideDialog=null;this._unbindGuideLightDismiss=null;this._ackBusyUnits=new Set,this._optimisticAckUnits=new Set,this._openHistoryUnits=new Set,this._rowErrors={},this._guideOpen=!1,this._selectedGuideSeries=null,this._statusAnnouncement=""}static{this._meta=fe("meltem-filter-maintenance-card")}static{this.properties={...j.properties,_ackBusyUnits:{state:!0},_optimisticAckUnits:{state:!0},_openHistoryUnits:{state:!0},_rowErrors:{state:!0},_guideOpen:{state:!0},_selectedGuideSeries:{state:!0},_statusAnnouncement:{state:!0}}}static{this.styles=[xe,we,ke,Se,$e,ye,Pe,Oe,Ze]}disconnectedCallback(){super.disconnectedCallback(),this._detachGuideLightDismiss(),this._closeGuideDialog(!1)}_detachGuideLightDismiss(){this._unbindGuideLightDismiss?.(),this._unbindGuideLightDismiss=null,this._boundGuideDialog=null}_syncGuideLightDismiss(e){e!==this._boundGuideDialog&&(this._detachGuideLightDismiss(),e&&(this._boundGuideDialog=e,this._unbindGuideLightDismiss=Le(e,()=>this._closeGuideDialog(!0),{manageAttribute:!1})))}updated(){let e=this.shadowRoot?.querySelector("dialog.fm-guide-dialog")??null;this._syncGuideLightDismiss(e),e&&(this._guideOpen&&!e.open&&e.isConnected?(e.showModal(),this.shadowRoot?.querySelector(".fm-guide-dialog-close")?.focus()):!this._guideOpen&&e.open&&e.close())}_openGuideDialog(){this._guideOpen=!0}_closeGuideDialog(e=!1){let t=this.shadowRoot?.querySelector("dialog.fm-guide-dialog");t?.open&&t.close(),this._guideOpen=!1,e&&C(this,".fm-guide-trigger")}_onGuideDialogClose(){let e=this.shadowRoot?.querySelector("dialog.fm-guide-dialog");e&&(e.returnValue="");let t=this._guideOpen;this._guideOpen=!1,t&&C(this,".fm-guide-trigger")}_normalizeConfig(e){return{type:K(e.type),show_header:B(e.show_header),room_navigation_enabled:B(e.room_navigation_enabled),language:K(e.language)}}_watchKey(){let e=this._widget.data;if(!e?.found)return"";let t=[];for(let i of e.filters)t.push(i.filter_entity_id,i.days_entity_id,i.check_entity_id,i.last_change_entity_id,i.operating_hours_entity_id,i.fan_motor_hours_entity_id);return Fe(this._widget.hass?.states,t)}_onPayload(e){let t=new Map(e.filters.map(r=>[r.unit_key,r]));if(this._optimisticAckUnits.size>0){let r=new Set(this._optimisticAckUnits),a=!1;for(let o of this._optimisticAckUnits){let l=t.get(o);(!l||l.check_recommended===!1||l.check_acknowledged===!0)&&(r.delete(o),a=!0)}a&&(this._optimisticAckUnits=r)}if(this._openHistoryUnits.size>0){let r=new Set,a=!1;for(let o of this._openHistoryUnits){let l=t.get(o);l&&l.history.length>=2?r.add(o):a=!0}a&&(this._openHistoryUnits=r)}let i=Object.keys(this._rowErrors);if(i.length>0){let r=!1,a={};for(let o of i)t.has(o)?P(a,o,this._rowErrors[o]):r=!0;r&&(this._rowErrors=a)}e.reference_guides.length===0&&this._closeGuideDialog(!1),this._selectedGuideSeries!==null&&!X(e.reference_guides,this._selectedGuideSeries)&&(this._selectedGuideSeries=null)}_t(e,t){return U(Ke,this._lang(),e,t)}_common(e,t){return U(Re,this._lang(),e,t)}_setAckBusy(e,t){let i=new Set(this._ackBusyUnits);t?i.add(e):i.delete(e),this._ackBusyUnits=i}_setRowError(e,t){if(t===null){if(!Object.hasOwn(this._rowErrors,e))return;let r={...this._rowErrors};delete r[e],this._rowErrors=r;return}let i={...this._rowErrors};P(i,e,t),this._rowErrors=i}_toggleHistory(e){let t=new Set(this._openHistoryUnits);t.has(e)?t.delete(e):t.add(e),this._openHistoryUnits=t}_selectGuideSeries(e){this._selectedGuideSeries!==e&&(this._selectedGuideSeries=e)}_handleGuideTabKeydown(e,t,i){t.length<2||Me(e,t.map(r=>r.series),i,r=>{this._selectGuideSeries(r),C(this,`#fm-${this._instanceId}-guide-tab-${r}`)},{dirElement:this})}async _handleAcknowledgeCheck(e,t){if(this._ackBusyUnits.has(e.unit_key))return;let i=this._widget.hass,r=this._lang();if(typeof i?.callWS!="function"){let a=this._t("filter_check_ack_error",{reason:this._common("unavailable")});this._setRowError(e.unit_key,a),A(a,{host:this,kind:"error",lang:r});return}this._setRowError(e.unit_key,null),this._setAckBusy(e.unit_key,!0);try{let a={type:T.acknowledgeFilterCheck,unit:e.unit_key,language:r},o=t.entry_id?.trim();if(o&&(a.entry_id=o),await i.callWS(a),!this.isConnected)return;let l=new Set(this._optimisticAckUnits);l.add(e.unit_key),this._optimisticAckUnits=l;let u=e.name.trim()||e.unit_key,h=this._t("filter_check_ack_toast",{unit:u});this._statusAnnouncement=h,A(h,{host:this,kind:"success",lang:r}),this._widget.isSubscribed||this._widget.refresh()}catch(a){if(!this.isConnected)return;let o=ue(a,void 0,this._lang()),l=this._t("filter_check_ack_error",{reason:o});this._setRowError(e.unit_key,l),A(l,{host:this,kind:"error",lang:this._lang()})}finally{this.isConnected&&this._setAckBusy(e.unit_key,!1)}}_resolveHeaderBadge(e,t){if(e.due>0)return{tone:"error",icon:"mdi:alert-circle-outline",text:this._t("filters_due_count",{count:e.due})};if(e.soon>0)return{tone:"warn",icon:"mdi:alert-outline",text:this._t("filters_soon_count",{count:e.soon})};if(e.check>0)return{tone:"info",icon:"mdi:calendar-check-outline",text:this._t("filters_check_count",{count:e.check})};if(t&&e.total>0)return{tone:"neutral",icon:"mdi:lan-disconnect",text:this._common("gateway_offline")};let i=e.unavailable+e.unknown+e.initializing;return i===e.total?e.unavailable===0&&e.initializing>0?{tone:"neutral",icon:"mdi:progress-clock",text:this._common("initializing")}:e.unavailable===e.total?{tone:"neutral",icon:"mdi:alert-circle-outline",text:this._common("unavailable")}:{tone:"info",icon:"mdi:clock-outline",text:this._common("waiting")}:i>0?{tone:"neutral",icon:"mdi:clock-outline",text:this._t("filters_partial_ok",{ok:e.ok,total:e.total})}:{tone:"ok",icon:"mdi:check-circle-outline",text:this._t("filters_all_ok")}}_renderHeader(e,t){if(this._config.show_header===!1)return f;let i=this._resolveHeaderBadge(e,t);return Y({icon:"mdi:air-filter",badgeTone:qe(e,t),title:this._t("title"),heading:!0,trailing:He(this,{icon:i.icon,label:i.text,tone:i.tone})})}_buildRowStatus(e,t,i,r,a){if(t==="due"){let d=this._t("filter_due");return{primary:d,secondary:null,accessibleText:d}}if(t==="initializing"){let d=this._common("initializing");return{primary:d,secondary:null,accessibleText:d}}if(t==="unavailable"||t==="unknown"){if(a)return{primary:"\u2014",secondary:null,accessibleText:this._common("gateway_offline")};let d=this._common(t==="unavailable"?"unavailable":"unknown");return{primary:d,secondary:null,accessibleText:d}}let o=this._t("filter_days_left",{days:x(e.days_until_filter_change,r)}),l=Xe(e.days_until_filter_change,i,r),u=l?this._t("filter_due_date",{date:l}):null,h=u?`${o} \xB7 ${u}`:o;return t==="soon"?{primary:h,secondary:null,accessibleText:h}:{primary:o,secondary:u,accessibleText:h}}_renderRowStatusControl(e,t,i,r){let a=r?`${r}: ${t.accessibleText}`:f;if(e==="due"||e==="soon"){let h=e==="due"?"mv-chip is-error fm-filter-status":"mv-chip is-warn fm-filter-status",m=s`<ha-icon icon=${e==="due"?"mdi:alert-circle-outline":"mdi:alert-outline"} aria-hidden="true"></ha-icon><span>${t.primary}</span>`;return i?s`
          <button
            type="button"
            class=${h}
            data-urgency=${e}
            aria-label=${a}
            @click=${()=>S(this,i)}
          >${m}</button>
        `:s`<span class=${h} data-urgency=${e}>${m}</span>`}let o=e==="initializing"||e==="unavailable"||e==="unknown",l=o?"fm-status-readout is-muted fm-filter-status":"fm-status-readout fm-filter-status",u=o?t.primary==="\u2014"&&t.accessibleText!=="\u2014"?s`
            <span class="fm-status-secondary">
              <span aria-hidden="true">${t.primary}</span>
              ${i?f:s`<span class="mv-sr-only">${t.accessibleText}</span>`}
            </span>
          `:e==="initializing"?s`
              <ha-icon
                icon="mdi:progress-clock"
                aria-hidden="true"
                style="--mdc-icon-size:14px;align-self:center;color:var(--mv-subtle-muted)"
              ></ha-icon>
              <span class="fm-status-secondary">${t.primary}</span>
            `:s`<span class="fm-status-secondary">${t.primary}</span>`:t.secondary?s`<span class="fm-status-inner"><span class="fm-status-primary">${t.primary}</span><span class="fm-status-sep"> · </span><span class="fm-status-secondary">${t.secondary}</span></span>`:s`<span class="fm-status-primary">${t.primary}</span>`;return i?s`
        <button
          type="button"
          class=${l}
          data-urgency=${e}
          aria-label=${a}
          @click=${()=>S(this,i)}
        >${u}</button>
      `:s`<span class=${l} data-urgency=${e}>${u}</span>`}_renderHoursMeta(e,t,i){if(e.hours===null)return null;let r=this._t(e.exactKey,{[e.exactVar]:x(e.hours,i)}),a=Qe(e.hours,i),o=a!==null?this._t(e.yearsKey,{years:a}):r,l=a!==null?r:f,u=e.entityId;return u?s`
        <button
          type="button"
          class="fm-meta-link"
          title=${l}
          aria-label=${t?`${t}: ${o}`:f}
          @click=${()=>S(this,u)}
        >
          <span class="fm-meta-link-text">${o}</span>
        </button>
      `:s`<span class="fm-meta-static" title=${l}>${o}</span>`}_renderLastChangeMeta(e,t,i){let r=Q(e.last_changed_at,i);if(!r)return null;let a=this._t("filter_last_changed",{date:r}),o=w(e.last_change_entity_id);return o?s`
        <button
          type="button"
          class="fm-meta-link"
          aria-label=${t?`${t}: ${a}`:f}
          @click=${()=>S(this,o)}
        >
          <span class="fm-meta-link-text">${a}</span>
        </button>
      `:s`<span class="fm-meta-static">${a}</span>`}_renderHistoryEntry(e,t){let i=Q(e.changed_at,t)??e.changed_at,a=M(e.previous_remaining_days)&&M(e.new_remaining_days)?this._t("filter_history_days_jump",{prev:x(e.previous_remaining_days,t),next:x(e.new_remaining_days,t)}):"";return s`
      <li class="fm-history-item">
        <span class="fm-history-date">${i}</span>
        ${a?s`<span class="fm-history-jump">${a}</span>`:f}
      </li>
    `}_renderCheckBanner(e,t){let i=xt(e.check_threshold_days),r=i?this._t("filter_check_custom_badge",{days:x(e.check_threshold_days,t)}):this._t("filter_check_badge"),a=i?this._t("filter_check_custom_hint",{days:x(e.check_threshold_days,t)}):this._t("filter_check_hint");return s`
      <div class="fm-check-banner">
        <ha-icon
          class="fm-check-banner-icon"
          icon="mdi:information-outline"
          aria-hidden="true"
        ></ha-icon>
        <span class="fm-check-banner-label">${r}</span>
        <mv-tooltip
          .text=${a}
          .label=${this._t("filter_check_tooltip_aria")}
        ></mv-tooltip>
      </div>
    `}_renderFilterRow(e,t,i,r){let a=this._lang(),o=t.gateway_connected===!1,l=q(e,o),u=Ye(e),h=this._buildRowStatus(e,l,i,a,o),d=w(e.days_entity_id),m=w(e.filter_entity_id),p=w(e.operating_hours_entity_id),_=w(e.fan_motor_hours_entity_id),g=d??m,k=g??p??_,F=et(e.operating_hours),it=et(e.fan_motor_hours),v=e.name.trim(),Z=r?J(e):"",ee=this._optimisticAckUnits.has(e.unit_key),nt=e.check_acknowledged===!0||ee,I=e.check_recommended===!0&&!ee&&l!=="due",te=nt&&!I&&l!=="due",rt=e.heating_season_hint===!0&&l!=="due",D=this._ackBusyUnits.has(e.unit_key),y=[];Z&&y.push(s`<span class="fm-profile-tag">${Z}</span>`);let ie=this._renderHoursMeta({hours:F,entityId:p,exactKey:"filter_hours",exactVar:"op",yearsKey:"filter_hours_years"},v,a);ie&&y.push(ie);let ne=this._renderHoursMeta({hours:it,entityId:_,exactKey:"filter_motor_hours",exactVar:"fan",yearsKey:"filter_motor_hours_years"},v,a);ne&&y.push(ne);let re=this._renderLastChangeMeta(e,v,a);re&&y.push(re);let G=e.history.length>=2,H=G&&this._openHistoryUnits.has(e.unit_key),ae=`fm-${this._instanceId}-hist-${le(e.unit_key)}`,oe=I||te||G,at=y.length>0||oe,ot=v?this._t("filter_check_ack_aria",{unit:v}):this._t("filter_check_ack_btn"),st=Te(e.navigation_path,this._config.room_navigation_enabled),L=s`<span class="fm-filter-name-text">${e.name}</span>`,lt=v?u!==null?this._t("filter_bar_aria",{unit:v,pct:ce(u,0,a)}):`${v}: ${this._t("title")}`:this._t("title"),se=Object.hasOwn(this._rowErrors,e.unit_key)?this._rowErrors[e.unit_key]:null,dt=se?ze(se,this._common("close"),()=>this._setRowError(e.unit_key,null),null):f;return s`
      <div class="fm-filter-row" role="listitem">
        <div class="fm-filter-top">
          ${st?s`
                  <a
                    class="fm-filter-name-btn"
                    href=${Ee(e.navigation_path,this)}
                    @click=${R=>Ae(R,e.navigation_path)}
                  >
                    ${L}
                    <ha-icon
                      class="mv-drill-icon"
                      icon="mdi:chevron-right"
                      aria-hidden="true"
                    ></ha-icon>
                  </a>
                `:k?s`
                    <button
                      type="button"
                      class="fm-filter-name-btn"
                      @click=${()=>S(this,k)}
                    >
                      ${L}
                      <ha-icon
                        class="mv-drill-icon"
                        icon="mdi:information-outline"
                        aria-hidden="true"
                      ></ha-icon>
                    </button>
                  `:s`<span class="fm-filter-name-static">${L}</span>`}
          ${this._renderRowStatusControl(l,h,g??null,v)}
        </div>
        <div
          class="fm-bar-track ${l==="due"?"is-due":""}"
          role="progressbar"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow=${u??f}
          aria-valuetext=${h.accessibleText}
          aria-label=${lt}
        >
          <div class="fm-bar-fill ${l}" style="width: ${u??0}%"></div>
        </div>
        ${at?s`
                <div class="fm-meta-row">
                  ${y.length>0?s`
                          <div class="fm-meta-items">
                            ${y.map((R,ct)=>s`${ct>0?s`<span class="fm-meta-sep" aria-hidden="true">·</span>`:f}${R}`)}
                          </div>
                        `:f}
                  ${oe?s`
                          <div class="fm-meta-actions">
                            ${I?t.can_manage?s`
                                      <button
                                        type="button"
                                        class="mv-btn-tonal fm-ack-btn"
                                        ?disabled=${D}
                                        aria-busy=${D?"true":f}
                                        aria-label=${ot}
                                        @click=${()=>{this._handleAcknowledgeCheck(e,t)}}
                                      >
                                        <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
                                        <span>${D?this._t("filter_check_ack_busy"):this._t("filter_check_ack_btn")}</span>
                                      </button>
                                    `:s`
                                      <span class="mv-chip is-compact is-info fm-check-pill">
                                        <ha-icon
                                          icon="mdi:information-outline"
                                          aria-hidden="true"
                                        ></ha-icon>
                                        <span>${this._t("filter_check_pill_short")}</span>
                                      </span>
                                    `:f}
                            ${te?s`
                                    <span class="mv-chip is-compact is-ok fm-checked-pill">
                                      <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
                                      <span>${this._t("filter_check_acknowledged")}</span>
                                    </span>
                                  `:f}
                            ${G?s`
                                    <button
                                      type="button"
                                      class="fm-history-toggle"
                                      aria-expanded=${H?"true":"false"}
                                      aria-controls=${ae}
                                      @click=${()=>this._toggleHistory(e.unit_key)}
                                    >
                                      <span>${this._t("filter_history_toggle",{count:e.history.length})}</span>
                                      <ha-icon
                                        class=${H?"fm-history-chevron is-open":"fm-history-chevron"}
                                        icon="mdi:chevron-down"
                                        aria-hidden="true"
                                      ></ha-icon>
                                    </button>
                                  `:f}
                          </div>
                        `:f}
                </div>
              `:f}
        ${H?s`
                <div id=${ae} class="fm-history-panel">
                  <div class="fm-history-heading">${this._t("filter_history_heading")}</div>
                  <ul class="fm-history-list">
                    ${e.history.map(R=>this._renderHistoryEntry(R,a))}
                  </ul>
                </div>
              `:f}
        ${Ce({content:dt,role:"alert",politeness:"assertive",extraClass:"fm-row-error"})}
        ${rt?s`
                <p class="fm-season-tip">
                  <ha-icon icon="mdi:weather-sunset" aria-hidden="true"></ha-icon>
                  <span>${this._t("filter_heating_season_hint")}</span>
                </p>
              `:f}
      </div>
    `}_renderReferenceFilterItem(e){let t=O(vt,e.position),i=t?this._t(t):e.position,r=O(bt,e.note_key),a=r?this._t(r):e.note_key,o=e.end_disc_color==="turquoise"||e.end_disc_color==="yellow"?e.end_disc_color:null,l=o==="turquoise"?this._t("guide_disc_turquoise"):o==="yellow"?this._t("guide_disc_yellow"):"",u=z(e.shop_url)?e.shop_url.trim():null,h=`${this._t("guide_article_shop_aria",{article:e.article_number})} (${this._common("opens_in_new_tab")})`;return s`
      <li class="fm-ref-filter-item">
        <div class="fm-ref-filter-head">
          <span class="fm-ref-filter-lead">
            ${u?s`
                    <a
                      class="fm-article-link"
                      href=${u}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label=${h}
                    >
                      <code>${e.article_number}</code>
                      <ha-icon
                        class="fm-article-link-icon"
                        icon="mdi:open-in-new"
                        aria-hidden="true"
                      ></ha-icon>
                    </a>
                  `:s`<code class="fm-article-code">${e.article_number}</code>`}
            <span class="fm-ref-filter-type">${e.filter_type}</span>
            <span class=${e.standard?"fm-ref-badge is-standard":"fm-ref-badge"}>
              ${e.standard?this._t("guide_standard_badge"):this._t("guide_optional_badge")}
            </span>
          </span>
          <span class="fm-ref-pos">${i}</span>
        </div>
        <div class="fm-ref-filter-sub">
          <span class="fm-ref-filter-detail">${e.filter_class} · ${a}</span>
          ${o?s`
                  <span class="fm-disc-badge">
                    <span class="fm-disc-dot is-${o}" aria-hidden="true"></span>
                    <span>${this._t("guide_disc_label",{color:l})}</span>
                  </span>
                `:f}
        </div>
      </li>
    `}_renderReferenceGuideFooter(e){return e.length===0?f:s`
      <div class="fm-guide-wrap">
        <button
          type="button"
          class="fm-guide-trigger"
          aria-haspopup="dialog"
          aria-expanded=${this._guideOpen?"true":"false"}
          @click=${()=>this._openGuideDialog()}
        >
          <span class="fm-guide-trigger-start">
            <ha-icon
              class="fm-guide-icon"
              icon="mdi:book-open-variant-outline"
              aria-hidden="true"
            ></ha-icon>
            <span>${this._t("guide_toggle_title")}</span>
          </span>
          <ha-icon
            class="fm-guide-trigger-chevron"
            icon="mdi:chevron-right"
            aria-hidden="true"
          ></ha-icon>
        </button>
      </div>
    `}_renderReferenceGuideDialog(e){if(e.length===0)return f;let t=X(e,this._selectedGuideSeries)??e[0],i=e.length>1,r=`fm-${this._instanceId}-guide-dialog-title`,a=`fm-${this._instanceId}-guide-panel`,o=`fm-${this._instanceId}-guide-tab-${t.series}`,l=z(t.shop_url)?t.shop_url.trim():null,u=t.recommended_kit_articles.trim(),h=t.filters.some(d=>z(d.shop_url));return s`
      <dialog
        class="mv-dialog fm-guide-dialog"
        closedby="any"
        aria-labelledby=${this._guideOpen?r:f}
        @close=${()=>this._onGuideDialogClose()}
      >
        ${this._guideOpen?s`
                <div class="mv-dialog-surface fm-guide-dialog-surface">
                  <div class="mv-dialog-header fm-guide-dialog-head">
                    <span class="fm-guide-dialog-title-row">
                      <ha-icon
                        class="fm-guide-icon"
                        icon="mdi:book-open-variant-outline"
                        aria-hidden="true"
                      ></ha-icon>
                      <h2 id=${r} class="mv-dialog-title fm-guide-dialog-title">
                        ${this._t("guide_toggle_title")}
                      </h2>
                    </span>
                    <button
                      type="button"
                      class="mv-icon-btn fm-guide-dialog-close"
                      aria-label=${this._common("close")}
                      title=${this._common("close")}
                      @click=${()=>this._closeGuideDialog(!0)}
                    >
                      <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
                    </button>
                  </div>

                  <div class="mv-dialog-body fm-guide-body">
                    <div class="fm-guide-topbar">
                      ${i?s`
                              <div
                                class="mv-segmented fm-guide-tabs"
                                role="tablist"
                                aria-label=${this._t("guide_series_tabs_aria")}
                                @keydown=${d=>this._handleGuideTabKeydown(d,e,t.series)}
                              >
                                ${e.map(d=>{let m=d.series===t.series;return s`
                                    <button
                                      type="button"
                                      role="tab"
                                      id=${`fm-${this._instanceId}-guide-tab-${d.series}`}
                                      class="mv-seg-btn fm-guide-tab"
                                      aria-selected=${m?"true":"false"}
                                      aria-controls=${a}
                                      tabindex=${m?"0":"-1"}
                                      @click=${()=>this._selectGuideSeries(d.series)}
                                    >
                                      <span>${d.series_label}</span>
                                    </button>
                                  `})}
                              </div>
                            `:s`
                              <div class="fm-guide-subheading">
                                ${this._t("guide_filters_heading",{series:t.series_label})}
                              </div>
                            `}
                      ${l?s`
                              <a
                                class="fm-shop-link"
                                href=${l}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                <span>${this._t("guide_shop_series_link",{series:t.series_label})}</span>
                                <span class="mv-sr-only"> (${this._common("opens_in_new_tab")})</span>
                                <ha-icon
                                  class="fm-shop-link-icon"
                                  icon="mdi:open-in-new"
                                  aria-hidden="true"
                                ></ha-icon>
                              </a>
                            `:f}
                    </div>
                    <div
                      id=${a}
                      class="fm-guide-panel"
                      role=${i?"tabpanel":f}
                      aria-labelledby=${i?o:f}
                    >
                      ${u||h?s`
                              <div class="fm-guide-kit-bar">
                                ${u?s`<span class="fm-guide-kit-text">${this._t("guide_kit_label",{articles:u})}</span>`:f}
                                ${h?s`<span class="fm-guide-shop-hint">${this._t("guide_article_shop_hint")}</span>`:f}
                              </div>
                            `:f}
                      <ul class="fm-ref-filter-list">
                        ${t.filters.map(d=>this._renderReferenceFilterItem(d))}
                      </ul>
                      <div class="fm-guide-section">
                        <div class="fm-guide-subheading">${this._t("guide_intervals_heading")}</div>
                        <ul class="fm-guide-bullets">
                          <li>${this._t("guide_interval_din")}</li>
                          <li>${this._t("guide_interval_max")}</li>
                          <li>${this._t("guide_interval_both")}</li>
                          <li>${this._t("guide_no_cleaning")}</li>
                          <li>${this._t("guide_safety_mains")}</li>
                          ${t.flaps_block_when_powered?s`<li>${this._t("guide_safety_flaps_s")}</li>`:f}
                          <li>
                            ${this._t(t.heat_exchanger_vacuum_allowed?"guide_plan_a_ii":"guide_plan_a_s")}
                          </li>
                          ${t.legacy_soiling_monitor_possible?s`<li>${this._t("guide_legacy_soiling_s")}</li>`:f}
                        </ul>
                      </div>
                    </div>
                  </div>

                  <div class="mv-dialog-footer">
                    <button
                      type="button"
                      class="mv-btn-secondary"
                      @click=${()=>this._closeGuideDialog(!0)}
                    >
                      ${this._common("close")}
                    </button>
                  </div>
                </div>
              `:f}
      </dialog>
    `}render(){let e=this._lang(),{data:t,loading:i,error:r}=this._widget,a=De({loading:i,hasData:!!t?.found,error:r,lang:e,skeletonHeights:[24,54,54],onRetry:this._widget.retry,emptyIcon:"mdi:air-filter",errorFirst:!0});if(a)return a;let o=t;if(o.filters.length===0)return s`
        <ha-card>
          ${this._config.show_header===!1?f:Y({icon:"mdi:air-filter",badgeTone:"off",title:this._t("title"),heading:!0})}
          ${W(r,this._common("retry"),this._widget.retry,"fm-post-error")}
          ${Ie(this._common("no_units"),"mdi:air-filter")}
        </ha-card>
      `;let l=o.gateway_connected===!1,u=Ve(o.filters,this._optimisticAckUnits,l),h=Je(o.filters),d=this._widget.serverNowMs(Date.now()),m=this._config.show_header===!1&&u.total>0?l?{severity:"warning",icon:"mdi:lan-disconnect",title:this._common("gateway_offline")}:u.unavailable===0&&u.initializing>0&&u.initializing+u.unknown===u.total?{severity:"info",icon:"mdi:progress-clock",title:this._common("initializing")}:u.unavailable===u.total?{severity:"warning",icon:"mdi:lan-disconnect",title:this._common("unavailable")}:null:null;return s`
      <ha-card>
        ${this._renderHeader(u,l)}
        ${W(r,this._common("retry"),this._widget.retry,"fm-post-error")}
        <div
          class="mv-alert-stack fm-offline-alert ${m?"":"is-empty"}"
          role="status"
          aria-live="polite"
        >
          ${m?Ge(m):f}
        </div>
        <div class="mv-sr-only" role="status" aria-live="polite" aria-atomic="true">
          ${this._statusAnnouncement}
        </div>
        ${u.check>0?this._renderCheckBanner(o,e):f}
        <div class="fm-filter-list" role="list">
          ${Ue(o.filters,p=>p.unit_key,p=>this._renderFilterRow(p,o,d,h))}
        </div>
        ${this._renderReferenceGuideFooter(o.reference_guides)}
        ${this._renderReferenceGuideDialog(o.reference_guides)}
      </ha-card>
    `}};export{tt as MeltemFilterMaintenanceCard};
