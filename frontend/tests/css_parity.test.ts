/**
 * Static CSS-class parity guard across all Meltem Lit cards and shared components.
 *
 * Verifies that every `mv-*` design-system class and every card-prefixed
 * (`cm-*`, `fm-*`, `sh-*`, `mc-*`, `us-*`) class referenced in `html` / `svg`
 * templates is either defined in the component's runtime Lit `static styles`,
 * used as a DOM selector hook in that component's TypeScript code, or explicitly
 * listed in `DOM_TEST_HOOK_ALLOWLIST`.
 */

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import type { CSSResultGroup } from "lit";
import { describe, expect, it } from "vitest";

import * as tokenStyles from "../src/styles/tokens.ts";

const REPO_ROOT = path.resolve(import.meta.dirname, "../..");
const SRC_ROOT = path.join(REPO_ROOT, "frontend/src");
const CARDS_DIR = path.join(SRC_ROOT, "cards");
const COMPONENTS_DIR = path.join(SRC_ROOT, "components");

/** Prefixes that must always map to a loaded CSS selector (or explicit JS/test hook). */
const CHECKED_CLASS_PREFIX_RE = /^(?:mv|cm|fm|sh|mc|us)-/;

/**
 * Minimal allowlist of semantic classes intentionally attached purely as stable
 * selector hooks for unit/browser tests (styling comes from sibling `mv-*`
 * classes). Every entry is verified below to remain referenced in both
 * `frontend/src/` and `frontend/tests/`.
 */
const DOM_TEST_HOOK_ALLOWLIST = new Set<string>([
  "fm-filter-status",
  "mv-cv-banner-pending",
  "mv-cv-gateway-offline",
  "mv-cv-resume-btn",
  "mv-cv-sensor-btn",
  "mv-cv-start-btn",
  "mv-cv-swap-btn",
  "mv-cv-write-alert",
  "sh-confirm-submit",
]);

interface TemplateChunk {
  pattern: string;
  expressions: string[];
}

interface ParsedClassRef {
  className: string;
  file: string;
}

interface CodeDepth {
  paren: number;
  bracket: number;
  brace: number;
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

/** Advance past a JS comment, quoted string, or template literal at `idx`, or return `-1`. */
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

/** Walk `src` from `start`, skipping comments/strings/templates and tracking `()[]{}` nesting. */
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

function extractTaggedTemplates(src: string, tags: ReadonlySet<string>): TemplateChunk[] {
  const results: TemplateChunk[] = [];

  function parseTemplateBody(
    code: string,
    start: number,
  ): { chunk: TemplateChunk; nextIdx: number } {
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
        const expr = code.slice(exprStart, afterBrace - 1);
        const idx = expressions.length;
        expressions.push(expr);
        pattern += `\0EXPR_${idx}\0`;
        i = afterBrace;
        continue;
      }
      pattern += ch;
      i++;
    }
    return { chunk: { pattern, expressions }, nextIdx: i };
  }

  function scan(code: string): void {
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
        if (tags.has(ident) && code[i] === "`") {
          const parsed = parseTemplateBody(code, i + 1);
          results.push(parsed.chunk);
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
  }

  scan(src);
  return results;
}

function extractCssClasses(cssText: string): Set<string> {
  const cleaned = cssText
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/url\((?:[^()]*|\([^()]*\))*\)/gi, " ")
    .replace(/"(?:\\.|[^"\\])*"/g, " ")
    .replace(/'(?:\\.|[^'\\])*'/g, " ");
  const out = new Set<string>();
  for (const m of cleaned.matchAll(/\.([a-zA-Z_-][a-zA-Z0-9_-]*)/g)) {
    out.add(m[1]);
  }
  return out;
}

function flattenCssText(styles: CSSResultGroup | unknown): string {
  if (!styles) return "";
  if (Array.isArray(styles)) {
    return styles.map((s) => flattenCssText(s)).join("\n");
  }
  if (typeof styles === "object" && "cssText" in styles && typeof styles.cssText === "string") {
    return styles.cssText;
  }
  return "";
}

