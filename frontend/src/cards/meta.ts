/**
 * Lit-free static metadata for Meltem Modbus Lovelace cards.
 *
 * Single source of truth shared by the eager lazy shells (`lazy_wrappers.ts`)
 * and each card class's `getStubConfig()` / `getConfigForm()`. Cards are added
 * here as they ship in Phases 2–5.
 */

import { isGermanLang } from "../shared/format.ts";
import type { CustomCardRegistration } from "../types.ts";

function _detectEditorLang(): string {
  if (typeof document !== "undefined") {
    const haEl = document.querySelector("home-assistant") as {
      hass?: { locale?: { language?: string }; language?: string };
    } | null;
    const haLang = haEl?.hass?.locale?.language || haEl?.hass?.language;
    if (haLang) return haLang;
    if (document.documentElement?.lang) return document.documentElement.lang;
  }
  if (typeof navigator !== "undefined" && navigator.language) {
    return navigator.language;
  }
  return "en";
}

function _isEditorGerman(): boolean {
  return isGermanLang(_detectEditorLang());
}

function _localizedLabel(
  name: string,
  en: Readonly<Record<string, string>>,
  de: Readonly<Record<string, string>>,
): string {
  const table = _isEditorGerman() ? de : en;
  return table[name] ?? name;
}

const _UNIT_DEVICE_SELECTOR = {
  device: {
    filter: { integration: "meltem_ventilation" },
    entity: { integration: "meltem_ventilation", domain: "fan" },
  },
};

export interface CardMeta {
  tagName: string;
  card: CustomCardRegistration;
  stubConfig: () => Record<string, unknown>;
  configForm?: () => Record<string, unknown>;
  cardSize: number;
  gridOptions: Record<string, unknown>;
}

