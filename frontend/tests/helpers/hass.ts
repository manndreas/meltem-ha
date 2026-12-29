/**
 * Typed Home Assistant mocks, WebSocket subscription helpers, event capture,
 * deferred promise utilities, and Lit update settling helpers shared across
 * frontend unit & browser tests.
 *
 * Keep this module free of `node:*` imports so Vite can bundle it directly into
 * Chromium browser-mode suites.
 */

import { type Mock, onTestFinished, vi } from "vitest";

import type {
  HassConnection,
  HassConnectionEvent,
  HassServiceTarget,
  HassUnsubscribeFunc,
  HassWebSocketMessage,
  HomeAssistant,
} from "../../src/types.ts";

export type CallWSImpl = (msg: Readonly<HassWebSocketMessage>) => unknown;

export type CallServiceImpl = (
  domain: string,
  service: string,
  serviceData?: Readonly<Record<string, unknown>>,
  target?: HassServiceTarget,
) => unknown;

export type MockCallWS = HomeAssistant["callWS"] &
  Mock<(msg: Readonly<HassWebSocketMessage>) => Promise<unknown>>;

export type MockCallService = Mock<NonNullable<HomeAssistant["callService"]>>;

export type MockSubscribeMessage = NonNullable<HassConnection["subscribeMessage"]> &
  Mock<
    (
      callback: (event: unknown) => void,
      subscribeMessage: Readonly<HassWebSocketMessage>,
    ) => Promise<HassUnsubscribeFunc>
  >;

export type MockUnsubscribe = Mock<HassUnsubscribeFunc>;

export interface MockHomeAssistant extends HomeAssistant {
  readonly callWS: MockCallWS;
  readonly callService?: MockCallService;
}

export interface SubHomeAssistant extends MockHomeAssistant {
  readonly connection: HassConnection;
  readonly callService: MockCallService;
}

export interface MockConnectionHandle {
  connection: HassConnection;
  addEventListener: Mock<NonNullable<HassConnection["addEventListener"]>>;
  removeEventListener: Mock<NonNullable<HassConnection["removeEventListener"]>>;
  /** Dispatch a HA connection lifecycle event (`"ready"`, `"disconnected"`, `"reconnect-error"`). */
  emit: (event: HassConnectionEvent) => void;
  /** Number of active listeners currently registered for `event`. */
  listenerCount: (event: HassConnectionEvent) => number;
}

/** Create a Vitest mock assignable to `HomeAssistant["callWS"]` with Promise normalization. */
export function mockCallWS(impl: CallWSImpl = async () => ({})): MockCallWS {
  const fn = vi.fn((msg: Readonly<HassWebSocketMessage>): Promise<unknown> => {
    try {
      return Promise.resolve(impl(msg));
    } catch (err) {
      return Promise.reject(err);
    }
  });
  return fn as unknown as MockCallWS;
}

/** Create a Vitest mock assignable to `HomeAssistant["callService"]` with Promise normalization. */
export function mockCallService(impl: CallServiceImpl = async () => ({})): MockCallService {
  return vi.fn(
    (
      domain: string,
      service: string,
      serviceData?: Readonly<Record<string, unknown>>,
      target?: HassServiceTarget,
    ): Promise<unknown> => {
      try {
        return Promise.resolve(impl(domain, service, serviceData, target));
      } catch (err) {
        return Promise.reject(err);
      }
    },
  );
}

function _resolveMockCallWS(
  wsOpt: CallWSImpl | MockCallWS | undefined,
  fallback: CallWSImpl,
): MockCallWS {
  if (wsOpt && vi.isMockFunction(wsOpt)) {
    return wsOpt as unknown as MockCallWS;
  }
  return mockCallWS(wsOpt ?? fallback);
}

function _resolveMockCallService(svcOpt: CallServiceImpl | MockCallService): MockCallService {
  if (vi.isMockFunction(svcOpt)) {
    return svcOpt as unknown as MockCallService;
  }
  return mockCallService(svcOpt);
}

/**
 * Create a typed `HassConnection` stub with real `addEventListener`/`removeEventListener`
 * tracking and an `emit(event)` trigger for connection lifecycle events.
 */
