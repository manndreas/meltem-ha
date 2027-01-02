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

import { html, nothing, type PropertyValues, type TemplateResult } from "lit";

import "../../components/airflow_slider.ts";
import {
  BulkCopyController,
  EMPTY_STEP_INSPECTION,
  formatBulkCopyError,
  inspectCopyScheduleResponse,
  resolveBulkCopyToast,
} from "../../controllers/bulk_copy.ts";
import { CardWidthController } from "../../controllers/card_width.ts";
import { ConfirmActionController } from "../../controllers/confirm_action.ts";
import { DeviceConfigUnitSyncController } from "../../controllers/device_config_unit_sync.ts";
import { EscapeController } from "../../controllers/escape.ts";
import { IntervalController } from "../../controllers/interval.ts";
import { OutsidePointerController } from "../../controllers/outside_pointer.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N } from "../../generated/i18n/common.ts";
import { SCHEDULE_CARD_I18N } from "../../generated/i18n/schedule.ts";
import type {
  ScheduleModeKind,
  ScheduleSwitchPointPayload,
  UnitSchedulePayload,
} from "../../generated/ws_types.ts";
import { WS_COMMANDS } from "../../shared/ws_commands.ts";
import { MV_SWITCH_STYLES } from "../../styles/card_patterns.ts";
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
import { PopoutPositionController } from "../popout_position.ts";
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
import { renderScheduleCopyPanel, renderScheduleForm } from "./schedule-form.ts";
import {
  buildDayAccessibleSummary,
  buildDayTimelineSegments,
  buildDeleteSchedulePayload,
  buildSaveSchedulePayload,
  computeNowIndicatorPercent,
  createAddDraft,
  createEditDraft,
  findCarryOverPoint,
  findGatewayClockEntityIds,
  formatScheduleModeShort,
  formatScheduleModeSummary,
  formatScheduleTime,
  groupPointsByWeekday,
  isScheduleConflictError,
  normalizeWeekday,
  parseGatewayClockStatus,
  pointsForDay,
  resolveScheduleClockWarning,
  resolveScheduleManualOverride,
  type ScheduleCardConfig,
  type ScheduleDraft,
  type ScheduleSegmentTone,
  scheduleModeTone,
  shouldShowTimelineSegmentLabel,
  sortSchedulePoints,
  validateScheduleDraft,
  WEEKDAY_INDICES,
  type WeekdayIndex,
  weekdayFullLabel,
  weekdayShortLabel,
} from "./schedule-logic.ts";
import { SCHEDULE_STYLES } from "./schedule-styles.ts";

