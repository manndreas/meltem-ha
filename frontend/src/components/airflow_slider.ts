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

import { unrefTimer } from "../cards/shared.ts";
import { defineElementOnce } from "../registry.ts";
import { MV_TOKENS } from "../styles/tokens.ts";

const _KEYBOARD_COMMIT_DELAY_MS = 400;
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
        gap: 4px;
      }

      .mv-track-shell {
        box-sizing: border-box;
        position: relative;
        height: var(--mv-slider-height, 40px);
        border-radius: var(--mv-track-radius, var(--mv-radius-m, 10px));
        background: var(--mv-surface-subtle);
        border: 1px solid var(--mv-divider);
        overflow: hidden;
        --mv-slider-accent: var(--primary-color, #03a9f4);
      }

      .mv-track-shell.tone-supply {
        --mv-slider-accent: var(--mv-supply-color, #0288d1);
      }

      .mv-track-shell.tone-extract {
        --mv-slider-accent: var(--mv-extract-color, #f57c00);
      }

      .mv-track-shell.tone-intensive {
        --mv-slider-accent: var(--mv-intensive-color, #ef6c00);
      }

      .mv-track-shell.is-disabled {
        opacity: 0.55;
      }

      .mv-track-shell:has(.mv-range-input:focus-visible) {
        outline: var(--mv-focus-ring);
        outline-offset: 2px;
      }

      .mv-fill {
        position: absolute;
        inset-block: 0;
        inset-inline-start: 0;
        background: color-mix(in srgb, var(--mv-slider-accent) 26%, transparent);
        border-inline-end: 2px solid var(--mv-slider-accent);
        pointer-events: none;
        transition: width 0.08s ease;
      }

      .mv-track-shell.is-auto .mv-fill {
        background: color-mix(in srgb, var(--mv-slider-accent) 18%, transparent);
        border-inline-end-style: dashed;
      }

      .mv-soft-limit-zone {
        position: absolute;
        inset-block: 0;
        inset-inline-end: 0;
        background: repeating-linear-gradient(
          -45deg,
          color-mix(in srgb, var(--warning-color, #f59e0b) 14%, transparent) 0 4px,
          transparent 4px 8px
        );
        border-inline-start: 1.5px dashed color-mix(in srgb, var(--warning-color, #f59e0b) 75%, transparent);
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
        cursor: pointer;
      }

      .mv-range-input:focus-visible {
        outline: none;
      }

      .mv-range-input:disabled {
        cursor: not-allowed;
      }

      .mv-range-input::-webkit-slider-thumb {
        appearance: none;
        -webkit-appearance: none;
        width: var(--mv-thumb-width, 18px);
        height: var(--mv-thumb-height, 26px);
        border-radius: var(--mv-thumb-radius, 6px);
        background: var(--mv-slider-accent);
        border: 2px solid var(--mv-surface-card);
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.32);
      }

      .mv-range-input::-moz-range-thumb {
        width: var(--mv-thumb-width, 18px);
        height: var(--mv-thumb-height, 26px);
        border-radius: var(--mv-thumb-radius, 6px);
        background: var(--mv-slider-accent);
        border: 2px solid var(--mv-surface-card);
        box-shadow: 0 1px 4px rgba(0, 0, 0, 0.32);
      }

      .mv-ticks {
        position: relative;
        height: 16px;
        font-size: var(--mv-font-xs);
        line-height: 16px;
        color: var(--secondary-text-color);
        font-variant-numeric: tabular-nums;
        user-select: none;
      }

      .mv-tick {
        position: absolute;
        transform: translateX(-50%);
        white-space: nowrap;
      }

      .mv-tick.is-start {
        transform: translateX(0);
      }

      .mv-tick.is-end {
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

      .mv-sr-only {
        position: absolute;
        width: 1px;
        height: 1px;
        padding: 0;
        margin: -1px;
        overflow: hidden;
        clip-path: inset(50%);
        white-space: nowrap;
        border: 0;
      }

      @media (prefers-reduced-motion: reduce) {
        .mv-fill,
        .mv-track-shell.is-pending .mv-fill {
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
  declare label: string;
  declare description: string;
  declare unitLabel: string;
  declare showTicks: boolean;
  declare private _draft: number | null;
  private _keyboardStepping = false;
  private _kbCommitTimer: ReturnType<typeof setTimeout> | null = null;
  private _pendingKeyboardValue: number | null = null;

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
    this.label = "Airflow";
    this.description = "";
    this.unitLabel = "m³/h";
    this.showTicks = true;
    this._draft = null;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._cancelKeyboardCommit();
    this._draft = null;
  }

  protected override willUpdate(changed: Map<PropertyKey, unknown>): void {
    if (changed.has("disabled") && this.disabled) {
      this._cancelKeyboardCommit();
      this._draft = null;
    }
  }

  private _cancelKeyboardCommit(): void {
    this._keyboardStepping = false;
    this._pendingKeyboardValue = null;
    if (this._kbCommitTimer !== null) {
      clearTimeout(this._kbCommitTimer);
      this._kbCommitTimer = null;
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
      this._emitCommit(pending);
    }
  }

  private _onKeyDown(ev: KeyboardEvent): void {
    if (_SLIDER_STEP_KEYS.has(ev.key)) {
      this._keyboardStepping = true;
    }
  }

  private _onPointerDown(): void {
    this._cancelKeyboardCommit();
  }

  private _onPointerCancel(): void {
    this._cancelKeyboardCommit();
    if (this._draft !== null) {
      this._draft = null;
      this.dispatchEvent(
        new CustomEvent("airflow-cancel", {
          bubbles: true,
          composed: true,
        }),
      );
    }
  }

  private _onBlur(): void {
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

  private _percentOf(raw: number): number {
    const { lo, hi } = this._bounds();
    return ((this._clamp(raw) - lo) / (hi - lo)) * 100;
  }

  private _onInput(ev: Event): void {
    if (this.disabled) return;
    const input = ev.target as HTMLInputElement;
    const next = this._clamp(Number(input.value));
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
    const next = this._clamp(Number(input.value));
    if (this._keyboardStepping) {
      this._draft = next;
      this._pendingKeyboardValue = next;
      if (this._kbCommitTimer !== null) {
        clearTimeout(this._kbCommitTimer);
      }
      this._kbCommitTimer = setTimeout(() => {
        this._flushKeyboardCommit();
      }, _KEYBOARD_COMMIT_DELAY_MS);
      unrefTimer(this._kbCommitTimer);
      return;
    }
    this._cancelKeyboardCommit();
    this._emitCommit(next);
  }

  private _tickValues(): number[] {
    const { lo: rawLo, hi: rawHi } = this._bounds();
    const lo = this._clamp(rawLo);
    const hi = this._clamp(rawHi);
    const candidates = [lo, 20, 40, 60, 80, hi];
    const unique: number[] = [];
    for (const tick of candidates) {
      if (tick >= lo && tick <= hi && !unique.includes(tick)) {
        // Skip interior tick if it sits too close to max (e.g. 80 vs 97 is fine; 95 vs 97 is not).
        if (tick !== lo && tick !== hi && hi - tick < 12) continue;
        unique.push(tick);
      }
    }
    return unique;
  }

  protected override render(): TemplateResult {
    const active = this._draft ?? this._clamp(this.value);
    const fillPct = this._percentOf(active);
    const showMeasured =
      typeof this.measured === "number" &&
      Number.isFinite(this.measured) &&
      Math.abs(this.measured - active) >= 2;
    const measuredPct = showMeasured ? this._percentOf(this.measured as number) : 0;
    const ticks = this.showTicks ? this._tickValues() : [];
    const { lo, hi } = this._bounds();
    const step = Number.isFinite(this.step) && this.step > 0 ? this.step : 1;
    const showSoftLimit =
      typeof this.softMax === "number" &&
      Number.isFinite(this.softMax) &&
      this.softMax >= lo &&
      this.softMax < hi;
    const softLimitPct = showSoftLimit ? this._percentOf(this.softMax as number) : 100;
    const isAutoVisual = this.autoModulated && this._draft === null;
    const hasDescription = this.description.trim().length > 0;

    return html`
      <div class="mv-slider-wrap">
        <div
          class="mv-track-shell tone-${this.tone} ${this.disabled ? "is-disabled" : ""} ${this.pending ? "is-pending" : ""} ${isAutoVisual ? "is-auto" : ""}"
        >
          <div class="mv-fill" style="width:${fillPct.toFixed(2)}%"></div>
          ${
            showSoftLimit
              ? html`<span
                  class="mv-soft-limit-zone"
                  style="inset-inline-start:${softLimitPct.toFixed(2)}%"
                  aria-hidden="true"
                ></span>`
              : nothing
          }
          ${
            showMeasured
              ? html`<span
                class="mv-measured-marker"
                style="inset-inline-start:${measuredPct.toFixed(2)}%"
                title="${Math.round(this.measured as number)} ${this.unitLabel}"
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
            aria-label=${this.label}
            aria-describedby=${hasDescription ? "mv-slider-desc" : nothing}
            aria-invalid=${this.invalid ? "true" : nothing}
            aria-valuetext="${active} ${this.unitLabel}"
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
        ${
          ticks.length > 0
            ? html`
              <div class="mv-ticks" aria-hidden="true">
                ${ticks.map((tick, idx) => {
                  const pct = this._percentOf(tick);
                  const cls = idx === 0 ? "is-start" : idx === ticks.length - 1 ? "is-end" : "";
                  return html`<span
                    class="mv-tick ${cls}"
                    style="inset-inline-start:${pct.toFixed(2)}%"
                    >${tick}</span
                  >`;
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
