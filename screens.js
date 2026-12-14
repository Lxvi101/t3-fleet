// Reuse T3's per-thread preview registry. Browser tabs are view only; a
// device takes taps, swipes and keys through T3's own device stream.
export function screenSources(api, queue) {
  const subs = new Map();
  return {
    sync(hosts) {
      const wanted = new Set(
        hosts
          .filter(
            (h) =>
              h.online &&
              api.store.get(api.config.configValueAtom(h.id))?.settings
                ?.enableDeviceSupport,
          )
          .map((h) => h.id),
      );
      for (const [id, s] of subs)
        if (!wanted.has(id)) {
          s.stop();
          subs.delete(id);
        }
      for (const environmentId of wanted)
        if (!subs.has(environmentId)) {
          const atom = api.devices.state({ environmentId, input: {} });
          subs.set(environmentId, {
            atom,
            stop: api.store.subscribe(atom, queue),
          });
        }
      const previews = api.previews();
      return (n) => {
        const browser = [],
          device = [],
          nearby = [];
        if (!n || n.native) return { browser, device, nearby };
        const preview = previews[n.env + ":" + n.ref.threadId];
        for (const tab of Object.values(preview?.sessions || {})) {
          if (
            preview.suppressedTabIds?.has(tab.tabId) ||
            preview.closingTabIds?.has(tab.tabId)
          )
            continue;
          let name = tab.navStatus?.title || tab.title;
          if (!name)
            try {
              name = new URL(tab.navStatus?.url).host;
            } catch {}
          browser.push({
            id: api.runtimeId(n.ref, preview.serverEpoch, tab.tabId),
            tabId: tab.tabId,
            active: preview.activeTabId === tab.tabId,
            server: tab.runtime === "server",
            name: name || "Browser tab",
          });
        }
        const sub = subs.get(n.env),
          result = sub && api.store.get(sub.atom);
        if (result?._tag === "Success") {
          // T3 itself falls back to empty lists: a machine on another T3
          // version can leave one out.
          const { sessions = [], devices = [], hosts = [] } = result.value || {};
          const hostName = (id) => {
            const h = hosts.find((h) => h.id === id);
            return hosts.length > 1 ? h?.name || h?.label || "" : "";
          };
          for (const s of sessions) {
            if (s.threadId !== n.ref.threadId) continue;
            const d = devices.find(
              (d) => d.id === s.deviceId && d.hostId === s.hostId,
            );
            if (d)
              device.push({
                id: JSON.stringify([s.hostId, s.deviceId, s.openedAt]),
                hostId: s.hostId,
                deviceId: s.deviceId,
                platform: d.platform,
                name: d.name,
                serveSimOnly:
                  hosts.find((h) => h.id === s.hostId)?.kind === "simlock",
              });
          }
          // Every other running simulator or connected phone on the machine
          // can be watched too, from the same picker.
          const taken = new Set(device.map((d) => d.hostId + "\0" + d.deviceId));
          for (const d of devices) {
            if (!(d.booted || d.physical) || taken.has(d.hostId + "\0" + d.id))
              continue;
            taken.add(d.hostId + "\0" + d.id);
            nearby.push({
              id: JSON.stringify([d.hostId, d.id]),
              hostId: d.hostId,
              deviceId: d.id,
              platform: d.platform,
              name: [d.name, hostName(d.hostId)].filter(Boolean).join(" · "),
              nearby: true,
              serveSimOnly:
                hosts.find((h) => h.id === d.hostId)?.kind === "simlock",
            });
          }
          nearby.sort((a, b) => a.name.localeCompare(b.name));
        }
        return { browser, device, nearby };
      };
    },
    close() {
      for (const s of subs.values()) s.stop();
      subs.clear();
    },
  };
}

