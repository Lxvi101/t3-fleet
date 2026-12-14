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
  const graph = filterGraph(data, "home", "Nested");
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
  const result = layout(filterGraph(data, "home", "", now, "B"));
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
      settledAt: new Date(now - 2 * 86400000).toISOString(),
      updatedAt: new Date(now - 2 * 86400000).toISOString(),
    },
    { id: "waiting", s: "approval" },
  ]);
  assert.equal(filterGraph(d, "home", "", now).matches, 1);
  assert.equal(filterGraph(d, "7d", "Example", now).matches, 2);
  assert.equal(filterGraph(d, "7d", "", now, "C").matches, 0);
  assert.equal(
    filterGraph(d, "home", "", now).visible.get(key("A", "waiting")).state,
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
  const { cards, paths } = layout(filterGraph(load(rows), "home", ""));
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
test("finished threads with news stay in Live until read, as in T3's sidebar", () => {
  const at = (m) => new Date(now - m * 60000).toISOString();
  const d = load([
    // Finished after the last visit: news.
    { id: "new", s: "ready", lastVisitedAt: at(30), latestRun: { status: "completed", completedAt: at(5) } },
    // Read after it finished.
    { id: "read", s: "ready", settledAt: at(1), lastVisitedAt: at(1), latestRun: { status: "completed", completedAt: at(5) } },
    // Failed since the last visit.
    { id: "failed", s: "failed", lastVisitedAt: at(30), latestRun: { status: "failed", completedAt: at(5) } },
    // Stopped by hand, or never opened: no news, like T3.
    { id: "stopped", s: "ready", settledAt: at(1), lastVisitedAt: at(30), latestRun: { status: "interrupted", completedAt: at(5) } },
    { id: "unseen", s: "ready", settledAt: at(1), latestRun: { status: "completed", completedAt: at(5) } },
    // A settled thread's news stays in T3's settled list, off the canvas.
    // Snoozed ones wait.
    { id: "settled", s: "ready", settledAt: at(1), lastVisitedAt: at(30), latestRun: { status: "completed", completedAt: at(5) } },
    { id: "snoozed", s: "ready", snoozedUntil: new Date(now + 864e5).toISOString(), lastVisitedAt: at(30), latestRun: { status: "completed", completedAt: at(5) } },
    // Old news from last week still counts until it's read.
    { id: "old", s: "ready", updatedAt: at(9 * 1440), lastVisitedAt: at(9 * 1441), latestRun: { status: "completed", completedAt: at(9 * 1440) } },
  ]);
  const shown = [...filterGraph(d, "home", "", now).visible.keys()].map((k) => JSON.parse(k)[1]);
  assert.deepEqual(shown.sort(), ["failed", "new", "old"]);
  assert.equal(d.nodes.get(key("A", "settled")).unread, true, "still Done and unread where it shows");
  const n = d.nodes.get(key("A", "new"));
  assert.equal(n.unread, true);
  assert.equal(n.completed, Date.parse(at(5)));
  assert.equal(d.nodes.get(key("A", "read")).unread, false);
});
test("cards keep their slot when a thread asks a question or finishes with news", () => {
  const at = (m) => new Date(now - m * 60000).toISOString();
  const rows = ["one", "two", "three"].map((id, i) => ({ id, latestRun: { status: "running", startedAt: at(10 - i) } }));
  const slots = new Map();
  const ids = (g) => g.groups[0].roots.map((n) => JSON.parse(n.id)[1]);
  assert.deepEqual(ids(filterGraph(load(rows), "home", "", now, "", new Set(), slots)), ["one", "two", "three"]);
  // "one" finishes with news and "three" asks a question. Neither moves.
  rows[0] = { ...rows[0], s: "ready", lastVisitedAt: at(30), latestRun: { status: "completed", completedAt: at(1) } };
  rows[2] = { ...rows[2], s: "input", hasPendingUserInput: true };
  assert.deepEqual(ids(filterGraph(load(rows), "home", "", now, "", new Set(), slots)), ["one", "two", "three"]);
  // A newcomer joins after the cards already on the board.
  rows.push({ id: "four", s: "input", hasPendingUserInput: true });
  assert.deepEqual(ids(filterGraph(load(rows), "home", "", now, "", new Set(), slots)), ["one", "two", "three", "four"]);
  // Without remembered slots the status order applies: questions first.
  assert.deepEqual(ids(filterGraph(load(rows), "home", "", now)).slice(0, 2).sort(), ["four", "three"]);
});
test("every open thread is on the board until settled, and hidden ones wait with their subagents", () => {
  const at = (m) => new Date(now - m * 60000).toISOString();
  const d = load([
    { id: "open", s: "ready", updatedAt: at(9 * 1440), lastVisitedAt: at(1), latestRun: { status: "completed", completedAt: at(9 * 1440) } },
    { id: "settled", s: "ready", settledAt: at(1), lastVisitedAt: at(1), latestRun: { status: "completed", completedAt: at(5) } },
    { id: "tucked", s: "ready", lastVisitedAt: at(1), latestRun: { status: "completed", completedAt: at(5) } },
    { id: "child", lineage: { parentThreadId: "tucked" } },
    { id: "pinned", s: "ready", lastVisitedAt: at(1), latestRun: { status: "completed", completedAt: at(5) } },
  ]);
  const ids = (g) => [...g.visible.keys()].map((k) => JSON.parse(k)[1]).sort();
  const hidden = new Set([key("A", "tucked"), key("A", "pinned")]);
  assert.deepEqual(
    ids(filterGraph(d, "home", "", now, "", new Set([key("A", "pinned")]), new Map(), hidden)),
    ["open", "pinned"],
    "a running subagent of a hidden thread stays tucked away too",
  );
  assert.deepEqual(ids(filterGraph(d, "home", "", now)), ["child", "open", "pinned", "tucked"]);
});
test("subagents, side chats and workflow steps only come along while they're busy or have news", () => {
  const at = (m) => new Date(now - m * 60000).toISOString();
  const done = { s: "ready", lastVisitedAt: at(1), latestRun: { status: "completed", completedAt: at(5) } };
  const d = load([
    { id: "parent", ...done },
    { id: "step", ...done, lineage: { parentThreadId: "parent", workflowStep: true } },
    { id: "sub", ...done, lineage: { parentThreadId: "parent", relationshipToParent: "subagent" } },
    { id: "side", ...done, lineage: { parentThreadId: "parent", sideChat: true } },
    { id: "busy", lineage: { parentThreadId: "parent", workflowStep: true } },
  ]);
  const shown = [...filterGraph(d, "home", "", now).visible.keys()].map((k) => JSON.parse(k)[1]).sort();
  assert.deepEqual(shown, ["busy", "parent"]);
});
test("Live shows only what is running or waiting on you; Home keeps open threads", () => {
  const at = (m) => new Date(now - m * 60000).toISOString();
  const done = { s: "ready", lastVisitedAt: at(1), latestRun: { status: "completed", completedAt: at(5) } };
  const d = load([
    { id: "run" },
    { id: "ask", s: "input", hasPendingUserInput: true },
    { id: "open", ...done },
    { id: "news", s: "ready", lastVisitedAt: at(30), latestRun: { status: "completed", completedAt: at(5) } },
    { id: "pinned", ...done },
  ]);
  const ids = (g) => [...g.visible.keys()].map((k) => JSON.parse(k)[1]).sort();
  assert.deepEqual(ids(filterGraph(d, "live", "", now)), ["ask", "run"]);
  assert.deepEqual(ids(filterGraph(d, "home", "", now)), ["ask", "news", "open", "pinned", "run"]);
  // A card Fleet holds on screen (an open quick view) still shows.
  assert.deepEqual(ids(filterGraph(d, "live", "", now, "", new Set([key("A", "open")]))), ["ask", "open", "run"]);
});
test("a settled parent stays off the board; subagents still bring theirs", () => {
  const at = (m) => new Date(now - m * 60000).toISOString();
  const done = { s: "ready", lastVisitedAt: at(1), latestRun: { status: "completed", completedAt: at(5) } };
  const d = load([
    { id: "settled", ...done, settledAt: at(2) },
    { id: "child", ...done, lineage: { parentThreadId: "settled" } },
    { id: "owner", ...done, settledAt: at(2) },
    { id: "sub", lineage: { parentThreadId: "owner", relationshipToParent: "subagent" } },
  ]);
  const ids = (g) => [...g.visible.keys()].map((k) => JSON.parse(k)[1]).sort();
  assert.deepEqual(ids(filterGraph(d, "home", "", now)), ["child", "owner", "sub"]);
  assert.equal(filterGraph(d, "home", "", now).visible.get(key("A", "owner")).context, true);
  // Pinned, the settled parent shows and the child hangs off it again.
  assert.deepEqual(ids(filterGraph(d, "home", "", now, "", new Set([key("A", "settled")]))), ["child", "owner", "settled", "sub"]);
});
