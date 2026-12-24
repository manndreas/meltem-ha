/**
 * Sensor Control Curves & 230 V External Input Card (`custom:meltem-unit-settings-card`).
 *
 * Visualizes and safely edits Meltem humidity/CO₂ automation curves and strictly
 * opt-in 230 V external input settings with:
 * - Collapsible humidity and CO₂ curve disclosures with at-a-glance trigger/level
 *   summaries, active-mode badges, and live value indicators (collapsed by default
 *   for calm day-to-day room views; optional `default_expand_curves: true`),
 * - Compact SVG control-curve plots showing starting point, min→max ramp, and live value marker,
 * - Instant client-side range and `min <= max` validation,
 * - Batched Save / Discard bar writing only modified entities sequentially in a safe order
 *   (no Modbus bus flood on every click),
 * - Collapsible 230 V External Input section that never auto-enables disabled entities.
 */

import { html, LitElement, nothing, svg, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";

import "../../components/tooltip.ts";
import { WidgetDataController } from "../../controllers/widget_data.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N, type CommonUiI18nKey } from "../../generated/i18n/common.ts";
import {
  UNIT_SETTINGS_CARD_I18N,
  type UnitSettingsCardI18nKey,
} from "../../generated/i18n/unit_settings.ts";
import { formatDashSep, formatPercent, isGermanLang } from "../../shared/format.ts";
import {
  MV_ALERT_STYLES,
  MV_BUTTON_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_CONFIRM_BAR_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import { showToast } from "../../toast.ts";
import type {
  HomeAssistant,
  SettingFieldPayload,
  UnitSettingsPayload,
  WriteStatusKind,
} from "../../types.ts";
import {
  renderCardSkeleton,
  renderEmptyState,
  renderErrorBox,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { cardMeta, resolveCardSize, resolveGridOptions } from "../meta.ts";
import {
  callHaService,
  dispatchMoreInfo,
  navigateToLovelacePath,
  resolveCardLang,
  tCard,
  unrefTimer,
} from "../shared.ts";
import {
  allSettingFields,
  buildControlCurveGeometry,
  buildOrderedSettingWrites,
  type CurveKind,
  computeDirtyKeys,
  effectiveSettingValue,
  findField,
  isCurveModeActive,
  isSettingFieldWritable,
  isTerminalWriteIssue,
  normalizeSettingInput,
  percentToApproxAirflow,
  type SettingValidationIssue,
  stepSettingValue,
  type TerminalWriteIssue,
  type UnitSettingsCardConfig,
  validateSettingDrafts,
} from "./unit-settings-logic.ts";
import { UNIT_SETTINGS_STYLES } from "./unit-settings-styles.ts";

export type { UnitSettingsCardConfig };

const _APPLIED_EXPIRY_MS = 20_000;

let _curveInstanceCounter = 0;

function _normalizeTargetRef(raw: unknown): string | undefined {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    return trimmed || undefined;
  }
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return String(raw);
  }
  return undefined;
}

const _FIELD_LABEL_MAP: Readonly<Record<string, UnitSettingsCardI18nKey>> = {
  humidity_starting_point: "field_starting_point",
  humidity_min_level: "field_min_level",
  humidity_max_level: "field_max_level",
  co2_starting_point: "field_starting_point",
  co2_min_level: "field_min_level",
  co2_max_level: "field_max_level",
};

const _FIELD_COMMON_LABEL_MAP: Readonly<Record<string, CommonUiI18nKey>> = {
  external_input_level: "field_external_input_level",
  external_input_on_delay: "field_external_input_on_delay",
  external_input_run_on: "field_external_input_run_on",
};

const _PERCENT_AIRFLOW_KEYS = new Set([
  "humidity_min_level",
  "humidity_max_level",
  "co2_min_level",
  "co2_max_level",
  "external_input_level",
]);

export class MeltemUnitSettingsCard extends LitElement {
  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_ALERT_STYLES,
    MV_BUTTON_STYLES,
    MV_CHIP_STYLES,
    MV_CONFIRM_BAR_STYLES,
    UNIT_SETTINGS_STYLES,
  ];

  static override properties = {
    _config: { state: true },
    _drafts: { state: true },
    _editingRaw: { state: true },
    _applied: { state: true },
    _expandedCurves: { state: true },
    _extExpanded: { state: true },
    _saving: { state: true },
    _saveDone: { state: true },
    _saveTotal: { state: true },
    _actionError: { state: true },
  };

  static getStubConfig(): UnitSettingsCardConfig {
    return cardMeta("meltem-unit-settings-card").stubConfig() as UnitSettingsCardConfig;
  }

  static getConfigForm(): Record<string, unknown> {
    return cardMeta("meltem-unit-settings-card").configForm?.() ?? {};
  }

  private readonly _uid = `us${++_curveInstanceCounter}`;
  private readonly _ctrl: WidgetDataController<UnitSettingsPayload>;
  private _curvesUserToggled = false;
  private _lastDefaultExpandCurves: boolean | undefined;
  private _extUserToggled = false;
  private _appliedExpiryTimer: ReturnType<typeof setTimeout> | null = null;

  declare private _config: UnitSettingsCardConfig;
  declare private _drafts: Record<string, number>;
  declare private _editingRaw: Record<string, string>;
  declare private _applied: Record<string, number>;
  declare private _expandedCurves: ReadonlySet<CurveKind>;
  declare private _extExpanded: boolean;
  declare private _saving: boolean;
  declare private _saveDone: number;
  declare private _saveTotal: number;
  declare private _actionError: string | null;

  constructor() {
    super();
    this._config = {};
    this._drafts = {};
    this._editingRaw = {};
    this._applied = {};
    this._expandedCurves = new Set();
    this._extExpanded = false;
    this._saving = false;
    this._saveDone = 0;
    this._saveTotal = 0;
    this._actionError = null;

    this._ctrl = new WidgetDataController<UnitSettingsPayload>(this, {
      subscribeType: "meltem_ventilation/subscribe_unit_settings",
      fallbackType: "meltem_ventilation/unit_settings",
      getParams: () => {
        const params: Record<string, unknown> = { language: this._lang() };
        if (this._config.unit) params.unit = this._config.unit;
        if (this._config.entity) params.entity_id = this._config.entity;
        return params;
      },
      getWatchKey: () => this._computeWatchKey(),
      onData: (payload) => {
        if (payload.found && Object.keys(this._applied).length > 0) {
          const now = Date.now();
          const nextApplied = { ...this._applied };
          for (const f of allSettingFields(payload)) {
            if (!(f.key in nextApplied)) continue;
            const terminalError = isTerminalWriteIssue(f.write_status);
            const preVal = this._appliedPreValue[f.key];
            const changedFromPre = preVal !== undefined && f.value !== preVal;
            const expired = now - (this._appliedAt[f.key] ?? 0) > _APPLIED_EXPIRY_MS;
            if (f.value === nextApplied[f.key] || changedFromPre || terminalError || expired) {
              delete nextApplied[f.key];
              delete this._appliedPreValue[f.key];
              delete this._appliedAt[f.key];
            }
          }
          this._applied = nextApplied;
          this._syncAppliedExpiryTimer();
        }
        if (
          !this._extUserToggled &&
          payload.found &&
          payload.external_input_enabled &&
          !payload.supports_humidity_control &&
          !payload.supports_co2_control
        ) {
          this._extExpanded = true;
        }
      },
    });
  }

  private _saveGen = 0;
  private _appliedPreValue: Record<string, number | null> = {};
  private _appliedAt: Record<string, number> = {};

  private _clearAppliedExpiryTimer(): void {
    if (this._appliedExpiryTimer !== null) {
      clearTimeout(this._appliedExpiryTimer);
      this._appliedExpiryTimer = null;
    }
  }

  private _syncAppliedExpiryTimer(): void {
    this._clearAppliedExpiryTimer();
    const keys = Object.keys(this._applied);
    if (keys.length === 0 || !this.isConnected) return;
    const now = Date.now();
    let minRemaining = _APPLIED_EXPIRY_MS;
    for (const key of keys) {
      const elapsed = now - (this._appliedAt[key] ?? now);
      minRemaining = Math.min(minRemaining, Math.max(0, _APPLIED_EXPIRY_MS - elapsed));
    }
    this._appliedExpiryTimer = setTimeout(() => {
      this._appliedExpiryTimer = null;
      this._pruneExpiredApplied();
    }, minRemaining + 25);
    unrefTimer(this._appliedExpiryTimer);
  }

  private _pruneExpiredApplied(): void {
    const keys = Object.keys(this._applied);
    if (keys.length === 0) return;
    const now = Date.now();
    const nextApplied = { ...this._applied };
    let changed = false;
    for (const key of keys) {
      if (now - (this._appliedAt[key] ?? 0) >= _APPLIED_EXPIRY_MS) {
        delete nextApplied[key];
        delete this._appliedPreValue[key];
        delete this._appliedAt[key];
        changed = true;
      }
    }
    if (changed) {
      this._applied = nextApplied;
    }
    this._syncAppliedExpiryTimer();
  }

  private _defaultExpandedCurves(expand: boolean): ReadonlySet<CurveKind> {
    return expand ? new Set<CurveKind>(["humidity", "co2"]) : new Set<CurveKind>();
  }

  private _cancelTransientState(clearDrafts: boolean): void {
    this._saveGen += 1;
    this._saving = false;
    this._saveDone = 0;
    this._saveTotal = 0;
    this._editingRaw = {};
    this._clearAppliedExpiryTimer();
    if (clearDrafts) {
      this._drafts = {};
      this._applied = {};
      this._appliedPreValue = {};
      this._appliedAt = {};
      this._actionError = null;
      this._curvesUserToggled = false;
      this._expandedCurves = this._defaultExpandedCurves(
        Boolean(this._config.default_expand_curves),
      );
      this._extUserToggled = false;
      this._extExpanded = false;
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._cancelTransientState(false);
  }

  setConfig(config: UnitSettingsCardConfig): void {
    const prev = this._config;
    const raw = (config || {}) as Record<string, unknown>;
    const normalizedUnit = _normalizeTargetRef(raw.unit);
    const normalizedEntity = _normalizeTargetRef(raw.entity);
    const defaultExpand =
      typeof raw.default_expand_curves === "boolean" ? raw.default_expand_curves : undefined;
    const showUnitBadge =
      typeof raw.show_unit_badge === "boolean" ? raw.show_unit_badge : undefined;
    this._config = {
      ...(config || {}),
      unit: normalizedUnit,
      entity: normalizedEntity,
      show_unit_badge: showUnitBadge,
      default_expand_curves: defaultExpand,
    };
    const targetChanged = prev.unit !== this._config.unit || prev.entity !== this._config.entity;
    const nextDefault = Boolean(defaultExpand);
    if (targetChanged) {
      this._cancelTransientState(true);
      this._lastDefaultExpandCurves = nextDefault;
    } else if (!this._curvesUserToggled || nextDefault !== this._lastDefaultExpandCurves) {
      this._expandedCurves = this._defaultExpandedCurves(nextDefault);
      this._lastDefaultExpandCurves = nextDefault;
    }
    this._ctrl.resetForConfig(targetChanged);
  }

  set hass(hass: HomeAssistant | null | undefined) {
    this._ctrl.setHass(hass);
  }

  get hass(): HomeAssistant | null {
    return this._ctrl.hass;
  }

  getCardSize(): number {
    const data = this._ctrl.data;
    if (!data?.found) {
      return resolveCardSize(cardMeta("meltem-unit-settings-card"), this._config);
    }
    const humSupported = data.supports_humidity_control;
    const co2Supported = data.supports_co2_control;
    const curveCount = (humSupported ? 1 : 0) + (co2Supported ? 1 : 0);
    const expandedCurves =
      (humSupported && this._expandedCurves.has("humidity") ? 1 : 0) +
      (co2Supported && this._expandedCurves.has("co2") ? 1 : 0);
    const collapsedCurves = curveCount - expandedCurves;
    return Math.max(
      3,
      2 + Math.ceil(collapsedCurves * 0.5) + expandedCurves * 2 + (this._extExpanded ? 1 : 0),
    );
  }

  getGridOptions(): Record<string, unknown> {
    return resolveGridOptions(cardMeta("meltem-unit-settings-card"));
  }

  private _lang(): string {
    return resolveCardLang(this._ctrl.hass, this._config.language);
  }

  private _t(
    key: UnitSettingsCardI18nKey,
    params?: Readonly<Record<string, string | number>>,
  ): string {
    return tCard(UNIT_SETTINGS_CARD_I18N, this._lang(), key, params);
  }

  private _common(key: CommonUiI18nKey): string {
    return tCard(COMMON_UI_I18N, this._lang(), key);
  }

  private _fieldLabel(key: string): string {
    const commonKey = _FIELD_COMMON_LABEL_MAP[key];
    if (commonKey) return this._common(commonKey);
    const labelKey = _FIELD_LABEL_MAP[key];
    return labelKey ? this._t(labelKey) : key;
  }

  private _scopedFieldLabel(key: string): string {
    const label = this._fieldLabel(key);
    if (key.startsWith("humidity_")) {
      return `${this._t("humidity_curve_title")}: ${label}`;
    }
    if (key.startsWith("co2_")) {
      return `${this._t("co2_curve_title")}: ${label}`;
    }
    if (key.startsWith("external_input_")) {
      return `${this._t("external_input_title")}: ${label}`;
    }
    return label;
  }

  private _computeWatchKey(): string {
    const states = this._ctrl.hass?.states;
    const data = this._ctrl.data;
    if (!states || !data?.found) return "";
    const ids = [
      ...allSettingFields(data).map((f) => f.entity_id),
      ...Object.values(data.entities ?? {}),
    ].filter((id): id is string => Boolean(id));
    return ids.map((id) => states[id]?.state ?? "").join("|");
  }

  private _clearEditingKey(key: string): void {
    if (!(key in this._editingRaw)) return;
    const next = { ...this._editingRaw };
    delete next[key];
    this._editingRaw = next;
  }

  private _setDraft(field: SettingFieldPayload, nextValue: number): void {
    this._actionError = null;
    const nextDrafts = { ...this._drafts };
    const baseline = field.key in this._applied ? this._applied[field.key] : field.value;
    if (nextValue === baseline) {
      delete nextDrafts[field.key];
    } else {
      nextDrafts[field.key] = nextValue;
    }
    this._drafts = nextDrafts;
  }

  private _onStep(field: SettingFieldPayload, direction: -1 | 1): void {
    this._clearEditingKey(field.key);
    const current = effectiveSettingValue(field, this._drafts, this._applied);
    const next = stepSettingValue(field, current, direction);
    this._setDraft(field, next);
  }

  private _onNumberTyping(field: SettingFieldPayload, ev: Event): void {
    const inputEl = ev.target as HTMLInputElement | null;
    if (!inputEl) return;
    this._editingRaw = { ...this._editingRaw, [field.key]: inputEl.value };
  }

  private _onNumberBlur(field: SettingFieldPayload, ev: Event): void {
    if (!(field.key in this._editingRaw)) return;
    this._onNumberInput(field, ev);
  }

  private _onNumberInput(field: SettingFieldPayload, ev: Event): void {
    this._clearEditingKey(field.key);
    const inputEl = ev.target as HTMLInputElement | null;
    const raw = inputEl?.value ?? "";
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || raw.trim() === "") {
      if (inputEl) {
        const current = effectiveSettingValue(field, this._drafts, this._applied);
        inputEl.value = current !== null ? String(current) : "";
      }
      return;
    }
    const normalized = normalizeSettingInput(field, parsed);
    this._setDraft(field, normalized);
    if (inputEl && inputEl.value !== String(normalized)) {
      inputEl.value = String(normalized);
    }
  }

  private _discardChanges(): void {
    this._drafts = {};
    this._editingRaw = {};
    this._actionError = null;
  }

  private _toggleCurve(kind: CurveKind): void {
    this._curvesUserToggled = true;
    const next = new Set(this._expandedCurves);
    if (next.has(kind)) {
      next.delete(kind);
    } else {
      next.add(kind);
    }
    this._expandedCurves = next;
  }

  private _toggleExternalInput(): void {
    this._extUserToggled = true;
    this._extExpanded = !this._extExpanded;
  }

  private _formatCurveSummary(
    kind: CurveKind,
    startVal: number | null,
    minVal: number | null,
    maxVal: number | null,
  ): string {
    const lang = this._lang();
    const isCo2 = kind === "co2";
    const startText =
      startVal !== null ? (isCo2 ? `${startVal} ppm` : formatPercent(startVal, 0, lang)) : "";
    const rangeText =
      minVal !== null && maxVal !== null ? `${minVal}–${formatPercent(maxVal, 0, lang)}` : "";
    if (startText && rangeText) {
      return this._t("curve_summary", { start: startText, range: rangeText });
    }
    if (startText) {
      return this._t("curve_summary_start_only", { start: startText });
    }
    return rangeText;
  }

  private _worstSectionWriteIssue(
    fields: readonly SettingFieldPayload[],
  ): TerminalWriteIssue | null {
    let worst: TerminalWriteIssue | null = null;
    for (const f of fields) {
      if (!isTerminalWriteIssue(f.write_status)) continue;
      if (f.write_status === "failed") return "failed";
      worst ??= f.write_status;
    }
    return worst;
  }

  private async _saveChanges(): Promise<void> {
    const hass = this._ctrl.hass;
    const data = this._ctrl.data;
    if (!hass || !data?.found || !data.available || this._saving) return;

    const issues = validateSettingDrafts(data, this._drafts, this._applied);
    if (issues.length > 0) return;

    const dirtyKeys = computeDirtyKeys(data, this._drafts, this._applied);
    if (
      dirtyKeys.length === 0 ||
      dirtyKeys.some((key) => {
        const f = findField(data, key);
        return !f || !isSettingFieldWritable(data, f, this._drafts, this._applied);
      })
    ) {
      return;
    }

    const writes = buildOrderedSettingWrites(data, this._drafts, this._applied);
    if (writes.length === 0) return;

    const saveGen = ++this._saveGen;
    const preValues: Record<string, number | null> = {};
    for (const f of allSettingFields(data)) {
      preValues[f.key] = f.value;
    }

    this._saving = true;
    this._saveDone = 0;
    this._saveTotal = writes.length;
    this._actionError = null;

    let completed = 0;
    const writtenKeys: string[] = [];
    try {
      for (const write of writes) {
        if (saveGen !== this._saveGen || !this.isConnected) return;
        const currentData = this._ctrl.data;
        const currentField = currentData?.found ? findField(currentData, write.key) : undefined;
        if (
          !currentData?.found ||
          !currentField ||
          !isSettingFieldWritable(currentData, currentField, this._drafts, this._applied)
        ) {
          this._actionError = this._t("save_aborted_offline");
          return;
        }
        const preDataRef = currentData;
        await callHaService(hass, "number", "set_value", {
          entity_id: write.entity_id,
          value: write.value,
        });
        if (saveGen !== this._saveGen || !this.isConnected) return;
        completed += 1;
        writtenKeys.push(write.key);
        this._saveDone = completed;
        const remaining = { ...this._drafts };
        delete remaining[write.key];
        this._drafts = remaining;

        const postData = this._ctrl.data;
        const liveField = postData?.found ? findField(postData, write.key) : undefined;
        const preVal = preValues[write.key] ?? null;
        const readbackAlreadySettled =
          postData !== preDataRef &&
          liveField !== undefined &&
          (isTerminalWriteIssue(liveField.write_status) ||
            liveField.value === write.value ||
            (preVal !== null && liveField.value !== preVal));
        if (readbackAlreadySettled) {
          if (write.key in this._applied) {
            const nextApplied = { ...this._applied };
            delete nextApplied[write.key];
            delete this._appliedPreValue[write.key];
            delete this._appliedAt[write.key];
            this._applied = nextApplied;
          }
        } else {
          this._appliedPreValue[write.key] = preVal;
          this._appliedAt[write.key] = Date.now();
          this._applied = { ...this._applied, [write.key]: write.value };
        }
        this._syncAppliedExpiryTimer();
      }
      if (!this._ctrl.isSubscribed) {
        await this._ctrl.refresh();
        if (saveGen !== this._saveGen || !this.isConnected) return;
      }
      const latestData = this._ctrl.data;
      const hasReadbackIssue =
        Boolean(latestData?.found) &&
        writtenKeys.some((key) =>
          isTerminalWriteIssue(findField(latestData as UnitSettingsPayload, key)?.write_status),
        );
      showToast(
        this._t(hasReadbackIssue ? "toast_saved_with_issues" : "toast_saved", {
          count: completed,
        }),
        {
          host: this,
          kind: hasReadbackIssue ? "warning" : "success",
        },
      );
    } catch (err) {
      if (saveGen !== this._saveGen || !this.isConnected) return;
      this._actionError = extractHaErrorMessage(err, undefined, this._lang());
    } finally {
      if (saveGen === this._saveGen) {
        this._saving = false;
      }
    }
  }

  private _formatIssue(issue: SettingValidationIssue): string {
    if (issue.kind === "min_exceeds_max") {
      const curve =
        issue.curve === "co2" ? this._t("co2_curve_title") : this._t("humidity_curve_title");
      return this._t("validation_min_exceeds_max", {
        curve,
        min: issue.min,
        max: issue.max,
      });
    }
    const lang = this._lang();
    const unitSep = issue.unit === "%" && !isGermanLang(lang) ? "" : " ";
    const maxWithUnit = issue.unit ? `${issue.max}${unitSep}${issue.unit}` : String(issue.max);
    return this._t("validation_out_of_range", {
      field: this._scopedFieldLabel(issue.fieldKey ?? ""),
      min: issue.min,
      max_with_unit: maxWithUnit,
    });
  }

  private _renderWriteTag(
    status: WriteStatusKind | null,
    detail: string | null,
    scopedLabel: string,
  ): TemplateResult | typeof nothing {
    if (!status || status === "superseded") return nothing;
    const statusText = this._common(status);
    if ((status === "confirmed" || status === "pending") && !detail) {
      const icon = status === "confirmed" ? "mdi:check-circle-outline" : "mdi:progress-clock";
      return html`
        <span
          class="us-write-tag is-${status}"
          role="img"
          aria-label=${`${scopedLabel}: ${statusText}`}
          title=${statusText}
        >
          <ha-icon icon=${icon} aria-hidden="true"></ha-icon>
        </span>
      `;
    }
    const isErr = status === "failed";
    const toneClass = isErr
      ? "is-error"
      : status === "confirmed"
        ? "is-confirmed"
        : status === "pending"
          ? "is-pending"
          : "is-warn";
    const icon = isErr
      ? "mdi:alert-circle-outline"
      : status === "confirmed"
        ? "mdi:check-circle-outline"
        : status === "pending"
          ? "mdi:progress-clock"
          : "mdi:alert-outline";
    const tipText = detail ? `${statusText}: ${detail}` : statusText;
    return html`
      <mv-tooltip
        class="us-write-tip ${toneClass}"
        .text=${tipText}
        .label=${`${scopedLabel}: ${statusText}`}
      >
        <ha-icon icon=${icon} aria-hidden="true"></ha-icon>
      </mv-tooltip>
    `;
  }

  private _renderFieldControl(
    field: SettingFieldPayload,
    maxAirflow: number,
    dirtyKeySet: ReadonlySet<string>,
    invalidKeys: ReadonlySet<string>,
    disabled: boolean,
    alertId: string,
  ): TemplateResult {
    const lang = this._lang();
    const val = effectiveSettingValue(field, this._drafts, this._applied);
    const displayValue =
      field.key in this._editingRaw ? this._editingRaw[field.key] : val !== null ? String(val) : "";
    const dirty = dirtyKeySet.has(field.key);
    const isInvalid = invalidKeys.has(field.key);
    const label = this._fieldLabel(field.key);
    const scopedLabel = this._scopedFieldLabel(field.key);
    const entityId = field.entity_id;
    const isDisabled = disabled || !field.enabled || !entityId || this._saving;
    const approxM3h = _PERCENT_AIRFLOW_KEYS.has(field.key)
      ? percentToApproxAirflow(val, maxAirflow)
      : null;
    const unitSep = field.unit === "%" && !isGermanLang(lang) ? "" : " ";
    const rangeText = `${field.min_value}–${field.max_value}${field.unit ? `${unitSep}${field.unit}` : ""}`;
    const inputCh = Math.max(2, displayValue.length) + 0.6;
    const footId = `${this._uid}-foot-${field.key}`;
    const describedBy = isInvalid ? `${footId} ${alertId}` : footId;

    return html`
      <div
        class="us-field ${dirty ? "is-dirty" : ""} ${isInvalid ? "is-invalid" : ""}"
        role="group"
        aria-label=${scopedLabel}
      >
        <div class="us-field-head">
          ${
            entityId
              ? html`
                  <button
                    type="button"
                    class="us-field-label-btn"
                    aria-label=${`${scopedLabel}${formatDashSep(this._lang())}${this._common("open_details")}`}
                    title=${label}
                    @click=${() => dispatchMoreInfo(this, entityId)}
                  >
                    <span class="us-field-label-text">${label}</span>
                    <ha-icon
                      class="mv-drill-icon"
                      icon="mdi:chevron-right"
                      aria-hidden="true"
                    ></ha-icon>
                  </button>
                `
              : html`<span class="us-field-label" title=${label}>${label}</span>`
          }
          ${dirty ? html`<span class="us-dirty-dot" aria-hidden="true"></span>` : nothing}
        </div>
        <div class="us-stepper">
          <button
            type="button"
            class="us-step-btn"
            aria-label=${this._t("decrease_value", { field: scopedLabel })}
            ?disabled=${isDisabled || (val !== null && val <= field.min_value)}
            @click=${() => this._onStep(field, -1)}
          >
            <ha-icon icon="mdi:minus" aria-hidden="true"></ha-icon>
          </button>
          <label class="us-num-wrap" title=${rangeText}>
            <span class="us-num-inner">
              <input
                type="number"
                class="us-num-input"
                aria-label=${scopedLabel}
                aria-invalid=${isInvalid ? "true" : nothing}
                aria-describedby=${describedBy}
                min=${field.min_value}
                max=${field.max_value}
                step=${field.step}
                style=${`width: ${inputCh}ch`}
                .value=${live(displayValue)}
                placeholder="—"
                ?disabled=${isDisabled}
                @input=${(ev: Event) => this._onNumberTyping(field, ev)}
                @blur=${(ev: Event) => this._onNumberBlur(field, ev)}
                @change=${(ev: Event) => this._onNumberInput(field, ev)}
              />
              ${
                field.unit
                  ? html`<span class="us-num-unit" aria-hidden="true">${field.unit}</span>`
                  : nothing
              }
            </span>
          </label>
          <button
            type="button"
            class="us-step-btn"
            aria-label=${this._t("increase_value", { field: scopedLabel })}
            ?disabled=${isDisabled || (val !== null && val >= field.max_value)}
            @click=${() => this._onStep(field, 1)}
          >
            <ha-icon icon="mdi:plus" aria-hidden="true"></ha-icon>
          </button>
        </div>
        <div class="us-field-foot">
          <span id=${footId} class=${approxM3h !== null ? "us-m3h-hint" : ""}>
            ${approxM3h !== null ? this._t("level_m3h_hint", { m3h: approxM3h }) : rangeText}
          </span>
          ${this._renderWriteTag(field.write_status, field.write_status_detail, scopedLabel)}
        </div>
      </div>
    `;
  }

  private _renderCurveSection(
    kind: CurveKind,
    fields: readonly SettingFieldPayload[],
    liveValue: number | null,
    data: UnitSettingsPayload,
    dirtyKeySet: ReadonlySet<string>,
    invalidKeys: ReadonlySet<string>,
    alertId: string,
  ): TemplateResult {
    const lang = this._lang();
    const isCo2 = kind === "co2";
    const expanded = this._expandedCurves.has(kind);
    const bodyId = `${this._uid}-${kind}-body`;
    const accent = isCo2 ? "var(--mv-co2-color, #8b5cf6)" : "var(--mv-supply-color, #0288d1)";
    const gradId = `${this._uid}-${kind}-grad`;
    const startField = fields.find((f) => f.key === `${kind}_starting_point`);
    const minField = fields.find((f) => f.key === `${kind}_min_level`);
    const maxField = fields.find((f) => f.key === `${kind}_max_level`);

    const startVal = startField
      ? effectiveSettingValue(startField, this._drafts, this._applied)
      : null;
    const minVal = minField ? effectiveSettingValue(minField, this._drafts, this._applied) : null;
    const maxVal = maxField ? effectiveSettingValue(maxField, this._drafts, this._applied) : null;
    const geom = buildControlCurveGeometry(kind, startVal, minVal, maxVal, liveValue);

    const curveActive = data.available && isCurveModeActive(kind, data.operation_mode);
    const hasDirty = fields.some((f) => dirtyKeySet.has(f.key));
    const hasInvalid = fields.some((f) => invalidKeys.has(f.key));
    const worstWriteIssue = this._worstSectionWriteIssue(fields);
    const stateClass = hasInvalid ? "is-invalid" : hasDirty ? "is-dirty" : "";
    const summaryText = this._formatCurveSummary(kind, startVal, minVal, maxVal);
    const liveShortText =
      liveValue !== null
        ? isCo2
          ? `${Math.round(liveValue)} ppm`
          : formatPercent(liveValue, 0, lang)
        : "";
    const liveBadgeText = liveShortText
      ? this._t("curve_live_badge", { value: liveShortText })
      : "";
    const liveEntityId = isCo2
      ? data.entities?.co2_extract_air
      : data.entities?.humidity_extract_air;
    const ariaLabel = this._t(isCo2 ? "curve_aria_co2" : "curve_aria_humidity", {
      start: startVal ?? "—",
      min: minVal ?? "—",
      max: maxVal ?? "—",
    });
    const startText =
      startVal !== null ? (isCo2 ? `${startVal} ppm` : formatPercent(startVal, 0, lang)) : "—";
    const minAxisText = isCo2 ? `${geom.xDomainMin}` : formatPercent(geom.xDomainMin, 0, lang);
    const maxAxisText = isCo2 ? `${geom.xDomainMax} ppm` : formatPercent(geom.xDomainMax, 0, lang);
    const plotRight = geom.width - geom.padRight;
    const showMinAxis = geom.xStart - geom.padLeft > (isCo2 ? 62 : 48);
    const showMaxAxis = plotRight - geom.xStart > (isCo2 ? 88 : 56);
    const showBothLevels = Math.abs(geom.yMin - geom.yMax) >= 13;
    const liveStroke = geom.liveActive
      ? "var(--warning-color, #f59e0b)"
      : "var(--mv-outdoor-color, #26a69a)";

    return html`
      <div class="us-section" style="--us-accent:${accent}">
        <button
          type="button"
          class="us-disclosure-btn ${stateClass}"
          data-curve=${kind}
          aria-expanded=${expanded ? "true" : "false"}
          aria-controls=${expanded ? bodyId : nothing}
          @click=${() => this._toggleCurve(kind)}
        >
          <span class="us-disclosure-left">
            <ha-icon
              class="us-curve-icon"
              icon=${isCo2 ? "mdi:molecule-co2" : "mdi:water-percent"}
              aria-hidden="true"
            ></ha-icon>
            <span class="us-disclosure-text">
              <span class="us-disclosure-title-row">
                <span class="us-disclosure-title">
                  ${this._t(isCo2 ? "co2_curve_title" : "humidity_curve_title")}
                </span>
                ${
                  curveActive
                    ? html`<span class="mv-chip is-compact is-ok">
                        ${this._common("active")}
                      </span>`
                    : nothing
                }
                ${hasDirty ? html`<span class="us-dirty-dot" aria-hidden="true"></span>` : nothing}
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
                            class="us-row-issue-icon ${
                              worstWriteIssue === "failed" ? "is-error" : "is-warn"
                            }"
                            icon=${
                              worstWriteIssue === "failed"
                                ? "mdi:alert-circle-outline"
                                : "mdi:alert-outline"
                            }
                            aria-hidden="true"
                          ></ha-icon>
                          <span class="mv-sr-only">${this._common(worstWriteIssue)}</span>
                        `
                      : nothing
                }
              </span>
              ${summaryText ? html`<span class="us-disclosure-sub">${summaryText}</span>` : nothing}
            </span>
          </span>
          <span class="us-disclosure-right">
            ${
              !expanded && liveShortText
                ? html`
                    <span class="mv-chip is-compact ${geom.liveActive ? "is-warn" : ""}">
                      <span
                        class="us-live-dot"
                        style=${`background:${liveStroke}`}
                        aria-hidden="true"
                      ></span>
                      <span>${liveShortText}</span>
                    </span>
                  `
                : nothing
            }
            <ha-icon
              class="us-chevron"
              icon=${expanded ? "mdi:chevron-up" : "mdi:chevron-down"}
              aria-hidden="true"
            ></ha-icon>
          </span>
        </button>

        ${
          expanded
            ? html`
                <div id=${bodyId} class="us-disclosure-body">
                  <div class="us-curve-wrap">
                    ${
                      liveBadgeText
                        ? html`
                            <div class="us-curve-plot-head">
                              ${
                                liveEntityId
                                  ? html`
                                      <button
                                        type="button"
                                        class="mv-chip us-live-chip ${
                                          geom.liveActive ? "is-warn" : ""
                                        }"
                                        aria-label=${`${liveBadgeText}${formatDashSep(lang)}${this._common("open_details")}`}
                                        @click=${() => dispatchMoreInfo(this, liveEntityId)}
                                      >
                                        <span
                                          class="us-live-dot"
                                          style=${`background:${liveStroke}`}
                                          aria-hidden="true"
                                        ></span>
                                        <span>${liveBadgeText}</span>
                                      </button>
                                    `
                                  : html`
                                      <span class="mv-chip ${geom.liveActive ? "is-warn" : ""}">
                                        <span
                                          class="us-live-dot"
                                          style=${`background:${liveStroke}`}
                                          aria-hidden="true"
                                        ></span>
                                        <span>${liveBadgeText}</span>
                                      </span>
                                    `
                              }
                            </div>
                          `
                        : nothing
                    }
                    <svg
                      class="us-curve-svg"
                      viewBox="0 0 ${geom.width} ${geom.height}"
                      role="img"
                      aria-label=${ariaLabel}
                    >
                      <defs>
                        <linearGradient id=${gradId} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stop-color=${accent} stop-opacity="0.24" />
                          <stop offset="100%" stop-color=${accent} stop-opacity="0.02" />
                        </linearGradient>
                      </defs>

                      ${[0, 50, 100].map((pct) => {
                        const y =
                          geom.padTop +
                          (1 - pct / 100) * (geom.height - geom.padTop - geom.padBottom);
                        return svg`
                          <line
                            x1=${geom.padLeft}
                            x2=${geom.width - geom.padRight}
                            y1=${y.toFixed(1)}
                            y2=${y.toFixed(1)}
                            stroke="var(--divider-color, rgba(127, 127, 127, 0.24))"
                            stroke-width="1"
                          />
                          <text class="us-svg-label" x=${geom.padLeft - 4} y=${(y + 3.5).toFixed(1)} text-anchor="end">
                            ${formatPercent(pct, 0, lang)}
                          </text>
                        `;
                      })}

                      <path d=${geom.areaPath} fill="url(#${gradId})" />

                      <line
                        x1=${geom.padLeft}
                        x2=${plotRight}
                        y1=${geom.yMax.toFixed(1)}
                        y2=${geom.yMax.toFixed(1)}
                        stroke=${accent}
                        stroke-width="1"
                        stroke-dasharray="2 3"
                        opacity="0.45"
                      />
                      <text
                        class="us-svg-level"
                        x=${plotRight + 4}
                        y=${(geom.yMax + 3.5).toFixed(1)}
                        text-anchor="start"
                      >
                        ${formatPercent(Math.round(geom.hiPct), 0, lang)}
                      </text>
                      ${
                        showBothLevels
                          ? svg`
                              <line
                                x1=${geom.padLeft}
                                x2=${plotRight}
                                y1=${geom.yMin.toFixed(1)}
                                y2=${geom.yMin.toFixed(1)}
                                stroke=${accent}
                                stroke-width="1"
                                stroke-dasharray="2 3"
                                opacity="0.35"
                              />
                              <text
                                class="us-svg-level"
                                x=${plotRight + 4}
                                y=${(geom.yMin + 3.5).toFixed(1)}
                                text-anchor="start"
                              >
                                ${formatPercent(Math.round(geom.loPct), 0, lang)}
                              </text>
                            `
                          : nothing
                      }

                      <line
                        x1=${geom.xStart.toFixed(1)}
                        x2=${geom.xStart.toFixed(1)}
                        y1=${geom.padTop}
                        y2=${geom.height - geom.padBottom}
                        stroke=${accent}
                        stroke-width="1.2"
                        stroke-dasharray="3 3"
                        opacity="0.7"
                      />

                      <path
                        d=${geom.linePath}
                        fill="none"
                        stroke=${accent}
                        stroke-width="2.5"
                        stroke-linejoin="round"
                        stroke-linecap="round"
                      />

                      ${
                        showMinAxis
                          ? svg`
                              <text
                                class="us-svg-label"
                                x=${geom.padLeft}
                                y=${geom.height - 5}
                                text-anchor="start"
                              >
                                ${minAxisText}
                              </text>
                            `
                          : nothing
                      }

                      <text
                        class="us-svg-trigger"
                        x=${geom.xStart.toFixed(1)}
                        y=${geom.height - 5}
                        text-anchor="middle"
                      >
                        ${startText}
                      </text>

                      ${
                        showMaxAxis
                          ? svg`
                              <text
                                class="us-svg-label"
                                x=${plotRight}
                                y=${geom.height - 5}
                                text-anchor="end"
                              >
                                ${maxAxisText}
                              </text>
                            `
                          : nothing
                      }

                      ${
                        geom.liveX !== null && geom.liveY !== null
                          ? svg`
                              <line
                                x1=${geom.liveX.toFixed(1)}
                                x2=${geom.liveX.toFixed(1)}
                                y1=${geom.padTop}
                                y2=${geom.height - geom.padBottom}
                                stroke=${liveStroke}
                                stroke-width="1.6"
                                opacity="0.92"
                              />
                              <polygon
                                points="${(geom.liveX - 3.5).toFixed(1)},${geom.padTop - 4} ${(geom.liveX + 3.5).toFixed(1)},${geom.padTop - 4} ${geom.liveX.toFixed(1)},${geom.padTop + 1}"
                                fill=${liveStroke}
                              />
                              <circle
                                cx=${geom.liveX.toFixed(1)}
                                cy=${geom.liveY.toFixed(1)}
                                r="4.5"
                                fill=${liveStroke}
                                stroke="var(--ha-card-background, #fff)"
                                stroke-width="1.8"
                              />
                            `
                          : nothing
                      }
                    </svg>
                  </div>

                  <div class="us-fields-grid">
                    ${fields.map((field) =>
                      this._renderFieldControl(
                        field,
                        data.max_airflow,
                        dirtyKeySet,
                        invalidKeys,
                        !data.available || !data.control_settings_available,
                        alertId,
                      ),
                    )}
                  </div>
                </div>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderExternalInputSection(
    data: UnitSettingsPayload,
    dirtyKeySet: ReadonlySet<string>,
    invalidKeys: ReadonlySet<string>,
    alertId: string,
  ): TemplateResult {
    const enabledFields = data.external_input_settings.filter((f) => f.enabled);
    const hasDisabledSome = enabledFields.length < data.external_input_settings.length;
    const allWaiting = data.external_input_enabled && enabledFields.every((f) => f.value === null);
    const hasDirty = enabledFields.some((f) => dirtyKeySet.has(f.key));
    const hasInvalid = enabledFields.some((f) => invalidKeys.has(f.key));
    const worstWriteIssue = this._worstSectionWriteIssue(enabledFields);
    const stateClass = hasInvalid ? "is-invalid" : hasDirty ? "is-dirty" : "";
    const extBodyId = `${this._uid}-ext-body`;

    return html`
      <div class="us-section">
        <button
          type="button"
          class="us-disclosure-btn ${stateClass}"
          data-section="external_input"
          aria-expanded=${this._extExpanded ? "true" : "false"}
          aria-controls=${this._extExpanded ? extBodyId : nothing}
          @click=${this._toggleExternalInput}
        >
          <span class="us-disclosure-left">
            <ha-icon icon="mdi:electric-switch" aria-hidden="true"></ha-icon>
            <span class="us-disclosure-title-row">
              <span class="us-disclosure-title">${this._t("external_input_title")}</span>
              ${hasDirty ? html`<span class="us-dirty-dot" aria-hidden="true"></span>` : nothing}
              ${
                hasInvalid
                  ? html`
                      <ha-icon
                        class="us-row-issue-icon is-error"
                        icon="mdi:alert-circle-outline"
                        aria-hidden="true"
                      ></ha-icon>
                    `
                  : !this._extExpanded && worstWriteIssue
                    ? html`
                        <ha-icon
                          class="us-row-issue-icon ${
                            worstWriteIssue === "failed" ? "is-error" : "is-warn"
                          }"
                          icon=${
                            worstWriteIssue === "failed"
                              ? "mdi:alert-circle-outline"
                              : "mdi:alert-outline"
                          }
                          aria-hidden="true"
                        ></ha-icon>
                        <span class="mv-sr-only">${this._common(worstWriteIssue)}</span>
                      `
                    : nothing
              }
            </span>
          </span>
          <span class="us-disclosure-right">
            <span class="mv-chip is-compact ${data.external_input_enabled ? "is-info" : ""}">
              ${
                data.external_input_enabled
                  ? this._t("external_input_badge_enabled")
                  : this._common("optional")
              }
            </span>
            <ha-icon
              class="us-chevron"
              icon=${this._extExpanded ? "mdi:chevron-up" : "mdi:chevron-down"}
              aria-hidden="true"
            ></ha-icon>
          </span>
        </button>

        ${
          this._extExpanded
            ? html`
                <div id=${extBodyId} class="us-disclosure-body">
                  ${
                    data.external_input_enabled
                      ? html`
                          ${
                            allWaiting
                              ? html`
                                  <div class="mv-empty-state">
                                    <ha-icon icon="mdi:clock-outline" aria-hidden="true"></ha-icon>
                                    <span>${this._t("external_input_waiting")}</span>
                                  </div>
                                `
                              : nothing
                          }
                          <div class="us-fields-grid">
                            ${enabledFields.map((field) =>
                              this._renderFieldControl(
                                field,
                                data.max_airflow,
                                dirtyKeySet,
                                invalidKeys,
                                !data.available || field.value === null,
                                alertId,
                              ),
                            )}
                          </div>
                          ${
                            hasDisabledSome && data.device_url
                              ? html`
                                  <div class="us-optin-box">
                                    <span class="us-optin-text">
                                      ${this._t("external_input_partial_hint")}
                                    </span>
                                    <button
                                      type="button"
                                      class="mv-btn-secondary"
                                      @click=${() => navigateToLovelacePath(data.device_url ?? undefined)}
                                    >
                                      <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                                      <span>${this._t("open_device_settings")}</span>
                                    </button>
                                  </div>
                                `
                              : nothing
                          }
                        `
                      : html`
                          <div class="us-optin-box">
                            <span class="us-optin-text">
                              ${this._t("external_input_disabled_hint")}
                            </span>
                            ${
                              data.device_url
                                ? html`
                                    <button
                                      type="button"
                                      class="mv-btn-secondary"
                                      @click=${() =>
                                        navigateToLovelacePath(data.device_url ?? undefined)}
                                    >
                                      <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                                      <span>${this._t("open_device_settings")}</span>
                                    </button>
                                  `
                                : nothing
                            }
                          </div>
                        `
                  }
                </div>
              `
            : nothing
        }
      </div>
    `;
  }

  override render(): TemplateResult {
    const data = this._ctrl.data;
    const err = this._ctrl.error;

    if (err && !data) {
      return html`
        <ha-card>${renderErrorBox(err, this._common("retry"), this._ctrl.retry)}</ha-card>
      `;
    }

    if (!data) {
      const heights = this._config.default_expand_curves ? [18, 104, 64] : [18, 48, 48, 40];
      return html`
        <ha-card>${renderCardSkeleton(heights, this._common("loading"))}</ha-card>
      `;
    }

    if (!data.found) {
      return html`
        <ha-card>${renderEmptyState(this._common("unit_not_found"), "mdi:tune-variant")}</ha-card>
      `;
    }

    const dirtyKeys = computeDirtyKeys(data, this._drafts, this._applied);
    const dirtyKeySet = new Set(dirtyKeys);
    const issues = validateSettingDrafts(data, this._drafts, this._applied);
    const invalidKeys = new Set<string>();
    for (const issue of issues) {
      if (issue.fieldKey) invalidKeys.add(issue.fieldKey);
      if (issue.kind === "min_exceeds_max" && issue.curve) {
        invalidKeys.add(`${issue.curve}_min_level`);
        invalidKeys.add(`${issue.curve}_max_level`);
      }
    }

    const canSave =
      data.available &&
      dirtyKeys.length > 0 &&
      issues.length === 0 &&
      dirtyKeys.every((key) => {
        const field = findField(data, key);
        return Boolean(field && isSettingFieldWritable(data, field, this._drafts, this._applied));
      });

    const hasCurves = data.supports_humidity_control || data.supports_co2_control;
    const anyCurveExpanded =
      (data.supports_humidity_control && this._expandedCurves.has("humidity")) ||
      (data.supports_co2_control && this._expandedCurves.has("co2"));
    const showUnitBadge = this._config.show_unit_badge !== false;
    const showProfileBadge = this._config.show_profile_badge !== false;
    const alertId = `${this._uid}-validation-alert`;
    const isManualMode = data.operation_mode === "manual" || data.operation_mode === "unbalanced";
    const isOffMode = data.operation_mode === "off" || data.operation_mode === "inactive";
    const modeChipKey: UnitSettingsCardI18nKey | null =
      hasCurves && data.available && data.control_settings_available
        ? isManualMode
          ? "mode_chip_manual"
          : isOffMode
            ? "mode_chip_off"
            : null
        : null;
    const modeHintKey: UnitSettingsCardI18nKey | null =
      anyCurveExpanded && hasCurves && data.available && data.control_settings_available
        ? isManualMode
          ? "manual_mode_hint"
          : isOffMode
            ? "off_mode_hint"
            : null
        : null;

    return html`
      <ha-card>
        ${
          this._config.show_header !== false
            ? html`
                <div class="mv-card-header">
                  <span class="mv-card-title">
                    <ha-icon icon="mdi:tune-variant" aria-hidden="true"></ha-icon>
                    <span>${this._t("title")}</span>
                  </span>
                  ${
                    modeChipKey ||
                    (showUnitBadge && data.name) ||
                    (showProfileBadge && data.profile_label)
                      ? html`
                          <span class="us-header-meta">
                            ${
                              modeChipKey
                                ? html`<span class="mv-chip is-compact is-muted us-mode-chip"
                                    >${this._t(modeChipKey)}</span
                                  >`
                                : nothing
                            }
                            ${
                              showUnitBadge && data.name
                                ? html`<span class="mv-chip is-compact us-unit-name"
                                    ><span class="mv-chip-truncate">${data.name}</span></span
                                  >`
                                : nothing
                            }
                            ${
                              showProfileBadge && data.profile_label
                                ? html`<span class="mv-chip">${data.profile_label}</span>`
                                : nothing
                            }
                          </span>
                        `
                      : nothing
                  }
                </div>
              `
            : nothing
        }

        <div class="mv-stack">
          ${renderPostLoadErrorBanner(err, this._common("retry"), this._ctrl.retry)}
          ${
            !data.available
              ? html`
                  <div class="mv-alert-stack" role="status" aria-live="polite">
                    <div class="mv-alert-row sev-error">
                      <ha-icon
                        class="mv-alert-row-icon"
                        icon="mdi:lan-disconnect"
                        aria-hidden="true"
                      ></ha-icon>
                      <div class="mv-alert-row-text">
                        <span class="mv-alert-row-title">${this._t("unit_offline")}</span>
                      </div>
                    </div>
                  </div>
                `
              : hasCurves && !data.control_settings_available
                ? html`
                    <div class="mv-alert-stack" role="status" aria-live="polite">
                      <div class="mv-alert-row sev-warning">
                        <ha-icon
                          class="mv-alert-row-icon"
                          icon="mdi:clock-alert-outline"
                          aria-hidden="true"
                        ></ha-icon>
                        <div class="mv-alert-row-text">
                          <span class="mv-alert-row-title">${this._t("control_unavailable")}</span>
                        </div>
                      </div>
                    </div>
                  `
                : nothing
          }
          ${
            modeHintKey
              ? html`
                  <div class="mv-alert-row sev-info" role="status">
                    <ha-icon
                      class="mv-alert-row-icon"
                      icon="mdi:information-outline"
                      aria-hidden="true"
                    ></ha-icon>
                    <div class="mv-alert-row-text">
                      <span class="us-mode-hint-text">${this._t(modeHintKey)}</span>
                    </div>
                  </div>
                `
              : nothing
          }

          ${
            issues.length > 0
              ? html`
                  <div id=${alertId} class="mv-alert-stack" role="alert">
                    ${issues.map(
                      (issue) => html`
                        <div class="mv-alert-row sev-error">
                          <ha-icon
                            class="mv-alert-row-icon"
                            icon="mdi:alert-circle-outline"
                            aria-hidden="true"
                          ></ha-icon>
                          <div class="mv-alert-row-text">
                            <span class="mv-alert-row-title">${this._formatIssue(issue)}</span>
                          </div>
                        </div>
                      `,
                    )}
                  </div>
                `
              : nothing
          }

          ${
            this._actionError
              ? html`
                  <div class="mv-error-box" role="alert">
                    <span class="mv-error-msg">
                      <ha-icon icon="mdi:alert-outline" aria-hidden="true"></ha-icon>
                      <span>${this._actionError}</span>
                    </span>
                    <span class="us-error-actions">
                      ${
                        dirtyKeys.length > 0
                          ? html`
                              <button
                                type="button"
                                class="mv-retry-btn"
                                ?disabled=${this._saving || !canSave}
                                @click=${() => void this._saveChanges()}
                              >
                                <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
                                <span>${this._common("retry")}</span>
                              </button>
                            `
                          : nothing
                      }
                      <button
                        type="button"
                        class="mv-retry-btn"
                        aria-label=${this._common("close")}
                        @click=${() => {
                          this._actionError = null;
                        }}
                      >
                        <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
                      </button>
                    </span>
                  </div>
                `
              : nothing
          }

          ${
            !hasCurves
              ? renderEmptyState(this._t("unsupported_curves"))
              : html`
                  <div
                    class="us-curves-grid ${
                      data.supports_humidity_control && data.supports_co2_control ? "has-two" : ""
                    }"
                  >
                    ${
                      data.supports_humidity_control
                        ? this._renderCurveSection(
                            "humidity",
                            data.humidity_settings,
                            data.humidity_extract_air,
                            data,
                            dirtyKeySet,
                            invalidKeys,
                            alertId,
                          )
                        : nothing
                    }
                    ${
                      data.supports_co2_control
                        ? this._renderCurveSection(
                            "co2",
                            data.co2_settings,
                            data.co2_extract_air,
                            data,
                            dirtyKeySet,
                            invalidKeys,
                            alertId,
                          )
                        : nothing
                    }
                  </div>
                `
          }

          ${this._renderExternalInputSection(data, dirtyKeySet, invalidKeys, alertId)}

          ${
            dirtyKeys.length > 0 || this._saving
              ? html`
                  <div
                    class="mv-confirm-bar ${issues.length > 0 ? "is-danger" : ""}"
                    role="region"
                    aria-label=${this._t("save_changes")}
                  >
                    <span class="us-save-summary">
                      ${
                        this._saving
                          ? this._t("saving_progress", {
                              done: this._saveDone,
                              total: this._saveTotal,
                            })
                          : this._t("unsaved_changes", { count: dirtyKeys.length })
                      }
                    </span>
                    <span class="mv-confirm-actions">
                      <button
                        type="button"
                        class="mv-btn-secondary"
                        ?disabled=${this._saving}
                        @click=${this._discardChanges}
                      >
                        ${this._t("discard")}
                      </button>
                      <button
                        type="button"
                        class="mv-btn-tonal"
                        ?disabled=${this._saving || !canSave}
                        @click=${() => void this._saveChanges()}
                      >
                        <ha-icon icon="mdi:content-save-outline" aria-hidden="true"></ha-icon>
                        <span>${this._t("save_changes")}</span>
                      </button>
                    </span>
                  </div>
                `
              : nothing
          }
        </div>
      </ha-card>
    `;
  }
}
