/**
 * Interactive Ventilation & Climate History Card (`custom:meltem-climate-chart-card`).
 *
 * Displays capability-gated 6h / 24h (`history/history_during_period`) and 7d
 * (`recorder/statistics_during_period`) SVG trend charts for Meltem M-WRG units
 * or whole-house totals:
 * - Airflow (`m³/h`): Supply + Extract + balance Δ
 * - HRV Temperatures (`°C`): Room (extract), Supply, Outdoor, Exhaust + shaded ΔT gain
 * - CO₂ (`ppm`): Room CO₂ + dashed configured `co2_starting_point` line
 * - Humidity (`% RH`): Room + Supply RH + dashed configured `humidity_starting_point` line
 * - HRV Efficiency (`%`): Sensible recovery ratio
 */

import { html, LitElement, nothing, svg, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";

import "../../components/tooltip.ts";
import { IntervalController } from "../../controllers/interval.ts";
import { WidgetDataController } from "../../controllers/widget_data.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import {
  CLIMATE_CHART_CARD_I18N,
  type ClimateChartCardI18nKey,
  COMMON_UI_I18N,
  type CommonUiI18nKey,
} from "../../generated/card_i18n.ts";
import { formatDecimal } from "../../shared/format.ts";
import {
  MV_ALERT_STYLES,
  MV_BUTTON_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_SEGMENTED_STYLES,
  MV_SELECT_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import type { ClimateHistoryMetaPayload, HomeAssistant } from "../../types.ts";
import { renderEmptyState, renderErrorBox, renderPostLoadErrorBanner } from "../chrome.ts";
import { cardMeta } from "../meta.ts";
import { dispatchMoreInfo, resolveCardLang, tCard } from "../shared.ts";
import {
  availableMetricsForMeta,
  buildAreaPath,
  buildLinePath,
  buildMinMaxBandPath,
  buildTempGainPolygonPath,
  type ChartPoint,
  type ChartSeriesDescriptor,
  type ClimateChartCardConfig,
  computeMultiSeriesBounds,
  computeMultiSeriesYDomain,
  downsampleSeries,
  findNearestPointIndex,
  formatAxisTime,
  formatChartValue,
  formatSignedChartDelta,
  formatTooltipTime,
  HISTORY_REFRESH_MS,
  interpolateSeriesAtTimestamp,
  isRecorderUnavailableError,
  MAX_DOWNSAMPLE_BUCKETS,
  METRIC_COLORS,
  METRIC_ICONS,
  type MeltemChartMetric,
  type MeltemChartRange,
  mergeAnchorTimeline,
  PLOT_H,
  PLOT_W,
  parseHistorySeries,
  parseStatisticsSeries,
  RANGE_HOURS,
  resolveLiveEntityValue,
  resolveMetricDisplayUnit,
  resolveYTickDecimals,
  type SeriesBounds,
  STATS_GAP_MS,
  seriesForMetric,
  statisticsUnitsForMetric,
  thresholdForMetric,
  xForTime,
  type YDomain,
  yForValue,
} from "./climate-chart-logic.ts";
import { CLIMATE_CHART_STYLES } from "./climate-chart-styles.ts";

export type { ChartPoint, ClimateChartCardConfig, MeltemChartMetric, MeltemChartRange };

const _RANGES: readonly MeltemChartRange[] = ["6h", "24h", "7d"];
const _X_TICK_FRACS: readonly number[] = [0, 0.25, 0.5, 0.75, 1];
const _HOUSE_SELECTOR_VALUE = "__house__";
const _VISIBILITY_REFRESH_MIN_MS = 60_000;

interface _SeriesRenderItem {
  descriptor: ChartSeriesDescriptor;
  linePath: string;
  areaPath: string;
  overlapOffset: boolean;
}

interface _PlotGeometry {
  cacheKey: string;
  meta: ClimateHistoryMetaPayload;
  seriesMap: Readonly<Record<string, ChartPoint[]>>;
  effectiveMap: Record<string, ChartPoint[]>;
  hasPoints: boolean;
  startMs: number;
  endMs: number;
  threshold: number | null;
  thresholdY: number | null;
  showMinMaxEnv: boolean;
  yDomain: YDomain;
  yDecimals: number;
  widestTick: string;
  anchorPoints: ChartPoint[];
  tempGainPath: string;
  minMaxPath: string;
  seriesItems: _SeriesRenderItem[];
  xLabels: string[];
  bounds: SeriesBounds | null;
}

function _isValidMetric(val: unknown): val is MeltemChartMetric {
  return (
    val === "airflow" || val === "temp" || val === "co2" || val === "humidity" || val === "hrv"
  );
}

function _isValidRange(val: unknown): val is MeltemChartRange {
  return val === "6h" || val === "24h" || val === "7d";
}

function _normalizeConfig(raw: ClimateChartCardConfig | null | undefined): ClimateChartCardConfig {
  if (!raw || typeof raw !== "object") return {};
  const out: ClimateChartCardConfig = {};
  if (typeof raw.type === "string") out.type = raw.type;
  if (raw.scope === "room" || raw.scope === "house") {
    out.scope = raw.scope;
  }
  if (typeof raw.unit === "string") {
    const trimmed = raw.unit.trim();
    if (trimmed) out.unit = trimmed;
  } else if (typeof raw.unit === "number" && Number.isFinite(raw.unit)) {
    out.unit = String(raw.unit);
  }
  if (typeof raw.entity === "string") {
    const trimmed = raw.entity.trim();
    if (trimmed) out.entity = trimmed;
  }
  if (_isValidMetric(raw.default_metric)) out.default_metric = raw.default_metric;
  if (_isValidRange(raw.default_range)) out.default_range = raw.default_range;
  if (typeof raw.show_header === "boolean") out.show_header = raw.show_header;
  if (typeof raw.show_unit_selector === "boolean") {
    out.show_unit_selector = raw.show_unit_selector;
  }
  if (typeof raw.show_profile_badge === "boolean") {
    out.show_profile_badge = raw.show_profile_badge;
  }
  if (typeof raw.compact_title === "boolean") out.compact_title = raw.compact_title;
  if (typeof raw.language === "string" && raw.language.trim()) {
    out.language = raw.language.trim();
  }
  return out;
}

export class MeltemClimateChartCard extends LitElement {
  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_ALERT_STYLES,
    MV_BUTTON_STYLES,
    MV_CHIP_STYLES,
    MV_SEGMENTED_STYLES,
    MV_SELECT_STYLES,
    CLIMATE_CHART_STYLES,
  ];

  static override properties = {
    _config: { state: true },
    _metric: { state: true },
    _range: { state: true },
    _selectedTarget: { state: true },
    _switchingTarget: { state: true },
    _seriesMap: { state: true },
    _windowStartMs: { state: true },
    _windowEndMs: { state: true },
    _loadingSeries: { state: true },
    _recorderUnavailable: { state: true },
    _seriesError: { state: true },
    _hoverIdx: { state: true },
    _liveTick: { state: true },
  };

  static getStubConfig(): ClimateChartCardConfig {
    return cardMeta("meltem-climate-chart-card").stubConfig() as ClimateChartCardConfig;
  }

  static getConfigForm(): Record<string, unknown> {
    return cardMeta("meltem-climate-chart-card").configForm?.() ?? {};
  }

  private readonly _poll = new IntervalController(this);
  private readonly _ctrl: WidgetDataController<ClimateHistoryMetaPayload>;
  private _lastLiveKey = "";
  private _fetchedSeriesKey = "";
  private _inFlightSeriesKey = "";
  private _seriesSeq = 0;
  private _hasConfig = false;
  private _metricChosenByUser = false;
  private _seriesMetric: MeltemChartMetric = "airflow";
  private _seriesRange: MeltemChartRange = "24h";
  private _seriesTargetKey = "";
  private _seriesWindowStartMs: number;
  private _seriesWindowEndMs: number;
  private _cachedMetaEntities: Readonly<Record<string, string>> | null = null;
  private _cachedWatchEntityIds: string[] = [];
  private _plotCache: _PlotGeometry | null = null;
  private _lastDisplayUnit = "";
  private _hoverPinnedByTouch = false;
  private _hoverAnnounceLive = false;
  private _touchTapCandidateIdx: number | null = null;
  private _outsideListening = false;

  private readonly _onVisibilityChange = (): void => {
    if (typeof document === "undefined" || document.hidden) return;
    if (!this._ctrl.data?.found || this._loadingSeries) return;
    if (this._ctrl.serverNowMs() - this._seriesWindowEndMs >= _VISIBILITY_REFRESH_MIN_MS) {
      void this._fetchSeries(true);
    }
  };

  private readonly _onOutsidePointerDown = (ev: Event): void => {
    const plotWrap = this.shadowRoot?.querySelector(".mc-plot-wrap");
    const path = typeof ev.composedPath === "function" ? ev.composedPath() : [];
    if (!plotWrap || !path.includes(plotWrap)) {
      this._clearHover();
    }
  };

  private readonly _onWindowResize = (): void => {
    if (this._hoverIdx !== null) {
      this._syncTooltipPosition();
    }
  };

  declare private _config: ClimateChartCardConfig;
  declare private _metric: MeltemChartMetric;
  declare private _range: MeltemChartRange;
  declare private _selectedTarget: string | null;
  declare private _switchingTarget: boolean;
  declare private _seriesMap: Record<string, ChartPoint[]>;
  declare private _windowStartMs: number;
  declare private _windowEndMs: number;
  declare private _loadingSeries: boolean;
  declare private _recorderUnavailable: boolean;
  declare private _seriesError: string | null;
  declare private _hoverIdx: number | null;
  declare private _liveTick: number;

  constructor() {
    super();
    this._config = {};
    this._metric = "airflow";
    this._range = "24h";
    this._selectedTarget = null;
    this._switchingTarget = false;
    this._seriesMap = {};
    const now = Date.now();
    this._windowEndMs = now;
    this._windowStartMs = now - 24 * 3_600_000;
    this._seriesWindowEndMs = this._windowEndMs;
    this._seriesWindowStartMs = this._windowStartMs;
    this._loadingSeries = false;
    this._recorderUnavailable = false;
    this._seriesError = null;
    this._hoverIdx = null;
    this._liveTick = 0;

    this._ctrl = new WidgetDataController<ClimateHistoryMetaPayload>(this, {
      subscribeType: "meltem_ventilation/subscribe_climate_history_meta",
      fallbackType: "meltem_ventilation/climate_history_meta",
      getParams: () => this._buildWsParams(),
      getWatchKey: () => this._computeWatchKey(),
      onData: (payload) => {
        this._handleMetaData(payload);
      },
    });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this._onVisibilityChange);
    }
    if (!this._poll.running) {
      this._poll.ensure(() => {
        if (this._ctrl.data?.found && (typeof document === "undefined" || !document.hidden)) {
          void this._fetchSeries(true);
        }
      }, HISTORY_REFRESH_MS);
    }
    // Resume any history fetch that was cancelled while detached (no-ops when already settled).
    if (this._ctrl.data?.found) {
      void this._fetchSeries(false);
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this._onVisibilityChange);
    }
    this._clearHover();
    this._seriesSeq += 1;
    this._inFlightSeriesKey = "";
    this._loadingSeries = false;
    this._switchingTarget = false;
    this._poll.stop();
  }

  protected override updated(): void {
    if (this._hoverIdx !== null) {
      this._syncTooltipPosition();
    }
  }

  private _addOutsideHoverListeners(): void {
    if (this._outsideListening || typeof document === "undefined") return;
    this._outsideListening = true;
    document.addEventListener("pointerdown", this._onOutsidePointerDown, true);
    if (typeof window !== "undefined") {
      window.addEventListener("resize", this._onWindowResize, { passive: true });
    }
  }

  private _removeOutsideHoverListeners(): void {
    if (!this._outsideListening || typeof document === "undefined") return;
    this._outsideListening = false;
    document.removeEventListener("pointerdown", this._onOutsidePointerDown, true);
    if (typeof window !== "undefined") {
      window.removeEventListener("resize", this._onWindowResize);
    }
  }

  private _clearHover(): void {
    this._hoverIdx = null;
    this._hoverPinnedByTouch = false;
    this._hoverAnnounceLive = false;
    this._touchTapCandidateIdx = null;
    this._removeOutsideHoverListeners();
  }

  private _syncTooltipPosition(): void {
    const plotWrap = this.shadowRoot?.querySelector<HTMLElement>(".mc-plot-wrap");
    const tooltip = this.shadowRoot?.querySelector<HTMLElement>(".mc-tooltip");
    if (!plotWrap || !tooltip) return;
    const plotW = plotWrap.getBoundingClientRect().width;
    const tipW = tooltip.getBoundingClientRect().width;
    if (plotW <= 0 || tipW <= 0) return;
    const hoverXPct = Number(tooltip.dataset.hoverX ?? "0");
    if (!Number.isFinite(hoverXPct)) return;
    const margin = 4;
    const gap = 10;
    const xPx = (hoverXPct / 100) * plotW;
    const maxOffset = Math.max(margin, plotW - tipW - margin);
    if (hoverXPct > 55) {
      const desiredRight = plotW - xPx + gap;
      const clampedRight = Math.max(margin, Math.min(maxOffset, desiredRight));
      tooltip.style.right = `${Math.round(clampedRight)}px`;
      tooltip.style.left = "auto";
    } else {
      const desiredLeft = xPx + gap;
      const clampedLeft = Math.max(margin, Math.min(maxOffset, desiredLeft));
      tooltip.style.left = `${Math.round(clampedLeft)}px`;
      tooltip.style.right = "auto";
    }
  }

  setConfig(config: ClimateChartCardConfig): void {
    const prev = this._config;
    const isInitial = !this._hasConfig;
    const prevMetric = this._metric;
    const prevRange = this._range;
    this._hasConfig = true;
    this._config = _normalizeConfig(config);

    if (
      this._config.default_metric &&
      (isInitial || this._config.default_metric !== prev.default_metric)
    ) {
      this._metric = this._config.default_metric;
      this._metricChosenByUser = false;
    }
    if (
      this._config.default_range &&
      (isInitial || this._config.default_range !== prev.default_range)
    ) {
      this._range = this._config.default_range;
    }

    const selectorCleared =
      this._config.show_unit_selector !== true && this._selectedTarget !== null;
    const targetChanged =
      selectorCleared ||
      prev.scope !== this._config.scope ||
      prev.unit !== this._config.unit ||
      prev.entity !== this._config.entity;

    if (targetChanged) {
      this._clearHover();
      this._seriesSeq += 1;
      this._selectedTarget = null;
      this._switchingTarget = false;
      this._seriesMap = {};
      this._fetchedSeriesKey = "";
      this._inFlightSeriesKey = "";
      this._seriesTargetKey = "";
      this._loadingSeries = false;
      this._recorderUnavailable = false;
      this._seriesError = null;
      this._plotCache = null;
    }
    this._ctrl.resetForConfig(targetChanged);
    if (!targetChanged && this._ctrl.data?.found) {
      const avail = availableMetricsForMeta(this._ctrl.data);
      if (avail.length > 0 && !avail.includes(this._metric)) {
        this._metric = avail[0];
      }
      if (this._metric !== prevMetric || this._range !== prevRange) {
        this._clearHover();
        void this._fetchSeries(false);
      }
    }
  }

  set hass(hass: HomeAssistant | null | undefined) {
    this._ctrl.setHass(hass);
    if (hass) {
      const nextLive = this._computeLiveKey();
      if (nextLive !== this._lastLiveKey) {
        this._lastLiveKey = nextLive;
        this._liveTick += 1;
        if (this._ctrl.data?.found) {
          const nextUnit = resolveMetricDisplayUnit(this._metric, this._ctrl.data, hass.states);
          if (this._lastDisplayUnit && nextUnit !== this._lastDisplayUnit) {
            this._lastDisplayUnit = nextUnit;
            void this._fetchSeries(false);
          } else {
            this._lastDisplayUnit = nextUnit;
          }
        }
      }
    }
  }

  get hass(): HomeAssistant | null {
    return this._ctrl.hass;
  }

  getCardSize(): number {
    return cardMeta("meltem-climate-chart-card").cardSize;
  }

  getGridOptions(): Record<string, unknown> {
    return { ...cardMeta("meltem-climate-chart-card").gridOptions };
  }

  private _lang(): string {
    return resolveCardLang(this._ctrl.hass, this._config.language);
  }

  private _t(
    key: ClimateChartCardI18nKey,
    params?: Readonly<Record<string, string | number>>,
  ): string {
    return tCard(CLIMATE_CHART_CARD_I18N, this._lang(), key, this._ctrl.data?.labels, params);
  }

  private _common(key: CommonUiI18nKey): string {
    return tCard(COMMON_UI_I18N, this._lang(), key);
  }

  private _buildWsParams(): Record<string, unknown> {
    const params: Record<string, unknown> = { language: this._lang() };
    if (this._selectedTarget === _HOUSE_SELECTOR_VALUE) {
      params.scope = "house";
      return params;
    }
    if (this._selectedTarget) {
      params.scope = "room";
      params.unit = this._selectedTarget;
      return params;
    }
    if (this._config.scope) params.scope = this._config.scope;
    if (this._config.unit) params.unit = this._config.unit;
    if (this._config.entity) params.entity_id = this._config.entity;
    return params;
  }

  private _watchEntityIds(): readonly string[] {
    const entities = this._ctrl.data?.entities ?? null;
    if (entities !== this._cachedMetaEntities) {
      this._cachedMetaEntities = entities;
      this._cachedWatchEntityIds = entities
        ? Object.keys(entities)
            .filter((k) => k !== "airflow_balance")
            .sort()
            .map((k) => entities[k])
            .filter((eid): eid is string => Boolean(eid))
        : [];
    }
    return this._cachedWatchEntityIds;
  }

  private _computeWatchKey(): string {
    const states = this._ctrl.hass?.states;
    if (!states) return "";
    const eids = this._watchEntityIds();
    if (eids.length === 0) return "";
    let key = "";
    for (let i = 0; i < eids.length; i += 1) {
      const st = states[eids[i]];
      const unit = st?.attributes?.unit_of_measurement;
      if (i > 0) key += "|";
      key += `${st?.state ?? ""}@${typeof unit === "string" ? unit : ""}`;
    }
    return key;
  }

  private _computeLiveKey(): string {
    return this._computeWatchKey();
  }

  private _handleMetaData(payload: ClimateHistoryMetaPayload): void {
    this._switchingTarget = false;
    if (!payload.found) {
      this._seriesSeq += 1;
      this._seriesMap = {};
      this._fetchedSeriesKey = "";
      this._inFlightSeriesKey = "";
      this._loadingSeries = false;
      this._recorderUnavailable = false;
      this._seriesError = null;
      this._plotCache = null;
      return;
    }
    const avail = availableMetricsForMeta(payload);
    if (avail.length > 0 && !avail.includes(this._metric)) {
      this._metric = avail[0];
    } else if (
      !this._metricChosenByUser &&
      this._config.default_metric &&
      avail.includes(this._config.default_metric)
    ) {
      this._metric = this._config.default_metric;
    }
    void this._fetchSeries(false);
  }

  private async _fetchSeries(force: boolean): Promise<void> {
    const hass = this._ctrl.hass;
    const meta = this._ctrl.data;
    if (!hass || typeof hass.callWS !== "function" || !meta?.found) return;

    const reqMetric = this._metric;
    const reqRange = this._range;
    const activeSeries = seriesForMetric(reqMetric, meta);
    const entityIds = activeSeries
      .map((s) => meta.entities[s.key])
      .filter((eid): eid is string => Boolean(eid));

    const reqTargetKey = `${meta.scope}|${meta.unit_key ?? ""}`;
    const displayUnit = resolveMetricDisplayUnit(reqMetric, meta, hass.states);
    this._lastDisplayUnit = displayUnit;
    if (entityIds.length === 0) {
      this._seriesSeq += 1;
      this._seriesMap = {};
      this._seriesMetric = reqMetric;
      this._seriesRange = reqRange;
      this._seriesTargetKey = reqTargetKey;
      this._fetchedSeriesKey = `${reqTargetKey}|${reqMetric}|${reqRange}||${displayUnit}`;
      this._inFlightSeriesKey = "";
      this._loadingSeries = false;
      this._recorderUnavailable = false;
      this._seriesError = null;
      this._plotCache = null;
      return;
    }

    const seriesKey = `${reqTargetKey}|${reqMetric}|${reqRange}|${entityIds.join(",")}|${displayUnit}`;
    if (!force && (seriesKey === this._fetchedSeriesKey || seriesKey === this._inFlightSeriesKey)) {
      return;
    }
    this._inFlightSeriesKey = seriesKey;

    const seq = ++this._seriesSeq;
    this._loadingSeries = true;
    this._recorderUnavailable = false;
    this._seriesError = null;
    this._clearHover();

    const endMs = this._ctrl.serverNowMs();
    const startMs = endMs - RANGE_HOURS[reqRange] * 3_600_000;
    this._windowStartMs = startMs;
    this._windowEndMs = endMs;

    try {
      const nextMap: Record<string, ChartPoint[]> = {};
      if (reqRange === "7d") {
        const wsMsg: Record<string, unknown> = {
          type: "recorder/statistics_during_period",
          start_time: new Date(startMs).toISOString(),
          end_time: new Date(endMs).toISOString(),
          statistic_ids: entityIds,
          period: "hour",
          types: ["mean", "min", "max", "state"],
        };
        const statUnits = statisticsUnitsForMetric(reqMetric, meta, hass.states);
        if (statUnits) {
          wsMsg.units = statUnits;
        }
        const res = await hass.callWS<Record<string, unknown>>(wsMsg);
        if (seq !== this._seriesSeq) return;
        for (const s of activeSeries) {
          const eid = meta.entities[s.key];
          if (eid) nextMap[s.key] = parseStatisticsSeries(res, eid);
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
          const eid = meta.entities[s.key];
          if (eid) {
            nextMap[s.key] = downsampleSeries(
              parseHistorySeries(res, eid, startMs),
              MAX_DOWNSAMPLE_BUCKETS,
            );
          }
        }
      }
      this._fetchedSeriesKey = seriesKey;
      this._seriesMetric = reqMetric;
      this._seriesRange = reqRange;
      this._seriesTargetKey = reqTargetKey;
      this._seriesWindowStartMs = startMs;
      this._seriesWindowEndMs = endMs;
      this._seriesMap = nextMap;
      this._plotCache = null;
    } catch (err) {
      if (seq !== this._seriesSeq) return;
      this._fetchedSeriesKey = seriesKey;
      this._seriesMetric = reqMetric;
      this._seriesRange = reqRange;
      this._seriesTargetKey = reqTargetKey;
      this._seriesWindowStartMs = startMs;
      this._seriesWindowEndMs = endMs;
      this._seriesMap = {};
      this._plotCache = null;
      if (isRecorderUnavailableError(err)) {
        this._recorderUnavailable = true;
      } else {
        this._seriesError = extractHaErrorMessage(err, undefined, this._lang());
      }
    } finally {
      if (seq === this._seriesSeq) {
        this._inFlightSeriesKey = "";
        this._loadingSeries = false;
      }
    }
  }

  private _selectMetric(metric: MeltemChartMetric): void {
    if (this._metric === metric) return;
    this._metric = metric;
    this._metricChosenByUser = true;
    this._clearHover();
    void this._fetchSeries(false);
  }

  private _selectRange(range: MeltemChartRange): void {
    if (this._range === range) return;
    this._range = range;
    this._clearHover();
    void this._fetchSeries(false);
  }

  private _handleTabKeydown(
    ev: KeyboardEvent,
    availMetrics: readonly MeltemChartMetric[],
    currentIdx: number,
  ): void {
    if (availMetrics.length <= 1) return;
    const isRtl =
      typeof getComputedStyle === "function" && getComputedStyle(this).direction === "rtl";
    let nextIdx: number | null = null;
    if (ev.key === "ArrowRight") {
      nextIdx = isRtl
        ? (currentIdx - 1 + availMetrics.length) % availMetrics.length
        : (currentIdx + 1) % availMetrics.length;
    } else if (ev.key === "ArrowLeft") {
      nextIdx = isRtl
        ? (currentIdx + 1) % availMetrics.length
        : (currentIdx - 1 + availMetrics.length) % availMetrics.length;
    } else if (ev.key === "Home") {
      nextIdx = 0;
    } else if (ev.key === "End") {
      nextIdx = availMetrics.length - 1;
    }
    if (nextIdx === null) return;
    ev.preventDefault();
    const nextMetric = availMetrics[nextIdx];
    this._selectMetric(nextMetric);
    void this.updateComplete.then(() => {
      this.shadowRoot?.getElementById(`mc-tab-${nextMetric}`)?.focus();
    });
  }

  private _onUnitSelectChange(ev: Event): void {
    const val = (ev.target as HTMLSelectElement | null)?.value;
    if (!val) return;
    const currentEffective =
      this._selectedTarget ??
      (this._ctrl.data?.scope === "house"
        ? _HOUSE_SELECTOR_VALUE
        : (this._ctrl.data?.unit_key ?? ""));
    if (val === currentEffective && !this._ctrl.error) return;
    this._clearHover();
    this._seriesSeq += 1;
    this._selectedTarget = val;
    this._switchingTarget = true;
    this._seriesMap = {};
    this._fetchedSeriesKey = "";
    this._inFlightSeriesKey = "";
    this._seriesTargetKey = "";
    this._loadingSeries = false;
    this._recorderUnavailable = false;
    this._seriesError = null;
    this._plotCache = null;
    this._ctrl.resetForConfig(false, true);
  }

  private _onMetaRetryClick(): void {
    this._seriesError = null;
    this._recorderUnavailable = false;
    this._fetchedSeriesKey = "";
    this._inFlightSeriesKey = "";
    this._ctrl.retry();
  }

  private _onSeriesRetryClick(): void {
    this._seriesError = null;
    this._recorderUnavailable = false;
    this._fetchedSeriesKey = "";
    this._inFlightSeriesKey = "";
    if (!this._ctrl.data || this._ctrl.error) {
      this._ctrl.retry();
    } else {
      void this._fetchSeries(true);
    }
  }

  private _effectiveSeriesMap(
    renderMetric: MeltemChartMetric,
    activeSeries: readonly ChartSeriesDescriptor[],
    displayUnit: string,
  ): Record<string, ChartPoint[]> {
    const out: Record<string, ChartPoint[]> = {};
    const meta = this._ctrl.data;
    const states = this._ctrl.hass?.states;
    const currentTargetKey = meta ? `${meta.scope}|${meta.unit_key ?? ""}` : "";
    const canAppendLive =
      this._seriesMetric === renderMetric && this._seriesTargetKey === currentTargetKey;
    const nowMs = Math.max(this._ctrl.serverNowMs(), this._seriesWindowEndMs);
    for (const s of activeSeries) {
      const pts = [...(this._seriesMap[s.key] ?? [])];
      if (canAppendLive && pts.length > 0) {
        const liveVal = resolveLiveEntityValue(s.key, states, meta, displayUnit);
        if (!liveVal.unavailable && liveVal.value !== null) {
          const lastPt = pts[pts.length - 1];
          const liveTs = Math.max(nowMs, lastPt.t);
          if (liveTs - lastPt.t > 1_000) {
            const hasGap =
              Boolean(lastPt.gapAfter) ||
              (this._seriesRange === "7d" && liveTs - lastPt.t > STATS_GAP_MS);
            pts.push(
              hasGap
                ? { t: liveTs, v: liveVal.value, gapBefore: true }
                : { t: liveTs, v: liveVal.value },
            );
          }
        }
      }
      out[s.key] = pts;
    }
    return out;
  }

  private _effectiveEndMs(seriesMap: Readonly<Record<string, readonly ChartPoint[]>>): number {
    let end = Object.values(seriesMap).some((p) => p.length > 0)
      ? this._seriesWindowEndMs
      : this._windowEndMs;
    for (const pts of Object.values(seriesMap)) {
      if (pts.length > 0) {
        end = Math.max(end, pts[pts.length - 1].t);
      }
    }
    return end;
  }

  private _getPlotGeometry(
    meta: ClimateHistoryMetaPayload,
    renderMetric: MeltemChartMetric,
    activeSeries: readonly ChartSeriesDescriptor[],
    lang: string,
    displayUnit: string,
  ): _PlotGeometry {
    const cacheKey = [
      renderMetric,
      this._metric,
      this._range,
      this._seriesMetric,
      this._seriesRange,
      this._seriesTargetKey,
      this._seriesWindowStartMs,
      this._seriesWindowEndMs,
      this._windowEndMs,
      this._liveTick,
      lang,
      displayUnit,
    ].join("|");
    const cached = this._plotCache;
    if (
      cached &&
      cached.cacheKey === cacheKey &&
      cached.meta === meta &&
      cached.seriesMap === this._seriesMap
    ) {
      return cached;
    }

    const effectiveMap = this._effectiveSeriesMap(renderMetric, activeSeries, displayUnit);
    const hasPoints = Object.values(effectiveMap).some((pts) => pts.length > 0);
    const startMs = this._seriesWindowStartMs;
    const endMs = this._effectiveEndMs(effectiveMap);
    const threshold = thresholdForMetric(renderMetric, meta);
    const primaryKey = activeSeries[0]?.key ?? "";
    const showMinMaxEnv =
      this._seriesRange === "7d" &&
      activeSeries.length === 1 &&
      Boolean(primaryKey) &&
      (effectiveMap[primaryKey]?.some((p) => p.min !== undefined && p.max !== undefined) ?? false);

    const yDomain = computeMultiSeriesYDomain(
      renderMetric,
      effectiveMap,
      threshold,
      showMinMaxEnv,
      displayUnit,
    );
    const yDecimals = resolveYTickDecimals(renderMetric, yDomain.ticks);
    const widestTick = yDomain.ticks.reduce((best, tick) => {
      const txt = formatDecimal(tick, yDecimals, lang);
      return txt.length > best.length ? txt : best;
    }, "");
    const orderedKeys = activeSeries.map((s) => s.key);
    const anchorPoints = mergeAnchorTimeline(effectiveMap, orderedKeys);
    const thresholdY =
      threshold !== null && threshold >= yDomain.min && threshold <= yDomain.max
        ? yForValue(threshold, yDomain)
        : null;

    const showTempGain =
      renderMetric === "temp" &&
      (effectiveMap.supply_air_temperature?.length ?? 0) >= 2 &&
      (effectiveMap.outdoor_air_temperature?.length ?? 0) > 0;
    const tempGainPath = showTempGain
      ? buildTempGainPolygonPath(
          effectiveMap.supply_air_temperature ?? [],
          effectiveMap.outdoor_air_temperature ?? [],
          startMs,
          endMs,
          yDomain,
        )
      : "";
    const minMaxPath = showMinMaxEnv
      ? buildMinMaxBandPath(effectiveMap[primaryKey] ?? [], startMs, endMs, yDomain)
      : "";

    const supplyPts = effectiveMap.supply_air_flow ?? [];
    const seriesItems: _SeriesRenderItem[] = [];
    for (const s of activeSeries) {
      const pts = effectiveMap[s.key] ?? [];
      if (pts.length === 0) continue;
      const linePath = buildLinePath(pts, startMs, endMs, yDomain);
      const areaPath = s.areaFill ? buildAreaPath(pts, startMs, endMs, yDomain) : "";
      let overlapOffset = false;
      if (renderMetric === "airflow" && s.key === "extract_air_flow" && supplyPts.length > 0) {
        let matched = 0;
        for (const pt of pts) {
          const supVal = interpolateSeriesAtTimestamp(supplyPts, pt.t, false);
          if (supVal !== null && Math.abs(pt.v - supVal) < 0.6) {
            matched += 1;
          }
        }
        overlapOffset = matched >= Math.ceil(pts.length * 0.5);
      }
      seriesItems.push({ descriptor: s, linePath, areaPath, overlapOffset });
    }

    const xLabels = _X_TICK_FRACS.map((f) =>
      formatAxisTime(startMs + f * (endMs - startMs), this._seriesRange, lang),
    );
    const bounds = hasPoints ? computeMultiSeriesBounds(effectiveMap, showMinMaxEnv) : null;

    const geom: _PlotGeometry = {
      cacheKey,
      meta,
      seriesMap: this._seriesMap,
      effectiveMap,
      hasPoints,
      startMs,
      endMs,
      threshold,
      thresholdY,
      showMinMaxEnv,
      yDomain,
      yDecimals,
      widestTick,
      anchorPoints,
      tempGainPath,
      minMaxPath,
      seriesItems,
      xLabels,
      bounds,
    };
    this._plotCache = geom;
    return geom;
  }

  private _resolvePointerIndex(
    ev: PointerEvent,
    anchorPoints: readonly ChartPoint[],
    startMs: number,
    endMs: number,
  ): number | null {
    if (anchorPoints.length === 0) return null;
    const el = ev.currentTarget as HTMLElement | null;
    if (!el) return null;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return null;
    const frac = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
    const targetMs = startMs + frac * (endMs - startMs);
    return findNearestPointIndex(anchorPoints, targetMs);
  }

  private _handlePointerDown(
    ev: PointerEvent,
    anchorPoints: readonly ChartPoint[],
    startMs: number,
    endMs: number,
  ): void {
    const idx = this._resolvePointerIndex(ev, anchorPoints, startMs, endMs);
    if (idx === null) return;
    if (ev.pointerType === "touch") {
      this._touchTapCandidateIdx = this._hoverPinnedByTouch && this._hoverIdx === idx ? idx : null;
      this._hoverPinnedByTouch = true;
      this._hoverAnnounceLive = true;
      this._hoverIdx = idx;
      this._addOutsideHoverListeners();
    } else {
      this._hoverPinnedByTouch = false;
      this._hoverAnnounceLive = false;
      this._touchTapCandidateIdx = null;
      this._removeOutsideHoverListeners();
      this._hoverIdx = idx;
    }
  }

  private _handlePointerMove(
    ev: PointerEvent,
    anchorPoints: readonly ChartPoint[],
    startMs: number,
    endMs: number,
  ): void {
    if (ev.pointerType === "touch" && ev.buttons === 0) return;
    const idx = this._resolvePointerIndex(ev, anchorPoints, startMs, endMs);
    if (idx === null) return;
    if (ev.pointerType === "touch" && idx !== this._touchTapCandidateIdx) {
      this._touchTapCandidateIdx = null;
    }
    this._hoverAnnounceLive = false;
    this._hoverIdx = idx;
  }

  private _handlePointerUp(ev: PointerEvent): void {
    if (ev.pointerType === "touch" && this._touchTapCandidateIdx !== null) {
      this._clearHover();
      return;
    }
    this._touchTapCandidateIdx = null;
  }

  private _handlePlotKeydown(ev: KeyboardEvent, anchorPoints: readonly ChartPoint[]): void {
    if (anchorPoints.length === 0) return;
    if (ev.key === "Escape") {
      this._clearHover();
      return;
    }
    if (ev.key === "Home") {
      ev.preventDefault();
      this._hoverAnnounceLive = true;
      this._hoverIdx = 0;
      return;
    }
    if (ev.key === "End") {
      ev.preventDefault();
      this._hoverAnnounceLive = true;
      this._hoverIdx = anchorPoints.length - 1;
      return;
    }
    const step = ev.shiftKey ? 10 : 1;
    if (ev.key === "ArrowLeft") {
      ev.preventDefault();
      this._hoverAnnounceLive = true;
      this._hoverIdx =
        this._hoverIdx === null ? anchorPoints.length - 1 : Math.max(0, this._hoverIdx - step);
    } else if (ev.key === "ArrowRight") {
      ev.preventDefault();
      this._hoverAnnounceLive = true;
      this._hoverIdx =
        this._hoverIdx === null ? 0 : Math.min(anchorPoints.length - 1, this._hoverIdx + step);
    }
  }

  private _tabLiveSummary(metric: MeltemChartMetric, meta: ClimateHistoryMetaPayload): string {
    const lang = this._lang();
    const states = this._ctrl.hass?.states;
    const unit = resolveMetricDisplayUnit(metric, meta, states);
    if (metric === "airflow") {
      const sup = resolveLiveEntityValue("supply_air_flow", states, meta, unit).value;
      const ext = resolveLiveEntityValue("extract_air_flow", states, meta, unit).value;
      if (sup !== null && ext !== null) {
        const supFmt = formatChartValue("airflow", sup, lang, unit);
        const extFmt = formatChartValue("airflow", ext, lang, unit);
        if (supFmt === extFmt) return supFmt;
        const decimals = unit === "L/s" || unit === "l/s" || unit === "m³/min" ? 1 : 0;
        return `${formatDecimal(sup, decimals, lang)} / ${formatDecimal(ext, decimals, lang)} ${unit}`;
      }
      if (sup !== null) return formatChartValue("airflow", sup, lang, unit);
      if (ext !== null) return formatChartValue("airflow", ext, lang, unit);
      return "—";
    }
    if (metric === "temp") {
      const primary =
        resolveLiveEntityValue("extract_air_temperature", states, meta, unit).value ??
        resolveLiveEntityValue("supply_air_temperature", states, meta, unit).value ??
        resolveLiveEntityValue("exhaust_temperature", states, meta, unit).value;
      return formatChartValue("temp", primary, lang, unit);
    }
    if (metric === "co2") {
      return formatChartValue(
        "co2",
        resolveLiveEntityValue("co2_extract_air", states, meta, unit).value,
        lang,
        unit,
      );
    }
    if (metric === "humidity") {
      const rh =
        resolveLiveEntityValue("humidity_extract_air", states, meta, unit).value ??
        resolveLiveEntityValue("humidity_supply_air", states, meta, unit).value;
      return formatChartValue("humidity", rh, lang, unit);
    }
    return formatChartValue(
      "hrv",
      resolveLiveEntityValue("heat_recovery_efficiency", states, meta, unit).value,
      lang,
      unit,
    );
  }

  private _renderHeader(meta: ClimateHistoryMetaPayload): TemplateResult | typeof nothing {
    if (this._config.show_header === false) return nothing;
    const showSelector =
      this._config.show_unit_selector === true && meta.available_units.length >= 2;
    const showProfileBadge = this._config.show_profile_badge !== false;
    const title =
      meta.scope === "house"
        ? this._t("title_house")
        : showSelector
          ? this._t("title")
          : this._config.compact_title
            ? this._t("title_room_short")
            : `${meta.name}`;
    const currentVal =
      this._selectedTarget ??
      (meta.scope === "house" ? _HOUSE_SELECTOR_VALUE : (meta.unit_key ?? ""));

    return html`
      <div class="mv-card-header">
        <span class="mv-card-title">
          <ha-icon icon="mdi:chart-areaspline" aria-hidden="true"></ha-icon>
          <span>${title}</span>
        </span>
        <span class="mc-header-right">
          ${
            showSelector
              ? html`
                  <select
                    class="mv-select mc-unit-select"
                    aria-label=${this._t("unit_selector_aria")}
                    .value=${live(currentVal)}
                    @change=${this._onUnitSelectChange}
                  >
                    ${
                      !meta.found && !currentVal
                        ? html`<option value="" disabled ?selected=${!currentVal}>—</option>`
                        : nothing
                    }
                    <option value=${_HOUSE_SELECTOR_VALUE} ?selected=${currentVal === _HOUSE_SELECTOR_VALUE}>${this._t("scope_house")}</option>
                    ${meta.available_units.map(
                      (u) => html`
                        <option value=${u.key} ?selected=${u.key === currentVal}>${u.name}</option>
                      `,
                    )}
                  </select>
                `
              : showProfileBadge && meta.profile_label
                ? html`<span class="mv-chip">${meta.profile_label}</span>`
                : nothing
          }
        </span>
      </div>
    `;
  }

  private _computeCrosshairExtraLine(
    renderMetric: MeltemChartMetric,
    activeSeries: readonly ChartSeriesDescriptor[],
    effectiveMap: Readonly<Record<string, readonly ChartPoint[]>>,
    hoverTimeMs: number,
    hoverIdx: number | null,
    displayUnit: string,
    lang: string,
  ): string {
    if (renderMetric === "airflow") {
      const sup = interpolateSeriesAtTimestamp(
        effectiveMap.supply_air_flow ?? [],
        hoverTimeMs,
        false,
      );
      const ext = interpolateSeriesAtTimestamp(
        effectiveMap.extract_air_flow ?? [],
        hoverTimeMs,
        false,
      );
      if (sup !== null && ext !== null) {
        return `${this._t("series_balance")}: ${formatSignedChartDelta("airflow", sup - ext, lang, displayUnit)}`;
      }
    } else if (renderMetric === "temp") {
      const sup = interpolateSeriesAtTimestamp(
        effectiveMap.supply_air_temperature ?? [],
        hoverTimeMs,
        false,
      );
      const out = interpolateSeriesAtTimestamp(
        effectiveMap.outdoor_air_temperature ?? [],
        hoverTimeMs,
        false,
      );
      if (sup !== null && out !== null) {
        return `${this._t("series_temp_gain")}: ${formatSignedChartDelta("temp", sup - out, lang, displayUnit)}`;
      }
    } else if (this._seriesRange === "7d" && activeSeries.length === 1 && hoverIdx !== null) {
      const pt = effectiveMap[activeSeries[0].key]?.[hoverIdx];
      if (pt && pt.min !== undefined && pt.max !== undefined) {
        return `${formatChartValue(renderMetric, pt.min, lang, displayUnit)} – ${formatChartValue(renderMetric, pt.max, lang, displayUnit)}`;
      }
    }
    return "";
  }

  private _renderPlot(
    meta: ClimateHistoryMetaPayload,
    renderMetric: MeltemChartMetric,
    activeSeries: readonly ChartSeriesDescriptor[],
    geom: _PlotGeometry,
    displayUnit: string,
  ): TemplateResult | typeof nothing {
    const lang = this._lang();
    const accent = METRIC_COLORS[renderMetric];
    const minMaxColor = activeSeries[0]?.color ?? accent;
    const currentTargetKey = `${meta.scope}|${meta.unit_key ?? ""}`;
    const isSwitching = this._switchingTarget && !this._ctrl.error;
    const isStale =
      (this._loadingSeries || isSwitching) &&
      (this._seriesMetric !== this._metric ||
        this._seriesRange !== this._range ||
        this._seriesTargetKey !== currentTargetKey);

    if (this._switchingTarget && this._ctrl.error) {
      return nothing;
    }

    if (this._recorderUnavailable) {
      return html`
        <div class="mc-empty-plot" role="status">
          <ha-icon icon="mdi:database-off-outline" aria-hidden="true"></ha-icon>
          <span>${this._t("recorder_unavailable")}</span>
        </div>
      `;
    }

    if (this._seriesError) {
      return renderErrorBox(this._seriesError, this._common("retry"), () =>
        this._onSeriesRetryClick(),
      );
    }

    if ((this._loadingSeries || isSwitching) && !geom.hasPoints) {
      return html`
        <div class="mc-skel-stage" aria-busy="true">
          <div class="mv-skel-box mc-skel-plot"></div>
          <div class="mv-skel-box mc-skel-legend"></div>
        </div>
      `;
    }

    if (!geom.hasPoints) {
      return html`
        <div class="mc-empty-plot" role="status">
          <ha-icon icon="mdi:chart-line-variant" aria-hidden="true"></ha-icon>
          <span>${this._t("no_data")}</span>
        </div>
      `;
    }

    const {
      effectiveMap,
      startMs,
      endMs,
      threshold,
      thresholdY,
      yDomain,
      yDecimals,
      widestTick,
      anchorPoints,
      tempGainPath,
      minMaxPath,
      seriesItems,
      xLabels,
      bounds,
    } = geom;

    const hoverIdx =
      this._hoverIdx !== null && this._hoverIdx >= 0 && this._hoverIdx < anchorPoints.length
        ? this._hoverIdx
        : null;
    const hoverTimeMs = hoverIdx !== null ? anchorPoints[hoverIdx].t : null;
    const hoverXPct =
      hoverTimeMs !== null ? (xForTime(hoverTimeMs, startMs, endMs) / PLOT_W) * 100 : null;
    const extraLine =
      hoverTimeMs !== null
        ? this._computeCrosshairExtraLine(
            renderMetric,
            activeSeries,
            effectiveMap,
            hoverTimeMs,
            hoverIdx,
            displayUnit,
            lang,
          )
        : "";

    const targetName =
      meta.name || (meta.scope === "house" ? this._t("title_house") : this._t("title"));
    const ariaLabel = bounds
      ? this._t("aria_plot_with_bounds", {
          target: targetName,
          metric: this._t(`tab_${renderMetric}`),
          range: this._t(`range_${this._seriesRange}`),
          min: formatChartValue(renderMetric, bounds.min, lang, displayUnit),
          max: formatChartValue(renderMetric, bounds.max, lang, displayUnit),
        })
      : this._t("aria_plot", {
          target: targetName,
          metric: this._t(`tab_${renderMetric}`),
          range: this._t(`range_${this._seriesRange}`),
        });

    const srLiveText =
      this._hoverAnnounceLive && hoverTimeMs !== null
        ? [
            `${formatTooltipTime(hoverTimeMs, this._seriesRange, lang, endMs)}: ${activeSeries
              .map((s) => {
                const val = interpolateSeriesAtTimestamp(
                  effectiveMap[s.key] ?? [],
                  hoverTimeMs,
                  false,
                );
                return `${this._t(s.labelKey)} ${formatChartValue(renderMetric, val, lang, displayUnit)}`;
              })
              .join(", ")}`,
            extraLine,
          ]
            .filter(Boolean)
            .join(". ")
        : "";

    return html`
      <div
        class="mc-chart-stage ${isStale ? "is-stale" : ""}"
        aria-busy=${isStale ? "true" : "false"}
        style="--mc-accent:${accent};--mc-minmax-color:${minMaxColor}"
      >
        <div class="mc-plot-area">
          <div class="mc-chart-shell">
            <span class="mc-y-unit" aria-hidden="true">${displayUnit}</span>
            <div class="mc-y-axis" aria-hidden="true">
              <span class="mc-y-sizer">${widestTick}</span>
              ${yDomain.ticks.map((tick, idx) => {
                const topPct = (yForValue(tick, yDomain) / PLOT_H) * 100;
                const posCls =
                  idx === 0 ? "is-bottom" : idx === yDomain.ticks.length - 1 ? "is-top" : "";
                return html`
                  <span class="mc-y-tick ${posCls}" style="top:${topPct.toFixed(2)}%">
                    ${formatDecimal(tick, yDecimals, lang)}
                  </span>
                `;
              })}
            </div>

            <div
              class="mc-plot-wrap"
              tabindex="0"
              role="application"
              aria-roledescription=${this._t("plot_roledescription")}
              aria-label=${ariaLabel}
              @pointerdown=${(ev: PointerEvent) =>
                this._handlePointerDown(ev, anchorPoints, startMs, endMs)}
              @pointermove=${(ev: PointerEvent) =>
                this._handlePointerMove(ev, anchorPoints, startMs, endMs)}
              @pointerup=${(ev: PointerEvent) => this._handlePointerUp(ev)}
              @pointerleave=${(ev: PointerEvent) => {
                if (ev.pointerType !== "touch") {
                  this._clearHover();
                }
              }}
              @pointercancel=${() => {
                this._clearHover();
              }}
              @blur=${() => {
                if (!this._hoverPinnedByTouch) {
                  this._clearHover();
                }
              }}
              @keydown=${(ev: KeyboardEvent) => this._handlePlotKeydown(ev, anchorPoints)}
            >
              <svg
                class="mc-plot-svg"
                viewBox="0 0 ${PLOT_W} ${PLOT_H}"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                ${yDomain.ticks.map((tick) => {
                  const y = yForValue(tick, yDomain).toFixed(2);
                  return svg`
                    <line
                      x1="0"
                      x2=${PLOT_W}
                      y1=${y}
                      y2=${y}
                      stroke="var(--divider-color, rgba(127, 127, 127, 0.2))"
                      stroke-width="1"
                      vector-effect="non-scaling-stroke"
                    />
                  `;
                })}

                ${
                  tempGainPath
                    ? svg`<path d=${tempGainPath} fill="color-mix(in srgb, var(--mv-recovery-color, #10b981) 16%, transparent)" stroke="none" />`
                    : nothing
                }

                ${
                  minMaxPath
                    ? svg`<path d=${minMaxPath} fill="color-mix(in srgb, ${minMaxColor} 18%, transparent)" stroke="none" />`
                    : nothing
                }

                ${
                  thresholdY !== null
                    ? svg`
                        <line
                          x1="0"
                          x2=${PLOT_W}
                          y1=${thresholdY.toFixed(2)}
                          y2=${thresholdY.toFixed(2)}
                          stroke="var(--mc-color-threshold)"
                          stroke-width="1.5"
                          stroke-dasharray="5 4"
                          vector-effect="non-scaling-stroke"
                        />
                      `
                    : nothing
                }

                ${seriesItems.map(
                  ({ descriptor: s, linePath, areaPath, overlapOffset }) => svg`
                    ${
                      areaPath
                        ? svg`<path d=${areaPath} fill="color-mix(in srgb, ${s.color} 11%, transparent)" stroke="none" />`
                        : nothing
                    }
                    <path
                      d=${linePath}
                      fill="none"
                      stroke=${s.color}
                      stroke-width=${s.strokeWidth ?? 2}
                      stroke-dasharray=${s.dash ?? ""}
                      stroke-linejoin="round"
                      stroke-linecap="round"
                      transform=${overlapOffset ? "translate(0, -1.8)" : ""}
                      vector-effect="non-scaling-stroke"
                    />
                  `,
                )}

                ${
                  hoverTimeMs !== null
                    ? svg`
                        <line
                          x1=${xForTime(hoverTimeMs, startMs, endMs).toFixed(2)}
                          x2=${xForTime(hoverTimeMs, startMs, endMs).toFixed(2)}
                          y1="0"
                          y2=${PLOT_H}
                          stroke="var(--secondary-text-color, #888)"
                          stroke-width="1"
                          stroke-dasharray="3 3"
                          vector-effect="non-scaling-stroke"
                        />
                      `
                    : nothing
                }
              </svg>

              ${
                hoverTimeMs !== null && hoverXPct !== null
                  ? activeSeries.map((s) => {
                      const val = interpolateSeriesAtTimestamp(
                        effectiveMap[s.key] ?? [],
                        hoverTimeMs,
                        false,
                      );
                      if (val === null) return nothing;
                      const topPct = (yForValue(val, yDomain) / PLOT_H) * 100;
                      return html`
                        <span
                          class="mc-dot-marker"
                          style="left:${hoverXPct.toFixed(2)}%;top:${topPct.toFixed(2)}%;background:${s.color}"
                        ></span>
                      `;
                    })
                  : nothing
              }

              ${
                hoverTimeMs !== null && hoverXPct !== null
                  ? this._renderCrosshairTooltip(
                      renderMetric,
                      activeSeries,
                      effectiveMap,
                      hoverTimeMs,
                      endMs,
                      hoverXPct,
                      extraLine,
                      displayUnit,
                    )
                  : nothing
              }
            </div>
            <span class="mc-sr-live" aria-live="polite" aria-atomic="true">${srLiveText}</span>

            <div class="mc-x-wrap" aria-hidden="true">
              <div class="mc-x-ticks">
                ${_X_TICK_FRACS.map(
                  (f, idx) => html`
                    <span
                      class="mc-x-tick ${idx === _X_TICK_FRACS.length - 1 ? "is-end" : ""}"
                      style="left:${(f * 100).toFixed(1)}%"
                    ></span>
                  `,
                )}
              </div>
              <div class="mc-x-axis">
                ${_X_TICK_FRACS.map((f, idx) => {
                  const posCls =
                    idx === 0 ? "is-start" : idx === _X_TICK_FRACS.length - 1 ? "is-end" : "is-mid";
                  const quarterCls = idx === 1 || idx === 3 ? "is-quarter" : "";
                  const style =
                    idx === 0 || idx === _X_TICK_FRACS.length - 1 ? "" : `left:${f * 100}%`;
                  return html`
                    <span class="mc-x-lbl ${posCls} ${quarterCls}" style=${style}>
                      ${xLabels[idx]}
                    </span>
                  `;
                })}
              </div>
            </div>
          </div>
        </div>

        ${this._renderLegend(renderMetric, activeSeries, threshold, Boolean(tempGainPath), Boolean(minMaxPath))}
      </div>
    `;
  }

  private _renderCrosshairTooltip(
    renderMetric: MeltemChartMetric,
    activeSeries: readonly ChartSeriesDescriptor[],
    effectiveMap: Readonly<Record<string, readonly ChartPoint[]>>,
    hoverTimeMs: number,
    endMs: number,
    hoverXPct: number,
    extraLine: string,
    displayUnit: string,
  ): TemplateResult {
    const lang = this._lang();
    const placeLeft = hoverXPct > 55;
    const posStyle = placeLeft
      ? `right:clamp(4px, ${Math.max(4, 100 - hoverXPct + 2).toFixed(1)}%, max(4px, calc(100% - 224px)));left:auto`
      : `left:clamp(4px, ${Math.max(4, hoverXPct + 2).toFixed(1)}%, max(4px, calc(100% - 224px)));right:auto`;

    return html`
      <div class="mc-tooltip" data-hover-x=${hoverXPct.toFixed(2)} style=${posStyle}>
        <span class="mc-tt-time">${formatTooltipTime(hoverTimeMs, this._seriesRange, lang, endMs)}</span>
        ${activeSeries.map((s) => {
          const val = interpolateSeriesAtTimestamp(effectiveMap[s.key] ?? [], hoverTimeMs, false);
          return html`
            <span class="mc-tt-row">
              <span class="mc-tt-series">
                <span class="mc-tt-dot" style="background:${s.color}"></span>
                <span>${this._t(s.labelKey)}</span>
              </span>
              <span class="mc-tt-val">${formatChartValue(renderMetric, val, lang, displayUnit)}</span>
            </span>
          `;
        })}
        ${extraLine ? html`<span class="mc-tt-meta">${extraLine}</span>` : nothing}
      </div>
    `;
  }

  private _renderLegend(
    renderMetric: MeltemChartMetric,
    activeSeries: readonly ChartSeriesDescriptor[],
    threshold: number | null,
    hasTempGain: boolean,
    hasMinMax: boolean,
  ): TemplateResult {
    return html`
      <div class="mc-legend">
        ${activeSeries.map(
          (s) => html`
            <span class="mc-leg-item">
              <span
                class="mc-swatch-line ${s.dash ? "is-dashed" : ""}"
                style="color:${s.color}"
              ></span>
              <span>${this._t(s.labelKey)}</span>
            </span>
          `,
        )}
        ${
          hasTempGain
            ? html`
                <span class="mc-leg-item">
                  <span class="mc-swatch-area"></span>
                  <span>${this._t("series_temp_gain")}</span>
                  <mv-tooltip
                    text=${this._t("temp_gain_tooltip")}
                    label=${this._t("temp_gain_tooltip_aria")}
                  ></mv-tooltip>
                </span>
              `
            : nothing
        }
        ${
          hasMinMax
            ? html`
                <span class="mc-leg-item">
                  <span class="mc-swatch-minmax"></span>
                  <span>${this._t("series_minmax")}</span>
                </span>
              `
            : nothing
        }
        ${
          threshold !== null
            ? html`
                <span class="mc-leg-item">
                  <span
                    class="mc-swatch-line is-dashed"
                    style="color:var(--mc-color-threshold)"
                  ></span>
                  <span>
                    ${this._t(renderMetric === "co2" ? "threshold_co2" : "threshold_humidity", {
                      value: threshold,
                    })}
                  </span>
                  <mv-tooltip
                    text=${this._t(
                      renderMetric === "co2"
                        ? "threshold_tooltip_co2"
                        : "threshold_tooltip_humidity",
                    )}
                    label=${this._t(
                      renderMetric === "co2"
                        ? "threshold_tooltip_co2_aria"
                        : "threshold_tooltip_humidity_aria",
                    )}
                  ></mv-tooltip>
                </span>
              `
            : nothing
        }
      </div>
    `;
  }

  override render(): TemplateResult {
    void this._liveTick;
    const meta = this._ctrl.data;
    const loading = this._ctrl.loading;
    const err = this._ctrl.error;

    if (loading && !meta) {
      return html`
        <ha-card>
          <div class="mv-skeleton" aria-busy="true">
            <div class="mv-skel-box" style="width:48%"></div>
            <div class="mc-skel-tabs">
              <div class="mv-skel-box mc-skel-tab"></div>
              <div class="mv-skel-box mc-skel-tab"></div>
              <div class="mv-skel-box mc-skel-tab"></div>
            </div>
            <div class="mv-skel-box mc-skel-plot"></div>
          </div>
        </ha-card>
      `;
    }

    if (err && !meta) {
      return html`
        <ha-card>
          ${renderErrorBox(err, this._common("retry"), () => this._onMetaRetryClick())}
        </ha-card>
      `;
    }

    if (!meta?.found) {
      const showRecoveryHeader =
        Boolean(meta) &&
        this._config.show_unit_selector === true &&
        (meta?.available_units?.length ?? 0) >= 2;
      return html`
        <ha-card>
          ${showRecoveryHeader && meta ? this._renderHeader(meta) : nothing}
          ${renderEmptyState(this._common("unit_not_found"), "mdi:chart-areaspline")}
        </ha-card>
      `;
    }

    const availMetrics = availableMetricsForMeta(meta);
    if (availMetrics.length === 0) {
      return html`
        <ha-card>
          ${this._renderHeader(meta)}
          ${renderPostLoadErrorBanner(err, this._common("retry"), () => this._onMetaRetryClick())}
          ${renderEmptyState(this._t("no_metrics"), "mdi:chart-line-variant")}
        </ha-card>
      `;
    }

    const lang = this._lang();
    const currentTargetKey = `${meta.scope}|${meta.unit_key ?? ""}`;
    const hasStaleSeriesData =
      this._seriesTargetKey === currentTargetKey &&
      Object.values(this._seriesMap).some((pts) => pts.length > 0);
    const renderMetric =
      this._loadingSeries && hasStaleSeriesData && availMetrics.includes(this._seriesMetric)
        ? this._seriesMetric
        : this._metric;
    const selectedSeries = seriesForMetric(this._metric, meta);
    const activeSeries =
      renderMetric === this._metric ? selectedSeries : seriesForMetric(renderMetric, meta);
    const displayUnit = resolveMetricDisplayUnit(renderMetric, meta, this._ctrl.hass?.states);
    const geom = this._getPlotGeometry(meta, renderMetric, activeSeries, lang, displayUnit);
    const seriesMatches =
      this._seriesMetric === this._metric &&
      this._seriesRange === this._range &&
      this._seriesTargetKey === currentTargetKey;
    const bounds = seriesMatches ? geom.bounds : null;
    const primaryEntityId =
      selectedSeries.length > 0 ? meta.entities[selectedSeries[0].key] : undefined;
    const selectedThreshold = thresholdForMetric(this._metric, meta);
    const hasTabs = availMetrics.length > 1;

    const panelContent = html`
      <div class="mc-toolbar">
        <div class="mc-meta-summary">
          ${
            !hasTabs
              ? html`
                  <span class="mc-single-live">
                    <ha-icon icon=${METRIC_ICONS[this._metric]} aria-hidden="true"></ha-icon>
                    <span>${this._tabLiveSummary(this._metric, meta)}</span>
                  </span>
                `
              : nothing
          }
          ${
            selectedThreshold !== null && !geom.hasPoints
              ? html`
                  <span class="mc-threshold-text">
                    <span>
                      ${this._t(this._metric === "co2" ? "threshold_co2" : "threshold_humidity", {
                        value: selectedThreshold,
                      })}
                    </span>
                  </span>
                `
              : nothing
          }
          <span class="mc-span-text">
            ${
              bounds
                ? this._t("window_span", {
                    range: this._t(`range_${this._seriesRange}`),
                    min: formatChartValue(this._metric, bounds.min, lang, displayUnit),
                    max: formatChartValue(this._metric, bounds.max, lang, displayUnit),
                  })
                : this._t(`tab_${this._metric}`)
            }
          </span>
        </div>

        <div class="mc-controls">
          <div
            class="mv-segmented mc-ranges"
            role="group"
            aria-label=${this._t("range_group_aria")}
          >
            ${_RANGES.map(
              (r) => html`
                <button
                  type="button"
                  class="mv-seg-btn ${this._range === r ? "is-active" : ""}"
                  aria-pressed=${this._range === r ? "true" : "false"}
                  @click=${() => this._selectRange(r)}
                >
                  ${this._t(`range_${r}`)}
                </button>
              `,
            )}
          </div>
          ${
            primaryEntityId
              ? html`
                  <button
                    type="button"
                    class="mv-icon-btn"
                    aria-label=${this._t("open_history")}
                    title=${this._t("open_history")}
                    @click=${() => dispatchMoreInfo(this, primaryEntityId)}
                  >
                    <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                  </button>
                `
              : nothing
          }
        </div>
      </div>

      ${this._renderPlot(meta, renderMetric, activeSeries, geom, displayUnit)}
    `;

    return html`
      <ha-card>
        ${this._renderHeader(meta)}
        <div class="mv-stack">
          ${renderPostLoadErrorBanner(err, this._common("retry"), () => this._onMetaRetryClick())}

          ${
            !meta.available
              ? html`
                  <div class="mv-alert-stack" role="status" aria-live="polite">
                    <div class="mv-alert-row sev-warning">
                      <ha-icon
                        class="mv-alert-row-icon"
                        icon="mdi:lan-disconnect"
                        aria-hidden="true"
                      ></ha-icon>
                      <div class="mv-alert-row-text">
                        <span class="mv-alert-row-title">
                          ${this._t(
                            meta.scope === "house"
                              ? "alert_house_unavailable"
                              : "alert_unit_unavailable",
                          )}
                        </span>
                      </div>
                    </div>
                  </div>
                `
              : nothing
          }

          ${
            hasTabs
              ? html`
                  <div
                    class="mc-tabs"
                    role="tablist"
                    aria-label=${this._t("metric_tabs_aria")}
                  >
                    ${availMetrics.map((m, idx) => {
                      const active = m === this._metric;
                      const summary = this._tabLiveSummary(m, meta);
                      return html`
                        <button
                          id=${`mc-tab-${m}`}
                          type="button"
                          role="tab"
                          aria-selected=${active ? "true" : "false"}
                          aria-controls="mc-tabpanel"
                          tabindex=${active ? "0" : "-1"}
                          class="mc-tab ${active ? "is-active" : ""}"
                          style="--mc-accent:${METRIC_COLORS[m]}"
                          @click=${() => this._selectMetric(m)}
                          @keydown=${(ev: KeyboardEvent) =>
                            this._handleTabKeydown(ev, availMetrics, idx)}
                        >
                          <span class="mc-tab-label">
                            <ha-icon icon=${METRIC_ICONS[m]} aria-hidden="true"></ha-icon>
                            <span class="mc-tab-name">${this._t(`tab_${m}`)}</span>
                          </span>
                          <span class="mc-tab-val ${summary === "—" ? "is-muted" : ""}">
                            ${summary}
                          </span>
                        </button>
                      `;
                    })}
                  </div>
                `
              : nothing
          }

          ${
            hasTabs
              ? html`
                  <div
                    id="mc-tabpanel"
                    class="mc-tabpanel"
                    role="tabpanel"
                    aria-labelledby=${`mc-tab-${this._metric}`}
                  >
                    ${panelContent}
                  </div>
                `
              : panelContent
          }
        </div>
      </ha-card>
    `;
  }
}
