import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";
import type { BrowserCommand } from "vitest/node";

type ReducedMotionMode = "reduce" | "no-preference" | null;
type ForcedColorsMode = "active" | "none" | null;

const VISUAL_REGRESSION_TEST = "frontend/tests/browser/visual_regression.browser.test.ts";
const updatingSnapshots = process.argv.includes("--update") || process.argv.includes("-u");

function isReducedMotionMode(value: unknown): value is ReducedMotionMode {
  return value === "reduce" || value === "no-preference" || value === null;
}

function isForcedColorsMode(value: unknown): value is ForcedColorsMode {
  return value === "active" || value === "none" || value === null;
}

const setReducedMotion: BrowserCommand<[mode: ReducedMotionMode], void> = async (ctx, mode) => {
  // Validate across the browser->Node RPC boundary so Playwright cannot silently ignore `undefined`.
  const rawMode: unknown = mode;
  if (!isReducedMotionMode(rawMode)) {
    const received = typeof rawMode === "string" ? JSON.stringify(rawMode) : String(rawMode);
    throw new TypeError(
      `setReducedMotion expected "reduce", "no-preference", or null; got ${received}`,
    );
  }
  await ctx.page.emulateMedia({ reducedMotion: rawMode });
};

const setForcedColors: BrowserCommand<[mode: ForcedColorsMode], void> = async (ctx, mode) => {
  const rawMode: unknown = mode;
  if (!isForcedColorsMode(rawMode)) {
    const received = typeof rawMode === "string" ? JSON.stringify(rawMode) : String(rawMode);
    throw new TypeError(`setForcedColors expected "active", "none", or null; got ${received}`);
  }
  await ctx.page.emulateMedia({ forcedColors: rawMode });
};

export default defineConfig({
  optimizeDeps: {
    include: ["lit", "lit/directive.js", "lit/directives/live.js"],
  },
  test: {
    testTimeout: 15000,
    include: ["frontend/tests/browser/**/*.browser.test.ts"],
    // Canonical baselines are Linux-only; fail closed on Linux and skip elsewhere unless updating.
    exclude: process.platform === "linux" || updatingSnapshots ? [] : [VISUAL_REGRESSION_TEST],
    browser: {
      enabled: true,
      headless: true,
      provider: playwright({
        contextOptions: {
          timezoneId: "UTC",
        },
      }),
      commands: {
        setReducedMotion,
        setForcedColors,
      },
      instances: [{ browser: "chromium" }],
    },
  },
});
