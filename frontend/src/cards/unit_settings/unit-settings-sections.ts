/**
 * Pure section, control-curve, and field-control templates for
 * `custom:meltem-unit-settings-card`.
 */

import { html, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";

import type { AirflowSliderTone } from "../../components/airflow_slider.ts";
import type { CommonUiI18nKey } from "../../generated/i18n/common.ts";
import type { UnitSettingsCardI18nKey } from "../../generated/i18n/unit_settings.ts";
import {
  convertTemperature,
  finiteNumber,
  formatDashSep,
  formatDecimal,
  formatInteger,
  formatPercent,
  isGermanLang,
  ownGet,
  safeDomId,
} from "../../shared/format.ts";
import type {
  SettingFieldPayload,
  SwitchSettingFieldPayload,
  UnitSettingsPayload,
  WriteStatusKind,
} from "../../types.ts";
import { cleanConfigString } from "../base_card.ts";
import { renderEmptyState, renderEntityChip } from "../chrome.ts";
import { canNavigateRoom, handleSpaLinkClick, type TerminalWriteIssueKind } from "../shared.ts";
import { renderControlCurveSvg } from "./unit-settings-curve-svg.ts";
import {
  buildControlCurveGeometry,
  type CurveKind,
  effectiveSettingValue,
  effectiveSwitchValue,
  findField,
  findSwitchField,
  hasAnyDeviceKey,
  hasLedSettings,
  INTERVAL_KEYS,
  isCurveModeActive,
  isDecimalSettingField,
  isSettingFieldWritable,
  isSwitchFieldWritable,
  KEYPAD_PRESET_KEYS,
  NIGHT_PROGRAM_KEYS,
  percentToApproxAirflow,
  type SettingDraftValue,
  STANDBY_SWITCH_KEYS,
  sectionSettingKeys,
  TEMPERATURE_MAX_KEY,
  TEMPERATURE_MIN_KEY,
  TEMPERATURE_PROGRAM_KEYS,
  type UnitSettingsSectionId,
} from "./unit-settings-logic.ts";

const _MAX_INPUT_CH = 8;

interface WriteTagSpec {
  readonly icon: string;
  readonly toneClass: "is-confirmed" | "is-pending" | "is-warn" | "is-error";
}

interface SliderRenderOptions {
  readonly tone?: AirflowSliderTone;
  readonly icon?: string;
  readonly iconToneClass?: string;
  readonly showApproxAirflow?: boolean;
  readonly inlineApproxAirflow?: boolean;
  readonly extraDisabled?: boolean;
}

interface StepperRenderOptions {
  readonly quickChips?: readonly number[];
  readonly extraDisabled?: boolean;
}

const _SUPPLY_SLIDER_OPTS: SliderRenderOptions = {
  tone: "supply",
  icon: "mdi:home-import-outline",
  iconToneClass: "us-tone-supply",
};

const _EXTRACT_SLIDER_OPTS: SliderRenderOptions = {
  tone: "extract",
  icon: "mdi:home-export-outline",
  iconToneClass: "us-tone-extract",
};

const _WRITE_TAG_SPECS: Readonly<Record<Exclude<WriteStatusKind, "superseded">, WriteTagSpec>> = {
  confirmed: { icon: "mdi:check-circle-outline", toneClass: "is-confirmed" },
  pending: { icon: "mdi:progress-clock", toneClass: "is-pending" },
  mismatch: { icon: "mdi:alert-outline", toneClass: "is-warn" },
  unconfirmed: { icon: "mdi:clock-alert-outline", toneClass: "is-warn" },
  unverifiable: { icon: "mdi:information-outline", toneClass: "is-pending" },
  failed: { icon: "mdi:alert-circle-outline", toneClass: "is-error" },
};

const _SECTION_ICONS: Readonly<Record<UnitSettingsSectionId, string>> = {
  keypad: "mdi:dialpad",
  programs: "mdi:calendar-clock",
  cross_air: "mdi:swap-horizontal",
  standby: "mdi:volume-low",
  sensors: "mdi:tune-vertical",
  external_input: "mdi:electric-switch",
};

const _SECTION_TITLES: Readonly<Record<UnitSettingsSectionId, UnitSettingsCardI18nKey>> = {
  keypad: "section_keypad_intensive",
  programs: "section_app_programs",
  cross_air: "section_cross_air",
  standby: "section_standby",
  sensors: "section_sensor_curves",
  external_input: "section_external_input",
};

const _SWITCH_DESC_MAP: Readonly<Record<string, UnitSettingsCardI18nKey>> = {
  keypad_enabled: "field_keypad_enabled_desc",
  standby_close_flaps: "field_standby_close_flaps_desc",
  filter_buzzer_enabled: "field_filter_buzzer_enabled_desc",
  two_sensor_voc_enabled: "field_two_sensor_voc_enabled_desc",
};

const _PERCENT_AIRFLOW_KEYS = new Set([
  "humidity_min_level",
  "humidity_max_level",
  "co2_min_level",
  "co2_max_level",
  "external_input_level",
]);

export interface UnitSettingsRenderCtx {
  readonly data: UnitSettingsPayload;
  readonly applied: Readonly<Record<string, SettingDraftValue>>;
  readonly dirtyKeySet: ReadonlySet<string>;
  readonly invalidKeys: ReadonlySet<string>;
  readonly alertId: string;
}

export interface UnitSettingsSectionsView {
  readonly host: HTMLElement;
  readonly uid: string;
  readonly lang: string;
  readonly imperialTemp: boolean;
  readonly drafts: Readonly<Record<string, SettingDraftValue>>;
  readonly editingRaw: Readonly<Record<string, string>>;
  readonly saving: boolean;
  readonly startingProgram: string | null;
  readonly expandedSections: ReadonlySet<UnitSettingsSectionId>;
  readonly effectiveAvailable: boolean;
  readonly curveWidth: number;
  readonly t: (
    key: UnitSettingsCardI18nKey,
    vars?: Readonly<Record<string, string | number>>,
  ) => string;
  readonly common: (key: CommonUiI18nKey) => string;
  readonly fieldLabel: (key: string) => string;
  readonly scopedFieldLabel: (key: string) => string;
  readonly displayUnit: (unit: string, lang: string) => string;
  readonly formatValueWithUnit: (value: number, unit: string) => string;
  readonly formatInputValue: (field: SettingFieldPayload, value: number | null) => string;
  readonly worstSectionWriteIssue: (
    data: UnitSettingsPayload,
    keys: readonly string[],
  ) => TerminalWriteIssueKind | null;
  readonly isConfirmedVisible: (key: string) => boolean;
  readonly sectionSummary: (
    sectionId: UnitSettingsSectionId,
    data: UnitSettingsPayload,
    applied: Readonly<Record<string, SettingDraftValue>>,
  ) => string;
  readonly onStep: (field: SettingFieldPayload, direction: -1 | 1) => void;
  readonly onQuickChip: (field: SettingFieldPayload, value: number) => void;
  readonly onSliderPreview: (
    field: SettingFieldPayload,
    ev: CustomEvent<{ value: number }>,
  ) => void;
  readonly onSliderCommit: (field: SettingFieldPayload, ev: CustomEvent<{ value: number }>) => void;
  readonly onSliderCancel: (field: SettingFieldPayload) => void;
  readonly onSwitchToggle: (field: SwitchSettingFieldPayload) => void;
  readonly onNumberTyping: (field: SettingFieldPayload, ev: Event) => void;
  readonly onNumberKeyDown: (field: SettingFieldPayload, ev: KeyboardEvent) => void;
  readonly onNumberBlur: (field: SettingFieldPayload, ev: Event) => void;
  readonly onNumberInput: (field: SettingFieldPayload, ev: Event) => void;
  readonly onStartProgram: (program: string) => void;
  readonly onToggleSection: (sectionId: UnitSettingsSectionId) => void;
}

function _renderWriteTag(
  view: UnitSettingsSectionsView,
  status: WriteStatusKind | null,
  detail: string | null,
  scopedLabel: string,
): TemplateResult | typeof nothing {
  if (!status || status === "superseded") return nothing;
  const spec = ownGet(_WRITE_TAG_SPECS, status);
  if (!spec) return nothing;
  const statusText = view.common(status);
  const cleanDetail = cleanConfigString(detail);
  if ((status === "confirmed" || status === "pending") && !cleanDetail) {
    return html`
      <span
        class="us-write-tag ${spec.toneClass}"
        role="img"
        aria-label=${`${scopedLabel}: ${statusText}`}
        title=${statusText}
      >
        <ha-icon icon=${spec.icon} aria-hidden="true"></ha-icon>
      </span>
    `;
  }
  const tipText = cleanDetail ? `${statusText}: ${cleanDetail}` : statusText;
  return html`
    <mv-tooltip
      class="us-write-tip ${spec.toneClass}"
      .text=${tipText}
      .label=${`${scopedLabel}: ${statusText}`}
    >
      <ha-icon icon=${spec.icon} aria-hidden="true"></ha-icon>
    </mv-tooltip>
  `;
}

function _renderDeviceLink(deviceUrl: string, t: UnitSettingsSectionsView["t"]): TemplateResult {
  return html`
    <a
      class="mv-btn-secondary"
      href=${deviceUrl}
      @click=${(ev: MouseEvent) => handleSpaLinkClick(ev, deviceUrl)}
    >
      <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
      <span>${t("open_device_settings")}</span>
    </a>
  `;
}

function _formatQuickChipLabel(
  view: UnitSettingsSectionsView,
  field: SettingFieldPayload,
  chipVal: number,
): string {
  const { lang } = view;
  if (field.key === "mode_led_on_time" || field.key === "status_led_on_time") {
    return chipVal === 0
      ? view.t("chip_off")
      : view.t("chip_seconds", { value: formatInteger(chipVal, lang) });
  }
  if (field.key === "night_ventilation_duration" && chipVal >= 60 && chipVal % 60 === 0) {
    return view.t("chip_hours", { value: formatInteger(chipVal / 60, lang) });
  }
  if (field.unit === "min") {
    return view.t("chip_minutes", { value: formatInteger(chipVal, lang) });
  }
  return formatInteger(chipVal, lang);
}

function _renderSliderField(
  view: UnitSettingsSectionsView,
  field: SettingFieldPayload,
  ctx: UnitSettingsRenderCtx,
  opts: SliderRenderOptions = {},
): TemplateResult {
  const { data, applied, dirtyKeySet, invalidKeys } = ctx;
  const { lang } = view;
  const val = effectiveSettingValue(field, view.drafts, applied);
  const dirty = dirtyKeySet.has(field.key);
  const isInvalid = invalidKeys.has(field.key);
  const label = view.fieldLabel(field.key);
  const scopedLabel = view.scopedFieldLabel(field.key);
  const writable = isSettingFieldWritable(data, field, view.drafts, applied);
  const isDisabled = !writable || Boolean(opts.extraDisabled) || view.saving;
  const approxM3h =
    opts.showApproxAirflow || opts.inlineApproxAirflow || _PERCENT_AIRFLOW_KEYS.has(field.key)
      ? percentToApproxAirflow(val, data.max_airflow)
      : null;
  const useInlineApprox = Boolean(opts.inlineApproxAirflow) && val !== null && approxM3h !== null;
  const showFooterApprox = approxM3h !== null && !useInlineApprox;
  const unitLabel = view.displayUnit(field.unit, lang);
  const baseDisplay =
    val !== null ? view.formatValueWithUnit(val, field.unit) : view.common("unsynced");
  const valueDisplay = useInlineApprox
    ? `${baseDisplay} · ${view.t("level_m3h_hint", { m3h: formatInteger(approxM3h, lang) })}`
    : baseDisplay;

  const isConfirmedStatus = field.write_status === "confirmed";
  const inlineWriteTag =
    isConfirmedStatus && view.isConfirmedVisible(field.key)
      ? _renderWriteTag(view, field.write_status, field.write_status_detail, scopedLabel)
      : nothing;
  const footerWriteTag =
    field.write_status && !isConfirmedStatus
      ? _renderWriteTag(view, field.write_status, field.write_status_detail, scopedLabel)
      : nothing;

  return html`
    <div
      class="us-field us-field-slider ${dirty ? "is-dirty" : ""} ${isInvalid ? "is-invalid" : ""} ${opts.extraDisabled ? "is-disabled" : ""} ${useInlineApprox ? "has-inline-approx" : ""}"
      data-field-key=${field.key}
    >
      <div class="us-field-copy">
        <span class="us-field-label-wrap">
          ${
            opts.icon
              ? html`<ha-icon
                  class=${opts.iconToneClass ?? nothing}
                  icon=${opts.icon}
                  aria-hidden="true"
                ></ha-icon>`
              : nothing
          }
          <span class="us-field-label" title=${label}>${label}</span>
          ${dirty ? html`<span class="us-dirty-dot" aria-hidden="true"></span>` : nothing}
          ${inlineWriteTag}
        </span>
        ${
          showFooterApprox || footerWriteTag !== nothing
            ? html`
                <div class="us-field-foot">
                  ${
                    showFooterApprox
                      ? html`<span class="us-m3h-hint">
                          ${view.t("level_m3h_hint", { m3h: formatInteger(approxM3h, lang) })}
                        </span>`
                      : nothing
                  }
                  ${footerWriteTag}
                </div>
              `
            : nothing
        }
      </div>

      <div class="us-field-control">
        <div class="us-slider-row">
          <button
            type="button"
            class="us-step-btn"
            aria-label=${view.t("decrease_value", { field: scopedLabel })}
            ?disabled=${isDisabled || (val !== null && val <= field.min_value)}
            @click=${() => view.onStep(field, -1)}
          >
            <ha-icon icon="mdi:minus" aria-hidden="true"></ha-icon>
          </button>
          <mv-airflow-slider
            class="us-slider"
            .value=${val ?? field.min_value}
            .min=${field.min_value}
            .max=${field.max_value}
            .step=${field.step}
            .tone=${opts.tone ?? "balanced"}
            .label=${scopedLabel}
            .unitLabel=${unitLabel}
            .language=${lang}
            ?disabled=${isDisabled}
            ?invalid=${isInvalid}
            @airflow-preview=${(ev: CustomEvent<{ value: number }>) =>
              view.onSliderPreview(field, ev)}
            @airflow-commit=${(ev: CustomEvent<{ value: number }>) => view.onSliderCommit(field, ev)}
            @airflow-cancel=${() => view.onSliderCancel(field)}
          ></mv-airflow-slider>
          <button
            type="button"
            class="us-step-btn"
            aria-label=${view.t("increase_value", { field: scopedLabel })}
            ?disabled=${isDisabled || (val !== null && val >= field.max_value)}
            @click=${() => view.onStep(field, 1)}
          >
            <ha-icon icon="mdi:plus" aria-hidden="true"></ha-icon>
          </button>
        </div>
        <span class="us-value-wrap">
          <span class="us-value-text ${isInvalid ? "is-invalid" : dirty ? "is-dirty" : ""}">
            ${valueDisplay}
          </span>
        </span>
      </div>
    </div>
  `;
}

function _renderStepperField(
  view: UnitSettingsSectionsView,
  field: SettingFieldPayload,
  ctx: UnitSettingsRenderCtx,
  opts: StepperRenderOptions = {},
): TemplateResult {
  const { data, applied, dirtyKeySet, invalidKeys, alertId } = ctx;
  const { lang } = view;
  const isDecimal = isDecimalSettingField(field);
  const val = effectiveSettingValue(field, view.drafts, applied);
  const displayValue = Object.hasOwn(view.editingRaw, field.key)
    ? (ownGet(view.editingRaw, field.key) ?? "")
    : view.formatInputValue(field, val);
  const dirty = dirtyKeySet.has(field.key);
  const isInvalid = invalidKeys.has(field.key);
  const label = view.fieldLabel(field.key);
  const scopedLabel = view.scopedFieldLabel(field.key);
  const writable = isSettingFieldWritable(data, field, view.drafts, applied);
  const isDisabled = !writable || Boolean(opts.extraDisabled) || view.saving;
  const displayUnit = view.displayUnit(field.unit, lang);
  const unitSep = displayUnit === "%" && !isGermanLang(lang) ? "" : "\u00a0";
  const fmtMin = isDecimal
    ? formatDecimal(field.min_value, 1, lang)
    : formatInteger(field.min_value, lang);
  const fmtMax = isDecimal
    ? formatDecimal(field.max_value, 1, lang)
    : formatInteger(field.max_value, lang);
  const rangeText = `${fmtMin}–${fmtMax}${unitSep}${displayUnit}`;
  const inputCh = Math.min(_MAX_INPUT_CH, Math.max(2, displayValue.length)) + 0.8;
  const footId = `${view.uid}-foot-${safeDomId(field.key)}`;
  const describedBy = isInvalid ? `${footId} ${alertId}` : footId;
  const isConfirmedStatus = field.write_status === "confirmed";
  const inlineWriteTag =
    isConfirmedStatus && view.isConfirmedVisible(field.key)
      ? _renderWriteTag(view, field.write_status, field.write_status_detail, scopedLabel)
      : nothing;
  const footerWriteTag =
    field.write_status && !isConfirmedStatus
      ? _renderWriteTag(view, field.write_status, field.write_status_detail, scopedLabel)
      : nothing;

  const imperialStepperHint =
    view.imperialTemp && field.unit === "°C" && val !== null
      ? ` (${formatDecimal(convertTemperature(val, "°F"), 1, lang)}\u00a0°F)`
      : "";

  return html`
    <div
      class="us-field us-field-stepper ${dirty ? "is-dirty" : ""} ${isInvalid ? "is-invalid" : ""} ${opts.extraDisabled ? "is-disabled" : ""}"
      role="group"
      aria-label=${scopedLabel}
      data-field-key=${field.key}
    >
      <div class="us-field-copy">
        <span class="us-field-label-wrap">
          <span class="us-field-label" title=${label}>${label}</span>
          ${dirty ? html`<span class="us-dirty-dot" aria-hidden="true"></span>` : nothing}
          ${inlineWriteTag}
        </span>
        <div class="us-field-foot">
          <span id=${footId}
            >${val === null && !field.synced ? view.common("unsynced") : rangeText}${
              imperialStepperHint
                ? html`<span class="us-imperial-hint">${imperialStepperHint}</span>`
                : nothing
            }</span
          >
          ${footerWriteTag}
        </div>
      </div>

      <div class="us-field-control">
        ${
          opts.quickChips && opts.quickChips.length > 0
            ? html`
                <span class="us-quick-chips">
                  ${opts.quickChips.map(
                    (chipVal) => html`
                      <button
                        type="button"
                        class="mv-chip us-quick-chip ${val === chipVal ? "is-active" : ""}"
                        data-chip-value=${chipVal}
                        ?disabled=${isDisabled}
                        @click=${() => view.onQuickChip(field, chipVal)}
                      >
                        ${_formatQuickChipLabel(view, field, chipVal)}
                      </button>
                    `,
                  )}
                </span>
              `
            : nothing
        }
        <div class="us-stepper">
          <button
            type="button"
            class="us-step-btn"
            aria-label=${view.t("decrease_value", { field: scopedLabel })}
            ?disabled=${isDisabled || (val !== null && val <= field.min_value)}
            @click=${() => view.onStep(field, -1)}
          >
            <ha-icon icon="mdi:minus" aria-hidden="true"></ha-icon>
          </button>
          <label class="us-num-wrap" title=${rangeText}>
            <span class="us-num-inner">
              <input
                type=${isDecimal ? "text" : "number"}
                inputmode=${isDecimal ? "decimal" : "numeric"}
                dir="ltr"
                class="us-num-input"
                aria-label=${scopedLabel}
                aria-invalid=${isInvalid ? "true" : nothing}
                aria-describedby=${describedBy}
                min=${isDecimal ? nothing : field.min_value}
                max=${isDecimal ? nothing : field.max_value}
                step=${isDecimal ? nothing : field.step}
                style=${`width: ${inputCh}ch`}
                .value=${live(displayValue)}
                placeholder="—"
                ?disabled=${isDisabled}
                @input=${(ev: Event) => view.onNumberTyping(field, ev)}
                @keydown=${(ev: KeyboardEvent) => view.onNumberKeyDown(field, ev)}
                @blur=${(ev: Event) => view.onNumberBlur(field, ev)}
                @change=${(ev: Event) => view.onNumberInput(field, ev)}
              />
              <span class="us-num-unit" aria-hidden="true">${displayUnit}</span>
            </span>
          </label>
          <button
            type="button"
            class="us-step-btn"
            aria-label=${view.t("increase_value", { field: scopedLabel })}
            ?disabled=${isDisabled || (val !== null && val >= field.max_value)}
            @click=${() => view.onStep(field, 1)}
          >
            <ha-icon icon="mdi:plus" aria-hidden="true"></ha-icon>
          </button>
        </div>
      </div>
    </div>
  `;
}

function _renderSwitchRow(
  view: UnitSettingsSectionsView,
  field: SwitchSettingFieldPayload,
  ctx: UnitSettingsRenderCtx,
): TemplateResult {
  const { data, applied, dirtyKeySet } = ctx;
  const val = effectiveSwitchValue(field, view.drafts, applied);
  const dirty = dirtyKeySet.has(field.key);
  const label = view.fieldLabel(field.key);
  const descKey = ownGet(_SWITCH_DESC_MAP, field.key);
  const desc = descKey ? view.t(descKey) : "";
  const writable = isSwitchFieldWritable(data, field, applied);
  const isDisabled = !writable || view.saving;
  const labelId = `${view.uid}-sw-lbl-${safeDomId(field.key)}`;
  const descId = `${view.uid}-sw-desc-${safeDomId(field.key)}`;
  const showWriteTag = field.write_status !== "confirmed" || view.isConfirmedVisible(field.key);

  return html`
    <div class="us-switch-row" data-field-key=${field.key}>
      <div class="us-switch-copy">
        <span class="us-switch-label-row">
          <span id=${labelId}>${label}</span>
          ${dirty ? html`<span class="us-dirty-dot" aria-hidden="true"></span>` : nothing}
          ${
            showWriteTag
              ? _renderWriteTag(view, field.write_status, field.write_status_detail, label)
              : nothing
          }
        </span>
        ${desc ? html`<span id=${descId} class="us-switch-desc">${desc}</span>` : nothing}
      </div>
      <button
        type="button"
        role="switch"
        class="mv-switch"
        aria-checked=${val === true ? "true" : "false"}
        aria-labelledby=${labelId}
        aria-describedby=${desc ? descId : nothing}
        ?disabled=${isDisabled}
        @click=${() => view.onSwitchToggle(field)}
      >
        <span class="mv-switch-thumb" aria-hidden="true"></span>
      </button>
    </div>
  `;
}

function _renderProgramAction(
  view: UnitSettingsSectionsView,
  program: string,
  data: UnitSettingsPayload,
): TemplateResult | typeof nothing {
  const isActive = view.effectiveAvailable && data.operation_mode === program;
  if (isActive) {
    return html`<span class="mv-chip is-compact is-ok">${view.t("program_active_badge")}</span>`;
  }
  const entityId = cleanConfigString(ownGet(data.entities, "operation_mode"));
  if (!entityId || !data.available_programs.includes(program)) return nothing;
  const busy = view.startingProgram === program;
  return html`
    <button
      type="button"
      class="mv-chip us-prog-start-btn"
      data-start-program=${program}
      aria-busy=${busy ? "true" : nothing}
      ?disabled=${!view.effectiveAvailable || Boolean(view.startingProgram)}
      @click=${() => view.onStartProgram(program)}
    >
      <ha-icon icon="mdi:play" aria-hidden="true"></ha-icon>
      <span>${view.t("program_start_btn")}</span>
    </button>
  `;
}

function _optSlider(
  view: UnitSettingsSectionsView,
  ctx: UnitSettingsRenderCtx,
  key: string,
  opts?: SliderRenderOptions,
): TemplateResult | typeof nothing {
  const field = findField(ctx.data, key);
  return field ? _renderSliderField(view, field, ctx, opts) : nothing;
}

function _optStepper(
  view: UnitSettingsSectionsView,
  ctx: UnitSettingsRenderCtx,
  key: string,
  opts?: StepperRenderOptions,
): TemplateResult | typeof nothing {
  const field = findField(ctx.data, key);
  return field ? _renderStepperField(view, field, ctx, opts) : nothing;
}

function _optSwitch(
  view: UnitSettingsSectionsView,
  ctx: UnitSettingsRenderCtx,
  key: string,
): TemplateResult | typeof nothing {
  const field = findSwitchField(ctx.data, key);
  return field ? _renderSwitchRow(view, field, ctx) : nothing;
}

function _sectionTitleKey(
  sectionId: UnitSettingsSectionId,
  data: UnitSettingsPayload,
): UnitSettingsCardI18nKey {
  if (sectionId === "standby" && hasLedSettings(data)) {
    return "section_standby_leds";
  }
  return _SECTION_TITLES[sectionId];
}

function _renderKeypadBody(
  view: UnitSettingsSectionsView,
  ctx: UnitSettingsRenderCtx,
): TemplateResult {
  const presetFields = KEYPAD_PRESET_KEYS.map((k) => findField(ctx.data, k)).filter(
    (f): f is SettingFieldPayload => f !== undefined,
  );
  const hasIntensive =
    findField(ctx.data, "intensive_airflow") || findField(ctx.data, "intensive_duration");
  const hasKey4 =
    findField(ctx.data, "keypad_key4_supply_airflow") ||
    findField(ctx.data, "keypad_key4_extract_airflow");
  const keypadSwitchRow = _optSwitch(view, ctx, "keypad_enabled");

  return html`
    ${
      presetFields.length > 0
        ? html`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${view.t("subgroup_keypad_presets")}</span>
              </div>
              <div class="us-grid-3">
                ${presetFields.map((f) => _renderSliderField(view, f, ctx))}
              </div>
            </div>
          `
        : nothing
    }
    ${
      hasKey4
        ? html`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${view.t("subgroup_keypad_key4")}</span>
              </div>
              <div class="us-grid-2">
                ${_optSlider(view, ctx, "keypad_key4_supply_airflow", _SUPPLY_SLIDER_OPTS)}
                ${_optSlider(view, ctx, "keypad_key4_extract_airflow", _EXTRACT_SLIDER_OPTS)}
              </div>
            </div>
          `
        : nothing
    }
    ${
      hasIntensive
        ? html`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">
                  <ha-icon class="us-tone-intensive" icon="mdi:lightning-bolt" aria-hidden="true"></ha-icon>
                  <span>${view.t(hasKey4 ? "subgroup_intensive_key5" : "subgroup_intensive")}</span>
                </span>
              </div>
              <div class="us-grid-2">
                ${_optSlider(view, ctx, "intensive_airflow", { tone: "intensive" })}
                ${_optStepper(view, ctx, "intensive_duration", { quickChips: [15, 30, 60] })}
              </div>
            </div>
          `
        : nothing
    }
    ${
      keypadSwitchRow !== nothing
        ? html`
            <div class="us-block">
              <div class="us-switch-list">${keypadSwitchRow}</div>
            </div>
          `
        : nothing
    }
  `;
}

function _renderProgramsBody(
  view: UnitSettingsSectionsView,
  ctx: UnitSettingsRenderCtx,
): TemplateResult {
  const { lang } = view;
  const { data, applied } = ctx;
  const hasInterval = hasAnyDeviceKey(data, INTERVAL_KEYS);
  const hasTemp = hasAnyDeviceKey(data, TEMPERATURE_PROGRAM_KEYS);
  const hasNight = hasAnyDeviceKey(data, NIGHT_PROGRAM_KEYS);

  const tempMin = findField(data, TEMPERATURE_MIN_KEY);
  const tempMax = findField(data, TEMPERATURE_MAX_KEY);
  const tempMinVal = tempMin ? effectiveSettingValue(tempMin, view.drafts, applied) : null;
  const tempMaxVal = tempMax ? effectiveSettingValue(tempMax, view.drafts, applied) : null;
  const tempValid = tempMinVal !== null && tempMaxVal !== null && tempMinVal <= tempMaxVal;
  const leftPct = tempMinVal !== null ? Math.max(0, Math.min(100, (tempMinVal / 50) * 100)) : 0;
  const widthPct = tempValid ? Math.max(2, ((tempMaxVal - tempMinVal) / 50) * 100) : 0;

  return html`
    ${
      hasInterval
        ? html`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${view.t("subgroup_interval")}</span>
                ${_renderProgramAction(view, "interval", data)}
              </div>
              <div class="us-grid-2">
                ${_optSlider(view, ctx, "interval_operating_airflow")}
                ${_optSlider(view, ctx, "interval_pause_airflow")}
              </div>
              <div class="us-grid-2">
                ${_optStepper(view, ctx, "interval_operating_time", { quickChips: [30, 60, 120] })}
                ${_optStepper(view, ctx, "interval_pause_time", { quickChips: [30, 60, 120] })}
              </div>
            </div>
          `
        : nothing
    }
    ${
      hasTemp
        ? html`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${view.t("subgroup_temperature")}</span>
                ${_renderProgramAction(view, "temperature_program", data)}
              </div>
              ${_optSlider(view, ctx, "temperature_program_airflow")}
              ${
                tempMin && tempMax
                  ? html`
                      <div
                        class="us-temp-window"
                        dir="ltr"
                        role="img"
                        aria-label=${view.t("temp_window_aria", {
                          min: formatDecimal(tempMinVal, 1, lang),
                          max: formatDecimal(tempMaxVal, 1, lang),
                        })}
                      >
                        <div class="us-temp-scale" aria-hidden="true">
                          <span>0&#160;°C</span>
                          <span class="us-temp-range-label ${!tempValid ? "is-invalid" : ""}">
                            ${`${formatDecimal(tempMinVal, 1, lang)}–${formatDecimal(tempMaxVal, 1, lang)}\u00a0°C`}${
                              view.imperialTemp && tempMinVal !== null && tempMaxVal !== null
                                ? html`<span class="us-imperial-hint"
                                    >${` (${formatDecimal(convertTemperature(tempMinVal, "°F"), 1, lang)}–${formatDecimal(convertTemperature(tempMaxVal, "°F"), 1, lang)}\u00a0°F)`}</span
                                  >`
                                : nothing
                            }
                          </span>
                          <span>50&#160;°C</span>
                        </div>
                        <div class="us-temp-bar" aria-hidden="true">
                          ${
                            tempValid
                              ? html`<div
                                  class="us-temp-fill"
                                  style=${`left:${leftPct.toFixed(1)}%;width:${widthPct.toFixed(1)}%`}
                                ></div>`
                              : nothing
                          }
                        </div>
                      </div>
                      <div class="us-grid-2">
                        ${_optStepper(view, ctx, TEMPERATURE_MIN_KEY)}
                        ${_optStepper(view, ctx, TEMPERATURE_MAX_KEY)}
                      </div>
                    `
                  : nothing
              }
            </div>
          `
        : nothing
    }
    ${
      hasNight
        ? html`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${view.t("subgroup_night")}</span>
                ${_renderProgramAction(view, "night_ventilation", data)}
              </div>
              <div class="us-grid-2">
                ${_optSlider(view, ctx, "night_ventilation_supply_airflow", _SUPPLY_SLIDER_OPTS)}
                ${_optSlider(view, ctx, "night_ventilation_extract_airflow", _EXTRACT_SLIDER_OPTS)}
              </div>
              ${_optStepper(view, ctx, "night_ventilation_duration", { quickChips: [180, 360, 480] })}
            </div>
          `
        : nothing
    }
  `;
}

function _renderCrossAirBody(
  view: UnitSettingsSectionsView,
  ctx: UnitSettingsRenderCtx,
): TemplateResult {
  return html`
    <div class="us-block">
      <p class="us-note">${view.t("cross_air_hardware_note")}</p>
      <div class="us-split-cols">
        <div class="us-split-col">
          <span class="us-block-title">
            <ha-icon class="us-tone-supply" icon="mdi:home-import-outline" aria-hidden="true"></ha-icon>
            <span>${view.t("subgroup_cross_air_supply")}</span>
          </span>
          ${_optSlider(view, ctx, "cross_air_supply_mode_supply_airflow", _SUPPLY_SLIDER_OPTS)}
          ${_optSlider(view, ctx, "cross_air_supply_mode_extract_airflow", _EXTRACT_SLIDER_OPTS)}
        </div>
        <div class="us-split-col">
          <span class="us-block-title">
            <ha-icon class="us-tone-extract" icon="mdi:home-export-outline" aria-hidden="true"></ha-icon>
            <span>${view.t("subgroup_cross_air_extract")}</span>
          </span>
          ${_optSlider(view, ctx, "cross_air_extract_mode_supply_airflow", _SUPPLY_SLIDER_OPTS)}
          ${_optSlider(view, ctx, "cross_air_extract_mode_extract_airflow", _EXTRACT_SLIDER_OPTS)}
        </div>
      </div>
    </div>
  `;
}

function _renderStandbyBody(
  view: UnitSettingsSectionsView,
  ctx: UnitSettingsRenderCtx,
): TemplateResult {
  const hasTiming = Boolean(
    findField(ctx.data, "standby_pause_time") ||
      findField(ctx.data, "standby_sample_time") ||
      findField(ctx.data, "standby_sample_airflow"),
  );
  const switches = STANDBY_SWITCH_KEYS.map((k) => findSwitchField(ctx.data, k)).filter(
    (s): s is SwitchSettingFieldPayload => s !== undefined,
  );
  const hasLeds = hasLedSettings(ctx.data);

  return html`
    ${
      hasTiming
        ? html`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${view.t("subgroup_standby_timing")}</span>
              </div>
              <p class="us-note">${view.t("standby_timing_note")}</p>
              <div class="us-grid-2">
                ${_optStepper(view, ctx, "standby_pause_time", { quickChips: [30, 60, 120] })}
                ${_optStepper(view, ctx, "standby_sample_time", { quickChips: [5, 10, 15] })}
              </div>
              ${_optSlider(view, ctx, "standby_sample_airflow")}
            </div>
          `
        : nothing
    }
    ${
      switches.length > 0
        ? html`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${view.t("subgroup_standby_switches")}</span>
              </div>
              <div class="us-switch-list">
                ${switches.map((sw) => _renderSwitchRow(view, sw, ctx))}
              </div>
            </div>
          `
        : nothing
    }
    ${
      hasLeds
        ? html`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${view.t("subgroup_standby_leds")}</span>
              </div>
              <div class="us-grid-2">
                ${_optStepper(view, ctx, "mode_led_on_time", { quickChips: [0, 10, 30, 180] })}
                ${_optStepper(view, ctx, "status_led_on_time", { quickChips: [0, 10, 30, 180] })}
              </div>
            </div>
          `
        : nothing
    }
  `;
}

function _renderCurveColumn(
  view: UnitSettingsSectionsView,
  kind: CurveKind,
  fields: readonly SettingFieldPayload[],
  liveValue: number | null,
  ctx: UnitSettingsRenderCtx,
): TemplateResult {
  const { data, applied } = ctx;
  const { lang } = view;
  const isCo2 = kind === "co2";
  const accent = isCo2 ? "var(--mv-co2-color, #8b5cf6)" : "var(--mv-supply-color, #0288d1)";
  const gradId = `${view.uid}-${kind}-grad`;
  const startKey = `${kind}_starting_point`;
  const minKey = `${kind}_min_level`;
  const maxKey = `${kind}_max_level`;
  const startField = fields.find((f) => f.key === startKey);
  const minField = fields.find((f) => f.key === minKey);
  const maxField = fields.find((f) => f.key === maxKey);

  const startVal = startField ? effectiveSettingValue(startField, view.drafts, applied) : null;
  const minVal = minField ? effectiveSettingValue(minField, view.drafts, applied) : null;
  const maxVal = maxField ? effectiveSettingValue(maxField, view.drafts, applied) : null;
  const finiteLive = finiteNumber(liveValue);
  const curveW = Math.max(240, Math.min(740, Math.round(view.curveWidth)));
  const curveH = curveW >= 480 ? 156 : 136;
  const geom = buildControlCurveGeometry(
    kind,
    startVal,
    minVal,
    maxVal,
    finiteLive,
    curveW,
    curveH,
  );
  const curveActive = view.effectiveAvailable && isCurveModeActive(kind, data.operation_mode);
  const liveShortText =
    finiteLive !== null
      ? isCo2
        ? `${formatInteger(finiteLive, lang)}\u00a0ppm`
        : formatPercent(finiteLive, 0, lang)
      : "";
  const liveBadgeText = liveShortText ? view.t("curve_live_badge", { value: liveShortText }) : "";
  const liveEntityId =
    cleanConfigString(ownGet(data.entities, isCo2 ? "co2_extract_air" : "humidity_extract_air")) ??
    null;
  const ariaLabel = view.t(isCo2 ? "curve_aria_co2" : "curve_aria_humidity", {
    start: formatInteger(startVal, lang),
    min: formatInteger(minVal, lang),
    max: formatInteger(maxVal, lang),
  });
  const liveStroke = geom.liveActive
    ? "var(--warning-color, #ffa600)"
    : "var(--mv-outdoor-color, #26a69a)";

  return html`
    <div class="us-curve-col" data-curve=${kind}>
      <div class="us-block-head">
        <span class="us-block-title">
          <ha-icon
            class=${isCo2 ? "us-tone-co2" : "us-tone-supply"}
            icon=${isCo2 ? "mdi:molecule-co2" : "mdi:water-percent"}
            aria-hidden="true"
          ></ha-icon>
          <span>${view.t(isCo2 ? "co2_curve_title" : "humidity_curve_title")}</span>
        </span>
        ${curveActive ? html`<span class="mv-chip is-compact is-ok">${view.common("active")}</span>` : nothing}
      </div>

      <div class="us-curve-wrap">
        ${
          liveBadgeText
            ? html`
                <div class="us-curve-plot-head">
                  ${renderEntityChip(view.host, {
                    entityId: liveEntityId,
                    label: html`
                      <span
                        class="us-live-dot${geom.liveActive ? " is-active" : ""}"
                        aria-hidden="true"
                      ></span>
                      <span>${liveBadgeText}</span>
                    `,
                    tone: geom.liveActive ? "warn" : undefined,
                    extraClass: liveEntityId ? "us-live-chip" : undefined,
                    ariaLabel: liveEntityId
                      ? `${liveBadgeText}${formatDashSep(lang)}${view.common("open_details")}`
                      : undefined,
                  })}
                </div>
              `
            : nothing
        }
        ${renderControlCurveSvg({
          kind,
          geom,
          startVal,
          accent,
          gradId,
          liveStroke,
          ariaLabel,
          lang,
        })}
        <p class="us-curve-caption">${view.t("curve_schematic_note")}</p>
      </div>

      ${_optStepper(view, ctx, startKey)}
      <div class="us-grid-2">
        ${_optSlider(view, ctx, minKey, { showApproxAirflow: true })}
        ${_optSlider(view, ctx, maxKey, { showApproxAirflow: true })}
      </div>
    </div>
  `;
}

function _renderSensorsBody(
  view: UnitSettingsSectionsView,
  ctx: UnitSettingsRenderCtx,
): TemplateResult {
  const { data, applied } = ctx;
  const hasCurves = data.supports_humidity_control || data.supports_co2_control;
  const vocSwitch = findSwitchField(data, "two_sensor_voc_enabled");
  const vocEnabled = vocSwitch
    ? effectiveSwitchValue(vocSwitch, view.drafts, applied) !== false
    : true;
  const hasVoc = Boolean(
    vocSwitch ||
      findField(data, "two_sensor_voc_threshold") ||
      findField(data, "two_sensor_voc_min_supply_airflow") ||
      findField(data, "two_sensor_voc_delay"),
  );

  return html`
    ${
      hasCurves
        ? html`
            <div class="us-block">
              <div
                class="us-curves-grid ${
                  data.supports_humidity_control && data.supports_co2_control ? "has-two" : ""
                }"
              >
                ${
                  data.supports_humidity_control
                    ? _renderCurveColumn(
                        view,
                        "humidity",
                        data.humidity_settings,
                        data.humidity_extract_air,
                        ctx,
                      )
                    : nothing
                }
                ${
                  data.supports_co2_control
                    ? _renderCurveColumn(view, "co2", data.co2_settings, data.co2_extract_air, ctx)
                    : nothing
                }
              </div>
            </div>
          `
        : nothing
    }
    ${
      hasVoc
        ? html`
            <div class="us-block">
              <div class="us-block-head">
                <span class="us-block-title">${view.t("subgroup_two_sensor_voc")}</span>
              </div>
              ${
                vocSwitch
                  ? html`<div class="us-switch-list">${_renderSwitchRow(view, vocSwitch, ctx)}</div>`
                  : nothing
              }
              <div class="us-grid-3">
                ${_optStepper(view, ctx, "two_sensor_voc_threshold", { extraDisabled: !vocEnabled })}
                ${_optSlider(view, ctx, "two_sensor_voc_min_supply_airflow", {
                  ..._SUPPLY_SLIDER_OPTS,
                  extraDisabled: !vocEnabled,
                })}
                ${_optStepper(view, ctx, "two_sensor_voc_delay", { extraDisabled: !vocEnabled })}
              </div>
            </div>
          `
        : nothing
    }
  `;
}

