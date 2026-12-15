export const key = (env, id) => JSON.stringify([env, id]);
const refKey = (ref) => ref && key(ref.environmentId, ref.threadId);
const time = (date) => Date.parse(date) || 0;
const clean = (value) =>
  String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
export const live = (s) =>
  ["Running", "Waiting", "Message", "Input", "Approval", "Limited"].includes(s);
const rank = (s) =>
  ["Input", "Approval", "Limited"].includes(s)
    ? 0
    : live(s)
      ? 1
      : s === "Failed"
        ? 2
        : 3;

function state(t, status) {
  const special = {
    approval: "Approval",
    input: "Input",
    request: "Message",
    limited: "Limited",
    preparing: "Running",
    working: "Running",
    waiting: "Waiting",
    failed: "Failed",
  };
  if (special[status]) return special[status];
  return (
    {
      failed: "Failed",
      cancelled: "Stopped",
      interrupted: "Stopped",
      rolled_back: "Stopped",
      running: "Running",
      queued: "Running",
      waiting: "Waiting",
    }[t.latestRun?.status] || (t.latestRun ? "Done" : "Idle")
  );
}
// T3's own rule for an open thread: not settled (by hand, after inactivity
// or after a merge) and not snoozed.
const isOpen = (t) =>
  t.settledAt == null &&
  t.settledOverride !== "settled" &&
  !snoozed(t);
const snoozed = (t) => Date.parse(t.snoozedUntil) > Date.now();
// T3's sidebar rule for "Completed" (unread): the latest run finished, or
// failed, after you last looked at the thread.
export function unread(t) {
  const run = t.latestRun,
    seen = Date.parse(t.lastVisitedAt);
  if (!run) return false;
  if (run.status === "failed") {
    if (!t.lastVisitedAt) return true;
    const at = Date.parse(run.completedAt ?? run.startedAt ?? run.requestedAt);
    return Number.isNaN(at) || Number.isNaN(seen) || at > seen;
  }
  if (!run.completedAt || ["interrupted", "cancelled"].includes(run.status))
    return false;
  const at = Date.parse(run.completedAt);
  if (Number.isNaN(at) || !t.lastVisitedAt) return false;
  return Number.isNaN(seen) || at > seen;
}
function describe(item) {
  if (!item) return "";
  const type = item.type;
  if (type === "command_execution") return "Running a command";
  if (type === "file_change")
    return "Editing " + (item.fileName?.split("/").pop() || "files");
  if (type === "reasoning") return "Thinking…";
  if (type === "dynamic_tool")
    return clean(item.toolName)?.replaceAll("_", " ");
  if (type === "web_search") return "Searching the web";
  if (type === "assistant_message") return clean(item.text);
  return "";
}

