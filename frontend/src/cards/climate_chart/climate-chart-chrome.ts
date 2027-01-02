/**
 * Stateless header, unit switcher, metric tab live summary, and toolbar summary
 * templates for `custom:meltem-climate-chart-card`.
 */

import { html, nothing, type TemplateResult } from "lit";
import { type ChildPart, Directive, directive } from "lit/directive.js";
import { live } from "lit/directives/live.js";

import {
  CLIMATE_CHART_CARD_I18N,
  type ClimateChartCardI18nKey,
} from "../../generated/i18n/climate_chart.ts";
import { COMMON_UI_I18N, type CommonUiI18nKey } from "../../generated/i18n/common.ts";
import { formatDecimal, ownGet, ownSet } from "../../shared/format.ts";
import type { ClimateHistoryMetaPayload, HassEntities } from "../../types.ts";
import { type IconBadgeTone, renderCardHeader } from "../chrome.ts";
import { tCard } from "../shared.ts";
import {
  airflowDecimals,
  availableMetricsForMeta,
  type ChartSeriesDescriptor,
  type ClimateChartCardConfig,
  computeMultiSeriesBounds,
  computeSeriesMean,
  excludedHouseTempUnits,
  findSeriesPeak,
  formatChartValue,
  formatCompactTempRange,
  formatSignedChartDelta,
  formatTooltipTime,
  HOUSE_EXHAUST_AVG_KEY,
  HOUSE_OUTDOOR_TEMP_KEY,
  HOUSE_TEMP_AVG_KEY,
  type HouseAirflowMode,
  type HumidityChartMode,
  hasHouseClimateCompareSensors,
  houseExhaustTempUnits,
  houseTempRoomUnits,
  isExhaustOnlyTempMeta,
  isHouseExhaustOnlyTempView,
  isHouseTemperatureView,
  isMultiRoomComparison,
  isStatisticsRange,
  liveHouseRoomTempSpread,
  type MeltemChartMetric,
  type MeltemChartRange,
  resolveLiveEntityValue,
  resolveMetricDisplayUnit,
  resolveSeriesLiveValue,
  type SeriesBounds,
  seriesForMetric,
  supportsAbsoluteHumidity,
  supportsRelativeHumidity,
} from "./climate-chart-logic.ts";
import type { PlotGeometry } from "./climate-chart-plot.ts";

export const HOUSE_SELECTOR_VALUE = "__house__";

export interface ChartTextHelper {
  readonly lang: string;
  t(key: ClimateChartCardI18nKey, params?: Readonly<Record<string, string | number>>): string;
  common(key: CommonUiI18nKey, params?: Readonly<Record<string, string | number>>): string;
  metricTabLabel(metric: MeltemChartMetric, meta?: ClimateHistoryMetaPayload | null): string;
  metricAriaLabel(metric: MeltemChartMetric, meta?: ClimateHistoryMetaPayload | null): string;
  seriesLabel(descriptor: ChartSeriesDescriptor): string;
}

export interface TabLiveSummaryOptions {
  readonly metric: MeltemChartMetric;
  readonly meta: ClimateHistoryMetaPayload;
  readonly states: HassEntities | undefined;
  readonly fallbackTempUnit?: string | null;
  readonly fallbackVolumeUnit?: string | null;
  readonly humidityMode: HumidityChartMode;
  readonly text: ChartTextHelper;
}

export interface TabLiveSummary {
  readonly text: string;
  readonly srText?: string;
}

export interface UnitSwitcherOptions {
  readonly meta: ClimateHistoryMetaPayload;
  readonly selectedTarget: string | null;
  readonly isWideHeader: boolean;
  readonly text: ChartTextHelper;
  readonly onSelectTarget: (val: string) => void;
}

export interface ChartHeaderOptions {
  readonly meta: ClimateHistoryMetaPayload;
  readonly config: ClimateChartCardConfig;
  readonly selectedTarget: string | null;
  readonly isWideHeader: boolean;
  readonly text: ChartTextHelper;
  readonly onSelectTarget: (val: string) => void;
}

