/**
 * Global Vitest setup for Meltem Modbus Lit frontend tests.
 */

import { afterEach, vi } from "vitest";

import { dismissFallbackToast } from "../src/toast.ts";

// happy-dom provides a no-op IntersectionObserver stub; remove it by default so
// cards exercise their fallback path unless a test explicitly stubs one.
Reflect.deleteProperty(globalThis, "IntersectionObserver");

const _initialDocument = document;
const _initialHref = window.location.href;
const _initialUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
const _initialDocLang = document.documentElement.getAttribute("lang");
const _initialHiddenDesc = Object.getOwnPropertyDescriptor(document, "hidden");
const _initialVisibilityDesc = Object.getOwnPropertyDescriptor(document, "visibilityState");

function _restoreOwnProperty(
  target: object,
  key: PropertyKey,
  original: PropertyDescriptor | undefined,
): void {
  if (original) {
    Object.defineProperty(target, key, original);
  } else if (Object.hasOwn(target, key)) {
    Reflect.deleteProperty(target, key);
  }
}

afterEach(() => {
  let clearedInitialDom = false;
  try {
    // Unmount fallback toast and DOM first while any fake timers or global stubs
    // are still active so `disconnectedCallback` tears down cleanly.
    dismissFallbackToast();
    if (typeof document !== "undefined" && typeof document?.body?.replaceChildren === "function") {
      if (document === _initialDocument) {
        clearedInitialDom = true;
      }
      document.body.replaceChildren();
    }
  } finally {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(globalThis, "IntersectionObserver");
    vi.restoreAllMocks();

    if (!clearedInitialDom) {
      dismissFallbackToast();
      _initialDocument.body.replaceChildren();
    }

    _restoreOwnProperty(_initialDocument, "hidden", _initialHiddenDesc);
    _restoreOwnProperty(_initialDocument, "visibilityState", _initialVisibilityDesc);
    if (_initialDocLang === null) {
      _initialDocument.documentElement.removeAttribute("lang");
    } else {
      _initialDocument.documentElement.setAttribute("lang", _initialDocLang);
    }
    if (window.location.href !== _initialHref || window.history.state !== null) {
      window.history.replaceState(null, "", _initialUrl);
    }
    window.localStorage.clear();
    window.sessionStorage.clear();
  }
});
