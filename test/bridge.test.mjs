import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import bridge from "../bridge.cjs";

test("the imported subagents binding identifies the shared chunk", (t) => {
  const assets = fs.mkdtempSync(path.join(os.tmpdir(), "fleet-assets-"));
  t.after(() => fs.rmSync(assets, { recursive: true, force: true }));
  const deps = "get($a.quietThreadAtom(t))?.projection.subagents";
  fs.writeFileSync(path.join(assets, "other.js"), "get(b.quietThreadAtom(t))");
  const main = 'import{b}from"./other.js";';
  for (const chunk of ["collapsible-old.js", "PierreEntryIcon-new.js"]) {
    fs.writeFileSync(path.join(assets, chunk), deps);
    const js = main + `import{a}from"./${chunk}";`;
    assert.deepEqual(bridge.findSharedChunk(assets, js), { chunk, deps, detail: "$a" });
  }
  assert.throws(() => bridge.findSharedChunk(assets, main), /Check Fleet binding.*subagents/);
});