export interface AirflowBalanceChipOptions {
  readonly meta: ClimateHistoryMetaPayload;
  readonly states: HassEntities | undefined;
  readonly displayUnit: string;
  readonly text: ChartTextHelper;
}

export interface SummaryTextOptions {
  readonly meta: ClimateHistoryMetaPayload;
  readonly states: HassEntities | undefined;
  readonly metric: MeltemChartMetric;
  readonly seriesRange: MeltemChartRange;
  readonly geom: PlotGeometry;
  readonly seriesMatches: boolean;
  readonly renderHumidityMode: HumidityChartMode;
  readonly renderHouseAirflowMode?: HouseAirflowMode;
  readonly displayUnit: string;
  readonly text: ChartTextHelper;
}

function _isCommonUiKey(key: string): key is CommonUiI18nKey {
  return Object.hasOwn(COMMON_UI_I18N.en, key);
}

function _isClimateChartKey(key: string): key is ClimateChartCardI18nKey {
  return Object.hasOwn(CLIMATE_CHART_CARD_I18N.en, key);
}

function _asFinite(value: number | null): number | null {
  return value !== null && Number.isFinite(value) ? value : null;
}

function _finiteLiveEntityValue(
  entityKey: string,
  states: HassEntities | undefined,
  meta: ClimateHistoryMetaPayload,
  displayUnit: string,
): number | null {
  return _asFinite(resolveLiveEntityValue(entityKey, states, meta, displayUnit).value);
}

function _firstFiniteLiveValue(
  entityKeys: readonly string[],
  states: HassEntities | undefined,
  meta: ClimateHistoryMetaPayload,
  displayUnit: string,
): number | null {
  for (const key of entityKeys) {
    const val = _finiteLiveEntityValue(key, states, meta, displayUnit);
    if (val !== null) return val;
  }
  return null;
}

function _resolveUnitLabel(
  unit: ClimateHistoryMetaPayload["available_units"][number],
  offlineSuffix: string,
): { readonly name: string; readonly fullLabel: string } {
  const name = unit.name.trim() || unit.key;
  const fullLabel = unit.available ? name : `${name} (${offlineSuffix})`;
  return { name, fullLabel };
}

function _selectEventValue(ev: Event): string {
  const target = ev.currentTarget ?? ev.target;
  if (target && "value" in target && typeof target.value === "string") {
    return target.value;
  }
  return "";
}

function _rangeAvgLabel(seriesRange: MeltemChartRange, text: ChartTextHelper): string {
  if (seriesRange === "30d" || seriesRange === "365d") return text.t("tooltip_avg_daily");
  if (seriesRange === "7d") return text.t("tooltip_avg_hourly");
  return "";
}

function _formatWindowSpan(
  metric: MeltemChartMetric,
  seriesRange: MeltemChartRange,
  bounds: SeriesBounds,
  displayUnit: string,
  humidityMode: HumidityChartMode,
  text: ChartTextHelper,
): string {
  return text.t("window_span", {
    range: text.t(`range_${seriesRange}`),
    min: formatChartValue(metric, bounds.min, text.lang, displayUnit, humidityMode),
    max: formatChartValue(metric, bounds.max, text.lang, displayUnit, humidityMode),
  });
}

function _renderSummaryDot(): TemplateResult {
  return html`<span class="mc-span-text mc-span-dot" aria-hidden="true">·</span>`;
}

/**
 * Synchronize `<select>.value` after all child `<option>` elements have been
 * committed so dynamic option additions, removals, or reorders on a dirty
 * `<select>` never desync the displayed selection.
 */
class _SyncSelectValueDirective extends Directive {
  render(_value: string): typeof nothing {
    return nothing;
  }

  override update(part: ChildPart, [value]: [string]): typeof nothing {
    const parent = part.parentNode;
    if ("value" in parent && parent.value !== value) {
      parent.value = value;
    }
    return this.render(value);
  }
}

