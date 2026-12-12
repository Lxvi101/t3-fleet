import { esc, limits } from "./panels.js";

const compact = new Intl.NumberFormat("en", {
  notation: "compact",
  maximumFractionDigits: 2,
});
const usd = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
});
const count = (n) =>
  `<span title="${n.toLocaleString()} tokens">${compact.format(n)}</span>`;
const price = (n) => (n > 0 && n < 0.01 ? "&lt;$0.01" : usd.format(n));
export function period(days, now = new Date()) {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  const start = new Date(now);
  start.setDate(start.getDate() - days + 1);
  const day = (date) =>
    [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("-");
  return {
    sinceDay: day(start),
    untilDay: day(now),
    timeZone,
    resolution: "day",
  };
}

const providerName = (id) =>
  ({
    claude: "Claude",
    claudeAgent: "Claude",
    codex: "Codex",
    antigravity: "Antigravity",
    gemini: "Gemini",
  })[id] || id;

export function weeklyReport(hosts, configFor, now = Date.now()) {
  const reported = new Set(),
    groups = new Map(),
    unavailable = new Map(),
    offline = [];
  function add(provider, account, windows) {
    const weekly = (windows || []).filter(
      (w) =>
        Number.isFinite(w.usedPercent) &&
        (w.kind === "weekly" ||
          w.windowDurationMins === 10080 ||
          /\b(weekly|week|7[ -]?days?)\b/i.test(w.label)),
    );
    if (!weekly.length) {
      if (!unavailable.has(provider)) unavailable.set(provider, new Set());
      unavailable.get(provider).add(account);
    }
    for (const w of weekly) {
      reported.add(provider);
      const pool = (w.label || "")
        .replace(/\b(weekly|week|7[ -]?days?)\b/i, "")
        .replace(/^[\s·|–-]+|[\s·|–-]+$/g, "");
      const title = [provider, pool].filter(Boolean).join(" · ");
      if (!groups.has(title)) groups.set(title, []);
      const left = Math.max(0, Math.min(100, 100 - w.usedPercent));
      const reset = Date.parse(w.resetsAt);
      const resetLabel = Number.isFinite(reset)
        ? reset <= now
          ? "Reset due"
          : "Resets " +
            new Date(reset).toLocaleString([], {
              weekday: "short",
              hour: "2-digit",
              minute: "2-digit",
            })
        : "Reset unknown";
      groups.get(title).push({ account, left, resetLabel });
    }
  }
  for (const h of hosts) {
    if (!h.online) {
      offline.push(h.name);
      continue;
    }
    const cfg = configFor(h.id);
    for (const p of cfg?.providers || []) {
      if (p.enabled === false || (!p.usageLimits && !p.installed && !p.enabled))
        continue;
      const name = providerName(p.driver) || p.displayName || p.instanceId;
      const label = p.displayName || p.instanceId;
      add(
        name,
        [h.name, label?.toLowerCase() === name.toLowerCase() ? "" : label]
          .filter(Boolean)
          .join(" · "),
        p.usageLimits?.windows,
      );
    }
    for (const s of cfg?.usageLimitSources || []) {
      for (const [i, a] of (s.accounts || []).entries())
        add(
          providerName(a.driver),
          [h.name, s.label + " #" + (i + 1), a.plan]
            .filter(Boolean)
            .join(" · "),
          a.usageLimits?.windows,
        );
      for (const a of s.quotaAccounts || [])
        add(s.label, h.name + " · " + a.label, a.windows);
    }
  }
  const sections = [...groups]
    .map(
      ([title, rows]) => `<section class="week"><b>${esc(title)}</b>
    ${rows
      .sort((a, b) => a.left - b.left)
      .map(({ account, left, resetLabel }) => {
        const level = left <= 10 ? "low" : left <= 25 ? "warn" : "ok";
        const percent = left > 0 && left < 1 ? "&lt;1" : +left.toFixed(1);
        return `<div class="week-row ${level}"><span>${esc(account)}</span><strong>${percent}% <small>left</small></strong>
      <div class="week-track"><div style="width:${left}%"></div></div><small>${esc(resetLabel)}</small></div>`;
      })
      .join("")}</section>`,
    )
    .join("");
  const missing = [...unavailable.keys()].filter((name) => !reported.has(name));
  return `<div class="week-heading">Weekly limits <small>Remaining by account</small></div>
    ${missing.length ? `<small class="coverage">${esc(missing.join(", "))} · No weekly quota reported</small>` : ""}
    ${sections || "<p>No weekly limits reported.</p>"}
    ${unavailable.size ? `<h3>Weekly limit unavailable</h3>${[...unavailable].map(([name, accounts]) => `<div class="no-week">${esc(name)}<small>${esc([...accounts].join(", "))}</small></div>`).join("")}` : ""}
    ${offline.length ? `<p>Offline · ${esc(offline.join(", "))}</p>` : ""}`;
}

function trend(t, input, days) {
  if (days < 2 || !t.daily?.length) return "";
  const daily = new Map(t.daily.map((d) => [d.day, d]));
  const peak = Math.max(1, ...t.daily.map((d) => d.totalTokens));
  const start = Date.parse(input.sinceDay);
  return `<div class="daily" aria-label="Daily processed tokens">${Array.from(
    { length: days },
    (_, i) => {
      const day = new Date(start + i * 86400000).toISOString().slice(0, 10);
      const n = daily.get(day)?.totalTokens || 0;
      return `<div title="${day} · ${n.toLocaleString()} tokens"><span style="height:${(100 * n) / peak}%"></span></div>`;
    },
  ).join("")}</div>`;
}

function breakdown(t, input, days) {
  const parts = [
    ["Input", t.uncachedInputTokens, "#91b9ff"],
    ["Cache reads", t.cachedInputTokens, "#76d4b0"],
    ["Cache writes", t.cacheCreationTokens, "#c0a3f9"],
    ["Output", t.outputTokens, "#ff946b"],
  ];
  const unpriced = t.costQuality.unpricedShare;
  return `<div class="usage-total">
    <div><small>Recorded tokens</small><strong>${count(t.totalTokens)}</strong></div>
    <div><small>Est. API value${unpriced ? " · partial" : ""}</small><strong>${unpriced === 1 ? "—" : price(t.costUsd)}</strong></div></div>
    ${trend(t, input, days)}<div class="distribution">${parts.map(([name, value, color]) => `<i title="${name} · ${value.toLocaleString()}" style="background:${color};flex:${value}"></i>`).join("")}</div>
    <div class="legend">${parts.map(([name, value, color]) => `<div><i style="background:${color}"></i>${name}${count(value)}</div>`).join("")}</div>
    <small>${t.sessions.toLocaleString()} sessions${t.reasoningTokens ? " · Output includes " + compact.format(t.reasoningTokens) + " reasoning tokens" : ""}</small>
    ${unpriced ? "<p>Some records have no price. Cost covers priced activity only.</p>" : ""}
    ${t.duplicateSources.length ? "<p>Shared sources count once in the total.</p>" : ""}
    <h3>Providers &amp; models</h3>
    ${t.providers
      .map(
        (
          p,
        ) => `<div class="usage-row provider"><b>${esc(providerName(p.provider))}</b>${count(p.totalTokens)}<span>${t.models.some((m) => m.provider === p.provider && m.unpricedRecords < m.records) ? price(p.costUsd) : "—"}</span></div>
    ${t.models
      .filter((m) => m.provider === p.provider)
      .map(
        (m) =>
          `<div class="usage-row"><span>${esc(m.model)}</span>${count(m.totalTokens)}<span>${m.unpricedRecords === m.records ? "—" : price(m.costUsd)}</span></div>`,
      )
      .join("")}`,
      )
      .join("")}`;
}

function coverage(result) {
  if (!result) return "Offline";
  if (result._tag === "Failure") return "Report unavailable";
  if (result._tag !== "Success") return "Loading…";
  const { sources, accessRequests } = result.value;
  const labels = new Set();
  if (result.waiting || sources.some((s) => s.refreshing))
    labels.add("Updating…");
  if (accessRequests?.length) labels.add("Access needed in T3 Usage");
  for (const s of sources)
    if (s.status !== "ok")
      labels.add(s.fingerprint.provider + " · " + s.status);
  if (!sources.length && !accessRequests?.length)
    labels.add("No usage sources");
  return [...labels].join(" · ");
}

export function usagePanel(api, queue) {
  const { store, config, aggregateUsage } = api;
  const subscriptions = new Map();
  let days = 7;
  function close() {
    for (const sub of subscriptions.values()) sub.stop();
    subscriptions.clear();
  }
  return {
    close,
    range(value) {
      days = value;
    },
    refresh() {
      for (const { atom } of subscriptions.values()) store.refresh(atom);
    },
    report(hosts, mode) {
      const configFor = (id) => store.get(config.configValueAtom(id));
      if (mode !== "activity") {
        close();
        if (mode === "weekly") return weeklyReport(hosts, configFor);
        return hosts
          .map(
            (h) =>
              `<section><b>${esc(h.name)}</b>${h.online ? limits(configFor(h.id)) : "<small>Offline</small>"}</section>`,
          )
          .join("");
      }
      const input = period(days);
      const signature = JSON.stringify(input);
      for (const [id, sub] of subscriptions) {
        if (
          sub.signature !== signature ||
          !hosts.some((h) => h.id === id && h.online)
        ) {
          sub.stop();
          subscriptions.delete(id);
        }
      }
      const rows = [],
        machines = [];
      for (const h of hosts) {
        if (h.online && !subscriptions.has(h.id)) {
          const atom = config.usageSummary({ environmentId: h.id, input });
          subscriptions.set(h.id, {
            signature,
            atom,
            stop: store.subscribe(atom, queue),
          });
        }
        const sub = subscriptions.get(h.id);
        const result = sub && store.get(sub.atom);
        let status = coverage(result),
          total = "—",
          cost = "—";
        if (result?._tag === "Success") {
          const row = {
            environmentId: h.id,
            label: h.name,
            summary: result.value,
          };
          const own = aggregateUsage([row]);
          if (own.contractMismatches.length)
            status = "Incompatible usage report";
          else if (
            own.records ||
            row.summary.sources.some((s) => s.status === "ok")
          ) {
            rows.push(row);
            total = count(own.totalTokens);
            if (own.costQuality.unpricedShare < 1) cost = price(own.costUsd);
          }
        }
        machines.push(
          `<div class="usage-row"><span>${esc(h.name)}</span>${total}<span>${cost}</span></div>${status ? `<small class="coverage">${esc(status)}</small>` : ""}`,
        );
      }
      const t = rows.length && aggregateUsage(rows);
      return `<div class="range" role="group" aria-label="Usage period">${[1, 7, 30, 90].map((d) => `<button data-days="${d}" aria-pressed="${days === d}">${d === 1 ? "Today" : d + " days"}</button>`).join("")}</div>
      <small>${input.sinceDay === input.untilDay ? input.untilDay : input.sinceDay + " – " + input.untilDay} · ${rows.length} of ${hosts.length} machines reporting</small>
      ${t?.records ? breakdown(t, input, days) : `<p>${t ? "No activity recorded for this period." : "No reports available yet."}</p>`}
      <h3>Machines</h3>${machines.join("")}
      <small>Estimated API value uses reported or model pricing. Subscription charges can differ.</small>`;
    },
  };
}
