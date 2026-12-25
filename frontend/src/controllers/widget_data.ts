/**
 * Reusable Lit `ReactiveController` for Meltem WebSocket widget cards.
 *
 * Uses `hass.connection.subscribeMessage(...)` when available so cards receive
 * instant multi-client updates without polling, and falls back transparently to
 * one-shot `hass.callWS(...)` when running against `callWS`-only connections.
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

import { extractHaErrorMessage } from "../errors.ts";
import type { HassConnection, HomeAssistant } from "../types.ts";

const _DEFAULT_RETRY_COOLDOWN_MS = 30_000;

type TransportState = "idle" | "subscribing" | "subscribed" | "fallback";

/**
 * Equality check for flat WS param bags; compares primitives directly without
 * allocating and falls back to `JSON.stringify` only for nested object values.
 */
function _paramsEqual(
  prev: Record<string, unknown> | null,
  next: Record<string, unknown>,
): boolean {
  if (!prev) return false;
  const prevKeys = Object.keys(prev);
  const nextKeys = Object.keys(next);
  if (prevKeys.length !== nextKeys.length) return false;
  for (let i = 0; i < prevKeys.length; i += 1) {
    const key = prevKeys[i];
    if (!Object.hasOwn(next, key)) return false;
    const prevVal = prev[key];
    const nextVal = next[key];
    if (prevVal === nextVal) continue;
    if (
      typeof prevVal === "object" &&
      prevVal !== null &&
      typeof nextVal === "object" &&
      nextVal !== null
    ) {
      if (JSON.stringify(prevVal) === JSON.stringify(nextVal)) continue;
    }
    return false;
  }
  return true;
}

interface WidgetDataOptions<T> {
  subscribeType: string;
  fallbackType: string;
  getParams: () => Record<string, unknown>;
  getWatchKey: () => string;
  retryCooldownMs?: number;
  onData?: (payload: T, receivedAtMs: number) => void;
}

export class WidgetDataController<T> implements ReactiveController {
  private readonly _host: ReactiveControllerHost;
  private readonly _options: WidgetDataOptions<T>;

  private _hass: HomeAssistant | null = null;
  private _connection: HassConnection | null = null;
  private _readyConn: HassConnection | null = null;
  private _unsub: (() => void | Promise<void>) | null = null;
  private _data: T | null = null;
  private _loading = false;
  private _error: string | null = null;
  private _state: TransportState = "idle";
  private _fallbackInFlight = false;
  private _retryAfterMs = 0;
  private _clockOffsetMs = 0;
  private _lastWatchKey = "";
  private _lastParams: Record<string, unknown> | null = null;
  private _gen = 0;
  private _refreshSeq = 0;
  private _fallbackSeq = 0;
  private _connected: boolean;

  private readonly _onConnectionReady = (): void => {
    if (!this._connected || !this._hass) return;
    if (this._error || this._state === "fallback" || this._state === "idle") {
      this._retryAfterMs = 0;
      this.sync(false);
    }
  };

  constructor(host: ReactiveControllerHost, options: WidgetDataOptions<T>) {
    this._host = host;
    this._options = options;
    this._connected =
      typeof Element !== "undefined" && host instanceof Element ? host.isConnected : true;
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
    return this._options.retryCooldownMs ?? _DEFAULT_RETRY_COOLDOWN_MS;
  }

  private _detachReadyListener(): void {
    if (this._readyConn && typeof this._readyConn.removeEventListener === "function") {
      this._readyConn.removeEventListener("ready", this._onConnectionReady);
    }
    this._readyConn = null;
  }

  private _attachReadyListener(conn: HassConnection | null): void {
    if (this._readyConn === conn) return;
    this._detachReadyListener();
    if (conn && typeof conn.addEventListener === "function") {
      conn.addEventListener("ready", this._onConnectionReady);
      this._readyConn = conn;
    }
  }

  private _safeUnsub(unsub: (() => void | Promise<void>) | null): void {
    if (!unsub) return;
    try {
      void Promise.resolve(unsub()).catch(() => undefined);
    } catch {
      // Ignore disconnect teardown races
    }
  }

