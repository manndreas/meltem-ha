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

import { html, LitElement, nothing, type TemplateResult } from "lit";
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
import { unrefTimer } from "../../shared/timer.ts";
import {
  MV_ALERT_STYLES,
  MV_BUTTON_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_CONFIRM_BAR_STYLES,
  MV_DISCLOSURE_STYLES,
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
  renderAlertRow,
  renderCardChromeState,
  renderCardHeader,
  renderEmptyState,
  renderEntityChip,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { cardMeta, resolveCardSize, resolveGridOptions } from "../meta.ts";
import {
  buildEntityWatchKey,
  callHaService,
  dispatchMoreInfo,
  isTerminalWriteIssue,
  navigateToLovelacePath,
  normalizeTargetRef,
  resolveCardLang,
  type TerminalWriteIssueKind,
  tCard,
} from "../shared.ts";
import { renderControlCurveSvg } from "./unit-settings-curve-svg.ts";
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
  normalizeSettingInput,
  percentToApproxAirflow,
  type SettingValidationIssue,
  stepSettingValue,
  type UnitSettingsCardConfig,
  validateSettingDrafts,
} from "./unit-settings-logic.ts";
import { UNIT_SETTINGS_STYLES } from "./unit-settings-styles.ts";

const _META = cardMeta("meltem-unit-settings-card");
const _APPLIED_EXPIRY_MS = 20_000;

let _curveInstanceCounter = 0;

interface AppliedSettingEntry {
  value: number;
  preValue: number | null;
  at: number;
}