export function makeMockConnection(overrides: Partial<HassConnection> = {}): MockConnectionHandle {
  const listeners = new Map<HassConnectionEvent, Set<() => void>>();
  const addEventListener = vi.fn((event: HassConnectionEvent, listener: () => void): void => {
    let set = listeners.get(event);
    if (!set) {
      set = new Set();
      listeners.set(event, set);
    }
    set.add(listener);
  });
  const removeEventListener = vi.fn((event: HassConnectionEvent, listener: () => void): void => {
    listeners.get(event)?.delete(listener);
  });
  const emit = (event: HassConnectionEvent): void => {
    const set = listeners.get(event);
    if (!set) return;
    for (const listener of [...set]) {
      if (set.has(listener)) {
        listener();
      }
    }
  };
  const listenerCount = (event: HassConnectionEvent): number => listeners.get(event)?.size ?? 0;

  return {
    connection: {
      addEventListener,
      removeEventListener,
      ...overrides,
    },
    addEventListener,
    removeEventListener,
    emit,
    listenerCount,
  };
}

export interface MockHassOptions extends Omit<Partial<HomeAssistant>, "callWS" | "callService"> {
  callWS?: CallWSImpl | MockCallWS;
  callService?: CallServiceImpl | MockCallService;
}

export interface RecordedServiceCall {
  readonly domain: string;
  readonly service: string;
  readonly serviceData?: Readonly<Record<string, unknown>>;
  readonly target?: HassServiceTarget;
}

export interface CreateMockHassOptions<TPayload = unknown>
  extends Omit<MockHassOptions, "callWS" | "callService"> {
  /** Static payload or per-message callback returned by `callWS` (when `callWS` is omitted). */
  payload?: TPayload | ((msg: Readonly<HassWebSocketMessage>) => TPayload | Promise<TPayload>);
  /** Explicit `callWS` handler or mock (takes precedence over `payload`). */
  callWS?: CallWSImpl | MockCallWS;
  /** Optional `callService` handler (`null` omits `hass.callService`). */
  callService?: CallServiceImpl | MockCallService | null;
}

export interface CreateMockHassResult {
  readonly hass: MockHomeAssistant;
  readonly callWS: MockCallWS;
  readonly callService?: MockCallService;
  readonly wsCalls: Array<Readonly<HassWebSocketMessage>>;
  readonly serviceCalls: RecordedServiceCall[];
}

/**
 * Browser-safe `HomeAssistant` mock factory that records every `callWS` and
 * `callService` invocation while preserving Vitest mock spy capabilities.
 */
export function createMockHass<TPayload = unknown>(
  options: CreateMockHassOptions<TPayload> = {},
): CreateMockHassResult {
  const { payload, callWS: wsOpt, callService: svcOpt, ...rest } = options;
  const wsCalls: Array<Readonly<HassWebSocketMessage>> = [];
  const serviceCalls: RecordedServiceCall[] = [];

  const innerWS = wsOpt
    ? _resolveMockCallWS(wsOpt, async () => ({}))
    : mockCallWS((msg) =>
        typeof payload === "function"
          ? (payload as (m: Readonly<HassWebSocketMessage>) => TPayload | Promise<TPayload>)(msg)
          : (payload ?? {}),
      );
  const callWS = mockCallWS((msg) => {
    wsCalls.push(msg);
    return innerWS(msg);
  });

  const innerService =
    svcOpt === null ? undefined : _resolveMockCallService(svcOpt ?? (async () => ({})));
  const callService = innerService
    ? mockCallService((domain, service, serviceData, target) => {
        serviceCalls.push({ domain, service, serviceData, target });
        return innerService(domain, service, serviceData, target);
      })
    : undefined;

  const hass: MockHomeAssistant = {
    language: "en",
    states: {},
    ...rest,
    callWS,
    ...(callService ? { callService } : {}),
  };

  return { hass, callWS, callService, wsCalls, serviceCalls };
}

/** Build a strongly typed `HomeAssistant` stub with optional WS/service overrides. */
export function makeMockHass(options: MockHassOptions = {}): MockHomeAssistant {
  const { callWS: wsOpt, callService: svcOpt, ...rest } = options;
  const callWS = _resolveMockCallWS(wsOpt, async () => ({}));
  const callService = svcOpt === undefined ? undefined : _resolveMockCallService(svcOpt);
  return {
    language: "en",
    states: {},
    ...rest,
    callWS,
    ...(callService ? { callService } : {}),
  };
}