async function resolveElementLoadedCssClasses(elementFile: string): Promise<Set<string>> {
  const mod = (await import(pathToFileURL(elementFile).href)) as Record<string, unknown>;
  const cssParts: string[] = [];
  for (const exported of Object.values(mod)) {
    if (typeof exported === "function" && "styles" in exported) {
      cssParts.push(flattenCssText((exported as { styles?: CSSResultGroup }).styles));
    }
  }
  return extractCssClasses(cssParts.join("\n"));
}

function extractLocalBindings(src: string): Map<string, string[]> {
  const bindings = new Map<string, string[]>();
  const declRe = /\bconst\s+([a-zA-Z_$][a-zA-Z0-9_$]*)(?:\s*:[^=]+)?\s*=\s*/g;
  for (const m of src.matchAll(declRe)) {
    const name = m[1];
    const start = (m.index ?? 0) + m[0].length;
    const end = walkCode(src, start, (_i, ch, d) => ch === ";" && isTopLevel(d));
    const rhs = src.slice(start, end).trim();
    if (!rhs) continue;
    const list = bindings.get(name) ?? [];
    list.push(rhs);
    bindings.set(name, list);
  }
  return bindings;
}

function extractClassTokensFromExpr(
  rawExpr: string,
  localBindings?: ReadonlyMap<string, readonly string[]>,
  visitedBindings = new Set<string>(),
): string[] {
  const expr = rawExpr.trim();
  if (!expr) return [];

  if (expr.startsWith("(") && expr.endsWith(")")) {
    let wrapsAll = true;
    walkCode(expr, 0, (idx, ch, d) => {
      if (ch === ")" && d.paren === 1 && idx < expr.length - 1) {
        wrapsAll = false;
        return true;
      }
      return false;
    });
    if (wrapsAll) {
      return extractClassTokensFromExpr(expr.slice(1, -1), localBindings, visitedBindings);
    }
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
    const flushStatic = (followedByExpr: boolean): void => {
      const parts = staticSeg.split(/\s+/).filter((tok) => tok.length > 0);
      parts.forEach((tok, idx) => {
        const isPartial = followedByExpr && idx === parts.length - 1 && tok.endsWith("-");
        if (!isPartial && /^[a-zA-Z_-][a-zA-Z0-9_-]*$/.test(tok)) {
          out.push(tok);
        }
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
        out.push(
          ...extractClassTokensFromExpr(
            expr.slice(exprStart, afterBrace - 1),
            localBindings,
            visitedBindings,
          ),
        );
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
    if (!isTopLevel(d)) return;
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

  let logicalOp: { op: string; idx: number } | null = null;
  walkCode(expr, 0, (idx, _ch, d) => {
    if (!isTopLevel(d) || idx >= expr.length - 1) return;
    const two = expr.slice(idx, idx + 2);
    if (two === "&&" || two === "||" || two === "??") {
      logicalOp = { op: two, idx };
      return true;
    }
  });
  if (logicalOp !== null) {
    const { op, idx } = logicalOp as { op: string; idx: number };
    if (op === "&&") {
      return extractClassTokensFromExpr(expr.slice(idx + 2), localBindings, visitedBindings);
    }
    return [
      ...extractClassTokensFromExpr(expr.slice(0, idx), localBindings, visitedBindings),
      ...extractClassTokensFromExpr(expr.slice(idx + 2), localBindings, visitedBindings),
    ];
  }

  if (localBindings && /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(expr) && !visitedBindings.has(expr)) {
    const rhsList = localBindings.get(expr);
    if (rhsList) {
      const nextVisited = new Set(visitedBindings);
      nextVisited.add(expr);
      return rhsList.flatMap((rhs) => extractClassTokensFromExpr(rhs, localBindings, nextVisited));
    }
  }

  return [];
}

function extractTemplateClassRefsFromSource(src: string, filePath: string): ParsedClassRef[] {
  const templates = extractTaggedTemplates(src, new Set(["html", "svg"]));
  const localBindings = extractLocalBindings(src);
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
          // Extract static class prefix glued before a leading-space expression (e.g. `cm-val-main${toneCls}`),
          // while skipping partial dynamic prefixes ending in `-` (e.g. `tone-${tone}`).
          const parts = rawTok.split(/\0EXPR_(\d+)\0/);
          for (let idx = 0; idx < parts.length; idx++) {
            const part = parts[idx];
            if (!part) continue;
            if (idx % 2 === 1) {
              const expr = tpl.expressions[Number(part)] ?? "";
              for (const cls of extractClassTokensFromExpr(expr, localBindings)) {
                refs.push({ className: cls, file: filePath });
              }
            } else if (!part.endsWith("-") && /^[a-zA-Z_-][a-zA-Z0-9_-]*$/.test(part)) {
              refs.push({ className: part, file: filePath });
            }
          }
          continue;
        }
        refs.push({ className: rawTok, file: filePath });
      }
    }
  }
  return refs;
}

