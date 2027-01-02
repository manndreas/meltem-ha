// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.
import{a as V,b as W,c as $,d as j,e as Y,f as X,g as J,i as P,j as Q,k as S}from"./chunk-H6AUQEEL.js";import{a as B,b as G}from"./chunk-OWWO5XDK.js";import{a as q}from"./chunk-H4JNQIMF.js";import{Aa as w,C as K,H,K as u,aa as x,b as M,c as l,f as d,g as I,ka as h,oa as F,p as C,pa as A,ra as g,s as N,t as D,ua as U,w as L,x as O,y as z,z as R}from"./chunk-W6QFGIZO.js";import{C as f,D as E,F as y,l as b}from"./chunk-25MXKWEI.js";var ae=["pairing_step_1","pairing_step_2","pairing_step_3","pairing_step_4"];function Z(r,n){return l`
    <div class="mv-pd-stepper-wrap">
      <div class="mv-pd-step-compact" role="status" aria-live="polite">
        <span class="mv-chip is-compact is-info">
          ${n.t("pairing_step_badge",{current:r,total:4})}
        </span>
        <div class="mv-pd-step-bars" aria-hidden="true">
          ${[1,2,3,4].map(i=>l`
              <span
                class="mv-pd-step-bar ${i===r?"is-active":i<r?"is-done":""}"
              ></span>
            `)}
        </div>
      </div>
      <ol class="mv-pd-stepper" aria-label=${n.t("pairing_dialog_title")}>
        ${ae.map((i,e)=>{let s=e+1,t=s<r;return l`
            <li class=${s===r?"mv-pd-step is-active":t?"mv-pd-step is-done":"mv-pd-step"} aria-current=${s===r?"step":d}>
              ${t?l`<ha-icon class="mv-pd-step-check" icon="mdi:check" aria-hidden="true"></ha-icon>`:d}
              <span>${n.t(i)}</span>
            </li>
          `})}
      </ol>
    </div>
  `}function ee(r){let{mode:n,codeInput:i,parsedCode:e,series:s,targetSlave:t,freeSlaves:a,advancedOpen:m,retryPowerCycleS:_,text:o}=r,p=e!==null&&!e.ok,c=e?.ok&&e.detectedSeries?e.detectedSeries==="m_wrg_ii"?o.t("pairing_series_ii"):o.t("pairing_series_s"):null;return l`
    <form class="mv-pd-body" @submit=${r.onSubmit}>
      <div class="mv-dialog-body mv-pd-scroll">
        ${_?w({severity:"warning",icon:"mdi:power-cycle",title:o.t("pairing_power_retry_s_title"),detail:o.t("pairing_power_retry_s_body")}):d}
        <div class="mv-pd-field">
          <span class="mv-pd-label" id="mv-pd-mode-label">${o.t("pairing_mode_label")}</span>
          <div
            class="mv-segmented mv-pd-mode-group"
            role="group"
            aria-labelledby="mv-pd-mode-label"
          >
            <button
              type="button"
              class="mv-seg-btn ${n==="p2p"?"is-active":""}"
              aria-pressed=${n==="p2p"?"true":"false"}
              @click=${()=>r.onSelectMode("p2p")}
            >
              <ha-icon icon="mdi:qrcode-scan" aria-hidden="true"></ha-icon>
              <span>${o.t("pairing_mode_p2p")}</span>
            </button>
            <button
              type="button"
              class="mv-seg-btn ${n==="broadcast"?"is-active":""}"
              aria-pressed=${n==="broadcast"?"true":"false"}
              @click=${()=>r.onSelectMode("broadcast")}
            >
              <ha-icon icon="mdi:broadcast" aria-hidden="true"></ha-icon>
              <span>${o.t("pairing_mode_broadcast")}</span>
            </button>
          </div>
          <p class="mv-pd-hint">
            ${o.t(n==="p2p"?"pairing_mode_p2p_hint":"pairing_mode_broadcast_hint")}
          </p>
        </div>

        ${n==="p2p"?l`
                <div class="mv-pd-field">
                  <label class="mv-pd-label" for="mv-pd-code">
                    ${o.t("pairing_code_label")}
                  </label>
                  <input
                    id="mv-pd-code"
                    class="mv-pd-input is-code"
                    type="text"
                    dir="ltr"
                    autocomplete="off"
                    autocorrect="off"
                    autocapitalize="off"
                    spellcheck="false"
                    enterkeyhint="next"
                    placeholder=${o.t("pairing_code_placeholder")}
                    .value=${C(i)}
                    aria-invalid=${p?"true":"false"}
                    aria-describedby=${e?"mv-pd-code-feedback":d}
                    @input=${v=>{r.onCodeInput(v.currentTarget.value)}}
                    @blur=${r.onCodeBlur}
                  />
                  ${g({content:e?l`
                          <div id="mv-pd-code-feedback" class="mv-pd-chip-row">
                            ${e.ok?l`
                                    <span class="mv-chip is-compact is-ok">
                                      <ha-icon icon="mdi:check-circle-outline" aria-hidden="true"></ha-icon>
                                      <span>
                                        ${c?o.t("pairing_code_valid_series",{series:c,code:e.appSetupCode}):o.t("pairing_code_valid_generic",{code:e.appSetupCode})}
                                      </span>
                                    </span>
                                  `:l`
                                    <span class="mv-chip is-compact is-error">
                                      <ha-icon icon="mdi:alert-circle-outline" aria-hidden="true"></ha-icon>
                                      <span>${o.t(j(e.errorCode))}</span>
                                    </span>
                                  `}
                          </div>
                        `:d,role:"status",politeness:"polite"})}
                </div>
              `:d}

        <button
          type="button"
          class="mv-btn-secondary mv-pd-advanced-btn"
          aria-expanded=${m?"true":"false"}
          aria-controls="mv-pd-advanced-panel"
          @click=${r.onToggleAdvanced}
        >
          <ha-icon icon="mdi:tune" aria-hidden="true"></ha-icon>
          <span>${o.t("pairing_advanced_toggle")}</span>
          <ha-icon
            class="mv-pd-chevron ${m?"is-open":""}"
            icon="mdi:chevron-down"
            aria-hidden="true"
          ></ha-icon>
        </button>

        ${m?l`
                <div id="mv-pd-advanced-panel" class="mv-pd-advanced-panel">
                  <div class="mv-pd-field">
                    <label class="mv-pd-label" for="mv-pd-series">
                      ${o.t("pairing_series_label")}
                    </label>
                    <select
                      id="mv-pd-series"
                      class="mv-select mv-pd-select"
                      .value=${s}
                      @change=${v=>{r.onSeriesChange(v.currentTarget.value)}}
                    >
                      <option value="auto" ?selected=${s==="auto"}>
                        ${o.t("pairing_series_auto")}
                      </option>
                      <option value="m_wrg_ii" ?selected=${s==="m_wrg_ii"}>
                        ${o.t("pairing_series_ii")}
                      </option>
                      <option value="m_wrg_s" ?selected=${s==="m_wrg_s"}>
                        ${o.t("pairing_series_s")}
                      </option>
                    </select>
                  </div>

                  <div class="mv-pd-field">
                    <label class="mv-pd-label" for="mv-pd-slave">
                      ${o.t("pairing_slave_label")}
                    </label>
                    <select
                      id="mv-pd-slave"
                      class="mv-select mv-pd-select"
                      .value=${t}
                      @change=${v=>{r.onTargetSlaveChange(v.currentTarget.value)}}
                    >
                      <option value="" ?selected=${t===""}>
                        ${o.t("pairing_slave_auto")}
                      </option>
                      ${a.map(v=>l`
                          <option
                            value=${String(v)}
                            ?selected=${t===String(v)}
                          >
                            ${o.t("pairing_slave_option",{address:o.common("unit_address",{slave:b(v,o.lang)})})}
                          </option>
                        `)}
                    </select>
                  </div>
                </div>
              `:d}
      </div>

      <div class="mv-dialog-actions mv-dialog-footer">
        <button type="button" class="mv-btn-secondary" @click=${r.onCancel}>
          ${o.common("cancel")}
        </button>
        <button type="submit" class="mv-btn-primary">
          <span>${o.t("pairing_next_btn")}</span>
          <ha-icon icon="mdi:arrow-right" aria-hidden="true"></ha-icon>
        </button>
      </div>
    </form>
  `}function ie(r){let{retryPowerCycleS:n,submitting:i,text:e}=r;return l`
    <div class="mv-pd-body">
      <div class="mv-dialog-body mv-pd-scroll">
        ${n?w({severity:"warning",icon:"mdi:power-cycle",title:e.t("pairing_power_retry_s_title"),detail:e.t("pairing_power_retry_s_body")}):l`
                <h2 class="mv-pd-subheading">${e.t("pairing_power_title")}</h2>
                <ol class="mv-pd-instructions">
                  <li>${e.t("pairing_power_step_1")}</li>
                  <li>${e.t("pairing_power_step_2")}</li>
                  <li>${e.t("pairing_power_step_3")}</li>
                </ol>
              `}
      </div>

      <div class="mv-dialog-actions mv-dialog-footer mv-pd-actions-split">
        <button
          type="button"
          class="mv-btn-secondary"
          ?disabled=${i}
          @click=${r.onBack}
        >
          <ha-icon icon="mdi:arrow-left" aria-hidden="true"></ha-icon>
          <span>${e.t("pairing_back_btn")}</span>
        </button>
        <button
          type="button"
          class="mv-btn-primary"
          ?disabled=${i}
          aria-busy=${i?"true":d}
          @click=${r.onStart}
        >
          <ha-icon icon="mdi:radio-tower" aria-hidden="true"></ha-icon>
          <span>
            ${e.t(i?"pairing_starting":"pairing_start_btn")}
          </span>
        </button>
      </div>
    </div>
  `}function k(r,n){if(r.status==="verifying")return n.t("pairing_verifying_detail");if(r.series_choice==="auto"||r.total_passes>1)return r.current_pass>=2?n.t("pairing_pass_auto_s"):n.t("pairing_pass_auto_ii");let i=r.series_choice==="m_wrg_s"?n.t("pairing_series_s"):n.t("pairing_series_ii");return n.t("pairing_pass_single",{series:i})}function te(r){let{pairing:n,serverNowMs:i,submitting:e,activeCloseNotice:s,text:t}=r,a=n?n.status:"running",m=h(n),_=J(a),o=t.t(X(a)),p=n?Q(n,i):null,c=a==="failed"&&n?.error_code==="power_cycle_retry_s";return l`
    <div class="mv-pd-body">
      <div class="mv-dialog-body mv-pd-scroll">
        <div class="mv-pd-status-row">
          <span class="mv-chip${A(_)}">
            <ha-icon
              icon=${m?"mdi:radio-tower":a==="failed"?"mdi:alert-circle-outline":"mdi:cancel"}
              aria-hidden="true"
            ></ha-icon>
            <span>${o}</span>
          </span>
          ${p?.remainingSeconds!==null&&p?.remainingSeconds!==void 0?l`
                  <span class="mv-pd-countdown">
                    ${t.t("pairing_countdown",{seconds:b(p.remainingSeconds,t.lang)})}
                  </span>
                `:d}
        </div>

        ${g({content:m&&n?l`<p class="mv-pd-hint">${k(n,t)}</p>`:d,role:"status",politeness:"polite"})}

        ${m&&n?p?.progressValue!==null&&p?.progressValue!==void 0?l`
                  <progress
                    max=${p.progressMax}
                    value=${p.progressValue}
                    aria-label=${k(n,t)}
                  ></progress>
                `:l`<progress aria-label=${k(n,t)}></progress>`:d}

        ${g({content:a==="failed"&&n?w({severity:"error",icon:"mdi:alert-circle-outline",title:t.t("pairing_status_failed"),detail:Y(n.error_code,t.lang),role:null}):d,role:"alert",politeness:"assertive"})}
      </div>

      <div class="mv-dialog-actions mv-dialog-footer mv-pd-actions-split">
        ${m?l`
                <button
                  type="button"
                  class="mv-btn-secondary is-danger"
                  data-action="cancel-pairing"
                  ?disabled=${e}
                  aria-busy=${e?"true":d}
                  aria-describedby=${s?"mv-pd-active-notice":d}
                  @click=${r.onCancelPairing}
                >
                  <ha-icon icon="mdi:stop-circle-outline" aria-hidden="true"></ha-icon>
                  <span>
                    ${t.t(e?"pairing_cancelling":"pairing_cancel_btn")}
                  </span>
                </button>
                <button
                  type="button"
                  class="mv-btn-secondary"
                  data-action="minimize"
                  @click=${r.onMinimize}
                >
                  <ha-icon icon="mdi:window-minimize" aria-hidden="true"></ha-icon>
                  <span>${t.t("pairing_minimize_btn")}</span>
                </button>
              `:l`
                <button
                  type="button"
                  class="mv-btn-secondary"
                  data-action="start-over"
                  @click=${r.onStartOver}
                >
                  <ha-icon icon="mdi:restart" aria-hidden="true"></ha-icon>
                  <span>${t.t("pairing_start_over_btn")}</span>
                </button>
                <button
                  type="button"
                  class="mv-btn-primary"
                  data-action="retry"
                  @click=${r.onRetry}
                >
                  <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
                  <span>
                    ${t.t(c?"pairing_retry_s_btn":"pairing_retry_btn")}
                  </span>
                </button>
              `}
      </div>
    </div>
  `}function ne(r){let{pairing:n,unitName:i,nameTouched:e,unitProfile:s,submitting:t,text:a}=r,m=typeof n?.slave=="number"?a.common("unit_address",{slave:b(n.slave,a.lang)}):"",_=n?.detected_series==="m_wrg_ii"?a.t("pairing_series_ii"):n?.detected_series==="m_wrg_s"?a.t("pairing_series_s"):null,o=S(n?.detected_series),p=e&&!i.trim();return l`
    <form class="mv-pd-body" @submit=${r.onSubmit}>
      <div class="mv-dialog-body mv-pd-scroll">
        <h2 class="mv-pd-subheading">
          ${a.t("pairing_finish_title",{address:m})}
        </h2>

        <div class="mv-pd-chip-row">
          ${_?l`
                  <span class="mv-chip is-compact is-ok">
                    <ha-icon icon="mdi:check-circle-outline" aria-hidden="true"></ha-icon>
                    <span>${a.t("pairing_finish_meta_series",{series:_})}</span>
                  </span>
                `:d}
          ${typeof n?.sw_version=="number"?l`
                  <span class="mv-chip is-compact">
                    <ha-icon icon="mdi:chip" aria-hidden="true"></ha-icon>
                    <span>
                      ${a.t("pairing_finish_meta_fw",{version:n.sw_build_date?`${n.sw_version} (${n.sw_build_date})`:String(n.sw_version)})}
                    </span>
                  </span>
                `:d}
        </div>

        <div class="mv-pd-field">
          <label class="mv-pd-label" for="mv-pd-name">
            ${a.t("pairing_finish_name_label")}
          </label>
          <input
            id="mv-pd-name"
            class="mv-pd-input"
            type="text"
            required
            maxlength="128"
            enterkeyhint="done"
            placeholder=${a.t("pairing_finish_name_placeholder")}
            .value=${C(i)}
            aria-invalid=${p?"true":"false"}
            aria-describedby=${p?"mv-pd-name-err":d}
            @input=${c=>{r.onUnitNameInput(c.currentTarget.value)}}
            @blur=${r.onUnitNameBlur}
          />
          ${g({content:p?l`
                  <span id="mv-pd-name-err" class="mv-chip is-compact is-error">
                    <ha-icon icon="mdi:alert-circle-outline" aria-hidden="true"></ha-icon>
                    <span>${a.t("pairing_finish_name_required")}</span>
                  </span>
                `:d,role:"alert",politeness:"assertive"})}
        </div>

        <div class="mv-pd-field">
          <label class="mv-pd-label" for="mv-pd-profile">
            ${a.t("pairing_finish_profile_label")}
          </label>
          <select
            id="mv-pd-profile"
            class="mv-select mv-pd-select"
            .value=${s}
            ?disabled=${t}
            @change=${c=>{r.onUnitProfileChange(c.currentTarget.value)}}
          >
            ${o.map(c=>l`
                <option value=${c.value} ?selected=${s===c.value}>
                  ${c.label}
                </option>
              `)}
          </select>
        </div>
      </div>

      <div class="mv-dialog-actions mv-dialog-footer mv-pd-actions-split">
        <button
          type="button"
          class="mv-btn-secondary is-danger"
          ?disabled=${t}
          aria-busy=${t?"true":d}
          @click=${r.onUndo}
        >
          <ha-icon icon="mdi:undo-variant" aria-hidden="true"></ha-icon>
          <span>
            ${a.t(t?"pairing_finish_undoing":"pairing_finish_undo_btn")}
          </span>
        </button>
        <button
          type="submit"
          class="mv-btn-primary"
          ?disabled=${t}
          aria-busy=${t?"true":d}
        >
          <ha-icon icon="mdi:plus-circle-outline" aria-hidden="true"></ha-icon>
          <span>
            ${a.t(t?"pairing_finish_adding":"pairing_finish_add_btn")}
          </span>
        </button>
      </div>
    </form>
  `}var re=1e3,se=M`
  :host {
    display: contents;
  }

  dialog.mv-pd-dialog {
    --mv-dialog-max-width: 520px;
  }

  .mv-pd-surface {
    container-type: inline-size;
    --mv-dialog-gap: 14px;
  }

  .mv-pd-head-stack {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    width: 100%;
    gap: var(--mv-dialog-gap, 14px);
    min-width: 0;
  }

  .mv-pd-live-stack {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .mv-pd-live-stack > .mv-live-region:not(.is-empty) {
    margin-block-start: 6px;
  }

  .mv-pd-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-width: 0;
  }

  .mv-pd-title-wrap {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    flex: 1 1 auto;
  }

  .mv-pd-title {
    margin: 0;
    font-size: var(--mv-font-xl);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .mv-pd-close-btn {
    flex-shrink: 0;
    min-width: 36px;
    min-height: 36px;
  }

  .mv-pd-stepper-wrap {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .mv-pd-step-compact {
    display: none;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    width: 100%;
  }

  .mv-pd-step-compact > span {
    white-space: nowrap;
    flex-shrink: 0;
  }

  .mv-pd-step-bars {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 4px;
    flex: 1 1 80px;
  }

  .mv-pd-step-bar {
    box-sizing: border-box;
    height: 4px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-recessed);
  }

  .mv-pd-step-bar.is-active {
    background: var(--mv-primary-accent);
  }

  .mv-pd-step-bar.is-done {
    background: var(--mv-recovery-accent);
  }

  .mv-pd-stepper {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 6px;
    list-style: none;
    margin: 0;
    padding: 0;
    min-width: 0;
  }

  .mv-pd-step {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    text-align: center;
    min-width: 0;
    padding: 6px 6px;
    border-radius: var(--mv-radius-s);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color, #212121);
    font-size: var(--mv-font-s);
    font-weight: 500;
    line-height: 1.25;
    overflow-wrap: anywhere;
  }

  .mv-pd-step-check {
    --mdc-icon-size: 14px;
    flex-shrink: 0;
  }

  .mv-pd-step.is-active {
    border-color: var(--mv-primary-accent);
    background: var(--mv-active-fill);
    font-weight: 600;
  }

  .mv-pd-step.is-done {
    border-color: var(--mv-recovery-accent);
    background: var(--mv-tint-ok);
  }

  @container (max-width: 380px) {
    .mv-pd-step-compact {
      display: flex;
    }

    .mv-pd-stepper {
      display: none;
    }
  }

  @media (max-height: 520px) {
    .mv-pd-surface {
      --mv-dialog-gap: 8px;
    }

    .mv-pd-step-compact {
      display: flex;
    }

    .mv-pd-stepper {
      display: none;
    }
  }

  .mv-pd-body {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: var(--mv-dialog-gap, 12px);
    min-width: 0;
    overflow: hidden;
  }

  .mv-pd-scroll {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
    padding-inline-end: 2px;
  }

  .mv-pd-field {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
  }

  .mv-pd-label {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color, #212121);
  }

  .mv-pd-hint {
    margin: 0;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .mv-pd-input {
    box-sizing: border-box;
    width: 100%;
    min-height: 40px;
    padding: 8px 10px;
    border-radius: var(--mv-radius-s);
    border: 1px solid var(--mv-control-border);
    background: var(--mv-surface-card);
    color: var(--primary-text-color, #212121);
    font: inherit;
    font-size: max(1rem, var(--mv-font-m));
    line-height: 1.3;
  }

  .mv-pd-input.is-code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }

  .mv-pd-input[aria-invalid="true"] {
    border-color: var(--mv-error-accent);
  }

  .mv-pd-select {
    width: 100%;
    min-height: 40px;
    font-size: max(1rem, var(--mv-font-m));
  }

  .mv-pd-mode-group {
    width: 100%;
  }

  .mv-pd-mode-group .mv-seg-btn {
    flex: 1 1 0;
    min-height: 36px;
  }

  .mv-pd-advanced-btn {
    align-self: flex-start;
  }

  .mv-pd-advanced-panel {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 10px 12px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-tonal);
  }

  .mv-pd-chevron {
    transition: transform var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-pd-chevron.is-open {
    transform: rotate(180deg);
  }

  .mv-pd-instructions {
    margin: 0;
    padding-inline-start: 20px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--primary-text-color, #212121);
  }

  .mv-pd-subheading {
    margin: 0;
    font-size: var(--mv-font-l);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
  }

  .mv-pd-status-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
  }

  .mv-pd-countdown {
    font-size: var(--mv-font-m);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
  }

  .mv-pd-chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  progress {
    --mv-pd-indet-size: 30%;
    --mv-pd-indet-dur: 1.5s;
    appearance: none;
    display: block;
    width: 100%;
    height: 8px;
    border: 0 solid;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-recessed);
    overflow: clip;
    container-type: inline-size;
  }

  progress:indeterminate {
    --mv-pd-progress-anim: mv-pd-indeterminate var(--mv-pd-indet-dur) infinite linear;
  }

  progress:dir(rtl):indeterminate,
  :host(:dir(rtl)) progress:indeterminate {
    --mv-pd-progress-anim: mv-pd-indeterminate var(--mv-pd-indet-dur) infinite linear reverse;
  }

  progress::-webkit-progress-bar {
    background: transparent;
  }

  progress::-webkit-progress-value {
    background: var(--mv-primary-accent);
    border-radius: var(--mv-radius-pill);
    transition: inline-size 0.3s;
    animation: var(--mv-pd-progress-anim, none);
  }

  progress::-moz-progress-bar {
    background: var(--mv-primary-accent);
    border-radius: var(--mv-radius-pill);
    transition: inline-size 0.3s;
    animation: var(--mv-pd-progress-anim, none);
  }

  @keyframes mv-pd-indeterminate {
    from,
    to {
      inline-size: var(--mv-pd-indet-size);
      margin-inline-end: auto;
    }
    from {
      translate: -100%;
    }
    to {
      translate: 100cqi;
    }
  }

  .mv-pd-actions-split {
    justify-content: space-between;
  }

  :host(:dir(rtl)) ha-icon[icon="mdi:arrow-right"],
  :host(:dir(rtl)) ha-icon[icon="mdi:arrow-left"] {
    transform: scaleX(-1);
  }

  @media (pointer: coarse) {
    .mv-pd-input,
    .mv-pd-select {
      min-height: 44px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-pd-chevron {
      transition: none;
    }

    progress {
      --mv-pd-indet-dur: 10s;
    }

    progress::-webkit-progress-value {
      transition: none;
    }

    progress::-moz-progress-bar {
      transition: none;
    }
  }

  @media (forced-colors: active) {
    .mv-pd-step {
      border: 1px dashed CanvasText;
      background: Canvas;
      color: CanvasText;
    }

    .mv-pd-step.is-done {
      border: 2px solid CanvasText;
      background: Canvas;
      color: CanvasText;
      font-weight: 600;
    }

    .mv-pd-step.is-active {
      forced-color-adjust: none;
      border: 2px solid Highlight;
      background: Highlight;
      color: HighlightText;
      box-shadow: none;
    }

    .mv-pd-step-bar {
      height: 6px;
      border: 1px solid CanvasText;
      background: Canvas;
    }

    .mv-pd-step-bar.is-done,
    .mv-pd-step-bar.is-active {
      forced-color-adjust: none;
      border-color: Highlight;
      background: Highlight;
    }

    .mv-pd-input {
      background: Canvas;
      color: CanvasText;
      border-color: ButtonBorder;
    }

    .mv-pd-input[aria-invalid="true"] {
      border: 2px dashed CanvasText;
    }

    progress {
      background: Canvas;
      border: 1px solid CanvasText;
    }

    progress::-webkit-progress-value {
      forced-color-adjust: none;
      background: Highlight;
    }

    progress::-moz-progress-bar {
      forced-color-adjust: none;
      background: Highlight;
    }
  }
`,T=class extends I{constructor(){super();this._wasOpen=!1;this._wasActive=!1;this._suppressCloseEvent=!1;this._boundLightDismissDialog=null;this._unbindLightDismiss=null;this._lastSyncedSlave=null;this._lastSyncedSeries=null;this._acknowledgedFailureKey=null;this._onCountdownTick=()=>{this._nowMs=Date.now()};this.hass=null,this.entryId=null,this.lang="en",this.pairing=null,this.freeSlaves=[],this.serverClockOffsetMs=0,this.open=!1,this._step=1,this._mode="p2p",this._codeInput="",this._codeTouched=!1,this._series="auto",this._targetSlave="",this._advancedOpen=!1,this._retryPowerCycleS=!1,this._submitting=!1,this._actionError=null,this._activeCloseNotice=!1,this._unitName="",this._nameTouched=!1,this._unitProfile="ii_plain",this._nowMs=Date.now(),this._countdownTicker=new F(this)}static{this.styles=[L,O,R,z,K,N,D,q,G,se]}static{this.properties={hass:{attribute:!1},entryId:{type:String},lang:{type:String},pairing:{attribute:!1},freeSlaves:{attribute:!1},serverClockOffsetMs:{type:Number},open:{type:Boolean},_step:{state:!0},_mode:{state:!0},_codeInput:{state:!0},_codeTouched:{state:!0},_series:{state:!0},_targetSlave:{state:!0},_advancedOpen:{state:!0},_retryPowerCycleS:{state:!0},_submitting:{state:!0},_actionError:{state:!0},_activeCloseNotice:{state:!0},_unitName:{state:!0},_nameTouched:{state:!0},_unitProfile:{state:!0},_nowMs:{state:!0}}}disconnectedCallback(){super.disconnectedCallback(),this._countdownTicker.stop(),this._detachLightDismiss();let i=this._dialogEl;if(i?.open){this._suppressCloseEvent=!0;try{i.close()}finally{this._suppressCloseEvent=!1}}this._wasOpen=!1}_isLightDismissBlocked(){return h(this.pairing)||this._submitting||this.pairing?.status==="awaiting_completion"}_detachLightDismiss(){this._unbindLightDismiss?.(),this._unbindLightDismiss=null,this._boundLightDismissDialog=null}_syncLightDismiss(i){i!==this._boundLightDismissDialog&&(this._detachLightDismiss(),i&&(this._boundLightDismissDialog=i,this._unbindLightDismiss=B(i,()=>this._requestCloseDialog(),{canDismiss:()=>!this._isLightDismissBlocked(),manageAttribute:!1})))}get _dialogEl(){return this.shadowRoot?.querySelector("dialog.mv-pd-dialog")??null}_t(i,e){return x(V,this.lang,i,e)}_common(i,e){return x(H,this.lang,i,e)}_serverNowMs(){return this._nowMs+(Number.isFinite(this.serverClockOffsetMs)?this.serverClockOffsetMs:0)}_syncProfileForSeries(i){let e=S(i);e.some(s=>s.value===this._unitProfile)||(this._unitProfile=e[0].value)}_hydrateFromPairing(i){i.mode&&(this._mode=i.mode),i.series_choice&&(this._series=i.series_choice)}_syncStepFromPairing(i){let e=this.pairing;if(!e){i&&this._resetForFreshStart();return}if(e.status==="running"||e.status==="verifying"){this._hydrateFromPairing(e),this._acknowledgedFailureKey=null,this._step=3,this._activeCloseNotice=!1,this._nowMs=Date.now();return}if(e.status==="awaiting_completion"){this._hydrateFromPairing(e),this._acknowledgedFailureKey=null,this._step=4,this._activeCloseNotice=!1;let s=e.detected_series??"";(e.slave!==this._lastSyncedSlave||s!==this._lastSyncedSeries)&&(this._lastSyncedSlave=e.slave,this._lastSyncedSeries=s,this._syncProfileForSeries(e.detected_series),this._nameTouched=!1);return}if(e.status==="failed"){this._hydrateFromPairing(e);let s=P(e);if(i){if(s!==null&&s!==this._acknowledgedFailureKey){this._step=3,this._actionError=null,this._activeCloseNotice=!1;return}this._resetForFreshStart();return}this._step===3&&(this._activeCloseNotice=!1);return}if(i){this._resetForFreshStart();return}this._step===3&&e.status==="cancelled"&&(this._activeCloseNotice=!1)}_resetForFreshStart(){this._step=1,this._mode="p2p",this._codeInput="",this._codeTouched=!1,this._series="auto",this._targetSlave="",this._advancedOpen=!1,this._retryPowerCycleS=!1,this._actionError=null,this._activeCloseNotice=!1,this._unitName="",this._nameTouched=!1,this._unitProfile="ii_plain",this._lastSyncedSlave=null,this._lastSyncedSeries=null}willUpdate(i){let e=i.has("open")&&this.open&&!this._wasOpen;(e||this.open&&i.has("pairing"))&&this._syncStepFromPairing(e)}_focusCurrentStep(){let i=this.shadowRoot;if(!i||!this.open||!this._dialogEl?.open)return;let e=this._step===1?this._mode==="p2p"?"#mv-pd-code":".mv-pd-mode-group .mv-seg-btn.is-active":this._step===2?".mv-dialog-actions .mv-btn-primary":this._step===3?h(this.pairing)?'.mv-dialog-actions [data-action="minimize"]':".mv-dialog-actions .mv-btn-primary":"#mv-pd-name";i.querySelector(e)?.focus()}updated(i){let e=this._dialogEl;this._syncLightDismiss(e);let s=!1;e&&(this.open&&!e.open&&e.isConnected?(this._wasOpen=!0,e.showModal(),s=!0):!this.open&&e.open&&(this._wasOpen=!1,e.close())),this.open&&this.pairing?.status==="running"?this._countdownTicker.ensure(this._onCountdownTick,re,{pauseWhenHidden:!0,onVisible:this._onCountdownTick}):this._countdownTicker.stop();let t=h(this.pairing),a=this._wasActive&&!t;this._wasActive=t,this.open&&(s||i.has("_step")||this._step===3&&a&&!this.shadowRoot?.activeElement)&&this._focusCurrentStep()}_requestCloseDialog(){let i=this._dialogEl;i?.open&&(typeof i.requestClose=="function"?i.requestClose():i.close())}_minimizeDialog(){this._activeCloseNotice=!1;let i=this._dialogEl;i?.open&&i.close()}_onDialogCancel(i){(h(this.pairing)||this._submitting)&&(i.preventDefault(),this._activeCloseNotice=!0)}_onDialogClose(){let i=this._dialogEl;i&&(i.returnValue=""),this._wasOpen=!1,this._activeCloseNotice=!1,this._suppressCloseEvent||this._notifyClosed()}_notifyClosed(){this.dispatchEvent(new CustomEvent("mv-pairing-close",{bubbles:!0,composed:!0}))}_notifyRefresh(){this.dispatchEvent(new CustomEvent("mv-pairing-refresh",{bubbles:!0,composed:!0}))}_parsedCode(){return this._mode!=="p2p"?null:this._codeInput.trim()?$(this._codeInput):this._codeTouched?{ok:!1,errorCode:"empty"}:null}_handleStep1Submit(i){if(i.preventDefault(),this._actionError=null,this._mode==="p2p"&&(this._codeTouched=!0,!$(this._codeInput).ok)){this.shadowRoot?.querySelector("#mv-pd-code")?.focus();return}this._series!=="m_wrg_s"&&(this._retryPowerCycleS=!1),this._step=2}async _startPairing(){if(!this.hass||this._submitting)return;this._submitting=!0,this._actionError=null,this._activeCloseNotice=!1;let i={type:y.startUnitPairing,mode:this._mode,series:this._series,language:this.lang};if(this.entryId&&(i.entry_id=this.entryId),this._mode==="p2p"){let e=W(this._codeInput);e&&(i.pairing_code=e)}if(this._targetSlave){let e=Number.parseInt(this._targetSlave,10);Number.isInteger(e)&&(i.target_slave=e)}try{let e=await this.hass.callWS(i);if(!this.isConnected)return;this.pairing=e,this._acknowledgedFailureKey=null,this._retryPowerCycleS=!1,this._nowMs=Date.now(),this._step=e.status==="awaiting_completion"?4:3,this._notifyRefresh()}catch(e){if(!this.isConnected)return;let s=f(e,void 0,this.lang);this._actionError=s,u(s,{kind:"error",host:this,lang:this.lang})}finally{this._submitting=!1,h(this.pairing)||(this._activeCloseNotice=!1)}}async _cancelPairing(){if(!this.hass||this._submitting)return;this._submitting=!0,this._actionError=null;let i={type:y.cancelUnitPairing,language:this.lang};this.entryId&&(i.entry_id=this.entryId);try{let e=await this.hass.callWS(i);if(!this.isConnected)return;this.pairing=e,this._activeCloseNotice=!1,u(this._t("pairing_toast_cancelled"),{kind:"info",host:this,lang:this.lang}),this._notifyRefresh()}catch(e){if(!this.isConnected)return;let s=f(e,void 0,this.lang);this._actionError=s,u(s,{kind:"error",host:this,lang:this.lang})}finally{this._submitting=!1}}_handleStartOver(){let i=P(this.pairing);i!==null&&(this._acknowledgedFailureKey=i,this.dispatchEvent(new CustomEvent("mv-pairing-failure-acknowledged",{bubbles:!0,composed:!0,detail:{failureKey:i}}))),this._resetForFreshStart()}_handleRetry(){this._actionError=null;let i=this.pairing,e=i?.mode??this._mode;if(this._mode=e,i?.error_code==="power_cycle_retry_s"?(this._series="m_wrg_s",this._retryPowerCycleS=!0):(i?.series_choice&&(this._series=i.series_choice),this._retryPowerCycleS=!1),e==="p2p"&&this._parsedCode()?.ok!==!0){this._codeTouched=!1,this._step=1;return}this._step=2}async _handleStep4Submit(i){i.preventDefault(),this._nameTouched=!0;let e=this._unitName.trim();if(!e){this.shadowRoot?.querySelector("#mv-pd-name")?.focus();return}if(!this.hass||this._submitting)return;this._submitting=!0,this._actionError=null;let s={type:y.completeUnitPairing,name:e,profile:this._unitProfile,language:this.lang};this.entryId&&(s.entry_id=this.entryId);try{let t=await this.hass.callWS(s);if(!this.isConnected)return;u(this._t("pairing_toast_added",{unit:t.name||e}),{kind:"success",host:this,lang:this.lang}),this.dispatchEvent(new CustomEvent("mv-pairing-completed",{bubbles:!0,composed:!0,detail:{unitKey:t.unit_key,slave:t.slave,name:t.name||e,reloading:t.reloading}})),this._minimizeDialog()}catch(t){if(!this.isConnected)return;let a=f(t,void 0,this.lang);this._actionError=a,u(a,{kind:"error",host:this,lang:this.lang})}finally{this._submitting=!1}}async _undoPairing(){let i=this.pairing?.slave;if(!this.hass||this._submitting||typeof i!="number")return;this._submitting=!0,this._actionError=null;let e={type:y.unbindUnit,slave:i,remove_from_ha:!1,language:this.lang};this.entryId&&(e.entry_id=this.entryId);try{if(await this.hass.callWS(e),!this.isConnected)return;u(this._t("pairing_toast_undone"),{kind:"info",host:this,lang:this.lang}),this.dispatchEvent(new CustomEvent("mv-pairing-undone",{bubbles:!0,composed:!0})),this._minimizeDialog()}catch(s){if(!this.isConnected)return;let t=f(s,void 0,this.lang);this._actionError=t,u(t,{kind:"error",host:this,lang:this.lang})}finally{this._submitting=!1}}_textHelper(){return{lang:this.lang,t:(i,e)=>this._t(i,e),common:(i,e)=>this._common(i,e)}}render(){let i=h(this.pairing),e=this._isLightDismissBlocked(),s=i||this.pairing?.status==="awaiting_completion",t=this._textHelper();return l`
      <dialog
        class="mv-dialog mv-pd-dialog"
        closedby=${e?"none":"any"}
        aria-labelledby="mv-pd-title"
        @cancel=${a=>this._onDialogCancel(a)}
        @close=${()=>this._onDialogClose()}
      >
        <div class="mv-dialog-surface mv-pd-surface">
          <div class="mv-dialog-header mv-pd-head-stack">
            <div class="mv-pd-header">
              <div class="mv-pd-title-wrap">
                <span class="mv-icon-badge" aria-hidden="true">
                  <ha-icon icon="mdi:radio-tower" aria-hidden="true"></ha-icon>
                </span>
                <h1 id="mv-pd-title" class="mv-pd-title">${this._t("pairing_dialog_title")}</h1>
              </div>
              <button
                type="button"
                class="mv-icon-btn mv-pd-close-btn"
                aria-label=${i?this._t("pairing_minimize_btn"):this._common("close")}
                @click=${()=>s?this._minimizeDialog():this._requestCloseDialog()}
              >
                <ha-icon
                  icon=${i?"mdi:window-minimize":"mdi:close"}
                  aria-hidden="true"
                ></ha-icon>
              </button>
            </div>

            ${Z(this._step,t)}

            <div class="mv-pd-live-stack">
              ${g({content:this._actionError?U(this._actionError,this._common("close"),()=>{this._actionError=null},null):d,role:"alert",politeness:"assertive"})}
              ${g({content:this._activeCloseNotice&&(i||this._submitting)?l`
                        <p id="mv-pd-active-notice" class="mv-pd-hint">
                          ${this._t("pairing_active_close_notice")}
                        </p>
                      `:d,role:"status",politeness:"polite"})}
            </div>
          </div>

          ${this._step===1?ee({mode:this._mode,codeInput:this._codeInput,parsedCode:this._parsedCode(),series:this._series,targetSlave:this._targetSlave,freeSlaves:this.freeSlaves,advancedOpen:this._advancedOpen,retryPowerCycleS:this._retryPowerCycleS,text:t,onSubmit:a=>this._handleStep1Submit(a),onSelectMode:a=>{this._mode=a,this._actionError=null},onCodeInput:a=>{this._codeInput=a},onCodeBlur:()=>{this._codeTouched=!0},onToggleAdvanced:()=>{this._advancedOpen=!this._advancedOpen},onSeriesChange:a=>{this._series=a},onTargetSlaveChange:a=>{this._targetSlave=a},onCancel:()=>this._requestCloseDialog()}):this._step===2?ie({retryPowerCycleS:this._retryPowerCycleS,submitting:this._submitting,text:t,onBack:()=>{this._step=1},onStart:()=>{this._startPairing()}}):this._step===3?te({pairing:this.pairing,serverNowMs:this._serverNowMs(),submitting:this._submitting,activeCloseNotice:this._activeCloseNotice,text:t,onCancelPairing:()=>{this._cancelPairing()},onMinimize:()=>this._minimizeDialog(),onStartOver:()=>this._handleStartOver(),onRetry:()=>this._handleRetry()}):ne({pairing:this.pairing,unitName:this._unitName,nameTouched:this._nameTouched,unitProfile:this._unitProfile,submitting:this._submitting,text:t,onSubmit:a=>{this._handleStep4Submit(a)},onUnitNameInput:a=>{this._unitName=a},onUnitNameBlur:()=>{this._nameTouched=!0},onUnitProfileChange:a=>{this._unitProfile=a},onUndo:()=>{this._undoPairing()}})}
        </div>
      </dialog>
    `}};E("mv-pairing-dialog",T);export{T as MeltemPairingDialog};
