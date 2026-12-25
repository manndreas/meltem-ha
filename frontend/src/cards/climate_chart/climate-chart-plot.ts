/**
 * Stateless plot geometry memoization, SVG plot stage, shared crosshair
 * tooltip/scrub-dock model, and interactive legend templates for
 * `custom:meltem-climate-chart-card`.
 */

import { html, nothing, svg, type TemplateResult } from "lit";
import { formatDecimal, isGermanLang } from "../../shared/format.ts";
import type { ClimateHistoryMetaPayload, HassEntityState } from "../../types.ts";
import { renderErrorBox } from "../chrome.ts";
import type { ChartTextHelper } from "./climate-chart-chrome.ts";
import {
  availableMetricsForMeta,
  buildAreaPath,
  buildLinePath,
  buildMinMaxBandPath,
  buildTempDeltaPolygons,
  type ChartPoint,
  type ChartSeriesDescriptor,
  type ChartStepMode,
  computeMidnightMarkers,
  computeMultiSeriesBounds,
  computeMultiSeriesYDomain,
  computeXAxisTicks,
  type DayBoundaryMarker,
  formatChartValue,
  formatSignedChartDelta,
  formatTooltipTime,
  type HumidityChartMode,
  interpolateSeriesAtTimestamp,
  isMultiRoomComparison,
  isStatisticsRange,
  isThresholdControlActive,
  METRIC_COLORS,
  type MeltemChartMetric,
  type MeltemChartRange,
  mergeAnchorTimeline,
  PLOT_H,
  PLOT_W,
  resolveSeriesLiveValue,
  resolveYTickDecimals,
  type SeriesBounds,
  STATS_GAP_MS,
  STATS_GAP_MS_DAY,
  seriesForMetric,
  seriesStepMode,
  type TempDeltaPolygons,
  thresholdForMetric,
  type XAxisTick,
  xForTime,
  type YDomain,
  yForValue,
} from "./climate-chart-logic.ts";
import type { ChartScrubController } from "./climate-chart-scrub.ts";

interface SeriesRenderItem {
  descriptor: ChartSeriesDescriptor;
  linePath: string;
  areaPath: string;
  lastPoint: { xPct: number; yPct: number } | null;
}

export interface PlotGeometry {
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
  seriesItems: SeriesRenderItem[];
  xTicks: XAxisTick[];
  midnightMarkers: DayBoundaryMarker[];
  bounds: SeriesBounds | null;
}

interface PlotGeometryInput {
  prevCache: PlotGeometry | null;
  meta: ClimateHistoryMetaPayload;
  states: Record<string, HassEntityState | undefined> | undefined;
  renderMetric: MeltemChartMetric;
  renderHumidityMode: HumidityChartMode;
  metric: MeltemChartMetric;
  humidityMode: HumidityChartMode;
  range: MeltemChartRange;
  seriesMap: Readonly<Record<string, ChartPoint[]>>;
  seriesMetric: MeltemChartMetric;
  seriesHumidityMode: HumidityChartMode;
  seriesRange: MeltemChartRange;
  seriesTargetKey: string;
  seriesWindowStartMs: number;
  seriesWindowEndMs: number;
  windowEndMs: number;
  serverNowMs: number;
  liveTick: number;
  activeSeries: readonly ChartSeriesDescriptor[];
  hiddenSeries: readonly string[];
  lang: string;
  displayUnit: string;
}

export function visibleSeriesFor(
  activeSeries: readonly ChartSeriesDescriptor[],
  hiddenSeries: readonly string[],
): readonly ChartSeriesDescriptor[] {
  if (hiddenSeries.length === 0 || activeSeries.length <= 1) return activeSeries;
  const visible = activeSeries.filter((s) => !hiddenSeries.includes(s.key));
  return visible.length > 0 ? visible : activeSeries;
}

