/**
 * Static & runtime CSS parity guards across all Meltem Lit cards, shared
 * components, chrome helpers, and design-system token stylesheets.
 *
 * Verifies:
 * - Every prefixed (`mv-*`, `cm-*`, `fm-*`, `sh-*`, `mc-*`, `us-*`) class
 *   referenced in `html` / `svg` templates or helper class options is defined
 *   in the element's runtime Lit `static styles`, used as a DOM selector hook
 *   in TypeScript, or explicitly listed in `DOM_TEST_HOOK_ALLOWLIST`.
 * - Every card and shared Lit component loads `MV_TOKENS` first in runtime
 *   `static styles` and includes every `MV_*_STYLES` sheet required by the
 *   `chrome.ts` helpers it invokes.
 * - Fallback-less custom properties (`var(--mv-*)` / card-prefixed vars),
 *   `color-mix(...)`, `--mv-focus-ring`, and `@media (prefers-reduced-motion: reduce)`
 *   stay consistent across all runtime stylesheets.
 * - `DOM_TEST_HOOK_ALLOWLIST` stays minimal (every entry is genuinely required
 *   and referenced in tests) and frontend tests stay free of internal review IDs.
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { CSSResult, CSSResultGroup } from "lit";
import { describe, expect, it } from "vitest";

import * as chromeHelpers from "../src/cards/chrome.ts";
import { MV_HOUSE_FLOW_STYLES } from "../src/cards/house_flow/house-flow-styles.ts";
import * as cardPatternStyles from "../src/styles/card_patterns.ts";
import * as tokenStyles from "../src/styles/tokens.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const SRC_ROOT = path.join(REPO_ROOT, "frontend/src");
const CARDS_DIR = path.join(SRC_ROOT, "cards");
const COMPONENTS_DIR = path.join(SRC_ROOT, "components");

const CHECKED_PREFIXES = "mv|cm|dc|fm|ig|sc|sh|mc|us";
/** Prefixes that must always map to a loaded CSS selector (or explicit JS/test hook). */
const CHECKED_CLASS_PREFIX_RE = new RegExp(`^(?:${CHECKED_PREFIXES})-`);
const CHECKED_CSS_VAR_DEF_RE = new RegExp(`(--(?:${CHECKED_PREFIXES})-[a-zA-Z0-9_-]+)\\s*:`, "g");
const CHECKED_CSS_VAR_FALLBACKLESS_RE = new RegExp(
  `var\\(\\s*(--(?:${CHECKED_PREFIXES})-[a-zA-Z0-9_-]+)\\s*\\)`,
  "g",
);
const CHECKED_SET_PROP_RE = new RegExp(
  `setProperty\\s*\\(\\s*["'](--(?:${CHECKED_PREFIXES})-[a-zA-Z0-9_-]+)["']`,
  "g",
);

/**
 * Minimal allowlist of semantic classes intentionally attached purely as stable
 * selector hooks for unit/browser tests (styling comes from sibling `mv-*`
 * classes and no runtime JS selector references them). Every entry is verified
 * below to be both required by the parity check and referenced in `frontend/tests/`.
 */
const DOM_TEST_HOOK_ALLOWLIST = new Set<string>([
  "fm-filter-status",
  "mv-cv-banner-pending",
  "mv-cv-gateway-offline",
  "mv-cv-swap-btn",
  "mv-cv-write-alert",
]);

/** Object property names used by chrome/card render helpers to forward CSS classes. */
const CLASS_PROP_NAMES = new Set<string>([
  "actionsClass",
  "areaClass",
  "baseClass",
  "className",
  "extraClass",
  "extraCls",
  "iconClass",
  "titleClass",
]);

/** Keywords that can legally precede a JavaScript regex literal. */
const REGEX_PRECEDING_KEYWORDS = new Set<string>([
  "await",
  "case",
  "delete",
  "do",
  "else",
  "in",
  "instanceof",
  "new",
  "of",
  "return",
  "throw",
  "typeof",
  "void",
  "yield",
]);

const COLOR_MIX_SPACE_RE =
  /^in\s+(?:srgb|srgb-linear|display-p3|a98-rgb|prophoto-rgb|rec2020|lab|oklab|xyz|xyz-d50|xyz-d65|(?:hsl|hwb|lch|oklch)(?:\s+(?:shorter|longer|increasing|decreasing)\s+hue)?)\s*,/i;

const CSS_CLASS_IDENT_RE = /^[a-zA-Z_-][a-zA-Z0-9_-]*$/;
const CSS_CLASS_SELECTOR_RE = /\.([a-zA-Z_-][a-zA-Z0-9_-]*)/g;

interface TemplateChunk {
  readonly pattern: string;
  readonly expressions: readonly string[];
}

interface ParsedClassRef {
  readonly className: string;
  readonly file: string;
}

interface CodeDepth {
  paren: number;
  bracket: number;
  brace: number;
}

interface ElementStyleInfo {
  readonly sheets: readonly CSSResult[];
  readonly cssText: string;
  readonly classes: ReadonlySet<string>;
}

interface CardTarget {
  readonly name: string;
  readonly elementFile: string;
  readonly sourceFiles: readonly string[];
}

interface LocalBindings {
  readonly declarations: Map<string, string[]>;
  readonly pushedItems: Map<string, string[]>;
}

interface TargetRefsAndHooks {
  readonly refs: readonly ParsedClassRef[];
  readonly jsHooks: ReadonlySet<string>;
}

interface CssRule {
  readonly selector: string;
  readonly body: string;
}

interface JsComment {
  readonly start: number;
  readonly end: number;
  readonly line: number;
  readonly text: string;
}

const _styleInfoCache = new Map<string, Promise<ElementStyleInfo>>();
const _fileSourceCache = new Map<string, string>();
const _fileAnalysisCache = new Map<string, TargetRefsAndHooks>();

function readSourceCached(filePath: string): string {
  let src = _fileSourceCache.get(filePath);
  if (src === undefined) {
    src = fs.readFileSync(filePath, "utf8");
    _fileSourceCache.set(filePath, src);
  }
  return src;
}

function listTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listTsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".ts")) {
      out.push(full);
    }
  }
  return out.sort();
}

function isCssResult(value: unknown): value is CSSResult {
  return (
    typeof value === "object" &&
    value !== null &&
    "cssText" in value &&
    typeof value.cssText === "string"
  );
}

function isStyledCtor(value: unknown): value is { styles?: CSSResultGroup } {
  return typeof value === "function" && "styles" in value;
}

function flattenCssResults(styles: CSSResultGroup | unknown): CSSResult[] {
  if (!styles) return [];
  if (Array.isArray(styles)) {
    return styles.flatMap((entry) => flattenCssResults(entry));
  }
  return isCssResult(styles) ? [styles] : [];
}

function skipQuoted(src: string, idx: number): number {
  const quote = src[idx];
  let i = idx + 1;
  while (i < src.length) {
    if (src[i] === "\\") {
      i += 2;
      continue;
    }
    if (src[i] === quote) return i + 1;
    i++;
  }
  return i;
}

function isRegexStart(src: string, slashIdx: number): boolean {
  let i = slashIdx - 1;
  while (i >= 0 && /\s/.test(src[i])) i--;
  if (i < 0) return true;
  const prev = src[i];
  if ("([{,;:!=?&|^~+-*%<>".includes(prev)) return true;
  if (/[a-zA-Z0-9_$]/.test(prev)) {
    let start = i;
    while (start > 0 && /[a-zA-Z0-9_$]/.test(src[start - 1])) start--;
    return REGEX_PRECEDING_KEYWORDS.has(src.slice(start, i + 1));
  }
  return false;
}

function skipRegexLiteral(src: string, idx: number): number {
  let i = idx + 1;
  let inClass = false;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "\n" || ch === "\r") return -1;
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === "[") inClass = true;
    else if (ch === "]") inClass = false;
    else if (ch === "/" && !inClass) {
      i++;
      while (i < src.length && /[a-z]/i.test(src[i])) i++;
      return i;
    }
    i++;
  }
  return -1;
}

function skipTemplateLiteral(src: string, idx: number): number {
  let i = idx + 1;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === "`") return i + 1;
    if (ch === "$" && src[i + 1] === "{") {
      i = skipBalancedBraces(src, i + 2);
      continue;
    }
    i++;
  }
  return i;
}

/** Advance past a JS comment, string, template literal, or regex literal at `idx`, or return `-1`. */
function skipNonCode(src: string, idx: number, includeTemplates = true): number {
  const ch = src[idx];
  if (ch === "/" && src[idx + 1] === "/") {
    const nl = src.indexOf("\n", idx + 2);
    return nl === -1 ? src.length : nl + 1;
  }
  if (ch === "/" && src[idx + 1] === "*") {
    const end = src.indexOf("*/", idx + 2);
    return end === -1 ? src.length : end + 2;
  }
  if (ch === "'" || ch === '"') return skipQuoted(src, idx);
  if (includeTemplates && ch === "`") return skipTemplateLiteral(src, idx);
  if (ch === "/" && isRegexStart(src, idx)) {
    const afterRegex = skipRegexLiteral(src, idx);
    if (afterRegex !== -1) return afterRegex;
  }
  return -1;
}

function skipBalancedBraces(src: string, start: number): number {
  let i = start;
  let depth = 1;
  while (i < src.length && depth > 0) {
    const skipped = skipNonCode(src, i);
    if (skipped !== -1) {
      i = skipped;
      continue;
    }
    if (src[i] === "{") depth++;
    else if (src[i] === "}") depth--;
    i++;
  }
  return i;
}

/** Walk `src` from `start`, skipping comments/strings/templates/regexes and tracking `()[]{}` nesting. */
function walkCode(
  src: string,
  start: number,
  visit: (idx: number, ch: string, depth: CodeDepth) => boolean | undefined,
): number {
  let i = start;
  const depth: CodeDepth = { paren: 0, bracket: 0, brace: 0 };
  while (i < src.length) {
    const skipped = skipNonCode(src, i);
    if (skipped !== -1) {
      i = skipped;
      continue;
    }
    const ch = src[i];
    if (visit(i, ch, depth) === true) return i;
    if (ch === "(") depth.paren++;
    else if (ch === ")") depth.paren--;
    else if (ch === "[") depth.bracket++;
    else if (ch === "]") depth.bracket--;
    else if (ch === "{") depth.brace++;
    else if (ch === "}") depth.brace--;
    i++;
  }
  return i;
}

