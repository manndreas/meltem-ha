/**
 * Lit-free static metadata for Meltem Modbus Lovelace cards.
 *
 * Single source of truth shared by the eager lazy shells (`lazy_wrappers.ts`)
 * and each card class's `getStubConfig()` / `getConfigForm()`. Cards are added
 * here as they ship in Phases 2–5.
 */

import type { CustomCardRegistration } from "../types.ts";

function _isDocumentGerman(): boolean {
  return (
    typeof document !== "undefined" &&
    String(document.documentElement?.lang || "")
      .toLowerCase()
      .startsWith("de")
  );
}

function _localizedLabel(
  name: string,
  en: Readonly<Record<string, string>>,
  de: Readonly<Record<string, string>>,
): string {
  const table = _isDocumentGerman() ? de : en;
  return table[name] ?? name;
}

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
    }),
    configForm: () => ({
      schema: [
        { name: "unit", selector: { text: {} } },
        { name: "entity", selector: { entity: { integration: "meltem_ventilation" } } },
        {
          name: "layout",
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "full", label: _isDocumentGerman() ? "Vollständig" : "Full" },
                { value: "compact", label: _isDocumentGerman() ? "Kompakt" : "Compact" },
              ],
            },
          },
        },
        { name: "show_header", selector: { boolean: {} } },
        { name: "show_kpis", selector: { boolean: {} } },
        { name: "navigation_path", selector: { text: {} } },
      ],
      computeLabel: (schema: { name: string }) =>
        _localizedLabel(
          schema.name,
          {
            unit: "Unit key or name (optional)",
            entity: "Unit entity (optional)",
            layout: "Card layout",
            show_header: "Show card header",
            show_kpis: "Show air-quality & thermal KPIs",
            navigation_path: "Detail view path (optional)",
          },
          {
            unit: "Geräte-Schlüssel oder Name (optional)",
            entity: "Geräte-Entität (optional)",
            layout: "Karten-Layout",
            show_header: "Kartenkopf anzeigen",
            show_kpis: "Luftqualitäts- & Temperaturwerte anzeigen",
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
      ],
      computeLabel: (schema: { name: string }) =>
        _localizedLabel(
          schema.name,
          {
            show_header: "Show card header",
            cross_ventilation_path: "Cross-ventilation view path (optional)",
          },
          {
            show_header: "Kartenkopf anzeigen",
            cross_ventilation_path: "Pfad zur Querlüftungs-Ansicht (optional)",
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
    }),
    configForm: () => ({
      schema: [
        { name: "unit", selector: { text: {} } },
        { name: "entity", selector: { entity: { integration: "meltem_ventilation" } } },
        { name: "show_header", selector: { boolean: {} } },
      ],
      computeLabel: (schema: { name: string }) =>
        _localizedLabel(
          schema.name,
          {
            unit: "Unit key or name (optional)",
            entity: "Unit entity (optional)",
            show_header: "Show card header",
          },
          {
            unit: "Geräte-Schlüssel oder Name (optional)",
            entity: "Geräte-Entität (optional)",
            show_header: "Kartenkopf anzeigen",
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
        "Interactive 6h, 24h, and 7d Recorder trend charts for airflow, HRV temperatures (with shaded ΔT gain), CO₂, humidity, and HRV efficiency with threshold lines and keyboard scrubbing.",
      preview: true,
      documentationURL: "https://github.com/manndreas/meltem-ha/blob/main/docs/DASHBOARD.md",
    },
    stubConfig: () => ({
      type: "custom:meltem-climate-chart-card",
      default_metric: "airflow",
      default_range: "24h",
      show_header: true,
    }),
    configForm: () => ({
      schema: [
        {
          name: "scope",
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "room", label: _isDocumentGerman() ? "Einzelgerät" : "Single unit" },
                { value: "house", label: _isDocumentGerman() ? "Gesamtes Haus" : "Whole house" },
              ],
            },
          },
        },
        { name: "unit", selector: { text: {} } },
        { name: "entity", selector: { entity: { integration: "meltem_ventilation" } } },
        {
          name: "default_metric",
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "airflow", label: _isDocumentGerman() ? "Luftstrom" : "Airflow" },
                {
                  value: "temp",
                  label: _isDocumentGerman() ? "WRG-Temperaturen" : "HRV Temperatures",
                },
                { value: "co2", label: "CO₂" },
                { value: "humidity", label: _isDocumentGerman() ? "Feuchte" : "Humidity" },
                { value: "hrv", label: _isDocumentGerman() ? "WRG-Effizienz" : "HRV Efficiency" },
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
                { value: "6h", label: _isDocumentGerman() ? "6 Stunden" : "6 hours" },
                { value: "24h", label: _isDocumentGerman() ? "24 Stunden" : "24 hours" },
                { value: "7d", label: _isDocumentGerman() ? "7 Tage" : "7 days" },
              ],
            },
          },
        },
        { name: "show_unit_selector", selector: { boolean: {} } },
        { name: "show_header", selector: { boolean: {} } },
      ],
      computeLabel: (schema: { name: string }) =>
        _localizedLabel(
          schema.name,
          {
            scope: "Chart scope",
            unit: "Unit key or name (optional)",
            entity: "Unit entity (optional)",
            default_metric: "Default metric tab",
            default_range: "Default time range",
            show_unit_selector: "Show unit switcher in header",
            show_header: "Show card header",
          },
          {
            scope: "Diagramm-Bereich",
            unit: "Geräte-Schlüssel oder Name (optional)",
            entity: "Geräte-Entität (optional)",
            default_metric: "Standard-Metrik",
            default_range: "Standard-Zeitraum",
            show_unit_selector: "Geräte-Auswahl im Kopf anzeigen",
            show_header: "Kartenkopf anzeigen",
          },
        ),
    }),
    cardSize: 4,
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
    }),
    configForm: () => ({
      schema: [
        { name: "unit", selector: { text: {} } },
        { name: "entity", selector: { entity: { integration: "meltem_ventilation" } } },
        { name: "show_header", selector: { boolean: {} } },
      ],
      computeLabel: (schema: { name: string }) =>
        _localizedLabel(
          schema.name,
          {
            unit: "Unit key or name (optional)",
            entity: "Unit entity (optional)",
            show_header: "Show card header",
          },
          {
            unit: "Geräte-Schlüssel oder Name (optional)",
            entity: "Geräte-Entität (optional)",
            show_header: "Kartenkopf anzeigen",
          },
        ),
    }),
    cardSize: 5,
    gridOptions: { columns: "full", rows: "auto" },
  },
  {
    tagName: "meltem-health-maintenance-card",
    card: {
      type: "meltem-health-maintenance-card",
      name: "Meltem Maintenance & System Health",
      description:
        "Filter replacement countdown sorted by urgency, gateway Modbus link telemetry, expandable per-unit read-group and command health, and opt-in cumulative diagnostics with inline-confirmed reset.",
      preview: true,
      documentationURL: "https://github.com/manndreas/meltem-ha/blob/main/docs/DASHBOARD.md",
    },
    stubConfig: () => ({
      type: "custom:meltem-health-maintenance-card",
      show_header: true,
    }),
    configForm: () => ({
      schema: [
        { name: "show_header", selector: { boolean: {} } },
        {
          name: "sections",
          selector: {
            select: {
              mode: "dropdown",
              options: [
                { value: "all", label: _isDocumentGerman() ? "Alle Bereiche" : "All sections" },
                {
                  value: "overview",
                  label: _isDocumentGerman() ? "Gateway & Filter" : "Gateway & Filters",
                },
                {
                  value: "diagnostics",
                  label: _isDocumentGerman() ? "Geräte & Diagnose" : "Units & Diagnostics",
                },
              ],
            },
          },
        },
        { name: "default_expand_diagnostics", selector: { boolean: {} } },
      ],
      computeLabel: (schema: { name: string }) =>
        _localizedLabel(
          schema.name,
          {
            show_header: "Show card header",
            sections: "Visible sections",
            default_expand_diagnostics: "Expand cumulative diagnostics by default",
          },
          {
            show_header: "Kartenkopf anzeigen",
            sections: "Sichtbare Bereiche",
            default_expand_diagnostics: "Kumulative Diagnosezähler standardmäßig aufklappen",
          },
        ),
    }),
    cardSize: 6,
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
