/**
 * Static CSS-class parity guard across all Meltem Lit cards and shared components.
 *
 * Verifies that every `mv-*` design-system class and every card-prefixed
 * (`fm-*`, `sh-*`, `mc-*`, `us-*`) class referenced in `html` / `svg` templates is
 * either defined in the component's loaded stylesheets (`static override styles`
 * + imported style modules), used as a DOM selector hook in that component's
 * TypeScript code, or explicitly listed in `DOM_TEST_HOOK_ALLOWLIST`.
 */

import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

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

function skipBalancedBraces(src: string, start: number): number {
  let i = start;
  let depth = 1;
  while (i < src.length && depth > 0) {
    const ch = src[i];
    if (ch === "/" && src[i + 1] === "/") {
      const nl = src.indexOf("\n", i + 2);
      i = nl === -1 ? src.length : nl + 1;
      continue;
    }
    if (ch === "/" && src[i + 1] === "*") {
      const end = src.indexOf("*/", i + 2);
      i = end === -1 ? src.length : end + 2;
      continue;
    }
    if (ch === "'" || ch === '"') {
      i = skipQuoted(src, i);
      continue;
    }
    if (ch === "`") {
      i = skipTemplateLiteral(src, i);
      continue;
    }
    if (ch === "{") depth++;
    else if (ch === "}") depth--;
    i++;
  }
  return i;
}

function extractTaggedTemplates(src: string, tags: ReadonlySet<string>): TemplateChunk[] {
  const results: TemplateChunk[] = [];

  function scan(code: string): void {
    let i = 0;
    while (i < code.length) {
      const ch = code[i];
      if (ch === "/" && code[i + 1] === "/") {
        const nl = code.indexOf("\n", i + 2);
        i = nl === -1 ? code.length : nl + 1;
        continue;
      }
      if (ch === "/" && code[i + 1] === "*") {
        const end = code.indexOf("*/", i + 2);
        i = end === -1 ? code.length : end + 2;
        continue;
      }
      if (ch === "'" || ch === '"') {
        i = skipQuoted(code, i);
        continue;
      }
      if (/[a-zA-Z_$]/.test(ch)) {
        const start = i;
        while (i < code.length && /[a-zA-Z0-9_$]/.test(code[i])) i++;
        const ident = code.slice(start, i);
        if (tags.has(ident) && code[i] === "`") {
          const parsed = parseTemplateBody(code, i + 1);
          results.push(parsed.chunk);
          for (const expr of parsed.chunk.expressions) {
            scan(expr);
          }
          i = parsed.nextIdx;
          continue;
        }
        continue;
      }
      if (ch === "`") {
        const parsed = parseTemplateBody(code, i + 1);
        for (const expr of parsed.chunk.expressions) {
          scan(expr);
        }
        i = parsed.nextIdx;
        continue;
      }
      i++;
    }
  }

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
  const re = /\.([a-zA-Z_-][a-zA-Z0-9_-]*)/g;
  for (const m of cleaned.matchAll(re)) {
    out.add(m[1]);
  }
  return out;
}

