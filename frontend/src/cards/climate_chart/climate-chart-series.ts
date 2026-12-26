/**
 * Reactive controller owning Recorder history/statistics WS fetching,
 * periodic polling, `visibilitychange` refresh, stale-window tracking,
 * and unified reset semantics for `custom:meltem-climate-chart-card`.
 */

import type { ReactiveController } from "lit";

import { IntervalController, type IntervalHost } from "../../controllers/interval.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import type {
  ClimateHistoryMetaPayload,
  HassWebSocketMessage,
  HomeAssistant,
} from "../../types.ts";
import {
  type ChartPoint,
  type ChartSeriesDescriptor,
  downsampleSeries,
  HISTORY_REFRESH_MS,
  type HumidityChartMode,
  isRecorderUnavailableError,
  isStatisticsRange,
  MAX_DOWNSAMPLE_BUCKETS,
  type MeltemChartMetric,
  type MeltemChartRange,
  parseHistorySeries,
  parseStatisticsSeries,
  RANGE_HOURS,
  resolveMetricDisplayUnit,
  STATS_GAP_MS,
  STATS_GAP_MS_DAY,
  seriesEntityId,
  seriesForMetric,
  statisticsUnitsForMetric,
} from "./climate-chart-logic.ts";

const _MS_PER_HOUR = 3_600_000;
const _VISIBILITY_REFRESH_MIN_MS = 60_000;

export type ChartSeriesHost = IntervalHost;

export interface ChartSeriesHostCallbacks {
  readonly getHass: () => HomeAssistant | null;
  readonly getMeta: () => ClimateHistoryMetaPayload | null;
  readonly getMetric: () => MeltemChartMetric;
  readonly getRange: () => MeltemChartRange;
  readonly getEffectiveHumidityMode: (meta: ClimateHistoryMetaPayload | null) => HumidityChartMode;
  readonly getLang: () => string;
  readonly serverNowMs: () => number;
  readonly onBeforeFetch: () => void;
  readonly onSeriesChanged: () => void;
}

export interface ChartSeriesResetOptions {
  readonly clearTargetKey?: boolean;
}

interface ActiveSeriesPair {
  readonly descriptor: ChartSeriesDescriptor;
  readonly entityId: string;
}

interface DisplayUnitInfo {
  readonly statUnits: Readonly<Record<string, string>> | undefined;
  readonly signature: string;
}

interface SeriesCommitState {
  readonly seriesKey: string;
  readonly metric: MeltemChartMetric;
  readonly humidityMode: HumidityChartMode;
  readonly range: MeltemChartRange;
  readonly targetKey: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly seriesMap: Record<string, ChartPoint[]>;
  readonly recorderUnavailable: boolean;
  readonly seriesError: string | null;
}

interface PreparedSeriesRequest {
  readonly wsMsg: HassWebSocketMessage;
  readonly parse: (res: Record<string, unknown>) => Record<string, ChartPoint[]>;
}

function _buildSeriesKey(
  scope: string,
  unitKey: string,
  metric: MeltemChartMetric,
  humidityMode: HumidityChartMode,
  range: MeltemChartRange,
  activePairs: readonly ActiveSeriesPair[],
  unitSignature: string,
): string {
  return JSON.stringify([
    scope,
    unitKey,
    metric,
    humidityMode,
    range,
    activePairs.map((pair) => [pair.descriptor.key, pair.entityId]),
    unitSignature,
  ]);
}

