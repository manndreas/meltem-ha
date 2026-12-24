/**
 * Reusable Lit `ReactiveController` owning one `setInterval` handle.
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

import { unrefTimer } from "../shared/timer.ts";

export class IntervalController implements ReactiveController {
  private _id: ReturnType<typeof setInterval> | null = null;
  private _ms = 0;
  private _callback: (() => void) | null = null;

  constructor(host: ReactiveControllerHost) {
    host.addController(this);
  }

  get running(): boolean {
    return this._id !== null;
  }

  get intervalMs(): number {
    return this._ms;
  }

  ensure(callback: () => void, ms: number): void {
    if (!Number.isFinite(ms) || ms <= 0) {
      this.stop();
      return;
    }
    this._callback = callback;
    if (this._id !== null && this._ms === ms) return;
    this.stop();
    this._callback = callback;
    this._id = setInterval(() => {
      this._callback?.();
    }, ms);
    this._ms = ms;
    unrefTimer(this._id);
  }

  stop(): void {
    if (this._id !== null) {
      clearInterval(this._id);
      this._id = null;
    }
    this._ms = 0;
    this._callback = null;
  }

  hostDisconnected(): void {
    this.stop();
  }
}
