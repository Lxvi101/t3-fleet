export const esc = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
export function previewURL(input) {
  const value = input.trim();
  try {
    const url = new URL(
      /^https?:\/\//i.test(value) ? value : "http://" + value,
    );
    if (
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      url.origin === globalThis.location?.origin
    )
      return null;
    return url.href;
  } catch {
    return null;
  }
}
// localhost addresses a thread mentioned, newest first: links in the agent's
// messages, dev server banners in command output, and --port flags.
const local =
  /\b(?:https?:\/\/)?(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]):(\d{2,5})(\/[^\s"'`<>()[\]{}|\\^]*)?/gi;
const portFlag = /(?:--port|-p)[= ](\d{4,5})\b/g;
const text = (v) => (typeof v === "string" ? v : v == null ? "" : JSON.stringify(v));
export function citedURLs(projection, limit = 6) {
  const found = [];
  const add = (port, path = "/") => {
    if (!(+port > 0 && +port < 65536)) return;
    const url = previewURL("localhost:" + port + path.replace(/[.,;:!?'"]+$/, ""));
    if (url && !found.includes(url)) found.push(url);
  };
  const items = projection?.visibleTurnItems || [];
  for (let i = items.length - 1; i >= 0 && found.length < limit; i--) {
    const item = items[i]?.item || {};
    const all = [item.text, item.input, item.output, item.result, item.arguments]
      .map(text)
      .join("\n")
      .slice(-40000)
      .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "");
    for (const m of [...all.matchAll(local)].reverse()) add(m[1], m[2]);
    if (item.type === "command_execution")
      for (const m of [...text(item.input).matchAll(portFlag)].reverse()) add(m[1]);
  }
  return found.slice(0, limit);
}
export function activity(projection) {
  const lines = [];
  for (const { item } of (projection?.visibleTurnItems || []).slice(-100)) {
    if (item.type === "command_execution")
      lines.push(
        "$ " +
          item.input +
          "\n" +
          (item.output?.slice(-5000) ??
            (item.outputOmitted ? "[output omitted]" : "")),
      );
    if (item.type === "file_change")
      lines.push(
        "∆ " +
          (item.fileName || "Files changed") +
          (item.additions != null
            ? "  +" + item.additions + " −" + (item.deletions ?? 0)
            : ""),
      );
    if (item.type === "assistant_message" && item.text) lines.push(item.text);
  }
  return lines.join("\n\n").slice(-24000) || "Waiting for session output…";
}
export function usageFor(p, node) {
  if (!p) return;
  const provider = node.native
    ? p.providerThreads?.findLast((t) => t.ownerNodeId === node.ownerNodeId)
    : p.providerThreads?.find(
        (t) => t.id === p.thread?.activeProviderThreadId,
      ) || p.providerThreads?.findLast((t) => t.ownerNodeId == null);
  if (!provider && (node.native || p.providerThreads?.length)) return;
  let latest;
  for (const turn of p.providerTurns || []) {
    if (provider && turn.providerThreadId !== provider.id) continue;
    const u = turn.tokenUsage;
    if (
      u &&
      (!latest || Date.parse(u.updatedAt) >= Date.parse(latest.updatedAt))
    )
      latest = u;
  }
  const context = provider?.contextUsage;
  if (!latest && !context) return;
  return {
    ...context,
    ...latest,
    totalProcessedTokens: context?.totalProcessedTokens,
  };
}
export function contextBadge(u) {
  if (!Number.isFinite(u?.usedTokens) || !(u.maxTokens > 0)) return "";
  const percent = Math.round((100 * u.usedTokens) / u.maxTokens);
  return `<span class="context-size" title="Context window · ${u.usedTokens.toLocaleString()} of ${u.maxTokens.toLocaleString()} tokens">Context ${percent}%</span>`;
}
export function limits(config) {
  const groups = [];
  function add(name, windows) {
    if (!windows?.length) return;
    const rows = windows
      .filter((w) => Number.isFinite(w.usedPercent))
      .map((w) => {
        const pct = Math.min(100, Math.max(0, w.usedPercent));
        const reset = Date.parse(w.resetsAt);
        return `<div class="window"><span>${esc(w.label || w.kind)}</span><b>${Math.round(pct)}% used</b></div><meter min="0" max="100" value="${pct}"></meter>${reset ? "<small>" + (reset > Date.now() ? "Resets " : "Last reset ") + esc(new Date(reset).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" })) + "</small>" : ""}`;
      })
      .join("");
    if (rows) groups.push(`<h4>${esc(name)}</h4>${rows}`);
  }
  for (const p of config?.providers || [])
    add(p.displayName || p.instanceId || p.driver, p.usageLimits?.windows);
  for (const source of config?.usageLimitSources || []) {
    if (source.error)
      groups.push(`<small>${esc(source.label)} · Limits unavailable</small>`);
    for (const [i, a] of (source.accounts || []).entries())
      add(
        [source.label, a.driver + " " + (i + 1), a.plan]
          .filter(Boolean)
          .join(" · "),
        a.usageLimits?.windows,
      );
    for (const a of source.quotaAccounts || [])
      add(source.label + " · " + a.label, a.windows);
  }
  return groups.join("") || "<small>No provider limits reported</small>";
}
export function gitContent(n, result) {
  const data = result?.value,
    tree = data?.workingTree,
    pr = data?.pr || n.pr;
  if (data?.isRepo === false) return "No Git repository here";
  const delta = (f) =>
    `<b>+${esc(f.insertions)}</b><em>−${esc(f.deletions)}</em>`;
  return `<strong>${esc(data?.refName || n.branch || "Detached HEAD")}</strong>${
    pr?.number
      ? `<p title="${esc(pr.title)}">PR #${esc(pr.number)} · ${esc(pr.isDraft ? "draft" : pr.state)} ${esc(pr.title)}</p>`
      : ""
  }${
    tree
      ? `<div class="delta"><span>${tree.fileCount ?? tree.files.length} changed</span>${delta(tree)}</div>` +
        tree.files
          .map(
            (f) =>
              `<div class="delta"><span title="${esc(f.path)}">${esc(f.path)}</span>${delta(f)}</div>`,
          )
          .join("")
      : `<p>${!n.cwd ? "No workspace path" : result?._tag === "Failure" ? "Git status unavailable" : result === null ? "Machine offline" : "Reading working tree…"}</p>`
  }`;
}

// A dev server on another machine: T3's desktop app forwards its port to
// this Mac, as it does when you open a localhost link from that machine.
export async function reach(url, env, bridge = globalThis.window?.desktopBridge?.preview) {
  if (!env || !bridge?.forwardPort) return { url };
  const u = new URL(url),
    port = Number(u.port || (u.protocol === "https:" ? 443 : 80));
  if (await Promise.resolve(bridge.sharesLoopback?.(env)).catch(() => false))
    return { url };
  const open = await Promise.resolve(bridge.listPortForwards?.()).catch(() => []);
  let forward = (open || []).find(
    (f) => f.environmentId === env && f.remotePort === port,
  );
  if (!forward)
    try {
      forward = await bridge.forwardPort(env, port);
    } catch (error) {
      const text = String(error?.message || error);
      if (text.includes("LoopbackTunnelSameMachineError")) return { url };
      throw Error(
        text.includes("LoopbackTunnelUnavailableError")
          ? "This machine can't be reached right now. Try again once it reconnects."
          : text.replace(/^Error invoking remote method '[^']*':\s*(\w+Error:\s*)?/u, ""),
      );
    }
  u.hostname = "localhost";
  u.port = String(forward.localPort);
  return { url: u.href, port, local: forward.localPort };
}
export function previewPanel(el, tile, save, where = {}) {
  const remote = !!where.env && !!globalThis.window?.desktopBridge?.preview?.forwardPort;
  const place = where.host || "this Mac";
  el.innerHTML =
    '<form><input aria-label="Preview URL" placeholder="localhost:5173" autocomplete="off" spellcheck="false"><button>Load</button></form><div class="suggest" role="list" aria-label="Suggested addresses" hidden></div><small></small>';
  const form = el.querySelector("form"),
    input = form.querySelector("input"),
    chips = el.querySelector(".suggest"),
    hint = el.querySelector("small"),
    idle = () =>
      remote
        ? `Enter a localhost address on ${place}. T3 forwards it here.`
        : "Enter a local address on this Mac.";
  hint.textContent = idle();
  input.setAttribute(
    "aria-label",
    remote ? `Address on ${place}` : "Local preview URL",
  );
  let run = 0;
  async function load() {
    const url = previewURL(input.value);
    if (!url) {
      input.setCustomValidity(
        "Use localhost, 127.0.0.1 or [::1] without credentials, query or fragment.",
      );
      input.reportValidity();
      return;
    }
    input.value = url;
    where.used?.(url);
    if (tile.url !== url) {
      tile.url = url;
      save();
    }
    const mine = ++run;
    hint.hidden = false;
    hint.classList.remove("error");
    hint.textContent = remote ? `Connecting to ${place}…` : "";
    let target;
    try {
      target = await reach(url, where.env);
    } catch (error) {
      if (mine !== run) return;
      hint.textContent = error.message || "Couldn't forward this port.";
      hint.classList.add("error");
      return;
    }
    if (mine !== run) return;
    hint.textContent = target.local
      ? `${place} :${target.port} → this Mac :${target.local}`
      : "";
    hint.hidden = !target.local;
    hint.classList.toggle("via", !!target.local);
    const frame = document.createElement("iframe");
    frame.title = "Web preview";
    frame.setAttribute(
      "sandbox",
      "allow-scripts allow-same-origin allow-forms",
    );
    frame.referrerPolicy = "no-referrer";
    frame.src = target.url;
    el.querySelector("iframe")?.remove();
    el.append(frame);
    form.querySelector("button").textContent = "Reload";
  }
  form.onsubmit = (e) => {
    e.preventDefault();
    load();
  };
  input.oninput = () => {
    input.setCustomValidity("");
    form.querySelector("button").textContent = "Load";
  };
  // Suggestions: what's running there now, what the agent mentioned and
  // what you opened before. One click loads it.
  let suggested = [];
  const why = { running: "running", cited: "agent", recent: "recent" };
  function show(list) {
    suggested = list || [];
    chips.hidden = !suggested.length;
    if (suggested.length && !el.querySelector("iframe") && !hint.classList.contains("error"))
      hint.textContent = remote
        ? `Pick a suggestion, or enter a localhost address on ${place}.`
        : "Pick a suggestion, or enter a local address.";
    chips.innerHTML = suggested
      .slice(0, 6)
      .map((s) => {
        const u = new URL(s.url),
          label = ":" + u.port + (u.pathname === "/" ? "" : u.pathname);
        const tags = s.tags.map((t) => why[t]).filter(Boolean);
        return `<button type="button" role="listitem" data-url="${esc(s.url)}" class="${s.tags.includes("running") ? "up" : ""}" title="${esc([s.url, s.name, ...tags].filter(Boolean).join(" · "))}"><i></i><b>${esc(label)}</b><small>${esc([s.name, ...tags.filter((t) => t !== "running" || !s.name)].filter(Boolean).join(" · "))}</small></button>`;
      })
      .join("");
  }
  chips.onclick = (e) => {
    const b = e.target.closest("button[data-url]");
    if (!b) return;
    input.value = b.dataset.url;
    input.setCustomValidity("");
    load();
  };
  const first = !(tile.url && previewURL(tile.url));
  where.suggest?.((list) => {
    show(list);
    // Nothing chosen yet: offer the likeliest address.
    if (first && !input.value && list[0]) input.placeholder = list[0].url.replace(/^http:\/\//, "").replace(/\/$/, "");
  });
  if (!first) load();
}
async function screenshot(file) {
  if (
    !/^image\/(png|jpeg|webp)$/.test(file.type) ||
    file.size > 25 * 1024 * 1024
  )
    throw Error("Choose a PNG, JPEG or WebP under 25 MB.");
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bmp.width * scale));
  canvas.height = Math.max(1, Math.round(bmp.height * scale));
  canvas.getContext("2d").drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close();
  return canvas.toDataURL("image/webp", 0.82);
}
export function notePanel(el, tile, save, notify, button) {
  el.innerHTML = `<textarea aria-label="Note text" placeholder="Write a note or paste a screenshot…" spellcheck="true"></textarea><div class="tasks"></div><div class="pictures"></div><div class="note-tools"><button data-add>＋ Checklist</button>${button("image", "image", "Attach screenshot")}<input type="file" accept="image/png,image/webp,image/jpeg" hidden></div>`;
  const text = el.querySelector("textarea"),
    list = el.querySelector(".tasks"),
    photos = el.querySelector(".pictures"),
    file = el.querySelector("[type=file]");
  text.value = tile.text || "";
  text.oninput = () => {
    tile.text = text.value;
    save();
  };
  tile.tasks ??= [];
  tile.photos ??= [];
  function taskRow(t) {
    const row = document.createElement("div");
    row.innerHTML =
      '<input aria-label="Done" type="checkbox"><input aria-label="Task" placeholder="To do…"><button aria-label="Remove task">×</button>';
    const [check, input, remove] = row.children;
    check.checked = t.done;
    input.value = t.text;
    check.onchange = () => {
      t.done = check.checked;
      save();
    };
    input.oninput = () => {
      t.text = input.value;
      save();
    };
    input.onkeydown = (e) => {
      if (e.key === "Enter") addTask();
    };
    remove.onclick = () => {
      tile.tasks.splice(tile.tasks.indexOf(t), 1);
      row.remove();
      save();
    };
    list.append(row);
    return input;
  }
  function addTask() {
    const t = { text: "", done: false };
    tile.tasks.push(t);
    taskRow(t).focus();
    save();
  }
  el.querySelector("[data-add]").onclick = addTask;
  tile.tasks.forEach(taskRow);
  function paint() {
    photos.replaceChildren();
    for (const [i, src] of tile.photos.entries()) {
      if (!src.startsWith("data:image/webp;base64,")) continue;
      const row = document.createElement("div"),
        img = document.createElement("img");
      img.alt = "Attached screenshot";
      img.src = src;
      img.draggable = false;
      img.onclick = () => img.classList.toggle("expanded");
      row.innerHTML = '<button aria-label="Remove screenshot">×</button>';
      row.firstChild.onclick = () => {
        tile.photos.splice(i, 1);
        paint();
        save();
      };
      row.append(img);
      photos.append(row);
    }
  }
  paint();
  async function attach(f) {
    try {
      const src = await screenshot(f);
      tile.photos.push(src);
      if (!save()) {
        tile.photos.pop();
        return;
      }
      paint();
      el.scrollTop = el.scrollHeight;
    } catch (err) {
      notify(err.message);
    }
  }
  el.querySelector('[data-action="image"]').onclick = () => file.click();
  file.onchange = () => {
    if (file.files[0]) void attach(file.files[0]);
    file.value = "";
  };
  el.onpaste = (e) => {
    if (e.clipboardData.files[0]) {
      e.preventDefault();
      void attach(e.clipboardData.files[0]);
    }
  };
  el.ondragover = (e) => e.preventDefault();
  el.ondrop = (e) => {
    e.preventDefault();
    if (e.dataTransfer.files[0]) void attach(e.dataTransfer.files[0]);
  };
}
