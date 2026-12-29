import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";
import type { BrowserCommand } from "vitest/node";

type ReducedMotionMode = "reduce" | "no-preference" | null;

const VISUAL_REGRESSION_TEST = "frontend/tests/browser/visual_regression.browser.test.ts";
const VISUAL_BASELINES_DIR = resolve(
  import.meta.dirname,
  "frontend/tests/browser/__screenshots__/visual_regression.browser.test.ts",
);
const updatingSnapshots = process.argv.includes("--update") || process.argv.includes("-u");
const hasPlatformVisualBaselines =
  existsSync(VISUAL_BASELINES_DIR) &&
  readdirSync(VISUAL_BASELINES_DIR).some((file) => file.endsWith(`-${process.platform}.png`));

function isReducedMotionMode(value: unknown): value is ReducedMotionMode {
  return value === "reduce" || value === "no-preference" || value === null;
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

export default defineConfig({
  optimizeDeps: {
    include: ["lit", "lit/directive.js", "lit/directives/live.js"],
  },
  test: {
    testTimeout: 15000,
    include: ["frontend/tests/browser/**/*.browser.test.ts"],
    exclude: updatingSnapshots || hasPlatformVisualBaselines ? [] : [VISUAL_REGRESSION_TEST],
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
      },
      instances: [{ browser: "chromium" }],
    },
  },
});
