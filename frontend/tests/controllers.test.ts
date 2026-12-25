import type { ReactiveController, ReactiveControllerHost } from "lit";
import { describe, expect, it, vi } from "vitest";

import { CardWidthController, type CardWidthHost } from "../src/controllers/card_width.ts";
import { EscapeController } from "../src/controllers/escape.ts";
import { IntervalController } from "../src/controllers/interval.ts";
import { WidgetDataController } from "../src/controllers/widget_data.ts";
import type { HomeAssistant } from "../src/types.ts";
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
});

describe("EscapeController", () => {
  it("listens on document only while active, ignores non-Escape and defaultPrevented events, and cleans up on disconnect", () => {
    const host = new TestHost();
    const ctrl = new EscapeController(host);
    const onEscape = vi.fn();

    expect(ctrl.active).toBe(false);
    ctrl.sync(false, onEscape);
    expect(ctrl.active).toBe(false);

    ctrl.sync(true, onEscape);
    expect(ctrl.active).toBe(true);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(onEscape).not.toHaveBeenCalled();

    const prevented = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    prevented.preventDefault();
    document.dispatchEvent(prevented);
    expect(onEscape).not.toHaveBeenCalled();

    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onEscape).toHaveBeenCalledTimes(1);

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

  it("handles missing ResizeObserver and zero clientWidth gracefully", () => {
    vi.stubGlobal("ResizeObserver", undefined);
    const root = document.createElement("div");
    root.appendChild(document.createElement("ha-card"));
    const host = {
      clientWidth: 0,
      renderRoot: root,
      addController() {},
      removeController() {},
      requestUpdate() {},
      updateComplete: Promise.resolve(true),
    } as unknown as CardWidthHost;

    const onWidth = vi.fn();
    const ctrl = new CardWidthController(host, onWidth);
    ctrl.hostConnected();
    ctrl.hostUpdated();
    ctrl.hostDisconnected();
    expect(ctrl.width).toBe(0);
    expect(onWidth).not.toHaveBeenCalled();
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
      connection: null as unknown as HomeAssistant["connection"],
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
});
