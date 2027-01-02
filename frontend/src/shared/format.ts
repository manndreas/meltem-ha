/** Locale-aware number, temperature, airflow, power, BiDi, and date formatters shared by all Meltem cards (EN `.`/`84.7%`, DE `,`/`84,7 %`). */

import type { HomeAssistant } from "../types.ts";

/** Canonical temperature display units supported by Meltem cards. */
export type TemperatureUnit = "°C" | "°F" | "K";

/** Canonical airflow display units supported by Meltem cards. */
export type AirflowUnit = "m³/h" | "CFM" | "L/s";

/** Canonical thermal/electrical power display units supported by Meltem cards. */
export type PowerUnit = "W" | "kW";

/** Unified display unit bundle resolved from Home Assistant config and entity attributes. */
export interface DisplayUnits {
  readonly temperature: TemperatureUnit;
  readonly airflow: AirflowUnit;
  readonly power: PowerUnit;
}

/** Optional per-metric entity IDs checked before falling back to `hass.config.unit_system`. */
export interface DisplayUnitEntities {
  readonly temperature?: string | null;
  readonly airflow?: string | null;
  readonly power?: string | null;
}

/** Unicode Left-to-Right Isolate (`U+2066`). */
export const BIDI_LRI = "\u2066";
/** Unicode First Strong Isolate (`U+2068`). */
export const BIDI_FSI = "\u2068";
/** Unicode Pop Directional Isolate (`U+2069`). */
export const BIDI_PDI = "\u2069";

const _BIDI_ISOLATE_RE = /[\u2066-\u2069]/g;
const _RTL_PRIMARY_LANGS = new Set([
  "ar",
  "arc",
  "ckb",
  "dv",
  "fa",
  "he",
  "iw",
  "ku",
  "nqo",
  "ps",
  "sd",
  "syr",
  "ug",
  "ur",
  "yi",
]);

const _M3H_TO_CFM = 0.588577779;
const _M3H_PER_LS = 3.6;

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

/** Return true when a BCP-47 language tag targets an RTL script (`ar`, `he`, `fa`, `ur`, ...). */
export function isRtlLang(lang: string | null | undefined): boolean {
  if (typeof lang !== "string") return false;
  const primary = lang.trim().toLowerCase().split(/[-_]/)[0] ?? "";
  return _RTL_PRIMARY_LANGS.has(primary);
}

/** Return true when the active DOM document declares `dir="rtl"` (SSR-safe). */
export function isRtlDocument(): boolean {
  if (typeof document === "undefined") return false;
  const rootDir = document.documentElement?.dir?.trim().toLowerCase();
  if (rootDir === "rtl") return true;
  if (rootDir === "ltr") return false;
  return document.body?.dir?.trim().toLowerCase() === "rtl";
}

/**
 * Wrap numeric+unit or signed text with Unicode BiDi isolate marks so values like
 * `21,8 °C` and `+25 m³/h` never reorder to `C° 21,8` or `m³/h 25+` in RTL layouts.
 *
 * Defaults to LTR Isolate (`U+2066...U+2069`), or uses First Strong Isolate
 * (`U+2068...U+2069`) when `mode === "auto"`. Empty strings, `"—"`, and already
 * isolated values are returned unchanged.
 */
export function isolateBidi(text: string, mode: "ltr" | "auto" = "ltr"): string {
  if (!text || text === "—") return text;
  if ((text.startsWith(BIDI_LRI) || text.startsWith(BIDI_FSI)) && text.endsWith(BIDI_PDI)) {
    return text;
  }
  const open = mode === "auto" ? BIDI_FSI : BIDI_LRI;
  return `${open}${text}${BIDI_PDI}`;
}

/** Remove Unicode directional isolate control characters (`U+2066`–`U+2069`) from `text`. */
export function stripBidiIsolates(text: string): string {
  return text.replace(_BIDI_ISOLATE_RE, "");
}

function _maybeIsolateBidi(text: string, lang?: string | null): string {
  if (isRtlLang(lang) || isRtlDocument()) {
    return isolateBidi(text, "ltr");
  }
  return text;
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
  return _maybeIsolateBidi(_formatFixed(value, decimals, isGermanLang(lang), true), lang);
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
  return _maybeIsolateBidi(de ? `${num}\u00a0%` : `${num}%`, lang);
}

function _parseAirflowUnit(unit: unknown): AirflowUnit | null {
  if (typeof unit !== "string") return null;
  const trimmed = unit.trim();
  const upper = trimmed.toUpperCase();
  if (trimmed === "m³/h" || upper === "M3/H" || upper === "M³/H") return "m³/h";
  if (trimmed === "ft³/min" || upper === "CFM" || upper === "FT³/MIN" || upper === "FT3/MIN") {
    return "CFM";
  }
  if (upper === "L/S") return "L/s";
  return null;
}

