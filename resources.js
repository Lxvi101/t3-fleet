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
  return `<button class="host-load" data-action="machines" title="${esc(s.status || memory(s))} · Compare all machines">${meter("CPU", s.cpu)}${meter("RAM", s.ram)}${meter("GPU", s.gpu)}</button>`;
}

// Fixed, read-only commands. No thread, project or machine data is inserted
// into the input. Each probe owns a unique terminal and never runs in an agent's shell.
export const commands = {
  darwin: `/usr/sbin/ioreg -r -d 1 -c IOAccelerator | /usr/bin/awk -F '"Device Utilization %"=' 'NF>1 {print "FLEET_GPU=" int($2)} END {print "FLEET_END"}'`,
  linux: `/bin/sh -c 'if command -v nvidia-smi >/dev/null; then nvidia-smi --query-gpu=utilization.gpu --format=csv,noheader,nounits; else for f in /sys/class/drm/card*/device/gpu_busy_percent; do if [ -r "$f" ]; then cat "$f"; fi; done; fi' | /usr/bin/awk '/^[0-9]+$/ {print "FLEET_GPU=" $1} END {print "FLEET_END"}'`,
  windows: `powershell.exe -NoProfile -NonInteractive -Command "Get-CimInstance Win32_PerfFormattedData_GPUPerformanceCounters_GPUEngine | Select-Object Name,UtilizationPercentage | ConvertTo-Csv -NoTypeInformation; Write-Output FLEET_END"`,
};
export function parseGPU(data) {
  const values = [],
    engines = new Map();
  for (const line of data
    .replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, "")
    .split(/[\r\n]+/)) {
    const sample = line.trim().match(/^FLEET_GPU=(\d{1,3})$/);
    if (sample && +sample[1] <= 100) values.push(+sample[1]);
    // Windows reports per-process engine counters. Sum only within an
    // engine on the same adapter, then show the busiest one.
    const row = line
      .trim()
      .match(
        /^"pid_\d+_(luid_[^"]+_phys_\d+_eng_\d+)_engtype_[^"]+","(\d+)"$/i,
      );
    if (row) engines.set(row[1], (engines.get(row[1]) || 0) + Number(row[2]));
    if (line.trim() === "FLEET_END")
      return values.length || engines.size
        ? Math.min(100, Math.max(...values, ...engines.values()))
        : null;
  }
  return undefined;
}

export function startGPU(api, id, os, onChange) {
  const { store, terminal, run } = api;
  const target = {
    threadId: crypto.randomUUID(),
    terminalId: "fleet-gpu-" + crypto.randomUUID(),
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
  const timedOut = () => stop("No GPU response");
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
    deadline = setTimeout(timedOut, 12000);
    try {
      const answer = await call("write", {
        expectedPid: pid,
        data: " " + commands[os] + "\r",
      });
      if (answer._tag !== "Success") stop("GPU command unavailable");
    } catch {
      stop("GPU command unavailable");
    }
  }
  function read() {
    if (stopped || offset == null) return;
    const value = parseGPU(readSince(offset));
    if (value === undefined) return;
    offset = null;
    clearTimeout(deadline);
    if (value === null) {
      stop("No supported GPU counter");
      return;
    }
    onChange({ value, time: Date.now() });
    timer = setTimeout(sample, 15000);
  }
  async function open() {
    deadline = setTimeout(timedOut, 12000);
    try {
      const response = await call("open", {
        cwd: os === "windows" ? "C:\\" : "/",
        cols: 240,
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
      stop("GPU check unavailable");
    }
  }
  void open();
  return () => stop();
}

export function resources(api, refresh) {
  const samples = new Map(),
    probes = new Map();
  function end(id) {
    probes.get(id)?.stop();
    probes.delete(id);
    samples.get(id)?.off();
    samples.delete(id);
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
  }
  function get(host) {
    if (!host.online) return { status: "Offline" };
    const sub = samples.get(host.id);
    const s = sub
      ? snapshot(api.store.get(sub.atom))
      : { status: "Unavailable" };
    const gpu = probes.get(host.id);
    if (!gpu?.error && gpu?.time && Date.now() - gpu.time < freshFor)
      s.gpu = gpu.value;
    return s;
  }
  function toggle(id) {
    const current = probes.get(id);
    if (current) {
      current.stop();
      probes.delete(id);
      if (!current.error) {
        refresh();
        return;
      }
    }
    const os = api.store.get(api.config.configValueAtom(id))?.environment
      ?.platform?.os;
    if (
      !Object.hasOwn(commands, os) ||
      !api.terminal ||
      !api.run ||
      !samples.has(id)
    )
      return;
    const p = {};
    probes.set(id, p);
    p.stop = startGPU(api, id, os, (update) => {
      Object.assign(p, update);
      refresh();
    });
    refresh();
  }
  function report(hosts, active) {
    return (
      hosts
        .map((h) => {
          const s = get(h),
            p = probes.get(h.id);
          const os =
            h.online && api.config?.configValueAtom
              ? api.store.get(api.config.configValueAtom(h.id))?.environment
                  ?.platform?.os
              : null;
          const supported =
            samples.has(h.id) &&
            api.terminal &&
            api.run &&
            Object.hasOwn(commands, os);
          const running = active.filter(
            (n) => n.env === h.id && n.state === "Running",
          ).length;
          const cpu = s.cores
            ? s.cores + " logical CPUs"
            : "CPU count unavailable";
          const gpuLabel = p?.error
            ? "Retry GPU"
            : p
              ? "Stop GPU"
              : "Monitor GPU";
          const gpuButton =
            supported && (p || s.gpu == null)
              ? `<button data-gpu="${esc(h.id)}" title="Use a dedicated T3 terminal to sample this machine every 15 seconds">${gpuLabel}</button>`
              : "";
          return `<section class="host-row"><div class="host-title"><i class="${h.online ? "" : "offline"}"></i><strong>${esc(h.name)}</strong><small>${s.status || running + " running"}</small></div>
        ${
          h.online
            ? `<div class="host-meters">${meter("CPU", s.cpu)}${meter("RAM", s.ram)}${meter("GPU", s.gpu)}</div>
        <div class="host-detail"><small>${esc(memory(s))}<br>${esc(cpu)}${p?.error ? " · " + esc(p.error) : p && !p.time ? " · Sampling GPU…" : ""}</small>${gpuButton}</div>`
            : ""
        }</section>`;
        })
        .join("") +
      `<p>CPU and RAM refresh about every 15 seconds. GPU monitoring opens a separate T3 terminal on the selected machine until you stop it or leave Fleet. A dash means no reading.</p>`
    );
  }
  return {
    sync,
    get,
    toggle,
    report,
    close() {
      for (const id of samples.keys()) end(id);
    },
  };
}
