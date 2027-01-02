/**
 * Tactile native-m³/h Material 3 Airflow Slider (`<mv-airflow-slider>`).
 *
 * Designed specifically for Meltem Modbus units:
 * - Material 3 / Home Assistant recessed borderless track with solid fill and
 *   inset vertical pill indicator over a transparent native `<input type="range">`
 * - Updates preview state smoothly during drag (`airflow-preview`) without
 *   flooding the 19200-baud Modbus / 868.3 MHz RF bus
 * - Commits once on pointer release or debounced keyboard change (`airflow-commit`)
 * - Displays a contrasting measured-airflow marker on the track when actual
 *   flow diverges from the active target (`>= 2 m³/h`)
 */

import { css, html, LitElement, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";

import { defineElementOnce } from "../registry.ts";
import { isGermanLang } from "../shared/format.ts";
import { unrefTimer } from "../shared/timer.ts";
import { MV_TOKENS } from "../styles/tokens.ts";

/* Coalesce keyboard arrow stepping to protect the 868.3 MHz RF / Modbus bus. */
const _KEYBOARD_COMMIT_DELAY_MS = 750;
const _MEASURED_MARKER_MIN_DELTA = 2;
const _SLIDER_STEP_KEYS = new Set([
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
  "PageUp",
  "PageDown",
  "Home",
  "End",
]);

export type AirflowSliderTone = "balanced" | "supply" | "extract" | "intensive";

export class MeltemAirflowSlider extends LitElement {
  static override styles = [
    MV_TOKENS,
    css`
      :host {
        display: block;
        width: 100%;
      }

      .mv-slider-wrap {
        position: relative;
        display: flex;
        flex-direction: column;
        gap: 2px;
      }

      .mv-track-outer {
        position: relative;
      }

      .mv-drag-bubble {
        position: absolute;
        bottom: calc(100% + 6px);
        z-index: 30;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        padding: 4px 9px;
        border-radius: var(--mv-radius-s);
        border: 1px solid var(--mv-control-border);
        background: var(--mv-surface-card);
        color: var(--primary-text-color, #212121);
        box-shadow: var(--mv-shadow-popover);
        font-size: var(--mv-font-s);
        font-weight: 700;
        line-height: 1.2;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        pointer-events: none;
        transform: translateX(calc(-1 * var(--mv-bubble-pct, 50%)));
      }

      :host(:dir(rtl)) .mv-drag-bubble {
        transform: translateX(var(--mv-bubble-pct, 50%));
      }

      .mv-drag-bubble-hint {
        font-weight: 600;
        color: var(--mv-primary-ink);
      }

      .mv-track-shell {
        box-sizing: border-box;
        position: relative;
        height: var(--mv-slider-height, 40px);
        border-radius: var(--mv-track-radius, var(--mv-radius-m));
        background: var(--mv-surface-recessed);
        border: none;
        overflow: hidden;
        --mv-hatch-angle: -45deg;
        --mv-slider-fill: var(--mv-slider-fill-balanced);
      }

      :host(:dir(rtl)) .mv-track-shell {
        --mv-hatch-angle: 45deg;
      }

      .mv-track-shell.tone-supply {
        --mv-slider-fill: var(--mv-slider-fill-supply);
      }

      .mv-track-shell.tone-extract {
        --mv-slider-fill: var(--mv-slider-fill-extract);
      }

      .mv-track-shell.tone-intensive {
        --mv-slider-fill: var(--mv-slider-fill-intensive);
      }

      .mv-track-shell.is-disabled {
        opacity: 0.55;
      }

      .mv-track-shell:has(.mv-range-input:focus-visible) {
        outline: var(--mv-focus-ring);
        outline-offset: 2px;
      }

      /* Solid Material 3 fill with 16px floor when value > min so the 4px inset pill never spills out. */
      .mv-fill {
        box-sizing: border-box;
        position: absolute;
        inset-block: 0;
        inset-inline-start: 0;
        width: max(16px, calc(var(--mv-fill-frac, 0) * 100%));
        border-radius: inherit;
        background-color: var(--mv-slider-fill);
        pointer-events: none;
        transition: width 0.08s ease;
      }

      .mv-fill.is-at-min {
        width: 0;
        min-width: 0;
      }

      .mv-fill.is-at-max {
        width: 100%;
      }

      .mv-track-shell.is-dragging .mv-fill {
        transition: none;
      }

      /* Unmistakable diagonal hatching over solid fill for sensor-controlled auto modes. */
      .mv-track-shell.is-auto .mv-fill {
        background-image: repeating-linear-gradient(
          var(--mv-hatch-angle),
          transparent 0 6px,
          rgba(255, 255, 255, 0.28) 6px 11px
        );
      }

      /* Slim 4px vertical pill inset 6px inside the trailing edge of the active fill. */
      .mv-handle {
        box-sizing: border-box;
        position: absolute;
        top: 50%;
        inset-inline-start: max(6px, calc(var(--mv-fill-frac, 0) * 100% - 10px));
        width: 4px;
        height: 18px;
        border-radius: var(--mv-radius-pill);
        background: #ffffff;
        box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.22);
        transform: translateY(-50%);
        pointer-events: none;
        z-index: 2;
        transition:
          inset-inline-start 0.08s ease,
          height var(--mv-dur-fast) var(--mv-ease-standard),
          background-color var(--mv-dur-fast) var(--mv-ease-standard);
      }

      .mv-handle.is-at-min {
        inset-inline-start: 6px;
        background: var(--mv-subtle-muted);
        box-shadow: none;
      }

      .mv-track-shell.is-dragging .mv-handle {
        height: 22px;
        transition: height var(--mv-dur-fast) var(--mv-ease-standard);
      }

      .mv-soft-limit-zone {
        position: absolute;
        inset-block: 0;
        inset-inline-end: 0;
        background: repeating-linear-gradient(
          var(--mv-hatch-angle),
          color-mix(in srgb, var(--warning-color, #ffa600) 20%, transparent) 0 4px,
          transparent 4px 8px
        );
        border-inline-start: 1.5px dashed var(--mv-warn-accent);
        pointer-events: none;
        z-index: 1;
      }

      .mv-track-shell.is-pending .mv-fill {
        animation: mv-slider-pending 1.2s ease-in-out infinite;
      }

      .mv-track-shell.is-pending.is-paused .mv-fill {
        animation-play-state: paused;
      }

      @keyframes mv-slider-pending {
        0%,
        100% {
          opacity: 0.65;
        }
        50% {
          opacity: 1;
        }
      }

      /* Contrasting halo ensures >= 4.5:1 visibility over both solid Material 3 fill and recessed track. */
      .mv-measured-marker {
        box-sizing: border-box;
        position: absolute;
        top: 50%;
        width: 10px;
        height: 10px;
        border-radius: 50%;
        transform: translate(-50%, -50%);
        background: var(--primary-text-color, #212121);
        border: 2px solid var(--mv-surface-card);
        box-shadow: 0 1px 3px rgba(0, 0, 0, 0.35);
        pointer-events: none;
        z-index: 2;
        transition: inset-inline-start var(--mv-dur-slow) var(--mv-ease-standard);
      }

      :host(:dir(rtl)) .mv-measured-marker {
        transform: translate(50%, -50%);
      }

      .mv-range-input {
        box-sizing: border-box;
        display: block;
        position: relative;
        z-index: 3;
        appearance: none;
        -webkit-appearance: none;
        width: 100%;
        height: 100%;
        margin: 0;
        padding: 0;
        background: transparent;
        touch-action: pan-y;
        cursor: pointer;
      }

      .mv-range-input:focus-visible {
        outline: none;
      }

      .mv-range-input:disabled {
        cursor: not-allowed;
      }

      .mv-range-input::-moz-range-track {
        background: transparent;
        border: none;
      }

      /* Keep native thumb transparent while preserving native pointer/touch/keyboard/SR interaction. */
      .mv-range-input::-webkit-slider-thumb {
        box-sizing: border-box;
        appearance: none;
        -webkit-appearance: none;
        width: 16px;
        height: 100%;
        border: 0;
        background: transparent;
        box-shadow: none;
      }

      .mv-range-input::-moz-range-thumb {
        box-sizing: border-box;
        width: 16px;
        height: 100%;
        border: 0;
        background: transparent;
        box-shadow: none;
      }

      .mv-ticks {
        position: relative;
        height: 24px;
        user-select: none;
      }

      .mv-tick {
        appearance: none;
        box-sizing: border-box;
        position: absolute;
        top: 0;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: 24px;
        min-height: 24px;
        margin: 0;
        padding: 2px 4px;
        border: none;
        border-radius: var(--mv-radius-s);
        background: transparent;
        color: var(--mv-subtle-muted);
        font-family: inherit;
        font-size: var(--mv-font-s);
        font-weight: 500;
        line-height: 1.2;
        font-variant-numeric: tabular-nums;
        white-space: nowrap;
        cursor: pointer;
        transform: translateX(-50%);
        transition:
          color var(--mv-dur-normal) var(--mv-ease-standard),
          background-color var(--mv-dur-normal) var(--mv-ease-standard);
      }

      .mv-tick:hover:not(:disabled) {
        color: var(--mv-primary-ink);
        background: var(--mv-state-hover);
      }

      .mv-tick.is-current {
        color: var(--primary-text-color, #212121);
        font-weight: 700;
      }

      .mv-tick:disabled {
        cursor: default;
        opacity: 0.7;
      }

      .mv-tick.is-start {
        justify-content: flex-start;
        padding-inline-start: 0;
        transform: translateX(0);
      }

      .mv-tick.is-end {
        justify-content: flex-end;
        padding-inline-end: 0;
        transform: translateX(-100%);
      }

      :host(:dir(rtl)) .mv-tick {
        transform: translateX(50%);
      }

      :host(:dir(rtl)) .mv-tick.is-start {
        transform: translateX(0);
      }

      :host(:dir(rtl)) .mv-tick.is-end {
        transform: translateX(100%);
      }

      @media (pointer: coarse) {
        .mv-track-shell {
          height: max(40px, var(--mv-slider-height, 40px));
        }
      }

      @media (forced-colors: active) {
        .mv-track-shell {
          border: 1px solid ButtonBorder;
          background: Canvas;
        }

        .mv-fill {
          forced-color-adjust: none;
          background-color: Highlight;
          background-image: none;
        }

        .mv-track-shell.is-auto .mv-fill {
          forced-color-adjust: none;
          background-color: Highlight;
          background-image: repeating-linear-gradient(
            var(--mv-hatch-angle),
            transparent 0 6px,
            HighlightText 6px 9px
          );
          border-block: 2px dashed HighlightText;
        }

        .mv-handle {
          forced-color-adjust: none;
          background: HighlightText;
          outline: 1px solid Highlight;
          box-shadow: none;
        }

        .mv-handle.is-at-min {
          background: CanvasText;
          outline: none;
        }

        .mv-drag-bubble {
          border-color: ButtonBorder;
          background: Canvas;
          color: CanvasText;
          box-shadow: none;
        }

        .mv-measured-marker {
          background: CanvasText;
          border-color: Canvas;
          box-shadow: none;
        }

        .mv-soft-limit-zone {
          border-inline-start: 2px dashed CanvasText;
          background: Canvas;
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .mv-fill,
        .mv-track-shell.is-pending .mv-fill,
        .mv-handle,
        .mv-track-shell.is-dragging .mv-handle,
        .mv-measured-marker,
        .mv-tick {
          transition: none;
          animation: none;
        }
      }
    `,
  ];

  static override properties = {
    value: { type: Number },
    measured: { type: Number },
    measuredText: { type: String },
    min: { type: Number },
    max: { type: Number },
    softMax: { type: Number },
    step: { type: Number },
    tone: { type: String },
    disabled: { type: Boolean },
    invalid: { type: Boolean },
    pending: { type: Boolean },
    paused: { type: Boolean },
    autoModulated: { type: Boolean },
    overrideHint: { type: String },
    label: { type: String },
    description: { type: String },
    unitLabel: { type: String },
    language: { type: String },
    showTicks: { type: Boolean },
    _draft: { state: true },
  };

  declare value: number;
  declare measured: number | null;
  declare measuredText: string;
  declare min: number;
  declare max: number;
  declare softMax: number | null;
  declare step: number;
  declare tone: AirflowSliderTone;
  declare disabled: boolean;
  declare invalid: boolean;
  declare pending: boolean;
  declare paused: boolean;
  declare autoModulated: boolean;
  declare overrideHint: string;
  declare label: string;
  declare description: string;
  declare unitLabel: string;
  declare language: string;
  declare showTicks: boolean;
  declare private _draft: number | null;
  private _keyboardStepping = false;
  private _kbCommitTimer: ReturnType<typeof setTimeout> | null = null;
  private _pendingKeyboardValue: number | null = null;
  private _pointerEndTimer: ReturnType<typeof setTimeout> | null = null;
  private _nativeSuppressTimer: ReturnType<typeof setTimeout> | null = null;
  private _suppressNativeEvents = false;
  private _activePointerId: number | null = null;
  private _capturedPointerId: number | null = null;
  private _pointerInput: HTMLInputElement | null = null;
  private _pointerWindow: Window | null = null;
  private _pointerMode: "none" | "native" | "custom" | "touch-pending" = "none";
  private _pointerStartX = 0;
  private _pointerStartY = 0;
  private _pointerStartValue = 0;
  private _pointerTappedValue = 0;
  private _pointerSawDifferentValue = false;

  constructor() {
    super();
    this.value = 0;
    this.measured = null;
    this.measuredText = "";
    this.min = 0;
    this.max = 100;
    this.softMax = null;
    this.step = 1;
    this.tone = "balanced";
    this.disabled = false;
    this.invalid = false;
    this.pending = false;
    this.paused = false;
    this.autoModulated = false;
    this.overrideHint = "";
    this.label = "Airflow";
    this.description = "";
    this.unitLabel = "m³/h";
    this.language = "";
    this.showTicks = false;
    this._draft = null;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._cancelKeyboardCommit();
    this._cleanupPointerTracking();
    this._draft = null;
  }

  protected override willUpdate(changed: Map<PropertyKey, unknown>): void {
    if (changed.has("disabled") && this.disabled) {
      this._cancelKeyboardCommit();
      this._cleanupPointerTracking();
      this._draft = null;
    }
  }

  private _getWindow(): Window | null {
    return this.ownerDocument?.defaultView ?? (typeof window !== "undefined" ? window : null);
  }

  private _cancelKeyboardCommit(): void {
    this._keyboardStepping = false;
    this._pendingKeyboardValue = null;
    if (this._kbCommitTimer !== null) {
      clearTimeout(this._kbCommitTimer);
      this._kbCommitTimer = null;
    }
  }

  private _clearPointerEndTimer(): void {
    if (this._pointerEndTimer !== null) {
      clearTimeout(this._pointerEndTimer);
      this._pointerEndTimer = null;
    }
  }

  private _clearNativeSuppressTimer(): void {
    if (this._nativeSuppressTimer !== null) {
      clearTimeout(this._nativeSuppressTimer);
      this._nativeSuppressTimer = null;
    }
    this._suppressNativeEvents = false;
  }

  private _armNativeSuppress(): void {
    this._clearNativeSuppressTimer();
    this._suppressNativeEvents = true;
    this._nativeSuppressTimer = unrefTimer(
      setTimeout(() => {
        this._nativeSuppressTimer = null;
        this._suppressNativeEvents = false;
      }, 0),
    );
  }

  private _releasePointerCapture(): void {
    const input = this._pointerInput;
    const pointerId = this._capturedPointerId;
    this._capturedPointerId = null;
    if (input && pointerId !== null && typeof input.releasePointerCapture === "function") {
      try {
        if (typeof input.hasPointerCapture !== "function" || input.hasPointerCapture(pointerId)) {
          input.releasePointerCapture(pointerId);
        }
      } catch {
        // Ignore if capture was already released by the browser.
      }
    }
  }

  private _detachPointerListeners(): void {
    this._releasePointerCapture();
    const win = this._pointerWindow;
    if (win) {
      win.removeEventListener("pointermove", this._onWindowPointerMove);
      win.removeEventListener("pointerup", this._onWindowPointerUp);
      win.removeEventListener("pointercancel", this._onWindowPointerCancel);
      this._pointerWindow = null;
    }
    this._activePointerId = null;
    this._pointerInput = null;
    this._pointerMode = "none";
    this._pointerSawDifferentValue = false;
  }

  private _cleanupPointerTracking(): void {
    this._detachPointerListeners();
    this._clearPointerEndTimer();
    this._clearNativeSuppressTimer();
  }

  private _cancelDraft(): void {
    const hadDraft = this._draft !== null || this._pendingKeyboardValue !== null;
    this._cancelKeyboardCommit();
    this._cleanupPointerTracking();
    if (hadDraft) {
      this._draft = null;
      this.requestUpdate();
      this.dispatchEvent(
        new CustomEvent("airflow-cancel", {
          bubbles: true,
          composed: true,
        }),
      );
    }
  }

  private _emitCommit(next: number): void {
    this._draft = null;
    const ev = new CustomEvent("airflow-commit", {
      detail: { value: next },
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    if (this.dispatchEvent(ev)) {
      this.value = next;
    } else {
      this.requestUpdate();
    }
  }

  private _flushKeyboardCommit(): void {
    const pending = this._pendingKeyboardValue;
    this._cancelKeyboardCommit();
    if (pending !== null && !this.disabled) {
      this._emitCommit(this._clamp(pending));
    }
  }

  private _setPointerPreview(next: number): void {
    if (next !== this._pointerStartValue) {
      this._pointerSawDifferentValue = true;
    }
    if (this._pointerInput) {
      this._pointerInput.value = String(next);
    }
    if (this._draft === next) return;
    this._draft = next;
    this.dispatchEvent(
      new CustomEvent("airflow-preview", {
        detail: { value: next },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _valueFromClientX(clientX: number, rect?: DOMRect): number {
    const box =
      rect ??
      this.shadowRoot?.querySelector<HTMLElement>(".mv-track-shell")?.getBoundingClientRect();
    const { lo, hi } = this._bounds();
    if (!box || box.width <= 0 || !Number.isFinite(clientX)) {
      return this._clamp(this.value);
    }
    const win = this._getWindow();
    const isRtl = win ? win.getComputedStyle(this).direction === "rtl" : false;
    const rawRatio = isRtl ? (box.right - clientX) / box.width : (clientX - box.left) / box.width;
    const ratio = Math.min(1, Math.max(0, rawRatio));
    return this._snapToStep(lo + ratio * (hi - lo));
  }

  private readonly _onWindowPointerMove = (ev: PointerEvent): void => {
    if (this._activePointerId !== null && ev.pointerId !== this._activePointerId) {
      return;
    }
    if (this.disabled || !Number.isFinite(ev.clientX)) return;

    if (this._pointerMode === "touch-pending") {
      const dx = Math.abs(ev.clientX - this._pointerStartX);
      const dy = Math.abs((Number.isFinite(ev.clientY) ? ev.clientY : 0) - this._pointerStartY);
      if (dy > 8 && dy > dx) {
        this._detachPointerListeners();
        return;
      }
      if (dx >= 6 && dx >= dy) {
        this._pointerMode = "custom";
        const input = this._pointerInput;
        if (
          input &&
          typeof ev.pointerId === "number" &&
          typeof input.setPointerCapture === "function"
        ) {
          try {
            input.setPointerCapture(ev.pointerId);
            this._capturedPointerId = ev.pointerId;
          } catch {
            this._capturedPointerId = null;
          }
        }
        this._setPointerPreview(this._valueFromClientX(ev.clientX));
      }
      return;
    }

    if (this._pointerMode === "custom") {
      this._setPointerPreview(this._valueFromClientX(ev.clientX));
    }
  };

  private readonly _onWindowPointerUp = (ev: PointerEvent): void => {
    if (this._activePointerId !== null && ev.pointerId !== this._activePointerId) {
      return;
    }
    const mode = this._pointerMode;
    const startVal = this._pointerStartValue;
    const tappedVal = this._pointerTappedValue;
    const sawDiff = this._pointerSawDifferentValue;
    const draftVal = this._draft;
    const input = this._pointerInput;
    this._detachPointerListeners();

    if (mode === "touch-pending") {
      const finalVal = Number.isFinite(ev.clientX) ? this._valueFromClientX(ev.clientX) : tappedVal;
      this._armNativeSuppress();
      if (input) {
        input.value = String(finalVal);
      }
      if (finalVal !== startVal || this.autoModulated) {
        this._emitCommit(finalVal);
      }
      return;
    }

    if (mode === "custom") {
      const finalVal = draftVal ?? tappedVal;
      this._armNativeSuppress();
      if (finalVal !== startVal || this.autoModulated) {
        this._emitCommit(finalVal);
      } else if (sawDiff) {
        this._cancelDraft();
      } else {
        this._draft = null;
      }
      return;
    }

    if (this._draft !== null) {
      this._clearPointerEndTimer();
      this._pointerEndTimer = unrefTimer(
        setTimeout(() => {
          this._pointerEndTimer = null;
          if (this._draft !== null && this._kbCommitTimer === null) {
            this._cancelDraft();
          }
        }, 0),
      );
    }
  };

  private readonly _onWindowPointerCancel = (ev: PointerEvent): void => {
    if (this._activePointerId !== null && ev.pointerId !== this._activePointerId) {
      return;
    }
    this._onPointerCancel();
  };

  private _onKeyDown(ev: KeyboardEvent): void {
    if (this.disabled || ev.isComposing) return;
    const plain = !ev.altKey && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey;
    if (ev.key === "Escape" && !ev.defaultPrevented && plain) {
      if (this._draft !== null || this._kbCommitTimer !== null) {
        ev.preventDefault();
        ev.stopPropagation();
        this._cancelDraft();
      } else {
        this._keyboardStepping = false;
      }
      return;
    }
    if (ev.key === "Enter" && plain && this._kbCommitTimer !== null) {
      this._flushKeyboardCommit();
      return;
    }
    if (_SLIDER_STEP_KEYS.has(ev.key) && !ev.altKey && !ev.ctrlKey && !ev.metaKey) {
      this._clearPointerEndTimer();
      this._keyboardStepping = true;
    }
  }

  private _onPointerDown(ev: PointerEvent): void {
    if (this.disabled) return;
    if (ev.pointerType === "mouse" && ev.button !== 0) return;
    if (ev.pointerType === "touch" && ev.isPrimary === false) return;
    if (this._pointerWindow !== null) return;
    this._cancelKeyboardCommit();
    this._clearPointerEndTimer();
    this._clearNativeSuppressTimer();
    this._activePointerId = typeof ev.pointerId === "number" ? ev.pointerId : null;
    const win = this._getWindow();
    if (!win) return;

    const input = ev.currentTarget instanceof HTMLInputElement ? ev.currentTarget : null;
    const track = this.shadowRoot?.querySelector<HTMLElement>(".mv-track-shell");
    const trackRect = track?.getBoundingClientRect();
    const isKnownPointerType =
      ev.pointerType === "mouse" || ev.pointerType === "touch" || ev.pointerType === "pen";
    const hasTrackGeometry =
      isKnownPointerType &&
      Boolean(trackRect && trackRect.width > 0) &&
      typeof ev.clientX === "number" &&
      Number.isFinite(ev.clientX);

    this._pointerWindow = win;
    this._pointerInput = input;

    if (!hasTrackGeometry || !trackRect) {
      this._pointerMode = "native";
      win.addEventListener("pointerup", this._onWindowPointerUp);
      win.addEventListener("pointercancel", this._onWindowPointerCancel);
      return;
    }

    this._pointerStartX = ev.clientX;
    this._pointerStartY = Number.isFinite(ev.clientY) ? ev.clientY : 0;
    this._pointerStartValue = this._clamp(this.value);
    this._pointerTappedValue = this._valueFromClientX(ev.clientX, trackRect);
    this._pointerSawDifferentValue = false;

    win.addEventListener("pointermove", this._onWindowPointerMove);
    win.addEventListener("pointerup", this._onWindowPointerUp);
    win.addEventListener("pointercancel", this._onWindowPointerCancel);

    if (ev.pointerType === "touch") {
      // Wait for either horizontal drag intent or single-tap release so vertical page scroll stays smooth.
      this._pointerMode = "touch-pending";
      return;
    }

    // Mouse / pen: immediately update to tapped track coordinate and capture pointer for smooth drag.
    this._pointerMode = "custom";
    ev.preventDefault();
    input?.focus?.({ preventScroll: true });
    if (
      input &&
      typeof ev.pointerId === "number" &&
      typeof input.setPointerCapture === "function"
    ) {
      try {
        input.setPointerCapture(ev.pointerId);
        this._capturedPointerId = ev.pointerId;
      } catch {
        this._capturedPointerId = null;
      }
    }
    this._setPointerPreview(this._pointerTappedValue);
  }

  private _onPointerCancel(): void {
    this._cancelDraft();
  }

  private _onBlur(ev: FocusEvent): void {
    if (ev.relatedTarget instanceof Node && this.shadowRoot?.contains(ev.relatedTarget)) {
      return;
    }
    if (this._kbCommitTimer !== null) {
      this._flushKeyboardCommit();
    } else {
      this._keyboardStepping = false;
    }
  }

  private _bounds(): { lo: number; hi: number } {
    const lo = Number.isFinite(this.min) ? this.min : 0;
    const hi = Number.isFinite(this.max) && this.max > lo ? this.max : Math.max(lo + 1, 100);
    return { lo, hi };
  }

  private _stepValue(): number {
    return Number.isFinite(this.step) && this.step > 0 ? this.step : 1;
  }

  private _stepDecimals(step: number): number {
    if (Number.isInteger(step)) return 0;
    const str = step.toString();
    if (str.includes("e-")) {
      const exp = Number.parseInt(str.split("e-")[1] ?? "0", 10);
      return Number.isFinite(exp) ? Math.min(6, Math.max(0, exp)) : 0;
    }
    const dot = str.indexOf(".");
    return dot === -1 ? 0 : Math.min(6, str.length - dot - 1);
  }

  private _clamp(raw: number): number {
    const { lo, hi } = this._bounds();
    const val = Number.isFinite(raw) ? raw : lo;
    const step = this._stepValue();
    const decimals = this._stepDecimals(step);
    const rounded = decimals > 0 ? Number(val.toFixed(decimals)) : Math.round(val);
    return Math.min(hi, Math.max(lo, rounded));
  }

  private _snapToStep(raw: number): number {
    const { lo, hi } = this._bounds();
    const step = this._stepValue();
    const clamped = Math.min(hi, Math.max(lo, Number.isFinite(raw) ? raw : lo));
    const snapped = lo + Math.round((clamped - lo) / step) * step;
    const decimals = this._stepDecimals(step);
    const rounded = decimals > 0 ? Number(snapped.toFixed(decimals)) : Math.round(snapped);
    return Math.min(hi, Math.max(lo, rounded));
  }

  private _parseInputValue(input: HTMLInputElement): number {
    const raw = input.value.trim() === "" ? Number.NaN : Number(input.value);
    return this._clamp(raw);
  }

  private _percentOf(raw: number): number {
    const { lo, hi } = this._bounds();
    return ((this._clamp(raw) - lo) / (hi - lo)) * 100;
  }

  private _onInput(ev: Event): void {
    if (this.disabled || this._suppressNativeEvents || this._pointerMode === "custom") return;
    const input = ev.target as HTMLInputElement;
    const next = this._parseInputValue(input);
    if (this._draft === next) return;
    this._draft = next;
    this.dispatchEvent(
      new CustomEvent("airflow-preview", {
        detail: { value: next },
        bubbles: true,
        composed: true,
      }),
    );
  }

  private _onChange(ev: Event): void {
    if (this.disabled || this._suppressNativeEvents || this._pointerMode === "custom") return;
    const input = ev.target as HTMLInputElement;
    const next = this._parseInputValue(input);
    this._cleanupPointerTracking();
    if (this._keyboardStepping) {
      this._draft = next;
      this._pendingKeyboardValue = next;
      if (this._kbCommitTimer !== null) {
        clearTimeout(this._kbCommitTimer);
      }
      this._kbCommitTimer = unrefTimer(
        setTimeout(() => {
          this._flushKeyboardCommit();
        }, _KEYBOARD_COMMIT_DELAY_MS),
      );
      return;
    }
    this._cancelKeyboardCommit();
    this._emitCommit(next);
  }

  private _onTickClick(tick: number): void {
    if (this.disabled) return;
    const clamped = this._clamp(tick);
    this._cleanupPointerTracking();
    if (!this.autoModulated && clamped === this._clamp(this.value)) {
      this._cancelDraft();
      return;
    }
    this._cancelKeyboardCommit();
    this._emitCommit(clamped);
  }

  private _tickValues(): number[] {
    const { lo: rawLo, hi: rawHi } = this._bounds();
    const lo = this._clamp(rawLo);
    const hi = this._clamp(rawHi);
    const candidates = [lo, 20, 40, 60, 80, hi];
    const unique: number[] = [];
    for (const tick of candidates) {
      if (tick >= lo && tick <= hi && !unique.includes(tick)) {
        // Skip interior ticks too close to either endpoint (e.g. 80 vs 97 is fine; 95 vs 97 is not).
        if (tick !== lo && tick !== hi && (tick - lo < 12 || hi - tick < 12)) continue;
        unique.push(tick);
      }
    }
    return unique;
  }

  private _formatBubbleValue(val: number, unit: string): string {
    if (!unit) return String(val);
    if (unit === "%") {
      const lang =
        this.language.trim() || this.lang.trim() || this.ownerDocument?.documentElement?.lang || "";
      return isGermanLang(lang) ? `${val}\u00a0%` : `${val}%`;
    }
    return `${val}\u00a0${unit}`;
  }

  protected override render(): TemplateResult {
    const { lo, hi } = this._bounds();
    const active = this._clamp(this._draft ?? this.value);
    const fillPct = this._percentOf(active);
    const fillFrac = fillPct / 100;
    const isAtMin = active <= lo;
    const fillEdgeClass = isAtMin ? "is-at-min" : fillFrac >= 1 ? "is-at-max" : "";
    const clampedMeasured =
      typeof this.measured === "number" && Number.isFinite(this.measured)
        ? this._clamp(this.measured)
        : null;
    const showMeasured =
      clampedMeasured !== null && Math.abs(clampedMeasured - active) >= _MEASURED_MARKER_MIN_DELTA;
    const measuredPct = showMeasured ? this._percentOf(clampedMeasured) : 0;
    const ticks = this.showTicks ? this._tickValues() : [];
    const step = this._stepValue();
    const clampedSoftMax =
      typeof this.softMax === "number" && Number.isFinite(this.softMax) && this.softMax >= lo
        ? this._clamp(this.softMax)
        : null;
    const showSoftLimit = clampedSoftMax !== null && clampedSoftMax < hi;
    const softLimitPct = showSoftLimit ? this._percentOf(clampedSoftMax) : 100;
    const softLimitStyle = `inset-inline-start:${softLimitPct.toFixed(2)}%`;
    const isAutoVisual = this.autoModulated && this._draft === null;
    const hasDescription = this.description.trim().length > 0;
    const showBubble = this._draft !== null;
    const bubbleHint =
      this.autoModulated && this.overrideHint.trim() ? this.overrideHint.trim() : "";
    const tone: AirflowSliderTone =
      this.tone === "supply" || this.tone === "extract" || this.tone === "intensive"
        ? this.tone
        : "balanced";
    const accessibleLabel = this.label.trim() || "Airflow";
    const unit = this.unitLabel.trim();
    const baseValueText = unit ? `${active} ${unit}` : String(active);
    const cleanMeasuredText = typeof this.measuredText === "string" ? this.measuredText.trim() : "";
    const measuredPart = showMeasured && cleanMeasuredText ? ` (${cleanMeasuredText})` : "";
    const overridePart = bubbleHint ? ` — ${bubbleHint}` : "";
    const valueText = `${baseValueText}${measuredPart}${overridePart}`;

    return html`
      <div class="mv-slider-wrap">
        <div class="mv-track-outer">
          ${
            showBubble
              ? html`
                  <div
                    class="mv-drag-bubble"
                    style="inset-inline-start:${fillPct.toFixed(2)}%;--mv-bubble-pct:${fillPct.toFixed(2)}%"
                    aria-hidden="true"
                  >
                    <span>${this._formatBubbleValue(active, unit)}</span>
                    ${
                      bubbleHint
                        ? html`<span class="mv-drag-bubble-hint">${bubbleHint}</span>`
                        : nothing
                    }
                  </div>
                `
              : nothing
          }
          <div
            class="mv-track-shell tone-${tone} ${this.disabled ? "is-disabled" : ""} ${this.pending ? "is-pending" : ""} ${this.paused ? "is-paused" : ""} ${isAutoVisual ? "is-auto" : ""} ${showBubble ? "is-dragging" : ""}"
          >
            <div
              class="mv-fill ${fillEdgeClass}"
              style="--mv-fill-frac:${fillFrac.toFixed(6)}"
            ></div>
            <span
              class="mv-handle ${isAtMin ? "is-at-min" : ""}"
              style="--mv-fill-frac:${fillFrac.toFixed(6)}"
              aria-hidden="true"
            ></span>
            ${
              showSoftLimit
                ? html`<span
                    class="mv-soft-limit-zone"
                    style=${softLimitStyle}
                    aria-hidden="true"
                  ></span>`
                : nothing
            }
            ${
              showMeasured
                ? html`<span
                  class="mv-measured-marker"
                  style="inset-inline-start:clamp(6px, ${measuredPct.toFixed(2)}%, calc(100% - 6px))"
                  aria-hidden="true"
                ></span>`
                : nothing
            }
            <input
              class="mv-range-input"
              type="range"
              min=${lo}
              max=${hi}
              step=${step}
              .value=${live(String(active))}
              ?disabled=${this.disabled}
              aria-label=${accessibleLabel}
              aria-describedby=${hasDescription ? "mv-slider-desc" : nothing}
              aria-invalid=${this.invalid ? "true" : nothing}
              aria-valuetext=${valueText}
              title=${showMeasured && cleanMeasuredText && !showBubble ? cleanMeasuredText : nothing}
              @keydown=${this._onKeyDown}
              @pointerdown=${this._onPointerDown}
              @pointercancel=${this._onPointerCancel}
              @blur=${this._onBlur}
              @input=${this._onInput}
              @change=${this._onChange}
            />
            ${
              hasDescription
                ? html`<span id="mv-slider-desc" class="mv-sr-only">${this.description}</span>`
                : nothing
            }
          </div>
        </div>
        ${
          ticks.length > 0
            ? html`
              <div class="mv-ticks" aria-hidden="true">
                ${ticks.map((tick, idx) => {
                  const pct = this._percentOf(tick);
                  const cls = idx === 0 ? "is-start" : idx === ticks.length - 1 ? "is-end" : "";
                  const tickStyle =
                    idx === 0
                      ? "inset-inline-start:0.00%"
                      : idx === ticks.length - 1
                        ? "inset-inline-start:100.00%"
                        : `inset-inline-start:${pct.toFixed(2)}%`;
                  return html`<button
                    type="button"
                    class="mv-tick ${cls} ${tick === active ? "is-current" : ""}"
                    tabindex="-1"
                    ?disabled=${this.disabled}
                    aria-label="${accessibleLabel}: ${unit ? `${tick} ${unit}` : tick}"
                    style=${tickStyle}
                    @click=${() => this._onTickClick(tick)}
                  >
                    ${tick}
                  </button>`;
                })}
              </div>
            `
            : nothing
        }
      </div>
    `;
  }
}

defineElementOnce("mv-airflow-slider", MeltemAirflowSlider);
