/**
 * Unit Settings Card (`custom:meltem-unit-settings-card`).
 *
 * Full local Meltem device settings on a calm, flat hairline Material 3 layout
 * (zero box-in-box nesting):
 * - 6 collapsed-by-default flat hairline disclosures directly on `<ha-card>`
 *   (unmounting collapsed bodies so hidden sliders are never eagerly mounted):
 *   1. Keypad & Intensive, 2. App Programs (Interval / Temperature / Night),
 *   3. Cross-ventilation Defaults, 4. Standby & Acoustics,
 *   5. Humidity / CO₂ Curves & 2-Sensor VOC, 6. External 230 V Input.
 * - `<mv-airflow-slider>` draft binding (`@airflow-preview` / `@airflow-commit`
 *   / `@airflow-cancel`) with fine `−`/`+` nudges for every airflow control.
 * - Unified Batched Save / Discard bar validating only dirty fields and
 *   submitting one ordered `meltem_ventilation/set_unit_settings` WS call.
 * - Admin Refresh (`sync_device_settings`) and sequential per-target Copy
 *   (`copy_device_settings`) with live progress and Cancel.
 * - Optional `sync_selected_unit` listener for `DEVICE_CONFIG_SELECT_UNIT_EVENT`
 *   with cancelable dirty-draft protection (`ev.preventDefault()`).
 */

import { html, nothing, type PropertyValues, type TemplateResult } from "lit";

