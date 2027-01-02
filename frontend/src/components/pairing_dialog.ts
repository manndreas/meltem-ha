/**
 * Lazy-loaded native `<dialog>` 4-step offline RF unit pairing wizard (`<mv-pairing-dialog>`).
 *
 * Uses a single persistent native `<dialog>` inside Shadow DOM (`showModal()`) so
 * keyboard focus containment, top-layer stacking, and inert background behavior
 * remain intact across all four steps without custom focus-trap hacks.
 */

import { css, html, LitElement, nothing, type TemplateResult } from "lit";
import { renderDismissibleErrorBox, renderLiveRegion } from "../cards/chrome.ts";
import {
  isPairingActive,
  type ParsedPairingCodeResult,
  pairingFailureKey,
  pairingProfileOptions,
  parsePairingCode,
  sanitizePairingCodeInput,
} from "../cards/integration_settings/gateway-pairing-logic.ts";
import { tCard } from "../cards/shared.ts";
import { IntervalController } from "../controllers/interval.ts";
import { extractHaErrorMessage } from "../errors.ts";
import { COMMON_UI_I18N, type CommonUiI18nKey } from "../generated/i18n/common.ts";
import {
  INTEGRATION_SETTINGS_CARD_I18N,
  type IntegrationSettingsCardI18nKey,
} from "../generated/i18n/integration_settings.ts";
import type {
  GatewayPairingPayload,
  PairingModeKind,
  PairingSeriesKind,
} from "../generated/ws_types.ts";
import { defineElementOnce } from "../registry.ts";
import { bindDialogLightDismiss, MV_DIALOG_SHELL_STYLES } from "../shared/dialog_helper.ts";
import { WS_COMMANDS } from "../shared/ws_commands.ts";
import { MV_DIALOG_STYLES } from "../styles/card_patterns.ts";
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
import {
  type PairingTextHelper,
  renderPairingStep1,
  renderPairingStep2,
  renderPairingStep3,
  renderPairingStep4,
  renderPairingStepper,
  type WizardStep,
} from "./pairing-dialog-steps.ts";