const _syncSelectValue = directive(_SyncSelectValueDirective);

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

  const metricTabLabel = (
    metric: MeltemChartMetric,
    meta?: ClimateHistoryMetaPayload | null,
  ): string => {
    switch (metric) {
      case "airflow":
        return common("airflow");
      case "temp":
        return isExhaustOnlyTempMeta(meta ?? null) ? t("metric_exhaust_temp") : t("tab_temp");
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
  };

  const metricAriaLabel = (
    metric: MeltemChartMetric,
    meta?: ClimateHistoryMetaPayload | null,
  ): string => {
    if (metric === "temp") {
      return isExhaustOnlyTempMeta(meta ?? null) ? t("metric_exhaust_temp") : common("temperature");
    }
    if (metric === "hrv") return t("series_hrv");
    return metricTabLabel(metric, meta);
  };

  const seriesLabel = (descriptor: ChartSeriesDescriptor): string => {
    const labelText = descriptor.labelText?.trim();
    if (labelText) return labelText;
    const labelKey = descriptor.labelKey;
    if (labelKey) {
      if (_isCommonUiKey(labelKey)) return common(labelKey);
      if (_isClimateChartKey(labelKey)) return t(labelKey);
    }
    return descriptor.key;
  };

  return {
    lang,
    t,
    common,
    metricTabLabel,
    metricAriaLabel,
    seriesLabel,
  };
}

/** Compute compact live summary string (plus optional screen-reader text) for a metric tab. */
export function computeTabLiveSummary(opts: TabLiveSummaryOptions): TabLiveSummary {
  const { metric, meta, states, fallbackTempUnit, fallbackVolumeUnit, text } = opts;
  const lang = text.lang;
  const humMode: HumidityChartMode =
    metric === "humidity" &&
    supportsAbsoluteHumidity(meta) &&
    (opts.humidityMode === "abs" || !supportsRelativeHumidity(meta))
      ? "abs"
      : "rh";
  const unit = resolveMetricDisplayUnit(
    metric,
    meta,
    states,
    humMode,
    fallbackTempUnit,
    "total",
    fallbackVolumeUnit,
  );

  if (isHouseTemperatureView(metric, meta)) {
    if (houseTempRoomUnits(meta).length > 0 || houseExhaustTempUnits(meta).length > 0) {
      const spread = liveHouseRoomTempSpread(meta, states, unit);
      if (!spread) return { text: "—" };
      if (spread.count === 1) {
        return { text: formatChartValue("temp", spread.max, lang, unit) };
      }
      return { text: formatCompactTempRange(spread.min, spread.max, lang, unit, true) };
    }
    for (const s of seriesForMetric("temp", meta, humMode)) {
      const val = _asFinite(resolveSeriesLiveValue(s, states, meta, "temp", unit).value);
      if (val !== null) {
        return { text: formatChartValue("temp", val, lang, unit) };
      }
    }
    return { text: "—" };
  }

  if (isMultiRoomComparison(metric, meta)) {
    const defs = seriesForMetric(metric, meta, humMode);
    let count = 0;
    let lo = Number.POSITIVE_INFINITY;
    let hi = Number.NEGATIVE_INFINITY;
    for (const s of defs) {
      const val = _asFinite(resolveSeriesLiveValue(s, states, meta, metric, unit).value);
      if (val !== null) {
        count += 1;
        if (val < lo) lo = val;
        if (val > hi) hi = val;
      }
    }
    if (count === 0) return { text: "—" };
    const loFmt = formatChartValue(metric, lo, lang, unit, humMode);
    const hiFmt = formatChartValue(metric, hi, lang, unit, humMode);
    if (count === 1 || Math.abs(hi - lo) < 0.05 || loFmt === hiFmt) {
      return { text: hiFmt };
    }
    const loDecimals =
      metric === "temp" || (metric === "humidity" && (humMode === "abs" || unit === "g/m³"))
        ? 1
        : 0;
    const sep = hiFmt.startsWith("−") ? " – " : "–";
    return { text: `${formatDecimal(lo, loDecimals, lang)}${sep}${hiFmt}` };
  }

  switch (metric) {
    case "airflow": {
      const sup = _finiteLiveEntityValue("supply_air_flow", states, meta, unit);
      const ext = _finiteLiveEntityValue("extract_air_flow", states, meta, unit);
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
      return { text: formatChartValue("airflow", sup ?? ext, lang, unit) };
    }
    case "temp":
      return {
        text: formatChartValue(
          "temp",
          _firstFiniteLiveValue(
            [
              "extract_air_temperature",
              "supply_air_temperature",
              "exhaust_temperature",
              "outdoor_air_temperature",
            ],
            states,
            meta,
            unit,
          ),
          lang,
          unit,
        ),
      };
    case "co2":
      return {
        text: formatChartValue(
          "co2",
          _finiteLiveEntityValue("co2_extract_air", states, meta, unit),
          lang,
          unit,
        ),
      };
    case "voc":
      return {
        text: formatChartValue(
          "voc",
          _firstFiniteLiveValue(["voc_supply_air", "voc_extract_air"], states, meta, unit),
          lang,
          unit,
        ),
      };
    case "humidity":
      return {
        text: formatChartValue(
          "humidity",
          _firstFiniteLiveValue(
            humMode === "abs"
              ? ["absolute_humidity_extract_air", "absolute_humidity_supply_air"]
              : ["humidity_extract_air", "humidity_supply_air"],
            states,
            meta,
            unit,
          ),
          lang,
          unit,
          humMode,
        ),
      };
    case "thermal":
      return {
        text: formatChartValue(
          "thermal",
          _firstFiniteLiveValue(["heat_recovery_power", "heat_loss_power"], states, meta, unit),
          lang,
          unit,
        ),
      };
    case "hrv":
      return {
        text: formatChartValue(
          "hrv",
          _finiteLiveEntityValue("heat_recovery_efficiency", states, meta, unit),
          lang,
          unit,
        ),
      };
  }
}