function _renderExternalInputBody(
  view: UnitSettingsSectionsView,
  ctx: UnitSettingsRenderCtx,
): TemplateResult {
  const { data, applied } = ctx;
  const enabledFields = data.external_input_settings.filter((f) => f.enabled);
  const deviceUrl = canNavigateRoom(data.device_url, false) ? data.device_url.trim() : null;
  if (!data.external_input_enabled || enabledFields.length === 0) {
    return html`
      <div class="us-block">
        <div class="us-optin-box">
          <span class="us-optin-text">${view.t("external_input_disabled_hint")}</span>
          ${deviceUrl ? _renderDeviceLink(deviceUrl, view.t) : nothing}
        </div>
      </div>
    `;
  }
  const hasDisabledSome = enabledFields.length < data.external_input_settings.length;
  const allWaiting =
    view.effectiveAvailable &&
    enabledFields.every((f) => effectiveSettingValue(f, {}, applied) === null);
  const enabledKeys = new Set(enabledFields.map((f) => f.key));
  const levelField = enabledFields.find((f) => f.key === "external_input_level");
  const delayField = enabledFields.find((f) => f.key === "external_input_on_delay");
  const runOnField = enabledFields.find((f) => f.key === "external_input_run_on");
  const levelVal = levelField ? effectiveSettingValue(levelField, view.drafts, applied) : null;
  const delayVal = delayField ? effectiveSettingValue(delayField, view.drafts, applied) : null;
  const runOnVal = runOnField ? effectiveSettingValue(runOnField, view.drafts, applied) : null;
  let sequenceSummary: string | null = null;
  if (
    levelField &&
    delayField &&
    runOnField &&
    levelVal !== null &&
    delayVal !== null &&
    runOnVal !== null
  ) {
    const approxM3h = percentToApproxAirflow(levelVal, data.max_airflow);
    const levelText =
      approxM3h !== null
        ? `${formatPercent(levelVal, 0, view.lang)} (${view.t("level_m3h_hint", { m3h: formatInteger(approxM3h, view.lang) })})`
        : formatPercent(levelVal, 0, view.lang);
    const runOnText =
      runOnVal > 0
        ? view.t("external_input_run_on_duration", {
            duration: view.formatValueWithUnit(runOnVal, runOnField.unit),
          })
        : view.t("external_input_run_on_immediate");
    sequenceSummary =
      delayVal > 0
        ? view.t("external_input_sequence_delay", {
            delay: view.formatValueWithUnit(delayVal, delayField.unit),
            level: levelText,
            run_on: runOnText,
          })
        : view.t("external_input_sequence_instant", {
            level: levelText,
            run_on: runOnText,
          });
  }

  return html`
    <div class="us-block">
      ${allWaiting ? renderEmptyState(view.t("external_input_waiting"), "mdi:clock-outline") : nothing}
      ${enabledKeys.has("external_input_level") ? _optSlider(view, ctx, "external_input_level", { inlineApproxAirflow: true }) : nothing}
      ${
        enabledKeys.has("external_input_on_delay") || enabledKeys.has("external_input_run_on")
          ? html`
              <div class="us-grid-2">
                ${enabledKeys.has("external_input_on_delay") ? _optStepper(view, ctx, "external_input_on_delay", { quickChips: [0, 1, 5] }) : nothing}
                ${enabledKeys.has("external_input_run_on") ? _optStepper(view, ctx, "external_input_run_on", { quickChips: [10, 15, 30] }) : nothing}
              </div>
            `
          : nothing
      }
      ${sequenceSummary ? html`<p class="us-ext-summary">${sequenceSummary}</p>` : nothing}
      ${
        hasDisabledSome && deviceUrl
          ? html`
              <div class="us-optin-box">
                <span class="us-optin-text">${view.t("external_input_partial_hint")}</span>
                ${_renderDeviceLink(deviceUrl, view.t)}
              </div>
            `
          : nothing
      }
    </div>
  `;
}