function isTopLevel(d: CodeDepth): boolean {
  return d.paren === 0 && d.bracket === 0 && d.brace === 0;
}

function countNewlines(text: string): number {
  let count = 0;
  for (let i = 0; i < text.length; i++) {
    if (text[i] === "\n") count++;
  }
  return count;
}

/** Extract all real JS/TS comments (`//` and `/* ... *\/`) with byte offsets and 1-based line numbers. */
function extractJsComments(src: string): JsComment[] {
  const comments: JsComment[] = [];
  let i = 0;
  let line = 1;
  while (i < src.length) {
    const ch = src[i];
    if (ch === "/" && src[i + 1] === "/") {
      const nl = src.indexOf("\n", i + 2);
      const end = nl === -1 ? src.length : nl;
      comments.push({ start: i, end, line, text: src.slice(i, end) });
      if (nl === -1) break;
      line++;
      i = nl + 1;
      continue;
    }
    if (ch === "/" && src[i + 1] === "*") {
      const end = src.indexOf("*/", i + 2);
      const nextIdx = end === -1 ? src.length : end + 2;
      const text = src.slice(i, nextIdx);
      comments.push({ start: i, end: nextIdx, line, text });
      line += countNewlines(text);
      i = nextIdx;
      continue;
    }
    const skipped = skipNonCode(src, i);
    if (skipped !== -1) {
      line += countNewlines(src.slice(i, skipped));
      i = skipped;
      continue;
    }
    if (ch === "\n") line++;
    i++;
  }
  return comments;
}

/** Strip JS/TS comments while preserving strings, templates, regexes, and line breaks. */
function stripJsComments(src: string): string {
  const comments = extractJsComments(src);
  if (comments.length === 0) return src;
  let out = "";
  let pos = 0;
  for (const c of comments) {
    out += src.slice(pos, c.start);
    out += c.text.replace(/[^\n]/g, " ");
    pos = c.end;
  }
  return out + src.slice(pos);
}

function parseTemplateBody(code: string, start: number): { chunk: TemplateChunk; nextIdx: number } {
  let pattern = "";
  const expressions: string[] = [];
  let i = start;
  while (i < code.length) {
    const ch = code[i];
    if (ch === "\\") {
      pattern += code.slice(i, i + 2);
      i += 2;
      continue;
    }
    if (ch === "`") {
      return { chunk: { pattern, expressions }, nextIdx: i + 1 };
    }
    if (ch === "$" && code[i + 1] === "{") {
      const exprStart = i + 2;
      const afterBrace = skipBalancedBraces(code, exprStart);
      const idx = expressions.length;
      expressions.push(code.slice(exprStart, afterBrace - 1));
      pattern += `\0EXPR_${idx}\0`;
      i = afterBrace;
      continue;
    }
    pattern += ch;
    i++;
  }
  return { chunk: { pattern, expressions }, nextIdx: i };
}

/** Recursively extract tagged templates and all JS code segments (top-level + nested `${...}`). */
function scanTemplatesAndCode(
  src: string,
  tags: ReadonlySet<string>,
): { readonly templates: readonly TemplateChunk[]; readonly codeSegments: readonly string[] } {
  const templates: TemplateChunk[] = [];
  const codeSegments: string[] = [];

  const scan = (code: string): void => {
    codeSegments.push(code);
    let i = 0;
    while (i < code.length) {
      const skipped = skipNonCode(code, i, false);
      if (skipped !== -1) {
        i = skipped;
        continue;
      }
      const ch = code[i];
      if (/[a-zA-Z_$]/.test(ch)) {
        const start = i;
        while (i < code.length && /[a-zA-Z0-9_$]/.test(code[i])) i++;
        const ident = code.slice(start, i);
        const isPropAccess = start > 0 && code[start - 1] === ".";
        if (!isPropAccess && tags.has(ident) && code[i] === "`") {
          const parsed = parseTemplateBody(code, i + 1);
          templates.push(parsed.chunk);
          for (const expr of parsed.chunk.expressions) scan(expr);
          i = parsed.nextIdx;
          continue;
        }
        continue;
      }
      if (ch === "`") {
        const parsed = parseTemplateBody(code, i + 1);
        for (const expr of parsed.chunk.expressions) scan(expr);
        i = parsed.nextIdx;
        continue;
      }
      i++;
    }
  };

  scan(src);
  return { templates, codeSegments };
}

/** Strip CSS comments, quoted strings, and `url(...)` payloads in a single pass. */
function stripCssNonCode(cssText: string): string {
  let out = "";
  let i = 0;
  while (i < cssText.length) {
    const ch = cssText[i];
    if (ch === "/" && cssText[i + 1] === "*") {
      const end = cssText.indexOf("*/", i + 2);
      out += " ";
      i = end === -1 ? cssText.length : end + 2;
      continue;
    }
    if (ch === '"' || ch === "'") {
      out += " ";
      i = skipQuoted(cssText, i);
      continue;
    }
    if (
      (ch === "u" || ch === "U") &&
      cssText.slice(i, i + 4).toLowerCase() === "url(" &&
      (i === 0 || !/[a-zA-Z0-9_-]/.test(cssText[i - 1]))
    ) {
      let j = i + 4;
      let depth = 1;
      while (j < cssText.length && depth > 0) {
        const c = cssText[j];
        if (c === '"' || c === "'") {
          j = skipQuoted(cssText, j);
          continue;
        }
        if (c === "(") depth++;
        else if (c === ")") depth--;
        j++;
      }
      out += " ";
      i = j;
      continue;
    }
    out += ch;
    i++;
  }
  return out;
}

function collectRegexGroup(text: string, re: RegExp): Set<string> {
  const out = new Set<string>();
  for (const m of text.matchAll(re)) {
    out.add(m[1]);
  }
  return out;
}

function extractCssClasses(cssText: string): Set<string> {
  return collectRegexGroup(stripCssNonCode(cssText), CSS_CLASS_SELECTOR_RE);
}

function extractFallbacklessCssVarRefs(cssText: string): Set<string> {
  return collectRegexGroup(stripCssNonCode(cssText), CHECKED_CSS_VAR_FALLBACKLESS_RE);
}

function loadElementStyleInfo(elementFile: string): Promise<ElementStyleInfo> {
  const cached = _styleInfoCache.get(elementFile);
  if (cached) return cached;
  const promise = (async (): Promise<ElementStyleInfo> => {
    const mod: Record<string, unknown> = await import(pathToFileURL(elementFile).href);
    const sheets: CSSResult[] = [];
    for (const exported of Object.values(mod)) {
      if (isStyledCtor(exported)) {
        sheets.push(...flattenCssResults(exported.styles));
      }
    }
    const cssText = sheets.map((s) => s.cssText).join("\n");
    return { sheets, cssText, classes: extractCssClasses(cssText) };
  })();
  _styleInfoCache.set(elementFile, promise);
  return promise;
}

/** Extract `const` / `let` bindings and `<ident>.push(...)` mutations across JS segments. */
function extractLocalBindings(codeSegments: readonly string[]): LocalBindings {
  const declarations = new Map<string, string[]>();
  const pushedItems = new Map<string, string[]>();
  for (const segment of codeSegments) {
    let i = 0;
    while (i < segment.length) {
      const skipped = skipNonCode(segment, i);
      if (skipped !== -1) {
        i = skipped;
        continue;
      }
      if (!/[a-zA-Z_$]/.test(segment[i])) {
        i++;
        continue;
      }
      const start = i;
      while (i < segment.length && /[a-zA-Z0-9_$]/.test(segment[i])) i++;
      const ident = segment.slice(start, i);

      if ((ident === "const" || ident === "let") && (start === 0 || segment[start - 1] !== ".")) {
        let pos = i;
        while (pos < segment.length && /\s/.test(segment[pos])) pos++;
        if (!/[a-zA-Z_$]/.test(segment[pos] ?? "")) continue;
        const nameStart = pos;
        while (pos < segment.length && /[a-zA-Z0-9_$]/.test(segment[pos])) pos++;
        const name = segment.slice(nameStart, pos);

        let eqIdx = -1;
        let angleDepth = 0;
        walkCode(segment, pos, (idx, ch, d) => {
          if (!isTopLevel(d)) return false;
          if (ch === "<") {
            angleDepth++;
            return false;
          }
          if (ch === ">" && angleDepth > 0 && segment[idx - 1] !== "=") {
            angleDepth--;
            return false;
          }
          if (angleDepth > 0) return false;
          if (ch === ";" || ch === ",") return true;
          if (
            ch === "=" &&
            segment[idx + 1] !== "=" &&
            segment[idx + 1] !== ">" &&
            segment[idx - 1] !== "="
          ) {
            eqIdx = idx;
            return true;
          }
          return false;
        });
        if (eqIdx === -1) continue;

        const rhsStart = eqIdx + 1;
        const rhsEnd = walkCode(segment, rhsStart, (_idx, ch, d) => ch === ";" && isTopLevel(d));
        const rhs = segment.slice(rhsStart, rhsEnd).trim();
        if (rhs) {
          const list = declarations.get(name) ?? [];
          list.push(rhs);
          declarations.set(name, list);
        }
        i = rhsStart;
        continue;
      }

      // Capture `<ident>.push(arg1, arg2)` mutations on local class arrays.
      let dotPos = i;
      while (dotPos < segment.length && /\s/.test(segment[dotPos])) dotPos++;
      if (segment.slice(dotPos, dotPos + 5) === ".push") {
        let openParen = dotPos + 5;
        while (openParen < segment.length && /\s/.test(segment[openParen])) openParen++;
        if (segment[openParen] === "(") {
          let closeParen = -1;
          walkCode(segment, openParen + 1, (idx, ch, d) => {
            if (ch === ")" && isTopLevel(d)) {
              closeParen = idx;
              return true;
            }
            return false;
          });
          if (closeParen !== -1) {
            const args = splitTopLevelCommas(segment.slice(openParen + 1, closeParen))
              .map((a) => a.trim())
              .filter(Boolean);
            if (args.length > 0) {
              const list = pushedItems.get(ident) ?? [];
              list.push(...args);
              pushedItems.set(ident, list);
            }
          }
        }
      }
    }
  }
  return { declarations, pushedItems };
}

