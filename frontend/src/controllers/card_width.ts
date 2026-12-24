/**
 * Reusable Lit `ReactiveController` that observes `<ha-card>`'s content-box
 * width via `ResizeObserver` so JS layout switches stay pixel-aligned with CSS
 * `@container` breakpoints on `ha-card`.
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

export type CardWidthHost = ReactiveControllerHost &
  HTMLElement & {
    readonly renderRoot: HTMLElement | DocumentFragment;
  };

export class CardWidthController implements ReactiveController {
  private readonly _host: CardWidthHost;
  private readonly _onWidthChange: (width: number) => void;
  private _observer: ResizeObserver | null = null;
  private _observedCard: Element | null = null;
  private _width = 0;

  constructor(host: CardWidthHost, onWidthChange: (width: number) => void) {
    this._host = host;
    this._onWidthChange = onWidthChange;
    host.addController(this);
  }

  get width(): number {
    return this._width;
  }

  hostConnected(): void {
    const hostW = this._host.clientWidth;
    if (Number.isFinite(hostW) && hostW > 0) {
      this._width = Math.max(0, hostW - 32);
      this._onWidthChange(this._width);
    }
    this._syncObserver();
  }

  hostUpdated(): void {
    this._syncObserver();
  }

  hostDisconnected(): void {
    this._observer?.disconnect();
    this._observer = null;
    this._observedCard = null;
  }

  private _syncObserver(): void {
    const card = this._host.renderRoot?.querySelector("ha-card");
    if (!card || card === this._observedCard) return;

    if (typeof ResizeObserver === "undefined") {
      this._observedCard = card;
      return;
    }

    if (!this._observer) {
      this._observer = new ResizeObserver((entries) => {
        const width = entries[entries.length - 1]?.contentRect.width ?? 0;
        if (width > 0 && width !== this._width) {
          this._width = width;
          this._onWidthChange(width);
        }
      });
    } else if (this._observedCard) {
      this._observer.unobserve(this._observedCard);
    }
    this._observer.observe(card);
    this._observedCard = card;
  }
}
