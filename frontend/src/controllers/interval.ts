/**
 * Reusable Lit `ReactiveController` owning one `setInterval` handle.
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

import { unrefTimer } from "../cards/shared.ts";

export class IntervalController implements ReactiveController {
  private _id: ReturnType<typeof setInterval> | null = null;
  private _ms = 0;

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
    if (this._id !== null && this._ms === ms) return;
    this.stop();
    this._id = setInterval(callback, ms);
    this._ms = ms;
    unrefTimer(this._id);
  }

  stop(): void {
    if (this._id !== null) {
      clearInterval(this._id);
      this._id = null;
    }
    this._ms = 0;
  }

  hostDisconnected(): void {
    this.stop();
  }
}
