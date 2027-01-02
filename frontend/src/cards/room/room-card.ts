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

import "../../components/airflow_slider.ts";
import "../../components/tooltip.ts";
import { AnimationVisibilityController } from "../../controllers/animation_visibility.ts";
import { EscapeController } from "../../controllers/escape.ts";
import { FlowAnimationController } from "../../controllers/flow_animation.ts";
import { OutsidePointerController } from "../../controllers/outside_pointer.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N } from "../../generated/i18n/common.ts";
import { ROOM_CARD_I18N } from "../../generated/i18n/room.ts";
import type { AlertItemPayload, RoomOverviewPayload } from "../../generated/ws_types.ts";
import { cleanEntityId, resolveTemperatureUnit } from "../../shared/format.ts";
import { unrefTimer } from "../../shared/timer.ts";
import { WS_COMMANDS } from "../../shared/ws_commands.ts";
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
import { renderCardChromeState, renderLiveRegion, renderPostLoadErrorBanner } from "../chrome.ts";
import { cardMeta } from "../meta.ts";
import { PopoutPositionController } from "../popout_position.ts";
import {
  buildEntityWatchKey,
  callHaService,
  canNavigateRoom,
  focusShadowElement,
  interpolateTemplate,
  isAutomatedOperationMode,
  isSensorControlledOperationMode as isSensorControlledMode,
  isTerminalWriteIssue,
  normalizeTargetRef,
  resolveCardLabels,
  resolveRoomHref,
} from "../shared.ts";
import {
  type RoomRenderView,
  renderRoomAlerts,
  renderRoomHeader,
  renderRoomHero,
  renderRoomMeasuredNote,
  renderRoomSliders,
  renderRoomStatusStrip,
  renderRoomToolbar,
} from "./room-controls.ts";
import { renderRoomKpisAndFooter } from "./room-kpis.ts";
import {
  airflowToFanPercentage,
  type CommonLabels,
  clampAirflow,
  computeActualMismatchText,
  computeAirflowHeadline,
  computeMeasuredSummaryValue,
  computeModeBadge,
  computeRoomBadgeTone,
  computeRoomCardTone,
  computeRoomFanVisual,
  computeSideMeasuredDivergence,
  computeWriteBadge,
  coupledSliderValue,
  DEFAULT_RESTORE_AIRFLOW,
  effectiveTargetPair,
  hasUnifiedModeMenu,
  isFrostSplitBlocked,
  isRoomEffectivelyAvailable,
  isRoomInitializing,
  isRoomStopped,
  isTransientWriteStatus,
  loadRememberedAirflow,
  postWriteRampGraceRemainingMs,
  type RoomCardConfig,
  type RoomCardLayout,
  type RoomLabels,
  resolveActivePreset,
  resolveModeMenuOptions,
  resolveRoomKpiMode,
  resolveRoomLayout,
  resolveSplitMode,
  saveRememberedAirflow,
} from "./room-logic.ts";
import { ROOM_CARD_STYLES } from "./room-styles.ts";
import { renderRoomTileLayout } from "./room-tile-view.ts";

const _CONFIRMED_FLASH_MS = 4_000;
const _COMMITTED_HOLD_MS = 3_000;

