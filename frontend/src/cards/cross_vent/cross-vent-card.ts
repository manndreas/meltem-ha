/**
 * `custom:meltem-cross-ventilation-card` — Interactive Cross-Ventilation Studio.
 *
 * Provides 3-way unit role assignment (Supply | Unchanged | Extract), real-time
 * frost-protection, gateway-offline, capacity, and write-confirmation guards,
 * live distribution preview matching `services._distribute_airflow`, direction
 * swapping, optional scene presets, and one-click balanced return.
 */

import { html, nothing, type TemplateResult } from "lit";

import "../../components/airflow_slider.ts";
import "../../components/tooltip.ts";
import { AnimationVisibilityController } from "../../controllers/animation_visibility.ts";
import { FlowAnimationController } from "../../controllers/flow_animation.ts";
import { OutsidePointerController } from "../../controllers/outside_pointer.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N } from "../../generated/i18n/common.ts";
import { CROSS_VENT_CARD_I18N } from "../../generated/i18n/cross_vent.ts";
import type {
  CrossVentilationPayload,
  CrossVentilationUnitPayload,
} from "../../generated/ws_types.ts";
import {
  cleanEntityId,
  isFiniteNumber,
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
  MV_CROSS_BANNER_STYLES,
  MV_DIVIDER_LIST_STYLES,
  MV_SEGMENTED_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import { showToast } from "../../toast.ts";
import type { HassServiceTarget, HomeAssistant } from "../../types.ts";
import { type ConfigResetAction, MeltemWidgetCard } from "../base_card.ts";
import {
  renderActionErrorBox,
  renderAlertRow,
  renderCardChromeState,
  renderLiveRegion,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import {
  computeCrossVentPressureSummary,
  type HouseFlowAnimationRates,
} from "../house_flow/house-flow-logic.ts";
import { MV_HOUSE_FLOW_STYLES } from "../house_flow/house-flow-styles.ts";
import { nextHouseFlowSvgUid, syncHouseFlowAnimations } from "../house_flow/house-flow-svg.ts";
import { cardMeta } from "../meta.ts";
import { PopoutPositionController } from "../popout_position.ts";
import {
  buildEntityWatchKey,
  buildSensorReturnTargets,
  callHaService,
  DEFAULT_BALANCED_RETURN_AIRFLOW,
  detectDarkTheme,
  focusShadowElement,
  interpolateTemplate,
  isSensorCapableUnit,
  planSensorReturn,
  resolveCardLabels,
  runSequentialUnitWrites,
  type SequentialUnitWriteTarget,
} from "../shared.ts";
import { CrossVentFavoritesController } from "./cross-vent-favorites.ts";
import {
  type CrossVentCardConfig,
  type CrossVentCommonLabels,
  type CrossVentLabels,
  type CrossVentLocalFavorite,
  type CrossVentPlan,
  type CrossVentPresetConfig,
  type CrossVentRole,
  type CrossVentSuggestion,
  computeCrossVentCardTone,
  computeCrossVentPlan,
  computeSmartCrossVentSuggestions,
  countMissingUnitRefs,
  DEFAULT_CROSS_VENT_AIRFLOW,
  draftFromActiveCrossVent,
  MAX_LOCAL_FAVORITES,
  normalizeCrossVentConfig,
  rolesFromPreset,
  rolesFromSuggestion,
  summarizeCrossVentWriteState,
  swapRoles,
} from "./cross-vent-logic.ts";
import {
  type CrossVentActiveSource,
  type CrossVentBusyAction,
  renderCrossVentActiveBanner,
  renderCrossVentControls,
  renderCrossVentFooter,
  renderCrossVentHeader,
  renderCrossVentIssue,
  renderCrossVentPresets,
  renderCrossVentPreview,
  renderCrossVentSaveBar,
  renderCrossVentSuggestions,
  renderCrossVentSystemAlerts,
  renderCrossVentUnitRow,
  type VisibleCrossVentIssue,
} from "./cross-vent-sections.ts";
import { CROSS_VENT_CARD_STYLES } from "./cross-vent-styles.ts";

function _safeUnitMaxAirflow(units: readonly CrossVentilationUnitPayload[]): number {
  let maxCap = 0;
  for (const unit of units) {
    if (isFiniteNumber(unit.max_airflow) && unit.max_airflow > maxCap) {
      maxCap = Math.floor(unit.max_airflow);
    }
  }
  return Math.max(1, maxCap);
}

function _resolveBalancedReturnFlow(maxCommonAirflow: number): number {
  const cap =
    isFiniteNumber(maxCommonAirflow) && maxCommonAirflow >= 1 ? Math.floor(maxCommonAirflow) : 100;
  return Math.min(cap, DEFAULT_BALANCED_RETURN_AIRFLOW);
}

function _resolveBalancedReturnTarget(data: CrossVentilationPayload): HassServiceTarget | null {
  if (data.gateway_connected === false) return null;

  const onlineDeviceIds: string[] = [];
  let hasOfflineUnit = false;
  for (const unit of data.units) {
    if (!unit.available) {
      hasOfflineUnit = true;
      continue;
    }
    const deviceId = unit.device_id?.trim();
    if (deviceId) {
      onlineDeviceIds.push(deviceId);
    }
  }

  if (hasOfflineUnit) {
    return onlineDeviceIds.length > 0 ? { device_id: onlineDeviceIds } : null;
  }
  const gatewayDeviceId = data.gateway_device_id?.trim();
  if (gatewayDeviceId) {
    return { device_id: gatewayDeviceId };
  }
  return onlineDeviceIds.length > 0 ? { device_id: onlineDeviceIds } : null;
}

function _hasBothSidesForUnits(
  units: readonly CrossVentilationUnitPayload[],
  roles: Readonly<Record<string, CrossVentRole>>,
): boolean {
  let hasSupply = false;
  let hasExtract = false;
  for (const unit of units) {
    const role = ownGet(roles, unit.key);
    if (role === "supply") hasSupply = true;
    else if (role === "extract") hasExtract = true;
    if (hasSupply && hasExtract) return true;
  }
  return false;
}

function _sameStringList(a?: readonly string[], b?: readonly string[]): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  return a.every((val, idx) => val === b[idx]);
}

function _presetsEqual(a: CrossVentPresetConfig, b: CrossVentPresetConfig): boolean {
  return (
    a.name === b.name &&
    a.airflow === b.airflow &&
    a.balance_airflow === b.balance_airflow &&
    _sameStringList(a.supply_units, b.supply_units) &&
    _sameStringList(a.extract_units, b.extract_units)
  );
}

export class MeltemCrossVentilationCard extends MeltemWidgetCard<
  CrossVentCardConfig,
  CrossVentilationPayload
> {
  protected static override _meta = cardMeta("meltem-cross-ventilation-card");

  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_ALERT_STYLES,
    MV_BUTTON_STYLES,
    MV_CHIP_STYLES,
    MV_CONFIRM_BAR_STYLES,
    MV_DIVIDER_LIST_STYLES,
    MV_SEGMENTED_STYLES,
    MV_CROSS_BANNER_STYLES,
    MV_HOUSE_FLOW_STYLES,
    MV_SWITCH_STYLES,
    CROSS_VENT_CARD_STYLES,
  ];

  static override properties = {
    _roles: { state: true },
    _airflow: { state: true },
    _airflowPreview: { state: true },
    _balanceAirflow: { state: true },
    _activeSource: { state: true },
    _busyAction: { state: true },
    _actionError: { state: true },
    _retrySensorTargets: { state: true },
    _userDirty: { state: true },
  };

  declare private _roles: Record<string, CrossVentRole>;
  declare private _airflow: number;
  declare private _airflowPreview: number | null;
  declare private _balanceAirflow: boolean;
  declare private _activeSource: CrossVentActiveSource;
  declare private _busyAction: CrossVentBusyAction | null;
  declare private _actionError: string | null;
  declare private _retrySensorTargets: readonly SequentialUnitWriteTarget[] | null;
  declare private _userDirty: boolean;

  private _lastEntryId: string | null | undefined = undefined;
  private _lastAction: CrossVentBusyAction | null = null;
  private _flowRates: HouseFlowAnimationRates | null = null;
  private _actionGen = 0;
  private readonly _svgUid: number;
  private readonly _animVis: AnimationVisibilityController;
  private readonly _flowAnim: FlowAnimationController;
  private readonly _outsidePointer: OutsidePointerController;
  private readonly _popoutPosition: PopoutPositionController;
  private readonly _favs: CrossVentFavoritesController;

  constructor() {
    super({
      subscribeType: WS_COMMANDS.subscribeCrossVentilation,
      fallbackType: WS_COMMANDS.crossVentilation,
      initialConfig: {},
    });
    this._svgUid = nextHouseFlowSvgUid();
    this._animVis = new AnimationVisibilityController(this);
    this._flowAnim = new FlowAnimationController(this);
    this._outsidePointer = new OutsidePointerController(this);
    this._popoutPosition = new PopoutPositionController(this);
    this._roles = {};
    this._airflow = DEFAULT_CROSS_VENT_AIRFLOW;
    this._airflowPreview = null;
    this._balanceAirflow = true;
    this._activeSource = null;
    this._busyAction = null;
    this._actionError = null;
    this._retrySensorTargets = null;
    this._userDirty = false;
    this._favs = new CrossVentFavoritesController(this, {
      getEntryId: () => (this._widget.data?.found ? this._widget.data.entry_id : undefined),
      getHass: () => this._widget.hass,
      getLang: () => this._lang(),
      isBusy: () => this._busyAction !== null,
      onSyncFavorites: (favorites) => {
        const activeSource = this._activeSource;
        if (activeSource?.kind === "favorite" && !favorites.some((f) => f.id === activeSource.id)) {
          this._activeSource = null;
        }
      },
      onSaved: (favoriteId) => {
        this._activeSource = { kind: "favorite", id: favoriteId };
      },
      onDeleted: () => {
        // Active favorite selection is already reconciled in onSyncFavorites.
      },
    });
  }

  protected override _normalizeConfig(
    _raw: Record<string, unknown>,
    rawInput?: unknown,
  ): CrossVentCardConfig {
    return normalizeCrossVentConfig(rawInput);
  }

  protected override _configResetAction(
    prevConfig: CrossVentCardConfig,
    nextConfig: CrossVentCardConfig,
    hadConfig: boolean,
  ): ConfigResetAction {
    if (!hadConfig) {
      return "refetch";
    }
    return super._configResetAction(prevConfig, nextConfig, hadConfig);
  }

  protected override _onConfigChanged(
    prevConfig: CrossVentCardConfig,
    nextConfig: CrossVentCardConfig,
    hadConfig: boolean,
  ): void {
    const isFirst = !hadConfig;
    const prevAirflow = this._airflow;
    const prevBalance = this._balanceAirflow;
    const unitMax = this._loadedUnitMaxAirflow();
    if (isFirst || nextConfig.default_airflow !== prevConfig.default_airflow) {
      const defaultFlow = nextConfig.default_airflow ?? DEFAULT_CROSS_VENT_AIRFLOW;
      this._airflow = unitMax !== null ? Math.min(unitMax, defaultFlow) : defaultFlow;
      this._airflowPreview = null;
    }
    if (isFirst || nextConfig.default_balance_airflow !== prevConfig.default_balance_airflow) {
      this._balanceAirflow = nextConfig.default_balance_airflow ?? true;
    }

    const activeSource = this._activeSource;
    if (activeSource?.kind === "preset") {
      const nextPreset = (nextConfig.presets ?? []).find((p) => p.name === activeSource.name);
      const prevPreset = (prevConfig.presets ?? []).find((p) => p.name === activeSource.name);
      if (!nextPreset || (prevPreset && !_presetsEqual(prevPreset, nextPreset))) {
        this._activeSource = null;
      }
    }
    if (this._airflow !== prevAirflow || this._balanceAirflow !== prevBalance) {
      this._activeSource = null;
    }
  }

  protected override _onHassChanged(
    _prevHass: HomeAssistant | null | undefined,
    nextHass: HomeAssistant | null | undefined,
  ): void {
    if (!nextHass) {
      this._actionGen += 1;
      this._busyAction = null;
      this._lastAction = null;
      this._airflowPreview = null;
      this._actionError = null;
      this._retrySensorTargets = null;
      this._favs.closeSave();
      this._favs.closeDeleteConfirm();
    }
  }

  override disconnectedCallback(): void {
    this._outsidePointer.stop();
    this._popoutPosition.stop();
    super.disconnectedCallback();
    this._actionGen += 1;
    this._busyAction = null;
    this._airflowPreview = null;
    this._flowRates = null;
    this._favs.closeSave();
    this._favs.closeDeleteConfirm();
  }

  protected override updated(): void {
    this._syncFlowAnimations();
    const deleteConfirmOpen = this._favs.pendingDeleteId !== null;
    this._outsidePointer.sync(
      deleteConfirmOpen && this._busyAction === null,
      () => this._favs.closeDeleteConfirm(),
      (path) => {
        const confirmBar = this.shadowRoot?.querySelector(".mv-cv-fav-confirm");
        if (confirmBar && path.includes(confirmBar)) return true;
        return path.some(
          (node) => node instanceof Element && node.classList.contains("mv-cv-fav-delete"),
        );
      },
    );
    this._popoutPosition.sync(deleteConfirmOpen, () => [
      {
        panel: this.shadowRoot?.querySelector<HTMLElement>(".mv-cv-fav-confirm"),
        preferredPlacement: "below",
      },
    ]);
  }

  private _syncFlowAnimations(): void {
    this._flowAnim.setPaused(this._animVis.paused);
    const rates = this._flowRates;
    syncHouseFlowAnimations(
      rates ? this.shadowRoot : null,
      this._flowAnim,
      rates ?? { supplyRate: 0, extractRate: 0, interiorRate: 0 },
    );
  }

  private readonly _onAirflowPreview = (ev: CustomEvent<{ value?: unknown }>): void => {
    if (this._busyAction !== null) return;
    const val = ev.detail?.value;
    if (isFiniteNumber(val)) {
      this._airflowPreview = Math.max(1, Math.round(val));
    }
  };

  private readonly _onAirflowCommit = (ev: CustomEvent<{ value?: unknown }>): void => {
    this._airflowPreview = null;
    if (this._busyAction !== null) return;
    const val = ev.detail?.value;
    if (isFiniteNumber(val)) {
      this._setAirflow(val);
    }
  };

  private readonly _onAirflowCancel = (): void => {
    this._airflowPreview = null;
  };

  private _loadedUnitMaxAirflow(): number | null {
    const data = this._widget.data;
    if (!data?.found || data.units.length === 0) return null;
    return _safeUnitMaxAirflow(data.units);
  }

  protected override _watchKey(): string {
    const data = this._widget.data;
    if (!data?.found) return "";
    return buildEntityWatchKey(this._widget.hass?.states, [
      ...Object.values(data.gateway_entities ?? {}),
      ...data.units.flatMap((unit) => [
        unit.operation_mode_entity_id,
        ...Object.values(unit.entities ?? {}),
      ]),
    ]);
  }

  protected override _hassReactivitySignature(
    hass: HomeAssistant | null | undefined,
  ): string | null {
    const data = this._widget.data;
    if (!hass || !data?.found) return null;
    const units: string[] = [];
    for (const unit of data.units) {
      units.push(
        resolveTemperatureUnit(hass, cleanEntityId(unit.entities?.extract_air_temperature)),
        resolveTemperatureUnit(hass, cleanEntityId(unit.entities?.outdoor_air_temperature)),
      );
    }
    return units.join("|");
  }

  protected override _onPayload(payload: CrossVentilationPayload): void {
    if (!payload.found) {
      this._favs.closeSave();
      this._favs.closeDeleteConfirm();
      this._airflowPreview = null;
      return;
    }
    if (this._lastEntryId !== undefined && payload.entry_id !== this._lastEntryId) {
      this._actionError = null;
      this._retrySensorTargets = null;
      this._lastAction = null;
      this._airflowPreview = null;
    }
    this._lastEntryId = payload.entry_id;
    this._favs.syncFromPayload(payload);
    if (payload.units.length < 2) {
      this._favs.closeSave();
      this._favs.closeDeleteConfirm();
      this._airflowPreview = null;
      return;
    }
    if (this._favs.saveOpen && !_hasBothSidesForUnits(payload.units, this._roles)) {
      this._favs.closeSave();
    }
    if (this._userDirty || this._airflowPreview !== null) return;

    const unitMax = _safeUnitMaxAirflow(payload.units);

    if (payload.active_cross_ventilation.active) {
      const draft = draftFromActiveCrossVent(payload.units, payload.active_cross_ventilation);
      this._roles = draft.roles;
      this._airflow = Math.min(unitMax, draft.airflow);
      this._balanceAirflow = draft.balanceAirflow;
    } else if (this._airflow > unitMax) {
      this._airflow = unitMax;
    }
  }

  private _mutateDraft(patch: {
    roles?: Record<string, CrossVentRole>;
    airflow?: number;
    balanceAirflow?: boolean;
    source?: CrossVentActiveSource;
    closeSave?: boolean;
  }): void {
    if (this._busyAction !== null) return;
    this._userDirty = true;
    this._airflowPreview = null;
    if (patch.roles !== undefined) this._roles = patch.roles;
    if (patch.airflow !== undefined) this._airflow = patch.airflow;
    if (patch.balanceAirflow !== undefined) this._balanceAirflow = patch.balanceAirflow;
    this._activeSource = patch.source ?? null;
    if (patch.closeSave) this._favs.closeSave();
    this._favs.closeDeleteConfirm();
    this._actionError = null;
  }

  private _resetDraft(data: CrossVentilationPayload): void {
    if (this._busyAction !== null) return;
    const unitMax = _safeUnitMaxAirflow(data.units);
    this._userDirty = false;
    this._airflowPreview = null;
    this._activeSource = null;
    this._actionError = null;
    this._favs.closeSave();
    this._favs.closeDeleteConfirm();
    if (data.active_cross_ventilation.active) {
      const draft = draftFromActiveCrossVent(data.units, data.active_cross_ventilation);
      this._roles = draft.roles;
      this._airflow = Math.min(unitMax, draft.airflow);
      this._balanceAirflow = draft.balanceAirflow;
    } else {
      this._roles = {};
      const defaultFlow = this._config.default_airflow ?? DEFAULT_CROSS_VENT_AIRFLOW;
      this._airflow = Math.min(unitMax, defaultFlow);
      this._balanceAirflow = this._config.default_balance_airflow ?? true;
    }
    focusShadowElement(this, [".mv-cv-start-btn", ".mv-cv-role-btn"]);
  }

  private _setUnitRole(
    units: readonly CrossVentilationUnitPayload[],
    unitKey: string,
    role: CrossVentRole,
  ): void {
    if ((ownGet(this._roles, unitKey) ?? "neutral") === role) return;
    const nextRoles = { ...this._roles };
    ownSet(nextRoles, unitKey, role);
    this._mutateDraft({
      roles: nextRoles,
      closeSave: !_hasBothSidesForUnits(units, nextRoles),
    });
  }

  private _applyPreset(
    units: readonly CrossVentilationUnitPayload[],
    preset: CrossVentPresetConfig,
  ): void {
    const unitMax = _safeUnitMaxAirflow(units);
    this._mutateDraft({
      roles: rolesFromPreset(units, preset),
      airflow: isFiniteNumber(preset.airflow)
        ? Math.min(unitMax, Math.max(1, Math.round(preset.airflow)))
        : undefined,
      balanceAirflow:
        typeof preset.balance_airflow === "boolean" ? preset.balance_airflow : undefined,
      source: { kind: "preset", name: preset.name },
      closeSave: true,
    });
  }

  private _applyFavorite(
    units: readonly CrossVentilationUnitPayload[],
    favorite: CrossVentLocalFavorite,
  ): void {
    const unitMax = _safeUnitMaxAirflow(units);
    this._mutateDraft({
      roles: rolesFromPreset(units, favorite),
      airflow: isFiniteNumber(favorite.airflow)
        ? Math.min(unitMax, Math.max(1, Math.round(favorite.airflow)))
        : Math.min(unitMax, DEFAULT_CROSS_VENT_AIRFLOW),
      balanceAirflow: favorite.balance_airflow,
      source: { kind: "favorite", id: favorite.id },
      closeSave: true,
    });
    const missingCount = countMissingUnitRefs(units, favorite);
    if (missingCount > 0) {
      const labels = resolveCardLabels(CROSS_VENT_CARD_I18N, this._lang());
      const missingTemplate =
        missingCount === 1
          ? labels.toast_favorite_missing_units_one
          : labels.toast_favorite_missing_units;
      showToast(
        interpolateTemplate(missingTemplate, { name: favorite.name, count: missingCount }),
        { host: this, kind: "warning" },
      );
    }
  }

  private _applySuggestion(
    units: readonly CrossVentilationUnitPayload[],
    suggestion: CrossVentSuggestion,
  ): void {
    const nextRoles = rolesFromSuggestion(units, suggestion);
    const previewPlan = computeCrossVentPlan(units, nextRoles, this._airflow, this._balanceAirflow);
    this._mutateDraft({
      roles: nextRoles,
      airflow:
        previewPlan.maxFeasibleAirflow > 0 && this._airflow > previewPlan.maxFeasibleAirflow
          ? previewPlan.maxFeasibleAirflow
          : undefined,
      source: { kind: "suggestion", kindName: suggestion.kind },
      closeSave: true,
    });
  }

  private _dismissActionError(): void {
    this._actionError = null;
    this._retrySensorTargets = null;
    focusShadowElement(this, [
      ".mv-cv-start-btn",
      ".mv-cv-resume-btn",
      ".mv-cv-sensor-btn",
      ".mv-cv-role-btn",
    ]);
  }

  private _onSwapDirection(): void {
    this._mutateDraft({ roles: swapRoles(this._roles) });
  }

  private _setAirflow(value: number): void {
    if (!isFiniteNumber(value)) return;
    this._mutateDraft({ airflow: Math.max(1, Math.round(value)) });
  }

  private _toggleBalance(): void {
    this._mutateDraft({ balanceAirflow: !this._balanceAirflow });
  }

  private async _runAction(
    kind: CrossVentBusyAction,
    fn: (hass: HomeAssistant, isActive: () => boolean) => Promise<string | null>,
  ): Promise<void> {
    const hass = this._widget.hass;
    if (!hass || this._busyAction !== null) return;
    const gen = ++this._actionGen;
    const isActive = (): boolean => gen === this._actionGen && this.isConnected;
    this._airflowPreview = null;
    this._busyAction = kind;
    this._actionError = null;
    this._retrySensorTargets = null;
    try {
      const toast = await fn(hass, isActive);
      if (!isActive() || toast === null) return;
      showToast(toast, { host: this, kind: "info" });
      if (!this._widget.isSubscribed) {
        void this._widget.refresh();
      }
    } catch (err: unknown) {
      if (!isActive()) return;
      const msg = extractHaErrorMessage(err, undefined, this._lang());
      this._actionError = msg;
      showToast(msg, { host: this, kind: "error" });
    } finally {
      if (gen === this._actionGen) {
        this._busyAction = null;
      }
    }
  }

  private async _startCrossVentilation(
    data: CrossVentilationPayload,
    plan: CrossVentPlan,
    airflow: number,
  ): Promise<void> {
    if (this._busyAction !== null || !plan.canStart || data.gateway_connected === false) return;
    const supplyDevices = plan.supplyAssignments
      .map((entry) => entry.unit.device_id?.trim())
      .filter((id): id is string => Boolean(id));
    const extractDevices = plan.extractAssignments
      .map((entry) => entry.unit.device_id?.trim())
      .filter((id): id is string => Boolean(id));
    if (
      supplyDevices.length !== plan.supplyAssignments.length ||
      extractDevices.length !== plan.extractAssignments.length
    ) {
      return;
    }

    const targetAirflow = Math.max(1, Math.round(airflow));
    if (this._airflowPreview !== null) {
      this._airflow = targetAirflow;
      this._airflowPreview = null;
      this._userDirty = true;
    }

    const labels = resolveCardLabels(CROSS_VENT_CARD_I18N, this._lang());
    this._lastAction = "start";
    await this._runAction("start", async (hass, isActive) => {
      await callHaService(hass, "meltem_ventilation", "set_cross_ventilation", {
        supply_devices: supplyDevices,
        extract_devices: extractDevices,
        airflow: targetAirflow,
        balance_airflow: this._balanceAirflow,
      });
      if (isActive()) {
        this._userDirty = false;
      }
      return interpolateTemplate(labels.toast_started, {
        supply: plan.totalSupply,
        extract: plan.totalExtract,
      });
    });
  }

  private async _resumeBalanced(data: CrossVentilationPayload): Promise<void> {
    const target = _resolveBalancedReturnTarget(data);
    if (!target) return;
    const returnFlow = _resolveBalancedReturnFlow(data.max_common_airflow);
    const labels = resolveCardLabels(CROSS_VENT_CARD_I18N, this._lang());
    this._lastAction = "resume";
    await this._runAction("resume", async (hass, isActive) => {
      await callHaService(
        hass,
        "meltem_ventilation",
        "set_airflow",
        {
          supply_airflow: returnFlow,
          extract_airflow: returnFlow,
        },
        target,
      );
      if (isActive()) {
        this._userDirty = false;
      }
      return labels.toast_resumed.replaceAll("{value}", String(returnFlow));
    });
  }

  private async _resumeSensorAuto(
    data: CrossVentilationPayload,
    overrideTargets?: readonly SequentialUnitWriteTarget[],
  ): Promise<void> {
    if (
      !this._widget.hass ||
      this._busyAction !== null ||
      data.gateway_connected === false ||
      !data.units.some((u) => u.available && isSensorCapableUnit(u))
    ) {
      return;
    }
    const returnFlow = _resolveBalancedReturnFlow(data.max_common_airflow);
    const lang = this._lang();
    const labels = resolveCardLabels(CROSS_VENT_CARD_I18N, lang);
    const common = resolveCardLabels(COMMON_UI_I18N, lang);
    const plan = planSensorReturn(data.units, returnFlow);
    const { sensorTargets, plainBalancedTargets } = plan;
    if (!overrideTargets && sensorTargets.length === 0 && plainBalancedTargets.length === 0) {
      this._actionError = null;
      this._retrySensorTargets = null;
      showToast(common.toast_sensor_already_active, { host: this, kind: "info" });
      return;
    }

    this._lastAction = "sensor";
    await this._runAction("sensor", async (hass, isActive) => {
      const targets = overrideTargets ?? buildSensorReturnTargets(hass, plan);
      const res = await runSequentialUnitWrites(targets, lang, isActive);
      if (res.aborted) return null;
      if (!res.ok) {
        const msg = res.errorMessage ?? "";
        this._actionError = msg;
        const remaining = targets.slice(res.updated.length);
        this._retrySensorTargets = remaining.length > 0 ? remaining : null;
        showToast(msg, { host: this, kind: "error" });
        if (res.updated.length > 0 && !this._widget.isSubscribed) {
          void this._widget.refresh();
        }
        return null;
      }
      this._retrySensorTargets = null;
      this._userDirty = false;
      if (sensorTargets.length > 0 && plainBalancedTargets.length > 0) {
        return interpolateTemplate(common.toast_sensor_mixed, {
          sensor_count: sensorTargets.length,
          plain_count: plainBalancedTargets.length,
          value: returnFlow,
        });
      }
      if (sensorTargets.length > 0) {
        return sensorTargets.length < data.units.length
          ? interpolateTemplate(common.toast_sensor_sent_partial, {
              count: sensorTargets.length,
              total: data.units.length,
            })
          : common.toast_sensor_sent;
      }
      return labels.toast_resumed.replaceAll("{value}", String(returnFlow));
    });
  }

  private _resolveWriteRetryHandler(
    data: CrossVentilationPayload,
    plan: CrossVentPlan,
    displayAirflow: number,
  ): (() => void) | null {
    if (data.gateway_connected === false) return null;
    const canSensor = data.units.some((u) => u.available && isSensorCapableUnit(u));
    const canBalanced = _resolveBalancedReturnTarget(data) !== null;
    if (this._lastAction === "sensor" && canSensor) {
      const pending = this._retrySensorTargets;
      return () => void this._resumeSensorAuto(data, pending ?? undefined);
    }
    if (this._lastAction === "resume" && canBalanced) {
      return () => void this._resumeBalanced(data);
    }
    if (this._lastAction === "start" && plan.canStart) {
      return () => void this._startCrossVentilation(data, plan, displayAirflow);
    }
    if (this._lastAction === null && !this._userDirty && canBalanced) {
      return () => void this._resumeBalanced(data);
    }
    return null;
  }

  private _renderWorkspace(opts: {
    readonly data: CrossVentilationPayload;
    readonly plan: CrossVentPlan;
    readonly displayAirflow: number;
    readonly unitMaxSlider: number;
    readonly effectiveLimit: number | null;
    readonly hasAnyAssigned: boolean;
    readonly neutralUnbalancedUnits: readonly string[];
    readonly saveBarOpen: boolean;
    readonly visibleIssues: readonly VisibleCrossVentIssue[];
    readonly showUnbalancedWarning: boolean;
    readonly unbalancedDeltaText: string;
    readonly lang: string;
    readonly labels: CrossVentLabels;
    readonly common: CrossVentCommonLabels;
    readonly controlsBusy: boolean;
    readonly gatewayOffline: boolean;
  }): TemplateResult {
    const {
      data,
      plan,
      displayAirflow,
      unitMaxSlider,
      effectiveLimit,
      hasAnyAssigned,
      neutralUnbalancedUnits,
      saveBarOpen,
      visibleIssues,
      showUnbalancedWarning,
      unbalancedDeltaText,
      lang,
      labels,
      common,
      controlsBusy,
      gatewayOffline,
    } = opts;
    const preview = renderCrossVentPreview({
      data,
      plan,
      roles: this._roles,
      favs: this._favs,
      svgUid: this._svgUid,
      dark: detectDarkTheme(this, this._widget.hass),
      animPaused: this._animVis.paused,
      neutralUnbalancedUnits,
      saveBarOpen,
      labels,
      common,
      controlsBusy,
    });
    this._flowRates = preview.flowRates;

    return html`
      <div class="mv-cv-workspace">
        <div class="mv-cv-units-col">
          <div class="mv-divider-list">
            ${data.units.map((unit) =>
              renderCrossVentUnitRow({
                host: this,
                hass: this._widget.hass,
                units: data.units,
                unit,
                roles: this._roles,
                lang,
                labels,
                common,
                controlsBusy,
                gatewayOffline,
                onSetUnitRole: (units, key, role) => this._setUnitRole(units, key, role),
              }),
            )}
          </div>
        </div>

        <div class="mv-cv-console-col">
          ${renderCrossVentControls({
            airflow: this._airflow,
            displayAirflow,
            balanceAirflow: this._balanceAirflow,
            unitMaxSlider,
            effectiveLimit,
            hasAnyAssigned,
            animPaused: this._animVis.paused,
            labels,
            common,
            controlsBusy,
            onAirflowPreview: this._onAirflowPreview,
            onAirflowCommit: this._onAirflowCommit,
            onAirflowCancel: this._onAirflowCancel,
            onToggleBalance: () => this._toggleBalance(),
            onSwapDirection: () => this._onSwapDirection(),
          })}
          ${preview.template}
          ${renderCrossVentSaveBar({
            data,
            roles: this._roles,
            favs: this._favs,
            saveBarOpen,
            displayAirflow,
            balanceAirflow: this._balanceAirflow,
            labels,
            common,
            controlsBusy,
          })}

          <div
            class="mv-alert-stack ${visibleIssues.length === 0 && !showUnbalancedWarning ? "is-empty" : ""}"
            role="status"
            aria-live="polite"
          >
            ${visibleIssues.map((issue) =>
              renderCrossVentIssue({
                issue,
                labels,
                controlsBusy,
                onApplyMax: (max) => this._setAirflow(max),
              }),
            )}
            ${
              showUnbalancedWarning
                ? renderAlertRow({
                    severity: "warning",
                    icon:
                      plan.totalSupply > plan.totalExtract
                        ? "mdi:alert-outline"
                        : "mdi:fireplace-off",
                    title:
                      plan.totalSupply > plan.totalExtract
                        ? isGermanLang(lang)
                          ? `Unausgeglichener Luftstrom (${unbalancedDeltaText} ${common.m3h_unit} Überdruck) kann feuchte Raumluft in die Außenwände drücken.`
                          : `Unbalanced airflow (${unbalancedDeltaText} ${common.m3h_unit} overpressure) can push moist indoor air into outer building walls.`
                        : labels.unbalanced_safety_warning.replaceAll(
                            "{delta}",
                            unbalancedDeltaText,
                          ),
                    extraClass: "mv-cv-unbalanced-warning",
                  })
                : nothing
            }
          </div>

          ${renderCrossVentFooter({
            data,
            plan,
            hasHass: Boolean(this._widget.hass),
            busyAction: this._busyAction,
            userDirty: this._userDirty,
            labels,
            controlsBusy,
            onStart: () => void this._startCrossVentilation(data, plan, displayAirflow),
            onReset: () => this._resetDraft(data),
          })}
        </div>
      </div>
    `;
  }

  protected override render(): TemplateResult {
    this._flowRates = null;
    const lang = this._lang();
    const common = resolveCardLabels(COMMON_UI_I18N, lang);
    const labels = resolveCardLabels(CROSS_VENT_CARD_I18N, lang);

    const rawData = this._widget.data;
    const chrome = renderCardChromeState({
      loading: !rawData,
      hasData: Boolean(rawData?.found && rawData.units.length >= 2),
      error: this._widget.error,
      lang,
      skeletonHeights: [20, 52, 52, 36],
      onRetry: this._widget.retry,
      errorFirst: true,
      emptyMessage:
        rawData && (!rawData.found || rawData.units.length < 2)
          ? rawData.found
            ? labels.need_two_units
            : common.no_units
          : undefined,
      emptyIcon: "mdi:swap-horizontal-bold",
    });
    if (chrome) return chrome;
    const data = rawData as CrossVentilationPayload;

    const displayAirflow = this._airflowPreview ?? this._airflow;
    const gatewayOffline = data.gateway_connected === false;
    const plan = computeCrossVentPlan(
      data.units,
      this._roles,
      displayAirflow,
      this._balanceAirflow,
      common.m3h_unit,
      gatewayOffline,
    );
    const tone = computeCrossVentCardTone(data, plan);
    const writeSummary = summarizeCrossVentWriteState(data.units, data.active_cross_ventilation);
    const unitMaxSlider = _safeUnitMaxAirflow(data.units);
    const effectiveLimit =
      plan.maxFeasibleAirflow > 0 && plan.maxFeasibleAirflow < unitMaxSlider
        ? plan.maxFeasibleAirflow
        : null;
    const returnFlow = _resolveBalancedReturnFlow(data.max_common_airflow);
    const neutralUnbalancedUnits = data.units
      .filter(
        (u) =>
          (ownGet(this._roles, u.key) ?? "neutral") === "neutral" &&
          isFiniteNumber(u.supply_air_flow) &&
          isFiniteNumber(u.extract_air_flow) &&
          u.supply_air_flow !== u.extract_air_flow,
      )
      .map((u) => u.name);
    const hasAnyAssigned = plan.supplyAssignments.length > 0 || plan.extractAssignments.length > 0;
    const hasBothSides = plan.supplyAssignments.length > 0 && plan.extractAssignments.length > 0;
    const saveBarOpen =
      this._favs.saveOpen && hasBothSides && this._favs.favorites.length < MAX_LOCAL_FAVORITES;
    const visibleIssues = plan.issues.filter(
      (issue): issue is VisibleCrossVentIssue => issue.kind !== "need_both",
    );
    const showUnbalancedWarning = hasBothSides && !this._balanceAirflow && !plan.balanced;
    const unbalancedDeltaText = showUnbalancedWarning
      ? computeCrossVentPressureSummary(plan.totalSupply, plan.totalExtract).deltaText
      : "";
    const suggestions = computeSmartCrossVentSuggestions(data);
    const controlsBusy = this._busyAction !== null;
    const showHeader = this._config.show_header !== false;
    const hasHass = Boolean(this._widget.hass);

    return html`
      <ha-card class="tone-${tone}">
        ${renderCrossVentHeader({
          host: this,
          hass: this._widget.hass,
          showHeader,
          data,
          plan,
          tone,
          lang,
          labels,
          common,
        })}

        <div class="mv-stack">
          ${renderPostLoadErrorBanner(this._widget.error, common.retry, this._widget.retry)}
          ${renderCrossVentSystemAlerts({
            data,
            showHeader,
            hasHass,
            writeSummary,
            retryHandler:
              writeSummary.issueUnits.length > 0
                ? this._resolveWriteRetryHandler(data, plan, displayAirflow)
                : null,
            labels,
            controlsBusy,
          })}
          ${renderCrossVentActiveBanner({
            data,
            hasHass,
            busyAction: this._busyAction,
            animPaused: this._animVis.paused,
            hasBalancedTarget: _resolveBalancedReturnTarget(data) !== null,
            writeSummary,
            returnFlow,
            labels,
            common,
            controlsBusy,
            onResumeBalanced: () => void this._resumeBalanced(data),
            onResumeSensorAuto: () => void this._resumeSensorAuto(data),
          })}

          ${renderLiveRegion({
            role: "alert",
            politeness: "assertive",
            extraClass: "mv-cv-live-region",
            content: renderActionErrorBox({
              message: this._actionError,
              retry:
                this._retrySensorTargets && !gatewayOffline
                  ? {
                      label: isGermanLang(lang) ? "Verbleibende wiederholen" : "Retry remaining",
                      onRetry: () =>
                        void this._resumeSensorAuto(data, this._retrySensorTargets ?? undefined),
                      disabled: controlsBusy || !hasHass,
                      dataAction: "retry-remaining",
                    }
                  : null,
              dismissLabel: common.close,
              onDismiss: () => this._dismissActionError(),
            }),
          })}

          ${renderCrossVentSuggestions({
            hass: this._widget.hass,
            data,
            roles: this._roles,
            activeSource: this._activeSource,
            suggestions,
            lang,
            labels,
            controlsBusy,
            onApplySuggestion: (suggestion) => this._applySuggestion(data.units, suggestion),
          })}
          ${renderCrossVentPresets({
            data,
            presets: this._config.presets ?? [],
            favs: this._favs,
            activeSource: this._activeSource,
            lang,
            labels,
            common,
            controlsBusy,
            onApplyPreset: (preset) => this._applyPreset(data.units, preset),
            onApplyFavorite: (fav) => this._applyFavorite(data.units, fav),
          })}

          ${this._renderWorkspace({
            data,
            plan,
            displayAirflow,
            unitMaxSlider,
            effectiveLimit,
            hasAnyAssigned,
            neutralUnbalancedUnits,
            saveBarOpen,
            visibleIssues,
            showUnbalancedWarning,
            unbalancedDeltaText,
            lang,
            labels,
            common,
            controlsBusy,
            gatewayOffline,
          })}
        </div>
      </ha-card>
    `;
  }
}
