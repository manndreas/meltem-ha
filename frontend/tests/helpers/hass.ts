/**
 * Typed Home Assistant mocks, WebSocket subscription helpers, event capture,
 * and Lit update settling utilities shared across frontend unit & browser tests.
 */

import { type Mock, vi } from "vitest";

import type {
  HassConnection,
  HassServiceTarget,
  HassWebSocketMessage,
  HomeAssistant,
} from "../../src/types.ts";

type MockCallWS = HomeAssistant["callWS"] & Mock;
type MockCallService = NonNullable<HomeAssistant["callService"]> & Mock;

/** Create a Vitest mock assignable to `HomeAssistant["callWS"]` without unsafe casts. */
export function mockCallWS(
  impl: (msg: Readonly<HassWebSocketMessage>) => unknown = async () => ({}),
): MockCallWS {
  const fn = vi.fn((msg: Readonly<HassWebSocketMessage>) => {
    try {
      const res = impl(msg);
      return res instanceof Promise ? res : Promise.resolve(res);
    } catch (err) {
      return Promise.reject(err);
    }
  });
  return fn as unknown as MockCallWS;
}

/** Create a Vitest mock assignable to `HomeAssistant["callService"]`. */
function mockCallService(
  impl: (
    domain: string,
    service: string,
    serviceData?: Readonly<Record<string, unknown>>,
    target?: HassServiceTarget,
  ) => unknown = async () => ({}),
): MockCallService {
  const fn = vi.fn(
    (
      domain: string,
      service: string,
      serviceData?: Readonly<Record<string, unknown>>,
      target?: HassServiceTarget,
    ) => {
      try {
        const res = impl(domain, service, serviceData, target);
        return res instanceof Promise ? res : Promise.resolve(res);
      } catch (err) {
        return Promise.reject(err);
      }
    },
  );
  return fn as unknown as MockCallService;
}

interface MockHassOptions extends Omit<Partial<HomeAssistant>, "callWS" | "callService"> {
  callWS?: ((msg: Readonly<HassWebSocketMessage>) => unknown) | MockCallWS;
  callService?:
    | ((
        domain: string,
        service: string,
        serviceData?: Readonly<Record<string, unknown>>,
        target?: HassServiceTarget,
      ) => unknown)
    | MockCallService;
}

/** Build a strongly typed `HomeAssistant` stub with optional WS/service overrides. */
export function makeMockHass(options: MockHassOptions = {}): HomeAssistant {
  const { callWS: wsOpt, callService: svcOpt, ...rest } = options;
  const callWS = wsOpt && "mock" in wsOpt ? wsOpt : mockCallWS(wsOpt ?? (async () => ({})));
  const callService =
    svcOpt === undefined ? undefined : "mock" in svcOpt ? svcOpt : mockCallService(svcOpt);
  return {
    language: "en",
    states: {},
    ...rest,
    callWS,
    ...(callService ? { callService } : {}),
  };
}

interface SubHassOptions extends Omit<MockHassOptions, "connection"> {
  /** Extra fields to merge onto `hass.connection` (e.g. `addEventListener`). */
  connectionExtra?: Partial<HassConnection>;
  /** Custom `unsubscribe` mock returned by `subscribeMessage`. */
  unsubscribe?: Mock;
}

interface SubHassHandle<T> {
  hass: HomeAssistant;
  push: (next: T) => void;
  callWS: MockCallWS;
  callService: MockCallService;
  unsubscribe: Mock;
  subscribeMessage: Mock;
}

/**
 * Build a `HomeAssistant` mock wired with `connection.subscribeMessage` that
 * immediately emits `initialPayload` and returns a `push(next)` helper.
 */
