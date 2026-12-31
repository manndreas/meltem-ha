/**
 * Reusable desktop popout boundary clamping and vertical auto-flip helper.
 *
 * Keeps `position: absolute` popout panels inside both their card container and
 * the viewport (preserving >= 8px horizontal edge margin and >= 64px top
 * clearance for Home Assistant's sticky 56px topbar) without affecting mobile
 * inline (`position: static`) drawers or colliding with CSS `transform` enter
 * animations.
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

export type PopoutPlacement = "above" | "below";

export interface PopoutClampOptions {
  /** Preferred vertical placement when headroom allows (defaults to `"below"`). */
  readonly preferredPlacement?: PopoutPlacement;
  /** Positioned anchor element to flip relative to (defaults to `panel.offsetParent ?? panel.parentElement`). */
  readonly anchor?: Element | null;
  /** Minimum horizontal margin from viewport edges in px (defaults to `8`). */
  readonly viewportMargin?: number;
  /** Minimum horizontal inset from card bounds in px (defaults to `8`). */
  readonly cardInset?: number;
  /** Minimum clearance from the top of the viewport in px for HA's 56px sticky topbar (defaults to `64`). */
  readonly topClearance?: number;
  /** Gap between anchor and popout in px (defaults to `8`). */
  readonly gap?: number;
}

export interface PopoutTarget {
  readonly panel: HTMLElement | null | undefined;
  readonly preferredPlacement?: PopoutPlacement;
  readonly anchor?: Element | null;
}

export interface PopoutClampResult {
  readonly applied: boolean;
  readonly shiftX: number;
  readonly placement: PopoutPlacement | null;
}

export type PopoutPositionHost = ReactiveControllerHost &
  HTMLElement & {
    readonly shadowRoot: ShadowRoot | null;
  };

const _DEFAULT_VIEWPORT_MARGIN = 8;
const _DEFAULT_CARD_INSET = 8;
const _DEFAULT_TOP_CLEARANCE = 64;
const _DEFAULT_GAP = 8;

function _resetPopoutStyles(panel: HTMLElement): void {
  panel.removeAttribute("data-popout-shifted");
  panel.removeAttribute("data-popout-placement");
  panel.style.removeProperty("--mv-popout-shift-x");
}

function _resolveWindow(el: Element): Window | null {
  return el.ownerDocument?.defaultView ?? (typeof window !== "undefined" ? window : null);
}

/**
 * Clamp a floating popout panel horizontally within both `container` (usually
 * `<ha-card>`) and the visible viewport, and flip vertically (`data-popout-placement`)
 * when there is insufficient headroom in the preferred direction.
 *
 * No-ops and clears positioning attributes when `panel` is not `position: absolute`
 * or `position: fixed` (e.g. mobile inline drawers).
 */
export function clampPopoutToBounds(
  panel: HTMLElement,
  container: Element | null,
  opts: PopoutClampOptions = {},
): PopoutClampResult {
  const win = _resolveWindow(panel);
  if (!win || !panel.isConnected) {
    _resetPopoutStyles(panel);
    return { applied: false, shiftX: 0, placement: null };
  }

  const pos = win.getComputedStyle(panel).position;
  if (pos !== "absolute" && pos !== "fixed") {
    _resetPopoutStyles(panel);
    return { applied: false, shiftX: 0, placement: null };
  }

  const viewportMargin = opts.viewportMargin ?? _DEFAULT_VIEWPORT_MARGIN;
  const requestedCardInset = opts.cardInset ?? _DEFAULT_CARD_INSET;
  const topClearance = opts.topClearance ?? _DEFAULT_TOP_CLEARANCE;
  const gap = opts.gap ?? _DEFAULT_GAP;
  const preferred: PopoutPlacement = opts.preferredPlacement ?? "below";

  // Clear previous horizontal shift before measuring the natural CSS-anchored box.
  panel.removeAttribute("data-popout-shifted");
  panel.style.removeProperty("--mv-popout-shift-x");

  const vv = win.visualViewport;
  const vpLeft = (vv?.offsetLeft ?? 0) + viewportMargin;
  const vpRight = (vv?.offsetLeft ?? 0) + (vv?.width ?? win.innerWidth) - viewportMargin;
  const vpTop = (vv?.offsetTop ?? 0) + topClearance;
  const vpBottom = (vv?.offsetTop ?? 0) + (vv?.height ?? win.innerHeight) - viewportMargin;

  // Resolve vertical placement before horizontal clamping so layout settles in one pass.
  const anchor = opts.anchor ?? panel.offsetParent ?? panel.parentElement;
  let placement: PopoutPlacement = preferred;
  if (anchor && typeof anchor.getBoundingClientRect === "function") {
    const anchorRect = anchor.getBoundingClientRect();
    const panelHeight = panel.offsetHeight || panel.getBoundingClientRect().height;
    const spaceAbove = anchorRect.top - vpTop - gap;
    const spaceBelow = vpBottom - anchorRect.bottom - gap;
    if (preferred === "above") {
      placement = spaceAbove >= panelHeight || spaceAbove >= spaceBelow ? "above" : "below";
    } else {
      placement = spaceBelow >= panelHeight || spaceBelow >= spaceAbove ? "below" : "above";
    }
  }
  panel.dataset.popoutPlacement = placement;

  const panelRect = panel.getBoundingClientRect();
  if (panelRect.width <= 0 && panelRect.height <= 0) {
    return { applied: true, shiftX: 0, placement };
  }

  let boundLeft = vpLeft;
  let boundRight = vpRight;
  if (container && typeof container.getBoundingClientRect === "function") {
    const cardRect = container.getBoundingClientRect();
    if (cardRect.width > 0) {
      const effectiveInset = Math.min(
        requestedCardInset,
        Math.max(0, (cardRect.width - panelRect.width) / 2),
      );
      const cardLeft = cardRect.left + effectiveInset;
      const cardRight = cardRect.right - effectiveInset;
      const mergedLeft = Math.max(vpLeft, cardLeft);
      const mergedRight = Math.min(vpRight, cardRight);
      if (mergedRight >= mergedLeft) {
        boundLeft = mergedLeft;
        boundRight = mergedRight;
      }
    }
  }

  let shiftX = 0;
  if (panelRect.right > boundRight) {
    shiftX -= panelRect.right - boundRight;
  }
  if (panelRect.left + shiftX < boundLeft) {
    shiftX += boundLeft - (panelRect.left + shiftX);
  }
  const roundedShiftX = Math.abs(shiftX) < 0.5 ? 0 : Math.round(shiftX);
  if (roundedShiftX !== 0) {
    panel.style.setProperty("--mv-popout-shift-x", `${roundedShiftX}px`);
    panel.setAttribute("data-popout-shifted", "");
  }

  return { applied: true, shiftX: roundedShiftX, placement };
}

