import { describe, expect, it, vi } from "vitest";

import { CardWidthController, type CardWidthHost } from "../src/controllers/card_width.ts";
import { TestHost } from "./helpers/controllers.ts";

class CardWidthTestHost extends TestHost implements CardWidthHost {
  clientWidth: number;
  renderRoot: ParentNode | null;

  constructor(clientWidth: number, renderRoot: ParentNode | null = null) {
    super();
    this.clientWidth = clientWidth;
    this.renderRoot = renderRoot;
  }
}

interface PartialResizeEntry {
  readonly target?: Element;
  readonly contentBoxSize?: readonly { readonly inlineSize: number; readonly blockSize?: number }[];
  readonly contentRect?: { readonly width: number };
}

interface MockResizeObserverHarness {
  readonly observed: Element[];
  readonly unobserved: Element[];
  readonly observerCount: () => number;
  readonly disconnectCount: () => number;
  readonly setSyncEmitWidth: (width: number | null) => void;
  readonly emit: (observerIndex: number, entries: readonly PartialResizeEntry[]) => void;
}

function installMockResizeObserver(): MockResizeObserverHarness {
  const instances: Array<{ observer: ResizeObserver; cb: ResizeObserverCallback }> = [];
  const observed: Element[] = [];
  const unobserved: Element[] = [];
  let disconnects = 0;
  let syncEmitWidth: number | null = null;

  class MockResizeObserver implements ResizeObserver {
    private readonly _cb: ResizeObserverCallback;
    constructor(cb: ResizeObserverCallback) {
      this._cb = cb;
      instances.push({ observer: this, cb });
    }
    observe(el: Element): void {
      observed.push(el);
      if (syncEmitWidth !== null) {
        this._cb(
          [
            {
              target: el,
              contentBoxSize: [{ inlineSize: syncEmitWidth, blockSize: 100 }],
            } as unknown as ResizeObserverEntry,
          ],
          this,
        );
      }
    }
    unobserve(el: Element): void {
      unobserved.push(el);
    }
    disconnect(): void {
      disconnects += 1;
    }
  }

  vi.stubGlobal("ResizeObserver", MockResizeObserver);

  return {
    observed,
    unobserved,
    observerCount: () => instances.length,
    disconnectCount: () => disconnects,
    setSyncEmitWidth: (width) => {
      syncEmitWidth = width;
    },
    emit: (observerIndex, entries) => {
      const entry = instances[observerIndex];
      expect(entry).toBeDefined();
      entry.cb(entries as unknown as ResizeObserverEntry[], entry.observer);
    },
  };
}