function isWrappedByPair(expr: string, open: "(" | "[", close: ")" | "]"): boolean {
  if (!expr.startsWith(open) || !expr.endsWith(close)) return false;
  const field: keyof CodeDepth = open === "(" ? "paren" : "bracket";
  let wrapsAll = true;
  walkCode(expr, 0, (idx, ch, d) => {
    if (ch === close && d[field] === 1 && idx < expr.length - 1) {
      wrapsAll = false;
      return true;
    }
    return false;
  });
  return wrapsAll;
}

function findTopLevelLogicalOp(
  expr: string,
): { readonly op: "&&" | "||" | "??"; readonly idx: number } | null {
  let found: { readonly op: "&&" | "||" | "??"; readonly idx: number } | null = null;
  walkCode(expr, 0, (idx, _ch, d) => {
    if (!isTopLevel(d) || idx >= expr.length - 1) return false;
    const two = expr.slice(idx, idx + 2);
    if (two === "&&" || two === "||" || two === "??") {
      found = { op: two, idx };
      return true;
    }
    return false;
  });
  return found;
}

function splitTopLevelCommas(src: string): string[] {
  const items: string[] = [];
  let start = 0;
  walkCode(src, 0, (idx, ch, d) => {
    if (ch === "," && isTopLevel(d)) {
      const part = src.slice(start, idx).trim();
      if (part) items.push(part);
      start = idx + 1;
    }
    return false;
  });
  const tail = src.slice(start).trim();
  if (tail) items.push(tail);
  return items;
}

/** Strip a trailing `.trim()`, `.join(...)`, or `.filter(...).join(...)` method call from `expr`. */
function unwrapClassMethodChain(expr: string): string | null {
  const chainMatch =
    /^(.*?)(?:\s*\.\s*filter\s*\([^()]*\))?\s*\.\s*(?:trim\s*\(\s*\)|join\s*\(\s*(?:"[^"]*"|'[^']*')\s*\))$/s.exec(
      expr,
    );
  if (!chainMatch) return null;
  const receiver = chainMatch[1].trim();
  if (!receiver) return null;
  let balanced = true;
  const endDepth: CodeDepth = { paren: 0, bracket: 0, brace: 0 };
  walkCode(receiver, 0, (_idx, ch, d) => {
    if (ch === "(") endDepth.paren = d.paren + 1;
    else if (ch === ")") endDepth.paren = d.paren - 1;
    else if (ch === "[") endDepth.bracket = d.bracket + 1;
    else if (ch === "]") endDepth.bracket = d.bracket - 1;
    else if (ch === "{") endDepth.brace = d.brace + 1;
    else if (ch === "}") endDepth.brace = d.brace - 1;
    if (endDepth.paren < 0 || endDepth.bracket < 0 || endDepth.brace < 0) {
      balanced = false;
      return true;
    }
    return false;
  });
  return balanced && isTopLevel(endDepth) ? receiver : null;
}

function combinePrefixAndTokens(
  prefix: string,
  suffixTokens: readonly string[],
  out: string[],
): void {
  for (const tok of suffixTokens) {
    const combined = `${prefix}${tok}`;
    if (CSS_CLASS_IDENT_RE.test(combined)) out.push(combined);
  }
}

function extractClassTokensFromExpr(
  rawExpr: string,
  localBindings?: LocalBindings,
  visitedBindings = new Set<string>(),
): string[] {
  const expr = rawExpr.trim();
  if (!expr) return [];

  if (isWrappedByPair(expr, "(", ")")) {
    return extractClassTokensFromExpr(expr.slice(1, -1), localBindings, visitedBindings);
  }
  if (isWrappedByPair(expr, "[", "]")) {
    return splitTopLevelCommas(expr.slice(1, -1)).flatMap((item) =>
      extractClassTokensFromExpr(item, localBindings, visitedBindings),
    );
  }

  if (
    (expr.startsWith('"') && expr.endsWith('"') && skipQuoted(expr, 0) === expr.length) ||
    (expr.startsWith("'") && expr.endsWith("'") && skipQuoted(expr, 0) === expr.length)
  ) {
    return expr
      .slice(1, -1)
      .split(/\s+/)
      .filter((tok) => tok.length > 0);
  }

  if (expr.startsWith("`") && expr.endsWith("`") && skipTemplateLiteral(expr, 0) === expr.length) {
    const out: string[] = [];
    let i = 1;
    let staticSeg = "";
    let pendingPrefix: string | null = null;
    const flushStatic = (followedByExpr: boolean): void => {
      const endsWithWs = /\s$/.test(staticSeg);
      const parts = staticSeg.split(/\s+/).filter((tok) => tok.length > 0);
      parts.forEach((tok, idx) => {
        const isPartial =
          followedByExpr && !endsWithWs && idx === parts.length - 1 && tok.endsWith("-");
        if (isPartial) pendingPrefix = tok;
        else if (CSS_CLASS_IDENT_RE.test(tok)) out.push(tok);
      });
      staticSeg = "";
    };
    while (i < expr.length - 1) {
      const ch = expr[i];
      if (ch === "\\") {
        staticSeg += expr.slice(i, i + 2);
        i += 2;
        continue;
      }
      if (ch === "$" && expr[i + 1] === "{") {
        flushStatic(true);
        const exprStart = i + 2;
        const afterBrace = skipBalancedBraces(expr, exprStart);
        const tokens = extractClassTokensFromExpr(
          expr.slice(exprStart, afterBrace - 1),
          localBindings,
          visitedBindings,
        );
        if (pendingPrefix !== null) {
          combinePrefixAndTokens(pendingPrefix, tokens, out);
          pendingPrefix = null;
        } else {
          out.push(...tokens);
        }
        i = afterBrace;
        continue;
      }
      staticSeg += ch;
      i++;
    }
    flushStatic(false);
    return out;
  }

  let questionIdx = -1;
  let ternaryDepth = 0;
  let colonIdx = -1;
  walkCode(expr, 0, (idx, ch, d) => {
    if (!isTopLevel(d)) return false;
    if (ch === "?" && expr[idx + 1] !== "?" && expr[idx + 1] !== ".") {
      if (questionIdx === -1) questionIdx = idx;
      ternaryDepth++;
    } else if (ch === ":" && questionIdx !== -1) {
      ternaryDepth--;
      if (ternaryDepth === 0) {
        colonIdx = idx;
        return true;
      }
    }
    return false;
  });
  if (questionIdx !== -1 && colonIdx !== -1) {
    return [
      ...extractClassTokensFromExpr(
        expr.slice(questionIdx + 1, colonIdx),
        localBindings,
        visitedBindings,
      ),
      ...extractClassTokensFromExpr(expr.slice(colonIdx + 1), localBindings, visitedBindings),
    ];
  }

  const logicalOp = findTopLevelLogicalOp(expr);
  if (logicalOp !== null) {
    if (logicalOp.op === "&&") {
      return extractClassTokensFromExpr(
        expr.slice(logicalOp.idx + 2),
        localBindings,
        visitedBindings,
      );
    }
    return [
      ...extractClassTokensFromExpr(expr.slice(0, logicalOp.idx), localBindings, visitedBindings),
      ...extractClassTokensFromExpr(expr.slice(logicalOp.idx + 2), localBindings, visitedBindings),
    ];
  }

  const unwrappedChain = unwrapClassMethodChain(expr);
  if (unwrappedChain !== null) {
    return extractClassTokensFromExpr(unwrappedChain, localBindings, visitedBindings);
  }

  if (localBindings && /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(expr) && !visitedBindings.has(expr)) {
    const rhsList = localBindings.declarations.get(expr);
    const pushedList = localBindings.pushedItems.get(expr);
    if (rhsList || pushedList) {
      const nextVisited = new Set(visitedBindings);
      nextVisited.add(expr);
      return [
        ...(rhsList ?? []).flatMap((rhs) =>
          extractClassTokensFromExpr(rhs, localBindings, nextVisited),
        ),
        ...(pushedList ?? []).flatMap((arg) =>
          extractClassTokensFromExpr(arg, localBindings, nextVisited),
        ),
      ];
    }
  }

  return [];
}

/** Extract prefixed classes forwarded via helper option properties (e.g. `extraClass: "sh-callout"`). */
function extractClassPropRefs(
  codeSegments: readonly string[],
  filePath: string,
  localBindings: LocalBindings,
): ParsedClassRef[] {
  const refs: ParsedClassRef[] = [];
  for (const segment of codeSegments) {
    let i = 0;
    while (i < segment.length) {
      const skipped = skipNonCode(segment, i);
      if (skipped !== -1) {
        i = skipped;
        continue;
      }
      if (!/[a-zA-Z_$]/.test(segment[i])) {
        i++;
        continue;
      }
      const start = i;
      while (i < segment.length && /[a-zA-Z0-9_$]/.test(segment[i])) i++;
      if (!CLASS_PROP_NAMES.has(segment.slice(start, i))) continue;

      // Ensure object-property position (preceded by `{` or `,`, not `.` or `readonly`).
      let prev = start - 1;
      while (prev >= 0 && /\s/.test(segment[prev])) prev--;
      if (prev < 0 || (segment[prev] !== "{" && segment[prev] !== ",")) continue;

      let colonPos = i;
      while (colonPos < segment.length && /\s/.test(segment[colonPos])) colonPos++;
      if (segment[colonPos] !== ":" || segment[colonPos + 1] === ":") continue;

      const valStart = colonPos + 1;
      let terminator = "";
      const valEnd = walkCode(segment, valStart, (_idx, ch, d) => {
        if (isTopLevel(d) && (ch === "," || ch === "}" || ch === ";")) {
          terminator = ch;
          return true;
        }
        return false;
      });
      // Interface / type signatures terminate with `;`; object literal properties end with `,` or `}`.
      if (terminator === ";") continue;

      const valExpr = segment.slice(valStart, valEnd).trim();
      for (const cls of extractClassTokensFromExpr(valExpr, localBindings)) {
        refs.push({ className: cls, file: filePath });
      }
    }
  }
  return refs;
}

function extractTemplateClassRefsFromSource(src: string, filePath: string): ParsedClassRef[] {
  const { templates, codeSegments } = scanTemplatesAndCode(
    stripJsComments(src),
    new Set(["html", "svg"]),
  );
  const localBindings = extractLocalBindings(codeSegments);
  const refs: ParsedClassRef[] = [];
  const classAttrRe = /(?<![a-zA-Z0-9_-])class\s*=\s*(?:"([^"]*)"|'([^']*)'|(\0EXPR_\d+\0))/g;

  for (const tpl of templates) {
    for (const match of tpl.pattern.matchAll(classAttrRe)) {
      const attrVal = match[1] ?? match[2] ?? match[3] ?? "";
      for (const rawTok of attrVal.split(/\s+/)) {
        if (!rawTok) continue;
        const singleExprMatch = /^\0EXPR_(\d+)\0$/.exec(rawTok);
        if (singleExprMatch) {
          const expr = tpl.expressions[Number(singleExprMatch[1])] ?? "";
          for (const cls of extractClassTokensFromExpr(expr, localBindings)) {
            refs.push({ className: cls, file: filePath });
          }
          continue;
        }
        if (rawTok.includes("\0EXPR_")) {
          const parts = rawTok.split(/\0EXPR_(\d+)\0/);
          let pendingPrefix: string | null = null;
          for (let idx = 0; idx < parts.length; idx++) {
            const part = parts[idx];
            if (!part) continue;
            if (idx % 2 === 1) {
              const expr = tpl.expressions[Number(part)] ?? "";
              const exprTokens = extractClassTokensFromExpr(expr, localBindings);
              if (pendingPrefix !== null) {
                const combined: string[] = [];
                combinePrefixAndTokens(pendingPrefix, exprTokens, combined);
                for (const cls of combined) refs.push({ className: cls, file: filePath });
                pendingPrefix = null;
              } else {
                for (const cls of exprTokens) refs.push({ className: cls, file: filePath });
              }
            } else if (part.endsWith("-")) {
              pendingPrefix = part;
            } else if (CSS_CLASS_IDENT_RE.test(part)) {
              pendingPrefix = null;
              refs.push({ className: part, file: filePath });
            }
          }
          continue;
        }
        refs.push({ className: rawTok, file: filePath });
      }
    }
  }

  refs.push(...extractClassPropRefs(codeSegments, filePath, localBindings));
  return refs;
}

