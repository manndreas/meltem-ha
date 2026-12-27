import type { ReactiveController, ReactiveControllerHost } from "lit";
import { describe, expect, it, vi } from "vitest";

import {
  AnimationVisibilityController,
  type AnimationVisibilityHost,
} from "../src/controllers/animation_visibility.ts";
import { CardWidthController, type CardWidthHost } from "../src/controllers/card_width.ts";
import { EscapeController, type EscapeHandler } from "../src/controllers/escape.ts";
import { IntervalController } from "../src/controllers/interval.ts";
import { WidgetDataController } from "../src/controllers/widget_data.ts";
import type { HassUnsubscribeFunc, HassWebSocketMessage, HomeAssistant } from "../src/types.ts";
import {
  createDeferred,
  type Deferred,
  type MockSubscribeMessage,
  makeMockConnection,
  makeMockHass,
  makeSubHass,
  mockCallWS,
} from "./helpers/hass.ts";

const HOUSE_WS = {
  subscribeType: "meltem_ventilation/subscribe_house_overview",
  fallbackType: "meltem_ventilation/house_overview",
} as const;

const ROOM_WS = {
  subscribeType: "meltem_ventilation/subscribe_room_overview",
  fallbackType: "meltem_ventilation/room_overview",
} as const;

class TestHost implements ReactiveControllerHost {
  controllers: ReactiveController[] = [];
  updates = 0;
  isConnected?: boolean;

  constructor(isConnected?: boolean) {
    if (isConnected !== undefined) {
      this.isConnected = isConnected;
    }
  }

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

class CardWidthTestHost extends TestHost implements CardWidthHost {
  clientWidth: number;
  renderRoot: ParentNode | null;

  constructor(clientWidth: number, renderRoot: ParentNode | null = null) {
    super();
    this.clientWidth = clientWidth;
    this.renderRoot = renderRoot;
  }
}

type ElementControllerHost = HTMLElement &
  ReactiveControllerHost & {
    controllers: ReactiveController[];
    updates: number;
  };

function createElementHost(doc: Document = document): ElementControllerHost {
  const el = doc.createElement("div") as unknown as ElementControllerHost;
  el.controllers = [];
  el.updates = 0;
  el.addController = (controller: ReactiveController) => {
    el.controllers.push(controller);
  };
  el.removeController = (controller: ReactiveController) => {
    el.controllers = el.controllers.filter((c) => c !== controller);
  };
  el.requestUpdate = () => {
    el.updates += 1;
  };
  Object.defineProperty(el, "updateComplete", {
    value: Promise.resolve(true),
    configurable: true,
  });
  return el;
}

function setDocumentVisibility(
  doc: Document,
  hidden: boolean,
  visibilityState: DocumentVisibilityState = hidden ? "hidden" : "visible",
): void {
  Object.defineProperty(doc, "hidden", { value: hidden, configurable: true });
  Object.defineProperty(doc, "visibilityState", { value: visibilityState, configurable: true });
}

/** Drain pending Promise microtasks without relying on timer polling. */
async function flushMicrotasks(turns = 4): Promise<void> {
  for (let i = 0; i < turns; i += 1) {
    await Promise.resolve();
  }
}

/** Create a typed `HassConnection["subscribeMessage"]` mock that invokes `impl` synchronously. */
function mockSubscribeMessage(
  impl: (
    callback: (payload: unknown) => void,
    msg: Readonly<HassWebSocketMessage>,
  ) => Promise<HassUnsubscribeFunc> | HassUnsubscribeFunc,
): MockSubscribeMessage {
  return vi.fn(
    (
      callback: (payload: unknown) => void,
      msg: Readonly<HassWebSocketMessage>,
    ): Promise<HassUnsubscribeFunc> => {
      try {
        return Promise.resolve(impl(callback, msg));
      } catch (err) {
        return Promise.reject(err);
      }
    },
  ) as unknown as MockSubscribeMessage;
}

/** Capture a raw `subscribeMessage` callback and throw loudly if pushed before capture. */
function createPushTrigger(): {
  readonly capture: (cb: (payload: unknown) => void) => void;
  readonly push: (payload: unknown) => void;
} {
  let cb: ((payload: unknown) => void) | null = null;
  return {
    capture: (next) => {
      cb = next;
    },
    push: (payload) => {
      if (!cb) {
        throw new Error("Expected subscribeMessage callback to be captured before pushing");
      }
      cb(payload);
    },
  };
}

/** Build a deliberately partial `HomeAssistant` (e.g. transport-less or subscribe-only) for runtime-guard tests. */
function makePartialHass(partial: Partial<HomeAssistant> = {}): HomeAssistant {
  return partial as HomeAssistant;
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

describe("IntervalController", () => {
  it("starts, deduplicates identical intervals, stops, and cleans up on disconnect", () => {
    vi.useFakeTimers();
    const setIntervalSpy = vi.spyOn(globalThis, "setInterval");
    const host = new TestHost();
    const ctrl = new IntervalController(host);
    const cb = vi.fn();

    expect(ctrl.running).toBe(false);
    expect(ctrl.intervalMs).toBe(0);
    ctrl.ensure(cb, 1000);
    expect(ctrl.running).toBe(true);
    expect(ctrl.intervalMs).toBe(1000);
    expect(setIntervalSpy).toHaveBeenCalledTimes(1);

    // Calling ensure() mid-period with the same interval must not reset or duplicate the timer.
    vi.advanceTimersByTime(600);
    ctrl.ensure(cb, 1000);
    expect(setIntervalSpy).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(400);
    expect(cb).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1500);
    expect(cb).toHaveBeenCalledTimes(2);

    host.disconnect();
    expect(ctrl.running).toBe(false);
    expect(ctrl.intervalMs).toBe(0);
    vi.advanceTimersByTime(3000);
    expect(cb).toHaveBeenCalledTimes(2);
  });

  it("pauses ticks when hidden, invokes onVisible on resume, updates callbacks at same ms, and detaches visibility listener", () => {
    vi.useFakeTimers();
    const host = new TestHost();
    const ctrl = new IntervalController(host);
    const tick1 = vi.fn();
    const tick2 = vi.fn();
    const onVisible = vi.fn();

    setDocumentVisibility(document, true);
    ctrl.ensure(tick1, 1000, { pauseWhenHidden: true, onVisible });
    vi.advanceTimersByTime(3000);
    expect(tick1).not.toHaveBeenCalled();

    // visibilitychange while still hidden does not invoke onVisible.
    document.dispatchEvent(new Event("visibilitychange"));
    expect(onVisible).not.toHaveBeenCalled();

    // visibilityState === "hidden" alone (even if document.hidden is false) also pauses ticks.
    setDocumentVisibility(document, false, "hidden");
    vi.advanceTimersByTime(1000);
    expect(tick1).not.toHaveBeenCalled();
    document.dispatchEvent(new Event("visibilitychange"));
    expect(onVisible).not.toHaveBeenCalled();

    // Returning visible triggers onVisible immediately and resumes ticks.
    setDocumentVisibility(document, false);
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
  });

  it("clamps delays above 32-bit setInterval max, avoids listener churn on period change, and handles re-entrant callbacks", () => {
    vi.useFakeTimers();
    const setIntervalSpy = vi.spyOn(globalThis, "setInterval");
    const addSpy = vi.spyOn(document, "addEventListener");
    const removeSpy = vi.spyOn(document, "removeEventListener");
    const host = new TestHost();
    const ctrl = new IntervalController(host);
    const onVis1 = vi.fn();
    const onVis2 = vi.fn();
    const tick1 = vi.fn();

    // Non-positive or non-finite delays while stopped remain idle without scheduling timers.
    ctrl.ensure(tick1, 0);
    ctrl.ensure(tick1, Number.NaN);
    expect(ctrl.running).toBe(false);
    expect(setIntervalSpy).not.toHaveBeenCalled();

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
    document.dispatchEvent(new Event("visibilitychange"));
    expect(onVis1).not.toHaveBeenCalled();
    expect(onVis2).toHaveBeenCalledTimes(1);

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
      const visBefore = onVis2.mock.calls.length;
      ctrl.ensure(tick1, bad);
      expect(ctrl.running).toBe(false);
      expect(ctrl.intervalMs).toBe(0);
      document.dispatchEvent(new Event("visibilitychange"));
      expect(onVis2).toHaveBeenCalledTimes(visBefore);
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
  });

  it("defers timers and listeners while detached, resumes on reconnect, and stays idempotent across lifecycle calls", () => {
    vi.useFakeTimers();
    const setIntervalSpy = vi.spyOn(globalThis, "setInterval");
    const addSpy = vi.spyOn(document, "addEventListener");
    const removeSpy = vi.spyOn(document, "removeEventListener");
    const detachedEl = createElementHost();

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
  });

  it("targets host.ownerDocument across secondary documents and migrates cleanly on document adoption", () => {
    vi.useFakeTimers();
    const subDoc = document.implementation.createHTMLDocument("sub");
    const hostEl = createElementHost(subDoc);
    subDoc.body.appendChild(hostEl);

    setDocumentVisibility(subDoc, true);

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
    setDocumentVisibility(subDoc, false);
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
  });

  it("handles SSR / missing global document safely without throwing or leaking listeners", () => {
    vi.useFakeTimers();
    const removeSpy = vi.spyOn(document, "removeEventListener");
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

    const plainEscape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true });
    document.dispatchEvent(plainEscape);
    expect(onEscape).toHaveBeenCalledTimes(1);
    expect(onEscape).toHaveBeenCalledWith(plainEscape);

    // Updating the handler while active reuses the existing document listener.
    ctrl.sync(true, onEscape2);
    expect(addSpy).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onEscape).toHaveBeenCalledTimes(1);
    expect(onEscape2).toHaveBeenCalledTimes(1);

    // Missing runtime callback or enabled=false detaches cleanly.
    ctrl.sync(true, undefined as unknown as EscapeHandler);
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
    const detachedEl = createElementHost();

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
    const hostEl = createElementHost(subDoc);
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
    const removeSpy = vi.spyOn(document, "removeEventListener");

    // Attaching while document exists, then losing global document, still detaches cleanly.
    ctrl.sync(true, onEscape);
    expect(ctrl.active).toBe(true);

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
  });
});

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

