/**
 * Lazy-loaded native `<dialog>` 4-step offline RF unit pairing wizard (`<mv-pairing-dialog>`).
 *
 * Uses a single persistent native `<dialog>` inside Shadow DOM (`showModal()`) so
 * keyboard focus containment, top-layer stacking, and inert background behavior
 * remain intact across all four steps without custom focus-trap hacks.
 */

import { css, html, LitElement, nothing, type TemplateResult } from "lit";
import {
  chipToneClass,
  renderAlertRow,
  renderDismissibleErrorBox,
  renderLiveRegion,
} from "../cards/chrome.ts";
import { tCard } from "../cards/shared.ts";
import {
  isPairingActive,
  type ParsedPairingCodeResult,
  pairingCodeErrorLabelKey,
  pairingCountdown,
  pairingErrorMessage,
  pairingFailureKey,
  pairingProfileOptions,
  pairingStatusLabelKey,
  pairingStatusTone,
  parsePairingCode,
} from "../cards/system_health/system-health-logic.ts";
import { IntervalController } from "../controllers/interval.ts";
import { extractHaErrorMessage } from "../errors.ts";
import { COMMON_UI_I18N, type CommonUiI18nKey } from "../generated/i18n/common.ts";
import {
  SYSTEM_HEALTH_CARD_I18N,
  type SystemHealthCardI18nKey,
} from "../generated/i18n/system_health.ts";
import type {
  GatewayPairingPayload,
  PairingModeKind,
  PairingSeriesKind,
} from "../generated/ws_types.ts";
import { defineElementOnce } from "../registry.ts";
import { formatInteger } from "../shared/format.ts";
import {
  MV_ALERT_STYLES,
  MV_BUTTON_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_SEGMENTED_STYLES,
  MV_SELECT_STYLES,
  MV_TOKENS,
} from "../styles/tokens.ts";
import { showToast } from "../toast.ts";
import type { HomeAssistant } from "../types.ts";

const _WS_START_PAIRING = "meltem_ventilation/start_unit_pairing";
const _WS_CANCEL_PAIRING = "meltem_ventilation/cancel_unit_pairing";
const _WS_COMPLETE_PAIRING = "meltem_ventilation/complete_unit_pairing";
const _WS_UNBIND_UNIT = "meltem_ventilation/unbind_unit";

const _COUNTDOWN_TICK_MS = 1000;

type WizardStep = 1 | 2 | 3 | 4;

const _STEP_KEYS: readonly SystemHealthCardI18nKey[] = [
  "pairing_step_1",
  "pairing_step_2",
  "pairing_step_3",
  "pairing_step_4",
];

export interface PairingCompletedEventDetail {
  readonly unitKey: string;
  readonly slave: number;
  readonly name: string;
  readonly reloading: boolean;
}

