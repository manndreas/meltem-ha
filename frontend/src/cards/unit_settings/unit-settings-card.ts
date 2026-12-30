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

import { html, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";

import "../../components/tooltip.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N, type CommonUiI18nKey } from "../../generated/i18n/common.ts";
import {
  UNIT_SETTINGS_CARD_I18N,
  type UnitSettingsCardI18nKey,
} from "../../generated/i18n/unit_settings.ts";
import {
  formatDashSep,
  formatInteger,
  formatPercent,
  isGermanLang,
  ownGet,
  ownSet,
} from "../../shared/format.ts";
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
import type { SettingFieldPayload, UnitSettingsPayload, WriteStatusKind } from "../../types.ts";
import {
  type ConfigResetAction,
  cleanConfigString,
  cleanOptionalBoolean,
  MeltemWidgetCard,
} from "../base_card.ts";
import {
  type IconBadgeTone,
  renderAlertRow,
  renderCardChromeState,
  renderCardHeader,
  renderEmptyState,
  renderEntityChip,
  renderLiveRegion,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { cardMeta } from "../meta.ts";
import {
  buildEntityWatchKey,
  callHaService,
  canNavigateRoom,
  focusShadowElement,
  handleSpaLinkClick,
  isTerminalWriteIssue,
  normalizeTargetRef,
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

const _APPLIED_EXPIRY_MS = 20_000;
const _MAX_INPUT_CH = 8;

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
  dirtyCount: number;
  hasInvalid: boolean;
  worstWriteIssue: TerminalWriteIssueKind | null;
  onToggle: () => void;
}

interface WriteTagSpec {
  readonly icon: string;
  readonly toneClass: "is-confirmed" | "is-pending" | "is-warn" | "is-error";
}

const _WRITE_TAG_SPECS: Readonly<Record<Exclude<WriteStatusKind, "superseded">, WriteTagSpec>> = {
  confirmed: { icon: "mdi:check-circle-outline", toneClass: "is-confirmed" },
  pending: { icon: "mdi:progress-clock", toneClass: "is-pending" },
  mismatch: { icon: "mdi:alert-outline", toneClass: "is-warn" },
  unconfirmed: { icon: "mdi:clock-alert-outline", toneClass: "is-warn" },
  unverifiable: { icon: "mdi:information-outline", toneClass: "is-pending" },
  failed: { icon: "mdi:alert-circle-outline", toneClass: "is-error" },
};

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

function _safeDomId(key: string): string {
  return key.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function _finiteOrNull(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export class MeltemUnitSettingsCard extends MeltemWidgetCard<
  UnitSettingsCardConfig,
  UnitSettingsPayload
> {
  protected static override _meta = cardMeta("meltem-unit-settings-card");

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
    _drafts: { state: true },
    _editingRaw: { state: true },
    _invalidRawKeys: { state: true },
    _appliedState: { state: true },
    _expandedCurves: { state: true },
    _extExpanded: { state: true },
    _saving: { state: true },
    _saveDone: { state: true },
    _saveTotal: { state: true },
    _actionError: { state: true },
  };

  private readonly _uid = `us${++_curveInstanceCounter}`;
  private _curvesUserToggled = false;
  private _lastDefaultExpandCurves: boolean | undefined;
  private _extUserToggled = false;
  private _lastUnitKey: string | null = null;
  private _appliedExpiryTimer: ReturnType<typeof setTimeout> | null = null;
  private _saveGen = 0;
  private readonly _editingPreDraft = new Map<string, number | undefined>();

  declare private _drafts: Record<string, number>;
  declare private _editingRaw: Record<string, string>;
  declare private _invalidRawKeys: ReadonlySet<string>;
  declare private _appliedState: Record<string, AppliedSettingEntry>;
  declare private _expandedCurves: ReadonlySet<CurveKind>;
  declare private _extExpanded: boolean;
  declare private _saving: boolean;
  declare private _saveDone: number;
  declare private _saveTotal: number;
  declare private _actionError: string | null;

  constructor() {
    super({
      subscribeType: "meltem_ventilation/subscribe_unit_settings",
      fallbackType: "meltem_ventilation/unit_settings",
      initialConfig: {},
    });
    this._drafts = {};
    this._editingRaw = {};
    this._invalidRawKeys = new Set();
    this._appliedState = {};
    this._expandedCurves = new Set();
    this._extExpanded = false;
    this._saving = false;
    this._saveDone = 0;
    this._saveTotal = 0;
    this._actionError = null;
  }

  protected override _onPayload(payload: UnitSettingsPayload): void {
    if (!payload.found) {
      if (this._lastUnitKey !== null) {
        this._cancelTransientState(true);
      }
      return;
    }

    if (this._lastUnitKey !== null && payload.unit_key !== this._lastUnitKey) {
      this._cancelTransientState(true);
    }
    this._lastUnitKey = payload.unit_key;

    this._pruneAppliedFromPayload(payload);

    if (
      !this._extUserToggled &&
      payload.external_input_enabled &&
      !payload.supports_humidity_control &&
      !payload.supports_co2_control
    ) {
      this._extExpanded = true;
    }
  }

  private _pruneAppliedFromPayload(payload: UnitSettingsPayload): void {
    const appliedEntries = Object.entries(this._appliedState);
    if (appliedEntries.length === 0) return;

    const now = Date.now();
    const fieldsByKey = new Map<string, SettingFieldPayload>();
    for (const field of allSettingFields(payload)) {
      fieldsByKey.set(field.key, field);
    }

    const toDelete: string[] = [];
    for (const [key, entry] of appliedEntries) {
      const field = fieldsByKey.get(key);
      if (
        !payload.available ||
        !field?.enabled ||
        field.value === entry.value ||
        field.value !== entry.preValue ||
        isTerminalWriteIssue(field.write_status) ||
        now - entry.at >= _APPLIED_EXPIRY_MS
      ) {
        toDelete.push(key);
      }
    }
    if (toDelete.length > 0) {
      this._deleteAppliedKeys(toDelete);
    }
    this._syncAppliedExpiryTimer();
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
      if (Object.hasOwn(next, key)) {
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
    this._invalidRawKeys = new Set();
    this._editingPreDraft.clear();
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
      this._lastUnitKey = null;
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this._pruneExpiredApplied();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._cancelTransientState(false);
  }

  protected override _normalizeConfig(raw: Record<string, unknown>): UnitSettingsCardConfig {
    return {
      type: cleanConfigString(raw.type),
      unit: normalizeTargetRef(raw.unit),
      entity: normalizeTargetRef(raw.entity),
      show_header: cleanOptionalBoolean(raw.show_header),
      show_unit_badge: cleanOptionalBoolean(raw.show_unit_badge),
      show_profile_badge: cleanOptionalBoolean(raw.show_profile_badge),
      default_expand_curves: cleanOptionalBoolean(raw.default_expand_curves),
      language: cleanConfigString(raw.language),
    };
  }

  protected override _configResetAction(
    prevConfig: UnitSettingsCardConfig,
    nextConfig: UnitSettingsCardConfig,
    hadConfig: boolean,
  ): ConfigResetAction {
    if (prevConfig.unit !== nextConfig.unit || prevConfig.entity !== nextConfig.entity) {
      return "clear";
    }
    return super._configResetAction(prevConfig, nextConfig, hadConfig);
  }

  protected override _onConfigChanged(
    prevConfig: UnitSettingsCardConfig,
    nextConfig: UnitSettingsCardConfig,
  ): void {
    const targetChanged =
      prevConfig.unit !== nextConfig.unit || prevConfig.entity !== nextConfig.entity;
    const nextDefault = Boolean(nextConfig.default_expand_curves);
    if (targetChanged) {
      this._cancelTransientState(true);
      this._lastDefaultExpandCurves = nextDefault;
    } else if (!this._curvesUserToggled || nextDefault !== this._lastDefaultExpandCurves) {
      this._expandedCurves = this._defaultExpandedCurves(nextDefault);
      this._lastDefaultExpandCurves = nextDefault;
    }
  }

  protected override _wsParams(): Record<string, unknown> {
    const params = super._wsParams();
    if (this._config.unit) params.unit = this._config.unit;
    if (this._config.entity) params.entity_id = this._config.entity;
    return params;
  }

  protected override _cardSizeOptions(): UnitSettingsCardConfig {
    return this._config;
  }

  public override getCardSize(): number {
    const data = this._widget.data;
    if (!data?.found) {
      return super.getCardSize();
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
    if (Object.hasOwn(_FIELD_COMMON_LABEL_MAP, key)) {
      return this._common(_FIELD_COMMON_LABEL_MAP[key]);
    }
    return Object.hasOwn(_FIELD_LABEL_MAP, key) ? this._t(_FIELD_LABEL_MAP[key]) : key;
  }

  private _scopedFieldLabel(key: string): string {
    const label = this._fieldLabel(key);
    if (key.startsWith("humidity_")) return `${this._t("humidity_curve_title")}: ${label}`;
    if (key.startsWith("co2_")) return `${this._t("co2_curve_title")}: ${label}`;
    if (key.startsWith("external_input_")) return `${this._t("external_input_title")}: ${label}`;
    return label;
  }

  protected override _watchKey(): string {
    const data = this._widget.data;
    if (!data?.found) return "";
    const ids: Array<string | null | undefined> = [
      ...allSettingFields(data).map((f) => f.entity_id),
      ...Object.values(data.entities ?? {}),
    ];
    return buildEntityWatchKey(this._widget.hass?.states, ids);
  }

  private _clearEditingKey(key: string): void {
    this._editingPreDraft.delete(key);
    if (this._invalidRawKeys.has(key)) {
      const nextInvalid = new Set(this._invalidRawKeys);
      nextInvalid.delete(key);
      this._invalidRawKeys = nextInvalid;
    }
    if (!Object.hasOwn(this._editingRaw, key)) return;
    const next = { ...this._editingRaw };
    delete next[key];
    this._editingRaw = next;
  }

  private _setInvalidRawKey(key: string, invalid: boolean): void {
    if (this._invalidRawKeys.has(key) === invalid) return;
    const next = new Set(this._invalidRawKeys);
    if (invalid) next.add(key);
    else next.delete(key);
    this._invalidRawKeys = next;
  }

  private _restorePreEditDraft(key: string): void {
    if (!this._editingPreDraft.has(key)) return;
    const prev = this._editingPreDraft.get(key);
    const nextDrafts = { ...this._drafts };
    if (prev === undefined) {
      delete nextDrafts[key];
    } else {
      nextDrafts[key] = prev;
    }
    this._drafts = nextDrafts;
  }

  private _setDraft(field: SettingFieldPayload, nextValue: number): void {
    this._actionError = null;
    const nextDrafts = { ...this._drafts };
    const baseline = Object.hasOwn(this._appliedState, field.key)
      ? this._appliedState[field.key].value
      : field.value;
    if (nextValue === baseline) {
      delete nextDrafts[field.key];
    } else {
      nextDrafts[field.key] = nextValue;
    }
    this._drafts = nextDrafts;
  }

  private _onStep(field: SettingFieldPayload, direction: -1 | 1): void {
    if (this._saving) return;
    this._clearEditingKey(field.key);
    const current = effectiveSettingValue(field, this._drafts, this._appliedValues());
    const next = stepSettingValue(field, current, direction);
    this._setDraft(field, next);
  }

  private _onNumberTyping(field: SettingFieldPayload, ev: Event): void {
    if (this._saving || !(ev.currentTarget instanceof HTMLInputElement)) return;
    const inputEl = ev.currentTarget;
    if (!Object.hasOwn(this._editingRaw, field.key)) {
      this._editingPreDraft.set(
        field.key,
        Object.hasOwn(this._drafts, field.key) ? this._drafts[field.key] : undefined,
      );
    }
    const raw = inputEl.value;
    this._editingRaw = { ...this._editingRaw, [field.key]: raw };
    const trimmed = raw.trim();
    const isBadInput = Boolean(inputEl.validity?.badInput);
    if (isBadInput) {
      this._setInvalidRawKey(field.key, true);
      return;
    }
    if (trimmed === "") {
      this._setInvalidRawKey(field.key, false);
      this._restorePreEditDraft(field.key);
      return;
    }
    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      this._setInvalidRawKey(field.key, true);
      return;
    }
    this._setInvalidRawKey(field.key, false);
    const nextVal =
      parsed < field.min_value || parsed > field.max_value
        ? parsed
        : normalizeSettingInput(field, parsed);
    this._setDraft(field, nextVal);
  }

  private _onNumberKeyDown(field: SettingFieldPayload, ev: KeyboardEvent): void {
    if (
      this._saving ||
      ev.isComposing ||
      ev.altKey ||
      ev.ctrlKey ||
      ev.metaKey ||
      ev.shiftKey ||
      !(ev.currentTarget instanceof HTMLInputElement)
    ) {
      return;
    }
    if (ev.key === "Enter") {
      this._commitNumberInput(field, ev.currentTarget);
      return;
    }
    if (ev.key === "Escape" && Object.hasOwn(this._editingRaw, field.key)) {
      ev.preventDefault();
      ev.stopPropagation();
      this._restorePreEditDraft(field.key);
      this._clearEditingKey(field.key);
      const current = effectiveSettingValue(field, this._drafts, this._appliedValues());
      ev.currentTarget.value = current !== null ? String(current) : "";
    }
  }

  private _onNumberBlur(field: SettingFieldPayload, ev: Event): void {
    if (!Object.hasOwn(this._editingRaw, field.key)) return;
    if (ev.currentTarget instanceof HTMLInputElement) {
      this._commitNumberInput(field, ev.currentTarget);
    }
  }

  private _onNumberInput(field: SettingFieldPayload, ev: Event): void {
    if (ev.currentTarget instanceof HTMLInputElement) {
      this._commitNumberInput(field, ev.currentTarget);
    }
  }

  private _commitNumberInput(field: SettingFieldPayload, inputEl: HTMLInputElement): void {
    if (this._saving) return;
    const raw = inputEl.value;
    const trimmed = raw.trim();
    const isBadInput = Boolean(inputEl.validity?.badInput);
    const parsed = Number(trimmed);
    if (isBadInput || trimmed === "" || !Number.isFinite(parsed)) {
      this._restorePreEditDraft(field.key);
      this._clearEditingKey(field.key);
      const current = effectiveSettingValue(field, this._drafts, this._appliedValues());
      inputEl.value = current !== null ? String(current) : "";
      return;
    }
    this._clearEditingKey(field.key);
    const normalized = normalizeSettingInput(field, parsed);
    this._setDraft(field, normalized);
    if (inputEl.value !== String(normalized)) {
      inputEl.value = String(normalized);
    }
  }

  private _flushPendingEditingRaw(data: UnitSettingsPayload): void {
    const entries = Object.entries(this._editingRaw);
    if (entries.length === 0) return;
    const hadInvalid = new Set(this._invalidRawKeys);
    this._editingRaw = {};
    this._invalidRawKeys = new Set();
    this._editingPreDraft.clear();
    for (const [key, raw] of entries) {
      if (hadInvalid.has(key)) continue;
      const field = findField(data, key);
      if (!field?.enabled || !cleanConfigString(field.entity_id)) continue;
      const trimmed = raw.trim();
      const parsed = Number(trimmed);
      if (trimmed !== "" && Number.isFinite(parsed)) {
        this._setDraft(field, normalizeSettingInput(field, parsed));
      }
    }
  }

  private _discardChanges(): void {
    if (this._saving) return;
    this._drafts = {};
    this._editingRaw = {};
    this._invalidRawKeys = new Set();
    this._editingPreDraft.clear();
    this._actionError = null;
    focusShadowElement(this, ['.us-disclosure-btn[aria-expanded="true"]', ".us-disclosure-btn"]);
  }

  private _dismissActionError(): void {
    this._actionError = null;
    focusShadowElement(this, [
      ".mv-confirm-bar .mv-btn-tonal",
      ".mv-confirm-bar .mv-btn-secondary",
      ".us-disclosure-btn",
    ]);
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
      startVal !== null
        ? isCo2
          ? `${formatInteger(startVal, lang)}\u00a0ppm`
          : formatPercent(startVal, 0, lang)
        : "";
    const rangeText =
      minVal !== null && maxVal !== null
        ? `${formatInteger(minVal, lang)}–${formatPercent(maxVal, 0, lang)}`
        : "";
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
    const hass = this._widget.hass;
    const data = this._widget.data;
    if (!hass || !data?.found || !data.available || this._saving) return;
    if (this._invalidRawKeys.size > 0) return;

    this._flushPendingEditingRaw(data);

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
      ownSet(preValues, f.key, f.value);
    }

    this._saving = true;
    this._saveDone = 0;
    this._saveTotal = writes.length;
    this._actionError = null;

    let completed = 0;
    const writtenKeys: string[] = [];
    const preWriteRefs = new Map<string, UnitSettingsPayload>();
    try {
      for (const write of writes) {
        if (saveGen !== this._saveGen || !this.isConnected) return;
        const activeHass = this._widget.hass;
        const currentData = this._widget.data;
        const currentField = currentData?.found ? findField(currentData, write.key) : undefined;
        if (
          !activeHass ||
          !currentData?.found ||
          !currentField ||
          currentField.entity_id !== write.entity_id ||
          !isSettingFieldWritable(currentData, currentField, this._drafts, this._appliedValues())
        ) {
          this._actionError = this._t("save_aborted_offline");
          return;
        }
        const preDataRef = currentData;
        preWriteRefs.set(write.key, preDataRef);
        await callHaService(activeHass, "number", "set_value", {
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

        const postData = this._widget.data;
        const liveField = postData?.found ? findField(postData, write.key) : undefined;
        const preVal = ownGet(preValues, write.key) ?? null;
        const readbackAlreadySettled =
          postData !== preDataRef &&
          (!postData?.found ||
            !postData.available ||
            !liveField?.enabled ||
            isTerminalWriteIssue(liveField.write_status) ||
            liveField.value === write.value ||
            liveField.value !== preVal);
        if (readbackAlreadySettled) {
          this._deleteAppliedKeys([write.key]);
        } else {
          this._setApplied(write.key, write.value, preVal, Date.now());
        }
        this._syncAppliedExpiryTimer();
      }
      if (!this._widget.isSubscribed) {
        await this._widget.refresh();
        if (saveGen !== this._saveGen || !this.isConnected) return;
      }
      const latestData = this._widget.data;
      const hasReadbackIssue = latestData?.found
        ? writtenKeys.some((key) => {
            if (latestData === preWriteRefs.get(key)) return false;
            return isTerminalWriteIssue(findField(latestData, key)?.write_status);
          })
        : false;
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
        this._saveDone = 0;
        this._saveTotal = 0;
      }
    }
  }

  private _formatIssue(issue: SettingValidationIssue): string {
    const lang = this._lang();
    if (issue.kind === "min_exceeds_max") {
      const curve =
        issue.curve === "co2" ? this._t("co2_curve_title") : this._t("humidity_curve_title");
      return this._t("validation_min_exceeds_max", {
        curve,
        min: formatInteger(issue.min, lang),
        max: formatInteger(issue.max, lang),
      });
    }
    const displayUnit = this._displayUnit(issue.unit, lang);
    const unitSep = displayUnit === "%" && !isGermanLang(lang) ? "" : "\u00a0";
    const formattedMax = formatInteger(issue.max, lang);
    const maxWithUnit = displayUnit ? `${formattedMax}${unitSep}${displayUnit}` : formattedMax;
    return this._t("validation_out_of_range", {
      field: this._scopedFieldLabel(issue.fieldKey),
      min: formatInteger(issue.min, lang),
      max_with_unit: maxWithUnit,
    });
  }

  private _renderWriteTag(
    status: WriteStatusKind | null,
    detail: string | null,
    scopedLabel: string,
  ): TemplateResult | typeof nothing {
    if (!status || status === "superseded" || !Object.hasOwn(_WRITE_TAG_SPECS, status)) {
      return nothing;
    }
    const spec = _WRITE_TAG_SPECS[status];
    const statusText = this._common(status);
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

  private _renderDeviceLink(deviceUrl: string): TemplateResult {
    return html`
      <a
        class="mv-btn-secondary"
        href=${deviceUrl}
        @click=${(ev: MouseEvent) => handleSpaLinkClick(ev, deviceUrl)}
      >
        <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
        <span>${this._t("open_device_settings")}</span>
      </a>
    `;
  }

  private _renderDisclosureHeader(opts: DisclosureHeaderOptions): TemplateResult {
    const hasDirty = opts.dirtyCount > 0;
    const stateClass = opts.hasInvalid ? "is-invalid" : hasDirty ? "is-dirty" : "";
    const unsavedBadge =
      !opts.expanded && hasDirty
        ? html`
            <span class="mv-chip is-compact us-unsaved-chip">
              ${this._t("unsaved_count", { count: opts.dirtyCount })}
            </span>
          `
        : nothing;
    const titleRow = html`
      <span class="us-disclosure-title-row">
        <span class="us-disclosure-title">${opts.title}</span>
        ${opts.titleBadge ?? nothing}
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
          ${unsavedBadge}
          ${opts.trailingBadge ?? nothing}
          <ha-icon
            class="us-chevron ${opts.expanded ? "is-open" : ""}"
            icon="mdi:chevron-down"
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
    const displayValue = Object.hasOwn(this._editingRaw, field.key)
      ? this._editingRaw[field.key]
      : val !== null
        ? String(val)
        : "";
    const dirty = dirtyKeySet.has(field.key);
    const isInvalid = invalidKeys.has(field.key);
    const label = this._fieldLabel(field.key);
    const scopedLabel = this._scopedFieldLabel(field.key);
    const entityId = cleanConfigString(field.entity_id) ?? null;
    const isDisabled = disabled || !field.enabled || !entityId || this._saving;
    const approxM3h = _PERCENT_AIRFLOW_KEYS.has(field.key)
      ? percentToApproxAirflow(val, maxAirflow)
      : null;
    const displayUnit = this._displayUnit(field.unit, lang);
    const unitSep = displayUnit === "%" && !isGermanLang(lang) ? "" : "\u00a0";
    const rangeText = `${formatInteger(field.min_value, lang)}–${formatInteger(field.max_value, lang)}${displayUnit ? `${unitSep}${displayUnit}` : ""}`;
    const inputCh = Math.min(_MAX_INPUT_CH, Math.max(2, displayValue.length)) + 0.6;
    const footId = `${this._uid}-foot-${_safeDomId(field.key)}`;
    const describedBy = isInvalid ? `${footId} ${alertId}` : footId;

    return html`
      <div
        class="us-field ${dirty ? "is-dirty" : ""} ${isInvalid ? "is-invalid" : ""}"
        role="group"
        aria-label=${scopedLabel}
      >
        <div class="us-field-head">
          <span class="us-field-label" title=${label}>${label}</span>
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
                inputmode="numeric"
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
                @keydown=${(ev: KeyboardEvent) => this._onNumberKeyDown(field, ev)}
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
            ${approxM3h !== null ? this._t("level_m3h_hint", { m3h: formatInteger(approxM3h, lang) }) : rangeText}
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
    const finiteLive = _finiteOrNull(liveValue);
    const geom = buildControlCurveGeometry(kind, startVal, minVal, maxVal, finiteLive);

    const curveActive = data.available && isCurveModeActive(kind, data.operation_mode);
    const summaryText = this._formatCurveSummary(kind, startVal, minVal, maxVal);
    const liveShortText =
      finiteLive !== null
        ? isCo2
          ? `${formatInteger(finiteLive, lang)}\u00a0ppm`
          : formatPercent(finiteLive, 0, lang)
        : "";
    const liveBadgeText = liveShortText
      ? this._t("curve_live_badge", { value: liveShortText })
      : "";
    const liveEntityId =
      cleanConfigString(
        isCo2 ? data.entities?.co2_extract_air : data.entities?.humidity_extract_air,
      ) ?? null;
    const ariaLabel = this._t(isCo2 ? "curve_aria_co2" : "curve_aria_humidity", {
      start: formatInteger(startVal, lang),
      min: formatInteger(minVal, lang),
      max: formatInteger(maxVal, lang),
    });
    const liveStroke = geom.liveActive
      ? "var(--warning-color, #ffa600)"
      : "var(--mv-outdoor-color, #26a69a)";
    const dirtyCount = fields.filter((f) => dirtyKeySet.has(f.key)).length;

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
          expanded,
          bodyId,
          dataCurve: kind,
          dirtyCount,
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
                                    class="us-live-dot${geom.liveActive ? " is-active" : ""}"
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
                        !isSettingFieldWritable(data, field, this._drafts, applied),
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
  ): TemplateResult | typeof nothing {
    const enabledFields = data.external_input_settings.filter((f) => f.enabled);
    const showEnabledFields = data.external_input_enabled && enabledFields.length > 0;
    const deviceUrl = canNavigateRoom(data.device_url, false) ? data.device_url.trim() : null;

    if (!showEnabledFields) {
      if (!deviceUrl) return nothing;
      return html`
        <div class="us-ext-footnote" data-section="external_input">
          <span class="us-ext-footnote-label">
            <ha-icon icon="mdi:electric-switch" aria-hidden="true"></ha-icon>
            <span>${this._t("external_input_title")}</span>
          </span>
          <a
            class="us-ext-footnote-link"
            href=${deviceUrl}
            @click=${(ev: MouseEvent) => handleSpaLinkClick(ev, deviceUrl)}
          >
            <span>${this._t("open_device_settings")}</span>
            <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
          </a>
        </div>
      `;
    }

    const hasDisabledSome = enabledFields.length < data.external_input_settings.length;
    const allWaiting =
      data.available && enabledFields.every((f) => effectiveSettingValue(f, {}, applied) === null);
    const extBodyId = `${this._uid}-ext-body`;
    const dirtyCount = enabledFields.filter((f) => dirtyKeySet.has(f.key)).length;

    return html`
      <div class="us-section">
        ${this._renderDisclosureHeader({
          icon: "mdi:electric-switch",
          title: this._t("external_input_title"),
          trailingBadge: html`
            <span class="mv-chip is-compact is-info">
              ${this._t("external_input_badge_enabled")}
            </span>
          `,
          expanded: this._extExpanded,
          bodyId: extBodyId,
          dataSection: "external_input",
          dirtyCount,
          hasInvalid: enabledFields.some((f) => invalidKeys.has(f.key)),
          worstWriteIssue: this._worstSectionWriteIssue(enabledFields),
          onToggle: () => this._toggleExternalInput(),
        })}

        ${
          this._extExpanded
            ? html`
                <div id=${extBodyId} class="us-disclosure-body">
                  ${
                    allWaiting
                      ? renderEmptyState(this._t("external_input_waiting"), "mdi:clock-outline")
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
                        !isSettingFieldWritable(data, field, this._drafts, applied),
                        alertId,
                      ),
                    )}
                  </div>
                  ${
                    hasDisabledSome && deviceUrl
                      ? html`
                          <div class="us-optin-box">
                            <span class="us-optin-text">
                              ${this._t("external_input_partial_hint")}
                            </span>
                            ${this._renderDeviceLink(deviceUrl)}
                          </div>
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

  private _headerBadgeTone(data: UnitSettingsPayload): IconBadgeTone {
    if (!data.available) return "error";
    const hasCurves = data.supports_humidity_control || data.supports_co2_control;
    if (hasCurves && !data.control_settings_available) return "warn";
    const anyCurveActive =
      (data.supports_humidity_control && isCurveModeActive("humidity", data.operation_mode)) ||
      (data.supports_co2_control && isCurveModeActive("co2", data.operation_mode));
    if (anyCurveActive) return "ok";
    const opMode = cleanConfigString(data.operation_mode);
    if (opMode === "off" || opMode === "inactive") return "off";
    return "primary";
  }

  private _renderHeader(data: UnitSettingsPayload): TemplateResult | typeof nothing {
    if (this._config.show_header === false) return nothing;
    const showUnitBadge = this._config.show_unit_badge !== false;
    const showProfileBadge = this._config.show_profile_badge === true;
    const hasHeaderMeta = Boolean(
      (showUnitBadge && data.name) || (showProfileBadge && data.profile_label),
    );
    return renderCardHeader({
      icon: "mdi:tune-variant",
      badgeTone: this._headerBadgeTone(data),
      title: this._t(data.external_input_enabled ? "title" : "title_sensor_control"),
      heading: true,
      trailing: hasHeaderMeta
        ? html`
            <span class="us-header-meta">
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
    });
  }

  private _renderActionErrorBox(
    hasDirty: boolean,
    canSave: boolean,
  ): TemplateResult | typeof nothing {
    if (!this._actionError) return nothing;
    return html`
      <div class="mv-error-box">
        <span class="mv-error-msg">
          <ha-icon icon="mdi:alert-circle-outline" aria-hidden="true"></ha-icon>
          <span>${this._actionError}</span>
        </span>
        <span class="us-error-actions">
          ${
            hasDirty
              ? html`
                  <button
                    type="button"
                    class="mv-retry-btn"
                    aria-busy=${this._saving ? "true" : nothing}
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
            @click=${this._dismissActionError}
          >
            <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
          </button>
        </span>
      </div>
    `;
  }

  private _renderSaveBar(
    dirtyCount: number,
    hasIssues: boolean,
    canSave: boolean,
  ): TemplateResult | typeof nothing {
    if (dirtyCount === 0 && !this._saving) return nothing;
    return html`
      <div
        class="mv-confirm-bar ${hasIssues ? "is-danger" : ""}"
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
              : this._t(dirtyCount === 1 ? "unsaved_changes_one" : "unsaved_changes", {
                  count: dirtyCount,
                })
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
            aria-busy=${this._saving ? "true" : nothing}
            ?disabled=${this._saving || !canSave}
            @click=${() => void this._saveChanges()}
          >
            <ha-icon icon="mdi:content-save-outline" aria-hidden="true"></ha-icon>
            <span>${this._t("save_changes")}</span>
          </button>
        </span>
      </div>
    `;
  }

  override render(): TemplateResult {
    const data = this._widget.data;
    const err = this._widget.error;
    const chrome = renderCardChromeState({
      loading: !data,
      hasData: Boolean(data),
      error: err,
      errorFirst: true,
      lang: this._lang(),
      skeletonHeights: this._config.default_expand_curves ? [18, 104, 64] : [18, 48, 48, 40],
      onRetry: this._widget.retry,
      emptyMessage: data && !data.found ? this._common("unit_not_found") : null,
      emptyIcon: "mdi:tune-variant",
    });
    if (chrome) return chrome;
    const resolvedData = data as UnitSettingsPayload;

    const applied = this._appliedValues();
    const dirtyKeys = computeDirtyKeys(resolvedData, this._drafts, applied);
    const dirtyKeySet = new Set(dirtyKeys);
    const baseIssues = validateSettingDrafts(resolvedData, this._drafts, applied);
    const issues: SettingValidationIssue[] = [...baseIssues];
    const seenOutOfRange = new Set<string>();
    for (const issue of baseIssues) {
      if (issue.kind === "out_of_range") {
        seenOutOfRange.add(issue.fieldKey);
      }
    }
    for (const key of this._invalidRawKeys) {
      if (seenOutOfRange.has(key)) continue;
      const field = findField(resolvedData, key);
      if (!field?.enabled || !cleanConfigString(field.entity_id)) continue;
      issues.push({
        kind: "out_of_range",
        fieldKey: field.key,
        min: field.min_value,
        max: field.max_value,
        unit: field.unit,
      });
    }
    const invalidKeys = new Set<string>();
    for (const issue of issues) {
      if (issue.kind === "out_of_range") {
        invalidKeys.add(issue.fieldKey);
      } else {
        invalidKeys.add(`${issue.curve}_min_level`);
        invalidKeys.add(`${issue.curve}_max_level`);
      }
    }

    const canSave =
      resolvedData.available &&
      dirtyKeys.length > 0 &&
      issues.length === 0 &&
      dirtyKeys.every((key) => {
        const field = findField(resolvedData, key);
        return Boolean(field && isSettingFieldWritable(resolvedData, field, this._drafts, applied));
      });

    const hasCurves = resolvedData.supports_humidity_control || resolvedData.supports_co2_control;
    const anyCurveExpanded =
      (resolvedData.supports_humidity_control && this._expandedCurves.has("humidity")) ||
      (resolvedData.supports_co2_control && this._expandedCurves.has("co2"));
    const alertId = `${this._uid}-validation-alert`;
    const opMode = cleanConfigString(resolvedData.operation_mode) ?? null;
    const isManualMode = opMode === "manual" || opMode === "unbalanced";
    const isOffMode = opMode === "off" || opMode === "inactive";
    const curvesIdle =
      hasCurves && resolvedData.available && resolvedData.control_settings_available;
    const modeHintKey: UnitSettingsCardI18nKey | null =
      anyCurveExpanded && curvesIdle
        ? isManualMode
          ? "manual_mode_hint"
          : isOffMode
            ? "off_mode_hint"
            : null
        : null;
    const statusAlertContent = !resolvedData.available
      ? renderAlertRow({
          severity: "error",
          icon: "mdi:lan-disconnect",
          title: this._t("unit_offline"),
        })
      : hasCurves && !resolvedData.control_settings_available
        ? renderAlertRow({
            severity: "warning",
            icon: "mdi:clock-alert-outline",
            title: this._t("control_unavailable"),
          })
        : nothing;

    return html`
      <ha-card>
        ${this._renderHeader(resolvedData)}

        <div class="mv-stack">
          ${renderPostLoadErrorBanner(err, this._common("retry"), this._widget.retry)}
          ${renderLiveRegion({
            role: "status",
            politeness: "polite",
            extraClass: "mv-alert-stack",
            content: statusAlertContent,
          })}
          ${renderLiveRegion({
            role: "status",
            politeness: "polite",
            content: modeHintKey
              ? renderAlertRow({
                  severity: "info",
                  icon: "mdi:information-outline",
                  title: this._t(modeHintKey),
                  titleClass: "us-mode-hint-text",
                })
              : nothing,
          })}

          <div
            id=${alertId}
            class="mv-live-region mv-alert-stack${issues.length > 0 ? "" : " is-empty"}"
            role="alert"
            aria-live="assertive"
            aria-atomic="true"
          >
            ${issues.map((issue) =>
              renderAlertRow({
                severity: "error",
                title: this._formatIssue(issue),
              }),
            )}
          </div>

          ${
            !hasCurves
              ? renderEmptyState(this._t("unsupported_curves"))
              : html`
                  <div
                    class="us-curves-grid ${
                      resolvedData.supports_humidity_control && resolvedData.supports_co2_control
                        ? "has-two"
                        : ""
                    }"
                  >
                    ${
                      resolvedData.supports_humidity_control
                        ? this._renderCurveSection(
                            "humidity",
                            resolvedData.humidity_settings,
                            resolvedData.humidity_extract_air,
                            resolvedData,
                            applied,
                            dirtyKeySet,
                            invalidKeys,
                            alertId,
                          )
                        : nothing
                    }
                    ${
                      resolvedData.supports_co2_control
                        ? this._renderCurveSection(
                            "co2",
                            resolvedData.co2_settings,
                            resolvedData.co2_extract_air,
                            resolvedData,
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

          ${this._renderExternalInputSection(resolvedData, applied, dirtyKeySet, invalidKeys, alertId)}

          ${renderLiveRegion({
            role: "alert",
            politeness: "assertive",
            content: this._renderActionErrorBox(dirtyKeys.length > 0, canSave),
          })}

          ${renderLiveRegion({
            role: "status",
            politeness: "polite",
            atomic: false,
            content: this._renderSaveBar(dirtyKeys.length, issues.length > 0, canSave),
          })}
        </div>
      </ha-card>
    `;
  }
}