function _prepareSeriesRequest(
  reqRange: MeltemChartRange,
  startMs: number,
  endMs: number,
  activePairs: readonly ActiveSeriesPair[],
  statUnits: Readonly<Record<string, string>> | undefined,
): PreparedSeriesRequest {
  const entityIds = [...new Set(activePairs.map((pair) => pair.entityId))];
  const startIso = new Date(startMs).toISOString();
  const endIso = new Date(endMs).toISOString();

  if (isStatisticsRange(reqRange)) {
    const period = reqRange === "30d" ? "day" : "hour";
    const gapMs = reqRange === "30d" ? STATS_GAP_MS_DAY : STATS_GAP_MS;
    const wsMsg: HassWebSocketMessage = {
      type: "recorder/statistics_during_period",
      start_time: startIso,
      end_time: endIso,
      statistic_ids: entityIds,
      period,
      types: ["mean", "min", "max", "state"],
    };
    if (statUnits) {
      wsMsg.units = statUnits;
    }
    return {
      wsMsg,
      parse: (res) => {
        const nextMap: Record<string, ChartPoint[]> = {};
        for (const { descriptor, entityId } of activePairs) {
          nextMap[descriptor.key] = parseStatisticsSeries(res, entityId, gapMs);
        }
        return nextMap;
      },
    };
  }

  return {
    wsMsg: {
      type: "history/history_during_period",
      start_time: startIso,
      end_time: endIso,
      entity_ids: entityIds,
      include_start_time_state: true,
      minimal_response: true,
      no_attributes: true,
      significant_changes_only: false,
    },
    parse: (res) => {
      const nextMap: Record<string, ChartPoint[]> = {};
      for (const { descriptor, entityId } of activePairs) {
        nextMap[descriptor.key] = downsampleSeries(
          parseHistorySeries(res, entityId, startMs),
          MAX_DOWNSAMPLE_BUCKETS,
        );
      }
      return nextMap;
    },
  };
}

export class ChartSeriesController implements ReactiveController {
  private readonly _host: ChartSeriesHost;
  private readonly _cb: ChartSeriesHostCallbacks;
  private readonly _poll: IntervalController;

  private _seriesMap: Record<string, ChartPoint[]> = {};
  private _windowStartMs: number;
  private _windowEndMs: number;
  private _seriesWindowStartMs: number;
  private _seriesWindowEndMs: number;
  private _recorderUnavailable = false;
  private _seriesError: string | null = null;
  private _seriesMetric: MeltemChartMetric = "airflow";
  private _seriesHumidityMode: HumidityChartMode = "rh";
  private _seriesRange: MeltemChartRange = "24h";
  private _seriesTargetKey = "";

  private _fetchedSeriesKey = "";
  private _inFlightSeriesKey = "";
  private _seriesSeq = 0;
  private _lastDisplayUnitContext = "";
  private _lastDisplayUnitSig = "";
  private _connected: boolean;

  constructor(host: ChartSeriesHost, callbacks: ChartSeriesHostCallbacks) {
    this._host = host;
    this._cb = callbacks;
    const now = Date.now();
    this._windowEndMs = now;
    this._windowStartMs = now - RANGE_HOURS[this._seriesRange] * _MS_PER_HOUR;
    this._seriesWindowEndMs = this._windowEndMs;
    this._seriesWindowStartMs = this._windowStartMs;
    this._connected = typeof host.isConnected === "boolean" ? host.isConnected : true;
    this._poll = new IntervalController(host);
    host.addController(this);
  }

  get seriesMap(): Readonly<Record<string, ChartPoint[]>> {
    return this._seriesMap;
  }

  get windowStartMs(): number {
    return this._windowStartMs;
  }

  get windowEndMs(): number {
    return this._windowEndMs;
  }

  get seriesWindowStartMs(): number {
    return this._seriesWindowStartMs;
  }

  get seriesWindowEndMs(): number {
    return this._seriesWindowEndMs;
  }

  get loadingSeries(): boolean {
    return this._inFlightSeriesKey !== "";
  }

  get recorderUnavailable(): boolean {
    return this._recorderUnavailable;
  }

  get seriesError(): string | null {
    return this._seriesError;
  }

  get seriesMetric(): MeltemChartMetric {
    return this._seriesMetric;
  }

  get seriesHumidityMode(): HumidityChartMode {
    return this._seriesHumidityMode;
  }

  get seriesRange(): MeltemChartRange {
    return this._seriesRange;
  }

  get seriesTargetKey(): string {
    return this._seriesTargetKey;
  }

  private _resolvedNowMs(): number {
    const raw = this._cb.serverNowMs();
    return Number.isFinite(raw) ? raw : Date.now();
  }

  private _resolveDisplayUnitInfo(
    metric: MeltemChartMetric,
    range: MeltemChartRange,
    meta: ClimateHistoryMetaPayload,
    hass: HomeAssistant,
    humidityMode: HumidityChartMode,
  ): DisplayUnitInfo {
    const displayUnit = resolveMetricDisplayUnit(
      metric,
      meta,
      hass.states,
      humidityMode,
      hass.config?.unit_system?.temperature,
    );
    const statUnits = isStatisticsRange(range)
      ? statisticsUnitsForMetric(metric, meta, hass.states, humidityMode)
      : undefined;
    return {
      statUnits,
      signature: statUnits ? `${displayUnit}\0${JSON.stringify(statUnits)}` : displayUnit,
    };
  }

