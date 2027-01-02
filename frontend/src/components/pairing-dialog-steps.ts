/**
 * Pure step templates and stepper indicator for `<mv-pairing-dialog>`.
 */

import { html, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";

import { chipToneClass, renderAlertRow, renderLiveRegion } from "../cards/chrome.ts";
import {
  isPairingActive,
  type ParsedPairingCodeResult,
  pairingCodeErrorLabelKey,
  pairingCountdown,
  pairingErrorMessage,
  pairingProfileOptions,
  pairingStatusLabelKey,
  pairingStatusTone,
} from "../cards/integration_settings/gateway-pairing-logic.ts";
import type { CommonUiI18nKey } from "../generated/i18n/common.ts";
import type { IntegrationSettingsCardI18nKey } from "../generated/i18n/integration_settings.ts";
import type {
  GatewayPairingPayload,
  PairingModeKind,
  PairingSeriesKind,
} from "../generated/ws_types.ts";
import { formatInteger } from "../shared/format.ts";

export type WizardStep = 1 | 2 | 3 | 4;

const _STEP_KEYS: readonly IntegrationSettingsCardI18nKey[] = [
  "pairing_step_1",
  "pairing_step_2",
  "pairing_step_3",
  "pairing_step_4",
];

export interface PairingTextHelper {
  readonly lang: string;
  t(key: IntegrationSettingsCardI18nKey, vars?: Record<string, string | number>): string;
  common(key: CommonUiI18nKey, vars?: Record<string, string | number>): string;
}

export interface PairingStep1Options {
  readonly mode: PairingModeKind;
  readonly codeInput: string;
  readonly parsedCode: ParsedPairingCodeResult | null;
  readonly series: PairingSeriesKind;
  readonly targetSlave: string;
  readonly freeSlaves: readonly number[];
  readonly advancedOpen: boolean;
  readonly retryPowerCycleS: boolean;
  readonly text: PairingTextHelper;
  readonly onSubmit: (ev: Event) => void;
  readonly onSelectMode: (mode: PairingModeKind) => void;
  readonly onCodeInput: (value: string) => void;
  readonly onCodeBlur: () => void;
  readonly onToggleAdvanced: () => void;
  readonly onSeriesChange: (series: PairingSeriesKind) => void;
  readonly onTargetSlaveChange: (slave: string) => void;
  readonly onCancel: () => void;
}

export interface PairingStep2Options {
  readonly retryPowerCycleS: boolean;
  readonly submitting: boolean;
  readonly text: PairingTextHelper;
  readonly onBack: () => void;
  readonly onStart: () => void;
}

export interface PairingStep3Options {
  readonly pairing: GatewayPairingPayload | null;
  readonly serverNowMs: number;
  readonly submitting: boolean;
  readonly activeCloseNotice: boolean;
  readonly text: PairingTextHelper;
  readonly onCancelPairing: () => void;
  readonly onMinimize: () => void;
  readonly onStartOver: () => void;
  readonly onRetry: () => void;
}

export interface PairingStep4Options {
  readonly pairing: GatewayPairingPayload | null;
  readonly unitName: string;
  readonly nameTouched: boolean;
  readonly unitProfile: string;
  readonly submitting: boolean;
  readonly text: PairingTextHelper;
  readonly onSubmit: (ev: Event) => void;
  readonly onUnitNameInput: (value: string) => void;
  readonly onUnitNameBlur: () => void;
  readonly onUnitProfileChange: (value: string) => void;
  readonly onUndo: () => void;
}

export function renderPairingStepper(step: WizardStep, text: PairingTextHelper): TemplateResult {
  return html`
    <div class="mv-pd-stepper-wrap">
      <div class="mv-pd-step-compact" role="status" aria-live="polite">
        <span class="mv-chip is-compact is-info">
          ${text.t("pairing_step_badge", { current: step, total: 4 })}
        </span>
        <div class="mv-pd-step-bars" aria-hidden="true">
          ${([1, 2, 3, 4] as const).map(
            (idx) => html`
              <span
                class="mv-pd-step-bar ${idx === step ? "is-active" : idx < step ? "is-done" : ""}"
              ></span>
            `,
          )}
        </div>
      </div>
      <ol class="mv-pd-stepper" aria-label=${text.t("pairing_dialog_title")}>
        ${_STEP_KEYS.map((key, i) => {
          const stepNum = (i + 1) as WizardStep;
          const isDone = stepNum < step;
          const cls =
            stepNum === step
              ? "mv-pd-step is-active"
              : isDone
                ? "mv-pd-step is-done"
                : "mv-pd-step";
          return html`
            <li class=${cls} aria-current=${stepNum === step ? "step" : nothing}>
              ${
                isDone
                  ? html`<ha-icon class="mv-pd-step-check" icon="mdi:check" aria-hidden="true"></ha-icon>`
                  : nothing
              }
              <span>${text.t(key)}</span>
            </li>
          `;
        })}
      </ol>
    </div>
  `;
}

export function renderPairingStep1(opts: PairingStep1Options): TemplateResult {
  const {
    mode,
    codeInput,
    parsedCode: parsed,
    series,
    targetSlave,
    freeSlaves,
    advancedOpen,
    retryPowerCycleS,
    text,
  } = opts;
  const hasError = parsed !== null && !parsed.ok;
  const seriesLabel =
    parsed?.ok && parsed.detectedSeries
      ? parsed.detectedSeries === "m_wrg_ii"
        ? text.t("pairing_series_ii")
        : text.t("pairing_series_s")
      : null;

  return html`
    <form class="mv-pd-body" @submit=${opts.onSubmit}>
      <div class="mv-dialog-body mv-pd-scroll">
        ${
          retryPowerCycleS
            ? renderAlertRow({
                severity: "warning",
                icon: "mdi:power-cycle",
                title: text.t("pairing_power_retry_s_title"),
                detail: text.t("pairing_power_retry_s_body"),
              })
            : nothing
        }
        <div class="mv-pd-field">
          <span class="mv-pd-label" id="mv-pd-mode-label">${text.t("pairing_mode_label")}</span>
          <div
            class="mv-segmented mv-pd-mode-group"
            role="group"
            aria-labelledby="mv-pd-mode-label"
          >
            <button
              type="button"
              class="mv-seg-btn ${mode === "p2p" ? "is-active" : ""}"
              aria-pressed=${mode === "p2p" ? "true" : "false"}
              @click=${() => opts.onSelectMode("p2p")}
            >
              <ha-icon icon="mdi:qrcode-scan" aria-hidden="true"></ha-icon>
              <span>${text.t("pairing_mode_p2p")}</span>
            </button>
            <button
              type="button"
              class="mv-seg-btn ${mode === "broadcast" ? "is-active" : ""}"
              aria-pressed=${mode === "broadcast" ? "true" : "false"}
              @click=${() => opts.onSelectMode("broadcast")}
            >
              <ha-icon icon="mdi:broadcast" aria-hidden="true"></ha-icon>
              <span>${text.t("pairing_mode_broadcast")}</span>
            </button>
          </div>
          <p class="mv-pd-hint">
            ${text.t(mode === "p2p" ? "pairing_mode_p2p_hint" : "pairing_mode_broadcast_hint")}
          </p>
        </div>

        ${
          mode === "p2p"
            ? html`
                <div class="mv-pd-field">
                  <label class="mv-pd-label" for="mv-pd-code">
                    ${text.t("pairing_code_label")}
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
                    placeholder=${text.t("pairing_code_placeholder")}
                    .value=${live(codeInput)}
                    aria-invalid=${hasError ? "true" : "false"}
                    aria-describedby=${parsed ? "mv-pd-code-feedback" : nothing}
                    @input=${(ev: Event) => {
                      opts.onCodeInput((ev.currentTarget as HTMLInputElement).value);
                    }}
                    @blur=${opts.onCodeBlur}
                  />
                  ${renderLiveRegion({
                    content: parsed
                      ? html`
                          <div id="mv-pd-code-feedback" class="mv-pd-chip-row">
                            ${
                              parsed.ok
                                ? html`
                                    <span class="mv-chip is-compact is-ok">
                                      <ha-icon icon="mdi:check-circle-outline" aria-hidden="true"></ha-icon>
                                      <span>
                                        ${
                                          seriesLabel
                                            ? text.t("pairing_code_valid_series", {
                                                series: seriesLabel,
                                                code: parsed.appSetupCode,
                                              })
                                            : text.t("pairing_code_valid_generic", {
                                                code: parsed.appSetupCode,
                                              })
                                        }
                                      </span>
                                    </span>
                                  `
                                : html`
                                    <span class="mv-chip is-compact is-error">
                                      <ha-icon icon="mdi:alert-circle-outline" aria-hidden="true"></ha-icon>
                                      <span>${text.t(pairingCodeErrorLabelKey(parsed.errorCode))}</span>
                                    </span>
                                  `
                            }
                          </div>
                        `
                      : nothing,
                    role: "status",
                    politeness: "polite",
                  })}
                </div>
              `
            : nothing
        }

        <button
          type="button"
          class="mv-btn-secondary mv-pd-advanced-btn"
          aria-expanded=${advancedOpen ? "true" : "false"}
          aria-controls="mv-pd-advanced-panel"
          @click=${opts.onToggleAdvanced}
        >
          <ha-icon icon="mdi:tune" aria-hidden="true"></ha-icon>
          <span>${text.t("pairing_advanced_toggle")}</span>
          <ha-icon
            class="mv-pd-chevron ${advancedOpen ? "is-open" : ""}"
            icon="mdi:chevron-down"
            aria-hidden="true"
          ></ha-icon>
        </button>

        ${
          advancedOpen
            ? html`
                <div id="mv-pd-advanced-panel" class="mv-pd-advanced-panel">
                  <div class="mv-pd-field">
                    <label class="mv-pd-label" for="mv-pd-series">
                      ${text.t("pairing_series_label")}
                    </label>
                    <select
                      id="mv-pd-series"
                      class="mv-select mv-pd-select"
                      .value=${series}
                      @change=${(ev: Event) => {
                        opts.onSeriesChange(
                          (ev.currentTarget as HTMLSelectElement).value as PairingSeriesKind,
                        );
                      }}
                    >
                      <option value="auto" ?selected=${series === "auto"}>
                        ${text.t("pairing_series_auto")}
                      </option>
                      <option value="m_wrg_ii" ?selected=${series === "m_wrg_ii"}>
                        ${text.t("pairing_series_ii")}
                      </option>
                      <option value="m_wrg_s" ?selected=${series === "m_wrg_s"}>
                        ${text.t("pairing_series_s")}
                      </option>
                    </select>
                  </div>

                  <div class="mv-pd-field">
                    <label class="mv-pd-label" for="mv-pd-slave">
                      ${text.t("pairing_slave_label")}
                    </label>
                    <select
                      id="mv-pd-slave"
                      class="mv-select mv-pd-select"
                      .value=${targetSlave}
                      @change=${(ev: Event) => {
                        opts.onTargetSlaveChange((ev.currentTarget as HTMLSelectElement).value);
                      }}
                    >
                      <option value="" ?selected=${targetSlave === ""}>
                        ${text.t("pairing_slave_auto")}
                      </option>
                      ${freeSlaves.map(
                        (slave) => html`
                          <option
                            value=${String(slave)}
                            ?selected=${targetSlave === String(slave)}
                          >
                            ${text.t("pairing_slave_option", {
                              address: text.common("unit_address", {
                                slave: formatInteger(slave, text.lang),
                              }),
                            })}
                          </option>
                        `,
                      )}
                    </select>
                  </div>
                </div>
              `
            : nothing
        }
      </div>

      <div class="mv-dialog-actions mv-dialog-footer">
        <button type="button" class="mv-btn-secondary" @click=${opts.onCancel}>
          ${text.common("cancel")}
        </button>
        <button type="submit" class="mv-btn-primary">
          <span>${text.t("pairing_next_btn")}</span>
          <ha-icon icon="mdi:arrow-right" aria-hidden="true"></ha-icon>
        </button>
      </div>
    </form>
  `;
}

export function renderPairingStep2(opts: PairingStep2Options): TemplateResult {
  const { retryPowerCycleS, submitting, text } = opts;
  return html`
    <div class="mv-pd-body">
      <div class="mv-dialog-body mv-pd-scroll">
        ${
          retryPowerCycleS
            ? renderAlertRow({
                severity: "warning",
                icon: "mdi:power-cycle",
                title: text.t("pairing_power_retry_s_title"),
                detail: text.t("pairing_power_retry_s_body"),
              })
            : html`
                <h2 class="mv-pd-subheading">${text.t("pairing_power_title")}</h2>
                <ol class="mv-pd-instructions">
                  <li>${text.t("pairing_power_step_1")}</li>
                  <li>${text.t("pairing_power_step_2")}</li>
                  <li>${text.t("pairing_power_step_3")}</li>
                </ol>
              `
        }
      </div>

      <div class="mv-dialog-actions mv-dialog-footer mv-pd-actions-split">
        <button
          type="button"
          class="mv-btn-secondary"
          ?disabled=${submitting}
          @click=${opts.onBack}
        >
          <ha-icon icon="mdi:arrow-left" aria-hidden="true"></ha-icon>
          <span>${text.t("pairing_back_btn")}</span>
        </button>
        <button
          type="button"
          class="mv-btn-primary"
          ?disabled=${submitting}
          aria-busy=${submitting ? "true" : nothing}
          @click=${opts.onStart}
        >
          <ha-icon icon="mdi:radio-tower" aria-hidden="true"></ha-icon>
          <span>
            ${text.t(submitting ? "pairing_starting" : "pairing_start_btn")}
          </span>
        </button>
      </div>
    </div>
  `;
}

export function describePairingActivePass(
  p: GatewayPairingPayload,
  text: PairingTextHelper,
): string {
  if (p.status === "verifying") {
    return text.t("pairing_verifying_detail");
  }
  if (p.series_choice === "auto" || p.total_passes > 1) {
    return p.current_pass >= 2 ? text.t("pairing_pass_auto_s") : text.t("pairing_pass_auto_ii");
  }
  const seriesName =
    p.series_choice === "m_wrg_s" ? text.t("pairing_series_s") : text.t("pairing_series_ii");
  return text.t("pairing_pass_single", { series: seriesName });
}

export function renderPairingStep3(opts: PairingStep3Options): TemplateResult {
  const { pairing: p, serverNowMs, submitting, activeCloseNotice, text } = opts;
  const status = p ? p.status : "running";
  const active = isPairingActive(p);
  const statusTone = pairingStatusTone(status);
  const statusLabel = text.t(pairingStatusLabelKey(status));
  const countdown = p ? pairingCountdown(p, serverNowMs) : null;
  const isRetryS = status === "failed" && p?.error_code === "power_cycle_retry_s";

  return html`
    <div class="mv-pd-body">
      <div class="mv-dialog-body mv-pd-scroll">
        <div class="mv-pd-status-row">
          <span class="mv-chip${chipToneClass(statusTone)}">
            <ha-icon
              icon=${active ? "mdi:radio-tower" : status === "failed" ? "mdi:alert-circle-outline" : "mdi:cancel"}
              aria-hidden="true"
            ></ha-icon>
            <span>${statusLabel}</span>
          </span>
          ${
            countdown?.remainingSeconds !== null && countdown?.remainingSeconds !== undefined
              ? html`
                  <span class="mv-pd-countdown">
                    ${text.t("pairing_countdown", {
                      seconds: formatInteger(countdown.remainingSeconds, text.lang),
                    })}
                  </span>
                `
              : nothing
          }
        </div>

        ${renderLiveRegion({
          content:
            active && p
              ? html`<p class="mv-pd-hint">${describePairingActivePass(p, text)}</p>`
              : nothing,
          role: "status",
          politeness: "polite",
        })}

        ${
          active && p
            ? countdown?.progressValue !== null && countdown?.progressValue !== undefined
              ? html`
                  <progress
                    max=${countdown.progressMax}
                    value=${countdown.progressValue}
                    aria-label=${describePairingActivePass(p, text)}
                  ></progress>
                `
              : html`<progress aria-label=${describePairingActivePass(p, text)}></progress>`
            : nothing
        }

        ${renderLiveRegion({
          content:
            status === "failed" && p
              ? renderAlertRow({
                  severity: "error",
                  icon: "mdi:alert-circle-outline",
                  title: text.t("pairing_status_failed"),
                  detail: pairingErrorMessage(p.error_code, text.lang),
                  role: null,
                })
              : nothing,
          role: "alert",
          politeness: "assertive",
        })}
      </div>

      <div class="mv-dialog-actions mv-dialog-footer mv-pd-actions-split">
        ${
          active
            ? html`
                <button
                  type="button"
                  class="mv-btn-secondary is-danger"
                  data-action="cancel-pairing"
                  ?disabled=${submitting}
                  aria-busy=${submitting ? "true" : nothing}
                  aria-describedby=${activeCloseNotice ? "mv-pd-active-notice" : nothing}
                  @click=${opts.onCancelPairing}
                >
                  <ha-icon icon="mdi:stop-circle-outline" aria-hidden="true"></ha-icon>
                  <span>
                    ${text.t(submitting ? "pairing_cancelling" : "pairing_cancel_btn")}
                  </span>
                </button>
                <button
                  type="button"
                  class="mv-btn-secondary"
                  data-action="minimize"
                  @click=${opts.onMinimize}
                >
                  <ha-icon icon="mdi:window-minimize" aria-hidden="true"></ha-icon>
                  <span>${text.t("pairing_minimize_btn")}</span>
                </button>
              `
            : html`
                <button
                  type="button"
                  class="mv-btn-secondary"
                  data-action="start-over"
                  @click=${opts.onStartOver}
                >
                  <ha-icon icon="mdi:restart" aria-hidden="true"></ha-icon>
                  <span>${text.t("pairing_start_over_btn")}</span>
                </button>
                <button
                  type="button"
                  class="mv-btn-primary"
                  data-action="retry"
                  @click=${opts.onRetry}
                >
                  <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
                  <span>
                    ${text.t(isRetryS ? "pairing_retry_s_btn" : "pairing_retry_btn")}
                  </span>
                </button>
              `
        }
      </div>
    </div>
  `;
}

export function renderPairingStep4(opts: PairingStep4Options): TemplateResult {
  const { pairing: p, unitName, nameTouched, unitProfile, submitting, text } = opts;
  const slaveAddress =
    typeof p?.slave === "number"
      ? text.common("unit_address", { slave: formatInteger(p.slave, text.lang) })
      : "";
  const detectedSeriesLabel =
    p?.detected_series === "m_wrg_ii"
      ? text.t("pairing_series_ii")
      : p?.detected_series === "m_wrg_s"
        ? text.t("pairing_series_s")
        : null;
  const profiles = pairingProfileOptions(p?.detected_series);
  const nameInvalid = nameTouched && !unitName.trim();

  return html`
    <form class="mv-pd-body" @submit=${opts.onSubmit}>
      <div class="mv-dialog-body mv-pd-scroll">
        <h2 class="mv-pd-subheading">
          ${text.t("pairing_finish_title", { address: slaveAddress })}
        </h2>

        <div class="mv-pd-chip-row">
          ${
            detectedSeriesLabel
              ? html`
                  <span class="mv-chip is-compact is-ok">
                    <ha-icon icon="mdi:check-circle-outline" aria-hidden="true"></ha-icon>
                    <span>${text.t("pairing_finish_meta_series", { series: detectedSeriesLabel })}</span>
                  </span>
                `
              : nothing
          }
          ${
            typeof p?.sw_version === "number"
              ? html`
                  <span class="mv-chip is-compact">
                    <ha-icon icon="mdi:chip" aria-hidden="true"></ha-icon>
                    <span>
                      ${text.t("pairing_finish_meta_fw", {
                        version: p.sw_build_date
                          ? `${p.sw_version} (${p.sw_build_date})`
                          : String(p.sw_version),
                      })}
                    </span>
                  </span>
                `
              : nothing
          }
        </div>

        <div class="mv-pd-field">
          <label class="mv-pd-label" for="mv-pd-name">
            ${text.t("pairing_finish_name_label")}
          </label>
          <input
            id="mv-pd-name"
            class="mv-pd-input"
            type="text"
            required
            maxlength="128"
            enterkeyhint="done"
            placeholder=${text.t("pairing_finish_name_placeholder")}
            .value=${live(unitName)}
            aria-invalid=${nameInvalid ? "true" : "false"}
            aria-describedby=${nameInvalid ? "mv-pd-name-err" : nothing}
            @input=${(ev: Event) => {
              opts.onUnitNameInput((ev.currentTarget as HTMLInputElement).value);
            }}
            @blur=${opts.onUnitNameBlur}
          />
          ${renderLiveRegion({
            content: nameInvalid
              ? html`
                  <span id="mv-pd-name-err" class="mv-chip is-compact is-error">
                    <ha-icon icon="mdi:alert-circle-outline" aria-hidden="true"></ha-icon>
                    <span>${text.t("pairing_finish_name_required")}</span>
                  </span>
                `
              : nothing,
            role: "alert",
            politeness: "assertive",
          })}
        </div>

        <div class="mv-pd-field">
          <label class="mv-pd-label" for="mv-pd-profile">
            ${text.t("pairing_finish_profile_label")}
          </label>
          <select
            id="mv-pd-profile"
            class="mv-select mv-pd-select"
            .value=${unitProfile}
            ?disabled=${submitting}
            @change=${(ev: Event) => {
              opts.onUnitProfileChange((ev.currentTarget as HTMLSelectElement).value);
            }}
          >
            ${profiles.map(
              (opt) => html`
                <option value=${opt.value} ?selected=${unitProfile === opt.value}>
                  ${opt.label}
                </option>
              `,
            )}
          </select>
        </div>
      </div>

      <div class="mv-dialog-actions mv-dialog-footer mv-pd-actions-split">
        <button
          type="button"
          class="mv-btn-secondary is-danger"
          ?disabled=${submitting}
          aria-busy=${submitting ? "true" : nothing}
          @click=${opts.onUndo}
        >
          <ha-icon icon="mdi:undo-variant" aria-hidden="true"></ha-icon>
          <span>
            ${text.t(submitting ? "pairing_finish_undoing" : "pairing_finish_undo_btn")}
          </span>
        </button>
        <button
          type="submit"
          class="mv-btn-primary"
          ?disabled=${submitting}
          aria-busy=${submitting ? "true" : nothing}
        >
          <ha-icon icon="mdi:plus-circle-outline" aria-hidden="true"></ha-icon>
          <span>
            ${text.t(submitting ? "pairing_finish_adding" : "pairing_finish_add_btn")}
          </span>
        </button>
      </div>
    </form>
  `;
}
