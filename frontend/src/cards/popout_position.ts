/**
 * Reusable popout & dropdown menu boundary clamping, vertical auto-flip, and
 * native Top-Layer Popover promotion helper.
 *
 * - Keeps `position: absolute` popout panels inside both their card container
 *   and the viewport (preserving >= 8px horizontal edge margin and >= 64px top
 *   clearance for Home Assistant's sticky 56px topbar) without affecting mobile
 *   inline (`position: static`) drawers or colliding with CSS `transform` enter
 *   animations.
 * - Promotes floating menu panels (`topLayer: true`) into the browser Top Layer
 *   via `popover="manual"` + `showPopover()` when supported (with graceful
 *   `position: fixed` fallback in older browsers / headless DOM shims),
 *   computing viewport-clamped `top`, `left`, and `max-height` so menus never
 *   overflow off-screen or get clipped by `overflow: hidden` ancestors.
 * - Tracks scroll events across ancestor Shadow DOM boundaries as well as
 *   `window` and `visualViewport`.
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
  /** Promote the panel into the browser Top Layer with fixed viewport-clamped coordinates. */
  readonly topLayer?: boolean;
  /** Horizontal alignment relative to anchor for top-layer menus (`"start"` or `"end"`). */
  readonly align?: "start" | "end";
  /** Maximum menu height cap in px for top-layer menus (defaults to `420`). */
  readonly maxHeight?: number;
  /** Minimum menu width in px for top-layer menus (defaults to `220`). */
  readonly minWidth?: number;
}

