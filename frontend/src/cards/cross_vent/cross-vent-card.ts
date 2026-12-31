/**
 * `custom:meltem-cross-ventilation-card` — Interactive Cross-Ventilation Studio.
 *
 * Provides 3-way unit role assignment (Supply | Unchanged | Extract), real-time
 * frost-protection, gateway-offline, capacity, and write-confirmation guards,
 * live distribution preview matching `services._distribute_airflow`, direction
 * swapping, optional scene presets, and one-click balanced return.
 */

import { html, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";

import "../../components/airflow_slider.ts";
import "../../components/tooltip.ts";
import { AnimationVisibilityController } from "../../controllers/animation_visibility.ts";
import { createDashFlowTrack, FlowAnimationController } from "../../controllers/flow_animation.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N } from "../../generated/i18n/common.ts";
import { CROSS_VENT_CARD_I18N } from "../../generated/i18n/cross_vent.ts";
import type {
  CrossVentilationPayload,
  CrossVentilationUnitPayload,
} from "../../generated/ws_types.ts";
import { flowPlaybackRate } from "../../shared/flow_motion.ts";
import {
  formatDashSep,
  formatPercent,
  formatTemperature,
  isGermanLang,
  ownGet,
  ownSet,
  resolveTemperatureUnit,
} from "../../shared/format.ts";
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
  type IconBadgeTone,
  renderAlertRow,
  renderCardChromeState,
  renderCardHeader,
  renderDismissibleErrorBox,
  renderEntityChip,
  renderLiveRegion,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import {
  computeCrossVentPressureSummary,
  computeHouseFlowAnimationDurations,
  computeImbalanceStrokeWidths,
} from "../house_flow/house-flow-logic.ts";
import { MV_HOUSE_FLOW_STYLES } from "../house_flow/house-flow-styles.ts";
import { nextHouseFlowSvgUid, renderHouseFlowSvg } from "../house_flow/house-flow-svg.ts";
import { cardMeta } from "../meta.ts";
import {
  buildEntityWatchKey,
  buildSensorReturnTargets,
  type CardTone,
  callHaService,
  DEFAULT_BALANCED_RETURN_AIRFLOW,
  focusShadowElement,
  isSensorCapableUnit,
  planSensorReturn,
  resolveCardLabels,
  runSequentialUnitWrites,
} from "../shared.ts";
import { CrossVentFavoritesController } from "./cross-vent-favorites.ts";
import {
  type CrossVentCardConfig,
  type CrossVentCommonLabels,
  type CrossVentIssue,
  type CrossVentLabels,
  type CrossVentLocalFavorite,
  type CrossVentPlan,
  type CrossVentPresetConfig,
  type CrossVentRole,
  type CrossVentSuggestion,
  type CrossVentSuggestionKind,
  type CrossVentWriteSummary,
  computeCrossVentCardTone,
  computeCrossVentPlan,
  computeCrossVentStatusPill,
  computeSmartCrossVentSuggestions,
  computeUnitWriteBadge,
  countMissingUnitRefs,
  DEFAULT_CROSS_VENT_AIRFLOW,
  draftFromActiveCrossVent,
  MAX_FAVORITE_NAME_LENGTH,
  MAX_LOCAL_FAVORITES,
  normalizeCrossVentConfig,
  rolesFromPreset,
  rolesFromSuggestion,
  rolesMatchSuggestion,
  summarizeCrossVentWriteState,
  swapRoles,
} from "./cross-vent-logic.ts";
import { CROSS_VENT_CARD_STYLES } from "./cross-vent-styles.ts";

type CrossVentActiveSource =
  | { kind: "preset"; name: string }
  | { kind: "favorite"; id: string }
  | { kind: "suggestion"; kindName: CrossVentSuggestionKind }
  | null;

type CrossVentBusyAction = "start" | "resume" | "sensor";

type VisibleCrossVentIssue = CrossVentIssue & {
  readonly kind: Exclude<CrossVentIssue["kind"], "need_both">;
};

interface CrossVentFlowRates {
  readonly supply: number;
  readonly extract: number;
  readonly interior: number;
}

const _CROSS_VENT_FLOW_TRACK = createDashFlowTrack(24);

function _cardToneToBadgeTone(tone: CardTone): IconBadgeTone {
  if (tone === "red") return "error";
  if (tone === "amber") return "warn";
  if (tone === "blue") return "info";
  if (tone === "grey") return "off";
  return "primary";
}

function _isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function _safeUnitMaxAirflow(units: readonly CrossVentilationUnitPayload[]): number {
  let maxCap = 0;
  for (const unit of units) {
    if (_isFiniteNumber(unit.max_airflow) && unit.max_airflow > maxCap) {
      maxCap = Math.floor(unit.max_airflow);
    }
  }
  return Math.max(1, maxCap);
}

function _resolveBalancedReturnFlow(maxCommonAirflow: number): number {
  const cap =
    _isFiniteNumber(maxCommonAirflow) && maxCommonAirflow >= 1 ? Math.floor(maxCommonAirflow) : 100;
  return Math.min(cap, DEFAULT_BALANCED_RETURN_AIRFLOW);
}

function _resolveBalancedReturnTarget(data: CrossVentilationPayload): HassServiceTarget | null {
  if (data.gateway_connected === false) return null;
  const gatewayDeviceId = data.gateway_device_id?.trim();
  if (!gatewayDeviceId) return null;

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
  return { device_id: gatewayDeviceId };
}

function _firstUnitEntity(
  units: readonly CrossVentilationUnitPayload[],
  key: string,
): string | undefined {
  for (const unit of units) {
    const id = ownGet(unit.entities, key)?.trim();
    if (id) return id;
  }
  return undefined;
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
    _userDirty: { state: true },
  };

  declare private _roles: Record<string, CrossVentRole>;
  declare private _airflow: number;
  declare private _airflowPreview: number | null;
  declare private _balanceAirflow: boolean;
  declare private _activeSource: CrossVentActiveSource;
  declare private _busyAction: CrossVentBusyAction | null;
  declare private _actionError: string | null;
  declare private _userDirty: boolean;

  private _lastEntryId: string | null | undefined = undefined;
  private _lastAction: CrossVentBusyAction | null = null;
  private _flowRates: CrossVentFlowRates | null = null;
  private _actionGen = 0;
  private readonly _svgUid: number;
  private readonly _animVis: AnimationVisibilityController;
  private readonly _flowAnim: FlowAnimationController;
  private readonly _favs: CrossVentFavoritesController;

  constructor() {
    super({
      subscribeType: "meltem_ventilation/subscribe_cross_ventilation",
      fallbackType: "meltem_ventilation/cross_ventilation",
      initialConfig: {},
    });
    this._svgUid = nextHouseFlowSvgUid();
    this._animVis = new AnimationVisibilityController(this);
    this._flowAnim = new FlowAnimationController(this);
    this._roles = {};
    this._airflow = DEFAULT_CROSS_VENT_AIRFLOW;
    this._airflowPreview = null;
    this._balanceAirflow = true;
    this._activeSource = null;
    this._busyAction = null;
    this._actionError = null;
    this._userDirty = false;
    this._favs = new CrossVentFavoritesController(this, {
      getEntryId: () => (this._widget.data?.found ? this._widget.data.entry_id : undefined),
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
      this._favs.closeSave();
      this._favs.closeDeleteConfirm();
    }
  }

  override disconnectedCallback(): void {
    this._silenceFlowAnimationRejections();
    super.disconnectedCallback();
    this._actionGen += 1;
    this._busyAction = null;
    this._airflowPreview = null;
    this._flowRates = null;
  }

  protected override updated(): void {
    this._syncFlowAnimations();
  }

  private _silenceFlowAnimationRejections(el?: Element): void {
    const targets = el
      ? [el]
      : Array.from(this.shadowRoot?.querySelectorAll(".mv-cv-stage .mv-hf-flow-line") ?? []);
    for (const node of targets) {
      if (typeof node.getAnimations === "function") {
        for (const anim of node.getAnimations()) {
          anim.finished?.catch(() => {});
        }
      }
    }
  }

  private _syncFlowAnimations(): void {
    this._flowAnim.setPaused(this._animVis.paused);
    const root = this.shadowRoot;
    const rates = this._flowRates;
    if (!root || !rates) {
      this._flowAnim.prune(new Set());
      return;
    }
    const active = new Set<Element>();
    const syncLine = (selector: string, rate: number): void => {
      const el = root.querySelector(selector);
      if (!el) return;
      active.add(el);
      this._flowAnim.sync(el, rate, _CROSS_VENT_FLOW_TRACK);
      this._silenceFlowAnimationRejections(el);
    };
    syncLine(".mv-cv-stage .mv-hf-flow-line.is-supply", rates.supply);
    syncLine(".mv-cv-stage .mv-hf-flow-line.is-extract", rates.extract);
    syncLine(".mv-cv-stage .mv-hf-flow-line.is-interior", rates.interior);
    this._flowAnim.prune(active);
  }

  private readonly _onAirflowPreview = (ev: CustomEvent<{ value?: unknown }>): void => {
    if (this._busyAction !== null) return;
    const val = ev.detail?.value;
    if (_isFiniteNumber(val)) {
      this._airflowPreview = Math.max(1, Math.round(val));
    }
  };

  private readonly _onAirflowCommit = (ev: CustomEvent<{ value?: unknown }>): void => {
    this._airflowPreview = null;
    if (this._busyAction !== null) return;
    const val = ev.detail?.value;
    if (_isFiniteNumber(val)) {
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

  protected override _onPayload(payload: CrossVentilationPayload): void {
    if (!payload.found) {
      this._favs.closeSave();
      this._favs.closeDeleteConfirm();
      this._airflowPreview = null;
      return;
    }
    if (this._lastEntryId !== undefined && payload.entry_id !== this._lastEntryId) {
      this._actionError = null;
      this._lastAction = null;
      this._airflowPreview = null;
    }
    this._lastEntryId = payload.entry_id;
    this._favs.syncForEntry(payload.entry_id);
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
      airflow: _isFiniteNumber(preset.airflow)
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
      airflow: _isFiniteNumber(favorite.airflow)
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
        missingTemplate
          .replaceAll("{name}", favorite.name)
          .replaceAll("{count}", String(missingCount)),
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
    if (!_isFiniteNumber(value)) return;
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
      return labels.toast_started
        .replaceAll("{supply}", String(plan.totalSupply))
        .replaceAll("{extract}", String(plan.totalExtract));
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

  private async _resumeSensorAuto(data: CrossVentilationPayload): Promise<void> {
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
    if (sensorTargets.length === 0 && plainBalancedTargets.length === 0) {
      this._actionError = null;
      showToast(common.toast_sensor_already_active, { host: this, kind: "info" });
      return;
    }

    this._lastAction = "sensor";
    await this._runAction("sensor", async (hass, isActive) => {
      const targets = buildSensorReturnTargets(hass, plan);
      const res = await runSequentialUnitWrites(targets, lang, isActive);
      if (res.aborted) return null;
      if (!res.ok) {
        const msg = res.errorMessage ?? "";
        this._actionError = msg;
        showToast(msg, { host: this, kind: "error" });
        if (res.updated.length > 0 && !this._widget.isSubscribed) {
          void this._widget.refresh();
        }
        return null;
      }
      this._userDirty = false;
      if (sensorTargets.length > 0 && plainBalancedTargets.length > 0) {
        return common.toast_sensor_mixed
          .replaceAll("{sensor_count}", String(sensorTargets.length))
          .replaceAll("{plain_count}", String(plainBalancedTargets.length))
          .replaceAll("{value}", String(returnFlow));
      }
      if (sensorTargets.length > 0) {
        return sensorTargets.length < data.units.length
          ? common.toast_sensor_sent_partial
              .replaceAll("{count}", String(sensorTargets.length))
              .replaceAll("{total}", String(data.units.length))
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
      return () => void this._resumeSensorAuto(data);
    }
    if (this._lastAction === "resume" && canBalanced) {
      return () => void this._resumeBalanced(data);
    }
    if (plan.canStart) {
      return () => void this._startCrossVentilation(data, plan, displayAirflow);
    }
    if (canBalanced) {
      return () => void this._resumeBalanced(data);
    }
    return null;
  }

  private _renderIssue(
    issue: VisibleCrossVentIssue,
    labels: CrossVentLabels,
    controlsBusy: boolean,
  ): TemplateResult | typeof nothing {
    const joinedUnits = issue.units.join(", ");
    const feasibleMax =
      issue.kind === "capacity" && _isFiniteNumber(issue.suggestedMax) && issue.suggestedMax >= 1
        ? Math.floor(issue.suggestedMax)
        : null;

    let text: string;
    switch (issue.kind) {
      case "frost":
        text = labels.issue_frost.replaceAll("{units}", joinedUnits);
        break;
      case "capacity":
        text =
          feasibleMax !== null
            ? labels.issue_capacity
                .replaceAll("{units}", joinedUnits)
                .replaceAll("{max}", String(feasibleMax))
            : labels.issue_capacity_impossible.replaceAll("{units}", joinedUnits);
        break;
      case "offline":
        text = labels.issue_offline.replaceAll("{units}", joinedUnits);
        break;
      case "device_missing":
        text = labels.issue_device_missing.replaceAll("{units}", joinedUnits);
        break;
    }

    return renderAlertRow({
      severity: issue.severity,
      title: text,
      action:
        feasibleMax !== null
          ? html`
              <button
                type="button"
                class="mv-btn-secondary mv-cv-issue-action"
                ?disabled=${controlsBusy}
                @click=${() => this._setAirflow(feasibleMax)}
              >
                ${labels.apply_max_btn.replaceAll("{max}", String(feasibleMax))}
              </button>
            `
          : nothing,
    });
  }

  private _renderUnitRow(
    units: readonly CrossVentilationUnitPayload[],
    unit: CrossVentilationUnitPayload,
    lang: string,
    labels: CrossVentLabels,
    common: CrossVentCommonLabels,
    controlsBusy: boolean,
    gatewayOffline: boolean,
  ): TemplateResult {
    const role: CrossVentRole = ownGet(this._roles, unit.key) ?? "neutral";
    const frostLocked = unit.frost_protection_active === true;
    const roleDisabled = controlsBusy || frostLocked || !unit.available || !unit.device_id?.trim();
    const writeBadge = computeUnitWriteBadge(unit, common);
    const hasWriteError = writeBadge?.kind === "failed";
    const hasWriteWarn = writeBadge?.kind === "mismatch" || writeBadge?.kind === "unconfirmed";
    const showUnitInitializing = !unit.available && unit.initializing === true && !gatewayOffline;
    const showUnitOffline = !unit.available && !showUnitInitializing && !gatewayOffline;
    const rowTone =
      showUnitOffline || hasWriteError ? "is-error" : frostLocked || hasWriteWarn ? "is-warn" : "";
    const temp = _isFiniteNumber(unit.extract_air_temperature)
      ? unit.extract_air_temperature
      : null;
    const humidity = _isFiniteNumber(unit.humidity_extract_air) ? unit.humidity_extract_air : null;
    const co2 = _isFiniteNumber(unit.co2_extract_air) ? Math.round(unit.co2_extract_air) : null;
    const supplyFlow = _isFiniteNumber(unit.supply_air_flow)
      ? Math.round(unit.supply_air_flow)
      : null;
    const extractFlow = _isFiniteNumber(unit.extract_air_flow)
      ? Math.round(unit.extract_air_flow)
      : null;
    const hasFlow = supplyFlow !== null && extractFlow !== null;
    const showContext = temp !== null || humidity !== null || co2 !== null || hasFlow;

    return html`
      <div class="mv-divider-item mv-cv-unit-row ${rowTone}" data-unit-key=${unit.key}>
        <div class="mv-cv-unit-meta">
          <div class="mv-cv-unit-title-row">
            <span class="mv-cv-unit-name">${unit.name}</span>
            ${
              frostLocked
                ? html`
                    <span class="mv-chip is-warn">
                      <ha-icon icon="mdi:snowflake-alert" aria-hidden="true"></ha-icon>
                      <span>${labels.frost_badge}</span>
                    </span>
                  `
                : nothing
            }
            ${
              showUnitInitializing
                ? html`
                    <span class="mv-chip is-muted">
                      <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                      <span>${common.initializing}</span>
                    </span>
                  `
                : nothing
            }
            ${
              showUnitOffline
                ? html`
                    <span class="mv-chip is-error">
                      <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
                      <span>${common.unavailable}</span>
                    </span>
                  `
                : nothing
            }
            ${
              writeBadge
                ? html`
                    <span class="mv-cv-write-badge" data-write-kind=${writeBadge.kind}>
                      ${renderEntityChip(this, {
                        icon: writeBadge.icon,
                        label: writeBadge.label,
                        tone: writeBadge.tone,
                        tooltip: writeBadge.detail
                          ? {
                              text: writeBadge.detail,
                              label: `${unit.name}: ${writeBadge.label}`,
                            }
                          : undefined,
                      })}
                    </span>
                  `
                : nothing
            }
          </div>

          ${
            showContext
              ? html`
                  <div class="mv-cv-unit-context">
                    ${
                      temp !== null
                        ? html`
                            <span class="mv-cv-ctx-item">
                              <ha-icon icon="mdi:thermometer" aria-hidden="true"></ha-icon>
                              <span>${formatTemperature(
                                temp,
                                1,
                                lang,
                                resolveTemperatureUnit(
                                  this._widget.hass,
                                  unit.entities?.extract_air_temperature,
                                ),
                              )}</span>
                            </span>
                          `
                        : nothing
                    }
                    ${
                      humidity !== null
                        ? html`
                            <span class="mv-cv-ctx-item">
                              <ha-icon icon="mdi:water-percent" aria-hidden="true"></ha-icon>
                              <span>${formatPercent(humidity, 0, lang)}</span>
                            </span>
                          `
                        : nothing
                    }
                    ${
                      co2 !== null
                        ? html`
                            <span class="mv-cv-ctx-item">
                              <ha-icon icon="mdi:molecule-co2" aria-hidden="true"></ha-icon>
                              <span>${co2}\u00a0ppm</span>
                            </span>
                          `
                        : nothing
                    }
                    ${
                      hasFlow
                        ? html`
                            <span class="mv-cv-ctx-item">
                              <ha-icon icon="mdi:fan" aria-hidden="true"></ha-icon>
                              <span aria-hidden="true">
                                ${supplyFlow} ↑ / ${extractFlow} ↓
                              </span>
                              <span class="mv-sr-only">
                                ${labels.unit_live_flow_aria
                                  .replaceAll("{supply}", String(supplyFlow))
                                  .replaceAll("{extract}", String(extractFlow))}
                              </span>
                            </span>
                          `
                        : nothing
                    }
                  </div>
                `
              : nothing
          }
        </div>

        <div class="mv-segmented mv-cv-role-group" role="group" aria-label=${unit.name}>
          <button
            type="button"
            class="mv-seg-btn mv-cv-role-btn role-supply ${role === "supply" ? "is-active" : ""}"
            aria-pressed=${role === "supply" ? "true" : "false"}
            ?disabled=${roleDisabled}
            @click=${() => this._setUnitRole(units, unit.key, "supply")}
          >
            <ha-icon icon="mdi:arrow-right-circle-outline" aria-hidden="true"></ha-icon>
            <span>${common.supply}</span>
          </button>
          <button
            type="button"
            class="mv-seg-btn mv-cv-role-btn role-neutral ${role === "neutral" ? "is-active" : ""}"
            aria-pressed=${role === "neutral" ? "true" : "false"}
            ?disabled=${controlsBusy}
            @click=${() => this._setUnitRole(units, unit.key, "neutral")}
          >
            <span>${labels.role_neutral}</span>
          </button>
          <button
            type="button"
            class="mv-seg-btn mv-cv-role-btn role-extract ${role === "extract" ? "is-active" : ""}"
            aria-pressed=${role === "extract" ? "true" : "false"}
            ?disabled=${roleDisabled}
            @click=${() => this._setUnitRole(units, unit.key, "extract")}
          >
            <ha-icon icon="mdi:arrow-left-circle-outline" aria-hidden="true"></ha-icon>
            <span>${common.extract}</span>
          </button>
        </div>
      </div>
    `;
  }

  private _renderHeader(
    data: CrossVentilationPayload,
    plan: CrossVentPlan,
    tone: CardTone,
    lang: string,
    labels: CrossVentLabels,
    common: CrossVentCommonLabels,
  ): TemplateResult | typeof nothing {
    if (this._config.show_header === false) return nothing;
    const statusPill = computeCrossVentStatusPill(data, plan, labels, common);
    const outdoorTemp = _isFiniteNumber(data.outdoor_air_temperature)
      ? data.outdoor_air_temperature
      : null;
    const outdoorEntity =
      outdoorTemp !== null ? _firstUnitEntity(data.units, "outdoor_air_temperature") : undefined;
    const statusEntity =
      data.gateway_connected === false ? data.gateway_entities?.gateway_connectivity : undefined;
    const hasTrailing = outdoorTemp !== null || statusPill !== null;

    return renderCardHeader({
      icon: "mdi:swap-horizontal-bold",
      badgeTone: _cardToneToBadgeTone(tone),
      title: labels.title,
      heading: true,
      trailing: hasTrailing
        ? html`
            <span class="mv-cv-header-right">
              ${
                outdoorTemp !== null
                  ? renderEntityChip(this, {
                      icon: "mdi:thermometer",
                      entityId: outdoorEntity,
                      label: common.outdoor_temp_chip.replaceAll(
                        "{temp}",
                        formatTemperature(
                          outdoorTemp,
                          1,
                          lang,
                          resolveTemperatureUnit(this._widget.hass, outdoorEntity),
                        ),
                      ),
                    })
                  : nothing
              }
              ${
                statusPill !== null
                  ? renderEntityChip(this, {
                      icon: statusPill.icon,
                      label: statusPill.label,
                      tone: statusPill.tone,
                      entityId: statusEntity,
                    })
                  : nothing
              }
            </span>
          `
        : nothing,
    });
  }

  private _renderSystemAlerts(
    data: CrossVentilationPayload,
    plan: CrossVentPlan,
    displayAirflow: number,
    writeSummary: CrossVentWriteSummary,
    labels: CrossVentLabels,
    controlsBusy: boolean,
  ): TemplateResult {
    const gatewayOffline = data.gateway_connected === false;
    const showGatewayOfflineAlert = gatewayOffline && this._config.show_header === false;
    const hasWriteIssues = writeSummary.issueUnits.length > 0;
    const isEmpty = !showGatewayOfflineAlert && !hasWriteIssues;

    const writeIssueSeverity = writeSummary.failedUnits.length > 0 ? "error" : "warning";
    const writeIssueList = hasWriteIssues
      ? writeSummary.issueUnits
          .map((u) => {
            const detail = u.write_status_detail?.trim().replace(/\.+$/, "");
            return detail ? `${u.name} (${detail})` : u.name;
          })
          .join(", ")
      : "";
    const retryHandler = hasWriteIssues
      ? this._resolveWriteRetryHandler(data, plan, displayAirflow)
      : null;

    return renderLiveRegion({
      role: "alert",
      politeness: "assertive",
      content: isEmpty
        ? nothing
        : html`
            <div class="mv-alert-stack">
              ${
                showGatewayOfflineAlert
                  ? renderAlertRow({
                      severity: "error",
                      icon: "mdi:lan-disconnect",
                      title: labels.issue_gateway_offline,
                      extraClass: "mv-cv-gateway-offline",
                    })
                  : nothing
              }
              ${
                hasWriteIssues
                  ? renderAlertRow({
                      severity: writeIssueSeverity,
                      title: labels.issue_write_failed.replaceAll("{units}", writeIssueList),
                      extraClass: "mv-cv-write-alert",
                      action: html`
                        <button
                          type="button"
                          class="mv-retry-btn mv-cv-write-retry"
                          ?disabled=${controlsBusy || !this._widget.hass || gatewayOffline || retryHandler === null}
                          @click=${() => retryHandler?.()}
                        >
                          <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
                          <span>${labels.retry_write}</span>
                        </button>
                      `,
                    })
                  : nothing
              }
            </div>
          `,
    });
  }

  private _renderActiveBanner(
    data: CrossVentilationPayload,
    writeSummary: CrossVentWriteSummary,
    returnFlow: number,
    labels: CrossVentLabels,
    common: CrossVentCommonLabels,
    controlsBusy: boolean,
  ): TemplateResult {
    const activeCv = data.active_cross_ventilation;
    const supplyFlowText = _isFiniteNumber(activeCv.supply_flow)
      ? String(Math.round(activeCv.supply_flow))
      : "—";
    const extractFlowText = _isFiniteNumber(activeCv.extract_flow)
      ? String(Math.round(activeCv.extract_flow))
      : "—";

    const noHass = !this._widget.hass;
    const resumingBusy = this._busyAction === "resume";
    const sensorBusy = this._busyAction === "sensor";
    const balancedTarget = _resolveBalancedReturnTarget(data);
    const showSensor = data.units.some((u) => isSensorCapableUnit(u));
    const allSensor = showSensor && data.units.every((u) => isSensorCapableUnit(u));
    const sensorDisabled =
      controlsBusy ||
      noHass ||
      data.gateway_connected === false ||
      !data.units.some((u) => u.available && isSensorCapableUnit(u));

    const balancedBtn = html`
      <button
        type="button"
        class="${allSensor ? "mv-btn-secondary" : "mv-btn-primary"} mv-cv-resume-btn"
        aria-busy=${resumingBusy ? "true" : "false"}
        ?disabled=${controlsBusy || noHass || balancedTarget === null}
        @click=${() => void this._resumeBalanced(data)}
      >
        <ha-icon
          icon=${resumingBusy ? "mdi:progress-clock" : "mdi:scale-balance"}
          aria-hidden="true"
        ></ha-icon>
        <span>
          ${
            resumingBusy
              ? labels.resuming
              : labels.resume_balanced_btn.replaceAll("{value}", String(returnFlow))
          }
        </span>
      </button>
    `;

    const sensorBtn = showSensor
      ? html`
          <button
            type="button"
            class="${allSensor ? "mv-btn-primary" : "mv-btn-tonal"} mv-cv-sensor-btn"
            aria-busy=${sensorBusy ? "true" : "false"}
            ?disabled=${sensorDisabled}
            @click=${() => void this._resumeSensorAuto(data)}
          >
            <ha-icon
              icon=${sensorBusy ? "mdi:progress-clock" : "mdi:fan-auto"}
              aria-hidden="true"
            ></ha-icon>
            <span>${sensorBusy ? labels.resuming_sensor : common.sensor_control}</span>
          </button>
        `
      : nothing;

    return renderLiveRegion({
      role: "status",
      politeness: "polite",
      extraClass: "mv-cv-live-region",
      content: activeCv.active
        ? html`
            <div class="mv-cross-banner">
              <div class="mv-cross-banner-info">
                <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
                <div class="mv-cross-banner-text">
                  <span class="mv-cv-banner-title-row">
                    <span class="mv-cross-banner-title">${common.cross_vent_active}</span>
                    ${
                      writeSummary.activePending
                        ? html`
                            <span
                              class="mv-chip is-info mv-cv-banner-pending mv-pending-pulse${
                                this._animVis.paused ? " is-paused" : ""
                              }"
                            >
                              <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                              <span>${labels.active_banner_pending}</span>
                            </span>
                          `
                        : nothing
                    }
                  </span>
                  <span class="mv-cross-banner-flow">
                    ${common.cross_vent_flow
                      .replaceAll("{supply_units}", activeCv.supply_units.join(", "))
                      .replaceAll("{supply_flow}", supplyFlowText)
                      .replaceAll("{extract_units}", activeCv.extract_units.join(", "))
                      .replaceAll("{extract_flow}", extractFlowText)}
                  </span>
                </div>
              </div>

              <div class="mv-cv-banner-actions">
                ${allSensor ? html`${balancedBtn}${sensorBtn}` : html`${sensorBtn}${balancedBtn}`}
              </div>
            </div>
          `
        : nothing,
    });
  }

  private _renderSuggestions(
    data: CrossVentilationPayload,
    suggestions: readonly CrossVentSuggestion[],
    lang: string,
    labels: CrossVentLabels,
    controlsBusy: boolean,
  ): TemplateResult | typeof nothing {
    if (suggestions.length === 0) return nothing;

    return html`
      <div class="mv-cv-suggestions">
        <span class="mv-cv-section-label">${labels.suggestions_label}</span>
        <div
          class="mv-cv-suggestions-row"
          role="group"
          aria-label=${labels.suggestions_label}
        >
          ${suggestions.map((suggestion) => {
            const selected =
              this._activeSource?.kind === "suggestion" &&
              this._activeSource.kindName === suggestion.kind &&
              rolesMatchSuggestion(data.units, this._roles, suggestion);
            let icon: string;
            let title: string;
            let detail = "";
            if (suggestion.kind === "summer_cooling") {
              icon = "mdi:weather-windy";
              title = labels.suggestion_summer_cooling;
              const warmestTemp = _isFiniteNumber(suggestion.warmestTemp)
                ? suggestion.warmestTemp
                : null;
              const outdoorTemp = _isFiniteNumber(suggestion.outdoorTemp)
                ? suggestion.outdoorTemp
                : null;
              if (warmestTemp !== null && outdoorTemp !== null) {
                const tempUnit = resolveTemperatureUnit(
                  this._widget.hass,
                  _firstUnitEntity(data.units, "extract_air_temperature") ??
                    _firstUnitEntity(data.units, "outdoor_air_temperature"),
                );
                detail = labels.suggestion_summer_detail
                  .replaceAll("{warmest}", formatTemperature(warmestTemp, 1, lang, tempUnit))
                  .replaceAll("{outdoor}", formatTemperature(outdoorTemp, 1, lang, tempUnit));
              }
            } else {
              const peakCo2 = _isFiniteNumber(suggestion.peakCo2)
                ? Math.round(suggestion.peakCo2)
                : null;
              const peakHumidity = _isFiniteNumber(suggestion.peakHumidity)
                ? suggestion.peakHumidity
                : null;
              icon = peakCo2 !== null ? "mdi:molecule-co2" : "mdi:water-percent";
              title = labels.suggestion_air_quality;
              if (peakCo2 !== null && peakHumidity !== null) {
                detail = labels.suggestion_air_quality_both
                  .replaceAll("{co2}", String(peakCo2))
                  .replaceAll("{humidity}", formatPercent(peakHumidity, 0, lang));
              } else if (peakCo2 !== null) {
                detail = labels.suggestion_air_quality_co2.replaceAll("{co2}", String(peakCo2));
              } else if (peakHumidity !== null) {
                detail = formatPercent(peakHumidity, 0, lang);
              }
            }
            return html`
              <button
                type="button"
                class="mv-btn-secondary mv-cv-suggestion-btn ${selected ? "is-selected" : ""}"
                data-suggestion-kind=${suggestion.kind}
                aria-pressed=${selected ? "true" : "false"}
                ?disabled=${controlsBusy}
                @click=${() => this._applySuggestion(data.units, suggestion)}
              >
                <ha-icon icon=${icon} aria-hidden="true"></ha-icon>
                <span>${title}</span>
                ${detail ? html`<span class="mv-cv-suggestion-detail">${detail}</span>` : nothing}
                <span class="mv-sr-only">${formatDashSep(lang)}${labels.suggestion_draft_only}</span>
              </button>
            `;
          })}
        </div>
      </div>
    `;
  }

  private _renderPresets(
    data: CrossVentilationPayload,
    lang: string,
    labels: CrossVentLabels,
    common: CrossVentCommonLabels,
    controlsBusy: boolean,
  ): TemplateResult | typeof nothing {
    const presets = this._config.presets ?? [];
    const favorites = this._favs.favorites;
    if (presets.length === 0 && favorites.length === 0) return nothing;

    const sectionLabel =
      presets.length > 0 && favorites.length > 0
        ? labels.presets_and_favorites_label
        : presets.length > 0
          ? labels.presets_label
          : labels.favorites_label;
    const pendingDeleteFav = this._favs.pendingDeleteFavorite;
    const deletePrompt = pendingDeleteFav
      ? labels.favorite_delete_confirm.replaceAll("{name}", pendingDeleteFav.name)
      : "";

    return html`
      <div class="mv-cv-presets">
        <div class="mv-cv-presets-head">
          <span class="mv-cv-section-label">${sectionLabel}</span>
          ${
            favorites.length > 0
              ? html`<span class="mv-cv-fav-local-note">${labels.favorites_browser_local}</span>`
              : nothing
          }
        </div>
        <div class="mv-cv-presets-row" role="group" aria-label=${sectionLabel}>
          ${presets.map((preset) => {
            const selected =
              this._activeSource?.kind === "preset" && this._activeSource.name === preset.name;
            return html`
              <button
                type="button"
                class="mv-btn-secondary mv-cv-preset-btn ${selected ? "is-selected" : ""}"
                aria-pressed=${selected ? "true" : "false"}
                ?disabled=${controlsBusy}
                @click=${() => this._applyPreset(data.units, preset)}
              >
                <ha-icon icon="mdi:bookmark-outline" aria-hidden="true"></ha-icon>
                <span>${preset.name}</span>
              </button>
            `;
          })}
          ${favorites.map((fav) => {
            const selected =
              this._activeSource?.kind === "favorite" && this._activeSource.id === fav.id;
            const isConfirming = pendingDeleteFav?.id === fav.id;
            return html`
              <span
                class="mv-cv-fav-pill ${selected ? "is-selected" : ""}"
                data-favorite-id=${fav.id}
              >
                <button
                  type="button"
                  class="mv-cv-fav-apply"
                  aria-pressed=${selected ? "true" : "false"}
                  ?disabled=${controlsBusy}
                  @click=${() => this._applyFavorite(data.units, fav)}
                >
                  <ha-icon
                    icon=${selected ? "mdi:star" : "mdi:star-outline"}
                    aria-hidden="true"
                  ></ha-icon>
                  <span>${fav.name}</span>
                </button>
                <button
                  type="button"
                  class="mv-cv-fav-delete"
                  aria-label=${labels.favorite_delete_aria.replaceAll("{name}", fav.name)}
                  aria-expanded=${isConfirming ? "true" : "false"}
                  aria-controls=${isConfirming ? "mv-cv-fav-delete-bar" : nothing}
                  ?disabled=${controlsBusy}
                  @click=${() => this._favs.requestDelete(fav)}
                >
                  <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
                </button>
              </span>
            `;
          })}
        </div>
        ${
          pendingDeleteFav
            ? html`
                <div
                  id="mv-cv-fav-delete-bar"
                  class="mv-confirm-bar is-danger mv-cv-fav-confirm"
                  role="group"
                  aria-label=${deletePrompt}
                  @keydown=${(ev: KeyboardEvent) =>
                    this._favs.handleDeleteConfirmKeyDown(ev, controlsBusy)}
                >
                  <span>${deletePrompt}</span>
                  <div class="mv-confirm-actions">
                    <button
                      type="button"
                      class="mv-btn-secondary mv-cv-fav-delete-cancel"
                      ?disabled=${controlsBusy}
                      @click=${() => this._favs.cancelDelete()}
                    >
                      ${common.cancel}
                    </button>
                    <button
                      type="button"
                      class="mv-btn-secondary is-danger mv-cv-fav-delete-confirm"
                      aria-label=${labels.favorite_delete_aria.replaceAll(
                        "{name}",
                        pendingDeleteFav.name,
                      )}
                      ?disabled=${controlsBusy}
                      @click=${() => this._favs.confirmDelete(data)}
                    >
                      <ha-icon icon="mdi:delete-outline" aria-hidden="true"></ha-icon>
                      <span>${isGermanLang(lang) ? "Löschen" : "Delete"}</span>
                    </button>
                  </div>
                </div>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderControls(
    displayAirflow: number,
    unitMaxSlider: number,
    effectiveLimit: number | null,
    hasAnyAssigned: boolean,
    labels: CrossVentLabels,
    common: CrossVentCommonLabels,
    controlsBusy: boolean,
  ): TemplateResult {
    const sliderMax = Math.max(unitMaxSlider, this._airflow, displayAirflow);
    const sliderSoftMax =
      effectiveLimit !== null ? effectiveLimit : sliderMax > unitMaxSlider ? unitMaxSlider : null;
    const limitExceeded = sliderSoftMax !== null && displayAirflow > sliderSoftMax;
    const sliderLabel = this._balanceAirflow ? labels.airflow_label_balanced : labels.airflow_label;
    const sliderDescription =
      sliderSoftMax !== null
        ? limitExceeded
          ? labels.slider_limit_exceeded.replaceAll("{max}", String(sliderSoftMax))
          : labels.slider_limit_hint.replaceAll("{max}", String(sliderSoftMax))
        : "";

    return html`
      <div class="mv-cv-controls">
        <div class="mv-cv-slider-head">
          <span class="mv-cv-section-label">${sliderLabel}</span>
          <span class="mv-cv-slider-readout">
            ${
              sliderSoftMax !== null
                ? html`
                    <span
                      class="mv-chip is-compact mv-cv-limit-pill ${
                        limitExceeded ? "is-warn is-exceeded" : ""
                      }"
                    >
                      ${labels.slider_limit_hint.replaceAll("{max}", String(sliderSoftMax))}
                    </span>
                  `
                : nothing
            }
            <span class="mv-cv-slider-val">${displayAirflow}\u00a0${common.m3h_unit}</span>
          </span>
        </div>

        <mv-airflow-slider
          .value=${live(this._airflow)}
          .min=${1}
          .max=${sliderMax}
          .softMax=${sliderSoftMax}
          .tone=${"balanced"}
          .disabled=${controlsBusy}
          .invalid=${limitExceeded}
          .paused=${this._animVis.paused}
          .label=${sliderLabel}
          .description=${sliderDescription}
          .unitLabel=${common.m3h_unit}
          @airflow-preview=${this._onAirflowPreview}
          @airflow-commit=${this._onAirflowCommit}
          @airflow-cancel=${this._onAirflowCancel}
        ></mv-airflow-slider>

        <div class="mv-cv-options-row">
          <span
            class="mv-cv-balance-wrap ${this._balanceAirflow ? "is-active" : ""} ${
              controlsBusy ? "is-disabled" : ""
            }"
          >
            <button
              type="button"
              role="switch"
              class="mv-cv-balance-btn ${this._balanceAirflow ? "is-active" : ""}"
              aria-checked=${this._balanceAirflow ? "true" : "false"}
              ?disabled=${controlsBusy}
              @click=${this._toggleBalance}
            >
              <span class="mv-cv-switch-track" aria-hidden="true">
                <span class="mv-cv-switch-thumb"></span>
              </span>
              <span>${labels.balance_toggle}</span>
            </button>
            <mv-tooltip
              class="mv-cv-balance-tip"
              .text=${labels.balance_tooltip}
              .label=${labels.balance_tooltip_label}
            ></mv-tooltip>
          </span>

          <button
            type="button"
            class="mv-btn-secondary mv-cv-swap-btn"
            ?disabled=${controlsBusy || !hasAnyAssigned}
            @click=${this._onSwapDirection}
          >
            <ha-icon icon="mdi:swap-horizontal" aria-hidden="true"></ha-icon>
            <span>${labels.swap_direction}</span>
          </button>
        </div>
      </div>
    `;
  }

  private _renderPreview(
    data: CrossVentilationPayload,
    plan: CrossVentPlan,
    neutralUnbalancedUnits: readonly string[],
    saveBarOpen: boolean,
    labels: CrossVentLabels,
    common: CrossVentCommonLabels,
    controlsBusy: boolean,
  ): TemplateResult {
    const hasBothSides = plan.supplyAssignments.length > 0 && plan.extractAssignments.length > 0;
    if (!hasBothSides) {
      return html`
        <div class="mv-cv-preview" role="region" aria-label=${labels.preview_heading}>
          <div class="mv-cv-preview-head">
            <span class="mv-cv-section-label">${labels.preview_heading}</span>
          </div>
          <span class="mv-cv-preview-empty">${labels.preview_empty}</span>
        </div>
      `;
    }

    const atFavoriteLimit = this._favs.favorites.length >= MAX_LOCAL_FAVORITES;
    const pressure = computeCrossVentPressureSummary(plan.totalSupply, plan.totalExtract);
    const unbalanced = pressure.kind !== "balanced";
    const pressureLabel =
      pressure.kind === "balanced"
        ? common.balanced
        : pressure.kind === "overpressure"
          ? labels.preview_overpressure
          : labels.preview_underpressure;
    const sumSideCapacity = (assignments: CrossVentPlan["supplyAssignments"]): number =>
      assignments.reduce(
        (sum, entry) =>
          sum +
          (_isFiniteNumber(entry.unit.max_airflow)
            ? Math.max(0, Math.floor(entry.unit.max_airflow))
            : 0),
        0,
      );
    const supplyMax = sumSideCapacity(plan.supplyAssignments);
    const extractMax = sumSideCapacity(plan.extractAssignments);
    const interiorMax =
      supplyMax > 0 && extractMax > 0
        ? Math.min(supplyMax, extractMax)
        : supplyMax || extractMax || 100;
    const flowActive = data.gateway_connected !== false;
    this._flowRates = flowActive
      ? {
          supply: flowPlaybackRate(plan.totalSupply, supplyMax),
          extract: flowPlaybackRate(plan.totalExtract, extractMax),
          interior: flowPlaybackRate(Math.min(plan.totalSupply, plan.totalExtract), interiorMax),
        }
      : null;
    const { supplyDur, extractDur, interiorDur } = computeHouseFlowAnimationDurations({
      supplyFlow: plan.totalSupply,
      extractFlow: plan.totalExtract,
      supplyMax,
      extractMax,
      active: flowActive,
    });
    const { supplyWidth, extractWidth } = computeImbalanceStrokeWidths(
      plan.totalSupply,
      plan.totalExtract,
      unbalanced,
    );
    const pillSrText = (
      unitName: string,
      roleLabel: string,
      flow: number,
      maxAirflow: number,
      exceedsMax: boolean,
    ): string => {
      const safeMax = _isFiniteNumber(maxAirflow) ? Math.max(0, Math.floor(maxAirflow)) : 0;
      return (exceedsMax ? labels.preview_pill_overloaded_aria : labels.preview_pill_aria)
        .replaceAll("{unit}", unitName)
        .replaceAll("{role}", roleLabel)
        .replaceAll("{flow}", String(flow))
        .replaceAll("{max}", String(safeMax));
    };

    return html`
      <div
        class="mv-cv-preview ${unbalanced ? "is-unbalanced" : ""}"
        role="region"
        aria-label=${labels.preview_heading}
      >
        <div class="mv-cv-preview-head">
          <span class="mv-cv-section-label">${labels.preview_heading}</span>
        </div>

        <div class="mv-cv-stage">
          <div class="mv-cv-stage-side is-supply">
            <span class="mv-cv-stage-label is-supply">
              <ha-icon icon="mdi:arrow-right-circle-outline" aria-hidden="true"></ha-icon>
              <span>${common.supply}</span>
            </span>
            <span class="mv-cv-stage-val-row">
              <span class="mv-cv-stage-val">${plan.totalSupply}</span>
              <span class="mv-cv-stage-unit">${common.m3h_unit}</span>
            </span>
          </div>

          <div class="mv-cv-stage-house">
            <span class="mv-hf-stage">
              ${renderHouseFlowSvg({
                uid: this._svgUid,
                variant: "cross_vent",
                crossVent: true,
                unbalanced,
                supplyDur,
                extractDur,
                interiorDur,
                supplyWidth,
                extractWidth,
                paused: this._animVis.paused,
              })}
              <span class="mv-hf-overlay">
                <span class="mv-hf-val-row">
                  <span class="mv-hf-val">${pressure.deltaText}</span>
                  <span class="mv-hf-unit">${common.m3h_unit}</span>
                </span>
                <span class="mv-hf-dir" title=${pressureLabel}>${pressureLabel}</span>
              </span>
            </span>
          </div>

          <div class="mv-cv-stage-side is-extract">
            <span class="mv-cv-stage-label is-extract">
              <ha-icon icon="mdi:arrow-left-circle-outline" aria-hidden="true"></ha-icon>
              <span>${common.extract}</span>
            </span>
            <span class="mv-cv-stage-val-row">
              <span class="mv-cv-stage-val">${plan.totalExtract}</span>
              <span class="mv-cv-stage-unit">${common.m3h_unit}</span>
            </span>
          </div>
        </div>

        <div class="mv-cv-preview-chips">
          <span class="mv-cv-flow-group is-supply" role="group" aria-label=${common.supply}>
            ${plan.supplyAssignments.map(
              (entry) => html`
                <span
                  class="mv-chip mv-cv-flow-pill is-supply ${
                    entry.exceedsMax ? "is-overloaded" : ""
                  }"
                  title=${entry.unit.name}
                >
                  <span class="mv-cv-flow-pill-name" aria-hidden="true">${entry.unit.name}</span>
                  <span class="mv-cv-flow-pill-val" aria-hidden="true">${entry.flow} ↑</span>
                  <span class="mv-sr-only">
                    ${pillSrText(
                      entry.unit.name,
                      common.supply,
                      entry.flow,
                      entry.unit.max_airflow,
                      entry.exceedsMax,
                    )}
                  </span>
                </span>
              `,
            )}
          </span>
          <span class="mv-cv-flow-group is-extract" role="group" aria-label=${common.extract}>
            ${plan.extractAssignments.map(
              (entry) => html`
                <span
                  class="mv-chip mv-cv-flow-pill is-extract ${
                    entry.exceedsMax ? "is-overloaded" : ""
                  }"
                  title=${entry.unit.name}
                >
                  <span class="mv-cv-flow-pill-name" aria-hidden="true">${entry.unit.name}</span>
                  <span class="mv-cv-flow-pill-val" aria-hidden="true">${entry.flow} ↓</span>
                  <span class="mv-sr-only">
                    ${pillSrText(
                      entry.unit.name,
                      common.extract,
                      entry.flow,
                      entry.unit.max_airflow,
                      entry.exceedsMax,
                    )}
                  </span>
                </span>
              `,
            )}
          </span>
        </div>

        <div class="mv-cv-preview-footer">
          ${
            atFavoriteLimit
              ? html`
                  <span class="mv-cv-save-limit">
                    ${labels.favorite_limit_reached.replaceAll(
                      "{max}",
                      String(MAX_LOCAL_FAVORITES),
                    )}
                  </span>
                `
              : html`
                  <button
                    type="button"
                    class="mv-btn-secondary mv-cv-save-trigger"
                    aria-expanded=${saveBarOpen ? "true" : "false"}
                    aria-controls=${saveBarOpen ? "mv-cv-save-bar" : nothing}
                    ?disabled=${controlsBusy}
                    @click=${() =>
                      this._favs.saveOpen
                        ? this._favs.cancelSave()
                        : this._favs.openSave(data, this._roles)}
                  >
                    <ha-icon icon="mdi:star-plus-outline" aria-hidden="true"></ha-icon>
                    <span>${labels.favorite_save_btn}</span>
                  </button>
                `
          }
          ${
            unbalanced
              ? html`
                  <span class="mv-cv-imbalance-note">
                    <ha-icon icon="mdi:scale-unbalanced" aria-hidden="true"></ha-icon>
                    <span>${labels.preview_auto_balance_off}</span>
                  </span>
                `
              : nothing
          }
          ${
            neutralUnbalancedUnits.length > 0
              ? html`
                  <span class="mv-cv-neutral-note">
                    ${labels.neutral_unbalanced_note.replaceAll(
                      "{units}",
                      neutralUnbalancedUnits.join(", "),
                    )}
                  </span>
                `
              : nothing
          }
        </div>
      </div>
    `;
  }

  private _renderSaveBar(
    data: CrossVentilationPayload,
    saveBarOpen: boolean,
    displayAirflow: number,
    labels: CrossVentLabels,
    common: CrossVentCommonLabels,
    controlsBusy: boolean,
  ): TemplateResult | typeof nothing {
    if (!saveBarOpen) {
      return nothing;
    }
    return html`
      <div
        id="mv-cv-save-bar"
        class="mv-cv-save-bar"
        role="group"
        aria-label=${labels.favorite_save_btn}
        @keydown=${(ev: KeyboardEvent) => this._favs.handleSaveBarKeyDown(ev, controlsBusy)}
      >
        <input
          type="text"
          class="mv-cv-save-input"
          maxlength=${MAX_FAVORITE_NAME_LENGTH}
          .value=${live(this._favs.saveName)}
          aria-label=${labels.favorite_name_label}
          placeholder=${labels.favorite_name_placeholder}
          ?disabled=${controlsBusy}
          @input=${(ev: Event) => {
            if (ev.currentTarget instanceof HTMLInputElement) {
              this._favs.setSaveName(ev.currentTarget.value);
            }
          }}
          @keydown=${(ev: KeyboardEvent) =>
            this._favs.handleSaveInputKeyDown(
              ev,
              data,
              this._roles,
              displayAirflow,
              this._balanceAirflow,
              controlsBusy,
            )}
        />
        <div class="mv-cv-save-actions">
          <button
            type="button"
            class="mv-btn-tonal mv-cv-save-confirm"
            ?disabled=${controlsBusy || !this._favs.saveName.trim()}
            @click=${() =>
              this._favs.confirmSave(data, this._roles, displayAirflow, this._balanceAirflow)}
          >
            ${labels.favorite_save_confirm}
          </button>
          <button
            type="button"
            class="mv-btn-secondary mv-cv-save-cancel"
            ?disabled=${controlsBusy}
            @click=${() => this._favs.cancelSave()}
          >
            ${common.cancel}
          </button>
        </div>
        <span class="mv-cv-fav-local-note mv-cv-save-note">${labels.favorites_browser_local}</span>
      </div>
    `;
  }

  private _renderFooter(
    data: CrossVentilationPayload,
    plan: CrossVentPlan,
    displayAirflow: number,
    labels: CrossVentLabels,
    controlsBusy: boolean,
  ): TemplateResult {
    const active = data.active_cross_ventilation.active;
    const noHass = !this._widget.hass;
    const startingBusy = this._busyAction === "start";
    const startLabel = startingBusy
      ? active
        ? labels.updating
        : labels.starting
      : active
        ? labels.update_btn
        : labels.start_btn;

    return html`
      <div class="mv-cv-footer-actions">
        <button
          type="button"
          class="${active ? "mv-btn-tonal" : "mv-btn-primary"} mv-cv-start-btn"
          aria-busy=${startingBusy ? "true" : "false"}
          ?disabled=${controlsBusy || noHass || !plan.canStart || data.gateway_connected === false}
          @click=${() => void this._startCrossVentilation(data, plan, displayAirflow)}
        >
          <ha-icon
            icon=${startingBusy ? "mdi:progress-clock" : "mdi:play-circle-outline"}
            aria-hidden="true"
          ></ha-icon>
          <span>${startLabel}</span>
        </button>

        ${
          this._userDirty
            ? html`
                <button
                  type="button"
                  class="mv-btn-secondary mv-cv-reset-btn"
                  ?disabled=${controlsBusy}
                  @click=${() => this._resetDraft(data)}
                >
                  <ha-icon icon="mdi:restore" aria-hidden="true"></ha-icon>
                  <span>${labels.reset_draft}</span>
                </button>
              `
            : nothing
        }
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
          _isFiniteNumber(u.supply_air_flow) &&
          _isFiniteNumber(u.extract_air_flow) &&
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

    return html`
      <ha-card class="tone-${tone}">
        ${this._renderHeader(data, plan, tone, lang, labels, common)}

        <div class="mv-stack">
          ${renderPostLoadErrorBanner(this._widget.error, common.retry, this._widget.retry)}
          ${this._renderSystemAlerts(data, plan, displayAirflow, writeSummary, labels, controlsBusy)}
          ${this._renderActiveBanner(data, writeSummary, returnFlow, labels, common, controlsBusy)}

          ${renderLiveRegion({
            role: "alert",
            politeness: "assertive",
            extraClass: "mv-cv-live-region",
            content: this._actionError
              ? renderDismissibleErrorBox(
                  this._actionError,
                  common.close,
                  () => this._dismissActionError(),
                  null,
                )
              : nothing,
          })}

          ${this._renderSuggestions(data, suggestions, lang, labels, controlsBusy)}
          ${this._renderPresets(data, lang, labels, common, controlsBusy)}

          <div class="mv-cv-workspace">
            <div class="mv-cv-units-col">
              <div class="mv-divider-list">
                ${data.units.map((unit) =>
                  this._renderUnitRow(
                    data.units,
                    unit,
                    lang,
                    labels,
                    common,
                    controlsBusy,
                    gatewayOffline,
                  ),
                )}
              </div>
            </div>

            <div class="mv-cv-console-col">
              ${this._renderControls(
                displayAirflow,
                unitMaxSlider,
                effectiveLimit,
                hasAnyAssigned,
                labels,
                common,
                controlsBusy,
              )}
              ${this._renderPreview(
                data,
                plan,
                neutralUnbalancedUnits,
                saveBarOpen,
                labels,
                common,
                controlsBusy,
              )}
              ${this._renderSaveBar(data, saveBarOpen, displayAirflow, labels, common, controlsBusy)}

              <div
                class="mv-alert-stack ${visibleIssues.length === 0 && !showUnbalancedWarning ? "is-empty" : ""}"
                role="status"
                aria-live="polite"
              >
                ${visibleIssues.map((issue) => this._renderIssue(issue, labels, controlsBusy))}
                ${
                  showUnbalancedWarning
                    ? renderAlertRow({
                        severity: "warning",
                        icon: "mdi:fireplace-off",
                        title: labels.unbalanced_safety_warning.replaceAll(
                          "{delta}",
                          unbalancedDeltaText,
                        ),
                        extraClass: "mv-cv-unbalanced-warning",
                      })
                    : nothing
                }
              </div>

              ${this._renderFooter(data, plan, displayAirflow, labels, controlsBusy)}
            </div>
          </div>
        </div>
      </ha-card>
    `;
  }
}