const PAIRING_DIALOG_STYLES = css`
  :host {
    display: contents;
  }

  dialog.mv-pd-dialog {
    padding: 0;
    border: none;
    background: transparent;
    color: var(--primary-text-color, #212121);
    max-width: min(520px, calc(100vw - 24px));
    max-height: calc(100dvh - 24px);
    width: min(520px, calc(100vw - 24px));
    overflow: auto;
    border-radius: var(--mv-radius-l);
    box-shadow: var(--mv-shadow-popover);
  }

  dialog.mv-pd-dialog[open] {
    display: flex;
    flex-direction: column;
  }

  dialog.mv-pd-dialog:modal {
    overscroll-behavior: contain;
  }

  dialog.mv-pd-dialog::backdrop {
    background: rgba(0, 0, 0, 0.52);
    backdrop-filter: blur(2px);
    overflow: hidden;
    overscroll-behavior: contain;
  }

  .mv-pd-surface {
    box-sizing: border-box;
    container-type: inline-size;
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 18px;
    border-radius: var(--mv-radius-l);
    background: var(--mv-surface-card);
    color: var(--primary-text-color, #212121);
    border: 1px solid var(--mv-border-strong);
    min-width: 0;
  }

  .mv-pd-header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
    min-width: 0;
  }

  .mv-pd-title-wrap {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
    flex: 1 1 auto;
  }

  .mv-pd-title {
    margin: 0;
    font-size: var(--mv-font-l);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
    overflow-wrap: anywhere;
  }

  .mv-pd-close-btn {
    flex-shrink: 0;
    min-width: 36px;
    min-height: 36px;
  }

  .mv-pd-stepper-wrap {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }

  .mv-pd-step-compact {
    display: none;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
  }

  .mv-pd-step-bars {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 4px;
    flex: 1 1 80px;
  }

  .mv-pd-step-bar {
    box-sizing: border-box;
    height: 4px;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-recessed);
  }

  .mv-pd-step-bar.is-active {
    background: var(--mv-primary-accent);
  }

  .mv-pd-step-bar.is-done {
    background: var(--mv-recovery-accent);
  }

  .mv-pd-stepper {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 6px;
    list-style: none;
    margin: 0;
    padding: 0;
    min-width: 0;
  }

  .mv-pd-step {
    box-sizing: border-box;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    text-align: center;
    min-width: 0;
    padding: 6px 6px;
    border-radius: var(--mv-radius-s);
    border: 1px solid var(--mv-divider);
    background: var(--mv-surface-tonal);
    color: var(--primary-text-color, #212121);
    font-size: var(--mv-font-xs);
    font-weight: 500;
    line-height: 1.25;
    overflow-wrap: anywhere;
  }

  .mv-pd-step-check {
    --mdc-icon-size: 14px;
    flex-shrink: 0;
  }

  .mv-pd-step.is-active {
    border-color: var(--mv-primary-accent);
    background: var(--mv-active-fill);
    font-weight: 600;
  }

  .mv-pd-step.is-done {
    border-color: var(--mv-recovery-accent);
    background: var(--mv-tint-ok);
  }

  @container (max-width: 380px) {
    .mv-pd-step-compact {
      display: flex;
    }

    .mv-pd-stepper {
      display: none;
    }
  }

  .mv-pd-body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
  }

  .mv-pd-field {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
  }

  .mv-pd-label {
    font-size: var(--mv-font-xs);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color, #212121);
  }

  .mv-pd-hint {
    margin: 0;
    font-size: var(--mv-font-xs);
    line-height: var(--mv-lh-normal);
    color: var(--mv-subtle-muted);
    overflow-wrap: anywhere;
  }

  .mv-pd-input {
    box-sizing: border-box;
    width: 100%;
    min-height: 40px;
    padding: 8px 10px;
    border-radius: var(--mv-radius-s);
    border: 1px solid var(--mv-control-border);
    background: var(--mv-surface-card);
    color: var(--primary-text-color, #212121);
    font: inherit;
    font-size: max(1rem, var(--mv-font-s));
    line-height: 1.3;
  }

  .mv-pd-input.is-code {
    font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  }

  .mv-pd-input[aria-invalid="true"] {
    border-color: var(--mv-error-accent);
  }

  .mv-pd-select {
    width: 100%;
    min-height: 40px;
    font-size: max(1rem, var(--mv-font-s));
  }

  .mv-pd-mode-group {
    width: 100%;
  }

  .mv-pd-mode-group .mv-seg-btn {
    flex: 1 1 0;
    min-height: 36px;
  }

  .mv-pd-advanced-btn {
    align-self: flex-start;
  }

  .mv-pd-advanced-panel {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 10px 12px;
    border-radius: var(--mv-radius-s);
    background: var(--mv-surface-tonal);
  }

  .mv-pd-chevron {
    transition: transform var(--mv-dur-normal) var(--mv-ease-standard);
  }

  .mv-pd-chevron.is-open {
    transform: rotate(180deg);
  }

  .mv-pd-instructions {
    margin: 0;
    padding-inline-start: 20px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    font-size: var(--mv-font-s);
    line-height: var(--mv-lh-normal);
    color: var(--primary-text-color, #212121);
  }

  .mv-pd-subheading {
    margin: 0;
    font-size: var(--mv-font-m);
    font-weight: 600;
    line-height: var(--mv-lh-tight);
    color: var(--primary-text-color, #212121);
  }

  .mv-pd-status-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
  }

  .mv-pd-countdown {
    font-size: var(--mv-font-s);
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    color: var(--primary-text-color, #212121);
  }

  .mv-pd-chip-row {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  progress {
    --mv-pd-indet-size: 30%;
    --mv-pd-indet-dur: 1.5s;
    appearance: none;
    display: block;
    width: 100%;
    height: 8px;
    border: 0 solid;
    border-radius: var(--mv-radius-pill);
    background: var(--mv-surface-recessed);
    overflow: clip;
    container-type: inline-size;
  }

  progress:indeterminate {
    --mv-pd-progress-anim: mv-pd-indeterminate var(--mv-pd-indet-dur) infinite linear;
  }

  progress:dir(rtl):indeterminate,
  :host(:dir(rtl)) progress:indeterminate {
    --mv-pd-progress-anim: mv-pd-indeterminate var(--mv-pd-indet-dur) infinite linear reverse;
  }

  progress::-webkit-progress-bar {
    background: transparent;
  }

  progress::-webkit-progress-value {
    background: var(--mv-primary-accent);
    border-radius: var(--mv-radius-pill);
    transition: inline-size 0.3s;
    animation: var(--mv-pd-progress-anim, none);
  }

  progress::-moz-progress-bar {
    background: var(--mv-primary-accent);
    border-radius: var(--mv-radius-pill);
    transition: inline-size 0.3s;
    animation: var(--mv-pd-progress-anim, none);
  }

  @keyframes mv-pd-indeterminate {
    from,
    to {
      inline-size: var(--mv-pd-indet-size);
      margin-right: auto;
    }
    from {
      translate: -100%;
    }
    to {
      translate: 100cqi;
    }
  }

  .mv-pd-actions {
    display: flex;
    align-items: center;
    justify-content: flex-end;
    flex-wrap: wrap;
    gap: 8px;
    padding-block-start: 6px;
    border-block-start: 1px solid var(--mv-divider);
  }

  .mv-pd-actions-split {
    justify-content: space-between;
  }

  :host(:dir(rtl)) ha-icon[icon="mdi:arrow-right"],
  :host(:dir(rtl)) ha-icon[icon="mdi:arrow-left"] {
    transform: scaleX(-1);
  }

  @media (pointer: coarse) {
    .mv-pd-input,
    .mv-pd-select {
      min-height: 44px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .mv-pd-chevron {
      transition: none;
    }

    progress {
      --mv-pd-indet-dur: 10s;
    }

    progress::-webkit-progress-value {
      transition: none;
    }

    progress::-moz-progress-bar {
      transition: none;
    }
  }

  @media (forced-colors: active) {
    .mv-pd-surface {
      background: Canvas;
      color: CanvasText;
      border: 2px solid CanvasText;
    }

    .mv-pd-step {
      border: 1px dashed CanvasText;
      background: Canvas;
      color: CanvasText;
    }

    .mv-pd-step.is-done {
      border: 2px solid CanvasText;
      background: Canvas;
      color: CanvasText;
      font-weight: 600;
    }

    .mv-pd-step.is-active {
      border: 2px solid Highlight;
      background: Highlight;
      color: HighlightText;
    }

    .mv-pd-step-bar {
      height: 6px;
      border: 1px solid CanvasText;
      background: Canvas;
    }

    .mv-pd-step-bar.is-done,
    .mv-pd-step-bar.is-active {
      border-color: Highlight;
      background: Highlight;
    }

    .mv-pd-input {
      background: Canvas;
      color: CanvasText;
      border-color: ButtonBorder;
    }

    progress {
      background: Canvas;
      border: 1px solid CanvasText;
    }

    progress::-webkit-progress-value {
      background: Highlight;
    }

    progress::-moz-progress-bar {
      background: Highlight;
    }
  }
`;

export class MeltemPairingDialog extends LitElement {
  static override styles = [
    MV_TOKENS,
    MV_ALERT_STYLES,
    MV_BUTTON_STYLES,
    MV_CARD_CHROME_STYLES,
    MV_CHIP_STYLES,
    MV_SEGMENTED_STYLES,
    MV_SELECT_STYLES,
    PAIRING_DIALOG_STYLES,
  ];

