/** Locale-aware number & date formatters shared by all Meltem cards (EN `.`/`84.7%`, DE `,`/`84,7 %`). */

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

/** Format a compact number trimming trailing `.0` / `,0`, normalizing `-0` and using typographic minus. */
export function formatCompactDecimal(value: number, maxDecimals: number, lang: string): string {
  if (!Number.isFinite(value)) return "—";
  const fixed = value.toFixed(maxDecimals);
  const trimmed = (maxDecimals > 0 ? fixed.replace(/\.?0+$/, "") : fixed).replace(/^-0$/, "0");
  const normalized = _normalizeMinus(trimmed);
  return isGermanLang(lang) ? normalized.replace(".", ",") : normalized;
}

/** Format an integer with locale grouping (`12,480` EN, `12.480` DE); `—` when absent or not finite. */
export function formatInteger(value: number | null | undefined, lang: string): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  const rounded = Math.round(value);
  const safe = rounded === 0 ? 0 : rounded;
  return _normalizeMinus(_getIntegerFormatter(lang).format(safe));
}

/** Format a percentage with locale-appropriate spacing (`84.7%` EN, `84,7 %` DE). */
export function formatPercent(value: number, decimals: number, lang: string): string {
  if (!Number.isFinite(value)) return "—";
  const num = formatDecimal(value, decimals, lang);
  return isGermanLang(lang) ? `${num} %` : `${num}%`;
}

/** Format an integer airflow reading in m³/h (`40 m³/h`), or `—` when absent. */
export function formatAirflow(value: number | null | undefined, signed = false): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "—";
  const rounded = Math.round(value);
  if (rounded < 0) {
    return `−${Math.abs(rounded)} m³/h`;
  }
  const sign = signed && rounded > 0 ? "+" : "";
  return `${sign}${rounded} m³/h`;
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