import "../../components/airflow_slider.ts";
import "../../components/tooltip.ts";
import { CardWidthController } from "../../controllers/card_width.ts";
import { DeviceConfigUnitSyncController } from "../../controllers/device_config_unit_sync.ts";
import { EscapeController } from "../../controllers/escape.ts";
import { OutsidePointerController } from "../../controllers/outside_pointer.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N, type CommonUiI18nKey } from "../../generated/i18n/common.ts";
import {
  UNIT_SETTINGS_CARD_I18N,
  type UnitSettingsCardI18nKey,
} from "../../generated/i18n/unit_settings.ts";
import {
  formatDecimal,
  formatInteger,
  formatPercent,
  isGermanLang,
  ownGet,
  ownSet,
} from "../../shared/format.ts";
import { unrefTimer } from "../../shared/timer.ts";
import { WS_COMMANDS } from "../../shared/ws_commands.ts";
import { MV_SWITCH_STYLES } from "../../styles/card_patterns.ts";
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
  SettingFieldPayload,
  SwitchSettingFieldPayload,
  UnitSettingsPayload,
} from "../../types.ts";
import {
  type ConfigResetAction,
  cleanConfigString,
  cleanOptionalBoolean,
  MeltemWidgetCard,
} from "../base_card.ts";
import {
  type IconBadgeTone,
  renderActionErrorBox,
  renderAlertRow,
  renderCardChromeState,
  renderCardHeader,
  renderEmptyState,
  renderLiveRegion,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { cardMeta } from "../meta.ts";
import { PopoutPositionController } from "../popout_position.ts";
import {
  buildEntityWatchKey,
  callHaService,
  focusShadowElement,
  isTerminalWriteIssue,
  normalizeTargetRef,
  type TerminalWriteIssueKind,
  tCard,
} from "../shared.ts";
import { renderUnitSettingsCopyPanel } from "./unit-settings-copy.ts";
import {
  allSettingFields,
  allSwitchFields,
  availableCopyGroupOptions,
  buildOrderedSettingWrites,
  buildSettingsBatchPayload,
  computeDirtyKeys,
  type DeviceSettingGroupName,
  effectiveSettingValue,
  effectiveSwitchValue,
  findField,
  findSwitchField,
  hasAnyDeviceKey,
  INTERVAL_KEYS,
  isCurveModeActive,
  isDecimalSettingField,
  isSettingFieldWritable,
  isSwitchFieldWritable,
  NIGHT_PROGRAM_KEYS,
  normalizeSettingInput,
  parseLocalizedNumber,
  parseUnitSettingsSection,
  type SettingDraftValue,
  type SettingValidationIssue,
  stepSettingValue,
  TEMPERATURE_MAX_KEY,
  TEMPERATURE_MIN_KEY,
  TEMPERATURE_PROGRAM_KEYS,
  type UnitSettingsCardConfig,
  type UnitSettingsSectionId,
  VOC_NUMBER_KEYS,
  validateSettingDrafts,
  visibleSectionIds,
} from "./unit-settings-logic.ts";
import {
  renderDisabledExternalFootnote,
  renderUnitSettingsSection,
  renderUnitSettingsSectionBody,
  type UnitSettingsSectionsView,
} from "./unit-settings-sections.ts";
import { UNIT_SETTINGS_STYLES } from "./unit-settings-styles.ts";

const _APPLIED_EXPIRY_MS = 20_000;
const _CONFIRMED_DISPLAY_MS = 4_000;

let _cardInstanceCounter = 0;

interface AppliedSettingEntry {
  value: SettingDraftValue;
  preValue: SettingDraftValue | null;
  at: number;
}

const _FIELD_LABEL_MAP: Readonly<Record<string, UnitSettingsCardI18nKey>> = {
  humidity_starting_point: "field_starting_point",
  humidity_min_level: "field_min_level",
  humidity_max_level: "field_max_level",
  co2_starting_point: "field_starting_point",
  co2_min_level: "field_min_level",
  co2_max_level: "field_max_level",
  intensive_airflow: "field_intensive_airflow",
  intensive_duration: "field_intensive_duration",
  keypad_low_airflow: "field_keypad_low_airflow",
  keypad_medium_airflow: "field_keypad_medium_airflow",
  keypad_high_airflow: "field_keypad_high_airflow",
  keypad_enabled: "field_keypad_enabled",
  keypad_key4_supply_airflow: "field_keypad_key4_supply_airflow",
  keypad_key4_extract_airflow: "field_keypad_key4_extract_airflow",
  cross_air_supply_mode_supply_airflow: "field_cross_air_supply_mode_supply_airflow",
  cross_air_supply_mode_extract_airflow: "field_cross_air_supply_mode_extract_airflow",
  cross_air_extract_mode_supply_airflow: "field_cross_air_extract_mode_supply_airflow",
  cross_air_extract_mode_extract_airflow: "field_cross_air_extract_mode_extract_airflow",
  standby_pause_time: "field_standby_pause_time",
  standby_sample_time: "field_standby_sample_time",
  standby_sample_airflow: "field_standby_sample_airflow",
  standby_close_flaps: "field_standby_close_flaps",
  filter_buzzer_enabled: "field_filter_buzzer_enabled",
  mode_led_on_time: "field_mode_led_on_time",
  status_led_on_time: "field_status_led_on_time",
  interval_operating_airflow: "field_interval_operating_airflow",
  interval_pause_airflow: "field_interval_pause_airflow",
  interval_operating_time: "field_interval_operating_time",
  interval_pause_time: "field_interval_pause_time",
  temperature_program_airflow: "field_temperature_program_airflow",
  temperature_program_min_supply_temp: "field_temperature_program_min_supply_temp",
  temperature_program_max_supply_temp: "field_temperature_program_max_supply_temp",
  night_ventilation_duration: "field_night_ventilation_duration",
  night_ventilation_supply_airflow: "field_night_ventilation_supply_airflow",
  night_ventilation_extract_airflow: "field_night_ventilation_extract_airflow",
  two_sensor_voc_enabled: "field_two_sensor_voc_enabled",
  two_sensor_voc_threshold: "field_two_sensor_voc_threshold",
  two_sensor_voc_min_supply_airflow: "field_two_sensor_voc_min_supply_airflow",
  two_sensor_voc_delay: "field_two_sensor_voc_delay",
};

const _FIELD_COMMON_LABEL_MAP: Readonly<Record<string, CommonUiI18nKey>> = {
  external_input_level: "field_external_input_level",
  external_input_on_delay: "field_external_input_on_delay",
  external_input_run_on: "field_external_input_run_on",
};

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
    MV_SWITCH_STYLES,
    UNIT_SETTINGS_STYLES,
  ];

  static override properties = {
    _drafts: { state: true },
    _editingRaw: { state: true },
    _invalidRawKeys: { state: true },
    _appliedState: { state: true },
    _visibleConfirmedKeys: { state: true },
    _expandedSections: { state: true },
    _saving: { state: true },
    _refreshing: { state: true },
    _startingProgram: { state: true },
    _copyOpen: { state: true },
    _copyTargets: { state: true },
    _copyGroupIds: { state: true },
    _copying: { state: true },
    _copyDone: { state: true },
    _copyTotal: { state: true },
    _actionError: { state: true },
    _cardWidth: { state: true },
  };

  private readonly _uid = `us${++_cardInstanceCounter}`;
  private readonly _escape: EscapeController;
  private readonly _outsidePointer: OutsidePointerController;
  private readonly _popoutPosition: PopoutPositionController;
  private readonly _unitSync: DeviceConfigUnitSyncController;
  private _sectionsUserToggled = false;
  private _lastDefaultExpandCurves: boolean | undefined;
  private _lastUnitKey: string | null = null;
  private _appliedExpiryTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly _confirmedSignatures = new Map<string, string>();
  private readonly _confirmedEpoch = new Map<string, number>();
  private readonly _confirmedTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private _saveGen = 0;
  private _refreshGen = 0;
  private _copyGen = 0;
  private _copyCancelled = false;
  private readonly _editingPreDraft = new Map<string, SettingDraftValue | undefined>();
  private readonly _sliderPreDrag = new Map<string, SettingDraftValue | undefined>();

  declare private _drafts: Record<string, SettingDraftValue>;
  declare private _editingRaw: Record<string, string>;
  declare private _invalidRawKeys: ReadonlySet<string>;
  declare private _appliedState: Record<string, AppliedSettingEntry>;
  declare private _visibleConfirmedKeys: ReadonlySet<string>;
  declare private _expandedSections: ReadonlySet<UnitSettingsSectionId>;
  declare private _saving: boolean;
  declare private _refreshing: boolean;
  declare private _startingProgram: string | null;
  declare private _copyOpen: boolean;
  declare private _copyTargets: ReadonlySet<string>;
  declare private _copyGroupIds: ReadonlySet<string>;
  declare private _copying: boolean;
  declare private _copyDone: number;
  declare private _copyTotal: number;
  declare private _actionError: string | null;
  declare private _cardWidth: number;

  constructor() {
    super({
      subscribeType: WS_COMMANDS.subscribeUnitSettings,
      fallbackType: WS_COMMANDS.unitSettings,
      initialConfig: {},
    });
    this._drafts = {};
    this._editingRaw = {};
    this._invalidRawKeys = new Set();
    this._appliedState = {};
    this._visibleConfirmedKeys = new Set();
    this._expandedSections = new Set();
    this._saving = false;
    this._refreshing = false;
    this._startingProgram = null;
    this._copyOpen = false;
    this._copyTargets = new Set();
    this._copyGroupIds = new Set();
    this._copying = false;
    this._copyDone = 0;
    this._copyTotal = 0;
    this._actionError = null;
    this._cardWidth = 0;
    new CardWidthController(this, (width) => {
      const snapped = Math.max(0, Math.floor(width / 16) * 16);
      if (snapped !== this._cardWidth) {
        this._cardWidth = snapped;
      }
    });
    this._escape = new EscapeController(this);
    this._outsidePointer = new OutsidePointerController(this);
    this._popoutPosition = new PopoutPositionController(this);
    this._unitSync = new DeviceConfigUnitSyncController(this, {
      isEnabled: () => this._config.sync_selected_unit === true,
      getConfigEntryId: () => this._config.entry_id,
      getConfigUnitKey: () => this._config.unit,
      getDataEntryId: () => this._widget.data?.entry_id,
      getDataUnitKey: () => this._widget.data?.unit_key,
      getDataUnitName: () => this._widget.data?.name,
      isBlocked: () => this._hasUnsavedDrafts() || this._copying || this._saving,
      onUnitChanged: () => {
        this._cancelTransientState(true);
        this._widget.resetForConfig(true);
      },
    });
  }

  private _hasIncompleteRawEdit(): boolean {
    for (const raw of Object.values(this._editingRaw)) {
      const trimmed = raw.trim();
      if (trimmed === "." || trimmed === ",") return true;
    }
    return false;
  }

  private _hasUnsavedDrafts(): boolean {
    if (this._invalidRawKeys.size > 0 || this._hasIncompleteRawEdit()) return true;
    const data = this._widget.data;
    return data?.found
      ? computeDirtyKeys(data, this._drafts, this._appliedValues()).length > 0
      : false;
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
    if (!payload.can_manage) {
      // Abort any in-flight sequential copy or stale admin error banner on live
      // permission revocation so no further admin WS mutations are dispatched.
      this._copyGen += 1;
      this._copyCancelled = true;
      this._copying = false;
      this._copyDone = 0;
      this._copyTotal = 0;
      this._drafts = {};
      this._editingRaw = {};
      this._invalidRawKeys = new Set();
      this._editingPreDraft.clear();
      this._sliderPreDrag.clear();
      this._copyOpen = false;
      this._actionError = null;
    }
    this._pruneAppliedFromPayload(payload);
    this._syncConfirmedVisibility(payload);

    // Auto-close copy panel when no copy targets remain (unless a copy run is in progress).
    if (payload.copy_targets.length === 0 && !this._copying && this._copyOpen) {
      this._copyOpen = false;
    }

    // Prune copy target selections that disappeared from copy_targets.
    if (this._copyTargets.size > 0) {
      const validTargets = new Set(
        payload.copy_targets.filter((t) => t.available).map((t) => t.key),
      );
      const filtered = new Set([...this._copyTargets].filter((k) => validTargets.has(k)));
      if (filtered.size !== this._copyTargets.size) {
        this._copyTargets = filtered;
      }
    }
  }

  private _isEffectiveAvailable(
    data: Pick<UnitSettingsPayload, "available" | "gateway_connected">,
  ): boolean {
    return data.available && data.gateway_connected !== false;
  }

  private _pruneAppliedFromPayload(payload: UnitSettingsPayload): void {
    const appliedEntries = Object.entries(this._appliedState);
    if (appliedEntries.length === 0) return;

    const now = Date.now();
    const toDelete: string[] = [];
    for (const [key, entry] of appliedEntries) {
      const numField = findField(payload, key);
      const swField = numField ? undefined : findSwitchField(payload, key);
      const field = numField ?? swField;
      if (
        !this._isEffectiveAvailable(payload) ||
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

  private _appliedValues(): Record<string, SettingDraftValue> {
    const out: Record<string, SettingDraftValue> = {};
    for (const [key, entry] of Object.entries(this._appliedState)) {
      ownSet(out, key, entry.value);
    }
    return out;
  }

  private _setApplied(
    key: string,
    value: SettingDraftValue,
    preValue: SettingDraftValue | null,
    at: number,
  ): void {
    const next = { ...this._appliedState };
    ownSet(next, key, { value, preValue, at });
    this._appliedState = next;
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

  private _clearConfirmedTimers(): void {
    for (const timer of this._confirmedTimers.values()) {
      clearTimeout(timer);
    }
    this._confirmedTimers.clear();
  }

  private _syncConfirmedVisibility(payload: UnitSettingsPayload): void {
    const activeConfirmed = new Map<string, string>();
    for (const field of allSettingFields(payload)) {
      if (field.write_status === "confirmed") {
        const epoch = this._confirmedEpoch.get(field.key) ?? 0;
        activeConfirmed.set(
          field.key,
          `${epoch}|${String(field.value)}|${field.write_status_detail ?? ""}`,
        );
      }
    }
    for (const field of allSwitchFields(payload)) {
      if (field.write_status === "confirmed") {
        const epoch = this._confirmedEpoch.get(field.key) ?? 0;
        activeConfirmed.set(
          field.key,
          `${epoch}|${String(field.value)}|${field.write_status_detail ?? ""}`,
        );
      }
    }

    let nextVisible: Set<string> | null = null;
    const ensureNext = (): Set<string> => {
      if (!nextVisible) nextVisible = new Set(this._visibleConfirmedKeys);
      return nextVisible;
    };

    for (const key of [...this._confirmedSignatures.keys()]) {
      if (!activeConfirmed.has(key)) {
        this._confirmedSignatures.delete(key);
        const timer = this._confirmedTimers.get(key);
        if (timer !== undefined) {
          clearTimeout(timer);
          this._confirmedTimers.delete(key);
        }
        if (this._visibleConfirmedKeys.has(key)) {
          ensureNext().delete(key);
        }
      }
    }

    for (const [key, sig] of activeConfirmed) {
      if (this._confirmedSignatures.get(key) === sig) continue;
      this._confirmedSignatures.set(key, sig);
      ensureNext().add(key);
      const prevTimer = this._confirmedTimers.get(key);
      if (prevTimer !== undefined) {
        clearTimeout(prevTimer);
      }
      const timer = setTimeout(() => {
        this._confirmedTimers.delete(key);
        const updated = new Set(this._visibleConfirmedKeys);
        updated.delete(key);
        this._visibleConfirmedKeys = updated;
      }, _CONFIRMED_DISPLAY_MS);
      unrefTimer(timer);
      this._confirmedTimers.set(key, timer);
    }

    if (nextVisible) {
      this._visibleConfirmedKeys = nextVisible;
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

  private _defaultExpandedSections(expandCurves: boolean): ReadonlySet<UnitSettingsSectionId> {
    return expandCurves ? new Set<UnitSettingsSectionId>(["sensors"]) : new Set();
  }

  private _cancelTransientState(clearDrafts: boolean): void {
    this._saveGen += 1;
    this._refreshGen += 1;
    this._copyGen += 1;
    this._copyCancelled = true;
    this._saving = false;
    this._refreshing = false;
    this._startingProgram = null;
    this._copying = false;
    this._copyDone = 0;
    this._copyTotal = 0;
    this._editingRaw = {};
    this._invalidRawKeys = new Set();
    this._editingPreDraft.clear();
    this._sliderPreDrag.clear();
    this._clearAppliedExpiryTimer();
    this._clearConfirmedTimers();
    this._visibleConfirmedKeys = new Set();
    if (clearDrafts) {
      this._confirmedSignatures.clear();
      this._confirmedEpoch.clear();
      this._drafts = {};
      this._appliedState = {};
      this._actionError = null;
      this._copyOpen = false;
      this._copyTargets = new Set();
      this._copyGroupIds = new Set();
      this._sectionsUserToggled = false;
      this._expandedSections = this._defaultExpandedSections(
        Boolean(this._config.default_expand_curves),
      );
      this._lastUnitKey = null;
    }
  }

  private _syncCopyEscape(): void {
    const canEsc = this._copyOpen && !this._copying;
    if (!canEsc) {
      this._escape.stop();
      return;
    }
    this._escape.sync(true, (ev) => {
      ev.preventDefault();
      this._closeCopyPanel(true);
    });
  }

  private _closeCopyPanel(restoreFocus: boolean): void {
    if (!this._copyOpen) return;
    this._copyOpen = false;
    this._syncCopyEscape();
    if (restoreFocus) {
      const btn = this.shadowRoot?.querySelector<HTMLButtonElement>('button[data-action="copy"]');
      btn?.focus();
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this._outsidePointer.sync(
      this._copyOpen && !this._copying,
      () => this._closeCopyPanel(false),
      (path) => {
        const anchor = this.shadowRoot?.querySelector('.us-copy-anchor[data-menu="copy"]');
        return Boolean(anchor && path.includes(anchor));
      },
    );
    this._popoutPosition.sync(this._copyOpen && this._config.hide_toolbar_actions !== true, () => [
      {
        panel: this.shadowRoot?.querySelector<HTMLElement>(".us-copy-panel"),
        preferredPlacement: "below",
      },
    ]);
    this._syncCopyEscape();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this._pruneExpiredApplied();
  }

  override disconnectedCallback(): void {
    this._copyOpen = false;
    this._outsidePointer.stop();
    this._popoutPosition.stop();
    this._escape.stop();
    super.disconnectedCallback();
    this._cancelTransientState(false);
  }

  protected override _normalizeConfig(raw: Record<string, unknown>): UnitSettingsCardConfig {
    return {
      type: cleanConfigString(raw.type),
      unit: normalizeTargetRef(raw.unit),
      entity: normalizeTargetRef(raw.entity),
      entry_id: cleanConfigString(raw.entry_id),
      show_header: cleanOptionalBoolean(raw.show_header),
      show_unit_badge: cleanOptionalBoolean(raw.show_unit_badge),
      show_profile_badge: cleanOptionalBoolean(raw.show_profile_badge),
      default_expand_curves: cleanOptionalBoolean(raw.default_expand_curves),
      sync_selected_unit: cleanOptionalBoolean(raw.sync_selected_unit),
      hide_toolbar_actions: cleanOptionalBoolean(raw.hide_toolbar_actions),
      active_section: parseUnitSettingsSection(raw.active_section),
      language: cleanConfigString(raw.language),
    };
  }

  protected override _configResetAction(
    prevConfig: UnitSettingsCardConfig,
    nextConfig: UnitSettingsCardConfig,
    hadConfig: boolean,
  ): ConfigResetAction {
    if (
      prevConfig.unit !== nextConfig.unit ||
      prevConfig.entity !== nextConfig.entity ||
      prevConfig.entry_id !== nextConfig.entry_id
    ) {
      return "clear";
    }
    return super._configResetAction(prevConfig, nextConfig, hadConfig);
  }

  protected override _onConfigChanged(
    prevConfig: UnitSettingsCardConfig,
    nextConfig: UnitSettingsCardConfig,
  ): void {
    const targetChanged =
      prevConfig.unit !== nextConfig.unit ||
      prevConfig.entity !== nextConfig.entity ||
      prevConfig.entry_id !== nextConfig.entry_id;
    const nextDefault = Boolean(nextConfig.default_expand_curves);
    if (targetChanged) {
      this._unitSync.clear();
      this._cancelTransientState(true);
      this._lastDefaultExpandCurves = nextDefault;
    } else if (!this._sectionsUserToggled || nextDefault !== this._lastDefaultExpandCurves) {
      this._expandedSections = this._defaultExpandedSections(nextDefault);
      this._lastDefaultExpandCurves = nextDefault;
    }
    this._unitSync.sync({ notifyIfEntryChanged: prevConfig.entry_id !== nextConfig.entry_id });
  }

  protected override _wsParams(): Record<string, unknown> {
    const params = super._wsParams();
    const entryId = this._unitSync.entryId ?? this._config.entry_id;
    if (entryId) params.entry_id = entryId;
    if (this._config.sync_selected_unit === true && this._unitSync.unitKey) {
      params.unit = this._unitSync.unitKey;
      return params;
    }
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
    const sections = visibleSectionIds(data);
    const expandedCount = sections.filter((id) => this._expandedSections.has(id)).length;
    return Math.max(
      4,
      2 + Math.ceil(sections.length * 0.5) + expandedCount * 2 + (this._copyOpen ? 2 : 0),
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
    const commonKey = ownGet(_FIELD_COMMON_LABEL_MAP, key);
    if (commonKey) return this._common(commonKey);
    const cardKey = ownGet(_FIELD_LABEL_MAP, key);
    return cardKey ? this._t(cardKey) : key;
  }

  private _scopedFieldLabel(key: string): string {
    const label = this._fieldLabel(key);
    if (key.startsWith("humidity_")) return `${this._t("humidity_curve_title")}: ${label}`;
    if (key.startsWith("co2_")) return `${this._t("co2_curve_title")}: ${label}`;
    if (key.startsWith("external_input_")) return `${this._t("external_input_title")}: ${label}`;
    if (key.startsWith("cross_air_supply_mode_")) {
      return `${this._t("subgroup_cross_air_supply")}: ${label}`;
    }
    if (key.startsWith("cross_air_extract_mode_")) {
      return `${this._t("subgroup_cross_air_extract")}: ${label}`;
    }
    if (key.startsWith("night_ventilation_")) {
      return `${this._t("subgroup_night")}: ${label}`;
    }
    return label;
  }

  protected override _watchKey(): string {
    const data = this._widget.data;
    if (!data?.found) return "";
    const ids: Array<string | null | undefined> = [
      ...allSettingFields(data).map((f) => f.entity_id),
      ...allSwitchFields(data).map((f) => f.entity_id),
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
      ownSet(nextDrafts, key, prev);
    }
    this._drafts = nextDrafts;
  }

  private _setDraftValue(
    key: string,
    liveValue: SettingDraftValue | null,
    nextValue: SettingDraftValue,
  ): void {
    this._actionError = null;
    const nextDrafts = { ...this._drafts };
    const appliedEntry = ownGet(this._appliedState, key);
    const baseline = appliedEntry ? appliedEntry.value : liveValue;
    if (nextValue === baseline) {
      delete nextDrafts[key];
    } else {
      ownSet(nextDrafts, key, nextValue);
    }
    this._drafts = nextDrafts;
  }

  private _onStep(field: SettingFieldPayload, direction: -1 | 1): void {
    this._clearEditingKey(field.key);
    const current = effectiveSettingValue(field, this._drafts, this._appliedValues());
    const next = stepSettingValue(field, current, direction);
    this._setDraftValue(field.key, field.value, next);
  }

  private _onQuickChip(field: SettingFieldPayload, value: number): void {
    this._clearEditingKey(field.key);
    this._setDraftValue(field.key, field.value, normalizeSettingInput(field, value));
  }

  private _onSliderPreview(field: SettingFieldPayload, ev: CustomEvent<{ value: number }>): void {
    if (!this._sliderPreDrag.has(field.key)) {
      this._sliderPreDrag.set(
        field.key,
        Object.hasOwn(this._drafts, field.key) ? ownGet(this._drafts, field.key) : undefined,
      );
    }
    const next = normalizeSettingInput(field, ev.detail.value);
    this._setDraftValue(field.key, field.value, next);
  }

  private _onSliderCommit(field: SettingFieldPayload, ev: CustomEvent<{ value: number }>): void {
    this._sliderPreDrag.delete(field.key);
    const next = normalizeSettingInput(field, ev.detail.value);
    this._setDraftValue(field.key, field.value, next);
  }

  private _onSliderCancel(field: SettingFieldPayload): void {
    if (!this._sliderPreDrag.has(field.key)) return;
    const prev = this._sliderPreDrag.get(field.key);
    this._sliderPreDrag.delete(field.key);
    const nextDrafts = { ...this._drafts };
    if (prev === undefined) {
      delete nextDrafts[field.key];
    } else {
      ownSet(nextDrafts, field.key, prev);
    }
    this._drafts = nextDrafts;
  }

  private _onSwitchToggle(field: SwitchSettingFieldPayload): void {
    const current = effectiveSwitchValue(field, this._drafts, this._appliedValues());
    const nextValue = !(current ?? false);
    this._setDraftValue(field.key, field.value, nextValue);
    if (field.key === "two_sensor_voc_enabled" && !nextValue) {
      const nextDrafts = { ...this._drafts };
      let draftsChanged = false;
      for (const vocKey of VOC_NUMBER_KEYS) {
        this._clearEditingKey(vocKey);
        this._sliderPreDrag.delete(vocKey);
        if (Object.hasOwn(nextDrafts, vocKey)) {
          delete nextDrafts[vocKey];
          draftsChanged = true;
        }
      }
      if (draftsChanged) {
        this._drafts = nextDrafts;
      }
    }
  }

  private _formatInputValue(field: SettingFieldPayload, value: number | null): string {
    if (value === null) return "";
    if (isDecimalSettingField(field)) {
      return formatDecimal(value, 1, this._lang());
    }
    return String(value);
  }

  private _onNumberTyping(field: SettingFieldPayload, ev: Event): void {
    if (this._saving || !(ev.currentTarget instanceof HTMLInputElement)) return;
    const inputEl = ev.currentTarget;
    if (!Object.hasOwn(this._editingRaw, field.key)) {
      this._editingPreDraft.set(
        field.key,
        Object.hasOwn(this._drafts, field.key) ? ownGet(this._drafts, field.key) : undefined,
      );
    }
    const raw = inputEl.value;
    const nextRaw = { ...this._editingRaw };
    ownSet(nextRaw, field.key, raw);
    this._editingRaw = nextRaw;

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
    if (isDecimalSettingField(field) && (trimmed === "." || trimmed === ",")) {
      this._setInvalidRawKey(field.key, false);
      this._restorePreEditDraft(field.key);
      return;
    }
    const parsed = parseLocalizedNumber(trimmed);
    if (parsed === null) {
      this._setInvalidRawKey(field.key, true);
      return;
    }
    this._setInvalidRawKey(field.key, false);
    const nextVal =
      parsed < field.min_value || parsed > field.max_value
        ? parsed
        : normalizeSettingInput(field, parsed);
    this._setDraftValue(field.key, field.value, nextVal);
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
      ev.currentTarget.value = this._formatInputValue(field, current);
    }
  }

  private _onNumberBlur(field: SettingFieldPayload, ev: Event): void {
    if (!Object.hasOwn(this._editingRaw, field.key)) return;
    this._commitNumberInput(field, ev.currentTarget as HTMLInputElement);
  }

  private _onNumberInput(field: SettingFieldPayload, ev: Event): void {
    this._commitNumberInput(field, ev.currentTarget as HTMLInputElement);
  }

  private _commitNumberInput(field: SettingFieldPayload, inputEl: HTMLInputElement): void {
    const raw = inputEl.value;
    const isBadInput = Boolean(inputEl.validity?.badInput);
    const parsed = isBadInput ? null : parseLocalizedNumber(raw);
    if (parsed === null) {
      this._restorePreEditDraft(field.key);
      this._clearEditingKey(field.key);
      const current = effectiveSettingValue(field, this._drafts, this._appliedValues());
      inputEl.value = this._formatInputValue(field, current);
      return;
    }
    this._clearEditingKey(field.key);
    const normalized = normalizeSettingInput(field, parsed);
    this._setDraftValue(field.key, field.value, normalized);
    const formatted = this._formatInputValue(field, normalized);
    if (inputEl.value !== formatted) {
      inputEl.value = formatted;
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
      if (!field?.enabled) continue;
      const parsed = parseLocalizedNumber(raw);
      if (parsed !== null) {
        this._setDraftValue(field.key, field.value, normalizeSettingInput(field, parsed));
      }
    }
  }

  private _discardChanges(): void {
    this._drafts = {};
    this._editingRaw = {};
    this._invalidRawKeys = new Set();
    this._editingPreDraft.clear();
    this._sliderPreDrag.clear();
    this._actionError = null;
    focusShadowElement(this, ['.us-disclosure-btn[aria-expanded="true"]', ".us-disclosure-btn"]);
  }

  private _dismissActionError(): void {
    this._actionError = null;
    focusShadowElement(this, [
      ".mv-confirm-bar .mv-btn-primary",
      ".mv-confirm-bar .mv-btn-secondary",
      ".us-disclosure-btn",
    ]);
  }

  private _toggleSection(sectionId: UnitSettingsSectionId): void {
    this._sectionsUserToggled = true;
    const next = new Set(this._expandedSections);
    if (next.has(sectionId)) next.delete(sectionId);
    else next.add(sectionId);
    this._expandedSections = next;
  }

  private _toggleAllSections(sections: readonly UnitSettingsSectionId[]): void {
    this._sectionsUserToggled = true;
    const allOpen = sections.length > 0 && sections.every((id) => this._expandedSections.has(id));
    this._expandedSections = allOpen ? new Set() : new Set(sections);
  }

  private _displayUnit(unit: string, lang: string): string {
    return unit === "min" && isGermanLang(lang) ? "Min." : unit;
  }

  private _formatValueWithUnit(value: number, unit: string): string {
    const lang = this._lang();
    if (unit === "%") return formatPercent(value, 0, lang);
    const displayUnit = this._displayUnit(unit, lang);
    return `${formatInteger(value, lang)}\u00a0${displayUnit}`;
  }

  private _worstSectionWriteIssue(
    data: UnitSettingsPayload,
    keys: readonly string[],
  ): TerminalWriteIssueKind | null {
    let worst: TerminalWriteIssueKind | null = null;
    for (const key of keys) {
      const status = (findField(data, key) ?? findSwitchField(data, key))?.write_status ?? null;
      if (!isTerminalWriteIssue(status)) continue;
      if (status === "failed") return "failed";
      worst ??= status;
    }
    return worst;
  }

  private _sectionSummary(
    sectionId: UnitSettingsSectionId,
    data: UnitSettingsPayload,
    applied: Readonly<Record<string, SettingDraftValue>>,
  ): string {
    const lang = this._lang();
    const numVal = (key: string): number | null => {
      const f = findField(data, key);
      return f ? effectiveSettingValue(f, this._drafts, applied) : null;
    };
    const fmtInt = (v: number | null): string => (v === null ? "—" : formatInteger(v, lang));

    switch (sectionId) {
      case "keypad": {
        const base = this._t("summary_keypad", {
          low: fmtInt(numVal("keypad_low_airflow")),
          med: fmtInt(numVal("keypad_medium_airflow")),
          high: fmtInt(numVal("keypad_high_airflow")),
          intensive: fmtInt(numVal("intensive_airflow")),
          duration: fmtInt(numVal("intensive_duration")),
        });
        const keypadSw = findSwitchField(data, "keypad_enabled");
        if (keypadSw && effectiveSwitchValue(keypadSw, this._drafts, applied) === false) {
          return `${base} · ${this._t("summary_keypad_locked")}`;
        }
        return base;
      }
      case "programs": {
        let count = 0;
        if (hasAnyDeviceKey(data, INTERVAL_KEYS)) count += 1;
        if (hasAnyDeviceKey(data, TEMPERATURE_PROGRAM_KEYS)) count += 1;
        if (hasAnyDeviceKey(data, NIGHT_PROGRAM_KEYS)) count += 1;
        return this._t("summary_programs", { count });
      }
      case "cross_air":
        return this._t("summary_cross_air", {
          s_sup: fmtInt(numVal("cross_air_supply_mode_supply_airflow")),
          s_ext: fmtInt(numVal("cross_air_supply_mode_extract_airflow")),
          e_sup: fmtInt(numVal("cross_air_extract_mode_supply_airflow")),
          e_ext: fmtInt(numVal("cross_air_extract_mode_extract_airflow")),
        });
      case "standby":
        return this._t("summary_standby", {
          pause: fmtInt(numVal("standby_pause_time")),
          sample: fmtInt(numVal("standby_sample_time")),
        });
      case "sensors": {
        const parts: string[] = [];
        if (data.supports_humidity_control) {
          const hs = numVal("humidity_starting_point");
          if (hs !== null) parts.push(`${this._common("humidity")} ${formatPercent(hs, 0, lang)}`);
        }
        if (data.supports_co2_control) {
          const cs = numVal("co2_starting_point");
          if (cs !== null) parts.push(`${this._common("co2")} ${formatInteger(cs, lang)}\u00a0ppm`);
        }
        const vocSw = findSwitchField(data, "two_sensor_voc_enabled");
        if (vocSw) {
          const vocOn = effectiveSwitchValue(vocSw, this._drafts, applied);
          parts.push(
            `${this._common("voc")} ${vocOn ? this._common("active") : this._common("mode_off")}`,
          );
        }
        return parts.join(" · ");
      }
      case "external_input": {
        const lvl = numVal("external_input_level");
        return lvl !== null ? formatPercent(lvl, 0, lang) : this._t("external_input_badge_enabled");
      }
    }
  }

  private async _saveChanges(): Promise<void> {
    const hass = this._widget.hass;
    const data = this._widget.data;
    if (
      !hass ||
      !data?.found ||
      !this._isEffectiveAvailable(data) ||
      !data.unit_key ||
      !data.can_manage ||
      this._saving ||
      this._invalidRawKeys.size > 0 ||
      this._hasIncompleteRawEdit()
    ) {
      return;
    }

    this._flushPendingEditingRaw(data);

    const applied = this._appliedValues();
    const writes = buildOrderedSettingWrites(data, this._drafts, applied);
    if (writes.length === 0) return;

    const saveGen = ++this._saveGen;
    const preDataRef = data;
    const preValues: Record<string, SettingDraftValue | null> = {};
    for (const f of allSettingFields(data)) ownSet(preValues, f.key, f.value);
    for (const s of allSwitchFields(data)) ownSet(preValues, s.key, s.value);

    const settingsPayload = buildSettingsBatchPayload(writes);
    const msg: { type: string; [key: string]: unknown } = {
      type: WS_COMMANDS.setUnitSettings,
      unit: data.unit_key,
      settings: settingsPayload,
      language: this._lang(),
    };
    if (data.entry_id) msg.entry_id = data.entry_id;

    this._saving = true;
    this._actionError = null;
    for (const write of writes) {
      this._confirmedEpoch.set(write.key, (this._confirmedEpoch.get(write.key) ?? 0) + 1);
      this._confirmedSignatures.delete(write.key);
    }

    try {
      await hass.callWS(msg);
      if (saveGen !== this._saveGen || !this.isConnected) return;

      const remaining = { ...this._drafts };
      for (const write of writes) {
        delete remaining[write.key];
      }
      this._drafts = remaining;

      const postData = this._widget.data;
      const now = Date.now();
      for (const write of writes) {
        const liveField = postData?.found
          ? (findField(postData, write.key) ?? findSwitchField(postData, write.key))
          : undefined;
        const preVal = ownGet(preValues, write.key) ?? null;
        const settled =
          postData !== preDataRef &&
          (!postData?.found ||
            !this._isEffectiveAvailable(postData) ||
            !liveField?.enabled ||
            isTerminalWriteIssue(liveField.write_status) ||
            liveField.value === write.value ||
            liveField.value !== preVal);
        if (settled) {
          this._deleteAppliedKeys([write.key]);
        } else {
          this._setApplied(write.key, write.value, preVal, now);
        }
      }
      this._syncAppliedExpiryTimer();

      if (!this._widget.isSubscribed) {
        await this._widget.refresh();
        if (saveGen !== this._saveGen || !this.isConnected) return;
      }

      const latestData = this._widget.data;
      const hasReadbackIssue =
        latestData?.found && latestData !== preDataRef
          ? writes.some((w) => {
              const lf = findField(latestData, w.key) ?? findSwitchField(latestData, w.key);
              return isTerminalWriteIssue(lf?.write_status);
            })
          : false;
      const count = writes.length;
      const toastKey: UnitSettingsCardI18nKey = hasReadbackIssue
        ? count === 1
          ? "toast_saved_with_issues_one"
          : "toast_saved_with_issues"
        : count === 1
          ? "toast_saved_one"
          : "toast_saved";
      showToast(this._t(toastKey, { count }), {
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

  /** Trigger a manual settings refresh from an enclosing Settings workspace menu. */
  public triggerRefresh(): void {
    const data = this._widget.data;
    if (
      !data?.found ||
      !data.can_manage ||
      !this._isEffectiveAvailable(data) ||
      this._refreshing ||
      this._saving
    ) {
      return;
    }
    void this._refreshSettings();
  }

  /** Toggle the copy-to-other-units drawer from an enclosing Settings workspace menu. */
  public toggleCopyPanel(): void {
    const data = this._widget.data;
    if (
      !data?.found ||
      !data.can_manage ||
      data.copy_targets.length === 0 ||
      !this._isEffectiveAvailable(data) ||
      this._copying
    ) {
      return;
    }
    this._toggleCopyPanel(data);
  }

  private async _refreshSettings(): Promise<void> {
    const hass = this._widget.hass;
    const data = this._widget.data;
    if (
      !hass ||
      !data?.found ||
      !this._isEffectiveAvailable(data) ||
      !data.unit_key ||
      !data.can_manage ||
      this._refreshing
    ) {
      return;
    }
    const gen = ++this._refreshGen;
    this._refreshing = true;
    this._actionError = null;
    const msg: { type: string; [key: string]: unknown } = {
      type: WS_COMMANDS.syncDeviceSettings,
      unit: data.unit_key,
      include_schedule: false,
      language: this._lang(),
    };
    if (data.entry_id) msg.entry_id = data.entry_id;

    try {
      await hass.callWS(msg);
      if (gen !== this._refreshGen || !this.isConnected) return;
      if (!this._widget.isSubscribed) {
        await this._widget.refresh();
        if (gen !== this._refreshGen || !this.isConnected) return;
      }
      showToast(this._t("refresh_toast"), { host: this, kind: "success" });
    } catch (err) {
      if (gen !== this._refreshGen || !this.isConnected) return;
      this._actionError = extractHaErrorMessage(err, undefined, this._lang());
    } finally {
      if (gen === this._refreshGen) {
        this._refreshing = false;
      }
    }
  }

  private async _startProgram(program: string): Promise<void> {
    const hass = this._widget.hass;
    const data = this._widget.data;
    const entityId = cleanConfigString(ownGet(data?.entities, "operation_mode"));
    if (!hass || !data || !this._isEffectiveAvailable(data) || !entityId || this._startingProgram) {
      return;
    }
    this._startingProgram = program;
    this._actionError = null;
    try {
      await callHaService(hass, "select", "select_option", {
        entity_id: entityId,
        option: program,
      });
      if (!this.isConnected) return;
      if (!this._widget.isSubscribed) {
        await this._widget.refresh();
      }
    } catch (err) {
      if (!this.isConnected) return;
      this._actionError = extractHaErrorMessage(err, undefined, this._lang());
    } finally {
      this._startingProgram = null;
    }
  }

  private _toggleCopyPanel(data: UnitSettingsPayload): void {
    const nextOpen = !this._copyOpen;
    if (nextOpen && !this._isEffectiveAvailable(data)) return;
    this._copyOpen = nextOpen;
    if (nextOpen) {
      if (this._copyGroupIds.size === 0) {
        this._copyGroupIds = new Set(availableCopyGroupOptions(data).map((opt) => opt.id));
      }
      focusShadowElement(this, [
        ".us-copy-panel button[data-copy-target]:not(:disabled)",
        ".us-copy-panel button:not(:disabled)",
        ".us-copy-close",
      ]);
    }
  }

  private _toggleCopyTarget(key: string): void {
    const next = new Set(this._copyTargets);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    this._copyTargets = next;
  }

  private _toggleSelectAllCopyTargets(data: UnitSettingsPayload): void {
    const availableKeys = data.copy_targets.filter((t) => t.available).map((t) => t.key);
    const allSelected =
      availableKeys.length > 0 && availableKeys.every((k) => this._copyTargets.has(k));
    this._copyTargets = allSelected ? new Set() : new Set(availableKeys);
  }

  private _toggleCopyGroup(groupId: string): void {
    const next = new Set(this._copyGroupIds);
    if (next.has(groupId)) next.delete(groupId);
    else next.add(groupId);
    this._copyGroupIds = next;
  }

  private _cancelCopy(): void {
    this._copyCancelled = true;
  }

  private async _runSequentialCopy(): Promise<void> {
    const hass = this._widget.hass;
    const data = this._widget.data;
    if (
      !hass ||
      !data?.found ||
      !this._isEffectiveAvailable(data) ||
      !data.unit_key ||
      !data.can_manage ||
      this._copying
    ) {
      return;
    }

    const targets = data.copy_targets
      .filter((t) => t.available && this._copyTargets.has(t.key))
      .map((t) => t.key);
    if (targets.length === 0) return;

    const groupOpts = availableCopyGroupOptions(data);
    const selectedBackendGroups: DeviceSettingGroupName[] = [];
    for (const opt of groupOpts) {
      if (this._copyGroupIds.has(opt.id)) {
        selectedBackendGroups.push(...opt.backendGroups);
      }
    }

    const gen = ++this._copyGen;
    this._copyCancelled = false;
    this._copying = true;
    this._copyDone = 0;
    this._copyTotal = targets.length;
    this._actionError = null;

    let completed = 0;
    try {
      for (const targetKey of targets) {
        if (
          !this._widget.data?.can_manage ||
          gen !== this._copyGen ||
          this._copyCancelled ||
          !this.isConnected
        ) {
          break;
        }
        this._copyDone = completed + 1;
        const activeHass = this._widget.hass;
        if (!activeHass) break;
        const msg: { type: string; [key: string]: unknown } = {
          type: WS_COMMANDS.copyDeviceSettings,
          source_unit: data.unit_key,
          target_units: [targetKey],
          language: this._lang(),
        };
        if (selectedBackendGroups.length > 0) {
          msg.groups = selectedBackendGroups;
        }
        if (data.entry_id) msg.entry_id = data.entry_id;
        await activeHass.callWS(msg);
        if (gen !== this._copyGen || !this.isConnected) return;
        completed += 1;
      }

      if (gen !== this._copyGen || !this.isConnected) return;
      if (this._copyCancelled && completed < targets.length) {
        showToast(this._t("copy_toast_cancelled", { done: completed, total: targets.length }), {
          host: this,
          kind: "warning",
        });
      } else {
        this._copyOpen = false;
        showToast(
          this._t(completed === 1 ? "copy_toast_done_one" : "copy_toast_done", {
            count: completed,
          }),
          { host: this, kind: "success" },
        );
      }
    } catch (err) {
      if (gen !== this._copyGen || !this.isConnected) return;
      this._actionError = extractHaErrorMessage(err, undefined, this._lang());
    } finally {
      if (gen === this._copyGen) {
        this._copying = false;
        this._copyDone = 0;
        this._copyTotal = 0;
      }
    }
  }

  private _formatIssue(issue: SettingValidationIssue): string {
    const lang = this._lang();
    if (issue.kind === "min_exceeds_max") {
      if (issue.curve === "temperature") {
        return this._t("validation_temp_min_exceeds_max", {
          min: formatDecimal(issue.min, 1, lang),
          max: formatDecimal(issue.max, 1, lang),
        });
      }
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
    const isDec = issue.unit === "°C";
    const formattedMin = isDec ? formatDecimal(issue.min, 1, lang) : formatInteger(issue.min, lang);
    const formattedMax = isDec ? formatDecimal(issue.max, 1, lang) : formatInteger(issue.max, lang);
    const maxWithUnit = `${formattedMax}${unitSep}${displayUnit}`;
    return this._t("validation_out_of_range", {
      field: this._scopedFieldLabel(issue.fieldKey),
      min: formattedMin,
      max_with_unit: maxWithUnit,
    });
  }

  private _sectionsView(effectiveAvailable: boolean): UnitSettingsSectionsView {
    return {
      host: this,
      uid: this._uid,
      lang: this._lang(),
      drafts: this._drafts,
      editingRaw: this._editingRaw,
      saving: this._saving,
      startingProgram: this._startingProgram,
      expandedSections: this._expandedSections,
      effectiveAvailable,
      curveWidth: this._cardWidth > 0 ? Math.max(240, Math.min(740, this._cardWidth - 36)) : 280,
      t: (key, vars) => this._t(key, vars),
      common: (key) => this._common(key),
      fieldLabel: (key) => this._fieldLabel(key),
      scopedFieldLabel: (key) => this._scopedFieldLabel(key),
      displayUnit: (unit, lang) => this._displayUnit(unit, lang),
      formatValueWithUnit: (value, unit) => this._formatValueWithUnit(value, unit),
      formatInputValue: (field, value) => this._formatInputValue(field, value),
      worstSectionWriteIssue: (data, keys) => this._worstSectionWriteIssue(data, keys),
      isConfirmedVisible: (key) => this._visibleConfirmedKeys.has(key),
      sectionSummary: (sectionId, data, applied) => this._sectionSummary(sectionId, data, applied),
      onStep: (field, direction) => this._onStep(field, direction),
      onQuickChip: (field, value) => this._onQuickChip(field, value),
      onSliderPreview: (field, ev) => this._onSliderPreview(field, ev),
      onSliderCommit: (field, ev) => this._onSliderCommit(field, ev),
      onSliderCancel: (field) => this._onSliderCancel(field),
      onSwitchToggle: (field) => this._onSwitchToggle(field),
      onNumberTyping: (field, ev) => this._onNumberTyping(field, ev),
      onNumberKeyDown: (field, ev) => this._onNumberKeyDown(field, ev),
      onNumberBlur: (field, ev) => this._onNumberBlur(field, ev),
      onNumberInput: (field, ev) => this._onNumberInput(field, ev),
      onStartProgram: (program) => void this._startProgram(program),
      onToggleSection: (sectionId) => this._toggleSection(sectionId),
    };
  }

  private _isControlSettingsWarming(data: UnitSettingsPayload): boolean {
    return (
      data.available &&
      data.initializing === true &&
      data.gateway_connected !== false &&
      !data.control_settings_available
    );
  }

  private _headerBadgeTone(data: UnitSettingsPayload): IconBadgeTone {
    if (!this._isEffectiveAvailable(data)) {
      return data.gateway_connected === false || data.initializing === true ? "off" : "warn";
    }
    const hasCurves = data.supports_humidity_control || data.supports_co2_control;
    if (hasCurves && !data.control_settings_available && !this._isControlSettingsWarming(data)) {
      return "warn";
    }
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
    const gatewayOffline = data.gateway_connected === false;
    const effectiveAvailable = this._isEffectiveAvailable(data);
    const isInitializing = !data.available && data.initializing === true && !gatewayOffline;
    const offlineChip = !effectiveAvailable
      ? gatewayOffline
        ? html`
            <span class="mv-chip is-compact is-muted" title=${this._t("gateway_offline")}>
              <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
              <span>${this._common("gateway_offline")}</span>
            </span>
          `
        : isInitializing
          ? html`
              <span class="mv-chip is-compact is-muted" title=${this._common("initializing_detail")}>
                <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                <span>${this._common("initializing")}</span>
              </span>
            `
          : html`
              <span class="mv-chip is-compact is-warn" title=${this._t("unit_offline")}>
                <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
                <span>${this._common("unavailable")}</span>
              </span>
            `
      : nothing;
    const hasHeaderMeta = Boolean(
      !effectiveAvailable ||
        (showUnitBadge && data.name) ||
        (showProfileBadge && data.profile_label),
    );
    return renderCardHeader({
      icon: "mdi:tune-variant",
      badgeTone: this._headerBadgeTone(data),
      title: this._t("title_device_settings"),
      heading: true,
      trailing: hasHeaderMeta
        ? html`
            <span class="us-header-meta">
              ${offlineChip}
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

  private _renderToolbar(
    data: UnitSettingsPayload,
    sections: readonly UnitSettingsSectionId[],
    singleSectionMode: boolean,
  ): TemplateResult | typeof nothing {
    const allOpen = sections.length > 0 && sections.every((id) => this._expandedSections.has(id));
    const isUnsynced =
      data.device_settings_total_count > 0 &&
      data.device_settings_synced_count < data.device_settings_total_count;
    const syncTone = this._refreshing ? "is-info" : isUnsynced ? "is-warn" : "";
    const syncIcon = this._refreshing ? "mdi:progress-clock" : "mdi:alert-outline";
    const syncText = this._refreshing
      ? this._t("refreshing")
      : isUnsynced
        ? this._t("sync_status_pending", {
            synced: data.device_settings_synced_count,
            total: data.device_settings_total_count,
          })
        : "";
    const hideActions = this._config.hide_toolbar_actions === true;
    const showToggleAll = !singleSectionMode && sections.length > 0;
    const showRefresh = data.can_manage && !hideActions;
    const showCopy = data.can_manage && data.copy_targets.length > 0 && !hideActions;
    const showInlineCopyPanel =
      hideActions && data.can_manage && data.copy_targets.length > 0 && this._copyOpen;
    const effectiveAvailable = this._isEffectiveAvailable(data);
    if (!syncText && !showToggleAll && !showRefresh && !showCopy && !showInlineCopyPanel) {
      return nothing;
    }

    const copyPanel = renderUnitSettingsCopyPanel({
      panelId: `${this._uid}-copy-panel`,
      data,
      copyOpen: this._copyOpen,
      copying: this._copying,
      copyTargets: this._copyTargets,
      copyGroupIds: this._copyGroupIds,
      copyDone: this._copyDone,
      copyTotal: this._copyTotal,
      effectiveAvailable,
      t: (key, vars) => this._t(key, vars),
      common: (key) => this._common(key),
      onClose: () => this._closeCopyPanel(!hideActions),
      onToggleSelectAll: () => this._toggleSelectAllCopyTargets(data),
      onToggleTarget: (key) => this._toggleCopyTarget(key),
      onToggleGroup: (groupId) => this._toggleCopyGroup(groupId),
      onCancelCopy: () => this._cancelCopy(),
      onRunCopy: () => void this._runSequentialCopy(),
    });

    return html`
      <div class="us-toolbar">
        ${
          syncText
            ? html`<span class="mv-chip is-compact ${syncTone} us-sync-status">
                <ha-icon icon=${syncIcon} aria-hidden="true"></ha-icon>
                <span>${syncText}</span>
              </span>`
            : nothing
        }
        ${
          showToggleAll || showRefresh || showCopy
            ? html`
                <span class="us-toolbar-actions">
                  ${
                    showToggleAll
                      ? html`
                          <button
                            type="button"
                            class="mv-chip us-toolbar-btn"
                            data-action="toggle-all"
                            aria-expanded=${allOpen ? "true" : "false"}
                            @click=${() => this._toggleAllSections(sections)}
                          >
                            ${this._t(allOpen ? "collapse_all" : "expand_all")}
                          </button>
                        `
                      : nothing
                  }
                  ${
                    showRefresh
                      ? html`
                          <button
                            type="button"
                            class="mv-chip us-toolbar-btn"
                            data-action="refresh"
                            aria-busy=${this._refreshing ? "true" : nothing}
                            ?disabled=${!effectiveAvailable || this._refreshing || this._saving}
                            @click=${() => void this._refreshSettings()}
                          >
                            <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
                            <span>${this._t("refresh_btn")}</span>
                          </button>
                        `
                      : nothing
                  }
                  ${
                    showCopy
                      ? html`
                          <span class="us-copy-anchor" data-menu="copy">
                            <button
                              type="button"
                              class="mv-chip us-toolbar-btn ${this._copyOpen ? "is-active" : ""}"
                              data-action="copy"
                              aria-expanded=${this._copyOpen ? "true" : "false"}
                              aria-controls=${this._copyOpen ? `${this._uid}-copy-panel` : nothing}
                              ?disabled=${!effectiveAvailable || this._copying}
                              @click=${() => this._toggleCopyPanel(data)}
                            >
                              <ha-icon icon="mdi:content-copy" aria-hidden="true"></ha-icon>
                              <span>${this._t("copy_btn")}</span>
                            </button>
                            ${copyPanel}
                          </span>
                        `
                      : nothing
                  }
                </span>
              `
            : showInlineCopyPanel
              ? html`<span class="us-copy-anchor is-inline" data-menu="copy">${copyPanel}</span>`
              : nothing
        }
      </div>
    `;
  }

  private _renderActionErrorBox(
    hasDirty: boolean,
    canSave: boolean,
  ): TemplateResult | typeof nothing {
    return renderActionErrorBox({
      message: this._actionError,
      actionsClass: "us-error-actions",
      retry: hasDirty
        ? {
            label: this._common("retry"),
            onRetry: () => void this._saveChanges(),
            disabled: this._saving || !canSave,
            busy: this._saving,
          }
        : null,
      dismissLabel: this._common("close"),
      onDismiss: this._dismissActionError,
    });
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
              ? this._common("pending")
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
            class="mv-btn-primary"
            aria-busy=${this._saving ? "true" : nothing}
            ?disabled=${this._saving || !canSave}
            @click=${() => void this._saveChanges()}
          >
            <ha-icon icon="mdi:content-save-outline" aria-hidden="true"></ha-icon>
            <span>${this._t("save_changes_count", { count: dirtyCount })}</span>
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
      skeletonHeights: this._config.default_expand_curves ? [18, 104, 64] : [18, 48, 48, 48, 40],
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
      if (issue.kind === "out_of_range") seenOutOfRange.add(issue.fieldKey);
    }
    if (resolvedData.can_manage) {
      for (const key of this._invalidRawKeys) {
        if (seenOutOfRange.has(key)) continue;
        const field = findField(resolvedData, key);
        if (!field?.enabled) continue;
        issues.push({
          kind: "out_of_range",
          fieldKey: field.key,
          min: field.min_value,
          max: field.max_value,
          unit: field.unit,
        });
      }
    }

    const invalidKeys = new Set<string>();
    for (const issue of issues) {
      if (issue.kind === "out_of_range") {
        invalidKeys.add(issue.fieldKey);
      } else if (issue.curve === "temperature") {
        invalidKeys.add(TEMPERATURE_MIN_KEY);
        invalidKeys.add(TEMPERATURE_MAX_KEY);
      } else {
        invalidKeys.add(`${issue.curve}_min_level`);
        invalidKeys.add(`${issue.curve}_max_level`);
      }
    }

    const effectiveAvailable = this._isEffectiveAvailable(resolvedData);
    const canSave =
      effectiveAvailable &&
      resolvedData.can_manage &&
      dirtyKeys.length > 0 &&
      issues.length === 0 &&
      !this._hasIncompleteRawEdit() &&
      dirtyKeys.every((key) => {
        const nf = findField(resolvedData, key);
        if (nf) return isSettingFieldWritable(resolvedData, nf, this._drafts, applied);
        const sf = findSwitchField(resolvedData, key);
        return Boolean(sf && isSwitchFieldWritable(resolvedData, sf, applied));
      });

    const sections = visibleSectionIds(resolvedData);
    const requestedSection = this._config.active_section;
    const activeSection: UnitSettingsSectionId | null =
      requestedSection === "external_input"
        ? "external_input"
        : requestedSection && sections.length > 0
          ? sections.includes(requestedSection)
            ? requestedSection
            : sections[0]
          : null;
    const hasCurves = resolvedData.supports_humidity_control || resolvedData.supports_co2_control;
    const sensorsExpanded = activeSection
      ? activeSection === "sensors"
      : this._expandedSections.has("sensors");
    const alertId = `${this._uid}-validation-alert`;
    const opMode = cleanConfigString(resolvedData.operation_mode) ?? null;
    const isManualMode = opMode === "manual" || opMode === "unbalanced";
    const isOffMode = opMode === "off" || opMode === "inactive";
    const curvesIdle = hasCurves && effectiveAvailable && resolvedData.control_settings_available;
    const modeHintKey: UnitSettingsCardI18nKey | null =
      sensorsExpanded && curvesIdle
        ? isManualMode
          ? "manual_mode_hint"
          : isOffMode
            ? "off_mode_hint"
            : null
        : null;

    const showHeader = this._config.show_header !== false;
    const unitInitializing =
      !resolvedData.available &&
      resolvedData.initializing === true &&
      resolvedData.gateway_connected !== false;
    const controlSettingsWarming = this._isControlSettingsWarming(resolvedData);
    const statusAlertContent = !effectiveAvailable
      ? showHeader
        ? nothing
        : unitInitializing
          ? renderAlertRow({
              severity: "info",
              icon: "mdi:progress-clock",
              title: this._common("initializing"),
              detail: this._common("initializing_detail"),
            })
          : renderAlertRow({
              severity: "error",
              icon: "mdi:lan-disconnect",
              title: this._t(
                resolvedData.gateway_connected === false ? "gateway_offline" : "unit_offline",
              ),
            })
      : !resolvedData.can_manage
        ? renderAlertRow({
            severity: "info",
            icon: "mdi:shield-lock-outline",
            title: this._t("readonly_admin_hint"),
            titleClass: "us-mode-hint-text",
          })
        : hasCurves && !resolvedData.control_settings_available && !controlSettingsWarming
          ? renderAlertRow({
              severity: "warning",
              icon: "mdi:clock-alert-outline",
              title: this._t("control_unavailable"),
            })
          : nothing;

    const sectionsView = this._sectionsView(effectiveAvailable);
    const renderCtx = {
      data: resolvedData,
      applied,
      dirtyKeySet,
      invalidKeys,
      alertId,
    };

    return html`
      <ha-card>
        ${this._renderHeader(resolvedData)}

        <div class="mv-stack">
          ${renderPostLoadErrorBanner(err, this._common("retry"), this._widget.retry)}
          ${this._renderToolbar(resolvedData, sections, activeSection !== null)}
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
            sections.length === 0
              ? renderEmptyState(this._t("unsupported_curves"))
              : activeSection !== null
                ? html`
                    <div class="us-single-section">
                      ${renderUnitSettingsSectionBody(activeSection, renderCtx, sectionsView)}
                    </div>
                  `
                : html`
                    <div class="us-flat-list">
                      ${sections.map((sectionId) =>
                        renderUnitSettingsSection(sectionId, renderCtx, sectionsView),
                      )}
                    </div>
                  `
          }

          ${
            activeSection === null
              ? renderDisabledExternalFootnote(resolvedData, (key, vars) => this._t(key, vars))
              : nothing
          }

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