export const CARD_METAS: readonly CardMeta[] = [
  {
    tagName: "meltem-room-card",
    card: {
      type: "meltem-room-card",
      name: "Meltem Room Ventilation",
      description:
        "Native m³/h airflow control (coupled or split), quick modes, intensive override, sensor control, write-confirmation status, and air-quality KPIs for one Meltem M-WRG unit.",
      preview: true,
      documentationURL: "https://github.com/manndreas/meltem-ha/blob/main/docs/DASHBOARD.md",
    },
    stubConfig: () => ({
      type: "custom:meltem-room-card",
      layout: "full",
      show_header: true,
      show_profile_badge: true,
      kpi_mode: "all",
    }),
    configForm: () => ({
      schema: [
        { name: "unit", selector: _UNIT_DEVICE_SELECTOR },
        { name: "entity", selector: { entity: { integration: "meltem_ventilation" } } },
        {
          name: "layout",
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "full", label: _isEditorGerman() ? "Vollständig" : "Full" },
                { value: "compact", label: _isEditorGerman() ? "Kompakt" : "Compact" },
                { value: "tile", label: _isEditorGerman() ? "Kachel" : "Tile" },
              ],
            },
          },
        },
        { name: "show_header", selector: { boolean: {} } },
        { name: "show_profile_badge", selector: { boolean: {} } },
        {
          name: "kpi_mode",
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "all", label: _isEditorGerman() ? "Alle Werte" : "All KPIs" },
                {
                  value: "overview",
                  label: _isEditorGerman()
                    ? "Übersicht (Raum, Feuchte, CO₂/VOC)"
                    : "Overview (Room, humidity, CO₂/VOC)",
                },
                {
                  value: "air_quality",
                  label: _isEditorGerman()
                    ? "Nur Luftqualität (CO₂/VOC)"
                    : "Air quality only (CO₂/VOC)",
                },
                { value: "none", label: _isEditorGerman() ? "Ausgeblendet" : "Hidden" },
              ],
            },
          },
        },
        { name: "navigation_path", selector: { text: {} } },
      ],
      computeLabel: (schema: { name: string }) =>
        _localizedLabel(
          schema.name,
          {
            unit: "Ventilation unit (optional)",
            entity: "Unit entity (optional)",
            layout: "Card layout",
            show_header: "Show card header",
            show_profile_badge: "Show unit profile badge",
            kpi_mode: "Air-quality & thermal KPIs",
            navigation_path: "Detail view path (optional)",
          },
          {
            unit: "Lüftungsgerät (optional)",
            entity: "Geräte-Entität (optional)",
            layout: "Karten-Layout",
            show_header: "Kartenkopf anzeigen",
            show_profile_badge: "Geräteprofil-Badge anzeigen",
            kpi_mode: "Luftqualitäts- & Temperaturwerte",
            navigation_path: "Pfad zur Detailansicht (optional)",
          },
        ),
    }),
    cardSize: 4,
    gridOptions: { columns: "full", rows: "auto" },
  },
  {
    tagName: "meltem-house-control-card",
    card: {
      type: "meltem-house-control-card",
      name: "Meltem Whole-House Control",
      description:
        "House-wide airflow balance gauge, total supply/extract flows, optional heat recovery summary, active cross-ventilation banner, house alerts, and all-unit presets.",
      preview: true,
      documentationURL: "https://github.com/manndreas/meltem-ha/blob/main/docs/DASHBOARD.md",
    },
    stubConfig: () => ({
      type: "custom:meltem-house-control-card",
      show_header: true,
    }),
    configForm: () => ({
      schema: [
        { name: "show_header", selector: { boolean: {} } },
        { name: "cross_ventilation_path", selector: { text: {} } },
        { name: "room_navigation_enabled", selector: { boolean: {} } },
      ],
      computeLabel: (schema: { name: string }) =>
        _localizedLabel(
          schema.name,
          {
            show_header: "Show card header",
            cross_ventilation_path: "Cross-ventilation view path (optional)",
            room_navigation_enabled: "Enable room subview links on alerts",
          },
          {
            show_header: "Kartenkopf anzeigen",
            cross_ventilation_path: "Pfad zur Querlüftungs-Ansicht (optional)",
            room_navigation_enabled: "Raum-Detailansichts-Links bei Hinweisen aktivieren",
          },
        ),
    }),
    cardSize: 3,
    gridOptions: { columns: "full", rows: "auto" },
  },
  {
    tagName: "meltem-cross-ventilation-card",
    card: {
      type: "meltem-cross-ventilation-card",
      name: "Meltem Cross-Ventilation Studio",
      description:
        "Interactive supply/neutral/extract room assignment with real-time frost-protection guards, live airflow distribution preview, direction swap, scene presets, and one-tap balanced return.",
      preview: true,
      documentationURL: "https://github.com/manndreas/meltem-ha/blob/main/docs/DASHBOARD.md",
    },
    stubConfig: () => ({
      type: "custom:meltem-cross-ventilation-card",
      show_header: true,
      default_airflow: 30,
      default_balance_airflow: true,
    }),
    configForm: () => ({
      schema: [
        { name: "show_header", selector: { boolean: {} } },
        {
          name: "default_airflow",
          selector: { number: { min: 1, max: 100, step: 1, unit_of_measurement: "m³/h" } },
        },
        { name: "default_balance_airflow", selector: { boolean: {} } },
      ],
      computeLabel: (schema: { name: string }) =>
        _localizedLabel(
          schema.name,
          {
            show_header: "Show card header",
            default_airflow: "Default airflow per unit (m³/h)",
            default_balance_airflow: "Auto-balance total flow by default",
          },
          {
            show_header: "Kartenkopf anzeigen",
            default_airflow: "Standard-Volumenstrom pro Gerät (m³/h)",
            default_balance_airflow: "Gesamtvolumen standardmäßig ausgleichen",
          },
        ),
    }),
    cardSize: 5,
    gridOptions: { columns: "full", rows: "auto" },
  },
  {
    tagName: "meltem-heat-recovery-card",
    card: {
      type: "meltem-heat-recovery-card",
      name: "Meltem Heat Recovery Schematic",
      description:
        "4-airstream heat exchanger diagram (Outdoor, Supply, Extract, Exhaust) with flow-proportional animation, sensible HRV efficiency tooltip, ΔT gain, dehumidification, and optional thermal KPIs.",
      preview: true,
      documentationURL: "https://github.com/manndreas/meltem-ha/blob/main/docs/DASHBOARD.md",
    },
    stubConfig: () => ({
      type: "custom:meltem-heat-recovery-card",
      show_header: true,
      show_unit_badge: true,
    }),
    configForm: () => ({
      schema: [
        { name: "unit", selector: _UNIT_DEVICE_SELECTOR },
        { name: "entity", selector: { entity: { integration: "meltem_ventilation" } } },
        { name: "show_header", selector: { boolean: {} } },
        { name: "show_unit_badge", selector: { boolean: {} } },
        { name: "room_navigation_enabled", selector: { boolean: {} } },
        { name: "chart_sync_enabled", selector: { boolean: {} } },
      ],
      computeLabel: (schema: { name: string }) =>
        _localizedLabel(
          schema.name,
          {
            unit: "Ventilation unit (optional)",
            entity: "Unit entity (optional)",
            show_header: "Show card header",
            show_unit_badge: "Show unit badge",
            room_navigation_enabled: "Link unit badge to room detail view",
            chart_sync_enabled: "Show shortcut to focus climate history chart",
          },
          {
            unit: "Lüftungsgerät (optional)",
            entity: "Geräte-Entität (optional)",
            show_header: "Kartenkopf anzeigen",
            show_unit_badge: "Geräte-Badge anzeigen",
            room_navigation_enabled: "Geräte-Badge mit Raum-Detailansicht verknüpfen",
            chart_sync_enabled: "Schnellbutton für Klimaverlauf anzeigen",
          },
        ),
    }),
    cardSize: 4,
    gridOptions: { columns: "full", rows: "auto" },
  },
  {
    tagName: "meltem-climate-chart-card",
    card: {
      type: "meltem-climate-chart-card",
      name: "Meltem Climate & Ventilation History",
      description:
        "Interactive 6h, 24h, 7d, and 30d Recorder trend charts for airflow, HRV temperatures, multi-room climate comparison, CO₂, VOC, humidity (% RH & g/m³), HRV efficiency, and opt-in thermal power.",
      preview: true,
      documentationURL: "https://github.com/manndreas/meltem-ha/blob/main/docs/DASHBOARD.md",
    },
    stubConfig: () => ({
      type: "custom:meltem-climate-chart-card",
      default_metric: "airflow",
      default_range: "24h",
      show_header: true,
      show_profile_badge: true,
    }),
    configForm: () => ({
      schema: [
        {
          name: "scope",
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "room", label: _isEditorGerman() ? "Einzelgerät" : "Single unit" },
                { value: "house", label: _isEditorGerman() ? "Gesamtes Haus" : "Whole house" },
              ],
            },
          },
        },
        { name: "unit", selector: _UNIT_DEVICE_SELECTOR },
        { name: "entity", selector: { entity: { integration: "meltem_ventilation" } } },
        {
          name: "default_metric",
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "airflow", label: _isEditorGerman() ? "Luftstrom" : "Airflow" },
                {
                  value: "temp",
                  label: _isEditorGerman() ? "WRG-Temperaturen" : "HRV Temperatures",
                },
                { value: "co2", label: "CO₂" },
                { value: "voc", label: "VOC" },
                { value: "humidity", label: _isEditorGerman() ? "Feuchte" : "Humidity" },
                { value: "hrv", label: _isEditorGerman() ? "WRG-Effizienz" : "HRV Efficiency" },
                {
                  value: "thermal",
                  label: _isEditorGerman() ? "Wärmeleistung (opt-in)" : "Thermal power (opt-in)",
                },
              ],
            },
          },
        },
        {
          name: "default_range",
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "6h", label: _isEditorGerman() ? "6 Stunden" : "6 hours" },
                { value: "24h", label: _isEditorGerman() ? "24 Stunden" : "24 hours" },
                { value: "7d", label: _isEditorGerman() ? "7 Tage" : "7 days" },
                { value: "30d", label: _isEditorGerman() ? "30 Tage" : "30 days" },
              ],
            },
          },
        },
        { name: "show_unit_selector", selector: { boolean: {} } },
        { name: "show_profile_badge", selector: { boolean: {} } },
        { name: "show_header", selector: { boolean: {} } },
      ],
      computeLabel: (schema: { name: string }) =>
        _localizedLabel(
          schema.name,
          {
            scope: "Chart scope",
            unit: "Ventilation unit (optional)",
            entity: "Unit entity (optional)",
            default_metric: "Default metric tab",
            default_range: "Default time range",
            show_unit_selector: "Show unit switcher in header",
            show_profile_badge: "Show unit profile badge",
            show_header: "Show card header",
          },
          {
            scope: "Diagramm-Bereich",
            unit: "Lüftungsgerät (optional)",
            entity: "Geräte-Entität (optional)",
            default_metric: "Standard-Metrik",
            default_range: "Standard-Zeitraum",
            show_unit_selector: "Geräte-Auswahl im Kopf anzeigen",
            show_profile_badge: "Geräteprofil-Badge anzeigen",
            show_header: "Kartenkopf anzeigen",
          },
        ),
    }),
    cardSize: 4,
    gridOptions: { columns: "full", rows: "auto" },
  },
  {
    tagName: "meltem-climate-matrix-card",
    card: {
      type: "meltem-climate-matrix-card",
      name: "Meltem Room Climate Matrix",
      description:
        "Compact live room-by-room comparison table showing airflow, temperature, relative humidity, CO₂/VOC, HRV efficiency, and dehumidification status across all configured Meltem M-WRG units.",
      preview: true,
      documentationURL: "https://github.com/manndreas/meltem-ha/blob/main/docs/DASHBOARD.md",
    },
    stubConfig: () => ({
      type: "custom:meltem-climate-matrix-card",
      show_header: true,
    }),
    configForm: () => ({
      schema: [
        { name: "show_header", selector: { boolean: {} } },
        { name: "room_navigation_enabled", selector: { boolean: {} } },
      ],
      computeLabel: (schema: { name: string }) =>
        _localizedLabel(
          schema.name,
          {
            show_header: "Show card header",
            room_navigation_enabled: "Enable room subview links",
          },
          {
            show_header: "Kartenkopf anzeigen",
            room_navigation_enabled: "Raum-Detailansichts-Links aktivieren",
          },
        ),
    }),
    cardSize: 3,
    gridOptions: { columns: "full", rows: "auto" },
  },
  {
    tagName: "meltem-unit-settings-card",
    card: {
      type: "meltem-unit-settings-card",
      name: "Meltem Sensor Control & Inputs",
      description:
        "Visual humidity and CO₂ sensor control curves with live markers, min ≤ max validation, batched Modbus-safe saving, and opt-in 230 V external input settings.",
      preview: true,
      documentationURL: "https://github.com/manndreas/meltem-ha/blob/main/docs/DASHBOARD.md",
    },
    stubConfig: () => ({
      type: "custom:meltem-unit-settings-card",
      show_header: true,
      show_unit_badge: true,
      show_profile_badge: true,
    }),
    configForm: () => ({
      schema: [
        { name: "unit", selector: _UNIT_DEVICE_SELECTOR },
        { name: "entity", selector: { entity: { integration: "meltem_ventilation" } } },
        { name: "show_header", selector: { boolean: {} } },
        { name: "show_unit_badge", selector: { boolean: {} } },
        { name: "show_profile_badge", selector: { boolean: {} } },
        { name: "default_expand_curves", selector: { boolean: {} } },
      ],
      computeLabel: (schema: { name: string }) =>
        _localizedLabel(
          schema.name,
          {
            unit: "Ventilation unit (optional)",
            entity: "Unit entity (optional)",
            show_header: "Show card header",
            show_unit_badge: "Show unit badge",
            show_profile_badge: "Show unit profile badge",
            default_expand_curves: "Expand control curves by default",
          },
          {
            unit: "Lüftungsgerät (optional)",
            entity: "Geräte-Entität (optional)",
            show_header: "Kartenkopf anzeigen",
            show_unit_badge: "Geräte-Badge anzeigen",
            show_profile_badge: "Geräteprofil-Badge anzeigen",
            default_expand_curves: "Regelkurven standardmäßig aufklappen",
          },
        ),
    }),
    cardSize: 3,
    gridOptions: { columns: "full", rows: "auto" },
  },
  {
    tagName: "meltem-filter-maintenance-card",
    card: {
      type: "meltem-filter-maintenance-card",
      name: "Meltem Filter Maintenance",
      description:
        "Urgency-sorted filter replacement countdown with estimated due dates, usage progress bars, and opt-in operating and fan motor hours across all Meltem M-WRG units.",
      preview: true,
      documentationURL: "https://github.com/manndreas/meltem-ha/blob/main/docs/DASHBOARD.md",
    },
    stubConfig: () => ({
      type: "custom:meltem-filter-maintenance-card",
      show_header: true,
    }),
    configForm: () => ({
      schema: [
        { name: "show_header", selector: { boolean: {} } },
        { name: "room_navigation_enabled", selector: { boolean: {} } },
      ],
      computeLabel: (schema: { name: string }) =>
        _localizedLabel(
          schema.name,
          {
            show_header: "Show card header",
            room_navigation_enabled: "Enable room subview links",
          },
          {
            show_header: "Kartenkopf anzeigen",
            room_navigation_enabled: "Raum-Detailansichts-Links aktivieren",
          },
        ),
    }),
    cardSize: 3,
    gridOptions: { columns: "full", rows: "auto" },
  },
  {
    tagName: "meltem-system-health-card",
    card: {
      type: "meltem-system-health-card",
      name: "Meltem System & Modbus Health",
      description:
        "Gateway Modbus link telemetry, expandable per-unit read-group and command health, opt-in cumulative diagnostics with inline-confirmed reset, and admin quick links.",
      preview: true,
      documentationURL: "https://github.com/manndreas/meltem-ha/blob/main/docs/DASHBOARD.md",
    },
    stubConfig: () => ({
      type: "custom:meltem-system-health-card",
      show_header: true,
    }),
    configForm: () => ({
      schema: [
        { name: "show_header", selector: { boolean: {} } },
        { name: "default_expand_diagnostics", selector: { boolean: {} } },
        { name: "room_navigation_enabled", selector: { boolean: {} } },
      ],
      computeLabel: (schema: { name: string }) =>
        _localizedLabel(
          schema.name,
          {
            show_header: "Show card header",
            default_expand_diagnostics: "Expand cumulative diagnostics by default",
            room_navigation_enabled: "Enable room subview links",
          },
          {
            show_header: "Kartenkopf anzeigen",
            default_expand_diagnostics: "Kumulative Diagnosezähler standardmäßig aufklappen",
            room_navigation_enabled: "Raum-Detailansichts-Links aktivieren",
          },
        ),
    }),
    cardSize: 5,
    gridOptions: { columns: "full", rows: "auto" },
  },
];

/** Look up `tagName` in `metas`; throws loudly on drift or typos. */
export function findCardMeta(metas: readonly CardMeta[], tagName: string): CardMeta {
  const meta = metas.find((m) => m.tagName === tagName);
  if (!meta) throw new Error(`Unknown Meltem card tag: ${tagName}`);
  return meta;
}

/** Return the metadata for `tagName`; throws on unknown tags so drift fails loudly in tests. */
export function cardMeta(tagName: string): CardMeta {
  return findCardMeta(CARD_METAS, tagName);
}
