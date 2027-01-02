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

type BilingualText = {
  readonly en: string;
  readonly de: string;
};

type FieldTextMap = Readonly<Record<string, BilingualText>>;

export type HaFormSelector =
  | { readonly boolean: Record<string, never> }
  | { readonly text: Record<string, never> }
  | {
      readonly number: {
        readonly min?: number;
        readonly max?: number;
        readonly step?: number;
        readonly mode?: "box" | "slider";
        readonly unit_of_measurement?: string;
      };
    }
  | {
      readonly select: {
        readonly mode?: "dropdown" | "list";
        readonly options: Array<{ readonly value: string; readonly label: string }>;
      };
    }
  | {
      readonly device: {
        readonly filter?: { readonly integration: string };
        readonly entity?: { readonly integration: string; readonly domain?: string };
      };
    }
  | {
      readonly entity: {
        readonly integration?: string;
        readonly domain?: string;
      };
    };

export type HaFormField = {
  readonly name: string;
  readonly selector: HaFormSelector;
};

export type CardConfigForm = {
  readonly schema: HaFormField[];
  readonly computeLabel?: (schema: Readonly<{ name: string }>) => string;
  readonly computeHelper?: (schema: Readonly<{ name: string }>) => string | undefined;
};

export type CardGridOptions = {
  columns?: number | "full";
  min_columns?: number;
  max_columns?: number;
  rows?: number | "auto";
  min_rows?: number;
  max_rows?: number;
};

export interface CardMeta<TTag extends string = string> {
  readonly tagName: TTag;
  readonly card: CustomCardRegistration;
  readonly cardName?: (lang?: string) => string;
  readonly stubConfig: () => Record<string, unknown>;
  readonly configForm?: () => CardConfigForm;
  readonly cardSize: number | ((config?: Readonly<Record<string, unknown>>) => number);
  readonly gridOptions:
    | Readonly<Record<string, unknown>>
    | ((config?: Readonly<Record<string, unknown>>) => Readonly<Record<string, unknown>>);
}

export interface WidgetCardMeta<TTag extends string = string> extends CardMeta<TTag> {
  readonly configForm: () => CardConfigForm;
}

const _DEFAULT_GRID_OPTIONS: Readonly<CardGridOptions> = Object.freeze({
  columns: "full",
  rows: "auto",
});

const _TILE_GRID_OPTIONS: Readonly<CardGridOptions> = Object.freeze({
  columns: 6,
  min_columns: 6,
  rows: "auto",
});

const _COMMON_LABELS: FieldTextMap = Object.freeze({
  unit: {
    en: "Ventilation unit (optional)",
    de: "Lüftungsgerät (optional)",
  },
  entity: {
    en: "Unit entity (optional)",
    de: "Geräte-Entität (optional)",
  },
  show_header: {
    en: "Show card header",
    de: "Kartenkopf anzeigen",
  },
  show_profile_badge: {
    en: "Show unit profile",
    de: "Geräteprofil anzeigen",
  },
  show_unit_badge: {
    en: "Show unit name",
    de: "Gerätenamen anzeigen",
  },
  room_navigation_enabled: {
    en: "Enable room view links",
    de: "Links zu Raumansichten aktivieren",
  },
  sync_selected_unit: {
    en: "Sync selected unit with hub card",
    de: "Ausgewähltes Gerät mit Übersichtskarte synchronisieren",
  },
});

const _COMMON_HELPERS: FieldTextMap = Object.freeze({
  unit: {
    en: "Select a Meltem ventilation unit, or leave blank to use the first configured unit.",
    de: "Meltem-Lüftungsgerät wählen oder leer lassen, um das erste eingerichtete Gerät zu verwenden.",
  },
  entity: {
    en: "Optional alternative to selecting a unit above — pick any entity belonging to that unit.",
    de: "Optionale Alternative zur Geräteauswahl oben – beliebige Entität dieses Geräts wählen.",
  },
  room_navigation_enabled: {
    en: "Links open room subviews on the Meltem dashboard. Disable on standalone dashboards to open entity details instead.",
    de: "Verknüpft mit Raumansichten im Meltem-Dashboard. Auf eigenen Dashboards deaktivieren, um stattdessen Entitätsdetails zu öffnen.",
  },
  sync_selected_unit: {
    en: "Follow unit selections broadcast by a Device Config Hub card on the same view.",
    de: "Übernimmt Geräteauswahlen einer Konfigurations-Übersichtskarte auf derselben Ansicht.",
  },
});

