/**
 * Lightweight, Shadow-DOM-local accessible Tooltip component (`<mv-tooltip>`).
 *
 * Features:
 * - Shadow-DOM-local `aria-describedby` linking trigger and tooltip bubble
 * - Desktop hover + keyboard focus
 * - Touch/mobile tap toggle with `Escape` and outside-tap dismiss
 * - Viewport horizontal clamping and automatic top/bottom flip
 * - Respects `prefers-reduced-motion`
 */

import { css, html, LitElement, nothing, type TemplateResult } from "lit";

import { defineElementOnce } from "../registry.ts";
import { MV_TOKENS } from "../styles/tokens.ts";

export class MeltemTooltip extends LitElement {
  static override styles = [
    MV_TOKENS,
    css`
      :host {
        display: inline-flex;
        align-items: center;
        position: relative;
        vertical-align: middle;
      }

      :host([data-open]) {
        z-index: 50;
      }

      .mv-tip-btn {
        position: relative;
        appearance: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        box-sizing: border-box;
        min-width: var(--mv-tip-size, 18px);
        height: var(--mv-tip-size, 18px);
        margin: 0;
        padding: 0 2px;
        margin-inline-start: var(--mv-tip-gap, 0px);
        border-radius: var(--mv-radius-pill);
        border: 1px solid var(--mv-border-strong);
        background: var(--mv-surface-subtle);
        color: var(--mv-subtle-muted);
        font-family: inherit;
        font-size: var(--mv-tip-font-size, 12px);
        font-weight: 700;
        line-height: 1;
        cursor: help;
        transform: translateY(var(--mv-tip-offset-y, 0px));
        transition: border-color 0.15s ease, color 0.15s ease, background-color 0.15s ease;
      }

      /* Expand touch/pointer hit area to >= 29x29px (WCAG 2.5.8 >= 24px). */
      .mv-tip-btn::after {
        content: "";
        position: absolute;
        inset: -7px;
      }

      .mv-tip-btn:hover,
      .mv-tip-btn[aria-expanded="true"] {
        border-color: var(--primary-color, #03a9f4);
        color: var(--primary-text-color);
        background: color-mix(in srgb, var(--primary-color, #03a9f4) 12%, transparent);
      }

      .mv-tip-bubble {
        position: absolute;
        left: calc(50% + var(--mv-tip-shift, 0px));
        z-index: 40;
        width: max-content;
        max-width: min(260px, 78vw);
        padding: 8px 10px;
        border-radius: 8px;
        border: 1px solid var(--mv-border-strong);
        background: var(--mv-surface-card);
        color: var(--primary-text-color);
        box-shadow: 0 6px 18px rgba(0, 0, 0, 0.22);
        font-size: var(--mv-font-xs);
        font-weight: 400;
        line-height: 1.4;
        text-align: start;
        white-space: normal;
        overflow-wrap: anywhere;
        pointer-events: none;
        display: none;
        opacity: 0;
        transition: opacity 0.14s ease, transform 0.14s ease;
      }

      .mv-tip-bubble.is-top {
        bottom: calc(100% + 7px);
      }

      .mv-tip-bubble.is-top::after,
      .mv-tip-bubble.is-bottom::after {
        content: "";
        position: absolute;
        left: 0;
        right: 0;
        height: 10px;
      }

      .mv-tip-bubble.is-top::after {
        top: 100%;
      }

      .mv-tip-bubble.is-bottom::after {
        bottom: 100%;
      }

      .mv-tip-bubble.is-bottom {
        top: calc(100% + 7px);
      }

      .mv-tip-bubble.is-open {
        display: block;
        opacity: 1;
        pointer-events: auto;
        transform: translateX(-50%) translateY(0);
      }

      @starting-style {
        .mv-tip-bubble.is-open {
          opacity: 0;
        }
        .mv-tip-bubble.is-top.is-open {
          transform: translateX(-50%) translateY(4px);
        }
        .mv-tip-bubble.is-bottom.is-open {
          transform: translateX(-50%) translateY(-4px);
        }
      }

      @media (prefers-reduced-motion: reduce) {
        .mv-tip-bubble,
        .mv-tip-btn {
          transition: none;
        }
      }
    `,
  ];

  static override properties = {
    text: { type: String },
    label: { type: String },
    position: { type: String },
    _open: { state: true },
  };

  declare text: string;
  declare label: string;
  declare position: "top" | "bottom";
  declare private _open: boolean;

  private _pinned = false;
  private _outsideListening = false;

  constructor() {
    super();
    this.text = "";
    this.label = "";
    this.position = "top";
    this._open = false;
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._close();
    this.removeAttribute("data-open");
  }

  protected override willUpdate(changed: Map<PropertyKey, unknown>): void {
    if (changed.has("text") && !this.text && this._open) {
      this._close();
    }
  }

  protected override updated(changed: Map<PropertyKey, unknown>): void {
    if (changed.has("_open")) {
      this.toggleAttribute("data-open", this._open);
    }
    if (changed.has("_open") || this._open) {
      this._syncViewportShift();
    }
  }

