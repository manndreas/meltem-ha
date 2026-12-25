/**
 * Global Vitest setup for Meltem Modbus Lit frontend tests.
 */

import { afterEach, vi } from "vitest";

import { dismissFallbackToast } from "../src/toast.ts";

Reflect.deleteProperty(globalThis, "IntersectionObserver");

afterEach(() => {
  // Unmount DOM and fallback toast first while any fake timers or global stubs
  // are still active so `disconnectedCallback` tears down cleanly.
  dismissFallbackToast();
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(globalThis, "IntersectionObserver");
  vi.restoreAllMocks();
  window.localStorage.clear();
});