let _scheduleInstanceCounter = 0;
const _NOW_TICK_MS = 60_000;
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
    MV_SWITCH_STYLES,
    SCHEDULE_STYLES,
  ];

  static override properties = {
    _selectedDay: { state: true },
    _showAll: { state: true },
    _draft: { state: true },
    _formAnchor: { state: true },
    _saving: { state: true },
    _deletingSlot: { state: true },
    _refreshing: { state: true },
    _clearing: { state: true },
    _togglingMaster: { state: true },
    _copyOpen: { state: true },
    _copyTargets: { state: true },
    _actionError: { state: true },
    _conflictDetected: { state: true },
    _nowTickMs: { state: true },
    _cardWidth: { state: true },
  };

  private readonly _uid = `sc${++_scheduleInstanceCounter}`;
  private readonly _bulkCopy = new BulkCopyController(this);
  private readonly _confirm: ConfirmActionController<"clear" | number>;
  private readonly _escape: EscapeController;
  private readonly _nowClock: IntervalController;
  private readonly _outsidePointer: OutsidePointerController;
  private readonly _popoutPosition: PopoutPositionController;
  private readonly _unitSync: DeviceConfigUnitSyncController;

  private _dayInitialized = false;
  private _lastUnitKey: string | null = null;
  private _lastNotifiedDirty = false;
  private _opGen = 0;
  private _payloadReceivedAtMs = 0;

  declare private _selectedDay: WeekdayIndex;
  declare private _showAll: boolean;
  declare private _draft: ScheduleDraft | null;
  declare private _formAnchor: "toolbar" | "day" | number;
  declare private _saving: boolean;
  declare private _deletingSlot: number | null;
  declare private _refreshing: boolean;
  declare private _clearing: boolean;
  declare private _togglingMaster: boolean;
  declare private _copyOpen: boolean;
  declare private _copyTargets: ReadonlySet<string>;
  declare private _actionError: string | null;
  declare private _conflictDetected: boolean;
  declare private _nowTickMs: number;
  declare private _cardWidth: number;

  private readonly _tickNowClock = (): void => {
    if (this._widget.data?.found) {
      this._nowTickMs = Date.now();
    }
  };

  constructor() {
    super({
      subscribeType: WS_COMMANDS.subscribeUnitSchedule,
      fallbackType: WS_COMMANDS.unitSchedule,
      initialConfig: {},
    });
    this._selectedDay = 0;
    this._showAll = false;
    this._draft = null;
    this._formAnchor = "toolbar";
    this._saving = false;
    this._deletingSlot = null;
    this._refreshing = false;
    this._clearing = false;
    this._togglingMaster = false;
    this._copyOpen = false;
    this._copyTargets = new Set();
    this._actionError = null;
    this._conflictDetected = false;
    this._nowTickMs = 0;
    this._cardWidth = 0;

    new CardWidthController(this, (width) => {
      const snapped = Math.max(0, Math.floor(width / 16) * 16);
      if (snapped !== this._cardWidth) {
        this._cardWidth = snapped;
      }
    });
    this._confirm = new ConfirmActionController<"clear" | number>(this, {
      isBusy: (pending) => (pending === "clear" ? this._clearing : this._deletingSlot === pending),
    });
    this._escape = new EscapeController(this);
    this._nowClock = new IntervalController(this);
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
        this._resetUnitTransientState();
        this._lastUnitKey = null;
        this._widget.resetForConfig(true);
      },
    });
  }

  /** Return true when a switchpoint editor draft or write/copy mutation is active. */
  public hasUnsavedChanges(): boolean {
    return this._draft !== null || this._isBusy();
  }

  /** Discard any active switchpoint editor draft (invoked by Settings Workspace DirtyGuard). */
  public discardUnsavedChanges(): void {
    this._draft = null;
    this._formAnchor = "toolbar";
    this._actionError = null;
    this._conflictDetected = false;
    this._confirm.close(false);
    this._syncEscape();
    this._notifyDirtyIfChanged();
  }

  private _notifyDirtyIfChanged(): void {
    const dirty = this.hasUnsavedChanges();
    if (dirty === this._lastNotifiedDirty) return;
    this._lastNotifiedDirty = dirty;
    this.dispatchEvent(
      new CustomEvent("mv-embedded-dirty-change", {
        detail: { dirty, unitKey: this._widget.data?.unit_key ?? null },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _isInsideActivePopout(path: readonly EventTarget[]): boolean {
    const pendingConfirm = this._confirm.pending;
    const activeSelector = this._copyOpen
      ? '.sc-popout-anchor[data-menu="copy"]'
      : pendingConfirm === "clear"
        ? '.sc-popout-anchor[data-menu="clear"]'
        : typeof pendingConfirm === "number"
          ? `.sc-point-row[data-slot="${pendingConfirm}"]`
          : this._formAnchor === "toolbar"
            ? '.sc-popout-anchor[data-menu="add"]'
            : this._formAnchor === "day"
              ? ".sc-detail-head"
              : `.sc-point-row[data-slot="${this._formAnchor}"]`;
    const anchor = this.shadowRoot?.querySelector(activeSelector);
    if (anchor && path.includes(anchor)) return true;
    const fallbackForm = this.shadowRoot?.querySelector(".sc-form-panel");
    return Boolean(fallbackForm && path.includes(fallbackForm));
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const hasOpenPopout = this._copyOpen || this._draft !== null || this._confirm.isOpen;
    this._outsidePointer.sync(
      !this._isBusy() && hasOpenPopout,
      () => {
        if (this._copyOpen) {
          this._closeCopyPanel(false);
        } else if (this._confirm.isOpen) {
          this._confirm.close(false);
        } else if (this._draft !== null) {
          this._closeForm(false);
        }
      },
      (path) => this._isInsideActivePopout(path),
    );
    const preferFormAbove = this._formAnchor === "day" || typeof this._formAnchor === "number";
    this._popoutPosition.sync(hasOpenPopout, () => [
      {
        panel: this.shadowRoot?.querySelector<HTMLElement>(".sc-copy-panel"),
        preferredPlacement: "below",
      },
      {
        panel: this.shadowRoot?.querySelector<HTMLElement>(
          '.sc-popout-anchor[data-menu="clear"] > .mv-confirm-bar',
        ),
        preferredPlacement: "below",
      },
      {
        panel: this.shadowRoot?.querySelector<HTMLElement>(".sc-form-panel"),
        preferredPlacement: preferFormAbove ? "above" : "below",
      },
    ]);
    this._notifyDirtyIfChanged();
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this._widget.data?.found) {
      this._nowClock.ensure(this._tickNowClock, _NOW_TICK_MS, {
        pauseWhenHidden: true,
        onVisible: this._tickNowClock,
      });
      this._tickNowClock();
    }
  }

  override disconnectedCallback(): void {
    this._opGen += 1;
    this._bulkCopy.reset();
    this._copyOpen = false;
    this._draft = null;
    this._formAnchor = "toolbar";
    this._confirm.reset();
    this._outsidePointer.stop();
    this._popoutPosition.stop();
    this._escape.stop();
    this._nowClock.stop();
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
      gateway_clock_status: parseGatewayClockStatus(raw.gateway_clock_status),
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
      (!nextConfig.sync_selected_unit && this._unitSync.unitKey !== null)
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
      this._unitSync.clear();
      this._resetUnitTransientState();
    }
    this._unitSync.sync({ notifyIfEntryChanged: prevConfig.entry_id !== nextConfig.entry_id });
  }

  protected override _wsParams(): Record<string, unknown> {
    const params: Record<string, unknown> = {
      language: resolveCardLang(this._widget.hass, this._config.language),
    };
    const entryId = this._unitSync.entryId ?? this._config.entry_id;
    if (entryId) {
      params.entry_id = entryId;
    }
    if (this._config.sync_selected_unit === true && this._unitSync.unitKey) {
      params.unit = this._unitSync.unitKey;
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
    return buildEntityWatchKey(this._widget.hass?.states, [
      payload.time_program_entity_id,
      ...findGatewayClockEntityIds(this._widget.hass),
    ]);
  }

  protected override _onPayload(payload: UnitSchedulePayload): void {
    if (!payload.found) {
      this._payloadReceivedAtMs = 0;
      this._nowClock.stop();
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

    const nowMs = Date.now();
    this._payloadReceivedAtMs = nowMs;
    this._nowTickMs = nowMs;
    this._nowClock.ensure(this._tickNowClock, _NOW_TICK_MS, {
      pauseWhenHidden: true,
      onVisible: this._tickNowClock,
    });

    if (!this._dayInitialized) {
      this._selectedDay = normalizeWeekday(payload.today_day_of_week);
      this._dayInitialized = true;
    }

    if (!payload.can_manage) {
      this._bulkCopy.reset();
      this._draft = null;
      this._copyOpen = false;
      this._confirm.close(false);
    }

    if (payload.points.length === 0) {
      this._confirm.reconcile(() => false);
      if (this._copyOpen && !this._bulkCopy.running) {
        this._copyOpen = false;
      }
    } else {
      const slotSet = new Set(payload.points.map((pt) => pt.slot));
      this._confirm.reconcile((pending) => pending === "clear" || slotSet.has(pending));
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
      this._bulkCopy.running
    );
  }

  private _resetUnitTransientState(): void {
    this._opGen += 1;
    this._bulkCopy.reset();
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
    this._actionError = null;
    this._conflictDetected = false;
    this._payloadReceivedAtMs = 0;
    this._nowClock.stop();
    this._confirm.close(false);
    this._syncEscape();
  }

  private _syncEscape(): void {
    const canEsc = (this._draft !== null || this._copyOpen) && !this._confirm.isOpen;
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

  private _openDraft(draft: ScheduleDraft, anchor: "toolbar" | "day" | number): void {
    this._actionError = null;
    this._conflictDetected = false;
    this._copyOpen = false;
    this._confirm.close(false);
    this._formAnchor = anchor;
    this._draft = draft;
    this._syncEscape();
    focusShadowElement(this, `#${this._uid}-time`);
  }

  private _openAddForm(
    payload: UnitSchedulePayload,
    days: readonly WeekdayIndex[],
    anchor: "toolbar" | "day" = "toolbar",
  ): void {
    if (this._draft !== null && this._draft.editSlot === null && this._formAnchor === anchor) {
      this._closeForm(false);
      return;
    }
    this._openDraft(createAddDraft(days, payload.allowed_modes), anchor);
  }

  private _openEditForm(point: ScheduleSwitchPointPayload): void {
    if (
      this._draft !== null &&
      this._draft.editSlot === point.slot &&
      this._formAnchor === point.slot
    ) {
      this._closeForm(false);
      return;
    }
    this._openDraft(createEditDraft(point), point.slot);
  }

  private _closeForm(restoreFocus: boolean): void {
    const prevAnchor = this._formAnchor;
    this._draft = null;
    this._formAnchor = "toolbar";
    this._syncEscape();
    if (restoreFocus) {
      const selectors =
        typeof prevAnchor === "number"
          ? [
              `.sc-point-row[data-slot="${prevAnchor}"] .sc-point-edit`,
              ".sc-add-btn",
              `#${this._uid}-day-tab-${this._selectedDay}`,
            ]
          : prevAnchor === "day"
            ? [".sc-day-add-btn", ".sc-add-btn", `#${this._uid}-day-tab-${this._selectedDay}`]
            : [".sc-add-btn", `#${this._uid}-day-tab-${this._selectedDay}`];
      focusShadowElement(this, selectors);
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
    options?: { readonly checkConflict?: boolean },
  ): Promise<void> {
    const lang = this._lang();
    const gen = this._opGen;
    setBusy(true);
    this._actionError = null;
    this._conflictDetected = false;
    try {
      await run();
      if (gen !== this._opGen || !this.isConnected) return;
      onSuccess?.(lang);
      if (!this._widget.isSubscribed) {
        void this._widget.refresh();
      }
    } catch (err: unknown) {
      if (gen === this._opGen && this.isConnected) {
        const message = extractHaErrorMessage(err, undefined, lang);
        if (options?.checkConflict && isScheduleConflictError(err, message)) {
          this._conflictDetected = true;
        } else {
          this._actionError = message;
        }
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
        if (draft.days.length > 0 && !draft.days.includes(this._selectedDay)) {
          this._selectedDay = draft.days[0];
        }
        this._draft = null;
        this._syncEscape();
        showToast(tCard(SCHEDULE_CARD_I18N, activeLang, "toast_saved"), {
          host: this,
          kind: "success",
          lang: activeLang,
        });
      },
      { checkConflict: draft.editSlot !== null },
    );
  }

  private _openDeleteConfirm(point: ScheduleSwitchPointPayload): void {
    this._actionError = null;
    this._conflictDetected = false;
    this._draft = null;
    this._copyOpen = false;
    this._confirm.open(point.slot, {
      open: ".sc-delete-cancel-btn",
      returnPrimary: `.sc-point-row[data-slot="${point.slot}"] .sc-point-del`,
      returnFallback: ".sc-add-btn",
    });
    this._syncEscape();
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
        if (this._confirm.is(point.slot)) {
          this._confirm.close(false);
        }
        if (this._draft?.editSlot === point.slot) {
          this._draft = null;
        }
        this._syncEscape();
        showToast(tCard(SCHEDULE_CARD_I18N, activeLang, "toast_deleted"), {
          host: this,
          kind: "success",
          lang: activeLang,
        });
      },
      { checkConflict: true },
    );
  }

  private async _onRefreshSchedule(closeStaleEditors = false): Promise<void> {
    const ctx = this._requireAdminContext();
    if (!ctx) return;

    if (closeStaleEditors) {
      this._draft = null;
      this._confirm.close(false);
      this._conflictDetected = false;
      this._syncEscape();
    }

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
        this._conflictDetected = false;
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
    this._confirm.open("clear", {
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
        this._confirm.close(false);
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
    this._conflictDetected = false;
    this._draft = null;
    this._confirm.close(false);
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
    this._bulkCopy.cancel();
  }

  private async _onRunCopy(): Promise<void> {
    const ctx = this._requireAdminContext();
    if (!ctx) return;

    const orderedTargets = ctx.payload.copy_targets.filter(
      (target) => target.available && this._copyTargets.has(target.key),
    );
    if (orderedTargets.length === 0) return;

    const lang = this._lang();
    this._actionError = null;
    this._conflictDetected = false;

    const result = await this._bulkCopy.run(orderedTargets, async (target) => {
      const activeHass = this._widget.hass;
      if (!activeHass || !this.isConnected) {
        return { ...EMPTY_STEP_INSPECTION, cancelledMidStep: true };
      }
      const resp = await activeHass.callWS<unknown>(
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
      return inspectCopyScheduleResponse(resp);
    });

    if (result.outcome === "reset" || !this.isConnected) return;

    if (result.outcome === "error") {
      this._actionError = formatBulkCopyError(result, lang);
      return;
    }

    const toast = resolveBulkCopyToast(result, lang, {
      success: (count) =>
        tCard(SCHEDULE_CARD_I18N, lang, count === 1 ? "toast_copied_one" : "toast_copied", {
          count,
        }),
      cancelled: (done, total) =>
        tCard(SCHEDULE_CARD_I18N, lang, "toast_copy_cancelled", { done, total }),
    });
    if (result.outcome === "success" || result.outcome === "partial_warnings") {
      this._copyOpen = false;
      this._syncEscape();
    }
    if (toast) {
      showToast(toast.message, { host: this, kind: toast.kind, lang });
    }
  }

  private _renderMasterControls(
    payload: UnitSchedulePayload,
    lang: string,
    includeOfflineChip: boolean,
  ): TemplateResult {
    const labels = resolveCardLabels(SCHEDULE_CARD_I18N, lang);
    const common = resolveCardLabels(COMMON_UI_I18N, lang);
    const active = payload.time_program_active === true;
    const gatewayOffline = payload.gateway_connected === false;
    const effectiveAvailable = this._isEffectiveAvailable(payload);
    const isInitializing = !payload.available && payload.initializing === true && !gatewayOffline;
    const canToggle =
      effectiveAvailable && Boolean(payload.time_program_entity_id) && !this._togglingMaster;
    const writeBadge = computeWriteStatusBadge(payload.time_program_write_status, null, common);

    const offlineChip =
      includeOfflineChip && !effectiveAvailable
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

    return html`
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
          class="mv-switch"
          aria-checked=${active ? "true" : "false"}
          aria-label=${labels.toggle_aria}
          aria-busy=${this._togglingMaster ? "true" : nothing}
          ?disabled=${!canToggle}
          @click=${() => void this._onToggleMaster(payload)}
        >
          <span class="mv-switch-thumb" aria-hidden="true"></span>
        </button>
      </div>
    `;
  }

  private _renderHeader(
    payload: UnitSchedulePayload,
    lang: string,
  ): TemplateResult | typeof nothing {
    if (this._config.show_header === false) return nothing;

    const labels = resolveCardLabels(SCHEDULE_CARD_I18N, lang);
    const active = payload.time_program_active === true;
    const gatewayOffline = payload.gateway_connected === false;
    const effectiveAvailable = this._isEffectiveAvailable(payload);
    const isInitializing = !payload.available && payload.initializing === true && !gatewayOffline;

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
      trailing: this._renderMasterControls(payload, lang, true),
    });
  }

  private _renderScheduleFormFragment(
    data: UnitSchedulePayload,
    lang: string,
  ): TemplateResult | typeof nothing {
    return renderScheduleForm({
      uid: this._uid,
      payload: data,
      lang,
      draft: this._draft,
      saving: this._saving,
      effectiveAvailable: this._isEffectiveAvailable(data),
      onSubmit: (ev) => void this._onSubmitForm(ev),
      onClose: () => this._closeForm(true),
      onSetDraftDays: (days) => this._setDraftDays(days),
      onToggleDraftDay: (day) => this._toggleDraftDay(day),
      onTimeInput: (ev) => this._onTimeInput(ev),
      onModeChange: (ev) => this._onModeChange(ev),
      onSliderChange: (field, ev) => this._updateSliderField(field, ev),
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
      if (this._config.show_header === false) {
        return html`
          <div class="sc-actions">
            <p class="sc-readonly-note">${labels.readonly_admin_hint}</p>
            <div class="sc-actions-trailing">${this._renderMasterControls(payload, lang, false)}</div>
          </div>
        `;
      }
      return html`<p class="sc-readonly-note">${labels.readonly_admin_hint}</p>`;
    }

    const busy = this._isBusy();
    const effectiveAvailable = this._isEffectiveAvailable(payload);
    const canAdd = effectiveAvailable && pointCount < payload.max_slots && !busy;
    const canCopy =
      effectiveAvailable && pointCount > 0 && payload.copy_targets.length > 0 && !busy;
    const canRefresh = effectiveAvailable && !busy;
    const canClear = effectiveAvailable && pointCount > 0 && !busy;

    const hasTrailingToggle = this._config.show_header === false;

    return html`
      <div class="sc-actions ${hasTrailingToggle ? "has-trailing-toggle" : ""}">
        <div class="sc-popout-anchor" data-menu="add">
          <button
            type="button"
            class="mv-btn-primary sc-add-btn"
            aria-expanded=${this._draft !== null && this._formAnchor === "toolbar" ? "true" : "false"}
            aria-controls=${this._draft !== null && this._formAnchor === "toolbar" ? `${this._uid}-form-panel` : nothing}
            ?disabled=${!canAdd}
            @click=${() => this._openAddForm(payload, [this._selectedDay], "toolbar")}
          >
            <ha-icon icon="mdi:plus" aria-hidden="true"></ha-icon>
            <span>${labels.btn_add}</span>
          </button>
          ${this._draft !== null && this._formAnchor === "toolbar" ? this._renderScheduleFormFragment(payload, lang) : nothing}
        </div>
        <div class="sc-popout-anchor" data-menu="copy">
          <button
            type="button"
            class="mv-btn-secondary sc-copy-btn ${this._copyOpen ? "is-active" : ""}"
            aria-expanded=${this._copyOpen ? "true" : "false"}
            aria-controls=${this._copyOpen ? `${this._uid}-copy-panel` : nothing}
            ?disabled=${!canCopy}
            @click=${() => this._toggleCopyPanel(payload)}
          >
            <ha-icon icon="mdi:content-copy" aria-hidden="true"></ha-icon>
            <span>${labels.btn_copy}</span>
          </button>
          ${renderScheduleCopyPanel({
            uid: this._uid,
            payload,
            lang,
            copyOpen: this._copyOpen,
            copyTargets: this._copyTargets,
            copyRunning: this._bulkCopy.running,
            copyCancelling: this._bulkCopy.cancelling,
            copyDone: this._bulkCopy.currentStep,
            copyTotal: this._bulkCopy.total,
            effectiveAvailable,
            onClose: () => this._closeCopyPanel(true),
            onToggleTarget: (key) => this._toggleCopyTarget(key),
            onCancelCopy: () => this._cancelCopy(),
            onRunCopy: () => void this._onRunCopy(),
          })}
        </div>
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
                <div class="sc-popout-anchor" data-menu="clear">
                  <button
                    type="button"
                    class="mv-btn-secondary is-danger sc-clear-btn"
                    aria-expanded=${this._confirm.is("clear") ? "true" : "false"}
                    aria-controls=${this._confirm.is("clear") ? `${this._uid}-clear-confirm` : nothing}
                    ?disabled=${!canClear}
                    @click=${() =>
                      this._confirm.is("clear")
                        ? this._confirm.close(false)
                        : this._openClearConfirm()}
                  >
                    <ha-icon icon="mdi:trash-can-outline" aria-hidden="true"></ha-icon>
                    <span>${labels.btn_clear_all}</span>
                  </button>
                  ${this._renderClearConfirmBar(payload, pointCount, lang)}
                </div>
              `
            : nothing
        }
        ${
          this._config.show_header === false
            ? html`<div class="sc-actions-trailing">${this._renderMasterControls(payload, lang, false)}</div>`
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
    if (!this._confirm.is("clear")) return nothing;
    const labels = resolveCardLabels(SCHEDULE_CARD_I18N, lang);
    const common = resolveCardLabels(COMMON_UI_I18N, lang);
    const prompt = tCard(
      SCHEDULE_CARD_I18N,
      lang,
      pointCount === 1 ? "clear_confirm_prompt_one" : "clear_confirm_prompt",
      {
        count: pointCount,
        unit: payload.name,
      },
    );
    return html`
      <div
        id="${this._uid}-clear-confirm"
        class="mv-confirm-bar is-danger"
        role="region"
        aria-label=${labels.btn_clear_all}
        @keydown=${this._confirm.handleKeydown}
      >
        <span>${prompt}</span>
        <div class="mv-confirm-actions">
          <button
            type="button"
            class="mv-btn-secondary sc-clear-cancel-btn"
            ?disabled=${this._clearing}
            @click=${this._confirm.cancel}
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
    const isInactive = payload.time_program_active === false;
    const elapsedMinutes =
      this._payloadReceivedAtMs > 0
        ? Math.max(0, Math.floor((this._nowTickMs - this._payloadReceivedAtMs) / 60_000))
        : 0;
    const nowPct = computeNowIndicatorPercent(payload.today_minute_of_day, elapsedMinutes);

    return html`
      <div class="sc-timeline-section ${isInactive ? "is-inactive" : ""}">
        ${
          isInactive && sortedPoints.length > 0
            ? html`
                <div class="sc-inactive-hint">
                  <ha-icon icon="mdi:pause-circle-outline" aria-hidden="true"></ha-icon>
                  <span>${labels.schedule_inactive_hint}</span>
                </div>
              `
            : nothing
        }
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
                  ${
                    isToday && nowPct !== null
                      ? html`<span class="sc-now-line" style=${`left:${nowPct.toFixed(2)}%`} aria-hidden="true"></span>`
                      : nothing
                  }
                  ${segments.map((seg) => {
                    const candidateLabel = formatScheduleModeShort(
                      seg.mode,
                      seg.supplyAirflow,
                      seg.extractAirflow,
                      payload.preset_airflows,
                      lang,
                    );
                    const trackWidthPx =
                      this._cardWidth > 0 ? Math.max(120, this._cardWidth - 108) : 320;
                    const segLabel = shouldShowTimelineSegmentLabel(
                      seg.widthPct,
                      candidateLabel,
                      trackWidthPx,
                    )
                      ? candidateLabel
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
          ${
            sortedPoints.length > 0
              ? html`
                  <span class="sc-legend-item">
                    <span class="sc-legend-swatch sc-seg-medium is-carryover"></span>
                    <span>${labels.legend_carry_over}</span>
                  </span>
                `
              : nothing
          }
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
                      class="mv-chip sc-day-add-btn ${this._draft !== null && this._formAnchor === "day" ? "is-active" : ""}"
                      aria-expanded=${this._draft !== null && this._formAnchor === "day" ? "true" : "false"}
                      aria-controls=${this._draft !== null && this._formAnchor === "day" ? `${this._uid}-form-panel` : nothing}
                      ?disabled=${!canAddForDay}
                      @click=${() => this._openAddForm(payload, [activeDay], "day")}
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
          ${this._draft !== null && this._formAnchor === "day" ? this._renderScheduleFormFragment(payload, lang) : nothing}
        </div>
        ${
          this._draft !== null &&
          typeof this._formAnchor === "number" &&
          !visiblePts.some((pt) => pt.slot === this._formAnchor)
            ? this._renderScheduleFormFragment(payload, lang)
            : nothing
        }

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
              : this._showAll
                ? html`
                    <div>
                      ${groupPointsByWeekday(sortedPoints).map(
                        (group) => html`
                          <div class="sc-day-group" data-day-group=${group.day}>
                            <div class="sc-day-group-head">
                              <span>${weekdayFullLabel(group.day, lang)}</span>
                              <span class="sc-detail-count">${group.points.length}</span>
                            </div>
                            <div class="mv-divider-list">
                              ${group.points.map((point) =>
                                this._renderPointRow(
                                  payload,
                                  point,
                                  lang,
                                  effectiveAvailable,
                                  busy,
                                  false,
                                ),
                              )}
                            </div>
                          </div>
                        `,
                      )}
                    </div>
                  `
                : html`
                    <div class="mv-divider-list">
                      ${visiblePts.map((point) =>
                        this._renderPointRow(payload, point, lang, effectiveAvailable, busy, false),
                      )}
                    </div>
                  `
        }
      </div>
    `;
  }

  private _renderPointRow(
    payload: UnitSchedulePayload,
    point: ScheduleSwitchPointPayload,
    lang: string,
    effectiveAvailable: boolean,
    busy: boolean,
    includeDayPrefix: boolean,
  ): TemplateResult {
    const labels = resolveCardLabels(SCHEDULE_CARD_I18N, lang);
    const common = resolveCardLabels(COMMON_UI_I18N, lang);
    const tone = scheduleModeTone(point.mode);
    const timeStr = formatScheduleTime(point.hour, point.minute);
    const timePrefix = includeDayPrefix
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
    const isEditingRow = this._draft !== null && this._formAnchor === point.slot;
    const isConfirmingDelete = this._confirm.is(point.slot);

    return html`
      <div class="mv-divider-item sc-point-row" data-slot=${point.slot}>
        <div class="sc-point-info">
          <span class="sc-point-swatch sc-seg-${tone}" aria-hidden="true"></span>
          <span class="sc-point-time">${timePrefix}</span>
          <span class="sc-point-mode">${modeSummary}</span>
        </div>
        ${
          payload.can_manage
            ? html`
                <div class="sc-point-actions">
                  <button
                    type="button"
                    class="mv-chip sc-point-edit ${isEditingRow ? "is-active" : ""}"
                    aria-expanded=${isEditingRow ? "true" : "false"}
                    aria-controls=${isEditingRow ? `${this._uid}-form-panel` : nothing}
                    aria-label=${tCard(SCHEDULE_CARD_I18N, lang, "edit_point_aria", {
                      time: timePrefix,
                    })}
                    ?disabled=${!effectiveAvailable || busy}
                    @click=${() => this._openEditForm(point)}
                  >
                    <ha-icon icon="mdi:pencil-outline" aria-hidden="true"></ha-icon>
                  </button>
                  <button
                    type="button"
                    class="mv-chip sc-point-del"
                    aria-expanded=${isConfirmingDelete ? "true" : "false"}
                    aria-controls=${isConfirmingDelete ? `${this._uid}-del-confirm-${point.slot}` : nothing}
                    aria-label=${tCard(SCHEDULE_CARD_I18N, lang, "delete_point_aria", {
                      time: timePrefix,
                    })}
                    aria-busy=${isDeleting ? "true" : nothing}
                    ?disabled=${!effectiveAvailable || busy}
                    @click=${() =>
                      isConfirmingDelete
                        ? this._confirm.close(false)
                        : this._openDeleteConfirm(point)}
                  >
                    <ha-icon icon="mdi:trash-can-outline" aria-hidden="true"></ha-icon>
                  </button>
                </div>
              `
            : nothing
        }
        ${
          isConfirmingDelete
            ? html`
                <div
                  id="${this._uid}-del-confirm-${point.slot}"
                  class="mv-confirm-bar is-danger sc-point-delete-confirm"
                  role="region"
                  aria-label=${tCard(SCHEDULE_CARD_I18N, lang, "delete_point_aria", {
                    time: timePrefix,
                  })}
                  @keydown=${this._confirm.handleKeydown}
                >
                  <span>
                    ${tCard(SCHEDULE_CARD_I18N, lang, "delete_confirm_prompt", {
                      day: weekdayFullLabel(point.day_of_week, lang),
                      time: timeStr,
                    })}
                  </span>
                  <div class="mv-confirm-actions">
                    <button
                      type="button"
                      class="mv-btn-secondary sc-delete-cancel-btn"
                      ?disabled=${isDeleting}
                      @click=${this._confirm.cancel}
                    >
                      <span>${common.cancel}</span>
                    </button>
                    <button
                      type="button"
                      class="mv-btn-primary"
                      data-delete-confirm
                      aria-busy=${isDeleting ? "true" : nothing}
                      ?disabled=${isDeleting || !effectiveAvailable}
                      @click=${() => void this._onDeletePoint(point)}
                    >
                      <span>${labels.delete_confirm_btn}</span>
                    </button>
                  </div>
                </div>
              `
            : nothing
        }
        ${isEditingRow ? this._renderScheduleFormFragment(payload, lang) : nothing}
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

    const headerHidden = this._config.show_header === false;
    const manualOverrideActive = resolveScheduleManualOverride(data, this._widget.hass);
    const clockWarning = resolveScheduleClockWarning(data, this._config, this._widget.hass);
    const clockWarningKey =
      clockWarning === "no_ntp"
        ? "clock_warning_no_ntp"
        : clockWarning === "tz_mismatch"
          ? "clock_warning_tz_mismatch"
          : clockWarning === "clock_drift"
            ? "clock_warning_clock_drift"
            : null;

    return html`
      <ha-card>
        ${this._renderHeader(data, lang)}
        <div class="mv-stack">
          ${headerHidden ? nothing : html`<p class="sc-subtitle">${subtitle}</p>`}

          ${renderPostLoadErrorBanner(this._widget.error, common.retry, () => {
            void this._widget.refresh();
          })}

          ${renderLiveRegion({
            role: "alert",
            politeness: "assertive",
            content: this._conflictDetected
              ? html`
                  <div class="sc-conflict-bar">
                    <span class="sc-conflict-text">
                      <ha-icon icon="mdi:sync-alert" aria-hidden="true"></ha-icon>
                      <span>${labels.conflict_recovery_notice}</span>
                    </span>
                    <button
                      type="button"
                      class="mv-btn-secondary"
                      data-action="resync"
                      ?disabled=${this._refreshing || !this._isEffectiveAvailable(data)}
                      @click=${() => void this._onRefreshSchedule(true)}
                    >
                      <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
                      <span>${labels.conflict_resync_btn}</span>
                    </button>
                  </div>
                `
              : this._actionError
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
            manualOverrideActive || clockWarningKey
              ? html`
                  <div class="sc-status-notices" role="status" aria-live="polite">
                    ${
                      manualOverrideActive
                        ? renderAlertRow({
                            severity: "info",
                            icon: "mdi:hand-back-left-outline",
                            title: labels.manual_override_notice,
                          })
                        : nothing
                    }
                    ${
                      clockWarningKey
                        ? renderAlertRow({
                            severity: "warning",
                            icon: "mdi:clock-alert-outline",
                            title: labels[clockWarningKey],
                          })
                        : nothing
                    }
                  </div>
                `
              : nothing
          }

          ${
            !this._isEffectiveAvailable(data) && headerHidden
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
          ${this._renderTimeline(data, sortedPoints, today, lang)}
          ${this._renderDetailPane(data, sortedPoints, today, lang)}
          ${headerHidden ? html`<p class="sc-subtitle sc-subtitle-footer">${subtitle}</p>` : nothing}
        </div>
      </ha-card>
    `;
  }
}