export function readGraph(api, projections = new Map()) {
  const { store, machines, projects, threads, status } = api;
  const hosts = store
    .get(machines.environmentsAtom)
    .filter((m) => m.isEnabled !== false)
    .map((m) => ({
      id: m.environmentId,
      name: m.environmentLabel,
      online: m.connectionState === "connected",
    }));
  const names = new Map(hosts.map((m) => [m.id, m.name]));
  const labels = new Map(
    store
      .get(projects.projectsAtom)
      .map((p) => [key(p.environmentId, p.id), p]),
  );
  const nodes = new Map();
  for (const t of store.get(threads.visibleThreadShellsAtom) ?? []) {
    const env = t.environmentId;
    if (t.archivedAt || t.deletedAt || !names.has(env)) continue;
    const id = key(env, t.id),
      ref = { environmentId: env, threadId: t.id };
    const projectKey = key(env, t.projectId);
    const project = labels.get(projectKey);
    const raw = t.source;
    const parent = t.lineage?.parentThreadId;
    const s = state(t, status(t));
    const details = projections.get(id);
    const latest = details?.visibleTurnItems?.at(-1)?.item;
    const activity = live(s) ? describe(latest) : "";
    nodes.set(id, {
      id,
      ref,
      env,
      // T3 lists a thread on its own unless it's a subagent, a side chat or
      // a workflow step, or it was handed off to another machine. Only
      // listed threads are on the board just for being open.
      listed:
        t.lineage?.relationshipToParent !== "subagent" &&
        t.lineage?.sideChat !== true &&
        t.lineage?.workflowStep !== true &&
        t.handoff?.state !== "departed",
      host: names.get(env),
      parent: parent ? key(env, parent) : refKey(t.delegatedFrom),
      title: clean(t.title) || "Untitled thread",
      project: project?.isScratch ? "" : project?.title || "",
      projectKey,
      cwd: t.worktreePath || project?.workspaceRoot,
      worktree: !!t.worktreePath && t.worktreePath !== project?.workspaceRoot,
      pr:
        t.linkedPullRequest || t.branchPullRequest || raw?.pullRequests?.at(-1),
      provider: t.modelSelection?.instanceId || t.providerInstanceId,
      model: clean(t.modelSelection?.model || t.providerInstanceId),
      branch: t.branch,
      state: s,
      attention: t.hasPendingApprovals
        ? "Approval requested"
        : t.hasPendingUserInput
          ? "Question awaiting your answer"
          : t.pendingSubagentRequest === "approval"
            ? "Subagent needs approval"
            : t.pendingSubagentRequest === "user_input"
              ? "Subagent has a question"
              : (t.pendingGuestMessageCount ?? 0) > 0
                ? "Guest message waiting"
                : null,
      updated: time(t.updatedAt),
      started: time(t.latestRun?.startedAt),
      // Finished since you last read it: what T3's sidebar labels "Done",
      // settled or not. Snoozed threads wait until they wake. Live threads
      // show their state.
      unread: !snoozed(t) && !live(s) && unread(t),
      completed:
        time(t.latestRun?.completedAt) ||
        time(t.latestRun?.startedAt) ||
        time(t.updatedAt),
      subCount: t.runningSubagentCount || 0,
      open: isOpen(t),
      run: t.latestRun?.runId,
      info:
        activity ||
        clean(
          raw?.lastError && s === "Failed"
            ? raw.lastError
            : raw?.latestVisibleMessage?.text,
        ),
    });
  }
  for (const [id, projection] of projections) {
    const root = nodes.get(id);
    if (!root || !projection) continue;
    const ids = new Map();
    for (const a of projection.subagents ?? []) {
      const child =
        refKey(a.remoteChild) ||
        (a.childThreadId && key(root.env, a.childThreadId));
      if (child && nodes.has(child)) {
        ids.set(a.id, child);
        if (child !== id) nodes.get(child).parent ||= id;
      } else ids.set(a.id, key(root.env, [root.ref.threadId, a.id]));
    }
    for (const a of projection.subagents ?? []) {
      const aid = ids.get(a.id);
      if (nodes.has(aid) || (a.runId && root.run && a.runId !== root.run))
        continue;
      const s =
        {
          running: "Running",
          pending: "Running",
          waiting: "Waiting",
          completed: "Done",
          failed: "Failed",
          idle: "Idle",
        }[a.status] || "Stopped";
      nodes.set(aid, {
        ...root,
        id: aid,
        parent: ids.get(a.parentNodeId) || id,
        native: true,
        listed: false,
        attention: null,
        unread: false,
        ownerNodeId: a.id,
        title: clean(a.title || a.workflow?.name || a.prompt) || "Subagent",
        info: clean(a.progress || a.result),
        state: live(s) && !live(root.state) ? "Idle" : s,
        updated: time(a.updatedAt) || root.updated,
        started: time(a.startedAt),
        model: clean(a.model || a.modelSelection?.model || root.model),
        subCount: 0,
      });
    }
  }
  return { hosts, nodes };
}

