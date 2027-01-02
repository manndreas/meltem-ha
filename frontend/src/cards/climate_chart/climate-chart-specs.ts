/**
 * Declarative `MetricViewSpec` registry for `custom:meltem-climate-chart-card`.
 *
 * Centralizes per-metric colors, icons, units, step modes, Y-domain rules,
 * overlay capabilities, and series descriptors so logic, chrome, plot, and card
 * modules share a single source of truth.
 */

import type { ClimateChartCardI18nKey } from "../../generated/i18n/climate_chart.ts";
import type { CommonUiI18nKey } from "../../generated/i18n/common.ts";

export type MeltemChartMetric = "airflow" | "temp" | "co2" | "voc" | "humidity" | "hrv" | "thermal";
export type HumidityChartMode = "rh" | "abs";
export type HouseTempMode = "summary" | "rooms";
export type HouseAirflowMode = "total" | "rooms";
export type MultiRoomDisplayMode = "band" | "all";
export type HouseAggregateKind =
  "house_room_avg" | "house_supply_avg" | "house_outdoor_avg" | "house_exhaust_avg";
export type MeltemChartRange = "6h" | "24h" | "7d" | "30d" | "365d";
export type ChartStepMode = "linear" | "step-after";

export type ChartSeriesLabelKey = ClimateChartCardI18nKey | CommonUiI18nKey;

export interface ChartSeriesDescriptor {
  readonly key: string;
  readonly labelKey?: ChartSeriesLabelKey;
  readonly labelText?: string;
  readonly entityId?: string;
  readonly unitKey?: string;
  readonly liveFallback?: number | null;
  readonly color: string;
  readonly dash?: string;
  readonly strokeWidth?: number;
  readonly areaFill?: boolean;
  /** Identifies synthesized whole-house aggregate/reference curves. */
  readonly aggregateKind?: HouseAggregateKind;
}

export interface YDomain {
  readonly min: number;
  readonly max: number;
  readonly ticks: readonly number[];
}

export type MetricStatsUnitKey = "temperature" | "volume_flow_rate" | "power";

export interface MetricViewSpec {
  readonly id: MeltemChartMetric;
  readonly color: string;
  readonly icon: string;
  readonly defaultUnit: (humidityMode?: HumidityChartMode) => string;
  readonly stepMode: (range: MeltemChartRange) => ChartStepMode;
  readonly supportsMultiRoomCompare: boolean;
  readonly zeroBaseline: boolean;
  readonly clampHundred: (humidityMode?: HumidityChartMode) => boolean;
  readonly minSpan: (unit: string, humidityMode?: HumidityChartMode) => number;
  readonly minTop?: (unit: string) => number;
  readonly emptyYDomain: (unit: string, humidityMode?: HumidityChartMode) => YDomain;
  readonly supportsStatusBands: boolean;
  readonly supportsDinRefs: boolean;
  readonly supportsThreshold: boolean;
  readonly supportsPeakSummary: boolean;
  readonly statsUnitKey?: MetricStatsUnitKey;
  readonly seriesDefs: readonly ChartSeriesDescriptor[];
  readonly altSeriesDefs?: readonly ChartSeriesDescriptor[];
}

/** Room count above which multi-room comparison defaults to band + focus mode. */
export const MULTI_ROOM_BAND_THRESHOLD = 6;

/** Maximum rooms focused simultaneously in band + focus mode. */
export const MAX_FOCUSED_ROOMS = 4;

/** Maximum series rows displayed in tooltips and narrow scrub docks before collapsing overflow. */
export const MAX_TOOLTIP_ROWS = 6;

/** Synthesized house-mean + room-envelope series key used in multi-room band + focus mode. */
export const ROOM_BAND_MEAN_KEY = "_multi_room_mean";

export const ALL_CHART_METRICS: readonly MeltemChartMetric[] = [
  "airflow",
  "temp",
  "co2",
  "voc",
  "humidity",
  "hrv",
  "thermal",
];

function _isFahrenheit(unit: string): boolean {
  const upper = unit.trim().toUpperCase();
  return upper === "°F" || upper === "F" || upper === "℉";
}

function _isKelvin(unit: string): boolean {
  return unit.trim().toUpperCase() === "K";
}

function _isCfm(unit: string): boolean {
  const trimmed = unit.trim();
  const upper = trimmed.toUpperCase();
  return trimmed === "ft³/min" || upper === "CFM" || upper === "FT³/MIN" || upper === "FT3/MIN";
}

function _isLitersPerSecond(unit: string): boolean {
  const trimmed = unit.trim();
  return trimmed === "L/s" || trimmed === "l/s";
}

