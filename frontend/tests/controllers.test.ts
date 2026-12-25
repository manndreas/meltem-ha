import type { ReactiveController, ReactiveControllerHost } from "lit";
import { describe, expect, it, vi } from "vitest";

import { CardWidthController, type CardWidthHost } from "../src/controllers/card_width.ts";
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

    // Missing callWS enters fallback cleanly without throwing.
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
});
