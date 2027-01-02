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

import { html, type TemplateResult } from "lit";

import "../../components/airflow_slider.ts";
import "../../components/tooltip.ts";
import { AnimationVisibilityController } from "../../controllers/animation_visibility.ts";
import { ConfirmActionController } from "../../controllers/confirm_action.ts";
import { EscapeController } from "../../controllers/escape.ts";
import { FlowAnimationController } from "../../controllers/flow_animation.ts";
import { OutsidePointerController } from "../../controllers/outside_pointer.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N } from "../../generated/i18n/common.ts";
import { HOUSE_CARD_I18N } from "../../generated/i18n/house.ts";
import { ROOM_CARD_I18N } from "../../generated/i18n/room.ts";
import type { AlertItemPayload, HouseOverviewPayload } from "../../generated/ws_types.ts";
import { bindDialogLightDismiss, MV_DIALOG_SHELL_STYLES } from "../../shared/dialog_helper.ts";
import {
  cleanEntityId,
  isFiniteNumber,
  isGermanLang,
  resolveTemperatureUnit,
} from "../../shared/format.ts";
import { WS_COMMANDS } from "../../shared/ws_commands.ts";
import { MV_DIALOG_STYLES } from "../../styles/card_patterns.ts";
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
import { renderCardChromeState, renderPostLoadErrorBanner } from "../chrome.ts";
import type { HouseFlowAnimationRates } from "../house_flow/house-flow-logic.ts";
import { MV_HOUSE_FLOW_STYLES } from "../house_flow/house-flow-styles.ts";
import { nextHouseFlowSvgUid, syncHouseFlowAnimations } from "../house_flow/house-flow-svg.ts";
import { cardMeta } from "../meta.ts";
import { PopoutPositionController } from "../popout_position.ts";
import {
  buildEntityWatchKey,
  buildSensorReturnTargets,
  callHaService,
  canNavigateRoom,
  DEFAULT_BALANCED_RETURN_AIRFLOW,
  detectDarkTheme,
  focusShadowElement,
  interpolateTemplate,
  navigateToLovelacePath,
  planSensorReturn,
  resolveCardLabels,
  runSequentialUnitWrites,
  type SequentialUnitWriteTarget,
} from "../shared.ts";
import {
  clampHouseAirflow,
  renderHouseActionErrorBox,
  renderHouseActions,
  renderHouseAllOffConfirm,
  renderHouseCustomPanel,
  renderHouseIntensiveConfirm,
} from "./house-actions-section.ts";
import { renderHouseDinDialog, renderHouseDinTrigger } from "./house-din-section.ts";
import {
  HOUSE_COLLAPSED_ALERT_LIMIT,
  renderHouseAlerts,
  renderHouseCrossVentBanner,
  renderHouseEmptyGateway,
  renderHouseFlowKpis,
  renderHouseHeader,
  renderHouseThermalChips,
} from "./house-flow-section.ts";
import {
  type CommonLabels,
  collectIntensiveTargets,
  collectPresetModeTargets,
  collectProgramModeTargets,
  collectSensorModeTargets,
  computeActiveHousePreset,
  computeHouseCardTone,
  computeHouseIntensiveState,
  computeHouseProgramModeState,
  computeHouseSensorState,
  type DinStageApplyPlan,
  type DinStageKey,
  type DinTargetStage,
  deduplicateHouseFrostAlerts,
  defaultHouseCustomAirflow,
  dinStageConfirmAction,
  dinStageKeyFromConfirmAction,
  type HouseCardConfig,
  type HouseConfirmAction,
  type HouseCrossVentFavorite,
  type HouseCrossVentFavoriteResolution,
  type HouseLabels,
  type HouseProgramModeId,
  type HouseQuickPresetSpec,
  hasHouseFrostProtectionActive,
  houseCrossVentFavoritesStorageKey,
  isHouseFrostSplitBlocked,
  planDinStageAirflow,
  resolveHouseAirflowCap,
  resolveHouseAirflowTarget,
  resolveHouseCrossVentFavorites,
} from "./house-logic.ts";
import { HOUSE_CARD_STYLES } from "./house-styles.ts";