  static override properties = {
    hass: { attribute: false },
    entryId: { type: String },
    lang: { type: String },
    pairing: { attribute: false },
    freeSlaves: { attribute: false },
    serverClockOffsetMs: { type: Number },
    open: { type: Boolean },
    _step: { state: true },
    _mode: { state: true },
    _codeInput: { state: true },
    _codeTouched: { state: true },
    _series: { state: true },
    _targetSlave: { state: true },
    _advancedOpen: { state: true },
    _retryPowerCycleS: { state: true },
    _submitting: { state: true },
    _actionError: { state: true },
    _activeCloseNotice: { state: true },
    _unitName: { state: true },
    _nameTouched: { state: true },
    _unitProfile: { state: true },
    _nowMs: { state: true },
  };

  declare hass: HomeAssistant | null;
  declare entryId: string | null;
  declare lang: string;
  declare pairing: GatewayPairingPayload | null;
  declare freeSlaves: readonly number[];
  declare serverClockOffsetMs: number;
  declare open: boolean;

  declare private _step: WizardStep;
  declare private _mode: PairingModeKind;
  declare private _codeInput: string;
  declare private _codeTouched: boolean;
  declare private _series: PairingSeriesKind;
  declare private _targetSlave: string;
  declare private _advancedOpen: boolean;
  declare private _retryPowerCycleS: boolean;
  declare private _submitting: boolean;
  declare private _actionError: string | null;
  declare private _activeCloseNotice: boolean;
  declare private _unitName: string;
  declare private _nameTouched: boolean;
  declare private _unitProfile: string;
  declare private _nowMs: number;

  private readonly _countdownTicker: IntervalController;
  private _wasOpen = false;
  private _wasActive = false;
  private _lastSyncedSlave: number | null = null;
  private _lastSyncedSeries: string | null = null;
  private _acknowledgedFailureKey: string | null = null;

  private readonly _onCountdownTick = (): void => {
    this._nowMs = Date.now();
  };

  constructor() {
    super();
    this.hass = null;
    this.entryId = null;
    this.lang = "en";
    this.pairing = null;
    this.freeSlaves = [];
    this.serverClockOffsetMs = 0;
    this.open = false;

    this._step = 1;
    this._mode = "p2p";
    this._codeInput = "";
    this._codeTouched = false;
    this._series = "auto";
    this._targetSlave = "";
    this._advancedOpen = false;
    this._retryPowerCycleS = false;
    this._submitting = false;
    this._actionError = null;
    this._activeCloseNotice = false;
    this._unitName = "";
    this._nameTouched = false;
    this._unitProfile = "ii_plain";
    this._nowMs = Date.now();

    this._countdownTicker = new IntervalController(this);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._countdownTicker.stop();
    const dialog = this._dialogEl;
    if (dialog?.open) {
      dialog.close();
    }
    this._wasOpen = false;
  }

  private get _dialogEl(): HTMLDialogElement | null {
    return this.shadowRoot?.querySelector<HTMLDialogElement>("dialog.mv-pd-dialog") ?? null;
  }

  private _t(key: SystemHealthCardI18nKey, vars?: Record<string, string | number>): string {
    return tCard(SYSTEM_HEALTH_CARD_I18N, this.lang, key, vars);
  }

  private _common(key: CommonUiI18nKey, vars?: Record<string, string | number>): string {
    return tCard(COMMON_UI_I18N, this.lang, key, vars);
  }

  private _serverNowMs(): number {
    return this._nowMs + (Number.isFinite(this.serverClockOffsetMs) ? this.serverClockOffsetMs : 0);
  }

  private _syncProfileForSeries(detectedSeries: GatewayPairingPayload["detected_series"]): void {
    const options = pairingProfileOptions(detectedSeries);
    if (!options.some((opt) => opt.value === this._unitProfile)) {
      this._unitProfile = options[0].value;
    }
  }

  private _hydrateFromPairing(p: GatewayPairingPayload): void {
    if (p.mode) this._mode = p.mode;
    if (p.series_choice) this._series = p.series_choice;
  }

  private _syncStepFromPairing(opening: boolean): void {
    const p = this.pairing;
    if (!p) {
      if (opening) this._resetForFreshStart();
      return;
    }
    if (p.status === "running" || p.status === "verifying") {
      this._hydrateFromPairing(p);
      this._acknowledgedFailureKey = null;
      this._step = 3;
      this._activeCloseNotice = false;
      this._nowMs = Date.now();
      return;
    }
    if (p.status === "awaiting_completion") {
      this._hydrateFromPairing(p);
      this._acknowledgedFailureKey = null;
      this._step = 4;
      this._activeCloseNotice = false;
      const seriesKey = p.detected_series ?? "";
      if (p.slave !== this._lastSyncedSlave || seriesKey !== this._lastSyncedSeries) {
        this._lastSyncedSlave = p.slave;
        this._lastSyncedSeries = seriesKey;
        this._syncProfileForSeries(p.detected_series);
        this._nameTouched = false;
      }
      return;
    }
    if (p.status === "failed") {
      this._hydrateFromPairing(p);
      const failKey = pairingFailureKey(p);
      if (opening) {
        if (failKey !== null && failKey !== this._acknowledgedFailureKey) {
          this._step = 3;
          this._actionError = null;
          this._activeCloseNotice = false;
          return;
        }
        this._resetForFreshStart();
        return;
      }
      if (this._step === 3) {
        this._activeCloseNotice = false;
      }
      return;
    }
    if (opening) {
      this._resetForFreshStart();
      return;
    }
    if (this._step === 3 && p.status === "cancelled") {
      this._activeCloseNotice = false;
    }
  }

  private _resetForFreshStart(): void {
    this._step = 1;
    this._mode = "p2p";
    this._codeInput = "";
    this._codeTouched = false;
    this._series = "auto";
    this._targetSlave = "";
    this._advancedOpen = false;
    this._retryPowerCycleS = false;
    this._actionError = null;
    this._activeCloseNotice = false;
    this._unitName = "";
    this._nameTouched = false;
    this._unitProfile = "ii_plain";
    this._lastSyncedSlave = null;
    this._lastSyncedSeries = null;
  }

  protected override willUpdate(changed: Map<PropertyKey, unknown>): void {
    const opening = changed.has("open") && this.open && !this._wasOpen;
    if (opening || (this.open && changed.has("pairing"))) {
      this._syncStepFromPairing(opening);
    }
  }

