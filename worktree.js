import { esc } from "./panels.js";
import { runOnce } from "./resources.js";

// Where a thread works: its folder on its machine, whether that's the
// project folder or a Git worktree of it, and a way to merge a worktree's
// commits into the branch the project folder has checked out (usually main).

// One argument for a POSIX shell. Also read correctly by fish, which keeps
// \' outside quotes as a quote.
export const quote = (s) => "'" + String(s).replaceAll("'", "'\\''") + "'";

// Both scripts run in /bin/sh with the thread's folder as $1. No thread data is
// written into the script itself. Markers are split ("FLEET_""X") so the
// shell's echo of the command is never read as an answer. The scripts avoid
// single quotes and backslashes, so they survive any login shell's quoting.
const enter = `export GIT_EDITOR=true GIT_TERMINAL_PROMPT=0 GIT_OPTIONAL_LOCKS=0; cd "$1" 2>/dev/null || { echo "FLEET_""ERR=missing"; echo "FLEET_""END"; exit 0; }; top=$(git rev-parse --show-toplevel 2>/dev/null) || { echo "FLEET_""ERR=norepo"; echo "FLEET_""END"; exit 0; }; main=$(git worktree list --porcelain | sed -n "1s/^worktree //p"); br=$(git symbolic-ref -q --short HEAD); base=$(git -C "$main" symbolic-ref -q --short HEAD); dirty=$(git -C "$main" status --porcelain --untracked-files=no | wc -l | tr -d " ");`;
export const inspectScript =
  enter +
  ` echo "FLEET_""TOP=$top"; echo "FLEET_""MAIN=$main"; echo "FLEET_""BRANCH=$br"; echo "FLEET_""BASE=$base"; echo "FLEET_""MAINDIRTY=$dirty"; if [ "$top" != "$main" ] && [ -n "$base" ]; then echo "FLEET_""AHEAD=$(git rev-list --count "$base..HEAD")"; echo "FLEET_""BEHIND=$(git rev-list --count "HEAD..$base")"; fi; echo "FLEET_""END"`;
// Merges this worktree's HEAD into the project folder's branch. It refuses
// when the project folder has uncommitted changes, and backs out of a merge
// that conflicts, so a failed merge leaves both folders as they were.
export const mergeScript =
  enter +
  ` if [ "$top" = "$main" ]; then echo "FLEET_""ERR=main"; elif [ -z "$base" ]; then echo "FLEET_""ERR=detached"; elif [ "$dirty" != 0 ]; then echo "FLEET_""ERR=dirty"; else ref=$(git rev-parse HEAD); cd "$main" && if out=$(git merge --no-edit -m "Merge \${br:-$ref} into $base" "$ref" 2>&1); then echo "FLEET_""OK=$base"; elif git rev-parse -q --verify MERGE_HEAD >/dev/null; then n=$(git diff --name-only --diff-filter=U | wc -l | tr -d " "); git merge --abort >/dev/null 2>&1; echo "FLEET_""CONFLICT=$n"; else printf "%s" "$out" | tail -n 1 | sed "s/^/FLEET_""FAIL=/"; echo; fi; fi; echo "FLEET_""END"`;
export const command = (script, path) =>
  "/bin/sh -c " + quote(script) + " fleet " + quote(path);

