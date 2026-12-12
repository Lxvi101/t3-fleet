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
const short = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 1,
});
export function tokens(u) {
  if (!u) return "";
  const summary = [];
  for (const [field, label] of [
    ["usedTokens", "context"],
    ["maxTokens", "capacity"],
    ["inputTokens", "input"],
    ["outputTokens", "output"],
    ["cachedInputTokens", "cached"],
    ["totalProcessedTokens", "processed"],
  ])
    if (Number.isFinite(u[field]))
      summary.push(u[field].toLocaleString() + " " + label);
  const title = summary.join(" · ");
  if (!Number.isFinite(u.usedTokens)) return "";
  return `<span class="tokens" title="${esc(title)}">${short.format(u.usedTokens)}${u.maxTokens ? " / " + short.format(u.maxTokens) : " ctx"}</span>`;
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
    for (const [i, a] of (source.accounts || []).entries())
      add(
        source.label + " · " + a.driver + " " + (i + 1),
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

export function previewPanel(el, tile, save) {
  el.innerHTML =
    '<form><input aria-label="Local preview URL" placeholder="localhost:5173" autocomplete="off" spellcheck="false"><button>Load</button></form><small>Enter a local address on this Mac. Use a forwarded port for other machines.</small>';
  const form = el.querySelector("form"),
    input = form.querySelector("input"),
    hint = el.querySelector("small");
  input.value = tile.url || "";
  function load() {
    const url = previewURL(input.value);
    if (!url) {
      input.setCustomValidity(
        "Use localhost, 127.0.0.1 or [::1] without credentials, query or fragment.",
      );
      input.reportValidity();
      return;
    }
    input.value = url;
    if (tile.url !== url) {
      tile.url = url;
      save();
    }
    hint.hidden = true;
    const frame = document.createElement("iframe");
    frame.title = "Local web preview";
    frame.setAttribute(
      "sandbox",
      "allow-scripts allow-same-origin allow-forms",
    );
    frame.referrerPolicy = "no-referrer";
    frame.src = url;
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
  if (tile.url && previewURL(tile.url)) load();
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
