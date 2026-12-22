/**
 * Reusable Lit `ReactiveController` for Home Assistant WebSocket push subscriptions.
 *
 * Uses `hass.connection.subscribeMessage(...)` when available so cards receive
 * instant multi-client updates without polling, and falls back transparently to
 * one-shot `hass.callWS(...)` when running against `callWS`-only connections.
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

import type { HassConnection, HomeAssistant } from "../types.ts";

export interface WsSubscriptionOptions<T> {
  subscribeType: string;
  fallbackType: string;
  onData: (payload: T) => void;
  onError?: (err: unknown) => void;
}

const _FALLBACK_RETRY_COOLDOWN_MS = 15_000;

type SubscriptionState = "idle" | "subscribing" | "subscribed" | "fallback";

export class WsSubscriptionController<T> implements ReactiveController {
  private readonly _host: ReactiveControllerHost;
  private readonly _options: WsSubscriptionOptions<T>;
  private _hass: HomeAssistant | null = null;
  private _connection: HassConnection | null = null;
  private _key = "";
  private _params: Record<string, unknown> | null = null;
  private _unsub: (() => void | Promise<void>) | null = null;
  private _readyConn: HassConnection | null = null;
  private _gen = 0;
  private _refreshSeq = 0;
  private _fallbackSeq = 0;
  private _state: SubscriptionState = "idle";
  private _fallbackInFlight = false;
  private _retryAfterMs = 0;
  private _cachedLabels: Record<string, string> | null = null;
  private _connected: boolean;

  private readonly _onConnectionReady = (): void => {
    if (!this._connected || !this._hass || !this._params) return;
    if (this._state === "fallback" || this._state === "idle") {
      this._retryAfterMs = 0;
      void this._start(this._hass, this._params);
    }
  };

  constructor(host: ReactiveControllerHost, options: WsSubscriptionOptions<T>) {
    this._host = host;
    this._options = options;
    this._connected =
      typeof Element !== "undefined" && host instanceof Element ? host.isConnected : true;
    host.addController(this);
  }

  get isSubscribed(): boolean {
    return this._state === "subscribed";
  }

  hostConnected(): void {
    this._connected = true;
    if (
      this._hass &&
      this._params &&
      this._state !== "subscribed" &&
      this._state !== "subscribing"
    ) {
      void this._start(this._hass, this._params);
    }
  }

  hostDisconnected(): void {
    this._connected = false;
    this._teardown();
  }

  sync(
    hass: HomeAssistant | null | undefined,
    key: string,
    params: Record<string, unknown>,
  ): boolean {
    if (!hass) {
      this._hass = null;
      this._teardown();
      return false;
    }
    const prevKey = this._key;
    const nextConnection = hass.connection ?? null;
    const connectionChanged = nextConnection !== this._connection;
    const keyChanged = key !== prevKey;

    this._hass = hass;
    this._key = key;
    this._params = params;

    if (!this._connected) {
      return false;
    }

    if (!keyChanged && !connectionChanged) {
      if (this._state === "subscribed" || this._state === "subscribing") {
        return false;
      }
      if (this._state === "fallback") {
        if (this._fallbackInFlight || Date.now() < this._retryAfterMs) {
          return false;
        }
      }
    }

    void this._start(hass, params);
    return true;
  }

  async refresh(): Promise<void> {
    if (!this._hass || !this._params || typeof this._hass.callWS !== "function") {
      return;
    }
    const gen = this._gen;
    const refreshSeq = ++this._refreshSeq;
    try {
      const data = await this._hass.callWS<T>({
        type: this._options.fallbackType,
        ...this._params,
      });
      if (gen === this._gen && refreshSeq === this._refreshSeq && this._connected) {
        if (this._state === "fallback") {
          this._retryAfterMs = Date.now() + _FALLBACK_RETRY_COOLDOWN_MS;
        }
        this._options.onData(this._hydrateLabels(data));
        this._host.requestUpdate();
      }
    } catch (err) {
      if (gen === this._gen && refreshSeq === this._refreshSeq && this._connected) {
        if (this._state === "fallback") {
          this._retryAfterMs = Date.now() + _FALLBACK_RETRY_COOLDOWN_MS;
        }
        this._options.onError?.(err);
      }
    }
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

  private _teardown(): void {
    this._gen += 1;
    this._state = "idle";
    this._connection = null;
    this._detachReadyListener();
    this._fallbackInFlight = false;
    this._retryAfterMs = 0;
    this._cachedLabels = null;
    const unsub = this._unsub;
    this._unsub = null;
    this._safeUnsub(unsub);
  }

  private _hydrateLabels(payload: unknown): T {
    if (payload && typeof payload === "object" && !Array.isArray(payload)) {
      const record = payload as Record<string, unknown>;
      if (record.labels && typeof record.labels === "object") {
        this._cachedLabels = record.labels as Record<string, string>;
      } else if (this._cachedLabels !== null && !("labels" in record)) {
        return { ...record, labels: this._cachedLabels } as T;
      }
    }
    return payload as T;
  }

  private async _start(hass: HomeAssistant, params: Record<string, unknown>): Promise<void> {
    this._teardown();
    const gen = this._gen;
    this._connection = hass.connection ?? null;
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
            this._options.onData(this._hydrateLabels(payload));
            this._host.requestUpdate();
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
      this._retryAfterMs = Date.now() + _FALLBACK_RETRY_COOLDOWN_MS;
      if (subscribeErr !== null) {
        this._options.onError?.(subscribeErr);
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
        this._retryAfterMs = Date.now() + _FALLBACK_RETRY_COOLDOWN_MS;
        this._options.onData(this._hydrateLabels(data));
        this._host.requestUpdate();
      }
    } catch (err) {
      if (gen === this._gen && refreshSeq === this._refreshSeq && this._connected) {
        this._retryAfterMs = Date.now() + _FALLBACK_RETRY_COOLDOWN_MS;
        this._options.onError?.(err);
      }
    } finally {
      if (gen === this._gen && fallbackSeq === this._fallbackSeq) {
        this._fallbackInFlight = false;
      }
    }
  }
}