function _parsePowerUnit(unit: unknown): PowerUnit | null {
  if (typeof unit !== "string") return null;
  const trimmed = unit.trim();
  const lower = trimmed.toLowerCase();
  if (lower === "kw") return "kW";
  if (lower === "w") return "W";
  return null;
}

/**
 * Resolve the active airflow display unit (`m³/h`, `CFM`, `L/s`) from an optional
 * Home Assistant entity's `unit_of_measurement` or `hass.config.unit_system.volume`.
 */
export function resolveAirflowUnit(
  hass?: HomeAssistant | null,
  entityId?: string | null,
): AirflowUnit {
  if (entityId) {
    const entityUnit = _parseAirflowUnit(
      ownGet(hass?.states, entityId)?.attributes?.unit_of_measurement,
    );
    if (entityUnit) return entityUnit;
  }
  const volumeUnit = hass?.config?.unit_system?.volume?.trim().toLowerCase();
  if (volumeUnit === "ft³" || volumeUnit === "ft3" || volumeUnit === "cfm") {
    return "CFM";
  }
  return "m³/h";
}

/**
 * Resolve the active power display unit (`W`, `kW`) from an optional
 * Home Assistant entity's `unit_of_measurement`, defaulting to `"W"`.
 */
export function resolvePowerUnit(hass?: HomeAssistant | null, entityId?: string | null): PowerUnit {
  if (entityId) {
    const entityUnit = _parsePowerUnit(
      ownGet(hass?.states, entityId)?.attributes?.unit_of_measurement,
    );
    if (entityUnit) return entityUnit;
  }
  return "W";
}

/** Convert a native `m³/h` airflow value to `m³/h`, `CFM`, or `L/s`. */
export function convertAirflow(m3h: number, unit: string | null | undefined = "m³/h"): number {
  if (!Number.isFinite(m3h)) return m3h;
  const u = _parseAirflowUnit(unit) ?? "m³/h";
  if (u === "CFM") return m3h * _M3H_TO_CFM;
  if (u === "L/s") return m3h / _M3H_PER_LS;
  return m3h;
}

/** Convert a native `W` power value to `W` or `kW`. */
export function convertPower(watts: number, unit: string | null | undefined = "W"): number {
  if (!Number.isFinite(watts)) return watts;
  const u = _parsePowerUnit(unit) ?? "W";
  if (u === "kW") return watts / 1000;
  return watts;
}

/** Format an airflow reading from native `m³/h` in `m³/h`, `CFM`, or `L/s`, or `—` when absent. */
export function formatAirflow(
  value: number | null | undefined,
  signed = false,
  lang?: string | null,
  unit: string | null | undefined = "m³/h",
): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  const u = _parseAirflowUnit(unit) ?? "m³/h";
  const converted = convertAirflow(value, u);
  if (!Number.isFinite(converted)) return "—";
  if (u === "L/s") {
    return _maybeIsolateBidi(
      `${_formatFixed(converted, 1, isGermanLang(lang), signed)}\u00a0${u}`,
      lang,
    );
  }
  const rounded = Math.round(converted) || 0;
  const absText =
    lang !== undefined && lang !== null
      ? _getIntegerFormatter(lang).format(Math.abs(rounded))
      : String(Math.abs(rounded));
  let formatted: string;
  if (rounded < 0) {
    formatted = `−${absText}\u00a0${u}`;
  } else {
    const sign = signed && rounded > 0 ? "+" : "";
    formatted = `${sign}${absText}\u00a0${u}`;
  }
  return _maybeIsolateBidi(formatted, lang);
}

/** Format a power reading from native `W` in `W` or `kW` with DIN 5008 spacing and BiDi isolation. */
export function formatPower(
  watts: number | null | undefined,
  decimals: number,
  lang: string | null | undefined,
  unit: string | null | undefined = "W",
): string {
  if (typeof watts !== "number" || !Number.isFinite(watts)) return "—";
  const u = _parsePowerUnit(unit) ?? "W";
  const converted = convertPower(watts, u);
  if (!Number.isFinite(converted)) return "—";
  return _maybeIsolateBidi(
    `${_formatFixed(converted, decimals, isGermanLang(lang), false)}\u00a0${u}`,
    lang,
  );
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

/** Resolve unified display units (`°C/°F/K`, `m³/h/CFM/L/s`, `W/kW`) for cards to consume. */
export function resolveDisplayUnits(
  hass?: HomeAssistant | null,
  entities?: DisplayUnitEntities | null,
): DisplayUnits {
  return {
    temperature: resolveTemperatureUnit(hass, entities?.temperature),
    airflow: resolveAirflowUnit(hass, entities?.airflow),
    power: resolvePowerUnit(hass, entities?.power),
  };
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
  return _maybeIsolateBidi(
    `${_formatFixed(converted, decimals, isGermanLang(lang), false)}\u00a0${u}`,
    lang,
  );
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
  return _maybeIsolateBidi(
    `${_formatFixed(scaled, decimals, isGermanLang(lang), true)}\u00a0${u}`,
    lang,
  );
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
