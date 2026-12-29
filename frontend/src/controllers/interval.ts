/**
 * Reusable Lit `ReactiveController` owning one `setInterval` handle
 * with optional tab-visibility throttling, safe async invocation,
 * generation-guarded ticks, and reconnect persistence.
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

import { unrefTimer } from "../shared/timer.ts";

/** Maximum signed 32-bit delay (ms) accepted by `setInterval` without overflowing to 1 ms. */
export const MAX_INTERVAL_MS = 2_147_483_647;

export type IntervalHost = ReactiveControllerHost & {
  readonly isConnected?: boolean;
  readonly ownerDocument?: Document | null;
};

export interface IntervalOptions {
  /** Skip firing the interval callback while the host's document is hidden. */
  readonly pauseWhenHidden?: boolean;
  /** Invoked immediately when the host's document becomes visible again while the interval is active. */
  readonly onVisible?: () => void;
}

function _isDocumentHidden(doc: Document | null): boolean {
  return doc !== null && (Boolean(doc.hidden) || doc.visibilityState === "hidden");
}

function _isPromiseLike(value: unknown): value is PromiseLike<unknown> {
  return (
    typeof value === "object" &&
    value !== null &&
    "then" in value &&
    typeof (value as { then: unknown }).then === "function"
  );
}

export class IntervalController implements ReactiveController {
  private readonly _host: IntervalHost;
  private _id: ReturnType<typeof setInterval> | null = null;
  private _gen = 0;
  private _ms = 0;
  private _callback: (() => void) | null = null;
  private _pauseWhenHidden = false;
  private _onVisible: (() => void) | null = null;
  private _listeningDoc: Document | null = null;
  private _connected: boolean;
  private _observeHostConnected: boolean;

  constructor(host: IntervalHost) {
    this._host = host;
    this._connected = typeof host.isConnected === "boolean" ? host.isConnected : true;
    this._observeHostConnected = host.isConnected === true;
    host.addController(this);
  }

  /** Whether an interval timer is currently scheduled. */
  get running(): boolean {
    return this._id !== null;
  }

  /** Active interval period in milliseconds, or `0` when not running. */
  get intervalMs(): number {
    return this._id !== null ? this._ms : 0;
  }

  private _isHostConnected(): boolean {
    return this._connected && (!this._observeHostConnected || this._host.isConnected !== false);
  }

  private _invoke(fn: () => void): void {
    const result: unknown = (fn as () => unknown)();
    // Swallow rejected async callbacks so transient tick failures never surface as
    // unhandled rejections; synchronous throws still propagate to the caller/runtime.
    if (_isPromiseLike(result)) {
      void Promise.resolve(result).catch(() => undefined);
    }
  }

  private readonly _handleVisibilityChange = (): void => {
    if (!this._isHostConnected()) {
      this._pauseForDisconnect();
      return;
    }
    if (!_isDocumentHidden(this._listeningDoc) && this._onVisible) {
      this._invoke(this._onVisible);
    }
  };

  private _resolveDocument(): Document | null {
    return this._host.ownerDocument ?? (typeof document !== "undefined" ? document : null);
  }

  private _clearTimer(): void {
    this._gen += 1;
    if (this._id !== null) {
      clearInterval(this._id);
      this._id = null;
    }
  }

  private _detachVisibilityListener(): void {
    const doc = this._listeningDoc;
    if (!doc) return;
    this._listeningDoc = null;
    doc.removeEventListener("visibilitychange", this._handleVisibilityChange);
  }

  private _pauseForDisconnect(): void {
    this._clearTimer();
    this._detachVisibilityListener();
  }

  private _syncVisibilityListener(): void {
    const doc = this._onVisible ? this._resolveDocument() : null;
    if (!doc) {
      this._detachVisibilityListener();
      return;
    }
    if (this._listeningDoc === doc) return;
    this._detachVisibilityListener();
    doc.addEventListener("visibilitychange", this._handleVisibilityChange);
    this._listeningDoc = doc;
  }

  private _startTimer(): void {
    const gen = ++this._gen;
    this._id = unrefTimer(
      setInterval(() => {
        if (gen !== this._gen) {
          return;
        }
        if (!this._isHostConnected()) {
          this._pauseForDisconnect();
          return;
        }
        if (this._pauseWhenHidden && _isDocumentHidden(this._resolveDocument())) {
          return;
        }
        const cb = this._callback;
        if (cb) {
          this._invoke(cb);
        }
      }, this._ms),
    );
  }

  /**
   * Ensure a periodic interval is configured with the given callback and delay.
   * Non-positive or non-finite delays stop the controller; delays above the
   * 32-bit `setInterval` limit are clamped to `2_147_483_647` ms. While the
   * host is disconnected, the desired configuration is remembered and started
   * automatically once `hostConnected()` runs.
   */
  ensure(callback: () => void, ms: number, options?: IntervalOptions): void {
    if (!Number.isFinite(ms) || ms <= 0) {
      this.stop();
      return;
    }
    const effectiveMs = Math.min(ms, MAX_INTERVAL_MS);
    const pauseWhenHidden = options?.pauseWhenHidden ?? false;
    const onVisible = options?.onVisible ?? null;

    const samePeriod = this._ms === effectiveMs;
    this._callback = callback;
    this._ms = effectiveMs;
    this._pauseWhenHidden = pauseWhenHidden;
    this._onVisible = onVisible;

    if (!this._isHostConnected()) {
      this._pauseForDisconnect();
      return;
    }
    if (this._id === null || !samePeriod) {
      this._clearTimer();
      this._startTimer();
    }
    this._syncVisibilityListener();
  }

  /** Stop the interval timer, detach any visibility listener, and clear desired state. */
  stop(): void {
    this._clearTimer();
    this._ms = 0;
    this._callback = null;
    this._pauseWhenHidden = false;
    this._onVisible = null;
    this._detachVisibilityListener();
  }

  hostConnected(): void {
    this._connected = true;
    this._observeHostConnected = this._host.isConnected === true;
    if (this._callback) {
      if (this._id === null) {
        this._startTimer();
      }
      this._syncVisibilityListener();
    }
  }

  hostDisconnected(): void {
    this._connected = false;
    this._observeHostConnected = false;
    this._pauseForDisconnect();
  }
}
