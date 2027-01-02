/**
 * Pure airflow self-test section, progress/results, and controls templates for
 * `custom:meltem-system-health-card`.
 */

import { html, nothing, type TemplateResult } from "lit";

import type {
  SystemHealthPayload,
  SystemHealthSelfTestPayload,
  SystemHealthSelfTestStepPayload,
  SystemHealthSelfTestUnitPayload,
  SystemHealthUnitPayload,
} from "../../generated/ws_types.ts";
import { formatInteger, isFiniteNumber } from "../../shared/format.ts";
import {
  chipToneClass,
  renderAlertRow,
  renderDismissibleErrorBox,
  renderLiveRegion,
} from "../chrome.ts";
import { isPairingActive } from "../gateway_status.ts";
import { normalizeCardLocale } from "../shared.ts";
import {
  badgeChipTone,
  cleanText,
  isNonNegativeFinite,
  isPositiveFinite,
  type SystemHealthTextHelper,
} from "./system-health-gateway.ts";
import {
  formatShortDate,
  formatSignedDeviation,
  normalizeSafeGitHubIssueUrl,
  selfTestHasIssues,
  selfTestOverallTone,
  selfTestProgress,
  selfTestReasonLabelKey,
  selfTestStepLabelKey,
  selfTestStepTargetAirflow,
  selfTestSummaryBadgeKey,
  selfTestVerdictLabelKey,
  selfTestVerdictTone,
} from "./system-health-logic.ts";

export const SELFTEST_TARGET_ALL = "__all__";

export interface SelfTestSectionOptions {
  readonly data: SystemHealthPayload;
  readonly expanded: boolean;
  readonly target: string;
  readonly confirming: boolean;
  readonly highWaterSteps: number;
  readonly submitting: boolean;
  readonly error: string | null;
  readonly text: SystemHealthTextHelper;
  readonly onToggle: () => void;
  readonly onTargetChange: (target: string) => void;
  readonly onRequestStart: () => void;
  readonly onConfirmStart: (entryId: string | null) => void;
  readonly onCancelConfirm: () => void;
  readonly onConfirmKeydown: (ev: KeyboardEvent) => void;
  readonly onCancel: (entryId: string | null) => void;
  readonly onDismissError: () => void;
}

function _renderSelfTestMeasurement(
  measured: number | null | undefined,
  deviation: number | null | undefined,
  lang: string,
): TemplateResult | string {
  if (!isFiniteNumber(measured)) return "—";
  const measuredText = formatInteger(measured, lang);
  const devText =
    isFiniteNumber(deviation) && Math.round(deviation) !== 0
      ? formatSignedDeviation(deviation, lang)
      : "";
  return devText
    ? html`${measuredText} <span class="sh-selftest-dev">(${devText})</span>`
    : measuredText;
}

function _renderSelfTestStepRow(
  step: SystemHealthSelfTestStepPayload,
  text: SystemHealthTextHelper,
): TemplateResult {
  const { lang } = text;
  const stepLabel = text.common(selfTestStepLabelKey(step.step));
  const targetText = `${formatInteger(step.target_airflow, lang)}\u00a0${text.common("m3h_unit")}`;
  const verdictTone = selfTestVerdictTone(step.verdict);
  const verdictLabel = text.t(selfTestVerdictLabelKey(step.verdict));
  const detailKey = selfTestReasonLabelKey(step.detail);
  const detailTitle = detailKey ? text.t(detailKey) : (cleanText(step.detail) ?? "");

  return html`
    <tr>
      <td>${stepLabel}</td>
      <td>${targetText}</td>
      <td>${_renderSelfTestMeasurement(step.supply_measured, step.supply_deviation, lang)}</td>
      <td>${_renderSelfTestMeasurement(step.extract_measured, step.extract_deviation, lang)}</td>
      <td>
        <span
          class="mv-chip is-compact${chipToneClass(badgeChipTone(verdictTone))}"
          title=${detailTitle || nothing}
        >
          ${verdictLabel}
        </span>
      </td>
    </tr>
  `;
}