export function makeSubHass<T>(initialPayload: T, options: SubHassOptions = {}): SubHassHandle<T> {
  const {
    callWS: wsOpt,
    callService: svcOpt,
    connectionExtra,
    unsubscribe: unsubOpt,
    ...rest
  } = options;
  let latest = initialPayload;
  let pushCb: ((payload: T) => void) | null = null;
  const unsubscribe = unsubOpt ?? vi.fn();
  const subscribeMessage = vi.fn(async (cb: (event: unknown) => void) => {
    pushCb = cb as (payload: T) => void;
    pushCb(latest);
    return unsubscribe;
  });
  const callWS = wsOpt && "mock" in wsOpt ? wsOpt : mockCallWS(wsOpt ?? (async () => latest));
  const callService =
    svcOpt && "mock" in svcOpt ? svcOpt : mockCallService(svcOpt ?? (async () => ({})));
  const initialLang =
    typeof initialPayload === "object" &&
    initialPayload !== null &&
    "language" in initialPayload &&
    typeof (initialPayload as { language?: unknown }).language === "string"
      ? (initialPayload as { language: string }).language
      : "en";
  const hass: HomeAssistant = {
    language: initialLang,
    states: {},
    ...rest,
    connection: {
      subscribeMessage: subscribeMessage as unknown as HassConnection["subscribeMessage"],
      ...connectionExtra,
    },
    callWS,
    callService,
  };
  return {
    hass,
    push: (next: T) => {
      latest = next;
      pushCb?.(next);
    },
    callWS,
    callService,
    unsubscribe,
    subscribeMessage,
  };
}

interface EventCapture<T = unknown> {
  events: T[];
  rawEvents: CustomEvent<T>[];
  stop: () => void;
}

/** Capture CustomEvent details (e.g. `hass-more-info`, `location-changed`, `hass-notification`). */
export function captureEvents<T = unknown>(
  target: EventTarget,
  eventType: string,
): EventCapture<T> {
  const events: T[] = [];
  const rawEvents: CustomEvent<T>[] = [];
  const listener = (ev: Event) => {
    const custom = ev as CustomEvent<T>;
    rawEvents.push(custom);
    events.push(custom.detail);
  };
  target.addEventListener(eventType, listener);
  return {
    events,
    rawEvents,
    stop: () => target.removeEventListener(eventType, listener),
  };
}

// Capture native scheduling primitives before any test installs vi.useFakeTimers(),
// so settle() flushes microtasks and one real macrotask turn without deadlocking.
const _nativeSetImmediate =
  typeof globalThis.setImmediate === "function" ? globalThis.setImmediate.bind(globalThis) : null;
const _nativeSetTimeout = globalThis.setTimeout.bind(globalThis);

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
  if (_nativeSetImmediate) {
    await new Promise<void>((resolve) => {
      _nativeSetImmediate(resolve);
    });
  } else {
    await new Promise<void>((resolve) => {
      _nativeSetTimeout(resolve, 0);
    });
  }
  await flush();
}

interface MountableCard extends HTMLElement {
  setConfig(config: never): void;
  hass?: HomeAssistant | null;
}

/** Create, configure, optionally bind `hass`, and attach a custom card element to `document.body`. */
export function mountCard<T extends MountableCard>(
  tag: string,
  config: Parameters<T["setConfig"]>[0] | undefined,
  hass: HomeAssistant,
  options?: { clientWidth?: number },
): T & { hass: HomeAssistant };
export function mountCard<T extends MountableCard>(
  tag: string,
  config?: Parameters<T["setConfig"]>[0],
  hass?: HomeAssistant | null,
  options?: { clientWidth?: number },
): T;
export function mountCard<T extends MountableCard>(
  tag: string,
  config?: Parameters<T["setConfig"]>[0],
  hass?: HomeAssistant | null,
  options?: { clientWidth?: number },
): T {
  const el = document.createElement(tag) as T;
  if (options?.clientWidth !== undefined) {
    Object.defineProperty(el, "clientWidth", { value: options.clientWidth, configurable: true });
  }
  if (config !== undefined) {
    (el.setConfig as (cfg: unknown) => void)(config);
  }
  if (hass !== undefined) {
    el.hass = hass;
  }
  document.body.appendChild(el);
  return el;
}
