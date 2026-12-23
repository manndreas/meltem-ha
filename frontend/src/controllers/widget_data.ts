/**
 * Reusable Lit `ReactiveController` for Meltem WebSocket widget cards.
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

import { extractHaErrorMessage } from "../errors.ts";
import type { HassConnection, HomeAssistant } from "../types.ts";
import { WsSubscriptionController } from "./ws_subscription.ts";

const _DEFAULT_RETRY_COOLDOWN_MS = 30_000;

/**
 * Fast equality check for flat primitive WS param bags.
 * Returns `false` when any value is a non-null object/array so callers fall
 * back to `JSON.stringify` for deep stability.
 */
function _shallowPrimitiveParamsEqual(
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
    if (prevVal !== nextVal) return false;
    if (typeof prevVal === "object" && prevVal !== null) return false;
  }
  return true;
}

export interface WidgetDataOptions<T> {
  subscribeType: string;
  fallbackType: string;
  getParams: () => Record<string, unknown>;
  getWatchKey: () => string;
  retryCooldownMs?: number;
  onData?: (payload: T, receivedAtMs: number) => void;
  onSubscribedHass?: () => void;
  onFallbackHass?: (hass: HomeAssistant) => boolean;
  onWatchChange?: () => void;
}

export class WidgetDataController<T> implements ReactiveController {
  private readonly _host: ReactiveControllerHost;
  private readonly _options: WidgetDataOptions<T>;
  private readonly _wsSub: WsSubscriptionController<T>;

  private _hass: HomeAssistant | null = null;
  private _data: T | null = null;
  private _loading = false;
  private _error: string | null = null;
  private _retryAfterMs = 0;
  private _clockOffsetMs = 0;
  private _lastWatchKey = "";
  private _lastSubKey = "";
  private _lastParams: Record<string, unknown> | null = null;
  private _lastConnection: HassConnection | null = null;
  private _readyConn: HassConnection | null = null;

  private readonly _onConnectionReady = (): void => {
    if (!this._hass) return;
    if (this._error || !this._wsSub.isSubscribed) {
      this._retryAfterMs = 0;
      this.sync(false);
    }
  };

  constructor(host: ReactiveControllerHost, options: WidgetDataOptions<T>) {
    this._host = host;
    this._options = options;
    this._wsSub = new WsSubscriptionController<T>(host, {
      subscribeType: options.subscribeType,
      fallbackType: options.fallbackType,
      onData: (payload) => {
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
        this._retryAfterMs = 0;
        this._options.onData?.(payload, nowClient);
        this._lastWatchKey = this._options.getWatchKey();
      },
      onError: (err) => {
        this._loading = false;
        const lang = this._hass?.locale?.language ?? this._hass?.language;
        this._error = extractHaErrorMessage(err, undefined, lang);
        this._retryAfterMs =
          Date.now() + (this._options.retryCooldownMs ?? _DEFAULT_RETRY_COOLDOWN_MS);
        this._host.requestUpdate();
      },
    });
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
    return this._wsSub.isSubscribed;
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

  hostConnected(): void {
    if (this._hass) {
      this._attachReadyListener(this._hass.connection ?? null);
      this.sync(false);
    }
  }

  hostDisconnected(): void {
    this._loading = false;
    this._detachReadyListener();
  }

  setHass(hass: HomeAssistant | null | undefined): void {
    this._hass = hass || null;
    if (!this._hass) {
      this._lastSubKey = "";
      this._lastParams = null;
      this._lastConnection = null;
      this._detachReadyListener();
      this._loading = false;
      this._wsSub.sync(null, "", {});
      this._host.requestUpdate();
      return;
    }
    this._attachReadyListener(this._hass.connection ?? null);
    if (!this._data && !this._loading) {
      if (Date.now() < this._retryAfterMs) {
        const nextConn = this._hass.connection ?? null;
        const nextParams = this._options.getParams();
        if (
          nextConn === this._lastConnection &&
          (_shallowPrimitiveParamsEqual(this._lastParams, nextParams) ||
            JSON.stringify(nextParams) === this._lastSubKey)
        ) {
          return;
        }
        this._retryAfterMs = 0;
      }
      this.sync(false);
      return;
    }
    const paramsChanged = this.sync(false);
    if (paramsChanged || this._loading) {
      return;
    }
    if (this._wsSub.isSubscribed) {
      this._options.onSubscribedHass?.();
      return;
    }
    if (this._options.onFallbackHass) {
      if (this._options.onFallbackHass(this._hass)) {
        return;
      }
    }
    const watchKey = this._options.getWatchKey();
    if (watchKey !== this._lastWatchKey) {
      this._lastWatchKey = watchKey;
      this._options.onWatchChange?.();
      void this._wsSub.refresh();
    }
  }

  sync(forceRefresh = false): boolean {
    if (!this._hass) return false;
    const params = this._options.getParams();
    let key = this._lastSubKey;
    let keyChanged = false;
    if (!_shallowPrimitiveParamsEqual(this._lastParams, params)) {
      key = JSON.stringify(params);
      keyChanged = key !== this._lastSubKey;
      this._lastSubKey = key;
      this._lastParams = { ...params };
    }
    this._lastConnection = this._hass.connection ?? null;
    const canFetch =
      typeof this._hass.connection?.subscribeMessage === "function" ||
      typeof this._hass.callWS === "function";
    if (!this._data && canFetch) {
      this._loading = true;
      this._host.requestUpdate();
    }
    const started = this._wsSub.sync(this._hass, key, params);
    if (forceRefresh && !keyChanged && !started && !this._wsSub.isSubscribed) {
      void this._wsSub.refresh();
    }
    return keyChanged || started;
  }

  refresh(): Promise<void> {
    return this._wsSub.refresh();
  }

  retry = (): void => {
    this._error = null;
    this._retryAfterMs = 0;
    this._lastSubKey = "";
    this._lastParams = null;
    this._lastConnection = null;
    this._lastWatchKey = "";
    this._wsSub.sync(null, "", {});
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
    if (targetChanged) {
      this._data = null;
      this._clockOffsetMs = 0;
    }
    this._lastWatchKey = "";
    this._error = null;
    this._retryAfterMs = 0;
    const shouldResync = options?.resync ?? true;
    if (this._hass && shouldResync) {
      this.sync(forceRefresh);
    }
    this._host.requestUpdate();
  }

  invalidateWatchKey(): void {
    this._lastWatchKey = "";
  }
}
