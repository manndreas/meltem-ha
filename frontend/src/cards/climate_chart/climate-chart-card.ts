/**
 * Interactive Ventilation & Climate History Card (`custom:meltem-climate-chart-card`).
 *
 * Displays capability-gated 6h / 24h (`history/history_during_period`) and
 * 7d / 30d (`recorder/statistics_during_period`) SVG trend charts for Meltem M-WRG
 * units or whole-house totals:
 * - Airflow (`m³/h`): Honest step-after plateaus (6h/24h) for Supply + Extract + balance Δ
 * - HRV Temperatures (`°C`): Room (extract), Supply, Outdoor, Exhaust + shaded ΔT gain/cooling
 * - CO₂ (`ppm`) & VOC (`ppm`): Room/Supply air quality + dashed CO₂ starting-point line
 * - Humidity (`% RH`): Room + Supply RH + dashed humidity starting-point line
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
} from "../../generated/i18n/climate_chart.ts";
import { COMMON_UI_I18N, type CommonUiI18nKey } from "../../generated/i18n/common.ts";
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
import { cardMeta, resolveCardSize, resolveGridOptions } from "../meta.ts";
import {
  CLIMATE_CHART_SELECT_UNIT_EVENT,
  dispatchMoreInfo,
  isGermanLang,
  resolveCardLang,
  tCard,
} from "../shared.ts";
import {
  availableMetricsForMeta,
  buildAreaPath,
  buildLinePath,
  buildMinMaxBandPath,
  buildTempDeltaPolygons,
  type ChartPoint,
  type ChartSeriesDescriptor,
  type ChartStepMode,
  type ClimateChartCardConfig,
  computeMidnightMarkers,
  computeMultiSeriesBounds,
  computeMultiSeriesYDomain,
  computeXAxisTicks,
  type DayBoundaryMarker,
  downsampleSeries,
  findNearestPointIndex,
  findSeriesPeak,
  formatChartValue,
  formatSignedChartDelta,
  formatTooltipTime,
  HISTORY_REFRESH_MS,
  type HumidityChartMode,
  interpolateSeriesAtTimestamp,
  isMultiRoomComparison,
  isRecorderUnavailableError,
  isStatisticsRange,
  isThresholdControlActive,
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
  resolveSeriesLiveValue,
  resolveYTickDecimals,
  type SeriesBounds,
  STATS_GAP_MS,
  STATS_GAP_MS_DAY,
  seriesEntityId,
  seriesForMetric,
  seriesStepMode,
  statisticsUnitsForMetric,
  supportsAbsoluteHumidity,
  supportsRelativeHumidity,
  type TempDeltaPolygons,
  thresholdForMetric,
  type XAxisTick,
  xForTime,
  type YDomain,
  yForValue,
} from "./climate-chart-logic.ts";
import { CLIMATE_CHART_STYLES } from "./climate-chart-styles.ts";

export type {
  ChartPoint,
  ClimateChartCardConfig,
  HumidityChartMode,
  MeltemChartMetric,
  MeltemChartRange,
};

export { CLIMATE_CHART_SELECT_UNIT_EVENT };

const _RANGES: readonly MeltemChartRange[] = ["6h", "24h", "7d", "30d"];
const _HOUSE_SELECTOR_VALUE = "__house__";
const _VISIBILITY_REFRESH_MIN_MS = 60_000;
let _chartSvgSeq = 0;

interface _SeriesRenderItem {
  descriptor: ChartSeriesDescriptor;
  linePath: string;
  areaPath: string;
  lastPoint: { xPct: number; yPct: number } | null;
}

interface _PlotGeometry {
  cacheKey: string;
  meta: ClimateHistoryMetaPayload;
  seriesMap: Readonly<Record<string, ChartPoint[]>>;
  effectiveMap: Record<string, ChartPoint[]>;
  visibleSeries: readonly ChartSeriesDescriptor[];
  hasPoints: boolean;
  startMs: number;
  endMs: number;
  stepMode: ChartStepMode;
  threshold: number | null;
  thresholdY: number | null;
  thresholdActive: boolean | null;
  showMinMaxEnv: boolean;
  yDomain: YDomain;
  yDecimals: number;
  widestTick: string;
  anchorPoints: ChartPoint[];
  tempDelta: TempDeltaPolygons;
  minMaxPath: string;
  seriesItems: _SeriesRenderItem[];
  xTicks: XAxisTick[];
  midnightMarkers: DayBoundaryMarker[];
  bounds: SeriesBounds | null;
}

function _isValidMetric(val: unknown): val is MeltemChartMetric {
  return (
    val === "airflow" ||
    val === "temp" ||
    val === "co2" ||
    val === "voc" ||
    val === "humidity" ||
    val === "hrv" ||
    val === "thermal"
  );
}

function _isValidRange(val: unknown): val is MeltemChartRange {
  return val === "6h" || val === "24h" || val === "7d" || val === "30d";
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
    _humidityMode: { state: true },
    _range: { state: true },
    _selectedTarget: { state: true },
    _switchingTarget: { state: true },
    _seriesMap: { state: true },
    _hiddenSeries: { state: true },
    _windowStartMs: { state: true },
    _windowEndMs: { state: true },
    _loadingSeries: { state: true },
    _recorderUnavailable: { state: true },
    _seriesError: { state: true },
    _hoverIdx: { state: true },
    _liveTick: { state: true },
    _isNarrowPlot: { state: true },
    _isWideHeader: { state: true },
  };

  static getStubConfig(): ClimateChartCardConfig {
    return cardMeta("meltem-climate-chart-card").stubConfig() as ClimateChartCardConfig;
  }

  static getConfigForm(): Record<string, unknown> {
    return cardMeta("meltem-climate-chart-card").configForm?.() ?? {};
  }

  private readonly _svgUid: number;
  private readonly _poll = new IntervalController(this);
  private readonly _ctrl: WidgetDataController<ClimateHistoryMetaPayload>;
  private _resizeObserver: ResizeObserver | null = null;
  private _observedCard: Element | null = null;
  private _lastLiveKey = "";
  private _fetchedSeriesKey = "";
  private _inFlightSeriesKey = "";
  private _seriesSeq = 0;
  private _hasConfig = false;
  private _metricChosenByUser = false;
  private _seriesMetric: MeltemChartMetric = "airflow";
  private _seriesHumidityMode: HumidityChartMode = "rh";
  private _seriesRange: MeltemChartRange = "24h";
  private _seriesTargetKey = "";
  private _seriesWindowStartMs: number;
  private _seriesWindowEndMs: number;
  private _cachedMetaRef: ClimateHistoryMetaPayload | null = null;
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
    const scrubDock = this.shadowRoot?.querySelector(".mc-scrub-dock");
    const path = typeof ev.composedPath === "function" ? ev.composedPath() : [];
    if ((!plotWrap || !path.includes(plotWrap)) && (!scrubDock || !path.includes(scrubDock))) {
      this._clearHover();
    }
  };

  private readonly _onWindowResize = (): void => {
    if (this._hoverIdx !== null && !this._isNarrowPlot) {
      this._syncTooltipPosition();
    }
  };

  private readonly _onExternalSelectUnit = (ev: Event): void => {
    if (this._config.show_unit_selector !== true) return;
    const detail = (ev as CustomEvent<{ unitKey?: string; scroll?: boolean }>).detail;
    const unitKey = typeof detail?.unitKey === "string" ? detail.unitKey.trim() : "";
    if (!unitKey) return;
    const units = this._ctrl.data?.available_units ?? [];
    if (!units.some((u) => u.key === unitKey)) return;
    this._selectTarget(unitKey);
    if (detail?.scroll !== false && typeof this.scrollIntoView === "function") {
      const reduced =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      this.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "nearest" });
    }
  };

  declare private _config: ClimateChartCardConfig;
  declare private _metric: MeltemChartMetric;
  declare private _humidityMode: HumidityChartMode;
  declare private _range: MeltemChartRange;
  declare private _selectedTarget: string | null;
  declare private _switchingTarget: boolean;
  declare private _seriesMap: Record<string, ChartPoint[]>;
  declare private _hiddenSeries: readonly string[];
  declare private _windowStartMs: number;
  declare private _windowEndMs: number;
  declare private _loadingSeries: boolean;
  declare private _recorderUnavailable: boolean;
  declare private _seriesError: string | null;
  declare private _hoverIdx: number | null;
  declare private _liveTick: number;
  declare private _isNarrowPlot: boolean;
  declare private _isWideHeader: boolean;

  constructor() {
    super();
    this._svgUid = ++_chartSvgSeq;
    this._config = {};
    this._metric = "airflow";
    this._humidityMode = "rh";
    this._range = "24h";
    this._selectedTarget = null;
    this._switchingTarget = false;
    this._seriesMap = {};
    this._hiddenSeries = [];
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
    this._isNarrowPlot = false;
    this._isWideHeader = false;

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
    const hostW = this.clientWidth;
    if (Number.isFinite(hostW) && hostW > 0) {
      const contentW = Math.max(0, hostW - 32);
      this._isNarrowPlot = contentW < 480;
      this._isWideHeader = contentW >= 680;
    }
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", this._onVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.addEventListener(CLIMATE_CHART_SELECT_UNIT_EVENT, this._onExternalSelectUnit);
    }
    if (!this._poll.running) {
      this._poll.ensure(() => {
        if (this._ctrl.data?.found && (typeof document === "undefined" || !document.hidden)) {
          void this._fetchSeries(true);
        }
      }, HISTORY_REFRESH_MS);
    }
    if (this._ctrl.data?.found) {
      void this._fetchSeries(false);
    }
    this._syncCardObserver();
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", this._onVisibilityChange);
    }
    if (typeof window !== "undefined") {
      window.removeEventListener(CLIMATE_CHART_SELECT_UNIT_EVENT, this._onExternalSelectUnit);
    }
    this._resizeObserver?.disconnect();
    this._resizeObserver = null;
    this._observedCard = null;
    this._clearHover();
    this._seriesSeq += 1;
    this._inFlightSeriesKey = "";
    this._loadingSeries = false;
    this._switchingTarget = false;
    this._poll.stop();
  }

  protected override updated(): void {
    this._syncCardObserver();
    if (this._hoverIdx !== null && !this._isNarrowPlot) {
      this._syncTooltipPosition();
    }
  }

  /**
   * Observe `<ha-card>` content-box width directly so JS layout switches align
   * with `@container` breakpoints pixel-for-pixel.
   */
  private _syncCardObserver(): void {
    const card = this.renderRoot.querySelector("ha-card");
    if (!card || card === this._observedCard) return;

    if (typeof ResizeObserver === "undefined") {
      this._observedCard = card;
      return;
    }

    if (!this._resizeObserver) {
      this._resizeObserver = new ResizeObserver((entries) => {
        const width = entries[entries.length - 1]?.contentRect.width ?? 0;
        if (width > 0) {
          this._isNarrowPlot = width < 480;
          this._isWideHeader = width >= 680;
        }
      });
    } else if (this._observedCard) {
      this._resizeObserver.unobserve(this._observedCard);
    }
    this._resizeObserver.observe(card);
    this._observedCard = card;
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
      this._hiddenSeries = [];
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
      this._hiddenSeries = [];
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
        this._hiddenSeries = [];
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
          const effHum = this._effectiveHumidityMode(this._ctrl.data);
          const nextUnit = resolveMetricDisplayUnit(
            this._metric,
            this._ctrl.data,
            hass.states,
            effHum,
            hass.config?.unit_system?.temperature,
          );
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
    return resolveCardSize(cardMeta("meltem-climate-chart-card"));
  }

  getGridOptions(): Record<string, unknown> {
    return resolveGridOptions(cardMeta("meltem-climate-chart-card"));
  }

  private _lang(): string {
    return resolveCardLang(this._ctrl.hass, this._config.language);
  }

  private _t(
    key: ClimateChartCardI18nKey,
    params?: Readonly<Record<string, string | number>>,
  ): string {
    return tCard(CLIMATE_CHART_CARD_I18N, this._lang(), key, params);
  }

  private _common(
    key: CommonUiI18nKey,
    params?: Readonly<Record<string, string | number>>,
  ): string {
    return tCard(COMMON_UI_I18N, this._lang(), key, params);
  }

  private _metricTabLabel(metric: MeltemChartMetric): string {
    switch (metric) {
      case "airflow":
        return this._common("airflow");
      case "temp":
        return this._t("tab_temp");
      case "co2":
        return this._common("co2");
      case "voc":
        return this._common("voc");
      case "humidity":
        return this._common("humidity");
      case "hrv":
        return this._common("hrv");
      case "thermal":
        return this._t("tab_thermal");
    }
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

  private _effectiveHumidityMode(meta: ClimateHistoryMetaPayload | null): HumidityChartMode {
    if (
      supportsAbsoluteHumidity(meta) &&
      (this._humidityMode === "abs" || !supportsRelativeHumidity(meta))
    ) {
      return "abs";
    }
    return "rh";
  }

  private _seriesLabel(s: ChartSeriesDescriptor): string {
    if (s.labelText) return s.labelText;
    if (s.labelKey) {
      return Object.hasOwn(COMMON_UI_I18N.en, s.labelKey)
        ? this._common(s.labelKey as CommonUiI18nKey)
        : this._t(s.labelKey as ClimateChartCardI18nKey);
    }
    return s.key;
  }

  private _watchEntityIds(): readonly string[] {
    const meta = this._ctrl.data ?? null;
    if (meta !== this._cachedMetaRef) {
      this._cachedMetaRef = meta;
      const seen = new Set<string>();
      const out: string[] = [];
      const addFrom = (entities: Readonly<Record<string, string>> | undefined): void => {
        if (!entities) return;
        for (const k of Object.keys(entities).sort()) {
          if (k === "airflow_balance") continue;
          const eid = entities[k];
          if (eid && !seen.has(eid)) {
            seen.add(eid);
            out.push(eid);
          }
        }
      };
      addFrom(meta?.entities);
      for (const unit of meta?.compare_units ?? []) {
        addFrom(unit.entities);
      }
      this._cachedWatchEntityIds = out;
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
      this._hiddenSeries = [];
    } else if (
      !this._metricChosenByUser &&
      this._config.default_metric &&
      avail.includes(this._config.default_metric)
    ) {
      this._metric = this._config.default_metric;
    }
    if (this._humidityMode === "abs" && !supportsAbsoluteHumidity(payload)) {
      this._humidityMode = "rh";
      this._hiddenSeries = [];
    }
    void this._fetchSeries(false);
  }

  private async _fetchSeries(force: boolean): Promise<void> {
    const hass = this._ctrl.hass;
    const meta = this._ctrl.data;
    if (!hass || typeof hass.callWS !== "function" || !meta?.found) return;

    const reqMetric = this._metric;
    const reqRange = this._range;
    const reqHumidityMode = this._effectiveHumidityMode(meta);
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
      this._seriesMap = {};
      this._seriesMetric = reqMetric;
      this._seriesHumidityMode = reqHumidityMode;
      this._seriesRange = reqRange;
      this._seriesTargetKey = reqTargetKey;
      this._fetchedSeriesKey = `${reqTargetKey}|${reqMetric}|${reqHumidityMode}|${reqRange}||${displayUnit}`;
      this._inFlightSeriesKey = "";
      this._loadingSeries = false;
      this._recorderUnavailable = false;
      this._seriesError = null;
      this._plotCache = null;
      return;
    }

    const seriesKey = `${reqTargetKey}|${reqMetric}|${reqHumidityMode}|${reqRange}|${entityIds.join(",")}|${displayUnit}`;
    if (!force && seriesKey === this._fetchedSeriesKey) {
      if (this._inFlightSeriesKey !== "" || this._loadingSeries) {
        this._seriesSeq += 1;
        this._inFlightSeriesKey = "";
        this._loadingSeries = false;
        this._windowStartMs = this._seriesWindowStartMs;
        this._windowEndMs = this._seriesWindowEndMs;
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
      this._seriesMetric = reqMetric;
      this._seriesHumidityMode = reqHumidityMode;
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
      this._seriesHumidityMode = reqHumidityMode;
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
    this._hiddenSeries = [];
    this._clearHover();
    void this._fetchSeries(false);
  }

  private _selectHumidityMode(mode: HumidityChartMode): void {
    if (this._humidityMode === mode) return;
    this._humidityMode = mode;
    this._hiddenSeries = [];
    this._plotCache = null;
    this._clearHover();
    void this._fetchSeries(false);
  }

  private _selectRange(range: MeltemChartRange): void {
    if (this._range === range) return;
    this._range = range;
    this._clearHover();
    void this._fetchSeries(false);
  }

  private _toggleSeriesVisibility(
    key: string,
    activeSeries: readonly ChartSeriesDescriptor[],
  ): void {
    if (activeSeries.length <= 1) return;
    const isHidden = this._hiddenSeries.includes(key);
    if (isHidden) {
      this._hiddenSeries = this._hiddenSeries.filter((k) => k !== key);
    } else {
      const visibleCount = activeSeries.filter((s) => !this._hiddenSeries.includes(s.key)).length;
      if (visibleCount <= 1) return;
      this._hiddenSeries = [...this._hiddenSeries, key];
    }
    this._plotCache = null;
    this._clearHover();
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

  private _selectTarget(val: string): void {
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
    this._hiddenSeries = [];
    this._fetchedSeriesKey = "";
    this._inFlightSeriesKey = "";
    this._seriesTargetKey = "";
    this._loadingSeries = false;
    this._recorderUnavailable = false;
    this._seriesError = null;
    this._plotCache = null;
    this._ctrl.resetForConfig(false, true);
  }

  private _onUnitSelectChange(ev: Event): void {
    const val = (ev.target as HTMLSelectElement | null)?.value;
    if (val) this._selectTarget(val);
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
    renderHumidityMode: HumidityChartMode,
    activeSeries: readonly ChartSeriesDescriptor[],
    displayUnit: string,
  ): Record<string, ChartPoint[]> {
    const out: Record<string, ChartPoint[]> = {};
    const meta = this._ctrl.data;
    const states = this._ctrl.hass?.states;
    const currentTargetKey = meta ? `${meta.scope}|${meta.unit_key ?? ""}` : "";
    const canAppendLive =
      this._seriesMetric === renderMetric &&
      this._seriesHumidityMode === renderHumidityMode &&
      this._seriesTargetKey === currentTargetKey;
    const nowMs = Math.max(this._ctrl.serverNowMs(), this._seriesWindowEndMs);
    const statsGapMs = this._seriesRange === "30d" ? STATS_GAP_MS_DAY : STATS_GAP_MS;
    for (const s of activeSeries) {
      const pts = [...(this._seriesMap[s.key] ?? [])];
      if (canAppendLive && pts.length > 0) {
        const liveVal = resolveSeriesLiveValue(s, states, meta, renderMetric, displayUnit);
        if (!liveVal.unavailable && liveVal.value !== null) {
          const lastPt = pts[pts.length - 1];
          const liveTs = Math.max(nowMs, lastPt.t);
          if (liveTs - lastPt.t > 1_000) {
            const hasGap =
              Boolean(lastPt.gapAfter) ||
              (isStatisticsRange(this._seriesRange) && liveTs - lastPt.t > statsGapMs);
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

  private _visibleSeriesFor(
    activeSeries: readonly ChartSeriesDescriptor[],
  ): readonly ChartSeriesDescriptor[] {
    if (this._hiddenSeries.length === 0 || activeSeries.length <= 1) return activeSeries;
    const visible = activeSeries.filter((s) => !this._hiddenSeries.includes(s.key));
    return visible.length > 0 ? visible : activeSeries;
  }

  private _getPlotGeometry(
    meta: ClimateHistoryMetaPayload,
    renderMetric: MeltemChartMetric,
    renderHumidityMode: HumidityChartMode,
    activeSeries: readonly ChartSeriesDescriptor[],
    lang: string,
    displayUnit: string,
  ): _PlotGeometry {
    const visibleSeries = this._visibleSeriesFor(activeSeries);
    const hiddenKey = this._hiddenSeries.join(",");
    const cacheKey = [
      renderMetric,
      renderHumidityMode,
      this._metric,
      this._humidityMode,
      this._range,
      this._seriesMetric,
      this._seriesHumidityMode,
      this._seriesRange,
      this._seriesTargetKey,
      this._seriesWindowStartMs,
      this._seriesWindowEndMs,
      this._windowEndMs,
      this._liveTick,
      hiddenKey,
      meta.operation_mode ?? "",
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

    const effectiveMap = this._effectiveSeriesMap(
      renderMetric,
      renderHumidityMode,
      activeSeries,
      displayUnit,
    );
    const visibleMap: Record<string, ChartPoint[]> = {};
    for (const s of visibleSeries) {
      visibleMap[s.key] = effectiveMap[s.key] ?? [];
    }
    const hasPoints = Object.values(effectiveMap).some((pts) => pts.length > 0);
    const startMs = this._seriesWindowStartMs;
    const endMs = this._effectiveEndMs(effectiveMap);
    const stepMode = seriesStepMode(renderMetric, this._seriesRange);
    const threshold = thresholdForMetric(renderMetric, meta, renderHumidityMode);
    const thresholdActive = isThresholdControlActive(renderMetric, meta);
    const primaryKey = visibleSeries[0]?.key ?? "";
    const showMinMaxEnv =
      isStatisticsRange(this._seriesRange) &&
      visibleSeries.length === 1 &&
      Boolean(primaryKey) &&
      (visibleMap[primaryKey]?.some((p) => p.min !== undefined && p.max !== undefined) ?? false);

    const yDomain = computeMultiSeriesYDomain(
      renderMetric,
      visibleMap,
      threshold,
      showMinMaxEnv,
      displayUnit,
      renderHumidityMode,
    );
    const yDecimals = resolveYTickDecimals(renderMetric, yDomain.ticks, renderHumidityMode);
    const widestTick = yDomain.ticks.reduce((best, tick) => {
      const txt = formatDecimal(tick, yDecimals, lang);
      return txt.length > best.length ? txt : best;
    }, "");
    const orderedKeys = visibleSeries.map((s) => s.key);
    const anchorPoints = mergeAnchorTimeline(visibleMap, orderedKeys);
    const thresholdY =
      threshold !== null && threshold >= yDomain.min && threshold <= yDomain.max
        ? yForValue(threshold, yDomain)
        : null;

    const supplyVisible = visibleSeries.some((s) => s.key === "supply_air_temperature");
    const outdoorVisible = visibleSeries.some((s) => s.key === "outdoor_air_temperature");
    const showTempDelta =
      renderMetric === "temp" &&
      supplyVisible &&
      outdoorVisible &&
      (visibleMap.supply_air_temperature?.length ?? 0) >= 2 &&
      (visibleMap.outdoor_air_temperature?.length ?? 0) > 0;
    const tempDelta: TempDeltaPolygons = showTempDelta
      ? buildTempDeltaPolygons(
          visibleMap.supply_air_temperature ?? [],
          visibleMap.outdoor_air_temperature ?? [],
          startMs,
          endMs,
          yDomain,
        )
      : { gainPath: "", coolingPath: "", avgDelta: null, mode: "none" };

    const minMaxPath = showMinMaxEnv
      ? buildMinMaxBandPath(visibleMap[primaryKey] ?? [], startMs, endMs, yDomain)
      : "";

    const seriesItems: _SeriesRenderItem[] = [];
    for (const s of visibleSeries) {
      const pts = visibleMap[s.key] ?? [];
      if (pts.length === 0) continue;
      const linePath = buildLinePath(pts, startMs, endMs, yDomain, stepMode);
      const areaPath = s.areaFill ? buildAreaPath(pts, startMs, endMs, yDomain, stepMode) : "";
      const last = pts[pts.length - 1];
      const lastPoint =
        last && !last.gapAfter
          ? {
              xPct: (xForTime(last.t, startMs, endMs) / PLOT_W) * 100,
              yPct: (yForValue(last.v, yDomain) / PLOT_H) * 100,
            }
          : null;
      seriesItems.push({ descriptor: s, linePath, areaPath, lastPoint });
    }

    const xTicks = computeXAxisTicks(startMs, endMs, this._seriesRange, lang);
    const midnightMarkers = computeMidnightMarkers(startMs, endMs, this._seriesRange, lang);
    const bounds = hasPoints ? computeMultiSeriesBounds(visibleMap, showMinMaxEnv) : null;

    const geom: _PlotGeometry = {
      cacheKey,
      meta,
      seriesMap: this._seriesMap,
      effectiveMap,
      visibleSeries,
      hasPoints,
      startMs,
      endMs,
      stepMode,
      threshold,
      thresholdY,
      thresholdActive,
      showMinMaxEnv,
      yDomain,
      yDecimals,
      widestTick,
      anchorPoints,
      tempDelta,
      minMaxPath,
      seriesItems,
      xTicks,
      midnightMarkers,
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

  private _tabLiveSummary(
    metric: MeltemChartMetric,
    meta: ClimateHistoryMetaPayload,
  ): { text: string; srText?: string } {
    const lang = this._lang();
    const states = this._ctrl.hass?.states;
    const humMode: HumidityChartMode =
      metric === "humidity" ? this._effectiveHumidityMode(meta) : "rh";
    const unit = resolveMetricDisplayUnit(
      metric,
      meta,
      states,
      humMode,
      this._ctrl.hass?.config?.unit_system?.temperature,
    );

    if (isMultiRoomComparison(metric, meta)) {
      const defs = seriesForMetric(metric, meta, humMode);
      const vals: number[] = [];
      for (const s of defs) {
        const res = resolveSeriesLiveValue(s, states, meta, metric, unit);
        if (!res.unavailable && res.value !== null && Number.isFinite(res.value)) {
          vals.push(res.value);
        }
      }
      if (vals.length === 0) return { text: "—" };
      const lo = Math.min(...vals);
      const hi = Math.max(...vals);
      const loFmt = formatChartValue(metric, lo, lang, unit, humMode);
      const hiFmt = formatChartValue(metric, hi, lang, unit, humMode);
      if (vals.length === 1 || Math.abs(hi - lo) < 0.05 || loFmt === hiFmt) {
        return { text: hiFmt };
      }
      const loDecimals =
        metric === "temp" ||
        (metric === "humidity" && humMode === "abs") ||
        (metric === "airflow" && (unit === "L/s" || unit === "l/s" || unit === "m³/min"))
          ? 1
          : metric === "thermal" && unit === "kW"
            ? 2
            : 0;
      const loStr = formatDecimal(lo, loDecimals, lang);
      return { text: `${loStr}–${hiFmt}` };
    }

    if (metric === "airflow") {
      const sup = resolveLiveEntityValue("supply_air_flow", states, meta, unit).value;
      const ext = resolveLiveEntityValue("extract_air_flow", states, meta, unit).value;
      if (sup !== null && ext !== null) {
        const supFmt = formatChartValue("airflow", sup, lang, unit);
        const extFmt = formatChartValue("airflow", ext, lang, unit);
        if (supFmt === extFmt) return { text: supFmt };
        const decimals = unit === "L/s" || unit === "l/s" || unit === "m³/min" ? 1 : 0;
        const supStr = formatDecimal(sup, decimals, lang);
        const extStr = formatDecimal(ext, decimals, lang);
        return {
          text: `${supStr}\u00a0↑ / ${extStr}\u00a0↓\u00a0${unit}`,
          srText: `${this._common("supply")} ${supFmt}, ${this._common("extract")} ${extFmt}`,
        };
      }
      if (sup !== null) return { text: formatChartValue("airflow", sup, lang, unit) };
      if (ext !== null) return { text: formatChartValue("airflow", ext, lang, unit) };
      return { text: "—" };
    }
    if (metric === "temp") {
      const primary =
        resolveLiveEntityValue("extract_air_temperature", states, meta, unit).value ??
        resolveLiveEntityValue("supply_air_temperature", states, meta, unit).value ??
        resolveLiveEntityValue("exhaust_temperature", states, meta, unit).value;
      return { text: formatChartValue("temp", primary, lang, unit) };
    }
    if (metric === "co2") {
      return {
        text: formatChartValue(
          "co2",
          resolveLiveEntityValue("co2_extract_air", states, meta, unit).value,
          lang,
          unit,
        ),
      };
    }
    if (metric === "voc") {
      const primary =
        resolveLiveEntityValue("voc_supply_air", states, meta, unit).value ??
        resolveLiveEntityValue("voc_extract_air", states, meta, unit).value;
      return { text: formatChartValue("voc", primary, lang, unit) };
    }
    if (metric === "humidity") {
      if (humMode === "abs") {
        const absVal =
          resolveLiveEntityValue("absolute_humidity_extract_air", states, meta, unit).value ??
          resolveLiveEntityValue("absolute_humidity_supply_air", states, meta, unit).value;
        return { text: formatChartValue("humidity", absVal, lang, unit, "abs") };
      }
      const rh =
        resolveLiveEntityValue("humidity_extract_air", states, meta, unit).value ??
        resolveLiveEntityValue("humidity_supply_air", states, meta, unit).value;
      return { text: formatChartValue("humidity", rh, lang, unit) };
    }
    if (metric === "thermal") {
      const pwr =
        resolveLiveEntityValue("heat_recovery_power", states, meta, unit).value ??
        resolveLiveEntityValue("heat_loss_power", states, meta, unit).value;
      return { text: formatChartValue("thermal", pwr, lang, unit) };
    }
    return {
      text: formatChartValue(
        "hrv",
        resolveLiveEntityValue("heat_recovery_efficiency", states, meta, unit).value,
        lang,
        unit,
      ),
    };
  }

  private _renderUnitSwitcher(meta: ClimateHistoryMetaPayload): TemplateResult {
    const currentVal =
      this._selectedTarget ??
      (meta.scope === "house" ? _HOUSE_SELECTOR_VALUE : (meta.unit_key ?? ""));
    const houseLabel = this._t("scope_house");

    if (this._isWideHeader && meta.available_units.length <= 4 && meta.found) {
      return html`
        <div
          class="mv-segmented mc-unit-pills"
          role="group"
          aria-label=${this._t("unit_selector_aria")}
        >
          <button
            type="button"
            class="mv-seg-btn ${currentVal === _HOUSE_SELECTOR_VALUE ? "is-active" : ""}"
            aria-pressed=${currentVal === _HOUSE_SELECTOR_VALUE ? "true" : "false"}
            @click=${() => this._selectTarget(_HOUSE_SELECTOR_VALUE)}
          >
            <span class="mc-unit-pill-text">${houseLabel}</span>
          </button>
          ${meta.available_units.map(
            (u) => html`
              <button
                type="button"
                class="mv-seg-btn ${u.key === currentVal ? "is-active" : ""}"
                aria-pressed=${u.key === currentVal ? "true" : "false"}
                @click=${() => this._selectTarget(u.key)}
              >
                ${
                  !u.available
                    ? html`<span class="mc-unit-offline-dot" aria-hidden="true"></span>`
                    : nothing
                }
                <span class="mc-unit-pill-text">${u.name}</span>
                ${
                  !u.available
                    ? html`<span class="mv-sr-only"> (${this._t("unit_offline_suffix")})</span>`
                    : nothing
                }
              </button>
            `,
          )}
        </div>
      `;
    }

    return html`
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
        <option value=${_HOUSE_SELECTOR_VALUE} ?selected=${currentVal === _HOUSE_SELECTOR_VALUE}>
          ${houseLabel}
        </option>
        ${meta.available_units.map(
          (u) => html`
            <option value=${u.key} ?selected=${u.key === currentVal}>
              ${u.available ? u.name : `${u.name} (${this._t("unit_offline_suffix")})`}
            </option>
          `,
        )}
      </select>
    `;
  }

  private _renderHeader(meta: ClimateHistoryMetaPayload): TemplateResult | typeof nothing {
    if (this._config.show_header === false) return nothing;
    const showSelector =
      this._config.show_unit_selector === true && meta.available_units.length >= 2;
    const showProfileBadge = this._config.show_profile_badge !== false;
    const houseTitle =
      (meta.compare_units?.length ?? 0) > 0
        ? this._t("title_house_compare")
        : this._t("title_house");
    // Keep the title stable when the unit switcher is visible so selecting Whole house never causes a redundant header jump.
    const title = showSelector
      ? this._t("title")
      : meta.scope === "house"
        ? houseTitle
        : this._config.compact_title
          ? this._t("title_room_short")
          : `${meta.name}`;

    return html`
      <div class="mv-card-header">
        <span class="mv-card-title">
          <ha-icon icon="mdi:chart-areaspline" aria-hidden="true"></ha-icon>
          <span>${title}</span>
        </span>
        <span class="mc-header-right">
          ${
            showSelector
              ? this._renderUnitSwitcher(meta)
              : showProfileBadge && meta.profile_label
                ? html`<span class="mv-chip">${meta.profile_label}</span>`
                : nothing
          }
        </span>
      </div>
    `;
  }

  private _orderedCrosshairRows(
    meta: ClimateHistoryMetaPayload,
    renderMetric: MeltemChartMetric,
    visibleSeries: readonly ChartSeriesDescriptor[],
    effectiveMap: Readonly<Record<string, readonly ChartPoint[]>>,
    hoverTimeMs: number,
    stepMode: ChartStepMode,
  ): Array<{ descriptor: ChartSeriesDescriptor; val: number | null }> {
    const rows = visibleSeries.map((s) => ({
      descriptor: s,
      val: interpolateSeriesAtTimestamp(effectiveMap[s.key] ?? [], hoverTimeMs, false, stepMode),
    }));
    if (isMultiRoomComparison(renderMetric, meta)) {
      rows.sort((a, b) => {
        if (a.val === null && b.val === null) return 0;
        if (a.val === null) return 1;
        if (b.val === null) return -1;
        return b.val - a.val;
      });
    }
    return rows;
  }

  private _computeCrosshairExtraLine(
    meta: ClimateHistoryMetaPayload,
    renderMetric: MeltemChartMetric,
    renderHumidityMode: HumidityChartMode,
    visibleSeries: readonly ChartSeriesDescriptor[],
    effectiveMap: Readonly<Record<string, readonly ChartPoint[]>>,
    hoverTimeMs: number,
    hoverIdx: number | null,
    stepMode: ChartStepMode,
    displayUnit: string,
    lang: string,
  ): string {
    const multiRoom = isMultiRoomComparison(renderMetric, meta);
    if (multiRoom && visibleSeries.length >= 2) {
      const vals: number[] = [];
      for (const s of visibleSeries) {
        const v = interpolateSeriesAtTimestamp(effectiveMap[s.key] ?? [], hoverTimeMs, false);
        if (v !== null && Number.isFinite(v)) vals.push(v);
      }
      if (vals.length >= 2) {
        const spread = Math.max(...vals) - Math.min(...vals);
        return this._t("tooltip_spread", {
          delta: formatChartValue(renderMetric, spread, lang, displayUnit, renderHumidityMode),
        });
      }
      return "";
    }

    const visibleKeys = new Set(visibleSeries.map((s) => s.key));

    if (!multiRoom && renderMetric === "airflow") {
      if (visibleKeys.has("supply_air_flow") && visibleKeys.has("extract_air_flow")) {
        const sup = interpolateSeriesAtTimestamp(
          effectiveMap.supply_air_flow ?? [],
          hoverTimeMs,
          false,
          stepMode,
        );
        const ext = interpolateSeriesAtTimestamp(
          effectiveMap.extract_air_flow ?? [],
          hoverTimeMs,
          false,
          stepMode,
        );
        if (sup !== null && ext !== null) {
          return `${this._t("series_balance")}: ${formatSignedChartDelta("airflow", sup - ext, lang, displayUnit)}`;
        }
      }
    } else if (!multiRoom && renderMetric === "temp") {
      if (visibleKeys.has("supply_air_temperature") && visibleKeys.has("outdoor_air_temperature")) {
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
          const delta = sup - out;
          const label = delta < -0.2 ? this._common("temp_cooling") : this._common("temp_gain");
          return `${label}: ${formatSignedChartDelta("temp", delta, lang, displayUnit)}`;
        }
      }
    } else if (!multiRoom && renderMetric === "humidity" && renderHumidityMode === "abs") {
      if (
        visibleKeys.has("absolute_humidity_supply_air") &&
        visibleKeys.has("absolute_humidity_extract_air")
      ) {
        const sup = interpolateSeriesAtTimestamp(
          effectiveMap.absolute_humidity_supply_air ?? [],
          hoverTimeMs,
          false,
        );
        const ext = interpolateSeriesAtTimestamp(
          effectiveMap.absolute_humidity_extract_air ?? [],
          hoverTimeMs,
          false,
        );
        if (sup !== null && ext !== null) {
          return this._t("tooltip_dehum_delta", {
            delta: formatSignedChartDelta("abs_humidity", sup - ext, lang, displayUnit),
          });
        }
      }
    }

    if (isStatisticsRange(this._seriesRange) && visibleSeries.length === 1 && hoverIdx !== null) {
      const pt = effectiveMap[visibleSeries[0].key]?.[hoverIdx];
      if (pt && pt.min !== undefined && pt.max !== undefined) {
        return this._t("tooltip_minmax", {
          min: formatChartValue(renderMetric, pt.min, lang, displayUnit, renderHumidityMode),
          max: formatChartValue(renderMetric, pt.max, lang, displayUnit, renderHumidityMode),
        });
      }
    }
    return "";
  }

  private _renderAirflowBalanceChip(
    meta: ClimateHistoryMetaPayload,
    displayUnit: string,
    lang: string,
  ): TemplateResult | typeof nothing {
    const states = this._ctrl.hass?.states;
    const sup = resolveLiveEntityValue("supply_air_flow", states, meta, displayUnit).value;
    const ext = resolveLiveEntityValue("extract_air_flow", states, meta, displayUnit).value;
    let bal: number | null = null;
    if (sup !== null && ext !== null) {
      bal = sup - ext;
    } else {
      bal = resolveLiveEntityValue("airflow_balance", states, meta, displayUnit).value;
    }
    if (bal === null || !Number.isFinite(bal)) return nothing;
    const isBalanced = Math.abs(bal) < 0.5;
    if (isBalanced) {
      return html`
        <span class="mv-chip is-compact is-ok">${this._common("balanced")}</span>
      `;
    }
    return html`
      <span class="mv-chip is-compact is-info">
        ${this._common("balance_delta", {
          delta: formatSignedChartDelta("airflow", bal, lang, displayUnit),
        })}
      </span>
    `;
  }

  private _renderSummaryText(
    meta: ClimateHistoryMetaPayload,
    geom: _PlotGeometry,
    seriesMatches: boolean,
    renderHumidityMode: HumidityChartMode,
    displayUnit: string,
    lang: string,
  ): TemplateResult {
    if (!seriesMatches || !geom.bounds) {
      return html`<span class="mc-span-text">${this._metricTabLabel(this._metric)}</span>`;
    }
    const avgSuffix =
      this._seriesRange === "30d"
        ? ` · ${this._t("tooltip_avg_daily")}`
        : this._seriesRange === "7d"
          ? ` · ${this._t("tooltip_avg_hourly")}`
          : "";

    if (isMultiRoomComparison(this._metric, meta)) {
      const spanText = this._t("window_span", {
        range: this._t(`range_${this._seriesRange}`),
        min: formatChartValue(this._metric, geom.bounds.min, lang, displayUnit, renderHumidityMode),
        max: formatChartValue(this._metric, geom.bounds.max, lang, displayUnit, renderHumidityMode),
      });
      return html`
        <div class="mc-summary-row">
          <span class="mc-span-text mc-span-strong">
            ${
              geom.visibleSeries.length === 1
                ? this._common("rooms_count_one")
                : this._common("rooms_count", { count: geom.visibleSeries.length })
            }
          </span>
          <span class="mc-span-text" aria-hidden="true">·</span>
          <span class="mc-span-text">${spanText}${avgSuffix}</span>
        </div>
      `;
    }

    if (this._metric === "temp") {
      const parts: TemplateResult[] = [];
      if (geom.tempDelta.avgDelta !== null) {
        const isCool = geom.tempDelta.avgDelta < -0.2;
        const deltaStr = formatSignedChartDelta("temp", geom.tempDelta.avgDelta, lang, displayUnit);
        parts.push(html`
          <span class="mc-span-text mc-span-strong">
            ${this._t(isCool ? "summary_temp_cooling" : "summary_temp_gain", { delta: deltaStr })}
          </span>
        `);
      }
      const roomPts = geom.visibleSeries.some((s) => s.key === "extract_air_temperature")
        ? (geom.effectiveMap.extract_air_temperature ?? [])
        : [];
      const roomBounds = computeMultiSeriesBounds({ r: roomPts }, false);
      if (roomBounds) {
        parts.push(html`
          <span class="mc-span-text">
            ${this._t("summary_room_span", {
              min: formatChartValue("temp", roomBounds.min, lang, displayUnit),
              max: formatChartValue("temp", roomBounds.max, lang, displayUnit),
            })}
          </span>
        `);
      } else {
        const outPts = geom.visibleSeries.some((s) => s.key === "outdoor_air_temperature")
          ? (geom.effectiveMap.outdoor_air_temperature ?? [])
          : [];
        const outBounds = computeMultiSeriesBounds({ o: outPts }, false);
        if (outBounds) {
          parts.push(html`
            <span class="mc-span-text">
              ${this._t("summary_outdoor_span", {
                min: formatChartValue("temp", outBounds.min, lang, displayUnit),
                max: formatChartValue("temp", outBounds.max, lang, displayUnit),
              })}
            </span>
          `);
        }
      }
      if (parts.length > 0) {
        return html`
          <div class="mc-summary-row">
            ${parts.map(
              (part, idx) => html`
                ${idx > 0 ? html`<span class="mc-span-text" aria-hidden="true">·</span>` : nothing}
                ${part}
              `,
            )}
            ${avgSuffix ? html`<span class="mc-span-text">${avgSuffix}</span>` : nothing}
          </div>
        `;
      }
    }

    if (this._metric === "airflow") {
      const spanText = this._t("window_span", {
        range: this._t(`range_${this._seriesRange}`),
        min: formatChartValue("airflow", geom.bounds.min, lang, displayUnit),
        max: formatChartValue("airflow", geom.bounds.max, lang, displayUnit),
      });
      const showInlineBalance = availableMetricsForMeta(meta).length > 1;
      return html`
        <div class="mc-summary-row">
          <span class="mc-span-text">${spanText}${avgSuffix}</span>
          ${showInlineBalance ? this._renderAirflowBalanceChip(meta, displayUnit, lang) : nothing}
        </div>
      `;
    }

    const baseSpan = this._t("window_span", {
      range: this._t(`range_${this._seriesRange}`),
      min: formatChartValue(this._metric, geom.bounds.min, lang, displayUnit, renderHumidityMode),
      max: formatChartValue(this._metric, geom.bounds.max, lang, displayUnit, renderHumidityMode),
    });

    let peakStr = "";
    if (
      !isStatisticsRange(this._seriesRange) &&
      (this._metric === "co2" || this._metric === "voc" || this._metric === "humidity") &&
      geom.visibleSeries.length > 0
    ) {
      const primaryPts = geom.effectiveMap[geom.visibleSeries[0].key] ?? [];
      const peak = findSeriesPeak(primaryPts);
      if (peak && peak.v > geom.bounds.min) {
        peakStr = this._t("summary_peak", {
          value: formatChartValue(this._metric, peak.v, lang, displayUnit, renderHumidityMode),
          time: formatTooltipTime(peak.t, this._seriesRange, lang, geom.endMs),
        });
      }
    }

    return html`
      <div class="mc-summary-row">
        <span class="mc-span-text">${baseSpan}${avgSuffix}</span>
        ${peakStr ? html`<span class="mc-span-text">· ${peakStr}</span>` : nothing}
      </div>
    `;
  }

  private _renderScrubDock(
    meta: ClimateHistoryMetaPayload,
    renderMetric: MeltemChartMetric,
    renderHumidityMode: HumidityChartMode,
    visibleSeries: readonly ChartSeriesDescriptor[],
    effectiveMap: Readonly<Record<string, readonly ChartPoint[]>>,
    hoverTimeMs: number,
    endMs: number,
    stepMode: ChartStepMode,
    extraLine: string,
    displayUnit: string,
  ): TemplateResult {
    const lang = this._lang();
    const avgLabel =
      this._seriesRange === "30d"
        ? this._t("tooltip_avg_daily")
        : this._seriesRange === "7d"
          ? this._t("tooltip_avg_hourly")
          : "";
    const rows = this._orderedCrosshairRows(
      meta,
      renderMetric,
      visibleSeries,
      effectiveMap,
      hoverTimeMs,
      stepMode,
    );
    return html`
      <div class="mc-scrub-dock">
        <div class="mc-scrub-dock-head">
          <span class="mc-scrub-dock-time">
            <span>${formatTooltipTime(hoverTimeMs, this._seriesRange, lang, endMs)}</span>
            ${avgLabel ? html`<span class="mc-scrub-avg-tag">· ${avgLabel}</span>` : nothing}
          </span>
          ${
            this._hoverPinnedByTouch
              ? html`
                  <button
                    type="button"
                    class="mc-scrub-dismiss"
                    aria-label=${this._t("scrub_dismiss")}
                    @click=${() => this._clearHover()}
                  >
                    <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
                  </button>
                `
              : nothing
          }
        </div>
        <div class="mc-scrub-dock-items">
          ${rows.map(
            ({ descriptor: s, val }) => html`
              <span class="mc-scrub-dock-item">
                <span class="mc-tt-dot" style="background:${s.color}"></span>
                <span>${this._seriesLabel(s)}</span>
                <span class="mc-tt-val">
                  ${formatChartValue(renderMetric, val, lang, displayUnit, renderHumidityMode)}
                </span>
              </span>
            `,
          )}
          ${extraLine ? html`<span class="mc-scrub-avg-tag">· ${extraLine}</span>` : nothing}
        </div>
      </div>
    `;
  }

  private _renderPlot(
    meta: ClimateHistoryMetaPayload,
    renderMetric: MeltemChartMetric,
    renderHumidityMode: HumidityChartMode,
    activeSeries: readonly ChartSeriesDescriptor[],
    geom: _PlotGeometry,
    displayUnit: string,
  ): TemplateResult | typeof nothing {
    const lang = this._lang();
    const accent = METRIC_COLORS[renderMetric];
    const minMaxColor = geom.visibleSeries[0]?.color ?? accent;
    const currentTargetKey = `${meta.scope}|${meta.unit_key ?? ""}`;
    const effHumMode = this._effectiveHumidityMode(meta);
    const isSwitching = this._switchingTarget && !this._ctrl.error;
    const isStale =
      (this._loadingSeries || isSwitching) &&
      (this._seriesMetric !== this._metric ||
        this._seriesHumidityMode !== effHumMode ||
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
      visibleSeries,
      startMs,
      endMs,
      stepMode,
      threshold,
      thresholdY,
      thresholdActive,
      yDomain,
      yDecimals,
      widestTick,
      anchorPoints,
      tempDelta,
      minMaxPath,
      seriesItems,
      xTicks,
      midnightMarkers,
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
            meta,
            renderMetric,
            renderHumidityMode,
            visibleSeries,
            effectiveMap,
            hoverTimeMs,
            hoverIdx,
            stepMode,
            displayUnit,
            lang,
          )
        : "";

    const targetName =
      meta.name || (meta.scope === "house" ? this._t("title_house") : this._t("title"));
    const ariaLabel = bounds
      ? this._t("aria_plot_with_bounds", {
          target: targetName,
          metric: this._metricTabLabel(renderMetric),
          range: this._t(`range_${this._seriesRange}`),
          min: formatChartValue(renderMetric, bounds.min, lang, displayUnit, renderHumidityMode),
          max: formatChartValue(renderMetric, bounds.max, lang, displayUnit, renderHumidityMode),
        })
      : this._t("aria_plot", {
          target: targetName,
          metric: this._metricTabLabel(renderMetric),
          range: this._t(`range_${this._seriesRange}`),
        });

    const srLiveText =
      this._hoverAnnounceLive && hoverTimeMs !== null
        ? [
            `${formatTooltipTime(hoverTimeMs, this._seriesRange, lang, endMs)}: ${this._orderedCrosshairRows(
              meta,
              renderMetric,
              visibleSeries,
              effectiveMap,
              hoverTimeMs,
              stepMode,
            )
              .map(
                ({ descriptor: s, val }) =>
                  `${this._seriesLabel(s)} ${formatChartValue(renderMetric, val, lang, displayUnit, renderHumidityMode)}`,
              )
              .join(", ")}`,
            extraLine,
          ]
            .filter(Boolean)
            .join(". ")
        : "";

    const gradGainId = `mc-grad-gain-${this._svgUid}`;
    const gradCoolId = `mc-grad-cool-${this._svgUid}`;
    const thresholdBadgeText =
      threshold !== null
        ? renderMetric === "co2"
          ? `${threshold}${isGermanLang(lang) ? "\u00a0" : " "}ppm`
          : `${threshold}${isGermanLang(lang) ? "\u00a0" : ""}%`
        : "";

    return html`
      <div
        class="mc-chart-stage ${isStale ? "is-stale" : ""}"
        aria-busy=${isStale ? "true" : "false"}
        style="--mc-accent:${accent};--mc-minmax-color:${minMaxColor}"
      >
        ${
          this._isNarrowPlot && hoverTimeMs !== null
            ? this._renderScrubDock(
                meta,
                renderMetric,
                renderHumidityMode,
                visibleSeries,
                effectiveMap,
                hoverTimeMs,
                endMs,
                stepMode,
                extraLine,
                displayUnit,
              )
            : nothing
        }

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
                <defs>
                  <linearGradient id=${gradGainId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="var(--mv-recovery-color, #10b981)" stop-opacity="0.22" />
                    <stop offset="100%" stop-color="var(--mv-recovery-color, #10b981)" stop-opacity="0.05" />
                  </linearGradient>
                  <linearGradient id=${gradCoolId} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stop-color="var(--mv-supply-color, #0288d1)" stop-opacity="0.22" />
                    <stop offset="100%" stop-color="var(--mv-supply-color, #0288d1)" stop-opacity="0.05" />
                  </linearGradient>
                  ${seriesItems.map(({ descriptor: s, areaPath }) =>
                    areaPath
                      ? svg`
                          <linearGradient
                            id=${`mc-grad-area-${this._svgUid}-${s.key}`}
                            x1="0"
                            y1="0"
                            x2="0"
                            y2="1"
                          >
                            <stop offset="0%" stop-color=${s.color} stop-opacity="0.18" />
                            <stop offset="100%" stop-color=${s.color} stop-opacity="0.02" />
                          </linearGradient>
                        `
                      : nothing,
                  )}
                </defs>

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

                ${xTicks.map((tick) => {
                  if (tick.frac <= 0.02 || tick.frac >= 0.98) return nothing;
                  const x = (tick.frac * PLOT_W).toFixed(2);
                  return svg`
                    <line
                      x1=${x}
                      x2=${x}
                      y1="0"
                      y2=${PLOT_H}
                      stroke="var(--divider-color, rgba(127, 127, 127, 0.14))"
                      stroke-width="1"
                      stroke-dasharray="2 4"
                      vector-effect="non-scaling-stroke"
                    />
                  `;
                })}

                ${midnightMarkers.map((m) => {
                  const x = (m.frac * PLOT_W).toFixed(2);
                  return svg`
                    <line
                      x1=${x}
                      x2=${x}
                      y1="0"
                      y2=${PLOT_H}
                      stroke="var(--secondary-text-color, #888)"
                      stroke-opacity="0.38"
                      stroke-width="1"
                      stroke-dasharray="3 3"
                      vector-effect="non-scaling-stroke"
                    />
                  `;
                })}

                ${
                  tempDelta.gainPath
                    ? svg`<path d=${tempDelta.gainPath} fill=${`url(#${gradGainId})`} stroke="none" />`
                    : nothing
                }
                ${
                  tempDelta.coolingPath
                    ? svg`<path d=${tempDelta.coolingPath} fill=${`url(#${gradCoolId})`} stroke="none" />`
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
                          stroke-opacity=${thresholdActive === false ? "0.55" : "1"}
                          stroke-width="1.5"
                          stroke-dasharray="5 4"
                          vector-effect="non-scaling-stroke"
                        />
                      `
                    : nothing
                }

                ${seriesItems.map(
                  ({ descriptor: s, linePath, areaPath }) => svg`
                    ${
                      areaPath
                        ? svg`<path d=${areaPath} fill=${`url(#mc-grad-area-${this._svgUid}-${s.key})`} stroke="none" />`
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
                hoverTimeMs === null
                  ? midnightMarkers.map(
                      (m) => html`
                        <span
                          class="mc-midnight-lbl"
                          style="left:${(m.frac * 100).toFixed(2)}%"
                          aria-hidden="true"
                        >
                          ${m.label}
                        </span>
                      `,
                    )
                  : nothing
              }

              ${
                thresholdY !== null && thresholdBadgeText && hoverTimeMs === null
                  ? html`
                      <span
                        class="mc-threshold-badge ${thresholdActive === false ? "is-inactive" : ""}"
                        style="top:${((thresholdY / PLOT_H) * 100).toFixed(2)}%"
                        aria-hidden="true"
                      >
                        ${thresholdBadgeText}
                      </span>
                    `
                  : nothing
              }

              ${
                hoverTimeMs === null
                  ? seriesItems.map(({ descriptor: s, lastPoint }) =>
                      lastPoint
                        ? html`
                            <span
                              class="mc-live-dot"
                              style="left:${lastPoint.xPct.toFixed(2)}%;top:${lastPoint.yPct.toFixed(2)}%;background:${s.color}"
                              aria-hidden="true"
                            ></span>
                          `
                        : nothing,
                    )
                  : nothing
              }

              ${
                hoverTimeMs !== null && hoverXPct !== null
                  ? visibleSeries.map((s) => {
                      const val = interpolateSeriesAtTimestamp(
                        effectiveMap[s.key] ?? [],
                        hoverTimeMs,
                        false,
                        stepMode,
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
                !this._isNarrowPlot && hoverTimeMs !== null && hoverXPct !== null
                  ? this._renderCrosshairTooltip(
                      meta,
                      renderMetric,
                      renderHumidityMode,
                      visibleSeries,
                      effectiveMap,
                      hoverTimeMs,
                      endMs,
                      hoverXPct,
                      stepMode,
                      extraLine,
                      displayUnit,
                    )
                  : nothing
              }
            </div>
            <span class="mc-sr-live" aria-live="polite" aria-atomic="true">${srLiveText}</span>

            <div class="mc-x-wrap" aria-hidden="true">
              <div class="mc-x-ticks">
                ${xTicks.map(
                  (tick) => html`
                    <span
                      class="mc-x-tick ${tick.align === "end" ? "is-end" : ""}"
                      style="left:${(tick.frac * 100).toFixed(1)}%"
                    ></span>
                  `,
                )}
              </div>
              <div class="mc-x-axis">
                ${xTicks.map((tick) => {
                  const posCls = `is-${tick.align}`;
                  const quarterCls = tick.isSecondary ? "is-quarter" : "";
                  const style = tick.align === "mid" ? `left:${(tick.frac * 100).toFixed(2)}%` : "";
                  return html`
                    <span class="mc-x-lbl ${posCls} ${quarterCls}" style=${style}>
                      ${tick.label}
                    </span>
                  `;
                })}
              </div>
            </div>
          </div>
        </div>

        ${this._renderLegend(
          meta,
          renderMetric,
          renderHumidityMode,
          activeSeries,
          displayUnit,
          threshold,
          thresholdActive,
          tempDelta,
          Boolean(minMaxPath),
        )}
      </div>
    `;
  }

  private _renderCrosshairTooltip(
    meta: ClimateHistoryMetaPayload,
    renderMetric: MeltemChartMetric,
    renderHumidityMode: HumidityChartMode,
    visibleSeries: readonly ChartSeriesDescriptor[],
    effectiveMap: Readonly<Record<string, readonly ChartPoint[]>>,
    hoverTimeMs: number,
    endMs: number,
    hoverXPct: number,
    stepMode: ChartStepMode,
    extraLine: string,
    displayUnit: string,
  ): TemplateResult {
    const lang = this._lang();
    const placeLeft = hoverXPct > 55;
    const posStyle = placeLeft
      ? `right:clamp(4px, ${Math.max(4, 100 - hoverXPct + 2).toFixed(1)}%, max(4px, calc(100% - 244px)));left:auto`
      : `left:clamp(4px, ${Math.max(4, hoverXPct + 2).toFixed(1)}%, max(4px, calc(100% - 244px)));right:auto`;
    const avgLabel =
      this._seriesRange === "30d"
        ? this._t("tooltip_avg_daily")
        : this._seriesRange === "7d"
          ? this._t("tooltip_avg_hourly")
          : "";
    const rows = this._orderedCrosshairRows(
      meta,
      renderMetric,
      visibleSeries,
      effectiveMap,
      hoverTimeMs,
      stepMode,
    );

    return html`
      <div class="mc-tooltip" data-hover-x=${hoverXPct.toFixed(2)} style=${posStyle}>
        <span class="mc-tt-time">
          <span>${formatTooltipTime(hoverTimeMs, this._seriesRange, lang, endMs)}</span>
          ${avgLabel ? html`<span class="mc-tt-avg">${avgLabel}</span>` : nothing}
        </span>
        ${rows.map(
          ({ descriptor: s, val }) => html`
            <span class="mc-tt-row">
              <span class="mc-tt-series">
                <span class="mc-tt-dot" style="background:${s.color}"></span>
                <span class="mc-tt-name">${this._seriesLabel(s)}</span>
              </span>
              <span class="mc-tt-val">
                ${formatChartValue(renderMetric, val, lang, displayUnit, renderHumidityMode)}
              </span>
            </span>
          `,
        )}
        ${extraLine ? html`<span class="mc-tt-meta">${extraLine}</span>` : nothing}
      </div>
    `;
  }

  private _renderLegendSwatch(color: string, dash?: string): TemplateResult {
    return html`
      <svg
        class="mc-swatch-line ${dash ? "is-dashed" : ""}"
        viewBox="0 0 22 6"
        width="22"
        height="6"
        aria-hidden="true"
        style="color:${color}"
      >
        <line
          x1="0"
          y1="3"
          x2="22"
          y2="3"
          stroke="currentColor"
          stroke-width="2.5"
          stroke-linecap=${dash ? "butt" : "round"}
          stroke-dasharray=${dash ?? ""}
        />
      </svg>
    `;
  }

  private _renderLegend(
    meta: ClimateHistoryMetaPayload,
    renderMetric: MeltemChartMetric,
    renderHumidityMode: HumidityChartMode,
    activeSeries: readonly ChartSeriesDescriptor[],
    displayUnit: string,
    threshold: number | null,
    thresholdActive: boolean | null,
    tempDelta: TempDeltaPolygons,
    hasMinMax: boolean,
  ): TemplateResult {
    const lang = this._lang();
    const states = this._ctrl.hass?.states;
    const interactive = activeSeries.length > 1;
    const visibleCount = activeSeries.filter((s) => !this._hiddenSeries.includes(s.key)).length;
    const hasTempGain = Boolean(tempDelta.gainPath);
    const hasTempCooling = Boolean(tempDelta.coolingPath);

    return html`
      <div class="mc-legend">
        ${activeSeries.map((s) => {
          const isHidden = this._hiddenSeries.includes(s.key);
          const liveVal = resolveSeriesLiveValue(s, states, meta, renderMetric, displayUnit).value;
          const liveStr =
            liveVal !== null
              ? formatChartValue(renderMetric, liveVal, lang, displayUnit, renderHumidityMode)
              : "";
          const label = this._seriesLabel(s);

          if (interactive) {
            const isLastVisible = !isHidden && visibleCount <= 1;
            const toggleAria = this._t("series_toggle_aria", { series: label });
            const ariaLabel = liveStr ? `${toggleAria}: ${liveStr}` : toggleAria;
            return html`
              <button
                type="button"
                class="mc-leg-btn ${isHidden ? "is-hidden" : ""}"
                aria-pressed=${isHidden ? "false" : "true"}
                aria-label=${ariaLabel}
                ?disabled=${isLastVisible}
                @click=${() => this._toggleSeriesVisibility(s.key, activeSeries)}
              >
                ${this._renderLegendSwatch(s.color, s.dash)}
                <span>${label}</span>
                ${liveStr ? html`<span class="mc-leg-val">${liveStr}</span>` : nothing}
              </button>
            `;
          }
          return html`
            <span class="mc-leg-item">
              ${this._renderLegendSwatch(s.color, s.dash)}
              <span>${label}</span>
              ${liveStr ? html`<span class="mc-leg-val">${liveStr}</span>` : nothing}
            </span>
          `;
        })}
        ${
          hasTempGain
            ? html`
                <span class="mc-leg-item">
                  <span class="mc-swatch-area"></span>
                  <span>${this._common("temp_gain")}</span>
                  <mv-tooltip
                    text=${this._t("temp_gain_tooltip")}
                    label=${this._t("temp_gain_tooltip_aria")}
                  ></mv-tooltip>
                </span>
              `
            : nothing
        }
        ${
          hasTempCooling
            ? html`
                <span class="mc-leg-item">
                  <span class="mc-swatch-area is-cooling"></span>
                  <span>${this._common("temp_cooling")}</span>
                  <mv-tooltip
                    text=${this._t("temp_cooling_tooltip")}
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
                  <span>
                    ${this._t(this._seriesRange === "30d" ? "series_minmax_daily" : "series_minmax")}
                  </span>
                </span>
              `
            : nothing
        }
        ${
          threshold !== null
            ? html`
                <span class="mc-leg-item">
                  ${this._renderLegendSwatch("var(--mc-color-threshold)", "5 4")}
                  <span>
                    ${this._t(renderMetric === "co2" ? "threshold_co2" : "threshold_humidity", {
                      value: threshold,
                    })}
                  </span>
                  <mv-tooltip
                    text=${this._t(
                      renderMetric === "co2"
                        ? thresholdActive === false
                          ? "threshold_tooltip_co2_inactive"
                          : "threshold_tooltip_co2"
                        : thresholdActive === false
                          ? "threshold_tooltip_humidity_inactive"
                          : "threshold_tooltip_humidity",
                      { value: threshold },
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
      const houseSkel = this._config.scope === "house";
      return html`
        <ha-card>
          <div class="mv-skeleton" aria-busy="true">
            <div class="mv-skel-box" style="width:48%"></div>
            ${
              !houseSkel
                ? html`
                    <div class="mc-skel-tabs">
                      <div class="mv-skel-box mc-skel-tab"></div>
                      <div class="mv-skel-box mc-skel-tab"></div>
                      <div class="mv-skel-box mc-skel-tab"></div>
                    </div>
                  `
                : nothing
            }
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
    const effHumMode = this._effectiveHumidityMode(meta);
    const hasStaleSeriesData =
      this._seriesTargetKey === currentTargetKey &&
      Object.values(this._seriesMap).some((pts) => pts.length > 0);
    const renderMetric =
      this._loadingSeries && hasStaleSeriesData && availMetrics.includes(this._seriesMetric)
        ? this._seriesMetric
        : this._metric;
    const renderHumidityMode: HumidityChartMode =
      this._loadingSeries && hasStaleSeriesData ? this._seriesHumidityMode : effHumMode;
    const selectedSeries = seriesForMetric(this._metric, meta, effHumMode);
    const activeSeries =
      renderMetric === this._metric && renderHumidityMode === effHumMode
        ? selectedSeries
        : seriesForMetric(renderMetric, meta, renderHumidityMode);
    const displayUnit = resolveMetricDisplayUnit(
      renderMetric,
      meta,
      this._ctrl.hass?.states,
      renderHumidityMode,
      this._ctrl.hass?.config?.unit_system?.temperature,
    );
    const geom = this._getPlotGeometry(
      meta,
      renderMetric,
      renderHumidityMode,
      activeSeries,
      lang,
      displayUnit,
    );
    const seriesMatches =
      this._seriesMetric === this._metric &&
      this._seriesHumidityMode === effHumMode &&
      this._seriesRange === this._range &&
      this._seriesTargetKey === currentTargetKey;
    const visibleSelected = this._visibleSeriesFor(selectedSeries);
    const primaryDescriptor = visibleSelected[0] ?? selectedSeries[0];
    const primaryEntityId = primaryDescriptor ? seriesEntityId(primaryDescriptor, meta) : undefined;
    const openHistoryLabel = primaryDescriptor
      ? this._t("open_history_series", { series: this._seriesLabel(primaryDescriptor) })
      : this._t("open_history");
    const selectedThreshold = thresholdForMetric(this._metric, meta, effHumMode);
    const showHumiditySwitch =
      this._metric === "humidity" &&
      supportsAbsoluteHumidity(meta) &&
      supportsRelativeHumidity(meta);
    const hasTabs = availMetrics.length > 1;
    const showToolbarSelector =
      this._config.show_header === false &&
      this._config.show_unit_selector === true &&
      meta.available_units.length >= 2;
    const singleLive = !hasTabs ? this._tabLiveSummary(this._metric, meta) : null;

    const panelContent = html`
      <div class="mc-toolbar">
        <div class="mc-meta-summary">
          ${
            singleLive
              ? html`
                  <span class="mc-single-live">
                    <ha-icon icon=${METRIC_ICONS[this._metric]} aria-hidden="true"></ha-icon>
                    ${
                      singleLive.srText
                        ? html`
                            <span aria-hidden="true">${singleLive.text}</span>
                            <span class="mv-sr-only">${singleLive.srText}</span>
                          `
                        : html`<span>${singleLive.text}</span>`
                    }
                    ${
                      this._metric === "airflow"
                        ? this._renderAirflowBalanceChip(meta, displayUnit, lang)
                        : nothing
                    }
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
          ${this._renderSummaryText(meta, geom, seriesMatches, renderHumidityMode, displayUnit, lang)}
        </div>

        <div class="mc-controls">
          ${showToolbarSelector ? this._renderUnitSwitcher(meta) : nothing}
          ${
            showHumiditySwitch
              ? html`
                  <div
                    class="mv-segmented mc-hum-mode"
                    role="group"
                    aria-label=${this._t("humidity_mode_aria")}
                  >
                    <button
                      type="button"
                      class="mv-seg-btn ${effHumMode === "rh" ? "is-active" : ""}"
                      aria-pressed=${effHumMode === "rh" ? "true" : "false"}
                      @click=${() => this._selectHumidityMode("rh")}
                    >
                      ${this._t("humidity_mode_rh")}
                    </button>
                    <button
                      type="button"
                      class="mv-seg-btn ${effHumMode === "abs" ? "is-active" : ""}"
                      aria-pressed=${effHumMode === "abs" ? "true" : "false"}
                      @click=${() => this._selectHumidityMode("abs")}
                    >
                      ${this._t("humidity_mode_abs")}
                    </button>
                  </div>
                `
              : nothing
          }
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
                    aria-label=${openHistoryLabel}
                    title=${openHistoryLabel}
                    @click=${() => dispatchMoreInfo(this, primaryEntityId)}
                  >
                    <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                  </button>
                `
              : nothing
          }
        </div>
      </div>

      ${this._renderPlot(meta, renderMetric, renderHumidityMode, activeSeries, geom, displayUnit)}
    `;

    return html`
      <ha-card>
        ${this._renderHeader(meta)}
        <div class="mv-stack">
          ${renderPostLoadErrorBanner(err, this._common("retry"), () => this._onMetaRetryClick())}

          <div
            class="mv-alert-stack ${meta.available ? "is-empty" : ""}"
            role="status"
            aria-live="polite"
          >
            ${
              !meta.available
                ? html`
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
                  `
                : nothing
            }
          </div>

          ${
            hasTabs
              ? html`
                  <div
                    class="mc-tabs"
                    data-count=${availMetrics.length}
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
                            <span class="mc-tab-name">${this._metricTabLabel(m)}</span>
                          </span>
                          <span class="mc-tab-val ${summary.text === "—" ? "is-muted" : ""}">
                            ${
                              summary.srText
                                ? html`
                                    <span aria-hidden="true">${summary.text}</span>
                                    <span class="mv-sr-only">${summary.srText}</span>
                                  `
                                : summary.text
                            }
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
