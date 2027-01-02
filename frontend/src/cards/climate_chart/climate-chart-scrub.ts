/**
 * Reactive controller owning pointer, touch-pin, keyboard (`role="application"`),
 * outside-pointer dismissal, and viewport-clamped tooltip positioning for
 * `custom:meltem-climate-chart-card`.
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

import { EscapeController } from "../../controllers/escape.ts";
import { type ChartPoint, findNearestPointIndex } from "./climate-chart-logic.ts";

const _TOOLTIP_MARGIN_PX = 4;
const _TOOLTIP_GAP_PX = 10;
const _TOOLTIP_FLIP_PCT = 55;
const _KEYBOARD_SHIFT_STEP = 10;
const _TOUCH_DEADZONE_PX = 8;
const _TOUCH_HORIZONTAL_RATIO = 1.4;

type TouchGesturePhase = "pending" | "scrubbing" | "scrolling";

interface TouchGestureState {
  phase: TouchGesturePhase;
  readonly pointerId: number | null;
  readonly startX: number;
  readonly startY: number;
  readonly target: Element;
  readonly tapIdx: number;
  readonly anchorPoints: readonly ChartPoint[];
  readonly toggleOffOnTap: boolean;
}

export type ChartScrubHost = ReactiveControllerHost & {
  readonly shadowRoot: ParentNode | null;
  readonly ownerDocument?: Document | null;
  readonly isConnected?: boolean;
};

function _getPointerId(ev: PointerEvent): number | null {
  return typeof ev.pointerId === "number" && Number.isFinite(ev.pointerId) ? ev.pointerId : null;
}

function _isIgnoredTrustedNonPrimary(ev: PointerEvent): boolean {
  return ev.isTrusted && !ev.isPrimary;
}

function _isNode(value: unknown): value is Node {
  return typeof value === "object" && value !== null && "nodeType" in value;
}

function _isInsideElement(ev: Event, el: Element | null): boolean {
  if (!el) return false;
  if (typeof ev.composedPath === "function") {
    const path = ev.composedPath();
    if (path.length > 0) {
      return path.includes(el);
    }
  }
  return _isNode(ev.target) && el.contains(ev.target);
}

interface PointerCaptureState {
  readonly target: Element;
  readonly pointerId: number;
}

export class ChartScrubController implements ReactiveController {
  private readonly _host: ChartScrubHost;
  private readonly _isNarrowPlot: () => boolean;
  private readonly _escape: EscapeController;

  private _hoverIdx: number | null = null;
  private _hoverTimeMs: number | null = null;
  private _hoverPinnedByTouch = false;
  private _hoverAnnounceLive = false;

  private _touchGesture: TouchGestureState | null = null;
  private _activePointerId: number | null = null;
  private _capture: PointerCaptureState | null = null;
  private _listeningDoc: Document | null = null;
  private _listeningShadow: EventTarget | null = null;
  private _listeningWin: Window | null = null;
  private _connected: boolean;

  private readonly _onOutsidePointerDown = (ev: PointerEvent): void => {
    if (_isIgnoredTrustedNonPrimary(ev)) return;
    if (!this._isEventInsidePlotOrDock(ev)) {
      this.clear();
    }
  };

  private readonly _onOutsideFocusIn = (ev: FocusEvent): void => {
    if (!this._isEventInsidePlotOrDock(ev)) {
      this.clear();
    }
  };

  private readonly _onPinnedEscape = (ev: KeyboardEvent): void => {
    if (!this._hoverPinnedByTouch) return;
    const root = this._host.shadowRoot;
    const scrubDock = root?.querySelector(".mc-scrub-dock") ?? null;
    const plotWrap = _isInsideElement(ev, scrubDock)
      ? (root?.querySelector<HTMLElement>(".mc-plot-wrap") ?? null)
      : null;
    ev.preventDefault();
    ev.stopPropagation();
    this.clear();
    plotWrap?.focus();
  };

  private readonly _onWindowResize = (): void => {
    if (!this._isNarrowPlot()) {
      this.syncTooltipPosition();
    }
  };

  constructor(host: ChartScrubHost, isNarrowPlot: () => boolean) {
    this._host = host;
    this._isNarrowPlot = isNarrowPlot;
    this._connected = typeof host.isConnected === "boolean" ? host.isConnected : true;
    this._escape = new EscapeController(host);
    host.addController(this);
  }

  get hoverIdx(): number | null {
    return this._hoverIdx;
  }

  get hoverTimeMs(): number | null {
    return this._hoverTimeMs;
  }

  get hoverPinnedByTouch(): boolean {
    return this._hoverPinnedByTouch;
  }

  get hoverAnnounceLive(): boolean {
    return this._hoverAnnounceLive;
  }

  hostConnected(): void {
    this._connected = true;
    this._syncGlobalListeners();
  }

  hostUpdated(): void {
    if (this._hoverIdx === null) return;
    const root = this._host.shadowRoot;
    if (root && !root.querySelector(".mc-plot-wrap")) {
      this.clear(false);
      return;
    }
    if (!this._isNarrowPlot()) {
      this.syncTooltipPosition();
    }
  }

  hostDisconnected(): void {
    this._connected = false;
    this.clear(false);
  }

  public clear(requestUpdate = true): void {
    const wasActive = this._hoverIdx !== null;
    this._hoverIdx = null;
    this._hoverTimeMs = null;
    this._hoverPinnedByTouch = false;
    this._hoverAnnounceLive = false;
    this._touchGesture = null;
    this._releasePointerCapture();
    this._syncGlobalListeners();
    if (wasActive && requestUpdate) {
      this._host.requestUpdate();
    }
  }

  public handlePointerDown(
    ev: PointerEvent,
    anchorPoints: readonly ChartPoint[],
    startMs: number,
    endMs: number,
  ): void {
    if (_isIgnoredTrustedNonPrimary(ev) || ev.button !== 0) return;
    const pointerId = _getPointerId(ev);
    if (this._isOtherActivePointer(pointerId)) return;
    if (anchorPoints.length === 0) {
      this.clear();
      return;
    }
    const el = this._resolvePlotElement(ev);
    if (!el) return;
    const idx = this._resolvePointerIndex(ev, el, anchorPoints, startMs, endMs);
    if (idx === null) return;

    if (ev.pointerType === "touch") {
      // Wait for clean tap (pointerup) or horizontal intent before capturing/pinning so vertical page scrolling is never hijacked.
      if (this._touchGesture && this._touchGesture.pointerId !== pointerId) {
        return;
      }
      this._touchGesture = {
        phase: "pending",
        pointerId,
        startX: Number.isFinite(ev.clientX) ? ev.clientX : 0,
        startY: Number.isFinite(ev.clientY) ? ev.clientY : 0,
        target: el,
        tapIdx: idx,
        anchorPoints,
        toggleOffOnTap: this._hoverPinnedByTouch && this._hoverIdx === idx,
      };
      return;
    }

    this._touchGesture = null;
    if (pointerId !== null) {
      this._acquirePointerCapture(el, pointerId);
    }
    this._setHoverState(idx, anchorPoints, false, false);
  }

  public handlePointerMove(
    ev: PointerEvent,
    anchorPoints: readonly ChartPoint[],
    startMs: number,
    endMs: number,
  ): void {
    if (_isIgnoredTrustedNonPrimary(ev)) return;
    const pointerId = _getPointerId(ev);
    if (this._isOtherActivePointer(pointerId)) return;
    const isTouch = ev.pointerType === "touch";
    if (isTouch) {
      if (ev.buttons === 0) return;
      const gesture = this._touchGesture;
      if (!gesture) return;
      if (gesture.pointerId !== null && pointerId !== null && gesture.pointerId !== pointerId) {
        return;
      }
      if (gesture.phase === "scrolling") {
        return;
      }
      if (gesture.phase === "pending") {
        const curX = Number.isFinite(ev.clientX) ? ev.clientX : gesture.startX;
        const curY = Number.isFinite(ev.clientY) ? ev.clientY : gesture.startY;
        const dx = Math.abs(curX - gesture.startX);
        const dy = Math.abs(curY - gesture.startY);
        if (dy > _TOUCH_DEADZONE_PX && dy >= dx) {
          gesture.phase = "scrolling";
          return;
        }
        if (dx <= _TOUCH_DEADZONE_PX || dx <= dy * _TOUCH_HORIZONTAL_RATIO) {
          return;
        }
        gesture.phase = "scrubbing";
        if (pointerId !== null) {
          this._acquirePointerCapture(gesture.target, pointerId);
        }
      }
    } else {
      if (ev.buttons > 0 && (ev.buttons & 1) === 0) {
        return;
      }
      if (ev.buttons === 0 && this._activePointerId !== null) {
        this._releasePointerCapture();
      }
    }
    if (anchorPoints.length === 0) {
      this.clear();
      return;
    }
    const el = this._resolvePlotElement(ev);
    if (!el) return;
    const idx = this._resolvePointerIndex(ev, el, anchorPoints, startMs, endMs);
    if (idx === null) return;

    if (isTouch) {
      this._setHoverState(idx, anchorPoints, true, false);
    } else {
      this._touchGesture = null;
      this._setHoverState(idx, anchorPoints, false, false);
    }
  }

  public handlePointerUp(ev: PointerEvent): void {
    if (_isIgnoredTrustedNonPrimary(ev)) return;
    const pointerId = _getPointerId(ev);
    if (this._isOtherActivePointer(pointerId)) return;
    this._releasePointerCapture();
    if (ev.pointerType === "touch") {
      const gesture = this._touchGesture;
      if (
        gesture &&
        gesture.pointerId !== null &&
        pointerId !== null &&
        gesture.pointerId !== pointerId
      ) {
        return;
      }
      this._touchGesture = null;
      if (!gesture || gesture.phase === "scrolling") {
        return;
      }
      if (gesture.phase === "pending") {
        if (gesture.toggleOffOnTap) {
          this.clear();
        } else if (gesture.tapIdx >= 0 && gesture.tapIdx < gesture.anchorPoints.length) {
          this._setHoverState(gesture.tapIdx, gesture.anchorPoints, true, true);
        }
      }
      return;
    }
    this._touchGesture = null;
  }

  public handlePointerCancel(ev?: PointerEvent): void {
    if (ev) {
      if (_isIgnoredTrustedNonPrimary(ev)) return;
      const pointerId = _getPointerId(ev);
      if (this._isOtherActivePointer(pointerId)) return;
      if (ev.pointerType === "touch") {
        const gesture = this._touchGesture;
        if (
          gesture &&
          gesture.pointerId !== null &&
          pointerId !== null &&
          gesture.pointerId !== pointerId
        ) {
          return;
        }
        this._touchGesture = null;
        if (gesture && gesture.phase !== "scrubbing") {
          return;
        }
      }
    }
    this.clear();
  }

  public handlePointerLeave(ev: PointerEvent): void {
    if (ev.pointerType === "touch") return;
    const pointerId = _getPointerId(ev);
    if (this._isOtherActivePointer(pointerId)) return;
    this.clear();
  }

  public handleBlur(): void {
    if (!this._hoverPinnedByTouch) {
      this.clear();
    }
  }

  public handlePlotKeydown(ev: KeyboardEvent, anchorPoints: readonly ChartPoint[]): void {
    if (ev.defaultPrevented || ev.isComposing || ev.altKey || ev.ctrlKey || ev.metaKey) {
      return;
    }
    if (ev.key === "Escape") {
      if (!ev.shiftKey && this._hoverIdx !== null) {
        ev.preventDefault();
        ev.stopPropagation();
        this.clear();
      }
      return;
    }
    if (anchorPoints.length === 0) {
      this.clear();
      return;
    }

    const lastIdx = anchorPoints.length - 1;
    const currentIdx = this._hoverIdx !== null && this._hoverIdx <= lastIdx ? this._hoverIdx : null;

    let nextIdx: number | null = null;
    if (ev.key === "Home" && !ev.shiftKey) {
      nextIdx = 0;
    } else if (ev.key === "End" && !ev.shiftKey) {
      nextIdx = lastIdx;
    } else if (ev.key === "ArrowLeft") {
      const step = ev.shiftKey ? _KEYBOARD_SHIFT_STEP : 1;
      nextIdx = currentIdx === null ? lastIdx : Math.max(0, currentIdx - step);
    } else if (ev.key === "ArrowRight") {
      const step = ev.shiftKey ? _KEYBOARD_SHIFT_STEP : 1;
      nextIdx = currentIdx === null ? 0 : Math.min(lastIdx, currentIdx + step);
    }
    if (nextIdx === null) return;

    ev.preventDefault();
    this._touchGesture = null;
    this._releasePointerCapture();
    this._setHoverState(nextIdx, anchorPoints, false, true);
  }

  public syncTooltipPosition(): void {
    const root = this._host.shadowRoot;
    const plotWrap = root?.querySelector<HTMLElement>(".mc-plot-wrap");
    const tooltip = root?.querySelector<HTMLElement>(".mc-tooltip");
    if (!plotWrap || !tooltip) return;
    const plotW = plotWrap.getBoundingClientRect().width;
    const tipW = tooltip.getBoundingClientRect().width;
    if (!Number.isFinite(plotW) || plotW <= 0 || !Number.isFinite(tipW) || tipW <= 0) return;
    const rawHoverX = tooltip.dataset.hoverX?.trim() ?? "";
    if (!rawHoverX) return;
    const parsedHoverX = Number(rawHoverX);
    if (!Number.isFinite(parsedHoverX)) return;
    const hoverXPct = Math.max(0, Math.min(100, parsedHoverX));
    const xPx = (hoverXPct / 100) * plotW;
    const maxOffset = Math.max(0, Math.floor(plotW - tipW - _TOOLTIP_MARGIN_PX));
    const minOffset = Math.min(_TOOLTIP_MARGIN_PX, maxOffset);
    if (hoverXPct > _TOOLTIP_FLIP_PCT) {
      const desiredRight = Math.round(plotW - xPx + _TOOLTIP_GAP_PX);
      const clampedRight = Math.max(minOffset, Math.min(maxOffset, desiredRight));
      tooltip.style.right = `${clampedRight}px`;
      tooltip.style.left = "auto";
    } else {
      const desiredLeft = Math.round(xPx + _TOOLTIP_GAP_PX);
      const clampedLeft = Math.max(minOffset, Math.min(maxOffset, desiredLeft));
      tooltip.style.left = `${clampedLeft}px`;
      tooltip.style.right = "auto";
    }
  }

  private _isOtherActivePointer(pointerId: number | null): boolean {
    return (
      this._activePointerId !== null && pointerId !== null && pointerId !== this._activePointerId
    );
  }

  private _setHoverState(
    idx: number,
    anchorPoints: readonly ChartPoint[],
    pinnedByTouch: boolean,
    announceLive: boolean,
  ): void {
    const timeMs = anchorPoints[idx].t;
    const changed =
      this._hoverIdx !== idx ||
      this._hoverTimeMs !== timeMs ||
      this._hoverPinnedByTouch !== pinnedByTouch ||
      this._hoverAnnounceLive !== announceLive;
    this._hoverIdx = idx;
    this._hoverTimeMs = timeMs;
    this._hoverPinnedByTouch = pinnedByTouch;
    this._hoverAnnounceLive = announceLive;
    this._syncGlobalListeners();
    if (changed) {
      this._host.requestUpdate();
    }
  }

  private _resolvePlotElement(ev: PointerEvent): Element | null {
    const current = ev.currentTarget;
    if (current && typeof (current as Element).getBoundingClientRect === "function") {
      return current as Element;
    }
    return this._host.shadowRoot?.querySelector(".mc-plot-wrap") ?? null;
  }

  private _resolvePointerIndex(
    ev: PointerEvent,
    el: Element,
    anchorPoints: readonly ChartPoint[],
    startMs: number,
    endMs: number,
  ): number | null {
    if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) {
      return null;
    }
    const rect = el.getBoundingClientRect();
    if (
      !Number.isFinite(rect.width) ||
      rect.width <= 0 ||
      !Number.isFinite(rect.left) ||
      !Number.isFinite(ev.clientX)
    ) {
      return null;
    }
    const frac = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
    const targetMs = startMs + frac * (endMs - startMs);
    if (!Number.isFinite(targetMs)) return null;
    return findNearestPointIndex(anchorPoints, targetMs);
  }

  private _acquirePointerCapture(target: Element, pointerId: number): void {
    if (this._capture?.target === target && this._capture.pointerId === pointerId) {
      return;
    }
    this._releasePointerCapture();
    this._activePointerId = pointerId;
    if (typeof target.setPointerCapture !== "function") return;
    try {
      target.setPointerCapture(pointerId);
      this._capture = { target, pointerId };
    } catch {
      this._capture = null;
    }
  }

  private _releasePointerCapture(): void {
    const capture = this._capture;
    this._capture = null;
    this._activePointerId = null;
    if (!capture) return;
    const { target, pointerId } = capture;
    try {
      const hasCapture =
        typeof target.hasPointerCapture === "function" ? target.hasPointerCapture(pointerId) : true;
      if (hasCapture && typeof target.releasePointerCapture === "function") {
        target.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore DOMException if pointer is no longer active or element detached.
    }
  }

  private _resolveDocument(): Document | null {
    return this._host.ownerDocument ?? (typeof document !== "undefined" ? document : null);
  }

  private _resolveWindow(doc: Document | null): Window | null {
    return doc?.defaultView ?? (typeof window !== "undefined" ? window : null);
  }

  private _isEventInsidePlotOrDock(ev: Event): boolean {
    const root = this._host.shadowRoot;
    const plotWrap = root?.querySelector(".mc-plot-wrap") ?? null;
    const scrubDock = root?.querySelector(".mc-scrub-dock") ?? null;
    return _isInsideElement(ev, plotWrap) || _isInsideElement(ev, scrubDock);
  }

  private _detachPinnedDocListeners(): void {
    const doc = this._listeningDoc;
    if (doc) {
      this._listeningDoc = null;
      doc.removeEventListener("pointerdown", this._onOutsidePointerDown, true);
      doc.removeEventListener("focusin", this._onOutsideFocusIn, true);
    }
    const shadow = this._listeningShadow;
    if (shadow) {
      this._listeningShadow = null;
      shadow.removeEventListener("focusin", this._onOutsideFocusIn as EventListener, true);
    }
  }

  private _detachResizeListener(): void {
    const win = this._listeningWin;
    if (!win) return;
    this._listeningWin = null;
    win.removeEventListener("resize", this._onWindowResize);
  }

  private _syncGlobalListeners(): void {
    if (!this._connected) {
      this._detachPinnedDocListeners();
      this._detachResizeListener();
      this._escape.sync(this._hoverPinnedByTouch, this._onPinnedEscape);
      return;
    }
    const doc = this._resolveDocument();
    const shadow = this._host.shadowRoot;
    if (this._hoverPinnedByTouch && doc) {
      if (this._listeningDoc !== doc || this._listeningShadow !== shadow) {
        this._detachPinnedDocListeners();
        doc.addEventListener("pointerdown", this._onOutsidePointerDown, true);
        doc.addEventListener("focusin", this._onOutsideFocusIn, true);
        this._listeningDoc = doc;
        if (shadow) {
          shadow.addEventListener("focusin", this._onOutsideFocusIn as EventListener, true);
          this._listeningShadow = shadow;
        }
      }
    } else {
      this._detachPinnedDocListeners();
    }
    this._escape.sync(this._hoverPinnedByTouch, this._onPinnedEscape);

    const win = this._hoverIdx !== null ? this._resolveWindow(doc) : null;
    if (win) {
      if (this._listeningWin !== win) {
        this._detachResizeListener();
        win.addEventListener("resize", this._onWindowResize, { passive: true });
        this._listeningWin = win;
      }
    } else {
      this._detachResizeListener();
    }
  }
}
