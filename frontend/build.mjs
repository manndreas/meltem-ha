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

const _REGEX_PRECEDING_KEYWORDS = new Set([
  "return",
  "case",
  "throw",
  "typeof",
  "void",
  "delete",
  "in",
  "of",
  "instanceof",
  "new",
  "await",
  "yield",
  "else",
  "do",
]);

function _canStartRegex(codeBefore) {
  let k = codeBefore.length - 1;
  while (k >= 0 && /\s/.test(codeBefore[k])) k -= 1;
  if (k < 0) return true;
  const ch = codeBefore[k];
  if ("([{:;,=!&|?+-*%^~<>".includes(ch)) return true;
  if (/[A-Za-z0-9_$]/.test(ch)) {
    let start = k;
    while (start > 0 && /[A-Za-z0-9_$]/.test(codeBefore[start - 1])) start -= 1;
    const word = codeBefore.slice(start, k + 1);
    return _REGEX_PRECEDING_KEYWORDS.has(word);
  }
  return false;
}

function _minifyCssSegment(segment) {
  let out = "";
  let i = 0;
  const n = segment.length;
  let plain = "";

  const flushPlain = () => {
    if (!plain) return;
    out += plain
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/\s*\n\s*/g, " ")
      .replace(/\s{2,}/g, " ")
      .replace(/\s*([{};])\s*/g, "$1")
      .replace(/;}/g, "}");
    plain = "";
  };

  while (i < n) {
    const ch = segment[i];
    if (ch === "/" && segment[i + 1] === "*") {
      const end = segment.indexOf("*/", i + 2);
      if (end === -1) {
        plain += segment.slice(i);
        break;
      }
      plain += segment.slice(i, end + 2);
      i = end + 2;
      continue;
    }
    if (ch === "'" || ch === '"') {
      flushPlain();
      const quote = ch;
      out += ch;
      i += 1;
      while (i < n) {
        const sc = segment[i];
        out += sc;
        if (sc === "\\" && i + 1 < n) {
          out += segment[i + 1];
          i += 2;
          continue;
        }
        i += 1;
        if (sc === quote) break;
      }
      continue;
    }
    if (
      (ch === "u" || ch === "U") &&
      /^url\s*\(/i.test(segment.slice(i, i + 8)) &&
      (i === 0 || !/[A-Za-z0-9_-]/.test(segment[i - 1]))
    ) {
      flushPlain();
      const openIdx = segment.indexOf("(", i);
      out += segment.slice(i, openIdx + 1);
      i = openIdx + 1;
      while (i < n) {
        const uc = segment[i];
        if (uc === "'" || uc === '"') {
          const quote = uc;
          out += uc;
          i += 1;
          while (i < n) {
            const sc = segment[i];
            out += sc;
            if (sc === "\\" && i + 1 < n) {
              out += segment[i + 1];
              i += 2;
              continue;
            }
            i += 1;
            if (sc === quote) break;
          }
          continue;
        }
        out += uc;
        i += 1;
        if (uc === ")") break;
      }
      continue;
    }
    plain += ch;
    i += 1;
  }
  flushPlain();
  return out;
}

function _minifyHtmlSegment(segment, htmlState) {
  const tagRe = /<\/?(pre|textarea)\b[^>]*>/gi;
  let out = "";
  let lastIdx = 0;
  let match = tagRe.exec(segment);

  const transform = (chunk) =>
    htmlState.preDepth > 0 ? chunk : chunk.replace(/>\s*\n\s*</g, "><").replace(/\s*\n\s*/g, " ");

  while (match !== null) {
    out += transform(segment.slice(lastIdx, match.index));
    const fullTag = match[0];
    const isClose = fullTag.startsWith("</");
    if (isClose) {
      htmlState.preDepth = Math.max(0, htmlState.preDepth - 1);
    } else if (!fullTag.endsWith("/>")) {
      htmlState.preDepth += 1;
    }
    out += fullTag;
    lastIdx = match.index + fullTag.length;
    match = tagRe.exec(segment);
  }
  out += transform(segment.slice(lastIdx));
  return out;
}

/**
 * Conservatively minify Lit `css\`...\`` and `html\`...\`` tagged template
 * literals without touching comments, string/regex literals, CSS `calc()`,
 * or `<pre>`/`<textarea>` whitespace.
 */