  private _commitSeriesState(next: SeriesCommitState): void {
    this._fetchedSeriesKey = next.seriesKey;
    this._inFlightSeriesKey = "";
    this._seriesMetric = next.metric;
    this._seriesHumidityMode = next.humidityMode;
    this._seriesRange = next.range;
    this._seriesTargetKey = next.targetKey;
    this._windowStartMs = next.startMs;
    this._windowEndMs = next.endMs;
    this._seriesWindowStartMs = next.startMs;
    this._seriesWindowEndMs = next.endMs;
    this._seriesMap = next.seriesMap;
    this._recorderUnavailable = next.recorderUnavailable;
    this._seriesError = next.seriesError;
    this._cb.onSeriesChanged();
  }

  hostConnected(): void {
    this._connected = true;
    this._poll.ensure(
      () => {
        if (this._cb.getMeta()?.found && !this.loadingSeries) {
          void this.fetchSeries(true);
        }
      },
      HISTORY_REFRESH_MS,
      {
        pauseWhenHidden: true,
        onVisible: () => {
          if (!this._cb.getMeta()?.found || this.loadingSeries) return;
          if (this._resolvedNowMs() - this._seriesWindowEndMs >= _VISIBILITY_REFRESH_MIN_MS) {
            void this.fetchSeries(true);
          }
        },
      },
    );
    if (this._cb.getMeta()?.found && !this.loadingSeries) {
      const stale =
        this._fetchedSeriesKey !== "" &&
        this._resolvedNowMs() - this._seriesWindowEndMs >= _VISIBILITY_REFRESH_MIN_MS;
      void this.fetchSeries(stale || this._seriesError !== null);
    }
  }

  hostDisconnected(): void {
    this._connected = false;
    this._seriesSeq += 1;
    this._inFlightSeriesKey = "";
    this._windowStartMs = this._seriesWindowStartMs;
    this._windowEndMs = this._seriesWindowEndMs;
    this._poll.stop();
  }

  /** Reset cached series data and cancel any in-flight Recorder request. */
  public reset(opts?: ChartSeriesResetOptions): void {
    this._seriesSeq += 1;
    this._seriesMap = {};
    this._fetchedSeriesKey = "";
    this._inFlightSeriesKey = "";
    this._lastDisplayUnitContext = "";
    this._lastDisplayUnitSig = "";
    if (opts?.clearTargetKey) {
      this._seriesTargetKey = "";
    }
    this._windowStartMs = this._seriesWindowStartMs;
    this._windowEndMs = this._seriesWindowEndMs;
    this._recorderUnavailable = false;
    this._seriesError = null;
    this._cb.onSeriesChanged();
    this._host.requestUpdate();
  }

  /** Clear cached error/fetch keys and cancel any in-flight request ahead of an explicit retry. */
  public clearForRetry(): void {
    this._seriesSeq += 1;
    this._seriesError = null;
    this._recorderUnavailable = false;
    this._fetchedSeriesKey = "";
    this._inFlightSeriesKey = "";
    this._windowStartMs = this._seriesWindowStartMs;
    this._windowEndMs = this._seriesWindowEndMs;
    this._host.requestUpdate();
  }

  /** Refetch series automatically when an HA entity's display unit changes at runtime. */
  public syncDisplayUnit(hass: HomeAssistant): void {
    if (!this._connected) return;
    const meta = this._cb.getMeta();
    if (!meta?.found) return;
    const metric = this._cb.getMetric();
    const range = this._cb.getRange();
    const effHum = this._cb.getEffectiveHumidityMode(meta);
    const unitContext = `${metric}|${effHum}|${range}`;
    const { signature } = this._resolveDisplayUnitInfo(metric, range, meta, hass, effHum);
    const unitChanged =
      this._lastDisplayUnitContext === unitContext && signature !== this._lastDisplayUnitSig;
    this._lastDisplayUnitContext = unitContext;
    this._lastDisplayUnitSig = signature;
    if (unitChanged) {
      void this.fetchSeries(false);
    }
  }

