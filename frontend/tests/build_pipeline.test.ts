import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";

import { compareDirectories, ESBUILD_TARGET, runBuild } from "../build.mjs";
import { CARD_METAS } from "../src/cards/meta.ts";

const BUILD_SCRIPT = path.resolve(import.meta.dirname, "../build.mjs");
const TSCONFIG_PATH = path.resolve(import.meta.dirname, "../../tsconfig.json");
const CLI_USAGE = "Usage: node frontend/build.mjs [--check] [--help]";
const BUNDLE_BANNER = "// Meltem Modbus Frontend Bundle";
const STATIC_REL_IMPORT_RE = /\b(?:from|import)\s*["'](\.[^"']+\.js)["']/g;
const DYNAMIC_REL_IMPORT_RE = /\bimport\(\s*["'](\.[^"']+\.js)["']\s*\)/g;
const LIT_RUNTIME_MARKERS = [
  "lit-html",
  "lit-element",
  "ReactiveElement",
  "LitElement",
  "_$litType$",
  "_$litElement$",
  "adoptedStyleSheets",
] as const;

const tempDirs: string[] = [];

function makeTempDir(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

function writeTreeFile(rootDir: string, relPath: string, content: string | Uint8Array): void {
  const fullPath = path.join(rootDir, relPath);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  fs.writeFileSync(fullPath, content);
}

function collectStaticClosure(entryFile: string): Set<string> {
  const visited = new Set<string>();
  const queue = [path.resolve(entryFile)];
  while (queue.length > 0) {
    const file = queue.pop();
    if (!file || visited.has(file)) continue;
    visited.add(file);
    const source = fs.readFileSync(file, "utf8");
    for (const match of source.matchAll(STATIC_REL_IMPORT_RE)) {
      const target = path.resolve(path.dirname(file), match[1]);
      if (!visited.has(target)) {
        queue.push(target);
      }
    }
  }
  return visited;
}

function runCli(args: readonly string[], scriptPath: string = BUILD_SCRIPT) {
  const result = spawnSync(process.execPath, [scriptPath, ...args], {
    encoding: "utf8",
    timeout: 10_000,
  });
  expect(result.error, `spawn failed for ${scriptPath} ${args.join(" ")}`).toBeUndefined();
  return result;
}

describe("compareDirectories", () => {
  it("reports equal for empty and identical nested trees including binary content", () => {
    const tmpRoot = makeTempDir("mv-compare-eq-");
    const dirA = path.join(tmpRoot, "a");
    const dirB = path.join(tmpRoot, "b");
    fs.mkdirSync(dirA);
    fs.mkdirSync(dirB);

    expect(compareDirectories(dirA, dirB)).toEqual({
      equal: true,
      expectedCount: 0,
      missing: [],
      extra: [],
      changed: [],
    });

    const binary = Buffer.from([0x00, 0x7f, 0xff]);
    writeTreeFile(dirA, "entry.js", "export const a = 1;\n");
    writeTreeFile(dirB, "entry.js", "export const a = 1;\n");
    writeTreeFile(dirA, "chunks/nested/chunk.bin", binary);
    writeTreeFile(dirB, "chunks/nested/chunk.bin", binary);

    expect(compareDirectories(dirA, dirB)).toEqual({
      equal: true,
      expectedCount: 2,
      missing: [],
      extra: [],
      changed: [],
    });
  });

  it("reports missing, extra, changed files, binary byte diffs, and symlinks with sorted POSIX paths", () => {
    const tmpRoot = makeTempDir("mv-compare-diff-");
    const dirA = path.join(tmpRoot, "a");
    const dirB = path.join(tmpRoot, "b");
    fs.mkdirSync(dirA);
    fs.mkdirSync(dirB);

    writeTreeFile(dirA, "same.js", "1");
    writeTreeFile(dirB, "same.js", "1");
    writeTreeFile(dirA, "chunks/only-a.js", "a");
    writeTreeFile(dirB, "chunks/only-b.js", "b");
    writeTreeFile(dirA, "diff.bin", Buffer.from([0x01, 0x02, 0x03]));
    writeTreeFile(dirB, "diff.bin", Buffer.from([0x01, 0x02, 0x04]));
    writeTreeFile(dirA, "as-link.js", "real");
    fs.symlinkSync("nonexistent-target", path.join(dirB, "as-link.js"));
    fs.symlinkSync("same-target", path.join(dirA, "both-links.js"));
    fs.symlinkSync("same-target", path.join(dirB, "both-links.js"));
    fs.symlinkSync("nonexistent-target", path.join(dirB, "stray-link.js"));

    expect(compareDirectories(dirA, dirB)).toEqual({
      equal: false,
      expectedCount: 5,
      missing: ["chunks/only-a.js"],
      extra: ["chunks/only-b.js", "stray-link.js"],
      changed: ["as-link.js", "both-links.js", "diff.bin"],
    });
  });

  it("treats missing or non-directory paths as empty without throwing", () => {
    const tmpRoot = makeTempDir("mv-compare-non-dir-");
    const dirA = path.join(tmpRoot, "a");
    writeTreeFile(dirA, "a.js", "1");
    writeTreeFile(dirA, "chunks/b.js", "2");

    const missingPath = path.join(tmpRoot, "does-not-exist");
    expect(compareDirectories(dirA, missingPath)).toEqual({
      equal: false,
      expectedCount: 2,
      missing: ["a.js", "chunks/b.js"],
      extra: [],
      changed: [],
    });

    const plainFile = path.join(tmpRoot, "not-a-dir");
    fs.writeFileSync(plainFile, "x", "utf8");
    expect(compareDirectories(dirA, plainFile)).toEqual({
      equal: false,
      expectedCount: 2,
      missing: ["a.js", "chunks/b.js"],
      extra: [],
      changed: [],
    });

    expect(compareDirectories(missingPath, dirA)).toEqual({
      equal: false,
      expectedCount: 0,
      missing: [],
      extra: ["a.js", "chunks/b.js"],
      changed: [],
    });
  });

  it("detects unexpected empty directories, file-vs-directory collisions, and non-regular filesystem entries", () => {
    const tmpRoot = makeTempDir("mv-compare-specials-");
    const dirA = path.join(tmpRoot, "expected");
    const dirB = path.join(tmpRoot, "actual");
    fs.mkdirSync(path.join(dirA, "chunks", "empty-ok"), { recursive: true });
    fs.mkdirSync(path.join(dirB, "chunks", "empty-ok"), { recursive: true });
    writeTreeFile(dirA, "same.js", "1");
    writeTreeFile(dirB, "same.js", "1");

    // Matching empty directories are allowed; unexpected empty dirs and collisions are flagged.
    expect(compareDirectories(dirA, dirB)).toEqual({
      equal: true,
      expectedCount: 1,
      missing: [],
      extra: [],
      changed: [],
    });

    writeTreeFile(dirA, "dir-collision.js", "file");
    fs.mkdirSync(path.join(dirB, "dir-collision.js"), { recursive: true });
    fs.mkdirSync(path.join(dirB, "stale-empty"), { recursive: true });

    const expectedExtra = ["dir-collision.js/", "stale-empty/"];
    // On POSIX systems with `mkfifo`, verify non-regular FIFO entries are also detected.
    if (process.platform !== "win32") {
      const fifoPath = path.join(dirB, "rogue.fifo");
      const fifoRes = spawnSync("mkfifo", [fifoPath], { encoding: "utf8" });
      if (fifoRes.status === 0) {
        expectedExtra.push("rogue.fifo");
        expectedExtra.sort();
      }
    }

    expect(compareDirectories(dirA, dirB)).toEqual({
      equal: false,
      expectedCount: 2,
      missing: ["dir-collision.js"],
      extra: expectedExtra,
      changed: [],
    });
  });
});

describe("runBuild", () => {
  it("builds a Lit-free eager entry with one lazy chunk per card and leaves no staged temp dirs", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const tmpRoot = makeTempDir("mv-build-bundle-");
    const targetDir = path.join(tmpRoot, "bundle");

    const built = await runBuild({ check: false, targetOutdir: targetDir });
    expect(built).toBe(true);
    expect(errorSpy).not.toHaveBeenCalled();
    expect(logSpy).toHaveBeenCalledWith(expect.stringMatching(/^Built \d+ ESM files in /));
    expect(fs.readdirSync(tmpRoot)).toEqual(["bundle"]);

    const entryFile = path.join(targetDir, "meltem-ventilation-strategy.js");
    expect(fs.existsSync(entryFile)).toBe(true);

    // Eager entry bundle + static chunk closure must stay strictly Lit-free and code-split all cards.
    const eagerFiles = collectStaticClosure(entryFile);
    const entrySource = fs.readFileSync(entryFile, "utf8");
    expect(entrySource.startsWith(BUNDLE_BANNER)).toBe(true);

    const dynamicChunks = [
      ...new Set(
        [...entrySource.matchAll(DYNAMIC_REL_IMPORT_RE)].map((m) =>
          path.resolve(path.dirname(entryFile), m[1]),
        ),
      ),
    ];
    expect(dynamicChunks).toHaveLength(CARD_METAS.length);
    for (const chunkPath of dynamicChunks) {
      expect(fs.existsSync(chunkPath), `missing lazy chunk ${chunkPath}`).toBe(true);
      expect(eagerFiles.has(chunkPath), `card chunk statically imported: ${chunkPath}`).toBe(false);
    }
    for (const eagerPath of eagerFiles) {
      const contents = fs.readFileSync(eagerPath, "utf8");
      for (const marker of LIT_RUNTIME_MARKERS) {
        expect(
          contents,
          `eager file ${path.basename(eagerPath)} pulled in ${marker}`,
        ).not.toContain(marker);
      }
    }

    // Sanity check: Lit markers genuinely exist in at least one lazy chunk so the check cannot pass vacuously.
    const lazyChunkDir = path.join(targetDir, "chunks");
    const chunkFiles = fs.readdirSync(lazyChunkDir);
    const sharedChunks = chunkFiles.filter((name) => name.startsWith("chunk-"));
    // Core runtime barrel coalesces micro-chunks so shared chunks stay compact (<= 22) with no empty chunks.
    expect(sharedChunks.length).toBeLessThanOrEqual(22);
    for (const name of chunkFiles) {
      expect(
        fs.statSync(path.join(lazyChunkDir, name)).size,
        `empty chunk ${name}`,
      ).toBeGreaterThan(0);
    }
    const lazyHasLit = chunkFiles
      .map((name) => path.join(lazyChunkDir, name))
      .filter((p) => !eagerFiles.has(p))
      .some((p) => {
        const text = fs.readFileSync(p, "utf8");
        return text.includes("lit-html") && text.includes("_$litType$");
      });
    expect(lazyHasLit).toBe(true);
  });

  it("supports concurrent --check, detects missing/extra/changed drift without mutating output, and recovers atomically", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const tmpRoot = makeTempDir("mv-build-check-");
    const targetDir = path.join(tmpRoot, "bundle");
    const entryFile = path.join(targetDir, "meltem-ventilation-strategy.js");

    // Checking a non-existent output directory fails cleanly without creating it or leaking temp dirs
    expect(await runBuild({ check: true, targetOutdir: targetDir })).toBe(false);
    expect(fs.existsSync(targetDir)).toBe(false);
    expect(fs.readdirSync(tmpRoot)).toEqual([]);
    expect(logSpy).not.toHaveBeenCalled();
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining("missing ("));

    expect(await runBuild({ check: false, targetOutdir: targetDir })).toBe(true);

    // Concurrent --check runs do not collide on staged temp directories
    logSpy.mockClear();
    errorSpy.mockClear();
    const [checkA, checkB] = await Promise.all([
      runBuild({ check: true, targetOutdir: targetDir }),
      runBuild({ check: true, targetOutdir: targetDir }),
    ]);
    expect(checkA).toBe(true);
    expect(checkB).toBe(true);
    expect(errorSpy).not.toHaveBeenCalled();
    expect(logSpy).toHaveBeenCalledTimes(2);
    expect(logSpy).toHaveBeenCalledWith(expect.stringContaining("is up to date"));
    expect(fs.readdirSync(tmpRoot)).toEqual(["bundle"]);

    // Induce missing, extra, and changed drift simultaneously
    const chunksDir = path.join(targetDir, "chunks");
    const chunkNames = fs.readdirSync(chunksDir).sort();
    expect(chunkNames.length).toBeGreaterThan(0);
    const removedChunkName = chunkNames[0];
    const removedChunkPath = path.join(chunksDir, removedChunkName);
    fs.rmSync(removedChunkPath);

    const extraFile = path.join(chunksDir, "stale-extra.js");
    fs.writeFileSync(extraFile, "// stale\n", "utf8");

    const mutatedEntry = `${fs.readFileSync(entryFile, "utf8")}\n// mutated\n`;
    fs.writeFileSync(entryFile, mutatedEntry, "utf8");

    errorSpy.mockClear();
    expect(await runBuild({ check: true, targetOutdir: targetDir })).toBe(false);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    const driftMessage = String(errorSpy.mock.calls[0]?.[0] ?? "");
    expect(driftMessage).toContain(`missing (1): chunks/${removedChunkName}`);
    expect(driftMessage).toContain("extra (1): chunks/stale-extra.js");
    expect(driftMessage).toContain("changed (1): meltem-ventilation-strategy.js");

    // --check must leave targetDir untouched and leak no staged temp dirs
    expect(fs.existsSync(removedChunkPath)).toBe(false);
    expect(fs.existsSync(extraFile)).toBe(true);
    expect(fs.readFileSync(entryFile, "utf8")).toBe(mutatedEntry);
    expect(fs.readdirSync(tmpRoot)).toEqual(["bundle"]);

    // Subsequent atomic build restores missing chunks, reverts mutations, wipes extra files, and cleans up backup dir
    expect(await runBuild({ check: false, targetOutdir: targetDir })).toBe(true);
    expect(fs.existsSync(removedChunkPath)).toBe(true);
    expect(fs.existsSync(extraFile)).toBe(false);
    expect(fs.readFileSync(entryFile, "utf8")).not.toContain("// mutated");
    expect(fs.readdirSync(tmpRoot)).toEqual(["bundle"]);
    expect(await runBuild({ check: true, targetOutdir: targetDir })).toBe(true);
  });

  it("stages --check in os.tmpdir() without creating parent dirs, preserves umask mode, rejects root outdir, and is CWD-independent", async () => {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const tmpRoot = makeTempDir("mv-build-hardening-");

    // --check against a non-existent nested directory never creates the missing parent or leaks tmpdir entries.
    const beforeTmp = new Set(
      fs.readdirSync(os.tmpdir()).filter((name) => name.startsWith("mv-bundle-check-")),
    );
    const nonexistentParent = path.join(tmpRoot, "never-created");
    const checkMissing = await runBuild({
      check: true,
      targetOutdir: path.join(nonexistentParent, "bundle"),
    });
    expect(checkMissing).toBe(false);
    expect(fs.existsSync(nonexistentParent)).toBe(false);
    const afterTmp = fs
      .readdirSync(os.tmpdir())
      .filter((name) => name.startsWith("mv-bundle-check-") && !beforeTmp.has(name));
    expect(afterTmp).toEqual([]);
    expect(errorSpy).toHaveBeenCalledTimes(1);

    // Filesystem root is rejected cleanly.
    await expect(
      runBuild({ check: false, targetOutdir: path.parse(tmpRoot).root }),
    ).rejects.toThrow(/filesystem root/i);

    // Write build preserves readable directory permissions (never 0700 from mkdtempSync).
    const outA = path.join(tmpRoot, "out-a");
    expect(await runBuild({ check: false, targetOutdir: outA })).toBe(true);
    expect(logSpy).toHaveBeenCalled();
    if (process.platform !== "win32") {
      const mode = fs.statSync(outA).mode & 0o777;
      expect(
        mode & 0o055,
        `expected group/other readable bundle dir, got 0${mode.toString(8)}`,
      ).not.toBe(0);
    }

    // Building from another CWD produces byte-for-byte identical output (absWorkingDir + preserveSymlinks).
    const outOtherCwd = path.join(tmpRoot, "out-cwd");
    const cwdRes = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import { runBuild } from ${JSON.stringify(pathToFileURL(BUILD_SCRIPT).href)}; const ok = await runBuild({ check: false, targetOutdir: ${JSON.stringify(outOtherCwd)} }); if (!ok) process.exit(1);`,
      ],
      { cwd: os.tmpdir(), encoding: "utf8", timeout: 20_000 },
    );
    expect(cwdRes.error).toBeUndefined();
    expect(cwdRes.status, cwdRes.stderr).toBe(0);
    expect(compareDirectories(outA, outOtherCwd).equal).toBe(true);
  });
});

describe("build.mjs CLI", () => {
  it("prints usage for --help, -h via symlink, and --help combined with other flags", () => {
    const helpRes = runCli(["--help"]);
    expect(helpRes.status).toBe(0);
    expect(helpRes.stdout.trim()).toBe(CLI_USAGE);
    expect(helpRes.stderr).toBe("");

    // Invoking build.mjs through a symlink must still trigger direct CLI execution
    const tmpDir = makeTempDir("mv-build-cli-");
    const linkPath = path.join(tmpDir, "build-link.mjs");
    fs.symlinkSync(BUILD_SCRIPT, linkPath);
    const linkRes = runCli(["-h"], linkPath);
    expect(linkRes.status).toBe(0);
    expect(linkRes.stdout.trim()).toBe(CLI_USAGE);
    expect(linkRes.stderr).toBe("");

    const helpPrecedenceRes = runCli(["--help", "--unknown"]);
    expect(helpPrecedenceRes.status).toBe(0);
    expect(helpPrecedenceRes.stdout.trim()).toBe(CLI_USAGE);
    expect(helpPrecedenceRes.stderr).toBe("");
  });

  it("exits non-zero with usage on unknown flags", () => {
    const badRes = runCli(["--chek", "--bogus"]);
    expect(badRes.status).toBe(1);
    expect(badRes.stdout).toBe("");
    expect(badRes.stderr).toContain("Unknown argument(s): --chek, --bogus");
    expect(badRes.stderr).toContain(CLI_USAGE);
  });
});

describe("language target parity", () => {
  it("aligns tsconfig.json target, tsconfig.json lib, and esbuild target on ES2023", () => {
    const tsconfig = JSON.parse(fs.readFileSync(TSCONFIG_PATH, "utf8")) as {
      compilerOptions?: {
        target?: string;
        lib?: string[];
      };
    };
    const target = tsconfig.compilerOptions?.target;
    const lib = tsconfig.compilerOptions?.lib ?? [];
    const esLibs = lib.filter((entry) => /^ES(?:\d{4}|Next)(?:\.|$)/i.test(entry));

    expect(target).toBe("ES2023");
    expect(esLibs).toEqual(["ES2023"]);
    expect(ESBUILD_TARGET).toEqual(["es2023"]);

    // Ensure runBuild passes the exported target constant rather than a divergent literal.
    const buildSource = fs.readFileSync(BUILD_SCRIPT, "utf8");
    expect(buildSource).toMatch(/\btarget:\s*\[\.\.\.ESBUILD_TARGET\]/);
  });
});
