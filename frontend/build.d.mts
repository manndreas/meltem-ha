/** Result of comparing an expected output directory against an actual on-disk directory. */
export interface DirectoryDiff {
  /** `true` when both directories contain the exact same regular files with identical bytes. */
  readonly equal: boolean;
  /** Total number of regular-file and symlink entries collected under `expectedDir`. */
  readonly expectedCount: number;
  /** Sorted `/`-separated relative paths in `expectedDir` that are absent from `actualDir`. */
  readonly missing: readonly string[];
  /**
   * Sorted `/`-separated relative paths in `actualDir` that are absent from `expectedDir`
   * (including stray symlinks, non-regular entries, and unexpected empty directories suffixed with `/`).
   */
  readonly extra: readonly string[];
  /**
   * Sorted `/`-separated relative paths present in both directories whose bytes differ or where
   * either entry is not a regular file (e.g. a symlink or FIFO).
   */
  readonly changed: readonly string[];
}

/** Options for `runBuild`. */
export interface RunBuildOptions {
  /**
   * Verify `targetOutdir` byte-for-byte against a fresh staged build in `os.tmpdir()` without
   * modifying `targetOutdir` or its parent directory (defaults to `false`).
   */
  readonly check?: boolean;
  /**
   * Destination bundle directory to write or verify
   * (defaults to `custom_components/meltem_ventilation/frontend/bundle`).
   */
  readonly targetOutdir?: string;
}

/** ECMAScript target passed to esbuild (aligned with `tsconfig.json`). */
export declare const ESBUILD_TARGET: readonly string[];

/**
 * Conservatively minify Lit `css`, `html`, and `svg` tagged template literals — plus multi-line
 * untagged SVG/HTML markup templates — without modifying JS comments, string/regex literals,
 * non-Lit tagged templates, CSS `calc()` spacing, CSS strings or custom-property space toggles,
 * or `<pre>`/`<code>`/`<textarea>`/`<script>`/`<style>`/`<text>`/`<tspan>` content.
 */
export declare function minifyLitTemplates(source: string): string;

/**
 * Compare two output directories by exact relative file set and byte-for-byte contents.
 * Missing or non-directory paths are treated as empty rather than throwing.
 */
export declare function compareDirectories(expectedDir: string, actualDir: string): DirectoryDiff;

/**
 * Bundle `frontend/src/index.ts` via esbuild into a staged directory, then either verify
 * `targetOutdir` matches byte-for-byte (`check: true`) or swap it into place atomically
 * (`check: false`). Resolves to `true` on success or an up-to-date check, and `false` when
 * `check: true` detects drift.
 */
export declare function runBuild(options?: RunBuildOptions): Promise<boolean>;