export interface SubHassOptions extends Omit<MockHassOptions, "connection"> {
  /** Extra fields to merge onto `hass.connection` (e.g. overriding `addEventListener`). */
  connectionExtra?: Partial<HassConnection>;
  /** Custom `unsubscribe` callback or mock invoked when a subscription tears down. */
  unsubscribe?: HassUnsubscribeFunc | Mock;
  /** Whether `subscribeMessage` pushes `initialPayload` immediately (default `true`). */
  emitInitial?: boolean;
}

export interface SubHassHandle<T> {
  hass: SubHomeAssistant;
  push: (next: T) => void;
  callWS: MockCallWS;
  callService: MockCallService;
  unsubscribe: MockUnsubscribe;
  subscribeMessage: MockSubscribeMessage;
  /** Number of active (non-unsubscribed) `subscribeMessage` listeners. */
  subscriberCount: () => number;
  /** Emit a HA connection lifecycle event (e.g. `"ready"`, `"disconnected"`). */
  emitConnectionEvent: (event: HassConnectionEvent) => void;
}

interface SubscriberEntry<T> {
  readonly cb: (payload: T) => void;
}

/**
 * Build a `HomeAssistant` mock wired with `connection.subscribeMessage` (supporting
 * multiple concurrent subscribers and real unsubscribe teardown) plus connection
 * lifecycle events (`addEventListener`/`removeEventListener`).
 */
export function makeSubHass<T>(initialPayload: T, options: SubHassOptions = {}): SubHassHandle<T> {
  const {
    callWS: wsOpt,
    callService: svcOpt,
    connectionExtra,
    unsubscribe: unsubOpt,
    emitInitial = true,
    ...rest
  } = options;
  let latest = initialPayload;
  const subscribers = new Set<SubscriberEntry<T>>();
  const unsubscribe: MockUnsubscribe = unsubOpt
    ? vi.isMockFunction(unsubOpt)
      ? (unsubOpt as unknown as MockUnsubscribe)
      : vi.fn<HassUnsubscribeFunc>(unsubOpt)
    : vi.fn<HassUnsubscribeFunc>();
  const subscribeMessage = vi.fn(
    async (
      cb: (event: unknown) => void,
      _msg?: Readonly<HassWebSocketMessage>,
    ): Promise<HassUnsubscribeFunc> => {
      const entry: SubscriberEntry<T> = { cb: cb as (payload: T) => void };
      subscribers.add(entry);
      if (emitInitial) {
        try {
          entry.cb(latest);
        } catch (err) {
          subscribers.delete(entry);
          throw err;
        }
      }
      let disposed = false;
      return () => {
        if (disposed) return;
        disposed = true;
        subscribers.delete(entry);
        return unsubscribe();
      };
    },
  ) as unknown as MockSubscribeMessage;

  const connHandle = makeMockConnection({
    subscribeMessage,
    ...connectionExtra,
  });
  const callWS = _resolveMockCallWS(wsOpt, async () => latest);
  const callService = _resolveMockCallService(svcOpt ?? (async () => ({})));
  const initialLang =
    typeof initialPayload === "object" &&
    initialPayload !== null &&
    "language" in initialPayload &&
    typeof (initialPayload as { language?: unknown }).language === "string"
      ? (initialPayload as { language: string }).language
      : "en";
  const hass: SubHomeAssistant = {
    language: initialLang,
    states: {},
    ...rest,
    connection: connHandle.connection,
    callWS,
    callService,
  };
  return {
    hass,
    push: (next: T) => {
      latest = next;
      for (const entry of [...subscribers]) {
        if (subscribers.has(entry)) {
          entry.cb(next);
        }
      }
    },
    callWS,
    callService,
    unsubscribe,
    subscribeMessage,
    subscriberCount: () => subscribers.size,
    emitConnectionEvent: connHandle.emit,
  };
}

export interface EventCapture<T = unknown> {
  events: T[];
  rawEvents: CustomEvent<T>[];
  /** Clear both `events` and `rawEvents` buffers together. */
  clear: () => void;
  /** Detach the event listener (idempotent; also auto-cleaned when the current test finishes). */
  stop: () => void;
}

