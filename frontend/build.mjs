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
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const repoRoot = path.resolve(import.meta.dirname, "..");
const entryPoint = path.join(repoRoot, "frontend/src/index.ts");
const outdir = path.join(repoRoot, "custom_components/meltem_ventilation/frontend/bundle");
const ENTRY_CHUNK_NAME = "meltem-ventilation-strategy.js";
/** ECMAScript target passed to esbuild (aligned with `tsconfig.json`). */
export const ESBUILD_TARGET = Object.freeze(["es2023"]);

const _MARKUP_TAG_NAMES =
  "svg|div|g|defs|linearGradient|radialGradient|clipPath|path|rect|circle|ellipse|polygon|polyline|line|span";
const _PLAIN_MARKUP_START_RE = new RegExp(`^\\s*<(?:${_MARKUP_TAG_NAMES})(?=[\\s/>]|$)`);
const _PLAIN_MARKUP_HINT_RE = new RegExp(`\`\\s*<(?:${_MARKUP_TAG_NAMES})(?=[\\s/>]|$)`);

const _CSS_URL_RE = /url\s*\(/iy;
const _PRESERVED_HTML_OPEN_RE = /<(pre|textarea|text|tspan)(?=[\s/>]|$)/iy;
const _PRESERVED_HTML_CLOSE_RE = /<\/(pre|textarea|text|tspan)\s*>/iy;

const _REGEX_PRECEDING_KEYWORDS = new Set([
  "return",
  "case",
  "default",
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

const _REGEX_PRECEDING_PUNCT = new Set([
  "(",
  "[",
  "{",
  "}",
  ":",
  ";",
  ",",
  "=",
  "&",
  "|",
  "?",
  "+",
  "-",
  "*",
  "%",
  "^",
  "~",
  "<",
  ">",
]);

function _scanCssQuoted(segment, startIdx, quote) {
  const n = segment.length;
  let i = startIdx + 1;
  while (i < n) {
    const ch = segment[i];
    if (ch === "\\" && i + 1 < n) {
      i += 2;
      continue;
    }
    i += 1;
    if (ch === quote) break;
  }
  return { text: segment.slice(startIdx, i), nextIdx: i };
}

function _scanCssUrl(segment, startIdx) {
  const n = segment.length;
  const openIdx = segment.indexOf("(", startIdx);
  let i = openIdx + 1;
  while (i < n) {
    const ch = segment[i];
    if (ch === "'" || ch === '"') {
      ({ nextIdx: i } = _scanCssQuoted(segment, i, ch));
      continue;
    }
    if (ch === "\\" && i + 1 < n) {
      i += 2;
      continue;
    }
    i += 1;
    if (ch === ")") break;
  }
  return { text: segment.slice(startIdx, i), nextIdx: i };
}

function _minifyCssPlain(plain) {
  return plain
    .replace(/\s*\n\s*/g, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/(\s*)([{};])(\s*)/g, (_match, pre, punct, _post, offset, str) => {
      // Preserve single-space custom property toggle values (`--flag: ;` / `--flag: }`).
      if (punct !== "{" && pre && offset > 0 && str[offset - 1] === ":") {
        return ` ${punct}`;
      }
      return punct;
    })
    .replace(/;+}/g, "}");
}

/**
 * Minify a single static CSS segment while preserving quoted strings, `url(...)`,
 * CSS `calc()` spacing, custom-property space toggles, and descendant pseudo-selectors.
 */
function _minifyCssSegment(segment) {
  let out = "";
  let i = 0;
  const n = segment.length;
  let plain = "";

  const flushPlain = () => {
    if (!plain) return;
    out += _minifyCssPlain(plain);
    plain = "";
  };

  while (i < n) {
    const ch = segment[i];
    if (ch === "/" && segment[i + 1] === "*") {
      // Skip closed comments directly so quotes or `url(` inside them cannot trigger scanning.
      const end = segment.indexOf("*/", i + 2);
      if (end === -1) {
        plain += segment.slice(i);
        break;
      }
      i = end + 2;
      continue;
    }
    if (ch === "'" || ch === '"') {
      flushPlain();
      const quoted = _scanCssQuoted(segment, i, ch);
      out += quoted.text;
      i = quoted.nextIdx;
      continue;
    }
    if ((ch === "u" || ch === "U") && (i === 0 || !/[A-Za-z0-9_-]/.test(segment[i - 1]))) {
      _CSS_URL_RE.lastIndex = i;
      if (_CSS_URL_RE.test(segment)) {
        flushPlain();
        const url = _scanCssUrl(segment, i);
        out += url.text;
        i = url.nextIdx;
        continue;
      }
    }
    plain += ch;
    i += 1;
  }
  flushPlain();
  return out;
}

function _createHtmlState() {
  return {
    /** @type {string[]} */
    preserveStack: [],
    inOpenTag: false,
    attrQuote: "",
    /** @type {string | null} */
    pendingPreservedTag: null,
    lastTagChar: "",
    inComment: false,
  };
}

function _collapseHtmlPlain(chunk, precededByTag, followedByTag) {
  if (!chunk) return "";
  let cleaned = chunk.replace(/>\s*\n\s*</g, "><");
  if (precededByTag && followedByTag && /^\s*\n\s*$/.test(cleaned)) {
    return "";
  }
  if (precededByTag) {
    cleaned = cleaned.replace(/^\s*\n\s*</, "<");
  }
  if (followedByTag) {
    cleaned = cleaned.replace(/>\s*\n\s*$/, ">");
  }
  return cleaned.replace(/\s*\n\s*/g, " ");
}

function _popPreservedTag(stack, tagName) {
  const idx = stack.lastIndexOf(tagName);
  if (idx !== -1) {
    stack.length = idx;
  }
}

/**
 * Conservatively minify an HTML/SVG template segment: strips single-segment HTML
 * comments and collapses inter-tag newlines outside `<pre>`, `<textarea>`, `<text>`,
 * and `<tspan>`, tracking open tags and quoted attributes across `${...}` expressions.
 */
function _minifyHtmlSegment(segment, htmlState) {
  const n = segment.length;
  let i = 0;
  let out = "";
  let plain = "";
  let afterTag = false;

  const flushPlain = (followedByTag) => {
    if (!plain) return;
    out += _collapseHtmlPlain(plain, afterTag, followedByTag);
    plain = "";
    afterTag = false;
  };

  const emitChar = (ch) => {
    if (htmlState.preserveStack.length > 0) {
      out += ch;
    } else {
      plain += ch;
    }
  };

  while (i < n) {
    // 1. Continuation of an HTML comment that spanned a `${...}` expression.
    if (htmlState.inComment) {
      const endIdx = segment.indexOf("-->", i);
      if (endIdx === -1) {
        out += segment.slice(i);
        return out;
      }
      out += segment.slice(i, endIdx + 3);
      htmlState.inComment = false;
      if (htmlState.preserveStack.length === 0) {
        afterTag = true;
      }
      i = endIdx + 3;
      continue;
    }

    // 2. Quoted attribute value inside an open start tag (copy verbatim).
    if (htmlState.attrQuote) {
      const ch = segment[i];
      out += ch;
      i += 1;
      if (ch === htmlState.attrQuote) {
        htmlState.attrQuote = "";
        htmlState.lastTagChar = ch;
      }
      continue;
    }

    // 3. Inside an open HTML/SVG start tag (`<tag ...>`), waiting for unquoted `>`.
    if (htmlState.inOpenTag) {
      const ch = segment[i];
      if (ch === '"' || ch === "'") {
        flushPlain(false);
        htmlState.attrQuote = ch;
        out += ch;
        i += 1;
        continue;
      }
      if (ch === ">") {
        const isSelfClosing = htmlState.lastTagChar === "/";
        const pendingTag = htmlState.pendingPreservedTag;
        htmlState.inOpenTag = false;
        htmlState.pendingPreservedTag = null;
        htmlState.lastTagChar = "";
        emitChar(">");
        if (pendingTag) {
          flushPlain(false);
          if (!isSelfClosing) {
            htmlState.preserveStack.push(pendingTag);
          } else if (htmlState.preserveStack.length === 0) {
            afterTag = true;
          }
        }
        i += 1;
        continue;
      }
      emitChar(ch);
      htmlState.lastTagChar = ch;
      i += 1;
      continue;
    }

    // 4. Inside `<textarea>` (HTML RCDATA): only `</textarea>` closes it.
    const topPreserved = htmlState.preserveStack[htmlState.preserveStack.length - 1];
    if (topPreserved === "textarea") {
      if (segment[i] === "<" && segment[i + 1] === "/") {
        _PRESERVED_HTML_CLOSE_RE.lastIndex = i;
        const closeMatch = _PRESERVED_HTML_CLOSE_RE.exec(segment);
        if (closeMatch && closeMatch[1].toLowerCase() === "textarea") {
          htmlState.preserveStack.pop();
          out += closeMatch[0];
          i += closeMatch[0].length;
          if (htmlState.preserveStack.length === 0) {
            afterTag = true;
          }
          continue;
        }
      }
      out += segment[i];
      i += 1;
      continue;
    }

    // 5. HTML comments (`<!-- ... -->`).
    if (segment.startsWith("<!--", i)) {
      const endIdx = segment.indexOf("-->", i + 4);
      if (htmlState.preserveStack.length > 0) {
        if (endIdx === -1) {
          out += segment.slice(i);
          htmlState.inComment = true;
          return out;
        }
        out += segment.slice(i, endIdx + 3);
        i = endIdx + 3;
        continue;
      }
      if (endIdx === -1) {
        // Comment spans an expression: keep delimiters intact so `${...}` stays commented out.
        flushPlain(true);
        out += segment.slice(i);
        htmlState.inComment = true;
        return out;
      }
      i = endIdx + 3;
      continue;
    }

    // 6. Opening/closing preserved tags and normal start tags.
    if (segment[i] === "<") {
      if (segment[i + 1] === "/") {
        _PRESERVED_HTML_CLOSE_RE.lastIndex = i;
        const closeMatch = _PRESERVED_HTML_CLOSE_RE.exec(segment);
        if (closeMatch) {
          const tagName = closeMatch[1].toLowerCase();
          if (htmlState.preserveStack.length === 0) {
            flushPlain(true);
            out += closeMatch[0];
            afterTag = true;
          } else {
            _popPreservedTag(htmlState.preserveStack, tagName);
            out += closeMatch[0];
            if (htmlState.preserveStack.length === 0) {
              afterTag = true;
            }
          }
          i += closeMatch[0].length;
          continue;
        }
      } else {
        _PRESERVED_HTML_OPEN_RE.lastIndex = i;
        const openMatch = _PRESERVED_HTML_OPEN_RE.exec(segment);
        if (openMatch) {
          if (htmlState.preserveStack.length === 0) {
            flushPlain(true);
          }
          htmlState.inOpenTag = true;
          htmlState.pendingPreservedTag = openMatch[1].toLowerCase();
          htmlState.lastTagChar = openMatch[0][openMatch[0].length - 1];
          if (htmlState.preserveStack.length > 0) {
            out += openMatch[0];
          } else {
            plain += openMatch[0];
          }
          i += openMatch[0].length;
          continue;
        }
        if (htmlState.preserveStack.length === 0 && i + 1 < n && /[A-Za-z]/.test(segment[i + 1])) {
          htmlState.inOpenTag = true;
          htmlState.pendingPreservedTag = null;
          htmlState.lastTagChar = "<";
          plain += "<";
          i += 1;
          continue;
        }
      }
    }

    emitChar(segment[i]);
    i += 1;
  }

  flushPlain(false);
  return out;
}

function _scanJsString(source, startIdx, quote) {
  const n = source.length;
  let i = startIdx + 1;
  while (i < n) {
    const ch = source[i];
    if (ch === "\\" && i + 1 < n) {
      i += 2;
      continue;
    }
    i += 1;
    if (ch === quote) break;
  }
  return { text: source.slice(startIdx, i), nextIdx: i };
}

function _scanJsRegex(source, startIdx) {
  const n = source.length;
  let i = startIdx + 1;
  let inClass = false;
  let closed = false;
  while (i < n) {
    const ch = source[i];
    if (ch === "\n" || ch === "\r") {
      // Regex literals cannot span newlines; bail out to bound any false positive.
      i += 1;
      break;
    }
    if (ch === "\\" && i + 1 < n) {
      const next = source[i + 1];
      if (next === "\n" || next === "\r") {
        i += 2;
        break;
      }
      i += 2;
      continue;
    }
    if (ch === "[") inClass = true;
    else if (ch === "]") inClass = false;
    i += 1;
    if (ch === "/" && !inClass) {
      closed = true;
      break;
    }
  }
  if (closed) {
    while (i < n && /[A-Za-z]/.test(source[i])) {
      i += 1;
    }
  }
  return { text: source.slice(startIdx, i), nextIdx: i, closed };
}

/**
 * Conservatively minify Lit `css\`...\``, `html\`...\``, and `svg\`...\`` tagged
 * template literals — plus multi-line untagged SVG/HTML string templates — without
 * touching JS comments, string/regex literals, non-Lit tagged templates, CSS `calc()`
 * spacing, CSS strings, or `<pre>`/`<textarea>`/`<text>`/`<tspan>` content.
 */
export function minifyLitTemplates(source) {
  const n = source.length;
  let i = 0;

  const scanTemplateParts = () => {
    /** @type {Array<{ type: "seg" | "expr", text: string }>} */
    const parts = [];
    let segment = "";
    let hasNewline = false;
    let closed = false;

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
        closed = true;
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
    if (!closed && segment) {
      pushSeg();
    }
    return { parts, hasNewline, closed };
  };

  const scanPlainTemplate = (allowPlainMarkup) => {
    i += 1;
    const { parts, hasNewline, closed } = scanTemplateParts();
    const closingQuote = closed ? "`" : "";

    const firstSeg = parts[0]?.type === "seg" ? parts[0].text : "";
    const lastPart = parts[parts.length - 1];
    const lastSeg = lastPart?.type === "seg" ? lastPart.text : "";
    const isPlainMarkup =
      allowPlainMarkup &&
      closed &&
      hasNewline &&
      _PLAIN_MARKUP_START_RE.test(firstSeg) &&
      />\s*$/.test(lastSeg);

    if (!isPlainMarkup) {
      return `\`${parts.map((p) => p.text).join("")}${closingQuote}`;
    }

    const htmlState = _createHtmlState();
    let out = "`";
    for (let idx = 0; idx < parts.length; idx += 1) {
      const part = parts[idx];
      if (part.type === "expr") {
        htmlState.lastTagChar = "";
        out += part.text;
        continue;
      }
      let minSeg = _minifyHtmlSegment(part.text, htmlState);
      if (idx === 0) minSeg = minSeg.replace(/^\s+/, "");
      if (idx === parts.length - 1) minSeg = minSeg.replace(/\s+$/, "");
      out += minSeg;
    }
    return `${out}${closingQuote}`;
  };

  const scanLitTemplate = (tag) => {
    i += 1;
    const { parts, closed } = scanTemplateParts();
    const closingQuote = closed ? "`" : "";
    if (!closed) {
      return `${tag}\`${parts.map((p) => p.text).join("")}`;
    }

    const htmlState = _createHtmlState();
    let buf = `${tag}\``;
    for (const part of parts) {
      if (part.type === "expr") {
        htmlState.lastTagChar = "";
        buf += part.text;
      } else if (part.text) {
        buf +=
          tag === "css" ? _minifyCssSegment(part.text) : _minifyHtmlSegment(part.text, htmlState);
      }
    }
    return `${buf}${closingQuote}`;
  };

  const scanCode = (stopAtCloseBrace) => {
    let buf = "";
    let braceDepth = 0;
    let regexAllowed = true;
    let prevWasDot = false;

    while (i < n) {
      const ch = source[i];

      if (ch === "/" && source[i + 1] === "/") {
        const end = source.indexOf("\n", i + 2);
        const nextIdx = end === -1 ? n : end + 1;
        buf += source.slice(i, nextIdx);
        i = nextIdx;
        continue;
      }

      if (ch === "/" && source[i + 1] === "*") {
        const end = source.indexOf("*/", i + 2);
        const nextIdx = end === -1 ? n : end + 2;
        buf += source.slice(i, nextIdx);
        i = nextIdx;
        continue;
      }

      if (ch === "'" || ch === '"') {
        const scanned = _scanJsString(source, i, ch);
        buf += scanned.text;
        i = scanned.nextIdx;
        regexAllowed = false;
        prevWasDot = false;
        continue;
      }

      if (ch === "/") {
        if (regexAllowed) {
          const scanned = _scanJsRegex(source, i);
          buf += scanned.text;
          i = scanned.nextIdx;
          regexAllowed = !scanned.closed;
          prevWasDot = false;
          continue;
        }
        buf += "/";
        i += 1;
        regexAllowed = true;
        prevWasDot = false;
        continue;
      }

      if (ch === "`") {
        buf += scanPlainTemplate(regexAllowed);
        regexAllowed = false;
        prevWasDot = false;
        continue;
      }

      if (/[A-Za-z_$]/.test(ch)) {
        const start = i;
        i += 1;
        while (i < n && /[A-Za-z0-9_$]/.test(source[i])) i += 1;
        const word = source.slice(start, i);
        // Match bare `css\`` / `html\`` / `svg\`` tags only (ignore member access or prefixed ids).
        if (
          !prevWasDot &&
          i < n &&
          source[i] === "`" &&
          (word === "css" || word === "html" || word === "svg")
        ) {
          buf += scanLitTemplate(word);
          regexAllowed = false;
          prevWasDot = false;
          continue;
        }
        buf += word;
        regexAllowed = !prevWasDot && _REGEX_PRECEDING_KEYWORDS.has(word);
        prevWasDot = false;
        continue;
      }

      if (ch >= "0" && ch <= "9") {
        const start = i;
        i += 1;
        while (i < n && /[0-9A-Za-z_$]/.test(source[i])) i += 1;
        buf += source.slice(start, i);
        regexAllowed = false;
        prevWasDot = false;
        continue;
      }

      if (/\s/.test(ch)) {
        buf += ch;
        i += 1;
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

      if (ch === ".") {
        if (source[i + 1] === "." && source[i + 2] === ".") {
          buf += "...";
          i += 3;
          regexAllowed = true;
          prevWasDot = false;
          continue;
        }
        buf += ".";
        i += 1;
        regexAllowed = false;
        prevWasDot = true;
        continue;
      }

      if (ch === "#") {
        buf += "#";
        i += 1;
        regexAllowed = false;
        prevWasDot = true;
        continue;
      }

      if ((ch === "+" || ch === "-") && source[i + 1] === ch) {
        buf += ch + ch;
        i += 2;
        regexAllowed = false;
        prevWasDot = false;
        continue;
      }

      if (ch === "!") {
        // Prefix `!` and `!=` / `!==` may precede a regex; postfix TS `x!` precedes division.
        if (source[i + 1] === "=") {
          regexAllowed = true;
        }
        buf += "!";
        i += 1;
        prevWasDot = false;
        continue;
      }

      buf += ch;
      i += 1;
      regexAllowed = _REGEX_PRECEDING_PUNCT.has(ch);
      prevWasDot = false;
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

function _pathExists(targetPath) {
  try {
    fs.lstatSync(targetPath);
    return true;
  } catch {
    return false;
  }
}

function _collectEntriesRecursive(rootDir, prefix = "", entries = new Map()) {
  let rootStat;
  try {
    rootStat = fs.statSync(rootDir);
  } catch {
    return entries;
  }
  if (!rootStat.isDirectory()) return entries;

  for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(rootDir, entry.name);
    if (entry.isDirectory()) {
      _collectEntriesRecursive(full, rel, entries);
    } else if (entry.isFile()) {
      entries.set(rel, "file");
    } else if (entry.isSymbolicLink()) {
      entries.set(rel, "symlink");
    }
  }
  return entries;
}

/** Compare two output directories by exact relative file set and byte-for-byte contents. */
export function compareDirectories(expectedDir, actualDir) {
  const expectedEntries = _collectEntriesRecursive(expectedDir);
  const actualEntries = _collectEntriesRecursive(actualDir);
  const expectedFiles = [...expectedEntries.keys()].sort();
  const actualFiles = [...actualEntries.keys()].sort();

  const missing = expectedFiles.filter((f) => !actualEntries.has(f));
  const extra = actualFiles.filter((f) => !expectedEntries.has(f));
  const changed = [];

  for (const rel of expectedFiles) {
    const actualKind = actualEntries.get(rel);
    if (!actualKind) continue;
    if (expectedEntries.get(rel) !== "file" || actualKind !== "file") {
      changed.push(rel);
      continue;
    }
    const a = fs.readFileSync(path.join(expectedDir, rel));
    const b = fs.readFileSync(path.join(actualDir, rel));
    if (!a.equals(b)) {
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
  if (rel.startsWith("..") || path.isAbsolute(rel)) return targetPath;
  return rel;
}

function _swapDirectoryAtomically(stagedDir, targetDir) {
  const backupDir = _makeTempSiblingPath(targetDir, "old");
  const hadTarget = _pathExists(targetDir);
  if (hadTarget) {
    fs.renameSync(targetDir, backupDir);
  }
  try {
    fs.renameSync(stagedDir, targetDir);
  } catch (err) {
    if (hadTarget && !_pathExists(targetDir) && _pathExists(backupDir)) {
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
  const displayOutdir = _displayPath(resolvedOutdir);
  const parentDir = path.dirname(resolvedOutdir);
  fs.mkdirSync(parentDir, { recursive: true });
  const stagedDir = _makeTempSiblingPath(resolvedOutdir, "tmp");
  // Exclusive mkdir inherits process umask (e.g. 0755) while avoiding temp-name collisions.
  fs.mkdirSync(stagedDir);

  try {
    const result = await build({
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
      plugins: [litTemplateMinifyPlugin],
      banner: {
        js: "// Meltem Modbus Frontend Bundle (TypeScript + Lit + esbuild). Edit frontend/src/ and run `npm run build`.",
      },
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

    const outputs = Object.entries(result.metafile.outputs);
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

const _CLI_USAGE = "Usage: node frontend/build.mjs [--check] [--help]";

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
