import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  quote,
  command,
  inspectScript,
  mergeScript,
  parseAnswer,
  readInfo,
  mergeMessage,
  worktrees,
} from "../worktree.js";

test("paths are passed as one quoted argument, never into the script", () => {
  assert.equal(quote("a b"), "'a b'");
  assert.equal(quote("it's"), "'it'\\''s'");
  for (const script of [inspectScript, mergeScript]) {
    assert.ok(!script.includes("'"), "no single quotes in the script");
    assert.ok(!script.includes("\\"), "no backslashes in the script");
  }
  assert.ok(command(inspectScript, "/x/it's").endsWith(" fleet '/x/it'\\''s'"));
});
test("answers are read from output, not from the echoed command", () => {
  const echo = " " + command(inspectScript, "/x") + "\r\n";
  assert.equal(parseAnswer(echo), undefined);
  const a = parseAnswer(
    echo +
      "\x1b[0mFLEET_TOP=/w\r\nFLEET_MAIN=/m\r\nFLEET_BRANCH=t3/x\r\nFLEET_BASE=main\r\nFLEET_MAINDIRTY=0\r\nFLEET_AHEAD=3\r\nFLEET_BEHIND=0\r\nFLEET_END\r\n",
  );
  const info = readInfo(a, 1);
  assert.deepEqual(info, {
    top: "/w",
    main: "/m",
    worktree: true,
    branch: "t3/x",
    base: "main",
    ahead: 3,
    behind: 0,
    mainDirty: 0,
    at: 1,
  });
  assert.equal(readInfo(null, 2).at, 2, "failures are timestamped so they aren't retried every frame");
  assert.equal(readInfo({ err: "missing" }, 3).error, "This folder no longer exists");
});
test("merge messages", () => {
  assert.equal(mergeMessage({ ok: "main" }, "t3/x"), "t3/x is merged into main.");
  assert.match(mergeMessage({ conflict: "2" }), /2 files conflict\. Nothing changed/);
  assert.match(mergeMessage({ err: "dirty" }), /uncommitted changes/);
  assert.match(mergeMessage(null), /didn’t answer/);
});

// The real scripts against a real repository with a linked worktree.
const git = (cwd, ...args) => execFileSync("git", ["-C", cwd, ...args], { encoding: "utf8" });
const run = (script, path) =>
  parseAnswer(execFileSync("/bin/sh", ["-c", command(script, path)], { encoding: "utf8" }));
test("inspect and merge a worktree", (t) => {
  const dir = mkdtempSync(join(tmpdir(), "fleet-wt-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const main = join(dir, "main's repo"),
    wt = join(dir, "work tree");
  execFileSync("git", ["init", "-q", "-b", "main", main]);
  const commit = (cwd, file, text) => {
    writeFileSync(join(cwd, file), text);
    git(cwd, "add", file);
    git(cwd, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-qm", file);
  };
  commit(main, "a.txt", "a");
  git(main, "worktree", "add", "-q", "-b", "t3/feat", wt);
  commit(wt, "b.txt", "b");

  const info = readInfo(run(inspectScript, wt));
  assert.equal(info.worktree, true);
  assert.equal(info.base, "main");
  assert.equal(info.branch, "t3/feat");
  assert.equal(info.ahead, 1);
  assert.equal(readInfo(run(inspectScript, main)).worktree, false);
  assert.equal(run(mergeScript, main).err, "main", "the project folder can't merge into itself");

  writeFileSync(join(main, "a.txt"), "edited");
  assert.equal(run(mergeScript, wt).err, "dirty");
  git(main, "checkout", "-q", "a.txt");

  assert.equal(run(mergeScript, wt).ok, "main");
  assert.equal(git(main, "rev-parse", "HEAD"), git(wt, "rev-parse", "HEAD"));
  assert.equal(readInfo(run(inspectScript, wt)).ahead, 0);

  commit(wt, "a.txt", "from worktree");
  commit(main, "a.txt", "from main");
  const before = git(main, "rev-parse", "HEAD");
  assert.equal(run(mergeScript, wt).conflict, "1");
  assert.equal(git(main, "rev-parse", "HEAD"), before, "a conflicting merge is backed out");
  assert.equal(git(main, "status", "--porcelain"), "");
});

test("the panel asks before merging and labels the folder", () => {
  const calls = [];
  const api = { terminal: {}, run: async () => (calls.push(1), {}), store: {}, loadShell: async () => ({}) };
  const config = () => ({ environment: { platform: { os: "darwin" } }, availableEditors: ["file-manager"] });
  let refreshed = 0;
  const w = worktrees(api, () => refreshed++, () => {}, {
    host: () => "Mac",
    config,
    icon: (n) => `<i>${n}</i>`,
  });
  const n = { env: "e", cwd: "/w/feat", worktree: true };
  assert.equal(w.label(n), "Git changes · worktree feat");
  assert.equal(w.label({ env: "e", cwd: "/p/app" }), "Git changes · project folder app");
  const html = w.content(n, false);
  assert.match(html, /Worktree · Mac/);
  assert.match(html, /data-git="copy"/);
  assert.ok(!html.includes('data-git="reveal"'), "no file manager while offline");
  assert.match(w.content(n, true), /data-git="reveal"[^>]*>.*Finder/);
  w.close();
});
