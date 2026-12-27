/**
 * Tactile native-m³/h Airflow Slider (`<mv-airflow-slider>`).
 *
 * Designed specifically for Meltem Modbus units:
 * - Updates preview state smoothly during drag (`airflow-preview`) without
 *   flooding the 19200-baud Modbus bus
 * - Commits once on pointer release or keyboard change (`airflow-commit`)
 * - Optionally displays a contrasting measured-airflow marker on the track
 *   when actual flow differs from the active target
 */

import { css, html, LitElement, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";

import { defineElementOnce } from "../registry.ts";
import { unrefTimer } from "../shared/timer.ts";
import { MV_TOKENS } from "../styles/tokens.ts";

const _KEYBOARD_COMMIT_DELAY_MS = 400;
const _MEASURED_MARKER_MIN_DELTA = 5;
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

function _innerTrackPos(frac: number): string {
  return `calc((100% - var(--mv-thumb-w)) * ${frac.toFixed(6)} + var(--mv-thumb-w) / 2)`;
}

function _outerTrackPos(frac: number): string {
  return `calc((100% - var(--mv-thumb-w) - 2px) * ${frac.toFixed(6)} + var(--mv-thumb-w) / 2 + 1px)`;
}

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
        --mv-thumb-w: var(--mv-thumb-width, 18px);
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
        padding: 4px 8px 2px;
        border-radius: var(--mv-radius-s, 6px);
        border: 1px solid var(--mv-border-strong);
        background: var(--mv-surface-card);
        color: var(--primary-text-color);
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.22);
        font-size: var(--mv-font-xs);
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
        border-radius: var(--mv-track-radius, var(--mv-radius-m, 10px));
        background: var(--mv-surface-subtle);
        border: 1px solid var(--mv-divider);
        overflow: hidden;
        --mv-hatch-angle: -45deg;
        --mv-slider-fill-accent: var(--primary-color, #03a9f4);
        --mv-slider-accent: var(--mv-primary-accent);
      }

      :host(:dir(rtl)) .mv-track-shell {
        --mv-hatch-angle: 45deg;
      }

      .mv-track-shell.tone-supply {
        --mv-slider-fill-accent: var(--mv-supply-color, #0288d1);
        --mv-slider-accent: var(--mv-supply-accent);
      }

      .mv-track-shell.tone-extract {
        --mv-slider-fill-accent: var(--mv-extract-color, #f57c00);
        --mv-slider-accent: var(--mv-extract-accent);
      }

      .mv-track-shell.tone-intensive {
        --mv-slider-fill-accent: var(--mv-intensive-color, #ef6c00);
        --mv-slider-accent: color-mix(
          in srgb,
          var(--mv-intensive-color, #ef6c00) 76%,
          var(--primary-text-color, #212121)
        );
      }

      .mv-track-shell.is-disabled {
        opacity: 0.55;
      }

      .mv-track-shell:has(.mv-range-input:focus-visible) {
        outline: var(--mv-focus-ring);
        outline-offset: 2px;
      }

      .mv-fill {
        box-sizing: border-box;
        position: absolute;
        inset-block: 0;
        inset-inline-start: 0;
        width: calc(
          (100% - var(--mv-thumb-w)) * var(--mv-fill-frac, 0) + var(--mv-thumb-w) / 2 + 1px
        );
        background: color-mix(in srgb, var(--mv-slider-fill-accent) 26%, transparent);
        border-inline-end: 2px solid var(--mv-slider-accent);
        pointer-events: none;
        transition: width 0.08s ease;
      }

      .mv-fill.is-at-min {
        width: 0;
        border-inline-end-width: 0;
      }

      .mv-fill.is-at-max {
        width: 100%;
        border-inline-end-width: 0;
      }

      .mv-track-shell.is-dragging .mv-fill {
        transition: none;
      }

      .mv-track-shell.is-auto .mv-fill {
        background: repeating-linear-gradient(
          var(--mv-hatch-angle),
          color-mix(in srgb, var(--mv-slider-fill-accent) 22%, transparent) 0 5px,
          color-mix(in srgb, var(--mv-slider-fill-accent) 8%, transparent) 5px 10px
        );
        border-inline-end-style: dashed;
      }

      .mv-track-shell.is-auto .mv-range-input::-webkit-slider-thumb {
        background: var(--mv-surface-card);
        border: 2.5px solid var(--mv-slider-accent);
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.32);
      }

      .mv-track-shell.is-auto .mv-range-input::-moz-range-thumb {
        background: var(--mv-surface-card);
        border: 2.5px solid var(--mv-slider-accent);
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.32);
      }

      .mv-soft-limit-zone {
        position: absolute;
        inset-block: 0;
        inset-inline-end: 0;
        background: repeating-linear-gradient(
          var(--mv-hatch-angle),
          color-mix(in srgb, var(--warning-color, #ffa600) 14%, transparent) 0 4px,
          transparent 4px 8px
        );
        border-inline-start: 1.5px dashed var(--mv-warn-accent);
        pointer-events: none;
        z-index: 1;
      }

      .mv-track-shell.is-pending .mv-fill {
        animation: mv-slider-pending 1.2s ease-in-out infinite;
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

      .mv-measured-marker {
        position: absolute;
        top: 50%;
        width: 8px;
        height: 8px;
        border-radius: 50%;
        transform: translate(-50%, -50%);
        background: var(--primary-text-color);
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

      .mv-range-input::-webkit-slider-thumb {
        box-sizing: border-box;
        appearance: none;
        -webkit-appearance: none;
        width: var(--mv-thumb-w);
        height: var(--mv-thumb-height, 26px);
        border-radius: var(--mv-thumb-radius, 6px);
        background: var(--mv-slider-accent);
        border: 0;
        box-shadow:
          0 0 0 1.5px var(--mv-surface-card),
          0 1px 4px rgba(0, 0, 0, 0.32);
      }

      .mv-range-input::-moz-range-thumb {
        box-sizing: border-box;
        width: var(--mv-thumb-w);
        height: var(--mv-thumb-height, 26px);
        border-radius: var(--mv-thumb-radius, 6px);
        background: var(--mv-slider-accent);
        border: 0;
        box-shadow:
          0 0 0 1.5px var(--mv-surface-card),
          0 1px 4px rgba(0, 0, 0, 0.32);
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
        padding: 3px 4px 1px;
        border: none;
        border-radius: var(--mv-radius-s, 6px);
        background: transparent;
        color: var(--mv-subtle-muted);
        font-family: inherit;
        font-size: var(--mv-font-xs);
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
        background: var(--mv-hover-bg);
      }

      .mv-tick.is-current {
        color: var(--primary-text-color);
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

      @media (prefers-reduced-motion: reduce) {
        .mv-fill,
        .mv-track-shell.is-pending .mv-fill,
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
    min: { type: Number },
    max: { type: Number },
    softMax: { type: Number },
    step: { type: Number },
    tone: { type: String },
    disabled: { type: Boolean },
    invalid: { type: Boolean },
    pending: { type: Boolean },
    autoModulated: { type: Boolean },
    overrideHint: { type: String },
    label: { type: String },
    description: { type: String },
    unitLabel: { type: String },
    showTicks: { type: Boolean },
    _draft: { state: true },
  };

  declare value: number;
  declare measured: number | null;
  declare min: number;
  declare max: number;
  declare softMax: number | null;
  declare step: number;
  declare tone: AirflowSliderTone;
  declare disabled: boolean;
  declare invalid: boolean;
  declare pending: boolean;
  declare autoModulated: boolean;
  declare overrideHint: string;
  declare label: string;
  declare description: string;
  declare unitLabel: string;
  declare showTicks: boolean;
  declare private _draft: number | null;
  private _keyboardStepping = false;
  private _kbCommitTimer: ReturnType<typeof setTimeout> | null = null;
  private _pendingKeyboardValue: number | null = null;
  private _pointerEndTimer: ReturnType<typeof setTimeout> | null = null;
  private _activePointerId: number | null = null;
  private _pointerWindow: Window | null = null;

  constructor() {
    super();
    this.value = 0;
    this.measured = null;
    this.min = 0;
    this.max = 100;
    this.softMax = null;
    this.step = 1;
    this.tone = "balanced";
    this.disabled = false;
    this.invalid = false;
    this.pending = false;
    this.autoModulated = false;
    this.overrideHint = "";
    this.label = "Airflow";
    this.description = "";
    this.unitLabel = "m³/h";
    this.showTicks = true;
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

  private _detachPointerListeners(): void {
    const win = this._pointerWindow;
    if (win) {
      win.removeEventListener("pointerup", this._onWindowPointerUp);
      win.removeEventListener("pointercancel", this._onWindowPointerCancel);
      this._pointerWindow = null;
    }
    this._activePointerId = null;
  }

  private _cleanupPointerTracking(): void {
    this._detachPointerListeners();
    this._clearPointerEndTimer();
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

  private readonly _onWindowPointerUp = (ev: PointerEvent): void => {
    if (this._activePointerId !== null && ev.pointerId !== this._activePointerId) {
      return;
    }
    this._detachPointerListeners();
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
    if (this._pointerWindow !== null) return;
    this._cancelKeyboardCommit();
    this._clearPointerEndTimer();
    this._activePointerId = typeof ev.pointerId === "number" ? ev.pointerId : null;
    const win = this._getWindow();
    if (win) {
      this._pointerWindow = win;
      win.addEventListener("pointerup", this._onWindowPointerUp);
      win.addEventListener("pointercancel", this._onWindowPointerCancel);
    }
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

  private _clamp(raw: number): number {
    const { lo, hi } = this._bounds();
    const val = Number.isFinite(raw) ? raw : lo;
    return Math.min(hi, Math.max(lo, Math.round(val)));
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
    if (this.disabled) return;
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
    if (this.disabled) return;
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

  protected override render(): TemplateResult {
    const active = this._clamp(this._draft ?? this.value);
    const fillPct = this._percentOf(active);
    const fillFrac = fillPct / 100;
    const fillEdgeClass = fillFrac <= 0 ? "is-at-min" : fillFrac >= 1 ? "is-at-max" : "";
    const clampedMeasured =
      typeof this.measured === "number" && Number.isFinite(this.measured)
        ? this._clamp(this.measured)
        : null;
    const showMeasured =
      clampedMeasured !== null && Math.abs(clampedMeasured - active) >= _MEASURED_MARKER_MIN_DELTA;
    const measuredFrac = showMeasured ? this._percentOf(clampedMeasured) / 100 : 0;
    const ticks = this.showTicks ? this._tickValues() : [];
    const { lo, hi } = this._bounds();
    const step = Number.isFinite(this.step) && this.step > 0 ? this.step : 1;
    const clampedSoftMax =
      typeof this.softMax === "number" && Number.isFinite(this.softMax) && this.softMax >= lo
        ? this._clamp(this.softMax)
        : null;
    const showSoftLimit = clampedSoftMax !== null && clampedSoftMax < hi;
    const softLimitPct = showSoftLimit ? this._percentOf(clampedSoftMax) : 100;
    const softLimitStyle =
      softLimitPct <= 0
        ? "inset-inline-start:0.00%"
        : `inset-inline-start:${_innerTrackPos(softLimitPct / 100)}`;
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
    const valueText = unit ? `${active} ${unit}` : String(active);

    return html`
      <div class="mv-slider-wrap">
        <div class="mv-track-outer">
          ${
            showBubble
              ? html`
                  <div
                    class="mv-drag-bubble"
                    style="inset-inline-start:${_outerTrackPos(fillFrac)};--mv-bubble-pct:${fillPct.toFixed(2)}%"
                    aria-hidden="true"
                  >
                    <span>${unit ? `${active}\u00a0${unit}` : active}</span>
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
            class="mv-track-shell tone-${tone} ${this.disabled ? "is-disabled" : ""} ${this.pending ? "is-pending" : ""} ${isAutoVisual ? "is-auto" : ""} ${showBubble ? "is-dragging" : ""}"
          >
            <div
              class="mv-fill ${fillEdgeClass}"
              style="--mv-fill-frac:${fillFrac.toFixed(6)}"
            ></div>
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
                  style="inset-inline-start:${_innerTrackPos(measuredFrac)}"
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
              <div class="mv-ticks">
                ${ticks.map((tick, idx) => {
                  const pct = this._percentOf(tick);
                  const cls = idx === 0 ? "is-start" : idx === ticks.length - 1 ? "is-end" : "";
                  const tickStyle =
                    idx === 0
                      ? "inset-inline-start:0.00%"
                      : idx === ticks.length - 1
                        ? "inset-inline-start:100.00%"
                        : `inset-inline-start:${_outerTrackPos(pct / 100)}`;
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
