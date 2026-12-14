// Adapt to Vite's generated variable names instead of hard-coding the current hashes.
// Fail before publishing if the installed T3 client no longer has the expected stores.
const fs = require("node:fs");
const path = require("node:path");

// Pull T3's provider logos out of its client bundle: driver -> svg markup.
function providerIcons(code) {
  const map = code.match(/\{(\[[\w$]+\.make\(`codex`\)\]:[\w$]+(?:,\[[\w$]+\.make\(`\w+`\)\]:[\w$]+)+)\}/);
  if (!map) return {};
  const colors = {};
  const accent = code.match(/\{(\[[\w$]+\.make\(`claudeAgent`\)\]:`#[\da-f]{6}`(?:,\[[\w$]+\.make\(`\w+`\)\]:`#[\da-f]{6}`)*)\}/i);
  for (const [, d, c] of accent?.[1].matchAll(/make\(`(\w+)`\)\]:`(#[\da-f]{6})`/gi) || []) colors[d] = c;
  const esc = (s) => s.replace(/[$]/g, "\\$&");
  const icons = {};
  for (const [, driver, name] of map[1].matchAll(/make\(`(\w+)`\)\]:([\w$]+)/g)) {
    const start = code.search(new RegExp("[,; ]" + esc(name) + "=e=>\\{"));
    if (start < 0) continue;
    const end = code.indexOf("viewBox:`", start);
    if (end < 0 || end - start > 60000) continue;
    const viewBox = code.slice(end + 9, code.indexOf("`", end + 9));
    const body = code.slice(start, end);
    const fill = body.match(/fill-\[(#[\da-f]{6})\]/i)?.[1];
    let inner = "";
    for (const m of body.matchAll(/jsx\)\(`path`,\{((?:fillRule:`\w+`,clipRule:`\w+`,)?)d:`([^`]+)`/g)) {
      const rule = m[1] ? ' fill-rule="evenodd" clip-rule="evenodd"' : "";
      inner += `<path${rule} d="${m[2]}"/>`;
    }
    const href = body.match(/jsx\)\(`image`,\{href:([\w$]+),width:`(\d+)`,height:`(\d+)`/);
    if (href) {
      const src = code.match(new RegExp("[,; ]" + esc(href[1]) + "=`(data:image/(?:png|svg\\+xml|webp);base64,[A-Za-z0-9+/=]+)`"))?.[1];
      if (src) inner += `<image href="${src}" width="${href[2]}" height="${href[3]}"/>`;
    }
    if (!inner || !/^[\d.\s-]+$/.test(viewBox)) continue;
    icons[driver] = { svg: `<svg viewBox="${viewBox}" fill="currentColor" aria-hidden="true">${inner}</svg>`, color: fill || colors[driver] || null };
  }
  return icons;
}

module.exports = function attach(directory, revision, html, fleetVersion = "") {
  const assets = path.join(directory, "assets");
  const files = fs.readdirSync(assets);
  const main = files.find((f) => /^main-[\w-]+\.js$/.test(f));
  if (!main) throw Error("T3 Code main module not found");
  const file = path.join(assets, main);
  const js = fs.readFileSync(file, "utf8");
  function match(source, pattern) {
    const value = source.match(pattern)?.[1];
    if (!value)
      throw Error("T3 Code frontend changed. Check Fleet binding " + pattern);
    return value;
  }
  const store = match(js, /([\w$]+)\.get\([\w$]+\.identitiesAtom\)\.find/);
  const machines = match(js, /\.get\(([\w$]+)\.identitiesAtom\)\.find/);
  const threads = match(js, /\.get\(([\w$]+)\.quietThreadShellsAtom\)/);
  const projects = match(js, /\.get\(([\w$]+)\.projectsAtom\)/);
  const status = match(
    js,
    /=([\w$]+)\([\w$]+\);[\w$]+===.ready.&&[\w$]+\.latestRun\?\.status===.failed./,
  );
  const router = match(
    js,
    /=([\w$]+)\.load\(\);if\([\w$]+\)\{let [\w$]+=[\w$]+\.routesById/,
  );
  const families = match(js, /,([\w$]+)\.familyAtom\([\w$]+\.environmentId,/);
  const chunk = match(js, /from.\.\/(collapsible-[\w-]+\.js)/);
  const deps = fs.readFileSync(path.join(assets, chunk), "utf8");
  const detail = match(
    deps,
    /([\w$]+)\.quietThreadAtom\([\w$]+\)\)\?\.projection\.subagents/,
  );
  const exported = match(
    deps,
    new RegExp("[,{]" + detail.replaceAll("$", "\\$") + " as ([\\w$]+)[,}]"),
  );
  const config = match(js, /\.get\(([\w$]+)\.configValueAtom\(/);
  // Bind the same reactive, file-inclusive status query used by T3's changes panel.
  const chat = fs.readFileSync(
    path.join(
      assets,
      files.find((f) => /^ChatView-[\w-]+\.js$/.test(f)),
    ),
    "utf8",
  );
  const vcs = match(
    chat,
    /([\w$]+)\.status\(\{environmentId:[\w$]+,input:\{cwd:[\w$]+,omitWorkingTreeFiles:!1/,
  );
  const git = match(
    chat,
    new RegExp("[,{]([\\w$]+) as " + vcs.replaceAll("$", "\\$") + "[,}]"),
  );
  match(
    deps,
    new RegExp("([\\w$]+) as " + git.replaceAll("$", "\\$") + "[,}]"),
  );
  // GPU sampling is optional. Only bind T3's isolated terminal API when
  // both its factory and the mutation runner can be identified.
  const marker = deps.indexOf("environment-data:terminal:observe");
  const terminalFactory =
    marker < 0
      ? null
      : [
          ...deps.slice(0, marker).matchAll(/function ([\w$]+)\([\w$]+\)\{/g),
        ].at(-1)?.[1];
  const escaped = (value) => value?.replaceAll("$", "\\$");
  const localTerminal =
    terminalFactory &&
    deps.match(
      new RegExp(
        "[, ]([\\w$]+)=" + escaped(terminalFactory) + "\\([\\w$]+\\),",
      ),
    )?.[1];
  const terminal =
    localTerminal &&
    deps.match(
      new RegExp("[,{]" + escaped(localTerminal) + " as ([\\w$]+)[,}]"),
    )?.[1];
  const run = js.match(
    /([\w$]+)\([\w$]+,[\w$]+\.reportProfiles,\{environmentId:/,
  )?.[1];
  const gpu =
    terminal && run ? "terminal: deps." + terminal + ", run: " + run + "," : "";
  // The cleaner starts a thread with a first message, as T3's composer does.
  // Optional: without it Fleet opens a draft with the prompt instead.
  let commands = "";
  try {
    const local = chat.match(/\(([\w$]+)\.startTurn,/)?.[1];
    const names = chat.match(
      new RegExp('import\\{([^}]*)\\}from"\\./' + chunk.replace(/[.-]/g, "\\$&") + '"'),
    )?.[1];
    const exported = names
      ?.split(",")
      .map((s) => s.trim().split(/\s+as\s+/))
      .find(([e, l = e]) => l === local)?.[0];
    const shipped = deps
      .slice(deps.lastIndexOf("export{"))
      .match(new RegExp("[,{][\\w$]+ as " + escaped(exported) + "[,}]"));
    if (run && exported && shipped)
      commands = "threadCommands: deps." + exported + ",";
  } catch {}
  // Provider logos for the usage rings, as T3 draws them. Optional.
  let icons = {};
  try {
    icons = providerIcons(deps);
  } catch {}
  // Canvas terminals reuse the renderer from T3's sign-in terminal. Optional:
  // without it Fleet hides the terminal option.
  let shell = "";
  try {
    const auth = fs.readFileSync(
      path.join(
        assets,
        files.find((f) => /^ProviderAuthTerminal-[\w-]+\.js$/.test(f)),
      ),
      "utf8",
    );
    const [, names, drawer] = auth.match(
      /import\{([^}]*)\}from"\.\/(ThreadTerminalDrawer-[\w-]+\.js)"/,
    );
    const exportOf = (local) =>
      names
        .split(",")
        .map((s) => s.trim().split(/\s+as\s+/))
        .find(([e, l = e]) => l === local)?.[0];
    const renderer = exportOf(
      auth.match(/([\w$]+)\.create\([\w$]+,\{theme:/)?.[1],
    );
    const theme = exportOf(
      auth.match(/\.create\([\w$]+,\{theme:([\w$]+)\(/)?.[1],
    );
    if (gpu && renderer && theme)
      shell = `loadTerminal: () => import("./${drawer}").then(m => ({ renderer: m.${renderer}, theme: m.${theme} })),`;
  } catch {}
  // Follow the same lazy imports as T3's Usage and preview panels.
  const readChunk = (name) => {
    const file = files.find(
      (f) => f.startsWith(name + "-") && f.endsWith(".js"),
    );
    if (!file) throw Error("Missing T3 module " + name);
    return { file, code: fs.readFileSync(path.join(assets, file), "utf8") };
  };
  const imported = (source, local) =>
    match(source, new RegExp("[,{]([\\w$]+) as " + escaped(local) + "[,}]"));
  const exportName = (source, local) =>
    match(source, new RegExp("[,{]" + escaped(local) + " as ([\\w$]+)[,}]"));
  const usage = readChunk("_chat.usage").code;
  const call =
    /\.buckets\.filter\([\w$]+\)\}\}\]\);return ([\w$]+)\([\w$]+,(\d+)\)/;
  const aggregate = imported(usage, match(usage, call));
  const version = usage.match(call)[2];
  const previews = match(
    js,
    /([\w$]+)\(\),[\w$]+\.get\([\w$]+\)\)\.find\([\w$]+=>[\w$]+\.runtimeTabId===/,
  );
  const runtimeId = match(
    js,
    /runtimeTabId:([\w$]+)\([\w$]+,[\w$]+\.serverEpoch,[\w$]+\.tabId\)/,
  );
  const mini = readChunk("ThreadPreviewMiniPlayer").code;
  const browser = readChunk("ServerBrowserSurface");
  const browserAccess = imported(
    mini,
    match(mini, /await ([\w$]+)\([\w$]+\.environmentId,[\w$]+\);/),
  );
  const painter = imported(
    mini,
    match(mini, /body\.append\([\w$]+\);let [\w$]+=([\w$]+)\([\w$]+\),/),
  );
  const connect = imported(
    mini,
    match(
      mini,
      /([\w$]+)\(\{access:[\w$]+,threadId:[\w$]+\.threadId,tabId:[\w$]+\.tabId,maxWidth:/,
    ),
  );
  const server = readChunk("ServerUpdateAction");
  const devices = exportName(
    server.code.slice(server.code.lastIndexOf("export{")),
    match(
      server.code,
      /let [\w$]+=([\w$]+)\.state\(\{environmentId:[\w$]+,input:\{\}\}\);return [\w$]+\.getNodes\(\)\.has/,
    ),
  );
  const device = readChunk("DeviceStreamView");
  const deviceAccess = imported(
    device.code,
    match(
      device.code,
      /renewAccess:\(\)=>([\w$]+)\([\w$]+\.environmentId,[\w$]+\.hostId\)/,
    ),
  );
  const stream = match(
    device.code,
    /([\w$]+)\(\{environmentId:[\w$]+\.environmentId,hostId:[\w$]+\.hostId,platform:[\w$]+\.platform,deviceId:[\w$]+\.deviceId,access:/,
  );
  // Expose the stream atom only in the staged client. Its finalizer owns teardown.
  fs.appendFileSync(
    path.join(assets, device.file),
    "\nexport {" + stream + " as fleetStream};\n",
  );
  // New sessions use T3's own "new thread" action: a draft for a project,
  // opened in the router. Scratch sessions first open the machine's scratch
  // project. Both are optional: without them Fleet hides "New session".
  let sessions = "",
    draftImport = "";
  try {
    const opener =
      /function ([\w$]+)\([\w$]+\)\{let [\w$]+=\(\)=>\{let [\w$]+=[\w$]+\.state\.matches\[/;
    for (const name of files) {
      if (!name.endsWith(".js")) continue;
      const code = fs.readFileSync(path.join(assets, name), "utf8");
      if (
        !code.includes("getDraftSessionByLogicalProjectKey") ||
        !code.includes("/draft/$draftId")
      )
        continue;
      const local = code.match(opener)?.[1];
      const exported =
        local &&
        code
          .slice(code.lastIndexOf("export{"))
          .match(
            new RegExp("[,{]" + escaped(local) + " as ([\\w$]+)[,}]"),
          )?.[1];
      if (!exported) continue;
      const at = server.code.indexOf("startScratchThread:async");
      const start = server.code.lastIndexOf("function ", at);
      const scratch =
        at > 0 && server.code.slice(start, at).includes("registry")
          ? server.code.slice(start).match(/^function ([\w$]+)\(/)?.[1]
          : null;
      const scratchExport =
        scratch &&
        server.code
          .slice(server.code.lastIndexOf("export{"))
          .match(
            new RegExp("[,{]" + escaped(scratch) + " as ([\\w$]+)[,}]"),
          )?.[1];
      draftImport = `, import("./${name}")`;
      sessions =
        `newThread: (ref, options) => draft.${exported}(${router})(ref, options),` +
        (scratchExport
          ? ` scratch: env => server.${scratchExport}({ environments: () => [], primaryEnvironmentId: () => null, registry: ${store}, handleNewThread: async () => null }).openScratchProject(env),`
          : "");
      break;
    }
  } catch {}
  const link = `
;Promise.all([import("/board-${revision}.js"), import("./${chunk}"), import("./${server.file}")${draftImport}]).then(([ui, deps, server, draft]) =>
  ui.install({ store: ${store}, machines: ${machines}, threads: ${threads}, projects: ${projects},
    aggregateUsage: rows => deps.${aggregate}(rows, ${version}),
    previews: ${previews}, runtimeId: ${runtimeId},
    loadBrowser: () => import("./${browser.file}").then(m => ({access:m.${browserAccess}, painter:m.${painter}, connect:m.${connect}})),
    devices: server.${devices}, deviceAccess: server.${deviceAccess}, loadDevice: () => import("./${device.file}"),
    fleetVersion: ${JSON.stringify(fleetVersion)}, providerIcons: ${JSON.stringify(icons)},
    ${gpu} ${commands} ${shell} ${sessions} status: ${status}, router: ${router}, families: ${families}, config: ${config}, git: deps.${git}, detail: deps.${exported} })
).catch(error => console.error("Fleet unavailable", error));
`;
  fs.appendFileSync(file, link);
  // The desktop runtime can retain previously loaded modules across a folder swap.
  const entry = match(html, /src="\/assets\/(index-[\w-]+\.js)"/);
  const revised = (name) => name.replace(".js", "-" + revision + ".js");
  const source = fs.readFileSync(path.join(assets, entry), "utf8");
  if (!source.includes(main))
    throw Error("T3 entry no longer loads main directly");
  fs.writeFileSync(
    path.join(assets, revised(entry)),
    source.replaceAll(main, revised(main)),
  );
  fs.renameSync(file, path.join(assets, revised(main)));
  // Keep the original URL as a re-export for lazy chunks so there's exactly one router.
  fs.writeFileSync(file, 'export * from "./' + revised(main) + '";\n');
  return { entry, revisedEntry: revised(entry), revisedMain: revised(main) };
};
