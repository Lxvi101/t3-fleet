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

// Accounts with usage limits on every machine, merged the way T3's Usage page
// merges them: the same login on several machines is one account.
const weeklyWindow = (w) =>
  w.kind === "weekly" ||
  w.windowDurationMins === 10080 ||
  /\b(weekly|week|7[ -]?days?|seven[ _]day)\b/i.test(w.label || w.id || "");
const sessionWindow = (w) =>
  w.kind === "session" ||
  /\b(session|5[ -]?h(ours?)?|five[ _]hour)\b/i.test(w.label || w.id || "");
function why(limits, source) {
  if (source?.error) return { note: "Limits unavailable · " + source.error };
  if (!limits) return { note: "Not checked yet" };
  if (limits.needsUsageAccess)
    return { note: "T3 needs access to read these limits. Allow it in T3 Usage." };
  if (limits.unavailable?.reason === "unsupported")
    return { note: limits.unavailable.message || "This account has no subscription limits." };
  if (limits.unavailable)
    return { note: limits.unavailable.message || "Couldn’t read the limits." };
  if (limits.externalUsage)
    return { note: "Usage is shown on " + limits.externalUsage.label, link: limits.externalUsage.url };
  return { note: "No limits reported" };
}
export function accounts(hosts, configFor) {
  const found = new Map();
  // As T3 does: a login is its email (or credential), plus its workspace.
  // A machine that doesn't report the workspace joins the only one known.
  const who = (email, limits) =>
    email?.trim().toLowerCase() ||
    (limits?.credentialFingerprint && "credential:" + limits.credentialFingerprint);
  const workspaces = new Map();
  for (const h of hosts) {
    if (!h.online) continue;
    const cfg = configFor(h.id);
    const seen = [
      ...(cfg?.providers || []).map((p) => [p.driver, who(p.auth?.email, p.usageLimits), p.auth?.workspaceId]),
      ...(cfg?.usageLimitSources || []).flatMap((s) =>
        (s.accounts || []).map((a) => [a.driver, who(a.email, a.usageLimits), a.workspaceId]),
      ),
    ];
    for (const [driver, id, workspace] of seen)
      if (id && workspace) {
        const k = driver + ":" + id;
        if (!workspaces.has(k)) workspaces.set(k, new Set());
        workspaces.get(k).add(workspace);
      }
  }
  const identity = (driver, email, limits, workspace) => {
    const id = who(email, limits);
    if (!id) return null;
    const known = workspaces.get(driver + ":" + id);
    const place = workspace || (known?.size === 1 ? [...known][0] : "");
    return [driver, id, place].join(":");
  };
  function add(key, host, a, anonymous = false) {
    const windows = (a.limits?.windows || [])
      .filter((w) => Number.isFinite(w.usedPercent))
      .map((w) => ({
        label: w.label || w.kind || w.id,
        kind: weeklyWindow(w) ? "weekly" : sessionWindow(w) ? "session" : "other",
        left: Math.max(0, Math.min(100, 100 - w.usedPercent)),
        resetsAt: Date.parse(w.resetsAt) || null,
      }));
    const next = {
      key,
      driver: a.driver,
      provider: providerName(a.driver) || a.provider,
      label: a.label,
      plan: a.plan,
      color: a.color,
      checkedAt: Date.parse(a.limits?.checkedAt) || null,
      windows,
      ...(windows.length ? {} : why(a.limits, a.source)),
      machines: [host],
      anonymous,
      instance: a.instance,
    };
    const old = found.get(key);
    if (!old) return found.set(key, next);
    if (!old.machines.includes(host)) old.machines.push(host);
    // The newest reading wins. A reading beats none.
    if (
      (next.windows.length && !old.windows.length) ||
      (next.windows.length && (next.checkedAt || 0) > (old.checkedAt || 0))
    )
      Object.assign(old, { ...next, machines: old.machines, plan: old.plan || next.plan });
  }
  for (const h of hosts) {
    if (!h.online) continue;
    const cfg = configFor(h.id);
    for (const p of cfg?.providers || []) {
      if (p.enabled === false || (p.installed === false && !p.usageLimits)) continue;
      const name = providerName(p.driver) || p.displayName || p.instanceId;
      const display = p.displayName || p.instanceId;
      const who = identity(p.driver, p.auth?.email, p.usageLimits, p.auth?.workspaceId);
      add(
        who || h.id + ":" + p.instanceId,
        h.name,
        {
          driver: p.driver,
          provider: name,
          label:
            p.auth?.email ||
            (display && display.toLowerCase() !== name.toLowerCase() ? display : null),
          plan: p.auth?.label,
          color: p.accentColor,
          limits: p.usageLimits,
          instance: p.instanceId,
        },
        !who,
      );
    }
    for (const s of cfg?.usageLimitSources || []) {
      const where = s.endpoint || h.id + ":" + (s.id || s.label);
      for (const [i, a] of (s.accounts || []).entries())
        add(
          identity(a.driver, a.email, a.usageLimits, a.workspaceId) ||
            where + ":" + (a.id ?? i),
          h.name,
          {
            driver: a.driver,
            label: a.email || [s.label, "#" + (i + 1)].join(" "),
            plan: a.plan,
            limits: a.usageLimits,
            source: s,
          },
        );
      for (const a of s.quotaAccounts || [])
        add(where + ":quota:" + (a.id || a.label), h.name, {
          driver: s.label,
          provider: s.label,
          label: a.label,
          limits: { windows: a.windows, checkedAt: s.checkedAt },
        });
      if (s.error && !s.accounts?.length && !s.quotaAccounts?.length)
        add(where, h.name, { driver: s.label, provider: s.label, label: null, source: s });
    }
  }
  // An account T3 can't name (no email or fingerprint) is the same account
  // as another of that provider showing the same limits: the same windows,
  // used alike, resetting at the same time.
  const alike = (a, b) =>
    // Nothing read on either: the same provider instance is one account.
    (a.anonymous &&
      b.anonymous &&
      !a.windows.length &&
      !b.windows.length &&
      a.instance != null &&
      a.driver === b.driver &&
      a.instance === b.instance) ||
    (a.driver === b.driver &&
    a.windows.length === b.windows.length &&
    a.windows.some((w) => w.resetsAt || w.left < 100) &&
    a.windows.every((w) =>
      b.windows.some(
        (v) =>
          v.label === w.label &&
          Math.abs(v.left - w.left) <= 1.5 &&
          (v.resetsAt && w.resetsAt
            ? Math.abs(v.resetsAt - w.resetsAt) <= 15 * 60000
            : !v.resetsAt && !w.resetsAt),
      ),
    ));
  const all = [...found.values()];
  for (const a of all) {
    if (!found.has(a.key)) continue;
    for (const b of all) {
      if (b === a || !found.has(b.key) || !(a.anonymous || b.anonymous) || !alike(a, b))
        continue;
      const [keep, drop] = a.anonymous && !b.anonymous ? [b, a] : [a, b];
      for (const m of drop.machines) if (!keep.machines.includes(m)) keep.machines.push(m);
      keep.label ||= drop.label;
      keep.plan ||= drop.plan;
      keep.anonymous = keep.anonymous && drop.anonymous;
      found.delete(drop.key);
      if (drop === a) break;
    }
  }
  // An unnamed account with nothing read adds nothing: it joins another
  // account of the same provider, ideally the same instance.
  for (const a of [...found.values()]) {
    if (!a.anonymous || a.windows.length || !a.driver) continue;
    const others = [...found.values()].filter((b) => b !== a && b.driver === a.driver);
    const into = others.find((b) => b.instance === a.instance) || others.find((b) => b.windows.length) || others[0];
    if (!into) continue;
    for (const m of a.machines) if (!into.machines.includes(m)) into.machines.push(m);
    found.delete(a.key);
  }
  const list = [...found.values()];
  for (const a of list) {
    const tightest = (kind) =>
      a.windows.filter((w) => w.kind === kind).sort((x, y) => x.left - y.left)[0];
    a.weekly = tightest("weekly") || null;
    a.gauge = a.weekly || tightest("session") || tightest("other") || null;
  }
  return list.sort(
    (x, y) =>
      x.provider.localeCompare(y.provider) ||
      Number(!x.gauge) - Number(!y.gauge) ||
      (x.gauge?.left ?? 101) - (y.gauge?.left ?? 101),
  );
}

