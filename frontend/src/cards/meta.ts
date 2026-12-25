/**
 * Lit-free static metadata for Meltem Modbus Lovelace cards.
 *
 * Single source of truth shared by the eager lazy shells (`lazy_wrappers.ts`)
 * and each card class's `getStubConfig()` / `getConfigForm()` / `getCardSize()` /
 * `getGridOptions()`.
 */

import { detectLang, isGermanLang } from "../shared/format.ts";
import type { CustomCardRegistration } from "../types.ts";

const _DOCS_URL = "https://github.com/manndreas/meltem-ha/blob/main/docs/DASHBOARD.md";
const _DEFAULT_GRID_OPTIONS: Readonly<Record<string, unknown>> = {
  columns: "full",
  rows: "auto",
};

const _UNIT_DEVICE_SELECTOR = {
  device: {
    filter: { integration: "meltem_ventilation" },
    entity: { integration: "meltem_ventilation", domain: "fan" },
  },
};
const _ENTITY_SELECTOR = { entity: { integration: "meltem_ventilation" } };

const _UNIT_FIELD = { name: "unit", selector: _UNIT_DEVICE_SELECTOR };
const _ENTITY_FIELD = { name: "entity", selector: _ENTITY_SELECTOR };

const _COMMON_LABELS_EN: Readonly<Record<string, string>> = {
  unit: "Ventilation unit (optional)",
  entity: "Unit entity (optional)",
  show_header: "Show card header",
  show_profile_badge: "Show unit profile",
  show_unit_badge: "Show unit name",
  room_navigation_enabled: "Enable room view links",
};

const _COMMON_LABELS_DE: Readonly<Record<string, string>> = {
  unit: "Lüftungsgerät (optional)",
  entity: "Geräte-Entität (optional)",
  show_header: "Kartenkopf anzeigen",
  show_profile_badge: "Geräteprofil anzeigen",
  show_unit_badge: "Gerätenamen anzeigen",
  room_navigation_enabled: "Links zu Raumansichten aktivieren",
};

function _isEditorGerman(): boolean {
  return isGermanLang(detectLang(undefined, undefined, undefined, { includeBrowser: true }));
}

function _boolField(name: string): Record<string, unknown> {
  return { name, selector: { boolean: {} } };
}

function _textField(name: string): Record<string, unknown> {
  return { name, selector: { text: {} } };
}

function _selectField(
  name: string,
  options: ReadonlyArray<readonly [string, string, string?]>,
  de: boolean,
): Record<string, unknown> {
  return {
    name,
    selector: {
      select: {
        mode: "dropdown",
        options: options.map(([value, enLabel, deLabel]) => ({
          value,
          label: de ? (deLabel ?? enLabel) : enLabel,
        })),
      },
    },
  };
}

function _makeComputeLabel(
  enOverrides: Readonly<Record<string, string>> = {},
  deOverrides: Readonly<Record<string, string>> = {},
): (schema: { name: string }) => string {
  return (schema: { name: string }): string => {
    const de = _isEditorGerman();
    const overrides = de ? deOverrides : enOverrides;
    const common = de ? _COMMON_LABELS_DE : _COMMON_LABELS_EN;
    return overrides[schema.name] ?? common[schema.name] ?? schema.name;
  };
}

function _cardReg(
  type: string,
  enName: string,
  enDescription: string,
  deName: string,
  deDescription: string,
): CustomCardRegistration {
  return {
    type,
    get name(): string {
      return _isEditorGerman() ? deName : enName;
    },
    get description(): string {
      return _isEditorGerman() ? deDescription : enDescription;
    },
    preview: true,
    documentationURL: _DOCS_URL,
  };
}

function _cardNameResolver(enName: string, deName: string): (lang?: string) => string {
  return (lang?: string): string =>
    (lang !== undefined ? isGermanLang(lang) : _isEditorGerman()) ? deName : enName;
}

export interface CardMeta {
  tagName: string;
  card: CustomCardRegistration;
  cardName?: (lang?: string) => string;
  stubConfig: () => Record<string, unknown>;
  configForm?: () => Record<string, unknown>;
  cardSize: number | ((config?: Record<string, unknown>) => number);
  gridOptions:
    | Readonly<Record<string, unknown>>
    | ((config?: Record<string, unknown>) => Readonly<Record<string, unknown>>);
}

