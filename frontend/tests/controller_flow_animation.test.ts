import { describe, expect, it, vi } from "vitest";

import {
  createDashFlowTrack,
  FAN_SPIN_TRACK,
  FlowAnimationController,
  type FlowAnimationHost,
} from "../src/controllers/flow_animation.ts";
import {
  FAN_BASE_DURATION_MS,
  FLOW_BASE_DURATION_MS,
  fanPlaybackRate,
  flowPlaybackRate,
  MAX_SAFE_FAN_RATE,
} from "../src/shared/flow_motion.ts";
import { createElementHost } from "./helpers/controllers.ts";

interface MockWaapiAnimation {
  playbackRate: number;
  paused: boolean;
  cancelled: boolean;
  rateHistory: number[];
  updatePlaybackRate?: (rate: number) => void;
  pause: ReturnType<typeof vi.fn<() => void>>;
  play: ReturnType<typeof vi.fn<() => void>>;
  cancel: ReturnType<typeof vi.fn<() => void>>;
}

function attachMockAnimate(
  el: Element,
  options: { readonly includeUpdatePlaybackRate?: boolean } = {},
): {
  readonly calls: Array<{
    readonly keyframes: Keyframe[] | PropertyIndexedKeyframes | null;
    readonly timing: number | KeyframeAnimationOptions | undefined;
    readonly anim: MockWaapiAnimation;
  }>;
} {
  const calls: Array<{
    readonly keyframes: Keyframe[] | PropertyIndexedKeyframes | null;
    readonly timing: number | KeyframeAnimationOptions | undefined;
    readonly anim: MockWaapiAnimation;
  }> = [];

  const includeUpdate = options.includeUpdatePlaybackRate ?? true;

  Object.defineProperty(el, "animate", {
    configurable: true,
    value: (
      keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
      timing?: number | KeyframeAnimationOptions,
    ): Animation => {
      const rateHistory: number[] = [];
      const anim: MockWaapiAnimation = {
        playbackRate: 1,
        paused: false,
        cancelled: false,
        rateHistory,
        pause: vi.fn(() => {
          anim.paused = true;
        }),
        play: vi.fn(() => {
          anim.paused = false;
        }),
        cancel: vi.fn(() => {
          anim.cancelled = true;
        }),
      };
      if (includeUpdate) {
        anim.updatePlaybackRate = vi.fn((rate: number) => {
          anim.playbackRate = rate;
          rateHistory.push(rate);
        });
      }
      calls.push({ keyframes, timing, anim });
      return anim as unknown as Animation;
    },
  });

  return { calls };
}

interface MockMediaQueryHarness {
  readonly mql: MediaQueryList;
  readonly emit: (matches: boolean) => void;
  readonly listenerCount: () => number;
}

function installMockReducedMotion(
  initialMatches: boolean,
  mode: "modern" | "legacy" = "modern",
): MockMediaQueryHarness {
  let matches = initialMatches;
  const listeners = new Set<(ev: MediaQueryListEvent) => void>();

  const mql = {
    media: "(prefers-reduced-motion: reduce)",
    get matches() {
      return matches;
    },
    onchange: null,
    dispatchEvent: () => true,
    addEventListener:
      mode === "modern"
        ? vi.fn((_type: string, cb: (ev: MediaQueryListEvent) => void) => {
            listeners.add(cb);
          })
        : undefined,
    removeEventListener:
      mode === "modern"
        ? vi.fn((_type: string, cb: (ev: MediaQueryListEvent) => void) => {
            listeners.delete(cb);
          })
        : undefined,
    addListener:
      mode === "legacy"
        ? vi.fn((cb: (ev: MediaQueryListEvent) => void) => {
            listeners.add(cb);
          })
        : undefined,
    removeListener:
      mode === "legacy"
        ? vi.fn((cb: (ev: MediaQueryListEvent) => void) => {
            listeners.delete(cb);
          })
        : undefined,
  } as unknown as MediaQueryList;

  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => mql),
  );

  return {
    mql,
    listenerCount: () => listeners.size,
    emit: (next: boolean) => {
      matches = next;
      const ev = { matches: next, media: mql.media } as MediaQueryListEvent;
      for (const cb of Array.from(listeners)) {
        cb(ev);
      }
    },
  };
}

interface MockRafHarness {
  readonly pendingCount: () => number;
  readonly stepTo: (nowMs: number) => void;
  readonly setNow: (nowMs: number) => void;
}

