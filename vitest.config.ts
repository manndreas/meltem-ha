import { configDefaults, defineConfig } from "vitest/config";

const STRICT_THRESHOLDS = {
  statements: 96,
  branches: 90,
  functions: 95,
  lines: 96,
  perFile: true,
} as const;

export default defineConfig({
  test: {
    pool: "threads",
    testTimeout: 15000,
    environment: "happy-dom",
    include: ["frontend/tests/**/*.test.ts"],
    exclude: [...configDefaults.exclude, "frontend/tests/browser/**"],
    setupFiles: ["./frontend/tests/setup.ts"],
    coverage: {
      provider: "v8",
      include: ["frontend/src/**/*.ts"],
      exclude: ["frontend/src/index.ts", "frontend/src/types.ts", "frontend/src/generated/**"],
      reporter: ["text", "text-summary"],
      thresholds: {
        statements: 95,
        branches: 88,
        functions: 92,
        lines: 95,
        perFile: true,
        "frontend/src/*.ts": STRICT_THRESHOLDS,
        "frontend/src/controllers/*.ts": STRICT_THRESHOLDS,
        "frontend/src/shared/*.ts": STRICT_THRESHOLDS,
        "frontend/src/components/*.ts": STRICT_THRESHOLDS,
        "frontend/src/cards/*.ts": STRICT_THRESHOLDS,
        "frontend/src/cards/*/!(*-card|*-styles).ts": STRICT_THRESHOLDS,
      },
    },
  },
});