const resetText = (at, now) =>
  !at
    ? "Reset unknown"
    : at <= now
      ? "Reset due"
      : at - now < 86400000
        ? "Resets in " +
          (at - now < 3600000
            ? Math.max(1, Math.round((at - now) / 60000)) + "m"
            : Math.floor((at - now) / 3600000) + "h " + Math.round(((at - now) % 3600000) / 60000) + "m")
        : "Resets " +
          new Date(at).toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" });
const age = (t, now) => {
  const m = Math.round((now - t) / 60000);
  return m < 60 ? null : m < 1440 ? Math.round(m / 60) + "h ago" : Math.round(m / 1440) + "d ago";
};
const level = (left) => (left <= 10 ? "low" : left <= 25 ? "warn" : "ok");
const glyphs = {
  claude: '<path d="M12 4v16M4 12h16M6.3 6.3l11.4 11.4M17.7 6.3 6.3 17.7"/>',
  codex: '<path d="m8.5 7.5-4.5 4.5 4.5 4.5M15.5 7.5l4.5 4.5-4.5 4.5M13.4 5.5l-2.8 13"/>',
  antigravity: '<path d="M4.5 19 12 5l7.5 14M8.2 13.5h7.6"/>',
  gemini: '<path d="M12 3.5c.9 4.4 4.1 7.6 8.5 8.5-4.4.9-7.6 4.1-8.5 8.5-.9-4.4-4.1-7.6-8.5-8.5 4.4-.9 7.6-4.1 8.5-8.5z"/>',
  cursor: '<path d="M6 4l12 7-5.2 1.6L10.5 18z"/>',
};
const tones = {
  claude: "#e0906c",
  codex: "#6fd3a8",
  antigravity: "#8fb6ff",
  gemini: "#a9b6ff",
  cursor: "#d6d8d4",
};
const family = (driver) =>
  /claude/i.test(driver) ? "claude" : /codex|openai|gpt/i.test(driver) ? "codex" : String(driver || "").toLowerCase();