  private _focusCurrentStep(): void {
    const root = this.shadowRoot;
    if (!root || !this.open || !this._dialogEl?.open) return;
    const selector =
      this._step === 1
        ? this._mode === "p2p"
          ? "#mv-pd-code"
          : ".mv-pd-mode-group .mv-seg-btn.is-active"
        : this._step === 2
          ? ".mv-pd-actions .mv-btn-primary"
          : this._step === 3
            ? isPairingActive(this.pairing)
              ? '.mv-pd-actions [data-action="minimize"]'
              : ".mv-pd-actions .mv-btn-primary"
            : "#mv-pd-name";
    root.querySelector<HTMLElement>(selector)?.focus();
  }

  protected override updated(changed: Map<PropertyKey, unknown>): void {
    const dialog = this._dialogEl;
    let justOpened = false;
    if (dialog) {
      if (this.open && !dialog.open && dialog.isConnected) {
        this._wasOpen = true;
        dialog.showModal();
        justOpened = true;
      } else if (!this.open && dialog.open) {
        this._wasOpen = false;
        dialog.close();
      }
    }

    if (this.open && this.pairing?.status === "running") {
      this._countdownTicker.ensure(this._onCountdownTick, _COUNTDOWN_TICK_MS, {
        pauseWhenHidden: true,
        onVisible: this._onCountdownTick,
      });
    } else {
      this._countdownTicker.stop();
    }

    const nowActive = isPairingActive(this.pairing);
    const activeDropped = this._wasActive && !nowActive;
    this._wasActive = nowActive;

    if (
      this.open &&
      (justOpened ||
        changed.has("_step") ||
        (this._step === 3 && activeDropped && !this.shadowRoot?.activeElement))
    ) {
      this._focusCurrentStep();
    }
  }

  private _requestCloseDialog(): void {
    const dialog = this._dialogEl;
    if (dialog?.open) {
      if (typeof dialog.requestClose === "function") {
        dialog.requestClose();
      } else {
        dialog.close();
      }
    }
  }

  private _minimizeDialog(): void {
    this._activeCloseNotice = false;
    const dialog = this._dialogEl;
    if (dialog?.open) {
      dialog.close();
    }
  }

  private _onDialogCancel(ev: Event): void {
    if (isPairingActive(this.pairing) || this._submitting) {
      ev.preventDefault();
      this._activeCloseNotice = true;
    }
  }

  private _onDialogClose(): void {
    const dialog = this._dialogEl;
    if (dialog) {
      dialog.returnValue = "";
    }
    this._wasOpen = false;
    this._activeCloseNotice = false;
    this._notifyClosed();
  }

  private _notifyClosed(): void {
    this.dispatchEvent(new CustomEvent("mv-pairing-close", { bubbles: true, composed: true }));
  }

  private _notifyRefresh(): void {
    this.dispatchEvent(new CustomEvent("mv-pairing-refresh", { bubbles: true, composed: true }));
  }

  private _parsedCode(): ParsedPairingCodeResult | null {
    if (this._mode !== "p2p") return null;
    if (!this._codeInput.trim()) {
      return this._codeTouched ? { ok: false, errorCode: "empty" } : null;
    }
    return parsePairingCode(this._codeInput);
  }

  private _handleStep1Submit(ev: Event): void {
    ev.preventDefault();
    this._actionError = null;
    if (this._mode === "p2p") {
      this._codeTouched = true;
      const parsed = parsePairingCode(this._codeInput);
      if (!parsed.ok) {
        this.shadowRoot?.querySelector<HTMLInputElement>("#mv-pd-code")?.focus();
        return;
      }
    }
    if (this._series !== "m_wrg_s") {
      this._retryPowerCycleS = false;
    }
    this._step = 2;
  }

  private async _startPairing(): Promise<void> {
    if (!this.hass || this._submitting) return;
    this._submitting = true;
    this._actionError = null;
    this._activeCloseNotice = false;

    const msg: Record<string, unknown> = {
      type: _WS_START_PAIRING,
      mode: this._mode,
      series: this._series,
      language: this.lang,
    };
    if (this.entryId) msg.entry_id = this.entryId;
    if (this._mode === "p2p") msg.pairing_code = this._codeInput;
    if (this._targetSlave) {
      const parsedSlave = Number.parseInt(this._targetSlave, 10);
      if (Number.isInteger(parsedSlave)) {
        msg.target_slave = parsedSlave;
      }
    }

    try {
      const snapshot = await this.hass.callWS<GatewayPairingPayload>(
        msg as { type: string; [key: string]: unknown },
      );
      if (!this.isConnected) return;
      this.pairing = snapshot;
      this._acknowledgedFailureKey = null;
      this._retryPowerCycleS = false;
      this._nowMs = Date.now();
      this._step = snapshot.status === "awaiting_completion" ? 4 : 3;
      this._notifyRefresh();
    } catch (err) {
      if (!this.isConnected) return;
      const errMsg = extractHaErrorMessage(err, undefined, this.lang);
      this._actionError = errMsg;
      showToast(errMsg, { kind: "error", host: this, lang: this.lang });
    } finally {
      this._submitting = false;
      if (!isPairingActive(this.pairing)) {
        this._activeCloseNotice = false;
      }
    }
  }

  private async _cancelPairing(): Promise<void> {
    if (!this.hass || this._submitting) return;
    this._submitting = true;
    this._actionError = null;
    const msg: Record<string, unknown> = {
      type: _WS_CANCEL_PAIRING,
      language: this.lang,
    };
    if (this.entryId) msg.entry_id = this.entryId;
    try {
      const snapshot = await this.hass.callWS<GatewayPairingPayload>(
        msg as { type: string; [key: string]: unknown },
      );
      if (!this.isConnected) return;
      this.pairing = snapshot;
      this._activeCloseNotice = false;
      showToast(this._t("pairing_toast_cancelled"), { kind: "info", host: this, lang: this.lang });
      this._notifyRefresh();
    } catch (err) {
      if (!this.isConnected) return;
      const errMsg = extractHaErrorMessage(err, undefined, this.lang);
      this._actionError = errMsg;
      showToast(errMsg, { kind: "error", host: this, lang: this.lang });
    } finally {
      this._submitting = false;
    }
  }

