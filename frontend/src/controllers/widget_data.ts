/**
 * Reusable Lit `ReactiveController` for Meltem WebSocket widget cards.
 *
 * Uses `hass.connection.subscribeMessage(...)` when available so cards receive
 * instant multi-client updates without polling, and falls back transparently to
 * one-shot `hass.callWS(...)` with entity watch-key refreshes when push
 * subscriptions are unavailable.
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

import { extractHaErrorMessage } from "../errors.ts";
import type { HassConnection, HassUnsubscribeFunc, HomeAssistant } from "../types.ts";

const _DEFAULT_RETRY_COOLDOWN_MS = 30_000;
const _DEFAULT_BOUNDARY_COOLDOWN_MS = 60_000;

type TransportState = "idle" | "subscribing" | "subscribed" | "fallback";

export type WidgetDataParams = Readonly<Record<string, unknown>>;

export type WidgetDataHost = ReactiveControllerHost & {
  readonly isConnected?: boolean;
};

export interface WidgetDataOptions<T> {
  readonly subscribeType: string;
  readonly fallbackType: string;
  readonly getParams: () => WidgetDataParams;
  readonly getWatchKey: () => string;
  readonly retryCooldownMs?: number;
  readonly onData?: (payload: T, receivedAtMs: number) => void;
}

export interface ResetForConfigOptions {
  readonly resync?: boolean;
}

/**
 * Equality check for flat WS param bags; compares primitives directly without
 * allocating and falls back to `JSON.stringify` only for nested object values.
 */
function _paramsEqual(prev: WidgetDataParams | null, next: WidgetDataParams): boolean {
  if (!prev) return false;
  const prevKeys = Object.keys(prev);
  const nextKeys = Object.keys(next);
  if (prevKeys.length !== nextKeys.length) return false;
  for (let i = 0; i < prevKeys.length; i += 1) {
    const key = prevKeys[i];
    if (!Object.hasOwn(next, key)) return false;
    const prevVal = prev[key];
    const nextVal = next[key];
    if (Object.is(prevVal, nextVal)) continue;
    if (
      typeof prevVal === "object" &&
      prevVal !== null &&
      typeof nextVal === "object" &&
      nextVal !== null
    ) {
      try {
        if (JSON.stringify(prevVal) === JSON.stringify(nextVal)) continue;
      } catch {
        return false;
      }
    }
    return false;
  }
  return true;
}

export class WidgetDataController<T> implements ReactiveController {
  private readonly _host: WidgetDataHost;
  private readonly _options: WidgetDataOptions<T>;

  private _hass: HomeAssistant | null = null;
  private _connection: HassConnection | null = null;
  private _readyConn: HassConnection | null = null;
  private _readyListener: (() => void) | null = null;
  private _disconnectedListener: (() => void) | null = null;
  private _wasDisconnected = false;
  private _unsub: HassUnsubscribeFunc | null = null;
  private _data: T | null = null;
  private _loading = false;
  private _error: string | null = null;
  private _state: TransportState = "idle";
  private _refreshInFlight: Promise<void> | null = null;
  private _refreshQueued = false;
  private _retryAfterMs = 0;
  private _clockOffsetMs = 0;
  private _lastWatchKey = "";
  private _lastParams: WidgetDataParams | null = null;
  private _lastIsAdmin: boolean | null = null;
  private _lastBoundaryRefreshKey = "";
  private _lastBoundaryRefreshAtMs = 0;
  private _gen = 0;
  private _refreshSeq = 0;
  private _connected: boolean;

  constructor(host: WidgetDataHost, options: WidgetDataOptions<T>) {
    this._host = host;
    this._options = options;
    this._connected = typeof host.isConnected === "boolean" ? host.isConnected : true;
    host.addController(this);
  }

  get hass(): HomeAssistant | null {
    return this._hass;
  }

  get data(): T | null {
    return this._data;
  }

  get loading(): boolean {
    return this._loading;
  }

  get error(): string | null {
    return this._error;
  }

  get isSubscribed(): boolean {
    return this._state === "subscribed";
  }

  get retryAfterMs(): number {
    return this._retryAfterMs;
  }

  get clockOffsetMs(): number {
    return this._clockOffsetMs;
  }

  serverNowMs(clientNowMs = Date.now()): number {
    return clientNowMs + this._clockOffsetMs;
  }

  private _cooldownMs(): number {
    const configured = this._options.retryCooldownMs;
    if (configured === undefined) return _DEFAULT_RETRY_COOLDOWN_MS;
    return Number.isFinite(configured) && configured >= 0 ? configured : _DEFAULT_RETRY_COOLDOWN_MS;
  }