export function screenPanel(body, api, type) {
  body.innerHTML =
    '<div class="screen-tools"><select></select><strong class="screen-name"></strong><span>View only</span><button>Retry</button></div><div class="screen-view"></div><small role="status"></small>';
  const select = body.querySelector("select"),
    view = body.querySelector(".screen-view"),
    message = body.querySelector("small"),
    retry = body.querySelector("button"),
    badge = body.querySelector(".screen-tools span"),
    single = body.querySelector(".screen-name");
  select.setAttribute(
    "aria-label",
    type === "browser" ? "Browser tab" : "Device",
  );
  let selected,
    current,
    options = [],
    ref,
    teardown = () => {};
  function stop() {
    clearTimeout(current?.timeout);
    current = null;
    teardown();
    teardown = () => {};
    view.replaceChildren();
    view.classList.remove("live");
    badge.hidden = false;
  }
  function show() {
    const source =
      options.find((o) => o.id === selected) ||
      options.find((o) => o.active) ||
      options[0];
    select.selectedIndex = options.indexOf(source);
    if (current && current.id === source?.id) return;
    stop();
    retry.hidden = true;
    message.textContent = source
      ? "Connecting…"
      : "Session no longer available";
    if (!source) return;
    const run = (current = { id: source.id });
    const active = () => current === run;
    const error = () => {
      if (!active()) return;
      message.textContent = "Preview unavailable";
      retry.hidden = false;
    };
    const ready = () => {
      if (active()) {
        clearTimeout(run.timeout);
        message.textContent = "";
        retry.hidden = true;
      }
    };
    const webview = () =>
      [...document.querySelectorAll("webview[data-preview-tab]")].find(
        (el) => el.dataset.previewTab === source.id,
      );
    async function desktop() {
      const image = new Image();
      image.alt = "Browser preview";
      let timer;
      teardown = () => clearTimeout(timer);
      async function capture() {
        if (!active()) return;
        try {
          const frame = await webview().capturePage();
          if (!active()) return;
          if (frame.isEmpty?.()) throw Error();
          image.src = frame.toDataURL();
          if (!image.isConnected) view.replaceChildren(image);
          ready();
          timer = setTimeout(capture, 500);
        } catch {
          error();
        }
      }
      await capture();
    }
    async function server() {
      const stream = await api.loadBrowser();
      if (!active()) return;
      const access = await stream.access(ref.environmentId);
      if (!active()) return;
      if (!access) return error();
      const canvas = document.createElement("canvas");
      view.append(canvas);
      const painter = stream.painter(canvas, ready);
      let connection;
      teardown = () => {
        connection?.stop();
        painter.stop();
      };
      connection = stream.connect(
        {
          access,
          threadId: ref.threadId,
          tabId: source.tabId,
          maxWidth: 1280,
          maxHeight: 1280,
          interactive: false,
        },
        {
          onFrame: (frame) => painter.paint(frame),
          onViewport: () => {},
          onConnectedChange: (connected) => {
            if (active() && !connected) message.textContent = "Reconnecting…";
          },
          onUnauthorized: error,
          onGone: error,
          onHostSetup: error,
          onUnavailable: error,
        },
      );
    }
    async function device() {
      const { fleetStream } = await api.loadDevice();
      if (!active()) return;
      const { deviceId, hostId, platform, serveSimOnly } = source;
      const access = await api.deviceAccess(ref.environmentId, hostId);
      if (!active()) return;
      if (!access) return error();
      const atom = fleetStream({
        environmentId: ref.environmentId,
        hostId,
        deviceId,
        platform,
        access,
        serveSimOnly,
        viewId: "fleet-" + crypto.randomUUID(),
      });
      const image = new Image();
      image.alt = source.name;
      image.onload = ready;
      image.onerror = error;
      let generation;
      const paint = () => {
        if (!active()) return;
        const { canvas, state } = api.store.get(atom);
        if (state.mjpegUrl && generation !== state.mjpegGeneration) {
          generation = state.mjpegGeneration;
          image.src = state.mjpegUrl;
          view.replaceChildren(image);
        } else if (!state.mjpegUrl) {
          if (view.firstChild !== canvas) view.replaceChildren(canvas);
          if (state.hasFrame) ready();
        }
        const input = !!state.input?.connected;
        view.classList.toggle("live", input);
        badge.hidden = input;
        if (
          state.phoneUnavailable ||
          ["error", "unavailable", "disconnected", "failed"].includes(
            state.status,
          )
        )
          error();
      };
      const off = api.store.subscribe(atom, paint);
      // Touches go to the device in 0–1 screen coordinates, like T3's viewer.
      // The picture is letterboxed, so measure the drawn frame, not the box.
      const point = (e, clamp) => {
        const media = view.firstChild;
        if (!media) return null;
        const r = media.getBoundingClientRect(),
          w = media.naturalWidth ?? media.width,
          h = media.naturalHeight ?? media.height,
          k = w && h ? Math.min(r.width / w, r.height / h) : 0,
          width = k ? w * k : r.width,
          height = k ? h * k : r.height,
          x = (e.clientX - r.left - (r.width - width) / 2) / width,
          y = (e.clientY - r.top - (r.height - height) / 2) / height;
        if (!clamp && (x < 0 || x > 1 || y < 0 || y > 1)) return null;
        return { x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) };
      };
      const live = () => {
        const value = api.store.get(atom);
        return value?.state?.input?.connected ? value.stream : null;
      };
      let held = null;
      view.tabIndex = 0;
      view.onpointerdown = (e) => {
        const stream = live();
        if (e.button !== 0 || held || !stream) return;
        const p = point(e);
        if (!p) return;
        e.preventDefault();
        e.stopPropagation();
        view.setPointerCapture(e.pointerId);
        view.focus({ preventScroll: true });
        held = { id: e.pointerId, ...p };
        stream.sendTouch("begin", p.x, p.y);
      };
      view.onpointermove = (e) => {
        if (held?.id !== e.pointerId) return;
        const p = point(e, true);
        held = { id: e.pointerId, ...p };
        live()?.sendTouch("move", p.x, p.y);
      };
      const lift = (e) => {
        if (held?.id !== e.pointerId) return;
        const p = e.type === "lostpointercapture" ? held : point(e, true);
        held = null;
        live()?.sendTouch("end", p.x, p.y);
      };
      view.onpointerup = view.onpointercancel = view.onlostpointercapture = lift;
      // Typing goes to the device while its picture has focus.
      const key = (type) => (e) => {
        const stream = live();
        if (!stream || e.metaKey) return;
        e.preventDefault();
        e.stopPropagation();
        stream.sendKey(e, type);
      };
      view.onkeydown = key("down");
      view.onkeyup = key("up");
      teardown = () => {
        off();
        image.removeAttribute("src");
        view.onpointerdown = view.onpointermove = view.onpointerup = null;
        view.onpointercancel = view.onlostpointercapture = null;
        view.onkeydown = view.onkeyup = null;
        view.removeAttribute("tabindex");
      };
      paint();
    }
    const start =
      type === "device"
        ? device
        : source.server && !webview()
          ? server
          : desktop;
    run.timeout = setTimeout(error, 15000);
    start().catch(error);
  }
  select.onchange = () => {
    selected = options[select.selectedIndex]?.id;
    show();
  };
  retry.onclick = () => {
    stop();
    show();
  };
  return {
    stop,
    sync(thread, sources) {
      ref = thread;
      options = sources;
      // One source: just its name. Several: a picker, with the thread's own
      // devices apart from others running on the machine.
      const signature = JSON.stringify(sources.map((s) => [s.id, s.name]));
      if (select.dataset.sources !== signature) {
        select.dataset.sources = signature;
        const own = sources.filter((s) => !s.nearby),
          more = sources.filter((s) => s.nearby);
        const group = (label, list) => {
          const g = document.createElement("optgroup");
          g.label = label;
          g.append(...list.map((s) => new Option(s.name)));
          return g;
        };
        select.replaceChildren(
          ...(own.length && more.length
            ? [group("This thread", own), group("Also running", more)]
            : sources.map((s) => new Option(s.name))),
        );
      }
      select.hidden = options.length < 2;
      single.hidden = options.length !== 1;
      single.textContent = options[0]?.name || "";
      show();
    },
  };
}