const _ABS_HUMIDITY_SERIES_DEFS: readonly ChartSeriesDescriptor[] = [
  {
    key: "absolute_humidity_extract_air",
    labelKey: "series_abs_humidity_room",
    color: "var(--mc-color-supply, var(--mv-supply-color, #0288d1))",
  },
  {
    key: "absolute_humidity_supply_air",
    labelKey: "series_abs_humidity_supply",
    color: "var(--mc-color-outdoor, var(--mv-outdoor-color, #26a69a))",
    dash: "4 3",
  },
];

export const METRIC_VIEW_SPECS: Readonly<Record<MeltemChartMetric, MetricViewSpec>> = {
  airflow: {
    id: "airflow",
    color: "var(--mc-color-supply, var(--mv-supply-color, #0288d1))",
    icon: "mdi:weather-windy",
    defaultUnit: () => "m³/h",
    stepMode: (range) => (range === "6h" || range === "24h" ? "step-after" : "linear"),
    supportsMultiRoomCompare: false,
    zeroBaseline: true,
    clampHundred: () => false,
    minSpan: () => 0,
    minTop: (unit) => {
      if (_isCfm(unit)) return 25;
      if (_isLitersPerSecond(unit)) return 12;
      if (unit.trim() === "m³/min") return 1;
      return 40;
    },
    emptyYDomain: (unit) => {
      if (_isCfm(unit)) return { min: 0, max: 60, ticks: [0, 15, 30, 45, 60] };
      if (_isLitersPerSecond(unit)) return { min: 0, max: 30, ticks: [0, 10, 20, 30] };
      if (unit.trim() === "m³/min") return { min: 0, max: 2, ticks: [0, 0.5, 1, 1.5, 2] };
      return { min: 0, max: 100, ticks: [0, 25, 50, 75, 100] };
    },
    supportsStatusBands: true,
    supportsDinRefs: true,
    supportsThreshold: false,
    supportsPeakSummary: false,
    statsUnitKey: "volume_flow_rate",
    seriesDefs: [
      {
        key: "supply_air_flow",
        labelKey: "supply",
        color: "var(--mc-color-supply, var(--mv-supply-color, #0288d1))",
        strokeWidth: 2.6,
        areaFill: true,
      },
      {
        key: "extract_air_flow",
        labelKey: "extract",
        color: "var(--mc-color-extract, var(--mv-extract-color, #f57c00))",
        dash: "6 6",
        strokeWidth: 2.3,
      },
    ],
  },
  temp: {
    id: "temp",
    color: "var(--mc-color-extract, var(--mv-extract-color, #f57c00))",
    icon: "mdi:thermometer",
    defaultUnit: () => "°C",
    stepMode: () => "linear",
    supportsMultiRoomCompare: true,
    zeroBaseline: false,
    clampHundred: () => false,
    minSpan: (unit) => (_isFahrenheit(unit) ? 8 : 4),
    emptyYDomain: (unit) => {
      if (_isFahrenheit(unit)) return { min: 30, max: 80, ticks: [30, 40, 50, 60, 70, 80] };
      if (_isKelvin(unit)) return { min: 270, max: 300, ticks: [270, 280, 290, 300] };
      return { min: 0, max: 25, ticks: [0, 5, 10, 15, 20, 25] };
    },
    supportsStatusBands: false,
    supportsDinRefs: false,
    supportsThreshold: false,
    supportsPeakSummary: false,
    statsUnitKey: "temperature",
    seriesDefs: [
      {
        key: "extract_air_temperature",
        labelKey: "series_room_temp",
        color: "var(--mc-color-extract, var(--mv-extract-color, #f57c00))",
      },
      {
        key: "supply_air_temperature",
        labelKey: "supply",
        color: "var(--mc-color-supply, var(--mv-supply-color, #0288d1))",
      },
      {
        key: "outdoor_air_temperature",
        labelKey: "outdoor_air",
        color: "var(--mc-color-outdoor, var(--mv-outdoor-color, #26a69a))",
      },
      {
        key: "exhaust_temperature",
        labelKey: "exhaust",
        color: "var(--mc-color-exhaust, var(--mv-exhaust-color, #78909c))",
        dash: "4 3",
      },
    ],
  },
  co2: {
    id: "co2",
    color: "var(--mc-color-co2, var(--mv-co2-color, #8b5cf6))",
    icon: "mdi:molecule",
    defaultUnit: () => "ppm",
    stepMode: () => "linear",
    supportsMultiRoomCompare: true,
    zeroBaseline: false,
    clampHundred: () => false,
    minSpan: () => 300,
    emptyYDomain: () => ({ min: 400, max: 1200, ticks: [400, 600, 800, 1000, 1200] }),
    supportsStatusBands: false,
    supportsDinRefs: false,
    supportsThreshold: true,
    supportsPeakSummary: true,
    seriesDefs: [
      {
        key: "co2_extract_air",
        labelKey: "co2",
        color: "var(--mc-color-co2, var(--mv-co2-color, #8b5cf6))",
        areaFill: true,
      },
    ],
  },
  voc: {
    id: "voc",
    color: "var(--mc-color-voc, var(--mv-voc-color, #db2777))",
    icon: "mdi:air-purifier",
    defaultUnit: () => "ppm",
    stepMode: () => "linear",
    supportsMultiRoomCompare: true,
    zeroBaseline: false,
    clampHundred: () => false,
    minSpan: () => 200,
    emptyYDomain: () => ({ min: 0, max: 1000, ticks: [0, 250, 500, 750, 1000] }),
    supportsStatusBands: false,
    supportsDinRefs: false,
    supportsThreshold: false,
    supportsPeakSummary: true,
    seriesDefs: [
      {
        key: "voc_supply_air",
        labelKey: "series_voc_supply",
        color: "var(--mc-color-voc, var(--mv-voc-color, #db2777))",
        areaFill: true,
      },
      {
        key: "voc_extract_air",
        labelKey: "series_voc_extract",
        color: "var(--mc-color-co2, var(--mv-co2-color, #8b5cf6))",
        dash: "4 3",
      },
    ],
  },
  humidity: {
    id: "humidity",
    color: "var(--mc-color-supply, var(--mv-supply-color, #0288d1))",
    icon: "mdi:water-percent",
    defaultUnit: (humidityMode = "rh") => (humidityMode === "abs" ? "g/m³" : "%"),
    stepMode: () => "linear",
    supportsMultiRoomCompare: true,
    zeroBaseline: false,
    clampHundred: (humidityMode = "rh") => humidityMode !== "abs",
    minSpan: (_unit, humidityMode = "rh") => (humidityMode === "abs" ? 3 : 20),
    emptyYDomain: (_unit, humidityMode = "rh") =>
      humidityMode === "abs"
        ? { min: 0, max: 16, ticks: [0, 4, 8, 12, 16] }
        : { min: 30, max: 80, ticks: [30, 40, 50, 60, 70, 80] },
    supportsStatusBands: false,
    supportsDinRefs: false,
    supportsThreshold: true,
    supportsPeakSummary: true,
    seriesDefs: [
      {
        key: "humidity_extract_air",
        labelKey: "series_humidity_room",
        color: "var(--mc-color-supply, var(--mv-supply-color, #0288d1))",
      },
      {
        key: "humidity_supply_air",
        labelKey: "series_humidity_supply",
        color: "var(--mc-color-outdoor, var(--mv-outdoor-color, #26a69a))",
        dash: "4 3",
      },
    ],
    altSeriesDefs: _ABS_HUMIDITY_SERIES_DEFS,
  },
  hrv: {
    id: "hrv",
    color: "var(--mc-color-recovery, var(--mv-recovery-color, #10b981))",
    icon: "mdi:swap-horizontal-circle-outline",
    defaultUnit: () => "%",
    stepMode: () => "linear",
    supportsMultiRoomCompare: true,
    zeroBaseline: false,
    clampHundred: () => true,
    minSpan: () => 20,
    emptyYDomain: () => ({ min: 0, max: 100, ticks: [0, 25, 50, 75, 100] }),
    supportsStatusBands: false,
    supportsDinRefs: false,
    supportsThreshold: false,
    supportsPeakSummary: false,
    seriesDefs: [
      {
        key: "heat_recovery_efficiency",
        labelKey: "series_hrv",
        color: "var(--mc-color-recovery, var(--mv-recovery-color, #10b981))",
        areaFill: true,
      },
    ],
  },
  thermal: {
    id: "thermal",
    color: "var(--mc-color-recovery, var(--mv-recovery-color, #10b981))",
    icon: "mdi:fire",
    defaultUnit: () => "W",
    stepMode: () => "linear",
    supportsMultiRoomCompare: false,
    zeroBaseline: true,
    clampHundred: () => false,
    minSpan: () => 0,
    minTop: (unit) => (unit.trim().toLowerCase() === "kw" ? 0.5 : 50),
    emptyYDomain: (unit) =>
      unit.trim().toLowerCase() === "kw"
        ? { min: 0, max: 1, ticks: [0, 0.25, 0.5, 0.75, 1] }
        : { min: 0, max: 500, ticks: [0, 100, 200, 300, 400, 500] },
    supportsStatusBands: false,
    supportsDinRefs: false,
    supportsThreshold: false,
    supportsPeakSummary: false,
    statsUnitKey: "power",
    seriesDefs: [
      {
        key: "heat_recovery_power",
        labelKey: "recovered_heat",
        color: "var(--mc-color-recovery, var(--mv-recovery-color, #10b981))",
        areaFill: true,
      },
      {
        key: "heat_loss_power",
        labelKey: "heat_loss",
        color: "var(--mc-color-extract, var(--mv-extract-color, #f57c00))",
        dash: "6 4",
      },
    ],
  },
};

export function getMetricViewSpec(metric: MeltemChartMetric): MetricViewSpec {
  return METRIC_VIEW_SPECS[metric];
}