  private _nextRetryAfterMs(nowMs = Date.now()): number {
    const cooldown = this._cooldownMs();
    return cooldown > 0 ? nowMs + cooldown : 0;
  }

  private _handleConnectionDisconnected(): void {
    this._wasDisconnected = true;
  }

  private _handleConnectionReady(conn: HassConnection): void {
    const wasDisconnected = this._wasDisconnected;
    this._wasDisconnected = false;
    if (this._state === "fallback" || this._state === "idle") {
      if (this._state === "fallback") {
        const gen = this._teardown(conn);
        if (gen !== this._gen) return;
      }
      this.sync(false);
      return;
    }
    if (wasDisconnected && (this._state === "subscribed" || this._state === "subscribing")) {
      const gen = this._teardown(conn);
      if (gen !== this._gen) return;
      this.sync(false);
      return;
    }
    if (this._error !== null && this._state === "subscribed") {
      this._retryAfterMs = 0;
      void this.refresh();
    }
  }

  private _detachReadyListener(): void {
    const conn = this._readyConn;
    const readyListener = this._readyListener;
    const disconnectedListener = this._disconnectedListener;
    this._readyConn = null;
    this._readyListener = null;
    this._disconnectedListener = null;
    this._wasDisconnected = false;
    if (conn && typeof conn.removeEventListener === "function") {
      if (readyListener) {
        conn.removeEventListener("ready", readyListener);
      }
      if (disconnectedListener) {
        conn.removeEventListener("disconnected", disconnectedListener);
      }
    }
  }

  private _attachReadyListener(conn: HassConnection | null): void {
    if (this._readyConn === conn) return;
    this._detachReadyListener();
    if (conn && typeof conn.addEventListener === "function") {
      const readyListener = (): void => {
        if (this._readyConn !== conn) return;
        this._handleConnectionReady(conn);
      };
      const disconnectedListener = (): void => {
        if (this._readyConn !== conn) return;
        this._handleConnectionDisconnected();
      };
      conn.addEventListener("ready", readyListener);
      conn.addEventListener("disconnected", disconnectedListener);
      this._readyConn = conn;
      this._readyListener = readyListener;
      this._disconnectedListener = disconnectedListener;
    }
  }

  private _safeUnsub(unsub: HassUnsubscribeFunc | null): void {
    if (!unsub) return;
    try {
      void Promise.resolve(unsub()).catch(() => undefined);
    } catch {
      // Ignore disconnect teardown races
    }
  }

  private _teardown(keepReadyConn: HassConnection | null = null): number {
    // Advance generation before tearing down so synchronous/in-flight callbacks see stale state.
    const gen = ++this._gen;
    this._state = "idle";
    this._connection = null;
    this._retryAfterMs = 0;
    this._refreshInFlight = null;
    this._refreshQueued = false;
    if (!keepReadyConn || this._readyConn !== keepReadyConn) {
      this._detachReadyListener();
    }
    const unsub = this._unsub;
    this._unsub = null;
    this._safeUnsub(unsub);
    return gen;
  }

  private _applyData(payload: T): void {
    const gen = this._gen;
    const nowClient = Date.now();
    const serverUtc =
      payload && typeof payload === "object" && "server_now_utc" in payload
        ? (payload as { server_now_utc?: unknown }).server_now_utc
        : undefined;
    const serverMs = typeof serverUtc === "string" ? Date.parse(serverUtc) : Number.NaN;
    this._clockOffsetMs = Number.isFinite(serverMs) ? serverMs - nowClient : 0;
    this._data = payload;
    this._loading = false;
    this._error = null;
    this._retryAfterMs = this._state === "fallback" ? this._nextRetryAfterMs(nowClient) : 0;
    this._options.onData?.(payload, nowClient);
    if (gen !== this._gen) {
      return;
    }
    this._lastWatchKey = this._options.getWatchKey();
    this._host.requestUpdate();
  }

  private _handleError(err: unknown): void {
    this._loading = false;
    const paramLang =
      typeof this._lastParams?.language === "string" ? this._lastParams.language : "";
    const lang = paramLang || this._hass?.locale?.language || this._hass?.language;
    this._error = extractHaErrorMessage(err, undefined, lang);
    this._retryAfterMs = this._nextRetryAfterMs();
    this._host.requestUpdate();
  }

  private _refreshTarget(): { hass: HomeAssistant; params: WidgetDataParams } | null {
    if (
      !this._connected ||
      !this._hass ||
      !this._lastParams ||
      typeof this._hass.callWS !== "function"
    ) {
      return null;
    }
    return { hass: this._hass, params: this._lastParams };
  }

