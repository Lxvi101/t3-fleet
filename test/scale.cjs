// Large boards: thousands of threads keep only the cards near the view as
// elements, and zoomed far out the canvas draws them. Drawn cards still open,
// drag and show their menu. Uses the interaction test's T3 stand-in with
// 2,000 extra threads.
const { chromium } = require("playwright-core");
const fs = require("fs"),
  path = require("path"),
  assert = require("node:assert/strict");
const src = path.resolve(__dirname, "..");
const harness = fs.readFileSync(path.join(__dirname, "interaction.cjs"), "utf8");
const begin = harness.indexOf("const shell = `"),
  end = harness.indexOf("`;\n(async");
if (begin < 0 || end < begin)
  throw Error("test/interaction.cjs no longer defines `const shell = `...``");
const N = 2000;
const extra = `for(let i=9;i<${N};i++){const parent=i%5&&i>14?String(i-(i%5)):null;rows.push({id:String(i),title:'Thread '+i+' improving the layout',source:{latestVisibleMessage:{text:"Checking the latest changes."}},environmentId:['A','B','C'][i%3],projectId:0,modelSelection:{model:'gpt-6.3-astra'},updatedAt:new Date().toISOString(),latestRun:{status:'running',startedAt:new Date(Date.now()-i*1000).toISOString()},lineage:{parentThreadId:parent&&(+parent%3===i%3)?parent:null}})}\n`;
const shell = harness
  .slice(begin + "const shell = `".length, end)
  .replace("window.notify=new Set();", extra + "window.notify=new Set();");