  private _syncViewportShift(): void {
    const bubble = this.shadowRoot?.getElementById("mv-tip-bubble");
    if (!bubble) return;
    const basePos = this.position === "bottom" ? "bottom" : "top";
    bubble.classList.toggle("is-top", basePos === "top");
    bubble.classList.toggle("is-bottom", basePos === "bottom");
    bubble.style.setProperty("--mv-tip-shift", "0px");
    if (!this._open || typeof window === "undefined" || !window.innerWidth) return;
    const rect = bubble.getBoundingClientRect();
    if (!rect || rect.width <= 0) return;
    const margin = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight || 0;
    if (basePos === "top" && rect.top < margin) {
      bubble.classList.remove("is-top");
      bubble.classList.add("is-bottom");
    } else if (basePos === "bottom" && vh > 0 && rect.bottom > vh - margin) {
      bubble.classList.remove("is-bottom");
      bubble.classList.add("is-top");
    }
    let shift = 0;
    if (rect.right > vw - margin) {
      shift = vw - margin - rect.right;
    }
    if (rect.left + shift < margin) {
      shift = margin - rect.left;
    }
    if (shift !== 0) {
      bubble.style.setProperty("--mv-tip-shift", `${Math.round(shift)}px`);
    }
  }

  private readonly _onDocPointerDown = (ev: Event): void => {
    const path = typeof ev.composedPath === "function" ? ev.composedPath() : [];
    if (!path.includes(this)) {
      this._close();
    }
  };

  private readonly _onKeyDown = (ev: KeyboardEvent): void => {
    if (ev.key === "Escape" && this._open) {
      ev.stopPropagation();
      this._close();
    }
  };

  private readonly _onWindowResize = (): void => {
    if (this._open) {
      this._syncViewportShift();
    }
  };

  private _addGlobalListeners(): void {
    if (this._outsideListening || typeof document === "undefined") return;
    this._outsideListening = true;
    document.addEventListener("pointerdown", this._onDocPointerDown, true);
    document.addEventListener("keydown", this._onKeyDown, true);
    if (typeof window !== "undefined") {
      window.addEventListener("resize", this._onWindowResize, { passive: true });
    }
  }

  private _removeGlobalListeners(): void {
    if (!this._outsideListening || typeof document === "undefined") return;
    this._outsideListening = false;
    document.removeEventListener("pointerdown", this._onDocPointerDown, true);
    document.removeEventListener("keydown", this._onKeyDown, true);
    if (typeof window !== "undefined") {
      window.removeEventListener("resize", this._onWindowResize);
    }
  }

  private _openTip(): void {
    if (!this.text) return;
    this._open = true;
    this._addGlobalListeners();
  }

  public close(): void {
    this._close();
  }

  private _close(): void {
    this._pinned = false;
    this._open = false;
    this._removeGlobalListeners();
  }

  private _onMouseEnter(): void {
    this._openTip();
  }

  private _onMouseLeave(ev: MouseEvent): void {
    const related = ev.relatedTarget as Node | null;
    if (related && this.shadowRoot?.contains(related)) {
      return;
    }
    if (!this._pinned) {
      this._close();
    }
  }

  private _onFocus(): void {
    this._openTip();
  }

  private _onBlur(ev: FocusEvent): void {
    if (!this._pinned) {
      this._close();
      return;
    }
    const related = ev.relatedTarget as Node | null;
    if (related && !this.contains(related) && !this.shadowRoot?.contains(related)) {
      this._close();
    }
  }

  private _onToggleClick(ev: Event): void {
    ev.stopPropagation();
    if (this._pinned && this._open) {
      this._close();
    } else {
      this._pinned = true;
      this._openTip();
    }
  }

  private _onTriggerKeyDown(ev: KeyboardEvent): void {
    if (ev.key === "Enter" || ev.key === " ") {
      ev.stopPropagation();
    } else if (ev.key === "Tab" && this._open) {
      this._close();
    }
  }

  protected override render(): TemplateResult | typeof nothing {
    if (!this.text) return nothing;
    const pos = this.position === "bottom" ? "bottom" : "top";
    return html`
      <button
        type="button"
        class="mv-tip-btn"
        aria-label=${this.label || "Info"}
        aria-expanded=${this._open ? "true" : "false"}
        aria-describedby=${this._open ? "mv-tip-bubble" : nothing}
        @mouseenter=${this._onMouseEnter}
        @mouseleave=${this._onMouseLeave}
        @focus=${this._onFocus}
        @blur=${this._onBlur}
        @keydown=${this._onTriggerKeyDown}
        @click=${this._onToggleClick}
      >
        <slot>?</slot>
      </button>
      <span
        id="mv-tip-bubble"
        class="mv-tip-bubble is-${pos} ${this._open ? "is-open" : ""}"
        role="tooltip"
        aria-hidden=${this._open ? "false" : "true"}
        @mouseenter=${this._onMouseEnter}
        @mouseleave=${this._onMouseLeave}
      >
        ${this.text}
      </span>
    `;
  }
}

defineElementOnce("mv-tooltip", MeltemTooltip);