export function parseAnswer(data) {
  const out = {};
  for (const raw of data.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "").split(/[\r\n]+/)) {
    const line = raw.trim();
    if (line === "FLEET_END") return out;
    const m = line.match(/^FLEET_([A-Z]+)=(.*)$/);
    if (m) out[m[1].toLowerCase()] = m[2];
  }
  return undefined;
}
// The inspect answer as numbers and flags.
export function readInfo(a, at = Date.now()) {
  if (!a) return { error: "No answer from the machine", at };
  if (a.err)
    return {
      error:
        a.err === "missing"
          ? "This folder no longer exists"
          : "Not a Git repository",
      at,
    };
  const n = (v) => (v == null || v === "" ? null : Number(v));
  return {
    top: a.top,
    main: a.main,
    worktree: !!a.top && !!a.main && a.top !== a.main,
    branch: a.branch || null,
    base: a.base || null,
    ahead: n(a.ahead),
    behind: n(a.behind),
    mainDirty: n(a.maindirty) || 0,
    at,
  };
}
export function mergeMessage(a, branch) {
  if (!a) return "The machine didn’t answer. Check the project folder before trying again.";
  const what = branch || "This worktree";
  if (a.ok) return what + " is merged into " + a.ok + ".";
  if (a.conflict)
    return (
      "Merge stopped: " +
      a.conflict +
      (a.conflict === "1" ? " file conflicts" : " files conflict") +
      ". Nothing changed. Ask the agent to merge the base branch into its branch first."
    );
  if (a.err === "dirty")
    return "The project folder has uncommitted changes. Commit or stash them there first.";
  if (a.err === "detached")
    return "The project folder isn’t on a branch, so there’s nothing to merge into.";
  if (a.err === "main") return "This thread works in the project folder itself.";
  if (a.err === "missing") return "This folder no longer exists.";
  if (a.err === "norepo") return "This folder isn’t a Git repository.";
  return "Couldn’t merge. " + (a.fail || "");
}

const fileManager = { darwin: "Finder", windows: "File Explorer" };
const folderName = (path) =>
  String(path || "").replace(/[\\/]+$/, "").split(/[\\/]/).pop() || path;
const plural = (n, one, many = one + "s") => n + " " + (n === 1 ? one : many);

