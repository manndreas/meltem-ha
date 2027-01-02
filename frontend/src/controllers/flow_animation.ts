/**
 * Reusable Lit `ReactiveController` driving smooth Web Animations API (WAAPI)
 * fan-rotor and SVG airflow-dash motion with inertia-like playback-rate ramps.
 *
 * Features:
 * - Smooth `requestAnimationFrame` cubic ease-out `updatePlaybackRate()` tween
 *   (1.2 s ramp) with zero animation phase resets when airflow changes
 * - Graceful deceleration to `0` followed by `anim.cancel()` to release layers
 * - Live `matchMedia("(prefers-reduced-motion: reduce)")` subscription that
 *   cancels animations immediately when reduced motion is enabled
 * - Integration with `AnimationVisibilityController` via `setPaused(paused)`
 * - Safe fallback in non-WAAPI environments (`typeof el.animate === "function"`
 *   guard) while mirroring the effective rate on `data-mv-rate`
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

import {
  FAN_BASE_DURATION_MS,
  FLOW_BASE_DURATION_MS,
  MAX_SAFE_FAN_RATE,
} from "../shared/flow_motion.ts";

export type FlowAnimationHost = ReactiveControllerHost & {
  readonly ownerDocument?: Document | null;
};

export interface FlowTrackOptions {
  /** WAAPI keyframes (e.g. fan rotation or SVG `strokeDashoffset`). */
  readonly keyframes: Keyframe[] | PropertyIndexedKeyframes;
  /** Base single-cycle duration in ms at `playbackRate = 1`. */
  readonly durationMs: number;
  /** Optional keyframe timing function (defaults to `"linear"`). */
  readonly easing?: string;
  /** Optional initial phase delay in ms (negative offsets stagger multi-strand streamlines). */
  readonly delayMs?: number;
  /** Optional upper cap for WAAPI `playbackRate` (defaults to `MAX_SAFE_SYNC_RATE`). */
  readonly maxRate?: number;
}

export interface FlowAnimationControllerOptions {
  /** Playback-rate ramp duration in ms (defaults to `1200`). */
  readonly rampDurationMs?: number;
}

/** Upper safe playback-rate ceiling enforced in `sync()` to stay below WCAG 2.3.1 flicker limits. */
export const MAX_SAFE_SYNC_RATE = 4;

/** Standard 360° fan-rotor track using the WCAG 2.3.1 safe base period. */
export const FAN_SPIN_TRACK: FlowTrackOptions = {
  keyframes: [{ transform: "rotate(0deg)" }, { transform: "rotate(360deg)" }],
  durationMs: FAN_BASE_DURATION_MS,
  easing: "linear",
  maxRate: MAX_SAFE_FAN_RATE,
};

/** Create an SVG `strokeDashoffset` flow track for a given dash cycle length. */
export function createDashFlowTrack(
  dashPeriod: number,
  durationMs: number = FLOW_BASE_DURATION_MS,
  delayMs = 0,
): FlowTrackOptions {
  return {
    keyframes: [{ strokeDashoffset: dashPeriod }, { strokeDashoffset: 0 }],
    durationMs,
    easing: "linear",
    delayMs,
  };
}

interface TrackEntry {
  track: FlowTrackOptions;
  anim: Animation | null;
  currentRate: number;
  fromRate: number;
  targetRate: number;
  rampStartMs: number | null;
  ramping: boolean;
}

interface ReconnectTrackSnapshot {
  readonly el: Element;
  readonly targetRate: number;
  readonly track: FlowTrackOptions;
}

const _DEFAULT_RAMP_DURATION_MS = 1200;
const _RATE_EPSILON = 1e-4;
const _REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function _sanitizeRate(rate: number, maxRate: number = MAX_SAFE_SYNC_RATE): number {
  if (typeof rate !== "number" || !Number.isFinite(rate) || rate <= 0) return 0;
  const safeMax = Number.isFinite(maxRate) && maxRate > 0 ? maxRate : MAX_SAFE_SYNC_RATE;
  return Math.min(safeMax, rate);
}

function _formatRateAttr(rate: number): string {
  if (rate <= 0) return "0";
  return Number(rate.toFixed(3)).toString();
}

function _applyPlaybackRate(anim: Animation, rate: number): void {
  const clamped = Math.max(0, rate);
  if (typeof anim.updatePlaybackRate === "function") {
    anim.updatePlaybackRate(clamped);
  } else {
    anim.playbackRate = clamped;
  }
}

