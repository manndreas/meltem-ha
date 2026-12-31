/** Locale-aware number, temperature, and date formatters shared by all Meltem cards (EN `.`/`84.7%`, DE `,`/`84,7 %`). */

import type { HomeAssistant } from "../types.ts";

/** Canonical temperature display units supported by Meltem cards. */
export type TemperatureUnit = "°C" | "°F" | "K";

/** Narrow `value` to a finite JS number (`typeof value === "number" && Number.isFinite(value)`). */
export function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

/** Return `value` when it is a finite JS number, otherwise `null`. */
export function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/** Trim an optional Home Assistant entity ID, returning `undefined` when blank or non-string. */
export function cleanEntityId(id: string | null | undefined): string | undefined {
  if (typeof id !== "string") return undefined;
  const trimmed = id.trim();
  return trimmed || undefined;
}

/** Convert an arbitrary unit/field key into a safe HTML `id` token (`[a-zA-Z0-9_-]`). */
export function safeDomId(key: string): string {
  return key.replace(/[^a-zA-Z0-9_-]/g, "_");
}

/**
 * Safely read an own property from a plain dictionary without falling through
 * to `Object.prototype` keys such as `"constructor"`, `"toString"`, or `"__proto__"`.
 */
export function ownGet<V>(
  record: Readonly<Record<string, V>> | null | undefined,
  key: string | null | undefined,
): V | undefined {
  if (!record || typeof key !== "string" || !Object.hasOwn(record, key)) {
    return undefined;
  }
  return record[key];
}

/**
 * Safely assign an own data property on a dictionary without invoking
 * `Object.prototype.__proto__` setters when `key === "__proto__"`.
 */
export function ownSet<V>(record: Record<string, V>, key: string, value: V): void {
  if (key === "__proto__") {
    Object.defineProperty(record, key, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
    return;
  }
  record[key] = value;
}

const _MAX_INTL_CACHE = 64;
const _MAX_FIXED_DECIMALS = 100;
const _MAX_DATE_MS = 8_640_000_000_000_000;

const _numberFmtCache = new Map<string, Intl.NumberFormat>();
const _dateFmtCache = new Map<string, Intl.DateTimeFormat>();

function _cleanTag(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function _cacheSet<V>(cache: Map<string, V>, key: string, value: V): void {
  if (cache.size >= _MAX_INTL_CACHE) {
    for (const oldest of cache.keys()) {
      cache.delete(oldest);
      break;
    }
  }
  cache.set(key, value);
}

/** Return true when a language tag targets German (`de`, `de-DE`, `de_DE`). */
export function isGermanLang(lang: string | null | undefined): boolean {
  if (typeof lang !== "string") return false;
  const normalized = lang.trim().toLowerCase();
  return normalized === "de" || normalized.startsWith("de-") || normalized.startsWith("de_");
}

/**
 * Resolve the active UI language from explicit config, HA `hass` object,
 * optional browser / `<home-assistant>` shell globals, or a fallback tag.
 */
export function detectLang(
  hass?: HomeAssistant | null,
  configLanguage?: string | null,
  fallbackLanguage?: string | null,
  options?: { includeBrowser?: boolean },
): string {
  const explicit = _cleanTag(configLanguage);
  if (explicit) return explicit;
  const haLang = _cleanTag(hass?.locale?.language) ?? _cleanTag(hass?.language);
  if (haLang) return haLang;
  if (options?.includeBrowser) {
    if (typeof document !== "undefined") {
      const haEl = document.querySelector("home-assistant") as {
        hass?: Pick<HomeAssistant, "language" | "locale">;
      } | null;
      const shellLang = _cleanTag(haEl?.hass?.locale?.language) ?? _cleanTag(haEl?.hass?.language);
      if (shellLang) return shellLang;
      const docLang = _cleanTag(document.documentElement?.lang);
      if (docLang) return docLang;
    }
    if (typeof navigator !== "undefined") {
      const navLang = _cleanTag(navigator.language);
      if (navLang) return navLang;
    }
  }
  return _cleanTag(fallbackLanguage) ?? "en";
}

function _fallbackLocale(lang: string | null | undefined): string {
  return isGermanLang(lang) ? "de-DE" : "en-GB";
}

/** Resolve a canonical BCP-47 locale tag for `Intl` formatters (`de` -> `de-DE`, `en` -> `en-GB`). */
export function resolveIntlLocale(lang: string | null | undefined): string {
  const raw = typeof lang === "string" ? lang.trim().replaceAll("_", "-") : "";
  if (!raw) return "en-GB";
  let canonical: string;
  try {
    canonical = Intl.getCanonicalLocales(raw)[0];
  } catch {
    return _fallbackLocale(raw);
  }
  if (canonical === "de") return "de-DE";
  if (canonical === "en") return "en-GB";
  return canonical;
}

function _getIntegerFormatter(lang: string | null | undefined): Intl.NumberFormat {
  const locale = resolveIntlLocale(lang);
  const cached = _numberFmtCache.get(locale);
  if (cached) return cached;
  const fmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
  _cacheSet(_numberFmtCache, locale, fmt);
  return fmt;
}

function _normalizeDecimals(decimals: number): number {
  if (!Number.isFinite(decimals)) return 0;
  return Math.min(_MAX_FIXED_DECIMALS, Math.max(0, Math.trunc(decimals)));
}

function _formatFixed(value: number, decimals: number, de: boolean, signed: boolean): string {
  const digits = _normalizeDecimals(decimals);
  const fixed = value.toFixed(digits);
  let text: string;
  if (Number(fixed) === 0) {
    text = fixed.startsWith("-") ? fixed.slice(1) : fixed;
  } else if (fixed.startsWith("-")) {
    text = `−${fixed.slice(1)}`;
  } else {
    text = signed ? `+${fixed}` : fixed;
  }
  return de ? text.replace(".", ",") : text;
}

/** Format a numeric value with locale-appropriate decimal separator and typographic minus; `—` when absent or not finite. */
export function formatDecimal(
  value: number | null | undefined,
  decimals: number,
  lang: string | null | undefined,
): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return _formatFixed(value, decimals, isGermanLang(lang), false);
}

/** Format a signed decimal (`+1.5`, `−1.5`, `0.0`) without emitting `−0.0` or `+0.0`. */
export function formatSignedDecimal(
  value: number | null | undefined,
  decimals: number,
  lang: string | null | undefined,
): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  return _formatFixed(value, decimals, isGermanLang(lang), true);
}