// Every open (unsettled) thread is on the board, plus anything running or
// with news. `hidden` threads, and their subagents, wait in the shelf
// instead. Pinned threads always show.
// `order` remembers the slot each card and machine got when it first came
// on the board. Later changes (a question, a finished run, a bell) never
// reshuffle the board: only new arrivals use the status order, after them.
export function filterGraph(
  { hosts, nodes },
  scope,
  query,
  now = Date.now(),
  machine = "",
  pins = new Set(),
  order = new Map(),
  hidden = new Set(),
) {
  const keep = new Set(),
    matches = new Set();
  const q = query.trim().toLowerCase();
  // Home: open threads, anything running and news. Live: only what is
  // running or waiting on you. 7d: Home plus everything from the last week.
  const cutoff = now - 7 * 86400000;
  const tucked = (n) => {
    for (let p = n, i = 0; p && i < 64; p = nodes.get(p.parent), i++)
      if (hidden.has(p.id)) return true;
    return false;
  };
  for (const n of nodes.values()) {
    if (machine && n.env !== machine) continue;
    if (
      !pins.has(n.id) &&
      (tucked(n) ||
        (!live(n.state) &&
          (scope === "live" ||
            // News on a settled thread stays in T3's settled list.
            (!(n.unread && n.open) &&
              !(n.open && n.listed) &&
              (scope !== "7d" || n.updated < cutoff)))))
    )
      continue;
    if (
      q &&
      ![n.title, n.project, n.model, n.branch, n.host, n.info]
        .join(" ")
        .toLowerCase()
        .includes(q)
    )
      continue;
    matches.add(n.id);
    // Ancestors come along as context, so a thread shows where it came
    // from. A settled parent of a thread T3 lists on its own stays off the
    // board, as in T3's sidebar: the child then hangs off its machine.
    // Subagents, side chats and workflow steps keep their parent.
    for (
      let child = n, p = n;
      p && !keep.has(p.id);
      child = p, p = nodes.get(p.parent)
    ) {
      if (p !== n && child.listed && !p.open && !live(p.state) && !pins.has(p.id))
        break;
      keep.add(p.id);
    }
  }
  const visible = new Map(
    [...keep].map((id) => [
      id,
      { ...nodes.get(id), children: [], context: !matches.has(id) },
    ]),
  );
  const groups = hosts.map((h, i) => ({
    ...h,
    color: i % 4,
    roots: [],
    count: 0,
  }));
  const byEnv = new Map(groups.map((g) => [g.id, g]));
  const links = [];
  for (const n of visible.values()) {
    const host = byEnv.get(n.env);
    if (!n.context) host.count++;
    const parent = visible.get(n.parent);
    if (parent && parent.env !== n.env) links.push([parent, n]);
    if (parent && parent.env === n.env && parent !== n) {
      // Only accept a tree edge if it can't loop back via an existing ancestor.
      let p = parent;
      while (p && p !== n) p = p.ancestor;
      if (!p) {
        n.ancestor = parent;
        parent.children.push(n);
        continue;
      }
    }
    host.roots.push(n);
  }
  const byStatus = (a, b) =>
    rank(a.state) - rank(b.state) ||
    (live(a.state) ? a.started - b.started : b.updated - a.updated) ||
    a.id.localeCompare(b.id);
  const settle = (list, slot, fallback) => {
    list.sort(
      (a, b) =>
        (order.get(slot(a)) ?? Infinity) - (order.get(slot(b)) ?? Infinity) ||
        fallback(a, b),
    );
    for (const n of list) if (!order.has(slot(n))) order.set(slot(n), order.size);
  };
  const id = (n) => n.id;
  for (const g of groups) settle(g.roots, id, byStatus);
  // Subagents keep the order T3 lists them in when they first show up.
  for (const n of visible.values())
    if (n.children.length > 1) settle(n.children, id, () => 0);
  const shown = groups.filter((g) => g.roots.length);
  const busy = (g) => Number(g.roots.some((n) => live(n.state)));
  settle(shown, (g) => "host:" + g.id, (a, b) => busy(b) - busy(a));
  return { groups: shown, links, visible, matches: matches.size };
}

// Each column has a separate vertical bus. Nested children use the indent below their parent.
export const HUB_HEIGHT = 108;
export const W = 304,
  H = 184;