/** Resolve card height units for `meta` and optional Lovelace `config`. */
export function resolveCardSize(meta: CardMeta, config?: object): number {
  return typeof meta.cardSize === "function"
    ? meta.cardSize(config as Record<string, unknown> | undefined)
    : meta.cardSize;
}

/** Resolve Sections grid options for `meta` and optional Lovelace `config`. */
export function resolveGridOptions(meta: CardMeta, config?: object): Record<string, unknown> {
  const opts =
    typeof meta.gridOptions === "function"
      ? meta.gridOptions(config as Record<string, unknown> | undefined)
      : meta.gridOptions;
  return { ...opts };
}

export const CARD_METAS = [
  {
    tagName: "meltem-room-card",
    card: _cardReg(
      "meltem-room-card",
      "Meltem Room Ventilation",
      "Native m³/h airflow control (coupled or split), quick modes, intensive override, sensor control, write-confirmation status, and air-quality metrics for one Meltem M-WRG unit.",
      "Meltem Raumlüftung",
      "Luftstromsteuerung in m³/h (gekoppelt oder getrennt), Schnellmodi, Intensivlüftung, Sensorregelung, Befehlsbestätigung und Luftqualitätswerte für ein Meltem-M-WRG-Gerät.",
    ),
    cardName: _cardNameResolver("Meltem Room Ventilation", "Meltem Raumlüftung"),
    stubConfig: () => ({
      type: "custom:meltem-room-card",
      layout: "full",
      show_header: true,
      show_profile_badge: true,
      kpi_mode: "all",
    }),
    configForm: () => {
      const de = _isEditorGerman();
      return {
        schema: [
          _UNIT_FIELD,
          _ENTITY_FIELD,
          _selectField(
            "layout",
            [
              ["full", "Full", "Vollständig"],
              ["compact", "Compact", "Kompakt"],
              ["tile", "Tile", "Kachel"],
            ],
            de,
          ),
          _boolField("show_header"),
          _boolField("show_profile_badge"),
          _selectField(
            "kpi_mode",
            [
              ["all", "All metrics", "Alle Werte"],
              [
                "overview",
                "Overview (room, humidity, CO₂/VOC)",
                "Übersicht (Raum, Feuchte, CO₂/VOC)",
              ],
              ["air_quality", "Air quality only (CO₂/VOC)", "Nur Luftqualität (CO₂/VOC)"],
              ["none", "Hidden", "Ausgeblendet"],
            ],
            de,
          ),
          _textField("navigation_path"),
        ],
        computeLabel: _makeComputeLabel(
          {
            layout: "Card layout",
            kpi_mode: "Air-quality & climate metrics",
            navigation_path: "Room view path (optional)",
          },
          {
            layout: "Kartenlayout",
            kpi_mode: "Luftqualitäts- & Temperaturwerte",
            navigation_path: "Pfad zur Raumansicht (optional)",
          },
        ),
      };
    },
    cardSize: (config) => (config?.layout === "tile" ? 2 : config?.layout === "compact" ? 3 : 4),
    gridOptions: (config) =>
      config?.layout === "tile"
        ? { columns: 6, min_columns: 6, rows: "auto" }
        : _DEFAULT_GRID_OPTIONS,
  },
  {
    tagName: "meltem-house-control-card",
    card: _cardReg(
      "meltem-house-control-card",
      "Meltem Whole-House Control",
      "House-wide airflow balance gauge, total supply/extract flows, optional heat recovery summary, active cross-ventilation banner, house alerts, and all-unit quick modes.",
      "Meltem Gesamtlüftung",
      "Hausweite Luftstrombilanz, Gesamt-Zu- und Abluft, optionale Wärmerückgewinnung, aktives Querlüftungsbanner, Hinweise und Schnellsteuerung für alle Geräte.",
    ),
    cardName: _cardNameResolver("Meltem Whole-House Control", "Meltem Gesamtlüftung"),
    stubConfig: () => ({
      type: "custom:meltem-house-control-card",
      show_header: true,
    }),
    configForm: () => ({
      schema: [
        _boolField("show_header"),
        _textField("cross_ventilation_path"),
        _boolField("room_navigation_enabled"),
      ],
      computeLabel: _makeComputeLabel(
        {
          cross_ventilation_path: "Cross-ventilation view path (optional)",
          room_navigation_enabled: "Enable room view links on alerts",
        },
        {
          cross_ventilation_path: "Pfad zur Querlüftungsansicht (optional)",
          room_navigation_enabled: "Links zu Raumansichten bei Hinweisen aktivieren",
        },
      ),
    }),
    cardSize: 3,
    gridOptions: _DEFAULT_GRID_OPTIONS,
  },
  {
    tagName: "meltem-cross-ventilation-card",
    card: _cardReg(
      "meltem-cross-ventilation-card",
      "Meltem Cross-Ventilation Studio",
      "Interactive supply/unchanged/extract room assignment with real-time frost-protection guards, live airflow distribution preview, direction swap, scene presets, and one-tap balanced return.",
      "Meltem Querlüftungs-Studio",
      "Interaktive Zuordnung von Zuluft, Unverändert und Abluft mit Frostschutzprüfung, Live-Verteilungsvorschau, Richtungsumkehr, Vorlagen und schneller Rückkehr zum ausgeglichenen Betrieb.",
    ),
    cardName: _cardNameResolver("Meltem Cross-Ventilation Studio", "Meltem Querlüftungs-Studio"),
    stubConfig: () => ({
      type: "custom:meltem-cross-ventilation-card",
      show_header: true,
      default_airflow: 30,
      default_balance_airflow: true,
    }),
    configForm: () => ({
      schema: [
        _boolField("show_header"),
        {
          name: "default_airflow",
          selector: { number: { min: 1, max: 100, step: 1, unit_of_measurement: "m³/h" } },
        },
        _boolField("default_balance_airflow"),
      ],
      computeLabel: _makeComputeLabel(
        {
          default_airflow: "Default airflow per unit (m³/h)",
          default_balance_airflow: "Auto-balance total flow by default",
        },
        {
          default_airflow: "Standard-Luftstrom pro Gerät (m³/h)",
          default_balance_airflow: "Gesamt-Luftstrom standardmäßig ausgleichen",
        },
      ),
    }),
    cardSize: 5,
    gridOptions: _DEFAULT_GRID_OPTIONS,
  },
  {
    tagName: "meltem-heat-recovery-card",
    card: _cardReg(
      "meltem-heat-recovery-card",
      "Meltem Heat Recovery Schematic",
      "4-airstream heat exchanger diagram (outdoor, supply, extract, exhaust) with flow-proportional animation, sensible HRV efficiency tooltip, ΔT gain, dehumidification, and optional thermal metrics.",
      "Meltem Wärmerückgewinnung",
      "Wärmetauscher-Schema mit vier Luftströmen (Außen, Zuluft, Abluft, Fortluft), luftstromproportionaler Animation, WRG-Wirkungsgrad, Temperaturgewinn, Entfeuchtung und optionalen Wärmewerten.",
    ),
    cardName: _cardNameResolver("Meltem Heat Recovery Schematic", "Meltem Wärmerückgewinnung"),
    stubConfig: () => ({
      type: "custom:meltem-heat-recovery-card",
      show_header: true,
      show_unit_badge: true,
    }),
    configForm: () => ({
      schema: [
        _UNIT_FIELD,
        _ENTITY_FIELD,
        _boolField("show_header"),
        _boolField("show_unit_badge"),
        _boolField("room_navigation_enabled"),
        _boolField("chart_sync_enabled"),
      ],
      computeLabel: _makeComputeLabel(
        {
          room_navigation_enabled: "Link unit name to room view",
          chart_sync_enabled: "Show button to focus climate history chart",
        },
        {
          room_navigation_enabled: "Gerätenamen mit Raumansicht verknüpfen",
          chart_sync_enabled: "Schaltfläche für Klimaverlauf anzeigen",
        },
      ),
    }),
    cardSize: 4,
    gridOptions: _DEFAULT_GRID_OPTIONS,
  },
  {
    tagName: "meltem-climate-chart-card",
    card: _cardReg(
      "meltem-climate-chart-card",
      "Meltem Climate & Ventilation History",
      "Interactive 6h, 24h, 7d, and 30d Recorder trend charts for airflow, HRV temperatures, multi-room climate comparison, CO₂, VOC, humidity (% RH & g/m³), HRV efficiency, and optional thermal power.",
      "Meltem Lüftungs- & Klimaverlauf",
      "Interaktive Recorder-Verlaufsdiagramme (6 Std., 24 Std., 7 Tage, 30 Tage) für Luftstrom, WRG-Temperaturen, Raumklima-Vergleich, CO₂, VOC, Feuchte (% rF & g/m³), WRG-Wirkungsgrad und optionale Wärmeleistung.",
    ),
    cardName: _cardNameResolver(
      "Meltem Climate & Ventilation History",
      "Meltem Lüftungs- & Klimaverlauf",
    ),
    stubConfig: () => ({
      type: "custom:meltem-climate-chart-card",
      default_metric: "airflow",
      default_range: "24h",
      show_header: true,
      show_profile_badge: true,
    }),
    configForm: () => {
      const de = _isEditorGerman();
      return {
        schema: [
          _selectField(
            "scope",
            [
              ["room", "Single unit", "Einzelgerät"],
              ["house", "Whole house", "Gesamtes Haus"],
            ],
            de,
          ),
          _UNIT_FIELD,
          _ENTITY_FIELD,
          _selectField(
            "default_metric",
            [
              ["airflow", "Airflow", "Luftstrom"],
              ["temp", "HRV temperatures", "WRG-Temperaturen"],
              ["co2", "CO₂"],
              ["voc", "VOC"],
              ["humidity", "Humidity", "Feuchte"],
              ["hrv", "HRV efficiency", "WRG-Wirkungsgrad"],
              ["thermal", "Thermal power (optional)", "Wärmeleistung (optional)"],
            ],
            de,
          ),
          _selectField(
            "default_range",
            [
              ["6h", "6 hours", "6\u00a0Stunden"],
              ["24h", "24 hours", "24\u00a0Stunden"],
              ["7d", "7 days", "7\u00a0Tage"],
              ["30d", "30 days", "30\u00a0Tage"],
            ],
            de,
          ),
          _boolField("show_unit_selector"),
          _boolField("show_profile_badge"),
          _boolField("show_header"),
        ],
        computeLabel: _makeComputeLabel(
          {
            scope: "Chart scope",
            default_metric: "Default metric tab",
            default_range: "Default time range",
            show_unit_selector: "Show unit switcher in header",
          },
          {
            scope: "Diagrammbereich",
            default_metric: "Standard-Messwert",
            default_range: "Standard-Zeitraum",
            show_unit_selector: "Geräteauswahl im Kartenkopf anzeigen",
          },
        ),
      };
    },
    cardSize: 4,
    gridOptions: _DEFAULT_GRID_OPTIONS,
  },
  {
    tagName: "meltem-climate-matrix-card",
    card: _cardReg(
      "meltem-climate-matrix-card",
      "Meltem Room Climate Matrix",
      "Compact live room-by-room comparison table showing airflow, temperature, relative humidity, CO₂/VOC, HRV efficiency, and dehumidification status across all configured Meltem M-WRG units.",
      "Meltem Raumklima-Übersicht",
      "Kompakte Vergleichstabelle aller eingerichteten Meltem-M-WRG-Geräte mit Luftstrom, Temperatur, relativer Feuchte, CO₂/VOC, WRG-Wirkungsgrad und Entfeuchtungsstatus.",
    ),
    cardName: _cardNameResolver("Meltem Room Climate Matrix", "Meltem Raumklima-Übersicht"),
    stubConfig: () => ({
      type: "custom:meltem-climate-matrix-card",
      show_header: true,
    }),
    configForm: () => ({
      schema: [_boolField("show_header"), _boolField("room_navigation_enabled")],
      computeLabel: _makeComputeLabel(),
    }),
    cardSize: 3,
    gridOptions: _DEFAULT_GRID_OPTIONS,
  },
  {
    tagName: "meltem-unit-settings-card",
    card: _cardReg(
      "meltem-unit-settings-card",
      "Meltem Sensor Control & Input",
      "Visual humidity and CO₂ sensor control curves with live markers, minimum ≤ maximum validation, batched Modbus-safe saving, and optional external 230 V input settings.",
      "Meltem Sensorregelung & Steuereingang",
      "Visuelle Feuchte- und CO₂-Regelkurven mit Live-Markierung, Grenzwertprüfung, gebündeltem Speichern über Modbus und optionalen Einstellungen für den externen 230-V-Steuereingang.",
    ),
    cardName: _cardNameResolver(
      "Meltem Sensor Control & Input",
      "Meltem Sensorregelung & Steuereingang",
    ),
    stubConfig: () => ({
      type: "custom:meltem-unit-settings-card",
      show_header: true,
      show_unit_badge: true,
      show_profile_badge: true,
    }),
    configForm: () => ({
      schema: [
        _UNIT_FIELD,
        _ENTITY_FIELD,
        _boolField("show_header"),
        _boolField("show_unit_badge"),
        _boolField("show_profile_badge"),
        _boolField("default_expand_curves"),
      ],
      computeLabel: _makeComputeLabel(
        { default_expand_curves: "Expand control curves by default" },
        { default_expand_curves: "Regelkurven standardmäßig aufklappen" },
      ),
    }),
    cardSize: (config) => (config?.default_expand_curves === true ? 6 : 3),
    gridOptions: _DEFAULT_GRID_OPTIONS,
  },
  {
    tagName: "meltem-filter-maintenance-card",
    card: _cardReg(
      "meltem-filter-maintenance-card",
      "Meltem Filter Maintenance",
      "Urgency-sorted filter replacement countdown with estimated due dates, usage progress bars, and optional operating and fan motor hours across all Meltem M-WRG units.",
      "Meltem Filterwartung",
      "Nach Dringlichkeit sortierter Filterwechsel-Countdown mit geschätztem Fälligkeitsdatum, Fortschrittsbalken und optionalen Betriebs- und Lüfterstunden aller Meltem-M-WRG-Geräte.",
    ),
    cardName: _cardNameResolver("Meltem Filter Maintenance", "Meltem Filterwartung"),
    stubConfig: () => ({
      type: "custom:meltem-filter-maintenance-card",
      show_header: true,
    }),
    configForm: () => ({
      schema: [_boolField("show_header"), _boolField("room_navigation_enabled")],
      computeLabel: _makeComputeLabel(),
    }),
    cardSize: 3,
    gridOptions: _DEFAULT_GRID_OPTIONS,
  },
  {
    tagName: "meltem-system-health-card",
    card: _cardReg(
      "meltem-system-health-card",
      "Meltem System & Modbus Health",
      "Gateway Modbus link telemetry, expandable per-unit read-group and command health, optional cumulative diagnostics with confirmation before reset, and admin quick links.",
      "Meltem System- & Modbus-Status",
      "Gateway-Verbindungsstatus, aufklappbare Lesegruppen und Befehlsrückmeldungen je Gerät, optionale kumulative Diagnosezähler mit Rücksetzbestätigung sowie Schnelllinks.",
    ),
    cardName: _cardNameResolver("Meltem System & Modbus Health", "Meltem System- & Modbus-Status"),
    stubConfig: () => ({
      type: "custom:meltem-system-health-card",
      show_header: true,
    }),
    configForm: () => ({
      schema: [
        _boolField("show_header"),
        _boolField("default_expand_diagnostics"),
        _boolField("room_navigation_enabled"),
      ],
      computeLabel: _makeComputeLabel(
        { default_expand_diagnostics: "Expand cumulative diagnostics by default" },
        { default_expand_diagnostics: "Kumulative Diagnosezähler standardmäßig aufklappen" },
      ),
    }),
    cardSize: 5,
    gridOptions: _DEFAULT_GRID_OPTIONS,
  },
] as const satisfies readonly CardMeta[];

export type CardTagName = (typeof CARD_METAS)[number]["tagName"];

/** Look up `tagName` in `metas`; throws loudly on drift or typos. */
export function findCardMeta(metas: readonly CardMeta[], tagName: string): CardMeta {
  const meta = metas.find((m) => m.tagName === tagName);
  if (!meta) throw new Error(`Unknown Meltem card tag: ${tagName}`);
  return meta;
}

/** Return the metadata for `tagName`; throws on unknown tags so drift fails loudly in tests. */
export function cardMeta(tagName: CardTagName): CardMeta;
export function cardMeta(tagName: string): CardMeta;
export function cardMeta(tagName: string): CardMeta {
  return findCardMeta(CARD_METAS, tagName);
}
