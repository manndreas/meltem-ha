/**
 * Reusable Lit `ReactiveController` that observes `<ha-card>`'s content-box
 * width via `ResizeObserver` so JS layout switches stay pixel-aligned with CSS
 * `@container` breakpoints on `ha-card`.
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

/** Default horizontal `<ha-card>` padding (16px left + 16px right from `MV_CARD_CHROME_STYLES`). */
const _CARD_HORIZONTAL_PADDING_PX = 32;

export type CardWidthHost = ReactiveControllerHost & {
  readonly clientWidth: number;
  readonly renderRoot?: ParentNode | null;
};

export class CardWidthController implements ReactiveController {
  private readonly _host: CardWidthHost;
  private readonly _onWidthChange: (width: number) => void;
  private _observer: ResizeObserver | null = null;
  private _observedCard: Element | null = null;
  private _connected = false;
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
    this._connected = true;
    this._applyWidth(this._host.clientWidth - _CARD_HORIZONTAL_PADDING_PX);
    this._syncObserver();
  }

  hostUpdated(): void {
    this._syncObserver();
  }

  hostDisconnected(): void {
    this._connected = false;
    this._observer?.disconnect();
    this._observer = null;
    this._observedCard = null;
  }

  private _applyWidth(width: number): void {
    if (!Number.isFinite(width) || width <= 0 || width === this._width) return;
    this._width = width;
    this._onWidthChange(width);
  }

  private _handleEntries(entries: readonly ResizeObserverEntry[]): void {
    for (let i = entries.length - 1; i >= 0; i -= 1) {
      const entry = entries[i];
      if (entry.target && entry.target !== this._observedCard) continue;
      const width = entry.contentBoxSize?.[0]?.inlineSize ?? entry.contentRect?.width ?? 0;
      this._applyWidth(width);
      return;
    }
  }

  private _syncObserver(): void {
    if (!this._connected) return;
    if (!this._observer && typeof ResizeObserver !== "function") return;

    const card = this._host.renderRoot?.querySelector("ha-card") ?? null;
    if (card === this._observedCard) return;

    if (this._observer && this._observedCard) {
      this._observer.unobserve(this._observedCard);
      this._observedCard = null;
    }
    if (!card) return;

    if (!this._observer) {
      const observer = new ResizeObserver((entries) => {
        if (this._observer !== observer) return;
        this._handleEntries(entries);
      });
      this._observer = observer;
    }
    this._observedCard = card;
    this._observer.observe(card);
  }
}
