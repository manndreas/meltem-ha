// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as De}from"./chunk-WC5K6FVT.js";import"./chunk-A4F73CEU.js";import"./chunk-EBRYQHH6.js";import{a as Ee}from"./chunk-KEK3GS4B.js";import{b as _e,c as fe,f as xe,j as Y,k as N,l as $e}from"./chunk-I7B7RMVY.js";import{A as pe,Aa as L,B as me,C as he,H as w,K as E,L as ye,Q as J,S as ge,V as ve,_ as be,aa as _,b as oe,ba as y,c as m,f as h,ha as O,ia as we,oa as Se,p as Q,ra as q,t as re,u as se,ua as ke,va as Ce,w as le,wa as ee,x as ce,xa as Ae,y as de,ya as Te,z as ue,za as D}from"./chunk-EXCYIKYG.js";import{d as ne}from"./chunk-6DAAAUC2.js";import{e as Z,o as A,w as X,z as T}from"./chunk-ESRFGHRV.js";var d={en:{title:"Weekly schedule",subtitle_count:"{count} of {max} switchpoints \xB7 Runs autonomously on the unit",subtitle_unsynced:"Waiting for schedule sync from unit\u2026",toggle_aria:"Enable weekly schedule",status_active:"Active",status_inactive:"Inactive",schedule_inactive_hint:"Weekly schedule is turned off \u2014 configured switchpoints are currently paused.",legend_carry_over:"Carried over",today_badge:"Today",btn_add:"Switchpoint",btn_add_for_day:"Add for {day}",btn_copy:"Copy",btn_refresh:"Refresh",btn_clear_all:"Clear all",btn_show_all:"Show all {count}",btn_show_day:"Selected day only",timeline_aria:"Weekly schedule by day",day_tab_summary:"{day}: {count} switchpoints",day_tab_summary_one:"{day}: 1 switchpoint",day_tab_summary_empty:"{day}: no switchpoints",day_points_count:"{count}/{max}",carry_over_label:"Active from {day} {time}: {mode}",day_empty:"No switchpoints scheduled for {day}.",schedule_empty:"No switchpoints configured yet. Add your first switchpoint to automate ventilation directly on the unit.",form_add_title:"Add switchpoint",form_edit_title:"Edit switchpoint",form_days_label:"Weekdays",days_preset_weekdays:"Mon\u2013Fri",days_preset_weekend:"Sat\u2013Sun",days_preset_every_day:"Every day",form_time_label:"Time",form_mode_label:"Operating mode",form_airflow_label:"Airflow",form_supply_airflow_label:"Supply airflow",form_extract_airflow_label:"Extract airflow",form_save_btn:"Save switchpoint",form_saving:"Saving\u2026",edit_point_aria:"Edit switchpoint at {time}",delete_point_aria:"Delete switchpoint at {time}",validation_select_day:"Select at least one weekday.",validation_invalid_time:"Enter a valid 24-hour time (HH:MM).",validation_day_limit:"{day} already has the maximum of {max} switchpoints.",validation_total_limit:"Schedule cannot exceed {max} switchpoints in total.",validation_duplicate_time:"A switchpoint already exists on {day} at {time}.",validation_unbalanced_zero:"Set at least supply or extract airflow above 0 m\xB3/h, or choose Off.",clear_confirm_prompt:"Remove all {count} switchpoints from {unit}?",clear_confirm_btn:"Clear schedule",copy_panel_title:"Copy schedule to other rooms",copy_profile_warning:"Unsupported modes on {unit} will be skipped: {modes}",copy_apply_btn:"Copy to {count} rooms",copy_apply_btn_one:"Copy to 1 room",copy_progress:"Copying schedule {done} of {total}\u2026",toast_saved:"Switchpoint saved",toast_deleted:"Switchpoint deleted",toast_cleared:"Weekly schedule cleared",toast_refreshed:"Weekly schedule refreshed",toast_copied:"Schedule copied to {count} rooms",toast_copied_one:"Schedule copied to 1 room",toast_copy_cancelled:"Copy cancelled after {done} of {total} rooms",mode_off:"Off",mode_low:"Low",mode_medium:"Medium",mode_high:"High",mode_manual:"Manual",mode_unbalanced:"Unbalanced",mode_humidity_control:"Humidity control",mode_co2_control:"CO\u2082 control",mode_automatic:"Auto",gateway_offline:"Meltem gateway is disconnected \u2014 schedule changes require a connection.",unit_offline:"Unit is currently unreachable \u2014 schedule edits are unavailable until connection returns.",readonly_admin_hint:"Administrator privileges are required to edit switchpoints. You can still turn the weekly schedule on or off."},de:{title:"Wochenzeitprogramm",subtitle_count:"{count} von {max} Schaltpunkten \xB7 L\xE4uft autark auf dem Ger\xE4t",subtitle_unsynced:"Warten auf Synchronisierung des Zeitprogramms\u2026",toggle_aria:"Wochenzeitprogramm aktivieren",status_active:"Aktiv",status_inactive:"Inaktiv",schedule_inactive_hint:"Das Wochenzeitprogramm ist ausgeschaltet \u2013 eingerichtete Schaltpunkte pausieren derzeit.",legend_carry_over:"\xDCbernommen",today_badge:"Heute",btn_add:"Schaltpunkt",btn_add_for_day:"F\xFCr {day} hinzuf\xFCgen",btn_copy:"Kopieren",btn_refresh:"Aktualisieren",btn_clear_all:"Alle l\xF6schen",btn_show_all:"Alle {count} anzeigen",btn_show_day:"Nur gew\xE4hlten Tag",timeline_aria:"Wochenzeitprogramm nach Wochentag",day_tab_summary:"{day}: {count} Schaltpunkte",day_tab_summary_one:"{day}: 1 Schaltpunkt",day_tab_summary_empty:"{day}: keine Schaltpunkte",day_points_count:"{count}/{max}",carry_over_label:"\xDCbernommen ab {day} {time}: {mode}",day_empty:"Keine Schaltpunkte f\xFCr {day} eingerichtet.",schedule_empty:"Noch keine Schaltpunkte eingerichtet. Ersten Schaltpunkt hinzuf\xFCgen, um die L\xFCftung direkt am Ger\xE4t zu automatisieren.",form_add_title:"Schaltpunkt hinzuf\xFCgen",form_edit_title:"Schaltpunkt bearbeiten",form_days_label:"Wochentage",days_preset_weekdays:"Mo\u2013Fr",days_preset_weekend:"Sa\u2013So",days_preset_every_day:"T\xE4glich",form_time_label:"Uhrzeit",form_mode_label:"Betriebsart",form_airflow_label:"Luftstrom",form_supply_airflow_label:"Zuluftstrom",form_extract_airflow_label:"Abluftstrom",form_save_btn:"Schaltpunkt speichern",form_saving:"Wird gespeichert\u2026",edit_point_aria:"Schaltpunkt um {time} bearbeiten",delete_point_aria:"Schaltpunkt um {time} l\xF6schen",validation_select_day:"Mindestens einen Wochentag ausw\xE4hlen.",validation_invalid_time:"G\xFCltige 24-Stunden-Uhrzeit (HH:MM) eingeben.",validation_day_limit:"{day} hat bereits das Maximum von {max} Schaltpunkten erreicht.",validation_total_limit:"Das Zeitprogramm darf insgesamt maximal {max} Schaltpunkte enthalten.",validation_duplicate_time:"Am {day} um {time} existiert bereits ein Schaltpunkt.",validation_unbalanced_zero:"Mindestens Zu- oder Abluft \xFCber 0\xA0m\xB3/h einstellen oder \u201EAus\u201C w\xE4hlen.",clear_confirm_prompt:"Alle {count} Schaltpunkte auf {unit} l\xF6schen?",clear_confirm_btn:"Alle l\xF6schen",copy_panel_title:"Zeitprogramm auf andere R\xE4ume kopieren",copy_profile_warning:"Nicht unterst\xFCtzte Modi auf {unit} werden \xFCbersprungen: {modes}",copy_apply_btn:"Auf {count} R\xE4ume kopieren",copy_apply_btn_one:"Auf 1 Raum kopieren",copy_progress:"Zeitprogramm {done} von {total} wird kopiert\u2026",toast_saved:"Schaltpunkt gespeichert",toast_deleted:"Schaltpunkt gel\xF6scht",toast_cleared:"Wochenzeitprogramm geleert",toast_refreshed:"Wochenzeitprogramm aktualisiert",toast_copied:"Zeitprogramm auf {count} R\xE4ume kopiert",toast_copied_one:"Zeitprogramm auf 1 Raum kopiert",toast_copy_cancelled:"Kopieren nach {done} von {total} R\xE4umen abgebrochen",mode_off:"Aus",mode_low:"Niedrig",mode_medium:"Mittel",mode_high:"Hoch",mode_manual:"Manuell",mode_unbalanced:"Unbalanciert",mode_humidity_control:"Feuchteregelung",mode_co2_control:"CO\u2082-Regelung",mode_automatic:"Auto",gateway_offline:"Meltem-Gateway ist getrennt \u2013 \xC4nderungen am Zeitprogramm erfordern eine Verbindung.",unit_offline:"Ger\xE4t ist derzeit nicht erreichbar \u2013 \xC4nderungen am Zeitprogramm sind erst nach Wiederverbindung m\xF6glich.",readonly_admin_hint:"Zum Bearbeiten von Schaltpunkten sind Administratorrechte erforderlich. Das Wochenzeitprogramm kann weiterhin ein- und ausgeschaltet werden."}};var I=[0,1,2,3,4,5,6],Ze=["day_mon","day_tue","day_wed","day_thu","day_fri","day_sat","day_sun"],Xe=["day_mon_full","day_tue_full","day_wed_full","day_thu_full","day_fri_full","day_sat_full","day_sun_full"],Qe=42,Je=6,W=100,P=10,H=10,S=1440,et={off:"mode_off",low:"mode_low",medium:"mode_medium",high:"mode_high",manual:"mode_manual",unbalanced:"mode_unbalanced",humidity_control:"mode_humidity_control",co2_control:"mode_co2_control",automatic:"mode_automatic"},tt={off:"off",low:"low",medium:"medium",high:"high",manual:"manual",unbalanced:"unbalanced",humidity_control:"sensor",co2_control:"sensor",automatic:"sensor"},it=/^(\d{1,2}):(\d{2})$/;function $(a){return typeof a!="number"||!Number.isInteger(a)||a<0||a>6?0:a}function F(a,r){let e=Ze[$(a)];return _(w,r,e)}function R(a,r){let e=Xe[$(a)];return _(w,r,e)}function Pe(a){return Z(et,a)??null}function te(a){return Z(tt,a)??"off"}function z(a,r){let e=Math.min(23,Math.max(0,Math.trunc(a)||0)),t=Math.min(59,Math.max(0,Math.trunc(r)||0));return`${String(e).padStart(2,"0")}:${String(t).padStart(2,"0")}`}function Re(a){if(typeof a!="string")return null;let r=it.exec(a.trim());if(!r)return null;let e=Number.parseInt(r[1],10),t=Number.parseInt(r[2],10);return e>23||t>59?null:{hour:e,minute:t}}function M(a,r=0,e=W){if(!Number.isFinite(a))return r;let t=Math.round(a/P)*P;return Math.min(e,Math.max(r,t))}function U(a,r,e,t,i){let n=Pe(a),o=n?_(d,i,n):String(a??"");if(a==="low"&&typeof t?.low=="number"&&Number.isFinite(t.low))return`${o} (${A(t.low)})`;if(a==="medium"&&typeof t?.medium=="number"&&Number.isFinite(t.medium))return`${o} (${A(t.medium)})`;if(a==="high"&&typeof t?.high=="number"&&Number.isFinite(t.high))return`${o} (${A(t.high)})`;if(a==="manual"&&typeof r=="number"&&Number.isFinite(r))return`${o} (${A(r)})`;if(a==="unbalanced"){let s=typeof r=="number"&&Number.isFinite(r)?Math.round(r):0,l=typeof e=="number"&&Number.isFinite(e)?Math.round(e):0,c=y(w,i);return`${o} (${c.supply} ${s} / ${c.extract} ${l}\xA0${c.m3h_unit})`}return o}function Ie(a,r,e,t,i){switch(a){case"off":return _(d,i,"mode_off");case"low":return typeof t?.low=="number"&&Number.isFinite(t.low)?`${Math.round(t.low)}`:_(d,i,"mode_low");case"medium":return typeof t?.medium=="number"&&Number.isFinite(t.medium)?`${Math.round(t.medium)}`:_(d,i,"mode_medium");case"high":return typeof t?.high=="number"&&Number.isFinite(t.high)?`${Math.round(t.high)}`:_(d,i,"mode_high");case"manual":return typeof r=="number"&&Number.isFinite(r)?`${Math.round(r)}`:_(d,i,"mode_manual");case"unbalanced":{let n=typeof r=="number"&&Number.isFinite(r)?Math.round(r):0,o=typeof e=="number"&&Number.isFinite(e)?Math.round(e):0;return`${n}/${o}`}case"humidity_control":return"rH";case"co2_control":return"CO\u2082";case"automatic":return _(d,i,"mode_automatic");default:return""}}function We(a){return[...a].sort((r,e)=>r.day_of_week-e.day_of_week||r.hour-e.hour||r.minute-e.minute||r.slot-e.slot)}function K(a,r){return a.filter(e=>e.day_of_week===r)}function ie(a,r){if(a.length===0)return null;let e=null;for(let t of a)if(t.day_of_week<r)e=t;else break;return e??a[a.length-1]}function ae(a,r){if(a.length===0)return[];let e=K(a,r),t=ie(a,r)??a[a.length-1],i=[],n=(l,c,p,u)=>{c<=l||i.push({startMinute:l,endMinute:c,startPct:l/S*100,widthPct:(c-l)/S*100,mode:p.mode,tone:te(p.mode),supplyAirflow:p.supply_airflow,extractAirflow:p.extract_airflow,isCarryOver:u,sourceDay:$(p.day_of_week),sourceHour:p.hour,sourceMinute:p.minute})};if(e.length===0)return n(0,S,t,!0),i;let o=0,s=Math.min(S,Math.max(0,e[0].hour*60+e[0].minute));s>0&&(n(0,s,t,!0),o=s);for(let l=0;l<e.length;l+=1){let c=e[l],p=Math.min(S,Math.max(o,c.hour*60+c.minute)),u=l+1<e.length?Math.min(S,Math.max(p,e[l+1].hour*60+e[l+1].minute)):S;n(p,u,c,!1),o=u}return i}function Me(a){if(a>=S)return"24:00";let r=Math.max(0,Math.floor(a));return z(Math.floor(r/60),r%60)}function Fe(a,r=0){if(typeof a!="number"||!Number.isFinite(a)||a<0||a>=S)return null;let e=typeof r=="number"&&Number.isFinite(r)&&r>0?Math.floor(r):0;return(a+e)%S/S*100}function ze(a,r,e,t){let i=R(a,t),n=K(r,a),o=n.length===0?_(d,t,"day_tab_summary_empty",{day:i}):n.length===1?_(d,t,"day_tab_summary_one",{day:i}):_(d,t,"day_tab_summary",{day:i,count:n.length}),s=ae(r,a);if(s.length===0)return o;let l=s.map(c=>{let p=Me(c.startMinute),u=Me(c.endMinute),f=U(c.mode,c.supplyAirflow,c.extractAirflow,e,t);return`${p}\u2013${u} ${f}`});return`${o}. ${l.join(", ")}`}function at(a){return a.includes("medium")?"medium":a.includes("low")?"low":a.length>0?a[0]:"medium"}function Ue(a,r){let e=Array.from(new Set(a.map($))).sort((t,i)=>t-i);return{editSlot:null,expectedDay:null,expectedHour:null,expectedMinute:null,days:e.length>0?e:[0],timeText:"07:00",mode:at(r),manualAirflow:40,supplyAirflow:30,extractAirflow:60}}function Oe(a){let r=$(a.day_of_week),e=a.mode==="manual"&&typeof a.supply_airflow=="number"?M(a.supply_airflow,H):40,t=a.mode==="unbalanced"&&typeof a.supply_airflow=="number"?M(a.supply_airflow,0):30,i=a.mode==="unbalanced"&&typeof a.extract_airflow=="number"?M(a.extract_airflow,0):60;return{editSlot:a.slot,expectedDay:r,expectedHour:a.hour,expectedMinute:a.minute,days:[r],timeText:z(a.hour,a.minute),mode:a.mode,manualAirflow:e,supplyAirflow:t,extractAirflow:i}}function V(a,r,e){let t=Array.from(new Set(a.days.map($))).sort((c,p)=>c-p);if(t.length===0)return{code:"select_day",message:_(d,e,"validation_select_day")};let i=Re(a.timeText);if(!i)return{code:"invalid_time",message:_(d,e,"validation_invalid_time")};if(r.allowed_modes.length>0&&!r.allowed_modes.includes(a.mode))return{code:"mode_not_allowed",message:_(d,e,"form_mode_label")};if(a.mode==="manual"&&(!Number.isFinite(a.manualAirflow)||a.manualAirflow<H||a.manualAirflow>W))return{code:"manual_airflow_range",message:_(d,e,"form_airflow_label")};if(a.mode==="unbalanced"){let c=Number.isFinite(a.supplyAirflow)?a.supplyAirflow:0,p=Number.isFinite(a.extractAirflow)?a.extractAirflow:0;if(c<=0&&p<=0)return{code:"unbalanced_zero",message:_(d,e,"validation_unbalanced_zero")}}let n=Number.isInteger(r.max_slots)&&r.max_slots>0?r.max_slots:Qe,o=Number.isInteger(r.max_per_day)&&r.max_per_day>0?r.max_per_day:Je,s=a.editSlot!==null?r.points.filter(c=>c.slot!==a.editSlot):r.points;if(s.length+t.length>n)return{code:"total_limit",message:_(d,e,"validation_total_limit",{max:n})};let l=z(i.hour,i.minute);for(let c of t){let p=s.filter(u=>u.day_of_week===c);if(p.some(u=>u.hour===i.hour&&u.minute===i.minute))return{code:"duplicate_time",message:_(d,e,"validation_duplicate_time",{day:R(c,e),time:l})};if(p.length>=o)return{code:"day_limit",message:_(d,e,"validation_day_limit",{day:R(c,e),max:o})}}return null}function Ne(a,r,e,t){let i=Re(a.timeText);if(!i)return null;let n=Array.from(new Set(a.days.map($))).sort((s,l)=>s-l);if(n.length===0)return null;let o={type:T.saveSchedulePoint,unit:r,days:a.editSlot!==null?[n[0]]:n,hour:i.hour,minute:i.minute,mode:a.mode,language:t};return e&&(o.entry_id=e),a.mode==="manual"?o.supply_airflow=M(a.manualAirflow,H):a.mode==="unbalanced"&&(o.supply_airflow=M(a.supplyAirflow,0),o.extract_airflow=M(a.extractAirflow,0)),a.editSlot!==null&&(o.slot=a.editSlot,a.expectedDay!==null&&a.expectedHour!==null&&a.expectedMinute!==null&&(o.expected_day=a.expectedDay,o.expected_hour=a.expectedHour,o.expected_minute=a.expectedMinute)),o}function Le(a,r,e,t){let i={type:T.deleteSchedulePoint,unit:r,slot:a.slot,expected_day:a.day_of_week,expected_hour:a.hour,expected_minute:a.minute,language:t};return e&&(i.entry_id=e),i}function He(a,r){let e=[];for(let t of a.incompatible_modes){let i=Pe(t);e.push(i?_(d,r,i):String(t))}return e}var nt=[0,1,2,3,4],ot=[5,6];function Ke(a){let{uid:r,payload:e,lang:t,copyOpen:i,copyTargets:n,copyRunning:o,copyDone:s,copyTotal:l,effectiveAvailable:c}=a;if(!i||!e.can_manage)return h;let p=y(d,t),u=y(w,t),f=e.copy_targets.filter(g=>g.available&&n.has(g.key)),v=f.filter(g=>g.incompatible_modes.length>0),k=f.length===1?p.copy_apply_btn_one:_(d,t,"copy_apply_btn",{count:f.length});return m`
    <div id="${r}-copy-panel" class="sc-copy-panel" role="region" aria-labelledby="${r}-copy-title">
      <div class="sc-panel-head">
        <h3 id="${r}-copy-title" class="sc-panel-title">${p.copy_panel_title}</h3>
        <button
          type="button"
          class="mv-icon-btn sc-panel-close"
          aria-label=${u.close}
          title=${u.close}
          ?disabled=${o}
          @click=${a.onClose}
        >
          <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
        </button>
      </div>

      <div class="sc-chip-row">
        ${e.copy_targets.map(g=>{let C=n.has(g.key);return m`
            <button
              type="button"
              class="mv-chip ${C?"is-active":""}"
              aria-pressed=${C?"true":"false"}
              ?disabled=${!g.available||o}
              @click=${()=>a.onToggleTarget(g.key)}
            >
              ${C?m`<ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>`:h}
              <span>${g.name}${g.available?"":` (${u.unavailable})`}</span>
            </button>
          `})}
      </div>

      ${v.length>0?m`
              <div class="sc-copy-warnings">
                ${v.map(g=>{let C=He(g,t).join(", ");return D({severity:"warning",title:_(d,t,"copy_profile_warning",{unit:g.name,modes:C})})})}
              </div>
            `:h}

      ${o?m`
              <div class="sc-copy-progress" role="status" aria-live="polite">
                <span>
                  ${_(d,t,"copy_progress",{done:Math.min(s+1,l),total:l})}
                </span>
                <button
                  type="button"
                  class="mv-btn-secondary"
                  @click=${a.onCancelCopy}
                >
                  <span>${u.cancel}</span>
                </button>
              </div>
            `:m`
              <div class="sc-form-footer">
                <button
                  type="button"
                  class="mv-btn-primary"
                  ?disabled=${f.length===0||!c}
                  @click=${a.onRunCopy}
                >
                  <ha-icon icon="mdi:content-copy" aria-hidden="true"></ha-icon>
                  <span>${k}</span>
                </button>
              </div>
            `}
    </div>
  `}function rt(a,r,e,t,i,n){let o=y(d,t);return m`
    <fieldset class="sc-fieldset">
      <div class="sc-legend-row">
        <legend class="sc-field-label">${o.form_days_label}</legend>
        ${r?h:m`
                <div class="sc-chip-row">
                  <button
                    type="button"
                    class="mv-chip is-compact"
                    ?disabled=${e}
                    @click=${()=>i(nt)}
                  >
                    <span>${o.days_preset_weekdays}</span>
                  </button>
                  <button
                    type="button"
                    class="mv-chip is-compact"
                    ?disabled=${e}
                    @click=${()=>i(ot)}
                  >
                    <span>${o.days_preset_weekend}</span>
                  </button>
                  <button
                    type="button"
                    class="mv-chip is-compact"
                    ?disabled=${e}
                    @click=${()=>i(I)}
                  >
                    <span>${o.days_preset_every_day}</span>
                  </button>
                </div>
              `}
      </div>
      <div class="sc-chip-row">
        ${I.map(s=>{let l=a.days.includes(s);return m`
            <button
              type="button"
              class="mv-chip ${l?"is-active":""}"
              data-form-day=${s}
              aria-pressed=${l?"true":"false"}
              ?disabled=${e}
              @click=${()=>n(s)}
            >
              <span>${F(s,t)}</span>
            </button>
          `})}
      </div>
    </fieldset>
  `}function st(a,r,e,t){let i=y(d,e);return a.mode==="manual"?m`
      <div class="sc-field">
        <div class="sc-slider-head">
          <span class="sc-field-label">${i.form_airflow_label}</span>
          <span class="sc-slider-val">${A(a.manualAirflow)}</span>
        </div>
        <mv-airflow-slider
          .value=${a.manualAirflow}
          .min=${H}
          .max=${W}
          .step=${P}
          tone="balanced"
          .label=${i.form_airflow_label}
          .language=${e}
          ?disabled=${r}
          @airflow-preview=${n=>t("manualAirflow",n)}
          @airflow-commit=${n=>t("manualAirflow",n)}
        ></mv-airflow-slider>
      </div>
    `:a.mode==="unbalanced"?m`
      <div class="sc-form-grid">
        <div class="sc-field">
          <div class="sc-slider-head">
            <span class="sc-field-label">${i.form_supply_airflow_label}</span>
            <span class="sc-slider-val">${A(a.supplyAirflow)}</span>
          </div>
          <mv-airflow-slider
            .value=${a.supplyAirflow}
            .min=${0}
            .max=${W}
            .step=${P}
            tone="supply"
            .label=${i.form_supply_airflow_label}
            .language=${e}
            ?disabled=${r}
            @airflow-preview=${n=>t("supplyAirflow",n)}
            @airflow-commit=${n=>t("supplyAirflow",n)}
          ></mv-airflow-slider>
        </div>
        <div class="sc-field">
          <div class="sc-slider-head">
            <span class="sc-field-label">${i.form_extract_airflow_label}</span>
            <span class="sc-slider-val">${A(a.extractAirflow)}</span>
          </div>
          <mv-airflow-slider
            .value=${a.extractAirflow}
            .min=${0}
            .max=${W}
            .step=${P}
            tone="extract"
            .label=${i.form_extract_airflow_label}
            .language=${e}
            ?disabled=${r}
            @airflow-preview=${n=>t("extractAirflow",n)}
            @airflow-commit=${n=>t("extractAirflow",n)}
          ></mv-airflow-slider>
        </div>
      </div>
    `:h}function Be(a){let{uid:r,payload:e,lang:t,draft:i,saving:n,effectiveAvailable:o}=a;if(!i||!e.can_manage)return h;let s=y(d,t),l=y(w,t),c=i.editSlot!==null,p=V(i,e,t);return m`
    <form
      id="${r}-form-panel"
      class="sc-form-panel"
      aria-labelledby="${r}-form-title"
      novalidate
      @submit=${a.onSubmit}
    >
      <div class="sc-panel-head">
        <h3 id="${r}-form-title" class="sc-panel-title">
          ${c?s.form_edit_title:s.form_add_title}
        </h3>
        <button
          type="button"
          class="mv-icon-btn sc-panel-close"
          aria-label=${l.close}
          title=${l.close}
          ?disabled=${n}
          @click=${a.onClose}
        >
          <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
        </button>
      </div>

      ${rt(i,c,n,t,a.onSetDraftDays,a.onToggleDraftDay)}

      <div class="sc-form-grid">
        <div class="sc-field">
          <label class="sc-field-label" for="${r}-time">${s.form_time_label}</label>
          <input
            id="${r}-time"
            class="sc-time-input"
            type="time"
            required
            aria-invalid=${p?.code==="invalid_time"?"true":h}
            .value=${Q(i.timeText)}
            ?disabled=${n}
            @input=${a.onTimeInput}
          />
        </div>

        <div class="sc-field">
          <label class="sc-field-label" for="${r}-mode">${s.form_mode_label}</label>
          <select
            id="${r}-mode"
            class="mv-select sc-mode-select"
            .value=${Q(i.mode)}
            ?disabled=${n}
            @change=${a.onModeChange}
          >
            ${e.allowed_modes.map(u=>m`
                <option value=${u} ?selected=${i.mode===u}>
                  ${U(u,null,null,e.preset_airflows,t)}
                </option>
              `)}
          </select>
        </div>
      </div>

      ${st(i,n,t,a.onSliderChange)}

      ${q({role:"alert",politeness:"assertive",content:p?D({severity:"error",title:p.message}):h})}

      <div class="sc-form-footer">
        <button
          type="submit"
          class="mv-btn-primary"
          aria-busy=${n?"true":h}
          ?disabled=${!!p||n||!o}
        >
          <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
          <span>${n?s.form_saving:s.form_save_btn}</span>
        </button>
      </div>
    </form>
  `}var Ge=oe`
  ha-card {
    container-name: sc-schedule-card;
  }

  :host(:has(.sc-copy-panel, .sc-form-panel, .mv-confirm-bar)) {
    position: relative;
    z-index: 30;
  }

  .sc-actions-trailing {
    display: inline-flex;
    align-items: center;
    margin-inline-start: auto;
  }

  .sc-subtitle-footer {
    margin: 2px 0 0;
    padding-top: 10px;
    border-top: 1px solid var(--mv-divider);
  }

  .sc-subtitle {
    margin: -4px 0 0;
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
    overflow-wrap: anywhere;
  }

  .sc-header-trailing {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex-shrink: 0;
  }

  .sc-master-label {
    font-size: var(--mv-font-m);
    font-weight: 600;
    color: var(--primary-text-color, #212121);
    white-space: nowrap;
  }

  .sc-actions {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  .sc-popout-anchor {
    display: contents;
  }

  .sc-popout-anchor > .mv-confirm-bar {
    box-sizing: border-box;
    order: 10;
    flex: 1 0 100%;
    width: 100%;
    margin-top: 4px;
  }

  .sc-readonly-note {
    margin: 0;
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  /* -------------------------------------------------------------------------
     Unified 24h Weekly Timeline (role="tablist" vertical master-detail)
     ------------------------------------------------------------------------- */
  .sc-timeline-section {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .sc-timeline-section.is-inactive .sc-track,
  .sc-timeline-section.is-inactive .sc-legend-swatch {
    filter: saturate(0.22);
  }

  .sc-inactive-hint {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    padding: 6px 10px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-tonal);
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .sc-inactive-hint ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    --mdc-icon-size: 15px;
    line-height: 1;
    flex-shrink: 0;
    margin-top: 2px;
    color: var(--mv-subtle-muted);
  }

  .sc-axis-row {
    display: grid;
    grid-template-columns: 44px minmax(0, 1fr) 40px;
    align-items: center;
    gap: 8px;
    padding-inline: 8px;
    font-size: var(--mv-font-s);
    line-height: 1.2;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .sc-axis-ticks {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-width: 0;
  }

  .sc-axis-spacer {
    display: block;
  }

  .sc-day-list {
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .sc-day-row {
    appearance: none;
    box-sizing: border-box;
    width: 100%;
    min-height: 40px;
    margin: 0;
    padding: 6px 8px;
    display: grid;
    grid-template-columns: 44px minmax(0, 1fr) 40px;
    align-items: center;
    gap: 8px;
    border: none;
    border-radius: var(--mv-radius-s);
    background: transparent;
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    text-align: start;
    cursor: pointer;
    transition:
      background-color var(--mv-dur-fast) var(--mv-ease-standard),
      box-shadow var(--mv-dur-fast) var(--mv-ease-standard);
  }

  .sc-day-row:hover {
    background: var(--mv-surface-tonal);
  }

  .sc-day-row[aria-selected="true"] {
    background: var(--mv-active-fill);
    box-shadow: inset 0 0 0 1.5px var(--mv-primary-accent);
  }

  .sc-day-row[aria-selected="true"]:hover {
    background: var(--mv-active-fill-hover);
  }

  .sc-day-name-cell {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-width: 0;
    font-size: var(--mv-font-s);
    font-weight: 700;
    line-height: 1.2;
  }

  .sc-today-dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--mv-primary-accent);
    flex-shrink: 0;
  }

  /* Physical LTR 24h track so chronological 00 -> 24 progression holds in RTL locales. */
  .sc-track {
    box-sizing: border-box;
    position: relative;
    display: flex;
    align-items: stretch;
    width: 100%;
    height: 26px;
    border-radius: 7px;
    background: var(--mv-surface-recessed);
    overflow: hidden;
    min-width: 0;
  }

  .sc-now-line {
    position: absolute;
    top: -2px;
    bottom: -2px;
    width: 2px;
    transform: translateX(-1px);
    background: var(--primary-text-color, #212121);
    box-shadow: 0 0 0 1px var(--mv-surface-card);
    border-radius: 1px;
    pointer-events: none;
    z-index: 2;
  }

  .sc-seg {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    height: 100%;
    min-width: 3px;
    padding-inline: 2px;
    border-right: 1px solid var(--mv-surface-card);
    font-size: var(--mv-font-s);
    font-weight: 700;
    line-height: 1;
    font-variant-numeric: tabular-nums;
    overflow: hidden;
    white-space: nowrap;
  }

  .sc-seg:last-child {
    border-right: none;
  }

  .sc-seg-off {
    background-color: var(--mv-surface-recessed);
    color: var(--mv-subtle-muted);
  }

  .sc-seg-low {
    background-color: color-mix(in srgb, var(--mv-supply-color) 24%, var(--mv-surface-card));
    color: var(--primary-text-color, #212121);
  }

  .sc-seg-medium {
    background-color: color-mix(
      in srgb,
      var(--primary-color, #03a9f4) 36%,
      var(--mv-surface-card)
    );
    color: var(--primary-text-color, #212121);
  }

  .sc-seg-high {
    background-color: var(--mv-primary-fill);
    color: #ffffff;
  }

  .sc-seg-manual {
    background-color: color-mix(
      in srgb,
      var(--success-color, #10b981) 30%,
      var(--mv-surface-card)
    );
    color: var(--primary-text-color, #212121);
  }

  .sc-seg-unbalanced {
    background-color: color-mix(in srgb, var(--mv-extract-color) 32%, var(--mv-surface-card));
    color: var(--primary-text-color, #212121);
  }

  .sc-seg-sensor {
    background-color: color-mix(in srgb, var(--mv-co2-color) 28%, var(--mv-surface-card));
    color: var(--primary-text-color, #212121);
  }

  /* Overnight carry-over rendered with diagonal stripe hatching (never low opacity). */
  .sc-seg.is-carryover {
    background-image: repeating-linear-gradient(
      -45deg,
      transparent 0 5px,
      color-mix(in srgb, var(--mv-surface-card) 42%, transparent) 5px 9px
    );
  }

  .sc-seg-high.is-carryover {
    background-image: repeating-linear-gradient(
      -45deg,
      transparent 0 5px,
      rgba(255, 255, 255, 0.24) 5px 9px
    );
  }

  .sc-day-count-cell {
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    gap: 2px;
    font-size: var(--mv-font-s);
    font-weight: 600;
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .sc-day-row[aria-selected="true"] .sc-day-count-cell {
    color: var(--mv-primary-accent);
    font-weight: 700;
  }

  .sc-day-chevron {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    --mdc-icon-size: 15px;
    line-height: 1;
    flex-shrink: 0;
  }

  .sc-legend {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
    padding: 4px 8px 0;
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
  }

  .sc-legend-item {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    white-space: nowrap;
  }

  .sc-legend-swatch {
    display: inline-block;
    width: 10px;
    height: 10px;
    border-radius: 3px;
    flex-shrink: 0;
  }

  .sc-legend-swatch.is-carryover {
    background-image: repeating-linear-gradient(
      -45deg,
      transparent 0 2px,
      color-mix(in srgb, var(--mv-surface-card) 68%, transparent) 2px 4px
    );
  }

  /* -------------------------------------------------------------------------
     Selected Day Detail Pane (role="tabpanel")
     ------------------------------------------------------------------------- */
  .sc-detail-pane {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding-top: 12px;
    border-top: 1px solid var(--mv-divider);
    min-width: 0;
  }

  .sc-detail-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
  }

  .sc-detail-title-group {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
    min-width: 0;
  }

  .sc-detail-heading {
    margin: 0;
    font-size: var(--mv-font-l);
    font-weight: 700;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
  }

  .sc-detail-count {
    font-size: var(--mv-font-s);
    color: var(--mv-subtle-muted);
    font-variant-numeric: tabular-nums;
  }

  .sc-detail-actions {
    display: inline-flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 6px;
  }

  .sc-carryover-note {
    display: flex;
    align-items: flex-start;
    gap: 6px;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .sc-carryover-note ha-icon {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 15px;
    height: 15px;
    --mdc-icon-size: 15px;
    line-height: 1;
    flex-shrink: 0;
    margin-top: 2px;
  }

  .sc-point-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 10px;
  }

  .sc-point-info {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
    flex: 1 1 160px;
  }

  .sc-point-swatch {
    width: 8px;
    height: 22px;
    border-radius: 4px;
    flex-shrink: 0;
  }

  .sc-point-time {
    font-size: var(--mv-font-l);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
    color: var(--primary-text-color, #212121);
  }

  .sc-point-mode {
    font-size: var(--mv-font-m);
    font-weight: 500;
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .sc-point-actions {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex-shrink: 0;
    margin-inline-start: auto;
  }

  .sc-point-del {
    color: var(--mv-error-accent);
  }

  .sc-point-del ha-icon {
    color: var(--mv-error-accent);
  }

  /* -------------------------------------------------------------------------
     Contextual Add / Edit Form & Copy Popout (Desktop) / Inline Drawer (Mobile)
     ------------------------------------------------------------------------- */
  .sc-form-panel,
  .sc-copy-panel {
    box-sizing: border-box;
    order: 10;
    flex: 1 0 100%;
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 12px 14px;
    border-radius: var(--mv-radius-l);
    background: var(--mv-surface-tonal);
    box-shadow: inset 0 0 0 1px var(--mv-divider);
    animation: mv-panel-in var(--mv-dur-enter) var(--mv-ease-out) backwards;
  }

  .sc-copy-panel .mv-chip.is-active {
    background: var(--mv-tint-ok);
    box-shadow: inset 0 0 0 1.5px var(--mv-recovery-accent);
  }

  .sc-copy-panel .mv-chip.is-active ha-icon {
    color: var(--mv-recovery-accent);
  }

  .sc-panel-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    min-width: 0;
  }

  .sc-panel-title {
    flex: 1 1 auto;
    min-width: 0;
    margin: 0;
    font-size: var(--mv-font-l);
    font-weight: 700;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .sc-panel-close {
    width: 30px;
    height: 30px;
    background: transparent;
  }

  .sc-panel-close:hover:where(:not(:disabled)) {
    background: var(--mv-surface-tonal-hover);
  }

  .sc-fieldset {
    margin: 0;
    padding: 0;
    border: none;
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .sc-legend-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 6px;
  }

  .sc-field-label {
    padding: 0;
    font-size: var(--mv-font-m);
    font-weight: 600;
    color: var(--mv-subtle-muted);
  }

  .sc-chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .sc-form-grid {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px 12px;
  }

  .sc-field {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
  }

  .sc-time-input {
    box-sizing: border-box;
    width: 100%;
    min-height: 40px;
    height: 40px;
    padding: 0 12px;
    border-radius: var(--mv-radius-m);
    border: 1px solid var(--mv-control-border);
    background: var(--mv-surface-card);
    color: var(--primary-text-color, #212121);
    font-family: inherit;
    font-size: var(--mv-font-l);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    transition: border-color var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .sc-time-input:hover:not(:disabled) {
    border-color: var(--mv-primary-accent);
  }

  .sc-mode-select {
    width: 100%;
  }

  .sc-slider-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .sc-slider-val {
    font-size: var(--mv-font-m);
    font-weight: 700;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
  }

  .sc-form-footer {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 8px;
  }

  .sc-copy-warnings {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .sc-copy-progress {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
    padding: 8px 10px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-card);
    font-size: var(--mv-font-s);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  /* -------------------------------------------------------------------------
     Desktop Contextual Popouts & Responsive Container Queries (320px Reflow)
     ------------------------------------------------------------------------- */
  @container sc-schedule-card (min-width: 600px) {
    .sc-popout-anchor {
      display: inline-flex;
      position: relative;
      align-items: center;
    }

    .sc-actions:not(.has-trailing-toggle) > .sc-popout-anchor[data-menu="clear"] {
      margin-inline-start: auto;
    }

    .sc-actions.has-trailing-toggle > .sc-popout-anchor[data-menu="clear"] {
      margin-inline-start: 6px;
      padding-inline-start: 10px;
      border-inline-start: 1px solid var(--mv-divider);
    }

    .sc-detail-head,
    .sc-point-row {
      position: relative;
    }

    .sc-popout-anchor > .sc-form-panel,
    .sc-popout-anchor > .sc-copy-panel {
      position: absolute;
      top: calc(100% + 8px);
      inset-inline-start: 0;
      z-index: 40;
      order: 0;
      flex: none;
      width: min(440px, calc(100cqi - 32px));
      max-width: min(440px, calc(100vw - 24px));
      border: 1px solid var(--mv-border-overlay);
      background: var(--mv-surface-overlay);
      box-shadow: var(--mv-shadow-popover);
    }

    .sc-popout-anchor[data-menu="copy"] > .sc-copy-panel {
      width: min(400px, calc(100cqi - 32px));
    }

    .sc-popout-anchor[data-menu="clear"] > .mv-confirm-bar {
      position: absolute;
      top: calc(100% + 8px);
      inset-inline-end: 0;
      z-index: 40;
      order: 0;
      flex: none;
      flex-direction: column;
      align-items: stretch;
      gap: 10px;
      width: min(360px, calc(100cqi - 32px));
      max-width: min(360px, calc(100vw - 24px));
      margin-top: 0;
      padding: 12px 14px;
      border-radius: var(--mv-radius-l);
      border: 1px solid var(--mv-border-overlay);
      border-inline-start: 3px solid var(--mv-error-accent);
      background: var(--mv-surface-overlay);
      box-shadow: var(--mv-shadow-popover);
    }

    .sc-detail-head > .sc-form-panel,
    .sc-point-row > .sc-form-panel {
      position: absolute;
      bottom: calc(100% + 8px);
      inset-inline-end: 0;
      z-index: 40;
      order: 0;
      flex: none;
      width: min(440px, calc(100cqi - 32px));
      max-width: min(440px, calc(100vw - 24px));
      border: 1px solid var(--mv-border-overlay);
      background: var(--mv-surface-overlay);
      box-shadow: var(--mv-shadow-popover);
    }

    .sc-form-panel[data-popout-shifted],
    .sc-copy-panel[data-popout-shifted],
    .sc-popout-anchor[data-menu="clear"] > .mv-confirm-bar[data-popout-shifted] {
      translate: var(--mv-popout-shift-x, 0px) 0;
    }

    .sc-form-panel[data-popout-placement="below"],
    .sc-copy-panel[data-popout-placement="below"],
    .sc-popout-anchor[data-menu="clear"] > .mv-confirm-bar[data-popout-placement="below"] {
      top: calc(100% + 8px);
      bottom: auto;
    }

    .sc-form-panel[data-popout-placement="above"],
    .sc-copy-panel[data-popout-placement="above"],
    .sc-popout-anchor[data-menu="clear"] > .mv-confirm-bar[data-popout-placement="above"] {
      top: auto;
      bottom: calc(100% + 8px);
    }
  }

  @container (max-width: 440px) {
    .sc-form-grid {
      grid-template-columns: 1fr;
    }

    .sc-axis-row,
    .sc-day-row {
      grid-template-columns: 38px minmax(0, 1fr) 34px;
      gap: 6px;
      padding-inline: 4px;
    }
  }

  @media (pointer: coarse) {
    .sc-day-row {
      min-height: 44px;
    }

    .sc-panel-close {
      width: 36px;
      height: 36px;
    }
  }

  /* -------------------------------------------------------------------------
     Windows Forced Colors Mode (ZERO transitions or animations inside)
     ------------------------------------------------------------------------- */
  @media (forced-colors: active) {
    .sc-day-row {
      border: 1px solid transparent;
    }

    .sc-day-row[aria-selected="true"] {
      forced-color-adjust: none;
      border-color: Highlight;
      background: Highlight;
      color: HighlightText;
      box-shadow: none;
    }

    .sc-day-row[aria-selected="true"] .sc-day-count-cell,
    .sc-day-row[aria-selected="true"] .sc-day-chevron {
      color: HighlightText;
    }

    .sc-today-dot {
      background: CanvasText;
      border: 1px solid CanvasText;
    }

    .sc-day-row[aria-selected="true"] .sc-today-dot {
      background: HighlightText;
      border-color: HighlightText;
    }

    .sc-track {
      border: 1px solid CanvasText;
      background: Canvas;
    }

    .sc-seg {
      forced-color-adjust: none;
      border: 1px solid CanvasText;
      background: Highlight;
      color: HighlightText;
      box-shadow: none;
    }

    .sc-seg.sc-seg-off {
      background: Canvas;
      color: CanvasText;
    }

    .sc-seg.is-carryover {
      border-style: dashed;
      background-image: none;
    }

    .sc-timeline-section.is-inactive .sc-track,
    .sc-timeline-section.is-inactive .sc-legend-swatch {
      filter: none;
    }

    .sc-timeline-section.is-inactive .sc-seg {
      background: Canvas;
      border-color: GrayText;
      color: GrayText;
    }

    .sc-inactive-hint {
      border: 1px solid CanvasText;
      background: Canvas;
      color: CanvasText;
    }

    .sc-inactive-hint ha-icon {
      color: CanvasText;
    }

    .sc-now-line {
      background: CanvasText;
      box-shadow: none;
      outline: 1px solid Canvas;
    }

    .sc-legend-swatch,
    .sc-point-swatch {
      border: 1px solid CanvasText;
    }

    .sc-legend-swatch.is-carryover {
      border-style: dashed;
      background-image: none;
    }

    .sc-form-panel,
    .sc-copy-panel,
    .sc-copy-progress {
      border: 1px solid CanvasText;
    }

    .sc-time-input {
      border-color: ButtonBorder;
      background: Field;
      color: FieldText;
    }
  }

  /* -------------------------------------------------------------------------
     Reduced Motion (matches or exceeds every animated/transitioned selector)
     ------------------------------------------------------------------------- */
  @media (prefers-reduced-motion: reduce) {
    .sc-day-row,
    .sc-time-input {
      transition: none;
    }

    .sc-form-panel,
    .sc-copy-panel {
      animation: none;
    }
  }
`;var lt=0,Ye=6e4,ct=[["low","mode_low"],["medium","mode_medium"],["high","mode_high"],["manual","mode_manual"],["unbalanced","mode_unbalanced"],["sensor","mode_automatic"],["off","mode_off"]],qe=class extends $e{constructor(){super({subscribeType:T.subscribeUnitSchedule,fallbackType:T.unitSchedule,initialConfig:{}});this._uid=`sc${++lt}`;this._dayInitialized=!1;this._lastUnitKey=null;this._copyCancelled=!1;this._opGen=0;this._payloadReceivedAtMs=0;this._tickNowClock=()=>{this._widget.data?.found&&(this._nowTickMs=Date.now())};this._selectedDay=0,this._showAll=!1,this._draft=null,this._formAnchor="toolbar",this._saving=!1,this._deletingSlot=null,this._refreshing=!1,this._clearing=!1,this._togglingMaster=!1,this._copyOpen=!1,this._copyTargets=new Set,this._copyRunning=!1,this._copyDone=0,this._copyTotal=0,this._actionError=null,this._nowTickMs=0,this._clearConfirm=new xe(this,{isBusy:()=>this._clearing}),this._escape=new _e(this),this._nowClock=new Se(this),this._outsidePointer=new fe(this),this._popoutPosition=new Ee(this),this._unitSync=new De(this,{isEnabled:()=>this._config.sync_selected_unit===!0,getConfigEntryId:()=>this._config.entry_id,getConfigUnitKey:()=>this._config.unit,getDataEntryId:()=>this._widget.data?.entry_id,getDataUnitKey:()=>this._widget.data?.unit_key,getDataUnitName:()=>this._widget.data?.name,isBlocked:()=>this._draft!==null||this._isBusy(),onUnitChanged:()=>{this._resetUnitTransientState(),this._lastUnitKey=null,this._widget.resetForConfig(!0)}})}static{this._meta=ne("meltem-schedule-card")}static{this.styles=[le,de,ce,ue,he,me,pe,re,se,Ge]}static{this.properties={_selectedDay:{state:!0},_showAll:{state:!0},_draft:{state:!0},_formAnchor:{state:!0},_saving:{state:!0},_deletingSlot:{state:!0},_refreshing:{state:!0},_clearing:{state:!0},_togglingMaster:{state:!0},_copyOpen:{state:!0},_copyTargets:{state:!0},_copyRunning:{state:!0},_copyDone:{state:!0},_copyTotal:{state:!0},_actionError:{state:!0},_nowTickMs:{state:!0}}}_isInsideActivePopout(e){let t=this._copyOpen?'.sc-popout-anchor[data-menu="copy"]':this._clearConfirm.isOpen?'.sc-popout-anchor[data-menu="clear"]':this._formAnchor==="toolbar"?'.sc-popout-anchor[data-menu="add"]':this._formAnchor==="day"?".sc-detail-head":`.sc-point-row[data-slot="${this._formAnchor}"]`,i=this.shadowRoot?.querySelector(t);if(i&&e.includes(i))return!0;let n=this.shadowRoot?.querySelector(".sc-form-panel");return!!(n&&e.includes(n))}updated(e){super.updated(e);let t=this._copyOpen||this._draft!==null||this._clearConfirm.isOpen;this._outsidePointer.sync(!this._isBusy()&&t,()=>{this._copyOpen?this._closeCopyPanel(!1):this._clearConfirm.isOpen?this._clearConfirm.close(!1):this._draft!==null&&this._closeForm(!1)},n=>this._isInsideActivePopout(n));let i=this._formAnchor==="day"||typeof this._formAnchor=="number";this._popoutPosition.sync(t,()=>[{panel:this.shadowRoot?.querySelector(".sc-copy-panel"),preferredPlacement:"below"},{panel:this.shadowRoot?.querySelector('.sc-popout-anchor[data-menu="clear"] > .mv-confirm-bar'),preferredPlacement:"below"},{panel:this.shadowRoot?.querySelector(".sc-form-panel"),preferredPlacement:i?"above":"below"}])}connectedCallback(){super.connectedCallback(),this._widget.data?.found&&(this._nowClock.ensure(this._tickNowClock,Ye,{pauseWhenHidden:!0,onVisible:this._tickNowClock}),this._tickNowClock())}disconnectedCallback(){this._opGen+=1,this._copyCancelled=!0,this._copyOpen=!1,this._draft=null,this._formAnchor="toolbar",this._clearConfirm.reset(),this._outsidePointer.stop(),this._popoutPosition.stop(),this._escape.stop(),this._nowClock.stop(),super.disconnectedCallback()}_normalizeConfig(e){return{type:Y(e.type),unit:J(e.unit),entity:J(e.entity),entry_id:Y(e.entry_id),show_header:N(e.show_header),show_unit_badge:N(e.show_unit_badge),show_profile_badge:N(e.show_profile_badge),sync_selected_unit:N(e.sync_selected_unit),language:Y(e.language)}}_isTargetConfigChanged(e,t){return e.unit!==t.unit||e.entity!==t.entity||e.entry_id!==t.entry_id||!t.sync_selected_unit&&this._unitSync.unitKey!==null}_configResetAction(e,t,i){return i?this._isTargetConfigChanged(e,t)?"clear":super._configResetAction(e,t,i):"none"}_onConfigChanged(e,t,i){i&&this._isTargetConfigChanged(e,t)&&(this._unitSync.clear(),this._resetUnitTransientState()),this._unitSync.sync({notifyIfEntryChanged:e.entry_id!==t.entry_id})}_wsParams(){let e={language:be(this._widget.hass,this._config.language)},t=this._unitSync.entryId??this._config.entry_id;return t&&(e.entry_id=t),this._config.sync_selected_unit===!0&&this._unitSync.unitKey?(e.unit=this._unitSync.unitKey,e):(this._config.unit&&(e.unit=this._config.unit),this._config.entity&&(e.entity_id=this._config.entity),e)}_watchKey(){let e=this._widget.data;return e?.found?ve(this._widget.hass?.states,[e.time_program_entity_id]):""}_onPayload(e){if(!e.found){this._payloadReceivedAtMs=0,this._nowClock.stop(),this._lastUnitKey!==null&&(this._resetUnitTransientState(),this._lastUnitKey=null);return}this._lastUnitKey!==null&&e.unit_key!==this._lastUnitKey&&this._resetUnitTransientState(),this._lastUnitKey=e.unit_key;let t=Date.now();if(this._payloadReceivedAtMs=t,this._nowTickMs=t,this._nowClock.ensure(this._tickNowClock,Ye,{pauseWhenHidden:!0,onVisible:this._tickNowClock}),this._dayInitialized||(this._selectedDay=$(e.today_day_of_week),this._dayInitialized=!0),e.can_manage||(this._draft=null,this._copyOpen=!1,this._clearConfirm.close(!1)),e.points.length===0&&(this._clearConfirm.reconcile(()=>!1),this._copyOpen&&!this._copyRunning&&(this._copyOpen=!1)),this._copyTargets.size>0){let i=new Set(e.copy_targets.filter(o=>o.available).map(o=>o.key)),n=new Set;for(let o of this._copyTargets)i.has(o)&&n.add(o);n.size!==this._copyTargets.size&&(this._copyTargets=n)}this._syncEscape()}_isBusy(){return this._saving||this._deletingSlot!==null||this._refreshing||this._clearing||this._copyRunning}_resetUnitTransientState(){this._opGen+=1,this._copyCancelled=!0,this._dayInitialized=!1,this._showAll=!1,this._draft=null,this._saving=!1,this._deletingSlot=null,this._refreshing=!1,this._clearing=!1,this._togglingMaster=!1,this._copyOpen=!1,this._copyTargets=new Set,this._copyRunning=!1,this._copyDone=0,this._copyTotal=0,this._actionError=null,this._payloadReceivedAtMs=0,this._nowClock.stop(),this._clearConfirm.close(!1),this._syncEscape()}_syncEscape(){let e=(this._draft!==null||this._copyOpen)&&!this._clearConfirm.isOpen;this._escape.sync(e,t=>{this._isBusy()||(t.preventDefault(),this._draft!==null?this._closeForm(!0):this._closeCopyPanel(!0))})}_selectDay(e,t=!1){this._selectedDay=e,this._showAll=!1,t&&O(this,`#${this._uid}-day-tab-${e}`)}_onDayTabKeydown(e,t){ye(e,I,t,i=>{this._selectDay(i,!0)},{orientation:"vertical",dirElement:this})}_openDraft(e,t){this._actionError=null,this._copyOpen=!1,this._clearConfirm.close(!1),this._formAnchor=t,this._draft=e,this._syncEscape(),O(this,`#${this._uid}-time`)}_openAddForm(e,t,i="toolbar"){if(this._draft!==null&&this._draft.editSlot===null&&this._formAnchor===i){this._closeForm(!1);return}this._openDraft(Ue(t,e.allowed_modes),i)}_openEditForm(e){if(this._draft!==null&&this._draft.editSlot===e.slot&&this._formAnchor===e.slot){this._closeForm(!1);return}this._openDraft(Oe(e),e.slot)}_closeForm(e){let t=this._formAnchor;if(this._draft=null,this._formAnchor="toolbar",this._syncEscape(),e){let i=typeof t=="number"?[`.sc-point-row[data-slot="${t}"] .sc-point-edit`,".sc-add-btn",`#${this._uid}-day-tab-${this._selectedDay}`]:t==="day"?[".sc-day-add-btn",".sc-add-btn",`#${this._uid}-day-tab-${this._selectedDay}`]:[".sc-add-btn",`#${this._uid}-day-tab-${this._selectedDay}`];O(this,i)}}_patchDraft(e){this._draft&&(this._draft=e(this._draft))}_toggleDraftDay(e){this._patchDraft(t=>{if(t.editSlot!==null)return{...t,days:[e]};let i=new Set(t.days);return i.has(e)?i.delete(e):i.add(e),{...t,days:Array.from(i).sort((n,o)=>n-o)}})}_setDraftDays(e){this._patchDraft(t=>({...t,days:[...e]}))}_onTimeInput(e){let t=e.target.value;this._patchDraft(i=>({...i,timeText:t}))}_onModeChange(e){let t=e.target.value;this._patchDraft(i=>({...i,mode:t}))}_attachEntryId(e,t){return t&&(e.entry_id=t),e}_isEffectiveAvailable(e){return e.available&&e.gateway_connected!==!1}_requireAdminContext(){let e=this._widget.hass,t=this._widget.data;return!e||!t?.found||!t.unit_key||!t.can_manage||!this._isEffectiveAvailable(t)||this._isBusy()?null:{hass:e,payload:t,unitKey:t.unit_key}}_updateSliderField(e,t){let i=t.detail?.value;typeof i=="number"&&Number.isFinite(i)&&this._patchDraft(n=>({...n,[e]:i}))}async _runCardAction(e,t,i){let n=this._lang(),o=this._opGen;e(!0),this._actionError=null;try{if(await t(),o!==this._opGen||!this.isConnected)return;i?.(n),this._widget.isSubscribed||this._widget.refresh()}catch(s){o===this._opGen&&this.isConnected&&(this._actionError=X(s,void 0,n))}finally{o===this._opGen&&e(!1)}}async _onToggleMaster(e){let t=this._widget.hass,i=e.time_program_entity_id;if(!t||!i||!this._isEffectiveAvailable(e)||this._togglingMaster)return;let n=e.time_program_active!==!0;await this._runCardAction(o=>{this._togglingMaster=o},()=>we(t,"switch",n?"turn_on":"turn_off",{entity_id:i}))}async _onSubmitForm(e){e.preventDefault();let t=this._requireAdminContext(),i=this._draft;if(!t||!i)return;let n=this._lang();if(V(i,t.payload,n))return;let o=Ne(i,t.unitKey,t.payload.entry_id,n);o&&await this._runCardAction(s=>{this._saving=s},async()=>{await t.hass.callWS(o)},s=>{this._draft=null,this._syncEscape(),E(_(d,s,"toast_saved"),{host:this,kind:"success",lang:s})})}async _onDeletePoint(e){let t=this._requireAdminContext();if(!t)return;let i=this._lang(),n=Le(e,t.unitKey,t.payload.entry_id,i);await this._runCardAction(o=>{this._deletingSlot=o?e.slot:null},async()=>{await t.hass.callWS(n)},o=>{this._draft?.editSlot===e.slot&&(this._draft=null,this._syncEscape()),E(_(d,o,"toast_deleted"),{host:this,kind:"success",lang:o})})}async _onRefreshSchedule(){let e=this._requireAdminContext();if(!e)return;let t=this._lang(),i=this._attachEntryId({type:T.refreshSchedule,unit:e.unitKey,language:t},e.payload.entry_id);await this._runCardAction(n=>{this._refreshing=n},async()=>{await e.hass.callWS(i)},n=>{E(_(d,n,"toast_refreshed"),{host:this,kind:"info",lang:n})})}_openClearConfirm(){this._draft=null,this._copyOpen=!1,this._clearConfirm.open("clear",{open:".sc-clear-cancel-btn",returnPrimary:".sc-clear-btn",returnFallback:".sc-add-btn"}),this._syncEscape()}async _onConfirmClear(){let e=this._requireAdminContext();if(!e)return;let t=this._lang(),i=this._attachEntryId({type:T.clearSchedule,unit:e.unitKey,language:t},e.payload.entry_id);await this._runCardAction(n=>{this._clearing=n},async()=>{await e.hass.callWS(i)},n=>{this._clearConfirm.close(!1),this._draft=null,this._showAll=!1,this._syncEscape(),E(_(d,n,"toast_cleared"),{host:this,kind:"success",lang:n})})}_toggleCopyPanel(e){if(this._copyOpen){this._closeCopyPanel(!1);return}this._actionError=null,this._draft=null,this._clearConfirm.close(!1),this._copyTargets=new Set(e.copy_targets.filter(t=>t.available).map(t=>t.key)),this._copyOpen=!0,this._syncEscape()}_closeCopyPanel(e){this._copyOpen=!1,this._syncEscape(),e&&O(this,[".sc-copy-btn",".sc-add-btn"])}_toggleCopyTarget(e){let t=new Set(this._copyTargets);t.has(e)?t.delete(e):t.add(e),this._copyTargets=t}_cancelCopy(){this._copyCancelled=!0}async _onRunCopy(){let e=this._requireAdminContext();if(!e)return;let t=e.payload.copy_targets.filter(l=>l.available&&this._copyTargets.has(l.key));if(t.length===0)return;let i=this._lang(),n=this._opGen;this._copyRunning=!0,this._copyCancelled=!1,this._copyDone=0,this._copyTotal=t.length,this._actionError=null;let o=0,s=[];try{for(let l of t){if(this._copyCancelled||n!==this._opGen||!this.isConnected)break;try{if(await e.hass.callWS(this._attachEntryId({type:T.copySchedule,source_unit:e.unitKey,target_units:[l.key],language:i},e.payload.entry_id)),n!==this._opGen||!this.isConnected)return;o+=1,s.push(l.name),this._copyDone=o}catch(c){if(n===this._opGen&&this.isConnected){let p=X(c,void 0,i);this._actionError=s.length>0?_(w,i,"error_partial_write",{unit:l.name,reason:p,updated_units:s.join(", ")}):p}return}}if(n!==this._opGen||!this.isConnected)return;this._copyCancelled&&o<t.length?E(_(d,i,"toast_copy_cancelled",{done:o,total:t.length}),{host:this,kind:"warning",lang:i}):(this._copyOpen=!1,this._syncEscape(),E(_(d,i,o===1?"toast_copied_one":"toast_copied",{count:o}),{host:this,kind:"success",lang:i}))}finally{n===this._opGen&&(this._copyRunning=!1,this._copyCancelled=!1)}}_renderMasterControls(e,t,i){let n=y(d,t),o=y(w,t),s=e.time_program_active===!0,l=e.gateway_connected===!1,c=this._isEffectiveAvailable(e),p=!e.available&&e.initializing===!0&&!l,u=c&&!!e.time_program_entity_id&&!this._togglingMaster,f=ge(e.time_program_write_status,null,o),v=i&&!c?l?m`
              <span class="mv-chip is-compact is-muted" title=${n.gateway_offline}>
                <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
                <span>${o.gateway_offline}</span>
              </span>
            `:p?m`
                <span class="mv-chip is-compact is-muted" title=${o.initializing_detail}>
                  <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                  <span>${o.initializing}</span>
                </span>
              `:m`
                <span class="mv-chip is-compact is-warn" title=${n.unit_offline}>
                  <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
                  <span>${o.unavailable}</span>
                </span>
              `:h;return m`
      <div class="sc-header-trailing">
        ${v}
        ${f?L(this,{icon:f.icon,label:f.label,tone:f.tone,compact:!0}):h}
        <span class="sc-master-label" aria-hidden="true">
          ${s?n.status_active:n.status_inactive}
        </span>
        <button
          type="button"
          role="switch"
          class="mv-switch"
          aria-checked=${s?"true":"false"}
          aria-label=${n.toggle_aria}
          aria-busy=${this._togglingMaster?"true":h}
          ?disabled=${!u}
          @click=${()=>{this._onToggleMaster(e)}}
        >
          <span class="mv-switch-thumb" aria-hidden="true"></span>
        </button>
      </div>
    `}_renderHeader(e,t){if(this._config.show_header===!1)return h;let i=y(d,t),n=e.time_program_active===!0,o=e.gateway_connected===!1,s=this._isEffectiveAvailable(e),l=!e.available&&e.initializing===!0&&!o,c=[];return this._config.show_unit_badge!==!1&&e.name&&c.push(L(this,{label:e.name,compact:!0,muted:!0})),this._config.show_profile_badge===!0&&e.profile_label&&c.push(L(this,{label:e.profile_label,compact:!0,muted:!0})),Te({icon:"mdi:calendar-clock",badgeTone:s?n?"ok":"off":o||l?"off":"warn",title:i.title,titleSuffix:c.length>0?m`${c}`:h,trailing:this._renderMasterControls(e,t,!0)})}_renderScheduleFormFragment(e,t){return Be({uid:this._uid,payload:e,lang:t,draft:this._draft,saving:this._saving,effectiveAvailable:this._isEffectiveAvailable(e),onSubmit:i=>{this._onSubmitForm(i)},onClose:()=>this._closeForm(!0),onSetDraftDays:i=>this._setDraftDays(i),onToggleDraftDay:i=>this._toggleDraftDay(i),onTimeInput:i=>this._onTimeInput(i),onModeChange:i=>this._onModeChange(i),onSliderChange:(i,n)=>this._updateSliderField(i,n)})}_renderAdminActions(e,t,i){let n=y(d,i),o=y(w,i);if(!e.can_manage)return this._config.show_header===!1?m`
          <div class="sc-actions">
            <p class="sc-readonly-note">${n.readonly_admin_hint}</p>
            <div class="sc-actions-trailing">${this._renderMasterControls(e,i,!1)}</div>
          </div>
        `:m`<p class="sc-readonly-note">${n.readonly_admin_hint}</p>`;let s=this._isBusy(),l=this._isEffectiveAvailable(e),c=l&&t<e.max_slots&&!s,p=l&&t>0&&e.copy_targets.length>0&&!s,u=l&&!s,f=l&&t>0&&!s,v=this._config.show_header===!1;return m`
      <div class="sc-actions ${v?"has-trailing-toggle":""}">
        <div class="sc-popout-anchor" data-menu="add">
          <button
            type="button"
            class="mv-btn-primary sc-add-btn"
            aria-expanded=${this._draft!==null&&this._formAnchor==="toolbar"?"true":"false"}
            aria-controls=${this._draft!==null&&this._formAnchor==="toolbar"?`${this._uid}-form-panel`:h}
            ?disabled=${!c}
            @click=${()=>this._openAddForm(e,[this._selectedDay],"toolbar")}
          >
            <ha-icon icon="mdi:plus" aria-hidden="true"></ha-icon>
            <span>${n.btn_add}</span>
          </button>
          ${this._draft!==null&&this._formAnchor==="toolbar"?this._renderScheduleFormFragment(e,i):h}
        </div>
        <div class="sc-popout-anchor" data-menu="copy">
          <button
            type="button"
            class="mv-btn-secondary sc-copy-btn ${this._copyOpen?"is-active":""}"
            aria-expanded=${this._copyOpen?"true":"false"}
            aria-controls=${this._copyOpen?`${this._uid}-copy-panel`:h}
            ?disabled=${!p}
            @click=${()=>this._toggleCopyPanel(e)}
          >
            <ha-icon icon="mdi:content-copy" aria-hidden="true"></ha-icon>
            <span>${n.btn_copy}</span>
          </button>
          ${Ke({uid:this._uid,payload:e,lang:i,copyOpen:this._copyOpen,copyTargets:this._copyTargets,copyRunning:this._copyRunning,copyDone:this._copyDone,copyTotal:this._copyTotal,effectiveAvailable:l,onClose:()=>this._closeCopyPanel(!0),onToggleTarget:k=>this._toggleCopyTarget(k),onCancelCopy:()=>this._cancelCopy(),onRunCopy:()=>{this._onRunCopy()}})}
        </div>
        <button
          type="button"
          class="mv-btn-secondary"
          aria-busy=${this._refreshing?"true":h}
          ?disabled=${!u}
          @click=${()=>{this._onRefreshSchedule()}}
        >
          <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
          <span>${this._refreshing?o.syncing:n.btn_refresh}</span>
        </button>
        ${t>0?m`
                <div class="sc-popout-anchor" data-menu="clear">
                  <button
                    type="button"
                    class="mv-btn-secondary is-danger sc-clear-btn"
                    aria-expanded=${this._clearConfirm.is("clear")?"true":"false"}
                    aria-controls=${this._clearConfirm.is("clear")?`${this._uid}-clear-confirm`:h}
                    ?disabled=${!f}
                    @click=${()=>this._clearConfirm.is("clear")?this._clearConfirm.close(!1):this._openClearConfirm()}
                  >
                    <ha-icon icon="mdi:trash-can-outline" aria-hidden="true"></ha-icon>
                    <span>${n.btn_clear_all}</span>
                  </button>
                  ${this._renderClearConfirmBar(e,t,i)}
                </div>
              `:h}
        ${this._config.show_header===!1?m`<div class="sc-actions-trailing">${this._renderMasterControls(e,i,!1)}</div>`:h}
      </div>
    `}_renderClearConfirmBar(e,t,i){if(!this._clearConfirm.is("clear"))return h;let n=y(d,i),o=y(w,i),s=_(d,i,"clear_confirm_prompt",{count:t,unit:e.name});return m`
      <div
        id="${this._uid}-clear-confirm"
        class="mv-confirm-bar is-danger"
        role="region"
        aria-label=${n.btn_clear_all}
        @keydown=${this._clearConfirm.handleKeydown}
      >
        <span>${s}</span>
        <div class="mv-confirm-actions">
          <button
            type="button"
            class="mv-btn-secondary sc-clear-cancel-btn"
            ?disabled=${this._clearing}
            @click=${this._clearConfirm.cancel}
          >
            <span>${o.cancel}</span>
          </button>
          <button
            type="button"
            class="mv-btn-primary"
            aria-busy=${this._clearing?"true":h}
            ?disabled=${this._clearing||!this._isEffectiveAvailable(e)}
            @click=${()=>{this._onConfirmClear()}}
          >
            <span>${n.clear_confirm_btn}</span>
          </button>
        </div>
      </div>
    `}_renderTimeline(e,t,i,n){let o=y(d,n),s=e.allowed_modes.some(u=>u==="humidity_control"||u==="co2_control"||u==="automatic"),l=e.time_program_active===!1,c=this._payloadReceivedAtMs>0?Math.max(0,Math.floor((this._nowTickMs-this._payloadReceivedAtMs)/6e4)):0,p=Fe(e.today_minute_of_day,c);return m`
      <div class="sc-timeline-section ${l?"is-inactive":""}">
        ${l&&t.length>0?m`
                <div class="sc-inactive-hint">
                  <ha-icon icon="mdi:pause-circle-outline" aria-hidden="true"></ha-icon>
                  <span>${o.schedule_inactive_hint}</span>
                </div>
              `:h}
        <div class="sc-axis-row" aria-hidden="true">
          <span class="sc-axis-spacer"></span>
          <div class="sc-axis-ticks" dir="ltr">
            <span>00</span>
            <span>06</span>
            <span>12</span>
            <span>18</span>
            <span>24</span>
          </div>
          <span class="sc-axis-spacer"></span>
        </div>

        <div
          class="sc-day-list"
          role="tablist"
          aria-orientation="vertical"
          aria-label=${o.timeline_aria}
        >
          ${I.map(u=>{let f=this._selectedDay===u,v=u===i,k=K(t,u),g=ae(t,u),C=F(u,n),b=ze(u,t,e.preset_airflows,n);return m`
              <button
                type="button"
                id="${this._uid}-day-tab-${u}"
                role="tab"
                class="sc-day-row"
                data-day=${u}
                aria-selected=${f?"true":"false"}
                aria-controls="${this._uid}-day-panel"
                tabindex=${f?"0":"-1"}
                @click=${()=>this._selectDay(u)}
                @keydown=${x=>this._onDayTabKeydown(x,u)}
              >
                <span class="sc-day-name-cell">
                  <span>${C}</span>
                  ${v?m`
                          <span class="sc-today-dot" aria-hidden="true"></span>
                          <span class="mv-sr-only">(${o.today_badge})</span>
                        `:h}
                </span>

                <span class="sc-track" dir="ltr" aria-hidden="true">
                  ${v&&p!==null?m`<span class="sc-now-line" style=${`left:${p.toFixed(2)}%`} aria-hidden="true"></span>`:h}
                  ${g.map(x=>{let B=x.widthPct>=14?Ie(x.mode,x.supplyAirflow,x.extractAirflow,e.preset_airflows,n):"";return m`
                      <span
                        class="sc-seg sc-seg-${x.tone} ${x.isCarryOver?"is-carryover":""}"
                        style=${`width:${x.widthPct.toFixed(2)}%`}
                      >
                        ${B}
                      </span>
                    `})}
                </span>

                <span class="sc-day-count-cell">
                  <span>${k.length}</span>
                  <ha-icon
                    class="sc-day-chevron"
                    icon="mdi:chevron-right"
                    aria-hidden="true"
                  ></ha-icon>
                </span>

                <span class="mv-sr-only">, ${b}</span>
              </button>
            `})}
        </div>

        <div class="sc-legend" aria-hidden="true">
          ${ct.filter(([u])=>u!=="sensor"||s).map(([u,f])=>m`
              <span class="sc-legend-item">
                <span class="sc-legend-swatch sc-seg-${u}"></span>
                <span>${_(d,n,f)}</span>
              </span>
            `)}
          ${t.length>0?m`
                  <span class="sc-legend-item">
                    <span class="sc-legend-swatch sc-seg-medium is-carryover"></span>
                    <span>${o.legend_carry_over}</span>
                  </span>
                `:h}
        </div>
      </div>
    `}_renderDetailPane(e,t,i,n){let o=y(d,n),s=this._selectedDay,l=R(s,n),c=F(s,n),p=K(t,s),u=this._showAll?t:p,f=p.length>0&&p[0].hour===0&&p[0].minute===0,v=!this._showAll&&!f?ie(t,s):null,k=this._isBusy(),g=this._isEffectiveAvailable(e),C=e.can_manage&&g&&p.length<e.max_per_day&&t.length<e.max_slots&&!k;return m`
      <div
        id="${this._uid}-day-panel"
        class="sc-detail-pane"
        role="tabpanel"
        aria-labelledby="${this._uid}-day-tab-${s}"
      >
        <div class="sc-detail-head">
          <div class="sc-detail-title-group">
            <h3 class="sc-detail-heading">
              ${this._showAll?`${o.title} (${t.length})`:l}
            </h3>
            ${!this._showAll&&s===i?L(this,{label:o.today_badge,tone:"info",compact:!0}):h}
            ${this._showAll?h:m`
                    <span class="sc-detail-count">
                      ${_(d,n,"day_points_count",{count:p.length,max:e.max_per_day})}
                    </span>
                  `}
          </div>

          <div class="sc-detail-actions">
            ${e.can_manage&&!this._showAll?m`
                    <button
                      type="button"
                      class="mv-chip sc-day-add-btn ${this._draft!==null&&this._formAnchor==="day"?"is-active":""}"
                      aria-expanded=${this._draft!==null&&this._formAnchor==="day"?"true":"false"}
                      aria-controls=${this._draft!==null&&this._formAnchor==="day"?`${this._uid}-form-panel`:h}
                      ?disabled=${!C}
                      @click=${()=>this._openAddForm(e,[s],"day")}
                    >
                      <ha-icon icon="mdi:plus" aria-hidden="true"></ha-icon>
                      <span>${_(d,n,"btn_add_for_day",{day:c})}</span>
                    </button>
                  `:h}
            ${t.length>0?m`
                    <button
                      type="button"
                      class="mv-chip ${this._showAll?"is-active":""}"
                      aria-pressed=${this._showAll?"true":"false"}
                      @click=${()=>{this._showAll=!this._showAll}}
                    >
                      <span>
                        ${this._showAll?o.btn_show_day:_(d,n,"btn_show_all",{count:t.length})}
                      </span>
                    </button>
                  `:h}
          </div>
          ${this._draft!==null&&this._formAnchor==="day"?this._renderScheduleFormFragment(e,n):h}
        </div>
        ${this._draft!==null&&typeof this._formAnchor=="number"&&!u.some(b=>b.slot===this._formAnchor)?this._renderScheduleFormFragment(e,n):h}

        ${v?m`
                <div class="sc-carryover-note">
                  <ha-icon icon="mdi:clock-outline" aria-hidden="true"></ha-icon>
                  <span>
                    ${_(d,n,"carry_over_label",{day:R(v.day_of_week,n),time:z(v.hour,v.minute),mode:U(v.mode,v.supply_airflow,v.extract_airflow,e.preset_airflows,n)})}
                  </span>
                </div>
              `:h}

        ${t.length===0?ee(o.schedule_empty,"mdi:calendar-blank-outline"):u.length===0?ee(_(d,n,"day_empty",{day:l}),"mdi:calendar-blank-outline"):m`
                  <div class="mv-divider-list">
                    ${u.map(b=>{let x=te(b.mode),B=z(b.hour,b.minute),j=this._showAll?`${F(b.day_of_week,n)} ${B}`:B,Ve=U(b.mode,b.supply_airflow,b.extract_airflow,e.preset_airflows,n),je=this._deletingSlot===b.slot,G=this._draft!==null&&this._formAnchor===b.slot;return m`
                        <div class="mv-divider-item sc-point-row" data-slot=${b.slot}>
                          <div class="sc-point-info">
                            <span
                              class="sc-point-swatch sc-seg-${x}"
                              aria-hidden="true"
                            ></span>
                            <span class="sc-point-time">${j}</span>
                            <span class="sc-point-mode">${Ve}</span>
                          </div>
                          ${e.can_manage?m`
                                  <div class="sc-point-actions">
                                    <button
                                      type="button"
                                      class="mv-chip sc-point-edit ${G?"is-active":""}"
                                      aria-expanded=${G?"true":"false"}
                                      aria-controls=${G?`${this._uid}-form-panel`:h}
                                      aria-label=${_(d,n,"edit_point_aria",{time:j})}
                                      ?disabled=${!g||k}
                                      @click=${()=>this._openEditForm(b)}
                                    >
                                      <ha-icon icon="mdi:pencil-outline" aria-hidden="true"></ha-icon>
                                    </button>
                                    <button
                                      type="button"
                                      class="mv-chip sc-point-del"
                                      aria-label=${_(d,n,"delete_point_aria",{time:j})}
                                      aria-busy=${je?"true":h}
                                      ?disabled=${!g||k}
                                      @click=${()=>{this._onDeletePoint(b)}}
                                    >
                                      <ha-icon icon="mdi:trash-can-outline" aria-hidden="true"></ha-icon>
                                    </button>
                                  </div>
                                `:h}
                          ${G?this._renderScheduleFormFragment(e,n):h}
                        </div>
                      `})}
                  </div>
                `}
      </div>
    `}render(){let e=this._lang(),t=y(w,e),i=this._widget.data,n=!!i,o=Ae({loading:!this._widget.hass||this._widget.loading,hasData:n,error:this._widget.error,lang:e,skeletonHeights:[36,28,196,84],onRetry:()=>{this._widget.refresh()},emptyMessage:i&&!i.found?t.unit_not_found:null,emptyIcon:"mdi:calendar-clock"});if(o)return o;let s=i,l=y(d,e),c=We(s.points),p=$(s.today_day_of_week),u=s.synced_at===null&&c.length===0?l.subtitle_unsynced:_(d,e,"subtitle_count",{count:c.length,max:s.max_slots}),f=this._config.show_header===!1;return m`
      <ha-card>
        ${this._renderHeader(s,e)}
        <div class="mv-stack">
          ${f?h:m`<p class="sc-subtitle">${u}</p>`}

          ${Ce(this._widget.error,t.retry,()=>{this._widget.refresh()})}

          ${q({role:"alert",politeness:"assertive",content:this._actionError?ke(this._actionError,t.close,()=>{this._actionError=null},null):h})}

          ${!this._isEffectiveAvailable(s)&&f?!s.available&&s.initializing===!0&&s.gateway_connected!==!1?D({severity:"info",icon:"mdi:progress-clock",title:t.initializing,detail:t.initializing_detail}):D({severity:"warning",title:s.gateway_connected===!1?l.gateway_offline:l.unit_offline}):h}

          ${this._renderAdminActions(s,c.length,e)}
          ${this._renderTimeline(s,c,p,e)}
          ${this._renderDetailPane(s,c,p,e)}
          ${f?m`<p class="sc-subtitle sc-subtitle-footer">${u}</p>`:h}
        </div>
      </ha-card>
    `}};export{qe as MeltemScheduleCard};
