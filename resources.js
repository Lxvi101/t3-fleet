import { esc } from "./panels.js";

const freshFor = 35000;
const gib = (bytes) =>
  (bytes / 1073741824).toLocaleString("en", { maximumFractionDigits: 1 }) +
  " GiB";
const ratio = (n) =>
  Number.isFinite(n) && n >= 0 && n <= 1 ? Math.round(n * 100) : null;
const percent = (n) => (n == null ? "—" : n + "%");

export function snapshot(result, now = Date.now()) {
  if (result?._tag !== "Success")
    return { status: result?._tag === "Failure" ? "Unavailable" : "Sampling…" };
  const r = result.value,
    time = result.timestamp ?? r?.sampledAt;
  // Prefer local receive time. A remote host may have a different clock.
  if (
    !r ||
    !Number.isFinite(time) ||
    now - time > freshFor ||
    time > now + 5000
  )
    return { status: "Stale" };
  const { availableMemoryBytes: free, totalMemoryBytes: total } = r;
  const valid =
    Number.isFinite(free) &&
    Number.isFinite(total) &&
    total > 0 &&
    free >= 0 &&
    free <= total;
  return {
    cpu: ratio(r.cpuUtilization),
    cores: r.cpuCount,
    ram: valid ? ratio(1 - free / total) : null,
    free: valid ? free : null,
    total: valid ? total : null,
    gpu: ratio(r.gpuUtilization),
    time,
  };
}
function meter(label, value, text = percent(value)) {
  const level =
    value == null
      ? "missing"
      : value >= 95
        ? "high"
        : value >= 80
          ? "busy"
          : "normal";
  return `<div class="load-meter ${level}"><div><span>${label}</span><b>${text}</b></div><div class="track"><div style="width:${value ?? 0}%"></div></div></div>`;
}
const memory = (s) =>
  s.free != null
    ? gib(s.free) + " available of " + gib(s.total)
    : "RAM unavailable";
export function compact(s) {
  return `<button class="host-load" data-action="machine" title="${esc(s.status || memory(s))} · Machine details">${meter("CPU", s.cpu)}${meter("RAM", s.ram)}${s.gpu == null ? "" : meter("GPU", s.gpu)}</button>`;
}

