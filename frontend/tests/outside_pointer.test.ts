import type { ReactiveController } from "lit";
import { describe, expect, it, vi } from "vitest";

import { clampPopoutToBounds } from "../src/cards/popout_position.ts";
import { OutsidePointerController } from "../src/controllers/outside_pointer.ts";

class StubHost {
  public isConnected: boolean | undefined;
  public ownerDocument: Document | null | undefined;
  private readonly _controllers: ReactiveController[] = [];

  constructor(opts?: { isConnected?: boolean | undefined; ownerDocument?: Document | null }) {
    this.isConnected = opts && "isConnected" in opts ? opts.isConnected : true;
    this.ownerDocument = opts && "ownerDocument" in opts ? opts.ownerDocument : document;
  }

  addController(controller: ReactiveController): void {
    this._controllers.push(controller);
  }

  removeController(controller: ReactiveController): void {
    const idx = this._controllers.indexOf(controller);
    if (idx !== -1) this._controllers.splice(idx, 1);
  }

  requestUpdate(): void {}

  get updateComplete(): Promise<boolean> {
    return Promise.resolve(true);
  }

  connect(): void {
    this.isConnected = true;
    for (const c of this._controllers) c.hostConnected?.();
  }

  disconnect(): void {
    this.isConnected = false;
    for (const c of this._controllers) c.hostDisconnected?.();
  }
}

