/**
 * Shared Toast / Snackbar Notification Helper.
 *
 * Primarily dispatches Home Assistant's native `hass-notification` event so
 * confirmations appear in HA's own snackbar. Outside HA's shell, renders an
 * accessible floating fallback toast inside a persistent live-region container
 * with hover/focus pause, 32-bit clamped timers, re-entrancy guards, and an
 * explicit localized close button.
 */

import { detectLang, isGermanLang, ownGet } from "./shared/format.ts";
import { unrefTimer } from "./shared/timer.ts";

export type ToastKind = "info" | "success" | "warning" | "error";

export interface ToastOptions {
  durationMs?: number;
  host?: EventTarget | null;
  kind?: ToastKind;
  disableFallback?: boolean;
  lang?: string | null;
}

export interface HassNotificationDetail {
  message: string;
  duration: number;
}

const DEFAULT_TOAST_DURATION_MS = 4000;
/** Maximum signed 32-bit timer delay in ms so `setTimeout` never overflows to 1 ms. */
export const MAX_TOAST_DURATION_MS = 2_147_483_647;
const MIN_RESUME_DISMISS_MS = 1000;
const FALLBACK_TOAST_LIVE_ID = "mv-fallback-toast-live";
const FALLBACK_TOAST_ID = "mv-fallback-toast";
const SVG_NS = "http://www.w3.org/2000/svg";
const DOCUMENT_NODE = 9;

/**
 * WCAG 2.1 AA accent mixes aligned with `MV_TOKENS` (`styles/tokens.ts`):
 * darken bright HA accents on light surfaces and brighten them on dark surfaces.
 */
const TOAST_ACCENTS: Readonly<Record<ToastKind, string>> = {
  info: "color-mix(in srgb, var(--primary-color, #03a9f4) 68%, var(--primary-text-color, #f5f5f5))",
  success:
    "color-mix(in srgb, var(--success-color, #10b981) 72%, var(--primary-text-color, #f5f5f5))",
  warning:
    "color-mix(in srgb, var(--warning-color, #ffa600) 64%, var(--primary-text-color, #f5f5f5))",
  error: "var(--error-color, #e53935)",
};

let _fallbackTimer: ReturnType<typeof setTimeout> | null = null;
let _activeToastEl: HTMLDivElement | null = null;
let _cleanupKeydown: (() => void) | null = null;
let _toastGeneration = 0;

function _resolveToastKind(kind: unknown): ToastKind {
  if (typeof kind === "string" && Object.hasOwn(TOAST_ACCENTS, kind)) {
    return kind as ToastKind;
  }
  return "info";
}

function _resolveToastIsGerman(doc: Document | null, explicitLang?: string | null): boolean {
  const cleanExplicit = typeof explicitLang === "string" ? explicitLang.trim() : "";
  if (cleanExplicit) return isGermanLang(cleanExplicit);
  const docLang =
    typeof doc?.documentElement?.lang === "string" ? doc.documentElement.lang.trim() : "";
  if (docLang) return isGermanLang(docLang);
  return isGermanLang(detectLang(undefined, undefined, undefined, { includeBrowser: true }));
}

function _isNode(target: EventTarget): target is Node {
  const candidate = target as Partial<Node>;
  return typeof candidate.nodeType === "number" && typeof candidate.isConnected === "boolean";
}

function _resolveHostDocument(host: EventTarget | null | undefined): Document | null {
  if (host) {
    if (_isNode(host)) {
      return host.nodeType === DOCUMENT_NODE ? (host as Document) : host.ownerDocument;
    }
    const doc = (host as Partial<Window>).document;
    if (doc && typeof doc.querySelector === "function") {
      return doc;
    }
  }
  return typeof document !== "undefined" ? document : null;
}

function _resolveCustomEventCtor(targetWindow: Window | null): typeof CustomEvent | null {
  const winCtor = (targetWindow as { CustomEvent?: typeof CustomEvent } | null)?.CustomEvent;
  if (typeof winCtor === "function") return winCtor;
  return typeof CustomEvent === "function" ? CustomEvent : null;
}

function _hasHomeAssistantShell(doc: Document | null): boolean {
  if (doc?.querySelector("home-assistant")) return true;
  if (typeof document !== "undefined" && doc !== document) {
    return Boolean(document.querySelector("home-assistant"));
  }
  return false;
}

function _ensureFallbackLiveContainer(
  doc: Document,
  isError: boolean,
  isGerman: boolean,
): HTMLDivElement {
  let container = doc.getElementById(FALLBACK_TOAST_LIVE_ID) as HTMLDivElement | null;
  if (!container) {
    container = doc.createElement("div");
    container.id = FALLBACK_TOAST_LIVE_ID;
    container.className = "mv-fallback-toast-live";
    container.setAttribute("role", "region");
    container.setAttribute("aria-atomic", "true");
    container.style.cssText = [
      "position: fixed",
      "bottom: 20px",
      "left: 50%",
      "transform: translateX(-50%)",
      "z-index: 9999",
      "max-width: min(92vw, 460px)",
      "pointer-events: none",
    ].join("; ");
    doc.body.appendChild(container);
  }
  container.setAttribute("aria-label", isGerman ? "Benachrichtigungen" : "Notifications");
  container.setAttribute("aria-live", isError ? "assertive" : "polite");
  return container;
}

