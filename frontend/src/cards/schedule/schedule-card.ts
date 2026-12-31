/**
 * Unified 24 h Weekly Schedule Editor Card (`custom:meltem-schedule-card`).
 *
 * Renders an autonomous on-device weekly ventilation schedule with:
 * - Circular calendar badge, count subtitle, and household-accessible
 *   `switch.time_program` master toggle,
 * - Unified 7-day 24 h weekly timeline (`Mon–Sun`, `role="tablist"` with
 *   vertical roving tabindex + `role="tabpanel"`), pre-selecting HA's server
 *   `today_day_of_week` and showing diagonally hatched overnight carry-over,
 * - Immediate detail pane below the timeline with quick `+ Add for <Day>`
 *   and quiet `Show all N` toggle,
 * - Admin-only inline Add/Edit form with `<mv-airflow-slider>` (nominal
 *   `0..100` step `10` across all profiles), real-time client validation,
 *   optimistic-concurrency `expected_day/hour/minute` guards, 2-step Clear All
 *   confirmation, and sequential per-target Copy with live progress & Cancel,
 * - Event-coordinated sibling synchronization (`sync_selected_unit`) with
 *   dirty-draft `preventDefault()` protection.
 */

import { html, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";

import "../../components/airflow_slider.ts";
import { ConfirmActionController } from "../../controllers/confirm_action.ts";
import { EscapeController } from "../../controllers/escape.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N } from "../../generated/i18n/common.ts";
import { SCHEDULE_CARD_I18N } from "../../generated/i18n/schedule.ts";
import type {
  ScheduleModeKind,
  ScheduleSwitchPointPayload,
  UnitSchedulePayload,
} from "../../generated/ws_types.ts";
import { formatAirflow } from "../../shared/format.ts";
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
  MV_DIVIDER_LIST_STYLES,
  MV_SELECT_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import { showToast } from "../../toast.ts";
import type { HassWebSocketMessage } from "../../types.ts";
import {
  type ConfigResetAction,
  cleanConfigString,
  cleanOptionalBoolean,
  MeltemWidgetCard,
} from "../base_card.ts";
import {
  renderAlertRow,
  renderCardChromeState,
  renderCardHeader,
  renderDismissibleErrorBox,
  renderEmptyState,
  renderEntityChip,
  renderLiveRegion,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { cardMeta } from "../meta.ts";
import {
  buildEntityWatchKey,
  callHaService,
  computeWriteStatusBadge,
  focusShadowElement,
  handleRovingTabKeydown,
  normalizeTargetRef,
  resolveCardLabels,
  resolveCardLang,
  tCard,
} from "../shared.ts";
import {
  buildDayAccessibleSummary,
  buildDayTimelineSegments,
  buildDeleteSchedulePayload,
  buildSaveSchedulePayload,
  copyTargetIncompatibleLabels,
  createAddDraft,
  createEditDraft,
  findCarryOverPoint,
  formatScheduleModeShort,
  formatScheduleModeSummary,
  formatScheduleTime,
  normalizeWeekday,
  pointsForDay,
  SCHEDULE_AIRFLOW_MAX,
  SCHEDULE_AIRFLOW_STEP,
  SCHEDULE_MANUAL_AIRFLOW_MIN,
  type ScheduleCardConfig,
  type ScheduleDraft,
  type ScheduleSegmentTone,
  scheduleModeTone,
  sortSchedulePoints,
  validateScheduleDraft,
  WEEKDAY_INDICES,
  type WeekdayIndex,
  weekdayFullLabel,
  weekdayShortLabel,
} from "./schedule-logic.ts";
import { SCHEDULE_STYLES } from "./schedule-styles.ts";

let _scheduleInstanceCounter = 0;

const _WEEKDAYS_PRESET: readonly WeekdayIndex[] = [0, 1, 2, 3, 4];
const _WEEKEND_PRESET: readonly WeekdayIndex[] = [5, 6];
const _LEGEND_TONES: ReadonlyArray<
  readonly [
    ScheduleSegmentTone,
    (
      | "mode_off"
      | "mode_low"
      | "mode_medium"
      | "mode_high"
      | "mode_manual"
      | "mode_unbalanced"
      | "mode_automatic"
    ),
  ]
> = [
  ["low", "mode_low"],
  ["medium", "mode_medium"],
  ["high", "mode_high"],
  ["manual", "mode_manual"],
  ["unbalanced", "mode_unbalanced"],
  ["sensor", "mode_automatic"],
  ["off", "mode_off"],
];

export class MeltemScheduleCard extends MeltemWidgetCard<ScheduleCardConfig, UnitSchedulePayload> {
  protected static override _meta = cardMeta("meltem-schedule-card");

  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_ALERT_STYLES,
    MV_BUTTON_STYLES,
    MV_CHIP_STYLES,
    MV_CONFIRM_BAR_STYLES,
    MV_DIVIDER_LIST_STYLES,
    MV_SELECT_STYLES,
    SCHEDULE_STYLES,
  ];

  static override properties = {
    _selectedDay: { state: true },
    _showAll: { state: true },
    _draft: { state: true },
    _saving: { state: true },
    _deletingSlot: { state: true },
    _refreshing: { state: true },
    _clearing: { state: true },
    _togglingMaster: { state: true },
    _copyOpen: { state: true },
    _copyTargets: { state: true },
    _copyRunning: { state: true },
    _copyDone: { state: true },
    _copyTotal: { state: true },
    _actionError: { state: true },
  };

  private readonly _uid = `sc${++_scheduleInstanceCounter}`;
  private readonly _clearConfirm: ConfirmActionController<"clear">;
  private readonly _escape: EscapeController;

  private _dayInitialized = false;
  private _lastUnitKey: string | null = null;
  private _syncedUnitKey: string | null = null;
  private _syncedEntryId: string | null = null;
  private _selectUnitWindow: Window | null = null;
  private _copyCancelled = false;
  private _opGen = 0;

  declare private _selectedDay: WeekdayIndex;
  declare private _showAll: boolean;
  declare private _draft: ScheduleDraft | null;
  declare private _saving: boolean;
  declare private _deletingSlot: number | null;
  declare private _refreshing: boolean;
  declare private _clearing: boolean;
  declare private _togglingMaster: boolean;
  declare private _copyOpen: boolean;
  declare private _copyTargets: ReadonlySet<string>;
  declare private _copyRunning: boolean;
  declare private _copyDone: number;
  declare private _copyTotal: number;
  declare private _actionError: string | null;

  constructor() {
    super({
      subscribeType: WS_COMMANDS.subscribeUnitSchedule,
      fallbackType: WS_COMMANDS.unitSchedule,
      initialConfig: {},
    });
    this._selectedDay = 0;
    this._showAll = false;
    this._draft = null;
    this._saving = false;
    this._deletingSlot = null;
    this._refreshing = false;
    this._clearing = false;
    this._togglingMaster = false;
    this._copyOpen = false;
    this._copyTargets = new Set();
    this._copyRunning = false;
    this._copyDone = 0;
    this._copyTotal = 0;
    this._actionError = null;

    this._clearConfirm = new ConfirmActionController<"clear">(this, {
      isBusy: () => this._clearing,
    });
    this._escape = new EscapeController(this);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this._syncUnitSelectionListener();
  }

  override disconnectedCallback(): void {
    this._detachUnitSelectionListener();
    this._opGen += 1;
    this._copyCancelled = true;
    this._clearConfirm.reset();
    super.disconnectedCallback();
  }

  protected override _normalizeConfig(raw: Record<string, unknown>): ScheduleCardConfig {
    return {
      type: cleanConfigString(raw.type),
      unit: normalizeTargetRef(raw.unit),
      entity: normalizeTargetRef(raw.entity),
      entry_id: cleanConfigString(raw.entry_id),
      show_header: cleanOptionalBoolean(raw.show_header),
      show_unit_badge: cleanOptionalBoolean(raw.show_unit_badge),
      show_profile_badge: cleanOptionalBoolean(raw.show_profile_badge),
      sync_selected_unit: cleanOptionalBoolean(raw.sync_selected_unit),
      language: cleanConfigString(raw.language),
    };
  }

  private _isTargetConfigChanged(
    prevConfig: ScheduleCardConfig,
    nextConfig: ScheduleCardConfig,
  ): boolean {
    return (
      prevConfig.unit !== nextConfig.unit ||
      prevConfig.entity !== nextConfig.entity ||
      prevConfig.entry_id !== nextConfig.entry_id ||
      (!nextConfig.sync_selected_unit && this._syncedUnitKey !== null)
    );
  }

  protected override _configResetAction(
    prevConfig: ScheduleCardConfig,
    nextConfig: ScheduleCardConfig,
    hadConfig: boolean,
  ): ConfigResetAction {
    if (!hadConfig) return "none";
    if (this._isTargetConfigChanged(prevConfig, nextConfig)) {
      return "clear";
    }
    return super._configResetAction(prevConfig, nextConfig, hadConfig);
  }

  protected override _onConfigChanged(
    prevConfig: ScheduleCardConfig,
    nextConfig: ScheduleCardConfig,
    hadConfig: boolean,
  ): void {
    if (hadConfig && this._isTargetConfigChanged(prevConfig, nextConfig)) {
      this._syncedUnitKey = null;
      this._syncedEntryId = null;
      this._resetUnitTransientState();
    }
    const prevWin = this._selectUnitWindow;
    this._syncUnitSelectionListener();
    if (
      prevWin &&
      this._selectUnitWindow === prevWin &&
      prevConfig.entry_id !== nextConfig.entry_id
    ) {
      prevWin.dispatchEvent(new CustomEvent(DEVICE_CONFIG_SIBLING_READY_EVENT));
    }
  }

  protected override _wsParams(): Record<string, unknown> {
    const params: Record<string, unknown> = {
      language: resolveCardLang(this._widget.hass, this._config.language),
    };
    const entryId = this._syncedEntryId ?? this._config.entry_id;
    if (entryId) {
      params.entry_id = entryId;
    }
    if (this._config.sync_selected_unit === true && this._syncedUnitKey) {
      params.unit = this._syncedUnitKey;
      return params;
    }
    if (this._config.unit) {
      params.unit = this._config.unit;
    }
    if (this._config.entity) {
      params.entity_id = this._config.entity;
    }
    return params;
  }

  protected override _watchKey(): string {
    const payload = this._widget.data;
    if (!payload?.found) return "";
    return buildEntityWatchKey(this._widget.hass?.states, [payload.time_program_entity_id]);
  }

  protected override _onPayload(payload: UnitSchedulePayload): void {
    if (!payload.found) {
      if (this._lastUnitKey !== null) {
        this._resetUnitTransientState();
        this._lastUnitKey = null;
      }
      return;
    }

    if (this._lastUnitKey !== null && payload.unit_key !== this._lastUnitKey) {
      this._resetUnitTransientState();
    }
    this._lastUnitKey = payload.unit_key;

    if (!this._dayInitialized) {
      this._selectedDay = normalizeWeekday(payload.today_day_of_week);
      this._dayInitialized = true;
    }

    if (!payload.can_manage) {
      this._draft = null;
      this._copyOpen = false;
      this._clearConfirm.close(false);
    }

    if (payload.points.length === 0) {
      this._clearConfirm.reconcile(() => false);
      if (this._copyOpen && !this._copyRunning) {
        this._copyOpen = false;
      }
    }

    // Prune stale copy targets when payload updates.
    if (this._copyTargets.size > 0) {
      const validKeys = new Set(payload.copy_targets.filter((t) => t.available).map((t) => t.key));
      const next = new Set<string>();
      for (const key of this._copyTargets) {
        if (validKeys.has(key)) next.add(key);
      }
      if (next.size !== this._copyTargets.size) {
        this._copyTargets = next;
      }
    }
    this._syncEscape();
  }

  private _isBusy(): boolean {
    return (
      this._saving ||
      this._deletingSlot !== null ||
      this._refreshing ||
      this._clearing ||
      this._copyRunning
    );
  }

  private _resetUnitTransientState(): void {
    this._opGen += 1;
    this._copyCancelled = true;
    this._dayInitialized = false;
    this._showAll = false;
    this._draft = null;
    this._saving = false;
    this._deletingSlot = null;
    this._refreshing = false;
    this._clearing = false;
    this._togglingMaster = false;
    this._copyOpen = false;
    this._copyTargets = new Set();
    this._copyRunning = false;
    this._copyDone = 0;
    this._copyTotal = 0;
    this._actionError = null;
    this._clearConfirm.close(false);
    this._syncEscape();
  }

  private readonly _onSelectUnitEvent = (ev: Event): void => {
    if (this._config.sync_selected_unit !== true || !(ev instanceof CustomEvent)) return;
    const detail = ev.detail as Partial<DeviceConfigSelectUnitDetail> | null | undefined;
    const nextUnit = cleanConfigString(detail?.unitKey);
    if (!nextUnit) return;
    const nextEntryId = cleanConfigString(detail?.entryId) ?? null;
    const ownEntryId =
      this._config.entry_id ?? this._syncedEntryId ?? this._widget.data?.entry_id ?? null;
    if (nextEntryId !== null && ownEntryId !== null && nextEntryId !== ownEntryId) {
      return;
    }
    if (detail) {
      detail.handled = true;
    }

    const currentUnit = this._syncedUnitKey ?? this._widget.data?.unit_key ?? this._config.unit;
    const currentEntryId =
      this._syncedEntryId ?? this._config.entry_id ?? this._widget.data?.entry_id ?? null;
    if (nextUnit === currentUnit && (nextEntryId === null || nextEntryId === currentEntryId)) {
      return;
    }

    const isBlocked = this._draft !== null || this._isBusy();
    if (isBlocked && detail?.force !== true) {
      if (detail) {
        detail.blockedByUnitName ??=
          cleanConfigString(this._widget.data?.name) ?? cleanConfigString(currentUnit) ?? undefined;
      }
      ev.preventDefault();
      return;
    }
    if (detail?.checkOnly === true) {
      return;
    }

    this._resetUnitTransientState();
    this._syncedUnitKey = nextUnit;
    this._syncedEntryId = nextEntryId;
    this._lastUnitKey = null;
    this._widget.resetForConfig(true);
  };

  private _syncUnitSelectionListener(): void {
    const win =
      this.isConnected && this._config.sync_selected_unit === true
        ? (this.ownerDocument?.defaultView ?? window)
        : null;
    if (!win) {
      this._detachUnitSelectionListener();
      return;
    }
    if (this._selectUnitWindow === win) return;
    this._detachUnitSelectionListener();
    win.addEventListener(DEVICE_CONFIG_SELECT_UNIT_EVENT, this._onSelectUnitEvent);
    this._selectUnitWindow = win;
    win.dispatchEvent(new CustomEvent(DEVICE_CONFIG_SIBLING_READY_EVENT));
  }

  private _detachUnitSelectionListener(): void {
    const win = this._selectUnitWindow;
    if (win) {
      this._selectUnitWindow = null;
      win.removeEventListener(DEVICE_CONFIG_SELECT_UNIT_EVENT, this._onSelectUnitEvent);
      win.dispatchEvent(new CustomEvent(DEVICE_CONFIG_SIBLING_READY_EVENT));
    }
  }

  private _syncEscape(): void {
    const canEsc = (this._draft !== null || this._copyOpen) && !this._clearConfirm.isOpen;
    this._escape.sync(canEsc, (ev) => {
      if (this._isBusy()) return;
      ev.preventDefault();
      if (this._draft !== null) {
        this._closeForm(true);
      } else {
        this._closeCopyPanel(true);
      }
    });
  }

  private _selectDay(day: WeekdayIndex, moveFocus = false): void {
    this._selectedDay = day;
    this._showAll = false;
    if (moveFocus) {
      focusShadowElement(this, `#${this._uid}-day-tab-${day}`);
    }
  }

  private _onDayTabKeydown(ev: KeyboardEvent, day: WeekdayIndex): void {
    handleRovingTabKeydown(
      ev,
      WEEKDAY_INDICES,
      day,
      (nextDay) => {
        this._selectDay(nextDay, true);
      },
      { orientation: "vertical", dirElement: this },
    );
  }

  private _openDraft(draft: ScheduleDraft): void {
    this._actionError = null;
    this._copyOpen = false;
    this._clearConfirm.close(false);
    this._draft = draft;
    this._syncEscape();
    focusShadowElement(this, `#${this._uid}-time`);
  }

  private _openAddForm(payload: UnitSchedulePayload, days: readonly WeekdayIndex[]): void {
    this._openDraft(createAddDraft(days, payload.allowed_modes));
  }

  private _openEditForm(point: ScheduleSwitchPointPayload): void {
    this._openDraft(createEditDraft(point));
  }

  private _closeForm(restoreFocus: boolean): void {
    this._draft = null;
    this._syncEscape();
    if (restoreFocus) {
      focusShadowElement(this, [".sc-add-btn", `#${this._uid}-day-tab-${this._selectedDay}`]);
    }
  }

  private _patchDraft(patch: (draft: ScheduleDraft) => ScheduleDraft): void {
    if (this._draft) {
      this._draft = patch(this._draft);
    }
  }

  private _toggleDraftDay(day: WeekdayIndex): void {
    this._patchDraft((draft) => {
      if (draft.editSlot !== null) {
        return { ...draft, days: [day] };
      }
      const next = new Set(draft.days);
      if (next.has(day)) {
        next.delete(day);
      } else {
        next.add(day);
      }
      return {
        ...draft,
        days: Array.from(next).sort((a, b) => a - b),
      };
    });
  }

  private _setDraftDays(days: readonly WeekdayIndex[]): void {
    this._patchDraft((draft) => ({ ...draft, days: [...days] }));
  }

  private _onTimeInput(ev: Event): void {
    const timeText = (ev.target as HTMLInputElement).value;
    this._patchDraft((draft) => ({ ...draft, timeText }));
  }

  private _onModeChange(ev: Event): void {
    const mode = (ev.target as HTMLSelectElement).value as ScheduleModeKind;
    this._patchDraft((draft) => ({ ...draft, mode }));
  }

  private _attachEntryId(
    msg: HassWebSocketMessage,
    entryId: string | null | undefined,
  ): HassWebSocketMessage {
    if (entryId) {
      msg.entry_id = entryId;
    }
    return msg;
  }

  private _isEffectiveAvailable(
    payload: Pick<UnitSchedulePayload, "available" | "gateway_connected">,
  ): boolean {
    return payload.available && payload.gateway_connected !== false;
  }

  private _requireAdminContext(): {
    hass: NonNullable<MeltemScheduleCard["hass"]>;
    payload: UnitSchedulePayload;
    unitKey: string;
  } | null {
    const hass = this._widget.hass;
    const payload = this._widget.data;
    if (
      !hass ||
      !payload?.found ||
      !payload.unit_key ||
      !payload.can_manage ||
      !this._isEffectiveAvailable(payload) ||
      this._isBusy()
    ) {
      return null;
    }
    return { hass, payload, unitKey: payload.unit_key };
  }

  private _updateSliderField(
    field: "manualAirflow" | "supplyAirflow" | "extractAirflow",
    ev: CustomEvent<{ value: number }>,
  ): void {
    const val = ev.detail?.value;
    if (typeof val === "number" && Number.isFinite(val)) {
      this._patchDraft((draft) => ({ ...draft, [field]: val }));
    }
  }

  private async _runCardAction(
    setBusy: (busy: boolean) => void,
    run: () => Promise<void>,
    onSuccess?: (lang: string) => void,
  ): Promise<void> {
    const lang = this._lang();
    const gen = this._opGen;
    setBusy(true);
    this._actionError = null;
    try {
      await run();
      if (gen !== this._opGen || !this.isConnected) return;
      onSuccess?.(lang);
      if (!this._widget.isSubscribed) {
        void this._widget.refresh();
      }
    } catch (err: unknown) {
      if (gen === this._opGen && this.isConnected) {
        this._actionError = extractHaErrorMessage(err, undefined, lang);
      }
    } finally {
      if (gen === this._opGen) {
        setBusy(false);
      }
    }
  }

  private async _onToggleMaster(payload: UnitSchedulePayload): Promise<void> {
    const hass = this._widget.hass;
    const entityId = payload.time_program_entity_id;
    if (!hass || !entityId || !this._isEffectiveAvailable(payload) || this._togglingMaster) return;
    const targetActive = payload.time_program_active !== true;
    await this._runCardAction(
      (busy) => {
        this._togglingMaster = busy;
      },
      () =>
        callHaService(hass, "switch", targetActive ? "turn_on" : "turn_off", {
          entity_id: entityId,
        }),
    );
  }

  private async _onSubmitForm(ev: Event): Promise<void> {
    ev.preventDefault();
    const ctx = this._requireAdminContext();
    const draft = this._draft;
    if (!ctx || !draft) return;

    const lang = this._lang();
    if (validateScheduleDraft(draft, ctx.payload, lang)) return;
    const msg = buildSaveSchedulePayload(draft, ctx.unitKey, ctx.payload.entry_id, lang);
    if (!msg) return;

    await this._runCardAction(
      (busy) => {
        this._saving = busy;
      },
      async () => {
        await ctx.hass.callWS(msg);
      },
      (activeLang) => {
        this._draft = null;
        this._syncEscape();
        showToast(tCard(SCHEDULE_CARD_I18N, activeLang, "toast_saved"), {
          host: this,
          kind: "success",
          lang: activeLang,
        });
      },
    );
  }

  private async _onDeletePoint(point: ScheduleSwitchPointPayload): Promise<void> {
    const ctx = this._requireAdminContext();
    if (!ctx) return;

    const lang = this._lang();
    const msg = buildDeleteSchedulePayload(point, ctx.unitKey, ctx.payload.entry_id, lang);
    await this._runCardAction(
      (busy) => {
        this._deletingSlot = busy ? point.slot : null;
      },
      async () => {
        await ctx.hass.callWS(msg);
      },
      (activeLang) => {
        if (this._draft?.editSlot === point.slot) {
          this._draft = null;
          this._syncEscape();
        }
        showToast(tCard(SCHEDULE_CARD_I18N, activeLang, "toast_deleted"), {
          host: this,
          kind: "success",
          lang: activeLang,
        });
      },
    );
  }

  private async _onRefreshSchedule(): Promise<void> {
    const ctx = this._requireAdminContext();
    if (!ctx) return;

    const lang = this._lang();
    const msg = this._attachEntryId(
      { type: WS_COMMANDS.refreshSchedule, unit: ctx.unitKey, language: lang },
      ctx.payload.entry_id,
    );
    await this._runCardAction(
      (busy) => {
        this._refreshing = busy;
      },
      async () => {
        await ctx.hass.callWS(msg);
      },
      (activeLang) => {
        showToast(tCard(SCHEDULE_CARD_I18N, activeLang, "toast_refreshed"), {
          host: this,
          kind: "info",
          lang: activeLang,
        });
      },
    );
  }

  private _openClearConfirm(): void {
    this._draft = null;
    this._copyOpen = false;
    this._clearConfirm.open("clear", {
      open: ".sc-clear-cancel-btn",
      returnPrimary: ".sc-clear-btn",
      returnFallback: ".sc-add-btn",
    });
    this._syncEscape();
  }

  private async _onConfirmClear(): Promise<void> {
    const ctx = this._requireAdminContext();
    if (!ctx) return;

    const lang = this._lang();
    const msg = this._attachEntryId(
      { type: WS_COMMANDS.clearSchedule, unit: ctx.unitKey, language: lang },
      ctx.payload.entry_id,
    );
    await this._runCardAction(
      (busy) => {
        this._clearing = busy;
      },
      async () => {
        await ctx.hass.callWS(msg);
      },
      (activeLang) => {
        this._clearConfirm.close(false);
        this._draft = null;
        this._showAll = false;
        this._syncEscape();
        showToast(tCard(SCHEDULE_CARD_I18N, activeLang, "toast_cleared"), {
          host: this,
          kind: "success",
          lang: activeLang,
        });
      },
    );
  }

  private _toggleCopyPanel(payload: UnitSchedulePayload): void {
    if (this._copyOpen) {
      this._closeCopyPanel(false);
      return;
    }
    this._actionError = null;
    this._draft = null;
    this._clearConfirm.close(false);
    this._copyTargets = new Set(
      payload.copy_targets.filter((target) => target.available).map((target) => target.key),
    );
    this._copyOpen = true;
    this._syncEscape();
  }

  private _closeCopyPanel(restoreFocus: boolean): void {
    this._copyOpen = false;
    this._syncEscape();
    if (restoreFocus) {
      focusShadowElement(this, [".sc-copy-btn", ".sc-add-btn"]);
    }
  }

  private _toggleCopyTarget(key: string): void {
    const next = new Set(this._copyTargets);
    if (next.has(key)) {
      next.delete(key);
    } else {
      next.add(key);
    }
    this._copyTargets = next;
  }

  private _cancelCopy(): void {
    this._copyCancelled = true;
  }

  private async _onRunCopy(): Promise<void> {
    const ctx = this._requireAdminContext();
    if (!ctx) return;

    const orderedTargets = ctx.payload.copy_targets.filter(
      (target) => target.available && this._copyTargets.has(target.key),
    );
    if (orderedTargets.length === 0) return;

    const lang = this._lang();
    const gen = this._opGen;
    this._copyRunning = true;
    this._copyCancelled = false;
    this._copyDone = 0;
    this._copyTotal = orderedTargets.length;
    this._actionError = null;

    let completed = 0;
    const updatedNames: string[] = [];

    try {
      for (const target of orderedTargets) {
        if (this._copyCancelled || gen !== this._opGen || !this.isConnected) {
          break;
        }
        try {
          await ctx.hass.callWS(
            this._attachEntryId(
              {
                type: WS_COMMANDS.copySchedule,
                source_unit: ctx.unitKey,
                target_units: [target.key],
                language: lang,
              },
              ctx.payload.entry_id,
            ),
          );
          if (gen !== this._opGen || !this.isConnected) return;
          completed += 1;
          updatedNames.push(target.name);
          this._copyDone = completed;
        } catch (err: unknown) {
          if (gen === this._opGen && this.isConnected) {
            const reason = extractHaErrorMessage(err, undefined, lang);
            this._actionError =
              updatedNames.length > 0
                ? tCard(COMMON_UI_I18N, lang, "error_partial_write", {
                    unit: target.name,
                    reason,
                    updated_units: updatedNames.join(", "),
                  })
                : reason;
          }
          return;
        }
      }

      if (gen !== this._opGen || !this.isConnected) return;

      if (this._copyCancelled && completed < orderedTargets.length) {
        showToast(
          tCard(SCHEDULE_CARD_I18N, lang, "toast_copy_cancelled", {
            done: completed,
            total: orderedTargets.length,
          }),
          { host: this, kind: "warning", lang },
        );
      } else {
        this._copyOpen = false;
        this._syncEscape();
        const toastKey = completed === 1 ? "toast_copied_one" : "toast_copied";
        showToast(tCard(SCHEDULE_CARD_I18N, lang, toastKey, { count: completed }), {
          host: this,
          kind: "success",
          lang,
        });
      }
    } finally {
      if (gen === this._opGen) {
        this._copyRunning = false;
        this._copyCancelled = false;
      }
    }
  }

  private _renderHeader(
    payload: UnitSchedulePayload,
    lang: string,
  ): TemplateResult | typeof nothing {
    if (this._config.show_header === false) return nothing;

    const labels = resolveCardLabels(SCHEDULE_CARD_I18N, lang);
    const common = resolveCardLabels(COMMON_UI_I18N, lang);
    const active = payload.time_program_active === true;
    const gatewayOffline = payload.gateway_connected === false;
    const effectiveAvailable = this._isEffectiveAvailable(payload);
    const isInitializing = !payload.available && payload.initializing === true && !gatewayOffline;
    const canToggle =
      effectiveAvailable && Boolean(payload.time_program_entity_id) && !this._togglingMaster;
    const writeBadge = computeWriteStatusBadge(payload.time_program_write_status, null, common);

    const suffixChips: TemplateResult[] = [];
    if (this._config.show_unit_badge !== false && payload.name) {
      suffixChips.push(
        renderEntityChip(this, {
          label: payload.name,
          compact: true,
          muted: true,
        }),
      );
    }
    if (this._config.show_profile_badge === true && payload.profile_label) {
      suffixChips.push(
        renderEntityChip(this, {
          label: payload.profile_label,
          compact: true,
          muted: true,
        }),
      );
    }

    const offlineChip = !effectiveAvailable
      ? gatewayOffline
        ? html`
            <span class="mv-chip is-compact is-muted" title=${labels.gateway_offline}>
              <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
              <span>${common.gateway_offline}</span>
            </span>
          `
        : isInitializing
          ? html`
              <span class="mv-chip is-compact is-muted" title=${common.initializing_detail}>
                <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                <span>${common.initializing}</span>
              </span>
            `
          : html`
              <span class="mv-chip is-compact is-warn" title=${labels.unit_offline}>
                <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
                <span>${common.unavailable}</span>
              </span>
            `
      : nothing;

    const trailing = html`
      <div class="sc-header-trailing">
        ${offlineChip}
        ${
          writeBadge
            ? renderEntityChip(this, {
                icon: writeBadge.icon,
                label: writeBadge.label,
                tone: writeBadge.tone,
                compact: true,
              })
            : nothing
        }
        <span class="sc-master-label" aria-hidden="true">
          ${active ? labels.status_active : labels.status_inactive}
        </span>
        <button
          type="button"
          role="switch"
          class="sc-switch"
          aria-checked=${active ? "true" : "false"}
          aria-label=${labels.toggle_aria}
          aria-busy=${this._togglingMaster ? "true" : nothing}
          ?disabled=${!canToggle}
          @click=${() => void this._onToggleMaster(payload)}
        >
          <span class="sc-switch-thumb" aria-hidden="true"></span>
        </button>
      </div>
    `;

    return renderCardHeader({
      icon: "mdi:calendar-clock",
      badgeTone: !effectiveAvailable
        ? gatewayOffline || isInitializing
          ? "off"
          : "warn"
        : active
          ? "ok"
          : "off",
      title: labels.title,
      titleSuffix: suffixChips.length > 0 ? html`${suffixChips}` : nothing,
      trailing,
    });
  }

  private _renderAdminActions(
    payload: UnitSchedulePayload,
    pointCount: number,
    lang: string,
  ): TemplateResult | typeof nothing {
    const labels = resolveCardLabels(SCHEDULE_CARD_I18N, lang);
    const common = resolveCardLabels(COMMON_UI_I18N, lang);

    if (!payload.can_manage) {
      return html`<p class="sc-readonly-note">${labels.readonly_admin_hint}</p>`;
    }

    const busy = this._isBusy();
    const effectiveAvailable = this._isEffectiveAvailable(payload);
    const canAdd = effectiveAvailable && pointCount < payload.max_slots && !busy;
    const canCopy =
      effectiveAvailable && pointCount > 0 && payload.copy_targets.length > 0 && !busy;
    const canRefresh = effectiveAvailable && !busy;
    const canClear = effectiveAvailable && pointCount > 0 && !busy;

    return html`
      <div class="sc-actions">
        <button
          type="button"
          class="mv-btn-primary sc-add-btn"
          ?disabled=${!canAdd}
          @click=${() => this._openAddForm(payload, [this._selectedDay])}
        >
          <ha-icon icon="mdi:plus" aria-hidden="true"></ha-icon>
          <span>${labels.btn_add}</span>
        </button>
        <button
          type="button"
          class="mv-btn-secondary sc-copy-btn ${this._copyOpen ? "is-active" : ""}"
          aria-pressed=${this._copyOpen ? "true" : "false"}
          ?disabled=${!canCopy}
          @click=${() => this._toggleCopyPanel(payload)}
        >
          <ha-icon icon="mdi:content-copy" aria-hidden="true"></ha-icon>
          <span>${labels.btn_copy}</span>
        </button>
        <button
          type="button"
          class="mv-btn-secondary"
          aria-busy=${this._refreshing ? "true" : nothing}
          ?disabled=${!canRefresh}
          @click=${() => void this._onRefreshSchedule()}
        >
          <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
          <span>${this._refreshing ? common.syncing : labels.btn_refresh}</span>
        </button>
        ${
          pointCount > 0
            ? html`
                <button
                  type="button"
                  class="mv-btn-secondary is-danger sc-clear-btn"
                  ?disabled=${!canClear}
                  @click=${() => this._openClearConfirm()}
                >
                  <ha-icon icon="mdi:trash-can-outline" aria-hidden="true"></ha-icon>
                  <span>${labels.btn_clear_all}</span>
                </button>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderClearConfirmBar(
    payload: UnitSchedulePayload,
    pointCount: number,
    lang: string,
  ): TemplateResult | typeof nothing {
    if (!this._clearConfirm.is("clear")) return nothing;
    const labels = resolveCardLabels(SCHEDULE_CARD_I18N, lang);
    const common = resolveCardLabels(COMMON_UI_I18N, lang);
    const prompt = tCard(SCHEDULE_CARD_I18N, lang, "clear_confirm_prompt", {
      count: pointCount,
      unit: payload.name,
    });
    return html`
      <div
        class="mv-confirm-bar is-danger"
        role="region"
        aria-label=${labels.btn_clear_all}
        @keydown=${this._clearConfirm.handleKeydown}
      >
        <span>${prompt}</span>
        <div class="mv-confirm-actions">
          <button
            type="button"
            class="mv-btn-secondary sc-clear-cancel-btn"
            ?disabled=${this._clearing}
            @click=${this._clearConfirm.cancel}
          >
            <span>${common.cancel}</span>
          </button>
          <button
            type="button"
            class="mv-btn-primary"
            aria-busy=${this._clearing ? "true" : nothing}
            ?disabled=${this._clearing || !this._isEffectiveAvailable(payload)}
            @click=${() => void this._onConfirmClear()}
          >
            <span>${labels.clear_confirm_btn}</span>
          </button>
        </div>
      </div>
    `;
  }

  private _renderCopyPanel(
    payload: UnitSchedulePayload,
    lang: string,
  ): TemplateResult | typeof nothing {
    if (!this._copyOpen || !payload.can_manage) return nothing;
    const labels = resolveCardLabels(SCHEDULE_CARD_I18N, lang);
    const common = resolveCardLabels(COMMON_UI_I18N, lang);

    const selectedTargets = payload.copy_targets.filter(
      (target) => target.available && this._copyTargets.has(target.key),
    );
    const warningTargets = selectedTargets.filter((target) => target.incompatible_modes.length > 0);
    const applyLabel =
      selectedTargets.length === 1
        ? labels.copy_apply_btn_one
        : tCard(SCHEDULE_CARD_I18N, lang, "copy_apply_btn", {
            count: selectedTargets.length,
          });

    return html`
      <div class="sc-copy-panel" role="region" aria-labelledby="${this._uid}-copy-title">
        <div class="sc-panel-head">
          <h3 id="${this._uid}-copy-title" class="sc-panel-title">${labels.copy_panel_title}</h3>
          <button
            type="button"
            class="mv-chip"
            ?disabled=${this._copyRunning}
            @click=${() => this._closeCopyPanel(true)}
          >
            <span>${common.close}</span>
          </button>
        </div>

        <div class="sc-chip-row">
          ${payload.copy_targets.map((target) => {
            const selected = this._copyTargets.has(target.key);
            return html`
              <button
                type="button"
                class="mv-chip ${selected ? "is-active" : ""}"
                aria-pressed=${selected ? "true" : "false"}
                ?disabled=${!target.available || this._copyRunning}
                @click=${() => this._toggleCopyTarget(target.key)}
              >
                ${
                  selected ? html`<ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>` : nothing
                }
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
          this._copyRunning
            ? html`
                <div class="sc-copy-progress" role="status" aria-live="polite">
                  <span>
                    ${tCard(SCHEDULE_CARD_I18N, lang, "copy_progress", {
                      done: Math.min(this._copyDone + 1, this._copyTotal),
                      total: this._copyTotal,
                    })}
                  </span>
                  <button
                    type="button"
                    class="mv-btn-secondary"
                    @click=${() => this._cancelCopy()}
                  >
                    <span>${common.cancel}</span>
                  </button>
                </div>
              `
            : html`
                <div class="sc-form-footer">
                  <button
                    type="button"
                    class="mv-btn-primary"
                    ?disabled=${selectedTargets.length === 0 || !this._isEffectiveAvailable(payload)}
                    @click=${() => void this._onRunCopy()}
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

  private _renderForm(payload: UnitSchedulePayload, lang: string): TemplateResult | typeof nothing {
    const draft = this._draft;
    if (!draft || !payload.can_manage) return nothing;
    const labels = resolveCardLabels(SCHEDULE_CARD_I18N, lang);
    const common = resolveCardLabels(COMMON_UI_I18N, lang);
    const isEdit = draft.editSlot !== null;
    const validationIssue = validateScheduleDraft(draft, payload, lang);

    return html`
      <form
        class="sc-form-panel"
        aria-labelledby="${this._uid}-form-title"
        novalidate
        @submit=${(ev: Event) => void this._onSubmitForm(ev)}
      >
        <div class="sc-panel-head">
          <h3 id="${this._uid}-form-title" class="sc-panel-title">
            ${isEdit ? labels.form_edit_title : labels.form_add_title}
          </h3>
          <button
            type="button"
            class="mv-chip"
            ?disabled=${this._saving}
            @click=${() => this._closeForm(true)}
          >
            <span>${common.cancel}</span>
          </button>
        </div>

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
                        ?disabled=${this._saving}
                        @click=${() => this._setDraftDays(_WEEKDAYS_PRESET)}
                      >
                        <span>${labels.days_preset_weekdays}</span>
                      </button>
                      <button
                        type="button"
                        class="mv-chip is-compact"
                        ?disabled=${this._saving}
                        @click=${() => this._setDraftDays(_WEEKEND_PRESET)}
                      >
                        <span>${labels.days_preset_weekend}</span>
                      </button>
                      <button
                        type="button"
                        class="mv-chip is-compact"
                        ?disabled=${this._saving}
                        @click=${() => this._setDraftDays(WEEKDAY_INDICES)}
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
                  ?disabled=${this._saving}
                  @click=${() => this._toggleDraftDay(dayIdx)}
                >
                  <span>${weekdayShortLabel(dayIdx, lang)}</span>
                </button>
              `;
            })}
          </div>
        </fieldset>

        <div class="sc-form-grid">
          <div class="sc-field">
            <label class="sc-field-label" for="${this._uid}-time">${labels.form_time_label}</label>
            <input
              id="${this._uid}-time"
              class="sc-time-input"
              type="time"
              required
              aria-invalid=${validationIssue?.code === "invalid_time" ? "true" : nothing}
              .value=${live(draft.timeText)}
              ?disabled=${this._saving}
              @input=${(ev: Event) => this._onTimeInput(ev)}
            />
          </div>

          <div class="sc-field">
            <label class="sc-field-label" for="${this._uid}-mode">${labels.form_mode_label}</label>
            <select
              id="${this._uid}-mode"
              class="mv-select sc-mode-select"
              .value=${live(draft.mode)}
              ?disabled=${this._saving}
              @change=${(ev: Event) => this._onModeChange(ev)}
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

        ${
          draft.mode === "manual"
            ? html`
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
                    ?disabled=${this._saving}
                    @airflow-preview=${(ev: CustomEvent<{ value: number }>) =>
                      this._updateSliderField("manualAirflow", ev)}
                    @airflow-commit=${(ev: CustomEvent<{ value: number }>) =>
                      this._updateSliderField("manualAirflow", ev)}
                  ></mv-airflow-slider>
                </div>
              `
            : nothing
        }

        ${
          draft.mode === "unbalanced"
            ? html`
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
                      ?disabled=${this._saving}
                      @airflow-preview=${(ev: CustomEvent<{ value: number }>) =>
                        this._updateSliderField("supplyAirflow", ev)}
                      @airflow-commit=${(ev: CustomEvent<{ value: number }>) =>
                        this._updateSliderField("supplyAirflow", ev)}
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
                      ?disabled=${this._saving}
                      @airflow-preview=${(ev: CustomEvent<{ value: number }>) =>
                        this._updateSliderField("extractAirflow", ev)}
                      @airflow-commit=${(ev: CustomEvent<{ value: number }>) =>
                        this._updateSliderField("extractAirflow", ev)}
                    ></mv-airflow-slider>
                  </div>
                </div>
              `
            : nothing
        }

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
            aria-busy=${this._saving ? "true" : nothing}
            ?disabled=${Boolean(validationIssue) || this._saving || !this._isEffectiveAvailable(payload)}
          >
            <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
            <span>${this._saving ? labels.form_saving : labels.form_save_btn}</span>
          </button>
        </div>
      </form>
    `;
  }

  private _renderTimeline(
    payload: UnitSchedulePayload,
    sortedPoints: readonly ScheduleSwitchPointPayload[],
    today: WeekdayIndex,
    lang: string,
  ): TemplateResult {
    const labels = resolveCardLabels(SCHEDULE_CARD_I18N, lang);
    const hasSensorModes = payload.allowed_modes.some(
      (mode) => mode === "humidity_control" || mode === "co2_control" || mode === "automatic",
    );

    return html`
      <div class="sc-timeline-section">
        <div class="sc-axis-row" aria-hidden="true">
          <span class="sc-axis-spacer"></span>
          <div class="sc-axis-ticks" dir="ltr">
            <span>00</span>
            <span>06</span>
            <span>12</span>
            <span>18</span>
            <span>24</span>
          </div>
          <span class="sc-axis-spacer"></span>
        </div>

        <div
          class="sc-day-list"
          role="tablist"
          aria-orientation="vertical"
          aria-label=${labels.timeline_aria}
        >
          ${WEEKDAY_INDICES.map((dayIdx) => {
            const isSelected = this._selectedDay === dayIdx;
            const isToday = dayIdx === today;
            const dayPts = pointsForDay(sortedPoints, dayIdx);
            const segments = buildDayTimelineSegments(sortedPoints, dayIdx);
            const shortDay = weekdayShortLabel(dayIdx, lang);
            const srSummary = buildDayAccessibleSummary(
              dayIdx,
              sortedPoints,
              payload.preset_airflows,
              lang,
            );

            return html`
              <button
                type="button"
                id="${this._uid}-day-tab-${dayIdx}"
                role="tab"
                class="sc-day-row"
                data-day=${dayIdx}
                aria-selected=${isSelected ? "true" : "false"}
                aria-controls="${this._uid}-day-panel"
                tabindex=${isSelected ? "0" : "-1"}
                @click=${() => this._selectDay(dayIdx)}
                @keydown=${(ev: KeyboardEvent) => this._onDayTabKeydown(ev, dayIdx)}
              >
                <span class="sc-day-name-cell">
                  <span>${shortDay}</span>
                  ${
                    isToday
                      ? html`
                          <span class="sc-today-dot" aria-hidden="true"></span>
                          <span class="mv-sr-only">(${labels.today_badge})</span>
                        `
                      : nothing
                  }
                </span>

                <span class="sc-track" dir="ltr" aria-hidden="true">
                  ${segments.map((seg) => {
                    const segLabel =
                      seg.widthPct >= 14
                        ? formatScheduleModeShort(
                            seg.mode,
                            seg.supplyAirflow,
                            seg.extractAirflow,
                            payload.preset_airflows,
                            lang,
                          )
                        : "";
                    return html`
                      <span
                        class="sc-seg sc-seg-${seg.tone} ${seg.isCarryOver ? "is-carryover" : ""}"
                        style=${`width:${seg.widthPct.toFixed(2)}%`}
                      >
                        ${segLabel}
                      </span>
                    `;
                  })}
                </span>

                <span class="sc-day-count-cell">
                  <span>${dayPts.length}</span>
                  <ha-icon
                    class="sc-day-chevron"
                    icon="mdi:chevron-right"
                    aria-hidden="true"
                  ></ha-icon>
                </span>

                <span class="mv-sr-only">, ${srSummary}</span>
              </button>
            `;
          })}
        </div>

        <div class="sc-legend" aria-hidden="true">
          ${_LEGEND_TONES
            .filter(([tone]) => tone !== "sensor" || hasSensorModes)
            .map(
              ([tone, key]) => html`
              <span class="sc-legend-item">
                <span class="sc-legend-swatch sc-seg-${tone}"></span>
                <span>${tCard(SCHEDULE_CARD_I18N, lang, key)}</span>
              </span>
            `,
            )}
        </div>
      </div>
    `;
  }

  private _renderDetailPane(
    payload: UnitSchedulePayload,
    sortedPoints: readonly ScheduleSwitchPointPayload[],
    today: WeekdayIndex,
    lang: string,
  ): TemplateResult {
    const labels = resolveCardLabels(SCHEDULE_CARD_I18N, lang);
    const activeDay = this._selectedDay;
    const fullDay = weekdayFullLabel(activeDay, lang);
    const shortDay = weekdayShortLabel(activeDay, lang);
    const dayPts = pointsForDay(sortedPoints, activeDay);
    const visiblePts = this._showAll ? sortedPoints : dayPts;
    const startsAtMidnight = dayPts.length > 0 && dayPts[0].hour === 0 && dayPts[0].minute === 0;
    const carryOver =
      !this._showAll && !startsAtMidnight ? findCarryOverPoint(sortedPoints, activeDay) : null;
    const busy = this._isBusy();
    const effectiveAvailable = this._isEffectiveAvailable(payload);
    const canAddForDay =
      payload.can_manage &&
      effectiveAvailable &&
      dayPts.length < payload.max_per_day &&
      sortedPoints.length < payload.max_slots &&
      !busy;

    return html`
      <div
        id="${this._uid}-day-panel"
        class="sc-detail-pane"
        role="tabpanel"
        aria-labelledby="${this._uid}-day-tab-${activeDay}"
      >
        <div class="sc-detail-head">
          <div class="sc-detail-title-group">
            <h3 class="sc-detail-heading">
              ${this._showAll ? `${labels.title} (${sortedPoints.length})` : fullDay}
            </h3>
            ${
              !this._showAll && activeDay === today
                ? renderEntityChip(this, {
                    label: labels.today_badge,
                    tone: "info",
                    compact: true,
                  })
                : nothing
            }
            ${
              !this._showAll
                ? html`
                    <span class="sc-detail-count">
                      ${tCard(SCHEDULE_CARD_I18N, lang, "day_points_count", {
                        count: dayPts.length,
                        max: payload.max_per_day,
                      })}
                    </span>
                  `
                : nothing
            }
          </div>

          <div class="sc-detail-actions">
            ${
              payload.can_manage && !this._showAll
                ? html`
                    <button
                      type="button"
                      class="mv-chip"
                      ?disabled=${!canAddForDay}
                      @click=${() => this._openAddForm(payload, [activeDay])}
                    >
                      <ha-icon icon="mdi:plus" aria-hidden="true"></ha-icon>
                      <span>${tCard(SCHEDULE_CARD_I18N, lang, "btn_add_for_day", { day: shortDay })}</span>
                    </button>
                  `
                : nothing
            }
            ${
              sortedPoints.length > 0
                ? html`
                    <button
                      type="button"
                      class="mv-chip ${this._showAll ? "is-active" : ""}"
                      aria-pressed=${this._showAll ? "true" : "false"}
                      @click=${() => {
                        this._showAll = !this._showAll;
                      }}
                    >
                      <span>
                        ${
                          this._showAll
                            ? labels.btn_show_day
                            : tCard(SCHEDULE_CARD_I18N, lang, "btn_show_all", {
                                count: sortedPoints.length,
                              })
                        }
                      </span>
                    </button>
                  `
                : nothing
            }
          </div>
        </div>

        ${
          carryOver
            ? html`
                <div class="sc-carryover-note">
                  <ha-icon icon="mdi:clock-outline" aria-hidden="true"></ha-icon>
                  <span>
                    ${tCard(SCHEDULE_CARD_I18N, lang, "carry_over_label", {
                      day: weekdayFullLabel(carryOver.day_of_week, lang),
                      time: formatScheduleTime(carryOver.hour, carryOver.minute),
                      mode: formatScheduleModeSummary(
                        carryOver.mode,
                        carryOver.supply_airflow,
                        carryOver.extract_airflow,
                        payload.preset_airflows,
                        lang,
                      ),
                    })}
                  </span>
                </div>
              `
            : nothing
        }

        ${
          sortedPoints.length === 0
            ? renderEmptyState(labels.schedule_empty, "mdi:calendar-blank-outline")
            : visiblePts.length === 0
              ? renderEmptyState(
                  tCard(SCHEDULE_CARD_I18N, lang, "day_empty", { day: fullDay }),
                  "mdi:calendar-blank-outline",
                )
              : html`
                  <div class="mv-divider-list">
                    ${visiblePts.map((point) => {
                      const tone = scheduleModeTone(point.mode);
                      const timeStr = formatScheduleTime(point.hour, point.minute);
                      const timePrefix = this._showAll
                        ? `${weekdayShortLabel(point.day_of_week, lang)} ${timeStr}`
                        : timeStr;
                      const modeSummary = formatScheduleModeSummary(
                        point.mode,
                        point.supply_airflow,
                        point.extract_airflow,
                        payload.preset_airflows,
                        lang,
                      );
                      const isDeleting = this._deletingSlot === point.slot;
                      return html`
                        <div class="mv-divider-item sc-point-row">
                          <div class="sc-point-info">
                            <span
                              class="sc-point-swatch sc-seg-${tone}"
                              aria-hidden="true"
                            ></span>
                            <span class="sc-point-time">${timePrefix}</span>
                            <span class="sc-point-mode">${modeSummary}</span>
                          </div>
                          ${
                            payload.can_manage
                              ? html`
                                  <div class="sc-point-actions">
                                    <button
                                      type="button"
                                      class="mv-chip"
                                      aria-label=${tCard(
                                        SCHEDULE_CARD_I18N,
                                        lang,
                                        "edit_point_aria",
                                        {
                                          time: timePrefix,
                                        },
                                      )}
                                      ?disabled=${!effectiveAvailable || busy}
                                      @click=${() => this._openEditForm(point)}
                                    >
                                      <ha-icon icon="mdi:pencil-outline" aria-hidden="true"></ha-icon>
                                    </button>
                                    <button
                                      type="button"
                                      class="mv-chip sc-point-del"
                                      aria-label=${tCard(
                                        SCHEDULE_CARD_I18N,
                                        lang,
                                        "delete_point_aria",
                                        { time: timePrefix },
                                      )}
                                      aria-busy=${isDeleting ? "true" : nothing}
                                      ?disabled=${!effectiveAvailable || busy}
                                      @click=${() => void this._onDeletePoint(point)}
                                    >
                                      <ha-icon icon="mdi:trash-can-outline" aria-hidden="true"></ha-icon>
                                    </button>
                                  </div>
                                `
                              : nothing
                          }
                        </div>
                      `;
                    })}
                  </div>
                `
        }
      </div>
    `;
  }

  protected override render(): TemplateResult {
    const lang = this._lang();
    const common = resolveCardLabels(COMMON_UI_I18N, lang);
    const payload = this._widget.data;
    const hasData = Boolean(payload);

    const chromeState = renderCardChromeState({
      loading: !this._widget.hass || this._widget.loading,
      hasData,
      error: this._widget.error,
      lang,
      skeletonHeights: [36, 28, 196, 84],
      onRetry: () => {
        void this._widget.refresh();
      },
      emptyMessage: payload && !payload.found ? common.unit_not_found : null,
      emptyIcon: "mdi:calendar-clock",
    });
    if (chromeState) return chromeState;

    const data = payload as UnitSchedulePayload;
    const labels = resolveCardLabels(SCHEDULE_CARD_I18N, lang);
    const sortedPoints = sortSchedulePoints(data.points);
    const today = normalizeWeekday(data.today_day_of_week);
    const subtitle =
      data.synced_at === null && sortedPoints.length === 0
        ? labels.subtitle_unsynced
        : tCard(SCHEDULE_CARD_I18N, lang, "subtitle_count", {
            count: sortedPoints.length,
            max: data.max_slots,
          });

    return html`
      <ha-card>
        ${this._renderHeader(data, lang)}
        <div class="mv-stack">
          <p class="sc-subtitle">${subtitle}</p>

          ${renderPostLoadErrorBanner(this._widget.error, common.retry, () => {
            void this._widget.refresh();
          })}

          ${renderLiveRegion({
            role: "alert",
            politeness: "assertive",
            content: this._actionError
              ? renderDismissibleErrorBox(
                  this._actionError,
                  common.close,
                  () => {
                    this._actionError = null;
                  },
                  null,
                )
              : nothing,
          })}

          ${
            !this._isEffectiveAvailable(data) && this._config.show_header === false
              ? !data.available && data.initializing === true && data.gateway_connected !== false
                ? renderAlertRow({
                    severity: "info",
                    icon: "mdi:progress-clock",
                    title: common.initializing,
                    detail: common.initializing_detail,
                  })
                : renderAlertRow({
                    severity: "warning",
                    title:
                      data.gateway_connected === false
                        ? labels.gateway_offline
                        : labels.unit_offline,
                  })
              : nothing
          }

          ${this._renderAdminActions(data, sortedPoints.length, lang)}
          ${this._renderClearConfirmBar(data, sortedPoints.length, lang)}
          ${this._renderCopyPanel(data, lang)}
          ${this._renderForm(data, lang)}
          ${this._renderTimeline(data, sortedPoints, today, lang)}
          ${this._renderDetailPane(data, sortedPoints, today, lang)}
        </div>
      </ha-card>
    `;
  }
}
