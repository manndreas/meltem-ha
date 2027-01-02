// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as Ie}from"./chunk-GG5DMEF7.js";import{a as De,c as Pe,e as Me,f as Re,g as We}from"./chunk-JPVU5XK2.js";import"./chunk-H4JNQIMF.js";import"./chunk-77XGJMW3.js";import{a as Te}from"./chunk-KEK3GS4B.js";import{b as pe,c as _e,e as we,f as xe,j as G,k as L,l as ke}from"./chunk-FXKLJPTE.js";import{A as ue,Aa as D,B as he,Ba as H,C as me,H as k,K as R,L as fe,Q as V,S as ye,V as ge,_ as ve,aa as _,b as ae,ba as g,c as m,f as h,ha as O,ia as be,oa as Se,p as q,ra as Y,t as oe,u as re,ua as $e,va as Ce,w as se,wa as Z,x as le,y as ce,ya as Ae,z as de,za as Ee}from"./chunk-W6QFGIZO.js";import{d as ie}from"./chunk-Y2RHQXOF.js";import{C as ne,F as T,e as S,s as E}from"./chunk-25MXKWEI.js";var d={en:{title:"Weekly schedule",subtitle_count:"{count} of {max} switchpoints \xB7 Runs autonomously on the unit",subtitle_unsynced:"Waiting for schedule sync from unit\u2026",toggle_aria:"Enable weekly schedule",status_active:"Active",status_inactive:"Inactive",schedule_inactive_hint:"Weekly schedule is turned off \u2014 configured switchpoints are currently paused.",legend_carry_over:"Carried over",today_badge:"Today",btn_add:"Switchpoint",btn_add_for_day:"Add for {day}",btn_copy:"Copy",btn_refresh:"Refresh",btn_clear_all:"Clear all",btn_show_all:"Show all {count}",btn_show_day:"Selected day only",timeline_aria:"Weekly schedule by day",day_tab_summary:"{day}: {count} switchpoints",day_tab_summary_one:"{day}: 1 switchpoint",day_tab_summary_empty:"{day}: no switchpoints",day_points_count:"{count}/{max}",carry_over_label:"Active from {day} {time}: {mode}",day_empty:"No switchpoints scheduled for {day}.",schedule_empty:"No switchpoints configured yet. Add your first switchpoint to automate ventilation directly on the unit.",form_add_title:"Add switchpoint",form_edit_title:"Edit switchpoint",form_days_label:"Weekdays",days_preset_weekdays:"Mon\u2013Fri",days_preset_weekend:"Sat\u2013Sun",days_preset_every_day:"Every day",form_time_label:"Time",form_mode_label:"Operating mode",form_airflow_label:"Airflow",form_supply_airflow_label:"Supply airflow",form_extract_airflow_label:"Extract airflow",form_save_btn:"Save switchpoint",form_saving:"Saving\u2026",edit_point_aria:"Edit switchpoint at {time}",delete_point_aria:"Delete switchpoint at {time}",validation_select_day:"Select at least one weekday.",validation_invalid_time:"Enter a valid 24-hour time (HH:MM).",validation_day_limit:"{day} already has the maximum of {max} switchpoints.",validation_total_limit:"Schedule cannot exceed {max} switchpoints in total.",validation_duplicate_time:"A switchpoint already exists on {day} at {time}.",validation_unbalanced_zero:"Set at least supply or extract airflow above 0 m\xB3/h, or choose Off.",clear_confirm_prompt:"Remove all {count} switchpoints from {unit}?",clear_confirm_prompt_one:"Remove the switchpoint from {unit}?",clear_confirm_btn:"Clear schedule",delete_confirm_prompt:"Delete switchpoint on {day} at {time}?",delete_confirm_btn:"Delete",manual_override_notice:"Manual override active \u2014 the weekly schedule is paused until the next switchpoint.",clock_warning_no_ntp:"Gateway clock has no NTP sync \u2014 switchpoints may trigger at the wrong time.",clock_warning_tz_mismatch:"Gateway timezone does not match Home Assistant \u2014 sync gateway timezone in Settings.",clock_warning_clock_drift:"Gateway clock has drifted from Home Assistant \u2014 sync gateway timezone in Settings.",conflict_recovery_notice:"The schedule changed on the unit while you were editing. Refresh to load the latest switchpoints.",conflict_resync_btn:"Refresh & reload",copy_panel_title:"Copy schedule to other rooms",copy_profile_warning:"Unsupported modes on {unit} will be skipped: {modes}",copy_apply_btn:"Copy to {count} rooms",copy_apply_btn_one:"Copy to 1 room",copy_progress:"Copying schedule {done} of {total}\u2026",toast_saved:"Switchpoint saved",toast_deleted:"Switchpoint deleted",toast_cleared:"Weekly schedule cleared",toast_refreshed:"Weekly schedule refreshed",toast_copied:"Schedule copied to {count} rooms",toast_copied_one:"Schedule copied to 1 room",toast_copy_cancelled:"Copy cancelled after {done} of {total} rooms",mode_off:"Off",mode_low:"Low",mode_medium:"Medium",mode_high:"High",mode_manual:"Manual",mode_unbalanced:"Unbalanced",mode_humidity_control:"Humidity control",mode_co2_control:"CO\u2082 control",mode_automatic:"Auto",gateway_offline:"Meltem gateway is disconnected \u2014 schedule changes require a connection.",unit_offline:"Unit is currently unreachable \u2014 schedule edits are unavailable until connection returns.",readonly_admin_hint:"Administrator privileges are required to edit switchpoints. You can still turn the weekly schedule on or off."},de:{title:"Wochenzeitprogramm",subtitle_count:"{count} von {max} Schaltpunkten \xB7 L\xE4uft autark auf dem Ger\xE4t",subtitle_unsynced:"Warten auf Synchronisierung des Zeitprogramms\u2026",toggle_aria:"Wochenzeitprogramm aktivieren",status_active:"Aktiv",status_inactive:"Inaktiv",schedule_inactive_hint:"Das Wochenzeitprogramm ist ausgeschaltet \u2013 eingerichtete Schaltpunkte pausieren derzeit.",legend_carry_over:"\xDCbernommen",today_badge:"Heute",btn_add:"Schaltpunkt",btn_add_for_day:"F\xFCr {day} hinzuf\xFCgen",btn_copy:"Kopieren",btn_refresh:"Aktualisieren",btn_clear_all:"Alle l\xF6schen",btn_show_all:"Alle {count} anzeigen",btn_show_day:"Nur gew\xE4hlten Tag",timeline_aria:"Wochenzeitprogramm nach Wochentag",day_tab_summary:"{day}: {count} Schaltpunkte",day_tab_summary_one:"{day}: 1 Schaltpunkt",day_tab_summary_empty:"{day}: keine Schaltpunkte",day_points_count:"{count}/{max}",carry_over_label:"\xDCbernommen ab {day} {time}: {mode}",day_empty:"Keine Schaltpunkte f\xFCr {day} eingerichtet.",schedule_empty:"Noch keine Schaltpunkte eingerichtet. Ersten Schaltpunkt hinzuf\xFCgen, um die L\xFCftung direkt am Ger\xE4t zu automatisieren.",form_add_title:"Schaltpunkt hinzuf\xFCgen",form_edit_title:"Schaltpunkt bearbeiten",form_days_label:"Wochentage",days_preset_weekdays:"Mo\u2013Fr",days_preset_weekend:"Sa\u2013So",days_preset_every_day:"T\xE4glich",form_time_label:"Uhrzeit",form_mode_label:"Betriebsart",form_airflow_label:"Luftstrom",form_supply_airflow_label:"Zuluftstrom",form_extract_airflow_label:"Abluftstrom",form_save_btn:"Schaltpunkt speichern",form_saving:"Wird gespeichert\u2026",edit_point_aria:"Schaltpunkt um {time} bearbeiten",delete_point_aria:"Schaltpunkt um {time} l\xF6schen",validation_select_day:"Mindestens einen Wochentag ausw\xE4hlen.",validation_invalid_time:"G\xFCltige 24-Stunden-Uhrzeit (HH:MM) eingeben.",validation_day_limit:"{day} hat bereits das Maximum von {max} Schaltpunkten erreicht.",validation_total_limit:"Das Zeitprogramm darf insgesamt maximal {max} Schaltpunkte enthalten.",validation_duplicate_time:"Am {day} um {time} existiert bereits ein Schaltpunkt.",validation_unbalanced_zero:"Mindestens Zu- oder Abluft \xFCber 0\xA0m\xB3/h einstellen oder \u201EAus\u201C w\xE4hlen.",clear_confirm_prompt:"Alle {count} Schaltpunkte auf {unit} l\xF6schen?",clear_confirm_prompt_one:"Den Schaltpunkt auf {unit} l\xF6schen?",clear_confirm_btn:"Alle l\xF6schen",delete_confirm_prompt:"Schaltpunkt am {day} um {time} l\xF6schen?",delete_confirm_btn:"L\xF6schen",manual_override_notice:"Manuelle \xDCbersteuerung aktiv \u2013 das Wochenzeitprogramm pausiert bis zum n\xE4chsten Schaltpunkt.",clock_warning_no_ntp:"Gateway-Uhr ohne NTP-Sync \u2013 Schaltpunkte schalten m\xF6glicherweise zeitversetzt.",clock_warning_tz_mismatch:"Gateway-Zeitzone weicht von Home Assistant ab \u2013 Zeitzone in den Einstellungen synchronisieren.",clock_warning_clock_drift:"Gateway-Uhr weicht von Home Assistant ab \u2013 Zeitzone in den Einstellungen synchronisieren.",conflict_recovery_notice:"Das Zeitprogramm wurde zwischenzeitlich auf dem Ger\xE4t ge\xE4ndert. Aktualisieren, um die neuesten Schaltpunkte zu laden.",conflict_resync_btn:"Neu laden",copy_panel_title:"Zeitprogramm auf andere R\xE4ume kopieren",copy_profile_warning:"Nicht unterst\xFCtzte Modi auf {unit} werden \xFCbersprungen: {modes}",copy_apply_btn:"Auf {count} R\xE4ume kopieren",copy_apply_btn_one:"Auf 1 Raum kopieren",copy_progress:"Zeitprogramm {done} von {total} wird kopiert\u2026",toast_saved:"Schaltpunkt gespeichert",toast_deleted:"Schaltpunkt gel\xF6scht",toast_cleared:"Wochenzeitprogramm geleert",toast_refreshed:"Wochenzeitprogramm aktualisiert",toast_copied:"Zeitprogramm auf {count} R\xE4ume kopiert",toast_copied_one:"Zeitprogramm auf 1 Raum kopiert",toast_copy_cancelled:"Kopieren nach {done} von {total} R\xE4umen abgebrochen",mode_off:"Aus",mode_low:"Niedrig",mode_medium:"Mittel",mode_high:"Hoch",mode_manual:"Manuell",mode_unbalanced:"Unbalanciert",mode_humidity_control:"Feuchteregelung",mode_co2_control:"CO\u2082-Regelung",mode_automatic:"Auto",gateway_offline:"Meltem-Gateway ist getrennt \u2013 \xC4nderungen am Zeitprogramm erfordern eine Verbindung.",unit_offline:"Ger\xE4t ist derzeit nicht erreichbar \u2013 \xC4nderungen am Zeitprogramm sind erst nach Wiederverbindung m\xF6glich.",readonly_admin_hint:"Zum Bearbeiten von Schaltpunkten sind Administratorrechte erforderlich. Das Wochenzeitprogramm kann weiterhin ein- und ausgeschaltet werden."}};var M=[0,1,2,3,4,5,6],lt=["day_mon","day_tue","day_wed","day_thu","day_fri","day_sat","day_sun"],ct=["day_mon_full","day_tue_full","day_wed_full","day_thu_full","day_fri_full","day_sat_full","day_sun_full"],dt=42,ut=6,z=100,I=10,K=10,C=1440,ht={off:"mode_off",low:"mode_low",medium:"mode_medium",high:"mode_high",manual:"mode_manual",unbalanced:"mode_unbalanced",humidity_control:"mode_humidity_control",co2_control:"mode_co2_control",automatic:"mode_automatic"},mt={off:"off",low:"low",medium:"medium",high:"high",manual:"manual",unbalanced:"unbalanced",humidity_control:"sensor",co2_control:"sensor",automatic:"sensor"},pt=/^(\d{1,2}):(\d{2})$/;function A(i){return typeof i!="number"||!Number.isInteger(i)||i<0||i>6?0:i}function F(i,o){let e=lt[A(i)];return _(k,o,e)}function P(i,o){let e=ct[A(i)];return _(k,o,e)}function Fe(i){return S(ht,i)??null}function Q(i){return S(mt,i)??"off"}function U(i,o){let e=Math.min(23,Math.max(0,Math.trunc(i)||0)),t=Math.min(59,Math.max(0,Math.trunc(o)||0));return`${String(e).padStart(2,"0")}:${String(t).padStart(2,"0")}`}function Ue(i){if(typeof i!="string")return null;let o=pt.exec(i.trim());if(!o)return null;let e=Number.parseInt(o[1],10),t=Number.parseInt(o[2],10);return e>23||t>59?null:{hour:e,minute:t}}function W(i,o=0,e=z){if(!Number.isFinite(i))return o;let t=Math.round(i/I)*I;return Math.min(e,Math.max(o,t))}function N(i,o,e,t,n){let a=Fe(i),r=a?_(d,n,a):String(i??"");if(i==="low"&&typeof t?.low=="number"&&Number.isFinite(t.low))return`${r} (${E(t.low)})`;if(i==="medium"&&typeof t?.medium=="number"&&Number.isFinite(t.medium))return`${r} (${E(t.medium)})`;if(i==="high"&&typeof t?.high=="number"&&Number.isFinite(t.high))return`${r} (${E(t.high)})`;if(i==="manual"&&typeof o=="number"&&Number.isFinite(o))return`${r} (${E(o)})`;if(i==="unbalanced"){let s=typeof o=="number"&&Number.isFinite(o)?Math.round(o):0,l=typeof e=="number"&&Number.isFinite(e)?Math.round(e):0,c=g(k,n);return`${r} (${c.supply} ${s} / ${c.extract} ${l}\xA0${c.m3h_unit})`}return r}function Ne(i,o,e,t,n){switch(i){case"off":return _(d,n,"mode_off");case"low":return typeof t?.low=="number"&&Number.isFinite(t.low)?`${Math.round(t.low)}`:_(d,n,"mode_low");case"medium":return typeof t?.medium=="number"&&Number.isFinite(t.medium)?`${Math.round(t.medium)}`:_(d,n,"mode_medium");case"high":return typeof t?.high=="number"&&Number.isFinite(t.high)?`${Math.round(t.high)}`:_(d,n,"mode_high");case"manual":return typeof o=="number"&&Number.isFinite(o)?`${Math.round(o)}`:_(d,n,"mode_manual");case"unbalanced":{let a=typeof o=="number"&&Number.isFinite(o)?Math.round(o):0,r=typeof e=="number"&&Number.isFinite(e)?Math.round(e):0;return`${a}/${r}`}case"humidity_control":return"rH";case"co2_control":return"CO\u2082";case"automatic":return _(d,n,"mode_automatic");default:return""}}function Oe(i){return[...i].sort((o,e)=>o.day_of_week-e.day_of_week||o.hour-e.hour||o.minute-e.minute||o.slot-e.slot)}function B(i,o){return i.filter(e=>e.day_of_week===o)}function J(i,o){if(i.length===0)return null;let e=null;for(let t of i)if(t.day_of_week<o)e=t;else break;return e??i[i.length-1]}function ee(i,o){if(i.length===0)return[];let e=B(i,o),t=J(i,o)??i[i.length-1],n=[],a=(l,c,p,u)=>{c<=l||n.push({startMinute:l,endMinute:c,startPct:l/C*100,widthPct:(c-l)/C*100,mode:p.mode,tone:Q(p.mode),supplyAirflow:p.supply_airflow,extractAirflow:p.extract_airflow,isCarryOver:u,sourceDay:A(p.day_of_week),sourceHour:p.hour,sourceMinute:p.minute})};if(e.length===0)return a(0,C,t,!0),n;let r=0,s=Math.min(C,Math.max(0,e[0].hour*60+e[0].minute));s>0&&(a(0,s,t,!0),r=s);for(let l=0;l<e.length;l+=1){let c=e[l],p=Math.min(C,Math.max(r,c.hour*60+c.minute)),u=l+1<e.length?Math.min(C,Math.max(p,e[l+1].hour*60+e[l+1].minute)):C;a(p,u,c,!1),r=u}return n}function ze(i){if(i>=C)return"24:00";let o=Math.max(0,Math.floor(i));return U(Math.floor(o/60),o%60)}function Le(i,o=0){if(typeof i!="number"||!Number.isFinite(i)||i<0||i>=C)return null;let e=typeof o=="number"&&Number.isFinite(o)&&o>0?Math.floor(o):0;return(i+e)%C/C*100}function He(i,o,e,t){let n=P(i,t),a=B(o,i),r=a.length===0?_(d,t,"day_tab_summary_empty",{day:n}):a.length===1?_(d,t,"day_tab_summary_one",{day:n}):_(d,t,"day_tab_summary",{day:n,count:a.length}),s=ee(o,i);if(s.length===0)return r;let l=s.map(c=>{let p=ze(c.startMinute),u=ze(c.endMinute),f=N(c.mode,c.supplyAirflow,c.extractAirflow,e,t);return`${p}\u2013${u} ${f}`});return`${r}. ${l.join(", ")}`}function _t(i){return i.includes("medium")?"medium":i.includes("low")?"low":i.length>0?i[0]:"medium"}function Ke(i,o){let e=Array.from(new Set(i.map(A))).sort((t,n)=>t-n);return{editSlot:null,expectedDay:null,expectedHour:null,expectedMinute:null,days:e.length>0?e:[0],timeText:"07:00",mode:_t(o),manualAirflow:40,supplyAirflow:30,extractAirflow:60}}function Be(i){let o=A(i.day_of_week),e=i.mode==="manual"&&typeof i.supply_airflow=="number"?W(i.supply_airflow,K):40,t=i.mode==="unbalanced"&&typeof i.supply_airflow=="number"?W(i.supply_airflow,0):30,n=i.mode==="unbalanced"&&typeof i.extract_airflow=="number"?W(i.extract_airflow,0):60;return{editSlot:i.slot,expectedDay:o,expectedHour:i.hour,expectedMinute:i.minute,days:[o],timeText:U(i.hour,i.minute),mode:i.mode,manualAirflow:e,supplyAirflow:t,extractAirflow:n}}function j(i,o,e){let t=Array.from(new Set(i.days.map(A))).sort((c,p)=>c-p);if(t.length===0)return{code:"select_day",message:_(d,e,"validation_select_day")};let n=Ue(i.timeText);if(!n)return{code:"invalid_time",message:_(d,e,"validation_invalid_time")};if(o.allowed_modes.length>0&&!o.allowed_modes.includes(i.mode))return{code:"mode_not_allowed",message:_(d,e,"form_mode_label")};if(i.mode==="manual"&&(!Number.isFinite(i.manualAirflow)||i.manualAirflow<K||i.manualAirflow>z))return{code:"manual_airflow_range",message:_(d,e,"form_airflow_label")};if(i.mode==="unbalanced"){let c=Number.isFinite(i.supplyAirflow)?i.supplyAirflow:0,p=Number.isFinite(i.extractAirflow)?i.extractAirflow:0;if(c<=0&&p<=0)return{code:"unbalanced_zero",message:_(d,e,"validation_unbalanced_zero")}}let a=Number.isInteger(o.max_slots)&&o.max_slots>0?o.max_slots:dt,r=Number.isInteger(o.max_per_day)&&o.max_per_day>0?o.max_per_day:ut,s=i.editSlot!==null?o.points.filter(c=>c.slot!==i.editSlot):o.points;if(s.length+t.length>a)return{code:"total_limit",message:_(d,e,"validation_total_limit",{max:a})};let l=U(n.hour,n.minute);for(let c of t){let p=s.filter(u=>u.day_of_week===c);if(p.some(u=>u.hour===n.hour&&u.minute===n.minute))return{code:"duplicate_time",message:_(d,e,"validation_duplicate_time",{day:P(c,e),time:l})};if(p.length>=r)return{code:"day_limit",message:_(d,e,"validation_day_limit",{day:P(c,e),max:r})}}return null}function Ge(i,o,e,t){let n=Ue(i.timeText);if(!n)return null;let a=Array.from(new Set(i.days.map(A))).sort((s,l)=>s-l);if(a.length===0)return null;let r={type:T.saveSchedulePoint,unit:o,days:i.editSlot!==null?[a[0]]:a,hour:n.hour,minute:n.minute,mode:i.mode,language:t};return e&&(r.entry_id=e),i.mode==="manual"?r.supply_airflow=W(i.manualAirflow,K):i.mode==="unbalanced"&&(r.supply_airflow=W(i.supplyAirflow,0),r.extract_airflow=W(i.extractAirflow,0)),i.editSlot!==null&&(r.slot=i.editSlot,i.expectedDay!==null&&i.expectedHour!==null&&i.expectedMinute!==null&&(r.expected_day=i.expectedDay,r.expected_hour=i.expectedHour,r.expected_minute=i.expectedMinute)),r}function Ye(i,o,e,t){let n={type:T.deleteSchedulePoint,unit:o,slot:i.slot,expected_day:i.day_of_week,expected_hour:i.hour,expected_minute:i.minute,language:t};return e&&(n.entry_id=e),n}function je(i,o){let e=[];for(let t of i.incompatible_modes){let n=Fe(t);e.push(n?_(d,o,n):String(t))}return e}function qe(i){let o=new Map;for(let t of i){let n=A(t.day_of_week),a=o.get(n);a||(a=[],o.set(n,a)),a.push(t)}let e=[];for(let t of M){let n=o.get(t);n&&n.length>0&&e.push({day:t,points:n})}return e}function Ve(i,o,e){if(!o||!Number.isFinite(i)||i<=0)return!1;let t=Number.isFinite(e)&&e>0?e:320,n=i/100*t,a=o.length*6.8+10;return n>=a}var ft=new Set(["no_ntp","tz_mismatch","clock_drift"]);function Ze(i){if(typeof i!="string")return null;let o=i.trim();return o==="synced"||o==="no_ntp"||o==="tz_mismatch"||o==="clock_drift"||o==="unknown"?o:null}function X(i){if(typeof i!="string")return null;let o=i.trim();return ft.has(o)?o:null}function Xe(i,o,e){let t=X(o.gateway_clock_status);if(t)return t;let a=X(S(i,"gateway_clock_status"));if(a)return a;let r=e?.states;if(!r)return null;for(let s of Object.keys(r))if(s.startsWith("sensor.")&&s.endsWith("_gateway_clock_status")){let l=S(r,s),c=X(l?.state);if(c)return c}return null}function Qe(i){let o=i?.states;if(!o)return[];let e=[];for(let t of Object.keys(o))t.startsWith("sensor.")&&t.endsWith("_gateway_clock_status")&&e.push(t);return e}function Je(i,o){if(i.time_program_active!==!0)return!1;let e=i;if(S(e,"time_program_manual_override")===!0||S(e,"time_program_state")==="manual_override"||S(e,"scheduler_state")===2)return!0;let t=i.time_program_entity_id;if(!t||!o?.states)return!1;let n=S(o.states,t)?.attributes;return n?S(n,"manual_override")===!0||S(n,"time_program_state")==="manual_override"||S(n,"scheduler_state")===2:!1}var yt=/changed on the unit|expected_(?:day|hour|minute)|mismatch|conflict|stale|out of date|modified concurrently|zwischenzeitlich|abweich/i;function et(i,o){if(i&&typeof i=="object"){let e=S(i,"code");if(typeof e=="string"&&/^(?:conflict|schedule_conflict|stale_schedule|concurrency_conflict)$/i.test(e.trim()))return!0}return yt.test(o)}var gt=[0,1,2,3,4],vt=[5,6];function tt(i){let{uid:o,payload:e,lang:t,copyOpen:n,copyTargets:a,copyRunning:r,copyCancelling:s,copyDone:l,copyTotal:c,effectiveAvailable:p}=i;if(!n||!e.can_manage)return h;let u=g(d,t),f=g(k,t),y=e.copy_targets.filter(v=>v.available&&a.has(v.key)),b=y.filter(v=>v.incompatible_modes.length>0),w=y.length===1?u.copy_apply_btn_one:_(d,t,"copy_apply_btn",{count:y.length});return m`
    <div id="${o}-copy-panel" class="sc-copy-panel" role="region" aria-labelledby="${o}-copy-title">
      <div class="sc-panel-head">
        <h3 id="${o}-copy-title" class="sc-panel-title">${u.copy_panel_title}</h3>
        <button
          type="button"
          class="mv-icon-btn sc-panel-close"
          aria-label=${f.close}
          title=${f.close}
          ?disabled=${r}
          @click=${i.onClose}
        >
          <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
        </button>
      </div>

      <div class="sc-chip-row">
        ${e.copy_targets.map(v=>{let x=a.has(v.key);return m`
            <button
              type="button"
              class="mv-chip ${x?"is-active":""}"
              aria-pressed=${x?"true":"false"}
              ?disabled=${!v.available||r}
              @click=${()=>i.onToggleTarget(v.key)}
            >
              ${x?m`<ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>`:h}
              <span>${v.name}${v.available?"":` (${f.unavailable})`}</span>
            </button>
          `})}
      </div>

      ${b.length>0?m`
              <div class="sc-copy-warnings">
                ${b.map(v=>{let x=je(v,t).join(", ");return D({severity:"warning",title:_(d,t,"copy_profile_warning",{unit:v.name,modes:x})})})}
              </div>
            `:h}

      ${r?m`
              <div class="sc-copy-progress" role="status" aria-live="polite">
                <span>
                  ${_(d,t,"copy_progress",{done:Math.max(1,l),total:c})}
                </span>
                <button
                  type="button"
                  class="mv-btn-secondary"
                  ?disabled=${s}
                  @click=${i.onCancelCopy}
                >
                  <span>${s?f.cancelling:f.cancel}</span>
                </button>
              </div>
            `:m`
              <div class="sc-form-footer">
                <button
                  type="button"
                  class="mv-btn-primary"
                  ?disabled=${y.length===0||!p}
                  @click=${i.onRunCopy}
                >
                  <ha-icon icon="mdi:content-copy" aria-hidden="true"></ha-icon>
                  <span>${w}</span>
                </button>
              </div>
            `}
    </div>
  `}function bt(i,o,e,t,n,a){let r=g(d,t);return m`
    <fieldset class="sc-fieldset">
      <div class="sc-legend-row">
        <legend class="sc-field-label">${r.form_days_label}</legend>
        ${o?h:m`
                <div class="sc-chip-row">
                  <button
                    type="button"
                    class="mv-chip is-compact"
                    ?disabled=${e}
                    @click=${()=>n(gt)}
                  >
                    <span>${r.days_preset_weekdays}</span>
                  </button>
                  <button
                    type="button"
                    class="mv-chip is-compact"
                    ?disabled=${e}
                    @click=${()=>n(vt)}
                  >
                    <span>${r.days_preset_weekend}</span>
                  </button>
                  <button
                    type="button"
                    class="mv-chip is-compact"
                    ?disabled=${e}
                    @click=${()=>n(M)}
                  >
                    <span>${r.days_preset_every_day}</span>
                  </button>
                </div>
              `}
      </div>
      <div class="sc-chip-row">
        ${M.map(s=>{let l=i.days.includes(s);return m`
            <button
              type="button"
              class="mv-chip ${l?"is-active":""}"
              data-form-day=${s}
              aria-pressed=${l?"true":"false"}
              ?disabled=${e}
              @click=${()=>a(s)}
            >
              <span>${F(s,t)}</span>
            </button>
          `})}
      </div>
    </fieldset>
  `}function wt(i,o,e,t){let n=g(d,e);return i.mode==="manual"?m`
      <div class="sc-field">
        <div class="sc-slider-head">
          <span class="sc-field-label">${n.form_airflow_label}</span>
          <span class="sc-slider-val">${E(i.manualAirflow)}</span>
        </div>
        <mv-airflow-slider
          .value=${i.manualAirflow}
          .min=${K}
          .max=${z}
          .step=${I}
          tone="balanced"
          .label=${n.form_airflow_label}
          .language=${e}
          ?disabled=${o}
          @airflow-preview=${a=>t("manualAirflow",a)}
          @airflow-commit=${a=>t("manualAirflow",a)}
        ></mv-airflow-slider>
      </div>
    `:i.mode==="unbalanced"?m`
      <div class="sc-form-grid">
        <div class="sc-field">
          <div class="sc-slider-head">
            <span class="sc-field-label">${n.form_supply_airflow_label}</span>
            <span class="sc-slider-val">${E(i.supplyAirflow)}</span>
          </div>
          <mv-airflow-slider
            .value=${i.supplyAirflow}
            .min=${0}
            .max=${z}
            .step=${I}
            tone="supply"
            .label=${n.form_supply_airflow_label}
            .language=${e}
            ?disabled=${o}
            @airflow-preview=${a=>t("supplyAirflow",a)}
            @airflow-commit=${a=>t("supplyAirflow",a)}
          ></mv-airflow-slider>
        </div>
        <div class="sc-field">
          <div class="sc-slider-head">
            <span class="sc-field-label">${n.form_extract_airflow_label}</span>
            <span class="sc-slider-val">${E(i.extractAirflow)}</span>
          </div>
          <mv-airflow-slider
            .value=${i.extractAirflow}
            .min=${0}
            .max=${z}
            .step=${I}
            tone="extract"
            .label=${n.form_extract_airflow_label}
            .language=${e}
            ?disabled=${o}
            @airflow-preview=${a=>t("extractAirflow",a)}
            @airflow-commit=${a=>t("extractAirflow",a)}
          ></mv-airflow-slider>
        </div>
      </div>
    `:h}function nt(i){let{uid:o,payload:e,lang:t,draft:n,saving:a,effectiveAvailable:r}=i;if(!n||!e.can_manage)return h;let s=g(d,t),l=g(k,t),c=n.editSlot!==null,p=j(n,e,t);return m`
    <form
      id="${o}-form-panel"
      class="sc-form-panel"
      aria-labelledby="${o}-form-title"
      novalidate
      @submit=${i.onSubmit}
    >
      <div class="sc-panel-head">
        <h3 id="${o}-form-title" class="sc-panel-title">
          ${c?s.form_edit_title:s.form_add_title}
        </h3>
        <button
          type="button"
          class="mv-icon-btn sc-panel-close"
          aria-label=${l.close}
          title=${l.close}
          ?disabled=${a}
          @click=${i.onClose}
        >
          <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
        </button>
      </div>

      ${bt(n,c,a,t,i.onSetDraftDays,i.onToggleDraftDay)}

      <div class="sc-form-grid">
        <div class="sc-field">
          <label class="sc-field-label" for="${o}-time">${s.form_time_label}</label>
          <input
            id="${o}-time"
            class="sc-time-input"
            type="time"
            required
            aria-invalid=${p?.code==="invalid_time"?"true":h}
            .value=${q(n.timeText)}
            ?disabled=${a}
            @input=${i.onTimeInput}
          />
        </div>

        <div class="sc-field">
          <label class="sc-field-label" for="${o}-mode">${s.form_mode_label}</label>
          <select
            id="${o}-mode"
            class="mv-select sc-mode-select"
            .value=${q(n.mode)}
            ?disabled=${a}
            @change=${i.onModeChange}
          >
            ${e.allowed_modes.map(u=>m`
                <option value=${u} ?selected=${n.mode===u}>
                  ${N(u,null,null,e.preset_airflows,t)}
                </option>
              `)}
          </select>
        </div>
      </div>

      ${wt(n,a,t,i.onSliderChange)}

      ${Y({role:"alert",politeness:"assertive",content:p?D({severity:"error",title:p.message}):h})}

      <div class="sc-form-footer">
        <button
          type="submit"
          class="mv-btn-primary"
          aria-busy=${a?"true":h}
          ?disabled=${!!p||a||!r}
        >
          <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
          <span>${a?s.form_saving:s.form_save_btn}</span>
        </button>
      </div>
    </form>
  `}var it=ae`
  ha-card {
    container-name: sc-schedule-card;
    overflow: visible;
  }

  .sc-status-notices {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .sc-conflict-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px 12px;
    padding: 10px 12px;
    border-radius: var(--mv-radius-m);
    background: var(--mv-tint-warn);
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mv-warn-accent) 45%, transparent);
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--primary-text-color, #212121);
  }

  .sc-conflict-text {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    flex: 1 1 200px;
    min-width: 0;
  }

  .sc-conflict-text ha-icon {
    color: var(--mv-warn-accent);
    flex-shrink: 0;
  }

  .sc-day-group {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  .sc-day-group + .sc-day-group {
    margin-top: 8px;
    padding-top: 8px;
    border-top: 1px solid var(--mv-divider);
  }

  .sc-day-group-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: var(--mv-font-s);
    font-weight: 700;
    letter-spacing: 0.02em;
    text-transform: uppercase;
    color: var(--mv-subtle-muted);
    padding: 2px 0;
  }

  .sc-point-delete-confirm {
    box-sizing: border-box;
    flex: 1 0 100%;
    width: 100%;
    margin-top: 4px;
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
    .sc-copy-progress,
    .sc-conflict-bar {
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
`;var xt=0,at=6e4,St=[["low","mode_low"],["medium","mode_medium"],["high","mode_high"],["manual","mode_manual"],["unbalanced","mode_unbalanced"],["sensor","mode_automatic"],["off","mode_off"]],ot=class extends ke{constructor(){super({subscribeType:T.subscribeUnitSchedule,fallbackType:T.unitSchedule,initialConfig:{}});this._uid=`sc${++xt}`;this._bulkCopy=new We(this);this._dayInitialized=!1;this._lastUnitKey=null;this._lastNotifiedDirty=!1;this._opGen=0;this._payloadReceivedAtMs=0;this._tickNowClock=()=>{this._widget.data?.found&&(this._nowTickMs=Date.now())};this._selectedDay=0,this._showAll=!1,this._draft=null,this._formAnchor="toolbar",this._saving=!1,this._deletingSlot=null,this._refreshing=!1,this._clearing=!1,this._togglingMaster=!1,this._copyOpen=!1,this._copyTargets=new Set,this._actionError=null,this._conflictDetected=!1,this._nowTickMs=0,this._cardWidth=0,new we(this,e=>{let t=Math.max(0,Math.floor(e/16)*16);t!==this._cardWidth&&(this._cardWidth=t)}),this._confirm=new xe(this,{isBusy:e=>e==="clear"?this._clearing:this._deletingSlot===e}),this._escape=new pe(this),this._nowClock=new Se(this),this._outsidePointer=new _e(this),this._popoutPosition=new Te(this),this._unitSync=new Ie(this,{isEnabled:()=>this._config.sync_selected_unit===!0,getConfigEntryId:()=>this._config.entry_id,getConfigUnitKey:()=>this._config.unit,getDataEntryId:()=>this._widget.data?.entry_id,getDataUnitKey:()=>this._widget.data?.unit_key,getDataUnitName:()=>this._widget.data?.name,isBlocked:()=>this.hasUnsavedChanges(),onUnitChanged:()=>{this._resetUnitTransientState(),this._lastUnitKey=null,this._widget.resetForConfig(!0)}})}static{this._meta=ie("meltem-schedule-card")}static{this.styles=[se,ce,le,de,me,he,ue,oe,re,it]}static{this.properties={_selectedDay:{state:!0},_showAll:{state:!0},_draft:{state:!0},_formAnchor:{state:!0},_saving:{state:!0},_deletingSlot:{state:!0},_refreshing:{state:!0},_clearing:{state:!0},_togglingMaster:{state:!0},_copyOpen:{state:!0},_copyTargets:{state:!0},_actionError:{state:!0},_conflictDetected:{state:!0},_nowTickMs:{state:!0},_cardWidth:{state:!0}}}hasUnsavedChanges(){return this._draft!==null||this._isBusy()}discardUnsavedChanges(){this._draft=null,this._formAnchor="toolbar",this._actionError=null,this._conflictDetected=!1,this._confirm.close(!1),this._syncEscape(),this._notifyDirtyIfChanged()}_notifyDirtyIfChanged(){let e=this.hasUnsavedChanges();e!==this._lastNotifiedDirty&&(this._lastNotifiedDirty=e,this.dispatchEvent(new CustomEvent("mv-embedded-dirty-change",{detail:{dirty:e,unitKey:this._widget.data?.unit_key??null},bubbles:!0,composed:!0})))}_isInsideActivePopout(e){let t=this._confirm.pending,n=this._copyOpen?'.sc-popout-anchor[data-menu="copy"]':t==="clear"?'.sc-popout-anchor[data-menu="clear"]':typeof t=="number"?`.sc-point-row[data-slot="${t}"]`:this._formAnchor==="toolbar"?'.sc-popout-anchor[data-menu="add"]':this._formAnchor==="day"?".sc-detail-head":`.sc-point-row[data-slot="${this._formAnchor}"]`,a=this.shadowRoot?.querySelector(n);if(a&&e.includes(a))return!0;let r=this.shadowRoot?.querySelector(".sc-form-panel");return!!(r&&e.includes(r))}updated(e){super.updated(e);let t=this._copyOpen||this._draft!==null||this._confirm.isOpen;this._outsidePointer.sync(!this._isBusy()&&t,()=>{this._copyOpen?this._closeCopyPanel(!1):this._confirm.isOpen?this._confirm.close(!1):this._draft!==null&&this._closeForm(!1)},a=>this._isInsideActivePopout(a));let n=this._formAnchor==="day"||typeof this._formAnchor=="number";this._popoutPosition.sync(t,()=>[{panel:this.shadowRoot?.querySelector(".sc-copy-panel"),preferredPlacement:"below"},{panel:this.shadowRoot?.querySelector('.sc-popout-anchor[data-menu="clear"] > .mv-confirm-bar'),preferredPlacement:"below"},{panel:this.shadowRoot?.querySelector(".sc-form-panel"),preferredPlacement:n?"above":"below"}]),this._notifyDirtyIfChanged()}connectedCallback(){super.connectedCallback(),this._widget.data?.found&&(this._nowClock.ensure(this._tickNowClock,at,{pauseWhenHidden:!0,onVisible:this._tickNowClock}),this._tickNowClock())}disconnectedCallback(){this._opGen+=1,this._bulkCopy.reset(),this._copyOpen=!1,this._draft=null,this._formAnchor="toolbar",this._confirm.reset(),this._outsidePointer.stop(),this._popoutPosition.stop(),this._escape.stop(),this._nowClock.stop(),super.disconnectedCallback()}_normalizeConfig(e){return{type:G(e.type),unit:V(e.unit),entity:V(e.entity),entry_id:G(e.entry_id),show_header:L(e.show_header),show_unit_badge:L(e.show_unit_badge),show_profile_badge:L(e.show_profile_badge),sync_selected_unit:L(e.sync_selected_unit),gateway_clock_status:Ze(e.gateway_clock_status),language:G(e.language)}}_isTargetConfigChanged(e,t){return e.unit!==t.unit||e.entity!==t.entity||e.entry_id!==t.entry_id||!t.sync_selected_unit&&this._unitSync.unitKey!==null}_configResetAction(e,t,n){return n?this._isTargetConfigChanged(e,t)?"clear":super._configResetAction(e,t,n):"none"}_onConfigChanged(e,t,n){n&&this._isTargetConfigChanged(e,t)&&(this._unitSync.clear(),this._resetUnitTransientState()),this._unitSync.sync({notifyIfEntryChanged:e.entry_id!==t.entry_id})}_wsParams(){let e={language:ve(this._widget.hass,this._config.language)},t=this._unitSync.entryId??this._config.entry_id;return t&&(e.entry_id=t),this._config.sync_selected_unit===!0&&this._unitSync.unitKey?(e.unit=this._unitSync.unitKey,e):(this._config.unit&&(e.unit=this._config.unit),this._config.entity&&(e.entity_id=this._config.entity),e)}_watchKey(){let e=this._widget.data;return e?.found?ge(this._widget.hass?.states,[e.time_program_entity_id,...Qe(this._widget.hass)]):""}_onPayload(e){if(!e.found){this._payloadReceivedAtMs=0,this._nowClock.stop(),this._lastUnitKey!==null&&(this._resetUnitTransientState(),this._lastUnitKey=null);return}this._lastUnitKey!==null&&e.unit_key!==this._lastUnitKey&&this._resetUnitTransientState(),this._lastUnitKey=e.unit_key;let t=Date.now();if(this._payloadReceivedAtMs=t,this._nowTickMs=t,this._nowClock.ensure(this._tickNowClock,at,{pauseWhenHidden:!0,onVisible:this._tickNowClock}),this._dayInitialized||(this._selectedDay=A(e.today_day_of_week),this._dayInitialized=!0),e.can_manage||(this._bulkCopy.reset(),this._draft=null,this._copyOpen=!1,this._confirm.close(!1)),e.points.length===0)this._confirm.reconcile(()=>!1),this._copyOpen&&!this._bulkCopy.running&&(this._copyOpen=!1);else{let n=new Set(e.points.map(a=>a.slot));this._confirm.reconcile(a=>a==="clear"||n.has(a))}if(this._copyTargets.size>0){let n=new Set(e.copy_targets.filter(r=>r.available).map(r=>r.key)),a=new Set;for(let r of this._copyTargets)n.has(r)&&a.add(r);a.size!==this._copyTargets.size&&(this._copyTargets=a)}this._syncEscape()}_isBusy(){return this._saving||this._deletingSlot!==null||this._refreshing||this._clearing||this._bulkCopy.running}_resetUnitTransientState(){this._opGen+=1,this._bulkCopy.reset(),this._dayInitialized=!1,this._showAll=!1,this._draft=null,this._saving=!1,this._deletingSlot=null,this._refreshing=!1,this._clearing=!1,this._togglingMaster=!1,this._copyOpen=!1,this._copyTargets=new Set,this._actionError=null,this._conflictDetected=!1,this._payloadReceivedAtMs=0,this._nowClock.stop(),this._confirm.close(!1),this._syncEscape()}_syncEscape(){let e=(this._draft!==null||this._copyOpen)&&!this._confirm.isOpen;this._escape.sync(e,t=>{this._isBusy()||(t.preventDefault(),this._draft!==null?this._closeForm(!0):this._closeCopyPanel(!0))})}_selectDay(e,t=!1){this._selectedDay=e,this._showAll=!1,t&&O(this,`#${this._uid}-day-tab-${e}`)}_onDayTabKeydown(e,t){fe(e,M,t,n=>{this._selectDay(n,!0)},{orientation:"vertical",dirElement:this})}_openDraft(e,t){this._actionError=null,this._conflictDetected=!1,this._copyOpen=!1,this._confirm.close(!1),this._formAnchor=t,this._draft=e,this._syncEscape(),O(this,`#${this._uid}-time`)}_openAddForm(e,t,n="toolbar"){if(this._draft!==null&&this._draft.editSlot===null&&this._formAnchor===n){this._closeForm(!1);return}this._openDraft(Ke(t,e.allowed_modes),n)}_openEditForm(e){if(this._draft!==null&&this._draft.editSlot===e.slot&&this._formAnchor===e.slot){this._closeForm(!1);return}this._openDraft(Be(e),e.slot)}_closeForm(e){let t=this._formAnchor;if(this._draft=null,this._formAnchor="toolbar",this._syncEscape(),e){let n=typeof t=="number"?[`.sc-point-row[data-slot="${t}"] .sc-point-edit`,".sc-add-btn",`#${this._uid}-day-tab-${this._selectedDay}`]:t==="day"?[".sc-day-add-btn",".sc-add-btn",`#${this._uid}-day-tab-${this._selectedDay}`]:[".sc-add-btn",`#${this._uid}-day-tab-${this._selectedDay}`];O(this,n)}}_patchDraft(e){this._draft&&(this._draft=e(this._draft))}_toggleDraftDay(e){this._patchDraft(t=>{if(t.editSlot!==null)return{...t,days:[e]};let n=new Set(t.days);return n.has(e)?n.delete(e):n.add(e),{...t,days:Array.from(n).sort((a,r)=>a-r)}})}_setDraftDays(e){this._patchDraft(t=>({...t,days:[...e]}))}_onTimeInput(e){let t=e.target.value;this._patchDraft(n=>({...n,timeText:t}))}_onModeChange(e){let t=e.target.value;this._patchDraft(n=>({...n,mode:t}))}_attachEntryId(e,t){return t&&(e.entry_id=t),e}_isEffectiveAvailable(e){return e.available&&e.gateway_connected!==!1}_requireAdminContext(){let e=this._widget.hass,t=this._widget.data;return!e||!t?.found||!t.unit_key||!t.can_manage||!this._isEffectiveAvailable(t)||this._isBusy()?null:{hass:e,payload:t,unitKey:t.unit_key}}_updateSliderField(e,t){let n=t.detail?.value;typeof n=="number"&&Number.isFinite(n)&&this._patchDraft(a=>({...a,[e]:n}))}async _runCardAction(e,t,n,a){let r=this._lang(),s=this._opGen;e(!0),this._actionError=null,this._conflictDetected=!1;try{if(await t(),s!==this._opGen||!this.isConnected)return;n?.(r),this._widget.isSubscribed||this._widget.refresh()}catch(l){if(s===this._opGen&&this.isConnected){let c=ne(l,void 0,r);a?.checkConflict&&et(l,c)?this._conflictDetected=!0:this._actionError=c}}finally{s===this._opGen&&e(!1)}}async _onToggleMaster(e){let t=this._widget.hass,n=e.time_program_entity_id;if(!t||!n||!this._isEffectiveAvailable(e)||this._togglingMaster)return;let a=e.time_program_active!==!0;await this._runCardAction(r=>{this._togglingMaster=r},()=>be(t,"switch",a?"turn_on":"turn_off",{entity_id:n}))}async _onSubmitForm(e){e.preventDefault();let t=this._requireAdminContext(),n=this._draft;if(!t||!n)return;let a=this._lang();if(j(n,t.payload,a))return;let r=Ge(n,t.unitKey,t.payload.entry_id,a);r&&await this._runCardAction(s=>{this._saving=s},async()=>{await t.hass.callWS(r)},s=>{n.days.length>0&&!n.days.includes(this._selectedDay)&&(this._selectedDay=n.days[0]),this._draft=null,this._syncEscape(),R(_(d,s,"toast_saved"),{host:this,kind:"success",lang:s})},{checkConflict:n.editSlot!==null})}_openDeleteConfirm(e){this._actionError=null,this._conflictDetected=!1,this._draft=null,this._copyOpen=!1,this._confirm.open(e.slot,{open:".sc-delete-cancel-btn",returnPrimary:`.sc-point-row[data-slot="${e.slot}"] .sc-point-del`,returnFallback:".sc-add-btn"}),this._syncEscape()}async _onDeletePoint(e){let t=this._requireAdminContext();if(!t)return;let n=this._lang(),a=Ye(e,t.unitKey,t.payload.entry_id,n);await this._runCardAction(r=>{this._deletingSlot=r?e.slot:null},async()=>{await t.hass.callWS(a)},r=>{this._confirm.is(e.slot)&&this._confirm.close(!1),this._draft?.editSlot===e.slot&&(this._draft=null),this._syncEscape(),R(_(d,r,"toast_deleted"),{host:this,kind:"success",lang:r})},{checkConflict:!0})}async _onRefreshSchedule(e=!1){let t=this._requireAdminContext();if(!t)return;e&&(this._draft=null,this._confirm.close(!1),this._conflictDetected=!1,this._syncEscape());let n=this._lang(),a=this._attachEntryId({type:T.refreshSchedule,unit:t.unitKey,language:n},t.payload.entry_id);await this._runCardAction(r=>{this._refreshing=r},async()=>{await t.hass.callWS(a)},r=>{this._conflictDetected=!1,R(_(d,r,"toast_refreshed"),{host:this,kind:"info",lang:r})})}_openClearConfirm(){this._draft=null,this._copyOpen=!1,this._confirm.open("clear",{open:".sc-clear-cancel-btn",returnPrimary:".sc-clear-btn",returnFallback:".sc-add-btn"}),this._syncEscape()}async _onConfirmClear(){let e=this._requireAdminContext();if(!e)return;let t=this._lang(),n=this._attachEntryId({type:T.clearSchedule,unit:e.unitKey,language:t},e.payload.entry_id);await this._runCardAction(a=>{this._clearing=a},async()=>{await e.hass.callWS(n)},a=>{this._confirm.close(!1),this._draft=null,this._showAll=!1,this._syncEscape(),R(_(d,a,"toast_cleared"),{host:this,kind:"success",lang:a})})}_toggleCopyPanel(e){if(this._copyOpen){this._closeCopyPanel(!1);return}this._actionError=null,this._conflictDetected=!1,this._draft=null,this._confirm.close(!1),this._copyTargets=new Set(e.copy_targets.filter(t=>t.available).map(t=>t.key)),this._copyOpen=!0,this._syncEscape()}_closeCopyPanel(e){this._copyOpen=!1,this._syncEscape(),e&&O(this,[".sc-copy-btn",".sc-add-btn"])}_toggleCopyTarget(e){let t=new Set(this._copyTargets);t.has(e)?t.delete(e):t.add(e),this._copyTargets=t}_cancelCopy(){this._bulkCopy.cancel()}async _onRunCopy(){let e=this._requireAdminContext();if(!e)return;let t=e.payload.copy_targets.filter(s=>s.available&&this._copyTargets.has(s.key));if(t.length===0)return;let n=this._lang();this._actionError=null,this._conflictDetected=!1;let a=await this._bulkCopy.run(t,async s=>{let l=this._widget.hass;if(!l||!this.isConnected)return{...De,cancelledMidStep:!0};let c=await l.callWS(this._attachEntryId({type:T.copySchedule,source_unit:e.unitKey,target_units:[s.key],language:n},e.payload.entry_id));return Pe(c)});if(a.outcome==="reset"||!this.isConnected)return;if(a.outcome==="error"){this._actionError=Re(a,n);return}let r=Me(a,n,{success:s=>_(d,n,s===1?"toast_copied_one":"toast_copied",{count:s}),cancelled:(s,l)=>_(d,n,"toast_copy_cancelled",{done:s,total:l})});(a.outcome==="success"||a.outcome==="partial_warnings")&&(this._copyOpen=!1,this._syncEscape()),r&&R(r.message,{host:this,kind:r.kind,lang:n})}_renderMasterControls(e,t,n){let a=g(d,t),r=g(k,t),s=e.time_program_active===!0,l=e.gateway_connected===!1,c=this._isEffectiveAvailable(e),p=!e.available&&e.initializing===!0&&!l,u=c&&!!e.time_program_entity_id&&!this._togglingMaster,f=ye(e.time_program_write_status,null,r),y=n&&!c?l?m`
              <span class="mv-chip is-compact is-muted" title=${a.gateway_offline}>
                <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
                <span>${r.gateway_offline}</span>
              </span>
            `:p?m`
                <span class="mv-chip is-compact is-muted" title=${r.initializing_detail}>
                  <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                  <span>${r.initializing}</span>
                </span>
              `:m`
                <span class="mv-chip is-compact is-warn" title=${a.unit_offline}>
                  <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
                  <span>${r.unavailable}</span>
                </span>
              `:h;return m`
      <div class="sc-header-trailing">
        ${y}
        ${f?H(this,{icon:f.icon,label:f.label,tone:f.tone,compact:!0}):h}
        <span class="sc-master-label" aria-hidden="true">
          ${s?a.status_active:a.status_inactive}
        </span>
        <button
          type="button"
          role="switch"
          class="mv-switch"
          aria-checked=${s?"true":"false"}
          aria-label=${a.toggle_aria}
          aria-busy=${this._togglingMaster?"true":h}
          ?disabled=${!u}
          @click=${()=>{this._onToggleMaster(e)}}
        >
          <span class="mv-switch-thumb" aria-hidden="true"></span>
        </button>
      </div>
    `}_renderHeader(e,t){if(this._config.show_header===!1)return h;let n=g(d,t),a=e.time_program_active===!0,r=e.gateway_connected===!1,s=this._isEffectiveAvailable(e),l=!e.available&&e.initializing===!0&&!r,c=[];return this._config.show_unit_badge!==!1&&e.name&&c.push(H(this,{label:e.name,compact:!0,muted:!0})),this._config.show_profile_badge===!0&&e.profile_label&&c.push(H(this,{label:e.profile_label,compact:!0,muted:!0})),Ee({icon:"mdi:calendar-clock",badgeTone:s?a?"ok":"off":r||l?"off":"warn",title:n.title,titleSuffix:c.length>0?m`${c}`:h,trailing:this._renderMasterControls(e,t,!0)})}_renderScheduleFormFragment(e,t){return nt({uid:this._uid,payload:e,lang:t,draft:this._draft,saving:this._saving,effectiveAvailable:this._isEffectiveAvailable(e),onSubmit:n=>{this._onSubmitForm(n)},onClose:()=>this._closeForm(!0),onSetDraftDays:n=>this._setDraftDays(n),onToggleDraftDay:n=>this._toggleDraftDay(n),onTimeInput:n=>this._onTimeInput(n),onModeChange:n=>this._onModeChange(n),onSliderChange:(n,a)=>this._updateSliderField(n,a)})}_renderAdminActions(e,t,n){let a=g(d,n),r=g(k,n);if(!e.can_manage)return this._config.show_header===!1?m`
          <div class="sc-actions">
            <p class="sc-readonly-note">${a.readonly_admin_hint}</p>
            <div class="sc-actions-trailing">${this._renderMasterControls(e,n,!1)}</div>
          </div>
        `:m`<p class="sc-readonly-note">${a.readonly_admin_hint}</p>`;let s=this._isBusy(),l=this._isEffectiveAvailable(e),c=l&&t<e.max_slots&&!s,p=l&&t>0&&e.copy_targets.length>0&&!s,u=l&&!s,f=l&&t>0&&!s,y=this._config.show_header===!1;return m`
      <div class="sc-actions ${y?"has-trailing-toggle":""}">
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
            <span>${a.btn_add}</span>
          </button>
          ${this._draft!==null&&this._formAnchor==="toolbar"?this._renderScheduleFormFragment(e,n):h}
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
            <span>${a.btn_copy}</span>
          </button>
          ${tt({uid:this._uid,payload:e,lang:n,copyOpen:this._copyOpen,copyTargets:this._copyTargets,copyRunning:this._bulkCopy.running,copyCancelling:this._bulkCopy.cancelling,copyDone:this._bulkCopy.currentStep,copyTotal:this._bulkCopy.total,effectiveAvailable:l,onClose:()=>this._closeCopyPanel(!0),onToggleTarget:b=>this._toggleCopyTarget(b),onCancelCopy:()=>this._cancelCopy(),onRunCopy:()=>{this._onRunCopy()}})}
        </div>
        <button
          type="button"
          class="mv-btn-secondary"
          aria-busy=${this._refreshing?"true":h}
          ?disabled=${!u}
          @click=${()=>{this._onRefreshSchedule()}}
        >
          <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
          <span>${this._refreshing?r.syncing:a.btn_refresh}</span>
        </button>
        ${t>0?m`
                <div class="sc-popout-anchor" data-menu="clear">
                  <button
                    type="button"
                    class="mv-btn-secondary is-danger sc-clear-btn"
                    aria-expanded=${this._confirm.is("clear")?"true":"false"}
                    aria-controls=${this._confirm.is("clear")?`${this._uid}-clear-confirm`:h}
                    ?disabled=${!f}
                    @click=${()=>this._confirm.is("clear")?this._confirm.close(!1):this._openClearConfirm()}
                  >
                    <ha-icon icon="mdi:trash-can-outline" aria-hidden="true"></ha-icon>
                    <span>${a.btn_clear_all}</span>
                  </button>
                  ${this._renderClearConfirmBar(e,t,n)}
                </div>
              `:h}
        ${this._config.show_header===!1?m`<div class="sc-actions-trailing">${this._renderMasterControls(e,n,!1)}</div>`:h}
      </div>
    `}_renderClearConfirmBar(e,t,n){if(!this._confirm.is("clear"))return h;let a=g(d,n),r=g(k,n),s=_(d,n,t===1?"clear_confirm_prompt_one":"clear_confirm_prompt",{count:t,unit:e.name});return m`
      <div
        id="${this._uid}-clear-confirm"
        class="mv-confirm-bar is-danger"
        role="region"
        aria-label=${a.btn_clear_all}
        @keydown=${this._confirm.handleKeydown}
      >
        <span>${s}</span>
        <div class="mv-confirm-actions">
          <button
            type="button"
            class="mv-btn-secondary sc-clear-cancel-btn"
            ?disabled=${this._clearing}
            @click=${this._confirm.cancel}
          >
            <span>${r.cancel}</span>
          </button>
          <button
            type="button"
            class="mv-btn-primary"
            aria-busy=${this._clearing?"true":h}
            ?disabled=${this._clearing||!this._isEffectiveAvailable(e)}
            @click=${()=>{this._onConfirmClear()}}
          >
            <span>${a.clear_confirm_btn}</span>
          </button>
        </div>
      </div>
    `}_renderTimeline(e,t,n,a){let r=g(d,a),s=e.allowed_modes.some(u=>u==="humidity_control"||u==="co2_control"||u==="automatic"),l=e.time_program_active===!1,c=this._payloadReceivedAtMs>0?Math.max(0,Math.floor((this._nowTickMs-this._payloadReceivedAtMs)/6e4)):0,p=Le(e.today_minute_of_day,c);return m`
      <div class="sc-timeline-section ${l?"is-inactive":""}">
        ${l&&t.length>0?m`
                <div class="sc-inactive-hint">
                  <ha-icon icon="mdi:pause-circle-outline" aria-hidden="true"></ha-icon>
                  <span>${r.schedule_inactive_hint}</span>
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
          aria-label=${r.timeline_aria}
        >
          ${M.map(u=>{let f=this._selectedDay===u,y=u===n,b=B(t,u),w=ee(t,u),v=F(u,a),x=He(u,t,e.preset_airflows,a);return m`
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
                @keydown=${$=>this._onDayTabKeydown($,u)}
              >
                <span class="sc-day-name-cell">
                  <span>${v}</span>
                  ${y?m`
                          <span class="sc-today-dot" aria-hidden="true"></span>
                          <span class="mv-sr-only">(${r.today_badge})</span>
                        `:h}
                </span>

                <span class="sc-track" dir="ltr" aria-hidden="true">
                  ${y&&p!==null?m`<span class="sc-now-line" style=${`left:${p.toFixed(2)}%`} aria-hidden="true"></span>`:h}
                  ${w.map($=>{let te=Ne($.mode,$.supplyAirflow,$.extractAirflow,e.preset_airflows,a),rt=this._cardWidth>0?Math.max(120,this._cardWidth-108):320,st=Ve($.widthPct,te,rt)?te:"";return m`
                      <span
                        class="sc-seg sc-seg-${$.tone} ${$.isCarryOver?"is-carryover":""}"
                        style=${`width:${$.widthPct.toFixed(2)}%`}
                      >
                        ${st}
                      </span>
                    `})}
                </span>

                <span class="sc-day-count-cell">
                  <span>${b.length}</span>
                  <ha-icon
                    class="sc-day-chevron"
                    icon="mdi:chevron-right"
                    aria-hidden="true"
                  ></ha-icon>
                </span>

                <span class="mv-sr-only">, ${x}</span>
              </button>
            `})}
        </div>

        <div class="sc-legend" aria-hidden="true">
          ${St.filter(([u])=>u!=="sensor"||s).map(([u,f])=>m`
              <span class="sc-legend-item">
                <span class="sc-legend-swatch sc-seg-${u}"></span>
                <span>${_(d,a,f)}</span>
              </span>
            `)}
          ${t.length>0?m`
                  <span class="sc-legend-item">
                    <span class="sc-legend-swatch sc-seg-medium is-carryover"></span>
                    <span>${r.legend_carry_over}</span>
                  </span>
                `:h}
        </div>
      </div>
    `}_renderDetailPane(e,t,n,a){let r=g(d,a),s=this._selectedDay,l=P(s,a),c=F(s,a),p=B(t,s),u=this._showAll?t:p,f=p.length>0&&p[0].hour===0&&p[0].minute===0,y=!this._showAll&&!f?J(t,s):null,b=this._isBusy(),w=this._isEffectiveAvailable(e),v=e.can_manage&&w&&p.length<e.max_per_day&&t.length<e.max_slots&&!b;return m`
      <div
        id="${this._uid}-day-panel"
        class="sc-detail-pane"
        role="tabpanel"
        aria-labelledby="${this._uid}-day-tab-${s}"
      >
        <div class="sc-detail-head">
          <div class="sc-detail-title-group">
            <h3 class="sc-detail-heading">
              ${this._showAll?`${r.title} (${t.length})`:l}
            </h3>
            ${!this._showAll&&s===n?H(this,{label:r.today_badge,tone:"info",compact:!0}):h}
            ${this._showAll?h:m`
                    <span class="sc-detail-count">
                      ${_(d,a,"day_points_count",{count:p.length,max:e.max_per_day})}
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
                      ?disabled=${!v}
                      @click=${()=>this._openAddForm(e,[s],"day")}
                    >
                      <ha-icon icon="mdi:plus" aria-hidden="true"></ha-icon>
                      <span>${_(d,a,"btn_add_for_day",{day:c})}</span>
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
                        ${this._showAll?r.btn_show_day:_(d,a,"btn_show_all",{count:t.length})}
                      </span>
                    </button>
                  `:h}
          </div>
          ${this._draft!==null&&this._formAnchor==="day"?this._renderScheduleFormFragment(e,a):h}
        </div>
        ${this._draft!==null&&typeof this._formAnchor=="number"&&!u.some(x=>x.slot===this._formAnchor)?this._renderScheduleFormFragment(e,a):h}

        ${y?m`
                <div class="sc-carryover-note">
                  <ha-icon icon="mdi:clock-outline" aria-hidden="true"></ha-icon>
                  <span>
                    ${_(d,a,"carry_over_label",{day:P(y.day_of_week,a),time:U(y.hour,y.minute),mode:N(y.mode,y.supply_airflow,y.extract_airflow,e.preset_airflows,a)})}
                  </span>
                </div>
              `:h}

        ${t.length===0?Z(r.schedule_empty,"mdi:calendar-blank-outline"):u.length===0?Z(_(d,a,"day_empty",{day:l}),"mdi:calendar-blank-outline"):this._showAll?m`
                    <div>
                      ${qe(t).map(x=>m`
                          <div class="sc-day-group" data-day-group=${x.day}>
                            <div class="sc-day-group-head">
                              <span>${P(x.day,a)}</span>
                              <span class="sc-detail-count">${x.points.length}</span>
                            </div>
                            <div class="mv-divider-list">
                              ${x.points.map($=>this._renderPointRow(e,$,a,w,b,!1))}
                            </div>
                          </div>
                        `)}
                    </div>
                  `:m`
                    <div class="mv-divider-list">
                      ${u.map(x=>this._renderPointRow(e,x,a,w,b,!1))}
                    </div>
                  `}
      </div>
    `}_renderPointRow(e,t,n,a,r,s){let l=g(d,n),c=g(k,n),p=Q(t.mode),u=U(t.hour,t.minute),f=s?`${F(t.day_of_week,n)} ${u}`:u,y=N(t.mode,t.supply_airflow,t.extract_airflow,e.preset_airflows,n),b=this._deletingSlot===t.slot,w=this._draft!==null&&this._formAnchor===t.slot,v=this._confirm.is(t.slot);return m`
      <div class="mv-divider-item sc-point-row" data-slot=${t.slot}>
        <div class="sc-point-info">
          <span class="sc-point-swatch sc-seg-${p}" aria-hidden="true"></span>
          <span class="sc-point-time">${f}</span>
          <span class="sc-point-mode">${y}</span>
        </div>
        ${e.can_manage?m`
                <div class="sc-point-actions">
                  <button
                    type="button"
                    class="mv-chip sc-point-edit ${w?"is-active":""}"
                    aria-expanded=${w?"true":"false"}
                    aria-controls=${w?`${this._uid}-form-panel`:h}
                    aria-label=${_(d,n,"edit_point_aria",{time:f})}
                    ?disabled=${!a||r}
                    @click=${()=>this._openEditForm(t)}
                  >
                    <ha-icon icon="mdi:pencil-outline" aria-hidden="true"></ha-icon>
                  </button>
                  <button
                    type="button"
                    class="mv-chip sc-point-del"
                    aria-expanded=${v?"true":"false"}
                    aria-controls=${v?`${this._uid}-del-confirm-${t.slot}`:h}
                    aria-label=${_(d,n,"delete_point_aria",{time:f})}
                    aria-busy=${b?"true":h}
                    ?disabled=${!a||r}
                    @click=${()=>v?this._confirm.close(!1):this._openDeleteConfirm(t)}
                  >
                    <ha-icon icon="mdi:trash-can-outline" aria-hidden="true"></ha-icon>
                  </button>
                </div>
              `:h}
        ${v?m`
                <div
                  id="${this._uid}-del-confirm-${t.slot}"
                  class="mv-confirm-bar is-danger sc-point-delete-confirm"
                  role="region"
                  aria-label=${_(d,n,"delete_point_aria",{time:f})}
                  @keydown=${this._confirm.handleKeydown}
                >
                  <span>
                    ${_(d,n,"delete_confirm_prompt",{day:P(t.day_of_week,n),time:u})}
                  </span>
                  <div class="mv-confirm-actions">
                    <button
                      type="button"
                      class="mv-btn-secondary sc-delete-cancel-btn"
                      ?disabled=${b}
                      @click=${this._confirm.cancel}
                    >
                      <span>${c.cancel}</span>
                    </button>
                    <button
                      type="button"
                      class="mv-btn-primary"
                      data-delete-confirm
                      aria-busy=${b?"true":h}
                      ?disabled=${b||!a}
                      @click=${()=>{this._onDeletePoint(t)}}
                    >
                      <span>${l.delete_confirm_btn}</span>
                    </button>
                  </div>
                </div>
              `:h}
        ${w?this._renderScheduleFormFragment(e,n):h}
      </div>
    `}render(){let e=this._lang(),t=g(k,e),n=this._widget.data,a=!!n,r=Ae({loading:!this._widget.hass||this._widget.loading,hasData:a,error:this._widget.error,lang:e,skeletonHeights:[36,28,196,84],onRetry:()=>{this._widget.refresh()},emptyMessage:n&&!n.found?t.unit_not_found:null,emptyIcon:"mdi:calendar-clock"});if(r)return r;let s=n,l=g(d,e),c=Oe(s.points),p=A(s.today_day_of_week),u=s.synced_at===null&&c.length===0?l.subtitle_unsynced:_(d,e,"subtitle_count",{count:c.length,max:s.max_slots}),f=this._config.show_header===!1,y=Je(s,this._widget.hass),b=Xe(s,this._config,this._widget.hass),w=b==="no_ntp"?"clock_warning_no_ntp":b==="tz_mismatch"?"clock_warning_tz_mismatch":b==="clock_drift"?"clock_warning_clock_drift":null;return m`
      <ha-card>
        ${this._renderHeader(s,e)}
        <div class="mv-stack">
          ${f?h:m`<p class="sc-subtitle">${u}</p>`}

          ${Ce(this._widget.error,t.retry,()=>{this._widget.refresh()})}

          ${Y({role:"alert",politeness:"assertive",content:this._conflictDetected?m`
                  <div class="sc-conflict-bar">
                    <span class="sc-conflict-text">
                      <ha-icon icon="mdi:sync-alert" aria-hidden="true"></ha-icon>
                      <span>${l.conflict_recovery_notice}</span>
                    </span>
                    <button
                      type="button"
                      class="mv-btn-secondary"
                      data-action="resync"
                      ?disabled=${this._refreshing||!this._isEffectiveAvailable(s)}
                      @click=${()=>{this._onRefreshSchedule(!0)}}
                    >
                      <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
                      <span>${l.conflict_resync_btn}</span>
                    </button>
                  </div>
                `:this._actionError?$e(this._actionError,t.close,()=>{this._actionError=null},null):h})}

          ${y||w?m`
                  <div class="sc-status-notices" role="status" aria-live="polite">
                    ${y?D({severity:"info",icon:"mdi:hand-back-left-outline",title:l.manual_override_notice}):h}
                    ${w?D({severity:"warning",icon:"mdi:clock-alert-outline",title:l[w]}):h}
                  </div>
                `:h}

          ${!this._isEffectiveAvailable(s)&&f?!s.available&&s.initializing===!0&&s.gateway_connected!==!1?D({severity:"info",icon:"mdi:progress-clock",title:t.initializing,detail:t.initializing_detail}):D({severity:"warning",title:s.gateway_connected===!1?l.gateway_offline:l.unit_offline}):h}

          ${this._renderAdminActions(s,c.length,e)}
          ${this._renderTimeline(s,c,p,e)}
          ${this._renderDetailPane(s,c,p,e)}
          ${f?m`<p class="sc-subtitle sc-subtitle-footer">${u}</p>`:h}
        </div>
      </ha-card>
    `}};export{ot as MeltemScheduleCard};
