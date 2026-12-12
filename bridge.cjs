// Adapt to Vite's generated variable names instead of hard-coding the current hashes.
// Fail before publishing if the installed T3 client no longer has the expected stores.
const fs = require("node:fs");
const path = require("node:path");

module.exports = function attach(directory, revision, html) {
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
  const link = `
;Promise.all([import("/board-${revision}.js"), import("./${chunk}")]).then(([ui, deps]) =>
  ui.install({ store: ${store}, machines: ${machines}, threads: ${threads}, projects: ${projects},
    ${gpu} status: ${status}, router: ${router}, families: ${families}, config: ${config}, git: deps.${git}, detail: deps.${exported} })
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
