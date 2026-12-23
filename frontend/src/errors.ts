import { isGermanLang } from "./shared/format.ts";

/** Return a localized fallback error label when an error carries no message. */
export function defaultErrorFallback(lang?: string | null): string {
  return isGermanLang(lang) ? "Unbekannter Fehler" : "Unknown error";
}

/**
 * Extract a human-readable error message from Home Assistant WebSocket,
 * service-call, or native JavaScript error values.
 */
export function extractHaErrorMessage(
  err: unknown,
  fallback?: string,
  lang?: string | null,
): string {
  const resolvedFallback = fallback ?? defaultErrorFallback(lang);
  if (err instanceof Error) {
    const msg = err.message.trim();
    return msg || err.name || resolvedFallback;
  }
  if (typeof err === "string") {
    const trimmed = err.trim();
    return trimmed || resolvedFallback;
  }
  if (err && typeof err === "object") {
    const rec = err as Record<string, unknown>;
    if (typeof rec.message === "string" && rec.message.trim()) {
      return rec.message.trim();
    }
    const nested = rec.error;
    if (nested && typeof nested === "object") {
      const nestedMsg = (nested as Record<string, unknown>).message;
      if (typeof nestedMsg === "string" && nestedMsg.trim()) {
        return nestedMsg.trim();
      }
    }
    if (typeof nested === "string" && nested.trim()) {
      return nested.trim();
    }
    if (typeof rec.code === "string" && rec.code.trim()) {
      return rec.code.trim();
    }
    try {
      const serialized = JSON.stringify(err);
      if (serialized && serialized !== "{}") {
        return serialized;
      }
    } catch {
      // Circular or non-serializable error object — fall through to fallback.
    }
  }
  return resolvedFallback;
}