function _renderSectionBody(
  view: UnitSettingsSectionsView,
  sectionId: UnitSettingsSectionId,
  ctx: UnitSettingsRenderCtx,
): TemplateResult {
  switch (sectionId) {
    case "keypad":
      return _renderKeypadBody(view, ctx);
    case "programs":
      return _renderProgramsBody(view, ctx);
    case "cross_air":
      return _renderCrossAirBody(view, ctx);
    case "standby":
      return _renderStandbyBody(view, ctx);
    case "sensors":
      return _renderSensorsBody(view, ctx);
    case "external_input":
      return _renderExternalInputBody(view, ctx);
  }
}

export function renderUnitSettingsSection(
  sectionId: UnitSettingsSectionId,
  ctx: UnitSettingsRenderCtx,
  view: UnitSettingsSectionsView,
): TemplateResult {
  const { data, applied, dirtyKeySet, invalidKeys } = ctx;
  const expanded = view.expandedSections.has(sectionId);
  const bodyId =
    sectionId === "external_input" ? `${view.uid}-ext-body` : `${view.uid}-${sectionId}-body`;
  const keys = sectionSettingKeys(data, sectionId);
  const dirtyCount = keys.filter((k) => dirtyKeySet.has(k)).length;
  const hasInvalid = keys.some((k) => invalidKeys.has(k));
  const worstWriteIssue = view.worstSectionWriteIssue(data, keys);
  const summary = view.sectionSummary(sectionId, data, applied);

  return html`
    <div class="us-flat-section" data-section-wrap=${sectionId}>
      <button
        type="button"
        class="us-disclosure-btn ${hasInvalid ? "is-invalid" : dirtyCount > 0 ? "is-dirty" : ""}"
        data-section=${sectionId}
        aria-expanded=${expanded ? "true" : "false"}
        aria-controls=${expanded ? bodyId : nothing}
        @click=${() => view.onToggleSection(sectionId)}
      >
        <span class="us-disclosure-lead">
          <ha-icon
            class="us-section-icon"
            icon=${_SECTION_ICONS[sectionId]}
            aria-hidden="true"
          ></ha-icon>
          <span class="us-disclosure-text">
            <span class="us-disclosure-title-row">
              <span class="us-disclosure-title">${view.t(_sectionTitleKey(sectionId, data))}</span>
              ${
                hasInvalid
                  ? html`
                      <ha-icon
                        class="us-row-issue-icon is-error"
                        icon="mdi:alert-circle-outline"
                        aria-hidden="true"
                      ></ha-icon>
                    `
                  : !expanded && worstWriteIssue
                    ? html`
                        <ha-icon
                          class="us-row-issue-icon ${worstWriteIssue === "failed" ? "is-error" : "is-warn"}"
                          icon=${worstWriteIssue === "failed" ? "mdi:alert-circle-outline" : "mdi:alert-outline"}
                          aria-hidden="true"
                        ></ha-icon>
                        <span class="mv-sr-only">${view.common(worstWriteIssue)}</span>
                      `
                    : nothing
              }
            </span>
            ${summary ? html`<span class="us-disclosure-sub">${summary}</span>` : nothing}
          </span>
        </span>
        <span class="us-disclosure-trail">
          ${
            dirtyCount > 0
              ? html`
                  <span class="mv-chip is-compact us-unsaved-chip">
                    ${view.t("unsaved_count", { count: dirtyCount })}
                  </span>
                `
              : nothing
          }
          <ha-icon
            class="us-chevron ${expanded ? "is-open" : ""}"
            icon="mdi:chevron-down"
            aria-hidden="true"
          ></ha-icon>
        </span>
      </button>
      ${
        expanded
          ? html`
              <div id=${bodyId} class="us-disclosure-body">
                ${_renderSectionBody(view, sectionId, ctx)}
              </div>
            `
          : nothing
      }
    </div>
  `;
}

export function renderUnitSettingsSectionBody(
  sectionId: UnitSettingsSectionId,
  ctx: UnitSettingsRenderCtx,
  view: UnitSettingsSectionsView,
): TemplateResult {
  return _renderSectionBody(view, sectionId, ctx);
}

export function renderDisabledExternalFootnote(
  data: UnitSettingsPayload,
  t: UnitSettingsSectionsView["t"],
): TemplateResult | typeof nothing {
  if (data.external_input_enabled && data.external_input_settings.some((f) => f.enabled)) {
    return nothing;
  }
  const deviceUrl = canNavigateRoom(data.device_url, false) ? data.device_url.trim() : null;
  if (!deviceUrl) return nothing;
  return html`
    <div class="us-ext-footnote" data-section="external_input">
      <span class="us-ext-footnote-label">
        <ha-icon icon="mdi:electric-switch" aria-hidden="true"></ha-icon>
        <span>${t("external_input_title")}</span>
      </span>
      <a
        class="us-ext-footnote-link"
        href=${deviceUrl}
        @click=${(ev: MouseEvent) => handleSpaLinkClick(ev, deviceUrl)}
      >
        <span>${t("open_device_settings")}</span>
        <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
      </a>
    </div>
  `;
}