export interface PopoutTarget {
  readonly panel: HTMLElement | null | undefined;
  readonly preferredPlacement?: PopoutPlacement;
  readonly anchor?: Element | null;
  /** Promote this floating panel into the browser Top Layer (`popover="manual"` / `position: fixed`). */
  readonly topLayer?: boolean;
  /** Horizontal edge alignment relative to `anchor` when `topLayer` is enabled. */
  readonly align?: "start" | "end";
  /** Maximum menu height in px when `topLayer` is enabled (defaults to `420`). */
  readonly maxHeight?: number;
  /** Minimum menu width in px when `topLayer` is enabled (defaults to `220`). */
  readonly minWidth?: number;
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
const _DEFAULT_TOP_LAYER_GAP = 6;
const _DEFAULT_TOP_LAYER_VERTICAL_MARGIN = 12;
const _DEFAULT_TOP_LAYER_MAX_HEIGHT = 420;
const _DEFAULT_TOP_LAYER_MIN_WIDTH = 220;
const _MIN_COMFORTABLE_MENU_SPACE = 120;

function _isNativePopoverOpen(panel: HTMLElement): boolean {
  try {
    return panel.matches(":popover-open");
  } catch {
    return false;
  }
}

function _promoteToTopLayer(panel: HTMLElement): void {
  if (typeof panel.showPopover !== "function") return;
  if (!panel.hasAttribute("popover")) {
    panel.setAttribute("popover", "manual");
  }
  if (_isNativePopoverOpen(panel)) return;
  try {
    panel.showPopover();
  } catch {
    // Fallback to fixed positioning when showPopover() rejects in unsupported/detached states.
  }
}

function _demoteFromTopLayer(panel: HTMLElement): void {
  if (typeof panel.hidePopover === "function" && _isNativePopoverOpen(panel)) {
    try {
      panel.hidePopover();
    } catch {
      // Ignore InvalidStateError if already hidden or disconnected.
    }
  }
  panel.removeAttribute("data-popout-top-layer");
  panel.style.removeProperty("position");
  panel.style.removeProperty("inset");
  panel.style.removeProperty("margin");
  panel.style.removeProperty("top");
  panel.style.removeProperty("left");
  panel.style.removeProperty("min-width");
  panel.style.removeProperty("max-width");
  panel.style.removeProperty("max-height");
  panel.style.removeProperty("overflow-y");
  panel.style.removeProperty("overflow-x");
  panel.style.removeProperty("overscroll-behavior");
}

function _resetPopoutStyles(panel: HTMLElement): void {
  panel.removeAttribute("data-popout-shifted");
  panel.removeAttribute("data-popout-placement");
  panel.style.removeProperty("--mv-popout-shift-x");
  if (typeof panel.hasAttribute === "function" && panel.hasAttribute("data-popout-top-layer")) {
    _demoteFromTopLayer(panel);
  }
}

function _resolveWindow(el: Element): Window | null {
  return el.ownerDocument?.defaultView ?? (typeof window !== "undefined" ? window : null);
}

function _collectAncestorShadowRoots(node: Node): ShadowRoot[] {
  const roots: ShadowRoot[] = [];
  let current: Node = node;
  while (true) {
    const root = current.getRootNode();
    if (!(root instanceof ShadowRoot)) break;
    roots.push(root);
    current = root.host;
  }
  return roots;
}

function _clampTopLayerPopout(
  panel: HTMLElement,
  win: Window,
  opts: PopoutClampOptions,
): PopoutClampResult {
  const viewportMargin = opts.viewportMargin ?? _DEFAULT_VIEWPORT_MARGIN;
  const verticalMargin = _DEFAULT_TOP_LAYER_VERTICAL_MARGIN;
  const gap = opts.gap ?? _DEFAULT_TOP_LAYER_GAP;
  const preferred: PopoutPlacement = opts.preferredPlacement ?? "below";
  const maxHeightOpt = opts.maxHeight ?? _DEFAULT_TOP_LAYER_MAX_HEIGHT;
  const minWidthOpt = opts.minWidth ?? _DEFAULT_TOP_LAYER_MIN_WIDTH;

  const vv = win.visualViewport;
  const rawVpLeft = vv?.offsetLeft ?? 0;
  const rawVpTop = vv?.offsetTop ?? 0;
  const rawVpWidth = vv?.width ?? win.innerWidth;
  const rawVpHeight = vv?.height ?? win.innerHeight;
  const vpLeft = rawVpLeft + viewportMargin;
  const vpRight = rawVpLeft + rawVpWidth - viewportMargin;
  const vpTop = rawVpTop + (opts.topClearance ?? verticalMargin);
  const vpBottom = rawVpTop + rawVpHeight - verticalMargin;
  const maxAllowedWidth = Math.max(120, Math.floor(rawVpWidth - viewportMargin * 2));
  const maxHeightCap = Math.min(maxHeightOpt, Math.max(80, Math.floor(rawVpHeight - 24)));

  // Promote to Top Layer before measuring geometry because closed `[popover]` is `display: none`.
  _promoteToTopLayer(panel);

  panel.setAttribute("data-popout-top-layer", "");
  panel.removeAttribute("data-popout-shifted");
  panel.style.removeProperty("--mv-popout-shift-x");
  panel.style.position = "fixed";
  panel.style.inset = "auto";
  panel.style.margin = "0";
  panel.style.overflowY = "auto";
  panel.style.overflowX = "hidden";
  panel.style.overscrollBehavior = "contain";
  panel.style.maxWidth = `${maxAllowedWidth}px`;

  const anchor = opts.anchor ?? panel.parentElement;
  const anchorRect =
    anchor && typeof anchor.getBoundingClientRect === "function"
      ? anchor.getBoundingClientRect()
      : null;

  if (anchorRect && anchorRect.width > 0) {
    const resolvedMinWidth = Math.min(
      Math.max(minWidthOpt, Math.round(anchorRect.width)),
      maxAllowedWidth,
    );
    panel.style.minWidth = `${resolvedMinWidth}px`;
  } else {
    panel.style.minWidth = `${Math.min(minWidthOpt, maxAllowedWidth)}px`;
  }

  // Temporarily remove maxHeight to measure the menu's full natural content height.
  panel.style.removeProperty("max-height");
  const measuredRect = panel.getBoundingClientRect();
  const naturalHeight = Math.max(panel.scrollHeight, panel.offsetHeight, measuredRect.height);

  if (!anchorRect || (anchorRect.width <= 0 && anchorRect.height <= 0)) {
    panel.style.maxHeight = `${maxHeightCap}px`;
    panel.dataset.popoutPlacement = preferred;
    return { applied: true, shiftX: 0, placement: preferred };
  }

  const spaceBelow = Math.max(0, Math.floor(vpBottom - (anchorRect.bottom + gap)));
  const spaceAbove = Math.max(0, Math.floor(anchorRect.top - gap - vpTop));
  const desiredHeight = Math.min(naturalHeight, maxHeightCap);

  let placement: PopoutPlacement = preferred;
  if (preferred === "above") {
    placement = spaceAbove >= desiredHeight || spaceAbove >= spaceBelow ? "above" : "below";
  } else {
    placement = spaceBelow >= desiredHeight || spaceBelow >= spaceAbove ? "below" : "above";
  }
  panel.dataset.popoutPlacement = placement;

  let finalMaxHeight: number;
  let renderedHeight: number;
  let top: number;
  const totalVpHeight = Math.max(48, Math.floor(vpBottom - vpTop));

  if (placement === "below") {
    if (spaceBelow >= _MIN_COMFORTABLE_MENU_SPACE || spaceBelow >= desiredHeight) {
      finalMaxHeight = Math.min(maxHeightCap, Math.max(48, spaceBelow));
      renderedHeight = Math.min(naturalHeight, finalMaxHeight);
      top = anchorRect.bottom + gap;
    } else {
      finalMaxHeight = Math.min(maxHeightCap, totalVpHeight);
      renderedHeight = Math.min(naturalHeight, finalMaxHeight);
      top = vpBottom - renderedHeight;
    }
  } else if (spaceAbove >= _MIN_COMFORTABLE_MENU_SPACE || spaceAbove >= desiredHeight) {
    finalMaxHeight = Math.min(maxHeightCap, Math.max(48, spaceAbove));
    renderedHeight = Math.min(naturalHeight, finalMaxHeight);
    top = anchorRect.top - gap - renderedHeight;
  } else {
    finalMaxHeight = Math.min(maxHeightCap, totalVpHeight);
    renderedHeight = Math.min(naturalHeight, finalMaxHeight);
    top = Math.min(anchorRect.top - gap - renderedHeight, vpBottom - renderedHeight);
  }

  top = Math.max(vpTop, Math.min(top, vpBottom - renderedHeight));
  panel.style.maxHeight = `${Math.max(48, Math.floor(finalMaxHeight))}px`;
  panel.style.top = `${Math.round(top)}px`;

  // Re-read width after maxHeight/scrollbar settles so horizontal clamping stays exact.
  const settledWidth = Math.min(
    panel.getBoundingClientRect().width || minWidthOpt,
    maxAllowedWidth,
  );
  const isRtl = win.getComputedStyle(panel).direction === "rtl";
  const alignStart = opts.align === "start" || panel.classList.contains("is-align-start");
  const preferredLeft = alignStart
    ? isRtl
      ? anchorRect.right - settledWidth
      : anchorRect.left
    : isRtl
      ? anchorRect.left
      : anchorRect.right - settledWidth;
  const clampedLeft = Math.max(vpLeft, Math.min(preferredLeft, vpRight - settledWidth));
  panel.style.left = `${Math.round(clampedLeft)}px`;

  return { applied: true, shiftX: 0, placement };
}

/**
 * Clamp a floating popout panel horizontally within both `container` (usually
 * `<ha-card>`) and the visible viewport, and flip vertically (`data-popout-placement`)
 * when there is insufficient headroom in the preferred direction.
 *
 * When `opts.topLayer` is `true`, promotes the panel into the browser Top Layer
 * (`popover="manual"` when supported, with `position: fixed` fallback) and clamps
 * `top`, `left`, and `max-height` directly within the viewport.
 *
 * No-ops and clears positioning attributes when `panel` is not `position: absolute`
 * or `position: fixed` (e.g. mobile inline drawers) unless `opts.topLayer` is set.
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

  if (opts.topLayer) {
    return _clampTopLayerPopout(panel, win, opts);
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
  private _listeningShadowRoots: ShadowRoot[] = [];
  private readonly _promotedPanels = new Set<HTMLElement>();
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

  private _demoteAllPromoted(): void {
    for (const panel of this._promotedPanels) {
      _demoteFromTopLayer(panel);
    }
    this._promotedPanels.clear();
  }

  private _positionNow(): void {
    if (!this._connected || !this._getTargets) return;
    const container = this._host.shadowRoot?.querySelector("ha-card") ?? this._host;
    const activePromoted = new Set<HTMLElement>();
    for (const target of this._getTargets()) {
      if (!target.panel) continue;
      clampPopoutToBounds(target.panel, container, {
        preferredPlacement: target.preferredPlacement,
        anchor: target.anchor,
        topLayer: target.topLayer,
        align: target.align,
        maxHeight: target.maxHeight,
        minWidth: target.minWidth,
      });
      if (target.topLayer && target.panel.isConnected) {
        activePromoted.add(target.panel);
        this._promotedPanels.add(target.panel);
      }
    }
    for (const panel of Array.from(this._promotedPanels)) {
      if (!activePromoted.has(panel)) {
        _demoteFromTopLayer(panel);
        this._promotedPanels.delete(panel);
      }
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
    if (typeof this._host.getRootNode === "function") {
      for (const root of _collectAncestorShadowRoots(this._host)) {
        root.addEventListener("scroll", this._schedulePosition, { passive: true, capture: true });
        this._listeningShadowRoots.push(root);
      }
    }
  }

  private _detach(): void {
    this._cancelRaf();
    for (const root of this._listeningShadowRoots) {
      root.removeEventListener("scroll", this._schedulePosition, { capture: true });
    }
    this._listeningShadowRoots = [];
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
    this._demoteAllPromoted();
  }

  hostConnected(): void {
    this._connected = true;
    this._attach();
    this._positionNow();
  }

  hostDisconnected(): void {
    this._connected = false;
    this._detach();
    this._demoteAllPromoted();
  }
}