function _isFreshWriteAt(nextAt: string | null, prevAt: string | null): boolean {
  return nextAt === null || prevAt === null || nextAt !== prevAt;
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
    cleanEntityId(data.entities.supply_level) ??
    cleanEntityId(data.entities.extract_level) ??
    cleanEntityId(data.entities.operation_mode) ??
    cleanEntityId(data.entities.connectivity)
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
  private readonly _animVis: AnimationVisibilityController;
  private readonly _flowAnim: FlowAnimationController;
  private readonly _escape: EscapeController;
  private readonly _outsidePointer: OutsidePointerController;
  private readonly _popoutPosition: PopoutPositionController;

  constructor() {
    super({
      subscribeType: WS_COMMANDS.subscribeRoomOverview,
      fallbackType: WS_COMMANDS.roomOverview,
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
    this._escape = new EscapeController(this);
    this._outsidePointer = new OutsidePointerController(this, { includeClick: true });
    this._popoutPosition = new PopoutPositionController(this);
  }

  protected override _normalizeConfig(raw: Record<string, unknown>): RoomCardConfig {
    const rawNavPath = cleanConfigString(raw.navigation_path);
    const rawSettingsPath = cleanConfigString(raw.settings_path);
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
      settings_path: canNavigateRoom(rawSettingsPath, true) ? rawSettingsPath : undefined,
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
      resolveTemperatureUnit(hass, cleanEntityId(entities.extract_air_temperature)),
      resolveTemperatureUnit(hass, cleanEntityId(entities.supply_air_temperature)),
      resolveTemperatureUnit(hass, cleanEntityId(entities.outdoor_air_temperature)),
      resolveTemperatureUnit(hass, cleanEntityId(entities.dew_point_extract_air)),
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
    this._escape.stop();
    this._outsidePointer.stop();
    this._popoutPosition.stop();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this._syncModeMenuControllers();
    this._syncFanAnimation();
  }

  private _syncModeMenuControllers(): void {
    const active = this.isConnected && this._modeMenuOpen;
    this._escape.sync(active, this._onModeMenuEscape);
    this._outsidePointer.sync(active, this._onModeMenuOutsideEvent, (path) => {
      const anchor = this.shadowRoot?.querySelector(".mv-mode-menu-anchor");
      return Boolean(anchor && path.includes(anchor));
    });
    this._popoutPosition.sync(active, () => [
      {
        panel: this.shadowRoot?.querySelector<HTMLElement>(".mv-mode-menu"),
        anchor: this.shadowRoot?.querySelector<HTMLElement>(".mv-mode-trigger"),
        preferredPlacement: "below",
        topLayer: true,
        align: "start",
        minWidth: 248,
        maxHeight: 420,
      },
    ]);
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

  private readonly _onModeMenuEscape = (ev: KeyboardEvent): void => {
    if (
      !this._modeMenuOpen ||
      ev.key !== "Escape" ||
      ev.defaultPrevented ||
      ev.isComposing ||
      ev.repeat ||
      ev.altKey ||
      ev.ctrlKey ||
      ev.metaKey ||
      ev.shiftKey
    ) {
      return;
    }
    ev.preventDefault();
    this._closeModeMenu(true);
  };

  private readonly _onModeMenuOutsideEvent = (): void => {
    if (!this._modeMenuOpen) return;
    this._closeModeMenu(false);
  };

  private _openModeMenu(focusTarget: "none" | "first" | "last"): void {
    this._modeMenuOpen = true;
    if (focusTarget === "first") {
      focusShadowElement(this, ".mv-mode-menu .mv-menu-item");
    } else if (focusTarget === "last") {
      void this.updateComplete.then(() => {
        if (!this.isConnected || !this._modeMenuOpen) return;
        const items = Array.from(
          this.shadowRoot?.querySelectorAll<HTMLElement>(".mv-mode-menu .mv-menu-item") ?? [],
        ).filter(
          (el) =>
            !el.hidden &&
            !(el as HTMLButtonElement).disabled &&
            el.getAttribute("aria-disabled") !== "true",
        );
        items[items.length - 1]?.focus();
      });
    }
  }

  private _closeModeMenu(restoreFocus: boolean): void {
    const wasOpen = this._modeMenuOpen;
    this._modeMenuOpen = false;
    this._escape.stop();
    this._outsidePointer.stop();
    this._popoutPosition.stop();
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
    const timeProgramEntity =
      cleanEntityId(payload.time_program_entity_id) ?? cleanEntityId(payload.entities.time_program);
    if (
      !effectiveAvailable ||
      !hasUnifiedModeMenu(payload, resolveModeMenuOptions(payload), timeProgramEntity)
    ) {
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
          ? interpolateTemplate(roomLabels.toast_airflow_sent_coupled, { value: clampedSupply })
          : interpolateTemplate(roomLabels.toast_airflow_sent, {
              supply: clampedSupply,
              extract: clampedExtract,
            });

    const prevTarget = effectiveTargetPair(data);
    this._previewSupply = clampedSupply;
    this._previewExtract = clampedExtract;
    const expectedGen = this._actionGen + 1;
    let ok = false;
    try {
      ok = await this._runAction(async () => {
        const deviceId = cleanEntityId(data.device_id);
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
        const supplyEntity = cleanEntityId(data.entities.supply_level);
        const extractEntity = cleanEntityId(data.entities.extract_level);
        if (!supplyEntity && !extractEntity) {
          throw new Error(roomLabels.error_no_target_entity);
        }
        const splitFallback = clampedExtract !== clampedSupply;
        const linkEntity = cleanEntityId(data.entities.link_airflow);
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

  private readonly _handleTogglePower = (data: RoomOverviewPayload): void => {
    void this._onTogglePower(data);
  };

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
    const linkEntity = cleanEntityId(data.entities.link_airflow);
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
    const presetEntity = cleanEntityId(data.entities.preset_mode);
    if (!hass || this._busy || !isRoomEffectivelyAvailable(data) || !presetEntity) return;
    if (!forceWrite) {
      const effective = this._effectiveData(data);
      const target = effectiveTargetPair(effective);
      const stopped = isRoomStopped(effective);
      const automatedActive = isAutomatedOperationMode(data.operation_mode);
      if (resolveActivePreset(effective, target, true, stopped, automatedActive) === preset) {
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
    const intensiveEntity = cleanEntityId(data.entities.intensive);
    if (!hass || this._busy || !isRoomEffectivelyAvailable(data) || !intensiveEntity) return;
    const effective = this._effectiveData(data);
    const turnOn = desiredTurnOn ?? !effective.intensive_active;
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
    const opEntity = cleanEntityId(data.entities.operation_mode);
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
      cleanEntityId(data.time_program_entity_id) ?? cleanEntityId(data.entities.time_program);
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

  private _buildRenderView(
    data: RoomOverviewPayload,
    room: RoomLabels,
    common: CommonLabels,
    lang: string,
    err: string | null,
    hasDisplayedFrostAlert: boolean,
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
      cleanEntityId(data.time_program_entity_id) ?? cleanEntityId(data.entities.time_program);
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
      cleanEntityId(data.device_id) ||
        cleanEntityId(data.entities.supply_level) ||
        cleanEntityId(data.entities.extract_level),
    );
    const canToggleLink = canControlAirflow || Boolean(cleanEntityId(data.entities.link_airflow));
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
      hasDisplayedFrostAlert,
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
      settingsPath: this._config.settings_path,
      canNavigateTitle,
      moreInfoEntity,
      kpiMode: resolveRoomKpiMode(this._config),
      isPreviewing,
      isAutoModulated: isAutomatedMode,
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
    const layout = resolveRoomLayout(this._config);
    const kpiMode = resolveRoomKpiMode(this._config);
    const showHeader = this._config.show_header !== false;
    const effectiveAvailable = isRoomEffectivelyAvailable(resolvedData);
    const hasMoldRiskChip =
      kpiMode !== "none" &&
      effectiveAvailable &&
      (resolvedData.mold_risk === "high" ||
        (layout !== "compact" && resolvedData.mold_risk === "elevated"));
    const roomInitializing = isRoomInitializing(resolvedData);
    let displayedAlerts: readonly AlertItemPayload[] = resolvedData.alerts.filter((alert) => {
      if (hasMoldRiskChip && alert.code === "unit_mold_risk") return false;
      if ((showHeader || roomInitializing) && alert.code === "unit_offline") return false;
      return true;
    });
    if (!showHeader && !effectiveAvailable) {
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
    const hasDisplayedFrostAlert =
      layout !== "tile" &&
      displayedAlerts.some(
        (alert) =>
          alert.code === "unit_frost" && Boolean(alert.title.trim() || alert.detail.trim()),
      );

    const view = this._buildRenderView(
      resolvedData,
      room,
      common,
      lang,
      err,
      hasDisplayedFrostAlert,
    );
    this._currentFanRate = view.fanVisual.playbackRate;
    if (view.layout === "tile") {
      return renderRoomTileLayout({
        host: this,
        hass: this._widget.hass,
        view,
        busy: this._busy,
        animPaused: this._animVis.paused,
        previewSupply: this._previewSupply,
        onRetryLoad: this._widget.retry,
        onTogglePower: this._handleTogglePower,
        onCoupledPreview: (value) => {
          this._previewSupply = value;
          this._previewExtract = value;
        },
        onCoupledCancel: () => {
          this._previewSupply = null;
          this._previewExtract = null;
        },
        onCoupledCommit: (value) => {
          void this._sendAirflow(resolvedData, value, value, { suppressSuccessToast: true });
        },
      });
    }

    return html`
      <ha-card class="mv-room-card tone-${view.tone} ${view.compact ? "is-compact" : ""}">
        ${renderLiveRegion({
          content: view.writeAnnouncement ? html`${view.writeAnnouncement}` : nothing,
          role: "status",
          politeness: "polite",
          extraClass: "mv-sr-only",
        })}
        ${
          view.showHeader
            ? renderRoomHeader(view, {
                host: this,
                busy: this._busy,
                onTogglePower: this._handleTogglePower,
              })
            : nothing
        }

        <div class="mv-stack">
          ${renderPostLoadErrorBanner(err, common.retry, this._widget.retry)}
          ${renderRoomAlerts(this, displayedAlerts, resolvedData.name)}
          <div class="mv-airflow-block">
            ${renderRoomHero(view, {
              host: this,
              busy: this._busy,
              animPaused: this._animVis.paused,
              onTogglePower: this._handleTogglePower,
              onBalanceApply: (d, coupledTarget) =>
                void this._sendAirflow(d, coupledTarget, coupledTarget),
            })}
            ${renderRoomStatusStrip(view, {
              host: this,
              onRetryWrite: (d) => void this._onRetryWrite(d),
            })}
            ${renderRoomSliders(view, {
              host: this,
              previewSupply: this._previewSupply,
              previewExtract: this._previewExtract,
              animPaused: this._animVis.paused,
              onSetSplitMode: (d, nextSplit, splitNow) =>
                void this._onSetSplitMode(d, nextSplit, splitNow),
              onPreviewChange: (patch) => {
                if ("supply" in patch) this._previewSupply = patch.supply ?? null;
                if ("extract" in patch) this._previewExtract = patch.extract ?? null;
              },
              onCommitAirflow: (d, supply, extract) =>
                void this._sendAirflow(d, supply, extract, { suppressSuccessToast: true }),
            })}
            ${renderRoomMeasuredNote(view)}
          </div>
          ${renderRoomToolbar(view, {
            host: this,
            busy: this._busy,
            animPaused: this._animVis.paused,
            modeMenuOpen: this._modeMenuOpen,
            onToggleModeMenu: (ev) => this._onToggleModeMenu(ev),
            onModeTriggerKeydown: (ev) => this._onModeTriggerKeydown(ev),
            onCloseModeMenu: (restoreFocus) => this._closeModeMenu(restoreFocus),
            onSelectMode: (d, opt) => void this._onSelectMode(d, opt),
            onSelectPreset: (d, opt) => void this._onSelectPreset(d, opt),
            onToggleIntensive: (d) => void this._onToggleIntensive(d),
            onToggleTimeProgram: (d) => void this._onToggleTimeProgram(d),
          })}
          ${renderRoomKpisAndFooter(this, this._widget.hass, view)}
        </div>
      </ha-card>
    `;
  }
}
