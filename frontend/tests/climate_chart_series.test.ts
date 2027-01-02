import type { ReactiveController } from "lit";
import { describe, expect, it, vi } from "vitest";

import {
  HISTORY_REFRESH_MS,
  type HumidityChartMode,
  type MeltemChartMetric,
  type MeltemChartRange,
} from "../src/cards/climate_chart/climate-chart-logic.ts";
import {
  ChartSeriesController,
  type ChartSeriesHost,
} from "../src/cards/climate_chart/climate-chart-series.ts";
import type { ClimateHistoryMetaPayload } from "../src/generated/ws_types.ts";
import type { HassWebSocketMessage, HomeAssistant } from "../src/types.ts";
import { makeClimateHistoryMeta as sampleMeta, TEST_NOW_MS } from "./helpers/fixtures.ts";
import { createDeferred, type Deferred, makeMockHass, mockCallWS } from "./helpers/hass.ts";

describe("ChartSeriesController", () => {
  function createSeriesHarness(opts?: {
    isConnected?: boolean;
    hass?: HomeAssistant | null;
    meta?: ClimateHistoryMetaPayload | null;
    metric?: MeltemChartMetric;
    range?: MeltemChartRange;
    humidityMode?: HumidityChartMode;
    lang?: string;
    serverNowMs?: () => number;
  }) {
    const controllers: ReactiveController[] = [];
    let connected = opts?.isConnected;
    const requestUpdate = vi.fn();
    const onBeforeFetch = vi.fn();
    const onSeriesChanged = vi.fn();

    const host: ChartSeriesHost & {
      connect: () => void;
      disconnect: () => void;
      requestUpdate: ReturnType<typeof vi.fn>;
    } = {
      get isConnected() {
        return connected;
      },
      addController(c: ReactiveController) {
        controllers.push(c);
      },
      removeController(c: ReactiveController) {
        const idx = controllers.indexOf(c);
        if (idx >= 0) controllers.splice(idx, 1);
      },
      requestUpdate,
      updateComplete: Promise.resolve(true),
      connect() {
        connected = true;
        for (const c of controllers) c.hostConnected?.();
      },
      disconnect() {
        connected = false;
        for (const c of controllers) c.hostDisconnected?.();
      },
    };

    const state = {
      hass: opts?.hass ?? null,
      meta: opts?.meta ?? null,
      metric: opts?.metric ?? ("airflow" as MeltemChartMetric),
      range: opts?.range ?? ("24h" as MeltemChartRange),
      humidityMode: opts?.humidityMode ?? ("rh" as HumidityChartMode),
      lang: opts?.lang ?? "en",
      serverNowMs: opts?.serverNowMs ?? (() => Date.now()),
    };

    const ctrl = new ChartSeriesController(host, {
      getHass: () => state.hass,
      getMeta: () => state.meta,
      getMetric: () => state.metric,
      getRange: () => state.range,
      getEffectiveHumidityMode: () => state.humidityMode,
      getLang: () => state.lang,
      serverNowMs: () => state.serverNowMs(),
      onBeforeFetch,
      onSeriesChanged,
    });

    return { host, state, ctrl, requestUpdate, onBeforeFetch, onSeriesChanged };
  }

  it("gates fetches while disconnected, guards missing transport/meta, handles non-finite clocks, and deduplicates empty entities", async () => {
    const callWS = mockCallWS(async () => ({
      "sensor.living_supply_flow": [{ s: "40", lu: (TEST_NOW_MS - 1_800_000) / 1000 }],
    }));
    const hass = makeMockHass({ callWS });
    const h = createSeriesHarness({
      isConnected: false,
      hass,
      meta: sampleMeta(),
      serverNowMs: () => Number.NaN,
    });

    expect(h.ctrl.windowEndMs - h.ctrl.windowStartMs).toBe(24 * 3_600_000);
    expect(h.ctrl.loadingSeries).toBe(false);

    // While disconnected, both fetchSeries and syncDisplayUnit are no-ops.
    await h.ctrl.fetchSeries(false);
    h.ctrl.syncDisplayUnit(hass);
    expect(callWS).not.toHaveBeenCalled();

    // Missing hass, transport-less stub hass, and missing/not-found meta are safe no-ops.
    h.host.connect();
    await Promise.resolve();
    expect(callWS).toHaveBeenCalledTimes(1);
    // Non-finite serverNowMs fell back to Date.now(), producing a finite 24h window.
    expect(Number.isFinite(h.ctrl.seriesWindowEndMs)).toBe(true);
    expect(h.ctrl.seriesWindowEndMs - h.ctrl.seriesWindowStartMs).toBe(24 * 3_600_000);

    h.state.hass = null;
    await h.ctrl.fetchSeries(true);
    h.state.hass = { language: "en", states: {} } as unknown as HomeAssistant;
    await h.ctrl.fetchSeries(true);
    h.state.hass = hass;
    h.state.meta = null;
    await h.ctrl.fetchSeries(true);
    h.ctrl.syncDisplayUnit(hass);
    h.state.meta = sampleMeta({ found: false });
    await h.ctrl.fetchSeries(true);
    h.ctrl.syncDisplayUnit(hass);
    expect(callWS).toHaveBeenCalledTimes(1);

    // Empty entities commit coherent state once, deduplicate repeated calls, and cancel pending fetches.
    const pendingDeferred = createDeferred<Record<string, unknown>>();
    const deferredWS = mockCallWS(() => pendingDeferred.promise);
    h.state.hass = makeMockHass({ callWS: deferredWS });
    h.state.meta = sampleMeta();
    h.state.metric = "temp";
    const pendingFetch = h.ctrl.fetchSeries(false);
    expect(h.ctrl.loadingSeries).toBe(true);

    // Switch to meta with zero entities for current metric -> cancels pending fetch immediately.
    h.state.meta = sampleMeta({ entities: {}, live: {} });
    h.onSeriesChanged.mockClear();
    h.requestUpdate.mockClear();
    await h.ctrl.fetchSeries(false);
    expect(h.ctrl.loadingSeries).toBe(false);
    expect(h.ctrl.seriesMap).toEqual({});
    expect(h.onSeriesChanged).toHaveBeenCalledTimes(1);
    expect(h.requestUpdate).toHaveBeenCalledTimes(1);

    // Stale deferred resolution is discarded cleanly.
    pendingDeferred.resolve({
      "sensor.living_extract_temp": [{ s: "21", lu: TEST_NOW_MS / 1000 }],
    });
    await pendingFetch;
    expect(h.ctrl.seriesMap).toEqual({});

    // Repeated passive fetch on identical empty key is a zero-churn no-op.
    await h.ctrl.fetchSeries(false);
    expect(h.onSeriesChanged).toHaveBeenCalledTimes(1);
    expect(h.requestUpdate).toHaveBeenCalledTimes(1);

    h.host.disconnect();
  });

  it("preserves in-flight forced refreshes across meta pushes, coalesces duplicate fetches, discards stale rejections, and cancels on clearForRetry", async () => {
    const deferred: Array<Deferred<Record<string, unknown>>> = [];
    const callWS = mockCallWS(() => {
      const d = createDeferred<Record<string, unknown>>();
      deferred.push(d);
      return d.promise;
    });

    const observedInCallback: Array<{
      loading: boolean;
      error: string | null;
      unavailable: boolean;
    }> = [];
    const h = createSeriesHarness({
      hass: makeMockHass({ callWS }),
      meta: sampleMeta(),
      serverNowMs: () => TEST_NOW_MS,
    });
    h.onSeriesChanged.mockImplementation(() => {
      observedInCallback.push({
        loading: h.ctrl.loadingSeries,
        error: h.ctrl.seriesError,
        unavailable: h.ctrl.recorderUnavailable,
      });
    });

    // Initial airflow 24h load.
    const initial = h.ctrl.fetchSeries(false);
    // Duplicate passive fetch for same in-flight key coalesces without a second WS call.
    await h.ctrl.fetchSeries(false);
    expect(callWS).toHaveBeenCalledTimes(1);
    // Double hostConnected() while loading does not duplicate or abort the in-flight request.
    h.host.connect();
    expect(callWS).toHaveBeenCalledTimes(1);

    deferred[0].resolve({
      "sensor.living_supply_flow": [{ s: "40", lu: (TEST_NOW_MS - 1_800_000) / 1000 }],
      "sensor.living_extract_flow": [{ s: "38", lu: (TEST_NOW_MS - 1_800_000) / 1000 }],
    });
    await initial;
    expect(h.ctrl.seriesMap.supply_air_flow).toHaveLength(1);
    expect(observedInCallback.at(-1)).toEqual({
      loading: false,
      error: null,
      unavailable: false,
    });

    // Forced refresh of the SAME loaded airflow key must NOT be aborted by a concurrent passive meta push.
    const forcedRefresh = h.ctrl.fetchSeries(true);
    expect(callWS).toHaveBeenCalledTimes(2);
    expect(h.ctrl.loadingSeries).toBe(true);
    await h.ctrl.fetchSeries(false);
    expect(h.ctrl.loadingSeries).toBe(true);
    expect(callWS).toHaveBeenCalledTimes(2);

    deferred[1].resolve({
      "sensor.living_supply_flow": [{ s: "55", lu: (TEST_NOW_MS - 600_000) / 1000 }],
      "sensor.living_extract_flow": [{ s: "55", lu: (TEST_NOW_MS - 600_000) / 1000 }],
    });
    await forcedRefresh;
    expect(h.ctrl.loadingSeries).toBe(false);
    expect(h.ctrl.seriesMap.supply_air_flow[0].v).toBe(55);

    // Switch to temp (pending) -> switch to co2 (pending) -> stale temp REJECTION is discarded.
    h.state.metric = "temp";
    const staleTemp = h.ctrl.fetchSeries(false);
    h.state.metric = "co2";
    const co2Fetch = h.ctrl.fetchSeries(false);
    expect(callWS).toHaveBeenCalledTimes(4);

    deferred[2].reject(new Error("Stale temp timeout"));
    await staleTemp;
    expect(h.ctrl.seriesError).toBeNull();
    expect(h.ctrl.loadingSeries).toBe(true);

    deferred[3].reject(new Error("CO2 DB busy"));
    await co2Fetch;
    expect(h.ctrl.seriesError).toBe("CO2 DB busy");
    expect(observedInCallback.at(-1)).toEqual({
      loading: false,
      error: "CO2 DB busy",
      unavailable: false,
    });

    // Returning to a fresh cached metric (airflow) serves synchronously from FetchCache with 0 extra WS calls.
    h.state.metric = "airflow";
    await h.ctrl.fetchSeries(false);
    expect(callWS).toHaveBeenCalledTimes(4);
    expect(h.ctrl.loadingSeries).toBe(false);
    expect(h.ctrl.seriesMap.supply_air_flow[0].v).toBe(55);

    // Transient errors do NOT lock _fetchedSeriesKey: passive fetchSeries(false) auto-recovers.
    h.state.metric = "co2";
    const co2Retry = h.ctrl.fetchSeries(false);
    expect(callWS).toHaveBeenCalledTimes(5);
    expect(h.ctrl.loadingSeries).toBe(true);
    deferred[4].resolve({
      "sensor.living_co2": [{ s: "720", lu: (TEST_NOW_MS - 600_000) / 1000 }],
    });
    await co2Retry;
    expect(h.ctrl.seriesError).toBeNull();
    expect(h.ctrl.seriesMap.co2_extract_air).toHaveLength(1);

    // clearForRetry cancels an in-flight request on an uncached metric and restores the committed window.
    h.state.metric = "humidity";
    const retryTarget = h.ctrl.fetchSeries(false);
    expect(h.ctrl.loadingSeries).toBe(true);
    h.ctrl.clearForRetry();
    expect(h.ctrl.loadingSeries).toBe(false);
    expect(h.ctrl.windowStartMs).toBe(h.ctrl.seriesWindowStartMs);
    expect(h.ctrl.windowEndMs).toBe(h.ctrl.seriesWindowEndMs);

    deferred[5].resolve({
      "sensor.living_humidity": [{ s: "52", lu: TEST_NOW_MS / 1000 }],
    });
    await retryTarget;
    expect(h.ctrl.seriesMap.humidity_extract_air).toBeUndefined();

    h.host.disconnect();
  });

  it("refreshes stale windows and transient errors on reconnect, and guards poll and visibility callbacks", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(TEST_NOW_MS);
    let failMode: "none" | "transient" | "recorder" = "none";
    const deferred: Array<Deferred<Record<string, unknown>>> = [];
    let deferNext = false;

    const callWS = mockCallWS(async () => {
      if (deferNext) {
        deferNext = false;
        const d = createDeferred<Record<string, unknown>>();
        deferred.push(d);
        return await d.promise;
      }
      if (failMode === "transient") throw new Error("Temporary WS blip");
      if (failMode === "recorder") throw { code: "unknown_command" };
      return {
        "sensor.living_supply_flow": [{ s: "40", lu: (Date.now() - 600_000) / 1000 }],
      };
    });

    const h = createSeriesHarness({
      isConnected: false,
      hass: makeMockHass({ callWS }),
      meta: sampleMeta(),
      serverNowMs: () => Date.now(),
    });

    // Connect -> initial fetch succeeds.
    h.host.connect();
    await vi.waitFor(() => expect(callWS).toHaveBeenCalledTimes(1));
    await Promise.resolve();

    // Quick disconnect/reconnect (< 60s) reuses cached series without re-fetching.
    h.host.disconnect();
    vi.advanceTimersByTime(10_000);
    h.host.connect();
    await Promise.resolve();
    expect(callWS).toHaveBeenCalledTimes(1);

    // Slow disconnect/reconnect (>= 60s) detects stale window and forces a refresh.
    h.host.disconnect();
    vi.advanceTimersByTime(65_000);
    h.host.connect();
    await vi.waitFor(() => expect(callWS).toHaveBeenCalledTimes(2));
    await Promise.resolve();

    // Transient seriesError automatically retries on reconnect even within < 60s.
    failMode = "transient";
    await h.ctrl.fetchSeries(true);
    expect(h.ctrl.seriesError).toBe("Temporary WS blip");
    failMode = "none";
    h.host.disconnect();
    vi.advanceTimersByTime(5_000);
    h.host.connect();
    await vi.waitFor(() => expect(callWS).toHaveBeenCalledTimes(4));
    await Promise.resolve();
    expect(h.ctrl.seriesError).toBeNull();

    // recorderUnavailable stays quiet on rapid (< 60s) reconnect.
    failMode = "recorder";
    await h.ctrl.fetchSeries(true);
    expect(h.ctrl.recorderUnavailable).toBe(true);
    h.host.disconnect();
    vi.advanceTimersByTime(5_000);
    h.host.connect();
    await Promise.resolve();
    expect(callWS).toHaveBeenCalledTimes(5);

    // Poll and visibility callbacks skip when loading or when meta is missing/not-found.
    failMode = "none";
    deferNext = true;
    const inFlight = h.ctrl.fetchSeries(true);
    expect(callWS).toHaveBeenCalledTimes(6);
    vi.advanceTimersByTime(HISTORY_REFRESH_MS);
    document.dispatchEvent(new Event("visibilitychange"));
    await Promise.resolve();
    expect(callWS).toHaveBeenCalledTimes(6);

    deferred[0].resolve({ "sensor.living_supply_flow": [{ s: "45", lu: Date.now() / 1000 }] });
    await inFlight;

    h.state.meta = sampleMeta({ found: false });
    vi.advanceTimersByTime(HISTORY_REFRESH_MS);
    document.dispatchEvent(new Event("visibilitychange"));
    await Promise.resolve();
    expect(callWS).toHaveBeenCalledTimes(6);

    h.host.disconnect();
  });

  it("refetches on runtime display-unit and statistics-units changes, clears unit context on reset, and deduplicates WS entity IDs", async () => {
    const wsMsgs: Array<Readonly<HassWebSocketMessage>> = [];
    const callWS = mockCallWS(async (msg) => {
      wsMsgs.push({ ...msg });
      return {
        "sensor.living_extract_temp": [
          { s: "21.5", lu: (TEST_NOW_MS - 1_800_000) / 1000 },
          { start: TEST_NOW_MS - 3_600_000, mean: 70.5, min: 69, max: 72 },
        ],
        "sensor.shared_flow": [{ s: "42", lu: (TEST_NOW_MS - 1_800_000) / 1000 }],
      };
    });

    const hassC = makeMockHass({
      states: {
        "sensor.living_extract_temp": {
          state: "21.5",
          attributes: { unit_of_measurement: "°C" },
        },
      },
      callWS,
    });
    const h = createSeriesHarness({
      hass: hassC,
      meta: sampleMeta(),
      metric: "temp",
      range: "24h",
      serverNowMs: () => TEST_NOW_MS,
    });

    // Initial fetch in °C; syncing with same unit is a no-op.
    await h.ctrl.fetchSeries(false);
    expect(callWS).toHaveBeenCalledTimes(1);
    h.ctrl.syncDisplayUnit(hassC);
    await Promise.resolve();
    expect(callWS).toHaveBeenCalledTimes(1);

    // Changing entity display unit at runtime (°C -> °F) triggers automatic refetch.
    const hassF = makeMockHass({
      states: {
        "sensor.living_extract_temp": {
          state: "70.7",
          attributes: { unit_of_measurement: "°F" },
        },
      },
      callWS,
    });
    h.state.hass = hassF;
    h.ctrl.syncDisplayUnit(hassF);
    await vi.waitFor(() => expect(callWS).toHaveBeenCalledTimes(2));

    // Statistics range: hydrating entity unit_of_measurement after initial fallback temp unit triggers refetch with `units`.
    const hassFallbackF = makeMockHass({
      config: { unit_system: { temperature: "°F" } },
      states: {},
      callWS,
    });
    h.state.hass = hassFallbackF;
    h.state.range = "7d";
    await h.ctrl.fetchSeries(false);
    expect(callWS).toHaveBeenCalledTimes(3);
    expect(wsMsgs[2].units).toBeUndefined();

    h.state.hass = hassF;
    h.ctrl.syncDisplayUnit(hassF);
    await vi.waitFor(() => expect(callWS).toHaveBeenCalledTimes(4));
    expect(wsMsgs[3].units).toEqual({ temperature: "°F" });

    // reset() clears unit context while preserving seriesTargetKey unless clearTargetKey is set.
    expect(h.ctrl.seriesTargetKey).toBe("room|slave_2");
    h.ctrl.reset();
    expect(h.ctrl.seriesTargetKey).toBe("room|slave_2");
    // syncDisplayUnit right after reset does not trigger a spurious refetch.
    h.ctrl.syncDisplayUnit(hassC);
    await Promise.resolve();
    expect(callWS).toHaveBeenCalledTimes(4);

    h.ctrl.reset({ clearTargetKey: true });
    expect(h.ctrl.seriesTargetKey).toBe("");

    // Duplicate entity IDs across descriptors are sent once to HA Recorder and populate both series keys.
    h.state.meta = sampleMeta({
      entities: {
        supply_air_flow: "sensor.shared_flow",
        extract_air_flow: "sensor.shared_flow",
      },
    });
    h.state.metric = "airflow";
    h.state.range = "24h";
    await h.ctrl.fetchSeries(false);
    expect(wsMsgs[4].entity_ids).toEqual(["sensor.shared_flow"]);
    expect(h.ctrl.seriesMap.supply_air_flow).toHaveLength(1);
    expect(h.ctrl.seriesMap.extract_air_flow).toHaveLength(1);
  });
});