export class FlowAnimationController implements ReactiveController {
  private readonly _host: FlowAnimationHost;
  private readonly _rampDurationMs: number;
  private readonly _entries = new Map<Element, TrackEntry>();
  private _savedOnDisconnect: ReconnectTrackSnapshot[] = [];
  private _wasDisconnected = false;
  private _paused = false;
  private _reducedMotion = false;
  private _rafId: number | null = null;
  private _rafWin: Window | null = null;
  private _mql: MediaQueryList | null = null;
  private _mqlUsesModernListener = false;

  constructor(host: FlowAnimationHost, options: FlowAnimationControllerOptions = {}) {
    this._host = host;
    const rawRamp = options.rampDurationMs;
    this._rampDurationMs =
      typeof rawRamp === "number" && Number.isFinite(rawRamp) && rawRamp >= 0
        ? rawRamp
        : _DEFAULT_RAMP_DURATION_MS;
    host.addController(this);
  }

  /** Whether animations are currently paused (e.g. off-screen or hidden tab). */
  get paused(): boolean {
    return this._paused;
  }

  /** Whether `prefers-reduced-motion: reduce` is currently active. */
  get reducedMotion(): boolean {
    return this._reducedMotion;
  }

  /** Number of DOM elements currently tracked by this controller. */
  get size(): number {
    return this._entries.size;
  }

  private _resolveWindow(): Window | null {
    return this._host.ownerDocument?.defaultView ?? (typeof window !== "undefined" ? window : null);
  }

  private _hasPerfNow(): boolean {
    const win = this._resolveWindow();
    const perf = win?.performance ?? (typeof performance !== "undefined" ? performance : null);
    return typeof perf?.now === "function";
  }

  private _now(): number {
    const win = this._resolveWindow();
    const perf = win?.performance ?? (typeof performance !== "undefined" ? performance : null);
    return typeof perf?.now === "function" ? perf.now() : Date.now();
  }

  private _startAnimation(el: Element, entry: TrackEntry, initialRate: number): void {
    if (typeof el.animate !== "function") {
      entry.currentRate = initialRate;
      return;
    }
    const timing: KeyframeAnimationOptions = {
      duration: entry.track.durationMs,
      iterations: Number.POSITIVE_INFINITY,
      easing: entry.track.easing ?? "linear",
      ...(entry.track.delayMs ? { delay: entry.track.delayMs } : {}),
    };
    const anim = el.animate(entry.track.keyframes, timing);
    _applyPlaybackRate(anim, initialRate);
    // Suppress unhandled AbortError rejections from strict DOM test shims on cancel().
    anim.finished?.catch?.(() => {});
    entry.anim = anim;
    entry.currentRate = initialRate;
    if (this._paused) {
      anim.pause();
    }
  }

  private _cancelEntryAnimation(entry: TrackEntry): void {
    if (entry.anim) {
      entry.anim.cancel();
      entry.anim = null;
    }
    entry.currentRate = 0;
    entry.fromRate = 0;
    entry.rampStartMs = null;
    entry.ramping = false;
  }

  private _stopRaf(): void {
    if (this._rafId === null) return;
    const cancel =
      this._rafWin?.cancelAnimationFrame?.bind(this._rafWin) ??
      (typeof cancelAnimationFrame === "function" ? cancelAnimationFrame : null);
    cancel?.(this._rafId);
    this._rafId = null;
    this._rafWin = null;
  }

  private readonly _onFrame = (timestamp: number): void => {
    this._rafId = null;
    this._rafWin = null;
    if (this._paused || this._reducedMotion) return;

    const now = this._hasPerfNow() && Number.isFinite(timestamp) ? timestamp : this._now();
    let needsNextFrame = false;

    for (const [el, entry] of Array.from(this._entries.entries())) {
      if (!el.isConnected) {
        this._cancelEntryAnimation(entry);
        this._entries.delete(el);
        continue;
      }
      if (!entry.ramping || entry.rampStartMs === null) continue;

      const elapsed = Math.max(0, now - entry.rampStartMs);
      const t = Math.min(1, elapsed / this._rampDurationMs);
      const eased = 1 - (1 - t) ** 3;
      const nextRate = entry.fromRate + (entry.targetRate - entry.fromRate) * eased;

      if (t >= 1 || Math.abs(entry.targetRate - nextRate) <= _RATE_EPSILON) {
        this._finishEntryRamp(entry);
      } else {
        entry.currentRate = nextRate;
        if (entry.anim) _applyPlaybackRate(entry.anim, nextRate);
        needsNextFrame = true;
      }
    }

    if (needsNextFrame) {
      this._scheduleRaf();
    }
  };

  private _finishEntryRamp(entry: TrackEntry): void {
    entry.ramping = false;
    entry.rampStartMs = null;
    if (entry.targetRate <= 0) {
      this._cancelEntryAnimation(entry);
    } else {
      entry.currentRate = entry.targetRate;
      if (entry.anim) {
        _applyPlaybackRate(entry.anim, entry.targetRate);
      }
    }
  }

