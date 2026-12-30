/**
 * Meltem Modbus Lovelace Strategies (`custom:meltem-ventilation`):
 * - Dashboard Strategy (`ll-strategy-dashboard-meltem-ventilation`)
 * - View Strategy      (`ll-strategy-view-meltem-ventilation`)
 * - Section Strategy   (`ll-strategy-section-meltem-ventilation`)
 *
 * Layout generation and capability gating live in Python
 * (`meltem_ventilation/dashboard_config` WebSocket).
 */

import { defaultErrorFallback, extractHaErrorMessage } from "./errors.ts";
import { defineElementOnce } from "./registry.ts";
import { detectLang, isGermanLang, ownGet } from "./shared/format.ts";
import type { HassWebSocketMessage, HomeAssistant } from "./types.ts";

const _WS_TYPE_DASHBOARD_CONFIG = "meltem_ventilation/dashboard_config";
const _DEFAULT_VIEW = "overview";
const _DEFAULT_SECTION = "house";
const _MIN_COLUMN_SPAN = 1;
const _MAX_COLUMN_SPAN = 4;
const _MAX_ERROR_TEXT_LEN = 240;

// biome-ignore lint/suspicious/noControlCharactersInRegex: strip ASCII/C1 control chars before rendering in HA markdown card
const _CONTROL_CHAR_RE = /[\u0000-\u001f\u007f-\u009f]+/g;

