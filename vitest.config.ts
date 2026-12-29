import { configDefaults, defineConfig } from "vitest/config";

// Keep ~0.8-2% headroom below measured aggregate V8 coverage so routine edits
// aren't brittle while locking in high statement, branch, function, and line coverage.
const AGGREGATE_THRESHOLDS = {
  statements: 98,
  branches: 96,
  functions: 98,
  lines: 98,
} as const;

// Per-file floor applied to every source module (including `index.ts` and all
// `*-card.ts` / `*-styles.ts` files) so no single file can hide behind the aggregate.
const PER_FILE_THRESHOLDS = {
  statements: 96,
  branches: 90,
  functions: 96,
  lines: 96,
} as const;

const STRICT_NON_CARD_THRESHOLDS = {
  statements: 98,
  branches: 96,
  functions: 98,
  lines: 98,
  perFile: {
    statements: 97,
    branches: 94,
    functions: 98,
    lines: 98,
  },
} as const;

const CONTROLLER_THRESHOLDS = {
  statements: 98,
  branches: 96,
  functions: 98,
  lines: 98,
  perFile: {
    statements: 98,
    branches: 91,
    functions: 98,
    lines: 98,
  },
} as const;

const PERFECT_MODULE_THRESHOLDS = {
  statements: 98,
  branches: 98,
  functions: 98,
  lines: 98,
  perFile: true,
} as const;

const CARD_THRESHOLDS = {
  statements: 97,
  branches: 94,
  functions: 98,
  lines: 98,
  perFile: {
    statements: 96,
    branches: 90,
    functions: 98,
    lines: 98,
  },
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
      // Exclude type-only declarations (0 runtime statements) and generated code;
      // keep `frontend/src/index.ts` and all `*-card.ts` / `*-styles.ts` included.
      exclude: ["frontend/src/types.ts", "frontend/src/generated/**"],
      reporter: ["text", "text-summary"],
      thresholds: {
        ...AGGREGATE_THRESHOLDS,
        perFile: PER_FILE_THRESHOLDS,
        "frontend/src/*.ts": STRICT_NON_CARD_THRESHOLDS,
        "frontend/src/controllers/*.ts": CONTROLLER_THRESHOLDS,
        "frontend/src/shared/*.ts": PERFECT_MODULE_THRESHOLDS,
        "frontend/src/components/*.ts": STRICT_NON_CARD_THRESHOLDS,
        "frontend/src/styles/*.ts": PERFECT_MODULE_THRESHOLDS,
        "frontend/src/cards/*.ts": STRICT_NON_CARD_THRESHOLDS,
        "frontend/src/cards/*/!(*-card|*-styles).ts": STRICT_NON_CARD_THRESHOLDS,
        "frontend/src/cards/**/*-styles.ts": PERFECT_MODULE_THRESHOLDS,
        "frontend/src/cards/**/*-card.ts": CARD_THRESHOLDS,
      },
    },
  },
});
