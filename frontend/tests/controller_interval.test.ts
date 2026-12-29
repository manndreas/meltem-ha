import { describe, expect, it, vi } from "vitest";

import { IntervalController, MAX_INTERVAL_MS } from "../src/controllers/interval.ts";
import { createElementHost, setDocumentVisibility, TestHost } from "./helpers/controllers.ts";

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

  it("exposes MAX_INTERVAL_MS, catches async tick/onVisible rejections, and stops on silent DOM detach", async () => {
    vi.useFakeTimers();
    expect(MAX_INTERVAL_MS).toBe(2_147_483_647);

    // Async rejections in tick and onVisible are swallowed cleanly without unhandled rejections.
    const host = new TestHost();
    const ctrl = new IntervalController(host);
    const asyncTick = vi.fn(async () => {
      throw new Error("async tick failed");
    });
    const asyncVis = vi.fn(async () => {
      throw new Error("async vis failed");
    });
    ctrl.ensure(asyncTick, 1000, { pauseWhenHidden: true, onVisible: asyncVis });
    vi.advanceTimersByTime(1000);
    document.dispatchEvent(new Event("visibilitychange"));
    await Promise.resolve();
    expect(asyncTick).toHaveBeenCalledTimes(1);
    expect(asyncVis).toHaveBeenCalledTimes(1);
    ctrl.stop();

    // Silent DOM detach (isConnected flips false without hostDisconnected) pauses timer on tick/visibility/ensure.
    const elHost = createElementHost();
    document.body.appendChild(elHost);
    const elCtrl = new IntervalController(elHost);
    const tick = vi.fn();
    const onVis = vi.fn();
    elCtrl.ensure(tick, 500, { pauseWhenHidden: true, onVisible: onVis });
    expect(elCtrl.running).toBe(true);

    Object.defineProperty(elHost, "isConnected", { configurable: true, value: false });
    vi.advanceTimersByTime(500);
    expect(tick).not.toHaveBeenCalled();
    expect(elCtrl.running).toBe(false);

    // ensure() while silently detached stores config without starting until hostConnected().
    elCtrl.ensure(tick, 500, { pauseWhenHidden: true, onVisible: onVis });
    expect(elCtrl.running).toBe(false);

    // Re-attach, then flip isConnected false before visibilitychange -> tears down cleanly.
    Object.defineProperty(elHost, "isConnected", { configurable: true, value: true });
    elCtrl.hostConnected();
    expect(elCtrl.running).toBe(true);
    Object.defineProperty(elHost, "isConnected", { configurable: true, value: false });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(onVis).not.toHaveBeenCalled();
    expect(elCtrl.running).toBe(false);
  });
});
