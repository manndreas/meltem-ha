import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { compareDirectories, minifyLitTemplates, runBuild } from "../build.mjs";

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
});

describe("build pipeline", () => {
  it("compareDirectories and runBuild support atomic writes and --check drift detection", async () => {
    const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mv-build-test-"));
    const targetDir = path.join(tmpRoot, "bundle");
    try {
      const built = await runBuild({ check: false, targetOutdir: targetDir });
      expect(built).toBe(true);
      expect(fs.existsSync(path.join(targetDir, "meltem-ventilation-strategy.js"))).toBe(true);

      // Clean check passes byte-for-byte
      expect(await runBuild({ check: true, targetOutdir: targetDir })).toBe(true);

      // Mutating a file or adding an extra file causes --check to fail without modifying targetDir
      const extraFile = path.join(targetDir, "chunks", "stale-extra.js");
      fs.writeFileSync(extraFile, "// stale\n", "utf8");
      const entryFile = path.join(targetDir, "meltem-ventilation-strategy.js");
      const origEntry = fs.readFileSync(entryFile);
      fs.writeFileSync(entryFile, `${origEntry.toString("utf8")}\n// mutated\n`, "utf8");

      expect(await runBuild({ check: true, targetOutdir: targetDir })).toBe(false);
      expect(fs.existsSync(extraFile)).toBe(true);

      // compareDirectories reports missing/extra/changed accurately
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
      const diff = compareDirectories(dirA, dirB);
      expect(diff.equal).toBe(false);
      expect(diff.missing).toEqual(["only-a.js"]);
      expect(diff.extra).toEqual(["only-b.js"]);
      expect(diff.changed).toEqual(["diff.js"]);

      // Subsequent atomic build wipes stale extra files and restores clean check
      expect(await runBuild({ check: false, targetOutdir: targetDir })).toBe(true);
      expect(fs.existsSync(extraFile)).toBe(false);
      expect(await runBuild({ check: true, targetOutdir: targetDir })).toBe(true);
    } finally {
      fs.rmSync(tmpRoot, { recursive: true, force: true });
    }
  });
});