function extractTemplateClassRefs(filePath: string): ParsedClassRef[] {
  return extractTemplateClassRefsFromSource(fs.readFileSync(filePath, "utf8"), filePath);
}

function extractJsClassHooks(filePath: string): Set<string> {
  const src = fs.readFileSync(filePath, "utf8");
  const hooks = new Set<string>();
  const selectorCallRe =
    /(?:querySelector(?:All)?|closest|matches|_focusElement)\s*(?:<[^>]*>)?\s*\(\s*(?:"([^"]+)"|'([^']+)'|`([^`]+)`)/g;
  for (const m of src.matchAll(selectorCallRe)) {
    const sel = (m[1] ?? m[2] ?? m[3] ?? "").replace(/\$\{[^}]*\}/g, " ");
    for (const cm of sel.matchAll(/\.([a-zA-Z_-][a-zA-Z0-9_-]*)/g)) {
      hooks.add(cm[1]);
    }
  }
  const focusShadowRe = /focusShadowElement\s*\([^,]+,\s*(\[[\s\S]*?\]|"[^"]+"|'[^']+'|`[^`]+`)/g;
  for (const m of src.matchAll(focusShadowRe)) {
    const arg = m[1].replace(/\$\{[^}]*\}/g, " ");
    for (const cm of arg.matchAll(/\.([a-zA-Z_-][a-zA-Z0-9_-]*)/g)) {
      hooks.add(cm[1]);
    }
  }
  const classListRe = /classList\.(?:contains|add|remove|toggle)\s*\(\s*(?:"([^"]+)"|'([^']+)')/g;
  for (const m of src.matchAll(classListRe)) {
    const cls = m[1] ?? m[2] ?? "";
    if (cls) hooks.add(cls);
  }
  return hooks;
}

