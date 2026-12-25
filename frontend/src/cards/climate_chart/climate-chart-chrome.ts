/**
 * Stateless header, unit switcher, metric tab live summary, and toolbar summary
 * templates for `custom:meltem-climate-chart-card`.
 */

import { html, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";

import {
  CLIMATE_CHART_CARD_I18N,
  type ClimateChartCardI18nKey,
} from "../../generated/i18n/climate_chart.ts";
import { COMMON_UI_I18N, type CommonUiI18nKey } from "../../generated/i18n/common.ts";
import { formatDecimal } from "../../shared/format.ts";
import type { ClimateHistoryMetaPayload, HassEntityState } from "../../types.ts";
import { renderCardHeader } from "../chrome.ts";
import { tCard } from "../shared.ts";
import {
  airflowDecimals,
  availableMetricsForMeta,
  type ChartSeriesDescriptor,
  type ClimateChartCardConfig,
  computeMultiSeriesBounds,
  findSeriesPeak,
  formatChartValue,
  formatSignedChartDelta,
  formatTooltipTime,
  type HumidityChartMode,
  isMultiRoomComparison,
  isStatisticsRange,
  type MeltemChartMetric,
  type MeltemChartRange,
  resolveLiveEntityValue,
  resolveMetricDisplayUnit,
  resolveSeriesLiveValue,
  seriesForMetric,
} from "./climate-chart-logic.ts";
import type { PlotGeometry } from "./climate-chart-plot.ts";

export const HOUSE_SELECTOR_VALUE = "__house__";

export interface ChartTextHelper {
  readonly lang: string;
  t(key: ClimateChartCardI18nKey, params?: Readonly<Record<string, string | number>>): string;
  common(key: CommonUiI18nKey, params?: Readonly<Record<string, string | number>>): string;
  metricTabLabel(metric: MeltemChartMetric): string;
  metricAriaLabel(metric: MeltemChartMetric): string;
  seriesLabel(descriptor: ChartSeriesDescriptor): string;
}

/** Build a lightweight localized lookup bound to `lang` for chart templates. */
export function createChartTextHelper(lang: string): ChartTextHelper {
  const t = (
    key: ClimateChartCardI18nKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tCard(CLIMATE_CHART_CARD_I18N, lang, key, params);
  const common = (
    key: CommonUiI18nKey,
    params?: Readonly<Record<string, string | number>>,
  ): string => tCard(COMMON_UI_I18N, lang, key, params);

  return {
    lang,
    t,
    common,
    metricTabLabel(metric: MeltemChartMetric): string {
      switch (metric) {
        case "airflow":
          return common("airflow");
        case "temp":
          return t("tab_temp");
        case "co2":
          return common("co2");
        case "voc":
          return common("voc");
        case "humidity":
          return common("humidity");
        case "hrv":
          return common("hrv");
        case "thermal":
          return t("tab_thermal");
      }
    },
    metricAriaLabel(metric: MeltemChartMetric): string {
      if (metric === "temp") return common("temperature");
      if (metric === "hrv") return t("series_hrv");
      return this.metricTabLabel(metric);
    },
    seriesLabel(s: ChartSeriesDescriptor): string {
      if (s.labelText) return s.labelText;
      if (s.labelKey) {
        return Object.hasOwn(COMMON_UI_I18N.en, s.labelKey)
          ? common(s.labelKey as CommonUiI18nKey)
          : t(s.labelKey as ClimateChartCardI18nKey);
      }
      return s.key;
    },
  };
}

/** Compute compact live summary string (plus optional screen-reader text) for a metric tab. */
export function computeTabLiveSummary(opts: {
  metric: MeltemChartMetric;
  meta: ClimateHistoryMetaPayload;
  states: Record<string, HassEntityState | undefined> | undefined;
  fallbackTempUnit?: string | null;
  humidityMode: HumidityChartMode;
  text: ChartTextHelper;
}): { text: string; srText?: string } {
  const { metric, meta, states, fallbackTempUnit, text } = opts;
  const lang = text.lang;
  const humMode: HumidityChartMode = metric === "humidity" ? opts.humidityMode : "rh";
  const unit = resolveMetricDisplayUnit(metric, meta, states, humMode, fallbackTempUnit);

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
      metric === "temp" || (metric === "humidity" && humMode === "abs")
        ? 1
        : metric === "airflow"
          ? airflowDecimals(unit)
          : metric === "thermal" && unit === "kW"
            ? 2
            : 0;
    return { text: `${formatDecimal(lo, loDecimals, lang)}–${hiFmt}` };
  }

  if (metric === "airflow") {
    const sup = resolveLiveEntityValue("supply_air_flow", states, meta, unit).value;
    const ext = resolveLiveEntityValue("extract_air_flow", states, meta, unit).value;
    if (sup !== null && ext !== null) {
      const supFmt = formatChartValue("airflow", sup, lang, unit);
      const extFmt = formatChartValue("airflow", ext, lang, unit);
      if (supFmt === extFmt) return { text: supFmt };
      const decimals = airflowDecimals(unit);
      const supStr = formatDecimal(sup, decimals, lang);
      const extStr = formatDecimal(ext, decimals, lang);
      return {
        text: `${supStr}\u00a0↑ / ${extStr}\u00a0↓\u00a0${unit}`,
        srText: `${text.common("supply")} ${supFmt}, ${text.common("extract")} ${extFmt}`,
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

export function renderUnitSwitcher(opts: {
  meta: ClimateHistoryMetaPayload;
  selectedTarget: string | null;
  isWideHeader: boolean;
  text: ChartTextHelper;
  onSelectTarget: (val: string) => void;
}): TemplateResult {
  const { meta, selectedTarget, isWideHeader, text, onSelectTarget } = opts;
  const currentVal =
    selectedTarget ?? (meta.scope === "house" ? HOUSE_SELECTOR_VALUE : (meta.unit_key ?? ""));
  const houseLabel = text.t("scope_house");

  if (isWideHeader && meta.available_units.length <= 4 && meta.found) {
    return html`
      <div
        class="mv-segmented mc-unit-pills"
        role="group"
        aria-label=${text.t("unit_selector_aria")}
      >
        <button
          type="button"
          class="mv-seg-btn ${currentVal === HOUSE_SELECTOR_VALUE ? "is-active" : ""}"
          aria-pressed=${currentVal === HOUSE_SELECTOR_VALUE ? "true" : "false"}
          @click=${() => onSelectTarget(HOUSE_SELECTOR_VALUE)}
        >
          <span class="mc-unit-pill-text">${houseLabel}</span>
        </button>
        ${meta.available_units.map(
          (u) => html`
            <button
              type="button"
              class="mv-seg-btn ${u.key === currentVal ? "is-active" : ""}"
              aria-pressed=${u.key === currentVal ? "true" : "false"}
              @click=${() => onSelectTarget(u.key)}
            >
              ${
                !u.available
                  ? html`<span class="mc-unit-offline-dot" aria-hidden="true"></span>`
                  : nothing
              }
              <span class="mc-unit-pill-text">${u.name}</span>
              ${
                !u.available
                  ? html`<span class="mv-sr-only"> (${text.t("unit_offline_suffix")})</span>`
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
      aria-label=${text.t("unit_selector_aria")}
      .value=${live(currentVal)}
      @change=${(ev: Event) => {
        const val = (ev.target as HTMLSelectElement | null)?.value;
        if (val) onSelectTarget(val);
      }}
    >
      ${
        !meta.found && !currentVal
          ? html`<option value="" disabled ?selected=${!currentVal}>—</option>`
          : nothing
      }
      <option value=${HOUSE_SELECTOR_VALUE} ?selected=${currentVal === HOUSE_SELECTOR_VALUE}>
        ${houseLabel}
      </option>
      ${meta.available_units.map(
        (u) => html`
          <option value=${u.key} ?selected=${u.key === currentVal}>
            ${u.available ? u.name : `${u.name} (${text.t("unit_offline_suffix")})`}
          </option>
        `,
      )}
    </select>
  `;
}

export function renderChartHeader(opts: {
  meta: ClimateHistoryMetaPayload;
  config: ClimateChartCardConfig;
  selectedTarget: string | null;
  isWideHeader: boolean;
  text: ChartTextHelper;
  onSelectTarget: (val: string) => void;
}): TemplateResult | typeof nothing {
  const { meta, config, selectedTarget, isWideHeader, text, onSelectTarget } = opts;
  if (config.show_header === false) return nothing;
  const showSelector = config.show_unit_selector === true && meta.available_units.length >= 2;
  const showProfileBadge = config.show_profile_badge !== false;
  const houseTitle =
    (meta.compare_units?.length ?? 0) > 0 ? text.t("title_house_compare") : text.t("title_house");
  // Keep the title stable when the unit switcher is visible so selecting Whole house never causes a header jump.
  const title = showSelector
    ? text.t("title")
    : meta.scope === "house"
      ? houseTitle
      : config.compact_title
        ? text.t("title_room_short")
        : `${meta.name}`;

  return renderCardHeader({
    icon: "mdi:chart-areaspline",
    title,
    trailing: html`
      <span class="mc-header-right">
        ${
          showSelector
            ? renderUnitSwitcher({ meta, selectedTarget, isWideHeader, text, onSelectTarget })
            : showProfileBadge && meta.profile_label
              ? html`<span class="mv-chip">${meta.profile_label}</span>`
              : nothing
        }
      </span>
    `,
  });
}

export function renderAirflowBalanceChip(opts: {
  meta: ClimateHistoryMetaPayload;
  states: Record<string, HassEntityState | undefined> | undefined;
  displayUnit: string;
  text: ChartTextHelper;
}): TemplateResult | typeof nothing {
  const { meta, states, displayUnit, text } = opts;
  const sup = resolveLiveEntityValue("supply_air_flow", states, meta, displayUnit).value;
  const ext = resolveLiveEntityValue("extract_air_flow", states, meta, displayUnit).value;
  const bal =
    sup !== null && ext !== null
      ? sup - ext
      : resolveLiveEntityValue("airflow_balance", states, meta, displayUnit).value;
  if (bal === null || !Number.isFinite(bal)) return nothing;
  if (Math.abs(bal) < 0.5) {
    return html`<span class="mv-chip is-compact is-ok">${text.common("balanced")}</span>`;
  }
  return html`
    <span class="mv-chip is-compact is-info">
      ${text.common("balance_delta", {
        delta: formatSignedChartDelta("airflow", bal, text.lang, displayUnit),
      })}
    </span>
  `;
}

export function renderSummaryText(opts: {
  meta: ClimateHistoryMetaPayload;
  states: Record<string, HassEntityState | undefined> | undefined;
  metric: MeltemChartMetric;
  seriesRange: MeltemChartRange;
  geom: PlotGeometry;
  seriesMatches: boolean;
  renderHumidityMode: HumidityChartMode;
  displayUnit: string;
  text: ChartTextHelper;
}): TemplateResult {
  const {
    meta,
    states,
    metric,
    seriesRange,
    geom,
    seriesMatches,
    renderHumidityMode,
    displayUnit,
    text,
  } = opts;
  const lang = text.lang;

  if (!seriesMatches || !geom.bounds) {
    return html`<span class="mc-span-text">${text.metricTabLabel(metric)}</span>`;
  }
  const avgSuffix =
    seriesRange === "30d"
      ? ` · ${text.t("tooltip_avg_daily")}`
      : seriesRange === "7d"
        ? ` · ${text.t("tooltip_avg_hourly")}`
        : "";

  if (isMultiRoomComparison(metric, meta)) {
    const spanText = text.t("window_span", {
      range: text.t(`range_${seriesRange}`),
      min: formatChartValue(metric, geom.bounds.min, lang, displayUnit, renderHumidityMode),
      max: formatChartValue(metric, geom.bounds.max, lang, displayUnit, renderHumidityMode),
    });
    return html`
      <div class="mc-summary-row">
        <span class="mc-span-text mc-span-strong">
          ${
            geom.visibleSeries.length === 1
              ? text.common("rooms_count_one")
              : text.common("rooms_count", { count: geom.visibleSeries.length })
          }
        </span>
        <span class="mc-span-text" aria-hidden="true">·</span>
        <span class="mc-span-text">${spanText}${avgSuffix}</span>
      </div>
    `;
  }

  if (metric === "temp") {
    const parts: TemplateResult[] = [];
    if (geom.tempDelta.avgDelta !== null) {
      const isCool = geom.tempDelta.avgDelta < -0.2;
      const deltaStr = formatSignedChartDelta("temp", geom.tempDelta.avgDelta, lang, displayUnit);
      parts.push(html`
        <span class="mc-span-text mc-span-strong">
          ${text.t(isCool ? "summary_temp_cooling" : "summary_temp_gain", { delta: deltaStr })}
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
          ${text.t("summary_room_span", {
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
            ${text.t("summary_outdoor_span", {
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

  if (metric === "airflow") {
    const spanText = text.t("window_span", {
      range: text.t(`range_${seriesRange}`),
      min: formatChartValue("airflow", geom.bounds.min, lang, displayUnit),
      max: formatChartValue("airflow", geom.bounds.max, lang, displayUnit),
    });
    const showInlineBalance = availableMetricsForMeta(meta).length > 1;
    return html`
      <div class="mc-summary-row">
        <span class="mc-span-text">${spanText}${avgSuffix}</span>
        ${
          showInlineBalance
            ? renderAirflowBalanceChip({ meta, states, displayUnit, text })
            : nothing
        }
      </div>
    `;
  }

  const baseSpan = text.t("window_span", {
    range: text.t(`range_${seriesRange}`),
    min: formatChartValue(metric, geom.bounds.min, lang, displayUnit, renderHumidityMode),
    max: formatChartValue(metric, geom.bounds.max, lang, displayUnit, renderHumidityMode),
  });

  let peakStr = "";
  if (
    !isStatisticsRange(seriesRange) &&
    (metric === "co2" || metric === "voc" || metric === "humidity") &&
    geom.visibleSeries.length > 0
  ) {
    const primaryPts = geom.effectiveMap[geom.visibleSeries[0].key] ?? [];
    const peak = findSeriesPeak(primaryPts);
    if (peak && peak.v > geom.bounds.min) {
      peakStr = text.t("summary_peak", {
        value: formatChartValue(metric, peak.v, lang, displayUnit, renderHumidityMode),
        time: formatTooltipTime(peak.t, seriesRange, lang, geom.endMs),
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
