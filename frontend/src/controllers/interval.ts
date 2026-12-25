/**
 * Reusable Lit `ReactiveController` owning one `setInterval` handle
 * with optional tab-visibility throttling and resume callbacks.
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

import { unrefTimer } from "../shared/timer.ts";

export interface IntervalOptions {
  /** Skip firing the interval callback while `document.hidden` is true. */
  pauseWhenHidden?: boolean;
  /** Invoked immediately when `document` becomes visible again while the interval is active. */
  onVisible?: () => void;
}

function _isDocumentHidden(): boolean {
  return (
    typeof document !== "undefined" &&
    (Boolean(document.hidden) || document.visibilityState === "hidden")
  );
}

export class IntervalController implements ReactiveController {
  private _id: ReturnType<typeof setInterval> | null = null;
  private _ms = 0;
  private _callback: (() => void) | null = null;
  private _pauseWhenHidden = false;
  private _onVisible: (() => void) | null = null;
  private _listeningVisibility = false;

  constructor(host: ReactiveControllerHost) {
    host.addController(this);
  }

  get running(): boolean {
    return this._id !== null;
  }

  get intervalMs(): number {
    return this._ms;
  }

  private readonly _handleVisibilityChange = (): void => {
    if (!_isDocumentHidden()) {
      this._onVisible?.();
    }
  };

  private _syncVisibilityListener(onVisible: (() => void) | null): void {
    this._onVisible = onVisible;
    if (typeof document === "undefined") return;
    if (onVisible && !this._listeningVisibility) {
      this._listeningVisibility = true;
      document.addEventListener("visibilitychange", this._handleVisibilityChange);
    } else if (!onVisible && this._listeningVisibility) {
      document.removeEventListener("visibilitychange", this._handleVisibilityChange);
      this._listeningVisibility = false;
    }
  }

  ensure(callback: () => void, ms: number, options?: IntervalOptions): void {
    if (!Number.isFinite(ms) || ms <= 0) {
      this.stop();
      return;
    }
    const pauseWhenHidden = options?.pauseWhenHidden ?? false;
    const onVisible = options?.onVisible ?? null;
    if (this._id !== null && this._ms === ms) {
      this._callback = callback;
      this._pauseWhenHidden = pauseWhenHidden;
      this._syncVisibilityListener(onVisible);
      return;
    }
    this.stop();
    this._callback = callback;
    this._pauseWhenHidden = pauseWhenHidden;
    this._id = setInterval(() => {
      if (this._pauseWhenHidden && _isDocumentHidden()) {
        return;
      }
      this._callback?.();
    }, ms);
    this._ms = ms;
    unrefTimer(this._id);
    this._syncVisibilityListener(onVisible);
  }

  stop(): void {
    if (this._id !== null) {
      clearInterval(this._id);
      this._id = null;
    }
    this._ms = 0;
    this._callback = null;
    this._pauseWhenHidden = false;
    this._syncVisibilityListener(null);
  }

  hostDisconnected(): void {
    this.stop();
  }
}