/**
 * Lit `ReactiveController` that keeps active desktop popouts clamped inside
 * card & viewport bounds on open and passive `resize` / `scroll` events.
 */
export class PopoutPositionController implements ReactiveController {
  private readonly _host: PopoutPositionHost;
  private _getTargets: (() => readonly PopoutTarget[]) | null = null;
  private _listeningWindow: Window | null = null;
  private _listeningViewport: VisualViewport | null = null;
  private _rafId: number | null = null;
  private _connected: boolean;

  constructor(host: PopoutPositionHost) {
    this._host = host;
    this._connected = host.isConnected;
    host.addController(this);
  }

  get active(): boolean {
    return this._listeningWindow !== null;
  }

  private readonly _schedulePosition = (): void => {
    if (!this._connected || !this._getTargets || this._rafId !== null) return;
    const win = this._listeningWindow ?? _resolveWindow(this._host);
    if (!win || typeof win.requestAnimationFrame !== "function") {
      this._positionNow();
      return;
    }
    this._rafId = win.requestAnimationFrame(() => {
      this._rafId = null;
      this._positionNow();
    });
  };

  private _cancelRaf(): void {
    if (this._rafId === null) return;
    const win = this._listeningWindow ?? _resolveWindow(this._host);
    win?.cancelAnimationFrame?.(this._rafId);
    this._rafId = null;
  }

  private _positionNow(): void {
    if (!this._connected || !this._getTargets) return;
    const container = this._host.shadowRoot?.querySelector("ha-card") ?? this._host;
    for (const target of this._getTargets()) {
      if (!target.panel) continue;
      clampPopoutToBounds(target.panel, container, {
        preferredPlacement: target.preferredPlacement,
        anchor: target.anchor,
      });
    }
  }

  private _attach(): void {
    const win = this._connected && this._getTargets ? _resolveWindow(this._host) : null;
    if (!win) {
      this._detach();
      return;
    }
    if (this._listeningWindow === win) return;
    this._detach();
    win.addEventListener("resize", this._schedulePosition, { passive: true });
    win.addEventListener("scroll", this._schedulePosition, { passive: true, capture: true });
    this._listeningWindow = win;
    const vv = win.visualViewport ?? null;
    if (vv) {
      vv.addEventListener("resize", this._schedulePosition, { passive: true });
      vv.addEventListener("scroll", this._schedulePosition, { passive: true });
      this._listeningViewport = vv;
    }
  }

  private _detach(): void {
    this._cancelRaf();
    const vv = this._listeningViewport;
    if (vv) {
      this._listeningViewport = null;
      vv.removeEventListener("resize", this._schedulePosition);
      vv.removeEventListener("scroll", this._schedulePosition);
    }
    const win = this._listeningWindow;
    if (win) {
      this._listeningWindow = null;
      win.removeEventListener("resize", this._schedulePosition);
      win.removeEventListener("scroll", this._schedulePosition, { capture: true });
    }
  }

  /**
   * Synchronize popout positioning with the card's current open state.
   * Positions synchronously so `await card.updateComplete` observes clamped
   * geometry immediately on the first paint.
   */
  sync(enabled: false): void;
  sync(enabled: boolean, getTargets: () => readonly PopoutTarget[]): void;
  sync(enabled: boolean, getTargets?: () => readonly PopoutTarget[]): void {
    if (!enabled || !getTargets) {
      this.stop();
      return;
    }
    this._getTargets = getTargets;
    this._attach();
    this._positionNow();
  }

  stop(): void {
    this._getTargets = null;
    this._detach();
  }

  hostConnected(): void {
    this._connected = true;
    this._attach();
    this._positionNow();
  }

  hostDisconnected(): void {
    this._connected = false;
    this._detach();
  }
}
