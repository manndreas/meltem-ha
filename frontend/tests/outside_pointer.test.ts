import type { ReactiveController } from "lit";
import { describe, expect, it, vi } from "vitest";

import { clampPopoutToBounds } from "../src/cards/popout_position.ts";
import { OutsidePointerController } from "../src/controllers/outside_pointer.ts";

class StubHost {
  public isConnected = true;
  public readonly ownerDocument = document;
  private readonly _controllers: ReactiveController[] = [];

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
    expect(addSpy).toHaveBeenCalledWith("pointerdown", expect.any(Function));

    // Events whose composedPath includes the anchor are ignored.
    const insideEv = new Event("pointerdown", { bubbles: true, composed: true });
    Object.defineProperty(insideEv, "composedPath", { value: () => [insideEl, document.body] });
    document.dispatchEvent(insideEv);
    expect(onOutside).not.toHaveBeenCalled();

    // Events outside invoke onOutside.
    const outsideEv = new Event("pointerdown", { bubbles: true, composed: true });
    Object.defineProperty(outsideEv, "composedPath", { value: () => [document.body] });
    document.dispatchEvent(outsideEv);
    expect(onOutside).toHaveBeenCalledTimes(1);

    // Disconnecting immediately detaches listener; subsequent sync while disconnected does not re-attach.
    host.disconnect();
    expect(ctrl.active).toBe(false);
    expect(removeSpy).toHaveBeenCalledWith("pointerdown", expect.any(Function));

    ctrl.sync(true, onOutside);
    expect(ctrl.active).toBe(false);
    document.dispatchEvent(outsideEv);
    expect(onOutside).toHaveBeenCalledTimes(1);

    // Reconnecting attaches again, and stop() detaches cleanly.
    host.connect();
    expect(ctrl.active).toBe(true);
    document.dispatchEvent(outsideEv);
    expect(onOutside).toHaveBeenCalledTimes(2);

    ctrl.stop();
    expect(ctrl.active).toBe(false);
    document.dispatchEvent(outsideEv);
    expect(onOutside).toHaveBeenCalledTimes(2);

    addSpy.mockRestore();
    removeSpy.mockRestore();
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
