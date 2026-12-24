/**
 * Reactive controller owning Recorder history/statistics WS fetching,
 * periodic polling, `visibilitychange` refresh, stale-window tracking,
 * and unified reset semantics for `custom:meltem-climate-chart-card`.
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

import { IntervalController } from "../../controllers/interval.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import type { ClimateHistoryMetaPayload, HomeAssistant } from "../../types.ts";
import {
  type ChartPoint,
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

const _VISIBILITY_REFRESH_MIN_MS = 60_000;

export interface ChartSeriesHostCallbacks {
  getHass: () => HomeAssistant | null;
  getMeta: () => ClimateHistoryMetaPayload | null;
  getMetric: () => MeltemChartMetric;
  getRange: () => MeltemChartRange;
  getEffectiveHumidityMode: (meta: ClimateHistoryMetaPayload | null) => HumidityChartMode;
  getLang: () => string;
  serverNowMs: () => number;
  onBeforeFetch: () => void;
  onSeriesChanged: () => void;
}

export class ChartSeriesController implements ReactiveController {
  private readonly _host: ReactiveControllerHost;
  private readonly _cb: ChartSeriesHostCallbacks;
  private readonly _poll: IntervalController;

  public seriesMap: Record<string, ChartPoint[]> = {};
  public windowStartMs: number;
  public windowEndMs: number;
  public seriesWindowStartMs: number;
  public seriesWindowEndMs: number;
  public loadingSeries = false;
  public recorderUnavailable = false;
  public seriesError: string | null = null;
  public seriesMetric: MeltemChartMetric = "airflow";
  public seriesHumidityMode: HumidityChartMode = "rh";
  public seriesRange: MeltemChartRange = "24h";
  public seriesTargetKey = "";

  private _fetchedSeriesKey = "";
  private _inFlightSeriesKey = "";
  private _seriesSeq = 0;
  private _lastDisplayUnit = "";

  private readonly _onVisibilityChange = (): void => {
    if (typeof document === "undefined" || document.hidden) return;
    if (!this._cb.getMeta()?.found || this.loadingSeries) return;
    if (this._cb.serverNowMs() - this.seriesWindowEndMs >= _VISIBILITY_REFRESH_MIN_MS) {
      void this.fetchSeries(true);
    }
  };

  constructor(host: ReactiveControllerHost, callbacks: ChartSeriesHostCallbacks) {
    this._host = host;
    this._cb = callbacks;
    const now = Date.now();
    this.windowEndMs = now;
    this.windowStartMs = now - 24 * 3_600_000;
    this.seriesWindowEndMs = this.windowEndMs;
    this.seriesWindowStartMs = this.windowStartMs;
    this._poll = new IntervalController(host);
    host.addController(this);
  }

  hostConnected(): void {
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this._onVisibilityChange);
    }
    if (!this._poll.running) {
      this._poll.ensure(() => {
        if (this._cb.getMeta()?.found && (typeof document === "undefined" || !document.hidden)) {
          void this.fetchSeries(true);
        }
      }, HISTORY_REFRESH_MS);
    }
    if (this._cb.getMeta()?.found) {
      void this.fetchSeries(false);
    }
  }

  hostDisconnected(): void {
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this._onVisibilityChange);
    }
    this._seriesSeq += 1;
    this._inFlightSeriesKey = "";
    this.loadingSeries = false;
    this._poll.stop();
  }

  /** Reset cached series data and cancel any in-flight Recorder request. */
  public reset(opts?: { clearTargetKey?: boolean }): void {
    this._seriesSeq += 1;
    this.seriesMap = {};
    this._fetchedSeriesKey = "";
    this._inFlightSeriesKey = "";
    if (opts?.clearTargetKey) {
      this.seriesTargetKey = "";
    }
    this.loadingSeries = false;
    this.recorderUnavailable = false;
    this.seriesError = null;
    this._cb.onSeriesChanged();
    this._host.requestUpdate();
  }

  /** Clear cached error/fetch keys ahead of an explicit user retry. */
  public clearForRetry(): void {
    this.seriesError = null;
    this.recorderUnavailable = false;
    this._fetchedSeriesKey = "";
    this._inFlightSeriesKey = "";
    this._host.requestUpdate();
  }

  /** Refetch series automatically when an HA entity's display unit changes at runtime. */
  public syncDisplayUnit(hass: HomeAssistant): void {
    const meta = this._cb.getMeta();
    if (!meta?.found) return;
    const effHum = this._cb.getEffectiveHumidityMode(meta);
    const nextUnit = resolveMetricDisplayUnit(
      this._cb.getMetric(),
      meta,
      hass.states,
      effHum,
      hass.config?.unit_system?.temperature,
    );
    if (this._lastDisplayUnit && nextUnit !== this._lastDisplayUnit) {
      this._lastDisplayUnit = nextUnit;
      void this.fetchSeries(false);
    } else {
      this._lastDisplayUnit = nextUnit;
    }
  }

  public async fetchSeries(force: boolean): Promise<void> {
    const hass = this._cb.getHass();
    const meta = this._cb.getMeta();
    if (!hass || typeof hass.callWS !== "function" || !meta?.found) return;

    const reqMetric = this._cb.getMetric();
    const reqRange = this._cb.getRange();
    const reqHumidityMode = this._cb.getEffectiveHumidityMode(meta);
    const activeSeries = seriesForMetric(reqMetric, meta, reqHumidityMode);
    const entityIds = activeSeries
      .map((s) => seriesEntityId(s, meta))
      .filter((eid): eid is string => Boolean(eid));

    const reqTargetKey = `${meta.scope}|${meta.unit_key ?? ""}`;
    const displayUnit = resolveMetricDisplayUnit(
      reqMetric,
      meta,
      hass.states,
      reqHumidityMode,
      hass.config?.unit_system?.temperature,
    );
    this._lastDisplayUnit = displayUnit;

    if (entityIds.length === 0) {
      this._seriesSeq += 1;
      this.seriesMap = {};
      this.seriesMetric = reqMetric;
      this.seriesHumidityMode = reqHumidityMode;
      this.seriesRange = reqRange;
      this.seriesTargetKey = reqTargetKey;
      this._fetchedSeriesKey = `${reqTargetKey}|${reqMetric}|${reqHumidityMode}|${reqRange}||${displayUnit}`;
      this._inFlightSeriesKey = "";
      this.loadingSeries = false;
      this.recorderUnavailable = false;
      this.seriesError = null;
      this._cb.onSeriesChanged();
      this._host.requestUpdate();
      return;
    }

    const seriesKey = `${reqTargetKey}|${reqMetric}|${reqHumidityMode}|${reqRange}|${entityIds.join(",")}|${displayUnit}`;
    if (!force && seriesKey === this._fetchedSeriesKey) {
      if (this._inFlightSeriesKey !== "" || this.loadingSeries) {
        this._seriesSeq += 1;
        this._inFlightSeriesKey = "";
        this.loadingSeries = false;
        this.windowStartMs = this.seriesWindowStartMs;
        this.windowEndMs = this.seriesWindowEndMs;
        this._host.requestUpdate();
      }
      return;
    }
    if (!force && seriesKey === this._inFlightSeriesKey) {
      return;
    }
    if (this.seriesError !== null || this.recorderUnavailable) {
      this._fetchedSeriesKey = "";
    }
    this._inFlightSeriesKey = seriesKey;

    const seq = ++this._seriesSeq;
    this.loadingSeries = true;
    this.recorderUnavailable = false;
    this.seriesError = null;
    this._cb.onBeforeFetch();

    const endMs = this._cb.serverNowMs();
    const startMs = endMs - RANGE_HOURS[reqRange] * 3_600_000;
    this.windowStartMs = startMs;
    this.windowEndMs = endMs;
    this._host.requestUpdate();

    try {
      const nextMap: Record<string, ChartPoint[]> = {};
      if (isStatisticsRange(reqRange)) {
        const period = reqRange === "30d" ? "day" : "hour";
        const gapMs = reqRange === "30d" ? STATS_GAP_MS_DAY : STATS_GAP_MS;
        const wsMsg: Record<string, unknown> = {
          type: "recorder/statistics_during_period",
          start_time: new Date(startMs).toISOString(),
          end_time: new Date(endMs).toISOString(),
          statistic_ids: entityIds,
          period,
          types: ["mean", "min", "max", "state"],
        };
        const statUnits = statisticsUnitsForMetric(reqMetric, meta, hass.states, reqHumidityMode);
        if (statUnits) {
          wsMsg.units = statUnits;
        }
        const res = await hass.callWS<Record<string, unknown>>(wsMsg);
        if (seq !== this._seriesSeq) return;
        for (const s of activeSeries) {
          const eid = seriesEntityId(s, meta);
          if (eid) nextMap[s.key] = parseStatisticsSeries(res, eid, gapMs);
        }
      } else {
        const res = await hass.callWS<Record<string, unknown>>({
          type: "history/history_during_period",
          start_time: new Date(startMs).toISOString(),
          end_time: new Date(endMs).toISOString(),
          entity_ids: entityIds,
          include_start_time_state: true,
          minimal_response: true,
          no_attributes: true,
          significant_changes_only: false,
        });
        if (seq !== this._seriesSeq) return;
        for (const s of activeSeries) {
          const eid = seriesEntityId(s, meta);
          if (eid) {
            nextMap[s.key] = downsampleSeries(
              parseHistorySeries(res, eid, startMs),
              MAX_DOWNSAMPLE_BUCKETS,
            );
          }
        }
      }
      this._fetchedSeriesKey = seriesKey;
      this.seriesMetric = reqMetric;
      this.seriesHumidityMode = reqHumidityMode;
      this.seriesRange = reqRange;
      this.seriesTargetKey = reqTargetKey;
      this.seriesWindowStartMs = startMs;
      this.seriesWindowEndMs = endMs;
      this.seriesMap = nextMap;
      this._cb.onSeriesChanged();
    } catch (err) {
      if (seq !== this._seriesSeq) return;
      this._fetchedSeriesKey = seriesKey;
      this.seriesMetric = reqMetric;
      this.seriesHumidityMode = reqHumidityMode;
      this.seriesRange = reqRange;
      this.seriesTargetKey = reqTargetKey;
      this.seriesWindowStartMs = startMs;
      this.seriesWindowEndMs = endMs;
      this.seriesMap = {};
      this._cb.onSeriesChanged();
      if (isRecorderUnavailableError(err)) {
        this.recorderUnavailable = true;
      } else {
        this.seriesError = extractHaErrorMessage(err, undefined, this._cb.getLang());
      }
    } finally {
      if (seq === this._seriesSeq) {
        this._inFlightSeriesKey = "";
        this.loadingSeries = false;
        this._host.requestUpdate();
      }
    }
  }
}