function installMockRaf(initialNowMs = 1000): MockRafHarness {
  let nowMs = initialNowMs;
  let nextId = 1;
  const callbacks = new Map<number, FrameRequestCallback>();

  vi.spyOn(performance, "now").mockImplementation(() => nowMs);
  vi.stubGlobal(
    "requestAnimationFrame",
    vi.fn((cb: FrameRequestCallback) => {
      const id = nextId++;
      callbacks.set(id, cb);
      return id;
    }),
  );
  vi.stubGlobal(
    "cancelAnimationFrame",
    vi.fn((id: number) => {
      callbacks.delete(id);
    }),
  );

  return {
    pendingCount: () => callbacks.size,
    setNow: (nextNow: number) => {
      nowMs = nextNow;
    },
    stepTo: (nextNow: number) => {
      nowMs = nextNow;
      const batch = Array.from(callbacks.entries());
      callbacks.clear();
      for (const [, cb] of batch) {
        cb(nowMs);
      }
    },
  };
}

describe("flow_motion helpers", () => {
  it("maps airflow to WCAG-safe fan rates, continuous flow rates, and legacy quantized durations", () => {
    // 4-blade fan at 4000ms / 2.5 = 1600ms/rev = 2.5 Hz (< 3 Hz WCAG 2.3.1 threshold).
    expect(FAN_BASE_DURATION_MS).toBe(4000);
    expect(FLOW_BASE_DURATION_MS).toBe(2400);
    expect(MAX_SAFE_FAN_RATE).toBe(2.5);
    expect(4 / (FAN_BASE_DURATION_MS / 1000 / MAX_SAFE_FAN_RATE)).toBeLessThan(3);

    // Non-positive, null, undefined, and non-finite inputs yield 0.
    for (const bad of [null, undefined, 0, -10, Number.NaN, Number.POSITIVE_INFINITY] as const) {
      expect(fanPlaybackRate(bad, 100)).toBe(0);
      expect(flowPlaybackRate(bad, 100)).toBe(0);
    }

    // Monotonic scaling and strict MAX_SAFE_FAN_RATE cap even above nominal maxAirflow.
    const lowFan = fanPlaybackRate(10, 100);
    const midFan = fanPlaybackRate(50, 100);
    const maxFan = fanPlaybackRate(100, 100);
    const overFan = fanPlaybackRate(150, 100);
    expect(lowFan).toBeGreaterThan(0);
    expect(midFan).toBeGreaterThan(lowFan);
    expect(maxFan).toBe(MAX_SAFE_FAN_RATE);
    expect(overFan).toBe(MAX_SAFE_FAN_RATE);

    // Invalid maxAirflow falls back to 100 m³/h cleanly.
    expect(fanPlaybackRate(50, 0)).toBeCloseTo(midFan, 6);
    expect(fanPlaybackRate(50, Number.NaN)).toBeCloseTo(midFan, 6);
    expect(flowPlaybackRate(50, 0)).toBeCloseTo(flowPlaybackRate(50, 100), 6);
    expect(flowPlaybackRate(100, 100)).toBe(2.5);
    expect(flowPlaybackRate(200, 100)).toBe(2.5);

    // Default maxAirflow parameter remains intact.
    expect(fanPlaybackRate(100)).toBe(MAX_SAFE_FAN_RATE);
    expect(flowPlaybackRate(100)).toBe(2.5);
  });
});

