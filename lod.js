// Canvas drawing for the board. Wires are always drawn here, under the
// cards. Cards are drawn here only when the DOM would be too slow: zoomed out
// over hundreds of them, or for a frame while a card scrolls into view before
// its element exists. Everything is drawn in board units, the same units the
// cards are placed in, so the canvas and the DOM always line up.

import { toLight } from "./theme.js";

export const tones = ["#8fb6ff", "#c0a3ff", "#62deba", "#f7b478"];
// Light or dark, following T3. In light, colours take their light-theme form
// from theme.js, as the stylesheet does.
let light = false;
export function setLight(on) {
  light = !!on;
}
const fg = (c) => (light ? toLight(c, "fg") : c),
  bg = (c) => (light ? toLight(c, "bg") : c);

// SVG path data in absolute segments, with bounds for culling. Fleet's wires
// use M, L, H, V, C, Q and Z, absolute and relative. Anything else returns
// null and is drawn from the path string instead, never culled.
const MOVE = 0,
  LINE = 1,
  CUBIC = 2,
  QUAD = 3,
  CLOSE = 4;
const arity = { m: 2, l: 2, h: 1, v: 1, c: 6, q: 4, z: 0 };
export function parsePath(d) {
  const tokens = String(d).match(
    /[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g,
  );
  if (!tokens) return null;
  const ops = [];
  let cx = 0,
    cy = 0,
    sx = 0,
    sy = 0,
    l = Infinity,
    t = Infinity,
    r = -Infinity,
    b = -Infinity,
    cmd = null,
    i = 0;
  const see = (x, y) => {
    if (x < l) l = x;
    if (x > r) r = x;
    if (y < t) t = y;
    if (y > b) b = y;
  };
  while (i < tokens.length) {
    if (/[a-zA-Z]/.test(tokens[i])) cmd = tokens[i++];
    else if (!cmd) return null;
    const lower = cmd.toLowerCase();
    if (!(lower in arity)) return null;
    const n = arity[lower],
      rel = cmd !== cmd.toUpperCase(),
      args = [];
    for (let k = 0; k < n; k++) {
      const v = Number(tokens[i++]);
      if (!Number.isFinite(v)) return null;
      args.push(v);
    }
    const px = rel ? cx : 0,
      py = rel ? cy : 0;
    if (lower === "m") {
      cx = px + args[0];
      cy = py + args[1];
      sx = cx;
      sy = cy;
      ops.push(MOVE, cx, cy);
      see(cx, cy);
      // Further pairs after a move are lines.
      cmd = rel ? "l" : "L";
    } else if (lower === "l") {
      cx = px + args[0];
      cy = py + args[1];
      ops.push(LINE, cx, cy);
      see(cx, cy);
    } else if (lower === "h") {
      cx = (rel ? cx : 0) + args[0];
      ops.push(LINE, cx, cy);
      see(cx, cy);
    } else if (lower === "v") {
      cy = (rel ? cy : 0) + args[0];
      ops.push(LINE, cx, cy);
      see(cx, cy);
    } else if (lower === "c") {
      const p = [
        px + args[0],
        py + args[1],
        px + args[2],
        py + args[3],
        px + args[4],
        py + args[5],
      ];
      ops.push(CUBIC, ...p);
      see(p[0], p[1]);
      see(p[2], p[3]);
      see(p[4], p[5]);
      cx = p[4];
      cy = p[5];
    } else if (lower === "q") {
      const p = [px + args[0], py + args[1], px + args[2], py + args[3]];
      ops.push(QUAD, ...p);
      see(p[0], p[1]);
      see(p[2], p[3]);
      cx = p[2];
      cy = p[3];
    } else {
      ops.push(CLOSE);
      cx = sx;
      cy = sy;
    }
    if (lower === "z") cmd = null;
  }
  if (!ops.length || ops[0] !== MOVE) return null;
  return { ops, l, t, r, b };
}
function trace(ctx, ops) {
  for (let i = 0; i < ops.length; ) {
    const op = ops[i++];
    if (op === MOVE) ctx.moveTo(ops[i++], ops[i++]);
    else if (op === LINE) ctx.lineTo(ops[i++], ops[i++]);
    else if (op === CUBIC)
      ctx.bezierCurveTo(
        ops[i++],
        ops[i++],
        ops[i++],
        ops[i++],
        ops[i++],
        ops[i++],
      );
    else if (op === QUAD)
      ctx.quadraticCurveTo(ops[i++], ops[i++], ops[i++], ops[i++]);
    else ctx.closePath();
  }
}

// Parsed wires are kept between frames and renders, keyed by their path.
const parsed = new Map();
function shape(d) {
  let s = parsed.get(d);
  if (s === undefined) {
    if (parsed.size > 50000) parsed.clear();
    const p = parsePath(d);
    s = p || { path: typeof Path2D === "function" ? new Path2D(d) : null };
    parsed.set(d, s);
  }
  return s;
}
const meets = (b, v, pad = 0) =>
  b.l - pad < v.r && b.r + pad > v.l && b.t - pad < v.b && b.b + pad > v.t;

// The SVG look: 1.55 units wide, round caps, the wire's tone at 32% (62%
// while live) and remote links as orange dashes. Each wire is its own stroke,
// so where two meet they overlap exactly as separate SVG paths do.
export function drawWires(ctx, paths, view) {
  ctx.lineCap = "round";
  ctx.lineJoin = "miter";
  ctx.lineWidth = 1.55;
  let style = "",
    alpha = -1,
    dashed = false;
  ctx.setLineDash([]);
  for (const p of paths) {
    const remote = !!p.remote;
    const tone = fg(remote ? "#ff9c6e" : tones[p.color]);
    // An unknown tone leaves var(--tone) unset, which strokes nothing.
    if (!tone) continue;
    const s = shape(p.d);
    if (s.ops && !meets(s, view, 2)) continue;
    const a = remote ? 0.85 : p.active ? 0.62 : 0.32;
    if (style !== tone) ctx.strokeStyle = style = tone;
    if (alpha !== a) ctx.globalAlpha = alpha = a;
    if (dashed !== remote) {
      ctx.setLineDash(remote ? [4, 6] : []);
      dashed = remote;
    }
    if (s.ops) {
      ctx.beginPath();
      trace(ctx, s.ops);
      ctx.stroke();
    } else if (s.path) ctx.stroke(s.path);
  }
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
}

// Card colours, as in fleet.css. A question or approval is blue.
const asks = (s) => s === "Approval" || s === "Input";
const stateColor = (s) =>
  fg(
  s === "Running"
    ? "#ff9974"
    : asks(s)
      ? "#8fb8ff"
      : ["Limited", "Waiting"].includes(s)
      ? "#f4ce79"
      : s === "Failed"
        ? "#ff8284"
        : s === "Done"
          ? "#8dceaa"
          : "#a2a5a1",
  );
const edgeColor = (s) =>
  bg(
  s === "Running"
    ? "#ff915549"
    : asks(s)
      ? "#8fb8ffa0"
      : ["Limited", "Waiting"].includes(s)
      ? "#ffd35b60"
      : s === "Failed"
        ? "#f5757560"
        : "#ffffff20",
  );
const font = (weight, size, family = SANS) => `${weight} ${size}px ${family}`;
const SANS = '-apple-system, BlinkMacSystemFont, "Inter", sans-serif';
const MONO = "ui-monospace, monospace";

// Line breaks depend only on the text, font and width, never on the zoom, so
// they are measured once.
const wrapped = new Map();
function lines(ctx, text, width, max) {
  const id =
    ctx.font + "|" + ctx.letterSpacing + "|" + width + "|" + max + "|" + text;
  let out = wrapped.get(id);
  if (out) return out;
  if (wrapped.size > 20000) wrapped.clear();
  out = [];
  const words = String(text).split(/\s+/).filter(Boolean);
  let line = "";
  const fits = (s) => ctx.measureText(s).width <= width;
  for (let w = 0; w < words.length; w++) {
    let word = words[w];
    const next = line ? line + " " + word : word;
    if (fits(next)) {
      line = next;
      continue;
    }
    if (line) {
      out.push(line);
      line = "";
      if (out.length === max) break;
    }
    // A word wider than the card breaks anywhere, as overflow-wrap does.
    while (!fits(word) && word.length > 1) {
      let k = word.length - 1;
      while (k > 1 && !fits(word.slice(0, k))) k--;
      out.push(word.slice(0, k));
      word = word.slice(k);
      if (out.length === max) break;
    }
    if (out.length === max) {
      line = "";
      break;
    }
    line = word;
  }
  if (line && out.length < max) out.push(line);
  const used = out.join(" ").replace(/\s+/g, "").length;
  if (out.length && used < String(text).replace(/\s+/g, "").length) {
    // Clamped: end the last line with an ellipsis.
    let last = out[out.length - 1];
    while (last && !fits(last + "…")) last = last.slice(0, -1).trimEnd();
    out[out.length - 1] = last + "…";
  }
  wrapped.set(id, out);
  return out;
}
// One line cut with an ellipsis, as text-overflow: ellipsis does.
function ellipsis(ctx, text, width) {
  const str = String(text ?? ""),
    id = "…|" + ctx.font + "|" + ctx.letterSpacing + "|" + width + "|" + str;
  let out = wrapped.get(id);
  if (out !== undefined) return out;
  if (wrapped.size > 20000) wrapped.clear();
  out = str;
  if (ctx.measureText(str).width > width) {
    let lo = 0,
      hi = str.length;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (ctx.measureText(str.slice(0, mid) + "…").width <= width) lo = mid;
      else hi = mid - 1;
    }
    out = str.slice(0, lo).trimEnd() + "…";
  }
  wrapped.set(id, out);
  return out;
}