  hostConnected(): void {
    this._connected = true;
    if (this._hass) {
      this._lastIsAdmin = Boolean(this._hass.user?.is_admin);
      this._attachReadyListener(this._hass.connection ?? null);
      this.sync(false);
    }
  }

  hostDisconnected(): void {
    this._connected = false;
    this._loading = false;
    this._teardown();
  }

  setHass(hass: HomeAssistant | null | undefined): void {
    const prevHass = this._hass;
    this._hass = hass ?? null;
    if (!this._hass) {
      if (!prevHass) return;
      this._lastParams = null;
      this._lastWatchKey = "";
      this._lastIsAdmin = null;
      this._lastBoundaryRefreshKey = "";
      this._lastBoundaryRefreshAtMs = 0;
      this._loading = false;
      this._teardown();
      this._host.requestUpdate();
      return;
    }
    if (!this._connected) {
      return;
    }
    const nextIsAdmin = Boolean(this._hass.user?.is_admin);
    const adminChanged = this._lastIsAdmin !== null && this._lastIsAdmin !== nextIsAdmin;
    this._lastIsAdmin = nextIsAdmin;
    this._attachReadyListener(this._hass.connection ?? null);
    const started = this.sync(false);
    if (adminChanged) {
      this._host.requestUpdate();
      if (!started && (this._state === "subscribed" || this._state === "fallback")) {
        void this.refresh();
      }
      return;
    }
    if (
      started ||
      this._data === null ||
      this._loading ||
      this._state !== "fallback" ||
      typeof this._hass.callWS !== "function"
    ) {
      return;
    }
    const watchKey = this._options.getWatchKey();
    if (watchKey !== this._lastWatchKey) {
      this._lastWatchKey = watchKey;
      void this.refresh();
    }
  }

  sync(forceRefresh = false): boolean {
    if (!this._connected || !this._hass) return false;
    const nextConn = this._hass.connection ?? null;
    const canFetch =
      typeof nextConn?.subscribeMessage === "function" || typeof this._hass.callWS === "function";
    if (!canFetch) {
      // Do not enter fallback cooldown on a transport-less stub hass; start immediately once WS attaches.
      const gen = this._teardown(nextConn);
      if (gen !== this._gen) {
        return false;
      }
      this._attachReadyListener(nextConn);
      if (this._loading) {
        this._loading = false;
        this._host.requestUpdate();
      }
      return false;
    }
    const params = this._options.getParams();
    const paramsChanged = !_paramsEqual(this._lastParams, params);
    if (paramsChanged) {
      this._lastParams = { ...params };
    }
    const connChanged = nextConn !== this._connection;
    if (!paramsChanged && !connChanged) {
      if (this._state === "subscribed" || this._state === "subscribing") {
        return false;
      }
      if (
        this._state === "fallback" &&
        (this._refreshInFlight !== null || Date.now() < this._retryAfterMs)
      ) {
        if (forceRefresh && typeof this._hass.callWS === "function") {
          if (this._data === null && !this._loading) {
            this._loading = true;
            this._host.requestUpdate();
          }
          void this.refresh();
        }
        return false;
      }
    }
    if (this._data === null && !this._loading) {
      this._loading = true;
      this._host.requestUpdate();
    }
    void this._start(this._hass, params);
    return true;
  }

  refresh(): Promise<void> {
    const target = this._refreshTarget();
    if (!target) {
      return Promise.resolve();
    }
    if (this._refreshInFlight) {
      this._refreshQueued = true;
      return this._refreshInFlight;
    }
    const run = this._runRefreshLoop(target);
    this._refreshInFlight = run;
    return run;
  }

  /**
   * Trigger a deduplicated one-shot refresh once a time or day boundary expires
   * (e.g. midnight countdown rollover or timed state expiry). Returns `true` when dispatched.
   */
  refreshIfBoundaryExpired(
    expiredKey: string | null,
    cooldownMs = _DEFAULT_BOUNDARY_COOLDOWN_MS,
    nowMs = Date.now(),
  ): boolean {
    if (
      !expiredKey ||
      this._data === null ||
      !this._refreshTarget() ||
      (this._error !== null && nowMs < this._retryAfterMs)
    ) {
      return false;
    }
    const effectiveCooldown =
      Number.isFinite(cooldownMs) && cooldownMs >= 0 ? cooldownMs : _DEFAULT_BOUNDARY_COOLDOWN_MS;
    if (
      expiredKey === this._lastBoundaryRefreshKey &&
      nowMs >= this._lastBoundaryRefreshAtMs &&
      nowMs - this._lastBoundaryRefreshAtMs < effectiveCooldown
    ) {
      return false;
    }
    this._lastBoundaryRefreshKey = expiredKey;
    this._lastBoundaryRefreshAtMs = nowMs;
    void this.refresh();
    return true;
  }