interface MockIntersectionObserverHarness {
  readonly observed: Element[];
  readonly options: ReadonlyArray<IntersectionObserverInit | undefined>;
  readonly observerCount: () => number;
  readonly disconnectCount: () => number;
  readonly emit: (
    observerIndex: number,
    entries: ReadonlyArray<{ readonly isIntersecting: boolean }>,
  ) => void;
}

function installMockIntersectionObserver(): MockIntersectionObserverHarness {
  const instances: Array<{
    observer: IntersectionObserver;
    cb: IntersectionObserverCallback;
  }> = [];
  const observed: Element[] = [];
  const options: Array<IntersectionObserverInit | undefined> = [];
  let disconnects = 0;

  class MockIntersectionObserver implements IntersectionObserver {
    readonly root = null;
    readonly rootMargin = "";
    readonly scrollMargin = "";
    readonly thresholds = [0];
    constructor(cb: IntersectionObserverCallback, init?: IntersectionObserverInit) {
      instances.push({ observer: this, cb });
      options.push(init);
    }
    observe(target: Element): void {
      observed.push(target);
    }
    unobserve(): void {}
    disconnect(): void {
      disconnects += 1;
    }
    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }
  }

  vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);

  return {
    observed,
    options,
    observerCount: () => instances.length,
    disconnectCount: () => disconnects,
    emit: (observerIndex, entries) => {
      const entry = instances[observerIndex];
      expect(entry).toBeDefined();
      entry.cb(entries as unknown as IntersectionObserverEntry[], entry.observer);
    },
  };
}

