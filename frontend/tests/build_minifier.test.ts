import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "vitest";

import { compareDirectories, runBuild } from "../build.mjs";

test("compareDirectories and runBuild support atomic writes and --check drift detection", async () => {
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "mv-build-test-"));
  const targetDir = path.join(tmpRoot, "bundle");
  try {
    const built = await runBuild({ check: false, targetOutdir: targetDir });
    assert.equal(built, true);
    assert.ok(fs.existsSync(path.join(targetDir, "meltem-ventilation-strategy.js")));

    // Clean check passes byte-for-byte
    assert.equal(await runBuild({ check: true, targetOutdir: targetDir }), true);

    // Mutating a file or adding an extra file causes --check to fail without modifying targetDir
    const extraFile = path.join(targetDir, "chunks", "stale-extra.js");
    fs.writeFileSync(extraFile, "// stale\n", "utf8");
    const entryFile = path.join(targetDir, "meltem-ventilation-strategy.js");
    const origEntry = fs.readFileSync(entryFile);
    fs.writeFileSync(entryFile, `${origEntry.toString("utf8")}\n// mutated\n`, "utf8");

    assert.equal(await runBuild({ check: true, targetOutdir: targetDir }), false);
    assert.ok(fs.existsSync(extraFile));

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
    assert.equal(diff.equal, false);
    assert.deepEqual(diff.missing, ["only-a.js"]);
    assert.deepEqual(diff.extra, ["only-b.js"]);
    assert.deepEqual(diff.changed, ["diff.js"]);

    // Subsequent atomic build wipes stale extra files and restores clean check
    assert.equal(await runBuild({ check: false, targetOutdir: targetDir }), true);
    assert.equal(fs.existsSync(extraFile), false);
    assert.equal(await runBuild({ check: true, targetOutdir: targetDir }), true);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});
