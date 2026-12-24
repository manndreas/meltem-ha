/**
 * Interactive Ventilation & Climate History Card (`custom:meltem-climate-chart-card`).
 *
 * Displays capability-gated 6h / 24h (`history/history_during_period`) and
 * 7d / 30d (`recorder/statistics_during_period`) SVG trend charts for Meltem M-WRG
 * units or whole-house totals.
 */

import { html, LitElement, nothing, type TemplateResult } from "lit";

import "../../components/tooltip.ts";
import { CardWidthController } from "../../controllers/card_width.ts";
import { WidgetDataController } from "../../controllers/widget_data.ts";
import {
  MV_ALERT_STYLES,
  MV_BUTTON_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_SEGMENTED_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import type { ClimateHistoryMetaPayload, HomeAssistant } from "../../types.ts";
import {
  renderAlertRow,
  renderEmptyState,
  renderErrorBox,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { cardMeta, resolveCardSize, resolveGridOptions } from "../meta.ts";
import {
  CLIMATE_CHART_SELECT_UNIT_EVENT,
  dispatchMoreInfo,
  normalizeTargetRef,
  resolveCardLang,
} from "../shared.ts";
import {
  computeTabLiveSummary,
  createChartTextHelper,
  HOUSE_SELECTOR_VALUE,
  renderAirflowBalanceChip,
  renderChartHeader,
  renderSummaryText,
  renderUnitSwitcher,
} from "./climate-chart-chrome.ts";
import {
  availableMetricsForMeta,
  type ChartPoint,
  type ChartSeriesDescriptor,
  type ClimateChartCardConfig,
  type HumidityChartMode,
  METRIC_COLORS,
  METRIC_ICONS,
  type MeltemChartMetric,
  type MeltemChartRange,
  resolveMetricDisplayUnit,
  seriesEntityId,
  seriesForMetric,
  supportsAbsoluteHumidity,
  supportsRelativeHumidity,
  thresholdForMetric,
} from "./climate-chart-logic.ts";
import {
  computePlotGeometry,
  type PlotGeometry,
  renderChartPlot,
  visibleSeriesFor,
} from "./climate-chart-plot.ts";
import { ChartScrubController } from "./climate-chart-scrub.ts";
import { ChartSeriesController } from "./climate-chart-series.ts";
import { CLIMATE_CHART_STYLES, MV_SELECT_STYLES } from "./climate-chart-styles.ts";

export type {
  ChartPoint,
  ClimateChartCardConfig,
  HumidityChartMode,
  MeltemChartMetric,
  MeltemChartRange,
};

export { CLIMATE_CHART_SELECT_UNIT_EVENT };

const _META = cardMeta("meltem-climate-chart-card");
const _RANGES: readonly MeltemChartRange[] = ["6h", "24h", "7d", "30d"];
let _chartSvgSeq = 0;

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
  if (raw.scope === "room" || raw.scope === "house") out.scope = raw.scope;
  const unit = normalizeTargetRef(raw.unit);
  if (unit) out.unit = unit;
  const entity = normalizeTargetRef(raw.entity);
  if (entity) out.entity = entity;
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
    _hiddenSeries: { state: true },
    _liveTick: { state: true },
    _isNarrowPlot: { state: true },
    _isWideHeader: { state: true },
  };

  static getStubConfig(): ClimateChartCardConfig {
    return _META.stubConfig() as ClimateChartCardConfig;
  }

  static getConfigForm(): Record<string, unknown> {
    return _META.configForm?.() ?? {};
  }

  private readonly _svgUid: number;
  private readonly _ctrl: WidgetDataController<ClimateHistoryMetaPayload>;
  private readonly _series: ChartSeriesController;
  private readonly _scrub: ChartScrubController;
  private _lastWatchKey = "";
  private _hasConfig = false;
  private _metricChosenByUser = false;
  private _cachedMetaRef: ClimateHistoryMetaPayload | null = null;
  private _cachedWatchEntityIds: string[] = [];
  private _plotCache: PlotGeometry | null = null;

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
  declare private _hiddenSeries: readonly string[];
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
    this._hiddenSeries = [];
    this._liveTick = 0;
    this._isNarrowPlot = false;
    this._isWideHeader = false;

    this._ctrl = new WidgetDataController<ClimateHistoryMetaPayload>(this, {
      subscribeType: "meltem_ventilation/subscribe_climate_history_meta",
      fallbackType: "meltem_ventilation/climate_history_meta",
      getParams: () => this._buildWsParams(),
      getWatchKey: () => this._computeWatchKey(),
      onData: (payload) => this._handleMetaData(payload),
    });

    this._scrub = new ChartScrubController(this, () => this._isNarrowPlot);

    this._series = new ChartSeriesController(this, {
      getHass: () => this._ctrl.hass,
      getMeta: () => this._ctrl.data,
      getMetric: () => this._metric,
      getRange: () => this._range,
      getEffectiveHumidityMode: (meta) => this._effectiveHumidityMode(meta),
      getLang: () => this._lang(),
      serverNowMs: () => this._ctrl.serverNowMs(),
      onBeforeFetch: () => this._scrub.clear(false),
      onSeriesChanged: () => {
        this._plotCache = null;
      },
    });

    new CardWidthController(this, (width) => {
      this._isNarrowPlot = width < 480;
      this._isWideHeader = width >= 680;
    });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (typeof window !== "undefined") {
      window.addEventListener(CLIMATE_CHART_SELECT_UNIT_EVENT, this._onExternalSelectUnit);
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    if (typeof window !== "undefined") {
      window.removeEventListener(CLIMATE_CHART_SELECT_UNIT_EVENT, this._onExternalSelectUnit);
    }
    this._switchingTarget = false;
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
      this._scrub.clear();
      this._selectedTarget = null;
      this._switchingTarget = false;
      this._hiddenSeries = [];
      this._series.reset({ clearTargetKey: true });
    }
    this._ctrl.resetForConfig(targetChanged);
    if (!targetChanged && this._ctrl.data?.found) {
      const avail = availableMetricsForMeta(this._ctrl.data);
      if (avail.length > 0 && !avail.includes(this._metric)) {
        this._metric = avail[0];
        this._hiddenSeries = [];
      }
      if (this._metric !== prevMetric || this._range !== prevRange) {
        this._scrub.clear();
        void this._series.fetchSeries(false);
      }
    }
  }

  set hass(hass: HomeAssistant | null | undefined) {
    this._ctrl.setHass(hass);
    if (hass) {
      const nextWatch = this._computeWatchKey();
      if (nextWatch !== this._lastWatchKey) {
        this._lastWatchKey = nextWatch;
        this._liveTick += 1;
        this._series.syncDisplayUnit(hass);
      }
    }
  }

  get hass(): HomeAssistant | null {
    return this._ctrl.hass;
  }

  getCardSize(): number {
    return resolveCardSize(_META);
  }

  getGridOptions(): Record<string, unknown> {
    return resolveGridOptions(_META);
  }

  private _lang(): string {
    return resolveCardLang(this._ctrl.hass, this._config.language);
  }

  private _buildWsParams(): Record<string, unknown> {
    const params: Record<string, unknown> = { language: this._lang() };
    if (this._selectedTarget === HOUSE_SELECTOR_VALUE) {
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

  private _handleMetaData(payload: ClimateHistoryMetaPayload): void {
    this._switchingTarget = false;
    if (!payload.found) {
      this._series.reset();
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
    void this._series.fetchSeries(false);
  }

  private _selectMetric(metric: MeltemChartMetric): void {
    if (this._metric === metric) return;
    this._metric = metric;
    this._metricChosenByUser = true;
    this._hiddenSeries = [];
    this._scrub.clear();
    void this._series.fetchSeries(false);
  }

  private _selectHumidityMode(mode: HumidityChartMode): void {
    if (this._humidityMode === mode) return;
    this._humidityMode = mode;
    this._hiddenSeries = [];
    this._plotCache = null;
    this._scrub.clear();
    void this._series.fetchSeries(false);
  }

  private _selectRange(range: MeltemChartRange): void {
    if (this._range === range) return;
    this._range = range;
    this._scrub.clear();
    void this._series.fetchSeries(false);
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
    this._scrub.clear();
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
        ? HOUSE_SELECTOR_VALUE
        : (this._ctrl.data?.unit_key ?? ""));
    if (val === currentEffective && !this._ctrl.error) return;
    this._scrub.clear();
    this._selectedTarget = val;
    this._switchingTarget = true;
    this._hiddenSeries = [];
    this._series.reset({ clearTargetKey: true });
    this._ctrl.resetForConfig(false, true);
  }

  private _onMetaRetryClick(): void {
    this._series.clearForRetry();
    this._ctrl.retry();
  }

  private _onSeriesRetryClick(): void {
    this._series.clearForRetry();
    if (!this._ctrl.data || this._ctrl.error) {
      this._ctrl.retry();
    } else {
      void this._series.fetchSeries(true);
    }
  }

  override render(): TemplateResult {
    void this._liveTick;
    const meta = this._ctrl.data;
    const loading = this._ctrl.loading;
    const err = this._ctrl.error;
    const text = createChartTextHelper(this._lang());
    const states = this._ctrl.hass?.states;
    const fallbackTempUnit = this._ctrl.hass?.config?.unit_system?.temperature;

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
          ${renderErrorBox(err, text.common("retry"), () => this._onMetaRetryClick())}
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
          ${
            showRecoveryHeader && meta
              ? renderChartHeader({
                  meta,
                  config: this._config,
                  selectedTarget: this._selectedTarget,
                  isWideHeader: this._isWideHeader,
                  text,
                  onSelectTarget: (val) => this._selectTarget(val),
                })
              : nothing
          }
          ${renderEmptyState(text.common("unit_not_found"), "mdi:chart-areaspline")}
        </ha-card>
      `;
    }

    const availMetrics = availableMetricsForMeta(meta);
    const headerTpl = renderChartHeader({
      meta,
      config: this._config,
      selectedTarget: this._selectedTarget,
      isWideHeader: this._isWideHeader,
      text,
      onSelectTarget: (val) => this._selectTarget(val),
    });
    if (availMetrics.length === 0) {
      return html`
        <ha-card>
          ${headerTpl}
          ${renderPostLoadErrorBanner(err, text.common("retry"), () => this._onMetaRetryClick())}
          ${renderEmptyState(text.t("no_metrics"), "mdi:chart-line-variant")}
        </ha-card>
      `;
    }

    const currentTargetKey = `${meta.scope}|${meta.unit_key ?? ""}`;
    const effHumMode = this._effectiveHumidityMode(meta);
    const hasStaleSeriesData =
      this._series.seriesTargetKey === currentTargetKey &&
      Object.values(this._series.seriesMap).some((pts) => pts.length > 0);
    const renderMetric =
      this._series.loadingSeries &&
      hasStaleSeriesData &&
      availMetrics.includes(this._series.seriesMetric)
        ? this._series.seriesMetric
        : this._metric;
    const renderHumidityMode: HumidityChartMode =
      this._series.loadingSeries && hasStaleSeriesData
        ? this._series.seriesHumidityMode
        : effHumMode;
    const selectedSeries = seriesForMetric(this._metric, meta, effHumMode);
    const activeSeries =
      renderMetric === this._metric && renderHumidityMode === effHumMode
        ? selectedSeries
        : seriesForMetric(renderMetric, meta, renderHumidityMode);
    const displayUnit = resolveMetricDisplayUnit(
      renderMetric,
      meta,
      states,
      renderHumidityMode,
      fallbackTempUnit,
    );

    const geom = computePlotGeometry({
      prevCache: this._plotCache,
      meta,
      states,
      renderMetric,
      renderHumidityMode,
      metric: this._metric,
      humidityMode: this._humidityMode,
      range: this._range,
      seriesMap: this._series.seriesMap,
      seriesMetric: this._series.seriesMetric,
      seriesHumidityMode: this._series.seriesHumidityMode,
      seriesRange: this._series.seriesRange,
      seriesTargetKey: this._series.seriesTargetKey,
      seriesWindowStartMs: this._series.seriesWindowStartMs,
      seriesWindowEndMs: this._series.seriesWindowEndMs,
      windowEndMs: this._series.windowEndMs,
      serverNowMs: this._ctrl.serverNowMs(),
      liveTick: this._liveTick,
      activeSeries,
      hiddenSeries: this._hiddenSeries,
      lang: text.lang,
      displayUnit,
    });
    this._plotCache = geom;

    const seriesMatches =
      this._series.seriesMetric === this._metric &&
      this._series.seriesHumidityMode === effHumMode &&
      this._series.seriesRange === this._range &&
      this._series.seriesTargetKey === currentTargetKey;
    const isSwitching = this._switchingTarget && !err;
    const isStale = (this._series.loadingSeries || isSwitching) && !seriesMatches;

    const visibleSelected = visibleSeriesFor(selectedSeries, this._hiddenSeries);
    const primaryDescriptor = visibleSelected[0] ?? selectedSeries[0];
    const primaryEntityId = primaryDescriptor ? seriesEntityId(primaryDescriptor, meta) : undefined;
    const openHistoryLabel = primaryDescriptor
      ? text.t("open_history_series", { series: text.seriesLabel(primaryDescriptor) })
      : text.t("open_history");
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
    const singleLive = !hasTabs
      ? computeTabLiveSummary({
          metric: this._metric,
          meta,
          states,
          fallbackTempUnit,
          humidityMode: effHumMode,
          text,
        })
      : null;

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
                        ? renderAirflowBalanceChip({ meta, states, displayUnit, text })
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
                      ${text.t(this._metric === "co2" ? "threshold_co2" : "threshold_humidity", {
                        value: selectedThreshold,
                      })}
                    </span>
                  </span>
                `
              : nothing
          }
          ${renderSummaryText({
            meta,
            states,
            metric: this._metric,
            seriesRange: this._series.seriesRange,
            geom,
            seriesMatches,
            renderHumidityMode,
            displayUnit,
            text,
          })}
        </div>

        <div class="mc-controls">
          ${
            showToolbarSelector
              ? renderUnitSwitcher({
                  meta,
                  selectedTarget: this._selectedTarget,
                  isWideHeader: this._isWideHeader,
                  text,
                  onSelectTarget: (val) => this._selectTarget(val),
                })
              : nothing
          }
          ${
            showHumiditySwitch
              ? html`
                  <div
                    class="mv-segmented mc-hum-mode"
                    role="group"
                    aria-label=${text.t("humidity_mode_aria")}
                  >
                    <button
                      type="button"
                      class="mv-seg-btn ${effHumMode === "rh" ? "is-active" : ""}"
                      aria-pressed=${effHumMode === "rh" ? "true" : "false"}
                      @click=${() => this._selectHumidityMode("rh")}
                    >
                      ${text.t("humidity_mode_rh")}
                    </button>
                    <button
                      type="button"
                      class="mv-seg-btn ${effHumMode === "abs" ? "is-active" : ""}"
                      aria-pressed=${effHumMode === "abs" ? "true" : "false"}
                      @click=${() => this._selectHumidityMode("abs")}
                    >
                      ${text.t("humidity_mode_abs")}
                    </button>
                  </div>
                `
              : nothing
          }
          <div
            class="mv-segmented mc-ranges"
            role="group"
            aria-label=${text.t("range_group_aria")}
          >
            ${_RANGES.map(
              (r) => html`
                <button
                  type="button"
                  class="mv-seg-btn ${this._range === r ? "is-active" : ""}"
                  aria-pressed=${this._range === r ? "true" : "false"}
                  @click=${() => this._selectRange(r)}
                >
                  ${text.t(`range_${r}`)}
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

      ${renderChartPlot({
        svgUid: this._svgUid,
        meta,
        states,
        renderMetric,
        renderHumidityMode,
        seriesRange: this._series.seriesRange,
        activeSeries,
        hiddenSeries: this._hiddenSeries,
        geom,
        displayUnit,
        isNarrowPlot: this._isNarrowPlot,
        isStale,
        isLoading: this._series.loadingSeries,
        switchingTarget: this._switchingTarget,
        hasMetaError: Boolean(err),
        recorderUnavailable: this._series.recorderUnavailable,
        seriesError: this._series.seriesError,
        scrub: this._scrub,
        text,
        onRetrySeries: () => this._onSeriesRetryClick(),
        onToggleSeries: (key) => this._toggleSeriesVisibility(key, activeSeries),
      })}
    `;

    return html`
      <ha-card>
        ${headerTpl}
        <div class="mv-stack">
          ${renderPostLoadErrorBanner(err, text.common("retry"), () => this._onMetaRetryClick())}

          <div
            class="mv-alert-stack ${meta.available ? "is-empty" : ""}"
            role="status"
            aria-live="polite"
          >
            ${
              !meta.available
                ? renderAlertRow({
                    severity: "warning",
                    icon: "mdi:lan-disconnect",
                    title: text.t(
                      meta.scope === "house" ? "alert_house_unavailable" : "alert_unit_unavailable",
                    ),
                  })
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
                    aria-label=${text.t("metric_tabs_aria")}
                  >
                    ${availMetrics.map((m, idx) => {
                      const active = m === this._metric;
                      const summary = computeTabLiveSummary({
                        metric: m,
                        meta,
                        states,
                        fallbackTempUnit,
                        humidityMode: effHumMode,
                        text,
                      });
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
                            <span class="mc-tab-name">${text.metricTabLabel(m)}</span>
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