// Escape HTML, Markdown syntax, and HA Jinja2 template delimiters (`{{`, `{%`, `{#`)
// so untrusted WS error details or device names render as inert literal text inside HA's markdown card.
const _MD_ESCAPE_MAP: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
  "{": "&#123;",
  "}": "&#125;",
  "%": "&#37;",
  "[": "&#91;",
  "]": "&#93;",
  "(": "&#40;",
  ")": "&#41;",
  "`": "&#96;",
  "*": "&#42;",
  _: "&#95;",
  "~": "&#126;",
  "#": "&#35;",
  "!": "&#33;",
  "|": "&#124;",
  "@": "&#64;",
  "\\": "&#92;",
};
const _MD_ESCAPE_RE = /[&<>"'{}%[\]()\\`*_~#!|@]/g;

type StrategyKind = "dashboard" | "view" | "section";
type ErrorLanguage = "de" | "en";

const _DEFAULT_TITLE: Readonly<Record<ErrorLanguage, string>> = {
  en: "Meltem Ventilation",
  de: "Meltem Lüftung",
};

const _ERROR_SUBTITLE: Readonly<Record<ErrorLanguage, Readonly<Record<StrategyKind, string>>>> = {
  en: {
    dashboard: "Dashboard could not be loaded.",
    view: "View could not be loaded.",
    section: "Section could not be loaded.",
  },
  de: {
    dashboard: "Dashboard konnte nicht geladen werden.",
    view: "Ansicht konnte nicht geladen werden.",
    section: "Abschnitt konnte nicht geladen werden.",
  },
};

export interface DashboardStrategyConfig {
  readonly type?: string;
  readonly title?: string;
  readonly entry_id?: string;
  readonly language?: string;
}

export interface ViewStrategyConfig {
  readonly type?: string;
  readonly view?: string;
  readonly unit?: string | number;
  readonly entry_id?: string;
  readonly title?: string;
  readonly icon?: string;
  readonly path?: string;
  readonly language?: string;
}

export interface SectionStrategyConfig {
  readonly type?: string;
  readonly section?: string;
  readonly unit?: string | number;
  readonly entry_id?: string;
  readonly column_span?: number;
  readonly language?: string;
}

interface _DashboardConfigTarget {
  readonly view?: string;
  readonly section?: string;
  readonly unit?: string;
}

interface _ViewOverrides {
  readonly title?: string;
  readonly icon?: string;
  readonly path?: string;
}

type _FetchResult =
  | { readonly ok: true; readonly data: Record<string, unknown> }
  | { readonly ok: false; readonly detail: string };

function _isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function _cleanStr(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

function _cleanUnit(value: unknown): string | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return _cleanStr(value);
}

function _validColumnSpan(value: unknown): number | undefined {
  return typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= _MIN_COLUMN_SPAN &&
    value <= _MAX_COLUMN_SPAN
    ? value
    : undefined;
}

function _resolveStrategyLanguage(
  cfg: Record<string, unknown> | undefined,
  hass: HomeAssistant | null | undefined,
): string | undefined {
  const hassRecord = _isRecord(hass) ? hass : undefined;
  const locale = _isRecord(hassRecord?.locale) ? hassRecord.locale : undefined;
  return _cleanStr(cfg?.language) ?? _cleanStr(locale?.language) ?? _cleanStr(hassRecord?.language);
}

function _resolveErrorLanguage(lang: string | undefined): ErrorLanguage {
  const effective = lang ?? detectLang(undefined, undefined, undefined, { includeBrowser: true });
  return isGermanLang(effective) ? "de" : "en";
}

function _invalidConfigDetail(lang: ErrorLanguage): string {
  return lang === "de"
    ? "Ungültige Konfiguration von Meltem Modbus erhalten."
    : "Received an invalid configuration from Meltem Modbus.";
}

/**
 * Sanitize untrusted error or device text for safe single-line interpolation
 * inside a Home Assistant Markdown card (neutralizing HTML, Markdown, auto-links,
 * and Jinja2 `{{`, `{%`, `{#` template delimiters).
 */
export function sanitizeMarkdownErrorText(raw: string, fallback: string): string {
  // Collapse control chars and newlines so error text stays single-line (no block injection).
  const singleLine = raw.replace(_CONTROL_CHAR_RE, " ").replace(/\s+/g, " ").trim();
  const bounded =
    singleLine.length > _MAX_ERROR_TEXT_LEN
      ? `${singleLine.slice(0, _MAX_ERROR_TEXT_LEN).trimEnd()}…`
      : singleLine;
  const text = bounded || fallback;
  return text
    .replace(_MD_ESCAPE_RE, (ch) => ownGet(_MD_ESCAPE_MAP, ch) ?? ch)
    .replace(/:\/\//g, "&#58;//")
    .replace(/\b(www)\./gi, "$1&#46;");
}

function _buildErrorMarkdown(kind: StrategyKind, detail: string, lang: ErrorLanguage): string {
  const safeDetail = sanitizeMarkdownErrorText(detail, defaultErrorFallback(lang));
  const subtitle = _ERROR_SUBTITLE[lang][kind];
  const detailLabel = lang === "de" ? "Fehler" : "Error";
  const hint =
    lang === "de"
      ? "Seite neu laden oder unter **Einstellungen → Geräte & Dienste** prüfen, ob die Meltem-Modbus-Integration aktiv ist."
      : "Reload the page or verify that the Meltem Modbus integration is running in **Settings → Devices & services**.";
  // Prefixing with a bold label keeps untrusted detail off column 0 (blocks list/HR syntax).
  return `## ${_DEFAULT_TITLE[lang]}\n\n**${subtitle}**\n\n**${detailLabel}:** ${safeDetail}\n\n${hint}`;
}

function _buildErrorSection(
  kind: StrategyKind,
  detail: string,
  lang: ErrorLanguage,
  columnSpan?: number,
): Record<string, unknown> {
  return {
    type: "grid",
    ...(columnSpan !== undefined ? { column_span: columnSpan } : {}),
    cards: [
      {
        type: "markdown",
        content: _buildErrorMarkdown(kind, detail, lang),
        grid_options: { columns: "full", rows: "auto" },
      },
    ],
  };
}

function _buildErrorDashboard(
  title: string,
  detail: string,
  lang: ErrorLanguage,
): Record<string, unknown> {
  return {
    title,
    views: [
      {
        type: "sections",
        title,
        path: _DEFAULT_VIEW,
        icon: "mdi:alert-circle-outline",
        max_columns: 2,
        sections: [_buildErrorSection("dashboard", detail, lang)],
      },
    ],
  };
}

function _buildErrorView(
  overrides: _ViewOverrides,
  detail: string,
  lang: ErrorLanguage,
): Record<string, unknown> {
  return {
    type: "sections",
    title: overrides.title ?? _DEFAULT_TITLE[lang],
    icon: overrides.icon ?? "mdi:alert-circle-outline",
    ...(overrides.path ? { path: overrides.path } : {}),
    max_columns: 2,
    sections: [_buildErrorSection("view", detail, lang)],
  };
}

async function _fetchDashboardConfig(
  hass: HomeAssistant | null | undefined,
  cfg: Record<string, unknown> | undefined,
  lang: string | undefined,
  errorLang: ErrorLanguage,
  target: _DashboardConfigTarget = {},
): Promise<_FetchResult> {
  if (!_isRecord(hass) || typeof hass.callWS !== "function") {
    return {
      ok: false,
      detail:
        errorLang === "de"
          ? "Home-Assistant-WebSocket-API ist nicht verfügbar."
          : "Home Assistant WebSocket API is unavailable.",
    };
  }
  const wsMsg: HassWebSocketMessage = {
    type: _WS_TYPE_DASHBOARD_CONFIG,
  };
  if (target.view) wsMsg.view = target.view;
  if (target.section) wsMsg.section = target.section;
  if (target.unit) wsMsg.unit = target.unit;
  const entryId = _cleanStr(cfg?.entry_id);
  if (entryId) wsMsg.entry_id = entryId;
  if (lang) wsMsg.language = lang;

  try {
    const result = await hass.callWS<unknown>(wsMsg);
    if (!_isRecord(result)) {
      return { ok: false, detail: _invalidConfigDetail(errorLang) };
    }
    return { ok: true, data: { ...result } };
  } catch (err: unknown) {
    return { ok: false, detail: extractHaErrorMessage(err, undefined, errorLang) };
  }
}

export class MeltemDashboardStrategy extends HTMLElement {
  static async generate(
    config: DashboardStrategyConfig | null | undefined,
    hass: HomeAssistant | null | undefined,
  ): Promise<Record<string, unknown>> {
    const cfg = _isRecord(config) ? config : undefined;
    const titleOverride = _cleanStr(cfg?.title);
    const lang = _resolveStrategyLanguage(cfg, hass);
    const errorLang = _resolveErrorLanguage(lang);

    const fetched = await _fetchDashboardConfig(hass, cfg, lang, errorLang);
    if (!fetched.ok) {
      return _buildErrorDashboard(
        titleOverride ?? _DEFAULT_TITLE[errorLang],
        fetched.detail,
        errorLang,
      );
    }

    const dashboard = fetched.data;
    const fallbackTitle = titleOverride ?? _cleanStr(dashboard.title) ?? _DEFAULT_TITLE[errorLang];
    if (!Array.isArray(dashboard.views)) {
      return _buildErrorDashboard(fallbackTitle, _invalidConfigDetail(errorLang), errorLang);
    }
    const validViews = dashboard.views.filter((view): view is Record<string, unknown> =>
      _isRecord(view),
    );
    if (validViews.length === 0) {
      return _buildErrorDashboard(fallbackTitle, _invalidConfigDetail(errorLang), errorLang);
    }

    return {
      ...dashboard,
      title: fallbackTitle,
      views: validViews,
    };
  }
}

export class MeltemViewStrategy extends HTMLElement {
  static async generate(
    config: ViewStrategyConfig | null | undefined,
    hass: HomeAssistant | null | undefined,
  ): Promise<Record<string, unknown>> {
    const cfg = _isRecord(config) ? config : undefined;
    const titleOverride = _cleanStr(cfg?.title);
    const iconOverride = _cleanStr(cfg?.icon);
    const pathOverride = _cleanStr(cfg?.path);
    const lang = _resolveStrategyLanguage(cfg, hass);
    const errorLang = _resolveErrorLanguage(lang);
    const overrides: _ViewOverrides = {
      title: titleOverride,
      icon: iconOverride,
      path: pathOverride,
    };

    const fetched = await _fetchDashboardConfig(hass, cfg, lang, errorLang, {
      view: _cleanStr(cfg?.view) ?? _DEFAULT_VIEW,
      unit: _cleanUnit(cfg?.unit),
    });
    if (!fetched.ok) {
      return _buildErrorView(overrides, fetched.detail, errorLang);
    }

    const viewConfig = fetched.data;
    if (!Array.isArray(viewConfig.sections) && !Array.isArray(viewConfig.cards)) {
      return _buildErrorView(
        { ...overrides, title: titleOverride ?? _cleanStr(viewConfig.title) },
        _invalidConfigDetail(errorLang),
        errorLang,
      );
    }

    if (titleOverride) viewConfig.title = titleOverride;
    if (iconOverride) viewConfig.icon = iconOverride;
    if (pathOverride) viewConfig.path = pathOverride;
    return viewConfig;
  }
}

export class MeltemSectionStrategy extends HTMLElement {
  static async generate(
    config: SectionStrategyConfig | null | undefined,
    hass: HomeAssistant | null | undefined,
  ): Promise<Record<string, unknown>> {
    const cfg = _isRecord(config) ? config : undefined;
    const validSpan = _validColumnSpan(cfg?.column_span);
    const lang = _resolveStrategyLanguage(cfg, hass);
    const errorLang = _resolveErrorLanguage(lang);

    const fetched = await _fetchDashboardConfig(hass, cfg, lang, errorLang, {
      section: _cleanStr(cfg?.section) ?? _DEFAULT_SECTION,
      unit: _cleanUnit(cfg?.unit),
    });
    if (!fetched.ok) {
      return _buildErrorSection("section", fetched.detail, errorLang, validSpan);
    }

    const sectionConfig = fetched.data;
    if (!Array.isArray(sectionConfig.cards)) {
      return _buildErrorSection("section", _invalidConfigDetail(errorLang), errorLang, validSpan);
    }

    if (validSpan !== undefined) {
      sectionConfig.column_span = validSpan;
    } else if (
      "column_span" in sectionConfig &&
      _validColumnSpan(sectionConfig.column_span) === undefined
    ) {
      delete sectionConfig.column_span;
    }
    return sectionConfig;
  }
}

defineElementOnce("ll-strategy-dashboard-meltem-ventilation", MeltemDashboardStrategy);
defineElementOnce("ll-strategy-view-meltem-ventilation", MeltemViewStrategy);
defineElementOnce("ll-strategy-section-meltem-ventilation", MeltemSectionStrategy);
