import { test } from "node:test";
import assert from "node:assert/strict";
import { period, weeklyReport } from "../usage.js";

test("calendar periods include today and work across a year boundary", () => {
  const input = period(7, new Date(2026, 0, 2, 0, 1));
  assert.equal(input.sinceDay, "2025-12-27");
  assert.equal(input.untilDay, "2026-01-02");
});

test("weeklies preserve provider pools, quota accounts, remaining direction and missing data", () => {
  const hosts = [
    { id: "m", name: "Laptop", online: true },
    { id: "x", name: "Other", online: false },
  ];
  const html = weeklyReport(hosts, () => ({
    providers: [
      {
        driver: "claudeAgent",
        displayName: "Claude",
        usageLimits: {
          windows: [
            { kind: "weekly", label: "Weekly", usedPercent: 33 },
            { kind: "weekly", label: "Weekly · Fable", usedPercent: 100 },
            { kind: "session", label: "Five hour", usedPercent: 2 },
          ],
        },
      },
      { driver: "codex", enabled: true },
    ],
    usageLimitSources: [
      {
        label: "Proxy",
        accounts: [
          {
            driver: "antigravity",
            usageLimits: {
              windows: [{ label: "Gemini Models · Weekly", usedPercent: 85 }],
            },
          },
        ],
        quotaAccounts: [
          { label: "<Team>", windows: [{ label: "7-day", usedPercent: 7 }] },
        ],
      },
    ],
  }));
  for (const label of [
    "67%",
    "Claude · Fable",
    "0%",
    "Gemini Models",
    "15%",
    "93%",
    "&lt;Team&gt;",
    "Codex · No weekly quota reported",
    "Offline · Other",
  ])
    assert.ok(html.includes(label), label);
  assert.doesNotMatch(html, /Five hour|<Team>|undefined/);
});
