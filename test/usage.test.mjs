import { test } from "node:test";
import assert from "node:assert/strict";
import { period, weeklyReport, accounts, rings } from "../usage.js";

test("calendar periods include today and work across a year boundary", () => {
  const input = period(7, new Date(2026, 0, 2, 0, 1));
  assert.equal(input.sinceDay, "2025-12-27");
  assert.equal(input.untilDay, "2026-01-02");
});

test("limits list every account once, with pools, sessions and why one can't be read", () => {
  const hosts = [
    { id: "m", name: "Laptop", online: true },
    { id: "n", name: "Mini", online: true },
    { id: "x", name: "Other", online: false },
  ];
  const now = Date.parse("2026-12-14T10:00:00Z");
  const claude = (used, checkedAt) => ({
    driver: "claudeAgent",
    instanceId: "claudeAgent",
    displayName: "Claude",
    enabled: true,
    installed: true,
    auth: { email: "Me@Example.com", label: "Max" },
    usageLimits: {
      checkedAt,
      windows: [
        { id: "seven_day", kind: "weekly", label: "Weekly", usedPercent: used, resetsAt: "2026-12-15T18:00:00Z" },
        { id: "seven_day_fable", kind: "weekly", label: "Weekly · Fable", usedPercent: 100 },
        { id: "five_hour", kind: "session", label: "Session", usedPercent: 2, resetsAt: "2026-12-14T13:30:00Z" },
      ],
    },
  });
  const config = {
    m: {
      providers: [
        claude(59, "2026-12-14T09:59:00Z"),
        { driver: "codex", instanceId: "codex", enabled: true, installed: true, auth: { email: "work@example.com" }, usageLimits: { checkedAt: "2026-12-14T09:00:00Z", windows: [], needsUsageAccess: true } },
        { driver: "cursor", instanceId: "cursor", enabled: false },
      ],
      usageLimitSources: [
        {
          id: "proxy",
          label: "Proxy",
          accounts: [{ id: "a1", driver: "antigravity", usageLimits: { windows: [{ label: "Gemini Models · Weekly", usedPercent: 85 }] } }],
          quotaAccounts: [{ label: "<Team>", windows: [{ label: "7-day", usedPercent: 7 }] }],
        },
      ],
    },
    // The same Claude login on another machine, read earlier: one account.
    n: { providers: [claude(20, "2026-12-11T09:00:00Z")] },
  };
  const list = accounts(hosts, (id) => config[id]);
  const mine = list.filter((a) => a.provider === "Claude");
  assert.equal(mine.length, 1);
  assert.deepEqual(mine[0].machines, ["Laptop", "Mini"]);
  assert.equal(mine[0].weekly.left, 0, "the tightest weekly pool");
  assert.equal(mine[0].windows.find((w) => w.label === "Weekly").left, 41, "the newest reading wins");
  assert.equal(list.some((a) => a.driver === "cursor"), false, "disabled providers are left out");
  const html = weeklyReport(hosts, (id) => config[id], now);
  for (const label of ["41%", "Weekly · Fable", "Session", "98%", "Resets in 3h 30m", "Gemini Models", "15%", "93%", "&lt;Team&gt;", "Me@Example.com · Max", "Laptop, Mini", "T3 needs access", "Offline · Other", "3 of 4 accounts reporting"])
    assert.ok(html.includes(label), label);
  assert.doesNotMatch(html, /<Team>|undefined|NaN/);
  // The header strip: one ring per account, emptied as used. An account
  // without a reading gets a dashed ring.
  const strip = rings(list, now);
  assert.equal((strip.match(/class="fleet-ring/g) || []).length, 4);
  assert.equal((strip.match(/unread-limit/g) || []).length, 1);
  assert.match(strip, /Claude · Me@Example.com · 0% left this week/);
});

test("unnamed accounts with the same limits are one account, and T3's logos are used", async () => {
  const { setProviderIcons } = await import("../usage.js");
  const at = (h) => new Date(Date.parse("2026-12-14T10:00:00Z") + h * 3600e3).toISOString();
  const ag = (instanceId, used, reset) => ({
    driver: "antigravity",
    instanceId,
    displayName: instanceId === "antigravity" ? "Antigravity" : "Antigravity Bergers",
    enabled: true,
    installed: true,
    usageLimits: { windows: [{ kind: "weekly", label: "Gemini Models", usedPercent: used, resetsAt: reset }, { kind: "weekly", label: "Claude and GPT models", usedPercent: 0 }] },
  });
  const hosts = [{ id: "m", name: "MacBook", online: true }, { id: "n", name: "Mac mini", online: true }];
  const config = {
    m: { providers: [ag("antigravity", 12.2, at(30)), ag("bergers", 0.1, at(110))] },
    n: { providers: [ag("antigravity", 0.1, at(110.1)), ag("bergers", 0.6, at(110))] },
  };
  const list = accounts(hosts, (id) => config[id]);
  assert.equal(list.length, 2, "two Antigravity accounts, not four");
  assert.deepEqual(list.map((a) => a.machines.join(", ")).sort(), ["MacBook", "MacBook, Mac mini"]);
  setProviderIcons({ antigravity: { svg: '<svg viewBox="0 0 128 128" fill="currentColor"><image href="data:image/png;base64,AA" width="128" height="128"/></svg>', color: "#5b87bf" } });
  const strip = rings(list);
  assert.match(strip, /<svg x="6.4" y="6.4" width="11.2" height="11.2" style="color:#5b87bf" viewBox="0 0 128 128"/);
  setProviderIcons({});
});
test("one Codex login on three machines is one ring, even when two can't read it", () => {
  const hosts = ["a", "b", "c"].map((id) => ({ id, name: id.toUpperCase(), online: true }));
  const codex = (extra) => ({ driver: "codex", instanceId: "codex", enabled: true, installed: true, ...extra });
  const config = {
    a: { providers: [codex({ auth: { email: "me@example.com", workspaceId: "ws1" }, usageLimits: { windows: [{ kind: "weekly", label: "Weekly", usedPercent: 58 }] } })] },
    b: { providers: [codex({ auth: { email: "me@example.com" }, usageLimits: { windows: [], needsUsageAccess: true } })] },
    c: { providers: [codex({ usageLimits: { windows: [] } })] },
  };
  const list = accounts(hosts, (id) => config[id]);
  assert.equal(list.length, 1);
  assert.deepEqual(list[0].machines, ["A", "B", "C"]);
  assert.equal(list[0].weekly.left, 42);
});