function _buildEffectiveSeriesMap(input: PlotGeometryInput): Record<string, ChartPoint[]> {
  const out: Record<string, ChartPoint[]> = {};
  const { meta, states, renderMetric, renderHumidityMode, displayUnit } = input;
  const currentTargetKey = `${meta.scope}|${meta.unit_key ?? ""}`;
  const canAppendLive =
    input.seriesMetric === renderMetric &&
    input.seriesHumidityMode === renderHumidityMode &&
    input.seriesTargetKey === currentTargetKey;
  const nowMs = Math.max(input.serverNowMs, input.seriesWindowEndMs);
  const statsGapMs = input.seriesRange === "30d" ? STATS_GAP_MS_DAY : STATS_GAP_MS;

  for (const s of input.activeSeries) {
    const pts = [...(input.seriesMap[s.key] ?? [])];
    if (canAppendLive && pts.length > 0) {
      const liveVal = resolveSeriesLiveValue(s, states, meta, renderMetric, displayUnit);
      if (!liveVal.unavailable && liveVal.value !== null) {
        const lastPt = pts[pts.length - 1];
        const liveTs = Math.max(nowMs, lastPt.t);
        if (liveTs - lastPt.t > 1_000) {
          const hasGap =
            Boolean(lastPt.gapAfter) ||
            (isStatisticsRange(input.seriesRange) && liveTs - lastPt.t > statsGapMs);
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

/** Memoized SVG geometry & domain builder for the active plot view. */
export function computePlotGeometry(input: PlotGeometryInput): PlotGeometry {
  const visibleSeries = visibleSeriesFor(input.activeSeries, input.hiddenSeries);
  const cacheKey = [
    input.renderMetric,
    input.renderHumidityMode,
    input.metric,
    input.humidityMode,
    input.range,
    input.seriesMetric,
    input.seriesHumidityMode,
    input.seriesRange,
    input.seriesTargetKey,
    input.seriesWindowStartMs,
    input.seriesWindowEndMs,
    input.windowEndMs,
    input.liveTick,
    input.hiddenSeries.join(","),
    input.meta.operation_mode ?? "",
    input.lang,
    input.displayUnit,
  ].join("|");

  const cached = input.prevCache;
  if (
    cached &&
    cached.cacheKey === cacheKey &&
    cached.meta === input.meta &&
    cached.seriesMap === input.seriesMap
  ) {
    return cached;
  }

  const { meta, renderMetric, renderHumidityMode, seriesRange, lang, displayUnit } = input;
  const effectiveMap = _buildEffectiveSeriesMap(input);
  const visibleMap: Record<string, ChartPoint[]> = {};
  for (const s of visibleSeries) {
    visibleMap[s.key] = effectiveMap[s.key] ?? [];
  }
  const hasPoints = Object.values(effectiveMap).some((pts) => pts.length > 0);
  const startMs = input.seriesWindowStartMs;
  let endMs = hasPoints ? input.seriesWindowEndMs : input.windowEndMs;
  for (const pts of Object.values(effectiveMap)) {
    if (pts.length > 0) endMs = Math.max(endMs, pts[pts.length - 1].t);
  }

  const stepMode = seriesStepMode(renderMetric, seriesRange);
  const threshold = thresholdForMetric(renderMetric, meta, renderHumidityMode);
  const thresholdActive = isThresholdControlActive(renderMetric, meta);
  const primaryKey = visibleSeries[0]?.key ?? "";
  const showMinMaxEnv =
    isStatisticsRange(seriesRange) &&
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
  const yDecimals = resolveYTickDecimals(yDomain.ticks);
  const widestTick = yDomain.ticks.reduce((best, tick) => {
    const txt = formatDecimal(tick, yDecimals, lang);
    return txt.length > best.length ? txt : best;
  }, "");
  const anchorPoints = mergeAnchorTimeline(
    visibleMap,
    visibleSeries.map((s) => s.key),
  );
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

  const seriesItems: SeriesRenderItem[] = [];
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

  return {
    cacheKey,
    meta,
    seriesMap: input.seriesMap,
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
    xTicks: computeXAxisTicks(startMs, endMs, seriesRange, lang),
    midnightMarkers: computeMidnightMarkers(startMs, endMs, seriesRange, lang),
    bounds: hasPoints ? computeMultiSeriesBounds(visibleMap, showMinMaxEnv) : null,
  };
}

interface CrosshairRow {
  color: string;
  label: string;
  formattedValue: string;
}

interface CrosshairModel {
  timeText: string;
  avgLabel: string;
  rows: CrosshairRow[];
  extraLine: string;
}

function _computeCrosshairExtraLine(opts: {
  meta: ClimateHistoryMetaPayload;
  renderMetric: MeltemChartMetric;
  renderHumidityMode: HumidityChartMode;
  seriesRange: MeltemChartRange;
  visibleSeries: readonly ChartSeriesDescriptor[];
  effectiveMap: Readonly<Record<string, readonly ChartPoint[]>>;
  hoverTimeMs: number;
  hoverIdx: number | null;
  stepMode: ChartStepMode;
  displayUnit: string;
  text: ChartTextHelper;
}): string {
  const {
    meta,
    renderMetric,
    renderHumidityMode,
    seriesRange,
    visibleSeries,
    effectiveMap,
    hoverTimeMs,
    hoverIdx,
    stepMode,
    displayUnit,
    text,
  } = opts;
  const lang = text.lang;
  const multiRoom = isMultiRoomComparison(renderMetric, meta);
  if (multiRoom && visibleSeries.length >= 2) {
    const vals: number[] = [];
    for (const s of visibleSeries) {
      const v = interpolateSeriesAtTimestamp(effectiveMap[s.key] ?? [], hoverTimeMs, false);
      if (v !== null && Number.isFinite(v)) vals.push(v);
    }
    if (vals.length >= 2) {
      const spread = Math.max(...vals) - Math.min(...vals);
      return text.t("tooltip_spread", {
        delta: formatChartValue(renderMetric, spread, lang, displayUnit, renderHumidityMode),
      });
    }
    return "";
  }

  const visibleKeys = new Set(visibleSeries.map((s) => s.key));
  const sample = (key: string, mode: ChartStepMode = "linear"): number | null =>
    interpolateSeriesAtTimestamp(effectiveMap[key] ?? [], hoverTimeMs, false, mode);

  if (
    !multiRoom &&
    renderMetric === "airflow" &&
    visibleKeys.has("supply_air_flow") &&
    visibleKeys.has("extract_air_flow")
  ) {
    const sup = sample("supply_air_flow", stepMode);
    const ext = sample("extract_air_flow", stepMode);
    if (sup !== null && ext !== null) {
      return `${text.t("series_balance")}: ${formatSignedChartDelta("airflow", sup - ext, lang, displayUnit)}`;
    }
  } else if (
    !multiRoom &&
    renderMetric === "temp" &&
    visibleKeys.has("supply_air_temperature") &&
    visibleKeys.has("outdoor_air_temperature")
  ) {
    const sup = sample("supply_air_temperature");
    const out = sample("outdoor_air_temperature");
    if (sup !== null && out !== null) {
      const delta = sup - out;
      const label = delta < -0.2 ? text.common("temp_cooling") : text.common("temp_gain");
      return `${label}: ${formatSignedChartDelta("temp", delta, lang, displayUnit)}`;
    }
  } else if (
    !multiRoom &&
    renderMetric === "humidity" &&
    renderHumidityMode === "abs" &&
    visibleKeys.has("absolute_humidity_supply_air") &&
    visibleKeys.has("absolute_humidity_extract_air")
  ) {
    const sup = sample("absolute_humidity_supply_air");
    const ext = sample("absolute_humidity_extract_air");
    if (sup !== null && ext !== null) {
      return text.t("tooltip_dehum_delta", {
        delta: formatSignedChartDelta("abs_humidity", sup - ext, lang, displayUnit),
      });
    }
  }

  if (isStatisticsRange(seriesRange) && visibleSeries.length === 1 && hoverIdx !== null) {
    const pt = effectiveMap[visibleSeries[0].key]?.[hoverIdx];
    if (pt && pt.min !== undefined && pt.max !== undefined) {
      return text.t("tooltip_minmax", {
        min: formatChartValue(renderMetric, pt.min, lang, displayUnit, renderHumidityMode),
        max: formatChartValue(renderMetric, pt.max, lang, displayUnit, renderHumidityMode),
      });
    }
  }
  return "";
}

function _buildCrosshairModel(opts: {
  meta: ClimateHistoryMetaPayload;
  renderMetric: MeltemChartMetric;
  renderHumidityMode: HumidityChartMode;
  seriesRange: MeltemChartRange;
  geom: PlotGeometry;
  hoverTimeMs: number;
  hoverIdx: number;
  displayUnit: string;
  text: ChartTextHelper;
}): CrosshairModel {
  const {
    meta,
    renderMetric,
    renderHumidityMode,
    seriesRange,
    geom,
    hoverTimeMs,
    hoverIdx,
    displayUnit,
    text,
  } = opts;
  const lang = text.lang;
  const rawRows = geom.visibleSeries.map((descriptor) => ({
    descriptor,
    val: interpolateSeriesAtTimestamp(
      geom.effectiveMap[descriptor.key] ?? [],
      hoverTimeMs,
      false,
      geom.stepMode,
    ),
  }));
  if (isMultiRoomComparison(renderMetric, meta)) {
    rawRows.sort((a, b) => {
      if (a.val === null && b.val === null) return 0;
      if (a.val === null) return 1;
      if (b.val === null) return -1;
      return b.val - a.val;
    });
  }

  const avgLabel =
    seriesRange === "30d"
      ? text.t("tooltip_avg_daily")
      : seriesRange === "7d"
        ? text.t("tooltip_avg_hourly")
        : "";

  return {
    timeText: formatTooltipTime(hoverTimeMs, seriesRange, lang, geom.endMs),
    avgLabel,
    rows: rawRows.map(({ descriptor, val }) => ({
      color: descriptor.color,
      label: text.seriesLabel(descriptor),
      formattedValue: formatChartValue(renderMetric, val, lang, displayUnit, renderHumidityMode),
    })),
    extraLine: _computeCrosshairExtraLine({
      meta,
      renderMetric,
      renderHumidityMode,
      seriesRange,
      visibleSeries: geom.visibleSeries,
      effectiveMap: geom.effectiveMap,
      hoverTimeMs,
      hoverIdx,
      stepMode: geom.stepMode,
      displayUnit,
      text,
    }),
  };
}

function _renderScrubDock(
  model: CrosshairModel,
  hoverPinnedByTouch: boolean,
  text: ChartTextHelper,
  onDismiss: () => void,
): TemplateResult {
  return html`
    <div class="mc-scrub-dock ${hoverPinnedByTouch ? "is-pinned" : ""}">
      <div class="mc-scrub-dock-head">
        <span class="mc-scrub-dock-time">
          <span>${model.timeText}</span>
          ${model.avgLabel ? html`<span class="mc-scrub-avg-tag">· ${model.avgLabel}</span>` : nothing}
        </span>
        ${
          hoverPinnedByTouch
            ? html`
                <button
                  type="button"
                  class="mc-scrub-dismiss"
                  aria-label=${text.t("scrub_dismiss")}
                  @click=${onDismiss}
                >
                  <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
                </button>
              `
            : nothing
        }
      </div>
      <div class="mc-scrub-dock-items">
        ${model.rows.map(
          (row) => html`
            <span class="mc-scrub-dock-item">
              <span class="mc-tt-dot" style="background:${row.color}"></span>
              <span>${row.label}</span>
              <span class="mc-tt-val">${row.formattedValue}</span>
            </span>
          `,
        )}
        ${model.extraLine ? html`<span class="mc-scrub-avg-tag">· ${model.extraLine}</span>` : nothing}
      </div>
    </div>
  `;
}

function _renderCrosshairTooltip(model: CrosshairModel, hoverXPct: number): TemplateResult {
  const placeLeft = hoverXPct > 55;
  const posStyle = placeLeft
    ? `right:clamp(4px, ${Math.max(4, 100 - hoverXPct + 2).toFixed(1)}%, max(4px, calc(100% - 244px)));left:auto`
    : `left:clamp(4px, ${Math.max(4, hoverXPct + 2).toFixed(1)}%, max(4px, calc(100% - 244px)));right:auto`;

  return html`
    <div class="mc-tooltip" data-hover-x=${hoverXPct.toFixed(2)} style=${posStyle}>
      <span class="mc-tt-time">
        <span>${model.timeText}</span>
        ${model.avgLabel ? html`<span class="mc-tt-avg">${model.avgLabel}</span>` : nothing}
      </span>
      ${model.rows.map(
        (row) => html`
          <span class="mc-tt-row">
            <span class="mc-tt-series">
              <span class="mc-tt-dot" style="background:${row.color}"></span>
              <span class="mc-tt-name">${row.label}</span>
            </span>
            <span class="mc-tt-val">${row.formattedValue}</span>
          </span>
        `,
      )}
      ${model.extraLine ? html`<span class="mc-tt-meta">${model.extraLine}</span>` : nothing}
    </div>
  `;
}

function _renderLegendSwatch(color: string, dash?: string): TemplateResult {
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

function _legendDensityClass(meta: ClimateHistoryMetaPayload): string {
  const avail = availableMetricsForMeta(meta);
  if (avail.length <= 1) return "";
  const compareCount = meta.compare_units?.length ?? 0;
  if (
    meta.scope === "house" &&
    compareCount >= 5 &&
    avail.some((m) => isMultiRoomComparison(m, meta))
  ) {
    return "is-dense-legend";
  }
  for (const m of avail) {
    const count =
      seriesForMetric(m, meta, "rh").length +
      (m === "temp" && !isMultiRoomComparison(m, meta) ? 1 : 0);
    if (count >= 4) return "is-multi-series";
  }
  return "";
}

function renderLegend(opts: {
  meta: ClimateHistoryMetaPayload;
  states: Record<string, HassEntityState | undefined> | undefined;
  renderMetric: MeltemChartMetric;
  renderHumidityMode: HumidityChartMode;
  seriesRange: MeltemChartRange;
  activeSeries: readonly ChartSeriesDescriptor[];
  hiddenSeries: readonly string[];
  displayUnit: string;
  threshold: number | null;
  thresholdActive: boolean | null;
  tempDelta: TempDeltaPolygons;
  hasMinMax: boolean;
  text: ChartTextHelper;
  onToggleSeries: (key: string) => void;
}): TemplateResult {
  const {
    meta,
    states,
    renderMetric,
    renderHumidityMode,
    seriesRange,
    activeSeries,
    hiddenSeries,
    displayUnit,
    threshold,
    thresholdActive,
    tempDelta,
    hasMinMax,
    text,
    onToggleSeries,
  } = opts;
  const lang = text.lang;
  const interactive = activeSeries.length > 1;
  const visibleCount = activeSeries.filter((s) => !hiddenSeries.includes(s.key)).length;
  const hasTempGain = Boolean(tempDelta.gainPath);
  const hasTempCooling = Boolean(tempDelta.coolingPath);
  const densityCls = _legendDensityClass(meta);

  return html`
    <div class="mc-legend ${densityCls}">
      ${activeSeries.map((s) => {
        const isHidden = hiddenSeries.includes(s.key);
        const liveVal = resolveSeriesLiveValue(s, states, meta, renderMetric, displayUnit).value;
        const liveStr =
          liveVal !== null
            ? formatChartValue(renderMetric, liveVal, lang, displayUnit, renderHumidityMode)
            : "";
        const label = text.seriesLabel(s);

        if (interactive) {
          const isLastVisible = !isHidden && visibleCount <= 1;
          const toggleAria = text.t("series_toggle_aria", { series: label });
          const ariaLabel = liveStr ? `${toggleAria}: ${liveStr}` : toggleAria;
          return html`
            <button
              type="button"
              class="mc-leg-btn ${isHidden ? "is-hidden" : ""}"
              aria-pressed=${isHidden ? "false" : "true"}
              aria-label=${ariaLabel}
              ?disabled=${isLastVisible}
              @click=${() => onToggleSeries(s.key)}
            >
              ${_renderLegendSwatch(s.color, s.dash)}
              <span>${label}</span>
              ${liveStr ? html`<span class="mc-leg-val">${liveStr}</span>` : nothing}
            </button>
          `;
        }
        return html`
          <span class="mc-leg-item">
            ${_renderLegendSwatch(s.color, s.dash)}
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
                <span>${text.common("temp_gain")}</span>
                <mv-tooltip
                  text=${text.t("temp_gain_tooltip")}
                  label=${text.t("temp_gain_tooltip_aria")}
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
                <span>${text.common("temp_cooling")}</span>
                <mv-tooltip
                  text=${text.t("temp_cooling_tooltip")}
                  label=${text.t("temp_cooling_tooltip_aria")}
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
                  ${text.t(seriesRange === "30d" ? "series_minmax_daily" : "series_minmax")}
                </span>
              </span>
            `
          : nothing
      }
      ${
        threshold !== null
          ? html`
              <span class="mc-leg-item">
                ${_renderLegendSwatch("var(--mc-color-threshold)", "5 4")}
                <span>
                  ${text.t(renderMetric === "co2" ? "threshold_co2" : "threshold_humidity", {
                    value: threshold,
                  })}
                </span>
                <mv-tooltip
                  text=${text.t(
                    renderMetric === "co2"
                      ? thresholdActive === false
                        ? "threshold_tooltip_co2_inactive"
                        : "threshold_tooltip_co2"
                      : thresholdActive === false
                        ? "threshold_tooltip_humidity_inactive"
                        : "threshold_tooltip_humidity",
                    { value: threshold },
                  )}
                  label=${text.t(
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

interface RenderChartPlotOptions {
  svgUid: number;
  meta: ClimateHistoryMetaPayload;
  states: Record<string, HassEntityState | undefined> | undefined;
  renderMetric: MeltemChartMetric;
  renderHumidityMode: HumidityChartMode;
  seriesRange: MeltemChartRange;
  activeSeries: readonly ChartSeriesDescriptor[];
  hiddenSeries: readonly string[];
  geom: PlotGeometry;
  displayUnit: string;
  isNarrowPlot: boolean;
  isStale: boolean;
  isLoading: boolean;
  switchingTarget: boolean;
  hasMetaError: boolean;
  recorderUnavailable: boolean;
  seriesError: string | null;
  scrub: ChartScrubController;
  text: ChartTextHelper;
  onRetrySeries: () => void;
  onToggleSeries: (key: string) => void;
}

/** Render the SVG plot stage, axes, crosshair/tooltip/scrub-dock, and legend. */
export function renderChartPlot(opts: RenderChartPlotOptions): TemplateResult | typeof nothing {
  const {
    svgUid,
    meta,
    states,
    renderMetric,
    renderHumidityMode,
    seriesRange,
    activeSeries,
    hiddenSeries,
    geom,
    displayUnit,
    isNarrowPlot,
    isStale,
    isLoading,
    switchingTarget,
    hasMetaError,
    recorderUnavailable,
    seriesError,
    scrub,
    text,
    onRetrySeries,
    onToggleSeries,
  } = opts;
  const lang = text.lang;
  const accent = METRIC_COLORS[renderMetric];
  const minMaxColor = geom.visibleSeries[0]?.color ?? accent;

  if (switchingTarget && hasMetaError) return nothing;
  const isSwitching = switchingTarget && !hasMetaError;

  if (recorderUnavailable) {
    return html`
      <div class="mc-empty-plot" role="status">
        <ha-icon icon="mdi:database-off-outline" aria-hidden="true"></ha-icon>
        <span>${text.t("recorder_unavailable")}</span>
      </div>
    `;
  }

  if (seriesError) {
    return renderErrorBox(seriesError, text.common("retry"), onRetrySeries);
  }

  if ((isLoading || isSwitching) && !geom.hasPoints) {
    return html`
      <div class="mc-skel-stage" aria-busy="true" aria-label=${text.common("loading")}>
        <div class="mv-skel-box mc-skel-plot"></div>
        <div class="mv-skel-box mc-skel-legend"></div>
      </div>
    `;
  }

  if (!geom.hasPoints) {
    return html`
      <div class="mc-empty-plot" role="status">
        <ha-icon icon="mdi:chart-line-variant" aria-hidden="true"></ha-icon>
        <span>${text.t("no_data")}</span>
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
    scrub.hoverIdx !== null && scrub.hoverIdx >= 0 && scrub.hoverIdx < anchorPoints.length
      ? scrub.hoverIdx
      : null;
  const hoverTimeMs = hoverIdx !== null ? anchorPoints[hoverIdx].t : null;
  const hoverXPct =
    hoverTimeMs !== null ? (xForTime(hoverTimeMs, startMs, endMs) / PLOT_W) * 100 : null;
  const crosshair =
    hoverIdx !== null && hoverTimeMs !== null
      ? _buildCrosshairModel({
          meta,
          renderMetric,
          renderHumidityMode,
          seriesRange,
          geom,
          hoverTimeMs,
          hoverIdx,
          displayUnit,
          text,
        })
      : null;

  const targetName =
    meta.name || (meta.scope === "house" ? text.t("title_house") : text.t("title"));
  const ariaLabel = bounds
    ? text.t("aria_plot_with_bounds", {
        target: targetName,
        metric: text.metricAriaLabel(renderMetric),
        range: text.t(`range_${seriesRange}`),
        min: formatChartValue(renderMetric, bounds.min, lang, displayUnit, renderHumidityMode),
        max: formatChartValue(renderMetric, bounds.max, lang, displayUnit, renderHumidityMode),
      })
    : text.t("aria_plot", {
        target: targetName,
        metric: text.metricAriaLabel(renderMetric),
        range: text.t(`range_${seriesRange}`),
      });

  const srLiveText =
    scrub.hoverAnnounceLive && crosshair
      ? [
          `${crosshair.timeText}: ${crosshair.rows.map((r) => `${r.label} ${r.formattedValue}`).join(", ")}`,
          crosshair.extraLine,
        ]
          .filter(Boolean)
          .join(". ")
      : "";

  const gradGainId = `mc-grad-gain-${svgUid}`;
  const gradCoolId = `mc-grad-cool-${svgUid}`;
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
      <div class="mc-plot-area">
        ${
          isNarrowPlot && crosshair
            ? _renderScrubDock(crosshair, scrub.hoverPinnedByTouch, text, () => scrub.clear())
            : nothing
        }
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
            aria-roledescription=${text.t("plot_roledescription")}
            aria-label=${ariaLabel}
            @pointerdown=${(ev: PointerEvent) =>
              scrub.handlePointerDown(ev, anchorPoints, startMs, endMs)}
            @pointermove=${(ev: PointerEvent) =>
              scrub.handlePointerMove(ev, anchorPoints, startMs, endMs)}
            @pointerup=${(ev: PointerEvent) => scrub.handlePointerUp(ev)}
            @pointerleave=${(ev: PointerEvent) => scrub.handlePointerLeave(ev)}
            @pointercancel=${() => scrub.clear()}
            @blur=${() => scrub.handleBlur()}
            @keydown=${(ev: KeyboardEvent) => scrub.handlePlotKeydown(ev, anchorPoints)}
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
                          id=${`mc-grad-area-${svgUid}-${s.key}`}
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
                      ? svg`<path d=${areaPath} fill=${`url(#mc-grad-area-${svgUid}-${s.key})`} stroke="none" />`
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
              !isNarrowPlot && crosshair && hoverXPct !== null
                ? _renderCrosshairTooltip(crosshair, hoverXPct)
                : nothing
            }
          </div>
          <span class="mv-sr-only" aria-live="polite" aria-atomic="true">${srLiveText}</span>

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

      ${renderLegend({
        meta,
        states,
        renderMetric,
        renderHumidityMode,
        seriesRange,
        activeSeries,
        hiddenSeries,
        displayUnit,
        threshold,
        thresholdActive,
        tempDelta,
        hasMinMax: Boolean(minMaxPath),
        text,
        onToggleSeries,
      })}
    </div>
  `;
}