describe("CardWidthController", () => {
  it("seeds width from clientWidth, observes ha-card contentRect changes, swaps targets, and disconnects", () => {
    const ro = installMockResizeObserver();
    const root = document.createElement("div");
    const card1 = document.createElement("ha-card");
    root.appendChild(card1);
    const host = new CardWidthTestHost(400, root);

    const widths: number[] = [];
    const ctrl = new CardWidthController(host, (w) => widths.push(w));
    expect(host.controllers).toEqual([ctrl]);

    ctrl.hostConnected();
    expect(ctrl.width).toBe(368);
    expect(widths).toEqual([368]);
    expect(ro.observed).toEqual([card1]);

    // Resize callback updates width only when positive and changed.
    ro.emit(0, [{ contentRect: { width: 520 } }]);
    ro.emit(0, [{ contentRect: { width: 520 } }]);
    ro.emit(0, [{ contentRect: { width: 0 } }]);
    expect(ctrl.width).toBe(520);
    expect(widths).toEqual([368, 520]);

    // Unchanged ha-card is a no-op; swapping ha-card unobserves old and observes new.
    ctrl.hostUpdated();
    expect(ro.observed).toHaveLength(1);
    const card2 = document.createElement("ha-card");
    root.replaceChildren(card2);
    ctrl.hostUpdated();
    expect(ro.unobserved).toEqual([card1]);
    expect(ro.observed).toEqual([card1, card2]);

    ctrl.hostDisconnected();
    expect(ro.disconnectCount()).toBe(1);
  });

  it("handles missing ResizeObserver and non-positive or non-finite clientWidth gracefully", () => {
    vi.stubGlobal("ResizeObserver", undefined);
    const root = document.createElement("div");
    root.appendChild(document.createElement("ha-card"));
    const host = new CardWidthTestHost(0, root);

    const onWidth = vi.fn();
    const ctrl = new CardWidthController(host, onWidth);
    ctrl.hostConnected();
    ctrl.hostUpdated();
    ctrl.hostDisconnected();
    expect(ctrl.width).toBe(0);
    expect(onWidth).not.toHaveBeenCalled();

    // Small (<= 32px chrome padding), NaN, and Infinity host widths never emit 0 or corrupt width.
    for (const invalid of [20, 32, Number.NaN, Number.POSITIVE_INFINITY]) {
      host.clientWidth = invalid;
      ctrl.hostConnected();
      ctrl.hostDisconnected();
    }
    expect(ctrl.width).toBe(0);
    expect(onWidth).not.toHaveBeenCalled();
  });

  it("reads contentBoxSize with contentRect fallback, filters stale targets, and guards lifecycle races", () => {
    const ro = installMockResizeObserver();
    const root = document.createElement("div");
    const host = new CardWidthTestHost(400, null);

    const widths: number[] = [];
    const ctrl = new CardWidthController(host, (w) => widths.push(w));

    // hostUpdated() before hostConnected() must not allocate or attach an observer.
    const card1 = document.createElement("ha-card");
    root.appendChild(card1);
    host.renderRoot = root;
    ctrl.hostUpdated();
    expect(ro.observerCount()).toBe(0);
    expect(ro.observed).toHaveLength(0);

    // Connecting with null renderRoot seeds width cleanly without throwing or creating observer.
    host.renderRoot = null;
    ctrl.hostConnected();
    expect(ctrl.width).toBe(368);
    expect(widths).toEqual([368]);
    expect(ro.observerCount()).toBe(0);

    // Attaching renderRoot with ha-card observes card1 and handles synchronous observe emission.
    host.renderRoot = root;
    ro.setSyncEmitWidth(419.5);
    ctrl.hostUpdated();
    ro.setSyncEmitWidth(null);
    expect(ro.observed).toEqual([card1]);
    expect(ctrl.width).toBe(419.5);
    expect(widths).toEqual([368, 419.5]);

    // Prefers contentBoxSize[0].inlineSize, falls back to contentRect when empty, ignores invalid entries.
    ro.emit(0, [
      {
        target: card1,
        contentBoxSize: [{ inlineSize: 420.25, blockSize: 120 }],
        contentRect: { width: 999 },
      },
    ]);
    ro.emit(0, [{ target: card1, contentBoxSize: [], contentRect: { width: 500 } }]);
    ro.emit(0, []);
    ro.emit(0, [{}]);
    ro.emit(0, [{ target: card1, contentRect: { width: Number.NaN } }]);
    ro.emit(0, [{ target: card1, contentRect: { width: Number.POSITIVE_INFINITY } }]);
    ro.emit(0, [{ target: card1, contentRect: { width: -10 } }]);
    expect(ctrl.width).toBe(500);
    expect(widths).toEqual([368, 419.5, 420.25, 500]);

    // Stale target entries are skipped while matching target entries earlier in the batch still apply.
    const otherCard = document.createElement("ha-card");
    ro.emit(0, [
      { target: card1, contentRect: { width: 510 } },
      { target: otherCard, contentRect: { width: 300 } },
    ]);
    ro.emit(0, [{ target: otherCard, contentRect: { width: 280 } }]);
    expect(ctrl.width).toBe(510);
    expect(widths).toEqual([368, 419.5, 420.25, 500, 510]);

    // Removing ha-card unobserves it cleanly; re-adding a new card reuses the observer.
    root.replaceChildren();
    ctrl.hostUpdated();
    expect(ro.unobserved).toEqual([card1]);
    const card2 = document.createElement("ha-card");
    root.appendChild(card2);
    ctrl.hostUpdated();
    expect(ro.observerCount()).toBe(1);
    expect(ro.observed).toEqual([card1, card2]);

    // Disconnecting ignores stale observer callbacks and prevents hostUpdated() from leaking a new observer.
    ctrl.hostDisconnected();
    expect(ro.disconnectCount()).toBe(1);
    ro.emit(0, [{ target: card2, contentRect: { width: 700 } }]);
    ctrl.hostUpdated();
    expect(ro.observerCount()).toBe(1);
    expect(ctrl.width).toBe(510);

    // Reconnecting deduplicates unchanged seeded width, creates a fresh observer, and ignores stale observer #0.
    host.clientWidth = 542; // 542 - 32 === 510 (unchanged)
    ctrl.hostConnected();
    expect(ro.observerCount()).toBe(2);
    expect(widths).toEqual([368, 419.5, 420.25, 500, 510]);

    ro.emit(0, [{ target: card2, contentRect: { width: 777 } }]);
    expect(ctrl.width).toBe(510);

    ro.emit(1, [{ target: card2, contentRect: { width: 640 } }]);
    expect(ctrl.width).toBe(640);
    expect(widths).toEqual([368, 419.5, 420.25, 500, 510, 640]);

    // Reconnecting at a different host width seeds the new width immediately.
    ctrl.hostDisconnected();
    host.clientWidth = 360;
    ctrl.hostConnected();
    expect(ctrl.width).toBe(328);
    expect(widths).toEqual([368, 419.5, 420.25, 500, 510, 640, 328]);
    ctrl.hostDisconnected();
    expect(ro.disconnectCount()).toBe(3);
  });
});
