const { chromium } = require("playwright-core");
const path = require("path"),
  assert = require("node:assert/strict");
const src = path.resolve(__dirname, "..");
const shell = `<html><head><meta charset='utf-8'><link rel="stylesheet" href="/fleet.css"></head><body>
<div id="root"><div data-sidebar="footer"><ul data-sidebar="menu"><li><button data-sidebar="menu-button" data-size="icon">Settings</button></li><li class="ml-auto"></li></ul></div></div>
<script type="module">
import {install} from "./fleet.js";
const hosts=['A','B'].map((id,i)=>({environmentId:id,environmentLabel:i?'Build server':'MacBook Pro',connectionState:'connected'}));
const names=['Improve the card layout','Compare spacing across screens','Audit the sync service','Index local workspaces','Profile the new dashboard','Update customer pages'];
const rows=names.map((title,i)=>({id:String(i),title,source:{latestVisibleMessage:{text:"Checking the latest changes in the build."}},environmentId:i<3?'A':'B',projectId:0,modelSelection:{model:'gpt-6.3-astra'},updatedAt:new Date().toISOString(),latestRun:{status:'running'},lineage:{parentThreadId:i===1?'0':null}}));
window.notify=new Set();
hosts.push({environmentId:'C',environmentLabel:'Idle server',connectionState:'connected'});
const load=window.load={_tag:'Success',timestamp:Date.now(),value:{cpuCount:10,cpuUtilization:0.36,totalMemoryBytes:16*2**30,availableMemoryBytes:7*2**30}};
install({store:{get:a=>a,subscribe:(a,fn)=>{const listener=()=>fn();notify.add(listener);return ()=>notify.delete(listener)}},projects:{projectsAtom:[{environmentId:'A',id:0,title:'T3 Code',workspaceRoot:'/example'}]},machines:{environmentsAtom:hosts},threads:{visibleThreadShellsAtom:rows},config:{liveHostResources:()=>load,configValueAtom:()=>({providers:[{instanceId:'Codex',usageLimits:{windows:[{label:'Weekly',usedPercent:35}]}}]})},git:{status:()=>({_tag:'Success',value:{refName:'main',pr:{number:125,state:'open',title:'Feature'},workingTree:{files:[{path:'src/board.ts',insertions:9,deletions:1}],insertions:9,deletions:1}}})},detail:{threadAtom:({threadId})=>({projection:{providerThreads:[{id:threadId,contextUsage:{usedTokens:24000,maxTokens:128000}}],visibleTurnItems:[{item:{type:'command_execution',input:'echo '+threadId,output:'output for '+threadId}}]}})},status:t=>t.id==='2'?'input':'working',router:{navigate:r=>window.destination=r.params}});
window.rows=rows;
</script></body></html>`;
(async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || undefined,
  });
  try {
    const page = await browser.newPage({
      viewport: { width: 1250, height: 950 },
    });
    page.on("pageerror", (e) => console.log(e.message));
    page.on("console", (e) => {
      if (e.type() === "error") console.log(e.text().slice(0, 200));
    });
    page.setDefaultTimeout(3000);
    await page.route("https://desktop.test/**", (r) => {
      const p = new URL(r.request().url()).pathname;
      return p === "/"
        ? r.fulfill({ contentType: "text/html", body: shell })
        : r.fulfill({ path: path.join(src, p) });
    });
    await page.goto("https://desktop.test/");
    await page.getByLabel("Fleet", { exact: true }).click();
    await page.locator(".node").first().waitFor();

    assert.equal(await page.locator(".node").count(), 6);
    await page.getByLabel("Filter by machine").selectOption("A");
    assert.equal(await page.locator(".node").count(), 3);
    await page.getByLabel("Filter by machine").selectOption("");
    assert.equal(await page.locator(".empty").isVisible(), false);
    await page.locator("input").fill("Compare spacing");
    assert.equal(await page.locator(".node").count(), 2);
    await page.locator("input").fill("");
    await page.evaluate(() => {
      rows[2].title = "Review sync changes";
      notify.forEach((f) => f());
    });
    await page.getByText("Review sync changes").waitFor();
    await page.getByLabel("Zoom in").click();
    await page.getByLabel("Fit graph (F)").click();

    const snap = async (name) => {
      if (process.env.FLEET_SCREENSHOTS)
        await page.screenshot({ path: name + ".png" });
    };
    const root = page.locator(".node").filter({ hasText: "Improve the card" });
    await root.locator(".tokens").waitFor();
    await snap("canvas");
    assert.equal(await page.locator(".hub .host-load").count(), 2);
    await page.locator(".hub .host-load").first().click();
    assert.equal(await page.locator(".host-row").count(), 3);
    await page.locator(".host-row").last().getByText("Idle server").waitFor();
    await page
      .getByText("7 GiB available of 16 GiB", { exact: false })
      .first()
      .waitFor();
    await page.evaluate(() => {
      window.load.value.cpuUtilization = 0.95;
      notify.forEach((f) => f());
    });
    await page.locator(".host-row .high").first().waitFor();
    await snap("machines");
    await page.getByLabel("Close machines").click();
    assert.equal(await page.locator(".terminal").count(), 0);
    await page.locator('[data-action="usage"]').first().click();
    await page.getByText("35% used").first().waitFor();
    await page.getByLabel("Close usage").click();
    await root.getByLabel("Session output").click();
    await page.getByText("output for 0", { exact: false }).waitFor();
    assert.equal(await page.locator(".terminal").count(), 1);
    await page.getByLabel("Close panel").click();
    await root.getByLabel("Git changes").click();
    await page.getByText("src/board.ts").waitFor();
    await page.getByLabel("Close panel").click();
    let loads = 0;
    await page.route("https://localhost:4173/**", (r) => {
      loads++;
      return r.fulfill({
        body: "<h1>Local page</h1>",
        contentType: "text/html",
      });
    });
    await root.getByLabel("Local web preview").click();
    const address = page.getByLabel("Local preview URL");
    await address.fill("https://example.org");
    await address.press("Enter");
    assert.equal(await page.locator("iframe").count(), 0);
    await address.fill("https://localhost:4173/");
    await address.press("Enter");
    await page.frameLocator("iframe").getByText("Local page").waitFor();
    await page.evaluate(() => {
      rows[2].title = "Changed";
      notify.forEach((f) => f());
    });
    await page.getByText("Changed", { exact: true }).waitFor();
    assert.equal(loads, 1);
    await page.getByLabel("Close panel").click();
    await page.getByTitle("Group by project").click();
    await snap("project");
    await page.getByLabel("Collapse project").first().click();
    assert.equal(await page.locator(".node").count(), 3);
    await page.getByLabel("Expand project").click();
    await page.getByTitle("Group by project").click();
    const drag = async (locator, dx, dy) => {
      const b = await locator.boundingBox(),
        x = b.x + b.width / 2,
        y = b.y + b.height / 2;
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + dx, y + dy, { steps: 10 });
      await page.mouse.up();
    };
    await drag(root.locator(".meta"), 100, -55);
    await root.getByLabel("Unpin and reset position").waitFor();
    const before = await root.boundingBox();
    await drag(root.locator(".resize"), 44, 30);
    assert.ok((await root.boundingBox()).width > before.width + 40);
    await root.getByLabel("Attach note").click();
    await page.getByLabel("Note text").fill("remember this");
    await page.getByText("＋ Checklist").click();
    await page.getByLabel("Task", { exact: true }).fill("Do this");
    await page.getByLabel("Done", { exact: true }).check();
    await page.locator("input[type=file]").setInputFiles({
      name: "image.png",
      mimeType: "image/png",
      buffer: await page.screenshot(),
    });
    await page.getByAltText("Attached screenshot").waitFor();
    await snap("sticky");
    await page.reload();
    await page.getByLabel("Fleet", { exact: true }).click();
    await page.getByLabel("Note text").waitFor();
    assert.equal(
      await page.getByLabel("Note text").inputValue(),
      "remember this",
    );
    assert.equal(
      await page.getByLabel("Done", { exact: true }).isChecked(),
      true,
    );
    assert.equal(await page.getByAltText("Attached screenshot").count(), 1);
    assert.ok((await root.boundingBox()).width > before.width + 40);
    console.log(
      "usage, session opt-in, Git, loopback frame, project collapse, drag, resize and persistent note passed",
    );
    await page.getByLabel("Fit graph (F)").click();
    await page.getByText("Index local workspaces").click();
    assert.deepEqual(await page.evaluate(() => window.destination), {
      environmentId: "B",
      threadId: "3",
    });
    await page.waitForFunction(() => window.notify.size === 0);
    console.log(
      "graph + live update + search + parent + zoom + navigation + cleanup passed",
    );
  } finally {
    await browser.close();
  }
})().catch((err) => {
  console.error(err);
  process.exit(1);
});
