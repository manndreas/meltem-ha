/**
 * Shared Toast / Snackbar Notification Helper.
 *
 * Primarily dispatches Home Assistant's native `hass-notification` event so
 * confirmations appear in HA's own snackbar. Outside HA's shell, renders a
 * lightweight floating fallback toast in `document.body`.
 */

export type ToastKind = "info" | "success" | "warning" | "error";

export interface ToastOptions {
  durationMs?: number;
  host?: EventTarget | null;
  kind?: ToastKind;
  disableFallback?: boolean;
}

const DEFAULT_TOAST_DURATION_MS = 4000;
const FALLBACK_TOAST_ID = "mv-fallback-toast";

let _fallbackTimer: ReturnType<typeof setTimeout> | null = null;

function _hasHomeAssistantShell(): boolean {
  if (typeof document === "undefined") return false;
  return Boolean(document.querySelector("home-assistant"));
}

export function dismissFallbackToast(): void {
  if (_fallbackTimer !== null) {
    clearTimeout(_fallbackTimer);
    _fallbackTimer = null;
  }
  if (typeof document !== "undefined") {
    document.getElementById(FALLBACK_TOAST_ID)?.remove();
  }
}

function _renderFallbackToast(message: string, kind: ToastKind, durationMs: number): void {
  if (typeof document === "undefined" || !document.body) return;
  dismissFallbackToast();

  const el = document.createElement("div");
  el.id = FALLBACK_TOAST_ID;
  el.className = `mv-fallback-toast is-${kind}`;
  el.setAttribute("role", "status");
  el.setAttribute("aria-live", "polite");
  el.textContent = message;

  const accent =
    kind === "success"
      ? "var(--success-color, #2e7d32)"
      : kind === "warning"
        ? "var(--warning-color, #ed6c02)"
        : kind === "error"
          ? "var(--error-color, #d32f2f)"
          : "var(--primary-color, #03a9f4)";

  el.style.cssText = [
    "position: fixed",
    "bottom: 20px",
    "left: 50%",
    "transform: translateX(-50%)",
    "z-index: 9999",
    "max-width: min(92vw, 460px)",
    "padding: 10px 16px",
    "border-radius: 10px",
    "background: var(--card-background-color, #1f242c)",
    "color: var(--primary-text-color, #f5f5f5)",
    `border-inline-start: 4px solid ${accent}`,
    "box-shadow: 0 6px 20px rgba(0, 0, 0, 0.28)",
    "font-size: 0.875rem",
    "line-height: 1.4",
    "pointer-events: auto",
  ].join("; ");

  document.body.appendChild(el);

  if (durationMs > 0 && typeof setTimeout === "function") {
    _fallbackTimer = setTimeout(() => {
      _fallbackTimer = null;
      el.remove();
    }, durationMs);
    const timerHandle = _fallbackTimer as unknown as { unref?: () => void };
    timerHandle.unref?.();
  }
}

export function showToast(message: string, options: ToastOptions = {}): void {
  const clean = String(message ?? "").trim();
  if (!clean) return;

  const durationMs =
    typeof options.durationMs === "number" &&
    Number.isFinite(options.durationMs) &&
    options.durationMs >= 0
      ? options.durationMs
      : DEFAULT_TOAST_DURATION_MS;
  const kind: ToastKind = options.kind ?? "info";

  const makeEvent = (): Event | null => {
    if (typeof CustomEvent === "undefined") return null;
    return new CustomEvent("hass-notification", {
      bubbles: true,
      composed: true,
      detail: {
        message: clean,
        duration: durationMs,
      },
    });
  };

  let dispatchedToWindow = false;
  const host = options.host;
  if (host && typeof host.dispatchEvent === "function") {
    const ev = makeEvent();
    if (ev) {
      host.dispatchEvent(ev);
      if (typeof Node !== "undefined" && host instanceof Node && host.isConnected) {
        dispatchedToWindow = true;
      }
    }
  }
  if (
    !dispatchedToWindow &&
    typeof window !== "undefined" &&
    typeof window.dispatchEvent === "function"
  ) {
    const ev = makeEvent();
    if (ev) {
      window.dispatchEvent(ev);
    }
  }

  if (!options.disableFallback && !_hasHomeAssistantShell()) {
    _renderFallbackToast(clean, kind, durationMs);
  }
}
