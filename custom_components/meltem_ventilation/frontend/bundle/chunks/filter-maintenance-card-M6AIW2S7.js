// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as Le,b as Oe}from"./chunk-OWWO5XDK.js";import{a as Ue}from"./chunk-H4JNQIMF.js";import"./chunk-BXOSHFAV.js";import{j as W,k as Y,l as V}from"./chunk-FXKLJPTE.js";import{$ as K,Aa as Pe,Ba as He,C as Ae,H as Re,K as x,L as Me,V as Fe,aa as j,b as he,c as l,ca as A,e as _e,ea as Ce,f as m,fa as Te,ga as Ee,h as pe,ha as E,i as ge,j as be,k as S,l as k,m as ve,n as ye,o as T,ra as ze,s as ke,ua as Ie,va as q,w as xe,wa as De,x as we,y as $e,ya as Ge,z as Se,za as J}from"./chunk-W6QFGIZO.js";import{d as me}from"./chunk-Y2RHQXOF.js";import{C as B,F,a as M,c as $,d as de,e as O,f as U,j as ue,l as b,n as fe,z as N}from"./chunk-25MXKWEI.js";var Ne=(r,u,e)=>{let t=new Map;for(let i=u;i<=e;i++)t.set(r[i],i);return t},Be=ge(class extends be{constructor(r){if(super(r),r.type!==pe.CHILD)throw Error("repeat() can only be used in text expressions")}dt(r,u,e){let t;e===void 0?e=u:u!==void 0&&(t=u);let i=[],n=[],a=0;for(let s of r)i[a]=t?t(s,a):a,n[a]=e(s,a),a++;return{values:n,keys:i}}render(r,u,e){return this.dt(r,u,e).values}update(r,[u,e,t]){let i=ye(r),{values:n,keys:a}=this.dt(u,e,t);if(!Array.isArray(i))return this.ut=a,n;let s=this.ut??=[],o=[],d,h,c=0,_=i.length-1,f=0,p=n.length-1;for(;c<=_&&f<=p;)if(i[c]===null)c++;else if(i[_]===null)_--;else if(s[c]===a[f])o[f]=k(i[c],n[f]),c++,f++;else if(s[_]===a[p])o[p]=k(i[_],n[p]),_--,p--;else if(s[c]===a[p])o[p]=k(i[c],n[p]),S(r,o[p+1],i[c]),c++,p--;else if(s[_]===a[f])o[f]=k(i[_],n[f]),S(r,i[c],i[_]),_--,f++;else if(d===void 0&&(d=Ne(a,f,p),h=Ne(s,c,_)),d.has(s[c]))if(d.has(s[_])){let g=h.get(a[f]),v=g!==void 0?i[g]:null;if(v===null){let C=S(r,i[c]);k(C,n[f]),o[f]=C}else o[f]=k(v,n[f]),S(r,i[c],v),i[g]=null;f++}else T(i[_]),_--;else T(i[c]),c++;for(;f<=p;){let g=S(r,o[p+1]);k(g,n[f]),o[f++]=g}for(;c<=_;){let g=i[c++];g!==null&&T(g)}return this.ut=a,ve(r,o),_e}});var Ke={en:{title:"Filter maintenance",filters_due_count:"{count} due",filters_soon_count:"{count} due soon",filters_check_count:"{count} check recommended",filters_partial_ok:"{ok}/{total} OK",filters_all_ok:"All OK",filter_due:"Change due",filter_days_left:"{days} d left",filter_due_date:"~{date}",filter_hours:"Unit {op} h",filter_hours_years:"Unit {years} yr",filter_motor_hours:"Fan {fan} h",filter_motor_hours_years:"Fan {years} yr",filter_bar_aria:"{unit}: {pct} filter life remaining",filter_check_badge:"Half-year check recommended",filter_check_custom_badge:"Filter check recommended (\u2264 {days} d)",filter_check_pill_short:"Check due",filter_check_hint:"DIN 1946-6 recommends checking filters after 6 months and replacing both if heavily soiled \u2014 never wash or vacuum fine filters.",filter_check_custom_hint:"Reminder at {days} days remaining. Replace both filters together if heavily soiled \u2014 never wash or vacuum fine filters.",filter_check_tooltip_aria:"Filter check details",filter_check_ack_btn:"Mark checked",filter_check_ack_aria:"Mark filter checked for {unit}",filter_check_ack_busy:"Saving\u2026",filter_check_acknowledged:"Checked",filter_check_ack_toast:"Filter check marked for {unit}",filter_check_ack_error:"Could not mark filter as checked: {reason}",filter_heating_season_hint:"Tip: Replacement falls in winter \u2014 ideally change filters before the heating season.",filter_last_changed:"Changed: {date}",filter_history_toggle:"History ({count})",filter_history_heading:"Detected filter changes",filter_history_days_jump:"{prev} \u2192 {next} d left",guide_toggle_title:"Meltem filters & maintenance guide",guide_series_tabs_aria:"Installed Meltem unit series",guide_shop_series_link:"Meltem shop ({series})",guide_kit_label:"Standard kit: {articles}",guide_article_shop_hint:"Click article number to search shop",guide_article_shop_aria:"Search article {article} in Meltem shop",guide_intervals_heading:"Recommended intervals (Meltem / DIN 1946-6)",guide_interval_din:"Every 6 months per DIN 1946-6 or in dusty/high-traffic areas.",guide_interval_max:"At the latest after 1 year for hygiene reasons, ideally before the heating season.",guide_interval_both:"Always replace outdoor and extract air filters together.",guide_no_cleaning:"Disposable filter cartridges \u2014 never wash or vacuum fine filters.",guide_safety_mains:"Switch off at the mains switch before changing filters (or isolate at the fuse with option O/NOF).",guide_safety_flaps_s:"M-WRG-S: open flaps block cartridge removal unless switched off first.",guide_plan_a_ii:"Annual maintenance: clean covers/grilles and gently vacuum the heat exchanger with a soft brush.",guide_plan_a_s:"Annual maintenance: clean covers, grilles, and flaps. Do not vacuum the M-WRG-S heat exchanger (fin damage risk).",guide_legacy_soiling_s:"M-WRG-S / M-WRG-K built up to 05/2017 monitor filter soiling instead of runtime days.",guide_filters_heading:"Permitted Meltem filters ({series})",guide_position_outdoor:"Outdoor air",guide_position_extract:"Extract air",guide_position_both:"Outdoor & extract",guide_standard_badge:"Standard",guide_optional_badge:"Optional",guide_disc_label:"End disc: {color}",guide_disc_turquoise:"turquoise",guide_disc_yellow:"yellow",guide_note_outdoor_standard:"Factory standard outdoor air filter",guide_note_outdoor_carbon:"Activated carbon filter against odors and gases",guide_note_extract_standard:"Factory standard extract air filter",guide_note_s_standard_both:"Standard cartridge for outdoor and extract air",guide_note_s_outdoor_allergy:"Allergy fine filter for outdoor air (ISO ePM1)",guide_note_s_outdoor_carbon:"Activated carbon filter for outdoor air"},de:{title:"Filterwartung",filters_due_count:"{count} f\xE4llig",filters_soon_count:"{count} bald f\xE4llig",filters_check_count:"{count} Pr\xFCfung empfohlen",filters_partial_ok:"{ok}/{total} OK",filters_all_ok:"Alle OK",filter_due:"Wechsel f\xE4llig",filter_days_left:"Noch {days}\xA0T.",filter_due_date:"ca.\xA0{date}",filter_hours:"Ger\xE4t {op}\xA0Std.",filter_hours_years:"Ger\xE4t {years}\xA0J.",filter_motor_hours:"L\xFCfter {fan}\xA0Std.",filter_motor_hours_years:"L\xFCfter {years}\xA0J.",filter_bar_aria:"{unit}: Noch {pct} Filterlaufzeit",filter_check_badge:"Halbzeitpr\xFCfung empfohlen",filter_check_custom_badge:"Filterpr\xFCfung empfohlen (\u2264\xA0{days}\xA0T.)",filter_check_pill_short:"Pr\xFCfung empfohlen",filter_check_hint:"DIN 1946-6 empfiehlt nach 6 Monaten eine Sichtpr\xFCfung. Stark verschmutzte Filter paarweise tauschen \u2013 Feinfilter niemals waschen oder absaugen.",filter_check_custom_hint:"Erinnerung ab {days}\xA0Resttagen. Stark verschmutzte Filter paarweise tauschen \u2013 Feinfilter niemals waschen oder absaugen.",filter_check_tooltip_aria:"Hinweis zur Filterpr\xFCfung",filter_check_ack_btn:"Gepr\xFCft",filter_check_ack_aria:"Filterpr\xFCfung f\xFCr {unit} als gepr\xFCft markieren",filter_check_ack_busy:"Speichern\u2026",filter_check_acknowledged:"Gepr\xFCft",filter_check_ack_toast:"Filterpr\xFCfung f\xFCr {unit} best\xE4tigt",filter_check_ack_error:"Filterpr\xFCfung konnte nicht best\xE4tigt werden: {reason}",filter_heating_season_hint:"Tipp: Wechsel f\xE4llt in den Winter \u2013 idealerweise vor der Heizperiode tauschen.",filter_last_changed:"Wechsel: {date}",filter_history_toggle:"Verlauf ({count})",filter_history_heading:"Erkannte Filterwechsel",filter_history_days_jump:"Resttage: {prev} \u2192 {next}\xA0T.",guide_toggle_title:"Passende Meltem-Filter & Hinweise",guide_series_tabs_aria:"Verbaute Meltem-Ger\xE4teserien",guide_shop_series_link:"Meltem-Shop ({series})",guide_kit_label:"Standard-Set: {articles}",guide_article_shop_hint:"Artikelnummer klickbar \u2192 Shop-Suche",guide_article_shop_aria:"Artikel {article} im Meltem-Shop suchen",guide_intervals_heading:"Empfohlene Intervalle (Meltem / DIN 1946-6)",guide_interval_din:"Alle 6 Monate nach DIN 1946-6 oder bei starker Staub-/Verkehrsbelastung.",guide_interval_max:"Sp\xE4testens nach 1 Jahr aus Hygienegr\xFCnden, idealerweise vor der Heizperiode.",guide_interval_both:"Au\xDFenluft- und Abluftfilter immer gemeinsam wechseln.",guide_no_cleaning:"Einweg-Filterpatronen \u2013 Feinfilter niemals waschen oder absaugen.",guide_safety_mains:"Vor dem Filterwechsel am Netzschalter ausschalten (bei Option O/NOF \xFCber die Sicherung freischalten).",guide_safety_flaps_s:"M-WRG-S: Ge\xF6ffnete Luftklappen blockieren die Entnahme \u2013 Ger\xE4t zuerst abschalten.",guide_plan_a_ii:"J\xE4hrliche Wartung: Abdeckungen/Gitter reinigen und W\xE4rmetauscher vorsichtig mit weicher B\xFCrste absaugen.",guide_plan_a_s:"J\xE4hrliche Wartung: Abdeckungen, Gitter und Klappen reinigen. W\xE4rmetauscher beim M-WRG-S nicht absaugen (Lamellenschaden).",guide_legacy_soiling_s:"M-WRG-S / M-WRG-K bis Baujahr 05/2017 \xFCberwachen den Verschmutzungsgrad statt der Laufzeittage.",guide_filters_heading:"Zugelassene Meltem-Filter ({series})",guide_position_outdoor:"Au\xDFenluft",guide_position_extract:"Abluft",guide_position_both:"Au\xDFen- & Abluft",guide_standard_badge:"Standard",guide_optional_badge:"Optional",guide_disc_label:"Endscheibe: {color}",guide_disc_turquoise:"t\xFCrkis",guide_disc_yellow:"gelb",guide_note_outdoor_standard:"Standard-Au\xDFenluftfilter ab Werk",guide_note_outdoor_carbon:"Aktivkohlefilter gegen Ger\xFCche und Gase",guide_note_extract_standard:"Standard-Abluftfilter ab Werk",guide_note_s_standard_both:"Standard-Filterpatrone f\xFCr Au\xDFen- und Abluft",guide_note_s_outdoor_allergy:"Allergie-Feinfilter f\xFCr Au\xDFenluft (ISO ePM1)",guide_note_s_outdoor_carbon:"Aktivkohlefilter f\xFCr Au\xDFenluft"}};var je=365,ht=30,_t=864e5,pt=/\p{Cc}/u,gt=/\s*\([^)]*\)\s*$/,bt="shop.meltem.com",vt={month:"short",day:"numeric"},Ye={month:"short",day:"numeric",year:"numeric"},We=8760;function Q(r){return typeof r!="number"||!Number.isFinite(r)?null:Math.round(r)||0}function z(r,u=!1){if(r.filter_change_due===!0)return"due";let e=Q(r.days_until_filter_change);return e!==null?e<=0?"due":e<=ht?"soon":"ok":!u&&r.initializing===!0?"initializing":r.available?"unknown":"unavailable"}function Ve(r){if(r.filter_change_due===!0)return 0;let u=Q(r.days_until_filter_change);if(u===null)return null;if(u<=0)return 0;let e=Math.min(je,u);return Math.min(100,Math.max(1,Math.round(e/je*100)))}function qe(r,u,e=!1){let t=0,i=0,n=0,a=0,s=0,o=0,d=0;for(let h of r){let c=z(h,e),_=!!u?.has(h.unit_key);switch(h.check_recommended===!0&&!_&&c!=="due"&&(n+=1),c){case"due":t+=1;break;case"soon":i+=1;break;case"ok":a+=1;break;case"initializing":s+=1;break;case"unavailable":o+=1;break;case"unknown":d+=1;break}}return{due:t,soon:i,check:n,ok:a,initializing:s,unavailable:o,unknown:d,total:r.length}}function Je(r,u,e=!1){let t=[];for(let i of r){let n=z(i,e);i.check_recommended===!0&&!u?.has(i.unit_key)&&n!=="due"&&t.push(i)}return t}function Qe(r){let u=r.recommended_kit_articles.trim();return u?r.series==="m_wrg_s"&&u==="200095"?"2\xD7 200095":u:""}function Xe(r,u=!1){return r.due>0?"error":r.soon>0?"warn":r.check>0?"info":u&&r.total>0||r.total>0&&r.unavailable+r.initializing===r.total?"off":r.unavailable>0||r.unknown>0||r.initializing>0?"info":r.ok>0?"primary":"off"}function X(r){let u=r.profile_label.trim();return u?u.replace(gt,"").trim()||u:""}function Ze(r){let u=null;for(let e of r){let t=X(e);if(t){if(u===null)u=t;else if(t!==u)return!0}}return!1}function et(r,u){return typeof r!="number"||!Number.isFinite(r)||r<We?null:ue(r/We,1,u)}function tt(r,u,e){let t=Q(r);if(t===null||t<=0||typeof u!="number")return null;let i=new Date(u),n=new Date(u+t*_t);if(!Number.isFinite(i.getTime())||!Number.isFinite(n.getTime()))return null;let a=n.getFullYear()!==i.getFullYear();return N(n,a?Ye:vt,e)}function Z(r,u){if(typeof r!="string")return null;let e=r.trim();if(!e)return null;let t=Date.parse(e);return Number.isFinite(t)?N(t,Ye,u):null}function ee(r,u){if(!r||r.length===0||typeof u!="string")return null;let e=u.trim();if(!e)return null;for(let t of r)if(t.series===e)return t;return null}function I(r){if(typeof r!="string"||pt.test(r))return!1;let u=r.trim();if(!u||u.includes("\\")||!u.toLowerCase().startsWith("https://"))return!1;let e;try{e=new URL(u)}catch{return!1}return e.protocol==="https:"&&e.hostname===bt&&e.username===""&&e.password===""&&e.port===""}var it=he`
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

  .fm-ack-btn,
  .fm-ack-all-btn {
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

  .fm-ack-all-btn {
    margin-inline-start: auto;
    min-height: 26px;
    padding: 3px 10px;
    background: var(--mv-surface-card);
  }

  .fm-ack-btn ha-icon,
  .fm-ack-all-btn ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    inline-size: 14px;
    block-size: 14px;
    --mdc-icon-size: 14px;
    color: var(--mv-supply-accent);
    flex-shrink: 0;
  }

  .fm-ack-btn:hover:not(:disabled),
  .fm-ack-all-btn:hover:not(:disabled) {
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
    .fm-ack-all-btn,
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

    .fm-ack-btn,
    .fm-ack-all-btn {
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
`;var yt=182,kt={outdoor:"guide_position_outdoor",extract:"guide_position_extract",both:"guide_position_both"},xt={outdoor_standard:"guide_note_outdoor_standard",outdoor_carbon:"guide_note_outdoor_carbon",extract_standard:"guide_note_extract_standard",s_standard_both:"guide_note_s_standard_both",s_outdoor_allergy:"guide_note_s_outdoor_allergy",s_outdoor_carbon:"guide_note_s_outdoor_carbon"},wt=0;function nt(r){return!M(r)||r<0?null:r}function $t(r){return M(r)&&r>0&&Math.round(r)!==yt}var rt=class extends V{constructor(){super({subscribeType:F.subscribeFilterMaintenance,fallbackType:F.filterMaintenance,initialConfig:{}});this._instanceId=++wt;this._boundGuideDialog=null;this._unbindGuideLightDismiss=null;this._bulkAckGen=0;this._ackBusyUnits=new Set,this._bulkAckBusy=!1,this._optimisticAckUnits=new Set,this._openHistoryUnits=new Set,this._rowErrors={},this._guideOpen=!1,this._selectedGuideSeries=null,this._statusAnnouncement=""}static{this._meta=me("meltem-filter-maintenance-card")}static{this.properties={...V.properties,_ackBusyUnits:{state:!0},_bulkAckBusy:{state:!0},_optimisticAckUnits:{state:!0},_openHistoryUnits:{state:!0},_rowErrors:{state:!0},_guideOpen:{state:!0},_selectedGuideSeries:{state:!0},_statusAnnouncement:{state:!0}}}static{this.styles=[xe,$e,we,Ae,Se,ke,Ue,Oe,it]}disconnectedCallback(){super.disconnectedCallback(),this._bulkAckGen+=1,this._bulkAckBusy=!1,this._detachGuideLightDismiss(),this._closeGuideDialog(!1)}_detachGuideLightDismiss(){this._unbindGuideLightDismiss?.(),this._unbindGuideLightDismiss=null,this._boundGuideDialog=null}_syncGuideLightDismiss(e){e!==this._boundGuideDialog&&(this._detachGuideLightDismiss(),e&&(this._boundGuideDialog=e,this._unbindGuideLightDismiss=Le(e,()=>this._closeGuideDialog(!0),{manageAttribute:!1})))}updated(){let e=this.shadowRoot?.querySelector("dialog.fm-guide-dialog")??null;this._syncGuideLightDismiss(e),e&&(this._guideOpen&&!e.open&&e.isConnected?(e.showModal(),this.shadowRoot?.querySelector(".fm-guide-dialog-close")?.focus()):!this._guideOpen&&e.open&&e.close())}_openGuideDialog(){this._guideOpen=!0}_closeGuideDialog(e=!1){let t=this.shadowRoot?.querySelector("dialog.fm-guide-dialog");t?.open&&t.close(),this._guideOpen=!1,e&&E(this,".fm-guide-trigger")}_onGuideDialogClose(){let e=this.shadowRoot?.querySelector("dialog.fm-guide-dialog");e&&(e.returnValue="");let t=this._guideOpen;this._guideOpen=!1,t&&E(this,".fm-guide-trigger")}_normalizeConfig(e){return{type:W(e.type),show_header:Y(e.show_header),room_navigation_enabled:Y(e.room_navigation_enabled),language:W(e.language)}}_watchKey(){let e=this._widget.data;if(!e?.found)return"";let t=[];for(let i of e.filters)t.push(i.filter_entity_id,i.days_entity_id,i.check_entity_id,i.last_change_entity_id,i.operating_hours_entity_id,i.fan_motor_hours_entity_id);return Fe(this._widget.hass?.states,t)}_onPayload(e){let t=new Map(e.filters.map(n=>[n.unit_key,n]));if(this._optimisticAckUnits.size>0){let n=new Set(this._optimisticAckUnits),a=!1;for(let s of this._optimisticAckUnits){let o=t.get(s);(!o||o.check_recommended===!1||o.check_acknowledged===!0)&&(n.delete(s),a=!0)}a&&(this._optimisticAckUnits=n)}if(this._openHistoryUnits.size>0){let n=new Set,a=!1;for(let s of this._openHistoryUnits){let o=t.get(s);o&&o.history.length>=2?n.add(s):a=!0}a&&(this._openHistoryUnits=n)}let i=Object.keys(this._rowErrors);if(i.length>0){let n=!1,a={};for(let s of i)t.has(s)?U(a,s,this._rowErrors[s]):n=!0;n&&(this._rowErrors=a)}e.reference_guides.length===0&&this._closeGuideDialog(!1),this._selectedGuideSeries!==null&&!ee(e.reference_guides,this._selectedGuideSeries)&&(this._selectedGuideSeries=null)}_t(e,t){return j(Ke,this._lang(),e,t)}_common(e,t){return j(Re,this._lang(),e,t)}_setAckBusy(e,t){let i=new Set(this._ackBusyUnits);t?i.add(e):i.delete(e),this._ackBusyUnits=i}_setRowError(e,t){if(t===null){if(!Object.hasOwn(this._rowErrors,e))return;let n={...this._rowErrors};delete n[e],this._rowErrors=n;return}let i={...this._rowErrors};U(i,e,t),this._rowErrors=i}_toggleHistory(e){let t=new Set(this._openHistoryUnits);t.has(e)?t.delete(e):t.add(e),this._openHistoryUnits=t}_selectGuideSeries(e){this._selectedGuideSeries!==e&&(this._selectedGuideSeries=e)}_handleGuideTabKeydown(e,t,i){t.length<2||Me(e,t.map(n=>n.series),i,n=>{this._selectGuideSeries(n),E(this,`#fm-${this._instanceId}-guide-tab-${n}`)},{dirElement:this})}async _handleAcknowledgeCheck(e,t){if(this._bulkAckBusy||this._ackBusyUnits.has(e.unit_key))return;let i=this._widget.hass,n=this._lang();if(typeof i?.callWS!="function"){let a=this._t("filter_check_ack_error",{reason:this._common("unavailable")});this._setRowError(e.unit_key,a),x(a,{host:this,kind:"error",lang:n});return}this._setRowError(e.unit_key,null),this._setAckBusy(e.unit_key,!0);try{let a={type:F.acknowledgeFilterCheck,unit:e.unit_key,language:n},s=t.entry_id?.trim();if(s&&(a.entry_id=s),await i.callWS(a),!this.isConnected)return;let o=new Set(this._optimisticAckUnits);o.add(e.unit_key),this._optimisticAckUnits=o;let d=e.name.trim()||e.unit_key,h=this._t("filter_check_ack_toast",{unit:d});this._statusAnnouncement=h,x(h,{host:this,kind:"success",lang:n}),this._widget.isSubscribed||this._widget.refresh()}catch(a){if(!this.isConnected)return;let s=B(a,void 0,this._lang()),o=this._t("filter_check_ack_error",{reason:s});this._setRowError(e.unit_key,o),x(o,{host:this,kind:"error",lang:this._lang()})}finally{this.isConnected&&this._setAckBusy(e.unit_key,!1)}}async _handleAcknowledgeAllChecks(e,t){if(this._bulkAckBusy||this._ackBusyUnits.size>0||e.length===0)return;let i=this._widget.hass,n=this._lang();if(typeof i?.callWS!="function"){let c=this._t("filter_check_ack_error",{reason:this._common("unavailable")});this._setRowError(e[0].unit_key,c),x(c,{host:this,kind:"error",lang:n});return}let a=++this._bulkAckGen;this._bulkAckBusy=!0;let s=t.entry_id?.trim(),o=0,d=0,h=null;try{for(let f of e){if(a!==this._bulkAckGen||!this.isConnected)return;if(!this._optimisticAckUnits.has(f.unit_key)){this._setRowError(f.unit_key,null),this._setAckBusy(f.unit_key,!0);try{let p={type:F.acknowledgeFilterCheck,unit:f.unit_key,language:n};if(s&&(p.entry_id=s),await i.callWS(p),a!==this._bulkAckGen||!this.isConnected)return;let g=new Set(this._optimisticAckUnits);g.add(f.unit_key),this._optimisticAckUnits=g,o+=1}catch(p){if(a!==this._bulkAckGen||!this.isConnected)return;let g=B(p,void 0,this._lang()),v=this._t("filter_check_ack_error",{reason:g});this._setRowError(f.unit_key,v),h??=v,d+=1}finally{this.isConnected&&this._setAckBusy(f.unit_key,!1)}}}if(a!==this._bulkAckGen||!this.isConnected)return;let c=K(n)==="de",_=o+d;if(o>0&&d===0){let f=c?`${b(o,n)} Filterpr\xFCfungen best\xE4tigt`:`Marked ${b(o,n)} filter checks`;this._statusAnnouncement=f,x(f,{host:this,kind:"success",lang:n})}else if(o>0&&d>0){let f=c?`${b(o,n)} von ${b(_,n)} Filterpr\xFCfungen best\xE4tigt (${b(d,n)} fehlgeschlagen)`:`Marked ${b(o,n)} of ${b(_,n)} filter checks (${b(d,n)} failed)`;this._statusAnnouncement=f,x(f,{host:this,kind:"warning",lang:n})}else h&&x(h,{host:this,kind:"error",lang:n});!this._widget.isSubscribed&&o>0&&this._widget.refresh()}finally{a===this._bulkAckGen&&this.isConnected&&(this._bulkAckBusy=!1)}}_resolveHeaderBadge(e,t){if(e.due>0)return{tone:"error",icon:"mdi:alert-circle-outline",text:this._t("filters_due_count",{count:e.due})};if(e.soon>0)return{tone:"warn",icon:"mdi:alert-outline",text:this._t("filters_soon_count",{count:e.soon})};if(e.check>0)return{tone:"info",icon:"mdi:calendar-check-outline",text:this._t("filters_check_count",{count:e.check})};if(t&&e.total>0)return{tone:"neutral",icon:"mdi:lan-disconnect",text:this._common("gateway_offline")};let i=e.unavailable+e.unknown+e.initializing;return i===e.total?e.unavailable===0&&e.initializing>0?{tone:"neutral",icon:"mdi:progress-clock",text:this._common("initializing")}:e.unavailable===e.total?{tone:"neutral",icon:"mdi:alert-circle-outline",text:this._common("unavailable")}:{tone:"info",icon:"mdi:clock-outline",text:this._common("waiting")}:i>0?{tone:"neutral",icon:"mdi:clock-outline",text:this._t("filters_partial_ok",{ok:e.ok,total:e.total})}:{tone:"ok",icon:"mdi:check-circle-outline",text:this._t("filters_all_ok")}}_renderHeader(e,t){if(this._config.show_header===!1)return m;let i=this._resolveHeaderBadge(e,t);return J({icon:"mdi:air-filter",badgeTone:Xe(e,t),title:this._t("title"),heading:!0,trailing:He(this,{icon:i.icon,label:i.text,tone:i.tone})})}_buildRowStatus(e,t,i,n,a){if(t==="due"){let c=this._t("filter_due");return{primary:c,secondary:null,accessibleText:c}}if(t==="initializing"){let c=this._common("initializing");return{primary:c,secondary:null,accessibleText:c}}if(t==="unavailable"||t==="unknown"){if(a)return{primary:"\u2014",secondary:null,accessibleText:this._common("gateway_offline")};let c=this._common(t==="unavailable"?"unavailable":"unknown");return{primary:c,secondary:null,accessibleText:c}}let s=this._t("filter_days_left",{days:b(e.days_until_filter_change,n)}),o=tt(e.days_until_filter_change,i,n),d=o?this._t("filter_due_date",{date:o}):null,h=d?`${s} \xB7 ${d}`:s;return t==="soon"?{primary:h,secondary:null,accessibleText:h}:{primary:s,secondary:d,accessibleText:h}}_renderRowStatusControl(e,t,i,n){let a=n?`${n}: ${t.accessibleText}`:m;if(e==="due"||e==="soon"){let h=e==="due"?"mv-chip is-error fm-filter-status":"mv-chip is-warn fm-filter-status",_=l`<ha-icon icon=${e==="due"?"mdi:alert-circle-outline":"mdi:alert-outline"} aria-hidden="true"></ha-icon><span>${t.primary}</span>`;return i?l`
          <button
            type="button"
            class=${h}
            data-urgency=${e}
            aria-label=${a}
            @click=${()=>A(this,i)}
          >${_}</button>
        `:l`<span class=${h} data-urgency=${e}>${_}</span>`}let s=e==="initializing"||e==="unavailable"||e==="unknown",o=s?"fm-status-readout is-muted fm-filter-status":"fm-status-readout fm-filter-status",d=s?t.primary==="\u2014"&&t.accessibleText!=="\u2014"?l`
            <span class="fm-status-secondary">
              <span aria-hidden="true">${t.primary}</span>
              ${i?m:l`<span class="mv-sr-only">${t.accessibleText}</span>`}
            </span>
          `:e==="initializing"?l`
              <ha-icon
                icon="mdi:progress-clock"
                aria-hidden="true"
                style="--mdc-icon-size:14px;align-self:center;color:var(--mv-subtle-muted)"
              ></ha-icon>
              <span class="fm-status-secondary">${t.primary}</span>
            `:l`<span class="fm-status-secondary">${t.primary}</span>`:t.secondary?l`<span class="fm-status-inner"><span class="fm-status-primary">${t.primary}</span><span class="fm-status-sep"> · </span><span class="fm-status-secondary">${t.secondary}</span></span>`:l`<span class="fm-status-primary">${t.primary}</span>`;return i?l`
        <button
          type="button"
          class=${o}
          data-urgency=${e}
          aria-label=${a}
          @click=${()=>A(this,i)}
        >${d}</button>
      `:l`<span class=${o} data-urgency=${e}>${d}</span>`}_renderHoursMeta(e,t,i){if(e.hours===null)return null;let n=this._t(e.exactKey,{[e.exactVar]:b(e.hours,i)}),a=et(e.hours,i),s=a!==null?this._t(e.yearsKey,{years:a}):n,o=a!==null?n:m,d=e.entityId;return d?l`
        <button
          type="button"
          class="fm-meta-link"
          title=${o}
          aria-label=${t?`${t}: ${s}`:m}
          @click=${()=>A(this,d)}
        >
          <span class="fm-meta-link-text">${s}</span>
        </button>
      `:l`<span class="fm-meta-static" title=${o}>${s}</span>`}_renderLastChangeMeta(e,t,i){let n=Z(e.last_changed_at,i);if(!n)return null;let a=this._t("filter_last_changed",{date:n}),s=$(e.last_change_entity_id);return s?l`
        <button
          type="button"
          class="fm-meta-link"
          aria-label=${t?`${t}: ${a}`:m}
          @click=${()=>A(this,s)}
        >
          <span class="fm-meta-link-text">${a}</span>
        </button>
      `:l`<span class="fm-meta-static">${a}</span>`}_renderHistoryEntry(e,t){let i=Z(e.changed_at,t)??e.changed_at,a=M(e.previous_remaining_days)&&M(e.new_remaining_days)?this._t("filter_history_days_jump",{prev:b(e.previous_remaining_days,t),next:b(e.new_remaining_days,t)}):"";return l`
      <li class="fm-history-item">
        <span class="fm-history-date">${i}</span>
        ${a?l`<span class="fm-history-jump">${a}</span>`:m}
      </li>
    `}_renderCheckBanner(e,t,i){let n=$t(e.check_threshold_days),a=n?this._t("filter_check_custom_badge",{days:b(e.check_threshold_days,t)}):this._t("filter_check_badge"),s=n?this._t("filter_check_custom_hint",{days:b(e.check_threshold_days,t)}):this._t("filter_check_hint"),o=e.can_manage&&i.length>=2,d=b(i.length,t),h=K(t)==="de"?`Alle best\xE4tigen (${d})`:`Mark all checked (${d})`;return l`
      <div class="fm-check-banner">
        <ha-icon
          class="fm-check-banner-icon"
          icon="mdi:information-outline"
          aria-hidden="true"
        ></ha-icon>
        <span class="fm-check-banner-label">${a}</span>
        <mv-tooltip
          .text=${s}
          .label=${this._t("filter_check_tooltip_aria")}
        ></mv-tooltip>
        ${o?l`
                <button
                  type="button"
                  class="mv-btn-tonal fm-ack-all-btn"
                  ?disabled=${this._bulkAckBusy||this._ackBusyUnits.size>0}
                  aria-busy=${this._bulkAckBusy?"true":m}
                  @click=${()=>{this._handleAcknowledgeAllChecks(i,e)}}
                >
                  <ha-icon icon="mdi:check-all" aria-hidden="true"></ha-icon>
                  <span>${this._bulkAckBusy?this._t("filter_check_ack_busy"):h}</span>
                </button>
              `:m}
      </div>
    `}_renderFilterRow(e,t,i,n){let a=this._lang(),s=t.gateway_connected===!1,o=z(e,s),d=Ve(e),h=this._buildRowStatus(e,o,i,a,s),c=$(e.days_entity_id),_=$(e.filter_entity_id),f=$(e.operating_hours_entity_id),p=$(e.fan_motor_hours_entity_id),g=c??_,v=g??f??p,C=nt(e.operating_hours),at=nt(e.fan_motor_hours),y=e.name.trim(),te=n?X(e):"",ie=this._optimisticAckUnits.has(e.unit_key),st=e.check_acknowledged===!0||ie,D=e.check_recommended===!0&&!ie&&o!=="due",ne=st&&!D&&o!=="due",ot=e.heating_season_hint===!0&&o!=="due",G=this._ackBusyUnits.has(e.unit_key),w=[];te&&w.push(l`<span class="fm-profile-tag">${te}</span>`);let re=this._renderHoursMeta({hours:C,entityId:f,exactKey:"filter_hours",exactVar:"op",yearsKey:"filter_hours_years"},y,a);re&&w.push(re);let ae=this._renderHoursMeta({hours:at,entityId:p,exactKey:"filter_motor_hours",exactVar:"fan",yearsKey:"filter_motor_hours_years"},y,a);ae&&w.push(ae);let se=this._renderLastChangeMeta(e,y,a);se&&w.push(se);let P=e.history.length>=2,H=P&&this._openHistoryUnits.has(e.unit_key),oe=`fm-${this._instanceId}-hist-${de(e.unit_key)}`,le=D||ne||P,lt=w.length>0||le,ct=y?this._t("filter_check_ack_aria",{unit:y}):this._t("filter_check_ack_btn"),dt=Ce(e.navigation_path,this._config.room_navigation_enabled),L=l`<span class="fm-filter-name-text">${e.name}</span>`,ut=y?d!==null?this._t("filter_bar_aria",{unit:y,pct:fe(d,0,a)}):`${y}: ${this._t("title")}`:this._t("title"),ce=Object.hasOwn(this._rowErrors,e.unit_key)?this._rowErrors[e.unit_key]:null,ft=ce?Ie(ce,this._common("close"),()=>this._setRowError(e.unit_key,null),null):m;return l`
      <div class="fm-filter-row" role="listitem">
        <div class="fm-filter-top">
          ${dt?l`
                  <a
                    class="fm-filter-name-btn"
                    href=${Te(e.navigation_path,this)}
                    @click=${R=>Ee(R,e.navigation_path)}
                  >
                    ${L}
                    <ha-icon
                      class="mv-drill-icon"
                      icon="mdi:chevron-right"
                      aria-hidden="true"
                    ></ha-icon>
                  </a>
                `:v?l`
                    <button
                      type="button"
                      class="fm-filter-name-btn"
                      @click=${()=>A(this,v)}
                    >
                      ${L}
                      <ha-icon
                        class="mv-drill-icon"
                        icon="mdi:information-outline"
                        aria-hidden="true"
                      ></ha-icon>
                    </button>
                  `:l`<span class="fm-filter-name-static">${L}</span>`}
          ${this._renderRowStatusControl(o,h,g??null,y)}
        </div>
        <div
          class="fm-bar-track ${o==="due"?"is-due":""}"
          role="progressbar"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow=${d??m}
          aria-valuetext=${h.accessibleText}
          aria-label=${ut}
        >
          <div class="fm-bar-fill ${o}" style="width: ${d??0}%"></div>
        </div>
        ${lt?l`
                <div class="fm-meta-row">
                  ${w.length>0?l`
                          <div class="fm-meta-items">
                            ${w.map((R,mt)=>l`${mt>0?l`<span class="fm-meta-sep" aria-hidden="true">·</span>`:m}${R}`)}
                          </div>
                        `:m}
                  ${le?l`
                          <div class="fm-meta-actions">
                            ${D?t.can_manage?l`
                                      <button
                                        type="button"
                                        class="mv-btn-tonal fm-ack-btn"
                                        ?disabled=${G||this._bulkAckBusy}
                                        aria-busy=${G?"true":m}
                                        aria-label=${ct}
                                        @click=${()=>{this._handleAcknowledgeCheck(e,t)}}
                                      >
                                        <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
                                        <span>${G?this._t("filter_check_ack_busy"):this._t("filter_check_ack_btn")}</span>
                                      </button>
                                    `:l`
                                      <span class="mv-chip is-compact is-info fm-check-pill">
                                        <ha-icon
                                          icon="mdi:information-outline"
                                          aria-hidden="true"
                                        ></ha-icon>
                                        <span>${this._t("filter_check_pill_short")}</span>
                                      </span>
                                    `:m}
                            ${ne?l`
                                    <span class="mv-chip is-compact is-ok fm-checked-pill">
                                      <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
                                      <span>${this._t("filter_check_acknowledged")}</span>
                                    </span>
                                  `:m}
                            ${P?l`
                                    <button
                                      type="button"
                                      class="fm-history-toggle"
                                      aria-expanded=${H?"true":"false"}
                                      aria-controls=${oe}
                                      @click=${()=>this._toggleHistory(e.unit_key)}
                                    >
                                      <span>${this._t("filter_history_toggle",{count:e.history.length})}</span>
                                      <ha-icon
                                        class=${H?"fm-history-chevron is-open":"fm-history-chevron"}
                                        icon="mdi:chevron-down"
                                        aria-hidden="true"
                                      ></ha-icon>
                                    </button>
                                  `:m}
                          </div>
                        `:m}
                </div>
              `:m}
        ${H?l`
                <div id=${oe} class="fm-history-panel">
                  <div class="fm-history-heading">${this._t("filter_history_heading")}</div>
                  <ul class="fm-history-list">
                    ${e.history.map(R=>this._renderHistoryEntry(R,a))}
                  </ul>
                </div>
              `:m}
        ${ze({content:ft,role:"alert",politeness:"assertive",extraClass:"fm-row-error"})}
        ${ot?l`
                <p class="fm-season-tip">
                  <ha-icon icon="mdi:weather-sunset" aria-hidden="true"></ha-icon>
                  <span>${this._t("filter_heating_season_hint")}</span>
                </p>
              `:m}
      </div>
    `}_renderReferenceFilterItem(e){let t=O(kt,e.position),i=t?this._t(t):e.position,n=O(xt,e.note_key),a=n?this._t(n):e.note_key,s=e.end_disc_color==="turquoise"||e.end_disc_color==="yellow"?e.end_disc_color:null,o=s==="turquoise"?this._t("guide_disc_turquoise"):s==="yellow"?this._t("guide_disc_yellow"):"",d=I(e.shop_url)?e.shop_url.trim():null,h=`${this._t("guide_article_shop_aria",{article:e.article_number})} (${this._common("opens_in_new_tab")})`;return l`
      <li class="fm-ref-filter-item">
        <div class="fm-ref-filter-head">
          <span class="fm-ref-filter-lead">
            ${d?l`
                    <a
                      class="fm-article-link"
                      href=${d}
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
                  `:l`<code class="fm-article-code">${e.article_number}</code>`}
            <span class="fm-ref-filter-type">${e.filter_type}</span>
            <span class=${e.standard?"fm-ref-badge is-standard":"fm-ref-badge"}>
              ${e.standard?this._t("guide_standard_badge"):this._t("guide_optional_badge")}
            </span>
          </span>
          <span class="fm-ref-pos">${i}</span>
        </div>
        <div class="fm-ref-filter-sub">
          <span class="fm-ref-filter-detail">${e.filter_class} · ${a}</span>
          ${s?l`
                  <span class="fm-disc-badge">
                    <span class="fm-disc-dot is-${s}" aria-hidden="true"></span>
                    <span>${this._t("guide_disc_label",{color:o})}</span>
                  </span>
                `:m}
        </div>
      </li>
    `}_renderReferenceGuideFooter(e){return e.length===0?m:l`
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
    `}_renderReferenceGuideDialog(e){if(e.length===0)return m;let t=ee(e,this._selectedGuideSeries)??e[0],i=e.length>1,n=`fm-${this._instanceId}-guide-dialog-title`,a=`fm-${this._instanceId}-guide-panel`,s=`fm-${this._instanceId}-guide-tab-${t.series}`,o=I(t.shop_url)?t.shop_url.trim():null,d=Qe(t),h=t.filters.some(c=>I(c.shop_url));return l`
      <dialog
        class="mv-dialog fm-guide-dialog"
        closedby="any"
        aria-labelledby=${this._guideOpen?n:m}
        @close=${()=>this._onGuideDialogClose()}
      >
        ${this._guideOpen?l`
                <div class="mv-dialog-surface fm-guide-dialog-surface">
                  <div class="mv-dialog-header fm-guide-dialog-head">
                    <span class="fm-guide-dialog-title-row">
                      <ha-icon
                        class="fm-guide-icon"
                        icon="mdi:book-open-variant-outline"
                        aria-hidden="true"
                      ></ha-icon>
                      <h2 id=${n} class="mv-dialog-title fm-guide-dialog-title">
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
                      ${i?l`
                              <div
                                class="mv-segmented fm-guide-tabs"
                                role="tablist"
                                aria-label=${this._t("guide_series_tabs_aria")}
                                @keydown=${c=>this._handleGuideTabKeydown(c,e,t.series)}
                              >
                                ${e.map(c=>{let _=c.series===t.series;return l`
                                    <button
                                      type="button"
                                      role="tab"
                                      id=${`fm-${this._instanceId}-guide-tab-${c.series}`}
                                      class="mv-seg-btn fm-guide-tab"
                                      aria-selected=${_?"true":"false"}
                                      aria-controls=${a}
                                      tabindex=${_?"0":"-1"}
                                      @click=${()=>this._selectGuideSeries(c.series)}
                                    >
                                      <span>${c.series_label}</span>
                                    </button>
                                  `})}
                              </div>
                            `:l`
                              <div class="fm-guide-subheading">
                                ${this._t("guide_filters_heading",{series:t.series_label})}
                              </div>
                            `}
                      ${o?l`
                              <a
                                class="fm-shop-link"
                                href=${o}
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
                            `:m}
                    </div>
                    <div
                      id=${a}
                      class="fm-guide-panel"
                      role=${i?"tabpanel":m}
                      aria-labelledby=${i?s:m}
                    >
                      ${d||h?l`
                              <div class="fm-guide-kit-bar">
                                ${d?l`<span class="fm-guide-kit-text">${this._t("guide_kit_label",{articles:d})}</span>`:m}
                                ${h?l`<span class="fm-guide-shop-hint">${this._t("guide_article_shop_hint")}</span>`:m}
                              </div>
                            `:m}
                      <ul class="fm-ref-filter-list">
                        ${t.filters.map(c=>this._renderReferenceFilterItem(c))}
                      </ul>
                      <div class="fm-guide-section">
                        <div class="fm-guide-subheading">${this._t("guide_intervals_heading")}</div>
                        <ul class="fm-guide-bullets">
                          <li>${this._t("guide_interval_din")}</li>
                          <li>${this._t("guide_interval_max")}</li>
                          <li>${this._t("guide_interval_both")}</li>
                          <li>${this._t("guide_no_cleaning")}</li>
                          <li>${this._t("guide_safety_mains")}</li>
                          ${t.flaps_block_when_powered?l`<li>${this._t("guide_safety_flaps_s")}</li>`:m}
                          <li>
                            ${this._t(t.heat_exchanger_vacuum_allowed?"guide_plan_a_ii":"guide_plan_a_s")}
                          </li>
                          ${t.legacy_soiling_monitor_possible?l`<li>${this._t("guide_legacy_soiling_s")}</li>`:m}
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
              `:m}
      </dialog>
    `}render(){let e=this._lang(),{data:t,loading:i,error:n}=this._widget,a=Ge({loading:i,hasData:!!t?.found,error:n,lang:e,skeletonHeights:[24,54,54],onRetry:this._widget.retry,emptyIcon:"mdi:air-filter",errorFirst:!0});if(a)return a;let s=t;if(s.filters.length===0)return l`
        <ha-card>
          ${this._config.show_header===!1?m:J({icon:"mdi:air-filter",badgeTone:"off",title:this._t("title"),heading:!0})}
          ${q(n,this._common("retry"),this._widget.retry,"fm-post-error")}
          ${De(this._common("no_units"),"mdi:air-filter")}
        </ha-card>
      `;let o=s.gateway_connected===!1,d=qe(s.filters,this._optimisticAckUnits,o),h=Je(s.filters,this._optimisticAckUnits,o),c=Ze(s.filters),_=this._widget.serverNowMs(Date.now()),f=this._config.show_header===!1&&d.total>0?o?{severity:"warning",icon:"mdi:lan-disconnect",title:this._common("gateway_offline")}:d.unavailable===0&&d.initializing>0&&d.initializing+d.unknown===d.total?{severity:"info",icon:"mdi:progress-clock",title:this._common("initializing")}:d.unavailable===d.total?{severity:"warning",icon:"mdi:lan-disconnect",title:this._common("unavailable")}:null:null;return l`
      <ha-card>
        ${this._renderHeader(d,o)}
        ${q(n,this._common("retry"),this._widget.retry,"fm-post-error")}
        <div
          class="mv-alert-stack fm-offline-alert ${f?"":"is-empty"}"
          role="status"
          aria-live="polite"
        >
          ${f?Pe(f):m}
        </div>
        <div class="mv-sr-only" role="status" aria-live="polite" aria-atomic="true">
          ${this._statusAnnouncement}
        </div>
        ${d.check>0?this._renderCheckBanner(s,e,h):m}
        <div class="fm-filter-list" role="list">
          ${Be(s.filters,p=>p.unit_key,p=>this._renderFilterRow(p,s,_,c))}
        </div>
        ${this._renderReferenceGuideFooter(s.reference_guides)}
        ${this._renderReferenceGuideDialog(s.reference_guides)}
      </ha-card>
    `}};export{rt as MeltemFilterMaintenanceCard};