function _isEditorGerman(): boolean {
  return isGermanLang(detectLang(undefined, undefined, undefined, { includeBrowser: true }));
}

function _resolveBilingual(text: BilingualText, de: boolean): string {
  return de ? text.de : text.en;
}

function _lookupFieldText(map: FieldTextMap | undefined, key: string): BilingualText | undefined {
  return map && Object.hasOwn(map, key) ? map[key] : undefined;
}

function _unitField(): HaFormField {
  return {
    name: "unit",
    selector: {
      device: {
        filter: { integration: "meltem_ventilation" },
        entity: { integration: "meltem_ventilation", domain: "fan" },
      },
    },
  };
}

function _entityField(): HaFormField {
  return {
    name: "entity",
    selector: {
      entity: { integration: "meltem_ventilation" },
    },
  };
}

function _boolField(name: string): HaFormField {
  return { name, selector: { boolean: {} } };
}

function _textField(name: string): HaFormField {
  return { name, selector: { text: {} } };
}

function _numberField(
  name: string,
  options: {
    readonly min?: number;
    readonly max?: number;
    readonly step?: number;
    readonly mode?: "box" | "slider";
    readonly unit_of_measurement?: string;
  },
): HaFormField {
  return { name, selector: { number: { ...options } } };
}

function _selectField(
  name: string,
  options: ReadonlyArray<readonly [value: string, label: string | BilingualText]>,
  de: boolean,
): HaFormField {
  return {
    name,
    selector: {
      select: {
        mode: "dropdown",
        options: options.map(([value, label]) => ({
          value,
          label: typeof label === "string" ? label : _resolveBilingual(label, de),
        })),
      },
    },
  };
}

function _makeComputeLabel(
  overrides?: FieldTextMap,
): (schema: Readonly<{ name: string }>) => string {
  return (schema) => {
    const entry =
      _lookupFieldText(overrides, schema.name) ?? _lookupFieldText(_COMMON_LABELS, schema.name);
    return entry ? _resolveBilingual(entry, _isEditorGerman()) : schema.name;
  };
}

function _makeComputeHelper(
  overrides?: FieldTextMap,
): (schema: Readonly<{ name: string }>) => string | undefined {
  return (schema) => {
    const entry =
      _lookupFieldText(overrides, schema.name) ?? _lookupFieldText(_COMMON_HELPERS, schema.name);
    return entry ? _resolveBilingual(entry, _isEditorGerman()) : undefined;
  };
}

interface CardMetaSpec<TTag extends string> {
  readonly tagName: TTag;
  readonly name: BilingualText;
  readonly description: BilingualText;
  readonly stubDefaults: Readonly<Record<string, unknown>>;
  readonly schema: (de: boolean) => HaFormField[];
  readonly labels?: FieldTextMap;
  readonly helpers?: FieldTextMap;
  readonly cardSize: number | ((config?: Readonly<Record<string, unknown>>) => number);
  readonly gridOptions?:
    | Readonly<CardGridOptions>
    | ((config?: Readonly<Record<string, unknown>>) => Readonly<CardGridOptions>);
}

function _defineCardMeta<const TTag extends string>(
  spec: CardMetaSpec<TTag>,
): WidgetCardMeta<TTag> {
  const { tagName, name, description, stubDefaults, schema, labels, helpers, cardSize } = spec;
  const gridOptions = spec.gridOptions ?? _DEFAULT_GRID_OPTIONS;
  const computeLabel = _makeComputeLabel(labels);
  const computeHelper = _makeComputeHelper(helpers);

  return Object.freeze({
    tagName,
    card: {
      type: tagName,
      get name(): string {
        return _resolveBilingual(name, _isEditorGerman());
      },
      get description(): string {
        return _resolveBilingual(description, _isEditorGerman());
      },
      preview: true,
      documentationURL: _DOCS_URL,
    },
    cardName: (lang?: string): string => {
      const trimmed = lang?.trim();
      return _resolveBilingual(name, trimmed ? isGermanLang(trimmed) : _isEditorGerman());
    },
    stubConfig: () => ({
      type: `custom:${tagName}`,
      ...stubDefaults,
    }),
    configForm: () => ({
      schema: schema(_isEditorGerman()),
      computeLabel,
      computeHelper,
    }),
    cardSize,
    gridOptions,
  });
}

