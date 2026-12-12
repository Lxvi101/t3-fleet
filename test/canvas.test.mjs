import { test } from "node:test";
import assert from "node:assert/strict";
import { key, filterGraph } from "../graph.js";
import { newBoard, arrange, kept, newTile, geometry } from "../canvas.js";
import {
  previewURL,
  usageFor,
  activity,
  limits,
  gitContent,
} from "../panels.js";
const id = key("a", "b");
function fixture(state) {
  const nodes = new Map([
    [
      id,
      {
        id,
        env: "a",
        projectKey: "acme",
        project: "Acme",
        state: "Done",
        title: "A",
        updated: 0,
      },
    ],
    [
      key("a", "c"),
      {
        id: key("a", "c"),
        env: "a",
        projectKey: "next",
        state: "Running",
        title: "B",
      },
    ],
  ]);
  return arrange(
    filterGraph(
      { hosts: [{ id: "a" }], nodes },
      "live",
      "",
      Date.now(),
      "",
      kept(state),
    ),
    state,
    nodes,
  );
}
test("manual geometry and thread panels persist after completion, with negative bounds", () => {
  const s = newBoard();
  assert.equal(fixture(s).cards.length, 1);
  s.pins[id] = true;
  s.positions[id] = { x: -600, y: -150, w: 412, h: 260 };
  const v = fixture(s),
    n = v.cards.find((n) => n.id === id);
  assert.equal(v.left, -600);
  const t = newTile("terminal", n, v);
  s.tiles[t.id] = t;
  delete s.pins[id];
  s.positions[id].x += 101;
  const m = fixture(JSON.parse(JSON.stringify(s)));
  assert.equal(m.tiles[0].x, n.x + 101 + t.x);
  assert.equal(m.cards.length, 2);
  delete s.tiles[t.id];
  assert.equal(fixture(s).cards.length, 1);
});
test("project layout retains separate local coordinates and folds panels with owner", () => {
  const s = newBoard();
  s.projects = true;
  s.pins[id] = true;
  const v = fixture(s),
    n = v.cards.find((n) => n.id === id);
  s.grouped[id] = geometry(n, v.frames.find((f) => f.id === "acme").origin);
  const tile = newTile("note", n, v);
  s.tiles[tile.id] = tile;
  s.collapsed.acme = true;
  assert.equal(fixture(s).tiles.length, 0);
  s.collapsed.acme = false;
  assert.equal(fixture(s).tiles.length, 1);
  s.projects = false;
  assert.equal(fixture(s).frames.length, 0);
});
test("preview accepts only loopback, with no credentials, query or fragment", () => {
  for (const bad of [
    "file:///etc/hosts",
    "javascript:alert(1)",
    "https://localhost.example.com",
    "http://localhost@evil.com",
    "http://me@localhost",
    "localhost:3000/?secret=1",
    "localhost:3000/#abc",
    "https://example.com",
    "http://192.168.1.1",
  ])
    assert.equal(previewURL(bad), null);
  assert.equal(previewURL("localhost:5173/src"), "http://localhost:5173/src");
  assert.equal(previewURL("https://[::1]:8080/"), "https://[::1]:8080/");
});
test("usage belongs to the right provider thread and does not invent totals", () => {
  const p = {
    thread: { activeProviderThreadId: 1 },
    providerThreads: [
      { id: 1, contextUsage: { totalProcessedTokens: 123 } },
      { id: 2, ownerNodeId: "node" },
    ],
    providerTurns: [
      { providerThreadId: 1, tokenUsage: { usedTokens: 16 } },
      { providerThreadId: 2, tokenUsage: { usedTokens: 4 } },
    ],
  };
  assert.equal(usageFor(p, {}).totalProcessedTokens, 123);
  assert.equal(usageFor(p, {}).usedTokens, 16);
  const child = usageFor(p, { native: true, ownerNodeId: "node" });
  assert.equal(child.usedTokens, 4);
  assert.equal(child.totalProcessedTokens, undefined);
  assert.equal(usageFor(p, { native: true, ownerNodeId: "other" }), undefined);
  assert.match(
    limits({
      providers: [
        {
          driver: "a",
          usageLimits: { windows: [{ label: "Week", usedPercent: 36 }] },
        },
      ],
    }),
    /36% used/,
  );
});
test("read-only activity and Git files render untrusted names safely", () => {
  assert.match(
    activity({
      visibleTurnItems: [
        { item: { type: "command_execution", input: "pwd", output: "/app" } },
        { item: { type: "file_change", fileName: "test.js" } },
        { item: { type: "assistant_message", text: "Done" } },
      ],
    }),
    /pwd\n\/app[\s\S]*test.js[\s\S]*Done/,
  );
  assert.match(
    gitContent({}, { value: { workingTree: { files: [{ path: "<img>" }] } } }),
    /&lt;img&gt;/,
  );
});
test("automatic project frames wrap, avoid dragged frames and keep their cards inside", () => {
  const s = newBoard();
  s.projects = true;
  s.frames.p5 = { x: 22, y: 64 };
  const nodes = new Map(
    Array.from({ length: 8 }, (_, i) => [
      key("a", i),
      {
        id: key("a", i),
        env: "a",
        projectKey: "p" + i,
        title: "A",
        state: "Running",
      },
    ]),
  );
  const v = arrange(
    filterGraph({ hosts: [{ id: "a" }], nodes }, "live", ""),
    s,
    nodes,
  );
  assert.equal(v.frames.length, 8);
  assert.ok(v.width < 1600);
  for (const a of v.frames) {
    const b = v.cards.find((n) => n.projectKey === a.id);
    assert.ok(
      b.x > a.x && b.x + b.w < a.x + a.w && b.y > a.y && b.y + b.h < a.y + a.h,
    );
    for (const c of v.frames)
      if (c !== a)
        assert.ok(
          a.x >= c.x + c.w ||
            a.x + a.w <= c.x ||
            a.y >= c.y + c.h ||
            a.y + a.h <= c.y,
        );
  }
});
