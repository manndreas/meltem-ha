import { existsSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";
import type { BrowserCommand } from "vitest/node";

const VISUAL_REGRESSION_TEST = "frontend/tests/browser/visual_regression.browser.test.ts";
const VISUAL_BASELINES_DIR = resolve(
  import.meta.dirname,
  "frontend/tests/browser/__screenshots__/visual_regression.browser.test.ts",
);
const updatingSnapshots = process.argv.includes("--update") || process.argv.includes("-u");
const hasPlatformVisualBaselines =
  existsSync(VISUAL_BASELINES_DIR) &&
  readdirSync(VISUAL_BASELINES_DIR).some((file) => file.endsWith(`-${process.platform}.png`));

const setReducedMotion: BrowserCommand<[mode: "reduce" | "no-preference" | null], void> = async (
  ctx,
  mode,
) => {
  await ctx.page.emulateMedia({ reducedMotion: mode });
};

export default defineConfig({
  optimizeDeps: {
    include: ["lit", "lit/directive.js", "lit/directives/live.js"],
  },
  test: {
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