  private _scheduleRaf(): void {
    if (this._rafId !== null || this._paused || this._reducedMotion) return;
    const win = this._resolveWindow();
    const request =
      win?.requestAnimationFrame?.bind(win) ??
      (typeof requestAnimationFrame === "function" ? requestAnimationFrame : null);
    if (!request) {
      this._snapPendingRamps();
      return;
    }
    this._rafWin = win;
    this._rafId = request(this._onFrame);
  }

  private _snapPendingRamps(): void {
    for (const [el, entry] of Array.from(this._entries.entries())) {
      if (!el.isConnected) {
        this._cancelEntryAnimation(entry);
        this._entries.delete(el);
        continue;
      }
      if (entry.ramping) {
        this._finishEntryRamp(entry);
      }
    }
  }

  private readonly _onReducedMotionChange = (ev: MediaQueryListEvent): void => {
    this._applyReducedMotion(Boolean(ev.matches));
  };

  private _applyReducedMotion(reduce: boolean): void {
    if (this._reducedMotion === reduce) return;
    this._reducedMotion = reduce;

    if (reduce) {
      this._stopRaf();
      for (const [el, entry] of Array.from(this._entries.entries())) {
        this._cancelEntryAnimation(entry);
        el.setAttribute("data-mv-rate", "0");
      }
      return;
    }

    for (const [el, entry] of Array.from(this._entries.entries())) {
      if (!el.isConnected) {
        this._entries.delete(el);
        continue;
      }
      el.setAttribute("data-mv-rate", _formatRateAttr(entry.targetRate));
      if (entry.targetRate > 0) {
        this._startAnimation(el, entry, entry.targetRate);
      }
    }
  }

  private _detachMediaQuery(): void {
    const mql = this._mql;
    if (!mql) return;
    this._mql = null;
    if (this._mqlUsesModernListener && typeof mql.removeEventListener === "function") {
      mql.removeEventListener("change", this._onReducedMotionChange);
    } else if (typeof mql.removeListener === "function") {
      mql.removeListener(this._onReducedMotionChange);
    }
    this._mqlUsesModernListener = false;
  }

  private _attachMediaQuery(): void {
    const win = this._resolveWindow();
    const matchMediaFn =
      typeof win?.matchMedia === "function"
        ? win.matchMedia.bind(win)
        : typeof matchMedia === "function"
          ? matchMedia
          : null;
    if (!matchMediaFn) {
      this._detachMediaQuery();
      this._applyReducedMotion(false);
      return;
    }
    const mql = matchMediaFn(_REDUCED_MOTION_QUERY);
    if (this._mql !== mql) {
      this._detachMediaQuery();
      if (typeof mql.addEventListener === "function") {
        mql.addEventListener("change", this._onReducedMotionChange);
        this._mqlUsesModernListener = true;
      } else if (typeof mql.addListener === "function") {
        mql.addListener(this._onReducedMotionChange);
        this._mqlUsesModernListener = false;
      }
      this._mql = mql;
    }
    this._applyReducedMotion(Boolean(mql.matches));
  }

  /**
   * Synchronize a DOM/SVG element's WAAPI animation to `targetRate`.
   *
   * On first attach, starts at `targetRate`; subsequent changes ramp smoothly
   * over `rampDurationMs` (1.2 s cubic ease-out) and cancel automatically once
   * decelerated to `0`.
   */
  sync(el: Element | null | undefined, targetRate: number, track: FlowTrackOptions): void {
    if (!el) return;
    const safeTarget = _sanitizeRate(targetRate, track.maxRate);
    el.setAttribute("data-mv-rate", _formatRateAttr(this._reducedMotion ? 0 : safeTarget));

    let entry = this._entries.get(el);
    if (!entry) {
      entry = {
        track,
        anim: null,
        currentRate: 0,
        fromRate: 0,
        targetRate: safeTarget,
        rampStartMs: null,
        ramping: false,
      };
      this._entries.set(el, entry);
      if (!this._reducedMotion && safeTarget > 0) {
        this._startAnimation(el, entry, safeTarget);
      }
      return;
    }

    const durationChanged = entry.track.durationMs !== track.durationMs;
    entry.track = track;

    if (this._reducedMotion) {
      entry.targetRate = safeTarget;
      this._cancelEntryAnimation(entry);
      return;
    }

    if (durationChanged && entry.anim) {
      const prevRate = entry.currentRate;
      entry.anim.cancel();
      entry.anim = null;
      if (prevRate > 0) {
        this._startAnimation(el, entry, prevRate);
      }
    }

    if (Math.abs(safeTarget - entry.targetRate) <= _RATE_EPSILON) {
      return;
    }

    entry.targetRate = safeTarget;

    if (typeof el.animate !== "function") {
      entry.currentRate = safeTarget;
      entry.ramping = false;
      entry.rampStartMs = null;
      return;
    }

    if (this._paused && safeTarget <= 0) {
      this._cancelEntryAnimation(entry);
      return;
    }

    if (!entry.anim) {
      // Spin up smoothly from a tiny positive rate when transitioning from stopped -> running.
      const startRate = this._rampDurationMs > 0 ? Math.min(0.05, safeTarget) : safeTarget;
      this._startAnimation(el, entry, startRate);
      if (this._rampDurationMs <= 0) return;
      entry.fromRate = startRate;
      entry.rampStartMs = this._now();
      entry.ramping = true;
      this._scheduleRaf();
      return;
    }

    if (this._rampDurationMs <= 0) {
      this._finishEntryRamp(entry);
      return;
    }

    entry.fromRate = entry.currentRate;
    entry.rampStartMs = this._now();
    entry.ramping = true;
    this._scheduleRaf();
  }

