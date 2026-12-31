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

import { html, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";

import "../../components/airflow_slider.ts";
import type { AirflowSliderTone } from "../../components/airflow_slider.ts";
import "../../components/tooltip.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N, type CommonUiI18nKey } from "../../generated/i18n/common.ts";
import {
  UNIT_SETTINGS_CARD_I18N,
  type UnitSettingsCardI18nKey,
} from "../../generated/i18n/unit_settings.ts";
import {
  formatDashSep,
  formatDecimal,
  formatInteger,
  formatPercent,
  isGermanLang,
  ownGet,
  ownSet,
} from "../../shared/format.ts";
import { unrefTimer } from "../../shared/timer.ts";
import {
  DEVICE_CONFIG_SELECT_UNIT_EVENT,
  DEVICE_CONFIG_SIBLING_READY_EVENT,
  type DeviceConfigSelectUnitDetail,
  WS_COMMANDS,
} from "../../shared/ws_commands.ts";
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
  WriteStatusKind,
} from "../../types.ts";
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
  allSwitchFields,
  availableCopyGroupOptions,
  buildControlCurveGeometry,
  buildOrderedSettingWrites,
  buildSettingsBatchPayload,
  type CurveKind,
  computeDirtyKeys,
  type DeviceSettingGroupName,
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
  normalizeSettingInput,
  parseLocalizedNumber,
  percentToApproxAirflow,
  type SettingDraftValue,
  type SettingValidationIssue,
  STANDBY_SWITCH_KEYS,
  sectionSettingKeys,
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
import { UNIT_SETTINGS_STYLES } from "./unit-settings-styles.ts";

const _APPLIED_EXPIRY_MS = 20_000;
const _MAX_INPUT_CH = 8;

let _cardInstanceCounter = 0;

interface AppliedSettingEntry {
  value: SettingDraftValue;
  preValue: SettingDraftValue | null;
  at: number;
}

interface WriteTagSpec {
  readonly icon: string;
  readonly toneClass: "is-confirmed" | "is-pending" | "is-warn" | "is-error";
}

interface RenderCtx {
  readonly data: UnitSettingsPayload;
  readonly applied: Readonly<Record<string, SettingDraftValue>>;
  readonly dirtyKeySet: ReadonlySet<string>;
  readonly invalidKeys: ReadonlySet<string>;
  readonly alertId: string;
}

interface SliderRenderOptions {
  readonly tone?: AirflowSliderTone;
  readonly icon?: string;
  readonly iconToneClass?: string;
  readonly showApproxAirflow?: boolean;
  readonly extraDisabled?: boolean;
}

interface StepperRenderOptions {
  readonly quickChips?: readonly number[];
  readonly extraDisabled?: boolean;
}

const _SUPPLY_SLIDER_OPTS: SliderRenderOptions = {
  tone: "supply",
  icon: "mdi:arrow-right-circle-outline",
  iconToneClass: "us-tone-supply",
};