type PendingRetry =
  | {
      readonly kind: "batch";
      readonly targets: readonly SequentialUnitWriteTarget[];
      readonly buildSuccessToast: (completedCount: number) => string;
      readonly priorCompleted: number;
    }
  | {
      readonly kind: "action";
      readonly run: () => Promise<void>;
    };

function _formatTargetToast(
  fullTemplate: string,
  partialTemplate: string,
  targetCount: number,
  totalCount: number,
  params: Readonly<Record<string, string | number>> = {},
): string {
  const safeTotal = Math.max(0, Math.round(totalCount));
  const template = targetCount < safeTotal ? partialTemplate : fullTemplate;
  return interpolateTemplate(template, {
    ...params,
    count: targetCount,
    total: safeTotal,
  });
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
    MV_DIALOG_STYLES,
    MV_DIALOG_SHELL_STYLES,
    MV_HOUSE_FLOW_STYLES,
    HOUSE_CARD_STYLES,
  ];

  static override properties = {
    _alertsExpanded: { state: true },
    _dinOpen: { state: true },
    _presetMenuOpen: { state: true },
    _cvMenuOpen: { state: true },
    _cvFavorites: { state: true },
    _cvFavoritesFromBackend: { state: true },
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
  declare private _dinOpen: boolean;
  declare private _presetMenuOpen: boolean;
  declare private _cvMenuOpen: boolean;
  declare private _cvFavorites: readonly HouseCrossVentFavorite[];
  declare private _cvFavoritesFromBackend: boolean;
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
  declare private _retryBatch: PendingRetry | null;

  private _actionGen = 0;
  private readonly _svgUid: number;
  private readonly _animVis: AnimationVisibilityController;
  private readonly _flowAnim: FlowAnimationController;
  private readonly _confirm: ConfirmActionController<HouseConfirmAction>;
  private readonly _escape: EscapeController;
  private readonly _outsidePointer: OutsidePointerController;
  private readonly _popoutPosition: PopoutPositionController;
  private _lastFlowRates: HouseFlowAnimationRates = {
    supplyRate: 0,
    extractRate: 0,
    interiorRate: 0,
  };
  private _favoritesEntryId: string | null | undefined = undefined;
  private _storageWindow: Window | null = null;
  private _boundDinDialog: HTMLDialogElement | null = null;
  private _unbindDinLightDismiss: (() => void) | null = null;

  constructor() {
    super({
      subscribeType: WS_COMMANDS.subscribeHouseOverview,
      fallbackType: WS_COMMANDS.houseOverview,
      initialConfig: {},
    });
    this._svgUid = nextHouseFlowSvgUid();
    this._animVis = new AnimationVisibilityController(this);
    this._flowAnim = new FlowAnimationController(this);
    this._confirm = new ConfirmActionController(this, {
      isBusy: () => this._busy,
    });
    this._escape = new EscapeController(this);
    this._outsidePointer = new OutsidePointerController(this);
    this._popoutPosition = new PopoutPositionController(this);
    this._alertsExpanded = false;
    this._dinOpen = false;
    this._presetMenuOpen = false;
    this._cvMenuOpen = false;
    this._cvFavorites = [];
    this._cvFavoritesFromBackend = false;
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
      this._syncCvFavorites(this._widget.data);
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
    this._detachDinLightDismiss();
    this._closeDinDialog(false);
    this._escape.stop();
    this._outsidePointer.stop();
    this._popoutPosition.stop();
    this._detachStorageListener();
  }

  private _detachDinLightDismiss(): void {
    this._unbindDinLightDismiss?.();
    this._unbindDinLightDismiss = null;
    this._boundDinDialog = null;
  }

  private _syncDinLightDismiss(dialog: HTMLDialogElement | null): void {
    if (dialog === this._boundDinDialog) return;
    this._detachDinLightDismiss();
    if (!dialog) return;
    this._boundDinDialog = dialog;
    this._unbindDinLightDismiss = bindDialogLightDismiss(dialog, () => this._closeDinDialog(true), {
      canDismiss: () => !this._busy,
      manageAttribute: false,
    });
  }

  protected override updated(): void {
    const data = this._widget.data;
    const hasBody = Boolean(data?.found && data.configured_unit_count > 0);
    const hasOpenOverlay = this._customOpen || this._presetMenuOpen || this._cvMenuOpen;
    const hasNonDinConfirm =
      this._confirm.isOpen && dinStageKeyFromConfirmAction(this._confirm.pending) === null;
    const hasOutsideDismissible = hasOpenOverlay || (hasNonDinConfirm && !this._busy);
    this._escape.sync(this.isConnected && hasBody && hasOpenOverlay, this._onActionsKeyDown);
    this._outsidePointer.sync(
      this.isConnected && hasBody && hasOutsideDismissible,
      this._onOutsidePointerDown,
      (path) => {
        const anchor = this._activeOutsideAnchor();
        return Boolean(anchor && path.includes(anchor));
      },
    );
    const hasFloatingPopout =
      hasBody && (this._customOpen || hasNonDinConfirm || this._presetMenuOpen || this._cvMenuOpen);
    this._popoutPosition.sync(this.isConnected && hasFloatingPopout, () => [
      {
        panel: this.shadowRoot?.querySelector<HTMLElement>(".mv-house-mode-menu"),
        anchor: this.shadowRoot?.querySelector<HTMLElement>(".mv-preset-menu-trigger"),
        preferredPlacement: "below",
        topLayer: true,
        align: "start",
        minWidth: 236,
        maxHeight: 420,
      },
      {
        panel: this.shadowRoot?.querySelector<HTMLElement>(".mv-house-fav-menu"),
        anchor: this.shadowRoot?.querySelector<HTMLElement>(".mv-preset-cv"),
        preferredPlacement: "below",
        topLayer: true,
        align: "start",
        minWidth: 248,
        maxHeight: 420,
      },
      {
        panel: this.shadowRoot?.querySelector<HTMLElement>(".mv-custom-panel"),
        preferredPlacement: "below",
      },
      {
        panel: this.shadowRoot?.querySelector<HTMLElement>(".mv-house-confirm-popout"),
        preferredPlacement: "below",
      },
    ]);
    const dinDialog =
      this.shadowRoot?.querySelector<HTMLDialogElement>("dialog.hc-din-dialog") ?? null;
    this._syncDinLightDismiss(dinDialog);
    if (dinDialog) {
      if (this._dinOpen && !dinDialog.open && dinDialog.isConnected) {
        dinDialog.showModal();
        this.shadowRoot?.querySelector<HTMLButtonElement>(".hc-din-dialog-close")?.focus();
      } else if (!this._dinOpen && dinDialog.open) {
        dinDialog.close();
      }
    }
    this._flowAnim.setPaused(this._animVis.paused);
    syncHouseFlowAnimations(
      hasBody ? this.shadowRoot : null,
      this._flowAnim,
      hasBody ? this._lastFlowRates : { supplyRate: 0, extractRate: 0, interiorRate: 0 },
    );
  }

  protected override _onPayload(payload: HouseOverviewPayload): void {
    if (!payload.found || !(payload.configured_unit_count > 0) || !payload.ventilation_concept) {
      this._closeDinDialog(false);
    }
    if (
      !payload.found ||
      !(payload.configured_unit_count > 0) ||
      payload.gateway_connected === false ||
      resolveHouseAirflowTarget(payload) === null
    ) {
      this._closeDrawers();
    } else {
      this._confirm.reconcile((action) => {
        if (action === "intensive_partial") {
          return computeHouseIntensiveState(payload).state === "partial";
        }
        const dinKey = dinStageKeyFromConfirmAction(action);
        if (dinKey !== null) {
          const concept = payload.ventilation_concept;
          if (!concept) return false;
          const threshold =
            dinKey === "fl"
              ? concept.moisture_protection_m3h
              : dinKey === "rl"
                ? concept.reduced_m3h
                : dinKey === "nl"
                  ? concept.nominal_m3h
                  : concept.intensive_m3h;
          return (
            isFiniteNumber(threshold) &&
            threshold > 0 &&
            planDinStageAirflow(payload, threshold) !== null
          );
        }
        return true;
      });
      if (this._customOpen && !this._customCoupled && hasHouseFrostProtectionActive(payload)) {
        const cap = resolveHouseAirflowCap(payload);
        const synced =
          this._customSupply > 0
            ? clampHouseAirflow(this._customSupply, cap)
            : clampHouseAirflow(Math.max(this._customSupply, this._customExtract), cap);
        this._customCoupled = true;
        this._customSupply = synced;
        this._customExtract = synced;
        this._customSupplyPreview = null;
        this._customExtractPreview = null;
      }
    }
    if (this._visibleAlerts(payload).length <= HOUSE_COLLAPSED_ALERT_LIMIT) {
      this._alertsExpanded = false;
    }
    if (payload.found) {
      this._syncCvFavorites(payload);
    } else {
      this._favoritesEntryId = undefined;
      this._cvFavorites = [];
      this._cvFavoritesFromBackend = false;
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

  protected override _hassReactivitySignature(
    hass: HomeAssistant | null | undefined,
  ): string | null {
    const data = this._widget.data;
    if (!hass || !data?.found) return null;
    return resolveTemperatureUnit(hass, cleanEntityId(data.outdoor_temperature_entity_id));
  }

  private _resolveStorage(): Storage | null {
    try {
      return this.ownerDocument?.defaultView?.localStorage ?? globalThis.localStorage ?? null;
    } catch {
      return null;
    }
  }

  private _syncCvFavorites(data: Readonly<HouseOverviewPayload>): void {
    this._favoritesEntryId = data.entry_id ?? null;
    const source = resolveHouseCrossVentFavorites(data, this._resolveStorage());
    this._cvFavorites = source.favorites;
    this._cvFavoritesFromBackend = source.fromBackend;
    if (source.favorites.length === 0 && this._cvMenuOpen) {
      this._cvMenuOpen = false;
    }
  }

  private readonly _onStorage = (ev: StorageEvent): void => {
    if (this._favoritesEntryId === undefined || this._cvFavoritesFromBackend) return;
    const data = this._widget.data;
    if (!data?.found) return;
    const storage = this._resolveStorage();
    if (ev.storageArea !== null && storage !== null && ev.storageArea !== storage) return;
    if (ev.key !== null && ev.key !== houseCrossVentFavoritesStorageKey(this._favoritesEntryId)) {
      return;
    }
    this._syncCvFavorites(data);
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

  private _activeOutsideAnchor(): Element | null {
    if (this._presetMenuOpen) {
      return this.shadowRoot?.querySelector('.mv-menu-anchor[data-menu="preset"]') ?? null;
    }
    if (this._cvMenuOpen) {
      return this.shadowRoot?.querySelector('.mv-menu-anchor[data-menu="cv"]') ?? null;
    }
    if (this._customOpen) {
      return this.shadowRoot?.querySelector('.mv-menu-anchor[data-menu="custom"]') ?? null;
    }
    if (this._confirm.is("all_off")) {
      return this.shadowRoot?.querySelector('.mv-confirm-anchor[data-menu="confirm-off"]') ?? null;
    }
    return (
      this.shadowRoot?.querySelector('.mv-confirm-anchor[data-menu="confirm-intensive"]') ?? null
    );
  }

  private readonly _onOutsidePointerDown = (): void => {
    if (!this._presetMenuOpen && !this._cvMenuOpen && !this._customOpen && !this._confirm.isOpen) {
      return;
    }
    this._presetMenuOpen = false;
    this._cvMenuOpen = false;
    if (this._customOpen && !this._busy) {
      this._customOpen = false;
      this._customSupplyPreview = null;
      this._customExtractPreview = null;
    }
    if (this._confirm.isOpen && !this._busy) {
      this._confirm.close(false);
    }
  };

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
    if (!isFiniteNumber(val)) return;
    if (this._customCoupled || stream === "supply") this._customSupplyPreview = val;
    if (this._customCoupled || stream === "extract") this._customExtractPreview = val;
  }

  private _onCustomSliderCommit(
    stream: "supply" | "extract",
    ev: CustomEvent<{ value?: unknown }>,
  ): void {
    const val = ev.detail?.value;
    if (!isFiniteNumber(val)) return;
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
    const data = this._widget.data;
    if (this._customCoupled && data?.found && hasHouseFrostProtectionActive(data)) {
      const roomLabels = resolveCardLabels(ROOM_CARD_I18N, this._lang());
      showToast(roomLabels.frost_split_blocked, { host: this, kind: "warning" });
      return;
    }
    const next = !this._customCoupled;
    this._customCoupled = next;
    this._customSupplyPreview = null;
    this._customExtractPreview = null;
    if (next) {
      const synced =
        this._customSupply > 0
          ? clampHouseAirflow(this._customSupply, cap)
          : clampHouseAirflow(Math.max(this._customSupply, this._customExtract), cap);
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
          remaining.length > 0
            ? {
                kind: "batch",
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
    const retry = this._retryBatch;
    if (!retry || !this._readyHass(data)) return;
    if (retry.kind === "action") {
      await retry.run();
      return;
    }
    await this._runUnitWriteBatch(retry.targets, retry.buildSuccessToast, retry.priorCompleted);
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
    const clampedSupply = clampHouseAirflow(supplyAirflow, cap);
    const clampedExtract = clampHouseAirflow(extractAirflow, cap);
    if (options.forbidAllZero && clampedSupply === 0 && clampedExtract === 0) {
      return false;
    }
    if (isHouseFrostSplitBlocked(data, clampedSupply, clampedExtract)) {
      const roomLabels = resolveCardLabels(ROOM_CARD_I18N, this._lang());
      showToast(roomLabels.frost_split_blocked, { host: this, kind: "warning" });
      return false;
    }
    const gen = ++this._actionGen;
    const closedConfirm = this._confirm.isOpen;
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
      this._retryBatch = {
        kind: "action",
        run: async () => {
          const latest = this._widget.data;
          if (!latest?.found) return;
          await this._applyHouseAirflow(
            latest,
            clampedSupply,
            clampedExtract,
            toastTemplates,
            options,
          );
        },
      };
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
      this._retryBatch = {
        kind: "action",
        run: async () => {
          const latest = this._widget.data;
          if (!latest?.found) return;
          await this._applyCrossVentFavorite(latest, favorite, resolved, house);
        },
      };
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

  private async _applyHouseProgramMode(
    data: HouseOverviewPayload,
    mode: HouseProgramModeId,
    modeLabel: string,
    house: HouseLabels,
  ): Promise<void> {
    const hass = this._readyHass(data);
    if (!hass || computeHouseProgramModeState(data, mode).onlineCapableCount === 0) return;
    const targets = collectProgramModeTargets(data, mode);
    if (targets.length === 0) {
      this._actionError = null;
      this._retryBatch = null;
      this._closeDrawers();
      showToast(interpolateTemplate(house.toast_house_mode_already_active, { mode: modeLabel }), {
        host: this,
        kind: "info",
      });
      return;
    }
    await this._runUnitWriteBatch(
      targets.map((target) => ({
        unitName: target.unitName,
        run: () =>
          callHaService(hass, "select", "select_option", {
            entity_id: target.entityId,
            option: mode,
          }),
      })),
      (completedCount) =>
        _formatTargetToast(
          house.toast_house_preset_sent,
          house.toast_house_preset_sent_partial,
          completedCount,
          data.configured_unit_count,
          { preset: modeLabel },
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
        return interpolateTemplate(common.toast_sensor_mixed, {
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

  private _onBlockedCrossVentFavorite(
    favorite: HouseCrossVentFavorite,
    resolved: HouseCrossVentFavoriteResolution,
  ): void {
    const lang = this._lang();
    const de = isGermanLang(lang);
    const roomLabels = resolveCardLabels(ROOM_CARD_I18N, lang);
    let reason: string;
    if (resolved.blockReason === "frost") {
      reason = roomLabels.frost_split_blocked;
    } else if (resolved.blockReason === "offline" || resolved.blockReason === "gateway_offline") {
      reason = de
        ? `„${favorite.name}“ nicht ausführbar — mindestens ein Raum ist offline.`
        : `Cannot run “${favorite.name}” — at least one room is offline.`;
    } else if (resolved.blockReason === "capacity") {
      reason = de
        ? `„${favorite.name}“ überschreitet die Luftstrom-Kapazität eines Raums.`
        : `Cannot run “${favorite.name}” — airflow exceeds a room's capacity.`;
    } else {
      reason = de
        ? `„${favorite.name}“ benötigt eine Prüfung im Querlüftungs-Studio.`
        : `“${favorite.name}” needs review in the Cross-Ventilation Studio.`;
    }
    showToast(reason, { host: this, kind: "warning" });
    const cvPath = this._config.cross_ventilation_path;
    if (cvPath) {
      navigateToLovelacePath(cvPath, { host: this });
    }
  }

  private _toggleCvMenu(): void {
    if (this._busy) return;
    if (this._widget.data?.found) {
      this._syncCvFavorites(this._widget.data);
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

  private _openDinDialog(): void {
    if (this._busy) return;
    this._closeDrawers();
    this._dinOpen = true;
  }

  private _closeDinDialog(restoreFocus = false): void {
    const dialog = this.shadowRoot?.querySelector<HTMLDialogElement>("dialog.hc-din-dialog");
    if (dialog?.open) {
      dialog.close();
    }
    this._dinOpen = false;
    if (dinStageKeyFromConfirmAction(this._confirm.pending) !== null) {
      this._confirm.close(false);
    }
    if (restoreFocus) {
      focusShadowElement(this, ".hc-din-trigger");
    }
  }

  private _onDinDialogCancel(ev: Event): void {
    if (this._busy) {
      ev.preventDefault();
      return;
    }
    if (dinStageKeyFromConfirmAction(this._confirm.pending) !== null) {
      ev.preventDefault();
      this._confirm.close(true);
    }
  }

  private _onDinDialogClose(): void {
    const dialog = this.shadowRoot?.querySelector<HTMLDialogElement>("dialog.hc-din-dialog");
    if (dialog) {
      dialog.returnValue = "";
    }
    const wasOpen = this._dinOpen;
    this._dinOpen = false;
    if (dinStageKeyFromConfirmAction(this._confirm.pending) !== null) {
      this._confirm.close(false);
    }
    if (wasOpen) {
      focusShadowElement(this, ".hc-din-trigger");
    }
  }

  private _toggleConfirmDinStage(stageKey: DinStageKey): void {
    if (this._busy) return;
    this._closeNonConfirmDrawers();
    this._confirm.open(dinStageConfirmAction(stageKey), {
      open: ".mv-confirm-cancel",
      returnPrimary: `.hc-din-stage[data-stage="${stageKey}"]`,
    });
  }

  private _applyDinStage(
    data: HouseOverviewPayload,
    stage: DinTargetStage,
    plan: DinStageApplyPlan,
    house: HouseLabels,
  ): void {
    const full = interpolateTemplate(house.din_stage_toast, { stage: stage.label });
    const partial = interpolateTemplate(house.din_stage_toast_partial, { stage: stage.label });
    this._closeDinDialog(false);
    void this._applyHouseAirflow(
      data,
      plan.perUnitM3h,
      plan.perUnitM3h,
      { full, partial },
      {
        closeCustomOnStart: true,
        restoreFocusSelector: ".hc-din-trigger",
      },
    );
  }

  private _visibleAlerts(data: HouseOverviewPayload): readonly AlertItemPayload[] {
    const filtered =
      this._config.show_header !== false && data.gateway_connected === false
        ? data.alerts.filter((alert) => alert.code !== "gateway_offline")
        : data.alerts;
    return deduplicateHouseFrostAlerts(filtered, data.units, this._lang());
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
    const showHeader = this._config.show_header !== false;
    const allowRoomNav = this._config.room_navigation_enabled === true;

    if (resolvedData.configured_unit_count === 0) {
      return renderHouseEmptyGateway({
        host: this,
        data: resolvedData,
        showHeader,
        allowRoomNav,
        error: this._widget.error,
        house,
        common,
        onRetryLoad: this._widget.retry,
      });
    }

    const tone = computeHouseCardTone(resolvedData);
    const airflowTarget = resolveHouseAirflowTarget(resolvedData);
    const baseDisabled =
      this._busy ||
      !this._widget.hass ||
      resolvedData.gateway_connected === false ||
      resolvedData.available_unit_count === 0;
    const controlsDisabled = this._busy || !this._widget.hass || airflowTarget === null;
    const flowKpis = renderHouseFlowKpis({
      host: this,
      data: resolvedData,
      svgUid: this._svgUid,
      dark: detectDarkTheme(this, this._widget.hass),
      animPaused: this._animVis.paused,
      lang,
      house,
      common,
    });
    this._lastFlowRates = flowKpis.flowRates;

    return html`
      <ha-card class="tone-${tone}">
        ${renderHouseHeader({
          host: this,
          hass: this._widget.hass,
          data: resolvedData,
          showHeader,
          allowRoomNav,
          lang,
          house,
          common,
        })}

        <div class="mv-stack">
          ${renderPostLoadErrorBanner(this._widget.error, common.retry, this._widget.retry)}
          ${renderHouseAlerts({
            host: this,
            data: resolvedData,
            alerts: this._visibleAlerts(resolvedData),
            allowRoomNav,
            compactAlerts: this._config.compact_alerts === true,
            alertsExpanded: this._alertsExpanded,
            house,
            common,
            lang,
            onToggleExpanded: (expanded) => {
              this._alertsExpanded = expanded;
            },
          })}
          ${renderHouseCrossVentBanner({
            data: resolvedData,
            busy: this._busy,
            house,
            common,
            controlsDisabled,
            baseDisabled,
            onReturnBalanced: (returnFlow) =>
              void this._applyHouseAirflow(
                resolvedData,
                returnFlow,
                returnFlow,
                {
                  full: house.toast_balanced_restored,
                  partial: house.toast_balanced_restored_partial,
                },
                { closeCustomOnStart: true },
              ),
            onReturnSensor: (returnFlow) =>
              void this._returnCrossVentToSensor(resolvedData, returnFlow, house, common),
          })}

          <div class="mv-house-body" @keydown=${this._onActionsKeyDown}>
            <div class="mv-house-main">
              ${flowKpis.template}
              <div class="mv-house-side">
                ${renderHouseActions({
                  host: this,
                  data: resolvedData,
                  cvPath: this._config.cross_ventilation_path,
                  cvFavorites: this._cvFavorites,
                  cvFavoritesFromBackend: this._cvFavoritesFromBackend,
                  lang,
                  busy: this._busy,
                  busyTargetCount: this._busyTargetCount,
                  busyDoneCount: this._busyDoneCount,
                  animPaused: this._animVis.paused,
                  presetMenuOpen: this._presetMenuOpen,
                  cvMenuOpen: this._cvMenuOpen,
                  customOpen: this._customOpen,
                  customPanel: renderHouseCustomPanel({
                    data: resolvedData,
                    customOpen: this._customOpen,
                    customCoupled: this._customCoupled,
                    customSupply: this._customSupply,
                    customExtract: this._customExtract,
                    customSupplyPreview: this._customSupplyPreview,
                    customExtractPreview: this._customExtractPreview,
                    busy: this._busy,
                    house,
                    common,
                    lang,
                    controlsDisabled,
                    onToggleCustomCoupled: (cap) => this._toggleCustomCoupled(cap),
                    onCustomPreview: (stream, ev) => this._onCustomSliderPreview(stream, ev),
                    onCustomCommit: (stream, ev) => this._onCustomSliderCommit(stream, ev),
                    onCustomCancel: (stream) => this._onCustomSliderCancel(stream),
                    onCancelCustomPanel: () => this._cancelCustomPanel(),
                    onApplyCustom: (supply, extract) =>
                      void this._applyHouseAirflow(
                        resolvedData,
                        supply,
                        extract,
                        {
                          full: house.toast_house_sent,
                          partial: house.toast_house_sent_partial,
                        },
                        {
                          closeCustomOnSuccess: true,
                          forbidAllZero: true,
                          restoreFocusSelector: ".mv-preset-custom",
                        },
                      ),
                  }),
                  allOffConfirmPanel: renderHouseAllOffConfirm({
                    data: resolvedData,
                    confirm: this._confirm,
                    house,
                    common,
                    controlsDisabled,
                    airflowTargetCount:
                      airflowTarget?.targetCount ?? resolvedData.available_unit_count,
                    onConfirmAllOff: () =>
                      void this._applyHouseAirflow(
                        resolvedData,
                        0,
                        0,
                        {
                          full: house.toast_house_off,
                          partial: house.toast_house_off_partial,
                        },
                        { closeCustomOnStart: true, restoreFocusSelector: ".mv-preset-off" },
                      ),
                  }),
                  intensiveConfirmPanel: renderHouseIntensiveConfirm({
                    data: resolvedData,
                    confirm: this._confirm,
                    house,
                    common,
                    baseDisabled,
                    onToggleIntensive: (turnOff) =>
                      void this._toggleHouseIntensive(resolvedData, turnOff, house),
                  }),
                  confirm: this._confirm,
                  house,
                  common,
                  controlsDisabled,
                  baseDisabled,
                  onTogglePresetMenu: () => this._togglePresetMenu(),
                  onClosePresetMenu: (restoreFocus) => this._closePresetMenu(restoreFocus),
                  onToggleCvMenu: () => this._toggleCvMenu(),
                  onCloseCvMenu: (restoreFocus) => this._closeCvMenu(restoreFocus),
                  onMenuTriggerKeyDown: (ev, menu) => this._onMenuTriggerKeyDown(ev, menu),
                  onApplyPreset: (preset, title) =>
                    void this._applyHousePreset(resolvedData, preset, title, house),
                  onApplySensorMode: () => void this._applyHouseSensorMode(resolvedData, common),
                  onApplyProgramMode: (mode, title) =>
                    void this._applyHouseProgramMode(resolvedData, mode, title, house),
                  onIntensiveClick: () => this._onIntensiveClick(resolvedData, house),
                  onApplyCvFavorite: (fav, resolved) =>
                    void this._applyCrossVentFavorite(resolvedData, fav, resolved, house),
                  onBlockedCvFavorite: (fav, resolved) =>
                    this._onBlockedCrossVentFavorite(fav, resolved),
                  onToggleCustomSlider: () => this._toggleCustomSlider(resolvedData),
                  onToggleConfirmAllOff: () => this._toggleConfirmAllOff(),
                })}
                ${renderHouseDinTrigger({
                  data: resolvedData,
                  dinOpen: this._dinOpen,
                  lang,
                  house,
                  common,
                  onOpenDinDialog: () => this._openDinDialog(),
                })}
              </div>
            </div>

            ${renderHouseActionErrorBox({
              actionError: this._actionError,
              hasRetryBatch: Boolean(this._retryBatch),
              retryLabel:
                this._retryBatch?.kind === "batch" && this._retryBatch.priorCompleted > 0
                  ? house.retry_remaining
                  : common.retry,
              house,
              common,
              baseDisabled,
              onRetryRemaining: () => void this._retryRemainingBatch(resolvedData),
              onDismiss: () => this._dismissActionError(),
            })}
          </div>

          ${renderHouseThermalChips({
            host: this,
            data: resolvedData,
            lang,
            common,
          })}
        </div>

        ${renderHouseDinDialog({
          host: this,
          data: resolvedData,
          allowRoomNav,
          dinOpen: this._dinOpen,
          confirm: this._confirm,
          controlsDisabled,
          busy: this._busy,
          lang,
          house,
          common,
          onCloseDinDialog: () => this._closeDinDialog(true),
          onCancelDinDialog: (ev) => this._onDinDialogCancel(ev),
          onDinDialogClosed: () => this._onDinDialogClose(),
          onSelectDinStage: (stageKey) => this._toggleConfirmDinStage(stageKey),
          onConfirmDinStage: (stage, plan) => this._applyDinStage(resolvedData, stage, plan, house),
        })}
      </ha-card>
    `;
  }
}