  /** Convenience helper for 4-blade fan icons capped strictly at `MAX_SAFE_FAN_RATE`. */
  syncFan(el: Element | null | undefined, rate: number): void {
    const capped = _sanitizeRate(rate, MAX_SAFE_FAN_RATE);
    this.sync(el, capped, FAN_SPIN_TRACK);
  }

  /** Pause or resume all tracked WAAPI animations (pairs with `AnimationVisibilityController`). */
  setPaused(paused: boolean): void {
    const next = Boolean(paused);
    if (this._paused === next) return;
    this._paused = next;

    if (next) {
      this._stopRaf();
      for (const entry of this._entries.values()) {
        if (entry.ramping) {
          entry.fromRate = entry.currentRate;
          entry.rampStartMs = null;
        }
        entry.anim?.pause();
      }
      return;
    }

    if (this._reducedMotion) return;

    let anyRamping = false;
    const now = this._now();
    for (const [el, entry] of Array.from(this._entries.entries())) {
      if (!el.isConnected) {
        this._cancelEntryAnimation(entry);
        this._entries.delete(el);
        continue;
      }
      if (entry.anim) {
        entry.anim.play();
      }
      if (entry.ramping) {
        entry.rampStartMs = now;
        anyRamping = true;
      }
    }

    if (anyRamping) {
      this._scheduleRaf();
    }
  }

  /** Stop tracking a single element and cancel its active WAAPI animation. */
  untrack(el: Element | null | undefined): void {
    if (!el) return;
    if (this._savedOnDisconnect.length > 0) {
      this._savedOnDisconnect = this._savedOnDisconnect.filter((item) => item.el !== el);
    }
    const entry = this._entries.get(el);
    if (!entry) return;
    this._cancelEntryAnimation(entry);
    el.removeAttribute("data-mv-rate");
    this._entries.delete(el);
    if (this._entries.size === 0) {
      this._stopRaf();
    }
  }

  /** Cancel and remove disconnected elements (or elements absent from `activeElements`). */
  prune(activeElements?: ReadonlySet<Element>): void {
    if (this._savedOnDisconnect.length > 0) {
      this._savedOnDisconnect = this._savedOnDisconnect.filter(
        (item) => item.el.isConnected && (!activeElements || activeElements.has(item.el)),
      );
    }
    for (const [el, entry] of Array.from(this._entries.entries())) {
      if (!el.isConnected || (activeElements && !activeElements.has(el))) {
        this._cancelEntryAnimation(entry);
        this._entries.delete(el);
      }
    }
    if (this._entries.size === 0) {
      this._stopRaf();
    }
  }

  hostConnected(): void {
    this._attachMediaQuery();
    if (this._wasDisconnected) {
      this._wasDisconnected = false;
      const saved = this._savedOnDisconnect;
      this._savedOnDisconnect = [];
      for (const item of saved) {
        if (item.el.isConnected) {
          this.sync(item.el, item.targetRate, item.track);
        }
      }
      this._host.requestUpdate();
    }
  }

  hostDisconnected(): void {
    this._stopRaf();
    this._detachMediaQuery();
    this._paused = false;
    this._savedOnDisconnect = [];
    for (const [el, entry] of this._entries.entries()) {
      this._savedOnDisconnect.push({
        el,
        targetRate: entry.targetRate,
        track: entry.track,
      });
      this._cancelEntryAnimation(entry);
    }
    this._entries.clear();
    this._wasDisconnected = true;
  }
}
