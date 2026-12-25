import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { compareDirectories, minifyLitTemplates, runBuild } from "../build.mjs";
import { CARD_METAS } from "../src/cards/meta.ts";

const BUILD_SCRIPT = path.resolve(import.meta.dirname, "../build.mjs");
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

function collectStaticClosure(entryFile: string): Set<string> {
  const visited = new Set<string>();
  const queue = [path.resolve(entryFile)];
  while (queue.length > 0) {
    const file = queue.pop()!;
    if (visited.has(file)) continue;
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

describe("minifyLitTemplates", () => {
  it("minifies CSS comments and whitespace while preserving strings, url(), calc(), and descendant pseudo-selectors", () => {
    const input = `
      const S = css\`
        /* comment with "quotes" and url(x) */
        .foo :hover {
          width: calc(100% - 12px);
          background: url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>");
          content: "  keep   spaces  ";
        }
      \`;
    `;
    const out = minifyLitTemplates(input);
    expect(out).not.toContain("/* comment");
    expect(out).toContain(".foo :hover{");
    expect(out).toContain("calc(100% - 12px)");
    expect(out).toContain(`url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>")`);
    expect(out).toContain('"  keep   spaces  "');
    expect(out).not.toContain(";}");
  });

  it("minifies HTML/SVG templates while preserving <pre>, <textarea>, <text>, <tspan>, expressions, JS comments, and regexes", () => {
    const input = `
      // css\`comment must stay untouched\`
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
          <text x="1">  spaced  <tspan dx="2">  nested  </tspan></text>
        </svg>
      \`;
    `;
    const out = minifyLitTemplates(input);
    expect(out).toContain("// css`comment must stay untouched`");
    expect(out).toContain("/css`foo`/g");
    expect(out).not.toContain("<!-- strip me -->");
    expect(out).toContain(`<div class="a"><span>${"$"}{value}</span><pre>`);
    expect(out).toContain("keep   indent");
    expect(out).toContain("<textarea>keep\n  textarea   indent</textarea>");
    expect(out).toContain('<text x="1">  spaced  <tspan dx="2">  nested  </tspan></text>');
  });

  it("recursively minifies nested html templates inside expressions alongside inner backticks, comments, and regexes", () => {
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
        : nothing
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
  });

  it("minifies untagged multi-line plain SVG templates while leaving non-markup plain templates intact", () => {
    const input = `
const plainSvg = \`
  <svg viewBox="0 0 100 50">
    <!-- static diagram comment -->
    <rect x="0" y="0" width="100" height="50" />
    <text x="50" y="25">  60×  zoom  </text>
  </svg>
\`;
const plainText = \`
  plain multi-line
  text without tags
\`;
`;
    const out = minifyLitTemplates(input);
    expect(out).not.toContain("static diagram comment");
    expect(out).toContain(
      '`<svg viewBox="0 0 100 50"><rect x="0" y="0" width="100" height="50" /><text x="50" y="25">  60×  zoom  </text></svg>`',
    );
    expect(out).toContain("  plain multi-line\n  text without tags");
  });

  it("preserves CSS custom-property space toggles and escaped unquoted url() values", () => {
    const input = `
      const S = css\`
        :host {
          --toggle-a: ;
          color: red;
          --toggle-b: ;
        }
        .bg {
          background-image: url(foo\\)bar  baz.png);
          mask-image: url      (a  b.svg);;
        }
      \`;
    `;
    const out = minifyLitTemplates(input);
    expect(out).toContain("--toggle-a: ;color: red;--toggle-b: }");
    expect(out).toContain("url(foo\\)bar  baz.png)");
    expect(out).toContain("mask-image: url      (a  b.svg)}");
  });

  it("preserves whitespace in <pre>/<textarea>/<text>/<tspan> with dynamic attributes, comments, and quoted attrs", () => {
    const input = `
      const tpl = html\`
        <!-- render inside <pre> block -->
        <div title="use <pre> and <!-- keep --> and a /> b" data-lines="line 1
line 2">
          <pre class=\${cls} title="a /> b">
            keep   indent
          </pre>
          <pre>second</pre>
          <textarea .value=\${val}>literal <pre> inside textarea</textarea>
          <text-field>
            <span>custom element</span>
          </text-field>
          <text x=\${x} y=\${y} />
          <text x=\${x}>  keep   \${label}  </text>
          <!-- dynamic comment \${debug} <pre> -->
          <span>after</span>
        </div>
      \`;
    `;
    const out = minifyLitTemplates(input);
    expect(out).not.toContain("render inside <pre> block");
    expect(out).toContain('title="use <pre> and <!-- keep --> and a /> b"');
    expect(out).toContain('data-lines="line 1\nline 2"');
    expect(out).toContain(
      // biome-ignore lint/suspicious/noTemplateCurlyInString: asserting literal TS template syntax in minified source
      '<pre class=${cls} title="a /> b">\n            keep   indent\n          </pre><pre>second</pre>',
    );
    // biome-ignore lint/suspicious/noTemplateCurlyInString: asserting literal TS template syntax in minified source
    expect(out).toContain("<textarea .value=${val}>literal <pre> inside textarea</textarea>");
    expect(out).toContain("<text-field><span>custom element</span></text-field>");
    // biome-ignore lint/suspicious/noTemplateCurlyInString: asserting literal TS template syntax in minified source
    expect(out).toContain("<text x=${x} y=${y} /><text x=${x}>  keep   ${label}  </text>");
    // biome-ignore lint/suspicious/noTemplateCurlyInString: asserting literal TS template syntax in minified source
    expect(out).toContain("<!-- dynamic comment ${debug} <pre> --><span>after</span>");
  });

  it("handles regexes after comments/blocks/default, division after ++/properties/non-null, non-Lit tags, and unclosed templates", () => {
    const input = `
      export default /css\`a\`/g;
      const reAfterBlockComment = /* note */ /html\`<div>\`/g;
      const reAfterLineComment =
        // note
        /svg\`<svg>\`/g;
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
    expect(out).toContain("/css`b`/g.test(x);");
    expect(out).toContain("if (!/css`c`/.test(x))");
    expect(out).toContain("<div><span>ok</span></div>");
    // Non-Lit tagged templates keep their own static markup intact
    expect(out).toContain("obj.html`\n        <div>\n          <span>keep member tag</span>");
    expect(out).toContain("String.raw`\n        <svg>\n          <rect />");
    // Nested Lit template inside non-Lit tagged template expression is still minified
    expect(out).toContain("myTag`\n        <div>");
    expect(out).toContain("<span> inner </span>");

    // Unterminated template literal at EOF neither drops text nor synthesizes a backtick
    const unterminated = "const x = html`<div>\n  <span>oops";
    expect(minifyLitTemplates(unterminated)).toBe(unterminated);
  });
});

describe("build pipeline", () => {
  it("compareDirectories and runBuild support atomic writes, concurrent checks, and --check drift detection", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mv-build-test-"));
    const targetDir = path.join(tmpRoot, "bundle");
    try {
      const built = await runBuild({ check: false, targetOutdir: targetDir });
      expect(built).toBe(true);
      const entryFile = path.join(targetDir, "meltem-ventilation-strategy.js");
      expect(fs.existsSync(entryFile)).toBe(true);

      // Eager entry bundle + static chunk closure must stay strictly Lit-free and code-split all cards.
      const eagerFiles = collectStaticClosure(entryFile);
      const entrySource = fs.readFileSync(entryFile, "utf8");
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
        expect(eagerFiles.has(chunkPath), `card chunk statically imported: ${chunkPath}`).toBe(
          false,
        );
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

      // Concurrent --check runs do not collide on staged temp directories
      const [checkA, checkB] = await Promise.all([
        runBuild({ check: true, targetOutdir: targetDir }),
        runBuild({ check: true, targetOutdir: targetDir }),
      ]);
      expect(checkA).toBe(true);
      expect(checkB).toBe(true);

      // Mutating a file or adding an extra file causes --check to fail without modifying targetDir
      const extraFile = path.join(targetDir, "chunks", "stale-extra.js");
      fs.writeFileSync(extraFile, "// stale\n", "utf8");
      const origEntry = fs.readFileSync(entryFile);
      fs.writeFileSync(entryFile, `${origEntry.toString("utf8")}\n// mutated\n`, "utf8");

      expect(await runBuild({ check: true, targetOutdir: targetDir })).toBe(false);
      expect(fs.existsSync(extraFile)).toBe(true);

      // compareDirectories reports missing/extra/changed accurately (including symlinks & non-dirs)
      const dirA = path.join(tmpRoot, "a");
      const dirB = path.join(tmpRoot, "b");
      fs.mkdirSync(dirA, { recursive: true });
      fs.mkdirSync(dirB, { recursive: true });
      fs.writeFileSync(path.join(dirA, "same.js"), "1");
      fs.writeFileSync(path.join(dirB, "same.js"), "1");
      fs.writeFileSync(path.join(dirA, "only-a.js"), "a");
      fs.writeFileSync(path.join(dirB, "only-b.js"), "b");
      fs.writeFileSync(path.join(dirA, "diff.js"), "x");
      fs.writeFileSync(path.join(dirB, "diff.js"), "y");
      fs.writeFileSync(path.join(dirA, "as-link.js"), "real");
      fs.symlinkSync("nonexistent-target", path.join(dirB, "as-link.js"));
      fs.symlinkSync("nonexistent-target", path.join(dirB, "stray-link.js"));
      const diff = compareDirectories(dirA, dirB);
      expect(diff.equal).toBe(false);
      expect(diff.missing).toEqual(["only-a.js"]);
      expect(diff.extra).toEqual(["only-b.js", "stray-link.js"]);
      expect(diff.changed).toEqual(["as-link.js", "diff.js"]);

      // Non-directory actual path reports expected files as missing instead of throwing ENOTDIR
      const plainFile = path.join(tmpRoot, "not-a-dir");
      fs.writeFileSync(plainFile, "x", "utf8");
      const fileDiff = compareDirectories(dirA, plainFile);
      expect(fileDiff.equal).toBe(false);
      expect(fileDiff.missing).toEqual(["as-link.js", "diff.js", "only-a.js", "same.js"]);

      // Subsequent atomic build wipes stale extra files and restores clean check
      expect(await runBuild({ check: false, targetOutdir: targetDir })).toBe(true);
      expect(fs.existsSync(extraFile)).toBe(false);
      expect(await runBuild({ check: true, targetOutdir: targetDir })).toBe(true);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });

  it("CLI supports --help, symlinked paths, and rejects unknown flags without mutating output", () => {
    const helpRes = spawnSync(process.execPath, [BUILD_SCRIPT, "--help"], { encoding: "utf8" });
    expect(helpRes.status).toBe(0);
    expect(helpRes.stdout).toContain("Usage: node frontend/build.mjs");

    // Invoking build.mjs through a symlink must still trigger direct CLI execution
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "mv-build-cli-"));
    try {
      const linkPath = path.join(tmpDir, "build-link.mjs");
      fs.symlinkSync(BUILD_SCRIPT, linkPath);
      const linkRes = spawnSync(process.execPath, [linkPath, "-h"], { encoding: "utf8" });
      expect(linkRes.status).toBe(0);
      expect(linkRes.stdout).toContain("Usage: node frontend/build.mjs");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }

    const badRes = spawnSync(process.execPath, [BUILD_SCRIPT, "--chek"], { encoding: "utf8" });
    expect(badRes.status).toBe(1);
    expect(badRes.stderr).toContain("Unknown argument(s): --chek");
  });
});