export function minifyLitTemplates(source) {
  const n = source.length;
  let i = 0;

  const scanString = (quote) => {
    let buf = quote;
    i += 1;
    while (i < n) {
      const ch = source[i];
      buf += ch;
      if (ch === "\\" && i + 1 < n) {
        buf += source[i + 1];
        i += 2;
        continue;
      }
      i += 1;
      if (ch === quote) break;
    }
    return buf;
  };

  const scanRegex = () => {
    let buf = "/";
    i += 1;
    let inClass = false;
    while (i < n) {
      const ch = source[i];
      buf += ch;
      if (ch === "\\" && i + 1 < n) {
        buf += source[i + 1];
        i += 2;
        continue;
      }
      if (ch === "[") inClass = true;
      else if (ch === "]") inClass = false;
      i += 1;
      if (ch === "/" && !inClass) break;
      if (ch === "\n") break;
    }
    while (i < n && /[A-Za-z]/.test(source[i])) {
      buf += source[i];
      i += 1;
    }
    return buf;
  };

  const scanPlainTemplate = () => {
    let buf = "`";
    i += 1;
    while (i < n) {
      const ch = source[i];
      if (ch === "\\" && i + 1 < n) {
        buf += source.slice(i, i + 2);
        i += 2;
        continue;
      }
      if (ch === "`") {
        buf += "`";
        i += 1;
        break;
      }
      if (ch === "$" && source[i + 1] === "{") {
        buf += "${";
        i += 2;
        buf += scanCode(true);
        continue;
      }
      buf += ch;
      i += 1;
    }
    return buf;
  };

  const scanLitTemplate = (tag) => {
    let buf = `${tag}\``;
    i += tag.length + 1;
    let segment = "";
    const htmlState = { preDepth: 0 };

    const flushSegment = () => {
      if (!segment) return;
      buf += tag === "css" ? _minifyCssSegment(segment) : _minifyHtmlSegment(segment, htmlState);
      segment = "";
    };

    while (i < n) {
      const ch = source[i];
      if (ch === "\\" && i + 1 < n) {
        segment += source.slice(i, i + 2);
        i += 2;
        continue;
      }
      if (ch === "`") {
        flushSegment();
        buf += "`";
        i += 1;
        break;
      }
      if (ch === "$" && source[i + 1] === "{") {
        flushSegment();
        buf += "${";
        i += 2;
        buf += scanCode(true);
        continue;
      }
      segment += ch;
      i += 1;
    }
    return buf;
  };

  const scanCode = (stopAtCloseBrace) => {
    let buf = "";
    let braceDepth = 0;

    while (i < n) {
      const ch = source[i];

      if (ch === "/" && source[i + 1] === "/") {
        const end = source.indexOf("\n", i + 2);
        if (end === -1) {
          buf += source.slice(i);
          i = n;
        } else {
          buf += source.slice(i, end + 1);
          i = end + 1;
        }
        continue;
      }

      if (ch === "/" && source[i + 1] === "*") {
        const end = source.indexOf("*/", i + 2);
        if (end === -1) {
          buf += source.slice(i);
          i = n;
        } else {
          buf += source.slice(i, end + 2);
          i = end + 2;
        }
        continue;
      }

      if (ch === "'" || ch === '"') {
        buf += scanString(ch);
        continue;
      }

      if (ch === "/" && _canStartRegex(buf)) {
        buf += scanRegex();
        continue;
      }

      const prev = i > 0 ? source[i - 1] : " ";
      const isBoundary = !/[A-Za-z0-9_$.]/.test(prev);
      if (isBoundary && source.startsWith("css`", i)) {
        buf += scanLitTemplate("css");
        continue;
      }
      if (isBoundary && source.startsWith("html`", i)) {
        buf += scanLitTemplate("html");
        continue;
      }

      if (ch === "`") {
        buf += scanPlainTemplate();
        continue;
      }

      if (stopAtCloseBrace) {
        if (ch === "{") {
          braceDepth += 1;
        } else if (ch === "}") {
          if (braceDepth === 0) {
            buf += "}";
            i += 1;
            return buf;
          }
          braceDepth -= 1;
        }
      }

      buf += ch;
      i += 1;
    }
    return buf;
  };

  return scanCode(false);
}

const litTemplateMinifyPlugin = {
  name: "lit-template-minify",
  setup(pluginBuild) {
    pluginBuild.onLoad({ filter: /\.ts$/ }, async (args) => {
      const raw = await fs.promises.readFile(args.path, "utf8");
      if (!raw.includes("css`") && !raw.includes("html`")) {
        return undefined;
      }
      return {
        contents: minifyLitTemplates(raw),
        loader: "ts",
      };
    });
  },
};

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
      plugins: [litTemplateMinifyPlugin],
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
