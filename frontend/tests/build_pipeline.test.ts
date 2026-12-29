import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";

import { compareDirectories, ESBUILD_TARGET, minifyLitTemplates, runBuild } from "../build.mjs";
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

describe("minifyLitTemplates", () => {
  it("minifies CSS comments and whitespace while preserving strings, url(), calc(), expressions, and descendant pseudo-selectors", () => {
    const input = `
      const S = css\`
        /* comment with "quotes" and url(x) */
        .foo :hover {
          color: \${color};
          width: calc(100% - 12px);
          background: URL("data:image/svg+xml,<svg attr='a ) b'/>");
          content: "  keep \\"escaped\\"   spaces  ";
          --fn: my-url(a   b);
        }
      \`;
      const unclosed = css\`.a { color: red; /* unclosed  comment\`;
    `;
    const out = minifyLitTemplates(input);
    expect(out).not.toContain("/* comment");
    // biome-ignore lint/suspicious/noTemplateCurlyInString: asserting literal TS template syntax in minified source
    expect(out).toContain(".foo :hover{color: ${color};");
    expect(out).toContain("calc(100% - 12px)");
    expect(out).toContain(`URL("data:image/svg+xml,<svg attr='a ) b'/>")`);
    expect(out).toContain('"  keep \\"escaped\\"   spaces  "');
    expect(out).toContain("--fn: my-url(a b)}");
    expect(out).not.toContain(";}");
    expect(out).toContain("const unclosed = css`.a{color: red;/* unclosed  comment`;");
  });

  it("minifies HTML/SVG templates while preserving <pre>, <textarea>, <text>, <tspan>, expressions, JS comments, strings, and regexes", () => {
    const input = `
      // css\`comment must stay untouched\`
      const s1 = "css\`body { color: red; }\`";
      const s2 = 'it\\'s html\`<div>\\n  <span>str</span>\\n</div>\`';
      const re = /css\`foo\`/g;
      const tpl = html\`
        <!-- strip me -->
        <div class="a">
          <span>\${value}</span>
          <pre>
            keep   indent
          </pre>
          <textarea>keep
  textarea   indent</textarea>
        </div>
      \`;
      const icon = svg\`
        <svg>
          <text x="1">  spaced  <tspan dx="2">  nested  </tspan>
            still   preserved  </text>
        </svg>
      \`;
    `;
    const out = minifyLitTemplates(input);
    expect(out).toContain("// css`comment must stay untouched`");
    expect(out).toContain('const s1 = "css`body { color: red; }`";');
    expect(out).toContain("const s2 = 'it\\'s html`<div>\\n  <span>str</span>\\n</div>`';");
    expect(out).toContain("/css`foo`/g");
    expect(out).not.toContain("<!-- strip me -->");
    // biome-ignore lint/suspicious/noTemplateCurlyInString: asserting literal TS template syntax in minified source
    expect(out).toContain('<div class="a"><span>${value}</span><pre>');
    expect(out).toContain("keep   indent");
    expect(out).toContain("<textarea>keep\n  textarea   indent</textarea>");
    expect(out).toContain(
      '<svg><text x="1">  spaced  <tspan dx="2">  nested  </tspan>\n            still   preserved  </text></svg>',
    );
  });

  it("recursively minifies nested html templates inside expressions alongside braces, inner backticks, comments, and regexes", () => {
    const input = `
const view = html\`
  <div class="outer">
    \${
      // don't break on apostrophe or } in comment
      cond
        ? html\`
            <span class="inner-\${\`foo-\${bar}\`}">
              \${val.replace(/[}'"\`]/g, "")}
            </span>
          \`
        : (() => {
            const cfg = { a: 1 };
            return html\`
              <em>
                \${cfg.a}
              </em>
            \`;
          })()
    }
  </div>
\`;
`;
    const out = minifyLitTemplates(input);
    expect(out).toContain('<div class="outer">');
    // biome-ignore lint/suspicious/noTemplateCurlyInString: asserting literal TS template syntax in minified source
    expect(out).toContain('<span class="inner-${`foo-${bar}`}">');
    expect(out).toContain('val.replace(/[}\'"`]/g, "")');
    expect(out).toContain("</span>");
    expect(out).not.toContain("            <span");
    // biome-ignore lint/suspicious/noTemplateCurlyInString: asserting literal TS template syntax in minified source
    expect(out).toContain("return html` <em> ${cfg.a} </em> `;");
  });

  it("minifies untagged multi-line plain SVG templates while leaving single-line, custom-element, and non-markup plain templates intact", () => {
    const input = `
const plainSvg = \`
  <svg viewBox="0 0 100 50">
    <!-- static diagram comment -->
    <rect x="0" y="0" width="\${w}" height="50" />
    <text x="50" y="25">  60×  zoom  </text>
  </svg>
\`;
const singleLineSvg = \`  <svg>  <rect />  </svg>  \`;
const customElement = \`
  <svg-icon>
    <span>keep</span>
  </svg-icon>
\`;
const plainText = \`
  plain multi-line
  text without tags
\`;
`;
    const out = minifyLitTemplates(input);
    expect(out).not.toContain("static diagram comment");
    expect(out).toContain(
      // biome-ignore lint/suspicious/noTemplateCurlyInString: asserting literal TS template syntax in minified source
      '`<svg viewBox="0 0 100 50"><rect x="0" y="0" width="${w}" height="50" /><text x="50" y="25">  60×  zoom  </text></svg>`',
    );
    expect(out).toContain("const singleLineSvg = `  <svg>  <rect />  </svg>  `;");
    expect(out).toContain("<svg-icon>\n    <span>keep</span>\n  </svg-icon>");
    expect(out).toContain("  plain multi-line\n  text without tags");

    const unterminatedPlain = "const s = `<svg>\n  <rect";
    expect(minifyLitTemplates(unterminatedPlain)).toBe(unterminatedPlain);
  });

  it("preserves CSS custom-property space toggles, escaped unquoted url() values, and stateful CSS across interpolations", () => {
    const input = `
      const S = css\`
        /* note \${ver} don't break quote tracking */
        :host {
          --toggle-a: ;
          --empty-multiline:
            ;
          --empty-comment: /* keep space */ ;
          color: red;
          --toggle-b: ;
        }
        .no-semi {
          --bare-empty:   }
        .bg {
          content: "prefix \${label} ; { } suffix";
          background-image: url(foo\\)bar  baz.png);
          mask-image: url      (a  b.svg);;
          --interp-url: url(https://example.com/\${asset} ; v=1);
        }
      \`;
    `;
    const out = minifyLitTemplates(input);
    // biome-ignore lint/suspicious/noTemplateCurlyInString: asserting literal TS template syntax in minified source
    expect(out).toContain("/* note ${ver} don't break quote tracking */");
    expect(out).toContain(
      "--toggle-a: ;--empty-multiline: ;--empty-comment: ;color: red;--toggle-b: ;}",
    );
    expect(out).toContain(".no-semi{--bare-empty: }");
    // biome-ignore lint/suspicious/noTemplateCurlyInString: asserting literal TS template syntax in minified source
    expect(out).toContain('content: "prefix ${label} ; { } suffix";');
    expect(out).toContain("url(foo\\)bar  baz.png)");
    expect(out).toContain("mask-image: url      (a  b.svg);");
    // biome-ignore lint/suspicious/noTemplateCurlyInString: asserting literal TS template syntax in minified source
    expect(out).toContain("--interp-url: url(https://example.com/${asset} ; v=1)}");
  });

  it("preserves whitespace inside <code>, <script>, and <style> alongside <pre>/<textarea> and avoids ReDoS on pathological input", () => {
    const input = `
      const tpl = html\`
        <div>
          <code>
            const x = 1;
              const y = 2;
          </code>
          <script>
            // keep script newline
            init();
          </script>
          <style>
            .raw {
              color: red;
            }
          </STYLE >
          <span>1 < 2 && </ 1></span>
        </div>
      \`;
    `;
    const out = minifyLitTemplates(input);
    expect(out).toContain(
      "<code>\n            const x = 1;\n              const y = 2;\n          </code>",
    );
    expect(out).toContain(
      "<script>\n            // keep script newline\n            init();\n          </script>",
    );
    expect(out).toContain(
      "<style>\n            .raw {\n              color: red;\n            }\n          </STYLE >",
    );
    expect(out).toContain("<span>1 < 2 && </ 1></span>");

    // Pathological unclosed comment runs must finish in linear time (ReDoS guard).
    const hugeCss = `const s = css\`${"/* ".repeat(20_000)}${" ".repeat(20_000)}\`;`;
    const hugeHtml = `const h = html\`${"<!-- ".repeat(20_000)}${" ".repeat(20_000)}\`;`;
    const start = performance.now();
    const cssOut = minifyLitTemplates(hugeCss);
    const htmlOut = minifyLitTemplates(hugeHtml);
    const elapsedMs = performance.now() - start;

    expect(elapsedMs).toBeLessThan(1000);
    expect(cssOut.startsWith("const s = css`/* ")).toBe(true);
    expect(htmlOut.startsWith("const h = html`<!-- ")).toBe(true);
  });

  it("preserves whitespace in <pre>/<textarea>/<text>/<tspan> with dynamic attributes, comments, case-insensitive tags, and quoted attrs", () => {
    const input = `
      const tpl = html\`
        <!-- render inside <pre> block -->
        <div title="use <pre> and <!-- keep --> and a /> b" data-lines="line 1
\${mid}
line 2">
          <pre class=\${cls} title="a /> b">
            keep   indent
          </pre>
          <PRE><!-- keep inside pre -->  second  </PRE>
          <pre><tspan>  mismatched  </pre>
          <span>after mismatch</span>
          <textarea .value=\${val}>literal <pre> inside textarea</textarea>
          <text-field>
            <span>custom element</span>
          </text-field>
          <text x=\${x} y=\${y} />
          <text x=\${x}>  keep   \${label}  </text>
          <!-- dynamic comment \${debug} mid \${extra} <pre> -->
          <span>after</span>
        </div>
      \`;
    `;
    const out = minifyLitTemplates(input);
    expect(out).not.toContain("render inside <pre> block");
    expect(out).toContain('title="use <pre> and <!-- keep --> and a /> b"');
    // biome-ignore lint/suspicious/noTemplateCurlyInString: asserting literal TS template syntax in minified source
    expect(out).toContain('data-lines="line 1\n${mid}\nline 2"');
    expect(out).toContain(
      // biome-ignore lint/suspicious/noTemplateCurlyInString: asserting literal TS template syntax in minified source
      '<pre class=${cls} title="a /> b">\n            keep   indent\n          </pre><PRE><!-- keep inside pre -->  second  </PRE>',
    );
    expect(out).toContain("<pre><tspan>  mismatched  </pre><span>after mismatch</span>");
    // biome-ignore lint/suspicious/noTemplateCurlyInString: asserting literal TS template syntax in minified source
    expect(out).toContain("<textarea .value=${val}>literal <pre> inside textarea</textarea>");
    expect(out).toContain("<text-field><span>custom element</span></text-field>");
    // biome-ignore lint/suspicious/noTemplateCurlyInString: asserting literal TS template syntax in minified source
    expect(out).toContain("<text x=${x} y=${y} /><text x=${x}>  keep   ${label}  </text>");
    expect(out).toContain(
      // biome-ignore lint/suspicious/noTemplateCurlyInString: asserting literal TS template syntax in minified source
      "<!-- dynamic comment ${debug} mid ${extra} <pre> --><span>after</span>",
    );
  });

  it("handles regexes after comments/blocks/operators, division after ++/properties/non-null, non-Lit/private tags, and unclosed templates", () => {
    const input = `
      export default /css\`a\`/g;
      const reAfterBlockComment = /* note */ /html\`<div>\`/g;
      const reAfterLineComment =
        // note
        /svg\`<svg>\`/g;
      const reWithSlashClass = /[/]css\`x\`/g;
      const reWithEscapedSlash = /a\\/html\`<div>\`/g;
      const reAfterNeq = x !== /css\`d\`/.source && y != /svg\`<svg>\`/.source;
      const reAfterSpread = [.../css\`e\`/.source];
      if (ok) {
        run();
      }
      /css\`b\`/g.test(x);
      if (!/css\`c\`/.test(x)) {
        const ratio = \`\${i++ / 2} and \${j-- / 2} and \${obj.return / 2} and \${obj?.in / 2} and \${val! / 2}\`;
        const tpl = html\`
          <div>
            <span>ok</span>
          </div>
        \`;
      }
      const memberTag = obj.html\`
        <div>
          <span>keep member tag</span>
        </div>
      \`;
      const privateTag = this.#html\`
        <div>
          <span>keep private tag</span>
        </div>
      \`;
      const rawTag = String.raw\`
        <svg>
          <rect />
        </svg>
      \`;
      const customWithNested = myTag\`
        <div>
          \${html\`
            <span>
              inner
            </span>
          \`}
        </div>
      \`;
    `;
    const out = minifyLitTemplates(input);
    expect(out).toContain("export default /css`a`/g;");
    expect(out).toContain("/* note */ /html`<div>`/g;");
    expect(out).toContain("// note\n        /svg`<svg>`/g;");
    expect(out).toContain("const reWithSlashClass = /[/]css`x`/g;");
    expect(out).toContain("const reWithEscapedSlash = /a\\/html`<div>`/g;");
    expect(out).toContain("x !== /css`d`/.source && y != /svg`<svg>`/.source;");
    expect(out).toContain("const reAfterSpread = [.../css`e`/.source];");
    expect(out).toContain("/css`b`/g.test(x);");
    expect(out).toContain("if (!/css`c`/.test(x))");
    expect(out).toContain("<div><span>ok</span></div>");
    // Non-Lit tagged templates keep their own static markup intact
    expect(out).toContain("obj.html`\n        <div>\n          <span>keep member tag</span>");
    expect(out).toContain("this.#html`\n        <div>\n          <span>keep private tag</span>");
    expect(out).toContain("String.raw`\n        <svg>\n          <rect />");
    // Nested Lit template inside non-Lit tagged template expression is still minified
    expect(out).toContain("myTag`\n        <div>");
    expect(out).toContain("<span> inner </span>");

    // Unterminated template literal at EOF neither drops text nor synthesizes a backtick
    const unterminated = "const x = html`<div>\n  <span>oops";
    expect(minifyLitTemplates(unterminated)).toBe(unterminated);
  });
});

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
    const lazyHasLit = fs
      .readdirSync(lazyChunkDir)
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