  private _teardown(keepReadyConn: HassConnection | null = null): void {
    this._gen += 1;
    this._state = "idle";
    this._connection = null;
    if (!keepReadyConn || this._readyConn !== keepReadyConn) {
      this._detachReadyListener();
    }
    this._fallbackInFlight = false;
    const unsub = this._unsub;
    this._unsub = null;
    this._safeUnsub(unsub);
  }

  private _applyData(payload: T): void {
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
    this._retryAfterMs = this._state === "fallback" ? nowClient + this._cooldownMs() : 0;
    this._options.onData?.(payload, nowClient);
    this._lastWatchKey = this._options.getWatchKey();
    this._host.requestUpdate();
  }

  private _handleError(err: unknown): void {
    this._loading = false;
    const lang = this._hass?.locale?.language ?? this._hass?.language;
    this._error = extractHaErrorMessage(err, undefined, lang);
    this._retryAfterMs = Date.now() + this._cooldownMs();
    this._host.requestUpdate();
  }

  hostConnected(): void {
    this._connected = true;
    if (this._hass) {
      this._attachReadyListener(this._hass.connection ?? null);
      this.sync(false);
    }
  }

  hostDisconnected(): void {
    this._connected = false;
    this._loading = false;
    this._retryAfterMs = 0;
    this._teardown();
  }

  setHass(hass: HomeAssistant | null | undefined): void {
    this._hass = hass || null;
    if (!this._hass) {
      this._lastParams = null;
      this._lastWatchKey = "";
      this._loading = false;
      this._retryAfterMs = 0;
      this._teardown();
      this._host.requestUpdate();
      return;
    }
    if (!this._connected) {
      return;
    }
    this._attachReadyListener(this._hass.connection ?? null);
    if (!this._data && !this._loading) {
      if (Date.now() < this._retryAfterMs) {
        const nextConn = this._hass.connection ?? null;
        const nextParams = this._options.getParams();
        if (nextConn === this._connection && _paramsEqual(this._lastParams, nextParams)) {
          return;
        }
        this._retryAfterMs = 0;
      }
      this.sync(false);
      return;
    }
    const paramsChanged = this.sync(false);
    if (paramsChanged || this._loading || this.isSubscribed) {
      return;
    }
    const watchKey = this._options.getWatchKey();
    if (watchKey !== this._lastWatchKey) {
      this._lastWatchKey = watchKey;
      void this.refresh();
    }
  }

  sync(forceRefresh = false): boolean {
    if (!this._hass) return false;
    const params = this._options.getParams();
    const paramsChanged = !_paramsEqual(this._lastParams, params);
    if (paramsChanged) {
      this._lastParams = { ...params };
    }
    if (!this._connected) {
      return false;
    }
    const nextConn = this._hass.connection ?? null;
    const connChanged = nextConn !== this._connection;
    const canFetch =
      typeof this._hass.connection?.subscribeMessage === "function" ||
      typeof this._hass.callWS === "function";
    if (!canFetch) {
      // Do not enter fallback cooldown on a transport-less stub hass; start immediately once WS attaches.
      this._teardown(nextConn);
      this._attachReadyListener(nextConn);
      this._retryAfterMs = 0;
      if (this._loading) {
        this._loading = false;
        this._host.requestUpdate();
      }
      return false;
    }
    if (!paramsChanged && !connChanged) {
      if (this._state === "subscribed" || this._state === "subscribing") {
        if (!this._data && this._state === "subscribing" && !this._loading) {
          this._loading = true;
          this._host.requestUpdate();
        }
        return false;
      }
      if (
        this._state === "fallback" &&
        (this._fallbackInFlight || Date.now() < this._retryAfterMs)
      ) {
        const refreshing = forceRefresh && typeof this._hass.callWS === "function";
        if (!this._data && (this._fallbackInFlight || refreshing) && !this._loading) {
          this._loading = true;
          this._host.requestUpdate();
        }
        if (refreshing) {
          void this.refresh();
        }
        return false;
      }
    }
    if (!this._data && !this._loading) {
      this._loading = true;
      this._host.requestUpdate();
    }
    void this._start(this._hass, params);
    return true;
  }