// Fixed, read-only commands. No thread, project or machine data is inserted
// into the input. Each probe owns a unique terminal and never runs in an
// agent's shell. Markers are split in the command ("FLEET_" "GPU=") so the
// shell's echo of the command can never be read as a sample.
const powershell = (script) => {
  const bytes = [];
  for (const c of script) {
    const code = c.charCodeAt(0);
    bytes.push(code & 255, code >> 8);
  }
  return `powershell.exe -NoProfile -NonInteractive -EncodedCommand ${btoa(String.fromCharCode(...bytes))}`;
};
export const commands = {
  darwin: `/usr/sbin/ioreg -r -d 1 -c IOAccelerator | /usr/bin/awk -F '"Device Utilization %"=' 'NF>1 {print "FLEET_" "GPU=" int($2)}'; /usr/sbin/sysctl -n vm.loadavg | /usr/bin/awk '{print "FLEET_" "LOAD=" $2}'; /bin/ps -Ao pid=,pcpu=,rss=,time=,comm= -r | /usr/bin/head -n 10 | /usr/bin/awk '{print "FLEET_" "PS=" $0}'; echo FLEET_""END`,
  linux: `/bin/sh -c 'if command -v nvidia-smi >/dev/null; then nvidia-smi --query-gpu=utilization.gpu --format=csv,noheader,nounits; else for f in /sys/class/drm/card*/device/gpu_busy_percent; do if [ -r "$f" ]; then cat "$f"; fi; done; fi' | /usr/bin/awk '/^[0-9]+$/ {print "FLEET_" "GPU=" $1}'; /usr/bin/awk '{print "FLEET_" "LOAD=" $1}' /proc/loadavg; COLUMNS=512 top -b -n 2 -d 1 -o %CPU 2>/dev/null | /usr/bin/awk '/^ *PID /{n++} n==2' | head -n 11 | /usr/bin/awk '{print "FLEET_" "TOP=" $0}'; echo FLEET_""END`,
  windows: powershell(
    "Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine | Select-Object Name,UtilizationPercentage | ConvertTo-Csv -NoTypeInformation; " +
      "Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | Where-Object { $_.IDProcess -ne 0 -and $_.Name -ne '_Total' } | Sort-Object PercentProcessorTime -Descending | Select-Object -First 10 | ForEach-Object { 'FLEET_' + 'PS=' + $_.IDProcess + ' ' + $_.PercentProcessorTime + ' ' + [int]($_.WorkingSetPrivate / 1024) + ' - ' + $_.Name }; " +
      "Write-Output ('FLEET_' + 'END')",
  ),
};
// CPU time as ps and top print it: [dd-][hh:]mm:ss[.ss]. Seconds.
export function cpuTime(text) {
  const m = String(text).match(/^(?:(\d+)-)?([\d:.]+)$/);
  if (!m) return null;
  const parts = m[2].split(":").map(Number);
  if (parts.some((n) => !Number.isFinite(n)) || parts.length > 3) return null;
  const [s = 0, min = 0, h = 0] = parts.reverse();
  return (+m[1] || 0) * 86400 + h * 3600 + min * 60 + s;
}
// top's resident size: KiB, or with a unit suffix.
const resident = (text) => {
  const m = String(text).match(/^([\d.]+)([kmgtp]?)$/i);
  if (!m) return null;
  return +m[1] * 1024 ** ("kmgtp".indexOf(m[2].toLowerCase() || "k") + 1);
};
function proc(pid, cpu, bytes, time, command) {
  const path = command.trim();
  // macOS lists the executable path: name it, and the app it's in.
  const name = path.split("/").pop() || path;
  const app = path.match(/\/([^/]+)\.app\//)?.[1];
  return {
    pid: +pid,
    cpu: +cpu,
    memory: bytes,
    time: cpuTime(time),
    name,
    app: app && !name.startsWith(app) ? app : null,
    path,
  };
}
// One sample: GPU, load and the processes using the most CPU right now.
// Undefined until the sample is complete.
export function parseProbe(data) {
  const gpu = [],
    engines = new Map(),
    procs = [];
  let load = null,
    head = null;
  for (const raw of data
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
    .split(/[\r\n]+/)) {
    const line = raw.trim();
    const sample = line.match(/^FLEET_GPU=(\d{1,3})$/);
    if (sample && +sample[1] <= 100) gpu.push(+sample[1]);
    // Windows reports per-process engine counters. Sum only within an
    // engine on the same adapter, then show the busiest one.
    const row = line.match(
      /^"pid_\d+_(luid_[^"]+_phys_\d+_eng_\d+)_engtype_[^"]+","(\d+)"$/i,
    );
    if (row) engines.set(row[1], (engines.get(row[1]) || 0) + Number(row[2]));
    const avg = line.match(/^FLEET_LOAD=([\d.]+)$/);
    if (avg) load = +avg[1];
    const ps = line.match(/^FLEET_PS=\s*(\d+)\s+([\d.]+)\s+(\d+)\s+(\S+)\s+(.+)$/);
    if (ps) procs.push(proc(ps[1], ps[2], ps[3] * 1024, ps[4], ps[5]));
    // Linux top: read columns by their header.
    const top = line.match(/^FLEET_TOP=(.*)$/);
    if (top) {
      const cells = top[1].trim().split(/\s+/);
      if (cells[0] === "PID") head = cells;
      else if (head && cells.length >= head.length) {
        const at = (k) => cells[head.indexOf(k)];
        const command = cells.slice(head.indexOf("COMMAND")).join(" ");
        if (/^\d+$/.test(at("PID")) && head.includes("COMMAND"))
          procs.push(proc(at("PID"), at("%CPU"), resident(at("RES")), at("TIME+") ?? "", command));
      }
    }
    if (line === "FLEET_END")
      return {
        gpu:
          gpu.length || engines.size
            ? Math.min(100, Math.max(...gpu, ...engines.values()))
            : null,
        load,
        procs: procs.filter((p) => Number.isFinite(p.cpu)),
      };
  }
  return undefined;
}