function discoverCardTargets(): {
  name: string;
  elementFile: string;
  sourceFiles: string[];
}[] {
  const targets: { name: string; elementFile: string; sourceFiles: string[] }[] = [];
  for (const entry of fs.readdirSync(CARDS_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(CARDS_DIR, entry.name);
    const files = listTsFiles(dir);
    const elementFile = files.find((f) => path.basename(f).endsWith("-card.ts"));
    if (!elementFile) continue;
    targets.push({ name: entry.name, elementFile, sourceFiles: files });
  }
  return targets.sort((a, b) => a.name.localeCompare(b.name));
}

describe("Static CSS-class parity across Meltem cards and components", () => {
  const cardTargets = discoverCardTargets();

  it("discovers all 9 Meltem card directories", () => {
    expect(cardTargets.map((t) => t.name)).toEqual([
      "climate_chart",
      "climate_matrix",
      "cross_vent",
      "filters",
      "house",
      "hrv",
      "room",
      "system_health",
      "unit_settings",
    ]);
  });

  for (const target of cardTargets) {
    it(`card "${target.name}" defines CSS (or JS hooks) for every prefixed template class`, async () => {
      const loadedCss = await resolveElementLoadedCssClasses(target.elementFile);
      expect(loadedCss.size).toBeGreaterThan(0);

      const jsHooks = new Set<string>();
      const templateRefs: ParsedClassRef[] = [];
      for (const file of target.sourceFiles) {
        for (const h of extractJsClassHooks(file)) jsHooks.add(h);
        templateRefs.push(...extractTemplateClassRefs(file));
      }

      const missing: string[] = [];
      const seen = new Set<string>();
      for (const ref of templateRefs) {
        if (!CHECKED_CLASS_PREFIX_RE.test(ref.className)) continue;
        if (
          loadedCss.has(ref.className) ||
          jsHooks.has(ref.className) ||
          DOM_TEST_HOOK_ALLOWLIST.has(ref.className)
        ) {
          continue;
        }
        const rel = path.relative(REPO_ROOT, ref.file);
        const key = `${rel}:.${ref.className}`;
        if (!seen.has(key)) {
          seen.add(key);
          missing.push(key);
        }
      }

      expect(missing, `Undefined CSS classes in card "${target.name}"`).toEqual([]);
    });
  }

  it("shared Lit components and chrome helpers define CSS for all prefixed classes", async () => {
    const allTokenCss = extractCssClasses(
      Object.values(tokenStyles)
        .map((v) => flattenCssText(v))
        .join("\n"),
    );

    const filesToCheck = [...listTsFiles(COMPONENTS_DIR), path.join(CARDS_DIR, "chrome.ts")];
    const missing: string[] = [];

    for (const file of filesToCheck) {
      const loaded = await resolveElementLoadedCssClasses(file);
      const availableCss = loaded.size > 0 ? loaded : allTokenCss;

      const jsHooks = extractJsClassHooks(file);
      const refs = extractTemplateClassRefs(file);
      for (const ref of refs) {
        if (!CHECKED_CLASS_PREFIX_RE.test(ref.className)) continue;
        if (
          availableCss.has(ref.className) ||
          jsHooks.has(ref.className) ||
          DOM_TEST_HOOK_ALLOWLIST.has(ref.className)
        ) {
          continue;
        }
        missing.push(`${path.relative(REPO_ROOT, file)}:.${ref.className}`);
      }
    }

    expect(missing).toEqual([]);
  });

  it("extracts class tokens from unquoted Lit bindings, template literals, and local const bindings", () => {
    const sample = `
      const statusChipClass = \`mv-chip fm-filter-status\${toneCls}\`;
      const tpl = html\`
        <button class=\${cond ? "mv-btn-secondary" : "mv-btn-tonal"}></button>
        <span class=\${statusChipClass}></span>
        <span class="cm-val-main\${toneCls}"></span>
      \`;
    `;
    const classes = extractTemplateClassRefsFromSource(sample, "virtual.ts").map(
      (r) => r.className,
    );
    expect(classes).toContain("mv-btn-secondary");
    expect(classes).toContain("mv-btn-tonal");
    expect(classes).toContain("mv-chip");
    expect(classes).toContain("fm-filter-status");
    expect(classes).toContain("cm-val-main");
  });

  it("keeps DOM_TEST_HOOK_ALLOWLIST minimal and free of stale entries", () => {
    const testsDir = path.join(REPO_ROOT, "frontend/tests");
    const testFiles = listTsFiles(testsDir).filter(
      (f) => path.basename(f) !== "css_parity.test.ts",
    );
    const allTestsText = testFiles.map((f) => fs.readFileSync(f, "utf8")).join("\n");
    const allSrcFiles = [...listTsFiles(CARDS_DIR), ...listTsFiles(COMPONENTS_DIR)];
    const allSrcText = allSrcFiles.map((f) => fs.readFileSync(f, "utf8")).join("\n");

    const stale: string[] = [];
    for (const cls of DOM_TEST_HOOK_ALLOWLIST) {
      if (!allSrcText.includes(cls) || !allTestsText.includes(cls)) {
        stale.push(cls);
      }
    }
    expect(stale, "Remove unused entries from DOM_TEST_HOOK_ALLOWLIST").toEqual([]);
  });

  it("every card rendering shared chrome.ts helpers loads MV_TOKENS and matching MV_*_STYLES in static styles", () => {
    const helperStyleRequirements: ReadonlyArray<{
      helper: string;
      requiredStyles: readonly string[];
    }> = [
      { helper: "renderAlertRow", requiredStyles: ["MV_TOKENS", "MV_ALERT_STYLES"] },
      { helper: "renderEntityChip", requiredStyles: ["MV_TOKENS", "MV_CHIP_STYLES"] },
      { helper: "renderCardHeader", requiredStyles: ["MV_TOKENS", "MV_CARD_CHROME_STYLES"] },
      { helper: "renderCardChromeState", requiredStyles: ["MV_TOKENS", "MV_CARD_CHROME_STYLES"] },
      { helper: "renderErrorBox", requiredStyles: ["MV_TOKENS", "MV_CARD_CHROME_STYLES"] },
      {
        helper: "renderDismissibleErrorBox",
        requiredStyles: ["MV_TOKENS", "MV_CARD_CHROME_STYLES"],
      },
      {
        helper: "renderPostLoadErrorBanner",
        requiredStyles: ["MV_TOKENS", "MV_CARD_CHROME_STYLES"],
      },
      { helper: "renderEmptyState", requiredStyles: ["MV_TOKENS", "MV_CARD_CHROME_STYLES"] },
      { helper: "renderCardSkeleton", requiredStyles: ["MV_TOKENS", "MV_CARD_CHROME_STYLES"] },
    ];
    const violations: string[] = [];
    for (const target of cardTargets) {
      const cardSrc = fs.readFileSync(target.elementFile, "utf8");
      const stylesMatch = cardSrc.match(/static\s+(?:override\s+)?styles\s*=\s*\[([\s\S]*?)\];/);
      const stylesExpr = stylesMatch?.[1] ?? "";
      const allSrc = target.sourceFiles.map((f) => fs.readFileSync(f, "utf8")).join("\n");
      for (const { helper, requiredStyles } of helperStyleRequirements) {
        if (!allSrc.includes(helper)) continue;
        for (const styleName of requiredStyles) {
          if (!new RegExp(`\\b${styleName}\\b`).test(stylesExpr)) {
            violations.push(
              `${target.name}: uses ${helper} without loading ${styleName} in static styles`,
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
    const testTitleRe = /\b(?:it|test|describe)\s*\(\s*(["'`])([\s\S]*?)\1/g;

    const offenders: string[] = [];
    for (const file of testFiles) {
      const src = fs.readFileSync(file, "utf8");
      for (const match of src.matchAll(testTitleRe)) {
        const title = match[2];
        if (reviewIdRe.test(title)) {
          const line = src.slice(0, match.index ?? 0).split("\n").length;
          offenders.push(`${path.relative(REPO_ROOT, file)}:${line}: ${title}`);
        }
      }
      const lines = src.split("\n");
      for (let idx = 0; idx < lines.length; idx += 1) {
        const line = lines[idx];
        const commentIdx = line.indexOf("//");
        if (commentIdx !== -1 && reviewIdRe.test(line.slice(commentIdx))) {
          offenders.push(`${path.relative(REPO_ROOT, file)}:${idx + 1}: ${line.trim()}`);
        } else if (/\bbrowser_ap\d+\b/i.test(line)) {
          offenders.push(`${path.relative(REPO_ROOT, file)}:${idx + 1}: ${line.trim()}`);
        }
      }
    }
    expect(offenders, "Use behavior-describing test copy instead of review IDs").toEqual([]);
  });
});