  async refresh(): Promise<void> {
    if (!this._hass || !this._lastParams || typeof this._hass.callWS !== "function") {
      return;
    }
    const gen = this._gen;
    const refreshSeq = ++this._refreshSeq;
    try {
      const data = await this._hass.callWS<T>({
        type: this._options.fallbackType,
        ...this._lastParams,
      });
      if (gen === this._gen && refreshSeq === this._refreshSeq && this._connected) {
        this._applyData(data);
      }
    } catch (err) {
      if (gen === this._gen && refreshSeq === this._refreshSeq && this._connected) {
        this._handleError(err);
      }
    }
  }

  retry = (): void => {
    this._error = null;
    this._retryAfterMs = 0;
    this._lastParams = null;
    this._lastWatchKey = "";
    this._teardown();
    const wasLoading = this._loading;
    this.sync(false);
    if (wasLoading === this._loading) {
      this._host.requestUpdate();
    }
  };

  resetForConfig(
    targetChanged: boolean,
    forceRefresh = false,
    options?: { resync?: boolean },
  ): void {
    const shouldResync = options?.resync ?? true;
    if (targetChanged) {
      this._data = null;
      this._clockOffsetMs = 0;
      this._loading = false;
      this._lastParams = null;
      // Tear down any previous target's push stream immediately so late events cannot leak in.
      this._teardown(shouldResync ? (this._hass?.connection ?? null) : null);
    }
    this._lastWatchKey = "";
    this._error = null;
    this._retryAfterMs = 0;
    if (this._hass && shouldResync) {
      this.sync(forceRefresh);
    }
    this._host.requestUpdate();
  }

  invalidateWatchKey(): void {
    this._lastWatchKey = "";
  }

  private async _start(hass: HomeAssistant, params: Record<string, unknown>): Promise<void> {
    const nextConn = hass.connection ?? null;
    this._teardown(nextConn);
    const gen = this._gen;
    this._connection = nextConn;
    this._attachReadyListener(this._connection);

    let subscribeErr: unknown = null;
    const subscribeFn = hass.connection?.subscribeMessage;
    if (typeof subscribeFn === "function") {
      this._state = "subscribing";
      try {
        const unsub = await subscribeFn.call(
          hass.connection,
          (payload: unknown) => {
            if (gen !== this._gen || !this._connected) return;
            // HA delivers the initial push before subscribeMessage() resolves; promote state
            // immediately so onData callbacks and initial renders see isSubscribed === true.
            if (this._state === "subscribing") {
              this._state = "subscribed";
              this._retryAfterMs = 0;
            }
            this._applyData(payload as T);
          },
          { type: this._options.subscribeType, ...params },
        );
        if (gen !== this._gen || !this._connected) {
          this._safeUnsub(unsub);
          return;
        }
        this._unsub = unsub;
        this._state = "subscribed";
        this._retryAfterMs = 0;
        return;
      } catch (err) {
        if (gen !== this._gen || !this._connected) return;
        subscribeErr = err;
      }
    }

    this._state = "fallback";
    if (typeof hass.callWS !== "function") {
      this._retryAfterMs = Date.now() + this._cooldownMs();
      if (subscribeErr !== null) {
        this._handleError(subscribeErr);
      }
      return;
    }
    this._fallbackInFlight = true;
    const fallbackSeq = ++this._fallbackSeq;
    const refreshSeq = ++this._refreshSeq;
    try {
      const data = await hass.callWS<T>({
        type: this._options.fallbackType,
        ...params,
      });
      if (gen === this._gen && refreshSeq === this._refreshSeq && this._connected) {
        this._applyData(data);
      }
    } catch (err) {
      if (gen === this._gen && refreshSeq === this._refreshSeq && this._connected) {
        this._handleError(err);
      }
    } finally {
      if (gen === this._gen && fallbackSeq === this._fallbackSeq) {
        this._fallbackInFlight = false;
      }
    }
  }
}
