/**
 * Reusable Lit `ReactiveController` managing a document-level `Escape` keydown
 * listener while an inline confirm bar or action drawer is open.
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

export class EscapeController implements ReactiveController {
  private _onEscape: ((ev: KeyboardEvent) => void) | null = null;
  private _listening = false;

  constructor(host: ReactiveControllerHost) {
    host.addController(this);
  }

  get active(): boolean {
    return this._listening;
  }

  private readonly _handleKeyDown = (ev: KeyboardEvent): void => {
    if (ev.key !== "Escape" || ev.defaultPrevented) return;
    this._onEscape?.(ev);
  };

  /** Attach or detach the document `keydown` listener based on `enabled`. */
  sync(enabled: boolean, onEscape?: (ev: KeyboardEvent) => void): void {
    if (!enabled || !onEscape) {
      this.stop();
      return;
    }
    this._onEscape = onEscape;
    if (!this._listening && typeof document !== "undefined") {
      this._listening = true;
      document.addEventListener("keydown", this._handleKeyDown);
    }
  }

  stop(): void {
    this._onEscape = null;
    if (this._listening && typeof document !== "undefined") {
      document.removeEventListener("keydown", this._handleKeyDown);
      this._listening = false;
    }
  }

  hostDisconnected(): void {
    this.stop();
  }
}