let bell = null;
const bellPath = () =>
  (bell ||= new Path2D(
    "M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0",
  ));

// One card, in board units. `look` holds what the card shows: state, time,
// title, info, project and model, and whether it is unread or context only.
function drawCard(ctx, n, look, z, overview) {
  const { x, y, w, h } = n,
    px = w * z;
  ctx.globalAlpha = look.context ? 0.76 : 1;
  ctx.beginPath();
  ctx.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, 16);
  // Tinted blue even as a far-out block, so a waiting question stands out.
  ctx.fillStyle = bg(asks(look.state) ? "#1f2736" : "#212221");
  ctx.fill();
  // Below a few pixels a card is a coloured block: borders and text would
  // be sub-pixel noise.
  if (px < 14) {
    ctx.globalAlpha = 1;
    return;
  }
  ctx.lineWidth = 1;
  ctx.strokeStyle = look.unread
    ? look.state === "Failed"
      ? fg("#ff8284aa")
      : fg("#6fd39c90")
    : edgeColor(look.state);
  ctx.stroke();
  // The port dot on the left edge, or on top under a fanned-out machine.
  const tone = tones[n.color] || tones[0];
  const [dx, dy] = n.topPort ? [x + w / 2, y - 1] : [x, y + h / 2];
  ctx.beginPath();
  ctx.arc(dx, dy, 4, 0, 2 * Math.PI);
  ctx.fillStyle = bg("#242524");
  ctx.fill();
  ctx.beginPath();
  ctx.arc(dx, dy, 2, 0, 2 * Math.PI);
  ctx.fillStyle = tone;
  ctx.fill();
  if (px < 44) {
    // Too small to read: the status and title as bars, so far-out cards
    // keep the texture of their text.
    const overview = z < 0.52,
      left = x + 16,
      metaH = (overview ? 18 : 12) * 1.35,
      lineH = overview ? 26.45 : 20,
      top = y + 13 + metaH + 8;
    ctx.globalAlpha = (look.context ? 0.76 : 1) * 0.55;
    ctx.fillStyle = stateColor(look.state);
    ctx.fillRect(left, y + 13 + metaH * 0.25, (w - 32) * 0.4, metaH * 0.5);
    ctx.fillStyle = fg("#c9cac5");
    for (let i = 0; i < 2; i++)
      ctx.fillRect(
        left,
        top + lineH * i + lineH * 0.2,
        (w - 32) * (i ? 0.55 : 0.92),
        lineH * 0.6,
      );
  } else {
    // Inside the 1px border and 15px padding.
    const left = x + 16,
      inner = w - 32,
      color = stateColor(look.state);
    ctx.textBaseline = "middle";
    ctx.letterSpacing = "-0.01em";
    // Status and time.
    const statusSize = overview ? 18 : 12,
      metaH = statusSize * 1.35,
      metaY = y + 13 + metaH / 2;
    ctx.beginPath();
    ctx.arc(left + 3, metaY, 3, 0, 2 * Math.PI);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.font = font(550, statusSize);
    ctx.fillText(look.state, left + 13, metaY);
    if (look.time) {
      ctx.font = font(400, 12);
      ctx.fillStyle = fg("#a6a6a1");
      ctx.textAlign = "right";
      ctx.fillText(look.time, x + w - 15 - 26, metaY);
      ctx.textAlign = "left";
    }
    // Title.
    const titleSize = overview ? 23 : 16,
      lineH = overview ? 26.45 : 20,
      top = y + 13 + metaH + 8;
    ctx.font = font(570, titleSize);
    ctx.letterSpacing = "-0.023em";
    ctx.fillStyle = fg("#f4f4ef");
    const title = lines(ctx, look.title, inner, overview ? 3 : 2);
    title.forEach((s, i) => ctx.fillText(s, left, top + lineH * (i + 0.5)));
    ctx.letterSpacing = "-0.01em";
    // The row of card buttons: under the title zoomed out, at the bottom
    // otherwise. Their icons are a few pixels here, so circles stand in.
    const row = overview
      ? top + lineH * title.length + 4 + 5 + 13
      : y + h - 8 - 13;
    ctx.lineWidth = 1.1;
    ctx.strokeStyle = fg("#acafa9");
    ctx.globalAlpha = (look.context ? 0.76 : 1) * 0.7;
    ctx.beginPath();
    for (let i = 0; i < (n.native ? 2 : 5); i++) {
      const cx = left - 5 + i * 28 + 13;
      ctx.moveTo(cx + 5.5, row);
      ctx.arc(cx, row, 5.5, 0, 2 * Math.PI);
    }
    ctx.stroke();
    ctx.globalAlpha = look.context ? 0.76 : 1;
    if (!overview) {
      const footTop = y + h - 8 - 26 - 5 - 23;
      const infoTop = top + lineH * title.length + 4;
      if (look.info && infoTop + 18 <= footTop) {
        ctx.font = font(400, 12);
        ctx.fillStyle = fg("#abaeaa");
        const room = Math.max(1, Math.floor((footTop - 6 - infoTop) / 18));
        lines(ctx, look.info, inner, room).forEach((s, i) =>
          ctx.fillText(s, left, infoTop + 18 * (i + 0.5)),
        );
      }
      ctx.fillStyle = bg("#ffffff10");
      ctx.fillRect(left, footTop, inner, 1);
      const footY = footTop + 7 + 8;
      ctx.font = font(400, 12);
      ctx.fillStyle = fg("#b6b8b5");
      ctx.fillText(ellipsis(ctx, look.project, inner * 0.45), left + 20, footY);
      ctx.beginPath();
      ctx.arc(left + 7, footY, 3, 0, 2 * Math.PI);
      ctx.fillStyle = tone;
      ctx.fill();
      if (look.model) {
        ctx.font = font(400, 11, MONO);
        ctx.fillStyle = fg("#aaaaaa");
        ctx.textAlign = "right";
        ctx.fillText(ellipsis(ctx, look.model, inner * 0.5), x + w - 15, footY);
        ctx.textAlign = "left";
      }
    }
  }
  ctx.globalAlpha = 1;
  ctx.letterSpacing = "0px";
  if (look.unread) {
    // The bell in the corner, as the card shows it.
    const cx = x + w - 4,
      cy = y + 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 16, 0, 2 * Math.PI);
    ctx.fillStyle = bg("#161716");
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx, cy, 13, 0, 2 * Math.PI);
    ctx.fillStyle = look.state === "Failed" ? "#ff8284" : "#6fd39c";
    ctx.fill();
    if (px >= 44) {
      ctx.save();
      ctx.translate(cx - 7, cy - 7);
      ctx.scale(14 / 24, 14 / 24);
      ctx.lineWidth = 2.1;
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.strokeStyle = look.state === "Failed" ? "#2a0f10" : "#0f1a14";
      ctx.stroke(bellPath());
      ctx.restore();
    }
  }
}

// Every card in `cards` that meets the view and isn't in `skip` (a card the
// DOM shows). Adds each drawn card to `out` and returns how many were drawn.
export function drawCards(ctx, cards, view, z, skip, lookOf, out = []) {
  const overview = z < 0.52;
  ctx.textAlign = "left";
  let drawn = 0;
  for (const n of cards) {
    if (
      n.x > view.r ||
      n.x + n.w < view.l ||
      n.y - 12 > view.b ||
      n.y + n.h + 12 < view.t ||
      skip.has(n.id)
    )
      continue;
    drawCard(ctx, n, lookOf(n), z, overview);
    out.push(n);
    drawn++;
  }
  return drawn;
}

// The topmost card under a board point, for clicks on drawn cards.
export function cardAt(cards, p) {
  for (let i = cards.length - 1; i >= 0; i--) {
    const n = cards[i];
    if (p.x >= n.x && p.x <= n.x + n.w && p.y >= n.y && p.y <= n.y + n.h)
      return n;
  }
  return null;
}