// Cards in `free` were placed by hand where they were dropped. They keep no
// slot in the automatic flow, so adding one never shifts the other cards.
export function layout(graph, free = new Set()) {
  const paths = [],
    cards = [],
    hubs = [];
  let x = 0,
    height = 0;
  const line = (d, g, active = false) =>
    paths.push({ d, color: g.color, active });
  const drop = (from, to, mid) =>
    "M" +
    from[0] +
    " " +
    from[1] +
    " C" +
    from[0] +
    " " +
    mid +
    " " +
    to[0] +
    " " +
    mid +
    " " +
    to[0] +
    " " +
    to[1];
  for (const g of graph.groups) {
    const roots = g.roots.filter((n) => !free.has(n.id));
    const count = roots.length;
    const fan = count <= 3 && (graph.groups.length === 1 || count === 1);
    const cols = fan
      ? count
      : count <= 3
        ? 1
        : Math.min(5, Math.ceil(Math.sqrt(count / 1.65)));
    const width = cols * (W + 56) - (fan ? 56 : 28);
    const cx = x + width / 2;
    hubs.push({ ...g, x: cx, y: 0 });
    const rows = Array(cols).fill(HUB_HEIGHT + (fan ? 82 : 52)),
      lastJoint = Array(cols).fill(HUB_HEIGHT + 51);
    const place = (n, left, top, depth) => {
      Object.assign(n, { x: left, y: top, w: W - depth * 22, color: g.color });
      cards.push(n);
      let bottom = top + H;
      for (const child of n.children) {
        const y = bottom + 16;
        const indent = depth < 5 ? 22 : 0;
        const spine = left + indent - 11;
        line(
          "M" +
            (indent ? spine : left + 10) +
            " " +
            (top + H) +
            " Q" +
            spine +
            " " +
            (top + H) +
            " " +
            spine +
            " " +
            (top + H + 8) +
            " V" +
            (y + H / 2 - 10) +
            " q0 10 10 10 h1",
          g,
          live(child.state),
        );
        bottom = place(child, left + indent, y, Math.min(depth + 1, 5));
      }
      return bottom;
    };
    for (const n of g.roots) if (free.has(n.id)) place(n, x, 0, 0);
    for (const n of roots) {
      const col = rows.indexOf(Math.min(...rows)),
        y = rows[col];
      const left = x + (fan ? 0 : 28) + col * (W + 56),
        bus = left - 24;
      const first = y === HUB_HEIGHT + 52;
      if (fan) {
        n.topPort = true;
        line(
          drop([cx, HUB_HEIGHT], [left + W / 2, y], HUB_HEIGHT + 41),
          g,
          live(n.state),
        );
      } else {
        if (first)
          line(
            drop([cx, HUB_HEIGHT], [bus, HUB_HEIGHT + 51], HUB_HEIGHT + 26),
            g,
          );
        line(
          "M" +
            bus +
            " " +
            lastJoint[col] +
            " V" +
            (y + H / 2 - 17) +
            " q0 17 17 17 h7",
          g,
          live(n.state),
        );
      }
      const bottom = place(n, left, y, 0);
      rows[col] = bottom + 24;
      lastJoint[col] = y + H / 2 - 17;
      height = Math.max(height, bottom);
    }
    if (!count) height = Math.max(height, 154);
    x += width + 72;
  }
  for (const [a, b] of graph.links) {
    const forward = a.x < b.x;
    const start = forward ? a.x + a.w : a.x,
      end = forward ? b.x : b.x + b.w;
    const mid = (start + end) / 2;
    paths.push({
      d:
        "M" +
        start +
        " " +
        (a.y + H / 2) +
        " C" +
        mid +
        " " +
        (a.y + H / 2) +
        " " +
        mid +
        " " +
        (b.y + H / 2) +
        " " +
        end +
        " " +
        (b.y + H / 2),
      remote: true,
      color: a.color,
    });
  }
  return {
    width: Math.max(1, x - 72),
    height: Math.max(1, height),
    cards,
    hubs,
    paths,
  };
}

// Project mode keeps the machine graph. Under each machine hub, threads are
// grouped into one frame per project. Frames are packed into rows that wrap,
// and a thread's subagents stay in their root's frame.
export const FRAME_PAD = 22,
  FRAME_HEAD = 64;
const hash = (id) =>
  [...id].reduce((i, c) => (31 * i + c.charCodeAt(0)) >>> 0, 0) % 4;
