import { test } from "node:test";
import assert from "node:assert/strict";
import { snapshot, parseGPU, resources, commands } from "../resources.js";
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
test("GPU parsing ignores command echoes, distinguishes zero from unsupported and aggregates Windows engines", () => {
  assert.equal(parseGPU(commands.darwin + "\r\nFLEET_GPU=13\r\n"), undefined);
  assert.equal(
    parseGPU(commands.darwin + "\r\nFLEET_GPU=0\r\nFLEET_END\r\n"),
    0,
  );
  assert.equal(parseGPU("FLEET_GPU=12\nFLEET_GPU=89\nFLEET_END\n"), 89);
  assert.equal(parseGPU("FLEET_END\r\n"), null);
  assert.equal(
    parseGPU(
      '"pid_1_luid_0x0_0x1_phys_0_eng_0_engtype_3D","23"\n"pid_4_luid_0x0_0x1_phys_0_eng_0_engtype_3D","13"\n"pid_1_luid_0x0_0x2_phys_0_eng_0_engtype_3D","29"\nFLEET_END\n',
    ),
    36,
  );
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
test("only opt-in uses a private terminal, offline stops all sampling and cleans up", async () => {
  const { calls, listeners, monitor, host, output, stream } = fixture();
  assert.equal(listeners.size, 1);
  assert.equal(calls.length, 0);
  assert.equal(monitor.get(host).ram, 63);
  monitor.toggle("A");
  await tick();
  assert.equal(calls.length, 1);
  await new Promise((resolve) => setTimeout(resolve, 1250));
  assert.equal(calls[0].environmentId, "A");
  assert.equal(calls[1].input.expectedPid, 203);
  assert.equal(calls[0].input.threadId, calls[1].input.threadId);
  assert.match(calls[1].input.data, /ioreg/);
  output.chunks.push({ startOffset: 0, data: "FLEET_GPU=52\r\nFLEET_END\r\n" });
  listeners.get(stream)();
  assert.equal(monitor.get(host).gpu, 52);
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
test("closing while a GPU terminal opens never writes a command", async () => {
  let resolve;
  const { calls, monitor } = fixture(new Promise((r) => (resolve = r)));
  monitor.toggle("A");
  monitor.close();
  resolve({ _tag: "Success", value: { pid: 34 } });
  await tick();
  assert.deepEqual(
    calls.map((c) => c.op),
    ["open", "close"],
  );
});
