/**
 * `custom:meltem-room-card` — Native `m³/h` Meltem room ventilation & air-quality card.
 *
 * Supports `full`, `compact`, and flat native-HA `tile` layouts, atomic
 * `meltem_ventilation.set_airflow` writes (coupled or split), keypad quick modes,
 * intensive override, capability-gated sensor control, honest write/readback
 * status, and clickable air-quality KPIs.
 */

import { html, LitElement, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";

import "../../components/airflow_slider.ts";
import "../../components/tooltip.ts";
import { WidgetDataController } from "../../controllers/widget_data.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N } from "../../generated/i18n/common.ts";
import { ROOM_CARD_I18N } from "../../generated/i18n/room.ts";
import type { AlertItemPayload, RoomOverviewPayload } from "../../generated/ws_types.ts";
import { formatPercent, formatTemperature, resolveTemperatureUnit } from "../../shared/format.ts";
import {
  MV_ALERT_STYLES,
  MV_BUTTON_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_SEGMENTED_STYLES,
  MV_STATUS_TONE_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import { showToast } from "../../toast.ts";
import type { HomeAssistant } from "../../types.ts";
import {
  renderCardSkeleton,
  renderEmptyState,
  renderErrorBox,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { cardMeta, resolveCardSize, resolveGridOptions } from "../meta.ts";
import {
  callHaService,
  dispatchMoreInfo,
  navigateToLovelacePath,
  resolveCardLabels,
  resolveCardLang,
  unrefTimer,
} from "../shared.ts";
import {
  airflowToFanPercentage,
  averageMeasuredAirflow,
  buildTileKpis,
  type CommonLabels,
  clampAirflow,
  co2ChipTone,
  computeActualMismatchText,
  computeAirflowHeadline,
  computeModeBadge,
  computeRoomCardTone,
  computeRoomHeaderIcon,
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
  isSensorControlledMode,
  isTransientWriteStatus,
  loadRememberedAirflow,
  type ModeBadgeInfo,
  presetOptionIcon,
  presetOptionLabel,
  type RoomCardConfig,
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
} from "./room-logic.ts";
import { ROOM_CARD_STYLES } from "./room-styles.ts";

const _CONFIRMED_FLASH_MS = 4_000;

function _normalizeTargetRef(raw: unknown): string | undefined {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    return trimmed || undefined;
  }
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return String(raw);
  }
  return undefined;
}

function _isTerminalWriteIssue(status: RoomOverviewPayload["write_status"]): boolean {
  return status === "failed" || status === "mismatch" || status === "unconfirmed";
}

export class MeltemRoomCard extends LitElement {
  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_ALERT_STYLES,
    MV_BUTTON_STYLES,
    MV_SEGMENTED_STYLES,
    MV_CHIP_STYLES,
    MV_STATUS_TONE_STYLES,
    ROOM_CARD_STYLES,
  ];

  static override properties = {
    _config: { state: true },
    _splitOverride: { state: true },
    _previewSupply: { state: true },
    _previewExtract: { state: true },
    _busy: { state: true },
    _showConfirmed: { state: true },
  };

  declare private _config: RoomCardConfig;
  declare private _splitOverride: boolean | null;
  declare private _previewSupply: number | null;
  declare private _previewExtract: number | null;
  declare private _busy: boolean;
  declare private _showConfirmed: boolean;

  private _lastNonZero = DEFAULT_RESTORE_AIRFLOW;
  private _lastNonZeroUnitKey: string | null = null;
  private _lastAirflowLinked: boolean | null = null;
  private _confirmedTimer: ReturnType<typeof setTimeout> | null = null;
  private _awaitingConfirm = false;
  private _awaitingConfirmSince: string | null = null;
  private _actionGen = 0;
  private readonly _widget: WidgetDataController<RoomOverviewPayload>;

  constructor() {
    super();
    this._config = {};
    this._splitOverride = null;
    this._previewSupply = null;
    this._previewExtract = null;
    this._busy = false;
    this._showConfirmed = false;
    this._widget = new WidgetDataController<RoomOverviewPayload>(this, {
      subscribeType: "meltem_ventilation/subscribe_room_overview",
      fallbackType: "meltem_ventilation/room_overview",
      getParams: () => this._wsParams(),
      getWatchKey: () => this._watchKey(),
      onData: (payload) => this._onPayload(payload),
    });
  }

  static getStubConfig(): Record<string, unknown> {
    return cardMeta("meltem-room-card").stubConfig();
  }

  static getConfigForm(): Record<string, unknown> {
    return cardMeta("meltem-room-card").configForm?.() ?? {};
  }

  setConfig(config: RoomCardConfig): void {
    const prevUnit = this._config.unit;
    const prevEntity = this._config.entity;
    const raw = (config || {}) as Record<string, unknown>;
    this._config = {
      ...(config || {}),
      unit: _normalizeTargetRef(raw.unit),
      entity: _normalizeTargetRef(raw.entity),
      navigation_path:
        typeof raw.navigation_path === "string"
          ? raw.navigation_path.trim() || undefined
          : undefined,
      language: typeof raw.language === "string" ? raw.language.trim() || undefined : undefined,
    };
    const targetChanged = this._config.unit !== prevUnit || this._config.entity !== prevEntity;
    if (targetChanged) {
      this._actionGen += 1;
      this._busy = false;
      this._splitOverride = null;
      this._lastAirflowLinked = null;
      this._previewSupply = null;
      this._previewExtract = null;
      this._lastNonZero = DEFAULT_RESTORE_AIRFLOW;
      this._lastNonZeroUnitKey = null;
      this._awaitingConfirm = false;
      this._awaitingConfirmSince = null;
      this._clearConfirmedState();
    }
    this._widget.resetForConfig(targetChanged);
  }

  set hass(hass: HomeAssistant | undefined) {
    this._widget.setHass(hass);
  }

  get hass(): HomeAssistant | undefined {
    return this._widget.hass ?? undefined;
  }

  getCardSize(): number {
    return resolveCardSize(cardMeta("meltem-room-card"), {
      layout: resolveRoomLayout(this._config),
    });
  }

  getGridOptions(): Record<string, unknown> {
    return resolveGridOptions(cardMeta("meltem-room-card"), {
      layout: resolveRoomLayout(this._config),
    });
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._actionGen += 1;
    this._busy = false;
    this._previewSupply = null;
    this._previewExtract = null;
    this._awaitingConfirm = false;
    this._awaitingConfirmSince = null;
    this._clearConfirmedState();
  }

  private _clearConfirmedState(): void {
    if (this._confirmedTimer !== null) {
      clearTimeout(this._confirmedTimer);
      this._confirmedTimer = null;
    }
    this._showConfirmed = false;
  }

  private _wsParams(): Record<string, unknown> {
    const params: Record<string, unknown> = {
      language: resolveCardLang(this._widget.hass, this._config.language),
    };
    if (this._config.unit) {
      params.unit = this._config.unit;
    }
    if (this._config.entity) {
      params.entity_id = this._config.entity;
    }
    return params;
  }

  private _watchKey(): string {
    const states = this._widget.hass?.states;
    const data = this._widget.data;
    if (!states || !data?.found) return "";
    const idSet = new Set<string>();
    for (const id of Object.values(data.entities ?? {})) {
      if (id) idSet.add(id);
    }
    for (const alert of data.alerts) {
      if (alert.entity_id) idSet.add(alert.entity_id);
    }
    return Array.from(idSet)
      .sort()
      .map((id) => `${id}:${states[id]?.state ?? ""}:${states[id]?.last_updated ?? ""}`)
      .join("|");
  }

  private _onPayload(payload: RoomOverviewPayload): void {
    if (!payload.found) return;
    if (this._lastAirflowLinked !== null && payload.airflow_linked !== this._lastAirflowLinked) {
      this._splitOverride = null;
      this._previewSupply = null;
      this._previewExtract = null;
    }
    if (!payload.available) {
      this._previewSupply = null;
      this._previewExtract = null;
    }
    this._lastAirflowLinked = payload.airflow_linked;
    if (payload.unit_key && this._lastNonZeroUnitKey !== payload.unit_key) {
      this._lastNonZeroUnitKey = payload.unit_key;
      this._lastNonZero = loadRememberedAirflow(payload.unit_key, payload.max_airflow);
    }
    const { supply, extract } = effectiveTargetPair(payload);
    const highest = Math.max(supply ?? 0, extract ?? 0);
    if (highest > 0 && !payload.intensive_active) {
      this._lastNonZero = highest;
      saveRememberedAirflow(payload.unit_key, highest, payload.max_airflow);
    }
    if (payload.write_status === "confirmed" && this._awaitingConfirm) {
      const isFresh =
        payload.write_status_at === null ||
        this._awaitingConfirmSince === null ||
        payload.write_status_at !== this._awaitingConfirmSince;
      if (isFresh) {
        this._awaitingConfirm = false;
        this._awaitingConfirmSince = null;
        this._armConfirmedTimer();
      }
    } else if (_isTerminalWriteIssue(payload.write_status)) {
      this._awaitingConfirm = false;
      this._awaitingConfirmSince = null;
    }
  }

  private _armConfirmedTimer(): void {
    if (this._confirmedTimer !== null) {
      clearTimeout(this._confirmedTimer);
    }
    this._showConfirmed = true;
    this._confirmedTimer = setTimeout(() => {
      this._confirmedTimer = null;
      this._showConfirmed = false;
    }, _CONFIRMED_FLASH_MS);
    unrefTimer(this._confirmedTimer);
  }

  private _lang(): string {
    return resolveCardLang(this._widget.hass, this._config.language, this._widget.data?.language);
  }

  private async _runAction(
    action: () => Promise<void>,
    options: { successToast?: string; expectConfirm?: boolean } = {},
  ): Promise<boolean> {
    if (this._busy || !this._widget.hass) return false;
    const expectConfirm = options.expectConfirm !== false;
    const gen = ++this._actionGen;
    const preData = this._widget.data;
    const prevWriteAt = preData?.write_status_at ?? null;
    this._busy = true;
    if (expectConfirm) {
      this._awaitingConfirm = true;
      this._awaitingConfirmSince = prevWriteAt;
    }
    try {
      await action();
      if (gen !== this._actionGen || !this.isConnected) return false;
      if (!this._widget.isSubscribed) {
        await this._widget.refresh();
        if (gen !== this._actionGen || !this.isConnected) return false;
      }
      const postData = this._widget.data;
      const settledWithIssue =
        expectConfirm &&
        postData !== preData &&
        Boolean(postData?.found) &&
        _isTerminalWriteIssue(postData?.write_status ?? null);
      if (settledWithIssue && postData?.write_status) {
        const common = resolveCardLabels(COMMON_UI_I18N, this._lang());
        const statusKey = postData.write_status;
        const fallbackLabel =
          statusKey === "mismatch" || statusKey === "unconfirmed" || statusKey === "failed"
            ? common[statusKey]
            : common.failed;
        showToast(postData.write_status_detail || fallbackLabel, { host: this, kind: "warning" });
      } else if (options.successToast) {
        showToast(options.successToast, { host: this, kind: "info" });
      }
      return true;
    } catch (err: unknown) {
      if (gen !== this._actionGen || !this.isConnected) return false;
      if (expectConfirm) {
        this._awaitingConfirm = false;
        this._awaitingConfirmSince = null;
      }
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
    if (!hass || this._busy) {
      this._previewSupply = null;
      this._previewExtract = null;
      return;
    }
    const clampedSupply = clampAirflow(supply, data.max_airflow);
    const clampedExtract = clampAirflow(extract, data.max_airflow);
    const roomLabels = resolveCardLabels(ROOM_CARD_I18N, this._lang());
    const toastMsg = roomLabels.toast_airflow_sent
      .replaceAll("{supply}", String(clampedSupply))
      .replaceAll("{extract}", String(clampedExtract));

    this._previewSupply = clampedSupply;
    this._previewExtract = clampedExtract;
    try {
      await this._runAction(
        async () => {
          if (data.device_id) {
            await callHaService(
              hass,
              "meltem_ventilation",
              "set_airflow",
              {
                supply_airflow: clampedSupply,
                extract_airflow: clampedExtract,
              },
              { device_id: data.device_id },
            );
            return;
          }
          const supplyEntity = data.entities.supply_level;
          const extractEntity = data.entities.extract_level;
          if (!supplyEntity && !extractEntity) {
            throw new Error(roomLabels.error_no_target_entity);
          }
          const splitFallback = clampedExtract !== clampedSupply;
          if (splitFallback && data.airflow_linked && data.entities.link_airflow) {
            await callHaService(hass, "switch", "turn_off", {
              entity_id: data.entities.link_airflow,
            });
          }
          if (supplyEntity) {
            await callHaService(hass, "fan", "set_percentage", {
              entity_id: supplyEntity,
              percentage: airflowToFanPercentage(clampedSupply, data.max_airflow),
            });
          }
          if (extractEntity && (!data.airflow_linked || splitFallback)) {
            await callHaService(hass, "fan", "set_percentage", {
              entity_id: extractEntity,
              percentage: airflowToFanPercentage(clampedExtract, data.max_airflow),
            });
          }
        },
        { successToast: toastMsg },
      );
    } finally {
      this._previewSupply = null;
      this._previewExtract = null;
    }
  }

  private async _onTogglePower(data: RoomOverviewPayload): Promise<void> {
    if (isRoomStopped(data)) {
      const restore = clampAirflow(this._lastNonZero, data.max_airflow);
      await this._sendAirflow(data, restore, restore);
      return;
    }
    const target = effectiveTargetPair(data);
    if (target.known || isSensorControlledMode(data.operation_mode) || data.intensive_active) {
      await this._sendAirflow(data, 0, 0);
    }
  }

  private async _onSetSplitMode(
    data: RoomOverviewPayload,
    nextSplit: boolean,
    splitNow: boolean,
  ): Promise<void> {
    if (this._busy || nextSplit === splitNow) return;
    const prevOverride = this._splitOverride;
    this._splitOverride = nextSplit;
    const hass = this._widget.hass;
    const linkEntity = data.entities.link_airflow;
    if (!hass || !linkEntity) return;
    const wantLinked = !nextSplit;
    if (data.airflow_linked === wantLinked) return;
    const ok = await this._runAction(
      async () => {
        await callHaService(hass, "switch", wantLinked ? "turn_on" : "turn_off", {
          entity_id: linkEntity,
        });
      },
      { expectConfirm: false },
    );
    if (!ok) {
      this._splitOverride = prevOverride;
    }
  }

  private async _onSelectPreset(data: RoomOverviewPayload, preset: string): Promise<void> {
    const hass = this._widget.hass;
    if (!hass || this._busy) return;
    const stopped = isRoomStopped(data);
    const sensorActive = isSensorControlledMode(data.operation_mode);
    if (data.preset_mode === preset && !stopped && !data.intensive_active && !sensorActive) {
      return;
    }
    const presetEntity = data.entities.preset_mode;
    if (!presetEntity) return;
    const roomLabels = resolveCardLabels(ROOM_CARD_I18N, this._lang());
    await this._runAction(
      async () => {
        await callHaService(hass, "select", "select_option", {
          entity_id: presetEntity,
          option: preset,
        });
      },
      { successToast: roomLabels.toast_preset_sent },
    );
  }

  private async _onToggleIntensive(data: RoomOverviewPayload): Promise<void> {
    const hass = this._widget.hass;
    const intensiveEntity = data.entities.intensive;
    if (!hass || !intensiveEntity) return;
    const turnOn = !data.intensive_active;
    const roomLabels = resolveCardLabels(ROOM_CARD_I18N, this._lang());
    await this._runAction(
      async () => {
        await callHaService(hass, "switch", turnOn ? "turn_on" : "turn_off", {
          entity_id: intensiveEntity,
        });
      },
      { successToast: turnOn ? roomLabels.toast_intensive_on : roomLabels.toast_intensive_off },
    );
  }

  private async _onSelectSensorMode(data: RoomOverviewPayload, option: string): Promise<void> {
    const hass = this._widget.hass;
    const opEntity = data.entities.operation_mode;
    if (!hass || !opEntity) return;
    const targetOption = data.operation_mode === option ? "inactive" : option;
    const roomLabels = resolveCardLabels(ROOM_CARD_I18N, this._lang());
    await this._runAction(
      async () => {
        await callHaService(hass, "select", "select_option", {
          entity_id: opEntity,
          option: targetOption,
        });
      },
      { successToast: roomLabels.toast_mode_sent },
    );
  }

  private _renderHeader(
    data: RoomOverviewPayload,
    common: CommonLabels,
    modeBadge: ModeBadgeInfo,
    headerIcon: string,
    showProfileBadge: boolean,
    navPath: string | undefined,
  ): TemplateResult {
    return html`
      <div class="mv-card-header">
        <div class="mv-room-header-main">
          ${
            navPath
              ? html`
                  <button
                    type="button"
                    class="mv-card-title mv-room-title-btn"
                    @click=${() => navigateToLovelacePath(navPath)}
                  >
                    <ha-icon icon=${headerIcon} aria-hidden="true"></ha-icon>
                    <span class="mv-room-name">${data.name}</span>
                  </button>
                `
              : html`
                  <span class="mv-card-title">
                    <ha-icon icon=${headerIcon} aria-hidden="true"></ha-icon>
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
          <span class="mv-chip ${modeBadge.tone === "neutral" ? "" : `is-${modeBadge.tone}`}">
            <ha-icon icon=${modeBadge.icon} aria-hidden="true"></ha-icon>
            <span>${modeBadge.label}</span>
          </span>
          ${
            navPath
              ? html`
                  <button
                    type="button"
                    class="mv-icon-btn mv-nav-btn"
                    aria-label=${`${data.name}: ${common.open_details}`}
                    @click=${() => navigateToLovelacePath(navPath)}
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

  private _renderHero(
    data: RoomOverviewPayload,
    room: RoomLabels,
    common: CommonLabels,
    headline: RoomHeadline,
    target: EffectiveTargetPair,
    writeBadge: RoomWriteBadge | null,
    splitMode: boolean,
    isStopped: boolean,
    isPreviewing: boolean,
    canControlAirflow: boolean,
    canTogglePower: boolean,
    controlsDisabled: boolean,
    compact: boolean,
  ): TemplateResult {
    const isRunning = !isStopped && headline.mode !== "unknown";
    const restoreValue = clampAirflow(this._lastNonZero, data.max_airflow);
    const powerAriaLabel = isRunning
      ? room.power_off
      : room.power_on_restore.replaceAll("{value}", String(restoreValue));
    const splitAriaLabel =
      headline.mode === "split"
        ? `${common.supply} ${headline.supplyValue ?? "—"} ${common.m3h_unit}, ${common.extract} ${headline.extractValue ?? "—"} ${common.m3h_unit}`
        : undefined;
    const inlineWriteBadge =
      writeBadge && isTransientWriteStatus(data.write_status) ? writeBadge : null;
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
    const actualMismatch = inlineWriteBadge
      ? null
      : computeActualMismatchText(data, target, splitMode, headline.mode, isPreviewing);
    const balanceEntity = data.entities.airflow_balance;
    const balanceFullLabel = headline.balanceDelta
      ? common.balance_delta.replaceAll("{delta}", headline.balanceDelta)
      : "";

    return html`
      <div class="mv-hero-row">
        <div class="mv-hero-readout ${headline.mode === "split" ? "is-split" : ""}">
          ${
            headline.mode === "split"
              ? html`
                  <span class="mv-split-readout">
                    ${splitAriaLabel ? html`<span class="mv-sr-only">${splitAriaLabel}</span>` : nothing}
                    <span class="mv-supply-val" aria-hidden="true">
                      <span>${headline.supplyValue ?? "—"}</span>
                      <span class="mv-supply-arrow">↑</span>
                    </span>
                    <span class="mv-hero-sep" aria-hidden="true">/</span>
                    <span class="mv-extract-val" aria-hidden="true">
                      <span>${headline.extractValue ?? "—"}</span>
                      <span class="mv-extract-arrow">↓</span>
                    </span>
                    <span class="mv-hero-unit" aria-hidden="true">${headline.secondary}</span>
                  </span>
                `
              : html`
                  <span class="mv-hero-primary">
                    <span
                      class="mv-hero-value ${
                        headline.mode === "unavailable" || headline.mode === "unknown"
                          ? "is-muted"
                          : ""
                      } ${headline.mode === "pending_balanced" ? "mv-pending-pulse" : ""}"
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
          ${
            inlineWriteBadge
              ? html`
                  <span
                    class="mv-chip is-compact mv-hero-write-chip ${
                      inlineWriteBadge.tone === "neutral" ? "" : `is-${inlineWriteBadge.tone}`
                    } ${data.write_status === "pending" ? "mv-pending-pulse" : ""}"
                  >
                    <ha-icon icon=${inlineWriteBadge.icon} aria-hidden="true"></ha-icon>
                    <span class="mv-hero-write-label">${inlineWriteBadge.label}</span>
                  </span>
                `
              : nothing
          }
          ${
            showBalanceApply
              ? html`
                  <button
                    type="button"
                    class="mv-chip is-compact is-info mv-balance-apply-btn"
                    aria-label=${room.balance_apply_aria.replaceAll("{value}", String(coupledTarget))}
                    @click=${() => void this._sendAirflow(data, coupledTarget, coupledTarget)}
                  >
                    <ha-icon icon="mdi:scale-balance" aria-hidden="true"></ha-icon>
                    <span>${room.balance_apply.replaceAll("{value}", String(coupledTarget))}</span>
                  </button>
                `
              : nothing
          }
          ${
            showBalanceDelta && headline.balanceDelta
              ? balanceEntity
                ? html`
                    <button
                      type="button"
                      class="mv-chip is-compact mv-balance-chip"
                      aria-label=${balanceFullLabel}
                      @click=${() => dispatchMoreInfo(this, balanceEntity)}
                    >
                      <ha-icon icon="mdi:scale-balance" aria-hidden="true"></ha-icon>
                      <span>${compact ? headline.balanceDelta : balanceFullLabel}</span>
                    </button>
                  `
                : html`
                    <span class="mv-chip is-compact mv-balance-chip">
                      <ha-icon icon="mdi:scale-balance" aria-hidden="true"></ha-icon>
                      ${
                        compact
                          ? html`
                              <span aria-hidden="true">${headline.balanceDelta}</span>
                              <span class="mv-sr-only">${balanceFullLabel}</span>
                            `
                          : html`<span>${balanceFullLabel}</span>`
                      }
                    </span>
                  `
              : nothing
          }
          ${
            actualMismatch
              ? html`
                  <span class="mv-hero-actual">
                    · ${room.measured_actual.replaceAll("{value}", actualMismatch)}
                  </span>
                `
              : nothing
          }
        </div>

        <div class="mv-hero-actions">
          ${
            !compact
              ? html`<mv-tooltip .text=${room.link_tooltip} .label=${room.link_mode_group}></mv-tooltip>`
              : nothing
          }
          <div class="mv-segmented mv-link-toggle" role="group" aria-label=${room.link_mode_group}>
            <button
              type="button"
              class="mv-seg-btn mv-link-seg-btn ${!splitMode ? "is-active" : ""}"
              aria-pressed=${!splitMode ? "true" : "false"}
              aria-label=${room.link_coupled_aria}
              title=${room.link_coupled}
              ?disabled=${controlsDisabled}
              @click=${() => void this._onSetSplitMode(data, false, splitMode)}
            >
              <ha-icon icon="mdi:link-variant" aria-hidden="true"></ha-icon>
            </button>
            <button
              type="button"
              class="mv-seg-btn mv-link-seg-btn ${splitMode ? "is-active" : ""}"
              aria-pressed=${splitMode ? "true" : "false"}
              aria-label=${room.link_split_aria}
              title=${room.link_split}
              ?disabled=${controlsDisabled}
              @click=${() => void this._onSetSplitMode(data, true, splitMode)}
            >
              <ha-icon icon="mdi:link-variant-off" aria-hidden="true"></ha-icon>
            </button>
          </div>

          <button
            type="button"
            class="mv-icon-btn mv-power-btn ${isRunning ? "is-on" : ""}"
            aria-label=${powerAriaLabel}
            ?disabled=${controlsDisabled || !canTogglePower}
            @click=${() => void this._onTogglePower(data)}
          >
            <ha-icon icon="mdi:power" aria-hidden="true"></ha-icon>
          </button>
        </div>
      </div>
    `;
  }

  private _renderStatusStrip(
    data: RoomOverviewPayload,
    room: RoomLabels,
    writeBadge: RoomWriteBadge | null,
    compact: boolean,
    isAutoModulated: boolean,
    isPreviewingOverride: boolean,
  ): TemplateResult | typeof nothing {
    const persistentWriteBadge =
      writeBadge && !isTransientWriteStatus(data.write_status) ? writeBadge : null;
    const showAutoSlot = !compact && isAutoModulated;
    if (!persistentWriteBadge && !showAutoSlot) return nothing;

    return html`
      <div class="mv-status-strip">
        ${
          persistentWriteBadge
            ? html`
                <span
                  class="mv-chip ${
                    persistentWriteBadge.tone === "neutral" ? "" : `is-${persistentWriteBadge.tone}`
                  }"
                >
                  <ha-icon icon=${persistentWriteBadge.icon} aria-hidden="true"></ha-icon>
                  <span>${persistentWriteBadge.label}</span>
                </span>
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
            ? html`
                <span class="mv-chip is-info">
                  <ha-icon
                    icon=${isPreviewingOverride ? "mdi:hand-back-right-outline" : "mdi:fan-auto"}
                    aria-hidden="true"
                  ></ha-icon>
                  <span>
                    ${isPreviewingOverride ? room.manual_override_preview : room.source_measured}
                  </span>
                </span>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderSliders(
    data: RoomOverviewPayload,
    room: RoomLabels,
    common: CommonLabels,
    target: EffectiveTargetPair,
    splitMode: boolean,
    controlsDisabled: boolean,
    canControlAirflow: boolean,
    isPending: boolean,
    isAutoModulated: boolean,
    isSensorControlled: boolean,
    sliderTone: "balanced" | "intensive",
  ): TemplateResult {
    const sliderDisabled = controlsDisabled || !canControlAirflow;
    const singleMeasured = averageMeasuredAirflow(data);
    const overrideHint = isSensorControlled ? room.manual_override_preview : "";

    return html`
      <div class="mv-slider-group ${splitMode ? "is-split" : ""}">
        ${
          splitMode
            ? html`
                <div class="mv-split-slider-row">
                  <span class="mv-split-slider-label is-supply">
                    <ha-icon icon="mdi:arrow-right-circle-outline" aria-hidden="true"></ha-icon>
                    <span>${common.supply}</span>
                  </span>
                  <mv-airflow-slider
                    class="mv-split-slider"
                    .value=${live(this._previewSupply ?? target.supply ?? 0)}
                    .measured=${data.supply_measured}
                    .max=${data.max_airflow}
                    .tone=${"supply"}
                    .disabled=${sliderDisabled || target.extract === null}
                    .pending=${isPending}
                    .autoModulated=${isAutoModulated}
                    .overrideHint=${overrideHint}
                    .showTicks=${false}
                    .label=${`${data.name} ${common.supply}`}
                    .unitLabel=${common.m3h_unit}
                    @airflow-preview=${(ev: CustomEvent<{ value: number }>) => {
                      this._previewSupply = ev.detail.value;
                    }}
                    @airflow-cancel=${() => {
                      this._previewSupply = null;
                    }}
                    @airflow-commit=${(ev: CustomEvent<{ value: number }>) => {
                      if (this._busy || target.extract === null) {
                        ev.preventDefault();
                        this._previewSupply = null;
                        return;
                      }
                      void this._sendAirflow(data, ev.detail.value, target.extract);
                    }}
                  ></mv-airflow-slider>
                  <span class="mv-split-slider-val" aria-hidden="true">
                    ${this._previewSupply ?? target.supply ?? "—"}
                  </span>
                </div>
                <div class="mv-split-slider-row">
                  <span class="mv-split-slider-label is-extract">
                    <ha-icon icon="mdi:arrow-left-circle-outline" aria-hidden="true"></ha-icon>
                    <span>${common.extract}</span>
                  </span>
                  <mv-airflow-slider
                    class="mv-split-slider"
                    .value=${live(this._previewExtract ?? target.extract ?? 0)}
                    .measured=${data.extract_measured}
                    .max=${data.max_airflow}
                    .tone=${"extract"}
                    .disabled=${sliderDisabled || target.supply === null}
                    .pending=${isPending}
                    .autoModulated=${isAutoModulated}
                    .overrideHint=${overrideHint}
                    .showTicks=${true}
                    .label=${`${data.name} ${common.extract}`}
                    .unitLabel=${common.m3h_unit}
                    @airflow-preview=${(ev: CustomEvent<{ value: number }>) => {
                      this._previewExtract = ev.detail.value;
                    }}
                    @airflow-cancel=${() => {
                      this._previewExtract = null;
                    }}
                    @airflow-commit=${(ev: CustomEvent<{ value: number }>) => {
                      if (this._busy || target.supply === null) {
                        ev.preventDefault();
                        this._previewExtract = null;
                        return;
                      }
                      void this._sendAirflow(data, target.supply, ev.detail.value);
                    }}
                  ></mv-airflow-slider>
                  <span class="mv-split-slider-val" aria-hidden="true">
                    ${this._previewExtract ?? target.extract ?? "—"}
                  </span>
                </div>
              `
            : html`
                <mv-airflow-slider
                  class="mv-coupled-slider"
                  .value=${live(this._previewSupply ?? coupledSliderValue(target))}
                  .measured=${singleMeasured}
                  .max=${data.max_airflow}
                  .tone=${sliderTone}
                  .disabled=${sliderDisabled}
                  .pending=${isPending}
                  .autoModulated=${isAutoModulated}
                  .overrideHint=${overrideHint}
                  .showTicks=${true}
                  .label=${`${data.name} ${common.balanced}`}
                  .unitLabel=${common.m3h_unit}
                  @airflow-preview=${(ev: CustomEvent<{ value: number }>) => {
                    this._previewSupply = ev.detail.value;
                    this._previewExtract = ev.detail.value;
                  }}
                  @airflow-cancel=${() => {
                    this._previewSupply = null;
                    this._previewExtract = null;
                  }}
                  @airflow-commit=${(ev: CustomEvent<{ value: number }>) => {
                    if (this._busy) {
                      ev.preventDefault();
                      this._previewSupply = null;
                      this._previewExtract = null;
                      return;
                    }
                    void this._sendAirflow(data, ev.detail.value, ev.detail.value);
                  }}
                ></mv-airflow-slider>
              `
        }
      </div>
    `;
  }

  private _renderSensorControl(
    data: RoomOverviewPayload,
    room: RoomLabels,
    common: CommonLabels,
    controlsDisabled: boolean,
    compact: boolean,
  ): TemplateResult | typeof nothing {
    if (data.sensor_control_options.length === 0) return nothing;
    const isAnySensorActive = isSensorControlledMode(data.operation_mode);
    const tipText = isAnySensorActive
      ? `${room.sensor_tooltip} ${room.sensor_manual_hint}`
      : room.sensor_tooltip;

    if (data.sensor_control_options.length === 1) {
      const onlyOpt = data.sensor_control_options[0];
      const active = data.operation_mode === onlyOpt;
      const optLabel = sensorOptionLabel(onlyOpt, common);
      return html`
        <div class="mv-sensor-row">
          <span class="mv-control-label">
            <span>${compact ? room.sensor_auto_short : common.sensor_control}</span>
            ${
              !compact
                ? html`<mv-tooltip .text=${tipText} .label=${common.sensor_control}></mv-tooltip>`
                : nothing
            }
          </span>
          <button
            type="button"
            class="mv-btn-secondary mv-sensor-toggle ${active ? "is-active" : ""}"
            aria-pressed=${active ? "true" : "false"}
            title=${active ? room.sensor_manual_hint : room.sensor_tooltip}
            ?disabled=${controlsDisabled || !data.entities.operation_mode}
            @click=${() => void this._onSelectSensorMode(data, onlyOpt)}
          >
            <ha-icon icon=${sensorOptionIcon(onlyOpt)} aria-hidden="true"></ha-icon>
            <span>${optLabel}</span>
          </button>
        </div>
      `;
    }

    return html`
      <div class="mv-sensor-row">
        <span class="mv-control-label">
          <span>${compact ? room.sensor_auto_short : common.sensor_control}</span>
          ${
            !compact
              ? html`<mv-tooltip .text=${tipText} .label=${common.sensor_control}></mv-tooltip>`
              : nothing
          }
        </span>
        <div
          class="mv-segmented mv-sensor-segmented"
          role="group"
          aria-label=${common.sensor_control}
        >
          ${data.sensor_control_options.map((opt) => {
            const active = data.operation_mode === opt;
            return html`
              <button
                type="button"
                class="mv-seg-btn ${active ? "is-active" : ""}"
                aria-pressed=${active ? "true" : "false"}
                title=${active ? room.sensor_manual_hint : nothing}
                ?disabled=${controlsDisabled || !data.entities.operation_mode}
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

  private _renderToolbar(
    data: RoomOverviewPayload,
    room: RoomLabels,
    common: CommonLabels,
    isStopped: boolean,
    isSensorControlled: boolean,
    controlsDisabled: boolean,
    compact: boolean,
  ): TemplateResult {
    return html`
      <div class="mv-room-toolbar">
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
                        data.preset_mode === opt &&
                        !isStopped &&
                        !isSensorControlled &&
                        !data.intensive_active;
                      return html`
                        <button
                          type="button"
                          class="mv-seg-btn ${active ? "is-active" : ""}"
                          aria-pressed=${active ? "true" : "false"}
                          ?disabled=${controlsDisabled || !data.entities.preset_mode}
                          @click=${() => void this._onSelectPreset(data, opt)}
                        >
                          <ha-icon icon=${presetOptionIcon(opt)} aria-hidden="true"></ha-icon>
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
                      data.intensive_active ? "is-active" : ""
                    }"
                    aria-pressed=${data.intensive_active ? "true" : "false"}
                    title=${room.intensive_tooltip}
                    ?disabled=${controlsDisabled || !data.entities.intensive}
                    @click=${() => void this._onToggleIntensive(data)}
                  >
                    <ha-icon icon="mdi:fan-plus" aria-hidden="true"></ha-icon>
                    <span>${common.intensive}</span>
                  </button>
                `
              : nothing
          }
        </div>

        ${this._renderSensorControl(data, room, common, controlsDisabled, compact)}
      </div>
    `;
  }

  private _renderAlerts(alerts: readonly AlertItemPayload[]): TemplateResult {
    return html`
      <div
        class="mv-alert-stack ${alerts.length === 0 ? "is-empty" : ""}"
        role="status"
        aria-live="polite"
      >
        ${alerts.map((alert) => {
          const icon =
            alert.severity === "error"
              ? "mdi:alert-circle-outline"
              : alert.severity === "warning"
                ? "mdi:alert-outline"
                : "mdi:information-outline";
          if (alert.entity_id) {
            const entityId = alert.entity_id;
            return html`
              <button
                type="button"
                class="mv-alert-row mv-alert-btn sev-${alert.severity}"
                @click=${() => dispatchMoreInfo(this, entityId)}
              >
                <ha-icon class="mv-alert-row-icon" icon=${icon} aria-hidden="true"></ha-icon>
                <span class="mv-alert-row-text">
                  <span class="mv-alert-row-title">${alert.title}</span>
                  <span class="mv-alert-row-detail">${alert.detail}</span>
                </span>
              </button>
            `;
          }
          return html`
            <div class="mv-alert-row sev-${alert.severity}">
              <ha-icon class="mv-alert-row-icon" icon=${icon} aria-hidden="true"></ha-icon>
              <div class="mv-alert-row-text">
                <span class="mv-alert-row-title">${alert.title}</span>
                <span class="mv-alert-row-detail">${alert.detail}</span>
              </div>
            </div>
          `;
        })}
      </div>
    `;
  }

  private _renderMetricItem(
    icon: string,
    label: string,
    value: string,
    entityId: string | undefined,
    tone: "neutral" | "ok" | "warn" | "error" | "info" = "neutral",
  ): TemplateResult {
    const toneClass = tone === "neutral" ? "" : `is-${tone}`;
    if (entityId) {
      return html`
        <button
          type="button"
          class="mv-metric-item mv-kpi-chip ${toneClass}"
          @click=${() => dispatchMoreInfo(this, entityId)}
        >
          <ha-icon icon=${icon} aria-hidden="true"></ha-icon>
          ${label ? html`<span class="mv-kpi-chip-label">${label}</span>` : nothing}
          <span class="mv-kpi-chip-val">${value}</span>
        </button>
      `;
    }
    return html`
      <span class="mv-metric-item mv-kpi-chip ${toneClass}">
        <ha-icon icon=${icon} aria-hidden="true"></ha-icon>
        ${label ? html`<span class="mv-kpi-chip-label">${label}</span>` : nothing}
        <span class="mv-kpi-chip-val">${value}</span>
      </span>
    `;
  }

  private _renderKpiChip(
    icon: string,
    label: string,
    value: string,
    entityId: string | undefined,
    tone: "neutral" | "ok" | "warn" | "error" | "info" = "neutral",
    title?: string,
  ): TemplateResult {
    const toneClass = tone === "neutral" ? "" : `is-${tone}`;
    if (entityId) {
      return html`
        <button
          type="button"
          class="mv-chip mv-kpi-chip ${toneClass}"
          title=${title ?? nothing}
          @click=${() => dispatchMoreInfo(this, entityId)}
        >
          <ha-icon icon=${icon} aria-hidden="true"></ha-icon>
          ${label ? html`<span class="mv-kpi-chip-label">${label}</span>` : nothing}
          ${value ? html`<span class="mv-kpi-chip-val">${value}</span>` : nothing}
        </button>
      `;
    }
    return html`
      <span class="mv-chip mv-kpi-chip ${toneClass}" title=${title ?? nothing}>
        <ha-icon icon=${icon} aria-hidden="true"></ha-icon>
        ${label ? html`<span class="mv-kpi-chip-label">${label}</span>` : nothing}
        ${value ? html`<span class="mv-kpi-chip-val">${value}</span>` : nothing}
      </span>
    `;
  }

  private _renderKpisAndFooter(
    data: RoomOverviewPayload,
    room: RoomLabels,
    common: CommonLabels,
    kpiMode: RoomKpiMode,
  ): TemplateResult | typeof nothing {
    const lang = this._lang();
    const compact = this._config.layout === "compact";
    const showCoreClimate = kpiMode === "all" || kpiMode === "overview";
    const showHrvKpis = kpiMode === "all";
    const showAqKpis = kpiMode === "all" || kpiMode === "overview" || kpiMode === "air_quality";
    const metrics: TemplateResult[] = [];
    const callouts: TemplateResult[] = [];

    if (showCoreClimate && data.extract_air_temperature !== null) {
      metrics.push(
        this._renderMetricItem(
          "mdi:home-thermometer-outline",
          common.room,
          formatTemperature(
            data.extract_air_temperature,
            1,
            lang,
            resolveTemperatureUnit(this._widget.hass, data.entities.extract_air_temperature),
          ),
          data.entities.extract_air_temperature,
        ),
      );
    }

    if (showHrvKpis && data.supply_air_temperature !== null) {
      metrics.push(
        this._renderMetricItem(
          "mdi:thermometer-lines",
          common.supply,
          formatTemperature(
            data.supply_air_temperature,
            1,
            lang,
            resolveTemperatureUnit(this._widget.hass, data.entities.supply_air_temperature),
          ),
          data.entities.supply_air_temperature,
        ),
      );
    }

    if (showCoreClimate && data.supports_humidity && data.humidity_extract_air !== null) {
      metrics.push(
        this._renderMetricItem(
          "mdi:water-percent",
          common.humidity,
          formatPercent(data.humidity_extract_air, 0, lang),
          data.entities.humidity_extract_air,
        ),
      );
    }

    if (showAqKpis && data.supports_co2 && data.co2_extract_air !== null) {
      metrics.push(
        this._renderMetricItem(
          "mdi:molecule-co2",
          common.co2,
          `${data.co2_extract_air}\u00a0ppm`,
          data.entities.co2_extract_air,
          co2ChipTone(data.co2_extract_air),
        ),
      );
    }

    const useSupplyVoc = data.voc_supply_air !== null;
    const vocVal = useSupplyVoc ? data.voc_supply_air : data.voc_extract_air;
    const vocEnt = useSupplyVoc ? data.entities.voc_supply_air : data.entities.voc_extract_air;
    if (showAqKpis && data.supports_voc && vocVal !== null) {
      metrics.push(
        this._renderMetricItem("mdi:air-purifier", common.voc, `${vocVal}\u00a0ppm`, vocEnt),
      );
    }

    if (showHrvKpis && data.heat_recovery_efficiency !== null) {
      metrics.push(
        this._renderMetricItem(
          "mdi:swap-horizontal-circle-outline",
          common.hrv,
          formatPercent(data.heat_recovery_efficiency, 0, lang),
          data.entities.heat_recovery_efficiency,
          data.heat_recovery_efficiency >= 75 ? "ok" : "neutral",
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
      if (compact) {
        metrics.push(html`
          <span class="mv-dehum-wrap">
            ${this._renderMetricItem(
              "mdi:water-minus-outline",
              "",
              common.dehumidify_possible,
              data.entities.dehumidification_possible,
              "ok",
            )}
            <mv-tooltip .text=${tipText} .label=${common.dehumidify_possible}></mv-tooltip>
          </span>
        `);
      } else {
        callouts.push(html`
          <span class="mv-dehum-wrap">
            ${this._renderKpiChip(
              "mdi:water-minus-outline",
              "",
              common.dehumidify_possible,
              data.entities.dehumidification_possible,
              "ok",
            )}
            <mv-tooltip .text=${tipText} .label=${common.dehumidify_possible}></mv-tooltip>
          </span>
        `);
      }
    }

    const filterTone = filterChipTone(data.days_until_filter_change, data.filter_change_due);
    const hasFilter = data.days_until_filter_change !== null || data.filter_change_due === true;
    const filterLabel = data.filter_change_due
      ? room.filter_due
      : common.filter_days.replaceAll("{days}", String(data.days_until_filter_change ?? 0));
    const filterEntity = data.entities.days_until_filter_change ?? data.entities.filter_change_due;

    if (compact && hasFilter && filterTone !== "neutral") {
      metrics.push(
        this._renderMetricItem("mdi:air-filter", "", filterLabel, filterEntity, filterTone),
      );
    }

    const hasOutdoor = showHrvKpis && data.outdoor_air_temperature !== null;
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
    const footerSection = showStandaloneFooter
      ? html`
          <div class="mv-card-footer">
            ${
              hasFilter
                ? this._renderKpiChip("mdi:air-filter", "", filterLabel, filterEntity, filterTone)
                : html`<span></span>`
            }
            ${
              hasOutdoor && data.outdoor_air_temperature !== null
                ? this._renderKpiChip(
                    "mdi:thermometer",
                    room.kpi_outdoor_temp,
                    formatTemperature(
                      data.outdoor_air_temperature,
                      1,
                      lang,
                      resolveTemperatureUnit(
                        this._widget.hass,
                        data.entities.outdoor_air_temperature,
                      ),
                    ),
                    data.entities.outdoor_air_temperature,
                  )
                : nothing
            }
          </div>
        `
      : nothing;

    if (kpiSection === nothing && footerSection === nothing) return nothing;
    return html`${kpiSection}${footerSection}`;
  }

  private _renderTileLayout(
    data: RoomOverviewPayload,
    room: RoomLabels,
    common: CommonLabels,
    lang: string,
    tone: string,
    headerIcon: string,
    modeBadge: ModeBadgeInfo,
    headline: RoomHeadline,
    target: EffectiveTargetPair,
    writeBadge: RoomWriteBadge | null,
    isStopped: boolean,
    isPreviewing: boolean,
    isPending: boolean,
    isAutoModulated: boolean,
    isSensorControlled: boolean,
    canControlAirflow: boolean,
    canTogglePower: boolean,
    controlsDisabled: boolean,
    sliderTone: "balanced" | "intensive",
    showHeader: boolean,
    navPath: string | undefined,
    kpiMode: RoomKpiMode,
    err: string | null,
    writeAnnouncement: string,
  ): TemplateResult {
    const isRunning = !isStopped && headline.mode !== "unknown";
    const restoreValue = clampAirflow(this._lastNonZero, data.max_airflow);
    const powerAriaLabel = isRunning
      ? room.power_off
      : room.power_on_restore.replaceAll("{value}", String(restoreValue));
    const inlineWriteBadge =
      writeBadge && isTransientWriteStatus(data.write_status) ? writeBadge : null;
    const actualMismatch = inlineWriteBadge
      ? null
      : computeActualMismatchText(data, target, false, headline.mode, isPreviewing);
    const tileAlert = computeTileAlert(data, room, common, writeBadge);
    const tileKpis = buildTileKpis(
      data,
      common,
      kpiMode,
      lang,
      resolveTemperatureUnit(this._widget.hass, data.entities.extract_air_temperature),
    );
    const splitAriaLabel =
      headline.mode === "split"
        ? `${common.supply} ${headline.supplyValue ?? "—"} ${common.m3h_unit}, ${common.extract} ${headline.extractValue ?? "—"} ${common.m3h_unit}`
        : undefined;
    const moreInfoEntity =
      data.entities.supply_level ??
      data.entities.extract_level ??
      data.entities.operation_mode ??
      data.entities.connectivity;
    const canOpenMain = Boolean(navPath || moreInfoEntity);
    const onMainClick = () => {
      if (navPath) {
        navigateToLovelacePath(navPath);
      } else if (moreInfoEntity) {
        dispatchMoreInfo(this, moreInfoEntity);
      }
    };
    const showModeChip = inlineWriteBadge === null && data.available;
    const sliderDisabled = controlsDisabled || !canControlAirflow;
    const singleMeasured = averageMeasuredAirflow(data);
    const overrideHint = isSensorControlled ? room.manual_override_preview : "";

    const subRow = html`
      <span class="mv-tile-sub">
        ${
          headline.mode === "split"
            ? html`
                <span class="mv-tile-flow is-split">
                  <span class="mv-sr-only">${splitAriaLabel}</span>
                  <span class="mv-tile-split-num" aria-hidden="true">
                    <span>${headline.supplyValue ?? "—"}</span>
                    <span class="mv-supply-arrow">↑</span>
                  </span>
                  <span class="mv-tile-split-sep" aria-hidden="true">/</span>
                  <span class="mv-tile-split-num" aria-hidden="true">
                    <span>${headline.extractValue ?? "—"}</span>
                    <span class="mv-extract-arrow">↓</span>
                  </span>
                  ${
                    headline.secondary
                      ? html`<span class="mv-tile-unit" aria-hidden="true">${headline.secondary}</span>`
                      : nothing
                  }
                </span>
              `
            : html`
                <span
                  class="mv-tile-flow ${
                    headline.mode === "unavailable" || headline.mode === "unknown" ? "is-muted" : ""
                  } ${headline.mode === "pending_balanced" ? "mv-pending-pulse" : ""}"
                >
                  <span>${headline.primary}</span>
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
            ? html`
                <span
                  class="mv-chip is-compact mv-tile-mode-chip is-write ${
                    inlineWriteBadge.tone === "neutral" ? "" : `is-${inlineWriteBadge.tone}`
                  } ${data.write_status === "pending" ? "mv-pending-pulse" : ""}"
                >
                  <ha-icon icon=${inlineWriteBadge.icon} aria-hidden="true"></ha-icon>
                  <span class="mv-tile-mode-label">${inlineWriteBadge.label}</span>
                </span>
              `
            : showModeChip
              ? html`
                  <span
                    class="mv-chip is-compact mv-tile-mode-chip ${
                      modeBadge.tone === "neutral" ? "" : `is-${modeBadge.tone}`
                    }"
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
                <ha-icon icon=${headerIcon}></ha-icon>
              </span>
              <span class="mv-tile-info">
                <span class="mv-tile-name">${data.name}</span>
                ${subRow}
              </span>
            `
          : html`<span class="mv-tile-info">${subRow}</span>`
      }
    `;

    const alertAriaLabel = tileAlert
      ? tileAlert.count > 1
        ? `${tileAlert.count}: ${tileAlert.label}`
        : tileAlert.label
      : "";
    const alertCanClick = Boolean(tileAlert && (tileAlert.entityId || navPath));
    const onAlertClick = () => {
      if (!tileAlert) return;
      if (tileAlert.entityId) {
        dispatchMoreInfo(this, tileAlert.entityId);
      } else if (navPath) {
        navigateToLovelacePath(navPath);
      }
    };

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
                          <ha-icon icon=${tileAlert.icon} aria-hidden="true"></ha-icon>
                          ${
                            tileAlert.count > 1
                              ? html`<span class="mv-tile-alert-count">${tileAlert.count}</span>`
                              : nothing
                          }
                        </button>
                      `
                    : html`
                        <span
                          class="mv-tile-alert is-${tileAlert.severity}"
                          role="img"
                          aria-label=${alertAriaLabel}
                          title=${tileAlert.label}
                        >
                          <ha-icon icon=${tileAlert.icon} aria-hidden="true"></ha-icon>
                          ${
                            tileAlert.count > 1
                              ? html`<span class="mv-tile-alert-count">${tileAlert.count}</span>`
                              : nothing
                          }
                        </span>
                      `
                  : nothing
              }

              <button
                type="button"
                class="mv-icon-btn mv-power-btn mv-tile-power ${isRunning ? "is-on" : ""}"
                aria-label=${powerAriaLabel}
                ?disabled=${controlsDisabled || !canTogglePower}
                @click=${() => void this._onTogglePower(data)}
              >
                <ha-icon icon="mdi:power" aria-hidden="true"></ha-icon>
              </button>
            </div>
          </div>

          <mv-airflow-slider
            class="mv-tile-slider"
            .value=${live(this._previewSupply ?? coupledSliderValue(target))}
            .measured=${singleMeasured}
            .max=${data.max_airflow}
            .tone=${sliderTone}
            .disabled=${sliderDisabled}
            .pending=${isPending}
            .autoModulated=${isAutoModulated}
            .overrideHint=${overrideHint}
            .showTicks=${false}
            .label=${`${data.name} ${common.balanced}`}
            .unitLabel=${common.m3h_unit}
            @airflow-preview=${(ev: CustomEvent<{ value: number }>) => {
              this._previewSupply = ev.detail.value;
              this._previewExtract = ev.detail.value;
            }}
            @airflow-cancel=${() => {
              this._previewSupply = null;
              this._previewExtract = null;
            }}
            @airflow-commit=${(ev: CustomEvent<{ value: number }>) => {
              if (this._busy) {
                ev.preventDefault();
                this._previewSupply = null;
                this._previewExtract = null;
                return;
              }
              void this._sendAirflow(data, ev.detail.value, ev.detail.value);
            }}
          ></mv-airflow-slider>

          ${
            tileKpis.length > 0
              ? html`
                  <div class="mv-tile-kpis">
                    ${tileKpis.map((item) => {
                      const toneClass = item.tone === "neutral" ? "" : `is-${item.tone}`;
                      const ariaText = `${item.label}: ${item.value}`;
                      if (item.entityId) {
                        const entityId = item.entityId;
                        return html`
                          <button
                            type="button"
                            class="mv-metric-item mv-kpi-chip mv-tile-kpi-item ${toneClass}"
                            aria-label=${ariaText}
                            title=${ariaText}
                            @click=${() => dispatchMoreInfo(this, entityId)}
                          >
                            <ha-icon icon=${item.icon} aria-hidden="true"></ha-icon>
                            <span class="mv-kpi-chip-val">${item.value}</span>
                          </button>
                        `;
                      }
                      return html`
                        <span
                          class="mv-metric-item mv-kpi-chip mv-tile-kpi-item ${toneClass}"
                          title=${ariaText}
                        >
                          <ha-icon icon=${item.icon} aria-hidden="true"></ha-icon>
                          <span class="mv-sr-only">${item.label}: </span>
                          <span class="mv-kpi-chip-val">${item.value}</span>
                        </span>
                      `;
                    })}
                  </div>
                `
              : nothing
          }
        </div>
      </ha-card>
    `;
  }

  protected override render(): TemplateResult {
    const lang = this._lang();
    const common = resolveCardLabels(COMMON_UI_I18N, lang);
    const room = resolveCardLabels(ROOM_CARD_I18N, lang);
    const err = this._widget.error;
    const data = this._widget.data;

    if (err && !data) {
      return html`
        <ha-card class="is-chrome-state">
          ${renderErrorBox(err, common.retry, this._widget.retry)}
        </ha-card>
      `;
    }

    if (!data) {
      return html`
        <ha-card class="is-chrome-state" aria-busy="true" aria-label=${common.loading}>
          ${renderCardSkeleton(
            resolveRoomLayout(this._config) === "tile" ? [24, 30] : [20, 40, 28],
            common.loading,
          )}
        </ha-card>
      `;
    }

    if (!data.found) {
      return html`
        <ha-card class="is-chrome-state">
          ${renderEmptyState(common.unit_not_found, "mdi:air-filter")}
        </ha-card>
      `;
    }

    const layout = resolveRoomLayout(this._config);
    const isTile = layout === "tile";
    const compact = layout === "compact";
    const showHeader = this._config.show_header !== false;
    const showProfileBadge = !compact && this._config.show_profile_badge !== false;
    const tone = computeRoomCardTone(data);
    const headerIcon = computeRoomHeaderIcon(data);
    const modeBadge = computeModeBadge(data, room, common);
    const splitMode = isTile ? false : resolveSplitMode(data, this._splitOverride);
    const target = effectiveTargetPair(data);
    const headline = computeAirflowHeadline(
      data,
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
    const isSensorControlled = isSensorControlledMode(data.operation_mode);
    const isStopped = isRoomStopped(data);
    const controlsDisabled = !data.available || this._busy;
    const canControlAirflow = Boolean(
      data.device_id || data.entities.supply_level || data.entities.extract_level,
    );
    const canTogglePower =
      canControlAirflow &&
      (isStopped || target.known || isSensorControlled || Boolean(data.intensive_active));
    const isPending = data.level_source === "pending" || this._busy;
    const sliderTone = data.intensive_active ? "intensive" : "balanced";
    const navPath = this._config.navigation_path?.trim();
    const kpiMode = resolveRoomKpiMode(this._config);
    const isPreviewing = this._previewSupply !== null || this._previewExtract !== null;
    const isAutoModulated = isSensorControlled && data.level_source === "measured";
    const isPreviewingOverride = isSensorControlled && isPreviewing;
    const writeAnnouncement = writeBadge
      ? writeBadge.detail
        ? `${writeBadge.label}: ${writeBadge.detail}`
        : writeBadge.label
      : "";

    if (isTile) {
      return this._renderTileLayout(
        data,
        room,
        common,
        lang,
        tone,
        headerIcon,
        modeBadge,
        headline,
        target,
        writeBadge,
        isStopped,
        isPreviewing,
        isPending,
        isAutoModulated,
        isSensorControlled,
        canControlAirflow,
        canTogglePower,
        controlsDisabled,
        sliderTone,
        showHeader,
        navPath,
        kpiMode,
        err,
        writeAnnouncement,
      );
    }

    return html`
      <ha-card class="mv-room-card tone-${tone} ${compact ? "is-compact" : ""}">
        ${
          showHeader
            ? this._renderHeader(data, common, modeBadge, headerIcon, showProfileBadge, navPath)
            : nothing
        }

        <div class="mv-stack">
          ${renderPostLoadErrorBanner(err, common.retry, this._widget.retry)}
          <span class="mv-sr-only" role="status" aria-live="polite">${writeAnnouncement}</span>
          ${this._renderAlerts(data.alerts)}
          ${this._renderHero(
            data,
            room,
            common,
            headline,
            target,
            writeBadge,
            splitMode,
            isStopped,
            isPreviewing,
            canControlAirflow,
            canTogglePower,
            controlsDisabled,
            compact,
          )}
          ${this._renderStatusStrip(
            data,
            room,
            writeBadge,
            compact,
            isAutoModulated,
            isPreviewingOverride,
          )}
          ${this._renderSliders(
            data,
            room,
            common,
            target,
            splitMode,
            controlsDisabled,
            canControlAirflow,
            isPending,
            isAutoModulated,
            isSensorControlled,
            sliderTone,
          )}
          ${this._renderToolbar(
            data,
            room,
            common,
            isStopped,
            isSensorControlled,
            controlsDisabled,
            compact,
          )}
          ${this._renderKpisAndFooter(data, room, common, kpiMode)}
        </div>
      </ha-card>
    `;
  }
}