  private _handleStartOver(): void {
    const failKey = pairingFailureKey(this.pairing);
    if (failKey !== null) {
      this._acknowledgedFailureKey = failKey;
      this.dispatchEvent(
        new CustomEvent<{ failureKey: string }>("mv-pairing-failure-acknowledged", {
          bubbles: true,
          composed: true,
          detail: { failureKey: failKey },
        }),
      );
    }
    this._resetForFreshStart();
  }

  private _handleRetry(): void {
    this._actionError = null;
    const p = this.pairing;
    const mode = p?.mode ?? this._mode;
    this._mode = mode;
    if (p?.error_code === "power_cycle_retry_s") {
      this._series = "m_wrg_s";
      this._retryPowerCycleS = true;
    } else {
      if (p?.series_choice) {
        this._series = p.series_choice;
      }
      this._retryPowerCycleS = false;
    }
    if (mode === "p2p" && this._parsedCode()?.ok !== true) {
      this._codeTouched = false;
      this._step = 1;
      return;
    }
    this._step = 2;
  }

  private async _handleStep4Submit(ev: Event): Promise<void> {
    ev.preventDefault();
    this._nameTouched = true;
    const cleanedName = this._unitName.trim();
    if (!cleanedName) {
      this.shadowRoot?.querySelector<HTMLInputElement>("#mv-pd-name")?.focus();
      return;
    }
    if (!this.hass || this._submitting) return;
    this._submitting = true;
    this._actionError = null;

    const msg: Record<string, unknown> = {
      type: _WS_COMPLETE_PAIRING,
      name: cleanedName,
      profile: this._unitProfile,
      language: this.lang,
    };
    if (this.entryId) msg.entry_id = this.entryId;

    try {
      const res = await this.hass.callWS<{
        unit_key: string;
        slave: number;
        name: string;
        reloading: boolean;
      }>(msg as { type: string; [key: string]: unknown });
      if (!this.isConnected) return;
      showToast(this._t("pairing_toast_added", { unit: res.name || cleanedName }), {
        kind: "success",
        host: this,
        lang: this.lang,
      });
      this.dispatchEvent(
        new CustomEvent<PairingCompletedEventDetail>("mv-pairing-completed", {
          bubbles: true,
          composed: true,
          detail: {
            unitKey: res.unit_key,
            slave: res.slave,
            name: res.name || cleanedName,
            reloading: res.reloading,
          },
        }),
      );
      this._minimizeDialog();
    } catch (err) {
      if (!this.isConnected) return;
      const errMsg = extractHaErrorMessage(err, undefined, this.lang);
      this._actionError = errMsg;
      showToast(errMsg, { kind: "error", host: this, lang: this.lang });
    } finally {
      this._submitting = false;
    }
  }

  private async _undoPairing(): Promise<void> {
    const slave = this.pairing?.slave;
    if (!this.hass || this._submitting || typeof slave !== "number") return;
    this._submitting = true;
    this._actionError = null;

    const msg: Record<string, unknown> = {
      type: _WS_UNBIND_UNIT,
      slave,
      remove_from_ha: false,
      language: this.lang,
    };
    if (this.entryId) msg.entry_id = this.entryId;

    try {
      await this.hass.callWS(msg as { type: string; [key: string]: unknown });
      if (!this.isConnected) return;
      showToast(this._t("pairing_toast_undone"), { kind: "info", host: this, lang: this.lang });
      this.dispatchEvent(new CustomEvent("mv-pairing-undone", { bubbles: true, composed: true }));
      this._minimizeDialog();
    } catch (err) {
      if (!this.isConnected) return;
      const errMsg = extractHaErrorMessage(err, undefined, this.lang);
      this._actionError = errMsg;
      showToast(errMsg, { kind: "error", host: this, lang: this.lang });
    } finally {
      this._submitting = false;
    }
  }

  private _renderStepper(): TemplateResult {
    return html`
      <div class="mv-pd-stepper-wrap">
        <div class="mv-pd-step-compact" role="status" aria-live="polite">
          <span class="mv-chip is-compact is-info">
            ${this._t("pairing_step_badge", { current: this._step, total: 4 })}
          </span>
          <div class="mv-pd-step-bars" aria-hidden="true">
            ${([1, 2, 3, 4] as const).map(
              (idx) => html`
                <span
                  class="mv-pd-step-bar ${idx === this._step ? "is-active" : idx < this._step ? "is-done" : ""}"
                ></span>
              `,
            )}
          </div>
        </div>
        <ol class="mv-pd-stepper" aria-label=${this._t("pairing_dialog_title")}>
          ${_STEP_KEYS.map((key, i) => {
            const stepNum = (i + 1) as WizardStep;
            const isDone = stepNum < this._step;
            const cls =
              stepNum === this._step
                ? "mv-pd-step is-active"
                : isDone
                  ? "mv-pd-step is-done"
                  : "mv-pd-step";
            return html`
              <li class=${cls} aria-current=${stepNum === this._step ? "step" : nothing}>
                ${
                  isDone
                    ? html`<ha-icon class="mv-pd-step-check" icon="mdi:check" aria-hidden="true"></ha-icon>`
                    : nothing
                }
                <span>${this._t(key)}</span>
              </li>
            `;
          })}
        </ol>
      </div>
    `;
  }