function _renderSelfTestUnitCard(
  unit: SystemHealthSelfTestUnitPayload,
  text: SystemHealthTextHelper,
): TemplateResult {
  const { lang } = text;
  const verdictTone = selfTestVerdictTone(unit.verdict);
  const verdictLabel = text.t(selfTestVerdictLabelKey(unit.verdict));
  const slaveLabel = isNonNegativeFinite(unit.slave)
    ? text.common("unit_address", { slave: formatInteger(unit.slave, lang) })
    : "";
  const rawReason = cleanText(unit.skip_reason) ?? cleanText(unit.abort_reason);
  const reasonKey = selfTestReasonLabelKey(rawReason);
  const reasonText = reasonKey ? text.t(reasonKey) : rawReason;
  const restoreError = cleanText(unit.restore_error);

  return html`
    <div class="sh-selftest-unit" role="listitem">
      <div class="sh-selftest-unit-head">
        <span class="sh-selftest-unit-name-line">
          <span class="sh-unit-name">${unit.name}</span>
          ${slaveLabel ? html`<span class="sh-unit-slave">${slaveLabel}</span>` : nothing}
        </span>
        <span class="sh-selftest-unit-badges">
          <span class="mv-chip is-compact${chipToneClass(badgeChipTone(verdictTone))}">
            ${verdictLabel}
          </span>
          ${
            unit.verdict !== "skipped"
              ? html`
                  <span class="mv-chip is-compact${unit.restored ? " is-muted" : " is-error"}">
                    ${text.t(unit.restored ? "selftest_restored" : "selftest_restore_failed")}
                  </span>
                `
              : nothing
          }
        </span>
      </div>

      ${reasonText ? html`<p class="sh-hint sh-selftest-reason">${reasonText}</p>` : nothing}
      ${
        restoreError
          ? html`
              <p class="sh-hint sh-selftest-restore-err">
                ${text.t("selftest_restore_error", { error: restoreError })}
              </p>
            `
          : nothing
      }

      ${
        unit.steps.length > 0
          ? html`
              <div
                class="sh-selftest-table-wrap"
                role="region"
                tabindex="0"
                aria-label=${text.t("selftest_table_caption", { unit: unit.name })}
              >
                <table class="sh-selftest-table">
                  <caption class="mv-sr-only">
                    ${text.t("selftest_table_caption", { unit: unit.name })}
                  </caption>
                  <thead>
                    <tr>
                      <th scope="col">${text.t("selftest_col_step")}</th>
                      <th scope="col">${text.t("selftest_col_target")}</th>
                      <th scope="col">${text.t("selftest_col_supply")}</th>
                      <th scope="col">${text.t("selftest_col_extract")}</th>
                      <th scope="col">${text.t("selftest_col_result")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${unit.steps.map((step) => _renderSelfTestStepRow(step, text))}
                  </tbody>
                </table>
              </div>
            `
          : nothing
      }
    </div>
  `;
}

function _formatSelfTestProgressText(
  st: SystemHealthSelfTestPayload,
  units: readonly SystemHealthUnitPayload[],
  currentUnitIndex: number,
  text: SystemHealthTextHelper,
): string {
  const { lang } = text;
  const currentUnit = st.current_room_key
    ? units.find((u) => u.key === st.current_room_key)
    : undefined;
  const unitName = cleanText(currentUnit?.name) ?? cleanText(st.current_room_key);
  const totalUnits = isPositiveFinite(st.total_units) ? Math.trunc(st.total_units) : 1;
  if (unitName && st.current_step) {
    return text.t("selftest_progress_step", {
      unit: unitName,
      step: text.common(selfTestStepLabelKey(st.current_step)),
      target: formatInteger(selfTestStepTargetAirflow(st.current_step), lang),
      done: formatInteger(currentUnitIndex, lang),
      total: formatInteger(totalUnits, lang),
    });
  }
  if (unitName) {
    return text.t("selftest_progress_unit", {
      unit: unitName,
      done: formatInteger(currentUnitIndex, lang),
      total: formatInteger(totalUnits, lang),
    });
  }
  return text.t("selftest_status_running");
}

function _formatSelfTestConfirmPrompt(
  target: string,
  units: readonly SystemHealthUnitPayload[],
  lang: string,
): string {
  const isDe = normalizeCardLocale(lang) === "de";
  const singleUnit =
    target !== SELFTEST_TARGET_ALL ? units.find((u) => u.key === target) : undefined;
  if (singleUnit) {
    const unitName = cleanText(singleUnit.name) ?? singleUnit.key;
    return isDe
      ? `Selbsttest für ${unitName} starten (~2\u00a0Min.)? Lüfter laufen kurz auf 80\u00a0m³/h hoch und stellen sich danach automatisch wieder her.`
      : `Run self-test for ${unitName} (~2 min)? Fans will briefly ramp up to 80 m³/h and restore automatically.`;
  }
  const count = Math.max(1, units.length);
  const estMin = formatInteger(count * 2, lang);
  const countText = formatInteger(count, lang);
  if (count === 1) {
    return isDe
      ? `Selbsttest für 1 Gerät starten (~${estMin}\u00a0Min.)? Lüfter laufen kurz auf 80\u00a0m³/h hoch und stellen sich danach automatisch wieder her.`
      : `Run self-test for 1 unit (~${estMin} min)? Fans will briefly ramp up to 80 m³/h and restore automatically.`;
  }
  return isDe
    ? `Selbsttest für alle ${countText} Geräte starten (~${estMin}\u00a0Min.)? Lüfter laufen nacheinander kurz auf 80\u00a0m³/h hoch und stellen sich danach automatisch wieder her.`
    : `Run self-test for all ${countText} units (~${estMin} min)? Fans will briefly ramp up to 80 m³/h one by one and restore automatically.`;
}

export function renderSelfTestSection(
  opts: SelfTestSectionOptions,
): TemplateResult | typeof nothing {
  const { data, expanded, target, confirming, highWaterSteps, submitting, error, text } = opts;
  const st = data.self_test;
  if (!st) return nothing;
  if (data.units.length === 0 && st.units.length === 0) return nothing;
  const { lang } = text;
  const isRunning = st.status === "running";
  const pairingActive = isPairingActive(data.pairing);
  const gatewayOffline = data.gateway?.connected === false;
  const gatewayInitializing = !gatewayOffline && data.gateway?.initializing === true;
  const summaryKey = selfTestSummaryBadgeKey(st);
  const summaryTone = selfTestOverallTone(st);
  const unitsBySlave = [...data.units].sort(
    (a, b) => (isFiniteNumber(a.slave) ? a.slave : 0) - (isFiniteNumber(b.slave) ? b.slave : 0),
  );
  const progress = isRunning ? selfTestProgress(st, highWaterSteps) : null;
  const progressText = progress
    ? _formatSelfTestProgressText(st, data.units, progress.currentUnitIndex, text)
    : "";
  const lastRunDate = formatShortDate(st.finished_at ?? st.started_at, lang);
  const showIssueHint =
    selfTestHasIssues(st) && Boolean(normalizeSafeGitHubIssueUrl(data.issue_report_url));
  const startDisabled =
    !st.can_run || submitting || gatewayOffline || gatewayInitializing || pairingActive;
  const showConfirmBar = confirming && !isRunning && !startDisabled;

  return html`
    <div class="mv-disclosure sh-disclosure">
      <button
        type="button"
        class="mv-disclosure-btn sh-selftest-toggle"
        aria-expanded=${expanded ? "true" : "false"}
        aria-controls=${expanded ? "sh-selftest-panel" : nothing}
        @click=${opts.onToggle}
      >
        <span class="mv-disclosure-left">
          <ha-icon icon="mdi:check-decagram-outline" aria-hidden="true"></ha-icon>
          <span>${text.t("selftest_title")}</span>
        </span>
        <span class="mv-disclosure-right">
          ${
            summaryKey
              ? html`
                  <span class="mv-chip is-compact${chipToneClass(badgeChipTone(summaryTone ?? undefined))}">
                    ${text.t(summaryKey)}
                  </span>
                `
              : nothing
          }
          <ha-icon
            class="sh-chevron ${expanded ? "open" : ""}"
            icon="mdi:chevron-down"
            aria-hidden="true"
          ></ha-icon>
        </span>
      </button>

      ${
        expanded
          ? html`
              <div id="sh-selftest-panel" class="mv-disclosure-body">
                <p class="sh-hint">${text.t("selftest_hint")}</p>
                ${
                  gatewayOffline && !isRunning
                    ? html`<p class="sh-hint">${text.t("selftest_offline_hint")}</p>`
                    : gatewayInitializing && !isRunning
                      ? renderAlertRow({
                          severity: "info",
                          icon: "mdi:progress-clock",
                          title: text.t("selftest_initializing_hint"),
                        })
                      : nothing
                }
                <div class="sh-selftest-controls">
                  <label class="sh-selftest-label" for="sh-selftest-target">
                    ${text.t("selftest_target_label")}
                  </label>
                  <div class="sh-selftest-control-row">
                    <select
                      id="sh-selftest-target"
                      class="mv-select sh-selftest-select"
                      .value=${target}
                      ?disabled=${isRunning || submitting || data.units.length === 0}
                      @change=${(ev: Event) => {
                        const el = ev.currentTarget as HTMLSelectElement;
                        const next = el.value || SELFTEST_TARGET_ALL;
                        opts.onTargetChange(next);
                        if (el.value !== next) el.value = next;
                      }}
                    >
                      <option
                        value=${SELFTEST_TARGET_ALL}
                        ?selected=${target === SELFTEST_TARGET_ALL}
                      >
                        ${text.t("selftest_target_all")}
                      </option>
                      ${unitsBySlave.map((unit) => {
                        const slaveTag = isNonNegativeFinite(unit.slave)
                          ? ` (${text.common("unit_address", { slave: formatInteger(unit.slave, lang) })})`
                          : "";
                        return html`
                          <option value=${unit.key} ?selected=${target === unit.key}>
                            ${unit.name}${slaveTag}
                          </option>
                        `;
                      })}
                    </select>
                    ${
                      isRunning
                        ? html`
                            <button
                              type="button"
                              class="mv-btn-secondary is-danger sh-selftest-cancel"
                              ?disabled=${submitting}
                              aria-busy=${submitting ? "true" : nothing}
                              @click=${() => opts.onCancel(data.entry_id)}
                            >
                              <ha-icon icon="mdi:stop-circle-outline" aria-hidden="true"></ha-icon>
                              <span>
                                ${text.t(submitting ? "selftest_cancelling" : "selftest_cancel_btn")}
                              </span>
                            </button>
                          `
                        : html`
                            <button
                              type="button"
                              class="mv-btn-secondary sh-selftest-start ${showConfirmBar ? "is-active" : ""}"
                              aria-expanded=${showConfirmBar ? "true" : "false"}
                              aria-controls=${showConfirmBar ? "sh-selftest-confirm-bar" : nothing}
                              ?disabled=${startDisabled}
                              aria-busy=${submitting ? "true" : nothing}
                              @click=${() => (showConfirmBar ? opts.onCancelConfirm() : opts.onRequestStart())}
                            >
                              <ha-icon icon="mdi:play-circle-outline" aria-hidden="true"></ha-icon>
                              <span>
                                ${text.t(submitting ? "selftest_starting" : "selftest_start_btn")}
                              </span>
                            </button>
                          `
                    }
                  </div>
                </div>

                ${
                  showConfirmBar
                    ? html`
                        <div
                          id="sh-selftest-confirm-bar"
                          class="mv-confirm-bar is-warn sh-selftest-confirm"
                          role="region"
                          aria-label=${text.t("selftest_start_btn")}
                          aria-describedby="sh-selftest-confirm-prompt"
                          @keydown=${opts.onConfirmKeydown}
                        >
                          <span id="sh-selftest-confirm-prompt">
                            ${_formatSelfTestConfirmPrompt(target, unitsBySlave, lang)}
                          </span>
                          <div class="mv-confirm-actions">
                            <button
                              type="button"
                              class="mv-btn-secondary sh-selftest-confirm-cancel"
                              ?disabled=${submitting}
                              @click=${opts.onCancelConfirm}
                            >
                              ${text.common("cancel")}
                            </button>
                            <button
                              type="button"
                              class="mv-btn-secondary sh-selftest-confirm-submit"
                              ?disabled=${submitting}
                              aria-busy=${submitting ? "true" : nothing}
                              @click=${() => opts.onConfirmStart(data.entry_id)}
                            >
                              <ha-icon icon="mdi:play-circle-outline" aria-hidden="true"></ha-icon>
                              <span>
                                ${text.t(submitting ? "selftest_starting" : "selftest_start_btn")}
                              </span>
                            </button>
                          </div>
                        </div>
                      `
                    : nothing
                }

                ${
                  progress
                    ? html`
                        <div class="sh-selftest-progress-wrap">
                          <progress
                            class="sh-selftest-progress"
                            max=${progress.totalSteps}
                            value=${progress.completedSteps}
                            aria-label=${progressText}
                          ></progress>
                          <p
                            class="sh-hint sh-selftest-progress-text"
                            role="status"
                            aria-live="polite"
                          >
                            ${progressText}
                          </p>
                        </div>
                      `
                    : nothing
                }

                ${renderLiveRegion({
                  content: error
                    ? renderDismissibleErrorBox(
                        error,
                        text.common("close"),
                        opts.onDismissError,
                        null,
                      )
                    : nothing,
                  role: "alert",
                  politeness: "assertive",
                  extraClass: "sh-selftest-error",
                })}

                ${
                  st.units.length > 0
                    ? html`
                        ${
                          lastRunDate !== "—"
                            ? html`
                                <p class="sh-hint">
                                  ${text.t("selftest_last_run", { date: lastRunDate })}
                                </p>
                              `
                            : nothing
                        }
                        <div class="sh-selftest-results" role="list">
                          ${st.units.map((unit) => _renderSelfTestUnitCard(unit, text))}
                        </div>
                        ${
                          showIssueHint
                            ? html`
                                <p class="sh-hint sh-selftest-issue-hint">
                                  ${text.t("selftest_issue_hint")}
                                </p>
                              `
                            : nothing
                        }
                      `
                    : nothing
                }
              </div>
            `
          : nothing
      }
    </div>
  `;
}