function _createCloseButton(
  doc: Document,
  isGerman: boolean,
  onDismiss: () => void,
): HTMLButtonElement {
  const btn = doc.createElement("button");
  btn.type = "button";
  btn.className = "mv-fallback-toast-close";
  btn.setAttribute("aria-label", isGerman ? "Schließen" : "Close");
  btn.style.cssText = [
    "appearance: none",
    "box-sizing: border-box",
    "display: inline-flex",
    "align-items: center",
    "justify-content: center",
    "min-width: 24px",
    "min-height: 24px",
    "width: 24px",
    "height: 24px",
    "margin: 0",
    "padding: 0",
    "margin-inline-start: auto",
    "border: none",
    "border-radius: 9999px",
    "background: transparent",
    "color: inherit",
    "cursor: pointer",
    "flex-shrink: 0",
  ].join("; ");

  const svg = doc.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 16 16");
  svg.setAttribute("width", "14");
  svg.setAttribute("height", "14");
  svg.setAttribute("aria-hidden", "true");
  svg.style.display = "block";

  const path = doc.createElementNS(SVG_NS, "path");
  path.setAttribute("d", "M4 4l8 8M12 4l-8 8");
  path.setAttribute("stroke", "currentColor");
  path.setAttribute("stroke-width", "1.8");
  path.setAttribute("stroke-linecap", "round");
  svg.appendChild(path);
  btn.appendChild(svg);

  btn.addEventListener("click", (ev) => {
    ev.stopPropagation();
    onDismiss();
  });
  return btn;
}

function _dismissFallbackToast(extraDoc?: Document | null): void {
  _toastGeneration += 1;
  if (_fallbackTimer !== null) {
    clearTimeout(_fallbackTimer);
    _fallbackTimer = null;
  }
  if (_cleanupKeydown !== null) {
    _cleanupKeydown();
    _cleanupKeydown = null;
  }
  if (_activeToastEl !== null) {
    _activeToastEl.remove();
    _activeToastEl = null;
  }
  extraDoc?.getElementById(FALLBACK_TOAST_ID)?.remove();
  if (typeof document !== "undefined" && extraDoc !== document) {
    document.getElementById(FALLBACK_TOAST_ID)?.remove();
  }
}

export function dismissFallbackToast(): void {
  _dismissFallbackToast();
}