/** Format an integer with locale grouping (`12,480` EN, `12.480` DE); `—` when absent or not finite. */
export function formatInteger(
  value: number | null | undefined,
  lang: string | null | undefined,
): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  const rounded = Math.round(value) || 0;
  return _getIntegerFormatter(lang).format(rounded).replace("-", "−");
}

/** Return a locale-appropriate parenthetical dash separator (` – ` in DE per DIN 5008, ` — ` in EN). */
export function formatDashSep(lang: string | null | undefined): string {
  return isGermanLang(lang) ? " – " : " — ";
}

/** Format a percentage with locale-appropriate spacing (`84.7%` EN, `84,7\u00a0%` DE per DIN 5008). */
export function formatPercent(
  value: number | null | undefined,
  decimals: number,
  lang: string | null | undefined,
): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  const de = isGermanLang(lang);
  const num = _formatFixed(value, decimals, de, false);
  return de ? `${num}\u00a0%` : `${num}%`;
}

/** Format an integer airflow reading in m³/h (`40\u00a0m³/h`), or `—` when absent. */
export function formatAirflow(value: number | null | undefined, signed = false): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  const rounded = Math.round(value) || 0;
  if (rounded < 0) {
    return `−${Math.abs(rounded)}\u00a0m³/h`;
  }
  const sign = signed && rounded > 0 ? "+" : "";
  return `${sign}${rounded}\u00a0m³/h`;
}

function _parseTemperatureUnit(unit: unknown): TemperatureUnit | null {
  if (typeof unit !== "string") return null;
  const upper = unit.trim().toUpperCase();
  if (upper === "°C" || upper === "C" || upper === "℃") return "°C";
  if (upper === "°F" || upper === "F" || upper === "℉") return "°F";
  if (upper === "K") return "K";
  return null;
}

