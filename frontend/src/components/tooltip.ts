/**
 * Lightweight, Shadow-DOM-local accessible Tooltip component (`<mv-tooltip>`).
 *
 * Features:
 * - Statically wired Shadow-DOM-local `aria-describedby` so screen readers
 *   announce the tooltip description synchronously on focus
 * - Genuine `>= 24×24px` DOM hitbox (`WCAG 2.2 SC 2.5.8`) around a compact
 *   `18px` visual glyph badge
 * - Desktop hover + keyboard focus without state-machine collisions
 * - Touch/mobile tap toggle with `Escape`, `Tab`, and outside-tap dismiss
 * - Viewport horizontal clamping (`visualViewport`-aware) and automatic top/bottom flip
 * - Respects `prefers-reduced-motion` and WCAG 2.1 AA contrast rules
 */

import { css, html, LitElement, nothing, type TemplateResult } from "lit";

import { defineElementOnce } from "../registry.ts";
import { MV_TOKENS } from "../styles/tokens.ts";

export type TooltipPosition = "top" | "bottom";

interface ViewportBounds {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
  readonly height: number;
}

const VIEWPORT_MARGIN_PX = 8;
const BUBBLE_GAP_PX = 7;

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

      /* Genuine >= 24×24px DOM hitbox (WCAG 2.2 SC 2.5.8) wrapping the visual 18px circle. */
      .mv-tip-btn {
        position: relative;
        appearance: none;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        box-sizing: border-box;
        min-width: var(--mv-tip-hit-size, 24px);
        height: var(--mv-tip-hit-size, 24px);
        margin: 0;
        padding: 0;
        margin-inline-start: var(--mv-tip-gap, 0px);
        border: none;
        border-radius: var(--mv-radius-pill);
        background: transparent;
        color: var(--mv-subtle-muted);
        font-family: inherit;
        cursor: help;
        touch-action: manipulation;
        transform: translateY(var(--mv-tip-offset-y, 0px));
      }

      .mv-tip-glyph {
        box-sizing: border-box;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        min-width: var(--mv-tip-size, 18px);
        height: var(--mv-tip-size, 18px);
        padding: 0 2px;
        border-radius: var(--mv-radius-pill);
        border: 1px solid var(--mv-tip-border, var(--mv-control-border));
        background: var(--mv-tip-bg, var(--mv-surface-tonal));
        color: var(--mv-tip-color, var(--mv-subtle-muted));
        font-size: var(--mv-tip-font-size, 12px);
        font-weight: 700;
        line-height: 1;
        transition:
          border-color var(--mv-dur-normal) var(--mv-ease-standard),
          color var(--mv-dur-normal) var(--mv-ease-standard),
          background-color var(--mv-dur-normal) var(--mv-ease-standard);
      }

      .mv-tip-btn:hover .mv-tip-glyph,
      .mv-tip-btn[aria-expanded="true"] .mv-tip-glyph {
        border-color: var(--mv-primary-accent);
        color: var(--primary-text-color, #212121);
        background: var(--mv-active-fill);
      }

      .mv-tip-bubble {
        position: absolute;
        left: calc(50% + var(--mv-tip-shift, 0px));
        z-index: 40;
        box-sizing: border-box;
        width: max-content;
        max-width: min(260px, 78vw, calc(100vw - 16px));
        padding: 8px 10px;
        border-radius: var(--mv-radius-s);
        border: 1px solid var(--mv-border-strong);
        background: var(--mv-surface-card);
        color: var(--primary-text-color, #212121);
        box-shadow: var(--mv-shadow-popover);
        font-size: var(--mv-font-xs);
        font-weight: 400;
        line-height: 1.4;
        text-align: start;
        white-space: normal;
        overflow-wrap: anywhere;
        pointer-events: none;
        display: none;
        opacity: 0;
        transition:
          opacity var(--mv-dur-fast) var(--mv-ease-standard),
          transform var(--mv-dur-fast) var(--mv-ease-standard);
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
        .mv-tip-glyph {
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
  declare position: TooltipPosition;
  declare private _open: boolean;

  private _pinned = false;
  private _hovered = false;
  private _focused = false;
  private _listeningDoc: Document | null = null;
  private _listeningWin: Window | null = null;
  private _listeningViewport: VisualViewport | null = null;

  constructor() {
    super();
    this.text = "";
    this.label = "";
    this.position = "top";
    this._open = false;
  }

  private get _cleanText(): string {
    return typeof this.text === "string" ? this.text.trim() : "";
  }

  private get _accessibleLabel(): string {
    const clean = typeof this.label === "string" ? this.label.trim() : "";
    return clean || "Info";
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (this._open) {
      this._addGlobalListeners();
      this._syncViewportShift();
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._close();
    this.removeAttribute("data-open");
  }

  protected override willUpdate(changed: Map<PropertyKey, unknown>): void {
    if (changed.has("text") && !this._cleanText && this._open) {
      this._close();
    }
  }

  protected override updated(changed: Map<PropertyKey, unknown>): void {
    if (changed.has("_open") || this.hasAttribute("data-open") !== this._open) {
      this.toggleAttribute("data-open", this._open);
    }
    if (changed.has("_open") || this._open) {
      this._syncViewportShift();
    }
  }

  private _isInternalNode(target: EventTarget | null): boolean {
    if (!(target instanceof Node)) return false;
    return this.contains(target) || Boolean(this.shadowRoot?.contains(target));
  }

  private _getViewportBounds(doc: Document, win: Window | null): ViewportBounds | null {
    if (!win) return null;
    const vv = win.visualViewport;
    if (vv && vv.width > 0) {
      return {
        left: vv.offsetLeft,
        right: vv.offsetLeft + vv.width,
        top: vv.offsetTop,
        bottom: vv.offsetTop + vv.height,
        height: vv.height,
      };
    }
    const width = doc.documentElement?.clientWidth || win.innerWidth || 0;
    if (width <= 0) return null;
    const height = doc.documentElement?.clientHeight || win.innerHeight || 0;
    return { left: 0, right: width, top: 0, bottom: height, height };
  }

  private _applyPlacement(bubble: HTMLElement, placement: TooltipPosition): void {
    bubble.classList.toggle("is-top", placement === "top");
    bubble.classList.toggle("is-bottom", placement === "bottom");
  }

  private _resolvePlacement(
    basePos: TooltipPosition,
    rect: DOMRect,
    hostRect: DOMRect,
    vp: ViewportBounds,
  ): TooltipPosition {
    const hasHostGeometry = hostRect.height > 0;
    const settledTop = hasHostGeometry ? hostRect.top - BUBBLE_GAP_PX - rect.height : rect.top;
    const settledBottom = hasHostGeometry
      ? hostRect.bottom + BUBBLE_GAP_PX + rect.height
      : rect.bottom;

    if (basePos === "top" && settledTop < vp.top + VIEWPORT_MARGIN_PX) {
      const fitsBelow = vp.height <= 0 || settledBottom <= vp.bottom - VIEWPORT_MARGIN_PX;
      const moreRoomBelow = !hasHostGeometry || vp.bottom - hostRect.bottom > hostRect.top - vp.top;
      if (fitsBelow || moreRoomBelow) {
        return "bottom";
      }
    } else if (
      basePos === "bottom" &&
      vp.height > 0 &&
      settledBottom > vp.bottom - VIEWPORT_MARGIN_PX
    ) {
      const fitsAbove = settledTop >= vp.top + VIEWPORT_MARGIN_PX;
      const moreRoomAbove = !hasHostGeometry || hostRect.top - vp.top > vp.bottom - hostRect.bottom;
      if (fitsAbove || moreRoomAbove) {
        return "top";
      }
    }
    return basePos;
  }

  private _syncViewportShift(): void {
    const bubble = this.shadowRoot?.getElementById("mv-tip-bubble");
    if (!bubble) return;
    const basePos: TooltipPosition = this.position === "bottom" ? "bottom" : "top";
    bubble.style.setProperty("--mv-tip-shift", "0px");
    if (!this._open || !this.isConnected) {
      this._applyPlacement(bubble, basePos);
      return;
    }
    const doc = this.ownerDocument;
    const vp = this._getViewportBounds(doc, doc.defaultView);
    const rect = vp ? bubble.getBoundingClientRect() : null;
    if (!vp || !rect || rect.width <= 0 || rect.height <= 0) {
      this._applyPlacement(bubble, basePos);
      return;
    }

    const placement = this._resolvePlacement(basePos, rect, this.getBoundingClientRect(), vp);
    this._applyPlacement(bubble, placement);

    let shift = 0;
    if (rect.right > vp.right - VIEWPORT_MARGIN_PX) {
      shift = Math.floor(vp.right - VIEWPORT_MARGIN_PX - rect.right);
    }
    if (rect.left + shift < vp.left + VIEWPORT_MARGIN_PX) {
      shift = Math.ceil(vp.left + VIEWPORT_MARGIN_PX - rect.left);
    }
    if (shift !== 0) {
      bubble.style.setProperty("--mv-tip-shift", `${shift}px`);
    }
  }

  private readonly _onDocPointerDown = (ev: Event): void => {
    if (!ev.composedPath().includes(this)) {
      this._close();
    }
  };

  private readonly _onKeyDown = (ev: KeyboardEvent): void => {
    if (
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
    ev.stopPropagation();
    this._close();
  };

  private readonly _onViewportChange = (): void => {
    this._syncViewportShift();
  };

  private _addGlobalListeners(): void {
    if (!this.isConnected) return;
    const doc = this.ownerDocument;
    const win = doc.defaultView;
    const vv = win?.visualViewport ?? null;
    if (
      this._listeningDoc === doc &&
      this._listeningWin === win &&
      this._listeningViewport === vv
    ) {
      return;
    }
    this._removeGlobalListeners();
    doc.addEventListener("pointerdown", this._onDocPointerDown, true);
    doc.addEventListener("keydown", this._onKeyDown, true);
    doc.addEventListener("scroll", this._onViewportChange, { capture: true, passive: true });
    this._listeningDoc = doc;
    if (win) {
      win.addEventListener("resize", this._onViewportChange, { passive: true });
      this._listeningWin = win;
    }
    if (vv) {
      vv.addEventListener("resize", this._onViewportChange, { passive: true });
      vv.addEventListener("scroll", this._onViewportChange, { passive: true });
      this._listeningViewport = vv;
    }
  }

  private _removeGlobalListeners(): void {
    if (this._listeningDoc) {
      this._listeningDoc.removeEventListener("pointerdown", this._onDocPointerDown, true);
      this._listeningDoc.removeEventListener("keydown", this._onKeyDown, true);
      this._listeningDoc.removeEventListener("scroll", this._onViewportChange, true);
      this._listeningDoc = null;
    }
    if (this._listeningWin) {
      this._listeningWin.removeEventListener("resize", this._onViewportChange);
      this._listeningWin = null;
    }
    if (this._listeningViewport) {
      this._listeningViewport.removeEventListener("resize", this._onViewportChange);
      this._listeningViewport.removeEventListener("scroll", this._onViewportChange);
      this._listeningViewport = null;
    }
  }

  private _openTip(): void {
    if (!this._cleanText) return;
    this._open = true;
    this._addGlobalListeners();
  }

  public close(): void {
    this._close();
  }

  private _close(): void {
    this._pinned = false;
    this._hovered = false;
    this._focused = false;
    this._open = false;
    this._removeGlobalListeners();
  }

  private _onMouseEnter(): void {
    this._hovered = true;
    this._openTip();
  }

  private _onMouseLeave(ev: MouseEvent): void {
    if (this._isInternalNode(ev.relatedTarget)) {
      return;
    }
    this._hovered = false;
    if (!this._pinned && !this._focused) {
      this._close();
    }
  }

  private _onFocus(): void {
    this._focused = true;
    this._openTip();
  }

  private _onBlur(ev: FocusEvent): void {
    this._focused = false;
    if (!this._pinned) {
      if (!this._hovered) {
        this._close();
      }
      return;
    }
    if (ev.relatedTarget && !this._isInternalNode(ev.relatedTarget)) {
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
    if (ev.isComposing || ev.altKey || ev.ctrlKey || ev.metaKey) return;
    if (ev.key === "Enter" || ev.key === " ") {
      ev.stopPropagation();
    } else if (ev.key === "Tab" && this._open) {
      this._close();
    }
  }

  protected override render(): TemplateResult | typeof nothing {
    const cleanText = this._cleanText;
    if (!cleanText) return nothing;
    const pos: TooltipPosition = this.position === "bottom" ? "bottom" : "top";
    return html`
      <button
        type="button"
        class="mv-tip-btn"
        aria-label=${this._accessibleLabel}
        aria-expanded=${this._open ? "true" : "false"}
        aria-describedby="mv-tip-bubble"
        @mouseenter=${this._onMouseEnter}
        @mouseleave=${this._onMouseLeave}
        @focus=${this._onFocus}
        @blur=${this._onBlur}
        @keydown=${this._onTriggerKeyDown}
        @click=${this._onToggleClick}
      >
        <span class="mv-tip-glyph"><slot>?</slot></span>
      </button>
      <span
        id="mv-tip-bubble"
        class="mv-tip-bubble is-${pos} ${this._open ? "is-open" : ""}"
        role="tooltip"
        @mouseenter=${this._onMouseEnter}
        @mouseleave=${this._onMouseLeave}
      >
        ${cleanText}
      </span>
    `;
  }
}

defineElementOnce("mv-tooltip", MeltemTooltip);

declare global {
  interface HTMLElementTagNameMap {
    "mv-tooltip": MeltemTooltip;
  }
}
