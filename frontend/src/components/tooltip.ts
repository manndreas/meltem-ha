/**
 * Lightweight, Shadow-DOM-local accessible Tooltip component (`<mv-tooltip>`).
 *
 * Features:
 * - Native Top-Layer Popover API (`popover="manual"`) so open tooltips escape
 *   card stacking contexts, container queries, and `overflow: hidden` ancestors
 *   without relying on fragile card-level `z-index` elevation hacks
 * - Graceful feature-detected fallback when the Popover API is unavailable
 * - Statically wired Shadow-DOM-local `aria-describedby` (plain) and
 *   `aria-controls` / `role="region"` with optional `<slot name="content">` (rich)
 * - Genuine `>= 24×24px` DOM hitbox (`WCAG 2.2 SC 2.5.8`) around a compact
 *   `18px` visual glyph badge
 * - Desktop hover (with WCAG 1.4.13 hover bridge) + keyboard focus without
 *   state-machine collisions, plus touch/mobile tap toggle with `Escape`, `Tab`,
 *   and outside-tap dismiss
 * - Viewport-clamped fixed positioning (`visualViewport`-aware, RTL-first
 *   reading-start edge pinning), automatic top/bottom flip, and capture-phase
 *   scroll tracking/dismissal when the trigger scrolls out of view
 * - Respects `prefers-reduced-motion`, `forced-colors`, and WCAG 2.1 AA contrast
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
const CLIP_OVERFLOWS = new Set(["auto", "scroll", "hidden", "clip"]);

// Track the single currently open tooltip instance across the document so
// opening a second tooltip immediately dismisses any previously active one.
let _activeTooltip: MeltemTooltip | null = null;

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

      /* Fallback stacking elevation when native Top-Layer Popover API is absent. */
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

      /* Reset UA [popover] centering/scrolling so fixed coordinates & ::after hover bridge work. */
      .mv-tip-bubble {
        position: fixed;
        inset: auto;
        margin: 0;
        overflow: visible;
        left: calc(var(--mv-tip-x, 0px) + var(--mv-tip-shift, 0px));
        top: var(--mv-tip-y, 0px);
        z-index: 40;
        box-sizing: border-box;
        width: max-content;
        max-width: min(260px, calc(var(--mv-tip-vp-width, 100vw) - 24px));
        padding: 8px 10px;
        border-radius: var(--mv-radius-s);
        border: 1px solid var(--mv-border-overlay);
        background: var(--mv-surface-overlay);
        color: var(--primary-text-color, #212121);
        box-shadow: var(--mv-shadow-popover);
        font-size: var(--mv-font-s);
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

      .mv-tip-bubble.is-rich {
        max-width: min(300px, calc(var(--mv-tip-vp-width, 100vw) - 24px));
        padding: 10px 12px;
      }

      /* Invisible bridge across the 7px gap so hover transfers into the bubble (WCAG 1.4.13). */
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

      @media (forced-colors: active) {
        .mv-tip-glyph {
          border-color: ButtonBorder;
          background: ButtonFace;
          color: ButtonText;
        }

        .mv-tip-btn:hover .mv-tip-glyph,
        .mv-tip-btn[aria-expanded="true"] .mv-tip-glyph {
          forced-color-adjust: none;
          border-color: Highlight;
          background: Highlight;
          color: HighlightText;
          box-shadow: none;
        }

        .mv-tip-bubble {
          border-color: CanvasText;
          background: Canvas;
          color: CanvasText;
          box-shadow: none;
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
    rich: { type: Boolean },
    _open: { state: true },
  };

  declare text: string;
  declare label: string;
  declare position: TooltipPosition;
  declare rich: boolean;
  declare private _open: boolean;

  private _pinned = false;
  private _hovered = false;
  private _focused = false;
  private _popoverShown = false;
  private _suppressNextFocusOpen = false;
  private _listeningDoc: Document | null = null;
  private _listeningWin: Window | null = null;
  private _listeningViewport: VisualViewport | null = null;
  private _listeningShadowRoots: ShadowRoot[] = [];
  private _scrollRafId: number | null = null;
  private _scrollRafWin: Window | null = null;

  constructor() {
    super();
    this.text = "";
    this.label = "";
    this.position = "top";
    this.rich = false;
    this._open = false;
  }

  private get _cleanText(): string {
    return typeof this.text === "string" ? this.text.trim() : "";
  }

  private get _isRich(): boolean {
    return this.rich || this.querySelector('[slot="content"]') !== null;
  }

  private get _hasContent(): boolean {
    return this._isRich || this._cleanText.length > 0;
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
    if ((changed.has("text") || changed.has("rich")) && !this._hasContent && this._open) {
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
    let current: Node | null = target instanceof Node ? target : null;
    while (current) {
      if (this.contains(current) || this.shadowRoot?.contains(current)) {
        return true;
      }
      const root = current.getRootNode();
      current = root instanceof ShadowRoot ? root.host : null;
    }
    return false;
  }

  private _parentElementAcrossShadow(el: Element): Element | null {
    if (el.parentElement) return el.parentElement;
    const root = el.getRootNode();
    return root instanceof ShadowRoot ? root.host : null;
  }

  private _isNativePopoverOpen(bubble: HTMLElement): boolean {
    try {
      return bubble.matches(":popover-open");
    } catch {
      return false;
    }
  }

  private _showNativePopover(bubble: HTMLElement): void {
    if (typeof bubble.showPopover !== "function") return;
    if (this._popoverShown || this._isNativePopoverOpen(bubble)) return;
    try {
      bubble.showPopover();
      this._popoverShown = true;
    } catch {
      this._popoverShown = false;
    }
  }

  private _hideNativePopover(bubble?: HTMLElement | null): void {
    const target = bubble ?? this.shadowRoot?.getElementById("mv-tip-bubble");
    const wasShown = this._popoverShown;
    this._popoverShown = false;
    if (!target || typeof target.hidePopover !== "function") return;
    if (!wasShown && !this._isNativePopoverOpen(target)) return;
    try {
      target.hidePopover();
    } catch {
      // Ignore InvalidStateError if already hidden or disconnected.
    }
  }

  private _getAnchorRect(): DOMRect {
    const btn = this.shadowRoot?.querySelector<HTMLButtonElement>("button.mv-tip-btn");
    if (btn) {
      const btnRect = btn.getBoundingClientRect();
      if (btnRect.width > 0 || btnRect.height > 0) {
        return btnRect;
      }
    }
    return this.getBoundingClientRect();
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

  private _isAnchorOutOfView(anchorRect: DOMRect, vp: ViewportBounds, win: Window): boolean {
    if (anchorRect.width <= 0 && anchorRect.height <= 0) return false;
    if (anchorRect.right <= vp.left || anchorRect.left >= vp.right) return true;
    if (vp.height > 0 && (anchorRect.bottom <= vp.top || anchorRect.top >= vp.bottom)) {
      return true;
    }
    let cur = this._parentElementAcrossShadow(this);
    while (cur && cur !== this.ownerDocument.body && cur !== this.ownerDocument.documentElement) {
      const style = win.getComputedStyle(cur);
      const clipsX = CLIP_OVERFLOWS.has(style.overflowX);
      const clipsY = CLIP_OVERFLOWS.has(style.overflowY);
      if (clipsX || clipsY) {
        const clipRect = cur.getBoundingClientRect();
        if (clipRect.width > 0 || clipRect.height > 0) {
          if (clipsX && (anchorRect.right <= clipRect.left || anchorRect.left >= clipRect.right)) {
            return true;
          }
          if (clipsY && (anchorRect.bottom <= clipRect.top || anchorRect.top >= clipRect.bottom)) {
            return true;
          }
        }
      }
      cur = this._parentElementAcrossShadow(cur);
    }
    return false;
  }

  private _applyPlacement(bubble: HTMLElement, placement: TooltipPosition): void {
    bubble.classList.toggle("is-top", placement === "top");
    bubble.classList.toggle("is-bottom", placement === "bottom");
  }

  private _resolvePlacement(
    basePos: TooltipPosition,
    rect: DOMRect,
    anchorRect: DOMRect,
    vp: ViewportBounds,
  ): TooltipPosition {
    const hasAnchorGeometry = anchorRect.height > 0;
    const settledTop = hasAnchorGeometry ? anchorRect.top - BUBBLE_GAP_PX - rect.height : rect.top;
    const settledBottom = hasAnchorGeometry
      ? anchorRect.bottom + BUBBLE_GAP_PX + rect.height
      : rect.bottom;

    if (basePos === "top" && settledTop < vp.top + VIEWPORT_MARGIN_PX) {
      const fitsBelow = vp.height <= 0 || settledBottom <= vp.bottom - VIEWPORT_MARGIN_PX;
      const moreRoomBelow =
        !hasAnchorGeometry || vp.bottom - anchorRect.bottom > anchorRect.top - vp.top;
      if (fitsBelow || moreRoomBelow) {
        return "bottom";
      }
    } else if (
      basePos === "bottom" &&
      vp.height > 0 &&
      settledBottom > vp.bottom - VIEWPORT_MARGIN_PX
    ) {
      const fitsAbove = settledTop >= vp.top + VIEWPORT_MARGIN_PX;
      const moreRoomAbove =
        !hasAnchorGeometry || anchorRect.top - vp.top > vp.bottom - anchorRect.bottom;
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
      this._hideNativePopover(bubble);
      this._applyPlacement(bubble, basePos);
      return;
    }

    const doc = this.ownerDocument;
    const win = doc.defaultView;
    const vp = this._getViewportBounds(doc, win);
    if (!vp || !win) {
      this._showNativePopover(bubble);
      this._applyPlacement(bubble, basePos);
      return;
    }
    bubble.style.setProperty("--mv-tip-vp-width", `${Math.floor(vp.right - vp.left)}px`);

    // Promote to the Top Layer before reading getBoundingClientRect() because a
    // closed [popover] renders as display: none and reports zero geometry.
    this._showNativePopover(bubble);

    const anchorRect = this._getAnchorRect();
    const hasAnchorGeometry = anchorRect.width > 0 || anchorRect.height > 0;
    if (hasAnchorGeometry) {
      bubble.style.setProperty("--mv-tip-x", `${anchorRect.left + anchorRect.width / 2}px`);
    }

    const rect = bubble.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      this._applyPlacement(bubble, basePos);
      return;
    }

    const placement = this._resolvePlacement(basePos, rect, anchorRect, vp);
    this._applyPlacement(bubble, placement);

    if (hasAnchorGeometry) {
      const y =
        placement === "top"
          ? anchorRect.top - BUBBLE_GAP_PX - rect.height
          : anchorRect.bottom + BUBBLE_GAP_PX;
      bubble.style.setProperty("--mv-tip-y", `${y}px`);
    }

    const isRtl = win.getComputedStyle(this).direction === "rtl";
    let shift = 0;
    // Clamp inline-end first, then inline-start, so over-wide bubbles pin the reading start edge.
    if (isRtl) {
      if (rect.left < vp.left + VIEWPORT_MARGIN_PX) {
        shift = Math.ceil(vp.left + VIEWPORT_MARGIN_PX - rect.left);
      }
      if (rect.right + shift > vp.right - VIEWPORT_MARGIN_PX) {
        shift = Math.floor(vp.right - VIEWPORT_MARGIN_PX - rect.right);
      }
    } else {
      if (rect.right > vp.right - VIEWPORT_MARGIN_PX) {
        shift = Math.floor(vp.right - VIEWPORT_MARGIN_PX - rect.right);
      }
      if (rect.left + shift < vp.left + VIEWPORT_MARGIN_PX) {
        shift = Math.ceil(vp.left + VIEWPORT_MARGIN_PX - rect.left);
      }
    }
    if (shift !== 0) {
      bubble.style.setProperty("--mv-tip-shift", `${shift}px`);
    }
  }

  private _hasFocusInSlottedContent(): boolean {
    const root = this.getRootNode();
    const active =
      root instanceof ShadowRoot ? root.activeElement : this.ownerDocument.activeElement;
    return active !== null && active !== this && this.contains(active);
  }

  private _collectAncestorShadowRoots(): ShadowRoot[] {
    const roots: ShadowRoot[] = [];
    let node: Node = this;
    while (true) {
      const root = node.getRootNode();
      if (!(root instanceof ShadowRoot)) break;
      roots.push(root);
      node = root.host;
    }
    return roots;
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
    const restoreFocus = this._isRich && this._hasFocusInSlottedContent();
    ev.preventDefault();
    ev.stopPropagation();
    this._close();
    if (restoreFocus) {
      this._suppressNextFocusOpen = true;
      try {
        this.shadowRoot?.querySelector<HTMLButtonElement>("button.mv-tip-btn")?.focus();
      } finally {
        this._suppressNextFocusOpen = false;
      }
    }
  };

  private readonly _onViewportChange = (): void => {
    this._syncViewportShift();
  };

  private _cancelScrollRaf(): void {
    if (this._scrollRafId === null) return;
    this._scrollRafWin?.cancelAnimationFrame?.(this._scrollRafId);
    this._scrollRafId = null;
    this._scrollRafWin = null;
  }

  private _flushScrollUpdate(): void {
    if (!this._open || !this.isConnected) return;
    const doc = this.ownerDocument;
    const win = doc.defaultView;
    const vp = this._getViewportBounds(doc, win);
    if (vp && win && this._isAnchorOutOfView(this._getAnchorRect(), vp, win)) {
      this._close();
      return;
    }
    this._syncViewportShift();
  }

  private readonly _onScroll = (): void => {
    if (!this._open || !this.isConnected || this._scrollRafId !== null) return;
    const win = this._listeningWin ?? this.ownerDocument.defaultView;
    if (!win || typeof win.requestAnimationFrame !== "function") {
      this._flushScrollUpdate();
      return;
    }
    this._scrollRafWin = win;
    this._scrollRafId = win.requestAnimationFrame(() => {
      this._scrollRafId = null;
      this._scrollRafWin = null;
      this._flushScrollUpdate();
    });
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
    doc.addEventListener("scroll", this._onScroll, { capture: true, passive: true });
    this._listeningDoc = doc;
    for (const root of this._collectAncestorShadowRoots()) {
      root.addEventListener("scroll", this._onScroll, { capture: true, passive: true });
      this._listeningShadowRoots.push(root);
    }
    if (win) {
      win.addEventListener("resize", this._onViewportChange, { passive: true });
      this._listeningWin = win;
    }
    if (vv) {
      vv.addEventListener("resize", this._onViewportChange, { passive: true });
      vv.addEventListener("scroll", this._onScroll, { passive: true });
      this._listeningViewport = vv;
    }
  }

  private _removeGlobalListeners(): void {
    this._cancelScrollRaf();
    if (this._listeningDoc) {
      this._listeningDoc.removeEventListener("pointerdown", this._onDocPointerDown, true);
      this._listeningDoc.removeEventListener("keydown", this._onKeyDown, true);
      this._listeningDoc.removeEventListener("scroll", this._onScroll, true);
      this._listeningDoc = null;
    }
    for (const root of this._listeningShadowRoots) {
      root.removeEventListener("scroll", this._onScroll, true);
    }
    this._listeningShadowRoots = [];
    if (this._listeningWin) {
      this._listeningWin.removeEventListener("resize", this._onViewportChange);
      this._listeningWin = null;
    }
    if (this._listeningViewport) {
      this._listeningViewport.removeEventListener("resize", this._onViewportChange);
      this._listeningViewport.removeEventListener("scroll", this._onScroll);
      this._listeningViewport = null;
    }
  }

  private _openTip(): void {
    if (!this._hasContent) return;
    if (_activeTooltip && _activeTooltip !== this) {
      _activeTooltip.close();
    }
    _activeTooltip = this;
    this._open = true;
    this._addGlobalListeners();
  }

  public close(): void {
    this._close();
  }

  private _close(): void {
    if (_activeTooltip === this) {
      _activeTooltip = null;
    }
    this._pinned = false;
    this._hovered = false;
    this._focused = false;
    this._open = false;
    this._hideNativePopover();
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
    if (this._suppressNextFocusOpen) return;
    this._focused = true;
    this._openTip();
  }

  private _onBlur(ev: FocusEvent): void {
    if (this._isInternalNode(ev.relatedTarget)) {
      return;
    }
    this._focused = false;
    if (!this._pinned) {
      if (!this._hovered) {
        this._close();
      }
      return;
    }
    if (ev.relatedTarget) {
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
    } else if (ev.key === "Tab" && this._open && !this._isRich) {
      this._close();
    }
  }

  private _onBubbleClick(ev: Event): void {
    ev.stopPropagation();
  }

  protected override render(): TemplateResult | typeof nothing {
    if (!this._hasContent) return nothing;
    const isRich = this._isRich;
    const cleanText = this._cleanText;
    const pos: TooltipPosition = this.position === "bottom" ? "bottom" : "top";
    return html`
      <button
        type="button"
        class="mv-tip-btn"
        aria-label=${this._accessibleLabel}
        aria-expanded=${this._open ? "true" : "false"}
        aria-controls=${isRich ? "mv-tip-bubble" : nothing}
        aria-describedby=${isRich ? nothing : "mv-tip-bubble"}
        @mouseenter=${this._onMouseEnter}
        @mouseleave=${this._onMouseLeave}
        @focus=${this._onFocus}
        @blur=${this._onBlur}
        @keydown=${this._onTriggerKeyDown}
        @click=${this._onToggleClick}
      >
        <span class="mv-tip-glyph"><slot>?</slot></span>
      </button>
      <div
        id="mv-tip-bubble"
        popover="manual"
        class="mv-tip-bubble is-${pos} ${isRich ? "is-rich" : ""} ${this._open ? "is-open" : ""}"
        role=${isRich ? "region" : "tooltip"}
        aria-label=${isRich ? this._accessibleLabel : nothing}
        @mouseenter=${this._onMouseEnter}
        @mouseleave=${this._onMouseLeave}
        @focusout=${this._onBlur}
        @click=${this._onBubbleClick}
      >
        ${isRich ? html`<slot name="content">${cleanText}</slot>` : cleanText}
      </div>
    `;
  }
}

defineElementOnce("mv-tooltip", MeltemTooltip);

declare global {
  interface HTMLElementTagNameMap {
    "mv-tooltip": MeltemTooltip;
  }
}