function _convertCelsius(celsius: number, unit: TemperatureUnit): number {
  if (unit === "°F") return (celsius * 9) / 5 + 32;
  if (unit === "K") return celsius + 273.15;
  return celsius;
}

/**
 * Resolve the active temperature display unit (`°C`, `°F`, `K`) from an optional
 * Home Assistant entity's `unit_of_measurement` or `hass.config.unit_system.temperature`.
 */
export function resolveTemperatureUnit(
  hass?: HomeAssistant | null,
  entityId?: string | null,
): TemperatureUnit {
  if (entityId) {
    const entityUnit = _parseTemperatureUnit(
      ownGet(hass?.states, entityId)?.attributes?.unit_of_measurement,
    );
    if (entityUnit) return entityUnit;
  }
  return _parseTemperatureUnit(hass?.config?.unit_system?.temperature) ?? "°C";
}

/** Convert a native `°C` temperature to `°C`, `°F`, or `K`. */
export function convertTemperature(
  celsius: number,
  unit: string | null | undefined = "°C",
): number {
  if (!Number.isFinite(celsius)) return celsius;
  return _convertCelsius(celsius, _parseTemperatureUnit(unit) ?? "°C");
}

/**
 * Format a native `°C` temperature in the user's active HA display unit (`°C`, `°F`, or `K`)
 * with a DIN 5008 non-breaking space (`21.4\u00a0°C` / `70.5\u00a0°F`), or `—` when absent.
 */
export function formatTemperature(
  celsius: number | null | undefined,
  decimals: number,
  lang: string | null | undefined,
  unit: string | null | undefined = "°C",
): string {
  if (typeof celsius !== "number" || !Number.isFinite(celsius)) return "—";
  const u = _parseTemperatureUnit(unit) ?? "°C";
  const converted = _convertCelsius(celsius, u);
  if (!Number.isFinite(converted)) return "—";
  return `${_formatFixed(converted, decimals, isGermanLang(lang), false)}\u00a0${u}`;
}

/**
 * Format a native `°C` temperature difference (`ΔT`) in the active display unit
 * (`°F` scales by `9/5` without `+32` offset; `K` is `1:1`), or `—` when absent.
 */
export function formatSignedTemperatureDelta(
  deltaCelsius: number | null | undefined,
  decimals: number,
  lang: string | null | undefined,
  unit: string | null | undefined = "°C",
): string {
  if (typeof deltaCelsius !== "number" || !Number.isFinite(deltaCelsius)) return "—";
  const u = _parseTemperatureUnit(unit) ?? "°C";
  const scaled = u === "°F" ? (deltaCelsius * 9) / 5 : deltaCelsius;
  if (!Number.isFinite(scaled)) return "—";
  return `${_formatFixed(scaled, decimals, isGermanLang(lang), true)}\u00a0${u}`;
}

function _dateOptionsKey(options: Intl.DateTimeFormatOptions): string {
  const keys = Object.keys(options).sort() as Array<keyof Intl.DateTimeFormatOptions>;
  const parts: string[] = [];
  for (const key of keys) {
    const val = options[key];
    if (val !== undefined) {
      parts.push(`${key}:${JSON.stringify(val)}`);
    }
  }
  return parts.join(",");
}

/** Format a date/timestamp using a cached `Intl.DateTimeFormat` instance. */
export function formatDateTime(
  value: Date | number | null | undefined,
  options: Intl.DateTimeFormatOptions,
  lang: string | null | undefined,
): string {
  const ts = value instanceof Date ? value.getTime() : value;
  if (typeof ts !== "number" || !Number.isFinite(ts) || Math.abs(ts) > _MAX_DATE_MS) {
    return "—";
  }
  const locale = resolveIntlLocale(lang);
  const cacheKey = `${locale}|${_dateOptionsKey(options)}`;
  let fmt = _dateFmtCache.get(cacheKey);
  if (!fmt) {
    try {
      fmt = new Intl.DateTimeFormat(locale, options);
    } catch {
      fmt = new Intl.DateTimeFormat(locale);
    }
    _cacheSet(_dateFmtCache, cacheKey, fmt);
  }
  return fmt.format(ts);
}
