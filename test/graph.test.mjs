import { test } from "node:test";
import assert from "node:assert/strict";
import { readGraph, layout, filterGraph, key, H } from "../graph.js";
const now = Date.now();
function load(rows, details = new Map()) {
  return readGraph(
    {
      store: { get: (x) => x },
      machines: {
        environmentsAtom: ["A", "B", "C"].map((environmentId) => ({
          environmentId,
          environmentLabel: environmentId,
          connectionState: "connected",
        })),
      },
      projects: {
        projectsAtom: [{ environmentId: "A", id: 1, title: "Example" }],
      },
      threads: {
        visibleThreadShellsAtom: rows.map((r) => ({
          environmentId: "A",
          projectId: 1,
          id: "root",
          title: "Root",
          updatedAt: new Date(now).toISOString(),
          latestRun: { status: "running", runId: "current" },
          ...r,
        })),
      },
      status: (t) => t.s || "working",
    },
    details,
  );
}
test("native siblings, nested agents and shell-backed children appear once", () => {
  const data = load(
    [{}, { id: "child", lineage: { parentThreadId: "root" } }],
    new Map([
      [
        key("A", "root"),
        {
          subagents: [
            { id: "one", childThreadId: "child" },
            {
              id: "two",
              title: "Nested",
              parentNodeId: "one",
              status: "running",
            },
            { id: "three", runId: "previous" },
          ],
        },
      ],
    ]),
  );
  const graph = filterGraph(data, "live", "Nested");
  assert.equal(graph.matches, 1);
  assert.equal(data.nodes.size, 3);
  assert.equal(graph.groups.length, 1);
  const result = layout(graph);
  assert.deepEqual(
    result.cards.map((n) => n.title),
    ["Root", "Root", "Nested"],
  );
  assert.equal(result.cards[2].ref.threadId, "root");
  assert.equal(result.cards[2].parent, key("A", "child"));
});
test("cross-machine delegation keeps distinct thread ids and a remote edge", () => {
  const data = load([
    { s: "ready", latestRun: { status: "completed" } },
    {
      environmentId: "B",
      delegatedFrom: { environmentId: "A", threadId: "root" },
    },
  ]);
  const result = layout(filterGraph(data, "live", "", now, "B"));
  assert.equal(result.hubs.length, 2);
  assert.equal(result.paths.filter((p) => p.remote).length, 1);
  assert.notEqual(result.cards[0].id, result.cards[1].id);
});
test("scope, search, hidden hosts and archived threads", () => {
  const d = load([
    { id: "archived", archivedAt: "yesterday" },
    {
      s: "ready",
      latestRun: { status: "completed" },
      updatedAt: new Date(now - 2 * 86400000).toISOString(),
    },
    { id: "waiting", s: "approval" },
  ]);
  assert.equal(filterGraph(d, "24h", "", now).matches, 1);
  assert.equal(filterGraph(d, "7d", "Example", now).matches, 2);
  assert.equal(filterGraph(d, "7d", "", now, "C").matches, 0);
  assert.equal(
    filterGraph(d, "live", "", now).visible.get(key("A", "waiting")).state,
    "Approval",
  );
});
test("layout has no overlaps, even with repeated ids on different machines and a cycle", () => {
  const rows = Array.from({ length: 96 }, (_, i) => ({
    id: String(i % 48),
    environmentId: i < 48 ? "A" : "B",
    lineage: {
      parentThreadId:
        i % 48 === 0 ? "1" : i % 3 === 0 ? null : String((i % 48) - 1),
    },
  }));
  const { cards, paths } = layout(filterGraph(load(rows), "live", ""));
  assert.equal(cards.length, 96);
  for (const [i, a] of cards.entries())
    for (const b of cards.slice(i + 1))
      assert.ok(
        Math.abs(a.y - b.y) >= H || a.x + a.w <= b.x || b.x + b.w <= a.x,
      );
  assert.ok(paths.every((p) => !p.d.includes("NaN")));
});

test("attention follows explicit questions and approvals and excludes mirrored native children", () => {
  const { nodes } = load(
    [
      { s: "approval", pendingSubagentRequest: "approval" },
      { id: "question", s: "input", hasPendingUserInput: true },
      { id: "limit", s: "limited" },
      { id: "guest", s: "request" },
      { id: "old", s: "input" },
    ],
    new Map([
      [key("A", "root"), { subagents: [{ id: "one", status: "running" }] }],
    ]),
  );
  assert.deepEqual(
    [...nodes.values()].filter((n) => n.attention).map((n) => n.ref.threadId),
    ["root", "question"],
  );
  assert.equal(nodes.get(key("A", "guest")).state, "Message");
});
