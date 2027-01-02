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
 * - Delegated state controllers: `UnitSettingsDraftController` (blur-gated
 *   validation + draft snapshots), `OptimisticWriteTrackerController` (20 s
 *   optimistic overlays + flicker-free 4 s confirmation badges), and shared
 *   `BulkCopyController` (sequential per-target copy with typed result inspection).
 * - Public `DirtyGuard` hooks (`hasUnsavedChanges`, `getDirtySections`,
 *   `discardUnsavedChanges`) plus `mv-embedded-dirty-change` events for the
 *   Settings Workspace.
 */

import { html, nothing, type PropertyValues, type TemplateResult } from "lit";

import "../../components/airflow_slider.ts";
import "../../components/tooltip.ts";
import {
  BulkCopyController,
  formatBulkCopyError,
  inspectCopyDeviceSettingsResponse,
  resolveBulkCopyToast,
} from "../../controllers/bulk_copy.ts";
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
  resolveTemperatureUnit,
} from "../../shared/format.ts";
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
import { UnitSettingsDraftController } from "./unit-settings-draft.ts";
import {
  allSettingFields,
  allSwitchFields,
  availableCopyGroupOptions,
  buildSettingsBatchPayload,
  collectSettingWrites,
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
  parseUnitSettingsSection,
  type SettingDraftValue,
  type SettingValidationIssue,
  TEMPERATURE_MAX_KEY,
  TEMPERATURE_MIN_KEY,
  TEMPERATURE_PROGRAM_KEYS,
  type UnitSettingsCardConfig,
  type UnitSettingsSectionId,
  visibleSectionIds,
} from "./unit-settings-logic.ts";
import {
  renderDisabledExternalFootnote,
  renderUnitSettingsSection,
  renderUnitSettingsSectionBody,
  type UnitSettingsSectionsView,
} from "./unit-settings-sections.ts";
import { UNIT_SETTINGS_STYLES } from "./unit-settings-styles.ts";
import { OptimisticWriteTrackerController } from "./unit-settings-write-tracker.ts";