export function renderUnitSwitcher(opts: UnitSwitcherOptions): TemplateResult {
  const { meta, selectedTarget, isWideHeader, text, onSelectTarget } = opts;
  const currentVal =
    selectedTarget?.trim() ||
    (meta.scope === "house" ? HOUSE_SELECTOR_VALUE : (meta.unit_key?.trim() ?? ""));
  const houseLabel = text.t("scope_house");
  const offlineSuffix = text.t("unit_offline_suffix");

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
          title=${houseLabel}
          @click=${() => onSelectTarget(HOUSE_SELECTOR_VALUE)}
        >
          <span class="mc-unit-pill-text">${houseLabel}</span>
        </button>
        ${meta.available_units.map((u) => {
          const { name, fullLabel } = _resolveUnitLabel(u, offlineSuffix);
          const active = u.key === currentVal;
          return html`
            <button
              type="button"
              class="mv-seg-btn ${active ? "is-active" : ""}"
              aria-pressed=${active ? "true" : "false"}
              title=${fullLabel || nothing}
              @click=${() => onSelectTarget(u.key)}
            >
              ${
                !u.available
                  ? html`<span class="mc-unit-offline-dot" aria-hidden="true"></span>`
                  : nothing
              }
              <span class="mc-unit-pill-text">${name}</span>
              ${!u.available ? html`<span class="mv-sr-only"> (${offlineSuffix})</span>` : nothing}
            </button>
          `;
        })}
      </div>
    `;
  }

  const hasMatchingOption =
    currentVal === HOUSE_SELECTOR_VALUE || meta.available_units.some((u) => u.key === currentVal);
  const selectVal = hasMatchingOption ? currentVal : "";

  return html`
    <select
      class="mv-select mc-unit-select"
      aria-label=${text.t("unit_selector_aria")}
      .value=${live(selectVal)}
      @change=${(ev: Event) => {
        const val = _selectEventValue(ev);
        if (val) onSelectTarget(val);
      }}
    >
      ${
        !hasMatchingOption
          ? html`<option value="" disabled ?selected=${true} .selected=${live(true)}>—</option>`
          : nothing
      }
      <option
        value=${HOUSE_SELECTOR_VALUE}
        ?selected=${selectVal === HOUSE_SELECTOR_VALUE}
        .selected=${live(selectVal === HOUSE_SELECTOR_VALUE)}
      >
        ${houseLabel}
      </option>
      ${meta.available_units.map((u) => {
        const { fullLabel } = _resolveUnitLabel(u, offlineSuffix);
        const selected = u.key === selectVal;
        return html`
          <option value=${u.key} ?selected=${selected} .selected=${live(selected)}>
            ${fullLabel}
          </option>
        `;
      })}
      ${_syncSelectValue(selectVal)}
    </select>
  `;
}

export function renderChartHeader(opts: ChartHeaderOptions): TemplateResult | typeof nothing {
  const { meta, config, selectedTarget, isWideHeader, text, onSelectTarget } = opts;
  if (config.show_header === false) return nothing;
  const showSelector = config.show_unit_selector === true && meta.available_units.length >= 2;
  const showProfileBadge = config.show_profile_badge === true;
  const profileLabel = meta.profile_label.trim();
  const houseTitle = hasHouseClimateCompareSensors(meta)
    ? text.t("title_house_compare")
    : text.t("title_house");
  // Keep the title stable when the unit switcher is visible so selecting Whole house never causes a header jump.
  const title = showSelector
    ? text.t("title")
    : meta.scope === "house"
      ? houseTitle
      : config.compact_title
        ? text.t("title_room_short")
        : meta.name.trim() || text.t("title");

  const trailingContent = showSelector
    ? renderUnitSwitcher({ meta, selectedTarget, isWideHeader, text, onSelectTarget })
    : showProfileBadge && profileLabel
      ? html`<span class="mv-chip">${profileLabel}</span>`
      : null;

  const gatewayOffline = meta.gateway_connected === false;
  const effectiveAvailable = meta.available && !gatewayOffline;
  const isInitializing = !meta.available && meta.initializing === true && !gatewayOffline;
  const offlineChip =
    meta.found && !effectiveAvailable
      ? gatewayOffline
        ? html`
            <span class="mv-chip is-compact is-muted" title=${text.t("alert_gateway_offline")}>
              <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
              <span>${text.common("gateway_offline")}</span>
            </span>
          `
        : isInitializing
          ? html`
              <span class="mv-chip is-compact is-muted" title=${text.t("alert_initializing")}>
                <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                <span>${text.common("initializing")}</span>
              </span>
            `
          : html`
              <span
                class="mv-chip is-compact is-warn"
                title=${text.t(
                  meta.scope === "house" ? "alert_house_unavailable" : "alert_unit_unavailable",
                )}
              >
                <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
                <span>${text.t("live_paused")}</span>
              </span>
            `
      : null;

  const badgeTone: IconBadgeTone = !meta.found
    ? "off"
    : effectiveAvailable
      ? "primary"
      : gatewayOffline || isInitializing
        ? "off"
        : "warn";

  return renderCardHeader({
    icon: "mdi:chart-areaspline",
    badgeTone,
    title,
    heading: true,
    trailing:
      trailingContent || offlineChip
        ? html`<div class="mc-header-right">${offlineChip ?? nothing}${trailingContent ?? nothing}</div>`
        : nothing,
  });
}

export function renderAirflowBalanceChip(
  opts: AirflowBalanceChipOptions,
): TemplateResult | typeof nothing {
  const { meta, states, displayUnit, text } = opts;
  const supRes = resolveLiveEntityValue("supply_air_flow", states, meta, displayUnit);
  const extRes = resolveLiveEntityValue("extract_air_flow", states, meta, displayUnit);
  if (supRes.unavailable || extRes.unavailable) return nothing;
  const sup = _asFinite(supRes.value);
  const ext = _asFinite(extRes.value);
  const bal =
    sup !== null && ext !== null
      ? sup - ext
      : _finiteLiveEntityValue("airflow_balance", states, meta, displayUnit);
  if (bal === null || !Number.isFinite(bal)) return nothing;
  const delta = formatSignedChartDelta("airflow", bal, text.lang, displayUnit);
  if (!delta.startsWith("+") && !delta.startsWith("−")) {
    return html`<span class="mv-chip is-compact is-ok">${text.common("balanced")}</span>`;
  }
  return html`
    <span class="mv-chip is-compact is-info">
      ${text.common("balance_delta", { delta })}
    </span>
  `;
}

export function renderSummaryText(opts: SummaryTextOptions): TemplateResult {
  const {
    meta,
    states,
    metric,
    seriesRange,
    geom,
    seriesMatches,
    renderHumidityMode,
    renderHouseAirflowMode = "total",
    displayUnit,
    text,
  } = opts;
  const lang = text.lang;

  if (
    !seriesMatches ||
    !geom.bounds ||
    !Number.isFinite(geom.bounds.min) ||
    !Number.isFinite(geom.bounds.max)
  ) {
    return html`<span class="mc-span-text">${text.metricTabLabel(metric, meta)}</span>`;
  }
  const avgLabel = _rangeAvgLabel(seriesRange, text);
  const avgSuffix = avgLabel ? ` · ${avgLabel}` : "";
  const formatPrimaryMean = (seriesKey: string | undefined): string => {
    if (!seriesKey) return "";
    const pts = ownGet(geom.effectiveMap, seriesKey) ?? [];
    const mean = computeSeriesMean(pts, geom.stepMode, geom.endMs);
    if (mean === null || !Number.isFinite(mean)) return "";
    return text.t("summary_avg", {
      value: formatChartValue(metric, mean, lang, displayUnit, renderHumidityMode),
    });
  };

  if (isHouseTemperatureView(metric, meta)) {
    const visibleKeys = new Set(geom.visibleSeries.map((s) => s.key));
    const exhaustOnly = isHouseExhaustOnlyTempView(meta);
    const avgKey = exhaustOnly ? HOUSE_EXHAUST_AVG_KEY : HOUSE_TEMP_AVG_KEY;
    const tempUnits = exhaustOnly ? houseExhaustTempUnits(meta) : houseTempRoomUnits(meta);
    const hasAvg = visibleKeys.has(avgKey);
    const visibleRoomSeries = geom.visibleSeries.filter((s) => s.key.startsWith("room_"));
    const roomCount = geom.isMultiRoomBandActive
      ? geom.bandRoomCount
      : hasAvg
        ? tempUnits.length
        : visibleRoomSeries.length;
    const excluded = excludedHouseTempUnits(meta);
    const excludedTip =
      excluded.length > 0
        ? html`
            <mv-tooltip
              text=${text.t(exhaustOnly ? "no_exhaust_sensor_hint" : "no_temp_sensor_hint", {
                units: excluded.map((u) => u.name.trim() || u.key).join(", "),
              })}
              label=${text.t(
                exhaustOnly ? "no_exhaust_sensor_tooltip_aria" : "no_temp_sensor_tooltip_aria",
              )}
            ></mv-tooltip>
          `
        : nothing;
    const parts: TemplateResult[] = [];

    if (roomCount > 0) {
      parts.push(html`
        <span class="mc-room-count-wrap">
          <span class="mc-span-text mc-span-strong">
            ${
              roomCount === 1
                ? text.common("rooms_count_one")
                : text.common("rooms_count", { count: roomCount })
            }
          </span>
          ${excludedTip}
        </span>
      `);
    }

    let indoorBounds: SeriesBounds | null = null;
    if (hasAvg) {
      indoorBounds = computeMultiSeriesBounds(
        { avg: ownGet(geom.effectiveMap, avgKey) ?? [] },
        true,
      );
      const meanText = formatPrimaryMean(avgKey);
      if (meanText) {
        parts.push(html`<span class="mc-span-text"><bdi>${meanText}</bdi></span>`);
      }
    } else if (visibleRoomSeries.length > 0) {
      const roomMap: Record<string, readonly (typeof geom.effectiveMap)[string][number][]> = {};
      for (const s of visibleRoomSeries) {
        ownSet(roomMap, s.key, ownGet(geom.effectiveMap, s.key) ?? []);
      }
      indoorBounds = computeMultiSeriesBounds(roomMap, false);
      if (visibleRoomSeries.length === 1) {
        const meanText = formatPrimaryMean(visibleRoomSeries[0].key);
        if (meanText) {
          parts.push(html`<span class="mc-span-text"><bdi>${meanText}</bdi></span>`);
        }
      }
    }
    if (indoorBounds) {
      parts.push(html`
        <span class="mc-span-text">
          <bdi dir="ltr">
            ${formatCompactTempRange(indoorBounds.min, indoorBounds.max, lang, displayUnit, true)}
          </bdi>
        </span>
      `);
    }

    if (visibleKeys.has(HOUSE_OUTDOOR_TEMP_KEY)) {
      const outBounds = computeMultiSeriesBounds(
        { out: ownGet(geom.effectiveMap, HOUSE_OUTDOOR_TEMP_KEY) ?? [] },
        false,
      );
      if (outBounds) {
        parts.push(html`
          <span class="mc-span-text">
            ${text.common("outdoor_temp_chip", {
              temp: formatCompactTempRange(outBounds.min, outBounds.max, lang, displayUnit, true),
            })}
          </span>
        `);
      }
    }

    if (parts.length > 0) {
      if (avgLabel) {
        parts.push(html`<span class="mc-span-text">${avgLabel}</span>`);
      }
      return html`
        <div class="mc-summary-row">
          ${parts.map(
            (part, idx) => html`
              ${idx > 0 ? _renderSummaryDot() : nothing}
              ${part}
            `,
          )}
          ${roomCount === 0 ? excludedTip : nothing}
        </div>
      `;
    }
    return html`
      <div class="mc-summary-row">
        <span class="mc-span-text">
          ${_formatWindowSpan(metric, seriesRange, geom.bounds, displayUnit, renderHumidityMode, text)}${avgSuffix}
        </span>
        ${excludedTip}
      </div>
    `;
  }

  if (isMultiRoomComparison(metric, meta, renderHouseAirflowMode)) {
    const spanText = _formatWindowSpan(
      metric,
      seriesRange,
      geom.bounds,
      displayUnit,
      renderHumidityMode,
      text,
    );
    const roomCount = geom.isMultiRoomBandActive ? geom.bandRoomCount : geom.visibleSeries.length;
    return html`
      <div class="mc-summary-row">
        <span class="mc-span-text mc-span-strong">
          ${
            roomCount === 1
              ? text.common("rooms_count_one")
              : text.common("rooms_count", { count: roomCount })
          }
        </span>
        ${_renderSummaryDot()}
        <span class="mc-span-text">${spanText}${avgSuffix}</span>
      </div>
    `;
  }

  if (metric === "temp") {
    const parts: TemplateResult[] = [];
    const avgDelta = geom.tempDelta.avgDelta;
    if (avgDelta !== null && Number.isFinite(avgDelta)) {
      const isCool = avgDelta < -0.2;
      const deltaStr = formatSignedChartDelta("temp", avgDelta, lang, displayUnit);
      parts.push(html`
        <span class="mc-span-text mc-span-strong">
          ${text.t(isCool ? "summary_temp_cooling" : "summary_temp_gain", { delta: deltaStr })}
        </span>
      `);
    }
    const visibleKeys = new Set(geom.visibleSeries.map((s) => s.key));
    const roomBounds = visibleKeys.has("extract_air_temperature")
      ? computeMultiSeriesBounds({ r: geom.effectiveMap.extract_air_temperature ?? [] }, false)
      : null;
    const exhaustBounds =
      !roomBounds && visibleKeys.has("exhaust_temperature")
        ? computeMultiSeriesBounds({ e: geom.effectiveMap.exhaust_temperature ?? [] }, false)
        : null;
    if (roomBounds) {
      const meanText = formatPrimaryMean("extract_air_temperature");
      if (meanText) {
        parts.push(html`<span class="mc-span-text"><bdi>${meanText}</bdi></span>`);
      }
      parts.push(html`
        <span class="mc-span-text">
          ${text.t("summary_room_span", {
            min: formatChartValue("temp", roomBounds.min, lang, displayUnit),
            max: formatChartValue("temp", roomBounds.max, lang, displayUnit),
          })}
        </span>
      `);
    } else if (exhaustBounds) {
      const meanText = formatPrimaryMean("exhaust_temperature");
      if (meanText) {
        parts.push(html`<span class="mc-span-text"><bdi>${meanText}</bdi></span>`);
      }
      parts.push(html`
        <span class="mc-span-text">
          ${text.t("summary_exhaust_span", {
            min: formatChartValue("temp", exhaustBounds.min, lang, displayUnit),
            max: formatChartValue("temp", exhaustBounds.max, lang, displayUnit),
          })}
        </span>
      `);
    }
    if (visibleKeys.has("outdoor_air_temperature") && (!roomBounds || exhaustBounds)) {
      const outBounds = computeMultiSeriesBounds(
        { o: geom.effectiveMap.outdoor_air_temperature ?? [] },
        false,
      );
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
      if (avgLabel) {
        parts.push(html`<span class="mc-span-text">${avgLabel}</span>`);
      }
      return html`
        <div class="mc-summary-row">
          ${parts.map(
            (part, idx) => html`
              ${idx > 0 ? _renderSummaryDot() : nothing}
              ${part}
            `,
          )}
        </div>
      `;
    }
  }

  if (metric === "airflow") {
    const spanText = _formatWindowSpan(
      "airflow",
      seriesRange,
      geom.bounds,
      displayUnit,
      renderHumidityMode,
      text,
    );
    const meanText = formatPrimaryMean(geom.visibleSeries[0]?.key);
    const showInlineBalance = availableMetricsForMeta(meta).length > 1;
    return html`
      <div class="mc-summary-row">
        ${meanText ? html`<span class="mc-span-text mc-span-strong"><bdi>${meanText}</bdi></span>${_renderSummaryDot()}` : nothing}
        <span class="mc-span-text">${spanText}${avgSuffix}</span>
        ${
          showInlineBalance
            ? renderAirflowBalanceChip({ meta, states, displayUnit, text })
            : nothing
        }
      </div>
    `;
  }

  const baseSpan = _formatWindowSpan(
    metric,
    seriesRange,
    geom.bounds,
    displayUnit,
    renderHumidityMode,
    text,
  );
  const meanText = formatPrimaryMean(geom.visibleSeries[0]?.key);

  let peakStr = "";
  if (
    !isStatisticsRange(seriesRange) &&
    (metric === "co2" || metric === "voc" || metric === "humidity") &&
    geom.visibleSeries.length > 0
  ) {
    const primaryPts = ownGet(geom.effectiveMap, geom.visibleSeries[0].key) ?? [];
    const peak = findSeriesPeak(primaryPts);
    if (peak && Number.isFinite(peak.t) && peak.v > geom.bounds.min) {
      const peakFmt = formatChartValue(metric, peak.v, lang, displayUnit, renderHumidityMode);
      const minFmt = formatChartValue(
        metric,
        geom.bounds.min,
        lang,
        displayUnit,
        renderHumidityMode,
      );
      if (peakFmt !== minFmt) {
        peakStr = text.t("summary_peak", {
          value: peakFmt,
          time: formatTooltipTime(peak.t, seriesRange, lang, geom.endMs, geom.timeZone),
        });
      }
    }
  }

  return html`
    <div class="mc-summary-row">
      ${meanText ? html`<span class="mc-span-text mc-span-strong"><bdi>${meanText}</bdi></span>${_renderSummaryDot()}` : nothing}
      <span class="mc-span-text">${baseSpan}${avgSuffix}</span>
      ${peakStr ? html`${_renderSummaryDot()}<span class="mc-span-text">${peakStr}</span>` : nothing}
    </div>
  `;
}