// `host(env)` gives the machine's name, `config(env)` T3's config for it.
export function worktrees(api, refresh, notify, { host, config, icon }) {
  const info = new Map(),
    pending = new Set(),
    merging = new Set(),
    confirming = new Map();
  let shell = null;
  const keyOf = (n) => JSON.stringify([n.env, n.cwd]);
  const osOf = (env) => config(env)?.environment?.platform?.os;
  const canRun = (n) =>
    !!api.terminal && !!api.run && ["darwin", "linux"].includes(osOf(n.env));
  const canReveal = (n) =>
    !!api.loadShell &&
    !!api.run &&
    (config(n.env)?.availableEditors || []).includes("file-manager");
  function inspect(n, force) {
    const id = keyOf(n);
    if (pending.has(id) || !canRun(n)) return;
    const seen = info.get(id);
    if (!force && seen && Date.now() - seen.at < 30000) return;
    pending.add(id);
    runOnce(api, n.env, command(inspectScript, n.cwd), parseAnswer).then((a) => {
      pending.delete(id);
      info.set(id, readInfo(a));
      refresh();
    });
  }
  async function merge(n) {
    const id = keyOf(n),
      seen = info.get(id);
    if (merging.has(id) || !canRun(n)) return;
    // The first click asks; a second click within a few seconds merges.
    if (!confirming.has(id)) {
      confirming.set(
        id,
        setTimeout(() => {
          confirming.delete(id);
          refresh();
        }, 4000),
      );
      refresh();
      return;
    }
    clearTimeout(confirming.get(id));
    confirming.delete(id);
    merging.add(id);
    refresh();
    const a = await runOnce(api, n.env, command(mergeScript, n.cwd), parseAnswer, 120000);
    merging.delete(id);
    notify(mergeMessage(a, seen?.branch || n.branch));
    inspect(n, true);
    refresh();
  }
  async function reveal(n) {
    try {
      shell ||= await api.loadShell();
      const result = await api.run(
        api.store,
        shell.openInEditor,
        { environmentId: n.env, input: { cwd: n.cwd, editor: "file-manager" } },
        { reportFailure: false },
      );
      if (result?._tag !== "Success") throw Error();
    } catch {
      notify("Couldn’t open " + folderName(n.cwd) + " on " + host(n.env) + ".");
    }
  }
  function copy(n) {
    navigator.clipboard
      ?.writeText(n.cwd)
      .then(() => notify("Copied " + n.cwd))
      .catch(() => notify("Couldn’t copy the path."));
  }
  function act(action, n) {
    if (!n?.cwd) return;
    if (action === "merge") merge(n);
    else if (action === "reveal") reveal(n);
    else if (action === "copy") copy(n);
    else if (action === "recheck") inspect(n, true);
  }
  // A short label for the card's Git button.
  function label(n) {
    if (!n?.cwd) return "Git changes";
    const seen = info.get(keyOf(n));
    const kind = (seen?.worktree ?? n.worktree) ? "worktree" : "project folder";
    return "Git changes · " + kind + " " + folderName(n.cwd);
  }
  // The top of the Git panel. `online` tells whether its machine is reachable.
  function content(n, online) {
    if (!n?.cwd) return "";
    const id = keyOf(n);
    if (online) inspect(n);
    const seen = info.get(id);
    const worktree = seen?.worktree ?? !!n.worktree;
    const os = osOf(n.env);
    const where = fileManager[os] || "Files";
    const tools =
      (canReveal(n) && online
        ? `<button data-git="reveal" title="Open this folder in ${esc(where)} on ${esc(host(n.env))}">${icon("folder")}<span>${esc(where)}</span></button>`
        : "") +
      `<button data-git="copy" title="Copy path" aria-label="Copy path">${icon("copy")}</button>`;
    const head = `<div class="ex-head">${icon(worktree ? "child" : "folder")}<div><strong title="${esc(n.cwd)}">${esc(folderName(n.cwd))}</strong><small title="${esc(n.cwd)}">${esc([worktree ? "Worktree" : "Project folder", host(n.env)].filter(Boolean).join(" · "))}</small></div><span class="wt-tools">${tools}</span></div>`;
    let body = "";
    if (!online) body = "";
    else if (!canRun(n))
      body = worktree
        ? `<small class="ex-hint">Merging needs T3’s terminal on a macOS or Linux machine.</small>`
        : "";
    else if (!seen)
      body = `<span class="ex-state off">Checking against the project folder…</span>`;
    else if (seen.error)
      body = `<span class="ex-state off">${esc(seen.error)}</span>`;
    else if (!seen.worktree)
      body = `<small class="ex-hint">Works in the project folder${seen.branch ? " on " + esc(seen.branch) : ""}. Changes land there directly.</small>`;
    else if (!seen.base)
      body = `<span class="ex-state off">The project folder isn’t on a branch</span>`;
    else {
      const base = esc(seen.base);
      const into = `<small class="ex-hint" title="${esc(seen.main)}">Project folder: ${esc(folderName(seen.main))} on <b>${base}</b>${seen.behind ? " · " + plural(seen.behind, "newer commit") + " there" : ""}</small>`;
      if (merging.has(id))
        body = `<div class="wt-merge"><span class="ex-state off">Merging into ${base}…</span></div>${into}`;
      else if (!seen.ahead)
        body = `<div class="wt-merge"><span class="ex-state ok">${icon("check")}Nothing to merge into ${base}</span></div>${into}`;
      else {
        const ask = confirming.has(id);
        const blocked = seen.mainDirty > 0;
        body = `<div class="wt-merge"><span class="ex-state warn">${plural(seen.ahead, "commit")} not in ${base}</span><button data-git="merge" class="${ask ? "confirm" : ""}" ${blocked ? "disabled" : ""} title="${blocked ? "The project folder has uncommitted changes. Commit or stash them first." : "Merge this worktree’s commits into " + base + " in the project folder"}">${icon("merge")}<span>${ask ? "Merge " + plural(seen.ahead, "commit") + "?" : "Merge into " + base}</span></button></div>${into}${blocked ? `<small class="ex-hint warn">The project folder has ${plural(seen.mainDirty, "uncommitted change")}. Commit or stash them there first.</small>` : ""}`;
      }
    }
    return `<section class="wt">${head}${body}</section>`;
  }
  return {
    act,
    content,
    label,
    close() {
      for (const t of confirming.values()) clearTimeout(t);
      confirming.clear();
    },
  };
}
