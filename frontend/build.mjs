#!/usr/bin/env node
/**
 * Deterministic esbuild code-splitting bundler for Meltem Modbus's TypeScript + Lit frontend.
 *
 * Compiles `frontend/src/index.ts` into a tiny eager entry module at
 * `custom_components/meltem_ventilation/frontend/bundle/meltem-ventilation-strategy.js`
 * plus immutable, content-hashed lazy card chunks under `bundle/chunks/`.
 *
 * Supports `--check` to verify the on-disk bundle matches a fresh build byte-for-byte
 * without mutating `bundle/`, and `--help` / `-h` to display usage.
 */

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const repoRoot = path.resolve(import.meta.dirname, "..");
const entryPoint = path.join(repoRoot, "frontend/src/index.ts");
const outdir = path.join(repoRoot, "custom_components/meltem_ventilation/frontend/bundle");
const ENTRY_CHUNK_NAME = "meltem-ventilation-strategy.js";

/** ECMAScript target passed to esbuild (aligned with `tsconfig.json`). */
export const ESBUILD_TARGET = Object.freeze(["es2023"]);

const _BUNDLE_BANNER =
  "// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.";
const _CLI_USAGE = "Usage: node frontend/build.mjs [--check] [--help]";

function _pathExistsNoFollow(targetPath) {
  try {
    fs.lstatSync(targetPath);
    return true;
  } catch {
    return false;
  }
}

function _collectEntriesRecursive(rootDir, prefix = "") {
  let rootStat;
  try {
    rootStat = fs.statSync(rootDir);
  } catch {
    return { files: [], specials: [], dirs: [], emptyDirs: [] };
  }
  if (!rootStat.isDirectory()) {
    return { files: [], specials: [], dirs: [], emptyDirs: [] };
  }

  /** @type {string[]} */
  const files = [];
  /** @type {string[]} */
  const specials = [];
  /** @type {string[]} */
  const dirs = [];
  /** @type {string[]} */
  const emptyDirs = [];

  for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(rootDir, entry.name);
    if (entry.isSymbolicLink()) {
      specials.push(rel);
    } else if (entry.isDirectory()) {
      dirs.push(rel);
      const nested = _collectEntriesRecursive(full, rel);
      files.push(...nested.files);
      specials.push(...nested.specials);
      dirs.push(...nested.dirs);
      if (
        nested.files.length === 0 &&
        nested.specials.length === 0 &&
        nested.emptyDirs.length === 0
      ) {
        emptyDirs.push(rel);
      } else {
        emptyDirs.push(...nested.emptyDirs);
      }
    } else if (entry.isFile()) {
      files.push(rel);
    } else {
      // Non-regular entries (FIFOs, sockets, device nodes) are never valid bundle artifacts.
      specials.push(rel);
    }
  }

  return {
    files: files.sort(),
    specials: specials.sort(),
    dirs: dirs.sort(),
    emptyDirs: emptyDirs.sort(),
  };
}

/** Compare two output directories by exact relative file set, empty dirs, non-regular entries, and bytes. */
export function compareDirectories(expectedDir, actualDir) {
  const expected = _collectEntriesRecursive(expectedDir);
  const actual = _collectEntriesRecursive(actualDir);
  const expectedAll = [...expected.files, ...expected.specials].sort();
  const expectedAllSet = new Set(expectedAll);
  const expectedSpecialSet = new Set(expected.specials);
  const expectedDirSet = new Set(expected.dirs);
  const actualAllSet = new Set([...actual.files, ...actual.specials]);
  const actualSpecialSet = new Set(actual.specials);

  const missing = expectedAll.filter((f) => !actualAllSet.has(f));
  const extra = [
    ...actual.files.filter((f) => !expectedAllSet.has(f)),
    ...actual.specials.filter((s) => !expectedAllSet.has(s)),
    ...actual.emptyDirs.filter((d) => !expectedDirSet.has(d)).map((d) => `${d}/`),
  ].sort();
  /** @type {string[]} */
  const changed = [];

  for (const rel of expectedAll) {
    if (!actualAllSet.has(rel)) continue;
    if (expectedSpecialSet.has(rel) || actualSpecialSet.has(rel)) {
      changed.push(rel);
      continue;
    }
    const a = fs.readFileSync(path.join(expectedDir, rel));
    const b = fs.readFileSync(path.join(actualDir, rel));
    if (Buffer.compare(a, b) !== 0) {
      changed.push(rel);
    }
  }

  return {
    equal: missing.length === 0 && extra.length === 0 && changed.length === 0,
    expectedCount: expectedAll.length,
    missing,
    extra,
    changed,
  };
}

function _makeTempSiblingPath(targetDir, label) {
  const suffix = crypto.randomBytes(6).toString("hex");
  return path.join(
    path.dirname(targetDir),
    `.${path.basename(targetDir)}-${label}-${process.pid}-${suffix}`,
  );
}

function _displayPath(targetPath) {
  const rel = path.relative(repoRoot, targetPath);
  if (!rel) return ".";
  if (!rel.startsWith("..") && !path.isAbsolute(rel)) {
    return rel.split(path.sep).join("/");
  }
  return targetPath;
}