let _cardInstanceCounter = 0;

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
    _expandedSections: { state: true },
    _saving: { state: true },
    _refreshing: { state: true },
    _startingProgram: { state: true },
    _copyOpen: { state: true },
    _copyTargets: { state: true },
    _copyGroupIds: { state: true },
    _actionError: { state: true },
    _cardWidth: { state: true },
  };

  private readonly _uid = `us${++_cardInstanceCounter}`;
  private readonly _draft = new UnitSettingsDraftController(this);
  private readonly _writeTracker = new OptimisticWriteTrackerController(this);
  private readonly _bulkCopy = new BulkCopyController(this);
  private readonly _escape: EscapeController;
  private readonly _outsidePointer: OutsidePointerController;
  private readonly _popoutPosition: PopoutPositionController;
  private readonly _unitSync: DeviceConfigUnitSyncController;
  private _sectionsUserToggled = false;
  private _lastDefaultExpandCurves: boolean | undefined;
  private _lastUnitKey: string | null = null;
  private _lastNotifiedDirtySig = "";
  private _saveGen = 0;
  private _refreshGen = 0;

  declare private _expandedSections: ReadonlySet<UnitSettingsSectionId>;
  declare private _saving: boolean;
  declare private _refreshing: boolean;
  declare private _startingProgram: string | null;
  declare private _copyOpen: boolean;
  declare private _copyTargets: ReadonlySet<string>;
  declare private _copyGroupIds: ReadonlySet<string>;
  declare private _actionError: string | null;
  declare private _cardWidth: number;

  constructor() {
    super({
      subscribeType: WS_COMMANDS.subscribeUnitSettings,
      fallbackType: WS_COMMANDS.unitSettings,
      initialConfig: {},
    });
    this._expandedSections = new Set();
    this._saving = false;
    this._refreshing = false;
    this._startingProgram = null;
    this._copyOpen = false;
    this._copyTargets = new Set();
    this._copyGroupIds = new Set();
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
      isBlocked: () => this.hasUnsavedChanges(),
      onUnitChanged: () => {
        this._cancelTransientState(true);
        this._widget.resetForConfig(true);
      },
    });
  }

  /** Return true when local unsaved edits, an active save, or a bulk copy is in flight. */
  public hasUnsavedChanges(): boolean {
    return (
      this._draft.hasUnsavedChanges(this._widget.data, this._writeTracker.appliedValues()) ||
      this._bulkCopy.running ||
      this._saving
    );
  }

  /** Return section IDs currently holding unsaved edits. */
  public getDirtySections(): readonly UnitSettingsSectionId[] {
    const data = this._widget.data;
    if (!data?.found) return [];
    return this._draft.dirtySections(data, this._writeTracker.appliedValues());
  }

  /** Discard all local unsaved edits (invoked by Settings Workspace DirtyGuard). */
  public discardUnsavedChanges(): void {
    this._draft.discardAll();
    this._actionError = null;
    this._notifyDirtyStateIfChanged();
  }

  private _notifyDirtyStateIfChanged(): void {
    const dirty = this.hasUnsavedChanges();
    const dirtySections = this.getDirtySections();
    const sig = `${dirty ? "1" : "0"}:${dirtySections.join(",")}`;
    if (sig === this._lastNotifiedDirtySig) return;
    this._lastNotifiedDirtySig = sig;
    this.dispatchEvent(
      new CustomEvent("mv-embedded-dirty-change", {
        detail: { dirty, dirtySections, unitKey: this._widget.data?.unit_key ?? null },
        bubbles: true,
        composed: true,
      }),
    );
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
      this._bulkCopy.reset();
      this._draft.discardAll();
      this._copyOpen = false;
      this._actionError = null;
    }
    this._writeTracker.syncFromPayload(payload);

    // Auto-close copy panel when no copy targets remain (unless a copy run is in progress).
    if (payload.copy_targets.length === 0 && !this._bulkCopy.running && this._copyOpen) {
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

  private _defaultExpandedSections(expandCurves: boolean): ReadonlySet<UnitSettingsSectionId> {
    return expandCurves ? new Set<UnitSettingsSectionId>(["sensors"]) : new Set();
  }

  private _cancelTransientState(clearDrafts: boolean): void {
    this._saveGen += 1;
    this._refreshGen += 1;
    this._bulkCopy.reset();
    this._saving = false;
    this._refreshing = false;
    this._startingProgram = null;
    this._writeTracker.clearTimers(clearDrafts);
    if (clearDrafts) {
      this._draft.discardAll();
      this._actionError = null;
      this._copyOpen = false;
      this._copyTargets = new Set();
      this._copyGroupIds = new Set();
      this._sectionsUserToggled = false;
      this._expandedSections = this._defaultExpandedSections(
        Boolean(this._config.default_expand_curves),
      );
      this._lastUnitKey = null;
    } else {
      this._draft.clearTransientEditing();
    }
  }

  private _syncCopyEscape(): void {
    const canEsc = this._copyOpen && !this._bulkCopy.running;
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
    if (this._config.hide_toolbar_actions === true) {
      this.dispatchEvent(new CustomEvent("mv-copy-close", { bubbles: true, composed: true }));
    } else if (restoreFocus) {
      const btn = this.shadowRoot?.querySelector<HTMLButtonElement>('button[data-action="copy"]');
      btn?.focus();
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this._outsidePointer.sync(
      this._copyOpen && !this._bulkCopy.running,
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
    this._notifyDirtyStateIfChanged();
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

  private _formatInputValue(field: SettingFieldPayload, value: number | null): string {
    if (value === null) return "";
    if (isDecimalSettingField(field)) {
      return formatDecimal(value, 1, this._lang());
    }
    return String(value);
  }

  private _onStep(field: SettingFieldPayload, direction: -1 | 1): void {
    this._actionError = null;
    this._draft.step(field, direction, this._writeTracker.appliedValues());
  }

  private _onQuickChip(field: SettingFieldPayload, value: number): void {
    this._actionError = null;
    this._draft.applyQuickChip(field, value, this._writeTracker.appliedValues());
  }

  private _onSliderPreview(field: SettingFieldPayload, ev: CustomEvent<{ value: number }>): void {
    this._actionError = null;
    this._draft.sliderPreview(field, ev.detail.value, this._writeTracker.appliedValues());
  }

  private _onSliderCommit(field: SettingFieldPayload, ev: CustomEvent<{ value: number }>): void {
    this._actionError = null;
    this._draft.sliderCommit(field, ev.detail.value, this._writeTracker.appliedValues());
  }

  private _onSliderCancel(field: SettingFieldPayload): void {
    this._draft.sliderCancel(field);
  }

  private _onSwitchToggle(field: SwitchSettingFieldPayload): void {
    this._actionError = null;
    this._draft.toggleSwitch(field, this._writeTracker.appliedValues());
  }

  private _onNumberTyping(field: SettingFieldPayload, ev: Event): void {
    if (this._saving || !(ev.currentTarget instanceof HTMLInputElement)) return;
    this._actionError = null;
    this._draft.handleNumberTyping(field, ev.currentTarget, this._writeTracker.appliedValues());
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
      this._draft.commitNumberInput(
        field,
        ev.currentTarget,
        this._writeTracker.appliedValues(),
        (f, v) => this._formatInputValue(f, v),
      );
      return;
    }
    if (
      ev.key === "Escape" &&
      this._draft.revertNumberEscape(
        field,
        ev.currentTarget,
        this._writeTracker.appliedValues(),
        (f, v) => this._formatInputValue(f, v),
      )
    ) {
      ev.preventDefault();
      ev.stopPropagation();
    }
  }

  private _onNumberBlur(field: SettingFieldPayload, ev: Event): void {
    if (!Object.hasOwn(this._draft.editingRaw, field.key)) return;
    this._draft.commitNumberInput(
      field,
      ev.currentTarget as HTMLInputElement,
      this._writeTracker.appliedValues(),
      (f, v) => this._formatInputValue(f, v),
    );
  }

  private _onNumberInput(field: SettingFieldPayload, ev: Event): void {
    this._draft.commitNumberInput(
      field,
      ev.currentTarget as HTMLInputElement,
      this._writeTracker.appliedValues(),
      (f, v) => this._formatInputValue(f, v),
    );
  }

  private _discardChanges(): void {
    this._draft.discardAll();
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
      return f ? effectiveSettingValue(f, this._draft.drafts, applied) : null;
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
        if (keypadSw && effectiveSwitchValue(keypadSw, this._draft.drafts, applied) === false) {
          return `${base} · ${this._t("summary_keypad_locked")}`;
        }
        return base;
      }
      case "programs": {
        let count = 0;
        if (hasAnyDeviceKey(data, INTERVAL_KEYS)) count += 1;
        if (hasAnyDeviceKey(data, TEMPERATURE_PROGRAM_KEYS)) count += 1;
        if (hasAnyDeviceKey(data, NIGHT_PROGRAM_KEYS)) count += 1;
        return this._t(count === 1 ? "summary_programs_one" : "summary_programs", { count });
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
          const vocOn = effectiveSwitchValue(vocSw, this._draft.drafts, applied);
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
      this._draft.invalidRawKeys.size > 0 ||
      this._draft.hasIncompleteRawEdit()
    ) {
      return;
    }

    this._draft.markSubmitAttempted();
    const applied = this._writeTracker.appliedValues();
    this._draft.flushPendingRaw(data, applied);

    const writes = collectSettingWrites(data, this._draft.drafts, applied);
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
    this._writeTracker.beginBatchSave(writes.map((w) => w.key));

    try {
      await hass.callWS(msg);
      if (saveGen !== this._saveGen || !this.isConnected) return;

      this._draft.removeDraftKeys(writes.map((w) => w.key));
      this._writeTracker.recordSavedWrites(writes, preValues, preDataRef, this._widget.data);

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
        this._writeTracker.finishBatchSave();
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
      this._bulkCopy.running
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
    if (!nextOpen) {
      this._closeCopyPanel(true);
      return;
    }
    this._copyOpen = true;
    if (this._copyGroupIds.size === 0) {
      this._copyGroupIds = new Set(availableCopyGroupOptions(data).map((opt) => opt.id));
    }
    focusShadowElement(this, [
      ".us-copy-panel button[data-copy-target]:not(:disabled)",
      ".us-copy-panel button:not(:disabled)",
      ".us-copy-close",
    ]);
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
    this._bulkCopy.cancel();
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
      this._bulkCopy.running ||
      this._draft.hasUnsavedChanges(data, this._writeTracker.appliedValues())
    ) {
      return;
    }

    const targets = data.copy_targets.filter((t) => t.available && this._copyTargets.has(t.key));
    if (targets.length === 0) return;

    const groupOpts = availableCopyGroupOptions(data);
    const selectedBackendGroups: DeviceSettingGroupName[] = [];
    for (const opt of groupOpts) {
      if (this._copyGroupIds.has(opt.id)) {
        selectedBackendGroups.push(...opt.backendGroups);
      }
    }

    const sourceUnit = data.unit_key;
    const entryId = data.entry_id;
    this._actionError = null;

    const result = await this._bulkCopy.run(targets, async (target) => {
      if (!this._widget.data?.can_manage || !this.isConnected) {
        return {
          aborted: false,
          copiedCount: 0,
          clampedCount: 0,
          unsupportedCount: 0,
          skippedCount: 0,
          warningCount: 0,
          error: null,
          cancelledMidStep: true,
        };
      }
      const activeHass = this._widget.hass;
      if (!activeHass) {
        return {
          aborted: false,
          copiedCount: 0,
          clampedCount: 0,
          unsupportedCount: 0,
          skippedCount: 0,
          warningCount: 0,
          error: null,
          cancelledMidStep: true,
        };
      }
      const msg: { type: string; [key: string]: unknown } = {
        type: WS_COMMANDS.copyDeviceSettings,
        source_unit: sourceUnit,
        target_units: [target.key],
        language: this._lang(),
      };
      if (selectedBackendGroups.length > 0) {
        msg.groups = selectedBackendGroups;
      }
      if (entryId) msg.entry_id = entryId;
      const resp = await activeHass.callWS<unknown>(msg);
      return inspectCopyDeviceSettingsResponse(resp);
    });

    if (result.outcome === "reset" || !this.isConnected) return;

    if (result.outcome === "error") {
      this._actionError = formatBulkCopyError(result, this._lang());
      return;
    }

    const toast = resolveBulkCopyToast(result, this._lang(), {
      success: (count) =>
        this._t(count === 1 ? "copy_toast_done_one" : "copy_toast_done", { count }),
      cancelled: (done, total) => this._t("copy_toast_cancelled", { done, total }),
    });
    if (result.outcome === "success" || result.outcome === "partial_warnings") {
      this._closeCopyPanel(false);
    }
    if (toast) {
      showToast(toast.message, { host: this, kind: toast.kind });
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
      imperialTemp: resolveTemperatureUnit(this._widget.hass) === "°F",
      drafts: this._draft.drafts,
      editingRaw: this._draft.editingRaw,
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
      isConfirmedVisible: (key) => this._writeTracker.isConfirmedVisible(key),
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
    hasUnsavedChanges: boolean,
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
      copying: this._bulkCopy.running,
      cancelling: this._bulkCopy.cancelling,
      hasUnsavedChanges,
      copyTargets: this._copyTargets,
      copyGroupIds: this._copyGroupIds,
      copyDone: this._bulkCopy.currentStep,
      copyTotal: this._bulkCopy.total,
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
                              ?disabled=${!effectiveAvailable || this._bulkCopy.running}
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
            <span>
              ${this._t(dirtyCount === 1 ? "save_changes_count_one" : "save_changes_count", {
                count: dirtyCount,
              })}
            </span>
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

    const applied = this._writeTracker.appliedValues();
    const dirtyKeys = this._draft.dirtyKeys(resolvedData, applied);
    const dirtyKeySet = new Set(dirtyKeys);
    const { strictIssues, visibleIssues } = this._draft.computeValidation(resolvedData, applied);

    const invalidKeys = new Set<string>();
    for (const issue of visibleIssues) {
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
      strictIssues.length === 0 &&
      !this._draft.hasIncompleteRawEdit() &&
      dirtyKeys.every((key) => {
        const nf = findField(resolvedData, key);
        if (nf) return isSettingFieldWritable(resolvedData, nf, this._draft.drafts, applied);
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

    const hasUnsaved = this._draft.hasUnsavedChanges(resolvedData, applied);

    return html`
      <ha-card>
        ${this._renderHeader(resolvedData)}

        <div class="mv-stack">
          ${renderPostLoadErrorBanner(err, this._common("retry"), this._widget.retry)}
          ${this._renderToolbar(resolvedData, sections, activeSection !== null, hasUnsaved)}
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
            class="mv-live-region mv-alert-stack${visibleIssues.length > 0 ? "" : " is-empty"}"
            role="alert"
            aria-live="assertive"
            aria-atomic="true"
          >
            ${visibleIssues.map((issue) =>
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
            content: this._renderSaveBar(dirtyKeys.length, visibleIssues.length > 0, canSave),
          })}
        </div>
      </ha-card>
    `;
  }
}