  private async _runRefreshLoop(initialTarget: {
    hass: HomeAssistant;
    params: WidgetDataParams;
  }): Promise<void> {
    const gen = this._gen;
    let target = initialTarget;
    try {
      for (;;) {
        const refreshSeq = ++this._refreshSeq;
        try {
          const data = await target.hass.callWS<T>({
            ...target.params,
            type: this._options.fallbackType,
          });
          if (gen === this._gen && refreshSeq === this._refreshSeq && this._connected) {
            this._applyData(data);
          }
        } catch (err) {
          if (
            gen === this._gen &&
            refreshSeq === this._refreshSeq &&
            this._connected &&
            (!this._refreshQueued || !this._refreshTarget())
          ) {
            this._handleError(err);
          }
        }
        if (gen !== this._gen || !this._refreshQueued) {
          return;
        }
        const nextTarget = this._refreshTarget();
        if (!nextTarget) {
          return;
        }
        this._refreshQueued = false;
        target = nextTarget;
      }
    } finally {
      if (gen === this._gen) {
        this._refreshInFlight = null;
      }
    }
  }

  readonly retry = (): void => {
    this._error = null;
    this._lastParams = null;
    this._lastWatchKey = "";
    this._lastBoundaryRefreshKey = "";
    this._lastBoundaryRefreshAtMs = 0;
    this._teardown(this._connected ? (this._hass?.connection ?? null) : null);
    const wasLoading = this._loading;
    this.sync(false);
    if (this._connected && wasLoading === this._loading) {
      this._host.requestUpdate();
    }
  };

  resetForConfig(
    targetChanged: boolean,
    forceRefresh = false,
    options?: ResetForConfigOptions,
  ): void {
    const shouldResync = options?.resync ?? true;
    if (targetChanged) {
      this._data = null;
      this._clockOffsetMs = 0;
      this._loading = false;
      this._lastParams = null;
      this._lastBoundaryRefreshKey = "";
      this._lastBoundaryRefreshAtMs = 0;
      // Tear down any previous target's push stream immediately so late events cannot leak in.
      this._teardown(this._connected && shouldResync ? (this._hass?.connection ?? null) : null);
    }
    this._lastWatchKey = "";
    this._error = null;
    this._retryAfterMs = 0;
    const wasLoading = this._loading;
    if (shouldResync) {
      this.sync(forceRefresh);
    }
    if (wasLoading === this._loading) {
      this._host.requestUpdate();
    }
  }

  invalidateWatchKey(): void {
    this._lastWatchKey = "";
  }

  private async _start(hass: HomeAssistant, params: WidgetDataParams): Promise<void> {
    const nextConn = hass.connection ?? null;
    const gen = this._teardown(nextConn);
    // Re-entrant unsub() callbacks may disconnect the host or start a newer generation.
    if (gen !== this._gen || !this._connected) return;
    this._connection = nextConn;
    this._attachReadyListener(this._connection);

    const subscribeFn = nextConn?.subscribeMessage;
    if (typeof subscribeFn === "function") {
      this._state = "subscribing";
      try {
        const unsub = await subscribeFn.call(
          nextConn,
          (payload: unknown) => {
            if (gen !== this._gen || !this._connected) return;
            // HA delivers the initial push before subscribeMessage() resolves; promote state
            // immediately so onData callbacks and initial renders see isSubscribed === true.
            if (this._state === "subscribing") {
              this._state = "subscribed";
              this._retryAfterMs = 0;
            }
            this._refreshSeq += 1;
            this._applyData(payload as T);
          },
          { ...params, type: this._options.subscribeType },
        );
        if (gen !== this._gen || !this._connected) {
          this._safeUnsub(unsub);
          return;
        }
        this._unsub = unsub;
        this._state = "subscribed";
        this._wasDisconnected = false;
        this._retryAfterMs = 0;
        return;
      } catch (err) {
        if (gen !== this._gen || !this._connected) return;
        if (typeof this._hass?.callWS !== "function") {
          this._state = "fallback";
          this._handleError(err);
          return;
        }
      }
    }

    this._state = "fallback";
    if (!this._refreshInFlight) {
      await this.refresh();
    }
  }
}
