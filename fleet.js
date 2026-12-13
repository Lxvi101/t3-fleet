import {
  readGraph,
  filterGraph,
  live,
  key,
  H,
  W,
  FRAME_PAD,
  FRAME_HEAD,
} from "./graph.js";

import {
  arrange,
  newBoard,
  kept,
  geometry,
  storageKey,
  newTile,
  sizes,
} from "./canvas.js";
import {
  esc,
  activity,
  contextBadge,
  usageFor,
  gitContent,
  previewPanel,
  notePanel,
} from "./panels.js";
import { resources, compact } from "./resources.js";
import { usagePanel } from "./usage.js";
import { screenPanel, screenSources } from "./screens.js";
import { shellPanel, newShell, canShell } from "./shell.js";
const isScreen = (type) => type === "browser" || type === "device";
const paths = {
  refresh: '<path d="M20 11a8 8 0 1 0-2 6M20 4v7h-7"/>',
  browser:
    '<rect x="2" y="4" width="20" height="16" rx="3"/><path d="M2 9h20M6 6.5h1"/>',
  device:
    '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M11 18h2"/>',
  pin: '<path d="m15 3 6 6-3 1-4 5-1 4-8-8 4-1 5-4zM9 15l-6 6"/>',
  git: '<circle cx="6" cy="5" r="2.5"/><circle cx="6" cy="19" r="2.5"/><circle cx="18" cy="6" r="2.5"/><path d="M6 8v8m12-7q0 6-10 6"/>',
  preview:
    '<circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/>',
  note: '<path d="M4 4h16v10l-6 6H4zM14 20v-6h6M8 9h8"/>',
  image:
    '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="9" r="1.5"/><path d="m3 17 5-4 3 2 5-5 5 5"/>',
  groups:
    '<path d="M9 3H3v6m12-6h6v6M3 15v6h6m6 0h6v-6"/><path d="M8 9h8v6H8z"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4 1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  shelf: '<rect x="3" y="14" width="18" height="6" rx="2"/><path d="M7 10h10M9 6h6"/>',
  usage: '<path d="M4 19V9m5 10V5m6 14v-7m5 7V3"/>',
  expand: '<path d="m6 9 6 6 6-6"/>',
  fleet:
    '<rect x="8" y="3" width="8" height="6" rx="1.5"/><path d="M12 9v3m-7 3v-3h14v3"/><rect x="2" y="15" width="6" height="6" rx="1.5"/><rect x="16" y="15" width="6" height="6" rx="1.5"/>',
  back: '<path d="M20 12H4m7-7-7 7 7 7"/>',
  search: '<circle cx="10.5" cy="10.5" r="6.8"/><path d="m16 16 5 5"/>',
  computer:
    '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M12 17v3m-5 0h10"/>',
  laptop:
    '<rect x="4" y="4" width="16" height="13" rx="2"/><path d="M2 20h20"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  chevron: '<path d="m9 6 6 6-6 6"/>',
  maximize: '<path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/>',
  minimize: '<path d="M20 10h-6V4M4 14h6v6M14 10l7-7M10 14l-7 7"/>',
  minus: '<path d="M5 12h14"/>',
  fit: '<path d="M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5"/>',
  jump: '<path d="M6 18 18 6M7 6h11v11"/>',
  folder:
    '<path d="M3 7V5a1 1 0 0 1 1-1h5l3 3h8a1 1 0 0 1 1 1v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  child: '<path d="M5 4v8q0 4 4 4h10m-5-5 5 5-5 5"/>',
  spark: '<path d="M3 12h4l3-9 4 18 3-9h4"/>',
  bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
  command:
    '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="m7 9 3 3-3 3m6 0h4"/>',
};
const svg = (name) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
  paths[name] +
  "</svg>";