describe("FlowAnimationController", () => {
  it("attaches WAAPI tracks, smoothly ramps playback rate over 1.2s ease-out, and cancels on decelerate to 0", () => {
    installMockReducedMotion(false);
    const raf = installMockRaf(1000);
    const host = createElementHost();
    const rotor = document.createElement("span");
    host.appendChild(rotor);
    document.body.appendChild(host);

    const mock = attachMockAnimate(rotor);
    const ctrl = new FlowAnimationController(host);
    expect(host.controllers).toEqual([ctrl]);
    // Idempotent hostConnected() attaches the reduced-motion listener once.
    ctrl.hostConnected();
    ctrl.hostConnected();

    // Null/undefined element is a safe no-op; syncFan caps strictly at MAX_SAFE_FAN_RATE.
    ctrl.sync(null, 1, FAN_SPIN_TRACK);
    ctrl.syncFan(rotor, 5);
    expect(ctrl.size).toBe(1);
    expect(rotor.getAttribute("data-mv-rate")).toBe("2.5");
    expect(mock.calls).toHaveLength(1);
    expect(mock.calls[0].timing).toEqual({
      duration: FAN_BASE_DURATION_MS,
      iterations: Number.POSITIVE_INFINITY,
      easing: "linear",
    });
    expect(mock.calls[0].anim.playbackRate).toBe(2.5);
    expect(raf.pendingCount()).toBe(0);

    // Identical target rate does not schedule a redundant ramp.
    ctrl.syncFan(rotor, 2.5);
    expect(raf.pendingCount()).toBe(0);

    // Speed change schedules cubic ease-out ramp over 1200ms without recreating the Animation;
    // a second concurrently ramping element reuses the scheduled rAF frame.
    const second = document.createElement("span");
    host.appendChild(second);
    const secondMock = attachMockAnimate(second);
    ctrl.sync(second, 1.0, {
      keyframes: [{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }],
      durationMs: 2000,
    });
    expect(secondMock.calls[0].timing).toMatchObject({ easing: "linear" });
    ctrl.syncFan(rotor, 1.0);
    ctrl.sync(second, 2.0, {
      keyframes: [{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }],
      durationMs: 2000,
    });
    expect(rotor.getAttribute("data-mv-rate")).toBe("1");
    expect(mock.calls).toHaveLength(1);
    expect(raf.pendingCount()).toBe(1);
    ctrl.untrack(second);

    // Halfway through 1200ms (t = 0.5 -> eased = 0.875 -> 2.5 + (1.0 - 2.5) * 0.875 = 1.1875).
    raf.stepTo(1600);
    expect(mock.calls[0].anim.playbackRate).toBeCloseTo(1.1875, 4);
    expect(raf.pendingCount()).toBe(1);

    // Ramp finishes cleanly at 2200ms and stops the rAF loop.
    raf.stepTo(2200);
    expect(mock.calls[0].anim.playbackRate).toBe(1.0);
    expect(raf.pendingCount()).toBe(0);

    // Decelerating to 0 coasts smoothly and calls anim.cancel() once stopped.
    ctrl.syncFan(rotor, 0);
    expect(rotor.getAttribute("data-mv-rate")).toBe("0");
    expect(raf.pendingCount()).toBe(1);
    raf.stepTo(2800);
    expect(mock.calls[0].anim.cancelled).toBe(false);
    expect(mock.calls[0].anim.playbackRate).toBeCloseTo(0.125, 4);

    raf.stepTo(3400);
    expect(mock.calls[0].anim.cancel).toHaveBeenCalledOnce();
    expect(raf.pendingCount()).toBe(0);

    // Restarting from 0 creates a fresh animation and ramps up smoothly to the new target.
    ctrl.syncFan(rotor, 1.5);
    expect(mock.calls).toHaveLength(2);
    expect(mock.calls[1].anim.playbackRate).toBeCloseTo(0.05, 4);
    raf.stepTo(4600);
    expect(mock.calls[1].anim.playbackRate).toBe(1.5);
    expect(raf.pendingCount()).toBe(0);

    // Switching duration recreates the WAAPI animation cleanly while preserving motion.
    ctrl.sync(rotor, 1.5, createDashFlowTrack(22, 1800));
    expect(mock.calls[1].anim.cancel).toHaveBeenCalledOnce();
    expect(mock.calls).toHaveLength(3);
    expect(mock.calls[2].keyframes).toEqual([{ strokeDashoffset: 22 }, { strokeDashoffset: 0 }]);

    ctrl.hostDisconnected();
    expect(mock.calls[2].anim.cancel).toHaveBeenCalledOnce();
    expect(ctrl.size).toBe(0);
  });

  it("supports fallback playbackRate assignment when updatePlaybackRate is absent and instant 0ms ramps", () => {
    installMockReducedMotion(false);
    installMockRaf(500);
    const host = createElementHost();
    const duct = document.createElement("path");
    host.appendChild(duct);
    document.body.appendChild(host);

    const mock = attachMockAnimate(duct, { includeUpdatePlaybackRate: false });
    const ctrl = new FlowAnimationController(host, { rampDurationMs: 0 });
    ctrl.hostConnected();

    const track = createDashFlowTrack(18);
    ctrl.sync(duct, 1.2, track);
    expect(mock.calls[0].anim.playbackRate).toBe(1.2);

    // Instant ramp updates playbackRate directly and cancels immediately at 0.
    ctrl.sync(duct, 2.0, track);
    expect(mock.calls[0].anim.playbackRate).toBe(2.0);
    ctrl.sync(duct, 0, track);
    expect(mock.calls[0].anim.cancel).toHaveBeenCalledOnce();

    // Restarting from 0 with 0ms ramp jumps directly to the target rate.
    ctrl.sync(duct, 0.8, track);
    expect(mock.calls).toHaveLength(2);
    expect(mock.calls[1].anim.playbackRate).toBe(0.8);

    ctrl.hostDisconnected();
  });

  it("cancels immediately on live prefers-reduced-motion toggle (modern & legacy MediaQueryList) and restarts when disabled", () => {
    const mq = installMockReducedMotion(false, "modern");
    const raf = installMockRaf(1000);
    const host = createElementHost();
    const rotor = document.createElement("span");
    host.appendChild(rotor);
    document.body.appendChild(host);

    const mock = attachMockAnimate(rotor);
    const ctrl = new FlowAnimationController(host);
    ctrl.hostConnected();
    expect(ctrl.reducedMotion).toBe(false);
    expect(mq.listenerCount()).toBe(1);

    ctrl.syncFan(rotor, 1.8);
    ctrl.syncFan(rotor, 0.9);
    expect(raf.pendingCount()).toBe(1);

    // Toggling reduced motion ON immediately cancels both rAF loop and WAAPI animation.
    mq.emit(true);
    expect(ctrl.reducedMotion).toBe(true);
    expect(raf.pendingCount()).toBe(0);
    expect(mock.calls[0].anim.cancel).toHaveBeenCalledOnce();
    expect(rotor.getAttribute("data-mv-rate")).toBe("0");

    // Unpausing while reduced motion is active remains static; stopped and disconnected entries stay clean on resume.
    const orphan = document.createElement("span");
    const idle = document.createElement("span");
    host.append(orphan, idle);
    attachMockAnimate(orphan);
    const idleMock = attachMockAnimate(idle);
    ctrl.syncFan(orphan, 1.0);
    ctrl.syncFan(idle, 0);
    orphan.remove();
    ctrl.setPaused(true);
    ctrl.setPaused(false);
    expect(mock.calls).toHaveLength(1);

    // Updates while reduced motion is active remember targetRate without starting animations.
    ctrl.syncFan(rotor, 1.4);
    expect(mock.calls).toHaveLength(1);
    expect(rotor.getAttribute("data-mv-rate")).toBe("0");

    // Disabling reduced motion restarts the remembered target rate, leaves 0-rate elements idle, and prunes orphans.
    mq.emit(false);
    expect(ctrl.reducedMotion).toBe(false);
    expect(ctrl.size).toBe(2);
    expect(idleMock.calls).toHaveLength(0);
    expect(mock.calls).toHaveLength(2);
    expect(mock.calls[1].anim.playbackRate).toBe(1.4);
    expect(rotor.getAttribute("data-mv-rate")).toBe("1.4");

    ctrl.hostDisconnected();
    expect(mq.listenerCount()).toBe(0);

    // Legacy MediaQueryList (`addListener` / `removeListener`) works identically.
    const legacyMq = installMockReducedMotion(true, "legacy");
    const legacyCtrl = new FlowAnimationController(host);
    legacyCtrl.hostConnected();
    expect(legacyCtrl.reducedMotion).toBe(true);
    expect(legacyMq.listenerCount()).toBe(1);
    legacyCtrl.syncFan(rotor, 1.2);
    expect(mock.calls).toHaveLength(2);
    legacyMq.emit(false);
    expect(mock.calls).toHaveLength(3);
    expect(mock.calls[2].anim.playbackRate).toBe(1.2);
    legacyCtrl.hostDisconnected();
    expect(legacyMq.listenerCount()).toBe(0);
  });

  it("pauses and resumes animations and mid-flight ramps via setPaused(), and prunes disconnected or untracked nodes", () => {
    installMockReducedMotion(false);
    const raf = installMockRaf(1000);
    const host = createElementHost();
    const elA = document.createElement("span");
    const elB = document.createElement("span");
    host.append(elA, elB);
    document.body.appendChild(host);

    const mockA = attachMockAnimate(elA);
    const mockB = attachMockAnimate(elB);
    const ctrl = new FlowAnimationController(host);
    ctrl.hostConnected();

    ctrl.syncFan(elA, 2.0);
    ctrl.syncFan(elA, 0.5);
    raf.stepTo(1600);
    const midRate = mockA.calls[0].anim.playbackRate;
    expect(midRate).toBeGreaterThan(0.5);
    expect(midRate).toBeLessThan(2.0);

    // Pausing stops rAF and pauses active WAAPI animations; repeated calls are no-ops.
    ctrl.setPaused(true);
    ctrl.setPaused(true);
    expect(ctrl.paused).toBe(true);
    expect(raf.pendingCount()).toBe(0);
    expect(mockA.calls[0].anim.pause).toHaveBeenCalledOnce();

    // Attaching a new track while paused starts it immediately paused.
    ctrl.syncFan(elB, 1.0);
    expect(mockB.calls[0].anim.pause).toHaveBeenCalledOnce();

    // Unpausing resumes animations and continues the suspended ramp from midRate to target.
    raf.setNow(5000);
    ctrl.setPaused(false);
    expect(ctrl.paused).toBe(false);
    expect(mockA.calls[0].anim.play).toHaveBeenCalledOnce();
    expect(mockB.calls[0].anim.play).toHaveBeenCalledOnce();
    expect(raf.pendingCount()).toBe(1);
    raf.stepTo(6200);
    expect(mockA.calls[0].anim.playbackRate).toBe(0.5);

    // Untracking removes data-mv-rate and cancels the element's animation (unknown elements are no-ops).
    ctrl.untrack(null);
    ctrl.untrack(document.createElement("span"));
    ctrl.untrack(elB);
    expect(mockB.calls[0].anim.cancel).toHaveBeenCalledOnce();
    expect(elB.hasAttribute("data-mv-rate")).toBe(false);
    expect(ctrl.size).toBe(1);

    // Disconnecting an element while paused prunes it on unpause; unpausing also starts unstarted entries.
    const elD = document.createElement("span");
    host.appendChild(elD);
    const mockD = attachMockAnimate(elD);
    ctrl.syncFan(elD, 1.0);
    ctrl.setPaused(true);
    elD.remove();
    ctrl.setPaused(false);
    expect(mockD.calls[0].anim.cancel).toHaveBeenCalledOnce();
    expect(ctrl.size).toBe(1);

    // Disconnecting an element is automatically pruned on prune() or next rAF frame; emptying stops rAF.
    const elC = document.createElement("span");
    host.appendChild(elC);
    const mockC = attachMockAnimate(elC);
    ctrl.syncFan(elC, 1.0);
    ctrl.prune(new Set([elA]));
    expect(mockC.calls[0].anim.cancel).toHaveBeenCalledOnce();
    expect(ctrl.size).toBe(1);

    // Untracking the last ramping element stops rAF immediately.
    ctrl.syncFan(elA, 1.8);
    expect(raf.pendingCount()).toBe(1);
    ctrl.untrack(elA);
    expect(ctrl.size).toBe(0);
    expect(raf.pendingCount()).toBe(0);

    // Re-attaching, starting a ramp, and removing before the frame triggers frame-time pruning;
    // pruning all remaining elements stops rAF cleanly.
    const elE = document.createElement("span");
    host.appendChild(elE);
    const mockE = attachMockAnimate(elE);
    ctrl.syncFan(elE, 1.0);
    ctrl.syncFan(elE, 2.0);
    elE.remove();
    raf.stepTo(6500);
    expect(mockE.calls[0].anim.cancel).toHaveBeenCalledOnce();
    expect(ctrl.size).toBe(0);

    const elF = document.createElement("span");
    host.appendChild(elF);
    attachMockAnimate(elF);
    ctrl.syncFan(elF, 1.0);
    ctrl.syncFan(elF, 1.6);
    ctrl.prune(new Set());
    expect(ctrl.size).toBe(0);
    expect(raf.pendingCount()).toBe(0);

    ctrl.hostDisconnected();
  });

  it("handles non-WAAPI environments (jsdom/happy-dom), missing rAF, Date.now fallback, and SSR hosts gracefully", () => {
    const host = createElementHost();
    const el = document.createElement("span");
    host.appendChild(el);
    document.body.appendChild(host);

    // Remove el.animate so the non-WAAPI guard runs while still mirroring data-mv-rate.
    Object.defineProperty(el, "animate", { configurable: true, value: undefined });
    const ctrl = new FlowAnimationController(host);
    ctrl.hostConnected();
    ctrl.syncFan(el, 1.25);
    expect(el.getAttribute("data-mv-rate")).toBe("1.25");
    ctrl.syncFan(el, 0);
    expect(el.getAttribute("data-mv-rate")).toBe("0");
    ctrl.hostDisconnected();

    // Missing requestAnimationFrame snaps ramps immediately, skips steady entries, and prunes disconnected nodes.
    installMockReducedMotion(false);
    vi.stubGlobal("requestAnimationFrame", undefined);
    const el2 = document.createElement("span");
    const elSteady = document.createElement("span");
    const elDetached = document.createElement("span");
    host.append(el2, elSteady, elDetached);
    const mock2 = attachMockAnimate(el2);
    attachMockAnimate(elSteady);
    const mockDetached = attachMockAnimate(elDetached);
    const snapCtrl = new FlowAnimationController(host);
    snapCtrl.hostConnected();
    snapCtrl.syncFan(elSteady, 1.0);
    snapCtrl.syncFan(elDetached, 1.0);
    elDetached.remove();
    snapCtrl.syncFan(el2, 1.0);
    snapCtrl.syncFan(el2, 2.0);
    expect(mock2.calls[0].anim.playbackRate).toBe(2.0);
    expect(mockDetached.calls[0].anim.cancel).toHaveBeenCalledOnce();
    snapCtrl.syncFan(el2, 0);
    expect(mock2.calls[0].anim.cancel).toHaveBeenCalledOnce();
    // Stale callback after pause/reduced-motion and non-finite timestamp fallback to Date.now().
    vi.stubGlobal("performance", undefined);
    snapCtrl.syncFan(el2, 0.8);
    expect(mock2.calls[1].anim.playbackRate).toBe(0.8);
    snapCtrl.hostDisconnected();
    vi.unstubAllGlobals();

    // Host with null ownerDocument falls back to global window/rAF/performance/matchMedia cleanly.
    installMockReducedMotion(false);
    const raf2 = installMockRaf(2000);
    const nullDocHost = {
      ownerDocument: null,
      addController() {},
      removeController() {},
      requestUpdate: vi.fn(),
      updateComplete: Promise.resolve(true),
    } as unknown as FlowAnimationHost;
    const elNull = document.createElement("span");
    document.body.appendChild(elNull);
    const mockNull = attachMockAnimate(elNull);
    const nullCtrl = new FlowAnimationController(nullDocHost);
    nullCtrl.hostConnected();
    nullCtrl.syncFan(elNull, 1.0);
    nullCtrl.syncFan(elNull, 2.0);
    expect(raf2.pendingCount()).toBe(1);
    nullCtrl.hostDisconnected();
    expect(mockNull.calls[0].anim.cancel).toHaveBeenCalledOnce();

    // SSR host without window/matchMedia connects and disconnects cleanly.
    vi.stubGlobal("window", undefined);
    vi.stubGlobal("matchMedia", undefined);
    const ssrHost = {
      ownerDocument: null,
      addController() {},
      removeController() {},
      requestUpdate: vi.fn(),
      updateComplete: Promise.resolve(true),
    } as unknown as FlowAnimationHost;
    const ssrCtrl = new FlowAnimationController(ssrHost);
    ssrCtrl.hostConnected();
    expect(ssrCtrl.reducedMotion).toBe(false);
    ssrCtrl.setPaused(true);
    ssrCtrl.setPaused(false);
    ssrCtrl.hostDisconnected();
  });

  it("caps playback rate safely in sync() and restores playback cleanly on hostConnected() after disconnect", () => {
    installMockReducedMotion(false);
    installMockRaf(1000);
    const host = createElementHost();
    const requestUpdateSpy = vi.spyOn(host, "requestUpdate");
    const duct = document.createElement("path");
    host.appendChild(duct);
    document.body.appendChild(host);

    const mock = attachMockAnimate(duct);
    const ctrl = new FlowAnimationController(host);
    ctrl.hostConnected();

    // Excessive targetRate passed directly to sync() is capped safely to MAX_SAFE_SYNC_RATE (4).
    ctrl.sync(duct, 99, createDashFlowTrack(20));
    expect(mock.calls).toHaveLength(1);
    expect(mock.calls[0].anim.playbackRate).toBe(4);
    expect(duct.getAttribute("data-mv-rate")).toBe("4");

    // Disconnect cancels animations and clears paused state; reconnecting restores playback and requests update.
    ctrl.setPaused(true);
    ctrl.hostDisconnected();
    expect(ctrl.size).toBe(0);
    expect(ctrl.paused).toBe(false);
    expect(mock.calls[0].anim.cancel).toHaveBeenCalledOnce();

    requestUpdateSpy.mockClear();
    ctrl.hostConnected();
    expect(ctrl.size).toBe(1);
    expect(mock.calls).toHaveLength(2);
    expect(mock.calls[1].anim.playbackRate).toBe(4);
    expect(requestUpdateSpy).toHaveBeenCalledOnce();

    ctrl.hostDisconnected();
    host.remove();
  });
});