// T3's own provider logos, read from the installed app at build time.
let logos = {};
export function setProviderIcons(icons) {
  logos = icons && typeof icons === "object" ? icons : {};
}
// A provider logo in a ring that empties as the weekly limit is used. An
// account with no reading gets a dashed ring.
export function ring(a, size = 28) {
  const f = family(a.driver),
    logo = logos[a.driver] || logos[f === "claude" ? "claudeAgent" : f],
    left = a.gauge?.left,
    r = 10.5,
    c = 2 * Math.PI * r;
  const brand = a.color || logo?.color || tones[f] || "#c0a3ff";
  const tone = left != null && left <= 25 ? (left <= 10 ? "#ff8a75" : "#f2c274") : brand;
  const icon = logo
    ? logo.svg.replace("<svg ", `<svg x="6.4" y="6.4" width="11.2" height="11.2" style="color:${esc(f === "codex" ? "#eceeea" : brand)}" `)
    : glyphs[f]
      ? `<g transform="translate(5.4 5.4) scale(.55)" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">${glyphs[f]}</g>`
      : `<text x="12" y="15.6" text-anchor="middle" font-size="9.5" font-weight="650" fill="currentColor">${esc((a.provider || "?").slice(0, 1).toUpperCase())}</text>`;
  return `<svg class="fleet-ring${left == null ? " unread-limit" : ""}" width="${size}" height="${size}" viewBox="0 0 24 24" style="color:${esc(tone)}" aria-hidden="true"><circle cx="12" cy="12" r="${r}" fill="none" stroke="currentColor" stroke-opacity="${left == null ? ".45" : ".2"}" stroke-width="2.2"${left == null ? ' stroke-dasharray="2 3"' : ""}/>${
    left == null
      ? ""
      : `<circle cx="12" cy="12" r="${r}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-dasharray="${((c * left) / 100).toFixed(2)} ${c.toFixed(2)}" transform="rotate(-90 12 12)"/>`
  }<g opacity="${left == null ? ".55" : "1"}">${icon}</g></svg>`;
}
const percent = (left) => (left > 0 && left < 1 ? "&lt;1" : +left.toFixed(1)) + "%";
const nameOf = (a) => [a.label || a.provider, a.plan].filter(Boolean).join(" · ");
export function summary(a, now = Date.now()) {
  const who = a.provider + " · " + (a.label || a.machines.join(", "));
  if (!a.gauge) return who + " · " + a.note;
  return [
    who,
    percent(a.gauge.left).replace("&lt;", "<") + " left " + (a.weekly ? "this week" : "· " + a.gauge.label),
    resetText(a.gauge.resetsAt, now),
  ].join(" · ");
}
// The header strip: one ring per account.
export function rings(list, now = Date.now()) {
  const shown = list;
  if (!shown.length) return "";
  const max = 8;
  return (
    shown
      .slice(0, max)
      .map((a) => `<span title="${esc(summary(a, now))}">${ring(a)}</span>`)
      .join("") + (shown.length > max ? `<small>+${shown.length - max}</small>` : "")
  );
}

export function weeklyReport(hosts, configFor, now = Date.now()) {
  const list = accounts(hosts, configFor);
  const offline = hosts.filter((h) => !h.online).map((h) => h.name);
  const order = { weekly: 0, session: 1, other: 2 };
  const groups = new Map();
  for (const a of list) {
    if (!groups.has(a.provider)) groups.set(a.provider, []);
    groups.get(a.provider).push(a);
  }
  const row = (w) =>
    `<div class="week-row ${level(w.left)}${w.kind === "weekly" ? "" : " minor"}"><span>${esc(w.label)}</span><strong>${percent(w.left)} <small>left</small></strong>
      <div class="week-track"><div style="width:${w.left}%"></div></div><small>${esc(resetText(w.resetsAt, now))}</small></div>`;
  // The provider closest to a limit comes first.
  const tight = (members) => Math.min(101, ...members.map((a) => a.gauge?.left ?? 101));
  const sections = [...groups]
    .sort(([, a], [, b]) => tight(a) - tight(b))
    .map(
      ([provider, members]) => `<section class="week"><b>${esc(provider)}</b>${members
        .map((a) => {
          const stale = a.checkedAt && age(a.checkedAt, now);
          const where = [a.machines.join(", "), stale && "checked " + stale].filter(Boolean).join(" · ");
          const body = a.windows.length
            ? [...a.windows].sort((x, y) => order[x.kind] - order[y.kind] || x.left - y.left).map(row).join("")
            : `<p class="acct-note">${esc(a.note)}${a.link ? ` <a href="${esc(a.link)}" target="_blank" rel="noreferrer">Open</a>` : ""}</p>`;
          return `<div class="acct${a.gauge ? "" : " quiet"}"><div class="acct-head">${ring(a, 30)}<div><span>${esc(nameOf(a))}</span><small>${esc(where)}</small></div></div>${body}</div>`;
        })
        .join("")}</section>`,
    )
    .join("");
  const reading = list.filter((a) => a.gauge).length;
  return `<div class="week-heading">Limits <small>${reading} of ${list.length} accounts reporting</small></div>
    ${sections || "<p>No provider accounts found.</p>"}
    ${offline.length ? `<p>Offline · ${esc(offline.join(", "))}</p>` : ""}
    <p class="coverage">Fleet shows what T3 reads on each machine. An account T3 can’t read shows why.</p>`;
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