  private _renderStep1(): TemplateResult {
    const parsed = this._parsedCode();
    const hasError = parsed !== null && !parsed.ok;
    const seriesLabel =
      parsed?.ok && parsed.detectedSeries
        ? parsed.detectedSeries === "m_wrg_ii"
          ? this._t("pairing_series_ii")
          : this._t("pairing_series_s")
        : null;

    return html`
      <form class="mv-pd-body" @submit=${(ev: Event) => this._handleStep1Submit(ev)}>
        ${
          this._retryPowerCycleS
            ? renderAlertRow({
                severity: "warning",
                icon: "mdi:power-cycle",
                title: this._t("pairing_power_retry_s_title"),
                detail: this._t("pairing_power_retry_s_body"),
              })
            : nothing
        }
        <div class="mv-pd-field">
          <span class="mv-pd-label" id="mv-pd-mode-label">${this._t("pairing_mode_label")}</span>
          <div
            class="mv-segmented mv-pd-mode-group"
            role="group"
            aria-labelledby="mv-pd-mode-label"
          >
            <button
              type="button"
              class="mv-seg-btn ${this._mode === "p2p" ? "is-active" : ""}"
              aria-pressed=${this._mode === "p2p" ? "true" : "false"}
              @click=${() => {
                this._mode = "p2p";
                this._actionError = null;
              }}
            >
              <ha-icon icon="mdi:qrcode-scan" aria-hidden="true"></ha-icon>
              <span>${this._t("pairing_mode_p2p")}</span>
            </button>
            <button
              type="button"
              class="mv-seg-btn ${this._mode === "broadcast" ? "is-active" : ""}"
              aria-pressed=${this._mode === "broadcast" ? "true" : "false"}
              @click=${() => {
                this._mode = "broadcast";
                this._actionError = null;
              }}
            >
              <ha-icon icon="mdi:broadcast" aria-hidden="true"></ha-icon>
              <span>${this._t("pairing_mode_broadcast")}</span>
            </button>
          </div>
          <p class="mv-pd-hint">
            ${this._t(
              this._mode === "p2p" ? "pairing_mode_p2p_hint" : "pairing_mode_broadcast_hint",
            )}
          </p>
        </div>

        ${
          this._mode === "p2p"
            ? html`
                <div class="mv-pd-field">
                  <label class="mv-pd-label" for="mv-pd-code">
                    ${this._t("pairing_code_label")}
                  </label>
                  <input
                    id="mv-pd-code"
                    class="mv-pd-input is-code"
                    type="text"
                    dir="ltr"
                    autocomplete="off"
                    autocorrect="off"
                    autocapitalize="off"
                    spellcheck="false"
                    enterkeyhint="next"
                    placeholder=${this._t("pairing_code_placeholder")}
                    .value=${this._codeInput}
                    aria-invalid=${hasError ? "true" : "false"}
                    aria-describedby=${parsed ? "mv-pd-code-feedback" : nothing}
                    @input=${(ev: Event) => {
                      this._codeInput = (ev.currentTarget as HTMLInputElement).value;
                    }}
                    @blur=${() => {
                      this._codeTouched = true;
                    }}
                  />
                  ${
                    parsed
                      ? html`
                          <div id="mv-pd-code-feedback" class="mv-pd-chip-row" role="status" aria-live="polite">
                            ${
                              parsed.ok
                                ? html`
                                    <span class="mv-chip is-compact is-ok">
                                      <ha-icon icon="mdi:check-circle-outline" aria-hidden="true"></ha-icon>
                                      <span>
                                        ${
                                          seriesLabel
                                            ? this._t("pairing_code_valid_series", {
                                                series: seriesLabel,
                                                code: parsed.appSetupCode,
                                              })
                                            : this._t("pairing_code_valid_generic", {
                                                code: parsed.appSetupCode,
                                              })
                                        }
                                      </span>
                                    </span>
                                  `
                                : html`
                                    <span class="mv-chip is-compact is-error">
                                      <ha-icon icon="mdi:alert-circle-outline" aria-hidden="true"></ha-icon>
                                      <span>${this._t(pairingCodeErrorLabelKey(parsed.errorCode))}</span>
                                    </span>
                                  `
                            }
                          </div>
                        `
                      : nothing
                  }
                </div>
              `
            : nothing
        }

        <button
          type="button"
          class="mv-btn-secondary mv-pd-advanced-btn"
          aria-expanded=${this._advancedOpen ? "true" : "false"}
          aria-controls="mv-pd-advanced-panel"
          @click=${() => {
            this._advancedOpen = !this._advancedOpen;
          }}
        >
          <ha-icon icon="mdi:tune" aria-hidden="true"></ha-icon>
          <span>${this._t("pairing_advanced_toggle")}</span>
          <ha-icon
            class="mv-pd-chevron ${this._advancedOpen ? "is-open" : ""}"
            icon="mdi:chevron-down"
            aria-hidden="true"
          ></ha-icon>
        </button>

        ${
          this._advancedOpen
            ? html`
                <div id="mv-pd-advanced-panel" class="mv-pd-advanced-panel">
                  <div class="mv-pd-field">
                    <label class="mv-pd-label" for="mv-pd-series">
                      ${this._t("pairing_series_label")}
                    </label>
                    <select
                      id="mv-pd-series"
                      class="mv-select mv-pd-select"
                      .value=${this._series}
                      @change=${(ev: Event) => {
                        this._series = (ev.currentTarget as HTMLSelectElement)
                          .value as PairingSeriesKind;
                      }}
                    >
                      <option value="auto" ?selected=${this._series === "auto"}>
                        ${this._t("pairing_series_auto")}
                      </option>
                      <option value="m_wrg_ii" ?selected=${this._series === "m_wrg_ii"}>
                        ${this._t("pairing_series_ii")}
                      </option>
                      <option value="m_wrg_s" ?selected=${this._series === "m_wrg_s"}>
                        ${this._t("pairing_series_s")}
                      </option>
                    </select>
                  </div>

                  <div class="mv-pd-field">
                    <label class="mv-pd-label" for="mv-pd-slave">
                      ${this._t("pairing_slave_label")}
                    </label>
                    <select
                      id="mv-pd-slave"
                      class="mv-select mv-pd-select"
                      .value=${this._targetSlave}
                      @change=${(ev: Event) => {
                        this._targetSlave = (ev.currentTarget as HTMLSelectElement).value;
                      }}
                    >
                      <option value="" ?selected=${this._targetSlave === ""}>
                        ${this._t("pairing_slave_auto")}
                      </option>
                      ${this.freeSlaves.map(
                        (slave) => html`
                          <option
                            value=${String(slave)}
                            ?selected=${this._targetSlave === String(slave)}
                          >
                            ${this._t("pairing_slave_option", {
                              address: this._t("unit_address", {
                                slave: formatInteger(slave, this.lang),
                              }),
                            })}
                          </option>
                        `,
                      )}
                    </select>
                  </div>
                </div>
              `
            : nothing
        }

        <div class="mv-pd-actions">
          <button
            type="button"
            class="mv-btn-secondary"
            @click=${() => this._requestCloseDialog()}
          >
            ${this._common("cancel")}
          </button>
          <button type="submit" class="mv-btn-primary">
            <span>${this._t("pairing_next_btn")}</span>
            <ha-icon icon="mdi:arrow-right" aria-hidden="true"></ha-icon>
          </button>
        </div>
      </form>
    `;
  }

