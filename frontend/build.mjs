#!/usr/bin/env node
/**
 * Deterministic esbuild code-splitting bundler for Meltem Modbus's TypeScript + Lit frontend.
 *
 * Compiles `frontend/src/index.ts` into a tiny eager entry module at
 * `custom_components/meltem_ventilation/frontend/bundle/meltem-ventilation-strategy.js`
 * plus immutable, content-hashed lazy card chunks under `bundle/chunks/`.
 *
 * Supports `--check` to verify the on-disk bundle matches a fresh build byte-for-byte
 * without mutating `bundle/`.
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const repoRoot = path.resolve(import.meta.dirname, "..");
const entryPoint = path.join(repoRoot, "frontend/src/index.ts");
const outdir = path.join(repoRoot, "custom_components/meltem_ventilation/frontend/bundle");

function _collectFilesRecursive(rootDir, prefix = "") {
  if (!fs.existsSync(rootDir)) return [];
  /** @type {string[]} */
  const files = [];
  for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(rootDir, entry.name);
    if (entry.isDirectory()) {
      files.push(..._collectFilesRecursive(full, rel));
    } else if (entry.isFile()) {
      files.push(rel);
    }
  }
  return files.sort();
}

/** Compare two output directories by exact relative file set and byte-for-byte contents. */
export function compareDirectories(expectedDir, actualDir) {
  const expectedFiles = _collectFilesRecursive(expectedDir);
  const actualFiles = _collectFilesRecursive(actualDir);
  const expectedSet = new Set(expectedFiles);
  const actualSet = new Set(actualFiles);

  const missing = expectedFiles.filter((f) => !actualSet.has(f));
  const extra = actualFiles.filter((f) => !expectedSet.has(f));
  const changed = [];

  for (const rel of expectedFiles) {
    if (!actualSet.has(rel)) continue;
    const a = fs.readFileSync(path.join(expectedDir, rel));
    const b = fs.readFileSync(path.join(actualDir, rel));
    if (Buffer.compare(a, b) !== 0) {
      changed.push(rel);
    }
  }

  return {
    equal: missing.length === 0 && extra.length === 0 && changed.length === 0,
    expectedCount: expectedFiles.length,
    missing,
    extra,
    changed,
  };
}

function _swapDirectoryAtomically(stagedDir, targetDir) {
  const backupDir = path.join(
    path.dirname(targetDir),
    `.${path.basename(targetDir)}-old-${process.pid}-${Date.now()}`,
  );
  const hadTarget = fs.existsSync(targetDir);
  if (hadTarget) {
    fs.renameSync(targetDir, backupDir);
  }
  try {
    fs.renameSync(stagedDir, targetDir);
  } catch (err) {
    if (hadTarget && !fs.existsSync(targetDir) && fs.existsSync(backupDir)) {
      fs.renameSync(backupDir, targetDir);
    }
    throw err;
  }
  if (hadTarget) {
    fs.rmSync(backupDir, { recursive: true, force: true });
  }
}

export async function runBuild({ check = false, targetOutdir = outdir } = {}) {
  const parentDir = path.dirname(targetOutdir);
  fs.mkdirSync(parentDir, { recursive: true });
  const stagedDir = path.join(
    parentDir,
    `.${path.basename(targetOutdir)}-tmp-${process.pid}-${Date.now()}`,
  );

  try {
    const result = await build({
      entryPoints: { "meltem-ventilation-strategy": entryPoint },
      outdir: stagedDir,
      bundle: true,
      splitting: true,
      chunkNames: "chunks/[name]-[hash]",
      format: "esm",
      platform: "browser",
      target: ["es2022"],
      minify: true,
      legalComments: "none",
      metafile: true,
      banner: {
        js: "// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.",
      },
    });

    if (check) {
      const diff = compareDirectories(stagedDir, targetOutdir);
      if (!diff.equal) {
        const relTarget = path.relative(repoRoot, targetOutdir);
        const parts = [];
        if (diff.missing.length)
          parts.push(`missing (${diff.missing.length}): ${diff.missing.join(", ")}`);
        if (diff.extra.length) parts.push(`extra (${diff.extra.length}): ${diff.extra.join(", ")}`);
        if (diff.changed.length)
          parts.push(`changed (${diff.changed.length}): ${diff.changed.join(", ")}`);
        console.error(
          `ERROR: ${relTarget} is out of sync with frontend/src/ — run \`npm run build\`.\n  ${parts.join("\n  ")}`,
        );
        return false;
      }
      console.log(
        `OK: ${path.relative(repoRoot, targetOutdir)} is up to date (${diff.expectedCount} files)`,
      );
      return true;
    }

    _swapDirectoryAtomically(stagedDir, targetOutdir);

    const outputs = Object.entries(result.metafile.outputs).sort((a, b) =>
      a[0].localeCompare(b[0]),
    );
    let totalBytes = 0;
    let entryBytes = 0;
    for (const [relPath, meta] of outputs) {
      totalBytes += meta.bytes;
      if (relPath.endsWith("meltem-ventilation-strategy.js")) {
        entryBytes = meta.bytes;
      }
    }
    console.log(
      `Built ${outputs.length} ESM files in ${path.relative(repoRoot, targetOutdir)} (entry: ${(entryBytes / 1024).toFixed(1)} KB, total: ${(totalBytes / 1024).toFixed(1)} KB)`,
    );
    return true;
  } finally {
    fs.rmSync(stagedDir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const args = new Set(process.argv.slice(2));
  const check = args.has("--check");
  const ok = await runBuild({ check });
  if (!ok) {
    process.exitCode = 1;
  }
}