interface DisclosureHeaderOptions {
  icon: string;
  iconClass?: string;
  title: string;
  titleBadge?: TemplateResult | typeof nothing;
  subtitle?: string;
  trailingBadge?: TemplateResult | typeof nothing;
  expanded: boolean;
  bodyId: string;
  dataCurve?: CurveKind;
  dataSection?: string;
  hasDirty: boolean;
  hasInvalid: boolean;
  worstWriteIssue: TerminalWriteIssueKind | null;
  onToggle: () => void;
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
    MV_DISCLOSURE_STYLES,
    UNIT_SETTINGS_STYLES,
  ];

  static override properties = {
    _config: { state: true },
    _drafts: { state: true },
    _editingRaw: { state: true },
    _appliedState: { state: true },
    _expandedCurves: { state: true },
    _extExpanded: { state: true },
    _saving: { state: true },
    _saveDone: { state: true },
    _saveTotal: { state: true },
    _actionError: { state: true },
  };

  static getStubConfig(): UnitSettingsCardConfig {
    return _META.stubConfig() as UnitSettingsCardConfig;
  }

  static getConfigForm(): Record<string, unknown> {
    return _META.configForm?.() ?? {};
  }

  private readonly _uid = `us${++_curveInstanceCounter}`;
  private readonly _ctrl: WidgetDataController<UnitSettingsPayload>;
  private _curvesUserToggled = false;
  private _lastDefaultExpandCurves: boolean | undefined;
  private _extUserToggled = false;
  private _appliedExpiryTimer: ReturnType<typeof setTimeout> | null = null;
  private _saveGen = 0;

  declare private _config: UnitSettingsCardConfig;
  declare private _drafts: Record<string, number>;
  declare private _editingRaw: Record<string, string>;
  declare private _appliedState: Record<string, AppliedSettingEntry>;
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
    this._appliedState = {};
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
        if (payload.found && Object.keys(this._appliedState).length > 0) {
          const now = Date.now();
          const toDelete: string[] = [];
          for (const f of allSettingFields(payload)) {
            const entry = this._appliedState[f.key];
            if (!entry) continue;
            const terminalError = isTerminalWriteIssue(f.write_status);
            const changedFromPre = f.value !== entry.preValue;
            const expired = now - entry.at > _APPLIED_EXPIRY_MS;
            if (f.value === entry.value || changedFromPre || terminalError || expired) {
              toDelete.push(f.key);
            }
          }
          if (toDelete.length > 0) {
            this._deleteAppliedKeys(toDelete);
          }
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

  private _appliedValues(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [key, entry] of Object.entries(this._appliedState)) {
      out[key] = entry.value;
    }
    return out;
  }

  private _setApplied(key: string, value: number, preValue: number | null, at: number): void {
    this._appliedState = { ...this._appliedState, [key]: { value, preValue, at } };
  }

  private _deleteAppliedKeys(keys: Iterable<string>): void {
    const next = { ...this._appliedState };
    let changed = false;
    for (const key of keys) {
      if (key in next) {
        delete next[key];
        changed = true;
      }
    }
    if (changed) {
      this._appliedState = next;
    }
  }

  private _clearAppliedExpiryTimer(): void {
    if (this._appliedExpiryTimer !== null) {
      clearTimeout(this._appliedExpiryTimer);
      this._appliedExpiryTimer = null;
    }
  }

  private _syncAppliedExpiryTimer(): void {
    this._clearAppliedExpiryTimer();
    const entries = Object.values(this._appliedState);
    if (entries.length === 0 || !this.isConnected) return;
    const now = Date.now();
    let minRemaining = _APPLIED_EXPIRY_MS;
    for (const entry of entries) {
      const elapsed = now - entry.at;
      minRemaining = Math.min(minRemaining, Math.max(0, _APPLIED_EXPIRY_MS - elapsed));
    }
    this._appliedExpiryTimer = setTimeout(() => {
      this._appliedExpiryTimer = null;
      this._pruneExpiredApplied();
    }, minRemaining + 25);
    unrefTimer(this._appliedExpiryTimer);
  }

  private _pruneExpiredApplied(): void {
    const entries = Object.entries(this._appliedState);
    if (entries.length === 0) return;
    const now = Date.now();
    const expired = entries
      .filter(([, entry]) => now - entry.at >= _APPLIED_EXPIRY_MS)
      .map(([key]) => key);
    if (expired.length > 0) {
      this._deleteAppliedKeys(expired);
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
      this._appliedState = {};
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
    const normalizedUnit = normalizeTargetRef(raw.unit);
    const normalizedEntity = normalizeTargetRef(raw.entity);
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
      return resolveCardSize(_META, this._config);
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
    return resolveGridOptions(_META);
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
    if (key.startsWith("humidity_")) return `${this._t("humidity_curve_title")}: ${label}`;
    if (key.startsWith("co2_")) return `${this._t("co2_curve_title")}: ${label}`;
    if (key.startsWith("external_input_")) return `${this._t("external_input_title")}: ${label}`;
    return label;
  }

  private _computeWatchKey(): string {
    const data = this._ctrl.data;
    if (!data?.found) return "";
    const ids: Array<string | null | undefined> = [
      ...allSettingFields(data).map((f) => f.entity_id),
      ...Object.values(data.entities ?? {}),
    ];
    return buildEntityWatchKey(this._ctrl.hass?.states, ids);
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
    const baseline =
      field.key in this._appliedState ? this._appliedState[field.key].value : field.value;
    if (nextValue === baseline) {
      delete nextDrafts[field.key];
    } else {
      nextDrafts[field.key] = nextValue;
    }
    this._drafts = nextDrafts;
  }

  private _onStep(field: SettingFieldPayload, direction: -1 | 1): void {
    this._clearEditingKey(field.key);
    const current = effectiveSettingValue(field, this._drafts, this._appliedValues());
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
        const current = effectiveSettingValue(field, this._drafts, this._appliedValues());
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

  private _displayUnit(unit: string, lang: string): string {
    return unit === "min" && isGermanLang(lang) ? "Min." : unit;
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
      startVal !== null ? (isCo2 ? `${startVal}\u00a0ppm` : formatPercent(startVal, 0, lang)) : "";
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
  ): TerminalWriteIssueKind | null {
    let worst: TerminalWriteIssueKind | null = null;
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

    const applied = this._appliedValues();
    const issues = validateSettingDrafts(data, this._drafts, applied);
    if (issues.length > 0) return;

    const dirtyKeys = computeDirtyKeys(data, this._drafts, applied);
    if (
      dirtyKeys.length === 0 ||
      dirtyKeys.some((key) => {
        const f = findField(data, key);
        return !f || !isSettingFieldWritable(data, f, this._drafts, applied);
      })
    ) {
      return;
    }

    const writes = buildOrderedSettingWrites(data, this._drafts, applied);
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
          !isSettingFieldWritable(currentData, currentField, this._drafts, this._appliedValues())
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
          this._deleteAppliedKeys([write.key]);
        } else {
          this._setApplied(write.key, write.value, preVal, Date.now());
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
      const toastKey = hasReadbackIssue
        ? completed === 1
          ? "toast_saved_with_issues_one"
          : "toast_saved_with_issues"
        : completed === 1
          ? "toast_saved_one"
          : "toast_saved";
      showToast(this._t(toastKey, { count: completed }), {
        host: this,
        kind: hasReadbackIssue ? "warning" : "success",
      });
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
    const displayUnit = this._displayUnit(issue.unit, lang);
    const unitSep = displayUnit === "%" && !isGermanLang(lang) ? "" : "\u00a0";
    const maxWithUnit = displayUnit ? `${issue.max}${unitSep}${displayUnit}` : String(issue.max);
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

  private _renderDisclosureHeader(opts: DisclosureHeaderOptions): TemplateResult {
    const stateClass = opts.hasInvalid ? "is-invalid" : opts.hasDirty ? "is-dirty" : "";
    const titleRow = html`
      <span class="us-disclosure-title-row">
        <span class="us-disclosure-title">${opts.title}</span>
        ${opts.titleBadge ?? nothing}
        ${opts.hasDirty ? html`<span class="us-dirty-dot" aria-hidden="true"></span>` : nothing}
        ${
          opts.hasInvalid
            ? html`
                <ha-icon
                  class="us-row-issue-icon is-error"
                  icon="mdi:alert-circle-outline"
                  aria-hidden="true"
                ></ha-icon>
              `
            : !opts.expanded && opts.worstWriteIssue
              ? html`
                  <ha-icon
                    class="us-row-issue-icon ${
                      opts.worstWriteIssue === "failed" ? "is-error" : "is-warn"
                    }"
                    icon=${
                      opts.worstWriteIssue === "failed"
                        ? "mdi:alert-circle-outline"
                        : "mdi:alert-outline"
                    }
                    aria-hidden="true"
                  ></ha-icon>
                  <span class="mv-sr-only">${this._common(opts.worstWriteIssue)}</span>
                `
              : nothing
        }
      </span>
    `;

    return html`
      <button
        type="button"
        class="mv-disclosure-btn us-disclosure-btn ${stateClass}"
        data-curve=${opts.dataCurve ?? nothing}
        data-section=${opts.dataSection ?? nothing}
        aria-expanded=${opts.expanded ? "true" : "false"}
        aria-controls=${opts.expanded ? opts.bodyId : nothing}
        @click=${opts.onToggle}
      >
        <span class="mv-disclosure-left us-disclosure-left">
          <ha-icon
            class=${opts.iconClass ?? nothing}
            icon=${opts.icon}
            aria-hidden="true"
          ></ha-icon>
          ${
            opts.subtitle !== undefined
              ? html`
                  <span class="us-disclosure-text">
                    ${titleRow}
                    ${opts.subtitle ? html`<span class="us-disclosure-sub">${opts.subtitle}</span>` : nothing}
                  </span>
                `
              : titleRow
          }
        </span>
        <span class="mv-disclosure-right">
          ${opts.trailingBadge ?? nothing}
          <ha-icon
            class="us-chevron"
            icon=${opts.expanded ? "mdi:chevron-up" : "mdi:chevron-down"}
            aria-hidden="true"
          ></ha-icon>
        </span>
      </button>
    `;
  }

  private _renderFieldControl(
    field: SettingFieldPayload,
    maxAirflow: number,
    applied: Readonly<Record<string, number>>,
    dirtyKeySet: ReadonlySet<string>,
    invalidKeys: ReadonlySet<string>,
    disabled: boolean,
    alertId: string,
  ): TemplateResult {
    const lang = this._lang();
    const val = effectiveSettingValue(field, this._drafts, applied);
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
    const displayUnit = this._displayUnit(field.unit, lang);
    const unitSep = displayUnit === "%" && !isGermanLang(lang) ? "" : "\u00a0";
    const rangeText = `${field.min_value}–${field.max_value}${displayUnit ? `${unitSep}${displayUnit}` : ""}`;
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
                    aria-label=${`${scopedLabel}${formatDashSep(lang)}${this._common("open_details")}`}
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
                displayUnit
                  ? html`<span class="us-num-unit" aria-hidden="true">${displayUnit}</span>`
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
    applied: Readonly<Record<string, number>>,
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

    const startVal = startField ? effectiveSettingValue(startField, this._drafts, applied) : null;
    const minVal = minField ? effectiveSettingValue(minField, this._drafts, applied) : null;
    const maxVal = maxField ? effectiveSettingValue(maxField, this._drafts, applied) : null;
    const geom = buildControlCurveGeometry(kind, startVal, minVal, maxVal, liveValue);

    const curveActive = data.available && isCurveModeActive(kind, data.operation_mode);
    const summaryText = this._formatCurveSummary(kind, startVal, minVal, maxVal);
    const liveShortText =
      liveValue !== null
        ? isCo2
          ? `${Math.round(liveValue)}\u00a0ppm`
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
    const liveStroke = geom.liveActive
      ? "var(--warning-color, #f59e0b)"
      : "var(--mv-outdoor-color, #26a69a)";

    return html`
      <div class="us-section" style="--us-accent:${accent}">
        ${this._renderDisclosureHeader({
          icon: isCo2 ? "mdi:molecule-co2" : "mdi:water-percent",
          iconClass: "us-curve-icon",
          title: this._t(isCo2 ? "co2_curve_title" : "humidity_curve_title"),
          titleBadge: curveActive
            ? html`<span class="mv-chip is-compact is-ok">${this._common("active")}</span>`
            : nothing,
          subtitle: summaryText,
          trailingBadge:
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
              : nothing,
          expanded,
          bodyId,
          dataCurve: kind,
          hasDirty: fields.some((f) => dirtyKeySet.has(f.key)),
          hasInvalid: fields.some((f) => invalidKeys.has(f.key)),
          worstWriteIssue: this._worstSectionWriteIssue(fields),
          onToggle: () => this._toggleCurve(kind),
        })}

        ${
          expanded
            ? html`
                <div id=${bodyId} class="us-disclosure-body">
                  <div class="us-curve-wrap">
                    ${
                      liveBadgeText
                        ? html`
                            <div class="us-curve-plot-head">
                              ${renderEntityChip(this, {
                                entityId: liveEntityId,
                                label: html`
                                  <span
                                    class="us-live-dot"
                                    style=${`background:${liveStroke}`}
                                    aria-hidden="true"
                                  ></span>
                                  <span>${liveBadgeText}</span>
                                `,
                                tone: geom.liveActive ? "warn" : undefined,
                                extraClass: liveEntityId ? "us-live-chip" : undefined,
                                ariaLabel: liveEntityId
                                  ? `${liveBadgeText}${formatDashSep(lang)}${this._common("open_details")}`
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
                  </div>

                  <div class="us-fields-grid">
                    ${fields.map((field) =>
                      this._renderFieldControl(
                        field,
                        data.max_airflow,
                        applied,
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
    applied: Readonly<Record<string, number>>,
    dirtyKeySet: ReadonlySet<string>,
    invalidKeys: ReadonlySet<string>,
    alertId: string,
  ): TemplateResult {
    const enabledFields = data.external_input_settings.filter((f) => f.enabled);
    const hasDisabledSome = enabledFields.length < data.external_input_settings.length;
    const allWaiting = data.external_input_enabled && enabledFields.every((f) => f.value === null);
    const extBodyId = `${this._uid}-ext-body`;

    return html`
      <div class="us-section">
        ${this._renderDisclosureHeader({
          icon: "mdi:electric-switch",
          title: this._t("external_input_title"),
          trailingBadge: html`
            <span class="mv-chip is-compact ${data.external_input_enabled ? "is-info" : ""}">
              ${
                data.external_input_enabled
                  ? this._t("external_input_badge_enabled")
                  : this._common("optional")
              }
            </span>
          `,
          expanded: this._extExpanded,
          bodyId: extBodyId,
          dataSection: "external_input",
          hasDirty: enabledFields.some((f) => dirtyKeySet.has(f.key)),
          hasInvalid: enabledFields.some((f) => invalidKeys.has(f.key)),
          worstWriteIssue: this._worstSectionWriteIssue(enabledFields),
          onToggle: () => this._toggleExternalInput(),
        })}

        ${
          this._extExpanded
            ? html`
                <div id=${extBodyId} class="us-disclosure-body">
                  ${
                    data.external_input_enabled
                      ? html`
                          ${
                            allWaiting
                              ? renderEmptyState(
                                  this._t("external_input_waiting"),
                                  "mdi:clock-outline",
                                )
                              : nothing
                          }
                          <div class="us-fields-grid">
                            ${enabledFields.map((field) =>
                              this._renderFieldControl(
                                field,
                                data.max_airflow,
                                applied,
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
    const chrome = renderCardChromeState({
      loading: !data,
      hasData: Boolean(data),
      error: err,
      errorFirst: true,
      lang: this._lang(),
      skeletonHeights: this._config.default_expand_curves ? [18, 104, 64] : [18, 48, 48, 40],
      onRetry: this._ctrl.retry,
      emptyMessage: data && !data.found ? this._common("unit_not_found") : null,
      emptyIcon: "mdi:tune-variant",
    });
    if (chrome || !data) return chrome!;

    const applied = this._appliedValues();
    const dirtyKeys = computeDirtyKeys(data, this._drafts, applied);
    const dirtyKeySet = new Set(dirtyKeys);
    const issues = validateSettingDrafts(data, this._drafts, applied);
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
        return Boolean(field && isSettingFieldWritable(data, field, this._drafts, applied));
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
    const hasStatusAlert = !data.available || (hasCurves && !data.control_settings_available);
    const hasHeaderMeta = Boolean(
      modeChipKey || (showUnitBadge && data.name) || (showProfileBadge && data.profile_label),
    );

    return html`
      <ha-card>
        ${
          this._config.show_header !== false
            ? renderCardHeader({
                icon: "mdi:tune-variant",
                title: this._t("title"),
                trailing: hasHeaderMeta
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
                  : nothing,
              })
            : nothing
        }

        <div class="mv-stack">
          ${renderPostLoadErrorBanner(err, this._common("retry"), this._ctrl.retry)}
          <div
            class="mv-alert-stack ${hasStatusAlert ? "" : "is-empty"}"
            role="status"
            aria-live="polite"
          >
            ${
              !data.available
                ? renderAlertRow({
                    severity: "error",
                    icon: "mdi:lan-disconnect",
                    title: this._t("unit_offline"),
                  })
                : hasCurves && !data.control_settings_available
                  ? renderAlertRow({
                      severity: "warning",
                      icon: "mdi:clock-alert-outline",
                      title: this._t("control_unavailable"),
                    })
                  : nothing
            }
          </div>
          ${
            modeHintKey
              ? renderAlertRow({
                  severity: "info",
                  icon: "mdi:information-outline",
                  title: this._t(modeHintKey),
                  titleClass: "us-mode-hint-text",
                  role: "status",
                })
              : nothing
          }

          ${
            issues.length > 0
              ? html`
                  <div id=${alertId} class="mv-alert-stack" role="alert">
                    ${issues.map((issue) =>
                      renderAlertRow({
                        severity: "error",
                        title: this._formatIssue(issue),
                      }),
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
                            applied,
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
                            applied,
                            dirtyKeySet,
                            invalidKeys,
                            alertId,
                          )
                        : nothing
                    }
                  </div>
                `
          }

          ${this._renderExternalInputSection(data, applied, dirtyKeySet, invalidKeys, alertId)}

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
                          : this._t(
                              dirtyKeys.length === 1 ? "unsaved_changes_one" : "unsaved_changes",
                              { count: dirtyKeys.length },
                            )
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