function _renderFallbackToast(
  doc: Document | null,
  message: string,
  kind: ToastKind,
  durationMs: number,
  explicitLang?: string | null,
): void {
  if (!doc?.body) return;
  _dismissFallbackToast(doc);

  const isError = kind === "error";
  const isGerman = _resolveToastIsGerman(doc, explicitLang);
  const liveContainer = _ensureFallbackLiveContainer(doc, isError, isGerman);

  const el = doc.createElement("div");
  el.id = FALLBACK_TOAST_ID;
  el.className = `mv-fallback-toast is-${kind}`;
  el.setAttribute("role", isError ? "alert" : "status");
  el.setAttribute("aria-live", isError ? "assertive" : "polite");
  el.setAttribute("aria-atomic", "true");

  el.style.cssText = [
    "box-sizing: border-box",
    "display: inline-flex",
    "align-items: center",
    "gap: 10px",
    "max-width: 100%",
    "padding: 10px 12px 10px 16px",
    "border-radius: 12px",
    "background: var(--ha-card-background, var(--card-background-color, #1f242c))",
    "color: var(--primary-text-color, #f5f5f5)",
    "border-width: 1px",
    "border-style: solid",
    "border-color: var(--divider-color, rgba(255, 255, 255, 0.14))",
    `border-inline-start: 4px solid ${ownGet(TOAST_ACCENTS, kind) ?? TOAST_ACCENTS.info}`,
    "box-shadow: 0 6px 20px rgba(0, 0, 0, 0.28)",
    "font-size: var(--ha-font-size-m, 0.875rem)",
    "line-height: var(--ha-line-height-normal, 1.45)",
    "overflow-wrap: anywhere",
    "pointer-events: auto",
    "cursor: pointer",
  ].join("; ");

  const dismissIfCurrent = (): void => {
    if (_activeToastEl === el) {
      _dismissFallbackToast(doc);
    }
  };

  const textEl = doc.createElement("span");
  textEl.textContent = message;
  const closeBtn = _createCloseButton(doc, isGerman, dismissIfCurrent);
  el.append(textEl, closeBtn);

  el.addEventListener("click", dismissIfCurrent);

  let hovered = false;
  let focused = false;
  let remainingMs = durationMs;
  let timerStartedAt = 0;

  const scheduleDismiss = (delayMs: number): void => {
    if (_fallbackTimer !== null) {
      clearTimeout(_fallbackTimer);
      _fallbackTimer = null;
    }
    if (_activeToastEl !== el || delayMs <= 0 || hovered || focused) return;
    timerStartedAt = Date.now();
    _fallbackTimer = unrefTimer(
      setTimeout(dismissIfCurrent, Math.min(delayMs, MAX_TOAST_DURATION_MS)),
    );
  };

  const pauseDismiss = (): void => {
    if (_fallbackTimer === null) return;
    clearTimeout(_fallbackTimer);
    _fallbackTimer = null;
    const elapsed = Math.max(0, Date.now() - timerStartedAt);
    const minResume = Math.min(durationMs, MIN_RESUME_DISMISS_MS);
    remainingMs = Math.max(minResume, remainingMs - elapsed);
  };

  if (durationMs > 0) {
    el.addEventListener("mouseenter", () => {
      hovered = true;
      pauseDismiss();
    });
    el.addEventListener("mouseleave", () => {
      hovered = false;
      if (!focused) {
        scheduleDismiss(remainingMs);
      }
    });
    el.addEventListener("focusin", () => {
      focused = true;
      pauseDismiss();
    });
    el.addEventListener("focusout", (ev: FocusEvent) => {
      const next = ev.relatedTarget;
      if (next && _isNode(next) && el.contains(next)) {
        return;
      }
      focused = false;
      if (!hovered) {
        scheduleDismiss(remainingMs);
      }
    });
  }

  const onKeyDown = (ev: KeyboardEvent): void => {
    if (
      ev.key !== "Escape" ||
      ev.defaultPrevented ||
      ev.isComposing ||
      ev.repeat ||
      ev.altKey ||
      ev.ctrlKey ||
      ev.metaKey ||
      ev.shiftKey
    ) {
      return;
    }
    dismissIfCurrent();
  };

  liveContainer.appendChild(el);
  _activeToastEl = el;
  doc.addEventListener("keydown", onKeyDown);
  _cleanupKeydown = () => {
    doc.removeEventListener("keydown", onKeyDown);
  };

  if (durationMs > 0) {
    scheduleDismiss(durationMs);
  }
}

function _dispatchNotification(
  host: EventTarget | null | undefined,
  targetWindow: Window | null,
  detail: HassNotificationDetail,
): void {
  const EventCtor = _resolveCustomEventCtor(targetWindow);
  if (!EventCtor) return;

  const makeEvent = (): CustomEvent<HassNotificationDetail> =>
    new EventCtor<HassNotificationDetail>("hass-notification", {
      bubbles: true,
      composed: true,
      detail,
    });

  let reachedWindow = false;
  if (host && typeof host.dispatchEvent === "function") {
    const ev = makeEvent();
    if (host === targetWindow) {
      host.dispatchEvent(ev);
      reachedWindow = true;
    } else if (targetWindow && typeof targetWindow.addEventListener === "function") {
      // A capture-phase probe on `targetWindow` fires before target/bubble listeners
      // (even if `<home-assistant>` calls `stopPropagation()`), accurately detecting
      // whether `host` bubbles to `targetWindow` across Shadow DOM and sub-documents.
      const onCapture = (incoming: Event): void => {
        if (incoming === ev) reachedWindow = true;
      };
      targetWindow.addEventListener("hass-notification", onCapture, true);
      try {
        host.dispatchEvent(ev);
      } finally {
        targetWindow.removeEventListener("hass-notification", onCapture, true);
      }
    } else {
      host.dispatchEvent(ev);
    }
  }

  if (!reachedWindow && targetWindow && typeof targetWindow.dispatchEvent === "function") {
    targetWindow.dispatchEvent(makeEvent());
  }
}

export function showToast(message: string, options?: ToastOptions | null): void {
  const clean = String(message ?? "").trim();
  if (!clean) return;

  const opts = options ?? {};
  const durationMs =
    typeof opts.durationMs === "number" && Number.isFinite(opts.durationMs) && opts.durationMs >= 0
      ? Math.min(opts.durationMs, MAX_TOAST_DURATION_MS) + 0
      : DEFAULT_TOAST_DURATION_MS;
  const kind = _resolveToastKind(opts.kind);
  const detail: HassNotificationDetail = { message: clean, duration: durationMs };

  const host = opts.host;
  const doc = _resolveHostDocument(host);
  const targetWindow = doc?.defaultView ?? (typeof window !== "undefined" ? window : null);

  // Snapshot generation before dispatch so re-entrant listener toasts or dismissals win.
  const generation = ++_toastGeneration;
  _dispatchNotification(host, targetWindow, detail);

  if (generation === _toastGeneration && !opts.disableFallback && !_hasHomeAssistantShell(doc)) {
    _renderFallbackToast(doc, clean, kind, durationMs, opts.lang);
  }
}
