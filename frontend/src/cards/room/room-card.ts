/**
 * `custom:meltem-room-card` — Native `m³/h` Material 3 Meltem room ventilation & air-quality card.
 *
 * Supports `full`, `compact`, and flat native-HA `tile` layouts, atomic
 * `meltem_ventilation.set_airflow` writes (coupled or split with frost-protection
 * lock), header mode dropdown for sensor-capable units, WAAPI airflow-proportional
 * fan motion, keypad quick modes + intensive override, inline write-issue retry,
 * and clickable air-quality KPIs.
 */

import { html, nothing, type PropertyValues, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";

import type { AirflowSliderTone } from "../../components/airflow_slider.ts";
import "../../components/airflow_slider.ts";
import "../../components/tooltip.ts";
import { AnimationVisibilityController } from "../../controllers/animation_visibility.ts";
import { FlowAnimationController } from "../../controllers/flow_animation.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N } from "../../generated/i18n/common.ts";
import { ROOM_CARD_I18N } from "../../generated/i18n/room.ts";
import type { AlertItemPayload, RoomOverviewPayload } from "../../generated/ws_types.ts";
import { formatPercent, formatTemperature, resolveTemperatureUnit } from "../../shared/format.ts";
import { unrefTimer } from "../../shared/timer.ts";
import {
  MV_ALERT_STYLES,
  MV_BUTTON_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_COUPLING_BRACKET_STYLES,
  MV_MENU_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import { showToast } from "../../toast.ts";
import type { HomeAssistant } from "../../types.ts";
import {
  type ConfigResetAction,
  cleanConfigString,
  cleanOptionalBoolean,
  MeltemWidgetCard,
} from "../base_card.ts";
import {
  type ChipToneOption,
  chipToneClass,
  type IconBadgeTone,
  iconBadgeToneClass,
  type MenuItemOption,
  renderAlertRow,
  renderCardChromeState,
  renderCouplingBracket,
  renderEntityChip,
  renderLiveRegion,
  renderMenuPanel,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { cardMeta } from "../meta.ts";
import {
  buildEntityWatchKey,
  type CardTone,
  callHaService,
  canNavigateRoom,
  co2ChipTone,
  dispatchMoreInfo,
  focusShadowElement,
  handleSpaLinkClick,
  isAutomatedOperationMode,
  isSensorControlledOperationMode as isSensorControlledMode,
  isTerminalWriteIssue,
  navigateToLovelacePath,
  normalizeTargetRef,
  resolveCardLabels,
  resolveRoomHref,
} from "../shared.ts";
import {
  airflowToFanPercentage,
  averageMeasuredAirflow,
  buildTileKpis,
  type CommonLabels,
  clampAirflow,
  computeActualMismatchText,
  computeAirChangeRateChip,
  computeAirflowHeadline,
  computeMeasuredSummaryValue,
  computeModeBadge,
  computeMoldRiskChip,
  computeRoomBadgeTone,
  computeRoomCardTone,
  computeRoomFanVisual,
  computeSideMeasuredDivergence,
  computeTileAlert,
  computeWriteBadge,
  coupledSliderValue,
  DEFAULT_RESTORE_AIRFLOW,
  type EffectiveTargetPair,
  effectiveTargetPair,
  filterChipTone,
  formatDehumidifyTooltip,
  formatDewPointShort,
  formatHumidityKpiTooltip,
  hrvStatusTooltip,
  humidityMoldTone,
  intensivePresetMeta,
  isFrostSplitBlocked,
  isRoomEffectivelyAvailable,
  isRoomInitializing,
  isRoomStopped,
  isTransientWriteStatus,
  loadRememberedAirflow,
  type ModeBadgeInfo,
  operationModeOptionIcon,
  operationModeOptionLabel,
  postWriteRampGraceRemainingMs,
  presetAirflowMeta,
  presetOptionIcon,
  presetOptionLabel,
  type RoomCardConfig,
  type RoomCardLayout,
  type RoomFanVisual,
  type RoomHeadline,
  type RoomKpiMode,
  type RoomLabels,
  type RoomWriteBadge,
  resolveModeMenuOptions,
  resolveRoomKpiMode,
  resolveRoomLayout,
  resolveSplitMode,
  saveRememberedAirflow,
  stripUnitAlertPrefix,
} from "./room-logic.ts";
import { ROOM_CARD_STYLES } from "./room-styles.ts";

const _CONFIRMED_FLASH_MS = 4_000;
const _COMMITTED_HOLD_MS = 3_000;

function _cleanEntityId(id: string | null | undefined): string | undefined {
  if (typeof id !== "string") return undefined;
  const trimmed = id.trim();
  return trimmed || undefined;
}

function _finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function _finiteRoundedNonNegative(value: unknown): number | null {
  const finite = _finiteNumber(value);
  return finite !== null ? Math.max(0, Math.round(finite)) : null;
}

function _isFreshWriteAt(nextAt: string | null, prevAt: string | null): boolean {
  return nextAt === null || prevAt === null || nextAt !== prevAt;
}

function _sliderLabel(name: string, suffix: string): string {
  const cleanName = name.trim();
  return cleanName ? `${cleanName} ${suffix}` : suffix;
}

function _normalizePathname(pathname: string | null | undefined): string {
  const clean = typeof pathname === "string" ? pathname.trim() : "";
  if (!clean) return "";
  return clean.replace(/\/+$/, "") || "/";
}

function _isAlreadyOnNavigationPath(
  currentPathname: string,
  navPath: string,
  resolvedNavPath: string,
): boolean {
  if (!currentPathname) return false;
  if (resolvedNavPath === currentPathname) return true;
  if (!navPath.startsWith("/")) {
    const cleanRel = _normalizePathname(`/${navPath}`);
    if (currentPathname === cleanRel) return true;
  }
  return false;
}

function _firstMoreInfoEntity(data: RoomOverviewPayload): string | undefined {
  return (
    _cleanEntityId(data.entities.supply_level) ??
    _cleanEntityId(data.entities.extract_level) ??
    _cleanEntityId(data.entities.operation_mode) ??
    _cleanEntityId(data.entities.connectivity)
  );
}

interface CommittedAirflowHold {
  readonly supply: number;
  readonly extract: number;
  readonly prevSupply: number | null;
  readonly prevExtract: number | null;
  readonly prevWriteAt: string | null;
}

type RetryableWriteIntent =
  | { readonly kind: "airflow"; readonly supply: number; readonly extract: number }
  | { readonly kind: "preset"; readonly option: string }
  | { readonly kind: "intensive"; readonly turnOn: boolean }
  | { readonly kind: "mode"; readonly option: string }
  | { readonly kind: "time_program"; readonly turnOn: boolean };

interface RoomRenderView {
  data: RoomOverviewPayload;
  effectiveAvailable: boolean;
  room: RoomLabels;
  common: CommonLabels;
  lang: string;
  layout: RoomCardLayout;
  compact: boolean;
  tone: CardTone;
  badgeTone: IconBadgeTone;
  fanVisual: RoomFanVisual;
  modeBadge: ModeBadgeInfo;
  modeMenuOptions: readonly string[];
  splitMode: boolean;
  target: EffectiveTargetPair;
  headline: RoomHeadline;
  writeBadge: RoomWriteBadge | null;
  inlineWriteBadge: RoomWriteBadge | null;
  actualMismatch: string | null;
  supplyDivergence: number | null;
  extractDivergence: number | null;
  measuredSummaryValue: string | null;
  hasDivergence: boolean;
  isAutomatedMode: boolean;
  isFrostLocked: boolean;
  isStopped: boolean;
  isRunning: boolean;
  powerAriaLabel: string;
  powerTitle: string;
  splitAriaLabel: string | undefined;
  controlsDisabled: boolean;
  canControlAirflow: boolean;
  canTogglePower: boolean;
  canToggleLink: boolean;
  canRetryWrite: boolean;
  showBalanceApply: boolean;
  isIntensiveActive: boolean;
  timeProgramEntity: string | undefined;
  isTimeProgramActive: boolean;
  isTimeProgramPending: boolean;
  isPending: boolean;
  sliderTone: "balanced" | "intensive";
  showHeader: boolean;
  showProfileBadge: boolean;
  navPath: string | undefined;
  canNavigateTitle: boolean;
  moreInfoEntity: string | undefined;
  kpiMode: RoomKpiMode;
  isPreviewing: boolean;
  isAutoModulated: boolean;
  err: string | null;
  writeAnnouncement: string;
}

export class MeltemRoomCard extends MeltemWidgetCard<RoomCardConfig, RoomOverviewPayload> {
  protected static override _meta = cardMeta("meltem-room-card");

  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_ALERT_STYLES,
    MV_BUTTON_STYLES,
    MV_CHIP_STYLES,
    MV_COUPLING_BRACKET_STYLES,
    MV_MENU_STYLES,
    ROOM_CARD_STYLES,
  ];

  static override properties = {
    _splitOverride: { state: true },
    _previewSupply: { state: true },
    _previewExtract: { state: true },
    _committedTarget: { state: true },
    _busy: { state: true },
    _showConfirmed: { state: true },
    _modeMenuOpen: { state: true },
  };

  declare private _splitOverride: boolean | null;
  declare private _previewSupply: number | null;
  declare private _previewExtract: number | null;
  declare private _committedTarget: CommittedAirflowHold | null;
  declare private _busy: boolean;
  declare private _showConfirmed: boolean;
  declare private _modeMenuOpen: boolean;

  private _lastNonZero = DEFAULT_RESTORE_AIRFLOW;
  private _lastNonZeroUnitKey: string | null = null;
  private _lastAirflowLinked: boolean | null = null;
  private _lastWriteIntent: RetryableWriteIntent | null = null;
  private _confirmedTimer: ReturnType<typeof setTimeout> | null = null;
  private _committedTargetTimer: ReturnType<typeof setTimeout> | null = null;
  private _rampGraceTimer: ReturnType<typeof setTimeout> | null = null;
  private _awaitingConfirm = false;
  private _awaitingConfirmSince: string | null = null;
  private _actionGen = 0;
  private _linkToggleGen = 0;
  private _linkToggleInFlight = false;
  private _currentFanRate = 0;
  private _modeMenuDoc: Document | null = null;
  private readonly _animVis: AnimationVisibilityController;
  private readonly _flowAnim: FlowAnimationController;

  constructor() {
    super({
      subscribeType: "meltem_ventilation/subscribe_room_overview",
      fallbackType: "meltem_ventilation/room_overview",
      initialConfig: {},
    });
    this._splitOverride = null;
    this._previewSupply = null;
    this._previewExtract = null;
    this._committedTarget = null;
    this._busy = false;
    this._showConfirmed = false;
    this._modeMenuOpen = false;
    this._animVis = new AnimationVisibilityController(this);
    this._flowAnim = new FlowAnimationController(this);
  }

  protected override _normalizeConfig(raw: Record<string, unknown>): RoomCardConfig {
    const rawNavPath = cleanConfigString(raw.navigation_path);
    return {
      type: cleanConfigString(raw.type),
      unit: normalizeTargetRef(raw.unit),
      entity: normalizeTargetRef(raw.entity),
      layout:
        raw.layout === "full" || raw.layout === "compact" || raw.layout === "tile"
          ? raw.layout
          : undefined,
      show_header: cleanOptionalBoolean(raw.show_header),
      show_profile_badge: cleanOptionalBoolean(raw.show_profile_badge),
      show_kpis: cleanOptionalBoolean(raw.show_kpis),
      kpi_mode:
        raw.kpi_mode === "all" ||
        raw.kpi_mode === "overview" ||
        raw.kpi_mode === "air_quality" ||
        raw.kpi_mode === "none"
          ? raw.kpi_mode
          : undefined,
      navigation_path: canNavigateRoom(rawNavPath, true) ? rawNavPath : undefined,
      language: cleanConfigString(raw.language),
    };
  }

  protected override _configResetAction(
    prevConfig: RoomCardConfig,
    nextConfig: RoomCardConfig,
    hadConfig: boolean,
  ): ConfigResetAction {
    if (nextConfig.unit !== prevConfig.unit || nextConfig.entity !== prevConfig.entity) {
      return "clear";
    }
    return super._configResetAction(prevConfig, nextConfig, hadConfig);
  }

  protected override _onConfigChanged(
    prevConfig: RoomCardConfig,
    nextConfig: RoomCardConfig,
  ): void {
    if (nextConfig.unit !== prevConfig.unit || nextConfig.entity !== prevConfig.entity) {
      this._resetTransientState(true);
    } else if (resolveRoomLayout(nextConfig) !== resolveRoomLayout(prevConfig)) {
      this._previewSupply = null;
      this._previewExtract = null;
      this._closeModeMenu(false);
    } else if (nextConfig.show_header === false) {
      this._closeModeMenu(false);
    }
  }

  protected override _cardSizeOptions(): { readonly layout: RoomCardLayout } {
    return { layout: resolveRoomLayout(this._config) };
  }

  protected override _hassReactivitySignature(hass: HomeAssistant | null | undefined): string {
    const data = this._widget.data;
    if (!hass || !data?.found) return "";
    const entities = data.entities;
    return [
      resolveTemperatureUnit(hass, _cleanEntityId(entities.extract_air_temperature)),
      resolveTemperatureUnit(hass, _cleanEntityId(entities.supply_air_temperature)),
      resolveTemperatureUnit(hass, _cleanEntityId(entities.outdoor_air_temperature)),
      resolveTemperatureUnit(hass, _cleanEntityId(entities.dew_point_extract_air)),
    ].join("|");
  }

  protected override _onHassChanged(
    _prevHass: HomeAssistant | null | undefined,
    nextHass: HomeAssistant | null | undefined,
  ): void {
    if (!nextHass) {
      this._previewSupply = null;
      this._previewExtract = null;
      this._clearCommittedTarget();
      this._clearRampGraceTimer();
      this._closeModeMenu(false);
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._resetTransientState(false);
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this._syncFanAnimation();
  }

  private _syncFanAnimation(): void {
    this._flowAnim.setPaused(this._animVis.paused);
    const rotor = this.shadowRoot?.querySelector<HTMLElement>(".mv-fan-rotor") ?? null;
    if (!rotor) {
      this._flowAnim.prune(new Set());
      return;
    }
    this._flowAnim.prune(new Set([rotor]));
    this._flowAnim.syncFan(rotor, this._currentFanRate);
    // Attach a no-op rejection handler on WAAPI `finished` promises so
    // `anim.cancel()` never surfaces unhandled AbortErrors in strict runtimes.
    if (typeof rotor.getAnimations === "function") {
      for (const anim of rotor.getAnimations()) {
        anim.finished?.catch?.(() => {});
      }
    }
  }

  private _resetTransientState(resetUnitState: boolean): void {
    this._actionGen += 1;
    this._linkToggleGen += 1;
    this._linkToggleInFlight = false;
    this._busy = false;
    this._previewSupply = null;
    this._previewExtract = null;
    this._clearCommittedTarget();
    this._closeModeMenu(false);
    this._awaitingConfirm = false;
    this._awaitingConfirmSince = null;
    this._clearConfirmedState();
    this._clearRampGraceTimer();
    if (resetUnitState) {
      this._splitOverride = null;
      this._lastAirflowLinked = null;
      this._lastNonZero = DEFAULT_RESTORE_AIRFLOW;
      this._lastNonZeroUnitKey = null;
      this._lastWriteIntent = null;
    }
  }

  private _effectiveData(data: RoomOverviewPayload): RoomOverviewPayload {
    if (this._committedTarget === null || !isRoomEffectivelyAvailable(data)) return data;
    const { supply, extract } = this._committedTarget;
    const isOff = supply === 0 && extract === 0;
    return {
      ...data,
      supply_level: supply,
      extract_level: extract,
      operation_mode: isOff ? "off" : supply === extract ? "manual" : "unbalanced",
      intensive_active: isOff ? false : data.intensive_active,
    };
  }

  private _clearCommittedTarget(): void {
    if (this._committedTargetTimer !== null) {
      clearTimeout(this._committedTargetTimer);
      this._committedTargetTimer = null;
    }
    this._committedTarget = null;
  }

  private _holdCommittedTarget(hold: CommittedAirflowHold): void {
    if (!this.isConnected) return;
    if (this._committedTargetTimer !== null) {
      clearTimeout(this._committedTargetTimer);
    }
    this._committedTarget = hold;
    this._committedTargetTimer = unrefTimer(
      setTimeout(() => {
        this._committedTargetTimer = null;
        this._committedTarget = null;
      }, _COMMITTED_HOLD_MS),
    );
  }

  private _clearConfirmedState(): void {
    if (this._confirmedTimer !== null) {
      clearTimeout(this._confirmedTimer);
      this._confirmedTimer = null;
    }
    this._showConfirmed = false;
  }

  private _clearRampGraceTimer(): void {
    if (this._rampGraceTimer !== null) {
      clearTimeout(this._rampGraceTimer);
      this._rampGraceTimer = null;
    }
  }

  private _syncRampGraceTimer(payload: RoomOverviewPayload): void {
    this._clearRampGraceTimer();
    if (!this.isConnected || !isRoomEffectivelyAvailable(payload)) return;
    const remaining = postWriteRampGraceRemainingMs(payload, this._widget.serverNowMs());
    if (remaining <= 0) return;
    this._rampGraceTimer = unrefTimer(
      setTimeout(() => {
        this._rampGraceTimer = null;
        this.requestUpdate();
      }, remaining + 50),
    );
  }

  private _detachModeMenuListeners(): void {
    const doc = this._modeMenuDoc;
    if (!doc) return;
    this._modeMenuDoc = null;
    doc.removeEventListener("pointerdown", this._onModeMenuOutsideEvent);
    doc.removeEventListener("click", this._onModeMenuOutsideEvent);
  }

  private _attachModeMenuListeners(): void {
    const doc = this.ownerDocument ?? (typeof document !== "undefined" ? document : null);
    if (!doc || this._modeMenuDoc === doc) return;
    this._detachModeMenuListeners();
    this._modeMenuDoc = doc;
    doc.addEventListener("pointerdown", this._onModeMenuOutsideEvent);
    doc.addEventListener("click", this._onModeMenuOutsideEvent);
  }

  private readonly _onModeMenuOutsideEvent = (ev: Event): void => {
    if (!this._modeMenuOpen) return;
    const anchor = this.shadowRoot?.querySelector(".mv-mode-menu-anchor");
    if (anchor && typeof ev.composedPath === "function" && ev.composedPath().includes(anchor)) {
      return;
    }
    this._closeModeMenu(false);
  };

  private _openModeMenu(focusTarget: "none" | "first" | "last"): void {
    this._modeMenuOpen = true;
    this._attachModeMenuListeners();
    if (focusTarget === "first") {
      focusShadowElement(this, ".mv-mode-menu .mv-menu-item");
    } else if (focusTarget === "last") {
      void this.updateComplete.then(() => {
        if (!this.isConnected || !this._modeMenuOpen) return;
        const items = Array.from(
          this.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mv-mode-menu .mv-menu-item") ?? [],
        ).filter((el) => !el.disabled && !el.hidden);
        items[items.length - 1]?.focus();
      });
    }
  }

  private _closeModeMenu(restoreFocus: boolean): void {
    const wasOpen = this._modeMenuOpen;
    this._modeMenuOpen = false;
    this._detachModeMenuListeners();
    if (restoreFocus && wasOpen) {
      this.shadowRoot?.querySelector<HTMLElement>(".mv-mode-trigger")?.focus?.();
    }
  }

  private _onToggleModeMenu(ev: MouseEvent): void {
    if (this._modeMenuOpen) {
      this._closeModeMenu(false);
      return;
    }
    this._openModeMenu(ev.detail === 0 ? "first" : "none");
  }

  private _onModeTriggerKeydown(ev: KeyboardEvent): void {
    if (ev.isComposing || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    if (ev.key === "ArrowDown") {
      ev.preventDefault();
      if (this._modeMenuOpen) {
        focusShadowElement(this, ".mv-mode-menu .mv-menu-item");
      } else {
        this._openModeMenu("first");
      }
      return;
    }
    if (ev.key === "ArrowUp") {
      ev.preventDefault();
      this._openModeMenu("last");
      return;
    }
    if (ev.key === "Escape" && this._modeMenuOpen) {
      ev.preventDefault();
      ev.stopPropagation();
      this._closeModeMenu(true);
    }
  }

  protected override _wsParams(): Record<string, unknown> {
    const params = super._wsParams();
    if (this._config.unit) params.unit = this._config.unit;
    if (this._config.entity) params.entity_id = this._config.entity;
    return params;
  }

  protected override _watchKey(): string {
    const data = this._widget.data;
    if (!data?.found) return "";
    const ids: Array<string | null | undefined> = [
      ...Object.values(data.entities ?? {}),
      data.time_program_entity_id,
      ...data.alerts.map((a) => a.entity_id),
    ];
    return buildEntityWatchKey(this._widget.hass?.states, ids);
  }

  protected override _onPayload(payload: RoomOverviewPayload): void {
    if (!payload.found) {
      this._resetTransientState(true);
      return;
    }
    const nextUnitKey = payload.unit_key?.trim() || null;
    if (this._lastNonZeroUnitKey !== null && nextUnitKey !== this._lastNonZeroUnitKey) {
      this._resetTransientState(true);
    }
    const effectiveAvailable = isRoomEffectivelyAvailable(payload);
    if (!effectiveAvailable || resolveModeMenuOptions(payload).length === 0) {
      this._closeModeMenu(false);
    }
    if (this._lastAirflowLinked !== null && payload.airflow_linked !== this._lastAirflowLinked) {
      const echoedOwnSplitChoice =
        this._splitOverride !== null && payload.airflow_linked === !this._splitOverride;
      if (!echoedOwnSplitChoice) {
        this._splitOverride = null;
        this._previewSupply = null;
        this._previewExtract = null;
      }
    }
    if (!effectiveAvailable) {
      this._previewSupply = null;
      this._previewExtract = null;
      this._clearCommittedTarget();
      this._clearConfirmedState();
      this._clearRampGraceTimer();
    } else if (this._committedTarget !== null) {
      const targetPair = effectiveTargetPair(payload);
      const serverTargetMoved =
        targetPair.supply !== this._committedTarget.prevSupply ||
        targetPair.extract !== this._committedTarget.prevExtract;
      const freshWriteState = _isFreshWriteAt(
        payload.write_status_at,
        this._committedTarget.prevWriteAt,
      );
      if (
        serverTargetMoved ||
        payload.level_source === "pending" ||
        (freshWriteState &&
          (payload.write_status === "superseded" || isTerminalWriteIssue(payload.write_status)))
      ) {
        this._clearCommittedTarget();
      }
    }
    this._lastAirflowLinked = payload.airflow_linked;
    if (nextUnitKey && this._lastNonZeroUnitKey !== nextUnitKey) {
      this._lastNonZeroUnitKey = nextUnitKey;
      this._lastNonZero = loadRememberedAirflow(nextUnitKey, payload.max_airflow);
    }
    if (effectiveAvailable) {
      const { supply, extract } = effectiveTargetPair(payload);
      const highest = Math.max(supply ?? 0, extract ?? 0);
      if (highest > 0 && !payload.intensive_active) {
        this._lastNonZero = highest;
        saveRememberedAirflow(nextUnitKey, highest, payload.max_airflow);
      }
    }
    if (payload.write_status !== "confirmed" && this._showConfirmed) {
      this._clearConfirmedState();
    }
    if (payload.write_status === "confirmed" && this._awaitingConfirm) {
      if (_isFreshWriteAt(payload.write_status_at, this._awaitingConfirmSince)) {
        this._awaitingConfirm = false;
        this._awaitingConfirmSince = null;
        if (effectiveAvailable) {
          this._armConfirmedTimer();
        }
      }
    } else if (
      this._awaitingConfirm &&
      isTerminalWriteIssue(payload.write_status) &&
      _isFreshWriteAt(payload.write_status_at, this._awaitingConfirmSince)
    ) {
      this._awaitingConfirm = false;
      this._awaitingConfirmSince = null;
    }
    this._syncRampGraceTimer(payload);
  }

  private _armConfirmedTimer(): void {
    if (!this.isConnected) return;
    if (this._confirmedTimer !== null) {
      clearTimeout(this._confirmedTimer);
    }
    this._showConfirmed = true;
    this._confirmedTimer = unrefTimer(
      setTimeout(() => {
        this._confirmedTimer = null;
        this._showConfirmed = false;
      }, _CONFIRMED_FLASH_MS),
    );
  }

  private async _runAction(
    action: () => Promise<void>,
    successToast: string | null,
  ): Promise<boolean> {
    if (this._busy || !this._widget.hass) return false;
    const gen = ++this._actionGen;
    const preData = this._widget.data;
    const prevWriteAt = preData?.write_status_at ?? null;
    this._busy = true;
    this._clearCommittedTarget();
    this._clearConfirmedState();
    this._awaitingConfirm = true;
    this._awaitingConfirmSince = prevWriteAt;
    try {
      await action();
      if (gen !== this._actionGen || !this.isConnected) return false;
      if (!this._widget.isSubscribed) {
        await this._widget.refresh();
        if (gen !== this._actionGen || !this.isConnected) return false;
      }
      const postData = this._widget.data;
      const postWriteStatus =
        postData !== preData &&
        postData?.found &&
        _isFreshWriteAt(postData.write_status_at, prevWriteAt)
          ? postData.write_status
          : null;
      if (isTerminalWriteIssue(postWriteStatus)) {
        const common = resolveCardLabels(COMMON_UI_I18N, this._lang());
        const detail = postData?.write_status_detail?.trim() || common[postWriteStatus];
        showToast(detail, {
          host: this,
          kind: postWriteStatus === "failed" ? "error" : "warning",
        });
      } else if (successToast) {
        showToast(successToast, { host: this, kind: "info" });
      }
      return true;
    } catch (err: unknown) {
      if (gen !== this._actionGen || !this.isConnected) return false;
      this._awaitingConfirm = false;
      this._awaitingConfirmSince = null;
      showToast(extractHaErrorMessage(err, undefined, this._lang()), { host: this, kind: "error" });
      return false;
    } finally {
      if (gen === this._actionGen) {
        this._busy = false;
      }
    }
  }

  private async _sendAirflow(
    data: RoomOverviewPayload,
    supply: number,
    extract: number,
    opts?: { readonly suppressSuccessToast?: boolean },
  ): Promise<void> {
    const hass = this._widget.hass;
    if (!hass || this._busy || !isRoomEffectivelyAvailable(data)) {
      this._previewSupply = null;
      this._previewExtract = null;
      return;
    }
    const clampedSupply = clampAirflow(supply, data.max_airflow);
    const clampedExtract = clampAirflow(extract, data.max_airflow);
    const roomLabels = resolveCardLabels(ROOM_CARD_I18N, this._lang());
    if (isFrostSplitBlocked(data, clampedSupply, clampedExtract)) {
      this._previewSupply = null;
      this._previewExtract = null;
      showToast(roomLabels.frost_split_blocked, { host: this, kind: "warning" });
      return;
    }

    this._lastWriteIntent = { kind: "airflow", supply: clampedSupply, extract: clampedExtract };
    const toastMsg = opts?.suppressSuccessToast
      ? null
      : clampedSupply === 0 && clampedExtract === 0
        ? roomLabels.toast_airflow_off
        : clampedSupply === clampedExtract
          ? roomLabels.toast_airflow_sent_coupled.replaceAll("{value}", String(clampedSupply))
          : roomLabels.toast_airflow_sent
              .replaceAll("{supply}", String(clampedSupply))
              .replaceAll("{extract}", String(clampedExtract));

    const prevTarget = effectiveTargetPair(data);
    this._previewSupply = clampedSupply;
    this._previewExtract = clampedExtract;
    const expectedGen = this._actionGen + 1;
    let ok = false;
    try {
      ok = await this._runAction(async () => {
        const deviceId = _cleanEntityId(data.device_id);
        if (deviceId) {
          await callHaService(
            hass,
            "meltem_ventilation",
            "set_airflow",
            { supply_airflow: clampedSupply, extract_airflow: clampedExtract },
            { device_id: deviceId },
          );
          return;
        }
        const supplyEntity = _cleanEntityId(data.entities.supply_level);
        const extractEntity = _cleanEntityId(data.entities.extract_level);
        if (!supplyEntity && !extractEntity) {
          throw new Error(roomLabels.error_no_target_entity);
        }
        const splitFallback = clampedExtract !== clampedSupply;
        const linkEntity = _cleanEntityId(data.entities.link_airflow);
        if (splitFallback && data.airflow_linked && linkEntity) {
          await callHaService(hass, "switch", "turn_off", {
            entity_id: linkEntity,
          });
        }
        if (supplyEntity) {
          await callHaService(hass, "fan", "set_percentage", {
            entity_id: supplyEntity,
            percentage: airflowToFanPercentage(clampedSupply, data.max_airflow),
          });
        }
        if (extractEntity && (!supplyEntity || !data.airflow_linked || splitFallback)) {
          await callHaService(hass, "fan", "set_percentage", {
            entity_id: extractEntity,
            percentage: airflowToFanPercentage(clampedExtract, data.max_airflow),
          });
        }
      }, toastMsg);
    } finally {
      if (this._actionGen === expectedGen) {
        const postData = this._widget.data;
        const postTarget = postData?.found ? effectiveTargetPair(postData) : null;
        const freshPostWrite =
          postData !== null && _isFreshWriteAt(postData.write_status_at, data.write_status_at);
        const alreadyUpdated =
          postData !== data &&
          (postData?.level_source === "pending" ||
            (freshPostWrite &&
              (postData?.write_status === "superseded" ||
                isTerminalWriteIssue(postData?.write_status ?? null))) ||
            postTarget?.supply !== prevTarget.supply ||
            postTarget?.extract !== prevTarget.extract);
        if (
          ok &&
          this.isConnected &&
          this._widget.isSubscribed &&
          postData?.found &&
          isRoomEffectivelyAvailable(postData) &&
          !alreadyUpdated &&
          (clampedSupply !== prevTarget.supply || clampedExtract !== prevTarget.extract)
        ) {
          this._holdCommittedTarget({
            supply: clampedSupply,
            extract: clampedExtract,
            prevSupply: prevTarget.supply,
            prevExtract: prevTarget.extract,
            prevWriteAt: data.write_status_at,
          });
        }
        this._previewSupply = null;
        this._previewExtract = null;
      }
    }
  }

  private async _onTogglePower(data: RoomOverviewPayload): Promise<void> {
    if (!this._widget.hass || this._busy || !isRoomEffectivelyAvailable(data)) return;
    const effective = this._effectiveData(data);
    if (isRoomStopped(effective)) {
      const restore = clampAirflow(this._lastNonZero, data.max_airflow);
      await this._sendAirflow(data, restore, restore);
      return;
    }
    const target = effectiveTargetPair(effective);
    if (target.known || isAutomatedOperationMode(data.operation_mode) || data.intensive_active) {
      await this._sendAirflow(data, 0, 0);
    }
  }

  private async _onSetSplitMode(
    data: RoomOverviewPayload,
    nextSplit: boolean,
    splitNow: boolean,
  ): Promise<void> {
    const hass = this._widget.hass;
    if (!hass || this._busy || !isRoomEffectivelyAvailable(data) || nextSplit === splitNow) return;
    if (data.frost_protection_active === true && nextSplit) {
      const roomLabels = resolveCardLabels(ROOM_CARD_I18N, this._lang());
      showToast(roomLabels.frost_split_blocked, { host: this, kind: "warning" });
      return;
    }
    const prevOverride = this._splitOverride;
    this._splitOverride = nextSplit;
    this._previewSupply = null;
    this._previewExtract = null;
    const linkEntity = _cleanEntityId(data.entities.link_airflow);
    if (!linkEntity) return;
    const wantLinked = !nextSplit;
    if (!this._linkToggleInFlight && data.airflow_linked === wantLinked) return;
    const gen = ++this._linkToggleGen;
    this._linkToggleInFlight = true;
    try {
      await callHaService(hass, "switch", wantLinked ? "turn_on" : "turn_off", {
        entity_id: linkEntity,
      });
      if (gen !== this._linkToggleGen || !this.isConnected) return;
      if (!this._widget.isSubscribed) {
        await this._widget.refresh();
      }
    } catch (err: unknown) {
      if (gen !== this._linkToggleGen || !this.isConnected) return;
      this._splitOverride = prevOverride;
      showToast(extractHaErrorMessage(err, undefined, this._lang()), { host: this, kind: "error" });
    } finally {
      if (gen === this._linkToggleGen) {
        this._linkToggleInFlight = false;
      }
    }
  }

  private async _onSelectPreset(
    data: RoomOverviewPayload,
    preset: string,
    forceWrite = false,
  ): Promise<void> {
    const hass = this._widget.hass;
    const presetEntity = _cleanEntityId(data.entities.preset_mode);
    if (!hass || this._busy || !isRoomEffectivelyAvailable(data) || !presetEntity) return;
    if (!forceWrite) {
      const stopped = isRoomStopped(this._effectiveData(data));
      const automatedActive = isAutomatedOperationMode(data.operation_mode);
      if (data.preset_mode === preset && !stopped && !data.intensive_active && !automatedActive) {
        return;
      }
    }
    this._lastWriteIntent = { kind: "preset", option: preset };
    const roomLabels = resolveCardLabels(ROOM_CARD_I18N, this._lang());
    await this._runAction(async () => {
      await callHaService(hass, "select", "select_option", {
        entity_id: presetEntity,
        option: preset,
      });
    }, roomLabels.toast_preset_sent);
  }

  private async _onToggleIntensive(
    data: RoomOverviewPayload,
    desiredTurnOn?: boolean,
  ): Promise<void> {
    const hass = this._widget.hass;
    const intensiveEntity = _cleanEntityId(data.entities.intensive);
    if (!hass || this._busy || !isRoomEffectivelyAvailable(data) || !intensiveEntity) return;
    const turnOn = desiredTurnOn ?? !data.intensive_active;
    this._lastWriteIntent = { kind: "intensive", turnOn };
    const roomLabels = resolveCardLabels(ROOM_CARD_I18N, this._lang());
    await this._runAction(
      async () => {
        await callHaService(hass, "switch", turnOn ? "turn_on" : "turn_off", {
          entity_id: intensiveEntity,
        });
      },
      turnOn ? roomLabels.toast_intensive_on : roomLabels.toast_intensive_off,
    );
  }

  private async _onSelectMode(
    data: RoomOverviewPayload,
    targetOption: string,
    forceWrite = false,
  ): Promise<void> {
    const hass = this._widget.hass;
    const opEntity = _cleanEntityId(data.entities.operation_mode);
    if (!hass || this._busy || !isRoomEffectivelyAvailable(data) || !opEntity) return;
    if (!forceWrite) {
      if (targetOption === "inactive") {
        if (!isAutomatedOperationMode(data.operation_mode) && data.operation_mode !== null) {
          return;
        }
      } else if (data.operation_mode === targetOption) {
        return;
      }
    }
    this._lastWriteIntent = { kind: "mode", option: targetOption };
    const roomLabels = resolveCardLabels(ROOM_CARD_I18N, this._lang());
    const toastMsg =
      targetOption === "inactive"
        ? roomLabels.toast_mode_manual_sent
        : isSensorControlledMode(targetOption)
          ? roomLabels.toast_mode_sent
          : roomLabels.toast_program_sent;
    await this._runAction(async () => {
      await callHaService(hass, "select", "select_option", {
        entity_id: opEntity,
        option: targetOption,
      });
    }, toastMsg);
  }

  private async _onToggleTimeProgram(
    data: RoomOverviewPayload,
    desiredTurnOn?: boolean,
  ): Promise<void> {
    const hass = this._widget.hass;
    const timeProgramEntity =
      _cleanEntityId(data.time_program_entity_id) ?? _cleanEntityId(data.entities.time_program);
    if (!hass || this._busy || !isRoomEffectivelyAvailable(data) || !timeProgramEntity) return;
    const turnOn = desiredTurnOn ?? data.time_program_active !== true;
    this._lastWriteIntent = { kind: "time_program", turnOn };
    const roomLabels = resolveCardLabels(ROOM_CARD_I18N, this._lang());
    await this._runAction(
      async () => {
        await callHaService(hass, "switch", turnOn ? "turn_on" : "turn_off", {
          entity_id: timeProgramEntity,
        });
      },
      turnOn ? roomLabels.toast_schedule_on : roomLabels.toast_schedule_off,
    );
  }

  private async _onRetryWrite(data: RoomOverviewPayload): Promise<void> {
    if (!this._widget.hass || this._busy || !isRoomEffectivelyAvailable(data)) return;
    const intent = this._lastWriteIntent;
    if (intent) {
      if (intent.kind === "airflow") {
        await this._sendAirflow(data, intent.supply, intent.extract);
      } else if (intent.kind === "preset") {
        await this._onSelectPreset(data, intent.option, true);
      } else if (intent.kind === "intensive") {
        await this._onToggleIntensive(data, intent.turnOn);
      } else if (intent.kind === "time_program") {
        await this._onToggleTimeProgram(data, intent.turnOn);
      } else {
        await this._onSelectMode(data, intent.option, true);
      }
      return;
    }

    const target = effectiveTargetPair(data);
    if (target.supply !== null && target.extract !== null) {
      await this._sendAirflow(data, target.supply, target.extract);
    }
  }

  private _renderSplitReadout(view: RoomRenderView, variant: "hero" | "tile"): TemplateResult {
    const { headline, splitAriaLabel } = view;
    const wrapClass = variant === "tile" ? "mv-tile-flow is-split" : "mv-split-readout";
    const supplyClass = variant === "tile" ? "mv-tile-split-num" : "mv-supply-val";
    const extractClass = variant === "tile" ? "mv-tile-split-num" : "mv-extract-val";
    const sepClass = variant === "tile" ? "mv-tile-split-sep" : "mv-hero-sep";
    const unitClass = variant === "tile" ? "mv-tile-unit" : "mv-hero-unit";
    return html`
      <span class=${wrapClass}>
        ${splitAriaLabel ? html`<span class="mv-sr-only">${splitAriaLabel}</span>` : nothing}
        <bdi dir="ltr" class="mv-split-nums" aria-hidden="true">
          <span class=${supplyClass}>
            <span>${headline.supplyValue ?? "—"}</span>
            <span class="mv-supply-arrow">↑</span>
          </span>
          <span class=${sepClass}>/</span>
          <span class=${extractClass}>
            <span>${headline.extractValue ?? "—"}</span>
            <span class="mv-extract-arrow">↓</span>
          </span>
        </bdi>
        ${
          headline.secondary
            ? html`<span class=${unitClass} aria-hidden="true">${headline.secondary}</span>`
            : nothing
        }
      </span>
    `;
  }

  private _renderPowerButton(view: RoomRenderView, extraClass = ""): TemplateResult {
    const cls = `mv-icon-btn mv-power-btn ${extraClass} ${view.isRunning ? "is-on" : ""}`.trim();
    return html`
      <button
        type="button"
        class=${cls}
        aria-label=${view.powerAriaLabel}
        title=${view.powerTitle}
        aria-busy=${this._busy ? "true" : nothing}
        ?disabled=${view.controlsDisabled || !view.canTogglePower}
        @click=${() => void this._onTogglePower(view.data)}
      >
        <ha-icon icon="mdi:power" aria-hidden="true"></ha-icon>
      </button>
    `;
  }

  private _renderInlineWriteChip(
    view: RoomRenderView,
    variant: "hero" | "tile",
  ): TemplateResult | typeof nothing {
    const badge = view.inlineWriteBadge;
    if (!badge) return nothing;
    const baseCls =
      variant === "tile"
        ? "mv-chip is-compact mv-tile-mode-chip is-write"
        : "mv-chip is-compact mv-hero-write-chip";
    const labelCls = variant === "tile" ? "mv-tile-mode-label" : "mv-hero-write-label";
    const statusAnimCls =
      badge.status === "pending"
        ? ` mv-pending-pulse${this._animVis.paused ? " is-paused" : ""}`
        : badge.status === "confirmed"
          ? " mv-confirm-enter"
          : "";
    return html`
      <span class="${baseCls}${chipToneClass(badge.tone)}${statusAnimCls}">
        <ha-icon icon=${badge.icon} aria-hidden="true"></ha-icon>
        <span class=${labelCls}>${badge.label}</span>
      </span>
    `;
  }

  private _renderMeasuredNote(view: RoomRenderView): TemplateResult | typeof nothing {
    if (!view.hasDivergence || !view.measuredSummaryValue) return nothing;
    const { room, common } = view;
    const valueText = `${view.measuredSummaryValue}\u00a0${common.m3h_unit}`;
    const summaryText = room.measured_actual_summary.replaceAll("{value}", valueText);
    const hasSlash = view.measuredSummaryValue.includes("/");
    const summaryParts = hasSlash ? room.measured_actual_summary.split("{value}") : null;
    return html`
      <div class="mv-measured-note">
        <ha-icon icon="mdi:information-outline" aria-hidden="true"></ha-icon>
        <span>
          ${
            summaryParts && summaryParts.length === 2
              ? html`${summaryParts[0]}<bdi dir="ltr">${valueText}</bdi>${summaryParts[1]}`
              : summaryText
          }
        </span>
        <mv-tooltip
          .text=${room.measured_divergence_hint}
          .label=${room.measured_differs_note}
        ></mv-tooltip>
      </div>
    `;
  }

  private _renderCoupledSlider(view: RoomRenderView, opts: { className: string }): TemplateResult {
    const { data, room, common } = view;
    const sliderDisabled = view.controlsDisabled || !view.canControlAirflow;
    const measuredText =
      view.hasDivergence && view.measuredSummaryValue
        ? `${room.measured_actual.replaceAll("{value}", view.measuredSummaryValue)} ${common.m3h_unit}`
        : "";
    return html`
      <mv-airflow-slider
        class=${opts.className}
        .value=${live(view.effectiveAvailable ? (this._previewSupply ?? coupledSliderValue(view.target)) : 0)}
        .measured=${view.effectiveAvailable ? averageMeasuredAirflow(data) : null}
        .measuredText=${measuredText}
        .max=${data.max_airflow}
        .tone=${view.sliderTone}
        .disabled=${sliderDisabled}
        .pending=${view.isPending}
        .paused=${this._animVis.paused}
        .autoModulated=${view.isAutoModulated}
        .overrideHint=${view.isAutomatedMode ? room.manual_override_preview : ""}
        .showTicks=${false}
        .label=${_sliderLabel(data.name, common.airflow)}
        .unitLabel=${common.m3h_unit}
        @airflow-preview=${(ev: CustomEvent<{ value: number }>) => {
          const next = _finiteNumber(ev.detail?.value);
          if (sliderDisabled || next === null) return;
          this._previewSupply = next;
          this._previewExtract = next;
        }}
        @airflow-cancel=${() => {
          this._previewSupply = null;
          this._previewExtract = null;
        }}
        @airflow-commit=${(ev: CustomEvent<{ value: number }>) => {
          const next = _finiteNumber(ev.detail?.value);
          if (sliderDisabled || next === null) {
            ev.preventDefault();
            this._previewSupply = null;
            this._previewExtract = null;
            return;
          }
          void this._sendAirflow(data, next, next, { suppressSuccessToast: true });
        }}
      ></mv-airflow-slider>
    `;
  }

  private _renderEntityMetric(opts: {
    baseClass: string;
    icon: string;
    label?: string;
    srLabel?: boolean;
    value?: string;
    subValue?: string;
    srStatus?: string;
    entityId?: string;
    tone?: ChipToneOption;
    extraClass?: string;
    title?: string;
    ariaLabel?: string;
  }): TemplateResult {
    const entityId = _cleanEntityId(opts.entityId);
    const title = opts.title?.trim() || "";
    const ariaLabel = opts.ariaLabel?.trim() || "";
    const extraCls = opts.extraClass?.trim() ? ` ${opts.extraClass.trim()}` : "";
    const cls = `${opts.baseClass}${chipToneClass(opts.tone)}${extraCls}`;
    const content = html`
      <ha-icon icon=${opts.icon} aria-hidden="true"></ha-icon>
      ${
        opts.label
          ? opts.srLabel
            ? entityId
              ? nothing
              : html`<span class="mv-sr-only">${opts.label}: </span>`
            : html`<span class="mv-kpi-chip-label">${opts.label}</span>`
          : nothing
      }
      ${opts.value ? html`<span class="mv-kpi-chip-val">${opts.value}</span>` : nothing}
      ${opts.subValue ? html`<span class="mv-kpi-chip-sub">· ${opts.subValue}</span>` : nothing}
      ${!entityId && opts.srStatus ? html`<span class="mv-sr-only"> (${opts.srStatus})</span>` : nothing}
    `;
    if (entityId) {
      return html`
        <button
          type="button"
          class=${cls}
          aria-label=${ariaLabel || nothing}
          title=${title || nothing}
          @click=${() => dispatchMoreInfo(this, entityId)}
        >
          ${content}
        </button>
      `;
    }
    return html`<span class=${cls} title=${title || nothing}>${content}</span>`;
  }

  private _renderHeaderModeControl(view: RoomRenderView): TemplateResult {
    const {
      data,
      effectiveAvailable,
      room,
      common,
      modeBadge,
      modeMenuOptions,
      isAutomatedMode,
      isStopped,
      isIntensiveActive,
      controlsDisabled,
    } = view;
    if (modeMenuOptions.length === 0 || !effectiveAvailable) {
      return renderEntityChip(this, {
        icon: modeBadge.icon,
        label: modeBadge.label,
        tone: modeBadge.tone,
        muted: isRoomInitializing(data),
        extraClass: modeMenuOptions.length > 0 ? "mv-mode-trigger" : undefined,
      });
    }

    const opEntity = _cleanEntityId(data.entities.operation_mode);
    const triggerDisabled = controlsDisabled || !opEntity;
    const isManualActive =
      effectiveAvailable && !isAutomatedMode && !isStopped && !isIntensiveActive;
    const sensorOpts = modeMenuOptions.filter((opt) => isSensorControlledMode(opt));
    const programOpts = modeMenuOptions.filter((opt) => !isSensorControlledMode(opt));
    const toMenuOption = (opt: string): MenuItemOption => ({
      label: operationModeOptionLabel(opt, common),
      icon: operationModeOptionIcon(opt),
      active: effectiveAvailable && data.operation_mode === opt,
      disabled: triggerDisabled,
      onSelect: () => {
        this._closeModeMenu(true);
        void this._onSelectMode(data, opt);
      },
    });
    const items: Array<MenuItemOption | "divider"> = [
      {
        label: room.mode_manual,
        icon: "mdi:fan",
        active: isManualActive,
        disabled: triggerDisabled,
        onSelect: () => {
          this._closeModeMenu(true);
          void this._onSelectMode(data, "inactive");
        },
      },
      ...sensorOpts.map(toMenuOption),
      ...(sensorOpts.length > 0 && programOpts.length > 0 ? (["divider"] as const) : []),
      ...programOpts.map(toMenuOption),
    ];

    const triggerEl = this.shadowRoot?.querySelector<HTMLElement>(".mv-mode-trigger") ?? null;

    return html`
      <div class="mv-menu-anchor mv-mode-menu-anchor">
        <button
          type="button"
          class="mv-chip mv-mode-trigger${chipToneClass(modeBadge.tone)}${this._modeMenuOpen ? " is-open" : ""}"
          aria-haspopup="menu"
          aria-expanded=${this._modeMenuOpen ? "true" : "false"}
          title=${room.mode_select_aria}
          ?disabled=${triggerDisabled}
          @click=${this._onToggleModeMenu}
          @keydown=${this._onModeTriggerKeydown}
        >
          <ha-icon icon=${modeBadge.icon} aria-hidden="true"></ha-icon>
          <span class="mv-chip-truncate">${modeBadge.label}</span>
          <span class="mv-sr-only"> (${room.mode_select_aria})</span>
          <ha-icon
            class="mv-mode-chevron ${this._modeMenuOpen ? "is-open" : ""}"
            icon="mdi:chevron-down"
            aria-hidden="true"
          ></ha-icon>
        </button>
        ${renderMenuPanel({
          open: this._modeMenuOpen,
          items,
          ariaLabel: room.mode_select_aria,
          align: "end",
          extraClass: "mv-mode-menu",
          onClose: () => this._closeModeMenu(false),
          restoreFocusTo: triggerEl,
        })}
      </div>
    `;
  }

  private _renderScheduleChip(view: RoomRenderView): TemplateResult | typeof nothing {
    const {
      data,
      room,
      timeProgramEntity,
      isTimeProgramActive,
      isTimeProgramPending,
      controlsDisabled,
    } = view;
    if (!timeProgramEntity) return nothing;
    const label = isTimeProgramActive ? room.schedule_chip_on : room.schedule_chip_off;
    const ariaLabel = room.schedule_toggle_aria;
    const title = `${label} — ${room.schedule_toggle_aria}`;
    const pendingCls = isTimeProgramPending
      ? ` mv-pending-pulse${this._animVis.paused ? " is-paused" : ""}`
      : "";
    const stateCls = isTimeProgramActive ? "is-active" : "is-muted";
    return html`
      <button
        type="button"
        class="mv-chip mv-schedule-chip ${stateCls}${pendingCls}"
        aria-pressed=${isTimeProgramActive ? "true" : "false"}
        aria-label=${ariaLabel}
        title=${title}
        ?disabled=${controlsDisabled}
        @click=${() => void this._onToggleTimeProgram(data)}
      >
        <ha-icon
          icon=${isTimeProgramPending ? "mdi:progress-clock" : "mdi:calendar-clock"}
          aria-hidden="true"
        ></ha-icon>
        <span class="mv-schedule-dot" aria-hidden="true"></span>
        <span class="mv-schedule-label" aria-hidden="true">${label}</span>
      </button>
    `;
  }

  private _renderHeader(view: RoomRenderView): TemplateResult {
    const {
      data,
      common,
      badgeTone,
      fanVisual,
      showProfileBadge,
      navPath,
      canNavigateTitle,
      moreInfoEntity,
    } = view;

    let titleControl: TemplateResult;
    if (canNavigateTitle && navPath) {
      titleControl = html`
        <a
          class="mv-room-title-link"
          href=${resolveRoomHref(navPath, this)}
          title=${common.open_room.replaceAll("{unit}", data.name)}
          @click=${(ev: MouseEvent) => handleSpaLinkClick(ev, navPath)}
        >
          <span class="mv-room-name">${data.name}</span>
          <ha-icon
            class="mv-room-title-chevron"
            icon="mdi:chevron-right"
            aria-hidden="true"
          ></ha-icon>
        </a>
      `;
    } else if (moreInfoEntity) {
      titleControl = html`
        <button
          type="button"
          class="mv-room-title-btn"
          title=${common.open_details}
          @click=${() => dispatchMoreInfo(this, moreInfoEntity)}
        >
          <span class="mv-room-name">${data.name}</span>
        </button>
      `;
    } else {
      titleControl = html`<span class="mv-room-name">${data.name}</span>`;
    }

    return html`
      <div class="mv-card-header">
        <div class="mv-room-header-main">
          <span
            class="mv-icon-badge mv-room-icon-badge${iconBadgeToneClass(badgeTone)}"
            aria-hidden="true"
          >
            <ha-icon class="mv-fan-rotor" icon=${fanVisual.icon} aria-hidden="true"></ha-icon>
          </span>
          <div class="mv-room-title-block">
            <h2 class="mv-card-title mv-room-heading">${titleControl}</h2>
            ${
              showProfileBadge
                ? html`<span class="mv-room-profile">${data.profile_label}</span>`
                : nothing
            }
          </div>
        </div>
        <div class="mv-room-header-end">
          ${this._renderHeaderModeControl(view)}
          ${this._renderScheduleChip(view)}
          ${this._renderPowerButton(view)}
        </div>
      </div>
    `;
  }

  private _renderHero(view: RoomRenderView): TemplateResult {
    const {
      data,
      common,
      headline,
      inlineWriteBadge,
      isPreviewing,
      showBalanceApply,
      compact,
      showHeader,
      splitMode,
      effectiveAvailable,
      isStopped,
    } = view;
    const showBalanceDelta =
      !inlineWriteBadge &&
      !showBalanceApply &&
      headline.mode === "split" &&
      Boolean(headline.balanceDelta);
    const balanceEntity = _cleanEntityId(data.entities.airflow_balance);
    const balanceFullLabel = headline.balanceDelta
      ? headline.balanceDelta === common.balanced
        ? common.balanced
        : common.balance_delta.replaceAll("{delta}", headline.balanceDelta)
      : "";
    const writeChip = this._renderInlineWriteChip(view, "hero");
    const hasLeftChip =
      Boolean(inlineWriteBadge) || (showBalanceDelta && Boolean(headline.balanceDelta));
    const quietHeroLabel =
      !splitMode &&
      effectiveAvailable &&
      !isStopped &&
      (headline.mode === "balanced" || headline.mode === "pending_balanced")
        ? `${common.airflow} · ${common.balanced}`
        : common.airflow;

    return html`
      <div class="mv-hero-row">
        <div class="mv-hero-status-slot ${headline.mode === "split" ? "is-split" : ""}">
          ${writeChip}
          ${
            showBalanceDelta && headline.balanceDelta
              ? renderEntityChip(this, {
                  icon: "mdi:scale-balance",
                  label:
                    compact && !balanceEntity
                      ? html`
                          <span aria-hidden="true">${headline.balanceDelta}</span>
                          <span class="mv-sr-only">${balanceFullLabel}</span>
                        `
                      : compact
                        ? headline.balanceDelta
                        : balanceFullLabel,
                  compact: true,
                  extraClass: isPreviewing ? "mv-balance-chip is-dragging" : "mv-balance-chip",
                  entityId: balanceEntity,
                  ariaLabel: balanceEntity ? balanceFullLabel : undefined,
                })
              : !hasLeftChip
                ? html`<span class="mv-hero-label">${quietHeroLabel}</span>`
                : nothing
          }
        </div>

        <div class="mv-hero-readout ${headline.mode === "split" ? "is-split" : ""}">
          ${
            headline.mode === "split"
              ? this._renderSplitReadout(view, "hero")
              : html`
                  <span class="mv-hero-primary">
                    <span
                      class="mv-hero-value ${
                        headline.mode === "unavailable" || headline.mode === "unknown"
                          ? "is-muted"
                          : ""
                      } ${
                        headline.mode === "pending_balanced"
                          ? `mv-pending-pulse${this._animVis.paused ? " is-paused" : ""}`
                          : ""
                      }"
                    >
                      ${
                        headline.mode === "unknown"
                          ? html`
                              <span aria-hidden="true">${headline.primary}</span>
                              <span class="mv-sr-only">${common.unknown}</span>
                            `
                          : headline.mode === "unavailable"
                            ? html`
                                <span aria-hidden="true">${headline.primary}</span>
                                <span class="mv-sr-only">
                                  ${
                                    data.gateway_connected === false
                                      ? common.gateway_offline
                                      : isRoomInitializing(data)
                                        ? common.initializing
                                        : common.unavailable
                                  }
                                </span>
                              `
                            : headline.mode === "pending_balanced"
                              ? html`<bdi dir="ltr">${headline.primary}</bdi>`
                              : headline.primary
                      }
                    </span>
                    ${
                      headline.secondary
                        ? html`<span
                            class="mv-hero-unit"
                            aria-hidden=${
                              headline.mode === "unavailable" || headline.mode === "unknown"
                                ? "true"
                                : nothing
                            }
                          >${headline.secondary}</span>`
                        : nothing
                    }
                  </span>
                `
          }
        </div>

        ${
          !showHeader
            ? html`<div class="mv-hero-end">${this._renderPowerButton(view)}</div>`
            : nothing
        }
      </div>
    `;
  }

  private _renderStatusStrip(view: RoomRenderView): TemplateResult | typeof nothing {
    const {
      data,
      room,
      common,
      target,
      writeBadge,
      isFrostLocked,
      showBalanceApply,
      canRetryWrite,
      controlsDisabled,
    } = view;
    const persistentWriteBadge =
      writeBadge && !isTransientWriteStatus(writeBadge.status) ? writeBadge : null;
    const isTerminalIssue =
      persistentWriteBadge !== null && isTerminalWriteIssue(persistentWriteBadge.status);
    const coupledTarget = coupledSliderValue(target);
    const showFrostNotice = isFrostLocked;

    if (!persistentWriteBadge && !showBalanceApply && !showFrostNotice) return nothing;

    return html`
      <div class="mv-status-strip">
        ${
          persistentWriteBadge
            ? isTerminalIssue
              ? renderAlertRow({
                  severity: persistentWriteBadge.status === "failed" ? "error" : "warning",
                  icon: persistentWriteBadge.icon,
                  title: persistentWriteBadge.label,
                  detail: persistentWriteBadge.detail,
                  extraClass: "mv-write-issue-row",
                  action: canRetryWrite
                    ? html`
                        <button
                          type="button"
                          class="mv-retry-btn mv-write-retry-btn"
                          ?disabled=${controlsDisabled}
                          @click=${() => void this._onRetryWrite(data)}
                        >
                          <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
                          <span>${room.retry_write}</span>
                        </button>
                      `
                    : nothing,
                })
              : renderAlertRow({
                  severity: "info",
                  icon: persistentWriteBadge.icon,
                  title: persistentWriteBadge.label,
                  detail: persistentWriteBadge.detail,
                  extraClass: "mv-write-issue-row",
                })
            : nothing
        }
        ${
          showFrostNotice
            ? renderEntityChip(this, {
                icon: "mdi:snowflake-alert",
                label: room.frost_split_blocked,
                tone: "info",
                extraClass: "mv-frost-lock-chip",
              })
            : nothing
        }
        ${
          showBalanceApply
            ? renderEntityChip(this, {
                icon: "mdi:scale-balance",
                label: html`
                  <span>${room.balance_apply.replaceAll("{value}", String(coupledTarget))}</span>
                  <span class="mv-sr-only">
                    ${common.m3h_unit} —
                    ${room.balance_apply_aria.replaceAll("{value}", String(coupledTarget))}
                  </span>
                `,
                tone: "info",
                compact: true,
                extraClass: "mv-balance-apply-btn",
                onClick: () => void this._sendAirflow(data, coupledTarget, coupledTarget),
              })
            : nothing
        }
      </div>
    `;
  }

  private _renderSplitSliderRow(
    view: RoomRenderView,
    opts: {
      side: "supply" | "extract";
      tone: AirflowSliderTone;
      icon: string;
      label: string;
      preview: number | null;
      target: number | null;
      measured: number | null;
      measuredDivergence: number | null;
      sliderDisabled: boolean;
      overrideHint: string;
      onPreview: (value: number) => void;
      onCancel: () => void;
      onCommit: (value: number, ev: CustomEvent<{ value: number }>) => void;
    },
  ): TemplateResult {
    const { data, room, common } = view;
    const disabled = opts.sliderDisabled;
    const measuredText =
      opts.measuredDivergence !== null
        ? `${room.measured_actual.replaceAll("{value}", String(opts.measuredDivergence))} ${common.m3h_unit}`
        : "";
    return html`
      <div class="mv-split-slider-row">
        <span class="mv-split-slider-label is-${opts.side}">
          <ha-icon icon=${opts.icon} aria-hidden="true"></ha-icon>
          <span>${opts.label}</span>
        </span>
        <mv-airflow-slider
          class="mv-split-slider"
          .value=${live(view.effectiveAvailable ? (opts.preview ?? opts.target ?? 0) : 0)}
          .measured=${view.effectiveAvailable ? opts.measured : null}
          .measuredText=${measuredText}
          .max=${data.max_airflow}
          .tone=${opts.tone}
          .disabled=${disabled}
          .pending=${view.isPending}
          .paused=${this._animVis.paused}
          .autoModulated=${view.isAutoModulated}
          .overrideHint=${opts.overrideHint}
          .showTicks=${false}
          .label=${_sliderLabel(data.name, opts.label)}
          .unitLabel=${common.m3h_unit}
          @airflow-preview=${(ev: CustomEvent<{ value: number }>) => {
            const next = _finiteNumber(ev.detail?.value);
            if (disabled || next === null) return;
            opts.onPreview(next);
          }}
          @airflow-cancel=${opts.onCancel}
          @airflow-commit=${(ev: CustomEvent<{ value: number }>) => {
            const next = _finiteNumber(ev.detail?.value);
            if (disabled || next === null) {
              ev.preventDefault();
              opts.onCancel();
              return;
            }
            opts.onCommit(next, ev);
          }}
        ></mv-airflow-slider>
      </div>
    `;
  }

  private _renderSliders(view: RoomRenderView): TemplateResult {
    const {
      data,
      room,
      common,
      target,
      splitMode,
      isFrostLocked,
      canToggleLink,
      controlsDisabled,
      canControlAirflow,
      isAutomatedMode,
      supplyDivergence,
      extractDivergence,
      sliderTone,
    } = view;
    const baseDisabled = controlsDisabled || !canControlAirflow;
    const overrideHint = isAutomatedMode ? room.manual_override_preview : "";
    const coupledFallback = target.known ? coupledSliderValue(target) : null;
    const supplyTarget = splitMode ? target.supply : (target.supply ?? coupledFallback);
    const extractTarget = splitMode ? target.extract : (target.extract ?? coupledFallback);
    const supplyDisabled = baseDisabled || (splitMode && target.extract === null);
    const extractDisabled = baseDisabled || (splitMode && target.supply === null);
    const supplyTone: AirflowSliderTone = sliderTone === "intensive" ? "intensive" : "supply";
    const extractTone: AirflowSliderTone = sliderTone === "intensive" ? "intensive" : "extract";
    const linked = !splitMode;
    const linkFrostLocked = isFrostLocked && linked;
    const linkDisabled = controlsDisabled || !canToggleLink;
    const linkTitle = linkFrostLocked
      ? room.frost_split_blocked
      : `${linked ? room.coupled_label : room.uncoupled_label} — ${room.link_toggle_aria}`;

    return html`
      <div class="mv-slider-section">
        <div class="mv-slider-group ${splitMode ? "is-split" : "is-linked"}">
          ${renderCouplingBracket({
            linked,
            disabled: linkDisabled,
            locked: linkFrostLocked,
            ariaLabel: room.link_toggle_aria,
            title: linkTitle,
            onClick: () => void this._onSetSplitMode(data, !splitMode, splitMode),
          })}
          <div class="mv-slider-rows">
            ${this._renderSplitSliderRow(view, {
              side: "supply",
              tone: supplyTone,
              icon: "mdi:arrow-right-circle-outline",
              label: common.supply,
              preview: this._previewSupply,
              target: supplyTarget,
              measured: data.supply_measured,
              measuredDivergence: supplyDivergence,
              sliderDisabled: supplyDisabled,
              overrideHint,
              onPreview: (value) => {
                this._previewSupply = value;
                if (!splitMode) this._previewExtract = value;
              },
              onCancel: () => {
                this._previewSupply = null;
                if (!splitMode) this._previewExtract = null;
              },
              onCommit: (value, ev) => {
                if (!splitMode) {
                  void this._sendAirflow(data, value, value, { suppressSuccessToast: true });
                  return;
                }
                if (target.extract === null) return;
                if (
                  isFrostSplitBlocked(data, clampAirflow(value, data.max_airflow), target.extract)
                ) {
                  ev.preventDefault();
                  this._previewSupply = null;
                  showToast(room.frost_split_blocked, { host: this, kind: "warning" });
                  return;
                }
                void this._sendAirflow(data, value, target.extract, { suppressSuccessToast: true });
              },
            })}
            ${this._renderSplitSliderRow(view, {
              side: "extract",
              tone: extractTone,
              icon: "mdi:arrow-left-circle-outline",
              label: common.extract,
              preview: this._previewExtract,
              target: extractTarget,
              measured: data.extract_measured,
              measuredDivergence: extractDivergence,
              sliderDisabled: extractDisabled,
              overrideHint,
              onPreview: (value) => {
                this._previewExtract = value;
                if (!splitMode) this._previewSupply = value;
              },
              onCancel: () => {
                this._previewExtract = null;
                if (!splitMode) this._previewSupply = null;
              },
              onCommit: (value, ev) => {
                if (!splitMode) {
                  void this._sendAirflow(data, value, value, { suppressSuccessToast: true });
                  return;
                }
                if (target.supply === null) return;
                if (
                  isFrostSplitBlocked(data, target.supply, clampAirflow(value, data.max_airflow))
                ) {
                  ev.preventDefault();
                  this._previewExtract = null;
                  showToast(room.frost_split_blocked, { host: this, kind: "warning" });
                  return;
                }
                void this._sendAirflow(data, target.supply, value, { suppressSuccessToast: true });
              },
            })}
          </div>
        </div>
        ${this._renderMeasuredNote(view)}
      </div>
    `;
  }

  private _renderToolbar(view: RoomRenderView): TemplateResult | typeof nothing {
    const { data, room, common, isStopped, isAutomatedMode, isIntensiveActive, controlsDisabled } =
      view;
    const totalControls = data.preset_options.length + (data.supports_intensive ? 1 : 0);
    if (totalControls === 0) return nothing;
    const presetEntity = _cleanEntityId(data.entities.preset_mode);
    const intensiveEntity = _cleanEntityId(data.entities.intensive);
    const intensiveActive = isIntensiveActive;
    const presetMetas = data.preset_options.map((opt) => presetAirflowMeta(opt, data, common));
    const intensiveMeta = data.supports_intensive ? intensivePresetMeta(data, room, common) : null;
    const hasTwoLine = presetMetas.some((meta) => meta !== null) || intensiveMeta !== null;
    const twoLineCls = hasTwoLine ? " is-two-line" : "";
    const controlsClass = [
      "mv-controls-row",
      totalControls >= 4 ? "has-grid-wrap" : "",
      totalControls === 1 ? "is-single-control" : "",
    ]
      .filter(Boolean)
      .join(" ");

    return html`
      <div class="mv-room-toolbar" aria-busy=${this._busy ? "true" : nothing}>
        <div
          class=${controlsClass}
          style=${`--mv-preset-cols:${totalControls}`}
          role="group"
          aria-label=${common.quick_mode}
        >
          ${data.preset_options.map((opt, idx) => {
            const overrideActive = isIntensiveActive || data.external_override_active === true;
            const active =
              view.effectiveAvailable &&
              data.preset_mode === opt &&
              !isStopped &&
              !isAutomatedMode &&
              !overrideActive;
            const queuedAfterOverride =
              view.effectiveAvailable && data.preset_mode === opt && overrideActive;
            const subLabel = presetMetas[idx];
            return html`
              <button
                type="button"
                class="mv-btn-secondary mv-preset-btn${twoLineCls} ${active ? "is-active" : ""}"
                aria-pressed=${active ? "true" : "false"}
                title=${queuedAfterOverride ? room.preset_after_override : nothing}
                ?disabled=${controlsDisabled || !presetEntity}
                @click=${() => void this._onSelectPreset(data, opt)}
              >
                <span class="mv-preset-main">
                  <ha-icon icon=${presetOptionIcon(opt)} aria-hidden="true"></ha-icon>
                  <span class="mv-preset-label">${presetOptionLabel(opt, common)}</span>
                </span>${subLabel ? html` <span class="mv-preset-sub">${subLabel}</span>` : nothing}
              </button>
            `;
          })}
          ${
            data.supports_intensive
              ? html`
                  <button
                    type="button"
                    class="mv-btn-secondary mv-preset-btn mv-intensive-btn${twoLineCls} ${
                      intensiveActive ? "is-active" : ""
                    }"
                    aria-pressed=${intensiveActive ? "true" : "false"}
                    title=${
                      data.external_override_active === true && !intensiveActive
                        ? room.external_override_tooltip
                        : room.intensive_tooltip
                    }
                    ?disabled=${
                      controlsDisabled ||
                      !intensiveEntity ||
                      (data.external_override_active === true && !intensiveActive)
                    }
                    @click=${() => void this._onToggleIntensive(data)}
                  >
                    <span class="mv-preset-main">
                      <ha-icon icon="mdi:fan-plus" aria-hidden="true"></ha-icon>
                      <span class="mv-preset-label">${common.intensive}</span>
                    </span>${intensiveMeta ? html` <span class="mv-preset-sub">${intensiveMeta}</span>` : nothing}
                  </button>
                `
              : nothing
          }
        </div>
      </div>
    `;
  }

  private _renderAlerts(alerts: readonly AlertItemPayload[], unitName: string): TemplateResult {
    const visibleAlerts = alerts.filter((alert) => alert.title.trim() || alert.detail.trim());
    return html`
      <div
        class="mv-alert-stack ${visibleAlerts.length === 0 ? "is-empty" : ""}"
        role="status"
        aria-live="polite"
      >
        ${visibleAlerts.map((alert) => {
          const entityId = _cleanEntityId(alert.entity_id);
          return renderAlertRow({
            severity: alert.severity,
            icon: alert.code === "unit_initializing" ? "mdi:progress-clock" : undefined,
            title: stripUnitAlertPrefix(alert.title, unitName),
            detail: alert.detail,
            onClick: entityId ? () => dispatchMoreInfo(this, entityId) : undefined,
          });
        })}
      </div>
    `;
  }

  private _renderMetricItem(
    icon: string,
    label: string,
    value: string,
    entityId: string | undefined,
    tone: ChipToneOption = "neutral",
    title?: string,
    extraClass?: string,
    subValue?: string,
  ): TemplateResult {
    return this._renderEntityMetric({
      baseClass: "mv-metric-item mv-kpi-chip",
      icon,
      label,
      value,
      subValue,
      entityId,
      tone,
      extraClass,
      title,
    });
  }

  private _renderKpiChip(
    icon: string,
    label: string,
    value: string,
    entityId: string | undefined,
    tone: ChipToneOption = "neutral",
    title?: string,
    extraClass?: string,
  ): TemplateResult {
    return this._renderEntityMetric({
      baseClass: "mv-chip mv-kpi-chip",
      icon,
      label,
      value,
      entityId,
      tone,
      extraClass,
      title,
    });
  }

  private _renderKpisAndFooter(view: RoomRenderView): TemplateResult | typeof nothing {
    const { data, room, common, kpiMode, lang, compact } = view;
    const showCoreClimate = kpiMode === "all" || kpiMode === "overview";
    const showHrvKpis = kpiMode === "all";
    const showAqKpis = kpiMode === "all" || kpiMode === "overview" || kpiMode === "air_quality";
    const metrics: TemplateResult[] = [];
    const callouts: TemplateResult[] = [];

    const roomTemp = _finiteNumber(data.extract_air_temperature);
    if (showCoreClimate && roomTemp !== null) {
      const roomTempEntity = _cleanEntityId(data.entities.extract_air_temperature);
      metrics.push(
        this._renderMetricItem(
          "mdi:home-thermometer-outline",
          common.room,
          formatTemperature(
            roomTemp,
            1,
            lang,
            resolveTemperatureUnit(this._widget.hass, roomTempEntity),
          ),
          roomTempEntity,
        ),
      );
    }

    const supplyTemp = _finiteNumber(data.supply_air_temperature);
    if (showHrvKpis && supplyTemp !== null) {
      const supplyTempEntity = _cleanEntityId(data.entities.supply_air_temperature);
      metrics.push(
        this._renderMetricItem(
          "mdi:thermometer-lines",
          common.supply,
          formatTemperature(
            supplyTemp,
            1,
            lang,
            resolveTemperatureUnit(this._widget.hass, supplyTempEntity),
          ),
          supplyTempEntity,
        ),
      );
    }

    const outdoorTemp = _finiteNumber(data.outdoor_air_temperature);
    if (!compact && showHrvKpis && outdoorTemp !== null) {
      const outdoorTempEntity = _cleanEntityId(data.entities.outdoor_air_temperature);
      metrics.push(
        this._renderMetricItem(
          "mdi:thermometer",
          room.kpi_outdoor_temp,
          formatTemperature(
            outdoorTemp,
            1,
            lang,
            resolveTemperatureUnit(this._widget.hass, outdoorTempEntity),
          ),
          outdoorTempEntity,
        ),
      );
    }

    const dewPointEntity = _cleanEntityId(data.entities.dew_point_extract_air);
    const dewPointUnit = resolveTemperatureUnit(this._widget.hass, dewPointEntity);
    const humidity = _finiteNumber(data.humidity_extract_air);
    if (showCoreClimate && data.supports_humidity && humidity !== null) {
      const humidityTitle = formatHumidityKpiTooltip(
        data.dew_point_extract_air,
        room,
        lang,
        dewPointUnit,
      );
      const dewPointSub = !compact
        ? formatDewPointShort(data.dew_point_extract_air, room, lang, dewPointUnit)
        : null;
      const humidityTone = view.effectiveAvailable
        ? humidityMoldTone(data.mold_risk, data.mold_risk_extract_air_moving)
        : "neutral";
      metrics.push(
        this._renderMetricItem(
          "mdi:water-percent",
          common.humidity,
          formatPercent(humidity, 0, lang),
          data.entities.humidity_extract_air,
          humidityTone,
          humidityTitle ?? undefined,
          undefined,
          dewPointSub ?? undefined,
        ),
      );
    }

    const co2Val = _finiteRoundedNonNegative(data.co2_extract_air);
    if (showAqKpis && data.supports_co2 && co2Val !== null) {
      metrics.push(
        this._renderMetricItem(
          "mdi:molecule-co2",
          common.co2,
          `${co2Val}\u00a0ppm`,
          data.entities.co2_extract_air,
          co2ChipTone(co2Val),
        ),
      );
    }

    const supplyVoc = _finiteRoundedNonNegative(data.voc_supply_air);
    const vocVal = supplyVoc ?? _finiteRoundedNonNegative(data.voc_extract_air);
    const vocEnt =
      supplyVoc !== null ? data.entities.voc_supply_air : data.entities.voc_extract_air;
    if (showAqKpis && data.supports_voc && vocVal !== null) {
      metrics.push(
        this._renderMetricItem("mdi:air-purifier", common.voc, `${vocVal}\u00a0ppm`, vocEnt),
      );
    }

    const hrvEff = _finiteNumber(data.heat_recovery_efficiency);
    if (showHrvKpis && hrvEff !== null) {
      metrics.push(
        this._renderMetricItem(
          "mdi:swap-horizontal-circle-outline",
          common.hrv,
          formatPercent(hrvEff, 0, lang),
          data.entities.heat_recovery_efficiency,
          Math.round(hrvEff) >= 75 ? "ok" : "neutral",
        ),
      );
    } else if (showHrvKpis && !compact && data.heat_recovery_status !== null) {
      const hrvTip = hrvStatusTooltip(data.heat_recovery_status, room, common);
      if (hrvTip) {
        callouts.push(
          renderEntityChip(this, {
            icon: "mdi:swap-horizontal-circle-outline",
            label: html`
              <span class="mv-kpi-chip-label">${common.hrv}</span>
              <span class="mv-kpi-chip-val">—</span>
            `,
            entityId: data.entities.heat_recovery_efficiency,
            tone: "neutral",
            extraClass: "mv-kpi-chip mv-dehum-wrap",
            tooltip: { text: hrvTip, label: common.hrv },
          }),
        );
      }
    }

    if (showHrvKpis && data.supports_humidity && data.dehumidification_possible === true) {
      const tipText = formatDehumidifyTooltip(data, lang, room.dehumidify_tooltip);
      const dehumChip = renderEntityChip(this, {
        icon: "mdi:water-minus-outline",
        label: html`<span class="mv-kpi-chip-val">${common.dehumidify_possible}</span>`,
        entityId: data.entities.dehumidification_possible,
        tone: "ok",
        extraClass: "mv-kpi-chip mv-dehum-wrap",
        tooltip: { text: tipText, label: common.dehumidify_possible },
      });
      if (compact) metrics.push(dehumChip);
      else callouts.push(dehumChip);
    }

    const achChip = showCoreClimate ? computeAirChangeRateChip(data, room, lang) : null;
    if (achChip) {
      const achEntity =
        _cleanEntityId(data.entities.air_change_rate) ??
        _cleanEntityId(data.entities.supply_air_flow);
      metrics.push(
        this._renderEntityMetric({
          baseClass: "mv-metric-item mv-kpi-chip",
          icon: achChip.icon,
          label: achChip.heading,
          value: achChip.label,
          entityId: achEntity,
          tone: "neutral",
          title: achChip.tooltip ?? undefined,
          ariaLabel: achChip.tooltip
            ? `${achChip.heading} ${achChip.label} — ${achChip.tooltip}`
            : undefined,
        }),
      );
    }

    const moldRisk =
      kpiMode !== "none" ? computeMoldRiskChip(data, room, lang, dewPointUnit) : null;
    if (moldRisk) {
      const moldEntity =
        _cleanEntityId(data.entities.mold_risk) ??
        _cleanEntityId(data.entities.dew_point_extract_air) ??
        _cleanEntityId(data.entities.humidity_extract_air);
      const moldExtraClass = moldRisk.stopped
        ? "mv-kpi-chip mv-mold-risk-wrap mv-mold-risk-chip is-stopped"
        : "mv-kpi-chip mv-mold-risk-wrap mv-mold-risk-chip";
      const moldChip = renderEntityChip(this, {
        icon: moldRisk.icon,
        label: html`<span class="mv-kpi-chip-val">${moldRisk.label}</span>`,
        entityId: moldEntity,
        tone: moldRisk.tone,
        extraClass: moldExtraClass,
        tooltip: { text: moldRisk.tooltip, label: moldRisk.label },
      });
      if (compact) metrics.push(moldChip);
      else callouts.push(moldChip);
    }

    // Both full and compact layouts surface filter chips ONLY when <= 30 d or due (and not duplicated by an alert).
    const filterTone = filterChipTone(data.days_until_filter_change, data.filter_change_due);
    const filterDays = _finiteNumber(data.days_until_filter_change);
    const roundedFilterDays = filterDays !== null ? Math.round(filterDays) : null;
    const filterDue =
      data.filter_change_due === true || (roundedFilterDays !== null && roundedFilterDays <= 0);
    const hasFilter = filterDue || roundedFilterDays !== null;
    const filterLabel = filterDue
      ? room.filter_due
      : common.filter_days.replaceAll("{days}", String(roundedFilterDays ?? 0));
    const filterEntity =
      _cleanEntityId(data.entities.days_until_filter_change) ??
      _cleanEntityId(data.entities.filter_change_due);
    const hasFilterAlert = data.alerts.some((a) => a.code === "unit_filter");
    const showFilterChip = hasFilter && filterTone !== "neutral" && !hasFilterAlert;

    if (showFilterChip) {
      if (compact) {
        metrics.push(
          this._renderMetricItem("mdi:air-filter", "", filterLabel, filterEntity, filterTone),
        );
      } else {
        callouts.push(
          this._renderKpiChip("mdi:air-filter", "", filterLabel, filterEntity, filterTone),
        );
      }
    }

    if (!metrics.length && !callouts.length) return nothing;
    return html`
      <div class="mv-kpi-row">
        ${metrics.length ? html`<div class="mv-metrics-grid">${metrics}</div>` : nothing}
        ${callouts.length ? html`<div class="mv-callouts-row">${callouts}</div>` : nothing}
      </div>
    `;
  }

  private _renderTileLayout(view: RoomRenderView): TemplateResult {
    const {
      data,
      room,
      common,
      lang,
      tone,
      badgeTone,
      fanVisual,
      modeBadge,
      headline,
      writeBadge,
      inlineWriteBadge,
      showHeader,
      navPath,
      moreInfoEntity,
      kpiMode,
      err,
      writeAnnouncement,
    } = view;
    const tileAlert = computeTileAlert(data, room, common, writeBadge);
    const tileKpis = buildTileKpis(
      data,
      common,
      kpiMode,
      lang,
      resolveTemperatureUnit(
        this._widget.hass,
        _cleanEntityId(data.entities.extract_air_temperature),
      ),
      room,
    );
    const canOpenMain = Boolean(navPath || moreInfoEntity);
    const onMainClick = () => {
      if (navPath) {
        navigateToLovelacePath(navPath, { host: this });
      } else if (moreInfoEntity) {
        dispatchMoreInfo(this, moreInfoEntity);
      }
    };
    const showModeChip = inlineWriteBadge === null;

    const subRow = html`
      <span class="mv-tile-sub">
        ${
          headline.mode === "split"
            ? this._renderSplitReadout(view, "tile")
            : html`
                <span
                  class="mv-tile-flow ${
                    headline.mode === "unavailable" || headline.mode === "unknown" ? "is-muted" : ""
                  } ${
                    headline.mode === "pending_balanced"
                      ? `mv-pending-pulse${this._animVis.paused ? " is-paused" : ""}`
                      : ""
                  }"
                >
                  ${
                    headline.mode === "unknown"
                      ? html`
                          <span aria-hidden="true">${headline.primary}</span>
                          <span class="mv-sr-only">${common.unknown}</span>
                        `
                      : headline.mode === "unavailable"
                        ? html`
                            <span aria-hidden="true">${headline.primary}</span>
                            ${
                              !showModeChip
                                ? html`
                                    <span class="mv-sr-only">
                                      ${
                                        data.gateway_connected === false
                                          ? common.gateway_offline
                                          : isRoomInitializing(data)
                                            ? common.initializing
                                            : common.unavailable
                                      }
                                    </span>
                                  `
                                : nothing
                            }
                          `
                        : headline.mode === "pending_balanced"
                          ? html`<bdi dir="ltr">${headline.primary}</bdi>`
                          : html`<span>${headline.primary}</span>`
                  }
                  ${
                    headline.secondary
                      ? html`<span
                          class="mv-tile-unit"
                          aria-hidden=${
                            headline.mode === "unavailable" || headline.mode === "unknown"
                              ? "true"
                              : nothing
                          }
                        >${headline.secondary}</span>`
                      : nothing
                  }
                </span>
              `
        }
        ${
          inlineWriteBadge
            ? this._renderInlineWriteChip(view, "tile")
            : showModeChip
              ? html`
                  <span
                    class="mv-chip is-compact mv-tile-mode-chip${chipToneClass(modeBadge.tone)}${isRoomInitializing(data) ? " is-muted" : ""}"
                  >
                    <ha-icon icon=${modeBadge.icon} aria-hidden="true"></ha-icon>
                    <span class="mv-tile-mode-label">${modeBadge.label}</span>
                  </span>
                `
              : nothing
        }
      </span>
    `;

    const tileMainContent = html`
      ${
        showHeader
          ? html`
              <span
                class="mv-icon-badge mv-tile-icon${iconBadgeToneClass(badgeTone)}"
                aria-hidden="true"
              >
                <ha-icon class="mv-fan-rotor" icon=${fanVisual.icon} aria-hidden="true"></ha-icon>
              </span>
              <span class="mv-tile-info">
                <span class="mv-tile-name">${data.name}</span>
                ${subRow}
              </span>
            `
          : html`<span class="mv-tile-info">${subRow}</span>`
      }
    `;

    const alertEntityId = _cleanEntityId(tileAlert?.entityId);
    const alertAriaLabel = tileAlert
      ? tileAlert.count > 1
        ? room.tile_alerts_aria
            .replaceAll("{count}", String(tileAlert.count))
            .replaceAll("{label}", tileAlert.label)
        : tileAlert.label
      : "";
    const alertCanClick = Boolean(tileAlert && (alertEntityId || navPath));
    const onAlertClick = () => {
      if (alertEntityId) {
        dispatchMoreInfo(this, alertEntityId);
      } else if (navPath) {
        navigateToLovelacePath(navPath, { host: this });
      }
    };
    const alertInner = tileAlert
      ? html`
          <ha-icon icon=${tileAlert.icon} aria-hidden="true"></ha-icon>
          ${
            tileAlert.count > 1
              ? html`<span class="mv-tile-alert-count">${tileAlert.count}</span>`
              : nothing
          }
        `
      : nothing;

    return html`
      <ha-card class="mv-room-card is-tile tone-${tone}">
        ${renderLiveRegion({
          content: writeAnnouncement ? html`${writeAnnouncement}` : nothing,
          role: "status",
          politeness: "polite",
          extraClass: "mv-sr-only",
        })}
        <div class="mv-stack">
          ${renderPostLoadErrorBanner(err, common.retry, this._widget.retry)}

          <div class="mv-tile-row">
            ${
              showHeader && canOpenMain
                ? html`
                    <button
                      type="button"
                      class="mv-tile-main mv-tile-main-btn"
                      title=${navPath ? common.open_details : nothing}
                      @click=${onMainClick}
                    >
                      ${tileMainContent}
                    </button>
                  `
                : html`<div class="mv-tile-main">${tileMainContent}</div>`
            }

            <div class="mv-tile-actions">
              ${
                tileAlert
                  ? alertCanClick
                    ? html`
                        <button
                          type="button"
                          class="mv-tile-alert is-${tileAlert.severity}"
                          aria-label=${alertAriaLabel}
                          title=${tileAlert.label}
                          @click=${onAlertClick}
                        >
                          ${alertInner}
                        </button>
                      `
                    : html`
                        <span
                          class="mv-tile-alert is-${tileAlert.severity}"
                          role="img"
                          aria-label=${alertAriaLabel}
                          title=${tileAlert.label}
                        >
                          ${alertInner}
                        </span>
                      `
                  : nothing
              }

              ${this._renderPowerButton(view, "mv-tile-power")}
            </div>
          </div>

          ${this._renderCoupledSlider(view, { className: "mv-tile-slider" })}
          ${this._renderMeasuredNote(view)}

          ${
            tileKpis.length > 0
              ? html`
                  <div class="mv-tile-kpis">
                    ${tileKpis.map((item) => {
                      const ariaText = item.srStatus
                        ? `${item.label}: ${item.value} (${item.srStatus})`
                        : `${item.label}: ${item.value}`;
                      return this._renderEntityMetric({
                        baseClass: "mv-metric-item mv-kpi-chip mv-tile-kpi-item",
                        icon: item.icon,
                        label: item.label,
                        srLabel: true,
                        value: item.value,
                        srStatus: item.srStatus,
                        entityId: item.entityId,
                        tone: item.tone,
                        title: ariaText,
                        ariaLabel: ariaText,
                      });
                    })}
                  </div>
                `
              : nothing
          }
        </div>
      </ha-card>
    `;
  }

  private _buildRenderView(
    data: RoomOverviewPayload,
    room: RoomLabels,
    common: CommonLabels,
    lang: string,
    err: string | null,
  ): RoomRenderView {
    const layout = resolveRoomLayout(this._config);
    const isTile = layout === "tile";
    const compact = layout === "compact";
    const effectiveAvailable = isRoomEffectivelyAvailable(data);
    const splitMode = isTile ? false : resolveSplitMode(data, this._splitOverride);
    const effectiveData = this._effectiveData(data);
    const target = effectiveTargetPair(effectiveData);
    const headline = computeAirflowHeadline(
      effectiveData,
      { supply: this._previewSupply, extract: this._previewExtract },
      splitMode,
      common,
    );
    const writeBadge = computeWriteBadge(
      data.write_status,
      data.write_status_detail,
      this._showConfirmed,
      common,
    );
    const inlineWriteBadge =
      writeBadge && isTransientWriteStatus(writeBadge.status) ? writeBadge : null;
    const isAutomatedMode = effectiveAvailable && isAutomatedOperationMode(data.operation_mode);
    const modeMenuOptions = resolveModeMenuOptions(data);
    const timeProgramEntity =
      _cleanEntityId(data.time_program_entity_id) ?? _cleanEntityId(data.entities.time_program);
    const isTimeProgramActive = effectiveAvailable && data.time_program_active === true;
    const isTimeProgramPending = effectiveAvailable && data.time_program_write_status === "pending";
    const isFrostLocked = effectiveAvailable && data.frost_protection_active === true;
    const isStopped = isRoomStopped(effectiveData);
    const isRunning = effectiveAvailable && !isStopped && headline.mode !== "unknown";
    const restoreValue = clampAirflow(this._lastNonZero, data.max_airflow);
    const powerAriaLabel = isRunning
      ? room.power_off
      : room.power_on_restore.replaceAll("{value}", String(restoreValue));
    const powerTitle = isRunning
      ? room.power_off
      : room.power_restore_title.replaceAll("{airflow}", String(restoreValue));
    const supplySr =
      headline.supplyValue !== null
        ? `${headline.supplyValue}\u00a0${common.m3h_unit}`
        : common.unknown;
    const extractSr =
      headline.extractValue !== null
        ? `${headline.extractValue}\u00a0${common.m3h_unit}`
        : common.unknown;
    const splitAriaLabel =
      headline.mode === "split"
        ? `${common.supply} ${supplySr}, ${common.extract} ${extractSr}`
        : undefined;
    const isPreviewing = this._previewSupply !== null || this._previewExtract !== null;
    const hasInlineWrite = Boolean(inlineWriteBadge);
    const suppressMeasuredDivergence =
      hasInlineWrite ||
      this._busy ||
      this._committedTarget !== null ||
      postWriteRampGraceRemainingMs(data, this._widget.serverNowMs()) > 0;
    const actualMismatch = suppressMeasuredDivergence
      ? null
      : computeActualMismatchText(data, target, splitMode, headline.mode, isPreviewing);
    const coupledTargetFallback = target.known ? coupledSliderValue(target) : null;
    const supplyDivergence = computeSideMeasuredDivergence(
      data,
      splitMode ? target.supply : (target.supply ?? coupledTargetFallback),
      data.supply_measured,
      headline.mode,
      isPreviewing,
      suppressMeasuredDivergence,
    );
    const extractDivergence = computeSideMeasuredDivergence(
      data,
      splitMode ? target.extract : (target.extract ?? coupledTargetFallback),
      data.extract_measured,
      headline.mode,
      isPreviewing,
      suppressMeasuredDivergence,
    );
    const measuredSummaryValue = computeMeasuredSummaryValue(
      data,
      actualMismatch,
      supplyDivergence,
      extractDivergence,
    );
    const hasDivergence = measuredSummaryValue !== null;
    const canControlAirflow = Boolean(
      _cleanEntityId(data.device_id) ||
        _cleanEntityId(data.entities.supply_level) ||
        _cleanEntityId(data.entities.extract_level),
    );
    const canToggleLink = canControlAirflow || Boolean(_cleanEntityId(data.entities.link_airflow));
    const canTogglePower =
      canControlAirflow &&
      (isStopped || target.known || isAutomatedMode || Boolean(data.intensive_active));
    const controlsDisabled = !effectiveAvailable || this._busy || !this._widget.hass;
    const isIntensiveActive = effectiveAvailable && Boolean(effectiveData.intensive_active);
    const showBalanceApply =
      !inlineWriteBadge &&
      !splitMode &&
      !isPreviewing &&
      !controlsDisabled &&
      canControlAirflow &&
      target.known &&
      target.supply !== target.extract;
    const canRetryWrite = Boolean(this._lastWriteIntent || (canControlAirflow && target.known));
    const writeAnnouncement = writeBadge
      ? writeBadge.detail
        ? `${writeBadge.label}: ${writeBadge.detail}`
        : writeBadge.label
      : "";
    const navPath = this._config.navigation_path;
    const currentPathname = _normalizePathname(
      this.ownerDocument?.defaultView?.location?.pathname ?? "",
    );
    const resolvedNavPath = navPath ? _normalizePathname(resolveRoomHref(navPath, this)) : "";
    const canNavigateTitle = Boolean(
      navPath && !_isAlreadyOnNavigationPath(currentPathname, navPath, resolvedNavPath),
    );
    const moreInfoEntity = _firstMoreInfoEntity(data);
    const fanVisual = computeRoomFanVisual(effectiveData, this._committedTarget !== null, layout);

    return {
      data,
      effectiveAvailable,
      room,
      common,
      lang,
      layout,
      compact,
      tone: computeRoomCardTone(data, layout),
      badgeTone: computeRoomBadgeTone(effectiveData, layout),
      fanVisual,
      modeBadge: computeModeBadge(effectiveData, common, layout),
      modeMenuOptions,
      splitMode,
      target,
      headline,
      writeBadge,
      inlineWriteBadge,
      actualMismatch,
      supplyDivergence,
      extractDivergence,
      measuredSummaryValue,
      hasDivergence,
      isAutomatedMode,
      isFrostLocked,
      isStopped,
      isRunning,
      powerAriaLabel,
      powerTitle,
      splitAriaLabel,
      controlsDisabled,
      canControlAirflow,
      canTogglePower,
      canToggleLink,
      canRetryWrite,
      showBalanceApply,
      isIntensiveActive,
      timeProgramEntity,
      isTimeProgramActive,
      isTimeProgramPending,
      isPending: (effectiveAvailable && data.level_source === "pending") || this._busy,
      sliderTone: isIntensiveActive ? "intensive" : "balanced",
      showHeader: this._config.show_header !== false,
      showProfileBadge:
        !compact && this._config.show_profile_badge === true && Boolean(data.profile_label.trim()),
      navPath,
      canNavigateTitle,
      moreInfoEntity,
      kpiMode: resolveRoomKpiMode(this._config),
      isPreviewing,
      isAutoModulated: isAutomatedMode && data.level_source === "measured",
      err,
      writeAnnouncement,
    };
  }

  protected override render(): TemplateResult {
    const lang = this._lang();
    const common = resolveCardLabels(COMMON_UI_I18N, lang);
    const room = resolveCardLabels(ROOM_CARD_I18N, lang);
    const err = this._widget.error;
    const data = this._widget.data;
    const chrome = renderCardChromeState({
      loading: !data,
      hasData: Boolean(data),
      error: err,
      errorFirst: true,
      lang,
      skeletonHeights: resolveRoomLayout(this._config) === "tile" ? [24, 30] : [20, 40, 28],
      onRetry: this._widget.retry,
      emptyMessage: data && !data.found ? common.unit_not_found : null,
      emptyIcon: "mdi:air-filter",
    });
    if (chrome) {
      this._currentFanRate = 0;
      return chrome;
    }
    const resolvedData = data as RoomOverviewPayload;

    const view = this._buildRenderView(resolvedData, room, common, lang, err);
    this._currentFanRate = view.fanVisual.playbackRate;
    if (view.layout === "tile") {
      return this._renderTileLayout(view);
    }

    const hasMoldRiskChip =
      view.kpiMode !== "none" &&
      view.effectiveAvailable &&
      (resolvedData.mold_risk === "elevated" || resolvedData.mold_risk === "high");
    const roomInitializing = isRoomInitializing(resolvedData);
    let displayedAlerts: readonly AlertItemPayload[] = resolvedData.alerts.filter((alert) => {
      if (hasMoldRiskChip && alert.code === "unit_mold_risk") return false;
      if ((view.showHeader || roomInitializing) && alert.code === "unit_offline") return false;
      return true;
    });
    if (!view.showHeader && !view.effectiveAvailable) {
      if (
        resolvedData.gateway_connected === false &&
        !displayedAlerts.some((alert) => alert.code === "gateway_offline")
      ) {
        displayedAlerts = [
          {
            code: "gateway_offline",
            severity: "error",
            title: common.gateway_offline,
            detail: "",
            unit_key: resolvedData.unit_key,
            entity_id: null,
            navigation_path: null,
          },
          ...displayedAlerts,
        ];
      } else if (
        roomInitializing &&
        !displayedAlerts.some((alert) => alert.code === "unit_initializing")
      ) {
        displayedAlerts = [
          {
            code: "unit_initializing",
            severity: "info",
            title: common.initializing,
            detail: "",
            unit_key: resolvedData.unit_key,
            entity_id: null,
            navigation_path: null,
          },
          ...displayedAlerts,
        ];
      }
    }

    return html`
      <ha-card class="mv-room-card tone-${view.tone} ${view.compact ? "is-compact" : ""}">
        ${renderLiveRegion({
          content: view.writeAnnouncement ? html`${view.writeAnnouncement}` : nothing,
          role: "status",
          politeness: "polite",
          extraClass: "mv-sr-only",
        })}
        ${view.showHeader ? this._renderHeader(view) : nothing}

        <div class="mv-stack">
          ${renderPostLoadErrorBanner(err, common.retry, this._widget.retry)}
          ${this._renderAlerts(displayedAlerts, resolvedData.name)}
          <div class="mv-airflow-block">
            ${this._renderHero(view)}
            ${this._renderStatusStrip(view)}
            ${this._renderSliders(view)}
          </div>
          ${this._renderToolbar(view)}
          ${this._renderKpisAndFooter(view)}
        </div>
      </ha-card>
    `;
  }
}