  private _renderStep2(): TemplateResult {
    return html`
      <div class="mv-pd-body">
        ${
          this._retryPowerCycleS
            ? renderAlertRow({
                severity: "warning",
                icon: "mdi:power-cycle",
                title: this._t("pairing_power_retry_s_title"),
                detail: this._t("pairing_power_retry_s_body"),
              })
            : html`
                <h2 class="mv-pd-subheading">${this._t("pairing_power_title")}</h2>
                <ol class="mv-pd-instructions">
                  <li>${this._t("pairing_power_step_1")}</li>
                  <li>${this._t("pairing_power_step_2")}</li>
                  <li>${this._t("pairing_power_step_3")}</li>
                </ol>
              `
        }

        <div class="mv-pd-actions mv-pd-actions-split">
          <button
            type="button"
            class="mv-btn-secondary"
            ?disabled=${this._submitting}
            @click=${() => {
              this._step = 1;
            }}
          >
            <ha-icon icon="mdi:arrow-left" aria-hidden="true"></ha-icon>
            <span>${this._t("pairing_back_btn")}</span>
          </button>
          <button
            type="button"
            class="mv-btn-primary"
            ?disabled=${this._submitting}
            aria-busy=${this._submitting ? "true" : nothing}
            @click=${() => void this._startPairing()}
          >
            <ha-icon icon="mdi:radio-tower" aria-hidden="true"></ha-icon>
            <span>
              ${this._t(this._submitting ? "pairing_starting" : "pairing_start_btn")}
            </span>
          </button>
        </div>
      </div>
    `;
  }

  private _describeActivePass(p: GatewayPairingPayload): string {
    if (p.status === "verifying") {
      return this._t("pairing_verifying_detail");
    }
    if (p.series_choice === "auto" || p.total_passes > 1) {
      return p.current_pass >= 2 ? this._t("pairing_pass_auto_s") : this._t("pairing_pass_auto_ii");
    }
    const seriesName =
      p.series_choice === "m_wrg_s" ? this._t("pairing_series_s") : this._t("pairing_series_ii");
    return this._t("pairing_pass_single", { series: seriesName });
  }

  private _renderStep3(): TemplateResult {
    const p = this.pairing;
    const status = p ? p.status : "running";
    const active = isPairingActive(p);
    const statusTone = pairingStatusTone(status);
    const statusLabel = this._t(pairingStatusLabelKey(status));
    const countdown = p ? pairingCountdown(p, this._serverNowMs()) : null;
    const isRetryS = status === "failed" && p?.error_code === "power_cycle_retry_s";

    return html`
      <div class="mv-pd-body">
        <div class="mv-pd-status-row">
          <span class="mv-chip${chipToneClass(statusTone)}">
            <ha-icon
              icon=${active ? "mdi:radio-tower" : status === "failed" ? "mdi:alert-circle-outline" : "mdi:cancel"}
              aria-hidden="true"
            ></ha-icon>
            <span>${statusLabel}</span>
          </span>
          ${
            countdown?.remainingSeconds !== null && countdown?.remainingSeconds !== undefined
              ? html`
                  <span class="mv-pd-countdown">
                    ${this._t("pairing_countdown", {
                      seconds: formatInteger(countdown.remainingSeconds, this.lang),
                    })}
                  </span>
                `
              : nothing
          }
        </div>

        ${
          active && p
            ? html`
                <p class="mv-pd-hint" role="status" aria-live="polite">
                  ${this._describeActivePass(p)}
                </p>
                ${
                  countdown?.progressValue !== null && countdown?.progressValue !== undefined
                    ? html`
                        <progress
                          max=${countdown.progressMax}
                          value=${countdown.progressValue}
                          aria-label=${this._describeActivePass(p)}
                        ></progress>
                      `
                    : html`
                        <progress aria-label=${this._describeActivePass(p)}></progress>
                      `
                }
              `
            : nothing
        }

        ${
          status === "failed" && p
            ? renderAlertRow({
                severity: "error",
                icon: "mdi:alert-circle-outline",
                title: this._t("pairing_status_failed"),
                detail: pairingErrorMessage(p.error_code, this.lang),
                role: "alert",
              })
            : nothing
        }

        <div class="mv-pd-actions mv-pd-actions-split">
          ${
            active
              ? html`
                  <button
                    type="button"
                    class="mv-btn-secondary is-danger"
                    data-action="cancel-pairing"
                    ?disabled=${this._submitting}
                    aria-busy=${this._submitting ? "true" : nothing}
                    aria-describedby=${this._activeCloseNotice ? "mv-pd-active-notice" : nothing}
                    @click=${() => void this._cancelPairing()}
                  >
                    <ha-icon icon="mdi:stop-circle-outline" aria-hidden="true"></ha-icon>
                    <span>
                      ${this._t(this._submitting ? "pairing_cancelling" : "pairing_cancel_btn")}
                    </span>
                  </button>
                  <button
                    type="button"
                    class="mv-btn-secondary"
                    data-action="minimize"
                    @click=${() => this._minimizeDialog()}
                  >
                    <ha-icon icon="mdi:window-minimize" aria-hidden="true"></ha-icon>
                    <span>${this._t("pairing_minimize_btn")}</span>
                  </button>
                `
              : html`
                  <button
                    type="button"
                    class="mv-btn-secondary"
                    data-action="start-over"
                    @click=${() => this._handleStartOver()}
                  >
                    <ha-icon icon="mdi:restart" aria-hidden="true"></ha-icon>
                    <span>${this._t("pairing_start_over_btn")}</span>
                  </button>
                  <button
                    type="button"
                    class="mv-btn-primary"
                    data-action="retry"
                    @click=${() => this._handleRetry()}
                  >
                    <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
                    <span>
                      ${this._t(isRetryS ? "pairing_retry_s_btn" : "pairing_retry_btn")}
                    </span>
                  </button>
                `
          }
        </div>
      </div>
    `;
  }