(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || undefined,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1400, height: 900 },
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (e) => {
      // The browser asks for a favicon the test server doesn't have.
      if (e.type() === "error" && !/favicon\.ico/.test(e.location().url))
        errors.push(e.text().slice(0, 200));
    });
    page.setDefaultTimeout(5000);
    await page.route("https://desktop.test/**", (r) => {
      const p = new URL(r.request().url()).pathname;
      return p === "/"
        ? r.fulfill({ contentType: "text/html", body: shell })
        : r.fulfill({ path: path.join(src, p) });
    });
    await page.route("https://api.github.com/**", (r) =>
      r.fulfill({ contentType: "application/json", body: JSON.stringify({ tag_name: "v1.0.0", html_url: "https://example.test/release" }) }),
    );
    await page.goto("https://desktop.test/");
    await page.getByLabel("Fleet", { exact: true }).click();
    await page.waitForFunction(
      (n) =>
        parseInt(document.querySelector(".summary span")?.textContent) >= n,
      N - 10,
    );
    const frames = () =>
      page.evaluate(
        () =>
          new Promise((r) =>
            requestAnimationFrame(() => requestAnimationFrame(r)),
          ),
      );
    const cards = () => page.locator(".node").count();
    // Every card element is in or near the window.
    const allNear = () =>
      page.evaluate(() =>
        [...document.querySelectorAll(".node")].every((el) => {
          const r = el.getBoundingClientRect();
          return (
            r.right > -1500 &&
            r.left < innerWidth + 1500 &&
            r.bottom > -1500 &&
            r.top < innerHeight + 1500
          );
        }),
      );
    const wires = () =>
      page.evaluate(() => document.querySelector(".wires").paths.length);
    const drawn = () =>
      page.evaluate(() => document.querySelector(".sketch").drawn);

    // Opening: only the cards near the view are elements, every wire is kept.
    await frames();
    const opened = await cards();
    assert.ok(opened > 0 && opened < 400, "cards near the view: " + opened);
    assert.ok(await allNear(), "no card elements far from the view");
    assert.ok((await wires()) >= N - 10, "every wire is drawn");

    // Zoomed all the way out, the canvas draws every card.
    await page.keyboard.press("f");
    await frames();
    assert.equal(await cards(), 0, "no card elements when zoomed far out");
    // The view stops zooming out at 5%, so not all 2,000 fit in it.
    const far = await drawn();
    assert.ok(far.length > 500, "the canvas draws the cards: " + far.length);
    assert.ok(
      far.every(
        (c) =>
          c.rect.right > 0 &&
          c.rect.left < 1400 &&
          c.rect.bottom > -20 &&
          c.rect.top < 920,
      ),
      "only cards in view are drawn",
    );

    // Zoom in a little where drawn cards are big enough to click.
    for (let i = 0; i < 6; i++)
      await page.getByLabel("Zoom in").click();
    await frames();
    const visible = (await drawn()).filter(
      (c) =>
        c.rect.width > 30 &&
        c.rect.left > 40 &&
        c.rect.right < 1360 &&
        c.rect.top > 120 &&
        c.rect.bottom < 780,
    );
    assert.ok(visible.length > 20, "drawn cards to click: " + visible.length);
    assert.equal(await cards(), 0);

    // A click on a drawn card opens its quick view.
    const target = visible[Math.floor(visible.length / 2)];
    const [env, thread] = JSON.parse(target.id);
    const cx = target.rect.left + target.rect.width / 2,
      cy = target.rect.top + target.rect.height / 2;
    await page.mouse.click(cx, cy);
    await page.waitForFunction(
      (t) => window.destination?.threadId === t,
      thread,
    );
    assert.deepEqual(await page.evaluate(() => window.destination), {
      environmentId: env,
      threadId: thread,
    });
    await page.locator(".peek-frame").waitFor();
    await page.keyboard.press("Escape");
    await page.locator(".peek-frame").waitFor({ state: "hidden" });
    await frames();

    // Right-click shows the card's own menu.
    await page.mouse.click(cx, cy, { button: "right" });
    await page.getByRole("menuitem", { name: "Quick view" }).waitFor();
    await page.getByRole("menuitem", { name: "Pin to canvas" }).waitFor();
    await page.keyboard.press("Escape");
    await page.locator(".ctx").waitFor({ state: "hidden" });
    await frames();

    // Dragging a drawn card pins it where it is dropped.
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 40, cy + 30, { steps: 4 });
    await page.mouse.move(cx + 90, cy + 60, { steps: 4 });
    await page.mouse.up();
    await frames();
    const saved = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("fleet.canvas.v1")),
    );
    assert.equal(saved.pins[target.id], true, "the dragged card is pinned");
    assert.ok(saved.positions[target.id], "and keeps its new spot");
    const moved = (await drawn()).find((c) => c.id === target.id);
    if (moved)
      assert.ok(
        Math.abs(moved.rect.left - target.rect.left - 90) < 3,
        "drawn where it was dropped",
      );

    // At actual size the cards are elements again, only near the view, and
    // panning swaps them as the view moves.
    await page.keyboard.press("0");
    await frames();
    const near = await cards();
    assert.ok(near > 0 && near < 400, "elements at 100%: " + near);
    assert.ok(await allNear());
    const before = await page.evaluate(() =>
      [...document.querySelectorAll(".node strong")].map((s) => s.textContent),
    );
    await page.mouse.move(700, 450);
    for (let i = 0; i < 30; i++) {
      // Trackpad-sized steps pan; a large plain wheel step zooms.
      await page.mouse.wheel(4, 70);
      if (i % 5 === 0) await frames();
    }
    await frames();
    await frames();
    assert.ok(await allNear(), "panning drops cards that left the view");
    // Cards that came into view are drawn while the gesture lasts and
    // become elements once it ends.
    await page.waitForTimeout(250);
    await frames();
    const after = await page.evaluate(() =>
      [...document.querySelectorAll(".node strong")].map((s) => s.textContent),
    );
    assert.ok(
      after.some((t) => !before.includes(t)),
      "panning adds the cards that came into view",
    );
    assert.ok(after.length < 400);

    // Project frames stay elements; their cards are culled and drawn the same.
    await page.locator('[data-action="groups"]').click();
    await frames();
    assert.ok((await page.locator(".frame").count()) > 0, "project frames");
    // The earlier fit-all still applies: everything is in view, drawn.
    assert.equal(await cards(), 0);
    await page.keyboard.press("0");
    await frames();
    const grouped = await cards();
    assert.ok(grouped > 0 && grouped < 400, "elements in projects: " + grouped);
    assert.ok(await allNear());
    await page.keyboard.press("f");
    await frames();
    assert.equal(await cards(), 0);
    assert.ok((await drawn()).length > 300);
    await page.locator('[data-action="groups"]').click();
    await frames();

    assert.deepEqual(errors, []);
    console.log(
      `large board (${N} threads): culling, drawn cards, click, menu, drag and pan passed`,
    );
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