  public async fetchSeries(force: boolean): Promise<void> {
    if (!this._connected) return;
    const hass = this._cb.getHass();
    const meta = this._cb.getMeta();
    if (!hass || typeof hass.callWS !== "function" || !meta?.found) return;

    const reqMetric = this._cb.getMetric();
    const reqRange = this._cb.getRange();
    const reqHumidityMode = this._cb.getEffectiveHumidityMode(meta);
    const activeSeries = seriesForMetric(reqMetric, meta, reqHumidityMode);
    const activePairs = activeSeries
      .map((descriptor) => ({ descriptor, entityId: seriesEntityId(descriptor, meta) }))
      .filter((pair): pair is ActiveSeriesPair => Boolean(pair.entityId));

    const unitKey = meta.unit_key ?? "";
    const reqTargetKey = `${meta.scope}|${unitKey}`;
    const { statUnits, signature } = this._resolveDisplayUnitInfo(
      reqMetric,
      reqRange,
      meta,
      hass,
      reqHumidityMode,
    );
    this._lastDisplayUnitContext = `${reqMetric}|${reqHumidityMode}|${reqRange}`;
    this._lastDisplayUnitSig = signature;

    const seriesKey = _buildSeriesKey(
      meta.scope,
      unitKey,
      reqMetric,
      reqHumidityMode,
      reqRange,
      activePairs,
      signature,
    );

    if (activePairs.length === 0) {
      if (!force && seriesKey === this._fetchedSeriesKey && !this.loadingSeries) {
        return;
      }
      const endMs = this._resolvedNowMs();
      const startMs = endMs - RANGE_HOURS[reqRange] * _MS_PER_HOUR;
      this._seriesSeq += 1;
      this._commitSeriesState({
        seriesKey,
        metric: reqMetric,
        humidityMode: reqHumidityMode,
        range: reqRange,
        targetKey: reqTargetKey,
        startMs,
        endMs,
        seriesMap: {},
        recorderUnavailable: false,
        seriesError: null,
      });
      this._host.requestUpdate();
      return;
    }

    if (!force && seriesKey === this._fetchedSeriesKey) {
      if (this._inFlightSeriesKey === seriesKey) {
        return;
      }
      if (this._inFlightSeriesKey !== "") {
        this._seriesSeq += 1;
        this._inFlightSeriesKey = "";
        this._windowStartMs = this._seriesWindowStartMs;
        this._windowEndMs = this._seriesWindowEndMs;
        this._host.requestUpdate();
      }
      return;
    }
    if (!force && seriesKey === this._inFlightSeriesKey) {
      return;
    }
    if (this._seriesError !== null || this._recorderUnavailable) {
      this._fetchedSeriesKey = "";
    }
    this._inFlightSeriesKey = seriesKey;

    const seq = ++this._seriesSeq;
    this._recorderUnavailable = false;
    this._seriesError = null;

    const endMs = this._resolvedNowMs();
    const startMs = endMs - RANGE_HOURS[reqRange] * _MS_PER_HOUR;
    this._windowStartMs = startMs;
    this._windowEndMs = endMs;
    this._cb.onBeforeFetch();
    this._host.requestUpdate();

    const prepared = _prepareSeriesRequest(reqRange, startMs, endMs, activePairs, statUnits);

    let result:
      | { readonly ok: true; readonly map: Record<string, ChartPoint[]> }
      | { readonly ok: false; readonly err: unknown };
    try {
      const res = await hass.callWS<Record<string, unknown>>(prepared.wsMsg);
      if (seq !== this._seriesSeq) return;
      result = { ok: true, map: prepared.parse(res) };
    } catch (err) {
      if (seq !== this._seriesSeq) return;
      result = { ok: false, err };
    }

    const commitBase = {
      seriesKey,
      metric: reqMetric,
      humidityMode: reqHumidityMode,
      range: reqRange,
      targetKey: reqTargetKey,
      startMs,
      endMs,
    };
    if (result.ok) {
      this._commitSeriesState({
        ...commitBase,
        seriesMap: result.map,
        recorderUnavailable: false,
        seriesError: null,
      });
    } else {
      const unavailable = isRecorderUnavailableError(result.err);
      this._commitSeriesState({
        ...commitBase,
        seriesMap: {},
        recorderUnavailable: unavailable,
        seriesError: unavailable
          ? null
          : extractHaErrorMessage(result.err, undefined, this._cb.getLang()),
      });
    }
    this._host.requestUpdate();
  }
}