describe("AnimationVisibilityController", () => {
  it("falls back to unpaused when IntersectionObserver is unavailable while still tracking visibilitychange", () => {
    const host = createElementHost();
    const ctrl = new AnimationVisibilityController(host);
    expect(host.controllers).toEqual([ctrl]);
    expect(ctrl.paused).toBe(false);

    ctrl.hostConnected();
    expect(ctrl.paused).toBe(false);
    expect(host.updates).toBe(0);

    // Hidden document pauses via document.hidden and visibilityState === "hidden".
    setDocumentVisibility(document, true);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(ctrl.paused).toBe(true);
    expect(host.updates).toBe(1);

    // Deduplicated hidden event does not request another update.
    setDocumentVisibility(document, false, "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(ctrl.paused).toBe(true);
    expect(host.updates).toBe(1);

    // Returning visible unpauses and requests a single update.
    setDocumentVisibility(document, false, "visible");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(ctrl.paused).toBe(false);
    expect(host.updates).toBe(2);

    ctrl.hostDisconnected();
    expect(ctrl.paused).toBe(false);
    expect(host.updates).toBe(2);
  });

  it("combines IntersectionObserver and document visibility, deduplicates updates, and ignores stale observers", () => {
    const io = installMockIntersectionObserver();
    const addSpy = vi.spyOn(document, "addEventListener");
    const removeSpy = vi.spyOn(document, "removeEventListener");
    const host = createElementHost();
    const ctrl = new AnimationVisibilityController(host);

    // Idempotent hostConnected() attaches observer and visibility listener once.
    ctrl.hostConnected();
    ctrl.hostConnected();
    expect(io.observerCount()).toBe(1);
    expect(io.observed).toEqual([host]);
    expect(io.options).toEqual([{ threshold: 0 }]);
    expect(addSpy).toHaveBeenCalledTimes(1);
    expect(ctrl.paused).toBe(false);
    expect(host.updates).toBe(0);

    // Empty entry batches are no-ops; batched entries follow the latest entry.
    io.emit(0, []);
    expect(ctrl.paused).toBe(false);
    expect(host.updates).toBe(0);

    io.emit(0, [{ isIntersecting: true }, { isIntersecting: false }]);
    expect(ctrl.paused).toBe(true);
    expect(host.updates).toBe(1);

    // Repeated off-screen or hiding the tab while already off-screen does not trigger redundant updates.
    io.emit(0, [{ isIntersecting: false }]);
    setDocumentVisibility(document, true);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(ctrl.paused).toBe(true);
    expect(host.updates).toBe(1);

    // Becoming visible while still off-screen stays paused without requesting an update.
    setDocumentVisibility(document, false);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(ctrl.paused).toBe(true);
    expect(host.updates).toBe(1);

    // Scrolling back on-screen while visible unpauses with a single update.
    io.emit(0, [{ isIntersecting: true }]);
    expect(ctrl.paused).toBe(false);
    expect(host.updates).toBe(2);

    // Moving off-screen, then disconnecting resets paused -> false cleanly (idempotent disconnect).
    io.emit(0, [{ isIntersecting: false }]);
    expect(ctrl.paused).toBe(true);
    expect(host.updates).toBe(3);

    ctrl.hostDisconnected();
    ctrl.hostDisconnected();
    expect(ctrl.paused).toBe(false);
    expect(host.updates).toBe(4);
    expect(io.disconnectCount()).toBe(1);
    expect(removeSpy).toHaveBeenCalledTimes(1);

    // Stale observer callback after disconnect is ignored.
    io.emit(0, [{ isIntersecting: false }]);
    expect(ctrl.paused).toBe(false);
    expect(host.updates).toBe(4);

    // Reconnecting while document is already hidden pauses immediately and ignores previous observer.
    setDocumentVisibility(document, true);
    ctrl.hostConnected();
    expect(io.observerCount()).toBe(2);
    expect(ctrl.paused).toBe(true);
    expect(host.updates).toBe(5);

    io.emit(0, [{ isIntersecting: true }]);
    setDocumentVisibility(document, false);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(ctrl.paused).toBe(false);
    expect(host.updates).toBe(6);

    io.emit(0, [{ isIntersecting: false }]);
    expect(ctrl.paused).toBe(false);
    io.emit(1, [{ isIntersecting: false }]);
    expect(ctrl.paused).toBe(true);
    expect(host.updates).toBe(7);

    ctrl.hostDisconnected();
  });

  it("targets host.ownerDocument across secondary documents, migrates on adoption, and handles missing document safely", () => {
    const subDoc = document.implementation.createHTMLDocument("sub");
    const hostEl = createElementHost(subDoc);
    subDoc.body.appendChild(hostEl);
    setDocumentVisibility(subDoc, true);

    const ctrl = new AnimationVisibilityController(hostEl);
    ctrl.hostConnected();
    expect(ctrl.paused).toBe(true);
    expect(hostEl.updates).toBe(1);

    // Global document visibility events do not affect a host owned by subDoc.
    setDocumentVisibility(document, false);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(ctrl.paused).toBe(true);

    // Unhiding subDoc resumes the controller.
    setDocumentVisibility(subDoc, false);
    subDoc.dispatchEvent(new Event("visibilitychange"));
    expect(ctrl.paused).toBe(false);
    expect(hostEl.updates).toBe(2);

    // Adopting into main document migrates the visibility listener on reconnect.
    document.adoptNode(hostEl);
    document.body.appendChild(hostEl);
    ctrl.hostConnected();

    setDocumentVisibility(subDoc, true);
    subDoc.dispatchEvent(new Event("visibilitychange"));
    expect(ctrl.paused).toBe(false);

    setDocumentVisibility(document, true);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(ctrl.paused).toBe(true);
    expect(hostEl.updates).toBe(3);

    // Host with null ownerDocument falls back to global document while available.
    const fallbackDocHost = {
      ownerDocument: null,
      addController() {},
      removeController() {},
      requestUpdate: vi.fn(),
      updateComplete: Promise.resolve(true),
    } as unknown as AnimationVisibilityHost;
    setDocumentVisibility(document, true);
    const fallbackCtrl = new AnimationVisibilityController(fallbackDocHost);
    fallbackCtrl.hostConnected();
    expect(fallbackCtrl.paused).toBe(true);
    fallbackCtrl.hostDisconnected();
    expect(fallbackCtrl.paused).toBe(false);

    // Losing global document before disconnect still removes the original listener cleanly.
    const removeSpy = vi.spyOn(document, "removeEventListener");
    vi.stubGlobal("document", undefined);
    ctrl.hostDisconnected();
    expect(removeSpy).toHaveBeenCalledTimes(1);
    expect(ctrl.paused).toBe(false);

    // SSR host with null ownerDocument and undefined global document connects and disconnects safely.
    const ssrHost = {
      ownerDocument: null,
      addController() {},
      removeController() {},
      requestUpdate: vi.fn(),
      updateComplete: Promise.resolve(true),
    } as unknown as AnimationVisibilityHost;
    const ssrCtrl = new AnimationVisibilityController(ssrHost);
    ssrCtrl.hostConnected();
    expect(ssrCtrl.paused).toBe(false);
    ssrCtrl.hostDisconnected();
    expect(ssrCtrl.paused).toBe(false);
  });
});

describe("WidgetDataController", () => {
  it("subscribes via subscribeMessage, handles disconnect races, and deduplicates in-flight fallback", async () => {
    const host = new TestHost();
    const received: Array<Record<string, unknown>> = [];
    const unsub = vi.fn(() => {
      throw new Error("already closed");
    });

    let params: Record<string, unknown> = { language: "en" };
    const ctrl = new WidgetDataController<Record<string, unknown>>(host, {
      ...HOUSE_WS,
      getParams: () => params,
      getWatchKey: () => "",
      onData: (d) => received.push(d),
    });

    const sub = makeSubHass<Record<string, unknown>>(
      {},
      {
        emitInitial: false,
        unsubscribe: unsub,
        callWS: async () => ({ supply: 80 }),
      },
    );

    ctrl.setHass(sub.hass);
    await flushMicrotasks();
    expect(ctrl.isSubscribed).toBe(true);
    expect(sub.subscribeMessage).toHaveBeenLastCalledWith(expect.any(Function), {
      language: "en",
      type: HOUSE_WS.subscribeType,
    });
    expect(ctrl.sync(false)).toBe(false);

    sub.push({ supply: 40 });
    sub.push({ supply: 55 });
    expect(received).toEqual([{ supply: 40 }, { supply: 55 }]);

    await ctrl.refresh();
    expect(sub.callWS).toHaveBeenCalledWith({ language: "en", type: HOUSE_WS.fallbackType });
    expect(received[2]).toEqual({ supply: 80 });

    host.disconnect();
    expect(unsub).toHaveBeenCalledOnce();
    params = { language: "de" };
    expect(ctrl.sync(false)).toBe(false);
    host.connect();
    await flushMicrotasks();
    expect(ctrl.isSubscribed).toBe(true);
    expect(sub.subscribeMessage).toHaveBeenLastCalledWith(expect.any(Function), {
      language: "de",
      type: HOUSE_WS.subscribeType,
    });

    // Late-resolving subscribe after disconnect tears down stale subscription immediately.
    const lateSub = createDeferred<HassUnsubscribeFunc>();
    const lateUnsub = vi.fn();
    const slowHass = makeMockHass({
      connection: {
        subscribeMessage: mockSubscribeMessage(() => lateSub.promise),
      },
    });
    params = { language: "en" };
    ctrl.setHass(slowHass);
    host.disconnect();
    lateSub.resolve(lateUnsub);
    await flushMicrotasks();
    expect(lateUnsub).toHaveBeenCalledOnce();

    // Late-rejecting subscribe after disconnect is silently ignored without touching error or callWS.
    const lateReject = createDeferred<HassUnsubscribeFunc>();
    const lateRejectHass = makeMockHass({
      connection: {
        subscribeMessage: mockSubscribeMessage(() => lateReject.promise),
      },
    });
    host.connect();
    ctrl.setHass(lateRejectHass);
    host.disconnect();
    lateReject.reject(new Error("aborted"));
    await flushMicrotasks();
    expect(ctrl.error).toBeNull();
    expect(lateRejectHass.callWS).not.toHaveBeenCalled();

    ctrl.setHass(null);
    expect(ctrl.isSubscribed).toBe(false);
    const receivedBeforeNullRefresh = received.length;
    await ctrl.refresh();
    expect(received).toHaveLength(receivedBeforeNullRefresh);

    // Missing transport stays idle cleanly without throwing or arming cooldown.
    host.connect();
    params = { k: 4 };
    ctrl.setHass(makePartialHass());
    await flushMicrotasks();
    expect(ctrl.sync(false)).toBe(false);

    // Sync while fallback callWS is in-flight is deduplicated.
    const inflight = createDeferred<{ ok: boolean }>();
    const inflightHass = makeMockHass({ callWS: () => inflight.promise });
    params = { k: 5 };
    ctrl.setHass(inflightHass);
    expect(inflightHass.callWS).toHaveBeenCalledTimes(1);
    expect(inflightHass.callWS).toHaveBeenCalledWith({ k: 5, type: HOUSE_WS.fallbackType });
    expect(ctrl.sync(false)).toBe(false);
    expect(inflightHass.callWS).toHaveBeenCalledTimes(1);
    inflight.resolve({ ok: true });
    await flushMicrotasks();
    expect(ctrl.data).toEqual({ ok: true });
    expect(ctrl.loading).toBe(false);
  });

  it("handles fallback callWS, errors, cooldown bypass, watch refresh, and config reset", async () => {
    const host = new TestHost();
    let failNext = true;
    let lang = "en";
    const serverTimestamp = "2020-06-15T12:00:00Z";
    const expectedServerMs = Date.parse(serverTimestamp);
    const hassCallWS = mockCallWS(async () => {
      if (failNext) throw { message: "Gateway busy" };
      return {
        found: true,
        server_now_utc: serverTimestamp,
        supply: 35,
      };
    });
    const hass = makeMockHass({
      connection: {
        subscribeMessage: mockSubscribeMessage(async () => {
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
      ...HOUSE_WS,
      getParams: () => ({ language: lang }),
      getWatchKey: () => watch,
      retryCooldownMs: 5_000,
      onData,
    });

    // Sync without hass is a no-op; hass without transport skips loading spinner.
    expect(ctrl.sync(false)).toBe(false);
    ctrl.setHass(makePartialHass());
    expect(ctrl.loading).toBe(false);

    ctrl.setHass(hass);
    // Repeated setHass while loading does not re-trigger initial load.
    ctrl.setHass(hass);
    await flushMicrotasks();
    expect(ctrl.error).toBe("Gateway busy");
    expect(ctrl.loading).toBe(false);
    expect(ctrl.retryAfterMs).toBeGreaterThan(0);
    expect(hass.callWS).toHaveBeenCalledTimes(1);

    // Same params during retry cooldown is ignored; param change bypasses cooldown.
    ctrl.setHass(hass);
    expect(hass.callWS).toHaveBeenCalledTimes(1);
    lang = "de";
    failNext = false;
    ctrl.setHass(hass);
    await flushMicrotasks();
    expect(ctrl.data?.supply).toBe(35);
    expect(onData).toHaveBeenCalledOnce();
    expect(ctrl.error).toBeNull();
    expect(ctrl.isSubscribed).toBe(false);
    expect(ctrl.hass).toBe(hass);
    expect(Math.abs(ctrl.serverNowMs() - expectedServerMs)).toBeLessThan(5_000);
    expect(ctrl.serverNowMs(1_000)).toBe(1_000 + ctrl.clockOffsetMs);

    // Successful refresh in fallback mode updates retry cooldown; unchanged watchKey is a no-op.
    await ctrl.refresh();
    const callsBeforeNoop = hass.callWS.mock.calls.length;
    ctrl.setHass(hass);
    expect(hass.callWS).toHaveBeenCalledTimes(callsBeforeNoop);

    // Force-refresh in fallback mode with unchanged params runs refresh immediately.
    expect(ctrl.sync(true)).toBe(false);
    await flushMicrotasks();
    expect(hass.callWS).toHaveBeenCalledTimes(callsBeforeNoop + 1);

    // Fallback refresh error handling.
    failNext = true;
    await ctrl.refresh();
    expect(ctrl.error).toBe("Gateway busy");

    // Watch change triggers fallback refresh.
    failNext = false;
    const callsBeforeWatch = hass.callWS.mock.calls.length;
    watch = "b";
    ctrl.setHass(hass);
    await flushMicrotasks();
    expect(hass.callWS).toHaveBeenCalledTimes(callsBeforeWatch + 1);
    expect(ctrl.error).toBeNull();

    // Non-target config reset keeps existing data, forces refresh, and reconnect re-syncs cleanly.
    const callsBeforeReset = hass.callWS.mock.calls.length;
    ctrl.resetForConfig(false, true);
    expect(ctrl.data?.supply).toBe(35);
    await flushMicrotasks();
    expect(hass.callWS).toHaveBeenCalledTimes(callsBeforeReset + 1);
    host.disconnect();
    host.connect();
    await flushMicrotasks();
    expect(hass.callWS).toHaveBeenCalledTimes(callsBeforeReset + 2);

    // Live subscribed hass ignores watch-key fallback polling and surfaces manual refresh errors.
    const liveHass = makeMockHass({
      connection: {
        subscribeMessage: mockSubscribeMessage(async (cb) => {
          cb({ found: true, server_now_utc: "bad-date", supply: 42 });
          cb({ found: true, supply: 44 });
          return () => {};
        }),
      },
      callWS: async () => {
        throw new Error("live refresh fail");
      },
    });
    ctrl.setHass(liveHass);
    await flushMicrotasks();
    expect(ctrl.isSubscribed).toBe(true);
    expect(ctrl.data?.supply).toBe(44);
    expect(ctrl.clockOffsetMs).toBe(0);
    ctrl.setHass(liveHass);
    expect(liveHass.callWS).not.toHaveBeenCalled();
    await ctrl.refresh();
    expect(ctrl.error).toBe("live refresh fail");

    // Fallback without onData exercises primitive payload handling and invalidateWatchKey().
    const simpleHost = new TestHost();
    const simpleCtrl = new WidgetDataController<string>(simpleHost, {
      ...HOUSE_WS,
      getParams: () => ({}),
      getWatchKey: () => watch,
    });
    const simpleHass = makeMockHass({ callWS: async () => "ok" });
    simpleCtrl.setHass(simpleHass);
    await flushMicrotasks();
    expect(simpleCtrl.data).toBe("ok");
    expect(simpleCtrl.clockOffsetMs).toBe(0);
    expect(simpleHass.callWS).toHaveBeenCalledTimes(1);

    simpleCtrl.setHass(simpleHass);
    expect(simpleHass.callWS).toHaveBeenCalledTimes(1);
    simpleCtrl.invalidateWatchKey();
    simpleCtrl.setHass(simpleHass);
    await flushMicrotasks();
    expect(simpleHass.callWS).toHaveBeenCalledTimes(2);

    ctrl.resetForConfig(true, false, { resync: false });
    expect(ctrl.data).toBeNull();
    ctrl.retry();
    await flushMicrotasks();
    expect(ctrl.isSubscribed).toBe(true);
    ctrl.setHass(null);
    expect(ctrl.hass).toBeNull();
  });

  it("attaches a single ready listener, reports subscribe errors without callWS, and re-syncs on ready", async () => {
    const host = new TestHost();
    let attempts = 0;
    const connHandle = makeMockConnection({
      subscribeMessage: mockSubscribeMessage(async (cb) => {
        attempts += 1;
        if (attempts === 1) {
          throw new Error("socket closed");
        }
        cb({ ok: true });
        return async () => {
          throw new Error("unsub on closed socket");
        };
      }),
    });
    const hass = makePartialHass({ connection: connHandle.connection });

    const ctrl = new WidgetDataController<{ ok: boolean }>(host, {
      ...ROOM_WS,
      getParams: () => ({ unit: "slave_2" }),
      getWatchKey: () => "",
    });
    ctrl.setHass(hass);
    await flushMicrotasks();
    expect(ctrl.error).toBe("socket closed");
    expect(ctrl.loading).toBe(false);
    // Single merged controller attaches exactly one "ready" listener per connection.
    expect(connHandle.listenerCount("ready")).toBe(1);

    // Connection "ready" event clears retry cooldown and immediately re-subscribes.
    connHandle.emit("ready");
    await flushMicrotasks();
    expect(ctrl.data).toEqual({ ok: true });
    expect(ctrl.error).toBeNull();
    expect(ctrl.isSubscribed).toBe(true);
    expect(attempts).toBe(2);

    // Disconnect swallows rejected unsub promises cleanly and removes the ready listener.
    host.disconnect();
    expect(ctrl.isSubscribed).toBe(false);
    expect(connHandle.listenerCount("ready")).toBe(0);
  });

  it("avoids JSON.stringify churn on unchanged primitive params, triggers single update per push, and localizes fallback errors", async () => {
    const host = new TestHost();
    const sub = makeSubHass<{ ok: boolean }>(
      { ok: true },
      {
        emitInitial: false,
        language: undefined,
        locale: { language: "de-DE" },
        callWS: async () => ({ ok: true }),
      },
    );

    let params: Record<string, unknown> = { unit: "slave_2", language: "de" };
    const ctrl = new WidgetDataController<{ ok: boolean }>(host, {
      ...ROOM_WS,
      getParams: () => ({ ...params }),
      getWatchKey: () => "",
    });

    ctrl.setHass(sub.hass);
    await flushMicrotasks();
    expect(ctrl.isSubscribed).toBe(true);
    expect(sub.subscribeMessage).toHaveBeenCalledTimes(1);

    // Incoming WS push should call requestUpdate() exactly once (no double update).
    const beforePush = host.updates;
    sub.push({ ok: true });
    expect(host.updates - beforePush).toBe(1);

    // Repeated HA state ticks with identical primitive params must not allocate via JSON.stringify.
    const stringifySpy = vi.spyOn(JSON, "stringify");
    ctrl.setHass(sub.hass);
    ctrl.setHass(sub.hass);
    ctrl.setHass(sub.hass);
    expect(stringifySpy).not.toHaveBeenCalled();
    expect(sub.subscribeMessage).toHaveBeenCalledTimes(1);

    // Equal nested object param compares structurally via JSON.stringify fallback without re-subscribing.
    params = { unit: "slave_2", extra: { nested: 1 } };
    ctrl.setHass(sub.hass);
    await flushMicrotasks();
    expect(sub.subscribeMessage).toHaveBeenCalledTimes(2);

    params = { unit: "slave_2", extra: { nested: 1 } };
    ctrl.setHass(sub.hass);
    expect(stringifySpy).toHaveBeenCalled();
    expect(sub.subscribeMessage).toHaveBeenCalledTimes(2);

    // Key-count and key-name differences trigger re-subscription.
    params = { unit: "slave_2" };
    ctrl.setHass(sub.hass);
    await flushMicrotasks();
    expect(sub.subscribeMessage).toHaveBeenCalledTimes(3);

    params = { other: "slave_2" };
    ctrl.setHass(sub.hass);
    await flushMicrotasks();
    expect(sub.subscribeMessage).toHaveBeenCalledTimes(4);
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
      ...ROOM_WS,
      getParams: () => ({ unit: "slave_2" }),
      getWatchKey: () => "",
    });
    errCtrl.setHass(errHass);
    await flushMicrotasks();
    expect(errCtrl.error).toBe("Unbekannter Fehler");

    // Cooldown path with identical primitive params avoids JSON.stringify too.
    const cooldownSpy = vi.spyOn(JSON, "stringify");
    errCtrl.setHass(errHass);
    expect(cooldownSpy).not.toHaveBeenCalled();
    expect(errHass.callWS).toHaveBeenCalledTimes(1);
  });

  it("skips ready listener while detached, avoids loading-tick update churn, and keeps listener across param resyncs", async () => {
    const subDeferreds: Deferred<HassUnsubscribeFunc>[] = [];
    const subscribeSpy = mockSubscribeMessage(() => {
      const deferred = createDeferred<HassUnsubscribeFunc>();
      subDeferreds.push(deferred);
      return deferred.promise;
    });
    const connHandle = makeMockConnection({ subscribeMessage: subscribeSpy });
    const hass = makeMockHass({
      connection: connHandle.connection,
      callWS: async () => ({ ok: true }),
    });

    // 1. Detached Element host must not attach a "ready" listener on setHass().
    const detachedEl = createElementHost();
    let unit = "slave_2";
    const ctrl = new WidgetDataController<{ ok: boolean }>(detachedEl, {
      ...ROOM_WS,
      getParams: () => ({ unit }),
      getWatchKey: () => "",
    });
    expect(detachedEl.controllers).toEqual([ctrl]);

    ctrl.setHass(hass);
    expect(connHandle.addEventListener).not.toHaveBeenCalled();
    expect(connHandle.listenerCount("ready")).toBe(0);
    expect(subscribeSpy).not.toHaveBeenCalled();

    // Connecting attaches the ready listener once and starts loading once.
    ctrl.hostConnected();
    expect(connHandle.addEventListener).toHaveBeenCalledTimes(1);
    expect(connHandle.removeEventListener).not.toHaveBeenCalled();
    expect(connHandle.listenerCount("ready")).toBe(1);
    expect(ctrl.loading).toBe(true);
    const updatesAfterStart = detachedEl.updates;

    // 2. Repeated HA state ticks during initial load must not trigger extra requestUpdate() calls.
    ctrl.setHass(hass);
    ctrl.setHass(hass);
    expect(detachedEl.updates).toBe(updatesAfterStart);
    expect(connHandle.addEventListener).toHaveBeenCalledTimes(1);
    expect(connHandle.removeEventListener).not.toHaveBeenCalled();

    const firstUnsub = vi.fn();
    subDeferreds[0].resolve(firstUnsub);
    await flushMicrotasks();
    expect(ctrl.isSubscribed).toBe(true);

    // 3. Re-subscribing on the same connection (param change) must not detach/re-attach "ready".
    unit = "slave_3";
    ctrl.setHass(hass);
    expect(firstUnsub).toHaveBeenCalledOnce();
    expect(subscribeSpy).toHaveBeenCalledTimes(2);
    expect(connHandle.addEventListener).toHaveBeenCalledTimes(1);
    expect(connHandle.removeEventListener).not.toHaveBeenCalled();

    ctrl.hostDisconnected();
    expect(connHandle.removeEventListener).toHaveBeenCalledTimes(1);
    expect(connHandle.listenerCount("ready")).toBe(0);
  });

  it("does not enter fallback cooldown on a transport-less stub hass and clears loading if transport disappears", async () => {
    const host = new TestHost();
    const ctrl = new WidgetDataController<{ supply: number }>(host, {
      ...ROOM_WS,
      getParams: () => ({ unit: "slave_2" }),
      getWatchKey: () => "",
    });

    // Stub hass without subscribeMessage or callWS stays idle with zero cooldown.
    ctrl.setHass(makePartialHass());
    expect(ctrl.loading).toBe(false);
    expect(ctrl.retryAfterMs).toBe(0);
    expect(ctrl.sync(false)).toBe(false);

    // Subsequent callWS-only hass with connection=null and unchanged params fetches immediately.
    const callWS = mockCallWS(async () => ({ supply: 42 }));
    ctrl.setHass({ connection: null, callWS });
    await flushMicrotasks();
    expect(ctrl.data).toEqual({ supply: 42 });
    expect(callWS).toHaveBeenCalledTimes(1);
    expect(ctrl.loading).toBe(false);

    // Losing transport mid-load clears loading so the card is not stuck in a skeleton.
    const loadHost = new TestHost();
    const loadCtrl = new WidgetDataController<{ supply: number }>(loadHost, {
      ...ROOM_WS,
      getParams: () => ({ unit: "slave_2" }),
      getWatchKey: () => "",
    });
    const slowFetch = createDeferred<{ supply: number }>();
    loadCtrl.setHass(makeMockHass({ callWS: () => slowFetch.promise }));
    expect(loadCtrl.loading).toBe(true);
    loadCtrl.setHass(makePartialHass());
    expect(loadCtrl.loading).toBe(false);
    expect(loadCtrl.retryAfterMs).toBe(0);
    slowFetch.resolve({ supply: 99 });
    await flushMicrotasks();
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
      ...HOUSE_WS,
      getParams: () => ({ language: "en" }),
      getWatchKey: () => "",
      retryCooldownMs: 30_000,
    });

    ctrl.setHass(hass);
    await flushMicrotasks();
    expect(ctrl.error).toBe("Gateway busy");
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
    await flushMicrotasks();
    expect(ctrl.data).toEqual({ ok: true });
    expect(ctrl.loading).toBe(false);

    // Subscribe-only hass in error cooldown must not set loading on sync(false) or sync(true).
    const subOnlyHost = new TestHost();
    const subOnlyCtrl = new WidgetDataController<{ ok: boolean }>(subOnlyHost, {
      ...HOUSE_WS,
      getParams: () => ({ language: "en" }),
      getWatchKey: () => "",
      retryCooldownMs: 30_000,
    });
    subOnlyCtrl.setHass(
      makePartialHass({
        connection: {
          subscribeMessage: mockSubscribeMessage(async () => {
            throw new Error("socket closed");
          }),
        },
      }),
    );
    await flushMicrotasks();
    expect(subOnlyCtrl.error).toBe("socket closed");
    expect(subOnlyCtrl.sync(false)).toBe(false);
    expect(subOnlyCtrl.loading).toBe(false);
    expect(subOnlyCtrl.sync(true)).toBe(false);
    expect(subOnlyCtrl.loading).toBe(false);
  });

  it("tears down active subscriptions and resets loading on target change without resync or hass", async () => {
    const host = new TestHost();
    const rawStream = createPushTrigger();
    const unsub = vi.fn();
    let unit = "slave_2";

    const ctrl = new WidgetDataController<{ unit: string; server_now_utc?: string }>(host, {
      ...ROOM_WS,
      getParams: () => ({ unit }),
      getWatchKey: () => "",
    });

    // Keep direct access to the raw callback to verify late pushes after unsub are ignored by _gen.
    const hass = makeMockHass({
      connection: {
        subscribeMessage: mockSubscribeMessage(async (cb) => {
          rawStream.capture(cb);
          return unsub;
        }),
      },
    });

    ctrl.setHass(hass);
    await flushMicrotasks();
    expect(ctrl.isSubscribed).toBe(true);
    rawStream.push({ unit: "slave_2", server_now_utc: "2020-06-15T12:00:00Z" });
    expect(ctrl.data?.unit).toBe("slave_2");

    // Target change with resync=false must unsubscribe and block late pushes from the old unit.
    unit = "slave_3";
    ctrl.resetForConfig(true, false, { resync: false });
    expect(unsub).toHaveBeenCalledOnce();
    expect(ctrl.data).toBeNull();
    expect(ctrl.loading).toBe(false);
    expect(ctrl.isSubscribed).toBe(false);
    expect(ctrl.clockOffsetMs).toBe(0);
    expect(ctrl.error).toBeNull();
    expect(ctrl.retryAfterMs).toBe(0);

    rawStream.push({ unit: "slave_2" });
    expect(ctrl.data).toBeNull();

    // Target change while an initial subscribe is still pending clears loading and drops late ack.
    const pendingSub = createDeferred<HassUnsubscribeFunc>();
    const pendingUnsub = vi.fn();
    const pendingHass = makeMockHass({
      connection: {
        subscribeMessage: mockSubscribeMessage(() => pendingSub.promise),
      },
    });
    ctrl.setHass(pendingHass);
    expect(ctrl.loading).toBe(true);
    unit = "slave_4";
    ctrl.resetForConfig(true, false, { resync: false });
    expect(ctrl.loading).toBe(false);
    pendingSub.resolve(pendingUnsub);
    await flushMicrotasks();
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
    const subDeferred = createDeferred<HassUnsubscribeFunc>();
    const unsub = vi.fn();

    const ctrl = new WidgetDataController<{ supply: number }>(host, {
      ...ROOM_WS,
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
        subscribeMessage: mockSubscribeMessage((cb) => {
          cb({ supply: 55 });
          return subDeferred.promise;
        }),
      },
    });

    ctrl.setHass(hass);
    expect(ctrl.data).toEqual({ supply: 55 });
    expect(ctrl.isSubscribed).toBe(true);
    expect(observed).toEqual([{ subscribed: true, loading: false, retryAfter: 0 }]);
    expect(renderStates).toEqual([true]);

    subDeferred.resolve(unsub);
    await flushMicrotasks();
    host.disconnect();
    expect(unsub).toHaveBeenCalledOnce();
  });

  it("prevents overlapping callWS while subscribing and discards stale refresh results or errors after newer pushes", async () => {
    const host = new TestHost();
    let watch = "v1";
    let lang = "en";
    const stream = createPushTrigger();
    const secondSub = createDeferred<HassUnsubscribeFunc>();
    let subAttempt = 0;

    const callDeferreds: Deferred<{ supply: number }>[] = [];
    const callWS = mockCallWS(() => {
      const deferred = createDeferred<{ supply: number }>();
      callDeferreds.push(deferred);
      return deferred.promise;
    });
    const subscribeMessage = mockSubscribeMessage((cb) => {
      subAttempt += 1;
      stream.capture(cb);
      if (subAttempt === 1) {
        cb({ supply: 40 });
        return Promise.resolve(() => {});
      }
      return secondSub.promise;
    });
    const hass = makeMockHass({
      connection: { subscribeMessage },
      callWS,
    });

    const ctrl = new WidgetDataController<{ supply: number }>(host, {
      ...ROOM_WS,
      getParams: () => ({ language: lang }),
      getWatchKey: () => watch,
    });

    ctrl.setHass(hass);
    await flushMicrotasks();
    expect(ctrl.isSubscribed).toBe(true);
    expect(ctrl.data).toEqual({ supply: 40 });

    // 1. Stale refresh resolution after a newer push must not overwrite push data.
    const r1 = ctrl.refresh();
    expect(callWS).toHaveBeenCalledTimes(1);
    stream.push({ supply: 70 });
    callDeferreds[0].resolve({ supply: 10 });
    await r1;
    expect(ctrl.data).toEqual({ supply: 70 });
    expect(ctrl.error).toBeNull();

    // 2. Stale refresh rejection after a newer push must not overwrite push data with an error.
    const r2 = ctrl.refresh();
    expect(callWS).toHaveBeenCalledTimes(2);
    stream.push({ supply: 85 });
    callDeferreds[1].reject(new Error("stale timeout"));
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
    secondSub.reject(new Error("sub unavailable"));
    await flushMicrotasks();
    expect(callWS).toHaveBeenCalledTimes(3);
    callDeferreds[2].resolve({ supply: 90 });
    await manualDuringSub;
    expect(ctrl.data).toEqual({ supply: 90 });
    expect(ctrl.isSubscribed).toBe(false);
  });

  it("coalesces concurrent refresh() calls and handles disconnect and transport-loss mid-refresh", async () => {
    const host = new TestHost();
    const pending: Deferred<{ supply: number }>[] = [];
    const callWS = mockCallWS(() => {
      const deferred = createDeferred<{ supply: number }>();
      pending.push(deferred);
      return deferred.promise;
    });
    const hass = makeMockHass({ callWS });

    const ctrl = new WidgetDataController<{ supply: number }>(host, {
      ...ROOM_WS,
      getParams: () => ({ unit: "slave_2" }),
      getWatchKey: () => "",
    });

    ctrl.setHass(hass);
    expect(callWS).toHaveBeenCalledTimes(1);
    pending[0].resolve({ supply: 20 });
    await flushMicrotasks();
    expect(ctrl.data).toEqual({ supply: 20 });

    // 1. Three concurrent refreshes coalesce into 1 in-flight + 1 trailing call; transient #1 error is suppressed.
    const p1 = ctrl.refresh();
    const p2 = ctrl.refresh();
    const p3 = ctrl.refresh();
    expect(p2).toBe(p1);
    expect(p3).toBe(p1);
    expect(callWS).toHaveBeenCalledTimes(2);

    pending[1].reject(new Error("transient blip"));
    await flushMicrotasks();
    expect(callWS).toHaveBeenCalledTimes(3);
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
    await flushMicrotasks();
    expect(callWS).toHaveBeenCalledTimes(4);
    pending[3].resolve({ supply: 65 });
    await flushMicrotasks();
    expect(ctrl.data).toEqual({ supply: 65 });

    const pDisconnect = ctrl.refresh();
    void ctrl.refresh();
    expect(callWS).toHaveBeenCalledTimes(5);
    host.disconnect();
    pending[4].resolve({ supply: 999 });
    await pDisconnect;
    expect(callWS).toHaveBeenCalledTimes(5);
    expect(ctrl.data).toEqual({ supply: 65 });

    // 4. Losing callWS on the same connection while a trailing refresh is queued surfaces error and exits cleanly.
    const sharedConn = { subscribeMessage: mockSubscribeMessage(async () => () => {}) };
    const subPending: Deferred<{ supply: number }>[] = [];
    const connCallWS = mockCallWS(() => {
      const deferred = createDeferred<{ supply: number }>();
      subPending.push(deferred);
      return deferred.promise;
    });
    host.connect();
    ctrl.setHass(makeMockHass({ connection: sharedConn, callWS: connCallWS }));
    await flushMicrotasks();
    expect(ctrl.isSubscribed).toBe(true);

    const pLoss = ctrl.refresh();
    void ctrl.refresh();
    expect(connCallWS).toHaveBeenCalledTimes(1);
    // Same connection without callWS keeps subscription active without tearing down.
    ctrl.setHass(makePartialHass({ connection: sharedConn }));
    subPending[0].reject(new Error("refresh failed before drop"));
    await pLoss;
    expect(connCallWS).toHaveBeenCalledTimes(1);
    expect(ctrl.error).toBe("refresh failed before drop");
  });

  it("cleans up ready listeners across HassConnection swaps and handles all ready-event states", async () => {
    const host = new TestHost();
    const makeConn = () => {
      let shouldFailSub = false;
      const unsub = vi.fn();
      const subscribeMessage = mockSubscribeMessage(async (cb) => {
        if (shouldFailSub) throw new Error("sub down");
        cb({ supply: 50 });
        return unsub;
      });
      const handle = makeMockConnection({ subscribeMessage });
      return {
        ...handle,
        unsub,
        subscribeMessage,
        setFailSub(v: boolean) {
          shouldFailSub = v;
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
      ...ROOM_WS,
      getParams: () => ({ unit: "slave_2" }),
      getWatchKey: () => "",
    });

    // 1. Swapping HassConnection removes old ready listener and ignores any stale callback from old conn.
    ctrl.setHass(makeMockHass({ connection: a.connection, callWS }));
    await flushMicrotasks();
    expect(ctrl.isSubscribed).toBe(true);
    expect(a.listenerCount("ready")).toBe(1);

    ctrl.setHass(makeMockHass({ connection: b.connection, callWS }));
    await flushMicrotasks();
    expect(b.subscribeMessage).toHaveBeenCalledTimes(1);
    expect(a.unsub).toHaveBeenCalledOnce();
    expect(a.listenerCount("ready")).toBe(0);
    expect(b.listenerCount("ready")).toBe(1);

    // Simulate a stray ready dispatch from connA (e.g. queued callback or missing removeEventListener).
    expect(a.addEventListener).toHaveBeenCalledTimes(1);
    const bSubCallsBefore = b.subscribeMessage.mock.calls.length;
    for (const [, staleListener] of a.addEventListener.mock.calls) staleListener();
    expect(b.subscribeMessage).toHaveBeenCalledTimes(bSubCallsBefore);

    // 2. Ready event while healthy subscribed is a no-op.
    b.emit("ready");
    expect(b.subscribeMessage).toHaveBeenCalledTimes(bSubCallsBefore);
    expect(callWS).not.toHaveBeenCalled();

    // 3. Ready event while subscribed with a prior manual refresh error triggers refresh to clear the error.
    await ctrl.refresh();
    expect(ctrl.error).toBe("manual refresh failed");
    failRefresh = false;
    b.emit("ready");
    await flushMicrotasks();
    expect(ctrl.error).toBeNull();
    expect(ctrl.data).toEqual({ supply: 77 });
    expect(b.subscribeMessage).toHaveBeenCalledTimes(bSubCallsBefore);

    // 4. Ready event while idle on a transport-less connection subscribes once subscribeMessage appears.
    const idleConn = makeConn();
    const realSub = idleConn.connection.subscribeMessage;
    idleConn.connection.subscribeMessage = undefined;
    ctrl.setHass(makePartialHass({ connection: idleConn.connection }));
    expect(idleConn.listenerCount("ready")).toBe(1);
    idleConn.connection.subscribeMessage = realSub;
    idleConn.emit("ready");
    await flushMicrotasks();
    expect(ctrl.isSubscribed).toBe(true);

    // 5. Ready event during fallback with a hung callWS tears down fallback and upgrades to subscribeMessage.
    const c = makeConn();
    c.setFailSub(true);
    const hungCall = createDeferred<{ supply: number }>();
    const hungCallWS = mockCallWS(() => hungCall.promise);
    ctrl.setHass(makeMockHass({ connection: c.connection, callWS: hungCallWS }));
    await flushMicrotasks();
    expect(hungCallWS).toHaveBeenCalledTimes(1);
    c.setFailSub(false);
    c.emit("ready");
    await flushMicrotasks();
    expect(ctrl.isSubscribed).toBe(true);
    expect(c.addEventListener).toHaveBeenCalledTimes(1);
    expect(c.removeEventListener).not.toHaveBeenCalled();
    hungCall.resolve({ supply: 1 });
    await flushMicrotasks();
    expect(ctrl.data).toEqual({ supply: 50 });

    // 6. Ready event while subscribing is ignored without interrupting the pending subscribe.
    const pendingSub = createDeferred<HassUnsubscribeFunc>();
    const pendingSubscribe = mockSubscribeMessage(() => pendingSub.promise);
    const pendingConn = makeMockConnection({ subscribeMessage: pendingSubscribe });
    ctrl.setHass(makeMockHass({ connection: pendingConn.connection }));
    expect(pendingSubscribe).toHaveBeenCalledTimes(1);
    pendingConn.emit("ready");
    expect(pendingSubscribe).toHaveBeenCalledTimes(1);
    pendingSub.resolve(() => {});
    await flushMicrotasks();
    expect(ctrl.isSubscribed).toBe(true);

    // 7. Detached callWS-only host (no connection) connects cleanly on hostConnected().
    const detachedHost = new TestHost(false);
    const wsOnly = mockCallWS(async () => ({ supply: 33 }));
    const wsCtrl = new WidgetDataController<{ supply: number }>(detachedHost, {
      ...ROOM_WS,
      getParams: () => ({ unit: "slave_2" }),
      getWatchKey: () => "",
    });
    wsCtrl.setHass({ callWS: wsOnly });
    expect(wsOnly).not.toHaveBeenCalled();
    detachedHost.isConnected = true;
    detachedHost.connect();
    await flushMicrotasks();
    expect(wsCtrl.data).toEqual({ supply: 33 });
  });

  it("handles retryCooldownMs edge cases (zero, invalid negative/NaN fallback, and expiry)", async () => {
    vi.useFakeTimers();

    // Zero cooldown sets retryAfterMs to 0 and allows immediate retry on next setHass.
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
      ...HOUSE_WS,
      getParams: () => ({}),
      getWatchKey: () => "",
      retryCooldownMs: 0,
    });
    const zeroHass = makeMockHass({ callWS: zeroCallWS });
    zeroCtrl.setHass(zeroHass);
    await flushMicrotasks();
    expect(zeroCtrl.error).toBe("boom");
    expect(zeroCtrl.retryAfterMs).toBe(0);
    zeroCtrl.setHass(zeroHass);
    await flushMicrotasks();
    expect(zeroCtrl.data).toEqual({ ok: true });

    // Negative and NaN cooldowns fall back to default 30_000 ms, and expiry re-runs _start().
    for (const invalidCooldown of [-100, Number.NaN]) {
      const badCooldownHost = new TestHost();
      const badCallWS = mockCallWS(async () => {
        throw new Error("still down");
      });
      const badCtrl = new WidgetDataController<{ ok: boolean }>(badCooldownHost, {
        ...HOUSE_WS,
        getParams: () => ({}),
        getWatchKey: () => "",
        retryCooldownMs: invalidCooldown,
      });
      const badHass = makeMockHass({ callWS: badCallWS });
      badCtrl.setHass(badHass);
      await flushMicrotasks();
      expect(badCtrl.error).toBe("still down");
      expect(badCtrl.retryAfterMs).toBe(Date.now() + 30_000);

      // Advancing past cooldown triggers a fresh fallback fetch.
      vi.advanceTimersByTime(30_000);
      badCtrl.setHass(badHass);
      expect(badCallWS).toHaveBeenCalledTimes(2);
      await flushMicrotasks();
      expect(badCtrl.loading).toBe(false);
    }
  });

  it("handles retry() races, disconnected no-op, and resetForConfig update deduplication", async () => {
    const retryHost = new TestHost();
    const subDeferreds: Deferred<HassUnsubscribeFunc>[] = [];
    const subSpy = mockSubscribeMessage(() => {
      const deferred = createDeferred<HassUnsubscribeFunc>();
      subDeferreds.push(deferred);
      return deferred.promise;
    });
    const connHandle = makeMockConnection({ subscribeMessage: subSpy });
    const getParamsSpy = vi.fn(() => ({ unit: "slave_2" }));
    const retryCtrl = new WidgetDataController<{ ok: boolean }>(retryHost, {
      ...ROOM_WS,
      getParams: getParamsSpy,
      getWatchKey: () => "",
    });
    const retryHass = makeMockHass({ connection: connHandle.connection });

    retryCtrl.setHass(retryHass);
    expect(subSpy).toHaveBeenCalledTimes(1);
    expect(connHandle.addEventListener).toHaveBeenCalledTimes(1);

    // Mid-flight retry keeps the ready listener and tears down stale late unsub.
    retryCtrl.retry();
    expect(subSpy).toHaveBeenCalledTimes(2);
    expect(connHandle.addEventListener).toHaveBeenCalledTimes(1);
    expect(connHandle.removeEventListener).not.toHaveBeenCalled();
    const staleUnsub = vi.fn();
    subDeferreds[0].resolve(staleUnsub);
    await flushMicrotasks();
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
    await flushMicrotasks();
    expect(retryCtrl.data).toEqual({ ok: true });
    retryCtrl.retry();
    await flushMicrotasks();
    expect(retryCtrl.data).toEqual({ ok: true });

    const updatesBeforeReset = retryHost.updates;
    retryCtrl.resetForConfig(true);
    expect(retryCtrl.loading).toBe(true);
    expect(retryHost.updates - updatesBeforeReset).toBe(1);

    retryCtrl.setHass(null);
    const updatesAfterNull = retryHost.updates;
    retryCtrl.setHass(null);
    expect(retryHost.updates).toBe(updatesAfterNull);
  });

  it("handles subscribe-only null errors, circular param values, and re-entrant disconnect in onData", async () => {
    // 1. Subscribe-only hass rejecting with null clears loading and surfaces fallback error label.
    const nullErrHost = new TestHost();
    const nullErrCtrl = new WidgetDataController<{ ok: boolean }>(nullErrHost, {
      ...HOUSE_WS,
      getParams: () => ({}),
      getWatchKey: () => "",
    });
    nullErrCtrl.setHass(
      makePartialHass({
        connection: {
          subscribeMessage: mockSubscribeMessage(async () => {
            throw null;
          }),
        },
      }),
    );
    await flushMicrotasks();
    expect(nullErrCtrl.error).toBe("Unknown error");
    expect(nullErrCtrl.loading).toBe(false);

    // 2. Nested object params: unequal values and circular objects do not throw and trigger resync.
    const paramHost = new TestHost();
    const paramSub = mockSubscribeMessage(async () => () => {});
    const circularA: Record<string, unknown> = {};
    circularA.self = circularA;
    const circularB: Record<string, unknown> = {};
    circularB.self = circularB;
    let dynamicParams: Record<string, unknown> = { extra: { nested: 1 } };
    const paramCtrl = new WidgetDataController<{ ok: boolean }>(paramHost, {
      ...ROOM_WS,
      getParams: () => dynamicParams,
      getWatchKey: () => "",
    });
    const paramHass = makeMockHass({ connection: { subscribeMessage: paramSub } });
    paramCtrl.setHass(paramHass);
    await flushMicrotasks();
    expect(paramCtrl.isSubscribed).toBe(true);
    dynamicParams = { extra: { nested: 2 } };
    paramCtrl.setHass(paramHass);
    expect(paramSub).toHaveBeenCalledTimes(2);
    dynamicParams = { extra: circularA };
    paramCtrl.setHass(paramHass);
    expect(paramSub).toHaveBeenCalledTimes(3);
    dynamicParams = { extra: circularB };
    paramCtrl.setHass(paramHass);
    expect(paramSub).toHaveBeenCalledTimes(4);

    // 3. Re-entrant disconnect inside onData aborts post-onData watchKey read and requestUpdate.
    const reentrantHost = new TestHost();
    const watchSpy = vi.fn(() => "w1");
    const reentrantCtrl = new WidgetDataController<{ ok: boolean }>(reentrantHost, {
      ...HOUSE_WS,
      getParams: () => ({}),
      getWatchKey: watchSpy,
      onData: () => {
        reentrantHost.disconnect();
      },
    });
    reentrantCtrl.setHass(makeMockHass({ callWS: async () => ({ ok: true }) }));
    const updatesAfterStart = reentrantHost.updates;
    await flushMicrotasks();
    expect(reentrantCtrl.data).toEqual({ ok: true });
    expect(watchSpy).not.toHaveBeenCalled();
    expect(reentrantHost.updates).toBe(updatesAfterStart);
  });
});