const _COUNTDOWN_TICK_MS = 1000;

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
    --mv-dialog-max-width: 520px;
  }

  .mv-pd-surface {
    container-type: inline-size;
    --mv-dialog-gap: 14px;
  }

  .mv-pd-head-stack {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    width: 100%;
    gap: var(--mv-dialog-gap, 14px);
    min-width: 0;
  }

  .mv-pd-live-stack {
    display: flex;
    flex-direction: column;
    min-width: 0;
  }

  .mv-pd-live-stack > .mv-live-region:not(.is-empty) {
    margin-block-start: 6px;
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
    font-size: var(--mv-font-xl);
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
    width: 100%;
  }

  .mv-pd-step-compact > span {
    white-space: nowrap;
    flex-shrink: 0;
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
    font-size: var(--mv-font-s);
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

  @media (max-height: 520px) {
    .mv-pd-surface {
      --mv-dialog-gap: 8px;
    }

    .mv-pd-step-compact {
      display: flex;
    }

    .mv-pd-stepper {
      display: none;
    }
  }

  .mv-pd-body {
    flex: 1 1 auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: var(--mv-dialog-gap, 12px);
    min-width: 0;
    overflow: hidden;
  }

  .mv-pd-scroll {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-width: 0;
    padding-inline-end: 2px;
  }

  .mv-pd-field {
    display: flex;
    flex-direction: column;
    gap: 5px;
    min-width: 0;
  }

  .mv-pd-label {
    font-size: var(--mv-font-s);
    font-weight: 600;
    line-height: 1.25;
    color: var(--primary-text-color, #212121);
  }

  .mv-pd-hint {
    margin: 0;
    font-size: var(--mv-font-s);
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
    font-size: max(1rem, var(--mv-font-m));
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
    font-size: max(1rem, var(--mv-font-m));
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
    font-size: var(--mv-font-m);
    line-height: var(--mv-lh-normal);
    color: var(--primary-text-color, #212121);
  }

  .mv-pd-subheading {
    margin: 0;
    font-size: var(--mv-font-l);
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
    font-size: var(--mv-font-m);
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
      margin-inline-end: auto;
    }
    from {
      translate: -100%;
    }
    to {
      translate: 100cqi;
    }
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
      forced-color-adjust: none;
      border: 2px solid Highlight;
      background: Highlight;
      color: HighlightText;
      box-shadow: none;
    }

    .mv-pd-step-bar {
      height: 6px;
      border: 1px solid CanvasText;
      background: Canvas;
    }

    .mv-pd-step-bar.is-done,
    .mv-pd-step-bar.is-active {
      forced-color-adjust: none;
      border-color: Highlight;
      background: Highlight;
    }

    .mv-pd-input {
      background: Canvas;
      color: CanvasText;
      border-color: ButtonBorder;
    }

    .mv-pd-input[aria-invalid="true"] {
      border: 2px dashed CanvasText;
    }

    progress {
      background: Canvas;
      border: 1px solid CanvasText;
    }

    progress::-webkit-progress-value {
      forced-color-adjust: none;
      background: Highlight;
    }

    progress::-moz-progress-bar {
      forced-color-adjust: none;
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
    MV_DIALOG_STYLES,
    MV_DIALOG_SHELL_STYLES,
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
  private _suppressCloseEvent = false;
  private _boundLightDismissDialog: HTMLDialogElement | null = null;
  private _unbindLightDismiss: (() => void) | null = null;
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
    this._detachLightDismiss();
    const dialog = this._dialogEl;
    if (dialog?.open) {
      this._suppressCloseEvent = true;
      try {
        dialog.close();
      } finally {
        this._suppressCloseEvent = false;
      }
    }
    this._wasOpen = false;
  }

  private _isLightDismissBlocked(): boolean {
    return (
      isPairingActive(this.pairing) ||
      this._submitting ||
      this.pairing?.status === "awaiting_completion"
    );
  }

  private _detachLightDismiss(): void {
    this._unbindLightDismiss?.();
    this._unbindLightDismiss = null;
    this._boundLightDismissDialog = null;
  }

  private _syncLightDismiss(dialog: HTMLDialogElement | null): void {
    if (dialog === this._boundLightDismissDialog) return;
    this._detachLightDismiss();
    if (!dialog) return;
    this._boundLightDismissDialog = dialog;
    this._unbindLightDismiss = bindDialogLightDismiss(dialog, () => this._requestCloseDialog(), {
      canDismiss: () => !this._isLightDismissBlocked(),
      manageAttribute: false,
    });
  }

  private get _dialogEl(): HTMLDialogElement | null {
    return this.shadowRoot?.querySelector<HTMLDialogElement>("dialog.mv-pd-dialog") ?? null;
  }

  private _t(key: IntegrationSettingsCardI18nKey, vars?: Record<string, string | number>): string {
    return tCard(INTEGRATION_SETTINGS_CARD_I18N, this.lang, key, vars);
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
          ? ".mv-dialog-actions .mv-btn-primary"
          : this._step === 3
            ? isPairingActive(this.pairing)
              ? '.mv-dialog-actions [data-action="minimize"]'
              : ".mv-dialog-actions .mv-btn-primary"
            : "#mv-pd-name";
    root.querySelector<HTMLElement>(selector)?.focus();
  }

  protected override updated(changed: Map<PropertyKey, unknown>): void {
    const dialog = this._dialogEl;
    this._syncLightDismiss(dialog);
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
    if (!this._suppressCloseEvent) {
      this._notifyClosed();
    }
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
      type: WS_COMMANDS.startUnitPairing,
      mode: this._mode,
      series: this._series,
      language: this.lang,
    };
    if (this.entryId) msg.entry_id = this.entryId;
    if (this._mode === "p2p") {
      const sanitizedCode = sanitizePairingCodeInput(this._codeInput);
      if (sanitizedCode) {
        msg.pairing_code = sanitizedCode;
      }
    }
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
      type: WS_COMMANDS.cancelUnitPairing,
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
      type: WS_COMMANDS.completeUnitPairing,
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
      type: WS_COMMANDS.unbindUnit,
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

  private _textHelper(): PairingTextHelper {
    return {
      lang: this.lang,
      t: (key, vars) => this._t(key, vars),
      common: (key, vars) => this._common(key, vars),
    };
  }

  protected override render(): TemplateResult {
    const active = isPairingActive(this.pairing);
    const lightDismissBlocked = this._isLightDismissBlocked();
    const useMinimizeClose = active || this.pairing?.status === "awaiting_completion";
    const text = this._textHelper();

    return html`
      <dialog
        class="mv-dialog mv-pd-dialog"
        closedby=${lightDismissBlocked ? "none" : "any"}
        aria-labelledby="mv-pd-title"
        @cancel=${(ev: Event) => this._onDialogCancel(ev)}
        @close=${() => this._onDialogClose()}
      >
        <div class="mv-dialog-surface mv-pd-surface">
          <div class="mv-dialog-header mv-pd-head-stack">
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
                @click=${() => (useMinimizeClose ? this._minimizeDialog() : this._requestCloseDialog())}
              >
                <ha-icon
                  icon=${active ? "mdi:window-minimize" : "mdi:close"}
                  aria-hidden="true"
                ></ha-icon>
              </button>
            </div>

            ${renderPairingStepper(this._step, text)}

            <div class="mv-pd-live-stack">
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
              ${renderLiveRegion({
                content:
                  this._activeCloseNotice && (active || this._submitting)
                    ? html`
                        <p id="mv-pd-active-notice" class="mv-pd-hint">
                          ${this._t("pairing_active_close_notice")}
                        </p>
                      `
                    : nothing,
                role: "status",
                politeness: "polite",
              })}
            </div>
          </div>

          ${
            this._step === 1
              ? renderPairingStep1({
                  mode: this._mode,
                  codeInput: this._codeInput,
                  parsedCode: this._parsedCode(),
                  series: this._series,
                  targetSlave: this._targetSlave,
                  freeSlaves: this.freeSlaves,
                  advancedOpen: this._advancedOpen,
                  retryPowerCycleS: this._retryPowerCycleS,
                  text,
                  onSubmit: (ev) => this._handleStep1Submit(ev),
                  onSelectMode: (mode) => {
                    this._mode = mode;
                    this._actionError = null;
                  },
                  onCodeInput: (value) => {
                    this._codeInput = value;
                  },
                  onCodeBlur: () => {
                    this._codeTouched = true;
                  },
                  onToggleAdvanced: () => {
                    this._advancedOpen = !this._advancedOpen;
                  },
                  onSeriesChange: (series) => {
                    this._series = series;
                  },
                  onTargetSlaveChange: (slave) => {
                    this._targetSlave = slave;
                  },
                  onCancel: () => this._requestCloseDialog(),
                })
              : this._step === 2
                ? renderPairingStep2({
                    retryPowerCycleS: this._retryPowerCycleS,
                    submitting: this._submitting,
                    text,
                    onBack: () => {
                      this._step = 1;
                    },
                    onStart: () => void this._startPairing(),
                  })
                : this._step === 3
                  ? renderPairingStep3({
                      pairing: this.pairing,
                      serverNowMs: this._serverNowMs(),
                      submitting: this._submitting,
                      activeCloseNotice: this._activeCloseNotice,
                      text,
                      onCancelPairing: () => void this._cancelPairing(),
                      onMinimize: () => this._minimizeDialog(),
                      onStartOver: () => this._handleStartOver(),
                      onRetry: () => this._handleRetry(),
                    })
                  : renderPairingStep4({
                      pairing: this.pairing,
                      unitName: this._unitName,
                      nameTouched: this._nameTouched,
                      unitProfile: this._unitProfile,
                      submitting: this._submitting,
                      text,
                      onSubmit: (ev) => void this._handleStep4Submit(ev),
                      onUnitNameInput: (value) => {
                        this._unitName = value;
                      },
                      onUnitNameBlur: () => {
                        this._nameTouched = true;
                      },
                      onUnitProfileChange: (value) => {
                        this._unitProfile = value;
                      },
                      onUndo: () => void this._undoPairing(),
                    })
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
