import { test } from "node:test";
import assert from "node:assert/strict";
import { snapshot, parseProbe, cpuTime, resources, commands } from "../resources.js";
const now = Date.now();
const result = {
  _tag: "Success",
  timestamp: now,
  value: {
    sampledAt: 1,
    cpuUtilization: 0.377,
    cpuCount: 8,
    availableMemoryBytes: 6 * 2 ** 30,
    totalMemoryBytes: 16 * 2 ** 30,
  },
};
test("local receipt timestamps, cpu fractions, real zero and missing counters", () => {
  const s = snapshot(result, now);
  assert.equal(s.cpu, 38);
  assert.equal(s.ram, 63);
  assert.equal(s.gpu, null);
  assert.equal(
    snapshot({ ...result, value: { cpuUtilization: 0 } }, now).cpu,
    0,
  );
  assert.equal(
    snapshot({ ...result, value: { cpuUtilization: null } }, now).cpu,
    null,
  );
  assert.equal(
    snapshot(
      { ...result, value: { totalMemoryBytes: 0, availableMemoryBytes: 0 } },
      now,
    ).ram,
    null,
  );
  assert.equal(snapshot(result, now + 36000).status, "Stale");
  assert.equal(snapshot({ _tag: "Failure" }).status, "Unavailable");
});
test("probe parsing ignores command echoes, distinguishes zero from unsupported and aggregates Windows engines", () => {
  const gpu = (data) => parseProbe(data)?.gpu;
  assert.equal(parseProbe(commands.darwin + "\r\nFLEET_GPU=13\r\n"), undefined);
  assert.equal(gpu(commands.darwin + "\r\nFLEET_GPU=0\r\nFLEET_END\r\n"), 0);
  assert.equal(gpu("FLEET_GPU=12\nFLEET_GPU=89\nFLEET_END\n"), 89);
  assert.equal(gpu("FLEET_END\r\n"), null);
  assert.equal(
    gpu(
      '"pid_1_luid_0x0_0x1_phys_0_eng_0_engtype_3D","23"\n"pid_4_luid_0x0_0x1_phys_0_eng_0_engtype_3D","13"\n"pid_1_luid_0x0_0x2_phys_0_eng_0_engtype_3D","29"\nFLEET_END\n',
    ),
    36,
  );
  // The echoed command never contains a marker on its own.
  for (const os of ["darwin", "linux"]) {
    assert.equal(parseProbe(commands[os] + "\r\n"), undefined);
    assert.doesNotMatch(commands[os], /FLEET_(GPU|PS|TOP|LOAD|END)/);
  }
});
test("processes from macOS ps, Linux top and Windows counters", () => {
  const mac = parseProbe(
    "FLEET_LOAD=7.25\r\nFLEET_PS=  812  98.3 1260464 217:03.45 /Applications/Ardia.app/Contents/Frameworks/Ardia Helper (Renderer).app/Contents/MacOS/Ardia Helper (Renderer)\r\nFLEET_PS=91 12.0 2048 0:01.00 /Applications/Xcode.app/Contents/Developer/Applications/Simulator.app/Contents/MacOS/Simulator\r\nFLEET_END\r\n",
  );
  assert.equal(mac.load, 7.25);
  assert.deepEqual(
    mac.procs.map((p) => [p.pid, p.cpu, p.name, p.app, p.memory, Math.round(p.time)]),
    [
      [812, 98.3, "Ardia Helper (Renderer)", null, 1260464 * 1024, 13023],
      [91, 12, "Simulator", "Xcode", 2048 * 1024, 1],
    ],
  );
  const linux = parseProbe(
    "FLEET_TOP=    PID USER      PR  NI    VIRT    RES    SHR S  %CPU  %MEM     TIME+ COMMAND\nFLEET_TOP=   4242 dev       20   0   1.2g   1.5g    12m R  97.0   3.1  12:30.55 node server.js\nFLEET_END\n",
  );
  assert.deepEqual(linux.procs.map((p) => [p.pid, p.cpu, p.name, p.memory]), [[4242, 97, "node server.js", 1.5 * 1024 ** 3]]);
  const win = parseProbe("FLEET_PS=4120 250 51200 - chrome\r\nFLEET_END\r\n");
  assert.deepEqual(win.procs.map((p) => [p.pid, p.cpu, p.name, p.time]), [[4120, 250, "chrome", null]]);
  assert.equal(cpuTime("2-03:04:05"), 183845);
  assert.equal(cpuTime("217:03.45"), 13023.45);
});
function fixture(open) {
  const calls = [],
    listeners = new Map(),
    output = { chunks: [] },
    stream = { value: { output } };
  const api = {
    store: {
      get: (a) => a,
      subscribe: (a, fn) => {
        listeners.set(a, fn);
        return () => listeners.delete(a);
      },
    },
    config: {
      liveHostResources: () => result,
      configValueAtom: () => ({ environment: { platform: { os: "darwin" } } }),
    },
    terminal: {
      open: "open",
      write: "write",
      close: "close",
      observe: () => stream,
    },
    run: async (store, op, arg) => {
      calls.push({ op, ...arg });
      if (op === "open" && open) return open;
      return { _tag: "Success", value: { pid: 203 } };
    },
  };
  const monitor = resources(api, () => {}),
    host = { id: "A", online: true };
  monitor.sync([host]);
  monitor.sync([host]);
  return { calls, listeners, monitor, host, output, stream };
}
const tick = () => new Promise((r) => setImmediate(r));
test("only the machine on view uses a private terminal, offline stops all sampling and cleans up", async () => {
  const { calls, listeners, monitor, host, output, stream } = fixture();
  assert.equal(listeners.size, 1);
  assert.equal(calls.length, 0);
  assert.equal(monitor.get(host).ram, 63);
  monitor.watch("A");
  monitor.watch("A");
  await tick();
  assert.equal(calls.length, 1);
  await new Promise((resolve) => setTimeout(resolve, 1250));
  assert.equal(calls[0].environmentId, "A");
  assert.equal(calls[1].input.expectedPid, 203);
  assert.equal(calls[0].input.threadId, calls[1].input.threadId);
  assert.match(calls[1].input.data, /ioreg/);
  assert.match(calls[1].input.data, /ps -Ao/);
  output.chunks.push({ startOffset: 0, data: "FLEET_GPU=52\r\nFLEET_LOAD=3.5\r\nFLEET_PS=203 1.0 100 0:00.10 /bin/zsh\r\nFLEET_PS=9 88.0 100 0:30.00 /usr/bin/yes\r\nFLEET_END\r\n" });
  listeners.get(stream)();
  assert.equal(monitor.get(host).gpu, 52);
  assert.equal(monitor.get(host).load, 3.5);
  const view = monitor.inspect(host, []);
  assert.match(view, /yes/);
  assert.doesNotMatch(view, /zsh/, "the probe's own shell is left out");
  host.online = false;
  monitor.sync([host]);
  monitor.close();
  assert.equal(monitor.get(host).status, "Offline");
  assert.equal(listeners.size, 0);
  assert.deepEqual(
    calls.map((c) => c.op),
    ["open", "write", "close"],
  );
  assert.equal(calls[2].input.terminalId, calls[0].input.terminalId);
  assert.ok(calls[2].input.deleteHistory);
});
test("closing while a probe terminal opens never writes a command", async () => {
  let resolve;
  const { calls, monitor } = fixture(new Promise((r) => (resolve = r)));
  monitor.watch("A");
  monitor.watch(null);
  resolve({ _tag: "Success", value: { pid: 34 } });
  await tick();
  assert.deepEqual(
    calls.map((c) => c.op),
    ["open", "close"],
  );
});
test("listening ports from macOS lsof and Linux ss, without system services", async () => {
  const { parseListening, devServer } = await import("../resources.js");
  assert.equal(parseListening("FLEET_L=cnode\nFLEET_L=n*:5173\n"), undefined, "waits for the end marker");
  const mac = parseListening("FLEET_L=p1\nFLEET_L=cnode\nFLEET_L=n*:5173\nFLEET_L=n[::1]:5173\nFLEET_L=cControlCe\nFLEET_L=n*:7000\nFLEET_L=n*:80\nFLEET_L=cnode\nFLEET_L=n*:61813\nFLEET_END\n");
  assert.deepEqual(mac, [{ port: 5173, name: "node" }, { port: 61813, name: "node" }]);
  assert.deepEqual(mac.filter(devServer).map((p) => p.port), [5173], "ephemeral ports aren't dev servers");
  const linux = parseListening('FLEET_L=LISTEN 0 511 0.0.0.0:8000 0.0.0.0:* users:(("python3",pid=9,fd=3))\nFLEET_L=LISTEN 0 128 [::]:22 [::]:*\nFLEET_END\n');
  assert.deepEqual(linux, [{ port: 8000, name: "python3" }]);
});
