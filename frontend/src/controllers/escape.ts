/**
 * Reusable Lit `ReactiveController` managing a document-level `Escape` keydown
 * listener while an inline confirm bar or action drawer is open.
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

export type EscapeHandler = (ev: KeyboardEvent) => void;

export type EscapeHost = ReactiveControllerHost & {
  readonly isConnected?: boolean;
  readonly ownerDocument?: Document | null;
};

export class EscapeController implements ReactiveController {
  private readonly _host: EscapeHost;
  private _onEscape: EscapeHandler | null = null;
  private _listeningDoc: Document | null = null;
  private _connected: boolean;

  constructor(host: EscapeHost) {
    this._host = host;
    this._connected = typeof host.isConnected === "boolean" ? host.isConnected : true;
    host.addController(this);
  }

  /** Whether a document `keydown` listener is currently attached. */
  get active(): boolean {
    return this._listeningDoc !== null;
  }

  private readonly _handleKeyDown = (ev: KeyboardEvent): void => {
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
    this._onEscape?.(ev);
  };

  private _resolveDocument(): Document | null {
    return this._host.ownerDocument ?? (typeof document !== "undefined" ? document : null);
  }

  private _attach(): void {
    const doc = this._connected && this._onEscape ? this._resolveDocument() : null;
    if (!doc) {
      this._detach();
      return;
    }
    if (this._listeningDoc === doc) return;
    this._detach();
    doc.addEventListener("keydown", this._handleKeyDown);
    this._listeningDoc = doc;
  }

  private _detach(): void {
    const doc = this._listeningDoc;
    if (!doc) return;
    this._listeningDoc = null;
    doc.removeEventListener("keydown", this._handleKeyDown);
  }

  /**
   * Enable or disable the document `keydown` listener based on `enabled`.
   * While the host is disconnected, the desired handler is remembered and
   * automatically attached once `hostConnected()` runs.
   */
  sync(enabled: false, onEscape?: EscapeHandler): void;
  sync(enabled: boolean, onEscape: EscapeHandler): void;
  sync(enabled: boolean, onEscape?: EscapeHandler): void {
    if (!enabled || !onEscape) {
      this.stop();
      return;
    }
    this._onEscape = onEscape;
    this._attach();
  }

  /** Disable Escape handling and detach any active document listener. */
  stop(): void {
    this._onEscape = null;
    this._detach();
  }

  hostConnected(): void {
    this._connected = true;
    this._attach();
  }

  hostDisconnected(): void {
    this._connected = false;
    this._detach();
  }
}