const _EXTRACT_SLIDER_OPTS: SliderRenderOptions = {
  tone: "extract",
  icon: "mdi:arrow-left-circle-outline",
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

const _COPY_GROUP_TITLES: Readonly<Record<string, UnitSettingsCardI18nKey>> = {
  keypad: "section_keypad_intensive",
  programs: "section_app_programs",
  cross_air: "section_cross_air",
  standby: "section_standby",
  two_sensor: "subgroup_two_sensor_voc",
};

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

const _SWITCH_DESC_MAP: Readonly<Record<string, UnitSettingsCardI18nKey>> = {
  keypad_enabled: "field_keypad_enabled_desc",
  standby_close_flaps: "field_standby_close_flaps_desc",
  filter_buzzer_enabled: "field_filter_buzzer_enabled_desc",
  two_sensor_voc_enabled: "field_two_sensor_voc_enabled_desc",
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
  };

  private readonly _uid = `us${++_cardInstanceCounter}`;
  private _sectionsUserToggled = false;
  private _lastDefaultExpandCurves: boolean | undefined;
  private _lastUnitKey: string | null = null;
  private _syncedUnitKey: string | null = null;
  private _syncedEntryId: string | null = null;
  private _selectListenerAttached = false;
  private _appliedExpiryTimer: ReturnType<typeof setTimeout> | null = null;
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
  }

  private readonly _onSelectUnitEvent = (ev: Event): void => {
    if (this._config.sync_selected_unit !== true || !(ev instanceof CustomEvent)) return;
    const detail = ev.detail as Partial<DeviceConfigSelectUnitDetail> | null | undefined;
    const nextUnitKey = cleanConfigString(detail?.unitKey);
    if (!nextUnitKey) return;
    const nextEntryId = cleanConfigString(detail?.entryId) ?? null;
    const ownEntryId =
      this._config.entry_id ?? this._syncedEntryId ?? this._widget.data?.entry_id ?? null;
    if (nextEntryId !== null && ownEntryId !== null && nextEntryId !== ownEntryId) {
      return;
    }
    if (detail) {
      detail.handled = true;
    }
    const currentUnitKey =
      this._syncedUnitKey ?? this._widget.data?.unit_key ?? this._config.unit ?? null;
    const currentEntryId =
      this._syncedEntryId ?? this._config.entry_id ?? this._widget.data?.entry_id ?? null;
    if (
      nextUnitKey === currentUnitKey &&
      (nextEntryId === null || nextEntryId === currentEntryId)
    ) {
      return;
    }

    const isBlocked = this._hasUnsavedDrafts() || this._copying || this._saving;
    if (isBlocked && detail?.force !== true) {
      if (detail) {
        detail.blockedByUnitName ??=
          cleanConfigString(this._widget.data?.name) ??
          cleanConfigString(currentUnitKey) ??
          undefined;
      }
      ev.preventDefault();
      return;
    }
    if (detail?.checkOnly === true) {
      return;
    }

    this._cancelTransientState(true);
    this._syncedUnitKey = nextUnitKey;
    this._syncedEntryId = nextEntryId;
    this._widget.resetForConfig(true);
  };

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

  private _syncSelectUnitListener(): void {
    const win = this.ownerDocument?.defaultView ?? window;
    const shouldAttach = this.isConnected && this._config.sync_selected_unit === true;
    if (shouldAttach && !this._selectListenerAttached) {
      win.addEventListener(DEVICE_CONFIG_SELECT_UNIT_EVENT, this._onSelectUnitEvent);
      this._selectListenerAttached = true;
      win.dispatchEvent(new CustomEvent(DEVICE_CONFIG_SIBLING_READY_EVENT));
    } else if (!shouldAttach && this._selectListenerAttached) {
      win.removeEventListener(DEVICE_CONFIG_SELECT_UNIT_EVENT, this._onSelectUnitEvent);
      this._selectListenerAttached = false;
      win.dispatchEvent(new CustomEvent(DEVICE_CONFIG_SIBLING_READY_EVENT));
    }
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
    if (clearDrafts) {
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

  override connectedCallback(): void {
    super.connectedCallback();
    this._syncSelectUnitListener();
    this._pruneExpiredApplied();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._syncSelectUnitListener();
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
      this._syncedUnitKey = null;
      this._syncedEntryId = null;
      this._cancelTransientState(true);
      this._lastDefaultExpandCurves = nextDefault;
    } else if (!this._sectionsUserToggled || nextDefault !== this._lastDefaultExpandCurves) {
      this._expandedSections = this._defaultExpandedSections(nextDefault);
      this._lastDefaultExpandCurves = nextDefault;
    }
    const wasAttached = this._selectListenerAttached;
    this._syncSelectUnitListener();
    if (
      wasAttached &&
      this._selectListenerAttached &&
      prevConfig.entry_id !== nextConfig.entry_id
    ) {
      const win = this.ownerDocument?.defaultView ?? window;
      win.dispatchEvent(new CustomEvent(DEVICE_CONFIG_SIBLING_READY_EVENT));
    }
  }

  protected override _wsParams(): Record<string, unknown> {
    const params = super._wsParams();
    const entryId = this._syncedEntryId ?? this._config.entry_id;
    if (entryId) params.entry_id = entryId;
    if (this._config.sync_selected_unit === true && this._syncedUnitKey) {
      params.unit = this._syncedUnitKey;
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
    if (nextOpen && this._copyGroupIds.size === 0) {
      this._copyGroupIds = new Set(availableCopyGroupOptions(data).map((opt) => opt.id));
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

  private _renderWriteTag(
    status: WriteStatusKind | null,
    detail: string | null,
    scopedLabel: string,
  ): TemplateResult | typeof nothing {
    if (!status || status === "superseded") return nothing;
    const spec = ownGet(_WRITE_TAG_SPECS, status);
    if (!spec) return nothing;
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

  private _renderSliderField(
    field: SettingFieldPayload,
    data: UnitSettingsPayload,
    applied: Readonly<Record<string, SettingDraftValue>>,
    dirtyKeySet: ReadonlySet<string>,
    invalidKeys: ReadonlySet<string>,
    opts: SliderRenderOptions = {},
  ): TemplateResult {
    const lang = this._lang();
    const val = effectiveSettingValue(field, this._drafts, applied);
    const dirty = dirtyKeySet.has(field.key);
    const isInvalid = invalidKeys.has(field.key);
    const label = this._fieldLabel(field.key);
    const scopedLabel = this._scopedFieldLabel(field.key);
    const writable = isSettingFieldWritable(data, field, this._drafts, applied);
    const isDisabled = !writable || Boolean(opts.extraDisabled) || this._saving;
    const approxM3h =
      opts.showApproxAirflow || _PERCENT_AIRFLOW_KEYS.has(field.key)
        ? percentToApproxAirflow(val, data.max_airflow)
        : null;
    const unitLabel = this._displayUnit(field.unit, lang);
    const valueDisplay =
      val !== null ? this._formatValueWithUnit(val, field.unit) : this._common("unsynced");

    return html`
      <div
        class="us-field ${dirty ? "is-dirty" : ""} ${isInvalid ? "is-invalid" : ""} ${opts.extraDisabled ? "is-disabled" : ""}"
        data-field-key=${field.key}
      >
        <div class="us-field-head">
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
          </span>
          <span class="us-value-text ${isInvalid ? "is-invalid" : dirty ? "is-dirty" : ""}">
            ${valueDisplay}
          </span>
        </div>

        <div class="us-slider-row">
          <button
            type="button"
            class="us-step-btn"
            aria-label=${this._t("decrease_value", { field: scopedLabel })}
            ?disabled=${isDisabled || (val !== null && val <= field.min_value)}
            @click=${() => this._onStep(field, -1)}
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
              this._onSliderPreview(field, ev)}
            @airflow-commit=${(ev: CustomEvent<{ value: number }>) =>
              this._onSliderCommit(field, ev)}
            @airflow-cancel=${() => this._onSliderCancel(field)}
          ></mv-airflow-slider>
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

        ${
          approxM3h !== null || field.write_status
            ? html`
                <div class="us-field-foot">
                  <span class=${approxM3h !== null ? "us-m3h-hint" : ""}>
                    ${approxM3h !== null ? this._t("level_m3h_hint", { m3h: formatInteger(approxM3h, lang) }) : ""}
                  </span>
                  ${this._renderWriteTag(field.write_status, field.write_status_detail, scopedLabel)}
                </div>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderStepperField(
    field: SettingFieldPayload,
    data: UnitSettingsPayload,
    applied: Readonly<Record<string, SettingDraftValue>>,
    dirtyKeySet: ReadonlySet<string>,
    invalidKeys: ReadonlySet<string>,
    alertId: string,
    opts: StepperRenderOptions = {},
  ): TemplateResult {
    const lang = this._lang();
    const isDecimal = isDecimalSettingField(field);
    const val = effectiveSettingValue(field, this._drafts, applied);
    const displayValue = Object.hasOwn(this._editingRaw, field.key)
      ? (ownGet(this._editingRaw, field.key) ?? "")
      : this._formatInputValue(field, val);
    const dirty = dirtyKeySet.has(field.key);
    const isInvalid = invalidKeys.has(field.key);
    const label = this._fieldLabel(field.key);
    const scopedLabel = this._scopedFieldLabel(field.key);
    const writable = isSettingFieldWritable(data, field, this._drafts, applied);
    const isDisabled = !writable || Boolean(opts.extraDisabled) || this._saving;
    const displayUnit = this._displayUnit(field.unit, lang);
    const unitSep = displayUnit === "%" && !isGermanLang(lang) ? "" : "\u00a0";
    const fmtMin = isDecimal
      ? formatDecimal(field.min_value, 1, lang)
      : formatInteger(field.min_value, lang);
    const fmtMax = isDecimal
      ? formatDecimal(field.max_value, 1, lang)
      : formatInteger(field.max_value, lang);
    const rangeText = `${fmtMin}–${fmtMax}${unitSep}${displayUnit}`;
    const inputCh = Math.min(_MAX_INPUT_CH, Math.max(2, displayValue.length)) + 0.8;
    const footId = `${this._uid}-foot-${_safeDomId(field.key)}`;
    const describedBy = isInvalid ? `${footId} ${alertId}` : footId;

    return html`
      <div
        class="us-field ${dirty ? "is-dirty" : ""} ${isInvalid ? "is-invalid" : ""} ${opts.extraDisabled ? "is-disabled" : ""}"
        role="group"
        aria-label=${scopedLabel}
        data-field-key=${field.key}
      >
        <div class="us-field-head">
          <span class="us-field-label-wrap">
            <span class="us-field-label" title=${label}>${label}</span>
            ${dirty ? html`<span class="us-dirty-dot" aria-hidden="true"></span>` : nothing}
          </span>
          ${
            opts.quickChips && opts.quickChips.length > 0
              ? html`
                  <span class="us-quick-chips">
                    ${opts.quickChips.map(
                      (chipVal) => html`
                        <button
                          type="button"
                          class="mv-chip us-quick-chip ${val === chipVal ? "is-active" : ""}"
                          ?disabled=${isDisabled}
                          @click=${() => this._onQuickChip(field, chipVal)}
                        >
                          ${formatInteger(chipVal, lang)}
                        </button>
                      `,
                    )}
                  </span>
                `
              : nothing
          }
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
                @input=${(ev: Event) => this._onNumberTyping(field, ev)}
                @keydown=${(ev: KeyboardEvent) => this._onNumberKeyDown(field, ev)}
                @blur=${(ev: Event) => this._onNumberBlur(field, ev)}
                @change=${(ev: Event) => this._onNumberInput(field, ev)}
              />
              <span class="us-num-unit" aria-hidden="true">${displayUnit}</span>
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
          <span id=${footId}>${val === null && !field.synced ? this._common("unsynced") : rangeText}</span>
          ${this._renderWriteTag(field.write_status, field.write_status_detail, scopedLabel)}
        </div>
      </div>
    `;
  }

  private _renderSwitchRow(
    field: SwitchSettingFieldPayload,
    data: UnitSettingsPayload,
    applied: Readonly<Record<string, SettingDraftValue>>,
    dirtyKeySet: ReadonlySet<string>,
  ): TemplateResult {
    const val = effectiveSwitchValue(field, this._drafts, applied);
    const dirty = dirtyKeySet.has(field.key);
    const label = this._fieldLabel(field.key);
    const descKey = ownGet(_SWITCH_DESC_MAP, field.key);
    const desc = descKey ? this._t(descKey) : "";
    const writable = isSwitchFieldWritable(data, field, applied);
    const isDisabled = !writable || this._saving;
    const labelId = `${this._uid}-sw-lbl-${_safeDomId(field.key)}`;
    const descId = `${this._uid}-sw-desc-${_safeDomId(field.key)}`;

    return html`
      <div class="us-switch-row" data-field-key=${field.key}>
        <div class="us-switch-copy">
          <span class="us-switch-label-row">
            <span id=${labelId}>${label}</span>
            ${dirty ? html`<span class="us-dirty-dot" aria-hidden="true"></span>` : nothing}
            ${this._renderWriteTag(field.write_status, field.write_status_detail, label)}
          </span>
          ${desc ? html`<span id=${descId} class="us-switch-desc">${desc}</span>` : nothing}
        </div>
        <button
          type="button"
          role="switch"
          class="us-switch-btn"
          aria-checked=${val === true ? "true" : "false"}
          aria-labelledby=${labelId}
          aria-describedby=${desc ? descId : nothing}
          ?disabled=${isDisabled}
          @click=${() => this._onSwitchToggle(field)}
        >
          <span class="us-switch-thumb" aria-hidden="true"></span>
        </button>
      </div>
    `;
  }

  private _renderProgramAction(
    program: string,
    data: UnitSettingsPayload,
  ): TemplateResult | typeof nothing {
    const effectiveAvailable = this._isEffectiveAvailable(data);
    const isActive = effectiveAvailable && data.active_operation_mode === program;
    if (isActive) {
      return html`<span class="mv-chip is-compact is-ok">${this._t("program_active_badge")}</span>`;
    }
    const entityId = cleanConfigString(ownGet(data.entities, "operation_mode"));
    if (!entityId || !data.available_programs.includes(program)) return nothing;
    const busy = this._startingProgram === program;
    return html`
      <button
        type="button"
        class="mv-chip us-prog-start-btn"
        data-start-program=${program}
        aria-busy=${busy ? "true" : nothing}
        ?disabled=${!effectiveAvailable || Boolean(this._startingProgram)}
        @click=${() => void this._startProgram(program)}
      >
        <ha-icon icon="mdi:play" aria-hidden="true"></ha-icon>
        <span>${this._t("program_start_btn")}</span>
      </button>
    `;
  }

  private _optSlider(
    ctx: RenderCtx,
    key: string,
    opts?: SliderRenderOptions,
  ): TemplateResult | typeof nothing {
    const field = findField(ctx.data, key);
    return field
      ? this._renderSliderField(
          field,
          ctx.data,
          ctx.applied,
          ctx.dirtyKeySet,
          ctx.invalidKeys,
          opts,
        )
      : nothing;
  }

  private _optStepper(
    ctx: RenderCtx,
    key: string,
    opts?: StepperRenderOptions,
  ): TemplateResult | typeof nothing {
    const field = findField(ctx.data, key);
    return field
      ? this._renderStepperField(
          field,
          ctx.data,
          ctx.applied,
          ctx.dirtyKeySet,
          ctx.invalidKeys,
          ctx.alertId,
          opts,
        )
      : nothing;
  }

  private _optSwitch(ctx: RenderCtx, key: string): TemplateResult | typeof nothing {
    const field = findSwitchField(ctx.data, key);
    return field ? this._renderSwitchRow(field, ctx.data, ctx.applied, ctx.dirtyKeySet) : nothing;
  }

  private _sectionTitleKey(
    sectionId: UnitSettingsSectionId,
    data: UnitSettingsPayload,
  ): UnitSettingsCardI18nKey {
    if (sectionId === "standby" && hasLedSettings(data)) {
      return "section_standby_leds";
    }
    return _SECTION_TITLES[sectionId];
  }

  private _copyGroupTitleKey(groupId: string, data: UnitSettingsPayload): UnitSettingsCardI18nKey {
    if (groupId === "standby" && hasLedSettings(data)) {
      return "section_standby_leds";
    }
    return ownGet(_COPY_GROUP_TITLES, groupId) ?? "section_keypad_intensive";
  }

  private _renderKeypadBody(ctx: RenderCtx): TemplateResult {
    const presetFields = KEYPAD_PRESET_KEYS.map((k) => findField(ctx.data, k)).filter(
      (f): f is SettingFieldPayload => f !== undefined,
    );
    const hasIntensive =
      findField(ctx.data, "intensive_airflow") || findField(ctx.data, "intensive_duration");
    const hasKey4 =
      findField(ctx.data, "keypad_key4_supply_airflow") ||
      findField(ctx.data, "keypad_key4_extract_airflow");
    const keypadSwitchRow = this._optSwitch(ctx, "keypad_enabled");

    return html`
      ${
        presetFields.length > 0
          ? html`
              <div class="us-block">
                <div class="us-block-head">
                  <span class="us-block-title">${this._t("subgroup_keypad_presets")}</span>
                </div>
                <div class="us-grid-3">
                  ${presetFields.map((f) =>
                    this._renderSliderField(
                      f,
                      ctx.data,
                      ctx.applied,
                      ctx.dirtyKeySet,
                      ctx.invalidKeys,
                    ),
                  )}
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
                    <span>${this._t("subgroup_intensive")}</span>
                  </span>
                </div>
                <div class="us-grid-2">
                  ${this._optSlider(ctx, "intensive_airflow", { tone: "intensive" })}
                  ${this._optStepper(ctx, "intensive_duration", { quickChips: [15, 30, 60] })}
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
                  <span class="us-block-title">${this._t("subgroup_keypad_key4")}</span>
                </div>
                <div class="us-grid-2">
                  ${this._optSlider(ctx, "keypad_key4_supply_airflow", _SUPPLY_SLIDER_OPTS)}
                  ${this._optSlider(ctx, "keypad_key4_extract_airflow", _EXTRACT_SLIDER_OPTS)}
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

  private _renderProgramsBody(ctx: RenderCtx): TemplateResult {
    const lang = this._lang();
    const { data, applied } = ctx;
    const hasInterval = hasAnyDeviceKey(data, INTERVAL_KEYS);
    const hasTemp = hasAnyDeviceKey(data, TEMPERATURE_PROGRAM_KEYS);
    const hasNight = hasAnyDeviceKey(data, NIGHT_PROGRAM_KEYS);

    const tempMin = findField(data, TEMPERATURE_MIN_KEY);
    const tempMax = findField(data, TEMPERATURE_MAX_KEY);
    const tempMinVal = tempMin ? effectiveSettingValue(tempMin, this._drafts, applied) : null;
    const tempMaxVal = tempMax ? effectiveSettingValue(tempMax, this._drafts, applied) : null;
    const tempValid = tempMinVal !== null && tempMaxVal !== null && tempMinVal <= tempMaxVal;
    const leftPct = tempMinVal !== null ? Math.max(0, Math.min(100, (tempMinVal / 50) * 100)) : 0;
    const widthPct = tempValid ? Math.max(2, ((tempMaxVal - tempMinVal) / 50) * 100) : 0;

    return html`
      ${
        hasInterval
          ? html`
              <div class="us-block">
                <div class="us-block-head">
                  <span class="us-block-title">${this._t("subgroup_interval")}</span>
                  ${this._renderProgramAction("interval", data)}
                </div>
                <div class="us-grid-2">
                  ${this._optSlider(ctx, "interval_operating_airflow")}
                  ${this._optSlider(ctx, "interval_pause_airflow")}
                </div>
                <div class="us-grid-2">
                  ${this._optStepper(ctx, "interval_operating_time", { quickChips: [30, 60, 120] })}
                  ${this._optStepper(ctx, "interval_pause_time", { quickChips: [30, 60, 120] })}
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
                  <span class="us-block-title">${this._t("subgroup_temperature")}</span>
                  ${this._renderProgramAction("temperature_program", data)}
                </div>
                ${this._optSlider(ctx, "temperature_program_airflow")}
                ${
                  tempMin && tempMax
                    ? html`
                        <div
                          class="us-temp-window"
                          dir="ltr"
                          role="img"
                          aria-label=${this._t("temp_window_aria", {
                            min: formatDecimal(tempMinVal, 1, lang),
                            max: formatDecimal(tempMaxVal, 1, lang),
                          })}
                        >
                          <div class="us-temp-scale" aria-hidden="true">
                            <span>0&#160;°C</span>
                            <span class="us-temp-range-label ${!tempValid ? "is-invalid" : ""}">
                              ${`${formatDecimal(tempMinVal, 1, lang)}–${formatDecimal(tempMaxVal, 1, lang)}\u00a0°C`}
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
                          ${this._optStepper(ctx, TEMPERATURE_MIN_KEY)}
                          ${this._optStepper(ctx, TEMPERATURE_MAX_KEY)}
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
                  <span class="us-block-title">${this._t("subgroup_night")}</span>
                  ${this._renderProgramAction("night_ventilation", data)}
                </div>
                <div class="us-grid-2">
                  ${this._optSlider(ctx, "night_ventilation_supply_airflow", _SUPPLY_SLIDER_OPTS)}
                  ${this._optSlider(ctx, "night_ventilation_extract_airflow", _EXTRACT_SLIDER_OPTS)}
                </div>
                ${this._optStepper(ctx, "night_ventilation_duration", { quickChips: [180, 360, 480] })}
              </div>
            `
          : nothing
      }
    `;
  }

  private _renderCrossAirBody(ctx: RenderCtx): TemplateResult {
    return html`
      <div class="us-block">
        <p class="us-note">${this._t("cross_air_hardware_note")}</p>
        <div class="us-split-cols">
          <div class="us-split-col">
            <span class="us-block-title">
              <ha-icon class="us-tone-supply" icon="mdi:arrow-right-circle-outline" aria-hidden="true"></ha-icon>
              <span>${this._t("subgroup_cross_air_supply")}</span>
            </span>
            ${this._optSlider(ctx, "cross_air_supply_mode_supply_airflow", _SUPPLY_SLIDER_OPTS)}
            ${this._optSlider(ctx, "cross_air_supply_mode_extract_airflow", _EXTRACT_SLIDER_OPTS)}
          </div>
          <div class="us-split-col">
            <span class="us-block-title">
              <ha-icon class="us-tone-extract" icon="mdi:arrow-left-circle-outline" aria-hidden="true"></ha-icon>
              <span>${this._t("subgroup_cross_air_extract")}</span>
            </span>
            ${this._optSlider(ctx, "cross_air_extract_mode_supply_airflow", _SUPPLY_SLIDER_OPTS)}
            ${this._optSlider(ctx, "cross_air_extract_mode_extract_airflow", _EXTRACT_SLIDER_OPTS)}
          </div>
        </div>
      </div>
    `;
  }

  private _renderStandbyBody(ctx: RenderCtx): TemplateResult {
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
                  <span class="us-block-title">${this._t("subgroup_standby_timing")}</span>
                </div>
                <div class="us-grid-2">
                  ${this._optStepper(ctx, "standby_pause_time", { quickChips: [30, 60, 120] })}
                  ${this._optStepper(ctx, "standby_sample_time", { quickChips: [5, 10, 15] })}
                </div>
                ${this._optSlider(ctx, "standby_sample_airflow")}
              </div>
            `
          : nothing
      }
      ${
        switches.length > 0
          ? html`
              <div class="us-block">
                <div class="us-block-head">
                  <span class="us-block-title">${this._t("subgroup_standby_switches")}</span>
                </div>
                <div class="us-switch-list">
                  ${switches.map((sw) => this._renderSwitchRow(sw, ctx.data, ctx.applied, ctx.dirtyKeySet))}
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
                  <span class="us-block-title">${this._t("subgroup_standby_leds")}</span>
                </div>
                <div class="us-grid-2">
                  ${this._optStepper(ctx, "mode_led_on_time", { quickChips: [0, 10, 30, 180] })}
                  ${this._optStepper(ctx, "status_led_on_time", { quickChips: [0, 10, 30, 180] })}
                </div>
              </div>
            `
          : nothing
      }
    `;
  }

  private _renderCurveColumn(
    kind: CurveKind,
    fields: readonly SettingFieldPayload[],
    liveValue: number | null,
    ctx: RenderCtx,
  ): TemplateResult {
    const { data, applied } = ctx;
    const lang = this._lang();
    const isCo2 = kind === "co2";
    const accent = isCo2 ? "var(--mv-co2-color, #8b5cf6)" : "var(--mv-supply-color, #0288d1)";
    const gradId = `${this._uid}-${kind}-grad`;
    const startKey = `${kind}_starting_point`;
    const minKey = `${kind}_min_level`;
    const maxKey = `${kind}_max_level`;
    const startField = fields.find((f) => f.key === startKey);
    const minField = fields.find((f) => f.key === minKey);
    const maxField = fields.find((f) => f.key === maxKey);

    const startVal = startField ? effectiveSettingValue(startField, this._drafts, applied) : null;
    const minVal = minField ? effectiveSettingValue(minField, this._drafts, applied) : null;
    const maxVal = maxField ? effectiveSettingValue(maxField, this._drafts, applied) : null;
    const finiteLive = _finiteOrNull(liveValue);
    const geom = buildControlCurveGeometry(kind, startVal, minVal, maxVal, finiteLive);
    const curveActive =
      this._isEffectiveAvailable(data) && isCurveModeActive(kind, data.operation_mode);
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
        ownGet(data.entities, isCo2 ? "co2_extract_air" : "humidity_extract_air"),
      ) ?? null;
    const ariaLabel = this._t(isCo2 ? "curve_aria_co2" : "curve_aria_humidity", {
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
            <span>${this._t(isCo2 ? "co2_curve_title" : "humidity_curve_title")}</span>
          </span>
          ${curveActive ? html`<span class="mv-chip is-compact is-ok">${this._common("active")}</span>` : nothing}
        </div>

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

        ${this._optStepper(ctx, startKey)}
        <div class="us-grid-2">
          ${this._optSlider(ctx, minKey, { showApproxAirflow: true })}
          ${this._optSlider(ctx, maxKey, { showApproxAirflow: true })}
        </div>
      </div>
    `;
  }

  private _renderSensorsBody(ctx: RenderCtx): TemplateResult {
    const { data, applied, dirtyKeySet } = ctx;
    const hasCurves = data.supports_humidity_control || data.supports_co2_control;
    const vocSwitch = findSwitchField(data, "two_sensor_voc_enabled");
    const vocEnabled = vocSwitch
      ? effectiveSwitchValue(vocSwitch, this._drafts, applied) !== false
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
                      ? this._renderCurveColumn(
                          "humidity",
                          data.humidity_settings,
                          data.humidity_extract_air,
                          ctx,
                        )
                      : nothing
                  }
                  ${
                    data.supports_co2_control
                      ? this._renderCurveColumn("co2", data.co2_settings, data.co2_extract_air, ctx)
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
                  <span class="us-block-title">${this._t("subgroup_two_sensor_voc")}</span>
                </div>
                ${
                  vocSwitch
                    ? html`<div class="us-switch-list">${this._renderSwitchRow(vocSwitch, data, applied, dirtyKeySet)}</div>`
                    : nothing
                }
                <div class="us-grid-3">
                  ${this._optStepper(ctx, "two_sensor_voc_threshold", { extraDisabled: !vocEnabled })}
                  ${this._optSlider(ctx, "two_sensor_voc_min_supply_airflow", {
                    ..._SUPPLY_SLIDER_OPTS,
                    extraDisabled: !vocEnabled,
                  })}
                  ${this._optStepper(ctx, "two_sensor_voc_delay", { extraDisabled: !vocEnabled })}
                </div>
              </div>
            `
          : nothing
      }
    `;
  }

  private _renderExternalInputBody(ctx: RenderCtx): TemplateResult {
    const { data, applied } = ctx;
    const enabledFields = data.external_input_settings.filter((f) => f.enabled);
    const hasDisabledSome = enabledFields.length < data.external_input_settings.length;
    const allWaiting =
      this._isEffectiveAvailable(data) &&
      enabledFields.every((f) => effectiveSettingValue(f, {}, applied) === null);
    const deviceUrl = canNavigateRoom(data.device_url, false) ? data.device_url.trim() : null;
    const enabledKeys = new Set(enabledFields.map((f) => f.key));

    return html`
      <div class="us-block">
        ${allWaiting ? renderEmptyState(this._t("external_input_waiting"), "mdi:clock-outline") : nothing}
        ${enabledKeys.has("external_input_level") ? this._optSlider(ctx, "external_input_level", { showApproxAirflow: true }) : nothing}
        ${
          enabledKeys.has("external_input_on_delay") || enabledKeys.has("external_input_run_on")
            ? html`
                <div class="us-grid-2">
                  ${enabledKeys.has("external_input_on_delay") ? this._optStepper(ctx, "external_input_on_delay", { quickChips: [0, 1, 5] }) : nothing}
                  ${enabledKeys.has("external_input_run_on") ? this._optStepper(ctx, "external_input_run_on", { quickChips: [10, 15, 30] }) : nothing}
                </div>
              `
            : nothing
        }
        ${
          hasDisabledSome && deviceUrl
            ? html`
                <div class="us-optin-box">
                  <span class="us-optin-text">${this._t("external_input_partial_hint")}</span>
                  ${this._renderDeviceLink(deviceUrl)}
                </div>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderSectionBody(sectionId: UnitSettingsSectionId, ctx: RenderCtx): TemplateResult {
    switch (sectionId) {
      case "keypad":
        return this._renderKeypadBody(ctx);
      case "programs":
        return this._renderProgramsBody(ctx);
      case "cross_air":
        return this._renderCrossAirBody(ctx);
      case "standby":
        return this._renderStandbyBody(ctx);
      case "sensors":
        return this._renderSensorsBody(ctx);
      case "external_input":
        return this._renderExternalInputBody(ctx);
    }
  }

  private _renderFlatSection(
    sectionId: UnitSettingsSectionId,
    data: UnitSettingsPayload,
    applied: Readonly<Record<string, SettingDraftValue>>,
    dirtyKeySet: ReadonlySet<string>,
    invalidKeys: ReadonlySet<string>,
    alertId: string,
  ): TemplateResult {
    const expanded = this._expandedSections.has(sectionId);
    const bodyId =
      sectionId === "external_input" ? `${this._uid}-ext-body` : `${this._uid}-${sectionId}-body`;
    const keys = sectionSettingKeys(data, sectionId);
    const dirtyCount = keys.filter((k) => dirtyKeySet.has(k)).length;
    const hasInvalid = keys.some((k) => invalidKeys.has(k));
    const worstWriteIssue = this._worstSectionWriteIssue(data, keys);
    const summary = this._sectionSummary(sectionId, data, applied);

    return html`
      <div class="us-flat-section" data-section-wrap=${sectionId}>
        <button
          type="button"
          class="us-disclosure-btn ${hasInvalid ? "is-invalid" : dirtyCount > 0 ? "is-dirty" : ""}"
          data-section=${sectionId}
          aria-expanded=${expanded ? "true" : "false"}
          aria-controls=${expanded ? bodyId : nothing}
          @click=${() => this._toggleSection(sectionId)}
        >
          <span class="us-disclosure-lead">
            <ha-icon
              class="us-section-icon"
              icon=${_SECTION_ICONS[sectionId]}
              aria-hidden="true"
            ></ha-icon>
            <span class="us-disclosure-text">
              <span class="us-disclosure-title-row">
                <span class="us-disclosure-title">${this._t(this._sectionTitleKey(sectionId, data))}</span>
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
                          <span class="mv-sr-only">${this._common(worstWriteIssue)}</span>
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
                      ${this._t("unsaved_count", { count: dirtyCount })}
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
                  ${this._renderSectionBody(sectionId, {
                    data,
                    applied,
                    dirtyKeySet,
                    invalidKeys,
                    alertId,
                  })}
                </div>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderDisabledExternalFootnote(
    data: UnitSettingsPayload,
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

  private _renderCopyPanel(data: UnitSettingsPayload): TemplateResult | typeof nothing {
    if (!this._copyOpen || !data.can_manage || data.copy_targets.length === 0) return nothing;
    const groupOpts = availableCopyGroupOptions(data);
    const availableTargetKeys = data.copy_targets.filter((t) => t.available).map((t) => t.key);
    const selectedTargetCount = availableTargetKeys.filter((k) => this._copyTargets.has(k)).length;
    const canApply =
      selectedTargetCount > 0 &&
      (groupOpts.length === 0 || groupOpts.some((opt) => this._copyGroupIds.has(opt.id)));

    return html`
      <div class="us-copy-panel" role="region" aria-label=${this._t("copy_panel_title")}>
        <div class="us-copy-head">
          <span class="us-copy-title">${this._t("copy_panel_title")}</span>
          <button
            type="button"
            class="mv-chip us-copy-chip"
            ?disabled=${this._copying}
            @click=${() => this._toggleCopyPanel(data)}
          >
            ${this._common("close")}
          </button>
        </div>

        <div class="us-copy-subhead">
          <span>${this._t("copy_select_targets")}</span>
          <button
            type="button"
            class="mv-chip us-copy-chip"
            ?disabled=${this._copying || availableTargetKeys.length === 0}
            @click=${() => this._toggleSelectAllCopyTargets(data)}
          >
            ${this._t("copy_select_all")}
          </button>
        </div>

        <div class="us-copy-chips">
          ${data.copy_targets.map((target) => {
            const selected = this._copyTargets.has(target.key);
            return html`
              <button
                type="button"
                class="mv-chip us-copy-chip ${selected ? "is-selected" : ""}"
                data-copy-target=${target.key}
                aria-pressed=${selected ? "true" : "false"}
                ?disabled=${this._copying || !target.available}
                @click=${() => this._toggleCopyTarget(target.key)}
              >
                ${selected ? html`<ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>` : nothing}
                <span>${target.name}</span>
              </button>
            `;
          })}
        </div>

        ${
          groupOpts.length > 0
            ? html`
                <div class="us-copy-chips">
                  ${groupOpts.map((opt) => {
                    const selected = this._copyGroupIds.has(opt.id);
                    const titleKey = this._copyGroupTitleKey(opt.id, data);
                    return html`
                      <button
                        type="button"
                        class="mv-chip us-copy-chip ${selected ? "is-selected" : ""}"
                        data-copy-group=${opt.id}
                        aria-pressed=${selected ? "true" : "false"}
                        ?disabled=${this._copying}
                        @click=${() => this._toggleCopyGroup(opt.id)}
                      >
                        ${selected ? html`<ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>` : nothing}
                        <span>${this._t(titleKey)}</span>
                      </button>
                    `;
                  })}
                </div>
              `
            : nothing
        }

        <div class="us-copy-foot">
          <span class="us-copy-progress" role="status" aria-live="polite">
            ${
              this._copying
                ? this._t("copy_progress", { done: this._copyDone, total: this._copyTotal })
                : ""
            }
          </span>
          <span class="mv-confirm-actions">
            ${
              this._copying
                ? html`
                    <button
                      type="button"
                      class="mv-btn-secondary"
                      data-copy-cancel
                      @click=${this._cancelCopy}
                    >
                      ${this._t("copy_cancel_btn")}
                    </button>
                  `
                : html`
                    <button
                      type="button"
                      class="mv-btn-primary"
                      data-copy-apply
                      ?disabled=${!this._isEffectiveAvailable(data) || !canApply}
                      @click=${() => void this._runSequentialCopy()}
                    >
                      <ha-icon icon="mdi:content-copy" aria-hidden="true"></ha-icon>
                      <span>
                        ${this._t(
                          selectedTargetCount === 1 ? "copy_apply_btn_one" : "copy_apply_btn",
                          { count: selectedTargetCount },
                        )}
                      </span>
                    </button>
                  `
            }
          </span>
        </div>
      </div>
    `;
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
  ): TemplateResult | typeof nothing {
    const allOpen = sections.length > 0 && sections.every((id) => this._expandedSections.has(id));
    const showSync = data.device_settings_total_count > 0;
    const syncText = this._refreshing
      ? this._t("refreshing")
      : showSync
        ? this._t(
            data.device_settings_synced_count < data.device_settings_total_count
              ? "sync_status_pending"
              : "sync_status_synced",
            {
              synced: data.device_settings_synced_count,
              total: data.device_settings_total_count,
            },
          )
        : "";
    const showRefresh = data.can_manage;
    const showCopy = data.can_manage && data.copy_targets.length > 0;
    const effectiveAvailable = this._isEffectiveAvailable(data);
    if (!syncText && sections.length === 0 && !showRefresh && !showCopy) return nothing;

    return html`
      <div class="us-toolbar">
        ${syncText ? html`<span class="us-sync-status">${syncText}</span>` : nothing}
        <span class="us-toolbar-actions">
          ${
            sections.length > 0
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
                  <button
                    type="button"
                    class="mv-chip us-toolbar-btn ${this._copyOpen ? "is-active" : ""}"
                    data-action="copy"
                    aria-expanded=${this._copyOpen ? "true" : "false"}
                    ?disabled=${!effectiveAvailable || this._copying}
                    @click=${() => this._toggleCopyPanel(data)}
                  >
                    <ha-icon icon="mdi:content-copy" aria-hidden="true"></ha-icon>
                    <span>${this._t("copy_btn")}</span>
                  </button>
                `
              : nothing
          }
        </span>
      </div>
    `;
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
    const hasCurves = resolvedData.supports_humidity_control || resolvedData.supports_co2_control;
    const sensorsExpanded = this._expandedSections.has("sensors");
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

    return html`
      <ha-card>
        ${this._renderHeader(resolvedData)}

        <div class="mv-stack">
          ${renderPostLoadErrorBanner(err, this._common("retry"), this._widget.retry)}
          ${this._renderToolbar(resolvedData, sections)}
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
              : html`
                  <div class="us-flat-list">
                    ${sections.map((sectionId) =>
                      this._renderFlatSection(
                        sectionId,
                        resolvedData,
                        applied,
                        dirtyKeySet,
                        invalidKeys,
                        alertId,
                      ),
                    )}
                  </div>
                `
          }

          ${this._renderDisabledExternalFootnote(resolvedData)}
          ${this._renderCopyPanel(resolvedData)}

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
