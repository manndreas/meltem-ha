import { playwright } from "@vitest/browser-playwright";
import { defineConfig } from "vitest/config";
import type { BrowserCommand } from "vitest/node";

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
    browser: {
      enabled: true,
      headless: true,
      provider: playwright(),
      commands: {
        setReducedMotion,
      },
      instances: [{ browser: "chromium" }],
    },
  },
});
