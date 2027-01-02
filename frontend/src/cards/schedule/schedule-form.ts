/**
 * Pure templates for the inline Add/Edit switchpoint form and the
 * Copy-to-Other-Units panel of `custom:meltem-schedule-card`.
 */

import { html, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";

import { COMMON_UI_I18N } from "../../generated/i18n/common.ts";
import { SCHEDULE_CARD_I18N } from "../../generated/i18n/schedule.ts";
import type { UnitSchedulePayload } from "../../generated/ws_types.ts";
import { formatAirflow } from "../../shared/format.ts";
import { renderAlertRow, renderLiveRegion } from "../chrome.ts";
import { resolveCardLabels, tCard } from "../shared.ts";
import {
  copyTargetIncompatibleLabels,
  formatScheduleModeSummary,
  SCHEDULE_AIRFLOW_MAX,
  SCHEDULE_AIRFLOW_STEP,
  SCHEDULE_MANUAL_AIRFLOW_MIN,
  type ScheduleDraft,
  validateScheduleDraft,
  WEEKDAY_INDICES,
  type WeekdayIndex,
  weekdayShortLabel,
} from "./schedule-logic.ts";

const _WEEKDAYS_PRESET: readonly WeekdayIndex[] = [0, 1, 2, 3, 4];
const _WEEKEND_PRESET: readonly WeekdayIndex[] = [5, 6];

export interface ScheduleCopyPanelOptions {
  readonly uid: string;
  readonly payload: UnitSchedulePayload;
  readonly lang: string;
  readonly copyOpen: boolean;
  readonly copyTargets: ReadonlySet<string>;
  readonly copyRunning: boolean;
  readonly copyCancelling: boolean;
  readonly copyDone: number;
  readonly copyTotal: number;
  readonly effectiveAvailable: boolean;
  readonly onClose: () => void;
  readonly onToggleTarget: (key: string) => void;
  readonly onCancelCopy: () => void;
  readonly onRunCopy: () => void;
}

export interface ScheduleFormOptions {
  readonly uid: string;
  readonly payload: UnitSchedulePayload;
  readonly lang: string;
  readonly draft: ScheduleDraft | null;
  readonly saving: boolean;
  readonly effectiveAvailable: boolean;
  readonly onSubmit: (ev: Event) => void;
  readonly onClose: () => void;
  readonly onSetDraftDays: (days: readonly WeekdayIndex[]) => void;
  readonly onToggleDraftDay: (day: WeekdayIndex) => void;
  readonly onTimeInput: (ev: Event) => void;
  readonly onModeChange: (ev: Event) => void;
  readonly onSliderChange: (
    field: "manualAirflow" | "supplyAirflow" | "extractAirflow",
    ev: CustomEvent<{ value: number }>,
  ) => void;
}

export function renderScheduleCopyPanel(
  opts: ScheduleCopyPanelOptions,
): TemplateResult | typeof nothing {
  const {
    uid,
    payload,
    lang,
    copyOpen,
    copyTargets,
    copyRunning,
    copyCancelling,
    copyDone,
    copyTotal,
    effectiveAvailable,
  } = opts;
  if (!copyOpen || !payload.can_manage) return nothing;
  const labels = resolveCardLabels(SCHEDULE_CARD_I18N, lang);
  const common = resolveCardLabels(COMMON_UI_I18N, lang);

  const selectedTargets = payload.copy_targets.filter(
    (target) => target.available && copyTargets.has(target.key),
  );
  const warningTargets = selectedTargets.filter((target) => target.incompatible_modes.length > 0);
  const applyLabel =
    selectedTargets.length === 1
      ? labels.copy_apply_btn_one
      : tCard(SCHEDULE_CARD_I18N, lang, "copy_apply_btn", {
          count: selectedTargets.length,
        });

  return html`
    <div id="${uid}-copy-panel" class="sc-copy-panel" role="region" aria-labelledby="${uid}-copy-title">
      <div class="sc-panel-head">
        <h3 id="${uid}-copy-title" class="sc-panel-title">${labels.copy_panel_title}</h3>
        <button
          type="button"
          class="mv-icon-btn sc-panel-close"
          aria-label=${common.close}
          title=${common.close}
          ?disabled=${copyRunning}
          @click=${opts.onClose}
        >
          <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
        </button>
      </div>

      <div class="sc-chip-row">
        ${payload.copy_targets.map((target) => {
          const selected = copyTargets.has(target.key);
          return html`
            <button
              type="button"
              class="mv-chip ${selected ? "is-active" : ""}"
              aria-pressed=${selected ? "true" : "false"}
              ?disabled=${!target.available || copyRunning}
              @click=${() => opts.onToggleTarget(target.key)}
            >
              ${selected ? html`<ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>` : nothing}
              <span>${target.name}${target.available ? "" : ` (${common.unavailable})`}</span>
            </button>
          `;
        })}
      </div>

      ${
        warningTargets.length > 0
          ? html`
              <div class="sc-copy-warnings">
                ${warningTargets.map((target) => {
                  const modesText = copyTargetIncompatibleLabels(target, lang).join(", ");
                  return renderAlertRow({
                    severity: "warning",
                    title: tCard(SCHEDULE_CARD_I18N, lang, "copy_profile_warning", {
                      unit: target.name,
                      modes: modesText,
                    }),
                  });
                })}
              </div>
            `
          : nothing
      }

      ${
        copyRunning
          ? html`
              <div class="sc-copy-progress" role="status" aria-live="polite">
                <span>
                  ${tCard(SCHEDULE_CARD_I18N, lang, "copy_progress", {
                    done: Math.max(1, copyDone),
                    total: copyTotal,
                  })}
                </span>
                <button
                  type="button"
                  class="mv-btn-secondary"
                  ?disabled=${copyCancelling}
                  @click=${opts.onCancelCopy}
                >
                  <span>${copyCancelling ? common.cancelling : common.cancel}</span>
                </button>
              </div>
            `
          : html`
              <div class="sc-form-footer">
                <button
                  type="button"
                  class="mv-btn-primary"
                  ?disabled=${selectedTargets.length === 0 || !effectiveAvailable}
                  @click=${opts.onRunCopy}
                >
                  <ha-icon icon="mdi:content-copy" aria-hidden="true"></ha-icon>
                  <span>${applyLabel}</span>
                </button>
              </div>
            `
      }
    </div>
  `;
}

function _renderDaysFieldset(
  draft: ScheduleDraft,
  isEdit: boolean,
  saving: boolean,
  lang: string,
  onSetDraftDays: (days: readonly WeekdayIndex[]) => void,
  onToggleDraftDay: (day: WeekdayIndex) => void,
): TemplateResult {
  const labels = resolveCardLabels(SCHEDULE_CARD_I18N, lang);
  return html`
    <fieldset class="sc-fieldset">
      <div class="sc-legend-row">
        <legend class="sc-field-label">${labels.form_days_label}</legend>
        ${
          !isEdit
            ? html`
                <div class="sc-chip-row">
                  <button
                    type="button"
                    class="mv-chip is-compact"
                    ?disabled=${saving}
                    @click=${() => onSetDraftDays(_WEEKDAYS_PRESET)}
                  >
                    <span>${labels.days_preset_weekdays}</span>
                  </button>
                  <button
                    type="button"
                    class="mv-chip is-compact"
                    ?disabled=${saving}
                    @click=${() => onSetDraftDays(_WEEKEND_PRESET)}
                  >
                    <span>${labels.days_preset_weekend}</span>
                  </button>
                  <button
                    type="button"
                    class="mv-chip is-compact"
                    ?disabled=${saving}
                    @click=${() => onSetDraftDays(WEEKDAY_INDICES)}
                  >
                    <span>${labels.days_preset_every_day}</span>
                  </button>
                </div>
              `
            : nothing
        }
      </div>
      <div class="sc-chip-row">
        ${WEEKDAY_INDICES.map((dayIdx) => {
          const selected = draft.days.includes(dayIdx);
          return html`
            <button
              type="button"
              class="mv-chip ${selected ? "is-active" : ""}"
              data-form-day=${dayIdx}
              aria-pressed=${selected ? "true" : "false"}
              ?disabled=${saving}
              @click=${() => onToggleDraftDay(dayIdx)}
            >
              <span>${weekdayShortLabel(dayIdx, lang)}</span>
            </button>
          `;
        })}
      </div>
    </fieldset>
  `;
}

function _renderAirflowSliders(
  draft: ScheduleDraft,
  saving: boolean,
  lang: string,
  onSliderChange: ScheduleFormOptions["onSliderChange"],
): TemplateResult | typeof nothing {
  const labels = resolveCardLabels(SCHEDULE_CARD_I18N, lang);
  if (draft.mode === "manual") {
    return html`
      <div class="sc-field">
        <div class="sc-slider-head">
          <span class="sc-field-label">${labels.form_airflow_label}</span>
          <span class="sc-slider-val">${formatAirflow(draft.manualAirflow)}</span>
        </div>
        <mv-airflow-slider
          .value=${draft.manualAirflow}
          .min=${SCHEDULE_MANUAL_AIRFLOW_MIN}
          .max=${SCHEDULE_AIRFLOW_MAX}
          .step=${SCHEDULE_AIRFLOW_STEP}
          tone="balanced"
          .label=${labels.form_airflow_label}
          .language=${lang}
          ?disabled=${saving}
          @airflow-preview=${(ev: CustomEvent<{ value: number }>) =>
            onSliderChange("manualAirflow", ev)}
          @airflow-commit=${(ev: CustomEvent<{ value: number }>) =>
            onSliderChange("manualAirflow", ev)}
        ></mv-airflow-slider>
      </div>
    `;
  }
  if (draft.mode === "unbalanced") {
    return html`
      <div class="sc-form-grid">
        <div class="sc-field">
          <div class="sc-slider-head">
            <span class="sc-field-label">${labels.form_supply_airflow_label}</span>
            <span class="sc-slider-val">${formatAirflow(draft.supplyAirflow)}</span>
          </div>
          <mv-airflow-slider
            .value=${draft.supplyAirflow}
            .min=${0}
            .max=${SCHEDULE_AIRFLOW_MAX}
            .step=${SCHEDULE_AIRFLOW_STEP}
            tone="supply"
            .label=${labels.form_supply_airflow_label}
            .language=${lang}
            ?disabled=${saving}
            @airflow-preview=${(ev: CustomEvent<{ value: number }>) =>
              onSliderChange("supplyAirflow", ev)}
            @airflow-commit=${(ev: CustomEvent<{ value: number }>) =>
              onSliderChange("supplyAirflow", ev)}
          ></mv-airflow-slider>
        </div>
        <div class="sc-field">
          <div class="sc-slider-head">
            <span class="sc-field-label">${labels.form_extract_airflow_label}</span>
            <span class="sc-slider-val">${formatAirflow(draft.extractAirflow)}</span>
          </div>
          <mv-airflow-slider
            .value=${draft.extractAirflow}
            .min=${0}
            .max=${SCHEDULE_AIRFLOW_MAX}
            .step=${SCHEDULE_AIRFLOW_STEP}
            tone="extract"
            .label=${labels.form_extract_airflow_label}
            .language=${lang}
            ?disabled=${saving}
            @airflow-preview=${(ev: CustomEvent<{ value: number }>) =>
              onSliderChange("extractAirflow", ev)}
            @airflow-commit=${(ev: CustomEvent<{ value: number }>) =>
              onSliderChange("extractAirflow", ev)}
          ></mv-airflow-slider>
        </div>
      </div>
    `;
  }
  return nothing;
}

export function renderScheduleForm(opts: ScheduleFormOptions): TemplateResult | typeof nothing {
  const { uid, payload, lang, draft, saving, effectiveAvailable } = opts;
  if (!draft || !payload.can_manage) return nothing;
  const labels = resolveCardLabels(SCHEDULE_CARD_I18N, lang);
  const common = resolveCardLabels(COMMON_UI_I18N, lang);
  const isEdit = draft.editSlot !== null;
  const validationIssue = validateScheduleDraft(draft, payload, lang);

  return html`
    <form
      id="${uid}-form-panel"
      class="sc-form-panel"
      aria-labelledby="${uid}-form-title"
      novalidate
      @submit=${opts.onSubmit}
    >
      <div class="sc-panel-head">
        <h3 id="${uid}-form-title" class="sc-panel-title">
          ${isEdit ? labels.form_edit_title : labels.form_add_title}
        </h3>
        <button
          type="button"
          class="mv-icon-btn sc-panel-close"
          aria-label=${common.close}
          title=${common.close}
          ?disabled=${saving}
          @click=${opts.onClose}
        >
          <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
        </button>
      </div>

      ${_renderDaysFieldset(
        draft,
        isEdit,
        saving,
        lang,
        opts.onSetDraftDays,
        opts.onToggleDraftDay,
      )}

      <div class="sc-form-grid">
        <div class="sc-field">
          <label class="sc-field-label" for="${uid}-time">${labels.form_time_label}</label>
          <input
            id="${uid}-time"
            class="sc-time-input"
            type="time"
            required
            aria-invalid=${validationIssue?.code === "invalid_time" ? "true" : nothing}
            .value=${live(draft.timeText)}
            ?disabled=${saving}
            @input=${opts.onTimeInput}
          />
        </div>

        <div class="sc-field">
          <label class="sc-field-label" for="${uid}-mode">${labels.form_mode_label}</label>
          <select
            id="${uid}-mode"
            class="mv-select sc-mode-select"
            .value=${live(draft.mode)}
            ?disabled=${saving}
            @change=${opts.onModeChange}
          >
            ${payload.allowed_modes.map(
              (mode) => html`
                <option value=${mode} ?selected=${draft.mode === mode}>
                  ${formatScheduleModeSummary(mode, null, null, payload.preset_airflows, lang)}
                </option>
              `,
            )}
          </select>
        </div>
      </div>

      ${_renderAirflowSliders(draft, saving, lang, opts.onSliderChange)}

      ${renderLiveRegion({
        role: "alert",
        politeness: "assertive",
        content: validationIssue
          ? renderAlertRow({
              severity: "error",
              title: validationIssue.message,
            })
          : nothing,
      })}

      <div class="sc-form-footer">
        <button
          type="submit"
          class="mv-btn-primary"
          aria-busy=${saving ? "true" : nothing}
          ?disabled=${Boolean(validationIssue) || saving || !effectiveAvailable}
        >
          <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
          <span>${saving ? labels.form_saving : labels.form_save_btn}</span>
        </button>
      </div>
    </form>
  `;
}
