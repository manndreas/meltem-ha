/**
 * `custom:meltem-room-card` — Native `m³/h` Meltem room ventilation & air-quality card.
 *
 * Supports `full`, `compact`, and flat native-HA `tile` layouts, atomic
 * `meltem_ventilation.set_airflow` writes (coupled or split), keypad quick modes,
 * intensive override, capability-gated sensor control, honest write/readback
 * status, and clickable air-quality KPIs.
 */

import { html, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";

import type { AirflowSliderTone } from "../../components/airflow_slider.ts";
import "../../components/airflow_slider.ts";
import "../../components/tooltip.ts";
import { AnimationVisibilityController } from "../../controllers/animation_visibility.ts";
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
  MV_FAN_ICON_STYLES,
  MV_SEGMENTED_STYLES,
  MV_STATUS_TONE_STYLES,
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
  chipToneClass,
  renderAlertRow,
  renderCardChromeState,
  renderEntityChip,
  renderFanIcon,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { cardMeta } from "../meta.ts";
import {
  buildEntityWatchKey,
  type CardTone,
  type ChipTone,
  callHaService,
  canNavigateRoom,
  co2ChipTone,
  dispatchMoreInfo,
  isSensorControlledOperationMode as isSensorControlledMode,
  isTerminalWriteIssue,
  navigateToLovelacePath,
  normalizeTargetRef,
  resolveCardLabels,
} from "../shared.ts";
import {
  airflowToFanPercentage,
  averageMeasuredAirflow,
  buildTileKpis,
  type CommonLabels,
  clampAirflow,
  computeActualMismatchText,
  computeAirflowHeadline,
  computeModeBadge,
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
  hrvStatusTooltip,
  isRoomStopped,
  isTransientWriteStatus,
  loadRememberedAirflow,
  type ModeBadgeInfo,
  presetOptionIcon,
  presetOptionLabel,
  type RoomCardConfig,
  type RoomCardLayout,
  type RoomFanVisual,
  type RoomHeadline,
  type RoomKpiMode,
  type RoomLabels,
  type RoomWriteBadge,
  resolveRoomKpiMode,
  resolveRoomLayout,
  resolveSplitMode,
  saveRememberedAirflow,
  sensorOptionIcon,
  sensorOptionLabel,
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

interface CommittedAirflowHold {
  readonly supply: number;
  readonly extract: number;
  readonly prevSupply: number | null;
  readonly prevExtract: number | null;
  readonly prevWriteAt: string | null;
}

interface RoomRenderView {
  data: RoomOverviewPayload;
  room: RoomLabels;
  common: CommonLabels;
  lang: string;
  layout: RoomCardLayout;
  compact: boolean;
  tone: CardTone;
  fanVisual: RoomFanVisual;
  modeBadge: ModeBadgeInfo;
  splitMode: boolean;
  target: EffectiveTargetPair;
  headline: RoomHeadline;
  writeBadge: RoomWriteBadge | null;
  inlineWriteBadge: RoomWriteBadge | null;
  actualMismatch: string | null;
  supplyDivergence: number | null;
  extractDivergence: number | null;
  isSensorControlled: boolean;
  isStopped: boolean;
  isRunning: boolean;
  powerAriaLabel: string;
  splitAriaLabel: string | undefined;
  controlsDisabled: boolean;
  canControlAirflow: boolean;
  canTogglePower: boolean;
  canToggleLink: boolean;
  isPending: boolean;
  sliderTone: "balanced" | "intensive";
  showHeader: boolean;
  showProfileBadge: boolean;
  navPath: string | undefined;
  kpiMode: RoomKpiMode;
  isPreviewing: boolean;
  isAutoModulated: boolean;
  isPreviewingOverride: boolean;
  err: string | null;
  writeAnnouncement: string;
}

export class MeltemRoomCard extends MeltemWidgetCard<RoomCardConfig, RoomOverviewPayload> {
  protected static override _meta = cardMeta("meltem-room-card");

  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_FAN_ICON_STYLES,
    MV_ALERT_STYLES,
    MV_BUTTON_STYLES,
    MV_SEGMENTED_STYLES,
    MV_CHIP_STYLES,
    MV_STATUS_TONE_STYLES,
    ROOM_CARD_STYLES,
  ];

  static override properties = {
    _splitOverride: { state: true },
    _previewSupply: { state: true },
    _previewExtract: { state: true },
    _committedTarget: { state: true },
    _busy: { state: true },
    _showConfirmed: { state: true },
  };

  declare private _splitOverride: boolean | null;
  declare private _previewSupply: number | null;
  declare private _previewExtract: number | null;
  declare private _committedTarget: CommittedAirflowHold | null;
  declare private _busy: boolean;
  declare private _showConfirmed: boolean;

  private _lastNonZero = DEFAULT_RESTORE_AIRFLOW;
  private _lastNonZeroUnitKey: string | null = null;
  private _lastAirflowLinked: boolean | null = null;
  private _confirmedTimer: ReturnType<typeof setTimeout> | null = null;
  private _committedTargetTimer: ReturnType<typeof setTimeout> | null = null;
  private _awaitingConfirm = false;
  private _awaitingConfirmSince: string | null = null;
  private _actionGen = 0;
  private _linkToggleGen = 0;
  private _linkToggleInFlight = false;
  private readonly _animVis: AnimationVisibilityController;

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
    this._animVis = new AnimationVisibilityController(this);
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
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._resetTransientState(false);
  }

  private _resetTransientState(resetUnitState: boolean): void {
    this._actionGen += 1;
    this._linkToggleGen += 1;
    this._linkToggleInFlight = false;
    this._busy = false;
    this._previewSupply = null;
    this._previewExtract = null;
    this._clearCommittedTarget();
    this._awaitingConfirm = false;
    this._awaitingConfirmSince = null;
    this._clearConfirmedState();
    if (resetUnitState) {
      this._splitOverride = null;
      this._lastAirflowLinked = null;
      this._lastNonZero = DEFAULT_RESTORE_AIRFLOW;
      this._lastNonZeroUnitKey = null;
    }
  }

  private _effectiveData(data: RoomOverviewPayload): RoomOverviewPayload {
    if (this._committedTarget === null || !data.available) return data;
    const { supply, extract } = this._committedTarget;
    const isOff = supply === 0 && extract === 0;
    return {
      ...data,
      supply_level: supply,
      extract_level: extract,
      operation_mode: isOff ? "off" : supply === extract ? "manual" : "unbalanced",
      intensive_active: false,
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
    if (this._lastAirflowLinked !== null && payload.airflow_linked !== this._lastAirflowLinked) {
      const echoedOwnSplitChoice =
        this._splitOverride !== null && payload.airflow_linked === !this._splitOverride;
      if (!echoedOwnSplitChoice) {
        this._splitOverride = null;
        this._previewSupply = null;
        this._previewExtract = null;
      }
    }
    if (!payload.available) {
      this._previewSupply = null;
      this._previewExtract = null;
      this._clearCommittedTarget();
      this._clearConfirmedState();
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
    if (payload.available) {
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
        if (payload.available) {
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

  private async _runAction(action: () => Promise<void>, successToast: string): Promise<boolean> {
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
      } else {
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
  ): Promise<void> {
    const hass = this._widget.hass;
    if (!hass || this._busy || !data.available) {
      this._previewSupply = null;
      this._previewExtract = null;
      return;
    }
    const clampedSupply = clampAirflow(supply, data.max_airflow);
    const clampedExtract = clampAirflow(extract, data.max_airflow);
    const roomLabels = resolveCardLabels(ROOM_CARD_I18N, this._lang());
    const toastMsg =
      clampedSupply === 0 && clampedExtract === 0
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
          postData.available &&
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
    if (!this._widget.hass || this._busy || !data.available) return;
    const effective = this._effectiveData(data);
    if (isRoomStopped(effective)) {
      const restore = clampAirflow(this._lastNonZero, data.max_airflow);
      await this._sendAirflow(data, restore, restore);
      return;
    }
    const target = effectiveTargetPair(effective);
    if (target.known || isSensorControlledMode(data.operation_mode) || data.intensive_active) {
      await this._sendAirflow(data, 0, 0);
    }
  }

  private async _onSetSplitMode(
    data: RoomOverviewPayload,
    nextSplit: boolean,
    splitNow: boolean,
  ): Promise<void> {
    const hass = this._widget.hass;
    if (!hass || this._busy || !data.available || nextSplit === splitNow) return;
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

  private async _onSelectPreset(data: RoomOverviewPayload, preset: string): Promise<void> {
    const hass = this._widget.hass;
    const presetEntity = _cleanEntityId(data.entities.preset_mode);
    if (!hass || this._busy || !data.available || !presetEntity) return;
    const stopped = isRoomStopped(this._effectiveData(data));
    const sensorActive = isSensorControlledMode(data.operation_mode);
    if (data.preset_mode === preset && !stopped && !data.intensive_active && !sensorActive) {
      return;
    }
    const roomLabels = resolveCardLabels(ROOM_CARD_I18N, this._lang());
    await this._runAction(async () => {
      await callHaService(hass, "select", "select_option", {
        entity_id: presetEntity,
        option: preset,
      });
    }, roomLabels.toast_preset_sent);
  }

  private async _onToggleIntensive(data: RoomOverviewPayload): Promise<void> {
    const hass = this._widget.hass;
    const intensiveEntity = _cleanEntityId(data.entities.intensive);
    if (!hass || this._busy || !data.available || !intensiveEntity) return;
    const turnOn = !data.intensive_active;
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

  private async _onSelectSensorMode(data: RoomOverviewPayload, option: string): Promise<void> {
    const hass = this._widget.hass;
    const opEntity = _cleanEntityId(data.entities.operation_mode);
    if (!hass || this._busy || !data.available || !opEntity) return;
    const targetOption = data.operation_mode === option ? "inactive" : option;
    const roomLabels = resolveCardLabels(ROOM_CARD_I18N, this._lang());
    await this._runAction(
      async () => {
        await callHaService(hass, "select", "select_option", {
          entity_id: opEntity,
          option: targetOption,
        });
      },
      targetOption === "inactive" ? roomLabels.toast_mode_manual_sent : roomLabels.toast_mode_sent,
    );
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
        <span class=${supplyClass} aria-hidden="true">
          <span>${headline.supplyValue ?? "—"}</span>
          <span class="mv-supply-arrow">↑</span>
        </span>
        <span class=${sepClass} aria-hidden="true">/</span>
        <span class=${extractClass} aria-hidden="true">
          <span>${headline.extractValue ?? "—"}</span>
          <span class="mv-extract-arrow">↓</span>
        </span>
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

  private _renderCoupledSlider(
    view: RoomRenderView,
    opts: { className: string; showTicks: boolean },
  ): TemplateResult {
    const { data, room, common } = view;
    const sliderDisabled = view.controlsDisabled || !view.canControlAirflow;
    return html`
      <mv-airflow-slider
        class=${opts.className}
        .value=${live(data.available ? (this._previewSupply ?? coupledSliderValue(view.target)) : 0)}
        .measured=${data.available ? averageMeasuredAirflow(data) : null}
        .max=${data.max_airflow}
        .tone=${view.sliderTone}
        .disabled=${sliderDisabled}
        .pending=${view.isPending}
        .autoModulated=${view.isAutoModulated}
        .overrideHint=${view.isSensorControlled ? room.manual_override_preview : ""}
        .showTicks=${opts.showTicks}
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
          void this._sendAirflow(data, next, next);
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
    entityId?: string;
    tone?: ChipTone;
    title?: string;
    ariaLabel?: string;
  }): TemplateResult {
    const entityId = _cleanEntityId(opts.entityId);
    const title = opts.title?.trim() || "";
    const ariaLabel = opts.ariaLabel?.trim() || "";
    const cls = `${opts.baseClass}${chipToneClass(opts.tone)}`;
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

  private _renderHeader(view: RoomRenderView): TemplateResult {
    const { data, common, modeBadge, fanVisual, showProfileBadge, navPath } = view;
    const fanIcon = renderFanIcon({
      icon: fanVisual.icon,
      spinDurationS: fanVisual.spinDurationS,
      paused: this._animVis.paused,
    });
    return html`
      <div class="mv-card-header">
        <div class="mv-room-header-main">
          ${
            navPath
              ? html`
                  <button
                    type="button"
                    class="mv-card-title mv-room-title-btn"
                    @click=${() => navigateToLovelacePath(navPath, { host: this })}
                  >
                    ${fanIcon}
                    <span class="mv-room-name">${data.name}</span>
                  </button>
                `
              : html`
                  <span class="mv-card-title">
                    ${fanIcon}
                    <span class="mv-room-name">${data.name}</span>
                  </span>
                `
          }
          ${
            showProfileBadge
              ? html`<span class="mv-chip is-compact mv-room-profile">${data.profile_label}</span>`
              : nothing
          }
        </div>
        <div class="mv-room-header-end">
          ${renderEntityChip(this, {
            icon: modeBadge.icon,
            label: modeBadge.label,
            tone: modeBadge.tone,
          })}
          ${
            navPath
              ? html`
                  <button
                    type="button"
                    class="mv-icon-btn mv-nav-btn"
                    aria-label=${common.open_room.replaceAll("{unit}", data.name)}
                    @click=${() => navigateToLovelacePath(navPath, { host: this })}
                  >
                    <ha-icon icon="mdi:chevron-right" aria-hidden="true"></ha-icon>
                  </button>
                `
              : nothing
          }
        </div>
      </div>
    `;
  }

  private _renderHero(view: RoomRenderView): TemplateResult {
    const {
      data,
      room,
      common,
      headline,
      target,
      inlineWriteBadge,
      splitMode,
      isPreviewing,
      canControlAirflow,
      canToggleLink,
      controlsDisabled,
      compact,
    } = view;
    const coupledTarget = coupledSliderValue(target);
    const showBalanceApply =
      !inlineWriteBadge &&
      !splitMode &&
      !isPreviewing &&
      !controlsDisabled &&
      canControlAirflow &&
      target.known &&
      target.supply !== target.extract;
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

    return html`
      <div class="mv-hero-row">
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
                          : headline.primary
                      }
                    </span>
                    ${
                      headline.secondary
                        ? html`<span class="mv-hero-unit">${headline.secondary}</span>`
                        : nothing
                    }
                  </span>
                `
          }
          ${this._renderInlineWriteChip(view, "hero")}
          ${
            showBalanceApply
              ? renderEntityChip(this, {
                  icon: "mdi:scale-balance",
                  label: room.balance_apply.replaceAll("{value}", String(coupledTarget)),
                  tone: "info",
                  compact: true,
                  extraClass: "mv-balance-apply-btn",
                  ariaLabel: room.balance_apply_aria.replaceAll("{value}", String(coupledTarget)),
                  onClick: () => void this._sendAirflow(data, coupledTarget, coupledTarget),
                })
              : nothing
          }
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
              : nothing
          }
        </div>

        <div class="mv-hero-actions">
          <button
            type="button"
            class="mv-icon-btn mv-link-toggle ${!splitMode ? "is-linked" : ""}"
            aria-pressed=${!splitMode ? "true" : "false"}
            aria-label=${room.link_toggle_aria}
            ?disabled=${controlsDisabled || !canToggleLink}
            @click=${() => void this._onSetSplitMode(data, !splitMode, splitMode)}
          >
            <ha-icon
              icon=${!splitMode ? "mdi:link-variant" : "mdi:link-variant-off"}
              aria-hidden="true"
            ></ha-icon>
          </button>

          ${this._renderPowerButton(view)}
        </div>
      </div>
    `;
  }

  private _renderStatusStrip(view: RoomRenderView): TemplateResult | typeof nothing {
    const { room, writeBadge, compact, isAutoModulated, isPreviewingOverride } = view;
    const persistentWriteBadge =
      writeBadge && !isTransientWriteStatus(writeBadge.status) ? writeBadge : null;
    const showAutoSlot = !compact && isAutoModulated;
    if (!persistentWriteBadge && !showAutoSlot) return nothing;

    return html`
      <div class="mv-status-strip">
        ${
          persistentWriteBadge
            ? html`
                ${renderEntityChip(this, {
                  icon: persistentWriteBadge.icon,
                  label: persistentWriteBadge.label,
                  tone: persistentWriteBadge.tone,
                })}
                ${
                  persistentWriteBadge.detail
                    ? html`<mv-tooltip .text=${persistentWriteBadge.detail} .label=${persistentWriteBadge.label}></mv-tooltip>`
                    : nothing
                }
              `
            : nothing
        }
        ${
          showAutoSlot
            ? renderEntityChip(this, {
                icon: isPreviewingOverride ? "mdi:hand-back-right-outline" : "mdi:fan-auto",
                label: isPreviewingOverride ? room.manual_override_preview : room.source_measured,
                tone: "info",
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
      showTicks: boolean;
      sliderDisabled: boolean;
      overrideHint: string;
      onPreview: (value: number) => void;
      onCancel: () => void;
      onCommit: (value: number) => void;
    },
  ): TemplateResult {
    const { data, room, common, compact } = view;
    const disabled = opts.sliderDisabled;
    const readout = data.available ? (opts.preview ?? opts.target ?? "—") : "—";
    const measuredLabel =
      opts.measuredDivergence !== null
        ? (compact ? room.measured_short : room.measured_actual).replaceAll(
            "{value}",
            String(opts.measuredDivergence),
          )
        : null;
    const measuredAria =
      opts.measuredDivergence !== null
        ? `${room.measured_actual.replaceAll("{value}", String(opts.measuredDivergence))} ${common.m3h_unit}`
        : undefined;
    return html`
      <div class="mv-split-slider-row">
        <span class="mv-split-slider-label is-${opts.side}">
          <ha-icon icon=${opts.icon} aria-hidden="true"></ha-icon>
          <span>${opts.label}</span>
        </span>
        <mv-airflow-slider
          class="mv-split-slider"
          .value=${live(data.available ? (opts.preview ?? opts.target ?? 0) : 0)}
          .measured=${data.available ? opts.measured : null}
          .max=${data.max_airflow}
          .tone=${opts.tone}
          .disabled=${disabled}
          .pending=${view.isPending}
          .autoModulated=${view.isAutoModulated}
          .overrideHint=${opts.overrideHint}
          .showTicks=${opts.showTicks}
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
            opts.onCommit(next);
          }}
        ></mv-airflow-slider>
        ${
          measuredLabel !== null
            ? html`
                <span class="mv-split-slider-val has-measured">
                  <span class="mv-slider-target-val" aria-hidden="true">${readout}</span>
                  <span
                    class="mv-slider-measured-val"
                    title=${room.measured_divergence_hint}
                    aria-label=${measuredAria ?? nothing}
                  >
                    ${measuredLabel}
                  </span>
                </span>
              `
            : html`<span class="mv-split-slider-val" aria-hidden="true">${readout}</span>`
        }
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
      controlsDisabled,
      canControlAirflow,
      isSensorControlled,
      supplyDivergence,
      extractDivergence,
      sliderTone,
      compact,
    } = view;
    const baseDisabled = controlsDisabled || !canControlAirflow;
    const overrideHint = isSensorControlled ? room.manual_override_preview : "";
    const coupledFallback = target.known ? coupledSliderValue(target) : null;
    const supplyTarget = splitMode ? target.supply : (target.supply ?? coupledFallback);
    const extractTarget = splitMode ? target.extract : (target.extract ?? coupledFallback);
    const supplyDisabled = baseDisabled || (splitMode && target.extract === null);
    const extractDisabled = baseDisabled || (splitMode && target.supply === null);
    const supplyTone: AirflowSliderTone = sliderTone === "intensive" ? "intensive" : "supply";
    const extractTone: AirflowSliderTone = sliderTone === "intensive" ? "intensive" : "extract";
    const hasDivergence = supplyDivergence !== null || extractDivergence !== null;

    return html`
      <div class="mv-slider-section">
        <div class="mv-slider-group ${splitMode ? "is-split" : "is-linked"}">
          ${this._renderSplitSliderRow(view, {
            side: "supply",
            tone: supplyTone,
            icon: "mdi:arrow-right-circle-outline",
            label: common.supply,
            preview: this._previewSupply,
            target: supplyTarget,
            measured: data.supply_measured,
            measuredDivergence: supplyDivergence,
            showTicks: false,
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
            onCommit: (value) => {
              if (!splitMode) {
                void this._sendAirflow(data, value, value);
                return;
              }
              if (target.extract === null) return;
              void this._sendAirflow(data, value, target.extract);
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
            showTicks: true,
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
            onCommit: (value) => {
              if (!splitMode) {
                void this._sendAirflow(data, value, value);
                return;
              }
              if (target.supply === null) return;
              void this._sendAirflow(data, target.supply, value);
            },
          })}
        </div>
        ${
          !compact && hasDivergence
            ? html`
                <div class="mv-measured-note">
                  <ha-icon icon="mdi:information-outline" aria-hidden="true"></ha-icon>
                  <span>${room.measured_differs_note}</span>
                  <mv-tooltip
                    .text=${room.measured_divergence_hint}
                    .label=${room.measured_differs_note}
                  ></mv-tooltip>
                </div>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderSensorControl(view: RoomRenderView): TemplateResult | typeof nothing {
    const { data, room, common, controlsDisabled, compact, isSensorControlled } = view;
    if (data.sensor_control_options.length === 0) return nothing;
    const opEntity = _cleanEntityId(data.entities.operation_mode);
    const tipText = isSensorControlled
      ? `${room.sensor_tooltip} ${room.sensor_manual_hint}`
      : room.sensor_tooltip;

    const labelEl = html`
      <span class="mv-control-label">
        <span>${compact ? room.sensor_auto_short : common.sensor_control}</span>
        ${
          !compact
            ? html`<mv-tooltip .text=${tipText} .label=${common.sensor_control}></mv-tooltip>`
            : nothing
        }
      </span>
    `;

    if (data.sensor_control_options.length === 1) {
      const onlyOpt = data.sensor_control_options[0];
      const active = data.available && data.operation_mode === onlyOpt;
      return html`
        <div class="mv-sensor-row">
          ${labelEl}
          <button
            type="button"
            class="mv-btn-secondary mv-sensor-toggle ${active ? "is-active" : ""}"
            aria-pressed=${active ? "true" : "false"}
            title=${active ? room.sensor_manual_hint : room.sensor_tooltip}
            ?disabled=${controlsDisabled || !opEntity}
            @click=${() => void this._onSelectSensorMode(data, onlyOpt)}
          >
            <ha-icon icon=${sensorOptionIcon(onlyOpt)} aria-hidden="true"></ha-icon>
            <span>${sensorOptionLabel(onlyOpt, common)}</span>
          </button>
        </div>
      `;
    }

    return html`
      <div class="mv-sensor-row">
        ${labelEl}
        <div
          class="mv-segmented mv-sensor-segmented"
          role="group"
          aria-label=${common.sensor_control}
        >
          ${data.sensor_control_options.map((opt) => {
            const active = data.available && data.operation_mode === opt;
            return html`
              <button
                type="button"
                class="mv-seg-btn ${active ? "is-active" : ""}"
                aria-pressed=${active ? "true" : "false"}
                title=${active ? room.sensor_manual_hint : nothing}
                ?disabled=${controlsDisabled || !opEntity}
                @click=${() => void this._onSelectSensorMode(data, opt)}
              >
                <ha-icon icon=${sensorOptionIcon(opt)} aria-hidden="true"></ha-icon>
                <span>${sensorOptionLabel(opt, common)}</span>
              </button>
            `;
          })}
        </div>
      </div>
    `;
  }

  private _renderToolbar(view: RoomRenderView): TemplateResult | typeof nothing {
    const { data, room, common, isStopped, isSensorControlled, controlsDisabled } = view;
    const hasControlsRow = data.preset_options.length > 0 || data.supports_intensive;
    const hasSensorRow = data.sensor_control_options.length > 0;
    if (!hasControlsRow && !hasSensorRow) return nothing;
    const presetEntity = _cleanEntityId(data.entities.preset_mode);
    const intensiveEntity = _cleanEntityId(data.entities.intensive);
    const intensiveActive = data.available && Boolean(data.intensive_active);

    return html`
      <div class="mv-room-toolbar" aria-busy=${this._busy ? "true" : nothing}>
        ${
          hasControlsRow
            ? html`
                <div class="mv-controls-row">
                  ${
                    data.preset_options.length > 0
                      ? html`
                          <div
                            class="mv-segmented mv-preset-segmented"
                            role="group"
                            aria-label=${common.quick_mode}
                          >
                            ${data.preset_options.map((opt) => {
                              const active =
                                data.available &&
                                data.preset_mode === opt &&
                                !isStopped &&
                                !isSensorControlled &&
                                !data.intensive_active;
                              return html`
                                <button
                                  type="button"
                                  class="mv-seg-btn ${active ? "is-active" : ""}"
                                  aria-pressed=${active ? "true" : "false"}
                                  ?disabled=${controlsDisabled || !presetEntity}
                                  @click=${() => void this._onSelectPreset(data, opt)}
                                >
                                  <ha-icon
                                    icon=${presetOptionIcon(opt)}
                                    aria-hidden="true"
                                  ></ha-icon>
                                  <span>${presetOptionLabel(opt, common)}</span>
                                </button>
                              `;
                            })}
                          </div>
                        `
                      : nothing
                  }

                  ${
                    data.supports_intensive
                      ? html`
                          <button
                            type="button"
                            class="mv-btn-secondary mv-intensive-btn ${
                              intensiveActive ? "is-active" : ""
                            }"
                            aria-pressed=${intensiveActive ? "true" : "false"}
                            title=${room.intensive_tooltip}
                            ?disabled=${controlsDisabled || !intensiveEntity}
                            @click=${() => void this._onToggleIntensive(data)}
                          >
                            <ha-icon icon="mdi:fan-plus" aria-hidden="true"></ha-icon>
                            <span>${common.intensive}</span>
                          </button>
                        `
                      : nothing
                  }
                </div>
              `
            : nothing
        }

        ${this._renderSensorControl(view)}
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
    tone: ChipTone = "neutral",
  ): TemplateResult {
    return this._renderEntityMetric({
      baseClass: "mv-metric-item mv-kpi-chip",
      icon,
      label,
      value,
      entityId,
      tone,
    });
  }

  private _renderKpiChip(
    icon: string,
    label: string,
    value: string,
    entityId: string | undefined,
    tone: ChipTone = "neutral",
  ): TemplateResult {
    return this._renderEntityMetric({
      baseClass: "mv-chip mv-kpi-chip",
      icon,
      label,
      value,
      entityId,
      tone,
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

    const humidity = _finiteNumber(data.humidity_extract_air);
    if (showCoreClimate && data.supports_humidity && humidity !== null) {
      metrics.push(
        this._renderMetricItem(
          "mdi:water-percent",
          common.humidity,
          formatPercent(humidity, 0, lang),
          data.entities.humidity_extract_air,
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
        callouts.push(html`
          <span class="mv-dehum-wrap">
            ${this._renderKpiChip(
              "mdi:swap-horizontal-circle-outline",
              common.hrv,
              "—",
              data.entities.heat_recovery_efficiency,
              "neutral",
            )}
            <mv-tooltip .text=${hrvTip} .label=${common.hrv}></mv-tooltip>
          </span>
        `);
      }
    }

    if (showHrvKpis && data.supports_humidity && data.dehumidification_possible === true) {
      const tipText = formatDehumidifyTooltip(data, lang, room.dehumidify_tooltip);
      const dehumBadge = compact
        ? this._renderMetricItem(
            "mdi:water-minus-outline",
            "",
            common.dehumidify_possible,
            data.entities.dehumidification_possible,
            "ok",
          )
        : this._renderKpiChip(
            "mdi:water-minus-outline",
            "",
            common.dehumidify_possible,
            data.entities.dehumidification_possible,
            "ok",
          );
      const wrapped = html`
        <span class="mv-dehum-wrap">
          ${dehumBadge}
          <mv-tooltip .text=${tipText} .label=${common.dehumidify_possible}></mv-tooltip>
        </span>
      `;
      if (compact) metrics.push(wrapped);
      else callouts.push(wrapped);
    }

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
    if (compact && hasFilter && filterTone !== "neutral" && !hasFilterAlert) {
      metrics.push(
        this._renderMetricItem("mdi:air-filter", "", filterLabel, filterEntity, filterTone),
      );
    }

    const outdoorTemp = _finiteNumber(data.outdoor_air_temperature);
    const hasOutdoor = showHrvKpis && outdoorTemp !== null;
    const inlineFilterInKpiRow =
      !compact && !hasOutdoor && hasFilter && (metrics.length > 0 || callouts.length > 0);
    if (inlineFilterInKpiRow) {
      callouts.push(
        this._renderKpiChip("mdi:air-filter", "", filterLabel, filterEntity, filterTone),
      );
    }

    const kpiSection =
      metrics.length || callouts.length
        ? html`
            <div class="mv-kpi-row ${inlineFilterInKpiRow ? "is-inline-footer" : ""}">
              ${metrics.length ? html`<div class="mv-metrics-grid">${metrics}</div>` : nothing}
              ${callouts.length ? html`<div class="mv-callouts-row">${callouts}</div>` : nothing}
            </div>
          `
        : nothing;

    const showStandaloneFooter = !compact && !inlineFilterInKpiRow && (hasFilter || hasOutdoor);
    const outdoorTempEntity = _cleanEntityId(data.entities.outdoor_air_temperature);
    const footerSection = showStandaloneFooter
      ? html`
          <div class="mv-card-footer">
            ${
              hasFilter
                ? this._renderKpiChip("mdi:air-filter", "", filterLabel, filterEntity, filterTone)
                : html`<span></span>`
            }
            ${
              hasOutdoor
                ? this._renderKpiChip(
                    "mdi:thermometer",
                    room.kpi_outdoor_temp,
                    formatTemperature(
                      outdoorTemp,
                      1,
                      lang,
                      resolveTemperatureUnit(this._widget.hass, outdoorTempEntity),
                    ),
                    outdoorTempEntity,
                  )
                : nothing
            }
          </div>
        `
      : nothing;

    if (kpiSection === nothing && footerSection === nothing) return nothing;
    return html`${kpiSection}${footerSection}`;
  }

  private _renderTileLayout(view: RoomRenderView): TemplateResult {
    const {
      data,
      room,
      common,
      lang,
      tone,
      fanVisual,
      modeBadge,
      headline,
      writeBadge,
      inlineWriteBadge,
      actualMismatch,
      showHeader,
      navPath,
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
    );
    const moreInfoEntity =
      _cleanEntityId(data.entities.supply_level) ??
      _cleanEntityId(data.entities.extract_level) ??
      _cleanEntityId(data.entities.operation_mode) ??
      _cleanEntityId(data.entities.connectivity);
    const canOpenMain = Boolean(navPath || moreInfoEntity);
    const onMainClick = () => {
      if (navPath) {
        navigateToLovelacePath(navPath, { host: this });
      } else if (moreInfoEntity) {
        dispatchMoreInfo(this, moreInfoEntity);
      }
    };
    const showModeChip = inlineWriteBadge === null && data.available;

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
                      : html`<span>${headline.primary}</span>`
                  }
                  ${
                    headline.secondary
                      ? html`<span class="mv-tile-unit">${headline.secondary}</span>`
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
                    class="mv-chip is-compact mv-tile-mode-chip${chipToneClass(modeBadge.tone)}"
                  >
                    <ha-icon icon=${modeBadge.icon} aria-hidden="true"></ha-icon>
                    <span class="mv-tile-mode-label">${modeBadge.label}</span>
                  </span>
                `
              : nothing
        }
        ${
          actualMismatch
            ? html`
                <span class="mv-tile-actual">
                  · ${room.measured_actual.replaceAll("{value}", actualMismatch)}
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
              <span class="mv-tile-icon" aria-hidden="true">
                ${renderFanIcon({
                  icon: fanVisual.icon,
                  spinDurationS: fanVisual.spinDurationS,
                  paused: this._animVis.paused,
                })}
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
        <div class="mv-stack">
          ${renderPostLoadErrorBanner(err, common.retry, this._widget.retry)}
          <span class="mv-sr-only" role="status" aria-live="polite">${writeAnnouncement}</span>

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

          ${this._renderCoupledSlider(view, { className: "mv-tile-slider", showTicks: false })}

          ${
            tileKpis.length > 0
              ? html`
                  <div class="mv-tile-kpis">
                    ${tileKpis.map((item) => {
                      const ariaText = `${item.label}: ${item.value}`;
                      return this._renderEntityMetric({
                        baseClass: "mv-metric-item mv-kpi-chip mv-tile-kpi-item",
                        icon: item.icon,
                        label: item.label,
                        srLabel: true,
                        value: item.value,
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
    const isSensorControlled = data.available && isSensorControlledMode(data.operation_mode);
    const isStopped = isRoomStopped(effectiveData);
    const isRunning = data.available && !isStopped && headline.mode !== "unknown";
    const restoreValue = clampAirflow(this._lastNonZero, data.max_airflow);
    const powerAriaLabel = isRunning
      ? room.power_off
      : room.power_on_restore.replaceAll("{value}", String(restoreValue));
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
    const actualMismatch = hasInlineWrite
      ? null
      : computeActualMismatchText(data, target, splitMode, headline.mode, isPreviewing);
    const coupledTargetFallback = target.known ? coupledSliderValue(target) : null;
    const supplyDivergence = computeSideMeasuredDivergence(
      data,
      splitMode ? target.supply : (target.supply ?? coupledTargetFallback),
      data.supply_measured,
      headline.mode,
      isPreviewing,
      hasInlineWrite,
    );
    const extractDivergence = computeSideMeasuredDivergence(
      data,
      splitMode ? target.extract : (target.extract ?? coupledTargetFallback),
      data.extract_measured,
      headline.mode,
      isPreviewing,
      hasInlineWrite,
    );
    const canControlAirflow = Boolean(
      _cleanEntityId(data.device_id) ||
        _cleanEntityId(data.entities.supply_level) ||
        _cleanEntityId(data.entities.extract_level),
    );
    const canToggleLink = canControlAirflow || Boolean(_cleanEntityId(data.entities.link_airflow));
    const canTogglePower =
      canControlAirflow &&
      (isStopped || target.known || isSensorControlled || Boolean(data.intensive_active));
    const writeAnnouncement = writeBadge
      ? writeBadge.detail
        ? `${writeBadge.label}: ${writeBadge.detail}`
        : writeBadge.label
      : "";

    return {
      data,
      room,
      common,
      lang,
      layout,
      compact,
      tone: computeRoomCardTone(data),
      fanVisual: computeRoomFanVisual(effectiveData, this._committedTarget !== null),
      modeBadge: computeModeBadge(data, common),
      splitMode,
      target,
      headline,
      writeBadge,
      inlineWriteBadge,
      actualMismatch,
      supplyDivergence,
      extractDivergence,
      isSensorControlled,
      isStopped,
      isRunning,
      powerAriaLabel,
      splitAriaLabel,
      controlsDisabled: !data.available || this._busy || !this._widget.hass,
      canControlAirflow,
      canTogglePower,
      canToggleLink,
      isPending: (data.available && data.level_source === "pending") || this._busy,
      sliderTone: data.available && data.intensive_active ? "intensive" : "balanced",
      showHeader: this._config.show_header !== false,
      showProfileBadge:
        !compact && this._config.show_profile_badge !== false && Boolean(data.profile_label.trim()),
      navPath: this._config.navigation_path,
      kpiMode: resolveRoomKpiMode(this._config),
      isPreviewing,
      isAutoModulated: isSensorControlled && data.level_source === "measured",
      isPreviewingOverride: isSensorControlled && isPreviewing,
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
    if (chrome) return chrome;
    const resolvedData = data as RoomOverviewPayload;

    const view = this._buildRenderView(resolvedData, room, common, lang, err);
    if (view.layout === "tile") {
      return this._renderTileLayout(view);
    }

    return html`
      <ha-card class="mv-room-card tone-${view.tone} ${view.compact ? "is-compact" : ""}">
        ${view.showHeader ? this._renderHeader(view) : nothing}

        <div class="mv-stack">
          ${renderPostLoadErrorBanner(err, common.retry, this._widget.retry)}
          <span class="mv-sr-only" role="status" aria-live="polite">${view.writeAnnouncement}</span>
          ${this._renderAlerts(resolvedData.alerts, resolvedData.name)}
          ${this._renderHero(view)}
          ${this._renderStatusStrip(view)}
          ${this._renderSliders(view)}
          ${this._renderToolbar(view)}
          ${this._renderKpisAndFooter(view)}
        </div>
      </ha-card>
    `;
  }
}
