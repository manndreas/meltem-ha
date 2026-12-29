/**
 * Home Assistant WebSocket, REST/service-call, and native JavaScript error
 * normalization and localization helpers shared across Meltem controllers and cards.
 */

import { isGermanLang } from "./shared/format.ts";

const _MAX_NESTING_DEPTH = 6;
const _WHITESPACE_CTRL_RE = /[\r\n\t\v\f\u2028\u2029]+/g;
const _CONTROL_CHARS_RE = /\p{Cc}+/gu;
const _MULTI_SPACE_RE = / {2,}/g;
const _NESTED_ERROR_KEYS = ["error", "body", "cause"] as const;
const _ENVELOPE_KEYS = new Set<string>(["message", "code", ..._NESTED_ERROR_KEYS]);

interface _LocalizedHaErrorSpec {
  readonly en: string;
  readonly de: string;
  readonly genericMessages?: readonly string[];
}

const _TIMEOUT_ERROR_SPEC: _LocalizedHaErrorSpec = {
  en: "Request timed out",
  de: "Zeitüberschreitung der Anfrage",
  genericMessages: ["timeout", "request timed out", "timed out"],
};

const _CONNECTION_ERROR_SPEC: _LocalizedHaErrorSpec = {
  en: "Connection to Home Assistant lost",
  de: "Verbindung zu Home Assistant verloren",
  genericMessages: ["connection lost", "disconnected", "cannot connect"],
};

const _LOCALIZED_HA_ERRORS: Readonly<Record<string, _LocalizedHaErrorSpec>> = {
  unauthorized: {
    en: "Unauthorized",
    de: "Nicht autorisiert",
    genericMessages: ["unauthorized"],
  },
  not_found: {
    en: "Not found",
    de: "Nicht gefunden",
    genericMessages: ["not found", "entity not found", "service not found"],
  },
  invalid_format: {
    en: "Invalid request format",
    de: "Ungültiges Anfrageformat",
    genericMessages: ["invalid format", "message incorrectly formatted"],
  },
  home_assistant_error: {
    en: "Home Assistant error",
    de: "Home-Assistant-Fehler",
    genericMessages: ["home assistant error"],
  },
  unknown_error: {
    en: "Unknown error",
    de: "Unbekannter Fehler",
    genericMessages: ["unknown error"],
  },
  unknown_command: {
    en: "Unknown command",
    de: "Unbekannter Befehl",
    genericMessages: ["unknown command"],
  },
  service_validation_error: {
    en: "Invalid service parameters",
    de: "Ungültige Dienstparameter",
    genericMessages: ["service validation error"],
  },
  too_many_subscriptions: {
    en: "Maximum Meltem subscriptions per connection reached",
    de: "Maximale Anzahl an Meltem-Abonnements pro Verbindung erreicht",
    genericMessages: ["maximum meltem subscriptions per connection reached"],
  },
  not_loaded: {
    en: "Meltem integration is not loaded",
    de: "Die Meltem-Integration ist nicht geladen",
    genericMessages: ["meltem integration is not loaded"],
  },
  invalid_unit: {
    en: "Meltem unit not found",
    de: "Meltem-Gerät nicht gefunden",
    genericMessages: ["meltem unit not found"],
  },
  invalid_input: {
    en: "Invalid input",
    de: "Ungültige Eingabe",
    genericMessages: ["invalid input"],
  },
  already_running: {
    en: "Self-test already running",
    de: "Selbsttest läuft bereits",
    genericMessages: ["self-test already running"],
  },
  store_unavailable: {
    en: "Filter maintenance store is unavailable",
    de: "Filterwartungsspeicher ist nicht verfügbar",
    genericMessages: ["filter maintenance store is unavailable"],
  },
  timeout: _TIMEOUT_ERROR_SPEC,
  timeouterror: _TIMEOUT_ERROR_SPEC,
  connection_lost: _CONNECTION_ERROR_SPEC,
  disconnected: _CONNECTION_ERROR_SPEC,
  cannot_connect: _CONNECTION_ERROR_SPEC,
  econnreset: _CONNECTION_ERROR_SPEC,
  network_error: _CONNECTION_ERROR_SPEC,
  networkerror: _CONNECTION_ERROR_SPEC,
};

function _normalizeErrorText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value
    .replace(_WHITESPACE_CTRL_RE, " ")
    .replace(_CONTROL_CHARS_RE, "")
    .replace(_MULTI_SPACE_RE, " ")
    .trim();
  return cleaned || null;
}

function _lookupLocalizedSpec(code: string | null | undefined): _LocalizedHaErrorSpec | null {
  const normalized = _normalizeErrorText(code)?.toLowerCase();
  if (!normalized || !Object.hasOwn(_LOCALIZED_HA_ERRORS, normalized)) {
    return null;
  }
  return _LOCALIZED_HA_ERRORS[normalized];
}

function _formatSpec(spec: _LocalizedHaErrorSpec, lang?: string | null): string {
  return isGermanLang(lang) ? spec.de : spec.en;
}

function _isGenericMessageForSpec(message: string, spec: _LocalizedHaErrorSpec): boolean {
  if (!spec.genericMessages) return false;
  const normalized = message.toLowerCase().replace(/\.+$/, "").trim();
  return spec.genericMessages.includes(normalized);
}

function _readProp(obj: object, key: string): unknown {
  try {
    return (obj as Record<string, unknown>)[key];
  } catch {
    return undefined;
  }
}

