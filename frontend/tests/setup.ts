/**
 * Global Vitest setup for Meltem Modbus Lit frontend tests.
 *
 * Enforces fault-isolated LIFO teardown after every test so a failure in one
 * cleanup step never skips remaining restorations or poisons subsequent tests
 * in the same worker.
 */

import { afterEach, vi } from "vitest";

import { dismissFallbackToast } from "../src/toast.ts";

// happy-dom provides a no-op IntersectionObserver stub; remove it by default so
// cards exercise their fallback path unless a test explicitly stubs one.
Reflect.deleteProperty(globalThis, "IntersectionObserver");

const _initialDocument = document;
const _initialHref = window.location.href;
const _initialUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
const _initialHistoryState: unknown = window.history.state;
const _initialDocLang = document.documentElement.getAttribute("lang");
const _initialHiddenDesc = Object.getOwnPropertyDescriptor(document, "hidden");
const _initialVisibilityDesc = Object.getOwnPropertyDescriptor(document, "visibilityState");

function _readDocument(): Document | null {
  try {
    return typeof document !== "undefined" && document !== null ? document : null;
  } catch {
    return null;
  }
}

function _readBody(doc: Document | null): HTMLElement | null {
  if (!doc) return null;
  try {
    return doc.body ?? null;
  } catch {
    return null;
  }
}

function _clearBody(body: HTMLElement): void {
  if (typeof body.replaceChildren === "function") {
    body.replaceChildren();
  } else {
    body.innerHTML = "";
  }
}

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

function _clearStorage(key: "localStorage" | "sessionStorage"): void {
  const host = typeof window !== "undefined" && window !== null ? window : globalThis;
  const storage = host[key];
  if (typeof storage?.clear === "function") {
    storage.clear();
  }
}

afterEach(() => {
  let hasErr = false;
  let firstErr: unknown;
  const recordError = (err: unknown): void => {
    if (!hasErr) {
      hasErr = true;
      firstErr = err;
    }
  };
  const runStep = (fn: () => void): void => {
    try {
      fn();
    } catch (err) {
      recordError(err);
    }
  };

  // 1. Unmount fallback toast and DOM first while any fake timers or global stubs
  // are still active so `disconnectedCallback` tears down cleanly (strict LIFO).
  const preDoc = _readDocument();
  const preBody = _readBody(preDoc);
  let preToastFailed = false;
  let hasPreBodyErr = false;
  let preBodyErr: unknown;

  try {
    dismissFallbackToast();
  } catch {
    preToastFailed = true;
  }
  if (preBody) {
    try {
      _clearBody(preBody);
    } catch (err) {
      hasPreBodyErr = true;
      preBodyErr = err;
    }
  }

  // 2. Restore timers, global stubs, mocks, and IntersectionObserver in isolated steps.
  runStep(() => {
    vi.useRealTimers();
  });
  runStep(() => {
    vi.unstubAllGlobals();
  });
  runStep(() => {
    vi.restoreAllMocks();
  });
  runStep(() => {
    Reflect.deleteProperty(globalThis, "IntersectionObserver");
  });

  // 3. Re-run fallback toast & body cleanup if `document` or `document.body` was
  // stubbed/spied during the test or if pre-unstub cleanup threw against stubs.
  const postDoc = _readDocument();
  const postBody = _readBody(postDoc);
  if (preToastFailed || postDoc !== preDoc) {
    runStep(dismissFallbackToast);
  }
  if (postBody && postBody !== preBody) {
    runStep(() => {
      _clearBody(postBody);
    });
  } else if (hasPreBodyErr) {
    recordError(preBodyErr);
    if (postBody && postBody.childNodes.length > 0) {
      runStep(() => {
        _clearBody(postBody);
      });
    }
  }
  if (postDoc !== _initialDocument) {
    runStep(() => {
      _clearBody(_initialDocument.body);
    });
  }

  // 4. Restore document visibility properties, `<html lang>`, history state, and Web Storage.
  runStep(() => {
    _restoreOwnProperty(_initialDocument, "hidden", _initialHiddenDesc);
  });
  runStep(() => {
    _restoreOwnProperty(_initialDocument, "visibilityState", _initialVisibilityDesc);
  });
  runStep(() => {
    if (_initialDocLang === null) {
      _initialDocument.documentElement.removeAttribute("lang");
    } else {
      _initialDocument.documentElement.setAttribute("lang", _initialDocLang);
    }
  });
  runStep(() => {
    if (window.location.href !== _initialHref || window.history.state !== _initialHistoryState) {
      window.history.replaceState(_initialHistoryState, "", _initialUrl);
    }
  });
  runStep(() => {
    _clearStorage("localStorage");
  });
  runStep(() => {
    _clearStorage("sessionStorage");
  });

  if (hasErr) {
    throw firstErr;
  }
});
