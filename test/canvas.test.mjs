import { test } from "node:test";
import assert from "node:assert/strict";
import { key, filterGraph } from "../graph.js";
import { newBoard, arrange, kept, geometry } from "../canvas.js";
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
test("manual geometry persists after completion, with negative bounds", () => {
  const s = newBoard();
  assert.equal(fixture(s).cards.length, 1);
  s.pins[id] = true;
  s.positions[id] = { x: -600, y: -150, w: 412, h: 260 };
  const v = fixture(s);
  assert.equal(v.left, -600);
  assert.equal(v.cards.length, 2);
  delete s.pins[id];
  assert.equal(fixture(s).cards.length, 1);
});
test("attached notes keep their thread but never move cards or add canvas tiles", () => {
  const s = newBoard();
  s.pins[id] = true;
  const before = fixture(s);
  delete s.pins[id];
  s.tiles.n = { id: "n", type: "note", owner: id, text: "remember" };
  const after = fixture(s);
  assert.equal(after.tiles.length, 0);
  assert.deepEqual(
    after.cards.map(({ id, x, y, w, h }) => [id, x, y, w, h]),
    before.cards.map(({ id, x, y, w, h }) => [id, x, y, w, h]),
  );
  // A note whose thread no longer exists stays where it was last placed.
  s.tiles.n.owner = key("a", "gone");
  s.tiles.n.last = { x: 40, y: 50 };
  const orphan = fixture(s).tiles;
  assert.equal(orphan.length, 1);
  assert.deepEqual([orphan[0].x, orphan[0].y], [40, 50]);
});
test("pinned panels follow their thread without moving any card", () => {
  const s = newBoard();
  s.pins[id] = true;
  const before = fixture(s);
  const n = before.cards.find((c) => c.id === id);
  delete s.pins[id];
  // Deliberately overlaps the other card.
  s.tiles.p = {
    id: "p",
    type: "device",
    owner: id,
    floating: true,
    x: 20,
    y: 30,
    w: 330,
    h: 600,
  };
  const after = fixture(s);
  assert.deepEqual(
    after.cards.map(({ id, x, y }) => [id, x, y]),
    before.cards.map(({ id, x, y }) => [id, x, y]),
  );
  assert.deepEqual([after.tiles[0].x, after.tiles[0].y], [n.x + 20, n.y + 30]);
});
test("project layout retains separate local coordinates and folds", () => {
  const s = newBoard();
  s.projects = true;
  s.pins[id] = true;
  const v = fixture(s),
    n = v.cards.find((n) => n.id === id);
  s.grouped[id] = geometry(n, v.frames.find((f) => f.id === "acme").origin);
  s.collapsed.acme = true;
  assert.equal(fixture(s).cards.length, 1);
  s.collapsed.acme = false;
  assert.equal(fixture(s).cards.length, 2);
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
        project: "Project " + i,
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

test("project mode keeps machine hubs and frames each machine's projects below it", () => {
  const s = newBoard();
  s.projects = true;
  const node = (env, id, project) => [
    key(env, id),
    {
      id: key(env, id),
      env,
      host: env,
      projectKey: key(env, project),
      project,
      title: id,
      state: "Running",
    },
  ];
  const nodes = new Map([
    node("a", "1", "web"),
    node("a", "2", "web"),
    node("a", "3", "api"),
    node("b", "4", "web"),
  ]);
  const v = arrange(
    filterGraph({ hosts: [{ id: "a" }, { id: "b" }], nodes }, "live", ""),
    s,
    nodes,
  );
  assert.equal(v.hubs.length, 2);
  assert.equal(v.frames.length, 3);
  for (const f of v.frames) {
    const hub = v.hubs.find((h) => h.id === f.env);
    assert.ok(f.y > hub.y + hub.h, "frame sits below its machine");
    for (const n of v.cards.filter((n) => n.frame === f.id))
      assert.ok(
        n.x > f.x && n.x + n.w < f.x + f.w && n.y > f.y && n.y + n.h < f.y + f.h,
      );
  }
  // Frames of one machine stay out of the other machine's column.
  const right = Math.max(
    ...v.frames.filter((f) => f.env === "a").map((f) => f.x + f.w),
  );
  assert.ok(v.frames.find((f) => f.env === "b").x > right);
  // A free terminal over the cards moves nothing.
  const before = v.cards.map((n) => [n.id, n.x, n.y]);
  s.tiles.t = { id: "t", type: "shell", x: v.cards[0].x, y: v.cards[0].y, w: 580, h: 360 };
  const after = arrange(
    filterGraph({ hosts: [{ id: "a" }, { id: "b" }], nodes }, "live", ""),
    s,
    nodes,
  );
  assert.deepEqual(after.cards.map((n) => [n.id, n.x, n.y]), before);
  assert.equal(after.tiles.length, 1);
});

test("scratch threads sit loose under their machine, without a frame", () => {
  const s = newBoard();
  s.projects = true;
  const nodes = new Map([
    [key("a", "1"), { id: key("a", "1"), env: "a", projectKey: key("a", "web"), project: "Web", title: "1", state: "Running" }],
    [key("a", "2"), { id: key("a", "2"), env: "a", projectKey: key("a", "s"), project: "", title: "2", state: "Running" }],
  ]);
  const v = arrange(filterGraph({ hosts: [{ id: "a" }], nodes }, "live", ""), s, nodes);
  assert.deepEqual(v.frames.map((f) => f.name), ["Web"]);
  const loose = v.cards.find((n) => n.title === "2"),
    framed = v.frames[0];
  assert.equal(loose.frame, null);
  assert.ok(
    loose.x + loose.w <= framed.x || loose.x >= framed.x + framed.w ||
      loose.y + loose.h <= framed.y || loose.y >= framed.y + framed.h,
    "loose card stays outside the project frame",
  );
  assert.equal(v.paths.length, 2, "one wire to the frame, one to the loose card");
});

test("project frames hug their cards and ignore spots saved in another frame", () => {
  const s = newBoard();
  s.projects = true;
  const id = key("a", "1");
  const nodes = new Map([[id, { id, env: "a", projectKey: key("a", "web"), project: "Web", title: "1", state: "Running" }]]);
  const view = () => arrange(filterGraph({ hosts: [{ id: "a" }], nodes }, "live", ""), s, nodes);
  const auto = view(),
    autoCard = auto.cards[0];
  // A spot without a frame record (or from another frame) is ignored.
  s.grouped[id] = { x: 22, y: 600, w: 304, h: 184 };
  assert.deepEqual([view().cards[0].x, view().cards[0].y], [autoCard.x, autoCard.y]);
  s.grouped[id] = { x: 22, y: 600, w: 304, h: 184, frame: key("a", "other") };
  assert.equal(view().cards[0].y, autoCard.y);
  // A spot saved in this frame is used, and the frame moves with the card
  // instead of stretching to leave empty space above it.
  s.grouped[id] = { x: 22, y: 600, w: 304, h: 184, frame: key("a", "web") };
  const v = view(),
    card = v.cards[0],
    frame = v.frames[0];
  assert.ok(card.y > autoCard.y + 400);
  assert.equal(frame.y, card.y - 64);
  assert.equal(frame.h, card.h + 64 + 22);
});