function _isErrorLike(value: object): boolean {
  try {
    if (value instanceof Error) return true;
    const tag = Object.prototype.toString.call(value);
    return tag === "[object Error]" || tag === "[object DOMException]";
  } catch {
    return false;
  }
}

function _directCode(value: object): string | null {
  return _normalizeErrorText(_readProp(value, "code"));
}

function _directErrorName(value: object): string | null {
  return _isErrorLike(value) ? _normalizeErrorText(_readProp(value, "name")) : null;
}

function _walkNested(
  value: object,
  extractDirect: (obj: object) => string | null,
  seen: WeakSet<object> = new WeakSet(),
  depth = 0,
): string | null {
  if (depth >= _MAX_NESTING_DEPTH || seen.has(value)) return null;
  seen.add(value);

  const direct = extractDirect(value);
  if (direct) return direct;

  for (const key of _NESTED_ERROR_KEYS) {
    const nested = _readProp(value, key);
    if (nested && typeof nested === "object") {
      const found = _walkNested(nested, extractDirect, seen, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

function _extractMessage(value: unknown, seen: WeakSet<object>, depth: number): string | null {
  if (typeof value === "string") {
    return _normalizeErrorText(value);
  }
  if (!value || typeof value !== "object") return null;
  if (depth >= _MAX_NESTING_DEPTH || seen.has(value)) return null;
  seen.add(value);

  const direct = _normalizeErrorText(_readProp(value, "message"));
  if (direct) return direct;

  const nestedError = _readProp(value, "error");
  if (nestedError && typeof nestedError === "object") {
    const nestedMsg = _extractMessage(nestedError, seen, depth + 1);
    if (nestedMsg) return nestedMsg;
  }

  // HA REST / `callApi` failures attach `{ error: "Response error: 400", body: { message } }`;
  // prefer a structured or textual `body` detail over the generic string `error` header.
  const bodyMsg = _extractMessage(_readProp(value, "body"), seen, depth + 1);
  if (bodyMsg) return bodyMsg;

  const stringError = _normalizeErrorText(nestedError);
  if (stringError) return stringError;

  return _extractMessage(_readProp(value, "cause"), seen, depth + 1);
}

function _hasExtraPayload(
  value: object,
  seen: WeakSet<object> = new WeakSet(),
  depth = 0,
): boolean {
  if (depth >= _MAX_NESTING_DEPTH || seen.has(value) || _isErrorLike(value)) return false;
  seen.add(value);
  let keys: string[];
  try {
    keys = Object.keys(value);
  } catch {
    return false;
  }
  for (const key of keys) {
    if (!_ENVELOPE_KEYS.has(key)) return true;
    const nested = _readProp(value, key);
    if (nested && typeof nested === "object" && _hasExtraPayload(nested, seen, depth + 1)) {
      return true;
    }
  }
  return false;
}

function _serializeFallback(err: object): string | null {
  if (!_hasExtraPayload(err)) return null;
  try {
    const serialized = _normalizeErrorText(JSON.stringify(err));
    if (serialized && serialized !== "{}" && serialized !== "[]") {
      return serialized;
    }
  } catch {
    // Circular or non-serializable error object — fall through to fallback.
  }
  return null;
}

/** Return a localized fallback error label when an error carries no message. */
export function defaultErrorFallback(lang?: string | null): string {
  return isGermanLang(lang) ? "Unbekannter Fehler" : "Unknown error";
}

/**
 * Extract a normalized Home Assistant WebSocket or API error code
 * (e.g. `"unknown_command"`, `"invalid_format"`) from direct or nested error values.
 */
export function extractHaErrorCode(err: unknown): string | null {
  if (!err || typeof err !== "object") return null;
  return _walkNested(err, _directCode);
}

/**
 * Return a localized human-readable message for a known Home Assistant WebSocket,
 * core, or connection error code, or `null` when `code` is unrecognized.
 */
export function localizeHaErrorCode(
  code: string | null | undefined,
  lang?: string | null,
): string | null {
  const spec = _lookupLocalizedSpec(code);
  return spec ? _formatSpec(spec, lang) : null;
}

/**
 * Extract a human-readable, localized error message from Home Assistant WebSocket,
 * REST/service-call, or native JavaScript error values.
 */
export function extractHaErrorMessage(
  err: unknown,
  fallback?: string | null,
  lang?: string | null,
): string {
  const resolvedFallback = _normalizeErrorText(fallback) ?? defaultErrorFallback(lang);
  if (typeof err === "string") {
    return _normalizeErrorText(err) ?? resolvedFallback;
  }
  if (!err || typeof err !== "object") {
    return resolvedFallback;
  }

  const code = extractHaErrorCode(err);
  const codeSpec = _lookupLocalizedSpec(code);
  const msg = _extractMessage(err, new WeakSet(), 0);
  if (msg) {
    if (codeSpec && _isGenericMessageForSpec(msg, codeSpec)) {
      return _formatSpec(codeSpec, lang);
    }
    return msg;
  }
  if (code) {
    return codeSpec ? _formatSpec(codeSpec, lang) : code;
  }

  const errName = _walkNested(err, _directErrorName);
  if (errName) {
    const nameSpec = _lookupLocalizedSpec(errName);
    return nameSpec ? _formatSpec(nameSpec, lang) : errName;
  }

  return _serializeFallback(err) ?? resolvedFallback;
}
