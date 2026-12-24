import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    pool: "threads",
    testTimeout: 15000,
    environment: "happy-dom",
    include: ["frontend/tests/**/*.test.ts"],
    exclude: ["frontend/tests/browser/**"],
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
        "frontend/src/controllers/*.ts": {
          statements: 96,
          branches: 90,
          functions: 95,
          lines: 96,
        },
        "frontend/src/{errors,registry,strategy,toast}.ts": {
          statements: 96,
          branches: 90,
          functions: 95,
          lines: 96,
        },
      },
    },
  },
});