describe("OutsidePointerController", () => {
  it("detaches document pointerdown listener on disconnect and never leaks when synced while disconnected", () => {
    const addSpy = vi.spyOn(document, "addEventListener");
    const removeSpy = vi.spyOn(document, "removeEventListener");
    const host = new StubHost();
    const ctrl = new OutsidePointerController(host);
    const onOutside = vi.fn();
    const insideEl = document.createElement("div");

    ctrl.sync(true, onOutside, (path) => path.includes(insideEl));
    expect(ctrl.active).toBe(true);
    expect(addSpy).toHaveBeenCalledWith("pointerdown", expect.any(Function), { capture: true });

    // Re-syncing while already attached to the same document is a no-op for listener registration.
    const countBefore = addSpy.mock.calls.length;
    ctrl.sync(true, onOutside, (path) => path.includes(insideEl));
    expect(addSpy.mock.calls.length).toBe(countBefore);

    // Events whose composedPath includes the anchor are ignored.
    const insideEv = new Event("pointerdown", { bubbles: true, composed: true });
    Object.defineProperty(insideEv, "composedPath", {
      value: () => [insideEl, document.body, document],
    });
    document.body.dispatchEvent(insideEv);
    expect(onOutside).not.toHaveBeenCalled();

    // Events outside invoke onOutside.
    const outsideEv = new Event("pointerdown", { bubbles: true, composed: true });
    Object.defineProperty(outsideEv, "composedPath", { value: () => [document.body, document] });
    document.body.dispatchEvent(outsideEv);
    expect(onOutside).toHaveBeenCalledTimes(1);

    // Disconnecting immediately detaches listener; subsequent sync while disconnected does not re-attach.
    host.disconnect();
    expect(ctrl.active).toBe(false);
    expect(removeSpy).toHaveBeenCalledWith("pointerdown", expect.any(Function), { capture: true });

    ctrl.sync(true, onOutside);
    expect(ctrl.active).toBe(false);
    document.body.dispatchEvent(outsideEv);
    expect(onOutside).toHaveBeenCalledTimes(1);

    // Reconnecting attaches again, and stop() detaches cleanly.
    host.connect();
    expect(ctrl.active).toBe(true);
    document.body.dispatchEvent(outsideEv);
    expect(onOutside).toHaveBeenCalledTimes(2);

    ctrl.stop();
    expect(ctrl.active).toBe(false);
    document.body.dispatchEvent(outsideEv);
    expect(onOutside).toHaveBeenCalledTimes(2);

    addSpy.mockRestore();
    removeSpy.mockRestore();
  });

  it("handles omitted isConnected, sync(false), missing composedPath, fallback document, and document switching", () => {
    // Host without boolean isConnected defaults to connected=true and falls back to global document.
    const host = new StubHost({ isConnected: undefined, ownerDocument: null });
    const ctrl = new OutsidePointerController(host);
    const onOutside = vi.fn();

    ctrl.sync(true, onOutside);
    expect(ctrl.active).toBe(true);

    // sync(false) stops and detaches cleanly.
    ctrl.sync(false);
    expect(ctrl.active).toBe(false);

    // sync(true, undefined) also stops cleanly.
    (ctrl.sync as (enabled: boolean, cb?: (ev: PointerEvent) => void) => void)(true, undefined);
    expect(ctrl.active).toBe(false);

    // Custom mock documents to test document switching, missing composedPath, and stale callback after stop().
    const captured: {
      a: ((ev: PointerEvent) => void) | null;
      b: ((ev: PointerEvent) => void) | null;
    } = { a: null, b: null };
    const docA = {
      addEventListener: vi.fn((_type: string, cb: (ev: PointerEvent) => void) => {
        captured.a = cb;
      }),
      removeEventListener: vi.fn(),
    } as unknown as Document;

    const docB = {
      addEventListener: vi.fn((_type: string, cb: (ev: PointerEvent) => void) => {
        captured.b = cb;
      }),
      removeEventListener: vi.fn(),
    } as unknown as Document;

    host.ownerDocument = docA;
    const isInside = vi.fn((path: readonly EventTarget[]) => path.length > 0);
    ctrl.sync(true, onOutside, isInside);
    expect(docA.addEventListener).toHaveBeenCalledTimes(1);
    expect(captured.a).not.toBeNull();

    // Event without composedPath passes an empty path array.
    captured.a?.({} as PointerEvent);
    expect(isInside).toHaveBeenCalledWith([], {});
    expect(onOutside).toHaveBeenCalledTimes(1);

    // Switching ownerDocument detaches from docA and attaches to docB.
    host.ownerDocument = docB;
    ctrl.sync(true, onOutside);
    expect(docA.removeEventListener).toHaveBeenCalledTimes(1);
    expect(docB.addEventListener).toHaveBeenCalledTimes(1);

    // Calling a previously captured listener after stop() is a no-op.
    ctrl.stop();
    expect(docB.removeEventListener).toHaveBeenCalledTimes(1);
    captured.b?.({} as PointerEvent);
    expect(onOutside).toHaveBeenCalledTimes(1);
  });

  it("stays inactive when neither ownerDocument nor global document exists", () => {
    const host = new StubHost({ isConnected: false, ownerDocument: null });
    const ctrl = new OutsidePointerController(host);
    const onOutside = vi.fn();

    expect(ctrl.active).toBe(false);
    vi.stubGlobal("document", undefined);
    try {
      host.connect();
      ctrl.sync(true, onOutside);
      expect(ctrl.active).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("captures outside pointerdown even when a Shadow DOM target stops propagation", () => {
    const host = new StubHost();
    const ctrl = new OutsidePointerController(host, { includeClick: true });
    const onOutside = vi.fn();
    const anchor = document.createElement("div");

    const otherHost = document.createElement("div");
    const otherShadow = otherHost.attachShadow({ mode: "open" });
    const blocker = document.createElement("button");
    blocker.addEventListener("pointerdown", (ev) => {
      ev.stopPropagation();
    });
    otherShadow.appendChild(blocker);
    document.body.append(anchor, otherHost);

    ctrl.sync(true, onOutside, (path) => path.includes(anchor));
    blocker.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
    expect(onOutside).toHaveBeenCalledTimes(1);

    // Optional includeClick catches synthetic outside clicks as well.
    document.body.click();
    expect(onOutside).toHaveBeenCalledTimes(2);

    ctrl.stop();
    anchor.remove();
    otherHost.remove();
  });
});

describe("clampPopoutToBounds", () => {
  it("clamps horizontal overflow inside card/viewport bounds and flips upward popout below when top clearance is tight", () => {
    const card = document.createElement("div");
    const anchor = document.createElement("div");
    const panel = document.createElement("div");
    panel.style.position = "absolute";
    anchor.appendChild(panel);
    card.appendChild(anchor);
    document.body.appendChild(card);

    const origInnerWidth = window.innerWidth;
    const origInnerHeight = window.innerHeight;
    Object.defineProperty(window, "innerWidth", { value: 600, configurable: true });
    Object.defineProperty(window, "innerHeight", { value: 800, configurable: true });

    try {
      vi.spyOn(card, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 20, 600, 420));
      vi.spyOn(anchor, "getBoundingClientRect").mockReturnValue(new DOMRect(16, 120, 120, 36));
      vi.spyOn(panel, "getBoundingClientRect").mockReturnValue(new DOMRect(-140, 164, 360, 240));
      Object.defineProperty(panel, "offsetHeight", { value: 240, configurable: true });

      const res = clampPopoutToBounds(panel, card, {
        preferredPlacement: "above",
        anchor,
      });

      expect(res.applied).toBe(true);
      expect(res.placement).toBe("below");
      expect(panel.dataset.popoutPlacement).toBe("below");
      expect(res.shiftX).toBe(148);
      expect(panel.style.getPropertyValue("--mv-popout-shift-x")).toBe("148px");
      expect(panel.hasAttribute("data-popout-shifted")).toBe(true);

      // Mobile static drawer clears positioning attributes without mutating layout.
      panel.style.position = "static";
      const staticRes = clampPopoutToBounds(panel, card, { preferredPlacement: "above", anchor });
      expect(staticRes.applied).toBe(false);
      expect(panel.hasAttribute("data-popout-shifted")).toBe(false);
      expect(panel.hasAttribute("data-popout-placement")).toBe(false);
      expect(panel.style.getPropertyValue("--mv-popout-shift-x")).toBe("");
    } finally {
      Object.defineProperty(window, "innerWidth", { value: origInnerWidth, configurable: true });
      Object.defineProperty(window, "innerHeight", { value: origInnerHeight, configurable: true });
      card.remove();
    }
  });
});