// Samples one machine through a private T3 terminal until stopped.
export function startProbe(api, id, os, onChange, every = 4000) {
  const { store, terminal, run } = api;
  const target = {
    threadId: crypto.randomUUID(),
    terminalId: "fleet-probe-" + crypto.randomUUID(),
  };
  let stopped = false,
    opened = false,
    off,
    timer,
    deadline,
    atom,
    pid,
    offset;
  const call = (op, input = {}) =>
    run(
      store,
      terminal[op],
      { environmentId: id, input: { ...target, ...input } },
      { reportFailure: false },
    );
  function cleanup() {
    off?.();
    off = null;
    clearTimeout(timer);
    clearTimeout(deadline);
    if (opened) {
      opened = false;
      void call("close", { deleteHistory: true }).catch(() => {});
    }
  }
  function stop(reason) {
    if (stopped) return;
    stopped = true;
    cleanup();
    if (reason) onChange({ error: reason });
  }
  const timedOut = () => stop("The machine didn’t answer");
  function output() {
    return store.get(atom)?.value?.output;
  }
  // T3 trims old terminal history. Use its absolute offsets so a long
  // monitoring session still reads only the current sample.
  function readSince(start) {
    return (output()?.chunks ?? [])
      .filter((chunk) => chunk.startOffset + chunk.data.length > start)
      .map((chunk) => chunk.data.slice(Math.max(0, start - chunk.startOffset)))
      .join("");
  }
  async function sample() {
    if (stopped) return;
    offset = output()?.nextOffset ?? 0;
    deadline = setTimeout(timedOut, 15000);
    try {
      const answer = await call("write", {
        expectedPid: pid,
        data: " " + commands[os] + "\r",
      });
      if (answer._tag !== "Success") stop("Couldn’t read this machine");
    } catch {
      stop("Couldn’t read this machine");
    }
  }
  function read() {
    if (stopped || offset == null) return;
    const value = parseProbe(readSince(offset));
    if (value === undefined) return;
    offset = null;
    clearTimeout(deadline);
    // Leave out the probe's own shell.
    value.procs = value.procs.filter((x) => x.pid !== pid);
    onChange({ ...value, time: Date.now() });
    timer = setTimeout(sample, every);
  }
  async function open() {
    deadline = setTimeout(timedOut, 15000);
    try {
      const response = await call("open", {
        cwd: os === "windows" ? "C:\\" : "/",
        cols: 512,
        rows: 24,
      });
      if (response._tag !== "Success") return stop("Terminal unavailable");
      opened = true;
      if (stopped) return cleanup();
      pid = response.value?.pid;
      if (!Number.isInteger(pid) || pid <= 0)
        return stop("Terminal unavailable");
      atom = terminal.observe({ environmentId: id, input: target });
      off = store.subscribe(atom, read);
      clearTimeout(deadline);
      // Allow the login shell to finish initialization before writing.
      timer = setTimeout(sample, 1200);
    } catch {
      stop("Terminal unavailable");
    }
  }
  void open();
  return () => stop();
}

const duration = (seconds) =>
  seconds < 3600
    ? Math.max(1, Math.round(seconds / 60)) + " min"
    : seconds < 172800
      ? Math.round(seconds / 3600) + " h"
      : Math.round(seconds / 86400) + " days";

