/**
 * Reusable Lit `ReactiveController` that pauses continuous card animations
 * whenever the host element is scrolled off-screen (`IntersectionObserver`) or
 * its owning document is hidden (`document.visibilitychange`).
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

export type AnimationVisibilityHost = HTMLElement & ReactiveControllerHost;

function _isDocumentHidden(doc: Document | null): boolean {
  return doc !== null && (Boolean(doc.hidden) || doc.visibilityState === "hidden");
}

export class AnimationVisibilityController implements ReactiveController {
  private readonly _host: AnimationVisibilityHost;
  private _observer: IntersectionObserver | null = null;
  private _listeningDoc: Document | null = null;
  private _intersecting = true;
  private _docHidden = false;

  constructor(host: AnimationVisibilityHost) {
    this._host = host;
    host.addController(this);
  }

  /** Whether continuous host animations should be paused (off-screen or hidden tab). */
  get paused(): boolean {
    return !this._intersecting || this._docHidden;
  }

  private _resolveDocument(): Document | null {
    return this._host.ownerDocument ?? (typeof document !== "undefined" ? document : null);
  }

  private _updateState(nextIntersecting: boolean, nextDocHidden: boolean): void {
    const wasPaused = this.paused;
    this._intersecting = nextIntersecting;
    this._docHidden = nextDocHidden;
    if (this.paused !== wasPaused) {
      this._host.requestUpdate();
    }
  }

  private readonly _handleVisibilityChange = (): void => {
    this._updateState(this._intersecting, _isDocumentHidden(this._listeningDoc));
  };

  private _detachVisibilityListener(): void {
    const doc = this._listeningDoc;
    if (!doc) return;
    this._listeningDoc = null;
    doc.removeEventListener("visibilitychange", this._handleVisibilityChange);
  }

  private _syncVisibilityListener(): void {
    const doc = this._resolveDocument();
    if (!doc) {
      this._detachVisibilityListener();
      this._updateState(this._intersecting, false);
      return;
    }
    if (this._listeningDoc !== doc) {
      this._detachVisibilityListener();
      doc.addEventListener("visibilitychange", this._handleVisibilityChange);
      this._listeningDoc = doc;
    }
    this._updateState(this._intersecting, _isDocumentHidden(doc));
  }

  hostConnected(): void {
    this._syncVisibilityListener();
    if (!this._observer && typeof IntersectionObserver === "function") {
      const observer = new IntersectionObserver(
        (entries) => {
          if (this._observer !== observer) return;
          const entry = entries[entries.length - 1];
          if (entry) {
            this._updateState(Boolean(entry.isIntersecting), this._docHidden);
          }
        },
        { threshold: 0 },
      );
      this._observer = observer;
      observer.observe(this._host);
    }
  }

  hostDisconnected(): void {
    this._observer?.disconnect();
    this._observer = null;
    this._detachVisibilityListener();
    // Reset to optimistic visible state so a reconnect starts unpaused until observed otherwise.
    this._updateState(true, false);
  }
}
