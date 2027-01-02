/**
 * Interactive Ventilation & Climate History Card (`custom:meltem-climate-chart-card`).
 *
 * Displays capability-gated 6h / 24h (`history/history_during_period`) and
 * 7d / 30d / 365d (`recorder/statistics_during_period`) SVG trend charts for Meltem M-WRG
 * units or whole-house totals.
 */

import { html, nothing, type TemplateResult } from "lit";

import "../../components/tooltip.ts";
import { CardWidthController } from "../../controllers/card_width.ts";
import { formatDecimal } from "../../shared/format.ts";
import { CLIMATE_CHART_SELECT_UNIT_EVENT, WS_COMMANDS } from "../../shared/ws_commands.ts";
import {
  MV_ALERT_STYLES,
  MV_BUTTON_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_SEGMENTED_STYLES,
  MV_SELECT_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import type { ClimateHistoryMetaPayload, HassEntities, HomeAssistant } from "../../types.ts";
import {
  type ConfigResetAction,
  cleanConfigString,
  cleanOptionalBoolean,
  MeltemWidgetCard,
} from "../base_card.ts";
import {
  renderAlertRow,
  renderEmptyState,
  renderErrorBox,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { cardMeta } from "../meta.ts";
import {
  dispatchMoreInfo,
  focusShadowElement,
  handleRovingTabKeydown,
  normalizeTargetRef,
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
  type ClimateChartPrefsScope,
  defaultHiddenSeries,
  type HouseAirflowMode,
  type HouseTempMode,
  type HumidityChartMode,
  historyFetchSourcesForMetric,
  isMultiRoomComparison,
  loadClimateChartPrefs,
  MAX_FOCUSED_ROOMS,
  METRIC_COLORS,
  METRIC_ICONS,
  type MeltemChartMetric,
  type MeltemChartRange,
  MULTI_ROOM_BAND_THRESHOLD,
  type MultiRoomDisplayMode,
  resolveMetricDisplayUnit,
  type SavedClimateChartPrefs,
  saveClimateChartPrefs,
  selectDefaultFocusedRooms,
  seriesEntityId,
  seriesForMetric,
  supportsAbsoluteHumidity,
  supportsHouseAirflowViewSwitch,
  supportsHouseTempViewSwitch,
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
import { CLIMATE_CHART_STYLES } from "./climate-chart-styles.ts";

const _RANGES: readonly MeltemChartRange[] = ["6h", "24h", "7d", "30d", "365d"];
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

function _readHassTimeZone(hass: HomeAssistant | null | undefined): string | undefined {
  const cfg = hass?.config as { readonly time_zone?: unknown } | undefined;
  return typeof cfg?.time_zone === "string" ? cfg.time_zone : undefined;
}

function _isValidMetric(val: unknown): val is MeltemChartMetric {
  return typeof val === "string" && _VALID_METRICS.has(val);
}

function _isValidRange(val: unknown): val is MeltemChartRange {
  return typeof val === "string" && _VALID_RANGES.has(val);
}

function _isValidHouseTempMode(val: unknown): val is HouseTempMode {
  return val === "summary" || val === "rooms";
}

function _isValidHouseAirflowMode(val: unknown): val is HouseAirflowMode {
  return val === "total" || val === "rooms";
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

export class MeltemClimateChartCard extends MeltemWidgetCard<
  ClimateChartCardConfig,
  ClimateHistoryMetaPayload
> {
  protected static override _meta = cardMeta("meltem-climate-chart-card");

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
    _metric: { state: true },
    _humidityMode: { state: true },
    _houseTempMode: { state: true },
    _houseAirflowMode: { state: true },
    _multiRoomDisplayMode: { state: true },
    _focusedRoomKeys: { state: true },
    _range: { state: true },
    _selectedTarget: { state: true },
    _switchingTarget: { state: true },
    _hiddenSeries: { state: true },
    _liveTick: { state: true },
    _tabTick: { state: true },
    _plotWidth: { state: true },
    _plotHeight: { state: true },
    _isNarrowPlot: { state: true },
    _isWideHeader: { state: true },
  };

  private readonly _svgUid: number;
  private readonly _series: ChartSeriesController;
  private readonly _scrub: ChartScrubController;
  private _listeningWin: Window | null = null;
  private _lastWatchKey = "";
  private _lastActiveWatchKey = "";
  private _lastLang: string | null = null;
  private _metricChosenByUser = false;
  private _hiddenSeriesInitialized = false;
  private _focusInitializedKey = "";
  private _cachedMetaRef: ClimateHistoryMetaPayload | null = null;
  private _cachedWatchEntityIds: string[] = [];
  private _plotCache: PlotGeometry | null = null;

  private readonly _onExternalSelectUnit = (ev: Event): void => {
    if (this._config.show_unit_selector !== true) return;
    const parsed = _parseExternalSelectDetail(ev);
    if (!parsed) return;
    const units = this._widget.data?.available_units ?? [];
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

  declare private _metric: MeltemChartMetric;
  declare private _humidityMode: HumidityChartMode;
  declare private _houseTempMode: HouseTempMode;
  declare private _houseAirflowMode: HouseAirflowMode;
  declare private _multiRoomDisplayMode: MultiRoomDisplayMode;
  declare private _focusedRoomKeys: readonly string[];
  declare private _range: MeltemChartRange;
  declare private _selectedTarget: string | null;
  declare private _switchingTarget: boolean;
  declare private _hiddenSeries: readonly string[];
  declare private _liveTick: number;
  declare private _tabTick: number;
  declare private _plotWidth: number;
  declare private _plotHeight: number;
  declare private _isNarrowPlot: boolean;
  declare private _isWideHeader: boolean;

  constructor() {
    super({
      subscribeType: WS_COMMANDS.subscribeClimateHistoryMeta,
      fallbackType: WS_COMMANDS.climateHistoryMeta,
      initialConfig: {},
    });
    this._svgUid = ++_chartSvgSeq;
    this._metric = "airflow";
    this._humidityMode = "rh";
    this._houseTempMode = "summary";
    this._houseAirflowMode = "total";
    this._multiRoomDisplayMode = "band";
    this._focusedRoomKeys = [];
    this._range = "24h";
    this._selectedTarget = null;
    this._switchingTarget = false;
    this._hiddenSeries = [];
    this._liveTick = 0;
    this._tabTick = 0;
    this._plotWidth = 0;
    this._plotHeight = 0;
    this._isNarrowPlot = false;
    this._isWideHeader = false;

    this._scrub = new ChartScrubController(this, () => this._isNarrowPlot);

    this._series = new ChartSeriesController(this, {
      getHass: () => this._widget.hass,
      getMeta: () => this._widget.data,
      getMetric: () => this._metric,
      getRange: () => this._range,
      getEffectiveHumidityMode: (meta) => this._effectiveHumidityMode(meta),
      getEffectiveHouseAirflowMode: (meta) => this._effectiveHouseAirflowMode(meta),
      getLang: () => this._lang(),
      serverNowMs: () => this._widget.serverNowMs(),
      onBeforeFetch: () => this._scrub.clear(false),
      onSeriesChanged: () => {
        this._plotCache = null;
      },
    });

    new CardWidthController(this, (width) => {
      this._isNarrowPlot = width < 480;
      this._isWideHeader = width >= 680;
      this._syncPlotDimensions();
    });
  }

  private _syncPlotDimensions(): void {
    const wrap = this.shadowRoot?.querySelector<HTMLElement>(".mc-plot-wrap");
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    if (
      Number.isFinite(rect.width) &&
      rect.width > 0 &&
      Number.isFinite(rect.height) &&
      rect.height > 0
    ) {
      const nextW = Math.round(rect.width);
      const nextH = Math.round(rect.height);
      if (nextW !== this._plotWidth) this._plotWidth = nextW;
      if (nextH !== this._plotHeight) this._plotHeight = nextH;
    }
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

  private _isTargetConfigChange(
    prev: ClimateChartCardConfig,
    next: ClimateChartCardConfig,
  ): boolean {
    const selectorCleared = next.show_unit_selector !== true && this._selectedTarget !== null;
    return (
      selectorCleared ||
      prev.scope !== next.scope ||
      prev.unit !== next.unit ||
      prev.entity !== next.entity
    );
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
      this._widget.hass &&
      this._metaTargetValue(this._widget.data) !== this._selectedTarget
    ) {
      this._switchingTarget = true;
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._detachExternalSelectListener();
    this._switchingTarget = false;
  }

  protected override _normalizeConfig(raw: Record<string, unknown>): ClimateChartCardConfig {
    return {
      type: cleanConfigString(raw.type),
      scope: raw.scope === "room" || raw.scope === "house" ? raw.scope : undefined,
      unit: normalizeTargetRef(raw.unit),
      entity: normalizeTargetRef(raw.entity),
      default_metric: _isValidMetric(raw.default_metric) ? raw.default_metric : undefined,
      default_range: _isValidRange(raw.default_range) ? raw.default_range : undefined,
      default_house_temp_mode: _isValidHouseTempMode(raw.default_house_temp_mode)
        ? raw.default_house_temp_mode
        : undefined,
      default_house_airflow_mode: _isValidHouseAirflowMode(raw.default_house_airflow_mode)
        ? raw.default_house_airflow_mode
        : undefined,
      show_header: cleanOptionalBoolean(raw.show_header),
      show_unit_selector: cleanOptionalBoolean(raw.show_unit_selector),
      show_profile_badge: cleanOptionalBoolean(raw.show_profile_badge),
      compact_title: cleanOptionalBoolean(raw.compact_title),
      language: cleanConfigString(raw.language),
    };
  }

  protected override _configResetAction(
    prevConfig: ClimateChartCardConfig,
    nextConfig: ClimateChartCardConfig,
    hadConfig: boolean,
  ): ConfigResetAction {
    if (this._isTargetConfigChange(prevConfig, nextConfig)) {
      return "clear";
    }
    return super._configResetAction(prevConfig, nextConfig, hadConfig);
  }

  private _resolveStorage(): Storage | null {
    try {
      return this.ownerDocument?.defaultView?.localStorage ?? globalThis.localStorage ?? null;
    } catch {
      return null;
    }
  }

  private _prefsScope(config: ClimateChartCardConfig = this._config): ClimateChartPrefsScope {
    if (this._selectedTarget === HOUSE_SELECTOR_VALUE) return "house";
    if (this._selectedTarget) return "room";
    if (config.scope === "house") return "house";
    if (config.scope === "room" || config.unit || config.entity) return "room";
    return "house";
  }

  private _saveViewPrefs(patch: SavedClimateChartPrefs): void {
    saveClimateChartPrefs(this._resolveStorage(), this._prefsScope(), patch);
  }

  protected override _onConfigChanged(
    prevConfig: ClimateChartCardConfig,
    nextConfig: ClimateChartCardConfig,
    hadConfig: boolean,
  ): void {
    const prevMetric = this._metric;
    const prevRange = this._range;
    const prevHouseAirflowMode = this._houseAirflowMode;
    const targetChanged = this._isTargetConfigChange(prevConfig, nextConfig);

    if (!hadConfig || targetChanged) {
      const saved = loadClimateChartPrefs(this._resolveStorage(), this._prefsScope(nextConfig));
      this._metric = saved.metric ?? nextConfig.default_metric ?? "airflow";
      this._range = saved.range ?? nextConfig.default_range ?? "24h";
      this._humidityMode = saved.humidityMode ?? "rh";
      this._houseTempMode = saved.houseTempMode ?? nextConfig.default_house_temp_mode ?? "summary";
      this._houseAirflowMode =
        saved.houseAirflowMode ?? nextConfig.default_house_airflow_mode ?? "total";
      this._metricChosenByUser = Boolean(saved.metric);
      this._hiddenSeriesInitialized = false;
      this._hiddenSeries = [];
    } else {
      const metricChanged = nextConfig.default_metric !== prevConfig.default_metric;
      const tempModeChanged =
        nextConfig.default_house_temp_mode !== prevConfig.default_house_temp_mode;
      const airflowModeChanged =
        nextConfig.default_house_airflow_mode !== prevConfig.default_house_airflow_mode;
      if (tempModeChanged) {
        this._houseTempMode = nextConfig.default_house_temp_mode ?? "summary";
      }
      if (airflowModeChanged) {
        this._houseAirflowMode = nextConfig.default_house_airflow_mode ?? "total";
      }
      if (metricChanged) {
        this._metric = nextConfig.default_metric ?? "airflow";
        this._metricChosenByUser = false;
      }
      if (metricChanged || tempModeChanged || airflowModeChanged) {
        this._hiddenSeries = defaultHiddenSeries(
          this._metric,
          this._widget.data,
          this._effectiveHouseTempMode(this._widget.data),
        );
        if (tempModeChanged || airflowModeChanged) {
          this._plotCache = null;
          this._scrub.clear();
        }
      }
      if (nextConfig.default_range !== prevConfig.default_range) {
        this._range = nextConfig.default_range ?? "24h";
      }
    }

    if (targetChanged) {
      this._scrub.clear();
      this._selectedTarget = null;
      this._switchingTarget = false;
      this._plotCache = null;
      this._series.reset({ clearTargetKey: true });
    } else if (this._widget.data?.found) {
      const avail = availableMetricsForMeta(this._widget.data);
      if (avail.length > 0 && !avail.includes(this._metric)) {
        this._metric = avail[0];
        this._hiddenSeries = defaultHiddenSeries(
          this._metric,
          this._widget.data,
          this._effectiveHouseTempMode(this._widget.data),
        );
      }
      if (
        this._metric !== prevMetric ||
        this._range !== prevRange ||
        (this._metric === "airflow" && this._houseAirflowMode !== prevHouseAirflowMode)
      ) {
        this._plotCache = null;
        this._scrub.clear();
        void this._series.fetchSeries(false);
      }
    }
    this._syncEffectiveLang();
  }

  private _syncEffectiveLang(): boolean {
    const nextLang = this._lang();
    const changed = this._lastLang !== null && nextLang !== this._lastLang;
    this._lastLang = nextLang;
    if (changed) {
      this._plotCache = null;
    }
    return changed;
  }

  protected override _onHassChanged(
    _prevHass: HomeAssistant | null | undefined,
    nextHass: HomeAssistant | null | undefined,
  ): void {
    if (!nextHass) {
      this._lastWatchKey = "";
      this._lastActiveWatchKey = "";
      this._lastLang = null;
      this._switchingTarget = false;
      this._plotCache = null;
      this._scrub.clear(false);
      if (this._series.loadingSeries) {
        this._series.clearForRetry();
      }
      return;
    }
    const langChanged = this._syncEffectiveLang();
    const nextActiveWatch = this._activePlotWatchKey();
    const nextWatch = this._watchKey();
    if (nextActiveWatch !== this._lastActiveWatchKey) {
      this._lastActiveWatchKey = nextActiveWatch;
      this._lastWatchKey = nextWatch;
      this._liveTick += 1;
      this._series.syncDisplayUnit(nextHass);
    } else if (nextWatch !== this._lastWatchKey) {
      this._lastWatchKey = nextWatch;
      this._tabTick += 1;
    } else if (langChanged) {
      this.requestUpdate();
    }
  }

  protected override _wsParams(): Record<string, unknown> {
    const params = super._wsParams();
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

  private _effectiveHouseTempMode(meta: ClimateHistoryMetaPayload | null): HouseTempMode {
    return supportsHouseTempViewSwitch(meta) ? this._houseTempMode : "summary";
  }

  private _effectiveHouseAirflowMode(meta: ClimateHistoryMetaPayload | null): HouseAirflowMode {
    return supportsHouseAirflowViewSwitch(meta) ? this._houseAirflowMode : "total";
  }

  private _watchEntityIds(): readonly string[] {
    const meta = this._widget.data ?? null;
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

  private _activePlotWatchKey(): string {
    const hass = this._widget.hass;
    if (!hass) return "";
    const tempUnit = hass.config?.unit_system?.temperature ?? "";
    const volUnit = hass.config?.unit_system?.volume ?? "";
    const tz = _readHassTimeZone(hass) ?? "";
    const meta = this._widget.data ?? null;
    const states = hass.states;
    const base = `unit:${tempUnit}|vol:${volUnit}|tz:${tz}`;
    if (!meta?.found || !states) return base;
    const effHum = this._effectiveHumidityMode(meta);
    const effAir = this._effectiveHouseAirflowMode(meta);
    const sources = historyFetchSourcesForMetric(this._metric, meta, effHum, effAir);
    const seen = new Set<string>();
    const eids: string[] = [];
    for (const src of sources) {
      if (src.entityId && !seen.has(src.entityId)) {
        seen.add(src.entityId);
        eids.push(src.entityId);
      }
    }
    if (this._metric === "airflow" && meta.entities.airflow_balance) {
      const balEid = meta.entities.airflow_balance;
      if (!seen.has(balEid)) {
        seen.add(balEid);
        eids.push(balEid);
      }
    }
    eids.sort();
    let key = base;
    for (let i = 0; i < eids.length; i += 1) {
      const eid = eids[i];
      const st = Object.hasOwn(states, eid) ? states[eid] : undefined;
      const unit = st?.attributes?.unit_of_measurement;
      key += `|${st?.state ?? ""}@${typeof unit === "string" ? unit : ""}`;
    }
    return key;
  }

  protected override _watchKey(): string {
    const hass = this._widget.hass;
    if (!hass) return "";
    const tempUnit = hass.config?.unit_system?.temperature ?? "";
    const volUnit = hass.config?.unit_system?.volume ?? "";
    const tz = _readHassTimeZone(hass) ?? "";
    const states = hass.states;
    const eids = this._watchEntityIds();
    const base = `unit:${tempUnit}|vol:${volUnit}|tz:${tz}`;
    if (!states || eids.length === 0) {
      return tempUnit || volUnit || tz ? base : "";
    }
    let key = base;
    for (let i = 0; i < eids.length; i += 1) {
      const eid = eids[i];
      const st = Object.hasOwn(states, eid) ? states[eid] : undefined;
      const unit = st?.attributes?.unit_of_measurement;
      key += `|${st?.state ?? ""}@${typeof unit === "string" ? unit : ""}`;
    }
    return key;
  }

  protected override _onPayload(payload: ClimateHistoryMetaPayload): void {
    this._switchingTarget = false;
    this._lastWatchKey = this._watchKey();
    this._lastActiveWatchKey = this._activePlotWatchKey();
    this._syncEffectiveLang();
    if (!payload.found) {
      this._hiddenSeries = [];
      this._hiddenSeriesInitialized = false;
      this._plotCache = null;
      this._scrub.clear(false);
      this._series.reset({ clearTargetKey: true });
      return;
    }
    const prevMetric = this._metric;
    const prevHumidityMode = this._humidityMode;
    const prevHouseTempMode = this._houseTempMode;
    const prevHouseAirflowMode = this._houseAirflowMode;
    const avail = availableMetricsForMeta(payload);
    if (avail.length === 0) {
      this._hiddenSeries = [];
      this._hiddenSeriesInitialized = false;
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
    if (this._houseTempMode === "rooms" && !supportsHouseTempViewSwitch(payload)) {
      this._houseTempMode = "summary";
    }
    if (this._houseAirflowMode === "rooms" && !supportsHouseAirflowViewSwitch(payload)) {
      this._houseAirflowMode = "total";
    }
    const effTempMode = this._effectiveHouseTempMode(payload);
    const effAirflowMode = this._effectiveHouseAirflowMode(payload);
    if (
      !this._hiddenSeriesInitialized ||
      this._metric !== prevMetric ||
      this._humidityMode !== prevHumidityMode ||
      this._houseTempMode !== prevHouseTempMode ||
      this._houseAirflowMode !== prevHouseAirflowMode
    ) {
      this._hiddenSeries = defaultHiddenSeries(this._metric, payload, effTempMode);
      this._hiddenSeriesInitialized = true;
      this._plotCache = null;
      this._scrub.clear(false);
    } else if (this._hiddenSeries.length > 0) {
      const effHumMode = this._effectiveHumidityMode(payload);
      const activeKeys = new Set(
        seriesForMetric(this._metric, payload, effHumMode, effTempMode, effAirflowMode).map(
          (s) => s.key,
        ),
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
    this._saveViewPrefs({ metric });
    this._hiddenSeries = defaultHiddenSeries(
      metric,
      this._widget.data,
      this._effectiveHouseTempMode(this._widget.data),
    );
    this._focusInitializedKey = "";
    this._plotCache = null;
    this._lastActiveWatchKey = this._activePlotWatchKey();
    this._scrub.clear();
    if (!this._switchingTarget) {
      void this._series.fetchSeries(false);
    }
  }

  private _selectHumidityMode(mode: HumidityChartMode): void {
    if (this._humidityMode === mode) return;
    this._humidityMode = mode;
    this._saveViewPrefs({ humidityMode: mode });
    this._hiddenSeries = [];
    this._focusInitializedKey = "";
    this._plotCache = null;
    this._lastActiveWatchKey = this._activePlotWatchKey();
    this._scrub.clear();
    if (!this._switchingTarget) {
      void this._series.fetchSeries(false);
    }
  }

  private _selectHouseTempMode(mode: HouseTempMode): void {
    if (this._houseTempMode === mode) return;
    this._houseTempMode = mode;
    this._saveViewPrefs({ houseTempMode: mode });
    this._hiddenSeries = defaultHiddenSeries(this._metric, this._widget.data, mode);
    this._focusInitializedKey = "";
    this._plotCache = null;
    this._scrub.clear();
  }

  private _selectHouseAirflowMode(mode: HouseAirflowMode): void {
    if (this._houseAirflowMode === mode) return;
    this._houseAirflowMode = mode;
    this._saveViewPrefs({ houseAirflowMode: mode });
    this._hiddenSeries = [];
    this._focusInitializedKey = "";
    this._plotCache = null;
    this._lastActiveWatchKey = this._activePlotWatchKey();
    this._scrub.clear();
    if (!this._switchingTarget) {
      void this._series.fetchSeries(false);
    }
  }

  private _selectMultiRoomDisplayMode(mode: MultiRoomDisplayMode): void {
    if (this._multiRoomDisplayMode === mode) return;
    this._multiRoomDisplayMode = mode;
    this._plotCache = null;
    this._scrub.clear();
  }

  private _toggleFocusRoom(key: string, activeSeries: readonly ChartSeriesDescriptor[]): void {
    if (!activeSeries.some((s) => s.key === key && s.key.startsWith("room_"))) return;
    if (this._focusedRoomKeys.includes(key)) {
      this._focusedRoomKeys = this._focusedRoomKeys.filter((k) => k !== key);
    } else {
      const next = [...this._focusedRoomKeys, key];
      this._focusedRoomKeys =
        next.length > MAX_FOCUSED_ROOMS ? next.slice(next.length - MAX_FOCUSED_ROOMS) : next;
    }
    this._plotCache = null;
    this._scrub.clear();
  }

  private _ensureFocusedRooms(
    contextKey: string,
    activeSeries: readonly ChartSeriesDescriptor[],
    meta: ClimateHistoryMetaPayload,
    states: HassEntities | undefined,
    metric: MeltemChartMetric,
    displayUnit: string,
  ): readonly string[] {
    const roomSeries = activeSeries.filter((s) => s.key.startsWith("room_"));
    if (roomSeries.length <= MULTI_ROOM_BAND_THRESHOLD) return [];
    const validKeys = new Set(roomSeries.map((s) => s.key));
    if (this._focusInitializedKey !== contextKey) {
      this._focusInitializedKey = contextKey;
      const defaults = selectDefaultFocusedRooms(roomSeries, states, meta, metric, displayUnit, 2);
      this._focusedRoomKeys = defaults;
      return defaults;
    }
    const pruned = this._focusedRoomKeys.filter((k) => validKeys.has(k));
    if (pruned.length !== this._focusedRoomKeys.length) {
      this._focusedRoomKeys = pruned;
    }
    return pruned;
  }

  private _selectRange(range: MeltemChartRange): void {
    if (this._range === range) return;
    this._range = range;
    this._saveViewPrefs({ range });
    this._scrub.clear();
    if (!this._switchingTarget) {
      void this._series.fetchSeries(false);
    }
  }

  private _toggleSeriesVisibility(
    key: string,
    activeSeries: readonly ChartSeriesDescriptor[],
  ): void {
    if (key === "din_fl" || key === "din_nl") {
      this._hiddenSeries = this._hiddenSeries.includes(key)
        ? this._hiddenSeries.filter((k) => k !== key)
        : [...this._hiddenSeries, key];
      this._plotCache = null;
      return;
    }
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
        ...this._hiddenSeries.filter(
          (k) => (activeKeys.has(k) || k === "din_fl" || k === "din_nl") && k !== key,
        ),
        key,
      ];
    }
    this._plotCache = null;
    this._scrub.clear();
  }

  private _handleTabKeydown(
    ev: KeyboardEvent,
    availMetrics: readonly MeltemChartMetric[],
    currentMetric: MeltemChartMetric,
  ): void {
    handleRovingTabKeydown(
      ev,
      availMetrics,
      currentMetric,
      (nextMetric) => {
        if (nextMetric === currentMetric) return;
        this._selectMetric(nextMetric);
        focusShadowElement(this, `#mc-tab-${nextMetric}`);
      },
      { dirElement: this },
    );
  }

  private _selectTarget(val: string): void {
    const nextTarget = val.trim();
    if (!nextTarget) return;
    const currentEffective = this._selectedTarget ?? this._metaTargetValue(this._widget.data);
    if (nextTarget === currentEffective && !this._widget.error) return;
    this._scrub.clear();
    this._selectedTarget = nextTarget;
    this._switchingTarget = Boolean(this._widget.hass && this.isConnected);
    this._houseTempMode = this._config.default_house_temp_mode ?? "summary";
    this._houseAirflowMode = this._config.default_house_airflow_mode ?? "total";
    this._hiddenSeriesInitialized = false;
    this._focusInitializedKey = "";
    this._focusedRoomKeys = [];
    this._hiddenSeries = [];
    this._plotCache = null;
    this._series.reset({ clearTargetKey: true });
    this._widget.resetForConfig(false, true);
  }

  private _onMetaRetryClick(): void {
    this._series.clearForRetry();
    this._widget.retry();
  }

  private _onSeriesRetryClick(): void {
    this._series.clearForRetry();
    if (!this._widget.data || this._widget.error) {
      this._widget.retry();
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
    readonly fallbackVolumeUnit: string | undefined;
    readonly effHumMode: HumidityChartMode;
    readonly text: ChartTextHelper;
  }): TemplateResult {
    const {
      availMetrics,
      selectedMetric,
      meta,
      states,
      fallbackTempUnit,
      fallbackVolumeUnit,
      effHumMode,
      text,
    } = opts;
    return html`
      <div
        class="mc-tabs"
        data-count=${availMetrics.length}
        role="tablist"
        aria-label=${text.t("metric_tabs_aria")}
      >
        ${availMetrics.map((m) => {
          const active = m === selectedMetric;
          const summary = computeTabLiveSummary({
            metric: m,
            meta,
            states,
            fallbackTempUnit,
            fallbackVolumeUnit,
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
              @keydown=${(ev: KeyboardEvent) => this._handleTabKeydown(ev, availMetrics, m)}
            >
              <span class="mc-tab-label">
                <ha-icon icon=${METRIC_ICONS[m]} aria-hidden="true"></ha-icon>
                <span class="mc-tab-name">${text.metricTabLabel(m, meta)}</span>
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
    readonly fallbackVolumeUnit: string | undefined;
    readonly selectedMetric: MeltemChartMetric;
    readonly renderMetric: MeltemChartMetric;
    readonly effHumMode: HumidityChartMode;
    readonly renderHumidityMode: HumidityChartMode;
    readonly effTempMode: HouseTempMode;
    readonly effAirflowMode: HouseAirflowMode;
    readonly renderHouseAirflowMode: HouseAirflowMode;
    readonly selectedSeries: readonly ChartSeriesDescriptor[];
    readonly geom: PlotGeometry;
    readonly displayUnit: string;
    readonly seriesMatches: boolean;
    readonly hasTabs: boolean;
    readonly showToolbarSelector: boolean;
    readonly multiRoomCount: number;
    readonly text: ChartTextHelper;
  }): TemplateResult {
    const {
      meta,
      states,
      fallbackTempUnit,
      fallbackVolumeUnit,
      selectedMetric,
      renderMetric,
      effHumMode,
      renderHumidityMode,
      effTempMode,
      effAirflowMode,
      renderHouseAirflowMode,
      selectedSeries,
      geom,
      displayUnit,
      seriesMatches,
      hasTabs,
      showToolbarSelector,
      multiRoomCount,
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
    const showTempModeSwitch = selectedMetric === "temp" && supportsHouseTempViewSwitch(meta);
    const showAirflowModeSwitch =
      selectedMetric === "airflow" && supportsHouseAirflowViewSwitch(meta);
    const showFocusModeSwitch = multiRoomCount > MULTI_ROOM_BAND_THRESHOLD;
    const singleLive = !hasTabs
      ? computeTabLiveSummary({
          metric: selectedMetric,
          meta,
          states,
          fallbackTempUnit,
          fallbackVolumeUnit,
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
            renderHouseAirflowMode,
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
            showAirflowModeSwitch
              ? html`
                  <div
                    class="mv-segmented mc-airflow-mode"
                    role="group"
                    aria-label=${text.t("airflow_mode_aria")}
                  >
                    <button
                      type="button"
                      class="mv-seg-btn ${effAirflowMode === "total" ? "is-active" : ""}"
                      aria-pressed=${effAirflowMode === "total" ? "true" : "false"}
                      @click=${() => this._selectHouseAirflowMode("total")}
                    >
                      <span>${text.t("airflow_mode_total")}</span>
                    </button>
                    <button
                      type="button"
                      class="mv-seg-btn ${effAirflowMode === "rooms" ? "is-active" : ""}"
                      aria-pressed=${effAirflowMode === "rooms" ? "true" : "false"}
                      @click=${() => this._selectHouseAirflowMode("rooms")}
                    >
                      <span>${text.t("airflow_mode_rooms")}</span>
                    </button>
                  </div>
                `
              : nothing
          }
          ${
            showTempModeSwitch
              ? html`
                  <div
                    class="mv-segmented mc-temp-mode"
                    role="group"
                    aria-label=${text.t("temp_mode_aria")}
                  >
                    <button
                      type="button"
                      class="mv-seg-btn ${effTempMode === "summary" ? "is-active" : ""}"
                      aria-pressed=${effTempMode === "summary" ? "true" : "false"}
                      @click=${() => this._selectHouseTempMode("summary")}
                    >
                      <span>${text.t("temp_mode_summary")}</span>
                    </button>
                    <button
                      type="button"
                      class="mv-seg-btn ${effTempMode === "rooms" ? "is-active" : ""}"
                      aria-pressed=${effTempMode === "rooms" ? "true" : "false"}
                      @click=${() => this._selectHouseTempMode("rooms")}
                    >
                      <span>${text.t("temp_mode_rooms")}</span>
                    </button>
                  </div>
                `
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
                      <span>${text.t("humidity_mode_rh")}</span>
                    </button>
                    <button
                      type="button"
                      class="mv-seg-btn ${effHumMode === "abs" ? "is-active" : ""}"
                      aria-pressed=${effHumMode === "abs" ? "true" : "false"}
                      @click=${() => this._selectHumidityMode("abs")}
                    >
                      <span>${text.t("humidity_mode_abs")}</span>
                    </button>
                  </div>
                `
              : nothing
          }
          ${
            showFocusModeSwitch
              ? html`
                  <div
                    class="mv-segmented mc-focus-mode"
                    role="group"
                    aria-label=${text.t("focus_view_aria")}
                  >
                    <button
                      type="button"
                      class="mv-seg-btn ${this._multiRoomDisplayMode === "band" ? "is-active" : ""}"
                      aria-pressed=${this._multiRoomDisplayMode === "band" ? "true" : "false"}
                      @click=${() => this._selectMultiRoomDisplayMode("band")}
                    >
                      <span>${text.t("focus_toggle_band")}</span>
                    </button>
                    <button
                      type="button"
                      class="mv-seg-btn ${this._multiRoomDisplayMode === "all" ? "is-active" : ""}"
                      aria-pressed=${this._multiRoomDisplayMode === "all" ? "true" : "false"}
                      @click=${() => this._selectMultiRoomDisplayMode("all")}
                    >
                      <span>${text.t("focus_toggle_all", { count: multiRoomCount })}</span>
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
                  <span>${text.t(`range_${r}`)}</span>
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

  private _renderNotFoundState(
    meta: ClimateHistoryMetaPayload | null,
    err: string | null,
    text: ChartTextHelper,
  ): TemplateResult {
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

  private _renderNoMetricsState(opts: {
    readonly meta: ClimateHistoryMetaPayload;
    readonly err: string | null;
    readonly headerTpl: TemplateResult | typeof nothing;
    readonly showToolbarSelector: boolean;
    readonly text: ChartTextHelper;
  }): TemplateResult {
    const { meta, err, headerTpl, showToolbarSelector, text } = opts;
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

  private _renderOfflineAlert(
    meta: ClimateHistoryMetaPayload,
    text: ChartTextHelper,
  ): TemplateResult {
    const gatewayOffline = meta.gateway_connected === false;
    const effectiveAvailable = meta.available && !gatewayOffline;
    const isInitializing = !meta.available && meta.initializing === true && !gatewayOffline;
    const showOfflineAlert = !effectiveAvailable && this._config.show_header === false;

    return html`
      <div
        class="mv-alert-stack ${showOfflineAlert ? "" : "is-empty"}"
        role="status"
        aria-live="polite"
      >
        ${
          showOfflineAlert
            ? renderAlertRow({
                severity: isInitializing ? "info" : "warning",
                icon: isInitializing ? "mdi:progress-clock" : "mdi:lan-disconnect",
                title: text.t(
                  gatewayOffline
                    ? "alert_gateway_offline"
                    : isInitializing
                      ? "alert_initializing"
                      : meta.scope === "house"
                        ? "alert_house_unavailable"
                        : "alert_unit_unavailable",
                ),
              })
            : nothing
        }
      </div>
    `;
  }

  private _renderChartPanel(opts: {
    readonly meta: ClimateHistoryMetaPayload;
    readonly states: HassEntities | undefined;
    readonly fallbackTempUnit: string | undefined;
    readonly fallbackVolumeUnit: string | undefined;
    readonly timeZone: string | undefined;
    readonly availMetrics: readonly MeltemChartMetric[];
    readonly selectedMetric: MeltemChartMetric;
    readonly effHumMode: HumidityChartMode;
    readonly effTempMode: HouseTempMode;
    readonly effAirflowMode: HouseAirflowMode;
    readonly showToolbarSelector: boolean;
    readonly err: string | null;
    readonly text: ChartTextHelper;
  }): TemplateResult {
    const {
      meta,
      states,
      fallbackTempUnit,
      fallbackVolumeUnit,
      timeZone,
      availMetrics,
      selectedMetric,
      effHumMode,
      effTempMode,
      effAirflowMode,
      showToolbarSelector,
      err,
      text,
    } = opts;
    const currentTargetKey = `${meta.scope}|${meta.unit_key ?? ""}`;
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
    const renderHouseAirflowMode: HouseAirflowMode = effAirflowMode;
    const selectedSeries = seriesForMetric(
      selectedMetric,
      meta,
      effHumMode,
      effTempMode,
      effAirflowMode,
    );
    const activeSeries =
      renderMetric === selectedMetric && renderHumidityMode === effHumMode
        ? selectedSeries
        : seriesForMetric(
            renderMetric,
            meta,
            renderHumidityMode,
            effTempMode,
            renderHouseAirflowMode,
          );
    const displayUnit = resolveMetricDisplayUnit(
      renderMetric,
      meta,
      states,
      renderHumidityMode,
      fallbackTempUnit,
      renderHouseAirflowMode,
      fallbackVolumeUnit,
    );

    const selectedRoomCount = isMultiRoomComparison(selectedMetric, meta, effAirflowMode)
      ? selectedSeries.filter((s) => s.key.startsWith("room_")).length
      : 0;
    const activeRoomCount = isMultiRoomComparison(renderMetric, meta, renderHouseAirflowMode)
      ? activeSeries.filter((s) => s.key.startsWith("room_")).length
      : 0;
    const focusContextKey = `${currentTargetKey}|${renderMetric}|${renderHumidityMode}|${effTempMode}|${renderHouseAirflowMode}`;
    const focusedRoomKeys =
      activeRoomCount > MULTI_ROOM_BAND_THRESHOLD
        ? this._ensureFocusedRooms(
            focusContextKey,
            activeSeries,
            meta,
            states,
            renderMetric,
            displayUnit,
          )
        : [];
    const multiRoomBandMode =
      activeRoomCount > MULTI_ROOM_BAND_THRESHOLD && this._multiRoomDisplayMode === "band";

    const geom = computePlotGeometry({
      prevCache: this._plotCache,
      meta,
      states,
      renderMetric,
      renderHumidityMode,
      renderHouseAirflowMode,
      seriesMap: this._series.seriesMap,
      statusBands: this._series.statusBands,
      seriesMetric: this._series.seriesMetric,
      seriesHumidityMode: this._series.seriesHumidityMode,
      seriesRange: this._series.seriesRange,
      seriesTargetKey: this._series.seriesTargetKey,
      seriesWindowStartMs: this._series.seriesWindowStartMs,
      seriesWindowEndMs: this._series.seriesWindowEndMs,
      windowEndMs: this._series.windowEndMs,
      serverNowMs: this._widget.serverNowMs(),
      liveTick: this._liveTick,
      activeSeries,
      hiddenSeries: this._hiddenSeries,
      lang: text.lang,
      displayUnit,
      plotWidth: this._plotWidth > 0 ? this._plotWidth : undefined,
      plotHeight: this._plotHeight > 0 ? this._plotHeight : undefined,
      timeZone,
      multiRoomBandMode,
      focusedRoomKeys,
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

    return html`
      ${this._renderToolbar({
        meta,
        states,
        fallbackTempUnit,
        fallbackVolumeUnit,
        selectedMetric,
        renderMetric,
        effHumMode,
        renderHumidityMode,
        effTempMode,
        effAirflowMode,
        renderHouseAirflowMode,
        selectedSeries,
        geom,
        displayUnit,
        seriesMatches: seriesMatches || useStaleSeries,
        hasTabs,
        showToolbarSelector,
        multiRoomCount: selectedRoomCount,
        text,
      })}

      ${renderChartPlot({
        svgUid: this._svgUid,
        meta,
        states,
        renderMetric,
        renderHumidityMode,
        renderHouseAirflowMode,
        seriesRange: this._series.seriesRange,
        activeSeries,
        hiddenSeries: this._hiddenSeries,
        focusedRoomKeys,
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
          if (renderMetric !== selectedMetric || renderHumidityMode !== effHumMode) {
            return;
          }
          this._toggleSeriesVisibility(key, activeSeries);
        },
        onToggleFocusRoom: (key) => {
          if (renderMetric !== selectedMetric || renderHumidityMode !== effHumMode) {
            return;
          }
          this._toggleFocusRoom(key, activeSeries);
        },
      })}
    `;
  }

  override render(): TemplateResult {
    void this._liveTick;
    void this._tabTick;
    const meta = this._widget.data;
    const loading = this._widget.loading;
    const err = this._widget.error;
    const text = createChartTextHelper(this._lang());
    const states = this._widget.hass?.states;
    const fallbackTempUnit = this._widget.hass?.config?.unit_system?.temperature;
    const fallbackVolumeUnit = this._widget.hass?.config?.unit_system?.volume;
    const timeZone = _readHassTimeZone(this._widget.hass);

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
      return this._renderNotFoundState(meta ?? null, err, text);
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
      return this._renderNoMetricsState({
        meta,
        err,
        headerTpl,
        showToolbarSelector,
        text,
      });
    }

    const selectedMetric = availMetrics.includes(this._metric) ? this._metric : availMetrics[0];
    const effHumMode = this._effectiveHumidityMode(meta);
    const effTempMode = this._effectiveHouseTempMode(meta);
    const effAirflowMode = this._effectiveHouseAirflowMode(meta);
    const hasTabs = availMetrics.length > 1;
    const panelContent = this._renderChartPanel({
      meta,
      states,
      fallbackTempUnit,
      fallbackVolumeUnit,
      timeZone,
      availMetrics,
      selectedMetric,
      effHumMode,
      effTempMode,
      effAirflowMode,
      showToolbarSelector,
      err,
      text,
    });

    return html`
      <ha-card>
        ${headerTpl}
        <div class="mv-stack">
          ${renderPostLoadErrorBanner(err, text.common("retry"), () => this._onMetaRetryClick())}
          ${this._renderOfflineAlert(meta, text)}

          ${
            hasTabs
              ? this._renderMetricTabs({
                  availMetrics,
                  selectedMetric,
                  meta,
                  states,
                  fallbackTempUnit,
                  fallbackVolumeUnit,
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