  private _renderStep4(): TemplateResult {
    const p = this.pairing;
    const slaveAddress =
      typeof p?.slave === "number"
        ? this._t("unit_address", { slave: formatInteger(p.slave, this.lang) })
        : "";
    const detectedSeriesLabel =
      p?.detected_series === "m_wrg_ii"
        ? this._t("pairing_series_ii")
        : p?.detected_series === "m_wrg_s"
          ? this._t("pairing_series_s")
          : null;
    const profiles = pairingProfileOptions(p?.detected_series);
    const nameInvalid = this._nameTouched && !this._unitName.trim();

    return html`
      <form class="mv-pd-body" @submit=${(ev: Event) => void this._handleStep4Submit(ev)}>
        <h2 class="mv-pd-subheading">
          ${this._t("pairing_finish_title", { address: slaveAddress })}
        </h2>

        <div class="mv-pd-chip-row">
          ${
            detectedSeriesLabel
              ? html`
                  <span class="mv-chip is-compact is-ok">
                    <ha-icon icon="mdi:check-circle-outline" aria-hidden="true"></ha-icon>
                    <span>${this._t("pairing_finish_meta_series", { series: detectedSeriesLabel })}</span>
                  </span>
                `
              : nothing
          }
          ${
            typeof p?.sw_version === "number"
              ? html`
                  <span class="mv-chip is-compact">
                    <ha-icon icon="mdi:chip" aria-hidden="true"></ha-icon>
                    <span>
                      ${this._t("pairing_finish_meta_fw", {
                        version: p.sw_build_date
                          ? `${p.sw_version} (${p.sw_build_date})`
                          : String(p.sw_version),
                      })}
                    </span>
                  </span>
                `
              : nothing
          }
        </div>

        <div class="mv-pd-field">
          <label class="mv-pd-label" for="mv-pd-name">
            ${this._t("pairing_finish_name_label")}
          </label>
          <input
            id="mv-pd-name"
            class="mv-pd-input"
            type="text"
            required
            maxlength="128"
            enterkeyhint="done"
            placeholder=${this._t("pairing_finish_name_placeholder")}
            .value=${this._unitName}
            aria-invalid=${nameInvalid ? "true" : "false"}
            aria-describedby=${nameInvalid ? "mv-pd-name-err" : nothing}
            @input=${(ev: Event) => {
              this._unitName = (ev.currentTarget as HTMLInputElement).value;
            }}
            @blur=${() => {
              this._nameTouched = true;
            }}
          />
          ${
            nameInvalid
              ? html`
                  <span id="mv-pd-name-err" class="mv-chip is-compact is-error" role="alert">
                    <ha-icon icon="mdi:alert-circle-outline" aria-hidden="true"></ha-icon>
                    <span>${this._t("pairing_finish_name_required")}</span>
                  </span>
                `
              : nothing
          }
        </div>

        <div class="mv-pd-field">
          <label class="mv-pd-label" for="mv-pd-profile">
            ${this._t("pairing_finish_profile_label")}
          </label>
          <select
            id="mv-pd-profile"
            class="mv-select mv-pd-select"
            .value=${this._unitProfile}
            ?disabled=${this._submitting}
            @change=${(ev: Event) => {
              this._unitProfile = (ev.currentTarget as HTMLSelectElement).value;
            }}
          >
            ${profiles.map(
              (opt) => html`
                <option value=${opt.value} ?selected=${this._unitProfile === opt.value}>
                  ${opt.label}
                </option>
              `,
            )}
          </select>
        </div>

        <div class="mv-pd-actions mv-pd-actions-split">
          <button
            type="button"
            class="mv-btn-secondary is-danger"
            ?disabled=${this._submitting}
            aria-busy=${this._submitting ? "true" : nothing}
            @click=${() => void this._undoPairing()}
          >
            <ha-icon icon="mdi:undo-variant" aria-hidden="true"></ha-icon>
            <span>
              ${this._t(this._submitting ? "pairing_finish_undoing" : "pairing_finish_undo_btn")}
            </span>
          </button>
          <button
            type="submit"
            class="mv-btn-primary"
            ?disabled=${this._submitting}
            aria-busy=${this._submitting ? "true" : nothing}
          >
            <ha-icon icon="mdi:plus-circle-outline" aria-hidden="true"></ha-icon>
            <span>
              ${this._t(this._submitting ? "pairing_finish_adding" : "pairing_finish_add_btn")}
            </span>
          </button>
        </div>
      </form>
    `;
  }

  protected override render(): TemplateResult {
    const active = isPairingActive(this.pairing);

    return html`
      <dialog
        class="mv-pd-dialog"
        aria-labelledby="mv-pd-title"
        @cancel=${(ev: Event) => this._onDialogCancel(ev)}
        @close=${() => this._onDialogClose()}
      >
        <div class="mv-pd-surface">
          <div class="mv-pd-header">
            <div class="mv-pd-title-wrap">
              <span class="mv-icon-badge" aria-hidden="true">
                <ha-icon icon="mdi:radio-tower" aria-hidden="true"></ha-icon>
              </span>
              <h1 id="mv-pd-title" class="mv-pd-title">${this._t("pairing_dialog_title")}</h1>
            </div>
            <button
              type="button"
              class="mv-icon-btn mv-pd-close-btn"
              aria-label=${active ? this._t("pairing_minimize_btn") : this._common("close")}
              @click=${() => (active ? this._minimizeDialog() : this._requestCloseDialog())}
            >
              <ha-icon
                icon=${active ? "mdi:window-minimize" : "mdi:close"}
                aria-hidden="true"
              ></ha-icon>
            </button>
          </div>

          ${this._renderStepper()}

          ${renderLiveRegion({
            content: this._actionError
              ? renderDismissibleErrorBox(
                  this._actionError,
                  this._common("close"),
                  () => {
                    this._actionError = null;
                  },
                  null,
                )
              : nothing,
            role: "alert",
            politeness: "assertive",
          })}

          ${
            this._activeCloseNotice && (active || this._submitting)
              ? html`
                  <p id="mv-pd-active-notice" class="mv-pd-hint" role="status" aria-live="polite">
                    ${this._t("pairing_active_close_notice")}
                  </p>
                `
              : nothing
          }

          ${
            this._step === 1
              ? this._renderStep1()
              : this._step === 2
                ? this._renderStep2()
                : this._step === 3
                  ? this._renderStep3()
                  : this._renderStep4()
          }
        </div>
      </dialog>
    `;
  }
}

defineElementOnce("mv-pairing-dialog", MeltemPairingDialog);

declare global {
  interface HTMLElementTagNameMap {
    "mv-pairing-dialog": MeltemPairingDialog;
  }
}