/**
 * Capture CustomEvent details (e.g. `hass-more-info`, `location-changed`, `hass-notification`).
 * Automatically detaches on test finish via `onTestFinished` so failing assertions never leak
 * listeners onto `window` or `document`.
 */
export function captureEvents<T = unknown>(
  target: EventTarget,
  eventType: string,
  options?: boolean | AddEventListenerOptions,
): EventCapture<T> {
  const events: T[] = [];
  const rawEvents: CustomEvent<T>[] = [];
  const listener = (ev: Event) => {
    const custom = ev as CustomEvent<T>;
    rawEvents.push(custom);
    events.push(custom.detail);
  };
  let stopped = false;
  const stop = (): void => {
    if (stopped) return;
    stopped = true;
    target.removeEventListener(eventType, listener, options);
  };
  target.addEventListener(eventType, listener, options);
  try {
    onTestFinished(stop);
  } catch {
    // Invoked outside a running test (e.g. beforeEach/beforeAll); caller owns stop().
  }
  return {
    events,
    rawEvents,
    clear: () => {
      events.length = 0;
      rawEvents.length = 0;
    },
    stop,
  };
}

export interface Deferred<T = void> {
  readonly promise: Promise<T>;
  readonly resolve: (value: T | PromiseLike<T>) => void;
  readonly reject: (reason?: unknown) => void;
}

/** Create a manually resolvable/rejectable Promise (ES2023-compatible `Promise.withResolvers`). */
export function createDeferred<T = void>(): Deferred<T> {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

// Capture native scheduling primitives before any test installs vi.useFakeTimers(),
// so settle() flushes microtasks and one real macrotask turn without deadlocking.
const _nativeSetImmediate =
  typeof globalThis.setImmediate === "function" ? globalThis.setImmediate.bind(globalThis) : null;
const _nativeSetTimeout = globalThis.setTimeout.bind(globalThis);

function _nextMacrotask(): Promise<void> {
  return new Promise<void>((resolve) => {
    if (_nativeSetImmediate) {
      _nativeSetImmediate(resolve);
    } else {
      _nativeSetTimeout(resolve, 0);
    }
  });
}

/** Wait for pending microtasks, Lit `updateComplete` cycles, and one real macrotask turn. */
export async function settle(
  el?: { updateComplete?: Promise<unknown> } | null,
  ticks = 2,
): Promise<void> {
  const flush = async (): Promise<void> => {
    for (let i = 0; i < ticks; i++) {
      await Promise.resolve();
      if (el?.updateComplete) {
        await el.updateComplete;
      }
    }
  };
  await flush();
  await _nextMacrotask();
  await flush();
}

export interface MountableCard extends HTMLElement {
  setConfig(config: never): void;
  hass?: HomeAssistant | null;
}

export interface MountCardOptions {
  readonly clientWidth?: number;
}

export type MountedCardWithHass<T extends MountableCard> = T & {
  get hass(): HomeAssistant;
  set hass(value: HomeAssistant | null | undefined);
};

/** Create, configure, optionally bind `hass`, and attach a custom card element to `document.body`. */
export function mountCard<T extends MountableCard>(
  tag: string,
  config: Parameters<T["setConfig"]>[0] | undefined,
  hass: HomeAssistant,
  options?: MountCardOptions,
): MountedCardWithHass<T>;
export function mountCard<T extends MountableCard>(
  tag: string,
  config?: Parameters<T["setConfig"]>[0],
  hass?: HomeAssistant | null,
  options?: MountCardOptions,
): T;
export function mountCard<T extends MountableCard>(
  tag: string,
  config?: Parameters<T["setConfig"]>[0],
  hass?: HomeAssistant | null,
  options?: MountCardOptions,
): T {
  if (typeof customElements !== "undefined" && !customElements.get(tag)) {
    throw new Error(`mountCard: custom element <${tag}> is not registered in customElements`);
  }
  const el = document.createElement(tag) as T;
  if (options?.clientWidth !== undefined) {
    Object.defineProperty(el, "clientWidth", { value: options.clientWidth, configurable: true });
  }
  if (config !== undefined) {
    el.setConfig(config as never);
  }
  if (hass !== undefined) {
    el.hass = hass;
  }
  document.body.appendChild(el);
  return el;
}
