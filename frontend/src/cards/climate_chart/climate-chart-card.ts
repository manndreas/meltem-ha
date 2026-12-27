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
import { formatDecimal } from "../../shared/format.ts";
import {
  MV_ALERT_STYLES,
  MV_BUTTON_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_SEGMENTED_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import type { ClimateHistoryMetaPayload, HassEntities, HomeAssistant } from "../../types.ts";
import {
  renderAlertRow,
  renderEmptyState,
  renderErrorBox,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { type CardConfigForm, cardMeta, resolveCardSize, resolveGridOptions } from "../meta.ts";
import {
  CLIMATE_CHART_SELECT_UNIT_EVENT,
  dispatchMoreInfo,
  focusShadowElement,
  normalizeTargetRef,
  resolveCardLang,
} from "../shared.ts";
import {
  type ChartTextHelper,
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

const _META = cardMeta("meltem-climate-chart-card");
const _RANGES: readonly MeltemChartRange[] = ["6h", "24h", "7d", "30d"];
const _VALID_METRICS: ReadonlySet<string> = new Set<MeltemChartMetric>([
  "airflow",
  "temp",
  "co2",
  "voc",
  "humidity",
  "hrv",
  "thermal",
]);
const _VALID_RANGES: ReadonlySet<string> = new Set<MeltemChartRange>(_RANGES);
let _chartSvgSeq = 0;

function _isValidMetric(val: unknown): val is MeltemChartMetric {
  return typeof val === "string" && _VALID_METRICS.has(val);
}

function _isValidRange(val: unknown): val is MeltemChartRange {
  return typeof val === "string" && _VALID_RANGES.has(val);
}

function _normalizeConfig(raw: ClimateChartCardConfig | null | undefined): ClimateChartCardConfig {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const record = raw as Readonly<Record<string, unknown>>;
  const out: ClimateChartCardConfig = {};
  if (typeof record.type === "string" && record.type.trim()) out.type = record.type.trim();
  if (record.scope === "room" || record.scope === "house") out.scope = record.scope;
  const unit = normalizeTargetRef(record.unit);
  if (unit) out.unit = unit;
  const entity = normalizeTargetRef(record.entity);
  if (entity) out.entity = entity;
  if (_isValidMetric(record.default_metric)) out.default_metric = record.default_metric;
  if (_isValidRange(record.default_range)) out.default_range = record.default_range;
  if (typeof record.show_header === "boolean") out.show_header = record.show_header;
  if (typeof record.show_unit_selector === "boolean") {
    out.show_unit_selector = record.show_unit_selector;
  }
  if (typeof record.show_profile_badge === "boolean") {
    out.show_profile_badge = record.show_profile_badge;
  }
  if (typeof record.compact_title === "boolean") out.compact_title = record.compact_title;
  if (typeof record.language === "string" && record.language.trim()) {
    out.language = record.language.trim();
  }
  return out;
}

function _parseExternalSelectDetail(
  ev: Event,
): { readonly unitKey: string; readonly scroll: boolean } | null {
  if (!("detail" in ev)) return null;
  const detail = (ev as { readonly detail: unknown }).detail;
  if (!detail || typeof detail !== "object") return null;
  const record = detail as Readonly<Record<string, unknown>>;
  const unitKey = typeof record.unitKey === "string" ? record.unitKey.trim() : "";
  if (!unitKey) return null;
  return { unitKey, scroll: record.scroll !== false };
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

  static getStubConfig(): Record<string, unknown> {
    return _META.stubConfig();
  }

  static getConfigForm(): CardConfigForm {
    return _META.configForm!();
  }

  private readonly _svgUid: number;
  private readonly _ctrl: WidgetDataController<ClimateHistoryMetaPayload>;
  private readonly _series: ChartSeriesController;
  private readonly _scrub: ChartScrubController;
  private _listeningWin: Window | null = null;
  private _lastWatchKey = "";
  private _hasConfig = false;
  private _metricChosenByUser = false;
  private _cachedMetaRef: ClimateHistoryMetaPayload | null = null;
  private _cachedWatchEntityIds: string[] = [];
  private _plotCache: PlotGeometry | null = null;

  private readonly _onExternalSelectUnit = (ev: Event): void => {
    if (this._config.show_unit_selector !== true) return;
    const parsed = _parseExternalSelectDetail(ev);
    if (!parsed) return;
    const units = this._ctrl.data?.available_units ?? [];
    if (!units.some((u) => u.key === parsed.unitKey)) return;
    this._selectTarget(parsed.unitKey);
    if (parsed.scroll && typeof this.scrollIntoView === "function") {
      const win = this._listeningWin ?? this._resolveWindow();
      const reduced =
        typeof win?.matchMedia === "function" &&
        win.matchMedia("(prefers-reduced-motion: reduce)").matches;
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

  private _resolveWindow(): Window | null {
    return this.ownerDocument?.defaultView ?? (typeof window !== "undefined" ? window : null);
  }

  private _detachExternalSelectListener(): void {
    const win = this._listeningWin;
    if (!win) return;
    this._listeningWin = null;
    win.removeEventListener(CLIMATE_CHART_SELECT_UNIT_EVENT, this._onExternalSelectUnit);
  }

  private _metaTargetValue(meta: ClimateHistoryMetaPayload | null): string {
    if (!meta?.found) return "";
    return meta.scope === "house" ? HOUSE_SELECTOR_VALUE : (meta.unit_key?.trim() ?? "");
  }

  override connectedCallback(): void {
    super.connectedCallback();
    const win = this._resolveWindow();
    if (win && this._listeningWin !== win) {
      this._detachExternalSelectListener();
      win.addEventListener(CLIMATE_CHART_SELECT_UNIT_EVENT, this._onExternalSelectUnit);
      this._listeningWin = win;
    }
    if (
      this._selectedTarget !== null &&
      this._ctrl.hass &&
      this._metaTargetValue(this._ctrl.data) !== this._selectedTarget
    ) {
      this._switchingTarget = true;
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._detachExternalSelectListener();
    this._switchingTarget = false;
  }

  setConfig(config: ClimateChartCardConfig | null | undefined): void {
    const prev = this._config;
    const isInitial = !this._hasConfig;
    const prevMetric = this._metric;
    const prevRange = this._range;
    const prevWsLang = resolveCardLang(this._ctrl.hass, prev.language);
    this._hasConfig = true;
    const nextConfig = _normalizeConfig(config);
    this._config = nextConfig;

    const selectorCleared = nextConfig.show_unit_selector !== true && this._selectedTarget !== null;
    const targetChanged =
      selectorCleared ||
      prev.scope !== nextConfig.scope ||
      prev.unit !== nextConfig.unit ||
      prev.entity !== nextConfig.entity;
    const langChanged = resolveCardLang(this._ctrl.hass, nextConfig.language) !== prevWsLang;

    if (isInitial || targetChanged) {
      this._metric = nextConfig.default_metric ?? "airflow";
      this._range = nextConfig.default_range ?? "24h";
      this._humidityMode = "rh";
      this._metricChosenByUser = false;
      this._hiddenSeries = [];
    } else {
      if (nextConfig.default_metric !== prev.default_metric) {
        this._metric = nextConfig.default_metric ?? "airflow";
        this._metricChosenByUser = false;
        this._hiddenSeries = [];
      }
      if (nextConfig.default_range !== prev.default_range) {
        this._range = nextConfig.default_range ?? "24h";
      }
    }

    if (targetChanged) {
      this._scrub.clear();
      this._selectedTarget = null;
      this._switchingTarget = false;
      this._plotCache = null;
      this._series.reset({ clearTargetKey: true });
    }
    if (targetChanged || langChanged) {
      this._ctrl.resetForConfig(targetChanged);
    }
    if (!targetChanged && this._ctrl.data?.found) {
      const avail = availableMetricsForMeta(this._ctrl.data);
      if (avail.length > 0 && !avail.includes(this._metric)) {
        this._metric = avail[0];
        this._hiddenSeries = [];
      }
      if (this._metric !== prevMetric || this._range !== prevRange) {
        this._plotCache = null;
        this._scrub.clear();
        void this._series.fetchSeries(false);
      }
    }
  }

  set hass(hass: HomeAssistant | null | undefined) {
    const prevLang = this._lang();
    this._ctrl.setHass(hass);
    if (!hass) {
      this._lastWatchKey = "";
      this._switchingTarget = false;
      this._plotCache = null;
      this._scrub.clear(false);
      if (this._series.loadingSeries) {
        this._series.clearForRetry();
      }
      return;
    }
    const nextWatch = this._computeWatchKey();
    if (nextWatch !== this._lastWatchKey) {
      this._lastWatchKey = nextWatch;
      this._liveTick += 1;
      this._series.syncDisplayUnit(hass);
    } else if (this._lang() !== prevLang) {
      this._plotCache = null;
      this.requestUpdate();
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

  private _wsLang(): string {
    return resolveCardLang(this._ctrl.hass, this._config.language);
  }

  private _lang(): string {
    return resolveCardLang(this._ctrl.hass, this._config.language, this._ctrl.data?.language);
  }

  private _buildWsParams(): Record<string, unknown> {
    const params: Record<string, unknown> = { language: this._wsLang() };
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
    const hass = this._ctrl.hass;
    if (!hass) return "";
    const tempUnit = hass.config?.unit_system?.temperature ?? "";
    const states = hass.states;
    const eids = this._watchEntityIds();
    if (!states || eids.length === 0) {
      return tempUnit ? `unit:${tempUnit}` : "";
    }
    let key = `unit:${tempUnit}`;
    for (let i = 0; i < eids.length; i += 1) {
      const eid = eids[i];
      const st = Object.hasOwn(states, eid) ? states[eid] : undefined;
      const unit = st?.attributes?.unit_of_measurement;
      key += `|${st?.state ?? ""}@${typeof unit === "string" ? unit : ""}`;
    }
    return key;
  }

  private _handleMetaData(payload: ClimateHistoryMetaPayload): void {
    this._switchingTarget = false;
    this._lastWatchKey = this._computeWatchKey();
    if (!payload.found) {
      this._hiddenSeries = [];
      this._plotCache = null;
      this._scrub.clear(false);
      this._series.reset({ clearTargetKey: true });
      return;
    }
    const prevMetric = this._metric;
    const prevHumidityMode = this._humidityMode;
    const avail = availableMetricsForMeta(payload);
    if (avail.length === 0) {
      this._hiddenSeries = [];
      this._plotCache = null;
      this._scrub.clear(false);
      this._series.reset({ clearTargetKey: true });
      return;
    }
    if (!avail.includes(this._metric)) {
      this._metric = avail[0];
    } else if (
      !this._metricChosenByUser &&
      this._config.default_metric &&
      avail.includes(this._config.default_metric)
    ) {
      this._metric = this._config.default_metric;
    }
    if (this._humidityMode === "abs" && !supportsAbsoluteHumidity(payload)) {
      this._humidityMode = "rh";
    }
    if (this._metric !== prevMetric || this._humidityMode !== prevHumidityMode) {
      this._hiddenSeries = [];
      this._plotCache = null;
      this._scrub.clear(false);
    } else if (this._hiddenSeries.length > 0) {
      const effHumMode = this._effectiveHumidityMode(payload);
      const activeKeys = new Set(
        seriesForMetric(this._metric, payload, effHumMode).map((s) => s.key),
      );
      const pruned = this._hiddenSeries.filter((k) => activeKeys.has(k));
      const nextHidden = pruned.length < activeKeys.size ? pruned : [];
      if (nextHidden.length !== this._hiddenSeries.length) {
        this._hiddenSeries = nextHidden;
        this._plotCache = null;
        this._scrub.clear(false);
      }
    }
    void this._series.fetchSeries(false);
  }

  private _selectMetric(metric: MeltemChartMetric): void {
    if (this._metric === metric) return;
    this._metric = metric;
    this._metricChosenByUser = true;
    this._hiddenSeries = [];
    this._plotCache = null;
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
    if (activeSeries.length <= 1 || !activeSeries.some((s) => s.key === key)) return;
    const visibleKeys = new Set(
      visibleSeriesFor(activeSeries, this._hiddenSeries).map((s) => s.key),
    );
    if (!visibleKeys.has(key)) {
      this._hiddenSeries = this._hiddenSeries.filter((k) => k !== key);
    } else {
      if (visibleKeys.size <= 1) return;
      const activeKeys = new Set(activeSeries.map((s) => s.key));
      this._hiddenSeries = [
        ...this._hiddenSeries.filter((k) => activeKeys.has(k) && k !== key),
        key,
      ];
    }
    this._plotCache = null;
    this._scrub.clear();
  }

  private _handleTabKeydown(
    ev: KeyboardEvent,
    availMetrics: readonly MeltemChartMetric[],
    currentIdx: number,
  ): void {
    if (
      ev.defaultPrevented ||
      ev.isComposing ||
      ev.altKey ||
      ev.ctrlKey ||
      ev.metaKey ||
      ev.shiftKey
    ) {
      return;
    }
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
    if (nextIdx === currentIdx) return;
    const nextMetric = availMetrics[nextIdx];
    this._selectMetric(nextMetric);
    focusShadowElement(this, `#mc-tab-${nextMetric}`);
  }

  private _selectTarget(val: string): void {
    const nextTarget = val.trim();
    if (!nextTarget) return;
    const currentEffective = this._selectedTarget ?? this._metaTargetValue(this._ctrl.data);
    if (nextTarget === currentEffective && !this._ctrl.error) return;
    this._scrub.clear();
    this._selectedTarget = nextTarget;
    this._switchingTarget = Boolean(this._ctrl.hass && this.isConnected);
    this._hiddenSeries = [];
    this._plotCache = null;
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

  private _renderLoadingSkeleton(text: ChartTextHelper): TemplateResult {
    const houseSkel = this._config.scope === "house";
    return html`
      <ha-card class="is-chrome-state">
        <div
          class="mv-skeleton"
          role="status"
          aria-busy="true"
          aria-label=${text.common("loading")}
        >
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

  private _renderRecoveryToolbar(
    meta: ClimateHistoryMetaPayload,
    text: ChartTextHelper,
  ): TemplateResult {
    return html`
      <div class="mc-toolbar">
        <div class="mc-controls">
          ${renderUnitSwitcher({
            meta,
            selectedTarget: this._selectedTarget,
            isWideHeader: this._isWideHeader,
            text,
            onSelectTarget: (val) => this._selectTarget(val),
          })}
        </div>
      </div>
    `;
  }

  private _renderMetricTabs(opts: {
    readonly availMetrics: readonly MeltemChartMetric[];
    readonly selectedMetric: MeltemChartMetric;
    readonly meta: ClimateHistoryMetaPayload;
    readonly states: HassEntities | undefined;
    readonly fallbackTempUnit: string | undefined;
    readonly effHumMode: HumidityChartMode;
    readonly text: ChartTextHelper;
  }): TemplateResult {
    const { availMetrics, selectedMetric, meta, states, fallbackTempUnit, effHumMode, text } = opts;
    return html`
      <div
        class="mc-tabs"
        data-count=${availMetrics.length}
        role="tablist"
        aria-label=${text.t("metric_tabs_aria")}
      >
        ${availMetrics.map((m, idx) => {
          const active = m === selectedMetric;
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
              @keydown=${(ev: KeyboardEvent) => this._handleTabKeydown(ev, availMetrics, idx)}
            >
              <span class="mc-tab-label">
                <ha-icon icon=${METRIC_ICONS[m]} aria-hidden="true"></ha-icon>
                <span class="mc-tab-name">${text.metricTabLabel(m)}</span>
              </span>
              <span class="mc-tab-val ${summary.text === "—" ? "is-muted" : ""}">
                ${
                  summary.srText
                    ? html`
                        <span aria-hidden="true"><bdi dir="ltr">${summary.text}</bdi></span>
                        <span class="mv-sr-only">${summary.srText}</span>
                      `
                    : html`<bdi dir="ltr">${summary.text}</bdi>`
                }
              </span>
            </button>
          `;
        })}
      </div>
    `;
  }

  private _renderToolbar(opts: {
    readonly meta: ClimateHistoryMetaPayload;
    readonly states: HassEntities | undefined;
    readonly fallbackTempUnit: string | undefined;
    readonly selectedMetric: MeltemChartMetric;
    readonly renderMetric: MeltemChartMetric;
    readonly effHumMode: HumidityChartMode;
    readonly renderHumidityMode: HumidityChartMode;
    readonly selectedSeries: readonly ChartSeriesDescriptor[];
    readonly geom: PlotGeometry;
    readonly displayUnit: string;
    readonly seriesMatches: boolean;
    readonly hasTabs: boolean;
    readonly showToolbarSelector: boolean;
    readonly text: ChartTextHelper;
  }): TemplateResult {
    const {
      meta,
      states,
      fallbackTempUnit,
      selectedMetric,
      renderMetric,
      effHumMode,
      renderHumidityMode,
      selectedSeries,
      geom,
      displayUnit,
      seriesMatches,
      hasTabs,
      showToolbarSelector,
      text,
    } = opts;
    const visibleSelected = visibleSeriesFor(selectedSeries, this._hiddenSeries);
    const primaryDescriptor = visibleSelected[0];
    const primaryEntityId = primaryDescriptor
      ? seriesEntityId(primaryDescriptor, meta)?.trim() || undefined
      : undefined;
    const openHistoryLabel = primaryEntityId
      ? text.t("open_history_series", { series: text.seriesLabel(primaryDescriptor) })
      : "";
    const selectedThreshold = thresholdForMetric(selectedMetric, meta, effHumMode);
    const showHumiditySwitch =
      selectedMetric === "humidity" &&
      supportsAbsoluteHumidity(meta) &&
      supportsRelativeHumidity(meta);
    const singleLive = !hasTabs
      ? computeTabLiveSummary({
          metric: selectedMetric,
          meta,
          states,
          fallbackTempUnit,
          humidityMode: effHumMode,
          text,
        })
      : null;

    return html`
      <div class="mc-toolbar">
        <div class="mc-meta-summary">
          ${
            singleLive
              ? html`
                  <span
                    class="mc-single-live"
                    style="--mc-accent:${METRIC_COLORS[selectedMetric]}"
                  >
                    <ha-icon icon=${METRIC_ICONS[selectedMetric]} aria-hidden="true"></ha-icon>
                    ${
                      singleLive.srText
                        ? html`
                            <span aria-hidden="true"><bdi dir="ltr">${singleLive.text}</bdi></span>
                            <span class="mv-sr-only">${singleLive.srText}</span>
                          `
                        : html`<bdi dir="ltr">${singleLive.text}</bdi>`
                    }
                    ${
                      selectedMetric === "airflow"
                        ? renderAirflowBalanceChip({ meta, states, displayUnit, text })
                        : nothing
                    }
                  </span>
                `
              : nothing
          }
          ${
            selectedThreshold !== null && Number.isFinite(selectedThreshold) && !geom.hasPoints
              ? html`
                  <span class="mc-threshold-text">
                    <span>
                      ${text.t(selectedMetric === "co2" ? "threshold_co2" : "threshold_humidity", {
                        value: formatDecimal(selectedThreshold, 0, text.lang),
                      })}
                    </span>
                  </span>
                `
              : nothing
          }
          ${renderSummaryText({
            meta,
            states,
            metric: renderMetric,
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
    `;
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
      return this._renderLoadingSkeleton(text);
    }

    if (err && !meta) {
      return html`
        <ha-card class="is-chrome-state">
          ${renderErrorBox(err, text.common("retry"), () => this._onMetaRetryClick())}
        </ha-card>
      `;
    }

    if (!meta?.found) {
      const recoveryMeta =
        meta && this._config.show_unit_selector === true && meta.available_units.length >= 2
          ? meta
          : null;
      return html`
        <ha-card class="is-chrome-state">
          ${
            recoveryMeta
              ? renderChartHeader({
                  meta: recoveryMeta,
                  config: this._config,
                  selectedTarget: this._selectedTarget,
                  isWideHeader: this._isWideHeader,
                  text,
                  onSelectTarget: (val) => this._selectTarget(val),
                })
              : nothing
          }
          <div class="mv-stack">
            ${
              recoveryMeta && this._config.show_header === false
                ? this._renderRecoveryToolbar(recoveryMeta, text)
                : nothing
            }
            ${renderPostLoadErrorBanner(err, text.common("retry"), () => this._onMetaRetryClick())}
            ${renderEmptyState(text.common("unit_not_found"), "mdi:chart-areaspline")}
          </div>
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
    const showToolbarSelector =
      this._config.show_header === false &&
      this._config.show_unit_selector === true &&
      meta.available_units.length >= 2;

    if (availMetrics.length === 0) {
      return html`
        <ha-card class="is-chrome-state">
          ${headerTpl}
          <div class="mv-stack">
            ${showToolbarSelector ? this._renderRecoveryToolbar(meta, text) : nothing}
            ${renderPostLoadErrorBanner(err, text.common("retry"), () => this._onMetaRetryClick())}
            ${renderEmptyState(text.t("no_metrics"), "mdi:chart-line-variant")}
          </div>
        </ha-card>
      `;
    }

    const selectedMetric = availMetrics.includes(this._metric) ? this._metric : availMetrics[0];
    const currentTargetKey = `${meta.scope}|${meta.unit_key ?? ""}`;
    const effHumMode = this._effectiveHumidityMode(meta);
    const hasStaleSeriesData =
      this._series.seriesTargetKey === currentTargetKey &&
      Object.values(this._series.seriesMap).some((pts) => pts.length > 0);
    const useStaleSeries =
      this._series.loadingSeries &&
      hasStaleSeriesData &&
      availMetrics.includes(this._series.seriesMetric);
    const renderMetric = useStaleSeries ? this._series.seriesMetric : selectedMetric;
    const renderHumidityMode: HumidityChartMode = useStaleSeries
      ? this._series.seriesHumidityMode
      : effHumMode;
    const selectedSeries = seriesForMetric(selectedMetric, meta, effHumMode);
    const activeSeries =
      renderMetric === selectedMetric && renderHumidityMode === effHumMode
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
      this._series.seriesMetric === selectedMetric &&
      this._series.seriesHumidityMode === effHumMode &&
      this._series.seriesRange === this._range &&
      this._series.seriesTargetKey === currentTargetKey;
    const isSwitching = this._switchingTarget && !err;
    const isStale = (this._series.loadingSeries || isSwitching) && !seriesMatches;
    const hasTabs = availMetrics.length > 1;

    const panelContent = html`
      ${this._renderToolbar({
        meta,
        states,
        fallbackTempUnit,
        selectedMetric,
        renderMetric,
        effHumMode,
        renderHumidityMode,
        selectedSeries,
        geom,
        displayUnit,
        seriesMatches: seriesMatches || useStaleSeries,
        hasTabs,
        showToolbarSelector,
        text,
      })}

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
        onToggleSeries: (key) => {
          if (renderMetric !== selectedMetric || renderHumidityMode !== effHumMode) return;
          this._toggleSeriesVisibility(key, activeSeries);
        },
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
              ? this._renderMetricTabs({
                  availMetrics,
                  selectedMetric,
                  meta,
                  states,
                  fallbackTempUnit,
                  effHumMode,
                  text,
                })
              : nothing
          }

          ${
            hasTabs
              ? html`
                  <div
                    id="mc-tabpanel"
                    class="mc-tabpanel"
                    role="tabpanel"
                    aria-labelledby=${`mc-tab-${selectedMetric}`}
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
