import { layout, live, key, H, W, HUB_HEIGHT } from "./graph.js";

export const storageKey = "fleet.canvas.v1";
export const newBoard = () => ({
  projects: false,
  pins: {},
  positions: {},
  grouped: {},
  frames: {},
  collapsed: {},
  tiles: {},
});
export function kept(state) {
  const ids = new Set(Object.keys(state.pins));
  for (const tile of Object.values(state.tiles))
    if (tile.owner) ids.add(tile.owner);
  // A native agent's detail projection belongs to the parent thread.
  for (const id of ids) {
    const [env, ref] = JSON.parse(id);
    if (Array.isArray(ref)) ids.add(key(env, ref[0]));
  }
  return ids;
}
export function geometry({ x, y, w, h }, origin = { x: 0, y: 0 }) {
  return { x: x - origin.x, y: y - origin.y, w, h };
}
const overlaps = (a, b) =>
  a.x < b.x + b.w + 12 &&
  b.x < a.x + a.w + 12 &&
  a.y < b.y + b.h + 12 &&
  b.y < a.y + a.h + 12;
function clearBelow(box, used) {
  let other;
  while ((other = used.find((b) => overlaps(box, b))))
    box.y = other.y + other.h + 20;
}
export function bounds(items) {
  if (!items.length) return { left: 0, top: 0, width: 1, height: 1 };
  const left = Math.min(...items.map((b) => b.x)),
    top = Math.min(...items.map((b) => b.y));
  return {
    left,
    top,
    width: Math.max(...items.map((b) => b.x + b.w)) - left,
    height: Math.max(...items.map((b) => b.y + b.h)) - top,
  };
}
const sizes = {
  note: [300, 232],
  git: [350, 244],
  terminal: [424, 280],
  preview: [510, 370],
  browser: [540, 370],
  device: [300, 510],
};
export function newTile(type, owner, surface, center) {
  const [w, h] = sizes[type];
  const box = {
    x: owner ? owner.x + owner.w + 34 : center.x - w / 2,
    y: owner ? owner.y : center.y - h / 2,
    w,
    h,
  };
  const used = [...surface.cards, ...surface.tiles, ...surface.hubs];
  const options = owner
    ? [
        box,
        { ...box, x: owner.x, y: owner.y + owner.h + 32 },
        { ...box, x: owner.x - w - 34 },
        { ...box, x: owner.x, y: owner.y - h - 32 },
      ]
    : [box];
  // Automatic cards can make room below. Don't push a panel past an
  // entire column of agents when all four adjacent slots are occupied.
  const fixed = [
    ...surface.tiles,
    ...surface.hubs,
    ...surface.cards.filter((n) => n.fixed),
  ];
  const target =
    options.find((b) => !used.some((a) => overlaps(a, b))) ||
    options.find((b) => !fixed.some((a) => overlaps(a, b))) ||
    box;
  if (owner) clearBelow(target, fixed);
  else while (used.some((a) => overlaps(a, target))) target.x += w + 20;
  return {
    id: crypto.randomUUID(),
    type,
    owner: owner?.id,
    ...geometry(target, owner),
  };
}
function edge(a, b, active, remote = false) {
  const ax = a.x + a.w / 2,
    bx = b.x + b.w / 2,
    ay = a.y + a.h / 2,
    by = b.y + b.h / 2;
  const dx = Math.sign(bx - ax),
    dy = Math.sign(by - ay);
  const midX = (ax + (dx * a.w) / 2 + bx - (dx * b.w) / 2) / 2,
    midY = (ay + (dy * a.h) / 2 + by - (dy * b.h) / 2) / 2;
  return {
    color: a.color,
    active,
    remote,
    d:
      Math.abs(ay - by) >= (a.h + b.h) / 2
        ? `M${ax} ${ay + (dy * a.h) / 2} C${ax} ${midY} ${bx} ${midY} ${bx} ${by - (dy * b.h) / 2}`
        : `M${ax + (dx * a.w) / 2} ${ay} C${midX} ${ay} ${midX} ${by} ${bx - (dx * b.w) / 2} ${by}`,
  };
}

