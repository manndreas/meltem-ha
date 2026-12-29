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

const _MARKUP_TAG_NAMES =
  "svg|div|g|defs|linearGradient|radialGradient|clipPath|path|rect|circle|ellipse|polygon|polyline|line|span";
const _PLAIN_MARKUP_START_RE = new RegExp(`^\\s*<(?:${_MARKUP_TAG_NAMES})(?=[\\s/>]|$)`);
const _PLAIN_MARKUP_HINT_RE = new RegExp(`\`\\s*<(?:${_MARKUP_TAG_NAMES})(?=[\\s/>]|$)`);

const _CSS_URL_RE = /url\s*\(/iy;
const _HTML_RAW_TEXT_TAGS = new Set(["textarea", "script", "style"]);
const _HTML_PRE_TAGS = new Set(["pre", "code", "text", "tspan"]);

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

function _createCssState() {
  return {
    /** @type {string | null} */
    quote: null,
    inUrl: false,
    inComment: false,
  };
}

/**
 * Minify a single static CSS segment while preserving quoted strings, `url(...)`,
 * CSS `calc()` spacing, empty custom properties (`--x: ;`), and descendant
 * pseudo-selectors across `${...}` template interpolations.
 */
function _minifyCssSegment(segment, cssState) {
  let out = "";
  let i = 0;
  const n = segment.length;
  let plain = "";

  const flushPlain = () => {
    if (!plain) return;
    // Collapse all whitespace runs first so the punctuation pass is strictly linear (no ReDoS).
    out += plain
      .replace(/\s+/g, " ")
      .replace(/ ?([{};]) ?/g, (match, punct, offset, str) => {
        // CSS Custom Properties require at least one whitespace token for empty values (`--x: ;`).
        if (
          (punct === ";" || punct === "}") &&
          match.startsWith(" ") &&
          offset > 0 &&
          str[offset - 1] === ":"
        ) {
          return ` ${punct}`;
        }
        return punct;
      })
      .replace(/;+}/g, (_match, offset, str) => {
        if (offset >= 2 && str[offset - 1] === " " && str[offset - 2] === ":") {
          return ";}";
        }
        return "}";
      });
    plain = "";
  };

  const scanCssQuoted = (quote) => {
    while (i < n) {
      const sc = segment[i];
      out += sc;
      if (sc === "\\" && i + 1 < n) {
        out += segment[i + 1];
        i += 2;
        continue;
      }
      i += 1;
      if (sc === quote) {
        cssState.quote = null;
        return;
      }
    }
  };

  const scanCssUrl = () => {
    while (i < n) {
      const uc = segment[i];
      if (uc === "\\" && i + 1 < n) {
        out += segment.slice(i, i + 2);
        i += 2;
        continue;
      }
      if (uc === "'" || uc === '"') {
        cssState.quote = uc;
        out += uc;
        i += 1;
        scanCssQuoted(uc);
        continue;
      }
      out += uc;
      i += 1;
      if (uc === ")") {
        cssState.inUrl = false;
        return;
      }
    }
  };

  // Resume state carried across a `${...}` interpolation.
  if (cssState.inComment) {
    const end = segment.indexOf("*/", i);
    if (end === -1) return segment;
    out += segment.slice(i, end + 2);
    i = end + 2;
    cssState.inComment = false;
  }
  if (cssState.quote !== null) {
    scanCssQuoted(cssState.quote);
  }
  if (cssState.inUrl && cssState.quote === null) {
    scanCssUrl();
  }

  while (i < n) {
    const ch = segment[i];
    if (ch === "/" && segment[i + 1] === "*") {
      const end = segment.indexOf("*/", i + 2);
      if (end === -1) {
        // Unclosed comment may span a `${...}` expression; keep it verbatim to protect bindings.
        flushPlain();
        cssState.inComment = true;
        out += segment.slice(i);
        return out;
      }
      i = end + 2;
      continue;
    }
    if (ch === "'" || ch === '"') {
      flushPlain();
      cssState.quote = ch;
      out += ch;
      i += 1;
      scanCssQuoted(ch);
      continue;
    }
    if ((ch === "u" || ch === "U") && (i === 0 || !/[A-Za-z0-9_-]/.test(segment[i - 1]))) {
      _CSS_URL_RE.lastIndex = i;
      const urlMatch = _CSS_URL_RE.exec(segment);
      if (urlMatch) {
        flushPlain();
        out += urlMatch[0];
        i += urlMatch[0].length;
        cssState.inUrl = true;
        scanCssUrl();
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
    /** @type {string | null} */
    rawTag: null,
    inComment: false,
    inTag: false,
    tagName: "",
    tagNameDone: false,
    isCloseTag: false,
    /** @type {string | null} */
    attrQuote: null,
    lastUnquotedChar: "",
    justClosedTag: false,
  };
}

function _popPreservedTag(stack, tagName) {
  const idx = stack.lastIndexOf(tagName);
  if (idx !== -1) {
    stack.length = idx;
  }
}

function _isTagStartAt(segment, idx) {
  const next = segment[idx + 1];
  if (!next) return false;
  if (/[A-Za-z]/.test(next)) return true;
  if (next === "/") {
    const afterSlash = segment[idx + 2];
    return Boolean(afterSlash && /[A-Za-z]/.test(afterSlash));
  }
  return false;
}

function _findRawTagCloseEnd(segment, startIdx, tagName) {
  const nameLen = tagName.length;
  let searchFrom = startIdx;
  while (searchFrom < segment.length) {
    const closeIdx = segment.indexOf("</", searchFrom);
    if (closeIdx === -1) return -1;
    const afterPrefix = closeIdx + 2 + nameLen;
    if (
      afterPrefix <= segment.length &&
      segment.slice(closeIdx + 2, afterPrefix).toLowerCase() === tagName
    ) {
      let k = afterPrefix;
      while (k < segment.length && /[ \t\r\n\f]/.test(segment[k])) k += 1;
      if (segment[k] === ">") {
        return k + 1;
      }
    }
    searchFrom = closeIdx + 2;
  }
  return -1;
}

/**
 * Conservatively minify an HTML/SVG template segment: strips complete HTML comments
 * and collapses inter-tag newlines outside `<pre>`, `<code>`, `<textarea>`, `<script>`,
 * `<style>`, `<text>`, `<tspan>`, and quoted attribute values across `${...}` bindings.
 */
function _minifyHtmlSegment(segment, htmlState) {
  let out = "";
  let i = 0;
  const n = segment.length;
  let pendingWs = "";

  const flushPendingWs = (followedByTag) => {
    if (!pendingWs) return;
    if (htmlState.justClosedTag && followedByTag && pendingWs.includes("\n")) {
      pendingWs = "";
      return;
    }
    out += pendingWs.includes("\n") ? " " : pendingWs;
    pendingWs = "";
  };

  const enterTag = () => {
    htmlState.inTag = true;
    htmlState.isCloseTag = segment[i + 1] === "/";
    htmlState.tagName = "";
    htmlState.tagNameDone = false;
    htmlState.lastUnquotedChar = "";
    if (htmlState.isCloseTag) {
      out += "</";
      i += 2;
    } else {
      out += "<";
      i += 1;
    }
  };

  while (i < n) {
    if (htmlState.inComment) {
      const end = segment.indexOf("-->", i);
      if (end === -1) {
        out += segment.slice(i);
        return out;
      }
      out += segment.slice(i, end + 3);
      i = end + 3;
      htmlState.inComment = false;
      htmlState.justClosedTag = htmlState.preserveStack.length === 0 && htmlState.rawTag === null;
      continue;
    }

    if (htmlState.rawTag !== null) {
      const closeEnd = _findRawTagCloseEnd(segment, i, htmlState.rawTag);
      if (closeEnd === -1) {
        out += segment.slice(i);
        return out;
      }
      out += segment.slice(i, closeEnd);
      i = closeEnd;
      htmlState.rawTag = null;
      htmlState.justClosedTag = htmlState.preserveStack.length === 0;
      continue;
    }

    if (htmlState.inTag) {
      if (htmlState.attrQuote !== null) {
        const end = segment.indexOf(htmlState.attrQuote, i);
        if (end === -1) {
          out += segment.slice(i);
          return out;
        }
        out += segment.slice(i, end + 1);
        i = end + 1;
        htmlState.attrQuote = null;
        htmlState.lastUnquotedChar = "";
        continue;
      }

      const ch = segment[i];
      if (!htmlState.tagNameDone) {
        if (!/[\s/>]/.test(ch)) {
          htmlState.tagName += ch.toLowerCase();
          out += ch;
          htmlState.lastUnquotedChar = ch;
          i += 1;
          continue;
        }
        htmlState.tagNameDone = true;
      }

      if (ch === '"' || ch === "'") {
        htmlState.attrQuote = ch;
        out += ch;
        i += 1;
        continue;
      }

      if (ch === ">") {
        out += ">";
        i += 1;
        const selfClosing = htmlState.lastUnquotedChar === "/";
        const tag = htmlState.tagName;
        const isClose = htmlState.isCloseTag;
        htmlState.inTag = false;
        htmlState.tagName = "";
        htmlState.tagNameDone = false;
        htmlState.isCloseTag = false;
        htmlState.lastUnquotedChar = "";

        if (_HTML_RAW_TEXT_TAGS.has(tag) && !isClose && !selfClosing) {
          htmlState.rawTag = tag;
        } else if (_HTML_PRE_TAGS.has(tag)) {
          if (isClose) {
            _popPreservedTag(htmlState.preserveStack, tag);
          } else if (!selfClosing) {
            htmlState.preserveStack.push(tag);
          }
        }
        htmlState.justClosedTag = htmlState.preserveStack.length === 0 && htmlState.rawTag === null;
        continue;
      }

      if (htmlState.preserveStack.length === 0 && /\s/.test(ch)) {
        let wsEnd = i + 1;
        while (wsEnd < n && /\s/.test(segment[wsEnd])) wsEnd += 1;
        const ws = segment.slice(i, wsEnd);
        out += ws.includes("\n") ? " " : ws;
        htmlState.lastUnquotedChar = "";
        i = wsEnd;
        continue;
      }

      out += ch;
      htmlState.lastUnquotedChar = /\s/.test(ch) ? "" : ch;
      i += 1;
      continue;
    }

    if (htmlState.preserveStack.length > 0) {
      if (segment.startsWith("<!--", i)) {
        const end = segment.indexOf("-->", i + 4);
        if (end === -1) {
          htmlState.inComment = true;
          out += segment.slice(i);
          return out;
        }
        out += segment.slice(i, end + 3);
        i = end + 3;
        continue;
      }
      if (segment[i] === "<" && _isTagStartAt(segment, i)) {
        enterTag();
        continue;
      }
      out += segment[i];
      i += 1;
      continue;
    }

    const ch = segment[i];
    if (/\s/.test(ch)) {
      let wsEnd = i + 1;
      while (wsEnd < n && /\s/.test(segment[wsEnd])) wsEnd += 1;
      pendingWs += segment.slice(i, wsEnd);
      i = wsEnd;
      continue;
    }

    if (ch === "<" && segment.startsWith("<!--", i)) {
      const end = segment.indexOf("-->", i + 4);
      if (end === -1) {
        // Unclosed comment may span a `${...}` binding; keep verbatim so Lit part order stays intact.
        flushPendingWs(true);
        htmlState.justClosedTag = false;
        htmlState.inComment = true;
        out += segment.slice(i);
        return out;
      }
      i = end + 3;
      continue;
    }

    if (ch === "<" && _isTagStartAt(segment, i)) {
      flushPendingWs(true);
      htmlState.justClosedTag = false;
      enterTag();
      continue;
    }

    flushPendingWs(false);
    htmlState.justClosedTag = false;
    out += ch;
    i += 1;
  }

  flushPendingWs(false);
  htmlState.justClosedTag = false;
  return out;
}

function _advanceHtmlStateForExpr(htmlState) {
  htmlState.justClosedTag = false;
  if (htmlState.inTag && htmlState.attrQuote === null) {
    htmlState.lastUnquotedChar = "";
    htmlState.tagNameDone = true;
  }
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
 * spacing, CSS strings, empty CSS custom properties, or `<pre>`/`<code>`/`<textarea>`/
 * `<script>`/`<style>`/`<text>`/`<tspan>` content.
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
        _advanceHtmlStateForExpr(htmlState);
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
    if (!closed) {
      return `${tag}\`${parts.map((p) => p.text).join("")}`;
    }

    const cssState = _createCssState();
    const htmlState = _createHtmlState();
    let buf = `${tag}\``;
    for (const part of parts) {
      if (part.type === "expr") {
        if (tag !== "css") _advanceHtmlStateForExpr(htmlState);
        buf += part.text;
      } else if (part.text) {
        buf +=
          tag === "css"
            ? _minifyCssSegment(part.text, cssState)
            : _minifyHtmlSegment(part.text, htmlState);
      }
    }
    return `${buf}\``;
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
