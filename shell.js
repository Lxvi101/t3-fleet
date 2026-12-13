// A real shell on any connected machine, drawn with T3's own terminal renderer.
// The shell belongs to T3's terminal service: closing Fleet only detaches the
// view, so the shell keeps running and reattaches when Fleet opens again.
// Only removing the node from the canvas ends the shell.
export const canShell = (api) =>
  !!(api.terminal?.attach && api.run && api.loadTerminal);

export function newShell(env, cwd, label) {
  return {
    id: crypto.randomUUID(),
    type: "shell",
    env,
    cwd,
    label,
    threadId: "fleet-shell-" + crypto.randomUUID(),
    terminalId: "fleet",
  };
}

export function shellPanel(body, api, tile) {
  body.innerHTML =
    '<div class="shell-view"></div><div class="shell-state" role="status" hidden><span></span><button>Restart</button></div>';
  const view = body.querySelector(".shell-view"),
    status = body.querySelector(".shell-state"),
    restart = status.querySelector("button");
  const target = { threadId: tile.threadId, terminalId: tile.terminalId };
  const call = (op, input) =>
    api.run(
      api.store,
      api.terminal[op],
      { environmentId: tile.env, input: { ...target, ...input } },
      { reportFailure: false },
    );
  let term,
    off,
    atom,
    written = null,
    wantFocus = false,
    stopped = false,
    online = false,
    size = { cols: 100, rows: 28 };
  const say = (text, canRestart = false) => {
    status.hidden = !text;
    status.querySelector("span").textContent = text || "";
    restart.hidden = !canRestart;
  };
  function paint() {
    const result = api.store.get(atom);
    if (result?._tag === "Failure") return say("Terminal unavailable", true);
    const buffer = result?.value;
    if (!buffer || !term) return;
    const out = buffer.output;
    const chunks = out?.chunks ?? [];
    const first = chunks[0]?.startOffset ?? out?.nextOffset ?? 0;
    if (written == null || written < first) {
      // First paint or T3 trimmed history we haven't drawn: redraw it all.
      term.resetAndWrite(chunks.map((c) => c.data).join(""));
    } else {
      const fresh = chunks
        .filter((c) => c.startOffset + c.data.length > written)
        .map((c) => c.data.slice(Math.max(0, written - c.startOffset)))
        .join("");
      if (fresh) term.write(fresh);
    }
    written = out?.nextOffset ?? written;
    if (buffer.status === "exited") say("Shell exited", true);
    else if (buffer.status === "error")
      say(buffer.error || "Terminal unavailable", true);
    else if (online) say("");
  }
  function attach(restartIfNotRunning = false) {
    off?.();
    written = null;
    atom = api.terminal.attach({
      environmentId: tile.env,
      input: { ...target, cwd: tile.cwd, ...size, restartIfNotRunning },
    });
    off = api.store.subscribe(atom, paint);
    paint();
  }
  restart.onclick = () => attach(true);
  function focus() {
    wantFocus = !term;
    view.querySelector("textarea")?.focus({ preventScroll: true });
  }
  const send = (data, extra) => {
    if (data || extra?.binary) void call("write", { data, ...extra }).catch(() => {});
  };
  api
    .loadTerminal()
    .then(({ renderer, theme }) =>
      renderer.create(view, {
        theme: theme(view),
        font: { size: 12.5 },
        onData: (data) => send(data),
        onBinary: (data) => send(data, { binary: true }),
        onReply: (data) => send(data, { reply: true }),
        onResize: (cols, rows) => {
          size = { cols, rows };
          void call("resize", size).catch(() => {});
        },
        onSelectionChange: () => {},
        beforeKey: () => true,
        onLinkActivate: (url) => {
          if (/^https?:\/\//i.test(url)) window.open(url, "_blank", "noopener");
        },
      }),
    )
    .then((handle) => {
      if (stopped) return handle.dispose();
      term = handle;
      if (online) attach();
      if (wantFocus) focus();
    })
    .catch(() => say("Couldn’t load T3’s terminal renderer"));
  return {
    sync(isOnline) {
      if (isOnline === online) return;
      online = isOnline;
      if (!online) {
        off?.();
        off = null;
        say("Machine offline");
      } else if (term) attach();
    },
    focus,
    // Leaving Fleet detaches the view. The shell keeps running.
    stop() {
      stopped = true;
      off?.();
      term?.dispose();
      term = null;
    },
    // Removing the node from the canvas ends the shell.
    kill() {
      this.stop();
      void call("close", { deleteHistory: true }).catch(() => {});
    },
  };
}
