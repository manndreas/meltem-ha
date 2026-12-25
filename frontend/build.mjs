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

const _MARKUP_TAG_NAMES =
  "svg|div|g|defs|linearGradient|radialGradient|clipPath|path|rect|circle|ellipse|polygon|polyline|line|span";
const _PLAIN_MARKUP_START_RE = new RegExp(`^\\s*<(?:${_MARKUP_TAG_NAMES})\\b`);
const _PLAIN_MARKUP_HINT_RE = new RegExp(`\`\\s*<(?:${_MARKUP_TAG_NAMES})\\b`);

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

// Distinguish regex literals from division so regex bodies cannot confuse template scanning.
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

/**
 * Minify a single static CSS segment while preserving quoted strings, `url(...)`,
 * CSS `calc()` spacing, and descendant pseudo-selectors (never strip space before `:`).
 */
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

  const scanCssQuoted = (quote) => {
    out += quote;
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
  };

  while (i < n) {
    const ch = segment[i];
    if (ch === "/" && segment[i + 1] === "*") {
      // Consume whole comment so quotes or `url(` inside it cannot trigger string scanning.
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
      scanCssQuoted(ch);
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
          scanCssQuoted(uc);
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

/**
 * Conservatively minify an HTML/SVG template segment: strips HTML comments and
 * collapses inter-tag newlines outside `<pre>`, `<textarea>`, `<text>`, and `<tspan>`.
 */
function _minifyHtmlSegment(segment, htmlState) {
  const tagRe = /<\/?(pre|textarea|text|tspan)\b[^>]*>/gi;
  let out = "";
  let lastIdx = 0;
  let match = tagRe.exec(segment);

  const transform = (chunk, precededByTag, followedByTag) => {
    if (htmlState.preDepth > 0) return chunk;
    let cleaned = chunk.replace(/<!--[\s\S]*?-->/g, "").replace(/>\s*\n\s*</g, "><");
    if (precededByTag) {
      cleaned = cleaned.replace(/^\s*\n\s*</, "<");
    }
    if (followedByTag) {
      cleaned = cleaned.replace(/>\s*\n\s*$/, ">");
    }
    return cleaned.replace(/\s*\n\s*/g, " ");
  };

  let afterTag = false;
  while (match !== null) {
    out += transform(segment.slice(lastIdx, match.index), afterTag, true);
    const fullTag = match[0];
    const isClose = fullTag.startsWith("</");
    if (isClose) {
      htmlState.preDepth = Math.max(0, htmlState.preDepth - 1);
    } else if (!fullTag.endsWith("/>")) {
      htmlState.preDepth += 1;
    }
    out += fullTag;
    lastIdx = match.index + fullTag.length;
    afterTag = true;
    match = tagRe.exec(segment);
  }
  out += transform(segment.slice(lastIdx), afterTag, false);
  return out;
}

/**
 * Conservatively minify Lit `css\`...\``, `html\`...\``, and `svg\`...\`` tagged
 * template literals — plus multi-line plain SVG/HTML string templates — without
 * touching JS comments, string/regex literals, CSS `calc()` spacing, CSS strings,
 * or `<pre>`/`<textarea>`/`<text>`/`<tspan>` content.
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
      // Regexes cannot span newlines; bail out to bound any `_canStartRegex` false positive.
      if (ch === "\n") break;
    }
    while (i < n && /[A-Za-z]/.test(source[i])) {
      buf += source[i];
      i += 1;
    }
    return buf;
  };

  const scanTemplateParts = () => {
    /** @type {Array<{ type: "seg" | "expr", text: string }>} */
    const parts = [];
    let segment = "";
    let hasNewline = false;

    const pushSeg = () => {
      parts.push({ type: "seg", text: segment });
      if (segment.includes("\n")) hasNewline = true;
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
        pushSeg();
        i += 1;
        break;
      }
      if (ch === "$" && source[i + 1] === "{") {
        pushSeg();
        i += 2;
        parts.push({ type: "expr", text: `\${${scanCode(true)}` });
        continue;
      }
      segment += ch;
      i += 1;
    }
    return { parts, hasNewline };
  };

  const scanPlainTemplate = () => {
    i += 1;
    const { parts, hasNewline } = scanTemplateParts();

    const firstSeg = parts[0]?.type === "seg" ? parts[0].text : "";
    const lastPart = parts[parts.length - 1];
    const lastSeg = lastPart?.type === "seg" ? lastPart.text : "";
    const isPlainMarkup =
      hasNewline && _PLAIN_MARKUP_START_RE.test(firstSeg) && />\s*$/.test(lastSeg);

    if (!isPlainMarkup) {
      return `\`${parts.map((p) => p.text).join("")}\``;
    }

    const htmlState = { preDepth: 0 };
    let out = "`";
    for (let idx = 0; idx < parts.length; idx += 1) {
      const part = parts[idx];
      if (part.type === "expr") {
        out += part.text;
        continue;
      }
      let minSeg = _minifyHtmlSegment(part.text, htmlState);
      if (idx === 0) minSeg = minSeg.replace(/^\s+/, "");
      if (idx === parts.length - 1) minSeg = minSeg.replace(/\s+$/, "");
      out += minSeg;
    }
    return `${out}\``;
  };

  const scanLitTemplate = (tag) => {
    i += tag.length + 1;
    const { parts } = scanTemplateParts();
    const htmlState = { preDepth: 0 };
    let buf = `${tag}\``;
    for (const part of parts) {
      if (part.type === "expr") {
        buf += part.text;
      } else if (part.text) {
        buf +=
          tag === "css" ? _minifyCssSegment(part.text) : _minifyHtmlSegment(part.text, htmlState);
      }
    }
    return `${buf}\``;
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

      // Match bare `css\`` / `html\`` / `svg\`` tags only (ignore member access or prefixed ids).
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
      if (isBoundary && source.startsWith("svg`", i)) {
        buf += scanLitTemplate("svg");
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
      if (
        !raw.includes("css`") &&
        !raw.includes("html`") &&
        !raw.includes("svg`") &&
        !_PLAIN_MARKUP_HINT_RE.test(raw)
      ) {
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