function _normalizeConfig(
  config: object | null | undefined,
): Readonly<Record<string, unknown>> | undefined {
  return config && typeof config === "object"
    ? (config as Readonly<Record<string, unknown>>)
    : undefined;
}

/** Resolve card height units for `meta` and optional Lovelace `config`. */
export function resolveCardSize(meta: CardMeta, config?: object | null): number {
  return typeof meta.cardSize === "function"
    ? meta.cardSize(_normalizeConfig(config))
    : meta.cardSize;
}

/** Resolve Sections grid options for `meta` and optional Lovelace `config`. */
export function resolveGridOptions(
  meta: CardMeta,
  config?: object | null,
): Record<string, unknown> {
  const opts =
    typeof meta.gridOptions === "function"
      ? meta.gridOptions(_normalizeConfig(config))
      : meta.gridOptions;
  return { ...opts };
}

export const CARD_METAS = Object.freeze([
  _defineCardMeta({
    tagName: "meltem-room-card",
    name: {
      en: "Meltem Room Ventilation",
      de: "Meltem Raumlüftung",
    },
    description: {
      en: "Native m³/h airflow control (coupled or split), quick modes, intensive override, sensor control, write-confirmation status, and air-quality metrics for one Meltem M-WRG unit.",
      de: "Luftstromsteuerung in m³/h (gekoppelt oder getrennt), Schnellmodi, Intensivlüftung, Sensorregelung, Befehlsbestätigung und Luftqualitätswerte für ein Meltem-M-WRG-Gerät.",
    },
    stubDefaults: {
      layout: "full",
      show_header: true,
      show_profile_badge: true,
      kpi_mode: "all",
    },
    schema: (de) => [
      _unitField(),
      _entityField(),
      _selectField(
        "layout",
        [
          ["full", { en: "Full", de: "Vollständig" }],
          ["compact", { en: "Compact", de: "Kompakt" }],
          ["tile", { en: "Tile", de: "Kachel" }],
        ],
        de,
      ),
      _boolField("show_header"),
      _boolField("show_profile_badge"),
      _selectField(
        "kpi_mode",
        [
          ["all", { en: "All metrics", de: "Alle Werte" }],
          [
            "overview",
            {
              en: "Overview (room, humidity, CO₂/VOC)",
              de: "Übersicht (Raum, Feuchte, CO₂/VOC)",
            },
          ],
          [
            "air_quality",
            {
              en: "Air quality only (CO₂/VOC)",
              de: "Nur Luftqualität (CO₂/VOC)",
            },
          ],
          ["none", { en: "Hidden", de: "Ausgeblendet" }],
        ],
        de,
      ),
      _textField("navigation_path"),
    ],
    labels: {
      layout: { en: "Card layout", de: "Kartenlayout" },
      kpi_mode: {
        en: "Air-quality & climate metrics",
        de: "Luftqualitäts- & Klimawerte",
      },
      navigation_path: {
        en: "Room view path (optional)",
        de: "Pfad zur Raumansicht (optional)",
      },
    },
    helpers: {
      show_profile_badge: {
        en: "Shown in the card header when using the Full layout.",
        de: "Wird im Kartenkopf im Layout „Vollständig“ angezeigt.",
      },
      navigation_path: {
        en: "Optional dashboard path (e.g. room-slave-2) opened when clicking the room header.",
        de: "Optionaler Dashboard-Pfad (z.\u00a0B. room-slave-2), der beim Klick auf den Raumtitel geöffnet wird.",
      },
    },
    cardSize: (config) => (config?.layout === "tile" ? 2 : config?.layout === "compact" ? 3 : 4),
    gridOptions: (config) =>
      config?.layout === "tile" ? _TILE_GRID_OPTIONS : _DEFAULT_GRID_OPTIONS,
  }),
  _defineCardMeta({
    tagName: "meltem-house-control-card",
    name: {
      en: "Meltem Whole-House Control",
      de: "Meltem Gesamtlüftung",
    },
    description: {
      en: "House-wide airflow balance gauge, total supply/extract flows, optional heat recovery summary, active cross-ventilation banner, house alerts, and all-unit quick modes.",
      de: "Hausweite Luftstrombilanz, Gesamt-Zu- und Abluft, optionale Wärmerückgewinnung, aktives Querlüftungsbanner, Hinweise und Schnellsteuerung für alle Geräte.",
    },
    stubDefaults: {
      show_header: true,
    },
    schema: () => [
      _boolField("show_header"),
      _textField("cross_ventilation_path"),
      _boolField("room_navigation_enabled"),
      _boolField("compact_alerts"),
    ],
    labels: {
      cross_ventilation_path: {
        en: "Cross-ventilation view path (optional)",
        de: "Pfad zur Querlüftungsansicht (optional)",
      },
      compact_alerts: {
        en: "Compact alert summary",
        de: "Kompakte Hinweiszeile",
      },
    },
    helpers: {
      cross_ventilation_path: {
        en: "Optional view path (e.g. cross-ventilation) for the Cross-ventilation Studio shortcut.",
        de: "Optionaler Ansichtspfad (z.\u00a0B. cross-ventilation) für den Direktlink zum Querlüftungs-Studio.",
      },
      room_navigation_enabled: {
        en: "Links alerts and filter warnings to room subviews on the Meltem dashboard. Disable on standalone dashboards to open entity details instead.",
        de: "Verknüpft Hinweise und Filterwarnungen mit Raumansichten im Meltem-Dashboard. Auf eigenen Dashboards deaktivieren, um stattdessen Entitätsdetails zu öffnen.",
      },
      compact_alerts: {
        en: "Collapse active alerts into a single expandable summary bar when room cards are shown directly below.",
        de: "Fasst aktive Hinweise in einer aufklappbaren Zeile zusammen, wenn Raumkarten direkt darunter angezeigt werden.",
      },
    },
    cardSize: 3,
  }),
  _defineCardMeta({
    tagName: "meltem-cross-ventilation-card",
    name: {
      en: "Meltem Cross-Ventilation Studio",
      de: "Meltem Querlüftungs-Studio",
    },
    description: {
      en: "Interactive supply/unchanged/extract room assignment with real-time frost-protection guards, live airflow distribution preview, direction swap, scene presets, and one-tap balanced return.",
      de: "Interaktive Zuordnung von Zuluft, Unverändert und Abluft mit Frostschutzprüfung, Live-Verteilungsvorschau, Richtungsumkehr, Vorlagen und schneller Rückkehr zum ausgeglichenen Betrieb.",
    },
    stubDefaults: {
      show_header: true,
      default_airflow: 30,
      default_balance_airflow: true,
    },
    schema: () => [
      _boolField("show_header"),
      _numberField("default_airflow", {
        min: 1,
        max: 100,
        step: 1,
        unit_of_measurement: "m³/h",
      }),
      _boolField("default_balance_airflow"),
    ],
    labels: {
      default_airflow: {
        en: "Default airflow per unit (m³/h)",
        de: "Standard-Luftstrom pro Gerät (m³/h)",
      },
      default_balance_airflow: {
        en: "Auto-balance total flow by default",
        de: "Gesamtluftstrom standardmäßig ausgleichen",
      },
    },
    helpers: {
      default_balance_airflow: {
        en: "Automatically balances total supply and extract airflow across uneven room groups.",
        de: "Gleicht Gesamtzuluft und Gesamtabluft bei ungleich großen Raumgruppen automatisch aus.",
      },
    },
    cardSize: 5,
  }),
  _defineCardMeta({
    tagName: "meltem-heat-recovery-card",
    name: {
      en: "Meltem Heat Recovery Schematic",
      de: "Meltem Wärmerückgewinnung",
    },
    description: {
      en: "4-airstream heat exchanger diagram (outdoor, supply, extract, exhaust) with flow-proportional animation, sensible HRV efficiency tooltip, ΔT gain, dehumidification, and optional thermal metrics.",
      de: "Wärmetauscher-Schema mit vier Luftströmen (Außenluft, Zuluft, Abluft, Fortluft), luftstromproportionaler Animation, WRG-Wirkungsgrad, Temperaturgewinn, Entfeuchtung und optionalen Wärmewerten.",
    },
    stubDefaults: {
      show_header: true,
      show_unit_badge: true,
    },
    schema: () => [
      _unitField(),
      _entityField(),
      _boolField("show_header"),
      _boolField("show_unit_badge"),
      _boolField("room_navigation_enabled"),
      _boolField("chart_sync_enabled"),
    ],
    labels: {
      room_navigation_enabled: {
        en: "Link unit name to room view",
        de: "Gerätenamen mit Raumansicht verknüpfen",
      },
      chart_sync_enabled: {
        en: "Show button to focus climate history chart",
        de: "Schaltfläche für Klimaverlauf anzeigen",
      },
    },
    helpers: {
      room_navigation_enabled: {
        en: "Links the unit name chip to its room subview when Show unit name is enabled.",
        de: "Verknüpft den Gerätenamen mit der Raumansicht, wenn „Gerätenamen anzeigen“ aktiviert ist.",
      },
      chart_sync_enabled: {
        en: "Shows a header button that selects this unit in a Climate History card on the same view.",
        de: "Zeigt eine Schaltfläche im Kartenkopf, um dieses Gerät in einer Klimaverlauf-Karte derselben Ansicht auszuwählen.",
      },
    },
    cardSize: 4,
  }),
  _defineCardMeta({
    tagName: "meltem-climate-chart-card",
    name: {
      en: "Meltem Climate & Ventilation History",
      de: "Meltem Lüftungs- & Klimaverlauf",
    },
    description: {
      en: "Interactive 6h, 24h, 7d, and 30d Recorder trend charts for airflow, HRV temperatures, multi-room climate comparison, CO₂, VOC, humidity (% RH & g/m³), HRV efficiency, and optional thermal power.",
      de: "Interaktive Recorder-Verlaufsdiagramme (6\u00a0Std., 24\u00a0Std., 7\u00a0Tage, 30\u00a0Tage) für Luftstrom, WRG-Temperaturen, Raumklima-Vergleich, CO₂, VOC, Feuchte (%\u00a0rF & g/m³), WRG-Wirkungsgrad und optionale Wärmeleistung.",
    },
    stubDefaults: {
      scope: "room",
      default_metric: "airflow",
      default_range: "24h",
      show_header: true,
      show_profile_badge: true,
    },
    schema: (de) => [
      _selectField(
        "scope",
        [
          ["room", { en: "Single unit", de: "Einzelgerät" }],
          ["house", { en: "Whole house", de: "Gesamtes Haus" }],
        ],
        de,
      ),
      _unitField(),
      _entityField(),
      _selectField(
        "default_metric",
        [
          ["airflow", { en: "Airflow", de: "Luftstrom" }],
          ["temp", { en: "Temperatures", de: "Temperaturen" }],
          ["co2", "CO₂"],
          ["voc", "VOC"],
          ["humidity", { en: "Humidity", de: "Feuchte" }],
          ["hrv", { en: "HRV efficiency", de: "WRG-Wirkungsgrad" }],
          [
            "thermal",
            {
              en: "Thermal power (optional)",
              de: "Wärmeleistung (optional)",
            },
          ],
        ],
        de,
      ),
      _selectField(
        "default_range",
        [
          ["6h", { en: "6 hours", de: "6\u00a0Stunden" }],
          ["24h", { en: "24 hours", de: "24\u00a0Stunden" }],
          ["7d", { en: "7 days", de: "7\u00a0Tage" }],
          ["30d", { en: "30 days", de: "30\u00a0Tage" }],
        ],
        de,
      ),
      _boolField("show_header"),
      _boolField("show_unit_selector"),
      _boolField("show_profile_badge"),
    ],
    labels: {
      scope: { en: "Chart scope", de: "Diagrammbereich" },
      default_metric: { en: "Default metric tab", de: "Standard-Messwert" },
      default_range: { en: "Default time range", de: "Standard-Zeitraum" },
      show_unit_selector: {
        en: "Show unit switcher",
        de: "Geräteauswahl anzeigen",
      },
    },
    helpers: {
      unit: {
        en: "Used when Chart scope is set to Single unit; leave blank to auto-select the first unit.",
        de: "Wird bei Diagrammbereich „Einzelgerät“ verwendet; leer lassen für automatische Auswahl.",
      },
      show_unit_selector: {
        en: "Lets you switch between individual units and whole-house view (requires 2+ units).",
        de: "Ermöglicht den Wechsel zwischen Einzelgeräten und gesamtem Haus (ab 2 Geräten).",
      },
    },
    cardSize: 4,
  }),
  _defineCardMeta({
    tagName: "meltem-climate-matrix-card",
    name: {
      en: "Meltem Room Climate Matrix",
      de: "Meltem Raumklima-Übersicht",
    },
    description: {
      en: "Compact live room-by-room comparison table showing airflow, temperature, relative humidity, CO₂/VOC, HRV efficiency, and dehumidification status across all configured Meltem M-WRG units.",
      de: "Kompakte Vergleichstabelle aller eingerichteten Meltem-M-WRG-Geräte mit Luftstrom, Temperatur, relativer Feuchte, CO₂/VOC, WRG-Wirkungsgrad und Entfeuchtungsstatus.",
    },
    stubDefaults: {
      show_header: true,
    },
    schema: () => [_boolField("show_header"), _boolField("room_navigation_enabled")],
    cardSize: 3,
  }),
  _defineCardMeta({
    tagName: "meltem-unit-settings-card",
    name: {
      en: "Meltem Unit Settings",
      de: "Meltem Geräteeinstellungen",
    },
    description: {
      en: "Full local device settings for one Meltem M-WRG unit: keypad presets, intensive boost, app programs, cross-ventilation defaults, standby, humidity/CO₂/VOC curves, external 230 V input, and room-to-room copy.",
      de: "Vollständige lokale Geräteeinstellungen für ein Meltem-M-WRG-Gerät: Tastenfeld-Stufen, Intensivlüftung, App-Programme, Querlüftung-Vorgaben, Standby, Feuchte-/CO₂-/VOC-Kurven, externer 230-V-Eingang und Raum-Kopie.",
    },
    stubDefaults: {
      show_header: true,
      show_unit_badge: true,
      show_profile_badge: true,
    },
    schema: () => [
      _unitField(),
      _entityField(),
      _boolField("show_header"),
      _boolField("show_unit_badge"),
      _boolField("show_profile_badge"),
      _boolField("default_expand_curves"),
      _boolField("sync_selected_unit"),
    ],
    labels: {
      default_expand_curves: {
        en: "Expand control curves by default",
        de: "Regelkurven standardmäßig aufklappen",
      },
    },
    helpers: {
      default_expand_curves: {
        en: "Keep humidity and CO₂ control curves expanded on load instead of starting collapsed.",
        de: "Feuchte- und CO₂-Regelkurven beim Laden aufgeklappt statt eingeklappt anzeigen.",
      },
    },
    cardSize: (config) => (config?.default_expand_curves === true ? 6 : 5),
  }),
  _defineCardMeta({
    tagName: "meltem-schedule-card",
    name: {
      en: "Meltem Weekly Schedule",
      de: "Meltem Wochenzeitprogramm",
    },
    description: {
      en: "Unified 24-hour weekly timeline to view, add, edit, delete, and copy on-device ventilation switchpoints.",
      de: "Einheitliche 24-Stunden-Wochenzeitleiste zum Anzeigen, Bearbeiten, Löschen und Kopieren geräteinterner Schaltpunkte.",
    },
    stubDefaults: {
      show_header: true,
      show_unit_badge: true,
    },
    schema: () => [
      _unitField(),
      _entityField(),
      _boolField("show_header"),
      _boolField("show_unit_badge"),
      _boolField("show_profile_badge"),
      _boolField("sync_selected_unit"),
    ],
    cardSize: 5,
  }),
  _defineCardMeta({
    tagName: "meltem-device-config-hub-card",
    name: {
      en: "Meltem Device Config Hub",
      de: "Meltem Geräte-Konfigurationsübersicht",
    },
    description: {
      en: "Whole-house comparison matrix for persistent device settings and weekly schedules with cross-room difference highlighting, sync-all, and reference-unit alignment.",
      de: "Hausweite Vergleichstabelle für Geräteeinstellungen und Wochenzeitprogramme mit Abweichungsmarkierung, Komplett-Synchronisierung und Referenz-Angleichung.",
    },
    stubDefaults: {
      show_header: true,
    },
    schema: () => [_boolField("show_header"), _boolField("room_navigation_enabled")],
    cardSize: 5,
  }),
  _defineCardMeta({
    tagName: "meltem-integration-settings-card",
    name: {
      en: "Meltem Integration & Dashboard Settings",
      de: "Meltem Integrations- & Dashboard-Einstellungen",
    },
    description: {
      en: "Centralized settings for room ordering, sidebar dashboard, DIN 1946-6 ventilation concept, room volumes, external temperature sensors, filter reminders, gateway management & unit pairing, and Modbus request rate.",
      de: "Zentrale Einstellungen für Raumreihenfolge, Seitenleisten-Dashboard, DIN-1946-6-Lüftungskonzept, Raumvolumina, externe Temperatursensoren, Filtererinnerungen, Gateway-Verwaltung & Gerätekopplung sowie Modbus-Abfragerate.",
    },
    stubDefaults: {
      show_header: true,
      show_support_links: true,
    },
    schema: () => [
      _boolField("show_header"),
      _boolField("room_navigation_enabled"),
      _boolField("show_support_links"),
    ],
    labels: {
      show_support_links: {
        en: "Show project support links",
        de: "Projekt-Unterstützungslinks anzeigen",
      },
    },
    helpers: {
      show_support_links: {
        en: "Display optional links to support Meltem Modbus development in the card footer.",
        de: "Optionale Links zur Unterstützung der Meltem-Modbus-Entwicklung im Kartenfuß anzeigen.",
      },
    },
    cardSize: (config) => (config?.layout === "workspace" ? 9 : 4),
    gridOptions: (config) =>
      config?.layout === "workspace"
        ? { columns: "full", rows: "auto" }
        : { columns: "full", min_columns: 6, rows: "auto" },
  }),
  _defineCardMeta({
    tagName: "meltem-filter-maintenance-card",
    name: {
      en: "Meltem Filter Maintenance",
      de: "Meltem Filterwartung",
    },
    description: {
      en: "Urgency-sorted filter replacement countdown with estimated due dates, usage progress bars, and optional operating and fan motor hours across all Meltem M-WRG units.",
      de: "Nach Dringlichkeit sortierter Filterwechsel-Countdown mit geschätztem Fälligkeitsdatum, Fortschrittsbalken und optionalen Betriebs- und Lüfterstunden aller Meltem-M-WRG-Geräte.",
    },
    stubDefaults: {
      show_header: true,
    },
    schema: () => [_boolField("show_header"), _boolField("room_navigation_enabled")],
    cardSize: 3,
  }),
  _defineCardMeta({
    tagName: "meltem-system-health-card",
    name: {
      en: "Meltem System & Modbus Health",
      de: "Meltem System- & Modbus-Status",
    },
    description: {
      en: "Gateway Modbus link telemetry, expandable per-unit read-group and command health, unit self-test, optional cumulative diagnostics with confirmation before reset, and diagnostic quick links.",
      de: "Gateway-Verbindungsstatus, aufklappbare Lesegruppen und Befehlsrückmeldungen je Gerät, Geräte-Selbsttest, optionale kumulative Diagnosezähler mit Rücksetzbestätigung sowie Diagnose-Schnelllinks.",
    },
    stubDefaults: {
      show_header: true,
    },
    schema: () => [
      _boolField("show_header"),
      _boolField("default_expand_diagnostics"),
      _boolField("room_navigation_enabled"),
      _textField("device_config_path"),
    ],
    labels: {
      default_expand_diagnostics: {
        en: "Expand cumulative diagnostics by default",
        de: "Kumulative Diagnosezähler standardmäßig aufklappen",
      },
      device_config_path: {
        en: "Device settings view path (optional)",
        de: "Pfad zu Geräteeinstellungen (optional)",
      },
    },
    helpers: {
      default_expand_diagnostics: {
        en: "Expand the cumulative diagnostics section on load (requires enabled gateway counter entities).",
        de: "Kumulative Diagnosezähler beim Laden aufklappen (erfordert aktivierte Gateway-Zähler-Entitäten).",
      },
      device_config_path: {
        en: "Optional view path (e.g. device-config) for the Device settings & schedules shortcut.",
        de: "Optionaler Ansichtspfad (z.\u00a0B. device-config) für den Direktlink zu Geräteeinstellungen & Zeitprogrammen.",
      },
    },
    cardSize: 5,
  }),
] as const satisfies readonly CardMeta[]);

export type CardTagName = (typeof CARD_METAS)[number]["tagName"];

/** Look up `tagName` in `metas`; throws loudly on drift or typos. */
export function findCardMeta<T extends CardMeta>(metas: readonly T[], tagName: string): T {
  const meta = metas.find((m) => m.tagName === tagName);
  if (!meta) throw new Error(`Unknown Meltem card tag: ${tagName}`);
  return meta;
}

/** Return the metadata for `tagName`; throws on unknown tags so drift fails loudly in tests. */
export function cardMeta(tagName: CardTagName): WidgetCardMeta;
export function cardMeta(tagName: string): WidgetCardMeta;
export function cardMeta(tagName: string): WidgetCardMeta {
  return findCardMeta(CARD_METAS, tagName);
}
