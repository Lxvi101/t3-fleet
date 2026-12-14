// One-click updates: compare this build with the latest GitHub release and
// run the documented install command on this Mac in a private T3 terminal.
export const releases =
  "https://api.github.com/repos/Lxvi101/t3-grid/releases/latest";
export const install =
  "curl -fsSL https://github.com/Lxvi101/t3-grid/releases/latest/download/install.sh | sh";
const every = 6 * 3600 * 1000;
const cacheKey = "fleet.update.v1";

const parts = (tag) =>
  String(tag || "")
    .replace(/^v/i, "")
    .split(/[.-]/)
    .slice(0, 3)
    .map((n) => parseInt(n, 10));
// Whether release `tag` is newer than `current`. Unknown versions never are.
export function newer(tag, current) {
  const a = parts(tag),
    b = parts(current);
  if (a.length < 2 || b.length < 2 || [...a, ...b].some(Number.isNaN))
    return false;
  for (let i = 0; i < 3; i++)
    if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  return false;
}

// The latest release, checked at most every few hours.
export async function latest(fetchImpl = fetch, now = Date.now()) {
  let cached = null;
  try {
    cached = JSON.parse(localStorage.getItem(cacheKey) || "null");
  } catch {}
  if (cached?.tag && now - cached.at < every) return cached;
  const response = await fetchImpl(releases, {
    headers: { Accept: "application/vnd.github+json" },
  });
  if (!response.ok) throw Error("GitHub answered " + response.status);
  const r = await response.json();
  const found = { tag: r.tag_name, url: r.html_url, at: now };
  try {
    localStorage.setItem(cacheKey, JSON.stringify(found));
  } catch {}
  return found;
}

// Install output: the step it's on, the error if it failed, and whether
// it's done. Steps are the installer's "==> " lines.
export function progress(data) {
  const lines = data
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
    .split(/[\r\n]+/)
    .map((l) => l.trim());
  let step = null,
    error = null,
    code = null;
  for (const line of lines) {
    const s = line.match(/^==> (.+)$/);
    if (s) step = s[1];
    const e = line.match(/^Error: (.+)$/);
    if (e) error = e[1];
    const d = line.match(/^FLEET_DONE=(\d+)$/);
    if (d) code = +d[1];
  }
  return { step, error, done: code != null, ok: code === 0 };
}

// Runs the installer on `env`. Calls `onChange` with progress until done.
export function runUpdate(api, env, onChange, timeout = 10 * 60000) {
  const { store, terminal, run } = api;
  const target = {
    threadId: crypto.randomUUID(),
    terminalId: "fleet-update-" + crypto.randomUUID(),
  };
  let opened = false,
    finished = false,
    off,
    timer,
    atom;
  const call = (op, input = {}) =>
    run(
      store,
      terminal[op],
      { environmentId: env, input: { ...target, ...input } },
      { reportFailure: false },
    );
  function end(result) {
    if (finished) return;
    finished = true;
    off?.();
    clearTimeout(timer);
    if (opened) void call("close", { deleteHistory: true }).catch(() => {});
    onChange(result);
  }
  const fail = (error) => end({ done: true, ok: false, error });
  function read() {
    const data = (store.get(atom)?.value?.output?.chunks ?? [])
      .map((c) => c.data)
      .join("");
    const p = progress(data);
    if (p.done) end(p.ok ? p : { ...p, error: p.error || "The update failed" });
    else if (!finished) onChange(p);
  }
  (async () => {
    timer = setTimeout(() => fail("The update took too long"), timeout);
    try {
      const opening = await call("open", { cwd: "/", cols: 240, rows: 24 });
      if (opening._tag !== "Success") return fail("Terminal unavailable");
      opened = true;
      const pid = opening.value?.pid;
      atom = terminal.observe({ environmentId: env, input: target });
      off = store.subscribe(atom, read);
      // Let the login shell start before writing.
      await new Promise((r) => setTimeout(r, 1200));
      if (finished) return;
      const sent = await call("write", {
        expectedPid: pid,
        data: " " + install + '; echo FLEET_""DONE=$?\r',
      });
      if (sent._tag !== "Success") fail("Couldn’t start the installer");
    } catch {
      fail("Terminal unavailable");
    }
  })();
  return () => fail("Stopped");
}