export function resources(api, refresh) {
  const samples = new Map(),
    probes = new Map();
  let watched = null;
  const osOf = (id) =>
    api.config?.configValueAtom
      ? api.store.get(api.config.configValueAtom(id))?.environment?.platform?.os
      : null;
  // Processes and GPU need a private terminal on the machine.
  const canProbe = (id) =>
    samples.has(id) &&
    !!api.terminal &&
    !!api.run &&
    Object.hasOwn(commands, osOf(id));
  function stopProbe(id) {
    probes.get(id)?.stop();
    probes.delete(id);
  }
  function end(id) {
    stopProbe(id);
    samples.get(id)?.off();
    samples.delete(id);
  }
  function startProbe_(id) {
    if (!canProbe(id)) return;
    const p = {};
    probes.set(id, p);
    p.stop = startProbe(api, id, osOf(id), (update) => {
      if (probes.get(id) !== p) return;
      Object.assign(p, update);
      refresh();
    });
  }
  function sync(hosts) {
    const online = new Set(hosts.filter((h) => h.online).map((h) => h.id));
    for (const id of samples.keys()) if (!online.has(id)) end(id);
    for (const id of online)
      if (!samples.has(id) && api.config?.liveHostResources) {
        const atom = api.config.liveHostResources({
          environmentId: id,
          input: {},
        });
        samples.set(id, { atom, off: api.store.subscribe(atom, refresh) });
      }
    // Sample the machine on view, once it's online.
    if (watched && online.has(watched) && !probes.has(watched))
      startProbe_(watched);
  }
  // Look closely at one machine, or none. Only the machine on view runs a
  // probe, and only while it's on view.
  function watch(id) {
    if (id === watched) return;
    if (watched) stopProbe(watched);
    watched = id;
    if (id) startProbe_(id);
  }
  function retry(id) {
    stopProbe(id);
    if (id === watched) startProbe_(id);
    refresh();
  }
  function get(host) {
    if (!host.online) return { status: "Offline" };
    const sub = samples.get(host.id);
    const s = sub
      ? snapshot(api.store.get(sub.atom))
      : { status: "Unavailable" };
    const p = probes.get(host.id);
    if (!p?.error && p?.time && Date.now() - p.time < freshFor) {
      if (p.gpu != null) s.gpu = p.gpu;
      s.load = p.load;
    }
    return s;
  }
  const running = (active, id) =>
    active.filter((n) => n.env === id && n.state === "Running").length;
  // All machines at a glance. Each row opens that machine.
  function report(hosts, active) {
    return hosts
      .map((h) => {
        const s = get(h);
        return `<button class="host-row" data-machine="${esc(h.id)}"><div class="host-title"><i class="${h.online ? "" : "offline"}"></i><strong>${esc(h.name)}</strong><small>${esc(s.status || running(active, h.id) + " running")}</small><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></div>${
          h.online
            ? `<div class="host-meters">${meter("CPU", s.cpu)}${meter("RAM", s.ram)}${s.gpu == null ? "" : meter("GPU", s.gpu)}</div>`
            : ""
        }</button>`;
      })
      .join("");
  }
  // One machine: its load and what's using the CPU right now.
  function inspect(host, active) {
    const s = get(host);
    if (!host.online) return `<p class="machine-note">This machine is offline.</p>`;
    const p = probes.get(host.id);
    const load =
      s.load != null && s.cores
        ? meter("Load", Math.min(100, Math.round((s.load / s.cores) * 100)), s.load.toFixed(1))
        : "";
    const meters = `<div class="host-meters wide">${meter("CPU", s.cpu)}${meter("RAM", s.ram)}${s.gpu == null ? "" : meter("GPU", s.gpu)}${load}</div>
      <p class="machine-note">${esc(memory(s))}${s.cores ? " · " + s.cores + " CPUs" : ""}${s.load != null ? " · load " + s.load.toFixed(1) : ""} · ${running(active, host.id)} agents running</p>`;
    let list;
    if (!canProbe(host.id))
      list = `<p class="machine-note">Process details need T3's terminal on this machine.</p>`;
    else if (p?.error)
      list = `<p class="machine-note">${esc(p.error)}. <button data-probe="${esc(host.id)}">Try again</button></p>`;
    else if (!p?.procs)
      list = `<p class="machine-note">Reading processes…</p>`;
    else
      list =
        `<ol class="procs">` +
        p.procs
          .slice(0, 8)
          .map((x) => {
            const level = x.cpu >= 80 ? "high" : x.cpu >= 30 ? "busy" : "normal";
            const long = x.time != null && x.time >= 6 * 3600;
            const bits = [
              x.app,
              x.memory == null
                ? null
                : x.memory >= 1073741824
                  ? gib(x.memory)
                  : Math.max(1, Math.round(x.memory / 1048576)) + " MB",
              x.time != null && x.time >= 60
                ? `<span class="${long ? "long" : ""}">${duration(x.time)} CPU total</span>`
                : null,
            ].filter(Boolean);
            return `<li class="${level}" title="${esc(x.path + " · PID " + x.pid)}"><div><strong>${esc(x.name)}</strong><b>${Math.round(x.cpu)}%</b></div><div class="track"><div style="width:${Math.min(100, x.cpu)}%"></div></div><small>${bits.map((b) => (b.startsWith("<") ? b : esc(b))).join(" · ")}</small></li>`;
          })
          .join("") +
        `</ol>`;
    return `${meters}<h3>Using CPU now</h3>${list}`;
  }
  return {
    sync,
    get,
    watch,
    retry,
    report,
    inspect,
    canProbe,
    close() {
      watched = null;
      for (const id of samples.keys()) end(id);
      for (const id of probes.keys()) stopProbe(id);
    },
  };
}

