import { readGraph, filterGraph, live, key, H } from "./graph.js";

import {
  arrange,
  newBoard,
  kept,
  geometry,
  storageKey,
  newTile,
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
  minus: '<path d="M5 12h14"/>',
  fit: '<path d="M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5"/>',
  jump: '<path d="M6 18 18 6M7 6h11v11"/>',
  folder:
    '<path d="M3 7V5a1 1 0 0 1 1-1h5l3 3h8a1 1 0 0 1 1 1v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z"/>',
  child: '<path d="M5 4v8q0 4 4 4h10m-5-5 5 5-5 5"/>',
  spark: '<path d="M3 12h4l3-9 4 18 3-9h4"/>',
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
  document.body.append(dialog);
  dialog.innerHTML = `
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
    <div class="notice" role="status" hidden></div>
    <div class="empty" hidden><strong></strong><button data-action="recent">Show last 24 hours</button></div>
    <footer><span class="summary"></span>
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
    noticeTimer;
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
  function watchGit(cards, tiles, online) {
    const wanted = new Map();
    for (const t of tiles)
      if (t.type === "git") {
        const n = cards.find((n) => n.id === t.owner);
        if (n?.cwd && online.has(n.env)) wanted.set(key(n.env, n.cwd), n);
      }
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

  function transform() {
    board.style.transform = `translate3d(${x}px,${y}px,0) scale(${z})`;
    dialog.style.backgroundPosition = `${x}px ${y}px`;
    dialog.style.backgroundSize = `${24 * z}px ${24 * z}px`;
    $('[data-action="reset"]').textContent = Math.round(z * 100) + "%";
    board.classList.toggle("overview", z < 0.52);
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

  let previousShape = "",
    previousHosts = "";
  function render() {
    if (!dialog.open || drag) return;
    try {
      const projections = new Map();
      for (const [id, s] of subscriptions)
        projections.set(id, store.get(s.atom)?.projection);
      const graph = readGraph(api, projections);
      const pins = kept(state);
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
      const filtered = filterGraph(
        graph,
        scope,
        search.value,
        Date.now(),
        machine.value,
        pins,
      );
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
          dialog.close();
          void router.navigate({
            to: "/$environmentId/$threadId",
            params: n.ref,
          });
        }
      };
      monitor.sync(graph.hosts);
      if (!$(".machines").hidden)
        update($(".machine-report"), monitor.report(graph.hosts, active));
      watchGit(surface.cards, surface.tiles, online);
      drawSurface(graph, projections, online);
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
    } catch (error) {
      console.error("Fleet graph", error);
      empty.hidden = false;
      $(".empty strong").textContent =
        "Fleet couldn't read this T3 build. " + error.message;
      $(".empty button").textContent = "Retry";
    }
  }
  function place(el, b) {
    el.style.transform = `translate(${b.x}px,${b.y}px)`;
    el.style.width = b.w + "px";
    el.style.height = b.h + "px";
  }
  function drawWires() {
    const shape = JSON.stringify(surface.paths);
    if (shape === previousShape) return;
    previousShape = shape;
    wires.innerHTML = surface.paths
      .map(
        (p) =>
          `<path data-color="${p.color}" d="${p.d}" class="${p.remote ? "remote" : p.active ? "lit" : ""}"/>`,
      )
      .join("");
  }
  function update(el, html) {
    if (el._html === html) return;
    el.innerHTML = html;
    el._html = html;
  }
  function locations() {
    return state.projects ? state.grouped : state.positions;
  }
  function origin(n) {
    return surface.frames.find((f) => f.id === n.projectKey)?.origin;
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
  function addTile(type, n) {
    const existing = Object.values(state.tiles).find(
      (t) => t.type === type && t.owner === n?.id,
    );
    if (existing && type !== "note") {
      removeTile(existing);
      return;
    }
    if (n) {
      locations()[n.id] = geometry(n, origin(n));
      if (state.projects) state.frames[n.projectKey] = origin(n);
    }
    const t = newTile(type, n, surface, {
      x: (dialog.clientWidth / 2 - x) / z,
      y: (dialog.clientHeight / 2 - y) / z,
    });
    if (n) t.last = { x: n.x + t.x, y: n.y + t.y };
    state.tiles[t.id] = t;
    if (!n) search.value = "";
    auto = false;
    save();
    render();
    const el = elements.get(t.id);
    if (el) {
      expose(el.box);
      el.querySelector("textarea,form input")?.focus({ preventScroll: true });
    }
  }
  function removeTile(t) {
    if (
      t.type === "note" &&
      (t.text || t.tasks?.length || t.photos?.length) &&
      !window.confirm("Delete this note and its attachments?")
    )
      return;
    delete state.tiles[t.id];
    if (t.owner && !kept(state).has(t.owner)) {
      delete state.positions[t.owner];
      delete state.grouped[t.owner];
    }
    save();
    render();
    const parent = elements.get(t.owner);
    if (parent) expose(parent.box);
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
        `<div class="bar"><button aria-expanded="${!f.folded}" aria-label="${f.folded ? "Expand" : "Collapse"} project">${svg("expand")}</button><strong>${esc(f.name)}</strong><small>${esc(f.host)} · ${f.count}</small></div>`,
      );
      el.querySelector("button").onclick = () => {
        state.collapsed[f.id] = !f.folded;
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
        el.innerHTML = `<div class="meta"><span class="status"></span><time></time>${svg("jump")}</div>
          <strong tabindex="0" role="link"></strong><p></p><div class="foot"></div>
          <div class="controls">${button("pin", "pin", "Pin to canvas")}${n.native ? "" : button("terminal", "command", "Session output") + button("git", "git", "Git changes") + button("preview", "preview", "Local web preview")}${button("attach", "note", "Attach note")}${n.native ? "" : button("browser", "browser", "View browser") + button("device", "device", "View device")}<div class="badge"></div></div><div class="resize" title="Resize"></div>`;
        el.onclick = (e) => {
          if (moved) return;
          const b = e.target.closest("button"),
            card = el.box;
          if (b) {
            const a = b.dataset.action;
            if (a === "pin") {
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
                locations()[card.id] = geometry(card, origin(card));
              }
              save();
              render();
            } else addTile(a === "attach" ? "note" : a, card);
          } else if (!e.target.closest(".resize,.badge")) {
            dialog.close();
            void router.navigate({
              to: "/$environmentId/$threadId",
              params: card.ref,
            });
          }
        };
        el.querySelector("strong").onkeydown = (e) => {
          if (e.key === "Enter") e.target.click();
        };
      }
      el.dataset.state = s;
      el.classList.toggle("context", n.context);
      el.classList.toggle("top-port", !!n.topPort);
      el.title = [
        n.title,
        n.branch,
        n.host,
        n.native ? "Open parent thread" : "Click to open · Drag to pin",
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
        if (a !== "attach")
          b.setAttribute(
            "aria-pressed",
            String(
              a === "pin"
                ? pinned
                : surface.tiles.some((t) => t.owner === n.id && t.type === a),
            ),
          );
      }
    }
    for (const b of surface.tiles) {
      const t = state.tiles[b.id],
        n = graph.nodes.get(t.owner);
      const el = draw(
        t.id,
        "tile " + (isScreen(t.type) ? "screen" : t.type),
        b,
      );
      const labels = {
        browser: "Browser",
        device: "Device",
        terminal: "Session output",
        preview: "Web preview",
        git: "Git changes",
        note: "Note",
      };
      if (!el.firstChild) {
        el.innerHTML = `<div class="bar">${svg(t.type === "terminal" ? "command" : t.type)}<strong>${labels[t.type]}</strong><small></small>${button("dismiss", "close", t.type === "note" ? "Delete note" : "Close panel")}</div><div class="body"></div><div class="resize" title="Resize"></div>`;
        el.querySelector(".bar button").onclick = () => removeTile(t);
        const body = el.querySelector(".body");
        if (isScreen(t.type)) el.screen = screenPanel(body, api, t.type);
        if (t.type === "preview") previewPanel(body, t, save);
        if (t.type === "note") notePanel(body, t, save, notify, button);
      }
      const body = el.querySelector(".body");
      el.screen?.sync(n?.ref, feeds.get(t.owner)?.[t.type] || []);
      update(el.querySelector(".bar small"), esc(n?.title || ""));
      if (t.type === "terminal") {
        const output = activity(projections.get(t.owner));
        if (body.textContent !== output) {
          const follow =
            body.scrollTop + body.clientHeight >= body.scrollHeight - 20;
          body.textContent = output;
          if (follow) body.scrollTop = body.scrollHeight;
        }
      }
      if (t.type === "git") {
        const sub = gitSubs.get(key(n.env, n.cwd));
        update(body, gitContent(n, sub ? store.get(sub.atom) : null));
      }
    }
    for (const [id, el] of elements)
      if (!used.has(id)) {
        el.screen?.stop();
        el.remove();
        elements.delete(id);
      }
  }

  trigger.onclick = () => {
    if (dialog.open) return;
    dialog.showModal();
    try {
      state = Object.assign(
        newBoard(),
        JSON.parse(localStorage.getItem(storageKey) || "{}"),
      );
    } catch {
      notify("Couldn’t read the saved canvas.");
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
    flushView();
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
    note: () => addTile("note"),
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
    if (e.key === "Escape") {
      e.preventDefault();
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
        transform();
        remember();
      }
    },
    { passive: false },
  );
  dialog.onpointerdown = (e) => {
    moved = false;
    if (
      e.button !== 0 ||
      e.target.closest("header,footer,.empty,aside,button,.body")
    )
      return;
    const el = e.target
      .closest(".node,.tile,.frame .bar")
      ?.closest(".node,.tile,.frame");
    const b = el?.box;
    drag = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      left: x,
      top: y,
      el,
      b,
      start: b && geometry(b),
      resize: e.target.matches(".resize"),
      followers: [],
    };
    if (el) {
      for (const [id, other] of elements) {
        if (el === other) continue;
        const obj = other.box;
        if (
          (el.matches(".node") && obj.owner === b.id) ||
          (el.matches(".frame") &&
            (obj.projectKey === b.id ||
              surface.cards.some(
                (n) => n.id === obj.owner && n.projectKey === b.id,
              )))
        )
          drag.followers.push([other, geometry(obj)]);
      }
    }
  };
  dialog.onpointermove = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y;
    if (!moved && Math.hypot(dx, dy) < 5) return;
    if (!moved) dialog.setPointerCapture(e.pointerId);
    moved = true;
    auto = false;
    dialog.classList.add("panning");
    const { el, b, start, followers, resize } = drag;
    if (!el) {
      x = drag.left + dx;
      y = drag.top + dy;
      transform();
      return;
    }
    el.classList.add("moving");
    if (resize) {
      b.w = Math.max(266, start.w + dx / z);
      b.h = Math.max(el.matches(".node") ? H : 160, start.h + dy / z);
    } else {
      b.x = start.x + dx / z;
      b.y = start.y + dy / z;
      for (const [child, initial] of followers)
        place(child, {
          ...initial,
          x: initial.x + dx / z,
          y: initial.y + dy / z,
        });
    }
    place(el, b);
  };
  dialog.onpointerup = dialog.onpointercancel = () => {
    if (!drag) return;
    const { el, b, start } = drag;
    drag = null;
    dialog.classList.remove("panning");
    if (moved && el) {
      el.classList.remove("moving");
      if (el.matches(".frame")) {
        state.frames[b.id] = {
          x: b.origin.x + b.x - start.x,
          y: b.origin.y + b.y - start.y,
        };
      } else if (el.matches(".tile")) {
        const t = state.tiles[b.id],
          owner = surface.cards.find((n) => n.id === t.owner);
        if (!owner) delete t.owner;
        else if (state.projects) state.frames[owner.projectKey] = origin(owner);
        Object.assign(t, geometry(b, owner));
        t.last = { x: b.x, y: b.y };
      } else {
        state.pins[b.id] = true;
        locations()[b.id] = geometry(b, origin(b));
        if (state.projects) state.frames[b.projectKey] = origin(b);
      }
      save();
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