function extractJsClassHooksFromSource(src: string): Set<string> {
  const code = stripJsComments(src);
  const { codeSegments } = scanTemplatesAndCode(code, new Set());
  const localBindings = extractLocalBindings(codeSegments);
  const hooks = new Set<string>();
  const addClassesFromSelector = (sel: string): void => {
    const cleaned = sel.replace(/\$\{[^}]*\}/g, " ");
    for (const cm of cleaned.matchAll(CSS_CLASS_SELECTOR_RE)) hooks.add(cm[1]);
  };

  const selectorCallRe =
    /(?:querySelector(?:All)?|closest|matches|_focusElement)\s*(?:<[^>]*>)?\s*\(\s*(?:"([^"]+)"|'([^']+)'|`([^`]+)`)/g;
  for (const m of code.matchAll(selectorCallRe)) {
    addClassesFromSelector(m[1] ?? m[2] ?? m[3] ?? "");
  }

  const focusShadowRe =
    /focusShadowElement\s*\([^,]+,\s*(\[[\s\S]*?\]|"[^"]+"|'[^']+'|`[^`]+`|[a-zA-Z_$][a-zA-Z0-9_$]*)/g;
  for (const m of code.matchAll(focusShadowRe)) {
    const arg = m[1];
    if (/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(arg)) {
      for (const rhs of localBindings.declarations.get(arg) ?? []) addClassesFromSelector(rhs);
    } else {
      addClassesFromSelector(arg);
    }
  }

  const confirmTargetRe =
    /\b(?:open|returnPrimary|returnFallback)\s*:\s*(\[[\s\S]*?\]|"[^"]+"|'[^']+'|`[^`]+`|[a-zA-Z_$][a-zA-Z0-9_$]*)/g;
  for (const m of code.matchAll(confirmTargetRe)) {
    const arg = m[1];
    if (/^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(arg)) {
      for (const rhs of localBindings.declarations.get(arg) ?? []) addClassesFromSelector(rhs);
    } else {
      addClassesFromSelector(arg);
    }
  }

  const classListRe = /classList\.(?:contains|add|remove|toggle)\s*\(\s*(?:"([^"]+)"|'([^']+)')/g;
  for (const m of code.matchAll(classListRe)) {
    const cls = m[1] ?? m[2] ?? "";
    if (cls) hooks.add(cls);
  }
  return hooks;
}

function analyzeFileCached(filePath: string): TargetRefsAndHooks {
  let cached = _fileAnalysisCache.get(filePath);
  if (!cached) {
    const src = readSourceCached(filePath);
    cached = {
      refs: extractTemplateClassRefsFromSource(src, filePath),
      jsHooks: extractJsClassHooksFromSource(src),
    };
    _fileAnalysisCache.set(filePath, cached);
  }
  return cached;
}

function collectFilesRefsAndHooks(files: readonly string[]): TargetRefsAndHooks {
  const refs: ParsedClassRef[] = [];
  const jsHooks = new Set<string>();
  for (const file of files) {
    const analysis = analyzeFileCached(file);
    refs.push(...analysis.refs);
    for (const hook of analysis.jsHooks) jsHooks.add(hook);
  }
  return { refs, jsHooks };
}

/** Partition CSS rules outside `@media (prefers-reduced-motion: reduce)` vs inside it. */
function partitionCssRulesByReducedMotion(cssText: string): {
  readonly normalRules: readonly CssRule[];
  readonly reducedRules: readonly CssRule[];
} {
  const normalRules: CssRule[] = [];
  const reducedRules: CssRule[] = [];

  const parseBlock = (block: string, inReducedMotion: boolean): void => {
    let i = 0;
    let preludeStart = 0;
    while (i < block.length) {
      const ch = block[i];
      if (ch === ";") {
        preludeStart = i + 1;
        i++;
        continue;
      }
      if (ch === "{") {
        const prelude = block.slice(preludeStart, i).trim();
        let depth = 1;
        let j = i + 1;
        while (j < block.length && depth > 0) {
          if (block[j] === "{") depth++;
          else if (block[j] === "}") depth--;
          j++;
        }
        const inner = block.slice(i + 1, j - 1);
        if (prelude.startsWith("@")) {
          if (!/^@keyframes\b/i.test(prelude)) {
            const isReduced =
              inReducedMotion ||
              (/^@media\b/i.test(prelude) && /prefers-reduced-motion\s*:\s*reduce/i.test(prelude));
            parseBlock(inner, isReduced);
          }
        } else if (prelude) {
          (inReducedMotion ? reducedRules : normalRules).push({ selector: prelude, body: inner });
        }
        preludeStart = j;
        i = j;
        continue;
      }
      i++;
    }
  };

  parseBlock(stripCssNonCode(cssText), false);
  return { normalRules, reducedRules };
}

