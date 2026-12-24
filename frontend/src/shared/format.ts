/** Locale-aware number & date formatters shared by all Meltem cards (EN `.`/`84.7%`, DE `,`/`84,7 %`). */

import type { HomeAssistant } from "../types.ts";

const _MAX_INTL_CACHE = 64;
const _numberFmtCache = new Map<string, Intl.NumberFormat>();
const _dateFmtCache = new Map<string, Intl.DateTimeFormat>();

/** Return true when a language tag targets German (`de`, `de-DE`, `de_DE`). */
export function isGermanLang(lang: string | null | undefined): boolean {
  const base = String(lang || "")
    .trim()
    .toLowerCase()
    .replace("_", "-")
    .split("-")[0];
  return base === "de";
}

/**
 * Resolve the active UI language from explicit config, HA `hass` object,
 * optional browser / `<home-assistant>` shell globals, or a fallback tag.
 */
export function detectLang(
  hass?: HomeAssistant | null,
  configLanguage?: string,
  fallbackLanguage?: string,
  options?: { includeBrowser?: boolean },
): string {
  const explicit = typeof configLanguage === "string" ? configLanguage.trim() : "";
  if (explicit) return explicit;
  const haLang = hass?.locale?.language || hass?.language;
  if (typeof haLang === "string" && haLang.trim()) return haLang.trim();
  if (options?.includeBrowser) {
    if (typeof document !== "undefined") {
      const haEl = document.querySelector("home-assistant") as {
        hass?: { locale?: { language?: string }; language?: string };
      } | null;
      const shellLang = haEl?.hass?.locale?.language || haEl?.hass?.language;
      if (shellLang) return shellLang;
      if (document.documentElement?.lang) return document.documentElement.lang;
    }
    if (typeof navigator !== "undefined" && navigator.language) {
      return navigator.language;
    }
  }
  const fb = typeof fallbackLanguage === "string" ? fallbackLanguage.trim() : "";
  return fb || "en";
}

/** Resolve a canonical BCP-47 locale tag for `Intl` formatters (`de` -> `de-DE`, `en` -> `en-GB`). */
export function resolveIntlLocale(lang: string | null | undefined): string {
  const raw = String(lang || "")
    .trim()
    .replace("_", "-");
  if (!raw) return "en-GB";
  if (isGermanLang(raw)) {
    return raw.includes("-") ? raw : "de-DE";
  }
  if (raw.toLowerCase() === "en") return "en-GB";
  return raw;
}

function _fallbackLocale(lang: string | null | undefined): string {
  return isGermanLang(lang) ? "de-DE" : "en-GB";
}

function _getIntegerFormatter(lang: string): Intl.NumberFormat {
  const locale = resolveIntlLocale(lang);
  const cached = _numberFmtCache.get(locale);
  if (cached) return cached;
  if (_numberFmtCache.size >= _MAX_INTL_CACHE) {
    _numberFmtCache.clear();
  }
  let fmt: Intl.NumberFormat;
  try {
    fmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  } catch {
    fmt = new Intl.NumberFormat(_fallbackLocale(lang), { maximumFractionDigits: 0 });
  }
  _numberFmtCache.set(locale, fmt);
  return fmt;
}

function _normalizeMinus(text: string): string {
  return text.startsWith("-") ? `−${text.slice(1)}` : text;
}

/** Format a numeric value with locale-appropriate decimal separator and typographic minus; `—` when not finite. */
export function formatDecimal(value: number, decimals: number, lang: string): string {
  if (!Number.isFinite(value)) return "—";
  const fixed = value.toFixed(decimals);
  const normalized = Number(fixed) === 0 ? (0).toFixed(decimals) : _normalizeMinus(fixed);
  return isGermanLang(lang) ? normalized.replace(".", ",") : normalized;
}

/** Format a signed decimal (`+1.5`, `−1.5`, `0.0`) without emitting `−0.0` or `+0.0`. */
export function formatSignedDecimal(value: number, decimals: number, lang: string): string {
  if (!Number.isFinite(value)) return "—";
  const fixed = value.toFixed(decimals);
  if (Number(fixed) === 0) {
    return formatDecimal(0, decimals, lang);
  }
  const formatted = formatDecimal(value, decimals, lang);
  return value > 0 ? `+${formatted}` : formatted;
}

/** Format an integer with locale grouping (`12,480` EN, `12.480` DE); `—` when absent or not finite. */
export function formatInteger(value: number | null | undefined, lang: string): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  const rounded = Math.round(value);
  const safe = rounded === 0 ? 0 : rounded;
  return _normalizeMinus(_getIntegerFormatter(lang).format(safe));
}

