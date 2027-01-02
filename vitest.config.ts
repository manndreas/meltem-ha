import { configDefaults, defineConfig } from "vitest/config";

// Aggregate coverage floor across all non-style frontend source modules.
const AGGREGATE_THRESHOLDS = {
  statements: 92,
  branches: 90,
  functions: 92,
  lines: 92,
} as const;

// Per-file floor applied to every covered source module so no single file can
// hide behind the aggregate.
const PER_FILE_THRESHOLDS = {
  statements: 80,
  branches: 80,
  functions: 80,
  lines: 80,
} as const;

export default defineConfig({
  test: {
    pool: "threads",
    // Multi-build esbuild tests (`build_pipeline`) and full-repo scans (`css_parity`)
    // run concurrently at startup and can exceed 15s on loaded CI runners.
    testTimeout: 30000,
    environment: "happy-dom",
    include: ["frontend/tests/**/*.test.ts"],
    exclude: [...configDefaults.exclude, "frontend/tests/browser/**"],
    setupFiles: ["./frontend/tests/setup.ts"],
    coverage: {
      provider: "v8",
      include: ["frontend/src/**/*.ts"],
      // Exclude type-only declarations (0 runtime statements), generated code,
      // and pure CSS stylesheet modules (verified by css_parity and browser suites).
      exclude: [
        "frontend/src/types.ts",
        "frontend/src/generated/**",
        "frontend/src/**/*-styles.ts",
      ],
      reporter: ["text", "text-summary"],
      thresholds: {
        ...AGGREGATE_THRESHOLDS,
        perFile: PER_FILE_THRESHOLDS,
      },
    },
  },
});