const model = (m) =>
  m
    .replace(/^.*\//, "")
    .replace(/^claude-/i, "")
    .replace(/-(20\d{6})$/, "")
    .replace(/-(\d+)-(\d+)$/, " $1.$2")
    .replace(/-/g, " ")
    .replace(/\bgpt\b/i, "GPT")
    .replace(/^\w/, (s) => s.toUpperCase());
const ago = (t) => {
  if (!t) return "";
  const s = Math.max(0, Math.floor((Date.now() - t) / 1000));
  return s < 60
    ? s + "s"
    : s < 3600
      ? Math.floor(s / 60) + "m"
      : s < 86400
        ? Math.floor(s / 3600) + "h"
        : Math.floor(s / 86400) + "d";
};
const button = (action, icon, label) =>
  `<button data-action="${action}" title="${label}" aria-label="${label}">${svg(icon)}</button>`;
const labels = {
  browser: "Browser",
  device: "Device",
  terminal: "Session output",
  preview: "Web preview",
  git: "Git changes",
  note: "Note",
  shell: "Terminal",
};
// Screen-space popover sizes. They float above the canvas and never move cards.
const panelSize = {
  note: [340, 330],
  git: [390, 320],
  terminal: [500, 360],
  preview: [600, 440],
  browser: [620, 440],
  device: [330, 600],
};
const hasNote = (t) => !!(t?.text?.trim() || t?.tasks?.length || t?.photos?.length);

export function install(api) {
  if (document.querySelector("dialog[data-fleet-graph]")) return;
  document.querySelectorAll("dialog#t3-fleet").forEach((d) => d.remove());
  const item = document.createElement("li");
  item.className = "t3-fleet-item";
  item.innerHTML = `<button type="button" aria-label="Fleet" aria-haspopup="dialog" title="Fleet">${svg("fleet")}<span>Fleet</span></button>`;
  const trigger = item.firstChild;
  function mount() {
    if (item.isConnected) return;
    const menu = document.querySelector(
      '[data-sidebar="footer"] [data-sidebar="menu"]',
    );
    const anchor = menu?.querySelector(
      'button[data-sidebar="menu-button"][data-size="icon"]',
    );
    if (!anchor) return;
    for (const old of menu.querySelectorAll(".t3-fleet-item")) old.remove();
    trigger.className = anchor.className;
    menu.insertBefore(item, menu.querySelector(":scope > li.ml-auto"));
  }
  let scheduled = false;
  new MutationObserver(() => {
    if (item.isConnected || scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      mount();
    });
  }).observe(document.getElementById("root"), {
    childList: true,
    subtree: true,
  });
  mount();

  const dialog = document.createElement("dialog");
  dialog.id = "t3-fleet";
  dialog.dataset.fleetGraph = "";
  dialog.setAttribute("aria-label", "Fleet graph");
  dialog.tabIndex = -1;
  document.body.append(dialog);
  dialog.innerHTML = `
    <div class="grid" aria-hidden="true"></div>
    <div class="board"></div>
    <header>
      <button data-action="back" title="Back to T3 Code (Esc)" aria-label="Back to T3 Code">${svg("back")}</button>
      <strong>Fleet</strong>
      <div class="scope" role="group" aria-label="Thread activity">
        <button data-scope="live" aria-pressed="true"><i></i>Live</button>
        <button data-scope="24h">24h</button><button data-scope="7d">7d</button>
      </div>
      <select aria-label="Filter by machine" title="Filter by machine"><option value="">All machines</option></select>
      <div class="scope canvas-tools"><button data-action="groups" title="Group by project" aria-pressed="false">${svg("groups")}<span>Projects</span></button>
      <button data-action="note" title="Add a sticky note" aria-label="Add a sticky note">${svg("note")}<span>Note</span></button>
      <button data-action="machines" aria-label="Machine resources" title="Machine resources" aria-pressed="false">${svg("computer")}<span>Machines</span></button>
      <button data-action="usage" aria-pressed="false" title="Usage and provider limits">${svg("usage")}<span>Usage</span></button></div>
      <label>${svg("search")}<input type="search" placeholder="Find a thread" aria-label="Find a thread" autocomplete="off" spellcheck="false"><kbd>/</kbd></label>
    </header>
    <aside class="usage machines" hidden><div class="bar">Machine resources ${button("machines", "close", "Close machines")}</div><div class="machine-report"></div></aside>
    <aside class="usage quota" hidden><div class="bar"><strong>Usage</strong><button data-action="nativeUsage">Open T3 Usage ${svg("jump")}</button><button data-action="refresh" title="Refresh usage" aria-label="Refresh usage" hidden>${svg("refresh")}</button>${button("usage", "close", "Close usage")}</div><div class="report-modes"><button data-mode="weekly" aria-pressed="true">Weekly</button><button data-mode="activity" aria-pressed="false">Activity</button><button data-mode="limits" aria-pressed="false">All limits</button></div><div class="report"></div></aside>
    <aside class="usage attention" hidden><div class="bar">Needs input ${button("attention", "close", "Close requests")}</div><div class="requests"></div></aside>
    <div class="pop-scrim" hidden></div>
    <div class="notice" role="status" hidden></div>
    <div class="empty" hidden><strong></strong><button data-action="recent">Show last 24 hours</button></div>
    <div class="peek-scrim" hidden></div>
    <section class="peek-frame" hidden aria-label="Quick view"><div class="peek-bar"><i class="peek-dot"></i><strong></strong><small></small><button data-action="peekOpen" title="Open in T3 Code">${svg("jump")}<span>Open</span></button>${button("peekClose", "close", "Close quick view")}</div></section>
    <footer><span class="summary"></span>
      <div class="shelf"><button class="shelf-toggle" data-action="shelf" aria-expanded="true">${svg("shelf")}<span></span></button><div class="shelf-list" role="list" aria-label="Open threads not on the canvas"></div></div>
      <div class="tools">${button("minus", "minus", "Zoom out")}<button data-action="reset" title="Actual size">100%</button>${button("plus", "plus", "Zoom in")}<b></b>${button("fit", "fit", "Fit graph (F)")}</div>
    </footer>`;
  const $ = (s) => dialog.querySelector(s),
    board = $(".board"),
    search = $("input"),
    machine = $("select"),
    empty = $(".empty");
  const { store, machines, projects, threads, detail, families, router } = api;
  let fullFit = false,
    scope = "live",
    x = 0,
    y = 0,
    z = 1,
    auto = true,
    drag,
    moved = false,
    timer,
    tick,
    surface,
    first = true;
  let state = newBoard(),
    noticeTimer,
    pop = null,
    expandedTile = null,
    hostsNow = [];
  function notify(message) {
    const n = $(".notice");
    n.textContent = message;
    n.hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => (n.hidden = true), 5500);
  }
  function save() {
    try {
      // Streams are opt-in for this visit. Never restore an active viewer.
      const tiles = Object.fromEntries(
        Object.entries(state.tiles).filter(([, t]) => !isScreen(t.type)),
      );
      localStorage.setItem(storageKey, JSON.stringify({ ...state, tiles }));
      return true;
    } catch {
      notify(
        "Canvas couldn’t save. Free some local storage or remove a screenshot.",
      );
      return false;
    }
  }
  let reportMode = "weekly";
  const usagePanelView = usagePanel(api, queue);
  const screens = screenSources(api, queue);
  const monitor = resources(api, queue);
  const gitSubs = new Map();
  function watchGit(nodes, online) {
    const wanted = new Map();
    for (const n of nodes)
      if (n?.cwd && online.has(n.env)) wanted.set(key(n.env, n.cwd), n);
    for (const [id, s] of gitSubs)
      if (!wanted.has(id)) {
        s.stop();
        gitSubs.delete(id);
      }
    for (const [id, n] of wanted)
      if (!gitSubs.has(id)) {
        const atom = api.git.status({
          environmentId: n.env,
          input: { cwd: n.cwd, omitWorkingTreeFiles: false },
        });
        gitSubs.set(id, { atom, stop: store.subscribe(atom, queue) });
      }
  }
  let viewTimer;
  const viewKey = () => (state.projects ? "projectView" : "view");
  function remember() {
    if (!search.value && !machine.value && scope === "live") {
      state[viewKey()] = auto ? null : { x, y, z };
      // Wheel events can arrive many times per frame. Avoid repeatedly
      // serializing note attachments during a single pan or pinch.
      clearTimeout(viewTimer);
      viewTimer = setTimeout(flushView, 180);
    }
  }
  function flushView() {
    if (!viewTimer) return;
    clearTimeout(viewTimer);
    viewTimer = null;
    save();
  }
  window.addEventListener("pagehide", () => {
    flushView();
    monitor.close();
  });
  function restore() {
    const view = state[viewKey()];
    auto = true;
    if (view && !machine.value && !search.value && scope === "live") {
      ({ x, y, z } = view);
      auto = false;
      transform();
    }
  }
  const unsub = [],
    subscriptions = new Map(),
    elements = new Map();
  const wires = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  wires.classList.add("wires");
  wires.setAttribute("aria-hidden", "true");
  board.append(wires);

  // Panning only moves two composited layers: the board and the dot grid.
  // Nothing is repainted unless the zoom changes.
  const grid = $(".grid"),
    zoomLabel = $('[data-action="reset"]');
  let gridScale = 0,
    paintRequest = 0;
  function transform() {
    board.style.transform = `translate3d(${x}px,${y}px,0) scale(${z})`;
    const step = 24 * z,
      wrap = (v) => (((v + 64) % step) + step) % step;
    if (gridScale !== z) {
      gridScale = z;
      grid.style.backgroundSize = `${step}px ${step}px`;
      const label = Math.round(z * 100) + "%";
      if (zoomLabel.textContent !== label) zoomLabel.textContent = label;
      board.classList.toggle("overview", z < 0.52);
    }
    grid.style.transform = `translate3d(${wrap(x)}px,${wrap(y)}px,0)`;
    placePanel();
  }
  // Pointer and wheel input can arrive several times per frame.
  function requestTransform() {
    if (paintRequest) return;
    paintRequest = requestAnimationFrame(() => {
      paintRequest = 0;
      transform();
    });
  }
  function fit(all = fullFit) {
    fullFit = all;
    if (!surface) return;
    auto = true;
    const w = dialog.clientWidth,
      h = dialog.clientHeight;
    z = Math.max(
      all ? 0.05 : 0.6,
      Math.min(1.05, (w - 88) / surface.width, (h - 188) / surface.height),
    );
    x = Math.max(36, (w - surface.width * z) / 2) - surface.left * z;
    y = Math.max(96, (h - surface.height * z) / 2) - surface.top * z;
    transform();
  }
  function zoom(
    next,
    cx = dialog.clientWidth / 2,
    cy = dialog.clientHeight / 2,
  ) {
    auto = false;
    const scale = Math.max(0.05, Math.min(2.4, next));
    x = cx - ((cx - x) * scale) / z;
    y = cy - ((cy - y) * scale) / z;
    z = scale;
    transform();
    remember();
  }
  function setScope(value) {
    scope = value;
    auto = true;
    fullFit = scope !== "live";
    for (const b of dialog.querySelectorAll("[data-scope]"))
      b.setAttribute("aria-pressed", String(b.dataset.scope === scope));
  }
  function queue() {
    if (!timer && dialog.open)
      timer = setTimeout(() => {
        timer = null;
        render();
      }, 180);
  }

  // Reuse the client's shared projections only for visible work. Closing Fleet unsubscribes.
  function reconcile(graph, pins) {
    const wanted = new Map();
    const active = [...graph.nodes.values()].filter(
      (n) =>
        (live(n.state) || pins.has(n.id)) &&
        !n.native &&
        graph.hosts.some((h) => h.id === n.env && h.online),
    );
    active.sort((a, b) => b.subCount - a.subCount || b.updated - a.updated);
    for (const n of active)
      if (wanted.size < 16 || pins.has(n.id)) wanted.set(n.id, n);
    for (const [id, s] of subscriptions)
      if (!wanted.has(id)) {
        s.stop();
        subscriptions.delete(id);
      }
    for (const [id, n] of wanted) {
      const current = subscriptions.get(id);
      if (current && (!n.subCount || current.family)) continue;
      current?.stop();
      const atom = detail.threadAtom(n.ref);
      const off = store.subscribe(atom, queue);
      const release = n.subCount
        ? families.mount(store, n.env, n.ref.threadId)
        : null;
      subscriptions.set(id, {
        atom,
        family: !!n.subCount,
        stop: () => {
          off();
          release?.();
        },
      });
      queue();
    }
  }

  let previousHosts = "",
    arranged = null,
    notified = new Set(),
    reflowRequest = 0;
  const leaving = new Map();
  function markRead(n) {
    if (!n?.unread) return;
    state.seen[n.id] = n.completed;
    save();
  }
  // The card fades away in its slot first, then the board closes the gap.
  function leave(id) {
    const el = elements.get(id);
    if (!el || leaving.has(id)) return;
    el.classList.add("leaving");
    const a = el.animate(
      [
        { opacity: 1, scale: 1, filter: "blur(0px)" },
        { opacity: 0, scale: 0.9, filter: "blur(4px)" },
      ],
      {
        duration: 340,
        delay: 160,
        easing: "cubic-bezier(0.4, 0, 0.2, 1)",
        fill: "forwards",
      },
    );
    leaving.set(id, a);
    a.onfinish = () => {
      if (leaving.get(id) !== a) return;
      leaving.delete(id);
      cancelAnimationFrame(reflowRequest);
      reflowRequest = requestAnimationFrame(reflow);
    };
  }
  // Render, then slide everything that moved from its old spot to the new one.
  function reflow() {
    const before = new Map([...elements].map(([id, el]) => [id, el._t]));
    render();
    let shifted = false;
    for (const [id, el] of elements) {
      const from = before.get(id);
      if (!from || !el._t || from === el._t || el === expandedTile) continue;
      shifted = true;
      el.animate([{ transform: from }, { transform: el._t }], {
        duration: 340,
        easing: "cubic-bezier(0.2, 0.8, 0.2, 1)",
      });
    }
    if (shifted)
      wires.animate([{ opacity: 0 }, { opacity: 1 }], {
        duration: 340,
        easing: "ease-in",
      });
  }
  function render() {
    if (!dialog.open || drag) return;
    try {
      const projections = new Map();
      for (const [id, s] of subscriptions)
        projections.set(id, store.get(s.atom)?.projection);
      const graph = readGraph(api, projections);
      hostsNow = graph.hosts;
      // Read here (opened or dismissed) counts until the thread has news again.
      for (const n of graph.nodes.values())
        if (n.unread && state.seen[n.id] >= n.completed) n.unread = false;
      for (const [id, a] of leaving)
        if (!graph.nodes.has(id) || graph.nodes.get(id).unread) {
          a.cancel();
          leaving.delete(id);
          elements.get(id)?.classList.remove("leaving");
        }
      const pins = kept(state);
      // Keep the thread behind an open popover on screen and subscribed.
      if (pop) pins.add(pop.owner);
      reconcile(graph, pins);
      const active = [...graph.nodes.values()].filter((n) => live(n.state));
      if (
        first &&
        !active.length &&
        graph.nodes.size &&
        !pins.size &&
        !Object.keys(state.tiles).length
      )
        setScope("24h");
      if (graph.nodes.size) first = false;
      const options = graph.hosts
        .map(
          (h) =>
            '<option value="' +
            esc(h.id) +
            '">' +
            esc(h.name) +
            (h.online ? "" : " (offline)") +
            "</option>",
        )
        .join("");
      if (previousHosts !== options) {
        const selected = machine.value;
        machine.innerHTML = '<option value="">All machines</option>' + options;
        if (graph.hosts.some((h) => h.id === selected))
          machine.value = selected;
        previousHosts = options;
      }
      // A thread with news stays until it's read, then animates away. The
      // card behind an open quick view stays so the view can return into it.
      const hold = new Set([...pins, ...leaving.keys()]);
      if (peek?.id) hold.add(peek.id);
      const show = (ids) =>
        filterGraph(graph, scope, search.value, Date.now(), machine.value, ids);
      let filtered = show(hold);
      const read = reduced()
        ? []
        : [...notified].filter(
            (id) => graph.nodes.get(id)?.unread === false && !hold.has(id),
          );
      const departing = [];
      if (read.length) {
        const held = show(new Set([...hold, ...read]));
        for (const id of read)
          if (held.visible.has(id) && !filtered.visible.has(id))
            departing.push(id);
        if (departing.length) filtered = held;
      }
      const wasNotified = notified;
      notified = new Set();
      for (const n of filtered.visible.values())
        if (n.unread || (n.id === peek?.id && wasNotified.has(n.id)))
          notified.add(n.id);
      const settled = settlePending(graph);
      arranged = { filtered, nodes: graph.nodes, query: search.value };
      surface = arrange(filtered, state, graph.nodes, search.value);
      $('[data-action="groups"]').setAttribute(
        "aria-pressed",
        String(state.projects),
      );
      const online = new Set(
        graph.hosts.filter((h) => h.online).map((h) => h.id),
      );
      const working = active.filter(
        (n) =>
          online.has(n.env) &&
          n.state === "Running" &&
          (!machine.value || machine.value === n.env),
      ).length;
      const pending = [...filtered.visible.values()].filter(
        (n) => !n.context && online.has(n.env) && n.attention,
      );
      const attention = $(".attention");
      if (!pending.length) attention.hidden = true;
      update(
        $(".summary"),
        `${svg("spark")}<span>${working} running</span>${pending.length ? `<button data-action="attention" aria-expanded="${!attention.hidden}">${pending.length} need${pending.length === 1 ? "s" : ""} input ${svg("expand")}</button>` : ""}<small>${online.size} of ${graph.hosts.length} online</small>`,
      );
      update(
        $(".requests"),
        attention.hidden
          ? ""
          : pending
              .map(
                (n) =>
                  `<button data-thread="${esc(n.id)}"><strong>${esc(n.title)}</strong>${svg("jump")}<span>${esc(n.attention)}</span><small>${esc([n.host, n.project].filter(Boolean).join(" · "))}</small></button>`,
              )
              .join(""),
      );
      $(".requests").onclick = (e) => {
        const n = filtered.visible.get(
          e.target.closest("button")?.dataset.thread,
        );
        if (n?.attention) {
          const from = e.target.closest("button").getBoundingClientRect();
          $(".attention").hidden = true;
          openPeek(n, from);
        }
      };
      monitor.sync(graph.hosts);
      if (!$(".machines").hidden)
        update($(".machine-report"), monitor.report(graph.hosts, active));
      watchGit(
        [
          pop?.type === "git" && pop.owner,
          ...surface.tiles.filter((t) => t.type === "git").map((t) => t.owner),
        ]
          .filter(Boolean)
          .map((id) => graph.nodes.get(id)),
        online,
      );
      drawSurface(graph, projections, online);
      for (const id of settled) flash(elements.get(id));
      for (const id of departing) leave(id);
      drawShelf(graph, online);
      if ($(".quota").hidden) usagePanelView.close();
      else
        update(
          $(".report"),
          usagePanelView.report(
            graph.hosts.filter((h) => !machine.value || h.id === machine.value),
            reportMode,
          ),
        );
      empty.hidden = filtered.matches > 0 || surface.tiles.length > 0;
      if (!empty.hidden) {
        $(".empty strong").textContent = search.value
          ? "No matching threads"
          : scope === "live"
            ? "No active threads"
            : "No recent threads";
        $(".empty button").textContent = search.value
          ? "Clear search"
          : scope === "24h"
            ? "Show last 7 days"
            : "Show last 24 hours";
      }
      if (auto) fit();
      placePanel();
    } catch (error) {
      console.error("Fleet graph", error);
      empty.hidden = false;
      $(".empty strong").textContent =
        "Fleet couldn't read this T3 build. " + error.message;
      $(".empty button").textContent = "Retry";
    }
  }
  // Writes only what changed, so a drag that moves one card touches one card.
  function place(el, b) {
    if (el === expandedTile) return;
    const t = `translate(${b.x}px,${b.y}px)`,
      w = b.w + "px",
      h = b.h + "px";
    if (el._t !== t) el.style.transform = el._t = t;
    if (el._w !== w) el.style.width = el._w = w;
    if (el._h !== h) el.style.height = el._h = h;
  }
  function unplace(el) {
    el.style.transform = el.style.width = el.style.height = "";
    el._t = el._w = el._h = null;
  }
  // Wires are kept as elements and only their changed attributes are set,
  // so they can follow a drag every frame.
  function drawWires() {
    const list = surface.paths;
    if (wires.childElementCount !== list.length)
      wires.replaceChildren(
        ...list.map(() =>
          document.createElementNS("http://www.w3.org/2000/svg", "path"),
        ),
      );
    list.forEach((p, i) => {
      const el = wires.children[i],
        cls = p.remote ? "remote" : p.active ? "lit" : "";
      if (el._d !== p.d) el.setAttribute("d", (el._d = p.d));
      if (el._c !== p.color) el.setAttribute("data-color", (el._c = p.color));
      if (el._k !== cls) el.setAttribute("class", (el._k = cls));
    });
  }
  function update(el, html) {
    if (el._html === html) return;
    el.innerHTML = html;
    el._html = html;
  }
  function locations() {
    return state.projects ? state.grouped : state.positions;
  }
  // Remember a card's spot in the current view. In project view the spot is
  // relative to its frame, so record which frame it belongs to.
  function keep(card) {
    locations()[card.id] = state.projects
      ? { ...geometry(card, origin(card)), frame: card.frame ?? null }
      : geometry(card, origin(card));
  }
  function origin(n) {
    return surface.frames.find((f) => f.id === n.frame)?.origin;
  }
  function expose(b) {
    const shift = (start, length, min, max) =>
      Math.max(min - start, Math.min(0, max - start - length));
    x += shift(b.x * z + x, b.w * z, 24, dialog.clientWidth - 24);
    y += shift(b.y * z + y, b.h * z, 80, dialog.clientHeight - 76);
    auto = false;
    transform();
    remember();
  }
  // A standalone sticky note is a canvas object. Thread panels use openPanel.
  function addNote() {
    const t = newTile("note", null, surface, {
      x: (dialog.clientWidth / 2 - x) / z,
      y: (dialog.clientHeight / 2 - y) / z,
    });
    state.tiles[t.id] = t;
    search.value = "";
    auto = false;
    save();
    render();
    const el = elements.get(t.id);
    if (el) {
      expose(el.box);
      el.querySelector("textarea")?.focus({ preventScroll: true });
    }
  }

  // Thread panels open as popovers in screen space beside their card. A
  // popover can be pinned, which leaves it on the canvas where it is. Neither
  // moves other cards or the viewport.
  function noteFor(owner) {
    return Object.values(state.tiles).find(
      (t) => t.type === "note" && t.owner === owner,
    );
  }
  const pinnedFor = (type, owner) =>
    Object.values(state.tiles).find(
      (t) => t.floating && t.type === type && t.owner === owner,
    );
  function panelElement(type, tag) {
    const el = document.createElement(tag);
    el.className = "tile " + (isScreen(type) ? "screen" : type);
    el.innerHTML = `<div class="bar">${svg(type === "terminal" || type === "shell" ? "command" : type)}<strong>${labels[type]}</strong><small></small><span class="bar-tools"></span></div><div class="body"></div>`;
    return el;
  }
  function popoverTools(el) {
    el.querySelector(".bar-tools").innerHTML =
      button("panelPin", "pin", "Pin to canvas") +
      button("panelSize", "maximize", "Expand panel") +
      button("panelClose", "close", "Close panel");
  }
  function tileTools(el, t) {
    const label =
      t.type === "shell"
        ? "End terminal"
        : t.type !== "note"
          ? "Close panel"
          : t.owner
            ? "Unpin note"
            : "Delete note";
    const tools = el.querySelector(".bar-tools");
    tools.innerHTML =
      (t.type === "shell" ? button("shellTheme", "sun", "Light terminal") : "") +
      (t.type === "note" ? "" : button("tileSize", "maximize", "Expand panel")) +
      button("dismiss", "close", label);
    const themeButton = tools.querySelector('[data-action="shellTheme"]');
    if (themeButton)
      themeButton.onclick = () => {
        state.shellTheme = state.shellTheme === "light" ? "dark" : "light";
        save();
        render();
      };
    tools.querySelector('[data-action="dismiss"]').onclick = () =>
      removeTile(t);
    const grow = tools.querySelector('[data-action="tileSize"]');
    if (grow) grow.onclick = () => expandTile(el);
    if (!el.querySelector(".resize"))
      el.insertAdjacentHTML(
        "beforeend",
        '<div class="resize" title="Resize"></div>',
      );
  }
  function mountPanel(el, type, owner) {
    const body = el.querySelector(".body");
    if (isScreen(type)) el.screen = screenPanel(body, api, type);
    if (type === "preview") {
      const tile = { url: state.previews[owner] };
      previewPanel(
        body,
        tile,
        () => {
          state.previews[owner] = tile.url;
          return save();
        },
        machineOf(owner),
      );
    }
    if (type === "note") {
      // Only notes with content are kept, so an opened and abandoned note
      // doesn't pin its thread to the canvas.
      const tile = (el.note = noteFor(owner) || {
        id: crypto.randomUUID(),
        type: "note",
        owner,
      });
      notePanel(
        body,
        tile,
        () => {
          if (tile.floating || hasNote(tile)) state.tiles[tile.id] = tile;
          else delete state.tiles[tile.id];
          return save();
        },
        notify,
        button,
      );
    }
  }
  function openPanel(type, card) {
    const pinned = pinnedFor(type, card.id);
    if (pinned) {
      // Already on the canvas. Bring it into view instead of duplicating it.
      const el = elements.get(pinned.id);
      if (el) {
        expose(el.box);
        el.classList.remove("flash");
        void el.offsetWidth;
        el.classList.add("flash");
      }
      return;
    }
    if (pop?.owner === card.id && pop.type === type) return closePanel();
    closePanel();
    const el = panelElement(type, "section");
    el.classList.add("pop");
    el.dataset.color = card.color;
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-label", labels[type]);
    popoverTools(el);
    dialog.append(el);
    pop = { type, owner: card.id, el, expanded: false };
    mountPanel(el, type, card.id);
    render();
    el.querySelector(".body textarea,.body form input")?.focus({
      preventScroll: true,
    });
  }
  function closePanel() {
    if (!pop) return;
    pop.el.screen?.stop();
    pop.el.remove();
    pop = null;
    $(".pop-scrim").hidden = true;
    queue();
  }
  // Move the popover onto the canvas at the same spot and size on screen.
  // The element is reused, so a live device or browser view keeps streaming.
  function pinPanel() {
    if (!pop) return;
    if (pop.expanded) resizePanel(false);
    const { el, type, owner, rect } = pop,
      card = elements.get(owner)?.box;
    const at = { x: (rect.left - x) / z, y: (rect.top - y) / z };
    const t =
      type === "note" ? el.note : { id: crypto.randomUUID(), type, owner };
    Object.assign(t, {
      floating: true,
      x: at.x - (card?.x ?? 0),
      y: at.y - (card?.y ?? 0),
      w: Math.max(266, Math.min(1600, rect.w / z)),
      h: Math.max(160, Math.min(1600, rect.h / z)),
      last: at,
    });
    state.tiles[t.id] = t;
    pop = null;
    $(".pop-scrim").hidden = true;
    el.classList.remove("pop", "expanded");
    el.removeAttribute("role");
    el.removeAttribute("aria-label");
    unplace(el);
    tileTools(el, t);
    board.append(el);
    elements.set(t.id, el);
    auto = false;
    save();
    render();
  }
  function resizePanel(expanded = !pop?.expanded) {
    if (!pop) return;
    pop.expanded = expanded;
    pop.el.classList.toggle("expanded", expanded);
    $(".pop-scrim").hidden = !expanded;
    const b = pop.el.querySelector('[data-action="panelSize"]');
    b.innerHTML = svg(expanded ? "minimize" : "maximize");
    b.title = expanded ? "Shrink panel" : "Expand panel";
    b.setAttribute("aria-label", b.title);
    placePanel();
  }
  function placePanel() {
    if (!pop) return;
    const el = pop.el;
    if (pop.expanded) {
      el.style.transform = el.style.width = el.style.height = "";
      return;
    }
    const W = dialog.clientWidth,
      Ht = dialog.clientHeight,
      gap = 14,
      [pw, ph] = panelSize[pop.type],
      w = Math.min(pw, W - 32),
      h = Math.min(ph, Ht - 150);
    const b = elements.get(pop.owner)?.box;
    // Keep the last anchor if the card leaves the canvas, so nothing jumps.
    if (b)
      pop.anchor = { x: b.x * z + x, y: b.y * z + y, w: b.w * z, h: b.h * z };
    const a = pop.anchor || { x: W / 2, y: Ht / 2 - h / 2, w: 0, h: 0 };
    let left = a.x + a.w + gap,
      top = a.y;
    if (left + w > W - 16) left = a.x - w - gap;
    if (left < 16) {
      left = a.x + a.w / 2 - w / 2;
      top = a.y + a.h + gap + h <= Ht - 64 ? a.y + a.h + gap : a.y - h - gap;
    }
    left = Math.round(Math.max(16, Math.min(W - w - 16, left)));
    top = Math.round(Math.max(72, Math.min(Ht - h - 64, top)));
    pop.rect = { left, top, w, h };
    el.style.width = w + "px";
    el.style.height = h + "px";
    el.style.transform = `translate(${left}px,${top}px)`;
  }
  // Show any canvas panel in the large view. The element moves, so a live
  // terminal or device view keeps running.
  function expandTile(el, on = el !== expandedTile) {
    if (!on && el !== expandedTile) return;
    if (on && expandedTile) expandTile(expandedTile, false);
    el.classList.toggle("pop", on);
    el.classList.toggle("expanded", on);
    if (on) {
      expandedTile = el;
      unplace(el);
      dialog.append(el);
    } else {
      expandedTile = null;
      board.append(el);
      if (el.box) place(el, el.box);
    }
    $(".pop-scrim").hidden = !expandedTile && !pop?.expanded;
    const b = el.querySelector('[data-action="tileSize"]');
    if (b) {
      b.innerHTML = svg(on ? "minimize" : "maximize");
      b.title = on ? "Shrink panel" : "Expand panel";
      b.setAttribute("aria-label", b.title);
    }
    el.shell?.focus();
  }

  // Free objects are placed exactly where they were requested and never
  // push cards aside.
  function addFree(t) {
    state.tiles[t.id] = t;
    auto = false;
    save();
    render();
    const el = elements.get(t.id);
    el?.querySelector(".body textarea,.body form input")?.focus({
      preventScroll: true,
    });
    return el;
  }
  // Place a new object at the requested point, nudged just enough to stay
  // fully on screen, the way a context menu stays inside the window.
  function onScreen(at, w, h) {
    const left = (24 - x) / z,
      top = (80 - y) / z,
      right = (dialog.clientWidth - 24 - x) / z - w,
      bottom = (dialog.clientHeight - 84 - y) / z - h;
    return {
      x: Math.round(Math.max(left, Math.min(at.x, right))),
      y: Math.round(Math.max(top, Math.min(at.y, bottom))),
    };
  }
  const freeAt = (type, at, extra) => {
    const [w, h] = sizes[type];
    return { id: crypto.randomUUID(), type, ...onScreen(at, w, h), w, h, ...extra };
  };
  const folderName = (path) =>
    String(path || "").replace(/[\\/]+$/, "").split(/[\\/]/).pop() || path;
  const rootOf = (env) =>
    api.store.get(api.config.configValueAtom(env))?.environment?.platform
      ?.os === "windows"
      ? "C:\\"
      : "/";
  // An object added from a project's frame belongs to that frame: it sits
  // inside it, moves with it and folds away with it.
  // The machine a thread, project frame or tile runs on, for port forwarding.
  function machineOf(id) {
    let env = id;
    try {
      const parsed = JSON.parse(id);
      if (Array.isArray(parsed)) env = parsed[0];
    } catch {}
    const host = hostsNow.find((h) => h.id === env);
    return host ? { env, host: host.name } : {};
  }
  function intoFrame(t, f) {
    if (!f) return t;
    delete state.collapsed[f.id];
    t.frame = f.id;
    t.last = { x: t.x, y: t.y };
    t.x -= f.origin.x;
    t.y -= f.origin.y;
    return t;
  }
  function addShell(env, cwd, label, at, owner, frame) {
    const [w, h] = sizes.shell;
    const t = { ...newShell(env, cwd, label), w, h };
    if (owner) {
      Object.assign(t, {
        owner: owner.id,
        floating: true,
        x: owner.w + 34,
        y: 0,
        last: { x: owner.x + owner.w + 34, y: owner.y },
      });
    } else intoFrame(Object.assign(t, onScreen(at, w, h)), frame);
    addFree(t)?.shell?.focus();
  }

  // Right-click menu. Canvas: add notes, previews and terminals. Card: the
  // card's actions, plus a terminal in the thread's folder. Submenus nest,
  // scroll and use a safe triangle: moving toward an open submenu never
  // switches it, even across other rows.
  const menu = document.createElement("div");
  menu.className = "ctx";
  menu.setAttribute("role", "menu");
  menu.tabIndex = -1;
  menu.hidden = true;
  dialog.append(menu);
  const levels = [menu]; // levels[i + 1] was opened from a row in levels[i]
  const aim = { prev: null, p: null, timer: 0 };
  const rowsOf = (list) => [
    ...list.querySelectorAll(
      ':scope > button:not([hidden]):not([aria-disabled="true"])',
    ),
  ];
  function closeFrom(depth) {
    while (levels.length > Math.max(1, depth)) {
      const el = levels.pop();
      el.anchor?.setAttribute("aria-expanded", "false");
      if (el.contains(document.activeElement)) levels.at(-1).focus();
      el.remove();
    }
  }
  function closeMenu() {
    clearTimeout(aim.timer);
    if (menu.hidden) return;
    const focused = levels.some((l) => l.contains(document.activeElement));
    closeFrom(1);
    menu.hidden = true;
    menu.replaceChildren();
    aim.p = aim.prev = null;
    if (focused) dialog.focus({ preventScroll: true });
  }
  function setHot(list, row) {
    for (const b of list.querySelectorAll(":scope > button.hot"))
      if (b !== row) b.classList.remove("hot");
    row?.classList.add("hot");
  }
  // The last pointer step stays inside the triangle from the previous
  // position to the near edge of the open submenu.
  function aiming(child) {
    const { prev, p } = aim;
    if (!prev || !p) return false;
    const r = child.getBoundingClientRect(),
      pad = 8,
      x0 = child.side === "left" ? r.right : r.left;
    if (child.side === "left" ? prev.x <= x0 : prev.x >= x0) return false;
    const a = prev,
      b = { x: x0, y: r.top - pad },
      c = { x: x0, y: r.bottom + pad };
    const cross = (p1, p2, p3) =>
      (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y);
    const d1 = cross(p, a, b),
      d2 = cross(p, b, c),
      d3 = cross(p, c, a);
    return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
  }
  function activate(row) {
    clearTimeout(aim.timer);
    const depth = levels.indexOf(row.parentElement);
    if (depth < 0) return;
    setHot(levels[depth], row);
    if (row.items && row.getAttribute("aria-disabled") !== "true")
      return openSub(row, depth);
    closeFrom(depth + 1);
  }
  function hover(row) {
    const depth = levels.indexOf(row.parentElement),
      child = levels[depth + 1];
    if (child && child.anchor !== row && aiming(child)) {
      // Heading for the open submenu. Switch only if the pointer rests here.
      clearTimeout(aim.timer);
      aim.timer = setTimeout(() => activate(row), 300);
      return;
    }
    if (row.getAttribute("aria-disabled") === "true") {
      setHot(levels[depth], null);
      if (!child || child.anchor !== row) closeFrom(depth + 1);
      return;
    }
    activate(row);
  }
  dialog.addEventListener("pointermove", (e) => {
    if (menu.hidden) return;
    aim.prev = aim.p;
    aim.p = { x: e.clientX, y: e.clientY };
    const row = e.target.closest(".ctx > button");
    if (row) hover(row);
    else if (levels.includes(e.target.closest(".ctx")))
      clearTimeout(aim.timer);
  });
  function filterRows(list, input) {
    const q = input.value.trim().toLowerCase();
    for (const el of list.querySelectorAll(":scope > button"))
      el.hidden = !!q && !el.textContent.toLowerCase().includes(q);
    for (const el of list.querySelectorAll(":scope > hr, :scope > .ctx-head"))
      el.hidden = !!q;
    setHot(list, rowsOf(list)[0]);
  }
  function fill(list, items, filter) {
    if (filter) {
      const input = document.createElement("input");
      input.className = "ctx-filter";
      input.placeholder = "Filter…";
      input.setAttribute("aria-label", filter);
      input.autocomplete = "off";
      input.spellcheck = false;
      input.oninput = () => filterRows(list, input);
      list.append(input);
    }
    for (const it of items) {
      if (it === "-") {
        list.append(document.createElement("hr"));
        continue;
      }
      if (it.heading) {
        const h = document.createElement("div");
        h.className = "ctx-head";
        h.textContent = it.heading;
        list.append(h);
        continue;
      }
      const b = document.createElement("button");
      b.type = "button";
      b.tabIndex = -1;
      b.setAttribute(
        "role",
        it.checked == null ? "menuitem" : "menuitemcheckbox",
      );
      if (it.checked != null) b.setAttribute("aria-checked", String(it.checked));
      if (it.disabled) b.setAttribute("aria-disabled", "true");
      b.innerHTML = `${it.icon ? svg(it.icon) : "<i></i>"}<span>${esc(it.label)}</span>${it.hint ? `<small>${esc(it.hint)}</small>` : ""}${it.items ? svg("chevron") : ""}`;
      if (it.items) {
        b.items = it.items;
        b.filter = it.filter;
        b.setAttribute("aria-haspopup", "menu");
        b.setAttribute("aria-expanded", "false");
      }
      b.onclick = (e) => {
        if (it.disabled) return;
        if (!it.items) {
          closeMenu();
          it.run();
          return;
        }
        const sub = activate(b);
        // From the keyboard, continue into the submenu.
        if (e.detail === 0) enter(sub);
      };
      list.append(b);
    }
  }
  function position(el, left, top) {
    const W = dialog.clientWidth,
      Ht = dialog.clientHeight;
    el.style.left =
      Math.max(8, Math.min(left, W - el.offsetWidth - 8)) + "px";
    el.style.top = Math.max(8, Math.min(top, Ht - el.offsetHeight - 8)) + "px";
  }
  function openSub(anchor, depth) {
    if (levels[depth + 1]?.anchor === anchor) return levels[depth + 1];
    closeFrom(depth + 1);
    const el = document.createElement("div");
    el.className = "ctx sub";
    el.setAttribute("role", "menu");
    el.tabIndex = -1;
    el.anchor = anchor;
    fill(el, anchor.items, anchor.filter);
    dialog.append(el);
    levels.push(el);
    const parent = levels[depth].getBoundingClientRect(),
      r = anchor.getBoundingClientRect();
    let left = parent.right + 3;
    el.side = "right";
    if (left + el.offsetWidth > dialog.clientWidth - 8) {
      left = parent.left - el.offsetWidth - 3;
      el.side = "left";
    }
    position(el, left, r.top - 6);
    anchor.setAttribute("aria-expanded", "true");
    return el;
  }
  function enter(list) {
    if (!list) return;
    const input = list.querySelector(":scope > .ctx-filter");
    if (input) input.focus({ preventScroll: true });
    else rowsOf(list)[0]?.focus({ preventScroll: true });
    setHot(list, rowsOf(list)[0]);
  }
  function openMenu(left, top, items) {
    closeMenu();
    fill(menu, items);
    menu.hidden = false;
    position(menu, left, top);
    menu.focus({ preventScroll: true });
  }
  function menuKeys(e) {
    const active = document.activeElement;
    let depth = levels.findIndex((l) => l.contains(active));
    if (depth < 0) depth = 0;
    const list = levels[depth],
      rows = rowsOf(list),
      typing = active?.classList.contains("ctx-filter");
    const current = active?.parentElement === list && active.matches("button")
      ? active
      : list.querySelector(":scope > button.hot:not([hidden])");
    const i = rows.indexOf(current);
    const back = () => {
      const anchor = list.anchor;
      closeFrom(depth);
      anchor.focus({ preventScroll: true });
      setHot(levels[depth - 1], anchor);
    };
    if (e.key === "Escape") {
      e.preventDefault();
      if (depth > 0) back();
      else closeMenu();
    } else if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!rows.length) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      const next =
        rows[i < 0 ? (step > 0 ? 0 : rows.length - 1) : (i + step + rows.length) % rows.length];
      next.focus({ preventScroll: true });
      next.scrollIntoView({ block: "nearest" });
      setHot(list, next);
      if (levels[depth + 1]?.anchor !== next) closeFrom(depth + 1);
    } else if (e.key === "ArrowRight" && !typing && current?.items) {
      e.preventDefault();
      enter(activate(current));
    } else if (e.key === "ArrowLeft" && depth > 0 && !(typing && active.value)) {
      e.preventDefault();
      back();
    } else if (e.key === "Enter" || (e.key === " " && !typing)) {
      if (active === current) return; // the focused button handles it
      e.preventDefault();
      current?.click();
    } else if (e.key === "Tab") e.preventDefault();
    else if (!typing && e.key.length === 1 && !e.metaKey && !e.ctrlKey && !e.altKey) {
      // Type to filter the deepest list that has a filter.
      const input = [...levels].reverse().map((l) => l.querySelector(":scope > .ctx-filter")).find(Boolean);
      if (!input) return;
      e.preventDefault();
      input.focus({ preventScroll: true });
      input.value += e.key;
      input.dispatchEvent(new Event("input"));
    }
  }
  function terminalChoices(at) {
    const all = store.get(projects.projectsAtom);
    return hostsNow.map((h) => {
      const roots = all
        .filter((p) => p.environmentId === h.id && p.workspaceRoot)
        .sort((a, b) => String(a.title).localeCompare(String(b.title)));
      const root = rootOf(h.id);
      const items = roots.map((p) => {
        const name = p.title || folderName(p.workspaceRoot);
        return {
          label: name,
          icon: "folder",
          run: () => addShell(h.id, p.workspaceRoot, h.name + " · " + name, at),
        };
      });
      if (items.length) items.push("-");
      items.push({
        label: "System root",
        hint: root,
        icon: "computer",
        run: () => addShell(h.id, root, h.name + " · " + root, at),
      });
      return {
        label: h.name,
        icon: /book|laptop/i.test(h.name) ? "laptop" : "computer",
        hint: h.online ? "" : "Offline",
        disabled: !h.online,
        items,
        filter: roots.length > 7 ? "Filter " + h.name + " projects" : null,
      };
    });
  }
  // New sessions start as a T3 draft in the quick view, so the first
  // message can be written without leaving the canvas. Once it is sent, the
  // thread appears where the menu was opened.
  const canStart = () => typeof api.newThread === "function";
  const projectsOn = (env) =>
    store
      .get(projects.projectsAtom)
      .filter(
        (p) =>
          p.environmentId === env &&
          !p.isScratch &&
          !p.archivedAt &&
          !p.deletedAt,
      )
      .sort((a, b) => String(a.title).localeCompare(String(b.title)));
  async function startSession(env, projectId, at, rect, label) {
    const host = hostsNow.find((h) => h.id === env);
    try {
      let id = projectId;
      if (id == null) {
        const scratch = store
          .get(projects.projectsAtom)
          .find((p) => p.environmentId === env && p.isScratch && !p.archivedAt);
        id = scratch?.id ?? (await api.scratch?.(env))?.id;
        if (id == null) throw Error("No scratch space on " + host?.name + ".");
      }
      const ref = { environmentId: env, projectId: id };
      openPeek(
        {
          id: "new:" + env,
          title: "New session",
          host: host?.name,
          project: label || "Scratch",
          state: "Idle",
        },
        rect,
        () =>
          api.newThread(ref, { replace: true }).then((made) => {
            if (!made?.threadId) return;
            state.pending[key(env, made.threadId)] = { at, t: Date.now() };
            save();
          }),
      );
    } catch (error) {
      notify("Couldn’t start a session. " + (error?.message || ""));
    }
  }
  function sessionChoices(at, rect) {
    const forHost = (h) => {
      const list = projectsOn(h.id);
      const items = list.map((p) => {
        const name = p.title || folderName(p.workspaceRoot);
        return {
          label: name,
          icon: "folder",
          run: () => startSession(h.id, p.id, at, rect, name),
        };
      });
      if (items.length) items.push("-");
      items.push({
        label: "Scratch",
        hint: "No project",
        icon: "note",
        run: () => startSession(h.id, null, at, rect),
      });
      return { items, filter: list.length > 7 ? "Filter " + h.name + " projects" : null };
    };
    // One machine: skip straight to its projects.
    if (hostsNow.length === 1) return forHost(hostsNow[0]);
    return {
      items: hostsNow.map((h) => ({
        label: h.name,
        icon: /book|laptop/i.test(h.name) ? "laptop" : "computer",
        hint: h.online ? "" : "Offline",
        disabled: !h.online,
        ...forHost(h),
      })),
      filter: null,
    };
  }
  // On a project's frame everything is added to that project: sessions,
  // a terminal in its folder, and notes and previews that stay in the frame.
  function canvasMenu(at, rect, f) {
    const shells = canShell(api) && hostsNow.some((h) => h.online);
    const starts = canStart() && hostsNow.some((h) => h.online);
    const sessions = starts && !f ? sessionChoices(at, rect) : { items: [] };
    const here = f && hostsNow.some((h) => h.id === f.env && h.online);
    const project =
      f &&
      store
        .get(projects.projectsAtom)
        .find((p) => key(p.environmentId, p.id) === f.id);
    const host = f && hostsNow.find((h) => h.id === f.env);
    return [
      f
        ? {
            label: "New session in " + f.name,
            icon: "plus",
            disabled: !canStart() || !here,
            run: () =>
              startSession(f.env, JSON.parse(f.id)[1], at, rect, f.name),
          }
        : {
            label: "New session",
            icon: "plus",
            disabled: !starts,
            items: sessions.items,
            filter: sessions.filter,
          },
      "-",
      {
        label: "Note",
        icon: "note",
        run: () => addFree(intoFrame(freeAt("note", at), f)),
      },
      {
        label: "Web preview",
        icon: "preview",
        run: () => addFree(intoFrame(freeAt("preview", at), f)),
      },
      f
        ? {
            label: "Terminal in " + f.name,
            icon: "command",
            hint: project?.workspaceRoot ? folderName(project.workspaceRoot) : "",
            disabled: !canShell(api) || !here || !project?.workspaceRoot,
            run: () =>
              addShell(
                f.env,
                project.workspaceRoot,
                (host?.name || "") + " · " + f.name,
                at,
                null,
                f,
              ),
          }
        : {
            label: "Terminal",
            icon: "command",
            disabled: !shells,
            items: shells ? terminalChoices(at) : [],
          },
      "-",
      { label: "Fit graph", icon: "fit", hint: "F", run: () => actions.fit() },
      { label: "Actual size", icon: "search", hint: "0", run: () => actions.reset() },
      {
        label: "Group by project",
        icon: "groups",
        checked: !!state.projects,
        run: () => actions.groups(),
      },
    ];
  }
  function cardMenu(el) {
    const n = el.box,
      control = (a) => el.querySelector(`.controls [data-action="${a}"]`),
      press = (a) => () => control(a)?.click();
    const online = hostsNow.some((h) => h.id === n.env && h.online);
    const items = [
      {
        label: "Quick view",
        icon: "preview",
        run: () => openPeek(n, el.getBoundingClientRect()),
      },
      {
        label: n.native ? "Open parent thread" : "Open in T3 Code",
        icon: "jump",
        run: () => openFull(n),
      },
      {
        label: state.pins[n.id] ? "Unpin" : "Pin to canvas",
        icon: "pin",
        run: press("pin"),
      },
      "-",
    ];
    if (!n.native) {
      const [env, projectId] = JSON.parse(n.projectKey);
      items.push({
        label: "New session here",
        icon: "plus",
        hint: n.project || "Scratch",
        disabled: !canStart() || !online,
        run: () =>
          startSession(
            env,
            n.project ? projectId : null,
            { x: n.x + n.w + 34 + W / 2, y: n.y + 30 },
            el.getBoundingClientRect(),
            n.project,
          ),
      });
      items.push(
        {
          label: "Terminal here",
          icon: "command",
          hint: n.cwd ? folderName(n.cwd) : "",
          disabled: !canShell(api) || !n.cwd || !online,
          run: () =>
            addShell(n.env, n.cwd, n.host + " · " + folderName(n.cwd), null, n),
        },
        { label: "Session output", icon: "spark", run: press("terminal") },
        { label: "Git changes", icon: "git", run: press("git") },
        { label: "Web preview", icon: "preview", run: press("preview") },
      );
      for (const a of ["browser", "device"])
        if (control(a) && !control(a).hidden)
          items.push({ label: "View " + a, icon: a, run: press(a) });
    }
    items.push({
      label: control("attach")?.title || "Note",
      icon: "note",
      run: press("attach"),
    });
    return items;
  }
  dialog.addEventListener("contextmenu", (e) => {
    // Text fields and panel content keep their own menu.
    if (
      e.target.closest(
        "header,footer,aside,.ctx,.pop,.body,.empty,input,textarea,select",
      )
    ) {
      closeMenu();
      return;
    }
    e.preventDefault();
    if (!surface) return;
    const at = { x: (e.clientX - x) / z, y: (e.clientY - y) / z };
    const rect = {
      left: e.clientX - 80,
      top: e.clientY - 50,
      width: 160,
      height: 100,
    };
    const card = e.target.closest(".node");
    const frame = !card && e.target.closest(".frame");
    let items = card ? cardMenu(card) : canvasMenu(at, rect, frame?.box);
    if (frame) {
      const folded =
        frame.querySelector(".bar button")?.getAttribute("aria-expanded") ===
        "false";
      items.push("-", {
        label: folded ? "Expand project" : "Collapse project",
        icon: "expand",
        run: () => frame.querySelector(".bar button").click(),
      });
    }
    openMenu(e.clientX, e.clientY, items);
  });
  window.addEventListener("blur", () => closeMenu());

  // Quick view: T3's own thread view in a window over the canvas, like Little
  // Arc. Fleet steps out of the top layer, T3's main column is scaled into a
  // framed window, and a click outside puts everything back. Open keeps the
  // thread as the main view.
  let peek = null;
  const appRoot = () => document.getElementById("root");
  function openFull(n) {
    markRead(n);
    endPeek();
    dialog.close();
    void router.navigate({ to: "/$environmentId/$threadId", params: n.ref });
  }
  // Motion, after Little Arc: the window grows out of what was clicked with a
  // slight tilt and settles with a small spring. It shrinks back into its
  // card on close and expands into the full app on Open.
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const still = { dx: 0, dy: 0, k: 1, tilt: 0 };
  function origin3d(from) {
    const g = peek.geo;
    if (!from || !from.width) return { dx: 0, dy: 16, k: 0.94, tilt: 3 };
    return {
      dx: from.left + from.width / 2 - g.cx,
      dy: from.top + from.height / 2 - g.cy,
      k: Math.max(0.12, Math.min(0.9, from.width / g.w)),
      tilt: 11,
    };
  }
  // A transform around the window's centre, composed before the element's
  // own transform. Both ends share one function list so they interpolate.
  const around = (px, py, m) =>
    `translate(${px + m.dx}px, ${py + m.dy}px) perspective(1800px) rotateX(${m.tilt}deg) scale(${m.k}) translate(${-px}px, ${-py}px)`;
  function motion(m, toward, options) {
    const g = peek.geo,
      root = appRoot(),
      frame = $(".peek-frame");
    const rp = [g.cx - g.rootLeft, g.cy - g.rootTop],
      fp = [g.cx - g.fx, g.cy - g.fy];
    const frames = (pivot, base) => {
      const a = { transform: around(pivot[0], pivot[1], m) + base, opacity: 0 },
        b = { transform: around(pivot[0], pivot[1], still) + base, opacity: 1 };
      return toward === "in"
        ? [a, { opacity: 1, offset: 0.3 }, b]
        : [b, { opacity: 1, offset: 0.55 }, a];
    };
    return [
      root.animate(frames(rp, " " + g.base), options),
      frame.animate(frames(fp, ""), options),
    ];
  }
  function openPeek(
    n,
    from,
    go = () =>
      router.navigate({
        to: "/$environmentId/$threadId",
        params: n.ref,
        replace: true,
      }),
  ) {
    closeMenu();
    closePanel();
    markRead(n);
    const first = !peek;
    if (first) {
      const root = appRoot();
      peek = {
        back: router.state?.location?.href,
        style: root?.getAttribute("style"),
      };
      dialog.close();
      dialog.show();
      dialog.classList.add("peeking");
      $(".peek-scrim").hidden = $(".peek-frame").hidden = false;
      // Hidden until T3 has drawn the thread, so the old page never flashes.
      $(".peek-frame").style.opacity = "0";
      if (root) root.style.opacity = "0";
    }
    peek.id = n.id;
    peek.from = from;
    const bar = $(".peek-bar");
    bar.querySelector("strong").textContent = n.title;
    bar.querySelector("small").textContent = [n.host, n.project]
      .filter(Boolean)
      .join(" · ");
    bar.dataset.state = n.state;
    Promise.resolve()
      .then(go)
      .catch((error) => {
        console.error("Fleet quick view", error);
        notify("T3 Code couldn’t open this. " + (error?.message || ""));
        closePeek();
      });
    // Two frames: T3 renders the new route, then the window grows in.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (!peek || peek.id !== n.id) return;
        layoutPeek();
        appRoot()?.style.removeProperty("opacity");
        $(".peek-frame").style.opacity = "";
        if (first && !reduced())
          motion(origin3d(from), "in", {
            duration: 460,
            easing: "cubic-bezier(0.2, 1.1, 0.3, 1)",
          });
      }),
    );
  }
  function layoutPeek() {
    const root = appRoot();
    if (!peek || !root) return;
    root.style.transform = root.style.clipPath = "";
    const box = root.getBoundingClientRect(),
      main =
        document.querySelector('[data-slot="sidebar-inset"]') || root;
    const r = main.getBoundingClientRect();
    const Wv = dialog.clientWidth,
      Hv = dialog.clientHeight,
      head = 46,
      margin = 26;
    // The conversation column, at most 1000px of T3's main area.
    const cw = Math.min(r.width, 1000),
      cl = r.left + (r.width - cw) / 2;
    const s = Math.min(1, (Hv - 2 * margin - head) / r.height, (Wv * 0.94) / cw);
    const bw = cw * s,
      bh = r.height * s,
      bx = (Wv - bw) / 2,
      by = (Hv - bh - head) / 2 + head;
    const base = `translate(${bx - (cl - box.left) * s - box.left}px, ${by - (r.top - box.top) * s - box.top}px) scale(${s})`;
    const radius = 14 / s;
    peek.geo = {
      base,
      clip: `inset(${r.top - box.top}px ${box.right - cl - cw}px ${box.bottom - r.bottom}px ${cl - box.left}px round 0px 0px ${radius}px ${radius}px)`,
      rootLeft: box.left,
      rootTop: box.top,
      fx: bx,
      fy: by - head,
      w: bw,
      cx: bx + bw / 2,
      cy: by - head + (bh + head) / 2,
    };
    Object.assign(root.style, {
      position: "relative",
      zIndex: "2",
      transformOrigin: "0 0",
      transform: base,
      clipPath: peek.geo.clip,
    });
    Object.assign($(".peek-frame").style, {
      left: bx + "px",
      top: by - head + "px",
      width: bw + "px",
      height: bh + head + "px",
    });
  }
  // Put T3's view back where it was. Fleet's own state is untouched.
  function endPeek() {
    if (!peek) return;
    const root = appRoot();
    for (const a of peek.animations || []) a.cancel();
    if (root) {
      root.getAnimations?.().forEach((a) => a.cancel());
      if (peek.style == null) root.removeAttribute("style");
      else root.setAttribute("style", peek.style);
    }
    dialog.classList.remove("peeking");
    $(".peek-frame").getAnimations?.().forEach((a) => a.cancel());
    $(".peek-scrim").getAnimations?.().forEach((a) => a.cancel());
    $(".peek-scrim").hidden = $(".peek-frame").hidden = true;
    const back = peek.back;
    peek = null;
    return back;
  }
  function closePeek(open = false) {
    if (!peek || peek.closing) return;
    peek.closing = true;
    const finish = () => {
      if (open) {
        endPeek();
        dialog.close();
        return;
      }
      const back = endPeek();
      try {
        if (back) void router.navigate({ href: back, replace: true });
      } catch {}
      dialog.close();
      dialog.showModal();
      queue();
    };
    if (reduced() || !peek.geo) return finish();
    const fade = $(".peek-scrim").animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: open ? 300 : 240,
      fill: "forwards",
    });
    if (open) {
      // Expand into the full app: the window becomes the whole screen.
      const root = appRoot();
      peek.animations = [
        fade,
        root.animate(
          [
            { transform: peek.geo.base, clipPath: peek.geo.clip },
            {
              transform: "translate(0px, 0px) scale(1)",
              clipPath: "inset(0px 0px 0px 0px round 0px 0px 0px 0px)",
            },
          ],
          { duration: 320, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)", fill: "forwards" },
        ),
        $(".peek-frame").animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: 160,
          fill: "forwards",
        }),
      ];
    } else {
      // Back into its card, or a small fall-away if the card is gone.
      const card = elements.get(peek.id)?.getBoundingClientRect();
      peek.animations = [
        fade,
        ...motion(origin3d(card || peek.from), "out", {
          duration: 240,
          easing: "cubic-bezier(0.5, 0, 0.75, 0)",
          fill: "forwards",
        }),
      ];
    }
    peek.animations[1].onfinish = finish;
  }
  window.addEventListener("resize", () => peek && layoutPeek());
  // Escape outside a text field closes the quick view, after T3 had its turn.
  document.addEventListener("keydown", (e) => {
    if (
      peek &&
      e.key === "Escape" &&
      !e.defaultPrevented &&
      !e.target.closest?.(
        "input,textarea,select,[contenteditable],[role=dialog],[role=menu],[role=listbox]",
      )
    )
      closePeek();
  });
  $(".peek-scrim").addEventListener("click", () => closePeek());

  // Shelf: open threads that aren't on the canvas. Click for a quick view,
  // or drag one onto the canvas to place it there.
  let shelfRows = new Map();
  function drawShelf(graph, online) {
    const shelf = $(".shelf"),
      hidden = !!state.shelfHidden,
      q = search.value.trim().toLowerCase();
    const onCanvas = new Set(surface.cards.map((n) => n.id));
    const rows = [...graph.nodes.values()]
      .filter(
        (n) =>
          !n.native &&
          n.open !== false &&
          !onCanvas.has(n.id) &&
          !graph.nodes.has(n.parent) &&
          (!machine.value || n.env === machine.value) &&
          (!q ||
            [n.title, n.project, n.host].join(" ").toLowerCase().includes(q)),
      )
      .sort(
        (a, b) =>
          Number(live(b.state)) - Number(live(a.state)) || b.updated - a.updated,
      );
    shelfRows = new Map(rows.map((n) => [n.id, n]));
    shelf.classList.toggle("collapsed", hidden);
    shelf.hidden = !rows.length && !hidden;
    const toggle = shelf.querySelector(".shelf-toggle");
    toggle.setAttribute("aria-expanded", String(!hidden));
    toggle.title = hidden ? "Show open threads" : "Hide open threads";
    update(
      toggle.querySelector("span"),
      hidden ? rows.length + " open" : String(rows.length),
    );
    update(
      shelf.querySelector(".shelf-list"),
      hidden
        ? ""
        : rows
            .slice(0, 80)
            .map(
              (n) =>
                `<button class="chip" role="listitem" data-thread="${esc(n.id)}" data-state="${esc(online.has(n.env) ? n.state : "Offline")}" aria-label="${esc([n.title, n.host, n.project].filter(Boolean).join(", "))}"><i></i><span>${esc(n.title)}</span><small>${esc(n.host)}</small></button>`,
            )
            .join(""),
    );
  }
  // Put a thread where it was dropped, without moving anything else or the
  // view. In project view it joins its project's frame: dropped on or near
  // the frame it stays at that spot, dropped elsewhere it is added below the
  // frame's cards. A project with no frame yet gets one at the drop point.
  // Returns where the card should fly from when it doesn't land at the drop.
  function settle(n, at) {
    state.pins[n.id] = true;
    const spot = {
      x: Math.round(at.x - W / 2),
      y: Math.round(at.y - 30),
      w: W,
      h: H,
      free: true,
    };
    if (!state.projects) {
      state.positions[n.id] = spot;
      return null;
    }
    if (!n.project) {
      state.grouped[n.id] = { ...spot, frame: null };
      return null;
    }
    const id = n.projectKey,
      f = surface?.frames.find((f) => f.id === id);
    if (!f) {
      state.frames[id] = {
        x: spot.x - FRAME_PAD,
        y: spot.y - FRAME_HEAD,
        free: true,
      };
      state.grouped[n.id] = { ...spot, x: FRAME_PAD, y: FRAME_HEAD, frame: id };
      return null;
    }
    delete state.collapsed[id];
    // Keep the frame's cards exactly where they are.
    const members = surface.cards.filter((c) => c.frame === id);
    for (const c of members)
      if (state.grouped[c.id]?.frame !== id)
        state.grouped[c.id] = { ...geometry(c, f.origin), frame: id };
    state.frames[id] = { ...f.origin };
    const reach = 160;
    if (
      at.x > f.x - reach &&
      at.x < f.x + f.w + reach &&
      at.y > f.y - reach &&
      at.y < f.y + f.h + reach
    ) {
      state.grouped[n.id] = { ...geometry(spot, f.origin), free: true, frame: id };
      return null;
    }
    const left = members.length
        ? Math.min(...members.map((c) => c.x))
        : f.x + FRAME_PAD,
      top = members.length
        ? Math.max(...members.map((c) => c.y + c.h)) + 24
        : f.y + FRAME_HEAD;
    state.grouped[n.id] = {
      ...spot,
      ...geometry({ x: left, y: top, w: W, h: H }, f.origin),
      frame: id,
    };
    return spot;
  }
  function flash(el) {
    if (!el) return;
    el.classList.remove("flash");
    void el.offsetWidth;
    el.classList.add("flash");
  }
  // Ease the view toward a spot instead of jumping there.
  let glideRequest = 0;
  function glide(tx, ty, duration = 420) {
    cancelAnimationFrame(glideRequest);
    const fx = x,
      fy = y,
      t0 = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - t0) / duration),
        k = reduced() ? 1 : 1 - Math.pow(1 - t, 3);
      x = fx + (tx - fx) * k;
      y = fy + (ty - fy) * k;
      transform();
      if (t < 1) glideRequest = requestAnimationFrame(step);
      else remember();
    };
    auto = false;
    glideRequest = requestAnimationFrame(step);
  }
  function reveal(b) {
    const shift = (start, length, min, max) =>
      Math.max(min - start, Math.min(0, max - start - length));
    const dx = shift(b.x * z + x, b.w * z, 24, dialog.clientWidth - 24),
      dy = shift(b.y * z + y, b.h * z, 80, dialog.clientHeight - 84);
    if (dx || dy) glide(x + dx, y + dy);
  }
  function placeThread(n, at) {
    const from = settle(n, at);
    auto = false;
    save();
    render();
    const el = elements.get(n.id);
    if (!el) return;
    if (from && !reduced()) {
      // Show where it went: the card flies from the drop point to its frame.
      el.animate(
        [
          { transform: `translate(${from.x}px,${from.y}px)` },
          { transform: el.style.transform },
        ],
        { duration: 380, easing: "cubic-bezier(0.2, 0.9, 0.3, 1)" },
      );
      reveal(el.box);
    }
    flash(el);
  }
  // New sessions are placed where they were asked for once T3 creates the
  // thread, which happens when the first message is sent.
  function settlePending(graph) {
    const done = [];
    let dirty = false;
    for (const [id, p] of Object.entries(state.pending || {})) {
      const n = graph.nodes.get(id);
      if (n && surface) {
        settle(n, p.at);
        done.push(id);
      } else if (Date.now() - p.t < 7 * 864e5) continue;
      delete state.pending[id];
      dirty = true;
    }
    if (dirty) save();
    return done;
  }
  {
    const list = $(".shelf-list");
    let press = null;
    // Resting on a chip shows a preview of the thread: status, where it
    // runs and its latest messages, read live while the preview is open.
    let hovered = null,
      hoverTimer = 0,
      leaveTimer = 0,
      preview = null;
    function hidePreview() {
      clearTimeout(hoverTimer);
      clearTimeout(leaveTimer);
      preview?.off?.();
      preview?.el.remove();
      preview = null;
    }
    function paintPreview() {
      if (!preview) return;
      const { n, el, atom } = preview;
      const items = (atom && store.get(atom)?.projection?.visibleTurnItems) || [];
      const messages = items
        .map(({ item }) => item)
        .filter(
          (i) =>
            (i.type === "user_message" || i.type === "assistant_message") &&
            (i.text || "").trim(),
        )
        .slice(-4);
      const box = el.querySelector(".pv-msgs"),
        stick = box.scrollTop + box.clientHeight >= box.scrollHeight - 8;
      update(
        box,
        messages.length
          ? messages
              .map(
                (i) =>
                  `<p class="${i.type === "user_message" ? "you" : "agent"}"><b>${i.type === "user_message" ? "You" : "Agent"}</b>${esc(i.text.trim().slice(0, 600))}</p>`,
              )
              .join("")
          : n.info
            ? `<p class="agent"><b>Latest</b>${esc(n.info)}</p>`
            : `<p class="empty">No messages yet</p>`,
      );
      // Newest message in view, unless the reader scrolled up.
      if (stick || !preview.painted) box.scrollTop = box.scrollHeight;
      preview.painted = true;
    }
    function showPreview(chip) {
      const n = shelfRows.get(chip.dataset.thread);
      if (!n || press) return;
      hidePreview();
      const el = document.createElement("div");
      el.className = "chip-preview";
      el.setAttribute("role", "tooltip");
      el.innerHTML = `<div class="pv-head"><i></i><span>${esc(chip.dataset.state)}</span><time>${esc(ago(n.updated))} ago</time></div><strong>${esc(n.title)}</strong><small>${esc([n.project, n.host, model(n.model)].filter(Boolean).join(" · "))}</small><div class="pv-msgs"></div><div class="pv-foot">Click to open the quick view</div>`;
      el.dataset.state = chip.dataset.state;
      dialog.append(el);
      const atom = chip.dataset.state === "Offline" ? null : detail.threadAtom(n.ref);
      preview = { n, el, atom };
      // A real hover card: move onto it to read and scroll, click it to
      // open the quick view. It closes once the pointer leaves both.
      el.onpointerenter = () => clearTimeout(leaveTimer);
      el.onpointerleave = () => {
        clearTimeout(leaveTimer);
        leaveTimer = setTimeout(hidePreview, 220);
      };
      el.onclick = () => {
        const from = chip.getBoundingClientRect();
        hidePreview();
        openPeek(n, from);
      };
      if (atom) preview.off = store.subscribe(atom, paintPreview);
      paintPreview();
      // Anchored by its bottom edge above the chip: when the messages load
      // and it grows, it grows upward and stays inside the window.
      const r = chip.getBoundingClientRect();
      el.style.left =
        Math.max(12, Math.min(r.left + r.width / 2 - el.offsetWidth / 2, dialog.clientWidth - el.offsetWidth - 12)) + "px";
      el.style.bottom = dialog.clientHeight - r.top + 10 + "px";
      el.style.maxHeight = Math.max(160, r.top - 22) + "px";
    }
    list.addEventListener("pointerover", (e) => {
      const chip = e.target.closest(".chip");
      clearTimeout(leaveTimer);
      if (!chip || chip === hovered) return;
      hovered = chip;
      clearTimeout(hoverTimer);
      // Moving along the shelf with a preview open switches at once.
      hoverTimer = setTimeout(() => showPreview(chip), preview ? 90 : 550);
    });
    list.addEventListener("pointerleave", () => {
      hovered = null;
      clearTimeout(hoverTimer);
      // Grace period to cross the gap onto the preview.
      clearTimeout(leaveTimer);
      if (preview) leaveTimer = setTimeout(hidePreview, 220);
    });
    dialog.addEventListener("close", () => {
      if (!dialog.open) hidePreview();
    });
    list.addEventListener("pointerdown", (e) => {
      hidePreview();
      const chip = e.target.closest(".chip");
      if (!chip || e.button !== 0) return;
      press = { chip, id: e.pointerId, x: e.clientX, y: e.clientY, ghost: null };
      list.setPointerCapture(e.pointerId);
    });
    list.addEventListener("pointermove", (e) => {
      if (!press || press.id !== e.pointerId) return;
      if (!press.ghost) {
        if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) return;
        press.ghost = press.chip.cloneNode(true);
        press.ghost.classList.add("drag-ghost");
        dialog.append(press.ghost);
        press.chip.classList.add("dragging");
      }
      press.ghost.style.transform = `translate(${e.clientX + 8}px, ${e.clientY - 18}px)`;
      const over = document.elementFromPoint(e.clientX, e.clientY);
      press.ghost.classList.toggle(
        "invalid",
        !!over?.closest("header,footer,aside,.ctx,.pop,.peek-frame"),
      );
    });
    const release = (e, cancelled) => {
      if (!press || press.id !== e.pointerId) return;
      const { chip, ghost } = press;
      press = null;
      const n = shelfRows.get(chip.dataset.thread);
      if (!ghost) {
        if (!cancelled && n) openPeek(n, chip.getBoundingClientRect());
        return;
      }
      ghost.remove();
      chip.classList.remove("dragging");
      if (cancelled || !n || ghost.classList.contains("invalid")) return;
      placeThread(n, { x: (e.clientX - x) / z, y: (e.clientY - y) / z });
    };
    list.addEventListener("pointerup", (e) => release(e, false));
    list.addEventListener("pointercancel", (e) => release(e, true));
    list.addEventListener(
      "wheel",
      (e) => {
        e.preventDefault();
        e.stopPropagation();
        list.scrollLeft += e.deltaX + e.deltaY;
      },
      { passive: false },
    );
  }

  function removeTile(t) {
    if (t.type === "note" && t.owner && t.floating && hasNote(t)) {
      // Unpinning an attached note keeps it. It opens from the card again.
      for (const k of ["floating", "x", "y", "w", "h", "last"]) delete t[k];
    } else {
      if (
        t.type === "note" &&
        hasNote(t) &&
        !window.confirm("Delete this note and its attachments?")
      )
        return;
      if (
        t.type === "shell" &&
        !window.confirm(
          "End this terminal? Anything running in it will be stopped.",
        )
      )
        return;
      const el = elements.get(t.id);
      if (el === expandedTile) expandTile(el, false);
      el?.shell?.kill();
      delete state.tiles[t.id];
    }
    if (t.owner && !kept(state).has(t.owner)) {
      delete state.positions[t.owner];
      delete state.grouped[t.owner];
    }
    auto = false;
    save();
    render();
  }
  function drawSurface(graph, projections, online) {
    const used = new Set();
    function draw(id, cls, b, markup) {
      let el = elements.get(id);
      if (!el) {
        el = document.createElement("div");
        el.className = cls;
        elements.set(id, el);
        board.append(el);
      }
      el.box = b;
      used.add(id);
      el.dataset.color = b.color;
      place(el, b);
      if (markup != null) update(el, markup);
      return el;
    }
    drawWires();
    for (const g of surface.hubs) {
      draw(
        "host:" + g.id,
        "hub",
        g,
        `<span class="device">${svg(/book|laptop/i.test(g.name) ? "laptop" : "computer")}</span><div><strong>${esc(g.name)}</strong><small><i class="${g.online ? "" : "offline"}"></i>${g.online ? "Online" : "Offline"} · ${g.count} ${g.count === 1 ? "thread" : "threads"}</small></div>${compact(monitor.get(g))}`,
      );
    }
    for (const f of surface.frames) {
      const el = draw(
        "group:" + f.id,
        "frame",
        f,
        `<div class="bar"><button aria-expanded="${!f.folded}" aria-label="${f.folded ? "Expand" : "Collapse"} project">${svg("expand")}</button><strong>${esc(f.name)}</strong><small>${f.count} ${f.count === 1 ? "thread" : "threads"}</small></div>`,
      );
      el.querySelector("button").onclick = () => {
        // Folding keeps the title bar exactly where it is.
        if (f.folded) delete state.collapsed[f.id];
        else state.collapsed[f.id] = { x: f.x, y: f.y };
        save();
        render();
      };
    }
    const sources = screens.sync(graph.hosts);
    const feeds = new Map();
    for (const n of surface.cards) {
      const s = online.has(n.env) ? n.state : "Offline";
      const info =
        n.info ||
        n.branch ||
        (n.subCount ? n.subCount + " active subagents" : "");
      const usage = usageFor(
        projections.get(key(n.ref.environmentId, n.ref.threadId)),
        n,
      );
      const badge = contextBadge(usage);
      const connected = online.has(n.env)
        ? sources(n)
        : { browser: [], device: [] };
      feeds.set(n.id, connected);
      const pinned = !!state.pins[n.id];
      const el = draw(n.id, "node", n);
      if (!el.firstChild) {
        el.innerHTML = `<div class="meta"><span class="status"></span><time></time>${button("open", "jump", "Open in T3 Code")}</div>
          <strong tabindex="0" role="link"></strong><p></p><div class="foot"></div>
          <div class="controls">${button("pin", "pin", "Pin to canvas")}${n.native ? "" : button("terminal", "command", "Session output") + button("git", "git", "Git changes") + button("preview", "preview", "Web preview")}${button("attach", "note", "Attach note")}${n.native ? "" : button("browser", "browser", "View browser") + button("device", "device", "View device")}<div class="badge"></div></div><div class="resize" title="Resize"></div><button class="notice" data-action="read" hidden>${svg("bell")}</button>`;
        el.onclick = (e) => {
          if (moved) return;
          const b = e.target.closest("button"),
            card = el.box;
          if (b) {
            const a = b.dataset.action;
            if (a === "open") openFull(card);
            else if (a === "read") {
              markRead(card);
              render();
            }
            else if (a === "pin") {
              if (state.pins[card.id]) {
                delete state.pins[card.id];
                delete state.grouped[card.id];
                delete state.positions[card.id];
                if (kept(state).has(card.id))
                  notify(
                    "Linked panels keep this thread in Live until you close them.",
                  );
              } else {
                state.pins[card.id] = true;
                keep(card);
              }
              save();
              render();
            } else openPanel(a === "attach" ? "note" : a, card);
          } else if (!e.target.closest(".resize,.badge"))
            openPeek(card, el.getBoundingClientRect());
        };
        el.querySelector("strong").onkeydown = (e) => {
          if (e.key === "Enter") e.target.click();
        };
      }
      el.dataset.state = s;
      el.classList.toggle("context", n.context);
      const notice = el.querySelector(".notice");
      if (notice.hidden === !!n.unread) {
        notice.hidden = !n.unread;
        el.classList.toggle("unread", !!n.unread);
      }
      if (n.unread) {
        notice.title =
          (s === "Failed" ? "Failed" : "Finished") +
          " since you last looked. Open to read, or click to dismiss";
        notice.setAttribute("aria-label", notice.title);
      }
      el.classList.toggle("top-port", !!n.topPort);
      el.title = [
        n.title,
        n.branch,
        n.host,
        "Click for quick view · Drag to pin",
      ]
        .filter(Boolean)
        .join("\n");
      update(el.querySelector(".status"), "<i></i>" + esc(s));
      update(
        el.querySelector("time"),
        ago(live(s) ? n.started || n.updated : n.updated),
      );
      update(el.querySelector("strong"), esc(n.title));
      update(el.querySelector("p"), esc(info));
      update(
        el.querySelector(".foot"),
        `${svg(n.parent ? "child" : "folder")}<span>${esc(n.project || (n.parent ? "Subagent" : "No project"))}</span><small>${esc(model(n.model))}</small>`,
      );
      update(el.querySelector(".badge"), badge);
      for (const b of el.querySelectorAll(".controls button")) {
        const a = b.dataset.action;
        if (a === "pin") {
          b.title = pinned ? "Unpin and reset position" : "Pin to canvas";
          b.setAttribute("aria-label", b.title);
        }
        if (isScreen(a)) {
          const count = connected[a].length;
          b.hidden = !count;
          b.title =
            "View " + a + (count > 1 ? " (" + count + ")" : "") + " on canvas";
          b.setAttribute("aria-label", b.title);
        }
        const type = a === "attach" ? "note" : a;
        b.setAttribute(
          "aria-pressed",
          String(
            a === "pin"
              ? pinned
              : (pop?.owner === n.id && pop.type === type) ||
                !!pinnedFor(type, n.id),
          ),
        );
        if (a === "attach") {
          const noted = hasNote(noteFor(n.id));
          b.classList.toggle("noted", noted);
          b.title = pinnedFor("note", n.id)
            ? "Show note"
            : noted
              ? "Open note"
              : "Attach note";
          b.setAttribute("aria-label", b.title);
        }
      }
    }
    function refresh(el, type, owner) {
      const n = graph.nodes.get(owner),
        body = el.querySelector(".body");
      update(el.querySelector(".bar small"), esc(n?.title || ""));
      el.screen?.sync(
        n?.ref,
        feeds.get(owner)?.[type] ||
          (n && online.has(n.env) ? sources(n)[type] : []),
      );
      if (type === "terminal") {
        const output = activity(projections.get(owner));
        if (body.textContent !== output) {
          const follow =
            body.scrollTop + body.clientHeight >= body.scrollHeight - 20;
          body.textContent = output;
          if (follow) body.scrollTop = body.scrollHeight;
        }
      }
      if (type === "git") {
        const sub = n && gitSubs.get(key(n.env, n.cwd));
        update(body, gitContent(n || {}, sub ? store.get(sub.atom) : null));
      }
    }
    for (const b of surface.tiles) {
      const t = state.tiles[b.id];
      if (!elements.has(t.id)) {
        const el = panelElement(t.type, "div");
        board.append(el);
        elements.set(t.id, el);
        tileTools(el, t);
        const body = el.querySelector(".body");
        if (t.type === "shell")
          el.shell = shellPanel(body, api, t, state.shellTheme || "dark");
        else if (t.owner) mountPanel(el, t.type, t.owner);
        else if (t.type === "preview")
          previewPanel(body, t, save, machineOf(t.env || t.frame));
        else notePanel(body, t, save, notify, button);
      }
      const el = draw(t.id, "tile", b);
      if (t.type === "shell") {
        // One switch for every terminal, light or dark.
        const theme = state.shellTheme || "dark";
        if (el.themeName !== theme) {
          el.themeName = theme;
          el.classList.toggle("light", theme === "light");
          el.shell.setTheme(theme);
          const b = el.querySelector('[data-action="shellTheme"]');
          b.innerHTML = svg(theme === "light" ? "moon" : "sun");
          b.title = theme === "light" ? "Dark terminal" : "Light terminal";
          b.setAttribute("aria-label", b.title);
        }
        el.shell.sync(online.has(t.env));
        update(el.querySelector(".bar small"), esc(t.label));
      } else if (t.owner) refresh(el, t.type, t.owner);
    }
    if (pop) refresh(pop.el, pop.type, pop.owner);
    for (const [id, el] of elements)
      if (!used.has(id)) {
        if (el === expandedTile) expandTile(el, false);
        el.screen?.stop();
        el.shell?.stop();
        el.remove();
        elements.delete(id);
        leaving.delete(id);
      }
  }

  trigger.onclick = () => {
    if (dialog.open) return;
    dialog.showModal();
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || "{}");
      // Project frames used to have a separate free layout. They now sit
      // under their machine, so start that arrangement fresh once.
      if (saved.layout !== 2) {
        delete saved.grouped;
        delete saved.frames;
        delete saved.projectView;
      }
      state = Object.assign(newBoard(), saved);
    } catch {
      notify("Couldn’t read the saved canvas.");
    }
    // Earlier builds placed thread panels on the canvas. They now open as
    // popovers, so keep only the preview address and any attached notes.
    for (const [id, t] of Object.entries(state.tiles))
      if (t.owner && t.type !== "note" && !t.floating) {
        if (t.type === "preview" && t.url) state.previews[t.owner] ??= t.url;
        delete state.tiles[id];
      }
    restore();
    for (const atom of [
      threads.visibleThreadShellsAtom,
      machines.environmentsAtom,
      projects.projectsAtom,
    ])
      unsub.push(store.subscribe(atom, queue));
    tick = setInterval(queue, 5000);
    render();
  };
  dialog.addEventListener("close", () => {
    // Quick view switches Fleet between modal and non-modal. That fires a
    // close event while Fleet is still open: not a real close.
    if (dialog.open) return;
    endPeek();
    flushView();
    notified = new Set();
    closePanel();
    closeMenu();
    expandedTile = null;
    for (const off of unsub.splice(0)) off();
    for (const s of subscriptions.values()) s.stop();
    subscriptions.clear();
    monitor.close();
    $(".machines").hidden = true;
    update($(".machine-report"), "");
    $('header [data-action="machines"]').setAttribute("aria-pressed", "false");
    for (const s of gitSubs.values()) s.stop();
    gitSubs.clear();
    for (const el of elements.values()) {
      el.screen?.stop();
      el.shell?.stop();
      el.remove();
    }
    screens.close();
    usagePanelView.close();
    $(".attention").hidden = true;
    update($(".requests"), "");
    elements.clear();
    $(".quota").hidden = true;
    $('header [data-action="usage"]').setAttribute("aria-pressed", "false");
    update($(".report"), "");
    clearInterval(tick);
    clearTimeout(timer);
    timer = null;
    drag = null;
  });
  function setReportMode(mode) {
    reportMode = mode;
    for (const tab of dialog.querySelectorAll("[data-mode]"))
      tab.setAttribute("aria-pressed", String(tab.dataset.mode === mode));
    $('[data-action="refresh"]').hidden = mode !== "activity";
    $(".report").scrollTop = 0;
  }
  const actions = {
    attention: () => {
      $(".attention").hidden = !$(".attention").hidden;
      render();
    },
    nativeUsage: () => {
      dialog.close();
      void router.navigate({ to: "/usage" });
    },
    refresh: () => {
      usagePanelView.refresh();
      render();
    },
    back: () => dialog.close(),
    fit: () => {
      fit(true);
      remember();
    },
    groups: () => {
      state.projects = !state.projects;
      save();
      restore();
      render();
    },
    machines: (b) => {
      if (!$(".quota").hidden) actions.usage();
      const p = $(".machines");
      p.hidden = b?.closest(".hub") ? false : !p.hidden;
      $('header [data-action="machines"]').setAttribute(
        "aria-pressed",
        String(!p.hidden),
      );
      render();
    },
    usage: () => {
      if (!$(".machines").hidden) actions.machines();
      const p = $(".quota");
      p.hidden = !p.hidden;
      if (!p.hidden) setReportMode("weekly");
      $('header [data-action="usage"]').setAttribute(
        "aria-pressed",
        String(!p.hidden),
      );
      render();
    },
    note: () => addNote(),
    panelClose: () => closePanel(),
    peekClose: () => closePeek(),
    peekOpen: () => closePeek(true),
    shelf: () => {
      state.shelfHidden = !state.shelfHidden;
      save();
      render();
    },
    panelPin: () => pinPanel(),
    panelSize: () => resizePanel(),
    minus: () => zoom(z / 1.2),
    plus: () => zoom(z * 1.2),
    reset: () => zoom(1),
    recent: () => {
      if (search.value) search.value = "";
      else setScope(scope === "24h" ? "7d" : "24h");
      auto = true;
      render();
    },
  };
  dialog.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.mode) {
      setReportMode(b.dataset.mode);
      render();
      return;
    }
    if (b.dataset.days) {
      usagePanelView.range(Number(b.dataset.days));
      render();
      return;
    }
    if (b.dataset.gpu) {
      monitor.toggle(b.dataset.gpu);
      render();
      return;
    }
    if (b.dataset.action) actions[b.dataset.action]?.(b);
    if (b.dataset.scope) {
      setScope(b.dataset.scope);
      render();
    }
  });
  machine.onchange = () => {
    auto = true;
    render();
  };
  search.oninput = () => {
    auto = true;
    render();
  };
  dialog.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (!menu.hidden) {
      menuKeys(e);
      return;
    }
    // Terminals get every key, including Escape for editors like vim.
    if (e.target.closest(".shell")) {
      if (e.key === "Escape") e.preventDefault();
      return;
    }
    if (e.key === "Escape") {
      e.preventDefault();
      if (peek) {
        closePeek();
        return;
      }
      if (expandedTile) {
        expandTile(expandedTile, false);
        return;
      }
      if (pop) {
        if (pop.expanded) resizePanel(false);
        else closePanel();
        return;
      }
      if (!$(".attention").hidden) {
        actions.attention();
        return;
      }
      if (!$(".machines").hidden) {
        actions.machines();
        return;
      }
      if (!$(".quota").hidden) {
        actions.usage();
        return;
      }
      if (search.value) {
        search.value = "";
        search.oninput();
      } else dialog.close();
      return;
    }
    if (
      e.target.closest("input,textarea,select") ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey
    )
      return;
    if (e.key === "/") {
      e.preventDefault();
      search.focus();
    }
    if (e.key === "f") actions.fit();
    if (e.key === "+" || e.key === "=") actions.plus();
    if (e.key === "-") actions.minus();
    if (e.key === "0") actions.reset();
  });
  dialog.addEventListener(
    "wheel",
    (e) => {
      // Menus scroll natively. Scrolling anywhere else closes them.
      if (e.target.closest(".ctx,.chip-preview")) return;
      closeMenu();
      if (e.target.closest(".pop,.pop-scrim")) return;
      if (e.target.closest(".body,.usage") && !e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      if (
        e.ctrlKey ||
        e.metaKey ||
        e.deltaMode !== 0 ||
        (Math.abs(e.deltaY) >= 80 && !e.deltaX)
      )
        zoom(
          z *
            Math.exp(
              -Math.max(-100, Math.min(100, e.deltaY)) *
                (e.ctrlKey ? 0.009 : 0.0025),
            ),
          e.clientX,
          e.clientY,
        );
      else {
        auto = false;
        x -= e.deltaX;
        y -= e.deltaY;
        requestTransform();
        remember();
      }
    },
    { passive: false },
  );
  dialog.onpointerdown = (e) => {
    if (!e.target.closest(".ctx")) closeMenu();
    moved = false;
    if (
      e.button !== 0 ||
      e.target.closest("header,footer,.empty,aside,button,.body,.pop,.chip-preview")
    )
      return;
    if (e.target.matches(".pop-scrim")) {
      if (expandedTile) expandTile(expandedTile, false);
      else resizePanel(false);
      return;
    }
    const el = e.target
      .closest(".node,.tile,.frame .bar")
      ?.closest(".node,.tile,.frame");
    const b = el?.box;
    const kind = !el
      ? null
      : el.matches(".frame")
        ? "frame"
        : el.matches(".tile")
          ? "tile"
          : "card";
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      left: x,
      top: y,
      el,
      b,
      kind,
      start: b && geometry(b),
      resize: e.target.matches(".resize"),
      // Where the object is measured from, fixed for the whole drag.
      origin:
        kind === "frame" ? { ...b.origin } : kind === "card" ? origin(b) : null,
      frame: kind === "card" ? (b.frame ?? null) : null,
      owner:
        kind === "tile"
          ? surface.cards.find((n) => n.id === state.tiles[b.id]?.owner)
          : null,
      home:
        kind === "tile" && state.tiles[b.id]?.frame
          ? surface.frames.find((f) => f.id === state.tiles[b.id].frame)
          : null,
    };
  };
  // Write a drag's result into a board. The live preview writes into a copy
  // every frame. Releasing writes the same result into the saved board.
  function commit(target, d, final) {
    const { b, g, start } = d;
    if (d.kind === "frame") {
      target.frames[b.id] = {
        ...target.frames[b.id],
        x: d.origin.x + g.x - start.x,
        y: d.origin.y + g.y - start.y,
      };
      // A folded frame moves its bar, and its cards move with it.
      if (target.collapsed[b.id]?.x != null)
        target.collapsed[b.id] = { x: g.x, y: g.y };
    } else if (d.kind === "tile") {
      const saved = state.tiles[b.id],
        t = final ? saved : { ...saved };
      target.tiles[b.id] = t;
      if (saved.frame) {
        // Measured from its frame, which stays where it is meanwhile.
        if (d.home) {
          target.frames[d.home.id] = { ...d.home.origin };
          Object.assign(t, geometry(g, d.home.origin));
        } else Object.assign(t, { w: g.w, h: g.h });
        t.last = { x: g.x, y: g.y };
        return;
      }
      if (!d.owner) {
        if (final) delete t.owner;
      } else if (target.projects && d.owner.frame)
        target.frames[d.owner.frame] = origin(d.owner);
      Object.assign(t, geometry(g, d.owner || undefined));
      t.last = { x: g.x, y: g.y };
    } else {
      target.pins[b.id] = true;
      const spots = target.projects ? target.grouped : target.positions,
        spot = geometry(g, d.origin);
      // A dropped thread stays out of the automatic flow when moved again.
      if (spots[b.id]?.free) spot.free = true;
      if (target.projects) {
        spots[b.id] = { ...spot, frame: d.frame };
        if (d.frame) target.frames[d.frame] = { ...d.origin };
      } else spots[b.id] = spot;
    }
  }
  // While dragging, lay the board out again from a copy of the saved state.
  // Wires, frames, attached panels and cards that make room all follow the
  // pointer, exactly as they will look after release.
  let previewRequest = 0;
  function preview() {
    previewRequest = 0;
    if (!drag?.g || !arranged) return;
    const next = {
      ...state,
      pins: { ...state.pins },
      positions: { ...state.positions },
      grouped: { ...state.grouped },
      frames: { ...state.frames },
      tiles: { ...state.tiles },
      collapsed: { ...state.collapsed },
    };
    commit(next, drag, false);
    surface = arrange(arranged.filtered, next, arranged.nodes, arranged.query);
    const move = (id, box) => {
      const el = elements.get(id);
      if (!el) return;
      el.box = box;
      place(el, box);
    };
    for (const h of surface.hubs) move("host:" + h.id, h);
    for (const f of surface.frames) move("group:" + f.id, f);
    for (const n of surface.cards) move(n.id, n);
    for (const t of surface.tiles) move(t.id, t);
    drawWires();
    placePanel();
  }
  dialog.onpointermove = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!moved && Math.hypot(dx, dy) < 5) return;
    if (!moved) dialog.setPointerCapture(e.pointerId);
    moved = true;
    auto = false;
    dialog.classList.add("panning");
    const { el, start, resize } = drag;
    if (!el) {
      x = drag.left + dx;
      y = drag.top + dy;
      requestTransform();
      return;
    }
    el.classList.add("moving");
    drag.g = resize
      ? {
          ...start,
          w: Math.max(266, start.w + dx / z),
          h: Math.max(el.matches(".node") ? H : 160, start.h + dy / z),
        }
      : { ...start, x: start.x + dx / z, y: start.y + dy / z };
    if (!previewRequest) previewRequest = requestAnimationFrame(preview);
  };
  dialog.onpointerup = dialog.onpointercancel = () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    cancelAnimationFrame(previewRequest);
    previewRequest = 0;
    // A click on empty canvas dismisses the popover. Panning keeps it open.
    if (!moved && !d.el) closePanel();
    dialog.classList.remove("panning");
    if (moved && d.el) {
      d.el.classList.remove("moving");
      if (d.g) {
        commit(state, d, true);
        save();
      }
    }
    if (!moved) queue();
    if (moved) {
      remember();
      render();
      requestAnimationFrame(() => (moved = false));
    }
  };
  window.addEventListener("resize", () => {
    if (dialog.open && auto) fit();
  });
}