/** Return a locale-appropriate parenthetical dash separator (` – ` in DE per DIN 5008, ` — ` in EN). */
export function formatDashSep(lang: string | null | undefined): string {
  return isGermanLang(lang) ? " – " : " — ";
}

/** Format a percentage with locale-appropriate spacing (`84.7%` EN, `84,7\u00a0%` DE per DIN 5008). */
export function formatPercent(value: number, decimals: number, lang: string): string {
  if (!Number.isFinite(value)) return "—";
  const num = formatDecimal(value, decimals, lang);
  return isGermanLang(lang) ? `${num}\u00a0%` : `${num}%`;
}

/** Format an integer airflow reading in m³/h (`40\u00a0m³/h`), or `—` when absent. */
export function formatAirflow(value: number | null | undefined, signed = false): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  const rounded = Math.round(value);
  if (rounded < 0) {
    return `−${Math.abs(rounded)}\u00a0m³/h`;
  }
  const sign = signed && rounded > 0 ? "+" : "";
  return `${sign}${rounded}\u00a0m³/h`;
}

/**
 * Resolve the active temperature display unit (`°C`, `°F`, `K`) from an optional
 * Home Assistant entity's `unit_of_measurement` or `hass.config.unit_system.temperature`.
 */
export function resolveTemperatureUnit(
  hass?: HomeAssistant | null,
  entityId?: string | null,
): string {
  if (entityId) {
    const rawEntityUnit = hass?.states?.[entityId]?.attributes?.unit_of_measurement;
    if (typeof rawEntityUnit === "string" && rawEntityUnit.trim()) {
      return rawEntityUnit.trim();
    }
  }
  const rawConfigUnit = hass?.config?.unit_system?.temperature;
  if (typeof rawConfigUnit === "string" && rawConfigUnit.trim()) {
    return rawConfigUnit.trim();
  }
  return "°C";
}

/** Convert a native `°C` temperature to `°C`, `°F`, or `K`. */
export function convertTemperature(celsius: number, unit = "°C"): number {
  const u = unit.trim() || "°C";
  if (u === "°F" || u === "F") {
    return (celsius * 9) / 5 + 32;
  }
  if (u === "K") {
    return celsius + 273.15;
  }
  return celsius;
}

/**
 * Format a native `°C` temperature in the user's active HA display unit (`°C`, `°F`, or `K`)
 * with a DIN 5008 non-breaking space (`21.4\u00a0°C` / `70.5\u00a0°F`), or `—` when absent.
 */
export function formatTemperature(
  celsius: number | null | undefined,
  decimals: number,
  lang: string,
  unit = "°C",
): string {
  if (typeof celsius !== "number" || !Number.isFinite(celsius)) return "—";
  const u = unit.trim() || "°C";
  return `${formatDecimal(convertTemperature(celsius, u), decimals, lang)}\u00a0${u}`;
}

/**
 * Format a native `°C` temperature difference (`ΔT`) in the active display unit
 * (`°F` scales by `9/5` without `+32` offset; `K` is `1:1`), or `—` when absent.
 */
export function formatSignedTemperatureDelta(
  deltaCelsius: number | null | undefined,
  decimals: number,
  lang: string,
  unit = "°C",
): string {
  if (typeof deltaCelsius !== "number" || !Number.isFinite(deltaCelsius)) return "—";
  const u = unit.trim() || "°C";
  const value = u === "°F" || u === "F" ? (deltaCelsius * 9) / 5 : deltaCelsius;
  return `${formatSignedDecimal(value, decimals, lang)}\u00a0${u}`;
}

/** Format a date/timestamp using a cached `Intl.DateTimeFormat` instance. */
export function formatDateTime(
  value: Date | number,
  options: Intl.DateTimeFormatOptions,
  lang: string,
): string {
  const ts = value instanceof Date ? value.getTime() : value;
  if (!Number.isFinite(ts)) return "—";
  const locale = resolveIntlLocale(lang);
  const cacheKey = `${locale}|${JSON.stringify(options)}`;
  let fmt = _dateFmtCache.get(cacheKey);
  if (!fmt) {
    if (_dateFmtCache.size >= _MAX_INTL_CACHE) {
      _dateFmtCache.clear();
    }
    try {
      fmt = new Intl.DateTimeFormat(locale, options);
    } catch {
      fmt = new Intl.DateTimeFormat(_fallbackLocale(lang), options);
    }
    _dateFmtCache.set(cacheKey, fmt);
  }
  return fmt.format(value instanceof Date ? value : new Date(ts));
}