export function layoutProjects(graph, collapsed = {}, free = new Set()) {
  const hubs = [],
    frames = [],
    cards = [];
  let x = 0,
    height = 0;
  const count = (n) => 1 + n.children.reduce((s, c) => s + count(c), 0);
  const active = (n) => live(n.state) || n.children.some(active);
  for (const g of graph.groups) {
    const blocks = new Map();
    for (const n of g.roots) {
      if (!blocks.has(n.projectKey)) blocks.set(n.projectKey, []);
      blocks.get(n.projectKey).push(n);
    }
    const list = [...blocks].map(([id, roots]) => {
      // Threads without a real project (scratch) sit loose under the
      // machine, as in the normal view. Only real projects get a frame.
      const loose = !roots[0].project,
        pad = loose ? 0 : FRAME_PAD,
        head = loose ? 0 : FRAME_HEAD;
      const folded = !loose && !!collapsed[id],
        color = hash(id),
        members = [];
      const grid = roots.filter((n) => !free.has(n.id)).length;
      const cols = folded
        ? 1
        : grid <= 2
          ? Math.max(1, grid)
          : Math.min(3, Math.ceil(Math.sqrt(grid / 1.3)));
      const heights = Array(cols).fill(0);
      const place = (n, left, top, depth) => {
        Object.assign(n, {
          x: left,
          y: top,
          w: W - depth * 22,
          h: H,
          color: loose ? g.color : color,
          frame: loose ? null : id,
        });
        members.push(n);
        let bottom = top + H;
        for (const c of n.children)
          bottom = place(
            c,
            left + (depth < 5 ? 22 : 0),
            bottom + 16,
            Math.min(depth + 1, 5),
          );
        return bottom;
      };
      if (!folded)
        for (const n of roots) {
          if (free.has(n.id)) {
            place(n, 0, 0, 0);
            continue;
          }
          const col = heights.indexOf(Math.min(...heights));
          heights[col] = place(n, col * (W + 24), heights[col], 0) + 24;
        }
      const inner = folded ? 0 : Math.max(0, Math.max(...heights) - 24);
      // A frame dropped at a spot, or a loose block with only dropped cards,
      // sits where it was placed and keeps no slot in the rows.
      const placed =
        free.has(id) || (loose && roots.every((n) => free.has(n.id)));
      return {
        id,
        env: g.id,
        loose,
        placed,
        name: roots[0].project,
        host: g.name,
        color,
        folded,
        active: roots.some(active),
        count: roots.reduce((s, n) => s + count(n), 0),
        members,
        w: loose
          ? cols * (W + 24) - 24
          : Math.max(348, cols * (W + 24) - 24 + 2 * pad),
        h: folded ? 54 : inner + head + pad,
        pad,
        head,
      };
    });
    const wrap = Math.max(1100, ...list.map((b) => b.w));
    let rx = 0,
      ry = HUB_HEIGHT + 64,
      rowH = 0,
      width = 0;
    for (const b of list) {
      if (b.placed) {
        b.x = x;
        b.y = HUB_HEIGHT + 64;
        for (const n of b.members) {
          n.x += b.x + b.pad;
          n.y += b.y + b.head;
        }
        frames.push(b);
        cards.push(...b.members);
        continue;
      }
      if (rx && rx + b.w > wrap) {
        rx = 0;
        ry += rowH + 32;
        rowH = 0;
      }
      b.x = x + rx;
      b.y = ry;
      for (const n of b.members) {
        n.x += b.x + b.pad;
        n.y += b.y + b.head;
      }
      rx += b.w + 32;
      rowH = Math.max(rowH, b.h);
      width = Math.max(width, rx - 32);
      height = Math.max(height, ry + b.h);
      frames.push(b);
      cards.push(...b.members);
    }
    width = Math.max(width, 294);
    hubs.push({ ...g, x: x + width / 2, y: 0 });
    x += width + 96;
  }
  return {
    width: Math.max(1, x - 96),
    height: Math.max(1, height),
    hubs,
    frames,
    cards,
  };
}