function _swapDirectoryAtomically(stagedDir, targetDir) {
  const backupDir = _makeTempSiblingPath(targetDir, "old");
  const hadTarget = _pathExistsNoFollow(targetDir);
  if (hadTarget) {
    fs.renameSync(targetDir, backupDir);
  }
  try {
    fs.renameSync(stagedDir, targetDir);
  } catch (err) {
    if (hadTarget && !_pathExistsNoFollow(targetDir) && _pathExistsNoFollow(backupDir)) {
      try {
        fs.renameSync(backupDir, targetDir);
      } catch (rollbackErr) {
        console.error(
          `ERROR: Failed to restore ${targetDir} from ${backupDir} after swap error:`,
          rollbackErr,
        );
      }
    }
    throw err;
  }
  if (hadTarget) {
    fs.rmSync(backupDir, { recursive: true, force: true });
  }
}

export async function runBuild({ check = false, targetOutdir = outdir } = {}) {
  const resolvedOutdir = path.resolve(targetOutdir);
  const parentDir = path.dirname(resolvedOutdir);
  if (resolvedOutdir === parentDir) {
    throw new Error(`Refusing to use filesystem root as bundle outdir: ${resolvedOutdir}`);
  }
  const displayOutdir = _displayPath(resolvedOutdir);

  let stagedDir;
  if (check) {
    // Stage `--check` builds in system temp so verification never writes into the repository tree.
    stagedDir = fs.mkdtempSync(path.join(os.tmpdir(), "mv-bundle-check-"));
  } else {
    // Stage write builds next to targetDir so atomic rename stays on the same filesystem (no EXDEV),
    // and use exclusive mkdir so the resulting bundle inherits process umask (e.g. 0755, not 0700).
    fs.mkdirSync(parentDir, { recursive: true });
    stagedDir = _makeTempSiblingPath(resolvedOutdir, "tmp");
    fs.mkdirSync(stagedDir);
  }

  try {
    const result = await build({
      absWorkingDir: repoRoot,
      preserveSymlinks: true,
      entryPoints: { "meltem-ventilation-strategy": entryPoint },
      outdir: stagedDir,
      bundle: true,
      splitting: true,
      chunkNames: "chunks/[name]-[hash]",
      format: "esm",
      platform: "browser",
      target: [...ESBUILD_TARGET],
      minify: true,
      legalComments: "none",
      metafile: true,
      banner: { js: _BUNDLE_BANNER },
    });

    if (check) {
      const diff = compareDirectories(stagedDir, resolvedOutdir);
      if (!diff.equal) {
        const parts = [];
        if (diff.missing.length) {
          parts.push(`missing (${diff.missing.length}): ${diff.missing.join(", ")}`);
        }
        if (diff.extra.length) {
          parts.push(`extra (${diff.extra.length}): ${diff.extra.join(", ")}`);
        }
        if (diff.changed.length) {
          parts.push(`changed (${diff.changed.length}): ${diff.changed.join(", ")}`);
        }
        console.error(
          `ERROR: ${displayOutdir} is out of sync with frontend/src/ — run \`npm run build\`.\n  ${parts.join("\n  ")}`,
        );
        return false;
      }
      console.log(`OK: ${displayOutdir} is up to date (${diff.expectedCount} files)`);
      return true;
    }

    _swapDirectoryAtomically(stagedDir, resolvedOutdir);

    const outputs = Object.entries(result.metafile.outputs).sort((a, b) =>
      a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0,
    );
    let totalBytes = 0;
    let entryBytes = 0;
    for (const [relPath, meta] of outputs) {
      totalBytes += meta.bytes;
      if (path.basename(relPath) === ENTRY_CHUNK_NAME) {
        entryBytes = meta.bytes;
      }
    }
    console.log(
      `Built ${outputs.length} ESM files in ${displayOutdir} (entry: ${(entryBytes / 1024).toFixed(1)} KB, total: ${(totalBytes / 1024).toFixed(1)} KB)`,
    );
    return true;
  } finally {
    fs.rmSync(stagedDir, { recursive: true, force: true });
  }
}

function _isDirectCliExecution() {
  if (!process.argv[1]) return false;
  const resolveReal = (p) => {
    try {
      return fs.realpathSync(p);
    } catch {
      return path.resolve(p);
    }
  };
  return resolveReal(fileURLToPath(import.meta.url)) === resolveReal(process.argv[1]);
}

function _parseCliArgs(argv) {
  let check = false;
  let help = false;
  const unknown = [];

  for (const arg of argv) {
    if (arg === "--check") {
      check = true;
    } else if (arg === "--help" || arg === "-h") {
      help = true;
    } else {
      unknown.push(arg);
    }
  }
  return { check, help, unknown };
}

if (_isDirectCliExecution()) {
  const { check, help, unknown } = _parseCliArgs(process.argv.slice(2));
  if (help) {
    console.log(_CLI_USAGE);
  } else if (unknown.length > 0) {
    console.error(`ERROR: Unknown argument(s): ${unknown.join(", ")}\n${_CLI_USAGE}`);
    process.exitCode = 1;
  } else {
    const ok = await runBuild({ check });
    if (!ok) {
      process.exitCode = 1;
    }
  }
}
