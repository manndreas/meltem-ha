/**
 * Global Vitest setup for Meltem Modbus Lit frontend tests.
 */

import { afterEach } from "vitest";

import { dismissFallbackToast } from "../src/toast.ts";

Reflect.deleteProperty(globalThis, "IntersectionObserver");

afterEach(() => {
  dismissFallbackToast();
  document.body.innerHTML = "";
});
