/**
 * Reusable Lit `ReactiveController` managing a document-level `pointerdown`
 * listener to dismiss floating popouts and menus on outside clicks without
 * leaking listeners when the host disconnects.
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

export type OutsidePointerHandler = (ev: PointerEvent) => void;

export type OutsidePointerInsideCheck = (path: readonly EventTarget[], ev: PointerEvent) => boolean;

export type OutsidePointerHost = ReactiveControllerHost & {
  readonly isConnected?: boolean;
  readonly ownerDocument?: Document | null;
};

export class OutsidePointerController implements ReactiveController {
  private readonly _host: OutsidePointerHost;
  private _onOutside: OutsidePointerHandler | null = null;
  private _isInside: OutsidePointerInsideCheck | null = null;
  private _listeningDoc: Document | null = null;
  private _connected: boolean;

  constructor(host: OutsidePointerHost) {
    this._host = host;
    this._connected = typeof host.isConnected === "boolean" ? host.isConnected : true;
    host.addController(this);
  }

  /** Whether a document `pointerdown` listener is currently attached. */
  get active(): boolean {
    return this._listeningDoc !== null;
  }

  private readonly _handlePointerDown = (ev: PointerEvent): void => {
    const handler = this._onOutside;
    if (!handler) return;
    const path = typeof ev.composedPath === "function" ? ev.composedPath() : [];
    if (this._isInside?.(path, ev)) {
      return;
    }
    handler(ev);
  };

  private _resolveDocument(): Document | null {
    return this._host.ownerDocument ?? (typeof document !== "undefined" ? document : null);
  }

  private _attach(): void {
    const doc = this._connected && this._onOutside ? this._resolveDocument() : null;
    if (!doc) {
      this._detach();
      return;
    }
    if (this._listeningDoc === doc) return;
    this._detach();
    doc.addEventListener("pointerdown", this._handlePointerDown);
    this._listeningDoc = doc;
  }

  private _detach(): void {
    const doc = this._listeningDoc;
    if (!doc) return;
    this._listeningDoc = null;
    doc.removeEventListener("pointerdown", this._handlePointerDown);
  }

  /**
   * Enable or disable the document `pointerdown` listener based on `enabled`.
   * Listeners are only attached while the host is connected and are always
   * detached on `hostDisconnected()`.
   */
  sync(enabled: false): void;
  sync(
    enabled: boolean,
    onOutside: OutsidePointerHandler,
    isInside?: OutsidePointerInsideCheck | null,
  ): void;
  sync(
    enabled: boolean,
    onOutside?: OutsidePointerHandler,
    isInside?: OutsidePointerInsideCheck | null,
  ): void {
    if (!enabled || !onOutside) {
      this.stop();
      return;
    }
    this._onOutside = onOutside;
    this._isInside = isInside ?? null;
    this._attach();
  }

  /** Stop outside-pointer dismissal and detach any active document listener. */
  stop(): void {
    this._onOutside = null;
    this._isInside = null;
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
