import type { ReactiveController, ReactiveControllerHost } from "lit";
import { describe, expect, it, vi } from "vitest";

import { CardWidthController, type CardWidthHost } from "../src/controllers/card_width.ts";
import { EscapeController } from "../src/controllers/escape.ts";
import { IntervalController, type IntervalHost } from "../src/controllers/interval.ts";
import { WidgetDataController } from "../src/controllers/widget_data.ts";
import type { HassConnection, HomeAssistant } from "../src/types.ts";
import { makeMockHass, mockCallWS } from "./helpers/hass.ts";

class TestHost implements ReactiveControllerHost {
  controllers: ReactiveController[] = [];
  updates = 0;

  addController(controller: ReactiveController): void {
    this.controllers.push(controller);
  }
  removeController(controller: ReactiveController): void {
    this.controllers = this.controllers.filter((c) => c !== controller);
  }
  requestUpdate(): void {
    this.updates += 1;
  }
  get updateComplete(): Promise<boolean> {
    return Promise.resolve(true);
  }
  connect(): void {
    for (const c of this.controllers) c.hostConnected?.();
  }
  updated(): void {
    for (const c of this.controllers) c.hostUpdated?.();
  }
  disconnect(): void {
    for (const c of this.controllers) c.hostDisconnected?.();
  }
}