// Dev servers listening on a machine right now, read once.
export const listenCommands = {
  darwin: `/usr/sbin/lsof -nP -iTCP -sTCP:LISTEN -Fcn 2>/dev/null | /usr/bin/awk '{print "FLEET_" "L=" $0}'; echo FLEET_""END`,
  linux: `{ ss -ltnpH 2>/dev/null || netstat -ltnp 2>/dev/null; } | awk '{print "FLEET_" "L=" $0}'; echo FLEET_""END`,
};
// System services that listen on high ports but aren't websites.
const services =
  /^(ControlCe|ControlCenter|rapportd|identitys|sharingd|launchd|remoted|mDNSRespo|AirPlayXP|com\.apple|systemd|sshd|cupsd|containerd|dockerd|T3 Code|t3code|Code Helper|figma_age|Raycast|Spotify|Dropbox|Adobe|Creative|OneDrive|tailscale|Tailscale|io\.tailscale)/i;
export function parseListening(data) {
  const lines = data.replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "").split(/[\r\n]+/);
  const ports = new Map();
  let name = "";
  for (const raw of lines) {
    const line = raw.trim();
    if (line === "FLEET_END")
      return [...ports.values()].filter((p) => !services.test(p.name));
    const m = line.match(/^FLEET_L=(.*)$/);
    if (!m) continue;
    const row = m[1];
    // macOS lsof -F: c<command> then n<address:port> lines.
    if (/^c/.test(row)) name = row.slice(1);
    else if (/^n/.test(row)) {
      const port = +row.match(/:(\d+)$/)?.[1];
      if (port >= 1024 && !ports.has(port)) ports.set(port, { port, name });
    } else {
      // Linux ss/netstat: local address in the 4th column, process at the end.
      const cells = row.trim().split(/\s+/);
      const address = cells.find((c, i) => i >= 3 && /:\d+$/.test(c));
      const port = +address?.match(/:(\d+)$/)?.[1];
      const who =
        row.match(/users:\(\("([^"]+)"/)?.[1] || row.match(/\d+\/(\S+)\s*$/)?.[1] || "";
      if (port >= 1024 && !ports.has(port)) ports.set(port, { port, name: who });
    }
  }
  return undefined;
}
// Runs one fixed command in a private terminal on `env` and returns what
// `parse` reads from its output, or null.
export function runOnce(api, env, command, parse, timeout = 12000) {
  const { store, terminal, run } = api;
  if (!terminal || !run) return Promise.resolve(null);
  const target = {
    threadId: crypto.randomUUID(),
    terminalId: "fleet-probe-" + crypto.randomUUID(),
  };
  const call = (op, input = {}) =>
    run(
      store,
      terminal[op],
      { environmentId: env, input: { ...target, ...input } },
      { reportFailure: false },
    );
  return new Promise((resolve) => {
    let opened = false,
      off,
      done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      off?.();
      clearTimeout(timer);
      if (opened) void call("close", { deleteHistory: true }).catch(() => {});
      resolve(value ?? null);
    };
    const timer = setTimeout(() => finish(null), timeout);
    (async () => {
      try {
        const opening = await call("open", { cwd: "/", cols: 512, rows: 24 });
        if (opening._tag !== "Success") return finish(null);
        opened = true;
        const atom = terminal.observe({ environmentId: env, input: target });
        off = store.subscribe(atom, () => {
          const data = (store.get(atom)?.value?.output?.chunks ?? [])
            .map((c) => c.data)
            .join("");
          const value = parse(data);
          if (value !== undefined) finish(value);
        });
        await new Promise((r) => setTimeout(r, 1000));
        if (done) return;
        const sent = await call("write", {
          expectedPid: opening.value?.pid,
          data: " " + command + "\r",
        });
        if (sent._tag !== "Success") finish(null);
      } catch {
        finish(null);
      }
    })();
  });
}
// A dev server, rather than an app that happens to listen: a runtime or web
// server, on a port below the ephemeral range.
const runtimes =
  /^(node|bun|deno|python[\d.]*|ruby|php[\w-]*|java|go|vite|next-server|nuxt|astro|uvicorn|gunicorn|rails|puma|hugo|caddy|nginx|httpd|dotnet|docker-proxy|com\.docker\S*|OrbStack\S*|esbuild|wrangler|workerd|beam\.smp|swift|cargo|air|deno-\S+|ng|webpack|parcel|remix\S*|bundle)$/i;
export const devServer = (p) => p.port < 49152 && runtimes.test(p.name || "");