// Attached panels use offsets from the thread. Project layouts use coordinates
// local to their frame, so switching views never overwrites a freeform layout.
export function arrange(graph, state, allNodes, query = "") {
  const base = layout(graph),
    cards = [],
    frames = [],
    tiles = [],
    paths = [];
  const hubs = state.projects
    ? []
    : base.hubs.map((g) => ({ ...g, x: g.x - 147, w: 294, h: HUB_HEIGHT }));
  const positions = state.projects ? state.grouped : state.positions;
  const children = new Map();
  for (const tile of Object.values(state.tiles)) {
    if (!tile.owner || !allNodes.has(tile.owner)) {
      if (
        tile.type === "note" &&
        (!query || tile.text?.toLowerCase().includes(query.toLowerCase()))
      )
        tiles.push({ ...tile, color: 3, ...(tile.owner ? tile.last : null) });
    } else {
      if (!children.has(tile.owner)) children.set(tile.owner, []);
      children.get(tile.owner).push(tile);
    }
  }
  const groups = new Map();
  for (const n of base.cards) {
    const id = state.projects ? n.projectKey : "";
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(n);
  }
  let changed = false;
  // Lay out automatic frames around manual frames and standalone notes.
  const taken = [...tiles];
  const order = [...groups].sort(
    ([a], [b]) => Number(!!state.frames[b]) - Number(!!state.frames[a]),
  );
  const wrap = Math.max(1140, Math.sqrt(base.cards.length) * 400);
  let left = 0,
    top = 0,
    bottom = 0;
  for (const [id, nodes] of order) {
    const color =
      [...id].reduce((i, c) => (31 * i + c.charCodeAt(0)) >>> 0, 0) % 4;
    const folded = state.projects && state.collapsed[id] && !query;
    const members = [],
      extras = [];
    const occupied = state.projects ? [] : [...tiles, ...hubs];
    const cols = Math.min(4, Math.ceil(Math.sqrt(nodes.length / 1.6)));
    function place(n, i, saved) {
      if (state.projects) {
        n.x = (i % cols) * (W + 24);
        n.y = Math.floor(i / cols) * (H + 24);
        n.w = W;
        n.color = color;
      }
      n.h = H;
      if (saved) {
        if (
          n.x !== saved.x ||
          n.y !== saved.y ||
          n.w !== saved.w ||
          n.h !== saved.h
        )
          changed = true;
        Object.assign(n, saved);
        n.fixed = true;
      }
      const panels = (children.get(n.id) || []).map((t) => ({
        ...t,
        x: n.x + t.x,
        y: n.y + t.y,
        color: n.color,
      }));
      if (
        !saved &&
        occupied.length &&
        (state.projects || changed || tiles.length || children.size)
      ) {
        const initial = n.y;
        clearBelow(n, occupied);
        if (initial !== n.y) {
          changed = true;
          for (const t of panels) t.y += n.y - initial;
        }
      }
      occupied.push(n, ...panels);
      members.push(n);
      extras.push(...panels);
    }
    if (!folded) {
      nodes.forEach((n, i) => {
        if (positions[n.id]) place(n, i, positions[n.id]);
      });
      nodes.forEach((n, i) => {
        if (!positions[n.id]) place(n, i);
      });
    }
    if (state.projects) {
      const area = bounds([...members, ...extras]);
      const w = Math.max(348, area.width + 44);
      const h = folded ? 54 : area.height + 86;
      let origin = state.frames[id];
      if (!origin) {
        if (left && left + w > wrap) {
          left = 0;
          top = bottom + 38;
        }
        const slot = { x: left, y: top, w, h };
        clearBelow(slot, taken);
        origin = { x: slot.x + 22 - area.left, y: slot.y + 64 - area.top };
        left = slot.x + w + 38;
        bottom = Math.max(bottom, slot.y + h);
      }
      const frame = {
        id,
        name: nodes[0].project || "Scratch",
        host: nodes[0].host,
        count: nodes.length,
        color,
        folded,
        origin,
        x: origin.x + area.left - 22,
        y: origin.y + area.top - 64,
        w,
        h,
      };
      for (const b of [...members, ...extras]) {
        b.x += origin.x;
        b.y += origin.y;
      }
      taken.push(frame);
      frames.push(frame);
    }
    cards.push(...members);
    tiles.push(...extras);
  }
  const index = new Map(cards.map((n) => [n.id, n]));
  const hosts = new Map(hubs.map((h) => [h.id, h]));
  if (!state.projects && !changed) paths.push(...base.paths);
  else
    for (const n of cards) {
      const parent = index.get(n.parent) || hosts.get(n.env);
      if (parent && parent !== n) {
        n.topPort = parent.y + parent.h <= n.y;
        paths.push(
          edge(parent, n, live(n.state), !!parent.env && parent.env !== n.env),
        );
      }
    }
  for (const t of tiles) {
    const owner = index.get(t.owner);
    if (owner) paths.push(edge(owner, t, true));
  }
  return {
    cards,
    hubs,
    frames,
    tiles,
    paths,
    ...bounds([...cards, ...hubs, ...frames, ...tiles]),
  };
}
