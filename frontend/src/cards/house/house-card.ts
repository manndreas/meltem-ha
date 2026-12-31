/**
 * `custom:meltem-house-control-card` — Whole-house Meltem ventilation cockpit.
 *
 * Displays house-wide supply/extract/balance totals with a pure-token
 * architectural house cross-section driven by WAAPI dash motion, paired
 * opt-in thermal chips, deduplicated active cross-ventilation banner,
 * collapsible alerts, write-confirmation / live batch progress status, and a
 * consolidated 5-pill whole-house toolbar (`Preset ▾`, `Intensive`,
 * `Cross-ventilation`, `Custom value ▾`, `All off`).
 */

import { html, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";

import "../../components/airflow_slider.ts";
import "../../components/tooltip.ts";
import { AnimationVisibilityController } from "../../controllers/animation_visibility.ts";
import { ConfirmActionController } from "../../controllers/confirm_action.ts";
import { EscapeController } from "../../controllers/escape.ts";
import { FlowAnimationController } from "../../controllers/flow_animation.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N } from "../../generated/i18n/common.ts";
import { HOUSE_CARD_I18N } from "../../generated/i18n/house.ts";
import { ROOM_CARD_I18N } from "../../generated/i18n/room.ts";
import type { AlertItemPayload, HouseOverviewPayload } from "../../generated/ws_types.ts";
import {
  formatDashSep,
  formatDecimal,
  formatPercent,
  formatTemperature,
  resolveTemperatureUnit,
} from "../../shared/format.ts";
import {
  MV_ALERT_STYLES,
  MV_BUTTON_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_CONFIRM_BAR_STYLES,
  MV_COUPLING_BRACKET_STYLES,
  MV_CROSS_BANNER_STYLES,
  MV_MENU_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import { showToast } from "../../toast.ts";
import type { HomeAssistant } from "../../types.ts";
import { cleanConfigString, cleanOptionalBoolean, MeltemWidgetCard } from "../base_card.ts";
import {
  type MenuItemOption,
  renderAlertRow,
  renderCardChromeState,
  renderCardHeader,
  renderCouplingBracket,
  renderEntityChip,
  renderLiveRegion,
  renderMenuPanel,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import {
  computeHouseFlowAnimationDurations,
  computeHouseFlowAnimationRates,
  computeImbalanceStrokeWidths,
  formatCrossVentSideBreakdown,
  type HouseFlowAnimationRates,
} from "../house_flow/house-flow-logic.ts";
import { MV_HOUSE_FLOW_STYLES } from "../house_flow/house-flow-styles.ts";
import {
  nextHouseFlowSvgUid,
  renderHouseFlowSvg,
  syncHouseFlowAnimations,
} from "../house_flow/house-flow-svg.ts";
import { cardMeta } from "../meta.ts";
import {
  buildEntityWatchKey,
  buildSensorReturnTargets,
  callHaService,
  canNavigateRoom,
  DEFAULT_BALANCED_RETURN_AIRFLOW,
  dispatchMoreInfo,
  focusShadowElement,
  navigateToLovelacePath,
  planSensorReturn,
  resolveCardLabels,
  runSequentialUnitWrites,
  type SequentialUnitWriteTarget,
} from "../shared.ts";
import {
  areMissingTotalsInitializingOnly,
  buildDinTargetStages,
  type CommonLabels,
  collectIntensiveTargets,
  collectPresetModeTargets,
  collectRoomAirChangeRates,
  collectSensorModeTargets,
  computeActiveHousePreset,
  computeBalanceGauge,
  computeDinCoverage,
  computeEffectiveHouseTotals,
  computeHouseAirflowCapacity,
  computeHouseCardTone,
  computeHouseFilterSoon,
  computeHouseIconBadgeTone,
  computeHouseIntensiveState,
  computeHouseSensorState,
  computeHouseStatusPill,
  computeHouseWriteStatus,
  type DinStageKey,
  defaultHouseCustomAirflow,
  dinLevelIcon,
  dinLevelLabel,
  dinLevelTone,
  dinStageSegmentFills,
  formatDinHouseAirChange,
  formatDinSourceLabel,
  formatDinTargetRatio,
  formatDinUnderVentBanner,
  HOUSE_QUICK_PRESETS,
  type HouseCardConfig,
  type HouseCrossVentFavorite,
  type HouseCrossVentFavoriteResolution,
  type HouseLabels,
  type HouseQuickPresetSpec,
  hasIntensiveCapableUnits,
  hasSensorCapableUnits,
  houseCrossVentFavoritesStorageKey,
  housePresetLabel,
  loadHouseCrossVentFavorites,
  resolveDinEntityId,
  resolveHouseAirflowCap,
  resolveHouseAirflowTarget,
  resolveHouseCrossVentFavorite,
  sortHouseAlerts,
} from "./house-logic.ts";
import { HOUSE_CARD_STYLES } from "./house-styles.ts";

const _COLLAPSED_ALERT_LIMIT = 2;
const _MAINTENANCE_VIEW_PATH = "maintenance";
const _TEMPLATE_PARAM_RE = /\{([^{}]+)\}/g;
const _DIN_STAGE_INDEX: Readonly<Record<DinStageKey, 0 | 1 | 2 | 3>> = {
  fl: 0,
  rl: 1,
  nl: 2,
  il: 3,
};

interface PendingRetryBatch {
  readonly targets: readonly SequentialUnitWriteTarget[];
  readonly buildSuccessToast: (completedCount: number) => string;
  readonly priorCompleted: number;
}

function _isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function _interpolate(template: string, params: Readonly<Record<string, string | number>>): string {
  return template.replace(_TEMPLATE_PARAM_RE, (match, key: string) =>
    Object.hasOwn(params, key) ? String(params[key]) : match,
  );
}

function _formatTargetToast(
  fullTemplate: string,
  partialTemplate: string,
  targetCount: number,
  totalCount: number,
  params: Readonly<Record<string, string | number>> = {},
): string {
  const safeTotal = Math.max(0, Math.round(totalCount));
  const template = targetCount < safeTotal ? partialTemplate : fullTemplate;
  return _interpolate(template, {
    ...params,
    count: targetCount,
    total: safeTotal,
  });
}

function _clampAirflow(value: number, cap: number): number {
  return Math.min(cap, Math.max(0, Math.round(value)));
}

function _formatSignedDelta(delta: number): string {
  const rounded = Math.round(delta);
  return rounded >= 0 ? `+${rounded}` : `\u2212${Math.abs(rounded)}`;
}

export class MeltemHouseControlCard extends MeltemWidgetCard<
  HouseCardConfig,
  HouseOverviewPayload
> {
  protected static override _meta = cardMeta("meltem-house-control-card");

  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_ALERT_STYLES,
    MV_BUTTON_STYLES,
    MV_CONFIRM_BAR_STYLES,
    MV_CHIP_STYLES,
    MV_COUPLING_BRACKET_STYLES,
    MV_MENU_STYLES,
    MV_CROSS_BANNER_STYLES,
    MV_HOUSE_FLOW_STYLES,
    HOUSE_CARD_STYLES,
  ];

  static override properties = {
    _alertsExpanded: { state: true },
    _presetMenuOpen: { state: true },
    _cvMenuOpen: { state: true },
    _cvFavorites: { state: true },
    _customOpen: { state: true },
    _customCoupled: { state: true },
    _customSupply: { state: true },
    _customExtract: { state: true },
    _customSupplyPreview: { state: true },
    _customExtractPreview: { state: true },
    _busy: { state: true },
    _busyTargetCount: { state: true },
    _busyDoneCount: { state: true },
    _actionError: { state: true },
    _retryBatch: { state: true },
  };

  declare private _alertsExpanded: boolean;
  declare private _presetMenuOpen: boolean;
  declare private _cvMenuOpen: boolean;
  declare private _cvFavorites: readonly HouseCrossVentFavorite[];
  declare private _customOpen: boolean;
  declare private _customCoupled: boolean;
  declare private _customSupply: number;
  declare private _customExtract: number;
  declare private _customSupplyPreview: number | null;
  declare private _customExtractPreview: number | null;
  declare private _busy: boolean;
  declare private _busyTargetCount: number;
  declare private _busyDoneCount: number;
  declare private _actionError: string | null;
  declare private _retryBatch: PendingRetryBatch | null;

  private _actionGen = 0;
  private readonly _svgUid: number;
  private readonly _animVis: AnimationVisibilityController;
  private readonly _flowAnim: FlowAnimationController;
  private readonly _confirm: ConfirmActionController<"all_off" | "intensive_partial">;
  private readonly _escape: EscapeController;
  private _lastFlowRates: HouseFlowAnimationRates = {
    supplyRate: 0,
    extractRate: 0,
    interiorRate: 0,
  };
  private _favoritesEntryId: string | null | undefined = undefined;
  private _storageWindow: Window | null = null;
  private _outsidePointerDoc: Document | null = null;

  constructor() {
    super({
      subscribeType: "meltem_ventilation/subscribe_house_overview",
      fallbackType: "meltem_ventilation/house_overview",
      initialConfig: {},
    });
    this._svgUid = nextHouseFlowSvgUid();
    this._animVis = new AnimationVisibilityController(this);
    this._flowAnim = new FlowAnimationController(this);
    this._confirm = new ConfirmActionController(this, {
      isBusy: () => this._busy,
    });
    this._escape = new EscapeController(this);
    this._alertsExpanded = false;
    this._presetMenuOpen = false;
    this._cvMenuOpen = false;
    this._cvFavorites = [];
    this._customOpen = false;
    this._customCoupled = true;
    this._customSupply = DEFAULT_BALANCED_RETURN_AIRFLOW;
    this._customExtract = DEFAULT_BALANCED_RETURN_AIRFLOW;
    this._customSupplyPreview = null;
    this._customExtractPreview = null;
    this._busy = false;
    this._busyTargetCount = 0;
    this._busyDoneCount = 0;
    this._actionError = null;
    this._retryBatch = null;
  }

  protected override _normalizeConfig(raw: Record<string, unknown>): HouseCardConfig {
    const rawCvPath = cleanConfigString(raw.cross_ventilation_path);
    return {
      type: cleanConfigString(raw.type),
      show_header: cleanOptionalBoolean(raw.show_header),
      room_navigation_enabled: cleanOptionalBoolean(raw.room_navigation_enabled),
      compact_alerts: cleanOptionalBoolean(raw.compact_alerts),
      cross_ventilation_path: canNavigateRoom(rawCvPath, true) ? rawCvPath : undefined,
      language: cleanConfigString(raw.language),
    };
  }

  protected override _onHassChanged(
    _prevHass: HomeAssistant | null | undefined,
    nextHass: HomeAssistant | null | undefined,
  ): void {
    if (!nextHass) {
      this._closeDrawers();
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    this._attachStorageListener();
    if (this._widget.data?.found) {
      this._syncCvFavorites(this._widget.data.entry_id);
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._actionGen += 1;
    this._busy = false;
    this._busyTargetCount = 0;
    this._busyDoneCount = 0;
    this._retryBatch = null;
    this._closeDrawers();
    this._escape.stop();
    this._detachOutsidePointerListener();
    this._detachStorageListener();
  }

  protected override updated(): void {
    const data = this._widget.data;
    const hasBody = Boolean(data?.found && data.configured_unit_count > 0);
    const hasOpenOverlay = this._customOpen || this._presetMenuOpen || this._cvMenuOpen;
    this._escape.sync(this.isConnected && hasBody && hasOpenOverlay, this._onActionsKeyDown);
    if (this.isConnected && hasBody && (this._presetMenuOpen || this._cvMenuOpen)) {
      this._attachOutsidePointerListener();
    } else {
      this._detachOutsidePointerListener();
    }
    this._flowAnim.setPaused(this._animVis.paused);
    syncHouseFlowAnimations(
      hasBody ? this.shadowRoot : null,
      this._flowAnim,
      hasBody ? this._lastFlowRates : { supplyRate: 0, extractRate: 0, interiorRate: 0 },
    );
  }

  protected override _onPayload(payload: HouseOverviewPayload): void {
    if (
      !payload.found ||
      !(payload.configured_unit_count > 0) ||
      payload.gateway_connected === false ||
      resolveHouseAirflowTarget(payload) === null
    ) {
      this._closeDrawers();
    } else {
      this._confirm.reconcile(
        (action) =>
          action !== "intensive_partial" || computeHouseIntensiveState(payload).state === "partial",
      );
    }
    if (this._visibleAlerts(payload).length <= _COLLAPSED_ALERT_LIMIT) {
      this._alertsExpanded = false;
    }
    if (payload.found) {
      this._syncCvFavorites(payload.entry_id);
    } else {
      this._favoritesEntryId = undefined;
      this._cvFavorites = [];
    }
  }

  protected override _watchKey(): string {
    const data = this._widget.data;
    if (!data?.found) return "";
    const ids: Array<string | null | undefined> = [
      ...Object.values(data.gateway_entities),
      data.outdoor_temperature_entity_id,
      data.ventilation_concept?.entity_id,
    ];
    for (const unit of data.units) {
      ids.push(
        unit.preset_mode_entity_id,
        unit.operation_mode_entity_id,
        unit.intensive_entity_id,
        unit.air_change_rate_entity_id,
      );
    }
    for (const alert of data.alerts) {
      ids.push(alert.entity_id);
    }
    return buildEntityWatchKey(this._widget.hass?.states, ids);
  }

  private _resolveStorage(): Storage | null {
    try {
      return this.ownerDocument?.defaultView?.localStorage ?? globalThis.localStorage ?? null;
    } catch {
      return null;
    }
  }

  private _syncCvFavorites(entryId: string | null | undefined): void {
    this._favoritesEntryId = entryId ?? null;
    const loaded = loadHouseCrossVentFavorites(entryId, this._resolveStorage());
    this._cvFavorites = loaded;
    if (loaded.length === 0 && this._cvMenuOpen) {
      this._cvMenuOpen = false;
    }
  }

  private readonly _onStorage = (ev: StorageEvent): void => {
    if (this._favoritesEntryId === undefined) return;
    const storage = this._resolveStorage();
    if (ev.storageArea !== null && storage !== null && ev.storageArea !== storage) return;
    if (ev.key !== null && ev.key !== houseCrossVentFavoritesStorageKey(this._favoritesEntryId)) {
      return;
    }
    this._syncCvFavorites(this._favoritesEntryId);
  };

  private _attachStorageListener(): void {
    const win = this.ownerDocument?.defaultView ?? (typeof window !== "undefined" ? window : null);
    if (!win || this._storageWindow === win) return;
    this._detachStorageListener();
    win.addEventListener("storage", this._onStorage);
    this._storageWindow = win;
  }

  private _detachStorageListener(): void {
    const win = this._storageWindow;
    if (!win) return;
    this._storageWindow = null;
    win.removeEventListener("storage", this._onStorage);
  }

  private readonly _onOutsidePointerDown = (ev: PointerEvent): void => {
    if (!this._presetMenuOpen && !this._cvMenuOpen) return;
    const path = typeof ev.composedPath === "function" ? ev.composedPath() : [];
    const anchor = this._presetMenuOpen
      ? this.shadowRoot?.querySelector('.mv-menu-anchor[data-menu="preset"]')
      : this.shadowRoot?.querySelector('.mv-menu-anchor[data-menu="cv"]');
    if (anchor && path.includes(anchor)) return;
    this._presetMenuOpen = false;
    this._cvMenuOpen = false;
  };

  private _attachOutsidePointerListener(): void {
    const doc = this.ownerDocument ?? (typeof document !== "undefined" ? document : null);
    if (!doc || this._outsidePointerDoc === doc) return;
    this._detachOutsidePointerListener();
    doc.addEventListener("pointerdown", this._onOutsidePointerDown);
    this._outsidePointerDoc = doc;
  }

  private _detachOutsidePointerListener(): void {
    const doc = this._outsidePointerDoc;
    if (!doc) return;
    this._outsidePointerDoc = null;
    doc.removeEventListener("pointerdown", this._onOutsidePointerDown);
  }

  private _readyHass(data: HouseOverviewPayload): HomeAssistant | null {
    const hass = this._widget.hass;
    if (!hass || this._busy || data.gateway_connected === false) return null;
    return hass;
  }

  private _closeNonConfirmDrawers(): void {
    this._presetMenuOpen = false;
    this._cvMenuOpen = false;
    this._customOpen = false;
    this._customSupplyPreview = null;
    this._customExtractPreview = null;
  }

  private _closeDrawers(): void {
    this._confirm.close(false);
    this._closeNonConfirmDrawers();
  }

  private _shouldRestoreDrawerFocus(): boolean {
    const active = this.shadowRoot?.activeElement ?? null;
    return active === null || active.closest(".mv-confirm-bar, .mv-custom-panel") !== null;
  }

  private _cancelCustomPanel(): void {
    if (this._busy) return;
    this._customOpen = false;
    this._customSupplyPreview = null;
    this._customExtractPreview = null;
    focusShadowElement(this, ".mv-preset-custom");
  }

  private _closePresetMenu(restoreFocus = false): void {
    this._presetMenuOpen = false;
    if (restoreFocus) {
      focusShadowElement(this, ".mv-preset-menu-trigger");
    }
  }

  private _closeCvMenu(restoreFocus = false): void {
    this._cvMenuOpen = false;
    if (restoreFocus) {
      focusShadowElement(this, ".mv-preset-cv");
    }
  }

  private _dismissActionError(): void {
    this._actionError = null;
    this._retryBatch = null;
    focusShadowElement(this, [
      ".mv-preset-menu-trigger",
      ".mv-preset-btn",
      ".mv-card-header button",
      ".mv-house-kpis button",
      ".mv-house-alert-action",
    ]);
  }

  private readonly _onActionsKeyDown = (ev: KeyboardEvent): void => {
    if (this._confirm.handleKeydown(ev)) {
      return;
    }
    if (
      ev.key !== "Escape" ||
      ev.defaultPrevented ||
      ev.isComposing ||
      ev.repeat ||
      ev.altKey ||
      ev.ctrlKey ||
      ev.metaKey ||
      ev.shiftKey ||
      this._busy
    ) {
      return;
    }
    if (this._presetMenuOpen) {
      ev.preventDefault();
      this._closePresetMenu(true);
    } else if (this._cvMenuOpen) {
      ev.preventDefault();
      this._closeCvMenu(true);
    } else if (this._customOpen) {
      ev.preventDefault();
      this._cancelCustomPanel();
    }
  };

  private _onMenuTriggerKeyDown(ev: KeyboardEvent, menu: "preset" | "cv"): void {
    if (ev.isComposing || ev.altKey || ev.ctrlKey || ev.metaKey || ev.shiftKey) return;
    if (ev.key !== "ArrowDown" && ev.key !== "ArrowUp") return;
    ev.preventDefault();
    const isOpen = menu === "preset" ? this._presetMenuOpen : this._cvMenuOpen;
    if (!isOpen) {
      if (menu === "preset") {
        this._togglePresetMenu();
      } else {
        this._toggleCvMenu();
      }
    }
    const anchorSel =
      menu === "preset" ? '.mv-menu-anchor[data-menu="preset"]' : '.mv-menu-anchor[data-menu="cv"]';
    const pickLast = ev.key === "ArrowUp";
    void this.updateComplete.then(() => {
      if (!this.isConnected) return;
      const items = Array.from(
        this.shadowRoot?.querySelectorAll<HTMLElement>(`${anchorSel} .mv-menu-item`) ?? [],
      ).filter((el) => !el.hidden && !(el as HTMLButtonElement).disabled);
      if (items.length === 0) return;
      const target = pickLast ? items[items.length - 1] : items[0];
      target.focus();
    });
  }

  private _onCustomSliderPreview(
    stream: "supply" | "extract",
    ev: CustomEvent<{ value?: unknown }>,
  ): void {
    const val = ev.detail?.value;
    if (!_isFiniteNumber(val)) return;
    if (this._customCoupled || stream === "supply") this._customSupplyPreview = val;
    if (this._customCoupled || stream === "extract") this._customExtractPreview = val;
  }

  private _onCustomSliderCommit(
    stream: "supply" | "extract",
    ev: CustomEvent<{ value?: unknown }>,
  ): void {
    const val = ev.detail?.value;
    if (!_isFiniteNumber(val)) return;
    if (this._customCoupled || stream === "supply") {
      this._customSupply = val;
      this._customSupplyPreview = null;
    }
    if (this._customCoupled || stream === "extract") {
      this._customExtract = val;
      this._customExtractPreview = null;
    }
  }

  private _onCustomSliderCancel(stream: "supply" | "extract"): void {
    if (this._customCoupled || stream === "supply") this._customSupplyPreview = null;
    if (this._customCoupled || stream === "extract") this._customExtractPreview = null;
  }

  private _toggleCustomCoupled(cap: number): void {
    if (this._busy) return;
    const next = !this._customCoupled;
    this._customCoupled = next;
    this._customSupplyPreview = null;
    this._customExtractPreview = null;
    if (next) {
      const synced =
        this._customSupply > 0
          ? _clampAirflow(this._customSupply, cap)
          : _clampAirflow(Math.max(this._customSupply, this._customExtract), cap);
      this._customSupply = synced;
      this._customExtract = synced;
    }
  }

  private _notifySensorAlreadyActive(common: CommonLabels): void {
    this._actionError = null;
    this._retryBatch = null;
    this._closeDrawers();
    showToast(common.toast_sensor_already_active, { host: this, kind: "info" });
  }

  private async _runUnitWriteBatch(
    targets: readonly SequentialUnitWriteTarget[],
    buildSuccessToast: (completedCount: number) => string,
    priorCompleted = 0,
  ): Promise<void> {
    const gen = ++this._actionGen;
    this._busy = true;
    this._busyTargetCount = targets.length;
    this._busyDoneCount = 0;
    this._actionError = null;
    this._retryBatch = null;
    this._closeDrawers();
    try {
      const result = await runSequentialUnitWrites(
        targets,
        this._lang(),
        () => gen === this._actionGen && this.isConnected,
        (completed) => {
          if (gen === this._actionGen && this.isConnected) {
            this._busyDoneCount = completed;
          }
        },
      );
      if (result.aborted) return;
      if (!result.ok) {
        const msg = result.errorMessage ?? "";
        this._actionError = msg;
        const remaining = targets.slice(result.updated.length);
        this._retryBatch =
          result.updated.length > 0 && remaining.length > 0
            ? {
                targets: remaining,
                buildSuccessToast,
                priorCompleted: priorCompleted + result.updated.length,
              }
            : null;
        showToast(msg, { host: this, kind: "error" });
        if (result.updated.length > 0 && !this._widget.isSubscribed) {
          void this._widget.refresh();
        }
        return;
      }
      showToast(buildSuccessToast(priorCompleted + targets.length), { host: this, kind: "info" });
      if (!this._widget.isSubscribed) {
        void this._widget.refresh();
      }
    } finally {
      if (gen === this._actionGen) {
        this._busy = false;
        this._busyTargetCount = 0;
        this._busyDoneCount = 0;
      }
    }
  }

  private async _retryRemainingBatch(data: HouseOverviewPayload): Promise<void> {
    const batch = this._retryBatch;
    if (!batch || !this._readyHass(data)) return;
    await this._runUnitWriteBatch(batch.targets, batch.buildSuccessToast, batch.priorCompleted);
  }

  private async _applyHouseAirflow(
    data: HouseOverviewPayload,
    supplyAirflow: number,
    extractAirflow: number,
    toastTemplates: { readonly full: string; readonly partial: string },
    options: {
      readonly closeCustomOnStart?: boolean;
      readonly closeCustomOnSuccess?: boolean;
      readonly forbidAllZero?: boolean;
      readonly restoreFocusSelector?: string;
    } = {},
  ): Promise<boolean> {
    const hass = this._readyHass(data);
    const resolved = hass ? resolveHouseAirflowTarget(data) : null;
    if (!hass || !resolved) return false;
    const cap = resolveHouseAirflowCap(data);
    const clampedSupply = _clampAirflow(supplyAirflow, cap);
    const clampedExtract = _clampAirflow(extractAirflow, cap);
    if (options.forbidAllZero && clampedSupply === 0 && clampedExtract === 0) {
      return false;
    }
    const gen = ++this._actionGen;
    const closedConfirm = this._confirm.is("all_off");
    let closedCustom = false;
    this._busy = true;
    this._busyTargetCount = resolved.targetCount;
    this._busyDoneCount = 0;
    this._actionError = null;
    this._retryBatch = null;
    this._confirm.close(false);
    this._presetMenuOpen = false;
    this._cvMenuOpen = false;
    if (options.closeCustomOnStart && this._customOpen) {
      this._customOpen = false;
      this._customSupplyPreview = null;
      this._customExtractPreview = null;
      closedCustom = true;
    }
    try {
      await callHaService(
        hass,
        "meltem_ventilation",
        "set_airflow",
        {
          supply_airflow: clampedSupply,
          extract_airflow: clampedExtract,
        },
        resolved.target,
      );
      if (gen !== this._actionGen || !this.isConnected) return false;
      if (options.closeCustomOnSuccess && this._customOpen) {
        this._customOpen = false;
        this._customSupplyPreview = null;
        this._customExtractPreview = null;
        closedCustom = true;
      }
      const valueText =
        clampedSupply === clampedExtract ? clampedSupply : `${clampedSupply}/${clampedExtract}`;
      const message = _formatTargetToast(
        toastTemplates.full,
        toastTemplates.partial,
        resolved.targetCount,
        data.configured_unit_count,
        { value: valueText },
      );
      showToast(message, { host: this, kind: "info" });
      if (!this._widget.isSubscribed) {
        void this._widget.refresh();
      }
      return true;
    } catch (err: unknown) {
      if (gen !== this._actionGen || !this.isConnected) return false;
      const msg = extractHaErrorMessage(err, undefined, this._lang());
      this._actionError = msg;
      showToast(msg, { host: this, kind: "error" });
      return false;
    } finally {
      if (gen === this._actionGen) {
        this._busy = false;
        this._busyTargetCount = 0;
        this._busyDoneCount = 0;
        if (
          options.restoreFocusSelector &&
          (closedConfirm || closedCustom) &&
          this._shouldRestoreDrawerFocus()
        ) {
          focusShadowElement(this, options.restoreFocusSelector);
        }
      }
    }
  }

  private async _applyCrossVentFavorite(
    data: HouseOverviewPayload,
    favorite: HouseCrossVentFavorite,
    resolved: HouseCrossVentFavoriteResolution,
    house: HouseLabels,
  ): Promise<void> {
    const hass = this._readyHass(data);
    if (!hass || !resolved.canInvoke) return;
    const gen = ++this._actionGen;
    this._busy = true;
    this._busyTargetCount = resolved.participantCount;
    this._busyDoneCount = 0;
    this._actionError = null;
    this._retryBatch = null;
    this._closeDrawers();
    try {
      await callHaService(hass, "meltem_ventilation", "set_cross_ventilation", {
        supply_devices: [...resolved.supplyDevices],
        extract_devices: [...resolved.extractDevices],
        airflow: favorite.airflow,
        balance_airflow: favorite.balance_airflow,
      });
      if (gen !== this._actionGen || !this.isConnected) return;
      const message = _formatTargetToast(
        house.toast_house_preset_sent,
        house.toast_house_preset_sent_partial,
        resolved.participantCount,
        data.configured_unit_count,
        { preset: favorite.name },
      );
      showToast(message, { host: this, kind: "info" });
      if (!this._widget.isSubscribed) {
        void this._widget.refresh();
      }
    } catch (err: unknown) {
      if (gen !== this._actionGen || !this.isConnected) return;
      const msg = extractHaErrorMessage(err, undefined, this._lang());
      this._actionError = msg;
      showToast(msg, { host: this, kind: "error" });
    } finally {
      if (gen === this._actionGen) {
        this._busy = false;
        this._busyTargetCount = 0;
        this._busyDoneCount = 0;
      }
    }
  }

  private async _applyHousePreset(
    data: HouseOverviewPayload,
    preset: HouseQuickPresetSpec,
    presetLabel: string,
    house: HouseLabels,
  ): Promise<void> {
    const hass = this._readyHass(data);
    if (!hass) return;
    if (computeActiveHousePreset(data) === preset.id) {
      this._closePresetMenu(true);
      return;
    }
    const targets = collectPresetModeTargets(data, preset.id);
    if (targets.length === 0) {
      this._closePresetMenu(true);
      return;
    }
    await this._runUnitWriteBatch(
      targets.map((target) => ({
        unitName: target.unitName,
        run: () =>
          callHaService(hass, "select", "select_option", {
            entity_id: target.entityId,
            option: preset.option,
          }),
      })),
      (completedCount) =>
        _formatTargetToast(
          house.toast_house_preset_sent,
          house.toast_house_preset_sent_partial,
          completedCount,
          data.configured_unit_count,
          { preset: presetLabel },
        ),
    );
  }

  private async _applyHouseSensorMode(
    data: HouseOverviewPayload,
    common: CommonLabels,
  ): Promise<void> {
    const hass = this._readyHass(data);
    if (!hass || computeHouseSensorState(data).onlineCapableCount === 0) return;
    const targets = collectSensorModeTargets(data);
    if (targets.length === 0) {
      this._notifySensorAlreadyActive(common);
      return;
    }
    await this._runUnitWriteBatch(
      targets.map((target) => ({
        unitName: target.unitName,
        run: () =>
          callHaService(hass, "select", "select_option", {
            entity_id: target.entityId,
            option: target.option,
          }),
      })),
      (completedCount) =>
        _formatTargetToast(
          common.toast_sensor_sent,
          common.toast_sensor_sent_partial,
          completedCount,
          data.configured_unit_count,
        ),
    );
  }

  private async _returnCrossVentToSensor(
    data: HouseOverviewPayload,
    returnFlow: number,
    house: HouseLabels,
    common: CommonLabels,
  ): Promise<void> {
    const hass = this._readyHass(data);
    if (!hass || computeHouseSensorState(data).onlineCapableCount === 0) return;
    const plan = planSensorReturn(data.units, returnFlow);
    const { sensorTargets, plainBalancedTargets } = plan;
    if (sensorTargets.length + plainBalancedTargets.length === 0) {
      this._notifySensorAlreadyActive(common);
      return;
    }
    const batchTargets = buildSensorReturnTargets(hass, plan);
    await this._runUnitWriteBatch(batchTargets, () => {
      if (sensorTargets.length > 0 && plainBalancedTargets.length > 0) {
        return _interpolate(common.toast_sensor_mixed, {
          sensor_count: sensorTargets.length,
          plain_count: plainBalancedTargets.length,
          value: returnFlow,
        });
      }
      if (sensorTargets.length > 0) {
        return _formatTargetToast(
          common.toast_sensor_sent,
          common.toast_sensor_sent_partial,
          sensorTargets.length,
          data.configured_unit_count,
        );
      }
      return _formatTargetToast(
        house.toast_balanced_restored,
        house.toast_balanced_restored_partial,
        plainBalancedTargets.length,
        data.configured_unit_count,
        { value: returnFlow },
      );
    });
  }

  private async _toggleHouseIntensive(
    data: HouseOverviewPayload,
    turnOff: boolean,
    house: HouseLabels,
  ): Promise<void> {
    const hass = this._readyHass(data);
    const targets = hass ? collectIntensiveTargets(data, !turnOff) : [];
    if (!hass || targets.length === 0) return;
    await this._runUnitWriteBatch(
      targets.map((target) => ({
        unitName: target.unitName,
        run: () =>
          callHaService(hass, "switch", turnOff ? "turn_off" : "turn_on", {
            entity_id: target.entityId,
          }),
      })),
      (completedCount) =>
        _formatTargetToast(
          turnOff ? house.toast_house_intensive_off : house.toast_house_intensive_on,
          turnOff
            ? house.toast_house_intensive_off_partial
            : house.toast_house_intensive_on_partial,
          completedCount,
          data.configured_unit_count,
        ),
    );
  }

  private _togglePresetMenu(): void {
    if (this._busy) return;
    const next = !this._presetMenuOpen;
    this._closeDrawers();
    this._presetMenuOpen = next;
  }

  private _toggleCvMenu(): void {
    if (this._busy) return;
    if (this._widget.data?.found) {
      this._syncCvFavorites(this._widget.data.entry_id);
    }
    const next = !this._cvMenuOpen && this._cvFavorites.length > 0;
    this._closeDrawers();
    this._cvMenuOpen = next;
  }

  private _onIntensiveClick(data: HouseOverviewPayload, house: HouseLabels): void {
    if (this._busy) return;
    const intensiveState = computeHouseIntensiveState(data);
    if (intensiveState.state === "partial") {
      this._closeNonConfirmDrawers();
      this._confirm.open("intensive_partial", {
        open: ".mv-confirm-cancel",
        returnPrimary: ".mv-preset-intensive",
      });
      return;
    }
    void this._toggleHouseIntensive(data, intensiveState.allOnlineActive, house);
  }

  private _toggleCustomSlider(data: HouseOverviewPayload): void {
    if (this._busy) return;
    const next = !this._customOpen;
    this._closeDrawers();
    if (next) {
      const initial = defaultHouseCustomAirflow(data);
      this._customCoupled = true;
      this._customSupply = initial;
      this._customExtract = initial;
    }
    this._customOpen = next;
  }

  private _toggleConfirmAllOff(): void {
    if (this._busy) return;
    this._closeNonConfirmDrawers();
    this._confirm.open("all_off", {
      open: ".mv-confirm-cancel",
      returnPrimary: ".mv-preset-off",
    });
  }

  private _renderHeader(
    data: HouseOverviewPayload,
    lang: string,
    house: HouseLabels,
    common: CommonLabels,
  ): TemplateResult | typeof nothing {
    if (this._config.show_header === false) return nothing;
    const statusPill = computeHouseStatusPill(data, house, common);
    const filterSoon = computeHouseFilterSoon(data, house, common, lang);
    const allowRoomNav = this._config.room_navigation_enabled === true;
    const outdoorTemp = data.outdoor_air_temperature;
    const outdoorEntity = data.outdoor_temperature_entity_id;
    const outdoorLabel = _isFiniteNumber(outdoorTemp)
      ? _interpolate(common.outdoor_temp_chip, {
          temp: formatTemperature(
            outdoorTemp,
            1,
            lang,
            resolveTemperatureUnit(this._widget.hass, outdoorEntity),
          ),
        })
      : null;
    const canNavMaintenance = canNavigateRoom(_MAINTENANCE_VIEW_PATH, allowRoomNav);

    return renderCardHeader({
      icon:
        data.gateway_connected === false ? "mdi:lan-disconnect" : "mdi:home-thermometer-outline",
      badgeTone: computeHouseIconBadgeTone(data),
      title: house.title,
      heading: true,
      trailing: html`
        <span class="mv-house-header-end">
          ${
            outdoorLabel !== null
              ? renderEntityChip(this, {
                  icon: "mdi:thermometer",
                  label: outdoorLabel,
                  entityId: outdoorEntity,
                })
              : nothing
          }
          ${
            filterSoon !== null
              ? renderEntityChip(this, {
                  icon: "mdi:air-filter",
                  label: filterSoon.label,
                  tone: "warn",
                  title: filterSoon.tooltip,
                  onClick: canNavigateRoom(filterSoon.navigationPath, allowRoomNav)
                    ? () => navigateToLovelacePath(filterSoon.navigationPath, { host: this })
                    : undefined,
                })
              : nothing
          }
          ${renderEntityChip(this, {
            icon: statusPill.icon,
            label: statusPill.label,
            tone: statusPill.tone,
            muted: statusPill.tone === "subtle" || statusPill.tone === "muted",
            onClick: canNavMaintenance
              ? () => navigateToLovelacePath(_MAINTENANCE_VIEW_PATH, { host: this })
              : undefined,
            entityId: canNavMaintenance ? undefined : data.gateway_entities.gateway_connectivity,
          })}
        </span>
      `,
    });
  }

  private _visibleAlerts(data: HouseOverviewPayload): readonly AlertItemPayload[] {
    if (this._config.show_header !== false && data.gateway_connected === false) {
      return data.alerts.filter((alert) => alert.code !== "gateway_offline");
    }
    return data.alerts;
  }

  private _renderAlerts(
    data: HouseOverviewPayload,
    alerts: readonly AlertItemPayload[],
    house: HouseLabels,
    common: CommonLabels,
    lang: string,
  ): TemplateResult {
    const allowRoomNav = this._config.room_navigation_enabled === true;
    const compactAlerts = this._config.compact_alerts === true;
    const sorted = alerts.length > 0 ? sortHouseAlerts(alerts) : [];

    if (compactAlerts && sorted.length > 0 && !this._alertsExpanded) {
      const top = sorted[0];
      const topSeverity =
        top.severity === "error" || top.severity === "warning" ? top.severity : "info";
      const topIcon =
        topSeverity === "error"
          ? "mdi:alert-circle-outline"
          : topSeverity === "warning"
            ? "mdi:alert-outline"
            : "mdi:information-outline";
      const summaryText = _interpolate(
        sorted.length === 1 ? house.alerts_summary_one : house.alerts_summary_many,
        { count: sorted.length, first: top.title },
      );
      return html`
        <div class="mv-alert-stack" role="status" aria-live="polite">
          <button
            type="button"
            class="mv-alert-row sev-${topSeverity} mv-house-alerts-summary"
            aria-expanded="false"
            @click=${() => {
              this._alertsExpanded = true;
            }}
          >
            <ha-icon class="mv-alert-row-icon" icon=${topIcon} aria-hidden="true"></ha-icon>
            <span class="mv-house-alerts-summary-text">${summaryText}</span>
            <ha-icon
              class="mv-house-alerts-summary-chevron"
              icon="mdi:chevron-down"
              aria-hidden="true"
            ></ha-icon>
          </button>
        </div>
      `;
    }

    const visible = this._alertsExpanded ? sorted : sorted.slice(0, _COLLAPSED_ALERT_LIMIT);
    const hiddenCount = sorted.length - visible.length;
    const showCollapseToggle =
      sorted.length > _COLLAPSED_ALERT_LIMIT ||
      (compactAlerts && sorted.length > 0 && this._alertsExpanded);

    return html`
      <div
        class="mv-alert-stack ${sorted.length === 0 ? "is-empty" : ""}"
        role="status"
        aria-live="polite"
      >
        ${visible.map((alert) => {
          const actionLabel = `${common.open_details}${formatDashSep(lang)}${alert.title}`;
          const rawNavPath =
            alert.navigation_path ??
            (alert.code === "gateway_offline" ? _MAINTENANCE_VIEW_PATH : null);
          const navPath = canNavigateRoom(rawNavPath, allowRoomNav) ? rawNavPath : null;
          const entityId =
            alert.entity_id?.trim() ||
            (alert.code === "gateway_offline"
              ? data.gateway_entities.gateway_connectivity?.trim() || ""
              : "");
          const action = navPath
            ? html`
                <button
                  type="button"
                  class="mv-icon-btn mv-house-alert-action"
                  aria-label=${actionLabel}
                  @click=${() => navigateToLovelacePath(navPath, { host: this })}
                >
                  <ha-icon icon="mdi:chevron-right" aria-hidden="true"></ha-icon>
                </button>
              `
            : entityId
              ? html`
                  <button
                    type="button"
                    class="mv-icon-btn mv-house-alert-action"
                    aria-label=${actionLabel}
                    @click=${() => dispatchMoreInfo(this, entityId)}
                  >
                    <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                  </button>
                `
              : nothing;
          return renderAlertRow({
            severity: alert.severity,
            title: alert.title,
            detail: alert.detail,
            action,
          });
        })}
        ${
          showCollapseToggle
            ? html`
                <button
                  type="button"
                  class="mv-btn-secondary mv-house-alerts-toggle"
                  aria-expanded=${this._alertsExpanded ? "true" : "false"}
                  @click=${() => {
                    this._alertsExpanded = !this._alertsExpanded;
                  }}
                >
                  ${
                    this._alertsExpanded
                      ? house.alerts_less
                      : _interpolate(house.alerts_more, { count: hiddenCount })
                  }
                </button>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderCrossVentBanner(
    data: HouseOverviewPayload,
    house: HouseLabels,
    common: CommonLabels,
    controlsDisabled: boolean,
    baseDisabled: boolean,
  ): TemplateResult {
    const cv = data.active_cross_ventilation;
    if (!cv.active) {
      return renderLiveRegion({
        content: nothing,
        role: "status",
        politeness: "polite",
        extraClass: "mv-house-cv-live",
      });
    }
    const cap = resolveHouseAirflowCap(data);
    const returnFlow = Math.min(cap, DEFAULT_BALANCED_RETURN_AIRFLOW);
    const showSensor = hasSensorCapableUnits(data);
    const sensorState = computeHouseSensorState(data);
    const promoteSensor = showSensor && sensorState.allUnitsCapable;
    const sensorBannerDisabled = baseDisabled || sensorState.onlineCapableCount === 0;
    const compactFlowText = `↑ ${Math.round(cv.supply_flow)} · ↓ ${Math.round(cv.extract_flow)}\u00a0${common.m3h_unit}`;

    const balancedBtn = html`
      <button
        type="button"
        class=${promoteSensor ? "mv-btn-secondary" : "mv-btn-tonal"}
        data-action="return-balanced"
        ?disabled=${controlsDisabled}
        aria-busy=${this._busy ? "true" : nothing}
        @click=${() =>
          void this._applyHouseAirflow(
            data,
            returnFlow,
            returnFlow,
            {
              full: house.toast_balanced_restored,
              partial: house.toast_balanced_restored_partial,
            },
            { closeCustomOnStart: true },
          )}
      >
        <ha-icon icon="mdi:scale-balance" aria-hidden="true"></ha-icon>
        <span>${_interpolate(house.cross_vent_return, { value: returnFlow })}</span>
      </button>
    `;

    const sensorBtn = showSensor
      ? html`
          <button
            type="button"
            class=${promoteSensor ? "mv-btn-tonal" : "mv-btn-secondary"}
            data-action="return-sensor"
            ?disabled=${sensorBannerDisabled}
            aria-busy=${this._busy ? "true" : nothing}
            @click=${() => void this._returnCrossVentToSensor(data, returnFlow, house, common)}
          >
            <ha-icon icon="mdi:fan-auto" aria-hidden="true"></ha-icon>
            <span>${common.sensor_control}</span>
          </button>
        `
      : nothing;

    return renderLiveRegion({
      role: "status",
      politeness: "polite",
      extraClass: "mv-house-cv-live",
      content: html`
        <div class="mv-cross-banner">
          <div class="mv-cross-banner-info">
            <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
            <div class="mv-cross-banner-text">
              <span class="mv-cross-banner-title">${common.cross_vent_active}</span>
              <span class="mv-cross-banner-flow">${compactFlowText}</span>
            </div>
          </div>
          <div class="mv-cross-banner-actions">
            ${promoteSensor ? html`${balancedBtn}${sensorBtn}` : html`${sensorBtn}${balancedBtn}`}
          </div>
        </div>
      `,
    });
  }

  private _renderFlowStreamCell(opts: {
    stream: "supply" | "extract";
    icon: string;
    label: string;
    flow: number | null;
    partialCountText: string | null;
    pct: number | null;
    maxTotalAirflow: number;
    sideBreakdown: string | null;
    entityId: string | undefined;
    initializing?: boolean;
    lang: string;
    house: HouseLabels;
    common: CommonLabels;
  }): TemplateResult {
    const knownFlow = _isFiniteNumber(opts.flow) ? opts.flow : null;
    const pctText = opts.pct !== null ? formatPercent(opts.pct, 0, opts.lang) : null;
    const capTip =
      pctText !== null && opts.maxTotalAirflow > 0
        ? _interpolate(opts.house.capacity_tooltip, {
            pct: pctText,
            max: opts.maxTotalAirflow,
          })
        : null;
    const content = html`
      <span class="mv-flow-head is-${opts.stream}">
        <ha-icon icon=${opts.icon} aria-hidden="true"></ha-icon>
        <span class="mv-flow-label">${opts.label}</span>
      </span>
      <span class="mv-flow-val-row">
        <span class="mv-flow-num-group">
          ${
            knownFlow !== null
              ? html`
                  <span class="mv-flow-num">${Math.round(knownFlow)}</span>
                  <span class="mv-flow-unit">${opts.common.m3h_unit}</span>
                `
              : html`
                  <span class="mv-flow-num is-muted" aria-hidden="true">—</span>
                  <span class="mv-sr-only">${opts.initializing ? opts.common.initializing : opts.common.unavailable}</span>
                `
          }
        </span>
        ${
          knownFlow !== null && opts.partialCountText !== null
            ? html`<span class="mv-flow-partial">(${opts.partialCountText})</span>`
            : nothing
        }
      </span>
      ${
        opts.sideBreakdown !== null || capTip !== null
          ? html`
              <span class="mv-flow-meta-wrap">
                ${
                  opts.sideBreakdown !== null
                    ? html`
                        <span class="mv-flow-meta" title=${opts.sideBreakdown}
                          >${opts.sideBreakdown}</span
                        >
                        ${capTip !== null ? html`<span class="mv-sr-only">${capTip}</span>` : nothing}
                      `
                    : html`
                        <span class="mv-flow-meta" aria-hidden="true">${pctText}</span>
                        <span class="mv-sr-only">${capTip}</span>
                      `
                }
              </span>
            `
          : nothing
      }
    `;
    const entityId = opts.entityId?.trim() || "";
    const cellClass = `mv-flow-cell is-${opts.stream}`;
    if (entityId) {
      return html`
        <button
          type="button"
          class=${cellClass}
          title=${capTip ?? nothing}
          @click=${() => dispatchMoreInfo(this, entityId)}
        >
          ${content}
        </button>
      `;
    }
    return html`<div class=${cellClass} title=${capTip ?? nothing}>${content}</div>`;
  }

  private _renderKpis(
    data: HouseOverviewPayload,
    lang: string,
    house: HouseLabels,
    common: CommonLabels,
  ): TemplateResult {
    const gw = data.gateway_entities;
    const totals = computeEffectiveHouseTotals(data);
    const gauge = computeBalanceGauge(data, house, common);
    const capacity = computeHouseAirflowCapacity(data);
    const balanceEntityId = gw.gateway_airflow_delta?.trim() || "";
    const isCrossVent = data.active_cross_ventilation.active;
    const isCrossVentUnbalanced = isCrossVent && gauge.known && gauge.direction !== "balanced";
    const canAnimate =
      data.gateway_connected !== false &&
      data.available_unit_count > 0 &&
      (totals.complete || totals.partial);
    const houseMax =
      capacity.maxTotalAirflow > 0
        ? capacity.maxTotalAirflow
        : resolveHouseAirflowCap(data) * Math.max(1, data.configured_unit_count);
    const flowMotionOpts = {
      supplyFlow: totals.supply,
      extractFlow: totals.extract,
      supplyMax: houseMax,
      extractMax: houseMax,
      active: canAnimate,
    };
    const { supplyDur, extractDur, interiorDur } =
      computeHouseFlowAnimationDurations(flowMotionOpts);
    this._lastFlowRates = computeHouseFlowAnimationRates(flowMotionOpts);
    const { supplyWidth, extractWidth } = computeImbalanceStrokeWidths(
      totals.supply,
      totals.extract,
      isCrossVentUnbalanced,
    );
    const houseSvg = renderHouseFlowSvg({
      uid: this._svgUid,
      variant: "overview",
      crossVent: isCrossVent,
      unbalanced: isCrossVentUnbalanced,
      supplyDur,
      extractDur,
      interiorDur,
      supplyActive: this._lastFlowRates.supplyRate > 0,
      extractActive: this._lastFlowRates.extractRate > 0,
      interiorActive: this._lastFlowRates.interiorRate > 0,
      supplyWidth,
      extractWidth,
      paused: this._animVis.paused,
    });
    const supplyBreakdown = isCrossVent
      ? formatCrossVentSideBreakdown(
          data.units,
          "supply",
          data.active_cross_ventilation.supply_units,
          lang,
        )
      : null;
    const extractBreakdown = isCrossVent
      ? formatCrossVentSideBreakdown(
          data.units,
          "extract",
          data.active_cross_ventilation.extract_units,
          lang,
        )
      : null;
    const partialCountText = totals.partial
      ? _interpolate(house.partial_totals_count, {
          online: totals.reportingCount,
          total: totals.totalCount,
        })
      : null;

    const renderBalanceTrack = (): TemplateResult => html`
      <span class="mv-balance-track" aria-hidden="true">
        <span class="mv-balance-center"></span>
        <span
          class="mv-balance-fill dir-negative"
          style=${`width: ${gauge.direction === "negative" ? gauge.fillWidthPct : 0}%;`}
        ></span>
        <span
          class="mv-balance-fill dir-positive"
          style=${`width: ${gauge.direction === "positive" ? gauge.fillWidthPct : 0}%;`}
        ></span>
      </span>
    `;

    const isStopped = gauge.known && totals.supply === 0 && totals.extract === 0 && !isCrossVent;
    const pillLabel =
      isCrossVent && gauge.direction === "balanced"
        ? house.cross_vent_studio_btn
        : isStopped
          ? common.mode_off
          : gauge.directionLabel;
    const pillToneClass =
      isCrossVent && gauge.direction === "balanced"
        ? "is-cross"
        : isStopped
          ? "is-off"
          : gauge.direction === "balanced"
            ? "is-balanced"
            : "is-imbalance";

    const initOnlyIncomplete = !totals.complete && areMissingTotalsInitializingOnly(data);

    const renderBalanceCell = (): TemplateResult => {
      if (!totals.complete) {
        const pillBaseLabel = initOnlyIncomplete
          ? house.totals_initializing
          : house.totals_incomplete;
        const incompleteTip = _interpolate(
          initOnlyIncomplete ? house.totals_initializing_tooltip : house.totals_incomplete_tooltip,
          {
            units: data.unknown_units.join(", "),
          },
        );
        const incompleteChipLabel = partialCountText
          ? `${pillBaseLabel} (${partialCountText})`
          : pillBaseLabel;
        return html`
          <div class="mv-flow-cell mv-balance-cell mv-hf-center">
            <span class="mv-hf-stage">
              ${houseSvg}
              <span class="mv-hf-overlay">
                <span class="mv-sr-only">${house.total_balance}</span>
                ${
                  gauge.known
                    ? html`
                        <span class="mv-hf-val-row">
                          <span class="mv-hf-val">${gauge.deltaValue}</span>
                          <span class="mv-hf-unit">${common.m3h_unit}</span>
                        </span>
                        <span class="mv-hf-dir ${pillToneClass}" title=${pillLabel}
                          >${pillLabel}</span
                        >
                      `
                    : html`<span class="mv-hf-val is-muted" aria-hidden="true">—</span>`
                }
              </span>
            </span>
            ${gauge.known ? renderBalanceTrack() : nothing}
            ${renderEntityChip(this, {
              label: incompleteChipLabel,
              tone: initOnlyIncomplete ? "" : "warn",
              muted: initOnlyIncomplete,
              compact: true,
              entityId: balanceEntityId || undefined,
              extraClass: "mv-incomplete-wrap",
              tooltip:
                data.unknown_units.length > 0
                  ? { text: incompleteTip, label: pillBaseLabel }
                  : undefined,
            })}
          </div>
        `;
      }
      const balanceContent = html`
        <span class="mv-hf-stage">
          ${houseSvg}
          <span class="mv-hf-overlay">
            <span class="mv-sr-only">${house.total_balance}</span>
            <span class="mv-hf-val-row">
              <span class="mv-hf-val">${gauge.deltaValue}</span>
              <span class="mv-hf-unit">${common.m3h_unit}</span>
            </span>
            <span class="mv-hf-dir ${pillToneClass}" title=${pillLabel}>${pillLabel}</span>
          </span>
        </span>
        ${renderBalanceTrack()}
      `;
      if (balanceEntityId) {
        return html`
          <button
            type="button"
            class="mv-flow-cell mv-balance-cell mv-hf-center"
            @click=${() => dispatchMoreInfo(this, balanceEntityId)}
          >
            ${balanceContent}
          </button>
        `;
      }
      return html`<div class="mv-flow-cell mv-balance-cell mv-hf-center">${balanceContent}</div>`;
    };

    return html`
      <div class="mv-house-kpis ${isCrossVent ? "is-crossvent" : ""}">
        <div class="mv-house-kpis-grid">
          ${this._renderFlowStreamCell({
            stream: "supply",
            icon: "mdi:arrow-right-circle-outline",
            label: house.total_supply,
            flow: totals.supply,
            partialCountText,
            pct: capacity.supplyPct,
            maxTotalAirflow: capacity.maxTotalAirflow,
            sideBreakdown: supplyBreakdown,
            entityId: gw.gateway_supply_air_flow,
            initializing: initOnlyIncomplete,
            lang,
            house,
            common,
          })}
          ${renderBalanceCell()}
          ${this._renderFlowStreamCell({
            stream: "extract",
            icon: "mdi:arrow-left-circle-outline",
            label: house.total_extract,
            flow: totals.extract,
            partialCountText,
            pct: capacity.extractPct,
            maxTotalAirflow: capacity.maxTotalAirflow,
            sideBreakdown: extractBreakdown,
            entityId: gw.gateway_extract_air_flow,
            initializing: initOnlyIncomplete,
            lang,
            house,
            common,
          })}
        </div>
      </div>
    `;
  }

  private _renderThermalChips(
    data: HouseOverviewPayload,
    lang: string,
    common: CommonLabels,
  ): TemplateResult | typeof nothing {
    const gw = data.gateway_entities;
    const pairs: Array<{
      readonly powerW: number | null;
      readonly energyKwh: number | null;
      readonly icon: string;
      readonly label: string;
      readonly powerEntity: string | undefined;
      readonly energyEntity: string | undefined;
      readonly tone: "ok" | "warn";
    }> = [
      {
        powerW: data.heat_recovery_power_w,
        energyKwh: data.heat_recovery_energy_kwh,
        icon: "mdi:fire-circle",
        label: common.heat_recovery,
        powerEntity: gw.gateway_heat_recovery_power,
        energyEntity: gw.gateway_heat_recovery_energy,
        tone: "ok",
      },
      {
        powerW: data.heat_loss_power_w,
        energyKwh: data.heat_loss_energy_kwh,
        icon: "mdi:thermometer-minus",
        label: common.heat_loss,
        powerEntity: gw.gateway_heat_loss_power,
        energyEntity: gw.gateway_heat_loss_energy,
        tone: "warn",
      },
    ];
    const chips: TemplateResult[] = [];
    for (const pair of pairs) {
      const powerVal = _isFiniteNumber(pair.powerW) ? pair.powerW : null;
      const energyVal = _isFiniteNumber(pair.energyKwh) ? pair.energyKwh : null;
      if (powerVal === null && energyVal === null) continue;
      const parts: string[] = [];
      if (powerVal !== null) {
        parts.push(`${formatDecimal(powerVal, 0, lang)}\u00a0W`);
      }
      if (energyVal !== null) {
        parts.push(`${formatDecimal(energyVal, 1, lang)}\u00a0kWh`);
      }
      const powerEntity = pair.powerEntity?.trim() || undefined;
      const energyEntity = pair.energyEntity?.trim() || undefined;
      const entityId =
        powerVal !== null ? (powerEntity ?? energyEntity) : (energyEntity ?? powerEntity);
      chips.push(
        renderEntityChip(this, {
          icon: pair.icon,
          label: `${pair.label}: ${parts.join(" · ")}`,
          entityId,
          tone: pair.tone,
        }),
      );
    }
    if (!chips.length) return nothing;
    return html`<div class="mv-thermal-row">${chips}</div>`;
  }

  private _renderVentilationConcept(
    data: HouseOverviewPayload,
    lang: string,
    house: HouseLabels,
    common: CommonLabels,
  ): TemplateResult | typeof nothing {
    const concept = data.ventilation_concept;
    if (!concept) return nothing;

    const levelTone = dinLevelTone(concept.level_reached);
    const levelLabel = dinLevelLabel(concept.level_reached, house, common);
    const levelIcon = dinLevelIcon(concept.level_reached);
    const coverage = computeDinCoverage(concept, house, lang);
    const stages = buildDinTargetStages(concept, house, common, lang);
    const segmentFills = dinStageSegmentFills(concept);
    const targetRatioLabel = formatDinTargetRatio(concept, house, common, lang);
    const sourceLabel = formatDinSourceLabel(concept, house, lang);
    const underVentBanner = formatDinUnderVentBanner(concept, house, lang);
    const hasTopUnderVentAlert = data.alerts.some((a) => a.code === "din_under_ventilation");
    const roomAchItems = collectRoomAirChangeRates(data.units, lang);
    const houseAchSummary = formatDinHouseAirChange(concept, house, lang);
    const entityId = resolveDinEntityId(concept);
    const allowRoomNav = this._config.room_navigation_enabled === true;
    const hasCurrentFlow = _isFiniteNumber(concept.current_airflow_m3h);

    const levelChipToneCls =
      concept.level_reached === null
        ? "is-muted tone-neutral"
        : levelTone === "neutral"
          ? "tone-neutral"
          : `is-${levelTone}`;

    const showSegBar = hasCurrentFlow && stages.length > 0;
    const displayedFills = stages.map((stage) => segmentFills[_DIN_STAGE_INDEX[stage.key]]);
    const stageProgressNow =
      displayedFills.length > 0
        ? Math.round(displayedFills.reduce((sum, v) => sum + v, 0) / displayedFills.length)
        : 0;
    const progressAriaLabel = _interpolate(house.din_stage_progress_aria, { level: levelLabel });
    const stageColsStyle = stages.length !== 4 ? `--hc-din-seg-cols:${stages.length}` : nothing;

    return html`
      <details class="hc-din-disclosure">
        <summary class="hc-din-summary">
          <span class="hc-din-summary-start">
            <ha-icon
              class="hc-din-title-icon"
              icon="mdi:home-analytics"
              aria-hidden="true"
            ></ha-icon>
            <span class="hc-din-title">${house.din_section_title}</span>
          </span>
          <span class="hc-din-summary-end">
            <span class="mv-chip is-compact hc-din-level-badge ${levelChipToneCls}">
              <ha-icon icon=${levelIcon} aria-hidden="true"></ha-icon>
              <span>${levelLabel}</span>
            </span>
            ${
              coverage.label !== null
                ? html`<span class="hc-din-summary-cov">${coverage.label}</span>`
                : nothing
            }
          </span>
        </summary>

        <div class="hc-din-body">
          ${
            underVentBanner !== null
              ? hasTopUnderVentAlert
                ? html`
                    <div class="hc-din-under-vent-note">
                      <ha-icon icon="mdi:clock-alert-outline" aria-hidden="true"></ha-icon>
                      <span>${underVentBanner}</span>
                    </div>
                  `
                : renderAlertRow({
                    severity: "warning",
                    icon: "mdi:alert-outline",
                    title: underVentBanner,
                  })
              : nothing
          }

          ${
            !hasCurrentFlow
              ? html`
                  <div class="hc-din-waiting">
                    <ha-icon icon="mdi:clock-outline" aria-hidden="true"></ha-icon>
                    <span>${house.din_waiting_totals}</span>
                  </div>
                `
              : nothing
          }

          ${
            targetRatioLabel !== null || entityId !== null || showSegBar
              ? html`
                  <div class="hc-din-progress-block">
                    ${
                      targetRatioLabel !== null || entityId !== null
                        ? html`
                            <div class="hc-din-progress-head">
                              ${
                                targetRatioLabel !== null
                                  ? html`<span class="hc-din-current-flow">${targetRatioLabel}</span>`
                                  : nothing
                              }
                              ${
                                entityId !== null
                                  ? html`
                                      <button
                                        type="button"
                                        class="hc-din-details-btn"
                                        title=${common.open_details}
                                        aria-label=${`${house.din_details_btn}${formatDashSep(lang)}${house.din_section_title}`}
                                        @click=${() => dispatchMoreInfo(this, entityId)}
                                      >
                                        <span>${house.din_details_btn}</span>
                                        <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                                      </button>
                                    `
                                  : nothing
                              }
                            </div>
                          `
                        : nothing
                    }
                    ${
                      showSegBar
                        ? html`
                            <div
                              class="hc-din-seg-track"
                              role="progressbar"
                              aria-label=${progressAriaLabel}
                              aria-valuemin="0"
                              aria-valuemax="100"
                              aria-valuenow=${stageProgressNow}
                              style=${stageColsStyle}
                            >
                              ${stages.map((stage) => {
                                const fill = segmentFills[_DIN_STAGE_INDEX[stage.key]];
                                return html`
                                  <span class="hc-din-seg" data-stage=${stage.key}>
                                    <span
                                      class="hc-din-seg-fill tone-${levelTone}"
                                      style=${`inline-size: ${fill}%;`}
                                    ></span>
                                  </span>
                                `;
                              })}
                            </div>
                          `
                        : nothing
                    }
                  </div>
                `
              : nothing
          }

          ${
            stages.length > 0
              ? html`
                  <div class="hc-din-stages" role="list" style=${stageColsStyle}>
                    ${stages.map(
                      (stage) => html`
                        <div
                          class="hc-din-stage ${stage.isCurrent ? `is-current tone-${levelTone}` : ""}"
                          role="listitem"
                          aria-current=${stage.isCurrent ? "step" : nothing}
                          data-stage=${stage.key}
                        >
                          <span class="hc-din-stage-head">
                            <span class="hc-din-stage-code">${stage.code}</span>
                            ${
                              stage.isCurrent
                                ? html`
                                    <ha-icon
                                      class="hc-din-stage-check"
                                      icon="mdi:check"
                                      aria-hidden="true"
                                    ></ha-icon>
                                  `
                                : nothing
                            }
                          </span>
                          <span class="hc-din-stage-val">${stage.formattedAirflow}</span>
                          <span class="hc-din-stage-name">${stage.label}</span>
                        </div>
                      `,
                    )}
                  </div>
                `
              : nothing
          }

          ${
            roomAchItems.length > 0 || houseAchSummary !== null
              ? html`
                  <div class="hc-din-ach-block">
                    <div class="hc-din-ach-head">
                      <span class="hc-din-ach-heading">${house.din_room_ach_heading}</span>
                      ${
                        houseAchSummary !== null
                          ? html`
                              <span class="hc-din-house-ach">
                                <span
                                  class="hc-din-house-ach-text"
                                  title=${houseAchSummary.tooltip ?? nothing}
                                >
                                  ${houseAchSummary.label}
                                </span>
                                ${
                                  houseAchSummary.tooltip !== null
                                    ? html`
                                        <mv-tooltip
                                          .text=${houseAchSummary.tooltip}
                                          .label=${houseAchSummary.label}
                                        ></mv-tooltip>
                                      `
                                    : nothing
                                }
                              </span>
                            `
                          : nothing
                      }
                    </div>
                    ${
                      roomAchItems.length > 0
                        ? html`
                            <div class="hc-din-ach-chips">
                              ${roomAchItems.map((room) => {
                                const canNav = canNavigateRoom(room.navigationPath, allowRoomNav);
                                const achEntityId = canNav
                                  ? undefined
                                  : (room.entityId ?? undefined);
                                const isInteractive = canNav || Boolean(achEntityId);
                                return renderEntityChip(this, {
                                  icon: "mdi:weather-windy",
                                  label: room.label,
                                  compact: true,
                                  extraClass: isInteractive
                                    ? "hc-din-ach-chip"
                                    : "hc-din-ach-chip is-static",
                                  onClick: canNav
                                    ? () =>
                                        navigateToLovelacePath(room.navigationPath, { host: this })
                                    : undefined,
                                  entityId: achEntityId,
                                });
                              })}
                            </div>
                          `
                        : nothing
                    }
                  </div>
                `
              : nothing
          }

          <div class="hc-din-meta">
            <span class="hc-din-source">${sourceLabel}</span>
            ${
              concept.area_outside_standard_range
                ? html`
                    <span class="hc-din-area-note">
                      <ha-icon icon="mdi:information-outline" aria-hidden="true"></ha-icon>
                      <span>${house.din_area_range_note}</span>
                    </span>
                  `
                : nothing
            }
            <span class="hc-din-disclaimer">${house.din_disclaimer}</span>
          </div>
        </div>
      </details>
    `;
  }

  private _renderActionErrorBox(
    data: HouseOverviewPayload,
    house: HouseLabels,
    common: CommonLabels,
    baseDisabled: boolean,
  ): TemplateResult {
    const cleanMessage = this._actionError?.trim() || "";
    const content = cleanMessage
      ? html`
          <div class="mv-error-box">
            <span class="mv-error-msg">
              <ha-icon icon="mdi:alert-circle-outline" aria-hidden="true"></ha-icon>
              <span>${cleanMessage}</span>
            </span>
            <span class="mv-house-error-actions">
              ${
                this._retryBatch
                  ? html`
                      <button
                        type="button"
                        class="mv-retry-btn mv-house-retry-remaining"
                        data-action="retry-remaining"
                        ?disabled=${baseDisabled}
                        @click=${() => void this._retryRemainingBatch(data)}
                      >
                        <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
                        <span>${house.retry_remaining}</span>
                      </button>
                    `
                  : nothing
              }
              <button
                type="button"
                class="mv-retry-btn"
                data-action="dismiss-error"
                @click=${() => this._dismissActionError()}
              >
                <span>${common.close}</span>
              </button>
            </span>
          </div>
        `
      : nothing;

    return renderLiveRegion({
      content,
      role: "alert",
      politeness: "assertive",
      extraClass: "mv-house-error-live",
    });
  }

  private _renderActions(
    data: HouseOverviewPayload,
    house: HouseLabels,
    common: CommonLabels,
    controlsDisabled: boolean,
    baseDisabled: boolean,
  ): TemplateResult {
    const activePreset = computeActiveHousePreset(data);
    const anyPresetTargets = collectPresetModeTargets(data);
    const showSensor = hasSensorCapableUnits(data);
    const sensorState = computeHouseSensorState(data);
    const showIntensive = hasIntensiveCapableUnits(data);
    const intensiveState = computeHouseIntensiveState(data);
    const intensiveStartTargets = collectIntensiveTargets(data, true);
    const intensiveStopTargets = collectIntensiveTargets(data, false);
    const presetsDisabled = baseDisabled || anyPresetTargets.length === 0;
    const sensorDisabled = baseDisabled || sensorState.onlineCapableCount === 0;
    const presetTriggerDisabled = presetsDisabled && (!showSensor || sensorDisabled);
    const intensiveDisabled =
      baseDisabled ||
      (intensiveState.state === "partial"
        ? intensiveStartTargets.length === 0 && intensiveStopTargets.length === 0
        : intensiveState.allOnlineActive
          ? intensiveStopTargets.length === 0
          : intensiveStartTargets.length === 0);
    const cvPath = this._config.cross_ventilation_path;
    const showCrossVentPill =
      data.configured_unit_count >= 2 && (Boolean(cvPath) || this._cvFavorites.length > 0);
    const writeStatus = computeHouseWriteStatus(data, house);
    const pulseCls = this._animVis.paused ? "mv-pending-pulse is-paused" : "mv-pending-pulse";

    const hintParts: string[] = [house.preset_all_hint];
    if (showSensor) {
      hintParts.push(house.preset_sensor_tooltip);
    }
    if (showIntensive) {
      hintParts.push(house.preset_intensive_tooltip);
    }
    const actionsHint = hintParts.join(" ");

    // Compute Preset ▾ trigger label, icon, and active/partial state.
    const totalConfigured = Math.max(data.configured_unit_count, data.units.length);
    let presetTriggerLabel = house.preset_menu_label;
    let presetTriggerIcon = "mdi:fan";
    let presetTriggerStateCls = "";
    if (activePreset === "low" || activePreset === "medium" || activePreset === "high") {
      const spec = HOUSE_QUICK_PRESETS.find((p) => p.id === activePreset);
      presetTriggerLabel = housePresetLabel(activePreset, house, common);
      presetTriggerIcon = spec?.icon ?? "mdi:fan";
      presetTriggerStateCls = "is-active";
    } else if (showSensor && sensorState.activeCount > 0) {
      presetTriggerIcon = "mdi:fan-auto";
      if (sensorState.state === "all" && sensorState.allUnitsCapable) {
        presetTriggerLabel = common.mode_automatic;
        presetTriggerStateCls = "is-active";
      } else {
        const autoDenom = totalConfigured > 0 ? totalConfigured : sensorState.onlineCapableCount;
        presetTriggerLabel = `${common.mode_automatic} (${sensorState.activeCount}/${autoDenom})`;
        presetTriggerStateCls = "is-partial";
      }
    }

    const sensorMenuMeta =
      sensorState.activeCount > 0 &&
      (sensorState.state === "partial" || !sensorState.allUnitsCapable)
        ? `${sensorState.activeCount}/${totalConfigured > 0 ? totalConfigured : sensorState.onlineCapableCount}`
        : null;

    const presetMenuItems: Array<MenuItemOption | "divider"> = HOUSE_QUICK_PRESETS.map((preset) => {
      const title = housePresetLabel(preset.id, house, common);
      return {
        label: title,
        icon: preset.icon,
        active: activePreset === preset.id,
        disabled: presetsDisabled,
        role: "menuitemradio",
        onSelect: () => {
          this._closePresetMenu();
          void this._applyHousePreset(data, preset, title, house);
        },
      };
    });
    if (showSensor) {
      presetMenuItems.push("divider", {
        label: common.mode_automatic,
        icon: "mdi:fan-auto",
        meta: sensorMenuMeta,
        active: sensorState.state === "all",
        disabled: sensorDisabled,
        role: "menuitemradio",
        onSelect: () => {
          this._closePresetMenu();
          void this._applyHouseSensorMode(data, common);
        },
      });
    }

    // Intensive inline label with partial count e.g. `Intensive (1/6)`.
    const intensiveDenom = Math.max(
      intensiveState.onlineCapableCount,
      intensiveState.configuredCapableCount,
    );
    const intensiveLabel =
      intensiveState.state === "partial"
        ? `${common.intensive} (${intensiveState.activeCount}/${intensiveDenom})`
        : common.intensive;
    const intensiveStateCls =
      intensiveState.state === "all"
        ? "is-active"
        : intensiveState.state === "partial"
          ? "is-partial"
          : "";

    // Cross-ventilation menu items when >= 1 local favorite exists.
    const cvMenuItems: Array<MenuItemOption | "divider"> = this._cvFavorites.map((fav) => {
      const resolved = resolveHouseCrossVentFavorite(fav, data);
      const baseMeta = `${fav.supply_units.length}→${fav.extract_units.length} · ${fav.airflow}\u00a0${common.m3h_unit}`;
      const meta = fav.balance_airflow
        ? baseMeta
        : `${baseMeta} · ${house.cross_vent_unbalanced_badge}`;
      const canRunDirect = resolved.canInvoke && !baseDisabled;
      const canFallbackStudio = Boolean(cvPath);
      return {
        label: fav.name,
        icon: "mdi:star-outline",
        meta,
        extraClass: fav.balance_airflow ? undefined : "mv-house-fav-unbalanced",
        disabled: this._busy || (!canRunDirect && !canFallbackStudio),
        role: "menuitem",
        onSelect: () => {
          this._closeCvMenu();
          if (canRunDirect) {
            void this._applyCrossVentFavorite(data, fav, resolved, house);
          } else if (cvPath) {
            navigateToLovelacePath(cvPath, { host: this });
          }
        },
      };
    });
    if (cvPath) {
      cvMenuItems.push("divider", {
        label: house.cross_vent_open_studio_menu,
        icon: "mdi:swap-horizontal-bold",
        role: "menuitem",
        onSelect: () => {
          this._closeCvMenu();
          navigateToLovelacePath(cvPath, { host: this });
        },
      });
    }

    const busyLabel =
      this._busyDoneCount > 0 && this._busyTargetCount > 1
        ? _interpolate(house.batch_progress, {
            done: this._busyDoneCount,
            total: this._busyTargetCount,
          })
        : _interpolate(this._busyTargetCount === 1 ? house.applying_one : house.applying, {
            count: this._busyTargetCount,
          });

    return html`
      <div class="mv-actions-block">
        <div class="mv-actions-head">
          <div class="mv-actions-head-left">
            <span>${house.quick_actions}</span>
            <mv-tooltip .text=${actionsHint} .label=${house.quick_actions}></mv-tooltip>
            <span
              class="mv-house-status-live"
              role="status"
              aria-live="polite"
              aria-atomic="true"
            >
              ${
                this._busy
                  ? renderEntityChip(this, {
                      icon: "mdi:progress-clock",
                      label: html`<span class="mv-chip-truncate">${busyLabel}</span>`,
                      tone: "info",
                      compact: true,
                      extraClass: pulseCls,
                    })
                  : writeStatus
                    ? renderEntityChip(this, {
                        icon: writeStatus.icon,
                        label: html`<span class="mv-chip-truncate">${writeStatus.label}</span>`,
                        tone: writeStatus.tone,
                        compact: true,
                        extraClass: writeStatus.kind === "pending" ? pulseCls : undefined,
                        tooltip: { text: writeStatus.tooltip, label: writeStatus.label },
                      })
                    : nothing
              }
            </span>
          </div>
        </div>

        <div class="mv-presets-row" aria-busy=${this._busy ? "true" : nothing}>
          <div class="mv-menu-anchor" data-menu="preset">
            <button
              type="button"
              class="mv-btn-secondary mv-preset-btn mv-preset-menu-trigger ${presetTriggerStateCls} ${this._presetMenuOpen ? "is-active" : ""}"
              aria-haspopup="menu"
              aria-expanded=${this._presetMenuOpen ? "true" : "false"}
              ?disabled=${presetTriggerDisabled}
              @click=${() => this._togglePresetMenu()}
              @keydown=${(ev: KeyboardEvent) => this._onMenuTriggerKeyDown(ev, "preset")}
            >
              <ha-icon icon=${presetTriggerIcon} aria-hidden="true"></ha-icon>
              <span>${presetTriggerLabel}</span>
              <ha-icon
                class="mv-house-chevron ${this._presetMenuOpen ? "is-open" : ""}"
                icon="mdi:chevron-down"
                aria-hidden="true"
              ></ha-icon>
            </button>
            ${renderMenuPanel({
              open: this._presetMenuOpen,
              items: presetMenuItems,
              ariaLabel: house.preset_menu_label,
              align: "start",
              onClose: () => this._closePresetMenu(true),
              restoreFocusTo:
                this.shadowRoot?.querySelector<HTMLElement>(".mv-preset-menu-trigger"),
            })}
          </div>

          ${
            showIntensive
              ? html`
                  <button
                    type="button"
                    class="mv-btn-secondary mv-preset-btn mv-preset-intensive ${intensiveStateCls}"
                    aria-pressed=${
                      intensiveState.state === "partial"
                        ? nothing
                        : intensiveState.state === "all"
                          ? "true"
                          : "false"
                    }
                    aria-expanded=${
                      intensiveState.state === "partial"
                        ? this._confirm.is("intensive_partial")
                          ? "true"
                          : "false"
                        : nothing
                    }
                    aria-controls=${
                      intensiveState.state === "partial" && this._confirm.is("intensive_partial")
                        ? "mv-house-intensive-confirm-bar"
                        : nothing
                    }
                    ?disabled=${intensiveDisabled}
                    @click=${() => this._onIntensiveClick(data, house)}
                  >
                    <ha-icon icon="mdi:fan-plus" aria-hidden="true"></ha-icon>
                    <span>${intensiveLabel}</span>
                  </button>
                `
              : nothing
          }

          ${
            showCrossVentPill
              ? this._cvFavorites.length > 0
                ? html`
                    <div class="mv-menu-anchor" data-menu="cv">
                      <button
                        type="button"
                        class="mv-btn-secondary mv-preset-btn mv-preset-cv ${data.active_cross_ventilation.active || this._cvMenuOpen ? "is-active" : ""}"
                        aria-haspopup="menu"
                        aria-expanded=${this._cvMenuOpen ? "true" : "false"}
                        ?disabled=${this._busy}
                        @click=${() => this._toggleCvMenu()}
                        @keydown=${(ev: KeyboardEvent) => this._onMenuTriggerKeyDown(ev, "cv")}
                      >
                        <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
                        <span>${house.cross_vent_studio_btn}</span>
                        <ha-icon
                          class="mv-house-chevron ${this._cvMenuOpen ? "is-open" : ""}"
                          icon="mdi:chevron-down"
                          aria-hidden="true"
                        ></ha-icon>
                      </button>
                      ${renderMenuPanel({
                        open: this._cvMenuOpen,
                        items: cvMenuItems,
                        ariaLabel: house.cross_vent_favorites_heading,
                        align: "start",
                        extraClass: "mv-house-fav-menu",
                        footer: html`<span>${house.cross_vent_browser_local}</span>`,
                        onClose: () => this._closeCvMenu(true),
                        restoreFocusTo:
                          this.shadowRoot?.querySelector<HTMLElement>(".mv-preset-cv"),
                      })}
                    </div>
                  `
                : html`
                    <button
                      type="button"
                      class="mv-btn-secondary mv-preset-btn mv-preset-cv ${data.active_cross_ventilation.active ? "is-active" : ""}"
                      @click=${() => {
                        if (cvPath) navigateToLovelacePath(cvPath, { host: this });
                      }}
                    >
                      <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
                      <span>${house.cross_vent_studio_btn}</span>
                      <ha-icon
                        class="mv-house-chevron"
                        icon="mdi:chevron-right"
                        aria-hidden="true"
                      ></ha-icon>
                    </button>
                  `
              : nothing
          }

          <button
            type="button"
            class="mv-btn-secondary mv-preset-btn mv-preset-custom ${this._customOpen ? "is-active" : ""}"
            aria-expanded=${this._customOpen ? "true" : "false"}
            aria-controls=${this._customOpen ? "mv-house-custom-panel" : nothing}
            ?disabled=${controlsDisabled}
            @click=${() => this._toggleCustomSlider(data)}
          >
            <ha-icon icon="mdi:tune-variant" aria-hidden="true"></ha-icon>
            <span>${house.preset_custom}</span>
            <ha-icon
              class="mv-house-chevron ${this._customOpen ? "is-open" : ""}"
              icon="mdi:chevron-down"
              aria-hidden="true"
            ></ha-icon>
          </button>

          <button
            type="button"
            class="mv-btn-secondary mv-preset-btn mv-preset-off ${this._confirm.is("all_off") ? "is-confirming" : ""} ${activePreset === "off" ? "is-active" : ""}"
            aria-expanded=${this._confirm.is("all_off") ? "true" : "false"}
            aria-controls=${this._confirm.is("all_off") ? "mv-house-confirm-bar" : nothing}
            ?disabled=${controlsDisabled}
            @click=${() => this._toggleConfirmAllOff()}
          >
            <ha-icon icon="mdi:power-off" aria-hidden="true"></ha-icon>
            <span>${housePresetLabel("off", house, common)}</span>
          </button>
        </div>
      </div>
    `;
  }

  private _renderActionDrawers(
    data: HouseOverviewPayload,
    house: HouseLabels,
    common: CommonLabels,
    lang: string,
    controlsDisabled: boolean,
    baseDisabled: boolean,
    airflowTargetCount: number,
  ): TemplateResult | typeof nothing {
    if (!this._confirm.isOpen && !this._customOpen) {
      return nothing;
    }
    const roomLabels = resolveCardLabels(ROOM_CARD_I18N, lang);
    const cap = resolveHouseAirflowCap(data);
    const committedSupply = _clampAirflow(this._customSupply, cap);
    const committedExtract = _clampAirflow(
      this._customCoupled ? this._customSupply : this._customExtract,
      cap,
    );
    const displaySupply = _clampAirflow(this._customSupplyPreview ?? committedSupply, cap);
    const displayExtract = _clampAirflow(
      this._customCoupled
        ? (this._customSupplyPreview ?? committedSupply)
        : (this._customExtractPreview ?? committedExtract),
      cap,
    );
    const isZeroCustom = displaySupply === 0 && displayExtract === 0;
    const isCustomImbalanced = displaySupply !== displayExtract;
    const customHeadline =
      displaySupply === displayExtract
        ? `${displaySupply}\u00a0${common.m3h_unit}`
        : `↑ ${displaySupply} · ↓ ${displayExtract}\u00a0${common.m3h_unit}`;
    const customApplyValue =
      displaySupply === displayExtract ? displaySupply : `${displaySupply}/${displayExtract}`;

    const confirmText =
      airflowTargetCount < data.configured_unit_count
        ? _interpolate(house.confirm_all_off_partial, {
            count: airflowTargetCount,
            total: data.configured_unit_count,
          })
        : _interpolate(house.confirm_all_off, { count: airflowTargetCount });

    const intensiveState = computeHouseIntensiveState(data);
    const intensiveStartTargets = collectIntensiveTargets(data, true);
    const intensiveStopTargets = collectIntensiveTargets(data, false);
    const intensiveDenom = Math.max(
      intensiveState.onlineCapableCount,
      intensiveState.configuredCapableCount,
    );
    const intensiveConfirmTitle = _interpolate(house.intensive_partial_title, {
      active: intensiveState.activeCount,
      total: intensiveDenom,
    });

    return html`
      ${
        this._confirm.is("all_off")
          ? html`
              <div
                id="mv-house-confirm-bar"
                class="mv-confirm-bar is-warn"
                role="region"
                aria-label=${house.confirm_all_off_label}
                @keydown=${this._confirm.handleKeydown}
              >
                <span>${confirmText}</span>
                <div class="mv-confirm-actions">
                  <button
                    type="button"
                    class="mv-btn-secondary mv-confirm-cancel"
                    @click=${this._confirm.cancel}
                  >
                    ${common.cancel}
                  </button>
                  <button
                    type="button"
                    class="mv-btn-secondary is-danger"
                    ?disabled=${controlsDisabled}
                    @click=${() =>
                      void this._applyHouseAirflow(
                        data,
                        0,
                        0,
                        {
                          full: house.toast_house_off,
                          partial: house.toast_house_off_partial,
                        },
                        { closeCustomOnStart: true, restoreFocusSelector: ".mv-preset-off" },
                      )}
                  >
                    ${house.confirm_all_off_btn}
                  </button>
                </div>
              </div>
            `
          : nothing
      }
      ${
        this._confirm.is("intensive_partial") && intensiveState.state === "partial"
          ? html`
              <div
                id="mv-house-intensive-confirm-bar"
                class="mv-confirm-bar is-warn"
                role="region"
                aria-label=${intensiveConfirmTitle}
                @keydown=${this._confirm.handleKeydown}
              >
                <span>${intensiveConfirmTitle}</span>
                <div class="mv-confirm-actions">
                  <button
                    type="button"
                    class="mv-btn-secondary mv-confirm-cancel"
                    @click=${this._confirm.cancel}
                  >
                    ${common.cancel}
                  </button>
                  ${
                    intensiveStopTargets.length > 0
                      ? html`
                          <button
                            type="button"
                            class="mv-btn-secondary"
                            data-action="intensive-stop-active"
                            ?disabled=${baseDisabled}
                            @click=${() => void this._toggleHouseIntensive(data, true, house)}
                          >
                            ${_interpolate(house.intensive_stop_active, {
                              count: intensiveStopTargets.length,
                            })}
                          </button>
                        `
                      : nothing
                  }
                  ${
                    intensiveStartTargets.length > 0
                      ? html`
                          <button
                            type="button"
                            class="mv-btn-tonal"
                            data-action="intensive-start-remaining"
                            ?disabled=${baseDisabled}
                            @click=${() => void this._toggleHouseIntensive(data, false, house)}
                          >
                            ${_interpolate(house.intensive_start_remaining, {
                              count: intensiveStartTargets.length,
                            })}
                          </button>
                        `
                      : nothing
                  }
                </div>
              </div>
            `
          : nothing
      }
      ${
        this._customOpen
          ? html`
              <div
                id="mv-house-custom-panel"
                class="mv-custom-panel"
                role="region"
                aria-label=${house.custom_panel_label}
              >
                <div class="mv-custom-head">
                  <span class="mv-custom-headline">${customHeadline}</span>
                  <span class="mv-custom-link-status">
                    ${this._customCoupled ? roomLabels.coupled_label : roomLabels.uncoupled_label}
                  </span>
                </div>

                ${renderLiveRegion({
                  role: "alert",
                  politeness: "assertive",
                  extraClass: "mv-custom-warn-live",
                  content: isCustomImbalanced
                    ? renderAlertRow({
                        severity: "warning",
                        icon: "mdi:alert-outline",
                        title: _interpolate(house.custom_imbalance_warning, {
                          delta: _formatSignedDelta(displaySupply - displayExtract),
                        }),
                      })
                    : nothing,
                })}

                <div class="mv-custom-sliders">
                  ${renderCouplingBracket({
                    linked: this._customCoupled,
                    disabled: controlsDisabled,
                    ariaLabel: roomLabels.link_toggle_aria,
                    title: `${this._customCoupled ? roomLabels.coupled_label : roomLabels.uncoupled_label} — ${roomLabels.link_toggle_aria}`,
                    extraClass: "mv-custom-bracket",
                    onClick: () => this._toggleCustomCoupled(cap),
                  })}
                  <div class="mv-custom-slider-rows">
                    <div class="mv-custom-slider-row">
                      <span class="mv-custom-slider-label is-supply">
                        <ha-icon icon="mdi:arrow-right-circle-outline" aria-hidden="true"></ha-icon>
                        <span>${common.supply}</span>
                      </span>
                      <mv-airflow-slider
                        data-stream="supply"
                        .value=${live(displaySupply)}
                        .min=${0}
                        .max=${cap}
                        .tone=${this._customCoupled ? "balanced" : "supply"}
                        .disabled=${controlsDisabled}
                        .label=${common.supply}
                        .unitLabel=${common.m3h_unit}
                        @airflow-preview=${(ev: CustomEvent<{ value?: unknown }>) =>
                          this._onCustomSliderPreview("supply", ev)}
                        @airflow-commit=${(ev: CustomEvent<{ value?: unknown }>) =>
                          this._onCustomSliderCommit("supply", ev)}
                        @airflow-cancel=${() => this._onCustomSliderCancel("supply")}
                      ></mv-airflow-slider>
                    </div>
                    <div class="mv-custom-slider-row">
                      <span class="mv-custom-slider-label is-extract">
                        <ha-icon icon="mdi:arrow-left-circle-outline" aria-hidden="true"></ha-icon>
                        <span>${common.extract}</span>
                      </span>
                      <mv-airflow-slider
                        data-stream="extract"
                        .value=${live(displayExtract)}
                        .min=${0}
                        .max=${cap}
                        .tone=${this._customCoupled ? "balanced" : "extract"}
                        .disabled=${controlsDisabled}
                        .label=${common.extract}
                        .unitLabel=${common.m3h_unit}
                        @airflow-preview=${(ev: CustomEvent<{ value?: unknown }>) =>
                          this._onCustomSliderPreview("extract", ev)}
                        @airflow-commit=${(ev: CustomEvent<{ value?: unknown }>) =>
                          this._onCustomSliderCommit("extract", ev)}
                        @airflow-cancel=${() => this._onCustomSliderCancel("extract")}
                      ></mv-airflow-slider>
                    </div>
                  </div>
                </div>

                <div class="mv-custom-foot">
                  ${
                    isZeroCustom
                      ? html`<span class="mv-custom-guard-hint">${house.custom_use_all_off}</span>`
                      : nothing
                  }
                  <div class="mv-custom-actions">
                    <button
                      type="button"
                      class="mv-btn-secondary"
                      ?disabled=${this._busy}
                      @click=${() => this._cancelCustomPanel()}
                    >
                      ${common.cancel}
                    </button>
                    <button
                      type="button"
                      class="mv-btn-tonal"
                      ?disabled=${controlsDisabled || isZeroCustom}
                      aria-busy=${this._busy ? "true" : nothing}
                      @click=${() =>
                        void this._applyHouseAirflow(
                          data,
                          displaySupply,
                          displayExtract,
                          {
                            full: house.toast_house_sent,
                            partial: house.toast_house_sent_partial,
                          },
                          {
                            closeCustomOnSuccess: true,
                            forbidAllZero: true,
                            restoreFocusSelector: ".mv-preset-custom",
                          },
                        )}
                    >
                      <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
                      <span>
                        ${_interpolate(house.custom_apply, { value: customApplyValue })}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            `
          : nothing
      }
    `;
  }

  protected override render(): TemplateResult {
    const lang = this._lang();
    const common = resolveCardLabels(COMMON_UI_I18N, lang);
    const house = resolveCardLabels(HOUSE_CARD_I18N, lang);
    const data = this._widget.data;
    const chrome = renderCardChromeState({
      loading: !data,
      hasData: Boolean(data?.found),
      error: this._widget.error,
      errorFirst: true,
      lang,
      skeletonHeights: [20, 54, 34],
      onRetry: this._widget.retry,
      emptyMessage: data && !data.found ? common.no_units : null,
      emptyIcon: "mdi:air-filter",
    });
    if (chrome) return chrome;
    const resolvedData = data as HouseOverviewPayload;

    if (resolvedData.configured_unit_count === 0) {
      const canNavMaintenance = canNavigateRoom(
        _MAINTENANCE_VIEW_PATH,
        this._config.room_navigation_enabled === true,
      );
      return html`
        <ha-card>
          ${
            this._config.show_header === false
              ? nothing
              : renderCardHeader({
                  icon:
                    resolvedData.gateway_connected === false
                      ? "mdi:lan-disconnect"
                      : "mdi:home-thermometer-outline",
                  badgeTone: resolvedData.gateway_connected === false ? "error" : "info",
                  title: house.title,
                  heading: true,
                })
          }
          <div class="mv-stack">
            ${renderPostLoadErrorBanner(this._widget.error, common.retry, this._widget.retry)}
            <div class="mv-house-empty-gateway" role="status">
              <div class="mv-house-empty-head">
                <ha-icon icon="mdi:radio-tower" aria-hidden="true"></ha-icon>
                <h3 class="mv-house-empty-title">${house.empty_gateway_title}</h3>
              </div>
              <p class="mv-house-empty-body">${house.empty_gateway_body}</p>
              ${
                canNavMaintenance
                  ? html`
                      <button
                        type="button"
                        class="mv-btn-primary"
                        @click=${() =>
                          navigateToLovelacePath(_MAINTENANCE_VIEW_PATH, { host: this })}
                      >
                        <ha-icon icon="mdi:wrench-cog" aria-hidden="true"></ha-icon>
                        <span>${house.empty_gateway_open_system}</span>
                      </button>
                    `
                  : nothing
              }
            </div>
          </div>
        </ha-card>
      `;
    }

    const tone = computeHouseCardTone(resolvedData);
    const airflowTarget = resolveHouseAirflowTarget(resolvedData);
    const baseDisabled =
      this._busy ||
      !this._widget.hass ||
      resolvedData.gateway_connected === false ||
      resolvedData.available_unit_count === 0;
    const controlsDisabled = this._busy || !this._widget.hass || airflowTarget === null;

    return html`
      <ha-card class="tone-${tone}">
        ${this._renderHeader(resolvedData, lang, house, common)}

        <div class="mv-stack">
          ${renderPostLoadErrorBanner(this._widget.error, common.retry, this._widget.retry)}
          ${this._renderAlerts(resolvedData, this._visibleAlerts(resolvedData), house, common, lang)}
          ${this._renderCrossVentBanner(resolvedData, house, common, controlsDisabled, baseDisabled)}

          <div class="mv-house-body" @keydown=${this._onActionsKeyDown}>
            <div class="mv-house-main">
              ${this._renderKpis(resolvedData, lang, house, common)}
              ${this._renderActions(resolvedData, house, common, controlsDisabled, baseDisabled)}
            </div>

            ${this._renderActionErrorBox(resolvedData, house, common, baseDisabled)}

            ${this._renderActionDrawers(
              resolvedData,
              house,
              common,
              lang,
              controlsDisabled,
              baseDisabled,
              airflowTarget?.targetCount ?? resolvedData.available_unit_count,
            )}
          </div>

          ${this._renderThermalChips(resolvedData, lang, common)}
          ${this._renderVentilationConcept(resolvedData, lang, house, common)}
        </div>
      </ha-card>
    `;
  }
}
