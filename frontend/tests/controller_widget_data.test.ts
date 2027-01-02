import { describe, expect, it, vi } from "vitest";

import { WidgetDataController } from "../src/controllers/widget_data.ts";
import type { HassUnsubscribeFunc, HassWebSocketMessage, HomeAssistant } from "../src/types.ts";
import { createElementHost, TestHost } from "./helpers/controllers.ts";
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

    // Connecting attaches ready + disconnected listeners once and starts loading once.
    ctrl.hostConnected();
    expect(connHandle.addEventListener).toHaveBeenCalledTimes(2);
    expect(connHandle.removeEventListener).not.toHaveBeenCalled();
    expect(connHandle.listenerCount("ready")).toBe(1);
    expect(connHandle.listenerCount("disconnected")).toBe(1);
    expect(ctrl.loading).toBe(true);
    const updatesAfterStart = detachedEl.updates;

    // 2. Repeated HA state ticks during initial load must not trigger extra requestUpdate() calls.
    ctrl.setHass(hass);
    ctrl.setHass(hass);
    expect(detachedEl.updates).toBe(updatesAfterStart);
    expect(connHandle.addEventListener).toHaveBeenCalledTimes(2);
    expect(connHandle.removeEventListener).not.toHaveBeenCalled();

    const firstUnsub = vi.fn();
    subDeferreds[0].resolve(firstUnsub);
    await flushMicrotasks();
    expect(ctrl.isSubscribed).toBe(true);

    // 3. Re-subscribing on the same connection (param change) must not detach/re-attach listeners.
    unit = "slave_3";
    ctrl.setHass(hass);
    expect(firstUnsub).toHaveBeenCalledOnce();
    expect(subscribeSpy).toHaveBeenCalledTimes(2);
    expect(connHandle.addEventListener).toHaveBeenCalledTimes(2);
    expect(connHandle.removeEventListener).not.toHaveBeenCalled();

    ctrl.hostDisconnected();
    expect(connHandle.removeEventListener).toHaveBeenCalledTimes(2);
    expect(connHandle.listenerCount("ready")).toBe(0);
    expect(connHandle.listenerCount("disconnected")).toBe(0);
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

    // 1. Swapping HassConnection removes old listeners and ignores any stale callback from old conn.
    ctrl.setHass(makeMockHass({ connection: a.connection, callWS }));
    await flushMicrotasks();
    expect(ctrl.isSubscribed).toBe(true);
    expect(a.listenerCount("ready")).toBe(1);
    expect(a.listenerCount("disconnected")).toBe(1);

    ctrl.setHass(makeMockHass({ connection: b.connection, callWS }));
    await flushMicrotasks();
    expect(b.subscribeMessage).toHaveBeenCalledTimes(1);
    expect(a.unsub).toHaveBeenCalledOnce();
    expect(a.listenerCount("ready")).toBe(0);
    expect(a.listenerCount("disconnected")).toBe(0);
    expect(b.listenerCount("ready")).toBe(1);
    expect(b.listenerCount("disconnected")).toBe(1);

    // Simulate stray ready/disconnected dispatches from connA (e.g. queued callbacks or missing removeEventListener).
    expect(a.addEventListener).toHaveBeenCalledTimes(2);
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
    expect(c.addEventListener).toHaveBeenCalledTimes(2);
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
    expect(connHandle.addEventListener).toHaveBeenCalledTimes(2);

    // Mid-flight retry keeps connection listeners and tears down stale late unsub.
    retryCtrl.retry();
    expect(subSpy).toHaveBeenCalledTimes(2);
    expect(connHandle.addEventListener).toHaveBeenCalledTimes(2);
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

  it("re-syncs on admin role changes, guards re-entrant teardown generations, and deduplicates boundary refreshes", async () => {
    vi.useFakeTimers();
    try {
      // 1. Admin permission change triggers requestUpdate and refreshes cleanly.
      const adminHost = new TestHost();
      const adminSub = mockSubscribeMessage(async () => () => {});
      const adminCallWS = mockCallWS(async () => ({ ok: true }));
      const adminCtrl = new WidgetDataController<{ ok: boolean }>(adminHost, {
        ...HOUSE_WS,
        getParams: () => ({ language: "en" }),
        getWatchKey: () => "",
      });
      const sharedConn = { subscribeMessage: adminSub };
      adminCtrl.setHass(
        makeMockHass({ connection: sharedConn, callWS: adminCallWS, user: { is_admin: false } }),
      );
      await flushMicrotasks();
      expect(adminSub).toHaveBeenCalledTimes(1);
      expect(adminCallWS).not.toHaveBeenCalled();

      const updatesBeforeAdmin = adminHost.updates;
      adminCtrl.setHass(
        makeMockHass({ connection: sharedConn, callWS: adminCallWS, user: { is_admin: true } }),
      );
      await flushMicrotasks();
      expect(adminHost.updates).toBeGreaterThan(updatesBeforeAdmin);
      expect(adminCallWS).toHaveBeenCalledTimes(1);

      // Same admin state does not trigger redundant refresh.
      adminCtrl.setHass(
        makeMockHass({ connection: sharedConn, callWS: adminCallWS, user: { is_admin: true } }),
      );
      expect(adminCallWS).toHaveBeenCalledTimes(1);

      // Admin change in fallback mode also refreshes cleanly.
      const fbHost = new TestHost();
      const fbCallWS = mockCallWS(async () => ({ ok: true }));
      const fbCtrl = new WidgetDataController<{ ok: boolean }>(fbHost, {
        ...HOUSE_WS,
        getParams: () => ({ language: "en" }),
        getWatchKey: () => "w1",
      });
      fbCtrl.setHass(makeMockHass({ callWS: fbCallWS, user: { is_admin: true } }));
      await flushMicrotasks();
      expect(fbCallWS).toHaveBeenCalledTimes(1);
      fbCtrl.setHass(makeMockHass({ callWS: fbCallWS, user: { is_admin: false } }));
      await flushMicrotasks();
      expect(fbCallWS).toHaveBeenCalledTimes(2);

      // 2. Re-entrant unsub() bumping _gen inside _teardown() aborts stale _start() / ready reconnect.
      const genHost = new TestHost();
      let reenterOnUnsub = false;
      const genSub = mockSubscribeMessage(async () => () => {
        if (reenterOnUnsub) {
          reenterOnUnsub = false;
          genHost.disconnect();
        }
      });
      const genConn = makeMockConnection({ subscribeMessage: genSub });
      let unitParam = "slave_2";
      const genCtrl = new WidgetDataController<{ ok: boolean }>(genHost, {
        ...ROOM_WS,
        getParams: () => ({ unit: unitParam }),
        getWatchKey: () => "",
      });
      genCtrl.setHass(makeMockHass({ connection: genConn.connection }));
      await flushMicrotasks();
      expect(genCtrl.isSubscribed).toBe(true);

      reenterOnUnsub = true;
      unitParam = "slave_3";
      genCtrl.setHass(makeMockHass({ connection: genConn.connection }));
      expect(genCtrl.isSubscribed).toBe(false);
      expect(genSub).toHaveBeenCalledTimes(1);

      // Re-entrant unsub during ready reconnect also aborts cleanly.
      genHost.connect();
      genCtrl.setHass(makeMockHass({ connection: genConn.connection }));
      await flushMicrotasks();
      expect(genSub).toHaveBeenCalledTimes(2);
      reenterOnUnsub = true;
      genConn.emit("ready");
      expect(genSub).toHaveBeenCalledTimes(2);

      // 3. refreshIfBoundaryExpired() deduplicates within cooldown, dispatches on key change / expiry, and respects error cooldown.
      const bHost = new TestHost();
      let shouldFailBoundary = false;
      const bCallWS = mockCallWS(async () => {
        if (shouldFailBoundary) throw { code: "timeout" };
        return { ok: true };
      });
      const bCtrl = new WidgetDataController<{ ok: boolean }>(bHost, {
        ...HOUSE_WS,
        getParams: () => ({ language: "de" }),
        getWatchKey: () => "w1",
        retryCooldownMs: 30_000,
      });
      expect(bCtrl.refreshIfBoundaryExpired("2026-12-29")).toBe(false);
      bCtrl.setHass(makeMockHass({ callWS: bCallWS }));
      await flushMicrotasks();
      expect(bCallWS).toHaveBeenCalledTimes(1);

      expect(bCtrl.refreshIfBoundaryExpired("2026-12-29", 5_000)).toBe(true);
      await flushMicrotasks();
      expect(bCallWS).toHaveBeenCalledTimes(2);

      // Same boundary key inside cooldown is deduplicated.
      expect(bCtrl.refreshIfBoundaryExpired("2026-12-29", 5_000)).toBe(false);
      // Different boundary key dispatches immediately.
      expect(bCtrl.refreshIfBoundaryExpired("2026-12-30", Number.NaN)).toBe(true);
      await flushMicrotasks();
      expect(bCallWS).toHaveBeenCalledTimes(3);

      // Advancing past cooldown allows same boundary key again.
      vi.advanceTimersByTime(60_001);
      expect(bCtrl.refreshIfBoundaryExpired("2026-12-30")).toBe(true);
      await flushMicrotasks();
      expect(bCallWS).toHaveBeenCalledTimes(4);

      // Error cooldown suppresses boundary refreshes and localizes error using param language ("de").
      shouldFailBoundary = true;
      await bCtrl.refresh();
      expect(bCtrl.error).toBe("Zeitüberschreitung der Anfrage");
      expect(bCtrl.refreshIfBoundaryExpired("2026-12-31")).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("recovers subscriptions after disconnected -> ready transitions without double-subscribing", async () => {
    const host = new TestHost();
    let generation = 0;
    const unsubs: Array<ReturnType<typeof vi.fn>> = [];
    const callbacks: Array<(payload: unknown) => void> = [];
    let failNextSub = false;

    const subscribeMessage = mockSubscribeMessage(async (cb) => {
      if (failNextSub) {
        throw new Error("unknown_command");
      }
      generation += 1;
      const unsub = vi.fn();
      unsubs.push(unsub);
      callbacks.push(cb);
      cb({ supply: 20 + generation * 10 });
      return unsub;
    });
    const connHandle = makeMockConnection({ subscribeMessage });
    const callWS = mockCallWS(async () => ({ supply: 99 }));
    const hass = makeMockHass({ connection: connHandle.connection, callWS });

    const ctrl = new WidgetDataController<{ supply: number }>(host, {
      ...ROOM_WS,
      getParams: () => ({ unit: "slave_2" }),
      getWatchKey: () => "",
    });

    // 1. Healthy subscribed card receives initial push.
    ctrl.setHass(hass);
    await flushMicrotasks();
    expect(ctrl.isSubscribed).toBe(true);
    expect(ctrl.data).toEqual({ supply: 30 });
    expect(subscribeMessage).toHaveBeenCalledTimes(1);

    // 2. HA restarts: disconnected keeps cached data visible, then ready tears down old sub and re-subscribes once.
    connHandle.emit("disconnected");
    connHandle.emit("disconnected");
    expect(ctrl.data).toEqual({ supply: 30 });
    expect(unsubs[0]).not.toHaveBeenCalled();

    connHandle.emit("ready");
    await flushMicrotasks();
    expect(unsubs[0]).toHaveBeenCalledOnce();
    expect(subscribeMessage).toHaveBeenCalledTimes(2);
    expect(ctrl.isSubscribed).toBe(true);
    expect(ctrl.data).toEqual({ supply: 40 });
    expect(connHandle.addEventListener).toHaveBeenCalledTimes(2);

    // Stale push on the superseded callback is ignored.
    callbacks[0]({ supply: 111 });
    expect(ctrl.data).toEqual({ supply: 40 });

    // A duplicate ready event without an intervening disconnect does NOT double-subscribe.
    connHandle.emit("ready");
    await flushMicrotasks();
    expect(subscribeMessage).toHaveBeenCalledTimes(2);
    expect(unsubs[1]).not.toHaveBeenCalled();

    // 3. Reconnect while integration is still booting fails subscribe -> falls back -> next ready recovers cleanly.
    failNextSub = true;
    connHandle.emit("disconnected");
    connHandle.emit("ready");
    await flushMicrotasks();
    expect(unsubs[1]).toHaveBeenCalledOnce();
    expect(subscribeMessage).toHaveBeenCalledTimes(3);
    expect(ctrl.isSubscribed).toBe(false);
    expect(ctrl.data).toEqual({ supply: 99 });

    failNextSub = false;
    connHandle.emit("ready");
    await flushMicrotasks();
    expect(subscribeMessage).toHaveBeenCalledTimes(4);
    expect(ctrl.isSubscribed).toBe(true);
    expect(ctrl.data).toEqual({ supply: 50 });

    // 4. Disconnecting while a subscribeMessage promise is still hung recovers cleanly on ready without leaks.
    const hungHost = new TestHost();
    const hungDeferred = createDeferred<HassUnsubscribeFunc>();
    const lateUnsub = vi.fn();
    let hungAttempt = 0;
    const hungSub = mockSubscribeMessage((cb) => {
      hungAttempt += 1;
      if (hungAttempt === 1) {
        return hungDeferred.promise;
      }
      cb({ supply: 75 });
      return Promise.resolve(vi.fn());
    });
    const hungConn = makeMockConnection({ subscribeMessage: hungSub });
    const hungCtrl = new WidgetDataController<{ supply: number }>(hungHost, {
      ...ROOM_WS,
      getParams: () => ({ unit: "slave_2" }),
      getWatchKey: () => "",
    });
    hungCtrl.setHass(makeMockHass({ connection: hungConn.connection }));
    expect(hungSub).toHaveBeenCalledTimes(1);

    hungConn.emit("disconnected");
    hungConn.emit("ready");
    await flushMicrotasks();
    expect(hungSub).toHaveBeenCalledTimes(2);
    expect(hungCtrl.isSubscribed).toBe(true);
    expect(hungCtrl.data).toEqual({ supply: 75 });

    // Late resolution of the pre-disconnect hung promise is immediately unsubscribed.
    hungDeferred.resolve(lateUnsub);
    await flushMicrotasks();
    expect(lateUnsub).toHaveBeenCalledOnce();

    // 5. Re-entrant disconnect inside old unsub during disconnected -> ready aborts cleanly.
    const reentHost = new TestHost();
    let triggerDisconnect = false;
    const reentSub = mockSubscribeMessage(async (cb) => {
      cb({ supply: 60 });
      return () => {
        if (triggerDisconnect) {
          triggerDisconnect = false;
          reentHost.disconnect();
        }
      };
    });
    const reentConn = makeMockConnection({ subscribeMessage: reentSub });
    const reentCtrl = new WidgetDataController<{ supply: number }>(reentHost, {
      ...ROOM_WS,
      getParams: () => ({ unit: "slave_2" }),
      getWatchKey: () => "",
    });
    reentCtrl.setHass(makeMockHass({ connection: reentConn.connection }));
    await flushMicrotasks();
    expect(reentSub).toHaveBeenCalledTimes(1);

    triggerDisconnect = true;
    reentConn.emit("disconnected");
    reentConn.emit("ready");
    await flushMicrotasks();
    expect(reentSub).toHaveBeenCalledTimes(1);
    expect(reentCtrl.isSubscribed).toBe(false);
  });
});