function extractLocalBindings(src: string): Map<string, string[]> {
  const bindings = new Map<string, string[]>();
  const declRe = /\bconst\s+([a-zA-Z_$][a-zA-Z0-9_$]*)(?:\s*:[^=]+)?\s*=\s*/g;
  for (const m of src.matchAll(declRe)) {
    const name = m[1];
    const start = (m.index ?? 0) + m[0].length;
    let i = start;
    let depthParen = 0;
    let depthBracket = 0;
    let depthBrace = 0;
    while (i < src.length) {
      const ch = src[i];
      if (ch === "/" && src[i + 1] === "/") {
        const nl = src.indexOf("\n", i + 2);
        i = nl === -1 ? src.length : nl + 1;
        continue;
      }
      if (ch === "/" && src[i + 1] === "*") {
        const end = src.indexOf("*/", i + 2);
        i = end === -1 ? src.length : end + 2;
        continue;
      }
      if (ch === "'" || ch === '"') {
        i = skipQuoted(src, i);
        continue;
      }
      if (ch === "`") {
        i = skipTemplateLiteral(src, i);
        continue;
      }
      if (ch === "(") depthParen++;
      else if (ch === ")") depthParen--;
      else if (ch === "[") depthBracket++;
      else if (ch === "]") depthBracket--;
      else if (ch === "{") depthBrace++;
      else if (ch === "}") depthBrace--;
      else if (ch === ";" && depthParen === 0 && depthBracket === 0 && depthBrace === 0) {
        break;
      }
      i++;
    }
    const rhs = src.slice(start, i).trim();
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
    let depth = 0;
    let wrapsAll = true;
    for (let i = 0; i < expr.length; i++) {
      const ch = expr[i];
      if (ch === "'" || ch === '"') {
        i = skipQuoted(expr, i) - 1;
        continue;
      }
      if (ch === "`") {
        i = skipTemplateLiteral(expr, i) - 1;
        continue;
      }
      if (ch === "(") depth++;
      else if (ch === ")") {
        depth--;
        if (depth === 0 && i < expr.length - 1) {
          wrapsAll = false;
          break;
        }
      }
    }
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
        const subExpr = expr.slice(exprStart, afterBrace - 1);
        out.push(...extractClassTokensFromExpr(subExpr, localBindings, visitedBindings));
        i = afterBrace;
        continue;
      }
      staticSeg += ch;
      i++;
    }
    flushStatic(false);
    return out;
  }

  let depthParen = 0;
  let depthBracket = 0;
  let depthBrace = 0;
  let questionIdx = -1;
  let ternaryDepth = 0;
  let colonIdx = -1;
  for (let i = 0; i < expr.length; i++) {
    const ch = expr[i];
    if (ch === "'" || ch === '"') {
      i = skipQuoted(expr, i) - 1;
      continue;
    }
    if (ch === "`") {
      i = skipTemplateLiteral(expr, i) - 1;
      continue;
    }
    if (ch === "(") depthParen++;
    else if (ch === ")") depthParen--;
    else if (ch === "[") depthBracket++;
    else if (ch === "]") depthBracket--;
    else if (ch === "{") depthBrace++;
    else if (ch === "}") depthBrace--;
    else if (depthParen === 0 && depthBracket === 0 && depthBrace === 0) {
      if (ch === "?" && expr[i + 1] !== "?" && expr[i + 1] !== ".") {
        if (questionIdx === -1) questionIdx = i;
        ternaryDepth++;
      } else if (ch === ":" && questionIdx !== -1) {
        ternaryDepth--;
        if (ternaryDepth === 0) {
          colonIdx = i;
          break;
        }
      }
    }
  }
  if (questionIdx !== -1 && colonIdx !== -1) {
    const consequent = expr.slice(questionIdx + 1, colonIdx);
    const alternate = expr.slice(colonIdx + 1);
    return [
      ...extractClassTokensFromExpr(consequent, localBindings, visitedBindings),
      ...extractClassTokensFromExpr(alternate, localBindings, visitedBindings),
    ];
  }

  depthParen = 0;
  depthBracket = 0;
  depthBrace = 0;
  for (let i = 0; i < expr.length - 1; i++) {
    const ch = expr[i];
    if (ch === "'" || ch === '"') {
      i = skipQuoted(expr, i) - 1;
      continue;
    }
    if (ch === "`") {
      i = skipTemplateLiteral(expr, i) - 1;
      continue;
    }
    if (ch === "(") depthParen++;
    else if (ch === ")") depthParen--;
    else if (ch === "[") depthBracket++;
    else if (ch === "]") depthBracket--;
    else if (ch === "{") depthBrace++;
    else if (ch === "}") depthBrace--;
    else if (depthParen === 0 && depthBracket === 0 && depthBrace === 0) {
      const two = expr.slice(i, i + 2);
      if (two === "&&") {
        return extractClassTokensFromExpr(expr.slice(i + 2), localBindings, visitedBindings);
      }
      if (two === "||" || two === "??") {
        return [
          ...extractClassTokensFromExpr(expr.slice(0, i), localBindings, visitedBindings),
          ...extractClassTokensFromExpr(expr.slice(i + 2), localBindings, visitedBindings),
        ];
      }
    }
  }

  if (localBindings && /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(expr) && !visitedBindings.has(expr)) {
    const rhsList = localBindings.get(expr);
    if (rhsList) {
      const nextVisited = new Set(visitedBindings);
      nextVisited.add(expr);
      const out: string[] = [];
      for (const rhs of rhsList) {
        out.push(...extractClassTokensFromExpr(rhs, localBindings, nextVisited));
      }
      return out;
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
  const src = fs.readFileSync(filePath, "utf8");
  return extractTemplateClassRefsFromSource(src, filePath);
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

interface ModuleExports {
  cssExports: Map<string, Set<string>>;
  arrayExports: Map<string, string[]>;
  imports: Map<string, { sourcePath: string; exportedName: string }>;
}

const moduleCache = new Map<string, ModuleExports>();

function parseStyleModule(filePath: string): ModuleExports {
  const cached = moduleCache.get(filePath);
  if (cached) return cached;

  const src = fs.readFileSync(filePath, "utf8");
  const cssExports = new Map<string, Set<string>>();
  const arrayExports = new Map<string, string[]>();
  const imports = new Map<string, { sourcePath: string; exportedName: string }>();

  const importRe = /(?:import|export)\s+(?:type\s+)?\{([^}]+)\}\s+from\s+["']([^"']+)["']/g;
  for (const m of src.matchAll(importRe)) {
    const spec = m[2];
    if (!spec.startsWith(".")) continue;
    let resolved = path.resolve(path.dirname(filePath), spec);
    if (!resolved.endsWith(".ts") && fs.existsSync(`${resolved}.ts`)) {
      resolved = `${resolved}.ts`;
    }
    if (!fs.existsSync(resolved)) continue;
    for (const part of m[1].split(",")) {
      const cleaned = part.replace(/^\s*type\s+/, "").trim();
      if (!cleaned) continue;
      const asMatch = /^([a-zA-Z0-9_$]+)\s+as\s+([a-zA-Z0-9_$]+)$/.exec(cleaned);
      if (asMatch) {
        imports.set(asMatch[2], { sourcePath: resolved, exportedName: asMatch[1] });
      } else {
        imports.set(cleaned, { sourcePath: resolved, exportedName: cleaned });
      }
    }
  }

  const cssExportRe = /(?:export\s+)?const\s+([A-Z0-9_]+)(?:\s*:[^=]+)?\s*=\s*css`/g;
  for (const m of src.matchAll(cssExportRe)) {
    const name = m[1];
    const bodyStart = (m.index ?? 0) + m[0].length;
    const endIdx = skipTemplateLiteral(src, bodyStart - 1);
    const cssBody = src.slice(bodyStart, endIdx - 1);
    cssExports.set(name, extractCssClasses(cssBody));
  }

  const arrExportRe = /(?:export\s+)?const\s+([A-Z0-9_]+)(?:\s*:[^=]+)?\s*=\s*\[([\s\S]*?)\];/g;
  for (const m of src.matchAll(arrExportRe)) {
    const name = m[1];
    const items = [...m[2].matchAll(/\b([A-Z][A-Z0-9_]+)\b/g)].map((im) => im[1]);
    if (items.length > 0) arrayExports.set(name, items);
  }

  const parsed: ModuleExports = { cssExports, arrayExports, imports };
  moduleCache.set(filePath, parsed);
  return parsed;
}

function resolveStyleSymbol(
  filePath: string,
  symbol: string,
  visited = new Set<string>(),
): Set<string> {
  const key = `${filePath}#${symbol}`;
  if (visited.has(key)) return new Set();
  visited.add(key);

  const mod = parseStyleModule(filePath);
  const out = new Set<string>();

  const direct = mod.cssExports.get(symbol);
  if (direct) {
    for (const c of direct) out.add(c);
  }

  const arr = mod.arrayExports.get(symbol);
  if (arr) {
    for (const item of arr) {
      for (const c of resolveStyleSymbol(filePath, item, visited)) out.add(c);
    }
  }

  const imp = mod.imports.get(symbol);
  if (imp) {
    for (const c of resolveStyleSymbol(imp.sourcePath, imp.exportedName, visited)) out.add(c);
  }

  return out;
}

function resolveElementLoadedCssClasses(elementFile: string): Set<string> {
  const src = fs.readFileSync(elementFile, "utf8");
  const classes = new Set<string>();

  const stylesStartMatch = /static\s+override\s+styles\s*=\s*/.exec(src);
  if (!stylesStartMatch) return classes;

  const afterEq = stylesStartMatch.index + stylesStartMatch[0].length;
  let stylesExpr = "";
  if (src[afterEq] === "[") {
    let i = afterEq + 1;
    let depth = 1;
    while (i < src.length && depth > 0) {
      const ch = src[i];
      if (ch === "'" || ch === '"') {
        i = skipQuoted(src, i);
        continue;
      }
      if (ch === "`") {
        i = skipTemplateLiteral(src, i);
        continue;
      }
      if (ch === "[") depth++;
      else if (ch === "]") depth--;
      i++;
    }
    stylesExpr = src.slice(afterEq, i);
  } else if (src.slice(afterEq).startsWith("css`")) {
    const endIdx = skipTemplateLiteral(src, afterEq + 3);
    stylesExpr = src.slice(afterEq, endIdx);
  }

  for (const tpl of extractTaggedTemplates(stylesExpr, new Set(["css"]))) {
    for (const c of extractCssClasses(tpl.pattern)) classes.add(c);
  }

  const withoutInlineCss = stylesExpr.replace(/css`[\s\S]*?`/g, " ");
  for (const m of withoutInlineCss.matchAll(/\b([A-Z][A-Z0-9_]+)\b/g)) {
    for (const c of resolveStyleSymbol(elementFile, m[1])) classes.add(c);
  }

  return classes;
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
    it(`card "${target.name}" defines CSS (or JS hooks) for every prefixed template class`, () => {
      const loadedCss = resolveElementLoadedCssClasses(target.elementFile);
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

  it("shared Lit components and chrome helpers define CSS for all prefixed classes", () => {
    const tokensFile = path.join(SRC_ROOT, "styles/tokens.ts");
    const tokensMod = parseStyleModule(tokensFile);
    const allTokenCss = new Set<string>();
    for (const set of tokensMod.cssExports.values()) {
      for (const c of set) allTokenCss.add(c);
    }

    const filesToCheck = [...listTsFiles(COMPONENTS_DIR), path.join(CARDS_DIR, "chrome.ts")];
    const missing: string[] = [];

    for (const file of filesToCheck) {
      const src = fs.readFileSync(file, "utf8");
      const hasStaticStyles = /static\s+override\s+styles\s*=/.test(src);
      const availableCss = hasStaticStyles
        ? resolveElementLoadedCssClasses(file)
        : new Set(allTokenCss);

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
});
