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
            navigation_path: "Detail view path (optional)",
          },
          {
            unit: "Geräte-Schlüssel oder Name (optional)",
            entity: "Geräte-Entität (optional)",
            layout: "Karten-Layout",
            show_header: "Kartenkopf anzeigen",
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