describe("IntervalController", () => {
  it("starts, deduplicates identical intervals, stops, and cleans up on disconnect", () => {
    vi.useFakeTimers();
    try {
      const host = new TestHost();
      const ctrl = new IntervalController(host);
      const cb = vi.fn();

      expect(ctrl.running).toBe(false);
      expect(ctrl.intervalMs).toBe(0);
      ctrl.ensure(cb, 1000);
      ctrl.ensure(cb, 1000);
      expect(ctrl.running).toBe(true);
      expect(ctrl.intervalMs).toBe(1000);

      vi.advanceTimersByTime(2500);
      expect(cb).toHaveBeenCalledTimes(2);

      host.disconnect();
      expect(ctrl.running).toBe(false);
      expect(ctrl.intervalMs).toBe(0);
      vi.advanceTimersByTime(3000);
      expect(cb).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("pauses ticks when hidden, invokes onVisible on resume, updates callbacks at same ms, and detaches visibility listener", () => {
    vi.useFakeTimers();
    const origHiddenDesc = Object.getOwnPropertyDescriptor(document, "hidden");
    const origVisDesc = Object.getOwnPropertyDescriptor(document, "visibilityState");
    const setHidden = (hidden: boolean): void => {
      Object.defineProperty(document, "hidden", { value: hidden, configurable: true });
      Object.defineProperty(document, "visibilityState", {
        value: hidden ? "hidden" : "visible",
        configurable: true,
      });
    };
    try {
      const host = new TestHost();
      const ctrl = new IntervalController(host);
      const tick1 = vi.fn();
      const tick2 = vi.fn();
      const onVisible = vi.fn();

      setHidden(true);
      ctrl.ensure(tick1, 1000, { pauseWhenHidden: true, onVisible });
      vi.advanceTimersByTime(3000);
      expect(tick1).not.toHaveBeenCalled();

      // visibilitychange while still hidden does not invoke onVisible.
      document.dispatchEvent(new Event("visibilitychange"));
      expect(onVisible).not.toHaveBeenCalled();

      // visibilityState === "hidden" alone (even if document.hidden is false) also pauses ticks.
      Object.defineProperty(document, "hidden", { value: false, configurable: true });
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      vi.advanceTimersByTime(1000);
      expect(tick1).not.toHaveBeenCalled();
      document.dispatchEvent(new Event("visibilitychange"));
      expect(onVisible).not.toHaveBeenCalled();

      // Returning visible triggers onVisible immediately and resumes ticks.
      setHidden(false);
      document.dispatchEvent(new Event("visibilitychange"));
      expect(onVisible).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(1000);
      expect(tick1).toHaveBeenCalledTimes(1);

      // Calling ensure() with the same ms refreshes callback and detaches visibility listener when onVisible is omitted.
      ctrl.ensure(tick2, 1000);
      vi.advanceTimersByTime(1000);
      expect(tick1).toHaveBeenCalledTimes(1);
      expect(tick2).toHaveBeenCalledTimes(1);
      document.dispatchEvent(new Event("visibilitychange"));
      expect(onVisible).toHaveBeenCalledTimes(1);

      // Re-attaching onVisible at same ms and disconnecting removes the listener cleanly.
      const onVisible2 = vi.fn();
      ctrl.ensure(tick2, 1000, { pauseWhenHidden: true, onVisible: onVisible2 });
      host.disconnect();
      document.dispatchEvent(new Event("visibilitychange"));
      expect(onVisible2).not.toHaveBeenCalled();
    } finally {
      if (origHiddenDesc) {
        Object.defineProperty(document, "hidden", origHiddenDesc);
      } else {
        Object.defineProperty(document, "hidden", { value: false, configurable: true });
      }
      if (origVisDesc) {
        Object.defineProperty(document, "visibilityState", origVisDesc);
      } else {
        Object.defineProperty(document, "visibilityState", {
          value: "visible",
          configurable: true,
        });
      }
      vi.useRealTimers();
    }
  });

  it("clamps delays above 32-bit setInterval max, avoids listener churn on period change, and handles re-entrant callbacks", () => {
    vi.useFakeTimers();
    const setIntervalSpy = vi.spyOn(globalThis, "setInterval");
    const addSpy = vi.spyOn(document, "addEventListener");
    const removeSpy = vi.spyOn(document, "removeEventListener");
    try {
      const host = new TestHost();
      const ctrl = new IntervalController(host);
      const onVis1 = vi.fn();
      const onVis2 = vi.fn();
      const tick1 = vi.fn();

      // Delays exceeding the signed 32-bit int max clamp to 2_147_483_647 ms and deduplicate.
      ctrl.ensure(tick1, 3_000_000_000, { onVisible: onVis1 });
      expect(ctrl.running).toBe(true);
      expect(ctrl.intervalMs).toBe(2_147_483_647);
      expect(setIntervalSpy).toHaveBeenLastCalledWith(expect.any(Function), 2_147_483_647);
      expect(setIntervalSpy).toHaveBeenCalledTimes(1);
      expect(addSpy).toHaveBeenCalledTimes(1);

      ctrl.ensure(tick1, 5_000_000_000, { onVisible: onVis2 });
      expect(setIntervalSpy).toHaveBeenCalledTimes(1);
      expect(addSpy).toHaveBeenCalledTimes(1);
      expect(removeSpy).not.toHaveBeenCalled();

      // Changing the interval period restarts only the timer without detaching/re-attaching visibilitychange.
      ctrl.ensure(tick1, 1000, { onVisible: onVis2 });
      expect(ctrl.intervalMs).toBe(1000);
      expect(setIntervalSpy).toHaveBeenCalledTimes(2);
      expect(addSpy).toHaveBeenCalledTimes(1);
      expect(removeSpy).not.toHaveBeenCalled();

      // Invalid durations stop an active interval and detach its visibility listener.
      for (const bad of [0, -100, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
        ctrl.ensure(tick1, 1000, { onVisible: onVis2 });
        expect(ctrl.running).toBe(true);
        ctrl.ensure(tick1, bad);
        expect(ctrl.running).toBe(false);
        expect(ctrl.intervalMs).toBe(0);
      }

      // Re-entrant tick calling ensure() switches to the new period and callback cleanly.
      const reentrantStop = vi.fn(() => {
        ctrl.stop();
      });
      const reentrantSwitch = vi.fn(() => {
        ctrl.ensure(reentrantStop, 500);
      });
      ctrl.ensure(reentrantSwitch, 1000);
      vi.advanceTimersByTime(1000);
      expect(reentrantSwitch).toHaveBeenCalledTimes(1);
      expect(ctrl.intervalMs).toBe(500);
      vi.advanceTimersByTime(500);
      expect(reentrantStop).toHaveBeenCalledTimes(1);
      expect(ctrl.running).toBe(false);
      expect(ctrl.intervalMs).toBe(0);
      vi.advanceTimersByTime(2000);
      expect(reentrantStop).toHaveBeenCalledTimes(1);

      // Re-entrant onVisible calling stop() tears down timer and visibility listener cleanly.
      const tickAfterVis = vi.fn();
      const onVisStop = vi.fn(() => {
        ctrl.stop();
      });
      ctrl.ensure(tickAfterVis, 1000, { onVisible: onVisStop });
      document.dispatchEvent(new Event("visibilitychange"));
      expect(onVisStop).toHaveBeenCalledTimes(1);
      expect(ctrl.running).toBe(false);
      vi.advanceTimersByTime(3000);
      expect(tickAfterVis).not.toHaveBeenCalled();
      document.dispatchEvent(new Event("visibilitychange"));
      expect(onVisStop).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("defers timers and listeners while detached, resumes on reconnect, and stays idempotent across lifecycle calls", () => {
    vi.useFakeTimers();
    const setIntervalSpy = vi.spyOn(globalThis, "setInterval");
    const addSpy = vi.spyOn(document, "addEventListener");
    const removeSpy = vi.spyOn(document, "removeEventListener");
    try {
      const detachedEl = document.createElement("div") as unknown as HTMLElement & IntervalHost;
      detachedEl.addController = () => {};
      detachedEl.removeController = () => {};
      detachedEl.requestUpdate = () => {};
      Object.defineProperty(detachedEl, "updateComplete", { value: Promise.resolve(true) });

      const ctrl = new IntervalController(detachedEl);
      const tick1 = vi.fn();
      const tick2 = vi.fn();
      const onVis1 = vi.fn();
      const onVis2 = vi.fn();

      // Ensuring before connect remembers config without starting a timer or attaching listeners.
      ctrl.ensure(tick1, 1000, { onVisible: onVis1 });
      expect(ctrl.running).toBe(false);
      expect(ctrl.intervalMs).toBe(0);
      expect(setIntervalSpy).not.toHaveBeenCalled();
      expect(addSpy).not.toHaveBeenCalled();
      vi.advanceTimersByTime(3000);
      document.dispatchEvent(new Event("visibilitychange"));
      expect(tick1).not.toHaveBeenCalled();
      expect(onVis1).not.toHaveBeenCalled();

      // Connecting starts once; repeated hostConnected() is idempotent.
      ctrl.hostConnected();
      ctrl.hostConnected();
      expect(ctrl.running).toBe(true);
      expect(ctrl.intervalMs).toBe(1000);
      expect(setIntervalSpy).toHaveBeenCalledTimes(1);
      expect(addSpy).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(1000);
      document.dispatchEvent(new Event("visibilitychange"));
      expect(tick1).toHaveBeenCalledTimes(1);
      expect(onVis1).toHaveBeenCalledTimes(1);

      // Disconnecting clears once; repeated hostDisconnected() is idempotent.
      ctrl.hostDisconnected();
      ctrl.hostDisconnected();
      expect(ctrl.running).toBe(false);
      expect(ctrl.intervalMs).toBe(0);
      expect(removeSpy).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(3000);
      document.dispatchEvent(new Event("visibilitychange"));
      expect(tick1).toHaveBeenCalledTimes(1);
      expect(onVis1).toHaveBeenCalledTimes(1);

      // Updating config while disconnected stays idle until reconnect.
      ctrl.ensure(tick2, 2000, { onVisible: onVis2 });
      expect(ctrl.running).toBe(false);
      expect(setIntervalSpy).toHaveBeenCalledTimes(1);
      expect(addSpy).toHaveBeenCalledTimes(1);

      ctrl.hostConnected();
      expect(ctrl.running).toBe(true);
      expect(ctrl.intervalMs).toBe(2000);
      expect(setIntervalSpy).toHaveBeenCalledTimes(2);
      expect(addSpy).toHaveBeenCalledTimes(2);
      vi.advanceTimersByTime(2000);
      document.dispatchEvent(new Event("visibilitychange"));
      expect(tick2).toHaveBeenCalledTimes(1);
      expect(onVis2).toHaveBeenCalledTimes(1);

      // Stopping while disconnected prevents re-starting on subsequent reconnect.
      ctrl.hostDisconnected();
      ctrl.stop();
      ctrl.hostConnected();
      expect(ctrl.running).toBe(false);
      expect(ctrl.intervalMs).toBe(0);
      expect(setIntervalSpy).toHaveBeenCalledTimes(2);
      expect(addSpy).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("targets host.ownerDocument across secondary documents and migrates cleanly on document adoption", () => {
    vi.useFakeTimers();
    try {
      const subDoc = document.implementation.createHTMLDocument("sub");
      const hostEl = subDoc.createElement("div") as unknown as HTMLElement & IntervalHost;
      hostEl.addController = () => {};
      hostEl.removeController = () => {};
      hostEl.requestUpdate = () => {};
      Object.defineProperty(hostEl, "updateComplete", { value: Promise.resolve(true) });
      subDoc.body.appendChild(hostEl);

      Object.defineProperty(subDoc, "hidden", { value: true, configurable: true });
      Object.defineProperty(subDoc, "visibilityState", { value: "hidden", configurable: true });

      const ctrl = new IntervalController(hostEl);
      const tick = vi.fn();
      const onVisible = vi.fn();
      ctrl.ensure(tick, 1000, { pauseWhenHidden: true, onVisible });

      // subDoc is hidden while global document is visible -> ticks are paused and global events ignored.
      vi.advanceTimersByTime(2000);
      expect(tick).not.toHaveBeenCalled();
      document.dispatchEvent(new Event("visibilitychange"));
      expect(onVisible).not.toHaveBeenCalled();

      // Making subDoc visible resumes ticks and invokes onVisible on subDoc visibilitychange.
      Object.defineProperty(subDoc, "hidden", { value: false, configurable: true });
      Object.defineProperty(subDoc, "visibilityState", { value: "visible", configurable: true });
      subDoc.dispatchEvent(new Event("visibilitychange"));
      expect(onVisible).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(1000);
      expect(tick).toHaveBeenCalledTimes(1);

      // Adopting the element into the main document migrates the visibility listener off subDoc.
      document.adoptNode(hostEl);
      document.body.appendChild(hostEl);
      ctrl.ensure(tick, 1000, { pauseWhenHidden: true, onVisible });
      subDoc.dispatchEvent(new Event("visibilitychange"));
      expect(onVisible).toHaveBeenCalledTimes(1);
      document.dispatchEvent(new Event("visibilitychange"));
      expect(onVisible).toHaveBeenCalledTimes(2);

      ctrl.stop();
      expect(ctrl.running).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("handles SSR / missing global document safely without throwing or leaking listeners", () => {
    vi.useFakeTimers();
    const origDoc = document;
    const removeSpy = vi.spyOn(origDoc, "removeEventListener");
    try {
      const host = new TestHost();
      const ctrl = new IntervalController(host);
      const tick = vi.fn();
      const onVisible = vi.fn();

      // Attaching while document exists, then losing global document, still detaches cleanly.
      ctrl.ensure(tick, 1000, { pauseWhenHidden: true, onVisible });
      vi.stubGlobal("document", undefined);
      ctrl.stop();
      expect(ctrl.running).toBe(false);
      expect(removeSpy).toHaveBeenCalledTimes(1);

      // Running with pauseWhenHidden + onVisible when document is undefined does not throw or pause.
      ctrl.ensure(tick, 1000, { pauseWhenHidden: true, onVisible });
      expect(ctrl.running).toBe(true);
      vi.advanceTimersByTime(2000);
      expect(tick).toHaveBeenCalledTimes(2);

      host.disconnect();
      expect(ctrl.running).toBe(false);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });
});

describe("EscapeController", () => {
  it("listens on document only while active, filters non-plain Escape events, swaps handlers without duplicate listeners, and cleans up on disconnect", () => {
    const addSpy = vi.spyOn(document, "addEventListener");
    const removeSpy = vi.spyOn(document, "removeEventListener");
    const host = new TestHost();
    const ctrl = new EscapeController(host);
    const onEscape = vi.fn();
    const onEscape2 = vi.fn();

    expect(ctrl.active).toBe(false);
    ctrl.sync(false, onEscape);
    ctrl.stop();
    expect(ctrl.active).toBe(false);

    ctrl.sync(true, onEscape);
    expect(ctrl.active).toBe(true);
    expect(addSpy).toHaveBeenCalledTimes(1);

    // Non-Escape, prevented, composing, repeat, and modifier-chord Escape events are ignored.
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    const prevented = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    prevented.preventDefault();
    document.dispatchEvent(prevented);
    for (const init of [
      { isComposing: true },
      { repeat: true },
      { altKey: true },
      { ctrlKey: true },
      { metaKey: true },
      { shiftKey: true },
    ]) {
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, ...init }),
      );
    }
    expect(onEscape).not.toHaveBeenCalled();

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onEscape).toHaveBeenCalledTimes(1);

    // Updating the handler while active reuses the existing document listener.
    ctrl.sync(true, onEscape2);
    expect(addSpy).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onEscape).toHaveBeenCalledTimes(1);
    expect(onEscape2).toHaveBeenCalledTimes(1);

    // Missing runtime callback or enabled=false detaches cleanly.
    ctrl.sync(true, undefined as unknown as (ev: KeyboardEvent) => void);
    expect(ctrl.active).toBe(false);
    expect(removeSpy).toHaveBeenCalledTimes(1);

    ctrl.sync(true, onEscape);
    ctrl.sync(false);
    expect(ctrl.active).toBe(false);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onEscape).toHaveBeenCalledTimes(1);

    ctrl.sync(true, onEscape);
    host.disconnect();
    expect(ctrl.active).toBe(false);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onEscape).toHaveBeenCalledTimes(1);
  });

  it("avoids leaking listeners while detached, resumes on reconnect, and stays idempotent across lifecycle calls", () => {
    const addSpy = vi.spyOn(document, "addEventListener");
    const removeSpy = vi.spyOn(document, "removeEventListener");
    const detachedEl = document.createElement("div") as unknown as HTMLElement &
      ReactiveControllerHost;
    detachedEl.addController = () => {};
    detachedEl.removeController = () => {};
    detachedEl.requestUpdate = () => {};
    Object.defineProperty(detachedEl, "updateComplete", { value: Promise.resolve(true) });

    const ctrl = new EscapeController(detachedEl);
    const onEscape1 = vi.fn();
    const onEscape2 = vi.fn();

    // Syncing before connect remembers the handler without leaking a document listener.
    ctrl.sync(true, onEscape1);
    expect(ctrl.active).toBe(false);
    expect(addSpy).not.toHaveBeenCalled();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onEscape1).not.toHaveBeenCalled();

    // Connecting attaches once; repeated hostConnected() is idempotent.
    ctrl.hostConnected();
    ctrl.hostConnected();
    expect(ctrl.active).toBe(true);
    expect(addSpy).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onEscape1).toHaveBeenCalledTimes(1);

    // Disconnecting detaches once; repeated hostDisconnected() is idempotent.
    ctrl.hostDisconnected();
    ctrl.hostDisconnected();
    expect(ctrl.active).toBe(false);
    expect(removeSpy).toHaveBeenCalledTimes(1);

    // Syncing a new handler while disconnected does not attach until reconnected.
    ctrl.sync(true, onEscape2);
    expect(ctrl.active).toBe(false);
    expect(addSpy).toHaveBeenCalledTimes(1);

    ctrl.hostConnected();
    expect(ctrl.active).toBe(true);
    expect(addSpy).toHaveBeenCalledTimes(2);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onEscape1).toHaveBeenCalledTimes(1);
    expect(onEscape2).toHaveBeenCalledTimes(1);

    // Stopping while disconnected prevents re-attaching on subsequent reconnect.
    ctrl.hostDisconnected();
    ctrl.stop();
    ctrl.hostConnected();
    expect(ctrl.active).toBe(false);
    expect(addSpy).toHaveBeenCalledTimes(2);
  });

  it("targets host.ownerDocument across Shadow DOM and secondary documents and migrates on document adoption", () => {
    const subDoc = document.implementation.createHTMLDocument("sub");
    const wrapper = subDoc.createElement("div");
    subDoc.body.appendChild(wrapper);
    const shadow = wrapper.attachShadow({ mode: "open" });
    const hostEl = subDoc.createElement("div") as unknown as HTMLElement & ReactiveControllerHost;
    hostEl.addController = () => {};
    hostEl.removeController = () => {};
    hostEl.requestUpdate = () => {};
    Object.defineProperty(hostEl, "updateComplete", { value: Promise.resolve(true) });
    shadow.appendChild(hostEl);

    const innerBtn = subDoc.createElement("button");
    const hostShadow = hostEl.attachShadow({ mode: "open" });
    hostShadow.appendChild(innerBtn);

    const ctrl = new EscapeController(hostEl);
    const onEscape = vi.fn();
    ctrl.sync(true, onEscape);
    expect(ctrl.active).toBe(true);

    // Global document Escape does not affect a host owned by subDoc.
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onEscape).not.toHaveBeenCalled();

    // Composed Escape bubbling out of Shadow DOM reaches subDoc.
    innerBtn.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }),
    );
    expect(onEscape).toHaveBeenCalledTimes(1);

    // Inner Shadow DOM handler calling preventDefault() suppresses EscapeController.
    const innerPrevent = (ev: KeyboardEvent): void => ev.preventDefault();
    innerBtn.addEventListener("keydown", innerPrevent);
    innerBtn.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        composed: true,
        cancelable: true,
      }),
    );
    expect(onEscape).toHaveBeenCalledTimes(1);
    innerBtn.removeEventListener("keydown", innerPrevent);

    // Adopting the element into the main document migrates the listener off subDoc cleanly.
    document.adoptNode(hostEl);
    document.body.appendChild(hostEl);
    ctrl.sync(true, onEscape);
    subDoc.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onEscape).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onEscape).toHaveBeenCalledTimes(2);

    ctrl.stop();
    expect(ctrl.active).toBe(false);
  });

  it("handles SSR / missing global document safely without throwing or leaving stale state", () => {
    const host = new TestHost();
    const ctrl = new EscapeController(host);
    const onEscape = vi.fn();
    const origDoc = document;
    const removeSpy = vi.spyOn(origDoc, "removeEventListener");

    // Attaching while document exists, then losing global document, still detaches cleanly.
    ctrl.sync(true, onEscape);
    expect(ctrl.active).toBe(true);
    try {
      vi.stubGlobal("document", undefined);
      ctrl.stop();
      expect(ctrl.active).toBe(false);
      expect(removeSpy).toHaveBeenCalledTimes(1);

      // Syncing and lifecycle hooks with no document are safe no-ops.
      ctrl.sync(true, onEscape);
      expect(ctrl.active).toBe(false);
      ctrl.hostDisconnected();
      ctrl.hostConnected();
      expect(ctrl.active).toBe(false);
      ctrl.stop();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe("CardWidthController", () => {
  it("seeds width from clientWidth, observes ha-card contentRect changes, swaps targets, and disconnects", () => {
    const callbacks: ResizeObserverCallback[] = [];
    const observed: Element[] = [];
    const unobserved: Element[] = [];
    let disconnected = false;

    class MockResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        callbacks.push(cb);
      }
      observe(el: Element): void {
        observed.push(el);
      }
      unobserve(el: Element): void {
        unobserved.push(el);
      }
      disconnect(): void {
        disconnected = true;
      }
    }
    vi.stubGlobal("ResizeObserver", MockResizeObserver);

    const root = document.createElement("div");
    const card1 = document.createElement("ha-card");
    root.appendChild(card1);
    const controllers: ReactiveController[] = [];
    const host = {
      clientWidth: 400,
      renderRoot: root,
      addController(c: ReactiveController) {
        controllers.push(c);
      },
      removeController() {},
      requestUpdate() {},
      updateComplete: Promise.resolve(true),
    } as unknown as CardWidthHost;

    const widths: number[] = [];
    const ctrl = new CardWidthController(host, (w) => widths.push(w));

    ctrl.hostConnected();
    expect(ctrl.width).toBe(368);
    expect(widths).toEqual([368]);
    expect(observed).toEqual([card1]);

    // Resize callback updates width only when positive and changed.
    callbacks[0]?.([{ contentRect: { width: 520 } } as ResizeObserverEntry], {} as ResizeObserver);
    callbacks[0]?.([{ contentRect: { width: 520 } } as ResizeObserverEntry], {} as ResizeObserver);
    callbacks[0]?.([{ contentRect: { width: 0 } } as ResizeObserverEntry], {} as ResizeObserver);
    expect(ctrl.width).toBe(520);
    expect(widths).toEqual([368, 520]);

    // Unchanged ha-card is a no-op; swapping ha-card unobserves old and observes new.
    ctrl.hostUpdated();
    expect(observed).toHaveLength(1);
    const card2 = document.createElement("ha-card");
    root.replaceChildren(card2);
    ctrl.hostUpdated();
    expect(unobserved).toEqual([card1]);
    expect(observed).toEqual([card1, card2]);

    ctrl.hostDisconnected();
    expect(disconnected).toBe(true);
  });

  it("handles missing ResizeObserver and non-positive or non-finite clientWidth gracefully", () => {
    vi.stubGlobal("ResizeObserver", undefined);
    const root = document.createElement("div");
    root.appendChild(document.createElement("ha-card"));
    let clientWidth = 0;
    const host: CardWidthHost = {
      get clientWidth() {
        return clientWidth;
      },
      renderRoot: root,
      addController() {},
      removeController() {},
      requestUpdate() {},
      updateComplete: Promise.resolve(true),
    };

    const onWidth = vi.fn();
    const ctrl = new CardWidthController(host, onWidth);
    ctrl.hostConnected();
    ctrl.hostUpdated();
    ctrl.hostDisconnected();
    expect(ctrl.width).toBe(0);
    expect(onWidth).not.toHaveBeenCalled();

    // Small (<= 32px chrome padding), NaN, and Infinity host widths never emit 0 or corrupt width.
    for (const invalid of [20, 32, Number.NaN, Number.POSITIVE_INFINITY]) {
      clientWidth = invalid;
      ctrl.hostConnected();
      ctrl.hostDisconnected();
    }
    expect(ctrl.width).toBe(0);
    expect(onWidth).not.toHaveBeenCalled();
  });

  it("reads contentBoxSize with contentRect fallback, filters stale targets, and guards lifecycle races", () => {
    const callbacks: ResizeObserverCallback[] = [];
    const observed: Element[] = [];
    const unobserved: Element[] = [];
    let disconnects = 0;
    let syncEmitWidth: number | null = null;

    class MockResizeObserver {
      private readonly _cb: ResizeObserverCallback;
      constructor(cb: ResizeObserverCallback) {
        this._cb = cb;
        callbacks.push(cb);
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

    const root = document.createElement("div");
    let clientWidth = 400;
    let renderRoot: ParentNode | null | undefined = null;
    const host: CardWidthHost = {
      get clientWidth() {
        return clientWidth;
      },
      get renderRoot() {
        return renderRoot;
      },
      addController() {},
      removeController() {},
      requestUpdate() {},
      updateComplete: Promise.resolve(true),
    };

    const widths: number[] = [];
    const ctrl = new CardWidthController(host, (w) => widths.push(w));

    // hostUpdated() before hostConnected() must not allocate or attach an observer.
    const card1 = document.createElement("ha-card");
    root.appendChild(card1);
    renderRoot = root;
    ctrl.hostUpdated();
    expect(callbacks).toHaveLength(0);
    expect(observed).toHaveLength(0);

    // Connecting with null renderRoot seeds width cleanly without throwing or creating observer.
    renderRoot = null;
    ctrl.hostConnected();
    expect(ctrl.width).toBe(368);
    expect(widths).toEqual([368]);
    expect(callbacks).toHaveLength(0);

    // Attaching renderRoot with ha-card observes card1 and handles synchronous observe emission.
    renderRoot = root;
    syncEmitWidth = 419.5;
    ctrl.hostUpdated();
    syncEmitWidth = null;
    expect(observed).toEqual([card1]);
    expect(ctrl.width).toBe(419.5);
    expect(widths).toEqual([368, 419.5]);

    const firstCb = callbacks[0];
    // Prefers contentBoxSize[0].inlineSize, falls back to contentRect when empty, ignores invalid entries.
    firstCb(
      [
        {
          target: card1,
          contentBoxSize: [{ inlineSize: 420.25, blockSize: 120 }],
          contentRect: { width: 999 },
        } as unknown as ResizeObserverEntry,
      ],
      {} as ResizeObserver,
    );
    firstCb(
      [
        {
          target: card1,
          contentBoxSize: [],
          contentRect: { width: 500 },
        } as unknown as ResizeObserverEntry,
      ],
      {} as ResizeObserver,
    );
    firstCb([], {} as ResizeObserver);
    firstCb([{} as ResizeObserverEntry], {} as ResizeObserver);
    firstCb(
      [{ target: card1, contentRect: { width: Number.NaN } } as unknown as ResizeObserverEntry],
      {} as ResizeObserver,
    );
    firstCb(
      [
        {
          target: card1,
          contentRect: { width: Number.POSITIVE_INFINITY },
        } as unknown as ResizeObserverEntry,
      ],
      {} as ResizeObserver,
    );
    firstCb(
      [{ target: card1, contentRect: { width: -10 } } as unknown as ResizeObserverEntry],
      {} as ResizeObserver,
    );
    expect(ctrl.width).toBe(500);
    expect(widths).toEqual([368, 419.5, 420.25, 500]);

    // Stale target entries are skipped while matching target entries earlier in the batch still apply.
    const otherCard = document.createElement("ha-card");
    firstCb(
      [
        { target: card1, contentRect: { width: 510 } } as unknown as ResizeObserverEntry,
        { target: otherCard, contentRect: { width: 300 } } as unknown as ResizeObserverEntry,
      ],
      {} as ResizeObserver,
    );
    firstCb(
      [{ target: otherCard, contentRect: { width: 280 } } as unknown as ResizeObserverEntry],
      {} as ResizeObserver,
    );
    expect(ctrl.width).toBe(510);
    expect(widths).toEqual([368, 419.5, 420.25, 500, 510]);

    // Removing ha-card unobserves it cleanly; re-adding a new card reuses the observer.
    root.replaceChildren();
    ctrl.hostUpdated();
    expect(unobserved).toEqual([card1]);
    const card2 = document.createElement("ha-card");
    root.appendChild(card2);
    ctrl.hostUpdated();
    expect(callbacks).toHaveLength(1);
    expect(observed).toEqual([card1, card2]);

    // Disconnecting ignores stale observer callbacks and prevents hostUpdated() from leaking a new observer.
    ctrl.hostDisconnected();
    expect(disconnects).toBe(1);
    firstCb(
      [{ target: card2, contentRect: { width: 700 } } as unknown as ResizeObserverEntry],
      {} as ResizeObserver,
    );
    ctrl.hostUpdated();
    expect(callbacks).toHaveLength(1);
    expect(ctrl.width).toBe(510);

    // Reconnecting deduplicates unchanged seeded width, creates a fresh observer, and ignores stale firstCb.
    clientWidth = 542; // 542 - 32 === 510 (unchanged)
    ctrl.hostConnected();
    expect(callbacks).toHaveLength(2);
    expect(widths).toEqual([368, 419.5, 420.25, 500, 510]);

    firstCb(
      [{ target: card2, contentRect: { width: 777 } } as unknown as ResizeObserverEntry],
      {} as ResizeObserver,
    );
    expect(ctrl.width).toBe(510);

    callbacks[1](
      [{ target: card2, contentRect: { width: 640 } } as unknown as ResizeObserverEntry],
      {} as ResizeObserver,
    );
    expect(ctrl.width).toBe(640);
    expect(widths).toEqual([368, 419.5, 420.25, 500, 510, 640]);

    // Reconnecting at a different host width seeds the new width immediately.
    ctrl.hostDisconnected();
    clientWidth = 360;
    ctrl.hostConnected();
    expect(ctrl.width).toBe(328);
    expect(widths).toEqual([368, 419.5, 420.25, 500, 510, 640, 328]);
    ctrl.hostDisconnected();
    expect(disconnects).toBe(3);
  });
});

describe("WidgetDataController", () => {
  it("subscribes via subscribeMessage, handles disconnect races, and deduplicates in-flight fallback", async () => {
    const host = new TestHost();
    const received: Array<Record<string, unknown>> = [];
    const pushHold: { cb: ((payload: unknown) => void) | null } = { cb: null };
    const unsub = vi.fn(() => {
      throw new Error("already closed");
    });

    let params: Record<string, unknown> = { language: "en" };
    const ctrl = new WidgetDataController<Record<string, unknown>>(host, {
      subscribeType: "meltem_ventilation/subscribe_house_overview",
      fallbackType: "meltem_ventilation/house_overview",
      getParams: () => params,
      getWatchKey: () => "",
      onData: (d) => received.push(d),
    });

    const hass = makeMockHass({
      connection: {
        subscribeMessage: vi.fn(async (cb) => {
          pushHold.cb = cb as (payload: unknown) => void;
          return unsub;
        }),
      },
      callWS: async () => ({ supply: 80 }),
    });

    ctrl.setHass(hass);
    await vi.waitFor(() => expect(ctrl.isSubscribed).toBe(true));
    expect(ctrl.sync(false)).toBe(false);

    pushHold.cb?.({ supply: 40 });
    pushHold.cb?.({ supply: 55 });
    expect(received).toEqual([{ supply: 40 }, { supply: 55 }]);

    await ctrl.refresh();
    expect(received[2]).toEqual({ supply: 80 });

    host.disconnect();
    expect(unsub).toHaveBeenCalledOnce();
    params = { language: "de" };
    expect(ctrl.sync(false)).toBe(false);
    host.connect();
    await vi.waitFor(() => expect(ctrl.isSubscribed).toBe(true));

    // Late-resolving subscribe after disconnect tears down stale subscription immediately.
    let resolveLate!: (fn: () => void) => void;
    const lateUnsub = vi.fn();
    const slowHass = makeMockHass({
      connection: {
        subscribeMessage: vi.fn(
          () =>
            new Promise<() => void>((resolve) => {
              resolveLate = resolve;
            }),
        ),
      },
    });
    params = { language: "en" };
    ctrl.setHass(slowHass);
    host.disconnect();
    resolveLate(lateUnsub);
    await Promise.resolve();
    await Promise.resolve();
    expect(lateUnsub).toHaveBeenCalledOnce();

    ctrl.setHass(null);
    expect(ctrl.isSubscribed).toBe(false);
    await ctrl.refresh();

    // Missing transport stays idle cleanly without throwing or arming cooldown.
    host.connect();
    params = { k: 4 };
    ctrl.setHass({} as HomeAssistant);
    await Promise.resolve();
    expect(ctrl.sync(false)).toBe(false);

    // Sync while fallback callWS is in-flight is deduplicated.
    let resolveInflight!: (v: unknown) => void;
    const inflightHass = makeMockHass({
      callWS: () =>
        new Promise((resolve) => {
          resolveInflight = resolve;
        }),
    });
    params = { k: 5 };
    ctrl.setHass(inflightHass);
    expect(ctrl.sync(false)).toBe(false);
    resolveInflight({ ok: true });
    await Promise.resolve();
  });

  it("handles fallback callWS, errors, cooldown bypass, watch refresh, and config reset", async () => {
    const host = new TestHost();
    let failNext = true;
    let lang = "en";
    const hassCallWS = mockCallWS(async () => {
      if (failNext) throw { message: "Gateway busy" };
      return {
        found: true,
        server_now_utc: "2026-12-22T20:00:00Z",
        supply: 35,
      };
    });
    const hass = makeMockHass({
      connection: {
        subscribeMessage: vi.fn(async () => {
          throw new Error("no sub");
        }),
      },
      callWS: hassCallWS,
    });

    let watch = "a";
    const onData = vi.fn();
    const ctrl = new WidgetDataController<{
      found: boolean;
      server_now_utc?: string;
      supply: number;
    }>(host, {
      subscribeType: "meltem_ventilation/subscribe_house_overview",
      fallbackType: "meltem_ventilation/house_overview",
      getParams: () => ({ language: lang }),
      getWatchKey: () => watch,
      retryCooldownMs: 5_000,
      onData,
    });

    // Sync without hass is a no-op; hass without transport skips loading spinner.
    expect(ctrl.sync(false)).toBe(false);
    ctrl.setHass({} as HomeAssistant);
    expect(ctrl.loading).toBe(false);

    ctrl.setHass(hass);
    // Repeated setHass while loading does not re-trigger initial load.
    ctrl.setHass(hass);
    await vi.waitFor(() => expect(ctrl.error).toBe("Gateway busy"));
    expect(ctrl.loading).toBe(false);
    expect(ctrl.retryAfterMs).toBeGreaterThan(0);

    // Same params during retry cooldown is ignored; param change bypasses cooldown.
    ctrl.setHass(hass);
    lang = "de";
    failNext = false;
    ctrl.setHass(hass);
    await vi.waitFor(() => expect(ctrl.data?.supply).toBe(35));
    expect(onData).toHaveBeenCalledOnce();
    expect(ctrl.error).toBeNull();
    expect(ctrl.isSubscribed).toBe(false);
    expect(ctrl.hass).toBe(hass);
    expect(typeof ctrl.serverNowMs()).toBe("number");
    expect(typeof ctrl.clockOffsetMs).toBe("number");

    // Successful refresh in fallback mode updates retry cooldown; unchanged watchKey is a no-op.
    await ctrl.refresh();
    const callsBeforeNoop = (hass.callWS as ReturnType<typeof vi.fn>).mock.calls.length;
    ctrl.setHass(hass);
    expect((hass.callWS as ReturnType<typeof vi.fn>).mock.calls.length).toBe(callsBeforeNoop);

    // Force-refresh in fallback mode with unchanged params runs refresh immediately.
    ctrl.sync(true);
    await Promise.resolve();

    // Fallback refresh error handling
    failNext = true;
    await ctrl.refresh();
    expect(ctrl.error).toBe("Gateway busy");

    // Watch change triggers fallback refresh.
    failNext = false;
    const callsBeforeWatch = (hass.callWS as ReturnType<typeof vi.fn>).mock.calls.length;
    watch = "b";
    ctrl.setHass(hass);
    expect((hass.callWS as ReturnType<typeof vi.fn>).mock.calls.length).toBe(callsBeforeWatch + 1);

    // Re-sync on config change and disconnect/reconnect lifecycle.
    ctrl.resetForConfig(false, true);
    host.disconnect();
    host.connect();

    // Live subscribed hass ignores watch-key fallback polling and surfaces manual refresh errors.
    const liveHass = makeMockHass({
      connection: {
        subscribeMessage: vi.fn(async (cb) => {
          (cb as (p: unknown) => void)({ found: true, server_now_utc: "bad-date", supply: 42 });
          (cb as (p: unknown) => void)({ found: true, supply: 44 });
          return () => {};
        }),
      },
      callWS: async () => {
        throw new Error("live refresh fail");
      },
    });
    ctrl.setHass(liveHass);
    await vi.waitFor(() => expect(ctrl.isSubscribed).toBe(true));
    ctrl.setHass(liveHass);
    expect(liveHass.callWS).not.toHaveBeenCalled();
    await ctrl.refresh();
    expect(ctrl.error).toBe("live refresh fail");

    // Fallback without onData exercises default watch-key path.
    const simpleHost = new TestHost();
    const simpleCtrl = new WidgetDataController<string>(simpleHost, {
      subscribeType: "meltem_ventilation/subscribe_house_overview",
      fallbackType: "meltem_ventilation/house_overview",
      getParams: () => ({}),
      getWatchKey: () => watch,
    });
    const simpleHass = makeMockHass({ callWS: async () => "ok" });
    simpleCtrl.setHass(simpleHass);
    await vi.waitFor(() => expect(simpleCtrl.data).toBe("ok"));
    simpleCtrl.setHass(simpleHass);
    expect(simpleCtrl.clockOffsetMs).toBe(0);

    ctrl.resetForConfig(true, false, { resync: false });
    expect(ctrl.data).toBeNull();
    ctrl.invalidateWatchKey();
    ctrl.retry();
    ctrl.setHass(null);
    expect(ctrl.hass).toBeNull();
  });

  it("attaches a single ready listener, reports subscribe errors without callWS, and re-syncs on ready", async () => {
    const host = new TestHost();
    const listeners = new Map<string, Set<() => void>>();
    let attempts = 0;
    const hass: HomeAssistant = {
      connection: {
        subscribeMessage: vi.fn(async (cb) => {
          attempts += 1;
          if (attempts === 1) {
            throw new Error("socket closed");
          }
          (cb as (p: unknown) => void)({ ok: true });
          return async () => {
            throw new Error("unsub on closed socket");
          };
        }),
        addEventListener(event: string, listener: () => void) {
          const set = listeners.get(event) ?? new Set();
          set.add(listener);
          listeners.set(event, set);
        },
        removeEventListener(event: string, listener: () => void) {
          listeners.get(event)?.delete(listener);
        },
      },
      callWS: undefined as unknown as HomeAssistant["callWS"],
    };

    const ctrl = new WidgetDataController<{ ok: boolean }>(host, {
      subscribeType: "meltem_ventilation/subscribe_room_overview",
      fallbackType: "meltem_ventilation/room_overview",
      getParams: () => ({ unit: "slave_2" }),
      getWatchKey: () => "",
    });
    ctrl.setHass(hass);
    await vi.waitFor(() => expect(ctrl.error).toBe("socket closed"));
    expect(ctrl.loading).toBe(false);
    // Single merged controller attaches exactly one "ready" listener per connection.
    expect(listeners.get("ready")?.size).toBe(1);

    // Connection "ready" event clears retry cooldown and immediately re-subscribes.
    for (const fn of listeners.get("ready") ?? []) fn();
    await vi.waitFor(() => expect(ctrl.data).toEqual({ ok: true }));
    expect(ctrl.isSubscribed).toBe(true);
    expect(attempts).toBe(2);

    // Disconnect swallows rejected unsub promises cleanly and removes the ready listener.
    host.disconnect();
    expect(listeners.get("ready")?.size ?? 0).toBe(0);

    // IntervalController rejects non-positive durations cleanly.
    const interval = new IntervalController(host);
    interval.ensure(() => {}, 0);
    expect(interval.running).toBe(false);
    interval.ensure(() => {}, Number.NaN);
    expect(interval.running).toBe(false);
  });

  it("avoids JSON.stringify churn on unchanged primitive params, triggers single update per push, and localizes fallback errors", async () => {
    const host = new TestHost();
    const pushHold: { cb: ((payload: unknown) => void) | null } = { cb: null };
    const hass = makeMockHass({
      language: undefined,
      locale: { language: "de-DE" },
      connection: {
        subscribeMessage: vi.fn(async (cb) => {
          pushHold.cb = cb as (payload: unknown) => void;
          return () => {};
        }),
      },
      callWS: async () => ({ ok: true }),
    });

    let params: Record<string, unknown> = { unit: "slave_2", language: "de" };
    const ctrl = new WidgetDataController<{ ok: boolean }>(host, {
      subscribeType: "meltem_ventilation/subscribe_room_overview",
      fallbackType: "meltem_ventilation/room_overview",
      getParams: () => ({ ...params }),
      getWatchKey: () => "",
    });

    ctrl.setHass(hass);
    await vi.waitFor(() => expect(ctrl.isSubscribed).toBe(true));

    // Incoming WS push should call requestUpdate() exactly once (no double update).
    const beforePush = host.updates;
    pushHold.cb?.({ ok: true });
    expect(host.updates - beforePush).toBe(1);

    // Repeated HA state ticks with identical primitive params must not allocate via JSON.stringify.
    const stringifySpy = vi.spyOn(JSON, "stringify");
    ctrl.setHass(hass);
    ctrl.setHass(hass);
    ctrl.setHass(hass);
    expect(stringifySpy).not.toHaveBeenCalled();

    // Equal nested object param compares structurally via JSON.stringify fallback.
    params = { unit: "slave_2", extra: { nested: 1 } };
    ctrl.setHass(hass);
    params = { unit: "slave_2", extra: { nested: 1 } };
    ctrl.setHass(hass);
    expect(stringifySpy).toHaveBeenCalled();
    params = { unit: "slave_2" };
    ctrl.setHass(hass);
    params = { other: "slave_2" };
    ctrl.setHass(hass);
    stringifySpy.mockRestore();

    // Localized German fallback error when error payload is empty.
    const errHost = new TestHost();
    const errHass = makeMockHass({
      language: undefined,
      locale: { language: "de" },
      callWS: async () => {
        throw null;
      },
    });
    const errCtrl = new WidgetDataController<{ ok: boolean }>(errHost, {
      subscribeType: "meltem_ventilation/subscribe_room_overview",
      fallbackType: "meltem_ventilation/room_overview",
      getParams: () => ({ unit: "slave_2" }),
      getWatchKey: () => "",
    });
    errCtrl.setHass(errHass);
    await vi.waitFor(() => expect(errCtrl.error).toBe("Unbekannter Fehler"));
    // Cooldown path with identical primitive params avoids JSON.stringify too.
    const cooldownSpy = vi.spyOn(JSON, "stringify");
    errCtrl.setHass(errHass);
    expect(cooldownSpy).not.toHaveBeenCalled();
  });

  it("skips ready listener while detached, avoids loading-tick update churn, and keeps listener across param resyncs", async () => {
    const addSpy = vi.fn();
    const removeSpy = vi.fn();
    let resolveSub!: (fn: () => void) => void;
    const subscribeSpy = vi.fn(
      () =>
        new Promise<() => void>((resolve) => {
          resolveSub = resolve;
        }),
    );
    const hass: HomeAssistant = {
      connection: {
        subscribeMessage: subscribeSpy,
        addEventListener: addSpy,
        removeEventListener: removeSpy,
      },
      callWS: mockCallWS(async () => ({ ok: true })),
    };

    // 1. Detached Element host must not attach a "ready" listener on setHass().
    const detachedEl = document.createElement("div") as unknown as HTMLElement &
      ReactiveControllerHost;
    const controllers: ReactiveController[] = [];
    let elUpdates = 0;
    detachedEl.addController = (c) => controllers.push(c);
    detachedEl.removeController = () => {};
    detachedEl.requestUpdate = () => {
      elUpdates += 1;
    };
    Object.defineProperty(detachedEl, "updateComplete", { value: Promise.resolve(true) });

    let unit = "slave_2";
    const ctrl = new WidgetDataController<{ ok: boolean }>(detachedEl, {
      subscribeType: "meltem_ventilation/subscribe_room_overview",
      fallbackType: "meltem_ventilation/room_overview",
      getParams: () => ({ unit }),
      getWatchKey: () => "",
    });
    ctrl.setHass(hass);
    expect(addSpy).not.toHaveBeenCalled();
    expect(subscribeSpy).not.toHaveBeenCalled();

    // Connecting attaches the ready listener once and starts loading once.
    ctrl.hostConnected();
    expect(addSpy).toHaveBeenCalledTimes(1);
    expect(removeSpy).not.toHaveBeenCalled();
    expect(ctrl.loading).toBe(true);
    const updatesAfterStart = elUpdates;

    // 2. Repeated HA state ticks during initial load must not trigger extra requestUpdate() calls.
    ctrl.setHass(hass);
    ctrl.setHass(hass);
    expect(elUpdates).toBe(updatesAfterStart);
    expect(addSpy).toHaveBeenCalledTimes(1);
    expect(removeSpy).not.toHaveBeenCalled();

    const firstUnsub = vi.fn();
    resolveSub(firstUnsub);
    await vi.waitFor(() => expect(ctrl.isSubscribed).toBe(true));

    // 3. Re-subscribing on the same connection (param change) must not detach/re-attach "ready".
    unit = "slave_3";
    ctrl.setHass(hass);
    expect(firstUnsub).toHaveBeenCalledOnce();
    expect(addSpy).toHaveBeenCalledTimes(1);
    expect(removeSpy).not.toHaveBeenCalled();

    ctrl.hostDisconnected();
    expect(removeSpy).toHaveBeenCalledTimes(1);
  });

  it("does not enter fallback cooldown on a transport-less stub hass and clears loading if transport disappears", async () => {
    const host = new TestHost();
    const ctrl = new WidgetDataController<{ supply: number }>(host, {
      subscribeType: "meltem_ventilation/subscribe_room_overview",
      fallbackType: "meltem_ventilation/room_overview",
      getParams: () => ({ unit: "slave_2" }),
      getWatchKey: () => "",
    });

    // Stub hass without subscribeMessage or callWS stays idle with zero cooldown.
    ctrl.setHass({} as HomeAssistant);
    expect(ctrl.loading).toBe(false);
    expect(ctrl.retryAfterMs).toBe(0);
    expect(ctrl.sync(false)).toBe(false);

    // Subsequent callWS-only hass with connection=null and unchanged params fetches immediately.
    const callWS = mockCallWS(async () => ({ supply: 42 }));
    ctrl.setHass({
      connection: null,
      callWS,
    });
    await vi.waitFor(() => expect(ctrl.data).toEqual({ supply: 42 }));
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(ctrl.loading).toBe(false);

    // Losing transport mid-load clears loading so the card is not stuck in a skeleton.
    const loadHost = new TestHost();
    const loadCtrl = new WidgetDataController<{ supply: number }>(loadHost, {
      subscribeType: "meltem_ventilation/subscribe_room_overview",
      fallbackType: "meltem_ventilation/room_overview",
      getParams: () => ({ unit: "slave_2" }),
      getWatchKey: () => "",
    });
    let resolveSlow!: (val: { supply: number }) => void;
    loadCtrl.setHass(
      makeMockHass({
        callWS: () =>
          new Promise<{ supply: number }>((resolve) => {
            resolveSlow = resolve;
          }),
      }),
    );
    expect(loadCtrl.loading).toBe(true);
    loadCtrl.setHass({} as HomeAssistant);
    expect(loadCtrl.loading).toBe(false);
    expect(loadCtrl.retryAfterMs).toBe(0);
    resolveSlow({ supply: 99 });
    await Promise.resolve();
    expect(loadCtrl.data).toBeNull();
  });

  it("does not trap loading state when sync() runs during fallback cooldown without data", async () => {
    const host = new TestHost();
    let fail = true;
    const callWS = mockCallWS(async () => {
      if (fail) throw new Error("Gateway busy");
      return { ok: true };
    });
    const hass = makeMockHass({ callWS });

    const ctrl = new WidgetDataController<{ ok: boolean }>(host, {
      subscribeType: "meltem_ventilation/subscribe_house_overview",
      fallbackType: "meltem_ventilation/house_overview",
      getParams: () => ({ language: "en" }),
      getWatchKey: () => "",
      retryCooldownMs: 30_000,
    });

    ctrl.setHass(hass);
    await vi.waitFor(() => expect(ctrl.error).toBe("Gateway busy"));
    expect(ctrl.loading).toBe(false);
    expect(ctrl.retryAfterMs).toBeGreaterThan(Date.now());

    // sync(false) during active fallback cooldown must leave loading=false.
    const updatesBefore = host.updates;
    expect(ctrl.sync(false)).toBe(false);
    expect(ctrl.loading).toBe(false);
    expect(host.updates).toBe(updatesBefore);
    expect(callWS).toHaveBeenCalledTimes(1);

    // sync(true) with callWS refreshes and clears loading once complete.
    fail = false;
    expect(ctrl.sync(true)).toBe(false);
    expect(ctrl.loading).toBe(true);
    await vi.waitFor(() => expect(ctrl.data).toEqual({ ok: true }));
    expect(ctrl.loading).toBe(false);

    // Subscribe-only hass in error cooldown must not set loading on sync(false) or sync(true).
    const subOnlyHost = new TestHost();
    const subOnlyCtrl = new WidgetDataController<{ ok: boolean }>(subOnlyHost, {
      subscribeType: "meltem_ventilation/subscribe_house_overview",
      fallbackType: "meltem_ventilation/house_overview",
      getParams: () => ({ language: "en" }),
      getWatchKey: () => "",
      retryCooldownMs: 30_000,
    });
    subOnlyCtrl.setHass({
      connection: {
        subscribeMessage: vi.fn(async () => {
          throw new Error("socket closed");
        }),
      },
      callWS: undefined as unknown as HomeAssistant["callWS"],
    });
    await vi.waitFor(() => expect(subOnlyCtrl.error).toBe("socket closed"));
    expect(subOnlyCtrl.sync(false)).toBe(false);
    expect(subOnlyCtrl.loading).toBe(false);
    expect(subOnlyCtrl.sync(true)).toBe(false);
    expect(subOnlyCtrl.loading).toBe(false);
  });

  it("tears down active subscriptions and resets loading on target change without resync or hass", async () => {
    const host = new TestHost();
    const pushHold: { cb: ((payload: unknown) => void) | null } = { cb: null };
    const unsub = vi.fn();
    let unit = "slave_2";

    const ctrl = new WidgetDataController<{ unit: string; server_now_utc?: string }>(host, {
      subscribeType: "meltem_ventilation/subscribe_room_overview",
      fallbackType: "meltem_ventilation/room_overview",
      getParams: () => ({ unit }),
      getWatchKey: () => "",
    });

    const hass = makeMockHass({
      connection: {
        subscribeMessage: vi.fn(async (cb) => {
          pushHold.cb = cb as (payload: unknown) => void;
          return unsub;
        }),
      },
    });

    ctrl.setHass(hass);
    await vi.waitFor(() => expect(ctrl.isSubscribed).toBe(true));
    pushHold.cb?.({ unit: "slave_2", server_now_utc: "2026-12-22T20:00:00Z" });
    expect(ctrl.data?.unit).toBe("slave_2");

    // Target change with resync=false must unsubscribe and block late pushes from the old unit.
    unit = "slave_3";
    ctrl.resetForConfig(true, false, { resync: false });
    expect(unsub).toHaveBeenCalledOnce();
    expect(ctrl.data).toBeNull();
    expect(ctrl.loading).toBe(false);
    expect(ctrl.isSubscribed).toBe(false);
    expect(ctrl.clockOffsetMs).toBe(0);

    pushHold.cb?.({ unit: "slave_2" });
    expect(ctrl.data).toBeNull();

    // Target change while an initial subscribe is still pending clears loading and drops late ack.
    let resolvePending!: (fn: () => void) => void;
    const pendingUnsub = vi.fn();
    const pendingHass = makeMockHass({
      connection: {
        subscribeMessage: vi.fn(
          () =>
            new Promise<() => void>((resolve) => {
              resolvePending = resolve;
            }),
        ),
      },
    });
    ctrl.setHass(pendingHass);
    expect(ctrl.loading).toBe(true);
    unit = "slave_4";
    ctrl.resetForConfig(true, false, { resync: false });
    expect(ctrl.loading).toBe(false);
    resolvePending(pendingUnsub);
    await Promise.resolve();
    await Promise.resolve();
    expect(pendingUnsub).toHaveBeenCalledOnce();

    // Target change with hass=null resets state cleanly.
    ctrl.setHass(null);
    ctrl.resetForConfig(true);
    expect(ctrl.data).toBeNull();
    expect(ctrl.loading).toBe(false);
    expect(ctrl.clockOffsetMs).toBe(0);
  });

  it("promotes isSubscribed before onData when initial push arrives before subscribeMessage resolves", async () => {
    const observed: Array<{ subscribed: boolean; loading: boolean; retryAfter: number }> = [];
    const renderStates: boolean[] = [];
    const host = new TestHost();
    let resolveSub!: (fn: () => void) => void;
    const unsub = vi.fn();

    const ctrl = new WidgetDataController<{ supply: number }>(host, {
      subscribeType: "meltem_ventilation/subscribe_room_overview",
      fallbackType: "meltem_ventilation/room_overview",
      getParams: () => ({ unit: "slave_2" }),
      getWatchKey: () => "",
      onData: () => {
        observed.push({
          subscribed: ctrl.isSubscribed,
          loading: ctrl.loading,
          retryAfter: ctrl.retryAfterMs,
        });
      },
    });
    const origRequestUpdate = host.requestUpdate.bind(host);
    host.requestUpdate = () => {
      if (ctrl.data !== null) {
        renderStates.push(ctrl.isSubscribed);
      }
      origRequestUpdate();
    };

    const hass = makeMockHass({
      connection: {
        subscribeMessage: vi.fn((cb) => {
          (cb as (payload: unknown) => void)({ supply: 55 });
          return new Promise<() => void>((resolve) => {
            resolveSub = resolve;
          });
        }),
      },
    });

    ctrl.setHass(hass);
    expect(ctrl.data).toEqual({ supply: 55 });
    expect(ctrl.isSubscribed).toBe(true);
    expect(observed).toEqual([{ subscribed: true, loading: false, retryAfter: 0 }]);
    expect(renderStates).toEqual([true]);

    resolveSub(unsub);
    await Promise.resolve();
    await Promise.resolve();
    host.disconnect();
    expect(unsub).toHaveBeenCalledOnce();
  });

  it("prevents overlapping callWS while subscribing and discards stale refresh results or errors after newer pushes", async () => {
    const host = new TestHost();
    let watch = "v1";
    let lang = "en";
    const pushHold: { cb: ((payload: unknown) => void) | null } = { cb: null };
    let rejectSub!: (err: unknown) => void;
    let subAttempt = 0;

    const callResolvers: Array<{
      resolve: (v: { supply: number }) => void;
      reject: (e: unknown) => void;
    }> = [];
    const callWS = mockCallWS(
      () =>
        new Promise<{ supply: number }>((resolve, reject) => {
          callResolvers.push({ resolve, reject });
        }),
    );
    const subscribeMessage = vi.fn((cb) => {
      const push = cb as (payload: unknown) => void;
      subAttempt += 1;
      pushHold.cb = push;
      if (subAttempt === 1) {
        push({ supply: 40 });
        return Promise.resolve(() => {});
      }
      return new Promise<() => void>((_resolve, reject) => {
        rejectSub = reject;
      });
    });
    const hass = makeMockHass({
      connection: { subscribeMessage },
      callWS,
    });

    const ctrl = new WidgetDataController<{ supply: number }>(host, {
      subscribeType: "meltem_ventilation/subscribe_room_overview",
      fallbackType: "meltem_ventilation/room_overview",
      getParams: () => ({ language: lang }),
      getWatchKey: () => watch,
    });

    ctrl.setHass(hass);
    await vi.waitFor(() => expect(ctrl.isSubscribed).toBe(true));
    expect(ctrl.data).toEqual({ supply: 40 });

    // 1. Stale refresh resolution after a newer push must not overwrite push data.
    const r1 = ctrl.refresh();
    expect(callWS).toHaveBeenCalledTimes(1);
    pushHold.cb?.({ supply: 70 });
    callResolvers[0].resolve({ supply: 10 });
    await r1;
    expect(ctrl.data).toEqual({ supply: 70 });
    expect(ctrl.error).toBeNull();

    // 2. Stale refresh rejection after a newer push must not overwrite push data with an error.
    const r2 = ctrl.refresh();
    expect(callWS).toHaveBeenCalledTimes(2);
    pushHold.cb?.({ supply: 85 });
    callResolvers[1].reject(new Error("stale timeout"));
    await r2;
    expect(ctrl.data).toEqual({ supply: 85 });
    expect(ctrl.error).toBeNull();

    // 3. Watch-key tick while re-subscribing with existing data must not launch overlapping callWS.
    lang = "de";
    ctrl.setHass(hass);
    expect(subscribeMessage).toHaveBeenCalledTimes(2);
    expect(ctrl.loading).toBe(false);
    watch = "v2";
    ctrl.setHass(hass);
    expect(callWS).toHaveBeenCalledTimes(2);

    // 4. Manual refresh already in-flight when subscribeMessage rejects is reused without duplicate callWS.
    const manualDuringSub = ctrl.refresh();
    expect(callWS).toHaveBeenCalledTimes(3);
    rejectSub(new Error("sub unavailable"));
    await Promise.resolve();
    await Promise.resolve();
    expect(callWS).toHaveBeenCalledTimes(3);
    callResolvers[2].resolve({ supply: 90 });
    await manualDuringSub;
    expect(ctrl.data).toEqual({ supply: 90 });
    expect(ctrl.isSubscribed).toBe(false);
  });

  it("coalesces concurrent refresh() calls and handles disconnect and transport-loss mid-refresh", async () => {
    const host = new TestHost();
    const pending: Array<{
      resolve: (v: { supply: number }) => void;
      reject: (e: unknown) => void;
    }> = [];
    const callWS = mockCallWS(
      () =>
        new Promise<{ supply: number }>((resolve, reject) => {
          pending.push({ resolve, reject });
        }),
    );
    const hass = makeMockHass({ callWS });

    const ctrl = new WidgetDataController<{ supply: number }>(host, {
      subscribeType: "meltem_ventilation/subscribe_room_overview",
      fallbackType: "meltem_ventilation/room_overview",
      getParams: () => ({ unit: "slave_2" }),
      getWatchKey: () => "",
    });

    ctrl.setHass(hass);
    expect(callWS).toHaveBeenCalledTimes(1);
    pending[0].resolve({ supply: 20 });
    await vi.waitFor(() => expect(ctrl.data).toEqual({ supply: 20 }));

    // 1. Three concurrent refreshes coalesce into 1 in-flight + 1 trailing call; transient #1 error is suppressed.
    const p1 = ctrl.refresh();
    const p2 = ctrl.refresh();
    const p3 = ctrl.refresh();
    expect(p2).toBe(p1);
    expect(p3).toBe(p1);
    expect(callWS).toHaveBeenCalledTimes(2);

    pending[1].reject(new Error("transient blip"));
    await vi.waitFor(() => expect(callWS).toHaveBeenCalledTimes(3));
    expect(ctrl.error).toBeNull();

    pending[2].resolve({ supply: 60 });
    await Promise.all([p1, p2, p3]);
    expect(ctrl.data).toEqual({ supply: 60 });
    expect(ctrl.error).toBeNull();

    // 2. Refresh while disconnected is a no-op and makes no WS request.
    host.disconnect();
    await ctrl.refresh();
    expect(callWS).toHaveBeenCalledTimes(3);

    // 3. Disconnect mid-refresh with a queued follow-up discards result and skips trailing request.
    host.connect();
    await vi.waitFor(() => expect(callWS).toHaveBeenCalledTimes(4));
    pending[3].resolve({ supply: 65 });
    await vi.waitFor(() => expect(ctrl.data).toEqual({ supply: 65 }));

    const pDisconnect = ctrl.refresh();
    void ctrl.refresh();
    expect(callWS).toHaveBeenCalledTimes(5);
    host.disconnect();
    pending[4].resolve({ supply: 999 });
    await pDisconnect;
    expect(callWS).toHaveBeenCalledTimes(5);
    expect(ctrl.data).toEqual({ supply: 65 });

    // 4. Losing callWS on the same connection while a trailing refresh is queued surfaces error and exits cleanly.
    const sharedConn = {
      subscribeMessage: vi.fn(async () => () => {}),
    };
    const subPending: Array<{
      resolve: (v: { supply: number }) => void;
      reject: (e: unknown) => void;
    }> = [];
    const connCallWS = mockCallWS(
      () =>
        new Promise<{ supply: number }>((resolve, reject) => {
          subPending.push({ resolve, reject });
        }),
    );
    host.connect();
    ctrl.setHass(makeMockHass({ connection: sharedConn, callWS: connCallWS }));
    await vi.waitFor(() => expect(ctrl.isSubscribed).toBe(true));

    const pLoss = ctrl.refresh();
    void ctrl.refresh();
    expect(connCallWS).toHaveBeenCalledTimes(1);
    // Same connection without callWS keeps subscription active without tearing down.
    ctrl.setHass({
      connection: sharedConn,
      callWS: undefined as unknown as HomeAssistant["callWS"],
    });
    subPending[0].reject(new Error("refresh failed before drop"));
    await pLoss;
    expect(connCallWS).toHaveBeenCalledTimes(1);
    expect(ctrl.error).toBe("refresh failed before drop");
  });

  it("cleans up ready listeners across HassConnection swaps and handles all ready-event states", async () => {
    const host = new TestHost();
    const makeConn = () => {
      const listeners = new Map<string, Set<() => void>>();
      const retained: Array<() => void> = [];
      let shouldFailSub = false;
      const unsub = vi.fn();
      const subscribeMessage = vi.fn(async (cb) => {
        if (shouldFailSub) throw new Error("sub down");
        (cb as (payload: unknown) => void)({ supply: 50 });
        return unsub;
      });
      const addEventListener = vi.fn((event: string, listener: () => void) => {
        const set = listeners.get(event) ?? new Set();
        set.add(listener);
        listeners.set(event, set);
        retained.push(listener);
      });
      const removeEventListener = vi.fn((event: string, listener: () => void) => {
        listeners.get(event)?.delete(listener);
      });
      const conn: HassConnection = {
        subscribeMessage,
        addEventListener,
        removeEventListener,
      };
      return {
        conn,
        listeners,
        retained,
        unsub,
        subscribeMessage,
        addEventListener,
        removeEventListener,
        setFailSub(v: boolean) {
          shouldFailSub = v;
        },
        emitReady() {
          for (const fn of listeners.get("ready") ?? []) fn();
        },
      };
    };

    const a = makeConn();
    const b = makeConn();
    let failRefresh = true;
    const callWS = mockCallWS(async () => {
      if (failRefresh) throw new Error("manual refresh failed");
      return { supply: 77 };
    });

    const ctrl = new WidgetDataController<{ supply: number }>(host, {
      subscribeType: "meltem_ventilation/subscribe_room_overview",
      fallbackType: "meltem_ventilation/room_overview",
      getParams: () => ({ unit: "slave_2" }),
      getWatchKey: () => "",
    });

    // 1. Swapping HassConnection removes old ready listener and ignores any stale callback from old conn.
    ctrl.setHass(makeMockHass({ connection: a.conn, callWS }));
    await vi.waitFor(() => expect(ctrl.isSubscribed).toBe(true));
    expect(a.listeners.get("ready")?.size).toBe(1);

    ctrl.setHass(makeMockHass({ connection: b.conn, callWS }));
    await vi.waitFor(() => expect(b.subscribeMessage).toHaveBeenCalledTimes(1));
    expect(a.unsub).toHaveBeenCalledOnce();
    expect(a.listeners.get("ready")?.size ?? 0).toBe(0);
    expect(b.listeners.get("ready")?.size).toBe(1);

    // Simulate a stray ready dispatch from connA (e.g., queued callback or missing removeEventListener).
    const bSubCallsBefore = b.subscribeMessage.mock.calls.length;
    for (const staleListener of a.retained) staleListener();
    expect(b.subscribeMessage).toHaveBeenCalledTimes(bSubCallsBefore);

    // 2. Ready event while healthy subscribed is a no-op.
    b.emitReady();
    expect(b.subscribeMessage).toHaveBeenCalledTimes(bSubCallsBefore);
    expect(callWS).not.toHaveBeenCalled();

    // 3. Ready event while subscribed with a prior manual refresh error triggers refresh to clear the error.
    await ctrl.refresh();
    expect(ctrl.error).toBe("manual refresh failed");
    failRefresh = false;
    b.emitReady();
    await vi.waitFor(() => expect(ctrl.error).toBeNull());
    expect(ctrl.data).toEqual({ supply: 77 });
    expect(b.subscribeMessage).toHaveBeenCalledTimes(bSubCallsBefore);

    // 4. Ready event while idle on a transport-less connection subscribes once subscribeMessage appears.
    const idleConn = makeConn();
    const realSub = idleConn.conn.subscribeMessage;
    idleConn.conn.subscribeMessage = undefined;
    ctrl.setHass({
      connection: idleConn.conn,
      callWS: undefined as unknown as HomeAssistant["callWS"],
    });
    expect(idleConn.listeners.get("ready")?.size).toBe(1);
    idleConn.conn.subscribeMessage = realSub;
    idleConn.emitReady();
    await vi.waitFor(() => expect(ctrl.isSubscribed).toBe(true));

    // 5. Ready event during fallback with a hung callWS tears down fallback and upgrades to subscribeMessage.
    const c = makeConn();
    c.setFailSub(true);
    let resolveHung!: (v: { supply: number }) => void;
    const hungCallWS = mockCallWS(
      () =>
        new Promise<{ supply: number }>((resolve) => {
          resolveHung = resolve;
        }),
    );
    ctrl.setHass(makeMockHass({ connection: c.conn, callWS: hungCallWS }));
    await vi.waitFor(() => expect(hungCallWS).toHaveBeenCalledTimes(1));
    c.setFailSub(false);
    c.emitReady();
    await vi.waitFor(() => expect(ctrl.isSubscribed).toBe(true));
    expect(c.addEventListener).toHaveBeenCalledTimes(1);
    expect(c.removeEventListener).not.toHaveBeenCalled();
    resolveHung({ supply: 1 });
    await Promise.resolve();
    expect(ctrl.data).toEqual({ supply: 50 });

    // 6. Ready event while subscribing is ignored without interrupting the pending subscribe.
    let resolvePendingSub!: (fn: () => void) => void;
    const subListeners = new Set<() => void>();
    const pendingConn = {
      subscribeMessage: vi.fn(
        () =>
          new Promise<() => void>((resolve) => {
            resolvePendingSub = resolve;
          }),
      ),
      addEventListener: vi.fn((_e: string, fn: () => void) => subListeners.add(fn)),
      removeEventListener: vi.fn((_e: string, fn: () => void) => subListeners.delete(fn)),
    };
    ctrl.setHass(makeMockHass({ connection: pendingConn }));
    expect(pendingConn.subscribeMessage).toHaveBeenCalledTimes(1);
    for (const fn of subListeners) fn();
    expect(pendingConn.subscribeMessage).toHaveBeenCalledTimes(1);
    resolvePendingSub(() => {});
    await vi.waitFor(() => expect(ctrl.isSubscribed).toBe(true));

    // 7. Detached callWS-only host (no connection) connects cleanly on hostConnected().
    const detachedHost = new TestHost() as TestHost & { isConnected: boolean };
    detachedHost.isConnected = false;
    const wsOnly = mockCallWS(async () => ({ supply: 33 }));
    const wsCtrl = new WidgetDataController<{ supply: number }>(detachedHost, {
      subscribeType: "meltem_ventilation/subscribe_room_overview",
      fallbackType: "meltem_ventilation/room_overview",
      getParams: () => ({ unit: "slave_2" }),
      getWatchKey: () => "",
    });
    wsCtrl.setHass({ callWS: wsOnly });
    expect(wsOnly).not.toHaveBeenCalled();
    detachedHost.isConnected = true;
    detachedHost.connect();
    await vi.waitFor(() => expect(wsCtrl.data).toEqual({ supply: 33 }));
  });

  it("handles retry() races, cooldown edge cases, params edge cases, and re-entrant onData", async () => {
    // 1. retryCooldownMs: 0 sets retryAfterMs to 0; invalid values fall back to default 30s.
    const zeroHost = new TestHost();
    let failCount = 1;
    const zeroCallWS = mockCallWS(async () => {
      if (failCount > 0) {
        failCount -= 1;
        throw new Error("boom");
      }
      return { ok: true };
    });
    const zeroCtrl = new WidgetDataController<{ ok: boolean }>(zeroHost, {
      subscribeType: "meltem_ventilation/subscribe_house_overview",
      fallbackType: "meltem_ventilation/house_overview",
      getParams: () => ({}),
      getWatchKey: () => "",
      retryCooldownMs: 0,
    });
    const zeroHass = makeMockHass({ callWS: zeroCallWS });
    zeroCtrl.setHass(zeroHass);
    await vi.waitFor(() => expect(zeroCtrl.error).toBe("boom"));
    expect(zeroCtrl.retryAfterMs).toBe(0);
    // With zero cooldown, next setHass retries immediately.
    zeroCtrl.setHass(zeroHass);
    await vi.waitFor(() => expect(zeroCtrl.data).toEqual({ ok: true }));

    // Negative / NaN cooldown falls back to default 30_000 ms, and expired cooldown re-runs _start().
    vi.useFakeTimers();
    try {
      const badCooldownHost = new TestHost();
      const badCallWS = mockCallWS(async () => {
        throw new Error("still down");
      });
      const badCtrl = new WidgetDataController<{ ok: boolean }>(badCooldownHost, {
        subscribeType: "meltem_ventilation/subscribe_house_overview",
        fallbackType: "meltem_ventilation/house_overview",
        getParams: () => ({}),
        getWatchKey: () => "",
        retryCooldownMs: -100,
      });
      const badHass = makeMockHass({ callWS: badCallWS });
      badCtrl.setHass(badHass);
      await vi.waitFor(() => expect(badCtrl.error).toBe("still down"));
      expect(badCtrl.retryAfterMs).toBeGreaterThanOrEqual(Date.now() + 29_000);

      // Advance past cooldown -> next setHass triggers a fresh fallback fetch.
      vi.advanceTimersByTime(31_000);
      badCtrl.setHass(badHass);
      expect(badCallWS).toHaveBeenCalledTimes(2);
      await vi.waitFor(() => expect(badCtrl.loading).toBe(false));
    } finally {
      vi.useRealTimers();
    }

    // 2. Subscribe-only hass rejecting with null clears loading and surfaces fallback error label.
    const nullErrHost = new TestHost();
    const nullErrCtrl = new WidgetDataController<{ ok: boolean }>(nullErrHost, {
      subscribeType: "meltem_ventilation/subscribe_house_overview",
      fallbackType: "meltem_ventilation/house_overview",
      getParams: () => ({}),
      getWatchKey: () => "",
    });
    nullErrCtrl.setHass({
      connection: {
        subscribeMessage: vi.fn(async () => {
          throw null;
        }),
      },
      callWS: undefined as unknown as HomeAssistant["callWS"],
    });
    await vi.waitFor(() => expect(nullErrCtrl.error).toBe("Unknown error"));
    expect(nullErrCtrl.loading).toBe(false);

    // 3. retry() while disconnected clears error without fetching or requesting updates;
    //    retry() mid-flight cancels old subscribe and keeps ready listener without churn.
    const retryHost = new TestHost();
    const addSpy = vi.fn();
    const removeSpy = vi.fn();
    const subResolvers: Array<(unsub: () => void) => void> = [];
    const subSpy = vi.fn(
      () =>
        new Promise<() => void>((resolve) => {
          subResolvers.push(resolve);
        }),
    );
    const getParamsSpy = vi.fn(() => ({ unit: "slave_2" }));
    const retryCtrl = new WidgetDataController<{ ok: boolean }>(retryHost, {
      subscribeType: "meltem_ventilation/subscribe_room_overview",
      fallbackType: "meltem_ventilation/room_overview",
      getParams: getParamsSpy,
      getWatchKey: () => "",
    });
    const retryHass = makeMockHass({
      connection: {
        subscribeMessage: subSpy,
        addEventListener: addSpy,
        removeEventListener: removeSpy,
      },
    });
    retryCtrl.setHass(retryHass);
    expect(subSpy).toHaveBeenCalledTimes(1);
    expect(addSpy).toHaveBeenCalledTimes(1);

    // Mid-flight retry keeps the ready listener and tears down stale late unsub.
    retryCtrl.retry();
    expect(subSpy).toHaveBeenCalledTimes(2);
    expect(addSpy).toHaveBeenCalledTimes(1);
    expect(removeSpy).not.toHaveBeenCalled();
    const staleUnsub = vi.fn();
    subResolvers[0](staleUnsub);
    await Promise.resolve();
    await Promise.resolve();
    expect(staleUnsub).toHaveBeenCalledOnce();

    // Disconnected retry skips getParams, WS calls, and requestUpdate.
    retryHost.disconnect();
    const updatesWhileDisconnected = retryHost.updates;
    const paramsCallsBefore = getParamsSpy.mock.calls.length;
    retryCtrl.retry();
    expect(getParamsSpy).toHaveBeenCalledTimes(paramsCallsBefore);
    expect(subSpy).toHaveBeenCalledTimes(2);
    expect(retryHost.updates).toBe(updatesWhileDisconnected);

    // Repeated setHass(null) while already null is a no-op; resetForConfig(true) avoids double update.
    retryHost.connect();
    retryCtrl.setHass(makeMockHass({ callWS: async () => ({ ok: true }) }));
    await vi.waitFor(() => expect(retryCtrl.data).toEqual({ ok: true }));
    retryCtrl.retry();
    await vi.waitFor(() => expect(retryCtrl.data).toEqual({ ok: true }));

    const updatesBeforeReset = retryHost.updates;
    retryCtrl.resetForConfig(true);
    expect(retryCtrl.loading).toBe(true);
    expect(retryHost.updates - updatesBeforeReset).toBe(1);

    retryCtrl.setHass(null);
    const updatesAfterNull = retryHost.updates;
    retryCtrl.setHass(null);
    expect(retryHost.updates).toBe(updatesAfterNull);

    // 4. Nested object params: unequal values and circular objects do not throw and trigger resync.
    const paramHost = new TestHost();
    const paramSub = vi.fn(async () => () => {});
    const circularA: Record<string, unknown> = {};
    circularA.self = circularA;
    const circularB: Record<string, unknown> = {};
    circularB.self = circularB;
    let dynamicParams: Record<string, unknown> = { extra: { nested: 1 } };
    const paramCtrl = new WidgetDataController<{ ok: boolean }>(paramHost, {
      subscribeType: "meltem_ventilation/subscribe_room_overview",
      fallbackType: "meltem_ventilation/room_overview",
      getParams: () => dynamicParams,
      getWatchKey: () => "",
    });
    const paramHass = makeMockHass({ connection: { subscribeMessage: paramSub } });
    paramCtrl.setHass(paramHass);
    await vi.waitFor(() => expect(paramCtrl.isSubscribed).toBe(true));
    dynamicParams = { extra: { nested: 2 } };
    paramCtrl.setHass(paramHass);
    expect(paramSub).toHaveBeenCalledTimes(2);
    dynamicParams = { extra: circularA };
    paramCtrl.setHass(paramHass);
    expect(paramSub).toHaveBeenCalledTimes(3);
    dynamicParams = { extra: circularB };
    paramCtrl.setHass(paramHass);
    expect(paramSub).toHaveBeenCalledTimes(4);

    // 5. Re-entrant disconnect inside onData aborts post-onData watchKey read and requestUpdate.
    const reentrantHost = new TestHost();
    const watchSpy = vi.fn(() => "w1");
    const reentrantCtrl = new WidgetDataController<{ ok: boolean }>(reentrantHost, {
      subscribeType: "meltem_ventilation/subscribe_house_overview",
      fallbackType: "meltem_ventilation/house_overview",
      getParams: () => ({}),
      getWatchKey: watchSpy,
      onData: () => {
        reentrantHost.disconnect();
      },
    });
    reentrantCtrl.setHass(makeMockHass({ callWS: async () => ({ ok: true }) }));
    await vi.waitFor(() => expect(reentrantCtrl.data).toEqual({ ok: true }));
    expect(watchSpy).not.toHaveBeenCalled();
  });
});
