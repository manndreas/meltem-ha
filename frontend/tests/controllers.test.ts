import type { ReactiveController, ReactiveControllerHost } from "lit";
import { afterEach, describe, expect, it, vi } from "vitest";

import { IntervalController } from "../src/controllers/interval.ts";
import { WidgetDataController } from "../src/controllers/widget_data.ts";
import { WsSubscriptionController } from "../src/controllers/ws_subscription.ts";
import type { HomeAssistant } from "../src/types.ts";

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
  disconnect(): void {
    for (const c of this.controllers) c.hostDisconnected?.();
  }
}

describe("IntervalController", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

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

describe("WsSubscriptionController & WidgetDataController", () => {
  it("subscribes via subscribeMessage, hydrates cached labels, and handles disconnect races", async () => {
    const host = new TestHost();
    const received: Array<Record<string, unknown>> = [];
    const pushHold: { cb: ((payload: unknown) => void) | null } = { cb: null };
    const unsub = vi.fn(() => {
      throw new Error("already closed");
    });

    const sub = new WsSubscriptionController<Record<string, unknown>>(host, {
      subscribeType: "meltem_ventilation/subscribe_house_overview",
      fallbackType: "meltem_ventilation/house_overview",
      onData: (d) => received.push(d),
    });

    const hass: HomeAssistant = {
      connection: {
        subscribeMessage: vi.fn(async (cb) => {
          pushHold.cb = cb as (payload: unknown) => void;
          return unsub;
        }),
      },
      callWS: vi.fn(async () => ({ supply: 80 })) as unknown as HomeAssistant["callWS"],
    };

    expect(sub.sync(hass, "k1", { language: "en" })).toBe(true);
    await vi.waitFor(() => expect(sub.isSubscribed).toBe(true));
    expect(sub.sync(hass, "k1", { language: "en" })).toBe(false);

    pushHold.cb?.({ supply: 40, labels: { retry: "Retry" } });
    pushHold.cb?.({ supply: 55 });
    expect(received).toEqual([
      { supply: 40, labels: { retry: "Retry" } },
      { supply: 55, labels: { retry: "Retry" } },
    ]);

    await sub.refresh();
    expect(received[2]).toEqual({ supply: 80, labels: { retry: "Retry" } });

    host.disconnect();
    expect(unsub).toHaveBeenCalledOnce();
    expect(sub.sync(hass, "k2", { language: "de" })).toBe(false);
    host.connect();
    await vi.waitFor(() => expect(sub.isSubscribed).toBe(true));

    // Late-resolving subscribe after disconnect tears down stale subscription immediately.
    let resolveLate!: (fn: () => void) => void;
    const lateUnsub = vi.fn();
    const slowHass: HomeAssistant = {
      connection: {
        subscribeMessage: vi.fn(
          () =>
            new Promise<() => void>((resolve) => {
              resolveLate = resolve;
            }),
        ),
      },
      callWS: vi.fn(async () => ({})) as unknown as HomeAssistant["callWS"],
    };
    sub.sync(slowHass, "k3", { language: "en" });
    host.disconnect();
    resolveLate(lateUnsub);
    await Promise.resolve();
    await Promise.resolve();
    expect(lateUnsub).toHaveBeenCalledOnce();

    sub.sync(null, "", {});
    expect(sub.isSubscribed).toBe(false);
    await sub.refresh();

    // Missing callWS enters fallback cleanly without throwing.
    host.connect();
    sub.sync({} as HomeAssistant, "k4", {});
    await Promise.resolve();
    expect(sub.sync({} as HomeAssistant, "k4", {})).toBe(false);

    // Sync while fallback callWS is in-flight is deduplicated.
    let resolveInflight!: (v: unknown) => void;
    const inflightHass: HomeAssistant = {
      callWS: vi.fn(
        () =>
          new Promise((resolve) => {
            resolveInflight = resolve;
          }),
      ) as unknown as HomeAssistant["callWS"],
    };
    expect(sub.sync(inflightHass, "k5", {})).toBe(true);
    expect(sub.sync(inflightHass, "k5", {})).toBe(false);
    resolveInflight({ ok: true });
    await Promise.resolve();
  });

  it("handles fallback callWS, errors, cooldown bypass, subscribed hooks, and config reset", async () => {
    const host = new TestHost();
    let failNext = true;
    let lang = "en";
    const hass: HomeAssistant = {
      connection: {
        subscribeMessage: vi.fn(async () => {
          throw new Error("no sub");
        }),
      },
      callWS: vi.fn(async () => {
        if (failNext) throw { message: "Gateway busy" };
        return {
          found: true,
          server_now_utc: "2026-12-22T20:00:00Z",
          supply: 35,
        };
      }) as unknown as HomeAssistant["callWS"],
    };

    let watch = "a";
    const onData = vi.fn();
    const onWatchChange = vi.fn();
    const onSubscribedHass = vi.fn();
    const onFallbackHass = vi.fn(() => false);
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
      onWatchChange,
      onSubscribedHass,
      onFallbackHass,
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
    ctrl.setHass(hass);
    expect(onWatchChange).not.toHaveBeenCalled();

    // Force-refresh in fallback mode with unchanged params runs refresh immediately.
    ctrl.sync(true);
    await Promise.resolve();

    // Fallback refresh error handling
    failNext = true;
    await ctrl.refresh();
    expect(ctrl.error).toBe("Gateway busy");

    // Watch change triggers fallback refresh unless onFallbackHass handles it.
    failNext = false;
    watch = "b";
    ctrl.setHass(hass);
    expect(onWatchChange).toHaveBeenCalledOnce();
    onFallbackHass.mockReturnValueOnce(true);
    watch = "c";
    ctrl.setHass(hass);
    expect(onWatchChange).toHaveBeenCalledOnce();

    // Re-sync on config change and disconnect/reconnect lifecycle.
    ctrl.resetForConfig(false, true);
    host.disconnect();
    host.connect();

    // Live subscribed hass invokes onSubscribedHass and ignores stale error/non-fallback refresh.
    const liveHass: HomeAssistant = {
      connection: {
        subscribeMessage: vi.fn(async (cb) => {
          (cb as (p: unknown) => void)({ found: true, server_now_utc: "bad-date", supply: 42 });
          (cb as (p: unknown) => void)({ found: true, supply: 44 });
          return () => {};
        }),
      },
      callWS: vi.fn(async () => {
        throw new Error("live refresh fail");
      }) as unknown as HomeAssistant["callWS"],
    };
    ctrl.setHass(liveHass);
    await vi.waitFor(() => expect(ctrl.isSubscribed).toBe(true));
    ctrl.setHass(liveHass);
    expect(onSubscribedHass).toHaveBeenCalled();
    await ctrl.refresh();
    expect(ctrl.error).toBe("live refresh fail");

    // Fallback without onFallbackHass exercises default watch-key path.
    const simpleHost = new TestHost();
    const simpleCtrl = new WidgetDataController<string>(simpleHost, {
      subscribeType: "meltem_ventilation/subscribe_house_overview",
      fallbackType: "meltem_ventilation/house_overview",
      getParams: () => ({}),
      getWatchKey: () => watch,
    });
    const simpleHass: HomeAssistant = {
      callWS: vi.fn(async () => "ok") as unknown as HomeAssistant["callWS"],
    };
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

  it("reports subscribe errors when callWS is missing and re-syncs immediately on connection ready", async () => {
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

    // Connection "ready" event clears retry cooldown and immediately re-subscribes.
    for (const fn of listeners.get("ready") ?? []) fn();
    await vi.waitFor(() => expect(ctrl.data).toEqual({ ok: true }));
    expect(ctrl.isSubscribed).toBe(true);

    // Disconnect swallows rejected unsub promises cleanly.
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
    const hass: HomeAssistant = {
      locale: { language: "de-DE" },
      connection: {
        subscribeMessage: vi.fn(async (cb) => {
          pushHold.cb = cb as (payload: unknown) => void;
          return () => {};
        }),
      },
      callWS: vi.fn(async () => ({ ok: true })) as unknown as HomeAssistant["callWS"],
    };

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

    // Non-primitive nested param or different key count falls back to JSON.stringify cleanly.
    params = { unit: "slave_2", language: "de", extra: { nested: 1 } };
    ctrl.setHass(hass);
    expect(stringifySpy).toHaveBeenCalled();
    params = { unit: "slave_2" };
    ctrl.setHass(hass);
    params = { other: "slave_2" };
    ctrl.setHass(hass);
    stringifySpy.mockRestore();

    // Localized German fallback error when error payload is empty.
    const errHost = new TestHost();
    const errHass: HomeAssistant = {
      locale: { language: "de" },
      callWS: vi.fn(async () => {
        throw null;
      }) as unknown as HomeAssistant["callWS"],
    };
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
    cooldownSpy.mockRestore();
  });
});
