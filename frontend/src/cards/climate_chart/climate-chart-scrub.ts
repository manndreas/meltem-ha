/**
 * Reactive controller owning pointer, touch-pin, keyboard (`role="application"`),
 * outside-pointer dismissal, and viewport-clamped tooltip positioning for
 * `custom:meltem-climate-chart-card`.
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

import { type ChartPoint, findNearestPointIndex } from "./climate-chart-logic.ts";

export type ChartScrubHost = ReactiveControllerHost &
  HTMLElement & {
    readonly shadowRoot: ShadowRoot | null;
  };

export class ChartScrubController implements ReactiveController {
  private readonly _host: ChartScrubHost;
  private readonly _isNarrowPlot: () => boolean;

  public hoverIdx: number | null = null;
  public hoverPinnedByTouch = false;
  public hoverAnnounceLive = false;

  private _touchTapCandidateIdx: number | null = null;
  private _outsideListening = false;

  private readonly _onOutsidePointerDown = (ev: Event): void => {
    const plotWrap = this._host.shadowRoot?.querySelector(".mc-plot-wrap");
    const scrubDock = this._host.shadowRoot?.querySelector(".mc-scrub-dock");
    const path = typeof ev.composedPath === "function" ? ev.composedPath() : [];
    if ((!plotWrap || !path.includes(plotWrap)) && (!scrubDock || !path.includes(scrubDock))) {
      this.clear();
    }
  };

  private readonly _onWindowResize = (): void => {
    if (this.hoverIdx !== null && !this._isNarrowPlot()) {
      this.syncTooltipPosition();
    }
  };

  constructor(host: ChartScrubHost, isNarrowPlot: () => boolean) {
    this._host = host;
    this._isNarrowPlot = isNarrowPlot;
    host.addController(this);
  }

  hostUpdated(): void {
    if (this.hoverIdx !== null && !this._isNarrowPlot()) {
      this.syncTooltipPosition();
    }
  }

  hostDisconnected(): void {
    this.clear(false);
  }

  public clear(requestUpdate = true): void {
    const changed =
      this.hoverIdx !== null ||
      this.hoverPinnedByTouch ||
      this.hoverAnnounceLive ||
      this._touchTapCandidateIdx !== null;
    this.hoverIdx = null;
    this.hoverPinnedByTouch = false;
    this.hoverAnnounceLive = false;
    this._touchTapCandidateIdx = null;
    this._removeOutsideListeners();
    if (changed && requestUpdate) {
      this._host.requestUpdate();
    }
  }

  public handlePointerDown(
    ev: PointerEvent,
    anchorPoints: readonly ChartPoint[],
    startMs: number,
    endMs: number,
  ): void {
    const idx = this._resolvePointerIndex(ev, anchorPoints, startMs, endMs);
    if (idx === null) return;
    if (ev.pointerType === "touch") {
      this._touchTapCandidateIdx = this.hoverPinnedByTouch && this.hoverIdx === idx ? idx : null;
      this.hoverPinnedByTouch = true;
      this.hoverAnnounceLive = true;
      this.hoverIdx = idx;
      this._addOutsideListeners();
    } else {
      this.hoverPinnedByTouch = false;
      this.hoverAnnounceLive = false;
      this._touchTapCandidateIdx = null;
      this._removeOutsideListeners();
      this.hoverIdx = idx;
    }
    this._host.requestUpdate();
  }

  public handlePointerMove(
    ev: PointerEvent,
    anchorPoints: readonly ChartPoint[],
    startMs: number,
    endMs: number,
  ): void {
    if (ev.pointerType === "touch" && ev.buttons === 0) return;
    const idx = this._resolvePointerIndex(ev, anchorPoints, startMs, endMs);
    if (idx === null) return;
    if (ev.pointerType === "touch" && idx !== this._touchTapCandidateIdx) {
      this._touchTapCandidateIdx = null;
    }
    this.hoverAnnounceLive = false;
    this.hoverIdx = idx;
    this._host.requestUpdate();
  }

  public handlePointerUp(ev: PointerEvent): void {
    if (ev.pointerType === "touch" && this._touchTapCandidateIdx !== null) {
      this.clear();
      return;
    }
    this._touchTapCandidateIdx = null;
  }

  public handlePointerLeave(ev: PointerEvent): void {
    if (ev.pointerType !== "touch") {
      this.clear();
    }
  }

  public handleBlur(): void {
    if (!this.hoverPinnedByTouch) {
      this.clear();
    }
  }

  public handlePlotKeydown(ev: KeyboardEvent, anchorPoints: readonly ChartPoint[]): void {
    if (anchorPoints.length === 0) return;
    if (ev.key === "Escape") {
      this.clear();
      return;
    }
    if (ev.key === "Home") {
      ev.preventDefault();
      this.hoverAnnounceLive = true;
      this.hoverIdx = 0;
      this._host.requestUpdate();
      return;
    }
    if (ev.key === "End") {
      ev.preventDefault();
      this.hoverAnnounceLive = true;
      this.hoverIdx = anchorPoints.length - 1;
      this._host.requestUpdate();
      return;
    }
    const step = ev.shiftKey ? 10 : 1;
    if (ev.key === "ArrowLeft") {
      ev.preventDefault();
      this.hoverAnnounceLive = true;
      this.hoverIdx =
        this.hoverIdx === null ? anchorPoints.length - 1 : Math.max(0, this.hoverIdx - step);
      this._host.requestUpdate();
    } else if (ev.key === "ArrowRight") {
      ev.preventDefault();
      this.hoverAnnounceLive = true;
      this.hoverIdx =
        this.hoverIdx === null ? 0 : Math.min(anchorPoints.length - 1, this.hoverIdx + step);
      this._host.requestUpdate();
    }
  }

  public syncTooltipPosition(): void {
    const plotWrap = this._host.shadowRoot?.querySelector<HTMLElement>(".mc-plot-wrap");
    const tooltip = this._host.shadowRoot?.querySelector<HTMLElement>(".mc-tooltip");
    if (!plotWrap || !tooltip) return;
    const plotW = plotWrap.getBoundingClientRect().width;
    const tipW = tooltip.getBoundingClientRect().width;
    if (plotW <= 0 || tipW <= 0) return;
    const hoverXPct = Number(tooltip.dataset.hoverX ?? "0");
    if (!Number.isFinite(hoverXPct)) return;
    const margin = 4;
    const gap = 10;
    const xPx = (hoverXPct / 100) * plotW;
    const maxOffset = Math.max(margin, plotW - tipW - margin);
    if (hoverXPct > 55) {
      const desiredRight = plotW - xPx + gap;
      const clampedRight = Math.max(margin, Math.min(maxOffset, desiredRight));
      tooltip.style.right = `${Math.round(clampedRight)}px`;
      tooltip.style.left = "auto";
    } else {
      const desiredLeft = xPx + gap;
      const clampedLeft = Math.max(margin, Math.min(maxOffset, desiredLeft));
      tooltip.style.left = `${Math.round(clampedLeft)}px`;
      tooltip.style.right = "auto";
    }
  }

  private _resolvePointerIndex(
    ev: PointerEvent,
    anchorPoints: readonly ChartPoint[],
    startMs: number,
    endMs: number,
  ): number | null {
    if (anchorPoints.length === 0) return null;
    const el = ev.currentTarget as HTMLElement | null;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const frac = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
    const targetMs = startMs + frac * (endMs - startMs);
    return findNearestPointIndex(anchorPoints, targetMs);
  }

  private _addOutsideListeners(): void {
    if (this._outsideListening || typeof document === "undefined") return;
    this._outsideListening = true;
    document.addEventListener("pointerdown", this._onOutsidePointerDown, true);
    if (typeof window !== "undefined") {
      window.addEventListener("resize", this._onWindowResize, { passive: true });
    }
  }

  private _removeOutsideListeners(): void {
    if (!this._outsideListening || typeof document === "undefined") return;
    this._outsideListening = false;
    document.removeEventListener("pointerdown", this._onOutsidePointerDown, true);
    if (typeof window !== "undefined") {
      window.removeEventListener("resize", this._onWindowResize);
    }
  }
}