function findUncoveredMotionRules(cssText: string): string[] {
  const { normalRules, reducedRules } = partitionCssRulesByReducedMotion(cssText);
  const violations: string[] = [];

  for (const rule of normalRules) {
    const decls = rule.body
      .split(";")
      .map((d) => d.trim())
      .filter((d) => d.length > 0);
    for (const prop of ["transition", "animation"] as const) {
      const hasMotion = decls.some((decl) => {
        const match = new RegExp(`^${prop}\\s*:\\s*(.+)$`, "i").exec(decl);
        return match !== null && !/^none\b/i.test(match[1].trim());
      });
      if (!hasMotion) continue;

      const resetRe = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*none\\b`, "i");
      for (const branch of splitTopLevelCommas(rule.selector)) {
        const classes = [...branch.matchAll(CSS_CLASS_SELECTOR_RE)].map((m) => m[1]);
        if (classes.length === 0) continue;
        const covered = reducedRules.some((rRule) => {
          if (!resetRe.test(rRule.body)) return false;
          return splitTopLevelCommas(rRule.selector).some((rBranch) => {
            const rClasses = collectRegexGroup(rBranch, CSS_CLASS_SELECTOR_RE);
            return classes.every((cls) => rClasses.has(cls));
          });
        });
        if (!covered) {
          violations.push(`${prop} on "${branch.replace(/\s+/g, " ")}"`);
        }
      }
    }
  }
  return violations;
}

const CSS_ANIMATION_KEYWORDS = new Set([
  "none",
  "initial",
  "inherit",
  "unset",
  "revert",
  "revert-layer",
  "linear",
  "ease",
  "ease-in",
  "ease-out",
  "ease-in-out",
  "step-start",
  "step-end",
  "infinite",
  "normal",
  "reverse",
  "alternate",
  "alternate-reverse",
  "forwards",
  "backwards",
  "both",
  "running",
  "paused",
  "auto",
]);

function tokenizeCssValue(raw: string): string[] {
  const tokens: string[] = [];
  let i = 0;
  while (i < raw.length) {
    while (i < raw.length && /\s/.test(raw[i])) i++;
    if (i >= raw.length) break;
    const start = i;
    let depth = 0;
    while (i < raw.length) {
      const ch = raw[i];
      if (ch === "(") depth++;
      else if (ch === ")" && depth > 0) depth--;
      else if (depth === 0 && /\s/.test(ch)) break;
      i++;
    }
    tokens.push(raw.slice(start, i));
  }
  return tokens;
}

function findUnresolvedKeyframes(cssText: string): string[] {
  const cleaned = stripCssNonCode(cssText);
  const defined = new Set<string>();
  for (const m of cleaned.matchAll(/@keyframes\s+([A-Za-z_-][A-Za-z0-9_-]*)\b/gi)) {
    defined.add(m[1]);
  }
  const { normalRules, reducedRules } = partitionCssRulesByReducedMotion(cssText);
  const violations: string[] = [];
  const seen = new Set<string>();

  for (const rule of [...normalRules, ...reducedRules]) {
    const decls = rule.body
      .split(";")
      .map((d) => d.trim())
      .filter((d) => d.length > 0);
    for (const decl of decls) {
      const match = /^(animation|animation-name)\s*:\s*(.+)$/i.exec(decl);
      if (!match) continue;
      const value = match[2].replace(/!important\s*$/i, "").trim();
      for (const layer of splitTopLevelCommas(value)) {
        for (const tok of tokenizeCssValue(layer)) {
          if (!/^[A-Za-z_-][A-Za-z0-9_-]*$/.test(tok)) continue;
          if (CSS_ANIMATION_KEYWORDS.has(tok.toLowerCase())) continue;
          if (!defined.has(tok)) {
            const key = `${tok}@${rule.selector}`;
            if (!seen.has(key)) {
              seen.add(key);
              violations.push(
                `animation "${tok}" on "${rule.selector.replace(/\s+/g, " ")}" has no @keyframes in element styles`,
              );
            }
          }
        }
      }
    }
  }
  return violations;
}

function findColorMixViolations(cssText: string): string[] {
  const cleaned = stripCssNonCode(cssText);
  const violations: string[] = [];
  for (const m of cleaned.matchAll(/color-mix\s*\(/gi)) {
    const start = (m.index ?? 0) + m[0].length;
    let i = start;
    let depth = 1;
    while (i < cleaned.length && depth > 0) {
      if (cleaned[i] === "(") depth++;
      else if (cleaned[i] === ")") depth--;
      i++;
    }
    if (depth !== 0) {
      violations.push(`unbalanced color-mix(${cleaned.slice(start, start + 40).trim()}...)`);
      continue;
    }
    const inner = cleaned.slice(start, i - 1).trim();
    if (!COLOR_MIX_SPACE_RE.test(inner)) {
      violations.push(`color-mix(${inner.slice(0, 48)}) missing interpolation color space`);
    }
  }
  return violations;
}

function findFocusRingViolations(cssText: string): string[] {
  const cleaned = stripCssNonCode(cssText);
  const violations: string[] = [];
  for (const m of cleaned.matchAll(
    /outline\s*:\s*[^;{}]*\b(?:\d+(?:\.\d+)?(?:px|rem|em)|solid|dashed|dotted)\b[^;{}]*var\(\s*--mv-focus-ring\s*\)/gi,
  )) {
    violations.push(`redundant outline shorthand with --mv-focus-ring: ${m[0].trim()}`);
  }
  for (const m of cleaned.matchAll(/box-shadow\s*:\s*[^;{}]*var\(\s*--mv-focus-ring\s*\)/gi)) {
    violations.push(`invalid box-shadow using --mv-focus-ring: ${m[0].trim()}`);
  }
  return violations;
}

/** Extract all CSS rules nested inside `@media (forced-colors: active)` blocks. */
function extractForcedColorsRules(cssText: string): CssRule[] {
  const rules: CssRule[] = [];

  const parseBlock = (block: string, inForcedColors: boolean): void => {
    let i = 0;
    let preludeStart = 0;
    while (i < block.length) {
      const ch = block[i];
      if (ch === ";") {
        preludeStart = i + 1;
        i++;
        continue;
      }
      if (ch === "{") {
        const prelude = block.slice(preludeStart, i).trim();
        let depth = 1;
        let j = i + 1;
        while (j < block.length && depth > 0) {
          if (block[j] === "{") depth++;
          else if (block[j] === "}") depth--;
          j++;
        }
        const inner = block.slice(i + 1, j - 1);
        if (prelude.startsWith("@")) {
          if (!/^@keyframes\b/i.test(prelude)) {
            const isForced =
              inForcedColors ||
              (/^@media\b/i.test(prelude) && /forced-colors\s*:\s*active/i.test(prelude));
            parseBlock(inner, isForced);
          }
        } else if (prelude && inForcedColors) {
          rules.push({ selector: prelude, body: inner });
        }
        preludeStart = j;
        i = j;
        continue;
      }
      i++;
    }
  };

  parseBlock(stripCssNonCode(cssText), false);
  return rules;
}

function findMissingPrefixedClasses(
  refs: readonly ParsedClassRef[],
  availableCss: ReadonlySet<string>,
  jsHooks: ReadonlySet<string>,
  allowlist: ReadonlySet<string> = DOM_TEST_HOOK_ALLOWLIST,
): string[] {
  const missing: string[] = [];
  const seen = new Set<string>();
  for (const ref of refs) {
    if (!CHECKED_CLASS_PREFIX_RE.test(ref.className)) continue;
    if (
      availableCss.has(ref.className) ||
      jsHooks.has(ref.className) ||
      allowlist.has(ref.className)
    ) {
      continue;
    }
    const key = `${path.relative(REPO_ROOT, ref.file)}:.${ref.className}`;
    if (!seen.has(key)) {
      seen.add(key);
      missing.push(key);
    }
  }
  return missing;
}

function discoverCardTargets(): CardTarget[] {
  const targets: CardTarget[] = [];
  for (const entry of fs.readdirSync(CARDS_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const files = listTsFiles(path.join(CARDS_DIR, entry.name));
    const elementFile = files.find((f) => path.basename(f).endsWith("-card.ts"));
    if (!elementFile) continue;
    targets.push({ name: entry.name, elementFile, sourceFiles: files });
  }
  return targets.sort((a, b) => a.name.localeCompare(b.name));
}

function discoverComponentTargets(): CardTarget[] {
  const allFiles = listTsFiles(COMPONENTS_DIR);
  const elementFiles: string[] = [];
  const helperFiles: string[] = [];
  for (const file of allFiles) {
    const src = stripJsComments(readSourceCached(file));
    if (/\bdefineElementOnce\s*\(/.test(src)) {
      elementFiles.push(file);
    } else {
      helperFiles.push(file);
    }
  }
  const targets = elementFiles.map((elementFile) => {
    const name = path.basename(elementFile, ".ts");
    const normPrefix = `${name.replace(/_/g, "-")}-`;
    const ownedHelpers = helperFiles.filter((f) =>
      path.basename(f, ".ts").replace(/_/g, "-").startsWith(normPrefix),
    );
    return { name, elementFile, sourceFiles: [elementFile, ...ownedHelpers] };
  });
  const claimed = new Set(targets.flatMap((t) => t.sourceFiles));
  const unclaimed = helperFiles.filter((f) => !claimed.has(f));
  if (unclaimed.length > 0) {
    throw new Error(
      `Unclaimed component helper module(s) in ${COMPONENTS_DIR}: ${unclaimed.map((f) => path.basename(f)).join(", ")}`,
    );
  }
  return targets.sort((a, b) => a.name.localeCompare(b.name));
}

describe("Static CSS-class parity across Meltem cards and components", () => {
  const cardTargets = discoverCardTargets();
  const componentTargets = discoverComponentTargets();

  it("discovers all Meltem card directories", () => {
    expect(cardTargets.map((t) => t.name)).toEqual([
      "climate_chart",
      "climate_matrix",
      "cross_vent",
      "device_config_hub",
      "filters",
      "house",
      "hrv",
      "integration_settings",
      "room",
      "schedule",
      "system_health",
      "unit_settings",
    ]);
  });

  for (const target of cardTargets) {
    it(`card "${target.name}" defines CSS (or JS hooks) for every prefixed template class`, async () => {
      const { classes: loadedCss } = await loadElementStyleInfo(target.elementFile);
      expect(loadedCss.size).toBeGreaterThan(0);

      const { refs, jsHooks } = collectFilesRefsAndHooks(target.sourceFiles);
      expect(refs.length).toBeGreaterThan(0);

      const missing = findMissingPrefixedClasses(refs, loadedCss, jsHooks);
      expect(missing, `Undefined CSS classes in card "${target.name}"`).toEqual([]);
    });
  }

  it("shared Lit components define CSS (or JS hooks) for all prefixed template classes", async () => {
    expect(componentTargets.length).toBeGreaterThan(0);
    const missing: string[] = [];

    for (const target of componentTargets) {
      const { classes: loadedCss } = await loadElementStyleInfo(target.elementFile);
      expect(
        loadedCss.size,
        `Expected runtime static styles in ${path.basename(target.elementFile)}`,
      ).toBeGreaterThan(0);

      const { refs, jsHooks } = collectFilesRefsAndHooks(target.sourceFiles);
      expect(
        refs.length,
        `Expected template class refs in ${path.basename(target.elementFile)}`,
      ).toBeGreaterThan(0);
      missing.push(...findMissingPrefixedClasses(refs, loadedCss, jsHooks));
    }

    expect(missing).toEqual([]);
  });

  it("wires every card *-styles.ts module into runtime static styles (no orphaned style modules)", async () => {
    const styleFiles = listTsFiles(CARDS_DIR).filter((f) =>
      path.basename(f).endsWith("-styles.ts"),
    );
    expect(styleFiles.length).toBeGreaterThanOrEqual(11);

    const cardByDir = new Map(cardTargets.map((t) => [path.dirname(t.elementFile), t]));
    const allCardStyleInfos = new Map<string, ElementStyleInfo>();
    for (const target of cardTargets) {
      allCardStyleInfos.set(target.name, await loadElementStyleInfo(target.elementFile));
    }

    const violations: string[] = [];
    for (const styleFile of styleFiles) {
      const rel = path.relative(REPO_ROOT, styleFile);
      const mod = (await import(pathToFileURL(styleFile).href)) as Record<string, unknown>;
      const exportedSheets = Object.values(mod).flatMap((v) => flattenCssResults(v));
      if (exportedSheets.length === 0) {
        violations.push(`${rel}: exports no Lit CSSResult stylesheets`);
        continue;
      }
      const exportedClasses = extractCssClasses(exportedSheets.map((s) => s.cssText).join("\n"));
      if (exportedClasses.size === 0) {
        violations.push(`${rel}: exports no CSS classes`);
        continue;
      }

      const owningCard = cardByDir.get(path.dirname(styleFile));
      if (owningCard) {
        const loaded = allCardStyleInfos.get(owningCard.name);
        if (!loaded) {
          violations.push(`${rel}: unable to load runtime styles for "${owningCard.name}"`);
          continue;
        }
        const sheetSet = new Set(loaded.sheets);
        const unloadedSheets = exportedSheets.filter((sheet) => !sheetSet.has(sheet));
        if (unloadedSheets.length > 0) {
          violations.push(
            `${rel}: ${unloadedSheets.length} exported stylesheet(s) not loaded by "${owningCard.name}"`,
          );
        }
        const missingClasses = [...exportedClasses].filter((cls) => !loaded.classes.has(cls));
        if (missingClasses.length > 0) {
          violations.push(
            `${rel}: ${missingClasses.length} selector(s) not loaded by "${owningCard.name}" (e.g. .${missingClasses[0]})`,
          );
        }
      } else {
        // Shared card helper style module (e.g. house_flow/house-flow-styles.ts): every sheet must be loaded by >= 1 card.
        const loadedByAnyCard = (sheet: CSSResult): boolean =>
          [...allCardStyleInfos.values()].some((info) => info.sheets.includes(sheet));
        const orphanedSheets = exportedSheets.filter((sheet) => !loadedByAnyCard(sheet));
        if (orphanedSheets.length > 0) {
          violations.push(
            `${rel}: ${orphanedSheets.length} exported stylesheet(s) not loaded by any card`,
          );
        }
      }
    }

    expect(violations, "Orphaned or unloaded *-styles.ts modules detected").toEqual([]);
  });

  it("chrome.ts helpers only emit prefixed classes defined in tokens.ts", () => {
    const allTokenCss = extractCssClasses(
      Object.values(tokenStyles)
        .filter(isCssResult)
        .map((sheet) => sheet.cssText)
        .join("\n"),
    );
    const { refs, jsHooks } = analyzeFileCached(path.join(CARDS_DIR, "chrome.ts"));
    expect(refs.length).toBeGreaterThan(0);

    expect(findMissingPrefixedClasses(refs, allTokenCss, jsHooks)).toEqual([]);
  });

  it("house-flow-svg.ts only emits prefixed classes defined in MV_HOUSE_FLOW_STYLES / MV_TOKENS and cards calling renderHouseFlowSvg load MV_HOUSE_FLOW_STYLES", async () => {
    const houseFlowCssText = `${tokenStyles.MV_TOKENS.cssText}\n${MV_HOUSE_FLOW_STYLES.cssText}`;
    const houseFlowClasses = extractCssClasses(houseFlowCssText);
    const svgFile = path.join(CARDS_DIR, "house_flow/house-flow-svg.ts");
    const { refs, jsHooks } = analyzeFileCached(svgFile);
    expect(refs.length).toBeGreaterThan(0);
    expect(findMissingPrefixedClasses(refs, houseFlowClasses, jsHooks)).toEqual([]);

    // Fallback-less var(--mv-*) references across house_flow/* must resolve in MV_TOKENS + MV_HOUSE_FLOW_STYLES.
    const definedVars = collectRegexGroup(
      stripCssNonCode(houseFlowCssText),
      CHECKED_CSS_VAR_DEF_RE,
    );
    const svgCode = stripJsComments(readSourceCached(svgFile));
    for (const prop of collectRegexGroup(svgCode, CHECKED_CSS_VAR_DEF_RE)) definedVars.add(prop);
    const referencedVars = extractFallbacklessCssVarRefs(MV_HOUSE_FLOW_STYLES.cssText);
    for (const prop of collectRegexGroup(svgCode, CHECKED_CSS_VAR_FALLBACKLESS_RE)) {
      referencedVars.add(prop);
    }
    const missingVars = [...referencedVars].filter((v) => !definedVars.has(v));
    expect(missingVars).toEqual([]);

    // Every card calling renderHouseFlowSvg() must include MV_HOUSE_FLOW_STYLES in runtime static styles.
    const callers: string[] = [];
    for (const target of cardTargets) {
      const allSrc = target.sourceFiles.map((f) => stripJsComments(readSourceCached(f))).join("\n");
      if (!/\brenderHouseFlowSvg\s*\(/.test(allSrc)) continue;
      callers.push(target.name);
      const { sheets } = await loadElementStyleInfo(target.elementFile);
      expect(
        sheets,
        `${target.name} calls renderHouseFlowSvg() without loading MV_HOUSE_FLOW_STYLES`,
      ).toContain(MV_HOUSE_FLOW_STYLES);
    }
    expect(callers.sort()).toEqual(["cross_vent", "house"]);
  });

  it("extracts class tokens from Lit bindings, chains, helper props, and validates CSS rules", () => {
    const sample = `
      const re = /["'\`{}]/g;
      const fn: (v: string) => void = () => {};
      let dynamicCls = \`mv-icon-btn mv-power-btn \${cond ? "is-on" : ""}\`.trim();
      const parts = [
        "mv-chip",
        cond ? "mv-chip-truncate" : "",
      ]
        .filter(Boolean)
        .join(" ");
      const pushedParts = ["mv-pushed-base"];
      if (cond) pushedParts.push("mv-pushed-extra", cond ? "mv-pushed-cond" : "");
      const statusChipClass = \`mv-chip fm-filter-status\${toneCls}\`;
      interface HelperOpts {
        readonly extraClass?: "mv-should-ignore-type" | "mv-also-ignored";
      }
      const helperCall = renderAlertRow({
        // comment before prop must not break extraction
        extraClass: cond ? "mv-alert-extra" : "sh-callout",
        titleClass: "us-mode-hint-text",
      });
      const tpl = html\`
        <button class=\${cond ? "mv-btn-secondary" : "mv-btn-tonal"}></button>
        <span class=\${statusChipClass}></span>
        <span class=\${dynamicCls}></span>
        <span class=\${parts}></span>
        <span class=\${pushedParts.join(" ")}></span>
        <span class="cm-val-main\${toneCls}"></span>
        <span class="mv-prefix-\${cond ? "a" : "b"}"></span>
        \${renderAlertRow({ extraClass: "mv-nested-helper-cls" })}
        \${items.map(() => {
          const nestedCls = "mv-nested-binding";
          return html\`<span class=\${nestedCls}></span>\`;
        })}
      \`;
      // querySelector(".mv-commented-out-hook")
      const _SELECTORS = [".mv-const-hook"];
      focusShadowElement(this, _SELECTORS);
    `;
    const classes = extractTemplateClassRefsFromSource(sample, "virtual.ts").map(
      (r) => r.className,
    );
    expect(classes).toEqual(
      expect.arrayContaining([
        "mv-btn-secondary",
        "mv-btn-tonal",
        "mv-chip",
        "mv-chip-truncate",
        "mv-pushed-base",
        "mv-pushed-extra",
        "mv-pushed-cond",
        "fm-filter-status",
        "mv-icon-btn",
        "mv-power-btn",
        "cm-val-main",
        "mv-alert-extra",
        "sh-callout",
        "us-mode-hint-text",
        "mv-prefix-a",
        "mv-prefix-b",
        "mv-nested-helper-cls",
        "mv-nested-binding",
      ]),
    );
    expect(classes).not.toContain("mv-should-ignore-type");
    expect(classes).not.toContain("mv-also-ignored");

    const hooks = extractJsClassHooksFromSource(sample);
    expect(hooks.has("mv-const-hook")).toBe(true);
    expect(hooks.has("mv-commented-out-hook")).toBe(false);

    // Verify CSS & comment guards reject synthetic violations rather than passing vacuously.
    expect(
      findUncoveredMotionRules(
        `.mv-btn { transition: opacity 0.2s; }
         @media (prefers-reduced-motion: reduce) { .mv-btn-primary { transition: none; } }`,
      ),
    ).toEqual(['transition on ".mv-btn"']);
    expect(
      findColorMixViolations(
        ".mv-x { background: color-mix(var(--primary-color) 10%, transparent); }",
      ),
    ).toHaveLength(1);
    expect(
      findFocusRingViolations(
        ".a { outline: 2px solid var(--mv-focus-ring); } .b { box-shadow: 0 0 0 2px var(--mv-focus-ring); } .ok { outline: var(--mv-focus-ring); }",
      ),
    ).toHaveLength(2);
    expect([
      ...extractFallbacklessCssVarRefs(".a { color: var(--mv-missing); gap: var(--mv-opt, 4px); }"),
    ]).toEqual(["--mv-missing"]);
    const comments = extractJsComments(
      'const url = "https://example.com/ok";\n/* block note */\n// line note\n',
    );
    expect(comments.map((c) => `${c.line}:${c.text}`)).toEqual([
      "2:/* block note */",
      "3:// line note",
    ]);
  });

  it("keeps DOM_TEST_HOOK_ALLOWLIST minimal and free of stale or redundant entries", async () => {
    const testsDir = path.join(REPO_ROOT, "frontend/tests");
    const testFiles = listTsFiles(testsDir).filter(
      (f) => path.basename(f) !== "css_parity.test.ts",
    );
    const allTestsText = testFiles.map((f) => readSourceCached(f)).join("\n");

    const neededByParity = new Set<string>();
    const allElements: ReadonlyArray<{
      readonly elementFile: string;
      readonly sourceFiles: readonly string[];
    }> = [...cardTargets, ...componentTargets];
    for (const el of allElements) {
      const { classes: loadedCss } = await loadElementStyleInfo(el.elementFile);
      const { refs, jsHooks } = collectFilesRefsAndHooks(el.sourceFiles);
      for (const ref of refs) {
        if (
          CHECKED_CLASS_PREFIX_RE.test(ref.className) &&
          !loadedCss.has(ref.className) &&
          !jsHooks.has(ref.className)
        ) {
          neededByParity.add(ref.className);
        }
      }
    }

    const staleOrRedundant: string[] = [];
    for (const cls of DOM_TEST_HOOK_ALLOWLIST) {
      if (!neededByParity.has(cls)) {
        staleOrRedundant.push(
          `${cls} (not needed: already in CSS/JS hooks or unused in templates)`,
        );
      } else if (!allTestsText.includes(cls)) {
        staleOrRedundant.push(`${cls} (unreferenced in frontend/tests)`);
      }
    }
    expect(
      staleOrRedundant,
      "Remove unused or redundant entries from DOM_TEST_HOOK_ALLOWLIST",
    ).toEqual([]);
  });

  it("every card and shared component loads MV_TOKENS first and matching chrome.ts MV_*_STYLES at runtime", async () => {
    const helperStyleMap: Readonly<Record<string, readonly [string, CSSResult]>> = {
      renderAlertRow: ["MV_ALERT_STYLES", tokenStyles.MV_ALERT_STYLES],
      renderCouplingBracket: ["MV_COUPLING_BRACKET_STYLES", tokenStyles.MV_COUPLING_BRACKET_STYLES],
      renderEntityChip: ["MV_CHIP_STYLES", tokenStyles.MV_CHIP_STYLES],
      renderExternalLink: ["MV_EXTERNAL_LINK_STYLES", tokenStyles.MV_EXTERNAL_LINK_STYLES],
      renderCardHeader: ["MV_CARD_CHROME_STYLES", tokenStyles.MV_CARD_CHROME_STYLES],
      renderCardChromeState: ["MV_CARD_CHROME_STYLES", tokenStyles.MV_CARD_CHROME_STYLES],
      renderErrorBox: ["MV_CARD_CHROME_STYLES", tokenStyles.MV_CARD_CHROME_STYLES],
      renderActionErrorBox: ["MV_CARD_CHROME_STYLES", tokenStyles.MV_CARD_CHROME_STYLES],
      renderDismissibleErrorBox: ["MV_CARD_CHROME_STYLES", tokenStyles.MV_CARD_CHROME_STYLES],
      renderPostLoadErrorBanner: ["MV_CARD_CHROME_STYLES", tokenStyles.MV_CARD_CHROME_STYLES],
      renderLiveRegion: ["MV_CARD_CHROME_STYLES", tokenStyles.MV_CARD_CHROME_STYLES],
      renderMenuPanel: ["MV_MENU_STYLES", tokenStyles.MV_MENU_STYLES],
      renderEmptyState: ["MV_CARD_CHROME_STYLES", tokenStyles.MV_CARD_CHROME_STYLES],
      renderCardSkeleton: ["MV_CARD_CHROME_STYLES", tokenStyles.MV_CARD_CHROME_STYLES],
    };

    // Keep helperStyleMap in lockstep with every exported render* helper in chrome.ts.
    const exportedRenderHelpers = Object.keys(chromeHelpers)
      .filter((k) => k.startsWith("render"))
      .sort();
    expect(Object.keys(helperStyleMap).sort()).toEqual(exportedRenderHelpers);

    const violations: string[] = [];
    for (const target of cardTargets) {
      const { sheets } = await loadElementStyleInfo(target.elementFile);
      if (sheets[0] !== tokenStyles.MV_TOKENS) {
        violations.push(`${target.name}: MV_TOKENS must be the first entry in static styles`);
      }
      const sheetSet = new Set(sheets);
      const allSrc = target.sourceFiles.map((f) => stripJsComments(readSourceCached(f))).join("\n");
      for (const [helper, [styleName, sheet]] of Object.entries(helperStyleMap)) {
        if (!new RegExp(`\\b${helper}\\s*\\(`).test(allSrc)) continue;
        if (!sheetSet.has(sheet)) {
          violations.push(
            `${target.name}: calls ${helper}() without loading ${styleName} in runtime static styles`,
          );
        }
      }
    }

    for (const target of componentTargets) {
      const { sheets } = await loadElementStyleInfo(target.elementFile);
      if (sheets[0] !== tokenStyles.MV_TOKENS) {
        violations.push(
          `${path.relative(REPO_ROOT, target.elementFile)}: MV_TOKENS must be the first entry in static styles`,
        );
      }
      const sheetSet = new Set(sheets);
      const allSrc = target.sourceFiles.map((f) => stripJsComments(readSourceCached(f))).join("\n");
      for (const [helper, [styleName, sheet]] of Object.entries(helperStyleMap)) {
        if (!new RegExp(`\\b${helper}\\s*\\(`).test(allSrc)) continue;
        if (!sheetSet.has(sheet)) {
          violations.push(
            `${path.relative(REPO_ROOT, target.elementFile)}: calls ${helper}() without loading ${styleName} in runtime static styles`,
          );
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("enforces custom-property, color-mix, focus-ring, and prefers-reduced-motion parity across stylesheets", async () => {
    const violations: string[] = [];
    const checkedSheets = new Map<CSSResult, string>();

    for (const [name, value] of Object.entries(tokenStyles)) {
      if (isCssResult(value)) checkedSheets.set(value, `tokens.ts:${name}`);
    }
    for (const [name, value] of Object.entries(cardPatternStyles)) {
      if (isCssResult(value)) checkedSheets.set(value, `card_patterns.ts:${name}`);
    }

    const elements: ReadonlyArray<{
      readonly label: string;
      readonly elementFile: string;
      readonly sourceFiles: readonly string[];
    }> = [
      ...cardTargets.map((t) => ({
        label: `card:${t.name}`,
        elementFile: t.elementFile,
        sourceFiles: t.sourceFiles,
      })),
      ...componentTargets.map((t) => ({
        label: `component:${path.basename(t.elementFile)}`,
        elementFile: t.elementFile,
        sourceFiles: t.sourceFiles,
      })),
    ];

    for (const el of elements) {
      const { sheets, cssText } = await loadElementStyleInfo(el.elementFile);
      for (const sheet of sheets) {
        if (!checkedSheets.has(sheet)) checkedSheets.set(sheet, el.label);
      }

      const definedVars = collectRegexGroup(stripCssNonCode(cssText), CHECKED_CSS_VAR_DEF_RE);
      const referencedVars = extractFallbacklessCssVarRefs(cssText);
      for (const file of el.sourceFiles) {
        const code = stripJsComments(readSourceCached(file));
        for (const prop of collectRegexGroup(code, CHECKED_CSS_VAR_DEF_RE)) definedVars.add(prop);
        for (const prop of collectRegexGroup(code, CHECKED_SET_PROP_RE)) definedVars.add(prop);
        if (!file.endsWith("-styles.ts")) {
          for (const prop of collectRegexGroup(code, CHECKED_CSS_VAR_FALLBACKLESS_RE)) {
            referencedVars.add(prop);
          }
        }
      }
      for (const varName of referencedVars) {
        if (!definedVars.has(varName)) {
          violations.push(`${el.label}: var(${varName}) has no fallback and no definition`);
        }
      }
      for (const issue of findUnresolvedKeyframes(cssText)) {
        violations.push(`${el.label}: ${issue}`);
      }
    }

    for (const [sheet, owner] of checkedSheets) {
      for (const issue of findColorMixViolations(sheet.cssText)) {
        violations.push(`${owner}: ${issue}`);
      }
      for (const issue of findFocusRingViolations(sheet.cssText)) {
        violations.push(`${owner}: ${issue}`);
      }
      for (const issue of findUncoveredMotionRules(sheet.cssText)) {
        violations.push(`${owner}: missing prefers-reduced-motion override for ${issue}`);
      }
    }

    expect(violations).toEqual([]);
  });

  it("centralizes MV_SELECT_STYLES, MV_DIVIDER_LIST_STYLES, and forced-colors fallbacks in tokens.ts", async () => {
    const cardByName = new Map(cardTargets.map((t) => [t.name, t]));
    const chartStyles = await loadElementStyleInfo(cardByName.get("climate_chart")!.elementFile);
    const healthStyles = await loadElementStyleInfo(cardByName.get("system_health")!.elementFile);
    const crossVentStyles = await loadElementStyleInfo(cardByName.get("cross_vent")!.elementFile);
    expect(chartStyles.sheets).toContain(tokenStyles.MV_SELECT_STYLES);
    expect(healthStyles.sheets).toContain(tokenStyles.MV_SELECT_STYLES);
    expect(crossVentStyles.sheets).toContain(tokenStyles.MV_DIVIDER_LIST_STYLES);

    const requiredForcedColorsSelectors: ReadonlyArray<
      readonly [string, CSSResult, readonly string[]]
    > = [
      ["MV_TOKENS", tokenStyles.MV_TOKENS, [":focus-visible"]],
      ["MV_ALERT_STYLES", tokenStyles.MV_ALERT_STYLES, [".mv-alert-row"]],
      [
        "MV_CARD_CHROME_STYLES",
        tokenStyles.MV_CARD_CHROME_STYLES,
        ["ha-card", ".mv-icon-badge", ".mv-skel-box", ".mv-retry-btn"],
      ],
      [
        "MV_BUTTON_STYLES",
        tokenStyles.MV_BUTTON_STYLES,
        [".mv-btn-primary", ".mv-btn-tonal", ".mv-btn-secondary", ".mv-icon-btn"],
      ],
      ["MV_SEGMENTED_STYLES", tokenStyles.MV_SEGMENTED_STYLES, [".mv-segmented", ".mv-seg-btn"]],
      ["MV_SELECT_STYLES", tokenStyles.MV_SELECT_STYLES, [".mv-select"]],
      ["MV_DIVIDER_LIST_STYLES", tokenStyles.MV_DIVIDER_LIST_STYLES, [".mv-divider-item"]],
      ["MV_CONFIRM_BAR_STYLES", tokenStyles.MV_CONFIRM_BAR_STYLES, [".mv-confirm-bar"]],
      ["MV_CHIP_STYLES", tokenStyles.MV_CHIP_STYLES, [".mv-chip"]],
      ["MV_MENU_STYLES", tokenStyles.MV_MENU_STYLES, [".mv-menu-panel", ".mv-menu-item"]],
      ["MV_KPI_TILE_STYLES", tokenStyles.MV_KPI_TILE_STYLES, [".mv-kpi-tile"]],
      ["MV_BORDERED_LIST_STYLES", tokenStyles.MV_BORDERED_LIST_STYLES, [".mv-bordered-list"]],
      ["MV_DISCLOSURE_STYLES", tokenStyles.MV_DISCLOSURE_STYLES, [".mv-disclosure"]],
      ["MV_CROSS_BANNER_STYLES", tokenStyles.MV_CROSS_BANNER_STYLES, [".mv-cross-banner"]],
      [
        "MV_COUPLING_BRACKET_STYLES",
        tokenStyles.MV_COUPLING_BRACKET_STYLES,
        [".mv-coupling-arm", ".mv-coupling-bracket-node"],
      ],
      ["MV_SWITCH_STYLES", cardPatternStyles.MV_SWITCH_STYLES, [".mv-switch", ".mv-switch-thumb"]],
      ["MV_DIALOG_STYLES", cardPatternStyles.MV_DIALOG_STYLES, [".mv-dialog-surface"]],
    ];

    const violations: string[] = [];
    for (const [name, sheet, expectedTokens] of requiredForcedColorsSelectors) {
      const rules = extractForcedColorsRules(sheet.cssText);
      if (rules.length === 0) {
        violations.push(`${name}: missing @media (forced-colors: active) block`);
        continue;
      }
      const allSelectors = rules.map((r) => r.selector).join("\n");
      for (const token of expectedTokens) {
        if (!allSelectors.includes(token)) {
          violations.push(`${name}: missing forced-colors rule for "${token}"`);
        }
      }
      for (const rule of rules) {
        if (/(?:^|;)\s*(?:transition|animation)\s*:/i.test(rule.body)) {
          violations.push(
            `${name}: forced-colors rule "${rule.selector.replace(/\s+/g, " ")}" must not declare transition/animation`,
          );
        }
      }
    }

    // Verify helper extracts nested forced-colors rules and ignores normal rules.
    expect(
      extractForcedColorsRules(
        `.normal { color: red; } @media (forced-colors: active) { .mv-chip { border: 1px solid CanvasText; } }`,
      ),
    ).toEqual([{ selector: ".mv-chip", body: " border: 1px solid CanvasText; " }]);

    expect(violations).toEqual([]);
  });

  it("enforces forced-color-adjust: none on every Highlight/SelectedItem background rule and distinct forced-colors auto-slider hatching", async () => {
    const checkedSheets = new Map<CSSResult, string>();
    for (const [name, value] of Object.entries(tokenStyles)) {
      if (isCssResult(value)) checkedSheets.set(value, `tokens.ts:${name}`);
    }
    for (const [name, value] of Object.entries(cardPatternStyles)) {
      if (isCssResult(value)) checkedSheets.set(value, `card_patterns.ts:${name}`);
    }
    for (const target of cardTargets) {
      const { sheets } = await loadElementStyleInfo(target.elementFile);
      for (const sheet of sheets) {
        if (!checkedSheets.has(sheet)) checkedSheets.set(sheet, `card:${target.name}`);
      }
    }
    for (const target of componentTargets) {
      const { sheets } = await loadElementStyleInfo(target.elementFile);
      for (const sheet of sheets) {
        if (!checkedSheets.has(sheet)) {
          checkedSheets.set(sheet, `component:${path.basename(target.elementFile)}`);
        }
      }
    }

    const highlightBgRe = /(?:^|;)\s*background(?:-color)?\s*:\s*(?:Highlight|SelectedItem)\b/i;
    const forcedAdjustNoneRe = /(?:^|;)\s*forced-color-adjust\s*:\s*none\b/i;
    const violations: string[] = [];
    let highlightRuleCount = 0;

    for (const [sheet, owner] of checkedSheets) {
      for (const rule of extractForcedColorsRules(sheet.cssText)) {
        if (!highlightBgRe.test(rule.body)) continue;
        highlightRuleCount += 1;
        if (!forcedAdjustNoneRe.test(rule.body)) {
          violations.push(
            `${owner}: forced-colors Highlight rule "${rule.selector.replace(/\s+/g, " ")}" must declare forced-color-adjust: none`,
          );
        }
      }
    }

    expect(highlightRuleCount).toBeGreaterThanOrEqual(20);
    expect(violations).toEqual([]);

    const sliderTarget = componentTargets.find(
      (target) => path.basename(target.elementFile) === "airflow_slider.ts",
    );
    expect(sliderTarget).toBeDefined();
    const sliderInfo = await loadElementStyleInfo(sliderTarget!.elementFile);
    const sliderForcedRules = extractForcedColorsRules(sliderInfo.cssText);
    const autoFillRule = sliderForcedRules.find(
      (rule) => rule.selector.includes(".is-auto") && rule.selector.includes(".mv-fill"),
    );
    expect(autoFillRule).toBeDefined();
    expect(autoFillRule!.body).toMatch(/forced-color-adjust\s*:\s*none/i);
    expect(autoFillRule!.body).toMatch(/border-block\s*:/i);
  });

  it("never combines display: inline-flex with text-overflow: ellipsis on the same box", async () => {
    const inlineFlexRe = /(?:^|;)\s*display\s*:\s*inline-flex\b/i;
    const blockDisplayRe = /(?:^|;)\s*display\s*:\s*(?:block|inline-block)\b/i;
    const ellipsisRe = /(?:^|;)\s*text-overflow\s*:\s*ellipsis\b/i;
    const inlineFlexBaseClasses = new Set(["mv-card-title", "mv-chip"]);

    const allElements: ReadonlyArray<{
      readonly label: string;
      readonly elementFile: string;
    }> = [
      ...cardTargets.map((t) => ({ label: `card:${t.name}`, elementFile: t.elementFile })),
      ...componentTargets.map((t) => ({
        label: `component:${path.basename(t.elementFile)}`,
        elementFile: t.elementFile,
      })),
    ];

    const violations: string[] = [];
    for (const el of allElements) {
      const { cssText } = await loadElementStyleInfo(el.elementFile);
      const stripped = stripCssNonCode(cssText);
      const ruleMatches = stripped.matchAll(/([^{}@;]+)\{([^{}]+)\}/g);
      for (const match of ruleMatches) {
        const selector = match[1].trim().replace(/\s+/g, " ");
        const body = match[2];
        if (!ellipsisRe.test(body)) continue;
        if (inlineFlexRe.test(body)) {
          violations.push(`${el.label}: "${selector}" combines inline-flex and ellipsis`);
          continue;
        }
        if (blockDisplayRe.test(body)) continue;
        for (const part of selector.split(",")) {
          const leaf =
            part
              .trim()
              .split(/[\s>+~]+/)
              .at(-1) ?? "";
          const leafClasses = [...leaf.matchAll(CSS_CLASS_SELECTOR_RE)].map((m) => m[1]);
          if (leafClasses.some((cls) => inlineFlexBaseClasses.has(cls))) {
            violations.push(
              `${el.label}: "${selector}" applies text-overflow: ellipsis to inline-flex base class without display: block`,
            );
          }
          if (
            leafClasses.includes("ig-ws-pairing-chip") ||
            leafClasses.includes("mv-room-status-chip")
          ) {
            violations.push(
              `${el.label}: "${selector}" applies text-overflow: ellipsis directly to chip container without display: block`,
            );
          }
        }
      }
    }

    expect(violations).toEqual([]);
  });

  it("keeps frontend test titles, comments, and fixture IDs free of internal review ticket IDs", () => {
    const testsDir = path.join(REPO_ROOT, "frontend/tests");
    const testFiles = listTsFiles(testsDir).filter(
      (f) => path.basename(f) !== "css_parity.test.ts",
    );
    const reviewIdRe =
      /\b(?:CC-\d+|SH-\d+|HRV-\d+|RM-\d+|HS-\d+|CV-\d+|US-\d+|FM-\d+|CM-\d+|AP[- ]?\d+|browser_ap\d+|M1\d|M[1-9]|C1|Minor #\d+|Nit #\d+)\b/;
    const testTitleRe =
      /\b(?:it|test|describe)(?:\.(?:only|skip|todo|concurrent|sequential|fails))*\s*\(\s*(["'`])((?:\\.|(?!\1)[\s\S])*)\1/g;

    const offenders: string[] = [];
    for (const file of testFiles) {
      const src = readSourceCached(file);
      const rel = path.relative(REPO_ROOT, file);
      for (const match of src.matchAll(testTitleRe)) {
        const title = match[2];
        if (reviewIdRe.test(title)) {
          const line = src.slice(0, match.index ?? 0).split("\n").length;
          offenders.push(`${rel}:${line}: ${title}`);
        }
      }
      for (const comment of extractJsComments(src)) {
        const commentLines = comment.text.split("\n");
        for (let offset = 0; offset < commentLines.length; offset++) {
          if (reviewIdRe.test(commentLines[offset])) {
            offenders.push(`${rel}:${comment.line + offset}: ${commentLines[offset].trim()}`);
          }
        }
      }
      const lines = src.split("\n");
      for (let idx = 0; idx < lines.length; idx += 1) {
        const line = lines[idx];
        if (/\bbrowser_ap\d+\b/i.test(line)) {
          offenders.push(`${rel}:${idx + 1}: ${line.trim()}`);
        }
      }
    }
    expect(offenders, "Use behavior-describing test copy instead of review IDs").toEqual([]);
  });
});
